"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth-provider";

/**
 * Staff accounts have no member profile, so the customer site is of no use
 * to them. Whenever a staff account is signed in on a customer page (including
 * right after signing in there), send it to the staff desk.
 */
export function StaffRedirect() {
  const { ready, user } = useAuth();
  const router = useRouter();
  const isStaff = ready && user?.role === "staff";

  useEffect(() => {
    if (isStaff) router.replace("/staff");
  }, [isStaff, router]);

  return null;
}
