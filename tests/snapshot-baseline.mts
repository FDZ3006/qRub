// Run in its own Node process. No library files, credentials or external network needed.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { library } from "../beta/library.mjs";
import { browserStore } from "../src/browserStore.ts";
import { mutate } from "../src/service.ts";
import { initial, validate, type State } from "../src/state.ts";
import { fixtureDB } from "./d1.mjs";

if (!import.meta.main)
	throw Error("Run this benchmark as a standalone process");

const owner = "a".repeat(64);
const origin = "https://baseline.invalid";

function edit(state: Pick<State, "books" | "generation">, index: number) {
	const b = state.books[index % state.books.length];
	return {
		id: b.id,
		revision: b.revision,
		generation: state.generation,
		action: "edit",
		patch: { position: String(b.revision), certainty: "confirmed" },
	};
}

function seed(count: number, edits: number) {
	const state = initial();
	const store = {
		put(): never {
			throw Error("Unexpected upload");
		},
		transaction: (fn: (s: State) => void) => fn(state),
	};
	for (let i = 0; i < count; i++) {
		mutate(store, {
			generation: state.generation,
			action: "add",
			title: "Glass Moon " + i,
			url: "https://reader.example/manga/moon-" + i,
		});
	}
	for (let i = 0; i < count * edits; i++) mutate(store, edit(state, i));
	validate(state);
	return { state, files: {}, meta: {}, revision: 1 };
}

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

// Stable IDs and timestamps keep compression comparable across runs.
let sequence = 0;
let clock = 1780000000000;
Object.defineProperty(crypto, "randomUUID", {
	value: () =>
		createHash("sha256")
			.update("sample" + sequence++)
			.digest("hex")
			.replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*$/, "$1-$2-4$3-a$4-$5"),
});
Date.now = () => (clock += 1000);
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
	results.push(await measure(count, edits));
}
console.log(JSON.stringify(results, null, 2));
