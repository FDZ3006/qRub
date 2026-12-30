import { lookup, sourceFor, pageResult } from "./providers.js";

const hour = 3600000;
const alarm = "qrub-releases";
const allowed = (source) =>
	chrome.permissions.contains({ origins: [source.origin + "/*"] });
export function prune(b) {
	if (!b.watches) return;
	b.watches = b.watches.filter((w) =>
		b.books.some((x) => x.id === w.id && !x.archived && x.url === w.url),
	);
}
export function combine(w, data, now) {
	const next = {
		...w,
		checked: now,
		failed: 0,
		issue: "",
		due: now + 4 * hour,
	};
	if (data.cover) next.cover = data.cover;
	if (data.title) next.title = data.title;
	if (!data.latest) {
		next.issue = "unknown";
		return next;
	}
	if (w.latest !== undefined && Number(data.latest) < Number(w.latest)) {
		next.issue = "older";
		return next;
	}
	if (w.latest !== undefined && Number(data.latest) > Number(w.latest)) {
		next.unseen = true;
		next.changed = now;
	}
	next.latest = data.latest;
	next.latestUrl = data.latestUrl;
	return next;
}
export function selection(book, w) {
	if (!w?.checked || (!w.cover && !w.latest)) return book;
	return {
		...book,
		via: /^(?:www\.)?(?:mangadex\.org|mangafire\.to)$/.test(
			new URL(book.url).hostname,
		)
			? "updates:" + w.language
			: "updates",
		observed: new Date(w.observed || w.checked).toISOString(),
		...(w.latest ? { latest: w.latest, latestUrl: w.latestUrl } : {}),
		...(w.cover && !book.artwork ? { cover: w.cover } : {}),
	};
}
// All durable changes pass through the existing serialized writer. Network I/O
// never holds it. Re-check the subscription after every asynchronous lookup.
export function updates(serial, save) {
	let running = false;
	async function schedule(s) {
		const enabled =
			s.mode === "local" && s.local.watches?.some((w) => w.follow);
		if (enabled) {
			if (!(await chrome.alarms.get(alarm)))
				await chrome.alarms.create(alarm, { periodInMinutes: 15 });
		} else await chrome.alarms.clear(alarm);
	}
	async function scan(token) {
		if (running) throw Error("conflict");
		running = true;
		try {
			const tasks = await serial(async (s) => {
				if (s.mode !== "local") return [];
				const b = s.local;
				prune(b);
				const now = Date.now();
				return (b.watches || [])
					.filter((w) => (token ? w.token === token : w.follow && w.due <= now))
					.sort((a, b) => a.due - b.due)
					.slice(0, 4);
			});
			for (const [i, task] of tasks.entries()) {
				if (i) await new Promise((resolve) => setTimeout(resolve, 1500));
				const source = sourceFor(task.url, task.language);
				if (!source) continue;
				const ready = await serial(
					async (s) =>
						s.mode === "local" &&
						s.local.watches?.some((w) => w.token === task.token) &&
						!(s.local.cooldown?.[source.origin] > Date.now()),
				);
				if (!ready) continue;
				let data, issue;
				try {
					if (!(await allowed(source))) throw Error("denied");
					data = await lookup(source);
				} catch (e) {
					issue = ["rate", "blocked", "denied"].includes(e.message)
						? e.message
						: "unavailable";
				}
				await serial(async (s) => {
					const b = s.local,
						w = b.watches?.find((w) => w.token === task.token);
					if (!w || s.mode !== "local") return;
					const now = Date.now(),
						before = w.latest;
					if (!data) {
						w.failed = Math.min(5, (w.failed || 0) + 1);
						w.due = now + hour * 2 ** w.failed;
						w.issue = issue;
						if (issue === "denied" || issue === "blocked") {
							w.follow = false;
							await schedule(s);
						}
						if (issue === "rate") {
							b.cooldown ??= {};
							b.cooldown[source.origin] = now + hour;
						}
					} else {
						Object.assign(w, combine(w, data, now));
						if (!w.issue) w.observed = now;
					}
					await save(s);
					if (
						w.changed === now &&
						before !== w.latest &&
						w.follow &&
						!w.muted &&
						b.alerts &&
						(await chrome.permissions.contains({
							permissions: ["notifications"],
						}))
					) {
						await chrome.notifications
							.create("release-" + w.token, {
								type: "basic",
								iconUrl: "icon.png",
								title: "qRub",
								message:
									s.lang === "id"
										? "Bab baru tersedia. Buka Pembaruan di Companion."
										: "New chapter available. Open Updates in Companion.",
							})
							.catch(() => {});
					}
				});
			}
		} finally {
			running = false;
		}
	}
	async function command(m) {
		if (m.op === "checkWeb") {
			const source = sourceFor(m.url, m.language);
			if (!source || !(await allowed(source))) throw Error("denied");
			await serial(async (s) => {
				const now = Date.now();
				if (
					s.lastLookup > now - 3000 ||
					s.local.cooldown?.[source.origin] > now
				)
					throw Error("rate");
				s.lastLookup = now;
				await save(s);
			});
			try {
				const data = await lookup(source);
				return {
					...data,
					language: m.language,
					checked: Date.now(),
					issue: data.latest ? "" : "unknown",
				};
			} catch (e) {
				if (e.message === "rate")
					await serial(async (s) => {
						s.local.cooldown ??= {};
						const hint = e.retryAfter;
						const until = /^\d+$/.test(hint)
							? Date.now() + Number(hint) * 1000
							: Date.parse(hint);
						s.local.cooldown[source.origin] = Math.max(
							Date.now() + hour,
							Number.isFinite(until) ? until : 0,
						);
						await save(s);
					});
				return {
					issue:
						e.name === "TimeoutError"
							? "timeout"
							: e instanceof TypeError
								? "network"
								: e.message,
				};
			}
		}
		if (running && m.op === "check") throw Error("conflict");
		const token = await serial(async (s) => {
			if (s.mode !== "local" || m.mode !== "local") throw Error("denied");
			const b = s.local;
			b.watches ??= [];
			const book = b.books.find((x) => x.id === m.id && !x.archived);
			const watch = b.watches.find((w) => w.id === m.id);
			let token;
			if (m.op === "alerts") {
				b.alerts =
					m.on === true &&
					(await chrome.permissions.contains({
						permissions: ["notifications"],
					}));
			} else if (m.op === "forgetWatch") {
				b.watches = b.watches.filter((w) => w.id !== m.id);
			} else if (m.op === "mute") {
				if (watch?.follow) watch.muted = m.on === true;
			} else if (m.op === "seen") {
				if (watch && watch.latest === m.latest) watch.unseen = false;
			} else {
				const source = book && sourceFor(book.url, m.language);
				if (!source || (m.op !== "loaded" && !(await allowed(source))))
					throw Error("denied");
				const now = Date.now();
				if (b.cooldown?.[source.origin] > now) throw Error("rate");

				if (!watch && b.watches.length >= 48) throw Error("limit");
				const reuse = watch?.language === m.language && watch?.url === book.url;
				token = crypto.randomUUID();
				const entry = {
					...(reuse ? watch : {}),
					id: book.id,
					token,
					url: book.url,
					language: m.language,
					follow: m.follow === true,
					attempt: now,
					due: now,
				};
				b.watches = b.watches.filter((w) => w.id !== book.id);
				if (m.op === "loaded") {
					if (source.dex || !Array.isArray(m.links) || m.links.length > 3000)
						throw Error("denied");
					const data = pageResult(source, m.links, m.cover);
					Object.assign(entry, combine(entry, data, now), {
						follow: !!(reuse && watch.follow),
						attempt: watch?.attempt || 0,
					});
					if (!entry.issue) entry.observed = now;
					token = undefined;
				} else if (watch?.attempt > now - 60000) {
					if (!reuse || watch.follow || !entry.follow) throw Error("cooldown");
					entry.due = watch.due;
					token = undefined;
				}
				b.watches.push(entry);
			}
			await save(s);
			await schedule(s);
			return token;
		});
		if (token) await scan(token);
	}
	chrome.permissions.onRemoved.addListener(({ origins, permissions }) => {
		if (!origins?.length && !permissions?.includes("notifications")) return;
		serial(async (s) => {
			const b = s.local;
			let changed = false;
			if (b.alerts && permissions?.includes("notifications")) {
				b.alerts = false;
				changed = true;
			}
			if (origins?.length)
				for (const w of b.watches || []) {
					const source = sourceFor(w.url, w.language);
					if (source && !(await allowed(source))) {
						w.follow = false;
						w.issue = "denied";
						w.token = crypto.randomUUID();
						changed = true;
					}
				}
			if (changed) {
				await save(s);
				await schedule(s);
			}
		});
	});
	chrome.alarms.onAlarm.addListener((a) => {
		if (a.name === alarm) scan().catch(() => {});
	});
	chrome.notifications?.onClicked.addListener((id) => {
		if (id.startsWith("release-"))
			chrome.tabs.create({ url: chrome.runtime.getURL("index.html#updates") });
	});
	chrome.runtime.onStartup.addListener(() => serial(schedule));
	chrome.runtime.onInstalled.addListener(() => serial(schedule));
	return { command, schedule };
}
