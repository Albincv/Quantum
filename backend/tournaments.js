/*
 * Quantum Galaxy tournament desk.
 *
 * One PlayStation 5, one display, one match at a time. Every cup is a
 * single-elimination bracket of at most eight players, queued in 20-minute
 * slots on station PS5-01. The desk approves entries, the bracket advances
 * itself, and the public page only ever sees a handle and an avatar.
 */

const { db, fail, nowStamp, nid, queueNotification, time12 } = require('./db');
const { inOrder } = require('./pg');

const STATION = 'PS5-01';
const MATCH_MINUTES = 20;
const MAX_CAPACITY = 8;
const MIN_CAPACITY = 2;
const ACTIVE_ENTRY = ['Pending', 'Approved'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

async function getTournament(id) {
  const tournament = await db.prepare('SELECT * FROM tournaments WHERE id = ?').get(id);
  if (!tournament) throw fail(404, 'Tournament not found.');
  return tournament;
}

async function tournamentMatches(id) {
  return await db.prepare(`
    SELECT * FROM tournament_matches WHERE tournament_id = ?
    ORDER BY round_no, match_no
  `).all(id);
}

async function tournamentRegistrations(id) {
  return await db.prepare(`
    SELECT r.*, u.username, u.avatar
    FROM tournament_registrations r
    JOIN users u ON u.id = r.user_id
    WHERE r.tournament_id = ?
    ORDER BY CASE r.status WHEN 'Approved' THEN 0 WHEN 'Pending' THEN 1 WHEN 'Waitlist' THEN 2 ELSE 3 END,
      r.created_at, r.id
  `).all(id);
}

async function registrationsForAdmin(id) {
  return await db.prepare(`
    SELECT r.*, u.name, u.username, u.avatar, u.member_id
    FROM tournament_registrations r
    JOIN users u ON u.id = r.user_id
    WHERE r.tournament_id = ?
    ORDER BY CASE r.status WHEN 'Pending' THEN 0 WHEN 'Approved' THEN 1 WHEN 'Waitlist' THEN 2 ELSE 3 END,
      r.created_at, r.id
  `).all(id);
}

async function seatedCount(id) {
  return (await db.prepare(`
    SELECT COUNT(*) AS n FROM tournament_registrations
    WHERE tournament_id = ? AND status IN ('Pending', 'Approved')
  `).get(id)).n;
}

async function waitlistCount(id) {
  return (await db.prepare(`
    SELECT COUNT(*) AS n FROM tournament_registrations
    WHERE tournament_id = ? AND status = 'Waitlist'
  `).get(id)).n;
}

async function getRegistration(tournamentId, registrationId) {
  const registration = await db.prepare(`
    SELECT * FROM tournament_registrations WHERE id = ? AND tournament_id = ?
  `).get(registrationId, tournamentId);
  if (!registration) throw fail(404, 'That entry was not found in this cup.');
  return registration;
}

function stampMs(value) {
  return Date.parse(`${String(value || '').replace(' ', 'T')}:00+05:30`);
}

function validStamp(value) {
  return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(String(value || '')) && Number.isFinite(stampMs(value));
}

function addMinutes(stamp, minutes) {
  const [date, time] = String(stamp).split(' ');
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const at = new Date(Date.UTC(year, month - 1, day, hour, minute) + minutes * 60000);
  return `${at.toISOString().slice(0, 10)} ${String(at.getUTCHours()).padStart(2, '0')}:${String(at.getUTCMinutes()).padStart(2, '0')}`;
}

function monthLabel(stamp) {
  const [date] = String(stamp || '').split(' ');
  const [year, month] = date.split('-').map(Number);
  if (!year || !month) return '';
  return `${MONTHS[month - 1]} ${year}`;
}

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
    const expanded = [];
    for (const seed of order) {
      expanded.push(seed, next + 1 - seed);
    }
    order = expanded;
  }
  return order;
}

async function totalRoundsOf(tournament, given) {
  const matches = given === undefined ? await tournamentMatches(tournament.id) : given;
  const highest = matches.reduce((max, match) => Math.max(max, Number(match.round_no)), 0);
  return highest || Math.round(Math.log2(bracketSize(tournament.capacity || MAX_CAPACITY)));
}

function registrationOpen(tournament) {
  if (tournament.status !== 'Open') return false;
  if (tournament.registration_closes_at && nowStamp() >= tournament.registration_closes_at) return false;
  return nowStamp() < tournament.starts_at;
}

function displayStatus(tournament, matches) {
  if (tournament.status === 'Completed') return 'Completed';
  if (tournament.status === 'Live') return 'Live';
  if (tournament.status === 'Closed') return matches.length ? 'Bracket set' : 'Registration closed';
  if (registrationOpen(tournament)) return 'Registration open';
  return 'Registration closed';
}

function publicRegistration(registration) {
  return {
    id: registration.id,
    username: registration.username,
    avatar: registration.avatar || 'knight',
    seed: registration.seed || null,
    checked_in: Boolean(registration.checked_in),
    status: registration.status
  };
}

function matchView(match, byRegistration) {
  const player = (id) => {
    const registration = id ? byRegistration.get(id) : null;
    return registration
      ? {
        id: registration.id,
        username: registration.username,
        avatar: registration.avatar || 'knight',
        seed: registration.seed || null
      }
      : null;
  };
  return {
    id: match.id,
    round_no: match.round_no,
    round_label: match.round_label,
    match_no: match.match_no,
    status: match.status,
    scheduled_at: match.scheduled_at,
    station: match.station || STATION,
    score1: match.score1,
    score2: match.score2,
    winner_registration_id: match.winner_registration_id,
    player1: player(match.player1_registration_id),
    player2: player(match.player2_registration_id)
  };
}

