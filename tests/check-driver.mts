// The isolated qRub document survives a popup close and an idle MV3 worker.
import { chromium } from "@playwright/test";
import {
	appendFileSync,
	cpSync,
	mkdtempSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import assert from "node:assert/strict";
import { preview } from "./entity-preview.mts";
const app = await preview();
const dir = mkdtempSync("/tmp/qrub-driver-"),
	ext = dir + "/extension";
cpSync("build/companion", ext, { recursive: true });
const manifest = JSON.parse(readFileSync(ext + "/manifest.json", "utf8"));
manifest.host_permissions = ["http://localhost/*", "https://reader.example/*"];
writeFileSync(ext + "/manifest.json", JSON.stringify(manifest));
writeFileSync(
	ext + "/beta.js",
	readFileSync(ext + "/beta.js", "utf8").replace(
		"http://localhost:4287",
		app.url,
	),
);
// Only this disposable extension has a mock provider, reinstalled on worker startup.
appendFileSync(
	ext + "/worker.js",
	`
const boot=crypto.randomUUID();
globalThis.fetch=async(url)=>{
 if(!url.startsWith("https://reader.example/manga/moon-"))throw Error("Unexpected lookup");
 const {seen=[]}=await chrome.storage.local.get("seen");
 await chrome.storage.local.set({seen:[...seen,{url,boot}]});
 return new Response('<a href="'+url+'/chapter/77">Chapter 77</a>',{headers:{"content-type":"text/html"}});
};
`,
);
const ctx = await chromium.launchPersistentContext(dir + "/profile", {
	executablePath: process.env.QRUB_TEST_CHROME,
	headless: true,
	args: [
		"--load-extension=" + ext,
		"--disable-extensions-except=" + ext,
		"--disable-background-networking",
		"--host-resolver-rules=MAP * ~NOTFOUND,EXCLUDE localhost",
	],
});
ctx.setDefaultTimeout(18000);
try {
	const worker =
		ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
	const url = new URL("index.html", worker.url()).href;
	const popup = await ctx.newPage(),
		web = await ctx.newPage();
	const click = (name: string) =>
		web.getByRole("button", { name, exact: true }).first().click();
	await web.goto(app.url);
	await click("Open test account");
	await click("Updates");
	await web.locator(".batchChecks > summary").click();
	await click("Check all");
	await click("Start checks");
	await popup.goto(url);
	await popup.getByRole("button", { name: "Check selected sites" }).click();
	await popup.getByText(/You can close this popup/).waitFor();
	await popup.close();
	await web.getByText("Review results (1)", { exact: true }).waitFor();
	const session = await ctx.newCDPSession(web);
	await session.send("ServiceWorker.enable");

	await session.send("ServiceWorker.stopAllWorkers");
	await click("Home");
	await click("Updates");

	await web.getByText("Review results (4)", { exact: true }).waitFor();
	const next = await ctx.newPage();
	await next.goto(url);
	const seen = await next.evaluate(
		async () => (await chrome.storage.local.get("seen")).seen,
	);
	assert.equal(seen.length, 4);
	assert.equal(new Set(seen.map((s) => s.url)).size, 4);
	assert.ok(new Set(seen.map((s) => s.boot)).size >= 2, JSON.stringify(seen));
	console.log("Popup closed, worker restarted, four unique requests completed");
	await next.close();
	await web.bringToFront();
	await web.getByLabel("Preferred language").selectOption("id");
	await click("Check all");
	await click("Start checks");
	await web.evaluate(() => {
		const start = Date.now();
		Date.now = () => start + 3601000;
	});
	await web.getByRole("button", { name: "Resume paused sites (4)" }).waitFor();
	assert.equal(await web.locator(".companionQueue").count(), 0);
	console.log("Expired queue released without contacting providers");
} finally {
	await ctx.close();
	app.close();
}
