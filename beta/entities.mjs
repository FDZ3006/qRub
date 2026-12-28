import { appearance } from "../src/sync/preferences.ts";
import { z } from "zod";
import { replica } from "../src/sync/engine.ts";
import { plan } from "../src/sync/recovery.ts";
import { bytes, json, bounded, columns, compact } from "../src/sync/codec.ts";
import { assemble } from "../src/sync/pages.ts";
import { check, validate } from "../src/state.ts";
import { assets } from "../src/portable.ts";
import { Draft, Review } from "../src/sync/draft.ts";
import { mutate } from "../src/service.ts";
import { sha } from "../src/digest.ts";
import { prepareSnapshot } from "../src/snapshot.ts";
import { drain, erase, reserve, sqlFor, tagOf } from "./lifecycle.mjs";
import { within, clearCookies } from "./auth.mjs";

const maxBody = 1800000;
function webp(data) {
	check(
		typeof data === "string" &&
			data.length <= 1200000 &&
			/^UklGR[A-Za-z0-9+/]+=*$/.test(data),
	);
	const raw = atob(data);
	check(raw.slice(8, 12) === "WEBP" && btoa(raw) === data);
	return data;
}
class ServerReview extends Review {
	async image(value) {
		return webp(value);
	}
}

// Pack homogeneous inserts to stay below the Worker query limit. SQL names
// and the number of columns always come from the server.
function insertRows(sql, table, rows, ignore = false) {
	if (!rows.length) return [];
	const fields = rows[0]
		.map((_, i) => `json_extract(value,'$[${i}]')`)
		.join(",");
	const data = bounded(rows);
	return [
		sql(
			`INSERT ${ignore ? "OR IGNORE" : ""} INTO ${table} SELECT ${fields} FROM json_each(?)`,
			data,
		),
	];
}
async function bootstrap(db, identity, source) {
	const { owner } = identity,
		sql = sqlFor(db);
	await prepareSnapshot(json(source));
	for (const file of Object.values(source.files)) webp(file);
	const epoch = crypto.randomUUID();
	const [root, ...records] = plan(epoch, identity, source, {});
	const writes = [
		reserve(db, 12 + 2 * records.length, identity),
		sql(root.sql, ...root.values),
	];
	let size = bytes(json(root.values));
	for (const table of ["works", "events", "refs", "media"]) {
		const rows = records
			.filter((r) => r.sql.startsWith(`INSERT INTO ${table} `))
			.map((r) => r.values);
		size += bytes(json(rows));
		writes.push(...insertRows(sql, table, rows));
	}
	writes.push(sql("INSERT INTO footprint VALUES(?,?)", owner, size));
	await db.batch(writes);
	return {
		epoch,
		seq: source.state.books.length + source.state.history.length,
	};
}

async function head(db, { owner, session }) {
	const sql = sqlFor(db);
	const row = await sql(
		`SELECT r.epoch,r.seq,r.floor,r.titles,r.history,r.extra,r.preferences,r.base_revision,
 CAST(f.bytes/140000 AS INTEGER) AS percent FROM roots r JOIN sessions USING(owner)
 JOIN footprint f USING(owner) WHERE r.owner=? AND sessions.digest=?
 AND NOT EXISTS(SELECT 1 FROM staging WHERE owner=r.owner)
 AND NOT EXISTS(SELECT 1 FROM erasures WHERE owner=r.owner)`,
		owner,
		session,
	).first();
	if (
		!row &&
		(await sql(
			"SELECT 1 FROM libraries WHERE owner=? UNION ALL SELECT 1 FROM roots WHERE owner=?",
			owner,
			owner,
		).first())
	)
		throw Error("migration");
	return row ?? null;
}
async function readPage(sql, owner, table, key, n, since) {
	check(
		typeof key === "string" &&
			key.length <= 256 &&
			Number.isSafeInteger(n) &&
			n >= -1,
	);
	let query;
	if (since && table === "events")
		query = sql(
			`SELECT e.id,e.seq,e.event FROM works w INDEXED BY changes CROSS JOIN events e
 WHERE w.owner=? AND w.seq>? AND e.owner=w.owner AND e.id=w.id AND e.seq>? AND (e.id,e.seq)>(?,?)
 ORDER BY e.id,e.seq LIMIT 128`,
			owner,
			since,
			since,
			key,
			n,
		);
	else if (since && table === "works")
		query = sql(
			"SELECT * FROM works INDEXED BY changes WHERE owner=? AND seq>? AND id>? AND work IS NOT NULL ORDER BY id LIMIT 64",
			owner,
			since,
			key,
		);
	else if (table === "works")
		query = sql(
			"SELECT * FROM works WHERE owner=? AND id>? AND seq>? AND work IS NOT NULL ORDER BY id LIMIT 64",
			owner,
			key,
			since,
		);
	else if (table === "events")
		query = sql(
			"SELECT id,seq,event FROM events WHERE owner=? AND (id,seq)>(?,?) AND seq>? ORDER BY id,seq LIMIT 128",
			owner,
			key,
			n,
			since,
		);
	else if (table === "media")
		query = sql(
			"SELECT hash,part,data FROM media WHERE owner=? AND (hash,part)>(?,?) ORDER BY hash,part LIMIT 4",
			owner,
			key,
			n,
		);
	else throw Error("invalid");
	return (await query.all()).results;
}

