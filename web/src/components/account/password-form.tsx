"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/input";
import { FormError, PasswordInput } from "@/components/ui/password-input";
import { useAuth } from "@/components/auth-provider";
import { apiFetch, errorMessage } from "@/lib/api";
import { messageLounge } from "@/lib/whatsapp";

/** Change the password, for a member who still knows the one they have. */
export function PasswordForm() {
  const { user, notify } = useAuth();
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await apiFetch("/api/me/password", { method: "POST", body: JSON.stringify({ current, password }) });
      setCurrent("");
      setPassword("");
      notify("Password changed. Your other devices are signed out.");
    } catch (err) {
      setError(errorMessage(err, "Could not change the password. Try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
      <input type="text" name="username" autoComplete="username" value={user?.email ?? ""} readOnly hidden />
      <Field label="Current password" htmlFor="current-password">
        <PasswordInput id="current-password" value={current} onChange={setCurrent} autoComplete="current-password" />
      </Field>
      <Field label="New password" htmlFor="new-password" hint="At least 8 characters.">
        <PasswordInput
          id="new-password"
          value={password}
          onChange={setPassword}
          autoComplete="new-password"
          minLength={8}
          maxLength={72}
        />
      </Field>
      <FormError message={error} />
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <Button type="submit" disabled={busy || !current || !password}>
          {busy ? <Loader2 className="animate-spin" /> : "Change password"}
        </Button>
        <a
          href={messageLounge("Hi Quantum Galaxy, I forgot my password. Please send me a link to choose a new one.")}
          target="_blank"
          rel="noreferrer"
          className="text-sm text-fg-muted underline-offset-4 hover:text-fg hover:underline"
        >
          Forgot it? Message us
        </a>
      </div>
    </form>
  );
}
