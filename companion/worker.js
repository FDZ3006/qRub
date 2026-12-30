import { betaTab } from "./beta.js";
import { sourceFor } from "./providers.js";
import { prune, updates } from "./updates.js";
import { readCards } from "./cards.js";
import { draft, mergeDraft, safeCandidate } from "./import.js";
import {
	readerOrigin,
	readerMatch,
	entry,
	identity,
	cleanLink,
} from "./transfer.js";
import { compare, root, libraryPage } from "./import.js";
const uuid = () => crypto.randomUUID();
const bucket = () => ({ books: [], inbox: [], queue: [], pages: 0 });
const initial = () => ({
	client: uuid(),
	endpoint: root,
	lang: "en",
	mode: "local",
	local: bucket(),
	profiles: {},
	track: "manual",
	restore: "ask",
});
const active = (s) => (s.mode === "local" ? s.local : s.profiles[s.mode]);
const check = (ok, reason = "invalid") => {
	if (!ok) throw Error(reason);
};
const storage = chrome.storage.local;
const protect = storage.setAccessLevel?.({ accessLevel: "TRUSTED_CONTEXTS" });
async function save(s) {
	prune(s.local);
	try {
		await storage.set({ state: s });
	} catch {
		chrome.action.setBadgeText({ text: "!" });
		throw Error("quota");
	}
}
let lock = Promise.resolve();
function serial(fn) {
	const next = lock.then(async () => {
		await protect;
		const state = (await storage.get("state")).state || initial();
		// An old demo token must never be sent to a new loopback endpoint.
		if (state.endpoint !== root) {
			state.endpoint = root;
			state.mode = "local";
			state.track = "manual";
			delete state.key;
			delete state.pending;
			for (const b of [state.local, ...Object.values(state.profiles)]) {
				for (const r of b.inbox) r.review = true;
			}
			await save(state);
		}
		return fn(state);
	});
	lock = next.catch(() => {});
	return next;
}
async function request(payload, key) {
	const res = await fetch(root + "/companion", {
		method: "POST",
		cache: "no-store",
		credentials: "omit",
		redirect: "error",
		referrerPolicy: "no-referrer",
		headers: {
			"Content-Type": "application/json",
			"X-qrub": "companion-v1",
			...(key ? { Authorization: key } : {}),
		},
		body: JSON.stringify(payload),
		signal: AbortSignal.timeout(6000),
	});
	if (!res.ok)
		throw Error(
			res.status === 403
				? "denied"
				: res.status === 409
					? "conflict"
					: "invalid",
		);
	return res.json();
}
function retry(seconds = 1) {
	chrome.alarms.create("send", { when: Date.now() + seconds * 1000 });
}
async function sync(s, force = false) {
	const b = active(s);
	if (
		s.mode === "local" ||
		!s.key ||
		(!force && ["conflict", "failed", "denied"].includes(b.status))
	)
		return;
	const event = b.queue[0];
	if (event) {
		b.sent = event.id;
		await save(s);
	}
	try {
		const result = await request(
			{ profile: s.mode, client: s.client, event },
			s.key,
		);
		check(!event || result.ack === event.id);
		if (event) b.queue.shift();
		b.sent = null;
		b.reviewCount = result.pending;
		b.attempts = 0;
		b.status = "synced";
		if (!b.queue.length) {
			const assets = new Map(b.books.map((x) => [x.id, x]));
			b.books = result.books.map((x) => ({
				...x,
				artwork: assets.get(x.id)?.artwork || "",
				suggest: assets.get(x.id)?.suggest,
			}));
			b.undo = null;
		}
	} catch (e) {
		if (e.message === "denied") {
			delete s.key;
			b.status = "denied";
		} else if (["conflict", "invalid"].includes(e.message))
			b.status = "conflict";
		else {
			b.attempts = (b.attempts || 0) + 1;
			b.status = b.attempts >= 4 ? "failed" : "offline";
		}
	}
	if (b.queue.length && !["failed", "conflict", "denied"].includes(b.status))
		retry(2 ** b.attempts);
	await save(s);
}
function project(b, items) {
	for (const item of items) {
		const { id, rev, op, row, value, anchor } = item;
		let book = b.books.find((x) => x.id === id);
		if (op === "new") {
			check(
				!book && !b.books.some((x) => row.url && x.links.includes(row.url)),
				"conflict",
			);
			book = {
				...row,
				id,
				rev: 0,
				manual: !!row.position,
				ratio: item.ratio || "",
				position: row.position || row.lastRead || "",
				links: [],
				anchors: [],
			};
			b.books.unshift(book);
		}
		check(book && book.rev === rev && !book.archived, "conflict");
		if (row) {
			const links = [row.url, row.resume, row.latestUrl].filter(Boolean);
			check(
				!b.books.some(
					(x) => x !== book && links.some((url) => x.links.includes(url)),
				),
				"conflict",
			);
			if (op === "link") {
				check(row.url && !book.links.includes(row.url), "conflict");
				book.linked ??= [];
				const { url, latest, latestUrl, observed, edition } = row;
				book.linked.push({ url, latest, latestUrl, observed, edition });
			}
			book.links = [...new Set([...book.links, ...links])];
			if (!book.artwork && row.artwork) book.artwork = row.artwork;
		}
		if (op === "position" || op === "complete") {
			book.position = value;
			book.manual = true;
			if (op === "complete") book.completed = value;
			delete book.suggest;
		}
		if (op === "anchor")
			book.anchors = [
				...book.anchors.filter((a) => a.url !== anchor.url),
				anchor,
			].slice(-300);
		if (op === "open") {
			book.opened = anchor.chapter;
			if (!book.links.some((l) => l.split("#")[0] === anchor.url))
				book.links.push(anchor.url);
		}
		book.rev++;
	}
}
function commit(s, items) {
	const b = active(s);
	check(
		items.length &&
			items.length <= 200 &&
			JSON.stringify(items).length < 3000000,
		"limit",
	);
	const last = b.queue.at(-1);
	const first = items[0];
	if (
		first.op === "anchor" &&
		last &&
		last.id !== b.sent &&
		last.items[0].op === "anchor" &&
		last.items[0].id === first.id &&
		last.items[0].anchor.url === first.anchor.url
	) {
		last.items[0].anchor = first.anchor;
		const book = b.books.find((x) => x.id === first.id);
		book.anchors = book.anchors.map((a) =>
			a.url === first.anchor.url ? first.anchor : a,
		);
		return;
	}
	const id = uuid();
	if (s.mode === "local" && first.op !== "anchor" && first.op !== "open")
		b.undo = {
			before: b.books.filter((x) => items.some((i) => i.id === x.id)),
			ids: items.map((i) => i.id),
		};
	if (
		s.mode === "local" &&
		["open", "anchor"].includes(first.op) &&
		b.undo?.ids.includes(first.id)
	)
		delete b.undo;
	project(b, items);
	if (s.mode !== "local") {
		b.queue.push({ version: 1, id, profile: s.mode, items });
		if (!["conflict", "failed", "denied"].includes(b.status)) {
			b.status = "pending";
			retry();
		}
	}
}
function batches(b) {
	return b.batches ?? (b.inbox.length ? [{ id: "legacy", rows: b.inbox }] : []);
}
function rebuild(b, groups) {
	const map = new Map();
	b.batches = groups.filter((g) => g.rows.length);
	b.pages = b.batches.length;
	b.duplicates = 0;
	for (const group of b.batches) {
		b.duplicates = 0;
		for (const row of group.rows) {
			const k = identity(row);
			if (map.has(k)) {
				mergeDraft(map.get(k), row);
				b.duplicates++;
			} else map.set(k, { ...row });
		}
	}
	check(map.size <= 1000, "limit");
	b.inbox = [...map.values()];
	b.version = uuid();
}
function stage(b, rows) {
	check(Array.isArray(rows) && rows.length <= 500, "limit");
	if (!rows.length) return;
	rebuild(b, [...batches(b), { id: uuid(), rows: rows.map(draft) }]);
}
function asEntry(b) {
	const {
		title,
		url,
		resume,
		next,
		latest,
		latestUrl,
		position,
		artwork,
		edition,
		via,
		cover,
		status,
		lastRead,
		observed,
	} = b;
	return entry(
		Object.fromEntries(
			Object.entries({
				title,
				url,
				resume,
				next,
				latest,
				latestUrl,
				position: b.manual ? position : "",
				artwork,
				edition,
				via,
				cover,
				status,
				lastRead,
				observed,
			}).filter(([, v]) => v),
		),
	);
}
// Preserve only the original opt-in when upgrading existing profiles.
const sites = (b) => (b.smart ? (b.sites ?? ["https://asurascans.com"]) : []);
const permission = (origin) =>
	chrome.permissions.contains({ origins: [origin + "/*"] });
