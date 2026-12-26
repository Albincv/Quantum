const crypto = require('crypto');

const { db, isUniqueViolation, exclusive, SETUP_LOCK } = require('./pg');
const { applySchema } = require('./upgrade');
const { whatsappNumber } = require('./phone');

const ZONE = 'Asia/Kolkata';

const HARDWARE = {
  ps5: {
    id: 'ps5',
    name: 'PlayStation 5',
    art: 'ps5',
    summary: 'The private room with the PlayStation 5, a big screen and four seats.',
    specs: ['The whole room', 'One PS5 and one screen', '1–4 players']
  },
  // VR is no longer booked on its own: it is an add-on to a PS5 booking (see
  // PRICING.vr). The entry stays so older VR bookings and the VR station still read.
  vr: {
    id: 'vr',
    name: 'VR',
    art: 'vr',
    summary: 'VR turns added to a PS5 booking, played in the same room.',
    specs: ['Added to a PS5 booking', 'One VR headset', '15-minute turns']
  }
};

const PRICING = {
  ps5PerHourByPlayers: { 1: 200, 2: 300, 3: 360, 4: 400 },
  // VR add-on: each turn is 15 minutes on the one headset, during the PS5 session.
  vr: { perTurn: 80, turnMinutes: 15, maxTurns: 4 }
};

// What each tier gives. Of every booking: `discount` off, and one free hour for
// each `bonus_every` hours booked, played straight after the session if the room is
// free then. `monthly_hours` is how many hours a calendar month cost nothing.
// Cups are never discounted: their entry fee is the same for everyone.
const TIERS = [
  { name: 'Rookie', min: 0, discount: 0, bonus_every: 0, monthly_hours: 0, next: 'Gamer', target: 200, perks: ['Standard booking rates', '10 XP per completed hour', 'Digital membership pass'] },
  { name: 'Gamer', min: 200, discount: 0.05, bonus_every: 0, monthly_hours: 0, next: 'Elite', target: 500, perks: ['5% off PS5 and VR bookings', '50 XP and 50 points every fifth completed booking', 'Redeem points for rewards'] },
  { name: 'Elite', min: 500, discount: 0.1, bonus_every: 4, monthly_hours: 0, next: 'Galaxy Legend', target: 1500, perks: ['10% off PS5 and VR bookings', 'Book 4 hours and the next hour is free, if the room is free', 'Redeem points for rewards'] },
  { name: 'Galaxy Legend', min: 1500, discount: 0.15, bonus_every: 3, monthly_hours: 1, next: null, target: null, perks: ['15% off PS5 and VR bookings', 'One free hour every month, for any number of players', 'A free hour for every 3 you book, if the room is free', 'Redeem points for rewards'] }
];

const AVATARS = ['knight', 'visor', 'arcanist', 'corsair', 'shinobi', 'tiger', 'visitor', 'reaper', 'wyrm', 'orbiter', 'raider', 'oni', 'phoenix', 'wolf', 'imp'];

// How a cup is played follows from its game: football and wrestling are two against
// two, everything else is one against one.
const TEAM_GAMES = [/\bfc\s*26\b/i, /\bwwe\b/i];

function teamSizeFor(game) {
  return TEAM_GAMES.some((pattern) => pattern.test(String(game || ''))) ? 2 : 1;
}

// A cup's capacity counts entries: players in a 1v1 cup, teams in a 2v2 one.
const TOURNAMENT_SEEDS = [
  { id: 'trn_fc26', title: 'FC 26 Monthly Cup', game: 'EA FC 26', format: 'Single elimination · 4 teams of 2', team_size: 2, starts_at: '2026-12-12 19:00', entry_fee: 150, prize: '₹4,000 prize pool', capacity: 4, accent: '#b39aff', sort: 1 },
  { id: 'trn_mk1', title: 'MK1 Monthly Cup', game: 'Mortal Kombat 1', format: 'Single elimination · 8 players', team_size: 1, starts_at: '2027-01-09 19:00', entry_fee: 150, prize: '₹3,000 prize pool', capacity: 8, accent: '#b39aff', sort: 2 },
  { id: 'trn_wwe', title: 'WWE 2K26 Monthly Cup', game: 'WWE 2K26', format: 'Single elimination · 4 teams of 2', team_size: 2, starts_at: '2027-02-13 19:00', entry_fee: 150, prize: '₹3,000 prize pool', capacity: 4, accent: '#b39aff', sort: 3 }
];

const REFERRAL_MILESTONES = [
  { count: 6, amount: 150, points: 60, label: '₹150 referral credit' },
  { count: 12, amount: 300, points: 120, label: '₹300 referral credit' }
];

// `kind` is what a claimed reward does. A 'credit' takes `value` rupees off a booking and
// an 'hour' makes `value` hours of it free; both are picked while booking. Anything else
// is 'desk': staff hand it over and mark it used.
const REWARD_KINDS = ['credit', 'hour', 'desk'];
const REWARD_SEEDS = [
  { id: 'credit50', cost: 100, label: '₹50 suite credit', details: '₹50 off one booking, on top of your member discount. Choose it when you book. One coupon a booking.', kind: 'credit', value: 50, active: 1 },
  { id: 'hour', cost: 250, label: '1 free hour pass', details: 'One hour of a booking free. Choose it when you book. One coupon a booking.', kind: 'hour', value: 1, active: 0 },
  { id: 'vip', cost: 500, label: 'VIP day pass', details: 'VIP benefits must be confirmed by lounge staff before this reward is activated.', active: 0 },
  { id: 'legend', cost: 1000, label: 'Galaxy Legend status pass', details: 'This reward is inactive. Membership tier is based on lifetime XP.', active: 0 }
];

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

// Messages to members give times on the 12-hour clock ("4 pm", "3:30 pm"), as the site does.
// Only the wording changes: stored and compared times stay "HH:MM".
function time12(hhmm) {
  const match = /^(\d{1,2}):(\d{2})/.exec(String(hhmm ?? ''));
  if (!match) return String(hhmm ?? '');
  const hour = Number(match[1]) % 24;
  const suffix = hour < 12 ? 'am' : 'pm';
  const h12 = hour % 12 || 12;
  return Number(match[2]) ? `${h12}:${match[2]} ${suffix}` : `${h12} ${suffix}`;
}

// When a booking ends, in the same wording: "6 pm", or "midnight" for a close at 00:00.
function endTime12(start, durationHours) {
  const end = toMinutes(start) + Math.round(Number(durationHours) * 60);
  if (end % 1440 === 0) return 'midnight';
  const minutes = end % 1440;
  return time12(`${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`);
}

function overlaps(startA, durationA, startB, durationB) {
  const a = toMinutes(startA);
  const b = toMinutes(startB);
  // Whole minutes: hours are fractions, and 70 minutes is not exactly 7/6 of an hour.
  return a < b + Math.round(durationB * 60) && b < a + Math.round(durationA * 60);
}

function validISODate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function hardwareOfStation(station) {
  if (station.hardware_type.startsWith('PS5')) return 'ps5';
  if (station.hardware_type.startsWith('VR')) return 'vr';
  if (station.hardware_type.startsWith('SIM')) return 'sim';
  return null;
}

function computeTier(points) {
  return TIERS.findLast((tier) => points >= tier.min)?.name || TIERS[0].name;
}

function tierOf(name) {
  return TIERS.find((tier) => tier.name === name) || TIERS[0];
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

function usernameBase(name) {
  const base = String(name || 'player').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 14);
  return base.length >= 3 ? base : 'player';
}

function validUsername(value) {
  return /^[a-z0-9_]{3,18}$/.test(String(value || '').toLowerCase());
}

async function usernameTaken(value, exceptUserId = null) {
  const row = await db.prepare('SELECT id FROM users WHERE lower(username) = lower(?)').get(value);
  return Boolean(row && row.id !== exceptUserId);
}

async function uniqueUsername(preferred, name) {
  const cleaned = String(preferred || '').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 18);
  const base = cleaned.length >= 3 ? cleaned : usernameBase(name);
  if (!await usernameTaken(base)) return base;
  for (let suffix = 2; suffix < 1000; suffix += 1) {
    const candidate = `${base.slice(0, 14)}_${suffix}`;
    if (!await usernameTaken(candidate)) return candidate;
  }
  return `${base.slice(0, 8)}_${crypto.randomBytes(2).toString('hex')}`;
}

function defaultAvatar(seed) {
  const total = String(seed || '').split('').reduce((sum, character) => sum + character.charCodeAt(0), 0);
  return AVATARS[total % AVATARS.length];
}

function publicUser(row) {
  if (!row) return null;
  const user = { ...row };
  delete user.password_hash;
  return user;
}

