import { check, initial } from "../../src/state.ts";
import { json } from "../../src/sync/codec.ts";
import type { Database, Identity } from "./fixture.ts";
import type { Cursor } from "../../src/sync/protocol.ts";
import { root } from "../../src/sync/recovery.ts";

export const choices = {
	clear: {
		label: "Clear library",
		phrase: "CLEAR",
		description:
			"Remove series, archives, progress, history and uploaded covers. Keep your account and preferences.",
	},
	fresh: {
		label: "Start fresh",
		phrase: "RESET",
		description:
			"Clear the library and reset your preferences. Keep your account.",
	},
	delete: {
		label: "Delete account",
		phrase: "DELETE",
		description:
			"Remove your qRub account and synced data. Sign out every session. Your Google account stays intact.",
	},
};
export type Action = keyof typeof choices;
// Supplied by the test harness in place of a verified, single-purpose OAuth result.
// Never accept this evidence from the browser or a request body.
type Proof = Identity & {
	verifiedAt: number;
	epoch: string;
	purpose: "delete";
};

export async function confirm(
	db: Database,
	identity: Identity,
	preview: Cursor,
	action: Action,
	phrase: string,
	proof?: Proof,
) {
	const { owner, session } = identity;
	check(
		Object.hasOwn(choices, action) && phrase === choices[action].phrase,
		"confirmation",
	);
	const current = await root(db, identity);
	check(
		current.epoch === preview.epoch && current.seq === preview.seq,
		"refresh preview",
	);
	const writes = [
		// Abort even if the library changed after the confirmation dialog opened.
		db
			.prepare(`INSERT INTO receipts VALUES(?,?,?,(SELECT seq FROM roots JOIN sessions USING(owner)
			JOIN accounts USING(owner)
			WHERE owner=? AND digest=? AND epoch=? AND seq=? AND (?<>'delete' OR legacy=0)))`)
			.bind(
				owner,
				crypto.randomUUID(),
				action,
				owner,
				session,
				preview.epoch,
				preview.seq,
				action,
			),
	];
	if (action === "delete") {
		const now = Date.now();
		check(
			proof?.session === session &&
				proof.owner === owner &&
				proof.epoch === preview.epoch &&
				proof.purpose === "delete" &&
				proof.verifiedAt <= now &&
				now - proof.verifiedAt <= 300000,
			"reauthenticate",
		);
		const account = await db
			.prepare("SELECT legacy FROM accounts WHERE owner=?")
			.bind(owner)
			.first();
		check(account?.legacy === 0, "registration depends on legacy owner");
		writes.push(
			db
				.prepare(
					"DELETE FROM login_attempts WHERE google=(SELECT google FROM accounts WHERE owner=?)",
				)
				.bind(owner),
			db.prepare("DELETE FROM accounts WHERE owner=? AND legacy=0").bind(owner),
		);
	} else {
		const { books, history, ...extra } = initial();
		writes.push(
			db.prepare("DELETE FROM works WHERE owner=?").bind(owner),
			db.prepare("DELETE FROM media WHERE owner=?").bind(owner),
			db.prepare("DELETE FROM receipts WHERE owner=?").bind(owner),
			db
				.prepare(`UPDATE roots SET epoch=?,seq=0,floor=0,history=0,titles=0,base_revision=base_revision+1,extra=?,
				preferences=CASE WHEN ?='fresh' THEN '{}' ELSE preferences END WHERE owner=?`)
				.bind(
					crypto.randomUUID(),
					json({ state: extra, meta: {} }),
					action,
					owner,
				),
		);
	}
	await db.batch(writes);
}
