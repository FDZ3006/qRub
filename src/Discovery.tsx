import { ImageOff } from "lucide-react";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import type { Discovery } from "../server/discovery.ts";
import type { view } from "../server/service.ts";
type Book = ReturnType<typeof view>["books"][number];
type Dex = ReturnType<Discovery["view"]>;
type Props = {
	dex: Dex;
	t: (en: string, id?: string) => string;
	save: (msg: Record<string, unknown>, b?: Book) => void;
};
export const Online = createContext<Dex | undefined>(undefined);
let chain = Promise.resolve();
export function Thumbnail({
	id,
	value,
	status,
}: {
	id: string;
	value?: string;
	status?: (s: string) => void;
}) {
	const dex = useContext(Online);
	const active =
		dex?.mode === "all" || (dex?.mode === "trial" && dex.ids.includes(id));
	const ref = useRef<HTMLSpanElement>(null);
	const [src, set] = useState("");
	const [failed, fail] = useState(false);
	useEffect(
		() =>
			status?.(!active ? "off" : failed ? "failed" : src ? "ready" : "loading"),
		[active, failed, src, status],
	);
	useEffect(() => {
		set("");
		fail(false);
		if (!active) return;
		let stopped = false,
			url = "";
		const observer = new IntersectionObserver((entries) => {
			if (!entries.some((e) => e.isIntersecting)) return;
			observer.disconnect();
			chain = chain
				.then(async () => {
					if (stopped) return;
					for (let i = 0; i < 3; i++) {
						const r = await fetch("/api", {
							method: "POST",
							headers: { "X-qrub": "1" },
							body: JSON.stringify({ action: "dexImage", id, value }),
						});
						if (r.ok) {
							const bytes = await r.blob();
							if (!stopped) {
								url = URL.createObjectURL(bytes);
								set(url);
							}
							break;
						}
						if ((await r.json()).error !== "wait") break;
						await new Promise((r) => setTimeout(r, 850));
						if (stopped) return;
					}
					if (!url && !stopped) fail(true);
					await new Promise((r) => setTimeout(r, 850));
				})
				.catch(() => {
					if (!stopped) fail(true);
				});
		});
		if (ref.current) observer.observe(ref.current);
		return () => {
			stopped = true;
			observer.disconnect();
			if (url) URL.revokeObjectURL(url);
		};
	}, [active, id, value]);
	return (
		<span className="thumbnail" ref={ref}>
			{active &&
				(src && !failed ? (
					<img src={src} onError={() => fail(true)} alt="MangaDex" />
				) : failed ? (
					<ImageOff />
				) : (
					"…"
				))}
		</span>
	);
}
function reason(s: string, t: Props["t"]) {
	switch (s) {
		case "review":
			return t("Verify title and edition", "Periksa judul dan edisi");
		case "rate":
			return t(
				"Rate limited. Retry later.",
				"Batas permintaan. Coba lagi nanti.",
			);
		case "metadata":
			return t(
				"Missing cover data. Try a file.",
				"Data sampul kurang. Coba unggah.",
			);
		case "network":
			return t(
				"Connection or provider error. Retry.",
				"Koneksi atau layanan gagal. Coba lagi.",
			);
		case "empty":
			return t(
				"No safe result. Check title.",
				"Tidak ada hasil aman. Cek judul.",
			);
		default:
			return t(s);
	}
}
export function Enrich({
	dex,
	t,
	save,
	books,
	detail,
	demo,
}: Props & {
	books: Book[];
	detail: (b: Book, v: string) => void;
	demo: boolean;
}) {
	const [ids, select] = useState<string[]>(dex.ids);
	const [query, search] = useState("");
	const titles = new Map(books.map((v) => [v.id, v]));
	const entries = dex.entries.filter((e) => titles.has(e.id));
	const jobs = entries.filter((e) => !["queued", "ready"].includes(e.status));
	const matches = books.filter((b) =>
		b.cover.ref?.startsWith("https://uploads.mangadex.org/"),
	);
	return (
		<section>
			<h2>
				<a href="https://mangadex.org/" target="_blank" rel="noreferrer">
					MangaDex ↗
				</a>{" "}
				·{" "}
				{dex.mode === "trial"
					? t("Trial", "Uji coba")
					: dex.mode === "all"
						? t("All", "Semua")
						: t(dex.mode)}
			</h2>
			<p>
				{t(
					"Opt in to send eligible titles or MangaDex IDs, then cover IDs to MangaDex. Your IP is visible. Aliases are compared locally. Safe results only. Images need a connection and stay in memory. Trial replaces the previous selection.",
					"Jika diaktifkan, qRub mengirim judul yang memenuhi syarat atau ID MangaDex, lalu ID sampul ke MangaDex. IP terlihat. Alias dicocokkan lokal. Hanya hasil kategori aman. Gambar perlu koneksi dan hanya di memori. Uji coba menggantikan pilihan sebelumnya.",
				)}
			</p>
			{demo ? (
				<p>
					Demo ·{" "}
					{t("Online requests disabled", "Permintaan online dinonaktifkan")}
				</p>
			) : (
				<>
					<details>
						<summary>
							{t("Try selected titles first", "Coba judul pilihan dulu")} (
							{ids.length}/5)
						</summary>
						<input
							type="search"
							placeholder={t("Find a title", "Cari judul")}
							value={query}
							onChange={(e) => search(e.target.value)}
						/>
						<div className="choices">
							{entries
								.filter((e) =>
									titles
										.get(e.id)
										?.title.toLowerCase()
										.includes(query.toLowerCase()),
								)
								.map(({ id }) => (
									<label key={id} className="check">
										<input
											type="checkbox"
											disabled={ids.length >= 5 && !ids.includes(id)}
											checked={ids.includes(id)}
											onChange={() =>
												select(
													ids.includes(id)
														? ids.filter((v) => v !== id)
														: [...ids, id],
												)
											}
										/>
										{titles.get(id)?.title}
									</label>
								))}
						</div>
						<button
							type="button"
							className="primary"
							disabled={!ids.length}
							onClick={() => save({ action: "dexMode", value: "trial", ids })}
						>
							{t("Allow selected", "Izinkan pilihan")}
						</button>
					</details>
					<div className="row">
						{dex.mode === "paused" && dex.ids.length > 0 && (
							<button
								type="button"
								onClick={() =>
									save({ action: "dexMode", value: "trial", ids: dex.ids })
								}
							>
								{t("Resume trial", "Lanjutkan uji coba")}
							</button>
						)}
						{["all", "paused", "off"].map((v) => (
							<button
								type="button"
								key={v}
								disabled={dex.mode === v}
								onClick={() => {
									if (
										v !== "all" ||
										confirm(
											t(
												"Allow MangaDex for all eligible existing and future titles?",
												"Izinkan MangaDex untuk semua judul lama dan baru yang memenuhi syarat?",
											),
										)
									)
										save({ action: "dexMode", value: v });
								}}
							>
								{v === "all"
									? t(
											"Enrich existing and new titles",
											"Lengkapi koleksi lama dan baru",
										)
									: v === "paused"
										? t("Pause", "Jeda")
										: t("Disable", "Nonaktifkan")}
							</button>
						))}
					</div>
				</>
			)}
			<p>
				{t("queued")} {entries.filter((e) => e.status === "queued").length} ·{" "}
				{t("review")} {jobs.length} · {t("matched")} {matches.length}
			</p>
			{dex.until > Date.now() && (
				<p>
					{t("Wait until", "Tunggu hingga")}{" "}
					{new Date(dex.until).toLocaleTimeString()}
				</p>
			)}
			{!!jobs.length && (
				<div className="choices">
					{jobs.map((j) => (
						<button
							type="button"
							key={j.id}
							onClick={() => {
								const b = titles.get(j.id);
								if (b) detail(b, "cover");
							}}
						>
							{titles.get(j.id)?.title} · {reason(j.status, t)}
						</button>
					))}
				</div>
			)}
		</section>
	);
}
export function Candidates({ dex, b, t, save }: Props & { b: Book }) {
	const job = dex.entries.find((v) => v.id === b.id);
	return (
		<>
			<p>
				MangaDex ·{" "}
				{job
					? reason(job.status, t)
					: b.cover.ref?.startsWith("https://uploads.mangadex.org/")
						? t("matched")
						: t("Unavailable", "Tidak tersedia")}
			</p>
			{job?.options.map((o) => (
				<div className="candidate" key={o.id}>
					<div className="jacket">
						<Thumbnail id={b.id} value={o.id} />
					</div>
					<div>
						<a
							href={"https://mangadex.org/title/" + o.id}
							rel="noreferrer"
							target="_blank"
						>
							{o.title} ↗
						</a>
						<p>
							{o.language} · {o.year ?? "—"} ·{" "}
							{o.format === "comic"
								? t("Comic", "Komik")
								: t("Other", "Lainnya")}
						</p>
						<button
							type="button"
							onClick={() => save({ action: "dexPick", value: o.id }, b)}
						>
							{t("Choose and lock", "Pilih dan kunci")}
						</button>
					</div>
				</div>
			))}
			{job && job.status !== "ready" && job.status !== "queued" && (
				<button type="button" onClick={() => save({ action: "dexRetry" }, b)}>
					{t("Requeue", "Antrekan ulang")}
				</button>
			)}
			{job?.options.length ? (
				<p>
					{t(
						"If an image fails, check your connection or retry later.",
						"Jika gambar gagal dimuat, cek jaringan atau coba lagi nanti.",
					)}
				</p>
			) : null}
		</>
	);
}
