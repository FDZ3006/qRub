import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import sharp from "sharp";
import worker from "../beta/worker.mjs";
import { migrate, latestRollback } from "../beta/migrate.mts";
import { drain, erase, reserve } from "../beta/lifecycle.mjs";
import { fixtureDB } from "./d1.mjs";
import { seed } from "./sync-fixture.mts";
import { rollback } from "./pilot-rollback.mts";
import { recover, root } from "../src/sync/recovery.ts";
import { Draft, Review } from "../src/sync/draft.ts";
import { prepareSnapshot } from "../src/snapshot.ts";

const origin = "https://fixture.invalid";
function start() {
	const db = fixtureDB();
	db.db.exec(readFileSync("beta/entities.sql", "utf8"));
	const env = {
		BETA_ORIGIN: origin,
		DB: db,
		AUTH_MODE: "google",
		ENTITY_SYNC: "enabled",
		GOOGLE_CLIENT_ID: "test",
		GOOGLE_CLIENT_SECRET: "test",
	};
	function device(letter: string) {
		const sid = letter.repeat(43),
			owner = letter.repeat(64);
		const session = createHash("sha256").update(sid).digest("base64url");
		db.db
			.prepare("INSERT INTO accounts VALUES(?,?,?)")
			.run(owner, letter, letter === "a" ? 1 : 0);
		db.db
			.prepare("INSERT INTO sessions VALUES(?,?,?,?)")
			.run(session, owner, Date.now(), Date.now());
		const identity = { owner, session };
		const call = async (
			input?: unknown,
			path = "/entities",
			profile = owner,
			method = input ? "POST" : "GET",
		) => {
			const body = JSON.stringify(input);
			return worker.fetch(
				new Request(origin + path, {
					method,
					body,
					headers: {
						cookie: "__Host-qrub=" + sid,
						origin,
						"x-qrub-profile": profile,
						"content-type": "application/json",
						"content-length": String(Buffer.byteLength(body ?? "")),
					},
				}),
				env,
			);
		};
		const read = () => recover(db, identity);
		const head = () => root(db, identity);
		const op = async (message: object, intake = false) => {
			const { epoch, seq } = await head();
			return {
				protocol: 1,
				action: "change",
				operation: crypto.randomUUID(),
				epoch,
				seq,
				intake,
				message: { ...message, generation: (await read()).state.generation },
			};
		};
		return { identity, call, read, head, op };
	}
	return { db, a: device("a"), b: device("b") };
}
test("migrate a frozen snapshot, resume after interruption, block mixed writers and roll back the latest state", async () => {
	const { db, a, b } = start();
	const source = seed(67, 5),
		{ body } = await prepareSnapshot(JSON.stringify(source));
	db.db
		.prepare("INSERT INTO libraries VALUES(?,?,?)")
		.run(a.identity.owner, crypto.randomUUID(), body);
	await assert.rejects(
		migrate(db, a.identity, rollback, (n) => {
			if (n === 2) throw Error("interrupted");
		}),
		/interrupted/,
	);
	assert.throws(() => db.db.exec("DELETE FROM libraries"), /frozen/);
	assert.throws(
		() => db.db.exec("UPDATE libraries SET revision='different'"),
		/upgrade/,
	);
	await assert.rejects(a.read());
	const { epoch } = await migrate(db, a.identity, rollback);
	assert.deepEqual(await a.read(), source);
	for (const method of ["GET", "DELETE", "PUT"])
		assert.equal(
			(await a.call(undefined, "/library", a.identity.owner, method)).status,
			409,
		);
	assert.equal((await a.call({}, "/account/close")).status, 403);
	assert.equal(
		(await b.call(undefined, "/entities", a.identity.owner)).status,
		403,
	);
	const book = source.state.books[0];
	const op = {
		epoch,
		operation: crypto.randomUUID(),
		action: "edit",
		protocol: 1,
		id: book.id,
		revision: book.revision,
		patch: { position: "0.5", certainty: "confirmed" },
	};
	assert.ok(JSON.stringify(op).length < 5000);
	assert.equal((await a.call(op)).status, 200);
	assert.equal((await a.call(op)).status, 200);
	assert.equal((await a.call({ ...op, patch: { position: "5" } })).status, 409);
	const latest = await latestRollback(db, a.identity, rollback);
	const state = JSON.parse(
		gunzipSync(Buffer.from(latest.payload, "base64")).toString(),
	).state;
	assert.equal(state.books[0].position, "0.5");
	assert.equal(state.history.length, source.state.history.length + 1);
	const undo = await a.op({
		action: "undo",
		id: book.id,
		revision: book.revision + 1,
		event: state.history[0].id,
	});
	assert.equal((await a.call(undo)).status, 200);
	assert.equal((await a.read()).state.books[0].position, book.position);
	db.db.close();
});
test("bulk additions, uploads, intake review, undo and deletion survive account reconstruction", async () => {
	const { db, a } = start();
	assert.equal(
		(await a.call({ action: "enable", source: seed(1, 1) })).status,
		200,
	);
	const change = async (message: object, intake = false) => {
		const op = await a.op(message, intake);
		const r = await a.call(op);
		assert.equal(r.status, 200, JSON.stringify(message).slice(0, 48));
		assert.deepEqual(await (await a.call(op)).json(), await r.json());
		return a.read();
	};
	const added = await change({
		action: "bulk",
		rows: [
			{ title: "A", url: "" },
			{ title: "B", url: "" },
		],
	});
	assert.deepEqual(
		added.state.books.map((b) => b.title),
		["B", "A", "Glass Moon 0"],
	);
	const { id, revision } = added.state.books[0];
	const cover = await sharp({
		create: { width: 64, height: 64, channels: 3, background: "green" },
	})
		.webp()
		.toBuffer();
	const upload = await change({
		action: "cover",
		id,
		revision,
		data: cover.toString("base64"),
	});
	assert.equal(Object.values(upload.files)[0], cover.toString("base64"));
	const preview = await change(
		{
			op: "preview",
			data: {
				format: "qrub-1",
				profile: "local",
				queue: [],
				inbox: [],
				books: [
					{
						id: "foo",
						via: "paste",
						title: "A new one",
						url: "https://example.org/book",
						anchors: [],
						links: [],
					},
				],
			},
		},
		true,
	);
	const report = (copy: typeof preview) => new Review(new Draft(copy)).review();
	assert.equal(report(preview).rows[0].kind, "new");
	const imported = await change(
		{ op: "apply", token: report(preview).token },
		true,
	);
	assert.equal(imported.state.books.length, 4);
	const undone = await change(
		{ op: "undo", token: report(imported).token },
		true,
	);
	assert.equal(undone.state.books.length, 3);
	const deleted = await change({
		action: "delete-series",
		confirm: true,
		rows: [{ id, revision: revision + 1 }],
	});
	assert.deepEqual(deleted.files, {});
	assert.equal(deleted.state.books.length, 2);
	await rollback(deleted);
	db.db.close();
});
test("shared reservations, retired epochs, stale previews, expiry, purpose and revocation fail closed", async () => {
	const { db, a, b } = start();
	for (const d of [a, b])
		assert.equal(
			(await d.call({ action: "enable", source: seed(2, 1) })).status,
			200,
		);
	const h = await a.head(),
		tag = h.epoch + "." + h.seq;
	const close = { action: "delete", tag, phrase: "DELETE" };
	const proof = (session: string, expires: number) =>
		db.db
			.prepare("INSERT OR REPLACE INTO delete_proofs VALUES(?,?,?)")
			.run(session, tag, expires);
	assert.equal((await a.call(close)).status, 409);
	proof(b.identity.session, Date.now() + 60000);
	assert.equal((await a.call(close)).status, 409);
	proof(a.identity.session, 0);
	assert.equal((await a.call(close)).status, 409);
	proof(a.identity.session, Date.now() + 60000);
	assert.equal((await a.call({ ...close, tag: tag + "1" })).status, 409);
	const stale = await a.op({
		action: "add",
		title: "Should stay absent",
		url: "",
	});
	await erase(db, a.identity, { action: "clear", tag, phrase: "CLEAR" });
	assert.equal(await drain(db, a.identity.owner, 1), false);
	assert.equal((await a.call(stale)).status, 409);
	assert.equal((await a.read()).state.books.length, 0);
	assert.equal((await b.read()).state.books.length, 2);
	assert.equal((await a.call(close)).status, 409);
	db.db.exec("UPDATE allowance SET reserved=40000");
	for (const d of [a, b])
		assert.throws(() => db.batch([reserve(db, 1, d.identity)]));
	db.db.exec("UPDATE sessions SET touched=0");
	assert.equal((await a.call(stale)).status, 403);
	assert.throws(() => db.batch([reserve(db, 1, b.identity, true)]));
	db.db.close();
});

