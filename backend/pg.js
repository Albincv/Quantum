// Postgres access for the booking API (Supabase in production).
//
// The rest of the backend was written against node:sqlite, so this keeps the same
// shape: db.prepare(sql).get / .all / .run with "?" placeholders, and .run()
// returning { changes }. The difference is that every call returns a promise.
//
// db.transaction(fn) runs fn inside BEGIN/COMMIT on one connection and rolls back
// if fn throws. Queries made anywhere inside fn (also in helper functions) use that
// connection automatically, through AsyncLocalStorage.

const { Pool, types } = require('pg');
const { AsyncLocalStorage } = require('node:async_hooks');

// SQLite hands back counts, sums and 64-bit integers as numbers; Postgres sends
// bigint and numeric as strings. Read them as numbers so the code sees the same values.
types.setTypeParser(20, (value) => Number(value)); // bigint: COUNT(*), SUM(), bigint columns
types.setTypeParser(1700, (value) => Number(value)); // numeric

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

function connectionSettings() {
  const raw = process.env.DATABASE_URL;
  if (!raw) {
    throw new Error('DATABASE_URL is not set. Set it to the Supabase session pooler connection string.');
  }
  const url = new URL(raw);
  // SSL is configured below; an sslmode in the string would override it.
  for (const key of ['sslmode', 'sslcert', 'sslkey', 'sslrootcert', 'uselibpqcompat']) url.searchParams.delete(key);
  let ssl = false;
  if (process.env.DATABASE_SSL !== 'off' && !LOCAL_HOSTS.has(url.hostname)) {
    // Always encrypted. Supabase signs its certificates with its own authority, so
    // the certificate is checked only when DATABASE_CA_CERT holds that authority's
    // certificate (Supabase dashboard → Database settings → SSL).
    ssl = process.env.DATABASE_CA_CERT
      ? { ca: process.env.DATABASE_CA_CERT.replace(/\\n/g, '\n') }
      : { rejectUnauthorized: false };
  }
  return { connectionString: url.toString(), ssl };
}

let pool = null;

function getPool() {
  if (pool) return pool;
  pool = new Pool({
    ...connectionSettings(),
    max: Number(process.env.PG_POOL_MAX) || 4,
    idleTimeoutMillis: 30 * 1000,
    connectionTimeoutMillis: 10 * 1000,
    query_timeout: 20 * 1000,
    keepAlive: true,
    application_name: 'quantum-galaxy-api',
    // Supabase starts sessions with extra_float_digits = 0, which rounds double
    // precision values to 15 digits when they are read: a 20-minute session (1/3
    // hour) comes back as 0.333333333333333. Postgres's own default, 1, reads them
    // back exactly. The pool runs this on each new connection before handing it
    // out; if it fails, that connection is dropped and the query fails.
    verify: (client, done) => {
      client.query('SET extra_float_digits = 1').then(() => done(), done);
    }
  });
  // An idle connection dropped by the server must not crash the process; the pool
  // opens a new one for the next query.
  pool.on('error', (error) => console.error('Database connection dropped:', error.message));
  return pool;
}

const context = new AsyncLocalStorage();

function runner() {
  const transaction = context.getStore();
  return transaction && transaction.open ? transaction.client : getPool();
}

const converted = new Map();

// "?" placeholders → $1, $2 … (outside quoted text).
function positional(sql) {
  let text = converted.get(sql);
  if (text !== undefined) return text;
  let index = 0;
  let quoted = false;
  text = '';
  for (const character of sql) {
    if (character === "'") quoted = !quoted;
    if (character === '?' && !quoted) {
      index += 1;
      text += `$${index}`;
    } else {
      text += character;
    }
  }
  converted.set(sql, text);
  return text;
}

function query(sql, params = []) {
  return runner().query(positional(sql), params);
}

