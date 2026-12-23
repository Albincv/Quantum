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
import { Input } from "@/components/ui/input";
import { Countdown, stampTime } from "@/components/home/countdown";
import { Badge, statusVariant } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/auth-provider";
import { UserAvatar } from "@/components/account/user-avatar";
import {
  apiFetch,
  ApiError,
  sideName,
  type CupPlayer,
  type TournamentDetail,
  type TournamentMatch,
  type TournamentPlayer,
  type TournamentsResponse,
} from "@/lib/api";
import { cupRules } from "@/lib/data";
import { cupWhen, formatStampLabel12, formatTime12, inr } from "@/lib/format";

type DetailResult = { id: string; tournament: TournamentDetail | null };

/** ?cup=<id> from the member Tournaments page. Read on the client only. */
function cupFromUrl(): string {
  if (typeof window === "undefined") return "";
  return new URLSearchParams(window.location.search).get("cup") || "";
}

/** A side's faces: one, or two overlapping for a team. */
function Faces({ side, size }: { side: { avatar: string; partner?: CupPlayer | null }; size: number }) {
  return (
    <span className="flex shrink-0 items-center">
      <UserAvatar avatar={side.avatar} alt="" size={size} />
      {side.partner ? (
        <span className="rounded-full ring-2 ring-raised" style={{ marginLeft: -size * 0.3 }}>
          <UserAvatar avatar={side.partner.avatar} alt="" size={size} />
        </span>
      ) : null}
    </span>
  );
}

function MatchSide({ side, score, won, bye }: { side: TournamentPlayer | null; score: number | null; won: boolean; bye: boolean }) {
  return (
    <div className="flex min-h-9 items-center justify-between gap-3 py-1.5">
      <div className="flex min-w-0 items-center gap-2">
        {side ? <Faces side={side} size={20} /> : <span className="size-5 shrink-0 rounded-full border border-dashed border-hairline-strong" />}
        <span
          className={cn(
            "min-w-0 text-[0.8125rem] leading-snug",
            won ? "font-medium text-lamp-soft" : side ? "text-fg" : "text-fg-subtle",
          )}
        >
          <span className="block truncate">{side ? `@${side.username}` : bye ? "No opponent" : "To be decided"}</span>
          {side?.partner ? <span className="block truncate">@{side.partner.username}</span> : null}
        </span>
      </div>
      <span className={cn("text-figure text-sm", won ? "text-lamp-soft" : "text-fg-muted")}>{bye ? "" : (score ?? "–")}</span>
    </div>
  );
}

function MatchCard({ match }: { match: TournamentMatch }) {
  const live = match.status === "Live";
  const bye = match.status === "Bye";
  const won = (side: TournamentPlayer | null) => Boolean(side && match.winner_registration_id === side.id);
  return (
    <div
      className={cn(
        "rounded-xl border p-3",
        live ? "border-lamp/60 bg-lamp/[0.1] shadow-[0_0_30px_-12px_rgb(var(--lamp-rgb)/0.7)]" : "border-hairline bg-raised/70",
      )}
    >
      <MatchSide side={match.player1} score={match.score1} won={won(match.player1)} bye={bye} />
      <div className="border-t border-hairline" />
      <MatchSide side={match.player2} score={match.score2} won={won(match.player2)} bye={bye} />
      <div className="mt-2 flex items-center justify-between text-[0.6875rem] text-fg-subtle">
        <span className={live ? "text-lamp-soft" : undefined}>
          {bye ? "Straight through" : match.walkover ? "Walkover" : match.status}
        </span>
        {match.scheduled_at && <span className="tnum">{formatTime12(match.scheduled_at.split(" ")[1])}</span>}
      </div>
    </div>
  );
}

/**
 * Choosing the second player for a 2v2 cup: name them, or ask to be paired
 * with someone else who is on their own.
 */
