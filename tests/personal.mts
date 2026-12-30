import sharp from "sharp";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, cpSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import { Store } from "../server/state.ts";
import { serve } from "../server/http.ts";

const root = mkdtempSync("/tmp/qrub-personal-"),
	dir = mkdtempSync("/tmp/qrub-browser-");
const ext = dir + "/companion",
	manifest = ext + "/manifest.json";
cpSync(process.env.QRUB_TEST_PACKAGE || "build/companion", ext, {
	recursive: true,
});
for (const name of ["manifest.json", "import.js", "ui.js"]) {
	const path = ext + "/" + name;
	writeFileSync(path, readFileSync(path, "utf8").replaceAll("4286", "4296"));
}
const original = readFileSync(manifest);
const launch = () =>
	chromium.launchPersistentContext(dir + "/profile", {
		headless: true,
		executablePath: process.env.QRUB_TEST_CHROME,
		args: [
			"--disable-extensions-except=" + ext,
			"--load-extension=" + ext,
			"--no-first-run",
			"--disable-background-networking",
			"--host-resolver-rules=MAP * ~NOTFOUND,EXCLUDE localhost",
		],
	});
const config = JSON.parse(original.toString());
assert.equal(config.version, "0.9.5");
config.host_permissions = ["http://localhost/*", "https://asurascans.com/*"];
delete config.optional_host_permissions;
writeFileSync(manifest, JSON.stringify(config));
try {
	await (await launch()).close();
} finally {
	writeFileSync(manifest, original);
}
let store = new Store(root, true),
	app = serve(store, 4296);
await once(app, "listening");
const ctx = await launch(),
	errors = [],
	external = [];
