"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";

/** Same rule the server applies in validUsername(). */
export const USERNAME_PATTERN = /^[a-z0-9_]{3,18}$/;
export const USERNAME_HINT = "3–18 letters, numbers or underscores.";

export type UsernameStatus =
  | "idle"
  | "invalid"
  | "current"
  | "checking"
  | "available"
  | "taken"
  | "unknown";

type Result = {
  key: string;
  available: boolean | null;
  message: string;
};

/**
 * Debounced live check against GET /api/username-available.
 * Pass the member's current handle when editing, so it isn't reported as taken.
 */
export function useUsernameCheck(raw: string, current?: string) {
  const clean = raw.trim().toLowerCase();
  const own = (current || "").toLowerCase();
  const valid = USERNAME_PATTERN.test(clean);
  const skip = !clean || !valid || (own !== "" && clean === own);
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    if (skip) return;
    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        const res = await apiFetch<{
          available: boolean;
          reason?: string;
          suggestion?: string;
        }>(`/api/username-available?username=${encodeURIComponent(clean)}`);
        if (!active) return;
        setResult({
          key: clean,
          available: res.available,
          message: res.available
            ? `@${clean} is available.`
            : res.reason ||
              `@${clean} is taken${res.suggestion ? `. Try @${res.suggestion}` : ""}.`,
        });
      } catch {
        if (active) setResult({ key: clean, available: null, message: "" });
      }
    }, 280);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [clean, skip]);

  let status: UsernameStatus;
  let message: string;
  if (!clean) {
    status = "idle";
    message = USERNAME_HINT;
  } else if (!valid) {
    status = "invalid";
    message = `Use ${USERNAME_HINT.toLowerCase()}`;
  } else if (own && clean === own) {
    status = "current";
    message = "This is your current handle.";
  } else if (!result || result.key !== clean) {
    status = "checking";
    message = "Checking…";
  } else if (result.available === null) {
    status = "unknown";
    message = USERNAME_HINT;
  } else {
    status = result.available ? "available" : "taken";
    message = result.message;
  }

  const tone: "default" | "success" | "danger" =
    status === "available" ? "success" : status === "taken" || status === "invalid" ? "danger" : "default";

  return { clean, status, message, tone, blocked: status === "taken" || status === "invalid" };
}
