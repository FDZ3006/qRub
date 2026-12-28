import { fixtureDB } from "./d1.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { gzipSync, gunzipSync } from "node:zlib";
import sharp from "sharp";
import { library } from "../beta/library.mjs";
import { initial, record } from "../src/state.ts";
import { blank } from "../src/domain.ts";
import { backup, putImage, type Library } from "../src/browserLibrary.ts";
import { fixture } from "../experiments/sync/fixture.ts";
import { replica } from "../experiments/sync/engine.ts";
import { root, stage, recover } from "../experiments/sync/recovery.ts";
import { confirm } from "../experiments/sync/controls.ts";

const owner = "a".repeat(64);
const sample = (): Library => {
	const state = initial();
	const b = blank("moon", "Glass Moon");
	b.aliases = ["달 🌙"];
	b.sources = [
		{
			id: "main",
			edition: "Original",
			name: "Source",
			url: "https://example.org/1",
			kind: "page",
			number: null,
		},
	];
	b.preferred = "main";
	b.favorite = true;
	b.position = "9.5";
	b.certainty = "confirmed";
	b.latest = "18";
	b.scope = "Original";
	b.observations = [
		{ label: "17", scope: "Original", date: "2026", link: null },
	];
	const other = blank("reef", "Blue Reef");
	other.archived = true;
	for (const book of [b, other]) {
		state.books.push(book);
		record(state, book, "add");
	}
	return { state, revision: 5, meta: {}, files: {} };
};

async function setup(source = sample()) {
	const db = fixture(),
		actor = db.login(owner),
		second = db.login(owner);
	const cursor = await stage(db, actor, source, { theme: "dark" });
	const one = replica(db, actor),
		two = replica(db, second);
	const edit = (id = "moon", position = "6") => ({
		protocol: 1,
		epoch: cursor.epoch,
		operation: crypto.randomUUID(),
		id,
		revision: 1,
		action: "edit",
		patch: { position, certainty: "confirmed" },
	});
	return { db, actor, second, one, two, cursor, edit };
}

test("different titles commute, same title conflicts, lost response replays once, correction and compact undo", async () => {
	const { db, actor, one, two, cursor, edit } = await setup();
	const op = edit();
	const [first] = await Promise.all([one.apply(op), two.apply(edit("reef"))]);
	assert.deepEqual(await two.apply(op), first);
	await assert.rejects(one.apply({ ...op, id: "reef" }), /operation reused/);
	await assert.rejects(two.apply(edit()), /conflict/);
	const page = await one.pull(cursor, 1);
	assert.equal(page.more, true);
	const next = await one.pull(page.cursor);
	assert.deepEqual(
		new Set([...page.changes, ...next.changes].map((c) => c.id)),
		new Set(["moon", "reef"]),
	);
	const { state } = await recover(db, actor);
	assert.equal(state.history.length, 4);
	assert.equal(state.books[0].position, "6");
	assert.equal(state.books[0].latest, "18");
	const event = state.history.find(
		(e) => e.book === "moon" && e.kind === "progress",
	)!;
	await two.apply({
		protocol: 1,
		epoch: op.epoch,
		operation: crypto.randomUUID(),
		id: op.id,
		revision: 2,
		action: "undo",
		event: event.id,
	});
	const after = await recover(db, actor);
	assert.equal(
		after.state.history.find((h) => h.id === event.id)?.undone,
		true,
	);
	assert.equal(after.state.books[0].position, "9.5");
	assert.deepEqual((await one.pull((await one.pull(null)).cursor)).changes, []);
	db.db.close();
});

test("a concurrent duplicate has one effect and a failed event rolls back its receipt, cursor and revision", async () => {
	const { db, actor, one, two, cursor, edit } = await setup();
	const op = edit();
	db.db.exec(
		"CREATE TRIGGER reject_log BEFORE INSERT ON events BEGIN SELECT RAISE(ABORT,'fixture failure'); END;",
	);
	await assert.rejects(one.apply(op), /fixture failure/);
	assert.equal((await root(db, actor)).seq, cursor.seq);
	assert.equal((await recover(db, actor)).state.books[0].position, "9.5");
	db.db.exec("DROP TRIGGER reject_log");
	const [a, b] = await Promise.all([one.apply(op), two.apply(op)]);
	assert.deepEqual(a, b);
	assert.equal((await recover(db, actor)).state.history.length, 3);
	const race = await Promise.allSettled([
		one.apply(edit("reef", "7")),
		two.apply(edit("reef", "8")),
	]);
	assert.equal(race.filter((r) => r.status === "fulfilled").length, 1);
	assert.match(
		race.find((r) => r.status === "rejected")!.reason.message,
		/conflict/,
	);
	db.db.close();
});

