// Use two unpacked builds of one edition. Never load an existing browser profile.
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync } from "node:fs";
import { chromium } from "@playwright/test";
const [previous, next] = process.argv.slice(2);
assert(previous && next);
const root = mkdtempSync("/tmp/qrub-upgrade-");
const dir = root + "/extension";
let before;
for (const build of [previous, next]) {
	cpSync(build, dir, { recursive: true });
	const expected = JSON.parse(
		readFileSync(dir + "/manifest.json", "utf8"),
	).version;
	const browser = await chromium.launchPersistentContext(root + "/profile", {
		headless: true,
		executablePath: process.env.QRUB_TEST_CHROME,
		args: [
			"--load-extension=" + dir,
			"--disable-extensions-except=" + dir,
			"--disable-background-networking",
			"--host-resolver-rules=MAP * ~NOTFOUND",
		],
	});
	try {
		const worker =
			browser.serviceWorkers()[0] ||
			(await browser.waitForEvent("serviceworker"));
		const page = await browser.newPage();
		await page.goto(new URL("index.html", worker.url()).href);
		const after = await page.evaluate(
			async ({ expected, create }) => {
				if (chrome.runtime.getManifest().version !== expected)
					throw Error("Unexpected version");
				if (create) {
					const r = await chrome.runtime.sendMessage({
						op: "quick",
						mode: "local",
						row: {
							title: "Synthetic Moon",
							url: "https://reader.example/manga/moon",
							position: "17.5",
							via: "tab",
						},
					});
					if (r.error) throw Error(r.error);
				}
				const { data } = await chrome.runtime.sendMessage({ op: "view" });
				return { id: chrome.runtime.id, mode: data.mode, books: data.books };
			},
			{ expected, create: !before },
		);
		assert.equal(after.mode, "local");
		assert.equal(after.books.length, 1);
		assert.equal(after.books[0].position, "17.5");
		if (before) assert.deepEqual(after, before);
		before = after;
		console.log(expected, "identity and Standalone record verified");
	} finally {
		await browser.close();
	}
}
