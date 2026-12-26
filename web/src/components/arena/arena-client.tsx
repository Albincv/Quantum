"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Loader2, Trophy, XCircle } from "lucide-react";
import { cn } from "cn";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Input } from "@/components/ui/input";
import { Badge, statusVariant } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/auth-provider";
import { UserAvatar } from "@/components/account/user-avatar";
import {
  apiFetch,
  ApiError,
  sideName,
  type CupPlayer,
  type HallOfFameEntry,
  type TournamentDetail,
  type TournamentsResponse,
} from "@/lib/api";
import { cupRules } from "@/lib/data";
import { formatStampLabel12 } from "@/lib/format";
import { CupView } from "./cup-view";

type DetailResult = { id: string; tournament: TournamentDetail | null };

/** ?cup=<id>, from a shared link or the member Tournaments page. Read on the client only. */
function cupFromUrl(): string {
  if (typeof window === "undefined") return "";
  return new URLSearchParams(window.location.search).get("cup") || "";
}

const cupLink = (id: string) => `/arena?cup=${encodeURIComponent(id)}`;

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

/** The champions so far, the latest first. */
export function HallOfFame({ champions }: { champions: HallOfFameEntry[] }) {
  return (
    <div>
      <h2 className="text-title text-[clamp(1.75rem,1.2rem+2vw,2.5rem)]">Hall of fame</h2>
      {champions.length === 0 ? (
        <p className="mt-6 max-w-sm text-[0.9375rem] text-fg-muted">No champions yet. The first winner goes up here.</p>
      ) : (
        <ul className="mt-6 divide-y divide-hairline">
          {champions.map((ch) => (
            <li key={ch.id} className="flex items-center gap-4 py-4">
              <Faces side={ch} size={44} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[1.0625rem] text-fg">{sideName(ch)}</span>
                <span className="block truncate text-sm text-fg-muted">{ch.title}</span>
              </span>
              <span className="shrink-0 text-sm text-fg-subtle">{ch.month}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** How often an open page asks for news (ms): while matches are being played,
 *  and while a cup fills up or waits to start. A finished one has none. */
const NEWS_LIVE = 8_000;
const NEWS_QUIET = 30_000;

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
        // One failed refresh is no reason to take away what is on the page.
        if (active) setDetail((was) => (was?.id === selectedId && was.tournament ? was : { id: selectedId, tournament: null }));
      });
    return () => {
      active = false;
    };
  }, [selectedId, version, user?.id]);

  // News: results come in by themselves while the page is open and in view.
  const status = detail?.id === selectedId ? detail.tournament?.status : undefined;
  useEffect(() => {
    if (!selectedId || !status || status === "Completed" || status === "Cancelled") return;
    let active = true;
    let asking = false;
    let last = Date.now();
    const every = status === "Live" ? NEWS_LIVE : NEWS_QUIET;
    const ask = async () => {
      if (asking || document.hidden) return;
      asking = true;
      last = Date.now();
      try {
        const res = await apiFetch<{ tournament: TournamentDetail }>(`/api/tournaments/${selectedId}`);
        if (!active) return;
        setDetail((was) => (was?.id === selectedId && JSON.stringify(was.tournament) === JSON.stringify(res.tournament) ? was : { id: selectedId, tournament: res.tournament }));
        // The list has the cup's standing too, and a new champion.
        if (res.tournament.status !== status) setVersion((v) => v + 1);
      } catch {
        // The next one may get through.
      } finally {
        asking = false;
      }
    };
    const timer = window.setInterval(ask, every);
    const back = () => {
      if (!document.hidden && Date.now() - last > 3000) void ask();
    };
    document.addEventListener("visibilitychange", back);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", back);
    };
  }, [selectedId, status]);

  // The chosen cup's tab is never left off the edge of the row.
  const tabs = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = tabs.current;
    const tab = row?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (row && tab) row.scrollTo({ left: tab.offsetLeft - (row.clientWidth - tab.offsetWidth) / 2, behavior: "smooth" });
  }, [selectedId, data]);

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
  const rules = cup ? cupRules(cup) : [];

  const teamForm = canJoin && Boolean(user) && teams;
  const action = cup ? (
    <>
      {canJoin && !teamForm ? (
        <Button size="lg" disabled={busyAction} onClick={() => enter()}>
          {busyAction ? <Loader2 className="animate-spin" /> : <Trophy />}
          {joinLabel}
        </Button>
      ) : null}
      {you?.can_check_in ? (
        <Button size="lg" disabled={busyAction} onClick={() => void act("check-in", undefined, "Checked in. Good luck.")}>
          {busyAction ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
          Check in
        </Button>
      ) : null}
      {you?.can_withdraw ? (
        <Button
          size="lg"
          variant="secondary"
          disabled={busyAction}
          onClick={() => void act("withdraw", undefined, you.role === "partner" ? "You've left the team." : "You've withdrawn from the cup.")}
        >
          <XCircle />
          {you.role === "partner" ? "Leave the team" : teams && you.partner?.status === "Accepted" ? "Withdraw the team" : "Withdraw"}
        </Button>
      ) : null}
    </>
  ) : null;

  /** The member's own entry, or what stands between them and one. */
  const panel =
    cup && user && (entered || you?.invitations.length) ? (
      <div className="panel w-full max-w-xl rounded-[1.75rem] p-6">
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
        {entered && user ? (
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
                <Trophy className="size-4" /> {teams ? "Champions" : "Champion"}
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
        ) : null}
      </div>
    ) : teamForm ? (
      <PartnerForm busy={busyAction} submitLabel={joinLabel} pairLabel="No partner? Enter alone and we'll pair you up" onChoose={enter} />
    ) : cup && !user && cup.status !== "Completed" ? (
      <p className="text-sm text-fg-muted">
        Already in this cup?{" "}
        <button type="button" onClick={() => openAuth("login")} className="link-line text-fg outline-none focus-visible:ring-2 focus-visible:ring-focus">
          Sign in
        </button>{" "}
        to check in from your phone.
      </p>
    ) : null;

  return (
    <>
      <section className="relative isolate overflow-x-clip pt-[calc(var(--header-h)+1.25rem)] lg:pt-[calc(var(--header-h)+1.75rem)]">
        <div aria-hidden="true" className="night-glow absolute inset-x-0 top-0 -z-10 h-[60rem]" />
        {data && data.tournaments.length > 1 ? (
          <div className="wrap relative z-20">
            <div ref={tabs} role="tablist" aria-label="Cups" className="no-scrollbar -mx-5 mb-6 flex gap-1.5 overflow-x-auto px-5 lg:mx-0 lg:justify-center lg:px-0">
              {data.tournaments.map((item) => {
                const active = item.id === selectedId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setSelectedId(item.id);
                      // The address follows, so that a copied one opens this cup.
                      window.history.replaceState(null, "", cupLink(item.id));
                    }}
                    className={cn(
                      "press h-10 shrink-0 rounded-full border px-4 text-sm outline-none focus-visible:ring-2 focus-visible:ring-focus",
                      active ? "border-transparent bg-fg text-canvas" : "border-hairline-strong text-fg-muted hover:border-white/25 hover:text-fg",
                    )}
                  >
                    {item.title}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}

        {!listLoaded || (detailLoading && !cup) ? (
          <div role="status" className="shell flex min-h-[60svh] items-center gap-3 text-sm text-fg-muted">
            <Loader2 className="size-4 animate-spin text-lamp-soft" />
            Loading the cup…
          </div>
        ) : !cup ? (
          <div className="shell min-h-[50svh] pt-16 pb-20">
            <h1 className="text-title">{data && data.tournaments.length === 0 ? "No cups right now." : "The Arena is offline."}</h1>
            <p className="text-lead mt-4 max-w-lg">
              {data && data.tournaments.length === 0
                ? "The next cup is announced here and on Instagram."
                : "We can't reach the tournament desk right now. Try again in a moment."}
            </p>
          </div>
        ) : (
          <CupView
            cup={cup}
            link={cupLink(cup.id)}
            action={action}
            panel={panel}
            aside={<HallOfFame champions={data?.hall_of_fame ?? []} />}
            onSeat={canJoin && !teamForm && !busyAction ? () => enter() : undefined}
          />
        )}
      </section>

      {cup ? (
        <section className="border-t border-hairline py-16 md:py-24">
          <div className="wrap grid gap-10 lg:grid-cols-[1fr_1.4fr]">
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
      ) : null}
    </>
  );
}
