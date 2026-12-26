import { readFileSync, statSync, existsSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { Store, personal, privateDir, sha, check } from "./state.ts";
import { stage, replace } from "./backup.ts";
process.umask(0o077);
try {
	const [file, confirm] = process.argv.slice(2);
	if (file === "--empty" && !existsSync(personal)) {
		new Store(personal, true).db.close();
	} else {
		check(/^qrub-(portable|json)-\d+\.json$/.test(file));
		const path = join(privateDir, "exports", file);
		check(realpathSync(path) === path && statSync(path).size <= 200e6);
		const store = new Store(personal);
		const data = readFileSync(path, "utf8");
		const next = await stage(store, data);
		const current = store.read();
		const old = sha(JSON.stringify(current));
		const proof = sha(old + sha(data));
		console.log({
			current: current.books.length,
			replacement: next.s.books.length,
			uploads: next.images.size,
		});
		if (confirm === "--replace=" + proof) replace(store, next, old);
		else console.log("Preview only. To replace append --replace=" + proof);
		store.db.close();
	}
} catch {
	console.error("Recovery stopped. Verify database and portable backup.");
	process.exitCode = 1;
}
