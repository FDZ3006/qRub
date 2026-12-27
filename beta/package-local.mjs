// Package the browser preview only. Build without a release origin.
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { brandFiles } from "../src/branding.ts";

const { version } = JSON.parse(readFileSync("companion/manifest.json"));
const base = "dist/site/";
const site = readdirSync(base, { recursive: true }).filter(
	(p) => p !== "assets",
);
if (
	process.env.QRUB_BETA_ORIGIN ||
	!site.includes("index.html") ||
	!site.every(
		(p) =>
			Object.hasOwn(brandFiles, "/" + p) ||
			/^(index\.html|assets\/[\w-]+\.(js|css))$/.test(p),
	)
)
	throw Error("Run npm run beta without QRUB_BETA_ORIGIN first");
const files = [
	"beta/preview.mjs",
	"src/branding.ts",
	"docs/LOCAL.md",
	...site.map((p) => base + p),
];
execFileSync("python3", [
	"-c",
	`
import pathlib, sys, zipfile
with zipfile.ZipFile(sys.argv[1],"w") as z:
 def add(name, data):
  z.writestr(zipfile.ZipInfo(name),data,compress_type=zipfile.ZIP_DEFLATED)
 for name in sorted(sys.argv[2:]):
  p = pathlib.Path(name)
  if p.resolve() != pathlib.Path.cwd()/p: raise ValueError(name)
  add("README.md" if name=="docs/LOCAL.md" else name,p.read_bytes())
 for lib in ["lucide-react","react","react-dom","scheduler","zod","@noble/hashes"]:
  add("licenses/"+lib+".txt",pathlib.Path("node_modules",lib,"LICENSE").read_bytes())
`,
	"dist/qRub-Local-" + version + ".zip",
	...files,
]);
