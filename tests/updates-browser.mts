import { chromium } from "@playwright/test";
import { mkdtempSync, cpSync, readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { preview } from "./entity-preview.mts";
const app = await preview();
const dir = mkdtempSync("/tmp/qrub-updates-"),
	ext = dir + "/extension";
cpSync("build/companion", ext, { recursive: true });
const manifest = JSON.parse(readFileSync(ext + "/manifest.json", "utf8"));
manifest.host_permissions = [
	"http://localhost/*",
	"https://reader.example/*",
	"https://www.mgeko.cc/*",
];
manifest.permissions.push("notifications");
manifest.optional_permissions = ["tabs"];
writeFileSync(ext + "/manifest.json", JSON.stringify(manifest));
writeFileSync(
	ext + "/beta.js",
	readFileSync(ext + "/beta.js", "utf8").replace(
		/http:\/\/localhost:43(?:96)|http:\/\/localhost:4287/,
		app.url,
	),
);
const ctx = await chromium.launchPersistentContext(dir + "/profile", {
	headless: true,
	executablePath: process.env.QRUB_TEST_CHROME,
	args: [
		"--load-extension=" + ext,
		"--disable-extensions-except=" + ext,
		"--disable-background-networking",
		"--host-resolver-rules=MAP * ~NOTFOUND,EXCLUDE localhost",
	],
});
ctx.setDefaultTimeout(5500);
const errors: string[] = [];
ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(e.message)));
const ui = await ctx.newPage(),
	web = await ctx.newPage();
const click = (p: typeof ui, name: string) =>
	p.getByRole("button", { name, exact: true }).first().click();
