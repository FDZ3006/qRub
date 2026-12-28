import test from "node:test";
import assert from "node:assert/strict";
import { initial } from "../src/state.ts";
import { blank } from "../src/domain.ts";
import { gzipSync } from "node:zlib";
import { fixtureDB } from "./d1.mjs";
import { library } from "../beta/library.mjs";

test("database isolates owners and rejects stale or cross-origin writes", async () => {
	const db = fixtureDB();
	const origin = "https://example.org";
	const state = initial();
	state.books.push(blank("moon", "Glass Moon"), blank("sun", "Red Sun"));
	const encode = (revision: number) =>
		gzipSync(JSON.stringify({ revision, meta: {}, files: {}, state })).toString(
			"base64",
		);
	const payload = encode(1);
	const call = (
		method = "GET",
		owner = "a",
		revision = "new",
		profile = owner,
		site = origin,
		body = payload,
	) =>
		library(
			new Request(origin + "/library", {
				method,
				headers: {
					origin: site,
					"x-qrub-profile": profile,
					"x-revision": revision,
					"content-length": String(body.length),
				},
				body: method === "PUT" ? body : undefined,
			}),
			db,
			owner,
			{},
		);
	assert.equal(
		(await call("PUT", "a", "new", "a", "https://elsewhere.example")).status,
		403,
	);
	assert.equal(
		(await call("PUT", "a", "new", "a", origin, "A".repeat(1600001))).status,
		413,
	);
	for (const bad of ["H4sI", gzipSync("{}").toString("base64")])
		assert.equal((await call("PUT", "a", "new", "a", origin, bad)).status, 400);
	const created = await call("PUT");
	assert.equal(created.status, 200);
	const version = created.headers.get("x-revision");
	assert.ok(version);
	assert.equal((await call("PUT")).status, 409);
	assert.equal((await call("GET", "b")).status, 204);
	assert.equal((await call("GET", "b", "new", "a")).status, 403);
	assert.equal((await call("DELETE", "b", version)).status, 409);
	assert.equal((await call("HEAD")).headers.get("x-revision"), version);
	assert.equal(await (await call()).text(), payload);
	// Two clients edit different titles from the same starting snapshot.
	state.books[0].notes = "First client";
	const winner = encode(2);
	state.books[0].notes = "";
	state.books[1].notes = "Second client";
	const stale = encode(2);
	const write = (tag: string, body: string) =>
		call("PUT", "a", tag, "a", origin, body);
	const accepted = await write(version, winner);
	assert.equal(accepted.status, 200);
	const next = accepted.headers.get("x-revision");
	assert.ok(next && next !== version);
	assert.equal((await call("DELETE", "a", version)).status, 409);
	assert.equal((await write(version, stale)).status, 409);
	assert.equal((await write(next, "H4sI")).status, 400);
	assert.equal((await write(next, "A".repeat(1600001))).status, 413);
	const saved = await call();
	assert.equal(saved.headers.get("x-revision"), next);
	assert.equal(await saved.text(), winner);
});
