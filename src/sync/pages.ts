import { check, validate } from "../state.ts";
import { decode, type Library } from "../browserLibrary.ts";
import { expand, unpack, json, type Row } from "./codec.ts";
import { assets } from "../portable.ts";

export type Head = {
	epoch: string;
	seq: number;
	floor: number;
	titles: number;
	history: number;
	base_revision: number;
	extra: string;
	percent: number;
};
export const tagOf = (h: Head) => `${h.epoch}.${h.seq}`;
export type Page = { works: Row[]; events: Row[]; media: Row[] };

// Rebuild from a consistent revision. Incremental pages contain only new
// events and the latest book for each changed chain. A reset drops the base.
export function assemble(h: Head, page: Page, base?: Library) {
	const more = page.works
		.filter((r) => r.work !== null)
		.sort((a, b) => Number(a.ordinal) - Number(b.ordinal))
		.map(unpack);
	const cursor = new Map(more.map((b) => [b.id, b]));
	const books = base
		? base.state.books.map((b) => cursor.get(b.id) ?? b)
		: more;
	const history = page.events
		.sort((a, b) => Number(b.seq) - Number(a.seq))
		.map((row) => {
			const current = cursor.get(String(row.id));
			check(current, "conflict");
			const event = expand(current, String(row.event));
			check(event.book === row.id);
			cursor.set(event.book, event.before ?? event.after);
			return event;
		});
	if (base) history.push(...base.state.history);
	const files = { ...base?.files };
	for (const part of page.media) {
		const hash = String(part.hash);
		files[hash] = (files[hash] ?? "") + part.data;
	}
	const extra = JSON.parse(h.extra);
	check(books.length === h.titles && history.length === h.history, "conflict");
	const data = decode(
		json({
			state: validate({ ...extra.state, books, history }),
			files,
			meta: extra.meta,
			revision: h.base_revision,
		}),
	);
	check(assets(data.state).size === Object.keys(files).length);
	return data;
}
