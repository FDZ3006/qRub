import { failureCode, saveProblem } from "./saveErrors.ts";
import { seriesRoute } from "./transfer.ts";
import { RateLimit, retryDelay } from "./checkQueue.ts";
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
	retryAfter?: string;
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
	return seriesRoute(url, "en")?.dex;
}
export function companionRoute(url: string, lang: string) {
	const route = seriesRoute(url, lang);
	if (
		!route ||
		route.dex ||
		(lang !== "en" && /^https:\/\/(?:www\.)?mgeko\.cc$/.test(route.origin))
	)
		return;
	return route;
}
export const eligible = (url: string, lang: string) =>
	!!dexId(url) ||
	(desktop &&
		/^https:\/\/(?:(?:www\.)?mgeko\.cc|ikiru\.(?:id|ws)|flamecomics\.xyz)\/(?:manga|komik|series)\/[\w.-]+\/?$/.test(
			url,
		) &&
		(!url.includes("mgeko.cc/") || lang === "en"));
export async function nativeRead(url: string, image = false) {
	try {
		return await window.__TAURI__.core.invoke<string>("desktop", {
			request: { op: "fetchPublic", url, image },
		});
	} catch (e) {
		throw e instanceof Error
			? e
			: Error(typeof e === "string" ? e : "unavailable");
	}
}
export function checkError(code: string, t: (a: string, b: string) => string) {
	switch (code) {
		case "skipped":
			return t(
				"Site left unchecked in Companion.",
				"Situs tidak dipilih di Companion.",
			);
		case "expired":
			return t(
				"Queue expired. Retry missed checks.",
				"Antrean kedaluwarsa. Coba ulang yang terlewat.",
			);
		case "paused":
			return t(
				"Site paused after errors. Not requested.",
				"Situs dijeda setelah galat. Belum diperiksa.",
			);
		case "denied":
			return t(
				"Site permission unavailable. Open Companion.",
				"Izin situs tidak tersedia. Buka Companion.",
			);
		case "challenge":
			return t(
				"Site requires browser verification. Check manually.",
				"Situs meminta verifikasi browser. Periksa manual.",
			);
		case "dynamic":
			return t(
				"No readable chapter links. Check the series page.",
				"Tautan bab tidak terbaca. Periksa halaman seri.",
			);
		case "tls":
			return t(
				"Secure connection failed. Check the system clock and network settings.",
				"Koneksi aman gagal. Periksa waktu sistem dan pengaturan jaringan.",
			);
		case "dns":
			return t(
				"Could not resolve the source address.",
				"Alamat sumber tidak dapat ditemukan.",
			);
		case "network":
		case "offline":
			return t(
				"Network unavailable. Reconnect and resume.",
				"Jaringan tidak tersedia. Sambungkan kembali dan lanjutkan.",
			);
		case "timeout":
			return t(
				"The source took too long. Try again later.",
				"Sumber terlalu lama merespons. Coba lagi nanti.",
			);
		case "rate":
			return t(
				"Request limit reached. Resume later.",
				"Batas permintaan tercapai. Lanjutkan nanti.",
			);
		case "session":
			return t(
				"Reload to verify your session.",
				"Muat ulang untuk verifikasi sesi.",
			);
		case "blocked":
			return t("The source declined access.", "Sumber menolak akses.");
		case "redirect":
			return t(
				"The source redirected the request.",
				"Sumber mengalihkan permintaan.",
			);
		case "missing":
			return t(
				"Source not found. Check the link.",
				"Sumber tidak ditemukan. Periksa tautan.",
			);
		case "limit":
			return t("Response too large.", "Respons terlalu besar.");
		default:
			return t(
				"Source unavailable. Check the link or try later.",
				"Sumber tidak tersedia. Periksa tautan atau coba lagi nanti.",
			);
	}
}
const recent = new Map<string, { until: number; data: Report }>();
export function checkKey(url: string, lang: string, scope: string) {
	return JSON.stringify([profile, scope, dexId(url) || url, lang]);
}
export function cachedReport(url: string, lang: string, scope: string) {
	const hit = recent.get(checkKey(url, lang, scope));
	return hit && hit.until > Date.now() ? hit.data : undefined;
}
export async function lookup(
	url: string,
	lang: string,
	scope: string,
	signal?: AbortSignal,
): Promise<Report> {
	const id = dexId(url);
	const key = checkKey(url, lang, scope);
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
		if (r.status === 429)
			throw new RateLimit(retryDelay(r.headers.get("Retry-After")));
		if (r.status === 403) throw Error("session");
		data = await r.json();
		if (!r.ok) throw Error(data.issue);
	}
	signal?.throwIfAborted();
	if (recent.size >= 300) {
		const oldest = recent.keys().next();
		if (!oldest.done) recent.delete(oldest.value);
	}
	if (!data.partial)
		recent.set(key, {
			until:
				Math.min(
					Date.now(),
					data.checked ? Date.parse(data.checked) : Date.now(),
				) + 900000,
			data,
		});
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
export function reviewProblem(
	error: unknown,
	t: (en: string, id: string) => string,
) {
	const code = failureCode(error);
	if (code === "pendingReview")
		return t(
			"An earlier review is open. Finish or discard that preview, then return here. Your checks are kept.",
			"Ada tinjauan sebelumnya. Selesaikan atau buang pratinjau itu, lalu kembali ke sini. Hasil pemeriksaan tetap ada.",
		);
	if (code === "session") return checkError(code, t);
	if (code === "conflict")
		return t(
			"Library changed. Refresh the library before reviewing again.",
			"Koleksi berubah. Segarkan koleksi sebelum meninjau lagi.",
		);
	return (
		saveProblem(code, t) ??
		t(
			"Could not prepare these reports. Try a smaller selection.",
			"Laporan belum bisa disiapkan. Coba pilih lebih sedikit sumber.",
		)
	);
}
export async function stageReports(
	generation: string,
	books: ReturnType<typeof prepare>[],
) {
	try {
		await run(
			{
				op: "preview",
				generation,
				data: {
					format: "qrub-1",
					profile: "local",
					books,
					inbox: [],
					queue: [],
				},
			},
			undefined,
			true,
		);
	} catch (error) {
		// Only a confirmed draft can offer the user a pending review.
		if (failureCode(error) === "conflict") {
			const existing = await run({ op: "read", generation }, undefined, true);
			if (
				"rows" in existing &&
				Array.isArray(existing.rows) &&
				existing.rows.length
			)
				throw Error("pendingReview");
		}
		throw error;
	}
}
