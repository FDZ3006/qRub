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
	if (!match) return genericReader(books, raw);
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

// Scores such as 6.0/10 must not become reading positions. Keep the
// original import in history. Only surface ambiguous scales with evidence.
export function sourceRatio(r?: {
	ratio?: string;
	latest?: string | null;
	status?: string;
}) {
	const ratio = r?.ratio;
	if (!ratio) return "";
	const [read, total] = ratio.split("/").map(Number);
	if (total <= 0 || read > total) return "";
	if (
		[5, 10, 100].includes(total) &&
		Number(r?.latest) !== total &&
		!(r?.status === "Up to Date" && read === total)
	)
		return "";
	return ratio;
}

export function readerOrigin(raw: string) {
	try {
		const u = new URL(raw);
		if (
			u.protocol === "https:" &&
			!u.username &&
			!u.password &&
			!u.port &&
			/^[a-z0-9.-]+\.[a-z]{2,63}$/.test(u.hostname) &&
			!/(?:^|\.)(?:internal|local|lan|localhost|home|test|onion)$/.test(
				u.hostname,
			)
		)
			return u.origin;
	} catch {}
	return "";
}

// Match explicit chapter routes within a saved series. Do not infer
// ownership from titles, similar slugs, a hostname alone or query strings.
function genericReader<T extends { links: string[]; archived?: boolean }>(
	books: T[],
	raw: string,
) {
	const origin = readerOrigin(raw);
	if (!origin || raw.length > 2048) return;
	const path = new URL(raw).pathname.replace(/\/$/, "");
	const mgeko =
		/^(?:www\.)?mgeko\.cc$/.test(new URL(origin).hostname) &&
		path.match(
			/^\/reader\/en\/([\w-]+)-chapter-(\d{1,6}(?:\.\d{1,4})?)-eng(?:-li)?$/i,
		);
	if (mgeko) {
		const series = origin + "/manga/" + mgeko[1];
		const matches = books.filter((book) =>
			book.links.some((link) => link.replace(/\/$/, "") === series),
		);
		if (matches.length !== 1 || matches[0].archived) return;
		return { book: matches[0], chapter: mgeko[2], url: origin + path + "/" };
	}
	const m = path.match(
		/^(\/[\w.~-]+(?:\/[\w.~-]+){0,8})\/(?:chapter|chap|ch|episode|ep|bab)[-_/](\d{1,6}(?:\.\d{1,4})?)$/i,
	);
	if (!m) return;
	const [, base, chapter] = m;
	const series = new Set([base]);
	if (
		/(^|\.)ikiru\.(ws|id)$/.test(new URL(origin).hostname) &&
		/^\/series\/[\w.~-]+$/.test(base)
	) {
		series.add(base.replace("/series/", "/manga/"));
		series.add(base.replace("/series/", "/komik/"));
	}
	const reader = base.match(/^\/read\/([\w.~-]+)(?:\/[a-z]{2,3})?$/i);
	if (reader)
		for (const prefix of ["manga", "series", "comic", "komik", "title"])
			series.add("/" + prefix + "/" + reader[1]);
	const found = books.filter((b) =>
		b.links.some((link) => {
			if (readerOrigin(link) !== origin) return false;
			const u = new URL(link);
			if (u.search) return false;
			const saved = u.pathname.replace(/\/$/, "");
			return series.has(saved) || saved === path;
		}),
	);
	if (found.length !== 1 || found[0].archived) return;
	return { book: found[0], url: origin + path, chapter };
}

export function seriesRoute(raw: string, language: string) {
	const origin = readerOrigin(raw);
	if (
		!origin ||
		raw.length > 1000 ||
		!/^https:\/\/[^/]/i.test(raw) ||
		/[\s\\?#]/.test(raw) ||
		/(?:^|\.)(?:corp|arpa|nip\.io|sslip\.io|lvh\.me|localtest\.me)$/.test(
			new URL(origin).hostname,
		)
	)
		return;
	const u = new URL(raw);
	if (
		u.search ||
		u.hash ||
		!["en", "id", "es", "pt-br", "fr", "ja", "ko", "zh"].includes(language)
	)
		return;
	const parts = u.pathname.replace(/\/$/, "").split("/");
	const [, kind, slug] = parts;
	if (["mangadex.org", "www.mangadex.org"].includes(u.hostname)) {
		if (
			kind !== "title" ||
			!slug ||
			!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(slug) ||
			parts.length > 4
		)
			return;
		return {
			origin: "https://api.mangadex.org",
			url: raw,
			dex: slug.toLowerCase(),
			language,
		};
	}
	if (
		parts.length !== 3 ||
		!/^(?:manga|komik|series|manhua|manhwa|title|comics?|webtoons?|books?)$/i.test(
			kind,
		) ||
		!/^[\w.~-]{1,300}$/.test(slug)
	)
		return;
	return { origin, url: raw, slug, language };
}
