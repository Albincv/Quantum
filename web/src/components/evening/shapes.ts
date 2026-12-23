/**
 * The point clouds the evening morphs between. Every shape has the same
 * number of points, so point i of the room becomes point i of the hours
 * ring, the cup and the galaxy. Each shape is sorted left to right before it
 * is handed over, so a morph sweeps across instead of scrambling.
 *
 * Units: every shape fits roughly inside a unit sphere (the room is scaled
 * down from metres by ROOM_SCALE).
 */

/** Parts of the room the tour can light up. 0 is the shell (walls, floor). */
export const PART = { shell: 0, screen: 1, seats: 2, console: 3, vr: 4, bar: 5 } as const;

/** Metres to scene units: the 6 m room spans about two units. */
export const ROOM_SCALE = 1 / 3.1;

export type Shapes = {
  count: number;
  room: Float32Array;
  dust: Float32Array;
  ring: Float32Array;
  cup: Float32Array;
  galaxy: Float32Array;
  /** The room's screen up close (see screenGrid). */
  screen: Float32Array;
  /** The low sun over the water (see lowSun), and how many points its disc has. */
  sun: Float32Array;
  sunDots: number;
  /** Per point: size, speed, phase, delay (all 0–1). */
  seed: Float32Array;
  /** Per point: room part (0–5), ring hour (0–7, or -1 off the dial), and 1
   *  if it lies on the screen's grid when up close (0 if it stays put). */
  meta: Float32Array;
};

/** Small, fast, seeded random numbers, so the scene is the same on every visit. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rand = () => number;

function gauss(r: Rand) {
  // Box–Muller, one value.
  const u = Math.max(1e-6, r());
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
}

type Cloud = { pos: number[]; tag: number[] };

function push(c: Cloud, x: number, y: number, z: number, tag: number) {
  c.pos.push(x, y, z);
  c.tag.push(tag);
}

/* ---------------------------------------------------------------- room */

/** A wall, floor or panel scanned in rows, like a LiDAR sweep. */
function scanPlane(
  c: Cloud,
  r: Rand,
  n: number,
  tag: number,
  at: (u: number, v: number) => [number, number, number],
  rows: number,
) {
  for (let i = 0; i < n; i++) {
    const row = Math.floor(r() * rows);
    const v = (row + 0.5 + gauss(r) * 0.06) / rows;
    const u = r();
    const [x, y, z] = at(u, v);
    push(c, x, y, z, tag);
  }
}

/** The surface of a box, by face area. Skips the bottom face (it sits on something). */
function box(c: Cloud, r: Rand, n: number, tag: number, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) {
  const w = x1 - x0;
  const h = y1 - y0;
  const d = z1 - z0;
  const faces = [
    { a: w * d, f: (u: number, v: number) => [x0 + u * w, y1, z0 + v * d] }, // top
    { a: w * h, f: (u: number, v: number) => [x0 + u * w, y0 + v * h, z1] }, // front
    { a: w * h, f: (u: number, v: number) => [x0 + u * w, y0 + v * h, z0] }, // back
    { a: d * h, f: (u: number, v: number) => [x0, y0 + v * h, z0 + u * d] }, // left
    { a: d * h, f: (u: number, v: number) => [x1, y0 + v * h, z0 + u * d] }, // right
  ];
  const total = faces.reduce((s, f) => s + f.a, 0);
  for (let i = 0; i < n; i++) {
    let pick = r() * total;
    let face = faces[0];
    for (const f of faces) {
      if (pick < f.a) {
        face = f;
        break;
      }
      pick -= f.a;
    }
    const [x, y, z] = face.f(r(), r());
    push(c, x, y, z, tag);
  }
}

