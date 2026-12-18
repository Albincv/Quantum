/**
 * The evening: what the home page's sky and particles should look like at
 * every scroll position, and the shared state the scroll controller and the
 * sections write and the 3D scene reads each frame (outside React, so
 * nothing re-renders).
 */

import { ROOM_SCALE } from "./shapes";

/** The particle shapes, in shader order. The screen is the room's own
 *  screen up close: every point that isn't the screen wall's furniture lies
 *  on it as its picture (see shapes.ts). */
export const STAGE = { room: 0, dust: 1, ring: 2, stars: 3, cup: 4, galaxy: 5, screen: 6 } as const;

export type SkyKey = "hero" | "room" | "games" | "plan" | "members" | "cup" | "visit" | "footer";

type Rgba = [number, number, number, number];

export type SkyStop = {
  stage: number;
  tone: "dusk" | "night";
  /** The page colour. */
  sky: string;
  /** Low light along the bottom of the screen. */
  horizon: Rgba;
  /** Faint light from the top right. */
  zenith: Rgba;
  /** A warm glow low behind the room, through the dusk. */
  sun: Rgba;
  /** The particles' own colour. */
  ink: string;
  /** 0: crisp dots. 1: soft points of light that twinkle. */
  glow: number;
  /** How strongly the particles show. */
  dim: number;
  /** The hour the section stands for, for the scroll clock. */
  hour: number;
};

/**
 * From four in the afternoon to midnight. Each home section carries
 * data-sky="<key>"; the footer is midnight.
 */
export const SKY: Record<SkyKey, SkyStop> = {
  hero: {
    stage: STAGE.screen,
    tone: "dusk",
    sky: "#1d2645",
    horizon: [214, 118, 96, 0.26],
    zenith: [104, 132, 220, 0.3],
    sun: [255, 176, 120, 0.2],
    ink: "#ffd9ad",
    glow: 0,
    dim: 1,
    hour: 16,
  },
  room: {
    stage: STAGE.room,
    tone: "dusk",
    sky: "#19213e",
    horizon: [196, 108, 104, 0.22],
    zenith: [92, 120, 214, 0.26],
    sun: [126, 150, 255, 0.16],
    ink: "#ffd9ad",
    glow: 0,
    dim: 1,
    hour: 17,
  },
  games: {
    stage: STAGE.dust,
    tone: "dusk",
    sky: "#1b1a39",
    horizon: [214, 112, 84, 0.26],
    zenith: [134, 104, 196, 0.24],
    sun: [255, 150, 110, 0.1],
    ink: "#ffd2a8",
    glow: 1,
    dim: 0.8,
    hour: 18,
  },
  plan: {
    stage: STAGE.ring,
    tone: "night",
    sky: "#111833",
    horizon: [96, 62, 128, 0.5],
    zenith: [40, 66, 140, 0.35],
    sun: [96, 62, 128, 0],
    ink: "#dbe5ff",
    glow: 1,
    dim: 1,
    hour: 19,
  },
  members: {
    stage: STAGE.stars,
    tone: "night",
    sky: "#0a0e1d",
    horizon: [38, 48, 104, 0.45],
    zenith: [30, 44, 96, 0.25],
    sun: [96, 62, 128, 0],
    ink: "#d6e0ff",
    glow: 1,
    dim: 0.75,
    hour: 21,
  },
  cup: {
    stage: STAGE.cup,
    tone: "night",
    sky: "#090b16",
    horizon: [150, 92, 36, 0.3],
    zenith: [30, 40, 90, 0.22],
    sun: [96, 62, 128, 0],
    ink: "#dfe6ff",
    glow: 1,
    dim: 1,
    hour: 22,
  },
  visit: {
    stage: STAGE.stars,
    tone: "night",
    sky: "#070910",
    horizon: [30, 42, 86, 0.35],
    zenith: [20, 30, 70, 0.2],
    sun: [96, 62, 128, 0],
    ink: "#d6e0ff",
    glow: 1,
    dim: 0.45,
    hour: 23,
  },
  footer: {
    stage: STAGE.galaxy,
    tone: "night",
    sky: "#04050a",
    horizon: [52, 40, 112, 0.42],
    zenith: [24, 34, 80, 0.2],
    sun: [96, 62, 128, 0],
    ink: "#e2e8ff",
    glow: 1,
    dim: 1,
    hour: 24,
  },
};

