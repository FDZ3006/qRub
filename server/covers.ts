import { jacketReference } from "../src/reading.ts";
import { request } from "node:https";
import { lookup } from "node:dns/promises";
import ip from "ipaddr.js";
import sharp from "sharp";
import {
	candidate,
	normalize,
	type Candidate,
	type Book,
} from "../src/domain.ts";
import { check, type Store, type State } from "./state.ts";

export async function raster(buf: Buffer, encode = true) {
	check(buf.length <= 6e6 && buf.length > 0);
	const image = sharp(buf, { limitInputPixels: 16000000, failOn: "warning" });
	const m = await image.metadata();
	check(
		["jpeg", "png", "webp"].includes(m.format) &&
			m.width >= 32 &&
			m.height >= 32 &&
			m.width <= 6000 &&
			m.height <= 6000 &&
			(!m.pages || m.pages === 1),
	);
	if (!encode) {
		check(m.format === "webp");
		await image.stats();
		return buf;
	}
	return image
		.rotate()
		.resize(640, 960, { fit: "inside", withoutEnlargement: true })
		.webp({ quality: 88 })
		.toBuffer();
}
export const art = (id: number) =>
	"https://covers.openlibrary.org/b/id/" + id + "-M.jpg?default=false";
export function allowed(u: URL) {
	return (
		u.protocol === "https:" &&
		!u.port &&
		!u.username &&
		!u.password &&
		(!!jacketReference({ state: "restricted", ref: u.href }) ||
			(u.hostname === "api.mangadex.org" && u.pathname === "/manga") ||
			(u.hostname === "uploads.mangadex.org" &&
				/^\/covers\/[a-f0-9-]{36}\/[a-f0-9-]{36}\.(?:jpg|png|jpeg|webp)\.256\.jpg$/.test(
					u.pathname,
				) &&
				!u.search) ||
			(u.hostname === "openlibrary.org" && u.pathname === "/search.json") ||
			(u.hostname === "covers.openlibrary.org" &&
				/^\/b\/id\/\d{1,10}-M\.jpg$/.test(u.pathname)) ||
			(u.hostname === "archive.org" &&
				/^[/]download[/]m_covers_[0-9]+[/]m_covers_[0-9]+_[0-9]+[.]zip[/][0-9]+-M[.]jpg$/.test(
					u.pathname,
				) &&
				!u.search) ||
			(/^ia\d+\.us\.archive\.org$/.test(u.hostname) &&
				u.pathname === "/view_archive.php" &&
				/^\/\d+\/items\/m_covers_\d+\/m_covers_\d+_\d+\.zip$/.test(
					u.searchParams.get("archive") || "",
				) &&
				/^\d+-M\.jpg$/.test(u.searchParams.get("file") || "")))
	);
}
export function publicIP(address: string) {
	return ip.process(address).range() === "unicast";
}
export class Slow extends Error {
	delay: number;
	constructor(delay: number) {
		super();
		this.delay = delay;
	}
}
export async function get(u: URL, hops = 0): Promise<Buffer> {
	check(allowed(u) && hops <= 3);
	const all = await Promise.race([
		lookup(u.hostname, { all: true, family: 4 }),
		new Promise<never>((_, reject) =>
			setTimeout(() => reject(Error("dns")), 6000).unref(),
		),
	]);
	check(all.length && all.every((a) => publicIP(a.address)));
	const result = await new Promise<Buffer | URL>((ok, no) => {
		const req = request(
			u,
			{
				agent: false,
				minVersion: u.hostname.endsWith("mangadex.org") ? "TLSv1.3" : "TLSv1.2",
				family: 4,
				lookup: (_h, _o, cb) => cb(null, all[0].address, 4),
				signal: AbortSignal.timeout(12000),
				headers: {
					"User-Agent": "qRub/0.1.0-alpha.2 (personal reading tracker)",
				},
			},
			(res) => {
				const status = res.statusCode ?? 0;
				if (status !== 200) {
					res.destroy();
					try {
						if (status >= 300 && status < 400 && res.headers.location) {
							ok(new URL(res.headers.location, u));
							return;
						}
						const r = res.headers["retry-after"];
						if (status === 429 || r) {
							no(
								new Slow(
									Math.max(
										60000,
										Number(res.headers["x-ratelimit-retry-after"]) * 1000 -
											Date.now() || 0,
										Number(r) * 1000 || Date.parse(r || "") - Date.now() || 0,
									),
								),
							);
							return;
						}
						no(Error("provider " + status));
					} catch {
						no(Error("redirect"));
					}
					return;
				}
				const buffers: Buffer[] = [];
				let size = 0;
				res.on("data", (chunk) => {
					size += chunk.length;
					if (size > 4000000) res.destroy(Error("size"));
					else buffers.push(chunk);
				});
				res.on("error", no);
				res.on("end", () => ok(Buffer.concat(buffers)));
			},
		);
		req.on("error", no);
		req.end();
	});
	if (Buffer.isBuffer(result)) return result;
	check(
		u.hostname !== "cdn.asurascans.com" &&
			result.hostname !== "cdn.asurascans.com",
	);
	check(
		result.hostname !== "openlibrary.org" && u.hostname !== "openlibrary.org",
	);
	check(
		!u.hostname.endsWith("mangadex.org") &&
			!result.hostname.endsWith("mangadex.org"),
	);
	return get(result, hops + 1);
}
export const fetchImage = async (id: number) =>
	raster(await get(new URL(art(id))));
