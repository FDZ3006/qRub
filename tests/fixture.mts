import { mkdtempSync } from "node:fs";
import sharp from "sharp";
import { Store, record } from "../server/state.ts";
import { serve } from "../server/http.ts";
import { blank } from "../src/domain.ts";
const store = new Store(mkdtempSync("/tmp/qrub-"), true);
const names = [
	"Moonlit Railway",
	"The Glass Diver",
	"Orchard of Stars",
	"Midnight Circuit",
	"Rain over Yarrow",
	"Crimson Peak",
	"The Paper Kingdom",
	"Blue Lantern",
	"Brass & Bloom",
	"The Last Astronomer",
	"Northbound",
	"The Ember Garden",
	"星空の旅 • Illustrated Tales From a Very Distant Shore Beyond the Endless Sea",
];
const colors = [
	"#315688",
	"#924432",
	"#316761",
	"#443556",
	"#295e72",
	"#a03130",
	"#705345",
	"#2b4670",
];
for (let i = 0; i < 225; i++) {
	const b = blank("test" + i, names[i % 13] + (i > 12 ? " " + (i + 1) : ""));
	const n = i % 8;
	const stars = Array.from(
		{ length: 70 },
		(_, j) =>
			`<circle cx="${(j * j * 17) % 359}" cy="${(j * j * 11 + n * 15) % 275}" r="${(j % 4) * 0.5}" opacity=".8" fill="#ffe7bc"/>`,
	).join("");
	const forest = Array.from(
		{ length: 36 },
		(_, j) =>
			`<path transform="translate(${j * 11},450) scale(${0.36 + Math.sin(j / 6 + n) * 0.2 + (j % 7) * 0.04})" d="M0 -220L-23 -153H-13L-36 -94H-21L-52 -20H-8V120H8V-20H52L21 -94H36L13 -153H23Z" fill="#141928"/>`,
	).join("");
	const svg = `<svg width="360" height="540" xmlns="http://www.w3.org/2000/svg">
<defs><linearGradient id="d" x2="0" y2="1"><stop stop-color="${colors[n]}"/><stop offset=".68" stop-color="${n % 2 ? "#ffb976" : "#c0e2df"}"/></linearGradient></defs>
<rect width="360" height="540" fill="url(#d)"/>${stars}
<circle cx="${80 + n * 24}" cy="202" r="${42 + n * 5}" fill="#fff0c5"/>
${Array.from({ length: 4 }, (_, j) => `<path fill="${colors[n]}" opacity="${0.36 + 0.17 * j}" d="M0 ${215 + j * 43} Q90 ${265 + j * 17} ${105 + ((n * 67 + j * 101) % 180)} ${155 + j * 65} L360 ${290 + j * 32} V540 H0Z"/>`).join("")}
<path fill="#141928" d="M0 331H360V349H0Z M40 349H58V460H40Z M300 349H320V460H300Z"/>
${i % 2 ? `<rect x="102" y="309" width="159" height="22" rx="6" fill="#342332"/><path d="M110 318h140" stroke="#ffde9b" stroke-width="8" stroke-dasharray="8 5"/>` : `<circle cx="163" cy="289" r="6" fill="#151b29"/><path d="M157 295h12l8 25h-8v13h-4l-2 -13 -3 13h-4l1 -13h-6z" fill="#151b29"/><path d="M166 295q27 5 50 -14q-21 25 -50 19z" fill="#c94f2c"/>`}
${forest}<rect y="428" width="360" height="112" fill="#141928"/>
<text x="180" y="68" text-anchor="middle" font-family="serif" fill="white" font-size="36">${b.title.split(" ")[0]}</text>
<text x="180" y="99" text-anchor="middle" font-family="serif" font-size="21" fill="white">${b.title.split(" ").slice(1, 4).join(" ").replace("&", "&amp;")}</text>
<text x="180" y="494" text-anchor="middle" fill="#ffde9b" font-size="18">V O L .   ${i + 1}</text></svg>`;
	const asset =
		i >= 20
			? undefined
			: store.put(await sharp(Buffer.from(svg)).webp().toBuffer());
	if (i < 20) b.cover = { ...b.cover, state: "manual", locked: true, asset };
	if (i > 12)
		b.title =
			[
				"Winter",
				"East",
				"Evening",
				"Green",
				"Midnight",
				"North",
				"Red",
				"Silver",
				"Summer",
				"Wild",
			][i % 10] +
			" " +
			b.title;
	b.aliases = ["test-alias-" + i];
	b.position = i > 208 ? null : String(i);
	b.favorite = i === 1;
	b.certainty = !b.position
		? "unknown"
		: i % 7 === 2
			? "estimated"
			: "confirmed";
	b.status = i < 25 ? "Reading" : "Plan to Read";
	b.scope = b.latestScope = "First";
	b.latest = String(2 * i);
	b.preferred = "main";
	b.sources = [
		{
			id: "main",
			url: "https://example.org/read/" + i,
			name: "First",
			edition: "First",
			number: null,
			kind: "page",
		},
	];
	store.transaction((s) => {
		s.books.push(b);
		record(s, b, "import");
	});
}
const app = serve(store, process.argv.includes("--demo") ? 4282 : 0);
app.on("listening", () => {
	const a = app.address();
	if (a && typeof a !== "string")
		process.stdout.write(JSON.stringify({ port: a.port, root: store.root }));
});
process.on("SIGTERM", () => app.close());
