const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { db, addMember } = require('./setup');
const app = require('../server');
const { computeTier, createSession, shiftDate } = require('../db');

const XP = { Rookie: 0, Gamer: 200, Elite: 500, 'Galaxy Legend': 1500 };
let server;
let base;
let staff;
let day = 1;

before(async () => {
  staff = await createSession(await addMember('perk_desk', 'staff'));
  server = await new Promise((resolve) => {
    const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
  });
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => server.close());

async function call(path, { token = staff, body } = {}) {
  const response = await fetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body)
  });
  return { status: response.status, data: await response.json() };
}

let made = 0;
async function member(tier, points = 0) {
  made += 1;
  const id = await addMember(`perk_${made}`);
  await db.prepare('UPDATE users SET tier_points = ?, membership_tier = ?, loyalty_points = ?, phone = ? WHERE id = ?')
    .run(XP[tier], tier, points, `+9190000${10000 + made}`, id);
  return { id, token: await createSession(id) };
}

/** An empty evening of its own for each test. */
const freshDay = () => shiftDate(day++);
const book = async (who, input) => await call('/bookings', {
  token: who.token,
  body: { player_count: 2, start_time: '16:00', duration_minutes: 60, ...input }
});
const slot = async (date, minutes, time) => (
  (await call(`/availability?date=${date}&hardware=ps5&duration_minutes=${minutes}`)).data.slots.find((s) => s.time === time)
);

test('Galaxy Legend starts at 1,500 XP', () => {
  assert.equal(computeTier(0), 'Rookie');
  assert.equal(computeTier(499), 'Gamer');
  assert.equal(computeTier(1000), 'Elite');
  assert.equal(computeTier(1499), 'Elite');
  assert.equal(computeTier(1500), 'Galaxy Legend');
});

test('bonus points from the desk follow the same tier limits', async () => {
  const who = await member('Elite');
  const give = async (from, points) => {
    await db.prepare('UPDATE users SET tier_points = ? WHERE id = ?').run(from, who.id);
    const { data } = await call(`/admin/members/${who.id}/bonus`, { body: { points, reason: 'Helped at the desk' } });
    return [data.user.tier_points, data.user.membership_tier];
  };
  assert.deepEqual(await give(990, 20), [1010, 'Elite']);
  assert.deepEqual(await give(1490, 9), [1499, 'Elite']);
  assert.deepEqual(await give(1490, 10), [1500, 'Galaxy Legend']);
});

test('the member discount is what the desk is owed, and Rookies pay the full rate', async () => {
  for (const [tier, due] of [['Rookie', 300], ['Gamer', 285], ['Elite', 270], ['Galaxy Legend', 255]]) {
    const { data } = await book(await member(tier), { booking_date: freshDay() });
    assert.equal(data.booking.final_amount, due, tier);
    assert.equal(data.booking.tier_discount, 300 - due, tier);
  }
});

test('Elite: a fourth hour booked makes the fifth free, only if the room is free', async () => {
  const elite = await member('Elite');
  const open = freshDay();
  assert.equal((await slot(open, 240, '16:00')).free_after, 4);
  const { data } = await book(elite, { booking_date: open, duration_minutes: 240 });
  assert.equal(data.booking.duration_hours, 5);
  assert.equal(data.booking.bonus_hours, 1);
  assert.equal(data.booking.final_amount, 1080);
  // The free hour is held: nobody else can start in it, and the next hour is open.
  assert.equal((await slot(open, 60, '20:00')).open, 0);
  assert.equal((await slot(open, 60, '21:00')).open, 1);

  const busy = freshDay();
  await book(await member('Rookie'), { booking_date: busy, start_time: '20:00' });
  assert.equal((await slot(busy, 240, '16:00')).free_after, 0);
  const four = (await book(elite, { booking_date: busy, duration_minutes: 240 })).data.booking;
  assert.equal(four.duration_hours, 4);
  assert.equal(four.bonus_hours, 0);
  assert.equal(four.final_amount, 1080);

  assert.equal((await book(elite, { booking_date: freshDay(), duration_minutes: 180 })).data.booking.bonus_hours, 0);
  // Closing time is a wall like any other.
  assert.equal((await book(elite, { booking_date: freshDay(), start_time: '20:00', duration_minutes: 240 })).data.booking.bonus_hours, 0);
});