try {
	const worker =
		ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
	const page = new URL("index.html", worker.url()).href;
	await worker.evaluate(() => {
		globalThis.chapter = 32;
		globalThis.alerts = 0;
		chrome.notifications.create = async () => {
			globalThis.alerts++;
			return "ok";
		};
		globalThis.fetch = async (url, opts) => {
			if (url === "https://www.mgeko.cc/manga/river/") {
				return new Response(
					'<a href="/reader/en/river-chapter-133-eng-li/"><div class="chapter-number">133-eng-li <span>14 hours</span></div></a>',
					{ headers: { "content-type": "text/html" } },
				);
			}
			if (
				!String(url).startsWith("https://reader.example/manga/moon-") ||
				opts?.credentials !== "omit" ||
				opts?.redirect !== "error"
			)
				throw Error("Unexpected request");
			return new Response(
				'<a href="' +
					url +
					"/chapter/" +
					globalThis.chapter +
					'">Chapter ' +
					globalThis.chapter +
					"</a>",
				{ headers: { "content-type": "text/html" } },
			);
		};
	});
	await ui.goto(page);
	await ui.evaluate(async () => {
		const r = await chrome.runtime.sendMessage({
			op: "quick",
			mode: "local",
			row: {
				title: "Test Moon",
				url: "https://reader.example/manga/moon-0",
				position: "5",
				via: "tab",
			},
		});
		if (r.error) throw Error(r.error);
	});
	await ui.reload();
	await click(ui, "Updates");
	await click(ui, "Enable notifications");
	await click(ui, "Follow");
	await ui.getByText("Chapter 32", { exact: true }).waitFor();
	assert.equal(await worker.evaluate(() => globalThis.alerts), 0);
	for (const chapter of [33, 33, 34]) {
		if (chapter === 34) {
			await ui.reload();
			await click(ui, "Mute");
			await ui.getByText("Unmute", { exact: true }).waitFor();
		}
		await worker.evaluate(async (n) => {
			globalThis.chapter = n;
			const { state } = await chrome.storage.local.get("state");
			state.local.watches[0].due = 0;
			await chrome.storage.local.set({ state });
			await chrome.alarms.create("qrub-releases", { when: Date.now() + 100 });
		}, chapter);
		for (let i = 0; i < 30; i++) {
			await ui.waitForTimeout(100);
			if (
				await worker.evaluate(
					async () =>
						(await chrome.storage.local.get("state")).state.local.watches[0]
							.due > 0,
				)
			)
				break;
		}
		assert.equal(
			await worker.evaluate(
				async () =>
					(await chrome.storage.local.get("state")).state.local.watches[0]
						.latest,
			),
			String(chapter),
		);
	}
	assert.equal(await worker.evaluate(() => globalThis.alerts), 1);
	await ui.reload();
	await ui.getByText("Chapter 34", { exact: true }).waitFor();
	await click(ui, "Unmute");
	await ui.getByText("Mute", { exact: true }).waitFor();
	await worker.evaluate(() => {
		globalThis.chapter = 33;
	});
	await click(ui, "Mark seen");
	await click(ui, "Stop and forget");
	assert.equal(
		await worker.evaluate(
			async () => !!(await chrome.alarms.get("qrub-releases")),
		),
		false,
	);
	await web.bringToFront();
	await web.goto(app.url);
	await click(web, "Open test account");
	await click(web, "Updates");
	await web.locator(".releaseLine").first().waitFor();
	await ui.goto(page + "#updates");
	await ui.reload();
	await click(ui, "Show web sources");
	await click(ui, "Check source");
	await ui.getByText("Chapter 33", { exact: true }).first().waitFor();
	await click(ui, "Send for review");
	await ui.getByText("Sent. Open Review on Home.").waitFor();
	await click(web, "Home");
	await click(web, "Review");
	await click(web, "Save selection (1)");
	await click(web, "View library");
	await click(web, "Updates");
	await web.getByText("Latest Ch. 33", { exact: true }).waitFor();
	await ui.reload();
	await click(ui, "Show web sources");
	await click(ui, "Follow in Standalone");
	await ui.getByText("Chapter 33", { exact: true }).first().waitFor();
	await click(web, "Mark seen");
	await web.reload();
	await click(web, "Updates");
	await web.getByRole("button", { name: "Seen", exact: true }).waitFor();
	for (const width of [390, 1280]) {
		await web.setViewportSize({ width, height: 840 });
		assert(
			await web.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth + 1,
			),
		);
		await web.screenshot({ path: dir + "/updates-" + width + ".png" });
	}
	await web.setViewportSize({ width: 1200, height: 850 });
	const manga = crypto.randomUUID();
	const file = crypto.randomUUID() + ".jpg.256.jpg";
	let thumbnails = 0;
	await web.route("**/dex-cover/**", (route) => {
		assert.equal(
			new URL(route.request().url()).pathname,
			"/dex-cover/" + manga + "/" + file,
		);
		thumbnails++;
		return route.fulfill({
			contentType: "image/png",
			body: readFileSync("public/icon128.png"),
		});
	});
	await web.route("**/mangadex", (route) => {
		assert.equal(route.request().headers()["x-manga-id"], manga);
		return route.fulfill({
			json: {
				title: "Sea Glass",
				latest: "91",
				highest: { language: "id", latest: "95.5" },
				checked: new Date().toISOString(),
				latestUrl: "https://mangadex.org/chapter/" + crypto.randomUUID(),
				cover: "https://uploads.mangadex.org/covers/" + manga + "/" + file,
			},
		});
	});
	await click(web, "Quick save");
	await web.getByLabel("Title", { exact: true }).fill("Sea Glass");
	await web
		.getByLabel("URL", { exact: true })
		.fill("https://mangadex.org/title/" + manga);
	await click(web, "Save");
	await click(web, "Updates");
	await ui.reload();
	await click(ui, "Show web sources");
	await ui
		.locator("select:visible")
		.first()
		.selectOption({ label: "Sea Glass · mangadex.org" });
	await click(ui, "Check source");
	await ui.getByText(/Check started/).waitFor();
	await web.getByText(/Cover found/).waitFor();
	await click(web, "Check MangaDex");
	await click(web, "Review update");
	await click(web, "Save selection (1)");
	await click(web, "View library");
	await click(web, "Updates");
	await web.getByText("Latest Ch. 91", { exact: true }).waitFor();
	await web.locator(".batchChecks > summary").click();
	await web.locator(".chooseSources summary").click();
	await web
		.locator(".batchChecks")
		.getByLabel(/Sea Glass/)
		.check();
	await click(web, "Check selected (1)");
	await click(web, "Start checks");
	await web.getByText("Review results (1)", { exact: true }).waitFor();
	await web
		.locator(".crossReport")
		.filter({ hasText: "ID Ch. 95.5" })
		.waitFor();
	await web.locator(".batchChecks > summary").click();
	assert.equal(thumbnails, 0);
	await click(web, "Library");
	await web.getByRole("button", { name: /Allow cover sources/ }).click();
	await click(web, "Allow uploads.mangadex.org");
	assert.equal(thumbnails, 0);
	await Promise.all([web.waitForEvent("load"), click(web, "Apply changes")]);
	await click(web, "Library");
	await web.waitForSelector('img[src^="/dex-cover/"]');
	await web.waitForFunction(
		() => document.querySelector('img[src^="/dex-cover/"]')?.naturalWidth,
	);
	assert(thumbnails > 0);
	await click(web, "Quick save");
	await web.getByLabel("Title", { exact: true }).fill("River");
	await web
		.getByLabel("URL", { exact: true })
		.fill("https://www.mgeko.cc/manga/river/");
	await click(web, "Save");
	await click(web, "River");
	await web.getByLabel("Current position").fill("7");
	await click(web, "Save 7");
	await web
		.getByText(/Saved · .*7 · River/)
		.first()
		.waitFor();
	await web.keyboard.press("Escape");
	await click(web, "Updates");
	await ui.reload();
	await click(ui, "Show web sources");
	const pick = ui.locator("select:visible").first();
	const option = pick.locator("option").filter({ hasText: "River · " });
	await pick.selectOption(await option.getAttribute("value"));
	// Respect the three-second interval shared by web checks.
	await ui.waitForFunction(
		async () =>
			(await chrome.storage.local.get("state")).state.lastLookup <=
			Date.now() - 3000,
	);
	await click(ui, "Check source");
	await ui.getByText("Chapter 133", { exact: true }).waitFor();
	await click(ui, "Send for review");
	await ui.getByText("Sent. Open Review on Home.").waitFor();
	await click(web, "Home");
	await click(web, "Review");
	await click(web, "Save selection (1)");
	await click(web, "View library");
	await click(web, "Updates");
	const river = web.locator(".releaseLine").filter({ hasText: "River" });
	await river.getByText("Latest Ch. 133", { exact: true }).waitFor();
	assert.match(await river.innerText(), /Reading 7/);
	assert.equal(await river.count(), 1);

	// Mix direct and two opt-in origins. Only the selected rows leave the page.
	await click(web, "Quick save");
	await web.getByLabel("Title", { exact: true }).fill("Unsupported example");
	await web
		.getByLabel("URL", { exact: true })
		.fill("https://reader.example/account");
	await click(web, "Save");
	await click(web, "Updates");
	const batch = web.locator(".batchChecks");
	await batch.locator(":scope > summary").click();
	await batch.locator(".chooseSources summary").click();
	assert.equal(await batch.getByLabel(/Unsupported example/).count(), 0);
	await batch.getByLabel("Preferred language").selectOption("id");
	assert.equal(await batch.getByLabel(/River/).count(), 0);
	await batch.getByLabel("Preferred language").selectOption("en");
	for (const title of [/River/, /Sea Glass/, /Glass Moon 0/])
		await batch.getByLabel(title).check();
	await click(web, "Check selected (3)");
	await click(web, "Start checks");
	await batch.getByText("Review results (1)").waitFor();
	await ui.addInitScript(() => {
		if (sessionStorage.getItem("deny") === "yes") {
			chrome.permissions.contains = async () => false;
			chrome.permissions.request = async () => false;
		}
	});
	await ui.evaluate(() => sessionStorage.setItem("deny", "yes"));
	await ui.reload();
	await ui.evaluate(() => {
		chrome.permissions.request = async () => false;
	});
	await click(ui, "Check selected sites");
	await ui.locator("#message").filter({ hasText: /./ }).waitFor();
	assert.equal(await batch.locator(":scope > .batchList p").count(), 1);
	await ui.evaluate(() => sessionStorage.removeItem("deny"));
	await ui.reload();
	await ui.getByRole("button", { name: "Check selected sites" }).waitFor();
	await ui.evaluate(() => {
		chrome.permissions.contains = async () => false;
	});
	await click(ui, "Check selected sites");
	await ui.locator("#message").filter({ hasText: /./ }).waitFor();
	assert.equal(await batch.locator(":scope > .batchList p").count(), 1);
	await ui.reload();
	await click(ui, "Check selected sites");
	await ui.getByText(/You can close this popup/).waitFor();
	await ui.reload();
	await batch.getByText("Review results (2)").waitFor();
	await click(web, "Home");
	await click(web, "Updates");
	await batch.getByText("Review results (3)").waitFor();
	await click(web, "Check selected (3)");
	await click(web, "Start checks");
	await batch.getByText("Review results (3)").waitFor();
	assert.equal(await batch.locator(".companionQueue").count(), 0);
	await click(web, "Review results (3)");
	await web.getByText("Discard preview", { exact: true }).waitFor();
	web.once("dialog", (d) => d.accept());
	await click(web, "Discard preview");
	await web
		.getByText("Discard preview", { exact: true })
		.waitFor({ state: "hidden" });
	await web.keyboard.press("Escape");
	await batch.getByLabel(/Sea Glass/).uncheck();
	await batch.getByLabel(/Glass Moon 0/).uncheck();
	await click(web, "Check selected (1)");
	await click(web, "Start checks");
	await batch.getByText("Review results (1)").waitFor();
	assert.equal(await batch.locator(":scope > .batchList p").count(), 1);
	assert.match(await river.innerText(), /Reading 7/);
	console.log(
		"Mixed direct and popup checks, language, cancellation, resume and cache passed",
	);
	// Read a saved reference after a reload. No reimport or implicit grant.
	const host = "webtoon-phinf.pstatic.net";
	const path =
		"/20260223_218/1771854540000abcd_PNG/00000000-0000-4000-8000-000000000000123456789012345678.png";
	let requests = 0;
	await web.route("**/webtoon-cover/**", (route) => {
		assert.equal(
			new URL(route.request().url()).pathname,
			"/webtoon-cover" + path,
		);
		requests++;
		return route.fulfill({
			contentType: "image/png",
			body: readFileSync("public/icon128.png"),
		});
	});
	await click(web, "Library");
	await click(web, "Glass Moon 0");
	await web.locator(".artState").click();
	await web.getByLabel("HTTPS URL").fill("https://" + host + path);
	await click(web, "Save URL");
	await web
		.getByText(/Saved · Cover/)
		.first()
		.waitFor();
	await web.keyboard.press("Escape");
	await web.reload();
	await web.getByRole("button", { name: /Allow cover sources/ }).click();
	assert.equal(requests, 0);
	await click(web, "Allow " + host);
	assert.equal(requests, 0);
	await Promise.all([web.waitForEvent("load"), click(web, "Apply changes")]);
	await click(web, "Library");
	await web
		.getByRole("button", { name: "Glass Moon 0", exact: true })
		.first()
		.scrollIntoViewIfNeeded();
	await web
		.locator('article .jacket[data-state="ready"] img[src^="/webtoon-cover/"]')
		.waitFor();
	await click(web, "Glass Moon 0");
	await web
		.locator(
			'dialog .summary .jacket[data-state="ready"] img[src^="/webtoon-cover/"]',
		)
		.waitFor();
	await web.waitForFunction(
		() => document.querySelector('img[src^="/webtoon-cover/"]')?.naturalWidth,
	);
	assert(requests > 0);
	await web.keyboard.press("Escape");
	await click(web, "Updates");
	await ui.reload();
	await click(ui, "Show web sources");
	await ui.getByText("Check multiple on this site", { exact: true }).click();
	const group = ui
		.locator("details")
		.filter({ hasText: "Check multiple on this site" });
	await group.getByRole("checkbox").first().check();
	await click(ui, "Check selected");
	await ui.getByRole("button", { name: "Review batch" }).waitFor();
	// Invalidate outstanding requests before a different account can accept them.
	await web.reload();
	await click(web, "Updates");
	await batch.locator(":scope > summary").click();
	await batch.locator(".chooseSources summary").click();
	await batch.getByLabel(/River/).check();
	await click(web, "Check selected (1)");
	await click(web, "Start checks");
	const pull = async (request) =>
		web.evaluate(
			(request) =>
				new Promise((resolve) => {
					const id = crypto.randomUUID(),
						ticket = document.documentElement.dataset.qrub;
					function handle(e) {
						if (e.detail.id === id) {
							document.removeEventListener("qrub-check-reply", handle);
							resolve(e.detail.result);
						}
					}
					document.addEventListener("qrub-check-reply", handle);
					document.dispatchEvent(
						new CustomEvent("qrub-check", { detail: { ticket, id, request } }),
					);
					setTimeout(() => {
						document.removeEventListener("qrub-check-reply", handle);
						resolve(null);
					}, 800);
				}),
			request,
		);
	const peek = await pull({ op: "peek" });
	assert.deepEqual(peek.sites, [{ origin: "https://www.mgeko.cc", count: 1 }]);
	const req = { job: peek.job, origin: peek.sites[0].origin, language: "en" };
	const next = await pull({ ...req, op: "next" });
	assert.equal(next.url, "https://www.mgeko.cc/manga/river/");
	const result = { ...req, ...next, op: "result", data: { latest: "888" } };
	await click(web, "Cancel checks");
	await click(web, "Resume checks (1)");
	assert.equal(await pull(result), null);
	req.job = (await pull({ op: "peek" })).job;
	const second = await pull({ ...req, op: "next" });
	await web.route("**/session", async (r) => {
		const response = await r.fetch();
		await r.fulfill({
			response,
			json: { ...(await response.json()), subject: "f".repeat(64) },
		});
	});
	assert.equal(await pull({ ...result, ...req, ...second }), null);
	await web.getByText(/Session locked/).waitFor();
	assert.deepEqual(errors, []);
	console.log(
		"Follow, scheduled checks, notification deduplication, stop, live web source review, seen state and layout passed",
		dir,
	);
} catch (e) {
	console.error(
		errors,
		(await ui.locator("body").innerText()).slice(-530),
		(await web.locator("body").innerText()).slice(-500),
	);
	throw e;
} finally {
	await ctx.close();
	app.close();
}
