// Shared by the migration and backup scripts: the tables in Postgres, in an order
// that respects their foreign keys, and a checksum that reads the same rows the
// same way from SQLite and from Postgres.
const crypto = require('node:crypto');

// Every table in the public schema, parents before children. selfRefs lists the
// columns that point at the same table (users.referred_by), which are copied in a
// second pass.
async function pgTables(db) {
  const columns = await db.query(`
    SELECT table_name, column_name, data_type
    FROM information_schema.columns
    WHERE table_schema = 'public' AND column_name <> 'row_seq'
    ORDER BY table_name, ordinal_position
  `);
  const keys = await db.query(`
    SELECT child.relname AS child, parent.relname AS parent, a.attname AS column_name
    FROM pg_constraint c
    JOIN pg_class child ON child.oid = c.conrelid
    JOIN pg_class parent ON parent.oid = c.confrelid
    JOIN pg_namespace n ON n.oid = child.relnamespace
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
    WHERE c.contype = 'f' AND n.nspname = 'public'
  `);
  const tables = new Map();
  for (const row of columns.rows) {
    if (!tables.has(row.table_name)) tables.set(row.table_name, { name: row.table_name, columns: [], types: {}, parents: new Set(), selfRefs: [] });
    const table = tables.get(row.table_name);
    table.columns.push(row.column_name);
    table.types[row.column_name] = row.data_type;
  }
  for (const key of keys.rows) {
    const table = tables.get(key.child);
    if (key.parent === key.child) table.selfRefs.push(key.column_name);
    else table.parents.add(key.parent);
  }
  const ordered = [];
  const placed = new Set();
  while (ordered.length < tables.size) {
    const ready = [...tables.values()].filter((t) => !placed.has(t.name) && [...t.parents].every((p) => placed.has(p)));
    if (!ready.length) throw new Error('The foreign keys between tables form a loop; cannot order the copy.');
    ready.sort((a, b) => a.name.localeCompare(b.name));
    for (const table of ready) {
      ordered.push(table);
      placed.add(table.name);
    }
  }
  return ordered;
}

function normal(value) {
  if (value === null || value === undefined) return null;
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) return Buffer.from(value).toString('hex');
  return String(value);
}

// Rows must come in insertion order: rowid in SQLite, row_seq in Postgres.
function checksum(rows, columns) {
  const hash = crypto.createHash('sha256');
  for (const row of rows) hash.update(JSON.stringify(columns.map((column) => normal(row[column]))) + '\n');
  return hash.digest('hex');
}

function quote(name) {
  return `"${name.replace(/"/g, '""')}"`;
}

module.exports = { pgTables, checksum, quote };
