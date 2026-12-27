import { existsSync, lstatSync, realpathSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { serve } from "./http.ts";
import { candidateRoot as root, check, Store } from "./state.ts";

process.umask(0o077);
try {
	check(
		process.env.QRUB_CANDIDATE_LAUNCHER === "1" && realpathSync(root) === root,
	);
	const create = !existsSync(join(root, "library.sqlite"));
	check(!create || process.env.QRUB_REQUIRE_EXISTING !== "1");
	const files = readdirSync(root);
	check(!create || !files.length);
	for (const f of files) {
		const stat = lstatSync(join(root, f));
		check(!stat.isSymbolicLink() && (stat.isDirectory() || stat.nlink === 1));
	}
	const app = serve(new Store(root, create), 4286);
	app.on("listening", () =>
		console.log("qRub candidate http://localhost:4286"),
	);
	app.on("error", () => {
		console.error("Candidate port unavailable");
		process.exit(1);
	});
	for (const sig of ["SIGTERM", "SIGINT"]) process.on(sig, () => app.close());
} catch {
	console.error("Cannot open isolated candidate. Check setup.");
	process.exitCode = 1;
}
