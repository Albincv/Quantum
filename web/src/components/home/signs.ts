/**
 * Each game's sign: a line drawing the particles form behind the games deck,
 * and that the front card draws in its corner. Generic pictures of what the
 * game is about (a pitch, a track, a ring), never a game's logo or art.
 *
 * Drawn in a box x -1 to 1, y -1.3 to 1.3, y up: the shape of a card.
 */

export type Pt = [number, number];

export type Sign = {
  slug: string;
  /** The light the stage takes while the game is in front. */
  rgb: [number, number, number];
  paths: Pt[][];
};

const TAU = Math.PI * 2;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** An arc from a0 to a1 (radians, anticlockwise from the right). */
function arc(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n = 32): Pt[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + ((a1 - a0) * i) / n;
    return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry];
  });
}

const circle = (cx: number, cy: number, r: number, n = 48) => arc(cx, cy, r, r, 0, TAU, n);

function rect(x0: number, y0: number, x1: number, y1: number): Pt[] {
  return [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
    [x0, y0],
  ];
}

/** A smooth line through the points (Catmull-Rom). */
function curve(points: Pt[], closed = false, steps = 10): Pt[] {
  const n = points.length;
  const at = (i: number) => (closed ? points[(i + n) % n] : points[Math.max(0, Math.min(n - 1, i))]);
  const out: Pt[] = [];
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(closed ? out[0] : points[n - 1]);
  return out;
}

/** The two edges of a ribbon `half` wide either side of a line. */
function ribbon(line: Pt[], half: number): [Pt[], Pt[]] {
  const left: Pt[] = [];
  const right: Pt[] = [];
  for (let i = 0; i < line.length; i++) {
    const a = line[Math.max(0, i - 1)];
    const b = line[Math.min(line.length - 1, i + 1)];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    left.push([line[i][0] + nx * half, line[i][1] + ny * half]);
    right.push([line[i][0] - nx * half, line[i][1] - ny * half]);
  }
  return [left, right];
}

function spiral(cx: number, cy: number, r0: number, r1: number, turns: number, start: number, dir = 1, n = 60): Pt[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    const a = start + dir * t * turns * TAU;
    const r = r0 + (r1 - r0) * t;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  });
}

function polygon(cx: number, cy: number, r: number, sides: number, turn: number): Pt[] {
  return Array.from({ length: sides + 1 }, (_, i) => {
    const a = turn + (i * TAU) / sides;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  });
}

/* ---------------------------------------------------------------- the signs */

function pitch(): Pt[][] {
  return [
    rect(-0.86, -1.24, 0.86, 1.24),
    [
      [-0.86, 0],
      [0.86, 0],
    ],
    circle(0, 0, 0.26),
    rect(-0.5, 0.86, 0.5, 1.24),
    rect(-0.5, -1.24, 0.5, -0.86),
    rect(-0.22, 1.1, 0.22, 1.24),
    rect(-0.22, -1.24, 0.22, -1.1),
    arc(0, 0.98, 0.22, 0.22, rad(213), rad(327), 14),
    arc(0, -0.98, 0.22, 0.22, rad(33), rad(147), 14),
  ];
}

function versus(): Pt[][] {
  return [
    circle(0, 0, 0.95, 64),
    [
      [-0.34, -1.2],
      [0.3, 1.2],
    ],
    [
      [-0.2, -1.2],
      [0.44, 1.2],
    ],
    [
      [-0.88, 0.48],
      [-0.46, 0],
      [-0.88, -0.48],
    ],
    [
      [0.9, 0.48],
      [0.5, 0],
      [0.9, -0.48],
    ],
  ];
}

function ringRopes(): Pt[][] {
  const far = { x: 0.6, low: 0.12, high: 0.68 };
  const near = { x: 0.98, low: -1.0, high: -0.2 };
  const paths: Pt[][] = [
    [
      [-near.x, near.low],
      [near.x, near.low],
      [far.x, far.low],
      [-far.x, far.low],
      [-near.x, near.low],
    ],
  ];
  for (const s of [-1, 1]) {
    paths.push([
      [s * far.x, far.low],
      [s * far.x, far.high],
    ]);
    paths.push([
      [s * near.x, near.low],
      [s * near.x, near.high],
    ]);
  }
  for (let k = 1; k <= 3; k++) {
    const yf = far.low + ((far.high - far.low) * k) / 3.15;
    const yn = near.low + ((near.high - near.low) * k) / 3.15;
    paths.push([
      [-near.x, yn],
      [-far.x, yf],
      [far.x, yf],
      [near.x, yn],
      [-near.x, yn],
    ]);
  }
  // Two lights over the ring.
  paths.push([
    [-0.18, 1.28],
    [-0.52, 0.86],
  ]);
  paths.push([
    [0.18, 1.28],
    [0.52, 0.86],
  ]);
  return paths;
}

