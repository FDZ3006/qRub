import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { Store, record } from "../server/state.ts";
import { apply, bridge } from "../server/bridge.ts";
import { preview, reconcile } from "../server/reconcile.ts";
import { mutate } from "../server/service.ts";
import { pack, replace, stage } from "../server/backup.ts";
import { blank, gap } from "../src/domain.ts";
import { cleanLink } from "../src/transfer.ts";
import { createHash } from "node:crypto";
const fresh = () => new Store(mkdtempSync("/tmp/qrub-"), true);
const row = {
	title: "Test",
	url: "https://example.org/series/1",
	via: "paste",
	resume: "https://example.org/read/19#resume",
	next: "19",
	latest: "19",
	latestUrl: "https://example.org/read/19",
};
const event = (s) => ({
	profile: s.read().generation,
	id: crypto.randomUUID(),
	version: 1,
	items: [{ op: "new", id: "local", rev: 0, row }],
});
test("destination is not evidence, idempotent receipt survives restart and manual clear wins", async () => {
	let s = fresh();
	const e = event(s);
	await apply(s, e);
	s.db.close();
	s = new Store(s.root);
	await apply(s, e);
	const b = s.read().books[0];
	assert.equal(b.position, null);
	assert.equal(b.opened, null);
	assert.equal(gap(b), null);
	assert.equal(s.read().history.length, 1);
	await assert.rejects(apply(s, { ...e, items: [] }));
	const edit = {
		...event(s),
		items: [{ op: "position", id: b.id, rev: 1, value: "0" }],
	};
	await apply(s, edit);
	assert.equal(s.read().books[0].position, "0");
	await apply(s, {
		...event(s),
		items: [{ ...edit.items[0], rev: 2, value: "" }],
	});
	await assert.rejects(
		apply(s, { ...edit, id: crypto.randomUUID() }),
		/conflict/,
	);
	assert.equal(s.read().books[0].position, null);
	assert.equal(
		cleanLink("https://example.org/?token=bad&chapter=1#resume"),
		"https://example.org/?chapter=1#resume",
	);
	assert.throws(() => cleanLink("javascript:alert(1)"));
	s.db.close();
});
test("code, client, profile and revoke", async () => {
	const s = fresh(),
		m = bridge(s),
		client = crypto.randomUUID(),
		{ code } = m.manage(false);
	await assert.rejects(m.handle("a", undefined, { code: "00000000", client }));
	const { token, profile } = await m.handle("a", undefined, { code, client });
	await assert.rejects(m.handle("a", undefined, { code, client }));
	await assert.rejects(m.handle("b", token, { client, profile }));
	await assert.rejects(m.handle("a", token, { client, profile: "other" }));
	await m.handle("a", token, { client, profile });
	m.manage(true);
	await assert.rejects(m.handle("a", token, { client, profile }));
	s.db.close();
});
test("atomic batch, snapshot failure and independent read evidence", async () => {
	const s = fresh(),
		e = event(s);
	e.items[0].row = { ...row, lastRead: "18" };
	await assert.rejects(apply(s, { ...e, items: [...e.items, ...e.items] }));
	assert.equal(s.read().books.length, 0);
	const snapshot = s.snapshot.bind(s);
	s.snapshot = () => {
		throw Error("snapshot");
	};
	await assert.rejects(apply(s, e), /snapshot/);
	assert.equal(s.read().books.length, 0);
	s.snapshot = snapshot;
	await apply(s, e);
	assert.equal(gap(s.read().books[0]), 1);
	const target = fresh();
	replace(
		target,
		await stage(target, pack(s, "portable")),
		createHash("sha256").update(JSON.stringify(target.read())).digest("hex"),
	);
	assert.equal(target.read().books[0].evidence[0].destination, row.resume);
	s.db.close();
	target.db.close();
});
test("legacy migration, cancel, selective review, snapshot and undo", () => {
	const s = fresh();
	s.transaction((st) => {
		for (const id of ["a", "b"]) {
			const b = blank("xlsx:" + id, id);
			Object.assign(b, {
				legacy: {
					id,
					digest: "a".repeat(64),
					master: {},
					release: {},
					log: {},
					answer: {},
					archive: [],
					shelf: "",
				},
				position: "1",
				certainty: "imported",
				sources: [
					{
						url: row.resume,
						id: "link",
						kind: "resume",
						edition: "a",
						name: "test",
						number: "1",
					},
				],
			});
			st.books.push(b);
			record(st, b, "import");
		}
	});
	s.db.exec(
		"PRAGMA user_version=1; UPDATE library SET data=json_set(data,'$.version',1)",
	);
	const path = s.upgrade();
	const original = new DatabaseSync(path, { readOnly: true });
	assert.equal(
		JSON.parse(original.prepare("SELECT data FROM library").get().data).version,
		1,
	);
	original.close();
	const before = s.read(),
		plan = preview(before);
	assert.deepEqual(s.read(), before);
	assert.equal(plan.length, 2);
	reconcile(s, before.generation, [plan[0]]);
	const now = s.read();
	assert.equal(now.books[1].certainty, "imported");
	assert.equal(now.books[0].certainty, "review");
	mutate(s, {
		generation: before.generation,
		action: "undo",
		event: now.history[0].id,
		id: now.books[0].id,
		revision: now.books[0].revision,
	});
	assert.equal(s.read().books[0].certainty, "imported");
	s.db.close();
});
test("a new demo chapter needs a matching series and never completes skipped chapters", async () => {
	const s = fresh(),
		e = event(s);
	e.items[0].row = {
		via: "demo",
		title: "Demo",
		url: "http://localhost:4285/demo/series/2",
	};
	await apply(s, e);
	const anchor = {
		url: "http://localhost:4285/demo/series/2/chapter/100",
		chapter: "100",
		panel: 2,
		percent: 53,
		offset: 0.2,
		width: 900,
	};
	const open = { id: "local", rev: 1, op: "open", anchor };
	await assert.rejects(
		apply(s, {
			...event(s),
			items: [{ ...open, anchor: { ...anchor, chapter: "10" } }],
		}),
	);
	await apply(s, { ...event(s), items: [open] });
	await apply(s, { ...event(s), items: [{ ...open, op: "anchor", rev: 2 }] });
	const b = s.read().books[0];
	assert.equal(b.opened.label, "100");
	assert.equal(b.position, null);
	assert.equal(b.completed, null);
	assert.equal(b.anchors[0].percent, 53);
	s.db.close();
});
