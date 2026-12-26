import { LOUNGE } from "@/lib/data";
import type { Art } from "./art";
import { easeInOut, easeOut, FG, fitted, glow, LAMP, LAMP_SOFT, land, MUTED, paintFace, paintStage, pillPath } from "./paint";
import { planOf, type Plan } from "./plan";
import { boutName, clamp01, hasScore, liveBout, nameOf, nextBout, scoreLine, tellOf, timelineOf, type Bout, type Show, type Side } from "./show";
import { paintTrophy } from "./trophy";

/*
 * The cup as an Instagram story, 1080 × 1920: ready to post, moving or still.
 * Names are written without "@", which on Instagram would mean somebody
 * else's account; the only handle here is the lounge's own. What matters stays
 * clear of the strips Instagram covers at the top and the bottom.
 */

export const STORY = { w: 1080, h: 1920 };

/** The two shapes Instagram takes: a story, and a post on the profile. */
export type Shape = "story" | "post";
export const SHAPES: Record<Shape, { w: number; h: number }> = { story: STORY, post: { w: 1080, h: 1350 } };

/*
 * A post is the story drawn smaller, whole: from just above the name at the
 * top to just below the handle at the foot, with the night going on past
 * both sides.
 */
const POST = { top: 104, bottom: 1880 };
const POST_SCALE = SHAPES.post.h / (POST.bottom - POST.top);
/** How far the night reaches past each side of the story. */
const BLEED = 180;

export type Story = { id: string; label: string; seconds: number; /** The moment kept as a picture. */ still: number } & (
  | { kind: "open" | "bracket" | "champion" }
  | { kind: "bout"; bout: Bout }
);

export function boutStory(show: Show, bout: Bout): Story {
  const label = bout.state === "live" ? "On now" : boutName(bout.label);
  return { id: `bout-${bout.id}`, label, kind: "bout", bout, seconds: 7, still: 5.4 };
}

/** The stories a cup has to tell just now, the best one first. */
export function storiesOf(show: Show): Story[] {
  if (show.phase === "open") return [{ id: "open", label: show.taking ? "Entries open" : "Players", kind: "open", seconds: 8, still: 6 }];
  const film = timelineOf(show).end;
  const bracket: Story = { id: "bracket", label: "Bracket", kind: "bracket", seconds: film + 3, still: film + 1.6 };
  const live = liveBout(show);
  if (show.champion) {
    const final = show.rounds[show.levels - 1].bouts[0];
    return [{ id: "champion", label: "Champion", kind: "champion", seconds: 8, still: 5.6 }, bracket, boutStory(show, final)];
  }
  if (live) return [{ ...boutStory(show, live) }, bracket];
  const next = nextBout(show);
  return next ? [bracket, { ...boutStory(show, next), label: "Next match" }] : [bracket];
}

const plain = (text: string) => text.replaceAll("@", "");

/* ---------------------------------------------------------------- the night behind it */

const STARS = Array.from({ length: 120 }, (_, i) => {
  const own = (i * 0.754877) % 1;
  return { x: ((i * 0.61803) % 1) * (STORY.w + BLEED * 2) - BLEED, y: ((i * 0.56984 + 0.13) % 1) * STORY.h * 0.86, own };
});

function night(ctx: CanvasRenderingContext2D, art: Art, t: number, warm: number, at: number) {
  const sky = ctx.createLinearGradient(0, 0, 0, STORY.h);
  sky.addColorStop(0, "#04060c");
  sky.addColorStop(0.5, "#070b17");
  sky.addColorStop(0.82, "#0d1730");
  sky.addColorStop(1, "#16264c");
  ctx.fillStyle = sky;
  ctx.fillRect(-BLEED, 0, STORY.w + BLEED * 2, STORY.h);
  for (const star of STARS) {
    ctx.globalAlpha = 0.12 + 0.4 * star.own * (0.6 + 0.4 * Math.sin(t * (0.8 + star.own) + star.own * 40));
    ctx.fillStyle = "#cfdcff";
    const s = 1.6 + star.own * 2.2;
    ctx.fillRect(star.x, star.y, s, s);
  }
  ctx.globalAlpha = 1;
  glow(ctx, art.glow.screen, 160, 1980, 900, 0.34);
  glow(ctx, art.glow.lamp, 540, at, 1080, 0.12 + warm * 0.5);
}

