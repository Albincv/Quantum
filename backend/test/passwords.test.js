const { test, describe, before, after, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const { db, addMember } = require('./setup');
const { hashPassword, createSession } = require('../db');
const { whatsappNumber, phoneForms } = require('../phone');
const app = require('../server');

const START = Date.parse('2027-03-01T12:00:00+05:30');
let server;
let staff;
let n = 0;

/** Calls the API as a device would, with the session it is signed in with. */
async function call(path, body, session) {
  const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', ...(session ? { Authorization: `Bearer ${session}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  return { status: response.status, ...await response.json() };
}

async function account({ phone, password = 'the old one', role = 'member' } = {}) {
  n += 1;
  const id = await addMember(`player_${n}`, role);
  await db.prepare('UPDATE users SET phone = ?, password_hash = ? WHERE id = ?')
    .run(phone === undefined ? `+9190000${30000 + n}` : phone, hashPassword(password), id);
  return { ...await db.prepare('SELECT * FROM users WHERE id = ?').get(id), session: await createSession(id) };
}
const linkFor = async (member) => await call(`/api/admin/members/${member.id}/password-reset`, {}, staff.session);
const signsIn = async (identifier, password) => (await call('/api/auth/login', { identifier, password })).status === 200;
const at = (minutes) => mock.timers.setTime(START + minutes * 60_000);

before(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => { server.once('listening', resolve); });
});
after(() => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }));
beforeEach(async () => {
  mock.timers.reset();
  mock.timers.enable({ apis: ['Date'], now: START });
  staff = await account({ role: 'staff' });
});

describe('a forgotten password', () => {
  test('a link from the desk sets a new one, signs this device in and every other one out', async () => {
    const member = await account();
    const made = await linkFor(member);
    assert.equal(made.status, 201);
    assert.deepEqual([made.phone, made.expires_at], [member.phone, '2027-03-01 13:00']);
    const { token } = made;
    assert.ok(await signsIn(member.email, 'the old one'), 'the old password works until the link is used');

    const whose = await call('/api/auth/reset/check', { token });
    assert.deepEqual(whose, { status: 200, first_name: member.name, member_id: member.member_id });

    const done = await call('/api/auth/reset', { token, password: 'a brand new one' });
    assert.equal(done.status, 200);
    assert.equal(done.user.id, member.id);
    assert.equal(done.user.password_hash, undefined);
    assert.equal((await call('/api/me', undefined, done.token)).user.id, member.id);
    assert.equal((await call('/api/me', undefined, member.session)).status, 401);
    assert.ok(!await signsIn(member.email, 'the old one'));
    assert.ok(await signsIn(member.email, 'a brand new one'));
  });

  test('it works once, for an hour, and only the newest one', async () => {
    const member = await account();
    const first = (await linkFor(member)).token;
    const { token } = await linkFor(member);
    assert.equal((await call('/api/auth/reset/check', { token: first })).status, 410);
    // A password that is too short doesn't use the link up.
    assert.equal((await call('/api/auth/reset', { token, password: 'short' })).status, 400);
    assert.equal((await call('/api/auth/reset', { token, password: 'x'.repeat(73) })).status, 400);
    at(59);
    assert.equal((await call('/api/auth/reset', { token, password: 'a brand new one' })).status, 200);
    const again = await call('/api/auth/reset', { token, password: 'another new one' });
    assert.equal(again.status, 410);
    assert.match(again.error, /already been used, or its hour is up/);
    assert.ok(await signsIn(member.email, 'a brand new one'));

    const late = (await linkFor(member)).token;
    at(59 + 60);
    assert.equal((await call('/api/auth/reset', { token: late, password: 'another new one' })).status, 410);
    for (const nothing of [undefined, '', 'made-up', { a: 1 }]) {
      assert.equal((await call('/api/auth/reset', { token: nothing, password: 'another new one' })).status, 410);
    }
  });

  test('two taps at once set one password', async () => {
    const member = await account();
    const { token } = await linkFor(member);
    const both = await Promise.all(['first new one', 'second new one'].map((password) => call('/api/auth/reset', { token, password })));
    assert.deepEqual(both.map((row) => row.status).sort(), [200, 410]);
  });

  test('only staff make links, never for staff, and never without a number to send them to', async () => {
    const member = await account();
    const path = `/api/admin/members/${member.id}/password-reset`;
    assert.equal((await call(path, {})).status, 401);
    assert.equal((await call(path, {}, member.session)).status, 403);
    assert.equal((await linkFor(staff)).status, 403);
    assert.equal((await linkFor({ id: 'usr_nobody' })).status, 404);
    assert.equal((await linkFor(await account({ phone: null }))).status, 409);
    assert.equal((await linkFor(await account({ phone: '12345' }))).status, 409);
  });

  test('the token itself is nowhere in the database', async () => {
    const member = await account();
    const { token } = await linkFor(member);
    const row = await db.prepare('SELECT * FROM password_resets WHERE user_id = ?').get(member.id);
    assert.ok(!JSON.stringify(row).includes(token));
    assert.equal(row.created_by, staff.id);
    assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM notifications WHERE message LIKE ?').get(`%${token}%`)).n, 0);
  });
});

