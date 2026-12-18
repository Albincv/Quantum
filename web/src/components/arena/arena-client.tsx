"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Crown, Loader2, Radio, Trophy, Users, XCircle } from "lucide-react";
import { cn } from "cn";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge, statusVariant } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/auth-provider";
import { UserAvatar } from "@/components/account/user-avatar";
import {
  apiFetch,
  ApiError,
  type TournamentDetail,
  type TournamentMatch,
  type TournamentsResponse,
} from "@/lib/api";
import { CUP_RULES } from "@/lib/data";
import { formatStampLabel12, formatTime12, inr } from "@/lib/format";

type DetailResult = { id: string; tournament: TournamentDetail | null };

/** ?cup=<id> from the member Tournaments page. Read on the client only. */
function cupFromUrl(): string {
  if (typeof window === "undefined") return "";
  return new URLSearchParams(window.location.search).get("cup") || "";
}

function MatchCard({ match }: { match: TournamentMatch }) {
  const live = match.status === "Live";
  return (
    <div
      className={cn(
        "rounded-xl border p-3",
        live ? "border-lamp/60 bg-lamp/[0.1] shadow-[0_0_30px_-12px_rgb(var(--lamp-rgb)/0.7)]" : "border-hairline bg-raised/70",
      )}
    >
      {[
        { p: match.player1, score: match.score1 },
        { p: match.player2, score: match.score2 },
      ].map((side, idx) => {
        const won = Boolean(side.p && match.winner_registration_id === side.p.id);
        return (
          <div
            key={idx}
            className={cn(
              "flex items-center justify-between gap-3 py-1.5",
              idx === 0 && "border-b border-hairline",
            )}
          >
            <div className="flex min-w-0 items-center gap-2">
              {side.p ? (
                <UserAvatar avatar={side.p.avatar} alt="" size={20} />
              ) : (
                <span className="size-5 shrink-0 rounded-full border border-dashed border-hairline-strong" />
              )}
              <span
                className={cn(
                  "truncate text-[0.8125rem]",
                  won ? "font-medium text-lamp-soft" : side.p ? "text-fg" : "text-fg-subtle",
                )}
              >
                {side.p ? `@${side.p.username}` : "TBD"}
              </span>
            </div>
            <span className={cn("text-figure text-sm", won ? "text-lamp-soft" : "text-fg-muted")}>
              {side.score ?? "–"}
            </span>
          </div>
        );
      })}
      <div className="mt-2 flex items-center justify-between text-[0.6875rem] text-fg-subtle">
        <span className={live ? "text-lamp-soft" : undefined}>{match.status}</span>
        {match.scheduled_at && <span className="tnum">{formatTime12(match.scheduled_at.split(" ")[1])}</span>}
      </div>
    </div>
  );
}

