"use client";

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { AlertCircle, Bell, Loader2, MessageCircle, X } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect } from "@/components/ui/input";
import { useAuth, type BookingPreset } from "@/components/auth-provider";
import { MOTION_OK, gsap, useGSAP } from "@/lib/gsap";
import {
  apiFetch,
  ApiError,
  type ApiBooking,
  type AvailabilityResponse,
  type AvailabilitySlot,
} from "@/lib/api";
import {
  LOUNGE,
  PS5_DURATIONS,
  PS5_RATES,
  VR_MAX_TURNS,
  VR_PRICE_PER_TURN,
  VR_TURN_MINUTES,
  XP_PER_HOUR,
} from "@/lib/data";
import {
  endTimeFromStart,
  formatDateLabel,
  formatDurationLabel,
  formatEnd12,
  formatTime12,
  formatTimeRange12,
  inr,
  isoDateOffset,
} from "@/lib/format";

type AppliedPromo = {
  code: string;
  promo_discount: number;
  tier_discount: number;
  total: number;
};

type SlotResult = {
  key: string;
  slots: AvailabilitySlot[];
  error: string;
};

type DayChip = { iso: string; top: string; day: number; label: string };

/** 0 (no VR) up to the per-booking limit. */
const VR_CHOICES = Array.from({ length: VR_MAX_TURNS + 1 }, (_, i) => i);

function slotKey(date: string, hardware: string, durationMinutes: number) {
  return `${date}|${hardware}|${durationMinutes}`;
}

function count(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

function clampTurns(value: number | undefined) {
  const n = Math.round(Number(value) || 0);
  return Math.min(VR_MAX_TURNS, Math.max(0, n));
}

/** When a session ends, as shown: "6 pm", or midnight for a session that runs to 00:00. */
function until(start: string, durationMinutes: number) {
  return formatEnd12(endTimeFromStart(start, durationMinutes / 60));
}

function validDuration(minutes: number | undefined) {
  return PS5_DURATIONS.includes(minutes as (typeof PS5_DURATIONS)[number]) ? Number(minutes) : 120;
}

/** Receipt row: quiet label on the left, the value on the right. */
function Row({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: string;
  tone?: "default" | "muted" | "accent";
}) {
  return (
    <div className="flex items-baseline justify-between gap-6 py-2.5 text-sm">
      <dt className="text-fg-subtle">{label}</dt>
      <dd
        className={cn(
          "text-right tnum",
          tone === "accent" ? "text-lamp-soft" : tone === "muted" ? "text-fg-subtle" : "text-fg",
        )}
      >
        {value}
      </dd>
    </div>
  );
}

/** One question on the sheet: its name on the left, the answer on the right. */
function Question({
  labelId,
  label,
  aside,
  note,
  children,
  rowRef,
  tall = false,
}: {
  labelId: string;
  label: string;
  aside?: ReactNode;
  note?: ReactNode;
  children: ReactNode;
  rowRef?: React.Ref<HTMLDivElement>;
  /** The control is the tall track (the days), so the label centres on that. */
  tall?: boolean;
}) {
  return (
    <div
      ref={rowRef}
      data-row
      className="grid gap-3.5 border-b border-hairline py-6 md:grid-cols-[8.5rem_minmax(0,1fr)] md:gap-10 md:py-7"
    >
      <div
        className={cn(
          "flex items-baseline justify-between gap-4 md:flex-col md:items-start md:justify-center md:gap-0.5 md:self-start",
          tall ? "md:min-h-[4.625rem]" : "md:min-h-[3.625rem]",
        )}
      >
        <h3 id={labelId} className="font-sans text-[0.9375rem] font-medium tracking-normal text-fg">
          {label}
        </h3>
        {aside ? <p className="text-[0.8125rem] text-fg-subtle tnum">{aside}</p> : null}
      </div>
      <div className="min-w-0">
        {children}
        {note ? <div className="mt-3.5 text-[0.8125rem] leading-relaxed text-fg-subtle">{note}</div> : null}
      </div>
    </div>
  );
}

/** Radio buttons drawn as one track, with a pill of light that slides to the choice. */
function Track<T extends number | string>({
  name,
  labelledBy,
  options,
  value,
  onChange,
  tall = false,
}: {
  name: string;
  labelledBy: string;
  options: Array<{ value: T; label: ReactNode; sr?: string }>;
  value: T;
  onChange: (next: T) => void;
  tall?: boolean;
}) {
  const n = options.length;
  const index = options.findIndex((o) => o.value === value);
  return (
    <div
      role="radiogroup"
      aria-labelledby={labelledBy}
      className="relative grid rounded-full border border-hairline-strong bg-white/[0.02] p-1"
      style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}
    >
      <span
        aria-hidden="true"
        className={cn(
          "absolute top-1 bottom-1 left-1 rounded-full bg-fg shadow-[0_10px_30px_-12px_rgb(var(--screen-rgb)/0.8)] transition-[transform,opacity] duration-500 ease-out-expo",
          index < 0 && "opacity-0",
        )}
        style={{ width: `calc((100% - 0.5rem) / ${n})`, transform: `translateX(${Math.max(0, index) * 100}%)` }}
      />
      {options.map((o) => {
        const on = o.value === value;
        return (
          <label
            key={String(o.value)}
            className={cn(
              "relative z-10 flex cursor-pointer flex-col items-center justify-center rounded-full leading-tight transition-colors duration-300 has-focus-visible:ring-2 has-focus-visible:ring-focus",
              tall ? "h-16" : "h-12",
              on ? "text-canvas" : "text-fg-muted hover:text-fg",
            )}
          >
            <input
              type="radio"
              name={name}
              value={String(o.value)}
              checked={on}
              onChange={() => onChange(o.value)}
              className="sr-only"
            />
            {o.label}
            {o.sr ? <span className="sr-only">{o.sr}</span> : null}
          </label>
        );
      })}
    </div>
  );
}

