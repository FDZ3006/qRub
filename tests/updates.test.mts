import test from "node:test";
import assert from "node:assert/strict";
import { sourceFor, parsePage, dexResult } from "../companion/providers.js";
import { combine, selection, prune } from "../companion/updates.js";
import { readerMatch } from "../src/transfer.ts";
import { releases } from "../src/releases.ts";
import { Review, Draft } from "../src/sync/draft.ts";
import { seed } from "./sync-fixture.mts";

test("chapter routes stay within the source, edition and series", () => {
	for (const raw of [
		"http://example.org/series/foo",
		"https://localhost/series/foo",
		"https://127.0.0.1/manga/test",
		"https://example.org/title/story?token=secret",
		"https://example.org/user/stories",
		"https://mangadex.org/title/not-a-uuid",
	])
		assert.equal(sourceFor(raw, "en"), undefined);
	for (const [url, path] of [
		["https://v1.ikiru.ws/manga/moon", "/series/moon/chapter/23.5"],
		["https://mangafire.to/manga/moon.xyz", "/read/moon.xyz/en/chapter-23.5"],
		["https://asurascans.com/comics/moon", "/comics/moon/chapter/23.5"],
		["https://reader.example/series/moon", "/series/moon/episode-23.5"],
	]) {
		const source = sourceFor(url, "en");
		const html =
			'<script>Chapter 999</script><span>9.7/10</span><a href="/series/another/chapter/99">Ch. 99</a><a href="/read/moon.xyz/id/chapter-81">Ch. 81</a>';
		assert.equal(parsePage(source, html).latest, undefined);
		const result = parsePage(
			source,
			html +
				'<a href="' +
				path +
				'">Ch. 23.5</a><a href="' +
				path.replace("23.5", "94") +
				'">Ch. 12</a>',
		);
		assert.equal(result.latest, "23.5");
		assert.equal(
			readerMatch([{ links: [url] }], result.latestUrl)?.chapter,
			"23.5",
		);
		assert.equal(
			readerMatch([{ links: [url] }, { links: [url] }], result.latestUrl),
			undefined,
		);
	}
});
test("MangaDex matches exact UUID, translation and cover without guessing from the title", () => {
	const id = crypto.randomUUID(),
		other = crypto.randomUUID();
	const source = sourceFor("https://mangadex.org/title/" + id + "/moon", "id");
	const metadata = {
		data: {
			id,
			attributes: { title: { en: "Moon" } },
			relationships: [
				{ type: "cover_art", attributes: { fileName: "cover.png" } },
			],
		},
	};
	const row = (language: string, chapter: string, series = id) => ({
		id: crypto.randomUUID(),
		type: "chapter",
		relationships: [{ type: "manga", id: series }],
		attributes: { translatedLanguage: language, chapter },
	});
	const chosen = row("id", "10.5");
	const result = dexResult(source, metadata, {
		data: [row("en", "91"), row("id", "15", other), row("id", "Extra"), chosen],
	});
	assert.equal(result.latest, "10.5");
	assert.equal(result.latestUrl, "https://mangadex.org/chapter/" + chosen.id);
	assert.equal(
		result.cover,
		"https://uploads.mangadex.org/covers/" + id + "/cover.png.256.jpg",
	);
	assert.equal(dexResult(source, metadata, { data: [] }).latest, undefined);
	assert.throws(() =>
		dexResult(
			sourceFor("https://mangadex.org/title/" + other, "id"),
			metadata,
			{ data: [] },
		),
	);
});
test("follow uses a silent baseline, monotone observations and removal fences", () => {
	const baseline = combine(
		{ id: "1", url: "https://reader.example/manga/a" },
		{ latest: "20" },
		1,
	);
	assert(!baseline.unseen);
	const next = combine(baseline, { latest: "21.5" }, 2);
	assert(next.unseen);
	assert.equal(combine(next, { latest: "21.50" }, 3).changed, 2);
	assert.equal(combine(next, { latest: "12" }, 4).latest, "21.5");
	const bucket = { watches: [next], books: [] };
	prune(bucket);
	assert.deepEqual(bucket.watches, []);
});
test("approved update feeds retain progress and support undo without duplicating a series", async () => {
	const data = seed(1, 2),
		book = data.state.books[0],
		position = book.position,
		src = book.sources[0];
	const review = new Review(new Draft(data)),
		generation = data.state.generation;
	const row = selection(
		{
			id: "book1",
			url: src.url,
			title: book.title,
			edition: src.edition,
			links: [src.url],
			anchors: [],
		},
		{
			checked: Date.now(),
			language: "en",
			latest: "42",
			latestUrl: src.url + "/chapter/42",
		},
	);
	const preview = await review.handle({
		op: "preview",
		generation,
		data: {
			format: "qrub-1",
			profile: "local",
			books: [row],
			inbox: [],
			queue: [],
		},
	});
	assert.equal(preview.rows[0].kind, "update");
	const applied = await review.handle({
		op: "apply",
		token: preview.token,
		generation,
		decisions: {},
	});
	assert.equal(data.state.books.length, 1);
	assert.equal(book.position, position);
	const [report] = releases(data.state.books);
	assert.equal(report.latest, "42");
	assert.equal(report.ahead, true);
	await review.handle({ op: "undo", generation, token: applied.token });
	assert.notEqual(releases(data.state.books)[0].latest, "42");
});
test("a web report cannot recreate a cleared or replaced title", async () => {
	const data = seed(1, 0),
		book = data.state.books[0],
		source = book.sources[0];
	const review = new Review(new Draft(data));
	const row = {
		id: crypto.randomUUID(),
		url: source.url,
		links: [source.url],
		anchors: [],
		title: book.title,
		edition: source.edition,
		latest: "40",
		via: "web:updates",
	};
	const preview = await review.handle({
		op: "preview",
		generation: data.state.generation,
		data: {
			format: "qrub-1",
			profile: "local",
			books: [row],
			inbox: [],
			queue: [],
		},
	});
	assert.equal(preview.rows[0].blocked, true);
	data.state.books = [];
	assert.equal(review.review().rows[0].blocked, true);
});

