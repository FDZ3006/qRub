import { useState, useRef, useEffect } from "react";
import type { Book } from "./domain.ts";
import {
	domains,
	imageLink,
	lookup,
	searchable,
	type Match,
} from "./coverLinks.ts";
import { jacketReference } from "./reading.ts";
type Translate = (en: string, id: string) => string;
export function OnlineCovers({
	books,
	t,
	asura,
	hosts,
	library,
	toggle,
	apply,
	compact = false,
}: {
	books: Book[];
	t: Translate;
	asura: boolean;
	hosts: Set<string>;
	library: boolean;
	toggle: (changes: Record<string, boolean>) => void;
	apply: (id: string, url: string) => void;
	compact?: boolean;
}) {
	const [changes, stage] = useState<Record<string, boolean>>({});
	function change(key: string, initial: boolean) {
		if (compact) return toggle({ [key]: !initial });
		const copy = { ...changes };
		if (key in copy) delete copy[key];
		else copy[key] = !initial;
		stage(copy);
	}
	const countChanges = Object.keys(changes).length;
	const controller = useRef<AbortController | null>(null);
	const [running, setRunning] = useState(false);
	const [selected, select] = useState<string[]>([]);
	const [results, show] = useState<Record<string, Match[]>>({});
	const [stats, report] = useState({ checked: 0, failed: 0 });
	const eligible = books.filter(searchable);
	const count = books.filter(
		(b) => !b.archived && jacketReference(b.cover),
	).length;
	const cancel = () => {
		controller.current?.abort();
		controller.current = null;
		setRunning(false);
	};
	useEffect(() => {
		const stop = () => controller.current?.abort();
		window.addEventListener("qrub-locked", stop);
		return () => {
			stop();
			window.removeEventListener("qrub-locked", stop);
		};
	}, []);
	useEffect(() => {
		if (!library) {
			controller.current?.abort();
			show({});
			select([]);
		}
	}, [library]);
	async function find() {
		const job = new AbortController();
		controller.current = job;
		setRunning(true);
		let checked = 0,
			failed = 0;
		report({ checked, failed });
		for (const b of eligible.filter((b) => selected.includes(b.id))) {
			if (job.signal.aborted) break;
			try {
				const list = await lookup(b.title, job.signal);
				if (job.signal.aborted) break;
				show((old) => ({ ...old, [b.id]: list }));
			} catch (e) {
				if (job.signal.aborted) break;
				failed++;
				if (e instanceof Error && e.message === "429") {
					report({ checked: checked + 1, failed });
					break;
				}
			}
			report({ checked: ++checked, failed });
			if (checked < selected.length)
				await new Promise((resolve) => setTimeout(resolve, 1250));
		}
		if (controller.current === job) cancel();
	}
	return (
		<>
			<h3>{t("Online covers", "Sampul online")}</h3>
			<p>
				{t(
					"Cover permissions stay on this device. Enable trusted sites separately in each browser or desktop profile. qRub loads supported MangaDex and WEBTOON thumbnails by public ID or image path and caches them for up to an hour. Other images load directly. Hosts see your IP and image paths and may receive cookies. Changes reload this tab.",
					"Izin sampul hanya untuk perangkat ini. Aktifkan situs tepercaya di tiap browser atau profil desktop secara terpisah. qRub memuat sampul MangaDex dan WEBTOON yang didukung lewat ID atau alamat gambar publik dan menyimpannya hingga satu jam. Gambar lain dimuat langsung. Situs melihat IP dan lokasi gambar serta mungkin menerima cookie. Tab akan dimuat ulang.",
				)}
			</p>
			{countChanges > 0 && (
				<div className="row coverApply">
					<span role="status">
						{countChanges} {t("pending", "tertunda")}
					</span>
					<button
						type="button"
						className="primary"
						onClick={() => toggle(changes)}
					>
						{t("Apply changes", "Terapkan perubahan")}
					</button>
					<button type="button" onClick={() => stage({})}>
						{t("Cancel", "Batal")}
					</button>
				</div>
			)}
			{Array.from(domains(books, location.origin), ([host, n]) => (
				<section
					key={host}
					data-pending={host in changes}
					className="coverChoice"
				>
					<div style={{ overflowWrap: "anywhere", minWidth: 0 }}>
						<strong>{host}</strong>
						{host === "webtoon-phinf.pstatic.net" && (
							<small>
								{t(
									"Allow qRub to request public WEBTOON thumbnails for these saved links.",
									"Izinkan qRub memuat thumbnail publik WEBTOON untuk tautan tersimpan ini.",
								)}
							</small>
						)}
						<small>
							{n}{" "}
							{t(n === 1 ? "saved link" : "saved links", "tautan tersimpan")}
						</small>
					</div>
					<button
						type="button"
						aria-label={
							((changes[host] ?? hosts.has(host))
								? t("Turn off", "Matikan")
								: t("Allow", "Izinkan")) +
							" " +
							host
						}
						onClick={() => change(host, hosts.has(host))}
					>
						{(changes[host] ?? hosts.has(host))
							? t("Turn off", "Matikan")
							: t("Allow", "Izinkan")}
					</button>
				</section>
			))}
			{count > 0 && (
				<section className="coverChoice">
					<div>
						<strong>cdn.asurascans.com</strong>
						<small>
							{count} {t("saved links", "tautan tersimpan")}
						</small>
					</div>
					<button type="button" onClick={() => change("asura", asura)}>
						{(changes.asura ?? asura)
							? t("Turn off cdn.asurascans.com", "Matikan cdn.asurascans.com")
							: t("Allow cdn.asurascans.com", "Izinkan cdn.asurascans.com")}
					</button>
				</section>
			)}
			{!compact && (
				<>
					<section className="coverChoice">
						<div>
							<strong>
								<a
									href="https://openlibrary.org/"
									target="_blank"
									rel="noreferrer"
								>
									Open Library
								</a>
							</strong>
							<small>
								{t(
									"Show known cover IDs automatically. The image host sees your IP and cover IDs. Title search is separate.",
									"Tampilkan ID sampul yang dikenal otomatis. Penyedia gambar melihat IP dan ID sampul. Pencarian judul terpisah.",
								)}
							</small>
						</div>
						<button type="button" onClick={() => change("library", library)}>
							{(changes.library ?? library)
								? t("Turn off Open Library", "Matikan Open Library")
								: t("Load Open Library covers", "Muat sampul Open Library")}
						</button>
					</section>
					{library && changes.library !== false && (
						<details>
							<summary>
								{t("Find missing covers", "Cari sampul yang belum ada")} ·{" "}
								{eligible.length}
							</summary>
							<p>
								{t(
									"Select titles to send to Open Library. Review suggestions before saving. No reading history is sent.",
									"Pilih judul untuk dikirim ke Open Library. Tinjau hasil sebelum menyimpan. Riwayat baca tidak dikirim.",
								)}
							</p>
							<div className="row">
								<button
									type="button"
									disabled={running}
									onClick={() => select(eligible.map((b) => b.id))}
								>
									{t("Select all", "Pilih semua")}
								</button>
								<button
									type="button"
									disabled={running}
									onClick={() => select([])}
								>
									{t("Clear selection", "Batal pilih")}
								</button>
								{running ? (
									<button type="button" onClick={cancel}>
										{t("Cancel", "Batal")}
									</button>
								) : (
									<button
										type="button"
										className="primary"
										disabled={!selected.length}
										onClick={find}
									>
										{t("Search", "Cari")} · {selected.length}
									</button>
								)}
							</div>
							<p role="status">
								{t("Checked", "Diperiksa")} {stats.checked} ·{" "}
								{t("Failed", "Gagal")} {stats.failed}
							</p>
							{eligible.map((b) => (
								<div key={b.id}>
									<label className="row">
										<input
											type="checkbox"
											disabled={running}
											checked={selected.includes(b.id)}
											onChange={(e) =>
												select(
													e.target.checked
														? [...selected, b.id]
														: selected.filter((id) => id !== b.id),
												)
											}
										/>
										{b.title}
									</label>
									{results[b.id]?.length === 0 && (
										<small>{t("No matches", "Tidak ada hasil")}</small>
									)}
									{results[b.id]?.map((m) => (
										<button
											type="button"
											className="row"
											key={m.image}
											onClick={() => {
												apply(b.id, imageLink(m.image));
												select(selected.filter((id) => id !== b.id));
											}}
										>
											<img
												width="48"
												height="72"
												loading="lazy"
												referrerPolicy="no-referrer"
												alt=""
												src={imageLink(m.image)}
											/>
											{t("Use cover", "Pakai sampul")} · {m.title} {m.author}
										</button>
									))}
								</div>
							))}
						</details>
					)}
				</>
			)}
		</>
	);
}
