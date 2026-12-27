import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { once } from "node:events";
import { mkdtempSync, readFileSync, writeFileSync, cpSync } from "node:fs";
import sharp from "sharp";
import { preview } from "../beta/preview.mjs";

const tmp = mkdtempSync("/tmp/qrub-beta-");
const ext = tmp + "/extension";
cpSync("build/companion", ext, { recursive: true });
const manifest = JSON.parse(readFileSync(ext + "/manifest.json", "utf8"));
const release = process.env.QRUB_BETA_ORIGIN;
if (release) {
	assert.match(release, /^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/);
	assert.ok(
		readFileSync(ext + "/beta.js", "utf8").includes(JSON.stringify(release)),
	);
}
manifest.host_permissions = [release ? release + "/*" : "http://localhost/*"];
writeFileSync(ext + "/manifest.json", JSON.stringify(manifest));
const app = preview().listen(0, "127.0.0.1");
await once(app, "listening");
const origin = release ?? "http://localhost:" + app.address().port;
if (!release)
	writeFileSync(
		ext + "/beta.js",
		readFileSync(ext + "/beta.js", "utf8").replace(
			"http://localhost:4287",
			origin,
		),
	);
const ctx = await chromium.launchPersistentContext(tmp + "/browser", {
	headless: true,
	colorScheme: "dark",
	executablePath: process.env.QRUB_TEST_CHROME,
	args: [
		"--load-extension=" + ext,
		"--disable-extensions-except=" + ext,
		"--disable-background-networking",
		"--host-resolver-rules=MAP * ~NOTFOUND,EXCLUDE localhost",
	],
});
ctx.setDefaultTimeout(4500);
const events: string[] = [];
let account = "a";
// Exercise the release bundles without contacting a real Access account.
if (release) {
	const { fixture } = await import("./worker-fixture.mjs");
	const serve = await fixture(origin);
	await ctx.route(origin + "/**", async (route) => {
		const response = await serve(route.request().url(), account);
		await route.fulfill({
			status: response.status,
			headers: Object.fromEntries(response.headers),
			body: Buffer.from(await response.arrayBuffer()),
		});
	});
} else
	await ctx.route("**/session", (route) =>
		account
			? route.fulfill({
					json: { subject: account.repeat(64), expires: Date.now() + 600000 },
				})
			: route.fulfill({ status: 403 }),
	);
