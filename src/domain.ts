import { z } from "zod";
export const statuses = [
	"Unknown",
	"Plan to Read",
	"Reading",
	"On Hold",
	"Completed",
	"Dropped",
] as const;
export const publications = [
	"Unknown",
	"Ongoing",
	"Hiatus",
	"Completed",
	"Cancelled",
] as const;
export const confidence = [
	"unknown",
	"imported",
	"estimated",
	"confirmed",
	"review",
] as const;
export const shelves = [
	"Caught Up",
	"Almost Caught Up",
	"Catch Up",
	"Binge Ready",
	"Marathon Ready",
	"Unknown Progress",
] as const;
export function validURL(v: string) {
	try {
		const u = new URL(v);
		return (
			/^https?:\/\/[^/]/i.test(v) &&
			!/[\s\\]/.test(v) &&
			!u.username &&
			!u.password &&
			!!u.hostname &&
			v.length <= 4096
		);
	} catch {
		return false;
	}
}
export const key = z.string().regex(/^[a-zA-Z0-9_:-]{1,100}$/);
const url = z.string().refine(validURL);
const short = z.string().trim().max(512);
export const label = z.string().trim().min(1).max(80).nullable();
export const source = z.strictObject({
	id: key,
	url,
	name: short,
	edition: short,
	kind: short,
	number: label,
});
const hash = z.string().regex(/^[a-f0-9]{64}$/);
export const imageUrl = z
	.string()
	.refine((v) => validURL(v) && v.startsWith("https://"));
export const candidate = z.strictObject({
	title: short,
	author: short,
	work: z.string().regex(/^OL\d+W$/),
	image: z.number().int().positive().max(1e10),
});
export const cover = z.strictObject({
	state: z.enum([
		"missing",
		"queued",
		"loading",
		"matched",
		"ambiguous",
		"failed",
		"manual",
		"restricted",
		"skipped",
	]),
	asset: hash.optional(),
	ref: imageUrl.optional(),
	choice: candidate.optional(),
	options: z.array(candidate).max(6).optional(),
	locked: z.boolean(),
	tries: z.number().int().min(0).max(4).default(0),
	next: z.number().nonnegative().default(0),
});
const facts = z.record(z.string().regex(/^[A-Z]{1,3}$/), z.string().max(32768));
export const pointer = z.strictObject({
	url,
	chapter: label.unwrap(),
	percent: z.number().min(0).max(100),
	panel: z.number().int().min(0).max(5000),
	offset: z.number().min(-1).max(1),
	width: z.number().int().positive().max(50000),
});
const point = z.strictObject({ label, scope: short });
export const book = z
	.strictObject({
		id: key,
		title: short.min(1),
		aliases: z.array(short.min(1)).max(150),
		notes: z.string().max(32000),
		revision: z.number().int().nonnegative(),
		favorite: z.boolean(),
		archived: z.boolean(),
		status: z.enum(statuses),
		publication: z.enum(publications),
		sources: z.array(source).max(200),
		preferred: key.nullable(),
		resume: key.nullable(),
		last: key.nullable(),
		opened: point.nullable(),
		completed: point.nullable(),
		position: label,
		certainty: z.enum(confidence),
		scope: short,
		latest: label,
		latestScope: short,
		observed: short,
		stale: z.boolean(),
		observations: z
			.array(
				z.strictObject({
					label,
					scope: short,
					date: short,
					link: url.nullable(),
				}),
			)
			.max(5000),
		legacy: z
			.strictObject({
				id: key,
				digest: hash,
				shelf: short,
				master: facts,
				archive: z.array(facts),
				log: facts,
				release: facts,
				answer: facts,
			})
			.optional(),
		activity: z.number().nonnegative(),
		cover,
		unlinkedImports: z.array(hash).max(200).optional(),
		evidence: z
			.array(
				z.strictObject({
					source: key,
					signature: hash.optional(),
					originId: key.optional(),
					seriesUrl: url.optional(),
					ratio: short.optional(),
					manual: z.boolean().optional(),
					position: label.optional(),
					completed: label.optional(),
					opened: label.optional(),
					edition: short,
					via: short,
					observed: short,
					read: label,
					next: label,
					status: short,
					cover: url.nullable(),
					destination: url.nullable(),
					latest: label,
					latestUrl: url.nullable(),
				}),
			)
			.max(200)
			.optional(),
		anchors: z
			.array(pointer.extend({ edition: short }))
			.max(300)
			.optional(),
		location: z
			.strictObject({
				percent: z.number().min(0).max(100),
				offset: z.number(),
				panel: z.number().int(),
				context: short,
			})
			.optional(),
	})
	.superRefine((b, c) => {
		const ids = new Set(b.sources.map((s) => s.id));
		if (
			b.sources.some((v) => !v.url) ||
			new Set(b.sources.map((v) => v.url)).size !== b.sources.length ||
			ids.size !== b.sources.length ||
			[b.preferred, b.resume, b.last].some((k) => k !== null && !ids.has(k)) ||
			(b.legacy && b.id !== "xlsx:" + b.legacy.id) ||
			(!b.legacy && b.id.startsWith("xlsx:")) ||
			(b.cover.state === "matched" && !b.cover.choice) ||
			(b.cover.state === "manual" && !b.cover.asset) ||
			(b.position === null && b.certainty !== "unknown")
		)
			c.addIssue({ code: "custom", message: "Invalid relationship" });
	});
