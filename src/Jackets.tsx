import { createContext, useContext, useEffect, useState, useRef } from "react";
import { jacketReference } from "./reading.ts";
import type { Book } from "./domain.ts";

export const Jackets = createContext("");
let running = 0;
const waiting: (() => void)[] = [];
async function load(signal: AbortSignal, body: string) {
	if (running >= 2) await new Promise<void>((done) => waiting.push(done));
	else running++;
	try {
		signal.throwIfAborted();
		const result = await fetch("/api/jacket", {
			method: "POST",
			headers: { "X-qrub": "1", "Content-Type": "application/json" },
			body,
			signal,
		});
		if (!result.ok) throw Error("cover");
		return await result.blob();
	} finally {
		const next = waiting.shift();
		if (next) next();
		else running--;
	}
}
export function useJacket(id: string, cover: Book["cover"]) {
	const element = useRef<HTMLDivElement>(null);
	const permission = useContext(Jackets);
	const ref = permission && jacketReference(cover);
	const [image, set] = useState({ key: "", url: "" });
	const key = ref ? JSON.stringify({ permission, id, ref }) : "";
	useEffect(() => {
		const node = element.current;
		if (!node || !ref) return;
		const controller = new AbortController();
		const { signal } = controller;
		let url = "";
		const observer = new IntersectionObserver(
			([entry]) => {
				if (!entry.isIntersecting || signal.aborted) return;
				observer.disconnect();
				load(
					signal,
					JSON.stringify({ generation: permission.split(":")[0], id, ref }),
				)
					.then((blob) => {
						if (signal.aborted) return;
						url = URL.createObjectURL(blob);
						set({ key, url });
					})
					.catch(() => {
						if (!signal.aborted) set({ key, url: "" });
					});
			},
			{ rootMargin: "100px" },
		);
		observer.observe(node);
		return () => {
			controller.abort();
			observer.disconnect();
			if (url) URL.revokeObjectURL(url);
		};
	}, [permission, id, ref, key]);
	return {
		element,
		url: key && key === image.key ? image.url : "",
		loading: !!key && key !== image.key,
		failed: !!key && key === image.key && !image.url,
	};
}
