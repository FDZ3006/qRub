import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
export function fixtureDB() {
	const db = new DatabaseSync(":memory:");
	db.exec(readFileSync("beta/schema.sql", "utf8"));
	return {
		prepare(sql) {
			const statement = db.prepare(sql);
			return {
				bind(...values) {
					return {
						first: () => statement.get(...values),
						run: () => ({ meta: statement.run(...values) }),
					};
				},
			};
		},
	};
}
