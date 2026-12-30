import { useState } from "react";
import type { Plan } from "./sync/merge.ts";
export function ProgressTransfer({
	plan,
	t,
	apply,
	pending,
	current,
	currentImages,
	currentHistory,
	incoming,
	images,
	openFile,
}: {
	plan?: Plan;
	t: (en: string, id: string) => string;
	apply: (mode: string, ids: number[], phrase: string) => void;
	pending: boolean;
	current: number;
	currentImages: number;
	currentHistory: number;
	incoming: number;
	images: number;
	openFile: () => void;
}) {
	const [mode, setMode] = useState(plan && current ? "merge" : "open");
	const [ids, select] = useState<number[]>([]);
	const [phrase, setPhrase] = useState("");
	const labels = {
		position: t("Progress", "Progres"),
		cover: t("Local cover", "Sampul lokal"),
		favorite: t("Favorite", "Favorit"),
		notes: t("Notes", "Catatan"),
		latest: t("Latest", "Terbaru"),
		add: t("New series", "Seri baru"),
	};
	const reasons = {
		identity: t("Verify source and edition", "Periksa sumber dan edisi"),
		duplicate: t("Possible duplicate", "Kemungkinan duplikat"),
		protected: t("Archived or completed", "Diarsipkan atau selesai"),
		unchanged: t("No eligible changes", "Tidak ada perubahan yang sesuai"),
		conflict: t(
			"Conflicting fields stay local",
			"Data yang konflik tetap lokal",
		),
	};
	const actions = {
		merge: t("Merge into current profile", "Gabungkan ke profil aktif"),
		progress: t("Update progress only", "Perbarui progres saja"),
		copy: t("Copy changes to new profile", "Salin perubahan ke profil baru"),
		open: t("Open in new profile", "Buka di profil baru"),
		overwrite: t("Replace current library", "Ganti koleksi aktif"),
	};
	const offers = (plan?.offers ?? [])
		.map((c, index) => ({ ...c, index }))
		.filter((c) => mode !== "progress" || c.field === "position");
	return (
		<fieldset disabled={pending} className="importPlan">
			<label>
				{t("Import action", "Tindakan impor")}
				<select
					value={mode}
					onChange={(e) => {
						select([]);
						setPhrase("");
						setMode(e.target.value);
					}}
				>
					{Object.entries(actions)
						.filter(([key]) => key === "open" || plan)
						.map(([key, name]) => (
							<option key={key} value={key}>
								{name}
							</option>
						))}
				</select>
			</label>
			<small>
				{t("Current library", "Koleksi aktif")} · {current} /{" "}
				{t("File", "Berkas")} · {incoming} {t("series", "seri")} · {images}{" "}
				{t("images", "gambar")}
			</small>
			{mode === "open" ? (
				<>
					<p>
						{t(
							"Open only the file contents in a separate profile. Your current covers, progress and notes stay in the original profile.",
							"Buka hanya isi berkas di profil terpisah. Sampul, progres dan catatan saat ini tetap di profil asal.",
						)}
					</p>
					<button type="button" onClick={openFile}>
						{actions.open}
					</button>
				</>
			) : mode === "overwrite" ? (
				<>
					<p role="alert">
						{t(
							"Remove all current series, history and covers from this profile and load the file instead. A verified backup is required.",
							"Semua seri, riwayat dan sampul di profil ini akan diganti dengan isi berkas. Backup terverifikasi wajib.",
						)}{" "}
						<strong>
							{current} {t("series", "seri")} · {currentImages}{" "}
							{t("local images", "gambar lokal")} · {currentHistory}{" "}
							{t("history entries", "entri riwayat")}
						</strong>
					</p>
					<label>
						{t("Type REPLACE to confirm", "Ketik REPLACE untuk konfirmasi")}
						<input value={phrase} onChange={(e) => setPhrase(e.target.value)} />
					</label>
					<button
						type="button"
						disabled={phrase !== "REPLACE"}
						onClick={() => apply(mode, [], phrase)}
					>
						{actions.overwrite}
					</button>
				</>
			) : (
				<>
					<p>
						{mode === "copy"
							? t(
									"Create a copy of this library with selected changes. The original stays intact.",
									"Buat salinan koleksi dengan perubahan pilihan. Profil asal tetap utuh.",
								)
							: t(
									"Stay in this profile. Existing covers and notes are kept. A backup is verified before saving.",
									"Tetap di profil ini. Sampul dan catatan lama dipertahankan. Backup diverifikasi sebelum menyimpan.",
								)}
					</p>
					<p>
						{t(
							"Choose up to 200 changes. Progress only moves forward within a matching edition.",
							"Pilih hingga 200 perubahan. Progres hanya maju pada edisi yang cocok.",
						)}
					</p>
					<div className="batchList">
						{offers.map((c) => (
							<label key={c.index}>
								<input
									type="checkbox"
									checked={ids.includes(c.index)}
									disabled={ids.length >= 200 && !ids.includes(c.index)}
									onChange={(e) =>
										select(
											e.target.checked
												? [...ids, c.index]
												: ids.filter((i) => i !== c.index),
										)
									}
								/>
								<span>
									<strong>{c.title}</strong> · {c.scope}
									<br />
									{labels[c.field]} · {c.value}
								</span>
							</label>
						))}
					</div>
					{!offers.length && (
						<p>
							{t("No eligible changes.", "Tidak ada perubahan yang sesuai.")}
						</p>
					)}
					{!!plan?.skipped.length && (
						<details>
							<summary>
								{t("Kept or skipped", "Dipertahankan atau dilewati")} (
								{plan.skipped.length})
							</summary>
							<div className="batchList">
								{plan.skipped.map((s) => (
									<p key={s.id}>
										{s.title} · {reasons[s.reason]}
									</p>
								))}
							</div>
						</details>
					)}
					<button
						type="button"
						className="primary"
						disabled={!ids.length}
						onClick={() => apply(mode, ids, phrase)}
					>
						{mode === "copy"
							? actions.copy
							: mode === "progress"
								? actions.progress
								: actions.merge}{" "}
						({ids.length})
					</button>
				</>
			)}
		</fieldset>
	);
}