function brand(ctx: CanvasRenderingContext2D, art: Art, y: number) {
  const word = "Quantum Galaxy";
  ctx.font = art.font(36, 600, "expanded");
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const wide = ctx.measureText(word).width;
  const mark = 68;
  const x = (STORY.w - wide - mark - 18) / 2;
  if (art.mark) ctx.drawImage(art.mark, x, y - mark / 2, mark, mark);
  ctx.fillStyle = FG;
  ctx.fillText(word, x + mark + 18, y + 2);
}

function foot(ctx: CanvasRenderingContext2D, art: Art) {
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = art.font(38, 600, "semi-expanded");
  ctx.fillStyle = FG;
  ctx.fillText(LOUNGE.instagramHandle, STORY.w / 2, 1786);
  ctx.font = art.font(28, 400);
  ctx.fillStyle = MUTED;
  ctx.fillText("Changanassery", STORY.w / 2, 1832);
}

/** The size at which every line fits `max`, no larger than `most`. */
function sizeFor(ctx: CanvasRenderingContext2D, art: Art, lines: string[], max: number, most: number, weight = 300) {
  ctx.font = art.font(100, weight, "expanded");
  const widest = Math.max(1, ...lines.map((line) => ctx.measureText(line).width));
  return Math.min(most, (max / widest) * 100);
}

/** Large type, a line at a time, each rising out of its own edge. */
function headline(ctx: CanvasRenderingContext2D, art: Art, lines: string[], y: number, size: number, p: number, { align = "center", x = STORY.w / 2, colour = FG, weight = 300 }: { align?: CanvasTextAlign; x?: number; colour?: string; weight?: number } = {}) {
  ctx.font = art.font(size, weight, "expanded");
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = colour;
  lines.forEach((line, i) => {
    const e = easeOut(p * 1.35 - i * 0.16);
    if (e <= 0) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, y + i * size * 1.02 - size * 0.95, STORY.w, size * 1.24);
    ctx.clip();
    ctx.fillText(line, x, y + i * size * 1.02 + (1 - e) * size * 1.1);
    ctx.restore();
  });
}

/** A title on as few lines as let it be large. */
function broken(title: string, lines: number): string[] {
  const words = title.trim().split(/\s+/);
  if (lines <= 1 || words.length === 1) return [words.join(" ")];
  let best: string[] = [title];
  let score = Infinity;
  const split = (from: number, left: number, made: string[]) => {
    if (left === 1 || from === words.length - 1) {
      const all = [...made, words.slice(from).join(" ")];
      const widest = Math.max(...all.map((l) => l.length));
      if (widest < score) {
        score = widest;
        best = all;
      }
      return;
    }
    for (let to = from + 1; to < words.length; to++) split(to, left - 1, [...made, words.slice(from, to).join(" ")]);
  };
  split(0, Math.min(lines, words.length), []);
  return best;
}

function sparks(ctx: CanvasRenderingContext2D, x: number, y: number, since: number, reach: number, count = 170) {
  if (since <= 0) return;
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < count; i++) {
    const own = (i * 0.61803) % 1;
    const life = since / (0.9 + own * 1.3);
    if (life >= 1) continue;
    const a = i * 2.39996;
    const far = reach * (0.15 + ((i * 0.754877) % 1) * 1.05) * easeOut(life);
    ctx.globalAlpha = (1 - life) * 0.95;
    ctx.fillStyle = i % 6 === 0 ? "#b8ceff" : i % 2 ? LAMP : LAMP_SOFT;
    const s = 3 + own * 5;
    ctx.fillRect(x + Math.cos(a) * far, y + Math.sin(a) * far * 0.92 + life * life * reach * 0.32, s, s);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
}

