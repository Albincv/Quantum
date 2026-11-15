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
  type TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS vouchers (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  cost INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'Open',
  created_at TEXT NOT NULL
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

CREATE TABLE IF NOT EXISTS promotions (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_bookings_lookup ON bookings(booking_date, hardware_id, status);
CREATE INDEX IF NOT EXISTS idx_bookings_user ON bookings(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_ledger_user ON loyalty_transactions(user_id);
CREATE INDEX IF NOT EXISTS idx_vouchers_user ON vouchers(user_id);
CREATE INDEX IF NOT EXISTS idx_promotions_active ON promotions(active, created_at);
