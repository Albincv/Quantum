// Draws the member passes' materials into src/assets/pass/. Run it by hand
// after changing a material: `node scripts/render-passes.mjs [name…]`.
//
// Each pass has a base (the card in a dim room) and one or two "lights": the
// same surface as an alpha mask, opaque where it would catch the light. The
// page slides a light behind the mask as the card leans (globals.css,
// .pass-art), so the material answers the hand, not just the edge.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { brilliant, look, tipped } from "./gem.mjs";
import { cardTools, clamp, fbm, gauss, mix, noise, reseed, rnd, smooth } from "./materials.mjs";

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/assets/pass");
const W = 1088;
const H = 686;
const { N, mark, relief, blurred, saveBase, saveLight } = cardTools(W, H, OUT);

/** The card every pass is laid on: the page's own night (#06080f), a touch
 *  lighter toward the top, so the pass looks cut from it. */
const night = (x, y) => {
  const v = 1.12 - (y / H) * 0.24 + (fbm(x / 340, y / 340) - 0.5) * 0.16;
  return [6 * v, 8 * v, 15 * v];
};

/* --------------------------------------------------------------- Rookie */
// Matte night, and the mark laid on it in polished black: it takes the
// window's reflection where the card around it takes nothing.
async function rookie() {
  const cx = W * 0.77;
  const cy = H * 0.53;
  const size = H * 1.3;
  const fill = await mark(size, cx, cy, 0.6);
  const edge = relief(await mark(size, cx, cy, 1.5));
  const swell = relief(await mark(size, cx, cy, 7));
  const under = await mark(size, cx + 9, cy + 15, 15);
  const pane = (s, a, b, soft) => smooth(a - soft, a, s) * (1 - smooth(b, b + soft, s));
  await saveBase("rookie", (i, x, y) => {
    const g = night(x, y);
    const s = (x * 0.82 + y * 0.57) / W;
    // Two panes of a tall window, soft at the edges, fading down the mark.
    const window = (pane(s, 0.63, 0.76, 0.05) * 0.8 + pane(s, 0.8, 0.84, 0.04) * 0.45) * (1.1 - (y / H) * 0.7);
    const matte = 1 - under[i] * 0.62 * (1 - fill[i]);
    const black = [3.2 + window * 31, 4 + window * 35, 7 + window * 46];
    const rim = Math.max(0, edge[i]) * 200 + Math.max(0, swell[i]) * 60 * fill[i];
    const shade = 1 - Math.min(0.7, Math.max(0, -edge[i]) * 1.5);
    const v = rim * (1.05 - (y / H) * 0.45);
    return [0, 1, 2].map((k) => mix(g[k] * matte, black[k], fill[i]) * shade + v * [0.86, 0.93, 1.08][k]);
  });
  await saveLight("rookie-light", (i) => Math.max(0, edge[i]) * 5);
  await saveLight("rookie-gloss", (i) => fill[i] * 0.62, 30);
}

