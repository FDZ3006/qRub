import * as native from "./Desktop.tsx";
import type { browserStore } from "./browserStore.ts";
export const desktop = import.meta.env.MODE === "desktop";
export const beta = desktop || import.meta.env.MODE === "beta";
export const demo = beta && location.pathname === "/demo";
export let localPreview = false;
export let entityMode = false;
export let verifiedTag = "";
export let canCloseAccount = false;
export let accountEmail = "";
export let authMode = "";
export let profile = "";
export let run: ReturnType<typeof browserStore>;
export let verifySession: () => Promise<void>;
export let media = (id: string) => "/media/" + id;
export function notifyLogout() {
	window.dispatchEvent(new Event("qrub-signout"));
	localStorage.setItem("qrub-logout", crypto.randomUUID());
}
export async function start() {
	let locked = false;
	let expiry = 0;
	let enabled = false;
	let timer = 0;
	let reconnect: HTMLDialogElement | undefined;
	// Keep the editor mounted but inaccessible during a transient verification
	// failure. The original expiry timer still locks the session.
	function pause() {
		if (reconnect || locked) return;
		document.documentElement.dataset.paused = "true";
		reconnect = document.createElement("dialog");
		reconnect.oncancel = (e) => e.preventDefault();
		const button = document.createElement("button");
		button.textContent =
			document.documentElement.lang === "id"
				? "Sesi belum terverifikasi. Coba sambungkan lagi"
				: "Session check unavailable. Reconnect";
		button.onclick = () => authorize().catch(() => {});
		reconnect.append(button);
		document.body.append(reconnect);
		reconnect.showModal();
	}
	function resume() {
		delete document.documentElement.dataset.paused;
		reconnect?.remove();
		reconnect = undefined;
	}
	const lock = () => {
		if (locked) return;
		locked = true;
		resume();
		clearTimeout(timer);
		delete document.documentElement.dataset.qrub;
		delete document.documentElement.dataset.profile;
		window.dispatchEvent(new Event("qrub-locked"));
		const button = document.createElement("button");
		button.textContent = "Session locked · Reload to sign in / Muat ulang";
		button.onclick = () => location.reload();
		document.body.replaceChildren(button);
	};
	let inFlight: Promise<void> | undefined;
	function authorize() {
		// Only concurrent callers share the lookup. No successful result survives it.
		inFlight ??= verifyIdentity().finally(() => {
			inFlight = undefined;
		});
		return inFlight;
	}
	async function verifyIdentity() {
		try {
			if (locked || (expiry && Date.now() >= expiry)) throw Error();
			const res = await fetch("/session", {
				cache: "no-store",
				redirect: "error",
				signal: AbortSignal.timeout(8000),
			});
			if (res.status >= 500 || res.status === 429) throw Error("temporary");
			if (!res.ok) throw Error();
			const {
				subject,
				expires,
				preview,
				sync,
				auth,
				email,
				canClose,
				entities,
				verified,
			} = await res.json();
			if (
				locked ||
				typeof subject !== "string" ||
				!/^[a-f0-9]{64}$/.test(subject) ||
				!Number.isSafeInteger(expires) ||
				expires <= Date.now() ||
				(profile &&
					(profile !== subject ||
						entityMode !== (entities === true) ||
						enabled !== (sync === true)))
			)
				throw Error();
			resume();
			const latest = res.headers.get("x-qrub-companion");
			if (!demo && latest && /^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(latest)) {
				const d = document.documentElement.dataset;
				d.companionLatest = latest;
				d.companionChecked = String(Date.now());
				document.dispatchEvent(new Event("qrub-version"));
			}
			enabled = sync === true;
			entityMode = entities === true;
			verifiedTag = typeof verified === "string" ? verified : "";
			canCloseAccount = canClose === true;
			accountEmail = typeof email === "string" ? email : "";
			authMode = auth ?? "";
			profile = subject;
			expiry = expires;
			localPreview = preview === true && location.hostname === "localhost";
			clearTimeout(timer);
			timer = window.setTimeout(
				lock,
				Math.min(2147483647, expiry - Date.now()),
			);
		} catch (error) {
			if (
				!locked &&
				expiry > Date.now() &&
				error instanceof Error &&
				(error instanceof TypeError ||
					error.name === "TimeoutError" ||
					error.message === "temporary")
			) {
				if (
					!navigator.onLine &&
					error instanceof TypeError &&
					run?.offlineReady()
				) {
					resume();
				} else pause();
				throw Error("offline");
			}
			lock();
			throw Error("session");
		}
	}
	const runtime = await import("./browserStore.ts").catch(() => {
		lock();
		throw Error("unavailable");
	});
	if (desktop) {
		profile = await native.setupDesktop();
		localPreview = true;
		verifySession = async () => {};
		media = runtime.media;
		run = runtime.browserStore(
			profile,
			false,
			verifySession,
			undefined,
			undefined,
			false,
			() => false,
			native.access,
			native.newProfile,
			native.commitImport,
		);
		return;
	}
	await authorize();
	window.addEventListener("storage", (e) => {
		if (e.key === "qrub-logout" || e.key === null) lock();
	});
	media = runtime.media;
	run = runtime.browserStore(
		profile + (demo ? ":demo" : ":library"),
		demo,
		authorize,
		!demo && enabled ? profile : undefined,
		lock,
		entityMode,
		() => !locked && expiry > Date.now(),
	);
	const verify = () => {
		if (!locked && !document.hidden) authorize().catch(() => {});
	};
	setInterval(verify, 60000);
	verifySession = authorize;
	window.addEventListener("pageshow", (e) => {
		if (e.persisted) location.reload();
	});
	window.addEventListener("pagehide", () => {
		document.body.hidden = true;
	});
	if (demo) return;
	const nonce = crypto.randomUUID();
	const root = document.documentElement;
	root.dataset.qrub = nonce;
	root.dataset.profile = profile.slice(0, 10);
	document.addEventListener("qrub-transfer", async (e) => {
		const { ticket, id, payload } = (e as CustomEvent).detail ?? {};
		if (
			locked ||
			ticket !== nonce ||
			typeof id !== "string" ||
			!Array.isArray(payload?.books) ||
			payload.books.length > 200
		)
			return;
		let ok = false;
		try {
			const current = await run();
			if (!("generation" in current)) throw Error();
			const { generation } = current;
			await run({ op: "preview", generation, data: payload }, undefined, true);
			ok = true;
			window.dispatchEvent(new Event("qrub-review"));
		} catch {
			ok = false;
		} finally {
			document.dispatchEvent(
				new CustomEvent("qrub-response", { detail: { id, ok } }),
			);
		}
	});
}
