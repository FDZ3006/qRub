// Use an intercepted origin and restart a disposable browser profile. No live Worker.
import { mkdtempSync } from "node:fs";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { build } from "vite";
import { fixture } from "../experiments/sync/fixture.ts";
import { stage, recover } from "../experiments/sync/recovery.ts";
import { replica } from "../experiments/sync/engine.ts";
import { confirm } from "../experiments/sync/controls.ts";
import { seed } from "./sync-fixture.mts";

const bundle = await build({
	logLevel: "error",
	configFile: false,
	publicDir: false,
	build: {
		write: false,
		lib: {
			entry: "experiments/sync/outbox.ts",
			formats: ["iife"],
			name: "syncLab",
		},
	},
});
const js = bundle[0].output[0].code;
const dir = mkdtempSync("/tmp/qrub-queue-");
const db = fixture(),
	actor = db.login("a".repeat(64));
const cursor = await stage(db, actor, seed(2, 1));
const client = replica(db, actor);
const { id, revision } = (await client.pull(null)).changes[0];
const scope = { owner: actor.owner, profile: "lab", epoch: cursor.epoch };
const op = {
	protocol: 1,
	id,
	revision,
	action: "edit",
	operation: crypto.randomUUID(),
	epoch: scope.epoch,
	patch: { position: "8", certainty: "confirmed" },
};
const start = async () => {
	const context = await chromium.launchPersistentContext(dir, {
		headless: true,
	});
	await context.route("**/*", (r) =>
		r.request().url() === "https://sync.invalid/"
			? r.fulfill({
					contentType: "text/html",
					body: "<!doctype html><title>Fixture</title>",
				})
			: r.abort(),
	);
	const page = await context.newPage();
	await page.goto("https://sync.invalid/");
	await page.addScriptTag({ content: js });
	await page.exposeFunction("send", async (expected: string, data: unknown) => {
		assert.equal(expected, actor.owner);
		return client.apply(data);
	});
	return { page, context };
};
let run = await start();
try {
	await run.page.evaluate(
		async ({ scope, op }) => {
			const queue = syncLab.outbox(scope);
			await queue.enqueue(op);
			await queue.enqueue({
				...op,
				operation: crypto.randomUUID(),
				revision: op.revision + 1,
				patch: { position: "2.5" },
			});
		},
		{ scope, op },
	);
	await run.context.close();
	run = await start();
	for (const key of ["profile", "owner", "epoch"]) {
		assert.equal(
			await run.page.evaluate((scope) => syncLab.outbox(scope).first(), {
				...scope,
				[key]: "other",
			}),
			undefined,
		);
	}
	assert.equal(
		await run.page
			.evaluate((scope) => syncLab.outbox(scope).first(), scope)
			.then((x) => x.op.operation),
		op.operation,
	);
	// The first mutation committed but the browser received no response.
	await assert.rejects(
		run.page.evaluate(
			(scope) =>
				syncLab.outbox(scope).flush(async (owner, op) => {
					await window.send(owner, op);
					throw Error("offline");
				}),
			scope,
		),
		/offline/,
	);
	await run.context.close();
	run = await start();
	await assert.rejects(
		run.page.evaluate(
			(scope) =>
				syncLab.outbox(scope).flush(async () => ({
					operation: "other",
					epoch: scope.epoch,
					seq: 999,
				})),
			scope,
		),
		/wrong receipt/,
	);
	const sent = await run.page.evaluate(
		(scope) =>
			Promise.all([1, 2].map(() => syncLab.outbox(scope).flush(window.send))),
		scope,
	);
	assert.deepEqual(sent.sort(), [0, 2]);
	const state = (await recover(db, actor)).state;
	assert.equal(state.history.length, 6);
	assert.equal(state.books[0].position, "2.5");
	const next = (await client.pull(null)).cursor;
	await run.page.evaluate(
		({ scope, op }) =>
			syncLab.outbox(scope).enqueue({
				...op,
				operation: crypto.randomUUID(),
				revision: op.revision + 2,
			}),
		{ scope, op },
	);
	await confirm(db, actor, next, "fresh", "RESET");
	await assert.rejects(
		run.page.evaluate(
			(scope) => syncLab.outbox(scope).flush(window.send),
			scope,
		),
		/resync/,
	);
	const newScope = { ...scope, epoch: (await client.pull(null)).cursor.epoch };
	assert.equal(
		await run.page.evaluate((scope) => syncLab.outbox(scope).first(), newScope),
		undefined,
	);
	assert.equal((await recover(db, actor)).state.books.length, 0);
	await run.page.evaluate(
		async ({ newScope, op }) => {
			await syncLab.outbox(newScope).enqueue({ ...op, epoch: newScope.epoch });
		},
		{ newScope, op },
	);
	await assert.rejects(
		run.page.evaluate(
			({ scope, newScope }) =>
				syncLab.outbox(scope).discardRetired({ ...newScope, owner: "wrong" }),
			{ scope, newScope },
		),
		/not retired/,
	);
	assert.ok(
		await run.page.evaluate((scope) => syncLab.outbox(scope).first(), scope),
	);
	await run.page.evaluate(
		({ scope, newScope }) => syncLab.outbox(scope).discardRetired(newScope),
		{ scope, newScope },
	);
	await run.context.close();
	run = await start();
	assert.equal(
		await run.page.evaluate((scope) => syncLab.outbox(scope).first(), scope),
		undefined,
	);
	assert.ok(
		await run.page.evaluate((scope) => syncLab.outbox(scope).first(), newScope),
	);
	await assert.rejects(
		run.page.evaluate(({ scope, op }) => syncLab.outbox(scope).enqueue(op), {
			scope,
			op,
		}),
		/retired queue/,
	);
	console.log(
		"PASS durable FIFO, account isolation, lost and invalid receipts, concurrent retries, stale reset and scoped offline cleanup",
	);
} finally {
	await run.context.close();
	db.db.close();
}
