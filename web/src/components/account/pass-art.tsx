import type { CSSProperties } from "react";
import { cn } from "cn";
import rookie from "@/assets/pass/rookie.webp";
import rookieLight from "@/assets/pass/rookie-light.webp";
import rookieGloss from "@/assets/pass/rookie-gloss.webp";
import gamer from "@/assets/pass/gamer.webp";
import gamerLightA from "@/assets/pass/gamer-light-a.webp";
import gamerLightB from "@/assets/pass/gamer-light-b.webp";
import elite from "@/assets/pass/elite.webp";
import eliteLightA from "@/assets/pass/elite-light-a.webp";
import eliteLightB from "@/assets/pass/elite-light-b.webp";
import legend from "@/assets/pass/legend.webp";
import legendLight from "@/assets/pass/legend-light.webp";
import legendDust from "@/assets/pass/legend-dust.webp";

export type Skin = "rookie" | "gamer" | "elite" | "legend";

export const SKINS: readonly Skin[] = ["rookie", "gamer", "elite", "legend"];

/** The pass each tier carries, by the tier's name. */
const SKIN_OF: Record<string, Skin> = { Rookie: "rookie", Gamer: "gamer", Elite: "elite", "Galaxy Legend": "legend" };

export const skinOf = (tier: string): Skin => SKIN_OF[tier] ?? "rookie";

/** Each pass's picture, and where its surface catches the light (scripts/render-passes.mjs). */
const ART: Record<Skin, { base: string; lights: string[] }> = {
  // Matte night, the mark laid on it in polished black: its edge, then its shine.
  rookie: { base: rookie.src, lights: [rookieLight.src, rookieGloss.src] },
  // Forged carbon, whose chips shine from two directions, and an ember seam.
  gamer: { base: gamer.src, lights: [gamerLightA.src, gamerLightB.src] },
  // A cut sapphire; other facets flash as it leans one way or the other.
  elite: { base: elite.src, lights: [eliteLightA.src, eliteLightB.src] },
  // Obsidian and a galaxy in gold dust, with nearer dust floating over it.
  legend: { base: legend.src, lights: [legendLight.src, legendDust.src] },
};

const maskOf = (src: string): CSSProperties => ({ maskImage: `url(${src})`, WebkitMaskImage: `url(${src})` });

/**
 * A pass's material, filling the card under its words. A light slides behind
 * each mask with the card's lean, from --lx and --ly (−1 to 1, set by a
 * parent; 0 at rest), so it is only transforms that move. `load` false holds
 * the pictures back; `still` leaves out the lights.
 */
export function PassArt({
  skin,
  on = true,
  load = true,
  still = false,
  className,
}: {
  skin: Skin;
  on?: boolean;
  load?: boolean;
  still?: boolean;
  className?: string;
}) {
  const art = ART[skin];
  return (
    <span
      aria-hidden="true"
      data-art={skin}
      data-on={on ? "" : undefined}
      className={cn("pass-art", className)}
      style={load ? { backgroundImage: `url(${art.base})` } : undefined}
    >
      {load && !still
        ? art.lights.map((src, i) => (
            <span key={src} data-light={i} className="pass-light" style={maskOf(src)}>
              <span className="pass-ray" />
            </span>
          ))
        : null}
      <span className="pass-gloss" />
      <span className="pass-edge" />
    </span>
  );
}
