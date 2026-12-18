"use client";

import { useState } from "react";
import { AtSign, Loader2 } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { useAuth } from "@/components/auth-provider";
import { AvatarPicker } from "@/components/account/avatar-picker";
import { useUsernameCheck } from "@/components/account/use-username-check";
import { apiFetch, errorMessage } from "@/lib/api";

/** Edit handle + avatar. Used in the profile drawer and on the Settings page. */
export function ProfileForm({
  compact = false,
  onSaved,
  onCancel,
  className,
}: {
  compact?: boolean;
  onSaved?: () => void;
  onCancel?: () => void;
  className?: string;
}) {
  const { user, refreshMe, notify } = useAuth();
  const [username, setUsername] = useState(user?.username || "");
  const [avatar, setAvatar] = useState(user?.avatar || "knight");
  const [syncedId, setSyncedId] = useState(user?.id || "");
  const [busy, setBusy] = useState(false);

  // Re-seed the form when a different member signs in.
  if (user && user.id !== syncedId) {
    setSyncedId(user.id);
    setUsername(user.username);
    setAvatar(user.avatar || "knight");
  }

  const check = useUsernameCheck(username, user?.username);

  if (!user) return null;

  const unchanged =
    username.trim().toLowerCase() === user.username.toLowerCase() &&
    avatar === (user.avatar || "knight");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch("/api/me/profile", {
        method: "POST",
        body: JSON.stringify({
          username: username.trim().toLowerCase(),
          avatar,
        }),
      });
      await refreshMe();
      notify("Profile updated.");
      onSaved?.();
    } catch (err) {
      notify(errorMessage(err, "Could not update profile."), "error");
    } finally {
      setBusy(false);
    }
  }

  const inputId = compact ? "drawer-username" : "settings-username";

  return (
    <form onSubmit={handleSubmit} className={cn("flex flex-col gap-6", className)}>
      <Field
        label="Tournament handle"
        htmlFor={inputId}
        hint={check.message}
        tone={check.tone}
      >
        <div className="relative">
          <AtSign
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-fg-subtle"
          />
          <Input
            id={inputId}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            minLength={3}
            maxLength={18}
            pattern="[A-Za-z0-9_]{3,18}"
            autoComplete="username"
            aria-invalid={check.blocked || undefined}
            className="pl-10"
            required
          />
        </div>
      </Field>

      <Field label="Avatar">
        <AvatarPicker
          value={avatar}
          onChange={setAvatar}
          className={compact ? "gap-1.5" : "max-w-md"}
        />
      </Field>

      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          size={compact ? "sm" : "md"}
          disabled={busy || unchanged || check.blocked || check.status === "checking"}
        >
          {busy ? <Loader2 className="animate-spin" /> : "Save changes"}
        </Button>
        {onCancel && (
          <Button
            type="button"
            variant="ghost"
            size={compact ? "sm" : "md"}
            onClick={onCancel}
          >
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}
