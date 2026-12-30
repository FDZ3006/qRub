import { useEffect, useRef, useState } from "react";
import {
	reviewBatch,
	checkQueue,
	retryDelay,
	type Progress,
} from "./checkQueue.ts";
import { useCompanionChecks } from "./useCompanionChecks.ts";
import { desktop, profile } from "./runtime.ts";
import {
	dexId,
	companionRoute,
	cachedReport,
	checkKey,
	checkError,
	eligible,
	langs,
	lookup,
	prepare,
	stageReports,
	reviewProblem,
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
	const [prior, showPrior] = useState(false);
	const [message, say] = useState("");
	const limits = useRef({ until: 0 });
	const ref = useRef<AbortController | null>(null);
	const [remaining, resume] = useState<Row[]>([]);
	const [progress, display] = useState<Progress>();

	const unique = (list: Row[]) =>
		Array.from(new Map(list.map((r) => [sourceKey(r), r])).values());
	const direct = (r: Row) => eligible(r.source.url, lang);
	const supported = (r: Row) =>
		direct(r) || (!desktop && !!companionRoute(r.source.url, lang));
	function report(row: Row, result: { data: Report } | { error: string }) {
		if ("data" in result) record(row, lang, result.data);
		set((prev) => [
			...prev.filter((i) => sourceKey(i.row) !== sourceKey(row)),
			{ row, lang, ...result },
		]);
	}
	const { begin, stop, waiting, installed, allowed, running } =
		useCompanionChecks(generation, report);
	const left = waiting.reduce((n, s) => n + s.count, 0);
	const [total, totalChecks] = useState(0);
	const [paused, hold] = useState<Row[]>([]);
	useEffect(() => {
		const abort = () => {
			ref.current?.abort();
			const rows = stop();
			if (rows.length) hold((prev) => [...prev, ...rows]);
		};
		const events = ["qrub-locked", "qrub-signout", "offline", "pagehide"];
		for (const event of events) window.addEventListener(event, abort);
		return () => {
			abort();
			for (const event of events) window.removeEventListener(event, abort);
		};
	}, [stop]);
	const combined = [...remaining, ...paused];
	function cancel() {
		ref.current?.abort();
		say(
			t(
				"Stopped. Completed checks kept.",
				"Dihentikan. Hasil selesai tetap tersedia.",
			),
		);
		const stopRows = stop();
		hold((prev) => [...prev, ...stopRows]);
	}

	const available = unique(all).filter(supported);
	const routes = pending.length ? pending : available;
	const automatic = routes.filter(direct).length;
	const groups = new Map<string, number>();
	for (const r of routes)
		if (!direct(r)) {
			const host = new URL(r.source.url).hostname;
			groups.set(host, (groups.get(host) ?? 0) + 1);
		}
	const wrongLanguage =
		lang === "en"
			? 0
			: unique(all).filter(
					(r) =>
						!supported(r) &&
						/^https:\/\/(?:www\.)?mgeko\.cc\//.test(r.source.url) &&
						companionRoute(r.source.url, "en"),
				).length;
	const filtered = unique(shown).filter(supported);
	const current = new Map(available.map((row) => [sourceKey(row), row]));
	const visible = items.flatMap((item) => {
		const row = current.get(sourceKey(item.row));
		return row ? [{ ...item, row }] : [];
	});
	const unresolved = combined.filter((row) => current.has(sourceKey(row)));
	const failure = visible.filter(
		(x) =>
			x.error &&
			x.error !== "paused" &&
			x.error !== "skipped" &&
			x.error !== "expired",
	);
	const skipped = unique(all).filter((r) => !supported(r));
	const autoSites =
		installed.localeCompare("0.9.5", "en", { numeric: true }) >= 0;
	const deferredSites = visible.filter(
		(x) =>
			x.error === "paused" || x.error === "skipped" || x.error === "expired",
	);
	const pausedByHost = new Map<string, number>();
	for (const { row } of deferredSites) {
		const host = new URL(row.source.url).hostname;
		pausedByHost.set(host, (pausedByHost.get(host) ?? 0) + 1);
	}
	const problems = new Map<string, string>();
	for (const x of failure)
		if (x.error) problems.set(new URL(x.row.source.url).hostname, x.error);
	const checking = !!left || busy;
	const done = visible.length - deferredSites.length;
	const noChapter = visible.filter((x) => x.data && !x.data.latest).length;
	const ready = visible.filter(
		(x): x is Item & { data: Report } => !!(x.data?.latest || x.data?.cover),
	);
	const proposals = reviewBatch(ready);
	const [retrying, retry] = useState(false);
	function request(list: Row[], failed = false) {
		showPrior(false);
		retry(failed);
		plan(list);
		say("");
	}
	async function start(list = pending, continuing = retrying) {
		if (ref.current || busy) return;
		const controller = new AbortController();
		ref.current = controller;
		const owner = profile;
		const targets = list.flatMap((r) => current.get(sourceKey(r)) ?? []);
		const keys = new Set(targets.map(sourceKey));
		const deferred = continuing
			? unresolved.filter((row) => !keys.has(sourceKey(row)))
			: [];
		// Keep completed results on resume or retry. A fresh selection has its own review.
		set((old) =>
			continuing ? old.filter((x) => !keys.has(sourceKey(x.row))) : [],
		);
		retry(false);
		const local = targets.filter(direct);
		hold([]);
		totalChecks(
			targets.length +
				(continuing
					? visible.filter((x) => !keys.has(sourceKey(x.row))).length +
						deferred.length
					: 0),
		);
		begin(
			targets.filter((r) => !direct(r)),
			lang,
		);
		retain();
		wait(true);
		say("");
		plan([]);
		resume([]);

		try {
			const result = await checkQueue<Row, Report>(local, {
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
				report,
			});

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
		showPrior(false);
		say("");
		stageBusy(true);
		wait(true);
		try {
			await stageReports(
				generation,
				proposals.map((x) => prepare(x.row, x.lang, x.data)),
			);
			review();
		} catch (error) {
			showPrior(error instanceof Error && error.message === "pendingReview");
			say(reviewProblem(error, t));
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
				{(busy || !!left) && !staging
					? " · " + t("Checking…", "Memeriksa…")
					: visible.length > 0
						? " · " + done + " " + t("checked", "diperiksa")
						: ""}
			</summary>
			<p>
				{pending.length > 0 && t("Selected routes · ", "Jalur pilihan · ")}
				{t("Direct", "Langsung")} · {automatic}{" "}
				{desktop ? "(MangaDex, Mgeko EN, Ikiru, Flame Comics)" : "(MangaDex)"}
				{groups.size > 0 && (
					<>
						{" "}
						· Companion · {routes.length - automatic} (
						{Array.from(groups, ([k, n]) => k + " × " + n).join(", ")})
					</>
				)}
				{wrongLanguage > 0 &&
					" · " + wrongLanguage + " Mgeko " + t("(EN only)", "(hanya EN)")}
			</p>
			{groups.size > 0 && (
				<p>
					{!installed
						? t(
								"Open Companion 0.9.4+ on this tab to connect, or install it from Settings. Direct checks work without it.",
								"Buka Companion 0.9.4+ di tab ini atau pasang dari Pengaturan. Pemeriksaan langsung tetap berjalan tanpa ekstensi.",
							)
						: installed.localeCompare("0.9.4", "en", { numeric: true }) < 0
							? t(
									"Update Companion in Settings. Direct checks still work.",
									"Perbarui Companion di Pengaturan. Pemeriksaan langsung tetap berjalan.",
								)
							: "Companion " +
								installed +
								" · " +
								(autoSites
									? t(
											"Start once in the popup, then keep this tab open.",
											"Mulai sekali dari popup, lalu biarkan tab ini terbuka.",
										)
									: t(
											"Approve each site in the popup and keep it open.",
											"Setujui tiap situs dan biarkan popup terbuka.",
										))}
				</p>
			)}
			{!!skipped.length && (
				<details>
					<summary>
						{t("Skipped", "Dilewati")} ({skipped.length})
					</summary>
					<div className="batchList">
						{skipped.map((r) => (
							<p key={sourceKey(r)}>
								{r.book.title} · {new URL(r.source.url).hostname}
								<small>
									{companionRoute(r.source.url, "en")
										? desktop &&
											!(
												wrongLanguage &&
												/mgeko\.cc$/.test(new URL(r.source.url).hostname)
											)
											? t("Unavailable on Desktop", "Belum tersedia di Desktop")
											: t("English only", "Hanya bahasa Inggris")
										: t(
												"Unsupported link. Check the public series URL.",
												"Tautan belum didukung. Periksa URL publik seri.",
											)}
								</small>
							</p>
						))}
					</div>
				</details>
			)}
			<fieldset disabled={busy || !!left}>
				<div className="row">
					<select
						aria-label={t("Preferred language", "Bahasa utama")}
						value={lang}
						onChange={(e) => {
							choose(e.target.value);
							hold([]);
							totalChecks(0);
							try {
								localStorage.setItem(preference, e.target.value);
							} catch {}
							plan([]);
							select([]);
							set([]);
							resume([]);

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
				<details className="chooseSources">
					<summary>
						{t("Choose individual sources", "Pilih sumber satu per satu")} (
						{filtered.length})
					</summary>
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
				</details>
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
						{automatic > 0 && groups.size > 0 && (
							<button
								type="button"
								onClick={() => start(pending.filter(direct))}
							>
								{t("Direct only", "Langsung saja")} ({automatic})
							</button>
						)}
					</div>
				)}
			</fieldset>
			<div role="status" className="batchStatus">
				{message}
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
				{total > 0 && (
					<div className="checkProgress">
						<progress
							max={total}
							value={done}
							aria-label={t("Checks completed", "Selesai")}
						/>
						<strong>
							{done}/{total} · {t("Checked", "Diperiksa")} ·{" "}
							{done - failure.length - noChapter}{" "}
							{t("with chapters", "dengan bab")} · {noChapter}{" "}
							{t("without a chapter", "tanpa bab")}
						</strong>
						{progress && (
							<span>
								{progress.reason === "rate"
									? t(
											"Waiting for rate limit reset…",
											"Menunggu batas permintaan direset…",
										)
									: progress.title}
								{total === progress.total && " · ~" + progress.seconds + " s"}
							</span>
						)}
						{Array.from(pausedByHost, ([host, n]) => (
							<span key={"paused-" + host}>
								{host} · {n} {t("not checked", "belum diperiksa")}
							</span>
						))}
						{Array.from(problems, ([host, code]) => (
							<span key={host}>
								{host} · {checkError(code, t)}
							</span>
						))}
					</div>
				)}
			</div>
			{!!left && (
				<div className="companionQueue" role="status">
					<strong>
						Companion ·{" "}
						{running && autoSites
							? t(
									"Running in this tab. You can close the popup.",
									"Berjalan di tab ini. Popup boleh ditutup.",
								)
							: t(
									"Open the popup on this tab to start or continue",
									"Buka popup di sini untuk mulai atau lanjut",
								)}
					</strong>
					{waiting.map((s) => (
						<div key={s.origin}>
							{new URL(s.origin).hostname} · {s.count} ·{" "}
							{running === s.origin
								? t("Checking…", "Memeriksa…")
								: !allowed
									? t("Waiting for Companion", "Menunggu Companion")
									: allowed.includes(s.origin)
										? t("Ready", "Siap")
										: t("Awaiting approval", "Menunggu izin")}
						</div>
					))}
				</div>
			)}
			{!!deferredSites.length && (
				<button
					type="button"
					disabled={checking}
					onClick={() =>
						request(
							deferredSites.map((x) => x.row),
							true,
						)
					}
				>
					{t("Resume paused sites", "Lanjutkan situs dijeda")} (
					{deferredSites.length})
				</button>
			)}
			{!busy && !left && unresolved.length > 0 && (
				<button type="button" onClick={() => start(unresolved, true)}>
					{t("Resume checks", "Lanjutkan pemeriksaan")} ({unresolved.length})
				</button>
			)}
			{(busy || !!left) && !staging && (
				<button type="button" onClick={cancel}>
					{t("Cancel checks", "Batalkan pemeriksaan")}
				</button>
			)}
			{!!visible.length && (
				<>
					<div className="row">
						{done} {t("results", "hasil")} · {failure.length}{" "}
						{t("failed", "gagal")}
						{!!failure.length && (
							<button
								type="button"
								disabled={busy || !!left}
								onClick={() =>
									request(
										failure.map((x) => x.row),
										true,
									)
								}
							>
								{t("Retry failed", "Coba ulang")}
							</button>
						)}
						<button
							type="button"
							className="primary"
							disabled={checking || !ready.length}
							onClick={stage}
						>
							{t("Review results", "Tinjau hasil")} ({proposals.length})
						</button>
					</div>
					{checking && !staging && (
						<small>
							{t(
								"Cancel checks to review completed results now.",
								"Batalkan pemeriksaan untuk meninjau hasil yang sudah ada.",
							)}
						</small>
					)}
					{!ready.length && !checking && (
						<small>
							{t(
								"No new chapter or cover to review.",
								"Tidak ada bab atau sampul untuk ditinjau.",
							)}
						</small>
					)}
					{ready.length !== proposals.length && (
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
								<small>
									{new URL(r.source.url).hostname} ·{" "}
									{direct(r) ? t("Direct", "Langsung") : "Companion"} ·{" "}
									{lang.toUpperCase()}
								</small>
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
