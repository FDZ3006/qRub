// Pin a single release destination. The tab must be granted by the user.
const origin = "http://localhost:4287";
export const betaTab = (tab) => !tab?.incognito && tab?.url === origin + "/";
export async function reviewTarget(tab) {
	const [shot] = await chrome.scripting.executeScript({
		target: { tabId: tab.id },
		func: () => ({
			origin: location.origin,
			ticket: document.documentElement.dataset.qrub,
			profile: document.documentElement.dataset.profile,
		}),
	});
	const target = shot.result;
	if (
		!shot.documentId ||
		target?.origin !== origin ||
		!target.ticket ||
		!target.profile
	)
		throw Error("denied");
	return { documentId: shot.documentId, ...target };
}
export async function sendSelection(tab, target, books) {
	const [now] = await chrome.tabs.query({ active: true, currentWindow: true });
	if (!betaTab(now) || now.id !== tab.id) throw Error("conflict");
	if (!books.length || books.length > 200) throw Error("limit");
	const fields = [
		"id",
		"title",
		"url",
		"via",
		"resume",
		"next",
		"latest",
		"latestUrl",
		"lastRead",
		"status",
		"cover",
		"artwork",
		"edition",
		"position",
		"observed",
		"ratio",
		"manual",
		"links",
		"linked",
	];
	const payload = {
		format: "qrub-1",
		profile: "local",
		queue: [],
		inbox: [],
		books: books.map((b) => ({
			...Object.fromEntries(
				fields.filter((k) => b[k] !== undefined).map((k) => [k, b[k]]),
			),
			anchors: [],
		})),
	};
	if (new Blob([JSON.stringify(payload)]).size > 15e6) throw Error("limit");
	const [reply] = await chrome.scripting.executeScript({
		target: { tabId: tab.id, documentIds: [target.documentId] },
		args: [target, payload],
		func: async ({ origin, ticket, profile }, payload) => {
			const d = document.documentElement.dataset;
			if (
				location.origin !== origin ||
				location.pathname !== "/" ||
				d.qrub !== ticket ||
				d.profile !== profile ||
				document.hidden
			)
				return false;
			const id = crypto.randomUUID();
			return new Promise((resolve) => {
				function finish(ok) {
					clearTimeout(timer);
					document.removeEventListener("qrub-response", receive);
					resolve(ok);
				}
				function receive(e) {
					if (e.detail?.id === id) finish(e.detail.ok);
				}
				const timer = setTimeout(() => finish(false), 25000);
				document.addEventListener("qrub-response", receive);
				document.dispatchEvent(
					new CustomEvent("qrub-transfer", { detail: { id, ticket, payload } }),
				);
			});
		},
	});
	if (reply?.result !== true) throw Error("conflict");
}

// The existing authenticated web session supplies release metadata. No background
// browsing, account identifiers, or extension host grants are required.
export function newer(latest, installed) {
	return (
		typeof latest === "string" &&
		/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(latest) &&
		latest.localeCompare(installed, "en", { numeric: true }) > 0
	);
}
export async function updateInfo(tab) {
	if (!origin.startsWith("https://")) return;
	const installed = chrome.runtime.getManifest().version;
	const cached = await chrome.storage.local.get([
		"webVersion",
		"dismissedVersion",
	]);
	let latest = cached.webVersion;
	if (betaTab(tab)) {
		const [shot] = await chrome.scripting.executeScript({
			target: { tabId: tab.id },
			args: [origin, installed],
			func: (web, version) => {
				const d = document.documentElement.dataset;
				if (location.href !== web + "/" || !d.qrub || !d.companionLatest)
					return;
				d.companionInstalled = version;
				document.dispatchEvent(new Event("qrub-version"));
				return d.companionLatest;
			},
		});
		if (shot?.result && /^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(shot.result)) {
			latest = shot.result;
			if (latest !== cached.webVersion)
				await chrome.storage.local.set({ webVersion: latest });
		}
	}
	if (newer(latest, installed) && cached.dismissedVersion !== latest)
		return {
			installed,
			latest,
			download: origin + "/qRub-Companion.zip",
			notes: origin + "/#companion",
		};
}

// Keep the loop in the isolated world of the approved document. A fresh
// worker can handle each lookup, without persisting library URLs or tokens.
export async function exchangeChecks(tab, target, request) {
	const [now] = await chrome.tabs.query({ active: true, currentWindow: true });
	if (!betaTab(now) || now.id !== tab.id || target.origin !== origin)
		throw Error("conflict");
	const [shot] = await chrome.scripting.executeScript({
		target: { tabId: tab.id, documentIds: [target.documentId] },
		args: [target, request, chrome.runtime.getManifest().version],
		func: ({ origin, ticket, profile }, request, version) => {
			const d = document.documentElement.dataset;
			if (
				location.href !== origin + "/" ||
				!ticket ||
				d.qrub !== ticket ||
				d.profile !== profile ||
				document.hidden ||
				d.paused
			)
				return;
			d.companionInstalled = version;
			if (request.op === "peek" && !d.checkQueue) return;
			function exchange(request) {
				const id = crypto.randomUUID();
				return new Promise((resolve) => {
					const timer = setTimeout(
						() => finish(null),
						request.op === "peek" ? 9500 : 10000,
					);
					function finish(value) {
						clearTimeout(timer);
						document.removeEventListener("qrub-check-reply", receive);
						resolve(value);
					}
					function receive(event) {
						if (event.detail?.id === id) finish(event.detail.result);
					}
					document.addEventListener("qrub-check-reply", receive);
					document.dispatchEvent(
						new CustomEvent("qrub-check", { detail: { id, ticket, request } }),
					);
				});
			}
			if (request.op !== "drive") return exchange(request);
			if (globalThis.qrubRun === request.job) return true;
			const { job, language, sites } = request;
			globalThis.qrubRun = job;
			const current = () =>
				globalThis.qrubRun === job &&
				location.href === origin + "/" &&
				d.qrub === ticket &&
				d.profile === profile &&
				d.checkQueue &&
				!d.paused;
			const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
			async function visible() {
				while (current() && document.hidden) await sleep(500);
				return current();
			}
			async function drive() {
				let due = 0;
				for (const site of sites) {
					const meta = { job, language, origin: site.origin };
					for (let i = 0; i < site.count; i++) {
						if (due > Date.now()) await sleep(due - Date.now());
						if (!(await visible())) return;
						const next = await exchange({ ...meta, op: "next" });
						if (!next?.nonce || !current() || document.hidden) return;
						const { url, nonce } = next;
						const response = await chrome.runtime.sendMessage({
							op: "approvedLookup",
							url,
							language,
							origin: site.origin,
						});
						due = Date.now() + 3100;
						if (!(await visible())) return;
						const data = response?.data ?? {
							issue: response?.error || "network",
						};
						const reply = await exchange({
							...meta,
							op: "result",
							url,
							nonce,
							data,
						});
						if (!reply) return;
						if (!reply.more) break;
					}
				}
			}
			drive()
				.catch(() => {})
				.finally(() => {
					if (globalThis.qrubRun !== job) return;
					delete globalThis.qrubRun;
					if (currentDocument()) exchange({ op: "idle", job, language });
				});
			function currentDocument() {
				return d.qrub === ticket && d.profile === profile && d.checkQueue;
			}
			return true;
		},
	});
	return shot?.result;
}
