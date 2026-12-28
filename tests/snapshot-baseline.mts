// Run in its own Node process. No library files, credentials or external network needed.
import assert from "node:assert/strict";
import { edit, seed, setFixtureClock } from "./sync-fixture.mts";
import { gzipSync } from "node:zlib";
import { library } from "../beta/library.mjs";
import { browserStore } from "../src/browserStore.ts";
import { type State } from "../src/state.ts";
import { fixtureDB } from "./d1.mjs";

if (!import.meta.main)
	throw Error("Run this benchmark as a standalone process");

const owner = "a".repeat(64);
const origin = "https://baseline.invalid";

async function measure(count: number, edits: number) {
	const data = seed(count, edits);
	const text = JSON.stringify(data);
	const zip = gzipSync(text);
	const row = {
		count,
		edits,
		events: data.state.history.length,
		rawBytes: Buffer.byteLength(text),
		gzipBytes: zip.length,
		commandBytes: Buffer.byteLength(JSON.stringify(edit(data.state, 0))),
	};
	// Do not seed a snapshot the real client could never upload.
	if (row.rawBytes > 24e6 || zip.length > 12e5)
		return { ...row, skipped: "over limit" };

	const db = fixtureDB();
	db.prepare("INSERT INTO libraries(owner,revision,payload) VALUES(?,?,?)")
		.bind(owner, crypto.randomUUID(), zip.toString("base64"))
		.run();
	const calls: string[] = [];
	const puts: number[] = [];
	globalThis.fetch = async (path, options) => {
		assert.equal(path, "/library");
		const body = options?.body;
		const bytes = typeof body === "string" ? Buffer.byteLength(body) : 0;
		const headers = new Headers(options?.headers);
		headers.set("origin", origin);
		headers.set("content-length", String(bytes));
		const request = new Request(origin + path, { ...options, headers });
		calls.push(request.method);
		if (request.method === "PUT") puts.push(bytes);
		return library(request, db, owner, {});
	};
	const run = browserStore(owner, false, async () => {}, owner);
	const read = async () => {
		const result = await run();
		assert.ok("books" in result && "generation" in result);
		return result as Pick<State, "books" | "generation">;
	};
	let view = await read();
	const durations: number[] = [];
	for (let i = 0; i < 9; i++) {
		const command = edit(view, i);
		calls.length = 0;
		const start = performance.now();
		await run(command);
		view = await read();
		durations.push(performance.now() - start);
		assert.equal(view.books[i].position, command.patch.position);
	}
	const measured = durations.slice(2).sort((a, b) => a - b);
	return {
		...row,
		firstPutBytes: puts[0],
		lastCalls: calls.join(" "),
		medianMs: Number(measured[3].toFixed(2)),
	};
}

const checkpoint = setFixtureClock();
Object.defineProperty(globalThis, "localStorage", {
	value: { getItem: () => "account" },
});
const results = [];
for (const [count, edits] of [
	[67, 1],
	[67, 10],
	[67, 100],
	[67, 250],
	[300, 10],
	[1000, 1],
]) {
	const restart = checkpoint();
	const snapshot = await measure(count, edits);
	if (!process.argv.includes("--entities")) results.push(snapshot);
	else {
		const resume = checkpoint();
		restart();
		const { measureEntities } = await import("./entity-baseline.mts");
		const entities = await measureEntities(seed(count, edits));
		assert.equal(snapshot.rawBytes, entities.rawBytes);
		assert.equal(snapshot.gzipBytes, entities.gzipBytes);
		results.push({ ...snapshot, entities });
		resume();
	}
}
console.log(JSON.stringify(results, null, 2));
