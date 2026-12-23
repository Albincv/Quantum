// Draws src/assets/grain.webp, the tile of fine grain over the page's sky
// (globals.css, .sky-horizon): dark gradients show bands without it.
// `node scripts/render-grain.mjs`.
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { reseed, rnd } from "./materials.mjs";

const SIZE = 128;
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/assets/grain.webp");
reseed();
const tile = Buffer.alloc(SIZE * SIZE * 4, 255);
for (let i = 0; i < SIZE * SIZE; i++) tile[i * 4 + 3] = Math.floor(rnd() * 16) * 17;
const { size } = await sharp(tile, { raw: { width: SIZE, height: SIZE, channels: 4 } }).webp({ lossless: true, effort: 6 }).toFile(out);
console.log("grain", `${Math.round(size / 1024)} KB`);