export function safeQuery(title: string) {
	return (
		title.length <= 160 && !/(https?:|www\.|@|[?&=\/\\]|\btoken\b)/i.test(title)
	);
}
export async function search(titles: string[]) {
	check(titles.length > 0 && titles.length <= 8 && titles.every(safeQuery));
	const q = titles
		.map((t) => 'title:"' + t.replace(/["\\]/g, " ") + '"')
		.join(" OR ");
	const url = new URL("https://openlibrary.org/search.json");
	url.search = new URLSearchParams({
		q,
		fields: "key,title,cover_i,author_name",
		limit: String(titles.length * 6),
	}).toString();
	const json = JSON.parse((await get(url)).toString());
	return json.docs.flatMap(
		(d: {
			title: string;
			key: string;
			cover_i: number;
			author_name: string[];
		}) => {
			const v = candidate.safeParse({
				title: d.title,
				author: d.author_name?.[0] ?? "",
				work: d.key?.split("/").pop(),
				image: d.cover_i,
			});
			return v.success ? [v.data] : [];
		},
	) as Candidate[];
}
export function choose(b: Book, options: Candidate[]) {
	const supported = options.filter(
		(o) =>
			[b.title, ...b.aliases].some(
				(n) => normalize(o.title) === normalize(n),
			) &&
			b.sources.some(
				(s) =>
					new URL(s.url).origin === "https://openlibrary.org" &&
					new URL(s.url).pathname.split("/").slice(1, 3).join("/") ===
						"works/" + o.work,
			),
	);
	return supported.length === 1 ? supported[0] : undefined;
}
export function enqueue(b: Book, mode: State["mode"]) {
	if (
		mode !== "on" ||
		b.archived ||
		b.cover.locked ||
		b.cover.state !== "missing"
	)
		return;
	b.cover = {
		state:
			safeQuery(b.title) && !b.title.startsWith("[") ? "queued" : "restricted",
		locked: false,
		tries: 0,
		next: 0,
	};
}
export function changeMode(s: State, mode: State["mode"]) {
	s.mode = mode;
	for (const b of s.books) {
		if (b.cover.state === "loading") b.cover.state = "queued";
		enqueue(b, mode);
	}
}
export function recover(store: Store) {
	if (store.read().books.some((b) => b.cover.state === "loading"))
		store.transaction((s) => changeMode(s, s.mode));
}
export async function tick(store: Store, provider = search, now = Date.now()) {
	const current = store.read();
	if (current.mode !== "on" || current.next > now) return;
	const jobs = current.books
		.filter(
			(b) =>
				!b.archived &&
				!b.cover.locked &&
				b.cover.state === "queued" &&
				b.cover.next <= now,
		)
		.sort((a, b) => b.activity - a.activity)
		.slice(0, 8);
	if (!jobs.length) return;
	const token = now + 60000;
	store.transaction((s) => {
		for (const job of jobs) {
			const b = s.books.find((v) => v.id === job.id);
			check(b);
			check(
				s.mode === "on" &&
					b.cover.state === "queued" &&
					b.revision === job.revision,
			);
			b.cover.state = "loading";
			b.cover.next = token;
			s.next = token;
		}
	});
	let result: Candidate[] | undefined,
		delay = 0;
	try {
		result = await provider(jobs.map((job) => job.title));
	} catch (e) {
		if (e instanceof Slow) delay = e.delay;
	}
	store.transaction((s) => {
		if (s.generation !== current.generation) return;
		if (delay) s.next = Math.max(s.next, now + delay);
		for (const job of jobs) {
			const b = s.books.find((v) => v.id === job.id);
			if (
				b?.cover.state !== "loading" ||
				b.cover.next !== token ||
				s.generation !== current.generation
			)
				continue;
			const c = b.cover;
			if (
				s.mode !== "on" ||
				b.revision !== job.revision ||
				c.locked ||
				b.archived
			) {
				c.state = "queued";
				continue;
			}
			if (result) {
				const candidates = result
					.filter(
						(c) =>
							[b.title, ...b.aliases].some(
								(n) => normalize(c.title) === normalize(n),
							) || normalize(c.title).includes(normalize(b.title)),
					)
					.slice(0, 6);
				const choice = choose(b, candidates);
				c.state = choice
					? "matched"
					: candidates.length
						? "ambiguous"
						: "failed";
				if (choice) c.choice = choice;
				else c.options = candidates;
			} else {
				c.tries++;
				c.state = c.tries >= 3 ? "failed" : "queued";
				c.next = now + Math.max(delay, 60000 * 2 ** c.tries);
				s.next = Math.max(token, now + delay);
			}
		}
	});
}
