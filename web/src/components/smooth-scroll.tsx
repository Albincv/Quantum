"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Lenis from "lenis";
import "lenis/dist/lenis.css";
import { gsap, prefersReducedMotion, ScrollTrigger } from "@/lib/gsap";

type ScrollTarget = string | HTMLElement | number;
type ScrollOptions = { offset?: number; duration?: number; immediate?: boolean; onComplete?: () => void };

type SmoothScrollValue = {
  /** Scrolls the page to an element, a selector ("#room") or a pixel offset. */
  scrollTo: (target: ScrollTarget, options?: ScrollOptions) => void;
  /** Whether a glide is on its way. */
  gliding: () => boolean;
};

const SmoothScrollContext = createContext<SmoothScrollValue>({
  scrollTo: () => {},
  gliding: () => false,
});

const easeOutExpo = (t: number) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t));

/** True while a dialog (Base UI) has locked the page with an inline overflow style. */
function pageLocked() {
  const html = document.documentElement.style;
  const body = document.body.style;
  return /hidden|clip/.test(`${html.overflow} ${html.overflowY} ${body.overflow} ${body.overflowY}`);
}

/**
 * Where Lenis listens. The wheel is its own, as ever. Touch is the phone's,
 * whose own scrolling is smooth already, but Lenis asks to be able to cancel
 * every touch, so the phone waits for the page's code before each one moves
 * anything. Here it hears touches without holding them up: a finger still
 * stops a glide. Only while a dialog has locked the page can it cancel them.
 */
function touchesUnheld(gliding: () => boolean) {
  const touch = new Map<string, { own: EventListener; passive: EventListener }>();
  let held = false;
  const hold = (on: boolean) => {
    if (held === on) return;
    held = on;
    for (const [type, { own, passive }] of touch) {
      if (on) {
        window.removeEventListener(type, passive);
        window.addEventListener(type, own, { passive: false });
      } else {
        window.removeEventListener(type, own);
        window.addEventListener(type, passive, { passive: true });
      }
    }
  };
  const target = {
    addEventListener(type: string, listener: EventListener, options?: AddEventListenerOptions) {
      if (!type.startsWith("touch")) return window.addEventListener(type, listener, options);
      // Where a touch starts is always noted, so its first move has a direction.
      const passive: EventListener = (event) => {
        if (type === "touchstart" || gliding()) listener(event);
      };
      touch.set(type, { own: listener, passive });
      window.addEventListener(type, passive, { passive: true });
    },
    removeEventListener(type: string, listener: EventListener, options?: EventListenerOptions) {
      const both = touch.get(type);
      if (!both) return window.removeEventListener(type, listener, options);
      window.removeEventListener(type, both.own);
      window.removeEventListener(type, both.passive);
      touch.delete(type);
    },
  };
  return { target: target as unknown as Window, hold };
}

/**
 * Lenis smooth scrolling for the customer site, driven by the GSAP ticker so
 * ScrollTrigger reads the same scroll position on every frame.
 *
 * - Off entirely for reduced motion: the page scrolls natively.
 * - Dialogs scroll natively (prevent), and Lenis stops while a dialog has
 *   locked the page, so the page never moves behind an open overlay.
 * - Nested scroll areas (lists, the bracket) keep their own native scroll.
 */
export function SmoothScroll({ children }: { children: ReactNode }) {
  const lenisRef = useRef<Lenis | null>(null);

  useEffect(() => {
    if (prefersReducedMotion()) return;

    const touches = touchesUnheld(() => lenisRef.current?.isScrolling === "smooth");
    const lenis = new Lenis({
      eventsTarget: touches.target,
      lerp: 0.11,
      smoothWheel: true,
      allowNestedScroll: true,
      stopInertiaOnNavigate: true,
      prevent: (node) => node.getAttribute?.("role") === "dialog" || node.getAttribute?.("role") === "alertdialog",
    });
    lenisRef.current = lenis;

    const onScroll = () => ScrollTrigger.update();
    lenis.on("scroll", onScroll);
    const raf = (time: number) => lenis.raf(time * 1000);
    gsap.ticker.add(raf);
    gsap.ticker.lagSmoothing(0);

    // Base UI locks the page with inline overflow styles; follow them.
    const sync = () => {
      const locked = pageLocked();
      touches.hold(locked);
      if (locked) lenis.stop();
      else lenis.start();
    };
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
    observer.observe(document.body, { attributes: true, attributeFilter: ["style"] });
    sync();

    return () => {
      observer.disconnect();
      gsap.ticker.remove(raf);
      gsap.ticker.lagSmoothing(500, 33);
      lenis.off("scroll", onScroll);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, []);

  const scrollTo = useCallback((target: ScrollTarget, options: ScrollOptions = {}) => {
    const lenis = lenisRef.current;
    if (lenis) {
      // Measure the page first. Just after moving to another page, Lenis still
      // holds the last page's height and would stop the scroll short at it.
      lenis.resize();
      lenis.scrollTo(target, {
        offset: options.offset ?? 0,
        duration: options.immediate ? undefined : (options.duration ?? 1.5),
        easing: easeOutExpo,
        immediate: options.immediate,
        onComplete: options.onComplete,
      });
      return;
    }
    // Native fallback (reduced motion, or before Lenis starts).
    const el =
      typeof target === "number"
        ? null
        : typeof target === "string"
          ? document.querySelector<HTMLElement>(target)
          : target;
    if (typeof target === "number") window.scrollTo({ top: target });
    else el?.scrollIntoView({ block: "start" });
    options.onComplete?.();
  }, []);

  const gliding = useCallback(() => lenisRef.current?.isScrolling === "smooth", []);

  const value = useMemo(() => ({ scrollTo, gliding }), [scrollTo, gliding]);
  return <SmoothScrollContext.Provider value={value}>{children}</SmoothScrollContext.Provider>;
}

export function useSmoothScroll() {
  return useContext(SmoothScrollContext);
}

/**
 * A Next link that glides to its section when it points at the page you are
 * already on ("/#room" on the home page). Elsewhere it is a normal link.
 */
export function SmoothLink({
  href,
  onClick,
  ...props
}: React.ComponentProps<typeof Link> & { href: string }) {
  const pathname = usePathname();
  const { scrollTo } = useSmoothScroll();

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event);
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    const [path, hash] = href.split("#");
    if (!hash || (path || "/") !== pathname) return;
    const target = document.getElementById(hash);
    if (!target) return;
    event.preventDefault();
    window.history.pushState(null, "", `#${hash}`);
    const go = () => {
      scrollTo(target);
      // Move focus with the view, for keyboard and screen-reader users.
      target.setAttribute("tabindex", target.getAttribute("tabindex") ?? "-1");
      target.focus({ preventScroll: true });
    };
    // From the mobile menu: wait for the sheet to close and unlock the page,
    // or its scroll restore would undo the glide.
    if (!pageLocked()) return go();
    const observer = new MutationObserver(() => {
      if (pageLocked()) return;
      observer.disconnect();
      window.clearTimeout(fallback);
      requestAnimationFrame(go);
    });
    const fallback = window.setTimeout(() => {
      observer.disconnect();
      go();
    }, 900);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
    observer.observe(document.body, { attributes: true, attributeFilter: ["style"] });
  }

  return <Link href={href} onClick={handleClick} {...props} />;
}