/** Where a shape sits: its centre on screen (0–1 from the top left), its
 *  radius as a share of the window's height, how it is turned, and the lens
 *  it is seen through. */
export type Pose = {
  x: number;
  y: number;
  size: number;
  yaw: number;
  pitch: number;
  /** The point of the shape that lands on (x, y), in scene units. */
  cx: number;
  cy: number;
  cz: number;
  /** The lens, from the top of the screen to the bottom (degrees). */
  fov: number;
  /** How far off centre the lens is shifted (-1 to 1 across the screen,
   *  right and up), so a view can sit off centre without the camera turning. */
  sx: number;
  sy: number;
};

/** The lens every shape but the room is seen through (degrees, top to bottom). */
export const FOV = 35;

const RAD = Math.PI / 180;

/** A point in the room, in metres, as scene units (see shapes.ts). */
const at = (x: number, y: number, z: number) => ({ cx: x * ROOM_SCALE, cy: (y - 0.9) * ROOM_SCALE, cz: z * ROOM_SCALE });

/** A view from inside the room, in metres: where the eye is, which way it
 *  looks (yaw 0 faces the screen and turns right as it grows; pitch looks
 *  down as it grows), and how far away the thing it looks at is. */
export type Look = { x: number; y: number; z: number; yaw: number; pitch: number; dist: number };

/** A view, and the lens it is seen through (as in Pose). */
export type Eye = Look & { fov: number; sx: number; sy: number };

/** An eye at (x, y, z) looking at (tx, ty, tz), in metres. */
function look(x: number, y: number, z: number, tx: number, ty: number, tz: number): Look {
  const dx = tx - x;
  const dy = ty - y;
  const dz = tz - z;
  const flat = Math.hypot(dx, dz);
  return { x, y, z, yaw: Math.atan2(dx, -dz), pitch: Math.atan2(-dy, flat), dist: Math.hypot(flat, dy) };
}

/**
 * The walk, from inside the room: standing at its open side behind the sofa
 * (the room as a whole), sitting on the sofa's middle seat facing the
 * screen, then one turn to the right, all the way round: the VR corner from
 * the front of the rug, the seats from in front of the screen and the drinks
 * from the VR corner (each as far back as the room allows, so it fits a
 * phone held upright), and down at the controllers beside the console. `rp`
 * runs 0–5 through them, in the order of the walk's stops (home/room.tsx).
 */
const WALK: Look[] = (() => {
  const stops = [
    look(0, 1.9, 3.3, 0, 0.5, -0.6),
    look(0, 1.12, 1.3, 0, 1.5, -2.05),
    look(0.1, 1.6, -0.5, 2.0, 0.15, -1.05),
    look(0.25, 2.1, -1.95, 0, 0.42, 1.3),
    look(2.2, 1.68, -0.9, -2.6, 0.85, -0.35),
    look(0.15, 1.55, -0.55, 0.3, 0.5, -1.9),
  ];
  // The turn only ever goes on round to the right.
  for (let i = 1; i < stops.length; i++) {
    while (stops[i].yaw < stops[i - 1].yaw - 0.01) stops[i].yaw += 2 * Math.PI;
  }
  return stops;
})();

/** How much wider than the room's lens each stop looks: the sofa, the width
 *  of the room, needs a little more than the room's far wall leaves room for. */
const WIDEN = [1, 1, 1, 1.12, 1, 1];

/** On into the games: the eyes come up from the controllers to the screen,
 *  and the eye goes back up close to it, framed as the hero frames it (a
 *  whole turn on from where the walk began). */
export function exitEye(fov: number, tall: boolean): Eye {
  return { ...heroEye(heroBox(tall), fov, tall), yaw: 2 * Math.PI };
}

/** The room's screen, in metres: its middle and its size. */
export const SCREEN = { x: 0, y: 1.66, z: -2.05, w: 2.4, h: 1.36 } as const;

