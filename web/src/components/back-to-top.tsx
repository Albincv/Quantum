"use client";

import { RollText } from "@/components/motion/reveal";
import { useSmoothScroll } from "@/components/smooth-scroll";
import { cn } from "@/lib/utils";

/** Glides back to the top of the page, and takes keyboard focus to the page's content there. */
export function BackToTop({ className }: { className?: string }) {
  const { scrollTo } = useSmoothScroll();

  const goUp = () => {
    scrollTo(0, { duration: 1.8 });
    const main = document.getElementById("main");
    if (!main) return;
    main.setAttribute("tabindex", main.getAttribute("tabindex") ?? "-1");
    main.focus({ preventScroll: true });
  };

  return (
    <button
      type="button"
      onClick={goUp}
      className={cn(
        "group inline-flex min-h-11 items-center rounded-sm outline-none transition-colors hover:text-fg focus-visible:ring-2 focus-visible:ring-focus",
        className,
      )}
    >
      <RollText>Back to top</RollText>
    </button>
  );
}
