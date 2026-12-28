// Production browser bundle, disposable profiles, loopback and in-memory D1 only.
import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { gzipSync, gunzipSync } from "node:zlib";
import { chromium } from "@playwright/test";
import { preview } from "../beta/preview.mjs";
import { library } from "../beta/library.mjs";
import { fixtureDB } from "./d1.mjs";
import { initial } from "../src/state.ts";
import { blank } from "../src/domain.ts";

const server = preview().listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://localhost:" + server.address().port;
const browser = await chromium.launch();
try {
	const db = fixtureDB();
	const owner = "a".repeat(64);
	const state = initial();
	state.books.push(blank("one", "First Moon"));
	function seed(padding = 0) {
		const body = gzipSync(
			JSON.stringify({
				state,
				files: {},
				meta: { padding: "月".repeat(padding) },
				revision: 1,
			}),
		).toString("base64");
		db.prepare(
			"INSERT OR REPLACE INTO libraries(owner, revision, payload) VALUES (?,?,?)",
		)
			.bind(owner, crypto.randomUUID(), body)
			.run();
	}
	const read = () =>
		JSON.parse(
			gunzipSync(
				Buffer.from(
					db
						.prepare("SELECT payload FROM libraries WHERE owner=?")
						.bind(owner)
						.first().payload,
					"base64",
				),
			).toString(),
		).state;
	seed();
	const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
	page.setDefaultTimeout(5000);
	let subject = owner,
		failure = 0,
		offline = false;
	const calls: string[] = [];
	const errors: string[] = [];
	page.on("pageerror", (e) => errors.push(e.message));
	await page.route("**/*", async (route) => {
		const req = route.request();
		if (!req.url().startsWith(origin + "/")) return route.abort();
		if (req.url() === origin + "/session") {
			calls.push("session");
			return offline
				? route.abort()
				: route.fulfill({
						json: { subject, sync: true, expires: Date.now() + 600000 },
					});
		}
		if (req.url() !== origin + "/library") return route.continue();
		calls.push(req.method());
		if (failure && req.method() === "PUT")
			return route.fulfill({ status: failure });
		const body = req.postDataBuffer() ?? undefined;
		const response = await library(
			new Request(req.url(), {
				method: req.method(),
				body,
				headers: {
					...req.headers(),
					"content-length": String(body?.length ?? 0),
				},
			}),
			db,
			subject,
			{},
		);
		await route.fulfill({
			status: response.status,
			headers: Object.fromEntries(response.headers),
			body: Buffer.from(await response.arrayBuffer()),
		});
	});
	const button = (name: string) =>
		page.getByRole("button", { name, exact: true });
	const title = page.getByLabel("Title", { exact: true });
	const focus = () =>
		page.evaluate(() => window.dispatchEvent(new Event("focus")));
	const ready = async () =>
		page.getByText("First Moon", { exact: true }).first().waitFor();
	await page.goto(origin);
	await ready();
	await button("Quick save").click();
	await title.fill("달 🌙");
	failure = 413;
	await button("Save").click();
	await page.getByText(/exceeds the sync size/).waitFor();
	assert.equal(read().books.length, 1);
	assert.equal(await title.inputValue(), "달 🌙");
	const event = page.waitForEvent("download");
	await button("Download edit (manual recovery)").click();
	const draft = JSON.parse(await readFile(await (await event).path(), "utf8"));
	assert.equal(draft.edit.title, "달 🌙");
	assert.equal(draft.format, "qrub-manual-edit");
	assert.ok(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= innerWidth,
		),
	);
	failure = 429;
	await button("Retry").click();
	await page.getByText(/Too many requests/).waitFor();
	offline = true;
	await button("Retry").click();
	await button("Session check unavailable. Reconnect").waitFor();
	assert.ok(await title.isHidden());
	offline = false;
	await button("Session check unavailable. Reconnect").click();
	await title.waitFor();
	assert.equal(await title.inputValue(), "달 🌙");
	failure = 0;
	await button("Retry").click();
	await page.getByText("달 🌙", { exact: true }).first().waitFor();
	assert.equal(read().books.length, 2);
	await page.reload();
	await ready();
	await button("Quick save").click();
	await title.fill("Draft two");
	failure = 409;
	await button("Save").click();
	await page.getByText(/Changes detected/).waitFor();
	await button("Refresh library").click();
	assert.equal(await title.inputValue(), "Draft two");
	assert.equal(read().books.length, 2);
	subject = "b".repeat(64);
	await focus();
	await page.getByText(/Session locked/).waitFor();
	assert.equal(await title.count(), 0);
	assert.equal(await button("Download edit (manual recovery)").count(), 0);
	subject = owner;
	failure = 0;
	seed(7_999_700);
	await page.reload();
	await page.getByText(/Sync storage/).waitFor();
	await button("Quick save").click();
	await title.fill("Too large");
	calls.length = 0;
	await button("Save").click();
	await page.getByText(/exceeds the sync size/).waitFor();
	assert.ok(!calls.includes("PUT"));
	assert.equal(read().books.length, 1);
	assert.deepEqual(errors, []);
	console.log(
		"PASS draft, retry, transient disconnect, conflict, owner isolation, capacity warning and preflight",
	);
} finally {
	await browser.close();
	server.close();
}
