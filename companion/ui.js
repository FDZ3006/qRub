import { sourceFor } from "./providers.js";
import { selection } from "./updates.js";
import { chooseDeletion } from "./deleteDialog.js";
import {
	exchangeChecks,
	betaTab,
	reviewTarget,
	sendSelection,
	updateInfo,
} from "./beta.js";
import {
	safeCandidate,
	sourceChoices,
	parse,
	compare,
	context,
	root,
	fixture,
} from "./import.js";
import {
	readerOrigin,
	sourceRatio,
	readerMatch,
	identity,
	cleanLink,
} from "./transfer.js";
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
		version: state?.version,
		...props,
		op,
	});
	if (r.error) throw Error(r.error);
	return r.data;
}
function fail(e) {
	notice.textContent =
		{
			chooseSeries: t(
				"Choose a saved series before linking.",
				"Pilih seri tersimpan sebelum menautkan.",
			),
			cooldown: t(
				"Recently checked. Try again in a minute.",
				"Baru diperiksa. Coba lagi dalam satu menit.",
			),
			rate: t(
				"Too many checks. Try again later.",
				"Terlalu banyak pemeriksaan. Coba lagi nanti.",
			),
			empty: t(
				"No collection found. Try a collection page or paste links.",
				"Koleksi tidak ditemukan. Buka halaman koleksi atau tempel tautan.",
			),
			conflict: t(
				"Check for an open web review or a newer edit before retrying.",
				"Periksa tinjauan web yang belum selesai atau perubahan yang lebih baru.",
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
	if (op !== "stage") diagnostic = "";
	await render(next);
	notice.textContent =
		op === "quick" && state.mode !== "local"
			? t("Review in qRub Web", "Tinjau di qRub Web")
			: op === "sync"
				? locale()[state.status]
				: op === "pair"
					? t("Confirm below to connect", "Konfirmasi di bawah untuk terhubung")
					: op === "accept"
						? t("Connected", "Terhubung")
						: ["stage", "direct"].includes(op)
							? t("Ready to review", "Siap ditinjau")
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
	if (!r.artwork) node(p, "span", r.title.slice(0, 1).toUpperCase(), "spine");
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
				: r.file
					? t("Needs local image", "Perlu file gambar")
					: r.cover
						? t("Cover link", "Tautan sampul")
						: t("No cover", "Tanpa sampul"),
		]
			.filter(Boolean)
			.join(" · "),
	);
	if (r.status)
		node(
			d,
			"small",
			r.status === "Up to Date"
				? t("Caught up at import", "Terkejar saat impor")
				: r.status === "Reading"
					? t("Reading", "Sedang dibaca")
					: r.status,
		);
	if (sourceRatio(r))
		node(d, "small", t("Source indicator · ", "Indikator sumber · ") + r.ratio);
	if (r.next || r.latest || r.lastRead || r.position)
		node(
			d,
			"small",
			[
				r.position && t("Position ", "Posisi ") + r.position,
				r.lastRead && t("Last read ", "Terbaca ") + r.lastRead,
				r.latest && t("Latest ", "Terbaru ") + r.latest,
				r.next && t("Continue ", "Lanjut ") + r.next,
			]
				.filter(Boolean)
				.join("  ·  "),
			"progress",
		);
	return d;
}
function betaPanel() {
	const panel = node(main, "section", "", "capture transfer");
	node(panel, "strong", t("Send to qRub", "Kirim ke qRub"));
	if (state.mode !== "local" || !state.books.length) {
		node(
			panel,
			"small",
			t(
				"Import pages in Standalone first. Paired libraries stay separate.",
				"Impor halaman di Mandiri dahulu. Koleksi terhubung tetap terpisah.",
			),
		);
		return;
	}
	node(
		panel,
		"small",
		t(
			"Select saved series. Check the destination, then review in the web app.",
			"Pilih seri tersimpan. Periksa tujuan, lalu tinjau di web.",
		),
	);
	const list = node(panel, "div", "", "picks");
	const choices = state.books
		.filter((b) => !b.archived)
		.map((book) => {
			const label = node(list, "label");
			const check = node(label, "input");
			check.type = "checkbox";
			label.append(book.title);
			return { book, check };
		});
	const controls = group(panel);
	button(controls, t("Select all", "Pilih semua"), () => {
		for (const c of choices) c.check.checked = true;
		count();
	});
	button(controls, t("Clear", "Kosongkan"), () => {
		for (const c of choices) c.check.checked = false;
		count();
	});
	const count = () => {
		submit.disabled = !choices.some((c) => c.check.checked);
		submit.textContent =
			t("Send for review", "Kirim untuk ditinjau") +
			" · " +
			choices.filter((c) => c.check.checked).length;
	};
	list.onchange = count;
	const status = node(panel, "small");
	let target;
	const submit = button(
		panel,
		"",
		async () => {
			if (!target) throw Error("denied");
			const current = await send("view");
			if (current.mode !== "local" || current.version !== state.version)
				throw Error("conflict");
			await sendSelection(
				tab,
				target,
				choices
					.filter((c) => c.check.checked)
					.map((c) =>
						selection(
							c.book,
							current.watches?.find((w) => w.id === c.book.id),
						),
					),
			);
			panel.replaceChildren();
			node(
				panel,
				"strong",
				t("Sent · Awaiting review", "Terkirim · Menunggu tinjauan"),
			);
			node(
				panel,
				"small",
				t(
					"Close this popup and select Review in qRub. Your standalone copy stays here.",
					"Tutup popup dan pilih Tinjau di qRub. Salinan Mandiri tetap di sini.",
				),
			);
		},
		true,
	);
	submit.disabled = true;
	reviewTarget(tab)
		.then((x) => {
			target = x;
			status.textContent =
				x.origin + " · " + t("Transfer code ", "Kode transfer ") + x.profile;
			count();
		})
		.catch(() => {
			status.textContent = t(
				"Reload qRub and reopen Companion.",
				"Muat ulang qRub dan buka kembali Companion.",
			);
		});
}
const languages = [
	["en", "English"],
	["id", "Indonesia"],
	["es", "Español"],
	["pt-br", "Português"],
	["fr", "Français"],
	["ja", "日本語"],
	["ko", "한국어"],
	["zh", "中文"],
];
async function permit(source) {
	if (
		!source ||
		!(await chrome.permissions.request({ origins: [source.origin + "/*"] }))
	)
		throw Error("denied");
}
function showRelease(parent, w) {
	if (!w) return;
	if (w.latest) link(parent, t("Chapter ", "Bab ") + w.latest, w.latestUrl);
	if (w.cover)
		node(
			parent,
			"small",
			t("Cover reference found", "Referensi sampul tersedia"),
		);
	if (w.checked) node(parent, "small", new Date(w.checked).toLocaleString());
	if (w.issue)
		node(
			parent,
			"small",
			{
				rate: t(
					"Source busy. Checks paused.",
					"Sumber sibuk. Pemeriksaan dijeda.",
				),
				blocked: t(
					"This source declined the request. For MangaDex, use Check MangaDex in qRub Web.",
					"Permintaan ditolak sumber. Untuk MangaDex, pilih Periksa MangaDex di qRub Web.",
				),
				denied: t("Access revoked", "Akses dicabut"),
				unknown: t(
					"No matching chapter found.",
					"Bab yang sesuai tidak ditemukan.",
				),
				older: t("Earlier result ignored.", "Hasil lebih lama diabaikan."),
			}[w.issue] ||
				t(
					"Could not check this source. Try the open page.",
					"Gagal memeriksa sumber. Coba halaman terbuka.",
				),
		);
}
// Run only while the user keeps this popup open. Group by origin so a
// permission prompt never grants access to an unrelated selected site.
function siteBatch(box, items, target, pick, lang) {
	const panel = node(box, "details");
	node(
		panel,
		"summary",
		t("Check multiple on this site", "Periksa beberapa di situs ini"),
	);
	const list = node(panel, "div", "", "picks");
	const status = node(panel, "small");
	const controls = group(panel);
	const output = node(panel, "section");
	let choices = [],
		stop = false;
	function reset() {
		list.replaceChildren();
		output.replaceChildren();
		status.textContent = "";
		const origin = sourceFor(items[+pick.value].url, lang.value).origin;
		const site = items.filter(
			(b) => !b.webDex && sourceFor(b.url, lang.value)?.origin === origin,
		);
		panel.hidden = !site.length;
		choices = site.map((b) => {
			const label = node(list, "label");
			const check = node(label, "input");
			check.type = "checkbox";
			label.append(b.title + " · " + b.edition);
			return { b, check };
		});
		status.textContent =
			origin +
			" · " +
			site.length +
			t(
				" visible. Keep this popup open. Up to 200 titles.",
				" terlihat. Biarkan popup terbuka. Maksimum 200 judul.",
			);
	}
	pick.addEventListener("change", reset);
	lang.addEventListener("change", reset);
	reset();
	button(controls, t("Select visible", "Pilih terlihat"), () => {
		const ids = new Set();
		for (const { b, check } of choices) {
			check.checked = ids.size < 200 && !ids.has(b.id);
			if (check.checked) ids.add(b.id);
		}
	});
	const cancel = button(
		controls,
		t("Stop checks", "Hentikan pemeriksaan"),
		() => {
			stop = true;
		},
	);
	cancel.hidden = true;
	button(
		controls,
		t("Check selected", "Periksa pilihan"),
		async () => {
			const chosen = choices.filter((x) => x.check.checked);
			if (
				!chosen.length ||
				chosen.length > 200 ||
				new Set(chosen.map((x) => x.b.id)).size !== chosen.length
			) {
				status.textContent = t(
					"Select 1–200 titles, one source each.",
					"Pilih 1–200 judul, satu sumber per judul.",
				);
				return;
			}
			const language = lang.value;
			pick.disabled = lang.disabled = true;
			stop = false;
			output.replaceChildren();
			const results = [];
			try {
				await permit(sourceFor(chosen[0].b.url, language));
				cancel.hidden = false;
				for (const [i, { b, check }] of chosen.entries()) {
					if (i) await new Promise((resolve) => setTimeout(resolve, 3200));
					if (stop || !panel.isConnected) break;
					status.textContent = i + 1 + " / " + chosen.length + " · " + b.title;
					try {
						const row = await send("checkWeb", { url: b.url, language });
						if (stop) break;
						if (row.latest || row.cover) {
							const book = selection({ ...b, links: [b.url] }, row);
							book.via = "web:" + book.via;
							results.push(book);
							check.checked = false;
						}
						node(
							output,
							"small",
							b.title +
								" · " +
								(row.latest ? "Ch. " + row.latest : row.issue || "—"),
						);
						if (row.issue === "rate") break;
					} catch (e) {
						node(output, "small", b.title + " · " + e.message);
						if (e.message === "rate") break;
					}
				}
				status.textContent =
					results.length +
					" / " +
					chosen.length +
					t(
						" ready. Unchecked results stay in the review preview.",
						" siap. Hasil dapat dipilih saat tinjauan.",
					);
				if (results.length)
					button(
						output,
						t("Review batch", "Tinjau hasil massal"),
						async () => {
							await sendSelection(tab, target, results);
							output.replaceChildren();
							status.textContent = t(
								"Sent. Open Review on Home.",
								"Terkirim. Buka Tinjau di Beranda.",
							);
						},
						true,
					);
			} finally {
				pick.disabled = lang.disabled = false;
				cancel.hidden = true;
			}
		},
		true,
	);
}