async function newReferralCode() {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const code = `QG${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    if (!await db.prepare('SELECT 1 FROM users WHERE lower(referral_code) = lower(?)').get(code)) return code;
  }
  throw fail(500, 'Could not create a referral code.');
}

function normalizeReferralCode(value) {
  return String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 24);
}

async function expireReferralCoupons() {
  await db.prepare(`
    UPDATE referral_coupons SET status = 'Expired'
    WHERE status = 'Open' AND expires_at IS NOT NULL AND expires_at <= ?
  `).run(nowStamp());
}

async function memberCoupons(userId) {
  await expireReferralCoupons();
  return await db.prepare(`
    SELECT * FROM referral_coupons WHERE user_id = ?
    ORDER BY CASE status WHEN 'Open' THEN 0 WHEN 'Reserved' THEN 1 WHEN 'Used' THEN 2 ELSE 3 END, created_at DESC, row_seq DESC
  `).all(userId);
}

function referralProgress(qualified) {
  return REFERRAL_MILESTONES.map((milestone) => ({
    ...milestone,
    earned: qualified >= milestone.count,
    remaining: Math.max(0, milestone.count - qualified)
  }));
}

async function referralSummary(userId) {
  const user = await db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!user) throw fail(404, 'Member not found.');
  const referrer = user.referred_by
    ? await db.prepare('SELECT name, username, referral_code FROM users WHERE id = ?').get(user.referred_by)
    : null;
  const qualified = (await db.prepare(`SELECT COUNT(*) AS n FROM referrals WHERE referrer_id = ? AND status = 'Qualified'`).get(user.id)).n;
  const pending = (await db.prepare(`SELECT COUNT(*) AS n FROM referrals WHERE referrer_id = ? AND status = 'Pending'`).get(user.id)).n;
  const referred = await db.prepare(`
    SELECT r.status, r.created_at, r.qualified_at, u.name, u.username, u.member_id
    FROM referrals r JOIN users u ON u.id = r.referred_id
    WHERE r.referrer_id = ?
    ORDER BY r.created_at DESC, r.row_seq DESC LIMIT 24
  `).all(user.id);
  const milestones = referralProgress(qualified);
  const next = milestones.find((milestone) => !milestone.earned) || null;
  const bookingCount = (await db.prepare('SELECT COUNT(*) AS n FROM bookings WHERE user_id = ?').get(user.id)).n;
  return {
    code: user.referral_code,
    qualified,
    pending,
    milestones,
    next,
    referred_by: referrer ? { name: referrer.name, username: referrer.username, code: referrer.referral_code } : null,
    can_apply: !referrer && bookingCount === 0,
    bookings: bookingCount,
    referred,
    coupons: await memberCoupons(user.id)
  };
}

async function applyReferralCode(userId, rawCode) {
  const code = normalizeReferralCode(rawCode);
  if (!code) throw fail(400, 'Enter a referral code.');
  const user = await db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!user) throw fail(404, 'Member not found.');
  if (user.referred_by) throw fail(409, 'A referral code is already linked to this account.');
  const referrer = await db.prepare('SELECT * FROM users WHERE lower(referral_code) = lower(?)').get(code);
  if (!referrer || referrer.id === user.id) throw fail(404, 'That referral code was not found.');
  const bookings = (await db.prepare('SELECT COUNT(*) AS n FROM bookings WHERE user_id = ?').get(user.id)).n;
  if (bookings > 0) throw fail(409, 'Invite codes close after your first booking. Message us if you think yours was missed.');
  try {
    await db.transaction(async () => {
      const timestamp = nowStamp();
      await db.prepare(`
        INSERT INTO referrals (id, referrer_id, referred_id, status, created_at)
        VALUES (?, ?, ?, 'Pending', ?)
      `).run(nid('ref'), referrer.id, user.id, timestamp);
      await db.prepare('UPDATE users SET referred_by = ? WHERE id = ?').run(referrer.id, user.id);
    });
  } catch (error) {
    if (isUniqueViolation(error)) throw fail(409, 'A referral code is already linked to this account.');
    throw error;
  }
  return await referralSummary(user.id);
}

async function queueNotification({ userId, bookingId = null, template, message, phone = null }) {
  if (!userId || !message) return null;
  const member = await db.prepare('SELECT phone FROM users WHERE id = ?').get(userId);
  const id = nid('ntf');
  await db.prepare(`
    INSERT INTO notifications (id, user_id, booking_id, channel, template, phone, message, status, created_at)
    VALUES (?, ?, ?, 'whatsapp', ?, ?, ?, 'Queued', ?)
  `).run(id, userId, bookingId, template, phone || member?.phone || null, message, nowStamp());
  return await db.prepare('SELECT * FROM notifications WHERE id = ?').get(id);
}

async function memberNotifications(userId) {
  return await db.prepare(`
    SELECT id, template, phone, message, status, created_at, sent_at
    FROM notifications WHERE user_id = ?
    ORDER BY created_at DESC, row_seq DESC LIMIT 40
  `).all(userId);
}

async function listNotifications({ status = 'Queued', limit = 80 } = {}) {
  const where = ['Queued', 'Sent', 'Cancelled'].includes(status) ? 'WHERE n.status = ?' : '';
  const params = where ? [status] : [];
  return await db.prepare(`
    SELECT n.*, u.name AS member_name, u.member_id, u.username,
      b.booking_reference, b.booking_date, b.start_time, b.hardware_name, b.final_amount
    FROM notifications n
    LEFT JOIN users u ON u.id = n.user_id
    LEFT JOIN bookings b ON b.id = n.booking_id
    ${where}
    ORDER BY n.created_at DESC, n.row_seq DESC LIMIT ?
  `).all(...params, limit);
}

async function notificationCounts() {
  const rows = await db.prepare('SELECT status, COUNT(*) AS count FROM notifications GROUP BY status').all();
  return Object.fromEntries(rows.map((row) => [String(row.status).toLowerCase(), row.count]));
}

async function markNotificationSent(id, staffUserId) {
  const note = await db.prepare('SELECT * FROM notifications WHERE id = ?').get(id);
  if (!note) throw fail(404, 'Notification not found.');
  const result = await db.prepare(`
    UPDATE notifications SET status = 'Sent', sent_at = ?, sent_by = ?
    WHERE id = ? AND status = 'Queued'
  `).run(nowStamp(), staffUserId, note.id);
  if (result.changes !== 1) throw fail(409, 'That notification was already handled.');
  return await db.prepare('SELECT * FROM notifications WHERE id = ?').get(note.id);
}

const REVIEW_URL = 'https://www.google.com/maps/search/?api=1&query=Quantum%20Galaxy%2C%20Nadakkapadam%2C%20Changanassery%2C%20Kerala%20686536';

function bookingStartMs(date, time) {
  return Date.parse(`${date}T${time}:00+05:30`);
}

async function alreadyNotified(bookingId, template) {
  return Boolean(await db.prepare('SELECT 1 FROM notifications WHERE booking_id = ? AND template = ?').get(bookingId, template));
}

// Reminder + follow-up pass. Safe to run on every request: every message is
// keyed to its booking and template, so it is sent at most once.
async function dispatchDueNotifications() {
  const now = Date.now();
  const horizon = now + 3 * 60 * 60 * 1000;
  const today = todayISO();
  const bookings = await db.prepare(`
    SELECT * FROM bookings
    WHERE status IN ('Confirmed', 'Checked-in', 'Completed')
      AND booking_date BETWEEN ? AND ?
    ORDER BY booking_date, start_time, row_seq
  `).all(shiftDate(-1), shiftDate(1));
  let queued = 0;
  for (const booking of bookings) {
    const start = bookingStartMs(booking.booking_date, booking.start_time);
    if (!Number.isFinite(start)) continue;
    const end = start + booking.duration_hours * 60 * 60 * 1000;
    if (now < start && start <= horizon && start - now > 30 * 60 * 1000
      && ['Confirmed', 'Checked-in'].includes(booking.status)
      && !await alreadyNotified(booking.id, 'booking_reminder')) {
      const member = await db.prepare('SELECT name FROM users WHERE id = ?').get(booking.user_id);
      const first = String(member?.name || 'there').split(' ')[0];
      await queueNotification({
        userId: booking.user_id,
        bookingId: booking.id,
        template: 'booking_reminder',
        message: `Quantum Galaxy: ${first}, your room is booked ${booking.booking_date === today ? 'today' : `on ${booking.booking_date}`} at ${time12(booking.start_time)} for ${booking.duration_hours}h. Ref ${booking.booking_reference}. We are at Nadakkapadam, Changanassery — come ten minutes early. Need to move it? Reply here.`
      });
      queued += 1;
    }
    if (now > end + 15 * 60 * 1000
      && ['Checked-in', 'Completed'].includes(booking.status)
      && !await alreadyNotified(booking.id, 'session_followup')) {
      const points = booking.points_awarded ? booking.points_earned : 0;
      await queueNotification({
        userId: booking.user_id,
        bookingId: booking.id,
        template: 'session_followup',
        message: `Quantum Galaxy: thanks for playing.${points ? ` +${points} points are on your pass.` : ''} How was the room? A quick Google review helps the next group find us: ${REVIEW_URL}`
      });
      queued += 1;
    }
  }
  return queued;
}

function whatsappDeliveryConfigured() {
  return Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
}

// With WhatsApp Cloud API credentials set, queued messages leave the outbox on
// their own. Without them the staff desk keeps sending them by hand.
async function flushQueuedNotifications(limit = 25) {
  if (!whatsappDeliveryConfigured()) return 0;
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const rows = await db.prepare(`
    SELECT * FROM notifications WHERE status = 'Queued' AND phone IS NOT NULL
    ORDER BY created_at, row_seq LIMIT ?
  `).all(limit);
  let sent = 0;
  for (const row of rows) {
    const to = whatsappNumber(row.phone);
    if (to.length < 11) continue;
    try {
      const response = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { body: row.message } }),
        signal: AbortSignal.timeout(8000)
      });
      if (!response.ok) continue;
      await db.prepare(`UPDATE notifications SET status = 'Sent', sent_at = ? WHERE id = ? AND status = 'Queued'`)
        .run(nowStamp(), row.id);
      sent += 1;
    } catch (error) {
      break;
    }
  }
  return sent;
}

async function openTonight() {
  const date = todayISO();
  const slots = (await availability({ date, hardwareId: 'ps5', durationMinutes: 60 }))
    .slots.filter((slot) => slot.open)
    .map((slot) => slot.time);
  return { date, closes_at: '00:00', slots };
}

async function qualifyReferral(referredUserId, bookingId) {
  const referral = await db.prepare(`
    SELECT * FROM referrals WHERE referred_id = ? AND status = 'Pending'
  `).get(referredUserId);
  if (!referral) return null;
  const timestamp = nowStamp();
  await db.prepare(`
    UPDATE referrals SET status = 'Qualified', booking_id = ?, qualified_at = ? WHERE id = ?
  `).run(bookingId, timestamp, referral.id);
  const qualified = (await db.prepare(`
    SELECT COUNT(*) AS n FROM referrals WHERE referrer_id = ? AND status = 'Qualified'
  `).get(referral.referrer_id)).n;
  const referrer = await db.prepare('SELECT * FROM users WHERE id = ?').get(referral.referrer_id);
  const awarded = [];
  if (referrer) {
    for (const milestone of REFERRAL_MILESTONES) {
      if (qualified < milestone.count) continue;
      if (await db.prepare('SELECT 1 FROM referral_coupons WHERE user_id = ? AND milestone = ?').get(referrer.id, milestone.count)) continue;
      const couponId = nid('cpn');
      await db.prepare(`
        INSERT INTO referral_coupons (id, user_id, milestone, label, amount, status, expires_at, created_at)
        VALUES (?, ?, ?, ?, ?, 'Open', ?, ?)
      `).run(couponId, referrer.id, milestone.count, milestone.label, milestone.amount, `${shiftDate(180)} 23:59`, timestamp);
      const tierPoints = referrer.tier_points + milestone.points;
      await db.prepare(`
        UPDATE users SET loyalty_points = loyalty_points + ?, tier_points = ?, membership_tier = ?, referral_milestone = ?
        WHERE id = ?
      `).run(milestone.points, tierPoints, computeTier(tierPoints), Math.max(referrer.referral_milestone, milestone.count), referrer.id);
      await db.prepare(`
        INSERT INTO loyalty_transactions (id, user_id, booking_id, points, xp_delta, type, reason, created_at)
        VALUES (?, ?, NULL, ?, ?, 'referral', ?, ?)
      `).run(nid('tx'), referrer.id, milestone.points, milestone.points, `${milestone.count} successful referrals`, timestamp);
      await queueNotification({
        userId: referrer.id,
        template: 'referral_reward',
        message: `Quantum Galaxy: ${milestone.count} successful referrals. ${milestone.label} (+${milestone.points} points) is now in your pass. Use it on your next booking whenever you like.`
      });
      awarded.push(milestone);
      referrer.loyalty_points += milestone.points;
      referrer.tier_points = tierPoints;
      referrer.referral_milestone = milestone.count;
    }
    await queueNotification({
      userId: referrer.id,
      template: 'referral_qualified',
      message: `Quantum Galaxy: your referral just completed a paid session. Successful referrals: ${qualified}. Keep going — rewards unlock at 6 and 12.`
    });
  }
  await queueNotification({
    userId: referredUserId,
    template: 'referral_welcome',
    message: 'Quantum Galaxy: thanks for coming in. Your first paid session is on record and your pass points are in. See you next time.'
  });
  return { qualified, awarded };
}

async function joinWaitlist(user, input) {
  const hardwareId = String(input.hardware_id || 'ps5');
  if (!HARDWARE[hardwareId]) throw fail(400, 'Choose a session.');
  if (hardwareId !== 'ps5') throw fail(400, 'VR is added to a PS5 booking. Join the waitlist for the room instead.');
  const date = String(input.booking_date || '');
  if (!validISODate(date)) throw fail(400, 'Choose a valid date.');
  const today = todayISO();
  if (date < today) throw fail(400, 'That date has already passed.');
  if (date > shiftDate(180)) throw fail(400, 'Reservations open 180 days ahead.');
  const durationMinutes = Number(input.duration_minutes || (hardwareId === 'vr' ? 20 : 60));
  if (!validDurationMinutes(hardwareId, durationMinutes)) throw fail(400, 'Choose a valid session length.');
  const startTime = String(input.start_time || '');
  if (startTime && !slotStarts(durationMinutes, hardwareId).includes(startTime)) throw fail(400, 'Choose a valid start time.');
  await expireWaitlistOffers();
  const existing = await db.prepare(`
    SELECT * FROM waitlist
    WHERE user_id = ? AND booking_date = ? AND status IN ('Waiting', 'Offered')
  `).get(user.id, date);
  if (existing) return { entry: existing, already: true };
  const open = (await availability({ date, hardwareId, durationMinutes })).slots.filter((slot) => (
    slot.open && (!startTime || slot.time === startTime)
  ));
  if (open.length) {
    throw fail(409, startTime
      ? 'That time is still free. Book it instead of waiting.'
      : 'That night still has open times. Book a slot instead.');
  }
  const entry = {
    id: nid('wat'),
    user_id: user.id,
    booking_date: date,
    hardware_id: hardwareId,
    duration_minutes: durationMinutes,
    start_time: startTime || null,
    note: String(input.note || '').trim().slice(0, 160) || null,
    status: 'Waiting',
    offered_at: null,
    expires_at: null,
    created_at: nowStamp()
  };
  await db.prepare(`
    INSERT INTO waitlist (id, user_id, booking_date, hardware_id, duration_minutes, start_time, note, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'Waiting', ?)
  `).run(entry.id, entry.user_id, entry.booking_date, entry.hardware_id, entry.duration_minutes, entry.start_time, entry.note, entry.created_at);
  return { entry, already: false };
}

async function expireWaitlistOffers() {
  await db.prepare(`
    UPDATE waitlist SET status = 'Expired'
    WHERE status = 'Offered' AND expires_at IS NOT NULL AND expires_at <= ?
  `).run(nowStamp());
}

async function listWaitlist(userId) {
  await expireWaitlistOffers();
  return await db.prepare(`
    SELECT * FROM waitlist WHERE user_id = ? AND status IN ('Waiting', 'Offered')
    ORDER BY booking_date, hardware_id, row_seq
  `).all(userId);
}

async function leaveWaitlist(userId, id) {
  const entry = await db.prepare('SELECT * FROM waitlist WHERE id = ? AND user_id = ?').get(id, userId);
  if (!entry) throw fail(404, 'Waitlist entry not found.');
  if (!['Waiting', 'Offered'].includes(entry.status)) throw fail(400, 'That waitlist entry is already closed.');
  await db.prepare(`UPDATE waitlist SET status = 'Cancelled' WHERE id = ?`).run(entry.id);
  return { ok: true };
}

async function offerWaitlist(date, freedTime) {
  await expireWaitlistOffers();
  const entries = await db.prepare(`
    SELECT w.*, u.name, u.phone FROM waitlist w JOIN users u ON u.id = w.user_id
    WHERE w.booking_date = ? AND w.status = 'Waiting'
    ORDER BY w.created_at, w.row_seq
  `).all(date);
  const expiry = nowStamp(new Date(Date.now() + 2 * 60 * 60 * 1000));
  for (const entry of entries) {
    await db.prepare(`
      UPDATE waitlist SET status = 'Offered', offered_at = ?, expires_at = ? WHERE id = ?
    `).run(nowStamp(), expiry, entry.id);
    await queueNotification({
      userId: entry.user_id,
      template: 'waitlist_opened',
      message: `Quantum Galaxy: the room just opened on ${date} at ${time12(freedTime)}. It is yours for the next 2 hours — open your player hub and book it.`
    });
  }
  return entries.length;
}

async function newVoucherCode() {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const code = `QG-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    if (!await db.prepare('SELECT 1 FROM vouchers WHERE code = ?').get(code)) return code;
  }
  throw fail(500, 'Could not create a unique reward code.');
}

