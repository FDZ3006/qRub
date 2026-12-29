import type { Book } from "./domain.ts";
import { domains } from "./coverLinks.ts";

// CSP can only be tightened on an existing document. Install the allowlist
// before rendering any library data, then reload when permissions change.
// Never transmit the list of approved sites to the application server.
// A previous grant for direct loading did not authorize sharing a path with qRub.
export const permissionName = (host: string) =>
	host === "webtoon-phinf.pstatic.net" ? "webtoon-thumbnail" : host;
let initial: Set<string> | undefined;
export function installPolicy(books: Book[], key: string, demo: boolean) {
	if (initial) return;
	initial = new Set();
	const sources = ["blob:", "'self'"];
	if (!demo) {
		for (const host of domains(books, location.origin).keys()) {
			if (localStorage.getItem(key + permissionName(host)) === "yes") {
				initial.add(host);
				sources.push("https://" + host);
			}
		}
		if (localStorage.getItem(key + "asura") === "yes")
			sources.push("https://cdn.asurascans.com/asura-images/covers/");
		if (localStorage.getItem(key + "library") === "yes")
			sources.push("https://covers.openlibrary.org/b/id/");
	}
	const tag = document.createElement("meta");
	tag.httpEquiv = "Content-Security-Policy";
	tag.content = "img-src " + sources.join(" ");
	document.head.appendChild(tag);
}
export function activeHosts(key: string) {
	return new Set(
		[...(initial ?? [])].filter(
			(host) => localStorage.getItem(key + permissionName(host)) === "yes",
		),
	);
}
