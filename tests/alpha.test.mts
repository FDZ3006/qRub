import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { Store, record } from "../server/state.ts";
import { mutate } from "../server/service.ts";
import { Discovery } from "../server/discovery.ts";
import { Slow, allowed, tick } from "../server/covers.ts";
import { assess } from "../server/manga.ts";
import { pack, stage, replace } from "../server/backup.ts";
import { positionType, estimate, blank, gap } from "../src/domain.ts";
const item = {
	id: randomUUID(),
	file: randomUUID() + ".jpg",
	names: ["Sun", "太陽"],
	title: "Sun",
	year: 2010,
	language: "ja",
	format: "comic",
};
function setup() {
	const store = new Store(mkdtempSync("/tmp/qrub-"), true);
	store.transaction((s) => {
		for (const [i, name] of ["Sun", "Moon", "[example.org] /abc"].entries()) {
			const b = blank("b" + i, name);
			b.position = "0";
			b.certainty = "estimated";
			s.books.push(b);
			record(s, b, "import");
		}
	});
	const dex = new Discovery(store);
	const generation = store.read().generation;
	const mode = (value = "trial", ids = ["b0"]) =>
		dex.command({ action: "dexMode", value, ids, generation });
	return { store, dex, mode, generation };
}
test("position confidence, provenance and edition-safe estimated gaps", () => {
	const b = blank("zero", "星");
	assert.equal(positionType(b), "Unsure");
	assert.equal(
		positionType({ ...b, info: { answer: "Sudah baca, lupa chapter" } }),
		"Forgotten",
	);
	b.status = "Plan to Read";
	assert.equal(positionType(b), "Planned");
	Object.assign(b, {
		position: "0",
		latest: "11",
		scope: "S1 / episode",
		latestScope: "S1 / episode",
		certainty: "estimated",
	});
	assert.equal(positionType(b), "Estimated");
	assert.equal(estimate(b), 11);
	assert.equal(gap(b), null);
	assert.equal(estimate({ ...b, stale: true }), null);
	assert.equal(estimate({ ...b, latestScope: "S1 / chapter" }), null);
	assert.equal(estimate({ ...b, position: "1.5" }), null);
	assert.equal(positionType({ ...b, certainty: "confirmed" }), "Known");
});
test("consent, review, trial, stale results, selection, restart and restore", async () => {
	const { store, dex, mode, generation } = setup();
	let n = 0;
	const lookup = async (title) => {
		n++;
		assert.equal(title, "Sun");
		return [item];
	};
	await dex.tick(lookup);
	assert.equal(n, 0);
	assert.throws(() => mode("trial", Array(6).fill("b0")));
	mode();
	await dex.tick(lookup);
	assert.equal(store.read().mode, "off");
	assert.equal(dex.view(store.read().books).entries.length, 2);
	assert.equal(dex.cfg.jobs[0].status, "review");
	assert.equal(store.read().books[0].cover.state, "missing");
	dex.next = 0;
	await dex.tick(lookup);
	assert.equal(n, 1);
	const pick = {
		generation,
		action: "dexPick",
		id: "b0",
		revision: 1,
		value: item.id,
	};
	assert.throws(() => dex.command({ ...pick, value: randomUUID() }));
	dex.command(pick);
	const b = store.read().books[0];
	assert.equal(b.cover.locked, true);
	assert.equal(b.position, "0");
	assert.equal(b.certainty, "estimated");
	assert.equal(new Discovery(store).cfg.mode, "trial");
	assert.throws(() => dex.command(pick));
	assert.equal(
		(await dex.image({ id: "b0" }, async () => Buffer.from("ok"))).toString(),
		"ok",
	);
	mode("paused");
	await assert.rejects(dex.image({ id: "b0" }, async () => Buffer.from("ok")));
	const portable = pack(store, "portable");
	assert.deepEqual(JSON.parse(portable).assets, {});
	const staged = await stage(store, portable);
	replace(
		store,
		staged,
		(await import("../server/state.ts")).sha(JSON.stringify(store.read())),
	);
	assert.equal(new Discovery(store).cfg.mode, "off");
	assert.throws(() => mode("all"));
	store.db.close();
});
test("manual lock and pause win over a pending request, rate limits survive restart", async () => {
	const { store, dex, mode, generation } = setup();
	mode();
	await dex.tick(async () => {
		mode("paused");
		return [item];
	});
	assert.equal(dex.cfg.jobs.length, 0);
	mode("all");
	dex.next = 0;
	await dex.tick(async () => {
		mutate(store, {
			generation,
			id: "b0",
			revision: 1,
			action: "cover",
			op: "lock",
		});
		return [item];
	});
	assert.equal(dex.cfg.jobs.length, 0);
	dex.next = 0;
	await dex.tick(async () => {
		throw new Slow(60000);
	});
	assert.ok(new Discovery(store).cfg.until > Date.now());
	assert.equal(dex.cfg.jobs[0].status, "rate");
	assert.throws(() =>
		mutate(
			store,
			{ generation, id: "b0", revision: 2, action: "cover", batch: true },
			Buffer.from("locked"),
		),
	);
	store.db.close();
});
test("ID corroboration, aliases, competing titles, safe hosts and new entries", async () => {
	const { store, dex, mode, generation } = setup();
	assert.equal(
		assess(["Ｓｕｎ"], [item, { ...item, id: randomUUID() }]).choice,
		undefined,
	);
	assert.equal(
		allowed(
			new URL(
				"https://uploads.mangadex.org.attacker.invalid/covers/" +
					item.id +
					"/" +
					item.file +
					".256.jpg",
			),
		),
		false,
	);
	assert.equal(allowed(new URL("https://api.mangadex.org/user")), false);
	mode("all");
	mutate(store, {
		generation,
		action: "add",
		title: "太陽",
		url: "https://mangadex.org/title/" + item.id + "/sun",
	});
	await dex.tick(async (_, id) => {
		assert.equal(id, item.id);
		return [item];
	});
	assert.match(store.read().books[0].cover.ref, /uploads\.mangadex\.org/);
	dex.next = 0;
	await dex.tick(async () => []);
	assert.equal(dex.cfg.jobs.at(-1).status, "empty");
	dex.next = 0;
	await dex.tick(async () => {
		throw Error("network");
	});
	assert.equal(dex.cfg.jobs.at(-1).status, "network");
	store.db.close();
});
test("Open Library groups by normalized alias and distinguishes no result", async () => {
	const { store, generation } = setup();
	store.transaction((s) => {
		s.books[0].aliases = ["Ａｌｉａｓ"];
	});
	mutate(store, { generation, action: "mode", value: "on" });
	await tick(store, async (titles) => {
		assert.deepEqual(titles, ["Sun", "Moon"]);
		return [{ title: "Alias", image: 11, work: "OL1W", author: "" }];
	});
	const [a, b, c] = store.read().books;
	assert.equal(a.cover.state, "ambiguous");
	assert.deepEqual(b.cover.options, []);
	assert.equal(c.cover.state, "restricted");
	store.db.close();
});
test("bulk additions are atomic and cannot force duplicates", () => {
	const { store, generation } = setup();
	const rows = [
		{ title: "New", url: "" },
		{ title: "Sun", url: "" },
	];
	assert.throws(() =>
		mutate(store, { action: "bulk", generation, rows, force: true }),
	);
	assert.equal(store.read().books.length, 3);
	assert.throws(() =>
		mutate(store, {
			action: "bulk",
			generation,
			rows: Array(201).fill(rows[0]),
		}),
	);
	assert.throws(() =>
		mutate(store, {
			action: "bulk",
			generation,
			rows: [{ title: "", url: "javascript:void(0)" }],
		}),
	);
	store.db.close();
});