ctx.setDefaultTimeout(5000);
ctx.on("request", (r) => {
	if (/^https?:/.test(r.url()) && !r.url().startsWith("http://localhost:4296/"))
		external.push(new URL(r.url()).hostname);
});
ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(e.message)));
const url = "http://localhost:4296/";
const shot = async (p, name) => {
	await p.waitForTimeout(380);
	if (process.env.Q)
		await p.screenshot({ path: process.env.Q + "/" + name + ".png" });
	assert.ok(
		await p.evaluate(
			() =>
				document.documentElement.scrollWidth <= innerWidth &&
				[...document.querySelectorAll("dialog")].every(
					(d) => d.scrollWidth <= d.clientWidth + 1,
				),
		),
	);
};
const stop = () => new Promise((resolve) => app.close(resolve));
try {
	const worker =
		ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
	const base = new URL("index.html", worker.url()).href;
	const ui = await ctx.newPage();
	await ui.goto(base + "#import");
	const send = async (op, values = {}) =>
		ui.evaluate(
			async ([op, values]) => {
				const runtime = globalThis.chrome.runtime;
				const state = (await runtime.sendMessage({ op: "view" })).data;
				const r = await runtime.sendMessage({
					op,
					mode: state.mode,
					version: state.version,
					...values,
				});
				if (r.error) throw Error(op + " " + r.error);
				return r.data;
			},
			[op, values],
		);
	const view = () => send("view");
	const rows = Array.from({ length: 55 }, (_, n) => {
		const url = "https://asurascans.com/comics/fixture-" + n;
		return {
			url,
			title: "Synthetic Atlas " + String(n + 1).padStart(2, "0"),
			via: "page",
			cover: "https://cdn.asurascans.com/asura-images/covers/" + n + ".webp",
			...(n < 31
				? {
						status: "Reading",
						ratio: "58/79",
						next: "59",
						latest: "79",
						resume: url + "/chapter/59#resume",
						latestUrl: url + "/chapter/79",
					}
				: { status: "Up to Date", ratio: "38.5/38.5" }),
		};
	});
	for (let j = 0; j < 55; j += 20)
		await send("stage", { rows: rows.slice(j, j + 20) });
	await send("apply", {
		choices: (await view()).inbox.map((r, i) => ({ i, key: r.url })),
	});
	const backup = await send("export");
	assert.equal(backup.books.length, 55);
	const fake = await sharp({
		create: { width: 400, height: 540, channels: 3, background: "#485774" },
	})
		.webp()
		.toBuffer();
	const loads = [];
	await ctx.route("**/api/jacket", async (route) => {
		const { id, ref } = route.request().postDataJSON();
		loads.push(id);
		if (ref.endsWith("/1.webp")) return route.fulfill({ status: 404 });
		return route.fulfill({ contentType: "image/webp", body: fake });
	});
	const web = await ctx.newPage(),
		button = (name) => web.getByRole("button", { name, exact: true }).first();
	await web.setViewportSize({ width: 1920, height: 1080 });
	await web.goto(url);
	await button("Import Companion").waitFor();
	await web.locator(".locale").click();
	await button("Impor Companion").waitFor();
	await shot(web, "empty");
	await button("Impor Companion").click();
	await web.locator("dialog input[type=file]").setInputFiles({
		name: "qrub-companion.json",
		mimeType: "application/json",
		buffer: Buffer.from(JSON.stringify(backup)),
	});
	await button("Simpan pilihan (55)").waitFor();
	await web.getByRole("checkbox").check();
	await web.getByText(/55 posisi/).waitFor();
	await shot(web, "preview");
	await web.setViewportSize({ width: 390, height: 844 });
	await shot(web, "mobile");
	await web.keyboard.press("Escape");
	await web.reload();
	await button("Tinjau").click();
	await button("Simpan pilihan (55)").click();
	assert.equal(await web.locator("dialog input[type=file]").count(), 0);
	await button("Lihat koleksi").click();
	await button(rows[0].title).waitFor();
	assert.equal(store.read().books.length, 55);
	assert.equal(store.read().books[0].position, null);
	await shot(web, "grid");
	await web.setViewportSize({ width: 2560, height: 1351 });
	await web.evaluate(() => {
		localStorage.theme = "dark";
		localStorage.lang = "en";
	});
	await web.reload();
	await button(rows[0].title).waitFor();
	await shot(web, "wide");
	assert.equal(loads.length, 0);
	await web.locator(".grid[data-focus=on]").waitFor();
	await button("Load covers").click();
	await web.locator('.grid .jacket[data-state="ready"]').first().waitFor();
	await web
		.locator('.grid .jacket[data-state="failed"] strong')
		.first()
		.waitFor();
	assert(loads.length > 0 && loads.length < 20);
	await shot(web, "covers");
	await button(rows[0].title).click();
	assert.equal(
		await web.locator("dialog a.resume").getAttribute("href"),
		rows[0].resume,
	);
	await shot(web, "detail");
	if (process.env.Q)
		await web
			.locator("dialog")
			.screenshot({ path: process.env.Q + "/drawer.png" });
	await web.keyboard.press("Escape");
	await web.getByLabel("Settings", { exact: true }).click();
	await web.locator(".categories button").nth(3).click();
	await button("Turn off covers").click();
	await web.reload();
	await button("Library").click();
	await button(rows[0].title).waitFor();
	await web.getByLabel("Settings", { exact: true }).click();
	await web.locator(".categories button").nth(3).click();
	await button("Load covers").waitFor();
	await button("Upload multiple covers").click();
	const image = await sharp({
		create: { width: 100, height: 150, channels: 3, background: "blue" },
	})
		.webp()
		.toBuffer();
	const files = web.locator("dialog input[type=file]");
	const upload = (name) => ({ name, mimeType: "image/webp", buffer: image });
	await files.setInputFiles([upload("10.webp"), upload("10.webp")]);
	const select = web.locator("dialog select").first();
	assert.equal(await select.inputValue(), "");
	await files.setInputFiles([upload("10.webp")]);
	await button("Apply and lock (1)").waitFor();
	assert.equal(
		await select.inputValue(),
		store.read().books.find((b) => b.title === rows[10].title).id,
	);
	await button("Apply and lock (1)").click();
	await web.getByText("Saved · 1").waitFor();
	await web.keyboard.press("Escape");
	await web.locator(".categories button").nth(6).click();
	await button("Create code").waitFor();
	await shot(web, "pairing");
	const manage = (action) =>
		web.evaluate(
			async (action) =>
				(
					await fetch("/api", {
						method: "POST",
						headers: { "X-qrub": "1" },
						body: JSON.stringify({ action }),
					})
				).json(),
			action,
		);
	const pair = async (merge = false) => {
		await send("pair", { code: (await manage("pair")).code });
		const m = await view();
		assert.equal(m.summary[0], 55);
		await send("accept", { profile: m.proposal, merge });
	};
	await pair(true);
	assert.equal((await view()).books.length, 55);
	assert.equal((await view()).reviewCount, 55);
	await ui.reload();
	await ui.getByText("Review in qRub Web · 55").waitFor();
	await ui.setViewportSize({ width: 390, height: 650 });
	await shot(ui, "paired");
	await button("Home").click();
	await web.reload();
	await button("Review").click();
	await button("Discard preview").waitFor();
	web.once("dialog", (d) => d.accept());
	await button("Discard preview").click();
	await web.locator("dialog input[type=file]").waitFor();
	await web.keyboard.press("Escape");
	const book = (await view()).books.find((b) => b.title === rows[0].title);
	assert.equal(book.ratio, "58/79");
	const edit = (op, rev, value) => send(op, { id: book.id, rev, value });
	const before = store.read();
	await ui.bringToFront();
	await ui.getByRole("button", { name: "Settings", exact: true }).click();
	await ui.getByRole("button", { name: "Enable smart resume" }).click();
	await ui.getByRole("button", { name: "Update resume" }).waitFor();
	await shot(ui, "settings");
	const reader = await ctx.newPage();
	await reader.route("https://asurascans.com/**", (route) =>
		route.fulfill({
			contentType: "text/html",
			body: '<main style="height:8000px">Synthetic reader</main>',
		}),
	);
	const chapter = rows[0].url + "-deadbeef/chapter/59.5";
	await reader.goto(chapter + "?secret=fake#resume");
	await reader.bringToFront();
	await reader.waitForTimeout(500);
	await reader.mouse.wheel(0, 3200);
	await reader.waitForTimeout(1100);
	const first = (await view()).points[0];
	assert.equal(first?.url, chapter);
	assert(first.percent > 30);
	await reader.goto("about:blank");
	await reader.goto(chapter);
	const prompt = reader.getByRole("button", { name: "Resume", exact: true });
	await prompt.waitFor();
	await shot(reader, "ask");
	await prompt.click();
	await reader.waitForFunction(() => scrollY > 2900);
	await web.bringToFront();
	await web.reload();
	await web.locator(".readingSpot a").waitFor();
	assert.equal(
		await web.locator(".readingSpot a").getAttribute("href"),
		chapter,
	);
	assert.deepEqual(before, store.read());
	await send("tracking", {
		track: "smart",
		origin: "https://asurascans.com",
		restore: "always",
	});
	await reader.bringToFront();
	await reader.goto("about:blank");
	await reader.goto(chapter);
	await reader.evaluate(() => window.scrollTo(0, 700));
	await reader.waitForTimeout(1300);
	assert.equal(await reader.evaluate(() => scrollY), 700);
	await reader.goto("about:blank");
	await reader.goto(chapter);
	await reader.waitForFunction(() => scrollY > 2900);
	await reader.goto(rows[0].url + "-other/chapter/1");
	await reader.mouse.wheel(0, 1400);
	await reader.waitForTimeout(850);
	assert.deepEqual((await view()).points, [first]);
	await send("tracking", {
		track: "smart",
		origin: "https://asurascans.com",
		restore: "never",
	});
	await reader.goto(chapter);
	await reader.waitForTimeout(1000);
	assert.equal(await reader.evaluate(() => scrollY), 0);
	assert.equal(await prompt.count(), 0);
	await reader.evaluate(() =>
		history.pushState({}, "", location.pathname.replace("59.5", "60")),
	);
	await reader.waitForTimeout(900);
	await reader.mouse.wheel(0, 1200);
	await reader.waitForTimeout(800);
	assert.equal((await view()).points[0].chapter, "60");
	await send("forget");
	assert.deepEqual((await view()).points, []);
	await send("tracking", { track: "manual", restore: "ask" });
	await reader.goto(chapter);
	await reader.waitForTimeout(700);
	assert.equal(await prompt.count(), 0);
	assert.deepEqual(before, store.read());
	await reader.close();
	await web.reload();
	await button("Library").click();
	await button(rows[0].title).waitFor();
	assert.equal(await web.locator(".readingSpot").count(), 0);
	assert(external.length > 0 && external.every((x) => x === "asurascans.com"));
	external.length = 0;
	console.log(
		"PASS inert covers, opt-in, failure, lazy loading, resume, site priority, disable, unchanged database",
	);
	await edit("position", book.rev, "15.5");
	await send("sync");
	assert.equal(
		store.read().books.find((b) => b.id === book.id).position,
		"15.5",
	);
	await stop();
	await edit("complete", book.rev + 1, "16");
	await send("sync");
	assert.equal((await view()).pending, 1);
	store = new Store(root);
	app = serve(store, 4296);
	await once(app, "listening");
	await send("sync");
	assert.equal((await view()).status, "denied");
	await pair();
	await send("sync");
	const updated = store.read().books.find((b) => b.id === book.id);
	assert.equal(updated.completed.label, "16");
	assert.equal((await view()).pending, 0);
	await web.evaluate(
		async (b) => {
			const r = await fetch("/api", {
				method: "POST",
				headers: { "X-qrub": "1" },
				body: JSON.stringify(b),
			});
			if (!r.ok) throw Error("web edit");
		},
		{
			generation: store.read().generation,
			action: "edit",
			id: updated.id,
			revision: updated.revision,
			patch: { position: "21", certainty: "confirmed" },
		},
	);
	await edit("position", updated.revision, "12");
	await send("sync");
	assert.equal((await view()).status, "conflict");
	await send("park", { id: (await view()).first });
	assert.equal(
		(await view()).books.find((b) => b.id === book.id).position,
		"21",
	);
	await send("quick", {
		row: { url: "https://example.org/new", title: "Sample", via: "quick" },
	});
	assert.equal((await view()).reviewCount, 1);
	assert.equal(store.read().books.length, 55);
	await manage("revoke");
	await send("sync");
	assert.equal((await view()).status, "denied");
	assert.deepEqual(errors, []);
	assert.deepEqual(external, []);
	console.log(
		"PASS MV3 transfer 55, web, restart, offline queue, conflict, revocation, no external requests",
	);
} finally {
	await ctx.close();
	if (app.listening) await stop();
}