test("reviewed MangaDex reports preserve progress, separate translations and ignore repeat timestamps", async () => {
	const data = seed(1, 1),
		book = data.state.books[0],
		source = book.sources[0];
	const url = "https://mangadex.org/title/" + crypto.randomUUID();
	source.url = url;
	source.name = source.edition = book.scope = book.latestScope = "mangadex.org";
	const position = book.position;
	const review = new Review(new Draft(data)),
		generation = data.state.generation;
	const row = {
		id: book.id,
		url,
		links: [url],
		anchors: [],
		title: book.title,
		edition: source.edition,
		cover:
			"https://uploads.mangadex.org/covers/" +
			url.split("/").at(-1) +
			"/image.png.256.jpg",
		latestUrl: "https://mangadex.org/chapter/" + crypto.randomUUID(),
		latest: "150",
		via: "web:updates:en",
		observed: new Date().toISOString(),
	};
	const draft = () =>
		review.handle({
			op: "preview",
			generation,
			data: {
				format: "qrub-1",
				profile: "local",
				books: [row],
				inbox: [],
				queue: [],
			},
		});
	for (const lang of ["en", "id"]) {
		if (lang === "id") {
			row.via = "web:updates:id";
			row.latest = "89";
			row.latestUrl = "https://mangadex.org/chapter/" + crypto.randomUUID();
		}
		const preview = await draft();
		assert.equal(preview.rows[0].kind, "update");
		await review.handle({
			op: "apply",
			generation,
			token: preview.token,
			decisions: {},
		});
		row.observed = new Date(Date.now() + 3000).toISOString();
		const repeat = await draft();
		assert.equal(repeat.rows[0].kind, "same");
		await review.handle({ op: "drop", generation, token: repeat.token });
	}
	assert.equal(book.position, position);
	assert.equal(book.cover.ref, row.cover);
	const reports = releases(data.state.books);
	assert.deepEqual(reports.map((r) => r.language + ":" + r.latest).sort(), [
		"en:150",
		"id:89",
	]);
	assert(reports.every((r) => !r.ahead));
});
test("a linked second site preserves reading progress in either order", async () => {
	for (const [first, second] of [
		["50", "63"],
		["63", "50"],
	]) {
		const data = seed(1, 1),
			b = data.state.books[0],
			position = b.position,
			primary = b.sources[0],
			other = "https://mangafire.to/title/blue";
		const review = new Review(new Draft(data)),
			generation = data.state.generation;
		const row = {
			id: crypto.randomUUID(),
			url: primary.url,
			title: b.title,
			edition: primary.edition,
			via: "page",
			latest: first,
			links: [primary.url, other],
			anchors: [],
			linked: [{ url: other, latest: second }],
		};
		const preview = async (book) =>
			await review.handle({
				op: "preview",
				generation,
				data: {
					format: "qrub-1",
					profile: "local",
					books: [book],
					queue: [],
					inbox: [],
				},
			});
		const apply = async (book) => {
			const p = await preview(book);
			assert(!p.rows[0].blocked);
			await review.handle({
				op: "apply",
				generation,
				token: p.token,
				decisions: { 0: b.id },
			});
		};
		await apply(row);
		assert.deepEqual(
			releases([b])
				.map((x) => x.latest)
				.sort(),
			["50", "63"],
		);
		await apply({
			id: b.id,
			title: b.title,
			edition: "mangafire.to",
			url: other,
			via: "web:updates",
			links: [other],
			anchors: [],
			latest: "68",
		});
		assert.equal(
			releases([b]).find((x) => x.source.url === other).latest,
			"68",
		);
		assert.equal(b.position, position);
		assert.equal(data.state.books.length, 1);
		assert.equal(b.preferred, primary.id);
	}
});

