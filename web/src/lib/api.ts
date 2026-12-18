/* ------------------------------------------------------------------
   API types. Every shape here mirrors what backend/server.js,
   backend/db.js and backend/tournaments.js actually return.
   ------------------------------------------------------------------ */

export type ApiUser = {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: "member" | "staff";
  membership_tier: string;
  loyalty_points: number;
  tier_points: number;
  member_id: string;
  username: string;
  avatar: string;
  total_visits: number;
  hours_played: number;
  lifetime_spending: number;
  created_at: string;
  referral_code: string;
};

export type ApiTier = {
  name: string;
  min: number;
  /** Fraction, e.g. 0.05 for 5 %. */
  discount: number;
  next: string | null;
  target: number | null;
  perks: string[];
};

export type ApiBooking = {
  id: string;
  user_id: string;
  station_id: string;
  hardware_id: "ps5" | "vr";
  booking_reference: string;
  customer_name: string;
  customer_phone: string;
  hardware_name: string;
  session_type: string;
  /** VR add-on: 15-minute turns booked with this PS5 session (0 when none). */
  vr_turns?: number;
  vr_amount?: number;
  booking_date: string;
  start_time: string;
  duration_hours: number;
  status: string;
  channel: string;
  subtotal: number;
  discount_applied: number;
  promo_code: string | null;
  promo_discount: number;
  final_amount: number;
  points_earned: number;
  points_awarded: number;
  created_at: string;
};

export type ApiReward = {
  id: string;
  label: string;
  cost: number;
  details: string;
  active: number;
  claimed?: number;
};

export type ApiVoucher = {
  id: string;
  reward_id: string;
  label: string;
  cost: number;
  status: "Open" | "Used" | "Expired";
  code: string;
  expires_at: string;
  used_at: string | null;
  created_at: string;
  member_name?: string;
  member_id?: string;
  used_by_name?: string | null;
};

export type ApiPromotion = {
  id: string;
  title: string;
  message: string;
  active?: number;
  updated_at: string;
};

export type ApiCoupon = {
  id: string;
  user_id: string;
  milestone: number;
  label: string;
  amount: number;
  status: "Open" | "Reserved" | "Used" | "Expired";
  booking_id: string | null;
  expires_at: string | null;
  created_at: string;
  used_at: string | null;
};

export type ApiWaitlistEntry = {
  id: string;
  user_id: string;
  hardware_id: string;
  booking_date: string;
  duration_minutes: number;
  /** The specific start time asked for, or null for "any time that night". */
  start_time: string | null;
  note: string | null;
  status: string;
  offered_at: string | null;
  expires_at: string | null;
  created_at: string;
};

export type ApiReferralMilestone = {
  count: number;
  amount: number;
  points: number;
  label: string;
  earned: boolean;
  remaining: number;
};

export type ApiReferralSummary = {
  code: string;
  qualified: number;
  pending: number;
  milestones: ApiReferralMilestone[];
  next: ApiReferralMilestone | null;
  referred_by: { name: string; username: string; code: string } | null;
  can_apply: boolean;
  bookings: number;
  referred: Array<{
    status: string;
    created_at: string;
    qualified_at: string | null;
    name: string;
    username: string;
    member_id: string;
  }>;
  coupons: ApiCoupon[];
};

export type ApiMemberNotification = {
  id: string;
  template: string;
  phone: string | null;
  message: string;
  status: string;
  created_at: string;
  sent_at: string | null;
};

export type ApiMePayload = {
  user: ApiUser;
  vouchers: ApiVoucher[];
  tiers: ApiTier[];
  rewards: ApiReward[];
  promotions: ApiPromotion[];
  referrals: ApiReferralSummary;
  coupons: ApiCoupon[];
  waitlist: ApiWaitlistEntry[];
  notifications: ApiMemberNotification[];
};

export type LedgerRow = {
  id: string;
  points: number;
  xp_delta: number;
  type: string;
  reason: string;
  actor_name: string | null;
  created_at: string;
};

export type AvailabilitySlot = {
  time: string;
  /** 1 when the room is free for the whole requested window. */
  open: number;
  capacity: number;
  reason: string;
};

export type AvailabilityResponse = {
  date: string;
  hardware: string;
  duration_minutes: number;
  capacity: number;
  slots: AvailabilitySlot[];
};

export type OpenTonightResponse = {
  date: string;
  closes_at: string;
  slots: string[];
};

/* ------------------------------------------------------------------ tournaments */

export type TournamentPlayer = {
  id: string;
  username: string;
  avatar: string;
  seed: number | null;
};

