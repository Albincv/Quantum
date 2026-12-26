"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeftRight, Check, Clock, Eye, EyeOff, Minus, Play, Plus, Shuffle, Undo2 } from "lucide-react";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { formatTime12 } from "@/lib/format";
import type { AdminCup, AdminMatch, AdminRegistration, Desk } from "./cups-panel";

/** Minutes the "Running late" button adds. */
const LATE = 10;

const TBD = "To be decided";
const sidesOf = (match: AdminMatch) =>
  [
    { id: match.player1_registration_id, name: match.player1_name, score: match.score1 },
    { id: match.player2_registration_id, name: match.player2_name, score: match.score2 },
  ] as const;
const timeOf = (match: AdminMatch) => match.scheduled_at?.split(" ")[1] ?? "";
const isOpen = (match: AdminMatch) => ["Scheduled", "Live"].includes(match.status);
/** A result can be only who won. */
const hasScore = (match: AdminMatch) => !match.walkover && match.score1 !== null && match.score2 !== null;
const isReady = (match: AdminMatch) => Boolean(match.player1_registration_id && match.player2_registration_id);

/** "Semi Finals" is the round; one match of it is "Semi final 1". */
function matchName(match: AdminMatch, matches: AdminMatch[]) {
  const alone = matches.filter((other) => other.round_label === match.round_label).length === 1;
  const name = match.round_label.replace(/s$/, "").toLowerCase().replace(/^./, (c) => c.toUpperCase());
  return alone ? name : `${name} ${match.match_no}`;
}

/* ------------------------------------------------------------------ one match */

function Score({ name, value, onChange }: { name: string; value: string; onChange: (next: string) => void }) {
  const n = Number(value) || 0;
  return (
    <span className="flex shrink-0 items-center gap-1">
      <Button variant="secondary" size="icon" aria-label={`One less for ${name}`} disabled={n <= 0} onClick={() => onChange(String(n - 1))} className="size-11">
        <Minus />
      </Button>
      <Input
        inputMode="numeric"
        aria-label={`Score for ${name}`}
        value={value}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => onChange(event.target.value.replace(/\D/g, "").slice(0, 2))}
        className="w-14 px-1 text-center text-lg tnum"
      />
      <Button variant="secondary" size="icon" aria-label={`One more for ${name}`} disabled={n >= 99} onClick={() => onChange(String(n + 1))} className="size-11">
        <Plus />
      </Button>
    </span>
  );
}

