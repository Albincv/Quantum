import type { Art } from "./art";
import { along, lengthOf, rounded, type Place, type Plan, type Pt } from "./plan";
import { boutsOf, clamp01, hasScore, pace, type Bout, type Show, type Side, type Timeline } from "./show";
import { paintTrophy, type Look } from "./trophy";

export const LAMP = "#ffb054";
export const LAMP_SOFT = "#ffd39e";
export const FG = "#edf0f5";
export const MUTED = "#a9b1c2";
export const NIGHT = "#06080f";
const INK = "#120c05";

export const easeOut = (t: number) => 1 - Math.pow(1 - clamp01(t), 4);
export const easeInOut = (t: number) => {
  const v = clamp01(t);
  return v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2;
};
/** Past its mark, then back: for things that land. */
export const land = (t: number) => {
  const v = clamp01(t);
  return 1 + 2.4 * Math.pow(v - 1, 3) + 1.4 * Math.pow(v - 1, 2);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/* ---------------------------------------------------------------- small parts */

/** A line of text cut to `max` wide, with an ellipsis where it had to be. */
export function fitted(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (ctx.measureText(`${text.slice(0, mid)}…`).width <= max) lo = mid;
    else hi = mid - 1;
  }
  return `${text.slice(0, lo).trimEnd()}…`;
}

export function pillPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  const r = h / 2;
  ctx.beginPath();
  ctx.moveTo(x - w / 2 + r, y - r);
  ctx.arc(x + w / 2 - r, y, r, -Math.PI / 2, Math.PI / 2);
  ctx.arc(x - w / 2 + r, y, r, Math.PI / 2, (Math.PI * 3) / 2);
  ctx.closePath();
}