// Every table has a row_seq column (see schema.pg.sql) that only orders rows.
// Take it out of results, so SELECT * gives the same fields as before.
function visible(rows) {
  for (const row of rows) delete row.row_seq;
  return rows;
}

function prepare(sql) {
  return {
    async get(...params) {
      return visible((await query(sql, params)).rows)[0];
    },
    async all(...params) {
      return visible((await query(sql, params)).rows);
    },
    async run(...params) {
      return { changes: (await query(sql, params)).rowCount };
    }
  };
}

// Runs one or more statements without parameters.
async function exec(sql) {
  await runner().query(sql);
}

// The statements of a SQL file: each ends with a semicolon at the end of a line,
// outside a $$ … $$ block. Comments stay with the statement they precede.
function statements(sql) {
  const list = [];
  let lines = [];
  let inBlock = false;
  for (const line of sql.split(/\r?\n/)) {
    lines.push(line);
    const code = line.replace(/--.*$/, '');
    if ((code.split('$$').length - 1) % 2 === 1) inBlock = !inBlock;
    if (!inBlock && /;\s*$/.test(code)) {
      list.push(lines.join('\n'));
      lines = [];
    }
  }
  if (lines.join('\n').replace(/--.*$/gm, '').trim()) list.push(lines.join('\n'));
  return list;
}

// Runs a SQL file one statement at a time. Sent as one query, Postgres would run
// the whole file as a single transaction that keeps a lock on every table it has
// touched until the end, and two of them (or one and a booking on another server)
// could end up waiting on each other.
async function script(sql) {
  for (const statement of statements(sql)) await runner().query(statement);
}

// Held while a process sets up the database: the API at start, or the migration.
// During a deploy the new server starts while the old one still runs.
const SETUP_LOCK = 72240002;

// Runs fn while this process holds the advisory lock `key`. Another process that
// asks for the same lock waits until fn is done. The lock belongs to one
// connection, so it also ends if the process dies.
async function exclusive(key, fn) {
  const client = await getPool().connect();
  try {
    await client.query({ text: 'SELECT pg_advisory_lock($1)', values: [key], query_timeout: 5 * 60 * 1000 });
  } catch (error) {
    client.release(error); // closes the connection, so the lock cannot be granted later
    throw error;
  }
  let broken;
  try {
    return await fn();
  } finally {
    try {
      await client.query('SELECT pg_advisory_unlock($1)', [key]);
    } catch (error) {
      broken = error;
    }
    client.release(broken);
  }
}

async function transaction(fn) {
  const current = context.getStore();
  if (current && current.open) return fn();
  const client = await getPool().connect();
  const state = { client, open: true };
  let broken;
  try {
    await client.query('BEGIN');
    const result = await context.run(state, fn);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      broken = rollbackError;
    }
    throw error;
  } finally {
    state.open = false;
    client.release(broken);
  }
}

// True for a duplicate on a unique column (Postgres error 23505).
function isUniqueViolation(error) {
  return Boolean(error) && (error.code === '23505' || String(error.message).includes('UNIQUE'));
}

// Runs tasks one after another, in the order they were queued. The API sends every
// request through one queue, so a request finishes before the next one starts, as
// it did when SQLite calls blocked the process.
function createQueue() {
  let tail = Promise.resolve();
  return function serial(task) {
    const run = tail.then(() => context.exit(task));
    tail = run.catch(() => {});
    return run;
  };
}

// items.map(fn) for an async fn, one item at a time, so database calls run in the
// same order as the loop.
async function inOrder(items, fn) {
  const results = [];
  for (let index = 0; index < items.length; index += 1) results.push(await fn(items[index], index));
  return results;
}

async function close() {
  if (!pool) return;
  const closing = pool;
  pool = null;
  await closing.end();
}

module.exports = {
  db: { prepare, exec, script, transaction, query },
  statements,
  SETUP_LOCK,
  exclusive,
  isUniqueViolation,
  createQueue,
  inOrder,
  close
};
