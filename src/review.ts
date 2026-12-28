import { sha } from "./digest.ts";
import { z } from "zod";
import { blank, book, key, normalize, pointer, type Book } from "./domain.ts";
import { cleanLink, entry, sourceRatio, type Entry } from "./transfer.ts";
import { check, record, validate, type State } from "./state.ts";

const envelope = z.strictObject({
	format: z.literal("qrub-1"),
	profile: z.literal("local"),
	books: z.array(z.unknown()).min(1).max(5000),
	inbox: z.array(z.unknown()).max(1000),
	queue: z.array(z.unknown()).max(5000),
});
const extra = z.object({
	id: key,
	manual: z.boolean().optional(),
	ratio: z
		.string()
		.max(60)
		.regex(/^$|^\d+(?:\.\d+)?\s*\/\s*\d+(?:\.\d+)?$/)
		.default(""),
	opened: z.string().max(80).default(""),
	completed: z.string().max(80).default(""),
	links: z.array(z.string()).max(200),
	linked: z
		.array(
			z.object({
				url: z.string(),
				latest: z
					.string()
					.regex(/^\d{1,6}(?:\.\d{1,4})?$/)
					.optional(),
				latestUrl: z.string().optional(),
				edition: z.string().trim().min(1).max(80).optional(),
				observed: z.string().max(80).optional(),
			}),
		)
		.max(100)
		.optional(),
	anchors: z.array(pointer).max(300),
});
export const transfer = z.strictObject({
	version: z.literal(1),
	data: envelope,
});
const hash = (x: unknown) => sha(JSON.stringify(x));
const address = (v: string) => new URL(v).href.split("#")[0].replace(/\/$/, "");
const chapter = /\/(?:chapter|chapters|episode|read)(?:[-/]|$)/i;
function external(v: string) {
	const link = cleanLink(v);
	check(
		link &&
			!/^(localhost\.?|.*\.localhost|127\..*|0\.0\.0\.0|\[.*\])$/i.test(
				new URL(link).hostname,
			),
	);
	return link;
}
async function decode(raw: unknown, image: (s: string) => Promise<string>) {
	const meta = extra.parse(raw);
	const fields = raw as Record<string, string>;
	const row = entry(
		Object.fromEntries(
			[
				"title",
				"url",
				"via",
				"resume",
				"next",
				"latest",
				"latestUrl",
				"lastRead",
				"status",
				"cover",
				"artwork",
				"edition",
				"position",
				"observed",
			]
				.filter((k) => fields[k] !== undefined)
				.map((k) => [k, fields[k]]),
		) as Entry,
	);
	const links = [
		...new Set(
			[row.url, row.resume, row.latestUrl, ...meta.links]
				.filter((x): x is string => !!x)
				.map(external),
		),
	];
	check(links.length <= 200 && (!row.next || row.resume));
	if (row.cover) external(row.cover);
	const seen = new Set([row.url, row.resume, row.latestUrl]);
	for (const x of meta.linked || []) {
		check(
			!seen.has(x.url) &&
				links.includes(external(x.url)) &&
				external(x.url) === x.url,
		);
		seen.add(x.url);
		if (x.latestUrl) {
			check(
				!seen.has(x.latestUrl) &&
					links.includes(x.latestUrl) &&
					external(x.latestUrl) === x.latestUrl &&
					new URL(x.url).origin === new URL(x.latestUrl).origin,
			);
			seen.add(x.latestUrl);
		}
	}
	const edition = row.edition || (row.url ? new URL(row.url).hostname : "");
	for (const a of meta.anchors)
		check(
			external(a.url) === a.url &&
				links.some((x) => address(x) === address(a.url)),
		);
	const asset = row.artwork ? await image(row.artwork) : "";
	delete row.artwork;
	const { id, ...info } = meta;
	const { observed, ...facts } = row;
	const signature = hash([facts, { ...info, links }, sha(asset)]);
	return { ...row, ...meta, id, edition, links, signature, asset };
}
type Row = Awaited<ReturnType<typeof decode>>;
type Draft = {
	id: string;
	rows: (Row | null)[];
	inbox: number;
	queue: number;
	digest: string;
};
type Summary = {
	i: number;
	title: string;
	kind: "invalid" | "new" | "same" | "review" | "update";
	owner?: string;
	choices?: string[];
	url?: string;
	edition?: string;
	ratio?: string;
	destination?: string;
	latestUrl?: string;
	next?: string;
	latest?: string;
	cover?: boolean;
	asset?: boolean;
	eligible?: string;
	position?: string;
	added?: number;
	locked?: boolean;
	blocked?: boolean;
};
const action = z.strictObject({
	op: z.enum(["preview", "read", "apply", "undo", "drop"]),
	data: z.unknown().optional(),
	generation: key,
	token: z.string().optional(),
	ratios: z.boolean().optional(),
	decisions: z.record(z.string().regex(/^\d+$/), key).optional(),
});
function indicator(r: Row) {
	const [read, total] = r.ratio.split(/\s*\/\s*/);
	if (
		!r.ratio ||
		!r.url ||
		r.manual ||
		r.position ||
		r.lastRead ||
		!["page", "html", "paste"].includes(r.via) ||
		!/^https:\/\/(?:www\.)?(?:asurascans\.com\/comics|mangafire\.to\/(?:title|manga))\/[^/?#]+\/?$/.test(
			r.url,
		) ||
		r.edition !== new URL(r.url).hostname ||
		!Number.isFinite(+total) ||
		+total === 0 ||
		+read > +total ||
		(+read === 0 && new URL(r.url).hostname.endsWith("mangafire.to")) ||
		!(r.latest === total || (r.status === "Up to Date" && read === total))
	)
		return;
	return read;
}
function sourceEdition(r: Row, url: string) {
	const linked = r.linked?.find((x) => x.url === url || x.latestUrl === url);
	return linked ? linked.edition || new URL(linked.url).hostname : r.edition;
}
// Punctuation variants suggest a match but still require an explicit link.
const titleKey = (s: string) =>
	normalize(s)
		.replace(/['’‘]/g, "")
		.replace(/[^\p{L}\p{N}]+/gu, " ")
		.replace(/^the\s+/, "")
		.trim() || normalize(s);
function plan(s: State, d: Draft): Summary[] {
	const owners = new Map<string, Set<Book>>(),
		titles = new Map<string, Book[]>(),
		known = new Set<string>();
	for (const b of s.books) {
		for (const x of b.sources) {
			const k = address(x.url);
			if (!owners.has(k)) owners.set(k, new Set());
			owners.get(k)?.add(b);
		}
		for (const t of [b.title, ...b.aliases]) {
			const k = titleKey(t);
			titles.set(k, [...(titles.get(k) || []), b]);
		}
		for (const fingerprint of b.unlinkedImports || []) known.add(fingerprint);
		for (const p of b.evidence || []) if (p.signature) known.add(p.signature);
	}
	const taken = new Set<string>(),
		used = new Set<string>(),
		names = new Set<string>();
	return d.rows.map((r, i): Summary => {
		if (!r) return { i, title: "#" + (i + 1), kind: "invalid" };
		const base = {
			i,
			title: r.title,
			url: r.url,
			edition: r.edition,
			ratio: sourceRatio(r),
			destination: r.resume,
			latestUrl: r.latestUrl,
			next: r.next,
			latest: r.latest,
			position: r.manual ? r.position : r.position || r.lastRead,
			cover: !!r.cover,
			asset: !!r.asset,
		};
		if (known.has(r.signature)) return { ...base, kind: "same" };
		known.add(r.signature);
		const ids = new Set(
			r.links.flatMap((l) => [...(owners.get(address(l)) || [])]),
		);
		const b = [...ids][0],
			title = titleKey(r.title);
		const existing = b?.sources.find(
			(x) => r.url && address(x.url) === address(r.url),
		);
		const suggestions = titles.get(title) || [];
		const added = r.links.filter(
			(l) => !b?.sources.some((x) => x.url === l),
		).length;
		const blocked =
			(r.via.startsWith("web:updates") &&
				(!b || b.id !== r.id || !existing || existing.edition !== r.edition)) ||
			ids.size > 1 ||
			!!b?.archived ||
			!!(b && used.has(b.id)) ||
			r.links.some((l) => taken.has(address(l))) ||
			!!b?.sources.some(
				(x) => r.links.includes(x.url) && x.edition !== sourceEdition(r, x.url),
			) ||
			(b?.sources.length || 0) + added > 200 ||
			(b?.evidence?.length || 0) + (r.linked?.length || 0) >= 200;
		const uncertain =
			!r.url ||
			chapter.test(new URL(r.url).pathname) ||
			!!(
				b &&
				(!existing ||
					existing.edition !== r.edition ||
					existing.kind === "resume" ||
					existing.kind === "latest")
			) ||
			r.links.some(
				(l) =>
					![r.url, r.resume, r.latestUrl].includes(l) &&
					!r.linked?.some((x) => x.url === l || x.latestUrl === l),
			) ||
			[r.resume, r.latestUrl].some((v, i) => {
				if (!v) return false;
				const label = new URL(v).pathname.match(
						/\/chapter\/(\d+(?:\.\d+)?)\/?$/,
					)?.[1],
					given = i ? r.latest : r.next;
				return !!(label && given && label !== given);
			}) ||
			(!b && (suggestions.length > 0 || names.has(title))) ||
			[r.resume, r.latestUrl].some(
				(v) =>
					v &&
					r.url &&
					(new URL(v).origin !== new URL(r.url).origin ||
						(new URL(r.url).pathname.startsWith("/comics/") &&
							!address(v).startsWith(address(r.url) + "/"))),
			);
		if (b) used.add(b.id);
		for (const l of r.links) taken.add(address(l));
		names.add(title);
		return {
			...base,
			added,
			locked: b?.cover.locked || !!b?.cover.asset,
			owner: b?.id,
			blocked,
			choices: blocked
				? []
				: b
					? [b.id]
					: [
							...new Set(
								suggestions.filter((x) => !x.archived).map((x) => x.id),
							),
						],
			kind: blocked || uncertain ? "review" : b ? "update" : "new",
			eligible: !b && !uncertain && !blocked ? indicator(r) : undefined,
		};
	});
}
function insert(
	saveImage: (s: string) => string,
	s: State,
	r: Row,
	id: string | undefined,
	ratio?: string,
) {
	const old = id ? s.books.find((x) => x.id === id) : undefined;
	check(!id || (old && !old.archived), "conflict");
	const b = old || blank(crypto.randomUUID(), r.title),
		before = old ? structuredClone(old) : null;
	for (const url of r.links) {
		check(
			!s.books.some(
				(x) =>
					x !== b && x.sources.some((y) => address(y.url) === address(url)),
			),
			"conflict",
		);
		const existing = b.sources.find((x) => x.url === url);
		if (existing) {
			check(existing.edition === sourceEdition(r, url), "conflict");
			continue;
		}
		const linkedLatest = r.linked?.find((x) => x.latestUrl === url);
		const kind = linkedLatest
			? "latest"
			: url === r.url
				? "primary"
				: url === r.resume
					? "resume"
					: url === r.latestUrl
						? "latest"
						: "page";
		b.sources.push({
			id: crypto.randomUUID(),
			url,
			edition: sourceEdition(r, url),
			name: new URL(url).hostname,
			kind,
			number:
				kind === "resume"
					? r.next || null
					: kind === "latest"
						? linkedLatest?.latest || r.latest || null
						: null,
		});
	}
	const source =
		b.sources.find((x) => x.url === r.url)?.id ||
		b.sources.find((x) => r.links.includes(x.url))?.id;
	const resume = b.sources.find((x) => x.url === r.resume)?.id;
	if (!old) {
		b.preferred = source || null;
		b.resume = resume || null;
		b.scope = b.latestScope = r.edition;
		b.position = r.manual
			? r.position || null
			: r.position || r.lastRead || ratio || null;
		b.certainty = !b.position ? "unknown" : r.manual ? "confirmed" : "imported";
		b.latest = r.via.startsWith("updates:") ? null : r.latest || null;
		b.observed = r.observed || "";
		if (["Reading", "Up to Date"].includes(r.status || ""))
			b.status = "Reading";
		if (r.opened) b.opened = { label: r.opened, scope: r.edition };
		if (r.completed) b.completed = { label: r.completed, scope: r.edition };
		if (r.anchors.length)
			b.anchors = r.anchors.map((a) => ({ ...a, edition: r.edition }));
		s.books.push(b);
	}
	// An explicitly reviewed source report can advance the same edition.
	// A different translation stays in the evidence list and never changes progress.
	if (
		old &&
		["updates", "web:updates"].includes(r.via) &&
		source &&
		source === b.preferred &&
		b.latestScope === r.edition &&
		!b.stale &&
		r.latest &&
		/^\d{1,6}(?:\.\d{1,4})?$/.test(r.latest) &&
		(!b.latest || Number(r.latest) > Number(b.latest))
	) {
		b.latest = r.latest;
		b.observed = r.observed || "";
	}
	b.evidence ??= [];
	if (source)
		b.evidence.unshift({
			source,
			originId: r.id,
			seriesUrl: r.url || undefined,
			signature: r.signature,
			edition: r.edition,
			via: r.via,
			observed: r.observed || "",
			read: r.lastRead || null,
			next: r.next || null,
			status: r.status || "",
			cover: r.cover || null,
			destination: r.resume || null,
			latest: r.latest || null,
			latestUrl: r.latestUrl || null,
			ratio: sourceRatio(r),
			manual: r.manual,
			position: r.position || null,
			opened: r.opened || null,
			completed: r.completed || null,
		});
	for (const x of r.linked || []) {
		const linked = b.sources.find((item) => item.url === x.url);
		check(linked);
		if (
			!linked ||
			!x.latest ||
			b.evidence.some(
				(e) =>
					e.source === linked.id &&
					e.latest === x.latest &&
					e.latestUrl === (x.latestUrl || null),
			)
		)
			continue;
		b.evidence.push({
			source: linked.id,
			seriesUrl: x.url,
			edition: linked.edition,
			via: "page",
			observed: x.observed || "",
			latest: x.latest,
			latestUrl: x.latestUrl || null,
			read: null,
			next: null,
			status: "",
			cover: null,
			destination: null,
		});
	}
	if (!source) {
		b.unlinkedImports ??= [];
		b.unlinkedImports.push(r.signature);
	}
	if (!b.cover.locked && !b.cover.asset) {
		if (r.asset)
			b.cover = {
				...b.cover,
				state: "manual",
				locked: true,
				asset: saveImage(r.asset),
			};
		else if (!b.cover.ref && r.cover?.startsWith("https://"))
			b.cover = { ...b.cover, state: "restricted", ref: r.cover };
	}
	book.parse(b);
	record(s, b, "import", before);
	return s.history[0].id;
}
export abstract class IntakeReview<
	S extends {
		read(): State;
		snapshot(): void;
		transaction(fn: (s: State) => void): void;
	},
> {
	store: S;
	constructor(store: S) {
		this.store = store;
	}
	abstract get<T>(name: string): T | undefined;
	abstract put(name: string, data: unknown): void;
	abstract image(data: string): Promise<string>;
	abstract saveImage(data: string): string;
	pending() {
		return this.get<Draft>("draft")?.rows.length || 0;
	}
	async preview(data: unknown, generation: string, authorized = () => true) {
		const input = envelope.parse(data),
			digest = hash(input);
		check(generation === this.store.read().generation, "conflict");
		if (this.get<Draft>("draft")?.digest === digest) return;
		check(!this.pending(), "conflict");
		const rows = [];
		for (const raw of input.books) {
			try {
				rows.push(await decode(raw, (s) => this.image(s)));
			} catch {
				rows.push(null);
			}
		}
		check(authorized(), "denied");
		check(
			this.store.read().generation === generation && !this.pending(),
			"conflict",
		);
		this.put("draft", {
			id: crypto.randomUUID(),
			digest,
			rows,
			inbox: input.inbox.length,
			queue: input.queue.length,
		});
	}
	review() {
		const s = this.store.read(),
			d = this.get<Draft>("draft"),
			ids = this.get<string[]>("undo") || [];
		const undo = s.history
			.filter((h) => ids.includes(h.id))
			.map((h) => ({
				id: h.id,
				title: h.after.title,
				protected:
					s.books.find((b) => b.id === h.book)?.revision !== h.after.revision,
			}));
		return {
			token: hash([s, d?.id, ids]),
			rows: d ? plan(s, d) : [],
			inbox: d?.inbox || 0,
			queue: d?.queue || 0,
			undo,
		};
	}
	async handle(raw: unknown) {
		const m = action.parse(raw);
		check(m.generation === this.store.read().generation, "conflict");
		if (m.op === "preview") await this.preview(m.data, m.generation);
		const report = this.review();
		if (m.op === "read" || m.op === "preview") return report;
		if (m.op === "apply" && this.get<string>("receipt") === m.token && m.token)
			return report;
		check(m.token === report.token, "conflict");
		if (m.op === "drop") {
			this.put("draft", null);
			return this.review();
		}
		const d = this.get<Draft>("draft");
		this.store.snapshot();
		this.store.transaction((s) => {
			check(this.review().token === m.token, "conflict");
			if (m.op === "undo") {
				const ids = this.get<string[]>("undo") || [];
				const restored = new Set<string>();
				for (const h of s.history.filter((x) => ids.includes(x.id))) {
					const idx = s.books.findIndex((b) => b.id === h.book);
					if (s.books[idx]?.revision !== h.after.revision) continue;
					if (h.before)
						s.books[idx] = { ...h.before, revision: h.after.revision + 1 };
					else s.books.splice(idx, 1);
					restored.add(h.id);
				}
				check(restored.size, "conflict");
				s.history = s.history.filter((h) => !restored.has(h.id));
				this.put("undo", []);
				this.put("receipt", null);
			} else {
				check(d);
				const ids: string[] = [],
					remaining = [],
					changed = new Set<string>();
				for (const p of report.rows) {
					const r = d.rows[p.i],
						choice = m.decisions?.[p.i];
					if (p.kind === "same") continue;
					if (
						!r ||
						p.kind === "invalid" ||
						choice === "skip" ||
						(p.kind === "review" && !choice)
					) {
						remaining.push(r);
						continue;
					}
					const id =
						p.kind === "review"
							? choice === "separate"
								? undefined
								: choice
							: p.owner;
					check(
						!p.blocked &&
							(p.kind !== "review" ||
								(id ? p.choices?.includes(id) : !p.owner)) &&
							(!id || !changed.has(id)),
						"conflict",
					);
					if (id) changed.add(id);
					ids.push(
						insert(
							(data) => this.saveImage(data),
							s,
							r,
							id,
							m.ratios ? p.eligible : undefined,
						),
					);
				}
				if (ids.length) this.put("undo", ids);
				this.put(
					"draft",
					remaining.length
						? { ...d, id: crypto.randomUUID(), rows: remaining }
						: null,
				);
				this.put("receipt", m.token);
			}
			validate(s);
		});
		return this.review();
	}
}
