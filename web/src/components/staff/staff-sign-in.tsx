"use client";

import { useState } from "react";
import Link from "next/link";
import { Loader2, LogOut, Shield } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { FormError, PasswordInput } from "@/components/ui/password-input";
import { BrandMark } from "@/components/wordmark";
import { useAuth } from "@/components/auth-provider";
import { apiFetch, ApiError, type ApiUser } from "@/lib/api";

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex items-center gap-2.5">
          <BrandMark className="size-8" />
          <span className="text-[0.9375rem] font-semibold tracking-[-0.02em]">Quantum Galaxy</span>
          <span className="ml-auto inline-flex items-center gap-1.5 text-xs text-fg-subtle">
            <Shield className="size-3.5" /> Staff desk
          </span>
        </div>
        <div className="rounded-2xl border border-hairline bg-surface p-6 sm:p-7">{children}</div>
      </div>
    </div>
  );
}

/** Staff-only sign-in. Member accounts are turned away without being signed in. */
export function StaffSignIn() {
  const { applyAuthSession } = useAuth();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res = await apiFetch<{ token: string; user: ApiUser }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ identifier, password }),
      });
      if (res.user.role !== "staff") {
        // End the session the server just opened; the member stays signed out here.
        await apiFetch("/api/auth/logout", { method: "POST", token: res.token }).catch(() => {});
        setError("This account doesn't have staff access.");
        return;
      }
      setPassword("");
      await applyAuthSession(res.token, res.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not sign in.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Frame>
      <h1 className="text-lg font-medium tracking-[-0.02em]">Staff sign in</h1>
      <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-5">
        <Field label="Email, phone or member ID" htmlFor="staff-identifier">
          <Input
            id="staff-identifier"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            autoComplete="username"
            autoFocus
            required
          />
        </Field>
        <Field label="Password" htmlFor="staff-password">
          <PasswordInput
            id="staff-password"
            value={password}
            onChange={setPassword}
            autoComplete="current-password"
          />
        </Field>
        <FormError message={error} />
        <Button type="submit" disabled={busy} className="w-full">
          {busy && <Loader2 className="animate-spin" />}
          Sign in
        </Button>
      </form>
    </Frame>
  );
}

/** Shown when a member account (not staff) is signed in on this device. */
export function StaffNoAccess() {
  const { user, logout } = useAuth();
  return (
    <Frame>
      <h1 className="text-lg font-medium tracking-[-0.02em]">No staff access</h1>
      <p className="mt-2 text-sm leading-relaxed text-fg-muted">
        {user?.name ? `${user.name} is signed in with a member account.` : "This is a member account."} Sign
        out, then sign in with a staff account.
      </p>
      <div className="mt-6 flex flex-col gap-2">
        <Button onClick={() => void logout()} className="w-full">
          <LogOut />
          Sign out
        </Button>
        <Button nativeButton={false} variant="ghost" className="w-full" render={<Link href="/" />}>
          Go to the website
        </Button>
      </div>
    </Frame>
  );
}
