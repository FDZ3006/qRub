import { createHash } from "node:crypto";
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
const savedLink = "https://cdn.asurascans.com/asura-images/covers/demo.webp";
const otherLink = "https://art.example.org/images/comic-2.jpg";
let otherAllowed = false;
let coverAllowed = false;
const covers: string[] = [];
let account = "a";
// Exercise the release bundles without contacting a real Access account.
let serve;
if (release) {
	const { fixture } = await import("./worker-fixture.mjs");
	serve = await fixture(origin, process.env.QRUB_TEST_GOOGLE === "1");
	if (process.env.QRUB_TEST_GOOGLE === "1") {
		const req = {
			url: () => origin + "/qRub-Companion.zip",
			method: () => "GET",
			postDataBuffer: () => null,
			headers: () => ({}),
		};
		assert.equal((await serve(req, "")).status, 403);
		const archive = await serve(req, "a");
		assert.equal(archive.status, 200);
		assert.deepEqual(
			Buffer.from(await archive.arrayBuffer()),
			readFileSync("dist/site/qRub-Companion.zip"),
		);
	}
	await ctx.route(origin + "/**", async (route) => {
		const response = await serve(route.request(), account);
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
const probe = "https://unapproved.example.org/images/probe.png";
ctx.on("request", (r) => {
	if (r.url() === probe) return;
	if (
		((coverAllowed && r.url() === savedLink) ||
			(otherAllowed && r.url() === otherLink)) &&
		!r.headers().referer
	) {
		covers.push(r.url());
		return;
	}
	if (
		r.url().startsWith("http") &&
		!(release && r.url() === origin + "/library") &&
		(!r.url().startsWith(origin + "/") ||
			r.method() !== "GET" ||
			!/^\/(session|demo|qrub\.svg|mark\.svg|favicon\.ico|site\.webmanifest|icon\d+\.png|assets\/[\w.-]+)?$/.test(
				new URL(r.url()).pathname,
			))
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
					...(n === 2
						? { cover: "https://art.example.org/images/comic-2.jpg" }
						: {}),
					...(n === 3
						? { cover: "https://unapproved.example.org/images/comic-3.jpg" }
						: {}),
					...(n === 1
						? {
								cover:
									"https://cdn.asurascans.com/asura-images/covers/demo.webp",
							}
						: {}),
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
	for (const width of [390, 1280]) {
		await web.setViewportSize({ width, height: 820 });
		await button("Account").click();
		await web.locator("#accountPanel").getByText("Sign out").waitFor();
		await shot(web, "account" + width);
		await web.keyboard.press("Escape");
		await web.locator("#accountPanel").waitFor({ state: "hidden" });
	}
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
	if (release) {
		await web.waitForFunction(
			() => document.documentElement.dataset.companionInstalled === "0.9.4",
		);
		await web.locator("nav button").last().click();
		await web.locator(".categories button").nth(6).click();
		await web.getByText("Installed · 0.9.4", { exact: true }).waitFor();
		await web.getByText("Latest · 0.9.4", { exact: true }).waitFor();
		const checked = await web.evaluate(
			() => document.documentElement.dataset.companionChecked,
		);
		await button("Check for updates").click();
		await web.waitForFunction(
			(previous) =>
				document.documentElement.dataset.companionChecked !== previous,
			checked,
		);
		await web
			.getByText(/Up to date/)
			.first()
			.waitFor();
		await web.locator("nav button").first().click();
		await web.evaluate(() => {
			document.documentElement.dataset.companionLatest = "0.10.0";
		});
		await ui.reload();
		await ui.getByText(/Update available/).waitFor();
		await ui.getByRole("button", { name: "Dismiss", exact: true }).click();
		await ui.reload();
		await ui.getByText("Select all", { exact: true }).first().waitFor();
		assert.equal(await ui.getByText(/Update available/).count(), 0);
		await ui.getByRole("button", { name: "Select all" }).click();
	}
	await ui.getByRole("button", { name: "Send for review · 55" }).click();
	await ui.getByText(/Sent · Awaiting review/).waitFor();
	await button("Review").click();
	await button("Save selection (55)").waitFor();
	await web.getByRole("checkbox").check();
	await button("Save selection (55)").click();
	await button("View library").click();
	await shot(web, "library");
	await web.route(otherLink, (r) =>
		r.fulfill({
			contentType: "image/webp",
			body: Buffer.from(artwork, "base64"),
		}),
	);
	await web.route(savedLink, (r) =>
		r.fulfill({
			contentType: "image/webp",
			body: Buffer.from(artwork, "base64"),
		}),
	);
	const checkImage = async (src: string) => {
		const image = web.locator('img[src="' + src + '"]').first();
		await image.scrollIntoViewIfNeeded();
		await web.waitForFunction(
			(url) =>
				Array.from(document.images).some(
					(i) => i.src === url && i.naturalWidth > 0,
				),
			src,
			{ timeout: 4500 },
		);
	};
	assert.equal(covers.length, 0);
	await web.getByRole("button", { name: /^Allow cover sources · / }).click();
	coverAllowed = true;
	const apply = async () => {
		await Promise.all([
			web.waitForEvent("load"),
			button("Apply changes").click(),
		]);
		await web.getByRole("heading", { name: "Online covers" }).waitFor();
	};
	await button("Allow cdn.asurascans.com").click();
	await button("Allow art.example.org").click();
	await web.getByText(/^2 pending$/i).waitFor();
	await button("Turn off art.example.org").click();
	assert.equal(covers.length, 0);
	await apply();
	await button("Library").click();
	await checkImage(savedLink);
	assert.ok(covers.length);
	await web.locator("nav button").last().click();
	await web.locator(".categories button").nth(3).click();
	await button("Turn off cdn.asurascans.com").click();
	await apply();
	coverAllowed = false;
	await button("Library").click();
	assert.equal(await web.locator('img[src="' + savedLink + '"]').count(), 0);
	await web.getByRole("button", { name: /^Allow cover sources · / }).click();
	await web.setViewportSize({ width: 390, height: 844 });
	await shot(web, "cover-settings");
	otherAllowed = true;
	await button("Allow art.example.org").click();
	await apply();
	await web.locator("footer button").nth(1).click();
	await checkImage(otherLink);
	assert.ok(covers.includes(otherLink));
	await web.reload();
	await checkImage(otherLink);
	const blocked = web.waitForEvent("requestfailed", (r) => r.url() === probe);
	await web.evaluate((src) => {
		const img = new Image();
		img.src = src;
		document.body.appendChild(img);
	}, probe);
	assert.equal((await blocked).failure()?.errorText, "csp");
	await web.getByRole("button", { name: /^Allow cover sources · / }).click();
	await button("Turn off art.example.org").click();
	await apply();
	await web.locator("footer button").nth(1).click();
	otherAllowed = false;
	await web.getByText("Blue Mountain 0", { exact: true }).first().waitFor();
	assert.equal(await web.locator('img[src="' + otherLink + '"]').count(), 0);
	await web.setViewportSize({ width: 390, height: 844 });
	await shot(web, "mobile");
	await web.setViewportSize({ width: 1440, height: 900 });
	await web.reload();
	await web.getByText("Blue Mountain 0", { exact: true }).first().waitFor();
	await assert.rejects(send);
	await button("Updates").click();
	const query = web.getByPlaceholder("Title or site");
	await query.fill("Mountain 19");
	await button("Unseen").click();
	await web.reload();
	await query.waitFor();
	assert.equal(await query.inputValue(), "Mountain 19");
	assert.equal(await button("Unseen").getAttribute("aria-pressed"), "true");
	await button("Mark seen").click();
	await web.locator(".releaseLine").first().waitFor({ state: "hidden" });
	await button("All sources").click();
	await web.locator(".releaseLine").first().waitFor();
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
	const empty = await download(web);
	await upload(pkg);
	await web.getByRole("dialog").getByText("Cancel", { exact: true }).click();
	await web.locator("dialog").waitFor({ state: "hidden" });
	assert.deepEqual(await download(web), empty);

	// Exercise both accepted state versions inside the same v1 archive envelope.
	const legacy = structuredClone(pkg);
	legacy["library.json"] = JSON.stringify({ ...state, version: 1, mode: "on" });
	legacy["manifest.json"].checksum = createHash("sha256")
		.update(legacy["library.json"])
		.digest("hex");
	for (const archive of [legacy, pkg]) {
		await upload(archive);
		await button("Replace everything").click();
		await web.locator("dialog").waitFor({ state: "hidden" });
		const restored = await download(web);
		const recovered = JSON.parse(restored["library.json"]);
		assert.equal(recovered.version, 2);
		assert.equal(recovered.mode, "off");
		assert.notEqual(recovered.generation, state.generation);
		assert.equal(recovered.receipts, undefined);
		for (const key of ["books", "history", "unassigned"])
			assert.deepEqual(recovered[key], state[key]);
		assert.deepEqual(restored.assets, pkg.assets);
		await web.getByText("Clear this browser library").click();
		web.once("dialog", (d) => d.accept("CLEAR"));
		await button("Clear library").click();
		await button("Import Companion").waitFor();
		if (archive === legacy) await settings(web);
	}
	account = "a";
	await web.evaluate(() => window.dispatchEvent(new Event("focus")));
	await web.getByText(/Session locked/).waitFor();
	await web.reload();
	await button("Library").click();
	await web.getByText("Blue Mountain 0", { exact: true }).first().waitFor();
	if (release) {
		assert.equal(await web.getByText(/Private beta/).count(), 0);
		await settings(web);
		await shot(web, "sync-settings");
		web.once("dialog", (d) => d.accept());
		await button("Turn on sync").click();
		await button("Library").click();
		await web.getByText("Blue Mountain 0", { exact: true }).first().waitFor();
		await settings(web);
		await web
			.getByText(/Synced library/)
			.first()
			.waitFor();
		const synced = await download(web);
		assert.deepEqual(synced, pkg);
		await button("Use browser copy").click();
		await button("Library").click();
		await web.getByText("Blue Mountain 0", { exact: true }).first().waitFor();
		await settings(web);
		assert.deepEqual(await download(web), pkg);
		await button("Open synced library").click();
		await button("Library").click();
		await web.getByText("Blue Mountain 0", { exact: true }).first().waitFor();
		await button("Quick save").click();
		await web.getByLabel("Title", { exact: true }).fill("Online sample");
		await button("Save").click();
		// The 56th title sorts beyond the first page. Find it before checking readback.
		await web.getByRole("dialog").waitFor({ state: "hidden" });
		await web.getByPlaceholder("Search titles").fill("Online sample");
		await web.getByText("Online sample", { exact: true }).first().waitFor();
		await web.reload();
		await settings(web);
		assert.equal(
			JSON.parse((await download(web))["library.json"]).books.length,
			56,
		);
		// A fresh profile has neither the source IndexedDB nor the mode preference.
		const second = await ctx
			.browser()
			.newContext({ viewport: { width: 390, height: 844 } });
		try {
			await second.route("**/*", async (route) => {
				if (
					!route
						.request()
						.url()
						.startsWith(origin + "/")
				)
					return route.abort();
				const response = await serve(route.request(), "a");
				await route.fulfill({
					status: response.status,
					headers: Object.fromEntries(response.headers),
					body: Buffer.from(await response.arrayBuffer()),
				});
			});
			const phone = await second.newPage();
			phone.setDefaultTimeout(5000);
			await phone.goto(origin);
			await phone.locator("footer button").nth(1).click();
			await phone
				.getByText("Blue Mountain 0", { exact: true })
				.first()
				.waitFor();
			await phone.getByRole("button", { name: "Menu", exact: true }).click();
			await phone.getByRole("button", { name: "Storage & sync" }).click();
			await phone
				.getByText(/Synced library/)
				.first()
				.waitFor();
			await shot(phone, "phone-sync");
			assert.equal(
				JSON.parse((await download(phone))["library.json"]).books.length,
				56,
			);
		} finally {
			await second.close();
		}
		// Hold the synced read so a restored query cannot race the first keystroke.
		let releaseRead;
		const hold = new Promise<void>((done) => {
			releaseRead = done;
		});
		await web.route(
			"**/library",
			async (route) => {
				await hold;
				await route.fallback();
			},
			{ times: 1 },
		);
		await web.reload();
		const search = web.getByPlaceholder("Search titles");
		await search.waitFor();
		assert.equal(await search.isDisabled(), true);
		releaseRead();
		await search.fill("asurascans");
		await button("Select series").click();
		await button("Select all filtered (55)").click();
		await button("Review deletion (55)").click();
		assert.equal(await web.locator(".deleteList label").count(), 55);
		await button("Cancel").click();
		await button("Select series").click();
		await button("Select all filtered (55)").click();
		await button("Review deletion (55)").click();
		await button("Delete permanently (55)").click();
		await web
			.getByText(/No titles here/)
			.first()
			.waitFor();
		await web.reload();
		await web.getByPlaceholder("Search titles").fill("Online sample");
		await web.getByText("Online sample", { exact: true }).first().waitFor();
		await settings(web);
		const remaining = await download(web);
		assert.equal(JSON.parse(remaining["library.json"]).books.length, 1);
		assert.equal(Object.keys(remaining.assets).length, 0);
		console.log("PASS filtered deletion across pages and cloud readback");
		await web.reload();
		await button("Library").click();
		await web.getByText("Online sample", { exact: true }).first().click();
		await button("Delete permanently").click();
		await button("Delete permanently (1)").click();
		await web
			.getByRole("dialog", { name: "Online sample" })
			.waitFor({ state: "hidden" });
		await settings(web);
		assert.equal(
			JSON.parse((await download(web))["library.json"]).books.length,
			0,
		);
		console.log("PASS individual deletion from series details");
		await web.getByText("Remove synced library").click();
		web.once("dialog", (d) => d.accept("DELETE"));
		await button("Delete online copy").click();
		await button("Library").click();
		await web.getByText("Blue Mountain 0", { exact: true }).first().waitFor();
		await settings(web);
		assert.deepEqual(await download(web), pkg);
		await button("Turn on sync").waitFor();
		console.log(
			"PASS account migration, readback, edit, deletion and browser retention",
		);
	}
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