/** The upper surface of a squashed sphere: a bean bag. */
function beanBag(c: Cloud, r: Rand, n: number, tag: number, cx: number, cz: number, rx: number, ry: number, rz: number) {
  for (let i = 0; i < n; i++) {
    const t = 2 * Math.PI * r();
    const yv = r() * 1.15 - 0.15;
    const ring = Math.sqrt(Math.max(0, 1 - yv * yv));
    const slump = 1 + 0.18 * (1 - yv);
    push(c, cx + Math.cos(t) * ring * rx * slump, Math.max(0.02, ry + yv * ry), cz + Math.sin(t) * ring * rz * slump, tag);
  }
}

/**
 * A game controller lying flat, seen from above (x across, z toward the room):
 * a body across, and two grips reaching back and splaying a little outward.
 */
function insideController(x: number, z: number) {
  const ex = x / 0.075;
  const ez = (z + 0.005) / 0.03;
  if (ex * ex + ez * ez <= 1) return true;
  const side = x < 0 ? -1 : 1;
  const ax = side * 0.045;
  const dx = side * 0.017;
  const dz = 0.058;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + z * dz) / (dx * dx + dz * dz)));
  const px = ax + dx * t - x;
  const pz = dz * t - z;
  return px * px + pz * pz <= 0.022 * 0.022;
}

function controller(c: Cloud, r: Rand, n: number, tag: number, cx: number, y: number, cz: number) {
  let left = n;
  while (left > 0) {
    const x = (r() * 2 - 1) * 0.088;
    const z = -0.04 + r() * 0.125;
    if (!insideController(x, z)) continue;
    push(c, cx + x, y + r() * 0.015, cz + z, tag);
    left--;
  }
}

function line(c: Cloud, r: Rand, n: number, tag: number, a: number[], b: number[], jitter = 0.006) {
  for (let i = 0; i < n; i++) {
    const t = r();
    push(
      c,
      a[0] + (b[0] - a[0]) * t + gauss(r) * jitter,
      a[1] + (b[1] - a[1]) * t + gauss(r) * jitter,
      a[2] + (b[2] - a[2]) * t + gauss(r) * jitter,
      tag,
    );
  }
}

/**
 * The room, 6 m by 4.2 m, open to the south and east so it can be seen
 * into. The screen wall is north, the drinks counter and fridge on the west
 * wall, the four-seat sofa faces the screen with five bean bags round it,
 * and the VR corner is a marked square with a light at each corner. `stay`
 * is the run of points that stay put when the screen is seen up close.
 */
