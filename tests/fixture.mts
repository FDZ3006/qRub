import { mkdtempSync, realpathSync, lstatSync } from "node:fs";
import { artwork } from "./art.mts";
import sharp from "sharp";
import { Store, record } from "../server/state.ts";
import { serve } from "../server/http.ts";
import { blank } from "../src/domain.ts";
const root = mkdtempSync("/tmp/qrub-");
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
const preview = process.argv.includes("--preview");
const rich = preview || process.argv.includes("--rich");
if (!/^\/tmp\/qrub-[a-zA-Z0-9]+$/.test(root))
	throw Error("Disposable profile required");
if (realpathSync(root) !== root || lstatSync(root).isSymbolicLink())
	throw Error("Unsafe fixture path");
const store = new Store(root, true);
const catalog = Array.from({ length: 225 }, (_, i) => {
	const b = blank("test" + i, names[i % 13] + (i > 12 ? " " + (i + 1) : ""));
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
	return b;
});
const sorted = catalog.slice().sort((a, b) => a.title.localeCompare(b.title));
for (const [i, b] of catalog.entries()) {
	if (rich ? i % 7 !== 3 : i < 20) {
		const asset = store.put(
			await sharp(Buffer.from(artwork(i, b.title, sorted.indexOf(b))))
				.webp()
				.toBuffer(),
		);
		b.cover = { ...b.cover, state: "manual", locked: true, asset };
	}
	b.aliases = ["test-alias-" + i];
	b.position = i > 208 ? null : String(i);
	b.favorite = i === 1;
	b.certainty = !b.position
		? "unknown"
		: i % 7 === 2
			? "estimated"
			: "confirmed";
	b.status = b.position !== null ? "Reading" : "Plan to Read";
	b.scope = b.latestScope = "First";
	b.latest = String(2 * i);
	b.preferred = "main";
	b.sources = [
		{
			id: "main",
			url:
				"https://example.org/" +
				(rich && i > 208
					? i % 2
						? "series/" + i
						: "read/1?series=" + i
					: "read/" + i),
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
const app = serve(
	store,
	preview ? 4284 : process.argv.includes("--demo") ? 4282 : 0,
);
app.on("listening", () => {
	const a = app.address();
	if (a && typeof a !== "string")
		process.stdout.write(JSON.stringify({ port: a.port, root: store.root }));
});
process.on("SIGTERM", () => app.close());
