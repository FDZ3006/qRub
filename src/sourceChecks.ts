import { desktop, profile, run } from "./runtime.ts";
import type { releases } from "./releases.ts";
export type Row = ReturnType<typeof releases>[number];
export type Report = {
	latest?: string;
	latestUrl?: string;
	title?: string;
	cover?: string;
	issue?: string;
	highest?: { language: string; latest: string; latestUrl: string };
	checked?: string;
	partial?: boolean;
};
export const langs = {
	en: "English",
	id: "Indonesia",
	es: "Español",
	"pt-br": "Português",
	fr: "Français",
	ja: "日本語",
	ko: "한국어",
	zh: "中文",
};
export function dexId(url: string) {
	return url
		.match(
			/^https:\/\/(?:www\.)?mangadex\.org\/title\/([a-f0-9-]{36})(?:\/|$)/i,
		)?.[1]
		.toLowerCase();
}
export const eligible = (url: string, lang: string) =>
	!!dexId(url) ||
	(desktop &&
		/^https:\/\/(?:(?:www\.)?mgeko\.cc|ikiru\.(?:id|ws)|flamecomics\.xyz)\/(?:manga|komik|series)\/[\w.-]+\/?$/.test(
			url,
		) &&
		(!url.includes("mgeko.cc/") || lang === "en"));
export const nativeRead = (url: string, image = false) =>
	window.__TAURI__.core.invoke<string>("desktop", {
		request: { op: "fetchPublic", url, image },
	});
const recent = new Map<string, { until: number; data: Report }>();
export async function lookup(
	url: string,
	lang: string,
	signal?: AbortSignal,
): Promise<Report> {
	const id = dexId(url);
	const key = JSON.stringify([profile, id || url, lang]);
	const hit = recent.get(key);
	if (hit && hit.until > Date.now()) return hit.data;
	let data: Report;
	if (desktop) {
		if (id) {
			const { compareDex } = await import("../companion/comparison.js");
			data = await compareDex(
				{ dex: id, language: lang },
				async (u: string) => {
					signal?.throwIfAborted();
					return JSON.parse(await nativeRead(u));
				},
			);
		} else {
			const { parsePage, sourceFor } = await import(
				"../companion/providers.js"
			);
			const source = sourceFor(url, lang);
			if (!source || !eligible(url, lang)) throw Error("invalid");
			data = {
				...parsePage(source, await nativeRead(url)),
				checked: new Date().toISOString(),
			};
		}
	} else {
		if (!id) throw Error("invalid");
		const timeout = AbortSignal.timeout(30000);
		const r = await fetch("/mangadex", {
			method: "POST",
			redirect: "error",
			cache: "no-store",
			headers: {
				"x-qrub-profile": profile,
				"x-manga-id": id,
				"x-manga-language": lang,
			},
			signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
		});
		if (r.status === 429) throw Error("rate");
		if (r.status === 403) throw Error("session");
		data = await r.json();
		if (!r.ok) throw Error(data.issue);
	}
	if (recent.size >= 300) recent.delete(recent.keys().next().value!);
	if (!data.partial) recent.set(key, { until: Date.now() + 900000, data });
	return data;
}
export function prepare(
	r: Pick<Row, "book" | "source">,
	lang: string,
	data: Report,
) {
	const { source, book } = r;
	return {
		id: book.id,
		title: book.title,
		url: source.url,
		edition: source.edition,
		links: [source.url],
		anchors: [],
		via: dexId(source.url) ? "web:updates:" + lang : "web:updates",
		observed: data.checked || new Date().toISOString(),
		latest: data.latest,
		latestUrl: data.latestUrl,
		cover: data.cover,
	};
}
export async function stageReports(
	generation: string,
	books: ReturnType<typeof prepare>[],
) {
	await run(
		{
			op: "preview",
			generation,
			data: { format: "qrub-1", profile: "local", books, inbox: [], queue: [] },
		},
		undefined,
		true,
	);
}
