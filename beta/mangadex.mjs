import { validDex, dexLookup } from "../companion/dex.js";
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
		env.BETA_ORIGIN + "/_metadata/" + id + "/" + language,
	);
	const hit = await cache?.match(key).catch(() => undefined);
	if (hit) return Response.json(await hit.json(), { headers });
	if (
		!(await within(env.DB, "dex:" + subject, 6)) ||
		!(await within(env.DB, "dex-global", 24)) ||
		!(await within(env.DB, "dex-day", 1200, 86400000))
	)
		return error("rate", 429);
	try {
		const result = await dexLookup(
			{ dex: id, language },
			{
				"User-Agent": "qRub/0.8 (+https://github.com/FDZ3006/qRub)",
				Accept: "application/json",
			},
		);
		if (cache)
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
		if (e.message === "rate") return error("rate", 429);
		if (e.name === "TimeoutError") return error("timeout", 504);
		return error(
			["blocked", "redirect", "missing"].includes(e.message)
				? e.message
				: "unavailable",
			502,
		);
	}
}