test("older Asura imports report the caught-up total, never the current position", () => {
	const b = seed(1, 1).state.books[0],
		source = b.sources[0];
	source.url = "https://asurascans.com/comics/sky";
	b.latest = null;
	b.position = "77";
	const fact = {
		source: source.id,
		edition: source.edition,
		via: "page",
		status: "Up to Date",
		ratio: "50 / 50",
		observed: "",
		read: null,
		next: null,
		cover: null,
		destination: null,
		latest: null,
		latestUrl: null,
	};
	b.evidence = [fact];
	assert.equal(releases([b])[0].latest, "50");
	assert.equal(fact.latest, null);
	fact.ratio = "6/10";
	assert.equal(releases([b])[0].latest, null);
	fact.ratio = "50/50";
	fact.status = "Reading";
	assert.equal(releases([b])[0].latest, null);
});

test("source checks and reader anchors reject unrelated chapters", () => {
	const url = "https://www.mgeko.cc/manga/river/";
	const chapter = "https://www.mgeko.cc/reader/en/river-chapter-17-eng-li/";
	const story = { links: [url] };
	assert.equal(readerMatch([story], chapter)?.chapter, "17");
	assert.equal(
		readerMatch([story], chapter.replace("river", "rivers")),
		undefined,
	);
	assert.equal(readerMatch([story], chapter.replace("17", "17-5")), undefined);
	assert.equal(
		parsePage(
			sourceFor(url, "en"),
			'<a href="' +
				chapter +
				'">Ch. 17</a><a href="' +
				chapter +
				'">Ch. 98</a>',
		).latest,
		"17",
	);
	assert.equal(
		parsePage(
			sourceFor("https://flamecomics.xyz/series/22", "en"),
			'<a href="/series/22/abc">Chapter 40.5</a><a href="/series/220/test">Chapter 90</a>',
		).latest,
		"40.5",
	);
});

test("MangaDex thumbnail delivery restricts origin, size, redirects and shared budget", async (t) => {
	const { hostedThumbnail } = await import("../src/coverLinks.ts");
	const { mangaCover } = await import("../beta/mangadex.mjs");
	const { fixtureDB } = await import("./d1.mjs");
	const env = { BETA_ORIGIN: "https://example.test", DB: fixtureDB() };
	const id = crypto.randomUUID() + "/" + crypto.randomUUID() + ".jpg";
	const path = hostedThumbnail(
		"https://mangadex.org/covers/" + id + ".512.jpg",
	);
	assert.equal(path, "/dex-cover/" + id + ".256.jpg");
	const bad = "https://mangadex.org.fake.org/covers/" + id;
	assert.equal(hostedThumbnail(bad), bad);
	const call = (suffix = "", site = "same-origin") =>
		mangaCover(
			new Request(env.BETA_ORIGIN + path + suffix, {
				headers: {
					"sec-fetch-site": site,
					"sec-fetch-dest": "image",
					cookie: "never-send",
				},
			}),
			"reader",
			env,
			{},
		);
	let mode = 0;
	const mock = t.mock.method(
		globalThis,
		"fetch",
		async (url: string, opts: RequestInit) => {
			assert.equal(
				url,
				"https://uploads.mangadex.org/covers/" + id + ".256.jpg",
			);
			assert.equal(opts.redirect, "manual");
			assert(!new Headers(opts.headers).has("cookie"));
			return new Response(
				mode === 2
					? new Uint8Array(524289)
					: new Uint8Array([255, 216, 255, 1]),
				{
					status: mode === 1 ? 302 : 200,
					headers: { "content-type": mode === 3 ? "text/html" : "image/jpeg" },
				},
			);
		},
	);
	assert.equal((await call("?url=foo")).status, 403);
	assert.equal((await call("", "cross-site")).status, 403);
	assert.equal(mock.mock.callCount(), 0);
	assert.equal((await call()).status, 200);
	for (mode = 1; mode <= 3; mode++) assert.equal((await call()).status, 502);
	env.DB.db.exec("UPDATE limits SET hits=9999");
	assert.equal((await call()).status, 429);
	env.DB.db.close();
});

