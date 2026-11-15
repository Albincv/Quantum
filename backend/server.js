const path = require('path');
const crypto = require('node:crypto');
const express = require('express');
const cors = require('cors');
const QRCode = require('qrcode');
const ExcelJS = require('exceljs');

const dbApi = require('./db');

const {
  db, seeded, fail, todayISO, nowStamp, publicUser, hashPassword, verifyPassword, TIERS, REWARDS,
  nid, nextMemberId, refreshStations, availability, priceBooking, createBooking, setBookingStatus, setGta6Approval, redeem,
  createSession, userFromToken, ticketText, physicalStations
} = dbApi;

const app = express();
const PORT = process.env.PORT || 4000;
const ROOT = path.join(__dirname, '..');
const attempts = new Map();

app.disable('x-powered-by');
app.use(cors());
app.use(express.json({ limit: '80kb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (req.path.startsWith('/api') || req.path === '/' || req.path === '/gta6' || req.path === '/launch' || req.path.endsWith('.html')) {
    res.setHeader('Cache-Control', 'no-store');
  }
  next();
});

function tokenFrom(req) {
  const header = req.headers.authorization || '';
  return header.startsWith('Bearer ') ? header.slice(7).trim() : '';
}

function requireUser(req, res, next) {
  const user = userFromToken(tokenFrom(req));
  if (!user) return res.status(401).json({ error: 'Sign in to continue.' });
  req.user = user;
  next();
}

function requireStaff(req, res, next) {
  requireUser(req, res, () => {
    if (req.user.role !== 'staff') return res.status(403).json({ error: 'Staff desk only.' });
    next();
  });
}

function limit(key, max = 20) {
  const now = Date.now();
  const row = attempts.get(key) || { n: 0, reset: now + 15 * 60 * 1000 };
  if (now > row.reset) {
    row.n = 0;
    row.reset = now + 15 * 60 * 1000;
  }
  row.n += 1;
  attempts.set(key, row);
  if (row.n > max) throw fail(429, 'Too many attempts. Wait a few minutes and try again.');
}

function clean(value, max) {
  return String(value || '').trim().slice(0, max);
}

function activeValue(value) {
  return value === false || value === 0 || value === '0' ? 0 : 1;
}

function promoCodeInput(input) {
  const rawCode = String(input.code || '').trim();
  const code = rawCode.toUpperCase();
  const discountType = clean(input.discount_type, 20);
  const discountValue = Number(input.discount_value);
  const maxUses = Number(input.max_uses);
  if (rawCode.length > 30 || !/^[A-Z0-9][A-Z0-9_-]{2,29}$/.test(code)) throw fail(400, 'Use 3–30 letters, numbers, dashes, or underscores for the code.');
  if (!['percentage', 'fixed'].includes(discountType)) throw fail(400, 'Choose a percentage or fixed-amount discount.');
  if (!Number.isInteger(discountValue) || discountValue < 1 || (discountType === 'percentage' && discountValue > 100)
    || (discountType === 'fixed' && discountValue > 100000)) {
    throw fail(400, discountType === 'percentage' ? 'Percentage must be from 1 to 100.' : 'Fixed discount must be from ₹1 to ₹100,000.');
  }
  if (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 1000000) throw fail(400, 'Maximum redemptions must be from 1 to 1,000,000.');
  return { code, discountType, discountValue, maxUses, active: activeValue(input.active) };
}

function promotionInput(input) {
  const title = clean(input.title, 80);
  const message = clean(input.message, 400);
  if (title.length < 2) throw fail(400, 'Enter a promotion headline.');
  if (message.length < 2) throw fail(400, 'Enter a message for members.');
  return { title, message, active: activeValue(input.active) };
}

function normPhone(value) {
  return String(value || '').replace(/[^\d+]/g, '');
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return value;
}

function freshUser(id) {
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
}

