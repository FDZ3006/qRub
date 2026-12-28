import { z } from "zod";
import { key } from "../domain.ts";
import { assets } from "../portable.ts";
import { check, validate, type State } from "../state.ts";
import { decode, type Library } from "../browserLibrary.ts";
import { bounded, columns, compact, expand, json, unpack } from "./codec.ts";
import type { Database, Identity } from "../../experiments/sync/fixture.ts";

export async function root(
	db: Database,
	identity: Identity,
	full = false,
	staging = "",
) {
	const row = await db
		.prepare(`SELECT ${full ? "roots.*" : "epoch,seq,floor,titles,history"} FROM roots JOIN sessions USING(owner)
		WHERE roots.owner=? AND sessions.digest=? AND COALESCE((SELECT fingerprint FROM staging WHERE owner=roots.owner),'')=?`)
		.bind(identity.owner, identity.session, staging)
		.first();
	check(row, "session");
	return row;
}

// New accounts require an empty destination. A frozen legacy copy must match its exact revision.
// This deliberately rejects unsupported metadata instead of dropping it.
type RowWrite = { sql: string; values: (string | number)[] };
export function* plan(
	epoch: string,
	identity: Identity,
	source: Library,
	preferences: Record<string, string>,
	legacyRevision?: string,
): Generator<RowWrite> {
	const { owner, session } = identity;
	const input = decode(json(source));
	const { books, history, ...extra } = validate(input.state);
	const completed = z
		.strictObject({
			draft: z.null().optional(),
			receipt: z
				.string()
				.regex(/^[a-f0-9]{64}$/)
				.nullable()
				.optional(),
			undo: z.array(key).max(5000).optional(),
		})
		.safeParse(input.meta);
	check(completed.success, "finish pending review");
	const ids = assets(input.state);
	check(Object.keys(input.files).length === ids.size, "unreferenced upload");

	const base = history.length + books.length;
	yield {
		sql: `INSERT INTO roots(owner,epoch,seq,titles,history,preferences,extra,base_revision)
VALUES((SELECT owner FROM sessions WHERE owner=? AND digest=? AND ${legacyRevision ? "EXISTS(SELECT 1 FROM libraries WHERE owner=? AND revision=?)" : "NOT EXISTS(SELECT 1 FROM libraries WHERE owner=?)"}),?,?,?,?,?,?,?)`,
		values: [
			owner,
			session,
			owner,
			...(legacyRevision ? [legacyRevision] : []),
			epoch,
			base,
			books.length,
			history.length,
			bounded(preferences),
			bounded({ state: extra, meta: completed.data }),
			input.revision,
		],
	};
	const cursor = new Map(books.map((b) => [b.id, b]));
	const refs = new Map<string, Set<string>>();

	for (const [i, b] of books.entries()) {
		yield {
			sql: "INSERT INTO works VALUES(?,?,?,?,?,?,?,?,?,?,?)",
			values: [owner, b.id, b.revision, i + 1, i, ...columns(b)],
		};
		refs.set(b.id, new Set(b.cover.asset ? [b.cover.asset] : []));
	}

	for (const [i, event] of history.entries()) {
		const current = cursor.get(event.book);
		check(current);
		yield {
			sql: "INSERT INTO events VALUES(?,?,?,?)",
			values: [owner, event.book, base - i, compact(current, event)],
		};
		cursor.set(event.book, event.before ?? event.after);
		for (const b of [event.before, event.after])
			if (b?.cover.asset) refs.get(event.book)?.add(b.cover.asset);
	}
	for (const [id, hashes] of refs)
		for (const hash of hashes)
			yield {
				sql: "INSERT INTO refs VALUES(?,?,?)",
				values: [owner, id, hash],
			};
	for (const hash of ids) {
		const data = input.files[hash];
		for (let i = 0; i < data.length; i += 256000)
			yield {
				sql: "INSERT INTO media VALUES(?,?,?,?)",
				values: [owner, hash, i / 256000, data.slice(i, i + 256000)],
			};
	}
}

// Single transaction baseline for the in-memory lab.
export async function stage(
	db: Database,
	identity: Identity,
	source: Library,
	preferences: Record<string, string> = {},
) {
	const epoch = crypto.randomUUID();
	await db.batch(
		Array.from(plan(epoch, identity, source, preferences), ({ sql, values }) =>
			db.prepare(sql).bind(...values),
		),
	);
	return {
		epoch,
		seq: source.state.history.length + source.state.books.length,
	};
}

// Keyset pages avoid revisiting earlier history on every query. Assembly and
// validation still run on the offline client with the whole export in memory.
export async function recover(
	db: Database,
	identity: Identity,
	staging = "",
): Promise<Library> {
	const { owner } = identity;
	const before = await root(db, identity, true, staging);
	async function* pages(
		sql: string,
		keys: (string | number)[],
		names: string[],
	) {
		for (;;) {
			const rows = (
				await db
					.prepare(sql)
					.bind(owner, ...keys)
					.all()
			).results;
			yield* rows;
			const last = rows.at(-1);
			if (!last) return;
			keys = names.map((name) => last[name] as string | number);
		}
	}
	const ordered = [];
	for await (const row of pages(
		"SELECT * FROM works WHERE owner=? AND id>? AND work IS NOT NULL ORDER BY id LIMIT 16",
		[""],
		["id"],
	))
		ordered.push({ ordinal: Number(row.ordinal), book: unpack(row) });
	const books = ordered
		.sort((a, b) => a.ordinal - b.ordinal)
		.map((r) => r.book);
	const cursor = new Map(books.map((b) => [b.id, b]));
	// The primary key already groups events by series. Walk each chain backwards
	// and restore the global order locally to avoid an extra index on every edit.
	const log: { seq: number; event: State["history"][number] }[] = [];
	for await (const row of pages(
		"SELECT id,seq,event FROM events WHERE owner=? AND (id,seq)<(?,?) ORDER BY id DESC,seq DESC LIMIT 16",
		["~", Number.MAX_SAFE_INTEGER], // Series keys are ASCII letters, digits, _, : or -.
		["id", "seq"],
	)) {
		const current = cursor.get(String(row.id));
		check(current);
		const event = expand(current, String(row.event));
		check(event.book === row.id);
		log.push({ seq: Number(row.seq), event });
		cursor.set(event.book, event.before ?? event.after);
	}
	const history = log.sort((a, b) => b.seq - a.seq).map((r) => r.event);
	const files: Record<string, string> = {};
	for await (const part of pages(
		"SELECT * FROM media WHERE owner=? AND (hash,part)>(?,?) ORDER BY hash,part LIMIT 16",
		["", -1],
		["hash", "part"],
	)) {
		const hash = String(part.hash);
		files[hash] = (files[hash] ?? "") + part.data;
	}
	const after = await root(db, identity, false, staging);
	check(
		before.seq === after.seq && before.epoch === after.epoch,
		"changed during export",
	);
	check(
		books.length === before.titles && history.length === before.history,
		"incomplete export",
	);
	const extra = JSON.parse(String(before.extra));
	const state = validate({
		...extra.state,
		books,
		history,
	});
	return decode(
		json({ state, files, meta: extra.meta, revision: before.base_revision }),
	);
}