function nextMatchFor(registrationId, matches) {
  return matches
    .filter((match) => ['Scheduled', 'Live'].includes(match.status)
      && (match.player1_registration_id === registrationId || match.player2_registration_id === registrationId))
    .sort((a, b) => (a.status === 'Live' ? -1 : 0) - (b.status === 'Live' ? -1 : 0)
      || stampMs(a.scheduled_at) - stampMs(b.scheduled_at))[0] || null;
}

function reachedLabel(registrationId, matches) {
  const losses = matches.filter((match) => (
    match.status === 'Completed'
    && (match.player1_registration_id === registrationId || match.player2_registration_id === registrationId)
    && match.winner_registration_id
    && match.winner_registration_id !== registrationId
  ));
  losses.sort((a, b) => Number(b.round_no) - Number(a.round_no));
  return losses[0] ? losses[0].round_label : null;
}

async function publicTournament(tournament, viewerId) {
  const registrations = await tournamentRegistrations(tournament.id);
  const matches = await tournamentMatches(tournament.id);
  const byRegistration = new Map(registrations.map((registration) => [registration.id, registration]));
  const rounds = [];
  for (const match of matches) {
    let round = rounds.find((entry) => entry.round_no === match.round_no);
    if (!round) {
      round = {
        round_no: match.round_no,
        label: match.round_label || roundLabel(match.round_no, await totalRoundsOf(tournament, matches)),
        matches: []
      };
      rounds.push(round);
    }
    round.matches.push(matchView(match, byRegistration));
  }
  const finishedMatches = matches.filter((match) => match.status === 'Completed' || match.status === 'Bye').length;
  const currentRoundNo = rounds.find((round) => round.matches.some((match) => match.status !== 'Completed' && match.status !== 'Bye'))?.round_no
    || (matches.length ? Math.max(...matches.map((match) => Number(match.round_no))) : 1);
  for (const round of rounds) {
    const done = round.matches.filter((match) => ['Completed', 'Bye'].includes(match.status)).length;
    round.total = round.matches.length;
    round.completed = done;
    round.state = done === round.matches.length ? 'done' : round.round_no === currentRoundNo ? 'current' : 'upcoming';
  }

  const approved = registrations.filter((registration) => registration.status === 'Approved');
  const waitlist = registrations.filter((registration) => registration.status === 'Waitlist');
  const champion = tournament.champion_user_id
    ? await db.prepare('SELECT username, avatar FROM users WHERE id = ?').get(tournament.champion_user_id)
    : null;
  const viewMatch = (match) => (match ? matchView(match, byRegistration) : null);
  const live = matches.find((match) => match.status === 'Live');
  const nextUp = matches
    .filter((match) => match.status === 'Scheduled' && match.player1_registration_id && match.player2_registration_id)
    .sort((a, b) => stampMs(a.scheduled_at) - stampMs(b.scheduled_at))[0];

  let you = null;
  if (viewerId) {
    const registration = registrations.find((entry) => entry.user_id === viewerId) || null;
    if (registration) {
      const upcoming = nextMatchFor(registration.id, matches);
      const journeyLoss = reachedLabel(registration.id, matches);
      const activeEntry = ['Approved', 'Pending', 'Waitlist'].includes(registration.status);
      const eliminated = registration.status === 'NoShow'
        || (!activeEntry && Boolean(journeyLoss))
        || (journeyLoss && !upcoming && tournament.status === 'Completed')
        || (journeyLoss && !upcoming);
      const isChampion = tournament.champion_user_id === viewerId;
      const checkedIn = Boolean(registration.checked_in);
      const canCheckIn = registration.status === 'Approved'
        && !checkedIn
        && tournament.status !== 'Completed'
        && !matches.some((match) => (
          (match.player1_registration_id === registration.id || match.player2_registration_id === registration.id)
          && ['Live', 'Completed'].includes(match.status)
        ));
      you = {
        registration: {
          id: registration.id,
          status: registration.status,
          seed: registration.seed || null,
          checked_in: checkedIn,
          created_at: registration.created_at
        },
        waitlist_position: registration.status === 'Waitlist'
          ? waitlist.findIndex((entry) => entry.id === registration.id) + 1
          : null,
        next_match: viewMatch(upcoming),
        opponent: upcoming
          ? viewMatch({
            ...upcoming,
            player1_registration_id: upcoming.player1_registration_id === registration.id
              ? upcoming.player2_registration_id : upcoming.player1_registration_id,
            player2_registration_id: null
          }).player1
          : null,
        journey: {
          ended: Boolean(eliminated) && !isChampion,
          champion: isChampion,
          reached: isChampion ? 'Champion' : journeyLoss
        },
        can_check_in: canCheckIn,
        can_withdraw: activeEntry && matches.length === 0 && tournament.status !== 'Completed',
        can_register: false
      };
    } else {
      you = {
        registration: null,
        can_register: registrationOpen(tournament) && await seatedCount(tournament.id) < Number(tournament.capacity),
        waitlisted: registrationOpen(tournament) && await seatedCount(tournament.id) >= Number(tournament.capacity),
        can_withdraw: false
      };
    }
  }

  const championRow = champion ? { username: champion.username, avatar: champion.avatar || 'knight' } : null;
  return {
    id: tournament.id,
    title: tournament.title,
    game: tournament.game,
    format: tournament.format,
    starts_at: tournament.starts_at,
    entry_fee: Number(tournament.entry_fee),
    prize: tournament.prize,
    capacity: Number(tournament.capacity),
    station: tournament.station || STATION,
    match_minutes: Number(tournament.match_minutes || MATCH_MINUTES),
    status: tournament.status,
    status_label: displayStatus(tournament, matches),
    registration_open: registrationOpen(tournament),
    current_round: tournament.current_round || (rounds[currentRoundNo - 1]?.label || null),
    progress: {
      completed: finishedMatches,
      total: matches.length,
      percent: matches.length ? Math.round((finishedMatches / matches.length) * 100) : 0,
      rounds
    },
    players: approved.map(publicRegistration),
    waitlist: waitlist.map((registration, index) => ({ ...publicRegistration(registration), position: index + 1 })),
    pending_count: registrations.filter((registration) => registration.status === 'Pending').length,
    checked_in_count: approved.filter((registration) => registration.checked_in).length,
    bracket: { rounds },
    now_playing: viewMatch(live),
    up_next: viewMatch(nextUp),
    champion: championRow,
    you
  };
}

