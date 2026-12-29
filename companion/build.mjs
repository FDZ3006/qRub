import { build } from "vite";
import { readFileSync, writeFileSync, mkdirSync, realpathSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { execFileSync } from "node:child_process";

import { resolve } from "node:path";
const dir = resolve("build/companion");
mkdirSync(dir, { recursive: true });
if (realpathSync(dir) !== dir) throw Error("Unexpected output");
const files = [
	"manifest.json",
	"index.html",
	"style.css",
	"ui.js",
	"beta.js",
	"worker.js",
	"reader.js",
	"import.js",
	"cards.js",
	"updates.js",
	"providers.js",
	"transfer.js",
	"deleteDialog.js",
	"icon.png",
	"qrub.svg",
];
const bundle = await build({
	logLevel: "error",
	publicDir: false,
	build: {
		write: false,
		target: "es2022",
		lib: { entry: "companion/providers.js", formats: ["es"] },
	},
});
const { output: chunks } = Array.isArray(bundle) ? bundle[0] : bundle;
if (chunks.length !== 1 || chunks[0].type !== "chunk")
	throw Error("Unexpected parser output");
const manifest = JSON.parse(readFileSync("companion/manifest.json"));
for (const name of files) {
	const bytes =
		name === "providers.js"
			? chunks[0].code
			: name === "icon.png"
				? readFileSync("public/icon128.png")
				: name === "qrub.svg"
					? readFileSync("public/qrub.svg")
					: name === "deleteDialog.js"
						? stripTypeScriptTypes(readFileSync("src/deleteDialog.ts", "utf8"))
						: name === "transfer.js"
							? stripTypeScriptTypes(readFileSync("src/transfer.ts", "utf8"))
							: readFileSync("companion/" + name);
	let output = bytes;
	if (
		name === "beta.js" &&
		process.env.QRUB_PREVIEW_PORT === "4396" &&
		!process.env.QRUB_BETA_ORIGIN
	)
		output = bytes
			.toString()
			.replace("http://localhost:4287", "http://localhost:4396");
	if (name === "beta.js" && process.env.QRUB_BETA_ORIGIN) {
		const origin = new URL(process.env.QRUB_BETA_ORIGIN);
		if (
			origin.protocol !== "https:" ||
			origin.origin !== process.env.QRUB_BETA_ORIGIN ||
			origin.port
		)
			throw Error("Invalid release origin");
		output = bytes.toString().replace("http://localhost:4287", origin.origin);
	}
	writeFileSync(dir + "/" + name, output);
}
const licenses = ["htmlparser2", "entities"].map(
	(name) =>
		name + "\n" + readFileSync("node_modules/" + name + "/LICENSE", "utf8"),
);
licenses.unshift(
	readFileSync("LICENSE", "utf8") +
		"\nRequired Notice: Copyright 2026 Zafran (https://github.com/FDZ3006/qRub)",
);
writeFileSync(dir + "/LICENSES.txt", licenses.join("\n\n"));
files.push("LICENSES.txt");
execFileSync("python3", [
	"-c",
	`
import sys,zipfile
with zipfile.ZipFile(sys.argv[1],"w") as archive:
 for name in sorted(sys.argv[2:]):
  archive.writestr(zipfile.ZipInfo(name),open("build/companion/"+name,"rb").read(),compress_type=zipfile.ZIP_DEFLATED)
`,
	"build/qRub-Companion-" + manifest.version + ".zip",
	...files,
]);