function room(r: Rand, n: number): Cloud & { stay: [number, number] } {
  const c: Cloud = { pos: [], tag: [] };
  const share = (s: number) => Math.round(n * s);
  const W = 3; // half width (x)
  const D = 2.1; // half depth (z)
  const H = 2.7;

  // Shell: floor, north wall, west wall, sparse, with their edges drawn
  // firmly so the room's box reads before its contents.
  scanPlane(c, r, share(0.06), PART.shell, (u, v) => [-W + u * 2 * W, 0, -D + v * 2 * D], 46);
  scanPlane(c, r, share(0.06), PART.shell, (u, v) => [-W + u * 2 * W, v * H, -D], 40);
  scanPlane(c, r, share(0.05), PART.shell, (u, v) => [-W, v * H, -D + u * 2 * D], 40);
  const rim = (a: number[], b: number[], s: number) => line(c, r, share(s), PART.shell, a, b, 0.006);
  rim([-W, 0, -D], [W, 0, -D], 0.012); // north foot
  rim([-W, 0, -D], [-W, 0, D], 0.009); // west foot
  rim([-W, 0, D], [W, 0, D], 0.01); // open south edge
  rim([W, 0, -D], [W, 0, D], 0.008); // open east edge
  rim([-W, H, -D], [W, H, -D], 0.011); // north top
  rim([-W, H, -D], [-W, H, D], 0.008); // west top
  rim([-W, 0, -D], [-W, H, -D], 0.005); // the corner
  rim([W, 0, -D], [W, H, -D], 0.004);
  rim([-W, 0, D], [-W, H, D], 0.004);
  // The wall air conditioner, high on the north wall.
  box(c, r, share(0.008), PART.shell, 1.1, 2.0, 2.28, 2.56, -D, -D + 0.22);

  // Screen wall: the screen, its backlight, the shelf and the game boxes.
  scanPlane(c, r, share(0.075), PART.screen, (u, v) => [-1.2 + u * 2.4, 0.98 + v * 1.36, -D + 0.05], 54);
  // From the backlight to the controllers, the points stay where they are
  // when the screen is seen up close.
  const stayFrom = c.tag.length;
  for (let i = 0; i < share(0.03); i++) {
    // Backlight: a soft halo just behind the screen's edge.
    const t = r() * 2 * Math.PI;
    const k = 1.06 + Math.abs(gauss(r)) * 0.08;
    const x = Math.max(-1.45, Math.min(1.45, Math.cos(t) * 1.25 * k));
    const y = 1.66 + Math.max(-0.82, Math.min(0.82, Math.sin(t) * 0.74 * k));
    push(c, x, y, -D + 0.02, PART.screen);
  }
  for (const [a, b] of [
    [[-1.2, 0.98], [1.2, 0.98]],
    [[-1.2, 2.34], [1.2, 2.34]],
    [[-1.2, 0.98], [-1.2, 2.34]],
    [[1.2, 0.98], [1.2, 2.34]],
  ]) {
    line(c, r, share(0.005), PART.screen, [a[0], a[1], -D + 0.06], [b[0], b[1], -D + 0.06], 0.004);
  }
  box(c, r, share(0.035), PART.screen, -1.45, 1.45, 0.32, 0.46, -D, -D + 0.38);
  for (let g = 0; g < 7; g++) {
    const x = -1.3 + g * 0.17;
    box(c, r, share(0.0022), PART.screen, x, x + 0.04, 0.46, 0.64, -D + 0.08, -D + 0.24);
  }

  // The console standing on the shelf, and the four controllers laid out two
  // by two beside it.
  box(c, r, share(0.02), PART.console, 0.62, 0.74, 0.46, 0.9, -D + 0.08, -D + 0.32);
  for (const [px, pz] of [[0.12, -D + 0.1], [0.38, -D + 0.1], [0.12, -D + 0.29], [0.38, -D + 0.29]]) {
    controller(c, r, share(0.011), PART.console, px, 0.47, pz);
  }
  const stayTo = c.tag.length;

  // Seats: the four-seat sofa facing the screen, and five bean bags round it.
  // Its four seat and back cushions stand a little apart and their top edges
  // are drawn firmly, so the seats can be counted from across the room.
  const sz0 = 1.0;
  const sz1 = 1.85;
  const back = sz1 - 0.26;
  box(c, r, share(0.016), PART.seats, -1.75, 1.75, 0, 0.18, sz0, sz1);
  for (let s = 0; s < 4; s++) {
    const x0 = -1.75 + s * 0.875 + 0.05;
    const x1 = x0 + 0.875 - 0.1;
    box(c, r, share(0.015), PART.seats, x0, x1, 0.18, 0.44, sz0 + 0.02, back);
    box(c, r, share(0.011), PART.seats, x0, x1, 0.44, 0.98, back, sz1);
    line(c, r, share(0.006), PART.seats, [x0, 0.44, sz0 + 0.02], [x1, 0.44, sz0 + 0.02], 0.004);
    line(c, r, share(0.0045), PART.seats, [x0, 0.98, back], [x1, 0.98, back], 0.004);
  }
  box(c, r, share(0.014), PART.seats, -1.98, -1.75, 0, 0.66, sz0, sz1);
  box(c, r, share(0.014), PART.seats, 1.75, 1.98, 0, 0.66, sz0, sz1);
  const bags: [number, number][] = [
    [-2.25, 1.55],
    [-2.3, 0.55],
    [2.35, 1.6],
    [2.4, 0.65],
    [-1.05, -0.35],
  ];
  for (const [bx, bz] of bags) beanBag(c, r, share(0.016), PART.seats, bx, bz, 0.4, 0.24, 0.38);

  // A rug between the sofa and the screen.
  scanPlane(c, r, share(0.035), PART.shell, (u, v) => [-1.4 + u * 2.8, 0.012, -0.75 + v * 1.55], 26);

  // VR corner: a marked square, a light on each corner post.
  const vx0 = 1.3;
  const vx1 = 2.75;
  const vz0 = -1.75;
  const vz1 = -0.3;
  const edge = share(0.011);
  line(c, r, edge, PART.vr, [vx0, 0.01, vz0], [vx1, 0.01, vz0], 0.008);
  line(c, r, edge, PART.vr, [vx0, 0.01, vz1], [vx1, 0.01, vz1], 0.008);
  line(c, r, edge, PART.vr, [vx0, 0.01, vz0], [vx0, 0.01, vz1], 0.008);
  line(c, r, edge, PART.vr, [vx1, 0.01, vz0], [vx1, 0.01, vz1], 0.008);
  scanPlane(c, r, share(0.02), PART.vr, (u, v) => [vx0 + u * (vx1 - vx0), 0.006, vz0 + v * (vz1 - vz0)], 14);
  for (const [px, pz] of [
    [vx0, vz0],
    [vx1, vz0],
    [vx0, vz1],
    [vx1, vz1],
  ]) {
    line(c, r, share(0.0035), PART.vr, [px, 0, pz], [px, 0.42, pz], 0.01);
    for (let i = 0; i < share(0.0018); i++) push(c, px + gauss(r) * 0.03, 0.44 + gauss(r) * 0.03, pz + gauss(r) * 0.03, PART.vr);
  }

  // Drinks: the counter and the fridge on the west wall, the fridge's shelves lit.
  box(c, r, share(0.045), PART.bar, -W, -W + 0.6, 0, 1.0, -0.55, 0.95);
  box(c, r, share(0.05), PART.bar, -W, -W + 0.68, 0, 1.86, -1.55, -0.85);
  for (let s = 0; s < 5; s++) {
    const y = 0.3 + s * 0.3;
    line(c, r, share(0.0024), PART.bar, [-W + 0.68, y, -1.5], [-W + 0.68, y, -0.9], 0.005);
  }

  // Whatever the rounding left over goes to the floor.
  while (c.tag.length < n) push(c, -W + r() * 2 * W, 0, -D + r() * 2 * D, PART.shell);
  c.pos.length = n * 3;
  c.tag.length = n;

  // Metres to scene units, centred on the room's middle.
  for (let i = 0; i < n; i++) {
    c.pos[i * 3] *= ROOM_SCALE;
    c.pos[i * 3 + 1] = (c.pos[i * 3 + 1] - 0.9) * ROOM_SCALE;
    c.pos[i * 3 + 2] *= ROOM_SCALE;
  }
  return { ...c, stay: [stayFrom, stayTo] };
}

