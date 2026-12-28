import { sha } from "../src/digest.ts";
import { initial, check } from "../src/state.ts";

export const sqlFor =
	(db) =>
	(sql, ...values) =>
		db.prepare(sql).bind(...values);
const day = 86400000;

// A missing scalar result violates NOT NULL, rolling back the entire batch.
// Leave 15k of our 55k estimate for erasure, separate from login and other apps.
export function reserve(db, units, identity, cleanup = false) {
	const now = Date.now(),
		bucket = Math.floor(now / day);
	const max = cleanup ? 55000 : 40000;
	const session = identity
		? `AND EXISTS(SELECT 1 FROM sessions WHERE owner=? AND digest=? AND started>? AND touched>?)
 AND NOT EXISTS(SELECT 1 FROM erasures WHERE owner=?)`
		: "";
	return sqlFor(db)(
		`INSERT INTO allowance VALUES(?,(SELECT ? WHERE
 COALESCE((SELECT reserved FROM allowance WHERE day=?),0)+?<=? ${session}))
 ON CONFLICT(day) DO UPDATE SET reserved=reserved+excluded.reserved`,
		bucket,
		units,
		bucket,
		units,
		max,
		...(identity
			? [
					identity.owner,
					identity.session,
					now - 30 * day,
					now - 7 * day,
					identity.owner,
				]
			: []),
	);
}
export const tagOf = (row) => (row ? `${row.epoch}.${row.seq}` : "empty");

export async function erase(db, identity, { action, phrase, tag }) {
	const { owner, session } = identity,
		sql = sqlFor(db);
	check(
		["clear", "fresh", "delete"].includes(action) &&
			phrase === { clear: "CLEAR", fresh: "RESET", delete: "DELETE" }[action],
	);
	const closing = action === "delete";
	const proof = closing
		? "AND EXISTS(SELECT 1 FROM delete_proofs WHERE session=? AND tag=? AND expires>?)"
		: "";
	const mark = sql(
		`INSERT INTO erasures SELECT ?,?,?,? WHERE
 COALESCE((SELECT epoch||'.'||seq FROM roots WHERE owner=?),'empty')=?
 AND NOT EXISTS(SELECT 1 FROM staging WHERE owner=?)
 AND NOT EXISTS(SELECT 1 FROM libraries WHERE owner=?)
 ${proof} RETURNING owner`,
		owner,
		action,
		crypto.randomUUID(),
		Date.now(),
		owner,
		tag,
		owner,
		owner,
		...(closing ? [session, tag, Date.now()] : []),
	);
	// Make the decision, invalidate old writers and revoke sessions atomically.
	const writes = [
		reserve(db, 32, identity, true),
		mark,
		sql(
			`INSERT INTO retirements SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM erasures WHERE owner=?)
 ON CONFLICT(fingerprint) DO UPDATE SET action=excluded.action,expires=excluded.expires`,
			sha(owner),
			action,
			Date.now() + 8 * day,
			owner,
		),
		sql(
			"DELETE FROM delete_proofs WHERE session IN(SELECT digest FROM sessions WHERE owner=?) AND EXISTS(SELECT 1 FROM erasures WHERE owner=?)",
			owner,
			owner,
		),
	];
	if (closing)
		writes.push(
			sql(
				"DELETE FROM login_attempts WHERE google=(SELECT google FROM accounts WHERE owner=?) AND EXISTS(SELECT 1 FROM erasures WHERE owner=?)",
				owner,
				owner,
			),
			sql(
				"DELETE FROM sessions WHERE owner=? AND EXISTS(SELECT 1 FROM erasures WHERE owner=?)",
				owner,
				owner,
			),
		);
	const results = await db.batch(writes);
	check(results[1].meta.changes === 1, "conflict");
}

// One bounded page at a time. Child rows go first to avoid unmetered cascades.
// A retired job token cannot affect a subsequent library.
export async function sweep(db, owner) {
	const sql = sqlFor(db);
	const job = await sql("SELECT * FROM erasures WHERE owner=?", owner).first();
	if (!job) return true;
	const tables = [
		["events", "id,seq"],
		["refs", "id,hash"],
		["media", "hash,part"],
		["receipts", "operation"],
		["effects", "operation"],
		["works", "id"],
	];
	// D1 limits compound SELECT terms. Scalar subqueries keep the check
	// to one statement with a fixed upper bound on visited rows.
	const counts = await sql(
		"SELECT " +
			tables
				.map(
					([table]) =>
						`(SELECT count(*) FROM (SELECT 1 FROM ${table} WHERE owner=? LIMIT 256)) AS ${table}`,
				)
				.join(","),
		...tables.map(() => owner),
	).first();
	const pending = tables.find(([table]) => counts[table] > 0);
	if (pending) {
		const [table, keys] = pending;
		const remove = sql(
			`DELETE FROM ${table} WHERE owner=? AND (${keys}) IN
  (SELECT ${keys} FROM ${table} WHERE owner=? LIMIT 256)
  AND EXISTS(SELECT 1 FROM erasures WHERE owner=? AND epoch=?)`,
			owner,
			owner,
			owner,
			job.epoch,
		);
		await db.batch([reserve(db, 2 * counts[table] + 3, null, true), remove]);
		return false;
	}
	const guard = "EXISTS(SELECT 1 FROM erasures WHERE owner=? AND epoch=?)";
	const args = [owner, owner, job.epoch];
	const writes = [reserve(db, 12, null, true)];
	if (job.action === "delete") {
		writes.push(
			sql(`DELETE FROM roots WHERE owner=? AND ${guard}`, ...args),
			sql(`DELETE FROM accounts WHERE owner=? AND ${guard}`, ...args),
		);
	} else {
		const { books, history, ...state } = initial();
		writes.push(
			sql(
				`UPDATE roots SET epoch=?,seq=0,floor=0,titles=0,history=0,extra=?,base_revision=base_revision+1,
  preferences=CASE WHEN ?='fresh' THEN '{}' ELSE preferences END WHERE owner=? AND ${guard}`,
				job.epoch,
				JSON.stringify({ state, meta: {} }),
				job.action,
				...args,
			),
			sql(`UPDATE footprint SET bytes=0 WHERE owner=? AND ${guard}`, ...args),
		);
	}
	writes.push(
		sql("DELETE FROM erasures WHERE owner=? AND epoch=?", owner, job.epoch),
	);
	await db.batch(writes);
	return true;
}
export async function drain(db, owner, limit = 7) {
	for (let i = 0; i < limit; i++) if (await sweep(db, owner)) return true;
	return false;
}
