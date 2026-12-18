import type { Viewport } from "next";
import { Evening } from "@/components/evening/evening";
import { BookBar } from "@/components/home/book-bar";
import { Cup } from "@/components/home/cup";
import { Games } from "@/components/home/games";
import { HashLanding } from "@/components/home/hash-landing";
import { Hero } from "@/components/home/hero";
import { Members } from "@/components/home/members";
import { Plan } from "@/components/home/plan";
import { Room } from "@/components/home/room";
import { Visit } from "@/components/home/visit";

/** The browser's bar starts as the hero's dusk; the evening keeps it in step from there. */
export const viewport: Viewport = { themeColor: "#1d2645" };

/**
 * The home page is one evening at the room, from four in the afternoon to
 * midnight: the room itself, a walk round it, the games as the light goes,
 * planning the night once it is dark, membership, the cup, the way there,
 * and the galaxy at midnight in the footer.
 */
export default function Home() {
  return (
    <>
      {/* Coming here from another page, Next scrolls the page's first element
          into view; this empty block marks the top of the page. */}
      <div aria-hidden="true" className="chapter-anchor" />
      <Evening />
      <Hero />
      <Room />
      <Games />
      <Plan />
      <Members />
      <Cup />
      <Visit />
      <BookBar />
      <HashLanding />
    </>
  );
}
