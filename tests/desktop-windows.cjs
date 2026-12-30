// Run with Windows Node 24 and this checkout's Windows executable. Only the test
// child inherits the disposable data location and loopback debugging options.
const { chromium } = require("@playwright/test");
const assert = require("node:assert/strict");
const { spawn, execFileSync } = require("node:child_process");
const {
	readFileSync,
	existsSync,
	renameSync,
	realpathSync,
} = require("node:fs");
const { join, dirname } = require("node:path");
const { setTimeout: sleep } = require("node:timers/promises");
const { randomUUID } = require("node:crypto");
assert.equal(process.platform, "win32");
const exe = realpathSync(process.argv[2]);
const id = randomUUID().replaceAll("-", "");
const root = join(require("node:os").tmpdir(), "qrub-alpha-tests", id);
assert(!existsSync(root));
let child, page, browser;
const events = [];
const active = () =>
	existsSync(join(root, "profiles/active"))
		? readFileSync(join(root, "profiles/active"), "utf8")
		: "primary";
const invoke = (op) =>
	page.evaluate(
		(op) => window.__TAURI__.core.invoke("desktop", { request: { op } }),
		op,
	);
const load = async () => JSON.parse(await invoke("load"));
const click = (name) =>
	page.getByRole("button", { name, exact: true }).first().click();

