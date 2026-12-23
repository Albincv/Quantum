import type { CSSProperties } from "react";
import { cn } from "cn";

/** One line of a poster's title. `size` is in hundredths of the width of the card's words,
 *  chosen so the line runs from edge to edge at that width and weight. */
type Line = { text: string; size: number; width: number; weight: number; track: number };

const line = (text: string, size: number, width: number, weight: number, track = -0.05): Line => ({ text, size, width, weight, track });

/** Each game's title as its poster sets it, all in the site's own typeface: the
 *  names, never the games' logos. */
const TITLES: Record<string, { lines: Line[]; ink: string; slant?: boolean }> = {
  fc26: { lines: [line("EA SPORTS", 13, 125, 600, 0.02), line("FC 26", 29.1, 125, 850)], ink: "linear-gradient(180deg, #fff 35%, #8df0c0)" },
  mk1: { lines: [line("MORTAL", 32.6, 62, 900, -0.02), line("KOMBAT 1", 28.1, 62, 900, -0.02)], ink: "linear-gradient(95deg, #ff9a5c, #fff1e6 42%, #f2f8ff 58%, #7cc4ff)" },
  wwe2k26: { lines: [line("WWE", 31.1, 125, 900), line("2K26", 30.6, 125, 900)], ink: "linear-gradient(180deg, #fff, #c9b8f5 48%, #f4efff 56%, #a98cf0)" },
  gt7: { lines: [line("GRAN", 28, 125, 300), line("TURISMO 7", 15.5, 125, 300)], ink: "linear-gradient(180deg, #fff, #b9d6ff)" },
  ufc5: { lines: [line("UFC 5", 31.2, 110, 900)], ink: "linear-gradient(180deg, #fff 30%, #f0d6a8)" },
  gtav: { lines: [line("GTA V", 49.5, 62, 900, -0.02)], ink: "linear-gradient(180deg, #fff3dc, #ffb860)" },
  gtavi: { lines: [line("GTA VI", 32.6, 90, 900, -0.04)], ink: "linear-gradient(180deg, #ffe0b8, #ff7eb6 55%, #b06bff)" },
  spiderman2: {
    lines: [line("MARVEL’S", 6, 125, 600, 0.02), line("SPIDER-", 30.4, 75, 900, -0.03), line("MAN 2", 38.9, 75, 900, -0.03)],
    ink: "linear-gradient(180deg, #fff 40%, #ff8fa3)",
  },
  sonicfrontiers: { lines: [line("SONIC", 24.1, 125, 850), line("FRONTIERS", 13.6, 125, 400, -0.04)], ink: "linear-gradient(180deg, #fff 30%, #8dbcff)", slant: true },
  motorfest: { lines: [line("THE CREW", 14, 125, 600, 0.02), line("MOTORFEST", 22.2, 62, 900, -0.01)], ink: "linear-gradient(180deg, #fff 35%, #8eeadf)" },
};

/** The title across a game's poster; one without its own lines is set plainly. */
export function GameTitle({ slug, title }: { slug: string; title: string }) {
  const set = TITLES[slug];
  if (!set) return <span className="deck-title deck-title-plain block">{title}</span>;
  return (
    <span className={cn("deck-title block", set.slant && "deck-title-slant")} style={{ "--ink": set.ink } as CSSProperties}>
      {set.lines.map((l) => (
        <span
          key={l.text}
          className="block whitespace-nowrap"
          style={{ fontSize: `${l.size}cqi`, fontStretch: `${l.width}%`, fontWeight: l.weight, letterSpacing: `${l.track}em` }}
        >
          {l.text}
        </span>
      ))}
    </span>
  );
}
