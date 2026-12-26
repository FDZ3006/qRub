// Original miniature scenes for the disposable catalog. No external resources.
const palettes = [
	["#172b51", "#ff9b78", "#372751"],
	["#093753", "#7ec2bf", "#073947"],
	["#551f47", "#f9ba5d", "#722f46"],
	["#202047", "#a094e6", "#473670"],
	["#184f51", "#f2d990", "#275f53"],
	["#4e2640", "#ff9377", "#763959"],
	["#25345c", "#edafcc", "#433250"],
	["#224672", "#76b8f4", "#314e90"],
];
const repeat = (n: number, draw: (j: number) => string) =>
	Array.from({ length: n }, (_, i) => draw(i)).join("");
export function artwork(i: number, title: string, rank: number) {
	const [sky, glow, mid] = palettes[(rank * 5 + Math.floor(rank / 8)) % 8];
	const ink = "#121a2b",
		paper = "#ffedbb";
	let seed = i + 1;
	function rand(n: number) {
		seed = (seed * 48271) % 2147483647;
		return Math.floor((seed / 2147483647) * n);
	}
	const rect = (x: number, y: number, w: number, h: number, c: string) =>
		`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`;
	const circle = (x: number, y: number, r: number, c = paper) =>
		`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;
	const path = (d: string, c = ink) => `<path d="${d}" fill="${c}"/>`;
	const stroke = (d: string, c = paper, w = 2) =>
		`<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}"/>`;
	const birds = () =>
		repeat(6, () =>
			stroke(`M${rand(270) + 30} ${130 + rand(130)} q6 -2 9 4 q1 -6 8 -9`, ink),
		);
	const landscape = () =>
		repeat(4, (j) =>
			path(
				`M0 ${210 + j * 55}l65 -35 44 19 94 -${40 + rand(85)} 30 40 40 4 87 55 V540H0Z`,
				[glow, mid, sky, ink][j],
			),
		);
	const scene = () => {
		switch ([1, 4, 5, 3, 7, 2, 0, 6][rank % 8]) {
			case 0:
				return (
					landscape() +
					path("M0 326H360V343H0ZM37 340H55V420H37ZM289 340H305V420H289Z") +
					repeat(
						4,
						(j) =>
							rect(34 + 73 * j, 300, 70, 26, ink) +
							rect(37 + 73 * j, 305, 64, 9, glow) +
							repeat(5, (k) => rect(45 + k * 12 + 73 * j, 305, 3, 9, ink)),
					) +
					stroke("M0 208Q160 290 360 203M0 228Q200 312 360 220", ink) +
					rect(75, 197, 6, 130, ink)
				);
			case 1:
				return (
					birds() +
					rect(0, 340, 360, 200, sky) +
					repeat(45, () =>
						rect(rand(350), 344 + rand(160), rand(66), 1, glow),
					) +
					path("M0 350L120 317L175 342L205 372L268 404L360 413V540H0Z") +
					path("M103 320L115 208H146L161 335Z", paper) +
					path("M135 209H146L161 335L141 329Z", mid) +
					rect(103, 200, 55, 10, ink) +
					rect(114, 172, 33, 28, ink) +
					rect(120, 177, 20, 18, paper) +
					path("M103 172L130 146L157 172Z") +
					'<g opacity=".46">' +
					path("M140 180L360 137V225L140 191Z", paper) +
					"</g>" +
					rect(110, 246, 43, 30, mid)
				);
			case 2:
				return (
					landscape() +
					repeat(3, (j) => {
						const x = 28 + j * 119;
						return (
							path(`M${x} 414V175h91v239h-14V245q-31 -72 -63 0v169Z`) +
							rect(x - 6, 164, 103, 12, ink) +
							rect(x, 181, 91, 3, glow)
						);
					}) +
					birds()
				);
			case 3:
				return (
					circle(196, 255, 105, mid) +
					circle(205, 247, 92, glow) +
					circle(235, 207, 25, mid) +
					circle(257, 239, 10, mid) +
					stroke("M106 263C-153 478 562 148 285 228", paper, 7) +
					path("M0 476L60 398L113 421L200 386L360 440V540H0Z") +
					circle(130, 365, 13, ink) +
					rect(121, 379, 20, 41, ink) +
					stroke("M140 389L174 369L180 420", ink, 6) +
					path("M173 363L171 330L225 340L178 357Z", paper)
				);
			case 4:
				return (
					rect(0, 114, 360, 426, mid) +
					repeat(40, () => {
						const x = rand(360),
							y = 140 + rand(370);
						return (
							circle(x, y, rand(32) + 8, sky) +
							stroke(`M${x} ${y}l-5 12`, glow, 1)
						);
					}) +
					repeat(
						2,
						(j) =>
							`<g transform="translate(${115 + j * 139} ${270 + j * 56}) rotate(${j ? 160 : -23})">` +
							path(
								"M0 -95C52 -98 30 -4 4 61L22 108L-6 90L-35 103L-8 57C-44 -16 -42 -90 0 -95Z",
								paper,
							) +
							circle(0, -67, 19, "#e95d39") +
							path("M-22 -27Q18 -49 24 -9Q-3 29 -13 5Z", "#e95d39") +
							circle(-21, -65, 4, ink) +
							circle(22, -65, 4, ink) +
							"</g>",
					)
				);
			case 5:
				return (
					landscape() +
					repeat(14, (j) => {
						const y = 200 + rand(164);
						return (
							rect(j * 28, y, 26, 540 - y, ink) +
							rect(j * 28 + 4, y - 11, 4, 12, ink) +
							repeat(16, (k) =>
								rect(
									j * 28 + 3 + (k % 3) * 7,
									y + 7 + Math.floor(k / 3) * 12,
									4,
									6,
									rand(3) ? mid : paper,
								),
							)
						);
					}) +
					stroke("M0 185Q120 244 360 163M0 149Q210 253 360 176", ink, 3) +
					rect(28, 126, 9, 380, ink) +
					rect(10, 149, 62, 7, ink)
				);
			case 6:
				return (
					landscape() +
					path("M0 0H360V540H0ZM48 450H312V277A132 132 0 0 0 48 277Z") +
					rect(177, 143, 6, 310, ink) +
					rect(48, 271, 264, 6, ink) +
					repeat(11, (j) =>
						rect(43 + j * 26, 469 - rand(66), 20, 78, j % 2 ? mid : sky),
					) +
					circle(118, 369, 17, ink) +
					path("M104 363l-2 -17 12 12 15 -14 4 25 16 74H94Z") +
					stroke("M114 423Q50 390 76 358", ink, 8)
				);
			default:
				return (
					landscape() +
					birds() +
					repeat(22, (j) => {
						const y = 289 + rand(140);
						return path(
							`M${j * 17} ${y - 80}l-18 52h8l-22 59h14l-30 60h90l-33 -60h15l-21 -59h8Z`,
						);
					}) +
					path(
						"M178 340Q245 370 184 408T149 540H256Q160 461 207 422T178 340Z",
						glow,
					)
				);
		}
	};
	const label = title
		.replace("星空の旅 •", "Star Voyage")
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.split(" ");
	return `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="540"><defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="${sky}"/><stop offset=".68" stop-color="${glow}"/></linearGradient></defs>
 ${rect(0, 0, 360, 540, "url(#sky)")}${repeat(68, () => circle(rand(360), rand(250), rand(3) * 0.65))}${circle(72 + rand(220), 177 + rand(90), 32 + rand(46))}${scene()}
 <text fill="${paper}" font-family="serif" text-anchor="middle" x="180" y="61" font-size="38">${label[0]}</text>
 <text fill="${paper}" font-family="serif" text-anchor="middle" x="180" y="96" font-size="21">${label
		.slice(1, 4)
		.join(" ")
		.slice(0, 25)
		.replace(/&[^;]*$/, "")}</text>
 ${rect(105, 485, 150, 35, ink)}<text x="180" y="508" font-size="15" letter-spacing="4" fill="${paper}" text-anchor="middle">VOL ${i + 1}</text></svg>`;
}
