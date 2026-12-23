import { cn } from "cn";
import type { ApiBooking } from "@/lib/api";
import { inr } from "@/lib/format";

/** Everything that made a booking cheaper or longer, in the order it came off. */
export function bookingSavings(b: ApiBooking): Array<{ label: string; value: string }> {
  const tier = b.tier_discount ?? 0;
  const parts = [
    { label: "Monthly free hour", off: b.monthly_discount ?? 0 },
    { label: "Member discount", off: tier },
    { label: "Reward", off: b.voucher_discount ?? 0 },
    { label: "Referral coupon", off: b.referral_discount ?? 0 },
    { label: b.promo_code ? `Promo ${b.promo_code}` : "Promo code", off: b.promo_discount ?? 0 },
  ]
    .filter((part) => part.off > 0)
    .map((part) => ({ label: part.label, value: `−${inr(part.off)}` }));
  const free = b.bonus_hours ?? 0;
  return free > 0 ? [{ label: free === 1 ? "Extra hour" : `${free} extra hours`, value: "free" }, ...parts] : parts;
}

/** The same on one short line: "Saved ₹65, 1 hour free". */
export function savingsLine(b: ApiBooking): string {
  const free = b.bonus_hours ?? 0;
  const hours = free ? `${free} ${free === 1 ? "hour" : "hours"} free` : "";
  if (!b.discount_applied) return hours;
  return `Saved ${inr(b.discount_applied)}${hours ? `, ${hours}` : ""}`;
}

export function BookingSavings({ booking, className }: { booking: ApiBooking; className?: string }) {
  const parts = bookingSavings(booking);
  if (parts.length === 0) return null;
  return (
    <dl className={cn("flex flex-col gap-1.5 text-[0.8125rem]", className)}>
      {parts.map((part) => (
        <div key={part.label} className="flex justify-between gap-4">
          <dt className="text-fg-muted">{part.label}</dt>
          <dd className="text-lamp-soft tnum">{part.value}</dd>
        </div>
      ))}
    </dl>
  );
}
