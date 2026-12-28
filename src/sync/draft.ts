import { IntakeReview } from "../review.ts";
import { image, putImage, type Library } from "../browserLibrary.ts";
import type { State } from "../state.ts";
export class Draft {
	data: Library;
	constructor(data: Library) {
		this.data = data;
	}
	read() {
		return this.data.state;
	}
	transaction(fn: (s: State) => void) {
		fn(this.read());
	}
	// The previous record remains intact until the IDB transaction commits.
	snapshot() {}
	put(data: string) {
		return putImage(this.data, data);
	}
}
export class Review extends IntakeReview<Draft> {
	get<T>(name: string) {
		return this.store.data.meta[name] as T | undefined;
	}
	put(name: string, value: unknown) {
		this.store.data.meta[name] = value;
	}
	image(data: string) {
		return image(data);
	}
	saveImage(data: string) {
		return this.store.put(data);
	}
}
