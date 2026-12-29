import { brandFiles } from "../src/branding.ts";
// Loopback fixture. Never deploy this module or bind it to a public interface.
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const base = fileURLToPath(new URL("../dist/site/", import.meta.url));
import { validDex, read } from "../companion/dex.js";
import { compareDex } from "../companion/comparison.js";
export function preview() {
	let nextCheck = 0;
	const server = createServer(async (req, res) => {
		res.setHeader("Cache-Control", "no-store");
		res.setHeader("Referrer-Policy", "no-referrer");
		res.setHeader(
			"Content-Security-Policy",
			"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' https://openlibrary.org/search.json; manifest-src 'self'; img-src 'self' blob: https:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
		);
		const host = "localhost:" + server.address().port;
		if (
			req.url === "/mangadex" &&
			req.method === "POST" &&
			req.headers.host === host &&
			req.headers.origin === "http://" + host
		) {
			const dex = req.headers["x-manga-id"],
				language = req.headers["x-manga-language"];
			res.setHeader("content-type", "application/json");
			if (!validDex(dex, language)) return res.writeHead(400).end("{}");
			if (Date.now() < nextCheck)
				return res
					.writeHead(429, {
						"Retry-After": String(
							Math.ceil((nextCheck - Date.now()) / 1000) || 1,
						),
					})
					.end("{}");
			nextCheck = Date.now() + 3400;
			try {
				const result = await compareDex({ dex, language }, (url) =>
					read(url, true, {
						"User-Agent": "qRub/1.1 (+https://github.com/FDZ3006/qRub)",
						Accept: "application/json",
					}),
				);
				res.end(JSON.stringify(result));
			} catch (e) {
				if (e.message === "rate")
					res.setHeader("Retry-After", e.retryAfter || "60");
				res
					.writeHead(e.message === "rate" ? 429 : 502)
					.end(JSON.stringify({ issue: "unavailable" }));
			}
			return;
		}
		if (
			req.headers.host !== host ||
			req.method !== "GET" ||
			(req.headers.origin && req.headers.origin !== "http://" + host)
		) {
			res.writeHead(403).end();
			return;
		}
		if (req.url === "/session") {
			res.setHeader("Content-Type", "application/json");
			res.end(
				JSON.stringify({
					subject: "a".repeat(64),
					expires: Date.now() + 3600000,
					preview: true,
				}),
			);
			return;
		}
		const file = ["/", "/demo"].includes(req.url) ? "index.html" : req.url;
		try {
			if (
				!Object.hasOwn(brandFiles, file) &&
				file !== "index.html" &&
				!/^\/assets\/[\w-]+\.(css|js)$/.test(file)
			)
				throw Error();
			const bytes = readFileSync(join(base, file));
			res.setHeader(
				"Content-Type",
				brandFiles[file] ||
					(file.endsWith("js")
						? "text/javascript"
						: file.endsWith("css")
							? "text/css"
							: "text/html; charset=utf-8"),
			);
			res.end(bytes);
		} catch {
			res.writeHead(404).end();
		}
	});
	return server;
}
if (import.meta.main)
	preview().listen(4287, "127.0.0.1", () =>
		console.log("Local preview http://localhost:4287"),
	);
