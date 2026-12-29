import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { mkdtempSync, readFileSync, writeFileSync, cpSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

// Grant only the offline fixture origin in a disposable copy. Never change the package.
const work = mkdtempSync("/tmp/qrub-cards-"),
	ext = join(work, "extension"),
	profile = join(work, "profile");
cpSync(process.env.QRUB_TEST_PACKAGE || "build/companion", ext, {
	recursive: true,
});
const manifest = JSON.parse(readFileSync(ext + "/manifest.json", "utf8"));
assert(!manifest.host_permissions);
manifest.host_permissions = ["https://library.test/*"];
writeFileSync(ext + "/manifest.json", JSON.stringify(manifest));
const launch = () =>
	chromium.launchPersistentContext(profile, {
		headless: true,
		executablePath: process.env.QRUB_TEST_CHROME,
		args: [
			"--disable-extensions-except=" + ext,
			"--load-extension=" + ext,
			"--host-resolver-rules=MAP * ~NOTFOUND",
			"--disable-background-networking",
		],
	});
function page(start: number, n: number, saved = false) {
	const rack = Array.from(
		{ length: 4 },
		(_, i) =>
			'<a href="https://library.test/comics/other' +
			i +
			'/chapter/1#resume">Extra ' +
			i +
			"13%Ch. 5Ch. 40</a>",
	).join("");
	return (
		rack +
		"<main>" +
		Array.from({ length: n }, (_, i) => {
			const id = start + i,
				url = "https://library.test/comics/story-" + id;
			const ch = id === 1 ? "15.5" : String(id);
			return `<div><a href="${url}"><img loading="lazy" src="${saved ? "file_files/" : "https://library.test/art/"}${id}.webp"><span>7/19</span><span>Reading</span></a><div><a href="${url}"><h3>Seasons ${id}</h3></a><div>${i < 12 ? `<a href="${url}/chapter/${ch}#resume"><div>Ch. ${ch}</div><div>Continue</div></a>` : ""}<a href="${url}/chapter/19"><div>Ch. 19</div><div>${i < 12 ? "Latest" : "Up to Date"}</div></a></div></div></div>`;
		}).join("") +
		"</main><nav><a href='https://library.test/comics/home'>Home</a></nav>"
	);
}
let ctx = await launch();
try {
	const worker =
		ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
	const base = new URL("index.html", worker.url()).href;
	let ui = await ctx.newPage();
	await ui.goto(base + "#import");
	const globalCards = await ui.evaluate(async () => {
		const { readCards } = await import("./cards.js");
		const html = document.createElement("template");
		html.innerHTML = `
        <article><a href="https://www.mgeko.cc/reader/en/sun-chapter-1-eng-li/"><img src="https://img.example/sun.jpg">Sun · Ch. 1</a><a href="https://www.mgeko.cc/manga/sun/">Sun</a>
        <a href="https://www.mgeko.cc/reader/en/sun-chapter-17-eng-li/">Ch. 17</a>
        <a href="https://www.mgeko.cc/reader/en/sun-chapter-18-5-eng-li/">Ch. 18-5</a><a href="https://www.mgeko.cc/reader/en/sun-chapter-132-eng-li/">Ch. 132</a>
<a href="https://www.mgeko.cc/reader/en/sun-chapter-133-eng-li/"><span>Ch. 133</span><span>132 unread</span></a>
<a href="https://www.mgeko.cc/reader/en/sun-chapter-999-eng-li/">Ch. 999 unread</a></article>
        <li><a href="https://www.webtoons.com/en/action/moon/list?title_no=123&amp;token=private"><img alt="cover"><span>UP</span><strong class="subj">Moon</strong><em>Name Updated</em></a></li>
        <a href="https://www.webtoons.com/en/action/moon/viewer?title_no=123&amp;episode_no=2"><img>#2</a>
        <a href="https://www.royalroad.com/ads"><img alt="Banner ad"></a>
        <a href="https://www.royalroad.com/fiction/33/river"><img alt="River"></a>
        <article><a href="https://weebcentral.com/series/ABC/sky"><img alt="Sky cover">Chapter 16.1</a></article>
        <a href="https://flamecomics.xyz/series/4"><img alt="image"></a>
        <article><a href="https://flamecomics.xyz/series/4">Lake</a><a href="https://flamecomics.xyz/series/4/abc">Chapter 20</a></article>
        <a href="https://flamecomics.xyz/series/8"><img alt="image"></a>
        <article><a title="Wind" href="https://demonicscans.org/manga/Wind"><h1>Wind<div>123456</div></h1></a><a href="https://demonicscans.org/chaptered.php?manga=10&amp;chapter=42.5">Chapter 42.5</a></article>
        <a href="https://mangapill.com/manga/123/blue"><img alt="Blue Blue"></a>`;
		return readCards("", html.content).rows;
	});
	assert.deepEqual(
		globalCards.map((r) => r.title),
		["Sun", "Moon", "River", "Sky", "Lake", "Wind", "Blue"],
	);
	assert.equal(globalCards[0].cover, "https://img.example/sun.jpg");
	assert.equal(globalCards[0].latest, "133");
	assert.equal(
		globalCards[1].url,
		"https://www.webtoons.com/en/action/moon/list?title_no=123",
	);
	assert.equal(globalCards[3].latest, "16.1");
	assert.equal(globalCards[4].latest, "20");
	assert.equal(globalCards[5].latest, "42.5");
	assert(globalCards.every((r) => !r.lastRead && !r.position && !r.resume));
	const synthetic = await ui.evaluate(async () => {
		const { readCards } = await import("./cards.js");
		const html = document.createElement("template");
		html.innerHTML =
			Array.from(
				{ length: 12 },
				(_, i) =>
					`<article><a href="https://v1.ikiru.ws/komik/fixture-${i}"><img src="https://cdn.ikiru.app/featured/sample-${i}.jpg"><span>★ 6.0/10</span><h3>Fixture ${i}</h3></a><span>Chapter</span><b>${109 + i}</b><time>2 hari lalu</time></article>`,
			).join("") +
			'<article><a href="https://mangafire.to/manga/sample.ab12"><h3>Sample</h3></a><span class="rating">9/10</span><a href="https://mangafire.to/read/sample.ab12/en/chapter-23">Chapter 23</a></article>';
		return readCards("", html.content).rows;
	});
	const actualLayouts = await ui.evaluate(async () => {
		const { readCards } = await import("./cards.js");
		const { safeCandidate } = await import("./import.js");
		const html = document.createElement("template");
		html.innerHTML =
			Array.from(
				{ length: 9 },
				(_, i) =>
					'<a class="card" href="https://mangafire.to/title/' +
					i +
					'-test"><div class="card__meta"><span class="card__chapter">Ch.50 / 51</span><span>Reading</span></div><div class="card__title">Blue ' +
					i +
					"</div></a>",
			).join("") +
			'<a href="https://mangadex.org/titles/follows"><h3>Library</h3></a><a href="https://mangadex.org/updates"><h3>Updates</h3></a><a href="https://mangadex.org/title/10000000-0000-0000-0000-000000000001/green"><img alt="Green"></a>' +
			'<div><a href="https://v1.ikiru.ws/manga/gold"><img alt="Gold"></a><a href="https://v1.ikiru.ws/series/gold/chapter/35"><strong>Chapter 35</strong><span>5 jam lalu</span></a></div>';
		const rows = readCards("", html.content).rows;
		return rows.map((r) => [
			r.title,
			r.latest,
			r.lastRead,
			safeCandidate(r, rows),
		]);
	});
	const repaired = await ui.evaluate(async () => {
		const { mergeDraft, safeCandidate, sourceChoices } = await import(
			"./import.js"
		);
		const old = {
			via: "page",
			url: "https://mangadex.org/title/10000000-0000-0000-0000-000000000001",
			title: "Korean flag icon",
			cover: "https://example.org/kr.svg",
		};
		const before = safeCandidate(old, [old]);
		mergeDraft(old, { url: old.url, via: "page", title: "Blue" });
		const list = sourceChoices(
			[
				{ title: "The Zebra" },
				{ title: "Solo Max-Level Newbie" },
				{ title: "Apple" },
			],
			"I'm the Max-Level Newbie",
		);
		return [
			before,
			old.title,
			!!old.cover,
			list.map((b) => b.book.title),
			list[1].score >= 0.5,
		];
	});
	assert.deepEqual(repaired, [
		false,
		"Blue",
		false,
		["Apple", "Solo Max-Level Newbie", "The Zebra"],
		true,
	]);
	const dexCards = await ui.evaluate(async () => {
		const { readCards } = await import("./cards.js");
		const html = document.createElement("template");
		const id = "10000000-0000-0000-0000-000000000001";
		const url = "https://mangadex.org/title/" + id;
		html.innerHTML = `<article><a href="${url}"><img alt="Japanese flag icon" src="https://example.org/jp.svg"><span>Sea Glass</span></a>
			<a href="${url}/sea-glass"><img data-src="https://uploads.mangadex.org/covers/${id}/sample.jpg"></a><span>Chapter 92</span></article>
			<article><a href="https://mangadex.org/title/20000000-0000-0000-0000-000000000001"><img alt="Korean flag icon" src="https://example.org/kr.svg"></a></article>
			<article><a href="https://asurascans.com/comics/sky"><h3>Sky</h3></a><a href="https://asurascans.com/comics/sky/chapter/50">Ch. 50 Up to Date</a></article>`;
		return readCards("", html.content).rows;
	});
	assert.equal(dexCards.length, 2);
	assert.equal(dexCards[0].title, "Sea Glass");
	assert.match(dexCards[0].cover, /sample.jpg$/);
	assert.equal(dexCards[0].latest, undefined);
	assert.equal(dexCards[1].latest, "50");
	assert.equal(actualLayouts.length, 11);
	assert(actualLayouts.every((x) => x[3] && !x[2]));
	assert.deepEqual(actualLayouts[0].slice(0, 2), ["Blue 0", "51"]);
	assert.equal(actualLayouts.at(-1)[1], "35");
	assert.equal(synthetic.length, 13);
	for (const [i, r] of synthetic.entries()) {
		assert.equal(r.ratio, undefined);
		assert.equal(r.lastRead, undefined);
		assert.equal(r.latest, i === 12 ? "23" : String(109 + i));
		if (i < 12)
			assert.equal(r.cover, `https://cdn.ikiru.app/featured/sample-${i}.jpg`);
	}
	assert.equal(
		synthetic[12].latestUrl,
		"https://mangafire.to/read/sample.ab12/en/chapter-23",
	);
	console.log(
		"Synthetic Ikiru and MangaFire cards keep chapter hints separate from ratings PASS",
	);
	const button = (name: string) =>
		ui.getByRole("button", { name, exact: true });
	const send = (op: string, params = {}) =>
		ui.evaluate(
			async ([op, params]: any) => {
				const x = (globalThis as any).chrome.runtime;
				const s = (await x.sendMessage({ op: "view" })).data;
				const r = await x.sendMessage({
					op,
					mode: s.mode,
					version: s.version,
					...params,
				});
				if (r.error) throw Error(r.error);
				return r.data;
			},
			[op, params],
		);
	const view = () => send("view");
	// Simulate an old local library with a pending pairing and a stale demo key.
	await ui.evaluate(async () => {
		const state = {
			mode: "old",
			client: crypto.randomUUID(),
			lang: "id",
			track: "smart",
			profiles: { old: { books: [], queue: [], inbox: [] } },
			key: "obsolete",
			pending: { profile: "old" },
			local: {
				books: [],
				inbox: [
					{ via: "paste", url: "https://library.test/old", title: "Legacy" },
				],
				queue: [],
			},
		};
		await (globalThis as any).chrome.storage.local.set({ state });
	});
	const upgraded = await view();
	assert.equal(upgraded.mode, "local");
	assert(!upgraded.connected && !upgraded.proposal && upgraded.inbox[0].review);
	await send("clear");
	await send("stage", {
		rows: [
			{
				via: "test",
				url: "https://library.test/edition",
				title: "Book",
				edition: "One",
			},
			{
				via: "test",
				url: "https://library.test/edition",
				title: "Book",
				edition: "Two",
				lastRead: "100",
			},
		],
	});
	const clash = (await view()).inbox[0];
	assert(clash.review && !clash.lastRead);
	await assert.rejects(
		send("apply", { choices: [{ i: 0, key: clash.url }] }),
		/conflict/,
	);
	await send("clear");
	console.log("Legacy isolation and conflicting editions PASS");
	const source = await ctx.newPage();
	let requests = 0;
	await ctx.route(/^https:/, (r) => {
		if (r.request().isNavigationRequest())
			return r.fulfill({ contentType: "text/html", body: page(1, 20) });
		requests++;
		return r.abort();
	});
	await source.goto("https://library.test/bookmarks");
	await source.bringToFront();
	const tab = await worker.evaluate(
		async () =>
			(
				await (globalThis as any).chrome.tabs.query({
					active: true,
					currentWindow: true,
				})
			)[0].id,
	);
	await assert.rejects(
		send("direct", { tab, expected: "https://library.test/other" }),
		/conflict/,
	);
	await source.waitForTimeout(300);
	const baseline = requests;
	const scan = () => send("direct", { tab, expected: source.url() });
	await scan();
	const first = await view();
	assert.equal(first.inbox.length, 20);
	for (const [i, r] of first.inbox.entries()) {
		assert.equal(r.title, "Seasons " + (i + 1));
		assert.equal(r.url, "https://library.test/comics/story-" + (i + 1));
		assert.equal(r.ratio, "7/19");
		assert.equal(r.cover, "https://library.test/art/" + (i + 1) + ".webp");
		assert.equal(r.lastRead, undefined);
		assert.equal(r.status, i < 12 ? "Reading" : "Up to Date");
		assert.equal(r.latest, i < 12 ? "19" : undefined);
		assert.equal(
			r.resume,
			i < 12
				? r.url + "/chapter/" + (i === 0 ? "15.5" : i + 1) + "#resume"
				: undefined,
		);
	}
	assert.equal(requests, baseline);
	await scan();
	assert.equal((await view()).duplicates, 20);
	await send("drop", { id: first.batches[0].id });
	assert.equal((await view()).inbox.length, 20);
	await assert.rejects(send("clear", { version: first.version }), /conflict/);
	await send("clear");
	await source.setContent(page(1, 20));
	await scan();
	await source.setContent(page(21, 13));
	await scan();
	await source.setContent(page(1, 20));
	await scan();
	assert.equal((await view()).inbox.length, 33);
	await send("clear");
	await source.setContent(
		'<ul><li><a href="/series/leaf"><img alt="Leaf" src="/leaf.jpg"></a></li><li><a href="/series/snow">Snow</a></li></ul>',
	);
	await scan();
	assert.equal((await view()).inbox.length, 2);
	await send("clear");
	await source.setContent(`<article><a href="/catalog/frost"><img data-lazy-src="https://media.example.org/art/frost.jpg?w=300&token=no#resume" alt="Frost"></a></article>
<li><a href="/manga/rain"><img data-srcset="/images/rain.avif 1x, /images/rain-2.avif 2x" alt="Rain"></a></li>`);
	await scan();
	const generic = (await view()).inbox;
	assert.equal(generic.length, 2);
	assert.equal(
		generic.find((x) => x.title === "Frost").cover,
		"https://media.example.org/art/frost.jpg?w=300",
	);
	assert.equal(
		generic.find((x) => x.title === "Rain").cover,
		"https://library.test/images/rain.avif",
	);
	await send("clear");
	console.log(
		"Active page, chapter association, counts, stale page and batch, list, no added requests PASS",
	);
	await ui.bringToFront();
	await ui.reload();
	const sample = page(1, 20, true);
	await ui
		.locator("input[type=file]")
		.first()
		.setInputFiles({
			name: "collection.html",
			mimeType: "text/html",
			buffer: Buffer.from(sample),
		});
	await ui.locator("article").first().waitFor();
	assert.equal((await view()).inbox.filter((x: any) => x.file).length, 20);
	const img = await sharp({
		create: { width: 60, height: 90, channels: 3, background: "#556677" },
	})
		.webp()
		.toBuffer();
	await ui.getByText("Kelola batch").click();
	await ui
		.getByLabel(/Cocokkan file/)
		.setInputFiles([{ name: "1.webp", mimeType: "image/webp", buffer: img }]);
	await ui.locator("article img").first().waitFor();
	await ui.locator("textarea").evaluate(
		(el, html) => {
			const dt = new DataTransfer();
			dt.setData("text/html", html);
			el.dispatchEvent(
				new ClipboardEvent("paste", { clipboardData: dt, bubbles: true }),
			);
		},
		page(1, 20),
	);
	await ui.getByText(/20 kandidat · 2 batch/).waitFor();
	assert.equal((await view()).inbox.filter((x: any) => x.resume).length, 12);
	await ui.getByText("Kelola batch").click();
	await button("Hapus batch 2").click();
	await ui.getByText(/20 kandidat · 1 batch/).waitFor();
	const card = ui.locator("article").first();
	await card.locator("summary").click();
	await card.getByLabel("Posisi").fill("0");
	await card.getByText("Simpan koreksi").click();
	await ui.getByText(/Posisi 0/).waitFor();
	await ctx.close();
	ctx = await launch();
	ui = await ctx.newPage();
	await ui.goto(base + "#import");
	const staged = await view();
	assert.equal(staged.inbox.length, 20);
	assert.equal(staged.books.length, 0);
	assert(staged.inbox[0].artwork);
	if (process.env.QRUB_SCREEN_DIR) {
		for (const width of [380, 1366]) {
			await ui.setViewportSize({ width, height: width === 380 ? 600 : 900 });
			await ui.emulateMedia({ colorScheme: width === 380 ? "dark" : "light" });
			await ui.screenshot({
				path: join(process.env.QRUB_SCREEN_DIR, "review-" + width + ".png"),
			});
			assert(
				await ui.evaluate(
					() => document.documentElement.scrollWidth <= innerWidth,
				),
			);
		}
	}
	await button("Konfirmasi impor").click();
	await ui.getByText(/Diimpor 20/).waitFor();
	const saved = await view();
	assert.equal(saved.books.length, 20);
	assert.equal(saved.books[0].ratio, "7/19");
	assert.equal(saved.books.find((b: any) => b.next === "15.5").position, "0");
	assert(saved.books.every((b: any) => !b.opened && !b.completed));
	await send("stage", { rows: staged.inbox });
	await ui.reload();
	await ui.locator("article").first().waitFor();
	assert.equal(await ui.locator("article select").first().inputValue(), "skip");
	await send("undo");
	assert.equal((await view()).books.length, 0);
	await send("clear");
	await send("quick", {
		row: {
			via: "tab",
			title: "The Silver Moon",
			url: "https://example.org/manga/moon",
		},
	});
	await send("quick", {
		row: { via: "tab", title: "Apple", url: "https://example.org/manga/apple" },
	});
	await send("stage", {
		rows: [
			{
				via: "page",
				title: "Silver-Moon",
				url: "https://mangafire.to/title/moon",
			},
		],
	});
	await ui.reload();
	const action = ui.getByLabel("Silver-Moon", { exact: true });
	assert.equal(await action.inputValue(), "skip");
	await action.selectOption("link");
	const picker = ui.locator(".sourcePicker select");
	assert.match(await picker.locator("optgroup").innerText(), /Silver Moon/);
	const search = ui.locator(".sourcePicker input");
	await search.fill("the silver");
	assert.equal(await picker.locator("option").count(), 2);
	await search.fill("silver");
	await picker.selectOption({ index: 1 });
	await button("Konfirmasi impor").click();
	await ui.getByText(/Diimpor 1/).waitFor();
	const linked = (await view()).books;
	assert.equal(linked.length, 2);
	assert.equal(
		linked.find((b) => b.title === "The Silver Moon").links.length,
		2,
	);
	console.log(
		"Saved HTML, paste, local cover, correction, restart, confirmation, repeat, undo PASS",
	);
} finally {
	await ctx.close();
}
