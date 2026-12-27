// The authenticated subject is the only source of the database key.
export async function library(request, db, owner, headers) {
	const reply = (status, body = null, revision = "") =>
		new Response(body, {
			status,
			headers: {
				...headers,
				"content-type": "text/plain",
				"x-revision": revision,
			},
		});
	if (request.headers.get("x-qrub-profile") !== owner) return reply(403);
	if (!db) return reply(503);
	try {
		const method = request.method;
		if (method === "GET" || method === "HEAD") {
			const row = await db
				.prepare(
					method === "GET"
						? "SELECT revision, payload FROM libraries WHERE owner=?"
						: "SELECT revision FROM libraries WHERE owner=?",
				)
				.bind(owner)
				.first();
			return row ? reply(200, row.payload, row.revision) : reply(204);
		}
		const expected = request.headers.get("x-revision");
		if (
			request.headers.get("origin") !== new URL(request.url).origin ||
			!expected ||
			!/^(new|[a-f0-9-]{36})$/.test(expected)
		)
			return reply(403);
		if (method === "DELETE") {
			const r = await db
				.prepare("DELETE FROM libraries WHERE owner=? AND revision=?")
				.bind(owner, expected)
				.run();
			return reply(r.meta.changes === 1 ? 204 : 409);
		}
		if (method !== "PUT") return reply(405);
		const length = Number(request.headers.get("content-length"));
		if (!length || length > 1600000) return reply(413);
		const text = await request.text();
		if (
			text.length !== length ||
			!text.startsWith("H4sI") ||
			/[^A-Za-z0-9+/=]/.test(text)
		)
			return reply(400);
		const next = crypto.randomUUID();
		const write =
			expected === "new"
				? db
						.prepare(
							"INSERT INTO libraries(owner, revision, payload) VALUES(?,?,?) ON CONFLICT(owner) DO NOTHING",
						)
						.bind(owner, next, text)
				: db
						.prepare(
							"UPDATE libraries SET revision=?, payload=? WHERE owner=? AND revision=?",
						)
						.bind(next, text, owner, expected);
		const result = await write.run();
		return result.meta.changes === 1 ? reply(200, null, next) : reply(409);
	} catch {
		return reply(503);
	}
}