test("tombstones, cursor expiry, paged bootstrap and stale device cannot revive a series", async () => {
	const { db, actor, one, two, cursor, edit } = await setup();
	const add = {
		protocol: 1,
		operation: crypto.randomUUID(),
		epoch: cursor.epoch,
		action: "add",
		id: crypto.randomUUID(),
		revision: 0,
		title: "Star",
		url: "",
	};
	await one.apply(add);
	const start = await two.pull(cursor);
	const del = {
		protocol: 1,
		operation: crypto.randomUUID(),
		epoch: cursor.epoch,
		action: "delete",
		id: add.id,
		revision: 1,
	};
	await one.apply(del);
	await assert.rejects(
		two.apply({ ...add, operation: crypto.randomUUID() }),
		/conflict/,
	);
	await assert.rejects(two.apply(edit(add.id)), /conflict/);
	const removed = await two.pull(start.cursor);
	assert.deepEqual(removed.changes, [{ id: add.id, revision: 2, book: null }]);
	await one.apply(edit());
	await assert.rejects(
		two.apply({ ...del, id: "moon", operation: crypto.randomUUID() }),
		/conflict/,
	);
	db.db.exec("UPDATE roots SET floor=seq");
	await assert.rejects(two.pull(cursor), /resync/);
	let page = await one.pull(null, 1);
	const ids = [];
	for (;;) {
		ids.push(...page.changes.filter((r) => r.book).map((r) => r.id));
		if (!page.more) break;
		page = await one.pull(page.cursor, 1);
	}
	assert.deepEqual(ids.sort(), ["moon", "reef"]);
	assert.equal((await recover(db, actor)).state.books.length, 2);
	db.db.close();
});

test("server identity, epoch and protocol guard every write, including a queued edit from an old device", async () => {
	const { db, actor, one, cursor, edit } = await setup();
	const stranger = db.login("b".repeat(64));
	await stage(db, stranger, sample());
	await assert.rejects(replica(db, stranger).apply(edit()), /resync/);
	await assert.rejects(
		replica(db, { owner, session: stranger.session }).pull(null),
		/session/,
	);
	await assert.rejects(one.apply({ ...edit(), owner: stranger.owner }));
	await assert.rejects(one.apply({ ...edit(), protocol: 0 }));
	await assert.rejects(one.apply({ ...edit(), epoch: undefined }));
	await one.apply(edit());
	await assert.rejects(
		confirm(db, actor, cursor, "clear", "CLEAR"),
		/refresh preview/,
	);
	assert.equal((await recover(db, stranger)).state.books[0].position, "9.5");
	db.db.close();
});

for (const version of [1, 2] as const)
	test(`v${version} round trip includes non-contiguous history, referenced uploads and rollback to the old handler`, async () => {
		const source = sample();
		source.state.version = version;
		source.meta = {
			draft: null,
			receipt: "b".repeat(64),
			undo: [source.state.history[0].id],
		};
		source.state.unassigned = [{ A: "synthetic" }];
		const file = await sharp({
			create: { width: 36, height: 36, channels: 3, background: "orange" },
		})
			.webp()
			.toBuffer();
		const asset = putImage(source, file.toString("base64"));
		source.state.history[1].after.cover = {
			...source.state.books[0].cover,
			state: "manual",
			asset,
		};
		const { db, actor, one, cursor } = await setup(source);
		const output = await recover(db, actor);
		assert.deepEqual(output, source);
		const portable = JSON.parse(backup(output, "portable").text);
		assert.equal(portable.assets[asset], source.files[asset]);
		assert.deepEqual(JSON.parse(portable["library.json"]), source.state);
		const legacy = fixtureDB();
		const body = gzipSync(JSON.stringify(output)).toString("base64");
		const request = (method: string) =>
			new Request("https://fixture.invalid/library", {
				method,
				body: method === "PUT" ? body : undefined,
				headers: {
					origin: "https://fixture.invalid",
					"x-qrub-profile": owner,
					"x-revision": "new",
					"content-length": String(body.length),
				},
			});
		// An old client may not create a parallel library after cutover.
		assert.notEqual((await library(request("PUT"), db, owner, {})).status, 200);
		assert.equal(
			(await library(request("PUT"), legacy, owner, {})).status,
			200,
		);
		const old = await library(request("GET"), legacy, owner, {});
		assert.deepEqual(
			JSON.parse(
				gunzipSync(Buffer.from(await old.text(), "base64")).toString(),
			),
			source,
		);
		await one.apply({
			protocol: 1,
			operation: crypto.randomUUID(),
			epoch: cursor.epoch,
			action: "delete",
			id: "moon",
			revision: 1,
		});
		assert.deepEqual((await recover(db, actor)).files, {});
		db.db.close();
	});

