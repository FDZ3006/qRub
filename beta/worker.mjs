import manifest from "../companion/manifest.json" with { type: "json" };
import { mangaCheck, mangaCover } from "./mangadex.mjs";
import { brandFiles } from "../src/branding.ts";
import { authenticate, within } from "./auth.mjs";
import { entities } from "./entities.mjs";
import { drain, sqlFor } from "./lifecycle.mjs";
import { library } from "./library.mjs";
import { createRemoteJWKSet, jwtVerify } from "jose";
let issuerCache, keys;
const baseHeaders = {
	"cache-control": "private, no-store",
	// Preserve same-origin POST Origin checks without exposing callback paths.
	"referrer-policy": "same-origin",
	"cross-origin-resource-policy": "same-origin",
	"x-frame-options": "DENY",
	"x-content-type-options": "nosniff",
	"content-security-policy":
		"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' https://openlibrary.org/search.json; manifest-src 'self'; img-src 'self' blob: https:; frame-ancestors 'none'; base-uri 'none'; form-action 'self' https://accounts.google.com",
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
		typeof p.sub !== "string" ||
		!p.sub ||
		!Number.isSafeInteger(p.iat) ||
		p.iat > Date.now() / 1000 + 30 ||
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
		issued: p.iat * 1000,
		expires: p.exp * 1000,
	};
}
export default {
	async scheduled(_event, env) {
		if (env.ENTITY_SYNC !== "enabled" || env.AUTH_MODE !== "google") return;
		await sqlFor(env.DB)(
			"DELETE FROM retirements WHERE fingerprint IN(SELECT fingerprint FROM retirements WHERE expires<=? LIMIT 50)",
			Date.now(),
		).run();
		const row = await sqlFor(env.DB)(
			"SELECT owner FROM erasures ORDER BY started LIMIT 1",
		).first();
		if (row) await drain(env.DB, row.owner, 6);
	},
	async fetch(request, env) {
		const url = new URL(request.url);
		const hideFromSearch =
			env.REGISTRATION !== "open" || env.INDEXING !== "open";
		const headers = hideFromSearch
			? { ...baseHeaders, "x-robots-tag": "noindex, nofollow" }
			: baseHeaders;
		let stage = "access";
		const denied = new Response(null, { status: 403, headers });
		if (url.origin !== env.BETA_ORIGIN || url.protocol !== "https:")
			return denied;
		try {
			if (request.method === "GET" && env.AUTH_MODE === "google") {
				// Allow crawlers to see the noindex header on previously published pages.
				if (hideFromSearch && url.pathname === "/sitemap.xml")
					return new Response(null, { status: 404, headers });
				if (hideFromSearch && url.pathname === "/robots.txt")
					return new Response(
						"User-agent: *\nAllow: /\nDisallow: /auth/\nDisallow: /entities\nDisallow: /session\nDisallow: /library\n",
						{
							headers: { ...headers, "content-type": "text/plain" },
						},
					);
				if (url.pathname === "/robots.txt")
					return new Response(
						"User-agent: *\nAllow: /\nDisallow: /auth/\nDisallow: /entities\nDisallow: /session\nDisallow: /library\nSitemap: " +
							url.origin +
							"/sitemap.xml\n",
						{ headers: { ...headers, "content-type": "text/plain" } },
					);
				if (url.pathname === "/sitemap.xml")
					return new Response(
						'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
							["/", "/guide"]
								.map(
									(path) => "<url><loc>" + url.origin + path + "</loc></url>",
								)
								.join("") +
							"</urlset>",
						{ headers: { ...headers, "content-type": "application/xml" } },
					);
			}
			if (request.method === "GET" && Object.hasOwn(brandFiles, url.pathname)) {
				const asset = await env.ASSETS.fetch(
					new Request(url.origin + url.pathname),
				);
				if (!asset.ok) return denied;
				return new Response(asset.body, {
					headers: { ...headers, "content-type": brandFiles[url.pathname] },
				});
			}
			const enabled = env.AUTH_MODE !== undefined && env.AUTH_MODE !== "access";
			if (
				url.pathname === "/library" &&
				!["HEAD", "GET", "PUT", "DELETE"].includes(request.method)
			)
				return denied;
			if (
				["PUT", "DELETE", "POST"].includes(request.method) &&
				request.headers.get("origin") !== url.origin
			)
				return denied;
			if (url.pathname === "/session" && request.method !== "GET")
				return denied;
			if (!enabled && url.pathname !== "/library" && request.method !== "GET")
				return denied;
			const user = enabled
				? await authenticate(
						request,
						env,
						headers,
						() => identity(request, env),
						(step) => {
							stage = step;
						},
					)
				: await identity(request, env);
			if (user instanceof Response) return user;
			if (
				url.pathname.startsWith("/dex-cover/") ||
				url.pathname.startsWith("/webtoon-cover/")
			)
				return user.entities
					? await mangaCover(request, user.subject, env, headers)
					: denied;
			if (url.pathname === "/mangadex") {
				if (
					!user.entities ||
					request.method !== "POST" ||
					url.search ||
					request.headers.get("x-qrub-profile") !== user.subject
				)
					return denied;
				return await mangaCheck(request, user.subject, env, headers);
			}
			if (url.pathname === "/entities")
				return entities(request, env.DB, user, headers);
			if (user.entities && ["/session", "/library"].includes(url.pathname)) {
				const legacy = await sqlFor(env.DB)(
					"SELECT 1 FROM libraries WHERE owner=?",
					user.subject,
				).first();
				if (legacy) user.entities = false;
			}
			if (user.entities && url.pathname === "/library") {
				// Legacy readers can export unconverted snapshots. Never report an empty
				// online copy to an obsolete client after cutover.
				if (
					!["GET", "HEAD"].includes(request.method) ||
					(await sqlFor(env.DB)(
						"SELECT 1 FROM roots WHERE owner=?",
						user.subject,
					).first())
				)
					return new Response(null, { status: 409, headers });
			}
			if (
				enabled &&
				url.pathname === "/library" &&
				request.headers.get("x-qrub-profile") === user.subject &&
				["PUT", "DELETE"].includes(request.method) &&
				(!(await within(env.DB, "writes-day", 6000, 86400000)) ||
					!(await within(env.DB, "write:" + user.subject, 30)))
			)
				return new Response(null, { status: 429, headers });
			if (url.pathname === "/library")
				return library(
					request,
					env.DB,
					user.subject,
					headers,
					user.auth === "google",
				);
			if (url.pathname === "/session")
				return Response.json(
					{
						subject: user.subject,
						expires: user.expires,
						auth: user.auth,
						email: user.email,
						canClose: user.canClose,
						entities: user.entities,
						verified: user.verified,
						sync: !!env.DB,
					},
					{ headers: { ...headers, "x-qrub-companion": manifest.version } },
				);
			const companion = url.pathname === "/qRub-Companion.zip";
			if (url.pathname === "/demo") url.pathname = "/";
			if (
				!companion &&
				url.pathname !== "/" &&
				!/^\/assets\/[a-zA-Z0-9_-]+\.(js|css)$/.test(url.pathname)
			)
				return denied;
			const asset = await env.ASSETS.fetch(new Request(url));
			if (!asset.ok) return denied;
			const out = new Response(asset.body, asset);
			for (const [k, v] of Object.entries(headers)) out.headers.set(k, v);
			if (companion) {
				out.headers.set("content-type", "application/zip");
				out.headers.set(
					"content-disposition",
					'attachment; filename="qRub-Companion.zip"',
				);
			}
			return out;
		} catch {
			if (
				env.AUTH_MODE === "link" &&
				[
					"/auth/google/callback",
					"/auth/confirm",
					"/auth/link",
					"/auth/google",
				].includes(url.pathname)
			)
				return new Response(
					'<!doctype html><meta charset="utf-8"><title>qRub</title><h1>Sign-in could not finish</h1><p>Step: ' +
						stage +
						'</p><p>Your library has not been replaced. Return to qRub and try again with a fresh Access session.</p><a href="/">Return to qRub</a>',
					{
						status: 403,
						headers: {
							...headers,
							"content-type": "text/html; charset=utf-8",
							"referrer-policy": "no-referrer",
						},
					},
				);
			if (
				env.AUTH_MODE === "google" &&
				url.pathname === "/auth/google/callback"
			)
				return new Response(
					'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>qRub</title><h1>Sign-in did not finish</h1><a href="/">Try again with Google</a>',
					{
						status: 403,
						headers: {
							...headers,
							"content-type": "text/html; charset=utf-8",
							"referrer-policy": "no-referrer",
						},
					},
				);
			return denied;
		}
	},
};
