/*
 * Quantum Galaxy tournament desk.
 *
 * One PlayStation 5, one display, one match at a time. Every cup is a
 * single-elimination bracket of at most eight entries, queued in 20-minute
 * slots on station PS5-01. An entry is one player in a 1v1 cup (Mortal Kombat)
 * and a team of two in a 2v2 one (football, wrestling); the game decides which.
 *
 * The desk switches a cup on, with a start date or without one, approves the
 * entries and draws the bracket. The draw is random, and a draft at first: only
 * the desk sees it, and can shuffle it or swap two entries, until it goes on the
 * site. From there the bracket advances itself, and the public page only ever
 * sees handles and avatars.
 */

const crypto = require('node:crypto');

const {
  db, fail, nowStamp, nid, queueNotification, time12, endTime12, computeTier, teamSizeFor,
  availability, roomBookingsOn, cupHoldsOn, cupHoldOn, overlaps, lockRoom, offerWaitlist
} = require('./db');

const STATION = 'PS5-01';
const MATCH_MINUTES = 20;
const MAX_CAPACITY = 8;
const MIN_CAPACITY = 2;
const ENTRY_POINTS = 25;
const CHECK_IN_CLOSES = 15; // minutes before the start
const THIRD_PLACE = 'Third place';
const ACTIVE = ['Pending', 'Approved', 'Waitlist'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/* ---------------------------------------------------------------- helpers */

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

async function getTournament(id) {
  const tournament = await db.prepare('SELECT * FROM tournaments WHERE id = ?').get(id);
  if (!tournament) throw fail(404, 'Tournament not found.');
  return tournament;
}

/** Rows that belong to some cups, by cup. */
function byCup(tournamentIds, rows) {
  const groups = new Map(tournamentIds.map((id) => [id, []]));
  for (const row of rows) groups.get(row.tournament_id).push(row);
  return groups;
}

// The database is a network trip away, so a page about many cups asks for their matches,
// entries and champions once each, not once a cup. Matches come in the order they are
// played: round by round, and the one for third place before the final.
async function matchesIn(tournamentIds) {
  return byCup(tournamentIds, await db.prepare(`
    SELECT * FROM tournament_matches WHERE tournament_id = ANY(?)
    ORDER BY round_no, round_label <> '${THIRD_PLACE}', match_no
  `).all(tournamentIds));
}

async function tournamentMatches(id) {
  return (await matchesIn([id])).get(id);
}

const isTeamCup = (tournament) => Number(tournament.team_size) === 2;
/** Drawn, but only the desk can see it yet. */
const isDraft = (tournament) => Boolean(Number(tournament.draft));
/** The bracket as the site shows it: none while it is a draft. */
const shownMatches = (tournament, matches) => (isDraft(tournament) ? [] : matches);
const isDrawn = async (tournament) => Boolean(
  await db.prepare('SELECT 1 FROM tournament_matches WHERE tournament_id = ? LIMIT 1').get(tournament.id)
);

function formatLabel(tournament) {
  const capacity = Number(tournament.capacity);
  return `Single elimination · ${capacity} ${isTeamCup(tournament) ? 'teams of 2' : 'players'}`;
}

/** A cup whose start has come and gone without a bracket. */
function datePassed(tournament, drawn) {
  return ['Open', 'Closed'].includes(tournament.status) && !drawn
    && Boolean(tournament.starts_at) && nowStamp() >= tournament.starts_at;
}

function registrationOpen(tournament, drawn) {
  if (!Number(tournament.enabled) || tournament.status !== 'Open' || drawn) return false;
  if (tournament.registration_closes_at && nowStamp() >= tournament.registration_closes_at) return false;
  return !tournament.starts_at || nowStamp() < tournament.starts_at;
}

function displayStatus(tournament, drawn) {
  if (tournament.status === 'Completed') return 'Completed';
  if (tournament.status === 'Live') return 'Live';
  if (drawn) return 'Bracket set';
  return registrationOpen(tournament, drawn) ? 'Registration open' : 'Registration closed';
}

/* -------------------------------------------------------------- the room */

/** The day a cup has the room, and its hours that day; null when it needs none. A draft asks only for its date. */
function holdOf(tournament, all) {
  const matches = shownMatches(tournament, all);
  if (!Number(tournament.enabled) || tournament.status === 'Completed') return null;
  const next = matches.find((match) => !isDone(match) && match.scheduled_at);
  const date = String((matches.length ? next?.scheduled_at : tournament.starts_at) || '').slice(0, 10);
  const hold = date && date >= nowStamp().slice(0, 10) ? cupHoldOn(tournament, matches, date) : null;
  return hold && { ...hold, date };
}

const meets = (a, b) => a.id !== b.id && overlaps(a.start_time, a.duration_hours, b.start_time, b.duration_hours);
const holder = (taken) => ({
  name: taken.cup ? taken.cup.title : taken.customer_name,
  reference: taken.booking_reference || null,
  from: time12(taken.start_time),
  until: endTime12(taken.start_time, taken.duration_hours)
});

/** A cup's date is only taken when the room is free for it: a member's booking comes first. */
async function requireRoom(tournament) {
  const hold = holdOf(tournament, await tournamentMatches(tournament.id));
  if (!hold) return;
  const others = [...await roomBookingsOn(hold.date), ...await cupHoldsOn(hold.date)].filter((other) => meets(hold, other));
  if (!others.length) return;
  const first = holder(others.sort((a, b) => a.start_time.localeCompare(b.start_time))[0]);
  const needs = `The cup needs the room on ${dayLabel(hold.date)} from ${time12(hold.start_time)} to ${endTime12(hold.start_time, hold.duration_hours)}`;
  const more = others.length > 1 ? `, and ${others.length - 1} more ${others.length === 2 ? 'is' : 'are'} in the way` : '';
  throw fail(409, `${needs}, but ${first.name}${first.reference ? ` (${first.reference})` : ''} has it from ${first.from} to ${first.until}${more}. Choose another time, or free those hours first.`);
}

/** What the desk is told of each cup's hours, and of whoever else has the room in them. */
async function roomsOf(holds) {
  const booked = holds.length ? await db.prepare(`
    SELECT id, customer_name, booking_reference, booking_date AS date, start_time, duration_hours FROM bookings
    WHERE booking_date = ANY(?) AND status IN ('Confirmed', 'Checked-in') ORDER BY booking_date, start_time
  `).all(holds.map((hold) => hold.date)) : [];
  return new Map(holds.map((hold) => {
    const [hour, minute] = hold.start_time.split(':').map(Number);
    // Sessions start on the hour, so that is when the room can be booked again.
    const until = Math.min(24, Math.ceil(Number((hour + minute / 60 + hold.duration_hours).toFixed(4))));
    return [hold.id, {
      from: hold.start_time,
      until: `${String(until % 24).padStart(2, '0')}:00`,
      clashes: [...booked, ...holds].filter((other) => other.date === hold.date && meets(hold, other)).map(holder)
    }];
  }));
}

/** Members waiting for a day hear of it when a cup gives some of its hours back. */
async function offerFreedHours(hold) {
  if (!hold) return;
  const { slots } = await availability({ date: hold.date, hardwareId: 'ps5', durationMinutes: 60 });
  const freed = slots.find((slot) => slot.open && overlaps(slot.time, 1, hold.start_time, hold.duration_hours));
  if (freed) await offerWaitlist(hold.date, freed.time);
}

/* --------------------------------------------------------------- entries */

async function registrationsIn(tournamentIds) {
  return byCup(tournamentIds, await db.prepare(`
    SELECT r.*, u.name, u.username, u.avatar, u.member_id,
      p.name AS partner_name, p.username AS partner_username, p.avatar AS partner_avatar,
      p.member_id AS partner_member_id
    FROM tournament_registrations r
    JOIN users u ON u.id = r.user_id
    LEFT JOIN users p ON p.id = r.partner_user_id
    WHERE r.tournament_id = ANY(?)
    ORDER BY CASE r.status WHEN 'Approved' THEN 0 WHEN 'Pending' THEN 1 WHEN 'Waitlist' THEN 2 ELSE 3 END,
      r.created_at, r.row_seq
  `).all(tournamentIds));
}

async function registrationsOf(tournamentId) {
  return (await registrationsIn([tournamentId])).get(tournamentId);
}

async function getRegistration(tournamentId, registrationId) {
  const registration = await db.prepare(`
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

/** The entry a member plays in, whether they made it or joined it; or their last closed one. By cup. */
async function entriesOf(tournamentIds, userId) {
  const rows = await db.prepare(`
    SELECT DISTINCT ON (tournament_id) * FROM tournament_registrations
    WHERE tournament_id = ANY(?) AND (user_id = ? OR (partner_user_id = ? AND partner_status = 'Accepted'))
    ORDER BY tournament_id,
      CASE WHEN status IN ('Pending', 'Approved', 'Waitlist') THEN 0 WHEN status = 'NoShow' THEN 1 ELSE 2 END,
      created_at DESC, row_seq DESC
  `).all(tournamentIds, userId, userId);
  return new Map(rows.map((row) => [row.tournament_id, row]));
}

async function entryOf(tournamentId, userId) {
  return (await entriesOf([tournamentId], userId)).get(tournamentId) || null;
}

async function seatedCount(id) {
  return (await db.prepare(`
    SELECT COUNT(*) AS n FROM tournament_registrations
    WHERE tournament_id = ? AND status IN ('Pending', 'Approved')
  `).get(id)).n;
}

const seatFree = async (tournament) => await seatedCount(tournament.id) < Number(tournament.capacity);

/** Seats taken, from entries already read. */
const seatedIn = (registrations) => registrations
  .filter((registration) => ['Pending', 'Approved'].includes(registration.status)).length;

/** Everyone in the bracket once it is drawn, everyone holding a seat before that. */
function entriesCount(matches, seated) {
  if (!matches.length) return seated;
  return new Set(matches.flatMap((match) => [match.player1_registration_id, match.player2_registration_id]).filter(Boolean)).size;
}

async function username(userId) {
  return (await db.prepare('SELECT username FROM users WHERE id = ?').get(userId))?.username || 'someone';
}

async function tell(userIds, template, message) {
  for (const userId of userIds) await queueNotification({ userId, template, message: `Quantum Galaxy: ${message}` });
}

/** Turned away by the desk, or marked absent: this cup is over for them. */
async function isBarred(tournamentId, userId) {
  return Boolean(await db.prepare(`
    SELECT 1 FROM tournament_registrations
    WHERE tournament_id = ? AND user_id = ? AND status IN ('Rejected', 'NoShow')
  `).get(tournamentId, userId));
}

/** Seats that are free go to the waitlist, first come first served. */
async function fillSeats(tournament) {
  if (await isDrawn(tournament) || tournament.status === 'Completed') return;
  while (await seatFree(tournament)) {
    const next = await db.prepare(`
      SELECT * FROM tournament_registrations
      WHERE tournament_id = ? AND status = 'Waitlist' ORDER BY created_at, row_seq LIMIT 1
    `).get(tournament.id);
    if (!next) return;
    // A team still looking for its second player holds the seat, but can't be confirmed yet.
    const ready = isComplete(tournament, next);
    await db.prepare('UPDATE tournament_registrations SET status = ?, approved_at = ? WHERE id = ?')
      .run(ready ? 'Approved' : 'Pending', ready ? nowStamp() : null, next.id);
    const fee = Number(tournament.entry_fee);
    const by = tournament.starts_at
      ? ` Check in at the desk by ${time12(addMinutes(tournament.starts_at, -CHECK_IN_CLOSES).slice(11))} on ${dayLabel(tournament.starts_at)}`
      : ' Check in at the desk when you arrive';
    await tell(playersIn(next), 'tournament_promoted', ready
      ? `a seat opened in ${tournament.title}. You are in.${by}${fee ? ` and bring the ₹${fee} entry` : ''}.`
      : `a seat opened in ${tournament.title} and it is yours. Choose a partner in the Arena to confirm your team.`);
  }
}

/* --------------------------------------------------------------- partners */

async function findPartner(tournament, userId, name) {
  const handle = String(name || '').trim().replace(/^@/, '').toLowerCase();
  if (!handle) throw fail(400, "Enter your partner's username.");
  const partner = await db.prepare("SELECT id, username, role FROM users WHERE lower(username) = ?").get(handle);
  if (!partner || partner.role !== 'member') {
    throw fail(404, `No member is called @${handle}. Check the spelling, or ask them to make a free account first.`);
  }
  if (partner.id === userId) throw fail(400, 'Choose someone else as your partner.');
  if (await isBarred(tournament.id, partner.id)) throw fail(409, `@${partner.username} can't enter this cup.`);
  const theirs = await entryOf(tournament.id, partner.id);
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
async function seatPartner(tournament, registration, userId) {
  const own = await db.prepare(`
    SELECT * FROM tournament_registrations
    WHERE tournament_id = ? AND user_id = ? AND id != ? AND status IN ('Pending', 'Approved', 'Waitlist')
  `).get(tournament.id, userId, registration.id);
  if (own) {
    await db.prepare(`
      UPDATE tournament_registrations
      SET status = 'Withdrawn', withdrawn_at = ?, partner_user_id = NULL, partner_status = NULL, checked_in = 0
      WHERE id = ?
    `).run(nowStamp(), own.id);
    if (own.status !== 'Waitlist' && registration.status === 'Waitlist') {
      await db.prepare("UPDATE tournament_registrations SET status = 'Pending' WHERE id = ?").run(registration.id);
    }
    if (own.created_at < registration.created_at) {
      await db.prepare('UPDATE tournament_registrations SET created_at = ? WHERE id = ?').run(own.created_at, registration.id);
    }
  }
  await db.prepare(`
    UPDATE tournament_registrations
    SET partner_user_id = ?, partner_status = 'Accepted', partner_checked_in = 0 WHERE id = ?
  `).run(userId, registration.id);
  const others = await db.prepare(`
    SELECT * FROM tournament_registrations
    WHERE tournament_id = ? AND id != ? AND partner_status = 'Invited' AND partner_user_id IN (?, ?)
      AND status IN ('Pending', 'Approved', 'Waitlist')
    ORDER BY row_seq
  `).all(tournament.id, registration.id, userId, registration.user_id);
  for (const other of others) {
    const taken = await username(other.partner_user_id);
    await db.prepare('UPDATE tournament_registrations SET partner_user_id = NULL, partner_status = NULL WHERE id = ?').run(other.id);
    await tell([other.user_id], 'tournament_partner', `@${taken} joined another team in ${tournament.title}. Choose a new partner in the Arena.`);
  }
  await fillSeats(tournament);
}

async function openTeam(tournament, clause, ...params) {
  return await db.prepare(`
    SELECT * FROM tournament_registrations
    WHERE tournament_id = ? AND status IN ('Pending', 'Approved', 'Waitlist') AND ${clause}
    ORDER BY CASE status WHEN 'Waitlist' THEN 1 ELSE 0 END, created_at, row_seq LIMIT 1
  `).get(tournament.id, ...params);
}

/** Someone else who asked to be paired up. */
const nextLooking = async (tournament, userId) => await openTeam(tournament, "partner_status = 'Looking' AND user_id != ?", userId);
/** The team `fromId` made, if it is waiting for `userId` to say yes. */
const invitationFrom = async (tournament, fromId, userId) => await openTeam(
  tournament, "partner_status = 'Invited' AND user_id = ? AND partner_user_id = ?", fromId, userId
);

async function invite(tournament, registrationId, userId, partner) {
  await db.prepare("UPDATE tournament_registrations SET partner_user_id = ?, partner_status = 'Invited', partner_checked_in = 0 WHERE id = ?")
    .run(partner.id, registrationId);
  await tell([partner.id], 'tournament_invite', `@${await username(userId)} wants you as their partner in ${tournament.title}. Open the Arena to accept.`);
}

/**
 * Finds the second player for a member's entry: the one they named, or, with
 * no name, whoever else asked to be paired up. Returns the team if it is
 * complete straight away.
 */
async function matchPartner(tournament, userId, partner) {
  const team = partner ? await invitationFrom(tournament, partner.id, userId) : await nextLooking(tournament, userId);
  if (!team) return null;
  await seatPartner(tournament, team, userId);
  await tell([team.user_id], 'tournament_partner', partner
    ? `@${await username(userId)} is your partner in ${tournament.title}. Your team is complete.`
    : `you are paired with @${await username(userId)} in ${tournament.title}. Your team is complete.`);
  return await getRegistration(tournament.id, team.id);
}

async function choosePartner(userId, tournamentId, input = {}) {
  const tournament = await getTournament(tournamentId);
  const registration = await entryOf(tournament.id, userId);
  if (!isTeamCup(tournament)) throw fail(409, 'This cup is one against one.');
  if (!registration || !ACTIVE.includes(registration.status)) throw fail(404, 'You are not entered in this cup.');
  if (await isDrawn(tournament)) throw fail(409, 'Entries are settled for the draw. Ask the desk to change a team.');
  if (hasPartner(registration)) throw fail(409, 'Your team is already complete.');
  const named = String(input.partner || '').trim();
  const partner = named ? await findPartner(tournament, userId, named) : null;
  return await db.transaction(async () => {
    const team = await matchPartner(tournament, userId, partner);
    if (team) return { complete: true, invited: null };
    if (partner) {
      await invite(tournament, registration.id, userId, partner);
      return { complete: false, invited: partner.username };
    }
    await db.prepare("UPDATE tournament_registrations SET partner_user_id = NULL, partner_status = 'Looking' WHERE id = ?").run(registration.id);
    return { complete: false, invited: null };
  });
}

async function answerInvitation(userId, tournamentId, registrationId, accept) {
  const tournament = await getTournament(tournamentId);
  const registration = await getRegistration(tournament.id, registrationId);
  if (registration.partner_user_id !== userId || registration.partner_status !== 'Invited' || !ACTIVE.includes(registration.status)) {
    throw fail(409, 'That invitation is no longer open.');
  }
  if (!Number(tournament.enabled) || tournament.status === 'Completed' || await isDrawn(tournament)) {
    throw fail(409, 'Teams for this cup are already set.');
  }
  return await db.transaction(async () => {
    if (!accept) {
      await db.prepare('UPDATE tournament_registrations SET partner_user_id = NULL, partner_status = NULL WHERE id = ?').run(registration.id);
      await tell([registration.user_id], 'tournament_partner', `@${await username(userId)} can't play in ${tournament.title}. Choose a new partner in the Arena.`);
      return { accepted: false };
    }
    if (await isBarred(tournament.id, userId)) throw fail(409, 'Your entry in this cup was closed by the desk.');
    const own = await entryOf(tournament.id, userId);
    if (own && ACTIVE.includes(own.status) && hasPartner(own)) throw fail(409, 'You are already on a team in this cup.');
    await seatPartner(tournament, registration, userId);
    await tell([registration.user_id], 'tournament_partner', `@${await username(userId)} is your partner in ${tournament.title}. Your team is complete.`);
    return { accepted: true };
  });
}

/* --------------------------------------------------------------- entering */

/** In a 2v2 cup, input.partner names the second player; without one, the member is paired up. */
async function joinTournament(userId, tournamentId, input = {}) {
  const tournament = await getTournament(tournamentId);
  const current = await entryOf(tournament.id, userId);
  if (current && ACTIVE.includes(current.status)) {
    return { registration: current, status: current.status, already: true, tournament };
  }
  if (!registrationOpen(tournament, await isDrawn(tournament))) throw fail(409, 'Registration for this cup is closed.');
  if (await isBarred(tournament.id, userId)) throw fail(409, 'Your entry in this cup was closed by the desk.');
  const team = isTeamCup(tournament);
  const named = team ? String(input.partner || '').trim() : '';
  const partner = named ? await findPartner(tournament, userId, named) : null;
  const registration = await db.transaction(async () => {
    const ready = team ? await matchPartner(tournament, userId, partner) : null;
    if (ready) return ready;
    const status = await seatFree(tournament) ? 'Pending' : 'Waitlist';
    const own = await db.prepare('SELECT id FROM tournament_registrations WHERE tournament_id = ? AND user_id = ?').get(tournament.id, userId);
    const id = own?.id || nid('reg');
    if (own) {
      // Back in after withdrawing: a new entry, at the end of the line.
      await db.prepare(`
        UPDATE tournament_registrations
        SET status = ?, checked_in = 0, created_at = ?, approved_at = NULL, withdrawn_at = NULL,
          partner_user_id = NULL, partner_status = ?, partner_checked_in = 0
        WHERE id = ?
      `).run(status, nowStamp(), team ? 'Looking' : null, id);
    } else {
      await db.prepare(`
        INSERT INTO tournament_registrations (id, tournament_id, user_id, status, checked_in, created_at, partner_status)
        VALUES (?, ?, ?, ?, 0, ?, ?)
      `).run(id, tournament.id, userId, status, nowStamp(), team ? 'Looking' : null);
    }
    if (partner) await invite(tournament, id, userId, partner);
    return await getRegistration(tournament.id, id);
  });
  return { registration, status: registration.status, already: false, tournament };
}

async function withdrawRegistration(userId, tournamentId) {
  const tournament = await getTournament(tournamentId);
  const registration = await entryOf(tournament.id, userId);
  if (!registration) throw fail(404, 'You are not entered in this cup.');
  if (!ACTIVE.includes(registration.status)) throw fail(409, 'Your entry in this cup is already closed.');
  if (tournament.status === 'Completed') throw fail(409, 'This cup is already finished.');
  if (await isDrawn(tournament)) throw fail(409, 'Entries are settled for the draw. Ask the desk to withdraw you.');
  await db.transaction(async () => {
    if (registration.user_id !== userId) {
      // The second player steps out: the team keeps its place, but needs a new partner.
      await db.prepare(`
        UPDATE tournament_registrations
        SET partner_user_id = NULL, partner_status = NULL, partner_checked_in = 0, approved_at = NULL,
          status = CASE status WHEN 'Approved' THEN 'Pending' ELSE status END
        WHERE id = ?
      `).run(registration.id);
      await tell([registration.user_id], 'tournament_partner', `@${await username(userId)} has left your team in ${tournament.title}. Choose a new partner in the Arena.`);
      return;
    }
    await db.prepare("UPDATE tournament_registrations SET status = 'Withdrawn', withdrawn_at = ? WHERE id = ?").run(nowStamp(), registration.id);
    if (hasPartner(registration)) {
      await tell([registration.partner_user_id], 'tournament_partner', `@${await username(userId)} has withdrawn your team from ${tournament.title}. You can enter again with someone else.`);
    }
    await fillSeats(tournament);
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

async function checkIn(userId, tournamentId) {
  const tournament = await getTournament(tournamentId);
  const registration = await entryOf(tournament.id, userId);
  if (!registration) throw fail(404, 'You are not entered in this cup.');
  const blocked = checkInBlocked(tournament, registration, await tournamentMatches(tournament.id));
  if (blocked) throw fail(409, blocked);
  const flag = registration.user_id === userId ? 'checked_in' : 'partner_checked_in';
  await db.prepare(`UPDATE tournament_registrations SET ${flag} = 1 WHERE id = ?`).run(registration.id);
  return { ok: true, checked_in: true };
}

/* ------------------------------------------------------- the desk: entries */

async function requireUndrawn(tournament) {
  if (tournament.status === 'Completed') throw fail(409, 'This cup is already finished.');
  if (!await isDrawn(tournament)) return;
  throw fail(409, isDraft(tournament)
    ? 'The bracket is drawn. Go back to the entries to change them.'
    : 'The bracket is set. Mark a player absent, or replace them, instead.');
}

async function approveRegistration(tournamentId, registrationId, approve) {
  const tournament = await getTournament(tournamentId);
  const registration = await getRegistration(tournamentId, registrationId);
  await requireUndrawn(tournament);
  if (approve) {
    if (!['Pending', 'Waitlist'].includes(registration.status)) throw fail(409, 'That entry is not waiting for approval.');
    if (!isComplete(tournament, registration)) throw fail(409, 'This team still needs its second player.');
    if (registration.status === 'Waitlist' && !await seatFree(tournament)) {
      throw fail(409, 'Every seat is taken. Reject an entry first.');
    }
    await db.prepare("UPDATE tournament_registrations SET status = 'Approved', approved_at = ? WHERE id = ?").run(nowStamp(), registration.id);
    return { ok: true, status: 'Approved' };
  }
  if (!ACTIVE.includes(registration.status)) throw fail(409, 'That entry is already closed.');
  await db.transaction(async () => {
    await db.prepare("UPDATE tournament_registrations SET status = 'Rejected', withdrawn_at = ? WHERE id = ?").run(nowStamp(), registration.id);
    await fillSeats(tournament);
  });
  return { ok: true, status: 'Rejected' };
}

/** The desk puts two members together who are standing at the counter. */
async function setPartner(tournamentId, registrationId, name) {
  const tournament = await getTournament(tournamentId);
  const registration = await getRegistration(tournamentId, registrationId);
  await requireUndrawn(tournament);
  if (!isTeamCup(tournament)) throw fail(409, 'This cup is one against one.');
  if (!ACTIVE.includes(registration.status)) throw fail(409, 'That entry is already closed.');
  if (hasPartner(registration)) throw fail(409, 'That team is already complete.');
  const partner = await findPartner(tournament, registration.user_id, name);
  await db.transaction(async () => {
    await seatPartner(tournament, registration, partner.id);
    await tell([registration.user_id, partner.id], 'tournament_partner',
      `the desk has put @${await username(registration.user_id)} and @${partner.username} together in ${tournament.title}. Your team is complete.`);
  });
  return { ok: true };
}

async function deskCheckIn(tournamentId, registrationId, present) {
  const tournament = await getTournament(tournamentId);
  const registration = await getRegistration(tournamentId, registrationId);
  if (tournament.status === 'Completed') throw fail(409, 'This cup is already finished.');
  if (registration.status !== 'Approved') throw fail(409, 'Approve the entry before checking it in.');
  await db.prepare('UPDATE tournament_registrations SET checked_in = ?, partner_checked_in = ? WHERE id = ?')
    .run(present ? 1 : 0, present && isTeamCup(tournament) ? 1 : 0, registration.id);
  return { ok: true, checked_in: present };
}

/** Seats nobody has claimed go to the waitlist. */
async function releaseUnclaimed(tournamentId) {
  const tournament = await getTournament(tournamentId);
  await requireUndrawn(tournament);
  const absent = (await registrationsOf(tournament.id))
    .filter((registration) => registration.status === 'Approved' && !isCheckedIn(tournament, registration));
  if (!absent.length) throw fail(409, 'Everyone approved has checked in.');
  await db.transaction(async () => {
    for (const registration of absent) {
      await db.prepare("UPDATE tournament_registrations SET status = 'NoShow', withdrawn_at = ? WHERE id = ?").run(nowStamp(), registration.id);
    }
    await fillSeats(tournament);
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

async function createTournament(input) {
  const game = String(input.game || '').trim();
  if (game.length < 2 || game.length > 50) throw fail(400, 'Choose the game this cup is played on.');
  const team_size = teamSizeFor(game);
  const cup = readCup(input, {
    title: '', prize: '', entry_fee: 0, capacity: team_size === 2 ? 4 : MAX_CAPACITY, starts_at: '', countdown: 1, enabled: 1, team_size
  });
  const id = nid('trn');
  const sortOrder = (await db.prepare('SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM tournaments').get()).n;
  return await db.transaction(async () => {
    await lockRoom();
    await db.prepare(`
      INSERT INTO tournaments (id, title, game, format, starts_at, entry_fee, prize, capacity, status, accent, sort_order,
        station, match_minutes, team_size, enabled, countdown)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Open', '#b39aff', ?, ?, ?, ?, ?, ?)
    `).run(
      id, cup.title, game, formatLabel({ capacity: cup.capacity, team_size }), cup.starts_at, cup.entry_fee, cup.prize,
      cup.capacity, sortOrder, STATION, MATCH_MINUTES, team_size, cup.enabled, cup.countdown
    );
    const tournament = await getTournament(id);
    await requireRoom(tournament);
    return tournament;
  });
}

/** Changes a cup: its switch, its date, or its details. Only what is sent changes. */
async function updateTournament(tournamentId, input = {}) {
  const tournament = await getTournament(tournamentId);
  const cup = readCup(input, tournament);
  const drawn = await isDrawn(tournament);
  const moved = cup.starts_at !== tournament.starts_at;
  const started = ['Live', 'Completed'].includes(tournament.status);
  if (!cup.enabled && Number(tournament.enabled) && tournament.status === 'Live') {
    throw fail(409, 'This cup is being played. Finish it before switching it off.');
  }
  if (moved && started) throw fail(409, "The cup has started, so its date can't change.");
  if (moved && drawn && !cup.starts_at) throw fail(409, 'The bracket is set, so the cup needs a date.');
  if (cup.capacity !== Number(tournament.capacity)) {
    if (drawn || started) throw fail(409, "The bracket is set, so the seats can't change.");
    const seated = await seatedCount(tournament.id);
    if (cup.capacity < Number(tournament.capacity) && cup.capacity < seated) {
      throw fail(409, `${seated} seats are taken already. Reject an entry first.`);
    }
  }
  if (cup.enabled && !Number(tournament.enabled) && datePassed({ ...tournament, starts_at: cup.starts_at }, drawn)) {
    throw fail(409, 'Its start date has passed. Choose a new date, or remove the date.');
  }
  const held = holdOf(tournament, await tournamentMatches(tournament.id));
  // Only a change that asks for the room is checked, so a name or a prize can always be put right.
  const asksForRoom = moved || (cup.enabled && !Number(tournament.enabled));
  await db.transaction(async () => {
    await lockRoom();
    await db.prepare(`
      UPDATE tournaments
      SET title = ?, prize = ?, entry_fee = ?, capacity = ?, starts_at = ?, countdown = ?, enabled = ?, format = ?
      WHERE id = ?
    `).run(
      cup.title, cup.prize, cup.entry_fee, cup.capacity, cup.starts_at, cup.countdown, cup.enabled,
      formatLabel({ capacity: cup.capacity, team_size: tournament.team_size }), tournament.id
    );
    const updated = await getTournament(tournament.id);
    if (moved && drawn) await queueFrom(updated, cup.starts_at);
    if (asksForRoom) await requireRoom(updated);
    if (moved && cup.starts_at) {
      const players = (await registrationsOf(tournament.id))
        .filter((registration) => ['Pending', 'Approved'].includes(registration.status)).flatMap(playersIn);
      await tell(players, 'tournament_date', `${cup.title} now starts on ${dayLabel(cup.starts_at)} at ${time12(cup.starts_at.slice(11))}.`);
    }
    await fillSeats(updated);
  });
  await offerFreedHours(held);
  return await getTournament(tournament.id);
}

/** Opens or closes entries on a cup that is on. */
async function setTournamentStatus(tournamentId, status) {
  const tournament = await getTournament(tournamentId);
  if (!['Open', 'Closed'].includes(status)) throw fail(400, 'Unknown tournament status.');
  await requireUndrawn(tournament);
  if (status === 'Open' && datePassed(tournament, false)) {
    throw fail(409, 'Its start date has passed. Choose a new date, or remove the date.');
  }
  await db.prepare('UPDATE tournaments SET status = ? WHERE id = ?').run(status, tournament.id);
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

// The order of places down a bracket: 1 meets the last place, 2 the one before it, so
// when the bracket isn't full the first places are the ones with nobody to play.
function placeOrder(size) {
  let order = [1, 2];
  while (order.length < size) {
    const next = order.length * 2;
    order = order.flatMap((place) => [place, next + 1 - place]);
  }
  return order;
}

/** Every order is as likely as any other. */
function shuffled(list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Entries dealt into round one, top to bottom: null where there is nobody to play. */
const dealt = (ids) => placeOrder(bracketSize(ids.length)).map((place) => ids[place - 1] || null);
/** Who meets whom in round one, whichever way round it is written. */
const pairingsOf = (places) => places.flatMap((id, i) => (i % 2 ? [] : [[id, places[i + 1]].map(String).sort().join()])).sort().join(' ');

const isThirdPlace = (match) => match.round_label === THIRD_PLACE;
const thirdPlaceOf = (matches) => matches.find(isThirdPlace) || null;
const placesIn = (matches) => matches.filter((match) => Number(match.round_no) === 1)
  .flatMap((match) => [match.player1_registration_id, match.player2_registration_id]);
const totalRoundsOf = (matches) => matches.reduce((max, match) => Math.max(max, Number(match.round_no)), 0);
const isDone = (match) => ['Completed', 'Bye'].includes(match.status);
const hasBegun = (match) => ['Live', 'Completed'].includes(match.status);
const finalOf = (matches) => matches.find((match) => Number(match.round_no) === totalRoundsOf(matches) && !isThirdPlace(match)) || null;

const slotLength = (tournament) => Number(tournament.match_minutes || MATCH_MINUTES);
const setTime = async (matchId, stamp) => await db.prepare('UPDATE tournament_matches SET scheduled_at = ? WHERE id = ?').run(stamp, matchId);
const waitingIn = async (tournament) => (await tournamentMatches(tournament.id)).filter((match) => match.status === 'Scheduled');

/** Gives the matches still to come their 20-minute slots, in playing order. */
async function queueFrom(tournament, startAt) {
  const waiting = await waitingIn(tournament);
  for (const [index, match] of waiting.entries()) await setTime(match.id, addMinutes(startAt, index * slotLength(tournament)));
  return waiting.length;
}

/** Moves the matches still to come by some minutes, keeping the gaps between them. */
async function shiftQueue(tournament, minutes) {
  const waiting = (await waitingIn(tournament)).filter((match) => match.scheduled_at);
  for (const match of waiting) await setTime(match.id, addMinutes(match.scheduled_at, minutes));
  return waiting.length;
}

/** Puts entries in their places in round one, and clears what came after. Whoever has nobody to play goes on. */
async function seatEveryone(tournament, places) {
  const seat = db.prepare(`
    UPDATE tournament_matches
    SET player1_registration_id = ?, player2_registration_id = ?, winner_registration_id = ?, status = ? WHERE id = ?
  `);
  const matches = await tournamentMatches(tournament.id);
  const first = matches.filter((match) => Number(match.round_no) === 1);
  for (const match of matches) if (!first.includes(match)) await seat.run(null, null, null, 'Scheduled', match.id);
  for (const [index, match] of first.entries()) {
    const [one, two] = places.slice(index * 2, index * 2 + 2);
    const alone = one && two ? null : one || two;
    await seat.run(one, two, alone, alone ? 'Bye' : 'Scheduled', match.id);
    if (alone) await advance(tournament, { ...match, winner_registration_id: alone });
  }
}

/** Draws the bracket at random. It is a draft: nobody but the desk sees it yet. */
async function drawBracket(tournamentId) {
  const tournament = await getTournament(tournamentId);
  if (tournament.status === 'Completed') throw fail(409, 'This cup is already finished.');
  if (!Number(tournament.enabled)) throw fail(409, 'Switch the cup on before drawing the bracket.');
  if (await isDrawn(tournament)) throw fail(409, 'This bracket is already drawn.');
  const approved = (await registrationsOf(tournament.id)).filter((registration) => registration.status === 'Approved');
  const kind = isTeamCup(tournament) ? 'teams' : 'players';
  if (approved.length < 2) throw fail(400, `Approve at least two ${kind} before drawing the bracket.`);
  if (approved.length > Number(tournament.capacity)) throw fail(409, `There are more approved ${kind} than seats.`);
  if (approved.some((registration) => !isComplete(tournament, registration))) throw fail(409, 'One of the teams still needs its second player.');
  const size = bracketSize(approved.length);
  const totalRounds = Math.round(Math.log2(size));
  await db.transaction(async () => {
    const insert = db.prepare(`
      INSERT INTO tournament_matches (id, tournament_id, round_no, round_label, match_no, status, station)
      VALUES (?, ?, ?, ?, ?, 'Scheduled', ?)
    `);
    for (let round = 1; round <= totalRounds; round += 1) {
      for (let matchNo = 1; matchNo <= size / (2 ** round); matchNo += 1) {
        await insert.run(nid('tmt'), tournament.id, round, roundLabel(round, totalRounds), matchNo, tournament.station || STATION);
      }
    }
    await db.prepare("UPDATE tournaments SET status = 'Closed', draft = 1 WHERE id = ?").run(tournament.id);
    await seatEveryone(tournament, dealt(shuffled(approved.map((registration) => registration.id))));
    const slot = nextSlot();
    await queueFrom(tournament, tournament.starts_at > slot ? tournament.starts_at : slot);
    await refreshCup(tournament.id);
  });
  return { ok: true, matches: (await tournamentMatches(tournament.id)).filter((match) => match.status !== 'Bye').length };
}

/** A bracket nobody has played in yet, so its places can still change. */
async function unplayedBracket(tournamentId) {
  const tournament = await getTournament(tournamentId);
  const matches = await tournamentMatches(tournament.id);
  if (!matches.length) throw fail(409, 'Draw the bracket first.');
  if (matches.some(hasBegun)) throw fail(409, 'A match has started or been decided, so the places are fixed.');
  const absent = (await registrationsOf(tournament.id)).find((registration) => registration.status === 'NoShow'
    && matches.some((match) => plays(match, registration.id)));
  if (absent) throw fail(409, `@${absent.username} is marked absent. Bring them back, or replace them, first.`);
  return { tournament, matches };
}

/** Deals everyone again. Only a draft: players can see the other kind. */
async function shuffleBracket(tournamentId) {
  const { tournament, matches } = await unplayedBracket(tournamentId);
  if (!isDraft(tournament)) throw fail(409, 'Players can see this bracket. Take it off the site before shuffling it.');
  const before = placesIn(matches);
  const ids = before.filter(Boolean);
  if (ids.length < 3) throw fail(409, 'With two there is only one match to make.');
  // Pressing Shuffle has to be seen to do something, so the same pairings don't count.
  let places = before;
  for (let tries = 0; tries < 50 && pairingsOf(places) === pairingsOf(before); tries += 1) places = dealt(shuffled(ids));
  await db.transaction(async () => await seatEveryone(tournament, places));
  return { ok: true };
}

/** Two entries trade places in round one, a free pass to the next round included. */
async function swapEntries(tournamentId, one, two) {
  const { tournament, matches } = await unplayedBracket(tournamentId);
  const places = placesIn(matches);
  if (!one || !two || one === two || !places.includes(one) || !places.includes(two)) throw fail(400, 'Choose two entries from the bracket.');
  await db.transaction(async () => {
    await seatEveryone(tournament, places.map((id) => (id === one ? two : id === two ? one : id)));
  });
  return { ok: true };
}

/** Puts the bracket on the site. */
async function showBracket(tournamentId) {
  const tournament = await getTournament(tournamentId);
  const matches = await tournamentMatches(tournament.id);
  if (!matches.length) throw fail(409, 'Draw the bracket first.');
  if (!isDraft(tournament)) throw fail(409, 'This bracket is on the site already.');
  if (!Number(tournament.enabled)) throw fail(409, 'Switch the cup on before showing its bracket.');
  await db.transaction(async () => {
    // Whoever is still waiting for a yes stands by, and can step in for someone absent.
    await db.prepare("UPDATE tournament_registrations SET status = 'Waitlist' WHERE tournament_id = ? AND status = 'Pending'").run(tournament.id);
    await db.prepare('UPDATE tournaments SET draft = 0 WHERE id = ?').run(tournament.id);
    // A draft can be looked at for a while: its first match must still be ahead.
    const first = matches.find((match) => match.status === 'Scheduled')?.scheduled_at;
    const slot = nextSlot();
    if (first && first < slot) await shiftQueue(tournament, Math.round((stampMs(slot) - stampMs(first)) / 60000));
  });
  return { ok: true };
}

/** Makes a bracket that is on the site a draft again. */
async function hideBracket(tournamentId) {
  const { tournament } = await unplayedBracket(tournamentId);
  if (isDraft(tournament)) throw fail(409, 'This bracket is not on the site.');
  await db.prepare('UPDATE tournaments SET draft = 1 WHERE id = ?').run(tournament.id);
  return { ok: true };
}

/** Throws a draft away, so the entries can change. They stay closed until the desk opens them. */
async function clearBracket(tournamentId) {
  const { tournament } = await unplayedBracket(tournamentId);
  if (!isDraft(tournament)) throw fail(409, 'Take the bracket off the site first.');
  await db.transaction(async () => {
    await db.prepare('DELETE FROM tournament_matches WHERE tournament_id = ?').run(tournament.id);
    await db.prepare('UPDATE tournaments SET draft = 0, current_round = NULL WHERE id = ?').run(tournament.id);
    // Showing it had everyone still waiting for a yes stand by. They wait for one again.
    const entries = await registrationsOf(tournament.id);
    const free = Math.max(0, Number(tournament.capacity) - seatedIn(entries));
    for (const entry of entries.filter((registration) => registration.status === 'Waitlist').slice(0, free)) {
      await db.prepare("UPDATE tournament_registrations SET status = 'Pending' WHERE id = ?").run(entry.id);
    }
  });
  return { ok: true };
}

/** A match for the two who lose the semi-finals, played before the final; or none. */
async function setThirdPlace(tournamentId, on) {
  const tournament = await getTournament(tournamentId);
  const matches = await tournamentMatches(tournament.id);
  const final = finalOf(matches);
  const third = thirdPlaceOf(matches);
  if (!final) throw fail(409, 'Draw the bracket first.');
  if (Boolean(third) === on) return { ok: true };
  if (!on) {
    if (hasBegun(third)) throw fail(409, 'The third-place match has started. Take it back first.');
    await db.transaction(async () => {
      await db.prepare('DELETE FROM tournament_matches WHERE id = ?').run(third.id);
      if (final.status === 'Scheduled' && third.scheduled_at < final.scheduled_at) await setTime(final.id, third.scheduled_at);
      await settle(tournament);
      await refreshCup(tournament.id);
    });
    return { ok: true };
  }
  if (!canHaveThirdPlace(matches)) throw fail(409, 'A third-place match needs two semi-finals: at least four in the bracket.');
  if (hasBegun(final)) throw fail(409, 'The final has started, so it is too late for a third-place match.');
  const losers = semisOf(matches).map((semi) => semi.status === 'Completed' && loserOf(semi));
  const here = (await registrationsOf(tournament.id)).filter((entry) => losers.includes(entry.id) && entry.status !== 'NoShow');
  if (losers.every(Boolean) && !here.length) throw fail(409, 'Neither side that lost its semi-final is here to play.');
  await db.transaction(async () => {
    const id = nid('tmt');
    await db.prepare(`
      INSERT INTO tournament_matches (id, tournament_id, round_no, round_label, match_no, status, station, scheduled_at)
      VALUES (?, ?, ?, ?, 2, 'Scheduled', ?, ?)
    `).run(id, tournament.id, final.round_no, THIRD_PLACE, final.station || STATION, final.scheduled_at);
    if (final.scheduled_at) await setTime(final.id, addMinutes(final.scheduled_at, slotLength(tournament)));
    for (const semi of semisOf(matches).filter((match) => match.status === 'Completed')) await seatLoser(semi, id);
    await settle(tournament);
    await refreshCup(tournament.id);
  });
  return { ok: true };
}

/* ------------------------------------------------------------ the bracket */

const nextMatchOf = (match, matches) => (isThirdPlace(match) ? null : matches.find((entry) => (
  Number(entry.round_no) === Number(match.round_no) + 1 && Number(entry.match_no) === Math.ceil(Number(match.match_no) / 2)
  && !isThirdPlace(entry)
)) || null);
const slotAfter = (match) => (Number(match.match_no) % 2 === 1 ? 'player1_registration_id' : 'player2_registration_id');
const semisOf = (matches) => matches.filter((match) => totalRoundsOf(matches) > 1 && Number(match.round_no) === totalRoundsOf(matches) - 1);
/** Both semi-finals have a loser. With three in the draw, one of them is a free pass. */
const canHaveThirdPlace = (matches) => semisOf(matches).length === 2 && semisOf(matches).every((match) => match.status !== 'Bye');
const loserOf = (match) => (match.player1_registration_id === match.winner_registration_id
  ? match.player2_registration_id : match.player1_registration_id);
/** The loser of a semi-final takes their place in the match for third. */
const seatLoser = async (semi, thirdId) => await db.prepare(`UPDATE tournament_matches SET ${slotAfter(semi)} = ? WHERE id = ?`)
  .run(loserOf(semi), thirdId);

/** Keeps the cup's own status and round in step with its matches. */
async function refreshCup(tournamentId) {
  const matches = await tournamentMatches(tournamentId);
  const current = matches.find((match) => !isDone(match));
  if (!current) return;
  await db.prepare('UPDATE tournaments SET status = ?, current_round = ? WHERE id = ?')
    .run(matches.some(hasBegun) ? 'Live' : 'Closed', current.round_label, tournamentId);
}

async function finishMatch(tournament, match, winnerId, { score1 = null, score2 = null, walkover = false } = {}) {
  const now = nowStamp();
  await db.prepare(`
    UPDATE tournament_matches
    SET winner_registration_id = ?, score1 = ?, score2 = ?, walkover = ?, status = 'Completed',
      started_at = COALESCE(started_at, ?), completed_at = ?
    WHERE id = ?
  `).run(winnerId, score1, score2, walkover ? 1 : 0, now, now, match.id);
  await advance(tournament, { ...match, winner_registration_id: winnerId });
}

/** The winner goes on: into the next match, or up on the wall after the last. Nobody goes on from the match for third. */
async function advance(tournament, match) {
  if (isThirdPlace(match)) return;
  const matches = await tournamentMatches(tournament.id);
  const next = nextMatchOf(match, matches);
  if (!next) {
    await finishTournament(tournament, match.winner_registration_id);
    return;
  }
  await db.prepare(`UPDATE tournament_matches SET ${slotAfter(match)} = ? WHERE id = ?`).run(match.winner_registration_id, next.id);
  const third = thirdPlaceOf(matches);
  if (third && next.id === finalOf(matches).id) await seatLoser(match, third.id);
}

/**
 * Decides every match that has become a walkover: both sides known, one of them
 * marked absent. The final waits for the match for third place, as it does when
 * it is played. If neither of the two for third place is here, nobody plays it.
 */
async function settle(tournament) {
  for (;;) {
    const matches = await tournamentMatches(tournament.id);
    const absent = new Set((await registrationsOf(tournament.id)).filter((entry) => entry.status === 'NoShow').map((entry) => entry.id));
    const third = thirdPlaceOf(matches);
    const waits = (match) => third && !isDone(third) && match.id === finalOf(matches).id;
    const due = matches.find((match) => {
      const sides = [match.player1_registration_id, match.player2_registration_id];
      return match.status === 'Scheduled' && sides.every(Boolean) && sides.some((id) => absent.has(id)) && !waits(match);
    });
    if (!due) return;
    const here = [due.player1_registration_id, due.player2_registration_id].find((id) => !absent.has(id));
    if (here) await finishMatch(tournament, due, here, { walkover: true });
    else await db.prepare('DELETE FROM tournament_matches WHERE id = ?').run(due.id);
  }
}

/** Points for taking part, once a cup and only to those who turned up. */
async function awardEntryPoints(tournament, registration, userId) {
  const result = await db.prepare('SELECT points_awarded FROM tournament_results WHERE tournament_id = ? AND user_id = ?').get(tournament.id, userId);
  if (!result || result.points_awarded) return;
  await db.prepare('UPDATE tournament_results SET points_awarded = 1 WHERE tournament_id = ? AND user_id = ?').run(tournament.id, userId);
  // Cups entered before this paid out on entry; those members have theirs.
  const already = await db.prepare(`
    SELECT 1 FROM loyalty_transactions
    WHERE user_id = ? AND type = 'tournament' AND reason = ? AND created_at >= ?
  `).get(userId, `Tournament entry · ${tournament.title}`, registration.created_at);
  const member = await db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (already || !member) return;
  const xp = member.tier_points + ENTRY_POINTS;
  await db.prepare('UPDATE users SET loyalty_points = loyalty_points + ?, tier_points = ?, membership_tier = ? WHERE id = ?')
    .run(ENTRY_POINTS, xp, computeTier(xp), member.id);
  await db.prepare(`
    INSERT INTO loyalty_transactions (id, user_id, booking_id, points, xp_delta, type, reason, created_at)
    VALUES (?, ?, NULL, ?, ?, 'tournament', ?, ?)
  `).run(nid('tx'), member.id, ENTRY_POINTS, ENTRY_POINTS, `Played in ${tournament.title}`, nowStamp());
}

const championMessage = (tournament) => `Quantum Galaxy: you are the ${tournament.title} champion. The room stood up for you — your name goes on the wall tonight.`;

async function finishTournament(tournament, championRegistrationId) {
  const matches = await tournamentMatches(tournament.id);
  const totalRounds = totalRoundsOf(matches);
  const third = thirdPlaceOf(matches);
  const champion = await getRegistration(tournament.id, championRegistrationId);
  const now = nowStamp();
  const save = db.prepare(`
    INSERT INTO tournament_results (tournament_id, user_id, placement, wins, losses, champion, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(tournament_id, user_id) DO UPDATE SET
      placement = excluded.placement, wins = excluded.wins, losses = excluded.losses, champion = excluded.champion
  `);
  for (const registration of await registrationsOf(tournament.id)) {
    const own = matches.filter((match) => plays(match, registration.id));
    if (!own.length) continue;
    const played = own.filter((match) => match.status === 'Completed');
    const wins = played.filter((match) => match.winner_registration_id === registration.id).length;
    const lost = played.filter((match) => match.winner_registration_id !== registration.id);
    // Out in the final is 2nd, in the semis 3rd, in the quarters 5th; a match for third place settles 3rd and 4th.
    const placement = registration.id === champion.id ? 1
      : third && plays(third, registration.id) ? (third.winner_registration_id === registration.id ? 3 : 4)
        : lost.length ? 2 ** (totalRounds - Number(lost[0].round_no)) + 1 : 2 ** totalRounds;
    for (const userId of playersIn(registration)) {
      await save.run(tournament.id, userId, placement, wins, lost.length, registration.id === champion.id ? 1 : 0, now);
      if (registration.status !== 'NoShow') await awardEntryPoints(tournament, registration, userId);
    }
  }
  await db.prepare(`
    UPDATE tournaments
    SET status = 'Completed', champion_user_id = ?, champion_partner_id = ?, current_round = 'Champion', completed_at = ?
    WHERE id = ?
  `).run(champion.user_id, hasPartner(champion) ? champion.partner_user_id : null, now, tournament.id);
  for (const userId of playersIn(champion)) {
    await queueNotification({ userId, template: 'tournament_champion', message: championMessage(tournament) });
  }
}

async function getMatch(tournamentId, matchId) {
  const match = await db.prepare('SELECT * FROM tournament_matches WHERE id = ? AND tournament_id = ?').get(matchId, tournamentId);
  if (!match) throw fail(404, 'Match not found.');
  return match;
}

function requireShown(tournament) {
  if (isDraft(tournament)) throw fail(409, 'This bracket is still a draft. Show it on the site first.');
}

/** The match for third place comes before the final, which ends the cup. */
async function requireTurn(tournament, match) {
  const matches = await tournamentMatches(tournament.id);
  const third = thirdPlaceOf(matches);
  if (third && !isDone(third) && match.id === finalOf(matches).id) {
    throw fail(409, 'Play the third-place match first, or switch it off.');
  }
}

async function startMatch(tournamentId, matchId) {
  const tournament = await getTournament(tournamentId);
  const match = await getMatch(tournament.id, matchId);
  requireShown(tournament);
  if (!Number(tournament.enabled)) throw fail(409, 'Switch the cup on before starting a match.');
  if (match.status !== 'Scheduled') throw fail(409, 'Only a scheduled match can start.');
  if (!match.player1_registration_id || !match.player2_registration_id) throw fail(409, 'Both sides must be known before the match starts.');
  await requireTurn(tournament, match);
  // One PS5 for every cup, not one each.
  const busy = await db.prepare(`
    SELECT t.title FROM tournament_matches m JOIN tournaments t ON t.id = m.tournament_id
    WHERE m.status = 'Live' AND m.station = ?
  `).get(match.station || STATION);
  if (busy) throw fail(409, `${match.station || STATION} is already running a match in ${busy.title}. Finish it first.`);
  await db.transaction(async () => {
    await db.prepare("UPDATE tournament_matches SET status = 'Live', started_at = ? WHERE id = ?").run(nowStamp(), match.id);
    await refreshCup(tournament.id);
  });
  return { ok: true };
}

/** A match started by mistake goes back to waiting. */
async function stopMatch(tournamentId, matchId) {
  const tournament = await getTournament(tournamentId);
  const match = await getMatch(tournament.id, matchId);
  if (match.status !== 'Live') throw fail(409, 'That match is not being played.');
  await db.transaction(async () => {
    await db.prepare("UPDATE tournament_matches SET status = 'Scheduled', started_at = NULL WHERE id = ?").run(match.id);
    await refreshCup(tournament.id);
  });
  return { ok: true };
}

/**
 * Who won is enough. A score is an extra: given one, the higher score wins.
 * With input.no_show, the named winner goes through unplayed.
 */
async function recordResult(tournamentId, matchId, input = {}) {
  const tournament = await getTournament(tournamentId);
  const match = await getMatch(tournament.id, matchId);
  requireShown(tournament);
  if (!['Scheduled', 'Live'].includes(match.status)) throw fail(409, 'That match is already finished.');
  const sides = [match.player1_registration_id, match.player2_registration_id];
  if (!sides[0] || !sides[1]) throw fail(409, 'Both sides must be known first.');
  const named = String(input.winner_registration_id || '');
  if (named && !sides.includes(named)) throw fail(400, 'Choose one of the two sides as the winner.');
  if (input.no_show) {
    if (!named) throw fail(400, 'Choose which side is here.');
    return await declareNoShow(tournament.id, sides.find((id) => id !== named));
  }
  await requireTurn(tournament, match);
  const blank = (value) => value === undefined || value === null || String(value).trim() === '';
  const unscored = blank(input.score1) && blank(input.score2);
  if (unscored && !named) throw fail(400, 'Choose who won.');
  let winnerId = named;
  let score = {};
  if (!unscored) {
    const score1 = Number(input.score1);
    const score2 = Number(input.score2);
    if (blank(input.score1) || blank(input.score2)
      || ![score1, score2].every((value) => Number.isInteger(value) && value >= 0 && value <= 99)) {
      throw fail(400, 'Enter a score between 0 and 99 for each side.');
    }
    if (score1 === score2) throw fail(400, "A match can't end level. Play on, then enter the final score.");
    winnerId = score1 > score2 ? sides[0] : sides[1];
    if (named && named !== winnerId) throw fail(400, 'The winner must have the higher score.');
    score = { score1, score2 };
  }
  await db.transaction(async () => {
    await finishMatch(tournament, match, winnerId, score);
    await settle(tournament);
    await refreshCup(tournament.id);
  });
  return { ok: true };
}

/** Why a result can't be taken back, or '' when it can. */
function undoBlocked(match, matches) {
  if (match.status !== 'Completed') return 'Only a finished match can be undone.';
  const third = thirdPlaceOf(matches);
  const final = finalOf(matches);
  if (isThirdPlace(match)) {
    if (hasBegun(final)) return 'The final has been played. Undo it first.';
    // Whoever missed their semi-final misses this one too: it is the semi-final that was wrong.
    const missed = semisOf(matches).some((semi) => semi.walkover && loserOf(semi) === loserOf(match));
    return match.walkover && missed ? 'Undo the semi-final they missed instead.' : '';
  }
  const next = nextMatchOf(match, matches);
  if (next && hasBegun(next)) return 'The winner has played on. Undo the later match first.';
  if (third && next?.id === final.id && hasBegun(third) && !third.walkover) return 'The third-place match has been played. Undo it first.';
  return '';
}

/** A match as if nobody had played it. */
const CLEARED = `status = 'Scheduled', winner_registration_id = NULL, score1 = NULL, score2 = NULL, walkover = 0,
        started_at = NULL, completed_at = NULL`;

/** Takes back a result entered by mistake, as long as the next match hasn't been played. */
async function undoResult(tournamentId, matchId) {
  const tournament = await getTournament(tournamentId);
  const matches = await tournamentMatches(tournament.id);
  const match = await getMatch(tournament.id, matchId);
  const blocked = undoBlocked(match, matches);
  if (blocked) throw fail(409, blocked);
  const next = nextMatchOf(match, matches);
  const third = thirdPlaceOf(matches);
  await db.transaction(async () => {
    if (next) {
      await db.prepare(`UPDATE tournament_matches SET ${slotAfter(match)} = NULL WHERE id = ?`).run(next.id);
      // The loser steps back from the match for third place, and with them any walkover there.
      if (third && next.id === finalOf(matches).id) {
        await db.prepare(`UPDATE tournament_matches SET ${slotAfter(match)} = NULL, ${CLEARED} WHERE id = ?`).run(third.id);
      }
    } else if (!isThirdPlace(match)) {
      const champions = [tournament.champion_user_id, tournament.champion_partner_id].filter(Boolean);
      for (const userId of champions) {
        await db.prepare(`
          UPDATE notifications SET status = 'Cancelled'
          WHERE user_id = ? AND template = 'tournament_champion' AND status = 'Queued' AND message = ?
        `).run(userId, championMessage(tournament));
      }
      await db.prepare(`
        UPDATE tournaments SET status = 'Live', champion_user_id = NULL, champion_partner_id = NULL, completed_at = NULL WHERE id = ?
      `).run(tournament.id);
    }
    if (match.walkover) {
      await db.prepare("UPDATE tournament_registrations SET status = 'Approved', withdrawn_at = NULL WHERE id = ? AND status = 'NoShow'").run(loserOf(match));
    }
    await db.prepare(`UPDATE tournament_matches SET ${CLEARED} WHERE id = ?`).run(match.id);
    await refreshCup(tournament.id);
  });
  return { ok: true };
}

/** Moves one match. Those after it move back too, where they would no longer have their slot. */
async function setMatchTime(tournamentId, matchId, scheduledAt) {
  const tournament = await getTournament(tournamentId);
  const match = await getMatch(tournament.id, matchId);
  if (match.status !== 'Scheduled') throw fail(409, 'Only a match still to be played can move.');
  if (!validStamp(scheduledAt)) throw fail(400, 'Choose a valid time.');
  const length = slotLength(tournament);
  const queue = (await tournamentMatches(tournament.id)).filter((entry) => !isDone(entry));
  const at = queue.findIndex((entry) => entry.id === match.id);
  const before = queue[at - 1]?.scheduled_at;
  if (before && scheduledAt < addMinutes(before, length)) {
    throw fail(409, `The match before it is at ${time12(before.slice(11))}, and each needs ${length} minutes. Choose ${time12(addMinutes(before, length).slice(11))} or later.`);
  }
  await db.transaction(async () => {
    await setTime(match.id, scheduledAt);
    let free = addMinutes(scheduledAt, length);
    for (const later of queue.slice(at + 1)) {
      if (later.scheduled_at >= free) break;
      await setTime(later.id, free);
      free = addMinutes(free, length);
    }
  });
  return { ok: true };
}

/** Starts the queue at a time: the next match then, and each one after it in its own slot. */
async function scheduleQueue(tournamentId, startAt) {
  const tournament = await getTournament(tournamentId);
  if (!validStamp(startAt)) throw fail(400, 'Choose a valid starting time.');
  const matches = await db.transaction(async () => await queueFrom(tournament, startAt));
  if (!matches) throw fail(409, 'There are no matches left to move.');
  return { ok: true, matches };
}

/** Running late: every match still to come moves back by the same minutes. */
async function delayMatches(tournamentId, minutes) {
  const tournament = await getTournament(tournamentId);
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 180) throw fail(400, 'Choose between 1 and 180 minutes.');
  const matches = await db.transaction(async () => await shiftQueue(tournament, minutes));
  if (!matches) throw fail(409, 'There are no matches left to move.');
  return { ok: true, matches };
}

function nextMatchFor(registrationId, matches) {
  return matches
    .filter((match) => ['Scheduled', 'Live'].includes(match.status) && plays(match, registrationId))
    .sort((a, b) => Number(b.status === 'Live') - Number(a.status === 'Live') || Number(a.round_no) - Number(b.round_no))[0] || null;
}

/** A side that isn't here. After the draw their opponent goes through, now or as soon as there is one. */
async function declareNoShow(tournamentId, registrationId) {
  const tournament = await getTournament(tournamentId);
  const registration = await getRegistration(tournament.id, registrationId);
  if (tournament.status === 'Completed') throw fail(409, 'This cup is already finished.');
  requireShown(tournament);
  if (!['Approved', 'Pending'].includes(registration.status)) throw fail(409, 'Only an active entry can be marked absent.');
  const matches = await tournamentMatches(tournament.id);
  const match = nextMatchFor(registration.id, matches);
  if (matches.length && !match) throw fail(409, 'That entry is already out of the cup.');
  const opponentId = match && [match.player1_registration_id, match.player2_registration_id].find((id) => id && id !== registration.id);
  if (opponentId && (await getRegistration(tournament.id, opponentId)).status === 'NoShow') {
    throw fail(409, 'The other side is marked absent too. Bring one of them back first.');
  }
  return await db.transaction(async () => {
    await db.prepare("UPDATE tournament_registrations SET status = 'NoShow', withdrawn_at = ? WHERE id = ?").run(nowStamp(), registration.id);
    if (!match) {
      await fillSeats(tournament);
      return { ok: true, advanced_opponent: false };
    }
    await settle(tournament);
    await refreshCup(tournament.id);
    const decided = (await tournamentMatches(tournament.id)).find((entry) => entry.id === match.id);
    return { ok: true, advanced_opponent: decided?.status === 'Completed' };
  });
}

/** Here after all, before their match was given away. After that, it is the walkover that is undone. */
async function bringBack(tournamentId, registrationId) {
  const tournament = await getTournament(tournamentId);
  const registration = await getRegistration(tournament.id, registrationId);
  if (registration.status !== 'NoShow') throw fail(409, 'That entry is not marked absent.');
  if (tournament.status === 'Completed' || !nextMatchFor(registration.id, await tournamentMatches(tournament.id))) {
    throw fail(409, 'Their match was given to the other side. Undo that result instead.');
  }
  await db.prepare("UPDATE tournament_registrations SET status = 'Approved', withdrawn_at = NULL WHERE id = ?").run(registration.id);
  return { ok: true };
}

/** Someone from the waitlist takes the place of an entry that hasn't played yet. */
async function replaceWithWaitlist(tournamentId, registrationId, waitlistRegistrationId = '') {
  const tournament = await getTournament(tournamentId);
  const target = await getRegistration(tournament.id, registrationId);
  const matches = await tournamentMatches(tournament.id);
  if (tournament.status === 'Completed') throw fail(409, 'This cup is already finished.');
  requireShown(tournament);
  if (!['Approved', 'Pending', 'NoShow'].includes(target.status)) throw fail(409, 'Only an active entry can be replaced.');
  if (hasPlayed(target.id, matches)) throw fail(409, 'That entry has already played, so it cannot be replaced.');
  if (matches.length && !matches.some((match) => plays(match, target.id))) throw fail(409, 'That entry is not in the bracket.');
  const waiting = (await registrationsOf(tournament.id))
    .filter((entry) => entry.status === 'Waitlist' && isComplete(tournament, entry));
  const replacement = waitlistRegistrationId ? waiting.find((entry) => entry.id === waitlistRegistrationId) : waiting[0];
  if (!replacement) throw fail(409, 'Nobody on the waitlist is ready to play.');
  await db.transaction(async () => {
    for (const column of ['player1_registration_id', 'player2_registration_id', 'winner_registration_id']) {
      await db.prepare(`UPDATE tournament_matches SET ${column} = ? WHERE tournament_id = ? AND ${column} = ?`)
        .run(replacement.id, tournament.id, target.id);
    }
    await db.prepare("UPDATE tournament_registrations SET status = 'NoShow', withdrawn_at = ? WHERE id = ?").run(nowStamp(), target.id);
    await db.prepare("UPDATE tournament_registrations SET status = 'Approved', approved_at = ? WHERE id = ?").run(nowStamp(), replacement.id);
    await tell(playersIn(replacement), 'tournament_promoted', `you are in ${tournament.title}. A place opened up — check in at the desk before your first match on ${STATION}.`);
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
    partner: hasPartner(registration) ? publicPlayer(registration.partner_username, registration.partner_avatar) : null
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

/** The champions of some cups, by user id. */
async function championUsers(tournaments) {
  const ids = tournaments.flatMap((tournament) => [tournament.champion_user_id, tournament.champion_partner_id]).filter(Boolean);
  const users = ids.length ? await db.prepare('SELECT id, username, avatar FROM users WHERE id = ANY(?)').all(ids) : [];
  return new Map(users.map((user) => [user.id, publicPlayer(user.username, user.avatar)]));
}

const championsOf = (tournament, users) => [tournament.champion_user_id, tournament.champion_partner_id]
  .map((id) => users.get(id)).filter(Boolean);

/** What a cup shows everywhere: lists, its own page and the desk. */
function cupFacts(tournament, matches, seated) {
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
    entries: entriesCount(matches, seated)
  };
}

/** `matches` are the ones the site shows. `drawn` is true of a draft too: entries are settled from then on. */
async function viewerState(tournament, viewerId, registrations, matches, byRegistration, drawn) {
  const entry = await entryOf(tournament.id, viewerId);
  const registration = entry ? byRegistration.get(entry.id) : null;
  const open = registrationOpen(tournament, drawn);
  const full = seatedIn(registrations) >= Number(tournament.capacity);
  const active = Boolean(registration) && ACTIVE.includes(registration.status);
  const settled = active && hasPartner(registration);
  const you = {
    registration: null,
    role: null,
    partner: null,
    invitations: drawn || settled || tournament.status === 'Completed' ? [] : registrations
      .filter((other) => other.partner_user_id === viewerId && other.partner_status === 'Invited' && ACTIVE.includes(other.status))
      .map((other) => ({ registration_id: other.id, ...publicPlayer(other.username, other.avatar) })),
    can_register: open && !active && !await isBarred(tournament.id, viewerId),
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
  const third = thirdPlaceOf(matches);
  const wonThird = Boolean(third) && third.winner_registration_id === registration.id;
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
    waitlist_position: registration.status === 'Waitlist' && !matches.length
      ? waitlist.findIndex((other) => other.id === registration.id) + 1 : null,
    next_match: upcoming ? matchView(upcoming, byRegistration) : null,
    journey: {
      ended: registration.status === 'NoShow' || (Boolean(loss) && !upcoming),
      champion: isChampion,
      reached: isChampion ? 'Champion' : wonThird ? THIRD_PLACE : loss?.round_label || null
    },
    can_choose_partner: active && captain && isTeamCup(tournament) && !settled && !drawn,
    can_check_in: !blocked && !mine,
    check_in_note: registration.status === 'Approved' && !mine ? blocked : '',
    can_withdraw: active && !drawn && tournament.status !== 'Completed'
  };
}

async function publicTournament(tournament, viewerId) {
  const registrations = await registrationsOf(tournament.id);
  const all = await tournamentMatches(tournament.id);
  const matches = shownMatches(tournament, all);
  const third = thirdPlaceOf(matches);
  const byRegistration = new Map(registrations.map((registration) => [registration.id, registration]));
  const currentRoundNo = Number(matches.find((match) => !isDone(match))?.round_no || totalRoundsOf(matches));
  const rounds = [...new Set(matches.map((match) => Number(match.round_no)))].map((roundNo) => {
    const own = matches.filter((match) => Number(match.round_no) === roundNo && !isThirdPlace(match));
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
  const champions = championsOf(tournament, await championUsers([tournament]));
  return {
    ...cupFacts(tournament, matches, seatedIn(registrations)),
    // Only the desk is ever told of a cup that isn't.
    on_site: Boolean(Number(tournament.enabled)),
    station: tournament.station || STATION,
    match_minutes: Number(tournament.match_minutes || MATCH_MINUTES),
    progress: { completed: played, total: toPlay.length, percent: toPlay.length ? Math.round((played / toPlay.length) * 100) : 0 },
    players: players.map((registration) => publicRegistration(tournament, registration)),
    waitlist: matches.length ? [] : registrations.filter((registration) => registration.status === 'Waitlist')
      .map((registration, index) => ({ ...publicRegistration(tournament, registration), position: index + 1 })),
    pending_count: registrations.filter((registration) => registration.status === 'Pending').length,
    checked_in_count: players.filter((registration) => isCheckedIn(tournament, registration)).length,
    bracket: { rounds },
    third_place: third ? matchView(third, byRegistration) : null,
    now_playing: live ? matchView(live, byRegistration) : null,
    up_next: nextUp ? matchView(nextUp, byRegistration) : null,
    champion: champions[0] ? { ...champions[0], partner: champions[1] || null } : null,
    you: viewerId ? await viewerState(tournament, viewerId, registrations, matches, byRegistration, all.length > 0) : null
  };
}

/**
 * The cups the site shows, the one that matters most first: being played, then
 * the ones ahead by how soon they start, then the ones on without a date, then
 * the finished, newest first. A cup that is off isn't listed, nor is one whose
 * day came and went without a bracket.
 */
async function listTournaments(viewerId) {
  const rank = (cup) => {
    if (cup.status === 'Live') return 0;
    if (cup.status === 'Completed') return 4;
    if (cup.starts_at) return 1;
    return cup.status_label === 'Registration closed' ? 3 : 2;
  };
  const on = await db.prepare("SELECT * FROM tournaments WHERE status != 'Hidden' AND enabled = 1 ORDER BY sort_order, row_seq").all();
  const matchesByCup = await matchesIn(on.map((tournament) => tournament.id));
  for (const tournament of on) matchesByCup.set(tournament.id, shownMatches(tournament, matchesByCup.get(tournament.id)));
  const shown = on.filter((tournament) => !datePassed(tournament, matchesByCup.get(tournament.id).length > 0)
    || nowStamp() < addMinutes(tournament.starts_at, 24 * 60));
  const ids = shown.map((tournament) => tournament.id);
  const mineByCup = viewerId ? await entriesOf(ids, viewerId) : new Map();
  const counts = byCup(ids, await db.prepare(`
    SELECT tournament_id, status, COUNT(*) AS n FROM tournament_registrations
    WHERE tournament_id = ANY(?) GROUP BY tournament_id, status
  `).all(ids));
  const champions = await championUsers(shown);
  return shown
    .map((tournament) => {
      const matches = matchesByCup.get(tournament.id);
      const mine = mineByCup.get(tournament.id);
      const count = (status) => counts.get(tournament.id).find((row) => row.status === status)?.n || 0;
      const seated = count('Pending') + count('Approved');
      return {
        ...cupFacts(tournament, matches, seated),
        accent: tournament.accent,
        approved: matches.length ? entriesCount(matches, seated) : count('Approved'),
        waitlist: matches.length ? 0 : count('Waitlist'),
        joined: Boolean(mine) && ACTIVE.includes(mine.status),
        my_status: mine?.status || null,
        champion: championsOf(tournament, champions).map((user) => user.username).join(' & ') || null
      };
    })
    .sort((a, b) => rank(a) - rank(b) || (a.status === 'Completed'
      ? String(b.completed_at).localeCompare(String(a.completed_at))
      : String(a.starts_at || '9').localeCompare(String(b.starts_at || '9'))));
}

async function hallOfFame() {
  const finished = await db.prepare(`
    SELECT * FROM tournaments WHERE status = 'Completed' AND champion_user_id IS NOT NULL
    ORDER BY COALESCE(completed_at, starts_at) DESC, row_seq LIMIT 12
  `).all();
  const users = await championUsers(finished);
  return finished.map((tournament) => {
    const [first, second] = championsOf(tournament, users);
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

async function memberTournamentProfile(userId) {
  const entries = await db.prepare(`
    SELECT r.*, t.title, t.game, t.status AS tournament_status, t.starts_at, t.team_size, t.enabled
    FROM tournament_registrations r
    JOIN tournaments t ON t.id = r.tournament_id
    WHERE r.user_id = ? OR (r.partner_user_id = ? AND r.partner_status = 'Accepted')
    ORDER BY CASE t.starts_at WHEN '' THEN 1 ELSE 0 END, t.starts_at, r.row_seq
  `).all(userId, userId);
  const invitations = await db.prepare(`
    SELECT r.id, r.tournament_id, t.title, u.username, u.avatar
    FROM tournament_registrations r
    JOIN tournaments t ON t.id = r.tournament_id
    JOIN users u ON u.id = r.user_id
    WHERE r.partner_user_id = ? AND r.partner_status = 'Invited' AND r.status IN ('Pending', 'Approved', 'Waitlist')
      AND t.enabled = 1 AND t.status IN ('Open', 'Closed')
      AND NOT EXISTS (SELECT 1 FROM tournament_matches m WHERE m.tournament_id = t.id)
    ORDER BY r.row_seq
  `).all(userId);
  // A result only stands while its cup is finished: undoing the final takes it back.
  const results = await db.prepare(`
    SELECT r.placement, r.wins, r.losses, r.champion, t.id AS tournament_id, t.title, t.game, t.starts_at, t.completed_at
    FROM tournament_results r
    JOIN tournaments t ON t.id = r.tournament_id
    WHERE r.user_id = ? AND t.status = 'Completed'
    ORDER BY COALESCE(t.completed_at, t.starts_at) DESC, r.row_seq
  `).all(userId);
  const wins = (await db.prepare(`
    SELECT COUNT(*) AS n
    FROM tournament_matches m
    JOIN tournament_registrations r ON r.id = m.winner_registration_id
    WHERE m.status = 'Completed' AND m.player1_registration_id IS NOT NULL AND m.player2_registration_id IS NOT NULL
      AND (r.user_id = ? OR (r.partner_user_id = ? AND r.partner_status = 'Accepted'))
  `).get(userId, userId)).n;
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
async function adminSnapshot() {
  const order = { Live: 0, Open: 1, Closed: 1, Completed: 2 };
  // A cup that has just been won stays at the top for a day, while its winner is news.
  const rank = (cup) => (cup.status === 'Completed' && cup.completed_at && nowStamp() < addMinutes(cup.completed_at, 24 * 60) ? 0 : order[cup.status]);
  const all = await db.prepare("SELECT * FROM tournaments WHERE status != 'Hidden' ORDER BY sort_order, row_seq").all();
  const ids = all.map((tournament) => tournament.id);
  const matchesByCup = await matchesIn(ids);
  const registrationsByCup = await registrationsIn(ids);
  const champions = await championUsers(all);
  const rooms = await roomsOf(all.map((tournament) => holdOf(tournament, matchesByCup.get(tournament.id))).filter(Boolean));
  const cups = all
    .map((tournament) => {
      const matches = matchesByCup.get(tournament.id);
      const registrations = registrationsByCup.get(tournament.id);
      const seated = seatedIn(registrations);
      const drawn = matches.length > 0;
      const count = (status) => registrations.filter((registration) => registration.status === status).length;
      const enabled = Boolean(Number(tournament.enabled));
      const passed = datePassed(tournament, drawn);
      return {
        cup: {
          ...cupFacts(tournament, matches, seated),
          enabled,
          countdown: Boolean(Number(tournament.countdown)),
          date_passed: passed,
          status_label: tournament.status === 'Completed' ? 'Completed' : !enabled ? 'Off'
            : passed ? 'Date passed' : isDraft(tournament) ? 'Draft bracket' : displayStatus(tournament, drawn),
          seated,
          approved: drawn ? entriesCount(matches, seated) : count('Approved'),
          pending: count('Pending'),
          waitlist: count('Waitlist'),
          bracket: matches.length,
          draft: isDraft(tournament),
          // Places can change until a match has started or been decided.
          can_arrange: drawn && !matches.some(hasBegun),
          third_place: Boolean(thirdPlaceOf(matches)),
          can_have_third: canHaveThirdPlace(matches) && !hasBegun(finalOf(matches)),
          match_minutes: slotLength(tournament),
          room: rooms.get(tournament.id) || null,
          champion_username: championsOf(tournament, champions).map((user) => user.username).join(' & ') || null,
          champions: championsOf(tournament, champions)
        },
        registrations: registrations.map((registration) => ({
          id: registration.id,
          tournament_id: tournament.id,
          status: registration.status,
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
          const side = (id) => registrations.find((registration) => registration.id === id);
          const name = (registration) => (registration
            ? [registration.username, hasPartner(registration) ? registration.partner_username : null].filter(Boolean).map((part) => `@${part}`).join(' & ')
            : null);
          return {
            ...match,
            walkover: Boolean(match.walkover),
            player1_name: name(side(match.player1_registration_id)),
            player2_name: name(side(match.player2_registration_id)),
            third_place: isThirdPlace(match),
            can_undo: !undoBlocked(match, matches)
          };
        })
      };
    })
    // Otherwise the cups keep their places, so one never moves away from the
    // hand that just switched it or changed its date.
    .sort((a, b) => rank(a.cup) - rank(b.cup));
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
  drawBracket,
  shuffleBracket,
  swapEntries,
  showBracket,
  hideBracket,
  clearBracket,
  setThirdPlace,
  delayMatches,
  startMatch,
  stopMatch,
  recordResult,
  undoResult,
  setMatchTime,
  scheduleQueue,
  replaceWithWaitlist,
  declareNoShow,
  bringBack,
  adminSnapshot
};
