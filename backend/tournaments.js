/*
 * Quantum Galaxy tournament desk.
 *
 * One PlayStation 5, one display, one match at a time. Every cup is a
 * single-elimination bracket of at most eight entries, queued in 20-minute
 * slots on station PS5-01. An entry is one player in a 1v1 cup (Mortal Kombat)
 * and a team of two in a 2v2 one (football, wrestling); the game decides which.
 *
 * The desk switches a cup on, with a start date or without one, approves the
 * entries and draws the bracket. From there the bracket advances itself, and
 * the public page only ever sees handles and avatars.
 */

const { db, fail, nowStamp, nid, queueNotification, time12, computeTier, teamSizeFor } = require('./db');

const STATION = 'PS5-01';
const MATCH_MINUTES = 20;
const MAX_CAPACITY = 8;
const MIN_CAPACITY = 2;
const ENTRY_POINTS = 25;
const CHECK_IN_CLOSES = 15; // minutes before the start
const ACTIVE = ['Pending', 'Approved', 'Waitlist'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/* ---------------------------------------------------------------- helpers */

/** Runs `work` as one change: all of it is saved, or none of it. */
function inTransaction(work) {
  db.exec('BEGIN');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch (rollbackError) { /* already closed */ }
    throw error;
  }
}

function stampMs(value) {
  return Date.parse(`${String(value || '').replace(' ', 'T')}:00+05:30`);
}

function addMinutes(stamp, minutes) {
  const [date, time] = String(stamp).split(' ');
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const at = new Date(Date.UTC(year, month - 1, day, hour, minute) + minutes * 60000);
  return `${at.toISOString().slice(0, 10)} ${String(at.getUTCHours()).padStart(2, '0')}:${String(at.getUTCMinutes()).padStart(2, '0')}`;
}

function validStamp(value) {
  // Adding nothing gives the same stamp back only for a real date and time.
  return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(String(value || ''))
    && Number.isFinite(stampMs(value))
    && addMinutes(value, 0) === value;
}

/** Now, or the next five-minute mark after it: when a match can be called. */
function nextSlot() {
  const now = nowStamp();
  return addMinutes(now, (5 - (Number(now.slice(-2)) % 5)) % 5);
}

function dayLabel(stamp) {
  const [, month, day] = String(stamp).split(' ')[0].split('-').map(Number);
  return `${day} ${MONTHS[month - 1]}`;
}

function monthLabel(stamp) {
  const [year, month] = String(stamp || '').split(' ')[0].split('-').map(Number);
  return year && month ? `${MONTHS[month - 1]} ${year}` : '';
}

/* ------------------------------------------------------------------ cups */

function getTournament(id) {
  const tournament = db.prepare('SELECT * FROM tournaments WHERE id = ?').get(id);
  if (!tournament) throw fail(404, 'Tournament not found.');
  return tournament;
}

function tournamentMatches(id) {
  return db.prepare(`
    SELECT * FROM tournament_matches WHERE tournament_id = ?
    ORDER BY round_no, match_no
  `).all(id);
}

const isTeamCup = (tournament) => Number(tournament.team_size) === 2;
const isDrawn = (tournament) => Boolean(
  db.prepare('SELECT 1 FROM tournament_matches WHERE tournament_id = ? LIMIT 1').get(tournament.id)
);

function formatLabel(tournament) {
  const capacity = Number(tournament.capacity);
  return `Single elimination · ${capacity} ${isTeamCup(tournament) ? 'teams of 2' : 'players'}`;
}

/** A cup whose start has come and gone without a bracket. */
function datePassed(tournament, drawn = isDrawn(tournament)) {
  return ['Open', 'Closed'].includes(tournament.status) && !drawn
    && Boolean(tournament.starts_at) && nowStamp() >= tournament.starts_at;
}

function registrationOpen(tournament, drawn = isDrawn(tournament)) {
  if (!Number(tournament.enabled) || tournament.status !== 'Open' || drawn) return false;
  if (tournament.registration_closes_at && nowStamp() >= tournament.registration_closes_at) return false;
  return !tournament.starts_at || nowStamp() < tournament.starts_at;
}

function displayStatus(tournament, drawn = isDrawn(tournament)) {
  if (tournament.status === 'Completed') return 'Completed';
  if (tournament.status === 'Live') return 'Live';
  if (drawn) return 'Bracket set';
  return registrationOpen(tournament, drawn) ? 'Registration open' : 'Registration closed';
}

/* --------------------------------------------------------------- entries */

function registrationsOf(tournamentId) {
  return db.prepare(`
    SELECT r.*, u.name, u.username, u.avatar, u.member_id,
      p.name AS partner_name, p.username AS partner_username, p.avatar AS partner_avatar,
      p.member_id AS partner_member_id
    FROM tournament_registrations r
    JOIN users u ON u.id = r.user_id
    LEFT JOIN users p ON p.id = r.partner_user_id
    WHERE r.tournament_id = ?
    ORDER BY CASE r.status WHEN 'Approved' THEN 0 WHEN 'Pending' THEN 1 WHEN 'Waitlist' THEN 2 ELSE 3 END,
      r.created_at, r.rowid
  `).all(tournamentId);
}

function getRegistration(tournamentId, registrationId) {
  const registration = db.prepare(`
    SELECT * FROM tournament_registrations WHERE id = ? AND tournament_id = ?
  `).get(registrationId, tournamentId);
  if (!registration) throw fail(404, 'That entry was not found in this cup.');
  return registration;
}

const hasPartner = (registration) => Boolean(registration.partner_user_id) && registration.partner_status === 'Accepted';
/** Ready to play: always so in a 1v1 cup, and once both have agreed in a 2v2 one. */
const isComplete = (tournament, registration) => !isTeamCup(tournament) || hasPartner(registration);
const isCheckedIn = (tournament, registration) => Boolean(registration.checked_in)
  && (!isTeamCup(tournament) || (hasPartner(registration) && Boolean(registration.partner_checked_in)));
const playersIn = (registration) => (hasPartner(registration)
  ? [registration.user_id, registration.partner_user_id] : [registration.user_id]);
const plays = (match, registrationId) => match.player1_registration_id === registrationId
  || match.player2_registration_id === registrationId;

/** The entry a member plays in, whether they made it or joined it; or their last closed one. */
function entryOf(tournamentId, userId) {
  return db.prepare(`
    SELECT * FROM tournament_registrations
    WHERE tournament_id = ? AND (user_id = ? OR (partner_user_id = ? AND partner_status = 'Accepted'))
    ORDER BY CASE WHEN status IN ('Pending', 'Approved', 'Waitlist') THEN 0 WHEN status = 'NoShow' THEN 1 ELSE 2 END,
      created_at DESC, rowid DESC
    LIMIT 1
  `).get(tournamentId, userId, userId) || null;
}

function seatedCount(id) {
  return db.prepare(`
    SELECT COUNT(*) AS n FROM tournament_registrations
    WHERE tournament_id = ? AND status IN ('Pending', 'Approved')
  `).get(id).n;
}

const seatFree = (tournament) => seatedCount(tournament.id) < Number(tournament.capacity);

/** Everyone in the bracket once it is drawn, everyone holding a seat before that. */
function entriesCount(tournament, matches) {
  if (!matches.length) return seatedCount(tournament.id);
  return new Set(matches.flatMap((match) => [match.player1_registration_id, match.player2_registration_id]).filter(Boolean)).size;
}

function username(userId) {
  return db.prepare('SELECT username FROM users WHERE id = ?').get(userId)?.username || 'someone';
}

function tell(userIds, template, message) {
  for (const userId of userIds) queueNotification({ userId, template, message: `Quantum Galaxy: ${message}` });
}

/** Turned away by the desk, or marked absent: this cup is over for them. */
function isBarred(tournamentId, userId) {
  return Boolean(db.prepare(`
    SELECT 1 FROM tournament_registrations
    WHERE tournament_id = ? AND user_id = ? AND status IN ('Rejected', 'NoShow')
  `).get(tournamentId, userId));
}

/** Seats that are free go to the waitlist, first come first served. */
function fillSeats(tournament) {
  if (isDrawn(tournament) || tournament.status === 'Completed') return;
  while (seatFree(tournament)) {
    const next = db.prepare(`
      SELECT * FROM tournament_registrations
      WHERE tournament_id = ? AND status = 'Waitlist' ORDER BY created_at, rowid LIMIT 1
    `).get(tournament.id);
    if (!next) return;
    // A team still looking for its second player holds the seat, but can't be confirmed yet.
    const ready = isComplete(tournament, next);
    db.prepare('UPDATE tournament_registrations SET status = ?, approved_at = ? WHERE id = ?')
      .run(ready ? 'Approved' : 'Pending', ready ? nowStamp() : null, next.id);
    const fee = Number(tournament.entry_fee);
    const by = tournament.starts_at
      ? ` Check in at the desk by ${time12(addMinutes(tournament.starts_at, -CHECK_IN_CLOSES).slice(11))} on ${dayLabel(tournament.starts_at)}`
      : ' Check in at the desk when you arrive';
    tell(playersIn(next), 'tournament_promoted', ready
      ? `a seat opened in ${tournament.title}. You are in.${by}${fee ? ` and bring the ₹${fee} entry` : ''}.`
      : `a seat opened in ${tournament.title} and it is yours. Choose a partner in the Arena to confirm your team.`);
  }
}

