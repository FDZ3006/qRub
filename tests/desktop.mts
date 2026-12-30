// Exercise the shipped React build through the native bridge contract.
// The Rust tests cover real SQLite writes, conflicts, retention and storage errors.
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { backup } from "../src/browserLibrary.ts";
import { seed } from "./sync-fixture.mts";
const browser = await chromium.launch();
const p = await browser.newPage({ viewport: { width: 960, height: 740 } });
p.setDefaultTimeout(4500);
const network: string[] = [];
p.on("pageerror", (e) => network.push(e.message));
await p.route("**/*", (r) => {
	const u = new URL(r.request().url());
	if (
		u.origin !== "https://desktop.test" ||
		!/^\/(assets\/[\w.-]+|[\w.-]+\.(ico|png|svg|webmanifest))?$/.test(
			u.pathname,
		)
	) {
		network.push(u.href);
		return r.abort();
	}
	return r.fulfill({
		path: "dist/desktop" + (u.pathname === "/" ? "/index.html" : u.pathname),
	});
});
await p.addInitScript(() => {
	const db = localStorage;
	Object.assign(window, {
		__TAURI__: {
			core: {
				async invoke(
					command: string,
					{
						request: r,
					}: {
						request: {
							op: string;
							id: string;
							body: string;
							revision: number;
							url: string;
						};
					},
				) {
					if (command !== "desktop") throw Error("Unexpected command");
					const id = db["desktop.profile"] || "primary",
						key = "db." + id;
					switch (r.op) {
						case "fetchPublic": {
							if (r.url === "https://www.mgeko.cc/manga/river/")
								return '<a href="/reader/en/river-chapter-133-eng-li/">133-eng-li</a>';
							if (r.url === "https://cdn.ikiru.app/allowed.png")
								return localStorage.sample;
							throw Error("unavailable");
						}
						case "profile":
							return id;
						case "profiles":
							return Object.keys(db)
								.filter((k) => k.startsWith("db."))
								.map((k) => k.slice(3));
						case "create":
							if (db["db." + r.id]) throw Error("overwrite");
							db["db." + r.id] = r.body;
							return;
						case "select":
							db["desktop.profile"] = r.id;
							location.reload();
							return;
						case "partitioned":
							return true;
						case "index":
						case "load":
							if (db.missing) throw "missingProfile";
							return db[key] || "";
						case "patch": {
							const data = JSON.parse(r.body),
								prev = JSON.parse(db[key] || "{}");
							for (const kind of ["books", "history"])
								data.state[kind] = data.state[kind].map((row) =>
									typeof row === "string"
										? prev.state[kind].find((x) => x.id === row)
										: row,
								);
							r.body = JSON.stringify(data);
						}
						// fall through
						case "importLibrary":
						case "replaceLibrary":
						case "save":
							if (
								JSON.parse(r.body).revision !==
								(JSON.parse(db[key] || "{}").revision || 0) + 1
							)
								throw "conflict";
							db[key] = r.body;
							return;
						case "backup":
							if (db.fail) throw "desktopStorage";
							if (db[key] !== r.body) throw "conflict";
							db["version." + id] = db[key];
							return;
						case "due":
							return db["version." + id] !== db[key];
						case "versions":
							return db["version." + id]
								? [
										{
											revision: JSON.parse(db["version." + id]).revision,
											created: Date.now(),
										},
									]
								: [];
						case "snapshot":
							return db["version." + id];
						case "export":
							db.exported = r.body;
							return true;
						case "open":
							db.link = r.url;
							return;
						default:
							throw Error("Unexpected request");
					}
				},
			},
		},
	});
});
const click = (name: string) =>
	p.getByRole("button", { name, exact: true }).first().click();
const file = (data: string) =>
	p
		.locator('input[type=file][accept=".json"]')
		.last()
		.setInputFiles({
			name: "portable.json",
			mimeType: "application/json",
			buffer: Buffer.from(data),
		});
const library = () =>
	p.evaluate(
		() =>
			JSON.parse(
				localStorage["db." + (localStorage["desktop.profile"] || "primary")],
			).state.books,
	);
