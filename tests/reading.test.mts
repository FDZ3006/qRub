import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { mkdtempSync } from "node:fs";
import { Store } from "../server/state.ts";
import { blank } from "../src/domain.ts";
import { readerMatch, sourceRatio } from "../src/transfer.ts";
import { jacketReference } from "../src/reading.ts";
import { jackets } from "../server/jackets.ts";
import { allowed } from "../server/covers.ts";

const series = "https://asurascans.com/comics/fixture";
const cdn = "https://cdn.asurascans.com/asura-images/covers/";
const ref = cdn + "fixture.123456-400.webp";

test("reader matches exact ownership before suffix fallback and strips secrets", () => {
	const books = [{ links: [series] }];
	const url = series + "-abcd1234/chapter/38.5";
	const match = readerMatch(books, url + "?token=test#resume");
	assert.equal(match?.url, url);
	assert.equal(match?.chapter, "38.5");
	assert.equal(readerMatch([...books, ...books], url), undefined);
	assert.equal(readerMatch([{ ...books[0], archived: true }], url), undefined);
	for (const address of [
		series,
		series + "-other/chapter/1",
		series + "/chapter/1/path",
		url.replace(".com", ".com.example.org"),
		url.replace("https:", "http:"),
	])
		assert.equal(readerMatch(books, address), undefined);
	const exact = { links: [series + "-abcd1234"] };
	assert.equal(readerMatch([...books, exact], url)?.book, exact);
});
test("cover grammar rejects third-party paths, queries, credentials and local overrides", () => {
	const cover = { ref, state: "restricted", locked: true };
	assert.equal(jacketReference(cover), ref);
	assert(allowed(new URL(ref)));
	assert(!jacketReference({ ...cover, asset: "local" }));
	assert(!jacketReference({ ...cover, state: "skipped" }));
	for (const link of [
		ref + "?token=demo",
		ref + "#a",
		ref + ".svg",
		ref.replace("cdn.", "user@cdn."),
		ref.replace(".com/", ".com.example.org/"),
		ref.replace("https:", "http:"),
		cdn + "other/path.webp",
		cdn + "%2f.webp",
		cdn + "../test.webp",
	]) {
		assert(!jacketReference({ ...cover, ref: link }));
		assert(!allowed(new URL(link)));
	}
});
test("jacket requests are bound to the library and current reference, coalesced and re-encoded without database edits", async () => {
	const store = new Store(mkdtempSync("/tmp/qrub-jackets-"), true);
	try {
		const book = blank("demo", "Fixture");
		book.cover = { ...book.cover, ref, state: "restricted" };
		store.transaction((s) => s.books.push(book));
		const initial = store.read();
		const body = { generation: initial.generation, id: book.id, ref };
		let requests = 0;
		const load = jackets(store, async (url) => {
			assert.equal(url.href, ref);
			requests++;
			return sharp({
				create: { width: 810, height: 980, channels: 3, background: "blue" },
			})
				.png()
				.toBuffer();
		});
		for (const change of [
			{ id: "other" },
			{ generation: "stale" },
			{ ref: cdn + "other.webp" },
		])
			await assert.rejects(load({ ...body, ...change }));
		assert.equal(requests, 0);
		const [one, two] = await Promise.all([load(body), load(body)]);
		assert.deepEqual(one, two);
		assert.deepEqual(await load(body), one);
		assert.equal(requests, 1);
		const meta = await sharp(one).metadata();
		assert.equal(meta.format, "webp");
		assert.equal(meta.width, 640);
		assert.deepEqual(initial, store.read());
		store.transaction((s) => {
			s.books[0].cover.state = "skipped";
		});
		await assert.rejects(load(body));
	} finally {
		store.db.close();
	}
});

import { bridge } from "../server/bridge.ts";
import { Intake } from "../server/intake.ts";
test("reading hints require confirmed pairing, never mutate progress and vanish on revoke", async () => {
	const store = new Store(mkdtempSync("/tmp/qrub-hints-"), true);
	try {
		const book = blank("demo", "Fixture");
		book.sources.push({
			id: "source",
			name: "Asura",
			url: series,
			edition: "original",
			kind: "primary",
			number: null,
		});
		store.transaction((s) => s.books.push(book));
		const before = store.read();
		const server = bridge(store, new Intake(store)),
			client = crypto.randomUUID(),
			origin = "fixture";
		const { token, profile } = await server.handle(origin, undefined, {
			client,
			code: server.manage(false).code,
		});
		const submit = (reading) =>
			server.handle(origin, token, { client, profile, reading });
		const point = { id: book.id, url: series + "/chapter/2", percent: 45 };
		await assert.rejects(submit(point));
		await server.handle(origin, token, { client, profile, confirm: true });
		for (const change of [
			{ id: "other" },
			{ url: point.url + "?private=1" },
			{ url: point.url.replace("fixture", "other") },
			{ percent: 101 },
		])
			await assert.rejects(submit({ ...point, ...change }));
		await submit(point);
		assert.equal(server.reading(store.read())?.chapter, "2");
		assert.deepEqual(before, store.read());
		server.manage(true);
		assert.equal(server.reading(store.read()), undefined);
		await assert.rejects(submit(point));
	} finally {
		store.db.close();
	}
});

test("chapter routes require a unique saved series on the same host", () => {
	const book = { links: ["https://mangafire.to/manga/sample.ab12"] };
	const url = "https://mangafire.to/read/sample.ab12/en/chapter-31.5";
	assert.deepEqual(readerMatch([book], url + "?token=discard"), {
		book,
		chapter: "31.5",
		url,
	});
	assert.equal(readerMatch([book, { ...book }], url), undefined);
	assert.equal(readerMatch([{ ...book, archived: true }], url), undefined);
	for (const link of [
		url.replace("sample", "similar"),
		url.replace("to/", "to.example.org/"),
		url.replace("https:", "http:"),
		url.replace("31.5", "index"),
		url.replace("//", "//name@"),
	])
		assert.equal(readerMatch([book], link), undefined);
	const base = "https://v1.ikiru.ws/komik/synthetic";
	assert.equal(
		readerMatch([{ links: [base] }], base + "/chapter/109")?.chapter,
		"109",
	);
	assert.equal(
		readerMatch([{ links: [base + "?id=2"] }], base + "/chapter/109"),
		undefined,
	);
});

test("legacy ratings stay hidden without chapter evidence", () => {
	for (const ratio of ["6.0/10", "8.3 / 10", "4/5", "60/100", "11/10"])
		assert.equal(sourceRatio({ ratio }), "");
	assert.equal(sourceRatio({ ratio: "7/19" }), "7/19");
	assert.equal(sourceRatio({ ratio: "4/10", latest: "10" }), "4/10");
});
