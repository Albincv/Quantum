"use client";

import { LogOut, PlayCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/auth-provider";
import { PasswordForm } from "@/components/account/password-form";
import { ProfileForm } from "@/components/account/profile-form";
import { LOUNGE } from "@/lib/data";
import { formatStampLabel12 } from "@/lib/format";
import { Panel } from "./player-shell";

export function SettingsClient() {
  const { user, logout, openTour } = useAuth();

  if (!user) return null;

  const details = [
    { label: "Name", value: user.name },
    { label: "Email", value: user.email },
    { label: "Phone", value: user.phone },
    { label: "Member ID", value: user.member_id },
    { label: "Member since", value: formatStampLabel12(user.created_at) },
  ];

  return (
    <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
      <div className="flex flex-col gap-4">
        <Panel title="Profile">
          <ProfileForm />
        </Panel>
        <Panel title="Password">
          <PasswordForm />
        </Panel>
      </div>

      <div className="flex flex-col gap-4">
        <Panel title="Account">
          <dl className="flex flex-col">
            {details.map((row) => (
              <div
                key={row.label}
                className="flex items-baseline justify-between gap-6 border-b border-hairline py-3 text-sm first:pt-0 last:border-b-0 last:pb-0"
              >
                <dt className="shrink-0 text-fg-muted">{row.label}</dt>
                <dd className="truncate text-right text-fg tnum">{row.value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-5 text-xs leading-relaxed text-fg-subtle">
            To change your name, email or phone, message the desk on{" "}
            <a href={LOUNGE.whatsapp} target="_blank" rel="noreferrer" className="text-fg-muted underline-offset-4 hover:text-fg hover:underline">
              WhatsApp
            </a>
            .
          </p>
        </Panel>

        <Panel title="More">
          <div className="flex flex-col gap-2">
            <Button variant="secondary" className="justify-start" onClick={openTour}>
              <PlayCircle />
              Replay the intro
            </Button>
            <Button variant="danger" className="justify-start" onClick={() => void logout()}>
              <LogOut />
              Sign out
            </Button>
          </div>
        </Panel>
      </div>
    </div>
  );
}
