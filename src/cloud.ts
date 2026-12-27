import { check } from "./state.ts";

export function account(subject: string) {
	async function request(method: string, revision = "", body?: string) {
		const r = await fetch("/library", {
			method,
			body,
			cache: "no-store",
			redirect: "error",
			signal: AbortSignal.timeout(20000),
			headers: { "x-qrub-profile": subject, "x-revision": revision },
		});
		check(
			r.ok,
			r.status === 409 || r.status === 403
				? "conflict"
				: r.status === 413 || r.status === 429
					? "limit"
					: "offline",
		);
		const tag = r.headers.get("x-revision") || "";
		check(r.status === 204 || /^[a-f0-9-]{36}$/.test(tag), "offline");
		return { tag, r };
	}
	return {
		async head() {
			return (await request("HEAD")).tag;
		},
		async read() {
			const { tag, r } = await request("GET");
			check(tag, "conflict");
			const encoded = await r.text();
			check(encoded.length <= 1600000, "limit");
			const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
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
				if (size > 24000000) {
					await reader.cancel();
					throw Error("limit");
				}
				chunks.push(value);
			}
			return { tag, text: await new Blob(chunks).text() };
		},
		async write(text: string, previous: string) {
			const blob = new Blob([text]);
			check(blob.size <= 24000000, "limit");
			const compressed = await new Response(
				blob.stream().pipeThrough(new CompressionStream("gzip")),
			).arrayBuffer();
			check(compressed.byteLength <= 1200000, "limit");
			const bytes = new Uint8Array(compressed);
			let raw = "";
			for (let i = 0; i < bytes.length; i += 8192)
				raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
			return (await request("PUT", previous, btoa(raw))).tag;
		},
		async remove(tag: string) {
			await request("DELETE", tag);
		},
	};
}