/* --------------------------------------------------------------- partners */

function findPartner(tournament, userId, name) {
  const handle = String(name || '').trim().replace(/^@/, '').toLowerCase();
  if (!handle) throw fail(400, "Enter your partner's username.");
  const partner = db.prepare("SELECT id, username, role FROM users WHERE lower(username) = ?").get(handle);
  if (!partner || partner.role !== 'member') {
    throw fail(404, `No member is called @${handle}. Check the spelling, or ask them to make a free account first.`);
  }
  if (partner.id === userId) throw fail(400, 'Choose someone else as your partner.');
  if (isBarred(tournament.id, partner.id)) throw fail(409, `@${partner.username} can't enter this cup.`);
  const theirs = entryOf(tournament.id, partner.id);
  if (theirs && ACTIVE.includes(theirs.status) && hasPartner(theirs)) {
    throw fail(409, `@${partner.username} is already on a team in this cup.`);
  }
  return partner;
}

/**
 * Puts a second player on a team, and settles what that leaves behind: an
 * entry of their own is closed, and any other invitation to either of the
 * two is withdrawn. The team keeps the better of the two places: a seat over
 * the waitlist, and the earlier of the two in line.
 */
function seatPartner(tournament, registration, userId) {
  const own = db.prepare(`
    SELECT * FROM tournament_registrations
    WHERE tournament_id = ? AND user_id = ? AND id != ? AND status IN ('Pending', 'Approved', 'Waitlist')
  `).get(tournament.id, userId, registration.id);
  if (own) {
    db.prepare(`
      UPDATE tournament_registrations
      SET status = 'Withdrawn', withdrawn_at = ?, partner_user_id = NULL, partner_status = NULL, checked_in = 0
      WHERE id = ?
    `).run(nowStamp(), own.id);
    if (own.status !== 'Waitlist' && registration.status === 'Waitlist') {
      db.prepare("UPDATE tournament_registrations SET status = 'Pending' WHERE id = ?").run(registration.id);
    }
    if (own.created_at < registration.created_at) {
      db.prepare('UPDATE tournament_registrations SET created_at = ? WHERE id = ?').run(own.created_at, registration.id);
    }
  }
  db.prepare(`
    UPDATE tournament_registrations
    SET partner_user_id = ?, partner_status = 'Accepted', partner_checked_in = 0 WHERE id = ?
  `).run(userId, registration.id);
  const others = db.prepare(`
    SELECT * FROM tournament_registrations
    WHERE tournament_id = ? AND id != ? AND partner_status = 'Invited' AND partner_user_id IN (?, ?)
      AND status IN ('Pending', 'Approved', 'Waitlist')
  `).all(tournament.id, registration.id, userId, registration.user_id);
  for (const other of others) {
    const taken = username(other.partner_user_id);
    db.prepare('UPDATE tournament_registrations SET partner_user_id = NULL, partner_status = NULL WHERE id = ?').run(other.id);
    tell([other.user_id], 'tournament_partner', `@${taken} joined another team in ${tournament.title}. Choose a new partner in the Arena.`);
  }
  fillSeats(tournament);
}

function openTeam(tournament, clause, ...params) {
  return db.prepare(`
    SELECT * FROM tournament_registrations
    WHERE tournament_id = ? AND status IN ('Pending', 'Approved', 'Waitlist') AND ${clause}
    ORDER BY CASE status WHEN 'Waitlist' THEN 1 ELSE 0 END, created_at, rowid LIMIT 1
  `).get(tournament.id, ...params);
}

/** Someone else who asked to be paired up. */
const nextLooking = (tournament, userId) => openTeam(tournament, "partner_status = 'Looking' AND user_id != ?", userId);
/** The team `fromId` made, if it is waiting for `userId` to say yes. */
const invitationFrom = (tournament, fromId, userId) => openTeam(
  tournament, "partner_status = 'Invited' AND user_id = ? AND partner_user_id = ?", fromId, userId
);

function invite(tournament, registrationId, userId, partner) {
  db.prepare("UPDATE tournament_registrations SET partner_user_id = ?, partner_status = 'Invited', partner_checked_in = 0 WHERE id = ?")
    .run(partner.id, registrationId);
  tell([partner.id], 'tournament_invite', `@${username(userId)} wants you as their partner in ${tournament.title}. Open the Arena to accept.`);
}

/**
 * Finds the second player for a member's entry: the one they named, or, with
 * no name, whoever else asked to be paired up. Returns the team if it is
 * complete straight away.
 */
function matchPartner(tournament, userId, partner) {
  const team = partner ? invitationFrom(tournament, partner.id, userId) : nextLooking(tournament, userId);
  if (!team) return null;
  seatPartner(tournament, team, userId);
  tell([team.user_id], 'tournament_partner', partner
    ? `@${username(userId)} is your partner in ${tournament.title}. Your team is complete.`
    : `you are paired with @${username(userId)} in ${tournament.title}. Your team is complete.`);
  return getRegistration(tournament.id, team.id);
}

function choosePartner(userId, tournamentId, input = {}) {
  const tournament = getTournament(tournamentId);
  const registration = entryOf(tournament.id, userId);
  if (!isTeamCup(tournament)) throw fail(409, 'This cup is one against one.');
  if (!registration || !ACTIVE.includes(registration.status)) throw fail(404, 'You are not entered in this cup.');
  if (isDrawn(tournament)) throw fail(409, 'The bracket is set. Ask the desk to change a team.');
  if (hasPartner(registration)) throw fail(409, 'Your team is already complete.');
  const named = String(input.partner || '').trim();
  const partner = named ? findPartner(tournament, userId, named) : null;
  return inTransaction(() => {
    const team = matchPartner(tournament, userId, partner);
    if (team) return { complete: true, invited: null };
    if (partner) {
      invite(tournament, registration.id, userId, partner);
      return { complete: false, invited: partner.username };
    }
    db.prepare("UPDATE tournament_registrations SET partner_user_id = NULL, partner_status = 'Looking' WHERE id = ?").run(registration.id);
    return { complete: false, invited: null };
  });
}

function answerInvitation(userId, tournamentId, registrationId, accept) {
  const tournament = getTournament(tournamentId);
  const registration = getRegistration(tournament.id, registrationId);
  if (registration.partner_user_id !== userId || registration.partner_status !== 'Invited' || !ACTIVE.includes(registration.status)) {
    throw fail(409, 'That invitation is no longer open.');
  }
  if (!Number(tournament.enabled) || tournament.status === 'Completed' || isDrawn(tournament)) {
    throw fail(409, 'Teams for this cup are already set.');
  }
  return inTransaction(() => {
    if (!accept) {
      db.prepare('UPDATE tournament_registrations SET partner_user_id = NULL, partner_status = NULL WHERE id = ?').run(registration.id);
      tell([registration.user_id], 'tournament_partner', `@${username(userId)} can't play in ${tournament.title}. Choose a new partner in the Arena.`);
      return { accepted: false };
    }
    if (isBarred(tournament.id, userId)) throw fail(409, 'Your entry in this cup was closed by the desk.');
    const own = entryOf(tournament.id, userId);
    if (own && ACTIVE.includes(own.status) && hasPartner(own)) throw fail(409, 'You are already on a team in this cup.');
    seatPartner(tournament, registration, userId);
    tell([registration.user_id], 'tournament_partner', `@${username(userId)} is your partner in ${tournament.title}. Your team is complete.`);
    return { accepted: true };
  });
}

/* --------------------------------------------------------------- entering */

