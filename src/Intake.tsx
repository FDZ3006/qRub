import { failureCode, saveProblem } from "./saveErrors.ts";
import { beta, run as localReview } from "./runtime.ts";
import { useEffect, useState } from "react";
import type { Intake } from "../server/intake.ts";
import type { Book } from "./domain.ts";
type Report = ReturnType<Intake["review"]>;
type Row = Report["rows"][number];
type Props = {
	books: Book[];
	generation: string;
	t: (s: string, id?: string) => string;
	refresh: () => Promise<unknown>;
	done: () => void;
};
async function request(body: unknown): Promise<Report> {
	if (beta)
		return localReview(
			body as Record<string, unknown>,
			undefined,
			true,
		) as Promise<Report>;
	const res = await fetch("/api/intake", {
		method: "POST",
		headers: { "X-qrub": "1", "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
	const data = await res.json();
	if (!res.ok) throw Error(data.error);
	return data;
}
export function CompanionImport({
	books,
	generation,
	t,
	refresh,
	done,
}: Props) {
	const [readError, readFailed] = useState("");
	const [saved, markSaved] = useState(false);
	const [plan, set] = useState<Report>(),
		[busy, wait] = useState(false),
		[message, say] = useState(""),
		[ratios, setRatios] = useState(false),
		[decisions, pick] = useState<Record<number, string>>({});
	useEffect(() => {
		let live = true;
		request({ op: "read", generation })
			.then((x) => {
				if (live) set(x);
			})
			.catch((e) => {
				if (live) readFailed(failureCode(e));
			});
		return () => {
			live = false;
		};
	}, [generation]);
	const rows = plan?.rows || [],
		safe = rows.filter((p) => p.kind === "new" || p.kind === "update"),
		exceptions = rows.filter(
			(p) => p.kind === "review" || p.kind === "invalid",
		);
	const selected = rows.filter(
		(p) => decisions[p.i] !== "skip" && (safe.includes(p) || !!decisions[p.i]),
	);
	const eligible = selected.filter((p) => p.eligible);
	const added = selected.filter(
		(x) => x.kind === "new" || decisions[x.i] === "separate",
	).length;
	const unchanged = rows.length - safe.length - exceptions.length;
	const undo = plan?.undo.filter((x) => !x.protected) || [];
	async function run(op: string, file?: File) {
		wait(true);
		say("");
		try {
			if (file && file.size > 15e6) throw Error("limit");
			const data = file ? JSON.parse(await file.text()) : undefined;
			const result = await request({
				op,
				data,
				generation,
				token: plan?.token,
				decisions,
				ratios,
			});
			set(result);
			markSaved(op === "apply");
			pick({});
			setRatios(false);
			await refresh();
			if (op === "apply" || op === "undo")
				say(
					op === "apply"
						? t("Saved · ", "Tersimpan · ") + selected.length
						: t("Reverted · ", "Diurungkan · ") + undo.length,
				);
		} catch (e) {
			say(
				e instanceof Error && e.message === "conflict"
					? t(
							"Library changed. Reopen this review.",
							"Koleksi berubah. Buka kembali tinjauan ini.",
						)
					: (saveProblem(failureCode(e), t) ??
							t(
								"Check the connection and choose a standalone qrub-1 backup.",
								"Periksa koneksi dan pilih backup Mandiri qrub-1.",
							)),
			);
		} finally {
			wait(false);
		}
	}
	function detail(p: Row) {
		const owner = books.find((b) => b.id === p.owner);
		return (
			<div className="intakeRow" key={p.i}>
				<b>{p.title}</b>
				<small>
					{[
						p.edition,
						p.ratio,
						p.position && t("Position ", "Posisi ") + p.position,
						p.next && t("Continue ", "Lanjut ") + p.next,
						p.latest && t("Latest ", "Terbaru ") + p.latest,
					]
						.filter(Boolean)
						.join(" · ")}
				</small>
				{p.url && <small>{p.url}</small>}
				{!p.owner && !!p.choices?.length && (
					<small>
						{t(
							"Possible match. Choose Link to keep both sources and the saved reading position.",
							"Kemungkinan seri sama. Pilih Tautkan ke agar kedua sumber dan posisi baca tersimpan.",
						)}
					</small>
				)}
				{p.destination && (
					<small>
						{t("Resume", "Lanjut")} · {p.destination}
					</small>
				)}
				{p.latestUrl && (
					<small>
						{t("Latest", "Terbaru")} · {p.latestUrl}
					</small>
				)}
				{owner && (
					<small>
						{t("Existing", "Sudah ada")} · {owner.title} · {owner.scope} ·{" "}
						{owner.position ?? "-"}
					</small>
				)}
				{p.kind === "invalid" ? (
					t("Invalid entry", "Entri tidak valid")
				) : p.blocked ? (
					t(
						"Protected or conflicting source",
						"Sumber terlindungi atau bertabrakan",
					)
				) : (
					<select
						disabled={busy}
						aria-label={p.title}
						value={decisions[p.i] ?? (p.kind === "review" ? "skip" : "auto")}
						onChange={(e) => pick({ ...decisions, [p.i]: e.target.value })}
					>
						{p.kind !== "review" ? (
							<option value="auto">
								{p.kind === "new"
									? t("Add series", "Tambah seri")
									: t(
											"Add evidence · keep my settings",
											"Tambah bukti · pertahankan setelan",
										)}
							</option>
						) : (
							<>
								{!p.owner && (
									<option value="separate">
										{t("Keep separate", "Pisahkan")}
									</option>
								)}
								{p.choices?.map((id) => (
									<option key={id} value={id}>
										{t("Link to ", "Tautkan ke ")}
										{books.find((x) => x.id === id)?.title}
									</option>
								))}
							</>
						)}
						<option value="skip">{t("Defer", "Tunda")}</option>
					</select>
				)}
			</div>
		);
	}
	return (
		<div className="intake">
			<small>
				{!beta && (
					<>
						{t("Personal candidate", "Kandidat personal")} ·{" "}
						{generation.slice(0, 8)} ·{" "}
					</>
				)}
				{books.length} {t("series", "seri")}
			</small>
			<p role="status">
				{readError
					? (saveProblem(readError, t) ??
						t(
							"Cannot open review. Try reopening it.",
							"Tinjauan gagal dibuka. Coba buka kembali.",
						))
					: message}
			</p>
			{plan &&
				(!rows.length ? (
					<>
						{saved ? (
							<p>
								{t(
									"Import complete. Your library is ready.",
									"Impor selesai. Koleksimu siap dibuka.",
								)}
							</p>
						) : (
							<>
								<p>
									{t(
										"Choose a standalone backup. Preview changes before saving. No pairing needed.",
										"Pilih backup Mandiri untuk meninjau perubahan sebelum menyimpan. Tidak perlu pairing.",
									)}
								</p>
								<label>
									qrub-companion.json · 15 MB
									<input
										type="file"
										accept=".json"
										disabled={busy}
										onChange={(e) => {
											const file = e.target.files?.[0];
											e.target.value = "";
											if (file) run("preview", file);
										}}
									/>
								</label>
							</>
						)}
						{plan.undo.length > 0 && (
							<details>
								<summary>
									{t("Last import", "Impor terakhir")} · {plan.undo.length}
								</summary>
								<p>
									{t(
										"Later edits are protected.",
										"Edit sesudah impor dilindungi.",
									)}
								</p>
								{plan.undo
									.filter((x) => x.protected)
									.map((p) => (
										<small key={p.id}>
											{p.title} · {t("Protected", "Dilindungi")}
										</small>
									))}
								<button
									type="button"
									disabled={busy || !undo.length}
									onClick={() => {
										if (
											confirm(
												t(
													"Undo unchanged entries?",
													"Urungkan entri yang belum diedit?",
												),
											)
										)
											run("undo");
									}}
								>
									{t("Undo unchanged entries", "Urungkan entri tanpa edit")} (
									{undo.length})
								</button>
							</details>
						)}
						{!!books.length && (
							<button type="button" className="primary" onClick={done}>
								{t("View library", "Lihat koleksi")}
							</button>
						)}
					</>
				) : (
					<>
						<h2>
							{books.length} → {books.length + added} {t("series", "seri")}
						</h2>
						<p>
							{rows.length} {t("entries", "entri")} ·{" "}
							{safe.filter((x) => x.kind === "new").length} {t("new", "baru")} ·{" "}
							{safe.filter((x) => x.kind === "update").length}{" "}
							{t("updates", "pembaruan")} · {unchanged} {t("unchanged", "sama")}{" "}
							· {exceptions.filter((x) => x.kind === "review").length}{" "}
							{t("review", "perlu tinjau")} ·{" "}
							{exceptions.filter((x) => x.kind === "invalid").length}{" "}
							{t("invalid", "tidak valid")}
						</p>
						{!!(plan.inbox + plan.queue) && (
							<p>
								{t(
									"Excluded · inbox / queue",
									"Dikecualikan · kotak masuk / antrean",
								)}{" "}
								{plan.inbox} / {plan.queue}
							</p>
						)}
						<div className="impact">
							<b>
								{t("Selected", "Dipilih")} · {selected.length}
							</b>
							<span>
								+{selected.reduce((n, x) => n + (x.added || 0), 0)}{" "}
								{t("links", "tautan")} ·{" "}
								{selected.filter((x) => x.destination).length}{" "}
								{t("resume targets", "tujuan lanjut")} ·{" "}
								{selected.filter(
									(x) =>
										x.position &&
										(x.kind === "new" || decisions[x.i] === "separate"),
								).length + (ratios ? eligible.length : 0)}{" "}
								{t("positions", "posisi")}
							</span>
							<span>
								{selected.filter((x) => x.cover).length}{" "}
								{t("cover references", "referensi sampul")} · +
								{selected.filter((x) => x.asset && !x.locked).length}{" "}
								{t("local images", "gambar lokal")}
							</span>
							{!!eligible.length && (
								<label className="check">
									<input
										type="checkbox"
										checked={ratios}
										disabled={busy}
										onChange={(e) => setRatios(e.target.checked)}
									/>
									{t(
										"Use verified source ratios as imported positions",
										"Pakai rasio sumber terverifikasi sebagai posisi impor",
									)}{" "}
									(+{eligible.length})
								</label>
							)}
							<small>
								{t(
									"Existing positions and covers are kept. External images are never fetched.",
									"Posisi dan sampul lama dipertahankan. Gambar eksternal tidak diunduh.",
								)}
							</small>
						</div>
						<div className="row">
							<button
								type="button"
								className="primary"
								disabled={busy || !selected.length}
								onClick={() => run("apply")}
							>
								{t("Save selection", "Simpan pilihan")} ({selected.length})
							</button>
							<button
								type="button"
								disabled={busy}
								onClick={() => {
									if (
										confirm(
											t(
												"Discard preview? Saved books are kept.",
												"Buang pratinjau? Seri tersimpan tetap ada.",
											),
										)
									)
										run("drop");
								}}
							>
								{t("Discard preview", "Buang pratinjau")}
							</button>
						</div>
						{!!exceptions.length && (
							<details open>
								<summary>
									{t("Deferred until reviewed", "Ditunda sampai ditinjau")} ·{" "}
									{exceptions.length}
								</summary>
								{exceptions.map(detail)}
							</details>
						)}
						{!!safe.length && (
							<details>
								<summary>
									{t("Safe changes", "Perubahan aman")} · {safe.length}
								</summary>
								{safe.map(detail)}
							</details>
						)}
						{!!unchanged && (
							<details>
								<summary>
									{t("Unchanged", "Tidak berubah")} · {unchanged}
								</summary>
								{rows
									.filter((x) => x.kind === "same")
									.map((p) => (
										<p key={p.i}>{p.title}</p>
									))}
							</details>
						)}
					</>
				))}
		</div>
	);
}
