import { type Book, reliable } from "./domain.ts";
import { sha } from "./digest.ts";

export function releases(books: Book[]) {
	return books
		.flatMap((book) => {
			if (book.archived) return [];
			return book.sources.flatMap((source) => {
				if (
					["latest", "resume"].includes(source.kind) ||
					!source.url.startsWith("https://")
				)
					return [];
				const facts =
					book.evidence
						?.map((fact) => {
							// Older Asura imports kept the caught-up ratio without a latest field.
							// Never derive a release from the reader's editable position.
							if (
								fact.latest ||
								fact.source !== source.id ||
								fact.status !== "Up to Date" ||
								!/^https:\/\/(?:www\.)?asurascans\.com\/comics\/[^/?#]+\/?$/.test(
									source.url,
								) ||
								!["page", "html", "paste"].includes(fact.via)
							)
								return fact;
							const pair = fact.ratio?.match(
								/^(\d{1,6}(?:\.\d{1,4})?)\s*\/\s*(\d{1,6}(?:\.\d{1,4})?)$/,
							);
							return pair && pair[1] === pair[2] && Number(pair[2]) > 0
								? { ...fact, latest: pair[2] }
								: fact;
						})
						.filter(
							(e) =>
								e.source === source.id &&
								(!e.seriesUrl || e.seriesUrl === source.url) &&
								e.edition === source.edition &&
								e.latest &&
								/^\d{1,6}(?:\.\d{1,4})?$/.test(e.latest),
						) || [];
				const groups = new Map<string, (typeof facts)[number]>();
				for (const e of facts) {
					const lang = e.via.match(/^(?:web:)?updates:([a-z-]+)$/)?.[1] || "";
					if (
						!groups.has(lang) ||
						Number(e.latest) > Number(groups.get(lang)?.latest)
					)
						groups.set(lang, e);
				}
				if (
					groups.size > 1 &&
					groups.has("") &&
					/mangadex\.org|mangafire\.to/.test(new URL(source.url).hostname)
				)
					groups.delete("");
				const items = groups.size
					? [...groups.entries()]
					: [["", undefined] as const];
				return items.map(([language, e]) => {
					const matches =
						book.latestScope === source.edition &&
						book.preferred === source.id &&
						!book.stale &&
						!language;
					const manual =
						matches && book.latest && /^\d+(?:\.\d+)?$/.test(book.latest)
							? book.latest
							: null;
					const fromPage =
						e?.latest && (!manual || Number(e.latest) >= Number(manual));
					const latest = fromPage ? e?.latest : manual;
					const url =
						fromPage &&
						e?.latestUrl &&
						new URL(e.latestUrl).origin === new URL(source.url).origin
							? e.latestUrl
							: source.url;
					const comparable =
						!!latest &&
						book.scope === source.edition &&
						reliable(book) &&
						!!book.position &&
						/^\d+(?:\.\d+)?$/.test(book.position) &&
						(!language || source.edition.endsWith(" · " + language));
					return {
						book,
						source,
						language,
						latest,
						url,
						observed: fromPage ? e?.observed : matches ? book.observed : "",
						ahead: comparable && Number(latest) > Number(book.position),
						key: sha(
							JSON.stringify([
								book.id,
								source.id,
								source.edition,
								language,
								latest,
							]),
						),
					};
				});
			});
		})
		.sort(
			(a, b) =>
				(Date.parse(b.observed || "") || 0) -
				(Date.parse(a.observed || "") || 0),
		);
}

// Display saved releases independently of reading position and shelf arithmetic.
export function cardRelease(book: Book, language: string) {
	const rows = releases([book]).filter((r) => r.latest);
	const primary = rows.filter((r) => r.source.id === book.preferred);
	const list = primary.length ? primary : rows;
	return (
		list.find((r) => r.language === language) ??
		list.find((r) => !r.language) ??
		list[0]
	);
}
