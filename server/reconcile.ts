import { check, record, type State, type Store } from "./state.ts";

// A possible destination masquerading as progress warrants a confidence review only.
export function preview(s: State) {
	return s.books.flatMap((b) => {
		if (
			!b.legacy ||
			b.archived ||
			!b.position ||
			b.certainty !== "imported" ||
			!b.sources.some(
				(v) =>
					v.number === b.position && /continue|resume/i.test(v.kind + v.url),
			) ||
			s.history.some(
				(h) =>
					h.book === b.id &&
					["edit", "progress", "completed", "undo"].includes(h.kind),
			)
		)
			return [];
		return [
			{
				id: b.id,
				revision: b.revision,
				position: b.position,
				before: b.certainty,
				after: "review",
				reason: "Possible continuation destination",
			},
		];
	});
}
export function reconcile(
	store: Store,
	generation: string,
	selection: ReturnType<typeof preview>,
) {
	check(store.root.startsWith("/tmp/qrub-") && selection.length);
	const snapshot = store.snapshot();
	store.transaction((s) => {
		check(s.generation === generation, "conflict");
		const plan = preview(s);
		for (const row of selection) {
			check(
				plan.some((x) => x.id === row.id && x.revision === row.revision),
				"conflict",
			);
			const b = s.books.find((v) => v.id === row.id);
			check(b && b.revision === row.revision, "conflict");
			const before = structuredClone(b);
			b.certainty = "review";
			record(s, b, "edit", before);
		}
	});
	return snapshot;
}
