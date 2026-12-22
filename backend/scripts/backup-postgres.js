// Copies the Postgres database in DATABASE_URL (Supabase) into a new SQLite file:
//
//   npm run backup        writes data/backups/lounge-YYYY-MM-DD-HHMM.db
//
// Supabase's free plan keeps no backups, so run this weekly on the laptop. The file
// has the same tables as the old lounge.db. To restore it, copy it into an empty
// database with: npm run migrate -- data/backups/<file>.db
require('../env');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { db, close } = require('../pg');
const { pgTables, checksum, quote } = require('./tables');

const SQLITE_TYPES = { bigint: 'INTEGER', integer: 'INTEGER', 'double precision': 'REAL', numeric: 'REAL' };

function stamp() {
  const now = new Date();
  const two = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}-${two(now.getHours())}${two(now.getMinutes())}`;
}

async function main() {
  const folder = path.join(__dirname, '..', 'data', 'backups');
  fs.mkdirSync(folder, { recursive: true });
  const file = path.join(folder, `lounge-${stamp()}.db`);
  if (fs.existsSync(file)) throw new Error(`${path.basename(file)} already exists. Wait a minute and run it again.`);
  const partial = `${file}.partial`;
  fs.rmSync(partial, { force: true });

  const target = new DatabaseSync(partial, { enableForeignKeyConstraints: false });
  target.exec(fs.readFileSync(path.join(__dirname, '..', 'schema.sql'), 'utf8'));
  const report = [];

  // One snapshot of the whole database, even if bookings arrive while it runs.
  await db.transaction(async () => {
    await db.exec('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
    const tables = await pgTables(db);
    target.exec('BEGIN');
    for (const table of tables) {
      const present = target.prepare(`PRAGMA table_info(${quote(table.name)})`).all().map((c) => c.name);
      if (!present.length) throw new Error(`schema.sql has no table ${table.name}.`);
      for (const column of table.columns.filter((c) => !present.includes(c))) {
        target.exec(`ALTER TABLE ${quote(table.name)} ADD COLUMN ${quote(column)} ${SQLITE_TYPES[table.types[column]] || 'TEXT'}`);
      }
      const rows = (await db.query(`SELECT * FROM ${quote(table.name)} ORDER BY row_seq`)).rows;
      const names = [...table.columns, 'rowid'];
      const insert = target.prepare(`INSERT INTO ${quote(table.name)} (${names.map((n) => (n === 'rowid' ? 'rowid' : quote(n))).join(', ')}) VALUES (${names.map(() => '?').join(', ')})`);
      for (const row of rows) insert.run(...table.columns.map((c) => row[c]), row.row_seq);
      const written = target.prepare(`SELECT * FROM ${quote(table.name)} ORDER BY rowid`).all();
      if (written.length !== rows.length || checksum(written, table.columns) !== checksum(rows, table.columns)) {
        throw new Error(`Table ${table.name} did not copy exactly.`);
      }
      report.push({ table: table.name, rows: rows.length });
    }
    target.exec('COMMIT');
  });
  target.close();
  fs.renameSync(partial, file);

  console.log(`Backup written: ${path.relative(path.join(__dirname, '..'), file)}\n`);
  for (const row of report) console.log(`  ${row.table.padEnd(26)} ${String(row.rows).padStart(6)}`);
}

main()
  .catch((error) => {
    console.error(`\nBackup stopped: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => close());
