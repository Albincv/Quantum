"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { CalendarClock, ChevronDown, Loader2, Play, Plus, Trophy } from "lucide-react";
import { cn } from "cn";
import { Badge, statusVariant } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { formatEnd12, formatStampLabel12, formatTime12, inr } from "@/lib/format";

/* ------------------------------------------------------------------ types */

export type AdminCup = {
  id: string;
  title: string;
  game: string;
  format: string;
  /** Players on a side: 1 for 1v1, 2 for 2v2. */
  team_size: number;
  status: string;
  status_label: string;
  enabled: boolean;
  starts_at: string | null;
  countdown: boolean;
  date_passed: boolean;
  entry_fee: number;
  prize: string;
  capacity: number;
  seated: number;
  approved: number;
  pending: number;
  waitlist: number;
  /** Matches in the bracket; 0 before the draw. */
  bracket: number;
  registration_open: boolean;
  champion_username: string | null;
  /** The hours the room is kept for the cup, and whoever else has it then. */
  room: { from: string; until: string; clashes: { name: string; reference: string | null; from: string; until: string }[] } | null;
};

export type AdminRegistration = {
  id: string;
  tournament_id: string;
  status: string;
  seed: number | null;
  name: string;
  username: string;
  partner_name: string | null;
  partner_username: string | null;
  /** null in a 1v1 cup. */
  partner_status: "None" | "Looking" | "Invited" | "Accepted" | null;
  /** Everyone the entry needs has said yes. */
  complete: boolean;
  checked_in: boolean;
  half_checked_in: boolean;
  /** In the bracket with a match still to come. */
  playing: boolean;
  has_played: boolean;
};

export type AdminMatch = {
  id: string;
  tournament_id: string;
  round_label: string;
  match_no: number;
  status: string;
  walkover: boolean;
  scheduled_at: string | null;
  player1_registration_id: string | null;
  player2_registration_id: string | null;
  player1_name: string | null;
  player2_name: string | null;
  score1: number | null;
  score2: number | null;
  can_undo: boolean;
};

/** GET /api/admin/tournaments: three flat lists, grouped by cup here. */
export type AdminTournamentsSnapshot = {
  tournaments: AdminCup[];
  registrations: AdminRegistration[];
  matches: AdminMatch[];
};

/** What the desk lends the panel: one place for errors, toasts and reloads. */
type Desk = {
  busyKey: string;
  run: (key: string, path: string, body: unknown, success: string, fallback: string) => Promise<boolean>;
  confirm: (question: { title: string; body: string; action: string; run: () => Promise<void> }) => void;
};

/** The games a cup is played on. The game decides the format, as it does on the server. */
export const CUP_GAMES = [
  { game: "Mortal Kombat 1", format: "1v1" },
  { game: "WWE 2K26", format: "2v2" },
  { game: "EA FC 26", format: "2v2" },
  { game: "UFC 5", format: "1v1" },
  { game: "Gran Turismo 7", format: "1v1" },
] as const;

const SEATS = [2, 3, 4, 5, 6, 7, 8];

const toInput = (stamp: string | null) => (stamp ? stamp.replace(" ", "T") : "");
const sideName = (reg: AdminRegistration) =>
  reg.partner_status === "Accepted" && reg.partner_username ? `@${reg.username} & @${reg.partner_username}` : `@${reg.username}`;

function ListTitle({ children }: { children: ReactNode }) {
  return <h3 className="mb-2 text-[0.8125rem] font-medium text-fg-muted">{children}</h3>;
}

/* ------------------------------------------------------------------ a new cup */

