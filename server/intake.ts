import { IntakeReview } from "../src/review.ts";
import type { Store } from "./state.ts";
import { raster } from "./covers.ts";
export { transfer } from "../src/review.ts";
export class Intake extends IntakeReview<Store> {
	constructor(store: Store) {
		super(store);
		store.db.exec(
			"CREATE TABLE IF NOT EXISTS intake (name TEXT PRIMARY KEY, generation TEXT, value TEXT)",
		);
	}
	get<T>(name: string): T | undefined {
		const row = this.store.db
			.prepare("SELECT value FROM intake WHERE name=? AND generation=?")
			.get(name, this.store.read().generation);
		return row ? JSON.parse(String(row.value)) : undefined;
	}
	put(name: string, data: unknown) {
		this.store.db
			.prepare("INSERT OR REPLACE INTO intake VALUES(?,?,?)")
			.run(name, this.store.read().generation, JSON.stringify(data));
	}

	async image(data: string) {
		return (await raster(Buffer.from(data, "base64"))).toString("base64");
	}
	saveImage(data: string) {
		return this.store.put(Buffer.from(data, "base64"));
	}
}
