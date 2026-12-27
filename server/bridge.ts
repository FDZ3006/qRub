import { randomBytes, randomUUID, randomInt } from "node:crypto";
import { transfer, type Intake } from "./intake.ts";
import { z } from "zod";
import {
	blank,
	book,
	key,
	pointer,
	target,
	selectedEvidence,
	duplicates,
} from "../src/domain.ts";
import { readerMatch, entry, cleanLink, type Entry } from "../src/transfer.ts";
import { check, record, sha, type Store, type State } from "./state.ts";
import { raster } from "./covers.ts";

const event = z.strictObject({
	version: z.literal(1),
	id: z.uuid(),
	profile: key,
	items: z
		.array(
			z.strictObject({
				op: z.enum(["new", "link", "position", "anchor", "open", "complete"]),
				id: key,
				rev: z.int().nonnegative(),
				row: z.record(z.string(), z.string()).optional(),
				value: z.string().trim().max(80).optional(),
				anchor: pointer.optional(),
				separate: z.boolean().optional(),
			}),
		)
		.min(1)
		.max(200),
});
function safe(url?: string | null) {
	try {
		return cleanLink(url || "");
	} catch {
		return "";
	}
}
export function catalog(s: State) {
	return s.books.map((b) => {
		const links = b.sources.map((x) => safe(x.url)).filter(Boolean);
		const proof = selectedEvidence(b);
		const active = target(b);
		const series = b.sources.find(
			(x) => x.id === (proof?.source || b.preferred),
		);
		const destination =
			active &&
			(active.kind === "resume" ||
				active.number ||
				active.url === proof?.destination ||
				/\/(chapter|read|episode)[/-]/i.test(new URL(active.url).pathname))
				? active
				: undefined;
		return {
			id: b.id,
			rev: b.revision,
			title: b.title,
			aliases: b.aliases,
			links,
			url: safe(series?.url || active?.url),
			resume: safe(destination?.url),
			ratio: proof?.ratio || "",
			cover: safe(proof?.cover),
			observed: proof?.observed || "",
			latestUrl: safe(proof?.latestUrl),
			position: b.position || "",
			edition: active?.edition || b.scope,
			archived: b.archived,
			via: "web",
			next:
				destination?.number ||
				(destination && proof?.destination === destination.url
					? proof.next
					: "") ||
				"",
			latest:
				(active?.edition === b.latestScope && !b.stale && b.latest) ||
				proof?.latest ||
				"",
			lastRead: proof?.read || "",
			status: proof?.status || b.status,
			anchors: b.anchors || [],
			opened: b.opened?.label || "",
			completed: b.completed?.label || "",
		};
	});
}
export async function apply(
	store: Store,
	raw: unknown,
	authorized = () => true,
) {
	const e = event.parse(raw),
		digest = sha(JSON.stringify(e));
	const seen = (s: State) => {
		check(s.generation === e.profile, "conflict");
		const prev = s.receipts?.[e.id];
		if (prev) check(prev === digest, "conflict");
		return !!prev;
	};
	if (seen(store.read())) return e.id;
	const assets = new Map<string, Buffer>();
	for (const item of e.items) {
		if (item.row) {
			const row = entry(item.row as Entry);
			if (row.artwork)
				assets.set(item.id, await raster(Buffer.from(row.artwork, "base64")));
		}
	}
	check(authorized(), "denied");
	if (e.items.some((i) => i.row)) store.snapshot();
	store.transaction((s) => {
		if (seen(s)) return;
		for (const { op, id, rev, row, value, anchor, separate } of e.items) {
			const old = s.books.find((x) => x.id === id);
			check(
				op === "new"
					? !old && rev === 0
					: old && old.revision === rev && !old.archived,
				"conflict",
			);
			const before = old ? structuredClone(old) : null;
			if (op === "new" || op === "link") {
				check(row);
				const r = entry(row as Entry);
				const b = old || blank(id, r.title);
				const edition = r.edition || (r.url ? new URL(r.url).hostname : "");
				if (!old)
					check(
						separate || !duplicates(s.books, r.title, r.url).length,
						"conflict",
					);
				function add(url: string | undefined, kind: string, number?: string) {
					if (!url) return null;
					check(
						!s.books.some(
							(x) => x.id !== id && x.sources.some((y) => safe(y.url) === url),
						),
						"conflict",
					);
					const existing = b.sources.find((x) => x.url === url);
					if (existing) {
						check(existing.edition === edition, "conflict");
						return existing.id;
					}
					const source = randomUUID();
					b.sources.push({
						id: source,
						name: new URL(url).hostname,
						edition,
						url,
						kind,
						number: number || null,
					});
					return source;
				}
				const source = add(r.url, "primary"),
					resume = add(r.resume, "resume", r.next);
				add(r.latestUrl, "latest", r.latest);
				if (old)
					check(b.sources.length !== (before?.sources.length ?? 0), "conflict");
				if (!old) {
					b.preferred = source || resume;
					b.resume = resume;
					b.scope = b.latestScope = edition;
					b.position = r.position || r.lastRead || null;
					b.certainty = r.position
						? "confirmed"
						: r.lastRead
							? "imported"
							: "unknown";
					b.latest = r.latest || null;
					b.observed = r.observed || new Date().toISOString();
					if (r.status === "Reading") b.status = "Reading";
					s.books.unshift(b);
				}
				b.evidence ??= [];
				if (source || resume)
					b.evidence.push({
						source: source || resume || "",
						edition,
						via: r.via,
						observed: r.observed || new Date().toISOString(),
						read: r.lastRead || null,
						next: r.next || null,
						status: r.status || "",
						cover: r.cover || null,
						destination: r.resume || null,
						latest: r.latest || null,
						latestUrl: r.latestUrl || null,
					});
				const asset = assets.get(id);
				if (asset && !b.cover.locked && !b.cover.asset)
					b.cover = {
						...b.cover,
						asset: store.put(asset),
						state: "manual",
						locked: true,
					};
				else if (!old && r.cover?.startsWith("https://"))
					b.cover = { ...b.cover, state: "restricted", ref: r.cover };
				book.parse(b);
				record(s, b, old ? "source" : "import", before);
			} else {
				check(old);
				if (op === "position" || op === "complete") {
					check(value !== undefined && (op !== "complete" || value));
					old.position = value || null;
					old.certainty = value ? "confirmed" : "unknown";
					if (op === "complete")
						old.completed = { label: value, scope: old.scope };
					record(s, old, op === "complete" ? "completed" : "progress", before);
				} else {
					check(anchor && cleanLink(anchor.url) === anchor.url);
					let src = old.sources.find(
						(x) =>
							x.url.split("#")[0] === anchor.url.split("#")[0] &&
							x.number === anchor.chapter,
					);
					if (!src && op === "open") {
						const matched =
							/^http:\/\/localhost:4285(\/demo\/series\/\d{1,2})\/chapter\/(\d{1,3}(?:\.5)?)$/.exec(
								anchor.url,
							);
						const series =
							matched &&
							old.sources.find(
								(x) => x.url === "http://localhost:4285" + matched[1],
							);
						check(
							series &&
								matched[2] === anchor.chapter &&
								!old.sources.some((x) => x.url === anchor.url),
							"conflict",
						);
						src = {
							...series,
							id: randomUUID(),
							kind: "page",
							url: anchor.url,
							number: anchor.chapter,
						};
						old.sources.push(src);
					}
					check(src, "conflict");
					if (op === "open") {
						old.opened = { scope: src.edition, label: anchor.chapter };
						old.last = src.id;
						record(s, old, "opened", before);
					} else {
						old.anchors = [
							...(old.anchors || []).filter((a) => a.url !== anchor.url),
							{ ...anchor, edition: src.edition },
						].slice(-300);
						old.activity = Date.now();
						old.revision++;
					}
				}
				book.parse(old);
			}
		}
		s.receipts ??= {};
		s.receipts[e.id] = digest;
	});
	return e.id;
}
function readingOwner(s: State, url: string) {
	return readerMatch(
		s.books.map((b) => ({
			id: b.id,
			archived: b.archived,
			links: b.sources.map((x) => x.url),
		})),
		url,
	);
}
export function bridge(store: Store, intake?: Intake) {
	let code = "",
		expires = 0,
		attempts = 0,
		profile = "";
	const clients = new Map<
		string,
		{
			reading?: { id: string; url: string; percent: number; at: number };
			confirmed: boolean;
			origin: string;
			profile: string;
			until: number;
			client: string;
		}
	>();
	return {
		reading(s: State) {
			const point = [...clients.values()]
				.filter(
					(c) =>
						c.profile === s.generation &&
						c.confirmed &&
						c.until > Date.now() &&
						c.reading,
				)
				.flatMap((c) => (c.reading ? [c.reading] : []))
				.sort((a, b) => b.at - a.at)[0];
			if (!point) return;
			const match = readingOwner(s, point.url);
			if (match?.book.id === point.id)
				return { ...point, chapter: match.chapter };
		},
		manage(revoke: boolean) {
			if (revoke || !intake) clients.clear();
			for (const [k, v] of clients)
				if (!v.confirmed || v.until < Date.now()) clients.delete(k);
			attempts = 0;
			profile = store.read().generation;
			code = revoke ? "" : String(randomInt(1e7, 1e8));
			expires = Date.now() + 120000;
			return { code, expires };
		},
		async handle(origin: string, auth: string | undefined, raw: unknown) {
			const generation = store.read().generation;
			if (!auth) {
				const m = z
					.strictObject({ code: z.string().regex(/^\d{8}$/), client: z.uuid() })
					.parse(raw);
				check(
					code &&
						++attempts <= 5 &&
						Date.now() < expires &&
						code === m.code &&
						profile === generation,
					"denied",
				);
				code = "";
				const token = randomBytes(32).toString("hex");
				clients.set(sha(token), {
					origin,
					profile,
					confirmed: !intake,
					until: intake ? expires : Date.now() + 86400000,
					client: m.client,
				});
				if (intake)
					return {
						profile,
						token,
						count: store.read().books.length,
						name: "Personal",
					};
				return { profile, token, books: catalog(store.read()), name: "Demo" };
			}
			const m = z
				.strictObject({
					profile: key,
					client: z.uuid(),
					event: event.optional(),
					confirm: z.literal(true).optional(),
					transfer: transfer.optional(),
					reading: z
						.strictObject({
							id: key,
							url: z.string().max(512),
							percent: z.number().min(0).max(100),
						})
						.nullable()
						.optional(),
				})
				.parse(raw);
			const c = clients.get(sha(auth));
			check(
				c &&
					c.client === m.client &&
					c.origin === origin &&
					c.profile === generation &&
					m.profile === generation &&
					Date.now() < c.until,
				"denied",
			);
			if (intake) {
				if (m.reading !== undefined) {
					check(c.confirmed && !m.event && !m.transfer && !m.confirm, "denied");
					if (m.reading) {
						const match = readingOwner(store.read(), m.reading.url);
						check(
							match &&
								match.book.id === m.reading.id &&
								match.url === m.reading.url,
							"conflict",
						);
						c.reading = { ...m.reading, at: Date.now() };
					} else delete c.reading;
					return { ok: true };
				}
				if (m.confirm) {
					check(!c.confirmed && !m.event, "denied");
				}
				check(
					(c.confirmed || m.confirm) &&
						!m.event?.items.some(
							(i) =>
								!["position", "complete"].includes(i.op) || i.row || i.anchor,
						),
					"denied",
				);
				if (m.transfer) {
					check(!m.event);
					await intake.preview(
						m.transfer.data,
						generation,
						() => clients.get(sha(auth)) === c && c.until > Date.now(),
					);
				}
				check(
					clients.get(sha(auth)) === c &&
						c.until > Date.now() &&
						store.read().generation === generation,
					"denied",
				);
				if (m.confirm) {
					c.confirmed = true;
					c.until = Date.now() + 86400000;
				}
			}
			const ack = m.event
				? await apply(
						store,
						m.event,
						() => clients.get(sha(auth)) === c && c.until > Date.now(),
					)
				: null;
			return { ack, pending: intake?.pending(), books: catalog(store.read()) };
		},
	};
}