function NewCup({ desk, onDone }: { desk: Desk; onDone: () => void }) {
  const [game, setGame] = useState<string>(CUP_GAMES[0].game);
  const [title, setTitle] = useState("");
  const [prize, setPrize] = useState("");
  const [fee, setFee] = useState("150");
  const [seats, setSeats] = useState("8");
  const [start, setStart] = useState("");
  const [enabled, setEnabled] = useState(true);
  const teams = CUP_GAMES.find((row) => row.game === game)?.format === "2v2";

  async function submit(event: FormEvent) {
    event.preventDefault();
    const ok = await desk.run(
      "cup-new",
      "/api/admin/tournaments",
      { game, title, prize, entry_fee: Number(fee), capacity: Number(seats), starts_at: start, enabled },
      enabled ? "Cup added. It's on the site now." : "Cup added. Switch it on when you're ready.",
      "Could not add the cup.",
    );
    if (ok) onDone();
  }

  return (
    <form onSubmit={submit} className="surface grid gap-4 rounded-2xl p-5 sm:grid-cols-2 sm:p-6 lg:grid-cols-3">
      <Field label="Game" htmlFor="cup-game" hint={teams ? "2v2, played in teams of two" : "1v1, one player a side"}>
        <NativeSelect
          id="cup-game"
          value={game}
          onChange={(e) => {
            setGame(e.target.value);
            setSeats(CUP_GAMES.find((row) => row.game === e.target.value)?.format === "2v2" ? "4" : "8");
          }}
        >
          {CUP_GAMES.map((row) => (
            <option key={row.game} value={row.game}>
              {row.game} ({row.format})
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="Name" htmlFor="cup-name">
        <Input id="cup-name" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="MK1 February Cup" minLength={3} maxLength={80} required />
      </Field>
      <Field label="Prize" htmlFor="cup-prize">
        <Input id="cup-prize" value={prize} onChange={(e) => setPrize(e.target.value)} placeholder="₹3,000 prize pool" minLength={2} maxLength={80} required />
      </Field>
      <Field label="Entry fee per player (₹)" htmlFor="cup-fee">
        <Input id="cup-fee" type="number" min={0} max={100000} value={fee} onChange={(e) => setFee(e.target.value)} required />
      </Field>
      <Field label={teams ? "Teams" : "Players"} htmlFor="cup-seats">
        <NativeSelect id="cup-seats" value={seats} onChange={(e) => setSeats(e.target.value)}>
          {SEATS.map((n) => (
            <option key={n} value={n}>
              {teams ? `${n} teams (${n * 2} players)` : `${n} players`}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field
        label="Start (optional)"
        htmlFor="cup-start"
        hint={start ? "The site counts down to it" : "No date, no countdown"}
      >
        <Input id="cup-start" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
      </Field>
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-hairline pt-4 sm:col-span-2 lg:col-span-3">
        <span className="inline-flex items-center gap-3 text-sm text-fg">
          <Switch checked={enabled} onCheckedChange={setEnabled} aria-labelledby="cup-new-on" />
          <span id="cup-new-on">Show it on the site and take entries</span>
        </span>
        <span className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={desk.busyKey === "cup-new"}>
            {desk.busyKey === "cup-new" ? <Loader2 className="animate-spin" /> : null}
            Add cup
          </Button>
        </span>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ one cup */

/** The start date, and whether the site counts down to it. */
function CupDate({ cup, desk }: { cup: AdminCup; desk: Desk }) {
  const [start, setStart] = useState(toInput(cup.starts_at));
  const key = `cup-${cup.id}`;
  const busy = desk.busyKey === key;
  const save = (body: object, success: string) =>
    desk.run(key, `/api/admin/tournaments/${cup.id}`, body, success, "Could not change the cup.");
  const locked = cup.status === "Live";

  return (
    <div className="flex flex-wrap items-end gap-x-6 gap-y-4 rounded-xl border border-hairline bg-white/[0.02] p-4">
      <Field label="Start date and time" htmlFor={`start-${cup.id}`}>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            id={`start-${cup.id}`}
            type="datetime-local"
            value={start}
            disabled={locked}
            onChange={(e) => setStart(e.target.value)}
            className="w-60"
          />
          <Button
            size="sm"
            variant="secondary"
            disabled={busy || locked || !start || start === toInput(cup.starts_at)}
            onClick={() => void save({ starts_at: start }, "Start date saved.")}
          >
            Save date
          </Button>
          {cup.starts_at && !cup.bracket ? (
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={async () => {
                if (await save({ starts_at: "" }, "Date removed. The cup runs without a countdown.")) setStart("");
              }}
            >
              No date
            </Button>
          ) : null}
        </div>
      </Field>
      <span className="inline-flex h-11 items-center gap-3 text-sm">
        <Switch
          checked={cup.countdown && Boolean(cup.starts_at)}
          disabled={busy || !cup.starts_at}
          aria-labelledby={`countdown-${cup.id}`}
          onCheckedChange={(next) =>
            void save({ countdown: next }, next ? "The site counts down to the start." : "Countdown hidden.")
          }
        />
        <span id={`countdown-${cup.id}`} className={cup.starts_at ? "text-fg" : "text-fg-subtle"}>
          Countdown on the site
        </span>
      </span>
    </div>
  );
}

function CupDetails({ cup, desk }: { cup: AdminCup; desk: Desk }) {
  const [title, setTitle] = useState(cup.title);
  const [prize, setPrize] = useState(cup.prize);
  const [fee, setFee] = useState(String(cup.entry_fee));
  const [seats, setSeats] = useState(String(cup.capacity));
  const teams = cup.team_size === 2;
  const key = `cup-${cup.id}`;

  return (
    <details className="group">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-md text-[0.8125rem] font-medium text-fg-muted outline-none hover:text-fg focus-visible:ring-2 focus-visible:ring-focus [&::-webkit-details-marker]:hidden">
        <ChevronDown aria-hidden="true" className="size-4 transition-transform group-open:rotate-180" />
        Name, prize, fee and seats
      </summary>
      <form
        className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
        onSubmit={(event) => {
          event.preventDefault();
          void desk.run(
            key,
            `/api/admin/tournaments/${cup.id}`,
            { title, prize, entry_fee: Number(fee), capacity: Number(seats) },
            "Cup saved.",
            "Could not save the cup.",
          );
        }}
      >
        <Field label="Name" htmlFor={`title-${cup.id}`}>
          <Input id={`title-${cup.id}`} value={title} onChange={(e) => setTitle(e.target.value)} minLength={3} maxLength={80} required />
        </Field>
        <Field label="Prize" htmlFor={`prize-${cup.id}`}>
          <Input id={`prize-${cup.id}`} value={prize} onChange={(e) => setPrize(e.target.value)} minLength={2} maxLength={80} required />
        </Field>
        <Field label="Entry fee per player (₹)" htmlFor={`fee-${cup.id}`}>
          <Input id={`fee-${cup.id}`} type="number" min={0} max={100000} value={fee} onChange={(e) => setFee(e.target.value)} required />
        </Field>
        <Field label={teams ? "Teams" : "Players"} htmlFor={`seats-${cup.id}`}>
          <NativeSelect id={`seats-${cup.id}`} value={seats} disabled={cup.bracket > 0} onChange={(e) => setSeats(e.target.value)}>
            {SEATS.map((n) => (
              <option key={n} value={n}>
                {teams ? `${n} teams (${n * 2} players)` : `${n} players`}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <div className="sm:col-span-2 lg:col-span-4">
          <Button type="submit" size="sm" variant="secondary" disabled={desk.busyKey === key}>
            Save changes
          </Button>
        </div>
      </form>
    </details>
  );
}

function EntryRow({ cup, reg, canReplace, desk }: { cup: AdminCup; reg: AdminRegistration; canReplace: boolean; desk: Desk }) {
  const [partner, setPartner] = useState("");
  const key = `reg-${reg.id}`;
  const busy = desk.busyKey === key;
  const drawn = cup.bracket > 0;
  const over = cup.status === "Completed";
  const name = sideName(reg);
  const act = (action: string, success: string, extra: object = {}) =>
    desk.run(key, `/api/admin/tournaments/${cup.id}/registrations/${reg.id}`, { action, ...extra }, success, "Could not change that entry.");
  const waiting = ["Pending", "Waitlist"].includes(reg.status);
  const active = waiting || reg.status === "Approved";
  const seatFree = reg.status !== "Waitlist" || cup.seated < cup.capacity;

  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-xl border border-hairline bg-white/[0.02] px-4 py-2.5">
      <div className="min-w-0 text-sm">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-fg">{name}</span>
          <Badge variant={statusVariant(reg.status)}>{reg.status === "NoShow" ? "Absent" : reg.status}</Badge>
          {active && !reg.complete ? (
            <Badge>
              {reg.partner_status === "Invited"
                ? `Waiting for @${reg.partner_username}`
                : reg.partner_status === "Looking"
                  ? "Wants to be paired"
                  : "Needs a partner"}
            </Badge>
          ) : null}
        </p>
        <p className="mt-0.5 text-xs text-fg-subtle">
          {[
            reg.partner_status === "Accepted" && reg.partner_name ? `${reg.name} & ${reg.partner_name}` : reg.name,
            reg.seed ? `seed ${reg.seed}` : null,
            reg.checked_in ? "checked in" : reg.half_checked_in ? "one of two checked in" : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>

      {active && !over ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {!drawn && !reg.complete ? (
            <form
              className="flex items-center gap-1.5"
              onSubmit={(event) => {
                event.preventDefault();
                void act("partner", "Team complete.", { partner });
              }}
            >
              <Input
                value={partner}
                onChange={(e) => setPartner(e.target.value)}
                placeholder="Partner's username"
                aria-label={`Partner for @${reg.username}`}
                className="h-9 w-44 text-[0.8125rem]"
                required
              />
              <Button type="submit" size="sm" variant="secondary" disabled={busy}>
                Add partner
              </Button>
            </form>
          ) : null}
          {!drawn && waiting && reg.complete ? (
            <Button size="sm" disabled={busy || !seatFree} onClick={() => void act("approve", `${name} approved.`)}>
              Approve
            </Button>
          ) : null}
          {reg.status === "Approved" && !reg.has_played && (!drawn || reg.playing) ? (
            <Button
              size="sm"
              variant={reg.checked_in ? "ghost" : "secondary"}
              disabled={busy}
              onClick={() =>
                void (reg.checked_in
                  ? act("undo-check-in", `${name} is no longer checked in.`)
                  : act("check-in", `${name} checked in.`))
              }
            >
              {reg.checked_in ? "Undo check-in" : "Check in"}
            </Button>
          ) : null}
          {!drawn ? (
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() =>
                desk.confirm({
                  title: `Reject ${name}?`,
                  body: `They lose their place in ${cup.title} and can't enter it again. The next on the waitlist takes the seat.`,
                  action: "Reject",
                  run: async () => void (await act("reject", `${name} rejected.`)),
                })
              }
            >
              Reject
            </Button>
          ) : null}
          {drawn && reg.playing && reg.status === "Approved" ? (
            <>
              {canReplace && !reg.has_played ? (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() =>
                    desk.confirm({
                      title: `Replace ${name}?`,
                      body: "The first on the waitlist takes their place in the bracket.",
                      action: "Replace",
                      run: async () => void (await act("replace", `${name} replaced.`)),
                    })
                  }
                >
                  Replace
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() =>
                  desk.confirm({
                    title: `${name} not here?`,
                    body: "They're out, and whoever they were due to play goes through without a match.",
                    action: "Mark absent",
                    run: async () => void (await act("no-show", `${name} marked absent.`)),
                  })
                }
              >
                Absent
              </Button>
            </>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

function MatchRow({ cup, match, desk }: { cup: AdminCup; match: AdminMatch; desk: Desk }) {
  const [one, setOne] = useState("");
  const [two, setTwo] = useState("");
  const key = `match-${match.id}`;
  const busy = desk.busyKey === key;
  const act = (body: object, success: string) =>
    desk.run(key, `/api/admin/tournaments/${cup.id}/matches/${match.id}`, body, success, "Could not change that match.");
  const names = [match.player1_name ?? "To be decided", match.player2_name ?? "To be decided"];
  const ready = Boolean(match.player1_registration_id && match.player2_registration_id);
  const open = ["Scheduled", "Live"].includes(match.status);

  return (
    <li
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3",
        match.status === "Live" ? "border-violet/50 bg-violet/[0.08]" : "border-hairline bg-white/[0.02]",
      )}
    >
      <div className="min-w-0 text-sm">
        <p className={match.player1_name || match.player2_name ? "text-fg" : "text-fg-subtle"}>
          {names[0]} <span className="text-fg-subtle">vs</span> {names[1]}
        </p>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-fg-subtle tnum">
          {match.round_label}, match {match.match_no}
          {open && match.scheduled_at ? ` · ${formatTime12(match.scheduled_at.split(" ")[1])}` : ""}
          <Badge variant={statusVariant(match.status)}>{match.walkover ? "Walkover" : match.status}</Badge>
          {match.status === "Completed" && !match.walkover ? (
            <span className="font-mono text-fg-muted">
              {match.score1 ?? 0}–{match.score2 ?? 0}
            </span>
          ) : null}
        </p>
      </div>
      {open && ready ? (
        <form
          className="flex flex-wrap items-center gap-1.5"
          onSubmit={async (event) => {
            event.preventDefault();
            await act({ action: "result", score1: one, score2: two }, match.round_label === "Final" ? "Result recorded. The cup has its champion." : "Result recorded. The winner goes through.");
          }}
        >
          {match.status === "Scheduled" ? (
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => void act({ action: "start" }, "Match started.")}>
              Start
            </Button>
          ) : null}
          <Input
            type="number"
            min={0}
            max={99}
            value={one}
            required
            aria-label={`Score for ${names[0]}`}
            onChange={(e) => setOne(e.target.value)}
            className="h-9 w-14 px-1 text-center font-mono"
          />
          <span aria-hidden="true" className="text-fg-subtle">
            –
          </span>
          <Input
            type="number"
            min={0}
            max={99}
            value={two}
            required
            aria-label={`Score for ${names[1]}`}
            onChange={(e) => setTwo(e.target.value)}
            className="h-9 w-14 px-1 text-center font-mono"
          />
          <Button type="submit" size="sm" disabled={busy}>
            Record
          </Button>
        </form>
      ) : match.can_undo ? (
        <Button
          size="sm"
          variant="ghost"
          disabled={busy}
          onClick={() =>
            desk.confirm({
              title: "Take this result back?",
              body: `${names[0]} vs ${names[1]} goes back to not played, and the winner steps back a round.`,
              action: "Undo result",
              run: async () => {
                if (await act({ action: "undo" }, "Result taken back.")) {
                  setOne("");
                  setTwo("");
                }
              },
            })
          }
        >
          Undo
        </Button>
      ) : null}
    </li>
  );
}

function CupCard({ cup, registrations, matches, desk }: { cup: AdminCup; registrations: AdminRegistration[]; matches: AdminMatch[]; desk: Desk }) {
  const key = `cup-${cup.id}`;
  const busy = desk.busyKey === key;
  const path = `/api/admin/tournaments/${cup.id}`;
  const kind = cup.team_size === 2 ? "teams" : "players";
  const drawn = cup.bracket > 0;
  const over = cup.status === "Completed";
  const entries = registrations.filter((reg) => reg.status !== "Withdrawn");
  const unclaimed = registrations.filter((reg) => reg.status === "Approved" && !reg.checked_in).length;
  const canReplace = registrations.some((reg) => reg.status === "Waitlist" && reg.complete);

  const where = over
    ? "Finished. It stays on the Arena page while it's on."
    : !cup.enabled
      ? "Off. Nobody sees it on the site, and nobody can enter."
      : cup.date_passed
        ? "Its start has passed without a bracket. Draw it now, or choose a new date."
        : cup.starts_at
          ? `On the site, ${cup.countdown ? "counting down to" : "starting"} ${formatStampLabel12(cup.starts_at)}.`
          : "On the site, without a date or a countdown.";

  return (
    <section aria-labelledby={`cup-title-${cup.id}`} className="surface flex flex-col gap-6 rounded-2xl p-5 sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id={`cup-title-${cup.id}`} className="text-heading text-lg">
              {cup.title}
            </h2>
            <Badge variant={cup.status_label === "Date passed" ? "danger" : statusVariant(cup.status_label)}>{cup.status_label}</Badge>
          </div>
          <p className="mt-1 text-xs text-fg-muted tnum">
            {cup.game} · {cup.team_size === 2 ? "2v2" : "1v1"} · {cup.approved}/{cup.capacity} {kind} approved
            {cup.pending ? ` · ${cup.pending} pending` : ""}
            {cup.waitlist ? ` · ${cup.waitlist} waiting` : ""} · {inr(cup.entry_fee)} each · {cup.prize}
          </p>
          <p className="mt-3 text-sm text-fg-muted">
            {cup.champion_username ? <span className="text-fg">Won by {cup.champion_username}. </span> : null}
            {where}
            {cup.room
              ? ` The room is kept for it from ${formatTime12(cup.room.from)}${cup.room.until === "00:00" ? " until closing" : `, and can be booked again from ${formatEnd12(cup.room.until)}`}.`
              : ""}
          </p>
          {cup.room?.clashes.map((clash) => (
            <p key={`${clash.name}${clash.from}`} role="alert" className="mt-2 text-sm text-danger">
              {clash.name}
              {clash.reference ? ` (${clash.reference})` : ""} has the room from {clash.from} to {clash.until}. Move one of them.
            </p>
          ))}
        </div>
        <Switch
          checked={cup.enabled}
          disabled={busy || cup.status === "Live"}
          aria-label={`${cup.title} on the site`}
          onCheckedChange={(next) =>
            void desk.run(
              key,
              path,
              { enabled: next },
              next ? `${cup.title} is on.` : `${cup.title} is off. Its entries are kept.`,
              "Could not switch the cup.",
            )
          }
        />
      </div>

      {!over ? (
        <>
          <CupDate key={cup.starts_at ?? "none"} cup={cup} desk={desk} />
          <CupDetails key={`${cup.title}|${cup.prize}|${cup.entry_fee}|${cup.capacity}`} cup={cup} desk={desk} />
        </>
      ) : null}

      {!over && !drawn && cup.enabled ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            size="sm"
            disabled={busy || cup.approved < 2}
            onClick={() =>
              desk.confirm({
                title: "Draw the bracket?",
                body: `This locks in the ${cup.approved} approved ${kind}${unclaimed ? ` (${unclaimed} not checked in yet)` : ""} and closes entries for good.`,
                action: "Draw bracket",
                run: async () => void (await desk.run(key, `${path}/bracket`, {}, "Bracket drawn.", "Could not draw the bracket.")),
              })
            }
          >
            <Trophy />
            Draw bracket
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={busy || cup.date_passed}
            onClick={() =>
              void desk.run(
                key,
                `${path}/status`,
                { status: cup.status === "Open" ? "Closed" : "Open" },
                cup.status === "Open" ? "Entries closed." : "Entries open.",
                "Could not change the entries.",
              )
            }
          >
            {cup.status === "Open" ? "Close entries" : "Open entries"}
          </Button>
          {unclaimed > 0 && unclaimed < cup.approved ? (
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() =>
                desk.confirm({
                  title: "Release the unclaimed seats?",
                  body: `${unclaimed} approved ${kind} haven't checked in. They lose their seats, and the waitlist moves up.`,
                  action: "Release seats",
                  run: async () => void (await desk.run(key, `${path}/release`, {}, "Seats released.", "Could not release the seats.")),
                })
              }
            >
              Release unclaimed seats
            </Button>
          ) : null}
          {cup.approved < 2 ? <span className="text-xs text-fg-subtle">Approve two {kind} to draw the bracket.</span> : null}
        </div>
      ) : null}

      {entries.length > 0 ? (
        <div>
          <ListTitle>{cup.team_size === 2 ? "Teams" : "Players"}</ListTitle>
          <ul className="flex flex-col gap-1.5">
            {entries.map((reg) => (
              <EntryRow key={reg.id} cup={cup} reg={reg} canReplace={canReplace} desk={desk} />
            ))}
          </ul>
        </div>
      ) : null}

      {drawn ? (
        <div>
          <ListTitle>Matches</ListTitle>
          <ul className="flex flex-col gap-1.5">
            {matches
              .filter((match) => match.status !== "Bye")
              .map((match) => (
                <MatchRow key={match.id} cup={cup} match={match} desk={desk} />
              ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

/* ------------------------------------------------------------------ the tab */

/**
 * The desk's cups: switch one on, with a start date the site counts down to
 * or with none, take its entries, draw the bracket and enter the results.
 */
export function CupsPanel({
  data,
  loading,
  desk,
  onPractice,
}: {
  data: AdminTournamentsSnapshot | null;
  loading: boolean;
  desk: Desk;
  onPractice: () => void;
}) {
  const [adding, setAdding] = useState(false);
  const cups = data?.tournaments ?? [];

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="inline-flex items-center gap-2 text-sm text-fg-muted">
          <CalendarClock aria-hidden="true" className="size-4 shrink-0 text-violet-soft" />
          Switch a cup on to show it on the site. A start date adds the countdown.
        </p>
        <span className="flex flex-wrap gap-2">
          <Button size="sm" variant="ghost" onClick={onPractice}>
            <Play />
            Practice cup
          </Button>
          {!adding ? (
            <Button size="sm" variant="secondary" onClick={() => setAdding(true)}>
              <Plus />
              New cup
            </Button>
          ) : null}
        </span>
      </div>
      {adding ? <NewCup desk={desk} onDone={() => setAdding(false)} /> : null}
      {cups.length === 0 ? (
        <p className="rounded-xl border border-dashed border-hairline-strong px-4 py-6 text-center text-sm text-fg-muted">
          {loading ? "Loading…" : "No cups yet."}
        </p>
      ) : (
        cups.map((cup) => (
          <CupCard
            key={cup.id}
            cup={cup}
            registrations={data?.registrations.filter((reg) => reg.tournament_id === cup.id) ?? []}
            matches={data?.matches.filter((match) => match.tournament_id === cup.id) ?? []}
            desk={desk}
          />
        ))
      )}
    </>
  );
}
