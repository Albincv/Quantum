"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, Loader2 } from "lucide-react";
import { CupView } from "@/components/arena/cup-view";
import { Button } from "@/components/ui/button";
import { apiFetch, ApiError, type TournamentDetail } from "@/lib/api";

/** How often a cup that isn't over is asked for again. */
const NEWS = 15_000;

/**
 * A real cup as visitors see it, at the desk: staff accounts are kept out of
 * the customer site, so this is where they watch a cup and take its stories
 * and posts for the lounge's own Instagram.
 */
export function CupShow({ id, share, onClose }: { id: string; share: boolean; onClose: () => void }) {
  const [cup, setCup] = useState<TournamentDetail | null>(null);
  const [error, setError] = useState("");
  const over = cup?.status === "Completed";

  useEffect(() => {
    if (over) return;
    let active = true;
    const ask = async () => {
      if (document.hidden) return;
      try {
        const res = await apiFetch<{ tournament: TournamentDetail }>(`/api/tournaments/${encodeURIComponent(id)}`);
        if (!active) return;
        setError("");
        setCup((was) => (JSON.stringify(was) === JSON.stringify(res.tournament) ? was : res.tournament));
      } catch (err) {
        if (active) setError(err instanceof ApiError ? err.message : "Could not load this cup.");
      }
    };
    void ask();
    const timer = window.setInterval(ask, NEWS);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [id, over]);

  return (
    <div className="relative isolate min-h-dvh overflow-x-clip pb-10">
      <div aria-hidden="true" className="night-glow absolute inset-x-0 top-0 -z-10 h-[60rem]" />
      <div className="wrap relative z-20 pt-4 pb-6">
        <Button variant="secondary" size="md" onClick={onClose}>
          <ArrowLeft /> Back to the desk
        </Button>
        {cup ? (
          <p className="mt-3 text-[0.8125rem] text-fg-subtle">
            {cup.on_site ? "This is what visitors see." : "This cup is off, so only you can see it."}
            {cup.bracket.rounds.length ? " Tap a match to share it." : ""}
          </p>
        ) : null}
      </div>
      {cup ? (
        <CupView cup={cup} link={cup.on_site ? `/arena?cup=${encodeURIComponent(id)}` : undefined} remember={false} posting sharing={share} />
      ) : (
        <div className="flex min-h-[50svh] items-center justify-center px-6 text-center text-fg-muted">
          {error ? <p role="alert">{error}</p> : <Loader2 aria-label="Loading the cup" className="size-5 animate-spin" />}
        </div>
      )}
    </div>
  );
}
