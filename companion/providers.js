// Only anonymous, explicit series pages and UUIDs are eligible for remote checks.
import { Parser } from "htmlparser2";
import { readerOrigin } from "../src/transfer.ts";
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const chapter = /^\d{1,6}(?:\.\d{1,4})?$/;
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
		if (kind !== "title" || !uuid.test(slug) || parts.length > 4) return;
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
export function dexResult(source, metadata, feed) {
	const { dex, language } = source;
	if (metadata?.data?.id !== dex || !Array.isArray(feed?.data))
		throw Error("unavailable");
	const manga = metadata.data;
	const name = manga.relationships?.find((x) => x.type === "cover_art")
		?.attributes?.fileName;
	const cover =
		typeof name === "string" && /^[\w-]+\.(?:png|jpe?g|webp)$/i.test(name)
			? `https://uploads.mangadex.org/covers/${dex}/${name}.256.jpg`
			: undefined;
	const item = feed.data
		.filter(
			(c) =>
				uuid.test(c.id) &&
				c.type === "chapter" &&
				c.attributes?.translatedLanguage === language &&
				chapter.test(c.attributes.chapter) &&
				c.relationships?.some((r) => r.type === "manga" && r.id === dex),
		)
		.sort(
			(a, b) => Number(b.attributes.chapter) - Number(a.attributes.chapter),
		)[0];
	const titles = manga.attributes?.title;
	const title =
		titles?.[language] || titles?.en || Object.values(titles || {})[0];
	return {
		title: typeof title === "string" ? title.slice(0, 512) : undefined,
		cover,
		latest: item?.attributes.chapter,
		latestUrl: item ? "https://mangadex.org/chapter/" + item.id : undefined,
	};
}

async function read(url, json = false) {
	const res = await fetch(url, {
		credentials: "omit",
		referrerPolicy: "no-referrer",
		redirect: "error",
		signal: AbortSignal.timeout(8500),
		cache: "no-store",
	});
	if (res.status === 429) throw Error("rate");
	if (
		!res.ok ||
		!res.body ||
		!res.headers
			.get("content-type")
			?.includes(json ? "application/json" : "text/html")
	)
		throw Error("unavailable");
	const stream = res.body.getReader(),
		decoder = new TextDecoder();
	let raw = "",
		size = 0;
	for (;;) {
		const { done, value } = await stream.read();
		if (done) break;
		size += value.byteLength;
		if (size > 2500000) {
			await stream.cancel();
			throw Error("limit");
		}
		raw += decoder.decode(value, { stream: true });
	}
	raw += decoder.decode();
	return json ? JSON.parse(raw) : raw;
}
export async function lookup(source) {
	if (!source.dex) return parsePage(source, await read(source.url));
	const base = source.origin + "/manga/" + source.dex;
	const info = await read(base + "?includes[]=cover_art", true);
	await new Promise((resolve) => setTimeout(resolve, 400));
	return dexResult(
		source,
		info,
		await read(
			base +
				"/feed?translatedLanguage[]=" +
				source.language +
				"&order[chapter]=desc&limit=10",
			true,
		),
	);
}
