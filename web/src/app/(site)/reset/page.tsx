import type { Metadata } from "next";
import { ResetPassword } from "@/components/account/reset-password";

export const metadata: Metadata = {
  title: "Choose a new password",
  description: "Set a new password for your Quantum Galaxy account.",
  robots: { index: false, follow: false },
};

export default function ResetPage() {
  return <ResetPassword />;
}
