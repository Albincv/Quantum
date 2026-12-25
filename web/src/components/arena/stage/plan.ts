/*
 * Where everything stands. The two halves of the draw come in from opposite
 * edges and meet at the cup: from above and below on a tall screen, from the
 * left and the right on a wide one. Every length is in the box's own units
 * (CSS pixels on the page).
 */

export type Pt = { x: number; y: number };
/** A place in the bracket: level 0 is the first round's, the last a finalist's. */
export type Place = Pt & { r: number; half: 0 | 1 };
/** Where two lines meet and the match is played; `ways` lead from each of its
 *  sides, through it, to the winner's next place. */
export type Joint = Pt & { ways: [Pt[], Pt[]]; w: number; h: number };
export type Plan = {
  w: number;
  h: number;
  tall: boolean;
  /** The size of things, 1 on a phone. */
  k: number;
  levels: number;
  /** The least a name may be. */
  least: number;
  places: Place[][];
  joints: Joint[][];
  /** The trophy: its middle and its height. */
  cup: Pt & { h: number };
  /** The players' circle round it before the draw. */
  ring: { rx: number; ry: number; r: number };
};

/** Places' radii by level, for 2, 4 and 8 in the draw. */
const TALL_R: Record<number, number[]> = { 1: [44], 2: [34, 33], 3: [24, 21, 30] };
/** Larger faces and shorter lines, for the stories: seen small, and never touched. */
const STORY_R: Record<number, number[]> = { 1: [52], 2: [42, 44], 3: [30, 26, 42] };
const WIDE_R: Record<number, number[]> = { 1: [66], 2: [42, 50], 3: [28, 28, 42] };
/** The trophy's half width, handles and all, as a share of its height. */
const HALF = 0.46;

/** The finalists always stand either side of the cup, level with its bowl.
 *  On a tall screen the last line turns outwards, over the cup or under it. */