/** In a 2v2 cup, input.partner names the second player; without one, the member is paired up. */
function joinTournament(userId, tournamentId, input = {}) {
  const tournament = getTournament(tournamentId);
  const current = entryOf(tournament.id, userId);
  if (current && ACTIVE.includes(current.status)) {
    return { registration: current, status: current.status, already: true, tournament };
  }
  if (!registrationOpen(tournament)) throw fail(409, 'Registration for this cup is closed.');
  if (isBarred(tournament.id, userId)) throw fail(409, 'Your entry in this cup was closed by the desk.');
  const team = isTeamCup(tournament);
  const named = team ? String(input.partner || '').trim() : '';
  const partner = named ? findPartner(tournament, userId, named) : null;
  const registration = inTransaction(() => {
    const ready = team ? matchPartner(tournament, userId, partner) : null;
    if (ready) return ready;
    const status = seatFree(tournament) ? 'Pending' : 'Waitlist';
    const own = db.prepare('SELECT id FROM tournament_registrations WHERE tournament_id = ? AND user_id = ?').get(tournament.id, userId);
    const id = own?.id || nid('reg');
    if (own) {
      // Back in after withdrawing: a new entry, at the end of the line.
      db.prepare(`
        UPDATE tournament_registrations
        SET status = ?, seed = NULL, checked_in = 0, created_at = ?, approved_at = NULL, withdrawn_at = NULL,
          partner_user_id = NULL, partner_status = ?, partner_checked_in = 0
        WHERE id = ?
      `).run(status, nowStamp(), team ? 'Looking' : null, id);
    } else {
      db.prepare(`
        INSERT INTO tournament_registrations (id, tournament_id, user_id, status, checked_in, created_at, partner_status)
        VALUES (?, ?, ?, ?, 0, ?, ?)
      `).run(id, tournament.id, userId, status, nowStamp(), team ? 'Looking' : null);
    }
    if (partner) invite(tournament, id, userId, partner);
    return getRegistration(tournament.id, id);
  });
  return { registration, status: registration.status, already: false, tournament };
}

function withdrawRegistration(userId, tournamentId) {
  const tournament = getTournament(tournamentId);
  const registration = entryOf(tournament.id, userId);
  if (!registration) throw fail(404, 'You are not entered in this cup.');
  if (!ACTIVE.includes(registration.status)) throw fail(409, 'Your entry in this cup is already closed.');
  if (tournament.status === 'Completed') throw fail(409, 'This cup is already finished.');
  if (isDrawn(tournament)) throw fail(409, 'The bracket is set. Ask the desk to withdraw you.');
  inTransaction(() => {
    if (registration.user_id !== userId) {
      // The second player steps out: the team keeps its place, but needs a new partner.
      db.prepare(`
        UPDATE tournament_registrations
        SET partner_user_id = NULL, partner_status = NULL, partner_checked_in = 0, approved_at = NULL,
          status = CASE status WHEN 'Approved' THEN 'Pending' ELSE status END
        WHERE id = ?
      `).run(registration.id);
      tell([registration.user_id], 'tournament_partner', `@${username(userId)} has left your team in ${tournament.title}. Choose a new partner in the Arena.`);
      return;
    }
    db.prepare("UPDATE tournament_registrations SET status = 'Withdrawn', withdrawn_at = ? WHERE id = ?").run(nowStamp(), registration.id);
    if (hasPartner(registration)) {
      tell([registration.partner_user_id], 'tournament_partner', `@${username(userId)} has withdrawn your team from ${tournament.title}. You can enter again with someone else.`);
    }
    fillSeats(tournament);
  });
  return { ok: true };
}

const hasPlayed = (registrationId, matches) => matches.some((match) => (
  plays(match, registrationId) && ['Live', 'Completed'].includes(match.status)
));

/** Why a member can't check themselves in right now, or '' when they can. */
function checkInBlocked(tournament, registration, matches) {
  if (registration.status !== 'Approved') return 'The desk confirms your entry before you can check in.';
  if (!Number(tournament.enabled) || tournament.status === 'Completed') return 'This cup is not running.';
  if (hasPlayed(registration.id, matches)) return 'Your first match has already started.';
  if (tournament.starts_at) {
    const now = nowStamp();
    if (now.slice(0, 10) < tournament.starts_at.slice(0, 10)) return 'Check-in opens on the day of the cup.';
    if (now >= addMinutes(tournament.starts_at, -CHECK_IN_CLOSES)) return 'Check-in has closed. Speak to the desk.';
  }
  return '';
}

function checkIn(userId, tournamentId) {
  const tournament = getTournament(tournamentId);
  const registration = entryOf(tournament.id, userId);
  if (!registration) throw fail(404, 'You are not entered in this cup.');
  const blocked = checkInBlocked(tournament, registration, tournamentMatches(tournament.id));
  if (blocked) throw fail(409, blocked);
  const flag = registration.user_id === userId ? 'checked_in' : 'partner_checked_in';
  db.prepare(`UPDATE tournament_registrations SET ${flag} = 1 WHERE id = ?`).run(registration.id);
  return { ok: true, checked_in: true };
}

/* ------------------------------------------------------- the desk: entries */

function requireUndrawn(tournament) {
  if (tournament.status === 'Completed') throw fail(409, 'This cup is already finished.');
  if (isDrawn(tournament)) throw fail(409, 'The bracket is set. Mark a player absent, or replace them, instead.');
}

function approveRegistration(tournamentId, registrationId, approve) {
  const tournament = getTournament(tournamentId);
  const registration = getRegistration(tournamentId, registrationId);
  requireUndrawn(tournament);
  if (approve) {
    if (!['Pending', 'Waitlist'].includes(registration.status)) throw fail(409, 'That entry is not waiting for approval.');
    if (!isComplete(tournament, registration)) throw fail(409, 'This team still needs its second player.');
    if (registration.status === 'Waitlist' && !seatFree(tournament)) {
      throw fail(409, 'Every seat is taken. Reject an entry first.');
    }
    db.prepare("UPDATE tournament_registrations SET status = 'Approved', approved_at = ? WHERE id = ?").run(nowStamp(), registration.id);
    return { ok: true, status: 'Approved' };
  }
  if (!ACTIVE.includes(registration.status)) throw fail(409, 'That entry is already closed.');
  inTransaction(() => {
    db.prepare("UPDATE tournament_registrations SET status = 'Rejected', withdrawn_at = ? WHERE id = ?").run(nowStamp(), registration.id);
    fillSeats(tournament);
  });
  return { ok: true, status: 'Rejected' };
}

/** The desk puts two members together who are standing at the counter. */
function setPartner(tournamentId, registrationId, name) {
  const tournament = getTournament(tournamentId);
  const registration = getRegistration(tournamentId, registrationId);
  requireUndrawn(tournament);
  if (!isTeamCup(tournament)) throw fail(409, 'This cup is one against one.');
  if (!ACTIVE.includes(registration.status)) throw fail(409, 'That entry is already closed.');
  if (hasPartner(registration)) throw fail(409, 'That team is already complete.');
  const partner = findPartner(tournament, registration.user_id, name);
  inTransaction(() => {
    seatPartner(tournament, registration, partner.id);
    tell([registration.user_id, partner.id], 'tournament_partner',
      `the desk has put @${username(registration.user_id)} and @${partner.username} together in ${tournament.title}. Your team is complete.`);
  });
  return { ok: true };
}

function deskCheckIn(tournamentId, registrationId, present) {
  const tournament = getTournament(tournamentId);
  const registration = getRegistration(tournamentId, registrationId);
  if (tournament.status === 'Completed') throw fail(409, 'This cup is already finished.');
  if (registration.status !== 'Approved') throw fail(409, 'Approve the entry before checking it in.');
  db.prepare('UPDATE tournament_registrations SET checked_in = ?, partner_checked_in = ? WHERE id = ?')
    .run(present ? 1 : 0, present && isTeamCup(tournament) ? 1 : 0, registration.id);
  return { ok: true, checked_in: present };
}

/** Seats nobody has claimed go to the waitlist. */
function releaseUnclaimed(tournamentId) {
  const tournament = getTournament(tournamentId);
  requireUndrawn(tournament);
  const absent = registrationsOf(tournament.id)
    .filter((registration) => registration.status === 'Approved' && !isCheckedIn(tournament, registration));
  if (!absent.length) throw fail(409, 'Everyone approved has checked in.');
  inTransaction(() => {
    for (const registration of absent) {
      db.prepare("UPDATE tournament_registrations SET status = 'NoShow', withdrawn_at = ? WHERE id = ?").run(nowStamp(), registration.id);
    }
    fillSeats(tournament);
  });
  return { ok: true, released: absent.length };
}

/* ---------------------------------------------------------- the desk: cups */

const has = (input, key) => Object.prototype.hasOwnProperty.call(input, key) && input[key] !== undefined;
const flag = (value) => (value === true || value === 1 || value === '1' || value === 'true' ? 1 : 0);

