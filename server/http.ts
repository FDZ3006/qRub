import { brandFiles } from "../src/branding.ts";
import { jackets } from "./jackets.ts";
import { Intake } from "./intake.ts";
import { bridge } from "./bridge.ts";
import { demoPage, readerScript } from "./demo.ts";
import { Discovery } from "./discovery.ts";
import { createServer, type IncomingMessage } from "node:http";
import { join } from "node:path";
import { readFileSync, realpathSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { Store, candidateRoot, personal, check, sha } from "./state.ts";
import { mutate, view } from "./service.ts";
import { tick, recover, raster, fetchImage, Slow } from "./covers.ts";
import { stage, replace, pack, exportData } from "./backup.ts";

async function body(req: IncomingMessage, max: number) {
	let size = 0;
	const chunks = [];
	for await (const part of req) {
		size += part.length;
		check(size <= max, "limit");
		chunks.push(part);
	}
	return Buffer.concat(chunks);
}
export function serve(store: Store, port: number) {
	const live = store.root === personal;
	const candidate =
		(port === 4286 || (port === 4296 && store.root.startsWith("/tmp/qrub-"))) &&
		(store.root === candidateRoot || store.root.startsWith("/tmp/qrub-"));
	check(store.root !== candidateRoot || candidate);
	check(
		live
			? port !== 4286 && port >= 4200 && port <= 4299
			: candidate || port === 0 || port === 4282 || port === 4285,
	);
	check(store.read().version === 2, "migration-required");
	const jacket = candidate ? jackets(store) : undefined;
	const intake = candidate ? new Intake(store) : undefined;
	const companion =
		!live && (port === 4285 || candidate) ? bridge(store, intake) : null;
	if (!candidate) recover(store);
	let dex = new Discovery(store);
	let preview:
		| {
				token: string;
				hash: string;
				expires: number;
				staged: Awaited<ReturnType<typeof stage>>;
		  }
		| undefined;
	let nextImage = 0;
	const images = new Map<number, Buffer>();
	const dist = join(import.meta.dirname, "../build");
	check(
		realpathSync(dist) === dist &&
			realpathSync(join(dist, "index.html")) === join(dist, "index.html"),
	);
	const html = readFileSync(join(dist, "index.html"), "utf8");
	const staticFiles = new Set(
		[...html.matchAll(/"(\/assets\/[\w.-]+\.(?:css|js))"/g)].map((m) => m[1]),
	);
	const server = createServer(async (req, res) => {
		res.setHeader(
			"Content-Security-Policy",
			"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
		);
		res.setHeader("Referrer-Policy", "no-referrer");
		res.setHeader("X-Content-Type-Options", "nosniff");
		res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
		res.setHeader("Cache-Control", "no-store");
		const send = (v: unknown, code = 200, type = "application/json") => {
			res.writeHead(code, { "Content-Type": type });
			res.end(type === "application/json" ? JSON.stringify(v) : v);
		};
		try {
			const host = req.headers.host,
				addr = server.address();
			check(addr && typeof addr === "object");
			if (
				companion &&
				req.url === "/companion" &&
				req.method === "POST" &&
				host === "localhost:" + addr.port
			) {
				const origin = req.headers.origin;
				if (
					!origin ||
					!/^chrome-extension:\/\/[a-p]{32}$/.test(origin) ||
					req.headers["x-qrub"] !== "companion-v1" ||
					req.headers["content-type"] !== "application/json"
				)
					return send({}, 403);
				try {
					return send(
						await companion.handle(
							origin,
							req.headers.authorization,
							JSON.parse((await body(req, intake ? 16e6 : 4e6)).toString()),
						),
					);
				} catch (e) {
					const reason = e instanceof Error ? e.message : "";
					return send(
						{},
						reason === "conflict" ? 409 : reason === "denied" ? 403 : 400,
					);
				}
			}

			if (
				!["localhost:" + addr.port, "127.0.0.1:" + addr.port].includes(
					host || "",
				) ||
				(req.headers.origin !== undefined &&
					req.headers.origin !== "http://" + host) ||
				!["same-origin", "none", undefined].includes(
					req.headers["sec-fetch-site"],
				)
			)
				return send({}, 403);
			const url = req.url || "";
			if (req.method === "GET") {
				if (!candidate && companion && url.startsWith("/demo/")) {
					if (url === "/demo/reader.js")
						return send(readerScript, 200, "text/javascript");
					const page = demoPage(url, store);
					if (page) return send(page, 200, "text/html; charset=utf-8");
				}
				if (url === "/") return send(html, 200, "text/html; charset=utf-8");
				if (staticFiles.has(url) || Object.hasOwn(brandFiles, url)) {
					const p = join(dist, url);
					check(realpathSync(p) === p);
					return send(
						readFileSync(p),
						200,
						brandFiles[url] ||
							(url.endsWith("css") ? "text/css" : "text/javascript"),
					);
				}
				if (url === "/health") return send({ ready: true });
				const id = url.match(/^\/media\/([a-f0-9]{64})$/)?.[1];
				if (id && req.headers["sec-fetch-site"] === "same-origin") {
					const img = store.asset(id);
					if (img) return send(img, 200, "image/webp");
				}
				if (url === "/api" && req.headers["x-qrub"] === "1") {
					const s = store.read();
					return send({
						...view(s),
						demo: !live && !candidate,
						candidate,
						pending: intake?.pending(),
						reading: companion?.reading(s),
						dex: dex.view(s.books),
					});
				}
				return send({}, 404);
			}
			if (
				req.method !== "POST" ||
				req.headers.origin !== "http://" + host ||
				req.headers["x-qrub"] !== "1"
			)
				return send({}, 403);
			if (jacket && url === "/api/jacket")
				return send(
					await jacket(JSON.parse((await body(req, 4096)).toString())),
					200,
					"image/webp",
				);
			if (intake && url === "/api/intake")
				return send(
					await intake.handle(JSON.parse((await body(req, 16e6)).toString())),
				);
			if (url === "/api/preview") {
				preview = undefined;
				const raw = (await body(req, 200e6)).toString();
				const staged = await stage(store, raw);
				const old = store.read();
				preview = {
					token: randomUUID(),
					expires: Date.now() + 120000,
					hash: sha(JSON.stringify(old)),
					staged,
				};
				const ids = new Set(old.books.map((b) => b.id));
				return send({
					token: preview.token,
					current: old.books.length,
					incoming: staged.s.books.length,
					overlap: staged.s.books.filter((b) => ids.has(b.id)).length,
					images: staged.images.size,
				});
			}
			check(url === "/api");
			const msg = JSON.parse((await body(req, 9e6)).toString());
			if (candidate && msg.action === "mode") check(msg.value === "off");
			if (companion && ["pair", "revoke"].includes(msg.action))
				return send(companion.manage(msg.action === "revoke"));
			if (msg.action === "cancel") {
				preview = undefined;
				return send({});
			}
			if (msg.action === "replace") {
				check(
					preview &&
						preview.token === msg.token &&
						msg.confirm === true &&
						preview.expires > Date.now(),
					"conflict",
				);
				if (intake) check(!intake.pending(), "conflict");
				replace(store, preview.staged, preview.hash);
				preview = undefined;
				images.clear();
				dex = new Discovery(store);
				return send({});
			}
			if (msg.action === "export") {
				const format = z.enum(["csv", "json", "portable"]).parse(msg.value);
				const text = pack(store, format);
				return send({ name: exportData(store, format, text), text });
			}
			if (typeof msg.action === "string" && msg.action.startsWith("dex")) {
				check(live);
				if (msg.action === "dexImage")
					return send(await dex.image(msg), 200, "image/webp");
				return send(dex.command(msg));
			}
			if (msg.action === "image") {
				const s = store.read();
				check(
					live &&
						s.mode === "on" &&
						s.books.some((b) =>
							[b.cover.choice, ...(b.cover.options ?? [])].some(
								(c) => c && c.image === msg.value,
							),
						),
				);
				if (!images.has(msg.value)) {
					check(Date.now() >= nextImage, "wait");
					nextImage = Date.now() + 3500;
					const data = await fetchImage(msg.value).catch((e) => {
						if (e instanceof Slow) nextImage = Date.now() + e.delay;
						throw e;
					});
					check(
						store.read().mode === "on" &&
							store.read().generation === s.generation,
					);
					const oldest = images.keys().next().value;
					if (images.size >= 50 && oldest !== undefined) images.delete(oldest);
					images.set(msg.value, data);
				}
				return send(images.get(msg.value), 200, "image/webp");
			}
			const image =
				msg.action === "cover" && msg.data
					? await raster(Buffer.from(msg.data, "base64"))
					: undefined;
			const output = mutate(store, msg, image);
			if (msg.action === "mode" && msg.value !== "on") images.clear();
			return send(output);
		} catch (e) {
			const code = e instanceof Error ? e.message : "";
			send(
				{
					error: [
						"conflict",
						"duplicate",
						"limit",
						"missingAsset",
						"wait",
					].includes(code)
						? code
						: "invalid",
				},
				400,
			);
		}
	});
	let busy = false;
	const timer = live
		? setInterval(async () => {
				if (busy) return;
				busy = true;
				try {
					const jobs = await Promise.allSettled([tick(store), dex.tick()]);
					if (jobs.some((j) => j.status === "rejected"))
						console.warn("Cover queue unavailable");
				} catch {
					console.warn("Cover queue unavailable");
				} finally {
					busy = false;
				}
			}, 5000)
		: null;
	server.on("close", () => {
		if (timer) clearInterval(timer);
		store.db.close();
	});
	return server.listen(port, "127.0.0.1");
}
if (import.meta.main) {
	process.umask(0o077);
	try {
		check(process.env.QRUB_LOCAL_LAUNCHER === "1", "launcher");
		const port = Number(process.argv[2] ?? 4273);
		const app = serve(new Store(personal), port);
		app.on("listening", () => console.log("qRub http://localhost:" + port));
		app.on("error", () => {
			console.error("Port unavailable");
			process.exit(1);
		});
		for (const sig of ["SIGTERM", "SIGINT"]) process.on(sig, () => app.close());
	} catch {
		console.error(
			"Cannot open library or build. Check setup and backup before recovery.",
		);
		process.exitCode = 1;
	}
}
