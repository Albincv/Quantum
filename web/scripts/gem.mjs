// A small ray tracer for one cut stone, seen from above: a convex solid given
// by its facets' planes. Light bends in, bounces off the facets from inside
// and leaves again toward the room, so every facet shows what a real one
// would. Used for the Elite pass (render-passes.mjs).

const rad = (deg) => (deg * Math.PI) / 180;

/** A facet: its slope from flat and its compass direction, through a point `r` out and `z` up. */
const facet = (slope, turn, r, z, down = false) => {
  const s = Math.sin(rad(slope));
  const c = Math.cos(rad(slope)) * (down ? -1 : 1);
  return [s * Math.cos(turn), s * Math.sin(turn), c, s * r + c * z];
};

/** A round brilliant, one unit from its centre to its girdle. */
export function brilliant() {
  const planes = [];
  const table = 0.56;
  const top = Math.tan(rad(34.5)) * (1 - table);
  planes.push([0, 0, 1, top]);
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    planes.push(facet(34.5, a, 1, 0), facet(40.8, a, 1, -0.05, true));
    planes.push(facet(20.5, a + Math.PI / 8, table * Math.cos(Math.PI / 8), top));
  }
  for (let k = 0; k < 16; k++) {
    const a = ((k + 0.5) * Math.PI) / 8;
    planes.push(facet(41.5, a, 0.996, 0), facet(42.2, a, 0.996, -0.05, true));
  }
  for (let k = 0; k < 32; k++) planes.push(facet(90, (k * Math.PI) / 16 + 0.05, 1, 0));
  return planes;
}


/** Turns the stone: about its own axis, then tipped toward the viewer's x and y. */
export function tipped(planes, spin, tipX, tipY) {
  const [cs, ss] = [Math.cos(spin), Math.sin(spin)];
  const [cx, sx] = [Math.cos(tipX), Math.sin(tipX)];
  const [cy, sy] = [Math.cos(tipY), Math.sin(tipY)];
  return planes.map(([x, y, z, d]) => {
    const x1 = x * cs - y * ss;
    const y1 = x * ss + y * cs;
    const y2 = y1 * cx - z * sx;
    const z2 = y1 * sx + z * cx;
    return [x1 * cy + z2 * sy, y2, -x1 * sy + z2 * cy, d];
  });
}

/** The outside reflection leans to blue, as the room it shows does. */
const SHINE = [0.26, 0.42, 0.8];

const fresnel = (cos, n1, n2) => {
  const k = n1 / n2;
  const s2 = k * k * (1 - cos * cos);
  if (s2 >= 1) return 1;
  const ct = Math.sqrt(1 - s2);
  const a = (n1 * cos - n2 * ct) / (n1 * cos + n2 * ct);
  const b = (n1 * ct - n2 * cos) / (n1 * ct + n2 * cos);
  return (a * a + b * b) / 2;
};

/**
 * What the eye sees looking straight down at (x, y): `room(dx, dy, dz)` is
 * how bright the room is that way, `index` how hard the stone bends light and
 * `dye` how fast it takes out red, green and blue. Adds what is seen to `out`
 * and returns whether there is any stone there.
 */
export function look(planes, x, y, room, index, dye, out) {
  // Where the ray goes in: the last of the upward planes it crosses.
  let enter = -1e9;
  let leave = 1e9;
  let front = -1;
  for (let i = 0; i < planes.length; i++) {
    const p = planes[i];
    const dist = p[3] - p[0] * x - p[1] * y - p[2] * 10;
    const along = -p[2];
    if (Math.abs(along) < 1e-9) {
      if (dist < 0) return false;
      continue;
    }
    const t = dist / along;
    if (along < 0) {
      if (t > enter) {
        enter = t;
        front = i;
      }
    } else if (t < leave) leave = t;
  }
  if (enter >= leave) return false;

  const n = planes[front];
  const cos = n[2];
  const r0 = fresnel(cos, 1, index);
  // The outside shine: the room in the facet, as in a mirror.
  const shine = r0 * room(2 * cos * n[0], 2 * cos * n[1], 2 * cos * n[2] - 1);
  for (let c = 0; c < 3; c++) out[c] += shine * SHINE[c];
  let far = 0;
  const k = 1 / index;
  const ct = Math.sqrt(1 - k * k * (1 - cos * cos));
  let dx = (k * cos - ct) * n[0];
  let dy = (k * cos - ct) * n[1];
  let dz = -k + (k * cos - ct) * n[2];
  let px = x;
  let py = y;
  let pz = 10 - enter;
  let left = 1 - r0;
  for (let bounce = 0; bounce < 9 && left > 0.004; bounce++) {
    let t = 1e9;
    let hit = -1;
    for (let i = 0; i < planes.length; i++) {
      const p = planes[i];
      const along = p[0] * dx + p[1] * dy + p[2] * dz;
      if (along < 1e-7) continue;
      const s = (p[3] - p[0] * px - p[1] * py - p[2] * pz) / along;
      if (s > 1e-7 && s < t) {
        t = s;
        hit = i;
      }
    }
    if (hit < 0) break;
    px += dx * t;
    py += dy * t;
    pz += dz * t;
    far += t;
    const p = planes[hit];
    const c = p[0] * dx + p[1] * dy + p[2] * dz;
    const back = fresnel(c, index, 1);
    if (back < 1) {
      const ct2 = Math.sqrt(1 - index * index * (1 - c * c));
      const m = ct2 - index * c;
      const seen = left * (1 - back) * room(index * dx + m * p[0], index * dy + m * p[1], index * dz + m * p[2]);
      if (seen > 0) for (let j = 0; j < 3; j++) out[j] += seen * Math.exp(-dye[j] * far);
    }
    left *= back;
    dx -= 2 * c * p[0];
    dy -= 2 * c * p[1];
    dz -= 2 * c * p[2];
  }
  return true;
}
