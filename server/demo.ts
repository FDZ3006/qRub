import type { Store } from "./state.ts";
// Local adapter contract. All page content and illustrations are synthetic.
export const readerScript = `
const title=document.querySelector("h2")
const next=document.querySelector("[data-next]")
const render=()=>{
 const chapter=location.pathname.split("/").pop()
 title.textContent="Ch. "+chapter
 next.href=location.pathname.replace(/[^/]+$/,String(Number(chapter)+1))
 scrollTo(0,0)
}
next.addEventListener("click",event=>{
 event.preventDefault()
 history.pushState(null,"",next.href)
 render()
})
window.addEventListener("popstate",render)
setTimeout(()=>{document.querySelector("section").style.height="76vh"},180)
`;
export function demoPage(path: string, store: Store) {
	const page = /^\/demo\/library\/([12])$/.exec(path);
	const series =
		/^\/demo\/series\/(\d{1,2})(?:\/chapter\/(\d{1,3}(?:\.5)?))?$/.exec(path);
	if (!page && !series) return;
	const head =
		'<html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>qRub Demo</title><style>body{background:#17181b;color:#fff;font:16px system-ui;max-width:860px;margin:auto;padding:20px}a{color:#ffab81}article{display:flex;flex-wrap:wrap;align-items:center;gap:16px;margin:12px}section{height:72vh;display:grid;place-items:center;font-size:42px;background:#283b50;margin:16px}section:nth-child(odd){background:#663947}</style><body><a href="/">qRub Demo</a> · <a href="/demo/library/1">1</a> · <a href="/demo/library/2">2</a>';
	if (series) {
		const [, id, ch] = series;
		const base = "/demo/series/" + id + "/chapter/";
		return (
			head +
			"<h1>Orbit " +
			id +
			"</h1>" +
			(ch
				? "<main data-reader><h2>Ch. " +
					ch +
					"</h2>" +
					Array.from(
						{ length: 12 },
						(_, i) =>
							"<section data-panel>" +
							String(i + 1).padStart(2, "0") +
							"</section>",
					).join("") +
					'</main><script defer src="/demo/reader.js"></script><a data-next href="' +
					base +
					(Number(ch) + 1) +
					'">Next / Berikutnya</a>'
				: '<a href="' + base + '19#resume">Ch. 19</a>') +
			"</body></html>"
		);
	}
	if (!page) return;
	const assets = store
		.read()
		.books.filter((b) => b.id.startsWith("test") && b.cover.asset)
		.slice(0, 33);
	return (
		head +
		"<h1>Demo · Catch Up (33)</h1><main data-library>" +
		Array.from({ length: page[1] === "1" ? 20 : 13 }, (_, i) => {
			const n = (page[1] === "1" ? 1 : 21) + i,
				url = "/demo/series/" + n,
				latest = n === 3 ? "38.5" : "19",
				art = assets[n - 1]?.cover.asset;
			return (
				"<article>" +
				(art && n !== 5
					? '<img alt="" width="68" src="/media/' + art + '">'
					: "") +
				'<a href="' +
				url +
				'">Orbit ' +
				n +
				"</a><span>Reading</span>" +
				(n === 1 ? "<span>Last Read 18</span>" : "") +
				'<a href="' +
				url +
				"/chapter/" +
				latest +
				'#resume">Ch. ' +
				latest +
				' Continue</a><a href="' +
				url +
				"/chapter/" +
				latest +
				'">Ch. ' +
				latest +
				" Latest</a></article>"
			);
		}).join("") +
		"</main></body></html>"
	);
}
