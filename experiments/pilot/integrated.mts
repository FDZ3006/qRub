import { migrate, latestRollback } from "../../beta/migrate.mts";
import { prepareSnapshot } from "../../src/snapshot.ts";
import { rollback } from "../../tests/pilot-rollback.mts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { seed } from "../../tests/sync-fixture.mts";

const origin = "https://synthetic.invalid";
const mf = new Miniflare(
	convertV4MiniflareOptions({
		host: "127.0.0.1",
		modules: true,
		script: readFileSync("dist/edge/worker.mjs", "utf8"),
		compatibilityDate: "2026-06-01",
		d1Databases: ["DB"],
		d1Persist: false,
		cf: false,
		telemetry: { enabled: false },
		bindings: {
			BETA_ORIGIN: origin,
			AUTH_MODE: "google",
			ENTITY_SYNC: "enabled",
			GOOGLE_CLIENT_ID: "test",
			GOOGLE_CLIENT_SECRET: "test",
		},
	}),
);
try {
	const db = await mf.getD1Database("DB");
	for (const file of [
		"beta/schema.sql",
		"beta/auth.sql",
		"beta/entities.sql",
	]) {
		const sql = readFileSync(file, "utf8").replace(/^--.*$/gm, "");
		for (const part of sql.split(/;\s*(?=CREATE|$)/).filter((s) => s.trim()))
			await db.prepare(part.trim()).run();
	}
	const owner = "a".repeat(64),
		sid = "a".repeat(43);
	await db
		.prepare("INSERT INTO accounts VALUES(?,?,1)")
		.bind(owner, "synthetic")
		.run();
	await db
		.prepare("INSERT INTO sessions VALUES(?,?,?,?)")
		.bind(
			createHash("sha256").update(sid).digest("base64url"),
			owner,
			Date.now(),
			Date.now(),
		)
		.run();
	async function call(op?: object, path = "/entities") {
		const body = JSON.stringify(op);
		const response = await mf.dispatchFetch(origin + path, {
			method: body ? "POST" : "GET",
			body,
			headers: {
				origin,
				cookie: "__Host-qrub=" + sid,
				"x-qrub-profile": owner,
				"content-type": "application/json",
			},
		});
		assert.equal(response.status, 200, op?.action ?? path);
		return response.json();
	}
	const source = seed(67, 2);
	const { epoch, seq } = await call({ action: "enable", source });
	const b = source.state.books[0];
	const op = {
		action: "edit",
		protocol: 1,
		operation: crypto.randomUUID(),
		epoch,
		id: b.id,
		revision: b.revision,
		patch: { position: "1" },
	};
	const ack = await call(op);
	assert.deepEqual(await call(op), ack);
	const page = await call(
		undefined,
		"/entities?table=events&key=&n=-1&since=" +
			seq +
			"&tag=" +
			epoch +
			"." +
			ack.seq,
	);
	assert.equal(page.length, 1);
	const add = await call({
		action: "change",
		protocol: 1,
		epoch,
		seq: ack.seq,
		operation: crypto.randomUUID(),
		message: {
			action: "add",
			title: "New",
			url: "",
			generation: source.state.generation,
		},
	});
	assert.equal((await call()).titles, 68);
	await call({ action: "fresh", phrase: "RESET", tag: epoch + "." + add.seq });
	assert.equal((await call()).titles, 0);
	const other = { owner: "b".repeat(64), session: "second" };
	await db
		.prepare("INSERT INTO accounts VALUES(?,?,0)")
		.bind(other.owner, "second")
		.run();
	await db
		.prepare("INSERT INTO sessions VALUES(?,?,?,?)")
		.bind(other.session, other.owner, Date.now(), Date.now())
		.run();
	const snapshot = await prepareSnapshot(JSON.stringify(seed(67, 5)));
	await db
		.prepare("INSERT INTO libraries VALUES(?,?,?)")
		.bind(other.owner, crypto.randomUUID(), snapshot.body)
		.run();
	const h = await migrate(db, other, rollback);
	const copy = await latestRollback(db, other, rollback);
	assert.equal(copy.tag, h.epoch + "." + h.seq);
	console.log("Bundled Worker, local D1, migration and rollback passed.");
} finally {
	await mf.dispose();
}