export function planOf(levels: number, teams: boolean, w: number, h: number, story = false): Plan {
  const tall = w < 720 || h > w;
  const L = Math.max(1, levels);
  const base = (story ? STORY_R : tall ? TALL_R : WIDE_R)[L];
  const rows = 2 ** (L - 1);
  const pillAt = (k: number) => ({ w: 58 * Math.min(k, 1.25), h: 24 * Math.min(k, 1.25) });
  const spread = (n: number, i: number, span: number) => ((i + 0.5) * span) / n;

  const places: Place[][] = [];
  const joints: Joint[][] = [];
  let k: number;
  let cup: Plan["cup"];

  if (tall) {
    const outer = L === 1 ? 0 : (teams ? 40 : 26) + (story ? 4 : 0);
    const gap = story && L === 3 ? 38 : 46;
    const rim = base.slice(0, L - 1).reduce((sum, r) => sum + 2 * r + gap, outer);
    k = Math.max(0.78, Math.min(1.9, h / (2 * rim + [330, 330, 306][L - 1]), w / (L === 3 ? (story ? 392 : 372) : 330)));
    const r = base.map((v) => v * k);
    const pill = pillAt(k);
    const wing = r[L - 1] + (L === 3 ? 12 : 16) * k;
    // Room left over goes to the cup first, then between the rounds.
    const most = levels ? (w - 2 * (wing + r[L - 1] + 5 * k)) / (2 * HALF) : w * 0.7;
    let g = gap * k;
    const zone = () => h - 2 * (outer * k + r.slice(0, L - 1).reduce((sum, v) => sum + 2 * v + g, 0));
    const wants = most + pill.h + 26 * k;
    if (L > 1 && zone() > wants) g = Math.min(g * 1.5, g + (zone() - wants) / (2 * (L - 1)));
    const cupH = Math.min(most, zone() - (levels ? pill.h + 22 * k : 60));
    cup = { x: w / 2, y: h / 2 - (levels ? pill.h / 2 : 14), h: cupH };
    const bowl = { x: cup.x, y: cup.y - cupH * 0.16 };

    let d = outer * k + r[0];
    const depth: number[] = [];
    for (let l = 0; l < L - 1; l++) {
      depth.push(d);
      const n = rows / 2 ** l;
      places.push(([0, 1] as const).flatMap((half) => Array.from({ length: n }, (_, i) => ({ x: spread(n, i, w), y: half ? h - depth[l] : depth[l], r: r[l], half }))));
      d += r[l] + g + (r[l + 1] ?? 0);
    }
    places.push([
      { x: wing, y: bowl.y, r: r[L - 1], half: 0 },
      { x: w - wing, y: bowl.y, r: r[L - 1], half: 1 },
    ]);
    for (let l = 0; l < L - 1; l++) {
      joints.push(
        places[l + 1].map((next, i) => {
          const from = [places[l][i * 2], places[l][i * 2 + 1]];
          const flip = (v: number) => (next.half ? h - v : v);
          const last = l === L - 2;
          const j = { x: last ? w / 2 : next.x, y: flip(depth[l] + r[l] + g * (last ? 0.46 : 0.5)) };
          const over = flip(depth[l] + r[l] + g * 0.46 + pill.h / 2 + 11 * k);
          const on = last ? [{ x: j.x, y: over }, { x: next.x, y: over }, next] : [next];
          const way = (s: Pt): Pt[] => [s, { x: s.x, y: j.y }, j, ...on];
          return { ...j, ways: [way(from[0]), way(from[1])] as [Pt[], Pt[]], ...pill };
        }),
      );
    }
    joints.push([{ x: cup.x, y: cup.y + cupH / 2 + pill.h / 2 + 5 * k, ways: [[places[L - 1][0], bowl], [places[L - 1][1], bowl]], w: pill.w * 1.1, h: pill.h * 1.08 }]);
  } else {
    const outer = 44;
    const gap = 92;
    const zone = [470, 400, 330][L - 1];
    const need = 2 * (outer + base.reduce((sum, r) => sum + 2 * r, 0) + gap * (L - 1)) + zone;
    // Names hang under the faces, so a row needs room for them.
    k = Math.max(0.6, Math.min(1.5, w / need, h / (rows * (2 * base[0] + (teams ? 48 : 32)))));
    const spare = Math.max(0, w - need * k);
    const g = gap * k + (L > 1 ? (spare * 0.62) / (2 * (L - 1)) : 0);
    const r = base.map((v) => v * k);
    const pill = pillAt(k);
    let d = outer * k + r[0] + (L === 1 ? spare * 0.3 : spare * 0.04);
    const depth: number[] = [];
    for (let l = 0; l < L; l++) {
      depth.push(d);
      const n = rows / 2 ** l;
      places.push(([0, 1] as const).flatMap((half) => Array.from({ length: n }, (_, i) => ({ x: half ? w - depth[l] : depth[l], y: spread(n, i, h), r: r[l], half }))));
      d += r[l] + g + (r[l + 1] ?? 0);
    }
    const inner = depth[L - 1] + r[L - 1];
    const cupH = levels ? Math.min(h * 0.64, (w - 2 * inner - 30 * k) / (2 * HALF)) : h * 0.72;
    cup = { x: w / 2, y: levels ? h / 2 + cupH * 0.16 : h / 2 - 12, h: cupH };
    const bowl = { x: cup.x, y: cup.y - cupH * 0.16 };
    for (let l = 0; l < L - 1; l++) {
      joints.push(
        places[l + 1].map((next, i) => {
          const from = [places[l][i * 2], places[l][i * 2 + 1]];
          const reach = depth[l] + r[l] + g * 0.46;
          const j = { x: next.half ? w - reach : reach, y: next.y };
          const way = (s: Pt): Pt[] => [s, { x: j.x, y: s.y }, j, next];
          return { ...j, ways: [way(from[0]), way(from[1])] as [Pt[], Pt[]], ...pill };
        }),
      );
    }
    joints.push([{ x: cup.x, y: cup.y + cupH / 2 + pill.h * 0.75, ways: [[places[L - 1][0], bowl], [places[L - 1][1], bowl]], w: pill.w * 1.1, h: pill.h * 1.08 }]);
  }

  return {
    w,
    h,
    tall,
    k,
    levels,
    least: story ? 12.4 : 11,
    places,
    joints,
    cup,
    ring: tall ? { rx: Math.min(w * 0.385, 190 * k), ry: Math.min(h * 0.17, 0.26 * w), r: w * 0.066 } : { rx: Math.min(w * 0.34, 430), ry: Math.min(h * 0.2, 120), r: 36 },
  };
}

/** A line with its corners rounded, as points close enough to walk along. */
export function rounded(way: Pt[], radius: number): Pt[] {
  const out: Pt[] = [way[0]];
  for (let i = 1; i < way.length - 1; i++) {
    const [a, b, c] = [way[i - 1], way[i], way[i + 1]];
    const ab = Math.hypot(b.x - a.x, b.y - a.y);
    const bc = Math.hypot(c.x - b.x, c.y - b.y);
    const q = Math.min(radius, ab / 2, bc / 2);
    if (q < 0.5) {
      out.push(b);
      continue;
    }
    const s = { x: b.x + ((a.x - b.x) / ab) * q, y: b.y + ((a.y - b.y) / ab) * q };
    const e = { x: b.x + ((c.x - b.x) / bc) * q, y: b.y + ((c.y - b.y) / bc) * q };
    for (let n = 0; n <= 6; n++) {
      const t = n / 6;
      const u = 1 - t;
      out.push({ x: u * u * s.x + 2 * u * t * b.x + t * t * e.x, y: u * u * s.y + 2 * u * t * b.y + t * t * e.y });
    }
  }
  out.push(way[way.length - 1]);
  return out;
}

export function lengthOf(line: Pt[]): number {
  let sum = 0;
  for (let i = 1; i < line.length; i++) sum += Math.hypot(line[i].x - line[i - 1].x, line[i].y - line[i - 1].y);
  return sum;
}

/** The point `share` (0 to 1) of the way along. */
export function along(line: Pt[], share: number): Pt {
  let left = lengthOf(line) * Math.max(0, Math.min(1, share));
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    if (left <= d) {
      const t = d ? left / d : 0;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
    left -= d;
  }
  return line[line.length - 1];
}
