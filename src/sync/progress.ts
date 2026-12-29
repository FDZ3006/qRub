import { numeric, reliable, type Book } from "../domain.ts";
import { check, record, type State } from "../state.ts";

export type ProgressChange = {
	id: string;
	title: string;
	scope: string;
	from: string;
	to: string;
};

// Match a common export lineage and the exact preferred edition. Never use
// fuzzy title matching or infer reading progress from a release report.
function edition(b: Book) {
	const src = b.sources.find((x) => x.id === b.preferred);
	if (
		!src ||
		!b.scope ||
		src.edition !== b.scope ||
		b.archived ||
		b.completed ||
		b.status === "Completed"
	)
		return;
	return JSON.stringify([src.id, src.url, src.edition]);
}
export function progressChanges(local: State, file: State): ProgressChange[] {
	const incoming = new Map(file.books.map((b) => [b.id, b]));
	const changes: ProgressChange[] = [];
	for (const b of local.books) {
		const other = incoming.get(b.id);
		const source = edition(b);
		if (
			!other ||
			!source ||
			source !== edition(other) ||
			other.certainty !== "confirmed" ||
			!other.position
		)
			continue;
		const from = numeric(b.position),
			to = numeric(other.position);
		if (to === null || !reliable(b) || from === null || to <= from) continue;
		changes.push({
			id: b.id,
			title: b.title,
			scope: b.scope,
			from: String(b.position),
			to: other.position,
		});
	}
	return changes;
}
export function mergeProgress(local: State, file: State, selected: unknown) {
	check(
		Array.isArray(selected) && selected.length > 0 && selected.length <= 200,
		"conflict",
	);
	const ids = new Set(selected);
	const updates = progressChanges(local, file).filter((c) => ids.has(c.id));
	check(updates.length === selected.length, "conflict");
	const books = new Map(local.books.map((b) => [b.id, b]));
	for (const { id, to } of updates) {
		const b = books.get(id);
		check(b, "conflict");
		const before = structuredClone(b);
		b.position = to;
		b.certainty = "confirmed";
		record(local, b, "progress", before);
	}
}
