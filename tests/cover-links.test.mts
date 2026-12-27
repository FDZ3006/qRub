import test from "node:test";
import assert from "node:assert/strict";
import { knownCover, lookup, searchable } from "../src/coverLinks.ts";
test("55 linked covers require source consent and never displace uploads", () => {
	for (let i = 0; i < 55; i++) {
		const ref =
			"https://cdn.asurascans.com/asura-images/covers/example-" + i + ".webp";
		const c = { ref, state: "restricted", locked: false };
		assert.equal(knownCover(c, false, true), "");
		assert.equal(knownCover(c, true, false), ref);
		assert.equal(knownCover({ ...c, ref: ref + "?secret" }, true, true), "");
		assert.equal(knownCover({ ...c, asset: "manual" }, true, true), "");
		assert.equal(searchable({ cover: c, title: "Example" }), false);
	}
	assert.equal(
		knownCover({ choice: { image: 5 } }, false, true),
		"https://covers.openlibrary.org/b/id/5-M.jpg?default=false",
	);
	for (const cover of [
		{ locked: true },
		{ asset: "manual" },
		{ state: "skipped" },
	])
		assert.equal(
			searchable({ cover: { state: "missing", ...cover }, title: "Book" }),
			false,
		);
});
test("title search sends no credentials and returns bounded suggestions for review", async (t) => {
	const signal = new AbortController().signal;
	const mock = t.mock.method(globalThis, "fetch", async (url, options) => {
		assert.equal(options.credentials, "omit");
		assert.equal(options.referrerPolicy, "no-referrer");
		assert.equal(new URL(url).searchParams.get("title"), "Blue Mountain");
		return Response.json({
			docs: [
				{ title: "First", cover_i: 10 },
				{ title: "Second", cover_i: 11 },
				{ title: "Invalid", cover_i: "https://example.org" },
			],
		});
	});
	await assert.rejects(lookup("https://example.org/private", signal));
	assert.deepEqual(
		(await lookup("Blue Mountain", signal)).map((m) => m.image),
		[10, 11],
	);
	assert.equal(mock.mock.callCount(), 1);
});

test("generic images need canonical HTTPS paths on distinct hostnames", async () => {
	const { coverHost, domains } = await import("../src/coverLinks.ts");
	const self = "https://reader.example.org";
	const ref = "https://cdn.books.example.org/manga/title-1.jpg?w=180";
	const c = { ref, state: "restricted" };
	assert.equal(coverHost(c, self), "cdn.books.example.org");
	for (const ref of [
		"https://localhost/a.png",
		"http://other.org/a.jpg",
		self + "/a.png",
		"https://login@other.org/a.png",
		"https://127.0.0.1/a.jpg",
		"https://[::1]/a.jpg",
		"https://reader.local/a.png",
		"https://x.org:8443/a.jpg",
		"https://cdn.asurascans.com/other.jpg",
		"https://x.org/a.jpg?key=private",
		"https://x.org/a.svg",
		"https://x.org/a.jpg#secret",
		"https://x.org/../a.jpg",
	])
		assert.equal(coverHost({ ...c, ref }, self), "");
	assert.deepEqual(
		[
			...domains(
				[
					{ cover: c },
					{ cover: c },
					{ cover: { ...c, asset: "own" } },
					{ cover: { ...c, state: "skipped" } },
					{ archived: true, cover: c },
				],
				self,
			),
		],
		[["cdn.books.example.org", 2]],
	);
});
