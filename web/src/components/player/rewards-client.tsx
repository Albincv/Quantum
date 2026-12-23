"use client";

import { useState } from "react";
import { Gift, Loader2 } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Badge, statusVariant } from "@/components/ui/badge";
import { useAuth } from "@/components/auth-provider";
import { apiFetch, ApiError, type LedgerRow, type RewardKind } from "@/lib/api";
import { formatStampLabel12 } from "@/lib/format";
import { EmptyState, LoadingRows, Panel } from "./player-shell";
import { useMemberResource } from "./use-member-resource";

/** Whether a reward comes off a booking, rather than being handed over at the desk. */
function onBooking(reward: { kind?: RewardKind } | undefined) {
  return reward?.kind === "credit" || reward?.kind === "hour";
}

export function RewardsClient() {
  const { user, me, refreshMe, notify, openBooking } = useAuth();
  const ledger = useMemberResource<LedgerRow[]>("/api/me/ledger");
  const [busyId, setBusyId] = useState("");

  if (!user) return null;

  async function handleRedeemReward(rewardId: string) {
    setBusyId(rewardId);
    try {
      await apiFetch("/api/rewards/redeem", {
        method: "POST",
        body: JSON.stringify({ reward_id: rewardId }),
      });
      await refreshMe();
      ledger.reload();
      notify(onBooking(rewards.find((r) => r.id === rewardId)) ? "Claimed. Use it on your next booking." : "Reward claimed. Show the voucher code at the desk.");
    } catch (err) {
      notify(err instanceof ApiError ? err.message : "Could not redeem the reward.", "error");
    } finally {
      setBusyId("");
    }
  }

  const rewards = me?.rewards ?? [];
  const vouchers = me?.vouchers ?? [];
  const rows = ledger.data ?? [];

  return (
    <div className="flex flex-col gap-4">
      <Panel
        title="Rewards"
        action={
          <span className="rounded-full border border-hairline-strong px-3 py-1 text-xs text-fg-muted tnum">
            {user.loyalty_points.toLocaleString("en-IN")} points to spend
          </span>
        }
      >
        {rewards.length === 0 ? (
          <EmptyState>No rewards available right now.</EmptyState>
        ) : (
          <ul className="grid gap-2 md:grid-cols-3">
            {rewards.map((r) => {
              const claimed = Boolean(r.claimed);
              const canAfford = user.loyalty_points >= r.cost;
              const short = r.cost - user.loyalty_points;
              return (
                <li
                  key={r.id}
                  className="flex flex-col justify-between gap-6 rounded-xl border border-hairline bg-raised/60 p-5 transition-colors hover:border-hairline-strong"
                >
                  <div>
                    <div className="flex items-center justify-between gap-3">
                      <Gift aria-hidden="true" className="size-4 text-lamp-soft" />
                      <span className="text-figure text-sm text-fg-muted">{r.cost} points</span>
                    </div>
                    <h3 className="text-subhead mt-4 text-[1.0625rem]">{r.label}</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-fg-muted">{r.details}</p>
                  </div>
                  <Button
                    size="sm"
                    variant={canAfford && !claimed ? "primary" : "secondary"}
                    disabled={claimed || !canAfford || busyId === r.id}
                    onClick={() => void handleRedeemReward(r.id)}
                  >
                    {busyId === r.id ? (
                      <Loader2 className="animate-spin" />
                    ) : claimed ? (
                      "Claimed"
                    ) : canAfford ? (
                      "Redeem"
                    ) : (
                      `${short} more points`
                    )}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      <Panel title="Your vouchers">
        {vouchers.length === 0 ? (
          <EmptyState>Rewards you claim appear here, ready to use on a booking.</EmptyState>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {vouchers.map((v) => (
              <li
                key={v.id}
                className={cn(
                  "flex items-center justify-between gap-4 rounded-xl border p-4",
                  v.status === "Open" ? "border-lamp/30 bg-lamp/[0.06]" : "border-hairline bg-raised/60",
                )}
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-fg">{v.label}</p>
                  <p className="mt-1 text-sm font-medium tracking-[0.12em] tnum text-lamp-soft">{v.code}</p>
                  <p className="mt-1 text-xs text-fg-subtle">
                    {v.status === "Used" && v.used_at
                      ? `Used ${formatStampLabel12(v.used_at)}`
                      : v.status === "Reserved"
                        ? "On your booking. It comes back if you cancel."
                        : `Expires ${formatStampLabel12(v.expires_at)}`}
                  </p>
                </div>
                {v.status === "Open" && onBooking(v) ? (
                  <Button size="sm" variant="secondary" className="shrink-0" onClick={() => openBooking({ hardwareId: "ps5" })}>
                    Use it
                  </Button>
                ) : (
                  <Badge variant={statusVariant(v.status)}>{v.status === "Reserved" ? "On a booking" : v.status}</Badge>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="Points history">
        {ledger.loading && !ledger.data ? (
          <LoadingRows rows={3} />
        ) : rows.length === 0 ? (
          <EmptyState>Points are added at the desk when a session ends.</EmptyState>
        ) : (
          <ul className="divide-y divide-hairline">
            {rows.map((row) => (
              <li key={row.id} className="flex items-center justify-between gap-4 py-3.5 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="truncate text-sm text-fg">{row.reason}</p>
                  <p className="mt-0.5 text-xs text-fg-subtle">
                    {formatStampLabel12(row.created_at)}
                    {row.actor_name ? `, by ${row.actor_name}` : ""}
                  </p>
                </div>
                <div className="shrink-0 text-right text-[0.8125rem] tnum">
                  <p className={row.points >= 0 ? "text-fg" : "text-fg-muted"}>
                    {row.points >= 0 ? `+${row.points}` : row.points} points
                  </p>
                  {row.xp_delta ? (
                    <p className="mt-0.5 text-lamp-soft">
                      {row.xp_delta > 0 ? `+${row.xp_delta}` : row.xp_delta} XP
                    </p>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
