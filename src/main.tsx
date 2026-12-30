import { ProgressTransfer } from "./ProgressTransfer.tsx";
import type { Plan } from "./sync/merge.ts";
import { RemoteArt } from "./RemoteArt.tsx";
import { useDesktopMedia } from "./desktopMedia.ts";
import { DesktopProfiles, DesktopNotice, exportFile } from "./Desktop.tsx";
import { z } from "zod";
import { CompanionVersion } from "./CompanionVersion.tsx";
import { Updates } from "./Updates.tsx";
import {
	Bell,
	Database,
	Play,
	BookOpen,
	BookCheck,
	BookMarked,
	Bookmark,
	LibraryBig,
	Layers,
	Pin,
	Minus,
} from "lucide-react";
import { appearance } from "./sync/preferences.ts";
import { DataPrivacy, QueueNotice } from "./DataPrivacy.tsx";
import { download, SaveFeedback } from "./SaveFeedback.tsx";
import { failureCode } from "./saveErrors.ts";
import { chooseDeletion } from "./deleteDialog.ts";
import { createContext, useContext } from "react";
import { installPolicy, activeHosts, permissionName } from "./imagePolicy.ts";
import {
	knownCover,
	coverHost,
	domains,
	hostedThumbnail,
} from "./coverLinks.ts";
import { OnlineCovers } from "./OnlineCovers.tsx";
import {
	beta,
	desktop,
	media,
	run,
	start,
	verifySession,
	profile,
	demo,
	authMode,
	accountEmail,
	canCloseAccount,
	entityMode,
	verifiedTag,
	notifyLogout,
	localPreview,
} from "./runtime.ts";
import {
	useState,
	useCallback,
	useEffect,
	useRef,
	type ReactNode,
} from "react";
import { createRoot } from "react-dom/client";
import {
	CircleUserRound,
	LogOut,
	RefreshCw,
	House,
	Library,
	Heart,
	History,
	Archive,
	Settings,
	ChevronDown,
	PanelsTopLeft,
	GripVertical,
	ImagePlus,
	Ellipsis,
	Search,
	Plus,
	SlidersHorizontal,
	LayoutGrid,
	List,
	X,
	ArrowUpRight,
	ChevronRight,
	Menu,
	Check,
	Undo2,
	ArrowDownToLine,
} from "lucide-react";
import {
	shelf,
	previousStep,
	positionType,
	positionTypes,
	estimate,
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
import type { Discovery } from "../server/discovery.ts";
import { Enrich, Online, Thumbnail, Candidates } from "./Discovery.tsx";
import { CompanionImport } from "./Intake.tsx";
import { cardRelease } from "./releases.ts";
import { sha } from "./digest.ts";
import { sourceRatio } from "./transfer.ts";
import { selectedEvidence } from "./domain.ts";
import { ImportList, BatchArt, bytes } from "./Batch.tsx";
import { Collection, usePreference } from "./Collection.tsx";
import { Jackets, useJacket } from "./Jackets.tsx";
import { jacketReference } from "./reading.ts";
import "./style.css";
type Data = ReturnType<typeof view> & {
	demo: boolean;
	candidate: boolean;
	storageRevision?: number;
	syncMode?: "account" | "local" | "available" | "unavailable";
	syncTag?: string;
	preferences?: string;
	queueIssue?: string;
	syncPercent?: number;
	pending: number;
	reading?: { id: string; url: string; chapter: string; percent: number };
	dex: ReturnType<Discovery["view"]>;
};
type Item = Data["books"][number];
type Event = Data["history"][number];
type Msg = Record<string, unknown>;
const dict: Record<string, string> = {
	Home: "Beranda",
	"Recently updated": "Baru diperbarui",
	Known: "Diketahui",
	New: "Baru",
	Ambiguous: "Ambigu",
	Existing: "Sudah ada",
	Invalid: "Tidak valid",
	ready: "Belum diantrekan",
	Estimated: "Perkiraan",
	Forgotten: "Lupa posisi",
	Planned: "Rencana baca",
	Unsure: "Belum yakin",
	Comfortable: "Lapang",
	Balanced: "Seimbang",
	Compact: "Padat",
	"Continue reading": "Lanjut baca",
	Library: "Koleksi",
	Favorites: "Favorit",
	Activity: "Aktivitas",
	Updates: "Pembaruan",
	Archive: "Arsip",
	Settings: "Pengaturan",
	"Caught Up": "Sampai rilis terakhir",
	"Almost Caught Up": "Hampir terkejar",
	"Catch Up": "Kejar bacaan",
	"Binge Ready": "Siap dibaca banyak",
	"Marathon Ready": "Siap maraton",
	"Unknown Progress": "Perlu konfirmasi",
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
async function request(msg?: Msg, raw?: File, expected?: string | number) {
	if (beta) return run(msg, raw, false, expected);
	const r = await fetch(raw ? "/api/preview" : "/api", {
		headers,
		method: msg ? "POST" : "GET",
		body: raw ?? (msg ? JSON.stringify(msg) : undefined),
	});
	const v = await r.json();
	if (!r.ok) throw Error(v.error);
	return v;
}
function displayTitle(b: Item) {
	if (!b.title.startsWith("[") || !b.sources[0]) return b.title;
	const u = new URL(b.sources[0].url);
	if (b.title !== "[" + u.hostname + "] " + u.pathname.slice(0, 120))
		return b.title;
	return (
		u.pathname.split("/").filter(Boolean).at(-1)?.replace(/[-_]+/g, " ") ||
		u.hostname
	);
}
const cache = new Map<number, string>();
let chain = Promise.resolve();
const HostedCovers = createContext({
	asura: false,
	library: false,
	hosts: new Set<string>(),
});
function Cover({
	feature = false,
	b,
	mode,
	image,
	status,
}: {
	feature?: boolean;
	b: Item;
	mode: string;
	image?: number;
	status?: (state: string) => void;
}) {
	const online = useContext(HostedCovers);
	const jacket = useJacket(b.id, b.cover);
	const [loaded, ready] = useState("");
	const [remoteError, remoteFail] = useState(false);
	const id = image ?? b.cover.choice?.image;
	const [src, set] = useState("");
	useEffect(() => {
		let active = true;
		set("");
		remoteFail(false);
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
						if (active) {
							set(cache.get(id) ?? "");
							remoteFail(!r.ok);
						}
						await new Promise((r) => setTimeout(r, 3700));
					} else set(cache.get(id) ?? "");
				})
				.catch(() => {
					if (active) remoteFail(true);
				});
		return () => {
			active = false;
		};
	}, [id, mode]);
	const hash = Array.from(b.id).reduce(
		(h, c) => (h * 31 + c.charCodeAt(0)) >>> 0,
		0,
	);
	const thumb = useDesktopMedia(
		jacket.element,
		desktop && !image && b.cover.asset && !media(b.cover.asset)
			? b.cover.asset
			: undefined,
		feature,
	);
	const url =
		!image && b.cover.asset
			? media(b.cover.asset) || thumb
			: jacket.url ||
				(!image &&
					online.hosts.has(coverHost(b.cover, location.origin)) &&
					b.cover.ref) ||
				(!image && knownCover(b.cover, online.asura, online.library)) ||
				(mode === "on" ? src : "");
	const dex =
		!beta && !image && b.cover.ref?.startsWith("https://uploads.mangadex.org/");
	const [broken, fail] = useState("");
	const state =
		jacket.failed || remoteError || (url && broken === url)
			? "failed"
			: url
				? loaded === url
					? "ready"
					: "loading"
				: jacket.loading || (id && mode === "on")
					? "loading"
					: b.cover.state;
	useEffect(() => {
		if (!dex) status?.(state);
	}, [state, status, dex]);
	const title = displayTitle(b).trim();
	const words = title.split(/\s+/);
	const fragment =
		words.length > 3 ? [words[0], ...words.slice(-2)].join(" ") : title;
	return (
		<>
			{feature && loaded && url === loaded && (
				<img
					aria-hidden="true"
					alt=""
					className="panorama"
					referrerPolicy="no-referrer"
					src={entityMode ? hostedThumbnail(url) : url}
				/>
			)}
			<div
				ref={jacket.element}
				className={"jacket tone" + (hash % 8)}
				aria-hidden="true"
				data-state={state}
			>
				{(!url || loaded !== url || broken === url) && (
					<strong>{fragment}</strong>
				)}
				{dex && <Thumbnail key={b.cover.ref} id={b.id} status={status} />}
				{url && broken !== url && (
					<img
						src={entityMode ? hostedThumbnail(url) : url}
						referrerPolicy="no-referrer"
						alt=""
						loading={status ? "eager" : "lazy"}
						onLoad={() => ready(url)}
						onError={() => fail(url)}
					/>
				)}
			</div>
		</>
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
		const d = ref.current;
		if (!d) return;
		d.showModal();
		return () => d.close();
	}, []);
	return (
		<dialog
			ref={ref}
			aria-label={title}
			onCancel={close}
			onPointerDown={(e) => {
				if (
					e.target === e.currentTarget &&
					(e.clientX < e.currentTarget.getBoundingClientRect().left ||
						e.clientY < e.currentTarget.getBoundingClientRect().top)
				)
					close();
			}}
		>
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
	category: "",
	hide: false,
	publication: "",
	source: "",
	legacy: "",
	favorite: false,
	unknown: false,
};
const viewState = z.object({
	reports: z.object({
		query: z.string(),
		filter: z.enum(["all", "unknown", "ahead", "unseen"]),
	}),
	scope: z.string(),
	logout: z.string().nullable(),
	page: z.string(),
	category: z.number().int().min(0).max(7),
	q: z.string(),
	filters: z.object({
		status: z.string(),
		category: z.string(),
		hide: z.boolean(),
		publication: z.string(),
		source: z.string(),
		legacy: z.string(),
		favorite: z.boolean(),
		unknown: z.boolean(),
	}),
	sort: z.string(),
	paging: z.object({ key: z.string(), number: z.number().int().positive() }),
	detail: z.string(),
	tab: z.string(),
	scroll: z.number(),
	top: z.number(),
});
const pages = [
	"Home",
	"Library",
	"Favorites",
	...(beta && !demo ? ["Updates"] : []),
	"Activity",
	"Archive",
	"Settings",
];
const icons = [
	House,
	Library,
	Heart,
	...(beta && !demo ? [Bell] : []),
	History,
	Archive,
	Settings,
];
const sorts = [
	"Alphabetical",
	"Position",
	"Distance",
	"Last activity",
	"Latest update",
];
const defaultLayout = {
	order: ["Continue reading", "Library", "Favorites"],
	hidden: [] as string[],
	density: "Balanced",
	wide: false,
	limit: 4,
};
function CoverProviders({
	hosted,
	dex,
	permission,
	children,
}: {
	hosted: { asura: boolean; library: boolean; hosts: Set<string> };
	dex: Data["dex"] | undefined;
	permission: string;
	children: ReactNode;
}) {
	return (
		<Jackets.Provider value={permission}>
			<Online.Provider value={dex}>
				<HostedCovers.Provider value={hosted}>{children}</HostedCovers.Provider>
			</Online.Provider>
		</Jackets.Provider>
	);
}
function App() {
	const [layout, update] = useState<typeof defaultLayout>(
		() =>
			JSON.parse(localStorage.getItem("layout2") || "null") || defaultLayout,
	);
	const [options, showOptions] = useState("");
	const [folded, fold] = useState<string[]>(() =>
		JSON.parse(localStorage.folds || "[]"),
	);
	useEffect(() => {
		localStorage.folds = JSON.stringify(folded);
	}, [folded]);
	useEffect(() => {
		localStorage.setItem("layout2", JSON.stringify(layout));
	}, [layout]);
	const [data, set] = useState<Data>(),
		[page, go] = useState(
			verifiedTag && location.search === "?verified=delete"
				? "Settings"
				: "Home",
		),
		[modal, show] = useState(""),
		[id, pick] = useState(""),
		[q, search] = useState(""),
		[filters, filter] = useState(emptyFilters),
		[sort, order] = useState(sorts[0]),
		[category, choose] = useState(
			verifiedTag && location.search === "?verified=delete" ? 7 : 0,
		),
		[layoutMode, setLayoutMode] = useState(
			localStorage.collectionView ||
				(localStorage.listView === "true" ? "List" : "Gallery"),
		),
		[continuous, setContinuous] = usePreference("continuous"),
		[preference, pickMotion] = useState(
			localStorage.motion ||
				(localStorage.focusMode === "false"
					? "off"
					: localStorage.focusMode === "true"
						? "subtle"
						: ""),
		),
		[drawer, menu] = useState(false);
	const [pinned, pin] = useState(localStorage.shelfPin === "yes");
	const [room, resize] = useState(
		() => matchMedia("(min-width: 1440px)").matches,
	);
	useEffect(() => {
		const media = matchMedia("(min-width: 1440px)");
		const change = () => resize(media.matches);
		media.addEventListener("change", change);
		return () => media.removeEventListener("change", change);
	}, []);
	const fixed = pinned && room;
	function togglePin(on: boolean) {
		localStorage.shelfPin = on ? "yes" : "no";
		pin(on);
		menu(false);
	}
	const motion = preference || "expressive";
	const setMotion = useCallback((value: string) => {
		localStorage.motion = value;
		pickMotion(value);
	}, []);
	const changeView = useCallback((value: string) => {
		localStorage.collectionView = value;
		setLayoutMode(value);
	}, []);
	const [lang, language] = useState(localStorage.getItem("lang") || "en"),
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
			mergePlan?: Plan;
			currentImages: number;
			currentHistory: number;
			current: number;
			incoming: number;
			overlap: number;
			images: number;
		}>();
	const [reference, setRef] = useState(""),
		[tab, section] = useState("progress");
	const stepLock = useRef(0);
	const accountPanel = useRef<HTMLDivElement>(null);
	const guard = useRef(false),
		version = useRef(0),
		retry = useRef<(() => void) | null>(null),
		focus = useRef<HTMLElement | null>(null);
	const [unsaved, retain] = useState<{ scope: string; text: string }>();
	const scope = [
		profile,
		demo,
		data?.syncMode === "account",
		data?.generation,
	].join(":");
	const recovery = unsaved?.scope === scope ? unsaved.text : undefined;
	const previousScope = useRef(scope);
	useEffect(() => {
		if (previousScope.current === scope) return;
		previousScope.current = scope;
		retry.current = null;
		retain(undefined);
		write(undefined);
		name("");
		link("");
		show("");
		plan(undefined);
	}, [scope]);
	const idn = lang === "id";
	const t = (en: string, indo?: string) =>
		idn ? (indo ?? dict[en] ?? en) : en.charAt(0).toUpperCase() + en.slice(1);
	useEffect(() => {
		document.documentElement.lang = localStorage.lang = lang;
		document.documentElement.dataset.theme = localStorage.theme = theme;
	}, [lang, theme]);
	const [offline, disconnected] = useState(!navigator.onLine);
	useEffect(() => {
		const check = () => disconnected(!navigator.onLine);
		window.addEventListener("online", check);
		window.addEventListener("offline", check);
		return () => {
			window.removeEventListener("online", check);
			window.removeEventListener("offline", check);
		};
	}, []);
	useEffect(() => {
		if (!data?.preferences) return;
		const key = "qrub-appearance:" + profile;
		if (data.preferences === "{}") {
			if (localStorage.getItem(key)) {
				localStorage.removeItem(key);
				language("en");
				paint("system");
				setMotion("");
				changeView("Gallery");
				update(defaultLayout);
			}
			return;
		}
		const parsed = appearance.safeParse(JSON.parse(data.preferences));
		if (!parsed.success) return;
		const a = parsed.data;
		language(a.lang);
		paint(a.theme);
		setMotion(a.motion);
		changeView(a.view);
		update(a.layout);
		localStorage.setItem(key, "1");
	}, [data?.preferences, setMotion, changeView]);
	const [pairCode, pair] = useState("");
	async function manage(action: string) {
		try {
			const res = await request({ action });
			pair(res.code || t("Revoked", "Dicabut"));
		} catch {
			warn("offline");
		}
	}
	const categories = [
		t("General", "Umum"),
		t("Appearance", "Tampilan"),
		t("Home layout", "Tata letak beranda"),
		t("Covers", "Sampul"),
		t("Import & export", "Impor & ekspor"),
		t("About", "Tentang"),
		"Companion",
		...(beta && !demo && (entityMode || localPreview)
			? [desktop ? "Desktop" : t("Data & Privacy", "Data & Privasi")]
			: []),
	];
	function row(title: string, hint: string, control: ReactNode) {
		return (
			<div className="settingRow">
				<div>
					<b>{title}</b>
					<small>{hint}</small>
				</div>
				{control}
			</div>
		);
	}
	function segments(
		name: string,
		value: string,
		values: string[],
		labels: string[],
		change: (v: string) => void,
	) {
		return (
			<fieldset className="seg" aria-label={name}>
				{values.map((v, i) => (
					<label key={v}>
						<input
							type="radio"
							name={name}
							checked={v === value}
							onChange={() => change(v)}
						/>
						<span>{labels[i]}</span>
					</label>
				))}
			</fieldset>
		);
	}
	const refresh = useCallback(async () => {
		const ticket = ++version.current;
		const next: Data = await request();
		if (ticket === version.current) {
			if (beta && !desktop)
				installPolicy(
					next.books,
					"qrub-covers:" + profile + ":" + next.generation + ":",
					demo,
				);
			set(next);
		}
		return next;
	}, []);
	useEffect(() => {
		const load = () => {
			if (!guard.current) refresh().catch((e) => warn(failureCode(e)));
		};
		load();
		if (beta || location.port === "4285" || location.port === "4286") {
			// Browsers often emit visibilitychange and focus together.
			let timer = 0;
			const foreground = () => {
				if (document.hidden) return;
				clearTimeout(timer);
				timer = window.setTimeout(() => {
					if (beta && guard.current) verifySession().catch(() => {});
					else load();
				}, 30);
			};
			window.addEventListener("focus", foreground);
			if (entityMode) window.addEventListener("online", foreground);
			if (beta) document.addEventListener("visibilitychange", foreground);
			const incoming = () => {
				refresh()
					.then(() => {
						if (!guard.current)
							say(
								lang === "id"
									? "Impor menunggu tinjauan di Beranda"
									: "Import awaiting review on Home",
							);
					})
					.catch(() => warn("offline"));
			};
			const delivered = () => {
				warn((current) => (current === "queued" ? "" : current));
				say(
					lang === "id"
						? "Perubahan tertunda terkirim"
						: "Queued change synced",
				);
			};
			window.addEventListener("qrub-delivered", delivered);
			window.addEventListener("qrub-review", incoming);
			return () => {
				clearTimeout(timer);
				window.removeEventListener("focus", foreground);
				window.removeEventListener("online", foreground);
				document.removeEventListener("visibilitychange", foreground);
				window.removeEventListener("qrub-delivered", delivered);
				window.removeEventListener("qrub-review", incoming);
			};
		}
	}, [refresh, lang]);
	useEffect(() => {
		if (
			data?.mode === "on" ||
			data?.dex.mode === "all" ||
			data?.dex.mode === "trial"
		) {
			const n = setInterval(() => {
				if (!guard.current && !document.hidden)
					refresh().catch((e) => warn(failureCode(e)));
			}, 12000);
			return () => clearInterval(n);
		}
	}, [data?.mode, data?.dex.mode, refresh]);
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
	const coverKey = beta
		? "qrub-covers:" + profile + ":" + data?.generation + ":"
		: "asura-covers:" + data?.generation;
	const pendingCovers =
		beta && !desktop && !demo && (page === "Home" || page === "Library")
			? [...domains(books, location.origin).keys()].filter(
					(h) => !localStorage.getItem(coverKey + permissionName(h)),
				)
			: [];
	// Only restore a reload of this history entry after identity and library verification.
	const [retainedQueue, retainQueue] = useState("");
	const [reports, setReports] = useState({ query: "", filter: "all" });
	const [restored, finishRestore] = useState(false);
	const [paging, setPaging] = useState({ key: "", number: 1 });
	const browseKey = JSON.stringify([page, q, filters, sort]);
	useEffect(() => {
		setPaging((old) =>
			old.key === browseKey ? old : { key: browseKey, number: 1 },
		);
	}, [browseKey]);
	const locked = useRef(false);
	useEffect(() => {
		const clearView = () => {
			locked.current = true;
			sessionStorage.removeItem("qrubView");
		};
		window.addEventListener("qrub-locked", clearView);
		window.addEventListener("qrub-signout", clearView);
		return () => {
			window.removeEventListener("qrub-locked", clearView);
			window.removeEventListener("qrub-signout", clearView);
		};
	}, []);
	useEffect(() => {
		if (!data || restored) return;
		finishRestore(true);
		const snapshot = sessionStorage.getItem("qrubView");
		sessionStorage.removeItem("qrubView");
		let state: z.infer<typeof viewState> | undefined;
		try {
			state = viewState.safeParse(JSON.parse(snapshot || "null")).data;
		} catch {
			return;
		}
		if (beta && !demo && !localPreview && location.hash === "#companion") {
			window.history.replaceState(null, "", "/");
			go("Settings");
			choose(6);
			return;
		}
		if (
			location.search ||
			(
				performance.getEntriesByType(
					"navigation",
				)[0] as PerformanceNavigationTiming
			)?.type !== "reload" ||
			state?.scope !== scope ||
			state.logout !== localStorage.getItem("qrub-logout")
		)
			return;
		go(state.page);
		setReports(state.reports);
		choose(state.category);
		search(state.q);
		filter(state.filters);
		order(state.sort);
		setPaging(state.paging);
		const book = data.books.find((x) => x.id === state.detail);
		if (book && !data.queueIssue) detail(book, state.tab);
		requestAnimationFrame(() =>
			requestAnimationFrame(() => {
				window.scrollTo(0, state.scroll);
				const panel = document.querySelector("dialog");
				if (panel) panel.scrollTop = state.top;
			}),
		);
	});
	useEffect(() => {
		function remember() {
			if (!data || locked.current) return;
			try {
				sessionStorage.setItem(
					"qrubView",
					JSON.stringify({
						scope,
						reports,
						logout: localStorage.getItem("qrub-logout"),
						page,
						category,
						q,
						filters,
						sort,
						paging,
						detail: modal === "detail" ? id : "",
						tab,
						scroll: scrollY,
						top: document.querySelector("dialog")?.scrollTop || 0,
					}),
				);
			} catch {
				/* Storage is optional. */
			}
		}
		function shortcut(e: KeyboardEvent) {
			if (
				e.key !== "/" ||
				e.ctrlKey ||
				e.metaKey ||
				e.altKey ||
				e.isComposing ||
				e.defaultPrevented ||
				modal ||
				document.querySelector("dialog[open]") ||
				(e.target instanceof Element &&
					e.target.closest("input,select,textarea,[contenteditable]"))
			)
				return;
			e.preventDefault();
			document.querySelector<HTMLInputElement>(".search input")?.focus();
		}
		window.addEventListener("pagehide", remember);
		window.addEventListener("keydown", shortcut);
		return () => {
			window.removeEventListener("pagehide", remember);
			window.removeEventListener("keydown", shortcut);
		};
	});
	const hosted = {
		hosts:
			beta && !demo && !desktop ? activeHosts(coverKey) : new Set<string>(),
		asura:
			beta &&
			!demo &&
			!desktop &&
			localStorage.getItem(coverKey + "asura") === "yes",
		library:
			beta &&
			!desktop &&
			!demo &&
			localStorage.getItem(coverKey + "library") === "yes",
	};
	const [attempt, retryCovers] = useState(0);
	useEffect(() => {
		const reload = (event: StorageEvent) => {
			if (event.key?.startsWith(coverKey) || event.key === null)
				retryCovers((n) => n + 1);
		};
		window.addEventListener("storage", reload);
		return () => window.removeEventListener("storage", reload);
	}, [coverKey]);
	const consent =
		!beta && data?.candidate ? localStorage.getItem(coverKey) : null;
	const eligible =
		!beta && data?.candidate
			? books.filter((b) => !b.archived && jacketReference(b.cover)).length
			: 0;
	function chooseCovers(allow: boolean) {
		localStorage.setItem(coverKey, allow ? "yes" : "no");
		retryCovers((n) => n + 1);
	}
	const byId = new Map(books.map((b) => [b.id, b]));
	const selected = byId.get(id);
	const lastEvent = new Map<string, Event>();
	const days = new Map<string, Event[]>();
	const dateFormat = new Intl.DateTimeFormat(lang, { dateStyle: "long" });
	for (const h of history) {
		if (!lastEvent.has(h.book)) lastEvent.set(h.book, h);
		if (page !== "Activity" || !h.time || !byId.has(h.book)) continue;
		const day = dateFormat.format(h.time);
		if (!days.has(day)) days.set(day, []);
		days.get(day)?.push(h);
	}
	const coverPanel = desktop ? (
		<p>
			{t(
				"Open a title’s Cover tab to download an allowed image for offline use.",
				"Buka tab Sampul pada judul untuk mengunduh gambar yang diizinkan.",
			)}
		</p>
	) : beta ? (
		demo ? null : (
			<OnlineCovers
				key={coverKey}
				books={modal === "detail" && selected ? [selected] : books}
				t={t}
				{...hosted}
				compact={page !== "Settings" || modal === "detail"}
				toggle={(changes) => {
					for (const [source, on] of Object.entries(changes))
						localStorage.setItem(
							coverKey + permissionName(source),
							on ? "yes" : "no",
						);
					location.reload();
				}}
				apply={(id, value) => {
					const book = books.find((b) => b.id === id);
					if (book)
						void save({ action: "cover", op: "ref", value, batch: true }, book);
				}}
			/>
		)
	) : (
		<div className="coverChoice">
			<div>
				<strong>
					{t("Linked covers", "Sampul tertaut")} · {eligible}
				</strong>
				<small>
					{t(
						"Load visible covers from cdn.asurascans.com. The CDN sees your IP and image paths. Images stay in memory.",
						"Muat sampul yang terlihat dari cdn.asurascans.com. CDN melihat IP dan alamat gambar. Gambar hanya disimpan di memori.",
					)}
				</small>
			</div>
			{consent === "yes" ? (
				<>
					<button type="button" onClick={() => retryCovers((n) => n + 1)}>
						{t("Retry covers", "Coba lagi")}
					</button>
					<button type="button" onClick={() => chooseCovers(false)}>
						{t("Turn off covers", "Nonaktifkan sampul")}
					</button>
				</>
			) : (
				<>
					<button
						type="button"
						className="primary"
						onClick={() => chooseCovers(true)}
					>
						{t("Load covers", "Muat sampul")}
					</button>
					{consent === null && (
						<button type="button" onClick={() => chooseCovers(false)}>
							{t("Not now", "Nanti")}
						</button>
					)}
				</>
			)}
		</div>
	);
	const readingSpot = data?.reading;
	const [coverStatus, reportCover] = useState("");

	const selectedSource = selected && target(selected);
	const nextStep = selected && step(selected);
	const proof = selected && selectedEvidence(selected);
	function open(kind: string) {
		showOptions("");
		if (!modal) {
			const el = document.activeElement as HTMLElement;
			focus.current = el?.closest(".bookOptions")
				? (el.closest("article")?.querySelector("button.book") ?? null)
				: el;
		}
		show(kind);
		warn("");
		say("");
		offer("");
	}
	const originCover = useRef<HTMLElement | null>(null);
	const moveCover = useCallback(
		(from: HTMLElement | null, to: HTMLElement | null) => {
			if (
				!from?.isConnected ||
				!to?.isConnected ||
				motion !== "expressive" ||
				matchMedia("(prefers-reduced-motion: reduce)").matches ||
				!to.animate ||
				from.dataset.state !== "ready" ||
				to.dataset.state !== "ready"
			)
				return;
			const a = from.getBoundingClientRect(),
				z = to.getBoundingClientRect();
			if (
				!a.width ||
				!z.width ||
				a.bottom <= 0 ||
				z.bottom <= 0 ||
				a.top >= innerHeight ||
				z.top >= innerHeight ||
				Math.abs(a.x - z.x) > 1000
			)
				return;
			for (const animation of to.getAnimations()) animation.cancel();
			to.animate(
				[
					{
						transformOrigin: "0 0",
						transform:
							"translate(" +
							(a.x - z.x) +
							"px," +
							(a.y - z.y) +
							"px) scale(" +
							a.width / z.width +
							")",
						opacity: 0.65,
					},
					{ transformOrigin: "0 0", transform: "none", opacity: 1 },
				],
				{ duration: 220, easing: "cubic-bezier(.2,.7,.25,1)" },
			);
		},
		[motion],
	);
	useEffect(() => {
		if (modal !== "detail" || !originCover.current) return;
		const frame = requestAnimationFrame(() =>
			moveCover(
				originCover.current,
				document.querySelector("dialog .summary .jacket"),
			),
		);
		return () => cancelAnimationFrame(frame);
	}, [modal, moveCover]);
	function close() {
		if (modal === "detail")
			moveCover(
				document.querySelector("dialog .summary .jacket"),
				originCover.current,
			);
		originCover.current = null;
		retain(undefined);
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
			revision:
				b && modal === "detail" && draft?.id === b.id
					? draft.revision
					: b?.revision,
			...msg,
		};
		const editable =
			beta && ["add", "edit", "bulk", "cover"].includes(String(msg.action));
		let accepted = false;
		retry.current = null;
		try {
			const out = await request(
				payload,
				raw,
				editable ? (data?.syncTag ?? data?.storageRevision) : undefined,
			);
			accepted = true;
			retain(undefined);
			if (msg.action === "export") {
				if (desktop) {
					if (await exportFile(out.text, out.name))
						say(t("File saved", "File disimpan"));
					return;
				}
				download(out.text, out.name, msg.value === "csv");
				say(t("Download requested · ", "Unduhan diminta · ") + out.name);
				return;
			}
			if (raw) {
				plan(out);
				open("replace");
				return;
			}
			if (
				msg.action === "mode" ||
				msg.action === "replace" ||
				msg.mode === "overwrite"
			) {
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
			const patch = msg.patch as Partial<Item> | undefined;
			const description =
				patch && "position" in patch
					? (b?.position || "—") + " → " + (patch.position || "—")
					: patch && "favorite" in patch
						? patch.favorite
							? t("Added to favorites", "Ditambahkan ke favorit")
							: t("Removed from favorites", "Dihapus dari favorit")
						: msg.action === "add"
							? t("Added to library", "Ditambahkan ke koleksi")
							: msg.action === "undo"
								? t("Undone", "Diurungkan")
								: patch?.archived
									? t("Archived", "Diarsipkan")
									: msg.action === "cover"
										? t("Cover", "Sampul")
										: "";
			const subject =
				b?.title ?? next.books.find((item) => item.id === out.selected)?.title;
			say(
				out.name ??
					[t("Saved", "Tersimpan"), description, subject?.slice(0, 60)]
						.filter(Boolean)
						.join(" · "),
			);
			const event = next.history.find(
				(h) => h.book === (b?.id ?? out.selected),
			);
			offer(
				msg.action === "add" && event?.kind === "add"
					? event.id
					: (out.undo ?? ""),
			);
		} catch (e) {
			const code = failureCode(e);
			// Only retry a rejected write against the revision it was based on.
			if (
				!accepted &&
				code !== "queued" &&
				code !== "queueFull" &&
				(!beta || code !== "conflict")
			)
				retry.current = () => save(msg, b, done, raw);
			if (!accepted && editable && code !== "session") {
				// For manual inspection only. Never replay a downloaded command.
				retain({
					scope,
					text: JSON.stringify(
						{
							format: "qrub-manual-edit",
							title: b?.title,
							edit: payload,
						},
						null,
						2,
					),
				});
			}
			warn(accepted && beta && msg.action !== "export" ? "refresh" : code);
			if (code === "queueFull" && navigator.onLine)
				void refresh().catch(() => {});
		} finally {
			busy(false);
			guard.current = false;
		}
	}
	const edit = (b: Item, patch: Msg, complete = false) =>
		save({ action: "edit", patch, complete }, b);
	function canArchive(h: Event) {
		const item = byId.get(h.book);
		return (
			h.kind === "add" &&
			item?.revision === 1 &&
			!item.archived &&
			lastEvent.get(h.book)?.id === h.id
		);
	}
	function revert(h?: Event) {
		if (h?.kind === "add") {
			const item = byId.get(h.book);
			if (item && canArchive(h)) void edit(item, { archived: true });
			return;
		}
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
		showOptions("");
		go(p);
		setPaging({ key: "", number: 1 });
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
		: active.filter(
				(b) =>
					b.position &&
					b.status === "Reading" &&
					(!b.favorite || layout.hidden.includes("Favorites")),
			);
	const favorites = active.filter((b) => b.favorite);
	const newReleases = home
		? active
				.filter((b) => (gap(b) ?? 0) > 0)
				.sort((a, b) => (b.observed || "").localeCompare(a.observed || ""))
		: [];
	// Import events have no timestamp. Creation order is preserved in history.
	const additions = new Map(
		home
			? history
					.filter((h) => h.kind === "add" || h.kind === "import")
					.map((h, i) => [h.book, i])
			: [],
	);
	const newest = home
		? [...active].sort(
				(a, b) =>
					(additions.get(a.id) ?? Infinity) - (additions.get(b.id) ?? Infinity),
			)
		: [];
	const shared =
		favorites.length === 1 &&
		continued.length === 1 &&
		favorites[0] === continued[0] &&
		!layout.hidden.includes("Favorites") &&
		!layout.hidden.includes("Continue reading");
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
				(matches(b, q) ||
					b.sources.some((s) =>
						new URL(s.url).hostname.includes(q.trim().toLowerCase()),
					)) &&
				(page !== "Recently updated" ||
					(b.observed && b.observations.length > 1)) &&
				(page !== "Plan to Read" || b.status === "Plan to Read") &&
				(!filters.category || positionType(b) === filters.category) &&
				(!filters.hide || gap(b) !== 0) &&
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
						: y - x) ||
				a.title.localeCompare(b.title) ||
				a.id.localeCompare(b.id)
			);
		});
	async function removeSeries(items: Item[], single = false) {
		if (!data || pending) return;
		const chosen = await chooseDeletion(
			items,
			single,
			(b) =>
				[...new Set(b.sources.map((s) => new URL(s.url).hostname))].join(", "),
			t,
			data.syncMode === "account"
				? t(
						"This affects your synced library on all devices.",
						"Berlaku untuk koleksi tersinkron di semua perangkat.",
					)
				: t(
						"Only this library will change.",
						"Hanya koleksi ini yang berubah.",
					),
		);
		if (!chosen.length) return;
		await save(
			{
				action: "delete-series",
				confirm: true,
				rows: chosen.map(({ id, revision }) => ({ id, revision })),
			},
			undefined,
			() => {
				pick("");
				write(undefined);
				close();
			},
		);
	}
	function targetHost(b: Item) {
		const s = b.sources.find((s) => s.id === b.preferred);
		return s ? new URL(s.url).hostname : "";
	}
	function resume(b: Item, wide = false, small = false) {
		const s = target(b);
		const reading =
			s &&
			((s.number !== null && s.kind !== "primary") ||
				/(?:^|[/-])(?:chapter|episode|read)(?:[/-]|$)/i.test(
					new URL(s.url).pathname,
				));
		const label =
			s?.kind === "resume" && s.number
				? t("Continue Ch. ", "Lanjut Ch. ") + s.number
				: reading
					? b.position !== null
						? t("Continue", "Lanjut baca")
						: s.number === "1" ||
								s.number === "0" ||
								/\/(?:chapter|episode|read)[/-](?:1|0)\/?$/i.test(
									new URL(s.url).pathname,
								)
							? t("Start reading", "Mulai baca")
							: t("Open reader", "Buka bacaan")
					: t("Open series", "Buka seri");
		return s ? (
			<a
				aria-label={label}
				className={wide ? "resume wide" : "resume"}
				href={s.url}
				target="_blank"
				rel="noopener noreferrer"
				title={label + " · " + new URL(s.url).hostname}
				onClick={() => save({ action: "opened", source: s.id }, b)}
			>
				{small ? <span className="resumeText">{label}</span> : label}
				<ArrowUpRight />
			</a>
		) : (
			<button
				type="button"
				className="resume"
				onClick={() => detail(b, "source")}
			>
				<Plus />
				{t("Source", "Sumber")}
			</button>
		);
	}
	let comparisons:
		| Record<
				string,
				{
					lang: string;
					data: {
						latest?: string;
						highest?: { language: string; latest: string };
					};
				}
		  >
		| undefined;
	function releaseLabel(b: Item, full = false) {
		let language = "en";
		try {
			language =
				localStorage.getItem("qrub-language:" + data?.generation) || "en";
		} catch {}
		const row = cardRelease(b, language);
		const number = row?.latest ?? b.latest;
		if (!number) return null;
		let extra = "";
		if (row?.language) {
			try {
				comparisons ??= JSON.parse(
					localStorage.getItem(
						"qrub-releases:" +
							profile +
							":" +
							data?.generation +
							":comparisons:" +
							data?.generation,
					) || "{}",
				);
				const saved =
					comparisons?.[
						sha(
							JSON.stringify([
								b.id,
								row.source.id,
								row.source.url,
								row.source.edition,
							]),
						)
					];
				const high = saved?.data?.highest;
				if (
					saved?.lang === row.language &&
					saved.data.latest === number &&
					high &&
					/^[a-z-]{2,8}$/.test(high.language) &&
					/^\d{1,6}(?:\.\d{1,4})?$/.test(high.latest) &&
					Number(high.latest) > Number(number)
				)
					extra =
						" · " +
						t("Highest observed", "Tertinggi teramati") +
						" " +
						high.language.toUpperCase() +
						" " +
						high.latest;
			} catch {}
		}
		if (
			!full &&
			b.position &&
			!row?.language &&
			b.latest === number &&
			b.scope &&
			b.scope === b.latestScope &&
			!b.stale &&
			b.latest !== "0"
		)
			return null;
		const stale = b.stale && !row;
		const source =
			row && (row.source.id !== b.preferred || row.source.edition !== b.scope)
				? row.source.edition
				: !row && b.latestScope !== b.scope
					? b.latestScope
					: "";
		return (
			<span className="cardRelease">
				{stale
					? t("Previous Ch. ", "Bab sebelumnya ")
					: t("Latest Ch. ", "Bab terbaru ")}
				{number}
				{row?.language && " · " + row.language.toUpperCase()}
				{source && " · " + source}
				{extra}
			</span>
		);
	}
	function position(b: Item) {
		const kind = positionType(b);
		const indicator = sourceRatio(selectedEvidence(b));
		if (!b.position && indicator) return t("Source ", "Sumber ") + indicator;

		return b.position
			? (kind === "Estimated" ? "≈ " : kind === "Known" ? "" : "? ") +
					(b.info?.unit || "Ch.") +
					" " +
					b.position
			: t(kind);
	}
	function card(b: Item, strip = false, rail = "collection", feature = false) {
		const next = step(b),
			prev = previousStep(b);
		const release = releaseLabel(b);
		const token = rail + ":" + b.id;
		const adjust = (n: string | null) => {
			if (
				n !== null &&
				!guard.current &&
				performance.now() >= stepLock.current
			) {
				stepLock.current = performance.now() + 350;
				void progress(b, n);
			}
		};

		const sites = [
			...new Set(b.sources.map((source) => new URL(source.url).hostname)),
		];
		const siteLabel = sites.join(" · ") || t("Choose source", "Pilih sumber");
		const s = target(b);
		const latest = b.sources.find(
			(v) =>
				v.id !== s?.id &&
				v.number &&
				v.number === b.latest &&
				v.edition === b.latestScope &&
				!b.stale &&
				v.kind !== "primary" &&
				v.edition &&
				(!s || s.edition === v.edition),
		);
		return (
			<article key={b.id} data-id={b.id} className={strip ? "strip" : ""}>
				<button
					type="button"
					className="book"
					title={displayTitle(b)}
					aria-label={displayTitle(b)}
					onClick={(e) => {
						originCover.current = e.currentTarget.querySelector(".jacket");
						detail(b);
					}}
				>
					<div className="slot">
						<Cover b={b} mode={mode} feature={feature} />
					</div>
					<span className="caption">
						<b>{displayTitle(b)}</b>
						<small
							title={siteLabel}
							className={sites.length > 1 ? "allSites" : undefined}
						>
							{siteLabel}
						</small>
					</span>
				</button>
				<div className="actions">
					{!b.archived && (prev || next) && (
						<button
							type="button"
							className="step"
							disabled={pending || !prev}
							aria-label={
								t("Decrease chapter", "Kurangi bab") + " · " + (prev ?? "—")
							}
							onClick={() => adjust(prev)}
						>
							<Minus />
						</button>
					)}
					<button
						type="button"
						aria-label={t("Edit position", "Ubah posisi") + " · " + position(b)}
						className="pos"
						title={t("Edit position", "Ubah posisi")}
						onClick={() => {
							detail(b);
							requestAnimationFrame(() =>
								document
									.querySelector<HTMLInputElement>("dialog #position-input")
									?.select(),
							);
						}}
					>
						<span key={b.position} className="number">
							{b.position ? position(b) : t("Set progress", "Atur progres")}
						</span>
						{b.position &&
							b.scope &&
							b.scope === b.latestScope &&
							b.latest &&
							b.latest !== "0" &&
							!b.stale && <em> / {b.latest}</em>}
						{b.position?.includes(".") && !prev && !next && !b.archived && (
							<span className="quickEdit">{t("Edit", "Ubah")}</span>
						)}
					</button>
					{!b.archived && (prev || next) && (
						<button
							type="button"
							className="step"
							disabled={pending || !next}
							aria-label={
								t("Increase chapter", "Tambah bab") + " · " + (next ?? "—")
							}
							onClick={() => adjust(next)}
						>
							<Plus />
						</button>
					)}
					{resume(b, strip, !feature)}
					{release ||
						(!b.position && <small className="untracked">{position(b)}</small>)}
					{latest && (
						<a
							href={latest.url}
							target="_blank"
							rel="noopener noreferrer"
							onClick={() => save({ action: "opened", source: latest.id }, b)}
						>
							{t("Latest recorded", "Rilis tercatat")}
						</a>
					)}
				</div>
				{!strip && rail === "collection" && layoutMode !== "Gallery" && (
					<div className="readingMeta">
						<small>
							{t(b.status)}
							{b.latest && " · " + t("Latest", "Terbaru") + " " + b.latest}
							{gap(b) !== null && " · " + t("Gap", "Jarak") + " " + gap(b)}
						</small>
						{layoutMode === "Cards" && b.notes && <p>{b.notes}</p>}
					</div>
				)}
				{!strip && (
					<button
						type="button"
						className="changeArt"
						title={t("Change cover", "Ganti sampul")}
						aria-label={
							t("Change cover", "Ganti sampul") + " · " + displayTitle(b)
						}
						onClick={() => detail(b, "cover")}
					>
						<ImagePlus />
					</button>
				)}
				<div className="floating">
					<button
						type="button"
						aria-label={t("Favorite", "Favoritkan")}
						aria-pressed={b.favorite}
						onClick={() => edit(b, { favorite: !b.favorite })}
					>
						<Heart fill={b.favorite ? "currentColor" : "none"} />
					</button>
					<button
						type="button"
						aria-label={t("Cover and source options", "Opsi sampul dan sumber")}
						aria-expanded={options === token}
						onClick={() => showOptions(options === token ? "" : token)}
					>
						<Ellipsis />
					</button>
				</div>
				{!strip && options === token && (
					<div className="bookOptions">
						{["source", "cover", "edit"].map((v) => (
							<button key={v} type="button" onClick={() => detail(b, v)}>
								{t(v)}
							</button>
						))}
					</div>
				)}
			</article>
		);
	}

	const undoEvent = history.find((h) => h.id === undo);
	const undoLabel = (h: Event) =>
		h.kind === "add"
			? t("Undo · Archive", "Urungkan · Arsipkan")
			: t("Undo", "Urungkan");
	const feedback = (
		<SaveFeedback
			pending={pending}
			error={error}
			t={t}
			browser={beta}
			draft={recovery}
			retry={retry.current ?? undefined}
			review={() => {
				if (beta) {
					refresh()
						.then(() => {
							if (!recovery) close();
							else {
								retry.current = null;
								warn("conflict");
							}
						})
						.catch((e) => warn(failureCode(e)));
				} else {
					close();
					refresh().catch(() => warn("offline"));
				}
			}}
		>
			{toast ? (
				<div>
					<Check />
					{toast}
					{undoEvent && (undoEvent.kind !== "add" || canArchive(undoEvent)) && (
						<button type="button" onClick={() => revert(undoEvent)}>
							<Undo2 />
							{undoLabel(undoEvent)}
						</button>
					)}
				</div>
			) : null}
		</SaveFeedback>
	);
	function line(h: Event) {
		const b = byId.get(h.book);
		if (!b) return null;
		return (
			<div className="line logEntry" key={h.id}>
				<button type="button" onClick={() => detail(b)}>
					<Cover b={b} mode={mode} />
					<span>{b.title}</span>
				</button>
				<span>
					{h.kind === "add"
						? t("Added to library", "Ditambahkan ke koleksi")
						: t(h.kind)}{" "}
					{h.kind !== "add" &&
						h.from !== h.to &&
						(h.from || h.to) &&
						(h.from || "—") + " → " + (h.to || "—")}
					<small>
						{h.time
							? new Date(h.time).toLocaleString(lang, {
									dateStyle: "medium",
									timeStyle: "short",
								})
							: t("Imported", "Diimpor")}
					</small>
				</span>
				{h.undone ? (
					<small>{t("Undone", "Diurungkan")}</small>
				) : (
					(canArchive(h) ||
						(!["import", "add", "undo", "cover"].includes(h.kind) &&
							(!entityMode ||
								data?.syncMode !== "account" ||
								lastEvent.get(h.book)?.id === h.id))) && (
						<button type="button" onClick={() => revert(h)}>
							<Undo2 />
							{undoLabel(h)}
						</button>
					)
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
		if (!drawer && !options) return;
		const esc = (e: KeyboardEvent) => {
			if (e.key === "Escape") {
				menu(false);
				showOptions("");
			}
		};
		window.addEventListener("keydown", esc);
		return () => window.removeEventListener("keydown", esc);
	}, [drawer, options]);
	const d = draft;
	function change(p: Partial<Item>) {
		if (d) write({ ...d, ...p });
	}
	function add() {
		name("");
		link("");
		open("add");
	}
	const upload = (f: File) =>
		bytes(f)
			.then((data) => save({ action: "cover", data }, selected))
			.catch(() => warn("limit"));
	useEffect(() => {
		if (modal !== "detail" || tab !== "cover") return;
		const paste = (e: ClipboardEvent) => {
			const f = e.clipboardData?.files[0];
			if (f?.type.startsWith("image/")) {
				e.preventDefault();
				void upload(f);
			}
		};
		window.addEventListener("paste", paste);
		return () => window.removeEventListener("paste", paste);
	});
	const dup = duplicates(books, title, url);
	const progress = (b: Item, p: string) =>
		edit(b, { position: p, scope: b.scope, certainty: "confirmed" });
	return (
		<CoverProviders
			hosted={hosted}
			dex={data?.dex}
			permission={consent === "yes" ? data?.generation + ":" + attempt : ""}
		>
			<div
				data-motion={motion}
				data-pin={fixed}
				className={
					"app " +
					layout.density +
					(layout.wide ? " expanded" : "") +
					(drawer ? " drawer" : "")
				}
			>
				<header className="top" data-desktop={desktop || undefined}>
					<button
						type="button"
						aria-label="Menu"
						aria-expanded={fixed || drawer}
						title={t("Smart collections", "Koleksi pintar")}
						onClick={() => (fixed ? togglePin(false) : menu(!drawer))}
					>
						<Menu />
					</button>
					<button
						type="button"
						className="brand"
						onClick={() => navigate("Home")}
					>
						<img src="/qrub.svg" alt="qRub" width="83" height="35" />
					</button>
					<nav>
						{pages.map((v, i) => {
							const Icon = icons[i];
							return (
								<button
									type="button"
									key={v}
									title={t(v)}
									aria-label={t(v)}
									className={page === v ? "active" : ""}
									onClick={() => navigate(v)}
								>
									<Icon />
									<span>{t(v)}</span>
								</button>
							);
						})}
					</nav>
					{(drawer || fixed) && (
						<aside>
							<div className="heading">
								<h3>{t("Smart collections", "Koleksi pintar")}</h3>
								{room && (
									<button
										type="button"
										aria-label={
											fixed ? t("Unpin", "Lepas") : t("Pin", "Sematkan")
										}
										aria-pressed={fixed}
										onClick={() => togglePin(!fixed)}
									>
										<Pin />
									</button>
								)}
							</div>
							<small>
								{t(
									"Grouped by chapters left in the same edition.",
									"Menurut sisa bab dalam edisi yang sama.",
								)}
							</small>
							{shelves.map((v, i) => {
								const Icon = [
									BookCheck,
									BookMarked,
									BookOpen,
									Layers,
									LibraryBig,
									Bookmark,
								][i];
								return (
									<button
										type="button"
										key={v}
										className={page === v ? "active" : ""}
										onClick={() => navigate(v)}
									>
										<Icon />
										<span>
											{t(v)}
											<small>
												{
													[
														"0",
														"1–10",
														"11–49",
														"50–99",
														"100+",
														t("Needs confirmation", "Perlu dikonfirmasi"),
													][i]
												}
											</small>
										</span>
										<b>{active.filter((b) => shelf(b) === v).length}</b>
									</button>
								);
							})}
							<div className="mobilePages">
								{pages
									.slice(3)
									.filter((v) => v !== pages[5])
									.map((v) => (
										<button key={v} type="button" onClick={() => navigate(v)}>
											{t(v)}
										</button>
									))}
							</div>
							{beta && !desktop && (
								<div className="shelfActions">
									{!demo && (
										<button
											type="button"
											onClick={() => {
												navigate("Settings");
												choose(4);
											}}
										>
											<Database />
											{t("Storage & sync", "Penyimpanan & sinkronisasi")}
										</button>
									)}
									<a href={demo ? "/" : "/demo"}>
										{demo ? <Library /> : <Play />}
										{demo
											? t("My library", "Koleksi saya")
											: t("Try demo", "Coba demo")}
									</a>
								</div>
							)}
						</aside>
					)}
					{!beta && data?.candidate && (
						<small className="demo">{t("Candidate", "Kandidat")}</small>
					)}
					{data?.demo && <small className="demo">Demo</small>}

					<div className="search">
						<Search />
						<input
							type="search"
							disabled={!restored}
							aria-label={t("Search", "Cari")}
							placeholder={t("Search titles", "Cari judul")}
							value={q}
							onChange={(e) => {
								search(e.target.value);
								if (["Home", "Activity", "Settings", "Updates"].includes(page))
									go("Library");
								menu(false);
							}}
						/>
						{q ? (
							<button
								type="button"
								aria-label={t("Clear search", "Hapus pencarian")}
								onClick={() => {
									search("");
									document
										.querySelector<HTMLInputElement>(".search input")
										?.focus();
								}}
							>
								<X />
							</button>
						) : (
							<kbd>/</kbd>
						)}
					</div>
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
					<button
						type="button"
						className="locale"
						aria-label={idn ? "Switch to English" : "Ganti ke Bahasa Indonesia"}
						onClick={() => language(idn ? "en" : "id")}
					>
						{idn ? "ID" : "EN"}
					</button>
					{desktop && (
						<button
							type="button"
							onClick={() => {
								navigate("Settings");
								choose(7);
							}}
						>
							Desktop
						</button>
					)}
					{beta && !localPreview && (
						<>
							<button
								type="button"
								className="accountTrigger"
								aria-label={t("Account", "Akun")}
								title={t("Account", "Akun")}
								popoverTarget="accountPanel"
								onClick={() => menu(false)}
							>
								{accountEmail ? (
									accountEmail.charAt(0).toUpperCase()
								) : (
									<CircleUserRound />
								)}
							</button>
							<div
								popover="auto"
								id="accountPanel"
								ref={accountPanel}
								role="dialog"
								aria-label={t("Account", "Akun")}
							>
								<div className="accountIdentity">
									<strong>
										{accountEmail.split("@")[0] ||
											(authMode === "google"
												? t("Google account", "Akun Google")
												: t("Account", "Akun"))}
									</strong>
									{accountEmail && <small>{accountEmail}</small>}
								</div>
								{!demo && data?.syncMode && (
									<button
										type="button"
										onClick={() => {
											accountPanel.current?.hidePopover();
											navigate("Settings");
											choose(4);
										}}
									>
										<RefreshCw />
										{data.syncMode === "account"
											? t("Cloud sync on", "Sinkronisasi aktif")
											: t("Storage & sync", "Penyimpanan & sinkronisasi")}
									</button>
								)}

								{!demo && authMode === "link" && (
									<form method="post" action="/auth/link">
										<button type="submit">
											{t("Link Google account", "Hubungkan akun Google")}
										</button>
									</form>
								)}
								{authMode === "google" && (
									<a href="/guide" target="_blank" rel="noreferrer">
										{t("Getting started", "Panduan awal")}
									</a>
								)}
								{authMode === "google" && (
									<form
										onSubmit={notifyLogout}
										method="post"
										action="/auth/logout"
									>
										<button type="submit">
											<LogOut />
											{t("Sign out", "Keluar")}
										</button>
									</form>
								)}
								{!localPreview && authMode !== "google" && (
									<a onClick={notifyLogout} href="/cdn-cgi/access/logout">
										<LogOut />
										{t("Sign out", "Keluar")}
									</a>
								)}
							</div>
						</>
					)}
				</header>
				<main>
					{desktop && <DesktopNotice t={t} />}
					{offline && entityMode && data?.syncMode === "account" && (
						<div className="sampleNotice" role="status">
							{t(
								"Offline. You can queue one change. Keep this tab open until you reconnect.",
								"Offline. Satu perubahan bisa diantrekan. Biarkan tab terbuka sampai terhubung lagi.",
							)}
						</div>
					)}
					{!modal && data?.queueIssue && (
						<QueueNotice issue={data.queueIssue} t={t} books={data.books} />
					)}
					{data?.syncPercent !== undefined && data.syncPercent >= 85 && (
						<div className="sampleNotice" role="status">
							{t("Sync storage", "Penyimpanan sinkronisasi")} {data.syncPercent}
							%.{" "}
							{t(
								"Back up your library before adding more covers or imports.",
								"Cadangkan koleksi sebelum menambah sampul atau mengimpor lagi.",
							)}
						</div>
					)}
					{beta && demo && (
						<div className="sampleNotice">
							{t("Sample library", "Koleksi contoh")}{" "}
							<a href="/">{t("My library", "Koleksi saya")}</a>
						</div>
					)}
					{data &&
						restored &&
						(page === "Updates" || retainedQueue === scope) && (
							<Updates
								active={page === "Updates"}
								retain={() => retainQueue(scope)}
								reports={reports}
								update={setReports}
								cover={(b) => <Cover b={byId.get(b.id) as Item} mode={mode} />}
								review={() => open("intake")}
								generation={data.generation}
								key={scope}
								scope={"qrub-releases:" + profile + ":" + data.generation}
								books={data.books}
								open={(b) => {
									const item = data.books.find((x) => x.id === b.id);
									if (item) detail(item);
								}}
								t={t}
							/>
						)}
					{!data || !restored ? (
						desktop && error ? (
							<section className="settings">
								<DesktopProfiles id={profile} t={t} />
							</section>
						) : (
							<p>{!error && t("Loading…", "Memuat…")}</p>
						)
					) : page === "Updates" ? null : page === "Activity" ? (
						<>
							<h1>{t(page)}</h1>
							{Array.from(days, ([day, entries]) => (
								<section key={day} className="logDay">
									<h3>{day}</h3>
									{entries.map(line)}
								</section>
							))}
							{!history.some((h) => h.time) &&
								t("No activity yet", "Belum ada aktivitas")}
						</>
					) : page === "Settings" ? (
						<div className="settings">
							<h1>{t("Settings")}</h1>

							<div className="preferences">
								<div className="categories">
									{categories.map((v, i) => (
										<button
											type="button"
											aria-pressed={category === i}
											key={v}
											onClick={() => choose(i)}
										>
											{v}
										</button>
									))}
								</div>
								<div className="options">
									<div className="mobileCategories">
										<button
											type="button"
											onClick={() => choose(0)}
											disabled={!category}
										>
											{t("Back", "Kembali")}
										</button>
										<select
											aria-label={t("Category", "Kategori")}
											value={category}
											onChange={(e) => choose(+e.target.value)}
										>
											{categories.map((v, i) => (
												<option key={v} value={i}>
													{v}
												</option>
											))}
										</select>
									</div>
									{category === 0 && (
										<>
											{row(
												t("Language", "Bahasa"),
												data.preferences
													? t(
															"Save below to share across devices.",
															"Simpan di bawah untuk memakai di perangkat lain.",
														)
													: t("This device", "Perangkat ini"),
												segments(
													"Language",
													lang,
													["id", "en"],
													["Indonesia", "English"],
													language,
												),
											)}
											{row(
												t("Theme", "Tema"),
												t(
													"System follows your device.",
													"Sistem mengikuti perangkat.",
												),
												segments(
													"Theme",
													theme,
													["system", "light", "dark", "oled"],
													[
														t("System", "Sistem"),
														t("Light", "Terang"),
														t("Dark", "Gelap"),
														"OLED",
													],
													paint,
												),
											)}
											{data.preferences && (
												<section>
													<h3>
														{t(
															"Appearance across devices",
															"Tampilan lintas perangkat",
														)}
													</h3>
													<p>
														{t(
															"Save language, theme, motion, library view and home layout to your account. Other devices apply them when you return to qRub. Cover permissions stay local.",
															"Simpan bahasa, tema, gerakan, tampilan koleksi dan tata letak beranda ke akun. Perangkat lain menerapkannya saat kamu kembali ke qRub. Izin sampul tetap lokal.",
														)}
													</p>
													<button
														type="button"
														disabled={pending || offline}
														onClick={() =>
															save({
																action: "preferences",
																value: {
																	lang,
																	theme,
																	motion,
																	view: layoutMode,
																	layout,
																},
																previous: data.preferences,
																tag: data.syncTag,
															})
														}
													>
														{t(
															"Save appearance to account",
															"Simpan tampilan ke akun",
														)}
													</button>
												</section>
											)}
										</>
									)}
									{category === 1 && (
										<>
											{row(
												t("Motion", "Gerakan"),
												t(
													"Emphasize covers as you scroll in Gallery.",
													"Tonjolkan sampul saat menggulir Galeri.",
												),
												segments(
													"Motion",
													motion,
													["off", "subtle", "expressive"],
													[
														t("Off", "Mati"),
														t("Subtle", "Halus"),
														t("Expressive", "Ekspresif"),
													],
													setMotion,
												),
											)}
											{row(
												t("Density", "Kepadatan"),
												t("Gallery columns", "Kolom galeri"),
												segments(
													"Density",
													layout.density,
													["Comfortable", "Balanced", "Compact"],
													["Comfortable", "Balanced", "Compact"].map((v) =>
														t(v),
													),
													(density) => update({ ...layout, density }),
												),
											)}
											<label className="check">
												<input
													type="checkbox"
													checked={layout.wide}
													onChange={() =>
														update({ ...layout, wide: !layout.wide })
													}
												/>
												{t("Wide view", "Tampilan lebar")}
											</label>
										</>
									)}
									{category === 2 && (
										<>
											{row(
												t("Items per shelf", "Item per rak"),
												t(
													"Favorites and saved positions",
													"Favorit dan posisi tersimpan",
												),
												segments(
													"Items",
													String(layout.limit),
													["1", "2", "3", "4", "5"],
													["1", "2", "3", "4", "5"],
													(v) => update({ ...layout, limit: +v }),
												),
											)}
											{layout.order.map((v, i) => (
												<div className="row order" key={v}>
													<GripVertical aria-hidden="true" />
													<label className="check">
														<input
															type="checkbox"
															checked={!layout.hidden.includes(v)}
															onChange={() =>
																update({
																	...layout,
																	hidden: layout.hidden.includes(v)
																		? layout.hidden.filter((x) => x !== v)
																		: [...layout.hidden, v],
																})
															}
														/>
														{t(v)}
													</label>
													{[-1, 1].map((n) => (
														<button
															type="button"
															key={n}
															aria-label={
																t(v) +
																" " +
																(n === 1 ? t("Down", "Turun") : t("Up", "Naik"))
															}
															disabled={!layout.order[i + n]}
															onClick={() => {
																const order = layout.order.slice();
																order.splice(i, 1);
																order.splice(i + n, 0, v);
																update({ ...layout, order });
															}}
														>
															{n === 1 ? "↓" : "↑"}
														</button>
													))}
												</div>
											))}
											<button
												type="button"
												onClick={() => {
													update(defaultLayout);
													changeView("Gallery");
													setContinuous(false);
													setMotion("");
													fold([]);
												}}
											>
												{t("Reset layout", "Reset tata letak")}
											</button>
										</>
									)}
									{category === 3 && (
										<>
											<button type="button" onClick={() => open("batch")}>
												{t("Upload multiple covers", "Unggah beberapa sampul")}
											</button>
											{data.candidate ? (
												coverPanel
											) : (
												<>
													<Enrich
														dex={data.dex}
														books={books}
														t={t}
														detail={detail}
														save={save}
														demo={data.demo || data.candidate}
													/>
													<h2>
														{t(
															"Open Library fallback",
															"Cadangan Open Library",
														)}{" "}
														· {t(mode)}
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
																disabled={
																	data.demo ||
																	data.candidate ||
																	v === mode ||
																	(mode === "off" && v === "paused")
																}
																className={v === "on" ? "primary" : ""}
																onClick={() =>
																	save({ action: "mode", value: v })
																}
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
																	books.filter(
																		(b) =>
																			b.cover.state === v &&
																			!b.cover.ref?.startsWith(
																				"https://uploads.mangadex.org/",
																			),
																	).length,
															)
															.join(" · ")}
													</p>
													<details>
														<summary>
															{t("Open Library review", "Tinjau Open Library")}
														</summary>
														<div className="choices">
															{books
																.filter((b) =>
																	["ambiguous", "failed"].includes(
																		b.cover.state,
																	),
																)

																.map((b) => (
																	<button
																		type="button"
																		key={b.id}
																		onClick={() => detail(b, "cover")}
																	>
																		{t(b.cover.state)} · {b.title}
																	</button>
																))}
														</div>
													</details>
												</>
											)}
										</>
									)}
									{category === 7 && desktop && (
										<DesktopProfiles
											id={profile}
											t={t}
											importFile={() => choose(4)}
										/>
									)}
									{category === 7 &&
										!desktop &&
										beta &&
										!demo &&
										(entityMode || localPreview) && (
											<DataPrivacy
												key={data.syncTag ?? data.storageRevision}
												data={data}
												t={t}
												busy={pending}
												backup={() =>
													save({ action: "export", value: "portable" })
												}
											/>
										)}
									{category === 4 && (
										<>
											{data.syncMode && (
												<section className="syncPrefs">
													<h2>
														{t("Storage & sync", "Penyimpanan & sinkronisasi")}
													</h2>
													<strong>
														{data.syncMode === "account"
															? t("Synced library", "Koleksi tersinkron")
															: t(
																	"This browser only",
																	"Hanya browser ini",
																)}{" "}
														· {books.length} {t("series", "seri")}
													</strong>
													{data.syncMode === "account" ? (
														<>
															<p>
																{t(
																	"Changes save online. Reload or return to this tab for updates. Switching back opens the separate browser copy without replacing it.",
																	"Perubahan tersimpan online. Muat ulang atau kembali ke tab ini untuk memperbarui. Beralih kembali akan membuka salinan browser yang terpisah.",
																)}
															</p>
															<button
																type="button"
																disabled={pending}
																onClick={() =>
																	save({ action: "local" }, undefined, () =>
																		location.reload(),
																	)
																}
															>
																{t(
																	"Use browser copy",
																	"Gunakan salinan browser",
																)}
															</button>
															{!entityMode && (
																<details>
																	<summary>
																		{t(
																			"Remove synced library",
																			"Hapus koleksi tersinkron",
																		)}
																	</summary>
																	<p>
																		{t(
																			"Download Portable JSON first. This deletes the online collection for all your devices.",
																			"Unduh JSON portabel dahulu. Ini menghapus koleksi online untuk seluruh perangkatmu.",
																		)}
																	</p>
																	<button
																		type="button"
																		disabled={pending || !!data.pending}
																		onClick={() => {
																			if (
																				prompt(
																					t(
																						"Type DELETE to remove your online library.",
																						"Ketik DELETE untuk menghapus koleksi online.",
																					),
																				) === "DELETE"
																			)
																				save(
																					{
																						action: "remove-cloud",
																						tag: data.syncTag,
																					},
																					undefined,
																					() => location.reload(),
																				);
																		}}
																	>
																		{t(
																			"Delete online copy",
																			"Hapus salinan online",
																		)}
																	</button>
																</details>
															)}
														</>
													) : data.syncMode === "available" ? (
														<>
															<p>
																{t(
																	"Your account already has a library. Open it separately. This browser copy stays here and will not be merged.",
																	"Akunmu sudah memiliki koleksi. Salinan browser tetap terpisah dan tidak akan digabungkan.",
																)}
															</p>
															<button
																type="button"
																className="primary"
																disabled={pending}
																onClick={() =>
																	save({ action: "connect" }, undefined, () =>
																		location.reload(),
																	)
																}
															>
																{t(
																	"Open synced library",
																	"Buka koleksi tersinkron",
																)}
															</button>
														</>
													) : data.syncMode === "unavailable" ? (
														<p>
															{t(
																"Sync unavailable. Your local library is still here.",
																"Sinkronisasi tidak tersedia. Koleksi lokal tetap tersedia.",
															)}
														</p>
													) : (
														<>
															<p>
																{t(
																	"Back up before clearing site data. To read on other devices, copy your collection, links, history and uploaded covers to Cloudflare. Future edits and import reviews will save online. Your original stays here. The service operator can read synced data.",
																	"Cadangkan sebelum menghapus data situs. Untuk membaca di perangkat lain, salin koleksi, tautan, riwayat dan sampul unggahan ke Cloudflare. Perubahan dan tinjauan impor selanjutnya tersimpan online. Salinan asli tetap di sini. Pengelola layanan bisa membaca data tersinkron.",
																)}
															</p>
															{!!data.pending && (
																<p>
																	{t(
																		"Finish your import review first.",
																		"Selesaikan tinjauan impor dahulu.",
																	)}
																</p>
															)}
															<button
																type="button"
																className="primary"
																disabled={pending || !!data.pending}
																onClick={() => {
																	if (
																		confirm(
																			t(
																				"Copy " +
																					books.length +
																					" series to your account and turn on sync?",
																				"Salin " +
																					books.length +
																					" seri ke akun dan aktifkan sinkronisasi?",
																			),
																		)
																	)
																		save(
																			{
																				action: "migrate",
																				revision: data.storageRevision,
																			},
																			undefined,
																			() => location.reload(),
																		);
																}}
															>
																{t("Turn on sync", "Aktifkan sinkronisasi")}
															</button>
														</>
													)}
													{canCloseAccount && !demo && (
														<details>
															<summary>
																{t("Close account", "Tutup akun")}
															</summary>
															<p>
																{t(
																	"Export a backup first. Delete your online copy before closing. This signs you out everywhere. Browser copies stay on disk but will no longer open, even if you register again.",
																	"Ekspor cadangan dahulu. Hapus salinan daring sebelum menutup akun. Semua sesi akan berakhir. Salinan di browser tetap tersimpan tetapi tidak bisa dibuka lagi meski mendaftar ulang.",
																)}
															</p>
															{data.syncMode === "local" && (
																<button
																	type="button"
																	disabled={pending}
																	onClick={async () => {
																		if (
																			!confirm(
																				t(
																					"Permanently close your qRub account?",
																					"Tutup akun qRub secara permanen?",
																				),
																			)
																		)
																			return;
																		try {
																			const res = await fetch(
																				"/account/close",
																				{
																					method: "POST",
																					headers: {
																						"x-qrub-profile": profile,
																					},
																					redirect: "error",
																				},
																			);
																			if (res.status !== 204) throw Error();
																			notifyLogout();
																			location.replace("/");
																		} catch {
																			alert(
																				t(
																					"Could not close account. Reload and check sync status.",
																					"Gagal menutup akun. Muat ulang dan periksa sinkronisasi.",
																				),
																			);
																		}
																	}}
																>
																	{t("Close my account", "Tutup akun saya")}
																</button>
															)}
														</details>
													)}
												</section>
											)}
											{data.candidate && (
												<button
													className="primary"
													type="button"
													onClick={() => open("intake")}
												>
													{t("Import Companion", "Impor Companion")}
												</button>
											)}
											<button type="button" onClick={() => open("bulk")}>
												{t(
													"Import titles or bookmarks",
													"Impor judul atau bookmark",
												)}
											</button>
											<hr />
											<h2>{t("Backup and restore", "Backup dan pemulihan")}</h2>
											<p>
												{t(
													"Downloads are unencrypted. Portable JSON includes uploaded covers. Plain JSON requires the same uploads. CSV is a summary. Remote covers and Companion scroll points are excluded.",
													"Unduhan tidak terenkripsi. JSON portabel memuat sampul unggahan. JSON biasa memerlukan unggahan yang sama. CSV hanya ringkasan. Sampul daring dan posisi gulir Companion tidak disertakan.",
												)}
												{!beta &&
													t(
														" A second copy stays on the local server.",
														" Salinan kedua disimpan di server lokal.",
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
											{data.syncMode !== "account" && (
												<label>
													{desktop
														? t(
																"Import JSON and review changes",
																"Impor JSON dan tinjau perubahan",
															)
														: t(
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
											)}
											{beta &&
												!desktop &&
												!entityMode &&
												data.syncMode !== "account" && (
													<details>
														<summary>
															{t(
																"Clear this browser library",
																"Kosongkan koleksi browser ini",
															)}
														</summary>
														<p>
															{t(
																"Download a backup first. This removes this profile's collection, uploads and pending imports.",
																"Unduh backup dahulu. Koleksi, unggahan, dan antrean impor profil ini akan dihapus.",
															)}
														</p>
														<button
															type="button"
															onClick={() => {
																if (
																	prompt(
																		t(
																			"Type CLEAR to permanently empty this library.",
																			"Ketik CLEAR untuk menghapus koleksi ini secara permanen.",
																		),
																	) === "CLEAR"
																)
																	save(
																		{
																			action: "erase",
																			revision: data.storageRevision,
																		},
																		undefined,
																		() => location.reload(),
																	);
															}}
														>
															{t("Clear library", "Hapus koleksi")}
														</button>
													</details>
												)}
										</>
									)}
									{beta && category === 6 && (
										<>
											<h2>qRub Companion</h2>
											{!localPreview && (
												<div>
													<CompanionVersion t={t} />
													<a
														href="/qRub-Companion.zip"
														download
														className="primary"
													>
														{t("Download Companion", "Unduh Companion")}
													</a>
													<a href="/guide" target="_blank" rel="noreferrer">
														{t("Setup guide", "Panduan instalasi")}
													</a>
												</div>
											)}
											{desktop ? (
												<p>
													{t(
														"Export Standalone JSON from Companion, then choose the file here. Review each selection before saving. No pairing or automatic sync.",
														"Ekspor JSON Mandiri dari Companion, lalu pilih file di sini. Tinjau pilihan sebelum menyimpan. Tanpa pemasangan atau sinkronisasi otomatis.",
													)}
												</p>
											) : (
												<>
													<small>
														{t("Transfer code", "Kode transfer")} ·{" "}
														{profile.slice(0, 10)}
													</small>
													<p>
														{t(
															"Save selected pages in Standalone, open this tab and choose Send to qRub in the extension. Review before saving. No automatic sync.",
															"Simpan pilihan di Mandiri, buka tab ini lalu pilih Kirim ke qRub di ekstensi. Tinjau sebelum menyimpan. Tanpa sinkronisasi otomatis.",
														)}
													</p>
												</>
											)}
											<button type="button" onClick={() => open("intake")}>
												{t("Import Companion", "Impor Companion")}
											</button>
										</>
									)}
									{!beta && category === 6 && (
										<>
											<h2>qRub Companion</h2>
											{data.candidate && (
												<>
													<p>
														{t("Personal candidate", "Kandidat personal")} ·{" "}
														{data.generation.slice(0, 8)} · {books.length}{" "}
														{t("series", "seri")} · {data.pending}{" "}
														{t("awaiting review", "menunggu tinjauan")}
													</p>
													<button type="button" onClick={() => open("intake")}>
														{t("Import Companion", "Impor Companion")}
													</button>
													<p>
														{t(
															"Pair Companion to read your library, review imports and sync progress for up to 24 hours. Pair again after restarting the server.",
															"Pasangkan Companion untuk membaca koleksi, meninjau impor dan menyinkronkan progres hingga 24 jam. Pasangkan ulang setelah server dimulai ulang.",
														)}
													</p>
												</>
											)}
											{data.candidate ||
											(data.demo && location.port === "4285") ? (
												<>
													{!data.candidate && (
														<p>
															{t(
																"Demo only. Pairing grants library read, import and position updates for 24 hours or until restart. A new code revokes existing connections.",
																"Khusus Demo. Pairing memberi akses baca koleksi, impor dan pembaruan posisi selama 24 jam atau hingga restart. Kode baru mencabut koneksi lama.",
															)}
														</p>
													)}
													<button
														type="button"
														className="primary"
														onClick={() => manage("pair")}
													>
														{t("Create code", "Buat kode")}
													</button>
													<button
														type="button"
														onClick={() => manage("revoke")}
													>
														{t("Revoke", "Cabut akses")}
													</button>
													<h2 role="status">{pairCode}</h2>
													<p>
														{t(
															"One use within two minutes. Enter in the extension only.",
															"Sekali pakai dalam dua menit. Masukkan hanya di ekstensi.",
														)}
													</p>
													{!data.candidate && (
														<a
															href="/demo/library/1"
															target="_blank"
															rel="noreferrer"
														>
															{t(
																"Open sample collection",
																"Buka koleksi contoh",
															)}
														</a>
													)}
												</>
											) : (
												<p>
													{t(
														"Pairing is limited to the 4285 demo.",
														"Pairing hanya untuk demo 4285.",
													)}
												</p>
											)}
										</>
									)}
									{category === 5 && (
										<>
											<h2>
												qRub ·{" "}
												{data.demo
													? "Demo"
													: data.candidate
														? beta
															? t("Web", "Web")
															: t("Personal candidate", "Kandidat personal")
														: "Personal"}
											</h2>
											<p>
												{t(
													"Portable backups include uploads and are unencrypted.",
													"Backup portabel memuat unggahan dan tidak terenkripsi.",
												)}
											</p>
										</>
									)}
								</div>
							</div>
						</div>
					) : (
						<>
							{data.candidate &&
								(home || page === "Library") &&
								(!books.length || !!data.pending) &&
								(data.syncMode === "available" && !data.pending ? (
									<div className="welcome">
										<div>
											<h2>
												{t("Your library is ready", "Koleksimu siap dibuka")}
											</h2>
											<p>
												{t(
													"Open the series you saved on another device.",
													"Buka seri yang kamu simpan di perangkat lain.",
												)}
											</p>
										</div>
										<button
											type="button"
											className="primary"
											disabled={pending}
											onClick={() =>
												save({ action: "connect" }, undefined, () =>
													location.reload(),
												)
											}
										>
											{t("Open synced library", "Buka koleksi tersinkron")}
										</button>
									</div>
								) : (
									<div className="welcome">
										<div>
											<h2>
												{data.pending
													? t(
															"Review Companion imports",
															"Tinjau impor Companion",
														)
													: t(
															"Save your first series",
															"Simpan seri pertamamu",
														)}
											</h2>
											<p>
												{data.pending
													? data.pending +
														t(
															" entries awaiting review",
															" entri menunggu tinjauan",
														)
													: beta
														? t(
																"Use Quick save for a title or link. Already have bookmarks? Bring them in with Companion.",
																"Gunakan Simpan cepat untuk judul atau tautan. Sudah punya bookmark? Impor melalui Companion.",
															)
														: t(
																"Pair from Settings → Companion, or import a standalone backup.",
																"Pasangkan lewat Pengaturan → Companion atau impor backup Mandiri.",
															)}
											</p>
										</div>
										<button
											className="primary"
											type="button"
											onClick={() => open("intake")}
										>
											{data.pending
												? t("Review", "Tinjau")
												: t("Import Companion", "Impor Companion")}
										</button>
									</div>
								))}
							{beta &&
								!desktop &&
								!demo &&
								(home || page === "Library") &&
								((!localStorage.getItem(coverKey + "asura") &&
									books.some((b) => jacketReference(b.cover))) ||
									pendingCovers.length > 0) && (
									<button
										type="button"
										onClick={() => {
											navigate("Settings");
											choose(3);
										}}
									>
										{t("Allow cover sources", "Izinkan sumber sampul")}
										{pendingCovers.length > 0 &&
											" · " +
												pendingCovers[0] +
												(pendingCovers.length > 1
													? " +" + (pendingCovers.length - 1)
													: "")}
									</button>
								)}
							{(home || page === "Library") &&
								eligible > 0 &&
								!consent &&
								coverPanel}
							{home && readingSpot && (
								<div className="readingSpot">
									<div>
										<small>
											{t("From Companion", "Dari Companion")} ·{" "}
											{t("Scroll position", "Posisi gulir")}
										</small>
										<strong>
											{books.find((x) => x.id === readingSpot.id)?.title}
										</strong>
									</div>
									<a
										href={readingSpot.url}
										target="_blank"
										rel="noreferrer"
										className="resume"
									>
										{t("Resume Ch. ", "Lanjut Ch. ")}
										{readingSpot.chapter} · {Math.round(readingSpot.percent)}%{" "}
										<ArrowUpRight />
									</a>
								</div>
							)}
							{(home ? layout.order : ["Library"]).map((widget) => {
								if (home && layout.hidden.includes(widget)) return null;
								if (home && widget === "Library") {
									const sections = [
										{
											label: t("New chapters", "Bab baru"),
											items: newReleases,
											to: beta && !demo ? "Updates" : "Library",
										},
										{
											label: t("Recently added", "Baru ditambahkan"),
											items: newest,
											to: "Library",
										},
										{
											label: t(shelves[1]),
											items: newReleases
												.filter((b) => shelf(b) === shelves[1])
												.sort((a, b) => (gap(a) ?? 0) - (gap(b) ?? 0)),
											to: shelves[1],
										},
									];
									return (
										<div key={widget} className="daily">
											{!active.length && (
												<p>{t("No titles here", "Tidak ada judul di sini")}</p>
											)}
											{sections.map(
												({ label, items, to }) =>
													items.length > 0 && (
														<section key={label}>
															<div className="heading">
																<h2>{label}</h2>
																<button
																	type="button"
																	onClick={() => navigate(to)}
																>
																	{t(to)}
																	<ChevronRight />
																</button>
															</div>
															<div className="grid">
																{items
																	.slice(0, 6)
																	.map((b) => card(b, false, label))}
															</div>
														</section>
													),
											)}
										</div>
									);
								}
								if (widget === "Library")
									return (
										<section key={widget}>
											{" "}
											<div className="heading tools">
												<h1>
													{page === "Home"
														? t("My library", "Koleksi saya")
														: t(page)}{" "}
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
												<div className="views">
													{[LayoutGrid, PanelsTopLeft, List].map((Icon, i) => {
														const v = ["Gallery", "Cards", "List"][i];
														return (
															<button
																key={v}
																type="button"
																title={v}
																aria-label={t(
																	v,
																	["Galeri", "Kartu", "Daftar"][i],
																)}
																aria-pressed={layoutMode === v}
																onClick={() => changeView(v)}
															>
																<Icon />
															</button>
														);
													})}
												</div>
											</div>
											<div className="statuses">
												{[
													"",
													"Reading",
													"Plan to Read",
													"On Hold",
													"Completed",
													"Dropped",
													"Unknown",
												].map((v) => (
													<button
														type="button"
														key={v}
														aria-pressed={filters.status === v}
														onClick={() => filter({ ...filters, status: v })}
													>
														{v ? t(v) : t("All", "Semua")}
													</button>
												))}
											</div>
											<div className="quickFilters">
												<select
													aria-label={t("Position type", "Jenis posisi")}
													value={filters.category}
													onChange={(e) =>
														filter({ ...filters, category: e.target.value })
													}
												>
													<option value="">
														{t("All positions", "Semua posisi")}
													</option>
													{positionTypes.map((v) => (
														<option value={v} key={v}>
															{t(v)}
														</option>
													))}
												</select>
												<button
													type="button"
													aria-pressed={filters.hide}
													onClick={() =>
														filter({ ...filters, hide: !filters.hide })
													}
												>
													{filters.hide && <Check />}
													{t("Hide caught up", "Sembunyikan yang terkejar")}
												</button>
												{!!filtered.length && (
													<button
														type="button"
														disabled={pending}
														onClick={() => removeSeries(filtered)}
													>
														{t("Select series", "Pilih seri")}
													</button>
												)}
												{count > 0 && (
													<button type="button" onClick={clear}>
														{t("Clear filters", "Hapus filter")}
													</button>
												)}
												<select
													aria-label={t("Browsing mode", "Mode jelajah")}
													value={continuous ? "scroll" : "pages"}
													onChange={(e) =>
														setContinuous(e.target.value === "scroll")
													}
												>
													<option value="pages">
														{t("20 per page", "20 per halaman")}
													</option>
													<option value="scroll">
														{t("Continuous scroll", "Gulir berkelanjutan")}
													</option>
												</select>
											</div>
											<Collection
												key={browseKey}
												initialPage={
													paging.key === browseKey ? paging.number : 1
												}
												onPage={(number) =>
													setPaging({ key: browseKey, number })
												}
												items={filtered}
												t={t}
												clear={clear}
												card={card}
												view={layoutMode}
												motion={motion}
												continuous={continuous}
											/>
										</section>
									);
								const fav = widget === "Favorites";
								if (shared && !fav) return null;
								const items = fav ? favorites : continued;
								if (!items.length) return null;
								return (
									<section
										key={widget}
										className={
											fav && items.length === 1 ? "shelf single" : "shelf"
										}
									>
										<div className="heading">
											<h2>
												{shared ? (
													<>
														<Heart fill="currentColor" />
														{t("Continue reading")}
													</>
												) : fav ? (
													t("Favorites")
												) : recent.length ? (
													t("Continue reading", "Lanjut baca")
												) : (
													t("Saved positions", "Posisi tersimpan")
												)}
											</h2>
											{fav && items.length > layout.limit && (
												<button
													type="button"
													onClick={() => navigate("Favorites")}
												>
													{t("View all", "Lihat semua")}
													<ChevronRight />
												</button>
											)}
											<button
												type="button"
												aria-expanded={!folded.includes(widget)}
												aria-label={t("Toggle shelf", "Buka atau tutup rak")}
												onClick={() =>
													fold(
														folded.includes(widget)
															? folded.filter((v) => v !== widget)
															: [...folded, widget],
													)
												}
											>
												<ChevronDown />
											</button>
										</div>
										{!folded.includes(widget) && (
											<div
												className={
													"rail" +
													(items.length === 1 ? " solo" : "") +
													(!fav || shared ? " spotlight" : "")
												}
											>
												{items
													.slice(0, layout.limit)
													.map((b, i) =>
														card(b, true, widget, (!fav || shared) && i === 0),
													)}
											</div>
										)}
									</section>
								);
							})}
							{home && !layout.hidden.includes("Library") && (
								<details className="other">
									<summary>{t("More collections", "Koleksi lainnya")}</summary>{" "}
									<div className="row">
										{[
											"Recently updated",
											shelves[2],
											shelves[3],
											"Plan to Read",
										].map((v) => (
											<button
												type="button"
												key={v}
												onClick={() => {
													navigate(v);
													if (v === "Recently updated") order("Latest update");
												}}
											>
												{t(v)}
												<ChevronRight />
											</button>
										))}
									</div>
								</details>
							)}
							{home && layout.hidden.includes("Library") && (
								<button
									className="more"
									type="button"
									onClick={() => navigate("Library")}
								>
									{t("Library")}
									<ChevronRight />
								</button>
							)}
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
							modal === "intake"
								? t("Import Companion", "Impor Companion")
								: modal === "bulk"
									? t("Import titles or bookmarks", "Impor judul atau bookmark")
									: modal === "batch"
										? t("Upload multiple covers", "Unggah beberapa sampul")
										: modal === "detail"
											? selected
												? displayTitle(selected)
												: ""
											: modal === "filter"
												? "Filter"
												: modal === "replace"
													? desktop
														? t("Preview import", "Pratinjau impor")
														: t(
																"Replace entire library",
																"Ganti seluruh koleksi",
															)
													: t("Quick save", "Simpan cepat")
						}
					>
						{modal === "intake" && data?.candidate && (
							<CompanionImport
								books={books}
								generation={data.generation}
								t={t}
								refresh={refresh}
								done={() => {
									close();
									navigate("Library");
								}}
							/>
						)}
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
						{modal === "bulk" && (
							<ImportList
								t={t}
								books={books}
								close={close}
								commit={(rows) =>
									save({ action: "bulk", rows }, undefined, () => {
										close();
										navigate("Library");
									})
								}
							/>
						)}
						{modal === "batch" && (
							<BatchArt
								t={t}
								close={close}
								books={books}
								upload={async (b, file) => {
									await request({
										generation: data?.generation,
										id: b.id,
										revision: b.revision,
										action: "cover",
										batch: true,
										data: await bytes(file),
									});
									await refresh();
								}}
							/>
						)}
						{modal === "add" && (
							<form
								onSubmit={(e) => {
									e.preventDefault();
									save(
										{ action: "add", title, url, force: dup.length > 0 },
										undefined,
										close,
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
								<button type="button" onClick={() => open("bulk")}>
									{t("Import titles or bookmarks", "Impor judul atau bookmark")}
								</button>
							</form>
						)}
						{modal === "replace" && preview && (
							<>
								{desktop ? (
									<ProgressTransfer
										key={preview.token}
										plan={preview.mergePlan}
										currentImages={preview.currentImages}
										currentHistory={preview.currentHistory}
										pending={pending}
										t={t}
										current={preview.current}
										incoming={preview.incoming}
										images={preview.images}
										openFile={() =>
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
										apply={(mode, ids, phrase) =>
											save(
												{
													action: "import-desktop",
													mode,
													ids,
													phrase,
													token: preview.token,
													confirm: true,
												},
												undefined,
												close,
											)
										}
									/>
								) : (
									<>
										<p>
											{beta
												? t(
														"This will replace this browser library. Download a portable backup first. There is no automatic rollback.",
														"Seluruh koleksi browser ini akan diganti. Unduh backup portabel dahulu. Tidak ada pemulihan otomatis.",
													)
												: t(
														"All current entries will be replaced. A safety snapshot is created first. Online lookup turns off.",
														"Seluruh isi koleksi akan diganti setelah snapshot dibuat. Pencarian online dinonaktifkan.",
													)}
										</p>
										<p>
											{preview.current} → {preview.incoming} · {preview.overlap}{" "}
											{t("overlapping IDs", "ID sama")} · {preview.images}{" "}
											{t("uploads", "unggahan")}
										</p>
									</>
								)}
								<div className="row">
									<button
										type="button"
										onClick={() => {
											save({ action: "cancel" }, undefined, close);
										}}
									>
										{t("Cancel", "Batal")}
									</button>
									{!desktop && (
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
									)}
								</div>
							</>
						)}
						{modal === "detail" && d && selected && (
							<>
								{proof && (
									<p>
										{t("Source", "Sumber")} · {proof.edition}{" "}
										{proof.observed.slice(0, 10)} ·{" "}
										{proof.status === "Up to Date"
											? t("Caught up at import", "Terkejar saat impor")
											: proof.status === "Reading"
												? t("Reading")
												: proof.status}
										<br />
										{[
											sourceRatio(proof),
											proof.read && t("Read ", "Terbaca ") + proof.read,
											proof.latest && t("Latest ", "Terbaru ") + proof.latest,
											proof.next &&
												proof.destination === selectedSource?.url &&
												t("Continue Ch. ", "Lanjut Ch. ") + proof.next,
										]
											.filter(Boolean)
											.join(" · ")}
									</p>
								)}
								<div className="summary">
									<Cover
										key={selected.id}
										b={selected}
										mode={mode}
										status={reportCover}
									/>
									<div>
										<strong>
											{t(selected.status)}
											{selected.position && " · " + t(positionType(selected))}
										</strong>
										<p>
											{sourceRatio(proof) && !selected.position
												? t("No saved position", "Belum ada posisi tersimpan")
												: position(selected)}
											{selected.position === "0" &&
												selected.latest === "0" &&
												selected.scope &&
												selected.scope === selected.latestScope &&
												!selected.stale &&
												" · " + t("Recorded latest 0", "Referensi tercatat 0")}
										</p>
										{releaseLabel(selected, true)}
										<div className="row">
											{resume(selected, true)}
											<small>
												{(selectedSource
													? new URL(selectedSource.url).hostname
													: undefined) ?? t("Choose source", "Pilih sumber")}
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
								{selected.evidence?.some((e) => e !== proof) && (
									<details>
										<summary>
											{t("Other source records", "Catatan sumber lain")}
										</summary>
										{selected.evidence
											.filter((e) => e !== proof)
											.map((e) => (
												<p key={e.signature || e.source}>
													{e.edition} · {e.observed.slice(0, 10)} ·{" "}
													{sourceRatio(e)}{" "}
													{e.read && t("Read ", "Terbaca ") + e.read}{" "}
													{e.next && t("Continue ", "Lanjut ") + e.next}{" "}
													{e.latest && t("Latest ", "Terbaru ") + e.latest}
													<br />
													{e.destination}
												</p>
											))}
									</details>
								)}
								<button
									className="artState"
									type="button"
									onClick={() => section("cover")}
								>
									<ImagePlus />
									{t("Change cover", "Ganti sampul")} ·{" "}
									{data?.dex.entries.some(
										(v) => v.id === selected.id && v.status === "review",
									) || selected.cover.state === "ambiguous"
										? t("Review candidates", "Tinjau kandidat")
										: coverStatus === "ready"
											? t("Available", "Tersedia")
											: coverStatus === "failed"
												? t("Image failed", "Gambar gagal dimuat")
												: coverStatus === "loading"
													? t("Loading image", "Memuat gambar")
													: t(coverStatus || selected.cover.state)}
								</button>
								<button
									type="button"
									disabled={pending}
									onClick={() => removeSeries([selected], true)}
								>
									{t("Delete permanently", "Hapus permanen")}
								</button>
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
												id="position-input"
												value={d.position ?? ""}
												onChange={(e) =>
													change({
														position: e.target.value || null,
														certainty: e.target.value
															? ["estimated", "review"].includes(
																	selected.certainty,
																)
																? selected.certainty
																: "confirmed"
															: "unknown",
													})
												}
											/>
										</label>
										<div className="row">
											<button
												type="button"
												className="primary"
												disabled={
													pending || (!d.position && !selected.position)
												}
												onClick={() =>
													edit(selected, {
														position: d.position,
														certainty: d.certainty,
														scope: d.scope,
													})
												}
											>
												{d.position
													? t("Save ", "Simpan ") + d.position
													: selected.position
														? t("Clear position", "Kosongkan posisi")
														: t("Save position", "Simpan posisi")}
											</button>
											{previousStep(selected) && (
												<button
													type="button"
													disabled={pending}
													onClick={() =>
														progress(selected, previousStep(selected) as string)
													}
												>
													{selected.position?.includes(".") ||
													previousStep(selected)?.includes(".")
														? t("Previous", "Sebelumnya")
														: "−1"}{" "}
													→ {previousStep(selected)}
												</button>
											)}
											{nextStep && (
												<button
													type="button"
													onClick={() => progress(selected, nextStep)}
												>
													{selected.position?.includes(".") ||
													nextStep.includes(".")
														? t("Next", "Berikutnya")
														: "+1"}{" "}
													→ {nextStep}
												</button>
											)}
											<button
												type="button"
												onClick={() =>
													edit(selected, {
														position: null,
														certainty: "unknown",
													})
												}
											>
												{t("Clear", "Kosongkan")}
											</button>
										</div>
										<details>
											<summary>
												{t("Edition & confidence", "Edisi dan kepastian")}
											</summary>{" "}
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
										</details>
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
										{(gap(selected) ?? 0) > 0 &&
											selected.latest &&
											nextStep && (
												<button
													type="button"
													onClick={() =>
														selected.latest &&
														progress(selected, selected.latest)
													}
												>
													{t("Catch up to", "Samakan ke")} {selected.latest}
												</button>
											)}
										<details>
											<summary>
												{t(
													"Latest reference and history",
													"Referensi terbaru dan riwayat",
												)}{" "}
												{selected.latest ?? "-"}{" "}
												{selected.stale && t("Outdated", "Usang")}{" "}
												{selected.observed}
											</summary>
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
												{t(
													"Recorded, not live",
													"Catatan, bukan data langsung",
												)}{" "}
												·{" "}
												{selected.observed ||
													t("Date unknown", "Tanggal tidak diketahui")}
											</p>
											<p>
												{gap(selected) === null
													? !selected.position ||
														!["confirmed", "imported"].includes(
															selected.certainty,
														)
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
												{t("Last opened", "Terakhir dibuka")} ·{" "}
												{selected.opened?.scope} {selected.opened?.label ?? "-"}
												<br />
												{t("completed")} · {selected.completed?.scope}{" "}
												{selected.completed?.label ?? "-"}
											</p>
											{estimate(selected) !== null && (
												<details>
													<summary>
														{t("Estimated distance", "Perkiraan jarak")}
													</summary>
													≈ {estimate(selected)}
												</details>
											)}{" "}
											{selected.info && (
												<details>
													<summary>
														{t(selected.certainty)} ·{" "}
														{t("Import notes", "Catatan impor")} ·{" "}
														{selected.info.shelf}
													</summary>
													<p>
														{selected.info.reason} · {selected.info.answer} ·{" "}
														{selected.info.archive} tab
													</p>
													{selected.info.original && (
														<p>Source · {selected.info.original}</p>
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
														{o.date || "-"} · {o.scope} · {o.label}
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
												(v) =>
													change({ publication: v as Book["publication"] }),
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
																		change({
																			[k]: d[k] === s.id ? null : s.id,
																		})
																	}
																/>
																{k === "resume"
																	? t("Resume", "Lanjut")
																	: t("Preferred", "Utama")}
															</label>
														))}
														{selected.last === s.id && (
															<small>
																{t("Last opened", "Terakhir dibuka")}
															</small>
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
											{jacketReference(selected.cover)
												? "cdn.asurascans.com"
												: selected.cover.ref?.startsWith(
															"https://uploads.mangadex.org/",
														)
													? "MangaDex"
													: t(selected.cover.state)}{" "}
											{!beta && <>· Open Library {t(mode)}</>}
											{selected.cover.state === "failed" &&
												(selected.cover.options
													? t(
															" · No matching covers. Check title or upload.",
															" · Tidak ada hasil. Cek judul atau unggah.",
														)
													: t(
															" · Connection failed. Retry later.",
															" · Gagal terhubung. Coba lagi nanti.",
														))}
										</p>
										{data?.candidate &&
											(jacketReference(selected.cover) ||
												(beta && coverHost(selected.cover, location.origin))) &&
											coverPanel}
										{data && !data.candidate && (
											<Candidates
												dex={data.dex}
												b={selected}
												t={t}
												save={save}
											/>
										)}
										{!data?.candidate &&
											(mode !== "on" || data?.dex.mode !== "all") && (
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
																{
																	action: "cover",
																	op: "choose",
																	value: c.image,
																},
																selected,
															)
														}
													>
														{t("Select", "Pilih")}
													</button>
												</div>
											</div>
										))}
										<label
											className="drop"
											onDragOver={(e) => e.preventDefault()}
											onDrop={(e) => {
												e.preventDefault();
												const f = e.dataTransfer.files[0];
												if (f) void upload(f);
											}}
										>
											{t(
												"Choose, drop or paste an image · JPEG, PNG, WebP up to 6 MB",
												"Pilih, seret atau tempel gambar · JPEG, PNG, WebP hingga 6 MB",
											)}
											<input
												type="file"
												accept="image/jpeg,image/png,image/webp"
												onChange={(e) => {
													const f = e.target.files?.[0];
													if (f) void upload(f);
													e.target.value = "";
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
										{desktop && (
											<RemoteArt
												key={selected.id}
												t={t}
												url={reference}
												upload={async (data) => {
													await save(
														{
															action: "cover",
															data,
															offlineReference: reference,
														},
														selected,
													);
												}}
											/>
										)}
										<small>
											{desktop
												? t(
														"Downloads are optional and contact the displayed host.",
														"Unduhan opsional akan menghubungi host yang ditampilkan.",
													)
												: beta
													? t(
															"Enable supported sources in Settings → Covers. Other links stay as text.",
															"Aktifkan sumber yang didukung di Pengaturan → Sampul. Tautan lain tetap berupa teks.",
														)
													: t(
															"Supported references need online permission. Upload a file for offline access.",
															"Referensi yang didukung perlu izin online. Unggah file untuk akses offline.",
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
						{data?.queueIssue && (
							<QueueNotice issue={data.queueIssue} t={t} books={data.books} />
						)}
						{feedback}
					</Dialog>
				)}
			</div>
		</CoverProviders>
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
const root = document.getElementById("root");
if (root) {
	const mount = () => createRoot(root).render(<App />);
	if (beta)
		start()
			.then(mount)
			.catch(() => {
				if (desktop)
					root.textContent =
						"Could not open Desktop. Restart qRub. / Desktop gagal dibuka. Buka ulang qRub.";
			});
	else mount();
}