/** The first stop sees the room whole, from the top of the screen's frame
 *  down to the seats' light (scene.ts SPOTS): both as angles above level,
 *  from its eye. */
const WHOLE = (() => {
  const s = WALK[0];
  const up = (y: number, z: number) => Math.atan2(y - s.y, s.z - z);
  return { top: up(SCREEN.y + SCREEN.h / 2 + 0.1, SCREEN.z), seats: up(0.6, 1.42) };
})();

/** How far the first stop looks down, for the space the walk's card leaves
 *  (lens.sy: the view shifted up above it). Its own angle where that fits;
 *  where it would cut off the top of the screen (a short phone, or a wide
 *  screen's narrow lens), it looks up, but never so far that the seats'
 *  light drops under the card (scene.ts keeps lights 5% clear of it). */
function wholePitch(lens: { fov: number; sy: number }) {
  const t = Math.tan((lens.fov / 2) * RAD);
  const free = 1 - Math.abs(lens.sy);
  const most = Math.atan((free - 0.08) * t) - WHOLE.top;
  const least = Math.atan((0.1 - free) * t) - WHOLE.seats;
  return Math.max(least, Math.min(WALK[0].pitch, most));
}

/** The room's lens for a screen this shape (width over height): about 62°
 *  across, kept between 44° and 80° from top to bottom, so a phone held
 *  upright sees a little more than its own camera would. */
export function lensFor(aspect: number) {
  const v = (2 * Math.atan(Math.tan(31 * RAD) / Math.max(0.2, aspect))) / RAD;
  return Math.max(44, Math.min(80, v));
}

/** Where the hero keeps the screen when the page has no box for it. */
export function heroBox(tall: boolean): Anchor {
  return tall ? { x: 0.5, y: 0.22, w: 0.46, h: 0.44 } : { x: 0.5, y: 0.37, w: 0.8, h: 0.46 };
}

/** The hero: the room's screen up close, filling the box the page keeps for
 *  it (as in Anchor): its height on a tall screen, the whole of it on a wide
 *  one. The lens is shifted to the box, so the screen stays square on. */
export function heroEye(box: Anchor, fov: number, tall: boolean): Eye {
  const t = Math.tan((fov / 2) * RAD);
  const byHeight = SCREEN.h / (2 * box.h * t);
  const byWidth = SCREEN.w / (2 * box.w * t);
  const dist = tall ? byHeight : Math.max(byHeight, byWidth);
  return { x: SCREEN.x, y: SCREEN.y, z: SCREEN.z + dist, yaw: 0, pitch: 0, dist, fov, sx: box.x * 2 - 1, sy: 1 - box.y * 2 };
}

const ease = (t: number) => t * t * (3 - 2 * t);

/** Two views blended, `t` of the way from a to b. */
export function mixEye(a: Eye, b: Eye, t: number): Eye {
  const m = (p: number, q: number) => p + (q - p) * t;
  return {
    x: m(a.x, b.x),
    y: m(a.y, b.y),
    z: m(a.z, b.z),
    yaw: m(a.yaw, b.yaw),
    pitch: m(a.pitch, b.pitch),
    dist: m(a.dist, b.dist),
    fov: m(a.fov, b.fov),
    sx: m(a.sx, b.sx),
    sy: m(a.sy, b.sy),
  };
}

/** The walk's view at `rp` (a fraction glides between two stops), seen
 *  through `lens`. */
export function walkEye(rp: number, lens: { fov: number; sx: number; sy: number }): Eye {
  const c = Math.max(0, Math.min(WALK.length - 1, rp));
  const i = Math.min(WALK.length - 2, Math.floor(c));
  const stop = (k: number) => ({
    ...WALK[k],
    ...(k === 0 ? { pitch: wholePitch(lens) } : null),
    ...lens,
    fov: Math.min(100, lens.fov * WIDEN[k]),
  });
  return mixEye(stop(i), stop(i + 1), ease(c - i));
}

/** A view from inside the room as a pose, turned by (dYaw, dPitch): about
 *  the eye (pivot 0, a turn of the head) or about what it looks at (pivot 1,
 *  the eye moving round it). Its yaw comes back between -π and π, so it
 *  blends into the other shapes' poses the short way round. */
