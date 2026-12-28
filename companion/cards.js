// This function also runs by value in the isolated world. No extension state,
// network calls, full-page serialization or traversal into child frames.
export function readCards(expected, fragment) {
	const live = !fragment;
	if (
		live &&
		(location.href !== expected || !/^https?:/.test(location.protocol))
	)
		return { error: "conflict" };
	const root = fragment || document;
	const anchors = root.querySelectorAll("a[href]");
	if (anchors.length > 3000) return { error: "limit" };
	const ignore =
		"nav,footer,header,form,aside,[hidden],[aria-hidden=true],script,style,template";
	const text = (e) => e?.textContent?.replace(/\s+/g, " ").trim() || "";
	function address(value, image = false) {
		try {
			if (!value || value.length > 2048) return "";
			const url = new URL(value, live ? location.href : undefined);
			if (!/^https?:$/.test(url.protocol) || url.username || url.password)
				return "";
			if (image || url.hash !== "#resume") url.hash = "";
			for (const key of [...url.searchParams.keys()])
				if (
					!(
						image
							? /^(id|w|h|width|height|quality|q|v|format|fit)$/i
							: /^(id|series|book|chapter|episode|comic|manga|lang)$/i
					).test(key) ||
					!/^[\w.-]{1,64}$/.test(url.searchParams.get(key))
				)
					url.searchParams.delete(key);
			return url.href;
		} catch {
			return "";
		}
	}
	const chapterPath =
		/\/(?:chapter|episode|chapters|episodes|read|chap|bab|ch)(?:[/-]|$)/i;
	const seriesPath =
		/\/(?:comics?|series|books?|manga|komik|manhua|manhwa|novels?|titles?|webtoons?)\/[^/]+\/?$/i;
	const dexHost = /^(?:www\.)?mangadex\.org$/i;
	const fireHost = /^(?:www\.)?mangafire\.to$/i;
	const ikiruHost = /(^|\.)ikiru\.(ws|id|app)$/i;
	const groups = new Map(),
		chapters = [];
	for (const a of anchors) {
		if (a.closest(ignore) || (live && !a.getClientRects().length)) continue;
		const href = address(a.getAttribute("href"));
		if (!href) continue;
		const url = new URL(href),
			label =
				ikiruHost.test(url.hostname) && a.querySelector("strong")
					? text(a.querySelector("strong")) + " " + text(a)
					: text(a);
		const fire = fireHost.test(url.hostname);
		const dex =
			dexHost.test(url.hostname) &&
			/^\/title\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}(?:\/[^/]+)?\/?$/i.test(
				url.pathname,
			);
		if (dexHost.test(url.hostname) && !dex) continue;
		if (live && dexHost.test(location.hostname) && !dex) continue;
		if (live && fireHost.test(location.hostname) && !fire) continue;
		if (fire && !/^\/(?:manga|title|read)\//.test(url.pathname)) continue;
		const series = seriesPath.test(url.pathname) || dex;
		if (
			(!dex && chapterPath.test(url.pathname)) ||
			url.hash === "#resume" ||
			(!series &&
				/^(?:ch(?:ap(?:ter)?)?|bab|ep(?:isode)?)\.?\s*\d/i.test(label))
		) {
			chapters.push({ a, href, label });
			continue;
		}
		if (
			/\.(webp|jpe?g|png|gif|avif)$/i.test(url.pathname) ||
			(url.pathname === "/" && !url.search)
		)
			continue;
		const known = series;
		if (
			!known &&
			!a.closest("article,li,tr,[role=listitem],.card") &&
			!a.querySelector("h2,h3,h4,img")
		)
			continue;
		const key = dex
			? url.origin + "/title/" + url.pathname.split("/")[2]
			: href.replace(/\/$/, "");
		if (!groups.has(key)) groups.set(key, { links: [], known });
		groups.get(key).links.push(a);
	}
	// Each ancestor can belong to at most one series to supply unscoped evidence.
	const owners = new Map();
	for (const [key, g] of groups)
		for (const a of g.links) {
			let el = a;
			for (let i = 0; i < 8 && el; i++, el = el.parentElement)
				owners.set(el, owners.has(el) && owners.get(el) !== key ? null : key);
		}
	const rows = [],
		byKey = new Map();
	for (const [key, { links, known }] of groups) {
		const named =
			links.find((a) => a.querySelector("h1,h2,h3,h4,h5")) ||
			links.find((a) => text(a) && !a.querySelector("img")) ||
			links[0];
		let card = named;
		while (
			card.parentElement &&
			owners.get(card.parentElement) === key &&
			!card.matches("article,li,tr,[role=listitem],.card,body,main,section")
		) {
			const parent = card.parentElement;
			if (parent.matches("body,html,main")) break;
			card = parent;
		}
		const host = new URL(key).hostname;
		const dex = dexHost.test(host);
		const decoration =
			/\b(?:flag icon|language icon|avatar|placeholder)\b|^(?:flag|icon|logo)$/i;
		const images = dex
			? [...card.querySelectorAll("img")].filter((el) => {
					const path =
						el.getAttribute("data-src") || el.getAttribute("src") || "";
					return (
						!decoration.test(el.alt) &&
						!/(?:\/flags?\/|\/icons?\/|\.svg(?:\?|$))/i.test(path) &&
						(!path.includes("/covers/") ||
							path.includes("/covers/" + key.split("/").pop() + "/"))
					);
				})
			: [];
		const img = dex
			? images.find((el) =>
					[el.src, el.dataset.src, el.currentSrc].some((v) =>
						v?.includes("/covers/"),
					),
				) || images[0]
			: links.find((a) => a.querySelector("img"))?.querySelector("img") ||
				card.querySelector("img");
		// A MangaDex title link can wrap both a language icon and the name.
		// Rank explicit series labels across links sharing the UUID, not the first image.
		if (dex) {
			const labels = links.flatMap((a) => [
				text(
					a.querySelector(
						".manga-card-title,.manga-title,.title,[data-title],h1,h2,h3,h4,h5",
					),
				),
				a.getAttribute("title"),
				a.getAttribute("aria-label"),
			]);
			const label = [
				...labels,
				text(card.querySelector(".manga-card-title,.manga-title,[data-title]")),
				...links
					.map((a) => text(a))
					.filter(
						(v) => v && !/\b(?:rating|followers|chapters?)\b.*\d/i.test(v),
					),
				img?.alt?.replace(/^cover(?: of)?\s+/i, ""),
			]
				.map((v) => v?.trim())
				.find(
					(v) =>
						v &&
						!/\b(?:flag icon|language icon|cover image)\b|^(?:cover|flag|icon)$/i.test(
							v,
						),
				);
			if (!label || label.length > 512) continue;
			const row = {
				title: label,
				url: address(named.getAttribute("href")),
				via: live ? "page" : "html",
				observed: new Date().toISOString(),
			};
			const cover = [
				img?.dataset.src,
				img?.dataset.original,
				img?.dataset.srcset?.split(/[ ,]/)[0],
				live && img?.currentSrc,
				img?.getAttribute("src"),
			]
				.map((src) => address(src, true))
				.find(Boolean);
			if (cover) row.cover = cover;
			rows.push(row);
			if (rows.length > 500) return { error: "limit" };
			continue;
		}
		const provider = known && (fireHost.test(host) || ikiruHost.test(host));
		const cardTitle =
			provider &&
			(text(
				named.querySelector(
					".card__title,.manga-row__title,.title,[data-title],h1,h2,h3,h4,h5",
				),
			) ||
				named.getAttribute("title")?.trim() ||
				named.getAttribute("aria-label")?.trim() ||
				text(links.find((el) => !el.querySelector("img") && text(el))) ||
				img
					?.getAttribute("alt")
					?.replace(/^cover\s+/i, "")
					.trim() ||
				text(
					card.querySelector(
						".card__title,.manga-row__title,.title,h1,h2,h3,h4,h5",
					),
				));
		const title =
			cardTitle ||
			text(named.querySelector("h1,h2,h3,h4,h5")) ||
			named.getAttribute("title")?.trim() ||
			named.getAttribute("aria-label")?.trim() ||
			(named.querySelector("img") && img?.getAttribute("alt")?.trim()) ||
			text(named) ||
			img?.getAttribute("alt")?.trim();
		if (
			!title ||
			title.length > 512 ||
			/^(?:reading|up to date|latest|continue|next|previous|home|bookmarks?)$/i.test(
				title,
			) ||
			/^\d+(?:\.\d+)?\s*\/\s*\d+|^\d+%/.test(title) ||
			/\d+%Ch\./i.test(title)
		)
			continue;
		if (
			!known &&
			!img &&
			!card.querySelector("h2,h3,h4,h5") &&
			!chapters.some((c) => card.contains(c.a))
		)
			continue;
		const row = {
			title,
			url: address(named.getAttribute("href")),
			via: live ? "page" : "html",
			observed: new Date().toISOString(),
		};
		if (
			!(provider && cardTitle) &&
			(!known ||
				(links.length === 1 &&
					!named.closest("article,li,tr,[role=listitem],.card") &&
					!named.querySelector("h1,h2,h3,h4,h5")) ||
				(!named.querySelector("h1,h2,h3,h4,h5") && named.querySelector("img")))
		)
			row.review = true;
		// Keep adjacent rating, chapter and date nodes separated.
		const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
		let content = "";
		for (
			let n = walker.nextNode();
			n && content.length < 3000;
			n = walker.nextNode()
		) {
			if (
				!n.parentElement?.closest(
					ignore + ",[class*=rating i],[class*=score i],time",
				)
			)
				content += " " + n.nodeValue.trim();
		}
		content = content.replace(/\s+/g, " ").replace(title, "");
		const hints = [
			...content.matchAll(
				/\b(?:chapter|chap|ch|episode|ep|bab)\.?\s*[:#-]?\s*(\d{1,6}(?:\.\d{1,4})?)\b/gi,
			),
		];
		if (
			!/Up to Date/i.test(content) &&
			hints.length === 1 &&
			!/last read|terakhir dibaca|resume|continue|lanjut|progress|read chapter/i.test(
				content,
			)
		)
			row.latest = hints[0][1];
		if (/Reading|Sedang Dibaca/i.test(content)) row.status = "Reading";
		const last = content.match(
			/(?:Last Read|Terakhir Dibaca)\s*:?\s*(?:Ch(?:apter)?\.?|Bab)?\s*(\d+(?:\.\d+)?)/i,
		);
		if (last) row.lastRead = last[1];
		const ratio = content.match(/(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/);
		if (
			ratio &&
			+ratio[1] <= +ratio[2] &&
			!/[★⭐]|rating|score|nilai/i.test(
				content.slice(Math.max(0, ratio.index - 12), ratio.index),
			) &&
			(![5, 10, 100].includes(+ratio[2]) ||
				row.latest === ratio[2] ||
				/Up to Date/i.test(content))
		)
			row.ratio = ratio[0].slice(0, 60);
		// MangaFire renders the personal position before the published count.
		if (fireHost.test(host) && known) {
			const progress = content.match(
				/\bCh\.\s*(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/i,
			);
			if (progress && +progress[1] <= +progress[2] && +progress[2] > 0) {
				row.latest = progress[2];
				row.ratio = progress[1] + "/" + progress[2];
			}
		}
		const src =
			img?.getAttribute("data-src") ||
			img?.getAttribute("data-original") ||
			img?.getAttribute("data-lazy-src") ||
			img?.getAttribute("data-srcset")?.trim().split(/[ ,]/)[0] ||
			(live && /^https?:/.test(img?.currentSrc) && img.currentSrc) ||
			img?.getAttribute("srcset")?.trim().split(/[ ,]/)[0] ||
			img?.getAttribute("src") ||
			(provider &&
				card
					.querySelector('[style*="background-image"]')
					?.style.backgroundImage.match(/^url\(["']?([^"')]+)["']?\)$/)?.[1]);
		if (src) {
			const cover = address(src, true);
			if (cover) row.cover = cover;
			else if (!live && !/^[a-z]+:|^\/\//i.test(src)) {
				try {
					const name = decodeURIComponent(
						src.split(/[?#]/)[0].split("/").pop(),
					);
					if (
						name.length <= 200 &&
						/^[^/\\]+\.(?:webp|png|jpg|jpeg|avif)$/i.test(name)
					)
						row.file = name;
				} catch {
					/* Invalid local filename, keep the metadata. */
				}
			}
		}
		rows.push(row);
		byKey.set(key, row);
		if (rows.length > 500) return { error: "limit" };
	}
	for (const { a, href, label } of chapters) {
		let el = a.parentElement,
			key;
		while (el && !owners.has(el)) el = el.parentElement;
		key = owners.get(el);
		const row = byKey.get(key);
		if (!row || new URL(key).origin !== new URL(href).origin) continue;
		const path = new URL(href).pathname;
		const series = new URL(key);
		const ikiru =
			ikiruHost.test(series.hostname) &&
			path.startsWith(
				"/series/" + series.pathname.split("/").at(-1) + "/chapter/",
			);

		if (
			seriesPath.test(new URL(key).pathname) &&
			chapterPath.test(path) &&
			!ikiru &&
			!path.startsWith(new URL(key).pathname + "/") &&
			!(
				path.startsWith("/read/") &&
				path.split("/")[2] === new URL(key).pathname.split("/").pop()
			)
		) {
			row.review = true;
			continue;
		}
		const route = path.match(
			/\/(?:ch(?:ap(?:ter)?)?|bab|ep(?:isode)?)[-_\/](\d{1,6}(?:\.\d{1,4})?)\/?$/i,
		)?.[1];
		const num = label.match(
			/^(?:ch(?:ap(?:ter)?)?|bab|ep(?:isode)?)\.?\s*(\d+(?:\.\d+)?)/i,
		)?.[1];
		if (num && route && Number(route) !== Number(num)) {
			row.review = true;
			continue;
		}
		if (
			ikiru &&
			route &&
			(!row.latest || Number(route) > Number(row.latest)) &&
			!href.endsWith("#resume") &&
			!/continue|resume|last read|lanjut|mulai baca/i.test(label)
		) {
			row.latest = route;
			row.latestUrl = href;
		}
		if (!num) continue;
		if (/Up to Date/i.test(label)) {
			row.status = "Up to Date";
			if (
				/^(?:www\.)?asurascans\.com$/i.test(series.hostname) &&
				route === num &&
				!href.endsWith("#resume")
			) {
				row.latest = num;
				row.latestUrl = href;
			}
			continue;
		}
		const resume = /Continue|Resume/i.test(label) || href.endsWith("#resume");
		if (!resume && !/Latest|Terbaru/i.test(label) && row.latest !== num)
			continue;
		const field = resume ? "resume" : "latestUrl";
		if (row[field] && row[field] !== href) {
			row.review = true;
			continue;
		}
		row[field] = href;
		row[resume ? "next" : "latest"] = num;
	}
	return { rows };
}