/**
 * The room's screen up close, for the hero. The screen wall's furniture (the
 * screen's frame and backlight, the low unit, the games, the console and the
 * controllers) stays where it stands; every other point of the room lies on
 * an even grid across the screen, its picture. The grid's cells are dealt
 * out in the room's own left-to-right order, so as the camera pulls back
 * each point flies to its own side of the room.
 *
 * `room` is the room, sorted; `stay` marks its points that stay put.
 */
function screenGrid(r: Rand, room: Float32Array, stay: Uint8Array) {
  const n = stay.length;
  let free = 0;
  for (let i = 0; i < n; i++) if (!stay[i]) free++;
  // Columns and rows in the screen's proportions. Three or four points share
  // each cell, so its dots are few enough to read as a screen's and bright;
  // the few left over go to cells at random.
  const W = 2.4;
  const H = 1.36;
  const per = free > 14000 ? 4 : 3;
  const want = Math.max(1, Math.floor(free / per));
  const cols = Math.max(1, Math.floor(Math.sqrt((want * W) / H)));
  const rows = Math.max(1, Math.floor(want / cols));
  const cells = cols * rows;
  const grid: Cloud = { pos: [], tag: [] };
  for (let k = 0; k < free; k++) {
    const cell = k < cells * per ? Math.floor(k / per) : Math.floor(r() * cells);
    const x = -W / 2 + ((cell % cols) + 0.5) * (W / cols);
    const y = 0.98 + (Math.floor(cell / cols) + 0.5) * (H / rows);
    push(grid, x * ROOM_SCALE, (y - 0.9) * ROOM_SCALE, (-2.1 + 0.056) * ROOM_SCALE, 0);
  }
  const dealt = sorted(grid, (x, y) => x + y * 0.3).pos;
  const out = new Float32Array(n * 3);
  let k = 0;
  for (let i = 0; i < n; i++) {
    const from = stay[i] ? room : dealt;
    const j = stay[i] ? i : k++;
    out[i * 3] = from[j * 3];
    out[i * 3 + 1] = from[j * 3 + 1];
    out[i * 3 + 2] = from[j * 3 + 2];
  }
  return out;
}

