import { useEffect, useState, type RefObject } from "react";
import { sha } from "./digest.ts";
import { check } from "./state.ts";

const cache = new Map<string, string>();
let queue = Promise.resolve();
async function thumbnail(id: string, large: boolean) {
	const encoded = await window.__TAURI__.core.invoke<string>("desktop", {
		request: { op: "asset", id },
	});
	const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
	check(sha(bytes) === id, "missingAsset");
	if (large) return "data:image/webp;base64," + encoded;
	const bitmap = await createImageBitmap(
		new Blob([bytes], { type: "image/webp" }),
	);
	try {
		const scale = Math.min(300 / bitmap.width, 450 / bitmap.height, 1);
		const canvas = document.createElement("canvas");
		canvas.width = Math.max(1, Math.round(bitmap.width * scale));
		canvas.height = Math.max(1, Math.round(bitmap.height * scale));
		canvas
			.getContext("2d")
			?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
		return canvas.toDataURL("image/webp", 0.84);
	} finally {
		bitmap.close();
	}
}
export function useDesktopMedia(
	node: RefObject<HTMLDivElement | null>,
	id: string | undefined,
	large: boolean,
) {
	const [loaded, set] = useState({ key: "", url: "" });
	const key = id + ":" + large;
	useEffect(() => {
		const el = node.current;
		if (!id || !el) return;
		let token = 0;
		const observer = new IntersectionObserver(
			([entry]) => {
				const current = ++token;
				if (!entry.isIntersecting) {
					set({ key: "", url: "" });
					return;
				}
				queue = queue
					.then(async () => {
						if (token !== current) return;
						const url = cache.get(key) ?? (await thumbnail(id, large));
						if (token !== current) return;
						if (!large) {
							cache.delete(key);
							cache.set(key, url);
							if (cache.size > 40) {
								const oldest = cache.keys().next();
								if (!oldest.done) cache.delete(oldest.value);
							}
						}
						set({ key, url });
					})
					.catch(() => {
						if (token === current) set({ key, url: "data:," });
					});
			},
			{ rootMargin: "250px" },
		);
		observer.observe(el);
		return () => {
			token++;
			observer.disconnect();
		};
	}, [node, key, id, large]);
	return loaded.key === key ? loaded.url : "";
}
