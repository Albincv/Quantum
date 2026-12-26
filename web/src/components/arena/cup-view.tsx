"use client";

import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { Share2 } from "lucide-react";
import { cn } from "cn";
import { Countdown, stampTime } from "@/components/home/countdown";
import { UserAvatar } from "@/components/account/user-avatar";
import type { TournamentDetail } from "@/lib/api";
import { CupStage } from "./cup-stage";
import { StoryDialog } from "./story-dialog";
import { boutName, hasScore, liveBout, matchesOf, nameOf, toShow, type Bout, type Show, type Side } from "./stage/show";
import { boutStory, storiesOf, type Story } from "./stage/story";

/** Large type that shrinks to hold its longest line (`--n` letters), or on a
 *  wide screen all of it (`--all`). */
function Names({ lines }: { lines: string[] }) {
  return (
    <span className="cup-names block" style={{ "--n": Math.max(6, ...lines.map((line) => line.length)), "--all": lines.join(" ").length, "--most": lines.length > 1 ? "4rem" : "5.5rem" } as CSSProperties}>
      {lines.map((line, i) => (
        <span key={line} className="block whitespace-nowrap lg:inline">
          {i ? " " : ""}
          {line}
        </span>
      ))}
    </span>
  );
}

const withAmp = (names: string[]) => names.map((name, i) => (i < names.length - 1 ? `${name} &` : name));

/** What the cup is, or what it has come to: the winner's name once there is one. */
function Heading({ show, countdown, children }: { show: Show; countdown: number | null; children?: ReactNode }) {
  const live = liveBout(show);
  if (show.champion && show.phase === "done") {
    return (
      <h1 className="flex flex-col items-start gap-2 lg:items-center">
        <Names lines={withAmp(show.champion.names)} />
        <span className="text-lead text-lamp-soft">won the {show.title}</span>
      </h1>
    );
  }
  const state =
    show.phase === "open" ? (show.taking ? "Entries open" : "The draw is next") : live ? `On now: ${nameOf(live.a)} v ${nameOf(live.b)}` : show.phase === "live" ? "Being played" : "Bracket drawn";
  return (
    <>
      <p className="inline-flex items-center gap-2.5 text-sm text-fg-muted">
        <span aria-hidden="true" className={cn("size-1.5 rounded-full", show.phase === "live" || show.taking ? "live-dot bg-lamp" : "bg-fg-subtle")} />
        {state}
      </p>
      <h1
        className={cn(
          "text-display mt-3 text-balance",
          show.phase === "open" ? "max-w-[12ch] text-[clamp(2.5rem,1.2rem+5vw,5.25rem)]" : "text-[clamp(1.875rem,1.1rem+3vw,3rem)] leading-[0.98]",
        )}
      >
        {show.title}
      </h1>
      {show.phase === "open" || show.phase === "drawn" ? (
        <p className="mt-3 text-[1.0625rem] text-fg-muted">{show.when}</p>
      ) : null}
      {countdown !== null && show.phase === "open" ? (
        <Countdown to={countdown} label="Starts in" after={<p className="text-[1.0625rem] text-fg">Starting any minute.</p>} className="mt-6 max-lg:hidden" digitsClassName="text-[2.25rem] text-fg" />
      ) : null}
      {children}
    </>
  );
}

function Face({ side, size }: { side: Side | null; size: number }) {
  if (!side) return <span className="shrink-0 rounded-full border border-dashed border-hairline-strong" style={{ width: size, height: size }} />;
  return (
    <span className={cn("flex shrink-0 items-center", side.absent && "opacity-40 grayscale")}>
      {side.avatars.map((avatar, i) => (
        <span key={i} className="rounded-full ring-2 ring-canvas" style={i ? { marginLeft: -size * 0.32 } : undefined}>
          <UserAvatar avatar={avatar} alt="" size={size} />
        </span>
      ))}
    </span>
  );
}

