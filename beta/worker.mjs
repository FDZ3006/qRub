import { library } from "./library.mjs";
import { createRemoteJWKSet, jwtVerify } from "jose";
let issuerCache, keys;
const headers = {
	"cache-control": "private, no-store",
	"referrer-policy": "no-referrer",
	"x-content-type-options": "nosniff",
	"content-security-policy":
		"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
};
async function identity(request, env, resolve) {
	const issuer = env.ACCESS_ISSUER;
	const audience = env.ACCESS_AUD;
	const assertion = request.headers.get("cf-access-jwt-assertion");
	if (
		!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer) ||
		!audience ||
		!assertion
	)
		throw Error();
	if (!resolve && issuerCache !== issuer) {
		keys = createRemoteJWKSet(new URL("/cdn-cgi/access/certs", issuer));
		issuerCache = issuer;
	}
	const { payload: p } = await jwtVerify(assertion, resolve ?? keys, {
		issuer,
		audience,
		algorithms: ["RS256"],
		requiredClaims: ["sub", "exp", "iat", "email"],
	});
	const allowed = env.INVITED_EMAILS.split(",").map((s) =>
		s.trim().toLowerCase(),
	);
	if (
		!p.sub ||
		typeof p.email !== "string" ||
		!p.email ||
		allowed.length > 2 ||
		!allowed.includes(p.email.toLowerCase())
	)
		throw Error();
	const digest = await crypto.subtle.digest(
		"SHA-256",
		new TextEncoder().encode(issuer + "|" + p.sub),
	);
	return {
		subject: Array.from(new Uint8Array(digest), (x) =>
			x.toString(16).padStart(2, "0"),
		).join(""),
		expires: p.exp * 1000,
	};
}
export default {
	async fetch(request, env) {
		const url = new URL(request.url);
		const denied = new Response(null, { status: 403, headers });
		if (
			url.origin !== env.BETA_ORIGIN ||
			url.protocol !== "https:" ||
			(url.pathname !== "/library" && request.method !== "GET")
		)
			return denied;
		try {
			const user = await identity(request, env);
			if (url.pathname === "/library")
				return library(request, env.DB, user.subject, headers);
			if (url.pathname === "/session")
				return Response.json({ ...user, sync: !!env.DB }, { headers });
			if (url.pathname === "/demo") url.pathname = "/";
			if (
				url.pathname !== "/" &&
				!/^\/assets\/[a-zA-Z0-9_-]+\.(js|css)$/.test(url.pathname)
			)
				return denied;
			const asset = await env.ASSETS.fetch(new Request(url));
			if (!asset.ok) return denied;
			const out = new Response(asset.body, asset);
			for (const [k, v] of Object.entries(headers)) out.headers.set(k, v);
			return out;
		} catch {
			return denied;
		}
	},
};
