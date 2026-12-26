import {
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	type ReactNode,
} from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

const size = 20;
type Translate = (en: string, id: string) => string;
export function usePreference(key: string, fallback = false) {
	const [saved, set] = useState(() => localStorage.getItem(key));
	return [
		saved === null ? fallback : saved === "true",
		(value: boolean) => {
			localStorage.setItem(key, String(value));
			set(String(value));
		},
	] as const;
}

function Pager({
	page,
	total,
	jump,
	t,
}: {
	page: number;
	total: number;
	jump: (n: number) => void;
	t: Translate;
}) {
	const pages = [
		...new Set(
			[1, page - 1, page, page + 1, total].filter((n) => n >= 1 && n <= total),
		),
	].sort((a, b) => a - b);
	return (
		<fieldset className="pager" aria-label={t("Pages", "Halaman")}>
			<button
				type="button"
				disabled={page === 1}
				aria-label={t("Previous page", "Halaman sebelumnya")}
				onClick={() => jump(page - 1)}
			>
				<ChevronLeft />
			</button>
			{pages.map((n, i) => (
				<span key={n}>
					{n > pages[i - 1] + 1 && <span aria-hidden="true">…</span>}
					<button
						type="button"
						aria-label={t("Page ", "Halaman ") + n}
						aria-current={n === page ? "page" : undefined}
						onClick={() => jump(n)}
					>
						{n}
					</button>
				</span>
			))}
			<button
				type="button"
				disabled={page === total}
				aria-label={t("Next page", "Halaman berikutnya")}
				onClick={() => jump(page + 1)}
			>
				<ChevronRight />
			</button>
		</fieldset>
	);
}

// Only read visible, untransformed card boxes once scrolling settles.
function observeRows(grid: HTMLElement) {
	const visible = new Set<HTMLElement>();
	const header = document.querySelector(".top"),
		footer = document.querySelector("footer");
	let active: HTMLElement[] = [];
	let timer = 0;
	function measure() {
		const top = header?.getBoundingClientRect().bottom ?? 0;
		const bottom = window.innerHeight - (footer?.clientHeight ?? 0);
		const center = (top + bottom) / 2;
		const rows = new Map<number, { cards: HTMLElement[]; distance: number }>();
		for (const card of visible) {
			const box = card.getBoundingClientRect();
			if (box.bottom <= top || box.top >= bottom) continue;
			const y = Math.round(box.top);
			const row = rows.get(y) ?? {
				cards: [],
				distance: Math.abs(box.top + box.height / 2 - center),
			};
			row.cards.push(card);
			rows.set(y, row);
		}
		const list = [...rows.values()];
		if (!list.length) return;
		const bounds = grid.getBoundingClientRect();
		const pinned = bounds.top >= top - 10 || bounds.bottom <= bottom + 10;
		const target =
			bounds.top >= top - 10
				? list.find((r) =>
						r.cards.includes(grid.firstElementChild as HTMLElement),
					)
				: bounds.bottom <= bottom + 10
					? list.find((r) =>
							r.cards.includes(grid.lastElementChild as HTMLElement),
						)
					: undefined;
		const best =
			target ?? list.reduce((a, b) => (a.distance < b.distance ? a : b));
		const old = list.find((r) => r.cards.includes(active[0]));
		const next = (
			!pinned && old && old.distance < best.distance + 32 ? old : best
		).cards;
		if (
			next.length === active.length &&
			next.every((el) => active.includes(el))
		)
			return;
		for (const el of active) el.removeAttribute("data-current");
		for (const el of next) el.dataset.current = "true";
		active = next;
	}
	function schedule() {
		window.clearTimeout(timer);
		timer = window.setTimeout(measure, 85);
	}
	const observer = new IntersectionObserver((entries) => {
		for (const e of entries)
			if (e.isIntersecting) visible.add(e.target as HTMLElement);
			else visible.delete(e.target as HTMLElement);
		schedule();
	});
	for (const card of grid.children) observer.observe(card);
	const resize = new ResizeObserver(schedule);
	resize.observe(grid);
	if (header) resize.observe(header);
	const scroll = () => {
		if (!grid.dataset.scrolled) grid.dataset.scrolled = "true";
		schedule();
	};
	const pointer = (e: PointerEvent) => {
		if (e.pointerType === "mouse" && (e.movementX || e.movementY))
			grid.removeAttribute("data-scrolled");
	};
	window.addEventListener("scroll", scroll, { passive: true });
	window.addEventListener("resize", schedule);
	grid.addEventListener("pointermove", pointer);
	return () => {
		window.clearTimeout(timer);
		observer.disconnect();
		resize.disconnect();
		window.removeEventListener("scroll", scroll);
		window.removeEventListener("resize", schedule);
		grid.removeEventListener("pointermove", pointer);
		grid.removeAttribute("data-scrolled");
		for (const el of active) el.removeAttribute("data-current");
	};
}
export function Collection<T extends { id: string }>({
	items,
	list,
	continuous,
	focus,
	card,
	t,
	clear,
}: {
	items: T[];
	list: boolean;
	continuous: boolean;
	focus: boolean;
	card: (v: T) => ReactNode;
	t: Translate;
	clear: () => void;
}) {
	const [number, set] = useState(1);
	const total = Math.max(1, Math.ceil(items.length / size));
	const page = continuous ? 1 : Math.min(number, total);
	const start = (page - 1) * size;
	const shown = continuous ? items : items.slice(start, start + size);
	const results = useRef<HTMLDivElement>(null),
		grid = useRef<HTMLDivElement>(null);
	const moving = useRef(false);
	const ids = shown.map((b) => b.id).join("|");
	useLayoutEffect(() => {
		if (page !== number) set(page);
		if (!moving.current) return;
		moving.current = false;
		const el = results.current;
		if (!el) return;
		el.focus({ preventScroll: true });
		const header =
			document.querySelector(".top")?.getBoundingClientRect().bottom ?? 0;
		window.scrollBy(0, el.getBoundingClientRect().top - header - 12);
	}, [page, number]);
	useEffect(() => {
		if (!grid.current || !focus || list || !ids) return;
		return observeRows(grid.current);
	}, [focus, list, ids]);
	function jump(n: number) {
		if (n === page || n < 1 || n > total) return;
		moving.current = true;
		set(n);
	}
	const paged = total > 1 && !continuous;
	if (!shown.length)
		return (
			<p role="status">
				{t("No titles here", "Tidak ada judul di sini")}{" "}
				<button type="button" onClick={clear}>
					{t("Clear filters", "Hapus filter")}
				</button>
			</p>
		);
	return (
		<div ref={results} className="results" tabIndex={-1}>
			<div className="range">
				<span key={page} role="status" aria-live="polite" aria-atomic="true">
					{start + 1}–{start + shown.length} {t("of", "dari")} {items.length}
					{paged && " · " + t("Page", "Halaman") + " " + page + "/" + total}
				</span>
				{paged && (
					<div>
						<button
							type="button"
							disabled={page === 1}
							aria-label={t("Previous", "Sebelumnya")}
							onClick={() => jump(page - 1)}
						>
							<ChevronLeft />
						</button>
						<button
							type="button"
							disabled={page === total}
							aria-label={t("Next", "Berikutnya")}
							onClick={() => jump(page + 1)}
						>
							<ChevronRight />
						</button>
					</div>
				)}
			</div>
			<div
				ref={grid}
				className={list ? "compact" : "grid"}
				data-focus={focus && !list ? "on" : undefined}
			>
				{shown.map((v) => card(v))}
			</div>
			{paged && <Pager page={page} total={total} jump={jump} t={t} />}
		</div>
	);
}
