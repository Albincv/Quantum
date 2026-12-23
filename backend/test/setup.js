/*
 * Every test file runs on a database of its own in the system's temp folder,
 * never on backend/data. Require this before anything that opens the database.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'quantum-galaxy-test-'));
process.env.QUANTUM_GALAXY_DB_PATH = path.join(folder, 'test.db');
delete process.env.WHATSAPP_TOKEN;
delete process.env.WHATSAPP_PHONE_NUMBER_ID;

const { db, nid } = require('../db');

let made = 0;
function addMember(username, role = 'member') {
  made += 1;
  const id = nid('usr');
  db.prepare(`
    INSERT INTO users (id, name, email, phone, password_hash, role, member_id, username, created_at)
    VALUES (?, ?, ?, NULL, 'x:y', ?, ?, ?, '2027-01-01')
  `).run(id, username, `${username}@example.com`, role, `TEST-${made}`, username);
  return id;
}

process.on('exit', () => {
  try {
    db.close();
    fs.rmSync(folder, { recursive: true, force: true });
  } catch (error) { /* the system clears its temp folder */ }
});

module.exports = { db, addMember };
