import { z } from "zod";
import { get, raster, safeQuery } from "./covers.ts";
import { check } from "./state.ts";
export const manga = z.object({
	id: z.uuid(),
	file: z.string().regex(/^[0-9a-f-]{36}\.(jpg|jpeg|png|webp)$/),
	title: z.string().min(1).max(512),
	names: z.array(z.string()),
	year: z.number().nullable(),
	language: z.string(),
	format: z.string(),
});
export type Manga = z.infer<typeof manga>;
export const canon = (s: string) =>
	s
		.normalize("NFKC")
		.toLowerCase()
		.replace(/[\p{P}\p{Z}\s]+/gu, "");
export function assess(names: string[], items: Manga[], id?: string) {
	const keys = new Set(names.map(canon).filter(Boolean));
	const score = (m: Manga) =>
		new Set(m.names.map(canon).filter((k) => keys.has(k))).size;
	const options = items.sort(
		(a, b) => Number(b.id === id) - Number(a.id === id) || score(b) - score(a),
	);
	const exact = options.filter((m) => score(m));
	const top = options[0];
	const confident =
		top &&
		top.format === "comic" &&
		(id ? top.id === id : exact.length === 1 && score(top) >= 2);
	return { options, choice: confident ? top : undefined };
}
export async function lookupManga(title: string, id?: string) {
	check(safeQuery(title) && canon(title));
	const u = new URL("https://api.mangadex.org/manga");
	u.search = new URLSearchParams({
		[id ? "ids[]" : "title"]: id ? z.uuid().parse(id) : title,
		"contentRating[]": "safe",
		"includes[]": "cover_art",
		limit: "8",
		"order[relevance]": "desc",
	}).toString();
	const json = JSON.parse((await get(u)).toString());
	check(json.result === "ok" && Array.isArray(json.data));
	const options: Manga[] = [];
	for (const row of json.data) {
		const a = row.attributes;
		if (a.contentRating !== "safe") continue;
		const names = Object.values<string>(a.title).concat(
			...a.altTitles.map((t: Record<string, string>) => Object.values(t)),
		);
		const entry = manga.safeParse({
			id: row.id,
			file: row.relationships.find(
				(r: { type: string }) => r.type === "cover_art",
			)?.attributes?.fileName,
			title: a.title.en || names[0],
			names,
			year: a.year,
			language: a.originalLanguage,
			format: /\b(novel|anthology|doujinshi)\b/i.test(names[0])
				? "other"
				: "comic",
		});
		if (entry.success) options.push(entry.data);
	}
	if (json.data.length && !options.length) throw Error("metadata");
	return options;
}
export const thumbnail = (m: Pick<Manga, "id" | "file">) =>
	rasterUrl(m.id, m.file);
async function rasterUrl(id: string, file: string) {
	return raster(
		await get(
			new URL(
				"https://uploads.mangadex.org/covers/" + id + "/" + file + ".256.jpg",
			),
		),
	);
}