async function connect(previous) {
	const deadline = Date.now() + 25000;
	while (Date.now() < deadline) {
		await sleep(100);
		const key = active();
		const file = join(root, "view", key, "EBWebView/DevToolsActivePort");
		if (previous === key || !existsSync(file)) continue;
		let port;
		try {
			port = Number(readFileSync(file, "utf8").split("\n")[0]);
		} catch {
			continue;
		}
		if (!Number.isInteger(port) || !port) continue;
		try {
			browser = await chromium.connectOverCDP("http://127.0.0.1:" + port, {
				timeout: 2000,
			});
		} catch {
			continue;
		}
		const ctx = browser.contexts()[0];
		page =
			ctx.pages()[0] || (await ctx.waitForEvent("page", { timeout: 5000 }));
		page.setDefaultTimeout(10000);
		page.on("pageerror", (e) => events.push(String(e)));
		page.on("request", (r) => {
			if (!/^(https:\/\/(tauri|ipc)\.localhost\/|data:|blob:)/.test(r.url()))
				events.push(r.url());
		});
		await page
			.getByRole("button", { name: "Desktop", exact: true })
			.first()
			.waitFor();
		assert.equal(await invoke("profile"), key);
		return;
	}
	throw Error("The disposable WebView2 instance did not start.");
}
async function launch() {
	child = spawn(exe, [], {
		cwd: dirname(exe),
		stdio: "ignore",
		env: {
			...process.env,
			QRUB_TEST_ID: id,
			WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:
				"--remote-debugging-port=0 --remote-debugging-address=127.0.0.1 --disable-background-networking",
		},
	});
	await connect();
}
async function close() {
	if (!page || page.isClosed()) {
		if (child?.exitCode === null) child.kill();
		return;
	}
	const session = await browser.newBrowserCDPSession();
	const info = await session.send("SystemInfo.getProcessInfo");
	const pid = info.processInfo.find((i) => i.type === "browser").id;
	// Resolve the parent of this specific WebView2 process after a profile restart.
	execFileSync(
		"powershell.exe",
		[
			"-NoProfile",
			"-NonInteractive",
			"-Command",
			'$ErrorActionPreference="Stop";$a=Get-CimInstance Win32_Process -Filter "ProcessId=' +
				pid +
				'";$s=Get-Process -Id $a.ParentProcessId;if($s.Path -ne $env:QA_EXE -or !$s.CloseMainWindow()){throw "Unexpected test parent"};if(!$s.WaitForExit(10000)){throw "Window did not close"}',
		],
		{ env: { ...process.env, QA_EXE: exe } },
	);
}
async function switchProfile(fn) {
	const old = active();
	await fn().catch((e) => {
		if (!String(e).includes("closed")) throw e;
	});
	await connect(old);
}
async function benchmark(dir, count, beta) {
	await launch();
	const body = readFileSync(join(dir, count + ".json"), "utf8");
	const target = randomUUID().replaceAll("-", "");
	const beforeImport = Date.now();
	await page.evaluate(
		({ target, body }) =>
			window.__TAURI__.core.invoke("desktop", {
				request: { op: "create", id: target, body },
			}),
		{ target, body },
	);
	const imported = Date.now() - beforeImport;
	const t = Date.now();
	await switchProfile(() =>
		page.evaluate(
			(id) =>
				window.__TAURI__.core.invoke("desktop", {
					request: { op: "select", id },
				}),
			target,
		),
	);
	await click("Library");
	await page
		.getByText(/Sample [0-9]+/)
		.first()
		.waitFor({ timeout: 60000 });
	const opened = Date.now() - t;
	const session = await browser.newBrowserCDPSession();
	const info = await session.send("SystemInfo.getProcessInfo");
	const pid = info.processInfo.find((i) => i.type === "browser").id;
	function ram() {
		return JSON.parse(
			execFileSync(
				"powershell.exe",
				[
					"-NoProfile",
					"-NonInteractive",
					"-Command",
					'$id=(Get-CimInstance Win32_Process -Filter "ProcessId=' +
						pid +
						'").ParentProcessId;$p=Get-Process -Id $id; $v=Get-Process -Id ' +
						info.processInfo.map((x) => x.id).join(",") +
						" -ErrorAction SilentlyContinue; @($p.WorkingSet64,$p.PeakWorkingSet64,($v|Measure-Object WorkingSet64 -Maximum).Maximum,($v|Measure-Object PeakWorkingSet64 -Maximum).Maximum)|ConvertTo-Json",
				],
				{ encoding: "utf8" },
			),
		).map((n) => Math.round(n / 1048576));
	}
	const first = ram();
	const result = await page.evaluate(async (beta) => {
		const call = (op, args = {}) =>
			window.__TAURI__.core.invoke("desktop", { request: { op, ...args } });
		if (beta && !(await call("partitioned"))) throw Error("migration");
		const t = performance.now();
		const d = JSON.parse(await call(beta ? "index" : "load"));
		const loaded = performance.now();
		d.state.books[0].position = "17.5";
		d.state.books[0].certainty = "confirmed";
		d.revision++;
		if (beta) d.state.books = d.state.books.map((r, i) => (i ? r.id : r));
		const body = JSON.stringify(d);
		await call(beta ? "patch" : "save", { body });
		const saved = performance.now();
		const check = JSON.parse(await call(beta ? "index" : "load"));
		if (check.state.books[0].position !== "17.5") throw Error("position");
		if (beta && Object.values(check.files).some(Boolean))
			throw Error("asset payload");
		return {
			bytes: body.length,
			load: Math.round(loaded - t),
			save: Math.round(saved - loaded),
		};
	}, beta);
	const after = ram();
	await page.reload();
	await click("Library");
	await page
		.getByText(/Sample [0-9]+/)
		.first()
		.waitFor({ timeout: 60000 });
	await page.mouse.wheel(0, 1500);
	await sleep(1200);
	const final = ram();
	const recovery = await page.evaluate(
		async (id) => {
			const call = (op, args = {}) =>
				window.__TAURI__.core.invoke("desktop", { request: { op, ...args } });
			const a = performance.now();
			const body = await call("load");
			const revision = JSON.parse(body).revision;
			await call("backup", { body, manual: true });
			const b = performance.now();
			const copy = await call("snapshot", { revision });
			if (copy !== body) throw Error("backup mismatch");
			const fresh = JSON.parse(copy);
			fresh.revision = 1;
			await call("create", { id, body: JSON.stringify(fresh) });
			return {
				backup: Math.round(b - a),
				restore: Math.round(performance.now() - b),
			};
		},
		randomUUID().replaceAll("-", ""),
	);
	assert.equal((await invoke("profiles")).length, 3);
	console.log(
		JSON.stringify({
			count,
			beta,
			imported,
			opened,
			first,
			result,
			after,
			final,
			recovery,
		}),
	);
}
async function test() {
	await launch();
	await click("Quick save");
	await page.getByLabel("Title", { exact: true }).fill("Copper Rain");
	await click("Save");
	await click("Copper Rain");
	await page.getByLabel("Current position").fill("42.5");
	await click("Save 42.5");
	await page.getByText(/Saved/).first().waitFor();
	await page.keyboard.press("Escape");
	await click("Desktop");
	await click("Back up now");
	await page.getByText("Backup is up to date.", { exact: true }).waitFor();
	await page.evaluate(() => {
		localStorage.testProfile = "original";
	});
	await close();
	await launch();
	assert.equal((await load()).state.books[0].position, "42.5");
	await click("Desktop");
	await switchProfile(() => click("New empty profile"));
	assert.equal(await page.evaluate(() => localStorage.testProfile), undefined);
	assert.equal((await load()).state.books.length, 0);
	await click("Desktop");
	await switchProfile(() =>
		page.getByLabel("Profile", { exact: true }).selectOption("primary"),
	);
	assert.equal(await page.evaluate(() => localStorage.testProfile), "original");
	await close();
	const path = join(root, "profiles/primary/library.sqlite");
	renameSync(path, path + ".removed");
	await launch();
	await page
		.getByText(/Profile database missing/)
		.first()
		.waitFor();
	assert(!existsSync(path));
	await click("Preview restore");
	await switchProfile(() => click("Restore to new profile"));
	await close();
	await launch();
	assert.equal((await load()).state.books[0].position, "42.5");
	assert.equal((await invoke("profiles")).length, 3);
	assert.deepEqual(events, []);
	console.log(
		"Windows edit, backup, isolation, restart and missing database recovery passed.",
	);
}
// Use two synthetic portable exports of the same title, at 17.5 and 19.5.
async function transfer(first, second) {
	await launch();
	async function selectFile(path) {
		await click("Desktop");
		await click("Import & export");
		await page
			.locator('input[type=file][accept=".json"]')
			.last()
			.setInputFiles({
				name: "sample.json",
				mimeType: "application/json",
				buffer: readFileSync(path),
			});
	}
	await selectFile(first);
	await switchProfile(() => click("Open in new profile"));
	const previous = active();
	assert.equal((await load()).state.books[0].position, "17.5");
	const original = await load();
	await selectFile(second);
	const mode = () => page.getByLabel("Import action");
	assert.equal(await mode().inputValue(), "merge");
	await mode().selectOption("progress");
	await page.getByLabel(/17.5 → 19.5/).check();
	await click("Update progress only (1)");
	await mode().waitFor({ state: "hidden" });
	assert.equal(active(), previous);
	assert.equal((await load()).state.books[0].position, "19.5");
	await close();
	await launch();
	const merged = await load();
	assert.equal(merged.state.books[0].position, "19.5");
	assert.deepEqual(merged.files, original.files);
	for (const k of ["cover", "latest", "notes", "favorite"])
		assert.deepEqual(merged.state.books[0][k], original.state.books[0][k]);
	assert.deepEqual(merged.state.history.slice(1), original.state.history);
	await page.context().setOffline(true);
	await click("Library");
	await page.locator('img[src^="data:image/webp"]').first().waitFor();
	await page.context().setOffline(false);
	console.log(
		"In-place progress kept cover bytes, metadata and history after offline restart",
	);
	await page
		.locator(".actions .pos")
		.filter({ hasText: "Edit" })
		.first()
		.click();
	await page.locator("#position-input").waitFor();
	await page.keyboard.press("Escape");
	await selectFile(second);
	await page
		.getByText(/No eligible changes/)
		.first()
		.waitFor();
	await mode().selectOption("overwrite");
	assert(
		await page
			.getByRole("button", { name: "Replace current library", exact: true })
			.isDisabled(),
	);
	await page.getByLabel("Type REPLACE to confirm").fill("REPLACE");
	await click("Replace current library");
	await mode().waitFor({ state: "hidden" });
	assert.equal(active(), previous);
	const full = await load();
	assert.equal(full.state.books[0].position, "19.5");
	assert.equal(full.state.books[0].cover.state, "missing");
	assert.equal(full.state.books[0].latest, null);
	await click("Desktop");
	await click("Preview restore");
	await switchProfile(() => click("Restore to new profile"));
	assert.deepEqual((await load()).files, original.files);
	assert.equal((await load()).state.books[0].position, "19.5");
	await selectFile(first);
	await mode().selectOption("open");
	await switchProfile(() => click("Open in new profile"));
	const beforeCopy = active();
	await click("Library");
	await page.locator("article .book").first().click();
	await page.locator(".artState").click();
	await page.locator("input[accept^='image/jpeg']").setInputFiles({
		name: "local.webp",
		mimeType: "image/webp",
		buffer: Buffer.from(Object.values(original.files)[0], "base64"),
	});
	await page
		.getByText(/Saved · Cover/)
		.first()
		.waitFor();
	await page.keyboard.press("Escape");
	const uploaded = await load();
	assert(uploaded.state.books[0].cover.asset);

	await selectFile(second);
	await mode().selectOption("copy");
	await page.getByLabel(/17.5 → 19.5/).check();
	await switchProfile(() => click("Copy changes to new profile (1)"));
	assert.deepEqual((await load()).files, uploaded.files);
	assert.equal((await load()).state.books[0].position, "19.5");
	await click("Desktop");
	await switchProfile(() =>
		page.getByLabel("Profile", { exact: true }).selectOption(beforeCopy),
	);
	assert.equal((await load()).state.books[0].position, "17.5");
	await selectFile(second);
	await page.getByLabel(/17.5 → 19.5/).check();
	await click("Merge into current profile (1)");
	await mode().waitFor({ state: "hidden" });
	await close();
	await launch();
	assert.equal(active(), beforeCopy);
	assert.deepEqual(await load().then((d) => d.files), uploaded.files);
	assert.equal((await load()).state.books[0].position, "19.5");
	assert.deepEqual(events, []);
	console.log(
		"Windows replace, recovery, separate import, copy and merge passed",
	);
}
// Explicit opt-in only. Use a public title and artwork permitted for testing.
async function online(titleId) {
	assert.match(titleId, /^[a-f0-9-]{36}$/);
	await launch();
	page.setDefaultTimeout(25000);
	try {
		await click("Quick save");
		await page.getByLabel("Title", { exact: true }).fill("Test edition");
		await page
			.getByLabel("URL", { exact: true })
			.fill("https://mangadex.org/title/" + titleId);
		await click("Save");
		await click("Test edition");
		await page.getByLabel("Current position").fill("17.5");
		await click("Save 17.5");
		await page.getByText(/Saved/).first().waitFor();
		await page.keyboard.press("Escape");
		await click("Updates");
		await page.locator(".dexCheck summary").first().click();
		await click("Check MangaDex");
		await page.getByRole("button", { name: "Review update" }).waitFor();
		console.log(
			"Report",
			await page.locator(".dexCheck small").first().innerText(),
			await page.locator(".crossReport").first().innerText(),
		);
		await click("Review update");
		await click("Save selection (1)");
		await click("View library");
		const book = async () => (await load()).state.books[0];
		assert.equal((await book()).position, "17.5");
		await click("Test edition");
		await page.locator(".artState").click();
		const url = await page.getByLabel("HTTPS URL").inputValue();
		assert.match(url, /^https:\/\/uploads\.mangadex\.org\/covers\//);
		for (let i = 0; i < 2; i++) {
			page.once("dialog", (d) => d.accept());
			const revision = (await load()).revision;
			await page
				.getByRole("button", { name: /Save or refresh offline/ })
				.click();
			for (let j = 0; j < 60 && (await load()).revision === revision; j++)
				await sleep(250);
			assert((await book()).cover.asset);
			assert((await load()).revision > revision);
		}
		const asset = (await book()).cover.asset;
		await close();
		await launch();
		await page.context().setOffline(true);
		await click("Library");
		await page.locator('img[src^="data:image/webp"]').first().waitFor();
		assert.equal((await book()).cover.asset, asset);
		assert.equal((await book()).position, "17.5");
		assert.deepEqual(events, []);
		console.log(
			"Online check, review, offline cover, refresh and restart passed",
		);
	} catch (e) {
		console.error((await page.locator("body").innerText()).slice(-500));
		throw e;
	}
}

(process.argv[3] === "transfer"
	? transfer(process.argv[4], process.argv[5])
	: process.argv[3] === "online"
		? online(process.argv[4])
		: process.argv[3]
			? benchmark(process.argv[3], process.argv[4], process.argv[5] === "beta")
			: test()
)
	.finally(close)
	.catch((e) => {
		console.error(e);
		process.exitCode = 1;
	});