/** Starting a match and saying who won, who then goes on by themselves. A score can be added: then the higher one wins. */
function PlayMatch({ cup, match, desk, onDone }: { cup: AdminCup; match: AdminMatch; desk: Desk; onDone?: () => void }) {
  const [winner, setWinner] = useState<string | null>(null);
  const [scoring, setScoring] = useState(false);
  const [scores, setScores] = useState<[string, string]>(["0", "0"]);
  const key = `match-${match.id}`;
  const busy = desk.busyKey === key;
  const act = (body: object, success: string) =>
    desk.run(key, `/api/admin/tournaments/${cup.id}/matches/${match.id}`, body, success, "Could not change that match.");
  const sides = sidesOf(match);
  const level = Number(scores[0]) === Number(scores[1]);
  const undecided = scoring ? level : !winner;

  async function save(event: FormEvent) {
    event.preventDefault();
    const said = match.third_place
      ? "Result saved."
      : match.round_label === "Final"
        ? "Result saved. The cup has its champion."
        : "Result saved. The winner goes through.";
    const result = scoring ? { score1: scores[0] || "0", score2: scores[1] || "0" } : { winner_registration_id: winner };
    if (await act({ action: "result", ...result }, said)) onDone?.();
  }

  return (
    <form onSubmit={save} className="flex min-w-0 flex-col gap-3 sm:max-w-md">
      <span className="flex items-center justify-between gap-3">
        <span id={`won-${match.id}`} className="text-sm text-fg-muted">
          {scoring ? "Higher score wins" : "Who won?"}
        </span>
        <button
          type="button"
          onClick={() => setScoring((on) => !on)}
          className="-my-2 inline-flex min-h-11 items-center rounded-sm text-sm text-fg-muted underline decoration-white/25 underline-offset-4 outline-none hover:text-fg focus-visible:ring-2 focus-visible:ring-focus"
        >
          {scoring ? "Just the winner" : "Add the score"}
        </button>
      </span>
      {scoring ? (
        sides.map((side, i) => (
          <span key={i} className="flex items-center justify-between gap-3">
            <span className="min-w-0 text-[0.9375rem] leading-snug wrap-anywhere text-fg">{side.name}</span>
            <Score
              name={side.name ?? TBD}
              value={scores[i]}
              onChange={(next) => setScores((was) => (i ? [was[0], next] : [next, was[1]]))}
            />
          </span>
        ))
      ) : (
        <span role="group" aria-labelledby={`won-${match.id}`} className="grid grid-cols-2 gap-2">
          {sides.map((side) => {
            const on = winner === side.id;
            return (
              <button
                key={side.id}
                type="button"
                aria-pressed={on}
                onClick={() => setWinner(on ? null : side.id)}
                className={cn(
                  "flex min-h-16 min-w-0 items-center justify-center gap-2 rounded-xl border px-3 py-2 text-center text-[0.9375rem] leading-snug outline-none transition-colors focus-visible:ring-2 focus-visible:ring-focus",
                  on ? "border-violet bg-violet/25 font-medium text-fg" : "border-hairline-strong bg-white/[0.03] text-fg hover:border-white/25",
                )}
              >
                {on ? <Check aria-hidden="true" className="size-4 shrink-0 text-violet-soft" /> : null}
                <span className="min-w-0 wrap-anywhere">{side.name}</span>
              </button>
            );
          })}
        </span>
      )}
      <span className="mt-1 flex flex-wrap items-center gap-2">
        {match.status === "Scheduled" ? (
          <Button variant="secondary" disabled={busy} onClick={() => void act({ action: "start" }, "Match started.")}>
            <Play /> Start match
          </Button>
        ) : (
          <Button variant="ghost" disabled={busy} onClick={() => void act({ action: "stop" }, "Match is waiting again.")}>
            Not started yet
          </Button>
        )}
        <Button type="submit" disabled={busy || undecided}>
          Save result
        </Button>
      </span>
    </form>
  );
}

