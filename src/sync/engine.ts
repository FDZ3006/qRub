import { sha } from "../digest.ts";
import { initial, check } from "../state.ts";
import { mutate } from "../service.ts";
import { bytes, columns, compact, expand, json, unpack } from "./codec.ts";
import { command, type Cursor } from "./protocol.ts";
import { root } from "./recovery.ts";
import type { Database, Identity } from "../../experiments/sync/fixture.ts";

// Identity comes from the authenticated session, never from the command.
export function replica(
	db: Database,
	identity: Identity,
	onEdit?: (bytes: number) => void,
) {
	const { owner, session } = identity;
	const head = () => root(db, identity);
	async function apply(input: unknown) {
		const op = command.parse(input);
		const { id, revision, operation, epoch } = op;
		const digest = sha(json(op));
		async function replay() {
			const row = await db
				.prepare(`SELECT r.digest,r.seq FROM receipts r
				JOIN roots USING(owner) JOIN sessions s USING(owner)
				WHERE r.owner=? AND operation=? AND epoch=? AND s.digest=?`)
				.bind(owner, operation, epoch, session)
				.first();
			if (!row) return;
			check(row.digest === digest, "operation reused");
			return { operation, epoch, seq: Number(row.seq) };
		}
		const prior = await replay();
		if (prior) return prior;
		const current = await head();
		check(current.epoch === epoch, "resync");
		const row = await db
			.prepare("SELECT * FROM works WHERE owner=? AND id=?")
			.bind(owner, id)
			.first();
		if (op.action === "add" ? !!row : !row?.work || row.revision !== revision) {
			const duplicate = await replay();
			if (duplicate) return duplicate;
			throw Error("conflict");
		}

		// A missing scalar subquery violates receipts.seq NOT NULL. This aborts
		// the whole batch on a raced revision, reset, revocation or deletion.
		const condition =
			op.action === "add"
				? "NOT EXISTS (SELECT 1 FROM works WHERE owner=roots.owner AND id=? AND ?=0)"
				: "EXISTS (SELECT 1 FROM works WHERE owner=roots.owner AND id=? AND revision=? AND work IS NOT NULL)";
		const writes = [
			db
				.prepare(`INSERT INTO receipts VALUES(?,?,?,(
				SELECT roots.seq+1 FROM roots JOIN sessions s USING(owner)
				WHERE roots.owner=? AND s.digest=? AND epoch=? AND ${condition}))`)
				.bind(owner, operation, digest, owner, session, epoch, id, revision),
			op.action === "delete"
				? db
						.prepare(`UPDATE roots SET seq=seq+1,base_revision=base_revision+1,titles=titles-1,
					history=history-(SELECT count(*) FROM events WHERE owner=? AND id=?) WHERE owner=?`)
						.bind(owner, id, owner)
				: db
						.prepare(
							"UPDATE roots SET seq=seq+1,base_revision=base_revision+1,titles=titles+?,history=history+1 WHERE owner=?",
						)
						.bind(op.action === "add" ? 1 : 0, owner),
		];
		if (op.action === "add") {
			const state = initial();
			mutate(
				{
					transaction: (fn) => fn(state),
					put: () => {
						throw Error("media disabled");
					},
				},
				{ ...op, generation: state.generation },
			);
			const b = state.books[0],
				event = state.history[0];
			// The device minted a stable qRub UUID while offline.
			event.book = event.after.id = b.id = op.id;
			writes.push(
				db
					.prepare(
						"INSERT INTO works SELECT owner,?,?,seq,-seq,?,?,?,?,?,? FROM roots WHERE owner=?",
					)
					.bind(b.id, b.revision, ...columns(b), owner),
				db
					.prepare(
						"INSERT INTO events SELECT owner,?,seq,? FROM roots WHERE owner=?",
					)
					.bind(b.id, compact(b, event), owner),
			);
		} else if (op.action === "delete") {
			writes.push(
				db
					.prepare(`UPDATE works SET work=NULL,aliases=NULL,sources=NULL,progress=NULL,
					observations=NULL,cover=NULL,revision=revision+1,seq=(SELECT seq FROM roots WHERE owner=?)
					WHERE owner=? AND id=?`)
					.bind(owner, owner, id),
				db.prepare("DELETE FROM events WHERE owner=? AND id=?").bind(owner, id),
				db
					.prepare(`DELETE FROM media WHERE owner=? AND hash IN
					(SELECT hash FROM refs WHERE owner=? AND id=?)
					AND NOT EXISTS(SELECT 1 FROM refs WHERE owner=? AND hash=media.hash AND id<>?)`)
					.bind(owner, owner, id, owner, id),
				db.prepare("DELETE FROM refs WHERE owner=? AND id=?").bind(owner, id),
			);
		} else {
			check(row);
			const b = unpack(row);
			const state = initial();
			state.books = [b];
			if (op.action === "undo") {
				const last = await db
					.prepare(
						"SELECT seq,event FROM events WHERE owner=? AND id=? ORDER BY seq DESC LIMIT 1",
					)
					.bind(owner, id)
					.first();
				check(last, "conflict");
				const event = expand(b, String(last.event));
				check(event.id === op.event, "review required");
				state.history = [event];
				writes.push(
					db
						.prepare(
							"UPDATE events SET event=json_set(event,'$.undone',json('true')) WHERE owner=? AND id=? AND seq=?",
						)
						.bind(owner, id, last.seq),
				);
			}
			mutate(
				{
					transaction: (fn) => fn(state),
					put: () => {
						throw Error("media disabled");
					},
				},
				{ ...op, generation: state.generation },
			);
			const event = state.history[0];
			event.id = sha(json([owner, epoch, operation]));
			onEdit?.(
				bytes(compact(b, event)) +
					Math.max(0, bytes(json(b)) - bytes(json(event.before))) +
					512,
			);

			writes.push(
				db
					.prepare(`UPDATE works SET revision=?,seq=(SELECT seq FROM roots WHERE owner=?),
					work=?,aliases=?,sources=?,progress=?,observations=?,cover=? WHERE owner=? AND id=?`)
					.bind(b.revision, owner, ...columns(b), owner, id),
				db
					.prepare(
						"INSERT INTO events VALUES(?,?,(SELECT seq FROM roots WHERE owner=?),?)",
					)
					.bind(owner, id, owner, compact(b, event)),
			);
		}
		try {
			await db.batch(writes);
		} catch (error) {
			const duplicate = await replay();
			if (duplicate) return duplicate;
			const latest = await head();
			check(latest.epoch === epoch, "resync");
			const now = await db
				.prepare("SELECT revision FROM works WHERE owner=? AND id=?")
				.bind(owner, id)
				.first();
			check(
				op.action === "add" ? !now : now?.revision === revision,
				"conflict",
			);
			throw error;
		}
		const receipt = await replay();
		check(receipt, "resync");
		return receipt;
	}

	async function pull(
		cursor: (Cursor & { after?: number }) | null,
		limit = 20,
	) {
		check(Number.isSafeInteger(limit) && limit > 0 && limit <= 20);
		const current = await head();
		const epoch = String(current.epoch),
			high = Number(current.seq);
		const since = cursor?.after ?? cursor?.seq ?? 0;
		if (cursor)
			check(
				cursor.epoch === epoch &&
					Number.isSafeInteger(cursor.seq) &&
					cursor.seq >= Number(current.floor) &&
					cursor.seq <= high &&
					Number.isSafeInteger(since) &&
					since >= 0 &&
					since <= cursor.seq,
				"resync",
			);
		const rows = (
			await db
				.prepare(
					"SELECT * FROM works WHERE owner=? AND seq>? AND seq<=? ORDER BY seq LIMIT ?",
				)
				.bind(owner, since, high, limit + 1)
				.all()
		).results;
		const more = rows.length > limit;
		if (more) rows.pop();
		// A full bootstrap can span pages older than the incremental cursor floor.
		const last = Number(rows.at(-1)?.seq);
		const next =
			more && (!cursor || cursor.after !== undefined)
				? { epoch, seq: high, after: last }
				: { epoch, seq: more ? last : high };
		const changes = rows.map((row) => ({
			id: String(row.id),
			revision: Number(row.revision),
			book: row.work === null ? null : unpack(row),
		}));
		check((await head()).epoch === epoch, "resync");
		return { changes, cursor: next, more };
	}
	return { apply, pull };
}
