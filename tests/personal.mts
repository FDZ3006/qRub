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
assert.equal(config.version, "0.4.1");
config.host_permissions = config.optional_host_permissions;
delete config.optional_host_permissions;
writeFileSync(manifest, JSON.stringify(config));
try {
	await (await launch()).close();
} finally {
	writeFileSync(manifest, original);
}
let store = new Store(root, true),
	app = serve(store, 4286);
await once(app, "listening");
const ctx = await launch(),
	errors = [],
	external = [];
ctx.setDefaultTimeout(5000);
ctx.on("request", (r) => {
	if (/^https?:/.test(r.url()) && !r.url().startsWith("http://localhost:4286/"))
		external.push(new URL(r.url()).hostname);
});
ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(e.message)));
const url = "http://localhost:4286/";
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
			cover: "https://example.org/art/" + n + ".webp",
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
	const web = await ctx.newPage(),
		button = (name) => web.getByRole("button", { name, exact: true }).first();
	await web.setViewportSize({ width: 1920, height: 1080 });
	await web.goto(url);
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
	await ui.getByText("Tinjau di qRub Web · 55").waitFor();
	await ui.setViewportSize({ width: 390, height: 650 });
	await shot(ui, "paired");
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
	app = serve(store, 4286);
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
