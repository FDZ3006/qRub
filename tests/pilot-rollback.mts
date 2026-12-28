import assert from "node:assert/strict";
import { gunzipSync } from "node:zlib";
import { library } from "../beta/library.mjs";
import { backup, decode, type Library } from "../src/browserLibrary.ts";
import { prepareSnapshot } from "../src/snapshot.ts";
import { fixture } from "../experiments/sync/fixture.ts";

// Always exercise the current handler against a separate, empty memory store.
export async function rollback(copy: Library) {
	const owner = "c".repeat(64);
	const portable = JSON.parse(backup(copy, "portable").text);
	assert.deepEqual(JSON.parse(portable["library.json"]), copy.state);
	assert.deepEqual(portable.assets, copy.files);
	const { body } = await prepareSnapshot(JSON.stringify(copy));
	const db = fixture();
	try {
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
		assert.equal((await library(request("PUT"), db, owner, {})).status, 200);
		const result = await library(request("GET"), db, owner, {});
		assert.equal(result.status, 200);
		assert.deepEqual(
			decode(gunzipSync(Buffer.from(await result.text(), "base64")).toString()),
			copy,
		);
	} finally {
		db.db.close();
	}
}
