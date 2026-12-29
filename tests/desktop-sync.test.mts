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
