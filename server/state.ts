import { DatabaseSync } from "node:sqlite";
import { createHash, randomUUID } from "node:crypto";
import {
	mkdirSync,
	existsSync,
	realpathSync,
	writeFileSync,
	readFileSync,
	renameSync,
	statSync,
} from "node:fs";
import { resolve, join } from "node:path";
import { z } from "zod";
import { book, key, type Book } from "../src/domain.ts";

export const privateDir = resolve(import.meta.dirname, "../../private");
export const candidateRoot = join(privateDir, "runtime/qrub-candidate-041");
export const personal = join(privateDir, "runtime/qrub-data");
export const work = join(privateDir, "work/QRUB-001");
export const sha = (data: string | Buffer) =>
	createHash("sha256").update(data).digest("hex");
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
	generation: randomUUID(),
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
		id: randomUUID(),
		book: b.id,
		kind,
		time,
		before,
		after: structuredClone(b),
		undone: false,
	});
}
export function secureDir(path: string) {
	mkdirSync(path, { recursive: true, mode: 0o700 });
	check(realpathSync(path) === path);
}
export function saveFile(path: string, bytes: Buffer | string) {
	const tmp = path + "." + randomUUID();
	writeFileSync(tmp, bytes, { flag: "wx", mode: 0o600 });
	check(sha(readFileSync(tmp)) === sha(bytes));
	check(!existsSync(path));
	renameSync(tmp, path);
}
export class Store {
	db: DatabaseSync;
	root: string;
	constructor(root: string, create = false) {
		this.root = root;
		check(
			root === candidateRoot ||
				root === personal ||
				root.startsWith(work + "/stage-") ||
				root.startsWith("/tmp/qrub-"),
		);
		check(resolve(root) === root);
		if (create) secureDir(root);
		const file = join(root, "library.sqlite");
		check(realpathSync(root) === root);
		if (create) check(!existsSync(file));
		else
			check(
				existsSync(file) &&
					realpathSync(file) === file &&
					statSync(file).size > 0,
				"missing",
			);
		this.db = new DatabaseSync(file);
		this.db.exec("PRAGMA busy_timeout=3000; PRAGMA synchronous=FULL;");
		if (create) {
			this.db.exec(
				"BEGIN; CREATE TABLE library(id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL CHECK(json_valid(data))); CREATE TABLE assets(id TEXT PRIMARY KEY, data BLOB NOT NULL); PRAGMA user_version=2;",
			);
			this.db
				.prepare("INSERT INTO library VALUES(1,?)")
				.run(JSON.stringify(initial()));
			this.db.exec("COMMIT");
		}
		check(
			this.db.prepare("PRAGMA user_version").get()?.user_version ===
				this.read().version,
		);
		validate(this.read());
	}
	read(): State {
		return JSON.parse(
			String(
				this.db.prepare("SELECT data FROM library WHERE id=1").get()?.data,
			),
		);
	}
	upgrade() {
		check(this.read().version === 1 && this.root.startsWith("/tmp/qrub-"));
		const snapshot = this.snapshot();
		this.transaction((s) => {
			s.version = 2;
			this.db.exec("PRAGMA user_version=2");
		});
		return snapshot;
	}
	transaction(fn: (s: State) => void) {
		this.db.exec("BEGIN IMMEDIATE");
		try {
			const s = this.read();
			fn(s);
			check(s.version === 2, "migration-required");
			check(s.history.length <= 30000 && s.books.length <= 5000);
			const data = JSON.stringify(s);
			check(Buffer.byteLength(data) < 48e6, "limit");
			this.db.prepare("UPDATE library SET data=? WHERE id=1").run(data);
			this.db.exec("COMMIT");
		} catch (e) {
			this.db.exec("ROLLBACK");
			throw e;
		}
	}
	put(data: Buffer) {
		const id = sha(data);
		this.db.prepare("INSERT OR IGNORE INTO assets VALUES(?,?)").run(id, data);
		return id;
	}
	asset(id: string) {
		const row = this.db.prepare("SELECT data FROM assets WHERE id=?").get(id);
		return row ? Buffer.from(row.data as Uint8Array) : null;
	}
	snapshot() {
		const dir =
			this.root === personal
				? join(privateDir, "backups")
				: join(this.root, "backups");
		secureDir(dir);
		const file = join(dir, randomUUID() + ".sqlite");
		this.db.exec("VACUUM INTO '" + file.replaceAll("'", "''") + "'");
		const snap = new DatabaseSync(file, { readOnly: true });
		try {
			check(
				snap.prepare("PRAGMA integrity_check").get()?.integrity_check === "ok",
			);
			check(
				snap.prepare("SELECT data FROM library").get()?.data ===
					this.db.prepare("SELECT data FROM library").get()?.data,
			);
			for (const a of snap.prepare("SELECT * FROM assets").iterate())
				check(sha(Buffer.from(a.data as Uint8Array)) === a.id);
		} finally {
			snap.close();
		}
		return file;
	}
}
