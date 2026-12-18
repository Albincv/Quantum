"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { apiFetch, errorMessage } from "@/lib/api";

type Result<T> = {
  key: string;
  data: T | null;
  error: string;
};

/**
 * Loads a member endpoint for the signed-in user. Results are keyed by
 * user, path and reload count, so `loading` is derived and can never stick.
 */
export function useMemberResource<T>(path: string) {
  const { user } = useAuth();
  const userId = user?.id ?? "";
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<Result<T> | null>(null);

  const key = `${userId}|${path}|${version}`;

  useEffect(() => {
    if (!userId) return;
    const requestKey = `${userId}|${path}|${version}`;
    let active = true;
    apiFetch<T>(path)
      .then((data) => {
        if (active) setResult({ key: requestKey, data, error: "" });
      })
      .catch((err) => {
        if (active) {
          setResult((prev) => ({
            key: requestKey,
            data: prev?.data ?? null,
            error: errorMessage(err, "Could not load this page."),
          }));
        }
      });
    return () => {
      active = false;
    };
  }, [userId, path, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);

  const settled = result?.key === key;
  // Keep showing the last data while a reload is in flight.
  const data = result && result.key.startsWith(`${userId}|${path}|`) ? result.data : null;

  return {
    data,
    loading: Boolean(userId) && !settled,
    error: settled ? result?.error ?? "" : "",
    reload,
  };
}
