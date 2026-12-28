import { check } from "./state.ts";

// These are independent wire constraints, not a limit on the number of titles.
export const limits = { json: 24_000_000, gzip: 1_200_000, base64: 1_600_000 };
export function usage(json: number, gzip = 0, base64 = 0) {
	const ratio = Math.max(
		json / limits.json,
		gzip / limits.gzip,
		base64 / limits.base64,
	);
	check(ratio <= 1, "snapshotSize");
	return Math.floor(ratio * 100);
}

export async function prepareSnapshot(text: string) {
	const blob = new Blob([text]);
	usage(blob.size);
	const buffer = await new Response(
		blob.stream().pipeThrough(new CompressionStream("gzip")),
	).arrayBuffer();
	const bytes = new Uint8Array(buffer);
	usage(blob.size, bytes.length);
	let binary = "";
	for (let i = 0; i < bytes.length; i += 8192)
		binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
	const body = btoa(binary);
	return { body, percent: usage(blob.size, bytes.length, body.length) };
}