async function hallOfFame() {
  return (await db.prepare(`
    SELECT t.id, t.title, t.game, t.starts_at, u.username, u.avatar
    FROM tournaments t
    JOIN users u ON u.id = t.champion_user_id
    WHERE t.status = 'Completed'
    ORDER BY t.starts_at DESC, t.row_seq DESC
    LIMIT 12
  `).all()).map((row) => ({
    id: row.id,
    title: row.title,
    game: row.game,
    month: monthLabel(row.starts_at),
    username: row.username,
    avatar: row.avatar || 'knight'
  }));
}

async function listTournaments(viewerId) {
  const tournaments = await db.prepare(`
    SELECT * FROM tournaments WHERE status != 'Hidden'
    ORDER BY CASE status WHEN 'Live' THEN 0 WHEN 'Open' THEN 1 WHEN 'Closed' THEN 2 ELSE 3 END,
      starts_at DESC, row_seq DESC
  `).all();
  const viewerRegistration = viewerId
    ? await db.prepare('SELECT tournament_id, status FROM tournament_registrations WHERE user_id = ?').all(viewerId)
    : [];
  const byTournament = new Map(viewerRegistration.map((row) => [row.tournament_id, row.status]));
  return inOrder(tournaments, async (tournament) => {
    const myStatus = byTournament.get(tournament.id) || null;
    const champion = tournament.champion_user_id
      ? await db.prepare('SELECT username FROM users WHERE id = ?').get(tournament.champion_user_id)
      : null;
    return {
      id: tournament.id,
      title: tournament.title,
      game: tournament.game,
      format: tournament.format,
      starts_at: tournament.starts_at,
      entry_fee: Number(tournament.entry_fee),
      prize: tournament.prize,
      capacity: Number(tournament.capacity),
      accent: tournament.accent,
      status: tournament.status,
      status_label: tournament.status === 'Completed' ? 'Completed' : tournament.status === 'Live' ? 'Live' : registrationOpen(tournament) ? 'Registration open' : 'Registration closed',
      current_round: tournament.current_round,
      entries: await seatedCount(tournament.id),
      approved: (await db.prepare(`
        SELECT COUNT(*) AS n FROM tournament_registrations WHERE tournament_id = ? AND status IN ('Approved', 'NoShow')
      `).get(tournament.id)).n,
      waitlist: await waitlistCount(tournament.id),
      registration_open: registrationOpen(tournament),
      joined: Boolean(myStatus),
      my_status: myStatus,
      champion: champion?.username || null
    };
  });
}

async function memberTournamentProfile(userId) {
  const registrations = await db.prepare(`
    SELECT r.*, t.title, t.game, t.status AS tournament_status, t.starts_at, t.champion_user_id
    FROM tournament_registrations r
    JOIN tournaments t ON t.id = r.tournament_id
    WHERE r.user_id = ?
    ORDER BY t.starts_at DESC, r.row_seq DESC
  `).all(userId);
  const results = await db.prepare(`
    SELECT r.placement, r.wins, r.losses, r.champion, r.created_at,
      t.id AS tournament_id, t.title, t.game, t.starts_at
    FROM tournament_results r
    JOIN tournaments t ON t.id = r.tournament_id
    WHERE r.user_id = ?
    ORDER BY t.starts_at DESC, r.row_seq DESC
  `).all(userId);
  const wins = (await db.prepare(`
    SELECT COUNT(*) AS n
    FROM tournament_matches m
    JOIN tournament_registrations r ON r.id = m.winner_registration_id
    WHERE r.user_id = ? AND m.status = 'Completed'
  `).get(userId)).n;
  const joined = registrations.filter((registration) => ['Approved', 'NoShow'].includes(registration.status)).length;
  const championships = results.filter((result) => result.champion).length;
  const bestPlacement = results.length ? Math.min(...results.map((result) => Number(result.placement))) : null;
  const achievements = [
    { id: 'first', label: 'First Tournament', note: 'Join your first monthly cup', earned: joined > 0 },
    { id: 'top4', label: 'Top 4', note: 'Reach a semi-final', earned: Boolean(bestPlacement && bestPlacement <= 4) },
    { id: 'runner', label: 'Runner Up', note: 'Reach a final', earned: results.some((result) => Number(result.placement) === 2) },
    { id: 'champion', label: 'Champion', note: 'Win a monthly cup', earned: championships > 0 },
    { id: 'galaxy', label: 'Galaxy Champion', note: 'Win three cups', earned: championships >= 3 }
  ];
  return {
    stats: {
      joined,
      wins,
      championships,
      best_placement: bestPlacement,
      matches: results.reduce((sum, result) => sum + Number(result.wins) + Number(result.losses), 0)
    },
    achievements,
    active: registrations
      .filter((registration) => ['Open', 'Closed', 'Live'].includes(registration.tournament_status))
      .filter((registration) => ['Pending', 'Approved', 'Waitlist'].includes(registration.status))
      .map((registration) => ({
        tournament_id: registration.tournament_id,
        title: registration.title,
        game: registration.game,
        starts_at: registration.starts_at,
        status: registration.status,
        checked_in: Boolean(registration.checked_in)
      })),
    history: results.map((result) => ({
      tournament_id: result.tournament_id,
      title: result.title,
      game: result.game,
      starts_at: result.starts_at,
      placement: Number(result.placement),
      wins: Number(result.wins),
      losses: Number(result.losses),
      champion: Boolean(result.champion)
    }))
  };
}

