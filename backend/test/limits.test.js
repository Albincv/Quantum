const { test, before, after, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const { db, addMember } = require('./setup');
const { hashPassword } = require('../db');
const { createPasswordReset } = require('../passwords');
const { limit, note, waitFor } = require('../limits');
const app = require('../server');

const START = Date.parse('2027-01-01T19:00:00+05:30');
const later = (minutes) => mock.timers.setTime(START + minutes * 60_000);
let server;
let n = 0;

/** Every call here comes from one address, as every customer's does on the live site. */
async function post(path, body) {
  const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  return { status: response.status, ...await response.json() };
}
const signIn = (identifier, password) => post('/api/auth/login', { identifier, password });
async function account() {
  n += 1;
  const id = await addMember(`limit_${n}`);
  const phone = `+9190000${40000 + n}`;
  await db.prepare('UPDATE users SET phone = ?, password_hash = ? WHERE id = ?').run(phone, hashPassword('the right one'), id);
  return { id, phone, handle: `limit_${n}`, email: `limit_${n}@example.com` };
}
async function guess(identifier, times) {
  for (let i = 0; i < times; i += 1) assert.equal((await signIn(identifier, `guess ${i}`)).status, 401);
}

before(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => { server.once('listening', resolve); });
});
after(() => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }));
beforeEach(() => {
  mock.timers.reset();
  mock.timers.enable({ apis: ['Date'], now: START });
});

test('a busy evening: one address, dozens of sign-ins and slips, and nobody is locked out', async () => {
  const members = [];
  while (members.length < 12) members.push(await account());
  for (let round = 0; round < 3; round += 1) {
    for (const member of members) {
      assert.equal((await signIn(member.phone, 'a slip')).status, 401);
      assert.equal((await signIn(member.handle, 'the right one')).status, 200);
    }
  }
});

test('guessing at one account stops after ten, whatever name it is tried by, and only there', async () => {
  const [target, other] = [await account(), await account()];
  await guess(target.email, 4);
  await guess(`@${target.handle}`, 3);
  await guess(target.phone, 3);
  later(4);
  const stopped = await signIn(target.email, 'the right one');
  assert.equal(stopped.status, 429);
  assert.match(stopped.error, /Try again in 11 minutes, or tap "Forgot password\?"/);
  assert.equal((await signIn(other.email, 'the right one')).status, 200);
  later(15);
  assert.equal((await signIn(target.email, 'the right one')).status, 200);
});

test('signing in, or a new password, clears the count', async () => {
  const member = await account();
  await guess(member.email, 9);
  assert.equal((await signIn(member.email, 'the right one')).status, 200);
  await guess(member.email, 10);
  assert.equal((await signIn(member.email, 'the right one')).status, 429);
  const { token } = await createPasswordReset(member.id, member.id);
  assert.equal((await post('/api/auth/reset', { token, password: 'a brand new one' })).status, 200);
  assert.equal((await signIn(member.email, 'a brand new one')).status, 200);
});

test('a name nobody has gets the same answers', async () => {
  await guess('nobody@example.com', 10);
  assert.equal((await signIn('Nobody@example.com', 'guess')).status, 429);
});

test('a handle that is somebody else\'s phone number opens its own account only', async () => {
  const [victim, sly] = [await account(), await account()];
  const digits = victim.phone.slice(3);
  await db.prepare('UPDATE users SET username = ?, password_hash = ? WHERE id = ?').run(digits, hashPassword('sly one'), sly.id);
  await guess(digits, 10);
  // Their own way in clears their own count, never the other's.
  later(16);
  await guess(victim.email, 10);
  assert.equal((await signIn(digits, 'sly one')).user.id, sly.id);
  assert.equal((await signIn(victim.email, 'the right one')).status, 429);
});

test('old counts are cleared away', () => {
  for (let i = 0; i < 1200; i += 1) note(`made-up-${i}`);
  later(16);
  assert.equal(waitFor('made-up-1', 1), 0);
  limit('one', 1);
  assert.throws(() => limit('one', 1), { status: 429 });
});
