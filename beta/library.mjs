// The authenticated subject is the only source of the database key.
export async function library(
	request,
	db,
	owner,
	headers,
	requireAccount = false,
) {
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
		if (!(await validSnapshot(text))) return reply(400);
		const next = crypto.randomUUID();
		const write =
			expected === "new"
				? db
						.prepare(
							requireAccount
								? "INSERT INTO libraries(owner, revision, payload) SELECT ?1,?2,?3 WHERE EXISTS(SELECT 1 FROM accounts WHERE owner=?1) ON CONFLICT(owner) DO NOTHING"
								: "INSERT INTO libraries(owner, revision, payload) VALUES(?,?,?) ON CONFLICT(owner) DO NOTHING",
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

// Bound inflation before parsing. The client additionally validates the full
// book schema, history and asset hashes when opening a snapshot.
async function validSnapshot(encoded) {
	try {
		const raw = atob(encoded);
		if (raw.length > 1200000 || btoa(raw) !== encoded) return false;
		const bytes = new Uint8Array(raw.length);
		for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
		const reader = new Blob([bytes])
			.stream()
			.pipeThrough(new DecompressionStream("gzip"))
			.getReader();
		let size = 0;
		const decoder = new TextDecoder("utf-8", { fatal: true });
		const parts = [];
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			size += value.byteLength;
			if (size > 24000000) {
				await reader.cancel();
				return false;
			}
			parts.push(decoder.decode(value, { stream: true }));
		}
		parts.push(decoder.decode());
		const { revision, meta, files, state } = JSON.parse(parts.join(""));
		const record = (v) => v && typeof v === "object" && !Array.isArray(v);
		return (
			Number.isSafeInteger(revision) &&
			revision > 0 &&
			record(meta) &&
			record(files) &&
			state.mode === "off" &&
			[1, 2].includes(state.version) &&
			typeof state.generation === "string" &&
			Array.isArray(state.books) &&
			state.books.length <= 5000 &&
			Array.isArray(state.history) &&
			state.history.length <= 30000 &&
			Array.isArray(state.unassigned) &&
			state.books.every(
				(b) =>
					typeof b.id === "string" &&
					typeof b.title === "string" &&
					record(b.cover),
			)
		);
	} catch {
		return false;
	}
}
