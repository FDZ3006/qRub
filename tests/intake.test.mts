import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import sharp from "sharp";
import { blank, selectedEvidence, target } from "../src/domain.ts";
import { Intake } from "../server/intake.ts";
import { bridge, catalog } from "../server/bridge.ts";
import { Store, record, sha } from "../server/state.ts";
import { pack, stage, replace } from "../server/backup.ts";
const fresh = () => new Store(mkdtempSync("/tmp/qrub-personal-test-"), true);
function series(i: number) {
	const url = "https://asurascans.com/comics/synthetic-" + i;
	const caught = i >= 31;
	const next = i === 0 ? "59" : i === 1 ? "1" : "19",
		latest = i === 0 ? "79" : i === 1 ? "106" : "19";
	return {
		title: "Synthetic " + i,
		via: "page",
		id: "input" + i,
		observed: "2026-01-01",
		url,
		links: [url],
		anchors: [],
		manual: false,
		cover: "https://example.org/art/" + i + ".webp",
		...(caught
			? { status: "Up to Date", ratio: "38.5/38.5" }
			: {
					status: "Reading",
					next,
					latest,
					resume: url + "/chapter/" + next + "#resume",
					latestUrl: url + "/chapter/" + latest,
					ratio: i === 0 ? "58/79" : i === 1 ? "0/106" : "18/19",
				}),
		...(i === 2
			? { manual: true, position: "15.5", lastRead: "18", opened: "19" }
			: {}),
		...(i === 3 ? { manual: true, position: "", lastRead: "18" } : {}),
	};
}
const data = (books = Array.from({ length: 55 }, (_, i) => series(i))) => ({
	format: "qrub-1",
	profile: "local",
	books,
	inbox: [],
	queue: [],
});
const send = (i: Intake, op: string, extra = {}) =>
	i.handle({
		generation: i.store.read().generation,
		op,
		token: i.review().token,
		...extra,
	});
