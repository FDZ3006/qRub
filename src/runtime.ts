import type { browserStore } from "./browserStore.ts";
export const beta = import.meta.env.MODE === "beta";
export const demo = beta && location.pathname === "/demo";
export let localPreview = false;
export let canCloseAccount = false;
export let accountEmail = "";
export let authMode = "";
export let profile = "";
export let run: ReturnType<typeof browserStore>;
export let media = (id: string) => "/media/" + id;
export function notifyLogout() {
	localStorage.setItem("qrub-logout", crypto.randomUUID());
}
export async function start() {
	let locked = false;
	let expiry = 0;
	let enabled = false;
	let timer = 0;
	const lock = () => {
		if (locked) return;
		locked = true;
		clearTimeout(timer);
		delete document.documentElement.dataset.qrub;
		delete document.documentElement.dataset.profile;
		window.dispatchEvent(new Event("qrub-locked"));
		const button = document.createElement("button");
		button.textContent = "Session locked · Reload to sign in / Muat ulang";
		button.onclick = () => location.reload();
		document.body.replaceChildren(button);
	};
	async function authorize() {
		try {
			if (locked || (expiry && Date.now() >= expiry)) throw Error();
			const res = await fetch("/session", {
				cache: "no-store",
				redirect: "error",
				signal: AbortSignal.timeout(8000),
			});
			if (!res.ok) throw Error();
			const { subject, expires, preview, sync, auth, email, canClose } =
				await res.json();
			if (
				locked ||
				typeof subject !== "string" ||
				!/^[a-f0-9]{64}$/.test(subject) ||
				!Number.isSafeInteger(expires) ||
				expires <= Date.now() ||
				(profile && profile !== subject)
			)
				throw Error();
			enabled = sync === true;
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
		} catch {
			lock();
			throw Error("offline");
		}
	}
	const runtime = await import("./browserStore.ts").catch(() => {
		lock();
		throw Error("unavailable");
	});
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
	);
	const verify = () => {
		if (!locked && !document.hidden) authorize().catch(() => {});
	};
	setInterval(verify, 60000);
	document.addEventListener("visibilitychange", verify);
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
