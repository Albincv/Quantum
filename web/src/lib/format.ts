import { SITE_URL } from "@/lib/data";

const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

export function inr(value: number): string {
  return inrFormatter.format(Math.round(value || 0));
}

export function minutesToClock(totalMinutes: number): string {
  const wrapped = ((totalMinutes % 1440) + 1440) % 1440;
  const hours = Math.floor(wrapped / 60);
  const minutes = wrapped % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

export function formatDurationLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hrs = Math.floor(minutes / 60);
  const rem = minutes % 60;
  if (rem === 0) return `${hrs} hour${hrs === 1 ? "" : "s"}`;
  return `${hrs}h ${rem}m`;
}

export function endTimeFromStart(startTime: string, durationHours: number): string {
  const [h, m] = startTime.split(":").map(Number);
  return minutesToClock((h || 0) * 60 + (m || 0) + Math.round((durationHours || 1) * 60));
}

export function formatDateLabel(iso: string): string {
  if (!iso) return "";
  const date = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(date);
}

/*
 * The site and the staff desk show times on the 12-hour clock. These only
 * change what is shown: times sent to the API and compared in code stay
 * "HH:MM" (24-hour), as the helpers above return them.
 */

/** "16:00" → "4 pm", "15:30" → "3:30 pm", "00:00" → "12 am". With `always`, "4:00 pm" (for a running clock). */
export function formatTime12(time: string | null | undefined, minutes: "auto" | "always" = "auto"): string {
  const match = /^(\d{1,2}):(\d{2})/.exec(time ?? "");
  if (!match) return time ?? "";
  const hour = Number(match[1]) % 24;
  const suffix = hour < 12 ? "am" : "pm";
  const h12 = hour % 12 || 12;
  // A no-break space keeps the hour and its am/pm on one line.
  return Number(match[2]) || minutes === "always" ? `${h12}:${match[2]}\u00a0${suffix}` : `${h12}\u00a0${suffix}`;
}

/** The end of a stretch of time: one that runs to 00:00 ends at midnight. */
export function formatEnd12(time: string | null | undefined): string {
  return /^(00|24):00/.test(time ?? "") ? "midnight" : formatTime12(time);
}

/** "16:00"–"18:00" → "4–6 pm"; "22:00"–"00:00" → "10 pm – midnight"; "11:30"–"13:00" → "11:30 am – 1 pm". */
export function formatTimeRange12(start: string, end: string): string {
  const from = formatTime12(start);
  const to = formatEnd12(end);
  if (to !== "midnight" && from.slice(-2) === to.slice(-2)) return `${from.slice(0, -3)}–${to}`;
  return `${from} – ${to}`;
}

/** "2027-02-13 19:00" → "Sat, 13 Feb at 7 pm". */
export function formatStampLabel12(stamp: string): string {
  if (!stamp) return "";
  const [date, time] = stamp.split(" ");
  return time ? `${formatDateLabel(date)} at ${formatTime12(time)}` : formatDateLabel(date);
}

/** When a cup is, as a label and a value: its start, that it is being played,
 *  or the day it was. A cup can be on without a date. */
export function cupWhen(cup: { status: string; starts_at: string | null; completed_at: string | null }): { label: string; value: string } {
  if (cup.status === "Completed") {
    return { label: "Played", value: formatDateLabel((cup.completed_at ?? cup.starts_at ?? "").split(" ")[0]) || "Finished" };
  }
  if (cup.status === "Live") return { label: "Started", value: "On now" };
  return { label: "Starts", value: cup.starts_at ? formatStampLabel12(cup.starts_at) : "Date to follow" };
}

export function isoDateOffset(days: number): string {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + days);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;
}

export function buildBookingIcs(booking: {
  booking_reference: string;
  hardware_name: string;
  booking_date: string;
  start_time: string;
  duration_hours: number;
  final_amount: number;
}): string {
  const [y, mo, d] = booking.booking_date.split("-").map(Number);
  const [hh, mm] = booking.start_time.split(":").map(Number);
  const start = new Date(Date.UTC(y, mo - 1, d, hh, mm) - 330 * 60000);
  const end = new Date(start.getTime() + Math.round(booking.duration_hours * 60) * 60000);
  const fmt = (dt: Date) =>
    dt
      .toISOString()
      .replace(/[-:]/g, "")
      .replace(/\.\d{3}Z$/, "Z");

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Quantum Galaxy//Booking Pass//EN",
    "BEGIN:VEVENT",
    `UID:${booking.booking_reference}@${new URL(SITE_URL).host}`,
    `DTSTAMP:${fmt(new Date())}`,
    `DTSTART:${fmt(start)}`,
    `DTEND:${fmt(end)}`,
    `SUMMARY:Quantum Galaxy · ${booking.hardware_name} (${booking.booking_reference})`,
    `DESCRIPTION:Private room session. Reference ${booking.booking_reference}. Due at desk: ${inr(booking.final_amount)}.`,
    "LOCATION:Quantum Galaxy, Nadakkapadam, Changanassery, Kerala 686536",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}
