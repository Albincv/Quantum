import { cn } from "cn";
import type { ApiTier, ApiUser } from "@/lib/api";
import { tierStatus } from "@/lib/tiers";

/** Progress bar from the current tier floor to the next tier. */
export function TierMeter({
  user,
  tiers,
  className,
}: {
  user: ApiUser;
  tiers: ApiTier[] | undefined;
  className?: string;
}) {
  const status = tierStatus(user, tiers);
  return (
    <div className={cn("flex flex-col gap-2.5", className)}>
      <div className="flex items-baseline justify-between gap-4 text-[0.8125rem]">
        <span className="font-medium text-fg">{user.membership_tier}</span>
        <span className="text-fg-muted tnum">
          {status.next
            ? `${status.toNext} XP to ${status.next}`
            : "Top tier reached"}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label="Tier progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={status.progress}
        className="h-1.5 overflow-hidden rounded-full bg-white/[0.08]"
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-lamp-deep via-lamp to-lamp-soft shadow-[0_0_12px_rgb(var(--lamp-rgb)/0.6)] transition-[width] duration-700 ease-out-expo"
          style={{ width: `${status.progress}%` }}
        />
      </div>
      {status.meta?.target ? (
        <div className="flex justify-between text-xs text-fg-subtle tnum">
          <span>{status.meta.min} XP</span>
          <span>{status.meta.target} XP</span>
        </div>
      ) : null}
    </div>
  );
}

/** Spendable points, lifetime XP and the member room rate. */
export function LoyaltyStats({
  user,
  tiers,
  className,
}: {
  user: ApiUser;
  tiers: ApiTier[] | undefined;
  className?: string;
}) {
  const status = tierStatus(user, tiers);
  const items = [
    { label: "Points", value: user.loyalty_points.toLocaleString("en-IN"), note: "to spend" },
    { label: "Lifetime XP", value: user.tier_points.toLocaleString("en-IN"), note: "sets your tier" },
    {
      label: "Room rate",
      value: status.discountPct ? `−${status.discountPct}%` : "Standard",
      note: status.discountPct ? "off every booking" : `discounts start at ${status.next ?? "Gamer"}`,
    },
  ];
  return (
    <div className={cn("@container", className)}>
      {/* Three across when there is room; in a narrow column the room rate
          takes its own row so "Standard" never clips. */}
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-hairline bg-hairline @[22rem]:grid-cols-3">
        {items.map((item) => (
          <div
            key={item.label}
            className="flex min-w-0 flex-col gap-1 bg-raised px-3 py-3.5 last:col-span-2 sm:px-4 @[22rem]:last:col-span-1"
          >
            <dt className="text-xs text-fg-subtle">{item.label}</dt>
            <dd className="text-figure text-xl leading-tight text-fg">{item.value}</dd>
            <dd className="text-xs text-fg-subtle">{item.note}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
