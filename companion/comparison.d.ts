export function compareDex(
	source: { dex: string; language: string },
	read: (url: string) => Promise<unknown>,
): Promise<import("../src/sourceChecks.ts").Report>;
