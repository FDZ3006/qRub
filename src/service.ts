import { z } from "zod";
import { assets } from "./portable.ts";
import { key, blank, book, duplicates, imageUrl, validURL } from "./domain.ts";
import { record, check, type State, type event } from "./state.ts";
import { changeMode, enqueue } from "./coverState.ts";
export function view(s: State) {
	return {
		mode: s.mode,
		generation: s.generation,
		books: s.books.map(({ legacy, ...b }) => ({
			...b,
			info: legacy
				? {
						shelf: legacy.shelf,
						original: legacy.master.O,
						unit: legacy.master.K,
						reason: legacy.log.G,
						answer: legacy.answer.D,
						comment: [legacy.answer.E, legacy.master.L, legacy.log.H]
							.filter(Boolean)
							.join(" · "),
						archive: legacy.archive.length,
					}
				: undefined,
		})),
		history: s.history.map((h) => ({
			id: h.id,
			book: h.book,
			time: h.time,
			kind: h.kind,
			undone: h.undone,
			from: h.before?.position,
			to: h.after.position,
		})),
	};
}
const fields = [
	"title",
	"notes",
	"aliases",
	"preferred",
	"resume",
	"sources",
	"publication",
	"status",
	"position",
	"scope",
	"certainty",
	"latest",
	"latestScope",
	"stale",
	"favorite",
	"archived",
	"observed",
] as const;
const equal = (x: unknown, y: unknown) =>
	JSON.stringify(x) === JSON.stringify(y);
