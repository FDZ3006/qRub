// Run against the localhost build. Only the synthetic preview is reachable.
import assert from "node:assert/strict";
import { once } from "node:events";
import { chromium } from "@playwright/test";
import { preview } from "../beta/preview.mjs";
const server = preview().listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://localhost:" + server.address().port;
const browser = await chromium.launch();
const page = await browser.newPage();
page.setDefaultTimeout(15500);
const click = (name: string) =>
	page.getByRole("button", { name, exact: true }).first().click();
const calls: string[] = [];
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(e.message));
try {
	await page.route("**/*", async (r) => {
		const url = new URL(r.request().url());
		if (url.origin !== origin) {
			errors.push(url.origin);
			return r.abort();
		}
		if (url.pathname !== "/mangadex") return r.continue();
		const id = r.request().headers()["x-manga-id"];
		const language = r.request().headers()["x-manga-language"];
		if (language === "id") {
			calls.push(id);
			await new Promise((resolve) => setTimeout(resolve, 500));
			return r.fulfill({ json: { latest: "31" } }).catch(() => {});
		}
		assert.equal(language, "en");
		calls.push(id);
		if (calls.length === 2) {
			await new Promise((resolve) => setTimeout(resolve, 1200));
			return r.fulfill({ status: 502, json: { issue: "unavailable" } });
		}
		return r.fulfill({
			json: {
				latest: "29.5",
				latestUrl: "https://mangadex.org/chapter/" + crypto.randomUUID(),
				highest: {
					language: "id",
					latest: "33.1",
					latestUrl: "https://mangadex.org/chapter/" + crypto.randomUUID(),
				},
				checked: new Date().toISOString(),
			},
		});
	});
	await page.goto(origin);
	for (const title of ["Amber", "Quartz"]) {
		await click("Quick save");
		await page.getByLabel("Title", { exact: true }).fill(title);
		await page
			.getByLabel("URL", { exact: true })
			.fill("https://mangadex.org/title/" + crypto.randomUUID());
		await click("Save");
	}
	await click("Updates");
	await page.locator(".batchChecks > summary").click();
	await page
		.locator(".releases input:not([type=checkbox])")
		.last()
		.fill("Quartz");
	await click("Check filtered (1)");
	await page.locator(".releases input:not([type=checkbox])").last().fill("");
	await click("Check all");
	assert.deepEqual(calls, []);
	await click("Start checks");
	await page
		.locator(".batchList")
		.getByText(/ID Ch. 33.1/)
		.waitFor();
	await click("Cancel checks");
	await page.getByText(/1 results · 0 failed/i).waitFor();
	assert.equal(calls.length, 1);
	await click("Review results (1)");
	await page.getByText("Save selection (1)").waitFor();
	await page.keyboard.press("Escape");
	await click("Resume checks (1)");
	await click("Home");
	await click("Updates");
	await click("Retry failed");
	await click("Start checks");
	await click("Review results (2)");
	await click("Open pending review");
	await page.getByText("Save selection (1)").waitFor();
	page.once("dialog", (dialog) => dialog.accept());
	await click("Discard preview");
	await page.getByText("Save selection (1)").waitFor({ state: "hidden" });
	await page.keyboard.press("Escape");
	await click("Review results (2)");
	await click("Save selection (2)");
	await click("View library");
	await page
		.locator("article .cardRelease")
		.filter({ hasText: /Latest Ch. 29.5.*EN.*33.1/ })
		.first()
		.waitFor();
	assert.equal(
		await page
			.locator("article .pos")
			.filter({ hasText: "Set progress" })
			.count(),
		2,
	);
	await click("Updates");
	assert.equal(calls.length, 3);
	assert.notEqual(calls[0], calls[1]);
	assert.equal(calls[1], calls[2]);
	await page.getByText("Latest Ch. 29.5", { exact: true }).first().waitFor();
	assert.equal(
		await page.getByText("Latest Ch. 29.5", { exact: true }).count(),
		2,
	);
	assert.equal(
		await page.getByText("Latest Ch. 33.1", { exact: true }).count(),
		0,
	);
	// Repeat within the cache lifetime, then lock the session during a cold lookup.
	await click("Check all");
	await click("Start checks");
	await page
		.locator(".batchChecks > summary")
		.filter({ hasText: /2 checked/i })
		.waitFor();
	assert.equal(calls.length, 3);
	await page.getByLabel("Preferred language").selectOption("id");
	await click("Check all");
	const pending = page.waitForRequest((r) => r.url().endsWith("/mangadex"));
	await click("Start checks");
	await pending;
	await page.evaluate(() => window.dispatchEvent(new Event("qrub-locked")));
	await page.getByText(/Resume checks \(2\)/i).waitFor();
	assert.equal(calls.length, 4);
	assert.equal(await page.locator(".batchList p").count(), 0);
	assert.deepEqual(errors, []);
	console.log(
		"Local filter, consent, cancel, cache, selective retry and two-title review passed",
	);
} catch (e) {
	console.error(
		(await page.locator("body").innerText()).slice(-680),
		calls.length,
		errors,
	);
	throw e;
} finally {
	await browser.close();
	server.close();
}
