import "./DataPrivacy.css";
import { useEffect, useState } from "react";
import { Download, Trash2 } from "lucide-react";
import {
	accountEmail,
	entityMode,
	notifyLogout,
	profile,
	run,
	verifiedTag,
} from "./runtime.ts";
import { download } from "./SaveFeedback.tsx";
import { saveProblem, failureCode } from "./saveErrors.ts";
type Translate = (en: string, id: string) => string;
type Selection = {
	generation: string;
	storageRevision?: number;
	syncTag?: string;
	syncMode?: string;
	pending: number;
	queueIssue?: string;
	books: unknown[];
	history: unknown[];
};

function resetPreferences() {
	for (const key of [
		"layout2",
		"folds",
		"collectionView",
		"listView",
		"motion",
		"focusMode",
		"theme",
		"continuous",
		"lang",
	])
		localStorage.removeItem(key);
	for (const key of Object.keys(localStorage))
		if (key.startsWith(`qrub-covers:${profile}:`)) localStorage.removeItem(key);
	localStorage.removeItem("qrub-appearance:" + profile);
	sessionStorage.removeItem("qrub-open-covers");
}
export function DataPrivacy({
	data,
	t,
	busy,
	backup,
}: {
	data: Selection;
	t: Translate;
	busy: boolean;
	backup: () => void;
}) {
	const synced = data.syncMode === "account";
	const options = [
		[
			"clear",
			"CLEAR",
			t("Clear library", "Kosongkan koleksi"),
			t(
				"Remove all series, archives, reading progress, history and uploaded covers. Keep your preferences. Image permissions are tied to the previous library.",
				"Hapus semua seri, arsip, progres baca, riwayat, dan unggahan sampul. Preferensi tetap tersimpan. Izin gambar terikat ke koleksi lama.",
			),
		],
		[
			"fresh",
			"RESET",
			t("Start fresh", "Mulai dari awal"),
			t(
				"Clear the library and reset shared appearance and preferences on this device. Keep your account.",
				"Kosongkan koleksi dan atur ulang tampilan bersama serta preferensi perangkat ini. Akun tetap aktif.",
			),
		],
		[
			"delete",
			"DELETE",
			t("Delete account", "Hapus akun"),
			t(
				"Delete your qRub account, synced data and this account’s copies in this browser. Sign out on every device. Your Google account stays intact.",
				"Hapus akun qRub, data tersinkron, dan salinan akun di browser ini. Keluar di semua perangkat. Akun Google tetap ada.",
			),
		],
	];
	const [choice, choose] = useState(
		verifiedTag && location.search === "?verified=delete" ? "delete" : "",
	);
	const [phrase, type] = useState(""),
		[error, warn] = useState(""),
		[working, wait] = useState(false);
	const [independent, inspect] = useState<{
		revision: number;
		count: number;
		pending: number;
	}>();
	useEffect(() => {
		if (choice !== "delete" || !synced) return;
		let live = true;
		run({ action: "browser-summary" })
			.then((summary) => {
				if (live) inspect(summary as typeof independent);
			})
			.catch(() =>
				warn(
					t(
						"Refresh to review this browser.",
						"Segarkan untuk memeriksa browser ini.",
					),
				),
			);
		return () => {
			live = false;
		};
	}, [choice, synced, t]);
	const blocked = !!data.pending || !!data.queueIssue || busy || working;
	const tag = data.syncTag ?? "empty";
	const confirm = async () => {
		wait(true);
		try {
			const result = (await run({
				action: "privacy",
				choice,
				phrase,
				tag: data.syncTag,
				generation: data.generation,
				revision: data.storageRevision,
				browserRevision: independent?.revision,
			})) as { complete: boolean };
			localStorage.removeItem(
				"qrub-releases:" + profile + ":" + data.generation,
			);
			if (choice !== "clear") resetPreferences();
			if (choice === "delete") {
				localStorage.removeItem(`qrub-storage:${profile}:library`);
				notifyLogout();
			}
			location.replace(result.complete ? "/" : "/?cleanup=pending");
		} catch (e) {
			warn(
				saveProblem(failureCode(e), t) ??
					t("Refresh and try again.", "Segarkan dan coba lagi."),
			);
			wait(false);
		}
	};
	return (
		<section className="privacy">
			<h2>{t("Data & Privacy", "Data & Privasi")}</h2>
			<strong>
				{synced
					? t("Synced library", "Koleksi tersinkron")
					: t("This browser only", "Hanya browser ini")}
			</strong>
			{accountEmail && <div>{accountEmail}</div>}
			<p>
				{data.books.length} {t("series", "seri")} · {data.history.length}{" "}
				{t("history entries", "catatan riwayat")}
			</p>
			<button type="button" disabled={working || busy} onClick={backup}>
				<Download />
				{t("Download portable backup", "Unduh backup portabel")}
			</button>
			<p>
				{t(
					"Keep the unencrypted download private. Back up independent libraries separately. Downloads, Companion and offline copies on other devices cannot be erased remotely.",
					"Jaga kerahasiaan unduhan tanpa enkripsi. Cadangkan tiap koleksi terpisah. Unduhan, Companion, dan salinan offline di perangkat lain tidak bisa dihapus dari sini.",
				)}
			</p>
			{synced && (
				<p>
					{t(
						"Clearing affects all synced devices. The independent browser library stays separate. Recovery copies may remain for seven days.",
						"Pengosongan berlaku di semua perangkat tersinkron. Koleksi mandiri browser tetap terpisah. Salinan pemulihan dapat bertahan tujuh hari.",
					)}
				</p>
			)}
			{(data.pending > 0 || data.queueIssue) && (
				<p role="alert">
					{t(
						"Resolve pending edits and imports first.",
						"Selesaikan edit dan impor tertunda dahulu.",
					)}
				</p>
			)}
			{options.map(([id, word, title, description]) => {
				const deleting = id === "delete";
				if (deleting && !entityMode) return null;
				const unavailable = deleting && !synced && data.syncMode !== "local";
				return (
					<section key={id}>
						<div className="settingRow">
							<div>
								<b>{title}</b>
								<small>{description}</small>
							</div>
							{choice !== id && (
								<button
									aria-label={title}
									type="button"
									disabled={blocked || unavailable}
									onClick={() => {
										type("");
										choose(id);
										warn("");
									}}
								>
									{t("Review", "Tinjau")}
								</button>
							)}
						</div>
						{unavailable && (
							<p>
								{t(
									"Open your synced library before deleting the account.",
									"Buka koleksi tersinkron sebelum menghapus akun.",
								)}
							</p>
						)}
						{choice === id && !unavailable && (
							<div className="confirmPrivacy">
								{deleting &&
									synced &&
									independent &&
									independent.revision > 0 && (
										<p>
											{t("Separate browser library", "Koleksi mandiri browser")}{" "}
											· {independent.count} {t("series", "seri")}{" "}
											<button
												type="button"
												disabled={working}
												onClick={async () => {
													try {
														const file = (await run({
															action: "browser-backup",
															revision: independent.revision,
														})) as { text: string; name: string };
														download(file.text, file.name);
													} catch {
														warn(
															t(
																"Refresh before downloading.",
																"Segarkan sebelum mengunduh.",
															),
														);
													}
												}}
											>
												{t("Back up browser copy", "Cadangkan salinan browser")}
											</button>
											{independent.pending > 0 &&
												t(
													"Finish the browser import first.",
													"Selesaikan impor browser dahulu.",
												)}
										</p>
									)}
								{deleting && verifiedTag !== tag ? (
									<form method="post" action="/auth/reverify">
										<p>
											{t(
												"Verify the same Google account, then return here to confirm.",
												"Verifikasi akun Google yang sama, lalu kembali untuk konfirmasi.",
											)}
										</p>
										<button disabled={blocked} type="submit">
											{t("Verify with Google", "Verifikasi dengan Google")}
										</button>
									</form>
								) : (
									<>
										<label>
											{t(
												"This cannot be undone. Type ",
												"Tindakan ini permanen. Ketik ",
											)}
											{word}
											<input
												autoComplete="off"
												spellCheck={false}
												value={phrase}
												onChange={(e) => type(e.target.value)}
											/>
										</label>
										<button
											className="primary"
											type="button"
											disabled={
												blocked ||
												phrase !== word ||
												(deleting &&
													synced &&
													(!independent || independent.pending > 0))
											}
											onClick={confirm}
										>
											<Trash2 />
											{t("Confirm", "Konfirmasi")} · {title}
										</button>
									</>
								)}
								<button
									type="button"
									disabled={working}
									onClick={() => {
										choose("");
										type("");
										warn("");
									}}
								>
									{t("Cancel", "Batal")}
								</button>
								{error && <p role="alert">{error}</p>}
							</div>
						)}
					</section>
				);
			})}
		</section>
	);
}

