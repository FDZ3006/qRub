import { useState } from "react";
import { nativeRead } from "./sourceChecks.ts";
export function RemoteArt({
	url,
	upload,
	t,
}: {
	url: string;
	upload: (data: string) => Promise<void>;
	t: (a: string, b: string) => string;
}) {
	const [busy, wait] = useState(false),
		[error, say] = useState("");
	let host = "";
	try {
		const u = new URL(url);
		if (
			u.protocol === "https:" &&
			!u.search &&
			!u.hash &&
			!u.username &&
			!u.password &&
			!u.port
		)
			host = u.hostname;
	} catch {}
	if (!host) return null;
	const ok = [
		"uploads.mangadex.org",
		"covers.openlibrary.org",
		"cdn.ikiru.app",
		"shared-comic.pstatic.net",
		"webtoon-phinf.pstatic.net",
		"www.mgeko.cc",
		"mgeko.cc",
	].includes(host);
	return ok ? (
		<div className="row">
			<button
				type="button"
				className="soft"
				disabled={busy}
				onClick={async () => {
					if (
						!window.confirm(
							t(
								"Download this image for offline use? Only save art you have permission to copy.",
								"Unduh untuk penggunaan luring? Simpan hanya gambar yang diizinkan.",
							) +
								"\n" +
								host,
						)
					)
						return;
					wait(true);
					say("");
					try {
						await upload(await nativeRead(url, true));
					} catch {
						say(
							t(
								"Download failed. Try a direct image link or upload a file.",
								"Unduhan gagal. Coba tautan gambar langsung atau unggah file.",
							),
						);
					} finally {
						wait(false);
					}
				}}
			>
				{t(
					"Save or refresh offline cover",
					"Simpan atau perbarui sampul luring",
				)}{" "}
				· {host}
			</button>
			<small role="status">{error}</small>
		</div>
	) : (
		<small>
			{t(
				"Unsupported host. Upload a file instead.",
				"Host belum didukung. Unggah file.",
			)}
		</small>
	);
}
