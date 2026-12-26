import {
	existsSync,
	readFileSync,
	renameSync,
	writeFileSync,
	realpathSync,
} from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { check, sha, type Store } from "./state.ts";
import { mutate } from "./service.ts";
import { safeQuery, Slow } from "./covers.ts";
import { assess, canon, lookupManga, manga, thumbnail } from "./manga.ts";
import { key, type Book } from "../src/domain.ts";

const option = manga.omit({ names: true });
const job = z.object({
	id: key,
	stamp: z.string(),
	status: z.enum(["review", "empty", "network", "metadata", "rate", "matched"]),
	options: z.array(option).max(8),
});
const config = z.object({
	generation: key,
	mode: z.enum(["off", "paused", "trial", "all"]),
	ids: z.array(key).max(5),
	jobs: z.array(job),
	until: z.number(),
});
const fresh = (generation: string): z.infer<typeof config> => ({
	generation,
	mode: "off",
	ids: [],
	jobs: [],
	until: 0,
});
const stamp = (b: Book) =>
	sha(
		JSON.stringify([
			b.title,
			b.aliases,
			b.sources.map((v) => providerId(v.url)),
		]),
	);
const providerId = (url: string) =>
	z
		.uuid()
		.safeParse(
			url.match(
				/^https:\/\/mangadex\.org\/title\/([a-f0-9-]{36})(?:[/?#]|$)/,
			)?.[1],
		).data;
const eligible = (b: Book) =>
	!b.archived &&
	!b.cover.locked &&
	!b.cover.asset &&
	!b.cover.choice &&
	!b.cover.ref &&
	b.cover.state !== "skipped" &&
	!b.title.startsWith("[") &&
	safeQuery(b.title) &&
	!!canon(b.title);
function parseRef(ref = "") {
	const m = ref.match(
		/^https:\/\/uploads\.mangadex\.org\/covers\/([a-f0-9-]{36})\/([a-f0-9-]{36}\.(?:jpg|png|jpeg|webp))\.256\.jpg$/,
	);
	if (m && z.uuid().safeParse(m[1]).success) return { id: m[1], file: m[2] };
}
const reference = (v: { id: string; file: string }) =>
	"https://uploads.mangadex.org/covers/" + v.id + "/" + v.file + ".256.jpg";
export class Discovery {
	store: Store;
	file: string;
	cfg: ReturnType<typeof fresh>;
	next = 0;
	constructor(store: Store) {
		this.store = store;
		this.file = join(store.root, "discovery.json");
		this.cfg = fresh(store.read().generation);
		if (existsSync(this.file)) {
			check(realpathSync(this.file) === this.file);
			try {
				const v = config.parse(JSON.parse(readFileSync(this.file, "utf8")));
				if (v.generation === this.cfg.generation) this.cfg = v;
			} catch {
				console.warn("Discovery settings unavailable. Online search disabled.");
			}
		}
	}
	persist(cfg: typeof this.cfg) {
		const tmp = this.file + "." + randomUUID();
		writeFileSync(tmp, JSON.stringify(cfg), { flag: "wx", mode: 0o600 });
		renameSync(tmp, this.file);
		this.cfg = cfg;
	}
	enabled() {
		return this.cfg.mode === "all" || this.cfg.mode === "trial";
	}
	view(books: Book[]) {
		const { mode, ids, jobs, until } = this.cfg;
		const index = new Map(jobs.map((j) => [j.id, j]));
		const entries = books.filter(eligible).map((b) => {
			const j = index.get(b.id);
			if (j && j.stamp === stamp(b))
				return { id: b.id, status: j.status, options: j.options };
			return {
				id: b.id,
				status: mode === "all" || ids.includes(b.id) ? "queued" : "ready",
				options: [],
			};
		});
		return { mode, ids, until, entries };
	}
	command(msg: Record<string, unknown>) {
		const s = this.store.read();
		check(
			s.generation === msg.generation && s.generation === this.cfg.generation,
			"conflict",
		);
		if (msg.action === "dexMode") {
			const mode = config.shape.mode.parse(msg.value);
			const ids =
				mode === "trial"
					? config.shape.ids.min(1).parse(msg.ids)
					: mode === "paused"
						? this.cfg.ids
						: [];
			this.persist({ ...this.cfg, mode, ids });
			return {};
		}
		const b = s.books.find((v) => v.id === msg.id);
		check(b && b.revision === msg.revision && eligible(b), "conflict");
		if (msg.action === "dexRetry") {
			this.persist({
				...this.cfg,
				jobs: this.cfg.jobs.filter((v) => v.id !== b.id),
			});
			return {};
		}
		const choice = this.view([b]).entries[0]?.options.find(
			(v) => v.id === msg.value,
		);
		check(msg.action === "dexPick" && choice);
		return mutate(this.store, {
			...msg,
			action: "cover",
			op: "ref",
			value: reference(choice),
		});
	}
	async image(msg: Record<string, unknown>, fetchArt = thumbnail) {
		const cfg = this.cfg,
			s = this.store.read();
		const b = s.books.find((v) => v.id === msg.id);
		check(
			this.enabled() &&
				b &&
				cfg.generation === s.generation &&
				(cfg.mode === "all" || cfg.ids.includes(b.id)),
		);
		const target = msg.value
			? this.view([b]).entries[0]?.options.find((o) => o.id === msg.value)
			: parseRef(b.cover.ref);
		check(target);
		check(Date.now() >= Math.max(this.next, cfg.until), "wait");
		this.next = Date.now() + 600;
		try {
			const bytes = await fetchArt(target);
			check(
				this.enabled() &&
					this.cfg.mode === cfg.mode &&
					this.cfg.ids === cfg.ids &&
					this.store.read().generation === s.generation,
			);
			return bytes;
		} catch (e) {
			if (e instanceof Slow && this.store.read().generation === cfg.generation)
				this.persist({ ...this.cfg, until: Date.now() + e.delay });
			throw e;
		}
	}
	async tick(provider = lookupManga) {
		const cfg = this.cfg;
		if (!this.enabled() || Date.now() < Math.max(cfg.until, this.next)) return;
		const s = this.store.read();
		if (cfg.generation !== s.generation) return;
		const id = this.view(s.books).entries.find(
			(j) => j.status === "queued",
		)?.id;
		const b = s.books.find((v) => v.id === id);
		if (!b) return;
		this.next = Date.now() + 600;
		const ids = [
			...new Set(b.sources.map((v) => providerId(v.url)).filter(Boolean)),
		];
		const source = ids.length === 1 ? ids[0] : undefined;
		const entry: z.infer<typeof job> = {
			id: b.id,
			stamp: stamp(b),
			status: "network",
			options: [],
		};
		let until = cfg.until,
			ref = "";
		try {
			const result = assess(
				[b.title, ...b.aliases],
				await provider(b.title, source),
				source,
			);
			entry.options = result.options.map((v) => option.parse(v));
			entry.status = entry.options.length ? "review" : "empty";
			// Title agreement alone cannot distinguish editions or sequels.
			if (
				source &&
				result.choice?.names.some((n) =>
					[b.title, ...b.aliases].map(canon).includes(canon(n)),
				)
			) {
				ref = reference(result.choice);
				entry.status = "matched";
			}
		} catch (e) {
			if (e instanceof Slow) {
				until = Date.now() + e.delay;
				entry.status = "rate";
			} else if (
				e instanceof SyntaxError ||
				e instanceof TypeError ||
				(e instanceof Error && e.message === "metadata")
			)
				entry.status = "metadata";
		}
		const current = this.store.read(),
			book = current.books.find((v) => v.id === id);
		if (
			until > cfg.until &&
			current.generation === cfg.generation &&
			(this.cfg !== cfg || book?.revision !== b.revision || !eligible(book))
		)
			this.persist({ ...this.cfg, until });
		if (
			this.cfg !== cfg ||
			current.generation !== cfg.generation ||
			!book ||
			book.revision !== b.revision ||
			!eligible(book)
		)
			return;
		if (ref)
			mutate(this.store, {
				generation: s.generation,
				id,
				revision: b.revision,
				action: "cover",
				op: "ref",
				value: ref,
			});
		this.persist({
			...cfg,
			until,
			jobs: [...cfg.jobs.filter((v) => v.id !== id), entry],
		});
	}
}