export type TournamentMatch = {
  id: string;
  round_no: number;
  round_label: string;
  match_no: number;
  status: "Pending" | "Scheduled" | "Live" | "Completed" | "Bye" | string;
  scheduled_at: string | null;
  station: string;
  score1: number | null;
  score2: number | null;
  winner_registration_id: string | null;
  player1: TournamentPlayer | null;
  player2: TournamentPlayer | null;
};

/** One row of GET /api/tournaments. */
export type TournamentSummary = {
  id: string;
  title: string;
  game: string;
  format: string;
  starts_at: string;
  entry_fee: number;
  prize: string;
  capacity: number;
  status: string;
  status_label: string;
  current_round: string | null;
  entries: number;
  approved: number;
  waitlist: number;
  registration_open: boolean;
  joined: boolean;
  my_status: string | null;
  champion: string | null;
};

export type TournamentRegistration = TournamentPlayer & {
  checked_in: boolean;
  status: string;
};

/** GET /api/tournaments/:id → tournament. */
export type TournamentDetail = {
  id: string;
  title: string;
  game: string;
  format: string;
  starts_at: string;
  entry_fee: number;
  prize: string;
  capacity: number;
  station: string;
  match_minutes: number;
  status: string;
  status_label: string;
  registration_open: boolean;
  current_round: string | null;
  progress: { completed: number; total: number; percent: number };
  players: TournamentRegistration[];
  waitlist: Array<TournamentRegistration & { position: number }>;
  pending_count: number;
  checked_in_count: number;
  bracket: {
    rounds: Array<{
      round_no: number;
      label: string;
      matches: TournamentMatch[];
      total: number;
      completed: number;
      state: "done" | "current" | "upcoming";
    }>;
  };
  now_playing: TournamentMatch | null;
  up_next: TournamentMatch | null;
  champion: { username: string; avatar: string } | null;
  you: {
    registration: {
      id: string;
      status: string;
      seed: number | null;
      checked_in: boolean;
      created_at: string;
    } | null;
    waitlist_position?: number | null;
    next_match?: TournamentMatch | null;
    journey?: { ended: boolean; champion: boolean; reached: string | null };
    can_check_in?: boolean;
    can_withdraw: boolean;
    can_register?: boolean;
    waitlisted?: boolean;
  } | null;
};

export type HallOfFameEntry = {
  id: string;
  title: string;
  game: string;
  month: string;
  username: string;
  avatar: string;
};

export type TournamentsResponse = {
  tournaments: TournamentSummary[];
  leaderboard: Array<{
    username: string;
    name: string;
    avatar: string;
    membership_tier: string;
    tier_points: number;
  }>;
  rank: number | null;
  hall_of_fame: HallOfFameEntry[];
};

/** GET /api/me/tournaments. */
export type MemberTournamentProfile = {
  stats: {
    joined: number;
    wins: number;
    championships: number;
    best_placement: number | null;
    matches: number;
  };
  achievements: Array<{ id: string; label: string; note: string; earned: boolean }>;
  active: Array<{
    tournament_id: string;
    title: string;
    game: string;
    starts_at: string;
    status: string;
    checked_in: boolean;
  }>;
  history: Array<{
    tournament_id: string;
    title: string;
    game: string;
    starts_at: string;
    placement: number;
    wins: number;
    losses: number;
    champion: boolean;
  }>;
};

/* ------------------------------------------------------------------ client */

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const TOKEN_KEY = "qg_token";

export function getToken(): string {
  if (typeof window === "undefined") return "";
  return window.localStorage.getItem(TOKEN_KEY) || "";
}

export function setToken(token: string) {
  if (typeof window === "undefined") return;
  if (token) window.localStorage.setItem(TOKEN_KEY, token);
  else window.localStorage.removeItem(TOKEN_KEY);
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { token?: string } = {},
): Promise<T> {
  const token = options.token ?? getToken();
  const headers = new Headers(options.headers || {});
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const response = await fetch(path, {
    ...options,
    headers,
    cache: "no-store",
  });
  const text = await response.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = {};
    }
  }
  if (!response.ok) {
    const message =
      typeof data.error === "string" ? data.error : `Request failed (${response.status})`;
    throw new ApiError(response.status, message);
  }
  return data as T;
}

export async function fetchQrSvg(path: string): Promise<string> {
  const token = getToken();
  const response = await fetch(path, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    cache: "no-store",
  });
  if (!response.ok) throw new ApiError(response.status, "Unable to load QR pass.");
  return response.text();
}

/** Turns any thrown value into a sentence fit for a toast. */
export function errorMessage(err: unknown, fallback: string): string {
  return err instanceof ApiError ? err.message : fallback;
}