export function QueueNotice({
	t,
	issue,
	books,
}: {
	t: Translate;
	issue: string;
	books: {
		id: string;
		revision: number;
		title: string;
		position: string | null;
		scope: string;
		archived: boolean;
	}[];
}) {
	const [local, setLocal] = useState<{
		operation: string;
		id: string;
		position: string;
		scope: string;
	}>();
	useEffect(() => {
		let live = true;
		if (issue === "conflict")
			run({ action: "queue" })
				.then((value) => {
					const op = value as {
						operation: string;
						blocked: boolean;
						id: string;
						action: string;
						complete: boolean;
						patch?: { scope: string; certainty: string; position: string };
					};
					if (
						live &&
						op.blocked &&
						op.action === "edit" &&
						!op.complete &&
						op.patch?.certainty === "confirmed" &&
						op.patch.position &&
						Object.keys(op.patch).every((k) =>
							["scope", "certainty", "position"].includes(k),
						)
					)
						setLocal({
							operation: op.operation,
							id: op.id,
							position: op.patch.position,
							scope: op.patch.scope,
						});
				})
				.catch(() => {});
		return () => {
			live = false;
		};
	}, [issue]);
	const current =
		local &&
		books.find(
			(b) => b.id === local.id && !b.archived && b.scope === local.scope,
		);
	async function keep() {
		if (
			!current ||
			!local ||
			!confirm(
				t(
					"Replace the synced position with this device’s position?",
					"Ganti posisi tersinkron dengan posisi perangkat ini?",
				),
			)
		)
			return;
		try {
			await run({
				action: "resolve-position",
				operation: local.operation,
				revision: current.revision,
			});
			location.reload();
		} catch {
			say(
				t(
					"Could not confirm the change. Reload to review.",
					"Perubahan belum terkonfirmasi. Muat ulang untuk meninjau.",
				),
			);
		}
	}
	const [message, say] = useState("");
	async function review(discard: boolean) {
		try {
			const op = (await run({ action: "queue" })) as { operation?: string };
			if (!op.operation) {
				location.reload();
				return;
			}
			if (local && op.operation !== local.operation) {
				location.reload();
				return;
			}
			if (!discard) {
				download(JSON.stringify(op, null, 2), "qrub-unsent.json");
				return;
			}
			if (
				!confirm(
					t(
						"Discard the unsent change on this device?",
						"Buang perubahan yang belum terkirim di perangkat ini?",
					),
				)
			)
				return;
			await run({ action: "queue", discard: op.operation });
			location.reload();
		} catch {
			say(
				t("Refresh to check the queue.", "Segarkan untuk memeriksa antrean."),
			);
		}
	}
	const retired = issue === "retired";
	return (
		<section className="sampleNotice queueNotice" role="status">
			<strong>
				{t("One change needs attention", "Satu perubahan perlu ditinjau")}
			</strong>{" "}
			{retired ? (
				t(
					"The library was reset. This change will stay offline.",
					"Koleksi telah dikosongkan. Perubahan ini akan tetap offline.",
				)
			) : issue === "conflict" ? (
				current && local ? (
					<span>
						{current.title} · {t("Synced", "Tersinkron")}{" "}
						{current.position || "?"} · {t("This device", "Perangkat ini")}{" "}
						{local.position}
					</span>
				) : (
					t(
						"The library changed elsewhere. Download the pending edit before discarding it.",
						"Koleksi berubah di perangkat lain. Unduh perubahan sebelum membuangnya.",
					)
				)
			) : (
				(saveProblem(issue, t) ??
				t(
					"Review the latest library before editing.",
					"Tinjau koleksi terbaru sebelum mengedit.",
				))
			)}
			<div className="row">
				<button type="button" onClick={() => review(false)}>
					{t("Download change", "Unduh perubahan")}
				</button>
				{!retired && issue !== "conflict" && (
					<button type="button" onClick={() => location.reload()}>
						{t("Retry", "Coba lagi")}
					</button>
				)}
				{current && local && issue === "conflict" && (
					<button type="button" onClick={keep}>
						{t("Keep my position", "Pakai posisi saya")}
					</button>
				)}
				<button type="button" onClick={() => review(true)}>
					{current && issue === "conflict"
						? t("Keep synced position", "Pakai posisi tersinkron")
						: t("Discard change", "Buang perubahan")}
				</button>
			</div>
			{message}
		</section>
	);
}