app.get('/api/health', (req, res) => {
  refreshStations();
  const counts = {
    members: db.prepare(`SELECT COUNT(*) AS n FROM users WHERE role = 'member'`).get().n,
    stations: physicalStations().length,
    open_reservations: db.prepare(`SELECT COUNT(*) AS n FROM bookings WHERE status IN ('Pending Approval', 'Confirmed', 'Checked-in')`).get().n
  };
  res.json({ status: 'online', service: 'Quantum Galaxy desk', today: todayISO(), seeded, counts });
});

app.get('/api/stations', (req, res) => {
  refreshStations();
  const stations = physicalStations().map(({ id, station_code, station_name, hardware_type, status, display_specs }) => ({
    id, station_code, station_name, hardware_type, status, display_specs
  }));
  res.json(stations);
});

app.get('/api/availability', (req, res) => {
  refreshStations();
  const date = validDate(req.query.date);
  if (!date) throw fail(400, 'Choose a date.');
  res.json(availability({
    date,
    hardwareId: req.query.hardware,
    durationMinutes: Number(req.query.duration_minutes || Number(req.query.duration || 2) * 60),
    channel: req.query.channel === 'gta6' ? 'gta6' : 'lounge'
  }));
});

app.post('/api/auth/register', (req, res) => {
  limit(`register:${req.ip}`);
  const name = clean(req.body.name, 80);
  const email = clean(req.body.email, 150).toLowerCase();
  const phone = normPhone(req.body.phone);
  const password = String(req.body.password || '');
  if (name.length < 2) throw fail(400, 'Enter your name.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw fail(400, 'Enter a valid email.');
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) throw fail(400, 'Enter a real phone number.');
  if (password.length < 8 || password.length > 72) throw fail(400, 'Use a password of at least 8 characters.');
  try {
    const id = nid('usr');
    db.prepare(`
      INSERT INTO users (
        id, name, email, phone, password_hash, role, membership_tier, loyalty_points, tier_points,
        member_id, total_visits, hours_played, lifetime_spending, created_at
      ) VALUES (?, ?, ?, ?, ?, 'member', 'Rookie', 0, 0, ?, 0, 0, 0, ?)
    `).run(id, name, email, phone, hashPassword(password), nextMemberId(), todayISO());
  } catch (error) {
    if (String(error.message).includes('UNIQUE')) throw fail(409, 'An account with that email or phone already exists.');
    throw error;
  }
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  res.status(201).json({ token: createSession(user.id), user: publicUser(user) });
});

app.post('/api/auth/login', (req, res) => {
  limit(`login:${req.ip}`);
  const raw = clean(req.body.identifier, 150);
  const email = raw.toLowerCase();
  const phone = normPhone(raw);
  const user = db.prepare('SELECT * FROM users WHERE lower(email) = ? OR phone = ? OR lower(member_id) = ?').get(email, phone, email);
  if (!user || !verifyPassword(String(req.body.password || ''), user.password_hash)) {
    throw fail(401, 'Those details do not match an account.');
  }
  res.json({ token: createSession(user.id), user: publicUser(user) });
});

app.post('/api/auth/logout', requireUser, (req, res) => {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(tokenFrom(req));
  res.json({ ok: true });
});

app.get('/api/me', requireUser, (req, res) => {
  const user = freshUser(req.user.id);
  const vouchers = db.prepare('SELECT id, label, cost, status, created_at FROM vouchers WHERE user_id = ? ORDER BY created_at DESC').all(user.id);
  const promotions = db.prepare(`
    SELECT id, title, message, updated_at FROM promotions
    WHERE active = 1 ORDER BY updated_at DESC LIMIT 10
  `).all();
  res.json({ user: publicUser(user), vouchers, tiers: TIERS, rewards: Object.values(REWARDS), promotions });
});

app.get('/api/me/qr', requireUser, async (req, res, next) => {
  try {
    const svg = await QRCode.toString(req.user.member_id, {
      type: 'svg',
      margin: 1,
      width: 168,
      color: { dark: '#1c1917', light: '#ffffff' }
    });
    res.type('image/svg+xml').send(svg);
  } catch (error) {
    next(error);
  }
});