export function ArenaClient() {
  const { user, openAuth, refreshMe, notify } = useAuth();
  const [data, setData] = useState<TournamentsResponse | null>(null);
  const [listLoaded, setListLoaded] = useState(false);
  const [selectedId, setSelectedId] = useState("");
  const [version, setVersion] = useState(0);
  const [detail, setDetail] = useState<DetailResult | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  const pick = useCallback((res: TournamentsResponse) => {
    setSelectedId((prev) => {
      const ids = res.tournaments.map((t) => t.id);
      if (prev && ids.includes(prev)) return prev;
      const fromUrl = cupFromUrl();
      if (fromUrl && ids.includes(fromUrl)) return fromUrl;
      // The server lists Live first, then Open, then Closed, then finished.
      return ids[0] || "";
    });
  }, []);

  useEffect(() => {
    let active = true;
    apiFetch<TournamentsResponse>("/api/tournaments")
      .then((res) => {
        if (!active) return;
        setData(res);
        pick(res);
      })
      .catch(() => {
        if (active) setData(null);
      })
      .finally(() => {
        if (active) setListLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [user?.id, version, pick]);

  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    apiFetch<{ tournament: TournamentDetail }>(`/api/tournaments/${selectedId}`)
      .then((res) => {
        if (active) setDetail({ id: selectedId, tournament: res.tournament });
      })
      .catch(() => {
        if (active) setDetail({ id: selectedId, tournament: null });
      });
    return () => {
      active = false;
    };
  }, [selectedId, version, user?.id]);

  // Keep the last detail on screen while a refresh is in flight.
  const cup = detail && detail.id === selectedId ? detail.tournament : null;
  const detailLoading = Boolean(selectedId) && (!detail || detail.id !== selectedId);
  const summary = data?.tournaments.find((t) => t.id === selectedId) ?? null;

  async function handleCupAction(action: "join" | "withdraw" | "check-in") {
    if (!cup) return;
    if (!user) {
      openAuth();
      notify("Sign in or create a free account to enter the cup.");
      return;
    }
    setBusyAction(true);
    try {
      await apiFetch(`/api/tournaments/${cup.id}/${action}`, { method: "POST" });
      setVersion((v) => v + 1);
      await refreshMe();
      if (action === "join") notify("You're in. The desk will confirm your seat.");
      if (action === "withdraw") notify("You've withdrawn from the cup.");
      if (action === "check-in") notify("Checked in. Good luck.");
    } catch (err) {
      notify(err instanceof ApiError ? err.message : "Could not update your entry.", "error");
    } finally {
      setBusyAction(false);
    }
  }

  const you = cup?.you ?? null;
  const registration = you?.registration ?? null;
  const seated = summary?.entries ?? cup?.players.length ?? 0;
  const capacity = cup?.capacity ?? summary?.capacity ?? 0;
  const seatsFull = capacity > 0 && seated >= capacity;

  // The server's viewer flags decide; signed-out visitors are sent to sign in.
  let canJoin = false;
  if (cup?.registration_open) {
    if (!user) canJoin = true;
    else if (!registration) canJoin = Boolean(you?.can_register || you?.waitlisted);
    else canJoin = registration.status === "Withdrawn";
  }
  const joinLabel = (you ? you.waitlisted : seatsFull) ? "Join the waitlist" : "Claim a seat";

  const rounds = cup?.bracket.rounds ?? [];
  const hallOfFame = data?.hall_of_fame ?? [];
  const leaderboard = data?.leaderboard ?? [];

  return (
    <>
      <section className="relative isolate overflow-hidden pt-[calc(var(--header-h)+3rem)] pb-16 md:pt-[calc(var(--header-h)+5rem)]">
        <div aria-hidden="true" className="night-glow absolute inset-0 -z-10" />
        <div className="shell">
          <p className="inline-flex items-center gap-2 text-sm text-fg-muted">
            <Trophy aria-hidden="true" className="size-4 text-lamp-soft" />
            Arena, the monthly cup
          </p>

          {data && data.tournaments.length > 1 && (
            <div
              role="tablist"
              aria-label="Cups"
              className="no-scrollbar mt-6 flex gap-1.5 overflow-x-auto"
            >
              {data.tournaments.map((item) => {
                const active = item.id === selectedId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSelectedId(item.id)}
                    className={cn(
                      "h-10 shrink-0 rounded-full border px-4 text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-focus",
                      active
                        ? "border-transparent bg-fg text-canvas"
                        : "border-hairline-strong text-fg-muted hover:border-white/25 hover:text-fg",
                    )}
                  >
                    {item.title}
                  </button>
                );
              })}
            </div>
          )}

          {!listLoaded || (detailLoading && !cup) ? (
            <div role="status" className="mt-16 flex items-center gap-3 text-sm text-fg-muted">
              <Loader2 className="size-4 animate-spin text-lamp-soft" />
              Loading the cup…
            </div>
          ) : !cup ? (
            <div className="mt-12 max-w-lg">
              <h1 className="text-title">
                {data && data.tournaments.length === 0 ? "No cups right now." : "The Arena is offline."}
              </h1>
              <p className="text-lead mt-4">
                {data && data.tournaments.length === 0
                  ? "The next monthly cup is announced here and on Instagram."
                  : "We can't reach the tournament desk right now. Try again in a moment."}
              </p>
            </div>
          ) : (
            <div className="mt-10 grid gap-10 lg:grid-cols-[1.3fr_1fr] lg:items-end">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={statusVariant(cup.status_label)}>{cup.status_label}</Badge>
                  <Badge>{cup.game}</Badge>
                </div>
                <h1 className="text-display mt-6 max-w-[13ch] text-[clamp(2.5rem,1.3rem+4.6vw,5.25rem)]">
                  {cup.title}
                </h1>
                <p className="text-lead mt-5 max-w-lg">
                  {cup.format}. Check-in closes 15 minutes before the start.
                </p>

                <dl className="mt-8 grid max-w-xl grid-cols-2 gap-px overflow-hidden rounded-2xl border border-hairline bg-hairline sm:grid-cols-4">
                  {[
                    { k: "Starts", v: formatStampLabel12(cup.starts_at) },
                    { k: "Entry", v: inr(cup.entry_fee) },
                    { k: "Seats", v: `${seated} / ${capacity}` },
                    { k: "Prize", v: cup.prize },
                  ].map((stat) => (
                    <div key={stat.k} className="flex flex-col gap-1 bg-canvas/80 p-4">
                      <dt className="text-xs text-fg-subtle">{stat.k}</dt>
                      <dd className="text-sm text-fg tnum">{stat.v}</dd>
                    </div>
                  ))}
                </dl>

                <div className="mt-8 flex flex-wrap gap-2">
                  {canJoin && (
                    <Button size="lg" disabled={busyAction} onClick={() => void handleCupAction("join")}>
                      {busyAction ? <Loader2 className="animate-spin" /> : <Trophy />}
                      {joinLabel}
                    </Button>
                  )}
                  {you?.can_check_in && (
                    <Button size="lg" disabled={busyAction} onClick={() => void handleCupAction("check-in")}>
                      {busyAction ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
                      Check in
                    </Button>
                  )}
                  {you?.can_withdraw && (
                    <Button
                      size="lg"
                      variant="ghost"
                      disabled={busyAction}
                      onClick={() => void handleCupAction("withdraw")}
                    >
                      <XCircle />
                      Withdraw
                    </Button>
                  )}
                </div>
              </div>

              {/* Your entry */}
              <div className="panel rounded-[1.75rem] p-6">
                <h2 className="text-subhead">Your entry</h2>
                {!user ? (
                  <div className="mt-4 flex flex-col items-start gap-4">
                    <p className="text-sm leading-relaxed text-fg-muted">
                      Sign in to enter, see your seed and check in from your phone.
                    </p>
                    <Button size="sm" onClick={() => openAuth("login")}>
                      Sign in
                    </Button>
                  </div>
                ) : registration && registration.status !== "Withdrawn" ? (
                  <div className="mt-4 flex flex-col gap-4">
                    <div className="flex items-center justify-between gap-3">
                      <span className="flex min-w-0 items-center gap-2.5">
                        <UserAvatar avatar={user.avatar} alt="" size={32} />
                        <span className="truncate text-sm font-medium text-fg">@{user.username}</span>
                      </span>
                      <Badge variant={statusVariant(registration.status)}>{registration.status}</Badge>
                    </div>
                    <p className="text-sm text-fg-muted">
                      {registration.status === "Waitlist" && you?.waitlist_position
                        ? `Number ${you.waitlist_position} on the waitlist.`
                        : registration.status === "Pending"
                          ? "The desk will confirm your seat."
                          : [
                              registration.seed ? `Seed ${registration.seed}` : null,
                              registration.checked_in ? "Checked in" : you?.can_check_in ? "Check in when you arrive" : null,
                            ]
                              .filter(Boolean)
                              .join(". ") || "You're in."}
                    </p>
                    {you?.journey?.champion ? (
                      <p className="inline-flex items-center gap-2 text-sm text-lamp-soft">
                        <Crown className="size-4" /> Champion
                      </p>
                    ) : you?.journey?.ended && you.journey.reached ? (
                      <p className="text-sm text-fg-muted">Reached the {you.journey.reached}.</p>
                    ) : null}
                    {you?.next_match && (
                      <div className="rounded-xl border border-lamp/25 bg-lamp/[0.06] p-3.5">
                        <p className="text-xs text-lamp-soft">Next match: {you.next_match.round_label}</p>
                        <p className="mt-1 text-sm text-fg">
                          @{you.next_match.player1?.username || "TBD"} vs @{you.next_match.player2?.username || "TBD"}
                        </p>
                        {you.next_match.scheduled_at && (
                          <p className="mt-1 text-xs text-fg-subtle tnum">
                            {formatStampLabel12(you.next_match.scheduled_at)}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="mt-4 text-sm leading-relaxed text-fg-muted">
                    {cup.registration_open
                      ? `Signed in as @${user.username}. You haven't entered this cup.`
                      : "Registration is closed for this cup."}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      {cup && (
        <>
          {(cup.now_playing || cup.up_next) && (
            <section className="border-t border-hairline py-10">
              <div className="shell grid gap-3 sm:grid-cols-2">
                {cup.now_playing && (
                  <div className="panel rounded-[1.75rem] p-5">
                    <p className="inline-flex items-center gap-2 text-xs text-lamp-soft">
                      <Radio className="size-3.5" /> Live now: {cup.now_playing.round_label}
                    </p>
                    <p className="mt-2 text-lg font-medium text-fg">
                      @{cup.now_playing.player1?.username || "TBD"}{" "}
                      <span className="text-figure text-lamp-soft">
                        {cup.now_playing.score1 ?? 0}–{cup.now_playing.score2 ?? 0}
                      </span>{" "}
                      @{cup.now_playing.player2?.username || "TBD"}
                    </p>
                  </div>
                )}
                {cup.up_next && (
                  <div className="panel rounded-[1.75rem] p-5">
                    <p className="text-xs text-fg-subtle">Up next: {cup.up_next.round_label}</p>
                    <p className="mt-2 text-lg font-medium text-fg">
                      @{cup.up_next.player1?.username || "TBD"} vs @{cup.up_next.player2?.username || "TBD"}
                    </p>
                  </div>
                )}
              </div>
            </section>
          )}

          <section className="border-t border-hairline py-20 md:py-24">
            <div className="shell">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <h2 className="text-title text-[clamp(1.75rem,1.2rem+2vw,2.5rem)]">Bracket</h2>
                {cup.progress.total > 0 && (
                  <p className="text-sm text-fg-muted tnum">
                    {cup.progress.completed} of {cup.progress.total} matches played
                  </p>
                )}
              </div>
              {rounds.length === 0 ? (
                <p className="mt-8 rounded-2xl border border-dashed border-hairline-strong px-5 py-10 text-center text-sm text-fg-muted">
                  The bracket is drawn once the desk locks the seats.
                </p>
              ) : (
                <div className="no-scrollbar mt-8 -mx-5 overflow-x-auto px-5 md:-mx-8 md:px-8">
                  <div className="flex min-w-max gap-4">
                    {rounds.map((round) => (
                      <div key={round.round_no} className="flex w-64 flex-col gap-3">
                        <div className="flex items-center justify-between">
                          <h3 className={cn("text-sm font-medium", round.state === "current" ? "text-lamp-soft" : "text-fg")}>
                            {round.label}
                          </h3>
                          <span className="text-xs text-fg-subtle tnum">
                            {round.completed}/{round.total}
                          </span>
                        </div>
                        <div className="flex flex-1 flex-col justify-around gap-3">
                          {round.matches.map((m) => (
                            <MatchCard key={m.id} match={m} />
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>

          <section className="border-t border-hairline py-20 md:py-24">
            <div className="shell grid gap-4 lg:grid-cols-2 lg:items-start">
              <div className="panel rounded-[1.75rem] p-5 sm:p-6">
                <div className="mb-5 flex items-center justify-between gap-3">
                  <h2 className="inline-flex items-center gap-2 text-subhead text-lg">
                    <Users aria-hidden="true" className="size-4 text-lamp-soft" />
                    Players
                  </h2>
                  <span className="text-xs text-fg-muted tnum">
                    {cup.players.length} / {cup.capacity}
                  </span>
                </div>
                {cup.players.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-hairline-strong px-4 py-8 text-center text-sm text-fg-muted">
                    No confirmed players yet.
                  </p>
                ) : (
                  <ul className="divide-y divide-hairline">
                    {cup.players.map((reg) => (
                      <li key={reg.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                        <div className="flex min-w-0 items-center gap-3">
                          <UserAvatar avatar={reg.avatar} alt="" size={32} />
                          <div className="min-w-0">
                            <p className="truncate text-sm text-fg">@{reg.username}</p>
                            <p className="text-xs text-fg-subtle">
                              {reg.seed ? `Seed ${reg.seed}` : "Unseeded"}
                            </p>
                          </div>
                        </div>
                        {reg.checked_in ? <Badge variant="success">Checked in</Badge> : <Badge>{reg.status}</Badge>}
                      </li>
                    ))}
                  </ul>
                )}
                {cup.waitlist.length > 0 && (
                  <p className="mt-5 border-t border-hairline pt-4 text-xs text-fg-muted">
                    Waitlist: {cup.waitlist.map((w) => `${w.position}. @${w.username}`).join(", ")}
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-4">
                <div className="panel rounded-[1.75rem] p-5 sm:p-6">
                  <h2 className="mb-5 inline-flex items-center gap-2 text-subhead text-lg">
                    <Crown aria-hidden="true" className="size-4 text-lamp-soft" />
                    Hall of fame
                  </h2>
                  {hallOfFame.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-hairline-strong px-4 py-8 text-center text-sm text-fg-muted">
                      No champions yet. The first winner goes up here.
                    </p>
                  ) : (
                    <ul className="flex flex-col gap-2">
                      {hallOfFame.map((ch) => (
                        <li key={ch.id} className="flex items-center gap-3 rounded-xl border border-hairline bg-raised/60 p-3">
                          <UserAvatar avatar={ch.avatar} alt="" size={36} />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-fg">@{ch.username}</p>
                            <p className="truncate text-xs text-fg-subtle">{ch.title}</p>
                          </div>
                          <span className="shrink-0 text-xs text-fg-muted">{ch.month}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {leaderboard.length > 0 && (
                  <div className="panel rounded-[1.75rem] p-5 sm:p-6">
                    <div className="mb-4 flex items-center justify-between gap-3">
                      <h2 className="text-subhead text-lg">XP leaders</h2>
                      {user && data?.rank ? (
                        <span className="text-xs text-fg-muted tnum">You&apos;re #{data.rank}</span>
                      ) : null}
                    </div>
                    <ol className="flex flex-col">
                      {leaderboard.map((row, idx) => (
                        <li key={row.username} className="flex items-center gap-3 py-2">
                          <span className="w-5 text-xs font-semibold text-fg-subtle tnum">{idx + 1}</span>
                          <UserAvatar avatar={row.avatar} alt="" size={24} />
                          <span className="min-w-0 flex-1 truncate text-sm text-fg">@{row.username}</span>
                          <span className="text-xs text-fg-muted tnum">{row.tier_points} XP</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>
            </div>
          </section>

          <section className="border-t border-hairline py-20 md:py-24">
            <div className="shell grid gap-10 lg:grid-cols-[1fr_1.4fr]">
              <div>
                <h2 className="text-title text-[clamp(1.75rem,1.2rem+2vw,2.5rem)]">Rules</h2>
                <p className="text-lead mt-4 max-w-sm">The short version. Ask the desk if anything is unclear.</p>
              </div>
              <Accordion>
                {CUP_RULES.map((rule, i) => (
                  <AccordionItem key={rule.q} value={`rule-${i}`}>
                    <AccordionTrigger>{rule.q}</AccordionTrigger>
                    <AccordionContent>{rule.a}</AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </div>
          </section>
        </>
      )}
    </>
  );
}
