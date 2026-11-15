const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const { DatabaseSync } = require('node:sqlite');

const ZONE = 'Asia/Kolkata';
const GTA6_EVENT_DATE = '2026-11-19';

const HARDWARE = {
  ps5: {
    id: 'ps5',
    name: 'PlayStation 5 Suite',
    art: 'ps5',
    summary: 'One PlayStation 5 setup, booked by the hour for one to four players.',
    specs: ['One PS5 console', 'One screen', '1–4 players']
  },
  vr: {
    id: 'vr',
    name: 'VR Holodeck',
    art: 'vr',
    summary: 'One VR setup, booked in 20-minute sessions.',
    specs: ['One VR setup', '20-minute sessions', '₹100 per 20 minutes']
  }
};

const PRICING = {
  ps5PerHourByPlayers: { 1: 200, 2: 300, 3: 360, 4: 400 },
  gta6PerHour: 250,
  vrPer20Minutes: 100
};

const TIERS = [
  { name: 'Rookie', min: 0, discount: 0, next: 'Gamer', target: 200, perks: ['Standard booking rates', '10 XP per completed hour', 'Digital membership pass'] },
  { name: 'Gamer', min: 200, discount: 0.05, next: 'Elite', target: 500, perks: ['5% off PS5 and VR bookings', '50 XP every fifth completed visit', 'Redeem points for rewards'] },
  { name: 'Elite', min: 500, discount: 0.1, next: 'Galaxy Legend', target: 1000, perks: ['10% off PS5 and VR bookings', 'Member progress and achievements', 'Redeem points for rewards'] },
  { name: 'Galaxy Legend', min: 1000, discount: 0.15, next: null, target: null, perks: ['15% off PS5 and VR bookings', 'Top membership tier', 'Redeem points for rewards'] }
];

const REWARDS = {
  credit50: { id: 'credit50', cost: 100, label: '₹50 suite credit' },
  hour: { id: 'hour', cost: 250, label: '1 free hour pass' },
  vip: { id: 'vip', cost: 500, label: 'VIP day pass' },
  legend: { id: 'legend', cost: 1000, label: 'Galaxy Legend status pass' }
};

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function part(date, type) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(date).find((item) => item.type === type).value;
}

function todayISO(date = new Date()) {
  const value = `${part(date, 'year')}-${part(date, 'month')}-${part(date, 'day')}`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Could not format lounge date');
  return value;
}

function nowStamp(date = new Date()) {
  let hour = Number(part(date, 'hour'));
  if (hour === 24) hour = 0;
  return `${todayISO(date)} ${String(hour).padStart(2, '0')}:${part(date, 'minute')}`;
}

function nowMinutes(date = new Date()) {
  let hour = Number(part(date, 'hour'));
  if (hour === 24) hour = 0;
  return hour * 60 + Number(part(date, 'minute'));
}

function shiftDate(days, from = todayISO()) {
  const [year, month, day] = from.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function toMinutes(hhmm) {
  const [hour, minute] = String(hhmm).split(':').map(Number);
  return hour * 60 + minute;
}

function overlaps(startA, durationA, startB, durationB) {
  const a = toMinutes(startA);
  const b = toMinutes(startB);
  return a < b + durationB * 60 && b < a + durationA * 60;
}

function validISODate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function gta6BlockedReason(date, start, durationMinutes) {
  if (date === GTA6_EVENT_DATE) {
    if (overlaps(start, durationMinutes / 60, '10:00', 3)
      || overlaps(start, durationMinutes / 60, '17:00', 2)) return 'Booked';
  }
  if (overlaps(start, durationMinutes / 60, '13:00', 2)) return 'Break';
  return '';
}

function hardwareOfStation(station) {
  if (station.hardware_type.startsWith('PS5')) return 'ps5';
  if (station.hardware_type.startsWith('VR')) return 'vr';
  if (station.hardware_type.startsWith('SIM')) return 'sim';
  return null;
}

function computeTier(points) {
  if (points >= 1000) return 'Galaxy Legend';
  if (points >= 500) return 'Elite';
  if (points >= 200) return 'Gamer';
  return 'Rookie';
}

function tierRate(name) {
  return (TIERS.find((tier) => tier.name === name) || TIERS[0]).discount;
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 32).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, hash] = String(stored || '').split(':');
  if (!salt || !hash) return false;
  const actual = crypto.scryptSync(password, salt, 32);
  const expected = Buffer.from(hash, 'hex');
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

