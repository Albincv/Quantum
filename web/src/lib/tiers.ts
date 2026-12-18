import type { ApiTier, ApiUser } from "@/lib/api";

export type TierStatus = {
  meta: ApiTier | null;
  /** 0–100, progress from the current tier floor to the next tier. */
  progress: number;
  /** XP still needed for the next tier; 0 at the top tier. */
  toNext: number;
  next: string | null;
  /** Whole-percent room discount for the member's tier. */
  discountPct: number;
};

/** One place to read tier progress, so the pass, drawer and hub agree. */
export function tierStatus(user: ApiUser, tiers: ApiTier[] | undefined): TierStatus {
  const list = tiers || [];
  const meta = list.find((tier) => tier.name === user.membership_tier) || list[0] || null;
  const progress = meta?.target
    ? Math.min(
        100,
        Math.max(
          0,
          Math.round(
            ((user.tier_points - meta.min) / Math.max(1, meta.target - meta.min)) * 100,
          ),
        ),
      )
    : 100;
  return {
    meta,
    progress,
    toNext: meta?.target ? Math.max(0, meta.target - user.tier_points) : 0,
    next: meta?.next ?? null,
    discountPct: Math.round((meta?.discount ?? 0) * 100),
  };
}
