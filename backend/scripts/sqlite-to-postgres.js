// Copies a SQLite database into the Postgres database in DATABASE_URL (Supabase).
//
//   npm run migrate                      copies data/lounge.db (the laptop's database)
//   npm run migrate -- <file.db>         copies another file, such as a backup made
//                                        by npm run backup
//
// It only copies into a database that has no accounts or bookings yet: an empty
// Supabase project, or one where only the API has started (its starter data is
// replaced). Everything is copied in one transaction, so it either all arrives or
// nothing changes. It then checks every table row by row and prints the counts.
// Stop the laptop site first, so no booking arrives after the copy.
//
// A file from an older version may lack columns the API has since gained. Those are
// filled from what the old rows say, as they are when an older Postgres database is
// brought up to date (upgrade.js), and the API's own start-up steps run last.
require('../env');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { db, close, exclusive, SETUP_LOCK } = require('../pg');
const { applySchema, missingFrom, fill } = require('../upgrade');
const { prepareDatabase } = require('../db');
const { pgTables, checksum, quote } = require('./tables');

const BATCH = 200;

async function main() {
  const file = path.resolve(process.argv[2] || path.join(__dirname, '..', 'data', 'lounge.db'));
  if (!fs.existsSync(file)) throw new Error(`No database file at ${file}`);
  // Read only: the file is never changed. Changes still in lounge.db-wal are read too.
  const source = new DatabaseSync(file, { readOnly: true });

  await applySchema();
  const existing = await db.prepare('SELECT (SELECT COUNT(*) FROM users) AS users, (SELECT COUNT(*) FROM bookings) AS bookings').get();
  if (existing.users > 0 || existing.bookings > 0) {
    throw new Error(`Postgres already has ${existing.users} accounts and ${existing.bookings} bookings. Nothing was copied. Copy into an empty database.`);
  }

  const tables = await pgTables(db);
  const known = new Map(tables.map((t) => [t.name, t]));
  const sourceTables = source.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map((r) => r.name);
  for (const name of sourceTables) {
    if (!known.has(name)) throw new Error(`Table ${name} is in the SQLite file but not in Postgres. Nothing was copied.`);
    const missing = source.prepare(`PRAGMA table_info(${quote(name)})`).all().map((c) => c.name).filter((c) => !known.get(name).columns.includes(c));
    if (missing.length) throw new Error(`Column ${name}.${missing.join(', ')} is in the SQLite file but not in Postgres. Nothing was copied.`);
  }

  const inFile = new Map(sourceTables.map((name) => [name, source.prepare(`PRAGMA table_info(${quote(name)})`).all().map((c) => c.name)]));
  const added = missingFrom(inFile);

  const report = [];
  await db.transaction(async () => {
    // Clear the starter rows the API adds on its first start (stations, cups, rewards).
    await db.exec(`TRUNCATE ${tables.map((t) => quote(t.name)).join(', ')} RESTART IDENTITY CASCADE`);
    for (const table of tables) {
      if (!sourceTables.includes(table.name)) {
        report.push({ table: table.name, sqlite: '-', postgres: 0 });
        continue;
      }
      const columns = source.prepare(`PRAGMA table_info(${quote(table.name)})`).all().map((c) => c.name);
      const rows = source.prepare(`SELECT rowid AS "__rowid", * FROM ${quote(table.name)} ORDER BY rowid`).all();
      const names = [...columns, 'row_seq'];
      for (let start = 0; start < rows.length; start += BATCH) {
        const slice = rows.slice(start, start + BATCH);
        const values = [];
        const tuples = slice.map((row) => {
          const cells = names.map((column) => {
            if (column === 'row_seq') return row.__rowid;
            return table.selfRefs.includes(column) ? null : row[column];
          });
          const marks = cells.map((cell) => {
            values.push(cell);
            return `$${values.length}`;
          });
          return `(${marks.join(', ')})`;
        });
        await db.query(`INSERT INTO ${quote(table.name)} (${names.map(quote).join(', ')}) VALUES ${tuples.join(', ')}`, values);
      }
      // Links to rows of the same table go in once every row is there.
      for (const column of table.selfRefs) {
        for (const row of rows.filter((r) => r[column] !== null)) {
          await db.query(`UPDATE ${quote(table.name)} SET ${quote(column)} = $1 WHERE row_seq = $2`, [row[column], row.__rowid]);
        }
      }
      await db.query(`SELECT setval(pg_get_serial_sequence($1, 'row_seq'), GREATEST(COALESCE(MAX(row_seq), 0), 1), MAX(row_seq) IS NOT NULL) FROM ${quote(table.name)}`, [table.name]);

      const copied = (await db.query(`SELECT * FROM ${quote(table.name)} ORDER BY row_seq`)).rows;
      if (copied.length !== rows.length || checksum(copied, columns) !== checksum(rows, columns)) {
        throw new Error(`Table ${table.name} did not copy exactly (${rows.length} rows in SQLite, ${copied.length} in Postgres). Nothing was copied.`);
      }
      report.push({ table: table.name, sqlite: rows.length, postgres: copied.length });
    }
    // Only now: the check above is on the rows as they were in the file.
    for (const [table, names] of Object.entries(added)) await fill(table, names);
  });
  source.close();

  console.log(`Copied ${path.basename(file)} into Postgres. Every table matches row by row:\n`);
  for (const row of report) console.log(`  ${row.table.padEnd(26)} ${String(row.sqlite).padStart(6)} → ${String(row.postgres).padStart(6)}`);

  // What the API does on every start, done here because it may be running already.
  await prepareDatabase();
  console.log('\nThe data is ready for this version of the API.');
}

// The API may already be running on Render: it waits while the copy runs.
exclusive(SETUP_LOCK, main)
  .catch((error) => {
    console.error(`\nMigration stopped: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => close());