async function expireOpenVouchers() {
  await db.prepare(`
    UPDATE vouchers SET status = 'Expired'
    WHERE status = 'Open' AND expires_at IS NOT NULL AND expires_at <= ?
  `).run(nowStamp());
}

async function listRewards(activeOnly = true) {
  const where = activeOnly ? 'WHERE r.active = 1' : '';
  return await db.prepare(`
    SELECT r.*, creator.name AS created_by_name, editor.name AS updated_by_name
    FROM loyalty_rewards r
    LEFT JOIN users creator ON creator.id = r.created_by
    LEFT JOIN users editor ON editor.id = r.updated_by
    ${where}
    ORDER BY r.cost, r.label, r.row_seq
  `).all();
}

async function memberRewards(userId) {
  return await db.prepare(`
    SELECT r.*, CASE WHEN c.reward_id IS NULL THEN 0 ELSE 1 END AS claimed
    FROM loyalty_rewards r
    LEFT JOIN reward_claims c ON c.reward_id = r.id AND c.user_id = ?
    WHERE r.active = 1
    ORDER BY r.cost, r.label, r.row_seq
  `).all(userId);
}

async function saveReward(input, actorUserId) {
  const id = String(input.id || '').trim();
  const label = String(input.label || '').trim();
  const details = String(input.details || '').trim();
  const cost = Number(input.cost);
  const active = input.active ? 1 : 0;
  if (label.length < 2 || label.length > 100) throw fail(400, 'Reward name must be 2 to 100 characters.');
  if (!Number.isInteger(cost) || cost < 1 || cost > 1000000) throw fail(400, 'Reward cost must be 1 to 1,000,000 points.');
  if (details.length < 8 || details.length > 400) throw fail(400, 'Reward details must be 8 to 400 characters.');

  const existing = id ? await db.prepare('SELECT * FROM loyalty_rewards WHERE id = ?').get(id) : null;
  if (id && !existing) throw fail(404, 'Reward not found.');
  // Left out, a reward keeps what it does.
  const kind = String(input.kind || existing?.kind || 'desk');
  const value = kind === 'desk' ? 0 : Number(input.value ?? existing?.value);
  if (!REWARD_KINDS.includes(kind)) throw fail(400, 'Choose what the reward does.');
  if (kind === 'credit' && (!Number.isInteger(value) || value < 1 || value > 5000)) throw fail(400, 'A credit is worth ₹1 to ₹5,000.');
  if (kind === 'hour' && (!Number.isInteger(value) || value < 1 || value > 4)) throw fail(400, 'A free hour pass covers 1 to 4 hours.');
  if (active && !existing?.active && (await db.prepare('SELECT COUNT(*) AS count FROM loyalty_rewards WHERE active = 1').get()).count >= 3) {
    throw fail(409, 'Only three rewards can be active at a time.');
  }
  const timestamp = nowStamp();
  if (existing) {
    await db.prepare(`
      UPDATE loyalty_rewards
      SET label = ?, cost = ?, details = ?, kind = ?, value = ?, active = ?, updated_by = ?, updated_at = ?
      WHERE id = ?
    `).run(label, cost, details, kind, value, active, actorUserId, timestamp, id);
    return await db.prepare('SELECT * FROM loyalty_rewards WHERE id = ?').get(id);
  }

  const rewardId = nid('rw');
  await db.prepare(`
    INSERT INTO loyalty_rewards (id, label, cost, details, kind, value, active, created_by, updated_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(rewardId, label, cost, details, kind, value, active, actorUserId, actorUserId, timestamp, timestamp);
  return await db.prepare('SELECT * FROM loyalty_rewards WHERE id = ?').get(rewardId);
}

async function physicalStations() {
  const seen = new Set();
  return (await db.prepare('SELECT * FROM stations ORDER BY station_code').all()).filter((station) => {
    const hardwareId = hardwareOfStation(station);
    if (hardwareId !== 'ps5' && hardwareId !== 'vr') return false;
    if (seen.has(hardwareId)) return false;
    seen.add(hardwareId);
    return true;
  });
}

// There is one room. Any live booking in it blocks every mode, so both the PS5
// and the VR view read from the same set of reservations.
async function roomBookingsOn(date) {
  return await db.prepare(`
    SELECT * FROM bookings
    WHERE booking_date = ? AND status IN ('Confirmed', 'Checked-in')
  `).all(date);
}

// How long a cup has the room for, whatever its size. The biggest takes 2 hours 20
// minutes of matches; the rest is for changeovers and the prize.
const CUP_HOLD_MINUTES = 3 * 60;
// Minutes it keeps the room after its last match, if it runs longer than that.
const CUP_SPARE_MINUTES = 10;

/**
 * The hours a cup has the room on a date, or null: three from its start, and more
 * only while it still has matches to play. Once it is over it holds nothing.
 * It comes in a booking's own shape, so both are checked against alike.
 */
function cupHoldOn(cup, matches, date) {
  const slot = Number(cup.match_minutes) || 20;
  const minuteOf = (stamp) => toMinutes(stamp.slice(11));
  const starts = cup.starts_at?.startsWith(date) ? [minuteOf(cup.starts_at)] : [];
  let end = 0;
  if (matches.length) {
    const own = matches.filter((match) => match.status !== 'Bye' && match.scheduled_at?.startsWith(date));
    const left = own.filter((match) => match.status !== 'Completed').length;
    if (!left) return null;
    const times = own.map((match) => minuteOf(match.scheduled_at));
    starts.push(...times);
    end = Math.max(...times) + slot;
    if (date === todayISO()) end = Math.max(end, nowMinutes() + left * slot);
    end += CUP_SPARE_MINUTES;
  }
  if (!starts.length) return null;
  const start = Math.min(...starts);
  return {
    id: cup.id,
    cup: { id: cup.id, title: cup.title },
    status: cup.status,
    start_time: `${String(Math.floor(start / 60)).padStart(2, '0')}:${String(start % 60).padStart(2, '0')}`,
    duration_hours: Math.max(CUP_HOLD_MINUTES, end - start) / 60
  };
}

/** The cups that have the room on a date. A cup that is off or finished holds nothing, and a bracket that is still a draft adds nothing to its date. */
async function cupHoldsOn(date) {
  const rows = await db.prepare(`
    SELECT t.id, t.title, t.status, t.starts_at, t.match_minutes,
      m.status AS match_status, m.scheduled_at
    FROM tournaments t LEFT JOIN tournament_matches m ON m.tournament_id = t.id AND t.draft = 0
    WHERE t.enabled = 1 AND t.status IN ('Open', 'Closed', 'Live')
    ORDER BY t.sort_order, t.row_seq
  `).all();
  const cups = new Map();
  for (const { match_status, scheduled_at, ...cup } of rows) {
    if (!cups.has(cup.id)) cups.set(cup.id, { cup, matches: [] });
    if (match_status) cups.get(cup.id).matches.push({ status: match_status, scheduled_at });
  }
  return [...cups.values()].map(({ cup, matches }) => cupHoldOn(cup, matches, date)).filter(Boolean);
}

/** Everything that has the room on a date: the bookings, and the cups played in it. */
async function roomTakenOn(date) {
  return [...await roomBookingsOn(date), ...await cupHoldsOn(date)];
}

// Why a time can't be booked, in the words the member sees.
function takenMessage(taken) {
  return taken.cup
    ? `The room is kept for ${taken.cup.title} at that time. Pick another slot.`
    : 'The room is already booked at that time. Pick another slot.';
}

async function bookableStations(hardwareId) {
  return (await physicalStations()).filter((station) => (
    hardwareOfStation(station) === hardwareId
    && station.status !== 'Maintenance'
    && station.status !== 'Cleaning'
  ));
}

function slotStarts(durationMinutes, hardwareId) {
  const starts = [];
  const stepMinutes = hardwareId === 'vr' ? 20 : 60;
  const openingMinute = 16 * 60;
  for (let minute = openingMinute; minute + durationMinutes <= 24 * 60; minute += stepMinutes) {
    starts.push(`${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`);
  }
  return starts;
}

async function refreshStations() {
  const today = todayISO();
  const now = nowMinutes();
  const stations = await physicalStations();
  // One room, so whoever has it now has every station in it.
  const live = (await roomTakenOn(today)).find((taken) => {
    const start = toMinutes(taken.start_time);
    return now >= start && now < start + taken.duration_hours * 60;
  });
  const status = !live ? 'Available' : ['Checked-in', 'Live'].includes(live.status) ? 'In-Session' : 'Reserved';
  const update = db.prepare('UPDATE stations SET status = ?, active_booking_ref = ? WHERE id = ?');
  for (const station of stations) {
    if (station.status === 'Maintenance' || station.status === 'Cleaning') continue;
    await update.run(status, live?.booking_reference ?? null, station.id);
  }
}

function validDurationMinutes(hardwareId, durationMinutes) {
  if (!Number.isInteger(durationMinutes)) return false;
  if (hardwareId === 'ps5') {
    return durationMinutes >= 60 && durationMinutes <= 480 && durationMinutes % 60 === 0;
  }
  if (hardwareId === 'vr') return durationMinutes >= 20 && durationMinutes <= 240 && durationMinutes % 20 === 0;
  return false;
}

// An hour can still be booked for this long after it starts. From a quarter past, the
// next one is the first on offer. The site has the same rule in web/src/lib/data.ts.
const START_GRACE_MINUTES = 15;

function startHasGone(date, time) {
  const today = todayISO();
  return date < today || (date === today && nowMinutes() >= toMinutes(time) + START_GRACE_MINUTES);
}

// A 409, so the booking page asks for the times again.
const startGone = (time) => fail(409, `${time12(time)} has already started. Pick a later time.`);

// Whole hours the room stays free once a session ends, up to closing at midnight.
function freeHoursAfter(taken, endMinute) {
  const next = Math.min(24 * 60, ...taken.map((other) => toMinutes(other.start_time)).filter((start) => start >= endMinute));
  return Math.floor((next - endMinute) / 60);
}

async function availability({ date, hardwareId, durationMinutes, exceptBookingId = '' }) {
  if (!HARDWARE[hardwareId]) throw fail(400, 'Choose a suite.');
  const minutes = Number(durationMinutes);
  if (!validDurationMinutes(hardwareId, minutes)) throw fail(400, 'Choose a valid session length.');
  if (!validISODate(date)) throw fail(400, 'Choose a valid date.');
  const stations = await bookableStations(hardwareId);
  // A booking being moved doesn't stand in its own way.
  const taken = (await roomTakenOn(date)).filter((other) => other.id !== exceptBookingId);
  const slots = slotStarts(minutes, hardwareId).filter((time) => !startHasGone(date, time)).map((time) => {
    const inTheWay = taken.filter((other) => overlaps(time, minutes / 60, other.start_time, other.duration_hours));
    const reserved = inTheWay.length > 0;
    // Named only when nothing but a cup is in the way.
    const cup = reserved && inTheWay.every((other) => other.cup) ? inTheWay[0].cup : null;
    const reason = reserved ? 'Reserved' : stations.length === 0 ? 'Unavailable' : 'Available';
    const open = reason === 'Available' ? 1 : 0;
    const free_after = open ? freeHoursAfter(taken, toMinutes(time) + minutes) : 0;
    return { time, open, free_after, capacity: stations.length > 0 ? 1 : 0, reason, cup };
  });
  return { date, hardware: hardwareId, duration_minutes: minutes, capacity: stations.length > 0 ? 1 : 0, slots };
}

async function priceBooking(user, input) {
  const hardwareId = String(input.hardware_id || 'ps5');
  const hardware = HARDWARE[hardwareId];
  if (!hardware) throw fail(400, 'Choose a suite.');
  if (hardwareId !== 'ps5') throw fail(400, 'VR is added to a PS5 booking. Choose the PS5 session and add VR turns.');
  const durationMinutes = Number(input.duration_minutes || Number(input.duration_hours) * 60);
  if (!validDurationMinutes(hardwareId, durationMinutes)) throw fail(400, 'Choose a valid session length.');
  const duration = durationMinutes / 60;
  const playerCount = Number(input.player_count || 1);
  if (!Number.isInteger(playerCount) || playerCount < 1 || playerCount > 4) {
    throw fail(400, 'Choose between 1 and 4 players.');
  }
  const vrTurns = Number(input.vr_turns || 0);
  if (!Number.isInteger(vrTurns) || vrTurns < 0 || vrTurns > PRICING.vr.maxTurns) {
    throw fail(400, `Add between 0 and ${PRICING.vr.maxTurns} VR turns.`);
  }
  if (vrTurns * PRICING.vr.turnMinutes > durationMinutes) throw fail(400, 'VR turns must fit inside the session.');
  const hourRate = PRICING.ps5PerHourByPlayers[playerCount];
  const ps5Amount = hourRate * duration;
  const vrAmount = vrTurns * PRICING.vr.perTurn;
  const sessionType = `${playerCount} player${playerCount === 1 ? '' : 's'}`
    + (vrTurns ? ` + ${vrTurns} VR turn${vrTurns === 1 ? '' : 's'}` : '');
  const subtotal = ps5Amount + vrAmount;
  const tier = tierOf(user.membership_tier);
  const requestedCode = String(input.promo_code || '').trim().toUpperCase();
  const requestedCouponId = String(input.referral_coupon_id || '').trim();
  const requestedVoucherId = String(input.voucher_id || '').trim();
  if ([requestedCode, requestedCouponId, requestedVoucherId].filter(Boolean).length > 1) {
    throw fail(400, 'Use one coupon per booking: a promo code, a referral coupon or a reward.');
  }
  const monthlyHour = input.monthly_hour === true || input.monthly_hour === 1;
  if (monthlyHour) await checkMonthlyHour(user, tier, input.booking_date);
  let voucher = null;
  if (requestedVoucherId) {
    await expireOpenVouchers();
    voucher = await db.prepare('SELECT * FROM vouchers WHERE id = ? AND user_id = ?').get(requestedVoucherId, user.id);
    if (!voucher || voucher.status !== 'Open') throw fail(400, 'That reward is not available.');
    if (voucher.kind === 'desk') throw fail(400, 'That reward is given at the desk, not taken off a booking.');
  }
  // Free hours come off first, then the tier's discount off what is left, then one coupon.
  const voucherHours = voucher?.kind === 'hour' ? voucher.value : 0;
  if (Number(monthlyHour) + voucherHours > duration) throw fail(400, 'Book at least as many hours as you have free.');
  const monthlyDiscount = monthlyHour ? hourRate : 0;
  const charged = subtotal - monthlyDiscount - hourRate * voucherHours;
  const tierDiscount = Math.round(charged * tier.discount);
  const payable = charged - tierDiscount;
  const needsMore = (amount) => fail(400, `This coupon needs a booking above ₹${amount}. Extend the session or use it on another night.`);
  if (voucher?.kind === 'credit' && payable <= voucher.value) throw needsMore(voucher.value);
  const voucherDiscount = voucher?.kind === 'credit' ? voucher.value : hourRate * voucherHours;
  let promo = null;
  if (requestedCode) {
    promo = await db.prepare('SELECT * FROM promo_codes WHERE lower(code) = lower(?) AND active = 1').get(requestedCode);
    if (!promo) throw fail(400, 'That promo code is not available.');
    if (promo.uses_count >= promo.max_uses) throw fail(409, 'That promo code has reached its usage limit.');
  }
  let coupon = null;
  if (requestedCouponId) {
    await expireReferralCoupons();
    coupon = await db.prepare('SELECT * FROM referral_coupons WHERE id = ? AND user_id = ?').get(requestedCouponId, user.id);
    if (!coupon || coupon.status !== 'Open') throw fail(400, 'That referral coupon is not available.');
    if (payable <= coupon.amount) throw needsMore(coupon.amount);
  }
  const promoDiscount = promo
    ? Math.min(
      payable,
      promo.discount_type === 'percentage'
        ? Math.round(charged * promo.discount_value / 100)
        : promo.discount_value
    )
    : 0;
  const couponDiscount = coupon ? coupon.amount : 0;
  const discount = monthlyDiscount + tierDiscount + voucherDiscount + promoDiscount + couponDiscount;
  return {
    hardware,
    sessionType,
    duration,
    durationMinutes,
    vrTurns,
    vrAmount,
    tier,
    monthlyHour,
    monthlyDiscount,
    voucherId: voucher?.id || null,
    voucherDiscount,
    promo,
    promoId: promo?.id || null,
    promoCode: promo?.code || '',
    promoDiscount,
    couponId: coupon?.id || null,
    couponLabel: coupon?.label || '',
    couponDiscount,
    subtotal,
    tierDiscount,
    discount,
    finalAmount: subtotal - discount
  };
}

// The months (YYYY-MM) in which a member has already played, or booked, their free hour.
async function monthlyHoursUsed(userId, exceptBookingId = '') {
  return (await db.prepare(`
    SELECT substr(booking_date, 1, 7) AS month FROM bookings
    WHERE user_id = ? AND monthly_hour = 1 AND status != 'Cancelled' AND id != ?
    GROUP BY month ORDER BY MIN(row_seq)
  `).all(userId, exceptBookingId)).map((row) => row.month);
}

async function checkMonthlyHour(user, tier, date, exceptBookingId) {
  if (!tier.monthly_hours) throw fail(400, 'The free monthly hour comes with Galaxy Legend.');
  if (!validISODate(date)) throw fail(400, 'Choose a valid date.');
  if ((await monthlyHoursUsed(user.id, exceptBookingId)).includes(date.slice(0, 7))) {
    throw fail(409, "This month's free hour is already used. The next one comes with the new month.");
  }
}

/**
 * The tier's free hours after a session of `hours` from `start`: as many as were earned
 * and the room can give. `requested` is what the member was shown; if someone has taken
 * that hour since, they are asked again rather than quietly given less.
 */
async function bonusHours({ tier, date, start, hours, requested, exceptBookingId = '' }) {
  const earned = tier.bonus_every ? Math.floor(hours / tier.bonus_every) : 0;
  const others = (await roomTakenOn(date)).filter((other) => other.id !== exceptBookingId);
  const possible = Math.min(earned, freeHoursAfter(others, toMinutes(start) + hours * 60));
  if (requested === undefined || requested === null) return possible;
  const wanted = Number(requested);
  if (!Number.isInteger(wanted) || wanted < 0 || wanted > earned) throw fail(400, 'That free hour is not part of this booking.');
  if (wanted > possible) throw fail(409, 'The free hour after your session has just been taken. Check the time and confirm again.');
  return wanted;
}

const sessionPoints = (hours) => Math.max(1, Math.round(hours * 10));

// `running`: the desk may still book an hour that is under way, for a guest who has just walked in.
async function quote(user, input, { running = false } = {}) {
  const priced = await priceBooking(user, input);
  const { durationMinutes } = priced;
  const date = input.booking_date;
  if (!validISODate(date)) throw fail(400, 'Choose a valid date.');
  const today = todayISO();
  if (date < today) throw fail(400, 'That date has already passed.');
  if (date > shiftDate(180)) throw fail(400, 'Reservations open 180 days ahead.');
  const start = input.start_time;
  const offered = slotStarts(durationMinutes, priced.hardware.id);
  if (!offered.includes(start)) throw fail(400, 'That time is outside the hours for this booking.');
  if (!running && startHasGone(date, start)) throw startGone(start);
  if (date === today && toMinutes(start) + durationMinutes <= nowMinutes()) throw fail(400, 'That session has already ended.');
  const bonus = await bonusHours({ tier: priced.tier, date, start, hours: priced.duration, requested: input.bonus_hours });
  const held = priced.duration + bonus;
  return { ...priced, date, start, bonus, held, points: sessionPoints(held) };
}

const BOOKING_CHANNELS = ['website', 'whatsapp', 'lounge'];

// Taken at the start of every transaction that checks the room and books or moves a
// session. The API already handles one request at a time; this lock also holds when
// two API processes share the database, as during a deploy.
const lockRoom = () => db.prepare('SELECT pg_advisory_xact_lock(72240001)').get();

async function createBooking(user, input, options) {
  const priced = await quote(user, input, options);
  const channel = BOOKING_CHANNELS.includes(input.channel) ? input.channel : 'lounge';
  let booking;
  await db.transaction(async () => {
    await lockRoom();
    if (priced.promoId) {
      const applied = await db.prepare(`
        UPDATE promo_codes
        SET uses_count = uses_count + 1, updated_at = ?
        WHERE id = ? AND active = 1 AND uses_count < max_uses
      `).run(nowStamp(), priced.promoId);
      if (applied.changes !== 1) throw fail(409, 'That promo code has reached its usage limit.');
    }
    const stations = await bookableStations(priced.hardware.id);
    const inTheWay = (await roomTakenOn(priced.date)).find((taken) => (
      overlaps(priced.start, priced.held, taken.start_time, taken.duration_hours)
    ));
    if (inTheWay) throw fail(409, takenMessage(inTheWay));
    const station = stations[0];
    if (!station) throw fail(409, 'The room is closed at that time. Pick another slot.');
    let reference = '';
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const candidate = `BK-QG-${crypto.randomInt(100000, 1000000)}`;
      const existing = await db.prepare('SELECT 1 FROM bookings WHERE booking_reference = ?').get(candidate);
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
      vr_turns: priced.vrTurns,
      vr_amount: priced.vrAmount,
      booking_date: priced.date,
      start_time: priced.start,
      duration_hours: priced.held,
      bonus_hours: priced.bonus,
      status: 'Confirmed',
      booking_reference: reference,
      channel,
      subtotal: priced.subtotal,
      discount_applied: priced.discount,
      tier_discount: priced.tierDiscount,
      monthly_hour: priced.monthlyHour ? 1 : 0,
      monthly_discount: priced.monthlyDiscount,
      voucher_id: priced.voucherId,
      voucher_discount: priced.voucherDiscount,
      promo_code: priced.promoCode || null,
      promo_discount: priced.promoDiscount,
      referral_coupon_id: priced.couponId || null,
      referral_discount: priced.couponDiscount,
      final_amount: priced.finalAmount,
      points_earned: priced.points,
      points_awarded: 0,
      created_at: nowStamp()
    };
    await db.prepare(`
      INSERT INTO bookings (
        id, user_id, station_id, customer_name, customer_phone, hardware_id, hardware_name,
        session_type, vr_turns, vr_amount, booking_date, start_time, duration_hours, status, booking_reference,
        channel, subtotal, discount_applied, promo_code, promo_discount, referral_coupon_id,
        referral_discount, final_amount, points_earned, points_awarded, created_at,
        tier_discount, bonus_hours, monthly_hour, monthly_discount, voucher_id, voucher_discount
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      booking.id, booking.user_id, booking.station_id, booking.customer_name, booking.customer_phone,
      booking.hardware_id, booking.hardware_name, booking.session_type, booking.vr_turns, booking.vr_amount, booking.booking_date,
      booking.start_time, booking.duration_hours, booking.status, booking.booking_reference,
      booking.channel, booking.subtotal, booking.discount_applied, booking.promo_code,
      booking.promo_discount, booking.referral_coupon_id, booking.referral_discount,
      booking.final_amount, booking.points_earned, booking.points_awarded, booking.created_at,
      booking.tier_discount, booking.bonus_hours, booking.monthly_hour, booking.monthly_discount,
      booking.voucher_id, booking.voucher_discount
    );
    if (priced.voucherId) {
      const held = await db.prepare(`
        UPDATE vouchers SET status = 'Reserved', booking_id = ?
        WHERE id = ? AND user_id = ? AND status = 'Open'
      `).run(booking.id, priced.voucherId, user.id);
      if (held.changes !== 1) throw fail(409, 'That reward was just used.');
    }
    if (priced.couponId) {
      const reserved = await db.prepare(`
        UPDATE referral_coupons SET status = 'Reserved', booking_id = ?
        WHERE id = ? AND user_id = ? AND status = 'Open'
      `).run(booking.id, priced.couponId, user.id);
      if (reserved.changes !== 1) throw fail(409, 'That referral coupon was just used.');
    }
  });
  await refreshStations();
  await db.prepare(`
    UPDATE waitlist SET status = 'Booked'
    WHERE user_id = ? AND booking_date = ? AND hardware_id = ? AND status = 'Offered'
  `).run(user.id, booking.booking_date, booking.hardware_id);
  const first = String(user.name || 'there').split(' ')[0];
  await queueNotification({
    userId: user.id,
    bookingId: booking.id,
    template: 'booking_confirmed',
    message: `Quantum Galaxy: ${first}, your ${booking.hardware_name}${booking.vr_turns ? ` with ${booking.vr_turns} VR turn${booking.vr_turns === 1 ? '' : 's'}` : ''} is reserved for ${booking.booking_date} at ${time12(booking.start_time)} (${hoursText(booking)}). Ref ${booking.booking_reference}. ₹${booking.final_amount} due at the lounge. Reply here to change it.`
  });
  return booking;
}

