// Isolated main frame only. Never inspect image URLs, account details or reader text.
if (location.protocol === "https:") {
	let path = "",
		cancel = () => {};
	function route() {
		if (path === location.pathname) return;
		cancel();
		path = location.pathname;
		if (
			!/\/(?:chapter|chap|ch|episode|ep|bab)[-_\/]\d+(?:\.\d+)?\/?$/i.test(
				path,
			) &&
			!(
				/^(?:www\.)?mgeko\.cc$/.test(location.hostname) &&
				/^\/reader\/en\/[\w-]+-chapter-\d+(?:\.\d+)?-eng(?:-li)?\/?$/i.test(
					path,
				)
			)
		)
			return;
		const expected = path,
			control = new AbortController(),
			{ signal } = control;
		let host,
			timer,
			started = false,
			dirty = false,
			user = false,
			record;
		const current = () => !signal.aborted && expected === location.pathname;
		const send = async (data) => {
			try {
				return (await chrome.runtime.sendMessage(data))?.data;
			} catch {
				return undefined;
			}
		};
		const panels = () =>
			Array.from(document.images).filter((img) => {
				const r = img.getBoundingClientRect();
				return (
					r.width >= Math.min(300, innerWidth * 0.7) &&
					r.height >= 180 &&
					r.left <= innerWidth / 2 &&
					r.right >= innerWidth / 2
				);
			});
		function persist() {
			clearTimeout(timer);
			if (!dirty || !current() || !record) return;
			dirty = false;
			const max = document.documentElement.scrollHeight - innerHeight;
			if (max < innerHeight / 2) return;
			const list = panels();
			const panel = list.findIndex((img) => {
				const r = img.getBoundingClientRect();
				return r.top <= 0 && r.bottom > 0;
			});
			const rect = list[panel]?.getBoundingClientRect();
			send({
				op: "anchor",
				url: record.url,
				session: record.session,
				percent: Math.min(100, Math.max(0, (100 * scrollY) / max)),
				panel,
				offset: rect ? -rect.top / rect.height : 0,
			});
		}
		cancel = () => {
			control.abort();
			clearTimeout(timer);
			host?.remove();
		};
		async function ready() {
			if (document.hidden || started || !current()) return;
			started = true;
			record = await send({ op: "resume" });
			if (!record?.session || !current()) return;
			const { saved, restore, lang } = record;
			const t = (en, id) => (lang === "id" ? id : en);
			function interact(e) {
				if (
					!e.isTrusted ||
					e.target === host ||
					(e.type === "keydown" &&
						![
							"ArrowUp",
							"ArrowDown",
							"PageUp",
							"PageDown",
							"Home",
							"End",
							" ",
						].includes(e.key))
				)
					return;
				user = true;
				host?.remove();
			}
			for (const type of ["wheel", "touchmove", "keydown", "pointerdown"])
				window.addEventListener(type, interact, { signal, passive: true });
			window.addEventListener(
				"scroll",
				() => {
					if (!user || !current() || document.hidden) return;
					dirty = true;
					clearTimeout(timer);
					timer = setTimeout(persist, 300);
				},
				{ signal, passive: true },
			);
			window.addEventListener("pagehide", persist, { signal });
			document.addEventListener(
				"visibilitychange",
				() => {
					if (document.hidden) persist();
				},
				{ signal },
			);
			if (!saved || saved.percent < 1 || restore === "never") return;
			async function jump(auto) {
				host?.remove();
				let height = 0,
					stable = 0;
				for (let i = 0; i < 30; i++) {
					await new Promise((done) => setTimeout(done, 100));
					if (!current() || user || document.hidden || (auto && scrollY > 40))
						return;
					const h = document.documentElement.scrollHeight;
					stable = h === height && h > innerHeight ? stable + 1 : 0;
					height = h;
					if (stable >= 5 && (saved.panel < 0 || panels()[saved.panel])) break;
				}
				const rect = panels()[saved.panel]?.getBoundingClientRect();
				const fallback = ((height - innerHeight) * saved.percent) / 100;
				const anchor = rect
					? scrollY + rect.top + rect.height * saved.offset
					: fallback;
				scrollTo({
					top: Math.abs(anchor - fallback) > height * 0.12 ? fallback : anchor,
					behavior: "instant",
				});
			}
			if (restore === "always") return jump(true);
			host = document.createElement("div");
			host.style.cssText =
				"all:initial;position:fixed;bottom:22px;left:50%;transform:translateX(-50%);width:max-content;max-width:94vw;z-index:2147483647;";
			const box = document.createElement("div");
			host.attachShadow({ mode: "open" }).append(box);
			box.setAttribute("role", "group");
			box.style.cssText =
				"font:600 14px/1.45 system-ui;background:#242328;color:#fff;padding:12px 16px;border:1px solid #504647;border-radius:16px;box-shadow:0 8px 36px #0007;display:flex;gap:8px;align-items:center;flex-wrap:wrap";
			const label = document.createElement("span");
			label.textContent =
				"qRub · " +
				t("Resume at ", "Lanjut dari ") +
				Math.round(saved.percent) +
				"%?";
			box.append(label);
			for (const [name, action] of [
				[t("Resume", "Lanjut"), () => jump(false)],
				[
					t("Start over", "Dari awal"),
					() => {
						host.remove();
						scrollTo({ top: 0, behavior: "instant" });
					},
				],
				[t("Stay here", "Tetap di sini"), () => host.remove()],
			]) {
				const button = document.createElement("button");
				button.textContent = name;
				button.style.cssText =
					"font:inherit;cursor:pointer;padding:10px;border:0;border-radius:9px;background:" +
					(box.childElementCount === 1
						? "#ff996f;color:#26170f"
						: "#3b3a40;color:white");
				button.onclick = action;
				box.append(button);
			}
			window.addEventListener(
				"keydown",
				(e) => {
					if (e.key === "Escape") host.remove();
				},
				{ signal },
			);
			document.body.append(host);
		}
		document.addEventListener("visibilitychange", ready, { signal });
		ready();
	}
	window.addEventListener("popstate", route);
	window.navigation?.addEventListener("currententrychange", route);
	setInterval(route, 750);
	route();
}
