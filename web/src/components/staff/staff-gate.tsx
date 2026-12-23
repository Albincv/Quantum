"use client";

import { useEffect, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/components/auth-provider";
import { getToken } from "@/lib/api";

/** Nothing here may hint at a staff page: visitors and members pass through it too. */
function Checking() {
  return (
    <main id="main" aria-busy="true" className="flex min-h-dvh items-center justify-center">
      {/* Only when the answer is slow: it usually comes before this shows. */}
      <span className="animate-in fade-in-0 fill-mode-both delay-500 duration-300">
        <Loader2 aria-label="Loading" className="size-5 animate-spin text-screen-soft" />
      </span>
    </main>
  );
}

// Its own download, asked for only once the account is known to be staff.
const StaffDesk = dynamic(() => import("@/components/staff/staff-desk"), {
  ssr: false,
  loading: Checking,
});

/**
 * The desk for a signed-in staff account, and `notFound` for everyone else,
 * so the address looks like one that doesn't exist. There is no sign-in form
 * here on purpose: staff use the site's own Sign in, and StaffRedirect brings
 * them over.
 *
 * Once the desk has been open and the account is gone (signed out here, in
 * another tab, or the session ran out), the home page takes its place.
 */
export function StaffGate({ notFound }: { notFound: ReactNode }) {
  const { ready, user, refreshMe } = useAuth();
  const router = useRouter();
  const isStaff = ready && user?.role === "staff";
  const [opened, setOpened] = useState(false);
  const [rechecking, setRechecking] = useState(false);
  if (isStaff && !opened) setOpened(true);
  const left = opened && ready && !isStaff;

  useEffect(() => {
    if (left) router.replace("/");
  }, [left, router]);

  // A swipe back can bring this page out of the browser's memory exactly as it
  // was, bookings and all. If the account has changed since, hide it and ask again.
  useEffect(() => {
    if (!isStaff) return;
    let token = getToken();
    const check = () => {
      if (getToken() === token) return;
      token = getToken();
      setRechecking(true);
      void refreshMe().finally(() => setRechecking(false));
    };
    window.addEventListener("pageshow", check);
    window.addEventListener("storage", check);
    return () => {
      window.removeEventListener("pageshow", check);
      window.removeEventListener("storage", check);
    };
  }, [isStaff, refreshMe]);

  if (!ready || rechecking || left) return <Checking />;
  return isStaff ? <StaffDesk /> : notFound;
}