test('Galaxy Legend: an hour free for every three booked', async () => {
  const legend = await member('Galaxy Legend');
  const three = (await book(legend, { booking_date: freshDay(), duration_minutes: 180 })).data.booking;
  assert.deepEqual([three.duration_hours, three.bonus_hours, three.final_amount], [4, 1, 765]);
  const six = (await book(legend, { booking_date: freshDay(), duration_minutes: 360 })).data.booking;
  assert.deepEqual([six.duration_hours, six.bonus_hours, six.final_amount], [8, 2, 1530]);
  const busy = freshDay();
  await book(await member('Rookie'), { booking_date: busy, start_time: '23:00' });
  assert.equal((await book(legend, { booking_date: busy, duration_minutes: 360 })).data.booking.bonus_hours, 1);
  for (const tier of ['Rookie', 'Gamer']) {
    assert.equal((await book(await member(tier), { booking_date: freshDay(), duration_minutes: 360 })).data.booking.bonus_hours, 0);
  }
});

test('a free hour can be turned down, and one that has gone is asked about again', async () => {
  const legend = await member('Galaxy Legend');
  assert.equal((await book(legend, { booking_date: freshDay(), duration_minutes: 180, bonus_hours: 0 })).data.booking.duration_hours, 3);
  const date = freshDay();
  await book(await member('Rookie'), { booking_date: date, start_time: '19:00' });
  assert.equal((await book(legend, { booking_date: date, duration_minutes: 180, bonus_hours: 1 })).status, 409);
  // Nobody can ask for more than their tier gives.
  assert.equal((await book(legend, { booking_date: freshDay(), duration_minutes: 180, bonus_hours: 2 })).status, 400);
  assert.equal((await book(await member('Rookie'), { booking_date: freshDay(), duration_minutes: 180, bonus_hours: 1 })).status, 400);
});

test('the monthly free hour: once a month, any group size, back again if cancelled', async () => {
  const legend = await member('Galaxy Legend');
  // Two days in one month, and one in the next.
  const soon = shiftDate(40);
  const month = soon.slice(0, 7);
  const [first, second] = [`${month}-10`, `${month}-11`];
  const next = shiftDate(75).slice(0, 7);
  const nextMonth = `${next === month ? shiftDate(100).slice(0, 7) : next}-10`;

  const free = (await book(legend, { booking_date: first, player_count: 4, monthly_hour: true })).data.booking;
  assert.deepEqual([free.subtotal, free.monthly_discount, free.final_amount], [400, 400, 0]);
  assert.deepEqual((await call('/me', { token: legend.token })).data.monthly_hours_used, [month]);
  assert.equal((await book(legend, { booking_date: second, monthly_hour: true })).status, 409);
  assert.equal((await book(legend, { booking_date: nextMonth, monthly_hour: true })).status, 201);

  await call(`/bookings/${free.id}/cancel`, { token: legend.token, body: {} });
  // Off a longer booking it takes one hour, and the 15% comes off the rest.
  const part = (await book(legend, { booking_date: second, duration_minutes: 120, monthly_hour: true })).data.booking;
  assert.deepEqual([part.monthly_discount, part.tier_discount, part.final_amount], [300, 45, 255]);
  // Moving it into a month whose hour is already used is refused.
  const moved = await call(`/bookings/${part.id}/reschedule`, { token: legend.token, body: { booking_date: nextMonth, start_time: '20:00' } });
  assert.equal(moved.status, 409);

  assert.equal((await book(await member('Elite'), { booking_date: freshDay(), monthly_hour: true })).status, 400);
});

test('the ₹50 credit is claimed for 100 points, taken off the price, and used once', async () => {
  const gamer = await member('Gamer', 100);
  const claimed = await call('/rewards/redeem', { token: gamer.token, body: { reward_id: 'credit50' } });
  const { voucher } = claimed.data;
  assert.deepEqual([voucher.kind, voucher.value, claimed.data.user.loyalty_points], ['credit', 50, 0]);
  const state = async () => await db.prepare('SELECT status, booking_id FROM vouchers WHERE id = ?').get(voucher.id);

  // 300, less 5%, less 50.
  const { booking } = (await book(gamer, { booking_date: freshDay(), voucher_id: voucher.id })).data;
  assert.deepEqual([booking.tier_discount, booking.voucher_discount, booking.discount_applied, booking.final_amount], [15, 50, 65, 235]);
  assert.equal((await state()).status, 'Reserved');
  assert.equal((await book(gamer, { booking_date: freshDay(), voucher_id: voucher.id })).status, 400);
  assert.equal((await call(`/admin/vouchers/${voucher.id}/use`, { body: {} })).status, 409);

  await call(`/bookings/${booking.id}/cancel`, { token: gamer.token, body: {} });
  assert.deepEqual({ ...await state() }, { status: 'Open', booking_id: null });

  const again = (await book(gamer, { booking_date: freshDay(), voucher_id: voucher.id })).data.booking;
  await call(`/admin/bookings/${again.id}/status`, { body: { status: 'Checked-in' } });
  await call(`/admin/bookings/${again.id}/status`, { body: { status: 'Completed' } });
  assert.equal((await state()).status, 'Used');
  assert.equal((await db.prepare('SELECT lifetime_spending FROM users WHERE id = ?').get(gamer.id)).lifetime_spending, 235);
});