function track(): Pt[][] {
  const line = curve(
    [
      [-0.55, -1.05],
      [0.35, -1.12],
      [0.82, -0.78],
      [0.68, -0.32],
      [0.18, -0.12],
      [0.16, 0.28],
      [0.78, 0.5],
      [0.74, 1.0],
      [0.1, 1.16],
      [-0.46, 0.86],
      [-0.6, 0.3],
      [-0.34, -0.1],
      [-0.82, -0.52],
    ],
    true,
    12,
  );
  const [outer, inner] = ribbon(line, 0.075);
  const paths: Pt[][] = [outer, inner];
  // The start line, across the straight at the bottom.
  const [sx, sy] = line[6];
  paths.push([
    [sx, sy - 0.11],
    [sx, sy + 0.11],
  ]);
  // Kerbs on the outside of the corner after the first straight.
  for (let i = 26; i < 38; i += 3) {
    paths.push([outer[i], outer[i + 1]]);
  }
  return paths;
}

function octagon(): Pt[][] {
  const turn = rad(22.5);
  const outer = polygon(0, 0, 1.0, 8, turn);
  const inner = polygon(0, 0, 0.8, 8, turn);
  const paths: Pt[][] = [outer, inner, circle(0, 0, 0.22, 32)];
  for (let i = 0; i < 8; i++) paths.push([outer[i], inner[i]]);
  return paths;
}

function skyline(): Pt[][] {
  const top: Pt[] = [
    [-1, -0.35],
    [-1, 0.05],
    [-0.82, 0.05],
    [-0.82, 0.38],
    [-0.66, 0.38],
    [-0.66, 0.2],
    [-0.5, 0.2],
    [-0.5, 0.75],
    [-0.42, 0.86],
    [-0.34, 0.75],
    [-0.34, 0.3],
    [-0.16, 0.3],
    [-0.16, 1.0],
    [0, 1.0],
    [0, 0.55],
    [0.14, 0.55],
    [0.14, 0.72],
    [0.3, 0.72],
    [0.3, 0.15],
    [0.46, 0.15],
    [0.46, 0.5],
    [0.62, 0.5],
    [0.62, 0],
    [0.8, 0],
    [0.8, 0.28],
    [1, 0.28],
    [1, -0.35],
  ];
  const road = curve([
    [-1, -0.78],
    [-0.2, -0.62],
    [0.4, -0.72],
    [1, -1.0],
  ]);
  const [a, b] = ribbon(road, 0.05);
  const paths: Pt[][] = [
    top,
    [
      [-1, -0.35],
      [1, -0.35],
    ],
    a,
    b,
  ];
  for (const [x, y] of [
    [-0.12, 0.82],
    [-0.12, 0.64],
    [-0.12, 0.46],
    [0.04, 0.4],
    [0.34, 0.02],
    [0.66, -0.16],
    [-0.46, 0.56],
    [-0.46, 0.38],
  ] as Pt[]) {
    paths.push([
      [x, y],
      [x + 0.08, y],
    ]);
  }
  return paths;
}

function sunset(): Pt[][] {
  const cy = 0.18;
  const r = 0.56;
  const horizon = -0.1;
  const low = Math.asin((horizon - cy) / r);
  const paths: Pt[][] = [
    [
      [-1, horizon],
      [1, horizon],
    ],
    arc(0, cy, r, r, low, Math.PI - low, 40),
  ];
  // Bands across the low half of the sun.
  for (const y of [-0.02, 0.06, 0.14]) {
    const w = Math.sqrt(Math.max(0, r * r - (y - cy) * (y - cy)));
    paths.push([
      [-w, y],
      [w, y],
    ]);
  }
  // Its light on the water.
  [0.62, 0.46, 0.32, 0.2].forEach((w, i) => {
    const y = -0.26 - i * 0.16;
    paths.push([
      [-w, y],
      [w, y],
    ]);
  });
  // Two palms.
  const palm = (base: Pt, crown: Pt, lean: number, size: number) => {
    paths.push(curve([base, [base[0] + lean * 0.4, (base[1] + crown[1]) / 2], crown]));
    for (const [dx, dy] of [
      [-0.42, -0.2],
      [-0.36, 0.2],
      [0.02, 0.32],
      [0.38, 0.16],
      [0.4, -0.22],
    ] as Pt[]) {
      paths.push(
        curve(
          [
            crown,
            [crown[0] + dx * size * 0.55, crown[1] + Math.abs(dy) * size * 0.4 + 0.05 * size],
            [crown[0] + dx * size, crown[1] + dy * size],
          ],
          false,
          8,
        ),
      );
    }
  };
  palm([-0.84, horizon], [-0.6, 0.98], 0.5, 0.62);
  palm([0.9, horizon], [0.72, 0.72], -0.4, 0.5);
  return paths;
}