test("WEBTOON uses only bounded public JPEG paths with same-origin authorization", async (t) => {
	const { hostedThumbnail } = await import("../src/coverLinks.ts");
	const { mangaCover } = await import("../beta/mangadex.mjs");
	const { fixtureDB } = await import("./d1.mjs");
	const env = { BETA_ORIGIN: "https://example.test", DB: fixtureDB() };
	const ref =
		"https://webtoon-phinf.pstatic.net/20260223_218/1771854540000abcd_JPEG/Thumb_Poster.jpg";
	const path = hostedThumbnail(ref);
	assert.equal(path, "/webtoon-cover/" + new URL(ref).pathname.slice(1));
	for (const bad of [
		ref + "?secret=xx",
		ref.replace("net", "net.evil"),
		ref.replace("jpg", "svg"),
		ref.replace("Thumb", "%2F"),
	])
		assert.equal(hostedThumbnail(bad), bad);
	const mock = t.mock.method(
		globalThis,
		"fetch",
		async (url: string, opts: RequestInit) => {
			assert.equal(url, ref + "?type=q90");
			assert.equal(
				new Headers(opts.headers).get("referer"),
				"https://www.webtoons.com/",
			);
			assert.equal(new Headers(opts.headers).has("cookie"), false);
			assert.equal(opts.redirect, "manual");
			return new Response(new Uint8Array([255, 216, 255, 1]), {
				headers: { "content-type": "image/jpeg" },
			});
		},
	);
	for (const [suffix, site, status] of [
		["?url=secret", "same-origin", 403],
		["", "cross-site", 403],
		["", "same-origin", 200],
	] as const) {
		const res = await mangaCover(
			new Request(env.BETA_ORIGIN + path + suffix, {
				headers: {
					"sec-fetch-site": site,
					"sec-fetch-dest": "image",
					cookie: "secret",
				},
			}),
			"reader",
			env,
			{},
		);
		assert.equal(res.status, status);
	}
	assert.equal(mock.mock.callCount(), 1);
	env.DB.db.close();
});

test("corrections retain integer, certainty and edition boundaries", async () => {
	const { blank, step, previousStep } = await import("../src/domain.ts");
	const b = blank("test", "River");
	b.scope = b.latestScope = "English";
	b.position = "60";
	b.latest = "61";
	b.certainty = "confirmed";
	assert.equal(step(b), "61");
	b.position = "61";
	assert.equal(step(b), null);
	assert.equal(previousStep(b), "60");
	for (const label of ["0", "60.5", "Bonus", null]) {
		b.position = label;
		assert.equal(previousStep(b), null);
	}
	b.position = "60";
	b.latestScope = "Other";
	assert.equal(previousStep(b), null);
	assert.equal(step(b), null);
	b.latestScope = b.scope;
	b.certainty = "review";
	assert.equal(previousStep(b), null);
	assert.equal(step(b), null);
});

test("Mgeko series checks require a matching English label and reader URL", () => {
	const source = sourceFor("https://www.mgeko.cc/manga/river/", "en");
	const row = (slug: string, n: string, text: string) =>
		`<a href="/reader/en/${slug}-chapter-${n}-eng-li/">
			<div class="chapter-number">${text}
				<span class="chapter-stats">14 hours, 57 minutes</span>
			</div></a>`;
	const unrelated =
		row("rivers", "999", "999-eng-li") +
		row("river", "152-5", "152-5-eng-li") +
		row("river", "134", "135-eng-li") +
		row("river", "700", "700 unread") +
		row("river", "1", "Read Chapter 1");
	assert.equal(parsePage(source, unrelated).latest, undefined);
	const html =
		unrelated +
		row("river", "133", "133-eng-li") +
		row("river", "132", "132-eng-li");
	const result = parsePage(source, html);
	assert.equal(result.latest, "133");
	assert.equal(
		result.latestUrl,
		"https://www.mgeko.cc/reader/en/river-chapter-133-eng-li/",
	);
	assert.equal(
		parsePage({ ...source, language: "id" }, html).latest,
		undefined,
	);
});