// "3h", or "4h, 1h of it free" when a tier's free hour follows the session.
function hoursText(booking) {
  return `${booking.duration_hours}h${booking.bonus_hours ? `, ${booking.bonus_hours}h of it free` : ''}`;
}

async function setBookingStatus(id, status, actorUserId = null) {
  const allowed = ['Checked-in', 'Completed', 'Cancelled'];
  if (!allowed.includes(status)) throw fail(400, 'Unknown status.');
  await db.transaction(async () => {
    const booking = await db.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
    if (!booking) throw fail(404, 'Reservation not found.');
    if (booking.status === 'Completed' || booking.status === 'Cancelled') throw fail(400, 'That reservation is already closed.');
    if (status === 'Checked-in' && booking.status !== 'Confirmed') throw fail(400, 'Only a confirmed reservation can be checked in.');
    if (status === 'Completed' && booking.status !== 'Checked-in') throw fail(400, 'Check the guest in before ending the session.');
    let awarded = booking.points_awarded;
    if (status === 'Completed' && !booking.points_awarded) {
      const member = await db.prepare('SELECT * FROM users WHERE id = ?').get(booking.user_id);
      const visits = member.total_visits + 1;
      const milestonePoints = visits % 5 === 0 ? 50 : 0;
      const earnedPoints = booking.points_earned + milestonePoints;
      const tierPoints = member.tier_points + earnedPoints;
      await db.prepare(`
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
        INSERT INTO loyalty_transactions (id, user_id, booking_id, points, xp_delta, actor_user_id, type, reason, created_at)
        VALUES (?, ?, ?, ?, ?, ?, 'earn', ?, ?)
      `);
      await addLedgerEntry.run(
        nid('tx'),
        member.id,
        booking.id,
        booking.points_earned,
        booking.points_earned,
        actorUserId,
        `${booking.duration_hours}h ${booking.hardware_name} (${booking.booking_reference})`,
        nowStamp()
      );
      if (milestonePoints) {
        await addLedgerEntry.run(
          nid('tx'),
          member.id,
          booking.id,
          milestonePoints,
          milestonePoints,
          actorUserId,
          '5-session milestone bonus',
          nowStamp()
        );
      }
      awarded = 1;
    }
    if (status === 'Completed') {
      if (booking.referral_coupon_id) {
        await db.prepare(`UPDATE referral_coupons SET status = 'Used', used_at = ? WHERE id = ? AND status = 'Reserved'`)
          .run(nowStamp(), booking.referral_coupon_id);
      }
      if (booking.voucher_id) {
        await db.prepare(`UPDATE vouchers SET status = 'Used', used_at = ?, used_by = ? WHERE id = ? AND status = 'Reserved'`)
          .run(nowStamp(), actorUserId, booking.voucher_id);
      }
      await qualifyReferral(booking.user_id, booking.id);
    }
    if (status === 'Cancelled' && booking.voucher_id) {
      await db.prepare(`UPDATE vouchers SET status = 'Open', booking_id = NULL WHERE id = ? AND status = 'Reserved'`)
        .run(booking.voucher_id);
    }
    if (status === 'Cancelled' && booking.referral_coupon_id) {
      await db.prepare(`UPDATE referral_coupons SET status = 'Open', booking_id = NULL WHERE id = ? AND status = 'Reserved'`)
        .run(booking.referral_coupon_id);
    }
    await db.prepare('UPDATE bookings SET status = ?, points_awarded = ? WHERE id = ?').run(status, awarded, booking.id);
  });
  await refreshStations();
  const updated = await db.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
  const member = await db.prepare('SELECT name FROM users WHERE id = ?').get(updated.user_id);
  const first = String(member?.name || 'there').split(' ')[0];
  if (status === 'Checked-in') {
    await queueNotification({
      userId: updated.user_id,
      bookingId: updated.id,
      template: 'session_started',
      message: `Quantum Galaxy: ${first}, you are checked in for ${updated.hardware_name} until ${endTime12(updated.start_time, updated.duration_hours)}. Settle at the desk when you finish.`
    });
  }
  if (status === 'Completed') {
    await queueNotification({
      userId: updated.user_id,
      bookingId: updated.id,
      template: 'session_complete',
      message: `Quantum Galaxy: payment recorded for ${updated.booking_reference}. +${updated.points_earned} points added to your pass. Thanks for playing — see you next time.`
    });
  }
  if (status === 'Cancelled') {
    await db.prepare(`
      UPDATE notifications SET status = 'Cancelled'
      WHERE booking_id = ? AND template IN ('booking_reminder', 'session_followup') AND status = 'Queued'
    `).run(updated.id);
    await queueNotification({
      userId: updated.user_id,
      bookingId: updated.id,
      template: 'booking_cancelled',
      message: `Quantum Galaxy: ${updated.booking_reference} on ${updated.booking_date} at ${time12(updated.start_time)} has been cancelled. The room is back on the floor.`
    });
    const stillAhead = updated.booking_date > todayISO()
      || (updated.booking_date === todayISO() && toMinutes(updated.start_time) > nowMinutes());
    if (stillAhead) await offerWaitlist(updated.booking_date, updated.start_time);
  }
  return updated;
}

