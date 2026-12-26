const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { db, addMember } = require('./setup');
const app = require('../server');
const { createSession, todayISO } = require('../db');

let server;
let base;
let staff;

before(async () => {
  staff = await createSession(await addMember('front_desk', 'staff'));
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

test('revenue only counts bookings whose payment the desk has confirmed', async () => {
  const today = todayISO();
  const insert = db.prepare(`
    INSERT INTO bookings (id, booking_reference, user_id, hardware_id, hardware_name, session_type, booking_date, start_time,
      duration_hours, status, customer_name, customer_phone, subtotal, discount_applied, final_amount, points_earned, created_at)
    VALUES (?, ?, ?, 'ps5', 'PS5', '2 players', ?, ?, 1, ?, 'Guest', '0', ?, 0, ?, 10, ?)
  `);
  const guest = await addMember('guest');
  for (const [id, start, status, amount] of [['b1', '16:00', 'Confirmed', 300], ['b2', '18:00', 'Checked-in', 400], ['b3', '20:00', 'Cancelled', 200]]) {
    await insert.run(id, `REF-${id}`, guest, today, start, status, amount, amount, today);
  }
  const stats = async () => (await call(`/admin/overview?date=${today}`)).data.stats;

  let now = await stats();
  assert.equal(now.revenue, 0);
  assert.equal(now.due, 700);

  assert.equal((await call('/admin/bookings/b1/status', { body: { status: 'Completed' } })).status, 400);
  await call('/admin/bookings/b1/status', { body: { status: 'Checked-in' } });
  assert.equal((await stats()).revenue, 0);

  await call('/admin/bookings/b2/status', { body: { status: 'Completed' } });
  now = await stats();
  assert.equal(now.revenue, 400);
  assert.equal(now.due, 300);
  // Confirming it twice does not count it twice.
  assert.equal((await call('/admin/bookings/b2/status', { body: { status: 'Completed' } })).status, 400);
  assert.equal((await stats()).revenue, 400);
});

test('a cup runs over the API, from the switch to the result', async () => {
  const players = [];
  for (const name of ['ann', 'ben', 'cai', 'dee']) players.push({ name, token: await createSession(await addMember(name)) });
  const made = await call('/admin/tournaments', {
    body: { title: 'Tag Night', game: 'WWE 2K26', prize: 'A belt', entry_fee: 100, capacity: 2, starts_at: '', enabled: false }
  });
  assert.equal(made.status, 201);
  const cup = `/tournaments/${made.data.tournament.id}`;
  assert.equal((await call(cup, { token: players[0].token })).status, 404);
  assert.equal((await call(cup)).data.tournament.on_site, false);
  assert.equal((await call(`/admin${cup}`, { token: players[0].token, body: { enabled: true } })).status, 403);
  await call(`/admin${cup}`, { body: { enabled: true } });
  assert.equal((await call(cup)).data.tournament.registration_open, true);

  await call(`${cup}/join`, { token: players[0].token, body: { partner: 'ben' } });
  const invited = (await call(cup, { token: players[1].token })).data.tournament.you.invitations[0];
  assert.equal(invited.username, 'ann');
  assert.equal((await call(`${cup}/invitations/${invited.registration_id}`, { token: players[2].token, body: { answer: 'accept' } })).status, 409);
  await call(`${cup}/invitations/${invited.registration_id}`, { token: players[1].token, body: { answer: 'accept' } });
  await call(`${cup}/join`, { token: players[2].token, body: {} });
  await call(`${cup}/join`, { token: players[3].token, body: {} });

  const desk = async () => {
    const { data } = await call('/admin/tournaments');
    const mine = (row) => row.tournament_id === made.data.tournament.id;
    return { registrations: data.registrations.filter(mine), matches: data.matches.filter(mine) };
  };
  for (const row of (await desk()).registrations.filter((entry) => entry.status === 'Pending')) {
    assert.equal((await call(`/admin${cup}/registrations/${row.id}`, { body: { action: 'approve' } })).status, 200);
  }
  assert.equal((await call(`/admin${cup}/bracket`, { body: {} })).data.matches, 1);
  const [match] = (await desk()).matches;
  // A draft until the desk shows it.
  assert.deepEqual((await call(cup)).data.tournament.bracket.rounds, []);
  assert.equal((await call(`/admin${cup}/bracket`, { token: players[0].token, body: { action: 'show' } })).status, 403);
  assert.equal((await call(`/admin${cup}/bracket`, { body: { action: 'deal' } })).status, 400);
  const swap = { action: 'swap', one: match.player1_registration_id, two: match.player2_registration_id };
  assert.equal((await call(`/admin${cup}/bracket`, { body: swap })).status, 200);
  assert.equal((await desk()).matches[0].player1_name, match.player2_name);
  assert.equal((await call(`/admin${cup}/bracket`, { body: { action: 'late', minutes: 10 } })).data.matches, 1);
  assert.equal((await call(`/admin${cup}/bracket`, { body: { action: 'show' } })).status, 200);
  assert.equal((await call(cup)).data.tournament.bracket.rounds.length, 1);
  await call(`/admin${cup}/matches/${match.id}`, { body: { action: 'start' } });
  // The desk's form sends the score alone; the higher one wins.
  const cai = (await desk()).matches[0].player1_name.includes('@cai') ? 1 : 2;
  await call(`/admin${cup}/matches/${match.id}`, { body: { action: 'result', score1: cai === 1 ? 1 : 0, score2: cai === 1 ? 0 : 1 } });
  const done = (await call(cup)).data.tournament;
  assert.equal(done.status, 'Completed');
  assert.equal(done.champion.username, 'cai');
  assert.equal(done.champion.partner.username, 'dee');
  // Off the site, the desk still has the winners to share; nobody else sees the cup.
  assert.deepEqual((await call('/admin/tournaments')).data.tournaments.find((row) => row.id === made.data.tournament.id).champions.map((who) => who.username), ['cai', 'dee']);
  // Just won, so it is the first cup at the desk; a day later it goes below the ones to come.
  assert.equal((await call('/admin/tournaments')).data.tournaments[0].id, made.data.tournament.id);
  await db.prepare("UPDATE tournaments SET completed_at = '2020-01-05 21:00' WHERE id = ?").run(made.data.tournament.id);
  assert.equal((await call('/admin/tournaments')).data.tournaments.at(-1).id, made.data.tournament.id);
  await call(`/admin${cup}`, { body: { enabled: false } });
  assert.equal((await call(cup)).data.tournament.champion.username, 'cai');
  assert.equal((await call(cup, { token: players[0].token })).status, 404);
  assert.equal((await call(cup, { token: '' })).status, 404);
});

test('the public cup list has no ranking of members and their XP', async () => {
  const { status, data } = await call('/tournaments', { token: '' });
  assert.equal(status, 200);
  assert.deepEqual(Object.keys(data).sort(), ['hall_of_fame', 'tournaments']);
});