function webChecks() {
	const box = node(main, "section", "", "capture");
	node(box, "strong", t("From qRub Web", "Dari qRub Web"));
	node(
		box,
		"small",
		t(
			"Open Updates on the web, then select a source here. Only the chosen page or MangaDex ID is requested. Keep this popup open.",
			"Buka Pembaruan di web, lalu pilih sumber di sini. Hanya halaman pilihan atau ID MangaDex yang diminta. Biarkan popup terbuka.",
		),
	);
	button(box, t("Show web sources", "Tampilkan sumber web"), async () => {
		const target = await reviewTarget(tab);
		const [result] = await chrome.scripting.executeScript({
			target: { tabId: tab.id, documentIds: [target.documentId] },
			func: () =>
				Array.from(document.querySelectorAll("[data-release-url]"))
					.slice(0, 500)
					.map((el) => ({
						url: el.dataset.releaseUrl,
						title: el.dataset.releaseTitle,
						id: el.dataset.releaseId,
						edition: el.dataset.releaseEdition,
						webDex: !!el.querySelector("[data-dex-check]"),
					})),
		});
		const items = result.result.filter(
			(b, i, all) =>
				sourceFor(b.url, "en") &&
				all.findIndex(
					(x) => x.url === b.url && x.id === b.id && x.edition === b.edition,
				) === i,
		);
		if (!items.length) {
			notice.textContent = t(
				"No supported series links on this page.",
				"Tidak ada tautan seri yang didukung di halaman ini.",
			);
			return;
		}
		box.replaceChildren();
		const pick = select(
			box,
			items.map((b, i) => [String(i), b.title + " · " + b.edition]),
		);
		const info = node(box, "small");
		const lang = select(box, languages, state.lang);
		const tip = node(box, "small");
		const resultBox = node(box, "section");
		const explain = () => {
			const source = sourceFor(items[+pick.value].url, lang.value);
			lang.hidden = !source.dex && !source.origin.includes("mangafire.to");
			tip.textContent = items[+pick.value].webDex
				? t(
						"qRub Web checks the public title ID and language. Review the result in the web tab.",
						"qRub Web memeriksa ID judul publik dan bahasa. Tinjau hasil di tab web.",
					)
				: "";
			info.textContent = source.origin + " · " + items[+pick.value].url;
			resultBox.replaceChildren();
		};
		pick.onchange = lang.onchange = explain;
		siteBatch(box, items, target, pick, lang);
		explain();
		button(
			box,
			t("Check source", "Periksa sumber"),
			async () => {
				const b = items[+pick.value],
					source = sourceFor(b.url, lang.value);
				resultBox.replaceChildren();
				if (source.dex && b.webDex) {
					const [shot] = await chrome.scripting.executeScript({
						target: { tabId: tab.id, documentIds: [target.documentId] },
						args: [b.id, b.url, b.edition, lang.value, target.ticket],
						func: (id, url, edition, language, ticket) => {
							if (
								document.hidden ||
								document.documentElement.dataset.qrub !== ticket
							)
								return false;
							const row = Array.from(
								document.querySelectorAll("[data-release-url]"),
							).find(
								(r) =>
									r.dataset.releaseId === id &&
									r.dataset.releaseUrl === url &&
									r.dataset.releaseEdition === edition,
							);
							const picker = row?.querySelector(".dexCheck select"),
								check = row?.querySelector("[data-dex-check]");
							if (!picker || !check || check.disabled) return false;
							picker.value = language;
							if (!picker.value) return false;
							picker.dispatchEvent(new Event("change", { bubbles: true }));
							row.scrollIntoView({ block: "center" });
							check.click();
							return true;
						},
					});
					if (!shot.result) throw Error("conflict");
					node(
						resultBox,
						"strong",
						t(
							"Check started. Close this popup to see the result beside the title.",
							"Pemeriksaan dimulai. Tutup popup untuk melihat hasil di sebelah judul.",
						),
					);
					return;
				}
				node(resultBox, "small", t("Checking source…", "Memeriksa sumber…"));
				try {
					await permit(source);
				} catch (e) {
					resultBox.replaceChildren();
					throw e;
				}
				const row = await send("checkWeb", {
					url: b.url,
					language: source.language,
				});
				if (b !== items[+pick.value] || source.language !== lang.value) return;
				resultBox.replaceChildren();
				showRelease(resultBox, row);
				if (!row.latest && !row.cover) return;
				if (row.title) node(resultBox, "strong", row.title);
				button(
					resultBox,
					t("Send for review", "Kirim untuk ditinjau"),
					async () => {
						const book = selection({ ...b, links: [b.url] }, row);
						book.via = "web:" + book.via;
						await sendSelection(tab, target, [book]);
						resultBox.replaceChildren();
						node(
							resultBox,
							"strong",
							t(
								"Sent. Open Review on Home.",
								"Terkirim. Buka Tinjau di Beranda.",
							),
						);
					},
					true,
				);
			},
			true,
		);
		if (state.mode === "local") {
			node(
				box,
				"small",
				t(
					"Following saves the title, edition and link in Standalone. This copy remains after clearing qRub Web.",
					"Mengikuti menyimpan judul, edisi dan tautan di Mandiri. Salinan ini tetap ada setelah qRub Web dikosongkan.",
				),
			);
			button(box, t("Follow in Standalone", "Ikuti di Mandiri"), async () => {
				const b = items[+pick.value],
					source = sourceFor(b.url, lang.value);
				await permit(source);
				const current = await send("view");
				if (current.mode !== "local") throw Error("conflict");
				let book = current.books.find((x) => x.url === b.url && !x.archived);
				if (!book) {
					await send("quick", {
						row: { title: b.title, edition: b.edition, url: b.url, via: "tab" },
					});
					book = (await send("view")).books.find(
						(x) => x.url === b.url && !x.archived,
					);
				}
				if (!book || (book.edition && book.edition !== b.edition))
					throw Error("conflict");
				await update("check", {
					id: book.id,
					language: source.language,
					follow: true,
				});
			});
		}
	});
}
function releases() {
	if (betaTab(tab)) webChecks();
	if (state.mode !== "local") {
		node(
			main,
			"p",
			t(
				"Switch to Standalone for background checks.",
				"Gunakan Mandiri untuk pemeriksaan berkala.",
			),
		);
		return;
	}
	const watches = state.watches || [];
	const sources = state.books.filter(
		(b) => !b.archived && sourceFor(b.url, "en"),
	);
	const box = node(main, "section", "", "capture");
	node(
		box,
		"strong",
		t("Followed series", "Seri yang diikuti") +
			" · " +
			watches.filter((w) => w.follow).length,
	);
	node(
		box,
		"small",
		t(
			"Follow checks permitted public pages about every four hours while the browser runs. The first check sets a baseline. Send results for review from Library.",
			"Ikuti untuk memeriksa halaman publik yang diizinkan sekitar empat jam sekali saat browser berjalan. Pemeriksaan pertama menjadi acuan. Kirim hasil dari Koleksi untuk ditinjau.",
		),
	);
	button(
		box,
		state.alerts
			? t("Turn off alerts", "Matikan notifikasi")
			: t("Enable notifications", "Aktifkan notifikasi"),
		async () => {
			if (
				!state.alerts &&
				!(await chrome.permissions.request({ permissions: ["notifications"] }))
			)
				throw Error("denied");
			await update("alerts", { on: !state.alerts });
		},
	);
	if (!sources.length) {
		node(
			main,
			"p",
			t(
				"Save a supported HTTPS series link in Standalone to start.",
				"Simpan tautan seri HTTPS yang didukung di Mandiri untuk memulai.",
			),
		);
		return;
	}
	const search = input(main, t("Find a series", "Cari seri"));
	const list = node(main, "div");
	function fill() {
		list.replaceChildren();
		const watched = new Map(watches.map((w) => [w.id, w]));
		const rank = (b) =>
			watched.get(b.id)?.unseen ? 2 : watched.has(b.id) ? 1 : 0;
		for (const b of sources
			.filter((b) => b.title.toLowerCase().includes(search.value.toLowerCase()))
			.sort((a, b) => rank(b) - rank(a))
			.slice(0, 60)) {
			const w = watched.get(b.id);
			const item = node(list, "section", "", "capture");
			node(item, "strong", (w?.unseen ? t("New · ", "Baru · ") : "") + b.title);
			const src = sourceFor(b.url, w?.language || state.lang);
			node(
				item,
				"small",
				src.origin + (w?.follow ? t(" · Following", " · Diikuti") : ""),
			);
			showRelease(item, w);
			if (w?.title && w.title !== b.title) node(item, "small", w.title);
			const lang = select(item, languages, src.language);
			lang.setAttribute("aria-label", t("Chapter language", "Bahasa bab"));
			lang.hidden = !src.dex && !/mangafire/.test(src.origin);
			const controls = group(item);
			async function check(follow) {
				const source = sourceFor(b.url, lang.value);
				await permit(source);
				notice.textContent = t("Checking source…", "Memeriksa sumber…");
				await update("check", { id: b.id, language: lang.value, follow });
			}
			button(controls, t("Check now", "Periksa sekarang"), () =>
				check(!!w?.follow),
			);
			if (!w?.follow)
				button(controls, t("Follow", "Ikuti"), () => check(true), true);
			if (active?.url === b.url && !src.dex)
				button(
					controls,
					t("Check open page", "Periksa halaman terbuka"),
					async () => {
						const [shot] = await chrome.scripting.executeScript({
							target: { tabId: tab.id },
							args: [b.url],
							func: (url) =>
								location.href === url
									? {
											links: Array.from(document.links)
												.slice(0, 3000)
												.filter(
													(a) =>
														a.getClientRects().length && a.href.length < 1500,
												)
												.map((a) => [a.href, a.textContent.slice(0, 180)]),
											cover: document.querySelector('meta[property="og:image"]')
												?.content,
										}
									: null,
						});
						if (!shot.result) throw Error("conflict");
						await update("loaded", {
							id: b.id,
							language: lang.value,
							links: shot.result.links,
							cover: shot.result.cover,
						});
					},
				);
			if (w?.follow)
				button(
					controls,
					w.muted ? t("Unmute", "Bunyikan") : t("Mute", "Senyapkan"),
					() => update("mute", { id: b.id, on: !w.muted }),
				);
			if (w?.unseen)
				button(controls, t("Mark seen", "Tandai dilihat"), () =>
					update("seen", { id: b.id, latest: w.latest }),
				);
			if (w)
				button(controls, t("Stop and forget", "Hentikan dan lupakan"), () =>
					update("forgetWatch", { id: b.id }),
				);
		}
	}
	search.oninput = fill;
	fill();
}

