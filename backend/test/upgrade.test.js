/*
 * A database made by the first Postgres version of the API, with rows in it, has to come
 * out of a start with everything the current version expects, and stay as it is on the
 * starts after that.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { db, addMember } = require('./setup');
const { init } = require('../db');
const { ADDED } = require('../upgrade');

// The shape of the database, whatever order its columns were added in.
async function shape() {
  const columns = await db.prepare(`
    SELECT table_name, column_name, data_type, is_nullable, column_default, collation_name
    FROM information_schema.columns WHERE table_schema = 'public' ORDER BY table_name, column_name
  `).all();
  const rules = await db.prepare(`
    SELECT conrelid::regclass::text AS on_table, pg_get_constraintdef(oid) AS rule
    FROM pg_constraint WHERE connamespace = 'public'::regnamespace ORDER BY 1, 2
  `).all();
  const indexes = await db.prepare("SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' ORDER BY indexdef").all();
  return { columns, rules, indexes };
}

// Every row of the tables an upgrade touches.
async function rows() {
  const all = {};
  for (const table of ['users', 'app_meta', ...Object.keys(ADDED)]) {
    all[table] = await db.prepare(`SELECT * FROM ${table} ORDER BY row_seq`).all();
  }
  return all;
}

// Takes the database back to the first version: none of the later columns.
async function makeOld() {
  for (const [table, columns] of Object.entries(ADDED)) {
    await db.exec(`ALTER TABLE ${table} ${Object.keys(columns).map((name) => `DROP COLUMN ${name}`).join(', ')}`);
  }
  await db.exec("DELETE FROM app_meta WHERE key = 'tournament_teams_v1'");
}

async function addOldRows() {
  const members = [];
  for (const [name, xp] of [['old_gamer', 200], ['old_legend', 1000], ['near_legend', 1499], ['true_legend', 1500]]) {
    const id = await addMember(name);
    await db.prepare('UPDATE users SET tier_points = ?, membership_tier = ? WHERE id = ?')
      .run(xp, xp >= 1000 ? 'Galaxy Legend' : 'Gamer', id);
    members.push(id);
  }
  // Discounts of 90: a member's 30 with a promo code's 60, and all of it the member's.
  const booking = db.prepare(`
    INSERT INTO bookings (id, user_id, station_id, booking_reference, customer_name, customer_phone, hardware_id, hardware_name,
      session_type, booking_date, start_time, duration_hours, subtotal, discount_applied, promo_discount,
      final_amount, points_earned, status, created_at)
    VALUES (?, ?, (SELECT id FROM stations ORDER BY station_code LIMIT 1), ?, 'Old Guest', '+910000000000', 'ps5', 'PS5',
      '2 players', '2027-01-02', ?, 1, 600, 90, ?, 510, 10, 'Confirmed', '2027-01-01 10:00')
  `);
  await booking.run('old_promo', members[0], 'BK-OLD-1', '16:00', 60);
  await booking.run('old_tier', members[1], 'BK-OLD-2', '18:00', 0);
  // The desk had raised the credit after the first voucher was claimed.
  await db.exec("UPDATE loyalty_rewards SET label = '₹75 suite credit' WHERE id = 'credit50'");
  const voucher = db.prepare(`
    INSERT INTO vouchers (id, user_id, reward_id, label, cost, status, code, created_at, expires_at)
    VALUES (?, ?, ?, ?, 100, 'Open', ?, '2027-01-01 10:00', '2027-04-01 10:00')
  `);
  await voucher.run('old_credit', members[0], 'credit50', '₹50 suite credit', 'QG-OLD1');
  await voucher.run('old_raised', members[1], 'credit50', '₹75 suite credit', 'QG-OLD2');
  await voucher.run('old_hour', members[2], 'hour', '1 free hour pass', 'QG-OLD3');
  await voucher.run('old_desk', members[3], 'vip', 'VIP evening', 'QG-OLD4');
}

test('an older database is brought up to date once, and later starts leave it alone', async () => {
  const current = await shape();
  await makeOld();
  assert.notDeepEqual(await shape(), current);
  await addOldRows();

  await init();
  assert.deepEqual(await shape(), current, 'an upgraded database has the shape of a new one');

  const discounts = await db.prepare('SELECT id, tier_discount, promo_discount, bonus_hours, voucher_id FROM bookings ORDER BY row_seq').all();
  assert.deepEqual(discounts, [
    { id: 'old_promo', tier_discount: 30, promo_discount: 60, bonus_hours: 0, voucher_id: null },
    { id: 'old_tier', tier_discount: 90, promo_discount: 0, bonus_hours: 0, voucher_id: null }
  ]);
  assert.deepEqual(await db.prepare('SELECT id, kind, value FROM vouchers ORDER BY row_seq').all(), [
    { id: 'old_credit', kind: 'credit', value: 50 },
    { id: 'old_raised', kind: 'credit', value: 75 },
    { id: 'old_hour', kind: 'hour', value: 1 },
    { id: 'old_desk', kind: 'desk', value: 0 }
  ]);
  assert.deepEqual(await db.prepare("SELECT kind, value FROM loyalty_rewards WHERE id = 'credit50'").get(), { kind: 'credit', value: 75 });
  assert.deepEqual(await db.prepare("SELECT username, membership_tier FROM users WHERE username LIKE '%legend' ORDER BY row_seq").all(), [
    { username: 'old_legend', membership_tier: 'Elite' },
    { username: 'near_legend', membership_tier: 'Elite' },
    { username: 'true_legend', membership_tier: 'Galaxy Legend' }
  ]);

  // What the desk changes afterwards is not worked out again.
  await db.exec("UPDATE loyalty_rewards SET kind = 'desk', value = 0 WHERE id = 'credit50'");
  await db.exec("UPDATE bookings SET tier_discount = 0, voucher_discount = 90 WHERE id = 'old_tier'");
  const settled = await rows();
  await init();
  await init();
  assert.deepEqual(await rows(), settled);
  assert.deepEqual(await shape(), current);
});

test('two servers starting at once upgrade it once', async () => {
  await makeOld();
  await Promise.all([init(), init()]);
  const { tier_discount } = await db.prepare("SELECT tier_discount FROM bookings WHERE id = 'old_promo'").get();
  assert.equal(tier_discount, 30);
});

test('an upgrade that is cut short is finished by the next start', async () => {
  await makeOld();
  // Vouchers can't be filled in while this is there.
  await db.exec(`
    CREATE FUNCTION stop_here() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'cut short'; END $$;
    CREATE TRIGGER stop_here BEFORE UPDATE ON vouchers FOR EACH ROW EXECUTE FUNCTION stop_here();
  `);
  await assert.rejects(init(), /cut short/);
  const added = () => db.prepare("SELECT column_name FROM information_schema.columns WHERE table_name = 'vouchers' AND column_name = 'kind'").get();
  assert.equal(await added(), undefined, 'a column is never left there without its values');

  await db.exec('DROP TRIGGER stop_here ON vouchers; DROP FUNCTION stop_here()');
  await init();
  assert.deepEqual(await db.prepare("SELECT kind, value FROM vouchers WHERE id = 'old_credit'").get(), { kind: 'credit', value: 50 });
});
