if (location.origin === "http://localhost:4284") {
	let cancel = () => {},
		current = "";
	function route() {
		if (location.href === current) return;
		cancel();
		current = location.href;
		if (!/^\/demo\/series\/\d+\/chapter\/[\d.]+$/.test(location.pathname))
			return;
		const controller = new AbortController(),
			{ signal } = controller;
		const start = Date.now(),
			panelsSeen = new Set();
		let timer,
			started = false,
			user = false,
			blocked = true,
			prompt,
			opened = false;
		const send = async (m) => (await chrome.runtime.sendMessage(m))?.data;
		cancel = () => {
			controller.abort();
			clearTimeout(timer);
			prompt?.remove();
		};
		const snapshot = () => {
			const panels = [...document.querySelectorAll("[data-panel]")];
			const panel = Math.max(
				0,
				panels.findLastIndex((p) => p.getBoundingClientRect().top <= 0),
			);
			const rect = panels[panel]?.getBoundingClientRect();
			return {
				panel,
				width: innerWidth,
				offset: rect ? Math.min(1, Math.max(-1, -rect.top / rect.height)) : 0,
				percent: Math.max(
					0,
					Math.min(
						100,
						(100 * scrollY) /
							Math.max(1, document.documentElement.scrollHeight - innerHeight),
					),
				),
			};
		};
		async function ready() {
			if (started || document.hidden || signal.aborted) return;
			started = true;
			const result = await send({ op: "resume" });
			if (!result?.track || signal.aborted) return;
			const { saved, track, restore, lang } = result;
			const t = (en, id) => (lang === "en" ? en : id);
			const activity = () => {
				if (document.hidden || signal.aborted) return;
				if (!opened) {
					opened = true;
					send({ op: "open", ...snapshot() });
				}
			};
			if (track === "open") activity();
			function interact() {
				user = true;
				prompt?.remove();
				blocked = false;
			}
			for (const type of ["wheel", "touchstart", "keydown", "pointerdown"])
				window.addEventListener(type, interact, { signal, passive: true });
			window.addEventListener(
				"scroll",
				() => {
					if (blocked || document.hidden || !user) return;
					activity();
					if (track !== "smart" || timer) return;
					timer = setTimeout(() => {
						timer = null;
						if (
							!document.hidden &&
							!signal.aborted &&
							current === location.href
						) {
							const point = snapshot();
							panelsSeen.add(point.panel);
							send({
								op: "anchor",
								...point,
								consider:
									point.percent > 96 &&
									panelsSeen.size >= 4 &&
									Date.now() - start > 15000,
							});
						}
					}, 350);
				},
				{ signal, passive: true },
			);
			const jump = async () => {
				prompt?.remove();
				let last = 0,
					stable = 0;
				for (let i = 0; i < 16; i++) {
					await new Promise((r) => setTimeout(r, 100));
					if (signal.aborted || user || document.hidden) return;
					const height = document.documentElement.scrollHeight;
					stable = height === last ? stable + 1 : 0;
					last = height;
					if (stable >= 3 && [...document.images].every((x) => x.complete))
						break;
				}
				const el = document.querySelectorAll("[data-panel]")[saved.panel];
				const rect = el?.getBoundingClientRect();
				scrollTo(
					0,
					rect
						? scrollY + rect.top + rect.height * saved.offset
						: ((last - innerHeight) * saved.percent) / 100,
				);
			};
			if (!saved || restore === "never" || saved.percent < 1) return;
			if (restore === "always") {
				await jump();
				return;
			}
			prompt = document.createElement("div");
			prompt.style.cssText =
				"position:fixed;bottom:24px;left:5%;padding:16px;background:#26262b;color:white;z-index:9999;border-radius:12px";
			prompt.textContent =
				t("Resume at ", "Lanjut dari ") + Math.round(saved.percent) + "%? ";
			for (const [name, action] of [
				[t("Resume", "Lanjut"), jump],
				[
					t("Start", "Dari awal"),
					() => {
						prompt.remove();
						scrollTo(0, 0);
					},
				],
				[t("Close", "Tutup"), () => prompt.remove()],
			]) {
				const button = document.createElement("button");
				button.textContent = name;
				button.style.cssText =
					"padding:10px;border:0;background:#ffa57e;color:#271610;margin:3px;border-radius:8px";
				button.onclick = action;
				prompt.append(button);
			}
			for (const type of ["pointerdown", "touchstart", "keydown"])
				prompt.addEventListener(type, (e) => e.stopPropagation());
			document.body.append(prompt);
		}
		document.addEventListener("visibilitychange", ready, { signal });
		ready();
	}
	window.addEventListener("popstate", route);
	window.navigation?.addEventListener("currententrychange", route);
	setInterval(route, 800);
	route();
}
