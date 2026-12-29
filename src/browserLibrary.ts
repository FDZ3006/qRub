import { sha } from "./digest.ts";
import { archive, assets, csv } from "./portable.ts";
import { check, validate, type State } from "./state.ts";

export type Library = {
	state: State;
	files: Record<string, string>;
	meta: Record<string, unknown>;
	revision: number;
};
const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export function putImage(data: Library, base64: string) {
	const id = sha(bytes(base64));
	data.files[id] = base64;
	return id;
}
export const size = (s: string) => new Blob([s]).size;
export async function image(data: string, restore = false) {
	const raw = bytes(data);
	check(
		raw.length <= 6e6 &&
			(!restore ||
				(data.startsWith("UklGR") &&
					atob(data.slice(0, 16)).slice(8) === "WEBP")),
	);
	const input = new Blob([raw]);
	const bitmap = await createImageBitmap(input);
	try {
		const { width: w, height: h } = bitmap;
		check(w >= 32 && h >= 32 && w <= 6000 && h <= 6000 && w * h <= 16e6);
		if (restore) return data;
		const canvas = document.createElement("canvas");
		const scale = Math.min(640 / w, 960 / h, 1);
		canvas.width = Math.max(32, Math.round(w * scale));
		canvas.height = Math.max(32, Math.round(h * scale));
		canvas
			.getContext("2d")
			?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
		const out = canvas.toDataURL("image/webp", 0.88);
		check(out.startsWith("data:image/webp;base64,"));
		return out.split(",")[1];
	} finally {
		bitmap.close();
	}
}
export function backup(d: Library, format: string) {
	check(["portable", "json", "csv"].includes(format));
	const library = JSON.stringify(d.state);
	const files: Record<string, string> = {};
	if (format === "portable")
		for (const id of assets(d.state)) {
			const data = d.files[id];
			check(data && sha(bytes(data)) === id, "missingAsset");
			files[id] = data;
		}
	const text =
		format === "csv"
			? csv(d.state)
			: JSON.stringify({
					"manifest.json": {
						version: 1,
						format,
						checksum: sha(library),
						rights: "Local uploads only. Provider art is reference-only.",
					},
					"library.json": library,
					assets: files,
				});
	check(size(text) <= 200e6, "limit");
	return {
		name:
			"qrub-" +
			format +
			"-" +
			Date.now() +
			(format === "csv" ? ".csv" : ".json"),
		text,
	};
}
export async function restore(file: File, d: Library) {
	check(file.size <= 200e6, "limit");
	const p = archive.parse(JSON.parse(await file.text()));
	const m = p["manifest.json"],
		raw = p["library.json"];
	check(sha(raw) === m.checksum);
	const state = validate(JSON.parse(raw));
	const refs = assets(state),
		files: Record<string, string> = {};
	check(
		Object.keys(p.assets).length === (m.format === "portable" ? refs.size : 0),
	);
	for (const id of refs) {
		const data = (m.format === "portable" ? p.assets : d.files)[id];
		check(data && sha(bytes(data)) === id, "missingAsset");
		files[id] = await image(data, true);
	}
	state.mode = "off";
	state.version = 2;
	state.generation = crypto.randomUUID();
	delete state.receipts;
	return { state, files, meta: {}, revision: d.revision };
}
export const decode = (text: string, sparse = false) => {
	const d = JSON.parse(text) as Library;
	validate(d.state);
	check(
		d.state.mode === "off" &&
			Number.isSafeInteger(d.revision) &&
			d.revision > 0,
	);
	check(
		d.meta &&
			typeof d.meta === "object" &&
			d.files &&
			typeof d.files === "object",
	);
	for (const id of assets(d.state))
		check(
			(sparse && d.files[id] === "") ||
				(d.files[id] && sha(bytes(d.files[id])) === id),
			"missingAsset",
		);
	return d;
};
const urls = new Map<string, string>();
export const media = (id: string) => urls.get(id) ?? "";
export function loadMedia(d: Library) {
	const ids = assets(d.state);
	for (const [id, u] of urls)
		if (!ids.has(id)) {
			URL.revokeObjectURL(u);
			urls.delete(id);
		}
	for (const id of ids)
		if (!urls.has(id) && d.files[id])
			urls.set(
				id,
				URL.createObjectURL(
					new Blob([bytes(d.files[id])], { type: "image/webp" }),
				),
			);
}