async function awardEntryPoints(tournament, userId) {
  const reason = `Tournament entry · ${tournament.title}`;
  const already = await db.prepare(`
    SELECT 1 FROM loyalty_transactions WHERE user_id = ? AND type = 'tournament' AND reason = ?
  `).get(userId, reason);
  if (already) return 0;
  const member = await db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!member) return 0;
  const points = 25;
  const tierPoints = member.tier_points + points;
  const tier = tierPoints >= 1000 ? 'Galaxy Legend' : tierPoints >= 500 ? 'Elite' : tierPoints >= 200 ? 'Gamer' : 'Rookie';
  await db.prepare(`
    UPDATE users SET loyalty_points = loyalty_points + ?, tier_points = ?, membership_tier = ? WHERE id = ?
  `).run(points, tierPoints, tier, member.id);
  await db.prepare(`
    INSERT INTO loyalty_transactions (id, user_id, booking_id, points, xp_delta, type, reason, created_at)
    VALUES (?, ?, NULL, ?, ?, 'tournament', ?, ?)
  `).run(nid('tx'), member.id, points, points, reason, nowStamp());
  return points;
}

async function promoteNextWaitlist(tournament) {
  if (await seatedCount(tournament.id) >= Number(tournament.capacity)) return null;
  const next = await db.prepare(`
    SELECT r.*, u.username FROM tournament_registrations r
    JOIN users u ON u.id = r.user_id
    WHERE r.tournament_id = ? AND r.status = 'Waitlist'
    ORDER BY r.created_at, r.id LIMIT 1
  `).get(tournament.id);
  if (!next) return null;
  await db.prepare(`
    UPDATE tournament_registrations SET status = 'Approved', approved_at = ? WHERE id = ?
  `).run(nowStamp(), next.id);
  await queueNotification({
    userId: next.user_id,
    template: 'tournament_promoted',
    message: `Quantum Galaxy: a seat opened in ${tournament.title}. You are in — check in at the desk before ${time12(tournament.starts_at.slice(11))} and bring the ₹${Number(tournament.entry_fee)} entry.`
  });
  return next;
}

async function joinTournament(userId, tournamentId) {
  const tournament = await getTournament(tournamentId);
  if (!registrationOpen(tournament)) throw fail(409, 'Registration for this cup is closed.');
  const existing = await db.prepare(`
    SELECT * FROM tournament_registrations WHERE tournament_id = ? AND user_id = ?
  `).get(tournamentId, userId);
  if (existing && ['Pending', 'Approved', 'Waitlist'].includes(existing.status)) {
    return { registration: existing, status: existing.status, already: true, tournament };
  }
  const seatOpen = await seatedCount(tournament.id) < Number(tournament.capacity);
  const status = seatOpen ? 'Pending' : 'Waitlist';
  const timestamp = nowStamp();
  await db.transaction(async () => {
    if (existing) {
      await db.prepare(`
        UPDATE tournament_registrations
        SET status = ?, seed = NULL, checked_in = 0, created_at = ?, approved_at = NULL, withdrawn_at = NULL
        WHERE id = ?
      `).run(status, timestamp, existing.id);
    } else {
      await db.prepare(`
        INSERT INTO tournament_registrations (id, tournament_id, user_id, status, checked_in, created_at)
        VALUES (?, ?, ?, ?, 0, ?)
      `).run(nid('reg'), tournament.id, userId, status, timestamp);
    }
    await awardEntryPoints(tournament, userId);
  });
  const registration = await db.prepare(`
    SELECT * FROM tournament_registrations WHERE tournament_id = ? AND user_id = ?
  `).get(tournament.id, userId);
  return { registration, status, already: false, tournament };
}

async function withdrawRegistration(userId, tournamentId) {
  const tournament = await getTournament(tournamentId);
  const registration = await db.prepare(`
    SELECT * FROM tournament_registrations WHERE tournament_id = ? AND user_id = ?
  `).get(tournamentId, userId);
  if (!registration) throw fail(404, 'You are not entered in this cup.');
  if (!['Pending', 'Approved', 'Waitlist'].includes(registration.status)) {
    throw fail(409, 'Your entry in this cup is already closed.');
  }
  if ((await tournamentMatches(tournament.id)).length) {
    throw fail(409, 'The bracket is set. Ask the desk to withdraw you.');
  }
  if (tournament.status === 'Completed') throw fail(409, 'This cup is already finished.');
  await db.prepare(`
    UPDATE tournament_registrations SET status = 'Withdrawn', withdrawn_at = ? WHERE id = ?
  `).run(nowStamp(), registration.id);
  if (['Pending', 'Approved'].includes(registration.status)) await promoteNextWaitlist(tournament);
  return { ok: true };
}

async function checkIn(userId, tournamentId) {
  const tournament = await getTournament(tournamentId);
  const registration = await db.prepare(`
    SELECT * FROM tournament_registrations WHERE tournament_id = ? AND user_id = ?
  `).get(tournamentId, userId);
  if (!registration) throw fail(404, 'You are not entered in this cup.');
  if (registration.status !== 'Approved') throw fail(409, 'Only an approved player can check in.');
  if (tournament.status === 'Completed') throw fail(409, 'This cup is already finished.');
  const matches = await tournamentMatches(tournament.id);
  if (matches.some((match) => (
    (match.player1_registration_id === registration.id || match.player2_registration_id === registration.id)
    && ['Live', 'Completed'].includes(match.status)
  ))) {
    throw fail(409, 'Your first match has already started.');
  }
  await db.prepare('UPDATE tournament_registrations SET checked_in = 1 WHERE id = ?').run(registration.id);
  return { ok: true, checked_in: true };
}

