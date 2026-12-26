import { parse, compare, context, root, fixture } from "./import.js";
import { identity, cleanLink } from "./transfer.js";
const $ = (s) => document.querySelector(s),
	main = $("main"),
	notice = $("#message");
let state,
	tab,
	active,
	section = "library",
	diagnostic = "",
	tabs = [];
const t = (en, id) => (state?.lang === "en" ? en : id);
async function send(op, props = {}) {
	const r = await chrome.runtime.sendMessage({
		mode: state?.mode,
		...props,
		op,
	});
	if (r.error) throw Error(r.error);
	return r.data;
}
function fail(e) {
	notice.textContent =
		{
			conflict: t(
				"Conflict. Check links and revisions before retrying.",
				"Konflik. Periksa tautan dan revisi sebelum mencoba lagi.",
			),
			quota: t(
				"Storage full. Export first.",
				"Penyimpanan penuh. Ekspor dahulu.",
			),
			limit: t(
				"Batch too large. Split the input.",
				"Batch terlalu besar. Bagi data.",
			),
			denied: t(
				"Access denied or code expired.",
				"Akses ditolak atau kode kedaluwarsa.",
			),
		}[e.message] ||
		t(
			"Action failed. Check data and permissions.",
			"Gagal. Periksa data dan izin.",
		);
}
function node(parent, tag, title = "", cls = "") {
	const e = document.createElement(tag);
	e.textContent = title;
	e.className = cls;
	parent.append(e);
	return e;
}
const group = (p) => node(p, "div", "", "row");
function button(p, title, fn, primary = false) {
	const b = node(p, "button", title, primary ? "primary" : "");
	b.type = "button";
	b.onclick = async () => {
		b.disabled = true;
		notice.textContent = "";
		try {
			await fn();
		} catch (e) {
			fail(e);
		} finally {
			b.disabled = false;
		}
	};
	return b;
}
function input(p, title, value = "", type = "text") {
	const l = node(p, "label", title);
	const i = node(l, "input");
	i.type = type;
	i.value = value;
	i.autocomplete = "off";
	return i;
}
function select(p, values, key = "") {
	const el = node(p, "select");
	for (const [k, v] of values) {
		const o = node(el, "option", v);
		o.value = k;
		o.selected = k === key;
	}
	return el;
}
function link(p, name, url) {
	if (!url) return;
	const a = node(p, "a", name);
	a.href = cleanLink(url);
	a.rel = "noopener noreferrer";
	a.target = "_blank";
}
const locale = () => ({
	local: t("On device", "Di perangkat"),
	pending: t("Pending", "Tertunda"),
	synced: t("Synced", "Tersinkron"),
	offline: t("Offline", "Luring"),
	failed: t("Failed", "Gagal"),
	conflict: t("Conflict", "Konflik"),
	denied: t("Revoked or expired", "Dicabut atau kedaluwarsa"),
});
async function update(op, props = {}, next = section) {
	await send(op, props);
	await render(next);
	notice.textContent =
		op === "sync"
			? locale()[state.status]
			: t("Saved locally", "Tersimpan lokal");
	const text = notice.textContent;
	setTimeout(() => {
		if (notice.textContent === text) notice.textContent = "";
	}, 3000);
}
function fileDownload(name, data) {
	const a = document.createElement("a");
	a.download = name + ".json";
	a.href = URL.createObjectURL(
		new Blob([JSON.stringify(data)], { type: "application/json" }),
	);
	a.click();
	setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
function describe(p, r) {
	if (r.artwork) {
		const img = node(p, "img");
		img.width = 54;
		img.height = 81;
		img.alt = "";
		img.src = "data:image/webp;base64," + r.artwork;
	}
	const d = node(p, "div");
	node(d, "strong", r.title);
	node(
		d,
		"small",
		[
			r.url ? new URL(r.url).hostname : t("No link", "Tanpa tautan"),
			r.edition,
			r.via,
			r.artwork
				? t("Offline cover", "Sampul lokal")
				: r.cover
					? t("Restricted reference", "Referensi terbatas")
					: t("No cover", "Tanpa sampul"),
		]
			.filter(Boolean)
			.join(" · "),
	);
	if (r.next || r.latest || r.lastRead)
		node(
			d,
			"small",
			t("Read ", "Terbaca ") +
				(r.lastRead || "?") +
				" / " +
				(r.latest || "?") +
				" · " +
				t("Continue ", "Lanjut ") +
				(r.next || "?"),
		);
	return d;
}
function library() {
	const collection = active?.url.startsWith(root + "/demo/library/");
	const reader = fixture.test(active?.resume);
	node(
		main,
		"h2",
		collection
			? t("Demo collection", "Koleksi demo")
			: reader
				? t("Reader", "Pembaca")
				: t("Quick save", "Simpan cepat"),
	);
	if (collection)
		button(
			main,
			t(
				"Import this page with sample art",
				"Impor halaman beserta sampul demo",
			),
			() => update("direct", { tab: tab.id }, "import"),
			true,
		);
	else {
		const title = input(main, t("Title", "Judul"), active?.title);
		const url = input(main, "URL", active?.url);
		const position = input(main, t("Position (optional)", "Posisi (opsional)"));
		const row = () => ({
			...(url.value === active?.url ? active : {}),
			title: title.value,
			url: url.value,
			position: position.value,
			via: "quick",
		});
		const g = group(main);
		button(g, t("Save", "Simpan"), () => update("quick", { row: row() }), true);
		button(g, t("Match or add source", "Cocokkan atau tambah sumber"), () =>
			update("stage", { rows: [row()] }, "import"),
		);
	}
	if (reader && state.track === "manual")
		button(
			main,
			t("Enable Smart for demo reader", "Aktifkan Cerdas untuk pembaca demo"),
			async () => {
				await grant();
				await update("tracking", { track: "smart", restore: "ask" });
				notice.textContent = t(
					"Reload the demo reader.",
					"Muat ulang pembaca demo.",
				);
			},
		);
	if (!reader)
		node(
			main,
			"small",
			t(
				"Manual outside the demo reader. No automatic tracking.",
				"Di luar pembaca demo hanya manual. Tanpa tracking otomatis.",
			),
		);
	if (state.undo)
		button(main, t("Undo last change", "Urungkan perubahan"), () =>
			update("undo"),
		);
	node(main, "h2", t("Library", "Koleksi") + " · " + state.books.length);
	const filter = input(main, t("Find a series", "Cari seri"));
	const list = node(main, "section");
	function fill() {
		list.replaceChildren();
		const books = state.books.filter((x) =>
			x.title.toLowerCase().includes(filter.value.toLowerCase()),
		);
		if (active)
			books.sort(
				(a, b) =>
					Number(b.links.includes(active.url)) -
					Number(a.links.includes(active.url)),
			);
		for (const book of books) {
			const box = node(list, "article"),
				d = describe(box, book);
			if (book.archived) {
				node(d, "small", t("Archived", "Diarsipkan"));
				continue;
			}
			for (const url of [...new Set([book.resume || book.url, ...book.links])])
				link(
					d,
					url === book.resume
						? t("Resume", "Lanjut")
						: url === book.url
							? t("Series", "Seri")
							: new URL(url).hostname,
					url,
				);
			if (book.anchors?.length)
				node(d, "small", Math.round(book.anchors.at(-1).percent) + "%");
			if (book.opened || book.completed)
				node(
					d,
					"small",
					t("Opened / completed ", "Dibuka / selesai ") +
						(book.opened || "?") +
						" / " +
						(book.completed || "?"),
				);
			const pos = input(d, t("Position", "Posisi"), book.position);
			const g = group(d);
			if (book.suggest)
				button(g, t("Use chapter ", "Gunakan bab ") + book.suggest, () => {
					pos.value = book.suggest;
					pos.focus();
				});
			const edit = (op) =>
				update(op, {
					mode: state.mode,
					id: book.id,
					rev: book.rev,
					value: pos.value,
				});
			button(g, t("Update", "Perbarui"), () => edit("position"));
			button(g, t("Confirm completion", "Konfirmasi selesai"), () =>
				edit("complete"),
			);
		}
	}
	filter.oninput = fill;
	fill();
}
async function ingest(text, html = "", kind = "paste") {
	const out = parse(text, html, kind);
	const n = (k) => out.rows.filter((x) => x[k]).length;
	diagnostic =
		(html ? "text/html " : "") +
		(text ? (kind === "paste" ? "text/plain" : kind) : "") +
		" · " +
		out.rows.length +
		" " +
		t("titles", "judul") +
		" · URL " +
		n("url") +
		" · resume " +
		n("resume") +
		" · latest " +
		n("latestUrl") +
		" · cover " +
		n("cover") +
		" · " +
		t("missing URL ", "tanpa URL ") +
		(out.rows.length - n("url")) +
		" · " +
		t("duplicates ", "duplikat ") +
		out.duplicates +
		" · " +
		t("errors ", "galat ") +
		out.errors;
	await update("stage", { rows: out.rows }, "import");
}
function inbox() {
	node(main, "h2", "Import Inbox");
	node(
		main,
		"p",
		t(
			"Only submitted pages. Filters can hide results. Paste only data you can transfer. External images stay blocked.",
			"Hanya halaman yang ditambahkan. Filter bisa membatasi hasil. Tempel data yang boleh dipindah. Gambar eksternal diblokir.",
		),
	);
	const area = node(main, "textarea");
	area.placeholder = t(
		"Paste titles, links or Markdown",
		"Tempel judul, tautan atau Markdown",
	);
	area.onpaste = (e) => {
		e.preventDefault();
		ingest(
			e.clipboardData.getData("text/plain"),
			e.clipboardData.getData("text/html"),
		).catch(fail);
	};
	button(main, t("Stage text", "Tinjau teks"), () => ingest(area.value));
	const file = input(main, "HTML · CSV · JSON", "", "file");
	file.onchange = async () => {
		try {
			const f = file.files[0];
			if (!f) return;
			if (f.size > 1500000) throw Error("limit");
			const kind = f.name.split(".").pop().toLowerCase();
			const data = await f.text();
			if (["html", "htm"].includes(kind))
				await ingest("", data, "html-bookmarks");
			else if (["json", "csv"].includes(kind)) await ingest(data, "", kind);
			else throw Error("invalid");
		} catch (e) {
			fail(e);
		}
	};
	button(main, t("Preview open tabs", "Tinjau tab terbuka"), async () => {
		if (!(await chrome.permissions.request({ permissions: ["tabs"] })))
			throw Error("denied");
		try {
			const all = (await chrome.tabs.query({ currentWindow: true }))
				.map(context)
				.filter(Boolean);
			tabs = [...new Map(all.map((r) => [identity(r), r])).values()];
		} finally {
			await chrome.permissions.remove({ permissions: ["tabs"] });
		}
		await render("import");
	});
	if (tabs.length) {
		const picks = tabs.map((r) => {
			const a = node(main, "article");
			const c = node(a, "input");
			c.type = "checkbox";
			describe(a, r);
			return c;
		});
		button(main, t("Stage selected tabs", "Tinjau pilihan tab"), async () => {
			const rows = tabs.filter((_, i) => picks[i].checked);
			tabs = [];
			await update("stage", { rows });
		});
		button(main, t("Cancel", "Batal"), () => {
			tabs = [];
			return render("import");
		});
	}
	node(main, "p", diagnostic);
	node(
		main,
		"h2",
		state.inbox.length +
			" · " +
			state.pages +
			" " +
			t("batches", "batch") +
			" · " +
			(state.duplicates || 0) +
			" " +
			t("repeated", "berulang"),
	);
	if (!state.inbox.length) return;
	const g = group(main),
		list = node(main, "section");
	const names = {
		new: t("New", "Baru"),
		same: t("Existing", "Sudah ada"),
		possible: t("Possible duplicate", "Mungkin duplikat"),
		alternative: t("Alternative", "Alternatif"),
		conflict: t("Conflict", "Konflik"),
	};
	const seen = new Set();
	const choices = state.inbox.map((r, i) => {
		const a = node(list, "article"),
			d = describe(a, r);
		const match = compare(r, state.books);
		const key = r.title.toLowerCase();
		if (seen.has(key) && match.kind === "new") match.kind = "possible";
		seen.add(key);
		node(
			d,
			"small",
			names[match.kind] +
				(match.book
					? " · " + match.book.title + " · " + (match.book.position || "?")
					: ""),
		);
		node(
			d,
			"small",
			r.url +
				" " +
				(r.resume || "") +
				" " +
				(r.latestUrl || "") +
				" " +
				(r.position ? t("Position ", "Posisi ") + r.position : ""),
		);
		const safe = match.kind === "new";
		const options = [["skip", t("Skip", "Lewati")]];
		if (!["same", "conflict"].includes(match.kind))
			options.push(["new", safe ? names.new : t("Keep separate", "Pisah")]);
		if (r.url && match.kind !== "same")
			options.push(["link", t("Add source to…", "Tambah sumber ke…")]);
		const op = select(d, options, safe ? "new" : "skip");
		let target;
		op.onchange = () => {
			target?.remove();
			if (op.value === "link")
				target = select(
					d,
					[
						["", "—"],
						...state.books
							.filter((b) => !b.archived)
							.map((b) => [b.id, b.title]),
					],
					match.book?.id,
				);
		};
		return {
			op,
			safe,
			get: () => {
				if (op.value === "skip") return [];
				const book = state.books.find((b) => b.id === target?.value);
				if (op.value === "link" && !book) throw Error("invalid");
				return [
					{
						i,
						key: identity(r),
						separate: !safe,
						target: op.value === "link" ? book.id : "",
						rev: book?.rev,
					},
				];
			},
		};
	});
	button(g, t("Select safe", "Pilih aman"), () =>
		choices.forEach((c) => {
			c.op.value = c.safe ? "new" : "skip";
			c.op.onchange();
		}),
	);
	button(g, t("Select none", "Kosongkan pilihan"), () =>
		choices.forEach((c) => {
			c.op.value = "skip";
			c.op.onchange();
		}),
	);
	button(
		g,
		t("Confirm import", "Konfirmasi impor"),
		async () => {
			const items = choices.flatMap((c) => c.get());
			await update("apply", { choices: items, mode: state.mode });
			notice.textContent =
				t("Imported ", "Diimpor ") +
				items.length +
				" · " +
				state.inbox.length +
				" " +
				t("remaining", "tersisa");
		},
		true,
	);
	button(g, t("Discard inbox", "Hapus antrean impor"), () => update("clear"));
	button(g, t("Export inbox", "Ekspor antrean"), () =>
		fileDownload("inbox", state.inbox),
	);
}
const grant = async () => {
	if (!(await chrome.permissions.request({ origins: ["http://localhost/*"] })))
		throw Error("denied");
};
function settings() {
	node(main, "h2", "Demo · localhost:4284");
	node(
		main,
		"p",
		t(
			"Only this demo is supported. The browser grants localhost across ports. The client uses port 4284 only.",
			"Hanya demo ini didukung. Browser memberi izin localhost lintas port. Klien hanya menggunakan 4284.",
		),
	);
	if (state.profiles.length)
		button(
			main,
			t("Export all demo queues", "Ekspor semua antrean demo"),
			async () => fileDownload("qrub-queues", await send("archiveQueues")),
		);
	if (state.status === "conflict")
		button(
			main,
			t(
				"Keep pending copy and reload web",
				"Simpan salinan tertunda dan muat web",
			),
			() => update("park", { id: state.first }),
		);
	const code = input(
		main,
		t("Web settings → Companion · code", "Pengaturan web → Companion · kode"),
	);
	button(main, t("Preview pairing", "Tinjau pairing"), async () => {
		await grant();
		await update("pair", { code: code.value.trim() });
	});
	if (state.proposal) {
		node(
			main,
			"p",
			t("Demo · separate profile ", "Demo · profil terpisah ") +
				state.proposal.slice(0, 8) +
				" · " +
				state.summary.join(" · ") +
				" " +
				t("(web, local, pending)", "(web, lokal, tertunda)"),
		);
		button(
			main,
			t("Connect separately", "Hubungkan terpisah"),
			() => update("accept", { profile: state.proposal }),
			true,
		);
		button(
			main,
			t(
				"Connect and preview local imports",
				"Hubungkan dan tinjau impor lokal",
			),
			() =>
				update("accept", { profile: state.proposal, merge: true }, "import"),
		);
		button(main, t("Cancel", "Batal"), () => update("cancel"));
	}
	if (state.mode !== "local") {
		link(main, "qRub Web", root);
		button(main, t("On device", "Di perangkat"), () => update("local"));
	}
	node(main, "h2", t("Demo reader", "Pembaca demo"));
	const track = select(
		main,
		[
			["manual", "Manual"],
			["smart", t("Smart", "Cerdas")],
			["open", t("On open", "Saat dibuka")],
		],
		state.track,
	);
	const restore = select(
		main,
		[
			["ask", t("Ask", "Tanya")],
			["always", t("Always", "Selalu")],
			["never", t("Never", "Jangan")],
		],
		state.restore,
	);
	button(main, t("Apply tracking", "Terapkan tracking"), async () => {
		if (track.value !== "manual") await grant();
		await update("tracking", { track: track.value, restore: restore.value });
	});
	node(main, "h2", t("Local recovery", "Pemulihan lokal"));
	node(
		main,
		"p",
		t(
			"Export before uninstall or changing profiles. Backups are unencrypted. Restore standalone backups in an empty local library only.",
			"Ekspor sebelum menghapus atau pindah profil. Backup tidak terenkripsi. Pulihkan backup mandiri hanya di koleksi lokal kosong.",
		),
	);
	button(main, t("Export backup", "Ekspor backup"), async () =>
		fileDownload("qrub-companion", await send("export")),
	);
	if (state.mode === "local") {
		const f = input(main, t("Restore JSON", "Pulihkan JSON"), "", "file");
		f.onchange = async () => {
			try {
				const file = f.files[0];
				if (file.size > 8000000) throw Error("limit");
				const data = JSON.parse(await file.text());
				if (
					data.format !== "qrub-1" ||
					data.profile !== "local" ||
					!Array.isArray(data.books)
				)
					throw Error("invalid");
				for (const row of [...data.books, ...data.inbox])
					if (row.artwork) {
						if (
							typeof row.artwork !== "string" ||
							row.artwork.length > 120000 ||
							!/^UklGR[A-Za-z0-9+/]+=*$/.test(row.artwork)
						)
							throw Error("invalid");
						const image = new Image();
						image.src = "data:image/webp;base64," + row.artwork;
						await image.decode();
						if (image.width !== 160 || image.height !== 240)
							throw Error("invalid");
					}
				button(
					main,
					t("Confirm restore ", "Konfirmasi pemulihan ") + data.books.length,
					() => update("recover", { data, validated: true }, "library"),
				);
			} catch (e) {
				fail(e);
			}
		};
	}
}
async function render(next = section) {
	state = await send("view");
	section = next;
	document.documentElement.lang = state.lang;
	$("#language").textContent = t("ID", "EN");
	$("#language").onclick = () =>
		update("lang", { lang: t("id", "en") }).catch(fail);
	main.replaceChildren();
	const indicator = node(
		main,
		"small",
		state.mode === "local"
			? locale().local
			: "Demo " +
					state.mode.slice(0, 8) +
					" · " +
					locale()[state.status] +
					" · " +
					state.pending,
	);
	if (state.mode !== "local" && state.pending) {
		const watch = async () => {
			if (!indicator.isConnected || document.hidden) return;
			const x = await send("badge");
			if (x.mode !== state.mode) return;
			indicator.textContent =
				"Demo " +
				state.mode.slice(0, 8) +
				" · " +
				locale()[x.status] +
				" · " +
				x.pending;
			if (x.pending && ["pending", "offline"].includes(x.status))
				setTimeout(watch, 3000);
		};
		setTimeout(watch, 1500);
	}
	if (state.connected)
		button(main, t("Sync", "Sinkronkan"), () => update("sync"));
	const nav = node(main, "nav");
	for (const [key, title] of [
		["library", t("Library", "Koleksi")],
		["import", t("Import", "Impor")],
		["settings", t("Settings", "Setelan")],
	]) {
		const b = button(nav, title, () => render(key));
		b.setAttribute("aria-pressed", String(section === key));
	}
	if (innerWidth < 500)
		button(nav, "↗", () =>
			chrome.tabs.create({
				url: chrome.runtime.getURL("index.html") + "#" + section,
			}),
		).setAttribute("aria-label", t("Open full page", "Buka halaman penuh"));
	({ library, import: inbox, settings })[section]();
}
try {
	[tab] = await chrome.tabs.query({ active: true, currentWindow: true });
	active = context(tab);
	await render(
		["#settings", "#import"].includes(location.hash)
			? location.hash.slice(1)
			: section,
	);
} catch (e) {
	fail(e);
}