test("an isolated restore cannot reopen removed data or reuse old sessions", async () => {
	const { verifyRecovery } = await import("../beta/migrate.mts");
	const live = start(),
		backup = start();
	await verifyRecovery(live.db, backup.db);
	assert.equal(
		backup.db.db.prepare("SELECT count(*) n FROM sessions").get()?.n,
		0,
	);
	const { a, db } = live;
	await a.call({ action: "enable", source: seed(2, 1) });
	await assert.rejects(verifyRecovery(db, backup.db), /revisions differ/);
	const h = await a.head(),
		tag = h.epoch + "." + h.seq;
	db.db
		.prepare("INSERT INTO delete_proofs VALUES(?,?,?)")
		.run(a.identity.session, tag, Date.now() + 60000);
	assert.equal(
		(await a.call({ action: "delete", phrase: "DELETE", tag })).status,
		200,
	);
	await assert.rejects(verifyRecovery(db, backup.db), /retired account/);
	db.db.close();
	backup.db.db.close();
});

test("appearance rejects source grants, stale writers and previous library epochs", async () => {
	const { a, b, db } = start();
	for (const device of [a, b])
		assert.equal(
			(await device.call({ action: "enable", source: seed(1, 1) })).status,
			200,
		);
	const { epoch, seq } = await a.head();
	const value = {
		lang: "id",
		theme: "dark",
		view: "List",
		motion: "subtle",
		layout: {
			order: ["Favorites", "Continue reading", "Library"],
			hidden: [],
			limit: 4,
			wide: false,
			density: "Compact",
		},
	};
	const write = { action: "preferences", value, epoch, previous: "{}" };
	assert.equal(
		(await a.call({ ...write, value: { ...value, covers: true } })).status,
		400,
	);
	assert.equal((await a.call(write)).status, 200);
	assert.equal((await a.call(write)).status, 409);
	assert.equal((await b.call(write)).status, 409);
	const read = async (device: typeof a) =>
		JSON.parse((await (await device.call()).json()).preferences);
	assert.deepEqual(await read(a), value);
	assert.deepEqual(await read(b), {});
	assert.equal((await a.head()).seq, seq);
	assert.equal(
		(await a.call({ action: "fresh", phrase: "RESET", tag: epoch + "." + seq }))
			.status,
		200,
	);
	assert.equal((await a.call(write)).status, 409);
	assert.deepEqual(await read(a), {});
	db.db.close();
});
