import test from "node:test";
import assert from "node:assert/strict";
import { fixture } from "../experiments/sync/fixture.ts";
import {
	rehearse,
	maxPageBytes,
	maxStatements,
} from "../experiments/sync/pilot.ts";
import { recover, root } from "../experiments/sync/recovery.ts";
import { replica } from "../experiments/sync/engine.ts";
import { putImage } from "../src/browserLibrary.ts";
import { seed } from "./sync-fixture.mts";
import { rollback } from "./pilot-rollback.mts";

test("a partial copy stays private through interruption, input changes, and failed rollback", async () => {
	const db = fixture(),
		actor = db.login("a".repeat(64));
	const source = seed(67, 4);
	const asset = putImage(source, Buffer.alloc(590000, 42).toString("base64"));
	source.state.books[0].cover = {
		...source.state.books[0].cover,
		state: "manual",
		asset,
	};
	const checkPage = ({ bytes, statements }) => {
		assert.ok(bytes <= maxPageBytes);
		assert.ok(statements <= maxStatements);
	};
	await assert.rejects(
		rehearse(db, actor, source, rollback, (r) => {
			checkPage(r);
			if (r.page === 2) throw Error("power loss");
		}),
		/power loss/,
	);
	await assert.rejects(replica(db, actor).pull(null), /session/);
	await assert.rejects(
		rehearse(db, actor, { ...source, revision: 2 }, rollback),
		/different source/,
	);
	const pages: number[] = [];
	await assert.rejects(
		rehearse(
			db,
			actor,
			source,
			async () => {
				throw Error("restore failed");
			},
			(r) => {
				checkPage(r);
				pages.push(r.page);
			},
		),
		/restore failed/,
	);
	assert.equal(pages[0], 3);
	assert.ok(pages.length >= 4);
	await assert.rejects(recover(db, actor), /session/);
	const cursor = await rehearse(db, actor, source, rollback, () =>
		assert.fail("duplicated page"),
	);
	assert.deepEqual(await recover(db, actor), source);
	assert.equal((await root(db, actor)).epoch, cursor.epoch);
	await assert.rejects(rehearse(db, actor, source, rollback));
	assert.deepEqual(await recover(db, actor), source);
	db.db.close();
});

test("a failed page rolls back its checkpoint and session revocation blocks activation", async () => {
	const db = fixture(),
		actor = db.login("b".repeat(64)),
		source = seed(50, 4);
	await assert.rejects(
		rehearse(db, actor, source, rollback, () => {
			db.db.exec(
				"CREATE TRIGGER fail BEFORE INSERT ON events BEGIN SELECT RAISE(ABORT,'failed page'); END;",
			);
		}),
		/failed page/,
	);
	assert.equal(db.db.prepare("SELECT page FROM staging").get()?.page, 1);
	db.db.exec("DROP TRIGGER fail");
	await assert.rejects(
		rehearse(db, actor, source, async (copy) => {
			await rollback(copy);
			db.db.exec("DELETE FROM sessions");
		}),
		/stale checkpoint/,
	);
	const renewed = db.login(actor.owner);
	await assert.rejects(root(db, renewed), /session/);
	await rehearse(db, renewed, source, rollback);
	assert.deepEqual(await recover(db, renewed), source);
	db.db.close();
});

test("rollback size guard refuses unsupported input before writing any rows", async () => {
	const db = fixture(),
		actor = db.login("a".repeat(64));
	const source = seed(2, 1);
	source.meta = { padding: "x".repeat(24000000) };
	await assert.rejects(rehearse(db, actor, source, rollback), /snapshotSize/);
	assert.equal(db.db.prepare("SELECT count(*) AS n FROM roots").get()?.n, 0);
	db.db.close();
});