function BoutRow({ bout, onOpen }: { bout: Bout; onOpen: () => void }) {
  const played = bout.state === "done" && !bout.walkover;
  const scored = hasScore(bout);
  const line = (side: Side | null, score: number | null) => {
    const won = Boolean(side && bout.winner === side.id);
    const tone = won ? "text-lamp-soft" : bout.winner ? "text-fg-subtle" : side ? "text-fg" : "text-fg-muted";
    return (
      <span className="flex items-center gap-3">
        <Face side={side} size={28} />
        <span className={cn("min-w-0 flex-1 truncate", tone)}>{nameOf(side, "@")}</span>
        {played && scored ? <span className={cn("text-figure text-lg leading-none", tone)}>{score}</span> : null}
        {played && !scored && won ? <span className={cn("text-sm leading-none", tone)}>Won</span> : null}
      </span>
    );
  };
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="press flex w-full items-center gap-6 rounded-2xl px-3 py-3.5 text-left text-[0.9375rem] outline-none hover:bg-white/[0.04] focus-visible:ring-2 focus-visible:ring-focus"
      >
        <span className="flex min-w-0 flex-1 flex-col gap-2">
          {line(bout.a, bout.scoreA)}
          {line(bout.b, bout.scoreB)}
        </span>
        <span className="flex w-[7.25rem] shrink-0 flex-col gap-0.5 border-l border-hairline-strong py-1 pl-4 text-sm">
          <span className="text-fg-muted">{boutName(bout.label)}</span>
          <span className={bout.state === "live" ? "text-lamp" : "text-fg-subtle"}>
            {bout.state === "live" ? "On now" : bout.walkover ? "Walkover" : bout.time || (bout.state === "done" ? "Played" : "To play")}
          </span>
        </span>
      </button>
    </li>
  );
}

/**
 * A cup from its first entry to its champion: the stage, what stands round it
 * and the stories it makes. The Arena shows real cups with it; the practice
 * cup on the desk plays a made-up one through the very same view.
 */
