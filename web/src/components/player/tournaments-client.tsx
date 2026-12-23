"use client";

import Link from "next/link";
import { Check, Crown, Lock, Trophy } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Badge, statusVariant } from "@/components/ui/badge";
import type { MemberTournamentProfile } from "@/lib/api";
import { formatStampLabel12 } from "@/lib/format";
import { EmptyState, LoadingRows, Panel } from "./player-shell";
import { useMemberResource } from "./use-member-resource";

function ordinal(n: number) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

export function TournamentsClient() {
  const profile = useMemberResource<MemberTournamentProfile>("/api/me/tournaments");
  const data = profile.data;

  const stats = [
    { label: "Cups played", value: data?.stats.joined ?? 0 },
    { label: "Match wins", value: data?.stats.wins ?? 0 },
    { label: "Titles", value: data?.stats.championships ?? 0 },
    {
      label: "Best finish",
      value: data?.stats.best_placement ? ordinal(data.stats.best_placement) : "—",
    },
  ];

  const loadingFirst = profile.loading && !data;

  return (
    <div className="flex flex-col gap-4">
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-hairline bg-hairline sm:grid-cols-4">
        {stats.map((item) => (
          <div key={item.label} className="flex flex-col gap-1 bg-surface p-4 sm:p-5">
            <dt className="text-xs text-fg-subtle">{item.label}</dt>
            <dd className="text-figure text-[1.75rem] leading-tight text-fg">
              {loadingFirst ? <span className="inline-block h-7 w-10 animate-pulse rounded bg-white/[0.06]" /> : item.value}
            </dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel
          title="Entered"
          action={
            <Button nativeButton={false} variant="ghost" size="sm" render={<Link href="/arena" />}>
              Open the Arena
            </Button>
          }
        >
          {data?.invitations.map((invitation) => (
            <Link
              key={invitation.registration_id}
              href={`/arena?cup=${encodeURIComponent(invitation.tournament_id)}`}
              className="mb-2 block rounded-xl border border-lamp/35 bg-lamp/[0.08] p-4 text-sm text-fg transition-colors outline-none hover:border-lamp/60 focus-visible:ring-2 focus-visible:ring-focus"
            >
              @{invitation.username} wants you as their partner in {invitation.title}.{" "}
              <span className="text-lamp-soft">Answer in the Arena</span>
            </Link>
          ))}
          {loadingFirst ? (
            <LoadingRows rows={2} />
          ) : profile.error && !data ? (
            <EmptyState>{profile.error}</EmptyState>
          ) : !data?.active.length ? (
            <div className="flex flex-col items-start gap-4 rounded-xl border border-dashed border-hairline-strong p-5">
              <p className="text-sm text-fg-muted">You haven&apos;t entered a cup yet.</p>
              <Button nativeButton={false} size="sm" render={<Link href="/arena" />}>
                See open cups
              </Button>
            </div>
          ) : (
            <ul className="flex flex-col gap-2">
              {data.active.map((t) => (
                <li key={t.tournament_id}>
                  <Link
                    href={`/arena?cup=${encodeURIComponent(t.tournament_id)}`}
                    className="group flex items-center justify-between gap-4 rounded-xl border border-hairline bg-raised/60 p-4 transition-colors outline-none hover:border-lamp/40 focus-visible:ring-2 focus-visible:ring-focus"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[0.9375rem] font-medium text-fg">{t.title}</p>
                      <p className="mt-1 text-[0.8125rem] text-fg-muted">
                        {t.game}
                        {t.starts_at ? `, ${formatStampLabel12(t.starts_at)}` : ""}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {t.needs_partner && <Badge>Needs a partner</Badge>}
                      {t.checked_in && <Badge variant="success">Checked in</Badge>}
                      <Badge variant={statusVariant(t.status)}>{t.status}</Badge>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Achievements">
          {loadingFirst ? (
            <LoadingRows rows={2} />
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2">
              {(data?.achievements ?? []).map((a) => (
                <li
                  key={a.id}
                  className={cn(
                    "flex items-start gap-3 rounded-xl border p-3.5",
                    a.earned ? "border-lamp/35 bg-lamp/[0.08]" : "border-hairline bg-raised/60",
                  )}
                >
                  <span
                    className={cn(
                      "grid size-7 shrink-0 place-items-center rounded-full",
                      a.earned ? "bg-lamp/25 text-lamp-soft" : "bg-white/[0.05] text-fg-subtle",
                    )}
                  >
                    {a.earned ? <Check className="size-3.5" /> : <Lock className="size-3.5" />}
                  </span>
                  <div>
                    <p className={cn("text-sm font-medium", a.earned ? "text-fg" : "text-fg-muted")}>{a.label}</p>
                    <p className="mt-0.5 text-xs text-fg-subtle">{a.note}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title="Results">
        {loadingFirst ? (
          <LoadingRows rows={2} />
        ) : !data?.history.length ? (
          <EmptyState>Your finishes appear here after each cup.</EmptyState>
        ) : (
          <ul className="divide-y divide-hairline">
            {data.history.map((h) => (
              <li key={h.tournament_id} className="flex items-center justify-between gap-4 py-3.5 first:pt-0 last:pb-0">
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={cn(
                      "grid size-9 shrink-0 place-items-center rounded-full border",
                      h.champion ? "border-lamp/40 bg-lamp/15 text-lamp-soft" : "border-hairline text-fg-subtle",
                    )}
                  >
                    {h.champion ? <Crown className="size-4" /> : <Trophy className="size-4" />}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-fg">{h.title}</p>
                    <p className="mt-0.5 text-[0.8125rem] text-fg-subtle">
                      {h.game}, {formatStampLabel12(h.starts_at)}
                    </p>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-sm text-fg">{h.champion ? "Champion" : ordinal(h.placement)}</p>
                  <p className="mt-0.5 text-xs text-fg-subtle tnum">
                    {h.wins} won, {h.losses} lost
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
