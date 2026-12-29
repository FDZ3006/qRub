export function sourceFor(url: string, language: string): unknown;
export function parsePage(
	source: unknown,
	html: string,
): import("../src/sourceChecks.ts").Report;
