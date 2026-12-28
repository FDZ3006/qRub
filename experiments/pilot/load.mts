// Synthetic daily workload. No real authentication, browser state or network.
import assert from "node:assert/strict";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { readFileSync } from "node:fs";
import { within } from "../../beta/auth.mjs";
import { seed } from "../../tests/sync-fixture.mts";
import { rollback } from "../../tests/pilot-rollback.mts";
import { fixture } from "../sync/fixture.ts";
import { replica } from "../../src/sync/engine.ts";
import { recover, stage } from "../../src/sync/recovery.ts";
import { metered } from "./meter.mjs";

// Measure both the first and subsequent writes to the existing two rate buckets.
// The simulator gets only the limits table and its index from the auth schema.
const mf = new Miniflare(
	convertV4MiniflareOptions({
		host: "127.0.0.1",
		modules: true,
		script: "export default {fetch(){return new Response(null,{status:404})}}",
		d1Databases: ["DB"],
		d1Persist: false,
		cf: false,
		telemetry: { enabled: false },
	}),
);
try {
	const binding = await mf.getD1Database("DB");
	for (const sql of readFileSync("beta/auth.sql", "utf8")
		.split(";")
		.filter((s) => /CREATE (TABLE|INDEX).*\blimits\b/.test(s)))
		await binding.prepare(sql).run();
	const rates = [];
	for (let i = 0; i < 2; i++) {
		const { db, totals } = metered(binding);
		assert.ok(await within(db, "writes-day", 6000, 86400000));
		assert.ok(await within(db, "write:synthetic", 30));
		rates.push(totals.written);
	}
	console.log("Rate bucket row writes (initial, repeat)", rates);
} finally {
	await mf.dispose();
}

// Deliberately use the same book and operation IDs across every tenant.
const db = fixture();
try {
	const source = seed(67, 1);
	const users = await Promise.all(
		Array.from({ length: 20 }, async (_, i) => {
			const owner = i.toString(16).padStart(64, "0");
			const actor = db.login(owner);
			return {
				actor,
				client: replica(db, actor),
				cursor: await stage(db, actor, source),
			};
		}),
	);
	const operations = Array.from({ length: 300 }, () => crypto.randomUUID());
	for (let n = 0; n < operations.length; n++) {
		const book = source.state.books[n % 67];
		await Promise.all(
			users.map(async (user, i) => {
				const command = {
					protocol: 1,
					epoch: user.cursor.epoch,
					id: book.id,
					revision: book.revision + Math.floor(n / 67),
					operation: operations[n],
					action: "edit",
					patch: { position: String(1000 * i + n + 2), certainty: "confirmed" },
				};
				const receipt = await user.client.apply(command);
				if (n % 10 === 0)
					assert.deepEqual(await user.client.apply(command), receipt);
				const page = await user.client.pull(user.cursor);
				assert.equal(page.changes.length, 1);
				assert.equal(page.changes[0].book?.position, command.patch.position);
				user.cursor = page.cursor;
			}),
		);
	}
	for (const [i, user] of users.entries()) {
		const copy = await recover(db, user.actor);
		assert.equal(copy.state.history.length, source.state.history.length + 300);
		assert.equal(copy.state.books.length, 67);
		for (const [k, b] of copy.state.books.entries()) {
			const last = k + 67 * Math.floor((299 - k) / 67);
			assert.equal(b.position, String(i * 1000 + last + 2));
		}
		await rollback(copy);
	}
	assert.equal(
		db.db.prepare("SELECT count(*) AS n FROM receipts").get()?.n,
		6000,
	);
	console.log(
		"PASS 20 owners, 6000 edits, 600 duplicate deliveries, 20 old-format round trips",
	);
} finally {
	db.db.close();
}
