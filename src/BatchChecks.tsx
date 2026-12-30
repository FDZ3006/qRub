import { useEffect, useRef, useState } from "react";
import { checkQueue, retryDelay, type Progress } from "./checkQueue.ts";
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
	const { begin, stop, waiting, installed, allowed } = useCompanionChecks(
		generation,
		report,
	);
	const left = waiting.reduce((n, s) => n + s.count, 0);
	const [total, totalChecks] = useState(0);
	const [directCount, setDirectCount] = useState(0);
	const [directLeft, markDirectLeft] = useState(0);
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
	const failure = visible.filter((x) => x.error);
	const ready = visible.filter(
		(x): x is Item & { data: Report } => !!(x.data?.latest || x.data?.cover),
	);
	const seen = new Set<string>();
	const proposals = ready.filter(
		({ row }) => !seen.has(row.book.id) && seen.add(row.book.id),
	);
	const [retrying, retry] = useState(false);
	function request(list: Row[], failed = false) {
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
		totalChecks(targets.length);
		setDirectCount(local.length);
		markDirectLeft(local.length);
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

			markDirectLeft(result.remaining.length);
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
				proposals.slice(0, 200).map((x) => prepare(x.row, x.lang, x.data)),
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
						? " · " + visible.length + " " + t("checked", "diperiksa")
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
				<br />
				{unique(all).length - available.length - wrongLanguage}{" "}
				{t("unsupported links or sites", "tautan atau situs belum didukung")}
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
								t(
									"Approve each site in the popup.",
									"Setujui tiap situs di popup.",
								)}
				</p>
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
			<div role="status">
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
				{(left > 0 || (progress && total > progress.total)) && (
					<strong>
						{Math.max(
							0,
							total -
								left -
								(progress
									? progress.total - progress.completed
									: busy
										? directCount
										: directLeft),
						)}
						/{total} · {t("Combined", "Gabungan")}
					</strong>
				)}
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
			{!!left && (
				<div className="companionQueue" role="status">
					<strong>
						Companion ·{" "}
						{t(
							"Open the popup on this tab to start or continue",
							"Buka popup di sini untuk mulai atau lanjut",
						)}
					</strong>
					{waiting.map((s) => (
						<div key={s.origin}>
							{new URL(s.origin).hostname} · {s.count} ·{" "}
							{!allowed
								? t(
										"Open Companion to check access",
										"Buka Companion untuk memeriksa izin",
									)
								: allowed.includes(s.origin)
									? t("Ready", "Siap")
									: t("Site permission needed", "Perlu izin situs")}
						</div>
					))}
					<small>
						{t(
							"Keep the popup open. Cancel to pause. Resume checks starts a fresh queue for any unfinished sites.",
							"Biarkan popup terbuka. Batalkan untuk menjeda. Lanjutkan pemeriksaan untuk situs yang belum selesai.",
						)}
					</small>
				</div>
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
						{visible.length} {t("results", "hasil")} · {failure.length}{" "}
						{t("failed or paused", "gagal atau ditunda")}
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
							disabled={busy || !ready.length}
							onClick={() => {
								if (left) cancel();
								void stage();
							}}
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
