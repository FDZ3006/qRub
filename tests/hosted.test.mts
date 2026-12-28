import { test } from "node:test";
import assert from "node:assert/strict";
import { fixtureDB } from "./d1.mjs";
import { mangaCheck } from "../beta/mangadex.mjs";
import { landing } from "../beta/landing.mjs";
test("the public page exposes a canonical link and posts sign-in without tracking scripts", async () => {
	const html = await landing("https://preview.invalid", "open", {}).text();
	assert.match(html, /rel="canonical" href="https:\/\/preview.invalid\/"/);
	assert.match(html, /method="post" action="\/auth\/google"/);
	assert(!html.includes("<script"));
});
test("public MangaDex lookup constrains paths, filters translations and limits requests", async (t) => {
	const DB = fixtureDB(),
		id = crypto.randomUUID(),
		calls = [];
	try {
		t.mock.method(globalThis, "fetch", async (url, options) => {
			assert.equal(options.credentials, "omit");
			assert.equal(options.redirect, "manual");
			assert(!options.headers.cookie);
			calls.push(url);
			if (calls.length > 2) return new Response("blocked", { status: 403 });
			if (url.includes("/feed?"))
				return Response.json({
					data: ["en", "id"].map((language, i) => ({
						id: crypto.randomUUID(),
						type: "chapter",
						attributes: {
							chapter: String(33 + i),
							translatedLanguage: language,
						},
						relationships: [{ type: "manga", id }],
					})),
				});
			return Response.json({
				data: { id, attributes: { title: { en: "Example" } } },
			});
		});
		const check = (key, lang) =>
			mangaCheck(
				new Request("https://preview.invalid/mangadex", {
					headers: { "x-manga-id": key, "x-manga-language": lang },
				}),
				"test",
				{ DB, BETA_ORIGIN: "https://preview.invalid" },
				{},
			);
		assert.equal((await check("bad", "en")).status, 400);
		assert.equal((await check(id, "fr?")).status, 400);
		assert.equal((await (await check(id, "en")).json()).latest, "33");
		assert(
			calls.every((url) =>
				url.startsWith("https://api.mangadex.org/manga/" + id),
			),
		);
		for (let i = 0; i < 5; i++)
			assert.equal((await (await check(id, "id")).json()).issue, "blocked");
		assert.equal((await check(id, "en")).status, 429);
	} finally {
		DB.db.close();
	}
});

test("MangaDex redirects stop at the public endpoint", async (t) => {
	const DB = fixtureDB();
	try {
		const fetch = t.mock.method(globalThis, "fetch", async (_url, options) => {
			assert.equal(options.redirect, "manual");
			return Response.redirect("https://other.example/", 302);
		});
		const response = await mangaCheck(
			new Request("https://preview.invalid/mangadex", {
				headers: {
					"x-manga-id": crypto.randomUUID(),
					"x-manga-language": "en",
				},
			}),
			"test",
			{ DB, BETA_ORIGIN: "https://preview.invalid" },
			{},
		);
		assert.equal((await response.json()).issue, "redirect");
		assert.equal(fetch.mock.callCount(), 1);
	} finally {
		DB.db.close();
	}
});