export function glow(ctx: CanvasRenderingContext2D, light: CanvasImageSource, x: number, y: number, r: number, alpha: number) {
  if (alpha <= 0.004) return;
  const [was, mode] = [ctx.globalAlpha, ctx.globalCompositeOperation];
  ctx.globalAlpha = was * alpha;
  ctx.globalCompositeOperation = "lighter";
  ctx.drawImage(light, x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = was;
  ctx.globalCompositeOperation = mode;
}

/** A player's face, or a team's two, `r` in radius round (x, y). `out` takes
 *  the colour away (0 to 1); `ring` is the colour of the edge. */
export function paintFace(ctx: CanvasRenderingContext2D, art: Art, side: Side, x: number, y: number, r: number, out: number, ring: string, line: number) {
  const was = ctx.globalAlpha;
  const one = (avatar: string, cx: number, cy: number, rad: number) => {
    ctx.globalAlpha = was;
    ctx.fillStyle = NIGHT;
    ctx.beginPath();
    ctx.arc(cx, cy, rad + line * 1.6, 0, Math.PI * 2);
    ctx.fill();
    const face = art.face(avatar);
    if (face) {
      ctx.globalAlpha = was;
      ctx.drawImage(out >= 1 ? face.dim : face.lit, cx - rad, cy - rad, rad * 2, rad * 2);
      if (out > 0 && out < 1) {
        ctx.globalAlpha = was * out;
        ctx.drawImage(face.dim, cx - rad, cy - rad, rad * 2, rad * 2);
      }
    }
    ctx.globalAlpha = was * (1 - out * 0.55);
    ctx.strokeStyle = ring;
    ctx.lineWidth = line;
    ctx.beginPath();
    ctx.arc(cx, cy, rad + line * 0.5, 0, Math.PI * 2);
    ctx.stroke();
  };
  if (side.avatars.length > 1) {
    const rad = r * 0.76;
    one(side.avatars[1], x + r * 0.44, y + r * 0.1, rad);
    one(side.avatars[0], x - r * 0.44, y - r * 0.1, rad);
  } else one(side.avatars[0], x, y, r);
  ctx.globalAlpha = was;
}

function trace(ctx: CanvasRenderingContext2D, line: Pt[], share = 1) {
  ctx.beginPath();
  ctx.moveTo(line[0].x, line[0].y);
  if (share >= 1) {
    for (let i = 1; i < line.length; i++) ctx.lineTo(line[i].x, line[i].y);
    return;
  }
  let left = lengthOf(line) * share;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    if (left <= d) {
      const t = d ? left / d : 0;
      ctx.lineTo(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
      return;
    }
    ctx.lineTo(b.x, b.y);
    left -= d;
  }
}

/** A stretch of lit line: wide and faint, then thin and bright. */
function litLine(ctx: CanvasRenderingContext2D, line: Pt[], share: number, width: number, alpha: number) {
  const was = ctx.globalAlpha;
  ctx.strokeStyle = LAMP;
  trace(ctx, line, share);
  ctx.globalAlpha = was * alpha * 0.16;
  ctx.lineWidth = width * 5;
  ctx.stroke();
  ctx.globalAlpha = was * alpha;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.globalAlpha = was;
}

const drawn = new WeakMap<Plan, Pt[][][]>();
/** Each match's two lines, corners rounded: [round][match * 2 + side]. */
function linesOf(plan: Plan): Pt[][][] {
  let lines = drawn.get(plan);
  if (!lines) {
    lines = plan.joints.map((round) => round.flatMap((joint) => joint.ways.map((way) => rounded(way, 12 * plan.k))));
    drawn.set(plan, lines);
  }
  return lines;
}

/** Where a seat is on the circle round the cup: `z` runs from -1 behind it to 1 in front. */
export function onRing(plan: Plan, i: number, n: number, clock: number, yaw: number) {
  const even = (i / Math.max(1, n)) * Math.PI * 2 + clock * 0.24 + yaw + Math.PI / 2;
  // Seen from the side the circle is narrow at its ends: spread them there.
  const a = even + 0.16 * Math.sin(even * 2);
  const z = Math.sin(a);
  return { x: plan.cup.x + Math.cos(a) * plan.ring.rx, y: plan.cup.y + plan.cup.h * 0.1 + z * plan.ring.ry, z, r: plan.ring.r * (0.76 + 0.12 * (z + 1)) };
}

/* ---------------------------------------------------------------- the whole stage */

export type Scene = {
  show: Show;
  plan: Plan;
  line: Timeline;
  art: Art;
  /** Where in the timeline we are, in seconds. */
  t: number;
  /** The time on the wall, for what never stops moving. */
  clock: number;
  look: Look;
  /** A side whose way through the cup is picked out. */
  focus?: string | null;
  /** Trophy points, and their size. */
  points: number;
  dot: number;
  /** Seats still free glow when they can be taken. */
  inviting?: boolean;
  /** Seconds since a side took its seat, for one that has just done so. */
  since?: (id: string) => number;
};

/** How brightly the cup lights what is round it: the page paints that light
 *  itself, behind the canvas, where nothing cuts it off. */
export function shineOf({ show, line, t }: Pick<Scene, "show" | "line" | "t">): { fill: number; crown: number } {
  const played = show.rounds.flatMap((round) => round.bouts).filter((bout) => bout.state !== "bye");
  const told = (bout: Bout) => pace(line.beats.find((beat) => beat.bout?.id === bout.id), t);
  const arrive = easeOut(pace(line.beats[0], t) * 1.3);
  return {
    fill:
      show.phase === "open"
        ? (0.1 + 0.9 * (show.sides.length / Math.max(1, show.seats))) * arrive
        : 0.06 + 0.94 * (played.reduce((sum, bout) => sum + easeInOut(told(bout)), 0) / Math.max(1, played.length)),
    crown: pace(line.beats.find((beat) => beat.kind === "crown"), t),
  };
}

export function paintStage(ctx: CanvasRenderingContext2D, scene: Scene) {
  const { show, plan, line, art, t, clock, look, focus } = scene;
  const { k, cup, places } = plan;
  const base = ctx.globalAlpha;
  const A = (a: number) => {
    ctx.globalAlpha = base * clamp01(a);
  };
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const beatOf = (bout: Bout) => line.beats.find((beat) => (bout.state === "bye" ? beat.kind === "byes" : beat.kind === "bout" && beat.bout?.id === bout.id));
  const told = (bout: Bout) => pace(beatOf(bout), t);
  const deal = pace(line.beats.find((beat) => beat.kind === "deal"), t);
  const { fill, crown } = shineOf(scene);
  const settled = t >= line.end - 0.01;


  const lines = show.size ? linesOf(plan) : [];
  const thin = Math.max(1, 1.25 * k);

  /* who is where */
  type Seat = { side: Side; place: Place; level: number; index: number };
  const seats: Seat[] = [];
  if (show.size) {
    for (const bout of show.rounds[0].bouts) {
      if (bout.a) seats.push({ side: bout.a, place: places[0][bout.no * 2], level: 0, index: bout.no * 2 });
      if (bout.b) seats.push({ side: bout.b, place: places[0][bout.no * 2 + 1], level: 0, index: bout.no * 2 + 1 });
    }
  }
  const ofFocus = (side: Side | null) => !focus || side?.id === focus;

  /* the bracket's lines */
  if (show.size) {
    const shown = easeInOut((deal - 0.35) / 0.65);
    for (const round of show.rounds) {
      for (const bout of round.bouts) {
        const own = lines[bout.round];
        for (const s of [0, 1] as const) {
          // An empty place in the first round has no line of its own.
          if (bout.round === 0 && !(s ? bout.b : bout.a)) continue;
          A(shown * (focus ? 0.09 : 0.17));
          ctx.strokeStyle = FG;
          ctx.lineWidth = thin;
          trace(ctx, own[bout.no * 2 + s]);
          ctx.stroke();
        }
      }
    }
    for (const bout of boutsOf(show)) {
      const e = told(bout);
      if (e <= 0 || !bout.winner) continue;
      const s = bout.a?.id === bout.winner ? 0 : 1;
      const side = s ? bout.b : bout.a;
      A(1);
      litLine(ctx, lines[bout.round][bout.no * 2 + s], easeInOut((e - 0.12) / 0.62), thin * 1.25, ofFocus(side) ? (bout.state === "bye" ? 0.55 : 0.95) : 0.16);
    }
    // The way still ahead of the one picked out.
    if (focus) {
      const last = [...boutsOf(show)].reverse().find((bout) => bout.a?.id === focus || bout.b?.id === focus);
      if (last && last.state !== "done") {
        A(0.75);
        ctx.setLineDash([3 * k, 7 * k]);
        ctx.lineDashOffset = -clock * 16;
        ctx.strokeStyle = LAMP_SOFT;
        ctx.lineWidth = thin * 1.2;
        let from = last.no * 2 + (last.b?.id === focus ? 1 : 0);
        for (let r = last.round; r < lines.length; r++) {
          trace(ctx, lines[r][from]);
          ctx.stroke();
          from = from >> 1;
        }
        ctx.setLineDash([]);
      }
    }
  }

  /* before the draw: the circle, its far side first */
  const circle: { side: Side | null; i: number }[] = [];
  if (show.phase === "open") {
    for (let i = 0; i < Math.max(show.seats, show.sides.length); i++) circle.push({ side: show.sides[i] ?? null, i });
  } else if (deal < 1) seats.forEach((seat, i) => circle.push({ side: seat.side, i }));
  const span = line.beats.find((beat) => beat.kind === "deal")?.for ?? 1;
  const inCircle = circle.map(({ side, i }) => {
    const spot = onRing(plan, i, circle.length, clock, look.yaw * 1.4);
    const gone = show.phase === "open" ? 0 : easeInOut((deal * span - i * 0.11) / 0.9);
    const to = seats[i]?.place;
    const x = to ? mix(spot.x, to.x, gone) : spot.x;
    const y = to ? mix(spot.y, to.y, gone) - Math.sin(gone * Math.PI) * 26 * k : spot.y;
    return { side, i, z: spot.z + gone * 2, x, y, r: to ? mix(spot.r, to.r, gone) : spot.r, gone };
  });
  const free = show.sides.length;
  const paintCircle = (front: boolean) => {
    for (const one of inCircle.filter((c) => c.z >= 0 === front).sort((p, q) => p.z - q.z)) {
      const shade = one.gone > 0 ? 1 : 0.5 + 0.25 * (one.z + 1);
      const enter = easeOut(pace(line.beats[0], t) * 2.2 - one.i * 0.11);
      A(enter * shade);
      if (one.side) {
        const fresh = scene.since?.(one.side.id) ?? Infinity;
        if (fresh < 1.6) glow(ctx, art.glow.lamp, one.x, one.y, one.r * (2 + fresh * 2.4), 1 - fresh / 1.6);
        paintFace(ctx, art, one.side, one.x, one.y, one.r * (0.6 + 0.4 * enter) * (fresh < 0.7 ? 0.4 + 0.6 * land(fresh / 0.7) : 1), 0, one.gone > 0 ? LAMP : "rgb(237 240 245 / 0.34)", thin * 1.2);
        if (one.z > 0.1 && one.gone === 0) {
          A(enter * clamp01((one.z - 0.1) * 2.2));
          ctx.font = art.font(Math.max(10.5, 11.5 * Math.min(k, 1.3)), 500);
          ctx.fillStyle = FG;
          ctx.textAlign = "center";
          ctx.textBaseline = "top";
          one.side.names.forEach((name, n) => ctx.fillText(fitted(ctx, name, one.r * 4), one.x, one.y + one.r + 7 * k + n * 14 * k));
        }
      } else {
        // A place nobody has taken yet; the next one to go beckons.
        const next = one.i === free && scene.inviting;
        const beat = next ? 0.5 + 0.5 * Math.sin(clock * 3) : 0;
        if (next) glow(ctx, art.glow.lamp, one.x, one.y, one.r * 2.4, 0.3 + beat * 0.3);
        ctx.fillStyle = "rgb(6 8 15 / 0.45)";
        ctx.strokeStyle = next ? LAMP : "rgb(237 240 245 / 0.42)";
        ctx.lineWidth = thin;
        ctx.setLineDash(next ? [] : [2.5 * k, 5 * k]);
        ctx.beginPath();
        ctx.arc(one.x, one.y, one.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
        if (next) {
          const q = one.r * 0.32;
          ctx.lineWidth = thin * 1.4;
          ctx.beginPath();
          ctx.moveTo(one.x - q, one.y);
          ctx.lineTo(one.x + q, one.y);
          ctx.moveTo(one.x, one.y - q);
          ctx.lineTo(one.x, one.y + q);
          ctx.stroke();
        }
      }
    }
  };
  paintCircle(false);

  /* the winner's moment, behind the cup */
  if (crown > 0) {
    ctx.save();
    ctx.translate(cup.x, cup.y - cup.h * 0.16);
    ctx.rotate(clock * 0.07);
    ctx.globalCompositeOperation = "lighter";
    const far = Math.min(cup.h * 1.35, plan.h * 0.46);
    for (let i = 0; i < 18; i++) {
      const reach = far * (0.8 + 0.3 * Math.sin(i * 2.7 + clock * 0.9)) * easeOut(crown * 1.4);
      const wide = 0.028 + 0.02 * Math.sin(i * 5.1);
      const a = (i / 18) * Math.PI * 2;
      const beam = ctx.createLinearGradient(0, 0, Math.cos(a) * reach, Math.sin(a) * reach);
      beam.addColorStop(0, "rgb(255 176 84 / 0.24)");
      beam.addColorStop(0.55, "rgb(255 176 84 / 0.07)");
      beam.addColorStop(1, "rgb(255 176 84 / 0)");
      A(crown);
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a - wide) * reach, Math.sin(a - wide) * reach);
      ctx.lineTo(Math.cos(a + wide) * reach, Math.sin(a + wide) * reach);
      ctx.fill();
    }
    ctx.restore();
  }

  A(1);
  paintTrophy(ctx, cup, {
    count: scene.points,
    fill,
    blaze: crown,
    look: { yaw: Math.sin(clock * 0.5) * 0.55 + look.yaw + easeInOut(crown) * Math.PI * 2, pitch: look.pitch },
    clock,
    dot: scene.dot,
    alpha: base * (focus ? 0.7 : 1),
  });
  paintCircle(true);

  /* the bracket's places and faces */
  if (show.size) {
    const names = Math.max(plan.least, (plan.levels === 3 ? 12 : 13.5) * (plan.tall ? k : Math.min(k, 1.35)));
    const write = (side: Side, place: Place, level: number, alpha: number, colour: string) => {
      A(alpha);
      ctx.fillStyle = colour;
      ctx.font = art.font(level === plan.levels - 1 && plan.levels > 1 ? names * 1.12 : names, 500, "semi-expanded");
      const step = names * 1.2;
      const n = side.names.length;
      const off = place.r + 7 * k;
      if (plan.tall && level > 0 && level < plan.levels - 1) {
        // Inner places keep the line's way clear: beside the face, on the
        // right above the cup and on the left below it.
        const right = place.half === 0;
        const room = plan.w / 4 - off - 6 * k;
        ctx.textAlign = right ? "left" : "right";
        ctx.textBaseline = "middle";
        const wide = side.avatars.length > 1 ? place.r * 0.22 : 0;
        side.names.forEach((name, i) => ctx.fillText(fitted(ctx, name, room - wide), place.x + (right ? 1 : -1) * (off + wide), place.y + (i - (n - 1) / 2) * step));
        return;
      }
      // On the side its line doesn't come in from.
      const above = plan.tall && (level < plan.levels - 1 || plan.levels === 1 ? place.half === 0 && level < plan.levels - 1 : place.half === 1);
      ctx.textAlign = "center";
      ctx.textBaseline = above ? "alphabetic" : "top";
      const room = level === plan.levels - 1 || (!plan.tall && level === 0) ? Math.min(place.x, plan.w - place.x) * 2 - 4 : plan.tall ? plan.w / (places[0].length / 2) - 8 : 118 * k;
      side.names.forEach((name, i) =>
        ctx.fillText(fitted(ctx, name, room), place.x, above ? place.y - off - (n - 1 - i) * step : place.y + off + i * step),
      );
    };

    /** How far a side is out, having lost its match at this level. */
    const lost = (side: Side, level: number, index: number) => {
      const bout = show.rounds[level]?.bouts[index >> 1];
      if (!bout || !bout.winner || bout.winner === side.id || bout.state !== "done") return 0;
      return easeInOut((told(bout) - 0.3) / 0.5);
    };
    const playing = (side: Side, level: number, index: number) => {
      const bout = show.rounds[level]?.bouts[index >> 1];
      return settled && bout?.state === "live" && (bout.a?.id === side.id || bout.b?.id === side.id);
    };
    const stand = ({ side, place, level, index }: Seat, size = 1) => {
      const out = Math.max(lost(side, level, index), side.absent && settled ? 1 : 0);
      const on = playing(side, level, index);
      const seen = ofFocus(side) ? 1 : 0.24;
      if (on) glow(ctx, art.glow.lamp, place.x, place.y, place.r * 2.5, 0.42 + 0.16 * Math.sin(clock * 3.4));
      A(seen);
      const ring = on || (focus && side.id === focus) ? LAMP : level > 0 && !out ? LAMP : "rgb(237 240 245 / 0.32)";
      paintFace(ctx, art, side, place.x, place.y, place.r * size, out, ring, thin * (on ? 1.8 : 1.2));
      write(side, place, level, seen * (1 - out * 0.5), out ? MUTED : level > 0 || on ? LAMP_SOFT : FG);
    };

    const shown = easeInOut((deal - 0.5) / 0.5);
    // The places further in, waiting for their winners.
    for (let level = 1; level < places.length; level++) {
      for (const [i, place] of places[level].entries()) {
        const taken = show.rounds[level - 1].bouts[i];
        A(shown * (focus ? 0.4 : 0.9) * (taken.winner ? 1 - easeInOut((told(taken) - 0.5) / 0.3) : 1));
        ctx.fillStyle = NIGHT;
        ctx.strokeStyle = "rgb(237 240 245 / 0.26)";
        ctx.lineWidth = thin;
        ctx.beginPath();
        ctx.arc(place.x, place.y, place.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.setLineDash([2 * k, 4.5 * k]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    if (deal >= 1) for (const seat of seats) stand(seat);
    else for (const [i, seat] of seats.entries()) {
      const gone = inCircle[i]?.gone ?? 1;
      write(seat.side, seat.place, 0, clamp01((gone - 0.8) * 5), FG);
    }

    /* the matches told so far: winners on their way, and those who arrived */
    const travelling: (() => void)[] = [];
    for (const bout of boutsOf(show)) {
      const e = told(bout);
      const winner = bout.winner ? (bout.a?.id === bout.winner ? bout.a : bout.b) : null;
      if (!winner || e <= 0.12) continue;
      const s = bout.a?.id === bout.winner ? 0 : 1;
      const way = lines[bout.round][bout.no * 2 + s];
      const go = easeInOut((e - 0.12) / 0.62);
      const from = places[bout.round][bout.no * 2 + s];
      const next = places[bout.round + 1]?.[bout.no];
      if (go >= 1 && next) {
        stand({ side: winner, place: next, level: bout.round + 1, index: bout.no }, 0.86 + 0.14 * land((e - 0.74) / 0.26));
        continue;
      }
      travelling.push(() => {
        const at = along(way, go);
        const end = next ? next.r : Math.min(from.r * 1.34, cup.h * 0.2) * (0.86 + 0.14 * easeOut(crown * 2));
        const lift = next ? 0 : Math.sin(clock * 1.4) * 2.2 * k * crown;
        const r = mix(from.r, end, go);
        glow(ctx, art.glow.lamp, at.x, at.y, r * 3, 0.7);
        A(ofFocus(winner) ? 1 : 0.35);
        paintFace(ctx, art, winner, at.x, at.y + lift, r, 0, next ? LAMP : LAMP_SOFT, thin * (next ? 1.5 : 2.4));
      });
    }

    /* where they meet: the time, "Live", or the score */
    for (const bout of boutsOf(show)) {
      if (bout.state === "bye") continue;
      const joint = plan.joints[bout.round][bout.no];
      const e = told(bout);
      const live = bout.state === "live" && settled;
      const done = bout.state === "done" && e > 0.02;
      const seen = shown * (focus && bout.a?.id !== focus && bout.b?.id !== focus ? 0.25 : 1);
      const size = Math.max(10, 11.5 * Math.min(k, 1.3));
      const label = live ? "Live" : done ? (bout.walkover ? "Walkover" : "") : bout.time || (bout.state === "wait" ? "" : "vs");
      if (!label && !done) continue;
      const pop = done ? 1 + 0.32 * Math.sin(clamp01(e / 0.3) * Math.PI) : 1;
      if (live) {
        // Two sparks running in from either side, over and over.
        for (const s of [0, 1] as const) {
          const way = lines[bout.round][bout.no * 2 + s];
          const reach = bout.round === plan.levels - 1 ? 1 : 0.62;
          for (let n = 0; n < 7; n++) {
            const p = ((clock * 0.75) % 1) - n * 0.028;
            if (p <= 0) continue;
            const at = along(way, p * reach);
            A((1 - n / 7) * (1 - p * 0.35) * seen);
            ctx.fillStyle = n ? LAMP : "#fff3e0";
            ctx.beginPath();
            ctx.arc(at.x, at.y, (2.6 - n * 0.26) * k, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        glow(ctx, art.glow.lamp, joint.x, joint.y, joint.w * (0.95 + 0.25 * Math.sin(clock * 3.4)), 0.75);
      }
      ctx.save();
      ctx.translate(joint.x, joint.y);
      ctx.scale(pop, pop);
      const wide = label === "Walkover" ? joint.w * 1.24 : joint.w;
      const quiet = bout.state === "wait";
      A(seen);
      pillPath(ctx, 0, 0, wide, joint.h);
      ctx.fillStyle = live ? LAMP : NIGHT;
      ctx.fill();
      if (!live) {
        ctx.strokeStyle = done ? "rgb(255 176 84 / 0.5)" : quiet ? "rgb(237 240 245 / 0.12)" : "rgb(237 240 245 / 0.28)";
        ctx.lineWidth = thin * 0.9;
        ctx.stroke();
      }
      ctx.textBaseline = "middle";
      ctx.textAlign = "center";
      const drop = size * 0.06;
      if (done && !bout.walkover && !hasScore(bout)) {
        // Only who won: a tick, and the winner's light says the rest.
        const u = size * 0.4;
        ctx.strokeStyle = LAMP;
        ctx.lineWidth = Math.max(1.4, size * 0.16);
        ctx.lineCap = ctx.lineJoin = "round";
        ctx.beginPath();
        ctx.moveTo(-u, 0);
        ctx.lineTo(-u * 0.25, u * 0.7);
        ctx.lineTo(u, -u * 0.7);
        ctx.stroke();
      } else if (done && !bout.walkover) {
        ctx.font = art.font(size * 1.16, 600, "semi-expanded");
        const gap = size * 0.95;
        const first = bout.winner === bout.a?.id;
        ctx.fillStyle = first ? LAMP : MUTED;
        ctx.fillText(String(bout.scoreA ?? 0), -gap, drop);
        ctx.fillStyle = first ? MUTED : LAMP;
        ctx.fillText(String(bout.scoreB ?? 0), gap, drop);
        ctx.fillStyle = MUTED;
        ctx.fillText("–", 0, drop);
      } else {
        ctx.font = art.font(size, live ? 700 : 500);
        ctx.fillStyle = live ? INK : quiet ? "#8a93a6" : done ? LAMP_SOFT : FG;
        ctx.fillText(label, 0, drop);
      }
      ctx.restore();
    }
    for (const go of travelling) go();
  }

  /* sparks for the champion: one burst, then embers */
  if (crown > 0) {
    ctx.globalCompositeOperation = "lighter";
    const since = Math.max(0, t - (line.beats.find((beat) => beat.kind === "crown")?.at ?? t));
    for (let i = 0; i < 120; i++) {
      const own = (i * 0.61803) % 1;
      const a = i * 2.39996;
      const life = since / (1.1 + own * 1.1);
      if (life < 1) {
        const far = cup.h * (0.2 + ((i * 0.754877) % 1) * 1.05) * easeOut(life);
        A((1 - life) * 0.95);
        ctx.fillStyle = i % 5 === 0 ? "#b8ceff" : i % 2 ? LAMP : LAMP_SOFT;
        const s = (1.4 + own * 1.8) * k;
        ctx.fillRect(cup.x + Math.cos(a) * far, cup.y - cup.h * 0.16 + Math.sin(a) * far * 0.9 + life * life * cup.h * 0.3, s, s);
      }
      if (i < 34) {
        const rise = (clock * (0.09 + own * 0.08) + own) % 1;
        A(crown * Math.sin(rise * Math.PI) * 0.75);
        ctx.fillStyle = i % 2 ? LAMP : LAMP_SOFT;
        const s = (1.1 + own * 1.2) * k;
        ctx.fillRect(cup.x + Math.sin(a + clock * 0.4) * cup.h * (0.2 + own * 0.5), cup.y + cup.h * (0.45 - rise * 1.15), s, s);
      }
    }
    ctx.globalCompositeOperation = "source-over";
  }
  ctx.globalAlpha = base;
}
