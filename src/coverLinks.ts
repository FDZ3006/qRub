import { webtoonPath } from "./webtoon.ts";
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

// This is an image permission, never a server fetch target or a wildcard.
// Only canonical public-looking DNS names and ordinary image paths qualify.
export function coverHost(c: Book["cover"], self: string) {
	if (c.asset || !c.ref || c.state !== "restricted" || c.ref.length > 2048)
		return "";
	try {
		const u = new URL(c.ref),
			h = u.hostname;
		if (
			u.protocol !== "https:" ||
			u.port ||
			u.username ||
			u.password ||
			u.origin === self ||
			u.href !== c.ref ||
			u.href.includes("#") ||
			h.length > 253 ||
			!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(h) ||
			/(?:^|\.)(?:localhost|local|internal|lan|home|corp|onion|arpa|nip\.io|sslip\.io|lvh\.me|localtest\.me)$/.test(
				h,
			) ||
			h === "cdn.asurascans.com" ||
			h === "covers.openlibrary.org" ||
			!/\.(?:avif|webp|png|jpe?g|gif)$/i.test(u.pathname) ||
			/%(?:00|2f|5c|0a|0d)/i.test(u.pathname)
		)
			return "";
		for (const [k, v] of u.searchParams)
			if (
				!/^(?:w|h|width|height|q|quality|v|id|format|fit)$/i.test(k) ||
				!/^[a-zA-Z0-9_-]{1,32}$/.test(v)
			)
				return "";
		return h;
	} catch {
		return "";
	}
}
export function domains(books: Book[], self: string) {
	const counts = new Map<string, number>();
	for (const b of books) {
		if (b.archived) continue;
		const host = coverHost(b.cover, self);
		if (host) counts.set(host, (counts.get(host) ?? 0) + 1);
	}
	return counts;
}

// Only public WEBTOON thumbnail paths and MangaDex cover identifiers can enter the hosted thumbnail route.
// The caller must already hold permission for the saved reference's host.
export function hostedThumbnail(ref: string) {
	const origin = "https://webtoon-phinf.pstatic.net";
	if (ref.startsWith(origin) && webtoonPath.test(ref.slice(origin.length)))
		return `/webtoon-cover${ref.slice(origin.length)}`;
	const match =
		/^https:\/\/(?:uploads\.)?mangadex\.org\/covers\/([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\/([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.(?:jpg|jpeg|png|webp))(?:\.(?:256|512)\.jpg)?$/i.exec(
			ref,
		);
	return match ? "/dex-cover/" + match[1] + "/" + match[2] + ".256.jpg" : ref;
}