export function fromEye(e: Eye, dYaw = 0, dPitch = 0, pivot = 0): Pose {
  const yaw = e.yaw + dYaw;
  const pitch = e.pitch + dPitch;
  // The way the eye looks, before the turn (a) and after it (b).
  const ax = Math.cos(e.pitch) * Math.sin(e.yaw);
  const ay = -Math.sin(e.pitch);
  const az = -Math.cos(e.pitch) * Math.cos(e.yaw);
  const bx = Math.cos(pitch) * Math.sin(yaw);
  const by = -Math.sin(pitch);
  const bz = -Math.cos(pitch) * Math.cos(yaw);
  const d = e.dist;
  return {
    x: 0.5,
    y: 0.5,
    size: 1 / (2 * d * ROOM_SCALE * Math.tan((e.fov / 2) * RAD)),
    yaw: Math.atan2(Math.sin(yaw), Math.cos(yaw)),
    pitch,
    ...at(e.x + d * (bx + (ax - bx) * pivot), e.y + d * (by + (ay - by) * pivot), e.z + d * (bz + (az - bz) * pivot)),
    fov: e.fov,
    sx: e.sx,
    sy: e.sy,
  };
}

const FLAT = { cx: 0, cy: 0, cz: 0, fov: FOV, sx: 0, sy: 0 };

/* The games sign and the dial face the camera: the sign is read like a
   poster, and the dial's hour buttons sit in the page round it. Sections
   that keep a box for their shape (evening.anchors) move and size these. */
const WIDE: Record<number, Pose> = {
  [STAGE.dust]: { x: 0.5, y: 0.5, size: 0.42, yaw: 0, pitch: 0, ...FLAT },
  [STAGE.ring]: { x: 0.71, y: 0.5, size: 0.32, yaw: 0, pitch: 0, ...FLAT },
  [STAGE.stars]: { x: 0.5, y: 0.5, size: 0.68, yaw: 0.4, pitch: 0.2, ...FLAT },
  [STAGE.cup]: { x: 0.72, y: 0.52, size: 0.4, yaw: 0, pitch: 0.12, ...FLAT },
  [STAGE.galaxy]: { x: 0.5, y: 0.46, size: 0.66, yaw: 0, pitch: 1.08, ...FLAT },
};

const TALL: Record<number, Pose> = {
  [STAGE.dust]: { x: 0.5, y: 0.47, size: 0.3, yaw: 0, pitch: 0, ...FLAT },
  [STAGE.ring]: { x: 0.5, y: 0.25, size: 0.16, yaw: 0, pitch: 0, ...FLAT },
  [STAGE.stars]: { x: 0.5, y: 0.5, size: 0.5, yaw: 0.4, pitch: 0.2, ...FLAT },
  [STAGE.cup]: { x: 0.5, y: 0.27, size: 0.165, yaw: 0, pitch: 0.12, ...FLAT },
  [STAGE.galaxy]: { x: 0.5, y: 0.42, size: 0.42, yaw: 0, pitch: 1.08, ...FLAT },
};

/** Two poses blended, `t` of the way from a to b. Size blends by ratio, so
 *  a zoom keeps an even pace. */
export function mixPose(a: Pose, b: Pose, t: number): Pose {
  const m = (p: number, q: number) => p + (q - p) * t;
  return {
    x: m(a.x, b.x),
    y: m(a.y, b.y),
    size: a.size * Math.pow(b.size / a.size, t),
    yaw: m(a.yaw, b.yaw),
    pitch: m(a.pitch, b.pitch),
    cx: m(a.cx, b.cx),
    cy: m(a.cy, b.cy),
    cz: m(a.cz, b.cz),
    fov: m(a.fov, b.fov),
    sx: m(a.sx, b.sx),
    sy: m(a.sy, b.sy),
  };
}

/** The pose for one of the shapes seen from outside: the games' signs, the
 *  dial, the stars, the cup and the galaxy. */
export function poseFor(stage: number, tall: boolean): Pose {
  return (tall ? TALL : WIDE)[stage];
}

/* ---------------------------------------------------------------- shared state */

