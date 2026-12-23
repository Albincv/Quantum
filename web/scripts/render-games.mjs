// Draws the game cards' pictures into src/assets/games/. Run it by hand after
// changing one: `node scripts/render-games.mjs [slug…]`.
//
// Each card is a place or a material from what the game is about (a pitch at
// night, a cracked slab, ring ropes), never a game's own logo, character or
// art. As with the passes, a card has a base and a "light": the same picture
// as an alpha mask, opaque where it would catch the light that slides behind
// it as the card leans (globals.css, .game-art). The foot of every picture
// is quiet, for the title.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cardTools, clamp, fbm, gauss, hash, mix, noise, reseed, rnd, smooth } from "./materials.mjs";

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/assets/games");
const W = 720;
const H = 960;
const { N, drawn, relief, blurred, saveBase, saveLight } = cardTools(W, H, OUT);
const TAU = Math.PI * 2;

const map = () => new Float32Array(N);
const rgb = () => [map(), map(), map()];
const each = (fn) => {
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) fn(i, x, y);
};
/** The quiet foot: 1 down to the title, then falling away. */
const foot = (y, from = 0.5, to = 0.92, low = 0.12) => mix(1, low, smooth(from * H, to * H, y));

/** A soft point of light. `put(i, v)` adds it to whatever map is being drawn. */
function dot(x, y, s, put) {
  const k = Math.ceil(s * 3);
  for (let py = Math.max(0, Math.floor(y - k)); py <= Math.min(H - 1, y + k); py++)
    for (let px = Math.max(0, Math.floor(x - k)); px <= Math.min(W - 1, x + k); px++) put(py * W + px, Math.exp(-((px - x) ** 2 + (py - y) ** 2) / (2 * s * s)));
}
/** Adds a colour at a point: `c` in 0–255. */
const glowAt = (to, x, y, s, c, v = 1) =>
  dot(x, y, s, (i, a) => {
    for (let k = 0; k < 3; k++) to[k][i] += (c[k] / 255) * a * v;
  });
/** A tapered line with soft edges: `put(i, cover, t, side)`, side −1 to 1 across it. */
function stroke(x0, y0, x1, y1, w0, w1, put) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len2 = dx * dx + dy * dy || 1;
  const len = Math.sqrt(len2);
  const pad = Math.max(w0, w1) + 1.5;
  for (let py = Math.max(0, Math.floor(Math.min(y0, y1) - pad)); py <= Math.min(H - 1, Math.max(y0, y1) + pad); py++)
    for (let px = Math.max(0, Math.floor(Math.min(x0, x1) - pad)); px <= Math.min(W - 1, Math.max(x0, x1) + pad); px++) {
      const t = clamp(((px - x0) * dx + (py - y0) * dy) / len2);
      const off = ((px - x0) * -dy + (py - y0) * dx) / len;
      const d = Math.hypot(px - x0 - t * dx, py - y0 - t * dy);
      const w = mix(w0, w1, t);
      const cover = clamp(w + 0.5 - d);
      if (cover > 0) put(py * W + px, cover, t, clamp(off / w, -1, 1));
    }
}
/** Light that piles up saturates, rather than burning out. */
const soak = (v, k = 1.15) => 1 - Math.exp(-v * k);
async function bloom(light, sigma) {
  return Promise.all(light.map((m) => blurred(m, sigma)));
}

/* ------------------------------------------------------------- Football */
// The ball over the centre circle, under floodlights.
async function fc26() {
  const top = H * 0.2;
  const f = 640;
  const ground = (x, y) => {
    const z = f / Math.max(1, y - top);
    return [((x - W * 0.5) * z) / f, z];
  };
  const chalk = (gx, gz) => {
    const r = Math.hypot(gx, gz - 2.05);
    const ring = Math.abs(r - 0.98) < 0.034;
    return ring || Math.abs(gz - 2.05) < 0.034 + gz * 0.004 || r < 0.07;
  };
  const pool = (x, y) => Math.exp(-(((x - W * 0.6) / (W * 0.55)) ** 2) - ((y - H * 0.42) / (H * 0.24)) ** 2);
  const out = rgb();
  const shine = map();
  each((i, x, y) => {
    if (y <= top) return;
    const v = 6 * pool(x, y);
    out[0][i] = v * 0.5;
    out[1][i] = v;
    out[2][i] = v * 0.7;
  });
  const blades = Array.from({ length: 120000 }, () => [rnd() * W, top + 1 + Math.pow(rnd(), 0.82) * (H - top + 40)]).sort((a, b) => a[1] - b[1]);
  for (const [x, y] of blades) {
    const near = (y - top) / (H - top);
    const [gx, gz] = ground(x, y);
    const mown = Math.floor(gx / 0.42 + 40.5) % 2 ? 1 : 0.5;
    const len = 1.5 + 30 * Math.pow(near, 1.25);
    const lean = (gauss() * 0.34 + (mown === 1 ? 0.22 : -0.22)) * len;
    const white = chalk(gx + gauss() * 0.006, gz + gauss() * 0.008) && rnd() < 0.93;
    const lit = (0.1 + pool(x, y) * 1.05) * (0.45 + rnd() * 0.75);
    const c = white ? [226, 240, 232].map((v) => v * lit * 0.95) : [34, 124, 72].map((v) => v * lit * mown);
    stroke(x, y, x + lean, y - len, 0.5 + near * 1.15, 0.2, (i, a, t) => {
      const v = 0.5 + t * 0.7;
      for (let k = 0; k < 3; k++) out[k][i] = mix(out[k][i], c[k] * v, a);
      shine[i] = mix(shine[i], (white ? 1 : 0.5 * mown + 0.1) * t * (0.3 + rnd() * 0.7), a);
    });
  }
  // The stand: a few lights in the crowd, and one rig over the far corner.
  const lamps = rgb();
  for (let n = 0; n < 260; n++) glowAt(lamps, rnd() * W, top - 4 - rnd() * rnd() * 62, 0.7, [190, 225, 214], 0.1 + rnd() * 0.3);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 6; c++) glowAt(lamps, W * 0.7 + c * 17 + r * 2, H * 0.06 + r * 15 + c * 2, 3.6, [238, 255, 247], 1.2);
  const near = await bloom(lamps, 12);
  const far = await bloom(lamps, 70);

  // The ball: thirty-two panels, found by which face of a truncated
  // icosahedron each point of the sphere would sit on.
  const phi = (1 + Math.sqrt(5)) / 2;
  const fives = [];
  const sixes = [];
  const unit = (v) => v.map((c) => c / Math.hypot(...v));
  for (const a of [-1, 1]) for (const b of [-phi, phi]) fives.push(unit([0, a, b]), unit([a, b, 0]), unit([b, 0, a]));
  for (const a of [-1, 1]) for (const b of [-1, 1]) {
    for (const c of [-1, 1]) sixes.push(unit([a, b, c]));
    sixes.push(unit([a / phi, 0, b * phi]), unit([0, b * phi, a / phi]), unit([b * phi, a / phi, 0]));
  }
  const faces = [...fives.map((v) => [v, 1 / 2.32744, true]), ...sixes.map((v) => [v, 1 / 2.26728, false])];
  const spin = (v) => {
    const [x, y, z] = v;
    const a = 0.52;
    const b = -0.38;
    const x1 = x * Math.cos(a) + z * Math.sin(a);
    const z1 = z * Math.cos(a) - x * Math.sin(a);
    return [x1, y * Math.cos(b) - z1 * Math.sin(b), y * Math.sin(b) + z1 * Math.cos(b)];
  };
  const bx = W * 0.5;
  const by = H * 0.345;
  const br = W * 0.235;
  const ball = rgb();
  const solid = map();
  const gleam = map();
  const dent = map();
  const five = map();
  each((i, x, y) => {
    const nx = (x + 0.5 - bx) / br;
    const ny = (by - y - 0.5) / br;
    const d2 = nx * nx + ny * ny;
    if (d2 > 1.03) return;
    solid[i] = clamp((1 - Math.sqrt(d2)) * br + 0.5);
    const v = spin([nx, ny, Math.sqrt(Math.max(0, 1 - d2))]);
    let one = -9;
    let two = -9;
    for (const [c, k, pent] of faces) {
      const s = (v[0] * c[0] + v[1] * c[1] + v[2] * c[2]) * k;
      if (s > one) {
        two = one;
        one = s;
        five[i] = pent ? 1 : 0;
      } else if (s > two) two = s;
    }
    const seam = (one - two) * 26;
    // Panels swell between their seams; the skin is finely dimpled.
    dent[i] = smooth(0, 0.2, seam) * 1.3 + smooth(0, 1.5, seam) * 1.5 + (noise(v[0] * 95 + 40, v[1] * 95 + v[2] * 70) - 0.5) * 0.24;
  });
  const lights = [
    [[0.62, 0.66, -0.12], [232, 255, 245], 1.35],
    [[-0.72, 0.42, 0.34], [150, 205, 190], 0.5],
    [[0.1, 0.5, 0.86], [205, 226, 220], 0.36],
    [[0.05, -0.95, 0.2], [38, 150, 84], 0.42],
  ].map(([v, c, k]) => [unit(v), c, k]);
  each((i, x, y) => {
    if (!solid[i]) return;
    const nx0 = (x + 0.5 - bx) / br;
    const ny0 = (by - y - 0.5) / br;
    const nz0 = Math.sqrt(Math.max(0.0004, 1 - nx0 * nx0 - ny0 * ny0));
    const gx = solid[i + 1] && solid[i - 1] ? dent[i + 1] - dent[i - 1] : 0;
    const gy = solid[i + W] && solid[i - W] ? dent[i + W] - dent[i - W] : 0;
    const [nx, ny, nz] = unit([nx0 - gx * 0.85, ny0 + gy * 0.85, nz0]);
    const skin = five[i] ? [12, 24, 22] : [236, 242, 239];
    const sunk = 0.2 + 0.8 * smooth(0.1, 1.2, dent[i]);
    const rim = (1 - nz0) ** 3;
    for (const [l, c, k] of lights) {
      const lit = Math.max(0, nx * l[0] + ny * l[1] + nz * l[2]);
      const h = unit([l[0], l[1], l[2] + 1]);
      const spec = Math.max(0, nx * h[0] + ny * h[1] + nz * h[2]) ** 46 * (five[i] ? 0.85 : 0.5);
      for (let q = 0; q < 3; q++) ball[q][i] += ((skin[q] / 255) * lit + spec * 0.7 + rim * lit * 0.8) * c[q] * k * sunk;
      gleam[i] += (lit * 0.4 + spec) * k * sunk;
    }
  });
  const halo = await blurred(solid, 46);

  await saveBase("fc26", (i, x, y) => {
    const q = foot(y, 0.52, 0.86, 0.14);
    // Its shadow, straight below it on the grass.
    const shade = 1 - 0.72 * Math.exp(-(((x - bx) / (br * 0.92)) ** 2) - ((y - H * 0.545) / 26) ** 2);
    const s = solid[i];
    return [0, 1, 2].map((k) => {
      const behind = [3, 6, 7][k] + out[k][i] * q * shade + soak(lamps[k][i]) * 250 + near[k][i] * 130 + far[k][i] * [560, 820, 760][k] + halo[i] * [10, 26, 20][k];
      return mix(behind, [2, 5, 4][k] + soak(ball[k][i] / 255, 1.25) * 262, s);
    });
  });
  await saveLight("fc26-light", (i, x, y) => mix(shine[i] * smooth(top, top + 60, y) * foot(y, 0.6, 0.95, 0) * 0.95, soak(gleam[i], 0.8) * 0.75, solid[i]), 12);
}

