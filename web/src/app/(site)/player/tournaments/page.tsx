import type { Metadata } from "next";
import { TournamentsClient } from "@/components/player/tournaments-client";

export const metadata: Metadata = {
  title: "Tournaments",
  description: "Cups you've entered, your results and achievements.",
};

export default function PlayerTournamentsPage() {
  return <TournamentsClient />;
}