/** The cup's own details from the desk's form, over the ones it already has. */
function readCup(input, current) {
  const cup = {
    title: has(input, 'title') ? String(input.title ?? '').trim() : current.title,
    prize: has(input, 'prize') ? String(input.prize ?? '').trim() : current.prize,
    entry_fee: has(input, 'entry_fee') ? Number(input.entry_fee) : Number(current.entry_fee),
    capacity: has(input, 'capacity') ? Number(input.capacity) : Number(current.capacity),
    starts_at: has(input, 'starts_at') ? String(input.starts_at ?? '').trim().replace('T', ' ') : current.starts_at,
    countdown: has(input, 'countdown') ? flag(input.countdown) : Number(current.countdown),
    enabled: has(input, 'enabled') ? flag(input.enabled) : Number(current.enabled)
  };
  if (cup.title.length < 3 || cup.title.length > 80) throw fail(400, 'Cup name must be 3 to 80 characters.');
  if (cup.prize.length < 2 || cup.prize.length > 80) throw fail(400, 'Describe the prize in 2 to 80 characters.');
  if (!Number.isInteger(cup.entry_fee) || cup.entry_fee < 0 || cup.entry_fee > 100000) {
    throw fail(400, 'Entry fee must be between ₹0 and ₹1,00,000.');
  }
  if (!Number.isInteger(cup.capacity) || cup.capacity < MIN_CAPACITY || cup.capacity > MAX_CAPACITY) {
    throw fail(400, `A cup takes ${MIN_CAPACITY} to ${MAX_CAPACITY} ${isTeamCup(current) ? 'teams' : 'players'}.`);
  }
  if (cup.starts_at && !validStamp(cup.starts_at)) throw fail(400, 'Choose a valid date and time, or leave the date empty.');
  if (cup.starts_at && cup.starts_at !== current.starts_at && cup.starts_at <= nowStamp()) {
    throw fail(400, 'Choose a start in the future, or leave the date empty.');
  }
  return cup;
}

function createTournament(input) {
  const game = String(input.game || '').trim();
  if (game.length < 2 || game.length > 50) throw fail(400, 'Choose the game this cup is played on.');
  const team_size = teamSizeFor(game);
  const cup = readCup(input, {
    title: '', prize: '', entry_fee: 0, capacity: team_size === 2 ? 4 : MAX_CAPACITY, starts_at: '', countdown: 1, enabled: 1, team_size
  });
  const id = nid('trn');
  const sortOrder = db.prepare('SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM tournaments').get().n;
  db.prepare(`
    INSERT INTO tournaments (id, title, game, format, starts_at, entry_fee, prize, capacity, status, accent, sort_order,
      station, match_minutes, team_size, enabled, countdown)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Open', '#b39aff', ?, ?, ?, ?, ?, ?)
  `).run(
    id, cup.title, game, formatLabel({ capacity: cup.capacity, team_size }), cup.starts_at, cup.entry_fee, cup.prize,
    cup.capacity, sortOrder, STATION, MATCH_MINUTES, team_size, cup.enabled, cup.countdown
  );
  return getTournament(id);
}

/** Changes a cup: its switch, its date, or its details. Only what is sent changes. */
function updateTournament(tournamentId, input = {}) {
  const tournament = getTournament(tournamentId);
  const cup = readCup(input, tournament);
  const drawn = isDrawn(tournament);
  const moved = cup.starts_at !== tournament.starts_at;
  const started = ['Live', 'Completed'].includes(tournament.status);
  if (!cup.enabled && Number(tournament.enabled) && tournament.status === 'Live') {
    throw fail(409, 'This cup is being played. Finish it before switching it off.');
  }
  if (moved && started) throw fail(409, "The cup has started, so its date can't change.");
  if (moved && drawn && !cup.starts_at) throw fail(409, 'The bracket is set, so the cup needs a date.');
  if (cup.capacity !== Number(tournament.capacity)) {
    if (drawn || started) throw fail(409, "The bracket is set, so the seats can't change.");
    const seated = seatedCount(tournament.id);
    if (cup.capacity < Number(tournament.capacity) && cup.capacity < seated) {
      throw fail(409, `${seated} seats are taken already. Reject an entry first.`);
    }
  }
  if (cup.enabled && !Number(tournament.enabled) && datePassed({ ...tournament, starts_at: cup.starts_at }, drawn)) {
    throw fail(409, 'Its start date has passed. Choose a new date, or remove the date.');
  }
  inTransaction(() => {
    db.prepare(`
      UPDATE tournaments
      SET title = ?, prize = ?, entry_fee = ?, capacity = ?, starts_at = ?, countdown = ?, enabled = ?, format = ?
      WHERE id = ?
    `).run(
      cup.title, cup.prize, cup.entry_fee, cup.capacity, cup.starts_at, cup.countdown, cup.enabled,
      formatLabel({ capacity: cup.capacity, team_size: tournament.team_size }), tournament.id
    );
    const updated = getTournament(tournament.id);
    if (moved && drawn) queueFrom(updated, cup.starts_at);
    if (moved && cup.starts_at) {
      const players = registrationsOf(tournament.id)
        .filter((registration) => ['Pending', 'Approved'].includes(registration.status)).flatMap(playersIn);
      tell(players, 'tournament_date', `${cup.title} now starts on ${dayLabel(cup.starts_at)} at ${time12(cup.starts_at.slice(11))}.`);
    }
    fillSeats(updated);
  });
  return getTournament(tournament.id);
}

/** Opens or closes entries on a cup that is on. */
function setTournamentStatus(tournamentId, status) {
  const tournament = getTournament(tournamentId);
  if (!['Open', 'Closed'].includes(status)) throw fail(400, 'Unknown tournament status.');
  requireUndrawn(tournament);
  if (status === 'Open' && datePassed(tournament, false)) {
    throw fail(409, 'Its start date has passed. Choose a new date, or remove the date.');
  }
  db.prepare('UPDATE tournaments SET status = ? WHERE id = ?').run(status, tournament.id);
  return { ok: true, status };
}

/* --------------------------------------------------------------- the draw */

function roundLabel(roundNo, totalRounds) {
  const remaining = totalRounds - roundNo;
  if (remaining === 0) return 'Final';
  if (remaining === 1) return 'Semi Finals';
  if (remaining === 2) return 'Quarter Finals';
  return `Round ${roundNo}`;
}

function bracketSize(count) {
  if (count <= 2) return 2;
  if (count <= 4) return 4;
  return 8;
}

// Standard bracket seeding: 1 meets the lowest seed, 2 the next lowest, and
// the top two can only meet in the final.
function seedOrder(size) {
  let order = [1, 2];
  while (order.length < size) {
    const next = order.length * 2;
    order = order.flatMap((seed) => [seed, next + 1 - seed]);
  }
  return order;
}

const totalRoundsOf = (matches) => matches.reduce((max, match) => Math.max(max, Number(match.round_no)), 0);
const isDone = (match) => ['Completed', 'Bye'].includes(match.status);

/** Gives the matches still to come their 20-minute slots, in playing order. */
function queueFrom(tournament, startAt) {
  const interval = Number(tournament.match_minutes || MATCH_MINUTES);
  const waiting = tournamentMatches(tournament.id).filter((match) => match.status === 'Scheduled');
  waiting.forEach((match, index) => {
    db.prepare('UPDATE tournament_matches SET scheduled_at = ? WHERE id = ?').run(addMinutes(startAt, index * interval), match.id);
  });
  return waiting.length;
}

function generateBracket(tournamentId) {
  const tournament = getTournament(tournamentId);
  if (tournament.status === 'Completed') throw fail(409, 'This cup is already finished.');
  if (!Number(tournament.enabled)) throw fail(409, 'Switch the cup on before drawing the bracket.');
  if (isDrawn(tournament)) throw fail(409, 'This bracket is already set.');
  const approved = db.prepare(`
    SELECT * FROM tournament_registrations WHERE tournament_id = ? AND status = 'Approved' ORDER BY created_at, rowid
  `).all(tournament.id);
  const kind = isTeamCup(tournament) ? 'teams' : 'players';
  if (approved.length < 2) throw fail(400, `Approve at least two ${kind} before drawing the bracket.`);
  if (approved.length > Number(tournament.capacity)) throw fail(409, `There are more approved ${kind} than seats.`);
  if (approved.some((registration) => !isComplete(tournament, registration))) throw fail(409, 'One of the teams still needs its second player.');
  const size = bracketSize(approved.length);
  const totalRounds = Math.round(Math.log2(size));
  inTransaction(() => {
    const insert = db.prepare(`
      INSERT INTO tournament_matches (id, tournament_id, round_no, round_label, match_no, status, station)
      VALUES (?, ?, ?, ?, ?, 'Scheduled', ?)
    `);
    for (let round = 1; round <= totalRounds; round += 1) {
      for (let matchNo = 1; matchNo <= size / (2 ** round); matchNo += 1) {
        insert.run(nid('tmt'), tournament.id, round, roundLabel(round, totalRounds), matchNo, tournament.station || STATION);
      }
    }
    approved.forEach((registration, index) => {
      db.prepare('UPDATE tournament_registrations SET seed = ? WHERE id = ?').run(index + 1, registration.id);
    });
    // Whoever is still waiting for a yes stands by, and can step in for someone absent.
    db.prepare("UPDATE tournament_registrations SET status = 'Waitlist' WHERE tournament_id = ? AND status = 'Pending'").run(tournament.id);
    db.prepare("UPDATE tournaments SET status = 'Closed' WHERE id = ?").run(tournament.id);
    const order = seedOrder(size);
    const firstRound = tournamentMatches(tournament.id).filter((match) => Number(match.round_no) === 1);
    for (const match of firstRound) {
      const at = (Number(match.match_no) - 1) * 2;
      const one = approved[order[at] - 1]?.id || null;
      const two = approved[order[at + 1] - 1]?.id || null;
      db.prepare('UPDATE tournament_matches SET player1_registration_id = ?, player2_registration_id = ? WHERE id = ?').run(one, two, match.id);
      if (!one || !two) {
        // Nobody to play: straight through to the next round.
        db.prepare("UPDATE tournament_matches SET status = 'Bye', winner_registration_id = ? WHERE id = ?").run(one || two, match.id);
        advance(tournament, { ...match, winner_registration_id: one || two });
      }
    }
    const slot = nextSlot();
    queueFrom(tournament, tournament.starts_at > slot ? tournament.starts_at : slot);
    refreshCup(tournament.id);
  });
  return { ok: true, matches: tournamentMatches(tournament.id).filter((match) => match.status !== 'Bye').length };
}