app.get('/api/me/bookings/:id/qr', requireUser, async (req, res, next) => {
  try {
    const booking = db.prepare(`
      SELECT booking_reference FROM bookings
      WHERE id = ? AND user_id = ? AND status IN ('Pending Approval', 'Confirmed', 'Checked-in')
    `).get(req.params.id, req.user.id);
    if (!booking) throw fail(404, 'Active booking not found.');
    const svg = await QRCode.toString(booking.booking_reference, {
      type: 'svg',
      margin: 1,
      width: 216,
      color: { dark: '#111827', light: '#ffffff' }
    });
    res.type('image/svg+xml').send(svg);
  } catch (error) {
    next(error);
  }
});

app.get('/api/me/bookings', requireUser, (req, res) => {
  res.json(db.prepare('SELECT * FROM bookings WHERE user_id = ? ORDER BY booking_date DESC, start_time DESC').all(req.user.id));
});

app.get('/api/me/ledger', requireUser, (req, res) => {
  res.json(db.prepare('SELECT * FROM loyalty_transactions WHERE user_id = ? ORDER BY created_at DESC').all(req.user.id));
});

app.post('/api/bookings', requireUser, (req, res) => {
  const booking = createBooking(req.user, req.body || {});
  res.status(201).json({
    booking,
    user: publicUser(freshUser(req.user.id)),
    message: ticketText(booking),
    share_path: booking.channel === 'gta6' ? `/gta6?ticket=${booking.booking_reference}` : null
  });
});

app.post('/api/promo-codes/validate', requireUser, (req, res) => {
  const price = priceBooking(req.user, req.body || {});
  if (!price.promoId) throw fail(400, 'Enter a promo code.');
  res.json({
    code: price.promoCode,
    subtotal: price.subtotal,
    tier_discount: price.tierDiscount,
    promo_discount: price.promoDiscount,
    total_discount: price.discount,
    total: price.finalAmount
  });
});

app.post('/api/bookings/:id/cancel', requireUser, (req, res) => {
  const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(req.params.id);
  if (!booking || (booking.user_id !== req.user.id && req.user.role !== 'staff')) throw fail(404, 'Reservation not found.');
  if (!['Confirmed', 'Pending Approval'].includes(booking.status)) throw fail(400, 'Only an active reservation can be cancelled.');
  res.json({ booking: setBookingStatus(booking.id, 'Cancelled') });
});

app.post('/api/rewards/redeem', requireUser, (req, res) => {
  res.json(redeem(req.user.id, req.body.reward_id));
});

app.get('/api/admin/overview', requireStaff, (req, res) => {
  refreshStations();
  const date = validDate(req.query.date) || todayISO();
  const bookings = db.prepare('SELECT * FROM bookings WHERE booking_date = ? ORDER BY start_time, hardware_id').all(date);
  const active = bookings.filter((booking) => !['Cancelled', 'Rejected'].includes(booking.status));
  res.json({
    date,
    today: todayISO(),
    stats: {
      active: active.length,
      checked_in: active.filter((booking) => booking.status === 'Checked-in').length,
      revenue: active
        .filter((booking) => booking.status !== 'Pending Approval')
        .reduce((sum, booking) => sum + booking.final_amount, 0),
      members: db.prepare(`SELECT COUNT(*) AS n FROM users WHERE role = 'member'`).get().n
    },
    bookings,
    gta6_pending: db.prepare(`
      SELECT b.*, u.member_id, u.email
      FROM bookings b JOIN users u ON u.id = b.user_id
      WHERE b.channel = 'gta6' AND b.status = 'Pending Approval'
      ORDER BY b.booking_date, b.start_time
    `).all(),
    vouchers: db.prepare(`
      SELECT v.id, v.label, v.cost, v.status, v.created_at, u.name AS member_name, u.member_id
      FROM vouchers v JOIN users u ON u.id = v.user_id
      WHERE v.status = 'Open' ORDER BY v.created_at
    `).all(),
    promo_codes: db.prepare('SELECT * FROM promo_codes ORDER BY created_at DESC').all(),
    promotions: db.prepare('SELECT * FROM promotions ORDER BY updated_at DESC').all(),
    stations: physicalStations(),
    peripherals: db.prepare('SELECT * FROM peripherals ORDER BY serial_number').all(),
    cafe: db.prepare('SELECT * FROM cafe_items ORDER BY category, name').all().map((item) => ({
      ...item,
      low: item.stock_quantity <= item.reorder_threshold
    }))
  });
});

