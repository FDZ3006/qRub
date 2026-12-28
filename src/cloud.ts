import { check } from "./state.ts";
import { limits, prepareSnapshot, usage } from "./snapshot.ts";

export function account(subject: string, lock?: () => void) {
	async function request(method: string, revision = "", body?: string) {
		const r = await fetch("/library", {
			method,
			body,
			cache: "no-store",
			redirect: "error",
			signal: AbortSignal.timeout(20000),
			headers: { "x-qrub-profile": subject, "x-revision": revision },
		});
		if (r.status === 401 || r.status === 403) {
			lock?.();
			throw Error("session");
		}
		if (!r.ok) {
			const reasons: Record<number, string> = {
				409: "conflict",
				413: "snapshotSize",
				429: "rate",
				503: "service",
			};
			throw Error(reasons[r.status] ?? "offline");
		}
		const tag = r.headers.get("x-revision") || "";
		check(r.status === 204 || /^[a-f0-9-]{36}$/.test(tag), "offline");
		return { tag, r };
	}
	return {
		async head() {
			return (await request("HEAD")).tag;
		},
		async read(): Promise<Snapshot> {
			const { tag, r } = await request("GET");
			check(tag, "conflict");
			const encoded = await r.text();
			usage(0, 0, encoded.length);
			const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
			usage(0, bytes.length);
			const reader = new Blob([bytes])
				.stream()
				.pipeThrough(new DecompressionStream("gzip"))
				.getReader();
			const chunks: BlobPart[] = [];
			let size = 0;
			for (;;) {
				const { value, done } = await reader.read();
				if (done) break;
				size += value.byteLength;
				if (size > limits.json) {
					await reader.cancel();
					throw Error("snapshotSize");
				}
				chunks.push(value);
			}
			return {
				tag,
				text: await new Blob(chunks).text(),
				percent: usage(size, bytes.length, encoded.length),
			};
		},
		async write(text: string, previous: string) {
			const { body, percent } = await prepareSnapshot(text);
			const { tag } = await request("PUT", previous, body);
			check(tag, "offline");
			return { tag, percent };
		},
		async remove(tag: string) {
			await request("DELETE", tag);
		},
	};
}

export type Snapshot = { tag: string; text: string; percent: number };
