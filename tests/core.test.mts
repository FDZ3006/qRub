import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { Store, sha } from "../server/state.ts";
import {
	allowed,
	publicIP,
	Slow,
	tick,
	recover,
	raster,
	choose,
} from "../server/covers.ts";
import { mapping, merge } from "../server/import.ts";
import { mutate } from "../server/service.ts";
import { pack, stage, replace, csvField } from "../server/backup.ts";
import { blank, shelf, step, validURL, target } from "../src/domain.ts";
const create = () => new Store(mkdtempSync("/tmp/qrub-"), true);
const sheet = (rows) => ({
	rows: Object.fromEntries(rows.map((v, i) => [i + 5, v])),
	links: {},
	formulas: {},
});
const input = {
	"Master Database": sheet(
		["a", "b"].map((N) => ({
			N,
			A: "Book " + N,
			K: "Vol",
			G: "site",
			F: "Reading",
			S: "1",
			T: "https://example.org/" + N,
			B: "1",
			C: "3",
			O: "1",
		})),
	),
	"Update Log": sheet(["a", "b"].map((A) => ({ A, G: "Bookmark Asura" }))),
	"Source Archive": {
		...sheet(
			["a", "b"].map((B) => ({
				B,
				A: B,
				H: "site",
				I: "example.net",
				E: "page",
			})),
		),
		links: { L5: "https://example.net/a", L6: "https://example.net/b" },
	},
	Konfirmasi: sheet([]),
	"Cek Rilisan": sheet([]),
};
function send(store, msg, buf?) {
	const s = store.read(),
		b = s.books[0];
	return mutate(
		store,
		{ generation: s.generation, revision: b?.revision, id: b?.id, ...msg },
		buf,
	);
}
const add = (store, title = "Sample") =>
	send(store, { action: "add", title, url: "" });