export type HourState = 0 | 1 | 2 | 3;
/** Ring hour states, in the shader's numbers. */
export const HOUR = { unknown: 0, taken: 1, past: 2, free: 3 } as const;

/** Where a section wants its shape drawn: the centre of a box in the page
 *  (x as a share of the screen's width, y of its height, where the box is
 *  on screen now) and the box's size, as shares of the screen's height. */
export type Anchor = { x: number; y: number; w: number; h: number };

export const evening = {
  /** The shape the page is on, the next one, and how far the morph has gone (0–1). */
  from: STAGE.room as number,
  to: STAGE.room as number,
  mix: 0,
  /** How far the camera has pulled back from the hero's screen into the
   *  room, as the hero scrolls away (0–1). */
  pull: 0,
  /** The walk: 0 standing behind the sofa, 1–5 its stops. */
  rp: 0,
  /** How far the camera has gone from the walk's last stop up close to the
   *  screen, on the way into the games (0–1). */
  exit: 0,
  /** Where the walk's views are centred, clear of its dock, as a lens shift
   *  (-1 to 1 across the screen, right and up). */
  view: { x: 0, y: 0 },
  /** A drag on the room (evening.tsx): the turn asked for (radians), whether
   *  it is held, the spin it was let go with (radians a second), and when it
   *  was last moved (performance.now()). The scene lets the spin run down,
   *  then turns the room home. */
  turn: { yaw: 0, held: false, spin: 0, at: 0 },
  /** The phone's tilt (use-tilt.ts), as a turn to add to the shape (radians). */
  look: { yaw: 0, pitch: 0 },
  /** The boxes the sections keep for their shapes: the hero's screen (where
   *  it sits while the hero's top layer is pinned), the games' sign, the
   *  dial and the cup. */
  anchors: {
    screen: null as Anchor | null,
    sign: null as Anchor | null,
    ring: null as Anchor | null,
    cup: null as Anchor | null,
  },
  /** The hero's words, which sit on the screen: as the camera pulls back the
   *  scene shrinks them with it and fades them (their transform and opacity
   *  only). */
  words: null as HTMLElement | null,
  /** The last tap on the hero's screen: where (-1 to 1 across the screen,
   *  right and up) and when (performance.now()). */
  ripple: { x: 0, y: 0, at: -1e9 },
  /** The first visit of a session plays the opening in full; any touch,
   *  wheel or key hurries it to its end. */
  intro: false,
  skipIntro: false,
  /** Whether the room's screen is on (0–1). */
  lights: 1,
  /** The games stage's sign (see home/signs.ts): which one, its colour, the
   *  way the swipe that chose it went (1 on to the next, -1 back), and a
   *  count that changes with every choice, so the scene knows to re-form. */
  sign: { index: 0, rgb: [79, 227, 160] as [number, number, number], dir: 1, serial: 0 },
  /** The walk's lights, one a stop (the screen, the VR corner, the seats,
   *  the drinks, the controllers), and how much they show (0–1). The scene
   *  places them, or at the side of the screen to turn to when out of view. */
  spots: [] as (HTMLElement | null)[],
  spotsShow: 0,
  /** A brief brightening of the stars (a new tier in the members section):
   *  set it to 1 and the scene lets it die away. */
  pulse: 0,
  glow: 0,
  dim: 1,
  ink: [255, 217, 173] as [number, number, number],
  /** Tonight's start hours, 16:00 first (see HOUR). */
  hours: new Float32Array(8),
  /** The hours the plan section has chosen, lit on the ring. */
  arc: new Float32Array(8),
  /** The pointer in normalised device coordinates, and whether there is one
   *  on the page (a mouse, or a finger that is down). `snap` asks the scene
   *  to jump rather than glide (a finger landing, or lifting away). */
  pointer: { x: 0, y: 0, seen: false, snap: false },
};

/** Tonight's hours and the planned stretch, for the dial (see HOUR). */
export function writeDial(hours: readonly number[], arc: readonly number[]) {
  for (let i = 0; i < evening.hours.length; i++) {
    evening.hours[i] = hours[i] ?? HOUR.unknown;
    evening.arc[i] = arc[i] ?? 0;
  }
}
