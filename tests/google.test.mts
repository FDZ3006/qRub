import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { generateKeyPair, SignJWT, exportJWK } from "jose";
import { fixtureDB } from "./d1.mjs";
import worker from "../beta/worker.mjs";

test("Google links an existing owner once, preserves 55 records and isolates self-service accounts", async (t) => {
	const db = fixtureDB(),
		origin = "https://read.example.org",
		issuer = "https://link.cloudflareaccess.com";
	const owner = createHash("sha256")
		.update(issuer + "|owner")
		.digest("hex");
	const env = {
		DB: db,
		BETA_ORIGIN: origin,
		AUTH_MODE: "link",
		LEGACY_OWNER: owner,
		ACCESS_ISSUER: issuer,
		ACCESS_AUD: "access",
		INVITED_EMAILS: "reader@example.org",
		GOOGLE_CLIENT_ID: "app",
		GOOGLE_CLIENT_SECRET: "fixture",
		REGISTRATION: "closed",
	};
	const payload = gzipSync(
		JSON.stringify({
			state: {
				books: Array.from({ length: 55 }, (_, i) => ({
					id: i,
					position: i + 0.5,
					favorite: true,
					archived: i === 1,
				})),
				history: [1],
			},
			revision: 5,
			files: {},
			meta: {},
		}),
	).toString("base64");
	db.prepare("INSERT INTO libraries VALUES(?,?,?)")
		.bind(owner, "unchanged", payload)
		.run();
	const { privateKey, publicKey } = await generateKeyPair("RS256"),
		key = await exportJWK(publicKey);
	let authTime: number | undefined;
	const token = (sub, iss, aud, nonce = "") =>
		new SignJWT({
			nonce,
			auth_time: authTime,
			email: "reader@example.org",
			email_verified: true,
		})
			.setProtectedHeader({ alg: "RS256", kid: "test" })
			.setIssuedAt(Math.floor(Date.now() / 1000) + (aud === "app" ? 2 : 0))
			.setExpirationTime("10m")
			.setIssuer(iss)
			.setAudience(aud)
			.setSubject(sub)
			.sign(privateKey);
	let assertion = await token("owner", issuer, "access"),
		subject = "g1",
		nonce = "",
		challenge = "";
	t.mock.method(globalThis, "fetch", async (url, opts) => {
		if (String(url) === "https://oauth2.googleapis.com/token") {
			assert.equal(opts.redirect, "manual");
			assert.equal(
				createHash("sha256")
					.update(new URLSearchParams(opts.body).get("code_verifier"))
					.digest("base64url"),
				challenge,
			);
			return Response.json({
				id_token: await token(
					subject,
					"https://accounts.google.com",
					"app",
					nonce,
				),
			});
		}
		assert.ok(
			[
				issuer + "/cdn-cgi/access/certs",
				"https://www.googleapis.com/oauth2/v3/certs",
			].includes(String(url)),
		);
		return Response.json({ keys: [{ ...key, kid: "test", alg: "RS256" }] });
	});
	const call = (
		path,
		cookie = "",
		method = "GET",
		body = undefined,
		profile = owner,
		site = origin,
	) =>
		worker.fetch(
			new Request(origin + path, {
				method,
				body,
				headers: {
					cookie,
					origin: site,
					"content-type": "application/x-www-form-urlencoded",
					"content-length": String(body?.length ?? 0),
					"cf-access-jwt-assertion": assertion,
					"cf-connecting-ip":
						path === "/auth/reverify" ? "192.0.2.2" : "192.0.2.1",
					"x-qrub-profile": profile,
				},
			}),
			env,
		);
	const first = (r) => r.headers.getSetCookie()[0].split(";")[0];
	async function begin(path = "/auth/google", binding = "") {
		const r = await call(path, binding, "POST");
		assert.equal(r.status, 303);
		const q = new URL(r.headers.get("location")).searchParams;
		nonce = q.get("nonce");
		challenge = q.get("code_challenge");
		return [
			"/auth/google/callback?code=fake&state=" + q.get("state"),
			first(r),
		];
	}
	assert.equal(
		(
			await call(
				"/auth/link",
				"",
				"POST",
				undefined,
				owner,
				"https://other.example",
			)
		).status,
		403,
	);
	const original = assertion;
	assertion = await token("wrong-owner", issuer, "access");
	assert.equal((await call("/session")).status, 403);
	assert.equal((await call("/auth/link", "", "POST")).status, 403);
	assertion = original;
	const [callback, browser] = await begin("/auth/link");
	assert.equal((await call(callback + "&state=second", browser)).status, 403);
	assert.equal((await call(callback + "&error=denied", browser)).status, 403);
	assert.equal((await call(callback)).status, 403);
	const confirmation = await call(callback, browser);
	assert.equal(confirmation.status, 200);
	assert.equal((await call(callback, browser)).status, 403);
	const body =
		"ticket=" +
		(await confirmation.text()).match(/name="ticket" value="([\w-]+)"/)[1];
	const confirm = () =>
		call("/auth/confirm", browser + "; " + first(confirmation), "POST", body);
	assert.equal(
		(
			await call(
				"/auth/confirm",
				browser,
				"POST",
				body,
				owner,
				"https://other.example",
			)
		).status,
		403,
	);
	const linked = await confirm();
	assert.equal(linked.status, 303);
	assert.equal((await confirm()).status, 403);
	assert.equal((await call("/session")).status, 403);
	env.AUTH_MODE = "google";
	assertion = "";
	const session = first(linked);
	const display = linked.headers
		.getSetCookie()
		.find((c) => c.startsWith("__Host-qrub-display="))
		.split(";")[0];
	assert.ok(!display.includes("reader"));
	assert.equal(
		(await (await call("/session", session + "; " + display)).json()).email,
		"reader@example.org",
	);
	assert.equal((await call("/session", display)).status, 403);
	assert.match(
		await (await call("/")).text(),
		/Sign in to qRub.*Continue with Google/s,
	);
	assert.match(
		linked.headers.getSetCookie()[0],
		/^__Host-qrub=.+; Path=\/; Secure; HttpOnly; SameSite=Lax/,
	);
	assert.equal((await call("/session", "__Host-qrub=fake")).status, 403);
	assert.equal(
		(
			await call(
				"/auth/logout",
				session,
				"POST",
				undefined,
				owner,
				"https://other.example",
			)
		).status,
		403,
	);
	assert.equal((await (await call("/session", session)).json()).subject, owner);
	assert.equal((await call("/account/close", session, "POST")).status, 403);
	assert.equal((await call("/qRub-Companion.zip")).status, 403);
	assert.equal((await call("/guide")).status, 200);
	const stored = await call("/library", session);
	assert.equal(stored.headers.get("x-revision"), "unchanged");
	assert.equal(await stored.text(), payload);
	assert.equal((await call("/auth/logout", session, "POST")).status, 303);
	assert.equal((await call("/session", session)).status, 403);
	const login = async () => call(...(await begin()));
	const bad = await begin();
	nonce = "mismatch";
	assert.equal((await call(...bad)).status, 403);
	subject = "g2";
	assert.equal((await login()).status, 403);
	for (const path of ["/", "/guide", "/privacy", "/terms"]) {
		const page = await call(path);
		assert.equal(page.headers.get("x-robots-tag"), "noindex, nofollow");
		if (path === "/") assert.doesNotMatch(await page.text(), /github.com/);
	}
	assert.equal((await call("/sitemap.xml")).status, 404);
	assert.doesNotMatch(await (await call("/robots.txt")).text(), /Sitemap:/);
	env.REGISTRATION = "open";
	assert.equal(
		(await call("/")).headers.get("x-robots-tag"),
		"noindex, nofollow",
	);
	assert.equal((await call("/sitemap.xml")).status, 404);
	assert.doesNotMatch(await (await call("/robots.txt")).text(), /Sitemap:/);
	env.INDEXING = "open";
	assert.equal((await call("/")).headers.has("x-robots-tag"), false);
	assert.equal((await call("/sitemap.xml")).status, 200);
	const direct = await login();
	const second = first(direct);
	assert.equal(
		(await (await call("/session", second + "; " + display)).json()).email,
		undefined,
	);
	assert.equal(
		(
			await (
				await call(
					"/session",
					direct.headers
						.getSetCookie()
						.map((c) => c.split(";")[0])
						.join("; "),
				)
			).json()
		).email,
		"reader@example.org",
	);
	const id = (await (await call("/session", second)).json()).subject;
	assert.notEqual(id, owner);
	for (const method of ["GET", "PUT", "DELETE"])
		assert.equal((await call("/library", second, method)).status, 403);
	assert.equal(
		(await call("/library", second, "GET", undefined, id)).status,
		204,
	);
	for (let i = 0; i < 18; i++)
		db.prepare("INSERT INTO accounts VALUES(?,?,0)")
			.bind(String(i).padStart(64, "0"), "other" + i)
			.run();
	subject = "g3";
	assert.equal((await login()).status, 403);
	subject = "g1";
	const old = first(await login());
	assert.equal(await (await call("/library", old)).text(), payload);
	const close = (profile) =>
		call("/account/close", second, "POST", undefined, profile);
	assert.equal((await close(owner)).status, 403);
	db.prepare("INSERT INTO libraries VALUES(?,?,?)")
		.bind(id, "test", payload)
		.run();
	assert.equal((await close(id)).status, 409);
	db.prepare("DELETE FROM libraries WHERE owner=?").bind(id).run();
	assert.equal((await close(id)).status, 204);
	assert.equal((await call("/session", second)).status, 403);
	assert.equal(await (await call("/library", old)).text(), payload);
	db.db.exec(readFileSync("beta/entities.sql", "utf8"));
	Object.assign(env, { ENTITY_SYNC: "enabled" });
	db.prepare("DELETE FROM libraries WHERE owner=?").bind(owner).run();
	const verify = async (cookie = old, reason?: RegExp) => {
		const [callback, flow] = await begin("/auth/reverify", old);
		const r = await call(callback, cookie + "; " + flow);
		if (reason) assert.match(await r.text(), reason);
		assert.equal((await call(callback, cookie + "; " + flow)).status, 403);
		return r.status;
	};
	assert.equal(await verify(old, /did not provide a sign-in time/), 403);
	authTime = Math.floor(Date.now() / 1000) - 600;
	assert.equal(await verify(old, /older sign-in/), 403);
	authTime = Math.floor(Date.now() / 1000);
	subject = "wrong";
	assert.equal(await verify(old, /Choose the same Google/), 403);
	subject = "g1";
	assert.equal(await verify("", /session or library changed/), 403);
	assert.equal(await verify(), 303);
	assert.equal((await (await call("/session", old)).json()).verified, "empty");
	assert.equal(
		db.db.prepare("SELECT count(*) n FROM delete_proofs").get()?.n,
		1,
	);
	db.prepare("UPDATE sessions SET touched=?").bind(0).run();
	assert.equal((await call("/session", old)).status, 403);
	const expired = await begin();
	db.prepare("UPDATE login_attempts SET expires=?").bind(0).run();
	assert.equal((await call(...expired)).status, 403);
	env.GOOGLE_CLIENT_SECRET = "";
	assert.equal((await call("/")).status, 403);
	env.AUTH_MODE = "unexpected";
	assert.equal((await call("/session")).status, 403);
});

test("Daily quotas refuse excess requests independently of the minute counter", async () => {
	const { within } = await import("../beta/auth.mjs");
	const db = fixtureDB();
	for (const expected of [true, true, false])
		assert.equal(await within(db, "day", 2, 86400000), expected);
	assert.equal(await within(db, "minute", 2), true);
});