async function approveRegistration(tournamentId, registrationId, approve) {
  const tournament = await getTournament(tournamentId);
  const registration = await getRegistration(tournamentId, registrationId);
  if (['Completed', 'Hidden'].includes(tournament.status)) throw fail(409, 'This cup is closed.');
  if (approve) {
    if (!['Pending', 'Waitlist'].includes(registration.status)) throw fail(409, 'That entry is not waiting for approval.');
    if (registration.status === 'Waitlist' && await seatedCount(tournament.id) >= Number(tournament.capacity)) {
      throw fail(409, 'All seats are taken. Reject or withdraw a player first.');
    }
    await db.prepare(`
      UPDATE tournament_registrations SET status = 'Approved', approved_at = ? WHERE id = ?
    `).run(nowStamp(), registration.id);
    return { ok: true, status: 'Approved' };
  }
  await db.prepare(`
    UPDATE tournament_registrations SET status = 'Rejected', withdrawn_at = ? WHERE id = ?
  `).run(nowStamp(), registration.id);
  if (['Pending', 'Approved'].includes(registration.status)) await promoteNextWaitlist(tournament);
  return { ok: true, status: 'Rejected' };
}

async function createTournament(input) {
  const title = String(input.title || '').trim();
  const game = String(input.game || '').trim();
  const startsAt = String(input.starts_at || '').trim().replace('T', ' ');
  const prize = String(input.prize || '').trim();
  const entryFee = Number(input.entry_fee ?? 0);
  const capacity = Number(input.capacity || MAX_CAPACITY);
  if (title.length < 3 || title.length > 80) throw fail(400, 'Tournament name must be 3 to 80 characters.');
  if (game.length < 2 || game.length > 50) throw fail(400, 'Enter the game this cup is played on.');
  if (!validStamp(startsAt) || stampMs(startsAt) < Date.now()) throw fail(400, 'Choose a future date and time for the cup.');
  if (prize.length < 2 || prize.length > 80) throw fail(400, 'Describe the prize pool in 2 to 80 characters.');
  if (!Number.isInteger(entryFee) || entryFee < 0 || entryFee > 100000) throw fail(400, 'Entry fee must be between ₹0 and ₹100,000.');
  if (!Number.isInteger(capacity) || capacity < MIN_CAPACITY || capacity > MAX_CAPACITY) {
    throw fail(400, 'A cup takes 2 to 8 players.');
  }
  const sortOrder = (await db.prepare('SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM tournaments').get()).n;
  const tournament = {
    id: nid('trn'),
    title,
    game,
    format: `Single elimination · ${capacity} players`,
    starts_at: startsAt,
    entry_fee: entryFee,
    prize,
    capacity,
    status: 'Open',
    accent: '#b39aff',
    sort_order: sortOrder
  };
  await db.prepare(`
    INSERT INTO tournaments (id, title, game, format, starts_at, entry_fee, prize, capacity, status, accent, sort_order, station, match_minutes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Open', ?, ?, 'PS5-01', 20)
  `).run(tournament.id, title, game, tournament.format, startsAt, entryFee, prize, capacity, tournament.accent, sortOrder);
  return tournament;
}

async function setTournamentStatus(tournamentId, status) {
  const tournament = await getTournament(tournamentId);
  if (status === 'Closed') {
    if (tournament.status === 'Completed') throw fail(409, 'This cup is already complete.');
    if ((await tournamentMatches(tournament.id)).length) throw fail(409, 'The bracket is already set.');
    await db.prepare("UPDATE tournaments SET status = 'Closed' WHERE id = ?").run(tournament.id);
    return { ok: true, status: 'Closed' };
  }
  if (status === 'Open') {
    if (tournament.status === 'Completed') throw fail(409, 'This cup is already complete.');
    if ((await tournamentMatches(tournament.id)).length) throw fail(409, 'Close registration after the bracket is set is final.');
    await db.prepare("UPDATE tournaments SET status = 'Open' WHERE id = ?").run(tournament.id);
    return { ok: true, status: 'Open' };
  }
  throw fail(400, 'Unknown tournament status.');
}

async function applyResult(tournament, match, winnerId, score1, score2, options = {}) {
  const loserId = match.player1_registration_id === winnerId
    ? match.player2_registration_id : match.player1_registration_id;
  const timestamp = nowStamp();
  await db.prepare(`
    UPDATE tournament_matches
    SET winner_registration_id = ?, score1 = ?, score2 = ?, status = 'Completed',
      started_at = COALESCE(started_at, ?), completed_at = ?
    WHERE id = ? AND status IN ('Scheduled', 'Live')
  `).run(winnerId, score1, score2, timestamp, timestamp, match.id);
  if (options.loserNoShow && loserId) {
    await db.prepare("UPDATE tournament_registrations SET status = 'NoShow' WHERE id = ?").run(loserId);
  }
  const updated = await db.prepare('SELECT * FROM tournament_matches WHERE id = ?').get(match.id);
  await advanceWinner(tournament, updated);
  return updated;
}

async function advanceWinner(tournament, match) {
  const matches = await tournamentMatches(tournament.id);
  const totalRounds = await totalRoundsOf(tournament, matches);
  if (Number(match.round_no) >= totalRounds) {
    await finishTournament(tournament, match.winner_registration_id);
    return;
  }
  const nextMatchNo = Math.ceil(Number(match.match_no) / 2);
  const next = matches.find((entry) => Number(entry.round_no) === Number(match.round_no) + 1
    && Number(entry.match_no) === nextMatchNo);
  if (!next) return;
  const slot = Number(match.match_no) % 2 === 1 ? 'player1_registration_id' : 'player2_registration_id';
  await db.prepare(`UPDATE tournament_matches SET ${slot} = ? WHERE id = ?`)
    .run(match.winner_registration_id, next.id);
}

