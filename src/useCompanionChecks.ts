import { useCallback, useEffect, useRef, useState } from "react";
import { profile, verifySession } from "./runtime.ts";
import { companionRoute, type Report, type Row } from "./sourceChecks.ts";
import { readerOrigin } from "./transfer.ts";

type Result = { data: Report } | { error: string };
type Job = {
	id: string;
	owner: string;
	ticket: string;
	generation: string;
	language: string;
	rows: Map<string, Row[]>;
	tokens: Map<string, string>;
	expires: number;
	running?: string;
	failures: Map<string, { code: string; count: number }>;
};
function sites(job?: Job) {
	const groups = new Map<string, number>();
	if (job)
		for (const [url, rows] of job.rows) {
			const site = new URL(url).origin;
			groups.set(site, (groups.get(site) ?? 0) + rows.length);
		}
	return [...groups].map(([origin, count]) => ({ origin, count }));
}
function parse(raw: Report, origin: string): Result | undefined {
	if (!raw || typeof raw !== "object") return;
	if (raw.issue && raw.issue !== "unknown")
		return {
			error: [
				"rate",
				"blocked",
				"network",
				"timeout",
				"redirect",
				"missing",
				"limit",
				"denied",
				"dynamic",
				"paused",
				"challenge",
			].includes(raw.issue)
				? raw.issue
				: "unavailable",
		};
	const { latest, latestUrl, cover } = raw;
	if (
		latest !== undefined &&
		(typeof latest !== "string" || !/^\d{1,6}(?:\.\d{1,4})?$/.test(latest))
	)
		return;
	if (
		latestUrl !== undefined &&
		(typeof latestUrl !== "string" ||
			latestUrl.length > 1500 ||
			readerOrigin(latestUrl) !== origin)
	)
		return;
	if (
		cover !== undefined &&
		(typeof cover !== "string" || cover.length > 1500 || !readerOrigin(cover))
	)
		return;
	return {
		data: { latest, latestUrl, cover, checked: new Date().toISOString() },
	};
}
export function useCompanionChecks(
	generation: string,
	report: (row: Row, result: Result) => void,
) {
	const active = useRef<Job | undefined>(undefined);
	const cache = useRef(new Map<string, { until: number; data: Report }>());
	const [waiting, set] = useState<ReturnType<typeof sites>>([]);
	const [installed, version] = useState("");
	const [running, markRunning] = useState("");
	const [allowed, grant] = useState<string[]>();
	const send = useRef(report);
	send.current = report;
	const stop = useCallback(() => {
		const rows = active.current?.rows;
		active.current = undefined;
		set([]);
		markRunning("");
		return rows ? [...rows.values()].flat() : [];
	}, []);
	function begin(rows: Row[], language: string) {
		const job: Job = {
			id: crypto.randomUUID(),
			owner: profile,
			ticket: document.documentElement.dataset.qrub || "",
			generation,
			language,
			rows: new Map(),
			tokens: new Map(),
			failures: new Map(),
			expires: Date.now() + 3600000,
		};
		for (const r of rows) {
			const url = r.source.url;
			const hit = cache.current.get(language + url);
			if (hit && hit.until > Date.now()) report(r, { data: hit.data });
			else {
				const group = job.rows.get(url) ?? [];
				group.push(r);
				job.rows.set(url, group);
			}
		}
		grant(undefined);
		active.current = job.rows.size ? job : undefined;
		set(sites(active.current));
	}
	useEffect(() => {
		if (!waiting.length) return;
		const root = document.documentElement;
		root.dataset.checkQueue = "1";
		const timer = window.setInterval(() => {
			const job = active.current;
			if (job && job.expires <= Date.now()) {
				for (const row of stop()) send.current(row, { error: "expired" });
			}
		}, 5000);
		return () => {
			clearInterval(timer);
			delete root.dataset.checkQueue;
		};
	}, [waiting.length, stop]);
	useEffect(() => {
		const root = document.documentElement;
		const detect = () => version(root.dataset.companionInstalled || "");
		detect();
		const observer = new MutationObserver(detect);
		observer.observe(root, {
			attributes: true,
			attributeFilter: ["data-companion-installed"],
		});
		async function exchange(event: Event) {
			const msg = (event as CustomEvent).detail;
			const job = active.current;
			const valid = () =>
				job &&
				job === active.current &&
				job.owner === profile &&
				job.generation === generation &&
				job.expires > Date.now() &&
				job.ticket &&
				job.ticket === msg?.ticket &&
				job.ticket === root.dataset.qrub &&
				root.dataset.profile === profile.slice(0, 10) &&
				!document.hidden &&
				!root.dataset.paused &&
				navigator.onLine;
			if (
				job &&
				msg?.ticket === job.ticket &&
				msg.request?.job === job.id &&
				msg.request.op === "idle"
			) {
				job.running = undefined;
				markRunning("");
				document.dispatchEvent(
					new CustomEvent("qrub-check-reply", {
						detail: { id: msg.id, result: true },
					}),
				);
				return;
			}
			if (!job || !valid()) return;
			const reply = (result: unknown) =>
				document.dispatchEvent(
					new CustomEvent("qrub-check-reply", {
						detail: { id: msg.id, result },
					}),
				);
			const req = msg.request;
			if (req?.op === "peek") {
				try {
					await verifySession();
				} catch {
					return;
				}
				if (!valid()) return;
				reply({
					job: job.id,
					language: job.language,
					sites: sites(job),
					running: job.running,
				});
				return;
			}
			if (req?.job !== job.id || req.language !== job.language) return;
			if (req.op === "permissions" && Array.isArray(req.allowed)) {
				grant(
					sites(job)
						.filter((s) => req.allowed.includes(s.origin))
						.map((s) => s.origin),
				);
				if (req.selected === true) {
					for (const [link, rows] of job.rows) {
						if (req.allowed.includes(new URL(link).origin)) continue;
						for (const row of rows) send.current(row, { error: "skipped" });
						job.rows.delete(link);
						job.tokens.delete(link);
					}
					set(sites(job));
				}
				reply(true);
				return;
			}
			const url = [...job.rows.keys()].find(
				(u) => companionRoute(u, job.language)?.origin === req.origin,
			);
			if (!url) return;
			try {
				await verifySession();
			} catch {
				return;
			}
			if (!valid() || !job.rows.has(url)) return;
			if (req.op === "next") {
				const nonce = crypto.randomUUID();
				job.tokens.set(url, nonce);
				job.running = req.origin;
				markRunning(req.origin);
				reply({ url, nonce });
			} else if (
				req.op === "result" &&
				req.url === url &&
				req.nonce &&
				req.nonce === job.tokens.get(url)
			) {
				const result = parse(req.data, req.origin) ?? { error: "unavailable" };
				if ("data" in result)
					cache.current.set(job.language + url, {
						data: result.data,
						until: Date.now() + 900000,
					});
				for (const row of job.rows.get(url) ?? []) send.current(row, result);
				job.rows.delete(url);
				job.tokens.delete(url);
				const prior = job.failures.get(req.origin);
				if ("error" in result) {
					const count = prior?.code === result.error ? prior.count + 1 : 1;
					job.failures.set(req.origin, { count, code: result.error });
					if (
						count >= 3 ||
						["rate", "blocked", "challenge", "denied"].includes(result.error)
					) {
						for (const [link, rows] of job.rows) {
							if (new URL(link).origin !== req.origin) continue;
							for (const row of rows) send.current(row, { error: "paused" });
							job.rows.delete(link);
							job.tokens.delete(link);
						}
					}
				} else job.failures.delete(req.origin);
				if (!job.rows.size) {
					active.current = undefined;
					markRunning("");
				}
				set(sites(job));
				reply({ more: sites(job).some((s) => s.origin === req.origin) });
			}
		}
		document.addEventListener("qrub-check", exchange);
		return () => {
			active.current = undefined;
			observer.disconnect();
			document.removeEventListener("qrub-check", exchange);
		};
	}, [generation]);
	return { begin, stop, waiting, allowed, installed, running };
}
