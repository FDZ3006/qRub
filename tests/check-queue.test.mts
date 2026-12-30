import assert from "node:assert/strict";
import { test } from "node:test";
import {
	reviewBatch,
	checkQueue,
	RateLimit,
	retryDelay,
} from "../src/checkQueue.ts";
function scenario(count: number, warm = 0) {
	let clock = 0,
		calls = 0;
	const rows = Array.from({ length: count }, (_, i) => String(i));
	const reports: string[] = [];
	const controller = new AbortController();
	const options = {
		signal: controller.signal,
		key: (r: string) => r,
		title: (r: string) => r,
		valid: () => true,
		spacing: 3450,
		jitter: () => 0,
		cached: (r: string) => (Number(r) < warm ? r : undefined),
		lookup: async (r: string) => {
			calls++;
			clock += 1500;
			return r;
		},
		now: () => clock,
		sleep: async (ms: number) => {
			clock += ms;
		},
		report: (r: string) => {
			reports.push(r);
		},
		progress: () => {},
	};
	return { controller, rows, reports, options, stats: () => [calls, clock] };
}
test("33 source queue skips fresh results and groups duplicate public titles", async () => {
	for (const [warm, expected] of [
		[0, 111900],
		[17, 53250],
		[33, 0],
	]) {
		const q = scenario(33, warm);
		const result = await checkQueue([...q.rows, "32"], q.options);
		assert.deepEqual(result.remaining, []);
		assert.deepEqual(q.stats(), [33 - warm, expected]);
		assert.equal(q.reports.length, 34);
	}
});
test("honor rate hints, bound retries and retain unprocessed work", async () => {
	assert.equal(retryDelay("12"), 12000);
	assert.equal(
		retryDelay(new Date(1700000000000).toUTCString(), 1699999998000),
		2000,
	);
	const q = scenario(3);
	let attempts = 0;
	const out = await checkQueue(q.rows, {
		...q.options,
		lookup: async (row) => {
			attempts++;
			if (row === "1") throw new RateLimit(4000);
			return row;
		},
	});
	assert.equal(attempts, 4);
	assert.deepEqual(q.reports, ["0"]);
	assert.deepEqual(out, { remaining: ["1", "2"], reason: "rate" });
	assert.equal(q.stats()[1], 12400);
});
test("do not deliver a response to another account or a stopped job", async () => {
	for (const change of ["account", "cancel"]) {
		const q = scenario(4);
		let owner = "a";
		const out = await checkQueue(q.rows, {
			...q.options,
			valid: () => owner === "a",
			lookup: async (row) => {
				if (row === "1") {
					if (change === "account") owner = "b";
					else q.controller.abort();
				}
				return row;
			},
		});
		assert.deepEqual(q.reports, ["0"]);
		assert.deepEqual(out.remaining, ["1", "2", "3"]);
	}
});
test("partial rate limits survive resume, and offline work stays pending", async () => {
	const q = scenario(3);
	const limits = { until: 0 };
	const out = await checkQueue(q.rows, {
		...q.options,
		limits,
		cooldown: () => 32000,
	});
	assert.deepEqual(out, { remaining: ["1", "2"], reason: "rate" });
	const resumed = await checkQueue(out.remaining, {
		...q.options,
		limits,
		lookup: async () => {
			throw Error("offline");
		},
	});
	assert.equal(q.stats()[1], 33500);
	assert.deepEqual(resumed, { remaining: ["1", "2"], reason: "offline" });
});

test("review takes at most 200 unique titles without consuming duplicate sources", () => {
	const reports = Array.from({ length: 404 }, (_, i) => ({
		row: { book: { id: String(i >> 1) } },
		index: i,
	}));
	const picked = reviewBatch(reports);
	assert.equal(picked.length, 200);
	assert.equal(picked.at(-1)?.index, 398);
	assert.equal(reports.length, 404);
	assert.deepEqual(reviewBatch([reports[1], reports[0]]), [reports[1]]);
});
