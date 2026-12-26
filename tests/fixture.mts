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
for (let i = 0; i < 39; i++) {
	const b = blank("test" + i, names[i % 13] + (i > 12 ? " " + (i + 1) : ""));
	const n = i % 8;
	const svg = `<svg width="360" height="540" xmlns="http://www.w3.org/2000/svg"><rect width="360" height="540" fill="${colors[n]}"/><circle cx="${100 + 20 * n}" cy="220" r="${60 + n * 10}" fill="#ffdb96"/>${Array.from({ length: 6 }, (_, j) => `<path fill="hsl(${n * 47},35%,${45 - j * 6}%)" d="M0 ${205 + j * 48} L${55 + ((n * 67 + j * 101) % 256)} ${120 + j * 53} L360 ${280 + j * 35} V540 H0Z"/>`).join("")}<text x="20" y="60" fill="white" font-size="32" font-family="serif">${b.title.split(" ")[0]}</text><text x="20" y="495" font-size="24" fill="white">VOL. ${i + 1}</text></svg>`;
	const asset = store.put(await sharp(Buffer.from(svg)).webp().toBuffer());
	if (i < 20) b.cover = { ...b.cover, state: "manual", locked: true, asset };
	b.aliases = ["test-alias-" + i];
	b.position = String(i);
	b.certainty = "confirmed";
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
const app = serve(store, 0);
app.on("listening", () => {
	const a = app.address();
	if (a && typeof a !== "string")
		process.stdout.write(JSON.stringify({ port: a.port, root: store.root }));
});
process.on("SIGTERM", () => app.close());
