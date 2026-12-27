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
	"transfer.js",
	"deleteDialog.js",
	"icon.png",
	"qrub.svg",
];
const manifest = JSON.parse(readFileSync("companion/manifest.json"));
for (const name of files) {
	const bytes =
		name === "icon.png"
			? readFileSync("public/icon128.png")
			: name === "qrub.svg"
				? readFileSync("public/qrub.svg")
				: name === "deleteDialog.js"
					? stripTypeScriptTypes(readFileSync("src/deleteDialog.ts", "utf8"))
					: name === "transfer.js"
						? stripTypeScriptTypes(readFileSync("src/transfer.ts", "utf8"))
						: readFileSync("companion/" + name);
	let output = bytes;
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
