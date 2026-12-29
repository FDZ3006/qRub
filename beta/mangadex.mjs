import { webtoonPath } from "../src/webtoon.ts";
import { compareDex } from "../companion/comparison.js";
import { validDex, read } from "../companion/dex.js";
import { within } from "./auth.mjs";

// Only public title data is shared. Never include a reader, session or saved URL.
export async function mangaCheck(request, subject, env, headers) {
	const id = request.headers.get("x-manga-id")?.toLowerCase();
	const language = request.headers.get("x-manga-language");
	const error = (issue, status) =>
		Response.json({ issue }, { status, headers });
	if (!validDex(id, language)) return error("invalid", 400);
	const cache = globalThis.caches?.default;
	const key = new Request(
		env.BETA_ORIGIN + "/_metadata2/" + id + "/" + language,
	);
	const hit = await cache?.match(key).catch(() => undefined);
	if (hit) return Response.json(await hit.json(), { headers });
	// Limit one queue to 18 of the existing 24 global slots per minute.
	const limited = (retry) =>
		Response.json(
			{ issue: "rate" },
			{ status: 429, headers: { ...headers, "Retry-After": String(retry) } },
		);
	const reset = (interval) =>
		Math.ceil((interval - (Date.now() % interval)) / 1000);
	if (
		!(await within(env.DB, "dex:" + subject, 18)) ||
		!(await within(env.DB, "dex-global", 24))
	)
		return limited(reset(60000));
	if (!(await within(env.DB, "dex-day", 1200, 86400000)))
		return limited(reset(86400000));
	try {
		const result = await compareDex({ dex: id, language }, (url) =>
			read(url, true, {
				"User-Agent": "qRub/0.8 (+https://github.com/FDZ3006/qRub)",
				Accept: "application/json",
			}),
		);
		if (cache && !result.partial)
			await cache
				.put(
					key,
					Response.json(result, {
						headers: { "cache-control": "public, max-age=900" },
					}),
				)
				.catch(() => {});
		return Response.json(result, { headers });
	} catch (e) {
		if (e.message === "rate") return limited(e.retryAfter || 60);
		if (e.name === "TimeoutError") return error("timeout", 504);
		return error(
			["blocked", "redirect", "missing"].includes(e.message)
				? e.message
				: "unavailable",
			502,
		);
	}
}

// Only authenticated same-origin image requests. Never forward cookies, reader
// headers, query strings or redirects. Cache only validated public JPEGs and PNGs.
export async function mangaCover(request, subject, env, headers) {
	const url = new URL(request.url);
	const denied = (status) => new Response(null, { status, headers });
	const prefix = "/webtoon-cover";
	const path = url.pathname.slice(prefix.length);
	const poster = url.pathname.startsWith(prefix) && webtoonPath.test(path);
	const png = poster && path.toLowerCase().endsWith(".png");
	const mime = png ? "image/png" : "image/jpeg";
	const match =
		/^\/dex-cover\/([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\/([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.(?:jpg|jpeg|png|webp)\.256\.jpg)$/i.exec(
			url.pathname,
		);
	if (
		(!match && !poster) ||
		url.search ||
		request.method !== "GET" ||
		request.headers.get("sec-fetch-site") !== "same-origin" ||
		request.headers.get("sec-fetch-dest") !== "image"
	)
		return denied(403);
	const cache = globalThis.caches?.default;
	const key = new Request(env.BETA_ORIGIN + "/_thumb" + url.pathname);
	const image = (body) =>
		new Response(body, {
			headers: {
				...headers,
				"content-type": mime,
				"cache-control": "private, max-age=3600",
			},
		});
	const hit = await cache?.match(key).catch(() => undefined);
	if (hit) return image(hit.body);
	if (
		!(await within(env.DB, "thumb:" + subject, 60)) ||
		!(await within(env.DB, "thumb-global", 150)) ||
		!(await within(env.DB, "thumb-day", 1800, 86400000))
	)
		return denied(429);
	try {
		const res = await fetch(
			poster
				? "https://webtoon-phinf.pstatic.net" + path + "?type=q90"
				: "https://uploads.mangadex.org/covers/" + match[1] + "/" + match[2],
			{
				redirect: "manual",
				headers: {
					Accept: mime,
					...(poster ? { Referer: "https://www.webtoons.com/" } : {}),
					"User-Agent": "qRub/1.0 (+https://github.com/FDZ3006/qRub)",
				},
				signal: AbortSignal.timeout(8000),
			},
		);
		const limit = 512 * 1024;
		if (
			res.status !== 200 ||
			res.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
				mime ||
			Number(res.headers.get("content-length")) > limit ||
			!res.body
		)
			return denied(502);
		const reader = res.body.getReader(),
			bytes = new Uint8Array(limit);
		let offset = 0;
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			if (offset + value.length > limit) {
				await reader.cancel();
				return denied(502);
			}
			bytes.set(value, offset);
			offset += value.length;
		}
		const signature = png ? [137, 80, 78, 71, 13, 10, 26, 10] : [255, 216, 255];
		if (signature.some((byte, i) => bytes[i] !== byte)) return denied(502);
		const data = bytes.subarray(0, offset);
		if (
			cache &&
			!/no-store|private/i.test(res.headers.get("cache-control") || "")
		)
			await cache
				.put(
					key,
					new Response(data, {
						headers: {
							"content-type": mime,
							"cache-control": "public, max-age=3600",
						},
					}),
				)
				.catch(() => {});
		return image(data);
	} catch {
		return denied(502);
	}
}