/* ---------------------------------------------------------------- Gamer */
// Forged carbon: chopped tow pressed flat, each chip shining along its own
// direction. A machined seam at the mark's own angle, white hot inside, and a
// few sparks off it.
async function gamer() {
  const angle = new Float32Array(N).fill(0.4);
  const along = new Float32Array(N);
  const depth = new Float32Array(N);
  for (let c = 0; c < 5200; c++) {
    const a = rnd() * Math.PI;
    const len = 46 + rnd() * 74;
    const wid = 13 + rnd() * 30;
    const cx = rnd() * (W + 120) - 60;
    const cy = rnd() * (H + 120) - 60;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const rad = Math.ceil(len + 8);
    const tone = rnd();
    const id = c * 17.3;
    for (let y = Math.max(0, Math.floor(cy - rad)); y < Math.min(H, cy + rad); y++)
      for (let x = Math.max(0, Math.floor(cx - rad)); x < Math.min(W, cx + rad); x++) {
        const dx = x - cx;
        const dy = y - cy;
        const u = dx * ca + dy * sa;
        const v = -dx * sa + dy * ca;
        const ragged = noise(u / 16 + id, v / 3) - 0.5;
        if (Math.abs(u) > len * 0.55 + ragged * 26 || Math.abs(v) > wid * 0.5 + ragged * 3) continue;
        const i = y * W + x;
        angle[i] = a + (noise(u / 34 + id, v / 18) - 0.5) * 0.7;
        along[i] = noise(u / 46 + id, v * 0.62);
        depth[i] = tone;
      }
  }
  const lit = (i, dir, k) => (Math.pow(Math.abs(Math.cos(angle[i] - dir)), k) * 0.9 + 0.1) * (0.35 + along[i] * 0.65) * (0.6 + depth[i] * 0.4);

  // The seam: down from the top edge, then away at sixty degrees.
  const path = [
    [W * 0.575, -20],
    [W * 0.575, H * 0.26],
    [W * 0.8, H * 0.26 + W * 0.225 * 0.78],
    [W * 0.8, H + 20],
  ];
  const seam = new Float32Array(N);
  const side = new Float32Array(N);
  for (let y = 0, i = 0; y < H; y++)
    for (let x = 0; x < W; x++, i++) {
      let best = 1e9;
      for (let s = 0; s < path.length - 1; s++) {
        const [x0, y0] = path[s];
        const [x1, y1] = path[s + 1];
        const t = clamp(((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / ((x1 - x0) ** 2 + (y1 - y0) ** 2));
        best = Math.min(best, Math.hypot(x - x0 - t * (x1 - x0), y - y0 - t * (y1 - y0)));
      }
      seam[i] = best;
      const edge = y < path[1][1] ? path[1][0] : y > path[2][1] ? path[2][0] : mix(path[1][0], path[2][0], (y - path[1][1]) / (path[2][1] - path[1][1]));
      side[i] = smooth(-1.5, 1.5, x - edge);
    }

  const spark = new Float32Array(N);
  for (let n = 0; n < 150; n++) {
    const leg = Math.floor(rnd() * 3);
    const t = rnd();
    const out = Math.abs(gauss()) * 58 + 7;
    const sx = mix(path[leg][0], path[leg + 1][0], t) + (rnd() < 0.72 ? out : -out * 0.7);
    const sy = mix(path[leg][1], path[leg + 1][1], t) + gauss() * 16;
    const r = 0.65 + rnd() * 0.75;
    const hot = (0.35 + rnd() * 0.65) * Math.exp(-out / 120);
    for (let y = Math.max(0, Math.floor(sy - 4)); y < Math.min(H, sy + 4); y++)
      for (let x = Math.max(0, Math.floor(sx - 4)); x < Math.min(W, sx + 4); x++)
        spark[y * W + x] += hot * Math.exp(-((x - sx) ** 2 + (y - sy) ** 2) / (2 * r * r));
  }

  await saveBase("gamer", (i, x, y) => {
    const d = seam[i];
    const g = night(x, y);
    const chips = lit(i, 0.5, 3);
    // Left of the seam the carbon is sanded back to the night, so words read on it.
    const v = mix(chips * 6.5, chips * 62 - 3, side[i]) * (1.06 - (y / H) * 0.3);
    const groove = smooth(3.4, 5.2, d);
    // The seam's lip, cut at an angle: a hairline of light just outside it.
    const lip = Math.exp(-(((d - 6.4) / 1.1) ** 2)) * (1 - side[i]) * 34;
    const glow = Math.exp(-d / 22) * 0.62 + Math.exp(-d / 105) * 0.17;
    const take = 0.3 + chips * 1.75;
    const hot = Math.exp(-((d / 1.25) ** 2));
    const heat = Math.exp(-((d / 3) ** 2));
    const s = spark[i];
    return [
      (g[0] + v * 0.96 + lip) * groove + 240 * glow * take * groove + heat * 236 + hot * 30 + s * 255,
      (g[1] + v * 0.99 + lip) * groove + 50 * glow * take * groove + heat * 78 + hot * 150 + s * 132,
      (g[2] + v * 1.1 + lip) * groove + 18 * glow * take * groove + heat * 26 + hot * 156 + s * 58,
    ];
  });
  const shine = (dir) => (i) => lit(i, dir, 9) * mix(0.1, 1, side[i]) * smooth(4, 9, seam[i]);
  await saveLight("gamer-light-a", shine(1.15));
  await saveLight("gamer-light-b", shine(2.5));
}

/* ---------------------------------------------------------------- Elite */
// A cut sapphire, set in the card and cropped by its edge. It is ray traced
// (gem.mjs): the light in each facet has been through the stone. Its two
// lights are the same stone with the room turned either way, so other facets
// flash as the card leans.
async function elite() {
  const stone = tipped(brilliant(), 0.2, 0.1, -0.08);
  const cx = W * 0.81;
  const cy = H * 0.5;
  const r = H * 0.61;
  const DYE = [1.05, 0.5, 0.13];
  const BOXES = [[0.9, 0.7, 0.3, 10], [2.4, 0.85, 0.2, 7], [3.6, 0.55, 0.16, 5], [4.7, 0.9, 0.2, 6], [5.7, 0.55, 0.15, 7]];
  const round = 2 * Math.PI;
  /** A dark studio with five lamps, turned by `by`. */
  const studio = (by) => (x, y, z) => {
    if (z <= 0) return 0.01;
    const up = Math.acos(Math.min(1, z));
    const a = Math.atan2(-y, x) + by;
    let v = 0.03 + 0.55 * (0.5 + 0.5 * Math.cos(a - 1.4)) ** 2 * smooth(0.25, 1.3, up) + 0.18 * (0.5 + 0.5 * Math.cos(a * 2 + 0.6)) ** 2 * smooth(0.2, 0.9, up);
    for (const [turn, tilt, wide, power] of BOXES) {
      const d = ((((a - turn) % round) + 1.5 * round) % round) - round / 2;
      v += power * Math.exp(-(((d * Math.sin(up)) / (wide * 1.1)) ** 2) - ((up - tilt) / (wide * 0.8)) ** 2);
    }
    return v;
  };
  const shot = (by) => {
    const room = studio(by);
    const out = new Float32Array(N * 3);
    const cover = new Float32Array(N);
    const c = [0, 0, 0];
    for (let y = 0, i = 0; y < H; y++)
      for (let x = 0; x < W; x++, i++) {
        c[0] = c[1] = c[2] = 0;
        let hits = 0;
        for (let k = 0; k < 4; k++) if (look(stone, (x + (k % 2 ? 0.75 : 0.25) - cx) / r, (cy - y - (k > 1 ? 0.75 : 0.25)) / r, room, 1.77, DYE, c)) hits++;
        cover[i] = hits / 4;
        for (let k = 0; k < 3; k++) out[i * 3 + k] = c[k] / 4;
      }
    return { out, cover };
  };
  // Toward the words the stone sinks into the dark, most of all behind the name.
  const side = (x, y) => (0.05 + 0.95 * smooth(0.42, 0.76, x / W)) * (1 - 0.72 * (1 - smooth(0.5, 0.78, x / W)) * smooth(0.36, 0.6, y / H));
  const base = shot(0);
  await saveBase("elite", (i, x, y) => {
    const g = night(x, y);
    const far = Math.max(0, Math.hypot(x - cx, y - cy) / r - 1);
    const spill = Math.exp(-far * 5) * (1 - base.cover[i]) * side(x, y) * 0.7;
    return [0, 1, 2].map((k) => {
      const v = 1 - Math.exp(-base.out[i * 3 + k] * 0.92 * side(x, y));
      return g[k] * (1 - base.cover[i] * 0.75) + v ** 0.94 * 255 + spill * [4, 11, 30][k];
    });
  });
  const lum = (m, i) => m[i * 3] * 0.25 + m[i * 3 + 1] * 0.5 + m[i * 3 + 2] * 0.25;
  for (const [name, by] of [["elite-light-a", 0.62], ["elite-light-b", -0.62]]) {
    const turned = shot(by);
    await saveLight(name, (i, x, y) => (1 - Math.exp(-Math.max(0, lum(turned.out, i) - lum(base.out, i) * 0.8) * 1.1)) * side(x, y), 55);
  }
}

/* -------------------------------------------------------- Galaxy Legend */
// Obsidian with a spiral galaxy laid into it in gold dust. The near dust is
// its own picture, so it floats over the rest as the card leans.
async function legend() {
  const cx = W * 0.745;
  const cy = H * 0.46;
  const lean = -0.42;
  const cl = Math.cos(lean);
  const sl = Math.sin(lean);
  const place = (r, a) => {
    const u = Math.cos(a) * r;
    const v = Math.sin(a) * r * 0.46;
    return [cx + u * cl - v * sl, cy + u * sl + v * cl];
  };
  const dust = [0, 1, 2].map(() => new Float32Array(N));
  const spark = new Float32Array(N);
  const near = new Float32Array(N);
  const splat = (map, x, y, s, v) => {
    const k = Math.ceil(s * 3);
    for (let py = Math.floor(y - k); py <= y + k; py++)
      for (let px = Math.floor(x - k); px <= x + k; px++) {
        if (px < 0 || py < 0 || px >= W || py >= H) continue;
        map[py * W + px] += v * Math.exp(-((px - x) ** 2 + (py - y) ** 2) / (2 * s * s));
      }
  };
  const gold = (t) => (t < 0.24 ? [255, 242, 212] : t < 0.58 ? [248, 194, 98] : t < 0.82 ? [206, 128, 48] : [150, 82, 34]);
  const star = (r, a, bright) => {
    const [x, y] = place(r, a);
    const t = clamp(r / 420 + gauss() * 0.12);
    const c = gold(t);
    const s = 0.46 + rnd() * 0.36 + (rnd() < 0.03 ? 0.75 : 0);
    // Where the name sits the dust thins out.
    const words = 1 - 0.78 * (1 - smooth(0.4, 0.6, x / W)) * smooth(0.42, 0.62, y / H);
    const v = bright * (0.35 + rnd() * 0.65) * 1.25 * words;
    for (let k = 0; k < 3; k++) splat(dust[k], x, y, s, (c[k] / 255) * v);
    if (rnd() < 0.55) splat(spark, x, y, s * 1.05, v * 1.25);
  };
  // Two arms, wound as a logarithmic spiral, with a looser pair between them.
  // The dust gathers in knots, as it does in the real ones.
  for (let n = 0; n < 104000; n++) {
    const loose = rnd() < 0.34;
    const r = 26 + Math.pow(rnd(), 0.9) * 500;
    const wind = Math.log(r / 20) * 2.15 + (n % 2) * Math.PI + (loose ? 1.35 : 0);
    const a = wind + gauss() * (0.17 + 0.13 * (r / 520)) * (loose ? 2.1 : 1);
    const knot = fbm(Math.cos(a) * r * 0.03 + 50, Math.sin(a) * r * 0.03 + 50);
    if (knot < 0.2 + rnd() * 0.42) continue;
    star(r + gauss() * 9, a, mix(0.5, 0.2, Math.min(1, r / 460)) * (0.55 + knot));
  }
  for (let n = 0; n < 6500; n++) star(Math.abs(gauss()) * 46, rnd() * 6.2831853, 0.24);
  for (let n = 0; n < 4200; n++) star(Math.sqrt(rnd()) * 560, rnd() * 6.2831853, 0.15);
  for (let n = 0; n < 420; n++) {
    const s = 0.8 + Math.pow(rnd(), 6) * 2.1;
    splat(near, rnd() * W, rnd() * H, s, 0.35 + rnd() * 0.65);
  }
  // Where the dust piles up it saturates, rather than burning out to white.
  for (const map of dust) for (let i = 0; i < N; i++) map[i] = 1 - Math.exp(-map[i] * 1.15);
  const lum = dust[1];
  const haze = await blurred(lum, 26);
  const halo = await blurred(lum, 5);
  const wide = await blurred(lum, 90);
  await saveBase("legend", (i, x, y) => {
    const g = night(x, y);
    const h = haze[i] * 54 + wide[i] * 96;
    const b = halo[i] * 50;
    const f = 222;
    return [
      g[0] + h * 0.95 + b * 1.08 + dust[0][i] * f,
      g[1] + h * 0.56 + b * 0.76 + dust[1][i] * f,
      g[2] + h * 0.16 + b * 0.34 + dust[2][i] * f,
    ];
  });
  await saveLight("legend-light", (i) => spark[i] * 0.95 + halo[i] * 0.1);
  await saveLight("legend-dust", (i) => near[i]);
}

/* ------------------------------------------------------------------ run */
const ALL = { rookie, gamer, elite, legend };
fs.mkdirSync(OUT, { recursive: true });
const want = process.argv.slice(2);
for (const [name, draw] of Object.entries(ALL)) {
  if (want.length && !want.includes(name)) continue;
  reseed();
  await draw();
}