const edit = (store, patch) => send(store, { action: "edit", patch });
const mode = (store, value) => send(store, { action: "mode", value });
const image = await raster(
	await sharp({
		create: { width: 80, height: 120, channels: 3, background: "red" },
	})
		.png()
		.toBuffer(),
);
test("position boundaries, edition, reliability and status", () => {
	const b = {
		...blank("a", "Sample"),
		position: "0",
		scope: "A",
		latestScope: "A",
		certainty: "confirmed",
	};
	for (const [n, v] of [
		[0, "Caught Up"],
		[1, "Almost Caught Up"],
		[10, "Almost Caught Up"],
		[11, "Catch Up"],
		[49, "Catch Up"],
		[50, "Binge Ready"],
		[99, "Binge Ready"],
		[100, "Marathon Ready"],
	]) {
		b.latest = String(n);
		assert.equal(shelf(b), v);
		assert.equal(b.status, "Unknown");
	}
	assert.equal(step(b), "1");
	for (const patch of [
		{ latest: null },
		{ latestScope: "B" },
		{ latest: "0.5" },
		{ position: "101" },
		{ stale: true },
		{ position: "Special" },
		{ archived: true },
	]) {
		const item = { ...b, ...patch };
		assert.equal(shelf(item), "");
	}
	for (const position of [null, "38.5", "Prologue", "Season 1"])
		assert.equal(step({ ...b, position }), null);
	assert.equal(shelf({ ...b, position: "38.5", latest: "38.5" }), "Caught Up");
	assert.equal(shelf({ ...b, certainty: "estimated" }), "Unknown Progress");
	const invalidLink = new URL("https://example.org");
	invalidLink.username = "fixture";
	invalidLink.password = crypto.randomUUID();
	for (const u of [
		"file:///a",
		invalidLink.href,
		"javascript:void(0)",
		"/x",
	])
		assert(!validURL(u));
});
test("staging, idempotent import, manual changes, reorder, rollback, restart", () => {
	let db = create();
	db.transaction((s) => merge(s, mapping(input)));
	const a = db.read().books[0];
	send(db, { action: "opened", source: a.sources[1].id });
	assert.equal(target(db.read().books[0]), undefined);
	edit(db, {
		favorite: true,
		position: null,
		notes: "edit",
		preferred: a.sources[1].id,
		resume: a.sources[0].id,
		archived: true,
	});
	send(db, { action: "cover" }, image);
	add(db, "Unrelated");
	const expected = db.read();
	const changed = structuredClone(input);
	changed["Master Database"] = sheet(
		Object.values(input["Master Database"].rows).reverse(),
	);
	db.transaction((s) => assert.equal(merge(s, mapping(changed)).skipped, 2));
	const path = db.root;
	db.db.close();
	db = new Store(path);
	assert.deepEqual(db.read(), expected);
	assert.equal(db.read().books[1].position, null);
	assert.equal(db.read().books[1].cover.locked, true);
	changed["Master Database"].rows[5].A = "Conflict";
	assert.throws(() =>
		db.transaction((s) => {
			s.books.shift();
			merge(s, mapping(changed));
		}),
	);
	assert.deepEqual(db.read(), expected);
	changed["Master Database"].rows[5].N = "a";
	assert.throws(() => mapping(changed));
	db.db.close();
});
test("opened vs completed, stale writes and selective undo", () => {
	const db = create();
	send(db, { action: "add", title: "Sample", url: "https://example.net/" });
	send(db, {
		action: "edit",
		patch: { position: "11", scope: "A", certainty: "confirmed" },
		complete: true,
	});
	send(db, { action: "opened", source: "main" });
	const h = edit(db, { position: "22" });
	edit(db, { notes: "retained" });
	send(db, { action: "undo", event: h.undo });
	const b = db.read().books[0];
	assert.equal(b.position, "11");
	assert.equal(b.completed.label, "11");
	assert.equal(b.notes, "retained");
	assert.throws(() =>
		send(db, { action: "edit", revision: 0, patch: { notes: "bad" } }),
	);
	assert.throws(() =>
		send(db, { action: "edit", patch: { preferred: "orphan" } }),
	);
	db.db.close();
});
test("persistent jobs: disable, slow response, backoff, restart and manual wins", async () => {
	const db = create();
	add(db);
	let n = 0;
	const mock = async () => {
		n++;
		throw new Slow(400000);
	};
	const now = Date.now();
	await tick(db, mock, now);
	assert.equal(n, 0);
	mode(db, "on");
	mode(db, "on");
	await tick(db, mock, now);
	await tick(db, mock, now + 300000);
	assert.equal(n, 1);
	mode(db, "paused");
	await tick(db, mock, now + 500000);
	assert.equal(n, 1);
	mode(db, "on");
	db.transaction((s) => {
		s.books[0].cover.state = "loading";
	});
	const other = new Store(db.root);
	recover(other);
	assert.equal(other.read().books[0].cover.state, "queued");
	other.db.close();
	await tick(db, mock, now + 500000);
	await tick(db, mock, now + 1000000);
	assert.equal(db.read().books[0].cover.state, "failed");
	const opt = { work: "OL1W", image: 42, title: "Sample", author: "Anonymous" };
	send(db, { action: "cover", op: "reset" });
	await tick(db, async () => [opt], now + 2000000);
	assert.equal(db.read().books[0].cover.state, "ambiguous");
	send(db, { action: "cover", op: "choose", value: 42 });
	assert.equal(db.read().books[0].cover.choice.image, 42);
	send(db, {
		action: "add",
		title: "Sample 2",
		url: "https://openlibrary.org/works/OL1W",
	});
	await tick(db, async () => [{ ...opt, title: "Sample 2" }], now + 3000000);
	assert.equal(db.read().books[0].cover.state, "matched");
	add(db, "Late");
	await tick(
		db,
		async () => {
			send(db, { action: "cover" }, image);
			return [opt];
		},
		now + 4000000,
	);
	assert.equal(db.read().books[0].cover.asset, sha(image));
	mode(db, "off");
	db.db.close();
});
test("allowlist, invalid media and CSV", async () => {
	for (const addr of [
		"::1",
		"127.0.0.1",
		"10.0.0.1",
		"::ffff:192.168.0.1",
		"169.254.0.1",
	])
		assert(!publicIP(addr));
	for (const u of [
		"https://example.org/search.json",
		"file:///tmp/file",
		"https://openlibrary.org:8000/search.json",
		"https://archive.org/anything",
	])
		assert(!allowed(new URL(u)));
	assert(allowed(new URL("https://openlibrary.org/search.json")));
	await assert.rejects(raster(Buffer.from("<svg/>")));
	await assert.rejects(raster(Buffer.alloc(6000001)));
	for (const v of [" +1", "\t@link", "\r=cmd", "\u0000-1"])
		assert(csvField(v).startsWith("\"'"));
	assert.equal(csvField('a"b'), '"a""b"');
});
test("portable restore, different root, malformed packages, snapshot and apply failure", async () => {
	const a = create(),
		b = create();
	add(a);
	add(b, "Prior");
	send(a, { action: "cover" }, image);
	mode(a, "on");
	const expected = a.read();
	const file = pack(a, "portable");
	const old = b.read(),
		digest = sha(JSON.stringify(old));
	const copy = await stage(b, file);
	assert.deepEqual(b.read(), old);
	await assert.rejects(stage(b, pack(a, "json")));
	await assert.rejects(stage(b, "{"));
	for (const change of [
		(p) => (p["manifest.json"].version = 0),
		(p) => (p.assets = {}),
		(p) => (p.assets[sha(image)] = "broken"),
		(p) => (p.assets["../file"] = "X"),
		(p) => (p["manifest.json"].checksum = "bad"),
	]) {
		const p = JSON.parse(file);
		change(p);
		await assert.rejects(stage(b, JSON.stringify(p)));
	}
	for (const change of [
		(s) => s.books.push(s.books[0]),
		(s) => (s.history[0].book = "orphan"),
		(s) => (s.books[0].last = "bad"),
	]) {
		const p = JSON.parse(file),
			s = JSON.parse(p["library.json"]);
		change(s);
		p["library.json"] = JSON.stringify(s);
		p["manifest.json"].checksum = sha(p["library.json"]);
		await assert.rejects(stage(b, JSON.stringify(p)));
	}
	const snap = b.snapshot;
	b.snapshot = () => {
		throw Error("unavailable");
	};
	assert.throws(() => replace(b, copy, digest));
	b.snapshot = snap;
	const broken = structuredClone(copy);
	broken.images.set("bad", Buffer.from("bad"));
	assert.throws(() => replace(b, broken, digest));
	assert.deepEqual(b.read(), old);
	replace(b, copy, digest);
	const restored = b.read();
	assert.deepEqual(
		{ ...restored, generation: expected.generation, mode: expected.mode },
		expected,
	);
	assert.equal(restored.mode, "off");
	assert.equal(sha(b.asset(sha(image))), sha(image));
	assert.equal((await sharp(b.asset(sha(image))).metadata()).width, 80);
	a.db.close();
	b.db.close();
});
test("missing storage refuses startup, duplicate candidates and HTTPS references", () => {
	const folder = mkdtempSync("/tmp/qrub-");
	assert.throws(() => new Store(folder));
	const db = new Store(folder, true);
	add(db);
	assert.throws(() => add(db));
	send(db, {
		action: "cover",
		op: "ref",
		value: "https://images.example.org/file.jpg",
	});
	assert.equal(db.read().books[0].cover.state, "restricted");
	send(db, {
		action: "cover",
		op: "ref",
		value: "https://covers.openlibrary.org/b/id/15-M.jpg",
	});
	assert.equal(db.read().books[0].cover.choice.image, 15);
	assert.equal(db.read().mode, "off");
	db.db.close();
});
test("existing and new jobs batch, never leak URL-only labels", async () => {
	const db = create();
	add(db, "North");
	mode(db, "on");
	add(db, "South");
	send(db, {
		action: "add",
		title: "",
		url: "https://example.org/path?key=local",
	});
	let calls = 0;
	await tick(db, async (titles) => {
		calls++;
		assert.deepEqual([...titles].sort(), ["North", "South"]);
		return titles.map((title, i) => ({
			title,
			work: "OL" + i + "W",
			image: i + 1,
			author: "Test",
		}));
	});
	assert.equal(calls, 1);
	assert.deepEqual(
		db.read().books.map((b) => b.cover.state),
		["restricted", "ambiguous", "ambiguous"],
	);
	db.db.close();
});
