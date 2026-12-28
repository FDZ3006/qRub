import { command, type Command } from "./protocol.ts";
import { check } from "../../src/state.ts";

type Pending = { key: number; scope: string; op: Command };
type Receipt = { operation: string; epoch: string; seq: number };
type Scope = { profile: string; owner: string; epoch: string };

// The separate database and per-profile keys keep the experiment isolated.
function open() {
	return new Promise<IDBDatabase>((resolve, reject) => {
		const request = indexedDB.open("qrub-sync-experiment", 1);
		request.onupgradeneeded = () => {
			const store = request.result.createObjectStore("pending", {
				keyPath: "key",
				autoIncrement: true,
			});
			store.createIndex("queue", "scope");
			store.createIndex("operation", ["scope", "op.operation"], {
				unique: true,
			});
		};
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
}

async function transaction<T>(
	mode: IDBTransactionMode,
	execute: (store: IDBObjectStore) => IDBRequest<T>,
) {
	const db = await open();
	try {
		return await new Promise<T>((resolve, reject) => {
			const tx = db.transaction("pending", mode);
			const request = execute(tx.objectStore("pending"));
			tx.oncomplete = () => resolve(request.result);
			tx.onabort = () => reject(tx.error);
		});
	} finally {
		db.close();
	}
}

export function outbox({ profile, owner, epoch }: Scope) {
	const scope = JSON.stringify([profile, owner, epoch]);
	const first = () =>
		transaction<Pending | undefined>("readonly", (store) =>
			store.index("queue").get(scope),
		);
	return {
		first,
		async enqueue(input: unknown) {
			const op = command.parse(input);
			check(op.epoch === epoch, "resync");
			await transaction("readwrite", (store) => store.add({ scope, op }));
		},
		async flush(
			send: (expectedOwner: string, op: Command) => Promise<Receipt>,
		) {
			// Stop on any conflict. An acknowledgement never advances a pull cursor.
			return navigator.locks.request(scope, async () => {
				let sent = 0;
				for (let item = await first(); item; item = await first()) {
					const receipt = await send(owner, item.op);
					check(
						receipt.operation === item.op.operation &&
							receipt.epoch === epoch &&
							Number.isSafeInteger(receipt.seq) &&
							receipt.seq > 0,
						"wrong receipt",
					);
					await transaction("readwrite", (store) => store.delete(item.key));
					sent++;
				}
				return sent;
			});
		},
	};
}
