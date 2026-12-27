import { z } from "zod";
import { book, key, type Book } from "./domain.ts";
export function check(ok: unknown, reason = "invalid"): asserts ok {
	if (!ok) throw Error(reason);
}
export const event = z.strictObject({
	id: key,
	book: key,
	kind: z.enum([
		"add",
		"import",
		"edit",
		"progress",
		"latest",
		"opened",
		"archive",
		"restore",
		"undo",
		"cover",
		"source",
		"completed",
		"favorite",
	]),
	time: z.number().nonnegative(),
	before: book.nullable(),
	after: book,
	undone: z.boolean(),
});
export const schema = z.strictObject({
	version: z.union([z.literal(1), z.literal(2)]),
	receipts: z
		.record(z.string().uuid(), z.string().regex(/^[a-f0-9]{64}$/))
		.optional(),
	generation: key,
	books: z.array(book).max(5000),
	history: z.array(event).max(30000),
	unassigned: z.array(
		z.record(z.string().regex(/^[A-Z]{1,3}$/), z.string().max(32768)),
	),
	mode: z.enum(["off", "paused", "on"]),
	next: z.number().nonnegative(),
});
export type State = z.infer<typeof schema>;
export const initial = (): State => ({
	version: 2,
	generation: crypto.randomUUID(),
	books: [],
	history: [],
	unassigned: [],
	mode: "off",
	next: 0,
});
export function validate(raw: unknown) {
	const s = schema.parse(raw);
	const ids = new Set(s.books.map((b) => b.id));
	check(
		ids.size === s.books.length &&
			new Set(s.history.map((h) => h.id)).size === s.history.length,
	);
	for (const h of s.history)
		check(
			ids.has(h.book) &&
				h.after.id === h.book &&
				(!h.before || h.before.id === h.book),
		);
	return s;
}
export function record(
	s: State,
	b: Book,
	kind: z.infer<typeof event>["kind"],
	before: Book | null = null,
) {
	const time = kind === "import" ? 0 : Date.now();
	if (["opened", "progress", "completed"].includes(kind)) b.activity = time;
	b.revision++;
	s.history.unshift({
		id: crypto.randomUUID(),
		book: b.id,
		kind,
		time,
		before,
		after: structuredClone(b),
		undone: false,
	});
}