ctx.on("request", (r) => {
	if (
		r.url().startsWith("http") &&
		(!r.url().startsWith(origin + "/") ||
			r.method() !== "GET" ||
			!/^\/(session|demo|assets\/[\w.-]+)?$/.test(new URL(r.url()).pathname))
	)
		events.push(r.url());
});
ctx.on("page", (p) => p.on("pageerror", (e) => events.push(e.message)));
const shot = async (p, name) => {
	await p.waitForTimeout(280);
	await p.screenshot({ path: tmp + "/" + name + ".png" });
	assert.ok(
		await p.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth + 1,
		),
		name,
	);
};
console.log(tmp);
try {
	const worker =
		ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
	const ui = await ctx.newPage();
	const base = new URL("index.html", worker.url()).href;
	await ui.goto(base);
	await ui.locator("nav").waitFor();
	const artwork = (
		await sharp({
			create: { width: 160, height: 240, channels: 3, background: "#325278" },
		})
			.webp()
			.toBuffer()
	).toString("base64");
	await ui.evaluate(async (artwork) => {
		const send = async (op, args = {}) => {
			const r = await chrome.runtime.sendMessage({
				op,
				mode: "local",
				...args,
			});
			if (r.error) throw Error(r.error);
			return r.data;
		};
		for (let i = 0; i < 3; i++) {
			const rows = Array.from({ length: i === 2 ? 15 : 20 }, (_, j) => {
				const n = i * 20 + j;
				const url = "https://asurascans.com/comics/example-" + n;
				return {
					url,
					title: "Blue Mountain " + n,
					via: "page",
					ratio: "3.5/11",
					resume: url + "/chapter/4#resume",
					next: "4",
					latest: "11",
					latestUrl: url + "/chapter/11",
					...(n === 0 ? { artwork } : {}),
				};
			});
			const state = await send("view");
			await send("stage", { version: state.version, rows });
		}
	}, artwork);
	await ui.goto(base + "#import");
	await ui.reload();
	await ui.locator("article").first().waitFor();
	await shot(ui, "import");
	await ui.getByText("Confirm import", { exact: true }).click();
	await ui.getByText(/Imported 55/).waitFor();
	for (const w of [1240, 390]) {
		await ui.setViewportSize({ width: w, height: 820 });
		for (const name of ["Library", "Settings", "Import"]) {
			await ui.getByRole("button", { name, exact: true }).click();
			await shot(ui, name + w);
		}
	}
	const web = await ctx.newPage();
	const button = (name) =>
		web.getByRole("button", { name, exact: true }).first();
	await web.goto(origin);
	await button("Import Companion").waitFor();
	const target = await ui.evaluate(async () => {
		const [tab] = await chrome.tabs.query({
			active: true,
			currentWindow: true,
		});
		const { reviewTarget } = await import("./beta.js");
		return { tab, target: await reviewTarget(tab) };
	});
	const send = () =>
		ui.evaluate(async ({ tab, target }) => {
			const { sendSelection } = await import("./beta.js");
			const { data } = await chrome.runtime.sendMessage({ op: "view" });
			await sendSelection(tab, target, data.books);
		}, target);
	// Keep the synthetic web tab active while rendering the extension UI.
	await ui.goto(base + "#library");
	await ui.reload();
	await ui.getByRole("button", { name: "Select all" }).click();
	await shot(ui, "selection");
	await ui.getByRole("button", { name: "Send for review · 55" }).click();
	await ui.getByText(/Sent · Awaiting review/).waitFor();
	await button("Review").click();
	await button("Save selection (55)").waitFor();
	await web.getByRole("checkbox").check();
	await button("Save selection (55)").click();
	await button("View library").click();
	await shot(web, "library");
	await web.setViewportSize({ width: 390, height: 844 });
	await shot(web, "mobile");
	await web.setViewportSize({ width: 1440, height: 900 });
	await web.reload();
	await web.getByText("Blue Mountain 0", { exact: true }).first().waitFor();
	await assert.rejects(send);
	const settings = async (p) => {
		await p.locator("nav button").last().click();
		await p.locator(".categories button").nth(4).click();
	};
	await settings(web);
	const download = async (p) => {
		const event = p.waitForEvent("download");
		await p.getByText("Portable JSON", { exact: true }).click();
		const file = await event;
		assert.match(file.suggestedFilename(), /^qrub-portable-\d+.json$/);
		return JSON.parse(readFileSync(await file.path(), "utf8"));
	};
	const pkg = await download(web);
	const state = JSON.parse(pkg["library.json"]);
	assert.equal(state.books.length, 55);
	assert.equal(Object.keys(pkg.assets).length, 1);
	assert.equal(state.books[0].position, "3.5");
	await web.goto(origin + "/demo");
	await web.getByText("Glass Harbour", { exact: true }).first().waitFor();
	account = "b";
	await web.reload();
	await web.goto(origin);
	await button("Import Companion").waitFor();
	await settings(web);
	const input = web.locator(".settings input[type=file]");
	const upload = (o) =>
		input.setInputFiles({
			name: "saved.json",
			mimeType: "application/json",
			buffer: Buffer.from(JSON.stringify(o)),
		});
	await upload({ ...pkg, assets: {} });
	await web.locator(".feedback .error").waitFor();
	await upload(pkg);
	await button("Replace everything").click();
	await web.locator("dialog").waitFor({ state: "hidden" });
	const restored = await download(web);
	assert.deepEqual(JSON.parse(restored["library.json"]).books, state.books);
	assert.deepEqual(restored.assets, pkg.assets);
	await web.getByText("Clear this browser library").click();
	web.once("dialog", (d) => d.accept("CLEAR"));
	await button("Clear library").click();
	await button("Import Companion").waitFor();
	account = "a";
	await web.evaluate(() => window.dispatchEvent(new Event("focus")));
	await web.getByText(/Session locked/).waitFor();
	await web.reload();
	await web.getByText("Blue Mountain 0", { exact: true }).first().waitFor();
	account = "";
	if (release)
		await web.evaluate(() =>
			document.dispatchEvent(new Event("visibilitychange")),
		);
	else await web.reload();
	await web.getByText(/Session locked/).waitFor();
	assert.deepEqual(events, []);
	console.log(
		"PASS browser-only multi-page transfer, isolation, download, restore, session lock, no remote requests",
	);
} finally {
	console.log(events);
	await ctx.close();
	app.close();
}
