import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import test, { type TestContext } from "node:test";
import sharp from "sharp";
import { pack, replace, stage } from "../server/backup.ts";
import { record, sha, Store } from "../server/state.ts";
import { blank } from "../src/domain.ts";

function disposable(t: TestContext) {
	const root = mkdtempSync("/tmp/qrub-recovery-");
	const store = new Store(root, true);
	t.after(() => {
		store.db.close();
		rmSync(root, { recursive: true });
	});
	return store;
}

test("portable recovery keeps artwork referenced only by history", async (t) => {
	const source = disposable(t);
	const destination = disposable(t);
	const cover = await sharp({
		create: { width: 48, height: 72, channels: 3, background: "#ff906d" },
	})
		.webp()
		.toBuffer();
	const id = source.put(cover);
	source.transaction((s) => {
		const b = blank("harbour", "Glass Harbour");
		s.books.push(b);
		const before = structuredClone(b);
		before.cover.state = "manual";
		before.cover.asset = id;
		record(s, b, "cover", before);
	});
	const text = pack(source, "portable");
	const raw = JSON.parse(text);
	assert.equal(raw.assets[id], cover.toString("base64"));
	const empty = destination.read();
	for (const invalid of [
		{ ...raw, assets: {} },
		{ ...raw, assets: { [id]: Buffer.from("corrupt").toString("base64") } },
		{ ...raw, "library.json": raw["library.json"] + " " },
	]) {
		await assert.rejects(stage(destination, JSON.stringify(invalid)));
	}
	await assert.rejects(
		stage(destination, pack(source, "json")),
		/missingAsset/,
	);
	const preview = await stage(destination, text);
	assert.deepEqual(destination.read(), empty);
	assert.equal(destination.asset(id), null);
	replace(destination, preview, sha(JSON.stringify(empty)));
	assert.deepEqual(destination.read().history, source.read().history);
	assert.deepEqual(destination.asset(id), cover);
	assert.deepEqual(
		JSON.parse(pack(destination, "portable")).assets,
		raw.assets,
	);
});

test("a change after preview prevents replacing the newer SQLite library", async (t) => {
	const store = disposable(t);
	const text = pack(store, "portable");
	const expected = sha(JSON.stringify(store.read()));
	const preview = await stage(store, text);
	store.transaction((s) => {
		const b = blank("station", "Hollow Station");
		s.books.push(b);
		record(s, b, "add");
	});
	const updated = pack(store, "portable");
	assert.throws(() => replace(store, preview, expected), /conflict/);
	assert.equal(pack(store, "portable"), updated);
});
