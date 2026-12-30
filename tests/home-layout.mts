import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { preview } from "./entity-preview.mts";
import { seed, edit } from "./sync-fixture.mts";
import { mutate } from "../src/service.ts";
const browser = await chromium.launch();
try {
	for (const count of [0, 1, 2, 24]) {
		const source = seed(count, count > 2 ? 1 : 0);
		if (count) {
			mutate(
				{
					transaction: (f) => f(source.state),
					put: () => {
						throw Error();
					},
				},
				edit(source.state, 0),
			);
			const change = edit(source.state, 0);
			mutate(
				{
					transaction: (f) => f(source.state),
					put: () => {
						throw Error();
					},
				},
				{ ...change, patch: { ...change.patch, favorite: true } },
			);
		}
		const app = await preview(0, source);
		const p = await browser.newPage();
		p.setDefaultTimeout(5500);
		try {
			await p.goto(app.url);
			await p.getByRole("button", { name: "Open test account" }).click();
			await p
				.getByRole("button", { name: "Quick save", exact: true })
				.first()
				.waitFor();
			for (const width of [390, 960, 2560]) {
				await p.setViewportSize({ width, height: width === 2560 ? 1400 : 850 });
				if (count) {
					const section = p
						.locator("section.shelf")
						.filter({ has: p.locator(".spotlight") });
					await section.first().waitFor();
					const box = await section.evaluate((el) => {
						const heading = el
							.querySelector(".heading")!
							.getBoundingClientRect();
						const banner = el
							.querySelector(".spotlight")!
							.getBoundingClientRect();
						return {
							heading: heading.bottom,
							top: banner.top,
							width: banner.width,
							parent: el.clientWidth,
						};
					});
					assert.ok(
						box.heading <= box.top + 1 && box.width >= box.parent - 2,
						JSON.stringify(box),
					);
					if (count <= 2)
						assert.equal(await p.locator(".shelf .spotlight.solo").count(), 1);
				}
				assert.ok(
					await p.evaluate(
						() => document.documentElement.scrollWidth <= innerWidth + 1,
					),
				);
				if (process.env.QRUB_SHOTS)
					await p.screenshot({
						path:
							process.env.QRUB_SHOTS + "/home-" + count + "-" + width + ".png",
					});
			}
		} finally {
			await p.close();
			app.close();
		}
	}
	console.log(
		"Home layouts passed at 390, 960 and 2560 pixels for 0, 1, 2 and 24 titles",
	);
} finally {
	await browser.close();
}
