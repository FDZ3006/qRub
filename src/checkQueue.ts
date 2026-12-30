// One foreground tab owns the queue. Requests for one public ID share a result.
// The review engine accepts at most one source per title in a single pass.
export function reviewBatch<T extends { row: { book: { id: string } } }>(
	ready: T[],
) {
	const titles = new Set<string>();
	const result: T[] = [];
	for (const item of ready) {
		if (titles.has(item.row.book.id)) continue;
		titles.add(item.row.book.id);
		result.push(item);
		if (result.length === 200) break;
	}
	return result;
}
export class RateLimit extends Error {
	readonly delay: number;
	constructor(delay: number) {
		super("rate");
		this.delay = delay;
	}
}
export function retryDelay(value: string | null, now = Date.now()) {
	if (!value) return 60000;
	const ms = /^\d+$/.test(value)
		? Number(value) * 1000
		: Date.parse(value) - now;
	return Number.isFinite(ms) ? Math.max(1000, ms) : 60000;
}
function sleep(ms: number, signal: AbortSignal) {
	return new Promise<void>((resolve) => {
		function finish() {
			clearTimeout(timer);
			signal.removeEventListener("abort", finish);
			resolve();
		}
		const timer = setTimeout(finish, ms);
		signal.addEventListener("abort", finish, { once: true });
		if (signal.aborted) finish();
	});
}
export type Progress = {
	completed: number;
	total: number;
	seconds: number;
	title: string;
	reason?: string;
};
export async function checkQueue<R, D>(
	rows: R[],
	options: {
		signal: AbortSignal;
		key: (r: R) => string;
		title: (r: R) => string;
		cached: (r: R) => D | undefined;
		cooldown?: (data: D) => number;
		limits?: { until: number };
		lookup: (r: R) => Promise<D>;
		report: (r: R, result: { data: D } | { error: string }) => void;
		progress: (p: Progress) => void;
		spacing: number;
		valid: () => boolean;
		sleep?: typeof sleep;
		now?: () => number;
		jitter?: () => number;
	},
) {
	const {
		signal,
		key,
		title,
		lookup,
		cached,
		report,
		progress,
		valid,
		spacing,
		now = Date.now,
	} = options;
	const wait = options.sleep ?? sleep;
	const limits = options.limits ?? { until: 0 };
	const groups = new Map<string, R[]>();
	for (const r of rows) {
		const k = key(r);
		const entries = groups.get(k);
		if (entries) entries.push(r);
		else groups.set(k, [r]);
	}
	const total = rows.length;
	let completed = 0,
		next = 0,
		pace = spacing;
	const finish = (k: string, result: { data: D } | { error: string }) => {
		for (const row of groups.get(k) ?? []) {
			report(row, result);
			completed++;
		}
		groups.delete(k);
	};
	const active = () => !signal.aborted && valid();
	const stop = (reason: string) => ({
		remaining: [...groups.values()].flat(),
		reason,
	});
	for (const [k, [r]] of groups) {
		if (!active()) return stop("stopped");
		const data = cached(r);
		if (data) finish(k, { data });
	}
	for (const [k, [row]] of groups) {
		let retries = 0;
		for (;;) {
			if (!active()) return stop("stopped");
			const hit = cached(row);
			if (hit) {
				finish(k, { data: hit });
				break;
			}
			const rate = limits.until > now();
			const delay = Math.max(0, Math.max(next, limits.until) - now());
			if (rate && delay > 90000) return stop("rate");
			const status = {
				completed,
				total,
				title: title(row),
				seconds: Math.ceil((delay + (groups.size - 1) * pace + 1500) / 1000),
			};
			progress({ ...status, reason: rate || retries ? "rate" : undefined });
			if (delay) await wait(delay, signal);
			if (!active()) return stop("stopped");
			const start = now();
			next = start + pace;
			try {
				const data = await lookup(row);
				if (!active()) return stop("stopped");
				finish(k, { data });
				const hold = options.cooldown?.(data) ?? 0;
				if (hold) {
					limits.until = now() + hold;
					if (groups.size) return stop("rate");
				}
				pace = Math.max(spacing, Math.round(pace * 0.85));
				break;
			} catch (e) {
				if (!active()) return stop("stopped");
				const error = e instanceof Error ? e.message : "network";
				if (error === "rate") {
					const retry = e instanceof RateLimit ? e.delay : 60000;
					limits.until = now() + retry;
					if (++retries > 2 || retry > 90000) return stop("rate");
					pace = Math.min(spacing * 2, pace + 1500);
					next =
						Math.max(next, limits.until) +
						Math.floor((options.jitter ?? Math.random)() * 1000);
					continue;
				}
				if (error === "session" || error === "offline") return stop(error);
				finish(k, { error });
				break;
			}
		}
	}
	return stop("");
}
