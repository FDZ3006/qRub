// Run as a separate process, using exactly the same seeds as the snapshot lab.
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { fixture } from "../experiments/sync/fixture.ts";
import { replica } from "../experiments/sync/engine.ts";
import { stage, recover } from "../experiments/sync/recovery.ts";
import { edit } from "./sync-fixture.mts";
import type { Library } from "../src/browserLibrary.ts";

export async function measureEntities(input: Library) {
	const raw = JSON.stringify(input);
	const db = fixture(),
		actor = db.login("a".repeat(64), "fixture");
	const pages = () =>
		Number(db.db.prepare("PRAGMA page_count").get()?.page_count);
	const before = pages();
	let cursor = await stage(db, actor, input);
	const storage =
		(pages() - before) *
		Number(db.db.prepare("PRAGMA page_size").get()?.page_size);
	const compactBytes = db.db
		.prepare("SELECT sum(length(CAST(event AS BLOB))) AS bytes FROM events")
		.get()?.bytes;
	assert.deepEqual(await recover(db, actor), input);
	const client = replica(db, actor);
	const times = [];
	let put = 0,
		download = 0,
		rows = 0;
	for (let i = 0; i < 9; i++) {
		const { generation, ...command } = edit(input.state, i);
		const op = {
			...command,
			epoch: cursor.epoch,
			operation: crypto.randomUUID(),
			protocol: 1,
		};
		const body = JSON.stringify(op);
		const changes = () =>
			Number(db.db.prepare("SELECT total_changes() AS n").get()?.n);
		const startRows = changes();
		const start = performance.now();
		await client.apply(JSON.parse(body));
		const next = await client.pull(cursor);
		times.push(performance.now() - start);
		assert.equal(next.changes.length, 1);
		assert.equal(next.changes[0].book?.position, command.patch.position);
		if (!i) {
			put = Buffer.byteLength(body);
			download = Buffer.byteLength(JSON.stringify(next));
			rows = changes() - startRows;
			assert.ok(put < 5000);
		}
		cursor = next.cursor;
	}
	const after = await recover(db, actor);
	assert.equal(after.state.history.length, input.state.history.length + 9);
	assert.deepEqual(after.state.history.slice(9), input.state.history);
	db.db.close();
	return {
		rawBytes: Buffer.byteLength(raw),
		gzipBytes: gzipSync(raw).length,
		storage,
		compactBytes,
		put,
		download,
		rows,
		medianMs: +times
			.slice(2)
			.sort((a, b) => a - b)[3]
			.toFixed(2),
	};
}
