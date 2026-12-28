import { failureCode, saveProblem } from "./saveErrors.ts";
import { useEffect, useState } from "react";
import {
	duplicates,
	linkKey,
	normalize,
	validURL,
	type Book,
} from "./domain.ts";
type Row = { title: string; url: string };
type Props = {
	books: Book[];
	t: (s: string, id?: string) => string;
	close: () => void;
};
function decode(s: string) {
	return s.replace(
		/&(amp|lt|gt|quot|#39);/gi,
		(_, n: string) =>
			({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" })[
				n.toLowerCase()
			] ?? "",
	);
}
export function ImportList({
	books,
	t,
	close,
	commit,
}: Props & { commit: (rows: Row[]) => void }) {
	const [text, set] = useState(""),
		[rows, preview] =
			useState<(Row & { key: string; status: string; checked: boolean })[]>(),
		[error, warn] = useState(false);
	function show(items: Row[]) {
		if (!items.length || items.length > 200) {
			warn(true);
			preview(undefined);
			return;
		}
		warn(false);
		const titles = new Set<string>(),
			urls = new Set<string>();
		preview(
			items.map(({ title, url }) => {
				const key = normalize(title);
				const existing = duplicates(books, title, url);
				const status =
					title.length > 512 || (!title && !url) || (url && !validURL(url))
						? "Invalid"
						: url &&
								(urls.has(linkKey(url)) ||
									existing.some((b) =>
										b.sources.some((s) => linkKey(s.url) === linkKey(url)),
									))
							? "Existing"
							: (key && titles.has(key)) || existing.length
								? "Ambiguous"
								: "New";
				if (status === "New") {
					titles.add(key);
					urls.add(linkKey(url));
				}
				return {
					key: crypto.randomUUID(),
					title,
					url,
					status,
					checked: status === "New",
				};
			}),
		);
	}
	function bookmark(file: File) {
		if (file.size > 2e6) {
			warn(true);
			return;
		}
		file
			.text()
			.then((raw) => {
				const items: Row[] = [];
				for (const m of raw.matchAll(
					/<a\s+[^>]*?\bhref\s*=\s*["']([^"']+)["'][^>]*>([^<]*)<\/a\s*>/gi,
				)) {
					items.push({ title: decode(m[2].trim()), url: decode(m[1].trim()) });
					if (items.length > 200) break;
				}
				show(items);
			})
			.catch(() => warn(true));
	}
	const picked = rows?.filter((v) => v.checked) ?? [];
	return (
		<>
			{!rows ? (
				<>
					<label>
						{t(
							"One title or URL per line · max 200",
							"Satu judul atau URL per baris · maks. 200",
						)}
						<textarea
							maxLength={120000}
							rows={6}
							value={text}
							onChange={(e) => set(e.target.value)}
						/>
					</label>
					<button
						type="button"
						onClick={() =>
							show(
								text
									.split(/\r?\n/)
									.map((v) => v.trim())
									.filter(Boolean)
									.map((v) =>
										/^[\w+.-]+:/.test(v) && !v.includes(": ")
											? { title: "", url: v }
											: { title: v, url: "" },
									),
							)
						}
					>
						{t("Preview", "Pratinjau")}
					</button>
					<label>
						{t("Browser bookmarks HTML · 2 MB", "HTML bookmark browser · 2 MB")}
						<input
							type="file"
							accept=".html,.htm"
							onChange={(e) => {
								const f = e.target.files?.[0];
								if (f) bookmark(f);
							}}
						/>
					</label>
					{error &&
						t(
							"Choose 1 to 200 entries within the size limit.",
							"Pilih 1 sampai 200 entri sesuai batas ukuran.",
						)}
				</>
			) : (
				<>
					<label className="check">
						<input
							type="checkbox"
							checked={
								!!picked.length &&
								rows.every((r) => r.checked || r.status !== "New")
							}
							onChange={(e) =>
								preview(
									rows.map((r) => ({
										...r,
										checked: e.target.checked && r.status === "New",
									})),
								)
							}
						/>
						{t("Select all new", "Pilih semua yang baru")}
					</label>
					<div className="choices">
						{rows.map((r) => (
							<label className="check" key={r.key}>
								<input
									type="checkbox"
									disabled={r.status !== "New"}
									checked={r.checked}
									onChange={() =>
										preview(
											rows.map((x) =>
												x === r ? { ...r, checked: !r.checked } : x,
											),
										)
									}
								/>
								<span>
									{t(r.status)} · {r.title} <small>{r.url}</small>
								</span>
							</label>
						))}
					</div>
					<button
						type="button"
						disabled={!picked.length}
						className="primary"
						onClick={() =>
							commit(picked.map(({ title, url }) => ({ title, url })))
						}
					>
						{t("Import selected", "Impor pilihan")} ({picked.length})
					</button>
				</>
			)}
			<button type="button" onClick={close}>
				{t("Cancel", "Batal")}
			</button>
		</>
	);
}
export function bytes(file: File) {
	return new Promise<string>((ok, no) => {
		if (file.size > 6e6) return no(Error("limit"));
		const reader = new FileReader();
		reader.onload = () => ok(String(reader.result).split(",")[1]);
		reader.onerror = () => no(Error("invalid"));
		reader.readAsDataURL(file);
	});
}
function Preview({ file }: { file: File }) {
	const [src, set] = useState("");
	useEffect(() => {
		const url = URL.createObjectURL(file);
		set(url);
		return () => URL.revokeObjectURL(url);
	}, [file]);
	return src ? <img width="58" alt={file.name} src={src} /> : null;
}
export function BatchArt({
	books,
	t,
	upload,
}: Props & { upload: (b: Book, f: File) => Promise<void> }) {
	const [rows, set] = useState<{ key: string; file: File; id: string }[]>([]),
		[busy, wait] = useState(false),
		[error, warn] = useState<string | boolean>(false),
		[count, done] = useState(0);
	const available = books.filter((b) => !b.cover.locked && !b.archived);
	function choose(files: File[]) {
		done(0);
		set([]);
		if (
			files.length > 100 ||
			files.some(
				(f) => f.size > 6e6 || !/^image\/(jpeg|png|webp)$/.test(f.type),
			)
		) {
			warn(true);
			return;
		}
		warn(false);
		set(
			files.map((file) => {
				const name = normalize(
					file.name.replace(/\.[^.]+$/, "").replaceAll("_", " "),
				);
				const hits = new Set(duplicates(books, name, ""));
				for (const b of books)
					for (const ref of [
						b.cover.ref,
						...(b.evidence || []).map((v) => v.cover),
					]) {
						if (!ref) continue;
						try {
							const base = decodeURIComponent(
								new URL(ref).pathname.split("/").pop() || "",
							);
							if (base && normalize(base) === normalize(file.name)) hits.add(b);
						} catch {
							/* Ignore malformed file names. */
						}
					}
				const [match] = hits;
				return {
					key: crypto.randomUUID(),
					file,
					id:
						hits.size === 1 &&
						available.includes(match) &&
						!match.cover.asset &&
						files.filter((f) => normalize(f.name) === normalize(file.name))
							.length === 1
							? match.id
							: "",
				};
			}),
		);
	}
	const selected = rows.filter((r) => r.id);
	async function apply() {
		wait(true);
		warn(false);
		for (const row of selected) {
			const b = available.find((b) => b.id === row.id);
			if (!b) {
				warn(true);
				break;
			}
			try {
				await upload(b, row.file);
				done((n) => n + 1);
				set((all) => all.filter((v) => v !== row));
			} catch (e) {
				warn(saveProblem(failureCode(e), t) ?? true);
				break;
			}
		}
		wait(false);
	}
	return (
		<>
			<label>
				{t(
					"Up to 100 unlocked covers · 6 MB each",
					"Maks. 100 sampul tanpa kunci · 6 MB per file",
				)}
				<input
					type="file"
					multiple
					accept="image/jpeg,image/png,image/webp"
					disabled={busy}
					onChange={(e) => choose(Array.from(e.target.files ?? []))}
				/>
			</label>
			<p>
				{
					books.filter((b) => b.cover.ref || b.evidence?.some((x) => x.cover))
						.length
				}{" "}
				{t("references", "referensi")} ·{" "}
				{books.filter((b) => b.cover.asset).length} {t("local", "lokal")} ·{" "}
				{books.filter((b) => b.cover.locked).length} {t("locked", "terkunci")} ·{" "}
				{books.filter((b) => b.cover.state === "failed").length}{" "}
				{t("failed", "gagal")} · {books.filter((b) => !b.cover.asset).length}{" "}
				{t("without local art", "tanpa gambar lokal")}
			</p>
			{!!rows.length && (
				<p>
					{selected.length}/{rows.length}{" "}
					{t(
						"matched · check before applying",
						"cocok · periksa sebelum menyimpan",
					)}
				</p>
			)}
			{rows.map((r) => (
				<div className="candidate" key={r.key}>
					<Preview file={r.file} />
					<label>
						{r.file.name}
						<select
							disabled={busy}
							value={r.id}
							onChange={(e) =>
								set(
									rows.map((v) => (v === r ? { ...v, id: e.target.value } : v)),
								)
							}
						>
							<option value="">{t("Skip", "Lewati")}</option>
							{available.map((b) => (
								<option key={b.id} value={b.id}>
									{b.title}
								</option>
							))}
						</select>
					</label>
				</div>
			))}
			{error && (
				<p>
					{typeof error === "string"
						? error
						: t(
								"Check size, format and current locks.",
								"Periksa ukuran, format dan kunci terbaru.",
							)}
				</p>
			)}
			{!!rows.length && (
				<button
					type="button"
					className="primary"
					onClick={apply}
					disabled={
						busy ||
						!selected.length ||
						new Set(selected.map((r) => r.id)).size !== selected.length
					}
				>
					{t("Apply and lock", "Terapkan dan kunci")} ({selected.length})
				</button>
			)}
			{!!count && (
				<p>
					{t("Saved", "Tersimpan")} · {count}
				</p>
			)}
		</>
	);
}