// Bulk decisions and undo need the full current review context. Refuse a
// request too large for this synchronous path before touching the library.
async function load(sql, owner, h) {
	const page = { works: [], events: [], media: [] };
	let remaining = 29;
	for (const table of Object.keys(page)) {
		let key = "",
			n = -1;
		for (;;) {
			check(--remaining >= 0, "limit");
			const rows =
				table === "events"
					? (
							await sql(
								"SELECT id,seq,event FROM events WHERE owner=? AND (id,seq)>(?,?) ORDER BY id,seq LIMIT 512",
								owner,
								key,
								n,
							).all()
						).results
					: await readPage(sql, owner, table, key, n, 0);
			if (!rows.length) break;
			page[table].push(...rows);
			const last = rows.at(-1);
			key = last.id ?? last.hash;
			n = last.part ?? last.seq;
		}
	}
	return { page, copy: assemble(h, page) };
}

async function bulk(db, identity, h, op, digest) {
	const { owner } = identity,
		sql = sqlFor(db);
	check(h && op.epoch === h.epoch && op.seq === h.seq, "conflict");
	const { page, copy } = await load(sql, owner, h);
	const previous = structuredClone(copy.state),
		beforeFiles = Object.keys(copy.files);
	const draft = new Draft(copy),
		msg = op.message;
	let result = {};
	if (op.intake === true) {
		check(["preview", "apply", "drop", "undo"].includes(msg.op));
		await new ServerReview(draft).handle(msg);
	} else {
		check(
			["add", "bulk", "cover", "undo", "delete-series"].includes(msg.action),
		);
		result = mutate(
			draft,
			msg,
			msg.action === "cover" && msg.data ? webp(msg.data) : undefined,
		);
	}
	const s = validate(copy.state),
		ids = assets(s);
	for (const hash of beforeFiles) if (!ids.has(hash)) delete copy.files[hash];
	copy.revision++;
	await prepareSnapshot(json(copy));
	const old = new Map(previous.books.map((b) => [b.id, b]));
	const current = new Map(s.books.map((b) => [b.id, b]));
	const removed = previous.books
		.filter((b) => !current.has(b.id))
		.map((b) => b.id);
	const changed = s.books.filter((b) => b.revision !== old.get(b.id)?.revision);
	const oldEvents = new Map(
		previous.history.map((e, i) => [
			e.id,
			{ e, seq: page.events[i].seq, text: page.events[i].event },
		]),
	);
	const history = new Set(s.history.map((e) => e.id));
	const added = s.history.filter((e) => !oldEvents.has(e.id));
	const dropped = [...oldEvents.values()].filter(({ e }) => !history.has(e.id));
	const seq = h.seq + Math.max(1, added.length);
	const writes = [
		sql(
			`INSERT INTO receipts VALUES(?,?,?,(SELECT ? FROM roots WHERE owner=? AND epoch=? AND seq=?))`,
			owner,
			op.operation,
			digest,
			seq,
			owner,
			h.epoch,
			h.seq,
		),
		sql("INSERT INTO effects VALUES(?,?,?)", owner, op.operation, json(result)),
	];
	const { books, history: events, ...extra } = s;
	writes.push(
		sql(
			"UPDATE roots SET seq=?,floor=?,titles=?,history=?,extra=?,base_revision=? WHERE owner=?",
			seq,
			seq,
			books.length,
			events.length,
			bounded({ state: extra, meta: copy.meta }),
			copy.revision,
			owner,
		),
	);
	if (removed.length) {
		writes.push(
			sql(
				`UPDATE works SET revision=revision+1,work=NULL,aliases=NULL,sources=NULL,progress=NULL,observations=NULL,cover=NULL,seq=?
 WHERE owner=? AND id IN(SELECT value FROM json_each(?))`,
				seq,
				owner,
				json(removed),
			),
			sql(
				"DELETE FROM refs WHERE owner=? AND id IN(SELECT value FROM json_each(?))",
				owner,
				json(removed),
			),
		);
	}
	// Retain ordinals for existing books. Normal adds prepend, intake appends.
	const positions = new Map(page.works.map((r) => [r.id, r.ordinal]));
	let first = Math.min(0, ...positions.values()) - changed.length,
		last = Math.max(0, ...positions.values()) + 1;
	const rows = changed.map((b) => [
		owner,
		b.id,
		b.revision,
		seq,
		positions.get(b.id) ?? (op.intake ? last++ : first++),
		...columns(b),
	]);
	if (rows.length)
		writes.push(
			sql(
				`INSERT INTO works SELECT ${rows[0].map((_, i) => `json_extract(value,'$[${i}]')`).join(",")} FROM json_each(?) WHERE true
 ON CONFLICT(owner,id) DO UPDATE SET revision=excluded.revision,seq=excluded.seq,work=excluded.work,aliases=excluded.aliases,sources=excluded.sources,
 progress=excluded.progress,observations=excluded.observations,cover=excluded.cover WHERE works.work IS NOT NULL`,
				bounded(rows),
			),
		);
	const refs = [],
		parts = [];
	for (const b of changed)
		if (b.cover.asset) refs.push([owner, b.id, b.cover.asset]);
	for (const hash of ids)
		if (!beforeFiles.includes(hash)) {
			const data = webp(copy.files[hash]);
			for (let i = 0; i < data.length; i += 256000)
				parts.push([owner, hash, i / 256000, data.slice(i, i + 256000)]);
		}
	writes.push(
		...insertRows(sql, "refs", refs, true),
		...insertRows(sql, "media", parts),
	);
	const unused = beforeFiles.filter((hash) => !ids.has(hash));
	if (unused.length)
		writes.push(
			sql(
				"DELETE FROM media WHERE owner=? AND hash IN(SELECT value FROM json_each(?))",
				owner,
				json(unused),
			),
			sql(
				"DELETE FROM refs WHERE owner=? AND hash IN(SELECT value FROM json_each(?))",
				owner,
				json(unused),
			),
		);
	if (dropped.length)
		writes.push(
			sql(
				`DELETE FROM events WHERE owner=? AND (id,seq) IN(SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]') FROM json_each(?))`,
				owner,
				bounded(dropped.map(({ e, seq }) => [e.book, seq])),
			),
		);
	// Recompute reverse bridges for chains altered by an undo.
	const cursor = new Map(current),
		updates = [];
	for (const e of s.history) {
		const prior = oldEvents.get(e.id);
		const text = compact(cursor.get(e.book), e);
		if (!prior || text !== prior.text)
			updates.push([owner, e.book, prior?.seq ?? seq - added.indexOf(e), text]);
		cursor.set(e.book, e.before ?? e.after);
	}
	if (updates.length)
		writes.push(
			sql(
				`INSERT INTO events SELECT ?,json_extract(value,'$[1]'),json_extract(value,'$[2]'),json_extract(value,'$[3]') FROM json_each(?) WHERE true
 ON CONFLICT(owner,id,seq) DO UPDATE SET event=excluded.event`,
				owner,
				bounded(updates),
			),
		);
	const cost =
		16 +
		2 *
			(rows.length +
				removed.length +
				refs.length +
				parts.length +
				updates.length +
				dropped.length +
				page.media.length +
				previous.history.filter(
					(e) => removed.includes(e.book) && e.after.cover.asset,
				).length);
	writes.push(
		sql(
			"UPDATE footprint SET bytes=bytes+? WHERE owner=?",
			bytes(json([rows, updates, parts, copy.meta])) + 256,
			owner,
		),
	);
	await db.batch([reserve(db, cost, identity), ...writes]);
	return { operation: op.operation, epoch: h.epoch, seq, result };
}

