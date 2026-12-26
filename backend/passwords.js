// Forgotten and changed passwords. There is no email here: the lounge sends a member a
// private link on WhatsApp, to the number on their account, and they choose a new
// password there. Only a hash of the link's token is kept, so the database (or a backup
// of it) can't be used to get into an account.

const crypto = require('crypto');
const { db, fail, nowStamp, hashPassword, verifyPassword, createSession } = require('./db');
const { whatsappNumber } = require('./phone');

const LINK_MINUTES = 60;

const hashOf = (token) => crypto.createHash('sha256').update(String(token || '')).digest('hex');

/** The one rule for a password, wherever it is chosen. */
function readPassword(value) {
  const password = String(value || '');
  if (password.length < 8 || password.length > 72) throw fail(400, 'Use a password of 8 to 72 characters.');
  return password;
}

/** Makes a member's link. The token is returned this once; any link they had before stops working. */
async function createPasswordReset(memberId, staffId) {
  const member = await db.prepare('SELECT id, name, phone, role FROM users WHERE id = ?').get(memberId);
  if (!member) throw fail(404, 'Member not found.');
  if (member.role !== 'member') throw fail(403, "A staff password can't be reset from here.");
  if (whatsappNumber(member.phone).length < 11) throw fail(409, 'This account has no phone number to send a link to.');
  const token = crypto.randomBytes(24).toString('hex');
  const expires = Date.now() + LINK_MINUTES * 60 * 1000;
  await db.transaction(async () => {
    await db.prepare('DELETE FROM password_resets WHERE user_id = ? AND used_at IS NULL').run(member.id);
    await db.prepare(`
      INSERT INTO password_resets (token_hash, user_id, created_by, expires_at, created_at) VALUES (?, ?, ?, ?, ?)
    `).run(hashOf(token), member.id, staffId, expires, nowStamp());
  });
  return { token, name: member.name, phone: member.phone, expires_at: nowStamp(new Date(expires)) };
}

async function memberOfLink(token) {
  const member = await db.prepare(`
    SELECT u.id, u.name, u.member_id FROM password_resets r JOIN users u ON u.id = r.user_id
    WHERE r.token_hash = ? AND r.used_at IS NULL AND r.expires_at > ? AND u.role = 'member'
  `).get(hashOf(token), Date.now());
  if (!member) throw fail(410, 'This link has already been used, or its hour is up.');
  return member;
}

/** Whose link this is, for the page that asks for the new password. */
async function readPasswordReset(token) {
  const { name, member_id } = await memberOfLink(token);
  return { first_name: name.split(' ')[0], member_id };
}

/** Sets the new password, uses the link up, signs every device out and this one in. */
async function usePasswordReset(token, value) {
  const member = await memberOfLink(token);
  const password = readPassword(value);
  return await db.transaction(async () => {
    const used = await db.prepare('UPDATE password_resets SET used_at = ? WHERE token_hash = ? AND used_at IS NULL').run(nowStamp(), hashOf(token));
    if (used.changes !== 1) throw fail(410, 'This link has already been used, or its hour is up.');
    await db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(password), member.id);
    await db.prepare('DELETE FROM sessions WHERE user_id = ?').run(member.id);
    return { userId: member.id, token: await createSession(member.id) };
  });
}

/** Changes a password someone still knows. Their other devices are signed out; this one stays. */
async function changePassword(user, sessionToken, { current, password: value } = {}) {
  if (!verifyPassword(String(current || ''), user.password_hash)) throw fail(400, "That isn't your current password.");
  const password = readPassword(value);
  await db.transaction(async () => {
    await db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(password), user.id);
    await db.prepare('DELETE FROM sessions WHERE user_id = ? AND token <> ?').run(user.id, sessionToken);
    // A link still on its way would undo this.
    await db.prepare('DELETE FROM password_resets WHERE user_id = ? AND used_at IS NULL').run(user.id);
  });
}

module.exports = { readPassword, createPasswordReset, readPasswordReset, usePasswordReset, changePassword };
