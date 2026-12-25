/*
 * The cup itself: the home page's trophy of light (components/evening/shapes.ts
 * has the same outline), small enough to paint without the 3D engine. It fills
 * from the foot up as the matches are played.
 */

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

/** The outline's radius at height y, which runs from -1 to 0.95. */
function radius(y: number) {
  if (y < -0.86) return 0.52;
  if (y < -0.76) return 0.4;
  if (y < -0.2) {
    const t = (y + 0.76) / 0.56;
    return 0.1 + t * 0.03 + Math.exp(-(((t - 0.45) / 0.12) ** 2)) * 0.07;
  }
  const t = Math.min(1, (y + 0.2) / 1.05);
  return 0.13 + 0.5 * Math.sqrt(t) - 0.04 * t;
}

const clouds = new Map<number, Float32Array>();

/** x, y, z and a number of its own (0 to 1) for each point. */
function cloud(count: number): Float32Array {
  const made = clouds.get(count);
  if (made) return made;
  const r = rng(26);
  const out = new Float32Array(count * 4);
  let n = 0;
  const put = (x: number, y: number, z: number) => {
    out.set([x, y, z, r()], n * 4);
    n++;
  };
  const rim = Math.round(count * 0.085);
  const handles = Math.round(count * 0.13);
  for (let i = 0; i < rim; i++) {
    const a = r() * 2 * Math.PI;
    const rad = radius(0.85) + (r() - 0.5) * 0.014;
    put(Math.cos(a) * rad, 0.85 + (r() - 0.5) * 0.014, Math.sin(a) * rad);
  }
  for (let i = 0; i < handles; i++) {
    const side = i % 2 ? 1 : -1;
    const t = -Math.PI / 2 + r() * Math.PI;
    const q = r() * 2 * Math.PI;
    const R = 0.26 + Math.cos(q) * 0.034;
    put(side * (0.56 + Math.cos(t) * R), 0.4 + Math.sin(t) * R * 1.1, Math.sin(q) * 0.034);
  }
  while (n < count) {
    const y = -1 + r() * 1.95;
    const rad = radius(y);
    if (r() > rad / 0.6) continue;
    const a = r() * 2 * Math.PI;
    put(Math.cos(a) * rad, y, Math.sin(a) * rad);
  }
  clouds.set(count, out);
  return out;
}

const LAMP = ["#a5622a", "#ffb054", "#ffd9a6"];
const DARK = ["#26304a", "#46536f"];
// Points waiting to be painted, by colour, kept from frame to frame.
const heaps: number[][] = [[], [], [], [], []];

export type Look = { yaw: number; pitch: number };

/**
 * Paints the trophy `h` tall round (x, y). `fill` is how much of it is lit;
 * `blaze` (0 to 1) is the winner's moment.
 */
export function paintTrophy(
  ctx: CanvasRenderingContext2D,
  { x, y, h }: { x: number; y: number; h: number },
  { count, fill, blaze, look, clock, dot, alpha = 1 }: { count: number; fill: number; blaze: number; look: Look; clock: number; dot: number; alpha?: number },
) {
  const pts = cloud(count);
  const s = h / 1.95;
  const [cy, sy] = [Math.cos(look.yaw), Math.sin(look.yaw)];
  const [cp, sp] = [Math.cos(0.12 + look.pitch), Math.sin(0.12 + look.pitch)];
  for (const heap of heaps) heap.length = 0;
  for (let i = 0; i < pts.length; i += 4) {
    const px = pts[i];
    const py = pts[i + 1];
    const pz = pts[i + 2];
    const own = pts[i + 3];
    const rx = px * cy + pz * sy;
    const rz = pz * cy - px * sy;
    const ry = py * cp - rz * sp;
    const near = rz * cp + py * sp;
    const deep = 1 / (1 - near * 0.16);
    // The light's edge is a little rough, and climbs like something poured.
    const lit = (py + 1) / 1.95 < fill * 1.04 - 0.02 + (own - 0.5) * 0.05 + Math.sin(px * 5 + clock * 1.6) * 0.008;
    const spark = lit && (own * 97 + clock * 0.55) % 1 < 0.035 + blaze * 0.12;
    const heap = lit ? (spark ? 2 : near > -0.12 ? 1 : 0) : near > 0 ? 4 : 3;
    heaps[heap].push(x + rx * s * deep, y - (ry + 0.025) * s * deep, dot * (spark ? 1.5 : near > 0 ? 1.08 : 0.86));
  }
  const paint = (heap: number[], colour: string, a: number) => {
    ctx.globalAlpha = a * alpha;
    ctx.fillStyle = colour;
    for (let i = 0; i < heap.length; i += 3) ctx.fillRect(heap[i] - heap[i + 2] / 2, heap[i + 1] - heap[i + 2] / 2, heap[i + 2], heap[i + 2]);
  };
  paint(heaps[3], DARK[0], 0.75);
  paint(heaps[4], DARK[1], 0.85);
  paint(heaps[0], LAMP[0], 0.8);
  paint(heaps[1], LAMP[1], 0.95);
  paint(heaps[2], LAMP[2], 1);
  ctx.globalAlpha = 1;
}
