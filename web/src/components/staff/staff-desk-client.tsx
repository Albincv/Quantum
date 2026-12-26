"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  Coffee,
  Download,
  KeyRound,
  Loader2,
  LogOut,
  MessageCircle,
  QrCode,
  RefreshCw,
  Search,
  Sparkles,
  Trophy,
} from "lucide-react";
import { cn } from "cn";
import { Badge, statusVariant } from "@/components/ui/badge";
import { bookingSavings } from "@/components/booking/savings";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/components/auth-provider";
import { CupsPanel, type AdminTournamentsSnapshot } from "@/components/staff/cups-panel";
import { BrandMark } from "@/components/wordmark";
import {
  apiFetch,
  ApiError,
  getToken,
  type ApiBooking,
  type ApiPromotion,
  type ApiReward,
  type ApiUser,
  type ApiVoucher,
} from "@/lib/api";
import { CLOSE_HOUR, OPEN_HOUR, PS5_DURATIONS, VR_PRICE_PER_TURN, VR_TURN_OPTIONS } from "@/lib/data";
import {
  endTimeFromStart,
  formatDateLabel,
  formatDurationLabel,
  formatTime12,
  formatTimeRange12,
  inr,
  isoDateOffset,
} from "@/lib/format";
import { messageCustomer } from "@/lib/whatsapp";

// The room takes walk-ins on the hour, from opening to the last start. The value sent stays "HH:MM".
const WALK_IN_STARTS = Array.from(
  { length: CLOSE_HOUR - OPEN_HOUR },
  (_, i) => `${String(OPEN_HOUR + i).padStart(2, "0")}:00`,
);

/* ------------------------------------------------------------------ types */

type AdminOverview = {
  date: string;
  today: string;
  stats: {
    active: number;
    checked_in: number;
    /** Payments the desk has confirmed. */
    revenue: number;
    /** Booked for the day but not paid yet. */
    due: number;
    members: number;
  };
  bookings: ApiBooking[];
  stations: Array<{
    id: string;
    station_code: string;
    station_name: string;
    hardware_type: string;
    status: string;
  }>;
  rewards: ApiReward[];
  vouchers: ApiVoucher[];
  promo_codes: Array<{
    id: string;
    code: string;
    discount_type: string;
    discount_value: number;
    uses_count: number;
    max_uses: number;
    active: number;
  }>;
  promotions: ApiPromotion[];
  cafe: Array<{
    id: string;
    name: string;
    category: string;
    selling_price: number;
    stock_quantity: number;
    low: boolean;
  }>;
  /** listNotifications(): queued WhatsApp messages. */
  notifications: Array<{
    id: string;
    template: string;
    phone: string | null;
    message: string;
    status: string;
    created_at: string;
    member_name: string | null;
    username: string | null;
    booking_reference: string | null;
  }>;
};

type ScanResult = {
  member: ApiUser;
  reservation: ApiBooking | null;
  vouchers: ApiVoucher[];
};

/** A member's link to choose a new password. It is shown once: only a hash of it is kept. */
type PasswordLink = { memberId: string; name: string; phone: string; url: string; until: string };

type Confirmation = {
  title: string;
  body: string;
  action: string;
  /** Good news (a payment), not something being taken away. */
  good?: boolean;
  run: () => Promise<void>;
};

/** A voucher worth money or time belongs on a booking, so the price and the takings agree. */
const comesOffBooking = (v: ApiVoucher) => v.kind === "credit" || v.kind === "hour";

const canTakeVoucher = (b: ApiBooking | null) =>
  Boolean(b) && ["Confirmed", "Checked-in"].includes(b!.status) && !b!.promo_code && !b!.referral_coupon_id && !b!.voucher_id;

/* ------------------------------------------------------------------ small pieces */

/** Why a booking costs what it does, under its price. */
function SavingsNote({ booking }: { booking: ApiBooking }) {
  const parts = bookingSavings(booking);
  if (parts.length === 0) return null;
  return (
    <p className="mt-0.5 text-xs text-fg-subtle tnum">
      {parts.map((part) => `${part.label} ${part.value}`).join(" · ")}
    </p>
  );
}

function Card({
  title,
  icon: Icon,
  action,
  className,
  children,
}: {
  title: string;
  icon?: React.ComponentType<{ className?: string }>;
  action?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn("surface rounded-2xl p-5 sm:p-6", className)}>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h2 className="inline-flex items-center gap-2 text-heading text-base">
          {Icon ? <Icon className="size-4 text-violet-soft" /> : null}
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-xl border border-dashed border-hairline-strong px-4 py-6 text-center text-sm text-fg-muted">
      {children}
    </p>
  );
}

/* ------------------------------------------------------------------ desk */

