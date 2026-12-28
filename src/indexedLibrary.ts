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

// The caller holds the library's Web Lock. A failed save or reload never
// clears the pending command. Only a matching receipt or explicit discard does.
export type PendingChange = {
	operation: string;
	epoch: string;
	[key: string]: unknown;
};
export async function pendingChange(
	owner: string,
	write?: PendingChange | null,
	forget = false,
	expected?: string,
) {
	const db = await open();
	try {
		return await new Promise<PendingChange | undefined>((resolve, reject) => {
			const tx = db.transaction(
				"libraries",
				write === undefined ? "readonly" : "readwrite",
			);
			const store = tx.objectStore("libraries"),
				key = `${owner}:pending`;
			const read = store.get(key);
			if (write === null) store.delete(key);
			else if (write && expected)
				read.onsuccess = () => {
					if (read.result?.operation !== expected) tx.abort();
					else store.put(write, key);
				};
			else if (write) store.add(write, key);
			if (forget)
				for (const suffix of [":library", ":demo"])
					store.delete(owner + suffix);
			tx.oncomplete = () => resolve(read.result);
			tx.onabort = () => reject(tx.error ?? Error("storage"));
		});
	} finally {
		db.close();
	}
}
