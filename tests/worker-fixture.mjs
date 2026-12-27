import { fixtureDB } from "./d1.mjs";
import { readFileSync } from "node:fs";
import { generateKeyPair, exportJWK, SignJWT } from "jose";
import worker from "../dist/edge/worker.mjs";

import { createHash } from "node:crypto";
export async function fixture(origin, google = false) {
	const { publicKey, privateKey } = await generateKeyPair("RS256");
	const key = await exportJWK(publicKey);
	const issuer = "https://fixture.cloudflareaccess.com";
	const env = {
		DB: fixtureDB(),
		BETA_ORIGIN: origin,
		ACCESS_ISSUER: issuer,
		ACCESS_AUD: "fixture",
		INVITED_EMAILS: "a@example.org,b@example.org",
		ASSETS: {
			fetch(req) {
				const path = new URL(req.url).pathname;
				const file = path === "/" ? "/index.html" : path;
				const type = file.endsWith(".js")
					? "text/javascript"
					: file.endsWith(".css")
						? "text/css"
						: "text/html";
				return new Response(readFileSync("dist/site" + file), {
					headers: { "Content-Type": type },
				});
			},
		},
	};
	const tokens = new Map();
	if (google) {
		Object.assign(env, {
			AUTH_MODE: "google",
			LEGACY_OWNER: "a".repeat(64),
			GOOGLE_CLIENT_ID: "fixture",
			GOOGLE_CLIENT_SECRET: "test",
			REGISTRATION: "open",
		});
		for (const account of ["a", "b"]) {
			const owner = account.repeat(64),
				sid = account.repeat(43);
			env.DB.prepare("INSERT INTO accounts VALUES(?,?,?)")
				.bind(owner, account, account === "a" ? 1 : 0)
				.run();
			env.DB.prepare("INSERT INTO sessions VALUES(?,?,?,?)")
				.bind(
					createHash("sha256").update(sid).digest("base64url"),
					owner,
					Date.now(),
					Date.now(),
				)
				.run();
			tokens.set(account, sid);
		}
		return (req, account) =>
			worker.fetch(
				new Request(req.url(), {
					method: req.method(),
					body: req.postDataBuffer(),
					headers: {
						...req.headers(),
						...(req.postDataBuffer()
							? { "content-length": String(req.postDataBuffer().length) }
							: {}),
						cookie: "__Host-qrub=" + (tokens.get(account) ?? ""),
					},
				}),
				env,
			);
	}

	for (const account of ["a", "b"]) {
		tokens.set(
			account,
			await new SignJWT({ email: account + "@example.org" })
				.setProtectedHeader({ alg: "RS256", kid: "one" })
				.setIssuedAt()
				.setExpirationTime("10m")
				.setSubject(account)
				.setAudience(env.ACCESS_AUD)
				.setIssuer(issuer)
				.sign(privateKey),
		);
	}
	// This runs in the disposable test process. Only serve the synthetic key.
	globalThis.fetch = async (url) => {
		if (String(url) !== issuer + "/cdn-cgi/access/certs")
			throw Error("Unexpected request");
		return Response.json({ keys: [{ ...key, kid: "one", alg: "RS256" }] });
	};
	return (req, account) =>
		worker.fetch(
			new Request(req.url(), {
				method: req.method(),
				body: req.postDataBuffer(),
				headers: {
					...req.headers(),
					...(req.postDataBuffer()
						? { "content-length": String(req.postDataBuffer().length) }
						: {}),
					"cf-access-jwt-assertion": tokens.get(account) ?? "",
				},
			}),
			env,
		);
}
