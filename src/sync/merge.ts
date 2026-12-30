import { normalize, numeric, type Book } from "../domain.ts";
import { check, record } from "../state.ts";
import type { Library } from "../browserLibrary.ts";
import { progressChanges, mergeProgress } from "./progress.ts";

type Field = "position" | "add" | "notes" | "cover" | "favorite" | "latest";
export type Offer = {
	id: string;
	title: string;
	scope: string;
	field: Field;
	value: string;
};
export type Plan = {
	offers: Offer[];
	skipped: {
		id: string;
		title: string;
		reason: "identity" | "duplicate" | "protected" | "unchanged" | "conflict";
	}[];
};
function primary(b: Book) {
	return b.sources.find((x) => x.id === b.preferred);
}
export function planImport(local: Library, file: Library): Plan {
	const current = new Map(local.state.books.map((b) => [b.id, b]));
	const titles = new Set(local.state.books.map((b) => normalize(b.title)));
	const urls = new Set(
		local.state.books.flatMap((b) => b.sources.map((s) => s.url)),
	);
	const incoming = new Map<string, number>();
	for (const book of file.state.books)
		for (const s of book.sources)
			incoming.set(s.url, (incoming.get(s.url) ?? 0) + 1);
	const changes = new Map(
		progressChanges(local.state, file.state).map((c) => [c.id, c]),
	);
	const offers: Offer[] = [],
		skipped: Plan["skipped"] = [];
	for (const book of file.state.books) {
		const b = current.get(book.id),
			src = primary(book);
		const title = b?.title ?? book.title;
		const offer = (field: Field, value: string) =>
			offers.push({
				id: book.id,
				title,
				scope: src?.edition ?? "",
				field,
				value,
			});
		if (!b) {
			if (!src || !src.edition)
				skipped.push({ id: book.id, title, reason: "identity" });
			else if (
				titles.has(normalize(title)) ||
				book.sources.some(
					(s) => urls.has(s.url) || (incoming.get(s.url) ?? 0) > 1,
				)
			)
				skipped.push({ id: book.id, title, reason: "duplicate" });
			else {
				offer("add", src.url);
				titles.add(normalize(title));
			}
			continue;
		}
		const ref = primary(b);
		if (
			!ref ||
			!src ||
			ref.id !== src.id ||
			ref.url !== src.url ||
			!src.edition ||
			ref.edition !== src.edition
		) {
			skipped.push({ id: book.id, title, reason: "identity" });
			continue;
		}
		if (
			b.archived ||
			book.archived ||
			b.completed ||
			book.completed ||
			b.status === "Completed" ||
			book.status === "Completed"
		) {
			skipped.push({ id: book.id, title, reason: "protected" });
			continue;
		}
		const start = offers.length;
		const change = changes.get(book.id);
		if (change) offer("position", change.from + " → " + change.to);
		if (!b.notes && book.notes) offer("notes", book.notes);
		if (!b.favorite && book.favorite) offer("favorite", "★");
		if (
			!b.cover.locked &&
			b.cover.state === "missing" &&
			!b.cover.asset &&
			!b.cover.ref &&
			book.cover.asset
		)
			offer("cover", book.cover.asset.slice(0, 12));
		if (
			!b.latest &&
			book.latest &&
			!book.stale &&
			book.latestScope === ref.edition &&
			numeric(book.latest) !== null
		)
			offer("latest", book.latest);
		if (
			(book.notes && b.notes && book.notes !== b.notes) ||
			(book.position && book.position !== b.position && !change) ||
			(book.latest && b.latest && book.latest !== b.latest) ||
			(book.cover.asset &&
				book.cover.asset !== b.cover.asset &&
				!offers.slice(start).some((o) => o.field === "cover")) ||
			book.title !== b.title ||
			book.status !== b.status
		)
			skipped.push({ id: book.id, title, reason: "conflict" });
		else if (start === offers.length)
			skipped.push({ id: book.id, title, reason: "unchanged" });
	}
	return { offers, skipped };
}
export function applyImport(
	local: Library,
	file: Library,
	ids: unknown,
	progressOnly: boolean,
) {
	check(
		Array.isArray(ids) &&
			ids.length > 0 &&
			ids.length <= 200 &&
			new Set(ids).size === ids.length,
		"conflict",
	);
	const { offers } = planImport(local, file);
	const choices = ids.map((index) => {
		check(
			Number.isSafeInteger(index) &&
				offers[index] &&
				(!progressOnly || offers[index].field === "position"),
			"conflict",
		);
		return offers[index];
	});
	const positions = choices
		.filter((c) => c.field === "position")
		.map((c) => c.id);
	if (positions.length) mergeProgress(local.state, file.state, positions);
	const incoming = new Map(file.state.books.map((b) => [b.id, b]));
	const current = new Map(local.state.books.map((b) => [b.id, b]));
	for (const { id, field } of choices) {
		if (field === "position") continue;
		const other = incoming.get(id);
		check(other, "conflict");
		if ((field === "add" || field === "cover") && other.cover.asset) {
			const key = other.cover.asset;
			check(file.files[key], "missingAsset");
			local.files[key] = file.files[key];
		}
		if (field === "add") {
			const added = structuredClone(other);
			local.state.books.push(added);
			record(local.state, added, "import");
			continue;
		}
		const b = current.get(id);
		check(b, "conflict");
		const before = structuredClone(b);
		if (field === "latest") {
			b.latest = other.latest;
			b.latestScope = other.latestScope;
			b.observed = other.observed;
			b.stale = false;
			b.observations.push({
				label: b.latest,
				scope: b.latestScope,
				date: b.observed,
				link: null,
			});
		} else if (field === "cover") b.cover = structuredClone(other.cover);
		else if (field === "notes") b.notes = other.notes;
		else b.favorite = true;
		record(local.state, b, field === "notes" ? "edit" : field, before);
	}
}
