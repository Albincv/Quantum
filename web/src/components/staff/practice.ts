import { AVATARS } from "@/lib/data";
import type { TournamentDetail, TournamentMatch, TournamentRegistration } from "@/lib/api";
import { isoDateOffset, minutesToClock } from "@/lib/format";

/*
 * A made-up cup, played on this device only: the same rules as the server's
 * (backend/tournaments.js) for the draw, the byes and who meets whom, with
 * invented players and results. Nothing here is ever sent anywhere.
 */

export type PracticeSetup = { game: string; title: string; prize: string; teams: boolean; entries: number; seed: number };
export type PracticeStep = { label: string; joined: number; drawn: boolean; done: number; live: boolean };

const NAMES = ["nova", "kavya_j", "blitz", "appu_07", "mira", "storm_k", "zed", "ishaan", "pixel", "tara", "rogue_1", "devu", "comet", "sana", "vector", "jojo"];
const START = 18 * 60;
const SLOT = 20;

function rng(seed: number) {
  let a = (seed * 7919 + 17) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(list: readonly T[], r: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function order(size: number) {
  let list = [1, 2];
  while (list.length < size) {
    const next = list.length * 2;
    list = list.flatMap((seed) => [seed, next + 1 - seed]);
  }
  return list;
}

const sizeFor = (entries: number) => (entries <= 2 ? 2 : entries <= 4 ? 4 : 8);
const label = (round: number, rounds: number) => (round === rounds ? "Final" : round === rounds - 1 ? "Semi Finals" : "Quarter Finals");

/** Every stage of the cup, from no entries to the champion. */
export function practiceSteps(setup: PracticeSetup): PracticeStep[] {
  const steps: PracticeStep[] = [];
  const word = setup.teams ? "team" : "player";
  for (let joined = 0; joined <= setup.entries; joined++) {
    steps.push({ label: joined ? `${joined} ${word}${joined === 1 ? "" : "s"} in` : "No entries yet", joined, drawn: false, done: 0, live: false });
  }
  const matches = setup.entries - 1;
  steps.push({ label: "Bracket drawn", joined: setup.entries, drawn: true, done: 0, live: false });
  for (let m = 0; m < matches; m++) {
    const last = m === matches - 1;
    steps.push({ label: last ? "The final is on" : `Match ${m + 1} is on`, joined: setup.entries, drawn: true, done: m, live: true });
    steps.push({ label: last ? "A champion" : `Match ${m + 1} played`, joined: setup.entries, drawn: true, done: m + 1, live: false });
  }
  return steps;
}

export function practiceCup(setup: PracticeSetup, step: PracticeStep): TournamentDetail {
  const id = `practice-${setup.seed}-${setup.entries}${setup.teams ? "t" : ""}`;
  const r = rng(setup.seed);
  const names = shuffled(NAMES, r);
  const avatars = shuffled(AVATARS, r);
  const per = setup.teams ? 2 : 1;
  const day = isoDateOffset(((6 - new Date().getDay() + 7) % 7) + 7);
  const everyone: TournamentRegistration[] = Array.from({ length: setup.entries }, (_, i) => ({
    id: `${id}-${i}`,
    username: names[i * per],
    avatar: avatars[(i * per) % avatars.length],
    partner: setup.teams ? { username: names[i * per + 1], avatar: avatars[(i * per + 1) % avatars.length] } : null,
    seed: step.drawn ? i + 1 : null,
    checked_in: step.drawn,
    status: "Approved",
  }));
  const players = everyone.slice(0, step.joined);
  const size = sizeFor(setup.entries);
  const levels = Math.log2(size);
  const seeds = order(size);

  // Scores for every match there could be, so that each step keeps the last one's.
  const scores = Array.from({ length: 7 }, () => {
    const loser = Math.floor(r() * 3);
    return { first: r() < 0.5, winner: loser + 1 + Math.floor(r() * 2), loser };
  });

  const rounds: TournamentMatch[][] = [];
  let slot = 0;
  if (step.drawn) {
    for (let round = 1; round <= levels; round++) {
      rounds.push(
        Array.from({ length: size / 2 ** round }, (_, i) => {
          const before = rounds[round - 2];
          const from = (m: TournamentMatch) => [m.player1, m.player2].find((p) => p && p.id === m.winner_registration_id) ?? null;
          const one = before ? from(before[i * 2]) : (players[seeds[i * 2] - 1] ?? null);
          const two = before ? from(before[i * 2 + 1]) : (players[seeds[i * 2 + 1] - 1] ?? null);
          const bye = round === 1 && (!one || !two);
          const at = bye ? -1 : slot++;
          const played = !bye && at < step.done;
          const s = scores[Math.max(0, at)];
          return {
            id: `${id}-m${round}-${i}`,
            round_no: round,
            round_label: label(round, levels),
            match_no: i + 1,
            status: bye ? "Bye" : played ? "Completed" : step.live && at === step.done ? "Live" : "Scheduled",
            scheduled_at: bye ? null : `${day} ${minutesToClock(START + at * SLOT)}`,
            station: "PS5-01",
            walkover: false,
            score1: played ? (s.first ? s.winner : s.loser) : null,
            score2: played ? (s.first ? s.loser : s.winner) : null,
            winner_registration_id: bye ? ((one ?? two)?.id ?? null) : played ? ((s.first ? one : two)?.id ?? null) : null,
            player1: one,
            player2: two,
          };
        }),
      );
    }
  }
  const all = rounds.flat();
  const toPlay = all.filter((m) => m.status !== "Bye");
  const done = toPlay.filter((m) => m.status === "Completed").length;
  const over = step.drawn && done === toPlay.length;
  const live = all.find((m) => m.status === "Live") ?? null;
  const current = toPlay.find((m) => m.status !== "Completed");
  const final = rounds.at(-1)?.[0];
  const champion = over && final ? (final.winner_registration_id === final.player1?.id ? final.player1 : final.player2) : null;
  const status = over ? "Completed" : !step.drawn ? "Open" : done || live ? "Live" : "Closed";
  return {
    id,
    title: setup.title,
    game: setup.game,
    format: setup.teams ? "2v2" : "1v1",
    team_size: per,
    starts_at: `${day} 18:00`,
    completed_at: over ? `${day} 20:40` : null,
    countdown: true,
    entry_fee: 150,
    prize: setup.prize,
    capacity: size,
    status,
    status_label: over ? "Completed" : !step.drawn ? "Registration open" : status === "Live" ? "Live" : "Bracket set",
    registration_open: !step.drawn && step.joined < size,
    current_round: over ? "Champion" : (current?.round_label ?? null),
    entries: players.length,
    station: "PS5-01",
    match_minutes: SLOT,
    progress: { completed: done, total: toPlay.length, percent: toPlay.length ? Math.round((done / toPlay.length) * 100) : 0 },
    players,
    waitlist: [],
    pending_count: 0,
    checked_in_count: step.drawn ? players.length : 0,
    bracket: {
      rounds: rounds.map((matches, i) => {
        const own = matches.filter((m) => m.status !== "Bye");
        const completed = own.filter((m) => m.status === "Completed").length;
        return {
          round_no: i + 1,
          label: label(i + 1, levels),
          matches,
          total: own.length,
          completed,
          state: completed === own.length ? "done" : current?.round_no === i + 1 ? "current" : "upcoming",
        };
      }),
    },
    now_playing: live,
    up_next: all.find((m) => m.status === "Scheduled" && m.player1 && m.player2) ?? null,
    champion: champion ? { username: champion.username, avatar: champion.avatar, partner: champion.partner } : null,
    you: null,
  };
}
