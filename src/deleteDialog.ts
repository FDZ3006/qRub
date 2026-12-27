// The web client and the unpacked extension review the same frozen selection.
export function chooseDeletion<T extends { title: string }>(
	items: T[],
	single: boolean,
	host: (b: T) => string,
	t: (en: string, id: string) => string,
	scope: string,
): Promise<T[]> {
	return new Promise((resolve) => {
		const dialog = document.createElement("dialog");
		dialog.className = "deleteDialog";
		document.body.append(dialog);
		let result: T[] = [];
		dialog.onclose = () => {
			dialog.remove();
			resolve(result);
		};
		function element<K extends keyof HTMLElementTagNameMap>(
			parent: HTMLElement,
			tag: K,
			text = "",
		) {
			const el = document.createElement(tag);
			el.textContent = text;
			parent.append(el);
			return el;
		}
		const heading = element(dialog, "h2");
		const note = element(dialog, "p");
		const toggle = element(dialog, "button");
		const list = element(dialog, "div");
		list.className = "deleteList";
		const actions = element(dialog, "div");
		actions.className = "deleteActions";
		const cancel = element(actions, "button", t("Cancel", "Batal"));
		const proceed = element(actions, "button");
		const chosen = new Set<T>(single ? items : []);
		let review = single;
		function update() {
			const count = chosen.size;
			toggle.textContent =
				count === items.length
					? t("Clear selection", "Kosongkan pilihan")
					: t("Select all filtered", "Pilih semua hasil") +
						" (" +
						items.length +
						")";
			proceed.disabled = !count;
			proceed.className = review ? "deleteFinal" : "primary";
			proceed.textContent =
				(review
					? t("Delete permanently", "Hapus permanen")
					: t("Review deletion", "Tinjau penghapusan")) +
				" (" +
				count +
				")";
		}
		function show() {
			heading.textContent = review
				? t("Delete permanently?", "Hapus permanen?")
				: t("Select series", "Pilih seri");
			dialog.setAttribute("aria-label", heading.textContent);
			note.textContent = review
				? scope +
					" " +
					t(
						"Progress, history and unused covers will be removed. This cannot be undone.",
						"Progres, riwayat, dan sampul yang tidak digunakan akan dihapus. Tindakan ini tidak bisa dibatalkan.",
					)
				: t(
						"All matching pages are included. Check the titles before continuing.",
						"Semua halaman hasil disertakan. Periksa judul sebelum lanjut.",
					);
			toggle.hidden = review;
			list.replaceChildren();
			for (const b of items) {
				if (review && !chosen.has(b)) continue;
				const row = element(list, "label");
				if (!review) {
					const box = element(row, "input");
					box.type = "checkbox";
					box.checked = chosen.has(b);
					box.onchange = () => {
						if (box.checked) chosen.add(b);
						else chosen.delete(b);
						update();
					};
				}
				const title = element(row, "span", b.title);
				element(title, "small", host(b));
			}
			list.scrollTop = 0;
			update();
			cancel.focus();
		}
		toggle.onclick = () => {
			if (chosen.size === items.length) chosen.clear();
			else for (const b of items) chosen.add(b);
			show();
		};
		cancel.onclick = () => dialog.close();
		proceed.onclick = () => {
			if (!review) {
				review = true;
				show();
				return;
			}
			result = [...chosen];
			dialog.close();
		};
		show();
		dialog.showModal();
		cancel.focus();
	});
}