test('one coupon a booking, and nobody else can spend it', async () => {
  const gamer = await member('Gamer', 100);
  const { voucher } = (await call('/rewards/redeem', { token: gamer.token, body: { reward_id: 'credit50' } })).data;
  await call('/admin/promo-codes', { body: { code: 'NIGHT20', discount_type: 'percentage', discount_value: 20, max_uses: 5, active: true } });
  assert.equal((await book(gamer, { booking_date: freshDay(), voucher_id: voucher.id, promo_code: 'NIGHT20' })).status, 400);
  assert.equal((await book(await member('Gamer'), { booking_date: freshDay(), voucher_id: voucher.id })).status, 400);
  assert.equal((await book(gamer, { booking_date: freshDay(), promo_code: 'NIGHT20' })).data.booking.final_amount, 225);
});

test('the desk can take a forgotten credit off a booking before it is paid', async () => {
  const gamer = await member('Gamer', 100);
  const { voucher } = (await call('/rewards/redeem', { token: gamer.token, body: { reward_id: 'credit50' } })).data;
  const { booking } = (await book(gamer, { booking_date: freshDay() })).data;
  const apply = async () => await call(`/admin/vouchers/${voucher.id}/apply`, { body: { booking_id: booking.id } });
  assert.equal((await call(`/admin/vouchers/${voucher.id}/apply`, { token: gamer.token, body: { booking_id: booking.id } })).status, 403);
  const { data } = await apply();
  assert.deepEqual([data.booking.voucher_discount, data.booking.discount_applied, data.booking.final_amount], [50, 65, 235]);
  assert.equal((await apply()).status, 404);
});

test('a free hour pass works the same way when the desk offers one', async () => {
  const saved = await call('/admin/rewards/hour', {
    body: { label: '1 free hour pass', cost: 250, details: 'One hour of a booking free.', active: true }
  });
  assert.deepEqual([saved.data.reward.kind, saved.data.reward.value], ['hour', 1]);
  const elite = await member('Elite', 250);
  const { voucher } = (await call('/rewards/redeem', { token: elite.token, body: { reward_id: 'hour' } })).data;
  // Two hours at 300: one is free, 10% off the other.
  const { booking } = (await book(elite, { booking_date: freshDay(), duration_minutes: 120, voucher_id: voucher.id })).data;
  assert.deepEqual([booking.voucher_discount, booking.tier_discount, booking.final_amount], [300, 30, 270]);
});

test('moving a booking works its free hour out again and keeps the price', async () => {
  const legend = await member('Galaxy Legend');
  const [open, busy] = [freshDay(), freshDay()];
  await book(await member('Rookie'), { booking_date: busy, start_time: '19:00' });
  const { booking } = (await book(legend, { booking_date: open, duration_minutes: 180 })).data;
  const move = async (date) => (await call(`/bookings/${booking.id}/reschedule`, { token: legend.token, body: { booking_date: date, start_time: '16:00' } })).data.booking;
  const there = await move(busy);
  assert.deepEqual([there.duration_hours, there.bonus_hours, there.points_earned, there.final_amount], [3, 0, 30, 765]);
  const back = await move(open);
  assert.deepEqual([back.duration_hours, back.bonus_hours, back.points_earned, back.final_amount], [4, 1, 40, 765]);
});

test('cups are never discounted, whatever the tier', async () => {
  const made = (await call('/admin/tournaments', {
    body: { title: 'Full Price', game: 'UFC 5', prize: 'A belt', entry_fee: 150, capacity: 4, starts_at: '', enabled: true }
  })).data.tournament;
  const legend = await member('Galaxy Legend', 100);
  const { voucher } = (await call('/rewards/redeem', { token: legend.token, body: { reward_id: 'credit50' } })).data;
  await call(`/tournaments/${made.id}/join`, { token: legend.token, body: { voucher_id: voucher.id, promo_code: 'NIGHT20', monthly_hour: true } });
  assert.equal((await call(`/tournaments/${made.id}`, { token: legend.token })).data.tournament.entry_fee, 150);
  assert.equal((await db.prepare('SELECT status FROM vouchers WHERE id = ?').get(voucher.id)).status, 'Open');
  assert.deepEqual((await call('/me', { token: legend.token })).data.monthly_hours_used, []);
});