try {
	await p.goto("https://desktop.test");
	for (const lang of ["en", "id"]) {
		if (lang === "id") await click("Ganti ke Bahasa Indonesia");
		for (const width of [
			720, 861, 870, 961, 1031, 1240, 1411, 1500, 1600, 1700, 1920,
		]) {
			await p.setViewportSize({ width, height: 740 });
			const search = await p.locator(".search input").boundingBox();
			assert.ok(
				search && search.width >= 170,
				"Search clipped at " + width + ": " + search?.width,
			);
			assert.equal(
				await p.evaluate(
					() => document.documentElement.scrollWidth > innerWidth,
				),
				false,
			);
		}
	}
	await click("Switch to English");
	await p.setViewportSize({ width: 960, height: 740 });
	await click("Quick save");
	await p.getByLabel("Title", { exact: true }).fill("Copper Rain");
	await click("Save");
	await click("Copper Rain");
	await p.getByLabel("Current position").fill("42");
	await click("Save 42");
	await p.getByText(/Saved/).first().waitFor();
	await p.keyboard.press("Escape");
	await p.reload();
	await click("Desktop");
	await p.evaluate(() => {
		localStorage.fail = "1";
	});
	await click("Back up now");
	await p.getByRole("alert").waitFor();
	await p.evaluate(() => {
		localStorage.removeItem("fail");
	});
	await click("Back up now");
	await p.getByRole("alert").waitFor({ state: "hidden" });
	await click("Import & export");
	await click("Portable JSON");
	await p.waitForFunction(() => !!localStorage.exported);
	const original = await p.evaluate(() => JSON.parse(localStorage.exported));
	assert.equal(JSON.parse(original["library.json"]).books[0].position, "42");
	const fixture = seed(55, 2);
	fixture.state.books[0].position = "0";
	fixture.state.books[1].position = "17.5";
	fixture.state.books[2].position = "Special A";
	const portable = backup(fixture, "portable").text;
	const broken = JSON.parse(portable);
	broken["manifest.json"].checksum = "bad";
	await file(JSON.stringify(broken));
	await p.locator(".feedback .error").first().waitFor();
	assert.equal((await library()).length, 1);
	await file(portable);
	await click("Cancel");
	assert.equal((await library()).length, 1);
	await file(portable);
	await p.getByLabel("Import action").selectOption("open");
	await Promise.all([p.waitForEvent("load"), click("Open in new profile")]);
	await click("Desktop");
	assert.deepEqual(
		(await library()).map((b: { position: string }) => b.position),
		fixture.state.books.map((b) => b.position),
	);
	assert.equal(await p.locator("select[aria-label=Profile] option").count(), 2);
	await Promise.all([
		p.waitForEvent("load"),
		p.getByLabel("Profile", { exact: true }).selectOption("primary"),
	]);
	await click("Desktop");
	await p.evaluate(() => {
		localStorage.missing = "1";
	});
	await p.reload();
	await p
		.getByText(/Profile database missing/)
		.first()
		.waitFor();
	await click("Preview restore");
	await click("Cancel");
	await click("Preview restore");
	await p.evaluate(() => {
		localStorage.removeItem("missing");
	});
	await Promise.all([p.waitForEvent("load"), click("Restore to new profile")]);
	await click("Desktop");
	assert.equal((await library())[0].position, "42");
	await click("Companion");
	await click("Import Companion");
	await file(readFileSync("tests/desktop-companion.json", "utf8"));
	await p
		.getByText("Lantern Bay", { exact: true })
		.first()
		.waitFor({ state: "attached" });
	assert.equal((await library()).length, 1);
	await click("Save selection (1)");
	await click("View library");
	await p.getByText("Lantern Bay", { exact: true }).first().waitFor();
	assert.equal((await library()).length, 2);
	assert.equal(
		await p.evaluate(
			() => JSON.parse(localStorage["db.primary"]).state.books.length,
		),
		1,
	);
	await click("Desktop");
	await click("Import & export");
	await file(backup(seed(225, 3), "portable").text);
	await p.getByLabel("Import action").selectOption("open");
	await Promise.all([p.waitForEvent("load"), click("Open in new profile")]);
	await click("Desktop");
	assert.equal((await library()).length, 225);
	await click("Import & export");
	await p.evaluate(() => localStorage.removeItem("exported"));
	await click("Portable JSON");
	await p.waitForFunction(() => !!localStorage.exported);
	const roundtrip = await p.evaluate(() =>
		JSON.parse(JSON.parse(localStorage.exported)["library.json"]),
	);
	assert.deepEqual(roundtrip.books, await library());
	assert.equal(roundtrip.history.length, 900);
	// The bridge simulator shares a small browser quota with its download sink.
	await p.evaluate(() => localStorage.removeItem("exported"));
	await click("Library");
	await click("Quick save");
	await p.getByLabel("Title", { exact: true }).fill("My River");
	await p
		.getByLabel("URL", { exact: true })
		.fill("https://www.mgeko.cc/manga/river/");
	await click("Save");
	await click("Updates");
	await p.locator(".batchChecks > summary").click();
	await click("Check all");
	await click("Start checks");
	await p
		.locator(".batchList")
		.getByText(/Ch. 133/)
		.first()
		.waitFor();
	await click("Review results (1)");
	await click("Save selection (1)");
	await click("View library");
	await p.getByPlaceholder("Search titles").fill("My River");
	await p
		.locator("article .cardRelease")
		.filter({ hasText: "Latest Ch. 133" })
		.first()
		.waitFor();
	await p.getByPlaceholder("Search titles").fill("");
	await click("Updates");
	await click("My River");
	await p.locator(".artState").click();
	await p.evaluate((raw) => {
		localStorage.sample = raw;
	}, readFileSync("public/icon128.png").toString("base64"));
	await p.getByLabel("HTTPS URL").fill("https://cdn.ikiru.app/allowed.png");
	p.once("dialog", (d) => d.accept());
	await p.getByRole("button", { name: /Save or refresh offline/ }).click();
	await p
		.getByText(/Saved · Cover/)
		.first()
		.waitFor();
	const updated = (await library()).find((b) => b.title === "My River");
	assert(updated.cover.asset);
	assert.equal(updated.cover.ref, "https://cdn.ikiru.app/allowed.png");
	assert.equal(updated.position, null);
	await p.keyboard.press("Escape");
	await click("Desktop");
	await click("Import & export");
	const src = await p.evaluate(() => localStorage["desktop.profile"]);
	const copy = await p.evaluate(() =>
		JSON.parse(localStorage["db." + localStorage["desktop.profile"]]),
	);
	const remote = copy.state.books.find((b) => b.title === "Glass Moon 0");
	remote.position = "101.5";
	remote.notes = "private";
	const report = backup(copy, "portable").text;
	await file(report);
	await p.getByLabel("Import action").selectOption("progress");
	await p.getByLabel(/Glass Moon 0 .*101.5/).check();
	await p.evaluate(() => {
		localStorage.fail = "1";
	});
	await click("Update progress only (1)");
	await p.locator(".feedback .error").first().waitFor();
	assert.equal(await p.evaluate(() => localStorage["desktop.profile"]), src);
	await p.evaluate(() => localStorage.removeItem("fail"));
	await click("Cancel");
	await file(report);
	await p.getByLabel("Import action").selectOption("progress");
	await p.getByLabel(/Glass Moon 0 .*101.5/).check();
	await click("Update progress only (1)");
	await p.locator(".importPlan").waitFor({ state: "hidden" });
	assert.equal(await p.evaluate(() => localStorage["desktop.profile"]), src);
	const merged = (await library()).find((b) => b.title === "Glass Moon 0");
	assert.equal(merged.position, "101.5");
	assert.notEqual(merged.notes, "private");
	assert.equal(
		(await library()).find((b) => b.title === "My River").cover.asset,
		updated.cover.asset,
	);
	assert(
		await p.evaluate(
			(src) =>
				JSON.parse(localStorage["version." + src]).revision + 1 ===
				JSON.parse(localStorage["db." + src]).revision,
			src,
		),
	);
	assert.deepEqual(network, []);
	console.log(
		"Desktop edit, restart, export, preview, fork, restore and Companion passed",
	);
} catch (e) {
	console.error(network, (await p.locator("body").innerText()).slice(-540));
	throw e;
} finally {
	await browser.close();
}
