import type { Book } from "./domain.ts";
import { safeQuery } from "./coverState.ts";
import { jacketReference } from "./reading.ts";

export function imageLink(id: number) {
	return Number.isSafeInteger(id) && id > 0 && id <= 999999999
		? "https://covers.openlibrary.org/b/id/" + id + "-M.jpg?default=false"
		: "";
}
export function knownCover(c: Book["cover"], asura: boolean, library: boolean) {
	if (c.asset || c.state === "manual" || c.state === "skipped") return "";
	if (asura && jacketReference(c)) return jacketReference(c);
	if (!library) return "";
	const id = c.ref?.match(
		/^https:\/\/covers\.openlibrary\.org\/b\/id\/(\d{1,9})-[SML]\.jpg(?:\?default=false)?$/,
	)?.[1];
	return imageLink(id ? Number(id) : (c.choice?.image ?? 0));
}
export function searchable(b: Book) {
	const c = b.cover;
	return (
		!b.archived &&
		!c.locked &&
		!c.asset &&
		!c.choice &&
		!c.ref &&
		["missing", "failed", "queued", "ambiguous"].includes(c.state) &&
		safeQuery(b.title) &&
		!b.title.startsWith("[")
	);
}
export type Match = { image: number; title: string; author: string };
export async function lookup(
	title: string,
	signal: AbortSignal,
): Promise<Match[]> {
	if (!safeQuery(title)) throw Error();
	const params = new URLSearchParams({
		title,
		fields: "title,cover_i,author_name",
		limit: "3",
	});
	const response = await fetch(
		"https://openlibrary.org/search.json?" + params,
		{
			credentials: "omit",
			referrerPolicy: "no-referrer",
			redirect: "error",
			signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
		},
	);
	if (!response.ok) throw Error(String(response.status));
	const { docs } = await response.json();
	if (!Array.isArray(docs)) throw Error();
	const matches = new Map<number, Match>();
	for (const doc of docs.slice(0, 3)) {
		if (typeof doc?.title !== "string" || !imageLink(doc.cover_i)) continue;
		matches.set(doc.cover_i, {
			image: doc.cover_i,
			title: doc.title.slice(0, 160),
			author:
				typeof doc.author_name?.[0] === "string"
					? doc.author_name[0].slice(0, 100)
					: "",
		});
	}
	return [...matches.values()];
}