app.post('/api/admin/members/walkin', requireStaff, (req, res) => {
  const name = clean(req.body.name, 80);
  const phone = normPhone(req.body.phone);
  const email = clean(req.body.email, 150).toLowerCase();
  if (name.length < 2) throw fail(400, 'Enter the customer name.');
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) throw fail(400, 'Enter a real phone number.');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw fail(400, 'Enter a valid email or leave it blank.');
  if (db.prepare('SELECT 1 FROM users WHERE phone = ?').get(phone)) {
    throw fail(409, 'A customer with that phone number already exists. Search for their member ID instead.');
  }
  if (email && db.prepare('SELECT 1 FROM users WHERE lower(email) = ?').get(email)) {
    throw fail(409, 'A customer with that email already exists. Search for their member ID instead.');
  }
  const temporaryPassword = crypto.randomBytes(12).toString('hex');
  const memberEmail = email || `${digits}@walkin.quantumgalaxy.lounge`;
  const id = nid('usr');
  try {
    db.prepare(`
      INSERT INTO users (
        id, name, email, phone, password_hash, role, membership_tier, loyalty_points, tier_points,
        member_id, total_visits, hours_played, lifetime_spending, created_at
      ) VALUES (?, ?, ?, ?, ?, 'member', 'Rookie', 0, 0, ?, 0, 0, 0, ?)
    `).run(id, name, memberEmail, phone, hashPassword(temporaryPassword), nextMemberId(), todayISO());
  } catch (error) {
    if (String(error.message).includes('UNIQUE')) throw fail(409, 'A customer with those details already exists.');
    throw error;
  }
  res.status(201).json({
    member: publicUser(freshUser(id)),
    temporary_password: temporaryPassword
  });
});

app.post('/api/admin/walkin', requireStaff, (req, res) => {
  const name = clean(req.body.name, 80);
  const phone = normPhone(req.body.phone);
  if (name.length < 2) throw fail(400, 'Enter the guest name.');
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) throw fail(400, 'Enter a real phone number.');
  let member = db.prepare('SELECT * FROM users WHERE phone = ?').get(phone);
  let temporaryPassword = null;
  if (!member) {
    temporaryPassword = `Walk-${nid('pw').slice(-8)}`;
    const email = `${digits}@walkin.quantumgalaxy.lounge`;
    db.prepare(`
      INSERT INTO users (
        id, name, email, phone, password_hash, role, membership_tier, loyalty_points, tier_points,
        member_id, total_visits, hours_played, lifetime_spending, created_at
      ) VALUES (?, ?, ?, ?, ?, 'member', 'Rookie', 0, 0, ?, 0, 0, 0, ?)
    `).run(nid('usr'), name, email, phone, hashPassword(temporaryPassword), nextMemberId(), todayISO());
    member = db.prepare('SELECT * FROM users WHERE phone = ?').get(phone);
  }
  const booking = createBooking(member, {
    hardware_id: req.body.hardware_id,
    session_type: req.body.session_type || 'Single Player',
    booking_date: req.body.booking_date,
    start_time: req.body.start_time,
    duration_hours: Number(req.body.duration_hours || 1),
    channel: 'lounge'
  });
  const checked = setBookingStatus(booking.id, 'Checked-in');
  res.status(201).json({
    booking: checked,
    member: publicUser(freshUser(member.id)),
    temporary_password: temporaryPassword
  });
});

app.post('/api/admin/bookings/:id/status', requireStaff, (req, res) => {
  res.json({ booking: setBookingStatus(req.params.id, req.body.status) });
});

