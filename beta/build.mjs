import { build } from "vite";
import { readdirSync, readFileSync } from "node:fs";
await build({ mode: "beta", publicDir: false, build: { outDir: "dist/site" } });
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
	if (file === "assets") continue;
	if (!/^(index\.html|assets\/[\w-]+\.(js|css))$/.test(file))
		throw Error("Unexpected asset");
	if (
		/localhost:4286|qrub-candidate-041|node:sqlite|node:fs|BEGIN PRIVATE KEY/.test(
			readFileSync("dist/site/" + file, "utf8"),
		)
	)
		throw Error("Local dependency in beta");
}
