// Run with Windows Node 24 and this checkout's Alpha executable. Only the test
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
		const port = Number(readFileSync(file, "utf8").split("\n")[0]);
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
test()
	.finally(close)
	.catch((e) => {
		console.error(e);
		process.exitCode = 1;
	});