app.post('/api/admin/gta6/:id/approval', requireStaff, (req, res) => {
  res.json({ booking: setGta6Approval(req.params.id, req.body.decision) });
});

app.post('/api/admin/stations/:id/status', requireStaff, (req, res) => {
  const status = req.body.status;
  if (!['Available', 'Cleaning', 'Maintenance'].includes(status)) throw fail(400, 'Unknown station status.');
  const station = db.prepare('SELECT * FROM stations WHERE id = ?').get(req.params.id);
  if (!station) throw fail(404, 'Station not found.');
  if (['Cleaning', 'Maintenance'].includes(status) && ['Reserved', 'In-Session'].includes(station.status)) {
    throw fail(409, 'A reserved or active setup cannot be taken offline.');
  }
  const cleaned = status === 'Cleaning' ? nowStamp() : station.last_cleaned;
  db.prepare('UPDATE stations SET status = ?, last_cleaned = ?, active_booking_ref = NULL WHERE id = ?').run(status, cleaned, station.id);
  if (status === 'Available') refreshStations();
  res.json(db.prepare('SELECT * FROM stations WHERE id = ?').get(station.id));
});

app.post('/api/admin/peripherals/:id', requireStaff, (req, res) => {
  const item = db.prepare('SELECT * FROM peripherals WHERE id = ?').get(req.params.id);
  if (!item) throw fail(404, 'Peripheral not found.');
  const battery = Number(req.body.battery_pct);
  const condition = clean(req.body.condition, 40);
  if (!Number.isInteger(battery) || battery < 0 || battery > 100) throw fail(400, 'Battery must be 0 to 100.');
  if (!['Flawless', 'Good', 'Needs Charging', 'Drift / Needs Repair'].includes(condition)) throw fail(400, 'Unknown condition.');
  db.prepare('UPDATE peripherals SET battery_pct = ?, condition = ? WHERE id = ?').run(battery, condition, item.id);
  res.json(db.prepare('SELECT * FROM peripherals WHERE id = ?').get(item.id));
});

app.post('/api/admin/cafe/:id/sell', requireStaff, (req, res) => {
  const quantity = Number(req.body.quantity || 1);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) throw fail(400, 'Sell between 1 and 20.');
  const item = db.prepare('SELECT * FROM cafe_items WHERE id = ?').get(req.params.id);
  if (!item) throw fail(404, 'Item not found.');
  if (item.stock_quantity < quantity) throw fail(400, `Only ${item.stock_quantity} left.`);
  db.prepare('UPDATE cafe_items SET stock_quantity = stock_quantity - ?, sold_count = sold_count + ? WHERE id = ?').run(quantity, quantity, item.id);
  db.prepare(`
    INSERT INTO cafe_orders (id, user_id, item_id, quantity, unit_price, total_amount, created_at)
    VALUES (?, NULL, ?, ?, ?, ?, ?)
  `).run(nid('ord'), item.id, quantity, item.selling_price, item.selling_price * quantity, nowStamp());
  const updated = db.prepare('SELECT * FROM cafe_items WHERE id = ?').get(item.id);
  res.json({ ...updated, low: updated.stock_quantity <= updated.reorder_threshold });
});

app.post('/api/admin/cafe/:id/restock', requireStaff, (req, res) => {
  const quantity = Number(req.body.quantity || 10);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 200) throw fail(400, 'Restock between 1 and 200.');
  const item = db.prepare('SELECT * FROM cafe_items WHERE id = ?').get(req.params.id);
  if (!item) throw fail(404, 'Item not found.');
  db.prepare('UPDATE cafe_items SET stock_quantity = stock_quantity + ? WHERE id = ?').run(quantity, item.id);
  const updated = db.prepare('SELECT * FROM cafe_items WHERE id = ?').get(item.id);
  res.json({ ...updated, low: updated.stock_quantity <= updated.reorder_threshold });
});

app.post('/api/admin/cafe/restock-all', requireStaff, (req, res) => {
  db.prepare('UPDATE cafe_items SET stock_quantity = stock_quantity + 10').run();
  res.json({ ok: true });
});

