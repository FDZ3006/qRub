import { createHash } from "node:crypto";
import { mutate } from "../src/service.ts";
import { initial, validate, type State } from "../src/state.ts";

export function edit(
	state: Pick<State, "books" | "generation">,
	index: number,
) {
	const b = state.books[index % state.books.length];
	return {
		id: b.id,
		revision: b.revision,
		generation: state.generation,
		action: "edit",
		patch: { position: String(b.revision), certainty: "confirmed" },
	};
}

export function seed(count: number, edits: number) {
	const state = initial();
	const store = {
		put(): never {
			throw Error("Unexpected upload");
		},
		transaction: (fn: (s: State) => void) => fn(state),
	};
	for (let i = 0; i < count; i++) {
		mutate(store, {
			generation: state.generation,
			action: "add",
			title: "Glass Moon " + i,
			url: "https://reader.example/manga/moon-" + i,
		});
	}
	for (let i = 0; i < count * edits; i++) mutate(store, edit(state, i));
	validate(state);
	return { state, files: {}, meta: {}, revision: 1 };
}

export function setFixtureClock() {
	// Stable IDs and timestamps keep compression comparable across runs.
	let sequence = 0;
	let clock = 1780000000000;
	Object.defineProperty(crypto, "randomUUID", {
		value: () =>
			createHash("sha256")
				.update("sample" + sequence++)
				.digest("hex")
				.replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*$/, "$1-$2-4$3-a$4-$5"),
	});
	Date.now = () => (clock += 1000);
	return () => {
		const saved = { sequence, clock };
		return () => {
			sequence = saved.sequence;
			clock = saved.clock;
		};
	};
}