/* ---------------------------------------------------------------- others */

/** Loose dust in the late light, and later the stars: a deep, wide field. */
function dust(r: Rand, n: number): Cloud {
  const c: Cloud = { pos: [], tag: [] };
  for (let i = 0; i < n; i++) {
    // A few soft clusters, so the field has weather in it.
    const cluster = r() < 0.35;
    if (cluster) {
      const k = Math.floor(r() * 5);
      const cx = [-1.1, 0.9, -0.2, 1.4, -1.5][k];
      const cy = [0.5, -0.4, 0.1, 0.6, -0.6][k];
      push(c, cx + gauss(r) * 0.35, cy + gauss(r) * 0.25, gauss(r) * 0.5, -1);
    } else {
      push(c, (r() * 2 - 1) * 1.9, (r() * 2 - 1) * 1.1, (r() * 2 - 1) * 1.2, -1);
    }
  }
  return c;
}

/**
 * Tonight as a dial: eight arcs, one for each start hour from 16:00, running
 * clockwise from the top. A ring of minute ticks sits inside, and a little
 * light drifts round the outside.
 */
export const RING_HOURS = 8;
export const RING_RADIUS = 1;
/** The angle at the middle of hour i (0 = 16:00), clockwise from the top. */
export function ringAngle(i: number) {
  const seg = (2 * Math.PI) / RING_HOURS;
  return Math.PI / 2 - (i + 0.5) * seg;
}

function ring(r: Rand, n: number): Cloud {
  const c: Cloud = { pos: [], tag: [] };
  const seg = (2 * Math.PI) / RING_HOURS;
  const gap = 0.07;
  for (let i = 0; i < n; i++) {
    const roll = r();
    if (roll < 0.78) {
      const hour = Math.floor(r() * RING_HOURS);
      const start = Math.PI / 2 - hour * seg - gap / 2;
      const a = start - r() * (seg - gap);
      const rad = RING_RADIUS + gauss(r) * 0.028;
      // In the x–y plane (facing the camera before the pose tilts it).
      push(c, Math.cos(a) * rad, Math.sin(a) * rad, gauss(r) * 0.03, hour);
    } else if (roll < 0.9) {
      // Ticks: four to an hour.
      const tick = Math.floor(r() * RING_HOURS * 4);
      const a = Math.PI / 2 - tick * (seg / 4);
      const rad = 0.84 + r() * (tick % 4 === 0 ? 0.08 : 0.04);
      push(c, Math.cos(a) * rad, Math.sin(a) * rad, gauss(r) * 0.01, -1);
    } else {
      const a = r() * 2 * Math.PI;
      const rad = 1.12 + Math.abs(gauss(r)) * 0.22;
      push(c, Math.cos(a) * rad, Math.sin(a) * rad, gauss(r) * 0.12, -1);
    }
  }
  return c;
}

