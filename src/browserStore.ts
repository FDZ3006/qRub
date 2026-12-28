import { account } from "./cloud.ts";
import { sha } from "./digest.ts";
import { archive, assets, csv } from "./portable.ts";
import { check, initial, validate, type State } from "./state.ts";
import { mutate, view } from "./service.ts";
import { IntakeReview } from "./review.ts";
import { blank } from "./domain.ts";

type Library = {
	state: State;
	files: Record<string, string>;
	meta: Record<string, unknown>;
	revision: number;
};
type Message = Record<string, unknown>;
const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const size = (s: string) => new Blob([s]).size;
async function image(data: string, restore = false) {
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
class Draft {
	data: Library;
	constructor(data: Library) {
		this.data = data;
	}
	read() {
		return this.data.state;
	}
	transaction(fn: (s: State) => void) {
		fn(this.read());
	}
	// The previous record remains intact until the IDB transaction commits.
	snapshot() {}
	put(data: string) {
		const id = sha(bytes(data));
		this.data.files[id] = data;
		return id;
	}
}
class Review extends IntakeReview<Draft> {
	get<T>(name: string) {
		return this.store.data.meta[name] as T | undefined;
	}
	put(name: string, value: unknown) {
		this.store.data.meta[name] = value;
	}
	image(data: string) {
		return image(data);
	}
	saveImage(data: string) {
		return this.store.put(data);
	}
}
function backup(d: Library, format: string) {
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
async function restore(file: File, d: Library) {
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
function open() {
	return new Promise<IDBDatabase>((resolve, reject) => {
		const r = indexedDB.open("qrub-beta", 1);
		r.onupgradeneeded = () => r.result.createObjectStore("libraries");
		r.onsuccess = () => resolve(r.result);
		r.onerror = () => reject(r.error);
		r.onblocked = () => reject(Error("conflict"));
	});
}
async function access(key: string, write?: Library) {
	const db = await open().catch((e) => {
		if (e.message === "conflict") throw e;
		throw Error(e.name === "QuotaExceededError" ? "quota" : "storage");
	});
	try {
		return await new Promise<Library | undefined>((resolve, reject) => {
			const tx = db.transaction("libraries", write ? "readwrite" : "readonly");
			const store = tx.objectStore("libraries");
			const read = store.get(key);
			let stale = false;
			read.onsuccess = () => {
				if (!write) return;
				if ((read.result?.revision ?? 0) !== write.revision) {
					stale = true;
					tx.abort();
					return;
				}
				write.revision++;
				store.put(write, key);
			};
			tx.oncomplete = () => resolve(read.result);
			tx.onabort = () =>
				reject(
					tx.error?.name === "QuotaExceededError"
						? Error("quota")
						: Error(stale ? "conflict" : "storage"),
				);
		});
	} finally {
		db.close();
	}
}
const urls = new Map<string, string>();
export const media = (id: string) => urls.get(id) ?? "";
function loadMedia(d: Library) {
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
export function browserStore(
	key: string,
	demo: boolean,
	authorize: () => Promise<void>,
	subject?: string,
	lock?: () => void,
) {
	let preview: { token: string; expires: number; data: Library } | undefined;
	const cloud = subject ? account(subject, lock) : undefined;
	const pref = "qrub-storage:" + key;
	let mode: string | null = cloud ? localStorage.getItem(pref) : null;
	let displayed = "";
	const select = (value: string) => {
		localStorage.setItem(pref, value);
		mode = value;
		displayed = "";
		preview = undefined;
	};
	const decode = (text: string) => {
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
			check(d.files[id] && sha(bytes(d.files[id])) === id, "missingAsset");
		return d;
	};
	async function perform(
		msg?: Message,
		raw?: File,
		intake = false,
		expected?: string | number,
	) {
		await authorize();
		let result: object;
		if (cloud) check(localStorage.getItem(pref) === mode, "conflict");
		let local = mode === "account" ? undefined : await access(key);
		let available = false;
		let unavailable = false;
		if (cloud && mode !== "account" && (!msg || msg.action === "migrate")) {
			try {
				available = !!(await cloud.head());
			} catch {
				unavailable = true;
			}
			if (!mode && available && !local) select("account");
		}
		if (cloud && msg?.action === "local") {
			select("local");
			return {};
		}
		if (cloud && mode === "account" && !msg && !(await cloud.head())) {
			select("local");
			local = await access(key);
		}
		const remote =
			cloud && (mode === "account" || msg?.action === "connect")
				? await cloud.read()
				: undefined;
		if (remote && msg?.action === "connect") {
			decode(remote.text);
			select("account");
			return {};
		}
		if (remote && msg) check(displayed === remote.tag, "conflict");
		if (expected !== undefined)
			check(expected === (remote?.tag ?? local?.revision), "conflict");
		const data: Library = remote
			? decode(remote.text)
			: (local ?? {
					state: initial(),
					files: {},
					meta: {},
					revision: 0,
				});
		if (!data.revision && demo) {
			for (const title of ["Glass Harbour", "Hollow Station", "Red Planet"]) {
				const b = blank(crypto.randomUUID(), title);
				b.position = "2.5";
				b.certainty = "confirmed";
				data.state.books.push(b);
			}
		}
		const store = new Draft(data),
			review = new Review(store),
			s = data.state;
		if (cloud && msg?.action === "migrate") {
			check(
				!remote &&
					!available &&
					!unavailable &&
					local &&
					!review.pending() &&
					data.revision === msg.revision &&
					s.generation === msg.generation,
				"conflict",
			);
			const text = JSON.stringify(data);
			decode(text);
			await authorize();
			const { tag } = await cloud.write(text, "new");
			const copy = await cloud.read();
			check(
				copy.tag === tag &&
					copy.text === text &&
					(await access(key))?.revision === data.revision,
				"conflict",
			);
			select("account");
			return {};
		}
		if (remote && cloud && msg?.action === "remove-cloud") {
			check(msg.tag === remote.tag && !review.pending(), "conflict");
			await cloud.remove(remote.tag);
			select("local");
			return {};
		}
		if (remote)
			check(
				!raw && msg?.action !== "replace" && msg?.action !== "erase",
				"conflict",
			);
		if (!msg) {
			displayed = remote?.tag ?? "";
			if (!data.revision) await access(key, data);
			loadMedia(data);
			return {
				...view(s),
				storageRevision: data.revision,
				syncMode: cloud
					? remote
						? "account"
						: unavailable
							? "unavailable"
							: available
								? "available"
								: "local"
					: undefined,
				syncTag: remote?.tag,
				syncPercent: remote?.percent,
				candidate: true,
				demo: false,
				pending: review.pending(),
				dex: { mode: "off", entries: [] },
			};
		}
		if (raw) {
			preview = undefined;
			const incoming = await restore(raw, data);
			preview = {
				data: incoming,
				expires: Date.now() + 120000,
				token: crypto.randomUUID(),
			};
			const ids = new Set(s.books.map((b) => b.id));
			return {
				token: preview.token,
				current: ids.size,
				incoming: incoming.state.books.length,
				overlap: incoming.state.books.filter((b) => ids.has(b.id)).length,
				images: Object.keys(incoming.files).length,
			};
		}
		if (intake) {
			check(size(JSON.stringify(msg)) <= 16e6, "limit");
			result = await review.handle(msg);
			if (msg.op === "read") return result;
		} else if (msg.action === "export") return backup(data, String(msg.value));
		else if (msg.action === "cancel") {
			preview = undefined;
			return {};
		} else if (msg.action === "erase") {
			check(
				msg.generation === s.generation && msg.revision === data.revision,
				"conflict",
			);
			Object.assign(data, { state: initial(), files: {}, meta: {} });
			preview = undefined;
			result = {};
		} else if (msg.action === "replace") {
			check(
				preview &&
					preview.data.revision === data.revision &&
					preview.token === msg.token &&
					msg.confirm === true &&
					Date.now() < preview.expires &&
					!review.pending(),
				"conflict",
			);
			Object.assign(data, preview.data);
			preview = undefined;
			result = {};
		} else {
			check(msg.action !== "mode");
			result = mutate(
				store,
				msg,
				msg.action === "cover" && typeof msg.data === "string"
					? await image(msg.data)
					: undefined,
			);
		}
		validate(data.state);
		const stateSize = size(JSON.stringify(data.state));
		check(stateSize <= 48e6, "limit");
		const ids = assets(data.state);
		for (const id of Object.keys(data.files))
			if (!ids.has(id)) delete data.files[id];
		check(size(JSON.stringify(data.files)) + stateSize < 180e6, "limit");
		await authorize();
		if (remote && cloud) {
			data.revision++;
			displayed = (await cloud.write(JSON.stringify(data), remote.tag)).tag;
		} else await access(key, data);
		return result;
	}
	return (
		msg?: Message,
		raw?: File,
		intake = false,
		expected?: string | number,
	) =>
		cloud
			? navigator.locks.request(pref, () => perform(msg, raw, intake, expected))
			: perform(msg, raw, intake, expected);
}
