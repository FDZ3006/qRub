import assert from "node:assert/strict";
import test from "node:test";
import { randomBytes } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { limits, prepareSnapshot, usage } from "../src/snapshot.ts";
import { account } from "../src/cloud.ts";

test("each snapshot budget accepts the boundary and rejects one extra byte", () => {
	for (const [index, limit] of Object.values(limits).entries()) {
		const measure = (delta: number) => {
			const sizes = [0, 0, 0];
			sizes[index] = limit + delta;
			return usage(sizes[0], sizes[1], sizes[2]);
		};
		assert.equal(measure(-1), 99);
		assert.equal(measure(0), 100);
		assert.throws(() => measure(1), /snapshotSize/);
	}
	assert.equal(usage(0, 1_020_000), 85);
});

test("preflight counts UTF-8 including covers and uploads exactly the measured bytes", async (t) => {
	const text = JSON.stringify({ title: "달 🌖", files: { cover: "UklGRg==" } });
	const { body } = await prepareSnapshot(text);
	assert.equal(gunzipSync(Buffer.from(body, "base64")).toString(), text);
	const send = t.mock.method(globalThis, "fetch", async (_, init) => {
		assert.equal(init.body, body);
		return new Response(null, {
			headers: { "x-revision": crypto.randomUUID() },
		});
	});
	const cloud = account("a".repeat(64));
	const boundary = "月".repeat(limits.json / 3);
	assert.equal((await prepareSnapshot(boundary)).percent, 100);
	await assert.rejects(cloud.write(boundary + "a", "new"), /snapshotSize/);
	await assert.rejects(
		cloud.write(
			JSON.stringify({
				files: { cover: randomBytes(1_300_000).toString("base64") },
			}),
			"new",
		),
		/snapshotSize/,
	);
	assert.equal(send.mock.callCount(), 0);
	await cloud.write(text, "new");
	assert.equal(send.mock.callCount(), 1);
});

test("distinguish throttling, service failures, conflicts, size and expired identity", async (t) => {
	const lock = t.mock.fn();
	const cloud = account("a".repeat(64), lock);
	let status = 0;
	t.mock.method(
		globalThis,
		"fetch",
		async () => new Response(null, { status }),
	);
	for (const [code, message] of [
		[429, "rate"],
		[503, "service"],
		[409, "conflict"],
		[413, "snapshotSize"],
		[401, "session"],
		[403, "session"],
	] as const) {
		status = code;
		await assert.rejects(cloud.head(), { message });
	}
	assert.equal(lock.mock.callCount(), 2);
});