export function StaffDeskClient({ onPractice, onCup }: { onPractice: () => void; onCup: (id: string, share: boolean) => void }) {
  const { user, logout, notify, refreshMe } = useAuth();
  const [date, setDate] = useState(() => isoDateOffset(0));
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [trnData, setTrnData] = useState<AdminTournamentsSnapshot | null>(null);
  const [version, setVersion] = useState(0);
  const [loadedKey, setLoadedKey] = useState("");
  const [busyKey, setBusyKey] = useState("");
  const [confirming, setConfirming] = useState<Confirmation | null>(null);

  // Scan lookup
  const [scanQuery, setScanQuery] = useState("");
  const [lastScan, setLastScan] = useState("");
  const [scanResult, setScanResult] = useState<ScanResult | null>(null);

  // Bonus XP
  const [bonusPoints, setBonusPoints] = useState("25");
  const [bonusReason, setBonusReason] = useState("");

  // Walk-in booking
  const [walkName, setWalkName] = useState("");
  const [walkPhone, setWalkPhone] = useState("");
  const [walkVr, setWalkVr] = useState(0);
  const [walkPlayers, setWalkPlayers] = useState(2);
  const [walkMins, setWalkMins] = useState(60);
  const [walkStart, setWalkStart] = useState("19:00");
  const [passwordLink, setPasswordLink] = useState<PasswordLink | null>(null);
  const [walkResult, setWalkResult] = useState<{ name: string; password: string } | null>(null);

  // Promo code create
  const [promoCode, setPromoCode] = useState("");
  const [promoType, setPromoType] = useState<"percentage" | "fixed">("percentage");
  const [promoValue, setPromoValue] = useState("10");
  const [promoMax, setPromoMax] = useState("25");

  // Announcement create
  const [newsTitle, setNewsTitle] = useState("");
  const [newsMessage, setNewsMessage] = useState("");

  const isStaff = user?.role === "staff";
  const requestKey = `${date}|${version}`;
  const loading = isStaff && loadedKey !== requestKey;

  useEffect(() => {
    if (!isStaff) return;
    const key = `${date}|${version}`;
    let active = true;
    Promise.all([
      apiFetch<AdminOverview>(`/api/admin/overview?date=${encodeURIComponent(date)}`),
      apiFetch<AdminTournamentsSnapshot>("/api/admin/tournaments"),
    ])
      .then(([ov, trn]) => {
        if (!active) return;
        setOverview(ov);
        setTrnData(trn);
      })
      .catch((err) => {
        if (!active) return;
        notify(err instanceof ApiError ? err.message : "Could not load the desk.", "error");
        // The session ran out: StaffGate takes the desk away once the account is gone.
        if (err instanceof ApiError && err.status === 401) void refreshMe();
      })
      .finally(() => {
        if (active) setLoadedKey(key);
      });
    return () => {
      active = false;
    };
  }, [isStaff, date, version, notify, refreshMe]);

  const load = useCallback(() => setVersion((v) => v + 1), []);

  const runScan = useCallback(
    async (query: string, quiet = false) => {
      try {
        const res = await apiFetch<ScanResult>("/api/admin/scan", {
          method: "POST",
          body: JSON.stringify({ query }),
        });
        setScanResult(res);
        setLastScan(query);
      } catch (err) {
        setScanResult(null);
        if (!quiet) notify(err instanceof ApiError ? err.message : "Member not found.", "error");
      }
    },
    [notify],
  );

  /**
   * Every desk action goes through here: errors become toasts, the desk
   * reloads, and an open scan result is refreshed so it never goes stale.
   */
  const runAction = useCallback(
    async (key: string, fn: () => Promise<unknown>, success?: string, fallback = "That didn't work.") => {
      setBusyKey(key);
      try {
        await fn();
        if (success) notify(success);
        load();
        if (lastScan) await runScan(lastScan, true);
        return true;
      } catch (err) {
        notify(err instanceof ApiError ? err.message : fallback, "error");
        return false;
      } finally {
        setBusyKey("");
      }
    },
    [load, lastScan, runScan, notify],
  );

  const post = (path: string, body?: unknown) =>
    apiFetch(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });

  async function handleExportXlsx() {
    setBusyKey("export");
    try {
      const res = await fetch("/api/admin/export.xlsx", {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `quantum-galaxy-${date}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      notify("Could not export the workbook.", "error");
    } finally {
      setBusyKey("");
    }
  }

  async function handleScan(e: React.FormEvent) {
    e.preventDefault();
    setBusyKey("scan");
    await runScan(scanQuery.trim());
    setBusyKey("");
  }

  function handlePasswordLink(member: ApiUser) {
    return runAction(
      "password-link",
      async () => {
        const res = await apiFetch<{ token: string; name: string; phone: string; expires_at: string }>(
          `/api/admin/members/${member.id}/password-reset`,
          { method: "POST" },
        );
        setPasswordLink({
          memberId: member.id,
          name: res.name,
          phone: res.phone,
          url: `${window.location.origin}/reset#${res.token}`,
          until: formatTime12(res.expires_at.slice(11)),
        });
      },
      undefined,
      "Could not make the link.",
    );
  }

  async function handleAwardBonus(e: React.FormEvent) {
    e.preventDefault();
    if (!scanResult) return;
    const ok = await runAction(
      "bonus",
      () =>
        post(`/api/admin/members/${scanResult.member.id}/bonus`, {
          points: Number(bonusPoints),
          reason: bonusReason,
        }),
      "Bonus points and XP added.",
      "Could not add the bonus.",
    );
    if (ok) setBonusReason("");
  }

  async function handleWalkin(e: React.FormEvent) {
    e.preventDefault();
    const name = walkName;
    let password = "";
    const ok = await runAction(
      "walkin",
      async () => {
        const res = await apiFetch<{ temporary_password: string | null }>("/api/admin/walkin", {
          method: "POST",
          body: JSON.stringify({
            name: walkName,
            phone: walkPhone,
            hardware_id: "ps5",
            player_count: walkPlayers,
            vr_turns: walkVr,
            booking_date: date,
            duration_minutes: walkMins,
            start_time: walkStart,
            check_in: true,
          }),
        });
        password = res.temporary_password || "";
      },
      "Walk-in booked and checked in.",
      "Walk-in booking failed.",
    );
    if (ok) {
      setWalkName("");
      setWalkPhone("");
      setWalkResult(password ? { name, password } : null);
    }
  }

  function handleBookingStatus(id: string, status: string) {
    return runAction(
      `booking-${id}`,
      () => post(`/api/admin/bookings/${id}/status`, { status }),
      status === "Completed" ? "Payment confirmed and added to revenue." : `Booking marked ${status}.`,
      "Could not update the booking.",
    );
  }

  /** Taking the payment closes the booking for good, so the amount is read back first. */
  function askPayment(b: ApiBooking) {
    setConfirming({
      title: `${inr(b.final_amount)} received?`,
      body: `${b.customer_name} · ${b.booking_reference}. This adds the payment to revenue, ends the session and gives the member their points. It can't be undone.`,
      action: "Confirm payment",
      good: true,
      run: async () => {
        await handleBookingStatus(b.id, "Completed");
      },
    });
  }

  async function handleCreatePromo(e: React.FormEvent) {
    e.preventDefault();
    const ok = await runAction(
      "promo",
      () =>
        post("/api/admin/promo-codes", {
          code: promoCode,
          discount_type: promoType,
          discount_value: Number(promoValue),
          max_uses: Number(promoMax),
          active: true,
        }),
      "Promo code created.",
      "Could not create the promo code.",
    );
    if (ok) setPromoCode("");
  }

  async function handleCreateNews(e: React.FormEvent) {
    e.preventDefault();
    const ok = await runAction(
      "news",
      () => post("/api/admin/promotions", { title: newsTitle, message: newsMessage, active: true }),
      "Announcement published.",
      "Could not publish the announcement.",
    );
    if (ok) {
      setNewsTitle("");
      setNewsMessage("");
    }
  }

  /* ---------------------------------------------------------------- gates */

  // StaffGate only opens the desk for staff; this is for the moment after signing out.
  if (!user || !isStaff) return null;

  const stats: Array<{ k: string; v: string | number; note?: string }> = overview
    ? [
        { k: "Active bookings", v: overview.stats.active },
        { k: "Checked in", v: overview.stats.checked_in },
        {
          k: "Revenue",
          v: inr(overview.stats.revenue),
          note: overview.stats.due > 0 ? `${inr(overview.stats.due)} not paid yet` : undefined,
        },
        { k: "Members", v: overview.stats.members.toLocaleString("en-IN") },
      ]
    : [];

  /* ---------------------------------------------------------------- page */

  return (
    <div className="pb-16">
      <header className="no-print sticky top-0 z-40 border-b border-hairline bg-void/90 backdrop-blur-md">
        <div className="shell flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 py-2">
          <div className="flex items-center gap-2">
            <BrandMark className="size-6" />
            <h1 className="text-sm font-semibold tracking-[-0.01em]">Staff desk</h1>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              aria-label="Desk date"
              className="h-9 w-40 font-mono text-[0.8125rem]"
            />
            <Button variant="secondary" size="sm" onClick={load} disabled={loading}>
              <RefreshCw className={loading ? "animate-spin" : undefined} />
              Refresh
            </Button>
            <Button variant="secondary" size="sm" onClick={() => void handleExportXlsx()} disabled={busyKey === "export"}>
              {busyKey === "export" ? <Loader2 className="animate-spin" /> : <Download />}
              Export
            </Button>
            <span className="hidden h-5 w-px bg-hairline sm:block" aria-hidden="true" />
            <span className="hidden max-w-40 truncate text-sm text-fg-muted sm:block">{user.name}</span>
            <Button variant="ghost" size="sm" onClick={() => void logout()}>
              <LogOut />
              Sign out
            </Button>
          </div>
        </div>
      </header>

      <div className="shell flex flex-col gap-6 pt-6">
        <p className="text-sm text-fg-muted">
          {formatDateLabel(date)}
          {overview && date === overview.today ? " · today" : ""}
        </p>

        {overview && (
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-hairline bg-hairline sm:grid-cols-4">
            {stats.map((s) => (
              <div key={s.k} className="flex flex-col gap-1 bg-surface p-4 sm:p-5">
                <dt className="text-xs text-fg-subtle">{s.k}</dt>
                <dd className="text-2xl font-medium tracking-tight text-fg tnum">{s.v}</dd>
                {s.note ? <dd className="text-xs text-fg-muted tnum">{s.note}</dd> : null}
              </div>
            ))}
          </dl>
        )}

        <Tabs defaultValue="desk">
          <TabsList>
            <TabsTrigger value="desk">
              <QrCode />
              Bookings
            </TabsTrigger>
            <TabsTrigger value="loyalty">
              <Sparkles />
              Loyalty
            </TabsTrigger>
            <TabsTrigger value="tournaments">
              <Trophy />
              Tournaments
            </TabsTrigger>
            <TabsTrigger value="cafe">
              <Coffee />
              Café & messages
            </TabsTrigger>
          </TabsList>

          {/* ------------------------------------------------ bookings */}
          <TabsContent value="desk" className="flex flex-col gap-4">
            <div className="grid gap-4 lg:grid-cols-2">
              <Card title="Look up a pass" icon={Search}>
                <form onSubmit={handleScan} className="flex gap-2">
                  <Input
                    value={scanQuery}
                    onChange={(e) => setScanQuery(e.target.value)}
                    placeholder="Phone, email, member ID or booking"
                    aria-label="Phone, email, handle, member ID or booking reference"
                    required
                  />
                  <Button type="submit" className="h-11 rounded-xl" disabled={busyKey === "scan"}>
                    {busyKey === "scan" ? <Loader2 className="animate-spin" /> : <Search />}
                    <span className="sr-only sm:not-sr-only">Find</span>
                  </Button>
                </form>

                {scanResult && (
                  <div className="mt-5 flex flex-col gap-4 rounded-xl border border-hairline bg-white/[0.02] p-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-[0.9375rem] font-medium text-fg">{scanResult.member.name}</p>
                        <Badge variant="accent">{scanResult.member.membership_tier}</Badge>
                      </div>
                      <p className="mt-1 font-mono text-xs text-fg-muted">
                        @{scanResult.member.username} · {scanResult.member.member_id} ·{" "}
                        {scanResult.member.loyalty_points} pts
                      </p>
                    </div>

                    {scanResult.reservation ? (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-hairline p-3">
                        <div>
                          <p className="font-mono text-xs text-violet-soft">
                            {scanResult.reservation.booking_reference}
                          </p>
                          <p className="mt-0.5 text-sm text-fg tnum">
                            {formatTimeRange12(
                              scanResult.reservation.start_time,
                              endTimeFromStart(scanResult.reservation.start_time, scanResult.reservation.duration_hours),
                            )}{" "}
                            ·{" "}
                            {inr(scanResult.reservation.final_amount)}
                          </p>
                          <SavingsNote booking={scanResult.reservation} />
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant={statusVariant(scanResult.reservation.status)}>
                            {scanResult.reservation.status}
                          </Badge>
                          {scanResult.reservation.status === "Confirmed" && (
                            <Button
                              size="sm"
                              disabled={busyKey === `booking-${scanResult.reservation.id}`}
                              onClick={() => void handleBookingStatus(scanResult.reservation!.id, "Checked-in")}
                            >
                              Check in
                            </Button>
                          )}
                          {scanResult.reservation.status === "Checked-in" && (
                            <Button
                              size="sm"
                              disabled={busyKey === `booking-${scanResult.reservation.id}`}
                              onClick={() => askPayment(scanResult.reservation!)}
                            >
                              Confirm payment
                            </Button>
                          )}
                        </div>
                      </div>
                    ) : (
                      <p className="text-sm text-fg-muted">No booking today.</p>
                    )}

                    {scanResult.vouchers.length > 0 && (
                      <ul className="flex flex-col gap-1.5">
                        {scanResult.vouchers.map((v) => (
                          <li key={v.id} className="flex items-center justify-between gap-3 text-sm">
                            <span className="min-w-0 truncate text-fg-muted">
                              <span className="font-mono text-violet-soft">{v.code}</span> · {v.label}
                            </span>
                            {comesOffBooking(v) ? (
                              canTakeVoucher(scanResult.reservation) ? (
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  disabled={busyKey === `voucher-${v.id}`}
                                  onClick={() =>
                                    void runAction(
                                      `voucher-${v.id}`,
                                      () => post(`/api/admin/vouchers/${v.id}/apply`, { booking_id: scanResult.reservation!.id }),
                                      "Taken off today's booking.",
                                      "Could not use the voucher on this booking.",
                                    )
                                  }
                                >
                                  Use on this booking
                                </Button>
                              ) : (
                                <span className="shrink-0 text-xs text-fg-subtle">
                                  {scanResult.reservation ? "One coupon a booking" : "Used when booking"}
                                </span>
                              )
                            ) : (
                              <Button
                                variant="secondary"
                                size="sm"
                                disabled={busyKey === `voucher-${v.id}`}
                                onClick={() =>
                                  void runAction(
                                    `voucher-${v.id}`,
                                    () => post(`/api/admin/vouchers/${v.id}/use`),
                                    "Voucher marked used.",
                                    "Could not mark the voucher used.",
                                  )
                                }
                              >
                                Use
                              </Button>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}

                    {passwordLink?.memberId === scanResult.member.id ? (
                      <div className="flex items-start gap-3 rounded-xl border border-violet/30 bg-violet/[0.06] p-4 text-sm">
                        <KeyRound className="mt-0.5 size-4 shrink-0 text-violet-soft" />
                        <div className="min-w-0 flex-1">
                          <p className="text-fg">Password link for {passwordLink.name}</p>
                          <p className="mt-1 text-fg-muted">
                            Send it to {passwordLink.phone}, the number on the account, and to nobody else. It works once, until{" "}
                            {passwordLink.until}.
                          </p>
                          <div className="mt-3 flex flex-wrap gap-1.5">
                            <Button
                              nativeButton={false}
                              size="sm"
                              render={
                                <a
                                  href={messageCustomer(
                                    passwordLink.phone,
                                    `Quantum Galaxy: ${passwordLink.name.split(" ")[0]}, here is your private link to choose a new password. It works once, until ${passwordLink.until}.\n${passwordLink.url}\nDidn't ask for it? Ignore this message.`,
                                  )}
                                  target="_blank"
                                  rel="noreferrer"
                                />
                              }
                            >
                              <MessageCircle />
                              Send on WhatsApp
                            </Button>
                            <Button variant="ghost" size="sm" onClick={() => setPasswordLink(null)}>
                              Done
                            </Button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      scanResult.member.role === "member" && (
                        <Button
                          variant="secondary"
                          size="sm"
                          className="self-start"
                          disabled={busyKey === "password-link"}
                          onClick={() => void handlePasswordLink(scanResult.member)}
                        >
                          {busyKey === "password-link" ? <Loader2 className="animate-spin" /> : <KeyRound />}
                          Reset password
                        </Button>
                      )
                    )}

                    <form onSubmit={handleAwardBonus} className="flex flex-wrap gap-2 border-t border-hairline pt-4">
                      <Input
                        type="number"
                        min={1}
                        max={200}
                        value={bonusPoints}
                        onChange={(e) => setBonusPoints(e.target.value)}
                        aria-label="Bonus points"
                        className="h-9 w-20 font-mono text-[0.8125rem]"
                      />
                      <Input
                        value={bonusReason}
                        onChange={(e) => setBonusReason(e.target.value)}
                        placeholder="Reason"
                        aria-label="Reason for the bonus"
                        className="h-9 min-w-40 flex-1 text-[0.8125rem]"
                        required
                      />
                      <Button type="submit" variant="secondary" size="sm" disabled={busyKey === "bonus"}>
                        Add bonus
                      </Button>
                    </form>
                  </div>
                )}
              </Card>

              <Card title="Walk-in">
                <form onSubmit={handleWalkin} className="grid gap-3 sm:grid-cols-2">
                  <Input
                    value={walkName}
                    onChange={(e) => setWalkName(e.target.value)}
                    placeholder="Guest name"
                    aria-label="Guest name"
                    required
                  />
                  <Input
                    value={walkPhone}
                    onChange={(e) => setWalkPhone(e.target.value)}
                    placeholder="Phone"
                    aria-label="Guest phone"
                    type="tel"
                    required
                  />
                  <NativeSelect
                    value={walkPlayers}
                    aria-label="Players"
                    onChange={(e) => setWalkPlayers(Number(e.target.value))}
                  >
                    {[1, 2, 3, 4].map((p) => (
                      <option key={p} value={p}>
                        PS5, {p} player{p > 1 ? "s" : ""}
                      </option>
                    ))}
                  </NativeSelect>
                  <NativeSelect
                    value={walkVr}
                    aria-label="VR turns"
                    onChange={(e) => setWalkVr(Number(e.target.value))}
                  >
                    <option value={0}>No VR</option>
                    {VR_TURN_OPTIONS.map((t) => (
                      <option key={t} value={t}>
                        + {t} VR turn{t > 1 ? "s" : ""} ({inr(t * VR_PRICE_PER_TURN)})
                      </option>
                    ))}
                  </NativeSelect>
                  <NativeSelect
                    value={walkMins}
                    aria-label="Length"
                    onChange={(e) => setWalkMins(Number(e.target.value))}
                  >
                    {PS5_DURATIONS.map((m) => (
                      <option key={m} value={m}>
                        {formatDurationLabel(m)}
                      </option>
                    ))}
                  </NativeSelect>
                  <NativeSelect
                    value={walkStart}
                    aria-label="Start time"
                    onChange={(e) => setWalkStart(e.target.value)}
                  >
                    {WALK_IN_STARTS.map((t) => (
                      <option key={t} value={t}>
                        From {formatTime12(t)}
                      </option>
                    ))}
                  </NativeSelect>
                  <Button type="submit" className="sm:col-span-2" disabled={busyKey === "walkin"}>
                    {busyKey === "walkin" ? <Loader2 className="animate-spin" /> : "Book and check in"}
                  </Button>
                </form>
                {walkResult && (
                  <div className="mt-4 flex items-start gap-3 rounded-xl border border-violet/30 bg-violet/[0.06] p-4 text-sm">
                    <KeyRound className="mt-0.5 size-4 shrink-0 text-violet-soft" />
                    <div className="min-w-0 flex-1">
                      <p className="text-fg">New account for {walkResult.name}</p>
                      <p className="mt-1 text-fg-muted">
                        Temporary password:{" "}
                        <span className="font-mono text-fg select-all">{walkResult.password}</span>
                      </p>
                    </div>
                    <Button variant="ghost" size="sm" onClick={() => setWalkResult(null)}>
                      Done
                    </Button>
                  </div>
                )}
              </Card>
            </div>

            {overview && overview.stations.length > 0 && (
              <div className="grid gap-4 sm:grid-cols-2">
                {overview.stations.map((st) => (
                  <section
                    key={st.id}
                    className="surface flex flex-wrap items-center justify-between gap-3 rounded-2xl p-5"
                  >
                    <div>
                      <p className="text-sm font-medium text-fg">{st.station_name}</p>
                      <p className="mt-1 flex items-center gap-2 text-xs text-fg-muted">
                        <span className="font-mono">{st.station_code}</span>
                        <Badge variant={statusVariant(st.status)}>{st.status}</Badge>
                      </p>
                    </div>
                    <div className="flex gap-1">
                      {["Available", "Cleaning", "Maintenance"].map((s) => (
                        <Button
                          key={s}
                          size="sm"
                          variant={st.status === s ? "secondary" : "ghost"}
                          disabled={st.status === s || busyKey === `station-${st.id}`}
                          onClick={() =>
                            void runAction(
                              `station-${st.id}`,
                              () => post(`/api/admin/stations/${st.id}/status`, { status: s }),
                              `${st.station_code} set to ${s}.`,
                              "Could not update the station.",
                            )
                          }
                        >
                          {s}
                        </Button>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            )}

            <Card title={`Bookings · ${formatDateLabel(date)}`}>
              {!overview ? (
                <Empty>{loading ? "Loading…" : "Could not load bookings."}</Empty>
              ) : overview.bookings.length === 0 ? (
                <Empty>No bookings on this day.</Empty>
              ) : (
                <ul className="flex flex-col gap-2">
                  {overview.bookings.map((b) => (
                    <li
                      key={b.id}
                      className="flex flex-col gap-3 rounded-xl border border-hairline bg-white/[0.02] p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex min-w-0 items-start gap-4">
                        <span className="w-[4.5rem] shrink-0 font-mono text-sm text-fg tnum">{formatTime12(b.start_time)}</span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate text-sm font-medium text-fg">{b.customer_name}</p>
                            <Badge variant={statusVariant(b.status)}>{b.status}</Badge>
                          </div>
                          <p className="mt-0.5 text-xs text-fg-muted tnum">
                            {b.hardware_name} · {b.session_type} · {formatDurationLabel(Math.round(b.duration_hours * 60))} ·{" "}
                            {inr(b.final_amount)} · <span className="font-mono">{b.booking_reference}</span>
                          </p>
                          <SavingsNote booking={b} />
                        </div>
                      </div>
                      <div className="flex shrink-0 gap-1.5">
                        {b.status === "Confirmed" && (
                          <>
                            <Button
                              size="sm"
                              disabled={busyKey === `booking-${b.id}`}
                              onClick={() => void handleBookingStatus(b.id, "Checked-in")}
                            >
                              Check in
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-danger hover:bg-danger/10 hover:text-danger"
                              disabled={busyKey === `booking-${b.id}`}
                              onClick={() =>
                                setConfirming({
                                  title: `Cancel ${b.booking_reference}?`,
                                  body: `${b.customer_name} · ${formatTime12(b.start_time)} · ${b.hardware_name}. The slot opens up straight away and the waitlist is notified.`,
                                  action: "Cancel booking",
                                  run: async () => {
                                    await handleBookingStatus(b.id, "Cancelled");
                                  },
                                })
                              }
                            >
                              Cancel
                            </Button>
                          </>
                        )}
                        {b.status === "Checked-in" && (
                          <Button
                            size="sm"
                            disabled={busyKey === `booking-${b.id}`}
                            onClick={() => askPayment(b)}
                          >
                            Confirm payment
                          </Button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </TabsContent>

          {/* ------------------------------------------------ loyalty */}
          <TabsContent value="loyalty" className="flex flex-col gap-4">
            <div className="grid gap-4 lg:grid-cols-2">
              <Card title="Promo codes">
                <form onSubmit={handleCreatePromo} className="grid gap-3 sm:grid-cols-2">
                  <Field label="Code" htmlFor="promo-code">
                    <Input
                      id="promo-code"
                      value={promoCode}
                      onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                      placeholder="NIGHT20"
                      className="font-mono uppercase"
                      required
                    />
                  </Field>
                  <Field label="Type" htmlFor="promo-type">
                    <NativeSelect
                      id="promo-type"
                      value={promoType}
                      onChange={(e) => setPromoType(e.target.value as "percentage" | "fixed")}
                    >
                      <option value="percentage">Percent off</option>
                      <option value="fixed">Rupees off</option>
                    </NativeSelect>
                  </Field>
                  <Field label={promoType === "percentage" ? "Percent" : "Amount (₹)"} htmlFor="promo-value">
                    <Input
                      id="promo-value"
                      type="number"
                      value={promoValue}
                      onChange={(e) => setPromoValue(e.target.value)}
                      required
                    />
                  </Field>
                  <Field label="Max uses" htmlFor="promo-max">
                    <Input
                      id="promo-max"
                      type="number"
                      value={promoMax}
                      onChange={(e) => setPromoMax(e.target.value)}
                      required
                    />
                  </Field>
                  <Button type="submit" className="sm:col-span-2" disabled={busyKey === "promo"}>
                    Create code
                  </Button>
                </form>
                {(overview?.promo_codes ?? []).length > 0 && (
                  <ul className="mt-5 divide-y divide-hairline border-t border-hairline">
                    {(overview?.promo_codes ?? []).map((p) => (
                      <li key={p.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                        <span className="font-mono text-fg">{p.code}</span>
                        <span className="text-fg-muted tnum">
                          {p.discount_type === "percentage" ? `${p.discount_value}%` : inr(p.discount_value)} ·{" "}
                          {p.uses_count}/{p.max_uses} used
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>

              <Card title="Announcements">
                <form onSubmit={handleCreateNews} className="flex flex-col gap-3">
                  <Field label="Headline" htmlFor="news-title">
                    <Input id="news-title" value={newsTitle} onChange={(e) => setNewsTitle(e.target.value)} required />
                  </Field>
                  <Field label="Message" htmlFor="news-message" hint="Shown on every member's overview page.">
                    <Textarea
                      id="news-message"
                      value={newsMessage}
                      onChange={(e) => setNewsMessage(e.target.value)}
                      rows={3}
                      required
                    />
                  </Field>
                  <Button type="submit" disabled={busyKey === "news"}>
                    Publish
                  </Button>
                </form>
                {(overview?.promotions ?? []).length > 0 && (
                  <ul className="mt-5 divide-y divide-hairline border-t border-hairline">
                    {(overview?.promotions ?? []).map((pr) => (
                      <li key={pr.id} className="flex items-center justify-between gap-3 py-3">
                        <span className="min-w-0 truncate text-sm text-fg">{pr.title}</span>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-danger hover:bg-danger/10 hover:text-danger"
                          disabled={busyKey === `promo-del-${pr.id}`}
                          onClick={() =>
                            setConfirming({
                              title: "Delete this announcement?",
                              body: `"${pr.title}" will disappear from members' pages.`,
                              action: "Delete",
                              run: async () => {
                                await runAction(
                                  `promo-del-${pr.id}`,
                                  () => apiFetch(`/api/admin/promotions/${pr.id}`, { method: "DELETE" }),
                                  "Announcement deleted.",
                                  "Could not delete the announcement.",
                                );
                              },
                            })
                          }
                        >
                          Delete
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>

            <Card title="Member vouchers">
              {(overview?.vouchers ?? []).length === 0 ? (
                <Empty>No vouchers yet.</Empty>
              ) : (
                <ul className="flex flex-col gap-2">
                  {(overview?.vouchers ?? []).map((v) => (
                    <li
                      key={v.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline bg-white/[0.02] p-3.5"
                    >
                      <div className="min-w-0 text-sm">
                        <p className="text-fg">
                          <span className="font-mono text-violet-soft">{v.code}</span> · {v.label}
                        </p>
                        <p className="mt-0.5 text-xs text-fg-muted">
                          {v.member_name} · {v.member_id}
                          {v.status === "Used" && v.used_by_name ? ` · used by ${v.used_by_name}` : ""}
                        </p>
                      </div>
                      {v.status === "Open" && !comesOffBooking(v) ? (
                        <Button
                          size="sm"
                          disabled={busyKey === `voucher-${v.id}`}
                          onClick={() =>
                            void runAction(
                              `voucher-${v.id}`,
                              () => post(`/api/admin/vouchers/${v.id}/use`),
                              "Voucher marked used.",
                              "Could not mark the voucher used.",
                            )
                          }
                        >
                          Mark used
                        </Button>
                      ) : (
                        <Badge variant={statusVariant(v.status)}>{v.status}</Badge>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </TabsContent>

          {/* ------------------------------------------------ tournaments */}
          <TabsContent value="tournaments" className="flex flex-col gap-4">
            <CupsPanel
              data={trnData}
              loading={loading}
              onPractice={onPractice}
              onCup={onCup}
              desk={{
                busyKey,
                confirm: setConfirming,
                run: (key, path, body, success, fallback) => runAction(key, () => post(path, body), success, fallback),
              }}
            />
          </TabsContent>

          {/* ------------------------------------------------ café & messages */}
          <TabsContent value="cafe" className="flex flex-col gap-4">
            <Card title="Café stock" icon={Coffee}>
              {(overview?.cafe ?? []).length === 0 ? (
                <Empty>No café items.</Empty>
              ) : (
                <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {(overview?.cafe ?? []).map((item) => (
                    <li
                      key={item.id}
                      className={cn(
                        "flex flex-col justify-between gap-4 rounded-xl border p-4",
                        item.low ? "border-danger/30 bg-danger/[0.04]" : "border-hairline bg-white/[0.02]",
                      )}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-medium text-fg">{item.name}</p>
                          {item.low && (
                            <span className="inline-flex items-center gap-1 text-xs text-danger">
                              <AlertTriangle className="size-3.5" /> Low
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-fg-muted tnum">
                          {inr(item.selling_price)} · {item.stock_quantity} in stock
                        </p>
                      </div>
                      <div className="flex gap-1.5">
                        <Button
                          size="sm"
                          className="flex-1"
                          disabled={item.stock_quantity < 1 || busyKey === `cafe-${item.id}`}
                          onClick={() =>
                            void runAction(
                              `cafe-${item.id}`,
                              () => post(`/api/admin/cafe/${item.id}/sell`, { quantity: 1 }),
                              `Sold 1 ${item.name}.`,
                              "Could not record the sale.",
                            )
                          }
                        >
                          Sell 1
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={busyKey === `cafe-${item.id}`}
                          onClick={() =>
                            void runAction(
                              `cafe-${item.id}`,
                              () => post(`/api/admin/cafe/${item.id}/restock`, { quantity: 10 }),
                              `Restocked ${item.name}.`,
                              "Could not restock.",
                            )
                          }
                        >
                          +10
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card title="WhatsApp queue" icon={MessageCircle}>
              {(overview?.notifications ?? []).length === 0 ? (
                <Empty>Nothing waiting to be sent.</Empty>
              ) : (
                <ul className="flex flex-col gap-2">
                  {(overview?.notifications ?? []).map((n) => (
                    <li
                      key={n.id}
                      className="flex flex-col gap-3 rounded-xl border border-hairline bg-white/[0.02] p-4 sm:flex-row sm:items-start sm:justify-between"
                    >
                      <div className="min-w-0 max-w-2xl">
                        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-muted">
                          <Badge>{n.template.replace(/_/g, " ")}</Badge>
                          <span className="text-fg">{n.member_name || "Guest"}</span>
                          {n.phone && <span className="font-mono tnum">{n.phone}</span>}
                          {n.booking_reference && <span className="font-mono">{n.booking_reference}</span>}
                        </p>
                        <p className="mt-2 text-sm leading-relaxed text-fg-muted">{n.message}</p>
                      </div>
                      <div className="flex shrink-0 gap-1.5">
                        {n.phone && (
                          <Button
                            nativeButton={false}
                            variant="secondary"
                            size="sm"
                            render={
                              <a
                                href={messageCustomer(n.phone, n.message)}
                                target="_blank"
                                rel="noreferrer"
                              />
                            }
                          >
                            <MessageCircle />
                            Open
                          </Button>
                        )}
                        <Button
                          size="sm"
                          disabled={busyKey === `note-${n.id}`}
                          onClick={() =>
                            void runAction(
                              `note-${n.id}`,
                              () => post(`/api/admin/notifications/${n.id}/sent`),
                              "Marked as sent.",
                              "Could not mark it sent.",
                            )
                          }
                        >
                          <Check />
                          Sent
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </TabsContent>
        </Tabs>
      </div>

      <Dialog open={Boolean(confirming)} onOpenChange={(open) => !open && setConfirming(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{confirming?.title}</DialogTitle>
            <DialogDescription>{confirming?.body}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirming(null)}>
              Back
            </Button>
            <Button
              variant={confirming?.good ? "primary" : "danger"}
              disabled={Boolean(busyKey)}
              onClick={async () => {
                const job = confirming;
                if (!job) return;
                await job.run();
                setConfirming(null);
              }}
            >
              {busyKey ? <Loader2 className="animate-spin" /> : confirming?.action}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
