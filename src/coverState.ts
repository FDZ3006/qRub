import type { Book } from "./domain.ts";
import type { State } from "./state.ts";
export function safeQuery(title: string) {
	return (
		title.length <= 160 && !/(https?:|www\.|@|[?&=\/\\]|\btoken\b)/i.test(title)
	);
}
export function enqueue(b: Book, mode: State["mode"]) {
	if (
		mode !== "on" ||
		b.archived ||
		b.cover.locked ||
		b.cover.state !== "missing"
	)
		return;
	b.cover = {
		state:
			safeQuery(b.title) && !b.title.startsWith("[") ? "queued" : "restricted",
		locked: false,
		tries: 0,
		next: 0,
	};
}
export function changeMode(s: State, mode: State["mode"]) {
	s.mode = mode;
	for (const b of s.books) {
		if (b.cover.state === "loading") b.cover.state = "queued";
		enqueue(b, mode);
	}
}
