// Offline operator library. No credentials, remote connector or HTTP route.
import { isDeepStrictEqual } from "node:util";
import { gunzipSync } from "node:zlib";
import { chunks } from "../experiments/sync/pilot.ts";
import { plan, recover, root } from "../src/sync/recovery.ts";
import { sha } from "../src/digest.ts";
import { decode, type Library } from "../src/browserLibrary.ts";
import { prepareSnapshot } from "../src/snapshot.ts";
import { check } from "../src/state.ts";
import { bytes, json } from "../src/sync/codec.ts";
import { reserve, sqlFor } from "./lifecycle.mjs";
import type { Database, Identity } from "../experiments/sync/fixture.ts";

type Verify = (library: Library) => Promise<void>;
export async function migrate(
	db: Database,
	identity: Identity,
	verify: Verify,
	afterPage?: (page: number) => void,
) {
	const { owner, session } = identity,
		sql = sqlFor(db);
	const old = await sql(
		"SELECT revision,payload FROM libraries WHERE owner=?",
		owner,
	).first();
	check(old, "missing snapshot");
	const { payload, revision } = old;
	const raw = Buffer.from(payload, "base64");
	check(raw.length <= 1200000 && raw.toString("base64") === payload);
	const source = decode(
		gunzipSync(raw, { maxOutputLength: 24000000 }).toString("utf8"),
	);
	await prepareSnapshot(json(source));
	const fingerprint = sha(json(["entities-1", revision, payload]));
	const prior = await sql(
		"SELECT epoch,fingerprint,page FROM roots JOIN staging USING(owner) WHERE owner=?",
		owner,
	).first();
	check(!prior || prior.fingerprint === fingerprint, "source changed");
	const epoch = prior?.epoch ?? crypto.randomUUID();
	let page = 0,
		size = 0;
	for (const group of chunks(plan(epoch, identity, source, {}, revision))) {
		size += bytes(json(group));
		check(size <= 14000000, "capacity");
		if (++page <= (prior?.page ?? 0)) continue;
		const writes = group.map((row) => sql(row.sql, ...row.values));
		if (page === 1)
			writes.push(
				sql("INSERT INTO staging VALUES(?,?,?)", owner, fingerprint, page),
			);
		else
			writes.unshift(
				sql(
					`INSERT OR REPLACE INTO staging VALUES(
 (SELECT owner FROM staging JOIN roots USING(owner) WHERE owner=? AND epoch=? AND fingerprint=? AND page=?),?,?)`,
					owner,
					epoch,
					fingerprint,
					page - 1,
					fingerprint,
					page,
				),
			);
		await db.batch([reserve(db, writes.length * 2 + 2, identity), ...writes]);
		afterPage?.(page);
	}
	const copy = await recover(db, identity, fingerprint);
	check(isDeepStrictEqual(copy, source), "migration mismatch");
	await verify(copy);
	// Only this transaction switches authority. Failure keeps the source frozen
	// and readable, and the next run can resume verification with a new session.
	await db.batch([
		reserve(db, 10, identity),
		sql(
			`INSERT INTO footprint VALUES(
 (SELECT owner FROM roots JOIN staging USING(owner) JOIN libraries USING(owner) JOIN sessions USING(owner)
 WHERE owner=? AND digest=? AND epoch=? AND fingerprint=? AND page=? AND revision=? AND payload=?),?)`,
			owner,
			session,
			epoch,
			fingerprint,
			page,
			revision,
			payload,
			size,
		),
		sql("DELETE FROM staging WHERE owner=?", owner),
		sql("DELETE FROM libraries WHERE owner=? AND revision=?", owner, revision),
	]);
	return root(db, identity);
}

// Execute with writes frozen. Rehearse in an independent empty destination.
// Never publish a rollback artifact if edits or erasure raced verification.
export async function latestRollback(
	db: Database,
	identity: Identity,
	verify: Verify,
) {
	const sql = sqlFor(db);
	const before = await root(db, identity);
	const copy = await recover(db, identity);
	const snapshot = await prepareSnapshot(json(copy));
	await verify(copy);
	const after = await root(db, identity);
	check(
		before.epoch === after.epoch &&
			before.seq === after.seq &&
			!(await sql(
				"SELECT 1 FROM erasures WHERE owner=?",
				identity.owner,
			).first()),
		"changed during rollback",
	);
	return { tag: after.epoch + "." + after.seq, payload: snapshot.body };
}

// Compare an isolated restore against the current database before allowing
// reads. Never restore a whole database in place. A mismatch blocks release,
// including an individually deleted series or a changed post-reset library.
export async function verifyRecovery(current: Database, candidate: Database) {
	check(current !== candidate, "independent restore required");
	const live = sqlFor(current),
		copy = sqlFor(candidate);
	await candidate.batch([
		copy("DELETE FROM sessions"),
		copy("DELETE FROM login_attempts"),
	]);
	for (const db of [live, copy]) {
		check(
			!(await db(
				"SELECT 1 FROM staging UNION ALL SELECT 1 FROM erasures LIMIT 1",
			).first()),
			"pending changes",
		);
	}
	const manifest = async (db) =>
		(
			await db(`SELECT a.owner,a.google,r.epoch,r.seq,l.revision FROM accounts a
 LEFT JOIN roots r USING(owner) LEFT JOIN libraries l USING(owner) ORDER BY a.owner`).all()
		).results;
	const restored = await manifest(copy);
	for (const row of restored) {
		const fence = await live(
			"SELECT action FROM retirements WHERE fingerprint=?",
			sha(row.owner),
		).first();
		check(fence?.action !== "delete", "retired account");
	}
	check(
		isDeepStrictEqual(restored, await manifest(live)),
		"restored revisions differ",
	);
}
