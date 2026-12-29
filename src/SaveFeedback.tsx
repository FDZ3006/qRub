import { LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";
import { saveProblem } from "./saveErrors.ts";

export function download(text: string, name: string, csv = false) {
	const url = URL.createObjectURL(
		new Blob([text], {
			type: csv ? "text/csv" : "application/json",
		}),
	);
	const a = document.createElement("a");
	a.download = name;
	a.href = url;
	document.body.append(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export function SaveFeedback({
	pending,
	error,
	t,
	browser,
	draft,
	retry,
	review,
	children,
}: {
	pending: boolean;
	error: string;
	t: (en: string, id: string) => string;
	browser: boolean;
	draft?: string;
	retry?: () => void;
	review: () => void;
	children: ReactNode;
}) {
	const mustReview = !retry || error === "conflict" || error === "refresh";
	return (
		<div className="feedback" role="status">
			{pending ? (
				<div className="saving">
					<LoaderCircle />
					{t("Saving…", "Menyimpan…")}
				</div>
			) : error ? (
				<div className="error">
					{!browser && error === "offline"
						? t("Local server unavailable", "Server lokal tidak tersedia")
						: (saveProblem(error, t) ??
							t(
								"Failed. Check input and library.",
								"Gagal. Periksa isian dan koleksi.",
							))}{" "}
					{draft && (
						<>
							{t(
								"Save unconfirmed. Keep a private copy of this edit before closing. A regular backup may omit it.",
								"Penyimpanan belum terkonfirmasi. Simpan salinan pribadi edit ini sebelum menutup. Backup biasa mungkin tidak memuatnya.",
							)}
							<button
								type="button"
								onClick={() => download(draft, `qrub-edit-${Date.now()}.json`)}
							>
								{t(
									"Download edit (manual recovery)",
									"Unduh edit (pemulihan manual)",
								)}
							</button>
						</>
					)}
					<button type="button" onClick={mustReview ? review : retry}>
						{mustReview && browser
							? t("Refresh library", "Segarkan koleksi")
							: t("Retry", "Coba lagi")}
					</button>
				</div>
			) : (
				children
			)}
		</div>
	);
}