app.post('/api/admin/scan', requireStaff, (req, res) => {
  const raw = clean(req.body.query, 80);
  const query = raw.toLowerCase();
  const phone = normPhone(raw);
  const ticketBooking = db.prepare(`
    SELECT * FROM bookings
    WHERE lower(booking_reference) = ? AND status IN ('Pending Approval', 'Confirmed', 'Checked-in')
  `).get(query);
  const member = ticketBooking
    ? db.prepare('SELECT * FROM users WHERE id = ?').get(ticketBooking.user_id)
    : db.prepare(`
      SELECT * FROM users
      WHERE lower(member_id) = ? OR phone = ?
    `).get(query, phone);
  if (!member) throw fail(404, 'No member matches that pass.');
  const today = todayISO();
  const reservation = ticketBooking || db.prepare(`
    SELECT * FROM bookings
    WHERE user_id = ? AND booking_date = ? AND status IN ('Confirmed', 'Checked-in')
    ORDER BY start_time LIMIT 1
  `).get(member.id, today) || null;
  const vouchers = db.prepare(`SELECT id, label, cost, status, created_at FROM vouchers WHERE user_id = ? AND status = 'Open'`).all(member.id);
  res.json({ member: publicUser(member), reservation, vouchers });
});

app.get('/api/admin/export.xlsx', requireStaff, async (req, res, next) => {
  try {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Quantum Galaxy';
    workbook.created = new Date();
    const sheets = [
      {
        name: 'Users',
        columns: [
          ['Account ID', 'id'], ['Member ID', 'member_id'], ['Name', 'name'], ['Email', 'email'], ['Phone', 'phone'],
          ['Role', 'role'], ['Membership tier', 'membership_tier'], ['Loyalty points', 'loyalty_points'],
          ['Lifetime XP', 'tier_points'], ['Sessions completed', 'total_visits'], ['Hours played', 'hours_played'],
          ['Lifetime spending', 'lifetime_spending'], ['Created at', 'created_at']
        ],
        rows: db.prepare(`
          SELECT id, member_id, name, email, phone, role, membership_tier, loyalty_points, tier_points,
            total_visits, hours_played, lifetime_spending, created_at
          FROM users ORDER BY created_at
        `).all()
      },
      {
        name: 'Bookings',
        columns: [
          ['Booking ID', 'id'], ['Account ID', 'user_id'], ['Station ID', 'station_id'], ['Hardware ID', 'hardware_id'],
          ['Reference', 'booking_reference'], ['Member ID', 'member_id'], ['Customer', 'customer_name'],
          ['Phone', 'customer_phone'], ['Service', 'hardware_name'], ['Session', 'session_type'],
          ['Date', 'booking_date'], ['Start time', 'start_time'], ['Duration hours', 'duration_hours'],
          ['Status', 'status'], ['Channel', 'channel'], ['Subtotal', 'subtotal'],
          ['Discount', 'discount_applied'], ['Promo code', 'promo_code'], ['Promo discount', 'promo_discount'],
          ['Final amount', 'final_amount'],
          ['Points earned', 'points_earned'], ['Points awarded', 'points_awarded'], ['Created at', 'created_at']
        ],
        rows: db.prepare(`
          SELECT b.id, b.user_id, b.station_id, b.hardware_id, b.booking_reference, u.member_id, b.customer_name, b.customer_phone, b.hardware_name,
            b.session_type, b.booking_date, b.start_time, b.duration_hours, b.status, b.channel,
            b.subtotal, b.discount_applied, b.promo_code, b.promo_discount,
            b.final_amount, b.points_earned, b.points_awarded, b.created_at
          FROM bookings b JOIN users u ON u.id = b.user_id
          ORDER BY b.booking_date, b.start_time
        `).all()
      },
      {
        name: 'Points ledger',
        columns: [
          ['Transaction ID', 'id'], ['Account ID', 'user_id'], ['Member ID', 'member_id'], ['Customer', 'name'], ['Phone', 'phone'],
          ['Booking ID', 'booking_id'],
          ['Booking reference', 'booking_reference'], ['Points', 'points'], ['Type', 'type'],
          ['Reason', 'reason'], ['Created at', 'created_at']
        ],
        rows: db.prepare(`
          SELECT l.id, l.user_id, u.member_id, u.name, u.phone, l.booking_id, b.booking_reference,
            l.points, l.type, l.reason, l.created_at
          FROM loyalty_transactions l JOIN users u ON u.id = l.user_id
          LEFT JOIN bookings b ON b.id = l.booking_id
          ORDER BY l.created_at
        `).all()
      },
      {
        name: 'Vouchers',
        columns: [
          ['Voucher ID', 'id'], ['Account ID', 'user_id'], ['Member ID', 'member_id'], ['Customer', 'name'], ['Phone', 'phone'],
          ['Voucher', 'label'], ['Cost', 'cost'], ['Status', 'status'], ['Created at', 'created_at']
        ],
        rows: db.prepare(`
          SELECT v.id, v.user_id, u.member_id, u.name, u.phone, v.label, v.cost, v.status, v.created_at
          FROM vouchers v JOIN users u ON u.id = v.user_id ORDER BY v.created_at
        `).all()
      }
    ];
    for (const definition of sheets) {
      const sheet = workbook.addWorksheet(definition.name);
      sheet.columns = definition.columns.map(([header, key]) => ({ header, key, width: Math.max(16, header.length + 2) }));
      sheet.addRows(definition.rows);
      sheet.getRow(1).font = { bold: true };
      sheet.views = [{ state: 'frozen', ySplit: 1 }];
      sheet.autoFilter = { from: 'A1', to: `${sheet.getColumn(definition.columns.length).letter}1` };
    }
    const file = await workbook.xlsx.writeBuffer();
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="quantum-galaxy-${todayISO()}.xlsx"`);
    res.send(Buffer.from(file));
  } catch (error) {
    next(error);
  }
});

app.post('/api/admin/members/:id/bonus', requireStaff, (req, res) => {
  const points = Number(req.body.points || 50);
  if (!Number.isInteger(points) || points < 1 || points > 200) throw fail(400, 'Bonus must be 1 to 200 points.');
  const member = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!member) throw fail(404, 'Member not found.');
  const tierPoints = member.tier_points + points;
  const tierName = tierPoints >= 1000 ? 'Galaxy Legend' : tierPoints >= 500 ? 'Elite' : tierPoints >= 200 ? 'Gamer' : 'Rookie';
  db.prepare('UPDATE users SET loyalty_points = loyalty_points + ?, tier_points = ?, membership_tier = ? WHERE id = ?').run(
    points, tierPoints, tierName, member.id
  );
  db.prepare(`
    INSERT INTO loyalty_transactions (id, user_id, booking_id, points, type, reason, created_at)
    VALUES (?, ?, NULL, ?, 'bonus', ?, ?)
  `).run(nid('tx'), member.id, points, clean(req.body.reason, 120) || 'Desk bonus', nowStamp());
  res.json({ user: publicUser(freshUser(member.id)) });
});

app.post('/api/admin/promo-codes', requireStaff, (req, res) => {
  const promo = promoCodeInput(req.body || {});
  const id = nid('promo');
  const timestamp = nowStamp();
  try {
    db.prepare(`
      INSERT INTO promo_codes (id, code, discount_type, discount_value, max_uses, active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, promo.code, promo.discountType, promo.discountValue, promo.maxUses, promo.active, timestamp, timestamp);
  } catch (error) {
    if (String(error.message).includes('UNIQUE')) throw fail(409, 'That promo code already exists.');
    throw error;
  }
  res.status(201).json({ promo_code: db.prepare('SELECT * FROM promo_codes WHERE id = ?').get(id) });
});

