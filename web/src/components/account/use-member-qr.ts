"use client";

import { useEffect, useState } from "react";
import { fetchQrSvg } from "@/lib/api";

/** The member's check-in code, fetched once however many cards show it. */
let held: { id: string; svg: Promise<string> } | null = null;

export function useMemberQr(userId: string | null): string {
  const [qr, setQr] = useState({ id: "", svg: "" });

  useEffect(() => {
    if (!userId) return;
    let active = true;
    if (held?.id !== userId) held = { id: userId, svg: fetchQrSvg("/api/me/qr") };
    const mine = held;
    mine.svg
      .then((svg) => {
        if (active) setQr({ id: userId, svg });
      })
      .catch(() => {
        // The next card to appear asks again.
        if (held === mine) held = null;
      });
    return () => {
      active = false;
    };
  }, [userId]);

  return userId && qr.id === userId ? qr.svg : "";
}
