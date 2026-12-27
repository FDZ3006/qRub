import sharp from "sharp";
import { writeFileSync } from "node:fs";
const images = [];
for (const size of [16, 32, 48, 128, 180, 192, 512]) {
	const png = await sharp("public/mark.svg", { density: 384 })
		.resize(size, size)
		.png()
		.toBuffer();
	if (size <= 48) images.push({ size, png });
	else writeFileSync("public/icon" + size + ".png", png);
}
const header = Buffer.alloc(6 + 16 * images.length);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(images.length, 4);
let offset = header.length;
for (const [i, { size, png }] of images.entries()) {
	const entry = header.subarray(6 + i * 16);
	entry[0] = entry[1] = size;
	entry.writeUInt16LE(1, 4);
	entry.writeUInt16LE(32, 6);
	entry.writeUInt32LE(png.length, 8);
	entry.writeUInt32LE(offset, 12);
	offset += png.length;
}
writeFileSync(
	"public/favicon.ico",
	Buffer.concat([header, ...images.map((x) => x.png)]),
);
