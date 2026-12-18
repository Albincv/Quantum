"use client";

import { useState } from "react";
import { Check, Copy, Loader2, Share2 } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Badge, statusVariant } from "@/components/ui/badge";
import { Field, Input } from "@/components/ui/input";
import { useAuth } from "@/components/auth-provider";
import { apiFetch, ApiError } from "@/lib/api";
import { formatStampLabel12, inr } from "@/lib/format";
import { EmptyState, Panel } from "./player-shell";

export function ReferralsClient() {
  const { user, me, refreshMe, notify } = useAuth();
  const [referralInput, setReferralInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  if (!user) return null;

  const summary = me?.referrals;
  const code = summary?.code || user.referral_code;
  const qualified = summary?.qualified ?? 0;
  const pending = summary?.pending ?? 0;
  const next = summary?.next ?? null;
  const milestones = summary?.milestones ?? [];
  const coupons = summary?.coupons ?? me?.coupons ?? [];
  const progress = next ? Math.min(100, Math.round((qualified / Math.max(1, next.count)) * 100)) : 100;

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
      notify("Invite code copied.");
    } catch {
      notify("Could not copy. Select the code and copy it instead.", "error");
    }
  }

  async function shareCode() {
    const text = `Book the room at Quantum Galaxy with my invite code ${code}.`;
    if (navigator.share) {
      try {
        await navigator.share({ title: "Quantum Galaxy", text });
      } catch {
        // Share sheet dismissed.
      }
    } else {
      await copyCode();
    }
  }

  async function handleApplyReferral(e: React.FormEvent) {
    e.preventDefault();
    if (!referralInput.trim()) return;
    setBusy(true);
    try {
      await apiFetch("/api/me/referrals/apply", {
        method: "POST",
        body: JSON.stringify({ code: referralInput.trim().toUpperCase() }),
      });
      setReferralInput("");
      await refreshMe();
      notify("Invite code applied.");
    } catch (err) {
      notify(err instanceof ApiError ? err.message : "Could not apply the invite code.", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
      <div className="flex flex-col gap-4">
        <Panel title="Your invite code">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-lamp/30 bg-lamp/[0.06] py-2 pr-2 pl-4 shadow-[0_0_40px_-20px_rgb(var(--lamp-rgb)/0.6)]">
            <span className="text-xl font-medium tracking-[0.14em] tnum text-fg select-all">{code}</span>
            <div className="flex gap-1">
              <Button variant="ghost" size="icon-sm" aria-label="Copy invite code" onClick={() => void copyCode()}>
                {copied ? <Check /> : <Copy />}
              </Button>
              <Button variant="ghost" size="icon-sm" aria-label="Share invite code" onClick={() => void shareCode()}>
                <Share2 />
              </Button>
            </div>
          </div>
          <p className="mt-4 text-sm leading-relaxed text-fg-muted">
            A friend counts once they finish their first paid session.
          </p>

          <div className="mt-6">
            <div className="flex items-baseline justify-between gap-4 text-[0.8125rem]">
              <span className="text-fg">
                {qualified} friend{qualified === 1 ? "" : "s"} qualified
                {pending ? <span className="text-fg-subtle">, {pending} pending</span> : null}
              </span>
              <span className="text-fg-muted tnum">
                {next ? `${next.remaining} to ${next.label}` : "All credits earned"}
              </span>
            </div>
            <div
              role="progressbar"
              aria-label="Referral progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress}
              className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-white/[0.08]"
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-lamp-deep via-lamp to-lamp-soft shadow-[0_0_12px_rgb(var(--lamp-rgb)/0.6)] transition-[width] duration-700"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>

          {milestones.length > 0 && (
            <ul className="mt-6 grid gap-2 sm:grid-cols-2">
              {milestones.map((m) => (
                <li
                  key={m.count}
                  className={cn(
                    "rounded-xl border p-4",
                    m.earned ? "border-lamp/35 bg-lamp/[0.07]" : "border-hairline bg-white/[0.02]",
                  )}
                >
                  <p className="text-xs text-fg-subtle tnum">{m.count} friends</p>
                  <p className="mt-1.5 text-sm font-medium text-fg">{inr(m.amount)} room credit</p>
                  <p className="mt-0.5 text-xs text-fg-muted tnum">+{m.points} points{m.earned ? ", earned" : ""}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        {summary?.can_apply ? (
          <Panel title="Got a friend's code?">
            <form onSubmit={handleApplyReferral} className="flex flex-col gap-4">
              <Field
                label="Invite code"
                htmlFor="apply-referral"
                hint="Add it before your first booking."
              >
                <div className="flex gap-2">
                  <Input
                    id="apply-referral"
                    value={referralInput}
                    onChange={(e) => setReferralInput(e.target.value.toUpperCase())}
                    placeholder="QG4F2A9C"
                    autoComplete="off"
                    maxLength={24}
                    className="tracking-[0.04em] uppercase"
                  />
                  <Button type="submit" variant="secondary" className="h-11 rounded-xl" disabled={busy || !referralInput.trim()}>
                    {busy ? <Loader2 className="animate-spin" /> : "Apply"}
                  </Button>
                </div>
              </Field>
            </form>
          </Panel>
        ) : summary?.referred_by ? (
          <Panel>
            <p className="text-sm text-fg-muted">
              You joined with <span className="text-fg">@{summary.referred_by.username}</span>&apos;s code.
            </p>
          </Panel>
        ) : null}
      </div>

      <div className="flex flex-col gap-4">
        <Panel title="Room credits">
          {coupons.length === 0 ? (
            <EmptyState>
              {milestones[0]
                ? `Invite ${milestones[0].count} friends to earn your first ${inr(milestones[0].amount)} credit.`
                : "Credits you earn appear here."}
            </EmptyState>
          ) : (
            <ul className="flex flex-col gap-2">
              {coupons.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-4 rounded-xl border border-hairline bg-raised/60 p-4">
                  <div>
                    <p className="text-sm font-medium text-fg">{c.label}</p>
                    <p className="mt-0.5 text-xs text-fg-subtle">
                      {c.status === "Used" && c.used_at
                        ? `Used ${formatStampLabel12(c.used_at)}`
                        : c.expires_at
                          ? `Expires ${formatStampLabel12(c.expires_at)}`
                          : "Choose it when you book"}
                    </p>
                  </div>
                  <Badge variant={statusVariant(c.status)}>{c.status}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Friends you invited">
          {!summary?.referred.length ? (
            <EmptyState>Nobody yet. Share your code to get started.</EmptyState>
          ) : (
            <ul className="divide-y divide-hairline">
              {summary.referred.map((r) => (
                <li key={`${r.member_id}-${r.created_at}`} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="truncate text-sm text-fg">{r.name}</p>
                    <p className="mt-0.5 truncate text-xs text-lamp-soft">@{r.username}</p>
                  </div>
                  <Badge variant={statusVariant(r.status)}>{r.status}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