/* ------------------------------------------------------- Mortal Kombat 1 */
// A slab struck once: fire in the cracks on one side, ice on the other.
async function mk1() {
  const cx = W * 0.55;
  const cy = H * 0.36;
  const rays = Array.from({ length: 17 }, (_, n) => ((n + gauss() * 0.24) / 17) * TAU);
  const rings = [52, 118, 205, 318, 460, 640, 860];
  const cracks = map();
  const wander = (r, id) => (noise(r / 96 + id * 9, id * 3.7) - 0.5) * 0.34 + (noise(r / 26 + id * 5, id * 7.1) - 0.5) * 0.07;
  const at = (n, r) => rays[(n + 17) % 17] + (n >= 17 ? TAU : 0) + wander(r, (n + 17) % 17);
  const line = (x0, y0, x1, y1, w) =>
    stroke(x0, y0, x1, y1, w, w, (i, a) => {
      cracks[i] = Math.max(cracks[i], a);
    });
  rays.forEach((_, n) => {
    let px = cx;
    let py = cy;
    const reach = 420 + rnd() * 620;
    for (let r = 6; r < reach; r += 15) {
      const a = at(n, r);
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      line(px, py, x, y, 3.1 * (1 - r / reach) ** 0.8 + 0.4);
      px = x;
      py = y;
    }
  });
  // Rings between the rays, some missing, none quite round.
  const ringAt = rays.map((_, n) => rings.map((r, k) => r * (1 + (hash(n, k) - 0.5) * 0.34)));
  for (let n = 0; n < 17; n++)
    rings.forEach((_, k) => {
      if (hash(n + 40, k) < 0.24 + k * 0.05) return;
      const r0 = ringAt[n][k];
      const r1 = ringAt[(n + 1) % 17][k];
      let [px, py] = [cx + Math.cos(at(n, r0)) * r0, cy + Math.sin(at(n, r0)) * r0];
      for (let s = 1; s <= 4; s++) {
        const t = s / 4;
        const r = mix(r0, r1, t) + (s < 4 ? gauss() * r0 * 0.022 : 0);
        const a = mix(at(n, r0), at(n + 1, r1), t);
        const [x, y] = [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
        line(px, py, x, y, Math.max(0.5, 2.3 - k * 0.32));
        [px, py] = [x, y];
      }
    });
  // The plates between, each tipped its own way.
  const height = map();
  const plate = map();
  each((i, x, y) => {
    const dx = x - cx;
    const dy = y - cy;
    const r = Math.hypot(dx, dy);
    const a = (Math.atan2(dy, dx) + TAU) % TAU;
    let n = 16;
    for (let k = 0; k < 17; k++) if (a >= at(k, r) && a < at(k + 1, r)) n = k;
    const between = clamp((a - at(n, r)) / (at(n + 1, r) - at(n, r)));
    let ring = 0;
    while (ring < rings.length && r > mix(ringAt[n][ring], ringAt[(n + 1) % 17][ring], between)) ring++;
    const tip = hash(n * 7 + 3, ring + 11) * TAU;
    plate[i] = 0.42 + hash(n, ring + 90) * 0.42 + ((Math.cos(tip) * dx + Math.sin(tip) * dy) / (90 + r * 0.55)) * 0.3;
    height[i] = fbm(x / 26, y / 26) * 0.7 + fbm(x / 7, y / 7) * 0.42 + noise(x / 1.7, y / 1.7) * 0.16;
  });
  const grain = relief(height);
  const lip = relief(await blurred(cracks, 1.4));
  const tight = await blurred(cracks, 6);
  const wide = await blurred(cracks, 34);
  const side = (x, y) => smooth(-70, 70, (x - cx) * 0.9 - (y - cy) * 0.42 + (noise(x / 60, y / 60) - 0.5) * 60);
  await saveBase("mk1", (i, x, y) => {
    const s = side(x, y);
    const r = Math.hypot(x - cx, y - cy);
    const hot = Math.exp(-((r / 265) ** 1.35));
    const q = foot(y, 0.5, 0.86, 0.12);
    const lamp = Math.exp(-(((x - W * 0.62) / 430) ** 2) - ((y - H * 0.24) / 360) ** 2);
    const stone = (13 + plate[i] * 44 + grain[i] * 80 - lip[i] * 62) * (0.3 + lamp * 0.85);
    const fire = [255, 92, 26];
    const ice = [92, 176, 255];
    const core = [
      [255, 214, 150],
      [226, 244, 255],
    ];
    const heat = cracks[i] * hot;
    const spill = tight[i] * 0.62 * hot + wide[i] * 0.9 * hot * hot;
    return [0, 1, 2].map((k) => {
      const c = mix(fire[k], ice[k], s);
      const white = mix(core[0][k], core[1][k], s);
      return (stone * [1.02, 0.98, 1.0][k] * (1 - cracks[i] * 0.94) + c * spill * (0.4 + stone / 70) + mix(c, white, clamp(heat * hot * 0.95)) * heat) * q;
    });
  });
  await saveLight("mk1-light", (i) => clamp(grain[i] * 1.5 + 0.02) + clamp(-lip[i] * 1.2) * 0.7 + plate[i] * 0.09, 14);
}

/* ------------------------------------------------------------- WWE 2K26 */
// The corner of the ring, close: three taped ropes meeting at the post.
async function wwe2k26() {
  const px = W * 0.6;
  const out = rgb();
  const shine = map();
  const haze = rgb();
  // The rig above, out of focus, and its beams.
  for (let n = 0; n < 9; n++) {
    const x = W * (0.08 + n * 0.11);
    const y = H * (0.012 + Math.abs(n - 4) * 0.006);
    const c = n % 3 === 1 ? [255, 236, 214] : [150, 118, 255];
    dot(x, y, 9, (i, a) => {
      for (let k = 0; k < 3; k++) haze[k][i] += (c[k] / 255) * smooth(0.25, 0.5, a) * 0.9;
    });
  }
  const beam = map();
  each((i, x, y) => {
    let v = 0;
    for (let n = 0; n < 9; n++) {
      const sx = W * (0.08 + n * 0.11);
      const aim = (px - sx) * 0.55 + (n - 4) * 26;
      const mid = sx + (aim * y) / (H * 0.62);
      const w = 8 + y * 0.085;
      v += Math.exp(-(((x - mid) / w) ** 2)) * Math.exp(-y / (H * 0.36));
    }
    beam[i] = v * (0.75 + fbm(x / 120, y / 90) * 0.5);
  });
  const crowd = rgb();
  for (let n = 0; n < 900; n++) {
    const y = H * (0.2 + rnd() * 0.5);
    glowAt(crowd, rnd() * W, y, 1 + rnd() * 2.6, rnd() < 0.7 ? [150, 128, 255] : [255, 214, 190], 0.04 + rnd() * rnd() * 0.34);
  }
  const soft = await bloom(haze, 26);
  each((i, x, y) => {
    const mat = smooth(H * 0.7, H * 0.78, y);
    for (let k = 0; k < 3; k++)
      out[k][i] = [6, 5, 10][k] + soak(haze[k][i]) * 230 + soft[k][i] * 420 + beam[i] * [34, 27, 62][k] + crowd[k][i] * 120 * (1 - mat) + mat * [15, 13, 22][k];
  });
  const paint = (i, a, c, gloss) => {
    for (let k = 0; k < 3; k++) out[k][i] = mix(out[k][i], c[k], a);
    shine[i] = mix(shine[i], gloss, a);
  };
  // The post, steel.
  stroke(px + 6, H * 0.08, px + 6, H * 0.72, 21, 21, (i, a, t, s) => {
    const v = 10 + 120 * Math.exp(-(((s + 0.45) / 0.16) ** 2)) + 60 * Math.exp(-(((s - 0.62) / 0.12) ** 2));
    paint(i, a, [v * 0.86, v * 0.82, v * 1.02].map((c) => c * foot(t * H, 0.5, 0.95, 0.25)), Math.exp(-(((s + 0.45) / 0.3) ** 2)));
  });
  // A rope: tape wound round it, light along the top.
  const rope = (x0, y0, x1, y1, r0, r1, id) => {
    const len = Math.hypot(x1 - x0, y1 - y0);
    stroke(x0, y0, x1, y1, r0, r1, (i, a, t, s0) => {
      const s = x1 < x0 ? -s0 : s0;
      // Even turns of tape, longer as the rope comes nearer.
      const run = (Math.log(1 + t * (r1 / r0 - 1)) / Math.log(r1 / r0)) * len * 0.05;
      const turn = (((run + s * 0.42 + id) % 1) + 1) % 1;
      const seam = Math.exp(-((Math.min(turn, 1 - turn) / 0.055) ** 2));
      const round = Math.sqrt(Math.max(0, 1 - s * s));
      const top = Math.exp(-(((s + 0.5) / 0.2) ** 2));
      const rim = Math.exp(-(((s - 0.86) / 0.13) ** 2));
      const worn = 0.82 + noise(run * 7, s * 5 + id * 9) * 0.36;
      const body = (24 + round * 104 + top * 190) * worn * (1 - seam * 0.6) * (0.75 + turn * 0.25);
      const lit = 0.52 + 0.72 * Math.exp(-(((i % W) - px) ** 2) / (2 * 260 * 260));
      paint(i, a, [body * 1.0 + rim * 90, body * 0.93 + rim * 58, body * 0.97 + rim * 190].map((c) => c * lit), (top * 0.9 + rim * 0.5) * worn * (1 - seam * 0.7));
    });
  };
  const levels = [
    [0.185, 0.115, 0.115],
    [0.32, 0.31, 0.31],
    [0.455, 0.525, 0.5],
  ];
  levels.forEach(([y, l, r], n) => {
    rope(px, H * y, -70, H * l, 9.5, 30, n * 0.31);
    rope(px, H * y, W + 70, H * r, 9.5, 19, n * 0.47 + 0.2);
  });
  // The pads over the turnbuckles.
  levels.forEach(([y]) => {
    const cy = H * y;
    each((i, x, yy) => {
      if (Math.abs(x - px) > 48 || Math.abs(yy - cy) > 62) return;
      const u = Math.abs(x - px) / 34;
      const v = Math.abs(yy - cy) / 50;
      const d = Math.pow(u ** 5 + v ** 5, 0.2);
      const a = clamp((1 - d) * 34);
      if (a <= 0) return;
      const nx = (x - px) / 34;
      const ny = (yy - cy) / 50;
      const puff = Math.sqrt(Math.max(0, 1 - d ** 4));
      const key = Math.exp(-(((nx + 0.42) / 0.3) ** 2) - ((ny + 0.5) / 0.42) ** 2);
      const rim = Math.exp(-(((nx - 0.88) / 0.12) ** 2));
      const hide = 0.85 + noise(x / 2.6, yy / 2.6) * 0.3;
      const stitch = Math.abs(ny) > 0.72 && Math.abs(ny) < 0.745 ? 0.45 : 1;
      const b = (12 + puff * 24 + key * 150) * hide * stitch;
      paint(i, a, [b * 0.98 + rim * 80, b * 0.9 + rim * 54, b * 1.04 + rim * 170], (key + rim * 0.5) * hide);
    });
  });
  await saveBase("wwe2k26", (i, x, y) => {
    const q = foot(y, 0.48, 0.76, 0.12);
    return out.map((m) => m[i] * q);
  });
  await saveLight("wwe2k26-light", (i, x, y) => shine[i] * foot(y, 0.48, 0.76, 0.08));
}

/* ------------------------------------------------------- Gran Turismo 7 */
// A car coming at you out of the night, its lamps on wet asphalt. No make: a
// low, wide shape held by the light behind it.
async function gt7() {
  const line = H * 0.505; // where the tyres meet the road
  const both = (half) => `<g transform="translate(${W / 2} 0)">${half}<g transform="scale(-1 1)">${half}</g></g>`;
  // Half a car, from its middle outward; it is mirrored to make the other.
  const shell = "M-1 262 C44 262 84 265 104 271 C128 282 146 312 164 336 C196 334 232 340 254 354 C274 368 282 392 284 416 L284 452 C284 466 280 474 274 480 L-1 480Z";
  const body = await drawn(`<defs>
      <linearGradient id="b" x1="0" y1="262" x2="0" y2="480" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#10151f"/><stop offset=".34" stop-color="#1a2230"/><stop offset=".5" stop-color="#0d121b"/><stop offset="1" stop-color="#04060a"/></linearGradient>
      <linearGradient id="g" x1="0" y1="276" x2="0" y2="338" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#2c3b52"/><stop offset=".5" stop-color="#0a0f18"/><stop offset="1" stop-color="#05080e"/></linearGradient>
      <linearGradient id="h" x1="0" y1="336" x2="0" y2="398" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#4a5f7d" stop-opacity=".75"/><stop offset="1" stop-color="#4a5f7d" stop-opacity="0"/></linearGradient>
    </defs>${both(`
      <path d="M206 440 L280 440 L276 486 C274 500 262 506 246 506 L222 506 C210 506 206 498 206 488Z" fill="#020306"/>
      <path d="M170 322 C184 312 206 310 214 316 C218 324 212 334 200 336 L176 338Z" fill="#0c111a"/>
      <path d="${shell}" fill="url(#b)"/>
      <path d="M-1 274 C40 274 76 276 96 282 C116 292 132 314 146 334 C98 328 44 326 -1 326Z" fill="url(#g)"/>
      <path d="M-1 334 C50 334 104 337 150 345 C146 362 142 378 138 392 C92 384 44 382 -1 382Z" fill="url(#h)" opacity=".55"/>
      <path d="M176 344 C206 342 236 348 252 362 C262 372 266 380 268 388 C238 372 204 366 170 372Z" fill="url(#h)"/>
      <path d="M-1 414 L112 410 C128 412 138 424 142 440 L146 462 L-1 464Z" fill="#010204"/>
      <path d="M176 422 L262 410 C268 424 266 444 258 456 L190 462 C180 450 176 436 176 422Z" fill="#010204"/>
      <path d="M160 384 C196 374 238 374 270 392 C262 402 236 404 212 402 L166 400Z" fill="#03050a"/>
      <path d="M-1 468 L250 466 L262 474 L-1 478Z" fill="#141b27"/>`)}`);
  const rim = await drawn(both(`<path d="M-1 262 C44 262 84 265 104 271 C128 282 146 312 164 336 C196 334 232 340 254 354 C274 368 282 392 284 416" fill="none" stroke="#bcd8ff" stroke-width="1.7"/>
      <path d="M170 322 C184 312 206 310 214 316" fill="none" stroke="#bcd8ff" stroke-width="1.3" opacity=".8"/>
      <path d="M166 372 C204 364 240 370 268 388" fill="none" stroke="#8fb4e8" stroke-width="1" opacity=".55"/>
      <path d="M150 346 C146 362 142 378 138 392" fill="none" stroke="#8fb4e8" stroke-width="1" opacity=".45"/>
      <path d="M-1 412 L112 408 C130 410 140 424 144 440" fill="none" stroke="#7f9fcc" stroke-width="1" opacity=".4"/>
      <path d="M-1 468 L250 466 L262 474" fill="none" stroke="#a9c7f2" stroke-width="1.2" opacity=".6"/>`));
  // The running lamps: a blade along the top, and a hook at the inner end.
  const lamp = await drawn(both(`<path d="M264 390 C236 378 198 379 168 388 L172 399 L192 400" fill="none" stroke="#fff" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="213" cy="391" r="5.4" fill="#fff"/><circle cx="236" cy="392" r="5.4" fill="#fff"/>`));
  const glow = await bloom([lamp[3]], 7);
  const wide = await bloom([lamp[3]], 40);
  const flare = map();
  for (const side of [-1, 1]) {
    const lx = W / 2 + side * 222;
    each((i, x, y) => {
      flare[i] += Math.exp(-(((y - 391) / 2.2) ** 2) - Math.abs(x - lx) / 95) * 0.8 + Math.exp(-Math.hypot(x - lx, (y - 391) * 1.15) / 74) * 0.36;
    });
  }
  // The road: stones in the tar, wet in long pools.
  const height = map();
  const wet = map();
  each((i, x, y) => {
    const z = 210 / Math.max(2, y - H * 0.37);
    const gx = (x - W / 2) * z;
    const deep = z * 460;
    height[i] = noise(x / 1.7, y / 1.1) * 0.75 + noise(gx / 5, deep / 2.4) * 0.3;
    wet[i] = smooth(0.34, 0.6, fbm(gx / 150 + 7, deep / 60));
  });
  const rough = relief(height);
  // Each lamp drawn down the wet road toward us, broken up by the ripples.
  const smear = map();
  for (const side of [-1, 1])
    each((i, x, y) => {
      if (y < line - 4) return;
      const down = y - line;
      const lx = W / 2 + side * (218 + down * 0.05);
      const wave = (noise(x / 38, y / 3.6) - 0.5) * (14 + down * 0.24);
      const across = Math.abs(x + wave - lx);
      const band = 0.25 + 0.75 * smooth(0.3, 0.72, noise(x / 60 + side * 9, y / 4.2));
      smear[i] += (Math.exp(-((across / (30 + down * 0.1)) ** 2)) * 1.1 + Math.exp(-((across / 9) ** 2)) * 0.8 + Math.exp(-((across / 110) ** 2)) * 0.2) * Math.exp(-down / 128) * band * smooth(-4, 14, down);
    });
  const drops = map();
  for (let n = 0; n < 520; n++) {
    const x = rnd() * W;
    const y = rnd() * H * 0.62;
    const l = 5 + rnd() * 17;
    stroke(x, y, x - l * 0.16, y + l, 0.45, 0.3, (i, a) => {
      drops[i] += a * (0.1 + 0.2 * rnd());
    });
  }
  const shine = map();
  await saveBase("gt7", (i, x, y) => {
    const road = smooth(line - 26, line - 4, y);
    // Fog lit from behind the car, a colder band low down.
    const back = Math.exp(-(((x - W / 2) / (W * 0.44)) ** 2) - ((y - H * 0.315) / (H * 0.15)) ** 2) * (0.72 + fbm(x / 120, y / 70) * 0.5);
    const cover = body[3][i];
    const drop = Math.exp(-(y - line) / 190);
    const lampSeen = soak(smear[i] * (0.45 + wet[i] * 0.55 + rough[i] * 0.5), 1.1) * 0.86;
    const shadow = y > line - 8 ? Math.exp(-(((x - W / 2) / 262) ** 8) - Math.max(0, y - line) / 20) : 0;
    const spill = y > line - 6 ? Math.exp(-(((x - W / 2) / 330) ** 2) - ((y - line - 74) / 92) ** 2) * (0.16 + rough[i] * 0.7 + height[i] * 0.22) : 0;
    const f = foot(y, 0.6, 0.93, 0.1);
    const lit = lamp[3][i] + soak(glow[0][i], 1.6) * 0.85 + wide[0][i] * 1.1 + flare[i] * 0.62;
    shine[i] = clamp((rim[3][i] * 0.9 + (cover > 0.5 ? (body[2][i] / 255) * 1.6 : 0) + (road ? (Math.max(0, rough[i]) * 0.7 + smear[i] * 0.5) * f * (0.4 + wet[i]) : 0)) * (y > H * 0.24 ? 1 : 0));
    return [0, 1, 2].map((k) => {
      const air = [3, 4, 8][k] + back * [38, 66, 118][k];
      const tar = [5, 7, 11][k] + (height[i] * 6 + Math.max(0, rough[i]) * 12) * [0.8, 0.95, 1.2][k] * (0.35 + back) + spill * [70, 86, 108][k] + back * wet[i] * [16, 32, 60][k] * drop;
      let v = mix(air, tar * (1 - shadow * 0.92), road);
      v = v * (1 - cover) + body[k][i] + rim[k][i] * 0.95;
      return (v + lampSeen * [168, 200, 255][k]) * f + lit * [206, 228, 255][k] + drops[i] * [70, 92, 130][k] * (1 - road) * (0.4 + back * 1.6);
    });
  });
  await saveLight("gt7-light", (i) => shine[i], 12);
}

/* ----------------------------------------------------------------- UFC 5 */
// Through the cage: chain link, sharp, against the lights of the octagon.
async function ufc5() {
  const lamp = rgb();
  const cx = W * 0.5;
  const cy = H * 0.3;
  // The rig overhead: eight bars of light in an octagon, out of focus.
  for (let n = 0; n < 8; n++) {
    const a0 = (n / 8) * TAU + TAU / 16;
    const a1 = a0 + TAU / 8;
    for (let s = 0; s < 40; s++) {
      const t = 0.12 + (s / 39) * 0.76;
      const x = cx + mix(Math.cos(a0), Math.cos(a1), t) * 214;
      const y = cy + mix(Math.sin(a0), Math.sin(a1), t) * 150;
      glowAt(lamp, x, y, 4.6, n % 2 ? [255, 226, 178] : [255, 206, 142], 0.42);
    }
  }
  const near = await bloom(lamp, 6);
  const mid = await bloom(lamp, 32);
  const wide = await bloom(lamp, 110);
  const pitch = 82;
  const rad = 6.4;
  const wire = map();
  const cast = map();
  const tone = map();
  each((i, x, y) => {
    const u0 = (x * 0.94 + y) * Math.SQRT1_2;
    const v0 = (x * 0.94 - y) * Math.SQRT1_2 + 900;
    // Each wire is bent round the one it hooks.
    const u = u0 + Math.sin((v0 / pitch) * Math.PI) * 2.2;
    const v = v0 + Math.sin((u0 / pitch) * Math.PI) * 2.2;
    const n = Math.round(u / pitch);
    const m = Math.round(v / pitch);
    const du = (u - n * pitch) / rad;
    const dv = (v - m * pitch) / rad;
    const over = (n + m) % 2 === 0;
    const shade = (d) => {
      const z = Math.sqrt(Math.max(0, 1 - d * d));
      return [z, Math.exp(-(((d + 0.42) / 0.2) ** 2)), Math.exp(-(((d - 0.8) / 0.16) ** 2))];
    };
    const a = clamp((1 - Math.abs(du)) * rad);
    const b = clamp((1 - Math.abs(dv)) * rad);
    const front = over ? (a > 0 ? du : dv) : b > 0 ? dv : du;
    wire[i] = Math.max(a, b);
    if (wire[i] > 0) {
      const [z, key, rim] = shade(front);
      // Under a crossing the back wire falls into shadow.
      const under = (over && a <= 0 && Math.abs(du) < 1.9) || (!over && b <= 0 && Math.abs(dv) < 1.9) ? 0.45 : 1;
      const grit = 0.86 + noise(x / 2.1, y / 2.1) * 0.28;
      tone[i] = (z * 0.13 + key * 1.05) * under * grit;
      cast[i] = rim * under;
    }
  });
  await saveBase("ufc5", (i, x, y) => {
    const q = foot(y, 0.5, 0.86, 0.16);
    const l = 0.28 + wide[1][i] * 9;
    return [0, 1, 2].map((k) => {
      const back = [6, 6, 8][k] + near[k][i] * 235 + mid[k][i] * 420 + wide[k][i] * [560, 470, 360][k];
      const steel = tone[i] * [176, 170, 166][k] * l + cast[i] * [230, 180, 110][k] * wide[1][i] * 9 + 5;
      return mix(back, steel, wire[i]) * q;
    });
  });
  await saveLight("ufc5-light", (i) => wire[i] * (tone[i] * 0.95 + cast[i] * 0.25));
}

/* ----------------------------------------------------------------- GTA V */
// A city on the coast, from the air, an hour after dark.
async function gtav() {
  const street = rgb();
  const spark = map();
  const turn = -0.3;
  const ct = Math.cos(turn);
  const st = Math.sin(turn);
  const coast = (x) => H * (0.6 + Math.sin(x / 150 + 0.6) * 0.03) + (fbm(x / 190, 4) - 0.5) * 130 - (x / W) * 60;
  const busy = (x, y) => {
    const down = Math.exp(-(((x - W * 0.6) / 190) ** 2) - ((y - H * 0.3) / 170) ** 2);
    const hill = smooth(0.3, 0.56, fbm(x / 170 + 5, y / 170 + 2));
    return clamp((0.24 + hill * 0.6 + down * 0.9) * smooth(0, 34, coast(x) - y));
  };
  const put = (x, y, s, c, v) => {
    if (x < -4 || y < -4 || x > W + 4 || y > H + 4) return;
    glowAt(street, x, y, s, c, v);
    dot(x, y, s, (i, a) => {
      spark[i] = Math.max(spark[i], a * Math.min(1, v * 1.3));
    });
  };
  const amber = [255, 164, 72];
  // Two districts, whose grids meet at the long freeway.
  const split = (x, y) => y - (H * 0.52 - (x / W) * H * 0.46);
  const at = (u, v, d) => {
    const [c, s] = d ? [ct, st] : [Math.cos(0.12), Math.sin(0.12)];
    return [W / 2 + u * c - v * s, H * 0.36 + u * s + v * c];
  };
  for (const [across, d] of [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ])
    for (let k = -64; k <= 64; k++) {
      const main = k % 5 === 0;
      const gap = 12.5;
      const bend = main ? 0 : gauss() * 1.2;
      for (let s = -760; s < 760; s += main ? 4.6 : 5.6) {
        const [x, y] = across ? at(s, k * gap + bend, d) : at(k * gap * 1.5 + bend, s, d);
        if (split(x, y) > 0 !== (d === 1)) continue;
        const b = busy(x, y);
        if (rnd() > b * (main ? 1.05 : 0.92) || y > coast(x)) continue;
        put(x + gauss() * 0.7, y + gauss() * 0.7, main ? 0.92 : 0.66, rnd() < 0.93 ? amber : [214, 230, 255], (main ? 0.6 : 0.42) * (0.2 + b * 0.9) * (0.4 + rnd() * 0.8));
      }
    }
  // Lit windows downtown.
  for (let n = 0; n < 2100; n++) {
    const x = W * 0.6 + gauss() * 74;
    const y = H * 0.3 + gauss() * 62;
    if (y > coast(x) - 8 || rnd() > busy(x, y)) continue;
    put(x, y, 0.55 + rnd() * 0.4, rnd() < 0.6 ? [255, 214, 158] : [186, 214, 255], 0.2 + rnd() * rnd() * 0.8);
  }
  // Freeways: white coming, red going.
  const ways = [
    (t) => [W * (-0.05 + t * 1.12), H * (0.52 - t * 0.46 + Math.sin(t * 5.2) * 0.05)],
    (t) => [W * (0.24 + Math.sin(t * 3.1) * 0.24 + t * 0.12), H * (-0.03 + t * 0.62)],
    (t) => [W * t * 1.04, coast(W * t) - 20],
  ];
  for (const way of ways)
    for (let t = 0; t < 1; t += 0.0036) {
      const [x, y] = way(t);
      const [x2, y2] = way(t + 0.002);
      const l = Math.hypot(x2 - x, y2 - y) || 1;
      const [nx, ny] = [-(y2 - y) / l, (x2 - x) / l];
      if (y > coast(x) - 5) continue;
      const jam = 0.4 + noise(t * 40, 8) * 0.8;
      if (rnd() < 0.8) put(x + nx * 2.4, y + ny * 2.4, 0.8, [255, 236, 204], 0.8 * jam);
      if (rnd() < 0.7) put(x - nx * 2.4, y - ny * 2.4, 0.8, [255, 62, 38], 0.8 * jam);
    }
  // Boats, and the city's light lying on the water.
  for (let n = 0; n < 12; n++) put(rnd() * W, H * (0.68 + rnd() * 0.18), 1, [255, 236, 206], 0.35 + rnd() * 0.3);
  const near = await bloom(street, 4);
  const mid = await bloom(street, 18);
  const wide = await bloom(street, 70);
  await saveBase("gtav", (i, x, y) => {
    const sea = smooth(-4, 6, y - coast(x));
    const land = (5 + fbm(x / 22, y / 22) * 9) * (1 - sea);
    const chop = sea * noise(x / 9, y / 2.4) * noise(x / 40, y / 16);
    const q = foot(y, 0.66, 0.96, 0.4);
    return [0, 1, 2].map(
      (k) =>
        ([4, 5, 9][k] + land * [1, 0.9, 0.86][k] + soak(street[k][i], 2) * 255 + near[k][i] * 150 + mid[k][i] * 260 + wide[k][i] * [330, 270, 210][k] * (1 - sea * 0.3) + chop * wide[k][Math.max(0, i - W * Math.min(y, 90))] * 760 * Math.exp(-(y - coast(x)) / 120)) * q,
    );
  });
  await saveLight("gtav-light", (i) => spark[i]);
}

/* ---------------------------------------------------------------- GTA VI */
// The bay after sundown: neon along the front, its light in the water, a palm.
async function gtavi() {
  const sea = Math.round(H * 0.44);
  const sky = rgb();
  const neon = rgb();
  each((i, x, y) => {
    const t = clamp(y / sea);
    const cloud = smooth(0.44, 0.74, fbm(x / 190 + 3, y / 34 + 7)) * smooth(0.12, 0.7, t);
    const low = Math.exp(-(((x - W * 0.42) / 360) ** 2)) * Math.pow(t, 3.2);
    const c = [mix(9, 74, t ** 1.7) + low * 176 + cloud * 58 * t, mix(6, 14, t) + low * 58 + cloud * 9 * t, mix(26, 78, t ** 1.4) + low * 46 + cloud * 42 * t];
    for (let k = 0; k < 3; k++) sky[k][i] = c[k];
  });
  // The front: low hotels, each with its own tube.
  const tubes = [
    [255, 70, 168],
    [72, 226, 232],
    [255, 150, 74],
    [190, 104, 255],
    [255, 92, 120],
  ];
  const block = map();
  for (let x = -10, n = 0; x < W + 10; n++) {
    const w = 26 + rnd() * 44;
    const h = (18 + rnd() * 46) * (0.6 + 0.7 * Math.exp(-(((x - W * 0.45) / 260) ** 2))) + (rnd() < 0.14 ? 34 : 0);
    const step = rnd() < 0.5 ? w * 0.24 : 0;
    for (let yy = Math.floor(sea - h); yy < sea; yy++)
      for (let xx = Math.max(0, Math.floor(x)); xx < Math.min(W, x + w - 2); xx++) {
        if (yy < sea - h * 0.72 && (xx < x + step || xx > x + w - step)) continue;
        block[yy * W + xx] = 1;
      }
    const c = tubes[n % tubes.length];
    const lit = (x0, y0, x1, y1, v) =>
      stroke(x0, y0, x1, y1, 0.55, 0.55, (i, a) => {
        for (let k = 0; k < 3; k++) neon[k][i] += (c[k] / 255) * a * v;
      });
    lit(x + step, sea - h, x + w - 2 - step, sea - h, 1.5);
    if (rnd() < 0.6) lit(x + 2, sea - h * 0.7, x + w - 4, sea - h * 0.7, 0.8);
    if (rnd() < 0.4) lit(x + w * 0.5, sea - h, x + w * 0.5, sea - h - 12, 1.6);
    for (let k = 0; k < 16; k++) if (rnd() < 0.7) glowAt(neon, x + 4 + rnd() * (w - 10), sea - 3 - rnd() * (h - 8), 0.55, [255, 214, 170], 0.5);
    x += w + (rnd() < 0.3 ? rnd() * 12 : 0);
  }
  const near = await bloom(neon, 3.2);
  const wide = await bloom(neon, 20);
  const above = rgb();
  each((i) => {
    for (let k = 0; k < 3; k++) above[k][i] = mix(sky[k][i], [10, 6, 16][k], block[i] * 0.94) + soak(neon[k][i], 1.6) * 235 + near[k][i] * 190 + wide[k][i] * 260;
  });
  // The water: the same picture upside down, pulled apart by the chop.
  const out = rgb();
  const shine = map();
  each((i, x, y) => {
    if (y < sea) {
      for (let k = 0; k < 3; k++) out[k][i] = above[k][i];
      shine[i] = clamp(near[0][i] + near[2][i]) * 0.5;
      return;
    }
    const d = (y - sea) / (H - sea);
    const size = 3 + d * 30;
    const chop = (noise(x / (size * 3.4) + 11, (y - sea) / size + 5) - 0.5) * 2 + (noise(x / (size * 1.3), ((y - sea) / size) * 2.3) - 0.5) * 0.9;
    const sy = clamp(sea - 2 - (y - sea) * 0.34 - chop * (6 + d * 74), 0, sea - 1);
    const sx = clamp(x + chop * (3 + d * 26), 0, W - 1);
    const j = Math.floor(sy) * W + Math.floor(sx);
    const face = 0.74 - d * 0.36 + chop * 0.16;
    for (let k = 0; k < 3; k++) out[k][i] = above[k][j] * face * [1, 0.94, 1][k];
    shine[i] = smooth(0.34, 0.95, chop) * (1 - d * 0.6);
  });
  // A palm on the near side, against all of it.
  const dark = map();
  const cover = (i, a) => {
    dark[i] = Math.max(dark[i], a);
  };
  const crown = [W * 0.79, H * 0.165];
  const root = [W * 0.93, H * 1.02];
  let [lx, ly] = root;
  for (let s = 1; s <= 40; s++) {
    const t = s / 40;
    const x = mix(root[0], crown[0], t) + Math.sin(t * Math.PI) * 26;
    const y = mix(root[1], crown[1], t);
    stroke(lx, ly, x, y, mix(15, 6.4, t) + (s % 2) * 0.9, mix(15, 6.4, t), cover);
    [lx, ly] = [x, y];
  }
  for (let n = 0; n < 15; n++) {
    const a = -Math.PI * 1.13 + (n / 14) * Math.PI * 1.26 + gauss() * 0.05;
    const len = 176 + rnd() * 62;
    const drop = 74 + rnd() * 62 + Math.abs(Math.cos(a)) * 58;
    let [fx, fy] = crown;
    for (let s = 1; s <= 46; s++) {
      const t = s / 46;
      const x = crown[0] + Math.cos(a) * len * t;
      const y = crown[1] + Math.sin(a) * len * t * 0.8 + drop * t * t;
      stroke(fx, fy, x, y, 2.1 * (1 - t) + 0.6, 2 * (1 - t) + 0.5, cover);
      const dir = Math.atan2(y - fy, x - fx);
      const leaf = 46 * Math.sin(Math.min(1, t * 1.25 + 0.14) * Math.PI * 0.86) + 5;
      for (const side of [-1, 1]) {
        const la = dir + side * (0.82 - t * 0.3) + 0.14 * Math.sign(Math.cos(dir)) * side;
        stroke(x, y, x + Math.cos(la) * leaf, y + Math.sin(la) * leaf * 0.86 + leaf * 0.34, 1.5, 0.3, cover);
      }
      [fx, fy] = [x, y];
    }
  }
  const rim = relief(await blurred(dark, 1.1));
  await saveBase("gtavi", (i, x, y) => {
    const q = foot(y, 0.52, 0.9, 0.2);
    return [0, 1, 2].map((k) => (mix(out[k][i], [6, 3, 10][k], dark[i]) + clamp(-rim[i]) * dark[i] * [120, 30, 74][k] * (1 - y / H)) * q);
  });
  await saveLight("gtavi-light", (i) => shine[i] * (1 - dark[i]));
}

/* --------------------------------------------------------- Spider-Man 2 */
// A web after rain, close enough to count the drops.
async function spiderman2() {
  const cx = W * 0.6;
  const cy = H * 0.34;
  const spokes = Array.from({ length: 21 }, (_, n) => ((n + gauss() * 0.16) / 21) * TAU);
  const thread = map();
  const shine = map();
  const beads = rgb();
  const glint = map();
  const back = map();
  const silk = (x0, y0, x1, y1, w, v) => {
    const dir = Math.atan2(y1 - y0, x1 - x0);
    // Silk shines where it runs across the light.
    const catches = Math.pow(Math.abs(Math.sin(dir - 0.7)), 2.4);
    stroke(x0, y0, x1, y1, w, w, (i, a) => {
      thread[i] = Math.max(thread[i], a * v * (0.22 + catches * 0.9));
      shine[i] = Math.max(shine[i], a * v * (0.35 + (1 - catches) * 0.65));
    });
  };
  const drop = (x, y, r) => {
    if (r < 1.1) {
      dot(x, y, r * 0.8, (i, a) => {
        glint[i] = Math.max(glint[i], a * 0.8);
      });
      return;
    }
    for (let py = Math.floor(y - r - 1); py <= y + r + 1; py++)
      for (let px = Math.floor(x - r - 1); px <= x + r + 1; px++) {
        if (px < 0 || py < 0 || px >= W || py >= H) continue;
        const u = (px - x) / r;
        const v = (py - y) / r;
        const d = Math.hypot(u, v);
        const a = clamp((1 - d) * r + 0.5);
        if (a <= 0) continue;
        const i = py * W + px;
        // The world upside down in it: red light low, dark above, one hard spot.
        const low = smooth(-0.1, 0.95, v * 0.9 + u * 0.2) * (0.35 + d * 0.65);
        const spot = Math.exp(-((u + 0.32) ** 2 + (v + 0.36) ** 2) / 0.07);
        const c = [74 + low * 240 + spot * 300, 26 + low * 96 + spot * 300, 34 + low * 104 + spot * 300];
        for (let k = 0; k < 3; k++) beads[k][i] = mix(beads[k][i], c[k], a);
        glint[i] = Math.max(glint[i], spot * a);
        thread[i] *= 1 - a;
      }
  };
  const far = (a) => {
    const c = Math.cos(a);
    const s = Math.sin(a);
    return Math.min(c > 0 ? (W + 30 - cx) / c : (-30 - cx) / c || 1e9, s > 0 ? (H + 30 - cy) / s : (-30 - cy) / s || 1e9);
  };
  spokes.forEach((a) => {
    const r = Math.min(1100, Math.abs(far(a)));
    let [px, py] = [cx, cy];
    for (let s = 1; s <= 30; s++) {
      const rr = (r * s) / 30;
      const aa = a + Math.sin(s * 0.5 + a * 9) * 0.0035;
      const [x, y] = [cx + Math.cos(aa) * rr, cy + Math.sin(aa) * rr];
      silk(px, py, x, y, 0.62, 1);
      [px, py] = [x, y];
    }
  });
  const wet = [];
  for (let turn = 0; turn < 31; turn++)
    for (let n = 0; n < 21; n++) {
      const grow = (t) => 15 + t * 14.5 + t * t * 0.42;
      const r0 = grow(turn + n / 21) * (1 + (hash(n, 5) - 0.5) * 0.07);
      const r1 = grow(turn + (n + 1) / 21) * (1 + (hash((n + 1) % 21, 5) - 0.5) * 0.07);
      if (turn > 5 && hash(n * 3 + 1, turn) < 0.045) continue;
      const a0 = spokes[n];
      const a1 = spokes[(n + 1) % 21] + (n === 20 ? TAU : 0);
      const p0 = [cx + Math.cos(a0) * r0, cy + Math.sin(a0) * r0];
      const p1 = [cx + Math.cos(a1) * r1, cy + Math.sin(a1) * r1];
      const chord = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      const inward = 0.11 + hash(n, turn + 60) * 0.05;
      let [px, py] = p0;
      const steps = Math.max(5, Math.ceil(chord / 7));
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        const sag = 4 * t * (1 - t) * chord * inward;
        const am = mix(a0, a1, t);
        const x = mix(p0[0], p1[0], t) - Math.cos(am) * sag;
        const y = mix(p0[1], p1[1], t) - Math.sin(am) * sag + 4 * t * (1 - t) * chord * 0.03;
        silk(px, py, x, y, 0.5, 0.85);
        const soaked = smooth(0.42, 0.62, fbm(x / 120 + 2, y / 120));
        if (rnd() < 0.25 + soaked * 0.6) wet.push([mix(px, x, rnd()), mix(py, y, rnd()), 0.7 + Math.pow(rnd(), 5) * 4.2 * soaked + rnd() * 0.9]);
        [px, py] = [x, y];
      }
    }
  wet.forEach(([x, y, r]) => drop(x, y, r));
  // Drops out of focus, behind.
  for (let n = 0; n < 46; n++) {
    const r = 9 + rnd() * 26;
    const [x, y, v] = [rnd() * W, rnd() * H * 0.78, 0.08 + rnd() * 0.2];
    dot(x, y, r * 0.62, (i, a) => {
      back[i] += smooth(0.24, 0.34, a) * v * (0.75 + (1 - a) * 0.5);
    });
  }
  const halo = await blurred(glint, 4);
  await saveBase("spiderman2", (i, x, y) => {
    const g = Math.exp(-(((x - W * 0.7) / 300) ** 2) - ((y - H * 0.3) / 300) ** 2);
    const q = foot(y, 0.5, 0.86, 0.16);
    const bead = Math.max(beads[0][i], beads[1][i]) > 0 ? 1 : 0;
    return [0, 1, 2].map((k) => {
      const deep = [7, 4, 7][k] + g * [104, 5, 16][k] + back[i] * [205, 26, 40][k] * (0.3 + g);
      const silver = thread[i] * [232, 214, 220][k] * (0.42 + g * 0.6);
      return (mix(deep, 0, bead * 0.8) + silver + beads[k][i] * (0.4 + g * 0.65) + glint[i] * 90 + halo[i] * [150, 70, 80][k]) * q;
    });
  });
  await saveLight("spiderman2-light", (i) => shine[i] * 0.6 + glint[i]);
}

