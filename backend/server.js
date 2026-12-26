const path = require('path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const express = require('express');
const cors = require('cors');
const QRCode = require('qrcode');
const ExcelJS = require('exceljs');

const dbApi = require('./db');
const { normPhone, phoneForms } = require('./phone');
const { readPassword, createPasswordReset, readPasswordReset, usePasswordReset, changePassword } = require('./passwords');
const { limit, note, waitFor, forget } = require('./limits');
const { createQueue, close: closeDatabase } = require('./pg');
const tournamentApi = require('./tournaments');

const {
  listTournaments, publicTournament, memberTournamentProfile, hallOfFame, joinTournament,
  withdrawRegistration, choosePartner, answerInvitation, checkIn, approveRegistration, setPartner, deskCheckIn,
  releaseUnclaimed, createTournament, updateTournament, setTournamentStatus, drawBracket, shuffleBracket,
  swapEntries, showBracket, hideBracket, clearBracket, setThirdPlace, delayMatches, startMatch, stopMatch, recordResult,
  undoResult, setMatchTime, scheduleQueue, replaceWithWaitlist, declareNoShow, bringBack, adminSnapshot, getTournament
} = tournamentApi;

const {
  db, init, state, isUniqueViolation, fail, todayISO, nowStamp, publicUser, hashPassword, verifyPassword, TIERS, computeTier,
  nid, nextMemberId, refreshStations, availability, priceBooking, createBooking, rescheduleBooking, setBookingStatus, redeem,
  listRewards, memberRewards, saveReward, markVoucherUsed, applyVoucherAtDesk, monthlyHoursUsed, expireOpenVouchers, loyaltySummary,
  createSession, userFromToken, ticketText, physicalStations,
  AVATARS, validUsername, usernameTaken, uniqueUsername, defaultAvatar,
  newReferralCode, referralSummary, applyReferralCode, memberCoupons,
  joinWaitlist, listWaitlist, leaveWaitlist, listNotifications, notificationCounts, markNotificationSent,
  memberNotifications, dispatchDueNotifications, flushQueuedNotifications, whatsappDeliveryConfigured, openTonight
} = dbApi;

const app = express();
const PORT = process.env.PORT || 4000;
// Wrong passwords an account takes before it has to wait, and sign-ups everybody
// together may try in the same quarter of an hour.
const WRONG_PASSWORDS = 10;
const SIGN_UPS = 200;

// One request at a time. With SQLite every query blocked the process, so a request
// ran start to finish before the next began. Postgres queries wait on the network,
// and two requests could interleave between a check and its write: two bookings for
// one hour, a promo code used past its limit. So each route's handlers, the sign-in
// check included, run through one queue, and so does the notification timer.
const serial = createQueue();

// Runs a route's handlers in order. Resolves true if the last one passed the
// request on with next(), false once a handler has answered.
async function runHandlers(handlers, req, res) {
  for (const handler of handlers) {
    let passed = false;
    let failure = null;
    await handler(req, res, (error) => {
      if (error) failure = error;
      else passed = true;
    });
    if (failure) throw failure;
    if (!passed) return false;
  }
  return true;
}

for (const method of ['get', 'post', 'delete']) {
  const register = app[method].bind(app);
  app[method] = (route, ...handlers) => {
    if (handlers.length === 0) return register(route); // app.get(name) reads a setting
    return register(route, (req, res, next) => {
      serial(() => runHandlers(handlers, req, res)).then((passed) => {
        if (passed) next();
      }, (error) => next(error));
    });
  };
}

app.disable('x-powered-by');
app.use(cors());
app.use(express.json({ limit: '80kb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (req.path.startsWith('/api') || req.path === '/' || req.path.endsWith('.html')) {
    res.setHeader('Cache-Control', 'no-store');
  }
  next();
});

function tokenFrom(req) {
  const header = req.headers.authorization || '';
  return header.startsWith('Bearer ') ? header.slice(7).trim() : '';
}

async function requireUser(req, res, next) {
  const user = await userFromToken(tokenFrom(req));
  if (!user) return res.status(401).json({ error: 'Sign in to continue.' });
  req.user = user;
  next();
}

async function requireStaff(req, res, next) {
  await requireUser(req, res, () => {
    if (req.user.role !== 'staff') return res.status(403).json({ error: 'Staff desk only.' });
    next();
  });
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

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return value;
}

async function freshUser(id) {
  return await db.prepare('SELECT * FROM users WHERE id = ?').get(id);
}

/** The account with this phone number, however it was typed. */
async function userByPhone(phone) {
  return await db.prepare('SELECT * FROM users WHERE phone = ANY(?) ORDER BY (phone = ?) DESC, row_seq LIMIT 1').get(phoneForms(phone), phone);
}

// Generates the 3-hour reminder and post-session follow-up, then (only when
// WhatsApp Cloud API keys are configured) sends anything still queued.
async function maintainNotifications() {
  try {
    await dispatchDueNotifications();
    flushQueuedNotifications().catch((error) => console.error('WhatsApp delivery failed:', error.message));
  } catch (error) {
    console.error('Notification loop failed:', error.message);
  }
}

app.get('/api/health', async (req, res) => {
  await refreshStations();
  await maintainNotifications();
  const counts = {
    members: (await db.prepare(`SELECT COUNT(*) AS n FROM users WHERE role = 'member'`).get()).n,
    stations: (await physicalStations()).length,
    open_reservations: (await db.prepare(`SELECT COUNT(*) AS n FROM bookings WHERE status IN ('Confirmed', 'Checked-in')`).get()).n,
    notifications: await notificationCounts()
  };
  res.json({
    status: 'online',
    service: 'Quantum Galaxy desk',
    today: todayISO(),
    seeded: state.seeded,
    whatsapp_delivery: whatsappDeliveryConfigured() ? 'live' : 'outbox',
    counts
  });
});

app.get('/api/stations', async (req, res) => {
  await refreshStations();
  const stations = (await physicalStations()).map(({ id, station_code, station_name, hardware_type, status, display_specs }) => ({
    id, station_code, station_name, hardware_type, status, display_specs
  }));
  res.json(stations);
});

app.get('/api/availability', async (req, res) => {
  await refreshStations();
  await maintainNotifications();
  const date = validDate(req.query.date);
  if (!date) throw fail(400, 'Choose a date.');
  res.json(await availability({
    date,
    hardwareId: req.query.hardware,
    durationMinutes: Number(req.query.duration_minutes || Number(req.query.duration || 2) * 60),
    exceptBookingId: String(req.query.moving || '')
  }));
});

app.get('/api/open-tonight', async (req, res) => {
  await refreshStations();
  await maintainNotifications();
  res.json(await openTonight());
});

app.post('/api/auth/register', async (req, res) => {
  limit('register', SIGN_UPS, 'A lot of people are joining right now. Try again in a few minutes.');
  const name = clean(req.body.name, 80);
  const email = clean(req.body.email, 150).toLowerCase();
  const phone = normPhone(req.body.phone);
  const requestedUsername = clean(req.body.username, 24).toLowerCase();
  const avatar = clean(req.body.avatar, 20).toLowerCase() || 'knight';
  if (name.length < 2) throw fail(400, 'Enter your name.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw fail(400, 'Enter a valid email.');
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) throw fail(400, 'Enter a real phone number.');
  const password = readPassword(req.body.password);
  if (requestedUsername && !validUsername(requestedUsername)) {
    throw fail(400, 'Usernames use 3–18 letters, numbers, or underscores.');
  }
  if (requestedUsername && await usernameTaken(requestedUsername)) throw fail(409, 'That username is already taken. Try another one.');
  if (!AVATARS.includes(avatar)) throw fail(400, 'Choose one of the available avatars.');
  const requestedReferral = clean(req.body.referral_code, 24).toUpperCase();
  const referrer = requestedReferral
    ? await db.prepare('SELECT id FROM users WHERE lower(referral_code) = lower(?)').get(requestedReferral)
    : null;
  if (requestedReferral && !referrer) {
    throw fail(400, 'That invite code was not found. Check it with the friend who invited you.');
  }
  const known = 'You already have an account with that email or phone. Sign in, or tap "Forgot password?" there.';
  if (await userByPhone(phone)) throw fail(409, known);
  const username = requestedUsername || await uniqueUsername('', name);
  try {
    const id = nid('usr');
    await db.prepare(`
      INSERT INTO users (
        id, name, email, phone, password_hash, role, membership_tier, loyalty_points, tier_points,
        member_id, username, avatar, total_visits, hours_played, lifetime_spending, created_at, referral_code
      ) VALUES (?, ?, ?, ?, ?, 'member', 'Rookie', 0, 0, ?, ?, ?, 0, 0, 0, ?, ?)
    `).run(id, name, email, phone, hashPassword(password), await nextMemberId(), username, avatar, todayISO(), await newReferralCode());
  } catch (error) {
    if (isUniqueViolation(error)) throw fail(409, known);
    throw error;
  }
  const user = await db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (referrer) await applyReferralCode(user.id, requestedReferral);
  const linked = await db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  res.status(201).json({ token: await createSession(linked.id), user: publicUser(linked) });
});

app.post('/api/auth/login', async (req, res) => {
  const raw = clean(req.body.identifier, 150);
  const email = raw.toLowerCase();
  const password = String(req.body.password || '');
  // A handle can be made of digits, so one entry may name two accounts: the password says which.
  const named = await db.prepare(`
    SELECT * FROM users WHERE lower(email) = ? OR phone = ANY(?) OR lower(member_id) = ? OR lower(username) = ?
    ORDER BY row_seq LIMIT 5
  `).all(email, phoneForms(raw), email, email.replace(/^@/, ''));
  // Only wrong passwords count, and only against the account they were tried on. A name
  // nobody has is treated the same, so the answer never tells which names exist.
  const triedOn = (row) => `login:${row.id}`;
  const tried = named.length ? named.map(triedOn) : [`login:${email}`];
  const waits = tried.map((key) => waitFor(key, WRONG_PASSWORDS));
  if (waits.every(Boolean)) {
    const wait = Math.min(...waits);
    throw fail(429, `Too many wrong passwords for this account. Try again in ${wait} minute${wait === 1 ? '' : 's'}, or tap "Forgot password?".`);
  }
  const user = named.find((row, i) => !waits[i] && verifyPassword(password, row.password_hash));
  if (!user) {
    tried.forEach(note);
    throw fail(401, 'Those details do not match an account.');
  }
  forget(triedOn(user));
  res.json({ token: await createSession(user.id), user: publicUser(user) });
});

app.post('/api/auth/logout', requireUser, async (req, res) => {
  await db.prepare('DELETE FROM sessions WHERE token = ?').run(tokenFrom(req));
  res.json({ ok: true });
});

// The token is 24 random bytes, so there is nothing to gain by guessing at these two.
app.post('/api/auth/reset/check', async (req, res) => {
  res.json(await readPasswordReset(req.body.token));
});

app.post('/api/auth/reset', async (req, res) => {
  const { userId, token } = await usePasswordReset(req.body.token, req.body.password);
  forget(`login:${userId}`);
  res.json({ token, user: publicUser(await freshUser(userId)) });
});

app.post('/api/me/password', requireUser, async (req, res) => {
  limit(`password:${req.user.id}`, 10);
  await changePassword(req.user, tokenFrom(req), req.body);
  res.json({ ok: true });
});

app.get('/api/username-available', async (req, res) => {
  const username = clean(req.query.username, 24).toLowerCase();
  if (!validUsername(username)) {
    return res.json({ username, available: false, reason: 'Use 3–18 letters, numbers, or underscores.' });
  }
  const available = !await usernameTaken(username);
  res.json({ username, available, suggestion: available ? username : await uniqueUsername(username, username) });
});

app.post('/api/me/profile', requireUser, async (req, res) => {
  const username = clean(req.body.username, 24).toLowerCase();
  const avatar = clean(req.body.avatar, 20).toLowerCase();
  if (!validUsername(username)) throw fail(400, 'Usernames use 3–18 letters, numbers, or underscores.');
  if (await usernameTaken(username, req.user.id)) throw fail(409, 'That username is already taken. Try another one.');
  if (!AVATARS.includes(avatar)) throw fail(400, 'Choose one of the available avatars.');
  await db.prepare('UPDATE users SET username = ?, avatar = ? WHERE id = ?').run(username, avatar, req.user.id);
  res.json({ user: publicUser(await freshUser(req.user.id)) });
});

app.get('/api/me', requireUser, async (req, res) => {
  const user = await freshUser(req.user.id);
  await maintainNotifications();
  await expireOpenVouchers();
  const vouchers = await db.prepare(`
    SELECT id, reward_id, label, cost, kind, value, booking_id, status, code, expires_at, used_at, created_at
    FROM vouchers WHERE user_id = ? ORDER BY created_at DESC, row_seq DESC
  `).all(user.id);
  const promotions = await db.prepare(`
    SELECT id, title, message, updated_at FROM promotions
    WHERE active = 1 ORDER BY updated_at DESC, row_seq DESC LIMIT 10
  `).all();
  res.json({
    user: publicUser(user),
    vouchers,
    tiers: TIERS,
    rewards: await memberRewards(user.id),
    promotions,
    referrals: await referralSummary(user.id),
    coupons: await memberCoupons(user.id),
    // The months whose free hour is taken (Galaxy Legend).
    monthly_hours_used: await monthlyHoursUsed(user.id),
    waitlist: await listWaitlist(user.id),
    notifications: await memberNotifications(user.id)
  });
});

app.get('/api/me/referrals', requireUser, async (req, res) => {
  res.json(await referralSummary(req.user.id));
});

app.post('/api/me/referrals/apply', requireUser, async (req, res) => {
  limit(`referral:${req.user.id}`, 12);
  res.json({
    referrals: await applyReferralCode(req.user.id, req.body.code),
    user: publicUser(await freshUser(req.user.id))
  });
});

app.get('/api/me/waitlist', requireUser, async (req, res) => {
  res.json(await listWaitlist(req.user.id));
});

app.post('/api/waitlist', requireUser, async (req, res) => {
  limit(`waitlist:${req.user.id}`, 20);
  const result = await joinWaitlist(req.user, req.body || {});
  res.status(result.already ? 200 : 201).json(result);
});

app.post('/api/waitlist/:id/cancel', requireUser, async (req, res) => {
  res.json(await leaveWaitlist(req.user.id, req.params.id));
});

app.post('/api/coupons/validate', requireUser, async (req, res) => {
  const price = await priceBooking(req.user, req.body || {});
  if (!price.couponId) throw fail(400, 'Choose a referral coupon.');
  res.json({
    coupon_id: price.couponId,
    label: price.couponLabel,
    subtotal: price.subtotal,
    tier_discount: price.tierDiscount,
    coupon_discount: price.couponDiscount,
    total: price.finalAmount
  });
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
    const booking = await db.prepare(`
      SELECT booking_reference FROM bookings
      WHERE id = ? AND user_id = ? AND status IN ('Confirmed', 'Checked-in')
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

app.get('/api/me/bookings', requireUser, async (req, res) => {
  res.json(await db.prepare('SELECT * FROM bookings WHERE user_id = ? ORDER BY booking_date DESC, start_time DESC, row_seq DESC').all(req.user.id));
});

app.get('/api/me/ledger', requireUser, async (req, res) => {
  res.json(await db.prepare(`
    SELECT l.*, staff.name AS actor_name
    FROM loyalty_transactions l
    LEFT JOIN users staff ON staff.id = l.actor_user_id
    WHERE l.user_id = ?
    ORDER BY l.created_at DESC, l.row_seq DESC
    LIMIT 100
  `).all(req.user.id));
});

app.post('/api/bookings', requireUser, async (req, res) => {
  const booking = await createBooking(req.user, req.body || {});
  res.status(201).json({
    booking,
    user: publicUser(await freshUser(req.user.id)),
    message: ticketText(booking)
  });
});

app.post('/api/promo-codes/validate', requireUser, async (req, res) => {
  const price = await priceBooking(req.user, req.body || {});
  if (!price.promoId) throw fail(400, 'Enter a promo code.');
  res.json({
    code: price.promoCode,
    subtotal: price.subtotal,
    tier_discount: price.tierDiscount,
    promo_discount: price.promoDiscount,
    discount_type: price.promo.discount_type,
    discount_value: price.promo.discount_value,
    total_discount: price.discount,
    total: price.finalAmount
  });
});

app.post('/api/bookings/:id/cancel', requireUser, async (req, res) => {
  const booking = await db.prepare('SELECT * FROM bookings WHERE id = ?').get(req.params.id);
  if (!booking || (booking.user_id !== req.user.id && req.user.role !== 'staff')) throw fail(404, 'Reservation not found.');
  if (booking.status !== 'Confirmed') throw fail(400, 'Only an active reservation can be cancelled.');
  res.json({ booking: await setBookingStatus(booking.id, 'Cancelled') });
});

app.post('/api/bookings/:id/reschedule', requireUser, async (req, res) => {
  res.json({ booking: await rescheduleBooking(req.user.id, req.params.id, req.body || {}) });
});

app.post('/api/rewards/redeem', requireUser, async (req, res) => {
  res.json(await redeem(req.user.id, req.body.reward_id));
});

app.get('/api/tournaments', async (req, res) => {
  const viewer = await userFromToken(tokenFrom(req));
  res.json({
    tournaments: await listTournaments(viewer?.id || null),
    hall_of_fame: await hallOfFame()
  });
});

app.get('/api/tournaments/:id', async (req, res) => {
  const viewer = await userFromToken(tokenFrom(req));
  const tournament = await getTournament(req.params.id);
  // The desk can look at a cup that is switched off, to share a winner after it has left the site.
  const seen = tournament.enabled || viewer?.role === 'staff';
  if (!seen || tournament.status === 'Hidden') throw fail(404, 'This cup is not on at the moment.');
  res.json({
    tournament: await publicTournament(tournament, viewer?.id || null),
    hall_of_fame: await hallOfFame()
  });
});

app.post('/api/tournaments/:id/join', requireUser, async (req, res) => {
  const result = await joinTournament(req.user.id, req.params.id, { partner: clean(req.body?.partner, 40) });
  res.status(result.already ? 200 : 201).json({
    ok: true,
    status: result.status,
    waitlisted: result.status === 'Waitlist',
    already: result.already,
    tournament: await publicTournament(result.tournament, req.user.id)
  });
});

app.post('/api/tournaments/:id/partner', requireUser, async (req, res) => {
  res.json({ ok: true, ...await choosePartner(req.user.id, req.params.id, { partner: clean(req.body?.partner, 40) }) });
});

app.post('/api/tournaments/:id/invitations/:registrationId', requireUser, async (req, res) => {
  const answer = clean(req.body?.answer, 10);
  if (!['accept', 'decline'].includes(answer)) throw fail(400, 'Accept or decline the invitation.');
  res.json({ ok: true, ...await answerInvitation(req.user.id, req.params.id, req.params.registrationId, answer === 'accept') });
});

app.post('/api/tournaments/:id/withdraw', requireUser, async (req, res) => {
  res.json({ ok: true, ...await withdrawRegistration(req.user.id, req.params.id) });
});

app.post('/api/tournaments/:id/check-in', requireUser, async (req, res) => {
  res.json({ ok: true, ...await checkIn(req.user.id, req.params.id) });
});

app.get('/api/me/tournaments', requireUser, async (req, res) => {
  res.json(await memberTournamentProfile(req.user.id));
});

/* ---------------------------------------------------- tournament desk (staff) */

app.get('/api/admin/tournaments', requireStaff, async (req, res) => {
  res.json(await adminSnapshot());
});

app.post('/api/admin/tournaments', requireStaff, async (req, res) => {
  res.status(201).json({ ok: true, tournament: await createTournament(req.body || {}) });
});

app.post('/api/admin/tournaments/:id', requireStaff, async (req, res) => {
  res.json({ ok: true, tournament: await updateTournament(req.params.id, req.body || {}) });
});

app.post('/api/admin/tournaments/:id/release', requireStaff, async (req, res) => {
  res.json({ ok: true, ...await releaseUnclaimed(req.params.id) });
});

app.post('/api/admin/tournaments/:id/status', requireStaff, async (req, res) => {
  const status = clean(req.body.status, 20);
  res.json({ ok: true, ...await setTournamentStatus(req.params.id, status) });
});

app.post('/api/admin/tournaments/:id/bracket', requireStaff, async (req, res) => {
  const { id } = req.params;
  const action = clean(req.body.action, 20) || 'draw';
  if (action === 'draw') return res.json(await drawBracket(id));
  if (action === 'shuffle') return res.json(await shuffleBracket(id));
  if (action === 'swap') return res.json(await swapEntries(id, clean(req.body.one, 40), clean(req.body.two, 40)));
  if (action === 'show') return res.json(await showBracket(id));
  if (action === 'hide') return res.json(await hideBracket(id));
  if (action === 'clear') return res.json(await clearBracket(id));
  if (action === 'third-place') return res.json(await setThirdPlace(id, req.body.on === true));
  if (action === 'late') return res.json(await delayMatches(id, Number(req.body.minutes)));
  throw fail(400, 'Unknown bracket action.');
});

app.post('/api/admin/tournaments/:id/schedule', requireStaff, async (req, res) => {
  const startAt = String(req.body.start_at || '').trim().replace('T', ' ');
  res.json({ ok: true, ...await scheduleQueue(req.params.id, startAt) });
});

app.post('/api/admin/tournaments/:id/registrations/:registrationId', requireStaff, async (req, res) => {
  const action = clean(req.body.action, 20);
  const tournamentId = req.params.id;
  const registrationId = req.params.registrationId;
  if (action === 'approve') return res.json({ ok: true, ...await approveRegistration(tournamentId, registrationId, true) });
  if (action === 'reject') return res.json({ ok: true, ...await approveRegistration(tournamentId, registrationId, false) });
  if (action === 'replace') {
    return res.json({ ok: true, ...await replaceWithWaitlist(tournamentId, registrationId, clean(req.body.waitlist_registration_id, 40)) });
  }
  if (action === 'no-show') return res.json({ ok: true, ...await declareNoShow(tournamentId, registrationId) });
  if (action === 'here') return res.json({ ok: true, ...await bringBack(tournamentId, registrationId) });
  if (action === 'partner') return res.json({ ok: true, ...await setPartner(tournamentId, registrationId, clean(req.body.partner, 40)) });
  if (action === 'check-in') return res.json({ ok: true, ...await deskCheckIn(tournamentId, registrationId, true) });
  if (action === 'undo-check-in') return res.json({ ok: true, ...await deskCheckIn(tournamentId, registrationId, false) });
  throw fail(400, 'Unknown tournament action.');
});

app.post('/api/admin/tournaments/:id/matches/:matchId', requireStaff, async (req, res) => {
  const action = clean(req.body.action, 20);
  const tournamentId = req.params.id;
  const matchId = req.params.matchId;
  if (action === 'start') return res.json({ ok: true, ...await startMatch(tournamentId, matchId) });
  if (action === 'stop') return res.json({ ok: true, ...await stopMatch(tournamentId, matchId) });
  if (action === 'time') {
    const scheduledAt = String(req.body.scheduled_at || '').trim().replace('T', ' ');
    return res.json({ ok: true, ...await setMatchTime(tournamentId, matchId, scheduledAt) });
  }
  if (action === 'result') return res.json({ ok: true, ...await recordResult(tournamentId, matchId, req.body || {}) });
  if (action === 'undo') return res.json({ ok: true, ...await undoResult(tournamentId, matchId) });
  throw fail(400, 'Unknown match action.');
});

app.get('/api/admin/overview', requireStaff, async (req, res) => {
  await refreshStations();
  await maintainNotifications();
  await expireOpenVouchers();
  const date = validDate(req.query.date) || todayISO();
  const bookings = await db.prepare('SELECT * FROM bookings WHERE booking_date = ? ORDER BY start_time, hardware_id, row_seq').all(date);
  const active = bookings.filter((booking) => !['Cancelled', 'Rejected'].includes(booking.status));
  // Money counts once the desk has confirmed the payment, which is what marks a booking
  // Completed. Until then it is only due, however sure the booking is.
  const paid = active.filter((booking) => booking.status === 'Completed');
  const due = active.filter((booking) => booking.status !== 'Completed');
  const total = (list) => list.reduce((sum, booking) => sum + booking.final_amount, 0);
  res.json({
    date,
    today: todayISO(),
    stats: {
      active: active.length,
      checked_in: active.filter((booking) => booking.status === 'Checked-in').length,
      revenue: total(paid),
      due: total(due),
      members: (await db.prepare(`SELECT COUNT(*) AS n FROM users WHERE role = 'member'`).get()).n
    },
    loyalty: await loyaltySummary(),
    referrals: {
      pending: (await db.prepare(`SELECT COUNT(*) AS n FROM referrals WHERE status = 'Pending'`).get()).n,
      qualified: (await db.prepare(`SELECT COUNT(*) AS n FROM referrals WHERE status = 'Qualified'`).get()).n,
      coupons_open: (await db.prepare(`SELECT COUNT(*) AS n FROM referral_coupons WHERE status = 'Open'`).get()).n,
      coupons_used: (await db.prepare(`SELECT COUNT(*) AS n FROM referral_coupons WHERE status = 'Used'`).get()).n
    },
    waitlist: await db.prepare(`
      SELECT w.*, u.name AS member_name, u.member_id, u.phone
      FROM waitlist w JOIN users u ON u.id = w.user_id
      WHERE w.status IN ('Waiting', 'Offered')
      ORDER BY w.booking_date, w.hardware_id, w.row_seq
    `).all(),
    notifications: await listNotifications({ status: 'Queued' }),
    notification_counts: await notificationCounts(),
    rewards: await listRewards(false),
    loyalty_activity: await db.prepare(`
      SELECT l.id, l.points, l.xp_delta, l.reason, l.created_at,
        member.name AS member_name, member.member_id, staff.name AS staff_name
      FROM loyalty_transactions l
      JOIN users member ON member.id = l.user_id
      LEFT JOIN users staff ON staff.id = l.actor_user_id
      WHERE l.type = 'bonus'
      ORDER BY l.created_at DESC, l.row_seq DESC LIMIT 50
    `).all(),
    bookings,
    vouchers: await db.prepare(`
      SELECT v.id, v.reward_id, v.label, v.cost, v.kind, v.value, v.status, v.code, v.expires_at,
        v.used_at, v.created_at, u.name AS member_name, u.member_id,
        staff.name AS used_by_name
      FROM vouchers v JOIN users u ON u.id = v.user_id
      LEFT JOIN users staff ON staff.id = v.used_by
      ORDER BY CASE v.status WHEN 'Open' THEN 0 WHEN 'Expired' THEN 1 ELSE 2 END, v.created_at DESC, v.row_seq DESC
      LIMIT 100
    `).all(),
    promo_codes: await db.prepare('SELECT * FROM promo_codes ORDER BY created_at DESC, row_seq DESC').all(),
    promotions: await db.prepare('SELECT * FROM promotions ORDER BY updated_at DESC, row_seq DESC').all(),
    stations: await physicalStations(),
    peripherals: await db.prepare('SELECT * FROM peripherals ORDER BY serial_number').all(),
    cafe: (await db.prepare('SELECT * FROM cafe_items ORDER BY category, name').all()).map((item) => ({
      ...item,
      low: item.stock_quantity <= item.reorder_threshold
    }))
  });
});

app.post('/api/admin/members/walkin', requireStaff, async (req, res) => {
  const name = clean(req.body.name, 80);
  const phone = normPhone(req.body.phone);
  const email = clean(req.body.email, 150).toLowerCase();
  if (name.length < 2) throw fail(400, 'Enter the customer name.');
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) throw fail(400, 'Enter a real phone number.');
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw fail(400, 'Enter a valid email or leave it blank.');
  if (await userByPhone(phone)) {
    throw fail(409, 'A customer with that phone number already exists. Search for their member ID instead.');
  }
  if (email && await db.prepare('SELECT 1 FROM users WHERE lower(email) = ?').get(email)) {
    throw fail(409, 'A customer with that email already exists. Search for their member ID instead.');
  }
  const temporaryPassword = crypto.randomBytes(12).toString('hex');
  const memberEmail = email || `${digits}@walkin.quantumgalaxy.lounge`;
  const id = nid('usr');
  try {
    await db.prepare(`
      INSERT INTO users (
        id, name, email, phone, password_hash, role, membership_tier, loyalty_points, tier_points,
        member_id, username, avatar, total_visits, hours_played, lifetime_spending, created_at, referral_code
      ) VALUES (?, ?, ?, ?, ?, 'member', 'Rookie', 0, 0, ?, ?, ?, 0, 0, 0, ?, ?)
    `).run(id, name, memberEmail, phone, hashPassword(temporaryPassword), await nextMemberId(), await uniqueUsername('', name), defaultAvatar(id), todayISO(), await newReferralCode());
  } catch (error) {
    if (isUniqueViolation(error)) throw fail(409, 'A customer with those details already exists.');
    throw error;
  }
  res.status(201).json({
    member: publicUser(await freshUser(id)),
    temporary_password: temporaryPassword
  });
});

app.post('/api/admin/walkin', requireStaff, async (req, res) => {
  const name = clean(req.body.name, 80);
  const phone = normPhone(req.body.phone);
  if (name.length < 2) throw fail(400, 'Enter the guest name.');
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) throw fail(400, 'Enter a real phone number.');
  let member = await userByPhone(phone);
  let temporaryPassword = null;
  if (!member) {
    temporaryPassword = `Walk-${nid('pw').slice(-8)}`;
    const email = `${digits}@walkin.quantumgalaxy.lounge`;
    const walkinId = nid('usr');
    await db.prepare(`
      INSERT INTO users (
        id, name, email, phone, password_hash, role, membership_tier, loyalty_points, tier_points,
        member_id, username, avatar, total_visits, hours_played, lifetime_spending, created_at, referral_code
      ) VALUES (?, ?, ?, ?, ?, 'member', 'Rookie', 0, 0, ?, ?, ?, 0, 0, 0, ?, ?)
    `).run(walkinId, name, email, phone, hashPassword(temporaryPassword), await nextMemberId(), await uniqueUsername('', name), defaultAvatar(walkinId), todayISO(), await newReferralCode());
    member = await db.prepare('SELECT * FROM users WHERE phone = ?').get(phone);
  }
  const booking = await createBooking(member, {
    hardware_id: req.body.hardware_id,
    player_count: Number(req.body.player_count || 1),
    vr_turns: Number(req.body.vr_turns || 0),
    booking_date: req.body.booking_date,
    start_time: req.body.start_time,
    duration_minutes: Number(req.body.duration_minutes || Number(req.body.duration_hours || 1) * 60),
    promo_code: req.body.promo_code,
    monthly_hour: req.body.monthly_hour,
    channel: 'lounge'
  }, { running: true });
  // Phone bookings are held as Confirmed; a guest standing at the counter can be
  // checked in in the same step.
  const settled = req.body.check_in === false || req.body.check_in === 'later'
    ? booking
    : await setBookingStatus(booking.id, 'Checked-in', req.user.id);
  res.status(201).json({
    booking: settled,
    member: publicUser(await freshUser(member.id)),
    temporary_password: temporaryPassword
  });
});

app.post('/api/admin/bookings/:id/status', requireStaff, async (req, res) => {
  res.json({ booking: await setBookingStatus(req.params.id, req.body.status, req.user.id) });
});

app.post('/api/admin/stations/:id/status', requireStaff, async (req, res) => {
  const status = req.body.status;
  if (!['Available', 'Cleaning', 'Maintenance'].includes(status)) throw fail(400, 'Unknown station status.');
  const station = await db.prepare('SELECT * FROM stations WHERE id = ?').get(req.params.id);
  if (!station) throw fail(404, 'Station not found.');
  if (['Cleaning', 'Maintenance'].includes(status) && ['Reserved', 'In-Session'].includes(station.status)) {
    throw fail(409, 'A reserved or active setup cannot be taken offline.');
  }
  const cleaned = status === 'Cleaning' ? nowStamp() : station.last_cleaned;
  await db.prepare('UPDATE stations SET status = ?, last_cleaned = ?, active_booking_ref = NULL WHERE id = ?').run(status, cleaned, station.id);
  if (status === 'Available') await refreshStations();
  res.json(await db.prepare('SELECT * FROM stations WHERE id = ?').get(station.id));
});

app.post('/api/admin/peripherals/:id', requireStaff, async (req, res) => {
  const item = await db.prepare('SELECT * FROM peripherals WHERE id = ?').get(req.params.id);
  if (!item) throw fail(404, 'Peripheral not found.');
  const battery = Number(req.body.battery_pct);
  const condition = clean(req.body.condition, 40);
  if (!Number.isInteger(battery) || battery < 0 || battery > 100) throw fail(400, 'Battery must be 0 to 100.');
  if (!['Flawless', 'Good', 'Needs Charging', 'Drift / Needs Repair'].includes(condition)) throw fail(400, 'Unknown condition.');
  await db.prepare('UPDATE peripherals SET battery_pct = ?, condition = ? WHERE id = ?').run(battery, condition, item.id);
  res.json(await db.prepare('SELECT * FROM peripherals WHERE id = ?').get(item.id));
});

app.post('/api/admin/cafe/:id/sell', requireStaff, async (req, res) => {
  const quantity = Number(req.body.quantity || 1);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) throw fail(400, 'Sell between 1 and 20.');
  const item = await db.prepare('SELECT * FROM cafe_items WHERE id = ?').get(req.params.id);
  if (!item) throw fail(404, 'Item not found.');
  if (item.stock_quantity < quantity) throw fail(400, `Only ${item.stock_quantity} left.`);
  await db.prepare('UPDATE cafe_items SET stock_quantity = stock_quantity - ?, sold_count = sold_count + ? WHERE id = ?').run(quantity, quantity, item.id);
  await db.prepare(`
    INSERT INTO cafe_orders (id, user_id, item_id, quantity, unit_price, total_amount, created_at)
    VALUES (?, NULL, ?, ?, ?, ?, ?)
  `).run(nid('ord'), item.id, quantity, item.selling_price, item.selling_price * quantity, nowStamp());
  const updated = await db.prepare('SELECT * FROM cafe_items WHERE id = ?').get(item.id);
  res.json({ ...updated, low: updated.stock_quantity <= updated.reorder_threshold });
});

app.post('/api/admin/cafe/:id/restock', requireStaff, async (req, res) => {
  const quantity = Number(req.body.quantity || 10);
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 200) throw fail(400, 'Restock between 1 and 200.');
  const item = await db.prepare('SELECT * FROM cafe_items WHERE id = ?').get(req.params.id);
  if (!item) throw fail(404, 'Item not found.');
  await db.prepare('UPDATE cafe_items SET stock_quantity = stock_quantity + ? WHERE id = ?').run(quantity, item.id);
  const updated = await db.prepare('SELECT * FROM cafe_items WHERE id = ?').get(item.id);
  res.json({ ...updated, low: updated.stock_quantity <= updated.reorder_threshold });
});

app.post('/api/admin/cafe/restock-all', requireStaff, async (req, res) => {
  await db.prepare('UPDATE cafe_items SET stock_quantity = stock_quantity + 10').run();
  res.json({ ok: true });
});

app.post('/api/admin/scan', requireStaff, async (req, res) => {
  const raw = clean(req.body.query, 80);
  const query = raw.toLowerCase();
  const ticketBooking = await db.prepare(`
    SELECT * FROM bookings
    WHERE lower(booking_reference) = ? AND status IN ('Confirmed', 'Checked-in')
  `).get(query);
  const member = ticketBooking
    ? await db.prepare('SELECT * FROM users WHERE id = ?').get(ticketBooking.user_id)
    : await db.prepare(`
      SELECT * FROM users
      WHERE lower(member_id) = ? OR phone = ANY(?) OR lower(email) = ? OR lower(username) = ?
      ORDER BY (lower(member_id) = ?) DESC, (phone = ANY(?)) IS TRUE DESC, row_seq LIMIT 1
    `).get(query, phoneForms(raw), query, query.replace(/^@/, ''), query, phoneForms(raw));
  if (!member) throw fail(404, 'No member matches that.');
  const today = todayISO();
  const reservation = ticketBooking || await db.prepare(`
    SELECT * FROM bookings
    WHERE user_id = ? AND booking_date = ? AND status IN ('Confirmed', 'Checked-in')
    ORDER BY start_time, row_seq LIMIT 1
  `).get(member.id, today) || null;
  await expireOpenVouchers();
  const vouchers = await db.prepare(`
    SELECT id, reward_id, label, cost, kind, value, status, code, expires_at, created_at
    FROM vouchers WHERE user_id = ? AND status = 'Open'
  `).all(member.id);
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
        rows: await db.prepare(`
          SELECT id, member_id, name, email, phone, role, membership_tier, loyalty_points, tier_points,
            total_visits, hours_played, lifetime_spending, created_at
          FROM users ORDER BY created_at, row_seq
        `).all()
      },
      {
        name: 'Bookings',
        columns: [
          ['Booking ID', 'id'], ['Account ID', 'user_id'], ['Station ID', 'station_id'], ['Hardware ID', 'hardware_id'],
          ['Reference', 'booking_reference'], ['Member ID', 'member_id'], ['Customer', 'customer_name'],
          ['Phone', 'customer_phone'], ['Service', 'hardware_name'], ['Session', 'session_type'],
          ['VR turns', 'vr_turns'], ['VR amount', 'vr_amount'],
          ['Date', 'booking_date'], ['Start time', 'start_time'], ['Duration hours', 'duration_hours'], ['Free hours in it', 'bonus_hours'],
          ['Status', 'status'], ['Channel', 'channel'], ['Subtotal', 'subtotal'],
          ['Discount', 'discount_applied'], ['Member discount', 'tier_discount'], ['Monthly free hour', 'monthly_discount'],
          ['Reward', 'voucher_discount'], ['Referral coupon', 'referral_discount'],
          ['Promo code', 'promo_code'], ['Promo discount', 'promo_discount'],
          ['Final amount', 'final_amount'],
          ['Points earned', 'points_earned'], ['Points awarded', 'points_awarded'], ['Created at', 'created_at']
        ],
        rows: await db.prepare(`
          SELECT b.id, b.user_id, b.station_id, b.hardware_id, b.booking_reference, u.member_id, b.customer_name, b.customer_phone, b.hardware_name,
            b.session_type, b.vr_turns, b.vr_amount, b.booking_date, b.start_time, b.duration_hours, b.bonus_hours, b.status, b.channel,
            b.subtotal, b.discount_applied, b.tier_discount, b.monthly_discount, b.voucher_discount, b.referral_discount, b.promo_code, b.promo_discount,
            b.final_amount, b.points_earned, b.points_awarded, b.created_at
          FROM bookings b JOIN users u ON u.id = b.user_id
          ORDER BY b.booking_date, b.start_time, b.row_seq
        `).all()
      },
      {
        name: 'Points ledger',
        columns: [
          ['Transaction ID', 'id'], ['Account ID', 'user_id'], ['Member ID', 'member_id'], ['Customer', 'name'], ['Phone', 'phone'],
          ['Booking ID', 'booking_id'],
          ['Booking reference', 'booking_reference'], ['Points delta', 'points'], ['XP delta', 'xp_delta'],
          ['Type', 'type'], ['Reason', 'reason'], ['Changed by', 'staff_name'], ['Created at', 'created_at']
        ],
        rows: await db.prepare(`
          SELECT l.id, l.user_id, u.member_id, u.name, u.phone, l.booking_id, b.booking_reference,
            l.points, l.xp_delta, l.type, l.reason, staff.name AS staff_name, l.created_at
          FROM loyalty_transactions l JOIN users u ON u.id = l.user_id
          LEFT JOIN bookings b ON b.id = l.booking_id
          LEFT JOIN users staff ON staff.id = l.actor_user_id
          ORDER BY l.created_at, l.row_seq
        `).all()
      },
      {
        name: 'Vouchers',
        columns: [
          ['Voucher ID', 'id'], ['Account ID', 'user_id'], ['Member ID', 'member_id'], ['Customer', 'name'], ['Phone', 'phone'],
          ['Reward', 'label'], ['Points cost', 'cost'], ['Voucher code', 'code'], ['Status', 'status'],
          ['Expires at', 'expires_at'], ['Used at', 'used_at'], ['Used by', 'staff_name'], ['Created at', 'created_at']
        ],
        rows: await db.prepare(`
          SELECT v.id, v.user_id, u.member_id, u.name, u.phone, v.label, v.cost, v.code, v.status,
            v.expires_at, v.used_at, staff.name AS staff_name, v.created_at
          FROM vouchers v JOIN users u ON u.id = v.user_id
          LEFT JOIN users staff ON staff.id = v.used_by
          ORDER BY v.created_at, v.row_seq
        `).all()
      },
      {
        name: 'Reward catalogue',
        columns: [
          ['Reward ID', 'id'], ['Name', 'label'], ['Points cost', 'cost'], ['Details', 'details'],
          ['Active', 'active'], ['Created by', 'created_by_name'], ['Updated by', 'updated_by_name'],
          ['Created at', 'created_at'], ['Updated at', 'updated_at']
        ],
        rows: await db.prepare(`
          SELECT r.*, creator.name AS created_by_name, editor.name AS updated_by_name
          FROM loyalty_rewards r
          LEFT JOIN users creator ON creator.id = r.created_by
          LEFT JOIN users editor ON editor.id = r.updated_by
          ORDER BY r.cost, r.label, r.row_seq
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

app.post('/api/admin/members/:id/password-reset', requireStaff, async (req, res) => {
  res.status(201).json(await createPasswordReset(req.params.id, req.user.id));
});

app.post('/api/admin/members/:id/bonus', requireStaff, async (req, res) => {
  const points = Number(req.body.points);
  if (!Number.isInteger(points) || points < 1 || points > 200) throw fail(400, 'Bonus must be 1 to 200 points.');
  const reason = clean(req.body.reason, 120);
  if (reason.length < 3) throw fail(400, 'Enter a reason for this adjustment.');
  const member = await db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!member) throw fail(404, 'Member not found.');
  await db.transaction(async () => {
    const tierPoints = member.tier_points + points;
    await db.prepare('UPDATE users SET loyalty_points = loyalty_points + ?, tier_points = ?, membership_tier = ? WHERE id = ?').run(
      points, tierPoints, computeTier(tierPoints), member.id
    );
    await db.prepare(`
      INSERT INTO loyalty_transactions (id, user_id, booking_id, points, xp_delta, actor_user_id, type, reason, created_at)
      VALUES (?, ?, NULL, ?, ?, ?, 'bonus', ?, ?)
    `).run(nid('tx'), member.id, points, points, req.user.id, reason, nowStamp());
  });
  res.json({ user: publicUser(await freshUser(member.id)) });
});

app.post('/api/admin/rewards', requireStaff, async (req, res) => {
  const reward = await saveReward({
    kind: req.body.kind,
    value: req.body.value,
    label: clean(req.body.label, 100),
    cost: req.body.cost,
    details: clean(req.body.details, 400),
    active: req.body.active === true || req.body.active === 'true' || req.body.active === 'on'
  }, req.user.id);
  res.status(201).json({ reward });
});

app.post('/api/admin/rewards/:id', requireStaff, async (req, res) => {
  const reward = await saveReward({
    id: req.params.id,
    kind: req.body.kind,
    value: req.body.value,
    label: clean(req.body.label, 100),
    cost: req.body.cost,
    details: clean(req.body.details, 400),
    active: req.body.active === true || req.body.active === 'true' || req.body.active === 'on'
  }, req.user.id);
  res.json({ reward });
});

app.post('/api/admin/promo-codes', requireStaff, async (req, res) => {
  const promo = promoCodeInput(req.body || {});
  const id = nid('promo');
  const timestamp = nowStamp();
  try {
    await db.prepare(`
      INSERT INTO promo_codes (id, code, discount_type, discount_value, max_uses, active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, promo.code, promo.discountType, promo.discountValue, promo.maxUses, promo.active, timestamp, timestamp);
  } catch (error) {
    if (isUniqueViolation(error)) throw fail(409, 'That promo code already exists.');
    throw error;
  }
  res.status(201).json({ promo_code: await db.prepare('SELECT * FROM promo_codes WHERE id = ?').get(id) });
});

app.post('/api/admin/promo-codes/:id', requireStaff, async (req, res) => {
  const existing = await db.prepare('SELECT * FROM promo_codes WHERE id = ?').get(req.params.id);
  if (!existing) throw fail(404, 'Promo code not found.');
  const promo = promoCodeInput(req.body || {});
  if (promo.maxUses < existing.uses_count) throw fail(400, 'Maximum redemptions cannot be lower than uses already recorded.');
  try {
    await db.prepare(`
      UPDATE promo_codes
      SET code = ?, discount_type = ?, discount_value = ?, max_uses = ?, active = ?, updated_at = ?
      WHERE id = ?
    `).run(promo.code, promo.discountType, promo.discountValue, promo.maxUses, promo.active, nowStamp(), existing.id);
  } catch (error) {
    if (isUniqueViolation(error)) throw fail(409, 'That promo code already exists.');
    throw error;
  }
  res.json({ promo_code: await db.prepare('SELECT * FROM promo_codes WHERE id = ?').get(existing.id) });
});

app.delete('/api/admin/promo-codes/:id', requireStaff, async (req, res) => {
  const result = await db.prepare('DELETE FROM promo_codes WHERE id = ?').run(req.params.id);
  if (!result.changes) throw fail(404, 'Promo code not found.');
  res.json({ ok: true });
});

app.post('/api/admin/promotions', requireStaff, async (req, res) => {
  const promotion = promotionInput(req.body || {});
  const id = nid('news');
  const timestamp = nowStamp();
  await db.prepare(`
    INSERT INTO promotions (id, title, message, active, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(id, promotion.title, promotion.message, promotion.active, timestamp, timestamp);
  res.status(201).json({ promotion: await db.prepare('SELECT * FROM promotions WHERE id = ?').get(id) });
});

app.post('/api/admin/promotions/:id', requireStaff, async (req, res) => {
  const existing = await db.prepare('SELECT * FROM promotions WHERE id = ?').get(req.params.id);
  if (!existing) throw fail(404, 'Promotion not found.');
  const promotion = promotionInput(req.body || {});
  await db.prepare(`
    UPDATE promotions SET title = ?, message = ?, active = ?, updated_at = ? WHERE id = ?
  `).run(promotion.title, promotion.message, promotion.active, nowStamp(), existing.id);
  res.json({ promotion: await db.prepare('SELECT * FROM promotions WHERE id = ?').get(existing.id) });
});

app.delete('/api/admin/promotions/:id', requireStaff, async (req, res) => {
  const result = await db.prepare('DELETE FROM promotions WHERE id = ?').run(req.params.id);
  if (!result.changes) throw fail(404, 'Promotion not found.');
  res.json({ ok: true });
});

app.post('/api/admin/vouchers/:id/apply', requireStaff, async (req, res) => {
  res.json({ booking: await applyVoucherAtDesk(req.params.id, req.body.booking_id) });
});

app.post('/api/admin/vouchers/:id/use', requireStaff, async (req, res) => {
  res.json({ voucher: await markVoucherUsed(req.params.id, req.user.id) });
});

app.get('/api/admin/notifications', requireStaff, async (req, res) => {
  const status = clean(req.query.status, 20) || 'Queued';
  res.json({ notifications: await listNotifications({ status }), counts: await notificationCounts() });
});

app.post('/api/admin/notifications/:id/sent', requireStaff, async (req, res) => {
  res.json({ notification: await markNotificationSent(req.params.id, req.user.id) });
});

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Not found.' });
});

app.use('/backend', (req, res) => {
  res.status(404).json({ error: 'Not found.' });
});

// The frontend is served by Next.js (web/). Legacy paths redirect cleanly.
const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:3000';
app.get('/player.html', (req, res) => res.redirect(302, `${FRONTEND_URL}/player`));
app.get('/tournament.html', (req, res) => res.redirect(302, `${FRONTEND_URL}/arena`));
app.get(['/', '/index.html'], (req, res) => res.redirect(302, FRONTEND_URL));

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid request body.' });
  const status = error.status || 500;
  if (status === 500) console.error(error);
  res.status(status).json({ error: status === 500 ? 'Something went wrong at the desk.' : error.message });
});

async function start() {
  await serial(init);
  const server = app.listen(PORT, () => {
    console.log(`Quantum Galaxy desk  http://localhost:${PORT}`);
    if (state.seeded) console.log('Seeded a fresh lounge database.');
    console.log(`WhatsApp delivery: ${whatsappDeliveryConfigured() ? 'live' : 'staff outbox (set WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID to send automatically)'}`);
  });
  server.on('error', (error) => {
    console.error(error.message);
    process.exit(1);
  });
  // Render stops the old server with SIGTERM during a deploy: finish open requests,
  // then close the database connections.
  const stop = () => server.close(() => closeDatabase().finally(() => process.exit(0)));
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
  await serial(maintainNotifications);
  setInterval(() => serial(maintainNotifications), 60 * 1000).unref();
}

if (require.main === module) {
  start().catch((error) => {
    console.error('Could not start the desk:', error.message);
    process.exit(1);
  });
}

module.exports = app;