function MatchDialog({ cup, match, matches, desk, onClose }: { cup: AdminCup; match: AdminMatch; matches: AdminMatch[]; desk: Desk; onClose: () => void }) {
  const [time, setTime] = useState(timeOf(match));
  const key = `match-${match.id}`;
  const busy = desk.busyKey === key;
  const path = `/api/admin/tournaments/${cup.id}/matches/${match.id}`;
  const act = (body: object, success: string) => desk.run(key, path, body, success, "Could not change that match.");
  const sides = sidesOf(match);
  const name = matchName(match, matches);
  const playable = isOpen(match) && isReady(match) && !cup.draft;
  const teams = cup.team_size === 2;
  const away = teams ? "aren't here" : "isn't here";
  const gain = match.round_label === "Final" ? (teams ? "win the cup" : "wins the cup") : match.third_place ? (teams ? "take third place" : "takes third place") : teams ? "go through" : "goes through";

  /** The question comes up in this window's place. */
  const ask: Desk["confirm"] = (question) => {
    onClose();
    desk.confirm(question);
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{name}</DialogTitle>
          <DialogDescription>
            {match.status === "Completed"
              ? match.walkover
                ? "Won by walkover."
                : "Played."
              : match.status === "Live"
                ? "On now."
                : isReady(match)
                  ? `${sides[0].name} against ${sides[1].name}${match.scheduled_at ? `, at ${formatTime12(timeOf(match))}` : ""}.`
                  : "Who plays is decided by the matches before it."}
          </DialogDescription>
        </DialogHeader>

        {playable ? <PlayMatch cup={cup} match={match} desk={desk} onDone={onClose} /> : null}

        {match.status === "Completed" ? (
          <>
            <Sides match={match} />
            {match.can_undo ? (
              <Button
                variant="secondary"
                className="justify-self-start"
                disabled={busy}
                onClick={() =>
                  ask({
                    title: "Take this result back?",
                    body: `${sides[0].name} and ${sides[1].name} go back to not having played.`,
                    action: "Undo result",
                    run: async () => void (await act({ action: "undo" }, "Result taken back.")),
                  })
                }
              >
                <Undo2 /> Undo result
              </Button>
            ) : (
              <p className="text-xs text-fg-subtle">A later match has been decided. Undo that one first.</p>
            )}
          </>
        ) : null}

        {match.status === "Scheduled" ? (
          <form
            className="border-t border-hairline pt-5"
            onSubmit={async (event) => {
              event.preventDefault();
              if (await act({ action: "time", scheduled_at: `${match.scheduled_at?.split(" ")[0]} ${time}` }, `${name} is at ${formatTime12(time)}.`)) onClose();
            }}
          >
            <Field label="Match time" htmlFor={`time-${match.id}`} hint={`Later matches move back if they need to. Each has ${cup.match_minutes} minutes.`}>
              <span className="flex gap-2">
                <Input id={`time-${match.id}`} type="time" step={300} required value={time} onChange={(event) => setTime(event.target.value)} className="w-36" />
                <Button type="submit" variant="secondary" disabled={busy || !time || time === timeOf(match)}>
                  Change time
                </Button>
              </span>
            </Field>
          </form>
        ) : null}

        {playable ? (
          <span className="-mx-3 -mb-2 flex flex-wrap border-t border-hairline pt-3">
            {sides.map((side, i) => (
              <Button
                key={i}
                size="sm"
                variant="ghost"
                disabled={busy}
                className="max-w-full"
                onClick={() =>
                  ask({
                    title: `${side.name} ${away}?`,
                    body: `${sides[1 - i].name} ${gain} without a match.`,
                    action: "Mark absent",
                    run: async () => void (await act({ action: "result", no_show: true, winner_registration_id: sides[1 - i].id }, `${side.name} marked absent.`)),
                  })
                }
              >
                <span className="truncate">
                  {side.name} {away}
                </span>
              </Button>
            ))}
          </span>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/** Both sides and their scores, the winner's brighter. */
function Sides({ match, absent }: { match: AdminMatch; absent?: ReadonlySet<string> }) {
  return (
    <span className="flex flex-col gap-1.5">
      {sidesOf(match).map((side, i) => {
        const won = Boolean(side.id && side.id === match.winner_registration_id);
        return (
          <span key={i} className={cn("flex items-baseline justify-between gap-3", !side.name || (match.winner_registration_id && !won) ? "text-fg-subtle" : "text-fg")}>
            <span className={cn("min-w-0 truncate", won && "font-medium")}>{side.name ?? TBD}</span>
            {match.status === "Completed" && hasScore(match) ? (
              <span className="tnum">{side.score}</span>
            ) : match.status === "Completed" && won ? (
              <span className="inline-flex items-center gap-1 text-xs text-fg-muted">
                <Check aria-hidden="true" className="size-3.5" /> Won
              </span>
            ) : side.id && absent?.has(side.id) ? (
              <span className="text-xs">Absent</span>
            ) : null}
          </span>
        );
      })}
    </span>
  );
}

/* ------------------------------------------------------------------ the bracket */

function MatchCard({
  match,
  matches,
  absent,
  picked,
  onPick,
  onOpen,
}: {
  match: AdminMatch;
  matches: AdminMatch[];
  absent: ReadonlySet<string>;
  picked: string | null;
  /** While places can be swapped: a tap on a side picks it. */
  onPick?: (id: string, name: string) => void;
  onOpen: () => void;
}) {
  const bye = match.status === "Bye";
  const live = match.status === "Live";
  const name = matchName(match, matches);
  const shell = cn(
    "block w-full rounded-xl border text-left text-sm",
    live ? "border-violet/50 bg-violet/[0.08]" : bye ? "border-dashed border-hairline-strong" : "border-hairline bg-white/[0.02]",
  );
  const tag = live ? "On now" : match.walkover ? "Walkover" : match.status === "Completed" ? "Played" : null;
  const top = (
    <span className="flex items-center justify-between gap-2 text-xs text-fg-subtle">
      <span className="inline-flex items-center gap-1.5 tnum">
        {bye ? "Free pass" : isOpen(match) && match.scheduled_at ? formatTime12(timeOf(match)) : name}
      </span>
      {tag ? <Badge variant={live ? "accent" : "neutral"}>{tag}</Badge> : null}
    </span>
  );

  if (onPick) {
    return (
      <div className={cn(shell, "p-2")}>
        {bye ? (
          <span className="block px-2 pt-1 pb-0.5">{top}</span>
        ) : (
          <button
            type="button"
            onClick={onOpen}
            aria-label={`${name}, ${formatTime12(timeOf(match))}. Change its time`}
            className="flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-xs text-fg-muted outline-none hover:bg-white/[0.05] hover:text-fg focus-visible:ring-2 focus-visible:ring-focus tnum"
          >
            <Clock aria-hidden="true" className="size-3.5" /> {formatTime12(timeOf(match))}
          </button>
        )}
        {sidesOf(match).map((side) =>
          side.id && side.name ? (
            <button
              key={side.id}
              type="button"
              aria-pressed={picked === side.id}
              onClick={() => onPick(side.id as string, side.name as string)}
              className={cn(
                "flex min-h-11 w-full items-center rounded-lg border px-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-focus",
                picked === side.id ? "border-violet bg-violet/20 text-fg" : "border-transparent text-fg hover:bg-white/[0.05]",
              )}
            >
              <span className="min-w-0 truncate">{side.name}</span>
            </button>
          ) : null,
        )}
      </div>
    );
  }
  if (bye) {
    return (
      <div className={cn(shell, "flex flex-col gap-1.5 px-3.5 py-3")}>
        {top}
        <span className="truncate text-fg-muted">{match.player1_name ?? match.player2_name}</span>
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${name}: ${match.player1_name ?? TBD} against ${match.player2_name ?? TBD}${tag ? `, ${tag.toLowerCase()}` : ""}. Open`}
      className={cn(shell, "flex flex-col gap-2 px-3.5 py-3 transition-colors outline-none hover:border-white/20 focus-visible:ring-2 focus-visible:ring-focus")}
    >
      {top}
      <Sides match={match} absent={absent} />
    </button>
  );
}

function Panel({ tone = "plain", children }: { tone?: "plain" | "draft"; children: ReactNode }) {
  return (
    <div className={cn("flex flex-col gap-4 rounded-xl border p-4", tone === "draft" ? "border-violet/35 bg-violet/[0.07]" : "border-hairline bg-white/[0.02]")}>
      {children}
    </div>
  );
}

/**
 * The bracket at the desk. First a draft that only the desk sees: shuffle it,
 * swap two entries, set the times, then show it on the site. While the cup is
 * played it is where matches are started, scored and moved.
 */
export function BracketBoard({
  cup,
  registrations,
  matches,
  desk,
}: {
  cup: AdminCup;
  registrations: AdminRegistration[];
  matches: AdminMatch[];
  desk: Desk;
}) {
  const [picked, setPicked] = useState<{ id: string; name: string } | null>(null);
  const [swapping, setSwapping] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [first, setFirst] = useState("");
  const key = `cup-${cup.id}`;
  const busy = desk.busyKey === key;
  const over = cup.status === "Completed";
  const word = cup.team_size === 2 ? "team" : "player";
  const arranging = cup.can_arrange && (cup.draft || swapping);
  const act = (body: object, success: string, path = "bracket") =>
    desk.run(key, `/api/admin/tournaments/${cup.id}/${path}`, body, success, "Could not change the bracket.");

  const absent = new Set(registrations.filter((reg) => reg.status === "NoShow").map((reg) => reg.id));
  const inDraw = registrations.filter((reg) => reg.playing || reg.has_played);
  const unclaimed = inDraw.filter((reg) => reg.status === "Approved" && !reg.checked_in).length;
  const open = matches.find((match) => match.id === openId) ?? null;
  const third = matches.find((match) => match.third_place) ?? null;
  const rounds = [...new Set(matches.map((match) => match.round_no))].map((no) => {
    const own = matches.filter((match) => match.round_no === no && !match.third_place);
    return { no, label: own[0].round_label, matches: own };
  });
  const waiting = matches.filter((match) => match.status === "Scheduled");
  const current = over || cup.draft ? null : (matches.find((match) => match.status === "Live") ?? waiting.find(isReady) ?? null);
  const nextAt = waiting[0]?.scheduled_at ?? null;
  const start = first || (nextAt?.split(" ")[1] ?? "");

  async function pick(id: string, name: string) {
    if (!picked) return setPicked({ id, name });
    setPicked(null);
    if (picked.id !== id) await act({ action: "swap", one: picked.id, two: id }, `${picked.name} and ${name} swapped.`);
  }

  return (
    <section aria-label={`${cup.title}: the bracket`} className="flex flex-col gap-4">
      {cup.draft ? (
        <Panel tone="draft">
          <div className="text-sm">
            <p className="font-medium text-fg">Only you can see this bracket</p>
            <p className="mt-1 max-w-prose text-fg-muted">
              The draw was random. Shuffle it again, or tap two {word}s to swap them. {cup.starts_at ? "" : "There's no date, so the first match starts when you show it. "}
              {unclaimed ? `${unclaimed} ${unclaimed === 1 ? `${word} hasn't` : `${word}s haven't`} checked in yet.` : ""}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              disabled={busy || !cup.enabled}
              onClick={() =>
                desk.confirm({
                  title: "Show the bracket on the site?",
                  body: `Every ${word} sees who they meet and when. You can still swap ${word}s until the first match starts.`,
                  action: "Show on the site",
                  good: true,
                  run: async () => void (await act({ action: "show" }, "The bracket is on the site.")),
                })
              }
            >
              <Eye /> Show on the site
            </Button>
            <Button
              variant="secondary"
              disabled={busy || inDraw.length < 3}
              onClick={() => {
                setPicked(null);
                void act({ action: "shuffle" }, "Shuffled.");
              }}
            >
              <Shuffle /> Shuffle
            </Button>
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() =>
                desk.confirm({
                  title: "Go back to the entries?",
                  body: `This draft is thrown away, so you can approve or reject ${word}s. Draw again when you're ready.`,
                  action: "Back to entries",
                  run: async () => void (await act({ action: "clear" }, "Back to the entries. They're still closed.")),
                })
              }
            >
              Back to entries
            </Button>
          </div>
        </Panel>
      ) : null}

      {current ? (
        <Panel>
          <p className="flex flex-wrap items-center gap-2 text-sm text-fg-muted">
            <Badge variant={current.status === "Live" ? "accent" : "neutral"}>{current.status === "Live" ? "On now" : "Up next"}</Badge>
            {matchName(current, matches)}
            {current.status === "Scheduled" && current.scheduled_at ? `, ${formatTime12(timeOf(current))}` : ""}
          </p>
          <PlayMatch key={current.id} cup={cup} match={current} desk={desk} />
        </Panel>
      ) : null}

      {!over && waiting.length > 0 ? (
        <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              if (await act({ start_at: `${nextAt?.split(" ")[0]} ${start}` }, `The next match is at ${formatTime12(start)}, then one every ${cup.match_minutes} minutes.`, "schedule")) setFirst("");
            }}
          >
            <Field label={cup.can_arrange ? "First match" : "Next match"} htmlFor={`first-${cup.id}`}>
              <span className="flex flex-wrap gap-2">
                <Input id={`first-${cup.id}`} type="time" step={300} required value={start} onChange={(event) => setFirst(event.target.value)} className="w-36" />
                <Button type="submit" variant="secondary" disabled={busy || !first || first === nextAt?.split(" ")[1]}>
                  Set times
                </Button>
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={async () => {
                    if (await act({ action: "late", minutes: LATE }, `Every match left is ${LATE} minutes later.`)) setFirst("");
                  }}
                >
                  <Clock /> Running late, +{LATE} min
                </Button>
              </span>
            </Field>
          </form>
          {cup.can_have_third || third ? (
            <span className="inline-flex h-11 items-center gap-3 text-sm">
              <Switch
                checked={Boolean(third)}
                disabled={busy || Boolean(third && third.status !== "Scheduled")}
                aria-labelledby={`third-${cup.id}`}
                onCheckedChange={(on) => void act({ action: "third-place", on }, on ? "Third-place match added, before the final." : "Third-place match taken out.")}
              />
              <span id={`third-${cup.id}`} className="text-fg">
                Third-place match
              </span>
            </span>
          ) : null}
        </div>
      ) : null}

      {!cup.draft && cup.can_arrange ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant={swapping ? "primary" : "secondary"}
            aria-pressed={swapping}
            disabled={busy}
            onClick={() => {
              setPicked(null);
              setSwapping((on) => !on);
            }}
          >
            <ArrowLeftRight /> {swapping ? "Done swapping" : `Swap ${word}s`}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() =>
              desk.confirm({
                title: "Take the bracket off the site?",
                body: `It becomes your draft again: shuffle it, or go back to the entries. ${word === "team" ? "Teams" : "Players"} won't see it until you show it.`,
                action: "Take it off",
                run: async () => {
                  setSwapping(false);
                  await act({ action: "hide" }, "The bracket is off the site.");
                },
              })
            }
          >
            <EyeOff /> Take off the site
          </Button>
        </div>
      ) : null}

      {arranging ? (
        <p role="status" className="text-sm text-fg-muted">
          {picked ? (
            <>
              <span className="text-fg">{picked.name}</span> picked. Tap who they swap with.
            </>
          ) : (
            `Tap two ${word}s to swap them.`
          )}
        </p>
      ) : null}

      {/* Rounds one under the other on a phone, side by side where there is room. */}
      <ol className="grid gap-5 md:auto-cols-fr md:grid-flow-col md:gap-4">
        {rounds.map((round, r) => (
          <li key={round.no} className="flex min-w-0 flex-col">
            <h3 className="mb-2 text-[0.8125rem] font-medium text-fg-muted">{round.label}</h3>
            <div className="flex flex-1 flex-col justify-around gap-2">
              {round.matches.map((match) => (
                <MatchCard
                  key={match.id}
                  match={match}
                  matches={matches}
                  absent={absent}
                  picked={picked?.id ?? null}
                  onPick={arranging && r === 0 ? (id, name) => void pick(id, name) : undefined}
                  onOpen={() => setOpenId(match.id)}
                />
              ))}
            </div>
            {third && r === rounds.length - 1 ? (
              <div className="mt-4">
                <h3 className="mb-2 text-[0.8125rem] font-medium text-fg-muted">Third place</h3>
                <MatchCard match={third} matches={matches} absent={absent} picked={null} onOpen={() => setOpenId(third.id)} />
              </div>
            ) : null}
          </li>
        ))}
      </ol>

      {open ? <MatchDialog key={`${open.id}-${open.status}-${open.scheduled_at}`} cup={cup} match={open} matches={matches} desk={desk} onClose={() => setOpenId(null)} /> : null}
    </section>
  );
}
