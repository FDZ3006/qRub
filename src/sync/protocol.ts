import { z } from "zod";
import { key } from "../domain.ts";

const base = {
	protocol: z.literal(1),
	operation: z.uuid(),
	epoch: z.uuid(),
	id: key,
	revision: z.int().nonnegative(),
};
export const command = z.discriminatedUnion("action", [
	z.strictObject({
		...base,
		action: z.literal("add"),
		id: z.uuid(),
		revision: z.literal(0),
		title: z.string().trim().min(1).max(512),
		url: z.string().max(4096),
	}),
	z.strictObject({
		...base,
		action: z.literal("edit"),
		patch: z.record(z.string(), z.unknown()),
		complete: z.boolean().optional(),
	}),
	z.strictObject({ ...base, action: z.literal("delete") }),
	z.strictObject({ ...base, action: z.literal("opened"), source: key }),
	z.strictObject({ ...base, action: z.literal("undo"), event: key }),
]);
export type Command = z.infer<typeof command>;
export type Cursor = { epoch: string; seq: number };
