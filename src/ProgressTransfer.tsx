import { useState } from "react";
import type { ProgressChange } from "./sync/progress.ts";
export function ProgressTransfer({
	changes,
	t,
	apply,
	pending,
}: {
	changes: ProgressChange[];
	t: (en: string, id: string) => string;
	apply: (ids: string[]) => void;
	pending: boolean;
}) {
	const [ids, select] = useState<string[]>([]);
	return (
		<details>
			<summary>
				{t("Bring forward reading progress only", "Ambil kemajuan baca saja")} (
				{changes.length})
			</summary>
			<p>
				{t(
					"Only confirmed chapters ahead of your confirmed or imported position in the same edition are offered. Choose up to 200. A backup is made first. The new profile keeps your current library, notes and covers.",
					"Hanya bab terkonfirmasi yang lebih tinggi dari posisi terkonfirmasi atau hasil impor pada edisi yang sama. Pilih hingga 200. Backup dibuat dahulu. Profil baru mempertahankan koleksi, catatan dan sampul saat ini.",
				)}
			</p>
			<div className="batchList">
				{changes.map((c) => (
					<label key={c.id}>
						<input
							type="checkbox"
							checked={ids.includes(c.id)}
							disabled={pending || (!ids.includes(c.id) && ids.length >= 200)}
							onChange={(e) =>
								select(
									e.target.checked
										? [...ids, c.id]
										: ids.filter((id) => id !== c.id),
								)
							}
						/>
						{c.title} · {c.scope} · {c.from} → {c.to}
					</label>
				))}
			</div>
			<button
				type="button"
				className="primary"
				disabled={pending || !ids.length}
				onClick={() => apply(ids)}
			>
				{t(
					"Copy selected progress to new profile",
					"Salin progres pilihan ke profil baru",
				)}{" "}
				({ids.length})
			</button>
		</details>
	);
}
