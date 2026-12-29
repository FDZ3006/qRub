import { useState } from "react";
import { entityMode, profile, run } from "./runtime.ts";
import type { Book } from "./domain.ts";

type Report = {
	latest?: string;
	latestUrl?: string;
	cover?: string;
	title?: string;
	issue?: string;
};
type Props = {
	book: Book;
	source: Book["sources"][number];
	language: string;
	t: (en: string, id: string) => string;
	review: () => void;
	generation: string;
};
export function MangaCheck({
	book,
	source,
	language,
	t,
	review,
	generation,
}: Props) {
	const [lang, choose] = useState(language || "en");
	const [busy, wait] = useState(false),
		[message, say] = useState("");
	const [result, set] = useState<Report>();
	const id = source.url.match(
		/^https:\/\/(?:www\.)?mangadex\.org\/title\/([a-f0-9-]{36})(?:\/|$)/i,
	)?.[1];
	if (!entityMode || !id) return null;
	async function check() {
		if (!id) return;
		wait(true);
		set(undefined);
		say(t("Checking MangaDex…", "Memeriksa MangaDex…"));
		try {
			const res = await fetch("/mangadex", {
				method: "POST",
				redirect: "error",
				cache: "no-store",
				headers: {
					"x-qrub-profile": profile,
					"x-manga-id": id,
					"x-manga-language": lang,
				},
				signal: AbortSignal.timeout(19000),
			});
			if (res.status === 429) {
				say(
					t(
						"Check limit reached. Try later.",
						"Batas pemeriksaan tercapai. Coba nanti.",
					),
				);
				return;
			}
			if (res.status === 403) {
				say(
					t(
						"Reload qRub to verify your session.",
						"Muat ulang qRub untuk memverifikasi sesi.",
					),
				);
				return;
			}
			const data: Report = await res.json();
			if (!res.ok) throw Error(data.issue);
			set(data);
			say(
				[
					data.title,
					data.latest
						? "Ch. " + data.latest
						: t(
								"No numbered chapters in this language",
								"Tidak ada nomor bab untuk bahasa ini",
							),
					data.cover ? t("Cover found", "Sampul ditemukan") : "",
				]
					.filter(Boolean)
					.join(" · "),
			);
		} catch (e) {
			const issue =
				e instanceof Error
					? e.name === "TimeoutError"
						? "timeout"
						: e.message
					: "";
			const messages = new Map([
				[
					"blocked",
					t(
						"MangaDex declined this request. Open the source to check manually.",
						"MangaDex menolak permintaan ini. Buka sumber untuk memeriksa manual.",
					),
				],
				[
					"redirect",
					t(
						"MangaDex redirected the request. Check the source link.",
						"MangaDex mengalihkan permintaan. Periksa tautan sumber.",
					),
				],
				[
					"missing",
					t(
						"Title not found. Check the MangaDex link.",
						"Judul tidak ditemukan. Periksa tautan MangaDex.",
					),
				],
				[
					"timeout",
					t(
						"MangaDex took too long. Try later.",
						"MangaDex terlalu lama merespons. Coba nanti.",
					),
				],
				[
					"unavailable",
					t(
						"MangaDex data is unavailable. Try later.",
						"Data MangaDex tidak tersedia. Coba nanti.",
					),
				],
			]);
			say(
				messages.get(issue) ||
					t(
						"Check your connection and reload qRub.",
						"Periksa koneksi dan muat ulang qRub.",
					),
			);
		} finally {
			wait(false);
		}
	}
	async function stage() {
		if (!result) return;
		wait(true);
		try {
			const row = {
				id: book.id,
				title: book.title,
				url: source.url,
				edition: source.edition,
				links: [source.url],
				anchors: [],
				via: "web:updates:" + lang,
				observed: new Date().toISOString(),
				latest: result.latest,
				latestUrl: result.latestUrl,
				cover: result.cover,
			};
			await run(
				{
					op: "preview",
					generation,
					data: {
						format: "qrub-1",
						profile: "local",
						books: [row],
						inbox: [],
						queue: [],
					},
				},
				undefined,
				true,
			);
			review();
		} catch {
			say(
				t(
					"Finish any pending review on Home, then reload and try again.",
					"Selesaikan tinjauan di Beranda lalu muat ulang dan coba lagi.",
				),
			);
		} finally {
			wait(false);
		}
	}
	return (
		<details className="dexCheck">
			<summary>{t("Check MangaDex", "Periksa MangaDex")}</summary>
			<div className="row">
				<select
					aria-label={t("Chapter language", "Bahasa bab")}
					disabled={busy}
					value={lang}
					onChange={(e) => {
						choose(e.target.value);
						set(undefined);
						say("");
					}}
				>
					{Object.entries({
						en: "English",
						id: "Indonesia",
						es: "Español",
						"pt-br": "Português",
						fr: "Français",
						ja: "日本語",
						ko: "한국어",
						zh: "中文",
					}).map(([value, label]) => (
						<option key={value} value={value}>
							{label}
						</option>
					))}
				</select>
				<button
					type="button"
					className="soft"
					data-dex-check=""
					disabled={busy}
					onClick={(event) => {
						// Companion can start the check while this disclosure is closed.
						const panel = event.currentTarget.closest("details");
						if (panel) panel.open = true;
						void check();
					}}
				>
					{t("Check MangaDex", "Periksa MangaDex")}
				</button>
				{result && (result.latest || result.cover) && (
					<button
						type="button"
						className="primary"
						disabled={busy}
						onClick={stage}
					>
						{t("Review update", "Tinjau pembaruan")}
					</button>
				)}
				<small role="status">
					{message ||
						t(
							"Send the public title ID and language to MangaDex through qRub.",
							"Kirim ID judul publik dan bahasa ke MangaDex lewat qRub.",
						)}
				</small>
			</div>
		</details>
	);
}
