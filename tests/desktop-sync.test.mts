import { test } from "node:test";
import assert from "node:assert/strict";
import { blank } from "../src/domain.ts";
import {
	OfflineQueue,
	share,
	preview,
	pairing,
} from "../experiments/sync/desktop.ts";
import { usage, prepareSnapshot } from "../src/snapshot.ts";
const first = blank(crypto.randomUUID(), "Test");
first.notes = "private";
first.cover.asset = "local";
const row = share(first);
const base = { profile: "profile", account: "owner", revision: 1, rows: [row] };
const local = { ...base, rows: [{ ...row, favorite: true }] };
test("desktop selective preview isolates accounts and resolves no conflict silently", () => {
	assert(!JSON.stringify(row).includes("private"));
	assert(!JSON.stringify(row).includes("local"));
	assert.throws(
		() => preview(base, local, { ...base, account: "guest" }),
		/identity/,
	);
	assert.throws(
		() => preview(base, local, { ...base, profile: "other" }),
		/identity/,
	);
	assert.deepEqual(
		preview(base, local, { ...base, rows: [{ ...row, title: "Different" }] })
			.conflicts,
		[row.id],
	);
	assert.deepEqual(preview(base, local, { ...base, rows: [] }).conflicts, [
		row.id,
	]);
	assert.throws(
		() =>
			share({
				...first,
				cover: { ...first.cover, ref: "https://example.org/a?token=private" },
			}),
		/privateLink/,
	);
	assert.throws(() => usage(24000001), /snapshotSize/);
	assert.throws(() => usage(5000000, 1200001), /snapshotSize/);
});
test("offline proposal requires current review, backup and matching delivery receipt", async () => {
	const q = new OfflineQueue();
	q.enqueue(base, local);
	const review = q.review(base);
	assert.deepEqual(review.proposal.rows, local.rows);
	let backed = false;
	const send = async ({ id }) => {
		assert(backed);
		return id;
	};
	const backup = async () => {
		backed = true;
	};
	await assert.rejects(
		q.flush({ ...base, revision: 2 }, review, backup, send),
		/review/,
	);
	await assert.rejects(
		q.flush(
			base,
			review,
			async () => {
				throw Error("disk");
			},
			send,
		),
		/disk/,
	);
	await assert.rejects(
		q.flush(base, review, backup, async () => {
			throw Error("offline");
		}),
		/offline/,
	);
	assert.deepEqual(q.review(base), review);
	await q.flush(base, review, backup, send);
	assert.throws(() => q.review(base), /empty/);
});

test("simulated browser pairing binds one profile and confirmed account once", () => {
	const origin = "https://qrub.example";
	const pending = pairing(base.profile, origin, 0);
	assert(!pending.url.includes(base.profile));
	const state = new URL(pending.url).searchParams.get("state")!;
	const proof = { origin, state, account: base.account };
	assert.throws(
		() =>
			pending.confirm({ ...proof, origin: "https://wrong.example" }, base, 1),
		/destination/,
	);
	assert.throws(
		() => pending.confirm({ ...proof, state: "wrong" }, base, 1),
		/destination/,
	);
	assert.throws(
		() => pending.confirm({ ...proof, account: "other" }, base, 1),
		/identity/,
	);
	assert.throws(
		() => pending.confirm(proof, { ...base, profile: "other" }, 1),
		/identity/,
	);
	assert.deepEqual(pending.confirm(proof, base, 1), {
		profile: base.profile,
		account: base.account,
	});
	assert.throws(() => pending.confirm(proof, base, 2), /expired/);
	assert.throws(
		() => pairing(base.profile, origin, 0).confirm(proof, base, 120000),
		/expired/,
	);
});

test("selective snapshot with 5,000 synthetic sources fits both wire limits", async () => {
	const rows = Array.from({ length: 5000 }, (_, i) => {
		const id = crypto.randomUUID();
		const b = blank(id, "Series " + i);
		b.sources.push({
			id: crypto.randomUUID(),
			url: "https://example.org/title/" + id,
			name: "Test",
			edition: "en",
			kind: "series",
			number: null,
		});
		b.cover.ref = "https://example.org/art/" + id + ".jpg";
		return share(b);
	});
	const text = JSON.stringify({ ...base, rows });
	const snapshot = await prepareSnapshot(text);
	assert(snapshot.percent < 100);
	console.log(
		"Selective sample bytes (JSON, gzip)",
		Buffer.byteLength(text),
		Buffer.from(snapshot.body, "base64").length,
	);
});

test("portable progress review requires matching IDs, editions and explicit choices", async () => {
	const { progressChanges, mergeProgress } = await import(
		"../src/sync/progress.ts"
	);
	const { seed } = await import("./sync-fixture.mts");
	const original = seed(8, 1).state;
	const file = structuredClone(original);
	for (const b of file.books) {
		b.position = "19.5";
		b.notes = "private";
		b.favorite = true;
	}
	const [a, b, c, d, e, f, g, h] = file.books;
	b.scope = "other";
	c.sources[0].url = "https://example.com/other";
	d.certainty = "review";
	e.position = "0";
	f.archived = true;
	g.id = "different";
	assert.deepEqual(
		progressChanges(original, file).map((r) => r.id),
		[a.id, h.id],
	);
	assert.throws(() => mergeProgress(original, file, [a.id, b.id]), /conflict/);
	assert.throws(() => mergeProgress(original, file, [a.id, a.id]), /conflict/);
	for (const certainty of ["review", "estimated", "unknown"]) {
		const uncertain = structuredClone(original);
		uncertain.books[0].certainty = certainty;
		assert.throws(() => mergeProgress(uncertain, file, [a.id]), /conflict/);
	}
	const before = structuredClone(original);
	mergeProgress(original, file, [a.id]);
	assert.equal(original.books[0].position, "19.5");
	assert.equal(original.books[0].notes, before.books[0].notes);
	assert.equal(original.books[0].favorite, false);
	assert.deepEqual(original.books.slice(1), before.books.slice(1));
	assert.equal(original.history.length, before.history.length + 1);
	assert.deepEqual(
		progressChanges(original, file).map((r) => r.id),
		[h.id],
	);
});

