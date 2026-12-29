import { landing } from "./landing.mjs";
import {
	EncryptJWT,
	jwtDecrypt,
	base64url,
	createRemoteJWKSet,
	jwtVerify,
} from "jose";
const keys = createRemoteJWKSet(
	new URL("https://www.googleapis.com/oauth2/v3/certs"),
);
const day = 86400000;
const sid = "__Host-qrub";
const display = "__Host-qrub-display";
const flow = "__Host-qrub-flow";
const random = () =>
	base64url.encode(crypto.getRandomValues(new Uint8Array(32)));
const hash = async (value) =>
	new Uint8Array(
		await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
	);
const digest = async (value) => base64url.encode(await hash(value));
const cookie = (name, value, age) =>
	name +
	"=" +
	value +
	"; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=" +
	age;
const read = (req, name) =>
	req.headers
		.get("cookie")
		?.split(/;\s*/)
		.find((v) => v.startsWith(name + "="))
		?.slice(name.length + 1) || "";
function check(condition) {
	if (!condition) throw Error("Denied");
}
export function clearCookies(headers) {
	for (const key of [sid, display, flow])
		headers.append("set-cookie", cookie(key, "", 0));
}
export async function within(db, key, max, interval = 60000) {
	const now = Date.now(),
		end = (Math.floor(now / interval) + 1) * interval;
	const result = await db
		.prepare(
			"INSERT INTO limits VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 WHERE hits<?",
		)
		.bind(await digest(key + ":" + end), end, max)
		.run();
	return result.meta.changes === 1;
}
export async function authenticate(
	req,
	env,
	headers,
	access,
	progress = () => {},
) {
	const {
		DB: db,
		AUTH_MODE: mode,
		GOOGLE_CLIENT_ID: client_id,
		GOOGLE_CLIENT_SECRET: secret,
	} = env;
	check(
		db &&
			client_id &&
			secret &&
			["link", "google"].includes(mode) &&
			(mode === "google" || /^[a-f0-9]{64}$/.test(env.LEGACY_OWNER)),
	);
	const entities = mode === "google" && env.ENTITY_SYNC === "enabled";
	const url = new URL(req.url),
		path = url.pathname,
		now = Date.now();
	const sql = (s, ...args) => db.prepare(s).bind(...args);
	const redirect_uri = url.origin + "/auth/google/callback";
	const redirect = (location, ...cookies) => {
		const h = new Headers(headers);
		h.set("location", location);
		for (const c of cookies) h.append("set-cookie", c);
		return new Response(null, { status: 303, headers: h });
	};
	const page = (body, status = 200, extra = {}) =>
		new Response(
			`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48"><link rel="icon" href="/mark.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/icon180.png"><link rel="manifest" href="/site.webmanifest"><title>qRub · Reading library</title><style>
body{background:#141517;color:#f8f6f1;font:16px/1.55 system-ui;margin:0;display:grid;place-items:center;min-height:100svh}
article{width:min(26rem,calc(100% - 32px));box-sizing:border-box;border:1px solid #393a3c;background:#222327;border-radius:16px;padding:clamp(22px,5vw,38px);overflow-wrap:anywhere}
a{color:#ff946b}
h1{font-size:26px;line-height:1.2;letter-spacing:-.03em;margin:24px 0 8px}p{margin:0 0 24px;color:#cecbca}
button{width:100%;cursor:pointer;background:#ff946b;border:0;padding:12px;border-radius:9px;font:inherit;font-weight:650;color:#24170f}
button:hover{filter:brightness(.94)}button:focus-visible,a:focus-visible{outline:3px solid #ff946b;outline-offset:4px}
footer{margin-top:26px;display:flex;gap:20px;font-size:14px}footer a{color:#cecbca}
@media(prefers-color-scheme:light){body{background:#f8f7f4;color:#23211f}article{background:white;border-color:#dcd8d1}strong,a{color:#b53812}p,footer a{color:#665f59}}
</style><article><img src="/qrub.svg" alt="qRub" width="110" height="46"><main>${body}</main><footer><a href="/">Home</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a></footer></article></html>`,
			{
				status,
				headers: {
					...headers,
					"referrer-policy": "strict-origin",
					"content-type": "text/html; charset=utf-8",
					...extra,
				},
			},
		);
	const form = (action, title) =>
		`<form method="post" action="${action}"><button>${title}</button></form>`;
	const login = () =>
		mode === "google" && path === "/"
			? landing(url.origin, env.REGISTRATION, headers)
			: page(
					"<h1>Sign in to qRub</h1><p>Choose your Google account to open your reading library.</p>" +
						form("/auth/google", "Continue with Google") +
						(mode === "google" && env.REGISTRATION === "open"
							? '<p style="margin:16px 0 0;font-size:14px">New here? Signing in creates a free account if space is available. <a href="/guide">How qRub works</a></p>'
							: ""),
				);
	const post = req.method === "POST";
	if (post) check(req.headers.get("origin") === url.origin);
	else check(req.method === "GET" || path === "/library");
	const session = await digest(read(req, sid));
	// Display only. Bind the encrypted email to this session (or short-lived
	// confirmation ticket). Missing or stale metadata never grants access.
	const displayKey = (binding) =>
		hash("qrub-display-v1|" + secret + "|" + binding);
	const seal = async (email, binding, age) =>
		cookie(
			display,
			await new EncryptJWT({ email })
				.setProtectedHeader({ alg: "dir", enc: "A256GCM" })
				.setExpirationTime(Math.floor(now / 1000) + age)
				.encrypt(await displayKey(binding)),
			age,
		);
	const emailFor = async (binding) => {
		const value = read(req, display);
		if (!value) return;
		try {
			const { payload } = await jwtDecrypt(value, await displayKey(binding), {
				keyManagementAlgorithms: ["dir"],
				contentEncryptionAlgorithms: ["A256GCM"],
			});
			return payload.email;
		} catch {
			return undefined;
		}
	};
	if (path === "/guide" && !post)
		return page(`<h1>Start reading</h1>
<p><a href="/">Sign in with Google</a> and choose Quick save. Add a title and its link. Open the saved title to record your chapter under Progress.</p>
<h2>Keep a copy</h2><p>New libraries start in this browser. Use Settings → Import &amp; export → Portable JSON to download a backup. To use multiple devices, choose Storage &amp; sync and turn on sync in the browser with your collection.</p>
<h2>Bring bookmarks</h2><p>Companion is optional. On desktop Chrome, open Settings → Companion after signing in. Download the ZIP, extract it, then open chrome://extensions, enable Developer mode and choose Load unpacked. Select the folder with manifest.json.</p>
<p>Pin Companion. On a permitted bookmarks page choose Import this page, review and confirm in Standalone. Return to the <a href="/">library</a>, open Companion and check the transfer code in Settings → Companion before sending. Review and save the selection in qRub.</p>
<p>Enable trusted image sources in Settings → Covers. Companion keeps its own copy. Later changes do not transfer automatically.</p>
<h2>Compare sources</h2><p>Open Updates and choose Check MangaDex to request public details by title ID and language. Review the result before saving. For other sources, open Companion on this tab and choose Updates, then Show web sources.</p><p>When Companion suggests another site for a title you own, choose Add source to and check the target. Each link keeps its own chapter report. Your saved position stays unchanged.</p>
<h2>Need help?</h2><p>Contact the person who shared qRub with you. Include your browser and what happened. Keep sign-in codes, callback URLs and backups private.</p>`);
	if (path === "/privacy")
		return page(
			"<h1>Privacy</h1>When you check MangaDex on the web, qRub sends the public title ID and language to its API. Public metadata can be cached for 15 minutes. Companion checks contact sites from your browser. Google verifies your identity. Your email is shown in the account menu using an encrypted browser cookie that expires with sign-out or after 30 days. We store an identifier and session records on Cloudflare. Your library stays in this browser unless you enable sync. Synced content is readable by the service operator. Use the data controls in Settings to manage copies and account access. Export first. Other devices can retain independent copies after closure. Cloudflare may retain recovery copies for seven days. When using per-series sync, a hashed account identifier and removal decision are kept for eight days to guard recovery. We use short-lived hashed IP rate limits to protect sign-in. For help, contact the person who shared qRub with you. For enabled MangaDex and WEBTOON cover sources, qRub requests public thumbnails by title and cover IDs or public image path and may cache them for one hour. For other enabled sources, your browser requests images directly from the selected provider (including custom image hosts), revealing your IP and image paths. Optional searches send selected titles to Open Library.",
		);
	if (path === "/terms")
		return page(
			"<h1>Terms</h1>Use qRub for personal reading records. Save only content you may use. Availability is limited. Keep private backups.",
		);
	if (path === "/auth/logout" && post) {
		await sql("DELETE FROM sessions WHERE digest=?", session).run();
		return redirect(
			mode === "link" ? "/cdn-cgi/access/logout" : "/",
			cookie(sid, "", 0),
			cookie(display, "", 0),
			cookie(flow, "", 0),
		);
	}
	const legacy = mode === "link" ? await access() : null;
	if (legacy) check(legacy.subject === env.LEGACY_OWNER);
	const proof = async () => {
		check(
			legacy &&
				legacy.subject === env.LEGACY_OWNER &&
				legacy.issued >= now - 900000 &&
				legacy.issued <= now + 30000,
		);
		return digest(
			legacy.subject + "|" + req.headers.get("cf-access-jwt-assertion"),
		);
	};
	const browser = read(req, flow);
	const reverify = entities && path === "/auth/reverify";
	async function currentTag() {
		const row = await sql(
			`SELECT COALESCE((SELECT epoch||'.'||seq FROM roots WHERE owner=s.owner),'empty') AS tag
 FROM sessions s WHERE digest=? AND started>? AND touched>? AND NOT EXISTS(SELECT 1 FROM erasures WHERE owner=s.owner)
 AND NOT EXISTS(SELECT 1 FROM libraries WHERE owner=s.owner)`,
			session,
			now - 30 * day,
			now - 7 * day,
		).first();
		check(row);
		return row.tag;
	}
	if (post && (path === "/auth/google" || path === "/auth/link" || reverify)) {
		if (path === "/auth/link" && legacy && legacy.issued < now - 900000)
			return page(
				'<h1>Sign in again to link Google</h1><p>For this change, start with a fresh Access session. Your library is unchanged.</p><a href="/cdn-cgi/access/logout">Sign out of Access</a>',
				403,
			);
		const link = reverify
			? "delete|" + session + "|" + (await currentTag())
			: path === "/auth/link"
				? await proof()
				: "";
		if (
			!(await within(db, "login-day", 600, day)) ||
			!(await within(db, "login-global", 30)) ||
			!(await within(db, "login:" + req.headers.get("cf-connecting-ip"), 10))
		)
			return page("Too many attempts. Please try again later.", 429);
		const state = random(),
			verifier = random(),
			nonce = random(),
			binding = random();
		await db.batch([
			sql("DELETE FROM login_attempts WHERE expires<=?", now),
			sql("DELETE FROM limits WHERE expires<=?", now),
			sql(
				"DELETE FROM sessions WHERE started<=? OR touched<=?",
				now - 30 * day,
				now - 7 * day,
			),
			sql(
				"INSERT INTO login_attempts VALUES(?,?,?,?,?,?,?)",
				await digest(state),
				await digest(binding),
				link,
				verifier,
				nonce,
				now + 600000,
				"",
			),
		]);
		const params = new URLSearchParams({
			client_id,
			redirect_uri,
			response_type: "code",
			scope: "openid email",
			state,
			nonce,
			code_challenge: await digest(verifier),
			code_challenge_method: "S256",
			prompt: "select_account",
		});
		if (reverify) {
			params.set("max_age", "0");
			params.set(
				"claims",
				JSON.stringify({ id_token: { auth_time: { essential: true } } }),
			);
		}
		return redirect(
			"https://accounts.google.com/o/oauth2/v2/auth?" + params,
			cookie(flow, binding, 600),
		);
	}
	let google, owner, verifiedEmail;
	if (path === "/auth/google/callback" && !post) {
		const state = url.searchParams.get("state"),
			code = url.searchParams.get("code");
		check(
			/^[\w-]{43}$/.test(browser) &&
				/^[\w-]{43}$/.test(state) &&
				code &&
				code.length < 4096 &&
				url.searchParams.getAll("code").length === 1 &&
				url.searchParams.getAll("state").length === 1 &&
				!url.searchParams.has("error"),
		);
		progress("transaction");
		const txn = await sql(
			"DELETE FROM login_attempts WHERE digest=? AND browser=? AND expires>? AND google='' RETURNING *",
			await digest(state),
			await digest(browser),
			now,
		).first();
		check(txn);
		progress("access-session");
		const deleting = entities && txn.proof.startsWith("delete|");
		check(!txn.proof || deleting || txn.proof === (await proof()));
		progress("google-exchange");
		const resp = await fetch("https://oauth2.googleapis.com/token", {
			method: "POST",
			headers: { "content-type": "application/x-www-form-urlencoded" },
			// Older Workers reject redirect mode "error" before sending the request.
			redirect: "manual",
			signal: AbortSignal.timeout(8000),
			body: new URLSearchParams({
				client_id,
				client_secret: secret,
				code,
				redirect_uri,
				code_verifier: txn.verifier,
				grant_type: "authorization_code",
			}).toString(),
		});
		if (!resp.ok) {
			progress("google-http-" + resp.status);
			if (resp.status >= 300 && resp.status < 400) throw Error("redirect");
			const { error } = await resp.json();
			if (
				[
					"invalid_client",
					"invalid_grant",
					"redirect_uri_mismatch",
					"invalid_request",
				].includes(error)
			)
				progress("google-" + error);
			throw Error("exchange");
		}
		progress("google-signature");
		const { payload: p } = await jwtVerify((await resp.json()).id_token, keys, {
			issuer: ["https://accounts.google.com", "accounts.google.com"],
			audience: client_id,
			algorithms: ["RS256"],
			requiredClaims: ["exp", "iat", "nonce", "sub"],
			maxTokenAge: "10m",
			clockTolerance: 30,
		});
		progress("google-claims");
		check(
			p.nonce === txn.nonce &&
				p.aud === client_id &&
				(!p.azp || p.azp === client_id) &&
				typeof p.sub === "string" &&
				p.sub &&
				p.sub.length <= 255 &&
				p.email_verified === true &&
				typeof p.email === "string" &&
				p.email.length > 0 &&
				p.email.length <= 320,
		);
		verifiedEmail = p.email;
		google = await digest("https://accounts.google.com|" + p.sub);
		if (deleting) {
			const failed = (message) =>
				page(
					"<h1>Account verification incomplete</h1><p>" +
						message +
						'</p><p>Your account has not been deleted.</p><a href="/">Return to qRub</a>',
					403,
					{
						"set-cookie": cookie(flow, "", 0),
						"referrer-policy": "no-referrer",
					},
				);
			const tag = await currentTag().catch(() => null);
			if (!tag || txn.proof !== "delete|" + session + "|" + tag)
				return failed(
					"Your session or library changed. Reopen Data &amp; Privacy and verify again.",
				);
			if (!Number.isSafeInteger(p.auth_time))
				return failed(
					"Google did not provide a sign-in time. Ask the qRub operator to check the Google authentication time setting.",
				);
			if (
				p.auth_time * 1000 < Math.max(now - 300000, txn.expires - 630000) ||
				p.auth_time * 1000 > now + 30000
			)
				return failed(
					"Google reported an older sign-in. Start verification again and use the account chooser to sign in again with the same Google account.",
				);
			const result = await sql(
				`INSERT OR REPLACE INTO delete_proofs
 SELECT s.digest,?,? FROM sessions s JOIN accounts USING(owner) WHERE s.digest=? AND google=?`,
				tag,
				Math.min(now, p.auth_time * 1000) + 300000,
				session,
				google,
			).run();
			if (result.meta.changes !== 1)
				return failed("Choose the same Google account you used to open qRub.");
			return redirect("/?verified=delete", cookie(flow, "", 0));
		}
		if (txn.proof) {
			progress("confirmation");
			const ticket = random();
			await sql(
				"INSERT INTO login_attempts VALUES(?,?,?,?,?,?,?)",
				await digest(ticket),
				await digest(browser),
				txn.proof,
				"",
				"",
				txn.expires,
				google,
			).run();
			const email = p.email.replace(/[<>&]/g, "");
			return page(
				"<h1>Link this Google account?</h1><p>" +
					email +
					"</p><p>This account will have access to your existing library. Your titles and reading positions stay in place.</p>" +
					'<form method="post" action="/auth/confirm"><input type="hidden" name="ticket" value="' +
					ticket +
					'"><button>Link my library</button></form>',
				200,
				{ "set-cookie": await seal(p.email, ticket, 600) },
			);
		}
		const lookup = () =>
			sql("SELECT owner FROM accounts WHERE google=?", google).first();
		owner = (await lookup())?.owner;
		if (!owner && mode === "google" && env.REGISTRATION === "open") {
			const id = Array.from(await hash(random()), (x) =>
				x.toString(16).padStart(2, "0"),
			).join("");
			await sql(
				"INSERT INTO accounts SELECT ?,?,0 WHERE (SELECT count(*) FROM accounts)<20 ON CONFLICT(google) DO NOTHING",
				id,
				google,
			).run();
			owner = (await lookup())?.owner;
		}
		if (!owner)
			return page(
				'<h1>Registration is closed or full</h1><p>Existing accounts can still sign in.</p><a href="/">Choose another account</a>',
				403,
			);
	} else if (post && path === "/auth/confirm") {
		check(
			browser &&
				Number(req.headers.get("content-length")) > 0 &&
				Number(req.headers.get("content-length")) <= 128 &&
				req.headers.get("content-type") === "application/x-www-form-urlencoded",
		);
		const ticket = new URLSearchParams(await req.text()).get("ticket");
		check(/^[\w-]{43}$/.test(ticket));
		const txn = await sql(
			"DELETE FROM login_attempts WHERE digest=? AND browser=? AND proof=? AND expires>? AND google<>'' RETURNING google",
			await digest(ticket),
			await digest(browser),
			await proof(),
			now,
		).first();
		check(txn);
		verifiedEmail = await emailFor(ticket);
		owner = legacy.subject;
		const inserted = await sql(
			"INSERT INTO accounts SELECT ?,?,1 WHERE EXISTS(SELECT 1 FROM libraries WHERE owner=?)",
			owner,
			txn.google,
			owner,
		).run();
		check(inserted.meta.changes === 1);
	} else {
		const closing =
			!entities && post && path === "/account/close" && mode === "google";
		check(
			closing ||
				(entities && ["/entities", "/mangadex"].includes(path) && post) ||
				(!post && !path.startsWith("/auth/")),
		);
		const row =
			/^[\w-]{43}$/.test(read(req, sid)) &&
			(await sql(
				"SELECT * FROM sessions WHERE digest=? AND started>? AND touched>?",
				session,
				now - 30 * day,
				now - 7 * day,
			).first());
		if (closing) {
			check(
				row &&
					row.owner !== env.LEGACY_OWNER &&
					req.headers.get("x-qrub-profile") === row.owner,
			);
			// The session FK cascades. Never remove an account with an online library.
			const result = await sql(
				"DELETE FROM accounts WHERE owner=? AND legacy=0 AND NOT EXISTS(SELECT 1 FROM libraries WHERE owner=?) AND EXISTS(SELECT 1 FROM sessions WHERE digest=? AND owner=?)",
				row.owner,
				row.owner,
				session,
				row.owner,
			).run();
			if (result.meta.changes !== 1)
				return new Response(null, { status: 409, headers });
			const h = new Headers(headers);
			clearCookies(h);
			return new Response(null, { status: 204, headers: h });
		}
		if (row) {
			check(!legacy || legacy.subject === row.owner);
			if (now - row.touched > 3600000)
				await sql(
					"UPDATE sessions SET touched=? WHERE digest=?",
					now,
					session,
				).run();
			return {
				subject: row.owner,
				session,
				entities,
				verified:
					entities && path === "/session"
						? (
								await sql(
									"SELECT tag FROM delete_proofs WHERE session=? AND expires>?",
									session,
									now,
								).first()
							)?.tag
						: undefined,
				expires: Math.min(
					row.started + 30 * day,
					Math.max(row.touched, now - row.touched > 3600000 ? now : 0) +
						7 * day,
				),
				auth: "google",
				canClose:
					!entities && mode === "google" && row.owner !== env.LEGACY_OWNER,
				email: path === "/session" ? await emailFor(session) : undefined,
			};
		}
		if (legacy) {
			check(legacy.subject === env.LEGACY_OWNER);
			if (
				await sql(
					"SELECT owner FROM accounts WHERE owner=?",
					legacy.subject,
				).first()
			) {
				if (path === "/" || path === "/demo") return login();
				throw Error();
			}
			return { subject: legacy.subject, expires: legacy.expires, auth: "link" };
		}
		if (path === "/" || path === "/demo") return login();
		throw Error();
	}
	check(!legacy || owner === legacy.subject);
	const token = random();
	await db.batch([
		sql("DELETE FROM sessions WHERE digest=?", session),
		sql(
			"DELETE FROM sessions WHERE digest IN (SELECT digest FROM sessions WHERE owner=? ORDER BY started DESC LIMIT -1 OFFSET 4)",
			owner,
		),
		sql(
			"INSERT INTO sessions VALUES(?,?,?,?)",
			await digest(token),
			owner,
			now,
			now,
		),
	]);
	return redirect(
		"/",
		cookie(sid, token, 30 * 86400),
		cookie(flow, "", 0),
		verifiedEmail
			? await seal(verifiedEmail, await digest(token), 30 * 86400)
			: cookie(display, "", 0),
	);
}
