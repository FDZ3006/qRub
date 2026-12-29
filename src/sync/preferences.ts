import { z } from "zod";

const shelf = z.enum(["Favorites", "Continue reading", "Library"]);
const unique = (items: string[]) => new Set(items).size === items.length;
// Browser permissions and source grants must never travel with appearance settings.
export const appearance = z.strictObject({
	lang: z.enum(["en", "id"]),
	theme: z.enum(["system", "light", "dark", "oled"]),
	motion: z.enum(["off", "subtle", "expressive"]),
	view: z.enum(["Gallery", "Cards", "List"]),
	layout: z.strictObject({
		density: z.enum(["Comfortable", "Balanced", "Compact"]),
		limit: z.number().int().min(1).max(5),
		wide: z.boolean(),
		order: z.array(shelf).length(3).refine(unique),
		hidden: z.array(shelf).max(3).refine(unique),
	}),
});