export function mutate<T>(
	store: {
		transaction(fn: (s: State) => void): void;
		put(value: T): string;
		release?(id: string): void;
	},
	msg: Record<string, unknown>,
	upload?: T,
) {
	let selected = "",
		undo = "";
	store.transaction((s) => {
		check(s.generation === msg.generation, "conflict");
		if (msg.action === "delete-series") {
			check(msg.confirm === true);
			const rows = z
				.array(
					z.strictObject({ id: key, revision: z.number().int().nonnegative() }),
				)
				.min(1)
				.max(5000)
				.parse(msg.rows);
			const target = new Map(rows.map((r) => [r.id, r.revision]));
			const found = s.books.filter((b) => target.has(b.id));
			check(
				target.size === rows.length &&
					found.length === rows.length &&
					found.every((b) => target.get(b.id) === b.revision),
				"conflict",
			);
			const before = assets(s);
			s.books = s.books.filter((b) => !target.has(b.id));
			s.history = s.history.filter((h) => !target.has(h.book));
			const retained = assets(s);
			for (const id of before) if (!retained.has(id)) store.release?.(id);
			return;
		}
		if (msg.action === "mode") {
			changeMode(s, z.enum(["on", "off", "paused"]).parse(msg.value));
			return;
		}
		if (msg.action === "add" || msg.action === "bulk") {
			const rows =
				msg.action === "add"
					? [msg]
					: z
							.array(z.object({ title: z.string(), url: z.string() }))
							.min(1)
							.max(200)
							.parse(msg.rows);
			for (const row of rows) {
				const title = z.string().trim().max(512).parse(row.title),
					url = z.string().trim().parse(row.url);
				check((title || url) && (!url || validURL(url)));
				check(
					(msg.action === "add" && msg.force === true) ||
						!duplicates(s.books, title, url).length,
					"duplicate",
				);
				const b = blank(
					crypto.randomUUID(),
					title ||
						"[" +
							new URL(url).hostname +
							"] " +
							new URL(url).pathname.slice(0, 120),
				);
				if (url) {
					const name = new URL(url).hostname;
					b.sources.push({
						name,
						url,
						id: "main",
						kind: "page",
						edition: name,
						number: null,
					});
					b.preferred = "main";
					b.scope = name;
					b.latestScope = name;
				}
				enqueue(b, s.mode);
				book.parse(b);
				s.books.unshift(b);
				record(s, b, "add");
				selected = b.id;
			}
			return;
		}
		const b = s.books.find((b) => b.id === msg.id);
		check(b && b.revision === msg.revision, "conflict");
		const before = structuredClone(b);
		let kind: z.infer<typeof event>["kind"] = "edit";
		if (msg.action === "undo") {
			const h = s.history.find((h) => h.id === msg.event && h.book === b.id);
			check(
				h?.before && !h.undone && !["undo", "cover"].includes(h.kind),
				"conflict",
			);
			for (const k of [
				...fields,
				"observations",
				"activity",
				"last",
				"completed",
				"opened",
			] as const) {
				if (equal(h.before[k], h.after[k])) continue;
				if (k === "activity" && b.activity !== h.after.activity) continue;
				check(equal(b[k], h.after[k]), "conflict");
				Object.assign(b, { [k]: h.before[k] });
			}
			h.undone = true;
			kind = "undo";
		} else if (msg.action === "opened") {
			const src = b.sources.find((v) => v.id === msg.source);
			check(src);
			b.last = src.id;
			b.opened = {
				scope: src.edition,
				label: src.kind === "primary" ? null : src.number,
			};
			kind = "opened";
		} else if (msg.action === "cover") {
			kind = "cover";
			check(!msg.batch || !b.cover.locked, "conflict");
			const base = { tries: 0, next: 0, locked: false };
			if (upload)
				b.cover = {
					...base,
					locked: true,
					...(msg.offlineReference
						? { ref: imageUrl.parse(msg.offlineReference) }
						: {}),
					asset: store.put(upload),
					state: "manual",
				};
			else if (msg.op === "ref") {
				const ref = imageUrl.parse(msg.value);
				const m = ref.match(
					/^https:\/\/covers\.openlibrary\.org\/b\/id\/(\d{1,9})-[SML]\.jpg(?:\?default=false)?$/,
				);
				b.cover = m
					? {
							...base,
							ref,
							locked: true,
							state: "matched",
							choice: {
								title: b.title,
								author: "",
								image: Number(m[1]),
								work: "OL0W",
							},
						}
					: { ...base, locked: true, state: "restricted", ref };
			} else if (msg.op === "choose") {
				const choice = b.cover.options?.find((c) => c.image === msg.value);
				check(choice);
				b.cover = { ...base, choice, locked: true, state: "matched" };
			} else if (msg.op === "lock") b.cover.locked = !b.cover.locked;
			else if (msg.op === "skip") b.cover = { ...base, state: "skipped" };
			else if (msg.op === "reset") {
				b.cover = { ...base, state: "missing" };
				enqueue(b, s.mode);
			} else check(false);
		} else {
			check(msg.action === "edit");
			const patch = z
				.partialRecord(z.enum(fields), z.unknown())
				.parse(msg.patch);
			Object.assign(b, patch);
			if ("sources" in patch) {
				if (
					!b.sources.some(
						(v) =>
							v.id === b.last &&
							before.sources.some((o) => o.id === v.id && o.url === v.url),
					)
				)
					b.last = null;
				for (const src of b.sources)
					if (
						before.sources.some((o) => o.id === src.id && o.url !== src.url)
					) {
						src.number = null;
						src.kind = "page";
					}
			}
			if ("position" in patch || "certainty" in patch || "scope" in patch) {
				kind = "progress";
				if (!b.position) b.certainty = "unknown";
				if (msg.complete) {
					check(b.position && b.certainty === "confirmed");
					b.completed = { label: b.position, scope: b.scope };
					kind = "completed";
				}
			}
			if ("latest" in patch || "latestScope" in patch) {
				b.observed = new Date().toISOString().slice(0, 10);
				b.observations.push({
					label: b.latest,
					scope: b.latestScope,
					date: b.observed,
					link: null,
				});
				if (kind === "edit") kind = "latest";
			}
			if ("favorite" in patch) kind = "favorite";
			if ("archived" in patch) kind = b.archived ? "archive" : "restore";
			if (("sources" in patch || "preferred" in patch) && kind === "edit")
				kind = "source";
		}
		if (b.title !== before.title && !b.cover.locked && !b.cover.asset)
			b.cover = blank("x", "x").cover;
		if (b.cover.state === "loading") b.cover.state = "queued";
		enqueue(b, s.mode);
		const valid = book.parse(b);
		Object.assign(b, valid);
		record(s, b, kind, before);
		if (!["undo", "cover"].includes(kind)) undo = s.history[0].id;
	});
	return { selected, undo };
}