function nid(prefix) {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function publicUser(row) {
  if (!row) return null;
  const user = { ...row };
  delete user.password_hash;
  return user;
}

const dataDir = path.join(__dirname, 'data');
fs.mkdirSync(dataDir, { recursive: true });
const db = new DatabaseSync(path.join(dataDir, 'lounge.db'));
db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');
db.exec(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'));

function allowStaffAccountsWithoutPhone() {
  const phone = db.prepare('PRAGMA table_info(users)').all().find((column) => column.name === 'phone');
  if (!phone || !phone.notnull) return;

  db.exec('PRAGMA foreign_keys = OFF');
  try {
    db.exec(`
      BEGIN;
      CREATE TABLE users_migrated (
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
      INSERT INTO users_migrated SELECT * FROM users;
      DROP TABLE users;
      ALTER TABLE users_migrated RENAME TO users;
      COMMIT;
    `);
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch (rollbackError) { /* transaction already closed */ }
    throw error;
  } finally {
    db.exec('PRAGMA foreign_keys = ON');
  }

  const violations = db.prepare('PRAGMA foreign_key_check').all();
  if (violations.length) throw new Error('User account migration left invalid database references.');
}

allowStaffAccountsWithoutPhone();

function ensureColumn(table, column, definition) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!columns.some((entry) => entry.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

ensureColumn('bookings', 'promo_code', 'TEXT');
ensureColumn('bookings', 'promo_discount', 'INTEGER NOT NULL DEFAULT 0');

function physicalStations() {
  const seen = new Set();
  return db.prepare('SELECT * FROM stations ORDER BY station_code').all().filter((station) => {
    const hardwareId = hardwareOfStation(station);
    if (hardwareId !== 'ps5' && hardwareId !== 'vr') return false;
    if (seen.has(hardwareId)) return false;
    seen.add(hardwareId);
    return true;
  });
}

function bookableStations(hardwareId) {
  return physicalStations().filter((station) => (
    hardwareOfStation(station) === hardwareId
    && station.status !== 'Maintenance'
    && station.status !== 'Cleaning'
  ));
}

function slotStarts(durationMinutes, hardwareId, channel = 'lounge') {
  const starts = [];
  const stepMinutes = hardwareId === 'vr' ? 20 : 60;
  const openingMinute = channel === 'gta6' ? 10 * 60 : 16 * 60;
  for (let minute = openingMinute; minute + durationMinutes <= 24 * 60; minute += stepMinutes) {
    starts.push(`${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`);
  }
  return starts;
}

function refreshStations() {
  const today = todayISO();
  const now = nowMinutes();
  const stations = physicalStations();
  const update = db.prepare('UPDATE stations SET status = ?, active_booking_ref = ? WHERE id = ?');
  for (const station of stations) {
    if (station.status === 'Maintenance' || station.status === 'Cleaning') continue;
    const live = db.prepare(`
      SELECT * FROM bookings
      WHERE hardware_id = ? AND booking_date = ? AND status IN ('Pending Approval', 'Confirmed', 'Checked-in')
    `).all(hardwareOfStation(station), today).find((booking) => {
      const start = toMinutes(booking.start_time);
      return now >= start && now < start + booking.duration_hours * 60;
    });
    if (!live) update.run('Available', null, station.id);
    else update.run(live.status === 'Checked-in' ? 'In-Session' : 'Reserved', live.booking_reference, station.id);
  }
}

function validDurationMinutes(hardwareId, durationMinutes, channel = 'lounge') {
  if (!Number.isInteger(durationMinutes)) return false;
  if (hardwareId === 'ps5') {
    const maxMinutes = channel === 'gta6' ? 540 : 480;
    return durationMinutes >= 60 && durationMinutes <= maxMinutes && durationMinutes % 60 === 0;
  }
  if (hardwareId === 'vr') return durationMinutes >= 20 && durationMinutes <= 240 && durationMinutes % 20 === 0;
  return false;
}

function availability({ date, hardwareId, durationMinutes, channel }) {
  if (!HARDWARE[hardwareId]) throw fail(400, 'Choose a suite.');
  const minutes = Number(durationMinutes);
  const lane = channel === 'gta6' ? 'gta6' : 'lounge';
  if (!validDurationMinutes(hardwareId, minutes, lane)) throw fail(400, 'Choose a valid session length.');
  if (!validISODate(date)) throw fail(400, 'Choose a valid date.');
  if (lane === 'gta6' && hardwareId !== 'ps5') throw fail(400, 'GTA VI pre-booking is for the PS5 setup.');
  const today = todayISO();
  if (lane === 'gta6' && date < (today > GTA6_EVENT_DATE ? today : GTA6_EVENT_DATE)) {
    throw fail(400, 'GTA VI dates start on 19 November 2026.');
  }
  if (lane === 'gta6' && date > shiftDate(180)) throw fail(400, 'GTA VI reservations open 180 days ahead.');
  const stations = bookableStations(hardwareId);
  const bookings = db.prepare(`
    SELECT * FROM bookings
    WHERE booking_date = ? AND hardware_id = ? AND status IN ('Pending Approval', 'Confirmed', 'Checked-in')
  `).all(date, hardwareId);
  const now = nowMinutes();
  const slots = slotStarts(minutes, hardwareId, lane).filter((time) => {
    if (date < today) return false;
    if (date === today && toMinutes(time) + minutes <= now) return false;
    return true;
  }).map((time) => {
    const blockedReason = lane === 'gta6' ? gta6BlockedReason(date, time, minutes) : '';
    const reserved = bookings.some((booking) => (
      overlaps(time, minutes / 60, booking.start_time, booking.duration_hours)
    ));
    const past = date < today || (date === today && toMinutes(time) + minutes <= now);
    const reason = blockedReason || (reserved ? 'Reserved' : stations.length === 0 ? 'Unavailable' : past ? 'Unavailable' : 'Available');
    const open = reason === 'Available' ? 1 : 0;
    return { time, open, capacity: stations.length > 0 ? 1 : 0, reason };
  });
  return { date, hardware: hardwareId, duration_minutes: minutes, channel: lane, capacity: stations.length > 0 ? 1 : 0, slots };
}

function priceBooking(user, input) {
  const hardware = HARDWARE[input.hardware_id];
  if (!hardware) throw fail(400, 'Choose a suite.');
  const channel = input.channel === 'gta6' ? 'gta6' : 'lounge';
  if (channel === 'gta6' && input.hardware_id !== 'ps5') throw fail(400, 'GTA VI pre-booking is for the PS5 setup.');
  const durationMinutes = Number(input.duration_minutes || Number(input.duration_hours) * 60);
  if (!validDurationMinutes(input.hardware_id, durationMinutes, channel)) throw fail(400, 'Choose a valid session length.');
  const duration = durationMinutes / 60;
  const playerCount = input.hardware_id === 'ps5' ? Number(input.player_count || 1) : 1;
  if (input.hardware_id === 'ps5' && (!Number.isInteger(playerCount) || playerCount < 1 || playerCount > 4)) {
    throw fail(400, 'Choose between 1 and 4 players.');
  }
  const sessionType = channel === 'gta6'
    ? `GTA VI pre-booking · ${playerCount} player${playerCount === 1 ? '' : 's'}`
    : input.hardware_id === 'ps5'
      ? `${playerCount} player${playerCount === 1 ? '' : 's'}`
      : 'VR session';
  const subtotal = channel === 'gta6'
    ? PRICING.gta6PerHour * duration
    : input.hardware_id === 'ps5'
      ? PRICING.ps5PerHourByPlayers[playerCount] * duration
      : (durationMinutes / 20) * PRICING.vrPer20Minutes;
  const tierDiscount = channel === 'gta6' ? 0 : Math.round(subtotal * tierRate(user.membership_tier));
  const requestedCode = String(input.promo_code || '').trim().toUpperCase();
  if (requestedCode && channel === 'gta6') throw fail(400, 'Promo codes cannot be used for GTA VI pre-bookings.');
  let promo = null;
  if (requestedCode) {
    promo = db.prepare('SELECT * FROM promo_codes WHERE code = ? COLLATE NOCASE AND active = 1').get(requestedCode);
    if (!promo) throw fail(400, 'That promo code is not available.');
    if (promo.uses_count >= promo.max_uses) throw fail(409, 'That promo code has reached its usage limit.');
  }
  const promoDiscount = promo
    ? Math.min(
      subtotal - tierDiscount,
      promo.discount_type === 'percentage'
        ? Math.round(subtotal * promo.discount_value / 100)
        : promo.discount_value
    )
    : 0;
  const discount = tierDiscount + promoDiscount;
  return {
    hardware,
    sessionType,
    duration,
    durationMinutes,
    channel,
    promoId: promo?.id || null,
    promoCode: promo?.code || '',
    promoDiscount,
    subtotal,
    tierDiscount,
    discount,
    finalAmount: subtotal - discount,
    points: Math.max(1, Math.round(duration * 10))
  };
}

function quote(user, input) {
  const priced = priceBooking(user, input);
  const { hardware, channel, durationMinutes, duration } = priced;
  const date = input.booking_date;
  if (!validISODate(date)) throw fail(400, 'Choose a valid date.');
  const today = todayISO();
  if (channel === 'gta6' && date < (today > GTA6_EVENT_DATE ? today : GTA6_EVENT_DATE)) {
    throw fail(400, 'GTA VI dates start on 19 November 2026.');
  }
  if (date < today) throw fail(400, 'That date has already passed.');
  if (date > shiftDate(180)) throw fail(400, 'Reservations open 180 days ahead.');
  const start = input.start_time;
  const offered = slotStarts(durationMinutes, input.hardware_id, channel);
  if (!offered.includes(start)) throw fail(400, 'That time is outside the hours for this booking.');
  if (channel === 'gta6') {
    const blockedReason = gta6BlockedReason(date, start, durationMinutes);
    if (blockedReason) throw fail(409, `That GTA VI time is blocked for the scheduled ${blockedReason.toLowerCase()}.`);
  }
  if (date === today && toMinutes(start) + durationMinutes <= nowMinutes()) throw fail(400, 'That session has already ended.');
  return { ...priced, date, start };
}

function createBooking(user, input) {
  const priced = quote(user, input);
  db.exec('BEGIN');
  let booking;
  try {
    if (priced.promoId) {
      const applied = db.prepare(`
        UPDATE promo_codes
        SET uses_count = uses_count + 1, updated_at = ?
        WHERE id = ? AND active = 1 AND uses_count < max_uses
      `).run(nowStamp(), priced.promoId);
      if (applied.changes !== 1) throw fail(409, 'That promo code has reached its usage limit.');
    }
    const stations = bookableStations(priced.hardware.id);
    const bookings = db.prepare(`
      SELECT * FROM bookings
      WHERE booking_date = ? AND hardware_id = ? AND status IN ('Pending Approval', 'Confirmed', 'Checked-in')
    `).all(priced.date, priced.hardware.id);
    const station = stations.find((candidate) => !bookings.some((booking) => (
      overlaps(priced.start, priced.duration, booking.start_time, booking.duration_hours)
    )));
    if (!station) {
      throw fail(409, 'That hour is full. Pick another time.');
    }
    let reference = '';
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const candidate = `${priced.channel === 'gta6' ? 'BK-GTA-' : 'BK-QG-'}${crypto.randomInt(100000, 1000000)}`;
      const existing = db.prepare('SELECT 1 FROM bookings WHERE booking_reference = ?').get(candidate);
      if (!existing) {
        reference = candidate;
        break;
      }
    }
    if (!reference) throw fail(500, 'Could not issue a booking reference.');
    booking = {
      id: nid('bk'),
      user_id: user.id,
      station_id: station.id,
      customer_name: user.name,
      customer_phone: user.phone,
      hardware_id: priced.hardware.id,
      hardware_name: priced.hardware.name,
      session_type: priced.sessionType,
      booking_date: priced.date,
      start_time: priced.start,
      duration_hours: priced.duration,
      status: priced.channel === 'gta6' ? 'Pending Approval' : 'Confirmed',
      booking_reference: reference,
      channel: priced.channel,
      subtotal: priced.subtotal,
      discount_applied: priced.discount,
      promo_code: priced.promoCode || null,
      promo_discount: priced.promoDiscount,
      final_amount: priced.finalAmount,
      points_earned: priced.points,
      points_awarded: 0,
      created_at: nowStamp()
    };
    db.prepare(`
      INSERT INTO bookings (
        id, user_id, station_id, customer_name, customer_phone, hardware_id, hardware_name,
        session_type, booking_date, start_time, duration_hours, status, booking_reference,
        channel, subtotal, discount_applied, promo_code, promo_discount, final_amount,
        points_earned, points_awarded, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      booking.id, booking.user_id, booking.station_id, booking.customer_name, booking.customer_phone,
      booking.hardware_id, booking.hardware_name, booking.session_type, booking.booking_date,
      booking.start_time, booking.duration_hours, booking.status, booking.booking_reference,
      booking.channel, booking.subtotal, booking.discount_applied, booking.promo_code,
      booking.promo_discount, booking.final_amount,
      booking.points_earned, booking.points_awarded, booking.created_at
    );
    db.exec('COMMIT');
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch (rollbackError) { /* transaction already closed */ }
    throw error;
  }
  refreshStations();
  return booking;
}

function setGta6Approval(id, decision) {
  if (!['approve', 'reject'].includes(decision)) throw fail(400, 'Choose approve or reject.');
  db.exec('BEGIN');
  try {
    const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
    if (!booking || booking.channel !== 'gta6') throw fail(404, 'GTA VI pre-booking not found.');
    if (booking.status !== 'Pending Approval') throw fail(409, 'This pre-booking has already been reviewed.');
    if (decision === 'approve') {
      const station = bookableStations('ps5').find((candidate) => {
        const conflicts = db.prepare(`
          SELECT * FROM bookings
          WHERE booking_date = ? AND hardware_id = ? AND id != ?
            AND status IN ('Pending Approval', 'Confirmed', 'Checked-in')
        `).all(booking.booking_date, 'ps5', booking.id);
        return !conflicts.some((conflict) => overlaps(
          booking.start_time,
          booking.duration_hours,
          conflict.start_time,
          conflict.duration_hours
        ));
      });
      if (!station) throw fail(409, 'The PS5 setup is no longer available for that time.');
      db.prepare(`UPDATE bookings SET status = 'Confirmed', station_id = ? WHERE id = ?`).run(station.id, booking.id);
    } else {
      db.prepare(`UPDATE bookings SET status = 'Rejected' WHERE id = ?`).run(booking.id);
    }
    db.exec('COMMIT');
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch (rollbackError) { /* transaction already closed */ }
    throw error;
  }
  refreshStations();
  return db.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
}

function setBookingStatus(id, status) {
  const allowed = ['Checked-in', 'Completed', 'Cancelled'];
  if (!allowed.includes(status)) throw fail(400, 'Unknown status.');
  db.exec('BEGIN');
  try {
    const booking = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
    if (!booking) throw fail(404, 'Reservation not found.');
    if (booking.status === 'Completed' || booking.status === 'Cancelled') throw fail(400, 'That reservation is already closed.');
    if (status === 'Checked-in' && booking.status !== 'Confirmed') throw fail(400, 'Only a confirmed reservation can be checked in.');
    if (status === 'Completed' && booking.status !== 'Checked-in') throw fail(400, 'Check the guest in before ending the session.');
    let awarded = booking.points_awarded;
    if (status === 'Completed' && !booking.points_awarded) {
      const member = db.prepare('SELECT * FROM users WHERE id = ?').get(booking.user_id);
      const visits = member.total_visits + 1;
      const milestonePoints = visits % 5 === 0 ? 50 : 0;
      const earnedPoints = booking.points_earned + milestonePoints;
      const tierPoints = member.tier_points + earnedPoints;
      db.prepare(`
        UPDATE users
        SET loyalty_points = ?, tier_points = ?, hours_played = ?, total_visits = ?, lifetime_spending = ?, membership_tier = ?
        WHERE id = ?
      `).run(
        member.loyalty_points + earnedPoints,
        tierPoints,
        member.hours_played + booking.duration_hours,
        visits,
        member.lifetime_spending + booking.final_amount,
        computeTier(tierPoints),
        member.id
      );
      const addLedgerEntry = db.prepare(`
        INSERT INTO loyalty_transactions (id, user_id, booking_id, points, type, reason, created_at)
        VALUES (?, ?, ?, ?, 'earn', ?, ?)
      `);
      addLedgerEntry.run(
        nid('tx'),
        member.id,
        booking.id,
        booking.points_earned,
        `${booking.duration_hours}h ${booking.hardware_name} (${booking.booking_reference})`,
        nowStamp()
      );
      if (milestonePoints) {
        addLedgerEntry.run(
          nid('tx'),
          member.id,
          booking.id,
          milestonePoints,
          '5-session milestone bonus',
          nowStamp()
        );
      }
      awarded = 1;
    }
    db.prepare('UPDATE bookings SET status = ?, points_awarded = ? WHERE id = ?').run(status, awarded, booking.id);
    db.exec('COMMIT');
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch (rollbackError) { /* transaction already closed */ }
    throw error;
  }
  refreshStations();
  return db.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
}

function redeem(userId, rewardId) {
  const reward = REWARDS[rewardId];
  if (!reward) throw fail(400, 'Unknown reward.');
  db.exec('BEGIN');
  try {
    const member = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    if (!member) throw fail(404, 'Member not found.');
    if (member.loyalty_points < reward.cost) {
      throw fail(400, `You need ${reward.cost} pts. Your balance is ${member.loyalty_points}.`);
    }
    db.prepare('UPDATE users SET loyalty_points = loyalty_points - ? WHERE id = ?').run(reward.cost, member.id);
    db.prepare(`
      INSERT INTO loyalty_transactions (id, user_id, booking_id, points, type, reason, created_at)
      VALUES (?, ?, NULL, ?, 'redeem', ?, ?)
    `).run(nid('tx'), member.id, -reward.cost, `Redeemed ${reward.label}`, nowStamp());
    const voucher = {
      id: nid('vch'),
      user_id: member.id,
      label: reward.label,
      cost: reward.cost,
      status: 'Open',
      created_at: nowStamp()
    };
    db.prepare('INSERT INTO vouchers (id, user_id, label, cost, status, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
      voucher.id, voucher.user_id, voucher.label, voucher.cost, voucher.status, voucher.created_at
    );
    db.exec('COMMIT');
    return { user: publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(member.id)), voucher };
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch (rollbackError) { /* already closed */ }
    throw error;
  }
}

function nextMemberId() {
  const row = db.prepare(`
    SELECT member_id FROM users
    WHERE member_id GLOB 'QG-[0-9][0-9][0-9][0-9][0-9][0-9]'
    ORDER BY member_id DESC LIMIT 1
  `).get();
  const next = row ? Number(row.member_id.slice(3)) + 1 : 1;
  return `QG-${String(next).padStart(6, '0')}`;
}

function seed() {
  if (db.prepare('SELECT COUNT(*) AS n FROM stations').get().n > 0) return false;
  const insertStation = db.prepare(`
    INSERT INTO stations (id, station_code, station_name, hardware_type, status, display_specs, assigned_controllers, active_booking_ref, notes, last_cleaned)
    VALUES (?, ?, ?, ?, 'Available', ?, ?, NULL, ?, ?)
  `);
  [
    ['st_ps5_01', 'PS5-01', 'PlayStation 5', 'PS5', 'Single screen setup', 4, 'One PS5 and one screen', ''],
    ['st_vr_01', 'VR-01', 'VR Setup', 'VR Headset', 'VR play area', 1, 'One VR setup', '']
  ].forEach((row) => insertStation.run(...row));
  refreshStations();
  return true;
}

const seeded = seed();

function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const expires = Date.now() + 14 * 24 * 60 * 60 * 1000;
  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(token, userId, expires);
  return token;
}

function userFromToken(token) {
  if (!token) return null;
  return db.prepare(`
    SELECT u.* FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token = ? AND s.expires_at > ?
  `).get(token, Date.now()) || null;
}

function ticketText(booking) {
  return [
    `Quantum Galaxy · ${booking.booking_reference}`,
    booking.channel === 'gta6' ? 'GTA VI pre-booking' : 'Suite reservation',
    booking.status === 'Pending Approval' ? 'Status: awaiting staff approval' : `Status: ${booking.status}`,
    `${booking.hardware_name} · ${booking.session_type}`,
    `${booking.booking_date} at ${booking.start_time}`,
    `Duration: ${booking.duration_hours}h`,
    `Total: ₹${booking.final_amount}`
  ].join('\n');
}

module.exports = {
  db,
  seeded,
  HARDWARE,
  TIERS,
  REWARDS,
  fail,
  todayISO,
  nowStamp,
  publicUser,
  hashPassword,
  verifyPassword,
  nid,
  nextMemberId,
  refreshStations,
  availability,
  priceBooking,
  createBooking,
  setGta6Approval,
  setBookingStatus,
  redeem,
  createSession,
  userFromToken,
  ticketText,
  hardwareOfStation,
  physicalStations
};
