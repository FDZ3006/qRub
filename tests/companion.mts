import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { mkdtempSync } from "node:fs";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { resolve } from "node:path";
const w = mkdtempSync("/tmp/qrub-mv3-"),
	ext = resolve("build/companion");
assert.ok(
	process.env.QRUB_TEST_CHROME,
	"Set QRUB_TEST_CHROME to a compatible Chromium executable",
);
let ctx, worker, id, base;
const launch = async (dir = mkdtempSync("/tmp/qrub-chrome-")) => {
	ctx = await chromium.launchPersistentContext(dir, {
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
	ctx.setDefaultTimeout(4200);
	worker = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
	id = worker.url().split("/")[2];
	base = "chrome-extension://" + id + "/index.html";
	ctx.on("page", (p) => p.on("pageerror", (e) => console.log("JS", e.message)));
	return dir;
};
try {
	const dir = await launch();
	let p = await ctx.newPage();
	const button = (name) => p.getByRole("button", { name, exact: true });
	await p.goto(base);
	await button("EN").waitFor();
	await p.getByLabel("Title").fill("Stellar Rose");
	await p
		.getByLabel("URL")
		.fill("https://example.org/book?token=bad&chapter=1#resume");
	await button("Save").click();
	await p.getByText("Stellar Rose", { exact: true }).waitFor();
	await p.locator("article input").fill("0");
	await button("Update").click();
	await p.waitForTimeout(300);
	assert.equal(await p.locator("article input").inputValue(), "0");
	await ctx.close();
	await launch(dir);
	p = await ctx.newPage();
	await p.goto(base);
	await p.getByText("Stellar Rose", { exact: true }).waitFor();
	assert.equal(await p.locator("article input").inputValue(), "0");
	await button("Settings").click();
	const download = p.waitForEvent("download");
	await button("Export backup").click();
	await (await download).saveAs(w + "/standalone.json");
	await ctx.close();
	await launch();
	p = await ctx.newPage();
	await p.goto(base);
	await button("EN").waitFor();
	await button("Settings").click();
	await p.locator("input[type=file]").setInputFiles(w + "/standalone.json");
	await button("Confirm restore 1").click();
	await p.getByText("Stellar Rose", { exact: true }).waitFor();
	assert.equal(await p.locator("article input").inputValue(), "0");
	assert.equal(
		await p.locator("article a").first().getAttribute("href"),
		"https://example.org/book?chapter=1#resume",
	);
	console.log("standalone zero, restart, export and new profile restore PASS");
	await button("Delete permanently").click();
	await button("Cancel").click();
	await button("Select series").click();
	await button("Select all filtered (1)").click();
	await button("Review deletion (1)").click();
	await button("Delete permanently (1)").click();
	await p
		.getByText("Stellar Rose", { exact: true })
		.waitFor({ state: "hidden" });
	await p.reload();
	await button("EN").waitFor();
	assert.equal(await p.locator("article").count(), 0);
	console.log("Standalone deletion and restart PASS");
	const outside = [];
	ctx.on("request", (r) => {
		if (!r.url().startsWith("chrome-extension:")) outside.push(1);
	});
	await button("Import").click();
	const paste = (text, html = "") =>
		p.locator("textarea").evaluate(
			(el, [text, html]) => {
				const dt = new DataTransfer();
				dt.setData("text/plain", text);
				dt.setData("text/html", html);
				el.dispatchEvent(
					new ClipboardEvent("paste", { clipboardData: dt, bubbles: true }),
				);
			},
			[text, html],
		);
	await paste(
		"Test",
		'<script>window.bad=1</script><article><img src="https://example.org/x.webp" onerror="window.bad=true"><a href="https://example.org/b">Sun 旅</a><a href="https://example.org/b">Sun 旅</a><a href="https://example.org/2#resume">Ch. 2 Continue</a><a href="https://example.org/2">Ch. 2 Latest</a></article>',
	);
	await p.locator("article").first().waitFor();
	const view = () =>
		p.evaluate(
			async () => (await chrome.runtime.sendMessage({ op: "view" })).data,
		);
	const rich = (await view()).inbox[0];
	assert.equal(rich.next, "2");
	assert.equal(rich.latest, "2");
	assert.ok(rich.resume.endsWith("#resume"));
	assert.equal(rich.lastRead, undefined);
	assert.ok(!(await p.evaluate(() => window.bad)));
	await paste(
		"Catch Up (33)\n" +
			Array.from({ length: 20 }, (_, i) =>
				[
					"Sky " + i,
					"Sky " + i,
					"Reading",
					"Ch. 38.5",
					"Continue",
					"Ch. 40",
					"Latest",
				].join("\n"),
			).join("\n") +
			"\nShow Caught Up\n1\n2",
	);
	await p.waitForTimeout(300);
	const st = await view();
	assert.equal(st.inbox.length, 21);
	assert.equal(st.inbox.at(-1).next, "38.5");
	assert.equal(st.inbox.at(-1).url, "");
	await paste(
		"[Garden](https://example.org/garden)\nTitle only\nhttps://example.org/a",
	);
	await p.waitForTimeout(250);
	assert.equal((await view()).inbox.length, 24);
	assert.equal(outside.length, 0);
	console.log(
		"HTML inert, rich paste, plain 20 cards, Markdown, titles, URL, no external requests PASS",
	);
	const results = await p.evaluate(async () => {
		const { parse } = await import("./import.js");
		const fail = (fn) => {
			try {
				fn();
				return false;
			} catch {
				return true;
			}
		};
		return [
			parse(
				'title,url,position\n"Stone, Sky",https://example.org/r,0',
				"",
				"csv",
			).rows[0].position,
			parse('[{"title":"Sea","url":"https://example.org/s"}]', "", "json").rows
				.length,
			parse(
				"",
				"<DL><DT><A HREF='https://example.org/b'>Sky</A></DL>",
				"html-bookmarks",
			).rows.length,
			fail(() => parse("x".repeat(1500001))),
			parse("javascript:bad").errors,
			fail(() => parse("{}", "", "json")),
		];
	});
	assert.deepEqual(results, ["0", 1, 1, true, 1, true]);
	await p.evaluate(() => {
		chrome.permissions.request = async () => false;
	});
	await p.getByText("Paste, file or open tabs").click();
	await button("Preview open tabs").click();
	await p.getByText(/Access denied/).waitFor();
	assert.equal((await view()).inbox.length, 24);
	console.log("CSV, JSON, bookmarks, limits, simulated denial PASS");
} finally {
	await ctx?.close();
}
