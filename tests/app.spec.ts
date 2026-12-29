import { test, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { resolve } from "node:path";
let server, origin, temp;
const shot = (page, name) =>
	page.screenshot({
		path: resolve(
			"../private/work/QRUB-005A/" +
				(process.env.PASS || "latest") +
				"/" +
				name +
				".png",
		),
	});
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
test.beforeEach(async ({ page }) => {
	await page.addInitScript(() => {
		localStorage.lang ??= "id";
		localStorage.motion ??= "off";
	});
});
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
	await expect(field).toBeVisible();
	await expect(page.getByRole("searchbox")).toHaveValue("test-alias-0");
	await expect(field).toHaveValue("0");
});
test("visual matrix", async ({ browser }) => {
	for (const [width, height, lang, theme, kind] of [
		[2560, 1351, "id", "light", "home"],
		[1920, 1080, "en", "dark", "list"],
		[1920, 1080, "en", "dark", "dark"],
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
		if (kind === "list") await page.locator("nav button").nth(1).click();
		await page.locator(".book").first().waitFor();
		expect(
			await page
				.locator(".grid")
				.first()
				.evaluate(
					(el) => getComputedStyle(el).gridTemplateColumns.split(" ").length,
				),
		).toBe(width > 1100 ? 5 : width < 500 ? 2 : 3);
		if (kind === "list") await page.getByTitle("List", { exact: true }).click();
		if (kind === "detail") await page.locator(".book").first().tap();
		await page.waitForTimeout(180);
		await shot(page, kind);
		expect(
			await page.evaluate(() => document.documentElement.scrollWidth),
		).toBeLessThanOrEqual(width);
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
	await expect(page.locator(".book .allSites").first()).toHaveText(
		"example.org · example.com",
	);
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
	await page.getByRole("radio", { name: "Dark" }).check();
	await page.reload();
	await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
	await click("Settings");
	await page.getByRole("radio", { name: "Light" }).check();
	await page.getByRole("radio", { name: "System" }).check();
	await page.getByRole("radio", { name: "Indonesia" }).check();
	await expect(page.locator("html")).toHaveAttribute("lang", "id");
	await click("Impor & ekspor");
	const download = page.waitForEvent("download");
	await click("JSON portabel");
	expect((await download).suggestedFilename()).toMatch(/^qrub-portable-/);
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
	await expect(dialog.locator(".artState")).toBeVisible();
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
	await page.locator("nav button").nth(1).click();
	await expect(page.locator(".grid img")).toHaveCount(20);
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
	await page.locator(".categories button").nth(4).click();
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
	await page.locator(".categories button").nth(4).click();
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

test("motion, side panel, filters and layout persistence", async ({ page }) => {
	await page.setViewportSize({ width: 1920, height: 1080 });
	await page.addInitScript(() => {
		localStorage.lang = "en";
	});
	await page.addInitScript(() => {
		localStorage.motion = "expressive";
	});
	await page.goto(origin);
	await page.locator("nav button").nth(1).click();
	const grid = page.locator(".grid").first();
	const columns = () =>
		grid.evaluate(
			(el) => getComputedStyle(el).gridTemplateColumns.split(" ").length,
		);
	await grid.waitFor();
	expect(await columns()).toBe(5);
	const jacket = grid.locator(".jacket").first();
	const transform = () =>
		jacket.evaluate((el) => getComputedStyle(el).transform);
	const initial = await transform();
	await jacket.hover();
	await page.waitForTimeout(250);
	expect(await transform()).not.toBe(initial);
	await shot(page, "hover");
	await jacket.click();
	const dialog = page.getByRole("dialog");
	await expect(dialog).toBeVisible();
	await page.waitForTimeout(310);
	expect((await dialog.boundingBox())?.x).toBeGreaterThan(1300);
	await shot(page, "panel");
	await page.keyboard.press("Escape");
	await page.mouse.move(0, 0);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await jacket.hover();
	expect(await transform()).toBe("none");
	await page.getByLabel("Position type").selectOption("Estimated");
	await expect(grid.locator(".pos").first()).toContainText("≈");
	await page
		.getByLabel("Hide caught up")
		.or(page.getByText("Hide caught up"))
		.first()
		.click();
	await page.getByRole("button", { name: "Settings", exact: true }).click();
	await page.locator(".categories button").nth(1).click();
	await page.getByRole("radio", { name: "Comfortable" }).check();
	await page.locator(".categories button").nth(2).click();
	await page
		.getByLabel("Favorites", { exact: true })
		.filter({ visible: true })
		.last()
		.uncheck();
	await page.getByLabel("Library Up").click();
	await page.reload();
	await expect(page.locator(".categories")).toBeVisible();
	await page.locator("nav button").first().click();
	await grid.waitFor();
	expect(await columns()).toBe(4);
	await expect(page.getByRole("heading", { name: "Favorites" })).toHaveCount(0);
	await page.getByRole("button", { name: "Settings", exact: true }).click();
	await page.locator(".categories button").nth(1).click();
	await page.getByRole("radio", { name: "Compact" }).check();
	await page.getByRole("button", { name: "Library", exact: true }).click();
	expect(await columns()).toBe(6);
	await page.getByRole("button", { name: "Settings", exact: true }).click();
	await page.locator(".categories button").nth(2).click();
	await page.getByText("Reset layout").click();
	await page.getByRole("button", { name: "Home", exact: true }).click();
	expect(await columns()).toBe(5);
});
test("inert bookmarks, duplicates, cancellation, selected lines only", async ({
	page,
}) => {
	const external: string[] = [];
	await page.route("**/*", (r) => {
		if (
			r
				.request()
				.url()
				.startsWith(origin + "/")
		)
			return r.continue();
		external.push(r.request().url());
		return r.abort();
	});
	await page.addInitScript(() => {
		localStorage.lang = "en";
	});
	await page.goto(origin);
	const open = async () => {
		await page.getByLabel("Quick save").click();
		await page.getByText("Import titles or bookmarks").click();
	};
	await open();
	const dialog = page.getByRole("dialog");
	await dialog.locator("input[type=file]").setInputFiles({
		name: "bookmarks.html",
		mimeType: "text/html",
		buffer: Buffer.from(
			'<img src="https://example.org/probe"><script>throw 42</script><DT><A HREF="javascript:alert(1)">Unsafe</A><A HREF="https://example.org/page">Ocean &amp; Sky</A><A HREF="https://example.org/page">Again</A>',
		),
	});
	await expect(dialog.getByText(/Invalid · Unsafe/)).toBeVisible();
	await expect(dialog.getByText(/Existing · Again/)).toBeVisible();
	await expect(dialog.getByText(/Ocean & Sky/)).toBeVisible();
	await dialog.getByText("Cancel").click();
	await open();
	await dialog
		.locator("textarea")
		.fill(
			"New Book\nMoonlit Railway\nhttps://example.org/page\nhttps://example.org/page",
		);
	await dialog.getByText("Preview").click();
	await expect(dialog.getByText(/Ambiguous · Moonlit/)).toBeVisible();
	await dialog.getByLabel("Select all new").uncheck();
	await dialog.getByLabel(/New Book/).check();
	await dialog.getByText("Import selected (1)").click();
	await expect(dialog).toHaveCount(0);
	await page.getByRole("searchbox").fill("New Book");
	await expect(page.locator(".book")).toHaveCount(1);
	expect(external).toEqual([]);
});
test("local batch suggestions, preview and locked covers", async ({ page }) => {
	await page.addInitScript(() => {
		localStorage.lang = "en";
	});
	await page.goto(origin);
	const img = await page.locator(".grid .jacket").first().screenshot();
	await page.getByLabel("Settings", { exact: true }).click();
	await page.locator(".categories button").nth(3).click();
	await page.getByText("Upload multiple covers").click();
	const d = page.getByRole("dialog");
	await d.locator("input[type=file]").setInputFiles(
		["Moonlit Railway", "Winter Blue Lantern 21"].map((name) => ({
			name: name + ".png",
			mimeType: "image/png",
			buffer: img,
		})),
	);
	await expect(d.locator("select").first()).toHaveValue("");
	await expect(d.locator("select").last()).toHaveValue("test20");
	await d.getByText("Apply and lock (1)").click();
	await expect(d.getByText("Saved · 1")).toBeVisible();
	await page.keyboard.press("Escape");
	await page.getByRole("searchbox").fill("test-alias-20");
	await expect(page.locator(".book img").first()).toBeVisible();
});
test("touch navigation, cover menu, dropped and pasted local images", async ({
	browser,
}) => {
	const page = await browser.newPage({
		viewport: { width: 360, height: 800 },
		hasTouch: true,
	});
	await page.addInitScript(() => {
		localStorage.lang = "id";
	});
	await page.goto(origin);
	await page.locator("footer button").nth(1).tap();
	await page.getByRole("searchbox").fill("test-alias-30");
	await page.locator(".floating button").last().tap();
	await page.locator(".bookOptions").getByText("Sampul").tap();
	const d = page.getByRole("dialog");
	const png = await d.locator(".jacket").screenshot();
	for (const type of ["drop", "paste"]) {
		const response = page.waitForResponse(
			(r) =>
				r.request().method() === "POST" &&
				r.request().postDataJSON().action === "cover",
		);
		await d.locator(".drop").evaluate(
			(el, [type, data]) => {
				const dt = new DataTransfer();
				dt.items.add(
					new File([new Uint8Array(data)], "cover.png", { type: "image/png" }),
				);
				el.dispatchEvent(
					type === "drop"
						? new DragEvent(type, { bubbles: true, dataTransfer: dt })
						: new ClipboardEvent(type, { bubbles: true, clipboardData: dt }),
				);
			},
			[type, [...png]],
		);
		expect((await response).ok()).toBeTruthy();
		await expect(d.locator(".jacket img")).toBeVisible();
		await page.waitForTimeout(220);
	}
	await page.close();
});
test("zero and many favorites, no implicit provider access", async ({
	page,
}) => {
	let count = 0,
		requests = 0;
	await page.route("**/api", async (r) => {
		if (r.request().method() !== "GET") {
			requests++;
			return r.abort();
		}
		const data = await (await r.fetch()).json();
		data.books.forEach((b, i) => {
			b.favorite = i < count;
		});
		await r.fulfill({ json: data });
	});
	await page.goto(origin);
	await expect(page.locator(".shelf")).toHaveCount(1);
	count = 12;
	await page.reload();
	await expect(page.locator(".shelf").last().locator(".strip")).toHaveCount(4);
	await page.locator(".shelf").last().getByLabel("Buka atau tutup rak").click();
	await expect(page.locator(".shelf").last().locator(".strip")).toHaveCount(0);
	await page.getByRole("button", { name: "Pengaturan", exact: true }).click();
	await page.locator(".categories button").nth(3).click();
	await expect(page.getByText(/Permintaan online dinonaktifkan/)).toBeVisible();
	expect(requests).toBe(0);
});

test("explicit MangaDex trial review with a stubbed local image response", async ({
	page,
}) => {
	await page.addInitScript(() => {
		localStorage.lang = "en";
	});
	let selected: string[] = [];
	const calls: string[] = [];
	let img: Buffer;
	await page.route("**/api", async (r) => {
		if (r.request().method() === "GET") {
			const data = await (await r.fetch()).json();
			data.demo = false;
			data.dex.mode = selected.length ? "trial" : "off";
			data.dex.ids = selected;
			data.dex.entries = [
				{
					id: "test42",
					status: selected.length ? "review" : "ready",
					options: selected.length
						? [
								{
									title: "Sample Book",
									language: "ja",
									format: "comic",
									year: 2020,
									id: "mock",
								},
							]
						: [],
				},
			];
			return r.fulfill({ json: data });
		}
		const msg = r.request().postDataJSON();
		calls.push(msg.action);
		if (msg.action === "dexMode") selected = msg.ids;
		if (msg.action === "dexImage")
			return r.fulfill({ contentType: "image/png", body: img });
		return r.fulfill({ json: {} });
	});
	await page.goto(origin);
	img = await page.locator(".grid .jacket").first().screenshot();
	await page.getByLabel("Settings", { exact: true }).click();
	await page.locator(".categories button").nth(3).click();
	await page.getByText("Try selected titles first", { exact: false }).click();
	await page.locator(".choices input").first().check();
	expect(calls).toEqual([]);
	await page.getByText("Allow selected").click();
	await page.getByText(/Verify title and edition/).click();
	await expect(page.locator(".candidate img")).toBeVisible();
	await page.getByText("Choose and lock").click();
	await expect.poll(() => calls).toEqual(["dexMode", "dexImage", "dexPick"]);
	expect(selected).toEqual(["test42"]);
});

test("page boundaries and exhaustive stable traversal", async ({ page }) => {
	test.setTimeout(40000);
	let count = 0;
	await page.route("**/api", async (route) => {
		const data = await (await route.fetch()).json();
		data.books = Array.from({ length: count }, (_, i) => ({
			...data.books[0],
			title: "Same title",
			id: "row" + String(i).padStart(3, "0"),
			favorite: false,
			cover: { state: "missing" },
		}));
		await route.fulfill({ json: data });
	});
	for (count of [0, 1, 20, 21, 223, 225]) {
		await page.goto(origin);
		await page.locator("nav button").nth(1).click();
		const all: string[] = [];
		const cards = page.locator(".grid article");
		const pages = Math.ceil(count / 20);
		if (!count)
			await expect(page.getByText("Tidak ada judul di sini")).toBeVisible();
		for (let n = 1; n <= pages; n++) {
			await expect(cards).toHaveCount(Math.min(20, count - all.length));
			if (pages > 1)
				await expect(page.locator("[aria-current=page]")).toHaveText(String(n));
			all.push(
				...(await cards.evaluateAll((rows) => rows.map((el) => el.dataset.id))),
			);
			if (n < pages)
				await page.getByLabel("Berikutnya", { exact: true }).click();
		}
		expect(all).toEqual(
			Array.from(
				{ length: count },
				(_, i) => "row" + String(i).padStart(3, "0"),
			),
		);
		expect(await page.locator(".pager").count()).toBe(Number(count > 20));
		console.log("total/pages/last", count, pages, await cards.count());
	}
});

test("whole-library search, filters, sort, keyboard paging and scroll restoration", async ({
	page,
}) => {
	await page.setViewportSize({ width: 2560, height: 1351 });
	await page.addInitScript(() => {
		localStorage.lang = "en";
	});
	const outside: string[] = [];
	await page.route("**/*", (route) => {
		if (
			route
				.request()
				.url()
				.startsWith(origin + "/")
		)
			return route.continue();
		outside.push("external");
		return route.abort();
	});
	const api = async () =>
		page.evaluate(async () => {
			const data = await (
				await fetch("/api", { headers: { "X-qrub": "1" } })
			).json();
			return JSON.stringify([
				data.history,
				data.books.map((b) => [b.id, b.position, b.activity]),
			]);
		});
	await page.goto(origin);
	await page.locator("nav button").nth(1).click();
	await page.locator(".grid").waitFor();
	const before = await api();
	const grid = page.locator(".grid"),
		range = page.locator(".range");
	await page.locator('.pager [aria-label="Page 12"]').press("Enter");
	await expect(range).toContainText("Page 12/12");
	await page.locator('.pager [aria-label="Page 1"]').click();
	await page.getByLabel("Next", { exact: true }).press("Enter");
	await expect(range).toContainText("21-40");
	const anchor = await page.evaluate(
		() =>
			document.querySelector(".range").getBoundingClientRect().top -
			document.querySelector(".top").getBoundingClientRect().bottom,
	);
	expect(anchor).toBeCloseTo(12, 0);
	await page.getByLabel("Position type").selectOption("Estimated");
	await expect(range).toContainText("Page 1/");
	await page.getByLabel("Next", { exact: true }).click();
	await page.getByLabel("Sort", { exact: true }).selectOption("Position");
	await expect(range).toContainText("Page 1/");
	await expect(grid.locator(".pos").first()).toContainText("205");
	await page.getByText("Clear filters", { exact: true }).click();
	await page.getByLabel("Sort", { exact: true }).selectOption("Alphabetical");
	await page.getByLabel("Next", { exact: true }).click();
	await page.getByRole("searchbox").fill("test-alias-224");
	await expect(grid.locator("article[data-id=test224]")).toHaveCount(1);
	expect(page.url()).toBe(origin + "/");
	await page.getByRole("searchbox").clear();
	await expect(range).toContainText("Page 1/");
	await page.locator("nav button").nth(1).click();
	await page.getByLabel("Browsing mode").selectOption("scroll");
	await page.evaluate(() => scrollTo(0, 2200));
	const green = page.locator('.book[title="Green Crimson Peak 84"]');
	// The new fixed media slots change the target's document position.
	await green.evaluate((el) =>
		scrollBy(0, el.getBoundingClientRect().top - 300),
	);
	for (const keyboard of [false, true]) {
		const box = await green.boundingBox();
		const y = () => page.evaluate(() => scrollY);
		const before = await y();
		if (keyboard) {
			await green.evaluate((el) => el.focus({ preventScroll: true }));
			await page.keyboard.press("Enter");
		} else await page.mouse.click(box.x + 70, box.y + 75);
		await page.getByRole("dialog").waitFor();
		await page.waitForTimeout(300);
		const during = await y();
		await page.keyboard.press("Escape");
		await expect(green).toBeFocused();
		await page.waitForTimeout(160);
		console.log(
			"scroll",
			keyboard ? "keyboard" : "mouse",
			before,
			during,
			await y(),
		);
		expect([during, await y()]).toEqual([before, before]);
	}
	expect(await api()).toEqual(before);
	expect(outside).toEqual([]);
});

test("focus follows visible rows without moving hit targets or document", async ({
	page,
}) => {
	// Keep this geometry fixture independent of quick saves made by previous tests.
	await page.route("**/api", async (route) => {
		const data = await (await route.fetch()).json();
		data.books = data.books.filter((b) => /^test\d+$/.test(b.id));
		await route.fulfill({ json: data });
	});
	await page.setViewportSize({ width: 1920, height: 1080 });
	await page.goto(origin);
	await page.locator("nav button").nth(1).click();
	const motion = async (value: string) => {
		await page
			.locator("nav:visible button, footer:visible button")
			.last()
			.click();
		if (await page.locator(".categories").isVisible())
			await page.locator(".categories button").nth(1).click();
		else await page.locator(".mobileCategories select").selectOption("1");
		await page.getByRole("radio", { name: value }).check();
		await page
			.locator("nav:visible button, footer:visible button")
			.nth(1)
			.click();
	};
	await expect(page.locator(".grid")).not.toHaveAttribute("data-focus", "on");
	const layout = () =>
		page.evaluate(() => [
			document.body.scrollHeight,
			scrollY,
			...[
				...document.querySelectorAll(
					".grid .book,.grid .caption,.grid .actions",
				),
			].flatMap((el) => {
				const b = el.getBoundingClientRect();
				return [b.x, b.y + scrollY, b.width, b.height];
			}),
		]);
	const active = () =>
		page
			.locator(".grid article[data-current]")
			.evaluateAll((rows) => rows.map((el) => el.dataset.id));
	const settle = () => page.waitForTimeout(420);
	const geometry = await layout();
	await motion("Ekspresif");
	await settle();
	const ids = await active();
	expect(ids.length).toBe(5);
	expect(await layout()).toEqual(geometry);
	const card = page.locator(".grid .jacket").first();
	const transform = () => card.evaluate((el) => getComputedStyle(el).transform);
	const first = await transform();
	await shot(page, "row-one");
	await page.evaluate(() => window.scrollTo(0, 410));
	await settle();
	const next = await active();
	expect(next).not.toEqual(ids);
	expect(await transform()).not.toBe(first);
	expect(await page.evaluate(() => scrollY)).toBe(410);
	const currentLayout = await layout();
	expect(currentLayout[0]).toBe(geometry[0]);
	expect(currentLayout.slice(2)).toEqual(geometry.slice(2));
	await shot(page, "row-two");
	await page.mouse.move(956, 362);
	await page.evaluate(() => {
		for (let y = 0; y < 3000; y += 230) scrollTo(0, y);
	});
	await settle();
	expect(
		await page.locator(".grid article").last().getAttribute("data-current"),
	).toBe("true");
	await page.setViewportSize({ width: 390, height: 844 });
	await page.evaluate(() => scrollTo(0, 0));
	await settle();
	expect((await active()).length).toBe(2);
	await page.emulateMedia({ reducedMotion: "reduce" });
	await settle();
	expect(await transform()).toBe("none");
	expect(
		await page
			.locator(".grid .jacket")
			.last()
			.evaluate((el) => getComputedStyle(el).transform),
	).toBe("none");
	await page.getByLabel("Mode jelajah").selectOption("scroll");
	await page.reload();
	await expect(page.locator(".grid article")).toHaveCount(225);
	await expect(page.locator(".grid")).toHaveAttribute("data-focus", "on");
	await page.getByTitle("List", { exact: true }).click();
	await expect(page.locator(".compact [data-current]")).toHaveCount(0);
	await expect(page.locator(".compact")).not.toHaveAttribute(
		"data-focus",
		"on",
	);
	await page.getByTitle("Gallery", { exact: true }).click();
	await motion("Mati");
	await page.reload();
	await expect(page.locator(".grid")).not.toHaveAttribute("data-focus", "on");
});

test("fixed slots for missing, pending, decoded, broken and sparse results", async ({
	page,
}) => {
	await page.setViewportSize({ width: 2560, height: 1351 });
	let release;
	const gate = new Promise((resolve) => (release = resolve));
	await page.route("**/media/*", async (r) => {
		await gate;
		return r.continue();
	});
	await page.goto(origin, { waitUntil: "domcontentloaded" });
	await page.locator("nav button").nth(1).click();
	const blue = page.locator('.grid .book[title="Blue Lantern"]');
	const east = page.locator('.grid .book[title="East Blue Lantern 112"]');
	const dimensions = (el) =>
		el.evaluate((e) => [
			e.closest("article").offsetHeight,
			e.offsetHeight,
			e.querySelector(".slot").offsetWidth,
			e.querySelector(".slot").offsetHeight,
		]);
	const a = await dimensions(blue),
		b = await dimensions(east);
	expect(a[3] / a[2]).toBeCloseTo(1.5, 2);
	await expect(blue.locator(".jacket")).toHaveAttribute(
		"data-state",
		"loading",
	);
	await expect(east.locator(".jacket")).toHaveAttribute(
		"data-state",
		"missing",
	);
	release();
	await expect(blue.locator(".jacket")).toHaveAttribute("data-state", "ready");
	expect(await dimensions(blue)).toEqual(a);
	await page.getByRole("searchbox").fill("East Blue Lantern 112");
	expect(await dimensions(east)).toEqual(b);
	console.log("East, before and after search", b, await dimensions(east));
	await page.route("**/media/*", (r) => r.abort());
	await page.reload({ waitUntil: "domcontentloaded" });
	await page.locator("nav button").nth(1).click();
	await expect(blue.locator(".jacket")).toHaveAttribute("data-state", "failed");
	expect(await dimensions(blue)).toEqual(a);
	await blue.click();
	await expect(page.locator(".artState")).toContainText("Gambar gagal dimuat");
	console.log("Blue, pending/loaded/broken", a);
});

test("page clamps on removal, edit and undo retain context", async ({
	page,
}) => {
	await page.route("**/api", async (r) => {
		if (r.request().method() === "POST") return r.continue();
		const s = await (await r.fetch()).json();
		s.books = s.books
			.filter((b) => !b.archived && /^test\d+$/.test(b.id))
			.slice(0, 21);
		s.books = s.books.filter((b) => b.id !== "test20" || !b.favorite);
		s.books.forEach((b, i) => {
			b.title = b.id === "test20" ? "ZZZ" : String(i);
		});
		await r.fulfill({ json: s });
	});
	await page.goto(origin);
	await page.locator("nav button").nth(1).click();
	await page.getByLabel("Berikutnya", { exact: true }).click();
	await expect(page.locator(".grid article")).toHaveCount(1);
	await page.locator(".grid .book").click();
	const position = page.getByLabel("Posisi baca", { exact: true });
	const old = await position.inputValue();
	await position.fill("7.5");
	await page.getByRole("button", { name: "Simpan 7.5" }).click();
	await page.getByText("Urungkan").click();
	await expect(position).toHaveValue(old);
	await page.keyboard.press("Escape");
	await expect(page.locator("[aria-current=page]")).toHaveText("2");
	await page.locator(".grid .floating button").first().click();
	await expect(page.locator(".grid article")).toHaveCount(20);
	await expect(page.locator(".pager")).toHaveCount(0);
});

test("touch paging, focus, density, review shortcut and valid reading labels", async ({
	browser,
}) => {
	const page = await browser.newPage({
		viewport: { width: 360, height: 800 },
		hasTouch: true,
	});
	await page.addInitScript(() => {
		localStorage.lang = "id";
	});
	await page.route("**/api", async (r) => {
		const data = await (await r.fetch()).json();
		data.books = Array.from({ length: 225 }, (_, i) => ({
			...data.books[0],
			id: "book" + i,
			title: "Synthetic " + String(i).padStart(3, "0"),
			position: i === 0 ? "0" : null,
			latest: i === 0 ? "0" : null,
			certainty: i === 0 ? "confirmed" : "unknown",
			status: i === 0 ? "Reading" : "Plan to Read",
			scope: "Test",
			latestScope: "Test",
			favorite: false,
			preferred: "read",
			last: null,
			resume: null,
			cover: { state: i === 2 ? "ambiguous" : "missing", locked: false },
			sources: [
				{
					id: "read",
					url:
						"https://example.org/" +
						(i === 2 ? "series/2" : i === 3 ? "read/47" : "chapter/1"),
					edition: "Test",
					kind: "page",
					number: null,
				},
			],
		}));
		await r.fulfill({ json: data });
	});
	await page.goto(origin);
	await page.locator("footer button").nth(1).tap();
	const cards = page.locator(".grid article");
	await expect(cards.first().locator(".pos")).toHaveText("Ch. 0");
	for (const [i, label] of [
		"Lanjut baca",
		"Mulai baca",
		"Buka seri",
		"Buka bacaan",
	].entries())
		await expect(cards.nth(i).locator(".resume")).toContainText(label);
	await cards.nth(2).locator(".changeArt").tap();
	await expect(page.locator(".artState")).toContainText("Tinjau kandidat");
	await page.keyboard.press("Escape");
	await page.locator("footer button").last().tap();
	await page.locator(".mobileCategories select").selectOption("1");
	await page.getByRole("radio", { name: "Ekspresif" }).tap();
	await page.locator("footer button").nth(1).tap();
	await page.locator('.pager [aria-label="Halaman 12"]').tap();
	await expect(cards).toHaveCount(5);
	await expect(page.locator("article[data-current]")).toHaveCount(2);
	await page.locator('.pager [aria-label="Halaman 1"]').tap();
	await page.getByLabel("Berikutnya", { exact: true }).tap();
	await page.getByLabel("Berikutnya", { exact: true }).tap();
	await page.getByLabel("Berikutnya", { exact: true }).tap();
	expect(
		await page.evaluate(() => document.documentElement.scrollWidth),
	).toBeLessThanOrEqual(360);
	await page.locator("footer button").last().tap();
	await page.getByRole("radio", { name: "Padat" }).tap();
	await page.locator("footer button").nth(1).tap();
	await expect(page.locator("article[data-current]")).toHaveCount(3);
	await page.close();
});

test("views and quick status keep the selected page and dialog anchor", async ({
	page,
}) => {
	await page.route("**/api", async (r) => {
		const data = await (await r.fetch()).json();
		for (const b of data.books) b.activity = 0;
		await r.fulfill({ json: data });
	});
	await page.goto(origin);
	await page.locator("nav button").nth(1).click();
	await page.locator(".range button").last().click();
	for (const title of ["Cards", "List", "Gallery"]) {
		await page.getByTitle(title, { exact: true }).click();
		await expect(page.locator(".range")).toContainText("21-40");
		const first = page.locator(".results .book").first();
		await first.press("Enter");
		await page.keyboard.press("Escape");
		await expect(first).toBeFocused();
	}
	await page.locator(".statuses button").nth(1).click();
	await expect(page.locator(".range")).toContainText("1-20");
	await page.locator("nav button").last().click();
	await page.locator(".categories button").nth(2).click();
	await page.getByRole("radio", { name: "2", exact: true }).check();
	await page.reload();
	await page.locator("nav button").first().click();
	await expect(page.locator(".shelf").last().locator("article")).toHaveCount(2);
});

test("RC2 direct progress, edit, undo and reversible Quick save", async ({
	page,
}) => {
	await page.addInitScript(() => {
		localStorage.lang = "en";
	});
	await page.goto(origin);
	const click = (name: string) =>
		page.getByRole("button", { name, exact: true }).first().click();
	await click("Library");
	await page.keyboard.press("/");
	const input = page.getByRole("searchbox");
	await expect(input).toBeFocused();
	await input.fill("test-alias-60");
	const n = page.locator("article .number").first();
	await expect(n).toHaveText(/60$/);
	await page.locator("article .step").last().dblclick();
	await expect(n).toHaveText(/61$/);
	await click("Undo");
	await expect(n).toHaveText(/60$/);
	await page.reload();
	await expect(input).toHaveValue("test-alias-60");
	await page.locator("article .step").first().click();
	await expect(n).toHaveText(/59$/);
	await page.locator("article .pos").first().click();
	await expect(page.locator("#position-input")).toBeFocused();
	await page.keyboard.press("Escape");
	await click("Quick save");
	await page.getByLabel("Title", { exact: true }).fill("RC2 archive check");
	await click("Save");
	await click("Undo · Archive");
	await click("Archive");
	await input.fill("RC2 archive check");
	await expect(page.locator("article .book").first()).toHaveAccessibleName(
		"RC2 archive check",
	);
});

test("Quick save refreshes the filtered results without leaving the current search", async ({
	page,
}) => {
	await page.addInitScript(() => {
		localStorage.lang = "en";
	});
	await page.goto(origin);
	const input = page.getByRole("searchbox");
	const button = (name: string) =>
		page.getByRole("button", { name, exact: true }).first();
	await input.fill("UAT series");
	await button("Hide caught up").click();
	await page.getByLabel("Sort", { exact: true }).selectOption("Distance");
	for (const title of ["UAT series blue", "Other new title"]) {
		await button("Quick save").click();
		await page.getByLabel("Title", { exact: true }).fill(title);
		await button("Save").click();
		await expect(page.getByRole("dialog")).toHaveCount(0);
		await expect(input).toHaveValue("UAT series");
		await expect(page.locator("nav .active")).toHaveAccessibleName("Library");
		await expect(button("Hide caught up")).toHaveAttribute(
			"aria-pressed",
			"true",
		);
		await expect(page.getByLabel("Sort", { exact: true })).toHaveValue(
			"Distance",
		);
		await expect(page.locator("article .book")).toHaveCount(1);
		await expect(button("UAT series blue")).toBeVisible();
	}
	await button("Undo · Archive").click();
	await expect(input).toHaveValue("UAT series");
	await expect(button("UAT series blue")).toBeVisible();
});
