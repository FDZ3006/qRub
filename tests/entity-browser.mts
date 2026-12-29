import { chromium, type Page } from "@playwright/test";
import assert from "node:assert/strict";
import { preview } from "./entity-preview.mts";
const app = await preview();
const browser = await chromium.launch();
const errors: string[] = [];
const button = (p: Page, name: string) =>
	p.getByRole("button", { name, exact: true }).first();
async function open() {
	const p = await browser.newPage();
	p.setDefaultTimeout(4500);
	p.on("pageerror", (e) => errors.push(e.message));
	p.on("response", (r) => {
		if (r.status() >= 400)
			console.log("HTTP", r.status(), r.url().split("?")[0]);
	});
	await p.goto(app.url);
	await button(p, "Open test account").click();
	await button(p, "Quick save").waitFor();
	return p;
}
async function privacy(p: Page) {
	await p.locator("nav button").last().click();
	await button(p, "Data & Privacy").click();
	await p.locator(".privacy").waitFor();
}
async function confirm(p: Page, title: string, phrase: string) {
	const field = p.locator(".privacy input");
	const submit = button(p, "Confirm · " + title);
	await field.fill("wrong");
	assert(await submit.isDisabled());
	await field.fill(phrase);
	await Promise.all([p.waitForEvent("load"), submit.click()]);
}
const books = () =>
	app.db.prepare("SELECT titles FROM roots WHERE owner=?").get(app.owner)
		?.titles;
