import type { Metadata } from "next";
import { StaffGate } from "@/components/staff/staff-gate";
import NotFound, { metadata as notFound } from "../not-found";

// Everything a browser can read before a staff account is confirmed (title,
// description, robots) is what the "page not found" page has.
export const metadata: Metadata = { ...notFound, robots: { index: false } };

export default function StaffPage() {
  return <StaffGate notFound={<NotFound />} />;
}
