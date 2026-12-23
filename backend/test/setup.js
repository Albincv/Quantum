/*
 * Every test file runs on a Postgres database of its own, made for it and dropped
 * afterwards, never on the live one. Require this before anything that opens the
 * database. TEST_DATABASE_URL names a server on this computer to make them on.
 */
const crypto = require('node:crypto');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { after } = require('node:test');
const { Client } = require('pg');

const server = process.env.TEST_DATABASE_URL || 'postgres://postgres@127.0.0.1:5499/postgres';
if (!['localhost', '127.0.0.1', '[::1]'].includes(new URL(server).hostname)) {
  throw new Error('The tests make and drop databases. Point TEST_DATABASE_URL at a Postgres on this computer.');
}
const name = `quantum_galaxy_test_${crypto.randomBytes(6).toString('hex')}`;
const own = new URL(server);
own.pathname = `/${name}`;
process.env.TEST_DATABASE_URL = server;
process.env.DATABASE_URL = own.toString();
delete process.env.WHATSAPP_TOKEN;
delete process.env.WHATSAPP_PHONE_NUMBER_ID;
execFileSync(process.execPath, [path.join(__dirname, 'make-database.js')], { stdio: 'inherit' });

const { db, nid } = require('../db');
const { close } = require('../pg');

let made = 0;
async function addMember(username, role = 'member') {
  made += 1;
  const id = nid('usr');
  await db.prepare(`
    INSERT INTO users (id, name, email, phone, password_hash, role, member_id, username, created_at)
    VALUES (?, ?, ?, NULL, 'x:y', ?, ?, ?, '2027-01-01')
  `).run(id, username, `${username}@example.com`, role, `TEST-${made}`, username);
  return id;
}

after(async () => {
  await close();
  const client = new Client({ connectionString: server });
  await client.connect();
  await client.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await client.end();
});

module.exports = { db, addMember };
