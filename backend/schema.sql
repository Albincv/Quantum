PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member',
  membership_tier TEXT NOT NULL DEFAULT 'Rookie',
  loyalty_points INTEGER NOT NULL DEFAULT 0,
  tier_points INTEGER NOT NULL DEFAULT 0,
  member_id TEXT NOT NULL UNIQUE,
  username TEXT,
  avatar TEXT NOT NULL DEFAULT 'knight',
  total_visits INTEGER NOT NULL DEFAULT 0,
  hours_played REAL NOT NULL DEFAULT 0,
  lifetime_spending INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS stations (
  id TEXT PRIMARY KEY,
  station_code TEXT NOT NULL UNIQUE,
  station_name TEXT NOT NULL,
  hardware_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Available',
  display_specs TEXT NOT NULL,
  assigned_controllers INTEGER NOT NULL DEFAULT 2,
  active_booking_ref TEXT,
  notes TEXT,
  last_cleaned TEXT
);

CREATE TABLE IF NOT EXISTS peripherals (
  id TEXT PRIMARY KEY,
  serial_number TEXT NOT NULL UNIQUE,
  item_type TEXT NOT NULL,
  condition TEXT NOT NULL,
  battery_pct INTEGER NOT NULL,
  location TEXT NOT NULL,
  assigned_station_id TEXT REFERENCES stations(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS cafe_items (
  id TEXT PRIMARY KEY,
  sku TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  stock_quantity INTEGER NOT NULL,
  reorder_threshold INTEGER NOT NULL,
  cost_price INTEGER NOT NULL,
  selling_price INTEGER NOT NULL,
  sold_count INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS cafe_orders (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  item_id TEXT NOT NULL REFERENCES cafe_items(id),
  quantity INTEGER NOT NULL,
  unit_price INTEGER NOT NULL,
  total_amount INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS games (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  publisher TEXT NOT NULL,
  genre TEXT NOT NULL,
  category TEXT NOT NULL,
  blurb TEXT NOT NULL,
  tone TEXT NOT NULL,
  sort_order INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  station_id TEXT REFERENCES stations(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  hardware_id TEXT NOT NULL,
  hardware_name TEXT NOT NULL,
  session_type TEXT NOT NULL,
  vr_turns INTEGER NOT NULL DEFAULT 0,
  vr_amount INTEGER NOT NULL DEFAULT 0,
  booking_date TEXT NOT NULL,
  start_time TEXT NOT NULL,
  duration_hours REAL NOT NULL,
  status TEXT NOT NULL,
  booking_reference TEXT NOT NULL UNIQUE,
  channel TEXT NOT NULL DEFAULT 'lounge',
  subtotal INTEGER NOT NULL,
  discount_applied INTEGER NOT NULL,
  promo_code TEXT,
  promo_discount INTEGER NOT NULL DEFAULT 0,
  tier_discount INTEGER NOT NULL DEFAULT 0,
  bonus_hours INTEGER NOT NULL DEFAULT 0,
  monthly_hour INTEGER NOT NULL DEFAULT 0,
  monthly_discount INTEGER NOT NULL DEFAULT 0,
  voucher_id TEXT,
  voucher_discount INTEGER NOT NULL DEFAULT 0,
  final_amount INTEGER NOT NULL,
  points_earned INTEGER NOT NULL,
  points_awarded INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS loyalty_transactions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  booking_id TEXT REFERENCES bookings(id) ON DELETE SET NULL,
  points INTEGER NOT NULL,
  xp_delta INTEGER NOT NULL DEFAULT 0,
  actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  type TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS loyalty_rewards (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  cost INTEGER NOT NULL CHECK (cost > 0),
  details TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'desk',
  value INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS vouchers (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reward_id TEXT REFERENCES loyalty_rewards(id) ON DELETE SET NULL,
  label TEXT NOT NULL,
  cost INTEGER NOT NULL,
  kind TEXT NOT NULL DEFAULT 'desk',
  value INTEGER NOT NULL DEFAULT 0,
  booking_id TEXT,
  status TEXT NOT NULL DEFAULT 'Open',
  code TEXT UNIQUE,
  expires_at TEXT,
  used_at TEXT,
  used_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reward_claims (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reward_id TEXT NOT NULL REFERENCES loyalty_rewards(id) ON DELETE RESTRICT,
  voucher_id TEXT REFERENCES vouchers(id) ON DELETE SET NULL,
  claimed_at TEXT NOT NULL,
  PRIMARY KEY (user_id, reward_id)
);

CREATE TABLE IF NOT EXISTS promo_codes (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL COLLATE NOCASE UNIQUE,
  discount_type TEXT NOT NULL CHECK (discount_type IN ('percentage', 'fixed')),
  discount_value INTEGER NOT NULL CHECK (discount_value > 0),
  max_uses INTEGER NOT NULL CHECK (max_uses > 0),
  uses_count INTEGER NOT NULL DEFAULT 0 CHECK (uses_count >= 0),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tournaments (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  game TEXT NOT NULL,
  format TEXT NOT NULL,
  starts_at TEXT NOT NULL,
  entry_fee INTEGER NOT NULL DEFAULT 0,
  prize TEXT NOT NULL,
  capacity INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'Open',
  accent TEXT NOT NULL DEFAULT '#b39aff',
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS tournament_entries (
  tournament_id TEXT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (tournament_id, user_id)
);

CREATE TABLE IF NOT EXISTS tournament_registrations (
  id TEXT PRIMARY KEY,
  tournament_id TEXT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'Pending'
    CHECK (status IN ('Pending', 'Approved', 'Waitlist', 'Rejected', 'Withdrawn', 'NoShow')),
  seed INTEGER,
  checked_in INTEGER NOT NULL DEFAULT 0 CHECK (checked_in IN (0, 1)),
  created_at TEXT NOT NULL,
  approved_at TEXT,
  withdrawn_at TEXT,
  UNIQUE (tournament_id, user_id)
);

CREATE TABLE IF NOT EXISTS tournament_matches (
  id TEXT PRIMARY KEY,
  tournament_id TEXT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  round_no INTEGER NOT NULL,
  round_label TEXT NOT NULL,
  match_no INTEGER NOT NULL,
  player1_registration_id TEXT REFERENCES tournament_registrations(id) ON DELETE SET NULL,
  player2_registration_id TEXT REFERENCES tournament_registrations(id) ON DELETE SET NULL,
  winner_registration_id TEXT REFERENCES tournament_registrations(id) ON DELETE SET NULL,
  score1 INTEGER,
  score2 INTEGER,
  status TEXT NOT NULL DEFAULT 'Scheduled'
    CHECK (status IN ('Scheduled', 'Live', 'Completed', 'Bye')),
  scheduled_at TEXT,
  station TEXT NOT NULL DEFAULT 'PS5-01',
  started_at TEXT,
  completed_at TEXT,
  UNIQUE (tournament_id, round_no, match_no)
);

CREATE TABLE IF NOT EXISTS tournament_results (
  tournament_id TEXT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  placement INTEGER NOT NULL,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  champion INTEGER NOT NULL DEFAULT 0 CHECK (champion IN (0, 1)),
  created_at TEXT NOT NULL,
  PRIMARY KEY (tournament_id, user_id)
);

CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS promotions (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS referrals (
  id TEXT PRIMARY KEY,
  referrer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  referred_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Qualified')),
  booking_id TEXT REFERENCES bookings(id) ON DELETE SET NULL,
  qualified_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS referral_coupons (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  milestone INTEGER NOT NULL,
  label TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Reserved', 'Used', 'Expired')),
  booking_id TEXT REFERENCES bookings(id) ON DELETE SET NULL,
  expires_at TEXT,
  created_at TEXT NOT NULL,
  used_at TEXT,
  UNIQUE (user_id, milestone)
);

CREATE TABLE IF NOT EXISTS waitlist (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  booking_date TEXT NOT NULL,
  hardware_id TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL,
  start_time TEXT,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'Waiting' CHECK (status IN ('Waiting', 'Offered', 'Booked', 'Expired', 'Cancelled')),
  offered_at TEXT,
  expires_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  booking_id TEXT REFERENCES bookings(id) ON DELETE SET NULL,
  channel TEXT NOT NULL DEFAULT 'whatsapp',
  template TEXT NOT NULL,
  phone TEXT,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Queued' CHECK (status IN ('Queued', 'Sent', 'Cancelled')),
  created_at TEXT NOT NULL,
  sent_at TEXT,
  sent_by TEXT REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_bookings_lookup ON bookings(booking_date, hardware_id, status);
CREATE INDEX IF NOT EXISTS idx_bookings_user ON bookings(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_ledger_user ON loyalty_transactions(user_id);
CREATE INDEX IF NOT EXISTS idx_vouchers_user ON vouchers(user_id);
CREATE INDEX IF NOT EXISTS idx_reward_claims_voucher ON reward_claims(voucher_id);
CREATE INDEX IF NOT EXISTS idx_promotions_active ON promotions(active, created_at);
CREATE INDEX IF NOT EXISTS idx_tournament_entries_user ON tournament_entries(user_id);
CREATE INDEX IF NOT EXISTS idx_tournament_regs_order ON tournament_registrations(tournament_id, status, created_at);
CREATE INDEX IF NOT EXISTS idx_tournament_regs_user ON tournament_registrations(user_id);
CREATE INDEX IF NOT EXISTS idx_tournament_matches_order ON tournament_matches(tournament_id, round_no, match_no);
CREATE INDEX IF NOT EXISTS idx_tournament_results_user ON tournament_results(user_id, champion);
CREATE INDEX IF NOT EXISTS idx_referrals_referrer ON referrals(referrer_id, status);
CREATE INDEX IF NOT EXISTS idx_referral_coupons_user ON referral_coupons(user_id, status);
CREATE INDEX IF NOT EXISTS idx_waitlist_slot ON waitlist(booking_date, hardware_id, status);
CREATE INDEX IF NOT EXISTS idx_waitlist_user ON waitlist(user_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_waitlist_active ON waitlist(user_id, booking_date, hardware_id)
  WHERE status IN ('Waiting', 'Offered');
CREATE INDEX IF NOT EXISTS idx_notifications_status ON notifications(status, created_at);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_notifications_booking ON notifications(booking_id, template);
