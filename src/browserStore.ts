import { account, type Snapshot } from "./cloud.ts";
import {
	backup,
	decode,
	image,
	loadMedia,
	putImage,
	restore,
	size,
	type Library,
} from "./browserLibrary.ts";
import { access } from "./indexedLibrary.ts";
export { media } from "./browserLibrary.ts";
import { assets } from "./portable.ts";
import { check, initial, validate, type State } from "./state.ts";
import { mutate, view } from "./service.ts";
import { IntakeReview } from "./review.ts";
import { blank } from "./domain.ts";

type Message = Record<string, unknown>;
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
		return putImage(this.data, data);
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
		if (!msg && remote && projection?.syncTag === remote.tag) return projection;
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
			const { tag } = await cloud.write(text, "new");
			const copy = await cloud.read();
			check(
				copy.tag === tag &&
					copy.text === text &&
					(await access(key))?.revision === data.revision,
				"conflict",
			);
			select("account");
			cached = copy;
			return {};
		}
		if (remote && cloud && msg?.action === "remove-cloud") {
			check(msg.tag === remote.tag && !review.pending(), "conflict");
			await authorize();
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
		const ids = assets(data.state);
		for (const id of Object.keys(data.files))
			if (!ids.has(id)) delete data.files[id];
		// The account transport checks its stricter limits on the exact body.
		if (!remote) {
			const stateSize = size(JSON.stringify(data.state));
			check(stateSize <= 48e6, "limit");
			check(size(JSON.stringify(data.files)) + stateSize < 180e6, "limit");
		}
		await authorize();
		if (cloud) check(localStorage.getItem(pref) === mode, "conflict");
		if (remote && cloud) {
			data.revision++;
			const text = JSON.stringify(data);
			const receipt = await cloud.write(text, remote.tag);
			cached = { text, ...receipt };
			displayed = receipt.tag;
			projection = undefined;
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
