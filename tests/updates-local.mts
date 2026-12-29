// Run from an extracted local package using only its loopback preview.
import assert from "node:assert/strict";
import { once } from "node:events";
import { preview } from "../beta/preview.mjs";
const server = preview().listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://localhost:" + server.address().port;
const request = globalThis.fetch;
const id = crypto.randomUUID();
const chapter = (number: string, lang: string) => ({
	type: "chapter",
	id: crypto.randomUUID(),
	attributes: { translatedLanguage: lang, chapter: number },
	relationships: [{ type: "manga", id }],
});
let calls = 0;
globalThis.fetch = async (url, options) => {
	assert(String(url).startsWith("https://api.mangadex.org/manga/" + id));
	assert.equal(options?.credentials, "omit");
	calls++;
	return Response.json({
		data: String(url).includes("/feed")
			? [
					String(url).includes("translatedLanguage")
						? chapter("29.5", "en")
						: chapter("33.1", "id"),
				]
			: { id },
	});
};
try {
	const check = (from: string) =>
		request(origin + "/mangadex", {
			method: "POST",
			headers: { origin: from, "x-manga-id": id, "x-manga-language": "en" },
		});
	assert.equal((await request(origin)).status, 200);
	assert.equal((await check("https://example.invalid")).status, 403);
	assert.equal(calls, 0);
	const r = await (await check(origin)).json();
	assert.equal(r.latest, "29.5");
	assert.equal(r.highest.latest, "33.1");
	assert.equal((await check(origin)).status, 429);
	assert.equal(calls, 3);
	console.log(
		"Packaged preview, origin, primary language, highest observed and throttling passed",
	);
} finally {
	globalThis.fetch = request;
	server.close();
}
