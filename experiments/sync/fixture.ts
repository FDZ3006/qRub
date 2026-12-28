// The lab owns an in-memory database. No file path or deployed binding accepted.
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import type { Row } from "../../src/sync/codec.ts";

type Value = string | number | null;
export function fixture() {
	const db = new DatabaseSync(":memory:");
	for (const file of [
		"beta/schema.sql",
		"beta/auth.sql",
		"experiments/sync/schema.sql",
	])
		db.exec(readFileSync(file, "utf8"));
	function prepare(sql: string) {
		const statement = db.prepare(sql);
		return {
			bind(...params: Value[]) {
				return {
					first: async () => statement.get(...params) as Row | undefined,
					all: async () => ({ results: statement.all(...params) as Row[] }),
					run: () => ({ meta: statement.run(...params) }),
				};
			},
		};
	}
	async function batch(
		commands: ReturnType<ReturnType<typeof prepare>["bind"]>[],
	) {
		db.exec("BEGIN");
		try {
			const result = commands.map((command) => command.run());
			db.exec("COMMIT");
			return result;
		} catch (error) {
			db.exec("ROLLBACK");
			throw error;
		}
	}
	function login(owner: string, session = crypto.randomUUID() as string) {
		db.prepare("INSERT OR IGNORE INTO accounts VALUES(?,?,0)").run(
			owner,
			owner,
		);
		db.prepare("INSERT INTO sessions VALUES(?,?,1,1)").run(session, owner);
		return { owner, session };
	}
	return { prepare, batch, login, db };
}
export type Database = Pick<ReturnType<typeof fixture>, "prepare" | "batch">;
export type Identity = ReturnType<ReturnType<typeof fixture>["login"]>;
