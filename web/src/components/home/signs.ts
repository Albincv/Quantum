/**
 * The light round the games deck: a frame of particles, a little wider than
 * the cards, that re-forms in each game's colour as its card comes to the
 * front (games.tsx, evening/scene.ts).
 *
 * Drawn in a box x -1 to 1, y -1.3 to 1.3, y up: the shape of a card.
 */

export type Pt = [number, number];

export type Sign = {
  slug: string;
  /** The game's colour: its frame, the light on its card and in the section. */
  rgb: [number, number, number];
  paths: Pt[][];
};

/** A card's outline, its corners rounded by `r`. */
function outline(w: number, h: number, r: number, steps = 12): Pt[] {
  const corners: [number, number, number][] = [
    [w - r, h - r, 0],
    [r - w, h - r, 1],
    [r - w, r - h, 2],
    [w - r, r - h, 3],
  ];
  const points = corners.flatMap(([cx, cy, quarter]) =>
    Array.from({ length: steps + 1 }, (_, i): Pt => {
      const a = ((quarter + i / steps) * Math.PI) / 2;
      return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
    }),
  );
  return [...points, points[0]];
}

const FRAME = [outline(1, 1.3, 0.16)];

/** In the order of GAMES (lib/data.ts), by slug. */
export const SIGNS: Sign[] = [
  { slug: "fc26", rgb: [79, 227, 160], paths: FRAME },
  { slug: "mk1", rgb: [255, 107, 61], paths: FRAME },
  { slug: "wwe2k26", rgb: [180, 140, 255], paths: FRAME },
  { slug: "gt7", rgb: [95, 180, 255], paths: FRAME },
  { slug: "ufc5", rgb: [240, 214, 168], paths: FRAME },
  { slug: "gtav", rgb: [255, 184, 96], paths: FRAME },
  { slug: "gtavi", rgb: [255, 126, 182], paths: FRAME },
  { slug: "spiderman2", rgb: [255, 61, 94], paths: FRAME },
  { slug: "sonicfrontiers", rgb: [74, 144, 255], paths: FRAME },
  { slug: "motorfest", rgb: [70, 214, 200], paths: FRAME },
];

/** A game's sign, or the first one for a game without its own. */
export function signFor(slug: string) {
  const i = SIGNS.findIndex((s) => s.slug === slug);
  return { index: Math.max(0, i), sign: SIGNS[Math.max(0, i)] };
}
