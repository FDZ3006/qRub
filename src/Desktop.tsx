import { useCallback, useEffect, useState } from "react";
import { decode, image, size, type Library } from "./browserLibrary.ts";
import { assets } from "./portable.ts";
import { check, initial } from "./state.ts";
import { saveProblem } from "./saveErrors.ts";

type Version = { revision: number; created: number };
type Translate = (en: string, id: string) => string;
declare global {
	interface Window {
		__TAURI__: {
			core: { invoke<T>(command: string, args: object): Promise<T> };
		};
	}
}
async function invoke<T>(op: string, args: object = {}): Promise<T> {
	try {
		return await window.__TAURI__.core.invoke<T>("desktop", {
			request: { op, ...args },
		});
	} catch (e) {
		throw Error(typeof e === "string" ? e : "desktopStorage");
	}
}
const select = (id: string) => invoke<void>("select", { id });
export const exportFile = (body: string, name: string) =>
	invoke<boolean>("export", { body, name });
function serialize(data: Library, revision: number) {
	const body = JSON.stringify({ ...data, revision });
	check(size(body) <= 64 * 1024 * 1024, "limit");
	decode(body);
	return body;
}
async function verify(body: string) {
	const data = decode(body);
	for (const file of Object.values(data.files)) await image(file, true);
	return data;
}
export async function newProfile(data: Library, backupRevision?: number) {
	const id = crypto.randomUUID().replaceAll("-", "");
	const body = serialize(
		{ ...data, state: { ...data.state, generation: crypto.randomUUID() } },
		1,
	);
	await verify(body);
	if (backupRevision !== undefined) await backup(true, backupRevision);
	await invoke("create", { id, body });
	await select(id);
}
// Snapshots of the original rows are scoped to one read/modify/write cycle.
const originals = new WeakMap<Library, Map<string, string>>();
export async function access(_key: string, write?: Library) {
	if (!write) {
		const partitioned = await invoke<boolean>("partitioned");
		const body = await invoke<string>("index");
		if (!body) return;
		let data: Library;
		try {
			data = decode(body, partitioned);
			if (!partitioned)
				for (const file of Object.values(data.files)) await image(file, true);
		} catch {
			throw Error("damaged");
		}
		if (!partitioned) {
			await invoke("migrate", { revision: data.revision });
			data.revision++;
			for (const id of Object.keys(data.files)) data.files[id] = "";
		}
		const original = new Map<string, string>();
		for (const kind of ["books", "history"] as const)
			for (const row of data.state[kind])
				original.set(kind + row.id, JSON.stringify(row));
		originals.set(data, original);
		return data;
	}
	const before = originals.get(write);
	const state = write.state;
	const changed = (kind: "books" | "history") =>
		state[kind].map((row) =>
			before?.get(kind + row.id) === JSON.stringify(row) ? row.id : row,
		);
	for (const id of assets(state))
		check(Object.hasOwn(write.files, id), "missingAsset");
	const body = JSON.stringify({
		...write,
		state: { ...state, books: changed("books"), history: changed("history") },
		revision: write.revision + 1,
	});
	await invoke("patch", { body });
	write.revision++;
}
export async function commitImport(
	data: Library,
	replace: boolean,
	key: string,
) {
	const body = serialize(data, data.revision + 1);
	await verify(body);
	check((await invoke("profile")) === key, "conflict");
	await backup(true, data.revision);
	await invoke(replace ? "replaceLibrary" : "importLibrary", { body });
	window.dispatchEvent(new Event("qrub-backup"));
}
async function backup(manual: boolean, expected?: number) {
	try {
		if (!manual && !(await invoke<boolean>("due"))) return;
		const body = await invoke<string>("load");
		const current = await verify(body);
		check(expected === undefined || current.revision === expected, "conflict");
		await invoke("backup", { body, manual });
		window.dispatchEvent(new Event("qrub-backup"));
	} catch (e) {
		window.dispatchEvent(new Event("qrub-backup-error"));
		throw e;
	}
}
export async function setupDesktop() {
	const id = await invoke<string>("profile");
	const open = (event: MouseEvent) => {
		const a =
			event.target instanceof Element ? event.target.closest("a") : null;
		if (!a) return;
		event.preventDefault();
		if (
			event.isTrusted &&
			(event.button === 0 || event.button === 1) &&
			["https:", "http:"].includes(a.protocol) &&
			a.origin !== location.origin
		)
			invoke("open", { url: a.href }).catch(() =>
				window.dispatchEvent(new Event("qrub-link-error")),
			);
	};
	document.addEventListener("click", open);
	document.addEventListener("auxclick", open);
	window.addEventListener("dragover", (e) => e.preventDefault());
	window.addEventListener("drop", (e) => e.preventDefault());
	window.setInterval(() => backup(false).catch(() => {}), 60000);
	return id;
}
export function DesktopNotice({ t }: { t: Translate }) {
	const [failure, set] = useState("");
	useEffect(() => {
		const failed = () => set("backup"),
			ok = () => set(""),
			link = () => set("link");
		window.addEventListener("qrub-backup-error", failed);
		window.addEventListener("qrub-backup", ok);
		window.addEventListener("qrub-link-error", link);
		return () => {
			window.removeEventListener("qrub-backup-error", failed);
			window.removeEventListener("qrub-backup", ok);
			window.removeEventListener("qrub-link-error", link);
		};
	}, []);
	return failure ? (
		<div className="sampleNotice" role="alert">
			{failure === "link"
				? t(
						"Could not open the link in your browser.",
						"Tautan gagal dibuka di browser.",
					)
				: t(
						"Backup failed. Check disk space and file permissions, then retry in Desktop.",
						"Backup gagal. Periksa ruang disk dan izin file, lalu coba lagi di Desktop.",
					)}
		</div>
	) : null;
}

