import { book, type Book } from "../../src/domain.ts";
import { check, type State } from "../../src/state.ts";

type Event = State["history"][number];
export type Row = Record<string, string | number | null>;
export const json = JSON.stringify;
export const bytes = (s: string) => new TextEncoder().encode(s).length;

// A large legacy record must stay on the old path until a chunked importer exists.
export function bounded(value: unknown) {
	const text = json(value);
	check(bytes(text) < 1_800_000, "row too large");
	return text;
}

export function columns(b: Book) {
	const {
		aliases,
		sources,
		position,
		certainty,
		scope,
		opened,
		completed,
		last,
		anchors,
		location,
		latest,
		latestScope,
		observed,
		stale,
		observations,
		cover,
		...work
	} = b;
	// Edition is source-provided. Never infer a language from its hostname.
	const links = sources.map((source) => ({ source, language: null }));
	const result = [
		work,
		aliases,
		links,
		{ position, certainty, scope, opened, completed, last, anchors, location },
		{ latest, latestScope, observed, stale, observations },
		cover,
	].map((value) => json(value));
	check(
		result.reduce((sum, text) => sum + bytes(text), 0) < 1_800_000,
		"row too large",
	);
	return result;
}

export function unpack(row: Row) {
	const read = (field: string) => JSON.parse(String(row[field]));
	const b = book.parse({
		...read("work"),
		aliases: read("aliases"),
		sources: read("sources").map((link: { source: unknown }) => link.source),
		...read("progress"),
		...read("observations"),
		cover: read("cover"),
	});
	check(b.id === row.id && b.revision === row.revision, "invalid row");
	return b;
}

// Walk backwards from the current book. Include a bridge for legacy histories
// with unrecorded changes between events. Distinguish absent fields from null.
function difference(from: Book, to: Book) {
	const set: Partial<Book> = {},
		remove: string[] = [];
	for (const k of new Set([...Object.keys(from), ...Object.keys(to)]) as Set<
		keyof Book
	>) {
		if (json(from[k]) === json(to[k])) continue;
		if (to[k] === undefined) remove.push(k);
		else Object.assign(set, { [k]: to[k] });
	}
	return { set, remove };
}
function apply(base: Book, patch: ReturnType<typeof difference>) {
	const next = { ...base, ...patch.set };
	for (const k of patch.remove) Reflect.deleteProperty(next, k);
	return next;
}
export function compact(cursor: Book, event: Event) {
	const { before, after, ...info } = event;
	return bounded({
		...info,
		bridge: difference(cursor, after),
		previous: before && difference(after, before),
	});
}
export function expand(cursor: Book, text: string): Event {
	const { bridge, previous, ...info } = JSON.parse(text);
	const after = apply(cursor, bridge);
	return { ...info, after, before: previous && apply(after, previous) };
}
