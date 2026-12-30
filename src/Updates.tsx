import { sha } from "./digest.ts";
import { BatchChecks, summary, sourceKey } from "./BatchChecks.tsx";
import type { Report, Row } from "./sourceChecks.ts";
import { desktop, entityMode, localPreview, demo } from "./runtime.ts";
import { MangaCheck } from "./MangaCheck.tsx";
import { type ReactNode, useMemo, useState } from "react";
import { ArrowUpRight, Check } from "lucide-react";
import type { Book } from "./domain.ts";
import { releases } from "./releases.ts";
import "./updates.css";

type Reports = { query: string; filter: string };
export function Updates({
	active,
	retain,
	reports,
	update,
	cover,
	books,
	scope,
	t,
	open,
	review,
	generation,
}: {
	active: boolean;
	retain: () => void;
	reports: Reports;
	update: (r: Reports) => void;
	cover: (b: Book) => ReactNode;
	review: () => void;
	generation: string;
	books: Book[];
	scope: string;
	t: (en: string, id: string) => string;
	open: (b: Book) => void;
}) {
	const rows = useMemo(() => {
		// Keep all sources for a title together, ordered by the most recent report.
		const reports = releases(books);
		const grouped = new Map<string, typeof reports>();
		for (const report of reports) {
			const group = grouped.get(report.book.id) ?? [];
			group.push(report);
			grouped.set(report.book.id, group);
		}
		const rank = (r: (typeof reports)[number]) =>
			r.ahead ? 0 : r.latest ? 1 : 2;
		return [...grouped.values()]
			.map((group) => group.sort((a, b) => rank(a) - rank(b)))
			.sort((a, b) => rank(a[0]) - rank(b[0]))
			.flat();
	}, [books]);
	const { filter, query } = reports;
	const pick = (filter: string) => update({ ...reports, filter });
	const search = (query: string) => update({ ...reports, query });
	const [seen, setSeen] = useState<string[]>(() => {
		try {
			const keys = JSON.parse(localStorage.getItem(scope) || "[]");
			return Array.isArray(keys) ? keys : [];
		} catch {
			return [];
		}
	});
	const storage = scope + ":comparisons:" + generation;
	const [known, remember] = useState<
		Record<string, { lang: string; data: Report }>
	>(() => {
		try {
			return JSON.parse(localStorage.getItem(storage) || "{}") || {};
		} catch {
			return {};
		}
	});
	function record(r: Row, lang: string, d: Report) {
		const data = {
			highest: d.highest,
			checked: d.checked,
			partial: d.partial,
			latest: d.latest,
		};
		remember((prev) => {
			const next = { ...prev, [sha(sourceKey(r))]: { lang, data } };
			try {
				localStorage.setItem(storage, JSON.stringify(next));
			} catch {}
			return next;
		});
	}
	const printed = new Set<string>();
	const read = new Set(seen);
	function toggle(key: string) {
		if (read.has(key)) read.delete(key);
		else read.add(key);
		const keys = rows.filter((r) => read.has(r.key)).map((r) => r.key);
		setSeen(keys);
		try {
			localStorage.setItem(scope, JSON.stringify(keys));
		} catch {
			/* Keep working in memory. */
		}
	}
	const unseen = rows.filter((r) => r.latest && !read.has(r.key)).length;
	const ahead = rows.filter((r) => r.ahead).length;
	const shown = rows.filter(
		(r) =>
			(filter === "all" ||
				(filter === "unknown"
					? !r.latest
					: filter === "ahead"
						? r.ahead
						: r.latest && !read.has(r.key))) &&
			[
				r.book.title,
				...r.book.aliases,
				r.source.edition,
				new URL(r.source.url).hostname,
			]
				.join(" ")
				.toLowerCase()
				.includes(query.trim().toLowerCase()),
	);
	const firstUnknown = shown.findIndex(
		(r, i) => !r.latest && shown[i - 1]?.book.id !== r.book.id,
	);
	return (
		<div className="releases" hidden={!active}>
			<h1>{t("Updates", "Pembaruan")}</h1>
			<p>
				{t(
					"Review chapter reports by source. Marking a report seen only clears it on this device. Your reading position stays the same.",
					"Tinjau laporan bab per sumber. Menandai laporan dilihat hanya berlaku di perangkat ini. Posisi baca tetap sama.",
				)}
			</p>
			{!demo && (desktop || entityMode || localPreview) && rows.length > 0 && (
				<BatchChecks
					retain={retain}
					key={storage}
					all={rows}
					shown={shown}
					t={t}
					generation={generation}
					review={review}
					record={record}
				/>
			)}
			<details>
				<summary>
					{t(
						"Manual checks with Companion",
						"Periksa bab secara manual dengan Companion",
					)}
				</summary>
				<p>
					{desktop
						? t(
								"Check a series in Companion Standalone. Export JSON, then import the file here for review.",
								"Periksa seri di Companion Mandiri. Ekspor JSON, lalu impor file di sini untuk ditinjau.",
							)
						: t(
								"Keep this page open. In Companion, choose Updates, then Show web sources. Pick a series and check it. Send the result for review, then open Home to save. For background checks, follow a series in Standalone.",
								"Biarkan halaman ini terbuka. Di Companion, pilih Pembaruan lalu Tampilkan sumber web. Pilih seri dan periksa. Kirim untuk ditinjau lalu buka Beranda untuk menyimpan. Untuk pemeriksaan berkala, ikuti seri di Mandiri.",
							)}
				</p>
			</details>
			<div className="row">
				{[
					["all", t("All sources", "Semua sumber")],
					["unseen", t("Unseen", "Belum dilihat")],
					["ahead", t("Ahead of progress", "Di atas progres")],
					["unknown", t("No release yet", "Belum ada info bab")],
				].map(([k, name]) => (
					<button
						type="button"
						aria-pressed={filter === k}
						key={k}
						onClick={() => pick(k)}
					>
						{name}
						<span className="reportCount" aria-hidden="true">
							{k === "all"
								? rows.length
								: k === "unseen"
									? unseen
									: k === "unknown"
										? rows.filter((r) => !r.latest).length
										: ahead}
						</span>
					</button>
				))}
				<input
					type="search"
					aria-label={t("Find source", "Cari sumber")}
					placeholder={t("Title or site", "Judul atau situs")}
					value={query}
					onChange={(e) => search(e.target.value)}
				/>
			</div>
			{!shown.length && (
				<div role="status" className="reportEmpty">
					{rows.length
						? query.trim()
							? t("No matching sources.", "Tidak ada sumber yang sesuai.")
							: filter === "unknown"
								? t(
										"All sources have reports.",
										"Semua sumber memiliki laporan.",
									)
								: filter === "unseen"
									? t("All reports seen.", "Semua laporan sudah dilihat.")
									: t(
											"No newer chapters for your confirmed positions.",
											"Belum ada bab baru untuk posisi yang sudah dikonfirmasi.",
										)
						: t(
								"Add a series with an HTTPS link to get started.",
								"Tambahkan seri dengan tautan HTTPS untuk memulai.",
							)}
					{rows.length > 0 && (
						<button
							type="button"
							className="soft"
							onClick={() => {
								update({ filter: "all", query: "" });
							}}
						>
							{t("Show all sources", "Tampilkan semua sumber")}
						</button>
					)}
				</div>
			)}
			{active &&
				shown.map((r, i) => {
					const identity = sha(sourceKey(r));
					const comparison = printed.has(identity)
						? undefined
						: known[identity];
					printed.add(identity);
					const first = shown[i - 1]?.book.id !== r.book.id;
					const missing = i === firstUnknown;
					const diff =
						r.ahead &&
						/^\d+$/.test(r.latest || "") &&
						/^\d+$/.test(r.book.position || "")
							? Number(r.latest) - Number(r.book.position)
							: null;
					return (
						<div key={r.key} className={first ? "reportGroup" : "extraSource"}>
							{missing && (
								<h2>{t("No chapter reported", "Belum ada laporan bab")}</h2>
							)}
							<div
								className="releaseLine"
								key={r.key}
								data-release-url={r.source.url}
								data-release-id={r.book.id}
								data-release-title={r.book.title}
								data-release-edition={r.source.edition}
							>
								<div>
									{first && (
										<button
											type="button"
											className="releaseTitle"
											onClick={() => open(r.book)}
										>
											{cover(r.book)}
											{r.book.title}
										</button>
									)}
									<small>
										{[
											...new Set([
												new URL(r.source.url).hostname,
												r.source.edition,
												r.book.position && r.book.scope === r.source.edition
													? t("Reading ", "Dibaca ") + r.book.position
													: "",
												r.language?.toUpperCase(),
											]),
										]
											.filter(Boolean)
											.join(" · ")}
									</small>
								</div>
								<div>
									<a href={r.url} target="_blank" rel="noreferrer">
										{r.latest
											? t("Latest Ch. ", "Bab terbaru ") + r.latest
											: t("Open source", "Buka sumber")}{" "}
										<ArrowUpRight size={15} />
									</a>
									<small>
										{[
											diff !== null
												? "+" + diff
												: r.ahead
													? t("Ahead", "Lebih baru")
													: "",
											r.latest && r.url === r.source.url
												? t("Opens series", "Buka seri")
												: "",
											r.observed?.slice(0, 10),
										]
											.filter(Boolean)
											.join(" · ")}
									</small>
								</div>
								{r.latest && (
									<button
										type="button"
										aria-pressed={read.has(r.key)}
										onClick={() => toggle(r.key)}
									>
										{read.has(r.key) ? (
											<>
												<Check />
												{t("Seen", "Dilihat")}
											</>
										) : (
											t("Mark seen", "Tandai dilihat")
										)}
									</button>
								)}
								{comparison?.data?.checked && (
									<small className="crossReport">
										{t("Last check", "Cek terakhir")} ·{" "}
										{comparison.lang.toUpperCase()}{" "}
										{comparison.data.latest
											? "Ch. " + comparison.data.latest
											: "—"}{" "}
										· {summary(comparison.data, t)}
									</small>
								)}
								{
									<MangaCheck
										onReport={(l, d) => record(r, l, d)}
										book={r.book}
										source={r.source}
										language={comparison?.lang || r.language}
										t={t}
										review={review}
										generation={generation}
									/>
								}
							</div>
						</div>
					);
				})}
		</div>
	);
}
