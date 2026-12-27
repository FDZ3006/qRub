import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPair, SignJWT, exportJWK } from "jose";
import worker from "../beta/worker.mjs";
test("Access assertion gates session, direct assets and alternative hosts", async (t) => {
	const { privateKey, publicKey } = await generateKeyPair("RS256");
	const key = await exportJWK(publicKey);
	const env = {
		ACCESS_ISSUER: "https://example.cloudflareaccess.com",
		ACCESS_AUD: "test-app",
		INVITED_EMAILS: "a@example.org,b@example.org",
		BETA_ORIGIN: "https://private.example.org",
		ASSETS: {
			fetch: async (request) => new Response(new URL(request.url).pathname),
		},
	};
	t.mock.method(globalThis, "fetch", async (url) => {
		assert.equal(String(url), env.ACCESS_ISSUER + "/cdn-cgi/access/certs");
		return Response.json({ keys: [{ ...key, kid: "one", alg: "RS256" }] });
	});
	const token = (
		sub = "a",
		aud = env.ACCESS_AUD,
		exp = "1h",
		iss = env.ACCESS_ISSUER,
	) =>
		new SignJWT({ email: sub + "@example.org" })
			.setProtectedHeader({ alg: "RS256", kid: "one" })
			.setIssuedAt()
			.setExpirationTime(exp)
			.setSubject(sub)
			.setAudience(aud)
			.setIssuer(iss)
			.sign(privateKey);
	const get = (jwt, path = "/session", origin = env.BETA_ORIGIN) =>
		worker.fetch(
			new Request(origin + path, {
				headers: { "cf-access-jwt-assertion": jwt },
			}),
			env,
		);
	const a = await token();
	const session = await get(a);
	assert.equal(session.status, 200);
	assert.match(session.headers.get("cache-control"), /no-store/);
	const first = await session.json();
	assert.match(first.subject, /^[a-f0-9]{64}$/);
	assert.notEqual(
		first.subject,
		(await (await get(await token("b"))).json()).subject,
	);
	for (const bad of [
		"",
		await token("c"),
		await token("a", "other"),
		await token("a", env.ACCESS_AUD, 1),
		await token("a", env.ACCESS_AUD, "1h", "https://other.example.org"),
	]) {
		for (const path of ["/", "/session", "/demo", "/assets/main.js"])
			assert.equal((await get(bad, path)).status, 403);
	}
	assert.equal((await get(a, "/assets/main.js")).status, 200);
	assert.equal((await get(a, "/demo")).status, 200);
	assert.equal((await get(a, "/", "https://other.example.org")).status, 403);
	assert.equal((await get(a, "/api")).status, 403);
});
