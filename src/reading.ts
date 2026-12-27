// Only saved, canonical cover references can be requested by the local candidate.
export function jacketReference(cover: {
	state: string;
	ref?: string;
	asset?: string;
}) {
	const ref = cover.ref || "";
	return !cover.asset &&
		cover.state === "restricted" &&
		/^https:\/\/cdn\.asurascans\.com\/asura-images\/covers\/[A-Za-z0-9_-][A-Za-z0-9_.-]{0,300}\.(webp|jpg|jpeg|png)$/i.test(
			ref,
		)
		? ref
		: "";
}