/* ------------------------------------------------------------ the bracket */

const nextMatchOf = (match, matches) => matches.find((entry) => (
  Number(entry.round_no) === Number(match.round_no) + 1 && Number(entry.match_no) === Math.ceil(Number(match.match_no) / 2)
)) || null;
const slotAfter = (match) => (Number(match.match_no) % 2 === 1 ? 'player1_registration_id' : 'player2_registration_id');

/** Keeps the cup's own status and round in step with its matches. */
function refreshCup(tournamentId) {
  const matches = tournamentMatches(tournamentId);
  const current = matches.find((match) => !isDone(match));
  if (!current) return;
  const begun = matches.some((match) => ['Live', 'Completed'].includes(match.status));
  db.prepare('UPDATE tournaments SET status = ?, current_round = ? WHERE id = ?')
    .run(begun ? 'Live' : 'Closed', current.round_label, tournamentId);
}

function finishMatch(tournament, match, winnerId, { score1 = null, score2 = null, walkover = false } = {}) {
  const now = nowStamp();
  db.prepare(`
    UPDATE tournament_matches
    SET winner_registration_id = ?, score1 = ?, score2 = ?, walkover = ?, status = 'Completed',
      started_at = COALESCE(started_at, ?), completed_at = ?
    WHERE id = ?
  `).run(winnerId, score1, score2, walkover ? 1 : 0, now, now, match.id);
  advance(tournament, { ...match, winner_registration_id: winnerId });
}

/** The winner goes on: into the next match, or up on the wall after the last. */
function advance(tournament, match) {
  const next = nextMatchOf(match, tournamentMatches(tournament.id));
  if (!next) {
    finishTournament(tournament, match.winner_registration_id);
    return;
  }
  db.prepare(`UPDATE tournament_matches SET ${slotAfter(match)} = ? WHERE id = ?`).run(match.winner_registration_id, next.id);
  // Someone already marked absent may be waiting there: then it is a walkover.
  const ready = db.prepare('SELECT * FROM tournament_matches WHERE id = ?').get(next.id);
  if (!ready.player1_registration_id || !ready.player2_registration_id) return;
  const opponentId = slotAfter(match) === 'player1_registration_id' ? ready.player2_registration_id : ready.player1_registration_id;
  if (getRegistration(tournament.id, opponentId).status === 'NoShow') {
    finishMatch(tournament, ready, match.winner_registration_id, { walkover: true });
  }
}

/** Points for taking part, once a cup and only to those who turned up. */
function awardEntryPoints(tournament, registration, userId) {
  const result = db.prepare('SELECT points_awarded FROM tournament_results WHERE tournament_id = ? AND user_id = ?').get(tournament.id, userId);
  if (!result || result.points_awarded) return;
  db.prepare('UPDATE tournament_results SET points_awarded = 1 WHERE tournament_id = ? AND user_id = ?').run(tournament.id, userId);
  // Cups entered before this paid out on entry; those members have theirs.
  const already = db.prepare(`
    SELECT 1 FROM loyalty_transactions
    WHERE user_id = ? AND type = 'tournament' AND reason = ? AND created_at >= ?
  `).get(userId, `Tournament entry · ${tournament.title}`, registration.created_at);
  const member = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (already || !member) return;
  const xp = member.tier_points + ENTRY_POINTS;
  db.prepare('UPDATE users SET loyalty_points = loyalty_points + ?, tier_points = ?, membership_tier = ? WHERE id = ?')
    .run(ENTRY_POINTS, xp, computeTier(xp), member.id);
  db.prepare(`
    INSERT INTO loyalty_transactions (id, user_id, booking_id, points, xp_delta, type, reason, created_at)
    VALUES (?, ?, NULL, ?, ?, 'tournament', ?, ?)
  `).run(nid('tx'), member.id, ENTRY_POINTS, ENTRY_POINTS, `Played in ${tournament.title}`, nowStamp());
}

const championMessage = (tournament) => `Quantum Galaxy: you are the ${tournament.title} champion. The room stood up for you — your name goes on the wall tonight.`;

function finishTournament(tournament, championRegistrationId) {
  const matches = tournamentMatches(tournament.id);
  const totalRounds = totalRoundsOf(matches);
  const champion = getRegistration(tournament.id, championRegistrationId);
  const now = nowStamp();
  const save = db.prepare(`
    INSERT INTO tournament_results (tournament_id, user_id, placement, wins, losses, champion, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(tournament_id, user_id) DO UPDATE SET
      placement = excluded.placement, wins = excluded.wins, losses = excluded.losses, champion = excluded.champion
  `);
  for (const registration of registrationsOf(tournament.id)) {
    const own = matches.filter((match) => plays(match, registration.id));
    if (!own.length) continue;
    const played = own.filter((match) => match.status === 'Completed');
    const wins = played.filter((match) => match.winner_registration_id === registration.id).length;
    const lost = played.find((match) => match.winner_registration_id !== registration.id);
    // Out in the final is 2nd, in the semis 3rd, in the quarters 5th.
    const placement = registration.id === champion.id ? 1
      : lost ? 2 ** (totalRounds - Number(lost.round_no)) + 1 : bracketSize(matches.length + 1);
    for (const userId of playersIn(registration)) {
      save.run(tournament.id, userId, placement, wins, lost ? 1 : 0, registration.id === champion.id ? 1 : 0, now);
      if (registration.status !== 'NoShow') awardEntryPoints(tournament, registration, userId);
    }
  }
  db.prepare(`
    UPDATE tournaments
    SET status = 'Completed', champion_user_id = ?, champion_partner_id = ?, current_round = 'Champion', completed_at = ?
    WHERE id = ?
  `).run(champion.user_id, hasPartner(champion) ? champion.partner_user_id : null, now, tournament.id);
  for (const userId of playersIn(champion)) {
    queueNotification({ userId, template: 'tournament_champion', message: championMessage(tournament) });
  }
}

function getMatch(tournamentId, matchId) {
  const match = db.prepare('SELECT * FROM tournament_matches WHERE id = ? AND tournament_id = ?').get(matchId, tournamentId);
  if (!match) throw fail(404, 'Match not found.');
  return match;
}

function startMatch(tournamentId, matchId) {
  const tournament = getTournament(tournamentId);
  const match = getMatch(tournament.id, matchId);
  if (!Number(tournament.enabled)) throw fail(409, 'Switch the cup on before starting a match.');
  if (match.status !== 'Scheduled') throw fail(409, 'Only a scheduled match can start.');
  if (!match.player1_registration_id || !match.player2_registration_id) throw fail(409, 'Both sides must be known before the match starts.');
  // One PS5 for every cup, not one each.
  const busy = db.prepare(`
    SELECT t.title FROM tournament_matches m JOIN tournaments t ON t.id = m.tournament_id
    WHERE m.status = 'Live' AND m.station = ?
  `).get(match.station || STATION);
  if (busy) throw fail(409, `${match.station || STATION} is already running a match in ${busy.title}. Finish it first.`);
  inTransaction(() => {
    db.prepare("UPDATE tournament_matches SET status = 'Live', started_at = ? WHERE id = ?").run(nowStamp(), match.id);
    refreshCup(tournament.id);
  });
  return { ok: true };
}