async function finishTournament(tournament, championRegistrationId) {
  const matches = await tournamentMatches(tournament.id);
  const registrations = await db.prepare(`
    SELECT * FROM tournament_registrations
    WHERE tournament_id = ? AND status IN ('Approved', 'NoShow')
  `).all(tournament.id);
  const champion = registrations.find((registration) => registration.id === championRegistrationId);
  if (!champion) return;
  const totalRounds = await totalRoundsOf(tournament, matches);
  const timestamp = nowStamp();
  const placementForRound = (roundNo) => {
    const remaining = totalRounds - Number(roundNo);
    if (remaining === 0) return 2;
    if (remaining === 1) return 3;
    if (remaining === 2) return 5;
    return 9;
  };
  const saveResult = db.prepare(`
    INSERT INTO tournament_results (tournament_id, user_id, placement, wins, losses, champion, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(tournament_id, user_id) DO UPDATE SET
      placement = excluded.placement, wins = excluded.wins, losses = excluded.losses,
      champion = excluded.champion
  `);
  for (const registration of registrations) {
    const ownMatches = matches.filter((match) => (
      match.player1_registration_id === registration.id || match.player2_registration_id === registration.id
    ));
    const wins = ownMatches.filter((match) => match.winner_registration_id === registration.id).length;
    const losses = ownMatches.filter((match) => match.status === 'Completed'
      && match.winner_registration_id && match.winner_registration_id !== registration.id);
    const isChampion = registration.id === champion.id;
    const placement = isChampion
      ? 1
      : losses.length
        ? placementForRound(Math.max(...losses.map((match) => Number(match.round_no))))
        : 9;
    await saveResult.run(tournament.id, registration.user_id, placement, wins, losses.length, isChampion ? 1 : 0, timestamp);
  }
  await db.prepare(`
    UPDATE tournaments
    SET status = 'Completed', champion_user_id = ?, current_round = 'Champion', completed_at = ?
    WHERE id = ?
  `).run(champion.user_id, timestamp, tournament.id);
  await queueNotification({
    userId: champion.user_id,
    template: 'tournament_champion',
    message: `Quantum Galaxy: you are the ${tournament.title} champion. The room stood up for you — your name goes on the wall tonight.`
  });
}

async function generateBracket(tournamentId) {
  const tournament = await getTournament(tournamentId);
  if (tournament.status === 'Completed') throw fail(409, 'This cup is already complete.');
  if ((await tournamentMatches(tournament.id)).length) throw fail(409, 'This bracket is already set.');
  const approved = await db.prepare(`
    SELECT r.*, u.username, u.avatar
    FROM tournament_registrations r JOIN users u ON u.id = r.user_id
    WHERE r.tournament_id = ? AND r.status = 'Approved'
    ORDER BY r.created_at, r.id
  `).all(tournament.id);
  if (approved.length < 2) throw fail(400, 'Approve at least two players before generating the bracket.');
  if (approved.length > Number(tournament.capacity)) throw fail(409, 'There are more approved players than seats.');
  const size = bracketSize(approved.length);
  const totalRounds = Math.round(Math.log2(size));
  const matches = [];
  let sequence = 0;
  await db.transaction(async () => {
    for (let round = 1; round <= totalRounds; round += 1) {
      const count = size / (2 ** round);
      for (let matchNo = 1; matchNo <= count; matchNo += 1) {
        const id = nid('tmt');
        const scheduledAt = addMinutes(tournament.starts_at, sequence * Number(tournament.match_minutes || MATCH_MINUTES));
        sequence += 1;
        await db.prepare(`
          INSERT INTO tournament_matches (
            id, tournament_id, round_no, round_label, match_no, status, scheduled_at, station
          ) VALUES (?, ?, ?, ?, ?, 'Scheduled', ?, ?)
        `).run(id, tournament.id, round, roundLabel(round, totalRounds), matchNo, scheduledAt, tournament.station || STATION);
        matches.push({ id, round_no: round, match_no: matchNo, status: 'Scheduled' });
      }
    }
    const setSeed = db.prepare('UPDATE tournament_registrations SET seed = ? WHERE id = ?');
    for (const [index, registration] of approved.entries()) await setSeed.run(index + 1, registration.id);
    const order = seedOrder(size);
    const firstRound = await db.prepare(`
      SELECT * FROM tournament_matches WHERE tournament_id = ? AND round_no = 1 ORDER BY match_no
    `).all(tournament.id);
    for (const match of firstRound) {
      const player1 = approved[order[(Number(match.match_no) - 1) * 2] - 1] || null;
      const player2 = approved[order[(Number(match.match_no) - 1) * 2 + 1] - 1] || null;
      await db.prepare(`
        UPDATE tournament_matches SET player1_registration_id = ?, player2_registration_id = ? WHERE id = ?
      `).run(player1?.id || null, player2?.id || null, match.id);
    }
    for (const match of firstRound) {
      const fresh = await db.prepare('SELECT * FROM tournament_matches WHERE id = ?').get(match.id);
      if (!fresh.player1_registration_id && !fresh.player2_registration_id) {
        await db.prepare("UPDATE tournament_matches SET status = 'Bye', completed_at = ? WHERE id = ?")
          .run(nowStamp(), fresh.id);
        continue;
      }
      if (!fresh.player1_registration_id || !fresh.player2_registration_id) {
        const winnerId = fresh.player1_registration_id || fresh.player2_registration_id;
        const playerOneWon = Boolean(fresh.player1_registration_id);
        await applyResult(tournament, fresh, winnerId, playerOneWon ? 2 : 0, playerOneWon ? 0 : 2);
      }
    }
    await db.prepare(`
      UPDATE tournaments SET status = 'Closed', current_round = ?, station = ?, match_minutes = ? WHERE id = ?
    `).run(roundLabel(1, totalRounds), tournament.station || STATION, tournament.match_minutes || MATCH_MINUTES, tournament.id);
  });
  return { ok: true, matches: (await tournamentMatches(tournament.id)).length };
}

