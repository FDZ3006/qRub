import { z } from "zod";
import type { State } from "./state.ts";
export const assets = (s: State) =>
	new Set(
		[
			...s.books,
			...s.history.flatMap((h) => (h.before ? [h.before, h.after] : [h.after])),
		]
			.map((b) => b.cover.asset)
			.filter((v): v is string => !!v),
	);
export function csvField(s: string) {
	return (
		'"' +
		(/^[\s\p{Cc}]*[=+@-]/u.test(s) ? "'" : "") +
		s.replaceAll('"', '""') +
		'"'
	);
}
export function csv(s: State) {
	return [
		"Title,Position,Confidence,Latest,Status,Notes,Archived",
		...s.books.map((b) =>
			[
				b.title,
				b.position ?? "",
				b.certainty,
				b.latest ?? "",
				b.status,
				b.notes,
				String(b.archived),
			]
				.map(csvField)
				.join(","),
		),
	].join("\r\n");
}
export const archive = z.strictObject({
	"manifest.json": z.strictObject({
		version: z.literal(1),
		format: z.enum(["json", "portable"]),
		checksum: z.string(),
		rights: z.string(),
	}),
	"library.json": z.string().max(48e6),
	assets: z.record(z.string().regex(/^[a-f0-9]{64}$/), z.string().max(8e6)),
});
