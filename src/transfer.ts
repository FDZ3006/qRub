// Shared by the unpacked client and the server. Never treat a destination as evidence.
export function cleanLink(raw: string) {
	if (!raw) return "";
	if (
		typeof raw !== "string" ||
		raw.length > 2048 ||
		!/^(https?):\/\/[^/]/i.test(raw) ||
		/[\s\\]/.test(raw)
	)
		throw Error("url");
	const u = new URL(raw);
	if (u.username || u.password || [...raw].some((c) => c.charCodeAt(0) < 32))
		throw Error("url");
	for (const key of [...u.searchParams.keys()])
		if (
			/auth|token|sig|pass|session|secret|credential|code|key|^utm_|email|jwt|cookie/i.test(
				key,
			)
		)
			u.searchParams.delete(key);
	if (/=|token|session|auth|secret/i.test(decodeURIComponent(u.hash)))
		u.hash = "";
	return u.href;
}
export type Entry = {
	title: string;
	url: string;
	resume?: string;
	next?: string;
	latest?: string;
	latestUrl?: string;
	lastRead?: string;
	status?: string;
	cover?: string;
	artwork?: string;
	edition?: string;
	via: string;
	position?: string;
	observed?: string;
};
export function entry(input: Entry): Entry {
	const row: Entry = { title: "", url: "", via: "" };
	for (const [k, v] of Object.entries(input)) {
		if (
			![
				"title",
				"url",
				"resume",
				"next",
				"latest",
				"latestUrl",
				"lastRead",
				"status",
				"cover",
				"artwork",
				"edition",
				"via",
				"position",
				"observed",
			].includes(k) ||
			typeof v !== "string"
		)
			throw Error("fields");
		if (!v.trim()) continue;
		if (["url", "resume", "latestUrl", "cover"].includes(k)) {
			Object.assign(row, { [k]: cleanLink(v) });
			continue;
		}
		if (k === "artwork") {
			if (v.length > 120000 || !/^UklGR[A-Za-z0-9+/]+=*$/.test(v))
				throw Error("image");
		} else if (v.length > (k === "title" ? 512 : 80)) throw Error("length");
		Object.assign(row, { [k]: v.trim() });
	}
	if (!row.via || !(row.title || row.url)) throw Error("title");
	if (!row.title)
		row.title =
			new URL(row.url).hostname + new URL(row.url).pathname.slice(0, 120);
	if (row.observed && !Number.isFinite(Date.parse(row.observed)))
		throw Error("date");
	return row;
}
export const norm = (v: string) =>
	v.normalize("NFKC").toLowerCase().trim().replace(/\s+/g, " ");
export function identity(r: Entry) {
	return r.url || norm(r.title) + "|" + (r.edition || "");
}
export type Pointer = {
	url: string;
	chapter: string;
	percent: number;
	panel: number;
	offset: number;
	width: number;
};
export type Command = {
	version: 1;
	id: string;
	profile: string;
	items: {
		op: "new" | "link" | "position" | "anchor" | "complete" | "open";
		id: string;
		rev: number;
		row?: Entry;
		value?: string;
		anchor?: Pointer;
	}[];
};

// Asura can append an eight-digit hexadecimal suffix when it opens a chapter.
// Prefer exact ownership, and never guess between two matching library entries.
export function readerMatch<T extends { links: string[]; archived?: boolean }>(
	books: T[],
	raw: string,
) {
	const match =
		/^https:\/\/asurascans\.com\/comics\/([a-z0-9_-]{1,300})\/chapter\/(\d{1,6}(?:\.\d{1,4})?)\/?(?:[?#].*)?$/i.exec(
			raw,
		);
	if (!match) return;
	const [, slug, chapter] = match;
	const series = "https://asurascans.com/comics/" + slug;
	const owners = (base: string) =>
		books.filter((book) =>
			book.links.some((link) => {
				const path = link.split(/[?#]/)[0].replace(/\/$/, "");
				return path === base || path.startsWith(base + "/chapter/");
			}),
		);
	let found = owners(series);
	if (!found.length && /-[a-f0-9]{8}$/i.test(slug))
		found = owners(series.slice(0, -9));
	if (found.length !== 1 || found[0].archived) return;
	return { book: found[0], chapter, url: series + "/chapter/" + chapter };
}
