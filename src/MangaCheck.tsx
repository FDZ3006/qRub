import { useState } from "react";
import {
	lookup,
	checkError,
	langs,
	stageReports,
	reviewProblem,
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
	const [prior, showPrior] = useState(false);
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
			const data = await lookup(source.url, lang, generation);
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
			say(checkError(issue, t));
		} finally {
			wait(false);
		}
	}
	async function stage() {
		showPrior(false);
		say("");
		if (!result) return;
		wait(true);
		try {
			await stageReports(generation, [prepare({ book, source }, lang, result)]);
			review();
		} catch (error) {
			showPrior(error instanceof Error && error.message === "pendingReview");
			say(reviewProblem(error, t));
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
					{message && prior && (
						<button
							type="button"
							onClick={() => {
								showPrior(false);
								say("");
								review();
							}}
						>
							{t("Open pending review", "Buka tinjauan tertunda")}
						</button>
					)}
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
