"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { AtSign, ChevronDown, Loader2, MessageCircle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/input";
import { FormError, PasswordInput } from "@/components/ui/password-input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/components/auth-provider";
import { AvatarPicker } from "@/components/account/avatar-picker";
import { useUsernameCheck } from "@/components/account/use-username-check";
import { apiFetch, ApiError, type ApiUser } from "@/lib/api";
import { messageLounge } from "@/lib/whatsapp";

/** For the first thing in a step that replaces the one the reader was on. */
const takeFocus = (el: HTMLElement | null) => el?.focus();

export function AuthDialog() {
  const { authOpen, authTab, openAuth, closeAuth, applyAuthSession, notify } =
    useAuth();
  const [tab, setTab] = useState<"login" | "register">(authTab);
  const [prevSyncKey, setPrevSyncKey] = useState(`${authOpen}-${authTab}`);

  // Sign-in fields
  const [identifier, setIdentifier] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  // Create-account fields
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [username, setUsername] = useState("");
  const [avatar, setAvatar] = useState<string>("knight");
  const [referralCode, setReferralCode] = useState("");
  const [regPassword, setRegPassword] = useState("");
  /** The optional extras (handle, avatar, invite code), folded away to start. */
  const [extrasOpen, setExtrasOpen] = useState(false);

  /** "Forgot password?" was tapped: how to get a new one, in place of the forms. */
  const [forgot, setForgot] = useState(false);
  const cameBack = useRef(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const handle = useUsernameCheck(username);
  // A handle that needs fixing (it holds back "Create account") keeps the
  // extras open, so the reason stays in view.
  const showExtras = extrasOpen || handle.blocked;

  const syncKey = `${authOpen}-${authTab}`;
  if (syncKey !== prevSyncKey) {
    setPrevSyncKey(syncKey);
    setTab(authTab);
    setError("");
    setForgot(false);
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res = await apiFetch<{ token: string; user: ApiUser }>(
        "/api/auth/login",
        {
          method: "POST",
          body: JSON.stringify({ identifier, password: loginPassword }),
        },
      );
      await applyAuthSession(res.token, res.user);
      notify(`Welcome back, ${res.user.name.split(" ")[0]}.`);
      setLoginPassword("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not sign in.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res = await apiFetch<{ token: string; user: ApiUser }>(
        "/api/auth/register",
        {
          method: "POST",
          body: JSON.stringify({
            name,
            email,
            phone,
            username,
            avatar,
            referral_code: referralCode.trim() || undefined,
            password: regPassword,
          }),
        },
      );
      await applyAuthSession(res.token, res.user);
      notify(`Welcome, @${res.user.username}. Your pass is ready.`);
      setRegPassword("");
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not create account.",
      );
    } finally {
      setBusy(false);
    }
  }

  const isLogin = tab === "login";

  if (forgot) {
    const signIn = identifier.trim();
    return (
      <Dialog open={authOpen} onOpenChange={(open) => !open && closeAuth()}>
        <DialogContent className="sm:max-w-[28rem]">
          <DialogHeader>
            <DialogTitle>Forgot your password?</DialogTitle>
            <DialogDescription>
              Message us on WhatsApp. We&apos;ll send a private link to the phone number on your account, and you choose a
              new password there.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-7 flex flex-col gap-2">
            <Button
              nativeButton={false}
              ref={takeFocus}
              render={
                <a
                  href={messageLounge(
                    `Hi Quantum Galaxy, I forgot my password. Please send me a link to choose a new one.${signIn ? ` I sign in with ${signIn}.` : ""}`,
                  )}
                  target="_blank"
                  rel="noreferrer"
                />
              }
            >
              <MessageCircle />
              Message us on WhatsApp
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                cameBack.current = true;
                setForgot(false);
              }}
            >
              Back to sign in
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={authOpen} onOpenChange={(open) => !open && closeAuth()}>
      <DialogContent className="sm:max-w-[28rem]">
        <DialogHeader>
          <DialogTitle>{isLogin ? "Welcome back" : "Create your pass"}</DialogTitle>
          <DialogDescription>
            {isLogin
              ? "Sign in to book, collect points and join tournaments."
              : "Free. Earn points every visit and unlock room discounts."}
          </DialogDescription>
        </DialogHeader>

        <Tabs
          value={tab}
          onValueChange={(value) => {
            const next = value as "login" | "register";
            setTab(next);
            openAuth(next);
            setError("");
          }}
          className="mt-6"
        >
          <TabsList className="grid w-full grid-cols-2 sm:w-full">
            <TabsTrigger value="login">Sign in</TabsTrigger>
            <TabsTrigger value="register">Create account</TabsTrigger>
          </TabsList>

          <TabsContent value="login">
            <form onSubmit={handleLogin} className="flex flex-col gap-5">
              <Field label="Email, phone, member ID or @handle" htmlFor="login-identifier">
                <Input
                  id="login-identifier"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  autoComplete="username"
                  placeholder="you@example.com"
                  required
                />
              </Field>
              <Field label="Password" htmlFor="login-password">
                <PasswordInput
                  id="login-password"
                  value={loginPassword}
                  onChange={setLoginPassword}
                  autoComplete="current-password"
                />
              </Field>

              <button
                type="button"
                ref={(el) => {
                  if (!el || !cameBack.current) return;
                  cameBack.current = false;
                  el.focus();
                }}
                onClick={() => {
                  setError("");
                  setForgot(true);
                }}
                className="-my-2 inline-flex h-9 items-center self-start rounded-full text-sm text-fg-muted underline-offset-4 outline-none hover:text-fg hover:underline focus-visible:ring-2 focus-visible:ring-focus"
              >
                Forgot password?
              </button>

              <FormError message={error} />

              <Button type="submit" disabled={busy} className="w-full">
                {busy ? <Loader2 className="animate-spin" /> : "Sign in"}
              </Button>
            </form>
          </TabsContent>

          <TabsContent value="register">
            <form onSubmit={handleRegister} className="flex flex-col gap-5">
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="Full name" htmlFor="reg-name">
                  <Input
                    id="reg-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    autoComplete="name"
                    minLength={2}
                    required
                  />
                </Field>
                <Field label="Phone" htmlFor="reg-phone">
                  <Input
                    id="reg-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    autoComplete="tel"
                    placeholder="+91"
                    required
                  />
                </Field>
              </div>

              <Field label="Email" htmlFor="reg-email">
                <Input
                  id="reg-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  required
                />
              </Field>

              <Field label="Password" htmlFor="reg-password" hint="At least 8 characters.">
                <PasswordInput
                  id="reg-password"
                  value={regPassword}
                  onChange={setRegPassword}
                  autoComplete="new-password"
                  minLength={8}
                />
              </Field>

              <details
                open={showExtras}
                onToggle={(e) => {
                  const extras = e.currentTarget;
                  if (!extras.open && handle.blocked) extras.open = true;
                  else setExtrasOpen(extras.open);
                }}
                className="group/extras rounded-2xl border border-hairline"
              >
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-4 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-focus [&::-webkit-details-marker]:hidden">
                  <span>
                    Handle, avatar and invite code <span className="font-normal text-fg-muted">(optional)</span>
                  </span>
                  <ChevronDown
                    aria-hidden="true"
                    className="size-4 shrink-0 text-fg-muted transition-transform duration-300 group-open/extras:rotate-180"
                  />
                </summary>
                <div className="flex flex-col gap-5 px-4 pt-1 pb-5">
                  <Field
                    label="Tournament handle"
                    htmlFor="reg-username"
                    hint={username.trim() ? handle.message : "Leave it blank and we'll make one from your name. You can change it later."}
                    tone={username.trim() ? handle.tone : undefined}
                  >
                    <div className="relative">
                      <AtSign
                        aria-hidden="true"
                        className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-fg-subtle"
                      />
                      <Input
                        id="reg-username"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        minLength={3}
                        maxLength={18}
                        pattern="[A-Za-z0-9_]{3,18}"
                        placeholder="night_owl"
                        autoComplete="off"
                        aria-invalid={handle.blocked || undefined}
                        className="pl-10"
                      />
                    </div>
                  </Field>

                  <Field label="Avatar">
                    <AvatarPicker value={avatar} onChange={setAvatar} />
                  </Field>

                  <Field label="Invite code" htmlFor="reg-referral">
                    <Input
                      id="reg-referral"
                      value={referralCode}
                      onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                      maxLength={24}
                      placeholder="QG4F2A9C"
                      autoComplete="off"
                      className="tracking-[0.04em] uppercase"
                    />
                  </Field>
                </div>
              </details>

              <FormError message={error} />

              <Button
                type="submit"
                disabled={busy || handle.blocked}
                className="w-full"
              >
                {busy ? <Loader2 className="animate-spin" /> : "Create account"}
              </Button>
              {/* In a new tab, so what is typed here stays. */}
              <p className="-mt-1 text-center text-[0.8125rem] leading-relaxed text-fg-muted">
                See{" "}
                <Link href="/privacy" target="_blank" className="link-line text-fg">
                  what we keep and why
                </Link>
                , and the{" "}
                <Link href="/rules" target="_blank" className="link-line text-fg">
                  house rules
                </Link>
                .
              </p>
            </form>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
