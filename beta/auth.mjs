import { base64url, createRemoteJWKSet, jwtVerify } from "jose";
const keys = createRemoteJWKSet(
	new URL("https://www.googleapis.com/oauth2/v3/certs"),
);
const day = 86400000;
const sid = "__Host-qrub";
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
export async function within(db, key, max) {
	const now = Date.now(),
		end = (Math.floor(now / 60000) + 1) * 60000;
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
			/^[a-f0-9]{64}$/.test(env.LEGACY_OWNER),
	);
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
			`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>qRub · Reading library</title><style>body{background:#151618;color:#faf8f6;font:16px/1.6 system-ui;margin:12vh auto;padding:24px;max-width:30rem}strong,a{color:#ffa27c}h1{line-height:1.2}button{cursor:pointer;background:#ff966a;border:0;padding:12px 20px;border-radius:9px;font:inherit;font-weight:600;color:#24140f}footer{margin-top:32px;display:flex;gap:20px}</style><strong>qRub</strong><main>${body}</main><footer><a href="/">Home</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a></footer></html>`,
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
		page(
			"<h1>Your reading library</h1><p>Save titles, track chapters and pick up where you left off. Sync across devices when you choose.</p>" +
				form("/auth/google", "Continue with Google"),
		);
	const post = req.method === "POST";
	if (post) check(req.headers.get("origin") === url.origin);
	else check(req.method === "GET" || path === "/library");
	const session = await digest(read(req, sid));
	if (path === "/privacy")
		return page(
			"<h1>Privacy</h1>Google verifies your identity. We store an identifier and session records on Cloudflare. Your library stays in this browser unless you enable sync. Synced content is readable by the service operator. Remove it in Storage &amp; sync. If enabled, your browser requests images directly from the selected provider (including custom image hosts), revealing your IP and image paths. Optional searches send selected titles to Open Library.",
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
	if (post && (path === "/auth/google" || path === "/auth/link")) {
		if (path === "/auth/link" && legacy && legacy.issued < now - 900000)
			return page(
				'<h1>Sign in again to link Google</h1><p>For this change, start with a fresh Access session. Your library is unchanged.</p><a href="/cdn-cgi/access/logout">Sign out of Access</a>',
				403,
			);
		const link = path === "/auth/link" ? await proof() : "";
		if (
			!(await within(db, "login-global", 30)) ||
			!(await within(db, "login:" + req.headers.get("cf-connecting-ip"), 10))
		)
			return page("Too many attempts. Try again in a minute.", 429);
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
		return redirect(
			"https://accounts.google.com/o/oauth2/v2/auth?" + params,
			cookie(flow, binding, 600),
		);
	}
	let google, owner;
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
		check(!txn.proof || txn.proof === (await proof()));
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
		google = await digest("https://accounts.google.com|" + p.sub);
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
				"INSERT INTO accounts SELECT ?,?,0 WHERE EXISTS(SELECT 1 FROM accounts WHERE legacy=1 AND owner=?) AND (SELECT count(*) FROM accounts)<20 ON CONFLICT(google) DO NOTHING",
				id,
				google,
				env.LEGACY_OWNER,
			).run();
			owner = (await lookup())?.owner;
		}
		if (!owner)
			return page(
				"Registration is closed or full. Existing accounts can still sign in.",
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
		owner = legacy.subject;
		const inserted = await sql(
			"INSERT INTO accounts SELECT ?,?,1 WHERE EXISTS(SELECT 1 FROM libraries WHERE owner=?)",
			owner,
			txn.google,
			owner,
		).run();
		check(inserted.meta.changes === 1);
	} else {
		check(!post && !path.startsWith("/auth/"));
		const row =
			/^[\w-]{43}$/.test(read(req, sid)) &&
			(await sql(
				"SELECT * FROM sessions WHERE digest=? AND started>? AND touched>?",
				session,
				now - 30 * day,
				now - 7 * day,
			).first());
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
				expires: Math.min(
					row.started + 30 * day,
					Math.max(row.touched, now - row.touched > 3600000 ? now : 0) +
						7 * day,
				),
				auth: "google",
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
	return redirect("/", cookie(sid, token, 30 * 86400), cookie(flow, "", 0));
}
