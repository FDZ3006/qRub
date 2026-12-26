import { randomUUID } from "node:crypto";
import { readFileSync, renameSync, existsSync, realpathSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { blank, book, validURL, type Book } from "../src/domain.ts";
import {
	Store,
	check,
	sha,
	privateDir,
	personal,
	work,
	saveFile,
	secureDir,
	record,
	validate,
	type State,
} from "./state.ts";
type Row = Record<string, string>;
type Sheets = Record<
	string,
	{ rows: Record<string, Row>; links: Row; formulas: Row }
>;
export function mapping(input: Sheets, aliases: Record<string, string[]> = {}) {
	let invalid = 0;
	const data = (name: string, id: string, link?: string) => {
		const sheet = input[name];
		const rows = Object.entries(sheet.rows)
			.filter(([n]) => +n > 4)
			.map(([n, r]) => {
				const href = link && sheet.links[link + n];
				if (href && !validURL(href)) invalid++;
				return { ...r, ...(href ? { URL: href } : {}) } as Row;
			});
		check(
			rows.every((r) => r[id]) &&
				new Set(rows.map((r) => r[id])).size === rows.length,
			"collision",
		);
		return rows.sort((a, b) => a[id].localeCompare(b[id]));
	};
	const master = data("Master Database", "N", "H"),
		archive = data("Source Archive", "A", "L"),
		logs = data("Update Log", "A"),
		releases = data("Cek Rilisan", "J", "G"),
		answers = data("Konfirmasi", "B");
	const ids = new Set(master.map((m) => m.N));
	check(
		master.length &&
			logs.length === master.length &&
			[
				...logs.map((v) => v.A),
				...releases.map((v) => v.J),
				...answers.map((v) => v.B),
				...archive.map((v) => v.B).filter(Boolean),
			].every((k) => ids.has(k)),
		"orphan",
	);
	const heading = input["Cek Rilisan"].rows["1"]?.A ?? "";
	const stamp = heading.match(/(\d{1,2}) Des(?:ember)? (20\d{2})/);
	const date = stamp ? stamp[2] + "-12-" + stamp[1].padStart(2, "0") : "";
	const books = master.map((m) => {
		const id = m.N;
		const b = blank("xlsx:" + id, m.A);
		const tabs = archive.filter((r) => r.B === id);
		const log = logs.find((r) => r.A === id)!,
			release = releases.find((r) => r.J === id) ?? {},
			answer = answers.find((r) => r.B === id) ?? {};
		check(
			tabs.length === +m.S &&
				(!m.URL || m.T === m.URL) &&
				(!release.C || release.C === m.C),
			"discrepancy",
		);
		b.aliases = [...new Set([m.R, ...(aliases[id] ?? [])].filter(Boolean))];
		b.notes = m.M || "";
		b.position = m.B ?? null;
		b.certainty = !m.B
			? "unknown"
			: m.O === m.B && log.G === "Bookmark Asura"
				? "imported"
				: "estimated";
		b.status =
			(
				{
					Completed: "Completed",
					Dropped: "Dropped",
					"On Hold": "On Hold",
				} as Record<string, Book["status"]>
			)[m.F] ??
			(m.B || answer.D === "Sudah baca, lupa chapter"
				? "Reading"
				: answer.D === "Belum baca"
					? "Plan to Read"
					: "Unknown");
		b.publication =
			(
				{
					Berjalan: "Ongoing",
					Tamat: "Completed",
					Hiatus: "Hiatus",
					Dihentikan: "Cancelled",
				} as Record<string, Book["publication"]>
			)[m.J] ?? "Unknown";
		const main = m.URL || m.T;
		const edition = m.G + " · " + m.K;
		const mainTab = tabs.find((a) => a.URL === main && a.G);
		const tabEdition = (a: Row) => [a.I, a.F, a.J].filter(Boolean).join(" · ");
		if (validURL(main)) {
			b.sources.push({
				id: "primary",
				url: main,
				name: m.G,
				edition,
				kind: mainTab?.E ?? "primary",
				number: mainTab?.G ?? null,
			});
			b.preferred = "primary";
		} else invalid++;
		for (const a of tabs)
			if (a.URL && validURL(a.URL) && !b.sources.some((s) => s.url === a.URL)) {
				b.sources.push({
					id: "a" + sha(a.A).slice(0, 20),
					url: a.URL,
					name: a.H,
					kind: a.E,
					edition: tabEdition(a),
					number: a.G ?? null,
				});
			}
		const pointer = tabs.find((a) => a.G && a.G === m.B);
		b.scope =
			b.certainty === "imported" ? edition : pointer ? tabEdition(pointer) : "";
		b.latest = m.C ?? null;
		const ref = release.URL && validURL(release.URL) ? release.URL : null;
		b.latestScope =
			ref && validURL(main) && new URL(ref).hostname !== new URL(main).hostname
				? new URL(ref).hostname + " · " + m.K
				: edition;
		b.observed = release.J ? date : "";
		b.observations = [
			{ label: b.latest, scope: b.latestScope, date: b.observed, link: ref },
		];
		const facts = { master: m, archive: tabs, log, release, answer };
		b.legacy = {
			id,
			digest: sha(JSON.stringify([facts, b.aliases])),
			shelf: m.F,
			...facts,
		};
		return book.parse(b);
	});
	const unassigned = archive.filter((a) => !a.B);
	const counts = {
		series: books.length,
		tabs: archive.length,
		associated: archive.length - unassigned.length,
		unassigned: unassigned.length,
		uniqueTabs: new Set(archive.map((a) => a.URL)).size,
		sourceAssociations: books.reduce((n, b) => n + b.sources.length, 0),
		uniqueLinks: new Set(books.flatMap((b) => b.sources.map((s) => s.url)))
			.size,
		observations: books.filter((b) => b.latest).length,
		audits: releases.length,
		answers: answers.length,
		logs: logs.length,
		asura: master.filter((r) => r.O).length,
		positions: books.filter((b) => b.position).length,
		unknown: books.filter((b) => !b.position).length,
		invalid,
		estimates: books.filter((b) => b.certainty === "estimated").length,
	};
	return { books, unassigned, counts };
}
export function merge(s: State, data: ReturnType<typeof mapping>) {
	let imported = 0,
		skipped = 0;
	for (const b of data.books) {
		const old = s.books.find((x) => x.id === b.id);
		if (old) {
			check(old.legacy?.digest === b.legacy?.digest, "conflict");
			skipped++;
			continue;
		}
		check(
			!s.books.some(
				(x) =>
					x.title === b.title ||
					(x.sources.some((a) => b.sources.some((t) => t.url === a.url)) &&
						!x.legacy),
			),
			"review",
		);
		s.books.push(structuredClone(b));
		record(s, s.books.at(-1)!, "import");
		imported++;
	}
	if (s.unassigned.length)
		check(
			JSON.stringify(s.unassigned) === JSON.stringify(data.unassigned),
			"conflict",
		);
	s.unassigned = data.unassigned;
	validate(s);
	return { imported, skipped };
}
function main() {
	process.umask(0o077);
	secureDir(work);
	const path = join(privateDir, "input/Master_Reading_Database.xlsx");
	check(realpathSync(path) === path);
	const original = readFileSync(path);
	const hash = sha(original);
	secureDir(join(privateDir, "backups"));
	const backup = join(privateDir, "backups", hash + ".xlsx");
	if (!existsSync(backup)) saveFile(backup, original);
	check(sha(readFileSync(backup)) === hash);
	const input: Sheets = JSON.parse(
		execFileSync("python3", [join(import.meta.dirname, "xlsx.py"), backup], {
			maxBuffer: 64e6,
		}).toString(),
	);
	const aliasFile = join(work, "overrides.json");
	const data = mapping(
		input,
		existsSync(aliasFile) ? JSON.parse(readFileSync(aliasFile, "utf8")) : {},
	);
	const trace = join(work, "audit-" + randomUUID() + ".json");
	saveFile(trace, JSON.stringify({ hash, input, counts: data.counts }));
	console.log(data.counts);
	const stage = join(work, "stage-" + randomUUID());
	const tmp = new Store(stage, true);
	tmp.transaction((s) => merge(s, data));
	check(
		tmp.db.prepare("PRAGMA integrity_check").get()?.integrity_check === "ok",
	);
	tmp.db.close();
	check(sha(readFileSync(path)) === hash);
	if (!process.argv.includes("--apply")) return;
	if (!existsSync(personal)) {
		renameSync(stage, personal);
		console.log({ imported: data.books.length, skipped: 0 });
	} else {
		const live = new Store(personal);
		const current = live.read();
		const result = merge(current, data);
		if (result.imported) {
			live.snapshot();
			live.transaction((s) => merge(s, data));
		}
		console.log(result);
		live.db.close();
	}
}
if (import.meta.main)
	try {
		main();
	} catch (e) {
		console.error(
			"Import stopped",
			e instanceof Error &&
				/^(collision|orphan|discrepancy|conflict|review|invalid|missing)$/.test(
					e.message,
				)
				? e.message
				: "validation",
		);
		process.exitCode = 1;
	}
