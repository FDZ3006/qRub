// Offline driver for synthetic fixtures. No HTTP endpoint or remote bindings.
import { deepStrictEqual } from "node:assert";
import type { Library } from "../../src/browserLibrary.ts";
import { sha } from "../../src/digest.ts";
import { check } from "../../src/state.ts";
import { prepareSnapshot } from "../../src/snapshot.ts";
import { bytes, json } from "../../src/sync/codec.ts";
import type { Database, Identity } from "./fixture.ts";
import { plan, recover, root } from "../../src/sync/recovery.ts";

export const maxPageBytes = 384000;
export const maxStatements = 96;
type Write = { sql: string; values: (string | number)[] };
export function* chunks(rows: Iterable<Write>) {
	let first = true;
	let page: Write[] = [],
		size = 0;
	for (const row of rows) {
		const length = bytes(json(row)) + 1;
		check(length <= maxPageBytes - 2048, "oversized statement");
		if (first) {
			yield [row];
			first = false;
			continue;
		}
		// Reserve space for the checkpoint and the array envelope.
		if (
			page.length === maxStatements - 1 ||
			size + length > maxPageBytes - 2048
		) {
			yield page;
			page = [];
			size = 0;
		}
		page.push(row);
		size += length;
	}
	if (page.length) yield page;
}

type Report = { page: number; bytes: number; statements: number };
export async function rehearse(
	db: Database,
	identity: Identity,
	source: Library,
	rollback: (copy: Library) => Promise<void>,
	checkpoint?: (report: Report) => void,
	{
		preferences = {},
		writeAllowance = 16000,
	}: {
		preferences?: Record<string, string>;
		writeAllowance?: number;
	} = {},
) {
	// Local planning guard only. Charge up to two row writes per statement
	// (table and optional secondary index), including the checkpoint. Leave
	// one write available for removing the marker after verification.
	check(
		Number.isSafeInteger(writeAllowance) && writeAllowance >= 1,
		"write budget",
	);
	let remaining = writeAllowance - 1;
	const { owner, session } = identity;
	const text = json(source);
	// Refuse an irreversible switch before creating even a shadow copy.
	await prepareSnapshot(text);
	const fingerprint = sha(
		json([1, maxPageBytes, maxStatements, sha(text), preferences]),
	);
	const prior = await db
		.prepare(`SELECT epoch,fingerprint,page FROM roots JOIN staging USING(owner)
 JOIN sessions USING(owner) WHERE owner=? AND digest=?`)
		.bind(owner, session)
		.first();
	check(!prior || prior.fingerprint === fingerprint, "different source");
	const epoch = prior ? String(prior.epoch) : crypto.randomUUID();
	const committed = Number(prior?.page ?? 0);
	let page = 0;
	for (const rows of chunks(plan(epoch, identity, source, preferences))) {
		if (++page <= committed) continue;
		// A missing or stale checkpoint violates the primary key's NOT NULL
		// constraint and rolls back this page, even if another driver raced us.
		const mark =
			page === 1
				? {
						sql: "INSERT INTO staging VALUES(?,?,?)",
						values: [owner, fingerprint, page],
					}
				: {
						sql: `INSERT OR REPLACE INTO staging VALUES((SELECT owner FROM staging JOIN roots USING(owner)
    JOIN sessions USING(owner) WHERE owner=? AND digest=? AND epoch=? AND fingerprint=? AND page=?),?,?)`,
						values: [
							owner,
							session,
							epoch,
							fingerprint,
							page - 1,
							fingerprint,
							page,
						],
					};
		const writes = page === 1 ? [...rows, mark] : [mark, ...rows];
		const size = bytes(json(writes));
		check(size <= maxPageBytes, "oversized batch");
		check(remaining >= 2 * writes.length, "write budget");
		remaining -= 2 * writes.length;
		await db.batch(
			writes.map(({ sql, values }) => db.prepare(sql).bind(...values)),
		);
		checkpoint?.({ page, bytes: size, statements: writes.length });
	}
	check(page >= committed, "checkpoint");
	const pending = await root(db, identity, true, fingerprint);
	check(pending.epoch === epoch);
	deepStrictEqual(JSON.parse(String(pending.preferences)), preferences);
	const copy = await recover(db, identity, fingerprint);
	deepStrictEqual(copy, JSON.parse(text));
	await rollback(copy);
	const opened = await db
		.prepare(`DELETE FROM staging WHERE owner=? AND fingerprint=? AND page=?
 AND EXISTS(SELECT 1 FROM roots JOIN sessions USING(owner) WHERE owner=? AND digest=? AND epoch=? AND seq=?)
 RETURNING owner`)
		.bind(owner, fingerprint, page, owner, session, epoch, Number(pending.seq))
		.first();
	check(opened?.owner === owner, "stale checkpoint");
	return { epoch, seq: Number(pending.seq) };
}
