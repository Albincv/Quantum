import type { TournamentDetail, TournamentMatch, TournamentPlayer } from "@/lib/api";
import { formatStampLabel12, formatTime12, inr } from "@/lib/format";

/*
 * A cup as something to watch: who is in it, how its matches hang together,
 * and the order in which they are told. The page's stage and the pictures and
 * films made for Instagram are both painted from this.
 */

/** A player, or a team of two. Names go without their "@" here: on Instagram
 *  it would point at somebody else's account. */
export type Side = { id: string; names: string[]; avatars: string[]; absent: boolean };

export type Bout = {
  id: string;
  /** From 0 for the first round. */
  round: number;
  no: number;
  label: string;
  a: Side | null;
  b: Side | null;
  winner: string | null;
  scoreA: number | null;
  scoreB: number | null;
  /** "bye": nobody to play. "wait": a side isn't known yet. */
  state: "bye" | "wait" | "ready" | "live" | "done";
  walkover: boolean;
  /** "6:20 pm", or empty. */
  time: string;
};

export type Show = {
  id: string;
  title: string;
  game: string;
  teams: boolean;
  /** "open": no bracket yet. */
  phase: "open" | "drawn" | "live" | "done";
  taking: boolean;
  /** Everyone with a seat. */
  sides: Side[];
  seats: number;
  /** Places in the bracket: 2, 4 or 8; 0 before the draw. */
  size: number;
  levels: number;
  rounds: { label: string; bouts: Bout[] }[];
  /** The match for third place, where there is one. It is no part of the bracket itself. */
  third: Bout | null;
  champion: Side | null;
  /** The round being played, or the next to be. */
  current: string;
  when: string;
  entry: string;
  prize: string;
  played: number;
  total: number;
};

const toSide = (player: TournamentPlayer & { status?: string }, absent = false): Side => ({
  id: player.id,
  names: [player.username, ...(player.partner ? [player.partner.username] : [])],
  avatars: [player.avatar, ...(player.partner ? [player.partner.avatar] : [])],
  absent,
});

export function toShow(cup: TournamentDetail): Show {
  const absent = new Set(cup.players.filter((p) => p.status === "NoShow").map((p) => p.id));
  const side = (p: TournamentPlayer | null) => (p ? toSide(p, absent.has(p.id)) : null);
  const toBout = (m: TournamentMatch, round: number, no: number): Bout => ({
    id: m.id,
    round,
    no,
    label: m.round_label,
    a: side(m.player1),
    b: side(m.player2),
    winner: m.winner_registration_id,
    scoreA: m.score1,
    scoreB: m.score2,
    state: m.status === "Bye" ? "bye" : m.status === "Completed" ? "done" : m.status === "Live" ? "live" : m.player1 && m.player2 ? "ready" : "wait",
    walkover: m.walkover,
    time: m.scheduled_at ? formatTime12(m.scheduled_at.split(" ")[1]) : "",
  });
  const rounds = cup.bracket.rounds.map((round, r) => ({
    label: round.label,
    bouts: [...round.matches].sort((one, two) => one.match_no - two.match_no).map((m, i) => toBout(m, r, i)),
  }));
  const drawn = rounds.length > 0;
  const final = rounds.at(-1)?.bouts[0];
  const over = cup.status === "Completed";
  return {
    id: cup.id,
    title: cup.title,
    game: cup.game,
    teams: cup.team_size === 2,
    phase: over && drawn ? "done" : !drawn ? "open" : cup.status === "Live" ? "live" : "drawn",
    taking: cup.registration_open,
    sides: cup.players.map((p) => toSide(p, p.status === "NoShow")),
    seats: cup.capacity,
    size: drawn ? 2 ** rounds.length : 0,
    levels: rounds.length,
    rounds,
    third: cup.third_place ? toBout(cup.third_place, rounds.length - 1, 1) : null,
    champion: (final && [final.a, final.b].find((s) => s && s.id === final.winner)) || null,
    current: over ? "" : (cup.current_round ?? ""),
    when: cup.starts_at ? formatStampLabel12(cup.starts_at) : "Date to follow",
    entry: cup.entry_fee > 0 ? `${inr(cup.entry_fee)}${cup.team_size === 2 ? " each" : ""}` : "Free",
    prize: cup.prize,
    played: cup.progress.completed,
    total: cup.progress.total,
  };
}