async function granted(b) {
	const enabled = [];
	for (const origin of sites(b))
		if (await permission(origin)) enabled.push(origin);
	return enabled;
}
async function publish(s, point) {
	if (s.mode === "local" || !s.key) return;
	const reading = point
		? { id: point.id, url: point.url, percent: point.percent }
		: null;
	// The paired shelf is a transient hint. Never enqueue it as a library edit.
	try {
		await request({ profile: s.mode, client: s.client, reading }, s.key);
	} catch (e) {
		if (e.message === "denied") {
			delete s.key;
			active(s).status = "denied";
			await save(s);
		}
	}
}
async function tracker(s, m, sender) {
	const b = active(s);
	check(
		sender.frameId === 0 &&
			sites(b).includes(sender.origin) &&
			readerOrigin(sender.url) === sender.origin &&
			(await permission(sender.origin)),
		"denied",
	);
	const raw = sender.tab?.url || sender.url || "";
	check(readerOrigin(raw) === sender.origin, "denied");
	if (
		m.op === "resume" &&
		s.key &&
		!b.queue.length &&
		!readerMatch(b.books, raw)
	)
		await sync(s);
	const match = readerMatch(b.books, raw);
	if (!match) return {};
	const { book, url, chapter } = match;
	if (m.op === "resume") {
		const saved = b.points?.find((p) => p.id === book.id && p.url === url);
		return {
			saved: saved && {
				percent: saved.percent,
				panel: saved.panel,
				offset: saved.offset,
			},
			restore: b.restore || "ask",
			lang: s.lang,

			url,
			session: b.smart,
		};
	}
	check(
		m.op === "anchor" &&
			m.session === b.smart &&
			m.url === url &&
			sender.tab.active &&
			JSON.stringify(m).length < 1024,
	);
	const { percent, panel, offset } = m;
	check(
		Number.isFinite(percent) &&
			percent >= 0 &&
			percent <= 100 &&
			Number.isInteger(panel) &&
			panel >= -1 &&
			panel < 5000 &&
			Number.isFinite(offset) &&
			offset >= 0 &&
			offset <= 1,
	);
	const point = { id: book.id, chapter, url, percent, panel, offset };
	b.points = [point, ...(b.points || []).filter((x) => x.url !== url)].slice(
		0,
		300,
	);
	await save(s);
	await publish(s, point);
	return {};
}
async function configure(s, track, restore, origin) {
	const b = active(s);
	check(
		["smart", "manual"].includes(track) &&
			["ask", "always", "never"].includes(restore),
	);
	const reg = await chrome.scripting.getRegisteredContentScripts();
	if (track === "smart") {
		check(
			protect &&
				origin &&
				readerOrigin(origin) === origin &&
				b.books.some(
					(book) =>
						!book.archived &&
						book.links.some((link) => readerOrigin(link) === origin),
				) &&
				(await permission(origin)),
			"denied",
		);
		const allowed = new Set(await granted(b));
		allowed.add(origin);
		const id =
			origin === "https://asurascans.com"
				? "asura"
				: "reader-" + new URL(origin).hostname;
		if (!reg.some((x) => x.id === id))
			await chrome.scripting.registerContentScripts([
				{
					id,
					matches: [origin + "/*"],
					js: ["reader.js"],
					runAt: "document_idle",
				},
			]);
		b.sites = [...allowed];
		b.smart = uuid();
		b.restore = restore;
	} else {
		const origins = new Set();
		for (const profile of [s.local, ...Object.values(s.profiles)]) {
			for (const o of sites(profile)) origins.add(o + "/*");
			delete profile.smart;
			delete profile.sites;
		}
		if (reg.length) await chrome.scripting.unregisterContentScripts();
		await publish(s, null);
		if (origins.size)
			await chrome.permissions.remove({ origins: [...origins] });
	}
}
function payload(books) {
	return {
		version: 1,
		data: { format: "qrub-1", profile: "local", books, inbox: [], queue: [] },
	};
}
async function submit(s, rows) {
	check(s.key, "denied");
	const result = await request(
		{
			profile: s.mode,
			client: s.client,
			transfer: payload(
				rows.map(({ file, review, ...row }) => ({
					...row,
					id: uuid(),
					manual: !!row.position,
					links: [],
					anchors: [],
				})),
			),
		},
		s.key,
	);
	active(s).reviewCount = result.pending;
}
function backup(s) {
	const b = active(s);
	return {
		format: "qrub-1",
		profile: s.mode,
		books: b.books,
		inbox: b.inbox,
		queue: b.queue,
	};
}
const releases = updates(serial, save);
async function run(m, sender) {
	if (m?.op === "approvedLookup") {
		check(
			sender.id === chrome.runtime.id &&
				sender.frameId === 0 &&
				sender.tab &&
				!sender.tab.incognito &&
				betaTab({ url: sender.url }) &&
				typeof m.url === "string" &&
				typeof m.origin === "string",
			"denied",
		);
		const source = sourceFor(m.url, m.language);
		check(
			source &&
				!source.dex &&
				source.origin === m.origin &&
				(!/^(?:www\.)?mgeko\.cc$/.test(new URL(m.origin).hostname) ||
					m.language === "en"),
			"denied",
		);
		const data = await releases.command({
			op: "checkWeb",
			url: m.url,
			language: m.language,
		});
		check(
			await chrome.permissions.contains({ origins: [m.origin + "/*"] }),
			"denied",
		);
		return data;
	}
	if (
		[
			"check",
			"loaded",
			"checkWeb",
			"forgetWatch",
			"mute",
			"alerts",
			"seen",
		].includes(m?.op)
	) {
		check(
			sender.id === chrome.runtime.id &&
				!sender.tab?.incognito &&
				sender.url?.split("#")[0] === chrome.runtime.getURL("index.html"),
			"denied",
		);
		return releases.command(m);
	}
	return serial(async (s) => {
		check(
			sender.id === chrome.runtime.id &&
				!sender.tab?.incognito &&
				typeof m?.op === "string",
		);
		if (!sender.url?.startsWith(chrome.runtime.getURL("index.html")))
			return tracker(s, m, sender);
		check(JSON.stringify(m).length < 8500000, "limit");
		const b = active(s);
		if (m.op === "badge")
			return { pending: b.queue.length, status: b.status, mode: s.mode };
		if (m.op === "view") {
			const enabled = await granted(b);
			return {
				lang: s.lang,
				watches: b.watches || [],
				alerts: b.alerts === true,
				mode: s.mode,
				profiles: Object.keys(s.profiles),
				connected: !!s.key,
				sites: enabled,
				track: enabled.length ? "smart" : "manual",
				restore: b.restore || "ask",
				points: (b.points || []).filter(
					(p) => readerMatch(b.books, p.url)?.book.id === p.id,
				),
				proposal: s.pending?.profile,
				reviewCount: b.reviewCount,
				summary: s.pending
					? [
							s.pending.count,
							s.local.books.length,
							s.profiles[s.pending.profile]?.queue.length || 0,
						]
					: "",
				books: b.books,
				inbox: b.inbox,
				pending: b.queue.length,
				first: b.queue[0]?.id,
				status: b.status,
				pages: batches(b).length,
				batches: batches(b).map((g) => ({
					id: g.id,
					count: g.rows.length,
					via: g.rows[0]?.via,
				})),
				version: b.version || "legacy",
				duplicates: b.duplicates,
				undo: !!b.undo,
			};
		}
		if (m.op === "export") {
			check(m.mode === s.mode, "conflict");
			return backup(s);
		}
		if (m.op === "archiveQueues") {
			const profiles = structuredClone(s.profiles);
			for (const profile of Object.values(profiles)) {
				delete profile.smart;
				delete profile.points;
			}
			return { format: "qrub-recovery-1", profiles };
		}
		if (
			[
				"stage",
				"drop",
				"patch",
				"clear",
				"quick",
				"direct",
				"tracking",
				"undo",
				"recover",
				"apply",
				"position",
				"complete",
				"sync",
			].includes(m.op)
		)
			check(m.mode === s.mode, "conflict");
		if (m.op === "lang") s.lang = m.lang === "en" ? "en" : "id";
		else if (m.op === "stage") {
			check(m.rows.length, "empty");
			stage(b, m.rows);
		} else if (m.op === "direct") {
			const tab = await chrome.tabs.get(m.tab);
			check(
				tab.active &&
					!tab.incognito &&
					/^https?:/.test(tab.url) &&
					tab.url === m.expected &&
					!tab.pendingUrl,
				"conflict",
			);
			const demo = tab.url.startsWith(root + "/demo/library/");
			const [{ result }] = await chrome.scripting.executeScript({
				target: { tabId: m.tab },
				func: demo ? libraryPage : readCards,
				args: [tab.url],
			});
			const after = await chrome.tabs.get(m.tab);
			check(
				after.active && after.url === tab.url && !after.pendingUrl,
				"conflict",
			);
			if (result?.error) throw Error(result.error);
			const rows = demo ? result : result?.rows;
			check(rows?.length, "empty");
			stage(b, rows);
		} else if (m.op === "drop" || m.op === "clear" || m.op === "patch") {
			check(m.version === (b.version || "legacy"), "conflict");
			if (m.op === "clear") rebuild(b, []);
			if (m.op === "drop")
				rebuild(
					b,
					batches(b).filter((g) => g.id !== m.id),
				);
			if (m.op === "patch") {
				const groups = batches(b);
				for (const edit of m.edits) {
					const old = b.inbox[edit.i];
					check(old && identity(old) === edit.key, "conflict");
					const patch = edit.artwork
						? { artwork: edit.artwork }
						: { title: edit.title, url: edit.url, position: edit.position };
					const changed = draft({ ...old, ...patch });
					check(
						!b.inbox.some(
							(x) => x !== old && identity(x) === identity(changed),
						),
						"conflict",
					);
					for (const g of groups)
						g.rows = g.rows.map((r) =>
							identity(r) === edit.key ? draft({ ...r, ...patch }) : r,
						);
				}
				rebuild(b, groups);
			}
		} else if (m.op === "quick") {
			const row = entry(m.row);
			check(compare(row, b.books).kind === "new", "conflict");
			if (s.mode === "local")
				commit(s, [{ id: uuid(), rev: 0, op: "new", row }]);
			else await submit(s, [row]);
		} else if (m.op === "apply") {
			check(Array.isArray(m.choices) && m.mode === s.mode);
			check(m.version === (b.version || "legacy"), "conflict");
			if (s.mode !== "local") {
				check(m.choices.length && m.choices.length <= 200);
				await submit(
					s,
					m.choices.map((c) => {
						const row = b.inbox[c.i];
						check(row && identity(row) === c.key, "conflict");
						return row;
					}),
				);
			} else {
				const items = m.choices.map((c) => {
					const raw = b.inbox[c.i];
					check(raw, "conflict");
					const { file, review, ratio, ...fields } = raw;
					const row = entry(fields);
					check(
						c.target || c.separate || safeCandidate(raw, b.inbox),
						"conflict",
					);
					check(row && identity(row) === c.key, "conflict");
					const match = compare(row, b.books);
					if (c.target) {
						const t = b.books.find((x) => x.id === c.target);
						check(
							t &&
								t.rev === c.rev &&
								!t.archived &&
								match.kind !== "same" &&
								!(match.kind === "conflict" && match.book?.id === t.id),
							"conflict",
						);
						return { op: "link", row, id: t.id, rev: t.rev };
					}
					check(match.kind === "new" || c.separate, "conflict");
					return {
						op: "new",
						row,
						id: uuid(),
						rev: 0,
						separate: !!c.separate,
						...(s.mode === "local" && ratio ? { ratio } : {}),
					};
				});
				commit(s, items);
			}
			const applied = new Set(m.choices.map((c) => c.key));
			rebuild(
				b,
				batches(b).map((g) => ({
					...g,
					rows: g.rows.filter((r) => !applied.has(identity(r))),
				})),
			);
		} else if (m.op === "position" || m.op === "complete") {
			check(
				typeof m.value === "string" &&
					m.value.length <= 80 &&
					s.mode === m.mode &&
					(m.op !== "complete" || m.value.trim()),
			);
			commit(s, [{ op: m.op, id: m.id, rev: m.rev, value: m.value.trim() }]);
		} else if (m.op === "delete-series") {
			check(
				s.mode === "local" &&
					m.mode === "local" &&
					m.confirm === true &&
					m.version === (b.version || "legacy"),
				"conflict",
			);
			check(
				Array.isArray(m.rows) &&
					m.rows.length > 0 &&
					m.rows.length <= b.books.length,
			);
			const selected = new Map(m.rows.map((r) => [r.id, r.rev]));
			const found = b.books.filter((x) => selected.has(x.id));
			check(
				found.length === m.rows.length &&
					selected.size === found.length &&
					found.every((x) => x.rev === selected.get(x.id)),
				"conflict",
			);
			b.books = b.books.filter((x) => !selected.has(x.id));
			b.points = b.points?.filter((x) => !selected.has(x.id)) || [];
			if (b.undo?.ids.some((id) => selected.has(id))) delete b.undo;
			b.version = uuid();
		} else if (m.op === "undo") {
			check(s.mode === "local" && b.undo);
			b.books = [
				...b.undo.before,
				...b.books.filter((x) => !b.undo.ids.includes(x.id)),
			];
			delete b.undo;
		} else if (m.op === "pair") {
			check(protect && /^\d{8}$/.test(m.code), "denied");
			const result = await request({ code: m.code, client: s.client });
			check(
				result.name === "Personal" &&
					Number.isInteger(result.count) &&
					!result.books &&
					/^[0-9a-f-]{36}$/.test(result.profile),
			);
			s.pending = result;
		} else if (m.op === "accept") {
			const p = s.pending;
			check(p && p.profile === m.profile);
			const confirmed = await request(
				{
					profile: p.profile,
					client: s.client,
					confirm: true,
					...(m.merge && s.local.books.length
						? { transfer: payload(s.local.books) }
						: {}),
				},
				p.token,
			);
			s.mode = p.profile;
			s.key = p.token;
			s.profiles[s.mode] ??= bucket();
			const next = s.profiles[s.mode];
			if (!next.queue.length) {
				const art = new Map(next.books.map((x) => [x.id, x.artwork]));
				next.books = confirmed.books.map((x) => ({
					...x,
					artwork: art.get(x.id) || "",
				}));
			}
			next.status = next.queue.length ? "pending" : "synced";
			next.attempts = 0;
			next.reviewCount = confirmed.pending;
			delete s.pending;
			if (next.queue.length) retry();
			if (
				next.smart &&
				next.points?.length &&
				(await granted(next)).includes(readerOrigin(next.points[0].url)) &&
				readerMatch(next.books, next.points[0].url)?.book.id ===
					next.points[0].id
			)
				await publish(s, next.points[0]);
		} else if (m.op === "cancel") delete s.pending;
		else if (m.op === "local") {
			if (b.smart) await publish(s, null);
			s.mode = "local";
			delete s.key;
			delete s.pending;
		} else if (m.op === "sync") {
			await sync(s, true);
			return;
		} else if (m.op === "park") {
			check(
				s.mode !== "local" && s.key && b.queue.length && m.id === b.queue[0].id,
			);
			const fresh = await request({ client: s.client, profile: s.mode }, s.key);
			b.parked = [...(b.parked || []), ...b.queue];
			b.queue = [];
			b.books = fresh.books;
			b.status = "synced";
			b.sent = null;
		} else if (m.op === "recover") {
			check(
				s.mode === "local" &&
					Array.isArray(m.data?.queue) &&
					!m.data.queue.length &&
					!b.books.length &&
					!b.inbox.length &&
					m.data?.format === "qrub-1" &&
					m.data.profile === "local",
			);
			check(Array.isArray(m.data.books) && m.data.books.length <= 5000);
			for (const raw of m.data.books) {
				const row = asEntry(raw);
				check(!row.artwork || m.validated === true);
				check(
					Array.isArray(raw.links) &&
						raw.links.length <= 200 &&
						Array.isArray(raw.anchors) &&
						raw.anchors.length <= 300,
				);
				const links = raw.links.map(cleanLink);
				const anchors = raw.anchors.map(
					({ url, chapter, percent, panel, width, offset }) => {
						check(
							typeof chapter === "string" &&
								chapter.length <= 80 &&
								Number.isFinite(percent) &&
								percent >= 0 &&
								percent <= 100 &&
								Number.isInteger(panel) &&
								panel >= 0 &&
								Number.isInteger(width) &&
								width > 0 &&
								Number.isFinite(offset) &&
								Math.abs(offset) <= 1 &&
								links.some((l) => l.split("#")[0] === url),
						);
						return { url, chapter, percent, panel, width, offset };
					},
				);
				check(
					[raw.opened, raw.completed, raw.position].every(
						(x) => x === undefined || (typeof x === "string" && x.length <= 80),
					),
				);
				b.books.push({
					...row,
					linked: (raw.linked || []).map((item) => {
						const x = entry({ ...item, via: "page" });
						check(
							links.includes(x.url) &&
								(!x.latestUrl || links.includes(x.latestUrl)),
						);
						const { url, latest, latestUrl, observed, edition } = x;
						return { url, latest, latestUrl, observed, edition };
					}),
					links,
					anchors,
					id: uuid(),
					rev: 1,
					manual: raw.manual === true,
					ratio: draft({ ...row, ratio: raw.ratio }).ratio || "",
					position: raw.position || "",
					completed: raw.completed || "",
					opened: raw.opened || "",
				});
			}
			check(
				Array.isArray(m.data.inbox) && m.data.inbox.length <= 1000,
				"limit",
			);
			for (let i = 0; i < m.data.inbox.length; i += 500)
				stage(b, m.data.inbox.slice(i, i + 500));
		} else if (m.op === "tracking") {
			await configure(s, m.track, m.restore, m.origin);
		} else if (m.op === "forget") {
			check(m.mode === s.mode, "conflict");
			delete b.points;
			await publish(s, null);
		} else throw Error("invalid");
		await save(s);
		if (["accept", "local", "undo", "delete-series"].includes(m.op))
			await releases.schedule(s);
	});
}
chrome.runtime.onMessage.addListener((m, sender, reply) => {
	run(m, sender).then(
		(data) => reply({ data }),
		(e) =>
			reply({
				error: [
					"conflict",
					"limit",
					"quota",
					"denied",
					"empty",
					"rate",
					"cooldown",
				].includes(e.message)
					? e.message
					: "invalid",
			}),
	);
	return true;
});
chrome.alarms.onAlarm.addListener((a) => {
	if (a.name === "send") serial(sync);
});
chrome.permissions.onRemoved.addListener(({ origins }) => {
	if (!origins?.some((o) => o.startsWith("https://"))) return;
	serial(async (s) => {
		for (const profile of [s.local, ...Object.values(s.profiles)]) {
			if (!profile.smart) continue;
			const enabled = await granted(profile);
			if (enabled.length === sites(profile).length) continue;
			if (profile === active(s)) await publish(s, null);
			profile.sites = enabled;
			if (!enabled.length) delete profile.smart;
		}
		const ids = [];
		for (const reg of await chrome.scripting.getRegisteredContentScripts()) {
			if (!(await permission(new URL(reg.matches[0]).origin))) ids.push(reg.id);
		}
		if (ids.length) await chrome.scripting.unregisterContentScripts({ ids });
		await save(s);
	});
});
chrome.runtime.onStartup.addListener(() =>
	serial((s) => (active(s).queue.length ? sync(s) : undefined)),
);
