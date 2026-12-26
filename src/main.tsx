import {
	useState,
	useCallback,
	useEffect,
	useRef,
	type ReactNode,
} from "react";
import { createRoot } from "react-dom/client";
import {
	House,
	Library,
	Heart,
	History,
	Archive,
	Settings,
	PanelLeft,
	Search,
	Plus,
	SlidersHorizontal,
	LayoutGrid,
	List,
	X,
	ArrowUpRight,
	ChevronRight,
	ChevronLeft,
	Bookmark,
	Menu,
	Image as Picture,
	Check,
	Undo2,
	Layers,
	ArrowDownToLine,
} from "lucide-react";
import {
	shelf,
	shelves,
	step,
	target,
	validURL,
	duplicates,
	matches,
	statuses,
	publications,
	confidence,
	gap,
	numeric,
	type Book,
} from "./domain.ts";
import type { view } from "../server/service.ts";
import "./style.css";
type Data = ReturnType<typeof view>;
type Item = Data["books"][number];
type Event = Data["history"][number];
type Msg = Record<string, unknown>;
const dict: Record<string, string> = {
	Home: "Beranda",
	Library: "Koleksi",
	Favorites: "Favorit",
	Activity: "Aktivitas",
	Archive: "Arsip",
	Settings: "Pengaturan",
	"Caught Up": "Sudah terkejar",
	"Almost Caught Up": "Hampir terkejar",
	"Catch Up": "Kejar bacaan",
	"Binge Ready": "Siap dibaca banyak",
	"Marathon Ready": "Siap maraton",
	"Unknown Progress": "Posisi belum pasti",
	"Plan to Read": "Ingin dibaca",
	Reading: "Sedang dibaca",
	"On Hold": "Ditunda",
	Completed: "Tamat",
	Dropped: "Berhenti",
	Unknown: "Belum diketahui",
	Ongoing: "Berjalan",
	Cancelled: "Dibatalkan",
	unknown: "Belum diketahui",
	confirmed: "Dikonfirmasi",
	estimated: "Perkiraan",
	imported: "Impor",
	review: "Perlu ditinjau",
	progress: "Posisi baca",
	latest: "Referensi terbaru",
	opened: "Dibuka",
	edit: "Edit",
	add: "Ditambahkan",
	import: "Impor",
	archive: "Diarsipkan",
	restore: "Dipulihkan",
	undo: "Urung",
	cover: "Sampul",
	source: "Sumber",
	favorite: "Favorit",
	completed: "Selesai dibaca",
	missing: "Belum ada",
	queued: "Antrean",
	loading: "Mencari",
	matched: "Cocok",
	ambiguous: "Tinjau kandidat",
	failed: "Gagal",
	manual: "Lokal",
	restricted: "Terbatas",
	skipped: "Dilewati",
	Alphabetical: "Abjad",
	Position: "Posisi",
	Distance: "Jarak",
	"Last activity": "Aktivitas terakhir",
	"Latest update": "Pembaruan terakhir",
	off: "Nonaktif",
	on: "Aktif",
	paused: "Dijeda",
};
const headers = { "X-qrub": "1" };
async function request(msg?: Msg, raw?: File) {
	const r = await fetch(raw ? "/api/preview" : "/api", {
		headers,
		method: msg ? "POST" : "GET",
		body: raw ?? (msg ? JSON.stringify(msg) : undefined),
	});
	const v = await r.json();
	if (!r.ok) throw Error(v.error);
	return v;
}
const cache = new Map<number, string>();
let chain = Promise.resolve();
function Cover({ b, mode, image }: { b: Item; mode: string; image?: number }) {
	const id = image ?? b.cover.choice?.image;
	const [src, set] = useState("");
	useEffect(() => {
		let active = true;
		set("");
		if (id && mode === "on")
			chain = chain
				.then(async () => {
					if (!active) return;
					if (!cache.has(id)) {
						const r = await fetch("/api", {
							headers,
							method: "POST",
							body: JSON.stringify({ action: "image", value: id }),
						});
						if (r.ok) cache.set(id, URL.createObjectURL(await r.blob()));
						if (active) set(cache.get(id) ?? "");
						await new Promise((r) => setTimeout(r, 3700));
					} else set(cache.get(id)!);
				})
				.catch(() => {});
		return () => {
			active = false;
		};
	}, [id, mode]);
	const hash = Array.from(b.id).reduce(
		(h, c) => (h * 31 + c.charCodeAt(0)) >>> 0,
		0,
	);
	const url =
		!image && b.cover.asset
			? "/media/" + b.cover.asset
			: mode === "on"
				? src
				: "";
	const [broken, fail] = useState("");
	return (
		<div
			className={"jacket tone" + (hash % 8) + " motif" + (hash % 3)}
			aria-hidden="true"
		>
			{url && broken !== url ? (
				<img src={url} alt="" loading="lazy" onError={() => fail(url)} />
			) : (
				<>
					<i />
					<strong>{b.title}</strong>
					<small>qRub　/　{String(hash % 999).padStart(3, "0")}</small>
				</>
			)}
		</div>
	);
}
function Dialog({
	title,
	close,
	children,
}: {
	title: string;
	close: () => void;
	children: ReactNode;
}) {
	const ref = useRef<HTMLDialogElement>(null);
	useEffect(() => {
		const d = ref.current!;
		d.showModal();
		return () => d.close();
	}, []);
	return (
		<dialog ref={ref} aria-label={title} onCancel={close}>
			<header>
				<h2>{title}</h2>
				<button
					type="button"
					aria-label={
						document.documentElement.lang === "id" ? "Tutup" : "Close"
					}
					onClick={close}
				>
					<X />
				</button>
			</header>
			{children}
		</dialog>
	);
}
const emptyFilters = {
	status: "",
	publication: "",
	source: "",
	legacy: "",
	favorite: false,
	unknown: false,
};
const pages = [
	"Home",
	"Library",
	"Favorites",
	"Activity",
	"Archive",
	"Settings",
];
const icons = [House, Library, Heart, History, Archive, Settings];
const sorts = [
	"Alphabetical",
	"Position",
	"Distance",
	"Last activity",
	"Latest update",
];
function App() {
	const [data, set] = useState<Data>(),
		[page, go] = useState("Home"),
		[modal, show] = useState(""),
		[id, pick] = useState(""),
		[q, search] = useState(""),
		[filters, filter] = useState(emptyFilters),
		[sort, order] = useState(sorts[0]),
		[list, toggle] = useState(false),
		[mini, collapse] = useState(false),
		[drawer, menu] = useState(false);
	const [lang, language] = useState(localStorage.getItem("lang") || "id"),
		[theme, paint] = useState(localStorage.getItem("theme") || "system");
	const [pending, busy] = useState(false),
		[error, warn] = useState(""),
		[toast, say] = useState(""),
		[undo, offer] = useState(""),
		[draft, write] = useState<Item>(),
		[title, name] = useState(""),
		[url, link] = useState(""),
		[preview, plan] = useState<{
			token: string;
			current: number;
			incoming: number;
			overlap: number;
			images: number;
		}>();
	const [reference, setRef] = useState(""),
		[tab, section] = useState("progress");
	const guard = useRef(false),
		version = useRef(0),
		retry = useRef<(() => void) | null>(null),
		focus = useRef<HTMLElement | null>(null);
	const idn = lang === "id";
	const t = (en: string, indo?: string) =>
		idn ? (indo ?? dict[en] ?? en) : en.charAt(0).toUpperCase() + en.slice(1);
	useEffect(() => {
		document.documentElement.lang = localStorage.lang = lang;
		document.documentElement.dataset.theme = localStorage.theme = theme;
	}, [lang, theme]);
	const refresh = useCallback(async () => {
		const ticket = ++version.current;
		const next: Data = await request();
		if (ticket === version.current) set(next);
		return next;
	}, []);
	useEffect(() => {
		refresh().catch(() => warn("offline"));
	}, [refresh]);
	useEffect(() => {
		if (data?.mode === "on") {
			const n = setInterval(() => {
				if (!guard.current && !document.hidden)
					refresh().catch(() => warn("offline"));
			}, 12000);
			return () => clearInterval(n);
		}
	}, [data?.mode, refresh]);
	useEffect(() => {
		if (toast) {
			const n = setTimeout(() => {
				say("");
				offer("");
			}, 7000);
			return () => clearTimeout(n);
		}
	}, [toast]);
	const books = data?.books ?? [],
		history = data?.history ?? [],
		mode = data?.mode ?? "off";
	const selected = books.find((b) => b.id === id);
	function open(kind: string) {
		if (!modal) focus.current = document.activeElement as HTMLElement;
		show(kind);
		warn("");
		say("");
		offer("");
	}
	function close() {
		show("");
		warn("");
		retry.current = null;
		requestAnimationFrame(() => focus.current?.focus({ preventScroll: true }));
	}
	function detail(b: Item, where = "progress") {
		pick(b.id);
		write(structuredClone(b));
		section(where);
		setRef(b.cover.ref ?? "");
		open("detail");
	}
	async function save(
		msg: Msg,
		b?: Item,
		done?: (next: Data) => void,
		raw?: File,
	) {
		if (guard.current) return;
		guard.current = true;
		busy(true);
		warn("");
		say("");
		offer("");
		const payload = {
			generation: data?.generation,
			id: b?.id,
			revision: b?.revision,
			...msg,
		};
		retry.current = () => save(msg, b, done, raw);
		try {
			const out = await request(payload, raw);
			retry.current = null;
			if (raw) {
				plan(out);
				open("replace");
				return;
			}
			if (msg.action === "mode" || msg.action === "replace") {
				for (const u of cache.values()) URL.revokeObjectURL(u);
				cache.clear();
			}
			const next = await refresh();
			if (done) done(next);
			else if (b && modal === "detail") {
				const current = next.books.find((x) => x.id === b.id);
				write(current);
				setRef(current?.cover.ref ?? "");
			}
			say(out.name ?? t("Saved", "Tersimpan"));
			offer(out.undo ?? "");
		} catch (e) {
			warn(
				e instanceof TypeError ? "offline" : (e as Error).message || "invalid",
			);
		} finally {
			busy(false);
			guard.current = false;
		}
	}
	const edit = (b: Item, patch: Msg, complete = false) =>
		save({ action: "edit", patch, complete }, b);
	function revert(h?: Event) {
		if (h)
			save(
				{ action: "undo", event: h.id },
				books.find((b) => b.id === h.book),
			);
	}
	const clear = () => {
		filter(emptyFilters);
		search("");
	};
	function navigate(p: string) {
		go(p);
		clear();
		menu(false);
		window.scrollTo(0, 0);
	}
	const count = Object.values(filters).filter(Boolean).length;
	const active = books.filter((b) => !b.archived);
	const home = page === "Home" && !q && !count;
	const recent = active
		.filter((b) => b.activity)
		.sort((a, b) => b.activity - a.activity);
	const continued = recent.length
		? recent
		: active.filter((b) => b.position && b.status === "Reading");
	const value = (b: Item) =>
		[
			null,
			numeric(b.position),
			gap(b),
			b.activity || null,
			b.observed ? Date.parse(b.observed) : null,
		][sorts.indexOf(sort)];
	const filtered = books
		.filter(
			(b) =>
				b.archived === (page === "Archive") &&
				matches(b, q) &&
				((page !== "Favorites" && !filters.favorite) || b.favorite) &&
				(!filters.status || b.status === filters.status) &&
				(!filters.publication || b.publication === filters.publication) &&
				(!filters.source || targetHost(b) === filters.source) &&
				(!filters.legacy || b.info?.shelf === filters.legacy) &&
				(!filters.unknown || shelf(b) === "Unknown Progress") &&
				(!shelves.some((s) => s === page) || shelf(b) === page),
		)
		.sort((a, b) => {
			const x = value(a),
				y = value(b);
			return (
				(x === null || y === null
					? Number(x === null) - Number(y === null)
					: sort === "Distance"
						? x - y
						: y - x) || a.title.localeCompare(b.title)
			);
		});
	function targetHost(b: Item) {
		const s = b.sources.find((s) => s.id === b.preferred);
		return s ? new URL(s.url).hostname : "";
	}
	function resume(b: Item, wide = false) {
		const s = target(b);
		return s ? (
			<a
				className={wide ? "resume wide" : "resume"}
				href={s.url}
				target="_blank"
				rel="noopener noreferrer"
				title={t("Open", "Buka") + " " + s.url}
				aria-label={t("Open", "Buka") + " " + new URL(s.url).hostname}
				onClick={() => save({ action: "opened", source: s.id }, b)}
			>
				{wide && t("Open", "Buka")}
				<ArrowUpRight />
			</a>
		) : (
			<button
				type="button"
				className="resume"
				title={t("Choose source", "Pilih sumber")}
				onClick={() => detail(b, "source")}
			>
				<Plus />
			</button>
		);
	}
	function card(b: Item, strip = false) {
		const s = target(b);
		return (
			<article key={b.id} className={strip ? "strip" : ""}>
				<button
					type="button"
					className="book"
					title={b.title}
					onClick={() => detail(b)}
				>
					<Cover b={b} mode={mode} />
					<span className="caption">
						<b>
							{b.favorite ? <Heart size={14} fill="currentColor" /> : null}
							{b.title}
						</b>
						<small>
							{s ? new URL(s.url).hostname : t("Choose source", "Pilih sumber")}
						</small>
						<span className="pos">
							{b.position
								? (b.certainty === "estimated"
										? "≈ "
										: b.certainty === "review" || b.certainty === "unknown"
											? "? "
											: "") +
									(b.info?.unit ?? "№") +
									" " +
									b.position
								: t("Unknown Progress")}
							{b.position && b.latest && b.latestScope === b.scope && (
								<em> / {b.latest}</em>
							)}
						</span>
					</span>
				</button>
				{resume(b, strip)}
			</article>
		);
	}
	const feedback = (
		<div className="feedback" role="status">
			{pending ? (
				t("Saving…", "Menyimpan…")
			) : error ? (
				<div className="error">
					{error === "conflict"
						? t(
								"Changes detected. Reopen to review.",
								"Ada perubahan. Buka ulang untuk meninjau.",
							)
						: error === "missingAsset"
							? t(
									"Use portable backup for missing uploads",
									"Gunakan backup portabel untuk gambar yang hilang",
								)
							: error === "offline"
								? t("Local server unavailable", "Server lokal tidak tersedia")
								: t(
										"Failed. Check input and library.",
										"Gagal. Periksa isian dan koleksi.",
									)}{" "}
					<button
						type="button"
						onClick={() => {
							if (error === "conflict" || !retry.current) {
								close();
								refresh().catch(() => warn("offline"));
							} else retry.current();
						}}
					>
						{t("Retry", "Coba lagi")}
					</button>
				</div>
			) : toast ? (
				<div>
					<Check />
					{toast}
					{undo && (
						<button
							type="button"
							onClick={() => revert(history.find((h) => h.id === undo))}
						>
							<Undo2 />
							{t("Undo", "Urungkan")}
						</button>
					)}
				</div>
			) : null}
		</div>
	);
	function line(h: Event) {
		const b = books.find((b) => b.id === h.book)!;
		return (
			<div className="line" key={h.id}>
				<button type="button" onClick={() => detail(b)}>
					{b.title}
				</button>
				<span>
					{t(h.kind)}{" "}
					{h.from !== h.to && (h.from ?? "?") + " → " + (h.to ?? "?")}
					<small>
						{h.time
							? new Date(h.time).toLocaleString(lang)
							: t("Imported", "Diimpor")}
					</small>
				</span>
				{!h.undone && !["import", "add", "undo", "cover"].includes(h.kind) && (
					<button type="button" onClick={() => revert(h)}>
						{t("Undo", "Urungkan")}
					</button>
				)}
			</div>
		);
	}
	function option(
		label: string,
		v: string,
		options: readonly string[],
		fn: (value: string) => void,
		all = false,
	) {
		return (
			<label>
				{label}
				<select value={v} onChange={(e) => fn(e.target.value)}>
					{all && <option value="">{t("All", "Semua")}</option>}
					{options.map((x) => (
						<option key={x} value={x}>
							{t(x)}
						</option>
					))}
				</select>
			</label>
		);
	}
	useEffect(() => {
		if (!drawer) return;
		const esc = (e: KeyboardEvent) => {
			if (e.key === "Escape") menu(false);
		};
		window.addEventListener("keydown", esc);
		return () => window.removeEventListener("keydown", esc);
	}, [drawer]);
	const d = draft;
	function change(p: Partial<Item>) {
		if (d) write({ ...d, ...p });
	}
	function add() {
		name("");
		link("");
		open("add");
	}
	const dup = duplicates(books, title, url);
	const progress = (b: Item, p: string) =>
		edit(b, { position: p, scope: b.scope, certainty: "confirmed" });
	return (
		<div className={"app" + (mini ? " mini" : "") + (drawer ? " drawer" : "")}>
			<aside>
				<div className="brand">
					<span>
						<Bookmark fill="currentColor" />
					</span>
					<strong>qRub</strong>
					<button
						type="button"
						aria-label={t("Collapse", "Ciutkan")}
						onClick={() => (innerWidth <= 760 ? menu(false) : collapse(!mini))}
					>
						<PanelLeft />
					</button>
				</div>
				<nav>
					{[...pages.slice(0, 4), ...shelves, ...pages.slice(4)].map((p, i) => {
						const Icon = icons[pages.indexOf(p)] ?? Layers;
						return (
							<div key={p}>
								{i === 4 && <h3>{t("Smart collections", "Koleksi pintar")}</h3>}
								{i === 10 && <hr />}
								<button
									type="button"
									title={t(p)}
									className={page === p ? "active" : ""}
									onClick={() => navigate(p)}
								>
									<Icon />
									<span>{t(p)}</span>
									{i >= 4 && i < 10 && (
										<small>{active.filter((b) => shelf(b) === p).length}</small>
									)}
								</button>
							</div>
						);
					})}
				</nav>
			</aside>
			<main>
				<header className="top">
					<button
						type="button"
						className="mobile"
						aria-label="Menu"
						onClick={() => menu(true)}
					>
						<Menu />
					</button>
					<label className="search">
						<Search />
						<input
							type="search"
							aria-label={t("Search", "Cari")}
							placeholder={t("Search titles", "Cari judul")}
							value={q}
							onChange={(e) => {
								search(e.target.value);
								if (["Activity", "Settings"].includes(page)) go("Library");
							}}
						/>
					</label>
					<button
						type="button"
						className="primary"
						onClick={add}
						aria-label={t("Quick save", "Simpan cepat")}
						disabled={!data}
					>
						<Plus />
						<span>{t("Quick save", "Simpan cepat")}</span>
					</button>
				</header>
				{!data ? (
					<p>{!error && t("Loading…", "Memuat…")}</p>
				) : page === "Activity" ? (
					<>
						<h1>{t(page)}</h1>
						{history.filter((h) => h.time).map(line)}
						{!history.some((h) => h.time) &&
							t("No activity yet", "Belum ada aktivitas")}
					</>
				) : page === "Settings" ? (
					<div className="settings">
						<h1>{t("Settings")}</h1>
						<div className="pair">
							<label>
								{t("Language", "Bahasa")}
								<select value={lang} onChange={(e) => language(e.target.value)}>
									<option value="id">Indonesia</option>
									<option value="en">English</option>
								</select>
							</label>
							<label>
								{t("Theme", "Tema")}
								<select value={theme} onChange={(e) => paint(e.target.value)}>
									<option value="system">{t("System", "Sistem")}</option>
									<option value="light">{t("Light", "Terang")}</option>
									<option value="dark">{t("Dark", "Gelap")}</option>
								</select>
							</label>
						</div>
						<hr />
						<h2>
							{t("Automatic covers", "Sampul otomatis")} · {t(mode)}
						</h2>
						<p>
							{t(
								"When enabled, qRub sends up to eight eligible titles per minute to openlibrary.org for existing and new entries. Cover IDs go to covers.openlibrary.org and Internet Archive image servers. Your IP is visible. Matches stay local, online images only stay in memory. You can wait or turn this off.",
								"Jika aktif, qRub mengirim hingga delapan judul yang memenuhi syarat per menit ke openlibrary.org untuk koleksi lama dan baru. ID gambar dikirim ke covers.openlibrary.org dan server gambar Internet Archive. IP terlihat. Hasil pencocokan disimpan lokal, gambar online hanya di memori. Anda bisa menunda atau menonaktifkannya.",
							)}
						</p>
						<div className="row">
							{(["on", "paused", "off"] as const).map((v) => (
								<button
									type="button"
									key={v}
									disabled={v === mode || (mode === "off" && v === "paused")}
									className={v === "on" ? "primary" : ""}
									onClick={() => save({ action: "mode", value: v })}
								>
									{v === "on"
										? t("Enable / resume", "Aktifkan / lanjutkan")
										: v === "paused"
											? t("Pause", "Jeda")
											: t("Disable", "Nonaktifkan")}
								</button>
							))}
						</div>
						<a
							href="https://openlibrary.org/"
							target="_blank"
							rel="noreferrer noopener"
						>
							Open Library <ArrowUpRight />
						</a>
						<p>
							{[
								"queued",
								"matched",
								"ambiguous",
								"failed",
								"manual",
								"restricted",
							]
								.map(
									(v) =>
										t(v) +
										" " +
										books.filter((b) => b.cover.state === v).length,
								)
								.join(" · ")}
						</p>
						{books
							.filter((b) => ["ambiguous", "failed"].includes(b.cover.state))
							.slice(0, 8)
							.map((b) => (
								<button
									type="button"
									key={b.id}
									onClick={() => detail(b, "cover")}
								>
									{t(b.cover.state)} · {b.title}
								</button>
							))}
						<hr />
						<h2>{t("Backup and restore", "Backup dan pemulihan")}</h2>
						<p>
							{t(
								"Files are written to private/exports/ in WSL. Portable JSON includes local uploads. Plain JSON requires those images to already exist. CSV is a summary only.",
								"File disimpan di private/exports/ di WSL. JSON portabel berisi gambar unggahan. JSON biasa memerlukan gambar yang sudah ada. CSV hanya ringkasan.",
							)}
						</p>
						<div className="row">
							{["portable", "json", "csv"].map((v) => (
								<button
									type="button"
									key={v}
									onClick={() => save({ action: "export", value: v })}
								>
									<ArrowDownToLine />
									{v === "portable"
										? t("Portable JSON", "JSON portabel")
										: v.toUpperCase()}
								</button>
							))}
						</div>
						<label>
							{t(
								"Preview full replacement from JSON",
								"Pratinjau penggantian seluruh koleksi dari JSON",
							)}
							<input
								type="file"
								accept=".json"
								disabled={pending}
								onChange={(e) => {
									const f = e.target.files?.[0];
									if (f) save({}, undefined, undefined, f);
									e.target.value = "";
								}}
							/>
						</label>
					</div>
				) : (
					<>
						{home && mode === "off" && !localStorage.getItem("later") && (
							<div className="notice">
								<Picture />
								{t(
									"Find covers with Open Library",
									"Cari sampul lewat Open Library",
								)}
								<button type="button" onClick={() => navigate("Settings")}>
									{t("Review", "Tinjau")}
									<ChevronRight />
								</button>
								<button
									type="button"
									aria-label={t("Later", "Nanti")}
									onClick={(e) => {
										localStorage.setItem("later", "1");
										e.currentTarget.parentElement?.setAttribute("hidden", "");
									}}
								>
									<X />
								</button>
							</div>
						)}
						{home && continued.length > 0 && (
							<section>
								<div className="heading">
									<h2>
										{recent.length
											? t("Continue reading", "Lanjut baca")
											: t("Saved positions", "Posisi tersimpan")}
									</h2>
									<button
										type="button"
										aria-label={t("Previous", "Sebelumnya")}
										onClick={(e) =>
											e.currentTarget.parentElement?.nextElementSibling?.scrollBy(
												-330,
												0,
											)
										}
									>
										<ChevronLeft />
									</button>
									<button
										type="button"
										aria-label={t("Next", "Berikutnya")}
										onClick={(e) =>
											e.currentTarget.parentElement?.nextElementSibling?.scrollBy(
												330,
												0,
											)
										}
									>
										<ChevronRight />
									</button>
								</div>
								<div className="rail">
									{continued.slice(0, 24).map((b) => card(b, true))}
								</div>
							</section>
						)}
						<div className="heading tools">
							<h1>
								{page === "Home" ? t("My library", "Koleksi saya") : t(page)}{" "}
								<small>{filtered.length}</small>
							</h1>
							<button type="button" onClick={() => open("filter")}>
								<SlidersHorizontal />
								Filter {count || ""}
							</button>
							<select
								aria-label={t("Sort", "Urutkan")}
								value={sort}
								onChange={(e) => order(e.target.value)}
							>
								{sorts.map((x) => (
									<option value={x} key={x}>
										{t(x)}
									</option>
								))}
							</select>
							<button
								type="button"
								onClick={() => toggle(!list)}
								title={list ? "Grid" : "List"}
							>
								{list ? <LayoutGrid /> : <List />}
							</button>
						</div>
						{filtered.length ? (
							<div className={list ? "compact" : "grid"}>
								{(home ? filtered.slice(0, 30) : filtered).map((b) => card(b))}
							</div>
						) : (
							<p>
								{t("No titles here", "Tidak ada judul di sini")}{" "}
								<button type="button" onClick={clear}>
									{t("Clear filters", "Hapus filter")}
								</button>
							</p>
						)}
						{home && filtered.length > 30 && (
							<button
								type="button"
								className="more"
								onClick={() => go("Library")}
							>
								{t("View all", "Lihat semua")}
								<ChevronRight />
							</button>
						)}
						{home &&
							[
								t("Recently updated", "Baru diperbarui"),
								shelves[2],
								shelves[3],
								"Plan to Read",
							].map((p, i) => {
								const items = active.filter((b) =>
									i === 0
										? b.observed && b.observations.length > 1
										: i === 3
											? b.status === p
											: shelf(b) === p,
								);
								if (!i)
									items.sort((a, b) => b.observed.localeCompare(a.observed));
								return (
									items.length > 0 && (
										<section key={p}>
											<h2>{t(p)}</h2>
											<div className="rail">
												{items.map((b) => card(b, true))}
											</div>
										</section>
									)
								);
							})}
					</>
				)}
			</main>
			<footer>
				{[0, 1, 2, 5].map((i) => {
					const Icon = icons[i];
					return (
						<button
							type="button"
							key={i}
							className={page === pages[i] ? "active" : ""}
							onClick={() => navigate(pages[i])}
						>
							<Icon />
							{t(pages[i])}
						</button>
					);
				})}
			</footer>
			{!modal && feedback}
			{modal && (
				<Dialog
					close={close}
					title={
						modal === "detail"
							? (selected?.title ?? "")
							: modal === "filter"
								? "Filter"
								: modal === "replace"
									? t("Replace entire library", "Ganti seluruh koleksi")
									: t("Quick save", "Simpan cepat")
					}
				>
					{modal === "filter" && (
						<>
							{option(
								t("Reading status", "Status baca"),
								filters.status,
								statuses,
								(v) => filter({ ...filters, status: v }),
								true,
							)}
							{option(
								t("Publication", "Publikasi"),
								filters.publication,
								publications,
								(v) => filter({ ...filters, publication: v }),
								true,
							)}
							{option(
								t("Preferred site", "Situs pilihan"),
								filters.source,
								[...new Set(books.map(targetHost).filter(Boolean))].sort(),
								(v) => filter({ ...filters, source: v }),
								true,
							)}
							{option(
								t("Original shelf", "Rak asal"),
								filters.legacy,
								[
									...new Set(
										books.map((b) => b.info?.shelf || "").filter(Boolean),
									),
								],
								(v) => filter({ ...filters, legacy: v }),
								true,
							)}
							{(["favorite", "unknown"] as const).map((k) => (
								<label className="check" key={k}>
									<input
										type="checkbox"
										checked={filters[k]}
										onChange={() => filter({ ...filters, [k]: !filters[k] })}
									/>
									{t(k === "favorite" ? "Favorites" : "Unknown Progress")}
								</label>
							))}
							<div className="row">
								<button type="button" onClick={clear}>
									{t("Clear all", "Hapus semua")}
								</button>
								<button type="button" className="primary" onClick={close}>
									{t("Show", "Tampilkan")} {filtered.length}
								</button>
							</div>
						</>
					)}
					{modal === "add" && (
						<form
							onSubmit={(e) => {
								e.preventDefault();
								save(
									{ action: "add", title, url, force: dup.length > 0 },
									undefined,
									() => {
										close();
										navigate("Library");
										search(title || new URL(url).hostname);
									},
								);
							}}
						>
							<p>
								{t(
									"Enter a title, a reading link, or both.",
									"Isi judul, tautan baca, atau keduanya.",
								)}
							</p>
							<label>
								{t("Title", "Judul")}
								<input
									maxLength={512}
									value={title}
									onChange={(e) => name(e.target.value)}
								/>
							</label>
							<label>
								URL
								<input
									type="url"
									placeholder="https://"
									value={url}
									onChange={(e) => link(e.target.value.trim())}
								/>
							</label>
							{url && !validURL(url) && (
								<p>
									{t(
										"Use HTTP or HTTPS without credentials.",
										"Gunakan HTTP atau HTTPS tanpa kredensial.",
									)}
								</p>
							)}
							{dup.length > 0 && (
								<>
									<h3>{t("Possible duplicates", "Kemungkinan duplikat")}</h3>
									{dup.map((b) => (
										<div className="line" key={b.id}>
											<button type="button" onClick={() => detail(b)}>
												{b.title}
											</button>
											{validURL(url) &&
												!b.sources.some((s) => s.url === url) && (
													<button
														type="button"
														onClick={() =>
															save(
																{
																	action: "edit",
																	patch: {
																		sources: [...b.sources, newSource(url)],
																	},
																},
																b,
																close,
															)
														}
													>
														{t("Add source", "Tambah sumber")}
													</button>
												)}
										</div>
									))}
								</>
							)}
							<button
								type="submit"
								className="primary"
								disabled={
									pending ||
									(!title.trim() && !url) ||
									(!!url && !validURL(url))
								}
							>
								{dup.length
									? t("Save separately", "Simpan terpisah")
									: t("Save", "Simpan")}
							</button>
						</form>
					)}
					{modal === "replace" && preview && (
						<>
							<p>
								{t(
									"All current entries will be replaced. A safety snapshot is created first. Online lookup turns off.",
									"Seluruh isi koleksi akan diganti setelah snapshot dibuat. Pencarian online dinonaktifkan.",
								)}
							</p>
							<p>
								{preview.current} → {preview.incoming} · {preview.overlap}{" "}
								{t("overlapping IDs", "ID sama")} · {preview.images}{" "}
								{t("uploads", "unggahan")}
							</p>
							<div className="row">
								<button
									type="button"
									onClick={() => {
										save({ action: "cancel" }, undefined, close);
									}}
								>
									{t("Cancel", "Batal")}
								</button>
								<button
									type="button"
									onClick={() =>
										save(
											{
												action: "replace",
												token: preview.token,
												confirm: true,
											},
											undefined,
											close,
										)
									}
								>
									{t("Replace everything", "Ganti semuanya")}
								</button>
							</div>
						</>
					)}
					{modal === "detail" && d && selected && (
						<>
							<div className="summary">
								<Cover b={selected} mode={mode} />
								<div>
									<strong>
										{t(selected.status)} · {t(selected.certainty)}
									</strong>
									<p>
										{selected.position ?? "?"}{" "}
										{selected.scope === selected.latestScope
											? "/"
											: " · " + t("latest") + " "}
										{selected.latest ?? "?"} · {t(shelf(selected))}
									</p>
									<div className="row">
										{resume(selected)}
										<small>
											{target(selected)?.url ??
												t("Choose source", "Pilih sumber")}
										</small>
										<button
											type="button"
											aria-label={t("Favorites")}
											onClick={() =>
												edit(selected, { favorite: !selected.favorite })
											}
										>
											<Heart
												fill={selected.favorite ? "currentColor" : "none"}
											/>
										</button>
									</div>
								</div>
							</div>
							<div className="tabs">
								{["progress", "edit", "source", "cover", "Activity"].map(
									(v) => (
										<button
											type="button"
											className={tab === v ? "active" : ""}
											key={v}
											onClick={() => section(v)}
										>
											{t(v)}
										</button>
									),
								)}
							</div>
							{tab === "progress" && (
								<>
									<label>
										{t("Current position", "Posisi baca")}
										<input
											value={d.position ?? ""}
											onChange={(e) =>
												change({
													position: e.target.value || null,
													certainty: e.target.value ? "confirmed" : "unknown",
												})
											}
										/>
									</label>
									<div className="row">
										<button
											type="button"
											className="primary"
											disabled={pending}
											onClick={() =>
												edit(selected, {
													position: d.position,
													certainty: d.certainty,
													scope: d.scope,
												})
											}
										>
											{t("Save", "Simpan")} {d.position ?? "?"}
										</button>
										{step(selected) && (
											<button
												type="button"
												onClick={() => progress(selected, step(selected)!)}
											>
												+1 → {step(selected)}
											</button>
										)}
										<button
											type="button"
											onClick={() =>
												edit(selected, { position: null, certainty: "unknown" })
											}
										>
											{t("Clear", "Kosongkan")}
										</button>
									</div>
									<div className="pair">
										<label>
											{t("Position edition", "Edisi posisi")}
											<input
												list="editions"
												value={d.scope}
												placeholder={t(
													"Site · season · unit",
													"Situs · musim · unit",
												)}
												onChange={(e) => change({ scope: e.target.value })}
											/>
										</label>
										{option(
											t("Confidence", "Kepastian"),
											d.certainty,
											confidence,
											(v) => change({ certainty: v as Book["certainty"] }),
										)}
									</div>
									<datalist id="editions">
										{d.sources.map((s) => (
											<option key={s.id} value={s.edition} />
										))}
									</datalist>
									<button
										type="button"
										disabled={!d.position}
										onClick={() =>
											edit(
												selected,
												{
													position: d.position,
													scope: d.scope,
													certainty: "confirmed",
												},
												true,
											)
										}
									>
										<Check />
										{t("Confirm completed", "Tandai selesai dibaca")}{" "}
										{d.position}
									</button>
									{gap(selected) !== null &&
										gap(selected)! > 0 &&
										step(selected) && (
											<button
												type="button"
												onClick={() => progress(selected, selected.latest!)}
											>
												{t("Catch up to", "Samakan ke")} {selected.latest}
											</button>
										)}
									<hr />
									<div className="pair">
										<label>
											{t("Recorded latest", "Referensi terbaru")}
											<input
												value={d.latest ?? ""}
												onChange={(e) =>
													change({ latest: e.target.value || null })
												}
											/>
										</label>
										<label>
											{t("Reference edition", "Edisi referensi")}
											<input
												value={d.latestScope}
												list="editions"
												onChange={(e) =>
													change({ latestScope: e.target.value })
												}
											/>
										</label>
									</div>
									<label className="check">
										<input
											type="checkbox"
											checked={d.stale}
											onChange={() => change({ stale: !d.stale })}
										/>
										{t("Outdated reference", "Referensi usang")}
									</label>
									<button
										type="button"
										onClick={() =>
											edit(selected, {
												latest: d.latest,
												latestScope: d.latestScope,
												stale: d.stale,
											})
										}
									>
										{t("Update reference", "Perbarui referensi")}
									</button>
									<p>
										{t("Recorded, not live", "Catatan, bukan data langsung")} ·{" "}
										{selected.observed ||
											t("Date unknown", "Tanggal tidak diketahui")}
									</p>
									<p>
										{gap(selected) === null
											? !selected.position ||
												!["confirmed", "imported"].includes(selected.certainty)
												? t(
														"Confirm the position to measure distance.",
														"Konfirmasi posisi untuk menghitung jarak.",
													)
												: !selected.latest
													? t("Missing reference", "Referensi belum ada")
													: selected.scope !== selected.latestScope ||
															!selected.scope
														? t(
																"Different or unknown editions",
																"Edisi berbeda atau belum diketahui",
															)
														: selected.stale ||
																Number(selected.latest) <
																	Number(selected.position)
															? t("Outdated reference", "Referensi usang")
															: t(
																	"Irregular numbering",
																	"Penomoran tidak beraturan",
																)
											: t("Approximate distance", "Perkiraan jarak") +
												" ≈ " +
												gap(selected)}
									</p>
									<p>
										{t("opened")} · {selected.opened?.scope}{" "}
										{selected.opened?.label ?? "—"}
										<br />
										{t("completed")} · {selected.completed?.scope}{" "}
										{selected.completed?.label ?? "—"}
									</p>
									{selected.info && (
										<details>
											<summary>
												{t("Import notes", "Catatan impor")} ·{" "}
												{selected.info.shelf}
											</summary>
											<p>
												{selected.info.reason} · {selected.info.answer} ·{" "}
												{selected.info.archive} tab
											</p>
											{selected.info.original && (
												<p>Asura · {selected.info.original}</p>
											)}
											<p>{selected.info.comment}</p>
										</details>
									)}
									<details>
										<summary>
											{t("References", "Referensi")} (
											{selected.observations.length})
										</summary>
										{selected.observations.map((o, i) => (
											<p
												key={
													JSON.stringify(o) +
													selected.observations.slice(0, i).length
												}
											>
												{o.date || "—"} · {o.scope} · {o.label}
												{o.link && (
													<a
														href={o.link}
														target="_blank"
														rel="noreferrer noopener"
													>
														<ArrowUpRight />
														{t("source")}
													</a>
												)}
											</p>
										))}
									</details>
								</>
							)}
							{tab === "edit" && (
								<>
									<label>
										{t("Title", "Judul")}
										<input
											value={d.title}
											onChange={(e) => change({ title: e.target.value })}
										/>
									</label>
									<label>
										{t("Aliases, one per line", "Alias, satu per baris")}
										<textarea
											value={d.aliases.join("\n")}
											onChange={(e) =>
												change({ aliases: e.target.value.split("\n") })
											}
										/>
									</label>
									<div className="pair">
										{option(
											t("Reading status", "Status baca"),
											d.status,
											statuses,
											(v) => change({ status: v as Book["status"] }),
										)}
										{option(
											t("Publication", "Publikasi"),
											d.publication,
											publications,
											(v) => change({ publication: v as Book["publication"] }),
										)}
									</div>
									<label>
										{t("Notes", "Catatan")}
										<textarea
											rows={4}
											value={d.notes}
											onChange={(e) => change({ notes: e.target.value })}
										/>
									</label>
									<div className="row">
										<button
											type="button"
											className="primary"
											onClick={() =>
												edit(selected, {
													title: d.title,
													aliases: d.aliases
														.map((v) => v.trim())
														.filter(Boolean),
													notes: d.notes,
													status: d.status,
													publication: d.publication,
												})
											}
										>
											{t("Save", "Simpan")}
										</button>
										<button
											type="button"
											onClick={() =>
												save(
													{
														action: "edit",
														patch: { archived: !selected.archived },
													},
													selected,
													close,
												)
											}
										>
											<Archive />
											{selected.archived
												? t("Restore", "Pulihkan")
												: t("Archive")}
										</button>
									</div>
								</>
							)}
							{tab === "source" && (
								<>
									<p>
										{t(
											"Choose an explicit resume link to override the last opened page. Different editions require a choice.",
											"Pilih tautan lanjut untuk mendahului halaman terakhir dibuka. Pilih ulang bila edisi berbeda.",
										)}
									</p>
									{d.sources.map((s, i) => {
										const update = (p: Partial<typeof s>) =>
											change({
												sources: d.sources.map((v) =>
													v.id === s.id ? { ...v, ...p } : v,
												),
											});
										return (
											<fieldset key={s.id}>
												<legend>
													{s.name || t("source")} ·{" "}
													{s.kind === "primary"
														? t("Preferred site", "Situs pilihan")
														: s.kind}{" "}
													{s.number}
												</legend>
												<label>
													URL
													<input
														type="url"
														value={s.url}
														onChange={(e) =>
															update({ url: e.target.value.trim() })
														}
													/>
												</label>
												<label>
													{t(
														"Site · edition · season · unit",
														"Situs · edisi · musim · unit",
													)}
													<input
														value={s.edition}
														onChange={(e) =>
															update({ edition: e.target.value })
														}
													/>
												</label>
												<div className="row">
													{(["preferred", "resume"] as const).map((k) => (
														<label className="check" key={k}>
															<input
																type="checkbox"
																checked={d[k] === s.id}
																onChange={() =>
																	change({ [k]: d[k] === s.id ? null : s.id })
																}
															/>
															{k === "resume"
																? t("Resume", "Lanjut")
																: t("Preferred", "Utama")}
														</label>
													))}
													{selected.last === s.id && (
														<small>{t("Last opened", "Terakhir dibuka")}</small>
													)}
													{validURL(s.url) &&
														selected.sources.some(
															(v) => v.id === s.id && v.url === s.url,
														) && (
															<a
																href={s.url}
																target="_blank"
																rel="noopener noreferrer"
																onClick={() =>
																	save(
																		{ action: "opened", source: s.id },
																		selected,
																	)
																}
															>
																{t("Open", "Buka")}
																<ArrowUpRight />
															</a>
														)}
													<button
														type="button"
														onClick={() =>
															change({
																sources: d.sources.filter((_, j) => j !== i),
																preferred:
																	d.preferred === s.id ? null : d.preferred,
																resume: d.resume === s.id ? null : d.resume,
															})
														}
													>
														{t("Remove", "Hapus")}
													</button>
												</div>
											</fieldset>
										);
									})}
									<div className="row">
										<button
											type="button"
											onClick={() => {
												const s = newSource("");
												change({
													sources: [...d.sources, s],
													preferred: d.preferred ?? s.id,
												});
											}}
										>
											<Plus />
											{t("Add source", "Tambah sumber")}
										</button>
										<button
											type="button"
											className="primary"
											disabled={d.sources.some((s) => !validURL(s.url))}
											onClick={() =>
												edit(selected, {
													sources: d.sources.map((s) => ({
														...s,
														name: new URL(s.url).hostname,
														edition: s.edition || new URL(s.url).hostname,
													})),
													preferred: d.preferred,
													resume: d.resume,
												})
											}
										>
											{t("Save sources", "Simpan sumber")}
										</button>
									</div>
								</>
							)}
							{tab === "cover" && (
								<>
									<p>
										{t(selected.cover.state)} · Open Library {t(mode)}
									</p>
									{mode !== "on" && (
										<button
											type="button"
											onClick={() => {
												close();
												navigate("Settings");
											}}
										>
											{t("Review online permissions", "Atur izin online")}
										</button>
									)}
									{selected.cover.choice && (
										<p>
											{selected.cover.choice.title} ·{" "}
											{selected.cover.choice.author}
										</p>
									)}
									{selected.cover.options?.map((c) => (
										<div className="candidate" key={c.work}>
											<Cover b={selected} mode={mode} image={c.image} />
											<div>
												{c.title} · {c.author} · {c.work}
												<button
													type="button"
													onClick={() =>
														save(
															{ action: "cover", op: "choose", value: c.image },
															selected,
														)
													}
												>
													{t("Select", "Pilih")}
												</button>
											</div>
										</div>
									))}
									<label>
										{t(
											"Local image · JPEG, PNG, WebP up to 6 MB",
											"Gambar lokal · JPEG, PNG, WebP hingga 6 MB",
										)}
										<input
											type="file"
											accept="image/jpeg,image/png,image/webp"
											onChange={(e) => {
												const f = e.target.files?.[0];
												if (!f) return;
												if (f.size > 6000000) {
													warn("limit");
													return;
												}
												const reader = new FileReader();
												reader.onload = () =>
													save(
														{
															action: "cover",
															data: String(reader.result).split(",")[1],
														},
														selected,
													);
												reader.readAsDataURL(f);
											}}
										/>
									</label>
									<label>
										HTTPS URL
										<input
											value={reference}
											onChange={(e) => setRef(e.target.value)}
										/>
									</label>
									<small>
										{t(
											"Only Open Library cover IDs load online. Other links are stored as text. Upload for offline access.",
											"Hanya ID sampul Open Library yang dimuat online. Tautan lain disimpan sebagai teks. Unggah untuk akses offline.",
										)}
									</small>
									<div className="row">
										<button
											type="button"
											onClick={() =>
												save(
													{ action: "cover", op: "ref", value: reference },
													selected,
												)
											}
										>
											{t("Save URL", "Simpan URL")}
										</button>
										<button
											type="button"
											onClick={() =>
												save({ action: "cover", op: "lock" }, selected)
											}
										>
											{selected.cover.locked
												? t("Unlock", "Buka kunci")
												: t("Lock", "Kunci")}
										</button>
										{!selected.cover.locked && (
											<button
												type="button"
												onClick={() =>
													save({ action: "cover", op: "skip" }, selected)
												}
											>
												{t("Skip", "Lewati")}
											</button>
										)}
										<button
											type="button"
											onClick={() => {
												if (
													confirm(
														t(
															"Remove the current cover and retry?",
															"Lepas sampul saat ini dan coba lagi?",
														),
													)
												)
													save({ action: "cover", op: "reset" }, selected);
											}}
										>
											{t("Reset / retry", "Reset / coba lagi")}
										</button>
									</div>
								</>
							)}
							{tab === "Activity" &&
								history
									.filter((h) => h.book === id)
									.slice(0, 30)
									.map(line)}
						</>
					)}
					{feedback}
				</Dialog>
			)}
		</div>
	);
}
function newSource(url: string) {
	const name = url ? new URL(url).hostname : "";
	return {
		id: crypto.randomUUID(),
		url,
		name,
		edition: name,
		kind: "page",
		number: null,
	};
}
createRoot(document.getElementById("root")!).render(<App />);
