import { brandFiles } from "../src/branding.ts";
import { build } from "vite";
import { readdirSync, readFileSync } from "node:fs";
await build({ mode: "beta", build: { outDir: "dist/site" } });
await build({
	publicDir: false,
	build: {
		outDir: "dist/edge",
		target: "es2022",
		lib: {
			entry: "beta/worker.mjs",
			formats: ["es"],
			fileName: () => "worker.mjs",
		},
	},
});
for (const file of readdirSync("dist/site", { recursive: true })) {
	if (file === "assets" || Object.hasOwn(brandFiles, "/" + file)) continue;
	if (!/^(index\.html|assets\/[\w-]+\.(js|css))$/.test(file))
		throw Error("Unexpected asset");
	if (
		/localhost:4286|qrub-candidate-041|node:sqlite|node:fs|BEGIN PRIVATE KEY/.test(
			readFileSync("dist/site/" + file, "utf8"),
		)
	)
		throw Error("Local dependency in beta");
}

// Package only the fixed file list from the release-origin Companion build.
if (process.env.QRUB_BETA_ORIGIN) {
	await import("../companion/build.mjs");
	const { version } = JSON.parse(
		readFileSync("companion/manifest.json", "utf8"),
	);
	const { copyFileSync } = await import("node:fs");
	if (
		!readFileSync("build/companion/beta.js", "utf8").includes(
			JSON.stringify(process.env.QRUB_BETA_ORIGIN),
		)
	)
		throw Error("Wrong Companion origin");
	copyFileSync(
		"build/qRub-Companion-" + version + ".zip",
		"dist/site/qRub-Companion.zip",
	);
}
