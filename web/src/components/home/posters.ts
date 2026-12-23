// Written by scripts/add-posters.mjs (npm run posters); don't edit by hand.
import fc26 from "@/assets/games/posters/fc26.webp";
import gt7 from "@/assets/games/posters/gt7.webp";
import gtav from "@/assets/games/posters/gtav.webp";
import gtavi from "@/assets/games/posters/gtavi.webp";
import mk1 from "@/assets/games/posters/mk1.webp";
import motorfest from "@/assets/games/posters/motorfest.webp";
import sonicfrontiers from "@/assets/games/posters/sonicfrontiers.webp";
import spiderman2 from "@/assets/games/posters/spiderman2.webp";
import ufc5 from "@/assets/games/posters/ufc5.webp";
import wwe2k26 from "@/assets/games/posters/wwe2k26.webp";

/** The games that have a real poster, by slug. */
export const POSTERS: Record<string, string> = {
  fc26: fc26.src,
  gt7: gt7.src,
  gtav: gtav.src,
  gtavi: gtavi.src,
  mk1: mk1.src,
  motorfest: motorfest.src,
  sonicfrontiers: sonicfrontiers.src,
  spiderman2: spiderman2.src,
  ufc5: ufc5.src,
  wwe2k26: wwe2k26.src,
};
