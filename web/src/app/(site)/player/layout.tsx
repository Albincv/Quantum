import type { Metadata } from "next";
import { PlayerShell } from "@/components/player/player-shell";

export const metadata: Metadata = {
  title: {
    default: "Your account",
    template: "%s · Quantum Galaxy",
  },
  robots: { index: false, follow: false },
};

export default function PlayerLayout({ children }: { children: React.ReactNode }) {
  return <PlayerShell>{children}</PlayerShell>;
}
