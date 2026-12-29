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
type Request = { id: string; proposal: Head };
type Pending = {
	id: string;
	base: Head;
	local: Head;
	approved?: Head;
};
type Journal = {
	owner: Identity;
	read(): string | null;
	replace(expected: string | null, next: string | null): boolean;
};
type Send = (request: Request) => Promise<string>;

// The test journal commits the exact reviewed request before the first send.
// An ambiguous acknowledgement must never turn into a second, different edit.
export class OfflineQueue {
	private pending?: Pending;
	private journal?: Journal;
	private active = true;
	constructor(journal?: Journal) {
		this.journal = journal;
		const saved = journal?.read();
		if (journal && saved !== null && saved !== undefined) {
			const item: Pending = JSON.parse(saved);
			verify(journal.owner, item.base);
			verify(item.base, item.local);
			check(
				typeof item.id === "string" &&
					item.id.length === 36 &&
					JSON.stringify(item) === saved,
				"damaged",
			);
			if (item.approved) verify(item.base, item.approved);
			this.pending = item;
		}
	}
	private persist(next?: Pending) {
		check(this.active, "disconnected");
		if (this.journal) {
			const before = this.pending ? JSON.stringify(this.pending) : null;
			const after = next ? JSON.stringify(next) : null;
			check(this.journal.replace(before, after), "stale");
		}
		this.pending = next;
	}
	disconnect() {
		this.active = false;
	}
	enqueue(base: Head, local: Head) {
		verify(base, local);
		if (this.journal) verify(this.journal.owner, base);
		check(!this.pending, "pending");
		this.persist(structuredClone({ id: crypto.randomUUID(), base, local }));
	}
	review(remote: Head) {
		check(this.active, "disconnected");
		check(this.pending, "empty");
		const { id, base, local } = this.pending;
		return structuredClone({ id, ...preview(base, local, remote) });
	}
	async retry(owner: Identity, send: Send) {
		check(this.active, "disconnected");
		const item = this.pending;
		check(item?.approved, "unapproved");
		verify(item.base, owner);
		if (this.journal)
			check(this.journal.read() === JSON.stringify(item), "stale");
		const ack = await send({
			id: item.id,
			proposal: structuredClone(item.approved),
		});
		check(ack === item.id, "ack");
		check(this.pending === item, "stale");
		this.persist();
	}
	async flush(
		remote: Head,
		approved: ReturnType<OfflineQueue["review"]>,
		backup: () => Promise<void>,
		send: Send,
	) {
		const review = this.review(remote);
		check(!review.conflicts.length && same(review, approved), "review");
		const item = this.pending;
		check(item, "empty");
		if (item.approved) {
			check(same(item.approved, review.proposal), "receipt");
		} else {
			await prepareSnapshot(JSON.stringify(review.proposal));
			await backup();
			check(item === this.pending, "stale");
			this.persist({ ...item, approved: review.proposal });
		}
		await this.retry(remote, send);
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