async function apply(db, identity, op) {
	const { owner } = identity,
		sql = sqlFor(db);
	check(op.protocol === 1 && z.uuid().safeParse(op.operation).success);
	if (op.action === "edit" || op.action === "opened") {
		let cost = 0;
		const guarded = {
			prepare: db.prepare.bind(db),
			batch: async (writes) =>
				db.batch([
					reserve(db, 10, identity),
					sql("UPDATE footprint SET bytes=bytes+? WHERE owner=?", cost, owner),
					...writes,
				]),
		};
		const receipt = await replica(guarded, identity, (size) => {
			cost = size;
		}).apply(op);
		return {
			...receipt,
			result: { undo: sha(json([owner, op.epoch, op.operation])) },
		};
	}
	check(op.action === "change");
	const digest = sha(json(op));
	const existing = await sql(
		`SELECT r.digest,r.seq,e.result FROM receipts r JOIN effects e USING(owner,operation) JOIN roots USING(owner)
 WHERE owner=? AND operation=? AND epoch=?`,
		owner,
		op.operation,
		op.epoch,
	).first();
	if (existing) {
		check(existing.digest === digest, "conflict");
		return {
			operation: op.operation,
			epoch: op.epoch,
			seq: existing.seq,
			result: JSON.parse(existing.result),
		};
	}
	return bulk(db, identity, await head(db, identity), op, digest);
}

