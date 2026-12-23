import type { CSSProperties } from "react";
import { POSTERS } from "./posters";
import fc26 from "@/assets/games/fc26.webp";
import fc26Light from "@/assets/games/fc26-light.webp";
import mk1 from "@/assets/games/mk1.webp";
import mk1Light from "@/assets/games/mk1-light.webp";
import wwe from "@/assets/games/wwe2k26.webp";
import wweLight from "@/assets/games/wwe2k26-light.webp";
import gt7 from "@/assets/games/gt7.webp";
import gt7Light from "@/assets/games/gt7-light.webp";
import ufc5 from "@/assets/games/ufc5.webp";
import ufc5Light from "@/assets/games/ufc5-light.webp";
import gtav from "@/assets/games/gtav.webp";
import gtavLight from "@/assets/games/gtav-light.webp";
import gtavi from "@/assets/games/gtavi.webp";
import gtaviLight from "@/assets/games/gtavi-light.webp";
import spiderman2 from "@/assets/games/spiderman2.webp";
import spiderman2Light from "@/assets/games/spiderman2-light.webp";
import sonicfrontiers from "@/assets/games/sonicfrontiers.webp";
import sonicfrontiersLight from "@/assets/games/sonicfrontiers-light.webp";
import motorfest from "@/assets/games/motorfest.webp";
import motorfestLight from "@/assets/games/motorfest-light.webp";

/** Each game's picture, and where it catches the light, by slug (scripts/render-games.mjs). */
const ART: Record<string, { base: string; light: string }> = {
  // The ball on the centre spot, under floodlights.
  fc26: { base: fc26.src, light: fc26Light.src },
  // A slab struck once: fire on one side, ice on the other.
  mk1: { base: mk1.src, light: mk1Light.src },
  // The corner of the ring.
  wwe2k26: { base: wwe.src, light: wweLight.src },
  // A car coming out of the night on a wet road.
  gt7: { base: gt7.src, light: gt7Light.src },
  // Through the cage, to the lights of the octagon.
  ufc5: { base: ufc5.src, light: ufc5Light.src },
  // A city on the coast, from the air.
  gtav: { base: gtav.src, light: gtavLight.src },
  // The bay after sundown.
  gtavi: { base: gtavi.src, light: gtaviLight.src },
  // A web after rain.
  spiderman2: { base: spiderman2.src, light: spiderman2Light.src },
  // One loop on a long exposure.
  sonicfrontiers: { base: sonicfrontiers.src, light: sonicfrontiersLight.src },
  // The island, cut from sheets of dark metal.
  motorfest: { base: motorfest.src, light: motorfestLight.src },
};

const maskOf = (src: string): CSSProperties => ({ maskImage: `url(${src})`, WebkitMaskImage: `url(${src})` });

/**
 * A game card's picture, filling the card under its words: the poster put there
 * for it (scripts/add-posters.mjs), or else the drawn one. As on the member
 * passes (account/pass-art.tsx), a light slides behind the mask with the
 * card's lean, from --lx and --ly. `load` false holds the pictures back;
 * `lit` false leaves the light out, for the cards behind.
 */
export function GameArt({ slug, load = true, lit = true }: { slug: string; load?: boolean; lit?: boolean }) {
  const poster = POSTERS[slug];
  const art = poster ? { base: poster, light: "" } : ART[slug];
  return (
    <span
      aria-hidden="true"
      data-poster={poster ? "" : undefined}
      className="game-art"
      style={load && art ? { backgroundImage: `url(${art.base})` } : undefined}
    >
      {load && lit && art?.light ? (
        <span className="pass-light" style={maskOf(art.light)}>
          <span className="game-ray" />
        </span>
      ) : null}
      <span className="game-gloss" />
      <span className="game-edge" />
    </span>
  );
}