/** The matches of the bracket: the ones with a place on the stage. */
export const boutsOf = (show: Show) => show.rounds.flatMap((round) => round.bouts);
/** Every match of the cup in playing order, the one for third place before the final. */
export function matchesOf(show: Show): Bout[] {
  const bouts = boutsOf(show);
  return show.third ? [...bouts.slice(0, -1), show.third, ...bouts.slice(-1)] : bouts;
}
export const liveBout = (show: Show) => matchesOf(show).find((bout) => bout.state === "live") ?? null;
export const nextBout = (show: Show) => matchesOf(show).find((bout) => bout.state === "ready") ?? null;
/** "ann", or "ann & ben" for a team; with "@" where it is the site's own page. */
export const nameOf = (side: Side | null | undefined, at = "") => (side ? side.names.map((n) => at + n).join(" & ") : "To be decided");

/** "Quarter Finals" is the round; one match of it is a quarter final. */
export function boutName(label: string): string {
  return label.replace(/s$/i, "").toLowerCase().replace(/^./, (c) => c.toUpperCase());
}

/** A result can be only who won: then there is no score to show. */
export const hasScore = (bout: Bout) => !bout.walkover && bout.scoreA !== null && bout.scoreB !== null;

/** The score with the winner's first, as it is said: "2–1"; nothing where none was kept. */
export function scoreLine(bout: Bout): string {
  if (!hasScore(bout)) return "";
  const [hi, lo] = [bout.scoreA ?? 0, bout.scoreB ?? 0].sort((x, y) => y - x);
  return `${hi}–${lo}`;
}

/* ---------------------------------------------------------------- the order it is told in */

export type Beat = { kind: "gather" | "deal" | "byes" | "bout" | "crown"; at: number; for: number; bout?: Bout };
export type Stop = { label: string; at: number; open: boolean };
export type Timeline = { beats: Beat[]; end: number; stops: Stop[] };

const SHORT: Record<string, string> = { "Quarter Finals": "Quarters", "Semi Finals": "Semis" };

/**
 * The players circle the cup, are dealt to their places, and every match
 * played so far sends its winner on. Before the draw there is only the circle.
 */
export function timelineOf(show: Show): Timeline {
  const beats: Beat[] = [];
  let at = 0;
  const add = (kind: Beat["kind"], length: number, bout?: Bout) => {
    beats.push({ kind, at, for: length, bout });
    at += length;
  };
  add("gather", show.phase === "open" ? 1.2 : 1.5);
  if (show.phase === "open") return { beats, end: at, stops: [] };
  add("deal", 0.9 + show.sides.length * 0.11);
  if (boutsOf(show).some((bout) => bout.state === "bye")) add("byes", 0.75);
  const stops: Stop[] = [{ label: "Draw", at, open: true }];
  show.rounds.forEach((round, r) => {
    const last = r === show.levels - 1;
    const done = round.bouts.filter((bout) => bout.state === "done");
    for (const bout of done) add("bout", last ? 1.25 : 0.95, bout);
    if (last && show.champion) add("crown", 2);
    stops.push({
      label: SHORT[round.label] ?? round.label,
      at,
      // Something to see there: a match played, being played, or ready to be.
      open: round.bouts.some((bout) => ["done", "live", "ready"].includes(bout.state)),
    });
  });
  return { beats, end: at, stops };
}

export const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
/** How far a beat has got at `t`, 0 to 1. */
export const pace = (beat: Beat | undefined, t: number) => (beat ? clamp01((t - beat.at) / beat.for) : 0);

/* ---------------------------------------------------------------- in words */

