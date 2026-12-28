// The anonymous entry page never reads or embeds library records.
export function landing(origin, registration, headers) {
	const title = "qRub | Comic bookmarks and reading tracker";
	const description =
		"Save comics from different sites, track your chapter and compare updates by source. Keep a portable backup and sync across browsers when you choose.";
	const city = Array.from({ length: 18 }, (_, i) => {
		const x = i * 32,
			y = 182 + ((i * 73) % 131);
		return `<path d="M${x} 430V${y}h28V430" fill="#231f2c"/><path d="M${x + 5} ${y + 10}h16v90" stroke="url(#lights)" stroke-width="5" fill="none"/>`;
	}).join("");
	return new Response(
		`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<meta name="description" content="${description}"><link rel="canonical" href="${origin}/">
<meta name="theme-color" content="#141517"><link rel="icon" href="/mark.svg" type="image/svg+xml">
<meta property="og:title" content="${title}"><meta property="og:description" content="${description}">
<meta property="og:url" content="${origin}/"><meta property="og:type" content="website">
<meta property="og:image" content="${origin}/icon512.png"><meta property="og:site_name" content="qRub">
<meta name="twitter:card" content="summary">
<style>
*{box-sizing:border-box}body{background:#141517;color:#faf6f1;font:16px/1.55 system-ui;margin:0}
body>div{width:min(1110px,90%);margin:auto}a{color:inherit;text-underline-offset:5px}a:hover{color:#ff946b}
header,footer,nav{display:flex;align-items:center;gap:24px}header,footer{justify-content:space-between;padding:24px 0}
header{border-bottom:1px solid #333337}nav a,footer a{text-decoration:none;font-size:14px}
main{display:grid;grid-template-columns:1fr 1fr;align-items:center;gap:5%;padding:clamp(42px,8vw,108px) 0}
h1{font-size:clamp(42px,4.35vw,59px);line-height:1.03;letter-spacing:-.055em;margin:0;text-wrap:balance}
em{color:#ff946b;font-style:normal}p,footer,nav,small{color:#c4c2c1}p{margin:23px 0 30px;font-size:18px;max-width:44ch}
button{display:flex;justify-content:center;gap:12px;align-items:center;background:#ff946b;color:#211713;border:0;border-radius:10px;padding:15px 24px;font:700 16px system-ui;cursor:pointer}
button:hover{background:#ffab8b}small{display:block;margin-top:12px;max-width:49ch}form{margin:0}
.art{width:100%;height:auto}section{display:grid;grid-template-columns:repeat(3,1fr);gap:48px;padding:35px 0;border-block:1px solid #333337}
h2{font-size:19px;margin:0}section p{font-size:15px;margin:7px 0 0}footer{font-size:14px}a:focus-visible,button:focus-visible{outline:3px solid white;outline-offset:5px}
@media(max-width:760px){header img{width:82px}nav{gap:15px}main,section{grid-template-columns:1fr;gap:28px}h1{font-size:clamp(41px,10vw,58px)}button{width:100%}.art{max-width:420px;margin:auto}header,footer{padding:16px 0}footer{flex-wrap:wrap;gap:12px}p{font-size:16px}}
</style></head><body><div>
<header><img src="/qrub.svg" width="103" height="44" alt="qRub"><nav><a href="/guide">Reader guide</a>${registration === "open" ? '<a href="https://github.com/FDZ3006/qRub">GitHub ↗</a>' : ""}</nav></header>
<main><div><h1>Close the tabs.<br><em>Keep your place.</em></h1>
<p>Save comics from different sites in one library. Pick up at your last chapter and see which source has the next one.</p>
<form method="post" action="/auth/google" aria-label="Sign in to qRub"><button type="submit">Continue with Google <span aria-hidden="true">→</span></button></form>
<small>${registration === "open" ? "Your first sign-in creates a free qRub account." : "Sign in with an existing qRub account."} Sync is optional.</small></div>
<svg class="art" viewBox="0 0 560 430" aria-hidden="true">
<defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#814362"/><stop offset=".62" stop-color="#ff906d"/><stop offset="1" stop-color="#ffdb93"/></linearGradient>
<pattern id="lights" width="8" height="12" patternUnits="userSpaceOnUse"><rect width="5" height="6" fill="#ffba89"/></pattern>
<pattern id="ink" width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.3" fill="#291b30" opacity=".4"/></pattern>
<clipPath id="panels"><path d="M24 26L386 4 316 220 6 244Z M398 4L555 28 540 200 329 219Z M6 256L539 213 519 413 18 425Z"/></clipPath></defs>
<g clip-path="url(#panels)"><rect width="560" height="430" fill="url(#sky)"/><circle cx="371" cy="159" r="108" fill="#ffe4ad"/>
<path d="M0 214L166 112 243 190 275 166 352 227 520 119 560 173V430H0Z" fill="#ad5160"/>
<path d="M0 245L166 112 112 213 169 173 258 287H0ZM560 163L520 119 476 201 550 164Z" fill="url(#ink)"/>
<path d="M0 84L221 67 130 78 244 80 0 100ZM413 98L560 67V85L487 90 513 93Z" fill="#ffb18e"/>
<path d="M269 78l16 4 12-8-11 13zM231 98l12 3 8-6-7 11zM317 55l9 1 6-6-6 10z" fill="#271e2c"/>
${city}
<path d="M0 337L560 294V430H0Z" fill="#16141e"/>
<path d="M0 334L560 291M0 341L560 298" stroke="#f79470" stroke-width="2"/>
<path d="M80 321V134h7v186M47 149h74v7H47Z" fill="#211d2a"/>
<path d="M-10 125Q40 157 84 150Q297 241 582 86M-10 141Q40 159 84 154Q302 270 585 117" fill="none" stroke="#261e2b" stroke-width="2"/>
<path d="M232 319q8-55 40-70l-5-32 18 13q14-5 23 0l18-14-5 34q13 15-2 29l9 39z" fill="#15141c"/>
<path d="M255 310Q224 281 190 303T146 297" fill="none" stroke="#15141c" stroke-width="13" stroke-linecap="round"/>
<path d="M321 248l5-35-18 14q-8-4-19-2M236 297q4-35 36-52" stroke="#ffd593" stroke-width="3" fill="none"/>
<path d="M38 390L530 345 491 413 38 430Z" fill="url(#ink)"/></g>
<path d="M434 10l53 8-9 88-25-24-29 16Z" fill="#ff906d" stroke="#19171c" stroke-width="5"/>
</svg></main>
<section aria-label="Library features"><div><h2>One series, multiple sites</h2><p>Keep alternate links together. Choose the edition you want to read.</p></div><div><h2>Follow new chapters</h2><p>Compare reports by source. Get optional alerts for supported sites with Companion.</p></div><div><h2>Keep your own copy</h2><p>Download a portable backup or sync your library across browsers.</p></div></section>
<footer>${registration === "open" ? '<a href="https://github.com/FDZ3006/qRub#start-reading">Read locally without an account ↗</a>' : ""}<nav><a href="/privacy">Privacy</a><a href="/terms">Terms</a></nav></footer>
</div></body></html>`,
		{ headers: { ...headers, "content-type": "text/html; charset=utf-8" } },
	);
}