export function DesktopProfiles({
	id,
	t,
	importFile,
}: {
	id: string;
	t: Translate;
	importFile?: () => void;
}) {
	const [versions, set] = useState<Version[]>([]),
		[ids, profiles] = useState<string[]>([id]),
		[busy, wait] = useState(false),
		[message, say] = useState(""),
		[preview, plan] = useState<Library>();
	const error = saveProblem("desktopStorage", t) ?? "";
	const reload = useCallback(async () => {
		profiles(await invoke<string[]>("profiles"));
		set(await invoke<Version[]>("versions"));
	}, []);
	useEffect(() => {
		const load = () => reload().catch(() => say(error));
		load();
		window.addEventListener("qrub-backup", load);
		return () => window.removeEventListener("qrub-backup", load);
	}, [reload, error]);
	async function act(fn: () => Promise<void>) {
		wait(true);
		say("");
		try {
			await fn();
		} catch (e) {
			say(e instanceof Error ? (saveProblem(e.message, t) ?? error) : error);
		} finally {
			wait(false);
		}
	}
	const label = (key: string) =>
		key === "primary"
			? t("Main", "Utama")
			: t("Profile ", "Profil ") + key.slice(0, 8);
	return (
		<>
			<h2>{t("Desktop profiles", "Profil desktop")}</h2>
			<p>
				{t(
					"Each profile has a separate library on this PC. Switching reopens qRub. Data is unencrypted. No Web sync.",
					"Setiap profil punya koleksi sendiri di PC ini. qRub terbuka kembali saat ganti profil. Data tidak terenkripsi. Tanpa sinkronisasi Web.",
				)}
			</p>
			<div className="row">
				<select
					aria-label={t("Profile", "Profil")}
					value={id}
					disabled={busy}
					onChange={(e) => {
						const target = e.target.value;
						act(() => select(target));
					}}
				>
					{ids.map((key) => (
						<option key={key} value={key}>
							{label(key)}
						</option>
					))}
				</select>
				<button
					type="button"
					disabled={busy}
					onClick={() =>
						act(() =>
							newProfile({
								state: initial(),
								files: {},
								meta: {},
								revision: 0,
							}),
						)
					}
				>
					{t("New empty profile", "Profil kosong baru")}
				</button>
				{importFile && (
					<button type="button" onClick={importFile}>
						{t("Import & export", "Impor & ekspor")}
					</button>
				)}
			</div>
			<hr />
			<h2>{t("Local backups", "Backup lokal")}</h2>
			<p>
				{t(
					"Keep up to five versions here. Changes are backed up every 15 minutes while qRub is open. Save a portable copy on another drive.",
					"Hingga lima versi disimpan di PC ini. Perubahan dicadangkan setiap 15 menit selama qRub terbuka. Simpan salinan portabel di drive lain.",
				)}
			</p>
			<p>
				{versions.length
					? t("Last backup · ", "Backup terakhir · ") +
						new Date(versions[0].created).toLocaleString()
					: t("No backups yet.", "Belum ada backup.")}
			</p>
			{importFile && (
				<button
					className="primary"
					type="button"
					disabled={busy}
					onClick={() =>
						act(async () => {
							await backup(true);
							say(t("Backup is up to date.", "Backup sudah terkini."));
						})
					}
				>
					{t("Back up now", "Cadangkan sekarang")}
				</button>
			)}
			<p role="status">{message}</p>
			{preview ? (
				<div>
					<h3>
						{t("Restore version", "Pulihkan versi")} {preview.revision}
					</h3>
					<p>
						{preview.state.books.length} {t("titles", "judul")} ·{" "}
						{preview.state.history.length} {t("events", "aktivitas")} ·{" "}
						{Object.keys(preview.files).length} {t("uploads", "unggahan")}
					</p>
					<p>
						{t(
							"The current profile stays unchanged.",
							"Profil saat ini tetap utuh.",
						)}
					</p>
					<div className="row">
						<button
							disabled={busy}
							type="button"
							onClick={() => plan(undefined)}
						>
							{t("Cancel", "Batal")}
						</button>
						<button
							className="primary"
							disabled={busy}
							type="button"
							onClick={() => act(() => newProfile(preview))}
						>
							{t("Restore to new profile", "Pulihkan ke profil baru")}
						</button>
					</div>
				</div>
			) : (
				versions.map((v) => (
					<div className="settingRow" key={v.revision}>
						<span>
							{new Date(v.created).toLocaleString()} · {t("Version", "Versi")}{" "}
							{v.revision}
						</span>
						<button
							type="button"
							disabled={busy}
							onClick={() =>
								act(async () =>
									plan(
										await verify(
											await invoke<string>("snapshot", {
												revision: v.revision,
											}),
										),
									),
								)
							}
						>
							{t("Preview restore", "Pratinjau pemulihan")}
						</button>
					</div>
				))
			)}
		</>
	);
}
