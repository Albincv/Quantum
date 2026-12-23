/* ------------------------------------------------------------------
   What a session costs, worked out in the browser so the total moves
   as the booking does. Mirrors priceBooking() in backend/db.js, whose
   figure is the one that counts.
   ------------------------------------------------------------------ */

/** What can be taken off a booking, one at a time. */
export type Coupon =
  | { source: "voucher" | "referral"; id: string; label: string; off: { kind: "credit"; amount: number } | { kind: "hour"; hours: number } }
  | { source: "promo"; id: string; label: string; off: { kind: "percentage"; percent: number } | { kind: "upto"; amount: number } };

export type SessionPrice = {
  subtotal: number;
  /** The free hour a Galaxy Legend has each month. */
  monthlyDiscount: number;
  tierDiscount: number;
  couponDiscount: number;
  /** Everything taken off. */
  saved: number;
  total: number;
  /** Why the chosen coupon does nothing here, or "" when it does. */
  couponProblem: string;
};

/** Free hours first, then the member discount on what is left, then the coupon. */
export function priceSession({
  hourRate,
  hours,
  vrAmount,
  tierRate,
  monthlyHour,
  coupon,
}: {
  hourRate: number;
  hours: number;
  vrAmount: number;
  tierRate: number;
  monthlyHour: boolean;
  coupon: Coupon | null;
}): SessionPrice {
  const subtotal = hourRate * hours + vrAmount;
  const monthlyDiscount = monthlyHour ? hourRate : 0;

  let couponProblem = "";
  let passHours = coupon?.off.kind === "hour" ? coupon.off.hours : 0;
  if (passHours && passHours + (monthlyHour ? 1 : 0) > hours) {
    couponProblem = "Book at least as many hours as you have free to use this.";
    passHours = 0;
  }

  const charged = subtotal - monthlyDiscount - hourRate * passHours;
  const tierDiscount = Math.round(charged * tierRate);
  const payable = charged - tierDiscount;

  let couponDiscount = hourRate * passHours;
  if (coupon?.off.kind === "credit") {
    if (payable > coupon.off.amount) couponDiscount = coupon.off.amount;
    else couponProblem = `This needs a total above ₹${coupon.off.amount}. Add an hour, or keep it for another night.`;
  } else if (coupon?.off.kind === "percentage") {
    couponDiscount = Math.min(payable, Math.round((charged * coupon.off.percent) / 100));
  } else if (coupon?.off.kind === "upto") {
    couponDiscount = Math.min(payable, coupon.off.amount);
  }

  const saved = monthlyDiscount + tierDiscount + couponDiscount;
  return { subtotal, monthlyDiscount, tierDiscount, couponDiscount, saved, total: subtotal - saved, couponProblem };
}

/** Free hours after a session: as many as the tier earns and the room can give. */
export function bonusHoursFor(bonusEvery: number, hours: number, freeAfter: number) {
  return bonusEvery > 0 ? Math.min(Math.floor(hours / bonusEvery), freeAfter) : 0;
}