// Moves a confirmed reservation to another open slot without re-pricing it. A tier's
// free hours are worked out again, as they depend on what follows at the new time.
async function rescheduleBooking(userId, bookingId, input = {}) {
  const booking = await db.prepare('SELECT * FROM bookings WHERE id = ?').get(bookingId);
  if (!booking || booking.user_id !== userId) throw fail(404, 'Reservation not found.');
  if (booking.status !== 'Confirmed') throw fail(400, 'Only a confirmed reservation can be moved.');
  const date = String(input.booking_date || '');
  if (!validISODate(date)) throw fail(400, 'Choose a valid date.');
  const today = todayISO();
  if (date < today) throw fail(400, 'That date has already passed.');
  if (date > shiftDate(180)) throw fail(400, 'Reservations open 180 days ahead.');
  const start = String(input.start_time || '');
  const booked = Number(booking.duration_hours) - booking.bonus_hours;
  const durationMinutes = Math.round(booked * 60);
  if (!slotStarts(durationMinutes, booking.hardware_id).includes(start)) {
    throw fail(400, 'That time is outside the hours for this booking.');
  }
  if (startHasGone(date, start)) throw startGone(start);
  if (date === booking.booking_date && start === booking.start_time) {
    throw fail(409, 'That is already your booking time.');
  }
  const owner = await db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  const tier = tierOf(owner.membership_tier);
  if (booking.monthly_hour && date.slice(0, 7) !== booking.booking_date.slice(0, 7)) await checkMonthlyHour(owner, tier, date, booking.id);
  const bonus = booking.hardware_id === 'ps5'
    ? await bonusHours({ tier, date, start, hours: booked, requested: input.bonus_hours, exceptBookingId: booking.id })
    : 0;
  const held = booked + bonus;
  await db.transaction(async () => {
    await lockRoom();
    const inTheWay = (await roomTakenOn(date)).find((other) => (
      other.id !== booking.id
      && overlaps(start, held, other.start_time, other.duration_hours)
    ));
    if (inTheWay) throw fail(409, takenMessage(inTheWay));
    await db.prepare('UPDATE bookings SET booking_date = ?, start_time = ?, duration_hours = ?, bonus_hours = ?, points_earned = ? WHERE id = ?')
      .run(date, start, held, bonus, sessionPoints(held), booking.id);
    await db.prepare(`DELETE FROM notifications WHERE booking_id = ? AND template = 'booking_reminder' AND status = 'Queued'`).run(booking.id);
  });
  await refreshStations();
  const updated = await db.prepare('SELECT * FROM bookings WHERE id = ?').get(booking.id);
  const member = await db.prepare('SELECT name FROM users WHERE id = ?').get(updated.user_id);
  const first = String(member?.name || 'there').split(' ')[0];
  await queueNotification({
    userId: updated.user_id,
    bookingId: updated.id,
    template: 'booking_moved',
    message: `Quantum Galaxy: ${first}, ${updated.booking_reference} has moved to ${updated.booking_date} at ${time12(updated.start_time)}. The room is held for your group — reply here if anything changes.`
  });
  return updated;
}