/* -------------------------------------------------------- Sonic Frontiers */
// One loop, flat out, left on a long exposure.
async function sonicfrontiers() {
  const light = rgb();
  const spark = map();
  const cx = W * 0.52;
  const cy = H * 0.355;
  const way = (t) => {
    // In from the left, once round, out to the right.
    if (t < 0.24) {
      const s = t / 0.24;
      return [mix(-W * 0.35, cx - 26, s), cy + 226 + (1 - s) ** 2 * 96];
    }
    if (t > 0.76) {
      const s = (t - 0.76) / 0.24;
      return [mix(cx + 26, W * 1.35, s), cy + 226 - s * s * 150];
    }
    const s = (t - 0.24) / 0.52;
    const a = Math.PI / 2 - s * TAU;
    return [cx + Math.cos(a) * 214 + (s - 0.5) * 52, cy + Math.sin(a) * 226];
  };
  const normal = (t) => {
    const [x0, y0] = way(clamp(t - 0.002));
    const [x1, y1] = way(clamp(t + 0.002));
    const l = Math.hypot(x1 - x0, y1 - y0) || 1;
    return [-(y1 - y0) / l, (x1 - x0) / l];
  };
  const path = Array.from({ length: 2600 }, (_, s) => {
    const t = s / 2599;
    return [...way(t), ...normal(t), t];
  });
  for (let n = 0; n < 190; n++) {
    const off = gauss() * 0.5;
    const from = rnd() * 0.7;
    const to = from + 0.16 + rnd() * 0.7;
    const hot = Math.exp(-((off / 0.34) ** 2));
    const c = hot > 0.72 && rnd() < 0.6 ? [226, 244, 255] : rnd() < 0.55 ? [58, 128, 255] : rnd() < 0.5 ? [38, 74, 255] : [92, 208, 255];
    const v = (0.022 + rnd() * rnd() * 0.15) * (0.35 + hot * 0.8);
    const s = 0.55 + rnd() * 0.75;
    const phase = rnd() * 6;
    for (const [x, y, nx, ny, t] of path) {
      if (t < from || t > to) continue;
      const w = (44 + Math.sin(t * 9 + 0.8) * 20) * (1 + off * 0.18 * Math.sin(t * 7 + phase));
      const px = x + nx * off * w;
      const py = y + ny * off * w;
      if (px < -3 || py < -3 || px > W + 3 || py > H + 3) continue;
      const ends = smooth(from, from + 0.1, t) * (1 - smooth(to - 0.05, to, t));
      glowAt(light, px, py, s, c, v * ends);
      if (hot > 0.4 && rnd() < 0.5) dot(px, py, s, (i, a) => (spark[i] = Math.max(spark[i], a * ends * hot)));
    }
  }
  // What it throws off.
  for (let n = 0; n < 420; n++) {
    const p = path[Math.floor((0.2 + rnd() * 0.7) * 2599)];
    const d = Math.abs(gauss()) * 74 * (rnd() < 0.5 ? -1 : 1);
    const [x, y] = [p[0] + p[2] * d + gauss() * 14, p[1] + p[3] * d + gauss() * 14];
    glowAt(light, x, y, 0.6 + rnd() * 0.8, rnd() < 0.7 ? [110, 190, 255] : [255, 214, 120], 0.3 + rnd() * 0.7);
  }
  const near = await bloom(light, 6);
  const mid = await bloom(light, 28);
  const wide = await bloom(light, 110);
  const floor = Math.round(cy + 268);
  await saveBase("sonicfrontiers", (i, x, y) => {
    const q = foot(y, 0.64, 0.95, 0.25);
    // A wet floor under it.
    let under = null;
    if (y > floor) {
      const d = y - floor;
      const wob = (noise(x / 46, d / 7) - 0.5) * (3 + d * 0.22);
      const j = Math.max(0, floor - Math.floor(d * 1.25)) * W + Math.floor(clamp(x + wob, 0, W - 1));
      under = [0, 1, 2].map((k) => (soak(light[k][j], 1) * 70 + near[k][j] * 90 + mid[k][j] * 90) * Math.exp(-d / 105));
    }
    return [0, 1, 2].map((k) => ([3, 5, 12][k] + soak(light[k][i], 1.1) * 240 + near[k][i] * 80 + mid[k][i] * 150 + wide[k][i] * [150, 230, 400][k] + (under ? under[k] : 0)) * q);
  });
  await saveLight("sonicfrontiers-light", (i) => spark[i]);
}

