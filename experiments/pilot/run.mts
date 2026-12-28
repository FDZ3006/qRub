// Run from the repository root. Never read bindings or credentials from a project.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { build } from "vite";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { metered } from "./meter.mjs";
import { seed } from "../../tests/sync-fixture.mts";
import { rollback } from "../../tests/pilot-rollback.mts";
import { fixture } from "../sync/fixture.ts";
import { recover, root, stage } from "../../src/sync/recovery.ts";
import { rehearse } from "../sync/pilot.ts";
import { confirm } from "../sync/controls.ts";
import { replica } from "../../src/sync/engine.ts";

const bundle = await build({
	configFile: false,
	publicDir: false,
	logLevel: "error",
	build: {
		write: false,
		lib: { entry: "experiments/pilot/worker.mjs", formats: ["es"] },
		rolldownOptions: { external: ["cloudflare:workers"] },
	},
});
const options = convertV4MiniflareOptions({
	host: "127.0.0.1",
	modules: true,
	script: bundle[0].output[0].code,
	compatibilityDate: "2026-06-01",
	d1Databases: ["DB"],
	d1Persist: false,
	cf: false,
	telemetry: { enabled: false },
});
const mf = new Miniflare(options);
const actor = { owner: "a".repeat(64), session: "first" };
const other = { owner: "b".repeat(64), session: "other" };
const diff = (after, before) =>
	Object.fromEntries(
		["queries", "read", "written", "size"].map((k) => [
			k,
			after[k] - before[k],
		]),
	);
const cpu = (start) => {
	const { user, system } = process.threadCpuUsage(start);
	return (user + system) / 1000;
};
try {
	const binding = await mf.getD1Database("DB");
	const worker = await mf.getWorker();
	for (const file of [
		"beta/schema.sql",
		"beta/auth.sql",
		"experiments/sync/schema.sql",
	]) {
		// Keep trigger bodies intact. The lab DDL uses a single statement per trigger.
		const sql = readFileSync(file, "utf8").replace(/^--.*$/gm, "");
		for (const part of sql.split(/;\s*(?=CREATE|$)/).filter((s) => s.trim()))
			await binding.prepare(part.trim()).run();
	}
	for (const { owner, session } of [actor, other]) {
		await binding
			.prepare("INSERT INTO accounts VALUES(?,?,0)")
			.bind(owner, owner)
			.run();
		await binding
			.prepare("INSERT INTO sessions VALUES(?,?,1,1)")
			.bind(session, owner)
			.run();
	}
	const extraIndex = process.argv.includes("--extra-index");
	if (extraIndex)
		await binding
			.prepare("CREATE INDEX event_sequence ON events(owner,seq)")
			.run();
	const { db, totals } = metered(binding);
	const sample = seed(3, 2);
	await rehearse(db, other, sample, rollback);
	const input = seed(67, 100);
	const base = { ...totals };
	const pages = [];
	const start = process.threadCpuUsage();
	await assert.rejects(
		rehearse(db, actor, input, rollback, (r) => {
			pages.push(r);
			if (r.page === 3) throw Error("interrupted");
		}),
		/interrupted/,
	);
	await assert.rejects(replica(db, actor).pull(null), /session/);
	let cursor = await rehearse(db, actor, input, rollback, (r) => pages.push(r));
	assert.deepEqual(
		pages.map((x) => x.page),
		pages.map((_, i) => i + 1),
	);
	const loading = {
		...diff(totals, base),
		pages: pages.length,
		peakBytes: Math.max(...pages.map((r) => r.bytes)),
		driverCpuMs: cpu(start),
	};
	const client = replica(db, actor);
	const times = [];
	// Individual calls can be below the resolution of the thread CPU clock.
	// Time groups of 67 operations with a separate in-process SQLite replica.
	const local = fixture();
	if (extraIndex)
		local.db.exec("CREATE INDEX event_sequence ON events(owner,seq)");
	const localActor = local.login(actor.owner);
	let localCursor = await stage(local, localActor, input);
	const offline = replica(local, localActor);
	const thread = [];
	for (let round = 0; round < 12; round++) {
		const tick = process.threadCpuUsage();
		for (const b of input.state.books) {
			const command = JSON.stringify({
				protocol: 1,
				operation: crypto.randomUUID(),
				id: b.id,
				revision: b.revision + round,
				epoch: localCursor.epoch,
				action: "edit",
				patch: { position: String(80 + round), certainty: "confirmed" },
			});
			const receipt = await offline.apply(JSON.parse(command));
			const pulled = await offline.pull(localCursor);
			localCursor = pulled.cursor;
			assert.ok(JSON.stringify({ receipt, pulled }).length);
		}
		if (round >= 2) thread.push(cpu(tick) / input.state.books.length);
	}
	local.db.close();
	let first = null,
		retry = null;
	for (let i = 0; i < 32; i++) {
		const { id, revision } = input.state.books[i];
		const op = {
			protocol: 1,
			operation: crypto.randomUUID(),
			id,
			revision,
			epoch: cursor.epoch,
			action: "edit",
			patch: { position: "80", certainty: "confirmed" },
		};
		const body = JSON.stringify(op);
		const t = performance.now();
		const result = JSON.parse(await worker.progress(body, cursor));
		if (i >= 2) times.push(performance.now() - t);
		assert.equal(result.apply.written, extraIndex ? 6 : 5);
		assert.equal(result.pull.changes.length, 1);
		assert.equal(result.pull.changes[0].book.position, "80");
		if (i === 0) {
			first = {
				apply: result.apply,
				pull: diff(result.totals, result.apply),
				body: Buffer.byteLength(body),
			};
			const replay = JSON.parse(await worker.progress(body, cursor));
			assert.deepEqual(replay.receipt, result.receipt);
			assert.equal(replay.apply.written, 0);
			retry = replay.apply;
		}
		totals.size = result.totals.size;
		cursor = result.pull.cursor;
	}
	const before = { ...totals };
	const current = await recover(db, actor);
	const download = diff(totals, before);
	assert.ok(
		download.read < 8000 && loading.written <= (extraIndex ? 14000 : 7200),
	);
	assert.equal(current.state.history.length, input.state.history.length + 32);
	await rollback(current);
	const preReset = { ...totals };
	await confirm(db, actor, cursor, "fresh", "RESET");
	const reset = diff(totals, preReset);
	await assert.rejects(client.pull(cursor), /resync/);
	assert.equal((await recover(db, actor)).state.books.length, 0);
	assert.deepEqual(await recover(db, other), sample);
	const { epoch, seq } = await root(db, other);
	const preDelete = { ...totals };
	await confirm(db, other, { epoch, seq }, "delete", "DELETE", {
		...other,
		epoch,
		purpose: "delete",
		verifiedAt: Date.now(),
	});
	const deletion = diff(totals, preDelete);
	await assert.rejects(root(db, other), /session/);
	thread.sort((a, b) => a - b);
	times.sort((a, b) => a - b);
	console.log(
		JSON.stringify(
			{
				extraIndex,
				loading,
				first,
				retry,
				download,
				reset,
				deletion,
				nodeThreadCpuMs: {
					medianGroupMean: (thread[4] + thread[5]) / 2,
					slowestGroupMean: thread[9],
				},
				localRoundTripMs: { p50: times[14], p95: times[28] },
			},
			null,
			2,
		),
	);
} finally {
	await mf.dispose();
}
