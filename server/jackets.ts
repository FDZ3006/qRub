import { check, type Store } from "./state.ts";
import { get, raster, Slow } from "./covers.ts";
import { jacketReference } from "../src/reading.ts";
import { z } from "zod";

const query = z.strictObject({
	generation: z.string(),
	id: z.string(),
	ref: z.string().max(512),
});
export function jackets(store: Store, fetchBytes = get) {
	const cache = new Map<string, { until: number; bytes: Buffer }>();
	const pending = new Map<string, Promise<Buffer>>();
	let paused = 0;
	let start = 0;
	async function load(url: string) {
		check(pending.size < 3 && Date.now() >= paused, "wait");
		const at = Math.max(Date.now(), start);
		start = at + 450;
		await new Promise((resolve) => setTimeout(resolve, at - Date.now()));
		check(Date.now() >= paused, "wait");
		try {
			return await raster(await fetchBytes(new URL(url)));
		} catch (e) {
			if (e instanceof Slow) paused = Date.now() + e.delay;
			throw e;
		}
	}
	return async (raw: unknown) => {
		const { generation, id, ref } = query.parse(raw);
		function verify() {
			const state = store.read();
			const b = state.books.find((x) => x.id === id);
			check(
				b &&
					generation === state.generation &&
					ref &&
					jacketReference(b.cover) === ref,
				"conflict",
			);
		}
		verify();
		const key = generation + "|" + ref;
		const cached = cache.get(key);
		if (cached && cached.until > Date.now()) return cached.bytes;
		if (!pending.has(key))
			pending.set(
				key,
				load(ref).finally(() => pending.delete(key)),
			);
		const bytes = await pending.get(key);
		check(bytes);
		verify();
		const oldest = cache.keys().next().value;
		if (cache.size >= 64 && oldest) cache.delete(oldest);
		cache.set(key, { bytes, until: Date.now() + 1800000 });
		return bytes;
	};
}
