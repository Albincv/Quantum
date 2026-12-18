import type { Metadata } from "next";
import { SettingsClient } from "@/components/player/settings-client";

export const metadata: Metadata = {
  title: "Settings",
  description: "Edit your tournament handle and avatar, and manage your account.",
};

export default function PlayerSettingsPage() {
  return <SettingsClient />;
}
