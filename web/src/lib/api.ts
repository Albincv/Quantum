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
  /** One free hour after every this many booked, 0 for none. Absent from an older API. */
  bonus_every?: number;
  /** Hours that cost nothing each calendar month. */
  monthly_hours?: number;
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
  /** How long the room is held, free hours included. */
  duration_hours: number;
  /** How many of those hours, at the end, are the tier's free ones. */
  bonus_hours?: number;
  status: string;
  channel: string;
  subtotal: number;
  discount_applied: number;
  tier_discount?: number;
  monthly_hour?: number;
  monthly_discount?: number;
  voucher_id?: string | null;
  voucher_discount?: number;
  referral_coupon_id?: string | null;
  referral_discount?: number;
  promo_code: string | null;
  promo_discount: number;
  final_amount: number;
  points_earned: number;
  points_awarded: number;
  created_at: string;
};

/** A credit takes `value` rupees off a booking, an hour makes `value` hours of it
 *  free, and anything else is handed over at the desk. */
export type RewardKind = "credit" | "hour" | "desk";

export type ApiReward = {
  id: string;
  kind?: RewardKind;
  value?: number;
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
  kind?: RewardKind;
  value?: number;
  /** The booking it is on, while Reserved and once Used. */
  booking_id?: string | null;
  status: "Open" | "Reserved" | "Used" | "Expired";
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
  /** Months (YYYY-MM) whose free hour is already on a booking. */
  monthly_hours_used?: string[];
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
  /** Whole hours the room stays free after a session from here. */
  free_after?: number;
  capacity: number;
  reason: string;
  /** The cup being played then, when that is all that is in the way. */
  cup?: { id: string; title: string } | null;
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

export type CupPlayer = { username: string; avatar: string };

/** One side of a match: a player, or in a 2v2 cup a team of two. */
export type TournamentPlayer = CupPlayer & {
  id: string;
  partner: CupPlayer | null;
};

/** What every cup shows, in a list or on its own page. */
export type TournamentFacts = {
  id: string;
  title: string;
  game: string;
  format: string;
  /** Players on a side: 1 for 1v1, 2 for 2v2. The capacity counts sides. */
  team_size: number;
  /** null for a cup that is on without a date. */
  starts_at: string | null;
  /** When its final was decided. */
  completed_at: string | null;
  /** Whether the site counts down to the start. */
  countdown: boolean;
  entry_fee: number;
  prize: string;
  capacity: number;
  status: string;
  status_label: string;
  registration_open: boolean;
  current_round: string | null;
  entries: number;
};

export type TournamentMatch = {
  id: string;
  round_no: number;
  round_label: string;
  match_no: number;
  status: "Pending" | "Scheduled" | "Live" | "Completed" | "Bye" | string;
  scheduled_at: string | null;
  station: string;
  /** Won because the other side wasn't there. */
  walkover: boolean;
  score1: number | null;
  score2: number | null;
  winner_registration_id: string | null;
  player1: TournamentPlayer | null;
  player2: TournamentPlayer | null;
};

/** One row of GET /api/tournaments. */
export type TournamentSummary = TournamentFacts & {
  approved: number;
  waitlist: number;
  joined: boolean;
  my_status: string | null;
  champion: string | null;
};

export type TournamentRegistration = TournamentPlayer & {
  checked_in: boolean;
  status: string;
};

/** GET /api/tournaments/:id → tournament. */
export type TournamentDetail = TournamentFacts & {
  station: string;
  match_minutes: number;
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
  /** Whether visitors can open the cup; the desk can look at one that is switched off. */
  on_site?: boolean;
  /** The match for third place, in a cup that has one. It stands beside the bracket. */
  third_place?: TournamentMatch | null;
  now_playing: TournamentMatch | null;
  up_next: TournamentMatch | null;
  champion: (CupPlayer & { partner: CupPlayer | null }) | null;
  you: {
    registration: {
      id: string;
      status: string;
      /** You; team_checked_in is everyone on your side. */
      checked_in: boolean;
      team_checked_in: boolean;
      complete: boolean;
      created_at: string;
    } | null;
    role: "captain" | "partner" | null;
    /** The other half of your team in a 2v2 cup. */
    partner: { status: "None" | "Looking" | "Invited" | "Accepted"; player: CupPlayer | null } | null;
    /** Teams that asked you to be their second player. */
    invitations: Array<CupPlayer & { registration_id: string }>;
    waitlist_position?: number | null;
    next_match?: TournamentMatch | null;
    journey?: { ended: boolean; champion: boolean; reached: string | null };
    can_register: boolean;
    waitlisted: boolean;
    can_choose_partner: boolean;
    can_check_in: boolean;
    check_in_note: string;
    can_withdraw: boolean;
  } | null;
};

/** "@ann", or "@ann & @ben" for a team. */
export function sideName(side: { username: string; partner?: { username: string } | null } | null | undefined): string {
  if (!side) return "To be decided";
  return side.partner ? `@${side.username} & @${side.partner.username}` : `@${side.username}`;
}

export type HallOfFameEntry = {
  id: string;
  title: string;
  game: string;
  month: string;
  username: string;
  avatar: string;
  partner: CupPlayer | null;
};

export type TournamentsResponse = {
  tournaments: TournamentSummary[];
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
  invitations: Array<CupPlayer & { registration_id: string; tournament_id: string; title: string }>;
  active: Array<{
    tournament_id: string;
    title: string;
    game: string;
    starts_at: string | null;
    status: string;
    needs_partner: boolean;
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