for (const action of ["clear", "fresh"] as const)
	test(`${action} rotates the epoch, rejects stale writes and preserves the correct preferences`, async () => {
		const { db, actor, one, two, edit, cursor } = await setup();
		await assert.rejects(
			confirm(db, actor, cursor, action, ""),
			/confirmation/,
		);
		await confirm(
			db,
			actor,
			cursor,
			action,
			action === "clear" ? "CLEAR" : "RESET",
		);
		const row = await root(db, actor, true);
		assert.deepEqual(
			JSON.parse(String(row.preferences)),
			action === "clear" ? { theme: "dark" } : {},
		);
		assert.notEqual(row.epoch, cursor.epoch);
		assert.equal((await recover(db, actor)).state.books.length, 0);
		await assert.rejects(two.apply(edit()), /resync/);
		await assert.rejects(one.pull(cursor), /resync/);
		db.db.close();
	});

test("account deletion needs fresh proof, revokes every session and leaves the other account intact", async () => {
	const { db, actor, second, two, edit, cursor } = await setup();
	const other = db.login("b".repeat(64));
	await stage(db, other, sample());
	const proof = {
		...actor,
		epoch: cursor.epoch,
		purpose: "delete" as const,
		verifiedAt: Date.now(),
	};
	for (const invalid of [
		undefined,
		{ ...proof, verifiedAt: 0 },
		{ ...proof, session: second.session },
	]) {
		await assert.rejects(
			confirm(db, actor, cursor, "delete", "DELETE", invalid),
			/reauthenticate/,
		);
	}
	db.db.prepare("UPDATE accounts SET legacy=1 WHERE owner=?").run(owner);
	await assert.rejects(
		confirm(db, actor, cursor, "delete", "DELETE", proof),
		/legacy owner/,
	);
	db.db.prepare("UPDATE accounts SET legacy=0 WHERE owner=?").run(owner);
	await confirm(db, actor, cursor, "delete", "DELETE", proof);
	await assert.rejects(two.apply(edit()), /session/);
	for (const table of [
		"accounts",
		"sessions",
		"roots",
		"works",
		"events",
		"media",
		"refs",
		"receipts",
	])
		assert.equal(
			db.db
				.prepare(`SELECT count(*) AS n FROM ${table} WHERE owner=?`)
				.get(owner)?.n,
			0,
		);
	assert.equal((await recover(db, other)).state.books.length, 2);
	db.db.close();
});

test("old close checks and an already active snapshot cannot bypass the cutover boundary", async () => {
	const { db, actor } = await setup();
	assert.throws(
		() =>
			db.db
				.prepare(
					"DELETE FROM accounts WHERE owner=? AND legacy=0 AND NOT EXISTS(SELECT 1 FROM libraries WHERE owner=?)",
				)
				.run(owner, owner),
		/upgrade required/,
	);
	assert.equal((await recover(db, actor)).state.books.length, 2);
	const another = db.login("b".repeat(64));
	db.db
		.prepare("INSERT INTO libraries VALUES(?,?,?)")
		.run(another.owner, crypto.randomUUID(), "existing");
	await assert.rejects(stage(db, another, sample()));
	assert.equal(
		db.db
			.prepare("SELECT payload FROM libraries WHERE owner=?")
			.get(another.owner)?.payload,
		"existing",
	);
	const pending = sample();
	pending.meta = { pending: "synthetic" };
	await assert.rejects(stage(db, another, pending), /finish pending/);
	db.db.close();
});

test("shared uploads survive one deletion and disappear with the last reference", async () => {
	const source = sample();
	const hash = putImage(source, Buffer.alloc(260000, 55).toString("base64"));
	for (const b of source.state.books)
		b.cover = { ...b.cover, state: "manual", asset: hash };
	const { db, actor, one, cursor } = await setup(source);
	for (const id of ["moon", "reef"]) {
		await one.apply({
			action: "delete",
			id,
			revision: 1,
			protocol: 1,
			epoch: cursor.epoch,
			operation: crypto.randomUUID(),
		});
		assert.equal(
			(await recover(db, actor)).files[hash],
			id === "moon" ? source.files[hash] : undefined,
		);
	}
	db.db.close();
});