/**
 * Booking on one sheet: players, hours, the day, a start time and any VR
 * turns, with the evening adding up beside it and one button to confirm.
 * Moving a booking shows only the day and the time.
 * Lives inside the full-screen booking overlay (components/modals/booking-modal).
 */
export function BookingStudio({
  preset,
  onDone,
}: {
  preset?: BookingPreset;
  onDone?: () => void;
}) {
  const { user, me, authOpen, openAuth, openTicket, refreshMe, notify } = useAuth();
  /** Set by "Sign in to confirm": once they are signed in, the booking carries on. */
  const confirmAfterAuth = useRef(false);
  const uid = useId();
  const ids = {
    players: `${uid}-players`,
    hours: `${uid}-hours`,
    day: `${uid}-day`,
    time: `${uid}-time`,
    vr: `${uid}-vr`,
  };

  const rescheduleTarget = preset?.rescheduleBooking || null;
  // Every new booking is the PS5 room; VR is added to it in turns. Older VR-only
  // bookings can still be moved, so a reschedule keeps the booking's own hardware.
  const hardware: "ps5" | "vr" = rescheduleTarget?.hardware_id === "vr" ? "vr" : "ps5";

  const [players, setPlayers] = useState<number>(preset?.players || 2);
  const [durationMinutes, setDurationMinutes] = useState<number>(
    rescheduleTarget
      ? Math.round(rescheduleTarget.duration_hours * 60)
      : validDuration(preset?.durationMinutes),
  );
  const [vrTurns, setVrTurns] = useState<number>(() =>
    clampTurns(
      rescheduleTarget
        ? rescheduleTarget.vr_turns
        : (preset?.vrTurns ?? (preset?.hardwareId === "vr" ? 1 : 0)),
    ),
  );
  const [dates, setDates] = useState<DayChip[]>([]);
  const [date, setDate] = useState<string>(
    rescheduleTarget?.booking_date || preset?.date || "",
  );
  const sheetRef = useRef<HTMLDivElement>(null);
  const timeRowRef = useRef<HTMLDivElement>(null);

  const [slotResult, setSlotResult] = useState<SlotResult | null>(null);
  const [selectedStart, setSelectedStart] = useState<string>(preset?.startTime || "");

  const [promoInput, setPromoInput] = useState("");
  const [appliedPromo, setAppliedPromo] = useState<AppliedPromo | null>(null);
  const [promoStatus, setPromoStatus] = useState("");
  const [promoOpen, setPromoOpen] = useState(false);
  const [couponId, setCouponId] = useState("");
  const [couponDiscount, setCouponDiscount] = useState(0);

  const [waitlistTime, setWaitlistTime] = useState("");
  const [waitlistBusy, setWaitlistBusy] = useState(false);
  const [waitlistStatus, setWaitlistStatus] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [timeHint, setTimeHint] = useState("");

  // The sheet arrives as one movement: each question rises in turn.
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        gsap.from("[data-row], [data-summary]", {
          opacity: 0,
          y: 18,
          duration: 0.9,
          ease: "expo.out",
          stagger: 0.06,
          delay: 0.12,
          clearProps: "opacity,transform",
        });
      });
      return () => mm.revert();
    },
    { scope: sheetRef },
  );

  // Date chips depend on the visitor's clock, so they are built after mount.
  useEffect(() => {
    const weekday = new Intl.DateTimeFormat("en-IN", { weekday: "short" });
    const chips = Array.from({ length: 7 }, (_, i) => {
      const iso = isoDateOffset(i);
      return {
        iso,
        top: i === 0 ? "Today" : weekday.format(new Date(`${iso}T12:00:00`)),
        day: Number(iso.slice(8)),
        label: i === 0 ? "Today" : i === 1 ? "Tomorrow" : formatDateLabel(iso),
      };
    });
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDates(chips);
    setDate((prev) => prev || chips[0]?.iso || "");
  }, []);

  // Live availability for the chosen day and length. Results are keyed by
  // request, so a stale answer never shows as current and loading is derived.
  useEffect(() => {
    if (!date) return;
    const key = slotKey(date, hardware, durationMinutes);
    let active = true;
    apiFetch<AvailabilityResponse>(
      `/api/availability?date=${encodeURIComponent(date)}&hardware=${hardware}&duration_minutes=${durationMinutes}`,
    )
      .then((res) => {
        if (!active) return;
        const slots = res.slots || [];
        setSlotResult({ key, slots, error: "" });
        setSelectedStart((prev) => (slots.some((s) => s.time === prev && s.open) ? prev : ""));
      })
      .catch((err) => {
        if (!active) return;
        setSlotResult({
          key,
          slots: [],
          error:
            err instanceof ApiError
              ? err.message
              : "We can't reach the live schedule right now. Message the desk on WhatsApp instead.",
        });
      });
    return () => {
      active = false;
    };
  }, [date, hardware, durationMinutes]);

  const requestKey = slotKey(date, hardware, durationMinutes);
  const current = slotResult && slotResult.key === requestKey ? slotResult : null;
  const slotsLoading = Boolean(date) && !current;
  const slots = current?.slots ?? [];
  const slotsError = current?.error ?? "";

  // Price: the PS5 hourly rate for the group, plus each VR turn. Mirrors
  // priceBooking() in backend/db.js; the server's figure is the one charged.
  const ps5Rate = PS5_RATES.find((r) => r.players === players)?.rate ?? PS5_RATES[0].rate;
  const ps5Amount = Math.round(ps5Rate * (durationMinutes / 60));
  const vrAmount = vrTurns * VR_PRICE_PER_TURN;
  const subtotal = ps5Amount + vrAmount;

  const tierDiscountRate = useMemo(() => {
    if (!user || !me?.tiers) return 0;
    return me.tiers.find((t) => t.name === user.membership_tier)?.discount ?? 0;
  }, [user, me]);

  const tierDiscount = Math.round(subtotal * tierDiscountRate);
  const promoDiscount = appliedPromo?.promo_discount ?? 0;
  const finalAmount = Math.max(0, subtotal - tierDiscount - promoDiscount - couponDiscount);
  const total = rescheduleTarget ? rescheduleTarget.final_amount : finalAmount;

  const xpEarned = Math.max(1, Math.round((durationMinutes / 60) * XP_PER_HOUR));

  const openSlots = slots.filter((s) => s.open);
  const allClosed = !slotsLoading && !slotsError && slots.length > 0 && openSlots.length === 0;
  const endTime = selectedStart ? until(selectedStart, durationMinutes) : "";

  /** Promo and coupon amounts depend on players, length and VR turns. */
  function clearDiscounts() {
    setAppliedPromo(null);
    setPromoStatus("");
    setCouponId("");
    setCouponDiscount(0);
  }

  function selectPlayers(next: number) {
    if (next === players) return;
    setPlayers(next);
    clearDiscounts();
  }

  function selectDuration(next: number) {
    if (next === durationMinutes) return;
    setDurationMinutes(next);
    clearDiscounts();
  }

  function selectVrTurns(next: number) {
    if (next === vrTurns) return;
    setVrTurns(next);
    clearDiscounts();
  }

  function selectDate(next: string) {
    if (!next || next === date) return;
    setDate(next);
    setWaitlistTime("");
    setWaitlistStatus("");
  }

  // ---------------------------------------------------------------- discounts

  async function handleApplyPromo() {
    const code = promoInput.trim().toUpperCase();
    if (!code) {
      setAppliedPromo(null);
      setPromoStatus("");
      return;
    }
    if (!user) {
      openAuth();
      notify("Sign in or create a free account to use a promo code.");
      return;
    }
    // One discount code per booking: a promo replaces any chosen coupon.
    setCouponId("");
    setCouponDiscount(0);
    setPromoStatus("Checking code…");
    try {
      const res = await apiFetch<AppliedPromo>("/api/promo-codes/validate", {
        method: "POST",
        body: JSON.stringify({
          hardware_id: "ps5",
          player_count: players,
          duration_minutes: durationMinutes,
          vr_turns: vrTurns,
          promo_code: code,
        }),
      });
      setAppliedPromo(res);
      setPromoStatus(`${res.code} applied. You save ${inr(res.promo_discount)}.`);
    } catch (err) {
      setAppliedPromo(null);
      setPromoStatus(err instanceof ApiError ? err.message : "Could not apply code.");
    }
  }

  function removePromo() {
    setAppliedPromo(null);
    setPromoStatus("");
    setPromoInput("");
  }

  async function handleCouponChange(nextId: string) {
    setCouponId(nextId);
    if (!nextId) {
      setCouponDiscount(0);
      return;
    }
    // One discount code per booking: a coupon replaces any applied promo.
    removePromo();
    try {
      const res = await apiFetch<{ coupon_discount: number }>("/api/coupons/validate", {
        method: "POST",
        body: JSON.stringify({
          hardware_id: "ps5",
          player_count: players,
          duration_minutes: durationMinutes,
          vr_turns: vrTurns,
          referral_coupon_id: nextId,
        }),
      });
      setCouponDiscount(res.coupon_discount || 0);
    } catch (err) {
      setCouponId("");
      setCouponDiscount(0);
      notify(err instanceof ApiError ? err.message : "Coupon could not be applied.", "error");
    }
  }

  // ---------------------------------------------------------------- waitlist & confirm

  async function handleJoinWaitlist(preferredTime?: string) {
    if (!user) {
      openAuth();
      notify("Sign in or create a free account so we can tell you when a slot opens.");
      return;
    }
    setWaitlistBusy(true);
    setWaitlistStatus("");
    try {
      const res = await apiFetch<{ already?: boolean }>("/api/waitlist", {
        method: "POST",
        body: JSON.stringify({
          hardware_id: hardware,
          booking_date: date,
          duration_minutes: durationMinutes,
          start_time: preferredTime || waitlistTime || undefined,
        }),
      });
      setWaitlistStatus(
        res.already
          ? "You're already on the waitlist for this night."
          : "You're on the waitlist. We'll message you if the room frees up.",
      );
      void refreshMe();
    } catch (err) {
      setWaitlistStatus(err instanceof ApiError ? err.message : "Could not join the waitlist.");
    } finally {
      setWaitlistBusy(false);
    }
  }

  /** Confirming without a time: bring the times into view and say so there. */
  function askForTime() {
    setTimeHint("Choose a start time first.");
    const row = timeRowRef.current;
    if (!row) return;
    const smooth = window.matchMedia(MOTION_OK).matches;
    row.scrollIntoView({ block: "center", behavior: smooth ? "smooth" : "auto" });
    row.querySelector<HTMLButtonElement>("[data-start]:not(:disabled)")?.focus({ preventScroll: true });
  }

  async function handleConfirm() {
    setSubmitError("");
    if (!selectedStart) {
      askForTime();
      return;
    }
    if (!user) {
      confirmAfterAuth.current = true;
      openAuth();
      notify("Create a free account or sign in, and this booking goes straight through.");
      return;
    }
    setSubmitting(true);
    try {
      if (rescheduleTarget) {
        const res = await apiFetch<{ booking: ApiBooking }>(
          `/api/bookings/${rescheduleTarget.id}/reschedule`,
          {
            method: "POST",
            body: JSON.stringify({ booking_date: date, start_time: selectedStart }),
          },
        );
        await refreshMe();
        notify(`Moved to ${formatDateLabel(date)} at ${formatTime12(selectedStart)}.`);
        onDone?.();
        openTicket(res.booking);
      } else {
        const res = await apiFetch<{ booking: ApiBooking }>("/api/bookings", {
          method: "POST",
          body: JSON.stringify({
            hardware_id: "ps5",
            player_count: players,
            vr_turns: vrTurns,
            booking_date: date,
            start_time: selectedStart,
            duration_minutes: durationMinutes,
            promo_code: appliedPromo?.code || undefined,
            referral_coupon_id: couponId || undefined,
            channel: "website",
          }),
        });
        await refreshMe();
        notify(`Booked for ${formatDateLabel(date)} at ${formatTime12(selectedStart)}.`);
        onDone?.();
        openTicket(res.booking);
      }
    } catch (err) {
      setSubmitError(err instanceof ApiError ? err.message : "Could not complete the booking.");
    } finally {
      setSubmitting(false);
    }
  }

  // Signed in from "Sign in to confirm": finish the booking they asked for.
  // Closing the sign-in without an account lets it go.
  useEffect(() => {
    if (!confirmAfterAuth.current) return;
    if (!user) {
      if (!authOpen) confirmAfterAuth.current = false;
      return;
    }
    // On the next tick, once the sign-in has settled; a re-render before then
    // reschedules it with the newer choices.
    const id = window.setTimeout(() => {
      confirmAfterAuth.current = false;
      void handleConfirm();
    }, 0);
    return () => window.clearTimeout(id);
    // Runs on sign-in and on the dialog closing, with this render's choices.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, authOpen]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    void handleConfirm();
  }

  const whatsappFallbackHref = useMemo(() => {
    const lines = [
      rescheduleTarget
        ? `Hi Quantum Galaxy, I'd like to move booking ${rescheduleTarget.booking_reference}.`
        : "Hi Quantum Galaxy, I'd like to book the room.",
      rescheduleTarget
        ? `Booking: ${rescheduleTarget.session_type || rescheduleTarget.hardware_name}`
        : `Session: PS5, ${count(players, "player")}`,
      ...(rescheduleTarget ? [] : [vrTurns ? `VR: ${count(vrTurns, "turn")} of ${VR_TURN_MINUTES} minutes` : "VR: none"]),
      `Date: ${formatDateLabel(date) || date}`,
      `Length: ${formatDurationLabel(durationMinutes)}`,
      selectedStart ? `Time: ${formatTimeRange12(selectedStart, endTimeFromStart(selectedStart, durationMinutes / 60))}` : "Time: flexible",
      `Estimate: ${inr(total)}`,
    ];
    return `${LOUNGE.whatsapp}?text=${encodeURIComponent(lines.join("\n"))}`;
  }, [rescheduleTarget, players, vrTurns, date, durationMinutes, selectedStart, total]);

  const maxDate = isoDateOffset(180);
  const minDate = isoDateOffset(0);
  const openCoupons = (me?.coupons || []).filter((c) => c.status === "Open");
  const onStrip = dates.some((d) => d.iso === date);

  // ---------------------------------------------------------------- pieces

  const vrLabel = vrTurns
    ? `${count(vrTurns, "turn")}, ${vrTurns * VR_TURN_MINUTES} minutes`
    : "No VR";

  const confirmLabel = submitting ? null : rescheduleTarget
    ? "Confirm new time"
    : user
      ? "Confirm booking"
      : "Sign in to confirm";

  const discounts = !rescheduleTarget ? (
    <div className="flex flex-col gap-5">
      {appliedPromo || promoOpen ? (
        <Field
          label="Promo code"
          htmlFor="booking-promo"
          hint={promoStatus || undefined}
          tone={appliedPromo ? "success" : "default"}
        >
          {appliedPromo ? (
            <div className="flex h-11 items-center justify-between rounded-xl border border-success/30 bg-success/[0.06] pr-1.5 pl-3.5">
              <span className="text-sm font-medium tracking-[0.04em] text-fg tnum">{appliedPromo.code}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Remove promo code"
                onClick={removePromo}
              >
                <X />
              </Button>
            </div>
          ) : (
            <div className="flex gap-2">
              <Input
                id="booking-promo"
                value={promoInput}
                onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handleApplyPromo();
                  }
                }}
                autoFocus
                autoComplete="off"
                className="tracking-[0.04em] uppercase"
              />
              <Button
                type="button"
                variant="secondary"
                className="h-11 rounded-xl"
                onClick={() => void handleApplyPromo()}
              >
                Apply
              </Button>
            </div>
          )}
        </Field>
      ) : (
        <button
          type="button"
          onClick={() => setPromoOpen(true)}
          className="link-line self-start text-[0.875rem] text-fg-muted transition-colors hover:text-fg"
        >
          Add a promo code
        </button>
      )}

      {openCoupons.length > 0 && (
        <Field
          label="Referral coupon"
          htmlFor="booking-coupon"
          hint={appliedPromo ? "Choosing a coupon removes the promo code." : undefined}
        >
          <NativeSelect
            id="booking-coupon"
            value={couponId}
            onChange={(e) => void handleCouponChange(e.target.value)}
          >
            <option value="">No coupon</option>
            {openCoupons.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label} (−{inr(c.amount)})
              </option>
            ))}
          </NativeSelect>
        </Field>
      )}
    </div>
  ) : null;

  const summary = (
    <div className="panel flex flex-col rounded-[1.75rem] p-6 md:p-8">
      <p className="text-subhead">Your evening</p>
      <p className="mt-2 text-[0.9375rem] leading-relaxed text-fg-muted">
        {date ? formatDateLabel(date) : "Pick a day"}
        {selectedStart ? `, ${formatTime12(selectedStart)} to ${endTime}` : ", time not chosen yet"}
      </p>

      <dl className="mt-5 border-t border-hairline">
        {rescheduleTarget ? (
          <>
            <Row label="Booking" value={rescheduleTarget.session_type || rescheduleTarget.hardware_name} />
            <Row label="Length" value={formatDurationLabel(durationMinutes)} />
          </>
        ) : (
          <>
            <Row label={`PS5 for ${count(players, "player")}, ${formatDurationLabel(durationMinutes)}`} value={inr(ps5Amount)} />
            <Row label={vrTurns ? `VR, ${vrLabel}` : "VR"} value={vrTurns ? inr(vrAmount) : "None"} tone={vrTurns ? "default" : "muted"} />
            {tierDiscount > 0 && (
              <Row label={`${user?.membership_tier} discount`} value={`−${inr(tierDiscount)}`} tone="accent" />
            )}
            {promoDiscount > 0 && (
              <Row label={`Promo ${appliedPromo?.code}`} value={`−${inr(promoDiscount)}`} tone="accent" />
            )}
            {couponDiscount > 0 && (
              <Row label="Referral coupon" value={`−${inr(couponDiscount)}`} tone="accent" />
            )}
          </>
        )}
      </dl>

      <div className="mt-3 flex items-baseline justify-between gap-6 border-t border-hairline-strong pt-5">
        <p className="text-sm text-fg">{rescheduleTarget ? "Price unchanged" : "Pay at the desk"}</p>
        <p key={total} className="text-figure animate-[rise-in_0.6s_var(--ease-out-expo)_both] text-[2.75rem] leading-none text-fg motion-reduce:animate-none">
          {inr(total)}
        </p>
      </div>
      <p className="mt-3 text-[0.8125rem] leading-relaxed text-fg-subtle">
        {rescheduleTarget
          ? "Only the date and time change."
          : `Nothing is charged online. You earn ${xpEarned} XP after your visit.`}
      </p>

      {discounts ? <div className="mt-8">{discounts}</div> : null}

      {/* From lg up the one button lives here; below that it sits in the bar at the bottom. */}
      <div className="mt-9 hidden flex-col gap-4 lg:flex">
        {submitError && (
          <p role="alert" className="flex items-start gap-2.5 text-sm text-danger">
            <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            {submitError}
          </p>
        )}
        <button
          type="submit"
          disabled={submitting}
          className="btn-lamp inline-flex h-14 w-full items-center justify-center rounded-full px-8 text-[0.9375rem] outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-4 focus-visible:ring-offset-canvas disabled:opacity-60"
        >
          {submitting ? <Loader2 aria-label="Booking" className="size-5 animate-spin" /> : confirmLabel}
        </button>
        {!user && (
          <p className="text-[0.8125rem] leading-relaxed text-fg-subtle">
            You&apos;ll sign in or create a free account to hold the time. Your pass and XP live there too.
          </p>
        )}
      </div>

      <p className="mt-6 text-[0.8125rem] text-fg-subtle">
        Rather book by message?{" "}
        <a href={whatsappFallbackHref} target="_blank" rel="noreferrer" className="link-line text-fg-muted hover:text-fg">
          Send these details on WhatsApp
        </a>
      </p>
    </div>
  );

  // ---------------------------------------------------------------- the sheet

  return (
    <form onSubmit={handleSubmit} className="flex min-h-[calc(100dvh-var(--header-h))] flex-col" noValidate>
      <div ref={sheetRef} className="shell grid flex-1 gap-14 pt-10 pb-16 md:pt-16 lg:grid-cols-12 lg:gap-10">
        <div className="min-w-0 lg:col-span-7">
          <div data-row className="flex flex-col gap-4 pb-6">
            <h2 className="max-w-[16ch] text-[clamp(2.25rem,1.4rem+2.6vw,3.75rem)] leading-[0.98] font-light tracking-[-0.04em] [font-stretch:120%]">
              {rescheduleTarget ? "Choose a new time." : "Who's coming, and when?"}
            </h2>
            <p className="text-lead max-w-[46ch]">
              {rescheduleTarget
                ? `Now ${formatDateLabel(rescheduleTarget.booking_date)} at ${formatTime12(rescheduleTarget.start_time)}. Everything else stays the same.`
                : "The whole room is yours for the session. Choose below, confirm once, and pay at the desk."}
            </p>
          </div>

          <div className="border-t border-hairline">
            {!rescheduleTarget && (
              <>
                <Question
                  labelId={ids.players}
                  label="Players"
                  aside={`${inr(ps5Rate)} an hour`}
                >
                  <Track
                    name="booking-players"
                    labelledBy={ids.players}
                    value={players}
                    onChange={selectPlayers}
                    options={PS5_RATES.map((r) => ({
                      value: r.players,
                      label: <span className="text-figure text-[1.5rem]">{r.players}</span>,
                      sr: r.players === 1 ? " player" : " players",
                    }))}
                  />
                </Question>

                <Question
                  labelId={ids.hours}
                  label="Hours"
                  aside={formatDurationLabel(durationMinutes)}
                  note={"Open 4\u00a0pm to midnight, so the last start is 11\u00a0pm."}
                >
                  <Track
                    name="booking-hours"
                    labelledBy={ids.hours}
                    value={durationMinutes}
                    onChange={selectDuration}
                    options={PS5_DURATIONS.map((mins) => ({
                      value: mins,
                      label: <span className="text-[0.9375rem] tnum">{mins / 60}</span>,
                      sr: mins === 60 ? " hour" : " hours",
                    }))}
                  />
                </Question>
              </>
            )}

            <Question
              labelId={ids.day}
              label="Day"
              tall
              aside={date && !onStrip ? formatDateLabel(date) : undefined}
              note={
                <label className="inline-flex flex-wrap items-center gap-x-3 gap-y-2">
                  <span>Another day</span>
                  <Input
                    type="date"
                    min={minDate}
                    max={maxDate}
                    value={date}
                    onChange={(e) => selectDate(e.target.value)}
                    className="h-10 w-[11rem] text-sm tnum"
                  />
                </label>
              }
            >
              {dates.length > 0 ? (
                <Track
                  name="booking-day"
                  labelledBy={ids.day}
                  value={onStrip ? date : ""}
                  onChange={(iso) => selectDate(iso)}
                  tall
                  options={dates.map((d) => ({
                    value: d.iso,
                    label: (
                      <>
                        <span className="text-[0.6875rem] opacity-80">{d.top}</span>
                        <span className="text-figure text-[1.375rem] leading-none">{d.day}</span>
                      </>
                    ),
                    sr: `, ${d.label}`,
                  }))}
                />
              ) : (
                <div aria-hidden="true" className="h-[4.5rem] rounded-full border border-hairline-strong" />
              )}
            </Question>

            <Question
              labelId={ids.time}
              label="Start time"
              aside={selectedStart ? `${formatTime12(selectedStart)} to ${endTime}` : undefined}
              rowRef={timeRowRef}
              note={
                timeHint && !selectedStart ? (
                  <p role="status" className="flex items-center gap-2 text-lamp-soft">
                    <AlertCircle aria-hidden="true" className="size-4 shrink-0" />
                    {timeHint}
                  </p>
                ) : (
                  `Shown times are free for the full ${formatDurationLabel(durationMinutes)}. Tap a taken one to join its waitlist.`
                )
              }
            >
              {slotsLoading ? (
                <p role="status" className="flex h-12 items-center gap-2.5 text-sm text-fg-muted">
                  <Loader2 className="size-4 animate-spin text-screen-soft" />
                  Checking the room&apos;s schedule…
                </p>
              ) : slotsError ? (
                <div className="flex flex-col items-start gap-4 text-sm text-fg-muted">
                  <p className="flex items-start gap-2.5">
                    <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-danger" />
                    {slotsError}
                  </p>
                  <Button
                    nativeButton={false}
                    variant="secondary"
                    size="sm"
                    render={<a href={whatsappFallbackHref} target="_blank" rel="noreferrer" />}
                  >
                    <MessageCircle />
                    Book on WhatsApp
                  </Button>
                </div>
              ) : slots.length === 0 ? (
                <p className="flex min-h-12 items-center text-sm text-fg-muted">
                  No start times fit that length on this day. Try fewer hours or another day.
                </p>
              ) : (
                <div role="group" aria-labelledby={ids.time} className="grid grid-cols-4 gap-2">
                  {slots.map((slot) => {
                    const selected = selectedStart === slot.time;
                    if (slot.open) {
                      return (
                        <button
                          key={slot.time}
                          type="button"
                          data-start
                          aria-pressed={selected}
                          aria-label={`${formatTime12(slot.time)} to ${until(slot.time, durationMinutes)}`}
                          onClick={() => {
                            setSelectedStart(slot.time);
                            setWaitlistTime("");
                            setWaitlistStatus("");
                            setTimeHint("");
                          }}
                          className={cn(
                            "flex h-14 flex-col items-center justify-center rounded-2xl border leading-tight tnum transition-[background-color,border-color,color,box-shadow] duration-300 outline-none focus-visible:ring-2 focus-visible:ring-focus",
                            selected
                              ? "border-transparent bg-fg text-canvas shadow-[0_10px_30px_-12px_rgb(var(--screen-rgb)/0.8)]"
                              : "border-hairline-strong text-fg hover:border-fg/45 hover:bg-fg/[0.05]",
                          )}
                        >
                          <span className="text-[0.9375rem]">{formatTime12(slot.time)}</span>
                          <span className={cn("text-[0.6875rem]", selected ? "text-canvas/70" : "text-fg-subtle")}>
                            to {until(slot.time, durationMinutes)}
                          </span>
                        </button>
                      );
                    }
                    return (
                      <button
                        key={slot.time}
                        type="button"
                        disabled={waitlistBusy}
                        aria-label={`${formatTime12(slot.time)} is taken. Join the waitlist for this time.`}
                        title="Taken. Tap to join the waitlist."
                        onClick={() => {
                          setWaitlistTime(slot.time);
                          void handleJoinWaitlist(slot.time);
                        }}
                        className="group/taken flex h-14 flex-col items-center justify-center rounded-2xl border border-dashed border-hairline leading-tight text-fg-subtle/70 tnum transition-colors outline-none hover:border-white/20 hover:text-fg-muted focus-visible:ring-2 focus-visible:ring-focus"
                      >
                        <span className="text-[0.9375rem] line-through group-hover/taken:no-underline">{formatTime12(slot.time)}</span>
                        <span className="text-[0.6875rem]">Taken</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {(allClosed || waitlistStatus) && (
                <div
                  aria-live="polite"
                  className="mt-5 flex flex-wrap items-center justify-between gap-3 border-l-2 border-screen/60 py-1 pl-4 text-sm"
                >
                  <p className="text-fg-muted">
                    {waitlistStatus ||
                      "This day is fully booked. Join the waitlist and we'll message you if it frees up."}
                  </p>
                  {allClosed && !waitlistStatus && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={waitlistBusy}
                      onClick={() => void handleJoinWaitlist()}
                    >
                      {waitlistBusy ? <Loader2 className="animate-spin" /> : <Bell />}
                      Join waitlist
                    </Button>
                  )}
                </div>
              )}
            </Question>

            {!rescheduleTarget && (
              <Question
                labelId={ids.vr}
                label="VR"
                aside="Optional"
                note={`One headset, played in turns in the VR corner during your session. ${inr(VR_PRICE_PER_TURN)} for each ${VR_TURN_MINUTES}-minute turn, up to ${VR_MAX_TURNS}.`}
              >
                <Track
                  name="booking-vr"
                  labelledBy={ids.vr}
                  value={vrTurns}
                  onChange={selectVrTurns}
                  options={VR_CHOICES.map((turns) => ({
                    value: turns,
                    label: <span className="text-[0.9375rem] tnum">{turns === 0 ? "None" : turns}</span>,
                    sr: turns === 0 ? "" : turns === 1 ? " turn" : " turns",
                  }))}
                />
              </Question>
            )}
          </div>
        </div>

        <aside data-summary aria-label="Your evening" className="lg:col-span-4 lg:col-start-9">
          <div className="lg:sticky lg:top-[calc(var(--header-h)+2.5rem)]">{summary}</div>
        </aside>
      </div>

      {/* Small screens: the running total and the one button, always in reach. */}
      <div className="sticky bottom-0 z-10 border-t border-hairline bg-canvas/90 backdrop-blur-xl lg:hidden">
        {submitError && (
          <p role="alert" className="shell flex items-start gap-2.5 pt-3 text-sm text-danger">
            <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            {submitError}
          </p>
        )}
        <div className="shell flex min-h-20 items-center gap-4 py-3">
          <p className="flex flex-col" aria-live="polite">
            <span className="text-xs text-fg-subtle">{rescheduleTarget ? "Price" : "Total"}</span>
            <span className="text-figure text-[1.375rem] leading-tight text-fg">{inr(total)}</span>
          </p>
          <button
            type="submit"
            disabled={submitting}
            className="btn-lamp ml-auto inline-flex h-12 min-w-[10.5rem] items-center justify-center rounded-full px-6 text-[0.9375rem] outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-canvas disabled:opacity-60"
          >
            {submitting ? <Loader2 aria-label="Booking" className="size-5 animate-spin" /> : confirmLabel}
          </button>
        </div>
      </div>
    </form>
  );
}