export function CupView({
  cup,
  link,
  action,
  panel,
  aside,
  onSeat,
  remember = true,
  posting = false,
  sharing: shareFirst = false,
}: {
  cup: TournamentDetail;
  /** The cup's own address on the site; a practice cup has none. */
  link?: string;
  /** Entering, checking in, withdrawing. */
  action?: ReactNode;
  /** The visitor's own entry. */
  panel?: ReactNode;
  /** Beside the matches or the players. */
  aside?: ReactNode;
  onSeat?: () => void;
  remember?: boolean;
  /** For the lounge's own page: also makes the shape of a post, not only a story. */
  posting?: boolean;
  /** Opens with the story already up. */
  sharing?: boolean;
}) {
  const show = useMemo(() => toShow(cup), [cup]);
  const [stories, setStories] = useState<Story[]>(() => (shareFirst ? storiesOf(show) : []));
  const [sharing, setSharing] = useState(shareFirst);
  const share = (list: Story[]) => {
    setStories(list);
    setSharing(true);
  };
  const open = show.phase === "open";
  const countdown = cup.countdown && ["Open", "Closed"].includes(cup.status) ? stampTime(cup.starts_at) : null;
  const word = show.teams ? "team" : "player";
  const matches = matchesOf(show).filter((bout) => bout.state !== "bye");

  const shareButton = (
    <button
      type="button"
      onClick={() => share(storiesOf(show))}
      className="btn-outline inline-flex h-12 items-center justify-center gap-2 rounded-full px-6 text-[0.9375rem] outline-none focus-visible:ring-2 focus-visible:ring-focus [&_svg]:size-4"
    >
      <Share2 aria-hidden="true" /> <span>Share<span className={cn(open && "max-sm:sr-only")}> as a story</span></span>
    </button>
  );
  const facts = (
    <dl className="grid w-full max-w-xl grid-cols-3 gap-x-6">
      {[
        { k: "Entry", v: show.entry },
        { k: show.teams ? "Teams" : "Players", v: `${show.sides.length} of ${show.seats}` },
        { k: "Prize", v: show.prize },
      ].map((fact) => (
        <div key={fact.k} className="flex flex-col gap-1 border-t border-hairline-strong pt-3">
          <dt className="text-label">{fact.k}</dt>
          <dd className="text-[0.9375rem] leading-snug text-fg tnum">{fact.v}</dd>
        </div>
      ))}
    </dl>
  );

  return (
    <>
      {open ? (
        <div className="wrap lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-center lg:gap-x-6">
          <div className="lg:col-start-1 lg:row-start-1 lg:self-end">
            <Heading show={show} countdown={countdown} />
          </div>
          <CupStage
            key={show.id}
            show={show}
            inviting={show.taking && Boolean(onSeat)}
            onSeat={onSeat}
            remember={remember}
            className="max-lg:-mx-5 md:max-lg:-mx-10 lg:col-start-2 lg:row-span-2 lg:row-start-1"
          />
          <div className="mt-4 flex flex-col items-start gap-7 lg:col-start-1 lg:row-start-2 lg:mt-9 lg:self-start">
            <div className="flex w-full flex-wrap gap-3">
              {action}
              {shareButton}
            </div>
            {countdown !== null ? (
              <Countdown to={countdown} label="Starts in" after={<p className="text-[1.0625rem] text-fg">Starting any minute.</p>} className="lg:hidden" digitsClassName="text-[2.25rem] text-fg" />
            ) : null}
            {facts}
            {panel}
          </div>
        </div>
      ) : (
        <div className="relative">
          <div className="wrap relative z-10 lg:pointer-events-none lg:absolute lg:inset-x-0 lg:top-0 lg:mx-auto lg:flex lg:max-w-[42%] lg:flex-col lg:items-center lg:px-0 lg:text-center">
            <Heading show={show} countdown={null} />
          </div>
          <CupStage key={show.id} show={show} onBout={(bout) => share([boutStory(show, bout)])} remember={remember} className="mt-3 lg:mx-auto lg:mt-0 lg:max-w-[92rem]" />
          <div className="wrap mt-7 flex flex-wrap items-center justify-center gap-3">
            {action}
            {shareButton}
          </div>
          {panel ? <div className="wrap mt-10 flex justify-center">{panel}</div> : null}
        </div>
      )}

      <section className="mt-20 border-t border-hairline py-16 md:mt-24 md:py-24">
        <div className="wrap grid gap-14 lg:grid-cols-[1.25fr_1fr] lg:gap-20">
          <div>
            <div className="flex items-baseline justify-between gap-4">
              <h2 className="text-title text-[clamp(1.75rem,1.2rem+2vw,2.5rem)]">{open ? (show.teams ? "Teams" : "Players") : "Matches"}</h2>
              <p className="text-sm text-fg-muted tnum">{open ? `${show.sides.length} of ${show.seats} in` : `${show.played} of ${show.total} played`}</p>
            </div>
            {!open ? (
              <ul className="mt-6 -ml-3 grid gap-1">
                {matches.map((bout) => (
                  <BoutRow key={bout.id} bout={bout} onOpen={() => share([boutStory(show, bout)])} />
                ))}
              </ul>
            ) : show.sides.length === 0 ? (
              <p className="mt-6 max-w-sm text-[0.9375rem] text-fg-muted">
                No {word}s yet. {show.taking ? "The first place is yours to take." : ""}
              </p>
            ) : (
              <ul className="mt-7 grid gap-x-8 gap-y-5 sm:grid-cols-2">
                {show.sides.map((side) => (
                  <li key={side.id} className="flex min-w-0 items-center gap-3.5">
                    <Face side={side} size={44} />
                    <span className="min-w-0 text-[0.9375rem] leading-snug text-fg">
                      {side.names.map((name) => (
                        <span key={name} className="block truncate">
                          @{name}
                        </span>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {cup.waitlist.length > 0 && cup.status !== "Completed" ? (
              <p className="mt-7 text-sm text-fg-muted">
                Waiting for a place: {cup.waitlist.map((w) => `@${w.username}${w.partner ? ` & @${w.partner.username}` : ""}`).join(", ")}
              </p>
            ) : null}
            {!open ? <div className="mt-10">{facts}</div> : null}
          </div>
          {aside}
        </div>
      </section>
      <StoryDialog show={show} link={link} posting={posting} stories={stories} open={sharing} onOpenChange={setSharing} />
    </>
  );
}