/** The cup: a turned trophy with two handles, on a stepped plinth. */
function cup(r: Rand, n: number): Cloud {
  const c: Cloud = { pos: [], tag: [] };
  // Radius at height y (y runs -1 to 0.95).
  const radius = (y: number) => {
    if (y < -0.86) return 0.52;
    if (y < -0.76) return 0.4;
    if (y < -0.2) {
      const t = (y + 0.76) / 0.56;
      const knot = Math.exp(-Math.pow((t - 0.45) / 0.12, 2)) * 0.07;
      return 0.1 + t * 0.03 + knot;
    }
    const t = Math.min(1, (y + 0.2) / 1.05);
    return 0.13 + 0.5 * Math.sqrt(t) - 0.04 * t;
  };
  const rMax = 0.6;
  const handles = Math.round(n * 0.12);
  const rim = Math.round(n * 0.06);
  let made = 0;
  while (made < n - handles - rim) {
    const y = -1 + r() * 1.95;
    const rad = radius(y);
    if (r() > rad / rMax) continue;
    const a = r() * 2 * Math.PI;
    push(c, Math.cos(a) * rad, y, Math.sin(a) * rad, -1);
    made++;
  }
  for (let i = 0; i < rim; i++) {
    const a = r() * 2 * Math.PI;
    const rad = radius(0.85) + gauss(r) * 0.006;
    push(c, Math.cos(a) * rad, 0.85 + gauss(r) * 0.006, Math.sin(a) * rad, -1);
  }
  for (let i = 0; i < handles; i++) {
    const side = r() < 0.5 ? -1 : 1;
    const t = -Math.PI / 2 + r() * Math.PI;
    const tube = 0.035;
    const q = r() * 2 * Math.PI;
    const R = 0.26;
    const cx = side * (0.56 + Math.cos(t) * R);
    const cy = 0.4 + Math.sin(t) * R * 1.1;
    push(c, cx + Math.cos(q) * tube * side, cy + Math.sin(q) * tube, Math.sin(q + 1) * tube, -1);
  }
  return c;
}

/** Where the water's edge crosses the sun, in the sun's own units (its disc
 *  is 1 in radius, round 0). The shader has the same number. */
export const SUN_LINE = -0.34;

/** How much of the points the sun's disc takes; the rest is its light on the
 *  water. */
const SUN_SHARE = 0.74;

/**
 * The sun, low over the water: a disc of points set the way a sunflower sets
 * its seeds, so they are evenly spaced with no rows, and under it the path
 * its light makes, in broken strokes that lie closer together towards the
 * water's edge. z says which: 0 for the disc, and for the water how far it is
 * from the edge (over 0, up to 1).
 */
function lowSun(r: Rand, n: number): Cloud {
  const c: Cloud = { pos: [], tag: [] };
  const disc = Math.round(n * SUN_SHARE);
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < disc; i++) {
    const rad = Math.sqrt((i + 0.5) / disc);
    push(c, rad * Math.cos(i * golden), rad * Math.sin(i * golden), 0, 0);
  }

  const chord = Math.sqrt(1 - SUN_LINE * SUN_LINE);
  const rows = Math.max(22, Math.round(Math.sqrt(n) / 3.4));
  type Stroke = { x: number; y: number; w: number; d: number };
  const strokes: Stroke[] = [];
  let length = 0;
  for (let i = 0; i < rows; i++) {
    const d = (i + 1) / rows;
    const y = SUN_LINE - 0.035 - 1.02 * Math.pow(d, 1.45);
    // The path narrows from the sun's own width, then opens a little.
    const half = chord * (0.94 - 0.62 * Math.sin(Math.min(1, d * 1.25) * Math.PI * 0.5) + 0.2 * d * d);
    const many = 1 + Math.floor(r() * 3);
    for (let k = 0; k < many; k++) {
      const w = half * (0.25 + 0.75 * r()) * (many === 1 ? 1.5 : 0.8);
      const x = (r() * 2 - 1) * Math.max(0, half - w / 2) * 0.9;
      strokes.push({ x, y, w, d });
      length += w;
    }
  }
  // Points along each stroke, as many as its length asks for.
  const water = n - disc;
  let s = 0;
  let run = 0;
  for (let i = 0; i < water; i++) {
    const along = ((i + 0.5) / water) * length;
    while (s < strokes.length - 1 && run + strokes[s].w < along) run += strokes[s++].w;
    const stroke = strokes[s];
    const t = Math.min(1, (along - run) / stroke.w);
    push(c, stroke.x + (t - 0.5) * stroke.w, stroke.y + gauss(r) * 0.002, Math.max(0.001, stroke.d), 0);
  }
  return c;
}