test("SQLite journal replays the same approved write after restart and lost acknowledgement", async () => {
	const { DatabaseSync } = await import("node:sqlite");
	const { mkdtempSync, rmSync } = await import("node:fs");
	const { tmpdir } = await import("node:os");
	const { join } = await import("node:path");
	const dir = mkdtempSync(join(tmpdir(), "qrub-queue-"));
	const path = join(dir, "test.sqlite");
	let db = new DatabaseSync(path);
	try {
		db.exec(
			"CREATE TABLE queue (pending TEXT); INSERT INTO queue VALUES (NULL)",
		);
		const journal = {
			owner: base,
			read: () => db.prepare("SELECT pending FROM queue").get().pending,
			replace: (before, after) =>
				db
					.prepare("UPDATE queue SET pending = ? WHERE pending IS ?")
					.run(after, before).changes === 1,
		};
		const q = new OfflineQueue(journal);
		q.enqueue(base, local);
		const stale = new OfflineQueue(journal);
		const review = q.review(base);
		const receipt = new Map();
		let revision = 1;
		const server = async (req) => {
			if (receipt.has(req.id)) {
				assert.deepEqual(req, receipt.get(req.id));
				return req.id;
			}
			assert.equal(req.proposal.revision, revision);
			revision++;
			receipt.set(req.id, req);
			throw Error("lost");
		};
		await assert.rejects(q.retry(base, server), /unapproved/);
		await assert.rejects(
			q.flush(base, review, async () => {}, server),
			/lost/,
		);
		await assert.rejects(
			stale.flush(base, review, async () => {}, server),
			/stale/,
		);
		db.close();
		db = new DatabaseSync(path);
		assert.throws(
			() =>
				new OfflineQueue({ ...journal, owner: { ...base, account: "other" } }),
			/identity/,
		);
		const resumed = new OfflineQueue(journal);
		const newer = { ...base, revision };
		await assert.rejects(
			resumed.flush(newer, resumed.review(newer), async () => {}, server),
			/receipt/,
		);
		await assert.rejects(
			resumed.retry({ ...base, profile: "other" }, server),
			/identity/,
		);
		await assert.rejects(
			resumed.retry(base, async () => "different"),
			/ack/,
		);
		assert(journal.read());
		resumed.disconnect();
		await assert.rejects(resumed.retry(base, server), /disconnected/);
		await new OfflineQueue(journal).retry(base, server);
		assert.equal(revision, 2);
		assert.equal(journal.read(), null);
		await assert.rejects(q.retry(base, server), /stale/);
	} finally {
		db.close();
		rmSync(dir, { recursive: true });
	}
});

test("disconnect during backup never sends the proposal", async () => {
	const q = new OfflineQueue();
	q.enqueue(base, local);
	await assert.rejects(
		q.flush(
			base,
			q.review(base),
			async () => q.disconnect(),
			async () => assert.fail(),
		),
		/disconnected/,
	);
});

test("profile merge offers non-destructive fields, blocks ambiguity and is repeatable", async () => {
	const { seed } = await import("./sync-fixture.mts");
	const { applyImport, planImport } = await import("../src/sync/merge.ts");
	const { validate } = await import("../src/state.ts");
	const local = seed(3, 1),
		incoming = structuredClone(local);
	const [a, b, c] = incoming.state.books;
	const original = local.state.books[0];
	original.notes = "Keep";
	original.cover.locked = true;
	a.notes = "Other";
	a.position = "19.5";
	a.latest = "33.1";
	a.latestScope = a.scope;
	a.favorite = true;
	a.cover.asset = "a".repeat(64);
	b.archived = true;
	c.sources[0].edition = "other";
	const add = seed(4, 1).state.books.find((b) => b.title === "Glass Moon 3")!;
	add.cover.asset = "b".repeat(64);
	incoming.state.books.push(add);
	const duplicate = structuredClone(a);
	duplicate.id = crypto.randomUUID();
	incoming.state.books.push(duplicate);
	const plan = planImport(local, incoming);
	assert.deepEqual(
		plan.offers.map((o) => o.field),
		["position", "favorite", "latest", "add"],
	);
	assert.deepEqual(
		plan.skipped.map((o) => o.reason),
		["conflict", "protected", "identity", "duplicate"],
	);
	for (const ids of [[0, 0], [10], [0.5], []])
		assert.throws(() => applyImport(local, incoming, ids, false), /conflict/);
	assert.throws(() => applyImport(local, incoming, [1], true), /conflict/);
	assert.throws(
		() => applyImport(structuredClone(local), incoming, [3], false),
		/missingAsset/,
	);
	incoming.files[add.cover.asset] = "synthetic";
	applyImport(local, incoming, [0, 1, 2, 3], false);
	validate(local.state);
	assert.equal(local.files[add.cover.asset], "synthetic");
	assert.equal(original.notes, "Keep");
	assert.equal(original.position, "19.5");
	assert.equal(original.cover.asset, undefined);
	assert.equal(original.latest, "33.1");
	assert.equal(planImport(local, incoming).offers.length, 0);
});
