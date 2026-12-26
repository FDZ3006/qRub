import { test, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { resolve } from "node:path";
let server, origin, temp;
const shot = (page, name) =>
	page.screenshot({ path: resolve("../private/work/qa/" + name + ".png") });
test.beforeAll(async () => {
	server = spawn(process.execPath, ["tests/fixture.mts"], {
		stdio: ["ignore", "pipe", "inherit"],
	});
	const boot = JSON.parse(String((await once(server.stdout, "data"))[0]));
	expect(boot.root).toMatch(/^\/tmp\/qrub-[a-zA-Z0-9]+$/);
	temp = boot.root;
	origin = "http://127.0.0.1:" + boot.port;
});
test.afterAll(async () => {
	server.kill();
	await once(server, "exit");
});
test.setTimeout(12000);
test("slice", async ({ page }) => {
	page.on("pageerror", (e) => console.log(e.message));
	await page.goto(origin + "/");
	await expect(page.locator("article").first()).toBeVisible();
	await page.getByRole("searchbox").fill("test-alias-0");
	await page.locator(".book").first().click();
	const field = page.getByLabel("Posisi baca", { exact: true });
	await field.fill("38.5");
	await page.getByRole("button", { name: "Simpan 38.5" }).click();
	await page.getByText("Urungkan").click();
	await expect(field).toHaveValue("0");
	await page.reload();
	await page.getByRole("searchbox").fill("test-alias-0");
	await page.locator(".book").first().click();
	await expect(field).toHaveValue("0");
});
test("visual matrix", async ({ browser }) => {
	for (const [width, height, lang, theme, kind] of [
		[2560, 1440, "id", "light", "home"],
		[1920, 1080, "en", "dark", "list"],
		[1366, 768, "en", "light", "zero"],
		[390, 844, "id", "dark", "detail"],
		[360, 800, "en", "light", "mixed"],
		[680, 384, "en", "dark", "zoom"],
	] as const) {
		const page = await browser.newPage({
			viewport: { width, height },
			hasTouch: width < 500,
			reducedMotion: "reduce",
		});
		const errors = [];
		page.on("pageerror", (e) => errors.push(e.message));
		await page.addInitScript(
			([l, t]) => {
				localStorage.lang = l;
				localStorage.theme = t;
			},
			[lang, theme],
		);
		if (kind === "zero")
			await page.route("**/api", async (route) => {
				const data = await (await route.fetch()).json();
				for (const b of data.books) b.cover = { state: "missing" };
				await route.fulfill({ json: data });
			});
		await page.goto(origin);
		await page.locator(".book").first().waitFor();
		if (kind === "list") await page.getByTitle("List", { exact: true }).click();
		if (kind === "detail") await page.locator(".book").first().tap();
		await page.waitForTimeout(180);
		await shot(page, kind);
		expect(
			await page.evaluate(() => document.documentElement.scrollWidth),
		).toBe(width);
		expect(errors).toEqual([]);
		await page.close();
	}
});
test("local origin, denied files and read guards", async ({ request }) => {
	const good = { "X-qrub": "1", Origin: origin };
	for (const url of [
		"/private/sentinel",
		"/.env",
		"/library.sqlite",
		"/server/state.ts",
		"/assets/missing",
		"/api",
	])
		expect((await request.get(origin + url)).status()).toBe(404);
	for (const headers of [
		{ ...good, Origin: "null" },
		{ ...good, Origin: "https://example.org" },
		{ ...good, Host: "wrong.invalid" },
		{ Origin: origin },
	])
		expect(
			(await request.post(origin + "/api", { headers, data: {} })).status(),
		).toBe(403);
	expect(
		(await request.get(origin + "/api", { headers: good })).headers()[
			"cache-control"
		],
	).toBe("no-store");
});
test("daily use, link interception, settings, archive, backup", async ({
	page,
	context,
}) => {
	test.setTimeout(17000);
	page.setDefaultTimeout(2400);
	const errors = [];
	page.on("pageerror", (e) => errors.push(e.message));
	await page.addInitScript(() => {
		localStorage.lang = "en";
	});
	let outside = 0;
	await context.route("**/*", (route) => {
		if (
			route
				.request()
				.url()
				.startsWith(origin + "/")
		)
			return route.continue();
		outside++;
		return route.fulfill({ body: "intercepted" });
	});
	await page.goto(origin);
	const click = (name: string) =>
		page
			.getByRole("button", { name, exact: true })
			.first()
			.click({ timeout: 2500 });
	const field = (label: string) => page.getByLabel(label, { exact: true });
	const dialog = page.getByRole("dialog");
	await page.getByRole("searchbox").fill("test-alias-0");
	const popup = context.waitForEvent("page");
	await page.locator("article a").first().click();
	await (await popup).close();
	await expect(page.getByText("Saved", { exact: false }).first()).toBeVisible();
	await page.locator(".book").first().click();
	await expect(field("Current position")).toHaveValue("0");
	await dialog.getByLabel("Favorites").click();
	await dialog.locator(".tabs button").nth(2).click();
	await click("Add source");
	await field("URL").last().fill("https://example.com/other");
	await dialog.getByRole("checkbox", { name: "Preferred" }).last().check();
	await click("Save sources");
	await expect(
		dialog.getByText("Saved", { exact: false }).first(),
	).toBeVisible();
	await click("Edit");
	await field("Notes").fill("<b>literal</b>");
	await click("Save");
	await expect(
		dialog.getByText("Saved", { exact: false }).first(),
	).toBeVisible();
	await dialog.getByRole("button", { name: "Archive", exact: true }).click();
	await expect(dialog).toHaveCount(0);
	await click("Archive");
	await page.locator(".book").first().click();
	await click("Edit");
	await click("Restore");
	await expect(dialog).toHaveCount(0);
	await click("Library");
	for (const opt of [
		"Position",
		"Distance",
		"Last activity",
		"Latest update",
		"Alphabetical",
	])
		await field("Sort").selectOption(opt);
	await click("Filter");
	await dialog.locator("select").nth(0).selectOption("Reading");
	await dialog.locator("select").nth(1).selectOption("Unknown");
	await dialog.locator("select").nth(2).selectOption("example.org");
	await dialog.getByRole("checkbox").first().check();
	await dialog.getByRole("checkbox").last().check();
	await click("Clear all");
	await page.keyboard.press("Escape");
	for (const [title, url] of [
		["Test title", ""],
		["", "https://example.net/unique"],
		["Both", "https://example.net/both"],
	]) {
		await click("Quick save");
		const submit = dialog.getByRole("button", { name: "Save", exact: true });
		await expect(submit).toBeDisabled();
		await field("URL").fill("javascript:void(0)");
		await expect(submit).toBeDisabled();
		await field("Title").fill(title);
		await field("URL").fill(url);
		await submit.click();
		await expect(dialog).toHaveCount(0);
		await expect(page.locator(".book").first()).toBeVisible();
	}
	await click("Quick save");
	await field("Title").fill("Test title");
	await expect(page.getByText("Possible duplicates")).toBeVisible();
	await page.keyboard.press("Escape");
	await click("Settings");
	await page.locator(".settings select").last().selectOption("dark");
	await page.reload();
	await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
	await click("Settings");
	await page.locator(".settings select").last().selectOption("light");
	await page.locator(".settings select").last().selectOption("system");
	await page.locator(".settings select").first().selectOption("id");
	await expect(page.locator("html")).toHaveAttribute("lang", "id");
	await click("JSON portabel");
	await expect(page.getByText(/qrub-portable-/)).toBeVisible();
	expect(outside).toBe(1);
	expect(errors).toEqual([]);
});
test("empty, failed save and retry, broken artwork", async ({ page }) => {
	let empty = true,
		blocked = true;
	await page.route("**/media/*", (route) => route.abort());
	await page.route("**/api", async (route) => {
		if (route.request().method() === "POST" && blocked) return route.abort();
		const data = await (await route.fetch()).json();
		if (empty) {
			data.books = [];
			data.history = [];
		}
		return route.fulfill({ json: data });
	});
	await page.goto(origin);
	await expect(page.getByText(/Tidak ada judul/)).toBeVisible();
	empty = false;
	await page.getByLabel("Simpan cepat").click();
	await page.getByLabel("Judul", { exact: true }).fill("Retry case");
	await page.getByText("Simpan", { exact: true }).click();
	await expect(page.getByText("Coba lagi")).toBeVisible();
	blocked = false;
	await page.getByText("Coba lagi").click();
	await expect(page.getByRole("dialog")).toHaveCount(0);
	await page.reload();
	await expect(page.locator(".jacket strong").first()).toBeVisible();
});
test("keyboard and image upload", async ({ page }) => {
	await page.goto(origin);
	const input = page.getByRole("searchbox");
	await input.fill("test-alias-12");
	const first = page.locator(".book").first();
	await first.focus();
	await page.keyboard.press("Enter");
	const dialog = page.getByRole("dialog");
	await expect(dialog).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(first).toBeFocused();
	await first.press("Enter");
	await dialog.locator(".tabs button").nth(3).click();
	const bytes = await page.locator("dialog .jacket").screenshot();
	await dialog.locator("input[type=file]").setInputFiles({
		name: "upload.png",
		mimeType: "image/png",
		buffer: bytes,
	});
	await expect(dialog.getByText("Tersimpan")).toBeVisible();
	await expect(dialog.locator(".jacket img")).toBeVisible();
	await page.reload();
	await input.fill("test-alias-12");
	await expect(page.locator(".book img").first()).toBeVisible();
});
test("populated and offline local art, review restore without network", async ({
	page,
}) => {
	await page.route("**/api", async (route) => {
		const result = await route.fetch();
		if (route.request().method() === "GET") {
			const s = await result.json();
			const cover = s.books.find((b) => b.cover.asset).cover;
			for (const b of s.books) if (!b.cover.asset) b.cover = cover;
			return route.fulfill({ json: s });
		}
		return route.fulfill({ response: result });
	});
	await page.setViewportSize({ width: 1366, height: 768 });
	await page.goto(origin);
	await expect(page.locator(".grid img")).toHaveCount(30);
	await page.waitForTimeout(200);
	await shot(page, "populated");
	await page.getByRole("searchbox").fill("nonesuch-no-results");
	await expect(page.getByText(/Tidak ada judul/)).toBeVisible();
	await page.context().setOffline(true);
	await page.getByRole("searchbox").fill("test-alias-0");
	await expect(page.locator(".book")).toHaveCount(1);
});
test("explicit restore preview, cancellation and confirmed replacement on disposable profile", async ({
	page,
}) => {
	await page.goto(origin);
	await page.locator("nav button").last().click();
	await page.getByText("JSON portabel", { exact: true }).click();
	await expect(page.locator(".feedback")).toContainText("qrub-portable-");
	const name = await page.locator(".feedback").innerText();
	const file = name.match(/qrub-portable-\d+\.json/)?.[0];
	expect(file).toBeTruthy();
	await page.getByLabel("Simpan cepat").click();
	await page.getByLabel("Judul", { exact: true }).fill("Disposable addition");
	await page.getByRole("button", { name: "Simpan", exact: true }).click();
	await expect(page.getByRole("dialog")).toHaveCount(0);
	await page.locator("nav button").last().click();
	const upload = page.locator(".settings input[type=file]");
	await upload.setInputFiles(resolve(temp, "exports", file));
	await page.getByText("Batal", { exact: true }).click();
	await expect(page.getByRole("dialog")).toHaveCount(0);
	await upload.setInputFiles(resolve(temp, "exports", file));
	await page.getByText("Ganti semuanya", { exact: true }).click();
	await expect(page.getByRole("dialog")).toHaveCount(0);
	await page.reload();
	await page.getByRole("searchbox").fill("Disposable addition");
	await expect(page.getByText(/Tidak ada judul/)).toBeVisible();
});
