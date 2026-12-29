// Disposable, deterministic local WebP collection for the Windows benchmark.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { blank } from "../src/domain.ts";
import { initial, validate } from "../src/state.ts";
import { sha } from "../src/digest.ts";
import { setFixtureClock } from "./sync-fixture.mts";
setFixtureClock();
const state = initial(),
	files: Record<string, string> = {};
for (let n = 1; n <= 5000; n++) {
	const raw = await sharp({
		create: {
			width: 180,
			height: 270,
			channels: 3,
			background: { r: n % 256, g: n >> 8, b: 160 },
		},
	})
		.webp({ lossless: true })
		.toBuffer();
	const asset = sha(raw);
	files[asset] = raw.toString("base64");
	const book = blank(crypto.randomUUID(), "Sample " + n);
	book.cover = { state: "manual", asset, locked: true, next: 0, tries: 0 };
	state.books.push(book);
	if ([100, 500, 1000, 5000].includes(n)) {
		validate(state);
		writeFileSync(
			join(process.argv[2], n + ".json"),
			JSON.stringify({ state, files, meta: {}, revision: 1 }),
			{ flag: "wx" },
		);
	}
}

// More demanding comparison with 500 individually compressed noisy images.
const heavy = JSON.parse(
	readFileSync(join(process.argv[2], "500.json"), "utf8"),
);
heavy.files = {};
let seed = 77;
for (const book of heavy.state.books) {
	const pixels = Buffer.alloc(260 * 390 * 3);
	for (let i = 0; i < pixels.length; i++) {
		seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
		pixels[i] = seed >>> 24;
	}
	const bytes = await sharp(pixels, {
		raw: { width: 260, height: 390, channels: 3 },
	})
		.webp({ quality: 72 })
		.toBuffer();
	book.cover.asset = sha(bytes);
	heavy.files[book.cover.asset] = bytes.toString("base64");
}
writeFileSync(join(process.argv[2], "heavy.json"), JSON.stringify(heavy), {
	flag: "wx",
});
