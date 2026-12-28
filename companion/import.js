import { readCards } from "./cards.js";
import { entry, cleanLink, norm, identity } from "./transfer.js";
export const root = "http://localhost:4286";
export const fixture =
	/^http:\/\/localhost:4286\/demo\/series\/(\d{1,2})\/chapter\/(\d{1,3}(?:\.5)?)(?:#resume)?$/;
export function context(tab) {
	if (!tab || tab.incognito) return null;
	try {
		const url = cleanLink(tab.url);
		if (!url) return null;
		const match = url.match(fixture);
		return match
			? entry({
					title: "Orbit " + match[1],
					url: url.split("/chapter/")[0],
					resume: url,
					next: match[2],
					via: "tab",
				})
			: entry({ title: tab.title || "", url, via: "tab" });
	} catch {
		return null;
	}
}
const label =
	/^(?:Ch(?:apter)?\.?|Episode|Ep\.?)(?:\s+|(?=\d))(.+?)\s*(?:Continue|Latest)?$/i;
const ignore =
	/^(?:Reading|Continue(?: Reading)?|Latest|Up to Date|Catch Up.*|Show Caught Up|Page\b.*|Home|Previous|Next|Bookmarks?|Library|Settings|Privacy.*|Terms.*|Copyright.*|©.*|\d+|Menu|Search|Sign [Ii]n)$/i;
export function parse(text, html = "", kind = "paste") {
	if (text.length + html.length > 1500000) throw Error("limit");
	const rows = [],
		seen = new Map();
	let duplicates = 0,
		errors = 0;
	function push(row) {
		try {
			const r = draft({
				via: kind,
				observed: new Date().toISOString(),
				...row,
			});
			const key = identity(r);
			const old = seen.get(key);
			if (old) {
				duplicates++;
				mergeDraft(old, r);
				return;
			}
			if (rows.length >= 500) throw Error("limit");
			rows.push(r);
			seen.set(key, r);
		} catch (e) {
			if (e.message === "limit") throw e;
			errors++;
		}
	}
	if (kind === "json") {
		const data = JSON.parse(text);
		const records = data["library.json"]
			? JSON.parse(data["library.json"]).books
			: data;
		if (!Array.isArray(records) || records.length > 500) throw Error("format");
		for (const b of records) {
			if (b.sources) {
				const src = b.sources.find((x) => x.id === b.preferred);
				push({
					title: b.title,
					url: src?.url || "",
					edition: b.scope || "",
					position: b.certainty === "confirmed" ? b.position || "" : "",
					latest: b.latestScope === b.scope ? b.latest || "" : "",
				});
			} else push(b);
		}
	} else if (kind === "csv") {
		const lines = text.trim().split(/\r?\n/);
		const fields = (l) =>
			l
				.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/)
				.map((x) => x.trim().replace(/^"|"$/g, "").replaceAll('""', '"'));
		if (lines.some((l) => l.length > 4096)) throw Error("limit");
		const keys = fields(lines.shift()).map((k) => k.toLowerCase());
		if (!keys.includes("title") && !keys.includes("url")) throw Error("format");
		for (const l of lines) {
			const row = Object.fromEntries(fields(l).map((v, i) => [keys[i], v]));
			if ("confidence" in row)
				push({
					title: row.title,
					position: row.confidence === "confirmed" ? row.position : "",
				});
			else push(row);
		}
	} else {
		if (html) {
			// Template content belongs to an inert document. Never attach its nodes.
			const t = document.createElement("template");
			t.innerHTML = html;
			const doc = t.content;
			for (const el of doc.querySelectorAll(
				"script,style,iframe,object,nav,footer,header,form,svg",
			))
				el.remove();
			const anchors = [...doc.querySelectorAll("a[href]")];
			if (anchors.length > 3000) throw Error("limit");
			const bookmarks =
				kind !== "paste" &&
				(/NETSCAPE-Bookmark-file/i.test(html.slice(0, 500)) ||
					doc.querySelector("dl dt a[href]"));
			const result = bookmarks ? { rows: [] } : readCards(null, doc);
			if (!result.rows) throw Error(result.error);
			if (result.rows.length) {
				for (const row of result.rows)
					push({ ...row, via: kind === "paste" ? "paste" : "saved-page" });
			} else {
				for (const a of anchors) {
					const title = a.textContent.trim(),
						url = a.getAttribute("href");
					if (
						!title ||
						ignore.test(title) ||
						(!bookmarks && (label.test(title) || /\/chapter\//i.test(url)))
					)
						continue;
					push({
						title,
						url,
						via: bookmarks
							? "html-bookmarks"
							: kind === "paste"
								? "paste"
								: "unclassified",
						review: !bookmarks,
					});
				}
			}
		}
		if (!rows.length && kind !== "html-bookmarks") {
			const lines = text
				.split(/\r?\n/)
				.map((l) => l.trim())
				.filter(Boolean);
			const cards = lines.some((x) => /^(Reading|Up to Date)$/i.test(x));
			let last,
				chapter = "";
			for (const [i, l] of lines.entries()) {
				const num = l.match(label)?.[1];
				if (num && cards) {
					chapter = num;
					continue;
				}
				if (last && chapter && /^(Continue|Latest)$/i.test(l)) {
					last[l.toLowerCase() === "continue" ? "next" : "latest"] = chapter;
					chapter = "";
					continue;
				}
				if (ignore.test(l)) continue;
				if (
					cards &&
					!(lines[i + 1] === l || /^(Reading|Up to Date)$/i.test(lines[i + 1]))
				)
					continue;
				const md = l.match(/^\[([^\]]+)\]\((https?:\/\/[^\s]+)\)$/i);
				const url = md?.[2] || l.match(/https?:\/\/\S+$/i)?.[0] || "";
				if (!url && /^[a-z]+:/i.test(l)) {
					errors++;
					continue;
				}
				const title = md?.[1] || l.slice(0, l.length - url.length).trim();
				push({
					title,
					url,
					status:
						cards && /^(Reading|Up to Date)$/i.test(lines[i + 1])
							? lines[i + 1]
							: "",
				});
				last = rows.at(-1);
			}
		}
	}
	return {
		rows,
		duplicates,
		errors,
		filtered: /catch up|show caught up|page \d/i.test(text),
	};
}
function titleKey(s) {
	return (
		norm(s)
			.replace(/['’‘]/g, "")
			.replace(/[^\p{L}\p{N}]+/gu, " ")
			.replace(/^the\s+/, "")
			.trim() || norm(s)
	);
}
// Rank candidates only. The reader confirms a specific record before linking.
export function sourceChoices(books, title, query = "") {
	const words = (s) => titleKey(s).split(" ").filter(Boolean);
	const terms = words(query);
	const wanted = new Set(words(title).filter((word) => word.length > 2));
	const collator = new Intl.Collator(undefined, {
		numeric: true,
		sensitivity: "base",
	});
	return books
		.filter((b) => !b.archived)
		.map((book) => {
			const names = [book.title, ...(book.aliases || [])].map(titleKey);
			const score = Math.max(
				...names.map((name) => {
					if (name === titleKey(title)) return 1;
					if (
						/\b(?:novel|novels)\b/.test(titleKey(title)) !==
						/\b(?:novel|novels)\b/.test(name)
					)
						return 0;
					const tokens = new Set(words(name).filter((word) => word.length > 2));
					const shared = [...wanted].filter((word) => tokens.has(word)).length;
					return shared >= 2 ? shared / Math.max(wanted.size, tokens.size) : 0;
				}),
			);
			return { book, key: names[0], names, score };
		})
		.filter(({ names }) =>
			names.some((name) => terms.every((term) => name.includes(term))),
		)
		.sort((a, b) => collator.compare(a.key, b.key));
}
export function compare(r, books) {
	const exact = books.find(
		(b) => r.url && [b.url, ...(b.links || [])].includes(r.url),
	);
	if (exact)
		return {
			kind:
				exact.archived ||
				(r.edition && exact.edition && exact.edition !== r.edition)
					? "conflict"
					: "same",
			book: exact,
		};
	const related = books.filter((b) =>
		[b.title, ...(b.aliases || [])].some(
			(t) => titleKey(t) === titleKey(r.title),
		),
	);
	if (related.length)
		return {
			kind:
				related.length > 1 ? "conflict" : r.url ? "alternative" : "possible",
			book: related[0],
		};
	return { kind: /…$|\.\.\.$/.test(r.title) ? "possible" : "new" };
}
// Serialized by scripting.executeScript, with no extension credentials or network access.
export function libraryPage() {
	if (!/^http:\/\/localhost:4286\/demo\/library\/[12]$/.test(location.href))
		return [];
	return Array.from(document.querySelectorAll("[data-library] article"))
		.slice(0, 50)
		.map((el) => {
			const [series, resume, latest] = el.querySelectorAll("a");
			const image = el.querySelector("img");
			let artwork = "";
			if (
				image?.complete &&
				image.naturalWidth &&
				image.src.startsWith(location.origin + "/media/")
			) {
				const canvas = document.createElement("canvas");
				canvas.width = 160;
				canvas.height = 240;
				canvas.getContext("2d").drawImage(image, 0, 0, 160, 240);
				artwork = canvas.toDataURL("image/webp", 0.8).split(",")[1];
			}
			return {
				title: series.textContent,
				url: series.href,
				resume: resume.href,
				next: resume.textContent.split(" ")[1],
				latest: latest.textContent.split(" ")[1],
				latestUrl: latest.href,
				lastRead: el.textContent.match(/Last Read ([0-9.]+)/)?.[1] || "",
				status: "Reading",
				artwork,
				via: "demo",
				observed: new Date().toISOString(),
			};
		});
}

// Draft-only information never enters the sync command or canonical library.
export function draft(input) {
	const { review, ratio, file, ...fields } = input;
	const r = entry(fields);
	if (review) r.review = true;
	if (
		typeof file === "string" &&
		/^[^/\\]{1,200}\.(webp|png|jpe?g|avif)$/i.test(file)
	)
		r.file = file;
	if (
		typeof ratio === "string" &&
		/^\d+(\.\d+)?\s*\/\s*\d+(\.\d+)?$/.test(ratio)
	)
		r.ratio = ratio;
	return r;
}
function flagLabel(row) {
	return (
		/^https:\/\/(?:www\.)?mangadex\.org\/title\//i.test(row.url) &&
		/\bflag icon$/i.test(row.title)
	);
}
export function safeCandidate(row, all) {
	return (
		!!row.url &&
		!flagLabel(row) &&
		!row.review &&
		!/\/(chapter|episode|read)[/-]|#resume/i.test(row.url) &&
		!/(…|\.\.\.)$|^\d+\s*\/\s*\d+|\d+%Ch\.|^Ch\.\s*\d/i.test(row.title) &&
		!all.some((other) => other !== row && norm(other.title) === norm(row.title))
	);
}
export function mergeDraft(old, row) {
	if (old.edition && row.edition && old.edition !== row.edition) {
		old.review = true;
		return;
	}
	// Repair only the generated label and decorative cover in an older pending scan.
	if (
		flagLabel(old) &&
		!flagLabel(row) &&
		old.url === row.url &&
		old.via === "page" &&
		row.via === "page"
	) {
		old.title = row.title;
		delete old.cover;
	}
	for (const [k, v] of Object.entries(row)) {
		if (!old[k]) old[k] = v;
		else if (
			old[k] !== v &&
			!["observed", "via", "file", "artwork", "cover"].includes(k)
		)
			old.review = true;
	}
}
