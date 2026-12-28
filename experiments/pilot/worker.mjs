// Local RPC only. No fetch handler or production identity.
import { WorkerEntrypoint } from "cloudflare:workers";
import { replica } from "../../src/sync/engine.ts";
import { metered } from "./meter.mjs";
export default class extends WorkerEntrypoint {
	async progress(body, cursor) {
		const { db, totals } = metered(this.env.DB);
		const device = replica(db, { owner: "a".repeat(64), session: "first" });
		const receipt = await device.apply(JSON.parse(body));
		const apply = { ...totals };
		const pull = await device.pull(cursor);
		return JSON.stringify({ receipt, apply, totals, pull });
	}
}