function web(): Pt[][] {
  const cx = 0;
  const cy = 0.08;
  const spokes = 10;
  const angle = (j: number) => rad(90) + (j * TAU) / spokes;
  const paths: Pt[][] = [];
  for (let j = 0; j < spokes; j++) {
    const a = angle(j);
    paths.push([
      [cx, cy],
      [cx + Math.cos(a) * 1.05, cy + Math.sin(a) * 1.3],
    ]);
  }
  for (const r of [0.2, 0.38, 0.56, 0.74, 0.92]) {
    const ring: Pt[] = [];
    for (let j = 0; j <= spokes; j++) {
      const a = angle(j);
      const b = angle(j + 1);
      ring.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r * 1.22]);
      // Each thread sags toward the middle between two spokes.
      const m = (a + b) / 2;
      if (j < spokes) ring.push([cx + Math.cos(m) * r * 0.9, cy + Math.sin(m) * r * 0.9 * 1.22]);
    }
    paths.push(curve(ring, false, 4));
  }
  return paths;
}

function blade(): Pt[][] {
  return [
    circle(0, 0.04, 0.9, 64),
    [
      [0, 1.26],
      [0.075, 0.96],
      [0.075, -0.4],
      [-0.075, -0.4],
      [-0.075, 0.96],
      [0, 1.26],
    ],
    [
      [0, 0.94],
      [0, -0.32],
    ],
    rect(-0.44, -0.5, 0.44, -0.42),
    [
      [-0.035, -0.5],
      [-0.035, -0.92],
    ],
    [
      [0.035, -0.5],
      [0.035, -0.92],
    ],
    circle(0, -1.0, 0.08, 20),
  ];
}

function staff(): Pt[][] {
  const [a, b] = ribbon(
    [
      [-0.78, -1.22],
      [0.78, 1.22],
    ],
    0.035,
  );
  const paths: Pt[][] = [a, b];
  // Bands near either end.
  for (const t of [0.06, 0.11, 0.89, 0.94]) {
    const x = -0.78 + 1.56 * t;
    const y = -1.22 + 2.44 * t;
    paths.push([
      [x - 0.07, y + 0.045],
      [x + 0.07, y - 0.045],
    ]);
  }
  // Clouds: curls with a trailing wisp.
  const cloud = (cx: number, cy: number, r: number, dir: number) => {
    const curl = spiral(cx, cy, 0.03, r, 1.4, dir > 0 ? 0 : Math.PI, dir);
    const end = curl[curl.length - 1];
    paths.push(curl);
    paths.push(
      curve([end, [end[0] - dir * r * 1.2, end[1] - r * 0.4], [end[0] - dir * r * 2.4, end[1] - r * 0.1]], false, 10),
    );
  };
  cloud(-0.42, 0.56, 0.3, 1);
  cloud(0.48, -0.44, 0.34, -1);
  cloud(0.52, 0.86, 0.18, -1);
  return paths;
}

/** In the order of GAMES (lib/data.ts), by slug. */
export const SIGNS: Sign[] = [
  { slug: "fc26", rgb: [79, 227, 160], paths: pitch() },
  { slug: "mk1", rgb: [255, 107, 61], paths: versus() },
  { slug: "wwe2k26", rgb: [180, 140, 255], paths: ringRopes() },
  { slug: "gt7", rgb: [95, 180, 255], paths: track() },
  { slug: "ufc5", rgb: [230, 235, 255], paths: octagon() },
  { slug: "gtav", rgb: [154, 224, 106], paths: skyline() },
  { slug: "gtavi", rgb: [255, 126, 182], paths: sunset() },
  { slug: "spiderman2", rgb: [255, 61, 94], paths: web() },
  { slug: "eldenring", rgb: [242, 195, 107], paths: blade() },
  { slug: "wukong", rgb: [255, 176, 61], paths: staff() },
];

/** A game's sign, or the first one for a game without its own. */
export function signFor(slug: string) {
  const i = SIGNS.findIndex((s) => s.slug === slug);
  return { index: Math.max(0, i), sign: SIGNS[Math.max(0, i)] };
}

/** An SVG path for a polyline in the sign's box (SVG's y runs down). */
export function svgPath(points: Pt[]) {
  return points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(3)} ${(-y).toFixed(3)}`).join("");
}
