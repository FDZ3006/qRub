import type { Library } from "./browserLibrary.ts";

function open() {
	return new Promise<IDBDatabase>((resolve, reject) => {
		const r = indexedDB.open("qrub-beta", 1);
		r.onupgradeneeded = () => r.result.createObjectStore("libraries");
		r.onsuccess = () => resolve(r.result);
		r.onerror = () => reject(r.error);
		r.onblocked = () => reject(Error("conflict"));
	});
}
export async function access(key: string, write?: Library) {
	const db = await open().catch((e) => {
		if (e.message === "conflict") throw e;
		throw Error(e.name === "QuotaExceededError" ? "quota" : "storage");
	});
	try {
		return await new Promise<Library | undefined>((resolve, reject) => {
			const tx = db.transaction("libraries", write ? "readwrite" : "readonly");
			const store = tx.objectStore("libraries");
			const read = store.get(key);
			let stale = false;
			read.onsuccess = () => {
				if (!write) return;
				if ((read.result?.revision ?? 0) !== write.revision) {
					stale = true;
					tx.abort();
					return;
				}
				write.revision++;
				store.put(write, key);
			};
			tx.oncomplete = () => resolve(read.result);
			tx.onabort = () =>
				reject(
					tx.error?.name === "QuotaExceededError"
						? Error("quota")
						: Error(stale ? "conflict" : "storage"),
				);
		});
	} finally {
		db.close();
	}
}
