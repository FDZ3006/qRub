import { useEffect, useRef, useState } from "react";
import { checkQueue, retryDelay, type Progress } from "./checkQueue.ts";
import { desktop, profile } from "./runtime.ts";
import {
	dexId,
	cachedReport,
	checkKey,
	checkError,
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
	retain,
	all,
	shown,
	t,
	generation,
	review,
	record,
}: {
	retain: () => void;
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
	const limits = useRef({ until: 0 });
	const ref = useRef<AbortController | null>(null);
	const [remaining, resume] = useState<Row[]>([]);
	const [progress, display] = useState<Progress>();
	const [finished, finish] = useState(0);
	useEffect(() => {
		const abort = () => ref.current?.abort();
		const events = ["qrub-locked", "qrub-signout", "offline", "pagehide"];
		for (const event of events) window.addEventListener(event, abort);
		return () => {
			abort();
			for (const event of events) window.removeEventListener(event, abort);
		};
	}, []);
	const unique = (list: Row[]) =>
		Array.from(new Map(list.map((r) => [sourceKey(r), r])).values());
	const supported = (r: Row) => eligible(r.source.url, lang);
	const available = unique(all).filter(supported);
	const filtered = unique(shown).filter(supported);
	const current = new Map(available.map((row) => [sourceKey(row), row]));
	const visible = items.flatMap((item) => {
		const row = current.get(sourceKey(item.row));
		return row ? [{ ...item, row }] : [];
	});
	const unresolved = remaining.filter((row) => current.has(sourceKey(row)));
	const failure = visible.filter((x) => x.error);
	const ready = visible.filter(
		(x): x is Item & { data: Report } => !!(x.data?.latest || x.data?.cover),
	);
	const seen = new Set<string>();
	const proposals = ready.filter(
		({ row }) => !seen.has(row.book.id) && seen.add(row.book.id),
	);
	function request(list: Row[]) {
		plan(list);
		say("");
	}
	async function start(list = pending) {
		if (ref.current || busy) return;
		const controller = new AbortController();
		ref.current = controller;
		const owner = profile;
		const targets = list.filter((r) => current.has(sourceKey(r)));
		const keys = new Set(targets.map(sourceKey));
		const deferred = unresolved.filter((row) => !keys.has(sourceKey(row)));
		const completed = new Map(
			visible.map((item) => [sourceKey(item.row), item]),
		);
		retain();
		wait(true);
		say("");
		plan([]);
		resume([]);
		finish(0);
		try {
			const result = await checkQueue<Row, Report>(targets, {
				signal: controller.signal,
				valid: () =>
					profile === owner && !document.documentElement.dataset.paused,
				spacing: desktop ? 1800 : 3450,
				key: (r) => checkKey(r.source.url, lang, generation),
				title: (r) => r.book.title,
				cached: (r) => cachedReport(r.source.url, lang, generation),
				lookup: async (r) => {
					if (!navigator.onLine) throw Error("offline");
					return lookup(r.source.url, lang, generation, controller.signal);
				},
				limits: limits.current,
				cooldown: (data) => (data.retryAfter ? retryDelay(data.retryAfter) : 0),
				progress: display,
				report: (row, report) => {
					if ("data" in report) record(row, lang, report.data);
					completed.set(sourceKey(row), { row, lang, ...report });
					set([...completed.values()]);
				},
			});
			finish(targets.length - result.remaining.length);
			resume([...result.remaining, ...deferred]);
			if (result.reason)
				say(
					!navigator.onLine
						? checkError("offline", t)
						: result.reason === "stopped"
							? t(
									"Stopped. Completed checks kept.",
									"Dihentikan. Hasil selesai tetap tersedia.",
								)
							: checkError(result.reason, t),
				);
		} finally {
			ref.current = null;
			display(undefined);
			wait(false);
		}
	}
	async function stage() {
		stageBusy(true);
		wait(true);
		try {
			await stageReports(
				generation,
				proposals.slice(0, 200).map((x) => prepare(x.row, x.lang, x.data)),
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
				{busy && !staging
					? " · " + t("Checking…", "Memeriksa…")
					: finished > 0
						? " · " + finished + " " + t("checked", "diperiksa")
						: ""}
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
							resume([]);
							finish(0);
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
							{r.book.title} ·{" "}
							{Array.from(
								new Set([new URL(r.source.url).hostname, r.source.edition]),
							).join(" · ")}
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
							·{" "}
							{t(
								"Keep this tab open. You can visit other pages in qRub.",
								"Biarkan tab ini terbuka. Kamu bisa membuka halaman lain di qRub.",
							)}
						</small>
						<button type="button" className="primary" onClick={() => start()}>
							{t("Start checks", "Mulai periksa")}
						</button>
					</div>
				)}
			</fieldset>
			<div role="status">
				{message}
				{progress && (
					<div className="checkProgress">
						<progress
							max={progress.total}
							value={progress.completed}
							aria-label={t("Checks completed", "Selesai")}
						/>
						<strong>
							{progress.completed}/{progress.total} · ~{progress.seconds}{" "}
							{t("s left", "dtk lagi")}
						</strong>
						<span>
							{progress.reason === "rate"
								? t(
										"Waiting for rate limit reset…",
										"Menunggu batas permintaan direset…",
									)
								: progress.title}
						</span>
					</div>
				)}
			</div>
			{!busy && unresolved.length > 0 && (
				<button type="button" onClick={() => start(unresolved)}>
					{t("Resume checks", "Lanjutkan pemeriksaan")} ({unresolved.length})
				</button>
			)}
			{busy && !staging && (
				<button type="button" onClick={() => ref.current?.abort()}>
					{t("Cancel checks", "Batalkan pemeriksaan")}
				</button>
			)}
			{!!visible.length && (
				<>
					<div className="row">
						{visible.length} {t("results", "hasil")} · {failure.length}{" "}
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
						{visible.map(({ row: r, data: d, error }) => (
							<p key={sourceKey(r)}>
								<strong>{r.book.title}</strong>
								<span>
									{error
										? checkError(error, t)
										: d?.latest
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
											: t("No numbered chapter", "Tanpa nomor bab")}{" "}
								</span>
								<small>{d && summary(d, t)}</small>
							</p>
						))}
					</div>
				</>
			)}
		</details>
	);
}
