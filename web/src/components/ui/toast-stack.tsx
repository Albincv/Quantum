"use client";

import { useRef, useState } from "react";
import { AlertCircle, Check, X } from "lucide-react";
import { gsap, prefersReducedMotion, useGSAP } from "@/lib/gsap";

export type ToastView = {
  id: number;
  message: string;
  tone: "default" | "error";
};

/**
 * Bottom-right notifications. A toast that leaves `toasts` stays on screen
 * until its fade-out finishes, then is dropped.
 */
export function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: ToastView[];
  onDismiss: (id: number) => void;
}) {
  const stackRef = useRef<HTMLDivElement>(null);
  // What is on screen: the live toasts plus any still fading out.
  const [shown, setShown] = useState<ToastView[]>(toasts);
  const [leaving, setLeaving] = useState<number[]>([]);
  const [prevToasts, setPrevToasts] = useState(toasts);

  if (toasts !== prevToasts) {
    setPrevToasts(toasts);
    const live = new Set(toasts.map((t) => t.id));
    const gone = shown.filter((t) => !live.has(t.id)).map((t) => t.id);
    const added = toasts.filter((t) => !shown.some((s) => s.id === t.id));
    if (added.length) setShown([...shown, ...added]);
    if (gone.length) setLeaving((prev) => [...new Set([...prev, ...gone])]);
  }

  useGSAP(
    (_context, contextSafe) => {
      const stack = stackRef.current;
      if (!stack) return;
      const reduce = prefersReducedMotion();

      // New arrivals rise in.
      const fresh = gsap.utils.toArray<HTMLElement>("[data-toast]:not([data-entered])", stack);
      for (const el of fresh) {
        el.setAttribute("data-entered", "");
        gsap.fromTo(
          el,
          { autoAlpha: 0, y: reduce ? 0 : 16, scale: reduce ? 1 : 0.97 },
          { autoAlpha: 1, y: 0, scale: 1, duration: reduce ? 0.15 : 0.35, ease: "expo.out" },
        );
      }

      // Departures fade down, then leave the DOM.
      for (const id of leaving) {
        const el = stack.querySelector<HTMLElement>(`[data-toast="${id}"]`);
        if (!el || el.hasAttribute("data-leaving")) continue;
        el.setAttribute("data-leaving", "");
        gsap.to(el, {
          autoAlpha: 0,
          y: reduce ? 0 : 8,
          scale: reduce ? 1 : 0.97,
          duration: reduce ? 0.12 : 0.28,
          ease: "power2.in",
          onComplete: contextSafe!(() => {
            setShown((prev) => prev.filter((t) => t.id !== id));
            setLeaving((prev) => prev.filter((x) => x !== id));
          }),
        });
      }
    },
    { scope: stackRef, dependencies: [shown, leaving] },
  );

  return (
    <div
      ref={stackRef}
      aria-live="polite"
      className="no-print pointer-events-none fixed right-4 bottom-[calc(1rem+var(--dock-h,0px))] z-[120] flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2 sm:right-6 sm:bottom-[calc(1.5rem+var(--dock-h,0px))]"
    >
      {shown.map((toast) => (
        <div
          key={toast.id}
          data-toast={toast.id}
          className="glass pointer-events-auto invisible flex items-start gap-3 rounded-2xl px-4 py-3.5 text-sm"
        >
          {toast.tone === "error" ? (
            <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-danger" />
          ) : (
            <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-lamp" />
          )}
          <span className="flex-1 leading-relaxed text-fg">{toast.message}</span>
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            aria-label="Dismiss notification"
            className="-mt-1.5 -mr-1.5 grid size-8 shrink-0 place-items-center rounded-full text-fg-subtle transition-colors hover:text-fg focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none"
          >
            <X className="size-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
