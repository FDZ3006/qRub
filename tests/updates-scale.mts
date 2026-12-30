// Exercise the actual hosted review path with a disposable D1 fixture.
// Simulate the extension bridge and all provider responses on loopback.
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { preview } from "./entity-preview.mts";
import { seed } from "./sync-fixture.mts";
const source = seed(111, 0);
const sites = ["asurascans.com", "mangafire.to", "www.mgeko.cc", "v1.ikiru.ws"];
for (const [i, b] of source.state.books.entries()) {
	const s = b.sources[0];
	const host = sites[i < 88 ? 0 : i < 97 ? 1 : i < 98 ? 2 : 3];
	s.url =
		i < 33
			? "https://mangadex.org/title/" + crypto.randomUUID()
			: i === 110
				? "https://reader.example/account"
				: "https://" + host + (i < 88 ? "/comics/" : "/manga/") + "moon-" + i;
	s.edition = new URL(s.url).hostname;
}
const app = await preview(0, source);
const browser = await chromium.launch();
try {
	const p = await browser.newPage();
	p.setDefaultTimeout(12000);
	const click = (name: string) =>
		p.getByRole("button", { name, exact: true }).first().click();
	let direct = 0;
	await p.route("**/*", (r) => {
		const url = new URL(r.request().url());
		if (url.origin !== app.url) return r.abort();
		if (url.pathname !== "/mangadex") return r.continue();
		direct++;
		return r.fulfill({
			json: {
				latest: "37",
				latestUrl: "https://mangadex.org/chapter/" + crypto.randomUUID(),
			},
		});
	});
	await p.goto(app.url);
	await click("Open test account");
	await click("Updates");
	const batch = p.locator(".batchChecks");
	await batch.locator(":scope > summary").click();
	assert.match(await batch.innerText(), /110 \/ 111/);
	await click("Check all");
	await click("Start checks");
	const counts = await p.evaluate(async () => {
		const pull = (request) =>
			new Promise((resolve, reject) => {
				const id = crypto.randomUUID(),
					ticket = document.documentElement.dataset.qrub;
				const timer = setTimeout(() => reject(Error(request.op)), 10000);
				function receive(e) {
					if (e.detail.id === id) {
						clearTimeout(timer);
						document.removeEventListener("qrub-check-reply", receive);
						resolve(e.detail.result);
					}
				}
				document.addEventListener("qrub-check-reply", receive);
				document.dispatchEvent(
					new CustomEvent("qrub-check", { detail: { id, ticket, request } }),
				);
			});
		const { job, language, sites } = await pull({ op: "peek" });
		const counts = {};
		for (const { origin } of sites) {
			const meta = { job, language, origin };
			let n = 0;
			for (;;) {
				const next = await pull({ ...meta, op: "next" });
				n++;
				const data = origin.includes("asurascans")
					? { issue: "blocked" }
					: origin.includes("mangafire")
						? { issue: "unknown" }
						: { latest: "34", latestUrl: next.url + "/chapter/34" };
				const reply = await pull({ ...meta, ...next, op: "result", data });
				if (!reply.more) break;
			}
			counts[new URL(origin).hostname] = n;
		}
		return counts;
	});
	assert.deepEqual(
		sites.map((h) => counts[h]),
		[1, 9, 1, 12],
	);
	console.log("Asura paused after one block. Other hosts finished", counts);
	await batch
		.getByRole("button", { name: "Review results (46)" })
		.waitFor({ timeout: 155000 });
	await click("Review results (46)");
	await p.getByRole("button", { name: "Discard preview" }).waitFor();
	assert.equal(direct, 33);
	assert.match(await batch.textContent(), /56\/110/);
	console.log("111 sources, 54 paused, 46 proposals opened on hosted D1");
} finally {
	await browser.close();
	app.close();
}