let a: Page | undefined;
try {
	a = await open();
	const b = await open();
	const queuePosition = async (p: Page, position: string) => {
		await p.context().setOffline(true);
		await p.evaluate(() => window.dispatchEvent(new Event("focus")));
		await p.getByText(/Offline. You can queue/).waitFor();
		await p.waitForTimeout(120);
		assert.equal(await p.locator("dialog[open]").count(), 0);
		await button(p, "Glass Moon 3").click();
		await p.getByLabel("Current position").fill(position);
		await button(p, "Save " + position).click();
		await p
			.getByText(/A change is waiting/)
			.first()
			.waitFor();
		assert.equal(await p.locator("html[data-paused]").count(), 0);
	};
	const fav = (p: Page, n: number) =>
		p
			.locator("article:not(.strip)")
			.filter({ hasText: "Glass Moon " + n })
			.first()
			.getByRole("button", { name: "Favorite", exact: true });
	await fav(a, 0).press("Enter");
	await a.getByText(/Saved/).first().waitFor();
	await fav(b, 1).press("Enter");
	await b.getByText(/Saved/).first().waitFor();
	await fav(a, 1).press("Enter");
	await a.getByText(/A change is waiting/).waitFor();
	await a.reload();
	await button(a, "Download change").waitFor();
	a.on("dialog", (d) => d.accept());
	await button(a, "Discard change").click();
	await button(a, "Quick save").waitFor();
	await a.route("**/entities", async (r) => {
		if (r.request().method() !== "POST") return r.continue();
		await r.fetch();
		await r.abort();
	});
	await button(a, "Quick save").click();
	await a.getByLabel("Title", { exact: true }).fill("Only once");
	await button(a, "Save").click();
	await a
		.getByText(/A change is waiting/)
		.first()
		.waitFor();
	await a.unroute("**/entities");
	await a.reload();
	await a.getByText("Only once", { exact: true }).first().waitFor();
	assert.equal(books(), 5);
	await a.locator("nav button").last().click();
	await a.getByRole("radio", { name: "Dark" }).check();
	await button(a, "Save appearance to account").click();
	await a.waitForFunction(() =>
		Object.keys(localStorage).some((k) => k.startsWith("qrub-appearance:")),
	);
	await b.reload();
	await b.waitForFunction(() => localStorage.theme === "dark");
	await queuePosition(b, "73");
	const delivered = b.waitForResponse(
		(r) =>
			r.url().endsWith("/entities") &&
			r.request().method() === "POST" &&
			r.ok(),
	);
	await b.context().setOffline(false);
	await delivered;
	await b
		.getByText(/Queued change synced/)
		.first()
		.waitFor();
	await b.reload();
	await b.getByRole("dialog", { name: "Glass Moon 3" }).waitFor();
	assert.equal(await b.getByLabel("Current position").inputValue(), "73");
	await b.keyboard.press("Escape");
	await a.reload();
	await privacy(a);
	for (const width of [1280, 390]) {
		await a.setViewportSize({ width, height: 850 });
		assert(
			await a.evaluate(
				() => document.documentElement.scrollWidth <= innerWidth,
			),
		);
		await a.screenshot({
			path: "/tmp/qrub-privacy-" + width + ".png",
			fullPage: true,
		});
	}
	await a.setViewportSize({ width: 1280, height: 850 });
	const download = a.waitForEvent("download");
	await button(a, "Download portable backup").click();
	assert.match((await download).suggestedFilename(), /portable/);
	await a.reload();
	await button(a, "Quick save").waitFor();
	let rejected = 0;
	b.on("response", (r) => {
		if (r.url().endsWith("/entities") && r.status() === 409) rejected++;
	});
	await queuePosition(b, "74");
	await button(a, "Library").click();
	await button(a, "Glass Moon 3").click();
	await a.getByLabel("Current position").fill("75");
	await button(a, "Save 75").click();
	await a.getByText(/Saved/).first().waitFor();
	await a.keyboard.press("Escape");
	await b.context().setOffline(false);
	await button(b, "Keep my position").waitFor();
	await b.reload();
	await button(b, "Keep synced position").waitFor();
	assert.equal(rejected, 1);
	b.on("dialog", (d) => d.accept());
	await Promise.all([
		b.waitForEvent("load"),
		button(b, "Keep my position").click(),
	]);
	await button(b, "Quick save").waitFor();
	if (await b.locator("dialog[open]").count()) await b.keyboard.press("Escape");
	await a.reload();
	await button(a, "Glass Moon 3").click();
	assert.equal(await a.getByLabel("Current position").inputValue(), "74");
	await a.keyboard.press("Escape");
	await privacy(a);
	await queuePosition(b, "76");
	await button(a, "Clear library").click();
	await confirm(a, "Clear library", "CLEAR");
	await button(a, "Quick save").waitFor();
	assert.equal(books(), 0);
	assert.equal(await a.evaluate(() => localStorage.theme), "dark");
	await b.context().setOffline(false);
	await b.reload();
	await b.getByText(/stay offline/).waitFor();
	assert.equal(books(), 0);
	await privacy(a);
	await button(a, "Start fresh").click();
	await confirm(a, "Start fresh", "RESET");
	await button(a, "Quick save").waitFor();
	assert.equal(await a.evaluate(() => localStorage.theme), "system");
	await b.reload();
	await b.waitForFunction(() => localStorage.theme === "system");
	await privacy(a);
	await button(a, "Delete account").click();
	await button(a, "Verify with Google").click();
	await confirm(a, "Delete account", "DELETE");
	await button(a, "Open test account").waitFor();
	assert.equal(books(), undefined);
	assert.equal(app.db.prepare("SELECT count(*) n FROM sessions").get()?.n, 0);
	await b.reload();
	await button(b, "Open test account").waitFor();
	await button(a, "Open test account").click();
	await button(a, "Quick save").waitFor();
	assert.notEqual(
		app.db.prepare("SELECT owner FROM accounts").get()?.owner,
		app.owner,
	);
	await button(a, "Quick save").click();
	await a.getByLabel("Title", { exact: true }).fill("First title");
	await button(a, "Save").click();
	await a.getByText("First title", { exact: true }).first().waitFor();
	await button(a, "Quick save").click();
	await a.getByLabel("Title", { exact: true }).fill("New browser copy");
	await button(a, "Save").click();
	await a.getByText("New browser copy", { exact: true }).first().waitFor();
	await a.getByText("First title", { exact: true }).first().waitFor();
	assert.equal(await a.getByPlaceholder("Search titles").inputValue(), "");
	await a.locator("nav button").last().click();
	await a.locator(".categories button").nth(4).click();
	await button(a, "Turn on sync").click();
	await button(a, "Library").click();
	await a.getByText("New browser copy", { exact: true }).first().waitFor();
	await a.getByText("First title", { exact: true }).first().waitFor();
	assert.equal(await a.getByPlaceholder("Search titles").inputValue(), "");
	await a.locator("nav button").last().click();
	await a.locator(".categories button").nth(4).click();
	await button(a, "Use browser copy").waitFor();
	await button(a, "Data & Privacy").click();
	await button(a, "Delete account").click();
	await button(a, "Back up browser copy").waitFor();
	assert.equal(app.db.prepare("SELECT titles FROM roots").get()?.titles, 2);
	assert.deepEqual(errors, []);
	console.log(
		"Two devices, conflict, lost reply, backup, offline reset, preferences, reauthentication and registration passed.",
	);
} catch (e) {
	console.error(
		errors,
		await a
			?.locator("body")
			.innerText()
			.catch(() => ""),
	);
	throw e;
} finally {
	await browser.close();
	app.close();
}
