import { useEffect, useState } from "react";
import { verifySession } from "./runtime.ts";
const valid = (s?: string) =>
	s && /^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(s) ? s : "";
function versions() {
	const d = document.documentElement.dataset;
	return {
		installed: valid(d.companionInstalled),
		latest: valid(d.companionLatest),
		checked: Number(d.companionChecked),
	};
}
export function CompanionVersion({
	t,
}: {
	t: (en: string, id: string) => string;
}) {
	const [{ installed, latest, checked }, read] = useState(versions);
	const [status, set] = useState("");
	useEffect(() => {
		const update = () => {
			read(versions());
			set("");
		};
		document.addEventListener("qrub-version", update);
		return () => document.removeEventListener("qrub-version", update);
	}, []);
	const unknown = t("Unknown", "Belum diketahui");
	return (
		<section className="companionVersion">
			<div className="row">
				<b>
					{t("Installed", "Terpasang")} · {installed || unknown}
				</b>
				<b>
					{t("Latest", "Terbaru")} · {latest || unknown}
				</b>
			</div>
			<div className="row">
				<button
					className="soft"
					type="button"
					disabled={status === "busy"}
					onClick={async () => {
						set("busy");
						try {
							await verifySession();
							read(versions());
							set("done");
						} catch {
							set("error");
						}
					}}
				>
					{t("Check for updates", "Periksa pembaruan")}
				</button>
				<small role="status">
					{!navigator.onLine
						? t("Offline", "Luring")
						: status === "error"
							? t("Check failed", "Pemeriksaan gagal")
							: status === "busy"
								? t("Checking…", "Memeriksa…")
								: installed && latest
									? latest.localeCompare(installed, "en", { numeric: true }) > 0
										? t("Update available", "Pembaruan tersedia")
										: t("Up to date", "Versi terkini")
									: unknown}{" "}
					· {t("Last checked", "Terakhir diperiksa")}{" "}
					{checked
						? new Date(checked).toLocaleString(document.documentElement.lang)
						: "—"}
				</small>
			</div>
			{!installed && (
				<p>
					{t(
						"Open Companion on this tab to detect its version. For 0.9.0 or earlier, check the browser’s extensions page.",
						"Buka Companion di tab ini untuk mendeteksi versi. Untuk 0.9.0 atau sebelumnya, cek di pengelola ekstensi.",
					)}
				</p>
			)}
			<details>
				<summary>{t("Release notes", "Catatan rilis")} · 0.9.5</summary>
				<p>
					{t(
						"Start checks in Web Updates, then open Companion to approve selected sites together. After starting, close the popup and keep the qRub tab open.",
						"Mulai pemeriksaan dari Pembaruan Web, lalu buka Companion untuk menyetujui situs pilihan sekaligus. Setelah mulai, tutup popup dan biarkan tab qRub terbuka.",
					)}
				</p>
			</details>
			<p>
				{t(
					"Web edition. Extract the ZIP into your existing extension folder and click Reload in the extensions manager. Keep the extension installed. For a new installation, choose a permanent folder and Load unpacked.",
					"Edisi Web. Ekstrak ZIP ke folder aktif yang sama lalu klik Muat ulang di pengelola ekstensi. Jangan hapus ekstensi. Untuk pemasangan baru, pilih folder tetap dan Muat yang belum dipaketkan.",
				)}
			</p>
		</section>
	);
}