test("standalone transfer, evidence, restart, receipt, manual edits and selective undo", async () => {
	let s = fresh(),
		i = new Intake(s);
	const input = data(),
		preview = await send(i, "preview", { data: input });
	assert.equal(preview.rows.filter((x) => x.kind === "new").length, 55);
	assert.equal(preview.rows.filter((x) => x.next).length, 31);
	assert.equal(preview.rows.filter((x) => x.cover).length, 55);
	assert.equal(s.read().books.length, 0);
	s.db.close();
	s = new Store(s.root);
	i = new Intake(s);
	const command = { token: preview.token, ratios: true };
	await send(i, "apply", command);
	const state = s.read(),
		b = state.books;
	assert.equal(b.length, 55);
	assert.equal(b[0].position, "58");
	assert.equal(b[1].position, "0");
	assert.equal(b[2].position, "15.5");
	assert.equal(b[2].opened.label, "19");
	assert.equal(b[3].position, null);
	assert.equal(b[31].position, "38.5");
	assert.equal(b[31].latest, null);
	assert.equal(target(b[31]).kind, "primary");
	assert.equal(catalog(state)[31].resume, "");
	assert.deepEqual(
		[catalog(state)[2].lastRead, catalog(state)[2].next],
		["18", "19"],
	);
	assert.equal(target(b[0]).url, input.books[0].resume);
	assert.ok(state.history.every((x) => !x.time));
	assert.ok(b.every((x) => !x.activity && !x.completed));
	await send(i, "apply", command);
	await send(i, "preview", { data: input });
	assert.ok(i.review().rows.every((x) => x.kind === "same"));
	await send(i, "apply");
	assert.deepEqual(s.read(), state);
	s.transaction((st) => {
		const x = st.books[1],
			before = structuredClone(x);
		x.favorite = true;
		record(st, x, "favorite", before);
	});
	assert.equal(i.review().undo.filter((x) => x.protected).length, 1);
	await send(i, "undo");
	assert.equal(s.read().books.length, 1);
	assert.ok(s.read().books[0].favorite);
	s.db.close();
});
test("overlap with archived, duplicate, edition and alias conflicts in a 223 book library", async () => {
	const s = fresh(),
		i = new Intake(s);
	s.transaction((st) => {
		for (let n = 0; n < 223; n++) {
			const b = blank("base" + n, "Original " + n),
				url = n < 3 ? series(n).url : "https://example.org/" + n;
			b.sources.push({
				url,
				id: "primary",
				edition: n === 2 ? "Other" : "asurascans.com",
				name: "Test",
				kind: "primary",
				number: null,
			});
			b.preferred = "primary";
			b.cover.locked = true;
			b.favorite = true;
			b.notes = "kept";
			b.position = "4";
			b.certainty = "confirmed";
			b.archived = n === 1;
			if (n === 3) b.aliases = ["Synthetic 3"];
			st.books.push(b);
			record(st, b, "import");
		}
	});
	const r = await send(i, "preview", { data: data() });
	assert.deepEqual(
		r.rows.slice(0, 4).map((x) => x.kind),
		["update", "review", "review", "review"],
	);
	assert.equal(r.rows.filter((x) => x.kind === "new").length, 51);
	await send(i, "apply");
	assert.equal(i.pending(), 3);
	const x = s.read().books;
	assert.equal(x.length, 274);
	assert.equal(x[0].notes, "kept");
	assert.equal(x[0].position, "4");
	assert.equal(x[0].preferred, "primary");
	assert.equal(x[0].cover.ref, undefined);
	assert.equal(x[1].revision, 1);
	await send(i, "apply", { decisions: { 2: "base3" } });
	assert.equal(s.read().books[3].sources.length, 4);
	assert.equal(selectedEvidence(s.read().books[3]), undefined);
	assert.equal(i.pending(), 2);
	s.db.close();
});
test("malformed input, queued changes, stale decisions, capacity rollback and cancel", async () => {
	const s = fresh(),
		i = new Intake(s);
	for (const raw of [
		{},
		{ ...data(), profile: "demo" },
		{ ...data(), format: "qrub-2" },
	])
		await assert.rejects(send(i, "preview", { data: raw }));
	const input = data([
		series(1),
		series(1),
		{ ...series(2), url: "javascript:noop" },
		{ ...series(3), artwork: "UklGRbad" },
	]);
	const r = await send(i, "preview", {
		data: { ...input, inbox: [{}], queue: [{}] },
	});
	assert.deepEqual(
		r.rows.map((x) => x.kind),
		["new", "same", "invalid", "invalid"],
	);
	assert.equal(r.inbox + r.queue, 2);
	s.transaction((st) => {
		st.books.push(blank("extra", "Extra"));
	});
	await assert.rejects(send(i, "apply", { token: r.token }), /conflict/);
	s.db.exec(
		"CREATE TRIGGER full BEFORE UPDATE ON library BEGIN SELECT RAISE(ABORT, 'full'); END;",
	);
	await assert.rejects(send(i, "apply"), /full/);
	assert.equal(i.pending(), 4);
	assert.equal(s.read().books.length, 1);
	await send(i, "drop");
	assert.equal(i.pending(), 0);
	s.db.close();
});
test("pair handshake grants no early access, transfers through review and rejects stale writes", async () => {
	const s = fresh(),
		i = new Intake(s),
		m = bridge(s, i),
		client = crypto.randomUUID(),
		origin = "test";
	const login = () =>
		m.handle(origin, undefined, { client, code: m.manage(false).code });
	const p = await login(),
		msg = { client, profile: p.profile },
		call = (more = {}) => m.handle(origin, p.token, { ...msg, ...more });
	assert.equal(p.books, undefined);
	await assert.rejects(call(), /denied/);
	await call({
		confirm: true,
		transfer: { version: 1, data: data([series(0)]) },
	});
	assert.equal(i.pending(), 1);
	assert.equal(s.read().books.length, 0);
	await send(i, "apply");
	const x = (await call()).books[0];
	assert.equal(x.ratio, "58/79");
	assert.equal(x.position, "");
	await login();
	await call();
	const event = {
		id: crypto.randomUUID(),
		version: 1,
		profile: p.profile,
		items: [{ op: "position", id: x.id, rev: x.rev, value: "15.5" }],
	};
	await call({ event });
	await call({ event });
	await assert.rejects(
		call({ event: { ...event, id: crypto.randomUUID() } }),
		/conflict/,
	);
	assert.equal(s.read().books[0].position, "15.5");
	await assert.rejects(
		call({ event: { ...event, items: [{ op: "new", rev: 0, id: "x" }] } }),
		/denied/,
	);
	await call({ transfer: { version: 1, data: data([series(0)]) } });
	assert.equal(i.review().rows[0].kind, "same");
	await send(i, "drop");
	m.manage(true);
	await assert.rejects(call(), /denied/);
	s.db.close();
});
test("portable v1 migration and v2 transfer preserve assets, links, evidence and unrelated rows", async () => {
	const s = fresh(),
		other = fresh(),
		i = new Intake(s);
	const artwork = (
		await sharp({
			create: { width: 50, height: 70, channels: 3, background: "red" },
		})
			.webp()
			.toBuffer()
	).toString("base64");
	await send(i, "preview", {
		data: data([
			{ ...series(0), artwork },
			{ ...series(1), artwork },
		]),
	});
	await send(i, "apply");
	s.transaction((st) => {
		st.unassigned.push({ A: "Synthetic" });
	});
	const original = s.read(),
		id = original.books[0].cover.asset;
	assert.equal(id, original.books[1].cover.asset);
	assert.equal(sha(s.asset(id)), id);
	for (const version of [1, 2]) {
		const pkg = JSON.parse(pack(s, "portable"));
		pkg["library.json"] = JSON.stringify({ ...original, version });
		pkg["manifest.json"].checksum = sha(pkg["library.json"]);
		const staged = await stage(other, JSON.stringify(pkg));
		replace(other, staged, sha(JSON.stringify(other.read())));
		const restored = other.read();
		assert.equal(restored.version, 2);
		assert.notEqual(restored.generation, original.generation);
		for (const k of ["books", "history", "unassigned"])
			assert.deepEqual(restored[k], original[k]);
		assert.equal(sha(other.asset(id)), id);
	}
	s.db.close();
	other.db.close();
});