function rays(ctx: CanvasRenderingContext2D, x: number, y: number, reach: number, t: number, alpha: number) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(t * 0.06);
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = alpha;
  for (let i = 0; i < 20; i++) {
    const far = reach * (0.8 + 0.25 * Math.sin(i * 2.7 + t * 0.8));
    const wide = 0.024 + 0.018 * Math.sin(i * 5.1);
    const a = (i / 20) * Math.PI * 2;
    const beam = ctx.createLinearGradient(0, 0, Math.cos(a) * far, Math.sin(a) * far);
    beam.addColorStop(0, "rgb(255 176 84 / 0.24)");
    beam.addColorStop(0.55, "rgb(255 176 84 / 0.08)");
    beam.addColorStop(1, "rgb(255 176 84 / 0)");
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a - wide) * far, Math.sin(a - wide) * far);
    ctx.lineTo(Math.cos(a + wide) * far, Math.sin(a + wide) * far);
    ctx.fill();
  }
  ctx.restore();
}

/* ---------------------------------------------------------------- each story */

const plans = new WeakMap<Show, Map<string, Plan>>();
function planFor(show: Show, key: string, make: () => Plan): Plan {
  let kept = plans.get(show);
  if (!kept) plans.set(show, (kept = new Map()));
  let plan = kept.get(key);
  if (!plan) kept.set(key, (plan = make()));
  return plan;
}

function bracketStory(ctx: CanvasRenderingContext2D, art: Art, show: Show, t: number) {
  const line = timelineOf(show);
  const top = 408;
  const tall = 1322;
  // One of the stage's units in the story's pixels.
  const s = show.levels === 3 ? 2.42 : 2.55;
  const plan = planFor(show, "bracket", () => planOf(show.levels, show.teams, STORY.w / s, tall / s, true));
  const crown = clamp01((t - (line.end - 2)) / 2) * (show.champion ? 1 : 0);
  night(ctx, art, t, show.played / Math.max(1, show.total) * clamp01(t / line.end) * 0.4 + crown * 0.4, top + (plan.cup.y - plan.cup.h * 0.1) * s);
  brand(ctx, art, 172);
  const size = sizeFor(ctx, art, [show.title], 940, 84);
  headline(ctx, art, [show.title], 306, size, t / 0.9);
  const beat = line.beats.findLast((b) => b.at <= t) ?? line.beats[0];
  const since = clamp01((t - beat.at) * 3.4);
  const next = liveBout(show) ?? nextBout(show);
  const said =
    t >= line.end && !show.champion && next
      ? `${next.state === "live" ? "On now" : "Next"}: ${nameOf(next.a)} v ${nameOf(next.b)}`
      : beat.kind === "gather"
        ? show.when
        : plain(tellOf(show, beat)).replace(/\.$/, "");
  ctx.globalAlpha = since;
  ctx.font = art.font(36, 500);
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = beat.kind === "crown" ? LAMP_SOFT : MUTED;
  ctx.fillText(fitted(ctx, said, 940), STORY.w / 2, 374);
  ctx.globalAlpha = 1;
  ctx.save();
  ctx.translate(0, top);
  ctx.scale(s, s);
  paintStage(ctx, { show, plan, line, art, t, clock: t + 3, look: { yaw: 0, pitch: 0 }, points: 3600, dot: Math.max(0.9, plan.cup.h * 0.0062) });
  ctx.restore();
  foot(ctx, art);
}