app.post('/api/admin/promo-codes/:id', requireStaff, (req, res) => {
  const existing = db.prepare('SELECT * FROM promo_codes WHERE id = ?').get(req.params.id);
  if (!existing) throw fail(404, 'Promo code not found.');
  const promo = promoCodeInput(req.body || {});
  if (promo.maxUses < existing.uses_count) throw fail(400, 'Maximum redemptions cannot be lower than uses already recorded.');
  try {
    db.prepare(`
      UPDATE promo_codes
      SET code = ?, discount_type = ?, discount_value = ?, max_uses = ?, active = ?, updated_at = ?
      WHERE id = ?
    `).run(promo.code, promo.discountType, promo.discountValue, promo.maxUses, promo.active, nowStamp(), existing.id);
  } catch (error) {
    if (String(error.message).includes('UNIQUE')) throw fail(409, 'That promo code already exists.');
    throw error;
  }
  res.json({ promo_code: db.prepare('SELECT * FROM promo_codes WHERE id = ?').get(existing.id) });
});

app.delete('/api/admin/promo-codes/:id', requireStaff, (req, res) => {
  const result = db.prepare('DELETE FROM promo_codes WHERE id = ?').run(req.params.id);
  if (!result.changes) throw fail(404, 'Promo code not found.');
  res.json({ ok: true });
});

