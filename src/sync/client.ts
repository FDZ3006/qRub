import { check } from "../state.ts";
import { pendingChange, type PendingChange } from "../indexedLibrary.ts";
import { decode, type Library } from "../browserLibrary.ts";
import { prepareSnapshot } from "../snapshot.ts";
import { assemble, tagOf, type Head, type Page } from "./pages.ts";
import { json, bytes, type Row } from "./codec.ts";
import type { Snapshot } from "../cloud.ts";
import { Draft, Review } from "./draft.ts";

type Message = Record<string, unknown>;
export function entities(owner: string, lock?: () => void) {
	let snapshot: Snapshot | undefined;
	let cursor: Head | undefined;
	let status = "";
	let preferences: string | undefined;
	async function request<T>(
		body?: Message,
		params?: URLSearchParams,
	): Promise<T> {
		const r = await fetch(`/entities${params ? `?${params}` : ""}`, {
			method: body ? "POST" : "GET",
			headers: { "x-qrub-profile": owner, "content-type": "application/json" },
			body: body ? json(body) : undefined,
			cache: "no-store",
			redirect: "error",
			signal: AbortSignal.timeout(20000),
		});
		if (r.status === 403 || r.status === 401) {
			lock?.();
			throw Error("session");
		}
		if (!r.ok)
			throw Error(
				(
					{
						400: "invalid",
						409: "conflict",
						413: "limit",
						429: "rate",
					} as Record<number, string>
				)[r.status] ?? "service",
			);
		return r.json();
	}
	async function head(full = false) {
		const result = await request<
			Head & { empty?: boolean; preferences?: string }
		>(undefined, full ? new URLSearchParams({ full: "1" }) : undefined);
		preferences = result.preferences;
		return result.empty ? undefined : result;
	}
	async function read(h?: Head): Promise<Snapshot> {
		h ??= await head(true);
		check(h, "conflict");
		if (snapshot?.tag === tagOf(h)) return snapshot;
		const base =
			snapshot &&
			cursor &&
			h.epoch === cursor.epoch &&
			cursor.seq >= h.floor &&
			cursor.seq < h.seq
				? decode(snapshot.text)
				: undefined;
		const page: Page = { works: [], events: [], media: [] };
		const since = base ? (cursor?.seq ?? 0) : 0;
		for (const table of ["works", "events", "media"] as const) {
			if (table === "media" && base) continue;
			let key = "",
				n = "-1";
			for (;;) {
				const rows = await request<Row[]>(
					undefined,
					new URLSearchParams({
						table,
						tag: tagOf(h),
						since: String(since),
						key,
						n,
					}),
				);
				page[table].push(...rows);
				if (rows.length < { works: 64, events: 128, media: 4 }[table]) break;
				const last = rows.at(-1);
				key = String(last?.id ?? last?.hash);
				n = String(last?.part ?? last?.seq);
			}
		}
		const data = assemble(h, page, base);
		cursor = h;
		snapshot = { tag: tagOf(h), text: json(data), percent: h.percent };
		return snapshot;
	}
	async function deliver(op: PendingChange) {
		try {
			return await submit(op);
		} catch (e) {
			if (e instanceof Error && e.message === "conflict")
				await pendingChange(
					owner,
					{ ...op, blocked: true },
					false,
					op.operation,
				);
			throw e;
		}
	}
	async function submit(op: PendingChange) {
		const receipt = await request<{
			epoch: string;
			operation: string;
			seq: number;
			result?: object;
		}>(op);
		check(
			receipt.epoch === op.epoch &&
				receipt.operation === op.operation &&
				Number.isSafeInteger(receipt.seq) &&
				receipt.seq > 0,
			"service",
		);
		await pendingChange(owner, null);
		status = "";
		return receipt.result ?? {};
	}
	async function flush() {
		const op = await pendingChange(owner);
		status = "";
		if (!op) return;
		try {
			const h = await head();
			check(h?.epoch === op.epoch, "retired");
			if (op.blocked) {
				status = "conflict";
				return;
			}
			await deliver(op);
			return true;
		} catch (e) {
			if (e instanceof Error && e.message === "session") throw e;
			status = e instanceof Error ? e.message : "offline";
		}
	}
	return {
		status: () => status,
		preferences: () => preferences,
		async publish(value: unknown, previous: unknown, tag: unknown) {
			check(
				cursor && tag === tagOf(cursor) && preferences === previous,
				"conflict",
			);
			return request<object>({
				action: "preferences",
				value,
				previous,
				epoch: cursor.epoch,
			});
		},
		read,
		flush,
		head: async () => {
			const h = await head();
			return h ? tagOf(h) : "";
		},
		async enable(source: Library) {
			const body = { action: "enable", source };
			check(bytes(json(body)) <= 1800000, "limit");
			await prepareSnapshot(json(source));
			const res = await request<Head>(body);
			const copy = await read();
			// Property order can change when columns are reassembled.
			const stable = (text: string) =>
				JSON.stringify(JSON.parse(text), (_, x) =>
					x && typeof x === "object" && !Array.isArray(x)
						? Object.fromEntries(
								Object.entries(x).sort(([a], [b]) => a.localeCompare(b)),
							)
						: x,
				);
			check(
				copy.tag === tagOf(res) && stable(copy.text) === stable(json(source)),
				"conflict",
			);
			return copy;
		},
		async write(
			message: Message,
			intake: boolean,
			source: Snapshot,
			authorize: () => Promise<void>,
		) {
			check(cursor && tagOf(cursor) === source.tag, "conflict");
			check(!(await pendingChange(owner)), "queueFull");
			const { generation, ...fields } = message;
			const fast =
				!intake && (message.action === "edit" || message.action === "opened");
			const op: PendingChange = {
				protocol: 1,
				operation: crypto.randomUUID(),
				epoch: cursor.epoch,
				...(fast
					? fields
					: { action: "change", seq: cursor.seq, message, intake }),
			};
			check(bytes(json(op)) <= 1800000, "limit");
			await pendingChange(owner, op);
			let result: object;
			try {
				await authorize();
				result = await deliver(op);
			} catch (e) {
				if (e instanceof Error && e.message === "session") throw e;
				status = e instanceof Error ? e.message : "offline";
				throw Error("queued");
			}
			if (intake)
				return new Review(new Draft(decode((await read()).text))).review();
			return result;
		},
		async resolve(operation: unknown, revision: unknown) {
			const op = await pendingChange(owner);
			const h = await head(true);
			check(
				op &&
					op.blocked &&
					op.operation === operation &&
					h &&
					op.epoch === h.epoch &&
					op.action === "edit" &&
					!op.complete,
				"conflict",
			);
			const patch = op.patch as Message;
			const current = decode((await read(h)).text).state.books.find(
				(b) => b.id === op.id,
			);
			check(
				current &&
					current.revision === revision &&
					!current.archived &&
					patch.scope === current.scope &&
					patch.certainty === "confirmed" &&
					typeof patch.position === "string" &&
					Object.keys(patch).every((k) =>
						["scope", "certainty", "position"].includes(k),
					),
				"conflict",
			);
			const { blocked, ...raw } = op;
			const next = { ...raw, revision, operation: crypto.randomUUID() };
			await pendingChange(owner, next, false, op.operation);
			return deliver(next);
		},
		async pending(discard?: string) {
			const op = await pendingChange(owner);
			if (discard) {
				check(op?.operation === discard, "conflict");
				await pendingChange(owner, null);
				status = "";
			}
			return op;
		},
		async erase(action: string, phrase: string, tag: string) {
			check(!(await pendingChange(owner)), "queued");
			const result = await request<{ complete: boolean }>({
				action,
				phrase,
				tag,
			});
			if (action === "delete") await pendingChange(owner, null, true);
			return result;
		},
	};
}
