import type { Metadata } from "next";
import { BookingsClient } from "@/components/player/bookings-client";

export const metadata: Metadata = {
  title: "Bookings",
  description: "Your upcoming sessions, waitlist and booking history.",
};

export default function PlayerBookingsPage() {
  return <BookingsClient />;
}