export async function entities(request, db, user, headers) {
	const reply = (status, data) =>
		Response.json(data ?? {}, { status, headers });
	if (request.headers.get("x-qrub-profile") !== user.subject || !user.entities)
		return reply(403);
	const identity = { owner: user.subject, session: user.session },
		sql = sqlFor(db);
	const { owner } = identity;
	try {
		if (!(await drain(db, owner, 6))) return reply(503);
		if (request.method === "GET") {
			const search = new URL(request.url).searchParams;
			const h = await head(db, identity);
			if (!search.has("table")) {
				if (!h) return reply(200, { empty: true });
				if (search.get("full") !== "1") delete h.extra;
				return reply(200, h);
			}
			check(h && search.get("tag") === tagOf(h), "conflict");
			const since = Number(search.get("since"));
			check(
				Number.isSafeInteger(since) &&
					since >= 0 &&
					since <= h.seq &&
					(!since || since >= h.floor),
				"conflict",
			);
			const rows = await readPage(
				sql,
				owner,
				search.get("table"),
				search.get("key"),
				Number(search.get("n")),
				since,
			);
			check(tagOf(await head(db, identity)) === tagOf(h), "conflict");
			return reply(200, rows);
		}
		if (
			request.method !== "POST" ||
			request.headers.get("content-type") !== "application/json"
		)
			return reply(403);
		const length = Number(request.headers.get("content-length"));
		if (!length || length > maxBody) return reply(413);
		if (
			!(await within(db, "writes-day", 6000, 86400000)) ||
			!(await within(db, `write:${owner}`, 30))
		)
			return reply(429);
		const input = await request.json();
		if (input.action === "preferences") {
			const value = json(appearance.parse(input.value));
			check(
				typeof input.previous === "string" &&
					input.previous.length <= 1024 &&
					typeof input.epoch === "string" &&
					input.epoch.length <= 128,
			);
			const [, updated] = await db.batch([
				reserve(db, 3, identity),
				sql(
					"UPDATE roots SET preferences=? WHERE owner=? AND epoch=? AND preferences=? AND NOT EXISTS(SELECT 1 FROM staging WHERE owner=?)",
					value,
					owner,
					input.epoch,
					input.previous,
					owner,
				),
			]);
			check(updated.meta.changes === 1, "conflict");
			return reply(200, {});
		}
		if (input.action === "enable")
			return reply(200, await bootstrap(db, identity, input.source));
		if (["clear", "fresh", "delete"].includes(input.action)) {
			await erase(db, identity, input);
			// The decision is durable. A later cleanup failure must not invite a repeat.
			const complete = await drain(db, owner).catch(() => false);
			const response = reply(200, { complete });
			if (input.action === "delete") clearCookies(response.headers);
			return response;
		}
		return reply(200, await apply(db, identity, input));
	} catch (e) {
		if (/allowance|reserved/.test(e.message)) return reply(429);
		if (/footprint|bytes BETWEEN|limit|too large|snapshotSize/.test(e.message))
			return reply(413);
		if (
			/conflict|resync|receipt|reused|constraint|migration|session|changed during/i.test(
				e.message,
			)
		)
			return reply(409);
		if (e.name === "ZodError" || ["duplicate", "invalid"].includes(e.message))
			return reply(400);
		return reply(503);
	}
}