export type Book = z.infer<typeof book>;
export type Candidate = z.infer<typeof candidate>;
export type Source = z.infer<typeof source>;
export function blank(id: string, title: string): Book {
	return {
		id,
		title,
		aliases: [],
		notes: "",
		revision: 0,
		favorite: false,
		archived: false,
		status: "Unknown",
		publication: "Unknown",
		sources: [],
		preferred: null,
		resume: null,
		last: null,
		opened: null,
		completed: null,
		position: null,
		certainty: "unknown",
		scope: "",
		latest: null,
		latestScope: "",
		observed: "",
		stale: false,
		observations: [],
		activity: 0,
		cover: { state: "missing", locked: false, tries: 0, next: 0 },
	};
}
export function numeric(s: string | null) {
	return s !== null && /^\d{1,12}(\.\d{1,8})?$/.test(s) ? Number(s) : null;
}
export function reliable(b: Book) {
	return !!b.position && ["confirmed", "imported"].includes(b.certainty);
}
export function gap(b: Book) {
	const p = numeric(b.position),
		l = numeric(b.latest);
	if (
		!reliable(b) ||
		!b.latest ||
		!b.scope ||
		b.latestScope !== b.scope ||
		b.stale ||
		p === null ||
		l === null ||
		l < p
	)
		return null;
	if (b.position === b.latest) return 0;
	if (!/^\d+$/.test(b.position ?? "") || !/^\d+$/.test(b.latest)) return null;
	return l - p;
}
export function shelf(b: Book) {
	if (b.archived) return "";
	const g = gap(b);
	return !reliable(b)
		? shelves[5]
		: g === null
			? ""
			: shelves[g === 0 ? 0 : g <= 10 ? 1 : g <= 49 ? 2 : g <= 99 ? 3 : 4];
}
function adjacent(b: Book, forward: boolean) {
	const source = target(b);
	if (
		!reliable(b) ||
		!source ||
		!b.scope ||
		b.scope !== source.edition ||
		b.stale ||
		numeric(b.position) === null
	)
		return null;
	const values = new Set<string>();
	for (const e of b.evidence ?? []) {
		if (
			e.source !== source.id ||
			e.seriesUrl !== source.url ||
			e.edition !== b.scope ||
			!e.read ||
			!e.next
		)
			continue;
		const language = e.via.match(/^(?:web:)?updates:([a-z-]+)$/)?.[1];
		if (language && !b.scope.endsWith(" · " + language)) continue;
		if (
			(forward ? e.read : e.next) !== b.position ||
			numeric(e.read) === null ||
			numeric(e.next) === null ||
			Number(e.next) <= Number(e.read)
		)
			continue;
		if (
			b.latest &&
			(b.latestScope !== b.scope ||
				numeric(b.latest) === null ||
				Number(e.next) > Number(b.latest))
		)
			return null;
		values.add(forward ? e.next : e.read);
	}
	return values.size === 1 ? [...values][0] : null;
}
// Stepping back is a correction, including from caught up. Do not infer an edition.
export function previousStep(b: Book) {
	const prior = adjacent(b, false);
	if (
		prior?.includes(".") ||
		b.position?.includes(".") ||
		b.latest?.includes(".")
	)
		return prior;
	const source = target(b);
	return reliable(b) &&
		b.scope &&
		(!b.sources.length || source?.edition === b.scope) &&
		/^[1-9]\d{0,11}$/.test(b.position ?? "") &&
		(!b.latest || gap(b) !== null)
		? String(Number(b.position) - 1)
		: null;
}
export function step(b: Book) {
	if (selectedEvidence(b)?.status === "Up to Date" && !b.latest) return null;
	const next = adjacent(b, true);
	if (
		next?.includes(".") ||
		b.position?.includes(".") ||
		b.latest?.includes(".")
	)
		return next;
	const source = target(b);
	const compatible =
		!b.sources.length || (source && source.edition === b.scope);
	return compatible &&
		reliable(b) &&
		/^\d{1,11}$/.test(b.position ?? "") &&
		b.scope &&
		(!b.latest || (gap(b) ?? 0) > 0)
		? String(Number(b.position) + 1)
		: null;
}
export function target(b: Book) {
	const get = (id: string | null) => b.sources.find((s) => s.id === id);
	const last = get(b.last),
		pref = get(b.preferred);
	return (
		get(b.resume) ??
		(last && pref && last.edition !== pref.edition ? undefined : (last ?? pref))
	);
}
export function normalize(s: string) {
	return s.normalize("NFKC").toLowerCase().trim().replace(/\s+/g, " ");
}
export function matches(b: Book, s: string) {
	return [b.title, ...b.aliases].some((v) =>
		normalize(v).includes(normalize(s)),
	);
}
export function linkKey(v: string) {
	return validURL(v) ? new URL(v).href : v;
}
export function duplicates<T extends Book>(
	books: T[],
	title: string,
	link: string,
) {
	const url = linkKey(link);
	const titleKey = normalize(title);
	return books.filter(
		(b) =>
			(link && b.sources.some((s) => linkKey(s.url) === url)) ||
			(title && [b.title, ...b.aliases].some((v) => normalize(v) === titleKey)),
	);
}

