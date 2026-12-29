import { useEffect, useRef, useState } from "react";
import { desktop } from "./runtime.ts";
import {
	dexId,
	eligible,
	langs,
	lookup,
	prepare,
	stageReports,
	type Row,
	type Report,
} from "./sourceChecks.ts";
type T = (a: string, b: string) => string;
export const sourceKey = (r: Row) =>
	JSON.stringify([r.book.id, r.source.id, r.source.url, r.source.edition]);
export function summary(data: Report, t: T) {
	const h = data.highest;
	return [
		h
			? t("Highest observed", "Tertinggi teramati") +
				" · " +
				h.language.toUpperCase() +
				" Ch. " +
				h.latest
			: "",
		data.partial
			? t("Comparison unavailable", "Perbandingan belum tersedia")
			: "",
		data.checked ? new Date(data.checked).toLocaleString() : "",
	]
		.filter(Boolean)
		.join(" · ");
}
type Item = { row: Row; lang: string; data?: Report; error?: string };
export function BatchChecks({
	all,
	shown,
	t,
	generation,
	review,
	record,
}: {
	all: Row[];
	shown: Row[];
	t: T;
	generation: string;
	review: () => void;
	record: (r: Row, l: string, d: Report) => void;
}) {
	const preference = "qrub-language:" + generation;
	const [lang, choose] = useState(() => {
		try {
			const value = localStorage.getItem(preference);
			if (value && Object.hasOwn(langs, value)) return value;
		} catch {}
		return "en";
	});
	const [selected, select] = useState<string[]>([]);
	const [items, set] = useState<Item[]>([]);
	const [pending, plan] = useState<Row[]>([]);
	const [busy, wait] = useState(false);
	const [staging, stageBusy] = useState(false);
	const [message, say] = useState("");
	const ref = useRef<AbortController | null>(null);
	useEffect(() => () => ref.current?.abort(), []);
	const unique = (list: Row[]) =>
		Array.from(new Map(list.map((r) => [sourceKey(r), r])).values());
	const supported = (r: Row) => eligible(r.source.url, lang);
	const available = unique(all).filter(supported);
	const filtered = unique(shown).filter(supported);
	const failure = items.filter((x) => x.error);
	const ready = items.filter((x) => x.data?.latest || x.data?.cover);
	const seen = new Set<string>();
	const proposals = ready.filter(
		({ row }) => !seen.has(row.book.id) && seen.add(row.book.id),
	);
	function request(list: Row[]) {
		plan(list);
		say("");
	}
	async function start() {
		const controller = new AbortController();
		ref.current = controller;
		const { signal } = controller;
		const targets = pending;
		const keys = new Set(targets.map(sourceKey));
		const done = items.filter((x) => !keys.has(sourceKey(x.row)));
		set([...done]);
		wait(true);
		say("");
		for (const [i, row] of targets.entries()) {
			if (i)
				await new Promise<void>((resolve) => {
					const finish = () => {
						clearTimeout(timer);
						signal.removeEventListener("abort", finish);
						resolve();
					};
					const timer = setTimeout(finish, desktop ? 1800 : 10200);
					signal.addEventListener("abort", finish);
				});
			if (signal.aborted) break;
			say(i + 1 + " / " + targets.length + " · " + row.book.title);
			try {
				const data = await lookup(row.source.url, lang, signal);
				if (signal.aborted) break;
				record(row, lang, data);
				done.push({ row, lang, data });
			} catch (e) {
				if (signal.aborted) break;
				const error = e instanceof Error ? e.message : String(e);
				done.push({ row, lang, error });
				if (error === "rate" || error === "session") {
					done.push(
						...targets
							.slice(i + 1)
							.map((r) => ({ row: r, lang, error: t("Paused", "Ditunda") })),
					);
					break;
				}
			}
			set([...done]);
		}
		set([...done]);
		wait(false);
		plan([]);
		say(
			signal.aborted
				? t(
						"Stopped. Completed checks kept.",
						"Dihentikan. Hasil selesai tetap tersedia.",
					)
				: "",
		);
	}
	async function stage() {
		stageBusy(true);
		wait(true);
		try {
			await stageReports(
				generation,
				proposals.slice(0, 200).map((x) => prepare(x.row, x.lang, x.data!)),
			);
			review();
		} catch {
			say(
				t(
					"Finish pending review first and try again.",
					"Selesaikan tinjauan tertunda lalu coba lagi.",
				),
			);
		} finally {
			stageBusy(false);
			wait(false);
		}
	}
	return (
		<details className="batchChecks">
			<summary>
				{t("Check sources", "Periksa sumber")} · {available.length} /{" "}
				{unique(all).length}
			</summary>
			<p>
				{desktop
					? t(
							"MangaDex, Mgeko (EN), Ikiru and Flame Comics. Other sites need Companion.",
							"MangaDex, Mgeko (EN), Ikiru dan Flame Comics. Situs lain perlu Companion.",
						)
					: t(
							"Check MangaDex here. For other sites, use Companion.",
							"Periksa MangaDex di sini. Gunakan Companion untuk situs lain.",
						)}{" "}
				{unique(all).length - available.length}{" "}
				{t(
					"unsupported for this language or platform",
					"tidak didukung untuk bahasa atau platform ini",
				)}
				.
			</p>
			<fieldset disabled={busy}>
				<div className="row">
					<select
						aria-label={t("Preferred language", "Bahasa utama")}
						value={lang}
						onChange={(e) => {
							choose(e.target.value);
							try {
								localStorage.setItem(preference, e.target.value);
							} catch {}
							plan([]);
							select([]);
							set([]);
							say("");
						}}
					>
						{Object.entries(langs).map(([k, v]) => (
							<option key={k} value={k}>
								{v}
							</option>
						))}
					</select>
					<button
						type="button"
						className="primary"
						disabled={!available.length}
						onClick={() => request(available)}
					>
						{t("Check all", "Periksa semua")}
					</button>
					<button
						type="button"
						disabled={!filtered.length}
						onClick={() => request(filtered)}
					>
						{t("Check filtered", "Periksa hasil filter")} ({filtered.length})
					</button>
					<button
						type="button"
						disabled={!selected.length}
						onClick={() =>
							request(available.filter((r) => selected.includes(sourceKey(r))))
						}
					>
						{t("Check selected", "Periksa pilihan")} ({selected.length})
					</button>
				</div>
				<div className="batchList">
					{filtered.map((r) => (
						<label key={sourceKey(r)}>
							<input
								type="checkbox"
								checked={selected.includes(sourceKey(r))}
								onChange={(e) =>
									select(
										e.target.checked
											? [...selected, sourceKey(r)]
											: selected.filter((k) => k !== sourceKey(r)),
									)
								}
							/>
							{r.book.title} · {new URL(r.source.url).hostname}{" "}
							{r.source.edition}
						</label>
					))}
				</div>
				{pending.length > 0 && (
					<div className="row">
						<small>
							{t("Allow public lookups", "Izinkan pemeriksaan publik")} ·{" "}
							{pending.length} · {lang.toUpperCase()} ·{" "}
							{[
								...new Set(
									pending.map((r) =>
										dexId(r.source.url)
											? "api.mangadex.org"
											: new URL(r.source.url).hostname,
									),
								),
							].join(", ")}{" "}
							· {desktop ? "~2 s" : "~10 s"} / {t("source", "sumber")}
						</small>
						<button type="button" className="primary" onClick={start}>
							{t("Start checks", "Mulai periksa")}
						</button>
					</div>
				)}
			</fieldset>
			<div role="status">{message}</div>
			{busy && !staging && (
				<button type="button" onClick={() => ref.current?.abort()}>
					{t("Cancel checks", "Batalkan pemeriksaan")}
				</button>
			)}
			{!!items.length && (
				<>
					<div className="row">
						{items.length} {t("results", "hasil")} · {failure.length}{" "}
						{t("failed or paused", "gagal atau ditunda")}
						{!!failure.length && (
							<button
								type="button"
								disabled={busy}
								onClick={() => request(failure.map((x) => x.row))}
							>
								{t("Retry failed", "Coba ulang")}
							</button>
						)}
						<button
							type="button"
							className="primary"
							disabled={busy || !ready.length}
							onClick={stage}
						>
							{t("Review results", "Tinjau hasil")} (
							{Math.min(200, proposals.length)})
						</button>
					</div>
					{ready.length !== Math.min(200, proposals.length) && (
						<small>
							{t(
								"Review up to 200 titles, one source per title. Check remaining sources separately.",
								"Tinjau hingga 200 judul, satu sumber per judul. Periksa sisa sumber terpisah.",
							)}
						</small>
					)}
					<div className="batchList">
						{items.map(({ row: r, data: d, error }) => (
							<p key={sourceKey(r)}>
								{r.book.title} ·{" "}
								{error ||
									(d?.latest
										? ((!r.language || r.language === lang) &&
											r.latest === d.latest
												? t("Unchanged", "Tetap")
												: !r.latest || Number(d.latest) > Number(r.latest)
													? t("New", "Baru")
													: t("Reported", "Dilaporkan")) +
											" · " +
											lang.toUpperCase() +
											" Ch. " +
											d.latest
										: t("No numbered chapter", "Tanpa nomor bab"))}{" "}
								{d && summary(d, t)}
							</p>
						))}
					</div>
				</>
			)}
		</details>
	);
}
