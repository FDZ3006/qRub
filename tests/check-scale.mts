// Wall-clock measurement. No external traffic, real queue and Worker rate counters.
import assert from "node:assert/strict";
import { checkQueue, RateLimit, retryDelay } from "../src/checkQueue.ts";
import { fixtureDB } from "./d1.mjs";
import { mangaCheck } from "../beta/mangadex.mjs";
const real = globalThis.fetch;
try {
	for (const warm of [33, 17, 0]) {
		const DB = fixtureDB();
		const ids = Array.from({ length: 33 }, () => crypto.randomUUID());
		const cached = new Set(ids.slice(0, warm));
		let calls = 0,
			misses = 0,
			delayed = 0,
			done = 0;
		globalThis.fetch = async (url) => {
			const u = new URL(String(url));
			assert.equal(u.origin, "https://api.mangadex.org");
			calls++;
			const id = u.pathname.split("/")[2];
			assert(ids.includes(id));
			return Response.json({
				data: u.pathname.endsWith("/feed") ? [] : { id },
			});
		};
		const start = Date.now();
		try {
			const result = await checkQueue(ids, {
				signal: new AbortController().signal,
				valid: () => true,
				key: (id) => id,
				title: (id) => id,
				spacing: 3450,
				cached: (id) => (cached.has(id) ? true : undefined),
				lookup: async (id) => {
					misses++;
					const res = await mangaCheck(
						new Request("https://preview.invalid/mangadex", {
							headers: { "x-manga-id": id, "x-manga-language": "en" },
						}),
						"owner",
						{ DB, BETA_ORIGIN: "https://preview.invalid" },
						{},
					);
					if (res.status === 429) {
						delayed++;
						throw new RateLimit(retryDelay(res.headers.get("Retry-After")));
					}
					assert.equal(res.status, 200);
					return true;
				},
				report: (_, out) => {
					assert("data" in out);
					done++;
				},
				progress: () => {},
			});
			assert.equal(result.remaining.length, 0);
			assert.equal(done, 33);
			assert.equal(calls, (33 - warm) * 3);
			console.log(
				JSON.stringify({
					warm,
					done,
					misses,
					calls,
					delayed,
					ms: Date.now() - start,
				}),
			);
		} finally {
			DB.db.close();
		}
	}
} finally {
	globalThis.fetch = real;
}