/** The higher score wins. With input.no_show, the named winner goes through unplayed. */
function recordResult(tournamentId, matchId, input = {}) {
  const tournament = getTournament(tournamentId);
  const match = getMatch(tournament.id, matchId);
  if (!['Scheduled', 'Live'].includes(match.status)) throw fail(409, 'That match is already finished.');
  const sides = [match.player1_registration_id, match.player2_registration_id];
  if (!sides[0] || !sides[1]) throw fail(409, 'Both sides must be known first.');
  const named = String(input.winner_registration_id || '');
  if (named && !sides.includes(named)) throw fail(400, 'Choose one of the two sides as the winner.');
  if (input.no_show) {
    if (!named) throw fail(400, 'Choose which side is here.');
    return declareNoShow(tournament.id, sides.find((id) => id !== named));
  }
  const blank = (value) => value === undefined || value === null || String(value).trim() === '';
  const score1 = Number(input.score1);
  const score2 = Number(input.score2);
  if (blank(input.score1) || blank(input.score2)
    || ![score1, score2].every((score) => Number.isInteger(score) && score >= 0 && score <= 99)) {
    throw fail(400, 'Enter a score between 0 and 99 for each side.');
  }
  if (score1 === score2) throw fail(400, "A match can't end level. Play on, then enter the final score.");
  const winnerId = score1 > score2 ? sides[0] : sides[1];
  if (named && named !== winnerId) throw fail(400, 'The winner must have the higher score.');
  inTransaction(() => {
    finishMatch(tournament, match, winnerId, { score1, score2 });
    refreshCup(tournament.id);
  });
  return { ok: true };
}

/** Takes back a result entered by mistake, as long as the next match hasn't been played. */
function undoResult(tournamentId, matchId) {
  const tournament = getTournament(tournamentId);
  const matches = tournamentMatches(tournament.id);
  const match = getMatch(tournament.id, matchId);
  if (match.status !== 'Completed') throw fail(409, 'Only a finished match can be undone.');
  const next = nextMatchOf(match, matches);
  if (next && ['Live', 'Completed'].includes(next.status)) throw fail(409, 'The winner has played on. Undo the later match first.');
  inTransaction(() => {
    if (next) {
      db.prepare(`UPDATE tournament_matches SET ${slotAfter(match)} = NULL WHERE id = ?`).run(next.id);
    } else {
      const champions = [tournament.champion_user_id, tournament.champion_partner_id].filter(Boolean);
      for (const userId of champions) {
        db.prepare(`
          UPDATE notifications SET status = 'Cancelled'
          WHERE user_id = ? AND template = 'tournament_champion' AND status = 'Queued' AND message = ?
        `).run(userId, championMessage(tournament));
      }
      db.prepare(`
        UPDATE tournaments SET status = 'Live', champion_user_id = NULL, champion_partner_id = NULL, completed_at = NULL WHERE id = ?
      `).run(tournament.id);
    }
    if (match.walkover) {
      const absentId = match.player1_registration_id === match.winner_registration_id
        ? match.player2_registration_id : match.player1_registration_id;
      db.prepare("UPDATE tournament_registrations SET status = 'Approved', withdrawn_at = NULL WHERE id = ? AND status = 'NoShow'").run(absentId);
    }
    db.prepare(`
      UPDATE tournament_matches
      SET status = 'Scheduled', winner_registration_id = NULL, score1 = NULL, score2 = NULL, walkover = 0,
        started_at = NULL, completed_at = NULL
      WHERE id = ?
    `).run(match.id);
    refreshCup(tournament.id);
  });
  return { ok: true };
}

function setMatchTime(tournamentId, matchId, scheduledAt) {
  const tournament = getTournament(tournamentId);
  const match = getMatch(tournament.id, matchId);
  if (isDone(match)) throw fail(409, 'A finished match cannot be rescheduled.');
  if (!validStamp(scheduledAt)) throw fail(400, 'Choose a valid date and time.');
  const interval = Number(tournament.match_minutes || MATCH_MINUTES);
  const clash = db.prepare(`
    SELECT scheduled_at FROM tournament_matches
    WHERE station = ? AND id != ? AND scheduled_at IS NOT NULL AND status IN ('Scheduled', 'Live')
  `).all(match.station || STATION, match.id)
    .find((other) => Math.abs(stampMs(other.scheduled_at) - stampMs(scheduledAt)) < interval * 60000);
  if (clash) throw fail(409, `${STATION} runs one match at a time. Leave at least ${interval} minutes between matches.`);
  db.prepare('UPDATE tournament_matches SET scheduled_at = ? WHERE id = ?').run(scheduledAt, match.id);
  return { ok: true };
}

function scheduleQueue(tournamentId, startAt) {
  const tournament = getTournament(tournamentId);
  if (!validStamp(startAt)) throw fail(400, 'Choose a valid starting time.');
  return { ok: true, matches: inTransaction(() => queueFrom(tournament, startAt)) };
}

function nextMatchFor(registrationId, matches) {
  return matches
    .filter((match) => ['Scheduled', 'Live'].includes(match.status) && plays(match, registrationId))
    .sort((a, b) => Number(b.status === 'Live') - Number(a.status === 'Live') || Number(a.round_no) - Number(b.round_no))[0] || null;
}

/** A side that isn't here. After the draw their opponent goes through, now or as soon as there is one. */
function declareNoShow(tournamentId, registrationId) {
  const tournament = getTournament(tournamentId);
  const registration = getRegistration(tournament.id, registrationId);
  if (tournament.status === 'Completed') throw fail(409, 'This cup is already finished.');
  if (!['Approved', 'Pending'].includes(registration.status)) throw fail(409, 'Only an active entry can be marked absent.');
  const matches = tournamentMatches(tournament.id);
  const match = nextMatchFor(registration.id, matches);
  if (matches.length && !match) throw fail(409, 'That entry is already out of the cup.');
  return inTransaction(() => {
    db.prepare("UPDATE tournament_registrations SET status = 'NoShow', withdrawn_at = ? WHERE id = ?").run(nowStamp(), registration.id);
    if (!match) {
      fillSeats(tournament);
      return { ok: true, advanced_opponent: false };
    }
    const opponentId = match.player1_registration_id === registration.id ? match.player2_registration_id : match.player1_registration_id;
    if (opponentId) {
      finishMatch(tournament, match, opponentId, { walkover: true });
      refreshCup(tournament.id);
    }
    return { ok: true, advanced_opponent: Boolean(opponentId) };
  });
}

/** Someone from the waitlist takes the place of an entry that hasn't played yet. */
function replaceWithWaitlist(tournamentId, registrationId, waitlistRegistrationId = '') {
  const tournament = getTournament(tournamentId);
  const target = getRegistration(tournament.id, registrationId);
  const matches = tournamentMatches(tournament.id);
  if (tournament.status === 'Completed') throw fail(409, 'This cup is already finished.');
  if (!['Approved', 'Pending', 'NoShow'].includes(target.status)) throw fail(409, 'Only an active entry can be replaced.');
  if (hasPlayed(target.id, matches)) throw fail(409, 'That entry has already played, so it cannot be replaced.');
  if (matches.length && !matches.some((match) => plays(match, target.id))) throw fail(409, 'That entry is not in the bracket.');
  const waiting = registrationsOf(tournament.id)
    .filter((entry) => entry.status === 'Waitlist' && isComplete(tournament, entry));
  const replacement = waitlistRegistrationId ? waiting.find((entry) => entry.id === waitlistRegistrationId) : waiting[0];
  if (!replacement) throw fail(409, 'Nobody on the waitlist is ready to play.');
  inTransaction(() => {
    for (const column of ['player1_registration_id', 'player2_registration_id', 'winner_registration_id']) {
      db.prepare(`UPDATE tournament_matches SET ${column} = ? WHERE tournament_id = ? AND ${column} = ?`)
        .run(replacement.id, tournament.id, target.id);
    }
    db.prepare("UPDATE tournament_registrations SET status = 'NoShow', withdrawn_at = ? WHERE id = ?").run(nowStamp(), target.id);
    db.prepare("UPDATE tournament_registrations SET status = 'Approved', approved_at = ?, seed = ? WHERE id = ?")
      .run(nowStamp(), target.seed || null, replacement.id);
    tell(playersIn(replacement), 'tournament_promoted', `you are in ${tournament.title}. A place opened up — check in at the desk before your first match on ${STATION}.`);
  });
  return { ok: true };
}

/* ---------------------------------------------------------- what is shown */

const publicPlayer = (name, avatar) => ({ username: name, avatar: avatar || 'knight' });

function publicSide(registration) {
  return {
    id: registration.id,
    username: registration.username,
    avatar: registration.avatar || 'knight',
    partner: hasPartner(registration) ? publicPlayer(registration.partner_username, registration.partner_avatar) : null,
    seed: registration.seed || null
  };
}

function publicRegistration(tournament, registration) {
  return { ...publicSide(registration), checked_in: isCheckedIn(tournament, registration), status: registration.status };
}

