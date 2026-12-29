// Pure offline prototype. No session material or production database access.
import type { Book } from "../../src/domain.ts";
import { check } from "../../src/state.ts";
import { prepareSnapshot } from "../../src/snapshot.ts";

function publicLink(raw: string) {
	const u = new URL(raw);
	check(
		u.protocol === "https:" &&
			!u.username &&
			!u.password &&
			!u.search &&
			!u.hash,
		"privateLink",
	);
	return u.href;
}
export function share(b: Book) {
	return {
		id: b.id,
		title: b.title,
		position: b.position,
		scope: b.scope,
		certainty: b.certainty,
		status: b.status,
		favorite: b.favorite,
		preferred: b.preferred,
		sources: b.sources.map(({ id, edition, url, kind }) => ({
			id,
			edition,
			url: publicLink(url),
			kind,
		})),
		latest: b.latest,
		latestScope: b.latestScope,
		observed: b.observed,
		cover: b.cover.ref ? publicLink(b.cover.ref) : null,
	};
}
type Shared = ReturnType<typeof share>;
type Identity = { profile: string; account: string };
type Head = Identity & { revision: number; rows: Shared[] };
const same = (a: unknown, b: unknown) =>
	JSON.stringify(a) === JSON.stringify(b);
function verify(a: Identity, b: Identity) {
	check(
		a.account &&
			a.profile &&
			a.account === b.account &&
			a.profile === b.profile,
		"identity",
	);
}
export function preview(base: Head, local: Head, remote: Head) {
	verify(base, local);
	verify(base, remote);
	check(base.revision <= remote.revision, "stale");
	const [left, right, original] = [local, remote, base].map((h) => {
		const m = new Map(h.rows.map((r) => [r.id, r]));
		check(m.size === h.rows.length, "duplicate");
		return m;
	});
	const conflicts: string[] = [],
		rows: Shared[] = [];
	for (const id of new Set([
		...original.keys(),
		...left.keys(),
		...right.keys(),
	])) {
		const a = left.get(id),
			b = right.get(id),
			o = original.get(id);
		if (o && (!a || !b)) {
			conflicts.push(id);
			continue;
		}
		if (same(a, b) || same(b, o)) {
			if (a) rows.push(a);
		} else if (same(a, o)) {
			if (b) rows.push(b);
		} else conflicts.push(id);
	}
	return { conflicts, proposal: { ...remote, rows } };
}
export class OfflineQueue {
	private pending?: { id: string; base: Head; local: Head };
	enqueue(base: Head, local: Head) {
		verify(base, local);
		check(!this.pending, "pending");
		this.pending = structuredClone({ id: crypto.randomUUID(), base, local });
	}
	review(remote: Head) {
		check(this.pending, "empty");
		const { id, base, local } = this.pending;
		return { id, ...preview(base, local, remote) };
	}
	async flush(
		remote: Head,
		approved: ReturnType<OfflineQueue["review"]>,
		backup: () => Promise<void>,
		send: (request: { id: string; proposal: Head }) => Promise<string>,
	) {
		const review = this.review(remote);
		check(!review.conflicts.length && same(review, approved), "review");
		await prepareSnapshot(JSON.stringify(review.proposal));
		await backup();
		const ack = await send({ id: review.id, proposal: review.proposal });
		check(ack === review.id, "ack");
		if (this.pending?.id === ack) this.pending = undefined;
	}
}

// Simulate a system-browser handoff. The returned account would have to come
// from a verified, server-side Google session in an actual implementation.
export function pairing(profile: string, origin: string, now: number) {
	const destination = new URL(origin);
	check(
		destination.origin === origin && destination.protocol === "https:",
		"destination",
	);
	check(profile, "profile");
	const state = crypto.randomUUID();
	let used = false;
	return {
		url: origin + "/desktop/pair?state=" + state,
		confirm(
			result: { state: string; origin: string; account: string },
			selected: Identity,
			at: number,
		) {
			check(!used && at >= now && at - now < 120000, "expired");
			check(result.origin === origin && result.state === state, "destination");
			const binding = { profile, account: result.account };
			verify(binding, selected);
			used = true;
			return binding;
		},
	};
}