async function redeem(userId, rewardId) {
  const reward = await db.prepare('SELECT * FROM loyalty_rewards WHERE id = ? AND active = 1').get(rewardId);
  if (!reward) throw fail(400, 'This reward is not currently available.');
  try {
    return await claimReward(userId, reward);
  } catch (error) {
    // A second server can pass the check below at the same moment (during a deploy);
    // the unique key on reward_claims then refuses the second claim.
    if (isUniqueViolation(error)) throw fail(409, 'You have already claimed this reward. Each reward is available once per member.');
    throw error;
  }
}

async function claimReward(userId, reward) {
  return await db.transaction(async () => {
    const member = await db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    if (!member) throw fail(404, 'Member not found.');
    if (await db.prepare('SELECT 1 FROM reward_claims WHERE user_id = ? AND reward_id = ?').get(member.id, reward.id)) {
      throw fail(409, 'You have already claimed this reward. Each reward is available once per member.');
    }
    if (member.loyalty_points < reward.cost) {
      throw fail(400, `You need ${reward.cost} pts. Your balance is ${member.loyalty_points}.`);
    }
    await db.prepare('UPDATE users SET loyalty_points = loyalty_points - ? WHERE id = ?').run(reward.cost, member.id);
    await db.prepare(`
      INSERT INTO loyalty_transactions (id, user_id, booking_id, points, xp_delta, type, reason, created_at)
      VALUES (?, ?, NULL, ?, 0, 'redeem', ?, ?)
    `).run(nid('tx'), member.id, -reward.cost, `Redeemed ${reward.label}`, nowStamp());
    const createdAt = nowStamp();
    const voucher = {
      id: nid('vch'),
      user_id: member.id,
      reward_id: reward.id,
      label: reward.label,
      cost: reward.cost,
      kind: reward.kind,
      value: reward.value,
      status: 'Open',
      code: await newVoucherCode(),
      expires_at: `${shiftDate(90)} ${createdAt.slice(11)}`,
      created_at: createdAt
    };
    await db.prepare(`
      INSERT INTO vouchers (id, user_id, reward_id, label, cost, kind, value, status, code, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      voucher.id, voucher.user_id, voucher.reward_id, voucher.label, voucher.cost, voucher.kind, voucher.value,
      voucher.status, voucher.code, voucher.expires_at, voucher.created_at
    );
    await db.prepare(`
      INSERT INTO reward_claims (user_id, reward_id, voucher_id, claimed_at)
      VALUES (?, ?, ?, ?)
    `).run(member.id, reward.id, voucher.id, createdAt);
    return { user: publicUser(await db.prepare('SELECT * FROM users WHERE id = ?').get(member.id)), voucher };
  });
}

/**
 * At the desk, for a member who forgot to pick their reward while booking: takes it off
 * a booking that isn't paid yet, so what they pay and what goes into revenue agree.
 */
async function applyVoucherAtDesk(id, bookingId) {
  await expireOpenVouchers();
  const voucher = await db.prepare('SELECT * FROM vouchers WHERE id = ?').get(id);
  if (!voucher || voucher.status !== 'Open') throw fail(404, 'Open voucher not found.');
  if (voucher.kind === 'desk') throw fail(400, 'That reward is not money off a booking.');
  const booking = await db.prepare('SELECT * FROM bookings WHERE id = ? AND user_id = ?').get(String(bookingId || ''), voucher.user_id);
  if (!booking || !['Confirmed', 'Checked-in'].includes(booking.status)) throw fail(404, 'No open booking to take it off.');
  if (booking.promo_code || booking.referral_coupon_id || booking.voucher_id) throw fail(409, 'This booking already has a coupon.');
  let off = voucher.value;
  if (voucher.kind === 'hour') {
    const booked = booking.duration_hours - booking.bonus_hours;
    if (booking.monthly_hour + voucher.value > booked) throw fail(400, 'The booking is shorter than the free hours.');
    const rate = (booking.subtotal - booking.vr_amount) / booked;
    const charged = booking.subtotal - booking.monthly_discount;
    off = Math.round(rate * voucher.value * (1 - booking.tier_discount / charged));
  } else if (booking.final_amount <= off) {
    throw fail(400, `This coupon needs a booking above ₹${off}.`);
  }
  await db.transaction(async () => {
    const held = await db.prepare(`UPDATE vouchers SET status = 'Reserved', booking_id = ? WHERE id = ? AND status = 'Open'`).run(booking.id, voucher.id);
    if (held.changes !== 1) throw fail(409, 'That reward was just used.');
    await db.prepare(`
      UPDATE bookings SET voucher_id = ?, voucher_discount = ?, discount_applied = discount_applied + ?, final_amount = final_amount - ?
      WHERE id = ?
    `).run(voucher.id, off, off, off, booking.id);
  });
  return await db.prepare('SELECT * FROM bookings WHERE id = ?').get(booking.id);
}

async function markVoucherUsed(id, staffUserId) {
  const voucher = await db.prepare('SELECT * FROM vouchers WHERE id = ?').get(id);
  if (voucher?.status === 'Reserved') throw fail(409, 'This voucher is already on a booking. It is used when that is paid.');
  if (!voucher || voucher.status !== 'Open') throw fail(404, 'Open voucher not found.');
  const timestamp = nowStamp();
  if (voucher.expires_at && voucher.expires_at <= timestamp) {
    await db.prepare(`UPDATE vouchers SET status = 'Expired' WHERE id = ? AND status = 'Open'`).run(voucher.id);
    throw fail(410, 'This voucher has expired.');
  }
  const result = await db.prepare(`
    UPDATE vouchers SET status = 'Used', used_at = ?, used_by = ?
    WHERE id = ? AND status = 'Open'
  `).run(timestamp, staffUserId, voucher.id);
  if (result.changes !== 1) throw fail(409, 'This voucher was already reviewed.');
  return await db.prepare('SELECT * FROM vouchers WHERE id = ?').get(voucher.id);
}

async function loyaltySummary() {
  await expireOpenVouchers();
  const repeat = await db.prepare(`
    SELECT COUNT(*) AS active_members,
      COALESCE(SUM(CASE WHEN visits >= 2 THEN 1 ELSE 0 END), 0) AS repeat_members
    FROM (
      SELECT user_id, COUNT(*) AS visits
      FROM bookings
      WHERE status = 'Completed' AND booking_date >= ? AND booking_date <= ?
      GROUP BY user_id
    ) AS member_visits
  `).get(shiftDate(-90), todayISO());
  const balances = await db.prepare(`
    SELECT COALESCE(SUM(loyalty_points), 0) AS points_outstanding,
      COALESCE(SUM(tier_points), 0) AS lifetime_xp,
      COUNT(*) AS members
    FROM users WHERE role = 'member'
  `).get();
  const last30Days = `${shiftDate(-30)} 00:00`;
  const redemptions = await db.prepare(`
    SELECT COUNT(*) AS count, COALESCE(SUM(cost), 0) AS points_spent
    FROM vouchers WHERE created_at >= ?
  `).get(last30Days);
  const vouchers = Object.fromEntries((await db.prepare(`
    SELECT status, COUNT(*) AS count FROM vouchers GROUP BY status
  `).all()).map((row) => [row.status.toLowerCase(), row.count]));
  const rewards = await db.prepare(`
    SELECT r.id, r.label, r.cost, r.active, COUNT(v.id) AS claims,
      COALESCE(SUM(v.cost), 0) AS points_spent,
      SUM(CASE WHEN v.status = 'Used' THEN 1 ELSE 0 END) AS used,
      SUM(CASE WHEN v.status = 'Expired' THEN 1 ELSE 0 END) AS expired
    FROM loyalty_rewards r
    LEFT JOIN vouchers v ON v.reward_id = r.id
    GROUP BY r.id
    ORDER BY r.cost, r.label, r.row_seq
  `).all();
  return {
    members: balances.members,
    points_outstanding: balances.points_outstanding,
    lifetime_xp: balances.lifetime_xp,
    active_members_90d: repeat.active_members,
    repeat_members_90d: repeat.repeat_members,
    repeat_rate_90d: repeat.active_members
      ? Math.round((repeat.repeat_members / repeat.active_members) * 100)
      : 0,
    redemptions_30d: redemptions.count,
    points_spent_30d: redemptions.points_spent,
    vouchers,
    rewards
  };
}

async function nextMemberId() {
  const row = await db.prepare(`
    SELECT member_id FROM users
    WHERE member_id ~ '^QG-[0-9]{6}$'
    ORDER BY member_id DESC LIMIT 1
  `).get();
  const next = row ? Number(row.member_id.slice(3)) + 1 : 1;
  return `QG-${String(next).padStart(6, '0')}`;
}

async function seed() {
  if ((await db.prepare('SELECT COUNT(*) AS n FROM stations').get()).n > 0) return false;
  const insertStation = db.prepare(`
    INSERT INTO stations (id, station_code, station_name, hardware_type, status, display_specs, assigned_controllers, active_booking_ref, notes, last_cleaned)
    VALUES (?, ?, ?, ?, 'Available', ?, ?, NULL, ?, ?)
  `);
  for (const row of [
    ['st_ps5_01', 'PS5-01', 'PlayStation 5', 'PS5', 'Single screen setup', 4, 'One PS5 and one screen', ''],
    ['st_vr_01', 'VR-01', 'VR Setup', 'VR Headset', 'VR play area', 1, 'One VR setup', '']
  ]) await insertStation.run(...row);
  await refreshStations();
  return true;
}

const state = { seeded: false };

// Creates any missing tables, adds the starting data and repairs rows that predate
// a column. Every step is safe to repeat, so it runs on each start.
// Brings the database up to date and fills in the seeds. Only one process does
// this at a time: during a deploy the new server starts while the old one runs.
async function init() {
  await exclusive(SETUP_LOCK, prepareDatabase);
}

async function prepareDatabase() {
  await applySchema();

  // The two launch rewards said they could not be combined with a member discount; now they can.
  const newDetails = db.prepare('UPDATE loyalty_rewards SET details = ? WHERE id = ? AND details = ?');
  await newDetails.run(REWARD_SEEDS[0].details, 'credit50', '₹50 off one standard PS5 or VR booking. Cannot be combined with tier discounts or promo codes.');
  await newDetails.run(REWARD_SEEDS[1].details, 'hour', 'One complimentary hour on a standard booking. Cannot be combined with tier discounts or promo codes.');

  // A tier follows from lifetime XP, so a new threshold applies to everyone at once.
  const setTier = db.prepare('UPDATE users SET membership_tier = ? WHERE id = ?');
  for (const member of await db.prepare('SELECT id, tier_points, membership_tier FROM users').all()) {
    const tier = computeTier(member.tier_points);
    if (tier !== member.membership_tier) await setTier.run(tier, member.id);
  }

  // Avatars retired in the PS5-lineup refresh fall back to a current one.
  const setAvatar = db.prepare('UPDATE users SET avatar = ? WHERE id = ?');
  for (const member of await db.prepare('SELECT id, avatar FROM users').all()) {
    if (!AVATARS.includes(member.avatar)) await setAvatar.run(defaultAvatar(member.id), member.id);
  }

  const usersNeedingIdentity = await db.prepare("SELECT id, name, username, avatar FROM users WHERE username IS NULL OR username = '' OR avatar IS NULL OR avatar = ''").all();
  for (const member of usersNeedingIdentity) {
    const username = member.username || await uniqueUsername('', member.name);
    const avatar = member.avatar || defaultAvatar(member.id);
    await db.prepare('UPDATE users SET username = ?, avatar = ? WHERE id = ?').run(username, avatar, member.id);
  }

  const missingReferralCodes = await db.prepare("SELECT id FROM users WHERE referral_code IS NULL OR referral_code = ''").all();
  const setReferralCode = db.prepare('UPDATE users SET referral_code = ? WHERE id = ?');
  for (const member of missingReferralCodes) await setReferralCode.run(await newReferralCode(), member.id);

  const insertTournamentSeed = db.prepare(`
    INSERT INTO tournaments (id, title, game, format, starts_at, entry_fee, prize, capacity, status, accent, sort_order, team_size, station, match_minutes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Open', ?, ?, ?, 'PS5-01', 20)
    ON CONFLICT DO NOTHING
  `);
  for (const tournament of TOURNAMENT_SEEDS) {
    await insertTournamentSeed.run(
      tournament.id, tournament.title, tournament.game, tournament.format, tournament.starts_at,
      tournament.entry_fee, tournament.prize, tournament.capacity, tournament.accent, tournament.sort, tournament.team_size
    );
  }

  // Bring the three launch cups in line with the single-station monthly format once,
  // without overwriting any cup the desk creates or edits later.
  if (!await db.prepare("SELECT 1 FROM app_meta WHERE key = 'tournament_seed_v2'").get()) {
    const normalizeSeed = db.prepare(`
      UPDATE tournaments
      SET title = ?, game = ?, format = ?, starts_at = ?, entry_fee = ?, prize = ?, capacity = ?,
        team_size = ?, station = 'PS5-01', match_minutes = 20, accent = ?
      WHERE id = ? AND status = 'Open'
    `);
    for (const tournament of TOURNAMENT_SEEDS) {
      await normalizeSeed.run(
        tournament.title, tournament.game, tournament.format, tournament.starts_at,
        tournament.entry_fee, tournament.prize, tournament.capacity, tournament.team_size, tournament.accent, tournament.id
      );
    }
    await db.prepare("INSERT INTO app_meta (key, value) VALUES ('tournament_seed_v2', 'done')").run();
  }

  // Carry any registration made before the bracket system existed into the new table.
  if (!await db.prepare("SELECT 1 FROM app_meta WHERE key = 'tournament_registrations_v1'").get()) {
    await db.prepare(`
      INSERT INTO tournament_registrations (id, tournament_id, user_id, status, checked_in, created_at, approved_at)
      SELECT 'reg_' || substr(md5(random()::text || clock_timestamp()::text), 1, 12), tournament_id, user_id, 'Approved', 1, created_at, created_at
      FROM tournament_entries
      ON CONFLICT DO NOTHING
    `).run();
    await db.prepare("INSERT INTO app_meta (key, value) VALUES ('tournament_registrations_v1', 'done')").run();
  }

  // Football and wrestling cups became 2v2. One that has not been drawn yet takes the same
  // number of players as before, as half as many teams. Anyone already entered keeps their
  // entry, but needs a partner before the desk can confirm it. A drawn cup plays out as it is.
  if (!await db.prepare("SELECT 1 FROM app_meta WHERE key = 'tournament_teams_v1'").get()) {
    await db.transaction(async () => {
      const undrawn = (await db.prepare(`
        SELECT * FROM tournaments t
        WHERE t.team_size = 1 AND t.status IN ('Open', 'Closed')
          AND NOT EXISTS (SELECT 1 FROM tournament_matches m WHERE m.tournament_id = t.id)
      `).all()).filter((tournament) => teamSizeFor(tournament.game) === 2);
      for (const tournament of undrawn) {
        const teams = Math.max(2, Math.floor(tournament.capacity / 2));
        await db.prepare('UPDATE tournaments SET team_size = 2, capacity = ?, format = ? WHERE id = ?')
          .run(teams, `Single elimination · ${teams} teams of 2`, tournament.id);
        await db.prepare(`
          UPDATE tournament_registrations SET status = 'Pending', approved_at = NULL, checked_in = 0
          WHERE tournament_id = ? AND status = 'Approved'
        `).run(tournament.id);
      }
      // A free pass to the next round used to be saved as a 2–0 win over nobody.
      await db.exec(`
        UPDATE tournament_matches SET status = 'Bye', score1 = NULL, score2 = NULL
        WHERE status = 'Completed' AND (player1_registration_id IS NULL OR player2_registration_id IS NULL)
          AND winner_registration_id IS NOT NULL
          AND tournament_id IN (SELECT id FROM tournaments WHERE status != 'Completed')
      `);
      await db.prepare("INSERT INTO app_meta (key, value) VALUES ('tournament_teams_v1', 'done')").run();
    });
  }

  const insertRewardSeed = db.prepare(`
    INSERT INTO loyalty_rewards (id, label, cost, details, kind, value, active, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT DO NOTHING
  `);
  for (const reward of REWARD_SEEDS) {
    const timestamp = nowStamp();
    await insertRewardSeed.run(
      reward.id, reward.label, reward.cost, reward.details, reward.kind || 'desk', reward.value || 0, reward.active, timestamp, timestamp
    );
  }

  await db.prepare(`
    UPDATE vouchers
    SET reward_id = (SELECT id FROM loyalty_rewards WHERE loyalty_rewards.label = vouchers.label LIMIT 1)
    WHERE reward_id IS NULL
  `).run();

  const missingVoucherCodes = await db.prepare("SELECT id FROM vouchers WHERE code IS NULL OR code = ''").all();
  const setVoucherCode = db.prepare('UPDATE vouchers SET code = ? WHERE id = ?');
  for (const voucher of missingVoucherCodes) await setVoucherCode.run(await newVoucherCode(), voucher.id);

  // Vouchers from before expiry dates were stored run out 90 days after they were made.
  const undatedVouchers = await db.prepare('SELECT id, created_at FROM vouchers WHERE expires_at IS NULL AND created_at IS NOT NULL').all();
  const setVoucherExpiry = db.prepare('UPDATE vouchers SET expires_at = ? WHERE id = ?');
  for (const voucher of undatedVouchers) {
    const made = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}))?/.exec(voucher.created_at);
    await setVoucherExpiry.run(made && validISODate(made[1]) ? `${shiftDate(90, made[1])} ${made[2] || '00:00'}` : null, voucher.id);
  }

  await db.exec(`
    INSERT INTO reward_claims (user_id, reward_id, voucher_id, claimed_at)
    SELECT user_id, reward_id, id, created_at
    FROM vouchers
    WHERE reward_id IS NOT NULL
    ORDER BY created_at, row_seq
    ON CONFLICT DO NOTHING
  `);
  await db.prepare(`
    UPDATE vouchers SET status = 'Expired'
    WHERE status = 'Open' AND expires_at IS NOT NULL AND expires_at <= ?
  `).run(nowStamp());

  state.seeded = await seed();
}

async function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const expires = Date.now() + 14 * 24 * 60 * 60 * 1000;
  await db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(token, userId, expires);
  return token;
}

async function userFromToken(token) {
  if (!token) return null;
  return await db.prepare(`
    SELECT u.* FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token = ? AND s.expires_at > ?
  `).get(token, Date.now()) || null;
}

function ticketText(booking) {
  return [
    `Quantum Galaxy · ${booking.booking_reference}`,
    'Suite reservation',
    `Status: ${booking.status}`,
    `${booking.hardware_name} · ${booking.session_type}`,
    `${booking.booking_date} at ${time12(booking.start_time)}`,
    `Duration: ${hoursText(booking)}`,
    `Total: ₹${booking.final_amount}`
  ].join('\n');
}

module.exports = {
  db,
  init,
  prepareDatabase,
  state,
  isUniqueViolation,
  HARDWARE,
  TIERS,
  REFERRAL_MILESTONES,
  AVATARS,
  usernameBase,
  validUsername,
  usernameTaken,
  uniqueUsername,
  defaultAvatar,
  fail,
  computeTier,
  shiftDate,
  teamSizeFor,
  todayISO,
  nowStamp,
  time12,
  publicUser,
  hashPassword,
  verifyPassword,
  nid,
  nextMemberId,
  refreshStations,
  availability,
  roomBookingsOn,
  cupHoldsOn,
  cupHoldOn,
  overlaps,
  endTime12,
  lockRoom,
  priceBooking,
  createBooking,
  rescheduleBooking,
  setBookingStatus,
  redeem,
  listRewards,
  memberRewards,
  saveReward,
  markVoucherUsed,
  applyVoucherAtDesk,
  monthlyHoursUsed,
  expireOpenVouchers,
  loyaltySummary,
  createSession,
  userFromToken,
  ticketText,
  hardwareOfStation,
  physicalStations,
  newReferralCode,
  normalizeReferralCode,
  referralSummary,
  applyReferralCode,
  qualifyReferral,
  memberCoupons,
  expireReferralCoupons,
  joinWaitlist,
  listWaitlist,
  leaveWaitlist,
  offerWaitlist,
  expireWaitlistOffers,
  queueNotification,
  memberNotifications,
  listNotifications,
  notificationCounts,
  markNotificationSent,
  dispatchDueNotifications,
  flushQueuedNotifications,
  whatsappDeliveryConfigured,
  openTonight,
  REVIEW_URL
};