function matchView(match, byRegistration) {
  const side = (id) => (id && byRegistration.has(id) ? publicSide(byRegistration.get(id)) : null);
  return {
    id: match.id,
    round_no: match.round_no,
    round_label: match.round_label,
    match_no: match.match_no,
    status: match.status,
    walkover: Boolean(match.walkover),
    scheduled_at: match.status === 'Bye' ? null : match.scheduled_at,
    station: match.station || STATION,
    score1: match.score1,
    score2: match.score2,
    winner_registration_id: match.winner_registration_id,
    player1: side(match.player1_registration_id),
    player2: side(match.player2_registration_id)
  };
}

function championsOf(tournament) {
  return [tournament.champion_user_id, tournament.champion_partner_id].filter(Boolean)
    .map((id) => db.prepare('SELECT username, avatar FROM users WHERE id = ?').get(id)).filter(Boolean)
    .map((user) => publicPlayer(user.username, user.avatar));
}

/** What a cup shows everywhere: lists, its own page and the desk. */
function cupFacts(tournament, matches) {
  const drawn = matches.length > 0;
  const current = matches.find((match) => !isDone(match));
  return {
    id: tournament.id,
    title: tournament.title,
    game: tournament.game,
    format: formatLabel(tournament),
    team_size: Number(tournament.team_size),
    starts_at: tournament.starts_at || null,
    completed_at: tournament.completed_at || null,
    countdown: Boolean(Number(tournament.countdown) && tournament.starts_at),
    entry_fee: Number(tournament.entry_fee),
    prize: tournament.prize,
    capacity: Number(tournament.capacity),
    status: tournament.status,
    status_label: displayStatus(tournament, drawn),
    registration_open: registrationOpen(tournament, drawn),
    current_round: tournament.status === 'Completed' ? 'Champion' : current?.round_label || null,
    entries: entriesCount(tournament, matches)
  };
}

function viewerState(tournament, viewerId, registrations, matches, byRegistration) {
  const entry = entryOf(tournament.id, viewerId);
  const registration = entry ? byRegistration.get(entry.id) : null;
  const drawn = matches.length > 0;
  const open = registrationOpen(tournament, drawn);
  const full = seatedCount(tournament.id) >= Number(tournament.capacity);
  const active = Boolean(registration) && ACTIVE.includes(registration.status);
  const settled = active && hasPartner(registration);
  const you = {
    registration: null,
    role: null,
    partner: null,
    invitations: drawn || settled || tournament.status === 'Completed' ? [] : registrations
      .filter((other) => other.partner_user_id === viewerId && other.partner_status === 'Invited' && ACTIVE.includes(other.status))
      .map((other) => ({ registration_id: other.id, ...publicPlayer(other.username, other.avatar) })),
    can_register: open && !active && !isBarred(tournament.id, viewerId),
    waitlisted: open && !active && full,
    can_choose_partner: false,
    can_check_in: false,
    can_withdraw: false,
    check_in_note: ''
  };
  if (!registration) return you;

  const captain = registration.user_id === viewerId;
  const upcoming = nextMatchFor(registration.id, matches);
  const loss = matches.find((match) => match.status === 'Completed' && plays(match, registration.id)
    && match.winner_registration_id !== registration.id);
  const isChampion = tournament.status === 'Completed'
    && [tournament.champion_user_id, tournament.champion_partner_id].includes(viewerId);
  const mine = Boolean(captain ? registration.checked_in : registration.partner_checked_in);
  const blocked = checkInBlocked(tournament, registration, matches);
  const waitlist = registrations.filter((other) => other.status === 'Waitlist');
  return {
    ...you,
    registration: {
      id: registration.id,
      status: registration.status,
      seed: registration.seed || null,
      checked_in: mine,
      team_checked_in: isCheckedIn(tournament, registration),
      complete: isComplete(tournament, registration),
      created_at: registration.created_at
    },
    role: captain ? 'captain' : 'partner',
    partner: isTeamCup(tournament) && active ? {
      status: registration.partner_status || 'None',
      player: !captain
        ? publicPlayer(registration.username, registration.avatar)
        : registration.partner_username ? publicPlayer(registration.partner_username, registration.partner_avatar) : null
    } : null,
    waitlist_position: registration.status === 'Waitlist' && !drawn
      ? waitlist.findIndex((other) => other.id === registration.id) + 1 : null,
    next_match: upcoming ? matchView(upcoming, byRegistration) : null,
    journey: {
      ended: registration.status === 'NoShow' || Boolean(loss),
      champion: isChampion,
      reached: isChampion ? 'Champion' : loss?.round_label || null
    },
    can_choose_partner: active && captain && isTeamCup(tournament) && !settled && !drawn,
    can_check_in: !blocked && !mine,
    check_in_note: registration.status === 'Approved' && !mine ? blocked : '',
    can_withdraw: active && !drawn && tournament.status !== 'Completed'
  };
}

function publicTournament(tournament, viewerId) {
  const registrations = registrationsOf(tournament.id);
  const matches = tournamentMatches(tournament.id);
  const byRegistration = new Map(registrations.map((registration) => [registration.id, registration]));
  const currentRoundNo = Number(matches.find((match) => !isDone(match))?.round_no || totalRoundsOf(matches));
  const rounds = [...new Set(matches.map((match) => Number(match.round_no)))].map((roundNo) => {
    const own = matches.filter((match) => Number(match.round_no) === roundNo);
    const played = own.filter((match) => match.status !== 'Bye');
    const completed = played.filter(isDone).length;
    return {
      round_no: roundNo,
      label: own[0].round_label,
      matches: own.map((match) => matchView(match, byRegistration)),
      total: played.length,
      completed,
      state: completed === played.length ? 'done' : roundNo === currentRoundNo ? 'current' : 'upcoming'
    };
  });
  const toPlay = matches.filter((match) => match.status !== 'Bye');
  const played = toPlay.filter(isDone).length;
  const live = matches.find((match) => match.status === 'Live');
  const nextUp = matches.find((match) => match.status === 'Scheduled' && match.player1_registration_id && match.player2_registration_id);
  // Before the draw, the approved; after it, everyone in the bracket, absent or not.
  const players = registrations.filter((registration) => (matches.length
    ? matches.some((match) => plays(match, registration.id)) : registration.status === 'Approved'));
  const champions = championsOf(tournament);
  return {
    ...cupFacts(tournament, matches),
    station: tournament.station || STATION,
    match_minutes: Number(tournament.match_minutes || MATCH_MINUTES),
    progress: { completed: played, total: toPlay.length, percent: toPlay.length ? Math.round((played / toPlay.length) * 100) : 0 },
    players: players.map((registration) => publicRegistration(tournament, registration)),
    waitlist: matches.length ? [] : registrations.filter((registration) => registration.status === 'Waitlist')
      .map((registration, index) => ({ ...publicRegistration(tournament, registration), position: index + 1 })),
    pending_count: registrations.filter((registration) => registration.status === 'Pending').length,
    checked_in_count: players.filter((registration) => isCheckedIn(tournament, registration)).length,
    bracket: { rounds },
    now_playing: live ? matchView(live, byRegistration) : null,
    up_next: nextUp ? matchView(nextUp, byRegistration) : null,
    champion: champions[0] ? { ...champions[0], partner: champions[1] || null } : null,
    you: viewerId ? viewerState(tournament, viewerId, registrations, matches, byRegistration) : null
  };
}

/**
 * The cups the site shows, the one that matters most first: being played, then
 * the ones ahead by how soon they start, then the ones on without a date, then
 * the finished, newest first. A cup that is off isn't listed, nor is one whose
 * day came and went without a bracket.
 */
function listTournaments(viewerId) {
  const rank = (cup) => {
    if (cup.status === 'Live') return 0;
    if (cup.status === 'Completed') return 4;
    if (cup.starts_at) return 1;
    return cup.status_label === 'Registration closed' ? 3 : 2;
  };
  return db.prepare("SELECT * FROM tournaments WHERE status != 'Hidden' AND enabled = 1 ORDER BY sort_order").all()
    .map((tournament) => ({ tournament, matches: tournamentMatches(tournament.id) }))
    .filter(({ tournament, matches }) => !datePassed(tournament, matches.length > 0)
      || nowStamp() < addMinutes(tournament.starts_at, 24 * 60))
    .map(({ tournament, matches }) => {
      const mine = viewerId ? entryOf(tournament.id, viewerId) : null;
      const count = (...statuses) => db.prepare(`
        SELECT COUNT(*) AS n FROM tournament_registrations
        WHERE tournament_id = ? AND status IN (${statuses.map(() => '?').join(', ')})
      `).get(tournament.id, ...statuses).n;
      return {
        ...cupFacts(tournament, matches),
        accent: tournament.accent,
        approved: matches.length ? entriesCount(tournament, matches) : count('Approved'),
        waitlist: matches.length ? 0 : count('Waitlist'),
        joined: Boolean(mine) && ACTIVE.includes(mine.status),
        my_status: mine?.status || null,
        champion: championsOf(tournament).map((user) => user.username).join(' & ') || null
      };
    })
    .sort((a, b) => rank(a) - rank(b) || (a.status === 'Completed'
      ? String(b.completed_at).localeCompare(String(a.completed_at))
      : String(a.starts_at || '9').localeCompare(String(b.starts_at || '9'))));
}