async function startMatch(tournamentId, matchId) {
  const tournament = await getTournament(tournamentId);
  const match = await db.prepare('SELECT * FROM tournament_matches WHERE id = ? AND tournament_id = ?').get(matchId, tournamentId);
  if (!match) throw fail(404, 'Match not found.');
  if (match.status !== 'Scheduled') throw fail(409, 'Only a scheduled match can start.');
  if (!match.player1_registration_id || !match.player2_registration_id) throw fail(409, 'Both players must be set before the match starts.');
  const live = await db.prepare(`
    SELECT id FROM tournament_matches WHERE tournament_id = ? AND status = 'Live' AND id != ?
  `).get(tournament.id, match.id);
  if (live) throw fail(409, 'PS5-01 is already running a match. Finish it first.');
  await db.prepare("UPDATE tournament_matches SET status = 'Live', started_at = ? WHERE id = ?").run(nowStamp(), match.id);
  await db.prepare("UPDATE tournaments SET status = 'Live', current_round = ? WHERE id = ?")
    .run(match.round_label, tournament.id);
  return { ok: true };
}

async function recordResult(tournamentId, matchId, input) {
  const tournament = await getTournament(tournamentId);
  const match = await db.prepare('SELECT * FROM tournament_matches WHERE id = ? AND tournament_id = ?').get(matchId, tournamentId);
  if (!match) throw fail(404, 'Match not found.');
  if (!['Scheduled', 'Live'].includes(match.status)) throw fail(409, 'That match is already closed.');
  if (!match.player1_registration_id || !match.player2_registration_id) throw fail(409, 'Both players must be set first.');
  const requested = String(input.winner_registration_id || '');
  if (![match.player1_registration_id, match.player2_registration_id].includes(requested)) {
    throw fail(400, 'Choose one of the two players as the winner.');
  }
  const noShow = Boolean(input.no_show);
  let score1;
  let score2;
  if (noShow) {
    const playerOneWon = requested === match.player1_registration_id;
    score1 = playerOneWon ? 2 : 0;
    score2 = playerOneWon ? 0 : 2;
  } else {
    score1 = Number(input.score1);
    score2 = Number(input.score2);
    if (!Number.isInteger(score1) || !Number.isInteger(score2) || score1 < 0 || score2 < 0 || score1 > 99 || score2 > 99) {
      throw fail(400, 'Enter a score between 0 and 99 for each player.');
    }
    if (score1 === score2) throw fail(400, 'A finished match cannot end level. Enter the final score.');
    const winnerScore = requested === match.player1_registration_id ? score1 : score2;
    const loserScore = requested === match.player1_registration_id ? score2 : score1;
    if (winnerScore < loserScore) throw fail(400, 'The selected winner must have the higher score.');
  }
  await db.transaction(async () => {
    await applyResult(tournament, match, requested, score1, score2, { loserNoShow: noShow });
  });
  return { ok: true };
}

async function setMatchTime(tournamentId, matchId, scheduledAt) {
  const tournament = await getTournament(tournamentId);
  const match = await db.prepare('SELECT * FROM tournament_matches WHERE id = ? AND tournament_id = ?').get(matchId, tournamentId);
  if (!match) throw fail(404, 'Match not found.');
  if (['Completed', 'Bye'].includes(match.status)) throw fail(409, 'A finished match cannot be rescheduled.');
  if (!validStamp(scheduledAt)) throw fail(400, 'Choose a valid date and time.');
  const interval = Number(tournament.match_minutes || MATCH_MINUTES);
  const proposed = stampMs(scheduledAt);
  const others = await db.prepare(`
    SELECT id, scheduled_at FROM tournament_matches
    WHERE tournament_id = ? AND id != ? AND scheduled_at IS NOT NULL AND status NOT IN ('Bye')
  `).all(tournamentId, matchId);
  const clash = others.find((other) => Math.abs(stampMs(other.scheduled_at) - proposed) < interval * 60000);
  if (clash) throw fail(409, `PS5-01 runs one match at a time. Leave at least ${interval} minutes between matches.`);
  await db.prepare('UPDATE tournament_matches SET scheduled_at = ? WHERE id = ?').run(scheduledAt, match.id);
  return { ok: true };
}

async function scheduleQueue(tournamentId, startAt) {
  const tournament = await getTournament(tournamentId);
  if (!validStamp(startAt)) throw fail(400, 'Choose a valid starting time.');
  const matches = (await tournamentMatches(tournament.id)).filter((match) => !['Completed', 'Bye'].includes(match.status));
  const interval = Number(tournament.match_minutes || MATCH_MINUTES);
  const update = db.prepare('UPDATE tournament_matches SET scheduled_at = ? WHERE id = ?');
  await db.transaction(async () => {
    for (const [index, match] of matches.entries()) await update.run(addMinutes(startAt, index * interval), match.id);
  });
  return { ok: true, matches: matches.length };
}

