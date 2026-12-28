import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
export function fixtureDB() {
	const db = new DatabaseSync(":memory:");
	db.exec(readFileSync("beta/schema.sql", "utf8"));
	db.exec(readFileSync("beta/auth.sql", "utf8"));
	return {
		db,
		batch(stmts) {
			db.exec("BEGIN");
			try {
				const result = stmts.map((s) => s.run());
				db.exec("COMMIT");
				return result;
			} catch (e) {
				db.exec("ROLLBACK");
				throw e;
			}
		},
		prepare(sql) {
			const statement = db.prepare(sql);
			return {
				bind(...values) {
					return {
						all: () => ({ results: statement.all(...values) }),
						first: () => statement.get(...values),
						run: () => ({ meta: statement.run(...values) }),
					};
				},
			};
		},
	};
}
