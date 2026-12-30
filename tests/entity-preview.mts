// Loopback only. No real provider, persistent server state or outbound fetch.
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { generateKeyPair, exportJWK, SignJWT } from "jose";
import { fixtureDB } from "./d1.mjs";
import { seed } from "./sync-fixture.mts";
import worker from "../dist/edge/worker.mjs";

const origin = "https://preview.invalid";
const hash = (s: string) => createHash("sha256").update(s).digest("base64url");
// Match the lifetime of the Worker fixture’s cached test key.
const signingKey = generateKeyPair("RS256");
export async function preview(port = 0, source = seed(4, 2)) {
	const { privateKey, publicKey } = await signingKey;
	const key = await exportJWK(publicKey);
	const codes = new Map<string, string>();
	const original = globalThis.fetch;
	globalThis.fetch = async (input, init) => {
		if (String(input) === "https://www.googleapis.com/oauth2/v3/certs")
			return Response.json({
				keys: [{ ...key, kid: "preview", alg: "RS256" }],
			});
		if (String(input) !== "https://oauth2.googleapis.com/token")
			throw Error("No network");
		const code = new URLSearchParams(String(init?.body)).get("code") ?? "";
		const nonce = codes.get(code);
		codes.delete(code);
		if (!nonce) throw Error("No transaction");
		const now = Math.floor(Date.now() / 1000);
		const id_token = await new SignJWT({
			nonce,
			auth_time: now,
			email_verified: true,
			email: "reader@example.invalid",
		})
			.setProtectedHeader({ alg: "RS256", kid: "preview" })
			.setIssuer("https://accounts.google.com")
			.setSubject("synthetic")
			.setAudience("preview")
			.setIssuedAt(now)
			.setExpirationTime("5m")
			.sign(privateKey);
		return Response.json({ id_token });
	};
	const DB = fixtureDB(),
		owner = crypto.randomUUID().replaceAll("-", "").repeat(2);
	DB.db.exec(readFileSync("beta/entities.sql", "utf8"));
	DB.db
		.prepare("INSERT INTO accounts VALUES(?,?,1)")
		.run(owner, hash("https://accounts.google.com|synthetic"));
	const env = {
		DB,
		AUTH_MODE: "google",
		ENTITY_SYNC: "enabled",
		BETA_ORIGIN: origin,
		REGISTRATION: "open",
		GOOGLE_CLIENT_ID: "preview",
		GOOGLE_CLIENT_SECRET: crypto.randomUUID(),
		ASSETS: {
			fetch(req: Request) {
				const path = new URL(req.url).pathname;
				const file = path === "/" ? "/index.html" : path;
				const type = file.endsWith(".js")
					? "text/javascript"
					: file.endsWith(".css")
						? "text/css"
						: "text/html";
				return new Response(readFileSync("dist/site" + file), {
					headers: { "content-type": type },
				});
			},
		},
	};
	const session = hash(crypto.randomUUID());
	DB.db
		.prepare("INSERT INTO sessions VALUES(?,?,?,?)")
		.run(hash(session), owner, Date.now(), Date.now());
	const body = JSON.stringify({ action: "enable", source });
	const response = await worker.fetch(
		new Request(origin + "/entities", {
			method: "POST",
			body,
			headers: {
				cookie: "__Host-qrub=" + session,
				origin,
				"x-qrub-profile": owner,
				"content-type": "application/json",
				"content-length": String(body.length),
			},
		}),
		env,
	);
	if (!response.ok)
		throw Error("Fixture initialization failed " + response.status);
	DB.db.prepare("DELETE FROM sessions WHERE owner=?").run(owner);
	const timer = setInterval(
		() => worker.scheduled({}, env).catch(() => {}),
		15000,
	);
	timer.unref();
	const jar = new Map<string, Map<string, string>>();
	const cookieName = "qrub-uat-" + crypto.randomUUID();
	const server = createServer(async (req, res) => {
		try {
			const address = server.address();
			if (!address || typeof address === "string") throw Error();
			const host = "localhost:" + address.port;
			if (
				req.headers.host !== host ||
				(req.headers.origin && req.headers.origin !== "http://" + host) ||
				!["GET", "POST"].includes(req.method ?? "") ||
				(req.method === "POST" && !req.headers.origin)
			)
				throw Error();
			const path = req.url ?? "/";
			if (!/^\/(?!\/)/.test(path) || new URL(path, origin).origin !== origin)
				throw Error();
			let id = req.headers.cookie
				?.split(/;\s*/)
				.find((c) => c.startsWith(cookieName + "="))
				?.split("=")[1];
			if (!id || !jar.has(id)) {
				id = crypto.randomUUID();
				jar.set(id, new Map());
				res.setHeader(
					"Set-Cookie",
					cookieName + "=" + id + "; HttpOnly; SameSite=Strict; Path=/",
				);
			}
			const cookies = jar.get(id)!;
			const chunks = [];
			let size = 0;
			for await (const c of req) {
				size += c.length;
				if (size > 1800000) throw Error();
				chunks.push(c);
			}
			const headers = new Headers({
				origin,
				cookie: Array.from(cookies, ([k, v]) => k + "=" + v).join("; "),
			});
			for (const k of ["content-type", "x-qrub-profile"])
				if (req.headers[k]) headers.set(k, String(req.headers[k]));
			if (size) headers.set("content-length", String(size));
			const result = await worker.fetch(
				new Request(origin + path, {
					method: req.method,
					headers,
					body: size ? Buffer.concat(chunks) : undefined,
				}),
				env,
			);
			for (const c of result.headers.getSetCookie()) {
				const [k, v] = c.split(";")[0].split("=");
				cookies.set(k, v);
			}
			res.statusCode = result.status;
			for (const [k, v] of result.headers)
				if (k !== "set-cookie") res.setHeader(k, v);
			res.setHeader(
				"Content-Security-Policy",
				"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' blob:; manifest-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
			);
			const location = result.headers.get("location");
			if (location?.startsWith("https://accounts.google.com/")) {
				const params = new URL(location).searchParams,
					code = crypto.randomUUID();
				codes.set(code, params.get("nonce")!);
				res.setHeader(
					"Location",
					"/auth/google/callback?code=" +
						code +
						"&state=" +
						params.get("state"),
				);
			}
			if (
				path === "/" &&
				result.headers.get("content-type")?.includes("text/html")
			) {
				const text = await result.text();
				res.end(
					text
						.replace("Close the tabs.", "Local preview.")
						.replace(
							"Your first sign-in creates a free qRub account. Sync is optional.",
							"Synthetic library only. No Google connection. Use fictional data.",
						)
						.replace("Continue with Google", "Open test account"),
				);
			} else res.end(Buffer.from(await result.arrayBuffer()));
		} catch {
			res.writeHead(403);
			res.end();
		}
	});
	server.listen(port, "127.0.0.1");
	await once(server, "listening");
	const address = server.address();
	if (!address || typeof address === "string") throw Error();
	return {
		url: "http://localhost:" + address.port,
		db: DB.db,
		owner,
		close() {
			clearInterval(timer);
			server.close();
			globalThis.fetch = original;
			DB.db.close();
		},
	};
}
if (import.meta.main) {
	const app = await preview(Number(process.env.QRUB_PREVIEW_PORT || 4394));
	console.log("Synthetic qRub preview", app.url);
}