test('a member changes a password they know: this device stays, the others go, and a waiting link stops', async () => {
  const member = await account();
  const other = await createSession(member.id);
  const { token } = await linkFor(member);
  const change = (current, password) => call('/api/me/password', { current, password }, member.session);
  assert.equal((await change('a wrong one', 'a brand new one')).status, 400);
  assert.equal((await change('the old one', 'short')).status, 400);
  assert.equal((await call('/api/me/password', { current: 'the old one', password: 'a brand new one' })).status, 401);
  assert.equal((await call('/api/me', undefined, other)).status, 200);
  assert.equal((await change('the old one', 'a brand new one')).status, 200);
  assert.equal((await call('/api/me', undefined, member.session)).status, 200);
  assert.equal((await call('/api/me', undefined, other)).status, 401);
  assert.equal((await call('/api/auth/reset/check', { token })).status, 410);
  assert.ok(await signsIn(member.member_id, 'a brand new one'));
});

describe('one phone number, however it is typed', () => {
  test('what WhatsApp needs, and the ways it may be kept', () => {
    for (const typed of ['90000 12345', '+91 90000-12345', '919000012345', '09000012345', '0091 9000012345']) {
      assert.equal(whatsappNumber(typed), '919000012345', typed);
      assert.ok(phoneForms(typed).includes('9000012345'), typed);
    }
    assert.equal(whatsappNumber('+971 50 123 4567'), '971501234567');
    assert.ok(!phoneForms('+971501234567').includes('501234567'));
    assert.deepEqual([whatsappNumber(null), whatsappNumber('12345')], ['', '12345']);
  });

  test('it signs in, is found at the desk, and is one account', async () => {
    const member = await account({ phone: '9000054321' });
    assert.ok(await signsIn('+91 90000 54321', 'the old one'));
    assert.ok(await signsIn('9000054321', 'the old one'));
    for (const query of ['+919000054321', '09000054321', member.email.toUpperCase(), `@${member.username}`, member.member_id]) {
      assert.equal((await call('/api/admin/scan', { query }, staff.session)).member?.id, member.id, query);
    }
    const again = await call('/api/auth/register', {
      name: 'Same Person', email: 'same.person@example.com', phone: '+919000054321', password: 'some password'
    });
    assert.equal(again.status, 409);
    assert.match(again.error, /Forgot password/);
    const { member: walkedIn, temporary_password } = await call('/api/admin/walkin', {
      name: 'Same Person', phone: '+91 9000054321', booking_date: '2027-03-01', start_time: '18:00', duration_minutes: 60
    }, staff.session);
    assert.deepEqual([walkedIn.id, temporary_password], [member.id, null]);
  });

  test("a handle that looks like someone's number doesn't lock them out", async () => {
    const other = await account({ password: 'their own one', phone: null });
    const owner = await account({ phone: '9000077777' });
    await db.prepare('UPDATE users SET username = ? WHERE id = ?').run('9000077777', other.id);
    assert.equal((await call('/api/auth/login', { identifier: '9000077777', password: 'the old one' })).user.id, owner.id);
    assert.equal((await call('/api/auth/login', { identifier: '9000077777', password: 'their own one' })).user.id, other.id);
    assert.equal((await call('/api/admin/scan', { query: '9000077777' }, staff.session)).member.id, owner.id, 'the desk finds the number, not the handle');
  });
});
