import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
	check,
	privateDir,
	personal,
	secureDir,
	saveFile,
	sha,
	validate,
	type State,
	type Store,
} from "./state.ts";
import { raster } from "./covers.ts";
const assets = (s: State) =>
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
export function pack(store: Store, format: string) {
	const s = store.read();
	if (format === "csv")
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
	const library = JSON.stringify(s);
	const files: Record<string, string> = {};
	let total = Buffer.byteLength(library);
	if (format === "portable")
		for (const id of assets(s)) {
			const data = store.asset(id);
			check(data && sha(data) === id);
			total += data.length * 1.34;
			check(total < 180e6, "limit");
			files[id] = data.toString("base64");
		}
	return JSON.stringify({
		"manifest.json": {
			version: 1,
			format,
			checksum: sha(library),
			rights: "Local uploads only. Provider art is reference-only.",
		},
		"library.json": library,
		assets: files,
	});
}
export function exportData(store: Store, format: string) {
	const dir =
		store.root === personal
			? join(privateDir, "exports")
			: join(store.root, "exports");
	secureDir(dir);
	const name =
		"qrub-" + format + "-" + Date.now() + (format === "csv" ? ".csv" : ".json");
	saveFile(join(dir, name), pack(store, format));
	return name;
}
export async function stage(store: Store, text: string) {
	check(Buffer.byteLength(text) <= 200e6);
	const p = z
		.strictObject({
			"manifest.json": z.strictObject({
				version: z.literal(1),
				format: z.enum(["json", "portable"]),
				checksum: z.string(),
				rights: z.string(),
			}),
			"library.json": z.string().max(48e6),
			assets: z.record(z.string().regex(/^[a-f0-9]{64}$/), z.string().max(8e6)),
		})
		.parse(JSON.parse(text));
	const m = p["manifest.json"],
		raw = p["library.json"];
	check(sha(raw) === m.checksum);
	const s = validate(JSON.parse(raw));
	const refs = assets(s);
	check(
		Object.keys(p.assets).length === (m.format === "portable" ? refs.size : 0),
	);
	const images = new Map<string, Buffer>();
	for (const id of refs) {
		const buf =
			m.format === "portable"
				? Buffer.from(p.assets[id] ?? "", "base64")
				: store.asset(id);
		check(buf && sha(buf) === id, "missingAsset");
		images.set(id, await raster(buf, false));
	}
	s.version = 2;
	delete s.receipts;
	s.mode = "off";
	s.generation = randomUUID();
	for (const b of s.books)
		if (b.cover.state === "loading") b.cover.state = "queued";
	return { s, images };
}
export function replace(
	store: Store,
	staged: Awaited<ReturnType<typeof stage>>,
	expected: string,
) {
	check(
		store.read().version === 2 &&
			sha(JSON.stringify(store.read())) === expected,
		"conflict",
	);
	store.snapshot();
	store.transaction((s) => {
		check(sha(JSON.stringify(s)) === expected, "conflict");
		for (const [id, buf] of staged.images) check(store.put(buf) === id);
		Object.assign(s, staged.s);
	});
}