test("existing WEBTOON PNG references use the same bounded thumbnail route", async (t) => {
	const { hostedThumbnail, coverHost } = await import("../src/coverLinks.ts");
	const { mangaCover } = await import("../beta/mangadex.mjs");
	const { fixtureDB } = await import("./d1.mjs");
	const env = { BETA_ORIGIN: "https://example.test", DB: fixtureDB() };
	t.after(() => env.DB.db.close());
	const ref =
		"https://webtoon-phinf.pstatic.net/20260223_218/1771854540000abcd_PNG/00000000-0000-4000-8000-000000000000123456789012345678.png";
	const path = hostedThumbnail(ref);
	assert.equal(path, "/webtoon-cover" + new URL(ref).pathname);
	assert.equal(
		coverHost(
			{ state: "restricted", ref } as import("../src/domain.ts").Book["cover"],
			env.BETA_ORIGIN,
		),
		new URL(ref).host,
	);
	for (const bad of [
		ref + "?secret=x",
		ref.replace("_PNG", "_JPEG"),
		ref.replace(".png", ".svg"),
		ref.replace(".net/", ".net.evil/"),
	])
		assert.equal(hostedThumbnail(bad), bad);
	const request = new Request(env.BETA_ORIGIN + path, {
		headers: { "sec-fetch-site": "same-origin", "sec-fetch-dest": "image" },
	});
	const png = [137, 80, 78, 71, 13, 10, 26, 10];
	let bytes = new Uint8Array(png);
	let type = "image/png";
	t.mock.method(globalThis, "fetch", async (url: string, opts: RequestInit) => {
		assert.equal(url, ref + "?type=q90");
		assert.equal(new Headers(opts.headers).get("accept"), "image/png");
		return new Response(bytes, { headers: { "content-type": type } });
	});
	const load = () => mangaCover(request, "reader", env, {});
	const result = await load();
	assert.equal(result.status, 200);
	assert.equal(result.headers.get("content-type"), "image/png");
	type = "image/jpeg";
	assert.equal((await load()).status, 502);
	type = "image/png";
	bytes = new Uint8Array([137, 80, 78, 71]);
	assert.equal((await load()).status, 502);
	bytes = new Uint8Array(524289);
	bytes.set(png);
	assert.equal((await load()).status, 502);
});

test("cards show an edition report without inventing progress, decimal steps need matching evidence", async () => {
	const { step, previousStep, shelf } = await import("../src/domain.ts");
	const { cardRelease } = await import("../src/releases.ts");
	const b = seed(1, 1).state.books[0],
		s = b.sources[0];
	const e = {
		seriesUrl: s.url,
		source: s.id,
		edition: s.edition,
		via: "page",
		status: "Reading",
		observed: "",
		read: "17.5",
		next: "18",
		latest: "276",
		cover: null,
		destination: null,
		latestUrl: null,
	};
	b.position = null;
	b.evidence = [e];
	assert.equal(cardRelease(b, "en")?.latest, "276");
	assert.equal(shelf(b), "Unknown Progress");
	assert.equal(step(b), null);
	b.position = "17.5";
	assert.equal(step(b), "18");
	b.position = "18";
	assert.equal(previousStep(b), "17.5");
	b.latestScope = b.scope;
	b.latest = "276.5";
	assert.equal(previousStep(b), "17.5");
	b.position = "17.5";
	b.evidence.push({ ...e, next: "19" });
	assert.equal(step(b), null);
	b.evidence = [e];
	b.latest = "17.5";
	assert.equal(step(b), null);
	b.latest = null;
	e.seriesUrl += "-another";
	assert.equal(step(b), null);
	assert.equal(cardRelease(b, "en"), undefined);
});

test("Asura denies challenges, distinguishes unavailable markup and parses public chapter links", async (t) => {
	const { lookup } = await import("../companion/providers.js");
	const original = globalThis.fetch;
	t.after(() => {
		globalThis.fetch = original;
	});
	const source = sourceFor("https://asurascans.com/comics/moon", "en");
	function fixture(html: string, status = 200, headers = {}) {
		globalThis.fetch = async (_, init) => {
			assert.equal(init?.credentials, "omit");
			assert.equal(init?.redirect, "error");
			return new Response(html, {
				status,
				headers: { "content-type": "text/html", ...headers },
			});
		};
	}
	fixture("", 403, { "cf-mitigated": "challenge" });
	await assert.rejects(lookup(source), /challenge/);
	fixture("<title>Just a moment...</title>");
	await assert.rejects(lookup(source), /challenge/);
	fixture("", 403);
	await assert.rejects(lookup(source), /blocked/);
	fixture("<div id='app'></div>");
	await assert.rejects(lookup(source), /dynamic/);
	fixture('<a href="/comics/moon/chapter/17.5">Chapter 17.5</a>');
	assert.equal((await lookup(source)).latest, "17.5");
});
