// Limits on trying again and again. The site and the API each sit behind a host that
// passes requests on, so every visitor reaches us from the same few addresses: a limit
// by address would be one limit for all of them, and a busy evening could lock the whole
// town out. So a limit is kept for the account being tried, or the member doing it.
//
// Counts live in memory. A restart forgets them, which only ever lets someone in sooner.

const { fail } = require('./db');

const WINDOW = 15 * 60 * 1000;
const rows = new Map();

function rowOf(key) {
  const row = rows.get(key);
  return row && Date.now() < row.until ? row : { n: 0, until: Date.now() + WINDOW };
}

/** Counts one more against a key. */
function note(key) {
  // Old counts are cleared out now and then, so made-up names can't fill the memory.
  if (rows.size >= 1000 && !rows.has(key)) {
    for (const [old, row] of rows) if (Date.now() >= row.until) rows.delete(old);
  }
  const row = rowOf(key);
  row.n += 1;
  rows.set(key, row);
  return row.n;
}

/** Minutes until a key that has used up its tries may try again; 0 when it still may. */
function waitFor(key, max) {
  const row = rowOf(key);
  return row.n >= max ? Math.max(1, Math.ceil((row.until - Date.now()) / 60000)) : 0;
}

const forget = (key) => rows.delete(key);

/** Every try counts, and the one after `max` is refused. */
function limit(key, max, message = 'Too many attempts. Wait a few minutes and try again.') {
  if (note(key) > max) throw fail(429, message);
}

module.exports = { limit, note, waitFor, forget };
