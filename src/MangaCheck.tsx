import { useState } from "react";
import {
	lookup,
	langs,
	stageReports,
	prepare,
	type Report,
} from "./sourceChecks.ts";
import { desktop, entityMode, localPreview, demo } from "./runtime.ts";
import type { Book } from "./domain.ts";
type Props = {
	onReport: (lang: string, data: Report) => void;
	book: Book;
	source: Book["sources"][number];
	language: string;
	t: (en: string, id: string) => string;
	review: () => void;
	generation: string;
};
export function MangaCheck({
	onReport,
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
	if (demo || (!entityMode && !desktop && !localPreview) || !id) return null;
	async function check() {
		if (!id) return;
		wait(true);
		set(undefined);
		say(t("Checking MangaDex…", "Memeriksa MangaDex…"));
		try {
			const data = await lookup(source.url, lang);
			onReport(lang, data);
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
					"rate",
					t(
						"Check limit reached. Try later.",
						"Batas pemeriksaan tercapai. Coba nanti.",
					),
				],
				[
					"session",
					t(
						"Reload qRub to verify your session.",
						"Muat ulang qRub untuk memverifikasi sesi.",
					),
				],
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
			await stageReports(generation, [prepare({ book, source }, lang, result)]);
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
					{Object.entries(langs).map(([value, label]) => (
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
							"Check the public MangaDex ID and compare available translations.",
							"Periksa ID publik MangaDex dan bandingkan terjemahan yang tersedia.",
						)}
				</small>
			</div>
		</details>
	);
}