function hallOfFame() {
  return db.prepare(`
    SELECT * FROM tournaments WHERE status = 'Completed' AND champion_user_id IS NOT NULL
    ORDER BY COALESCE(completed_at, starts_at) DESC LIMIT 12
  `).all().map((tournament) => {
    const [first, second] = championsOf(tournament);
    return {
      id: tournament.id,
      title: tournament.title,
      game: tournament.game,
      month: monthLabel(tournament.starts_at || tournament.completed_at),
      ...first,
      partner: second || null
    };
  });
}

function memberTournamentProfile(userId) {
  const entries = db.prepare(`
    SELECT r.*, t.title, t.game, t.status AS tournament_status, t.starts_at, t.team_size, t.enabled
    FROM tournament_registrations r
    JOIN tournaments t ON t.id = r.tournament_id
    WHERE r.user_id = ? OR (r.partner_user_id = ? AND r.partner_status = 'Accepted')
    ORDER BY CASE t.starts_at WHEN '' THEN 1 ELSE 0 END, t.starts_at
  `).all(userId, userId);
  const invitations = db.prepare(`
    SELECT r.id, r.tournament_id, t.title, u.username, u.avatar
    FROM tournament_registrations r
    JOIN tournaments t ON t.id = r.tournament_id
    JOIN users u ON u.id = r.user_id
    WHERE r.partner_user_id = ? AND r.partner_status = 'Invited' AND r.status IN ('Pending', 'Approved', 'Waitlist')
      AND t.enabled = 1 AND t.status IN ('Open', 'Closed')
      AND NOT EXISTS (SELECT 1 FROM tournament_matches m WHERE m.tournament_id = t.id)
  `).all(userId);
  // A result only stands while its cup is finished: undoing the final takes it back.
  const results = db.prepare(`
    SELECT r.placement, r.wins, r.losses, r.champion, t.id AS tournament_id, t.title, t.game, t.starts_at, t.completed_at
    FROM tournament_results r
    JOIN tournaments t ON t.id = r.tournament_id
    WHERE r.user_id = ? AND t.status = 'Completed'
    ORDER BY COALESCE(t.completed_at, t.starts_at) DESC
  `).all(userId);
  const wins = db.prepare(`
    SELECT COUNT(*) AS n
    FROM tournament_matches m
    JOIN tournament_registrations r ON r.id = m.winner_registration_id
    WHERE m.status = 'Completed' AND m.player1_registration_id IS NOT NULL AND m.player2_registration_id IS NOT NULL
      AND (r.user_id = ? OR (r.partner_user_id = ? AND r.partner_status = 'Accepted'))
  `).get(userId, userId).n;
  const championships = results.filter((result) => result.champion).length;
  const best = results.length ? Math.min(...results.map((result) => Number(result.placement))) : null;
  return {
    stats: {
      joined: results.length,
      wins,
      championships,
      best_placement: best,
      matches: results.reduce((sum, result) => sum + Number(result.wins) + Number(result.losses), 0)
    },
    achievements: [
      { id: 'first', label: 'First Tournament', note: 'Play your first cup', earned: results.length > 0 },
      { id: 'top4', label: 'Top 4', note: 'Reach a semi-final', earned: Boolean(best && best <= 4) },
      { id: 'runner', label: 'Runner Up', note: 'Reach a final', earned: Boolean(best && best <= 2) },
      { id: 'champion', label: 'Champion', note: 'Win a cup', earned: championships > 0 },
      { id: 'galaxy', label: 'Galaxy Champion', note: 'Win three cups', earned: championships >= 3 }
    ],
    invitations: invitations.map((row) => ({
      registration_id: row.id, tournament_id: row.tournament_id, title: row.title, ...publicPlayer(row.username, row.avatar)
    })),
    active: entries
      .filter((entry) => Number(entry.enabled) && ['Open', 'Closed', 'Live'].includes(entry.tournament_status) && ACTIVE.includes(entry.status))
      .map((entry) => ({
        tournament_id: entry.tournament_id,
        title: entry.title,
        game: entry.game,
        starts_at: entry.starts_at || null,
        status: entry.status,
        needs_partner: !isComplete(entry, entry),
        checked_in: Boolean(entry.user_id === userId ? entry.checked_in : entry.partner_checked_in)
      })),
    history: results.map((result) => ({
      tournament_id: result.tournament_id,
      title: result.title,
      game: result.game,
      starts_at: result.starts_at || result.completed_at,
      placement: Number(result.placement),
      wins: Number(result.wins),
      losses: Number(result.losses),
      champion: Boolean(result.champion)
    }))
  };
}

/** Everything the desk needs, for every cup, on or off. */
function adminSnapshot() {
  const order = { Live: 0, Open: 1, Closed: 1, Completed: 2 };
  const cups = db.prepare("SELECT * FROM tournaments WHERE status != 'Hidden' ORDER BY sort_order").all()
    .map((tournament) => {
      const matches = tournamentMatches(tournament.id);
      const registrations = registrationsOf(tournament.id);
      const drawn = matches.length > 0;
      const count = (status) => registrations.filter((registration) => registration.status === status).length;
      const enabled = Boolean(Number(tournament.enabled));
      const passed = datePassed(tournament, drawn);
      return {
        cup: {
          ...cupFacts(tournament, matches),
          enabled,
          countdown: Boolean(Number(tournament.countdown)),
          date_passed: passed,
          status_label: tournament.status === 'Completed' ? 'Completed' : !enabled ? 'Off'
            : passed ? 'Date passed' : displayStatus(tournament, drawn),
          seated: seatedCount(tournament.id),
          approved: drawn ? entriesCount(tournament, matches) : count('Approved'),
          pending: count('Pending'),
          waitlist: count('Waitlist'),
          bracket: matches.length,
          champion_username: championsOf(tournament).map((user) => user.username).join(' & ') || null
        },
        registrations: registrations.map((registration) => ({
          id: registration.id,
          tournament_id: tournament.id,
          status: registration.status,
          seed: registration.seed,
          name: registration.name,
          username: registration.username,
          member_id: registration.member_id,
          partner_name: registration.partner_name,
          partner_username: registration.partner_username,
          partner_status: isTeamCup(tournament) ? registration.partner_status || 'None' : null,
          complete: isComplete(tournament, registration),
          checked_in: isCheckedIn(tournament, registration),
          half_checked_in: isTeamCup(tournament) && !isCheckedIn(tournament, registration)
            && Boolean(registration.checked_in || registration.partner_checked_in),
          playing: Boolean(nextMatchFor(registration.id, matches)),
          has_played: hasPlayed(registration.id, matches)
        })),
        matches: matches.map((match) => {
          const next = nextMatchOf(match, matches);
          const side = (id) => registrations.find((registration) => registration.id === id);
          const name = (registration) => (registration
            ? [registration.username, hasPartner(registration) ? registration.partner_username : null].filter(Boolean).map((part) => `@${part}`).join(' & ')
            : null);
          return {
            ...match,
            walkover: Boolean(match.walkover),
            player1_name: name(side(match.player1_registration_id)),
            player2_name: name(side(match.player2_registration_id)),
            can_undo: match.status === 'Completed' && !(next && ['Live', 'Completed'].includes(next.status))
          };
        })
      };
    })
    // Otherwise the cups keep their places, so one never moves away from the
    // hand that just switched it or changed its date.
    .sort((a, b) => order[a.cup.status] - order[b.cup.status]);
  return {
    tournaments: cups.map((entry) => entry.cup),
    registrations: cups.flatMap((entry) => entry.registrations),
    matches: cups.flatMap((entry) => entry.matches)
  };
}

module.exports = {
  getTournament,
  listTournaments,
  publicTournament,
  memberTournamentProfile,
  hallOfFame,
  joinTournament,
  withdrawRegistration,
  choosePartner,
  answerInvitation,
  checkIn,
  approveRegistration,
  setPartner,
  deskCheckIn,
  releaseUnclaimed,
  createTournament,
  updateTournament,
  setTournamentStatus,
  generateBracket,
  startMatch,
  recordResult,
  undoResult,
  setMatchTime,
  scheduleQueue,
  replaceWithWaitlist,
  declareNoShow,
  adminSnapshot
};