function PartnerForm({
  busy,
  submitLabel,
  pairLabel,
  onChoose,
}: {
  busy: boolean;
  submitLabel: string;
  /** Left out while the member is already waiting to be paired. */
  pairLabel?: string;
  onChoose: (partner: string) => void;
}) {
  const [name, setName] = useState("");
  return (
    <form
      className="flex w-full max-w-md flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        onChoose(name.trim());
      }}
    >
      <label htmlFor="partner-name" className="text-[0.8125rem] font-medium text-fg-muted">
        Your partner&apos;s username
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          id="partner-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="@username"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={20}
          required
          className="h-12 text-base sm:flex-1"
        />
        <Button type="submit" size="lg" disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : null}
          {submitLabel}
        </Button>
      </div>
      {pairLabel ? (
        <Button variant="ghost" className="self-start px-0 hover:bg-transparent" disabled={busy} onClick={() => onChoose("")}>
          {pairLabel}
        </Button>
      ) : null}
    </form>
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
      // The server puts the cup that matters most first: live, then the soonest.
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

  /** Every action on the cup: it runs, says what happened, and reloads the cup. */
  async function act(path: string, body: object | undefined, success: string) {
    if (!cup) return;
    if (!user) {
      openAuth();
      notify("Sign in or create a free account to enter the cup.");
      return;
    }
    setBusyAction(true);
    try {
      await apiFetch(`/api/tournaments/${cup.id}/${path}`, { method: "POST", body: body && JSON.stringify(body) });
      setVersion((v) => v + 1);
      await refreshMe();
      notify(success);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : "Could not update your entry.", "error");
    } finally {
      setBusyAction(false);
    }
  }

  const teams = cup?.team_size === 2;
  const enter = (partner = "") =>
    void act(
      "join",
      { partner },
      !teams
        ? "You're in. The desk will confirm your seat."
        : partner
          ? "You're in. Your partner can accept in the Arena."
          : "You're in. We'll pair you with the next player on their own.",
    );
  const choosePartner = (partner: string) =>
    void act("partner", { partner }, partner ? "Invitation sent. They can accept in the Arena." : "We'll pair you with the next player on their own.");

  const you = cup?.you ?? null;
  const registration = you?.registration ?? null;
  const entered = registration && registration.status !== "Withdrawn" ? registration : null;
  const seated = cup?.entries ?? 0;
  const capacity = cup?.capacity ?? 0;
  const full = capacity > 0 && seated >= capacity;
  // The server decides for a member; anyone else is asked to sign in first.
  const canJoin = Boolean(cup?.registration_open) && (!user || Boolean(you?.can_register));
  const joinLabel = full ? "Join the waitlist" : teams ? "Enter as a team" : "Claim a seat";
  const start = cup?.countdown && ["Open", "Closed"].includes(cup.status) ? stampTime(cup.starts_at) : null;
  const rules = cup ? cupRules(cup) : [];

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
            Arena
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
                  ? "The next cup is announced here and on Instagram."
                  : "We can't reach the tournament desk right now. Try again in a moment."}
              </p>
            </div>
          ) : (
            <div className="mt-10 grid gap-10 lg:grid-cols-[1.3fr_1fr] lg:items-end">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={statusVariant(cup.status_label)}>{cup.status_label}</Badge>
                  <Badge>{cup.game}</Badge>
                  <Badge>{teams ? "2v2" : "1v1"}</Badge>
                </div>
                <h1 className="text-display mt-6 max-w-[13ch] text-[clamp(2.5rem,1.3rem+4.6vw,5.25rem)]">
                  {cup.title}
                </h1>
                <p className="text-lead mt-5 max-w-lg">
                  {teams ? "Two against two" : "One against one"}, single elimination.
                  {cup.starts_at && !["Live", "Completed"].includes(cup.status) ? " Check-in closes 15 minutes before the start." : ""}
                </p>

                {start !== null ? (
                  <Countdown
                    to={start}
                    label="Starts in"
                    after={<p className="text-[1.0625rem] text-fg">Starting any minute.</p>}
                    className="mt-8"
                    digitsClassName="text-[2.25rem] text-fg sm:text-[2.75rem]"
                  />
                ) : null}

                <dl className="mt-8 grid max-w-xl grid-cols-2 gap-px overflow-hidden rounded-2xl border border-hairline bg-hairline sm:grid-cols-4">
                  {[
                    { k: cupWhen(cup).label, v: cupWhen(cup).value },
                    { k: "Entry", v: cup.entry_fee > 0 ? `${inr(cup.entry_fee)}${teams ? " each" : ""}` : "Free" },
                    { k: teams ? "Teams" : "Seats", v: `${seated} / ${capacity}` },
                    { k: "Prize", v: cup.prize },
                  ].map((stat) => (
                    <div key={stat.k} className="flex flex-col gap-1 bg-canvas/80 p-4">
                      <dt className="text-xs text-fg-subtle">{stat.k}</dt>
                      <dd className="text-sm text-fg tnum">{stat.v}</dd>
                    </div>
                  ))}
                </dl>

                <div className="mt-8 flex flex-col items-start gap-3">
                  {canJoin && user && teams ? (
                    <PartnerForm
                      busy={busyAction}
                      submitLabel={joinLabel}
                      pairLabel="No partner? Enter alone and we'll pair you up"
                      onChoose={enter}
                    />
                  ) : canJoin ? (
                    <Button size="lg" disabled={busyAction} onClick={() => enter()}>
                      {busyAction ? <Loader2 className="animate-spin" /> : <Trophy />}
                      {joinLabel}
                    </Button>
                  ) : null}
                  {you?.can_check_in || you?.can_withdraw ? (
                    <div className="flex flex-wrap gap-2">
                      {you.can_check_in && (
                        <Button size="lg" disabled={busyAction} onClick={() => void act("check-in", undefined, "Checked in. Good luck.")}>
                          {busyAction ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
                          Check in
                        </Button>
                      )}
                      {you.can_withdraw && (
                        <Button
                          size="lg"
                          variant="secondary"
                          disabled={busyAction}
                          onClick={() =>
                            void act("withdraw", undefined, you.role === "partner" ? "You've left the team." : "You've withdrawn from the cup.")
                          }
                        >
                          <XCircle />
                          {you.role === "partner" ? "Leave the team" : teams && you.partner?.status === "Accepted" ? "Withdraw the team" : "Withdraw"}
                        </Button>
                      )}
                    </div>
                  ) : null}
                </div>
              </div>

              {/* Your entry */}
              <div className="panel rounded-[1.75rem] p-6">
                <h2 className="text-subhead">Your entry</h2>
                {you?.invitations.map((invitation) => (
                  <div key={invitation.registration_id} className="mt-4 rounded-xl border border-lamp/30 bg-lamp/[0.06] p-4">
                    <p className="flex items-center gap-2.5 text-sm text-fg">
                      <UserAvatar avatar={invitation.avatar} alt="" size={28} />
                      @{invitation.username} wants you as their partner.
                    </p>
                    <div className="mt-3 flex gap-2">
                      <Button
                        size="sm"
                        disabled={busyAction}
                        onClick={() => void act(`invitations/${invitation.registration_id}`, { answer: "accept" }, `You're on a team with @${invitation.username}.`)}
                      >
                        Join the team
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busyAction}
                        onClick={() => void act(`invitations/${invitation.registration_id}`, { answer: "decline" }, "Invitation declined.")}
                      >
                        Decline
                      </Button>
                    </div>
                  </div>
                ))}
                {!user ? (
                  <div className="mt-4 flex flex-col items-start gap-4">
                    <p className="text-sm leading-relaxed text-fg-muted">
                      Sign in to enter, see your seed and check in from your phone.
                    </p>
                    <Button size="sm" onClick={() => openAuth("login")}>
                      Sign in
                    </Button>
                  </div>
                ) : entered ? (
                  <div className="mt-4 flex flex-col gap-4">
                    <div className="flex items-center justify-between gap-3">
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Faces
                          side={{ avatar: user.avatar ?? "", partner: you?.partner?.status === "Accepted" ? you.partner.player : null }}
                          size={32}
                        />
                        <span className="min-w-0 text-sm font-medium text-fg">
                          <span className="block truncate">@{user.username}</span>
                          {you?.partner?.status === "Accepted" && you.partner.player ? (
                            <span className="block truncate">@{you.partner.player.username}</span>
                          ) : null}
                        </span>
                      </span>
                      <Badge variant={statusVariant(entered.status)}>{entered.status === "NoShow" ? "Absent" : cup.status === "Completed" ? "Played" : entered.status}</Badge>
                    </div>
                    {you?.can_choose_partner ? (
                      <>
                        <p className="text-sm text-fg-muted">
                          {you.partner?.status === "Invited" && you.partner.player
                            ? `Waiting for @${you.partner.player.username} to accept. You can ask someone else instead.`
                            : you.partner?.status === "Looking"
                              ? "We'll pair you with the next player who enters on their own. Found someone? Name them here."
                              : "Your team needs a second player before the desk can confirm it."}
                        </p>
                        <PartnerForm
                          key={you.partner?.status}
                          busy={busyAction}
                          submitLabel="Invite"
                          pairLabel={you.partner?.status === "Looking" ? undefined : "Pair me with someone instead"}
                          onChoose={choosePartner}
                        />
                      </>
                    ) : (
                      <p className="text-sm text-fg-muted">
                        {entered.status === "Waitlist"
                          ? you?.waitlist_position
                            ? `Number ${you.waitlist_position} on the waitlist.`
                            : "On standby. The desk may call you up if someone is absent."
                          : entered.status === "Pending"
                            ? `The desk will confirm your ${teams ? "team" : "seat"}.`
                            : entered.status === "Rejected"
                              ? "The desk couldn't take this entry. Message us if that's a surprise."
                              : entered.status === "NoShow"
                                ? "You were marked absent for this cup."
                                : cup.status === "Completed"
                                  ? "This cup is over."
                                  : [
                                    entered.seed ? `Seed ${entered.seed}` : null,
                                    entered.team_checked_in
                                      ? "Checked in"
                                      : entered.checked_in
                                        ? "You're checked in. Your partner isn't yet"
                                        : you?.check_in_note || (you?.can_check_in ? "Check in when you arrive" : null),
                                  ]
                                    .filter(Boolean)
                                    .map((line) => String(line).replace(/\.$/, ""))
                                    .join(". ") || "You're in"}
                      </p>
                    )}
                    {you?.journey?.champion ? (
                      <p className="inline-flex items-center gap-2 text-sm text-lamp-soft">
                        <Crown className="size-4" /> {teams ? "Champions" : "Champion"}
                      </p>
                    ) : you?.journey?.ended && you.journey.reached ? (
                      <p className="text-sm text-fg-muted">Out in the {you.journey.reached.toLowerCase()}.</p>
                    ) : null}
                    {you?.next_match && (
                      <div className="rounded-xl border border-lamp/25 bg-lamp/[0.06] p-3.5">
                        <p className="text-xs text-lamp-soft">
                          {you.next_match.status === "Live" ? "On now" : "Next match"}: {you.next_match.round_label}
                        </p>
                        <p className="mt-1 text-sm text-fg">
                          {sideName(you.next_match.player1)} <span className="text-fg-subtle">vs</span> {sideName(you.next_match.player2)}
                        </p>
                        {you.next_match.scheduled_at && (
                          <p className="mt-1 text-xs text-fg-subtle tnum">{formatStampLabel12(you.next_match.scheduled_at)}</p>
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
                      {sideName(cup.now_playing.player1)} <span className="text-fg-subtle">vs</span> {sideName(cup.now_playing.player2)}
                    </p>
                  </div>
                )}
                {cup.up_next && (
                  <div className="panel rounded-[1.75rem] p-5">
                    <p className="text-xs text-fg-subtle">Up next: {cup.up_next.round_label}</p>
                    <p className="mt-2 text-lg font-medium text-fg">
                      {sideName(cup.up_next.player1)} <span className="text-fg-subtle">vs</span> {sideName(cup.up_next.player2)}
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
                          {round.total > 0 ? (
                            <span className="text-xs text-fg-subtle tnum">
                              {round.completed}/{round.total}
                            </span>
                          ) : null}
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
                    {teams ? "Teams" : "Players"}
                  </h2>
                  <span className="text-xs text-fg-muted tnum">
                    {cup.players.length} / {cup.capacity}
                  </span>
                </div>
                {cup.players.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-hairline-strong px-4 py-8 text-center text-sm text-fg-muted">
                    No confirmed {teams ? "teams" : "players"} yet.
                  </p>
                ) : (
                  <ul className="divide-y divide-hairline">
                    {cup.players.map((reg) => (
                      <li key={reg.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                        <div className="flex min-w-0 items-center gap-3">
                          <Faces side={reg} size={32} />
                          <div className="min-w-0">
                            <p className="truncate text-sm text-fg">{sideName(reg)}</p>
                            <p className="text-xs text-fg-subtle">
                              {reg.seed ? `Seed ${reg.seed}` : "Unseeded"}
                            </p>
                          </div>
                        </div>
                        {reg.status === "NoShow" ? (
                          <Badge>Absent</Badge>
                        ) : reg.checked_in ? (
                          <Badge variant="success">Checked in</Badge>
                        ) : (
                          <Badge>{reg.status}</Badge>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {cup.waitlist.length > 0 && (
                  <p className="mt-5 border-t border-hairline pt-4 text-xs text-fg-muted">
                    Waitlist: {cup.waitlist.map((w) => `${w.position}. ${sideName(w)}`).join(", ")}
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
                          <Faces side={ch} size={36} />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-fg">{sideName(ch)}</p>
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
                {rules.map((rule, i) => (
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
