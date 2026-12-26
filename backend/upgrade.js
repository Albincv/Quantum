// The shape of the database: schema.pg.sql, plus what a database made by an earlier
// version of the API needs to catch up with it.
//
// schema.pg.sql creates a table complete, but leaves one that is already there alone.
// ADDED lists the columns that came later. When a column is new, FILL works out its
// value for the rows that were there before it. Adding and filling happen in one
// transaction per table: if a start is cut short, the next one does both again, and once
// they are saved they are never repeated over newer data.
//
// A new column goes in three places: its table in schema.pg.sql, ADDED, and, if old rows
// need more than its default, FILL.

const fs = require('fs');
const path = require('path');
const { db } = require('./pg');

const USER = 'TEXT COLLATE "C" REFERENCES users(id) ON DELETE SET NULL';
const TEXT = 'TEXT COLLATE "C"';
const number = (value) => `BIGINT NOT NULL DEFAULT ${value}`;

const ADDED = {
  bookings: {
    tier_discount: number(0),
    bonus_hours: number(0),
    monthly_hour: number(0),
    monthly_discount: number(0),
    voucher_id: TEXT,
    voucher_discount: number(0)
  },
  loyalty_rewards: { kind: `${TEXT} NOT NULL DEFAULT 'desk'`, value: number(0) },
  vouchers: { kind: `${TEXT} NOT NULL DEFAULT 'desk'`, value: number(0), booking_id: TEXT },
  tournaments: {
    team_size: number(1),
    enabled: number(1),
    countdown: number(1),
    champion_partner_id: USER,
    draft: number(0)
  },
  tournament_registrations: {
    partner_user_id: USER,
    partner_status: TEXT,
    partner_checked_in: number(0)
  },
  tournament_matches: { walkover: number(0) },
  tournament_results: { points_awarded: number(0) }
};

const FILL = {
  // Every discount used to be the member's, a promo code's or a referral coupon's.
  'bookings.tier_discount': () => db.exec(`
    UPDATE bookings SET tier_discount = GREATEST(0, discount_applied - promo_discount - referral_discount)
  `),
  'loyalty_rewards.kind': () => fillRewards('loyalty_rewards', 'id'),
  'vouchers.kind': () => fillRewards('vouchers', 'reward_id')
};

// Rewards made before they could be used in a booking: the two that say what they are worth.
async function fillRewards(table, reward) {
  await db.exec(`UPDATE ${table} SET kind = 'hour', value = 1 WHERE ${reward} = 'hour'`);
  const credit = db.prepare(`UPDATE ${table} SET kind = 'credit', value = ? WHERE id = ?`);
  for (const row of await db.prepare(`SELECT id, label FROM ${table} WHERE ${reward} = 'credit50'`).all()) {
    await credit.run(Number(/₹\s*(\d+)/.exec(row.label)?.[1] || 50), row.id);
  }
}

// The columns of ADDED that a set of tables lacks, by table. `columns` maps each table
// that exists to the names of its columns.
function missingFrom(columns) {
  const missing = {};
  for (const [table, added] of Object.entries(ADDED)) {
    if (!columns.has(table)) continue;
    const names = Object.keys(added).filter((name) => !columns.get(table).includes(name));
    if (names.length) missing[table] = names;
  }
  return missing;
}

// Fills the columns that are new to a table's rows. Run it in the transaction that adds them.
async function fill(table, names) {
  for (const name of names) await FILL[`${table}.${name}`]?.();
}

async function addColumns() {
  const columns = new Map();
  for (const row of await db.prepare(`
    SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'
  `).all()) {
    if (!columns.has(row.table_name)) columns.set(row.table_name, []);
    columns.get(row.table_name).push(row.column_name);
  }
  for (const [table, names] of Object.entries(missingFrom(columns))) {
    await db.transaction(async () => {
      await db.exec(`ALTER TABLE ${table} ${names.map((name) => `ADD COLUMN ${name} ${ADDED[table][name]}`).join(', ')}`);
      await fill(table, names);
    });
  }
}

// Columns first: schema.pg.sql has indexes on some of them.
async function applySchema() {
  await addColumns();
  await db.script(fs.readFileSync(path.join(__dirname, 'schema.pg.sql'), 'utf8'));
}

module.exports = { applySchema, missingFrom, fill, ADDED };