/* --------------------------------------------------- The Crew Motorfest */
// The island as a model cut from sheets of dark metal, its coast road lit.
async function motorfest() {
  const cx = W * 0.54;
  const cy = H * 0.355;
  const ground = map();
  each((i, x, y) => {
    const dx = (x - cx) / 318;
    const dy = (y - cy) / 292;
    const wob = (fbm(x / 118 + 20, y / 118 + 4) - 0.5) * 0.86;
    const r = Math.hypot(dx * 0.94 + dy * 0.3, dy * 0.98 - dx * 0.16) + wob;
    // Two old volcanoes and the ridges running off them.
    const peak = (px, py, w) => Math.exp(-(((x - px) / w) ** 2) - ((y - py) / w) ** 2);
    const ridge = 1 - Math.abs(fbm(x / 74 + 8, y / 74 + 31) - 0.5) * 3.1;
    const crater = peak(W * 0.62, H * 0.29, 26) * 0.34;
    ground[i] = (0.92 - r) * 0.62 + (peak(W * 0.62, H * 0.29, 116) * 0.62 + peak(W * 0.38, H * 0.42, 92) * 0.4) * (0.62 + ridge * 0.5) - crater;
  });
  const STEP = 0.052;
  const sheet = map();
  const isle = map();
  const coast = map();
  const road = map();
  const depth = map();
  each((i, x, y) => {
    const g = ground[i];
    isle[i] = smooth(-0.004, 0.004, g);
    sheet[i] = g > 0 ? Math.floor(g / STEP) + smooth(0, 0.1, (g / STEP) % 1) : 0;
    // How steep it is here, so a line keeps its width.
    const gx = x > 0 && x < W - 1 ? (ground[i + 1] - ground[i - 1]) / 2 : 0.002;
    const gy = y > 0 && y < H - 1 ? (ground[i + W] - ground[i - W]) / 2 : 0.002;
    const steep = Math.max(0.0007, Math.hypot(gx, gy));
    coast[i] = Math.exp(-((g / steep / 1.7) ** 2));
    road[i] = Math.exp(-(((g - STEP * 1.55) / steep / 1.35) ** 2));
    if (g < 0) {
      const n = Math.abs((((g / 0.062) % 1) + 1) % 1 - 0.5) * 0.062;
      depth[i] = Math.exp(-(((0.031 - n) / steep / 0.62) ** 2)) * Math.exp(g * 3.1);
    }
  });
  const cut = relief(await blurred(sheet, 0.9));
  const shade = await blurred(sheet, 9);
  const surf = await blurred(coast, 16);
  const near = await blurred(road, 5);
  const wide = await blurred(road, 24);
  const grain = new Float32Array(N).map(() => rnd() - 0.5);
  await saveBase("motorfest", (i, x, y) => {
    const q = foot(y, 0.56, 0.9, 0.2);
    const h = sheet[i];
    const flat = 9 + h * 3.1 + (h - shade[i]) * 8 + cut[i] * 44 + grain[i] * 3 + noise(x / 90, y / 1.6) * 3;
    return [0, 1, 2].map((k) => {
      const metal = Math.max(1, flat * [1.0, 0.97, 0.94][k]);
      const sea = [3, 7, 10][k] + depth[i] * [10, 82, 84][k] + surf[i] * [12, 190, 176][k] + coast[i] * [60, 190, 180][k] * 0.6;
      const lamp = road[i] * [255, 206, 138][k] + near[i] * [255, 128, 40][k] * 0.62 + wide[i] * [255, 116, 36][k] * 0.62;
      return (mix(sea, metal, isle[i]) + lamp * (0.55 + noise(x / 38, y / 38) * 0.8)) * q;
    });
  });
  await saveLight("motorfest-light", (i) => isle[i] * (clamp(cut[i] * 0.85) + 0.05) + depth[i] * 0.3 * (1 - isle[i]));
}

/* ------------------------------------------------------------------ run */
const ALL = { fc26, mk1, wwe2k26, gt7, ufc5, gtav, gtavi, spiderman2, sonicfrontiers, motorfest };
fs.mkdirSync(OUT, { recursive: true });
const want = process.argv.slice(2);
for (const [name, draw] of Object.entries(ALL)) {
  if (want.length && !want.includes(name)) continue;
  reseed();
  await draw();
}