app.post('/api/admin/promotions', requireStaff, (req, res) => {
  const promotion = promotionInput(req.body || {});
  const id = nid('news');
  const timestamp = nowStamp();
  db.prepare(`
    INSERT INTO promotions (id, title, message, active, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, promotion.title, promotion.message, promotion.active, timestamp, timestamp);
  res.status(201).json({ promotion: db.prepare('SELECT * FROM promotions WHERE id = ?').get(id) });
});

app.post('/api/admin/promotions/:id', requireStaff, (req, res) => {
  const existing = db.prepare('SELECT * FROM promotions WHERE id = ?').get(req.params.id);
  if (!existing) throw fail(404, 'Promotion not found.');
  const promotion = promotionInput(req.body || {});
  db.prepare(`
    UPDATE promotions SET title = ?, message = ?, active = ?, updated_at = ? WHERE id = ?
  `).run(promotion.title, promotion.message, promotion.active, nowStamp(), existing.id);
  res.json({ promotion: db.prepare('SELECT * FROM promotions WHERE id = ?').get(existing.id) });
});

app.delete('/api/admin/promotions/:id', requireStaff, (req, res) => {
  const result = db.prepare('DELETE FROM promotions WHERE id = ?').run(req.params.id);
  if (!result.changes) throw fail(404, 'Promotion not found.');
  res.json({ ok: true });
});

app.post('/api/admin/vouchers/:id/use', requireStaff, (req, res) => {
  const voucher = db.prepare(`SELECT * FROM vouchers WHERE id = ? AND status = 'Open'`).get(req.params.id);
  if (!voucher) throw fail(404, 'Open voucher not found.');
  db.prepare(`UPDATE vouchers SET status = 'Used' WHERE id = ?`).run(voucher.id);
  res.json(db.prepare('SELECT id, label, cost, status, created_at FROM vouchers WHERE id = ?').get(voucher.id));
});

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Not found.' });
});

app.get('/gta6', (req, res) => {
  res.sendFile(path.join(ROOT, 'gta6.html'));
});

app.use('/backend', (req, res) => {
  res.status(404).json({ error: 'Not found.' });
});

app.use(express.static(ROOT, { index: 'index.html', extensions: ['html'] }));

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid request body.' });
  const status = error.status || 500;
  if (status === 500) console.error(error);
  res.status(status).json({ error: status === 500 ? 'Something went wrong at the desk.' : error.message });
});

if (require.main === module) {
  const server = app.listen(PORT, () => {
    console.log(`Quantum Galaxy desk  http://localhost:${PORT}`);
    console.log(`GTA VI pre-booking  http://localhost:${PORT}/gta6`);
    if (seeded) console.log('Seeded a fresh lounge database.');
  });
  server.on('error', (error) => {
    console.error(error.message);
    process.exit(1);
  });
}

module.exports = app;