export const positionTypes = [
	"Known",
	"Estimated",
	"Forgotten",
	"Unsure",
	"Planned",
] as const;
export function positionType(
	b: Book & { info?: { answer?: string; reason?: string } },
) {
	if (reliable(b)) return "Known";
	if (b.certainty === "estimated" && numeric(b.position) !== null)
		return "Estimated";
	if (!b.position && b.status === "Plan to Read") return "Planned";
	if (
		!b.position &&
		/sudah baca.*lupa|lupa posisi/i.test(b.info?.answer || b.info?.reason || "")
	)
		return "Forgotten";
	return "Unsure";
}
export function estimate(b: Book) {
	if (
		positionType(b) !== "Estimated" ||
		!b.scope ||
		b.scope !== b.latestScope ||
		b.stale
	)
		return null;
	const p = numeric(b.position),
		l = numeric(b.latest);
	return p !== null &&
		l !== null &&
		l >= p &&
		/^\d+$/.test(b.position ?? "") &&
		/^\d+$/.test(b.latest ?? "")
		? l - p
		: null;
}

export function selectedEvidence(b: Book) {
	const active = target(b);
	if (!active) return;
	const proofs = b.evidence?.filter(
		(x) =>
			x.edition === active.edition &&
			b.sources.some(
				(s) =>
					s.id === x.source &&
					s.edition === x.edition &&
					(!x.seriesUrl || s.url === x.seriesUrl),
			),
	);
	return (
		proofs?.find(
			(x) => x.source === active.id || x.destination === active.url,
		) ??
		(active.id === b.resume
			? proofs?.find((x) => x.source === b.preferred && !x.destination)
			: undefined)
	);
}
