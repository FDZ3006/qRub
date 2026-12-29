import { read, dexLookup, validDex } from "./dex.js";
export { dexResult } from "./dex.js";
// Only anonymous, explicit series pages and UUIDs are eligible for remote checks.
import { Parser } from "htmlparser2";
import { readerOrigin, readerMatch } from "../src/transfer.ts";
export function sourceFor(raw, language) {
	const origin = readerOrigin(raw);
	if (
		!origin ||
		raw.length > 1000 ||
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
		if (kind !== "title" || !validDex(slug, language) || parts.length > 4)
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
function safeImage(value, base) {
	try {
		if (!value) return;
		const u = new URL(value, base);
		if (!readerOrigin(u.href) || u.href.length > 1500) return;
		u.hash = "";
		for (const k of [...u.searchParams.keys()])
			if (!/^(width|height|w|h|q|format|v)$/i.test(k)) u.searchParams.delete(k);
		return u.href;
	} catch {
		return;
	}
}
export function pageResult(source, links, cover) {
	const base = new URL(source.url),
		root = base.pathname.replace(/\/$/, "");
	let latest, latestUrl;
	for (const [href, text] of links) {
		let u;
		try {
			u = new URL(href, base);
		} catch {
			continue;
		}
		if (
			u.origin !== source.origin ||
			u.username ||
			u.password ||
			u.search ||
			u.hash ||
			u.href.length > 1500
		)
			continue;
		const family = base.hostname.replace(/^www\./, "");
		let number = text
			?.trim()
			.match(
				/^(?:ch(?:apter)?\.?)\s*(\d{1,6}(?:\.\d{1,4})?)(?![\d.]|-\d)(?:\s|$)/i,
			)?.[1];
		if (family === "flamecomics.xyz" || family === "mgeko.cc") {
			// Series pages use a bare edition label followed by release age.
			// Require the reader link to independently confirm the same chapter.
			if (family === "mgeko.cc") {
				if (source.language !== "en") continue;
				number ??= text
					?.trim()
					.match(/^(\d{1,6}(?:\.\d{1,4})?)-eng(?:-li)?(?:\s|$)/i)?.[1];
			}
			if (!number) continue;
			if (
				family === "flamecomics.xyz"
					? !/^\/series\/\d+\/[\w-]+\/?$/.test(u.pathname) ||
						!u.pathname.startsWith(root + "/")
					: readerMatch([{ links: [source.url] }], u.href)?.chapter !== number
			)
				continue;
			if (latest === undefined || +number > +latest) {
				latest = number;
				latestUrl = u.href;
			}
			continue;
		}
		const m = u.pathname.match(
			/^(.*)\/(?:ch(?:ap(?:ter)?)?|bab|ep(?:isode)?)[-_/](\d{1,6}(?:\.\d{1,4})?)\/?$/i,
		);
		if (!m) continue;
		const [, path, n] = m;
		const ikiru =
			/(^|\.)ikiru\.(ws|id)$/.test(base.hostname) &&
			path === "/series/" + source.slug;
		if (
			path !== root &&
			!ikiru &&
			path !== "/read/" + source.slug &&
			path !== "/read/" + source.slug + "/" + source.language
		)
			continue;
		const label = text?.match(
			/\b(?:ch(?:ap(?:ter)?)?|bab|ep(?:isode)?)\.?\s*[:#-]?\s*(\d+(?:\.\d+)?)/i,
		);
		if (label && Number(label[1]) !== Number(n)) continue;
		if (latest === undefined || Number(n) > Number(latest)) {
			latest = n;
			latestUrl = u.href;
		}
	}
	return { latest, latestUrl, cover: safeImage(cover, base) };
}
export function parsePage(source, html) {
	const links = [];
	let cover, link;
	// Streaming tokenizer. The response never enters a live DOM.
	const parser = new Parser({
		onopentag(name, attrs) {
			if (name === "meta" && attrs.property === "og:image")
				cover = attrs.content;
			if (name === "a" && attrs.href && links.length < 4000) {
				link = [attrs.href, ""];
				links.push(link);
			}
		},
		ontext(s) {
			if (link && link[1].length < 180) link[1] += s.slice(0, 180);
		},
		onclosetag(name) {
			if (name === "a") link = undefined;
		},
	});
	parser.end(html);
	return pageResult(source, links, cover);
}
export async function lookup(source) {
	if (!source.dex) return parsePage(source, await read(source.url));
	return dexLookup(source);
}
