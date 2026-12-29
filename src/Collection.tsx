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

// Measure visible slots together before writing any transforms.
function observeRows(grid: HTMLElement, strength: number) {
	const visible = new Set<HTMLElement>();
	const header = document.querySelector(".top"),
		footer = document.querySelector("footer");
	let frame = 0;
	function measure() {
		frame = 0;
		const top = header?.getBoundingClientRect().bottom ?? 0,
			bottom = innerHeight - (footer?.clientHeight ?? 0);
		const half = Math.max(1, (bottom - top) / 2);
		const cards = Array.from(visible, (el) => ({
			el,
			box: (el.querySelector(".slot") ?? el).getBoundingClientRect(),
		}));
		const first = grid.firstElementChild
			?.querySelector(".slot")
			?.getBoundingClientRect();
		const last = grid.lastElementChild
			?.querySelector(".slot")
			?.getBoundingClientRect();
		if (!first || !last) return;
		const center = Math.max(
			first.top + first.height / 2,
			Math.min(last.top + last.height / 2, top + half),
		);
		const dist = (b: DOMRect) =>
			Math.abs(Math.round(b.top) + first.height / 2 - center);
		const nearest = cards.reduce(
			(a, b) => (dist(a.box) <= dist(b.box) ? a : b),
			cards[0],
		);
		for (const { el, box } of cards) {
			const scale = (1 - strength * Math.min(1, dist(box) / half)).toFixed(4);
			if (el.style.getPropertyValue("--scale") !== scale)
				el.style.setProperty("--scale", scale);
			if (Math.abs(box.top - nearest.box.top) < 1) {
				if (!el.dataset.current) el.dataset.current = "true";
			} else el.removeAttribute("data-current");
		}
	}
	function schedule() {
		if (!frame) frame = requestAnimationFrame(measure);
	}
	const observer = new IntersectionObserver((entries) => {
		for (const e of entries)
			if (e.isIntersecting) visible.add(e.target as HTMLElement);
			else {
				visible.delete(e.target as HTMLElement);
				e.target.removeAttribute("data-current");
			}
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
		cancelAnimationFrame(frame);
		observer.disconnect();
		resize.disconnect();
		window.removeEventListener("scroll", scroll);
		window.removeEventListener("resize", schedule);
		grid.removeEventListener("pointermove", pointer);
		grid.removeAttribute("data-scrolled");
		for (const el of grid.children) {
			el.removeAttribute("data-current");
			(el as HTMLElement).style.removeProperty("--scale");
		}
	};
}
export function Collection<T extends { id: string }>({
	initialPage,
	onPage,
	items,
	view,
	continuous,
	motion,
	card,
	t,
	clear,
}: {
	initialPage: number;
	onPage: (number: number) => void;
	items: T[];
	view: string;
	continuous: boolean;
	motion: string;
	card: (v: T) => ReactNode;
	t: Translate;
	clear: () => void;
}) {
	const [number, set] = useState(initialPage);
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
		if (!grid.current || motion === "off" || view !== "Gallery" || !ids) return;
		return observeRows(grid.current, motion === "expressive" ? 0.1 : 0.045);
	}, [motion, view, ids]);
	function jump(n: number) {
		if (n === page || n < 1 || n > total) return;
		moving.current = true;
		set(n);
		onPage(n);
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
					{start + 1}-{start + shown.length} {t("of", "dari")} {items.length}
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
				className={
					view === "List"
						? "compact"
						: view === "Cards"
							? "compact cards"
							: "grid"
				}
				data-focus={motion !== "off" && view === "Gallery" ? "on" : undefined}
			>
				{shown.map((v) => card(v))}
			</div>
			{paged && <Pager page={page} total={total} jump={jump} t={t} />}
		</div>
	);
}
