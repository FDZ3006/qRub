import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { Store, record } from "../server/state.ts";
import { blank } from "../src/domain.ts";
import { mutate } from "../src/service.ts";

test("delete targets exact revisions atomically and keeps shared artwork", () => {
	const store = new Store(mkdtempSync("/tmp/qrub-delete-"), true);
	try {
		const shared = store.put(Buffer.from("shared")),
			unique = store.put(Buffer.from("only"));
		store.transaction((s) => {
			for (const id of ["first", "second", "other"]) {
				const b = blank(id, id);
				b.cover.asset = id === "second" ? unique : shared;
				b.cover.state = "manual";
				s.books.push(b);
				record(s, b, "add");
			}
		});
		const initial = store.read();
		const rows = initial.books
			.slice(0, 2)
			.map(({ id, revision }) => ({ id, revision }));
		const msg = {
			action: "delete-series",
			generation: initial.generation,
			confirm: true,
			rows,
		};
		for (const patch of [
			{ confirm: false },
			{ rows: [] },
			{ rows: [rows[0], rows[0]] },
			{ rows: [rows[0], { ...rows[1], revision: 42 }] },
			{ generation: "other" },
		]) {
			assert.throws(() => mutate(store, { ...msg, ...patch }));
			assert.deepEqual(store.read(), initial);
		}
		mutate(store, msg);
		assert.deepEqual(store.read().books, [initial.books[2]]);
		assert.deepEqual(
			store.read().history.map((h) => h.book),
			["other"],
		);
		assert.ok(store.asset(shared));
		assert.equal(store.asset(unique), null);
		assert.throws(() => mutate(store, msg));
	} finally {
		store.db.close();
	}
});
