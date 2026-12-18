"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { ToastStack } from "@/components/ui/toast-stack";
import {
  apiFetch,
  getToken,
  setToken,
  type ApiBooking,
  type ApiMePayload,
  type ApiUser,
} from "@/lib/api";

export type BookingPreset = {
  hardwareId?: "ps5" | "vr";
  date?: string;
  startTime?: string;
  durationMinutes?: number;
  players?: number;
  /** VR add-on turns to start with (0–4). A "vr" hardwareId also starts with one turn. */
  vrTurns?: number;
  gameTitle?: string;
  rescheduleBooking?: ApiBooking | null;
};

type ToastItem = {
  id: number;
  message: string;
  tone: "default" | "error";
};

type AuthContextValue = {
  ready: boolean;
  user: ApiUser | null;
  me: ApiMePayload | null;
  refreshMe: () => Promise<ApiMePayload | null>;
  applyAuthSession: (token: string, user: ApiUser) => Promise<void>;
  logout: () => Promise<void>;
  notify: (message: string, tone?: "default" | "error") => void;
  authOpen: boolean;
  authTab: "login" | "register";
  openAuth: (tab?: "login" | "register") => void;
  closeAuth: () => void;
  passOpen: boolean;
  openPass: () => void;
  closePass: () => void;
  drawerOpen: boolean;
  openDrawer: () => void;
  closeDrawer: () => void;
  tourOpen: boolean;
  openTour: () => void;
  closeTour: () => void;
  bookingOpen: boolean;
  bookingPreset: BookingPreset | null;
  openBooking: (preset?: BookingPreset) => void;
  closeBooking: () => void;
  ticketBooking: ApiBooking | null;
  openTicket: (booking: ApiBooking) => void;
  closeTicket: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

/** Set once anyone has signed in on this device: the sign-in dialog then
 *  opens on "Sign in"; before that, on "Create account". */
const SIGNED_IN_HERE = "qg_signed_in_here";

function signedInHere() {
  try {
    return window.localStorage.getItem(SIGNED_IN_HERE) === "1";
  } catch {
    return true;
  }
}

function rememberSignedInHere() {
  try {
    window.localStorage.setItem(SIGNED_IN_HERE, "1");
  } catch {
    // Private mode: the dialog just opens on "Sign in".
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [me, setMe] = useState<ApiMePayload | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [authTab, setAuthTab] = useState<"login" | "register">("login");
  const [passOpen, setPassOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [bookingOpen, setBookingOpen] = useState(false);
  const [bookingPreset, setBookingPreset] = useState<BookingPreset | null>(null);
  const [ticketBooking, setTicketBooking] = useState<ApiBooking | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const notify = useCallback((message: string, tone: "default" | "error" = "default") => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4600);
  }, []);

  const refreshMe = useCallback(async () => {
    const token = getToken();
    if (!token) {
      setMe(null);
      setReady(true);
      return null;
    }
    try {
      const payload = await apiFetch<ApiMePayload>("/api/me");
      rememberSignedInHere();
      setMe(payload);
      setReady(true);
      return payload;
    } catch {
      setToken("");
      setMe(null);
      setReady(true);
      return null;
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refreshMe();
  }, [refreshMe]);

  const applyAuthSession = useCallback(
    async (token: string, user: ApiUser) => {
      setToken(token);
      setMe((prev) => (prev ? { ...prev, user } : null));
      await refreshMe();
      setAuthOpen(false);
    },
    [refreshMe],
  );

  const logout = useCallback(async () => {
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
    } catch {
      // Clear the local session whatever the network says.
    }
    setToken("");
    setMe(null);
    setPassOpen(false);
    setDrawerOpen(false);
    setTourOpen(false);
    notify("Signed out.");
  }, [notify]);

  const openAuth = useCallback((tab?: "login" | "register") => {
    setAuthTab(tab ?? (signedInHere() ? "login" : "register"));
    setAuthOpen(true);
  }, []);

  const closeAuth = useCallback(() => setAuthOpen(false), []);

  const openPass = useCallback(() => {
    if (!getToken()) {
      openAuth();
      return;
    }
    setDrawerOpen(false);
    setPassOpen(true);
  }, [openAuth]);

  const closePass = useCallback(() => setPassOpen(false), []);

  const openDrawer = useCallback(() => {
    if (!getToken()) {
      openAuth("login");
      return;
    }
    setDrawerOpen(true);
  }, [openAuth]);

  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  const openTour = useCallback(() => {
    setDrawerOpen(false);
    setTourOpen(true);
  }, []);

  const closeTour = useCallback(() => setTourOpen(false), []);

  const openBooking = useCallback((preset?: BookingPreset) => {
    setDrawerOpen(false);
    setBookingPreset(preset || null);
    setBookingOpen(true);
  }, []);

  const closeBooking = useCallback(() => setBookingOpen(false), []);

  const openTicket = useCallback((booking: ApiBooking) => {
    setTicketBooking(booking);
  }, []);

  const closeTicket = useCallback(() => setTicketBooking(null), []);

  const value = useMemo<AuthContextValue>(
    () => ({
      ready,
      user: me?.user ?? null,
      me,
      refreshMe,
      applyAuthSession,
      logout,
      notify,
      authOpen,
      authTab,
      openAuth,
      closeAuth,
      passOpen,
      openPass,
      closePass,
      drawerOpen,
      openDrawer,
      closeDrawer,
      tourOpen,
      openTour,
      closeTour,
      bookingOpen,
      bookingPreset,
      openBooking,
      closeBooking,
      ticketBooking,
      openTicket,
      closeTicket,
    }),
    [
      ready,
      me,
      refreshMe,
      applyAuthSession,
      logout,
      notify,
      authOpen,
      authTab,
      openAuth,
      closeAuth,
      passOpen,
      openPass,
      closePass,
      drawerOpen,
      openDrawer,
      closeDrawer,
      tourOpen,
      openTour,
      closeTour,
      bookingOpen,
      bookingPreset,
      openBooking,
      closeBooking,
      ticketBooking,
      openTicket,
      closeTicket,
    ],
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((item) => item.id !== id))}
      />
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider.");
  return ctx;
}
