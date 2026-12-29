import { dexResult, validDex } from "./dex.js";
// Only compare numeric releases attached to this exact MangaDex title.
export async function compareDex(source, read) {
	if (!validDex(source.dex, source.language)) throw Error("invalid");
	const base = "https://api.mangadex.org/manga/" + source.dex;
	const info = await read(base + "?includes[]=cover_art");
	const feed = async (query) => {
		await new Promise((resolve) => setTimeout(resolve, 450));
		return read(base + "/feed?" + query + "order[chapter]=desc&limit=10");
	};
	const report = dexResult(
		source,
		info,
		await feed("translatedLanguage[]=" + source.language + "&"),
	);
	try {
		const all = await feed("");
		for (const c of all.data) {
			const language = c?.attributes?.translatedLanguage;
			if (
				typeof language !== "string" ||
				!/^[a-z]{2,3}(?:-[a-z0-9]{2,4})?$/.test(language)
			)
				continue;
			const item = dexResult({ ...source, language }, info, { data: [c] });
			if (
				item.latest &&
				(!report.latest || Number(item.latest) > Number(report.latest)) &&
				(!report.highest ||
					Number(item.latest) > Number(report.highest.latest)) &&
				language !== source.language
			)
				report.highest = {
					language,
					latest: item.latest,
					latestUrl: item.latestUrl,
				};
		}
	} catch (error) {
		if (error?.message === "rate") report.retryAfter = error.retryAfter || "60";
		report.partial = true;
	}
	return { ...report, checked: new Date().toISOString() };
}