/** A side's way through the cup, for the line under the bracket. */
export function pathOf(show: Show, id: string): string {
  const side = [...show.sides, ...boutsOf(show).flatMap((b) => [b.a, b.b])].find((s) => s?.id === id);
  if (!side) return "";
  const name = nameOf(side, "@");
  if (!show.size) return `${name} ${side.names.length > 1 ? "have" : "has"} a seat.`;
  const own = matchesOf(show).filter((b) => b.a?.id === id || b.b?.id === id);
  const other = (b: Bout) => nameOf(b.a?.id === id ? b.b : b.a, "@");
  const said: string[] = [];
  for (const b of own) {
    if (b.state === "bye") said.push("went straight through the first round");
    else if (b.state === "done") {
      const line = b.winner === id ? `beat ${other(b)} ${b.walkover ? "by walkover" : scoreLine(b)}`.trimEnd() : `lost to ${other(b)} ${scoreLine(b)}`.trimEnd();
      said.push(b === show.third ? `${line} for third place` : line);
    }
  }
  const line = said.length ? `${name} ${said.join(", ").replace(/, ([^,]*)$/, " and $1")}.` : "";
  if (show.champion?.id === id) return `${line || name} ${side.names.length > 1 ? "Champions" : "Champion"}.`;
  const next = own.find((b) => ["ready", "live", "wait"].includes(b.state));
  if (!next) return line || `${name} is out.`;
  if (next === show.third) {
    const when = next.time ? ` at ${next.time}` : "";
    return `${line} ${next.state === "live" ? `On now for third place, against ${other(next)}.` : next.state === "ready" ? `Next, ${other(next)} for third place${when}.` : `Next, the match for third place${when}.`}`;
  }
  const wins = show.levels - next.round;
  const ahead =
    next.state === "live"
      ? `On now, against ${other(next)}.`
      : next.state === "ready"
        ? `Next, ${other(next)}${next.time ? ` at ${next.time}` : ""}.`
        : `Waiting for the winner of the other ${boutName(show.rounds[next.round - 1]?.label ?? "match").toLowerCase()}.`;
  return `${line || `${name}.`} ${ahead} ${wins === 1 ? "One win" : wins === 2 ? "Two wins" : "Three wins"} from the cup.`;
}

/** What a moment of the telling shows, in a line. */
export function tellOf(show: Show, beat: Beat): string {
  const { bout } = beat;
  if (beat.kind === "bout" && bout) {
    const won = bout.winner === bout.a?.id;
    const [winner, loser] = won ? [bout.a, bout.b] : [bout.b, bout.a];
    return bout.walkover ? `${nameOf(winner, "@")} went through by walkover.` : `${`${nameOf(winner, "@")} beat ${nameOf(loser, "@")} ${scoreLine(bout)}`.trimEnd()}.`;
  }
  if (beat.kind === "byes") {
    const through = boutsOf(show).filter((b) => b.state === "bye").map((b) => nameOf(b.a ?? b.b, "@"));
    return `${through.join(", ").replace(/, ([^,]*)$/, " and $1")} ${through.length > 1 || show.teams ? "go" : "goes"} straight to the next round.`;
  }
  if (beat.kind === "crown") return `${nameOf(show.champion, "@")} won the cup.`;
  if (beat.kind === "deal") return "The draw.";
  return `${show.sides.length} ${show.teams ? "teams" : "players"}, one cup.`;
}

/** What is new in a cup since `told`, the matches somebody has seen already:
 *  the moment to tell it from. */
export function freshFrom(line: Timeline, told: ReadonlySet<string>): number {
  const beat = line.beats.find((b) => (b.bout ? !told.has(keyOf(b.bout)) : b.kind !== "gather" && !told.has(b.kind)));
  return beat ? beat.at : line.end;
}
/** A match as it was told: a corrected score is news again. */
const keyOf = (bout: Bout) => `${bout.id}:${bout.winner}:${bout.scoreA}:${bout.scoreB}`;
export const toldKeys = (line: Timeline) => line.beats.map((b) => (b.bout ? keyOf(b.bout) : b.kind));

/** What is happening in the cup, in a line. */
export function newsOf(show: Show): string {
  const live = liveBout(show);
  if (live) return `On now: ${nameOf(live.a, "@")} against ${nameOf(live.b, "@")}, ${boutName(live.label).toLowerCase()}.`;
  if (show.phase === "done" && show.champion) return `${nameOf(show.champion, "@")} won the cup.`;
  const next = nextBout(show);
  if (next) return `Next: ${nameOf(next.a, "@")} against ${nameOf(next.b, "@")}${next.time ? ` at ${next.time}` : ""}.`;
  const left = Math.max(0, show.seats - show.sides.length);
  const word = show.teams ? "team" : "player";
  if (show.phase === "open" && left && !show.taking) return `${show.sides.length} ${word}${show.sides.length === 1 ? "" : "s"} in. The draw is next.`;
  if (show.phase === "open") return left ? `${show.sides.length} of ${show.seats} ${word}s in. ${left} ${left === 1 ? "place" : "places"} left.` : `All ${show.seats} ${word}s are in. The draw is next.`;
  return "";
}

