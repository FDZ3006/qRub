import test from "node:test";
import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { fixtureDB } from "./d1.mjs";
import { library } from "../beta/library.mjs";

test("database isolates owners and rejects stale or cross-origin writes", async () => {
	const db = fixtureDB();
	const origin = "https://example.org";
	const payload = gzipSync(
		JSON.stringify({
			revision: 1,
			meta: {},
			files: {},
			state: {
				books: [],
				history: [],
				unassigned: [],
				version: 2,
				generation: "fixture",
				mode: "off",
			},
		}),
	).toString("base64");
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
	assert.equal((await call("PUT")).status, 409);
	assert.equal((await call("GET", "b")).status, 204);
	assert.equal((await call("GET", "b", "new", "a")).status, 403);
	assert.equal((await call("DELETE", "b", version)).status, 409);
	assert.equal((await call("HEAD")).headers.get("x-revision"), version);
	assert.equal(await (await call()).text(), payload);
	assert.equal((await call("PUT", "a", version)).status, 200);
	assert.equal((await call("DELETE", "a", version)).status, 409);
	assert.equal((await call("PUT", "a", version)).status, 409);
});
