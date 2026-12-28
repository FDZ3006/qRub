import { check } from "../../src/state.ts";
import type { Database, Identity } from "./fixture.ts";
import type { Cursor } from "../../src/sync/protocol.ts";
import { root } from "../../src/sync/recovery.ts";

// A coordinated maintenance rehearsal, never an automatic timer. All devices
// must bootstrap again and review unsent work from the retired generation.
export async function retire(
	db: Database,
	identity: Identity,
	preview: Cursor,
) {
	const epoch = crypto.randomUUID();
	const row = await db
		.prepare(`UPDATE roots SET epoch=?,floor=seq
 WHERE owner=? AND epoch=? AND seq=?
 AND EXISTS(SELECT 1 FROM sessions s WHERE s.owner=roots.owner AND digest=?)
 AND NOT EXISTS(SELECT 1 FROM staging WHERE staging.owner=roots.owner)
 RETURNING floor`)
		.bind(epoch, identity.owner, preview.epoch, preview.seq, identity.session)
		.first();
	check(row, "stale preview");
	return { epoch, seq: Number(row.floor) };
}

// Only old receipts and tombstones can be removed. Stop between batches when
// quota runs low. The new epoch must still match inside each DELETE.
export async function sweep(db: Database, identity: Identity, cut: Cursor) {
	const { owner, session } = identity;
	const verify = async () => {
		const current = await root(db, identity);
		check(current.epoch === cut.epoch && current.floor === cut.seq, "resync");
	};
	await verify();
	const guard = `EXISTS(SELECT 1 FROM roots JOIN sessions USING(owner)
 WHERE owner=? AND epoch=? AND floor=? AND digest=?)`;
	const part = (sql: string) =>
		db.prepare(sql).bind(owner, cut.seq, owner, cut.epoch, cut.seq, session);
	const result = await db.batch([
		part(`DELETE FROM receipts WHERE (owner,operation) IN
 (SELECT owner,operation FROM receipts WHERE owner=? AND seq<=? AND ${guard} LIMIT 50)`),
		part(`DELETE FROM works WHERE (owner,id) IN
 (SELECT owner,id FROM works WHERE owner=? AND seq<=? AND work IS NULL AND ${guard} LIMIT 50)`),
	]);
	await verify();
	return result.reduce((total, r) => total + Number(r.meta.changes), 0);
}
