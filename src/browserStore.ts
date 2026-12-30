import { applyImport, planImport } from "./sync/merge.ts";
import { entities } from "./sync/client.ts";
import { account, type Snapshot } from "./cloud.ts";
import {
	backup,
	decode,
	image,
	loadMedia,
	restore,
	size,
	type Library,
} from "./browserLibrary.ts";
import { access as browserAccess } from "./indexedLibrary.ts";
export { media } from "./browserLibrary.ts";
import { assets } from "./portable.ts";
import { check, initial, validate } from "./state.ts";
import { mutate, view } from "./service.ts";

import { blank } from "./domain.ts";

type Message = Record<string, unknown>;
import { Draft, Review } from "./sync/draft.ts";
export function browserStore(
	key: string,
	demo: boolean,
	authorize: () => Promise<void>,
	subject?: string,
	lock?: () => void,
	entityMode = false,
	canQueue = () => false,
	access = browserAccess,
	fork?: (data: Library, backupRevision?: number) => Promise<void>,
	commitImport?: (
		data: Library,
		replace: boolean,
		key: string,
	) => Promise<void>,
) {
	let preview:
		| { generation: string; token: string; expires: number; data: Library }
		| undefined;
	const sync = subject && entityMode ? entities(subject, lock) : undefined;
	const legacy = subject ? account(subject, lock) : undefined;
	const cloud = sync ?? legacy;
	const pref = "qrub-storage:" + key;
	let mode: string | null = cloud ? localStorage.getItem(pref) : null;
	// Keep immutable wire text, never a mutable Draft or a shared user cache.
	let cached: Snapshot | undefined;
	let displayed = "";
	let projection: ReturnType<typeof project> | undefined;
	function project(
		data: Library,
		remote?: Snapshot,
		available = false,
		unavailable = false,
	) {
		loadMedia(data);
		return {
			...view(data.state),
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
			preferences: remote ? sync?.preferences() : undefined,
			queueIssue: sync?.status(),
			syncPercent: remote?.percent,
			candidate: true,
			demo: false,
			pending: new Review(new Draft(data)).pending(),
			dex: { mode: "off", entries: [] },
		};
	}
	const select = (value: string) => {
		localStorage.setItem(pref, value);
		mode = value;
		cached = undefined;
		projection = undefined;
		displayed = "";
		preview = undefined;
	};
	function offlineReady() {
		return !!(
			sync &&
			cached &&
			projection &&
			mode === "account" &&
			localStorage.getItem(pref) === mode &&
			canQueue()
		);
	}
	async function perform(
		msg?: Message,
		raw?: File,
		intake = false,
		expected?: string | number,
	) {
		if (!msg && !navigator.onLine && offlineReady() && projection)
			return projection;
		const queuedWrite =
			sync &&
			mode === "account" &&
			cached &&
			msg &&
			canQueue() &&
			(intake
				? msg.op !== "read"
				: [
						"edit",
						"opened",
						"cover",
						"add",
						"bulk",
						"undo",
						"delete-series",
					].includes(String(msg.action)));
		if (!queuedWrite) await authorize();
		if (sync && mode === "account" && msg?.action === "resolve-position")
			return sync.resolve(msg.operation, msg.revision);
		if (sync && msg?.action === "queue")
			return (await sync.pending(msg.discard as string | undefined)) ?? {};
		if (sync && !msg && mode === "account" && (await sync.flush()))
			window.dispatchEvent(new Event("qrub-delivered"));
		let result: object;
		if (cloud) check(localStorage.getItem(pref) === mode, "conflict");
		let local = mode === "account" ? undefined : await access(key);
		if (
			fork &&
			local &&
			(raw ||
				msg?.action === "import-desktop" ||
				(msg?.action === "export" && msg.value === "portable"))
		) {
			for (const id of Object.keys(local.files))
				if (local.files[id] === "")
					local.files[id] = await window.__TAURI__.core.invoke<string>(
						"desktop",
						{ request: { op: "asset", id } },
					);
		}
		let head: string | undefined;
		let available = false;
		let unavailable = false;
		if (cloud && mode !== "account" && (!msg || msg.action === "migrate")) {
			try {
				head = await cloud.head();
				available = !!head;
			} catch (e) {
				if (e instanceof Error && e.message === "session") throw e;
				unavailable = true;
			}
			if (!mode && available && !local) select("account");
		}
		if (cloud && msg?.action === "local") {
			if (sync) check(!(await sync.pending()), "queued");
			select("local");
			return {};
		}
		let remote: Snapshot | undefined;
		if (cloud && mode === "account") {
			// Reads need evidence of freshness. Writes carry the accepted tag
			// into the server's atomic update, even when another device raced us.
			const writing = msg && msg.action !== "export" && msg.op !== "read";
			if (!writing || !cached) head ??= await cloud.head();
			if (head === "") {
				// Missing entity authority must never silently reopen an older device copy.
				check(!sync, "conflict");
				cached = undefined;
				check(!msg, "conflict");
				select("local");
				local = await access(key);
			} else {
				remote =
					cached && (head === undefined || head === cached.tag)
						? cached
						: await cloud.read();
			}
		} else if (cloud && msg?.action === "connect") remote = await cloud.read();
		if (remote && msg?.action === "connect") {
			decode(remote.text);
			select("account");
			cached = remote;
			return {};
		}
		if (
			!msg &&
			remote &&
			projection?.syncTag === remote.tag &&
			projection.preferences === sync?.preferences() &&
			projection.queueIssue === sync?.status()
		)
			return projection;
		if (sync && remote && msg?.action === "preferences")
			return sync.publish(msg.value, msg.previous, msg.tag);
		if (remote && msg) check(displayed === remote.tag, "conflict");
		if (expected !== undefined)
			check(expected === (remote?.tag ?? local?.revision), "conflict");
		const data: Library = remote
			? remote === cached
				? (JSON.parse(remote.text) as Library)
				: decode(remote.text)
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
			check(legacy, "conflict");
			const receipt = sync
				? await sync.enable(data)
				: await legacy.write(text, "new");
			const copy = await cloud.read();
			check(
				copy.tag === receipt.tag &&
					(sync || copy.text === text) &&
					(await access(key))?.revision === data.revision,
				"conflict",
			);
			select("account");
			cached = copy;
			return {};
		}
		if (remote && legacy && !sync && msg?.action === "remove-cloud") {
			check(msg.tag === remote.tag && !review.pending(), "conflict");
			await authorize();
			await legacy.remove(remote.tag);
			select("local");
			return {};
		}
		if (
			sync &&
			remote &&
			(msg?.action === "browser-summary" || msg?.action === "browser-backup")
		) {
			const copy = await access(key);
			if (msg.action === "browser-backup") {
				check(copy && copy.revision === msg.revision, "conflict");
				return backup(copy, "portable");
			}
			return {
				revision: copy?.revision ?? 0,
				count: copy?.state.books.length ?? 0,
				pending: copy ? new Review(new Draft(copy)).pending() : 0,
			};
		}
		if (msg?.action === "privacy") {
			const action = String(msg.choice),
				phrase = String(msg.phrase);
			check(
				msg.generation === s.generation &&
					msg.revision === data.revision &&
					!review.pending() &&
					msg.tag === remote?.tag,
				"conflict",
			);
			if (sync && (remote || action === "delete")) {
				check(remote || !(await sync.head()), "conflict");
				if (remote && action === "delete") {
					const copy = await access(key);
					check(
						(copy?.revision ?? 0) === msg.browserRevision &&
							(!copy || !new Review(new Draft(copy)).pending()),
						"conflict",
					);
				}
				return sync.erase(action, phrase, remote?.tag ?? "empty");
			}
			check(
				!remote &&
					((action === "clear" && phrase === "CLEAR") ||
						(action === "fresh" && phrase === "RESET")),
				"conflict",
			);
			Object.assign(data, { state: initial(), files: {}, meta: {} });
			await access(key, data);
			return { complete: true };
		}
		if (remote)
			check(
				!raw && msg?.action !== "replace" && msg?.action !== "erase",
				"conflict",
			);
		if (!msg) {
			cached = remote;
			displayed = remote?.tag ?? "";
			if (!data.revision) await access(key, data);
			const next = project(data, remote, available, unavailable);
			projection = remote ? next : undefined;
			return next;
		}
		if (raw) {
			preview = undefined;
			const incoming = await restore(raw, data);
			preview = {
				generation: s.generation,
				data: incoming,
				expires: Date.now() + 120000,
				token: crypto.randomUUID(),
			};
			const ids = new Set(s.books.map((b) => b.id));
			return {
				token: preview.token,
				current: ids.size,
				currentImages: Object.keys(data.files).length,
				currentHistory: s.history.length,
				incoming: incoming.state.books.length,
				overlap: incoming.state.books.filter((b) => ids.has(b.id)).length,
				images: Object.keys(incoming.files).length,
				mergePlan:
					fork && !review.pending() ? planImport(data, incoming) : undefined,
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
		} else if (msg.action === "import-desktop") {
			check(
				fork &&
					preview &&
					!review.pending() &&
					msg.generation === s.generation &&
					preview.generation === s.generation &&
					preview.data.revision === data.revision &&
					preview.token === msg.token &&
					msg.confirm === true &&
					Date.now() < preview.expires,
				"conflict",
			);
			const mode = msg.mode;
			check(
				commitImport &&
					["merge", "progress", "copy", "overwrite"].includes(String(mode)),
				"conflict",
			);
			if (mode === "overwrite") {
				check(msg.phrase === "REPLACE", "conflict");
				await commitImport(preview.data, true, key);
			} else {
				applyImport(data, preview.data, msg.ids, mode === "progress");
				validate(s);
				check(size(JSON.stringify(s)) <= 48e6, "limit");
				if (mode === "copy") await fork({ ...data, meta: {} }, data.revision);
				else await commitImport(data, false, key);
			}
			preview = undefined;
			return {};
		} else if (msg.action === "replace") {
			check(
				preview &&
					preview.generation === s.generation &&
					preview.data.revision === data.revision &&
					preview.token === msg.token &&
					msg.confirm === true &&
					Date.now() < preview.expires &&
					(fork || !review.pending()),
				"conflict",
			);
			if (fork) {
				await fork(preview.data);
				preview = undefined;
				return {};
			}
			Object.assign(data, preview.data);
			preview = undefined;
			result = {};
		} else {
			check(msg.action !== "mode");
			const upload =
				msg.action === "cover" && typeof msg.data === "string"
					? await image(msg.data)
					: undefined;
			if (upload) msg = { ...msg, data: upload };
			result = mutate(store, msg, upload);
		}
		validate(data.state);
		const ids = assets(data.state);
		for (const id of Object.keys(data.files))
			if (!ids.has(id)) delete data.files[id];
		// The account transport checks its stricter limits on the exact body.
		if (!remote) {
			const stateSize = size(JSON.stringify(data.state));
			check(stateSize <= 48e6, "limit");
			check(size(JSON.stringify(data.files)) + stateSize < 180e6, "limit");
		}
		if (cloud) check(localStorage.getItem(pref) === mode, "conflict");
		if (remote && sync) {
			if (!canQueue()) throw Error("session");
			if (intake && msg.op === "preview") {
				const payload = structuredClone(msg.data) as {
					books: Record<string, unknown>[];
				};
				for (const b of payload.books)
					if (b?.artwork && typeof b.artwork === "string")
						b.artwork = await image(b.artwork);
				msg = { ...msg, data: payload };
			}
			const out = await sync.write(msg, intake, remote, authorize);
			projection = undefined;
			if (intake) {
				cached = await sync.read();
				displayed = cached.tag;
			}
			return out;
		}
		await authorize();
		if (cloud) check(localStorage.getItem(pref) === mode, "conflict");
		if (remote && legacy) {
			data.revision++;
			const text = JSON.stringify(data);
			const receipt = await legacy.write(text, remote.tag);
			cached = { text, ...receipt };
			displayed = receipt.tag;
			projection = undefined;
		} else await access(key, data);
		return result;
	}
	const run = (
		msg?: Message,
		raw?: File,
		intake = false,
		expected?: string | number,
	) =>
		cloud
			? navigator.locks.request(pref, () => perform(msg, raw, intake, expected))
			: perform(msg, raw, intake, expected);
	return Object.assign(run, { offlineReady });
}