function library() {
	if (betaTab(tab)) {
		betaPanel();
		return;
	}

	const collection = active?.url.startsWith(root + "/demo/library/");
	const current = active && readerMatch(state.books, active.url);
	const reader = current || fixture.test(active?.resume);
	if (current) {
		const box = node(main, "section", "", "capture");
		node(box, "strong", current.book.title);
		node(
			box,
			"small",
			"Ch. " +
				current.chapter +
				" · " +
				(state.track === "smart"
					? t("Smart resume on", "Lanjut cerdas aktif")
					: t("Manual progress", "Progres manual")),
		);
	}
	if (active && !reader) {
		const panel = node(main, "section", "", "capture");
		node(panel, "strong", new URL(active.url).hostname);
		node(
			panel,
			"small",
			t(
				"Loaded items only. Check filters and import only permitted data.",
				"Hanya item yang sudah dimuat. Periksa filter dan izin pemindahan data.",
			),
		);
		button(
			panel,
			collection
				? t(
						"Import this page with sample art",
						"Impor halaman beserta sampul demo",
					)
				: t("Import this page", "Impor halaman ini"),
			() => update("direct", { tab: tab.id, expected: tab.url }, "import"),
			true,
		);
	}
	if (!collection && !current) {
		const quick = node(main, "section", "", "capture quick");
		node(
			quick,
			"h2",
			reader ? t("Reader", "Pembaca") : t("Quick save", "Simpan cepat"),
		);
		const title = input(quick, t("Title", "Judul"), active?.title);
		const url = input(quick, "URL", active?.url);
		const position = input(
			quick,
			t("Position (optional)", "Posisi (opsional)"),
		);
		const row = () => ({
			...(url.value === active?.url ? active : {}),
			title: title.value,
			url: url.value,
			position: position.value,
			via: "quick",
		});
		const g = group(quick);
		button(
			g,
			state.mode === "local"
				? t("Save", "Simpan")
				: t("Review on web", "Tinjau di web"),
			() => update("quick", { row: row() }),
			true,
		);
		button(g, t("Match or add source", "Cocokkan atau tambah sumber"), () =>
			update("stage", { rows: [row()] }, "import"),
		);
	}
	const smart = state.track === "smart";
	button(
		main,
		smart
			? t("Smart resume", "Lanjut cerdas")
			: t("Set up smart resume", "Atur lanjut baca"),
		() => render("settings"),
	);
	const last = current
		? state.points.find((p) => p.id === current.book.id)
		: state.points[0];
	if (last) {
		const spot = node(main, "section", "", "capture");
		node(spot, "strong", state.books.find((x) => x.id === last.id)?.title);
		link(
			spot,
			t("Resume Ch. ", "Lanjut Ch. ") +
				last.chapter +
				" · " +
				Math.round(last.percent) +
				"%",
			last.url,
		);
	}
	if (state.undo)
		button(main, t("Undo last change", "Urungkan perubahan"), () =>
			update("undo"),
		);
	node(main, "h2", t("Library", "Koleksi") + " · " + state.books.length);
	const filter = input(main, t("Find a series", "Cari seri"));
	const toolbar = group(main);
	async function removeSeries(items, single = false) {
		const version = state.version;
		const chosen = await chooseDeletion(
			items,
			single,
			(b) => (b.links.length ? new URL(b.links[0]).hostname : ""),
			t,
			t(
				"Only this standalone copy will change. The web library stays intact.",
				"Hanya salinan Mandiri ini yang berubah. Koleksi web tetap utuh.",
			),
		);
		if (chosen.length)
			await update("delete-series", {
				mode: "local",
				version,
				confirm: true,
				rows: chosen.map(({ id, rev }) => ({ id, rev })),
			});
	}
	const list = node(main, "section", "", "results");
	function fill() {
		list.replaceChildren();
		const books = state.books.filter(
			(x) =>
				x.title.toLowerCase().includes(filter.value.toLowerCase()) ||
				x.links.some((link) =>
					new URL(link).hostname.includes(filter.value.trim().toLowerCase()),
				),
		);
		toolbar.replaceChildren();
		if (books.length && state.mode === "local")
			button(toolbar, t("Select series", "Pilih seri"), () =>
				removeSeries(books),
			);
		if (active)
			books.sort(
				(a, b) =>
					Number(
						current ? current.book.id === b.id : b.links.includes(active.url),
					) -
					Number(
						current ? current.book.id === a.id : a.links.includes(active.url),
					),
			);
		if (!books.length)
			node(
				list,
				"p",
				filter.value
					? t("No matching series.", "Tidak ada seri yang cocok.")
					: t(
							"Save a title above or open Import to add your collection.",
							"Simpan judul atau buka Impor untuk menambah koleksi.",
						),
			);
		for (const book of books) {
			const box = node(list, "article"),
				d = describe(box, book);
			if (state.mode === "local")
				button(d, t("Delete permanently", "Hapus permanen"), () =>
					removeSeries([book], true),
				);
			if (book.archived) {
				node(d, "small", t("Archived", "Diarsipkan"));
				continue;
			}
			const point = state.points.find((x) => x.id === book.id);
			if (point)
				link(
					d,
					t("Last scroll · Ch. ", "Gulir terakhir · Ch. ") +
						point.chapter +
						" · " +
						Math.round(point.percent) +
						"%",
					point.url,
				);
			if (book.position && book.next && book.position !== book.next)
				node(
					d,
					"small",
					t("Resume opens chapter ", "Lanjut membuka bab ") + book.next,
				);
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
			const progress = node(d, "details");
			progress.open = books.length === 1 || current?.book.id === book.id;
			node(progress, "summary", t("Edit progress", "Ubah progres"));
			const pos = input(progress, t("Position", "Posisi"), book.position);
			const g = group(progress);
			if (point && point.chapter !== book.position)
				button(g, t("Use chapter ", "Gunakan bab ") + point.chapter, () => {
					pos.value = point.chapter;
					pos.focus();
				});
			if (book.suggest && !point)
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
		n("latest") +
		" · cover " +
		(n("cover") + n("file")) +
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
async function thumbnail(file) {
	if (file.size > 6000000 || !/^image\/(webp|jpeg|png|avif)$/.test(file.type))
		throw Error("limit");
	const image = await createImageBitmap(file);
	try {
		if (!image.width || !image.height || image.width * image.height > 20000000)
			throw Error("limit");
		const canvas = document.createElement("canvas");
		canvas.width = 160;
		canvas.height = 240;
		const scale = Math.min(160 / image.width, 240 / image.height),
			w = image.width * scale,
			h = image.height * scale;
		canvas
			.getContext("2d")
			.drawImage(image, (160 - w) / 2, (240 - h) / 2, w, h);
		return canvas.toDataURL("image/webp", 0.82).split(",")[1];
	} finally {
		image.close();
	}
}
document.addEventListener("paste", (e) => {
	if (
		section !== "import" ||
		e.defaultPrevented ||
		e.target.closest("input,textarea,[contenteditable]")
	)
		return;
	e.preventDefault();
	ingest(
		e.clipboardData.getData("text/plain"),
		e.clipboardData.getData("text/html"),
	).catch(fail);
});
function inbox() {
	if (active && !betaTab(tab) && !readerMatch(state.books, active.url)) {
		const panel = node(main, "section", "", "capture");
		node(panel, "strong", new URL(active.url).hostname);
		button(
			panel,
			t("Import this page", "Impor halaman ini"),
			() => update("direct", { tab: tab.id, expected: tab.url }, "import"),
			true,
		);
	}

	const source = node(main, "details", "", "source");
	source.open = !state.inbox.length;
	node(
		source,
		"summary",
		t("Paste, file or open tabs", "Tempel, file atau tab terbuka"),
	);
	node(
		source,
		"p",
		t(
			"Only submitted pages. Filters can hide results. Paste only data you can transfer. External images stay blocked.",
			"Hanya halaman yang ditambahkan. Filter bisa membatasi hasil. Tempel data yang boleh dipindah. Gambar eksternal diblokir.",
		),
	);
	const area = node(source, "textarea");
	area.setAttribute("aria-label", t("Paste collection", "Tempel koleksi"));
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
	const tools = group(source);
	button(tools, t("Stage text", "Tinjau teks"), () => ingest(area.value));
	const file = input(tools, "HTML · CSV · JSON", "", "file");
	file.onchange = async () => {
		try {
			const f = file.files[0];
			if (!f) return;
			if (f.size > 1500000) throw Error("limit");
			const kind = f.name.split(".").pop().toLowerCase();
			const data = await f.text();
			if (["html", "htm"].includes(kind)) await ingest("", data, "saved-page");
			else if (["json", "csv"].includes(kind)) await ingest(data, "", kind);
			else throw Error("invalid");
		} catch (e) {
			fail(e);
		}
	};
	button(tools, t("Preview open tabs", "Tinjau tab terbuka"), async () => {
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
	if (diagnostic) node(main, "small", diagnostic);
	node(
		main,
		"h2",
		state.inbox.length +
			t(" candidates · ", " kandidat · ") +
			state.pages +
			" " +
			t("batches", "batch") +
			" · " +
			(state.duplicates || 0) +
			" " +
			t("repeated in last batch", "berulang di batch terakhir"),
	);
	if (!state.inbox.length) return;
	const stats = node(main, "section", "", "capture");
	const count = (k) => state.inbox.filter((x) => x[k]).length;
	node(
		stats,
		"strong",
		t("Destination · ", "Tujuan · ") +
			(state.mode === "local"
				? t("On device", "Di perangkat")
				: "Personal " + state.mode.slice(0, 8)),
	);
	node(
		stats,
		"small",
		count("resume") +
			t(" resume · ", " lanjut · ") +
			count("latest") +
			t(" latest · ", " terbaru · ") +
			count("latestUrl") +
			t(" chapter links · ", " tautan bab · ") +
			count("artwork") +
			t(" local covers", " sampul lokal") +
			" · " +
			state.inbox.filter((x) => !x.artwork && (x.cover || x.file)).length +
			t(" cover references", " referensi sampul"),
	);
	const history = node(stats, "details");
	node(history, "summary", t("Manage batches", "Kelola batch"));
	for (const [i, b] of state.batches.entries()) {
		const g = group(history);
		node(g, "span", String(i + 1) + " · " + b.via + " · " + b.count);
		button(g, t("Remove batch ", "Hapus batch ") + (i + 1), () =>
			update("drop", { id: b.id }),
		);
	}
	if (state.inbox.some((r) => r.file && !r.artwork)) {
		const choose = input(
			history,
			t(
				"Match local cover files by name",
				"Cocokkan file sampul berdasarkan nama",
			),
			"",
			"file",
		);
		choose.multiple = true;
		choose.accept = "image/webp,image/jpeg,image/png,image/avif";
		choose.onchange = async () => {
			try {
				const files = new Map();
				for (const f of choose.files)
					files.set(f.name, files.has(f.name) ? null : f);
				const edits = [];
				for (const [i, r] of state.inbox.entries()) {
					const file = files.get(r.file);
					if (!file || r.artwork) continue;
					try {
						edits.push({ i, key: identity(r), artwork: await thumbnail(file) });
					} catch {
						/* Keep the row available for a manual replacement. */
					}
				}
				if (!edits.length) throw Error("invalid");
				await update("patch", { edits });
				notice.textContent =
					t("Matched covers · ", "Sampul cocok · ") + edits.length;
			} catch (e) {
				fail(e);
			}
		};
	}

	const g = group(main),
		list = node(main, "section", "", "results");
	const names = {
		new: t("New", "Baru"),
		same: t("Existing", "Sudah ada"),
		possible: t("Possible duplicate", "Mungkin duplikat"),
		alternative: t("Alternative", "Alternatif"),
		conflict: t("Conflict", "Konflik"),
	};
	const seen = new Set();
	let selected = 0;
	const choices = state.inbox.map((r, i) => {
		const a = node(list, "article"),
			d = describe(a, r);
		const match = compare(r, state.books);
		const key = r.title.toLowerCase();
		if (seen.has(key) && match.kind === "new") match.kind = "possible";
		seen.add(key);
		const safe = match.kind === "new" && safeCandidate(r, state.inbox);
		node(
			d,
			"small",
			(match.kind === "new" && !safe
				? t("Review title, links or edition", "Tinjau judul, tautan atau edisi")
				: names[match.kind]) +
				(match.book
					? " · " + match.book.title + " · " + (match.book.position || "-")
					: ""),
		);
		const detail = node(d, "details");
		node(detail, "summary", t("Links & corrections", "Tautan dan koreksi"));
		const title = input(detail, t("Title", "Judul"), r.title);
		const url = input(detail, "URL", r.url);
		const position = input(detail, t("Position", "Posisi"), r.position);
		if (r.resume)
			node(detail, "small", t("Continue · ", "Lanjut · ") + r.resume);
		if (r.latestUrl)
			node(detail, "small", t("Latest · ", "Terbaru · ") + r.latestUrl);
		if (r.file || r.cover)
			node(detail, "small", t("Cover · ", "Sampul · ") + (r.file || r.cover));
		const image = input(detail, t("Local cover", "Sampul lokal"), "", "file");
		image.accept = "image/webp,image/jpeg,image/png,image/avif";
		const save = async (patch) => {
			const y = scrollY;
			await update("patch", { edits: [{ i, key: identity(r), ...patch }] });
			window.scrollTo(0, y);
			main
				.querySelectorAll("section article select")
				[i]?.focus({ preventScroll: true });
		};
		image.onchange = async () => {
			try {
				if (image.files[0])
					await save({ artwork: await thumbnail(image.files[0]) });
			} catch (e) {
				fail(e);
			}
		};
		button(detail, t("Save correction", "Simpan koreksi"), () =>
			save({ title: title.value, url: url.value, position: position.value }),
		);
		const options = [["skip", t("Skip", "Lewati")]];
		if (state.mode !== "local")
			options.push(["new", t("Review on web", "Tinjau di web")]);
		else if (!["same", "conflict"].includes(match.kind))
			options.push(["new", safe ? names.new : t("Keep separate", "Pisah")]);
		if (
			state.mode === "local" &&
			r.url &&
			match.kind !== "same" &&
			match.kind !== "conflict"
		)
			options.push(["link", t("Add source to…", "Tambah sumber ke…")]);
		if (match.kind === "alternative")
			node(
				d,
				"small",
				t(
					"Same title? Choose Add source to keep both links and your current progress.",
					"Judul sama? Pilih Tambah sumber untuk menyimpan kedua tautan tanpa mengubah progres.",
				),
			);
		const op = select(
			d,
			options,
			safe && selected++ < 200 && !excluded.has(identity(r)) ? "new" : "skip",
		);
		op.setAttribute("aria-label", r.title);
		let target, picker;
		op.onchange = () => {
			if (op.value === "new") excluded.delete(identity(r));
			else excluded.add(identity(r));
			picker?.remove();
			target = undefined;
			if (op.value !== "link") return;
			picker = node(d, "div", "", "sourcePicker");
			const search = input(
				picker,
				t("Find saved series", "Cari seri tersimpan"),
				"",
				"search",
			);
			target = select(picker, []);
			target.setAttribute("aria-label", t("Saved series", "Seri tersimpan"));
			target.size = 5;
			const render = () => {
				const list = sourceChoices(state.books, r.title, search.value);
				target.replaceChildren();
				const blank = node(
					target,
					"option",
					list.length
						? t("Choose a series", "Pilih seri")
						: t("No matches", "Tidak ada hasil"),
				);
				blank.value = "";
				const suggested = search.value.trim()
					? []
					: list
							.filter((x) => x.score >= 0.5)
							.sort((a, b) => b.score - a.score)
							.slice(0, 3);
				const add = (parent, { book }) => {
					const site = book.url ? new URL(book.url).hostname : "";
					const option = node(
						parent,
						"option",
						[
							book.title,
							site,
							book.edition && book.edition !== site ? book.edition : "",
						]
							.filter(Boolean)
							.join(" · "),
					);
					option.value = book.id;
					option.title = option.textContent;
				};
				if (suggested.length) {
					const group = node(target, "optgroup");
					group.label = t("Suggested", "Saran");
					for (const x of suggested) add(group, x);
				}
				for (const x of list) if (!suggested.includes(x)) add(target, x);
				target.value = search.value ? "" : match.book?.id || "";
				if (target.selectedIndex < 0) target.value = "";
			};
			search.oninput = render;
			render();
			search.focus();
		};
		return {
			op,
			safe,
			get: () => {
				if (op.value === "skip") return [];
				const book = state.books.find((b) => b.id === target?.value);
				if (op.value === "link" && !book) {
					target.focus();
					throw Error("chooseSeries");
				}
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
	const total = node(stats, "small");
	const emptyHint = node(
		stats,
		"small",
		t(
			"Nothing selected. Review each skipped title below. Use Keep separate for a new series or Add source to for another site.",
			"Belum ada pilihan. Periksa judul yang dilewati. Pilih Pisah untuk seri baru atau Tambah sumber ke untuk situs lain.",
		),
	);
	const recount = () => {
		const n = choices.filter((c) => c.op.value !== "skip").length;
		emptyHint.hidden = n > 0 || !choices.length;
		total.textContent =
			n +
			t(
				" selected · up to 200 per import",
				" dipilih · maksimal 200 sekali impor",
			);
	};
	list.addEventListener("change", recount);
	recount();
	button(g, t("Select safe", "Pilih aman"), () =>
		choices.forEach((c, i) => {
			if (!i) selected = 0;
			c.op.value = c.safe && selected++ < 200 ? "new" : "skip";
			c.op.onchange();
			if (c === choices.at(-1)) recount();
		}),
	);
	button(g, t("Select none", "Kosongkan pilihan"), () =>
		choices.forEach((c) => {
			c.op.value = "skip";
			c.op.onchange();
			if (c === choices.at(-1)) recount();
		}),
	);
	button(
		g,
		state.mode === "local"
			? t("Confirm import", "Konfirmasi impor")
			: t("Review on web", "Tinjau di web"),
		async () => {
			const items = choices.flatMap((c) => c.get());
			if (!items.length) {
				notice.textContent = t(
					"Choose at least one series.",
					"Pilih minimal satu seri.",
				);
				return;
			}
			if (items.length > 200) throw Error("limit");
			if (
				state.mode !== "local" &&
				items.some((c) => state.inbox[c.i].via !== "demo") &&
				!confirm(
					t(
						"Review in qRub Web before saving?",
						"Kirim ke qRub Web untuk ditinjau sebelum disimpan?",
					),
				)
			)
				return;
			await update("apply", { choices: items, mode: state.mode });
			notice.textContent =
				(state.mode === "local"
					? t("Imported ", "Diimpor ")
					: t("Sent for web review ", "Dikirim ke tinjauan web ")) +
				items.length +
				" · " +
				state.inbox.length +
				" " +
				t("remaining", "tersisa");
		},
		true,
	);
	button(history, t("Discard inbox", "Hapus antrean impor"), () => {
		if (
			confirm(
				t("Discard all staged items?", "Hapus semua kandidat dari antrean?"),
			)
		)
			return update("clear");
	});
	button(history, t("Export inbox", "Ekspor antrean"), () =>
		fileDownload("inbox", state.inbox),
	);
}
const grant = async () => {
	if (!(await chrome.permissions.request({ origins: ["http://localhost/*"] })))
		throw Error("denied");
};
function readerSettings() {
	const reader = node(main, "section", "", "capture");
	node(reader, "h2", t("Smart resume", "Lanjut cerdas"));
	node(
		reader,
		"small",
		t(
			"For saved series in this profile. Companion stores scroll positions locally and shows the last spot on paired Home. Completion stays manual.",
			"Hanya seri tersimpan. Posisi gulir disimpan di profil ini. Saat terhubung, web menampilkan titik terakhir. Bab tidak ditandai selesai otomatis.",
		),
	);
	const origins = [
		...new Set(
			state.books
				.filter((b) => !b.archived)
				.flatMap((b) => b.links.map(readerOrigin))
				.filter(Boolean),
		),
	].sort();
	const enabled = state.sites || [];
	if (enabled.length)
		node(reader, "p", t("Enabled on ", "Aktif di ") + enabled.join(", "));
	if (!origins.length)
		node(
			reader,
			"p",
			t(
				"Save an HTTPS series link first.",
				"Simpan tautan seri HTTPS terlebih dahulu.",
			),
		);
	else
		node(
			reader,
			"p",
			t(
				"Enable one site at a time. The restore mode applies to all enabled sites. Only recognized chapter links in vertical readers are supported.",
				"Aktifkan per situs. Mode berlaku di semua situs aktif. Hanya tautan bab yang dikenali di pembaca vertikal yang didukung.",
			),
		);
	const controls = group(reader);
	const website = select(
		controls,
		origins.map((o) => [o, o]),
		origins.find((o) => o === readerOrigin(tab?.url)) || origins[0],
	);
	website.setAttribute("aria-label", t("Reading site", "Situs baca"));
	const restore = select(
		controls,
		[
			["ask", t("Ask first", "Tanya dulu")],
			["always", t("Auto resume", "Otomatis")],
			["never", t("Save only", "Simpan saja")],
		],
		state.restore,
	);
	restore.setAttribute("aria-label", t("Restore scroll", "Pulihkan gulir"));
	const smart = state.track === "smart";
	if (origins.length)
		button(
			controls,
			smart
				? t("Update resume", "Perbarui pengaturan")
				: t("Enable smart resume", "Aktifkan lanjut cerdas"),
			async () => {
				if (
					!(await chrome.permissions.request({
						origins: [website.value + "/*"],
					}))
				)
					throw Error("denied");
				await update("tracking", {
					track: "smart",
					origin: website.value,
					restore: restore.value,
				});
			},
			true,
		);
	if (smart) {
		button(controls, t("Turn off", "Nonaktifkan"), () =>
			update("tracking", { track: "manual", restore: state.restore }),
		);
		node(
			reader,
			"small",
			t(
				"Active · Reload reader tabs after changes. Auto resume respects an existing site position.",
				"Aktif · Muat ulang tab bacaan setelah mengubah setelan. Mode otomatis menghormati posisi dari situs.",
			),
		);
	}
	if (state.points.length)
		button(reader, t("Clear scroll history", "Hapus riwayat gulir"), () => {
			if (
				confirm(
					t(
						"Clear scroll positions for this profile?",
						"Hapus posisi gulir profil ini?",
					),
				)
			)
				return update("forget");
		});
}
function settings() {
	if (state.connected) readerSettings();
	const connection = node(main, "section", "", "capture");
	node(
		connection,
		"h2",
		t("Local pairing · localhost:4286", "Koneksi lokal · localhost:4286"),
	);
	node(
		connection,
		"p",
		t(
			"For qRub online, stay in Standalone and open Companion on the library tab. Pair only for the local web app. Browser permission covers localhost, qRub uses port 4286.",
			"Untuk qRub online, gunakan Mandiri dan buka Companion di tab koleksi. Pairing khusus web lokal. Izin browser berlaku untuk localhost, qRub memakai port 4286.",
		),
	);
	if (state.mode !== "local") {
		link(connection, "qRub Web", root);
		button(connection, t("On device", "Di perangkat"), () => update("local"));
	}
	if (state.status === "conflict")
		button(
			connection,
			t(
				"Keep pending copy and reload web",
				"Simpan salinan tertunda dan muat web",
			),
			() => update("park", { id: state.first }),
		);
	const pairing = state.connected ? node(connection, "details") : connection;
	if (state.connected) {
		node(pairing, "summary", t("Change connection", "Ganti koneksi"));
		pairing.open = !!state.proposal;
	}
	const form = node(pairing, "div", "", "pair");
	const code = input(
		form,
		t("Web settings → Companion · code", "Pengaturan web → Companion · kode"),
	);
	button(form, t("Preview pairing", "Tinjau pairing"), async () => {
		await grant();
		await update("pair", { code: code.value.trim() });
	});
	if (state.proposal) {
		node(pairing, "h2", t("Confirm connection", "Konfirmasi koneksi"));
		node(
			pairing,
			"p",
			t("Personal · separate profile ", "Personal · profil terpisah ") +
				state.proposal.slice(0, 8) +
				" · " +
				state.summary[0] +
				" web · " +
				state.summary[1] +
				t(" on device · ", " di perangkat · ") +
				state.summary[2] +
				t(" pending", " tertunda"),
		);
		button(
			pairing,
			t("Connect only", "Hubungkan saja"),
			() => update("accept", { profile: state.proposal }, "library"),
			true,
		);
		if (state.summary[1])
			button(
				pairing,
				t(
					"Connect and preview local imports",
					"Hubungkan dan tinjau impor lokal",
				),
				() =>
					update("accept", { profile: state.proposal, merge: true }, "import"),
			);
		button(pairing, t("Cancel", "Batal"), () => update("cancel"));
	}
	if (!state.connected) readerSettings();
	const recovery = node(main, "section", "", "capture");
	node(recovery, "h2", t("Local recovery", "Pemulihan lokal"));
	node(
		recovery,
		"p",
		t(
			"Export before uninstall or changing profiles. Backups are unencrypted. Restore standalone backups in an empty local library only.",
			"Ekspor sebelum menghapus atau pindah profil. Backup tidak terenkripsi. Pulihkan backup mandiri hanya di koleksi lokal kosong.",
		),
	);
	if (state.profiles.length)
		button(recovery, t("Export all queues", "Ekspor semua antrean"), async () =>
			fileDownload("qrub-queues", await send("archiveQueues")),
		);
	button(recovery, t("Export backup", "Ekspor backup"), async () =>
		fileDownload("qrub-companion", await send("export")),
	);
	if (state.mode === "local") {
		const f = input(recovery, t("Restore JSON", "Pulihkan JSON"), "", "file");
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
					recovery,
					t("Confirm restore ", "Konfirmasi pemulihan ") + data.books.length,
					() => update("recover", { data, validated: true }, "library"),
				);
			} catch (e) {
				fail(e);
			}
		};
	}
}
const excluded = new Set();
async function batchPopup(box) {
	const target = await reviewTarget(tab);
	const exchange = (request) => exchangeChecks(tab, target, request);
	const queue = await exchange({ op: "peek" });
	if (!queue?.sites?.length || !box.isConnected) return;
	const { job, language } = queue;
	const allowed = [];
	const groups = queue.sites.filter(
		({ origin }) =>
			sourceFor(origin + "/series/check", language)?.origin === origin,
	);
	for (const { origin } of groups) {
		if (await chrome.permissions.contains({ origins: [origin + "/*"] }))
			allowed.push(origin);
	}
	if (
		!(await exchange({ op: "permissions", job, language, allowed })) ||
		!box.isConnected
	)
		return;
	box.hidden = false;
	node(
		box,
		"strong",
		t("Web checks", "Pemeriksaan Web") + " · " + language.toUpperCase(),
	);
	const status = node(
		box,
		"small",
		queue.running
			? t(
					"Checking in this tab. You can close the popup.",
					"Sedang memeriksa di tab ini. Popup boleh ditutup.",
				)
			: t(
					"Choose sites, then start once. Keep the qRub tab open.",
					"Pilih situs lalu mulai sekali. Biarkan tab qRub terbuka.",
				),
	);
	if (queue.running) return;
	const controls = groups.map((site) => {
		const label = node(box, "label");
		const input = node(label, "input");
		input.type = "checkbox";
		input.checked = true;
		label.append(
			" " +
				new URL(site.origin).hostname +
				" (" +
				site.count +
				")" +
				(allowed.includes(site.origin)
					? ""
					: " · " + t("Needs permission", "Perlu izin")),
		);
		return { site, input };
	});
	const start = button(
		box,
		t("Check selected sites", "Periksa situs pilihan"),
		async () => {
			const sites = controls.filter((c) => c.input.checked).map((c) => c.site);
			if (!sites.length) return;
			const origins = sites
				.filter((s) => !allowed.includes(s.origin))
				.map((s) => s.origin + "/*");
			if (origins.length && !(await chrome.permissions.request({ origins })))
				throw Error("denied");
			for (const site of sites)
				if (
					!(await chrome.permissions.contains({
						origins: [site.origin + "/*"],
					}))
				)
					throw Error("denied");
			const meta = { job, language };
			const { state } = await chrome.storage.local.get("state");
			const due = Math.min(Date.now(), state?.lastLookup || 0) + 3100;
			if (
				!(await exchange({
					...meta,
					op: "permissions",
					allowed: sites.map((s) => s.origin),
					selected: true,
				})) ||
				!(await exchange({ ...meta, op: "drive", sites, due }))
			)
				throw Error("conflict");
			start.remove();
			for (const { input } of controls) input.disabled = true;
			status.textContent = t(
				"Checking selected sites. You can close this popup.",
				"Memeriksa situs pilihan. Popup boleh ditutup.",
			);
		},
		true,
	);
	for (const { input } of controls)
		input.onchange = () => {
			start.disabled = !controls.some((c) => c.input.checked);
		};
}
async function render(next = section) {
	const prior = state?.mode;
	state = await send("view");
	if (state.mode !== prior || !state.inbox.length) excluded.clear();
	section = next;
	history.replaceState(null, "", "#" + section);
	window.scrollTo(0, 0);
	document.documentElement.lang = state.lang;
	$("#language").textContent = t("EN", "ID");
	$("#language").onclick = () =>
		update("lang", { lang: t("id", "en") }).catch(fail);
	main.replaceChildren();
	if (betaTab(tab)) {
		const box = node(main, "section", "", "capture");
		box.hidden = true;
		batchPopup(box).catch(() => box.remove());
	}
	const status = node(main, "div", "", "profile");
	const indicator = node(
		status,
		"small",
		state.mode === "local"
			? t("Standalone · On device", "Mandiri · Di perangkat")
			: "Personal " +
					state.mode.slice(0, 8) +
					" · " +
					locale()[state.status] +
					" · " +
					state.pending +
					t(" pending", " tertunda"),
	);
	if (state.mode !== "local" && state.pending) {
		const watch = async () => {
			if (!indicator.isConnected || document.hidden) return;
			const x = await send("badge");
			if (x.mode !== state.mode) return;
			indicator.textContent =
				"Personal " +
				state.mode.slice(0, 8) +
				" · " +
				locale()[x.status] +
				" · " +
				x.pending +
				t(" pending", " tertunda");
			if (x.pending && ["pending", "offline"].includes(x.status))
				setTimeout(watch, 3000);
		};
		setTimeout(watch, 1500);
	}
	indicator.className = "connection";
	if (state.mode !== "local" && state.reviewCount)
		link(
			status,
			t("Review in qRub Web · ", "Tinjau di qRub Web · ") + state.reviewCount,
			root,
		);
	if (state.status === "denied")
		node(
			status,
			"small",
			t("Pair again in Settings", "Pasangkan ulang di Setelan"),
		);
	node(
		status,
		"small",
		state.books.length +
			t(" series · ", " seri · ") +
			state.inbox.length +
			t(" in inbox", " dalam antrean impor"),
	);
	if (state.proposal && section !== "settings")
		button(status, t("Confirm connection", "Konfirmasi koneksi"), () =>
			render("settings"),
		);
	if (state.connected)
		button(status, t("Sync", "Sinkronkan"), () => update("sync"));
	const nav = node(main, "nav");
	for (const [key, title] of [
		["library", t("Library", "Koleksi")],
		["import", t("Import", "Impor")],
		[
			"updates",
			t("Updates", "Pembaruan") +
				(state.watches?.some((w) => w.unseen) ? " •" : ""),
		],
		["settings", t("Settings", "Setelan")],
	]) {
		const b = button(nav, title, () => render(key));
		b.setAttribute("aria-pressed", String(section === key));
	}
	if (innerWidth < 500 || active)
		button(nav, "↗", () =>
			chrome.tabs.create({
				url: chrome.runtime.getURL("index.html") + "#" + section,
			}),
		).setAttribute("aria-label", t("Open full page", "Buka halaman penuh"));
	({ library, import: inbox, settings, updates: releases })[section]();
	if (document.activeElement === document.body && prior)
		nav.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
}
try {
	[tab] = await chrome.tabs.query({ active: true, currentWindow: true });
	active = context(tab);
	document.body.classList.toggle("popup", !!active);
	await render(
		["#settings", "#import", "#updates"].includes(location.hash)
			? location.hash.slice(1)
			: section,
	);
} catch (e) {
	fail(e);
}

if (tab && !tab.incognito)
	updateInfo(tab)
		.then((info) => {
			if (!info) return;
			const box = document.createElement("section");
			box.className = "capture";
			const heading = group(box);
			node(
				heading,
				"strong",
				t("Update available", "Pembaruan tersedia") +
					" · " +
					info.installed +
					" → " +
					info.latest,
			);
			button(heading, t("Dismiss", "Tutup"), async () => {
				await chrome.storage.local.set({ dismissedVersion: info.latest });
				box.remove();
			});
			const controls = group(box);
			link(controls, t("Download Web ZIP", "Unduh ZIP Web"), info.download);
			link(controls, t("Release notes", "Catatan rilis"), info.notes);
			main.before(box);
		})
		.catch(() => {});