function openStory(ctx: CanvasRenderingContext2D, art: Art, show: Show, t: number) {
  const s = 2.7;
  const plan = planFor(show, "open", () => planOf(0, show.teams, STORY.w / s, 800 / s, true));
  night(ctx, art, t, 0.3 * easeOut(t / 1.6), 1010);
  brand(ctx, art, 172);
  const lines = broken(show.title, 2);
  const size = sizeFor(ctx, art, lines, 940, 150);
  headline(ctx, art, lines, 238 + size * 0.86, size, t / 1.1);
  const under = 238 + size * (0.86 + 1.02 * (lines.length - 1));
  ctx.save();
  ctx.translate(0, under + 60);
  ctx.scale(s, s);
  const count = Math.max(show.seats, show.sides.length);
  paintStage(ctx, { show, plan, line: timelineOf(show), art, t: t * 0.8, clock: t + 2, look: { yaw: 0, pitch: 0 }, points: 3600, dot: 1.05, inviting: show.taking && show.sides.length < count });
  ctx.restore();

  const y = under + 60 + 800;
  const e = easeOut((t - 0.8) / 0.9);
  ctx.globalAlpha = e;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = LAMP_SOFT;
  const when = sizeFor(ctx, art, [show.when], 900, 66, 400);
  ctx.font = art.font(when, 400, "expanded");
  ctx.fillText(show.when, STORY.w / 2, y + 70);
  ctx.font = art.font(38, 500);
  ctx.fillStyle = FG;
  const left = Math.max(0, show.seats - show.sides.length);
  const word = show.teams ? "team" : "player";
  ctx.fillText(fitted(ctx, [show.entry === "Free" ? "Free entry" : `Entry ${show.entry}`, show.prize].filter(Boolean).join(", "), 920), STORY.w / 2, y + 140);
  ctx.fillStyle = MUTED;
  ctx.fillText(
    !show.taking ? `${show.sides.length} ${word}s in` : show.sides.length === 0 ? `${show.seats} ${word}s, one cup` : left === 0 ? "Every place is taken" : `${left} of ${show.seats} places left`,
    STORY.w / 2,
    y + 196,
  );
  ctx.globalAlpha = 1;
  foot(ctx, art);
}

function championStory(ctx: CanvasRenderingContext2D, art: Art, show: Show, t: number) {
  const who = show.champion as Side;
  const cup = { x: 540, y: 790, h: 860 };
  const bowl = { x: cup.x, y: cup.y - cup.h * 0.17 };
  const fill = easeInOut(t / 1.5);
  const rise = easeInOut((t - 0.9) / 0.9);
  const crown = easeOut((t - 1.7) / 1.1);
  night(ctx, art, t, fill * 0.35 + crown * 0.55, bowl.y);
  brand(ctx, art, 172);
  rays(ctx, bowl.x, bowl.y, 760, t, crown);
  glow(ctx, art.glow.lamp, bowl.x, bowl.y, 620, crown * 0.6);
  paintTrophy(ctx, cup, { count: 9600, fill, blaze: crown, look: { yaw: Math.sin(t * 0.5) * 0.5 + (1 - easeOut(t / 2.4)) * -3.4, pitch: 0 }, clock: t, dot: 3.9 });
  if (rise > 0) {
    const y = bowl.y + (1 - rise) * 620 + Math.sin(t * 1.5) * 7 * crown;
    ctx.globalAlpha = clamp01(rise * 3);
    paintFace(ctx, art, who, bowl.x, y, 178 * (0.7 + 0.3 * land((t - 1.2) / 0.9)), 0, LAMP_SOFT, 9);
    ctx.globalAlpha = 1;
  }
  sparks(ctx, bowl.x, bowl.y, t - 1.72, 760);
  for (let i = 0; i < 46; i++) {
    const own = (i * 0.61803) % 1;
    const up = (t * (0.07 + own * 0.07) + own * 3) % 1;
    ctx.globalAlpha = crown * Math.sin(up * Math.PI) * 0.75;
    ctx.fillStyle = i % 2 ? LAMP : LAMP_SOFT;
    ctx.fillRect(540 + Math.sin(i * 2.4 + t * 0.35) * (180 + own * 360), 1260 - up * 1050, 3 + own * 4, 3 + own * 4);
  }
  ctx.globalAlpha = 1;
  const names = who.names.map((name, i) => (i < who.names.length - 1 ? `${name} &` : name));
  const size = sizeFor(ctx, art, names, 940, names.length > 1 ? 132 : 190);
  const y = names.length > 1 ? 1396 : 1372 + size * 0.4;
  headline(ctx, art, names, y, size, (t - 1.8) / 1);
  const under = y + size * 1.02 * (names.length - 1);
  ctx.globalAlpha = easeOut((t - 2.4) / 0.8);
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = LAMP_SOFT;
  ctx.font = art.font(46, 500, "semi-expanded");
  ctx.fillText(fitted(ctx, `won the ${show.title}`, 960), 540, under + 86);
  const final = show.rounds[show.levels - 1]?.bouts[0];
  if (final) {
    const loser = final.winner === final.a?.id ? final.b : final.a;
    ctx.fillStyle = MUTED;
    ctx.font = art.font(36, 400);
    ctx.fillText(fitted(ctx, final.walkover ? "by walkover in the final" : hasScore(final) ? `${scoreLine(final)} against ${nameOf(loser)} in the final` : `beat ${nameOf(loser)} in the final`, 940), 540, under + 142);
  }
  ctx.globalAlpha = 1;
  foot(ctx, art);
}