async function replaceWithWaitlist(tournamentId, registrationId, waitlistRegistrationId = '') {
  const tournament = await getTournament(tournamentId);
  const target = await getRegistration(tournamentId, registrationId);
  if (!['Approved', 'Pending', 'NoShow'].includes(target.status)) throw fail(409, 'Only an active entry can be replaced.');
  const replacement = waitlistRegistrationId
    ? await getRegistration(tournamentId, waitlistRegistrationId)
    : await db.prepare(`
      SELECT * FROM tournament_registrations
      WHERE tournament_id = ? AND status = 'Waitlist'
      ORDER BY created_at, id LIMIT 1
    `).get(tournament.id);
  if (!replacement || replacement.status !== 'Waitlist') {
    throw fail(409, 'Nobody is on the waitlist for this cup.');
  }
  await db.transaction(async () => {
    const matches = (await tournamentMatches(tournament.id))
      .filter((match) => !['Completed', 'Bye'].includes(match.status));
    for (const match of matches) {
      if (match.player1_registration_id === target.id) {
        await db.prepare('UPDATE tournament_matches SET player1_registration_id = ? WHERE id = ?').run(replacement.id, match.id);
      }
      if (match.player2_registration_id === target.id) {
        await db.prepare('UPDATE tournament_matches SET player2_registration_id = ? WHERE id = ?').run(replacement.id, match.id);
      }
    }
    await db.prepare("UPDATE tournament_registrations SET status = 'NoShow', withdrawn_at = ? WHERE id = ?")
      .run(nowStamp(), target.id);
    await db.prepare(`
      UPDATE tournament_registrations SET status = 'Approved', approved_at = ?, checked_in = 1, seed = ? WHERE id = ?
    `).run(nowStamp(), target.seed || null, replacement.id);
  });
  await queueNotification({
    userId: replacement.user_id,
    template: 'tournament_promoted',
    message: `Quantum Galaxy: you are in ${tournament.title}. A seat opened at the desk — check in before your first match on PS5-01.`
  });
  return { ok: true };
}

async function declareNoShow(tournamentId, registrationId) {
  const tournament = await getTournament(tournamentId);
  const registration = await getRegistration(tournamentId, registrationId);
  if (!['Approved', 'Pending'].includes(registration.status)) throw fail(409, 'Only an active player can be marked absent.');
  const match = nextMatchFor(registration.id, await tournamentMatches(tournament.id));
  if (match && match.player1_registration_id && match.player2_registration_id) {
    const opponent = match.player1_registration_id === registration.id
      ? match.player2_registration_id : match.player1_registration_id;
    await recordResult(tournament.id, match.id, { winner_registration_id: opponent, no_show: true });
    return { ok: true, advanced_opponent: true };
  }
  await db.prepare("UPDATE tournament_registrations SET status = 'NoShow', withdrawn_at = ? WHERE id = ?")
    .run(nowStamp(), registration.id);
  if (!(await tournamentMatches(tournament.id)).length) await promoteNextWaitlist(tournament);
  return { ok: true, advanced_opponent: false };
}

async function adminSnapshot() {
  const tournaments = await db.prepare(`
    SELECT t.*, u.username AS champion_username
    FROM tournaments t LEFT JOIN users u ON u.id = t.champion_user_id
    WHERE t.status != 'Hidden'
    ORDER BY CASE t.status WHEN 'Live' THEN 0 WHEN 'Open' THEN 1 WHEN 'Closed' THEN 2 ELSE 3 END,
      t.starts_at, t.row_seq
  `).all();
  const registrations = await db.prepare(`
    SELECT r.*, u.name, u.username, u.avatar, u.member_id,
      t.title AS tournament_title
    FROM tournament_registrations r
    JOIN users u ON u.id = r.user_id
    JOIN tournaments t ON t.id = r.tournament_id
    WHERE t.status != 'Hidden'
    ORDER BY r.created_at, r.row_seq
  `).all();
  const matches = await db.prepare(`
    SELECT m.*,
      p1.username AS player1_username, p1.avatar AS player1_avatar, p1.name AS player1_name,
      p2.username AS player2_username, p2.avatar AS player2_avatar, p2.name AS player2_name
    FROM tournament_matches m
    LEFT JOIN tournament_registrations r1 ON r1.id = m.player1_registration_id
    LEFT JOIN users p1 ON p1.id = r1.user_id
    LEFT JOIN tournament_registrations r2 ON r2.id = m.player2_registration_id
    LEFT JOIN users p2 ON p2.id = r2.user_id
    ORDER BY m.round_no, m.match_no, m.row_seq
  `).all();
  return {
    tournaments: await inOrder(tournaments, async (tournament) => ({
      ...tournament,
      approved: (await db.prepare(`
        SELECT COUNT(*) AS n FROM tournament_registrations WHERE tournament_id = ? AND status IN ('Approved', 'NoShow')
      `).get(tournament.id)).n,
      pending: (await db.prepare(`
        SELECT COUNT(*) AS n FROM tournament_registrations WHERE tournament_id = ? AND status = 'Pending'
      `).get(tournament.id)).n,
      waitlist: await waitlistCount(tournament.id),
      bracket: (await db.prepare('SELECT COUNT(*) AS n FROM tournament_matches WHERE tournament_id = ?').get(tournament.id)).n,
      registration_open: registrationOpen(tournament),
      status_label: displayStatus(tournament, await tournamentMatches(tournament.id))
    })),
    registrations,
    matches
  };
}

async function adminTournamentDetail(tournamentId) {
  const tournament = await getTournament(tournamentId);
  return {
    tournament,
    registrations: await registrationsForAdmin(tournament.id),
    matches: await tournamentMatches(tournament.id)
  };
}

module.exports = {
  STATION,
  MATCH_MINUTES,
  MAX_CAPACITY,
  getTournament,
  tournamentMatches,
  registrationOpen,
  listTournaments,
  publicTournament,
  memberTournamentProfile,
  hallOfFame,
  joinTournament,
  withdrawRegistration,
  checkIn,
  approveRegistration,
  createTournament,
  setTournamentStatus,
  generateBracket,
  startMatch,
  recordResult,
  setMatchTime,
  scheduleQueue,
  replaceWithWaitlist,
  declareNoShow,
  adminSnapshot,
  adminTournamentDetail
};