/** The galaxy: three arms round a warm core, seen from above. */
function galaxy(r: Rand, n: number): Cloud {
  const c: Cloud = { pos: [], tag: [] };
  const arms = 3;
  for (let i = 0; i < n; i++) {
    if (r() < 0.14) {
      push(c, gauss(r) * 0.12, gauss(r) * 0.06, gauss(r) * 0.12, -1);
      continue;
    }
    const rad = Math.pow(r(), 1.5) * 1.05;
    const arm = ((i % arms) / arms) * 2 * Math.PI;
    const spin = rad * 3.4;
    const scatter = (k: number) => Math.pow(r(), 3) * (r() < 0.5 ? -1 : 1) * k * (0.2 + rad);
    const x = Math.cos(arm + spin) * rad + scatter(0.28);
    const z = Math.sin(arm + spin) * rad + scatter(0.28);
    push(c, x, gauss(r) * 0.04 * (1.2 - rad), z, -1);
  }
  return c;
}

/** Room in a packed sort number for each point's index: up to 131,072 points. */
const SLOT = 2 ** 17;
/** Steps the sort key is measured in. */
const LEVELS = 2 ** 20 - 1;

/**
 * Sorts a cloud left to right (with a little height), keeping each point's
 * tag; `order` says where each point came from. Each point's key and index
 * are packed into one number, so the sort is the browser's own numeric sort,
 * with no comparator to call.
 */
function sorted(c: Cloud, key: (x: number, y: number, z: number) => number) {
  const n = c.tag.length;
  const keys = new Float64Array(n);
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < n; i++) {
    const k = key(c.pos[i * 3], c.pos[i * 3 + 1], c.pos[i * 3 + 2]);
    keys[i] = k;
    if (k < lo) lo = k;
    if (k > hi) hi = k;
  }
  const scale = LEVELS / Math.max(1e-9, hi - lo);
  const packed = new Float64Array(n);
  for (let i = 0; i < n; i++) packed[i] = Math.floor((keys[i] - lo) * scale) * SLOT + i;
  packed.sort();

  const pos = new Float32Array(n * 3);
  const tag = new Float32Array(n);
  const order = new Uint32Array(n);
  for (let to = 0; to < n; to++) {
    const from = packed[to] % SLOT;
    pos[to * 3] = c.pos[from * 3];
    pos[to * 3 + 1] = c.pos[from * 3 + 1];
    pos[to * 3 + 2] = c.pos[from * 3 + 2];
    tag[to] = c.tag[from];
    order[to] = from;
  }
  return { pos, tag, order };
}

/**
 * The games' frame of light (see home/signs.ts) as points: a fine line, dust
 * coming off it, thinner the further out, and the rest loose round it. The same `seed` always gives the same points, and they
 * are sorted like the other shapes, so one sign re-forms into the next.
 */
