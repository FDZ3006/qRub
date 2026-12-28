import { z } from "zod";
import { key } from "../../src/domain.ts";
import { assets } from "../../src/portable.ts";
import { check, validate, type State } from "../../src/state.ts";
import { decode, type Library } from "../../src/browserLibrary.ts";
import { bounded, columns, compact, expand, json, unpack } from "./codec.ts";
import type { Database, Identity } from "./fixture.ts";

export async function root(db: Database, identity: Identity, full = false) {
	const row = await db
		.prepare(`SELECT ${full ? "roots.*" : "epoch,seq,floor,titles,history"} FROM roots JOIN sessions USING(owner)
		WHERE roots.owner=? AND sessions.digest=?`)
		.bind(identity.owner, identity.session)
		.first();
	check(row, "session");
	return row;
}

// Offline rehearsal only. Start with a clean copy and no pending intake.
// This deliberately rejects unsupported metadata instead of dropping it.
export async function stage(
	db: Database,
	identity: Identity,
	source: Library,
	preferences: Record<string, string> = {},
) {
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
	const epoch = crypto.randomUUID();
	const base = history.length + books.length;
	const writes = [
		db
			.prepare(`INSERT INTO roots(owner,epoch,seq,titles,history,preferences,extra,base_revision)
			VALUES((SELECT owner FROM sessions WHERE owner=? AND digest=? AND NOT EXISTS(SELECT 1 FROM libraries WHERE owner=?)),?,?,?,?,?,?,?)`)
			.bind(
				owner,
				session,
				owner,
				epoch,
				base,
				books.length,
				history.length,
				bounded(preferences),
				bounded({ state: extra, meta: completed.data }),
				input.revision,
			),
	];
	const cursor = new Map(books.map((b) => [b.id, b]));
	const refs = new Map<string, Set<string>>();
	const insert = db.prepare("INSERT INTO works VALUES(?,?,?,?,?,?,?,?,?,?,?)");
	for (const [i, b] of books.entries()) {
		writes.push(insert.bind(owner, b.id, b.revision, i + 1, i, ...columns(b)));
		refs.set(b.id, new Set(b.cover.asset ? [b.cover.asset] : []));
	}
	const log = db.prepare("INSERT INTO events VALUES(?,?,?,?)");
	for (const [i, event] of history.entries()) {
		const current = cursor.get(event.book);
		check(current);
		writes.push(log.bind(owner, event.book, base - i, compact(current, event)));
		cursor.set(event.book, event.before ?? event.after);
		for (const b of [event.before, event.after])
			if (b?.cover.asset) refs.get(event.book)?.add(b.cover.asset);
	}
	for (const [id, hashes] of refs)
		for (const hash of hashes)
			writes.push(
				db.prepare("INSERT INTO refs VALUES(?,?,?)").bind(owner, id, hash),
			);
	for (const hash of ids) {
		const data = input.files[hash];
		for (let i = 0; i < data.length; i += 256000)
			writes.push(
				db
					.prepare("INSERT INTO media VALUES(?,?,?,?)")
					.bind(owner, hash, i / 256000, data.slice(i, i + 256000)),
			);
	}
	await db.batch(writes);
	return { epoch, seq: base };
}

// Rebuild the exact historical state for portable export or rollback validation.
// Reject a moving target. Large collections must be paged before deployment.
export async function recover(
	db: Database,
	identity: Identity,
): Promise<Library> {
	const { owner } = identity;
	const before = await root(db, identity, true);
	const query = async (sql: string) =>
		(await db.prepare(sql).bind(owner).all()).results;
	const books = (
		await query(
			"SELECT * FROM works WHERE owner=? AND work IS NOT NULL ORDER BY ordinal",
		)
	).map(unpack);
	const cursor = new Map(books.map((b) => [b.id, b]));
	const history: State["history"] = [];
	for (const row of await query(
		"SELECT id,event FROM events WHERE owner=? ORDER BY seq DESC",
	)) {
		const current = cursor.get(String(row.id));
		check(current);
		const event = expand(current, String(row.event));
		check(event.book === row.id);
		history.push(event);
		cursor.set(event.book, event.before ?? event.after);
	}
	const files: Record<string, string> = {};
	for (const part of await query(
		"SELECT * FROM media WHERE owner=? ORDER BY hash,part",
	)) {
		const hash = String(part.hash);
		files[hash] = (files[hash] ?? "") + part.data;
	}
	const after = await root(db, identity);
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
