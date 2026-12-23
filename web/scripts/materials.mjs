// The drawing tools the card materials share (render-passes.mjs and
// render-games.mjs): seeded noise, light on a height map, and the two kinds
// of picture a card is made of, its base and its light masks.
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

// The QG mark on its 512 grid, traced from src/assets/qg-logo.png (also in
// src/components/account/pass-art.tsx).
const MARK =
  "M250 20 327 99H279L250 56 221 99H174ZM114 104 250 162 387 104 250 212ZM128 150 238 235V397L197 346V254L128 207 71 248V345L166 402 115 324H152L294 500 191 440 217 477 28 368V222ZM373 150 460 212 420 240 373 207 305 256V428L431 346V327H402L357 293H473V368L300 476 263 430V235Z";

let seed = 7;
/** Every picture starts from the same seed, so a redraw gives the same card. */
export const reseed = () => {
  seed = 7;
};
export const rnd = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};
export const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(6.2831853 * rnd());
export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const hash = (x, y) => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export const noise = (x, y) => {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  return mix(mix(hash(xi, yi), hash(xi + 1, yi), u), mix(hash(xi, yi + 1), hash(xi + 1, yi + 1), u), v);
};
export const fbm = (x, y) => noise(x, y) * 0.55 + noise(x * 2.1, y * 2.1) * 0.29 + noise(x * 4.3, y * 4.3) * 0.16;

/** The tools for a card `W` by `H`, whose pictures go in the folder `out`. */
export function cardTools(W, H, out) {
  const N = W * H;

  /** The mark as a coverage map (0–1), `size` high, centred at (cx, cy). */
  async function mark(size, cx, cy, blur = 0) {
    const s = size / 512;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%"/><path fill="#fff" transform="translate(${cx - 250 * s} ${cy - 260 * s}) scale(${s})" d="${MARK}"/></svg>`;
    let img = sharp(Buffer.from(svg)).greyscale();
    if (blur) img = img.blur(blur);
    const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
    const out = new Float32Array(N);
    for (let i = 0; i < N; i++) out[i] = data[i * info.channels] / 255;
    return out;
  }

  /** An SVG's insides as [r, g, b, a] maps, 0–255 and 0–1, colour already times alpha. */
  async function drawn(insides, blur = 0) {
    let img = sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${insides}</svg>`)).ensureAlpha();
    if (blur) img = img.blur(blur);
    const { data } = await img.raw().toBuffer({ resolveWithObject: true });
    const out = [0, 1, 2, 3].map(() => new Float32Array(N));
    for (let i = 0; i < N; i++) {
      const a = data[i * 4 + 3] / 255;
      out[3][i] = a;
      for (let k = 0; k < 3; k++) out[k][i] = data[i * 4 + k] * a;
    }
    return out;
  }

  /** Light on the edges of a height map, from the top left: + lit, − in shade. */
  function relief(h) {
    const out = new Float32Array(N);
    for (let y = 1; y < H - 1; y++)
      for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        out[i] = (h[i + 1] - h[i - 1]) * 0.55 + (h[i + W] - h[i - W]) * 0.83;
      }
    return out;
  }

  async function blurred(src, sigma) {
    const buf = Buffer.alloc(N);
    let max = 1e-6;
    for (let i = 0; i < N; i++) max = Math.max(max, src[i]);
    for (let i = 0; i < N; i++) buf[i] = (src[i] / max) * 255;
    const { data, info } = await sharp(buf, { raw: { width: W, height: H, channels: 1 } })
      .blur(sigma)
      .raw()
      .toBuffer({ resolveWithObject: true });
    const out = new Float32Array(N);
    for (let i = 0; i < N; i++) out[i] = (data[i * info.channels] / 255) * max;
    return out;
  }

  /** `at(i, x, y)` gives [r, g, b] in 0–255; a little grain hides the banding. */
  async function saveBase(name, at) {
    const buf = Buffer.alloc(N * 3);
    for (let y = 0, i = 0; y < H; y++)
      for (let x = 0; x < W; x++, i++) {
        const c = at(i, x, y);
        const g = (rnd() - 0.5) * 1.6;
        for (let k = 0; k < 3; k++) buf[i * 3 + k] = clamp(Math.round(c[k] + g), 0, 255);
      }
    await write(name, sharp(buf, { raw: { width: W, height: H, channels: 3 } }).webp({ quality: 86, smartSubsample: true, effort: 6 }));
  }

  /** `at(i, x, y)` gives an opacity, 0–1, for a white picture used as a mask.
   *  A lower `alphaQuality` makes a grainy one much smaller. */
  async function saveLight(name, at, alphaQuality = 45) {
    const buf = Buffer.alloc(N * 4, 255);
    for (let y = 0, i = 0; y < H; y++)
      for (let x = 0; x < W; x++, i++) buf[i * 4 + 3] = Math.round(clamp(at(i, x, y)) * 255);
    await write(name, sharp(buf, { raw: { width: W, height: H, channels: 4 } }).webp({ quality: 40, alphaQuality, effort: 6 }));
  }

  async function write(name, img) {
    const file = path.join(out, `${name}.webp`);
    await img.toFile(file);
    console.log(name, `${Math.round(fs.statSync(file).size / 1024)} KB`);
  }

  return { N, mark, drawn, relief, blurred, saveBase, saveLight };
}