export function signCloud(paths: readonly (readonly (readonly [number, number])[])[], count: number, seed: number) {
  const r = rng(seed);
  const ends: number[] = [];
  const reach: number[] = [];
  let total = 0;
  for (const path of paths) {
    for (let i = 1; i < path.length; i++) {
      const [x0, y0] = path[i - 1];
      const [x1, y1] = path[i];
      const length = Math.hypot(x1 - x0, y1 - y0);
      if (length < 1e-6) continue;
      ends.push(x0, y0, x1, y1);
      total += length;
      reach.push(total);
    }
  }
  const c: Cloud = { pos: [], tag: [] };
  const onLines = reach.length ? Math.round(count * 0.62) : 0;
  for (let k = 0; k < count; k++) {
    if (k < onLines) {
      const at = r() * total;
      let lo = 0;
      let hi = reach.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (reach[mid] < at) lo = mid + 1;
        else hi = mid;
      }
      const from = lo ? reach[lo - 1] : 0;
      const length = reach[lo] - from;
      const t = (at - from) / length;
      const [x0, y0, x1, y1] = [ends[lo * 4], ends[lo * 4 + 1], ends[lo * 4 + 2], ends[lo * 4 + 3]];
      // Two in five make the line; the others have come off it.
      const off = r() < 0.42 ? gauss(r) * 0.004 : -Math.log(1 - r() * 0.98) * 0.045 * (r() < 0.75 ? -1 : 1);
      push(c, x0 + (x1 - x0) * t - ((y1 - y0) / length) * off, y0 + (y1 - y0) * t + ((x1 - x0) / length) * off, gauss(r) * 0.03, -1);
    } else {
      push(c, (r() * 2 - 1) * 1.7, (r() * 2 - 1) * 1.6, (r() * 2 - 1) * 0.9, -1);
    }
  }
  return sorted(c, (x, y) => x + y * 0.3).pos;
}

/** Hands the main thread back to the browser for a moment. */
function breathe() {
  const scheduler = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  if (scheduler?.yield) return scheduler.yield();
  return new Promise<void>((resolve) => setTimeout(resolve, 0));
}

/**
 * Every shape, one after another, letting the browser breathe between them so
 * building the scene is never one long task. Up to SLOT points.
 */
export async function buildShapes(count: number): Promise<Shapes> {
  const r = rng(1600);
  const sweep = (x: number, y: number) => x + y * 0.3;
  const made = room(r, count);
  const roomC = sorted(made, sweep);
  const stay = new Uint8Array(count);
  for (let i = 0; i < count; i++) stay[i] = roomC.order[i] >= made.stay[0] && roomC.order[i] < made.stay[1] ? 1 : 0;
  await breathe();
  // Its own random numbers, so the other shapes come out as they always have.
  const screen = screenGrid(rng(1601), roomC.pos, stay);
  await breathe();
  const sunC = sorted(lowSun(rng(1602), count), sweep);
  await breathe();
  const dustC = sorted(dust(r, count), sweep);
  await breathe();
  const ringC = sorted(ring(r, count), (x, y) => Math.atan2(x, y));
  await breathe();
  const cupC = sorted(cup(r, count), sweep);
  await breathe();
  const galaxyC = sorted(galaxy(r, count), (x, _y, z) => x + z * 0.2);
  await breathe();

  const seed = new Float32Array(count * 4);
  const meta = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    seed[i * 4] = r();
    seed[i * 4 + 1] = r();
    seed[i * 4 + 2] = r();
    seed[i * 4 + 3] = r();
    meta[i * 3] = roomC.tag[i];
    meta[i * 3 + 1] = ringC.tag[i];
    meta[i * 3 + 2] = stay[i] ? 0 : 1;
  }

  return {
    count,
    room: roomC.pos,
    dust: dustC.pos,
    ring: ringC.pos,
    cup: cupC.pos,
    galaxy: galaxyC.pos,
    screen,
    sun: sunC.pos,
    sunDots: Math.round(count * SUN_SHARE),
    seed,
    meta,
  };
}
