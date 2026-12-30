const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const chapter = /^\d{1,6}(?:\.\d{1,4})?$/;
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

export async function read(url, json = false, headers) {
	const res = await fetch(url, {
		headers,
		credentials: "omit",
		referrerPolicy: "no-referrer",
		// The hosted Worker predates fetch_redirect_error. Never follow a redirect.
		redirect: json ? "manual" : "error",
		signal: AbortSignal.timeout(8500),
		cache: "no-store",
	});
	if (res.status >= 300 && res.status < 400) throw Error("redirect");
	if (res.status === 404) throw Error("missing");
	if (res.headers.get("cf-mitigated") === "challenge") throw Error("challenge");
	if (res.status === 403) throw Error("blocked");
	if (res.status === 429)
		throw Object.assign(Error("rate"), {
			retryAfter: res.headers.get("retry-after"),
		});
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
export async function dexLookup(source, headers) {
	if (!uuid.test(source.dex) || !languages.includes(source.language))
		throw Error("invalid");
	const base = "https://api.mangadex.org" + "/manga/" + source.dex;
	const info = await read(base + "?includes[]=cover_art", true, headers);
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
			headers,
		),
	);
}
export const languages = ["en", "id", "es", "pt-br", "fr", "ja", "ko", "zh"];
export function validDex(id, language) {
	return (
		typeof id === "string" && uuid.test(id) && languages.includes(language)
	);
}
