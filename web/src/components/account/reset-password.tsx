"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/input";
import { FormError, PasswordInput } from "@/components/ui/password-input";
import { useAuth } from "@/components/auth-provider";
import { BrandMark } from "@/components/wordmark";
import { apiFetch, ApiError, errorMessage, type ApiUser } from "@/lib/api";
import { messageLounge } from "@/lib/whatsapp";

type Checked =
  | { token: string; state: "ok"; name: string; memberId: string }
  | { token: string; state: "over" | "offline" };

/** The link's token sits after the "#", so it never reaches a server's logs. */
function useToken() {
  return useSyncExternalStore(
    (notify) => {
      window.addEventListener("hashchange", notify);
      return () => window.removeEventListener("hashchange", notify);
    },
    () => window.location.hash.slice(1),
    () => null,
  );
}

/** Where the link sent on WhatsApp leads: choose a new password, and you are signed in. */
export function ResetPassword() {
  const router = useRouter();
  const { user, applyAuthSession, notify } = useAuth();
  const token = useToken();
  const [checked, setChecked] = useState<Checked | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!token) return;
    let active = true;
    apiFetch<{ first_name: string; member_id: string }>("/api/auth/reset/check", {
      method: "POST",
      body: JSON.stringify({ token }),
    })
      .then((res) => {
        if (active) setChecked({ token, state: "ok", name: res.first_name, memberId: res.member_id });
      })
      .catch((err) => {
        if (active) setChecked({ token, state: err instanceof ApiError && err.status === 410 ? "over" : "offline" });
      });
    return () => {
      active = false;
    };
  }, [token, attempt]);

  // An answer only counts for the link it was asked about.
  const link = checked?.token === token ? checked : null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res = await apiFetch<{ token: string; user: ApiUser }>("/api/auth/reset", {
        method: "POST",
        body: JSON.stringify({ token, password }),
      });
      await applyAuthSession(res.token, res.user);
      notify("Password changed. You're signed in.");
      router.replace("/player");
    } catch (err) {
      if (err instanceof ApiError && err.status === 410 && token) setChecked({ token, state: "over" });
      else setError(errorMessage(err, "Could not change the password. Try again."));
      setBusy(false);
    }
  }

  return (
    <section className="relative isolate flex min-h-[86svh] items-center pt-(--header-h) pb-10">
      <div aria-hidden="true" className="night-glow absolute inset-0 -z-10" />
      <div className="shell">
        <div className="glass mx-auto flex max-w-md flex-col items-center rounded-3xl p-8 text-center sm:p-10">
          <BrandMark className="size-14" />
          {token === null || (token && !link) ? (
            <div role="status" className="mt-8 mb-2 flex items-center gap-2.5 text-sm text-fg-muted">
              <Loader2 aria-hidden="true" className="size-4 animate-spin text-screen-soft" />
              Checking your link…
            </div>
          ) : link?.state === "ok" ? (
            <>
              <h1 className="text-title mt-6 text-[2rem]">Choose a new password</h1>
              <p className="mt-3 text-sm leading-relaxed text-fg-muted">
                Hi {link.name}. Once it&apos;s saved you&apos;re signed in here, and signed out everywhere else.
              </p>
              <form onSubmit={handleSubmit} className="mt-8 flex w-full flex-col gap-5 text-left">
                {/* So the phone's password manager knows whose password this is. */}
                <input type="text" name="username" autoComplete="username" value={link.memberId} readOnly hidden />
                <Field label="New password" htmlFor="reset-password" hint="At least 8 characters.">
                  <PasswordInput
                    id="reset-password"
                    value={password}
                    onChange={setPassword}
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={72}
                  />
                </Field>
                <FormError message={error} />
                <Button type="submit" disabled={busy} className="w-full">
                  {busy ? <Loader2 className="animate-spin" /> : "Save and sign in"}
                </Button>
              </form>
            </>
          ) : link?.state === "offline" ? (
            <>
              <h1 className="text-title mt-6 text-[2rem]">We can&apos;t check your link</h1>
              <p className="mt-3 text-sm leading-relaxed text-fg-muted">
                Your link is still good. Check your connection, then try again.
              </p>
              <Button
                className="mt-8 w-full"
                onClick={() => {
                  setChecked(null);
                  setAttempt((n) => n + 1);
                }}
              >
                Try again
              </Button>
            </>
          ) : user ? (
            <>
              <h1 className="text-title mt-6 text-[2rem]">You&apos;re signed in</h1>
              <p className="mt-3 text-sm leading-relaxed text-fg-muted">
                {token ? "That link has done its job, or its hour is up. You don't need a new one." : "You can change your password in your account."}
              </p>
              <Button nativeButton={false} className="mt-8 w-full" render={<Link href="/player/settings" />}>
                Go to your account
              </Button>
            </>
          ) : (
            <>
              <h1 className="text-title mt-6 text-[2rem]">
                {token ? "This link has run out" : "Open the link we sent you"}
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-fg-muted">
                {token
                  ? "Each link works once, for an hour. Message us and we'll send you a new one."
                  : "To choose a new password, message us on WhatsApp. We'll send you a private link."}
              </p>
              <Button
                nativeButton={false}
                className="mt-8 w-full"
                render={
                  <a
                    href={messageLounge("Hi Quantum Galaxy, I need a new link to choose my password.")}
                    target="_blank"
                    rel="noreferrer"
                  />
                }
              >
                <MessageCircle />
                Message us on WhatsApp
              </Button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