function boutStoryPaint(ctx: CanvasRenderingContext2D, art: Art, show: Show, bout: Bout, t: number) {
  const mid = 970;
  const meet = easeOut(t / 0.9);
  const hit = clamp01((t - 0.62) / 0.5);
  const tellAt = bout.state === "done" ? 1.5 : 0.8;
  const told = easeInOut((t - tellAt) / 0.7);
  const live = bout.state === "live";
  night(ctx, art, t, 0.12 + hit * 0.16 + (live ? 0.1 * Math.sin(t * 3.2) : 0), mid);
  brand(ctx, art, 172);
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = MUTED;
  ctx.font = art.font(40, 500);
  ctx.fillText(fitted(ctx, `${boutName(bout.label)}, ${show.title}`, 940), 540, 286);

  // The line between them: light from corner to corner.
  ctx.save();
  ctx.translate(540, mid);
  ctx.rotate(-0.42);
  ctx.globalCompositeOperation = "lighter";
  const reach = 760 * easeOut(hit * 1.3);
  if (reach > 1) {
    for (const [thick, a] of [[150, 0.05], [46, 0.1], [5, 0.95]] as const) {
      const beam = ctx.createLinearGradient(-reach, 0, reach, 0);
      beam.addColorStop(0, "rgb(255 176 84 / 0)");
      beam.addColorStop(0.5, `rgb(255 190 110 / ${a})`);
      beam.addColorStop(1, "rgb(255 176 84 / 0)");
      ctx.fillStyle = beam;
      ctx.fillRect(-reach, -thick / 2, reach * 2, thick);
    }
  }
  ctx.restore();

  const one = (side: Side | null, first: boolean) => {
    const won = Boolean(side && bout.winner === side.id);
    const out = bout.winner && !won ? told : 0;
    const pair = Boolean(side && side.avatars.length > 1);
    const r = (pair ? 178 : 196) * (1 + (won ? 0.08 * told : 0)) * (1 - out * 0.06);
    const x = (first ? (pair ? 276 : 306) : pair ? 804 : 774) + (first ? -1 : 1) * (1 - meet) * 760;
    const y = first ? 560 : 1392;
    if (won) glow(ctx, art.glow.lamp, x, y, r * 2.4, told * 0.75);
    if (side) paintFace(ctx, art, side, x, y, r, out, won ? LAMP : "rgb(237 240 245 / 0.42)", won ? 9 : 5);
    else {
      ctx.strokeStyle = "rgb(237 240 245 / 0.4)";
      ctx.lineWidth = 4;
      ctx.setLineDash([12, 16]);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    const names = side ? side.names : ["To be", "decided"];
    const size = sizeFor(ctx, art, names, names.length > 1 ? 440 : 430, 104);
    ctx.globalAlpha = 1 - out * 0.5;
    const nx = first ? 562 : 518;
    const block = size * 1.02 * (names.length - 1);
    headline(ctx, art, names, y - block / 2 + size * 0.34, size, (t - 0.25) / 0.9, { align: first ? "left" : "right", x: nx, colour: won && told > 0.5 ? LAMP_SOFT : FG });
    ctx.globalAlpha = 1;
  };
  one(bout.a, true);
  one(bout.b, false);
  sparks(ctx, 540, mid, t - 0.62, 620, 120);

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (bout.state === "done" && !bout.walkover && !hasScore(bout)) {
    // Only who won: said on the winner's side of the light.
    const first = bout.winner === bout.a?.id;
    const e = easeOut((t - tellAt) / 0.6);
    ctx.font = art.font(150, 300, "expanded");
    ctx.globalAlpha = e;
    ctx.fillStyle = LAMP;
    ctx.fillText(show.teams ? "Win" : "Wins", first ? 306 : 774, (first ? mid - 104 : mid + 104) + (1 - e) * 40);
    ctx.globalAlpha = 1;
  } else if (bout.state === "done" && !bout.walkover) {
    // Each on its player's side of the light. They count up together, and the
    // winner's lights.
    const counted = (n: number) => String(Math.round(n * clamp01((t - 0.9) / 0.9)));
    const big = 232;
    ctx.globalAlpha = clamp01((t - 0.7) * 4);
    ctx.font = art.font(big, 300, "expanded");
    const first = bout.winner === bout.a?.id;
    const pop = 1 + 0.1 * Math.sin(clamp01((t - tellAt) / 0.4) * Math.PI);
    for (const [n, x, y, won] of [[bout.scoreA ?? 0, 330, mid - 34, first], [bout.scoreB ?? 0, 750, mid + 34, !first]] as const) {
      ctx.save();
      ctx.translate(x, y + 14);
      if (won) ctx.scale(pop, pop);
      ctx.fillStyle = won && told > 0.3 ? LAMP : FG;
      if (!won) ctx.globalAlpha *= 1 - told * 0.45;
      ctx.fillText(counted(n), 0, 0);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  } else {
    const label = live ? "On now" : bout.state === "done" ? "Walkover" : bout.time || "Next";
    ctx.globalAlpha = clamp01((t - 0.7) * 4);
    ctx.font = art.font(live ? 64 : 92, live ? 700 : 400, "expanded");
    const wide = ctx.measureText(label).width;
    if (live) glow(ctx, art.glow.lamp, 540, mid, 420, 0.55 + 0.25 * Math.sin(t * 3.4));
    pillPath(ctx, 540, mid, wide + 110, live ? 128 : 156);
    ctx.fillStyle = live ? LAMP : "#070b17";
    ctx.fill();
    if (!live) {
      ctx.strokeStyle = LAMP;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.fillStyle = live ? "#120c05" : FG;
    ctx.fillText(label, 540, mid + 6);
    ctx.globalAlpha = 1;
  }
  foot(ctx, art);
}

/** One frame of a story, `t` seconds in, on a canvas scaled to its shape: 1080 × 1920, or 1080 × 1350 for a post. */
export function paintStory(ctx: CanvasRenderingContext2D, art: Art, show: Show, story: Story, t: number, shape: Shape = "story") {
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
  if (shape === "post") {
    ctx.translate((SHAPES.post.w - STORY.w * POST_SCALE) / 2, -POST.top * POST_SCALE);
    ctx.scale(POST_SCALE, POST_SCALE);
  }
  if (story.kind === "open") openStory(ctx, art, show, t);
  else if (story.kind === "bracket") bracketStory(ctx, art, show, t);
  else if (story.kind === "champion" && show.champion) championStory(ctx, art, show, t);
  else if (story.kind === "bout") boutStoryPaint(ctx, art, show, story.bout, t);
  ctx.restore();
}

