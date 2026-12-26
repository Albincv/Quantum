const { test, describe, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { db, addMember } = require('./setup');
const cups = require('../tournaments');

/** Sets the clock, in the venue's time. */
function at(stamp) {
  mock.timers.reset();
  mock.timers.enable({ apis: ['Date'], now: new Date(`${stamp.replace(' ', 'T')}:00+05:30`) });
}

let n = 0;
const member = async (name = 'p') => {
  n += 1;
  const username = `${name}_${n}`;
  return { id: await addMember(username), username };
};
const members = async (count) => {
  const list = [];
  while (list.length < count) list.push(await member());
  return list;
};
const cupFor = async (game, extra = {}) => await cups.createTournament({ title: `${game} Cup`, game, prize: 'A trophy', entry_fee: 150, ...extra });
const view = async (cup, viewer) => await cups.publicTournament(await cups.getTournament(cup.id), viewer?.id || null);
const you = async (cup, viewer) => (await view(cup, viewer)).you;
const listed = async (cup) => (await cups.listTournaments(null)).find((row) => row.id === cup.id);
const desk = async (cup) => {
  const all = await cups.adminSnapshot();
  return {
    ...all.tournaments.find((row) => row.id === cup.id),
    registrations: all.registrations.filter((row) => row.tournament_id === cup.id),
    matches: all.matches.filter((row) => row.tournament_id === cup.id)
  };
};
const entry = async (cup, player) => (await desk(cup)).registrations.find((row) => row.username === player.username || row.partner_username === player.username);
const refuses = async (work, status, words) => assert.rejects(work, (error) => {
  assert.equal(error.status, status, error.message);
  assert.match(error.message, words);
  return true;
});

/** Draws the bracket in the order the entries came, and puts it on the site. */
async function draw(cupId) {
  const same = mock.method(crypto, 'randomInt', (max) => max - 1);
  try {
    const drawn = await cups.drawBracket(cupId);
    await cups.showBracket(cupId);
    return drawn;
  } finally {
    same.mock.restore();
  }
}

/** Fills a cup with approved entries: players, or teams of two. */
async function fill(cup, count) {
  const sides = [];
  for (let i = 0; i < count; i += 1) {
    const captain = await member();
    if (cup.team_size === 2) {
      const partner = await member();
      await cups.joinTournament(captain.id, cup.id, { partner: partner.username });
      await cups.answerInvitation(partner.id, cup.id, (await entry(cup, captain)).id, true);
      sides.push([captain, partner]);
    } else {
      await cups.joinTournament(captain.id, cup.id);
      sides.push([captain]);
    }
    await cups.approveRegistration(cup.id, (await entry(cup, captain)).id, true);
  }
  return sides;
}

const ready = async (cup) => (await desk(cup)).matches.find((match) => ['Live', 'Scheduled'].includes(match.status)
  && match.player1_registration_id && match.player2_registration_id);
async function play(cup, chosen, score = [2, 1]) {
  const match = chosen || await ready(cup);
  if (match.status === 'Scheduled') await cups.startMatch(cup.id, match.id);
  await cups.recordResult(cup.id, match.id, { score1: score[0], score2: score[1] });
}

beforeEach(async () => {
  at('2027-01-02 12:00');
  // Put away what the last test left, its live match included.
  await db.exec("UPDATE tournaments SET status = 'Hidden'");
  await db.exec("UPDATE tournament_matches SET status = 'Scheduled' WHERE status = 'Live'");
});

describe('the game decides the format', () => {
  test('Mortal Kombat is 1v1; football and wrestling are 2v2', async () => {
    assert.equal((await cupFor('Mortal Kombat 1')).team_size, 1);
    assert.equal((await cupFor('WWE 2K26')).team_size, 2);
    assert.equal((await cupFor('EA FC 26')).team_size, 2);
    assert.equal((await cupFor('EA Sports FC 26')).team_size, 2);
    assert.equal((await cupFor('UFC 5')).team_size, 1);
    assert.equal((await view(await cupFor('WWE 2K26', { capacity: 4 }))).format, 'Single elimination · 4 teams of 2');
    assert.equal((await view(await cupFor('Mortal Kombat 1'))).format, 'Single elimination · 8 players');
  });

  test('the launch cups follow it, with the same number of players as before', async () => {
    const seed = async (id) => await db.prepare('SELECT team_size, capacity FROM tournaments WHERE id = ?').get(id);
    assert.deepEqual({ ...await seed('trn_mk1') }, { team_size: 1, capacity: 8 });
    assert.deepEqual({ ...await seed('trn_wwe') }, { team_size: 2, capacity: 4 });
    assert.deepEqual({ ...await seed('trn_fc26') }, { team_size: 2, capacity: 4 });
  });
});

describe('the switch and the date', () => {
  test('a cup can be on without a date: open for entries, no countdown', async () => {
    const cup = await cupFor('Mortal Kombat 1');
    assert.equal((await listed(cup)).starts_at, null);
    assert.equal((await listed(cup)).countdown, false);
    assert.equal((await listed(cup)).registration_open, true);
  });

  test('a date brings the countdown, which the desk can leave out', async () => {
    const cup = await cupFor('Mortal Kombat 1', { starts_at: '2027-01-09T19:00' });
    assert.equal((await listed(cup)).starts_at, '2027-01-09 19:00');
    assert.equal((await listed(cup)).countdown, true);
    await cups.updateTournament(cup.id, { countdown: false });
    assert.equal((await listed(cup)).countdown, false);
    assert.equal((await listed(cup)).starts_at, '2027-01-09 19:00');
    await cups.updateTournament(cup.id, { countdown: true, starts_at: '' });
    assert.equal((await listed(cup)).countdown, false);
    assert.equal((await listed(cup)).registration_open, true);
  });

  test('an off cup is not listed and takes no entries, and keeps the ones it has', async () => {
    const cup = await cupFor('Mortal Kombat 1');
    await fill(cup, 2);
    await cups.updateTournament(cup.id, { enabled: false });
    assert.equal(await listed(cup), undefined);
    assert.equal((await desk(cup)).status_label, 'Off');
    await refuses(async () => await cups.joinTournament((await member()).id, cup.id), 409, /closed/);
    await refuses(async () => await draw(cup.id), 409, /Switch the cup on/);
    await cups.updateTournament(cup.id, { enabled: true });
    assert.equal((await listed(cup)).entries, 2);
  });

  test('entries close at the start, and a lapsed cup needs a new date', async () => {
    const cup = await cupFor('Mortal Kombat 1', { starts_at: '2027-01-09 19:00' });
    at('2027-01-09 18:59');
    assert.equal((await listed(cup)).registration_open, true);
    at('2027-01-09 19:00');
    assert.equal((await listed(cup)).registration_open, false);
    assert.equal((await desk(cup)).status_label, 'Date passed');
    await refuses(async () => await cups.joinTournament((await member()).id, cup.id), 409, /closed/);
    at('2027-01-10 19:01');
    assert.equal(await listed(cup), undefined);
    await cups.updateTournament(cup.id, { enabled: false });
    await refuses(async () => await cups.updateTournament(cup.id, { enabled: true }), 409, /date has passed/);
    await cups.updateTournament(cup.id, { enabled: true, starts_at: '2027-01-20 19:00' });
    assert.equal((await listed(cup)).registration_open, true);
  });

  test('dates must be real and ahead', async () => {
    for (const starts_at of ['2027-01-01 10:00', '2027-02-30 19:00', '2027-01-09 25:00', 'soon']) {
      await refuses(async () => await cupFor('Mortal Kombat 1', { starts_at }), 400, /date/);
    }
  });

  test('the soonest cup comes first, then the ones without a date, then the finished', async () => {
    const later = await cupFor('WWE 2K26', { starts_at: '2027-02-13 19:00' });
    const undated = await cupFor('Mortal Kombat 1');
    const sooner = await cupFor('EA FC 26', { starts_at: '2027-01-09 19:00' });
    const over = await cupFor('UFC 5');
    await fill(over, 2);
    await draw(over.id);
    await play(over);
    assert.deepEqual((await cups.listTournaments(null)).map((cup) => cup.id), [sooner.id, later.id, undated.id, over.id]);
    await fill(undated, 2);
    await draw(undated.id);
    await cups.startMatch(undated.id, (await ready(undated)).id);
    assert.equal((await cups.listTournaments(null))[0].id, undated.id);
  });

  test('seats can grow, and shrink down to the ones taken', async () => {
    const cup = await cupFor('Mortal Kombat 1', { capacity: 2 });
    await fill(cup, 2);
    const third = await member();
    await cups.joinTournament(third.id, cup.id);
    assert.equal((await entry(cup, third)).status, 'Waitlist');
    await cups.updateTournament(cup.id, { capacity: 3 });
    assert.equal((await entry(cup, third)).status, 'Approved');
    await refuses(async () => await cups.updateTournament(cup.id, { capacity: 2 }), 409, /3 seats are taken/);
    await refuses(async () => await cups.updateTournament(cup.id, { capacity: 9 }), 400, /2 to 8/);
  });
});

describe('teams of two', () => {
  test('a named partner has to say yes before the desk can approve the team', async () => {
    const cup = await cupFor('WWE 2K26');
    const [a, b] = await members(2);
    await cups.joinTournament(a.id, cup.id, { partner: `@${b.username.toUpperCase()}` });
    assert.equal((await entry(cup, a)).partner_status, 'Invited');
    assert.equal((await entry(cup, a)).complete, false);
    assert.deepEqual((await you(cup, b)).invitations.map((row) => row.username), [a.username]);
    assert.equal((await cups.memberTournamentProfile(b.id)).invitations.length, 1);
    await refuses(async () => await cups.approveRegistration(cup.id, (await entry(cup, a)).id, true), 409, /second player/);
    await cups.answerInvitation(b.id, cup.id, (await entry(cup, a)).id, true);
    await cups.approveRegistration(cup.id, (await entry(cup, a)).id, true);
    assert.equal((await you(cup, b)).role, 'partner');
    assert.equal((await you(cup, b)).partner.player.username, a.username);
    assert.equal((await cups.joinTournament(b.id, cup.id)).already, true);
    assert.equal((await listed(cup)).entries, 1);
  });

  test('two who enter alone are paired', async () => {
    const cup = await cupFor('EA FC 26');
    const [a, b, c] = await members(3);
    await cups.joinTournament(a.id, cup.id);
    await cups.joinTournament(b.id, cup.id);
    await cups.joinTournament(c.id, cup.id);
    assert.equal((await entry(cup, a)).partner_username, b.username);
    assert.equal((await entry(cup, c)).partner_status, 'Looking');
    assert.equal((await listed(cup)).entries, 2);
  });

  test('inviting each other is a yes', async () => {
    const cup = await cupFor('EA FC 26');
    const [a, b] = await members(2);
    await cups.joinTournament(a.id, cup.id, { partner: b.username });
    await cups.joinTournament(b.id, cup.id, { partner: a.username });
    assert.equal((await entry(cup, a)).complete, true);
    assert.equal((await listed(cup)).entries, 1);
  });

  test('a no frees the captain to choose again, never pairing them with a stranger unasked', async () => {
    const cup = await cupFor('EA FC 26');
    const [a, b, c] = await members(3);
    await cups.joinTournament(a.id, cup.id, { partner: b.username });
    await cups.answerInvitation(b.id, cup.id, (await entry(cup, a)).id, false);
    await cups.joinTournament(c.id, cup.id);
    assert.equal((await entry(cup, a)).partner_status, 'None');
    assert.equal((await you(cup, a)).can_choose_partner, true);
    await refuses(async () => await cups.answerInvitation(b.id, cup.id, (await entry(cup, a)).id, true), 409, /no longer open/);
    assert.equal((await cups.choosePartner(a.id, cup.id)).complete, true);
    assert.equal((await you(cup, a)).partner.player.username, c.username);
    assert.equal((await you(cup, c)).partner.player.username, a.username);
    assert.equal((await entry(cup, a)).id, (await entry(cup, c)).id);
    assert.equal((await listed(cup)).entries, 1);
  });

  test('joining a team closes your own entry and turns down the rest', async () => {
    const cup = await cupFor('WWE 2K26');
    const [a, b, c, d] = await members(4);
    await cups.joinTournament(a.id, cup.id, { partner: d.username });
    await cups.joinTournament(b.id, cup.id, { partner: d.username });
    await cups.joinTournament(d.id, cup.id, { partner: c.username });
    assert.equal((await listed(cup)).entries, 3);
    await cups.answerInvitation(d.id, cup.id, (await entry(cup, a)).id, true);
    assert.equal((await entry(cup, b)).partner_status, 'None');
    assert.equal((await you(cup, c)).invitations.length, 0);
    assert.equal((await listed(cup)).entries, 2);
    await refuses(async () => await cups.choosePartner(b.id, cup.id, { partner: d.username }), 409, /already on a team/);
  });

  test('nobody can be a partner by mistake', async () => {
    const cup = await cupFor('WWE 2K26');
    const a = await member();
    const staff = `desk_${n}`;
    await addMember(staff, 'staff');
    await refuses(async () => await cups.joinTournament(a.id, cup.id, { partner: a.username }), 400, /someone else/);
    await refuses(async () => await cups.joinTournament(a.id, cup.id, { partner: 'nobody_here' }), 404, /No member/);
    await refuses(async () => await cups.joinTournament(a.id, cup.id, { partner: staff }), 404, /No member/);
    assert.equal((await listed(cup)).entries, 0);
  });

  test('when the second player leaves, the team stays but has to be confirmed again', async () => {
    const cup = await cupFor('WWE 2K26');
    const [[a, b]] = await fill(cup, 1);
    await cups.withdrawRegistration(b.id, cup.id);
    assert.equal((await entry(cup, a)).status, 'Pending');
    assert.equal((await entry(cup, a)).complete, false);
    assert.equal((await you(cup, b)).can_register, true);
    const c = await member();
    await cups.setPartner(cup.id, (await entry(cup, a)).id, c.username);
    assert.equal((await entry(cup, a)).partner_username, c.username);
  });

  test('when the captain leaves, the team is out and the partner can enter again', async () => {
    const cup = await cupFor('WWE 2K26');
    const [[a, b]] = await fill(cup, 1);
    await cups.withdrawRegistration(a.id, cup.id);
    assert.equal((await listed(cup)).entries, 0);
    assert.equal((await cups.joinTournament(b.id, cup.id)).already, false);
    assert.equal((await cups.joinTournament(a.id, cup.id)).already, false);
    assert.equal((await listed(cup)).entries, 1);
  });

  test('a team on the waitlist takes the seat its new player gave up', async () => {
    const cup = await cupFor('WWE 2K26', { capacity: 2 });
    await fill(cup, 1);
    const [a, b] = await members(2);
    await cups.joinTournament(a.id, cup.id);
    await cups.joinTournament(b.id, cup.id, { partner: a.username });
    assert.equal((await entry(cup, b)).status, 'Waitlist');
    await cups.answerInvitation(a.id, cup.id, (await entry(cup, b)).id, true);
    assert.equal((await entry(cup, b)).status, 'Pending');
    assert.equal((await listed(cup)).entries, 2);
  });
});

describe('seats, waitlist and check-in', () => {
  test('a freed seat goes to the first in line', async () => {
    const cup = await cupFor('Mortal Kombat 1', { capacity: 2 });
    const [[a]] = await fill(cup, 2);
    const [c, d] = await members(2);
    await cups.joinTournament(c.id, cup.id);
    await cups.joinTournament(d.id, cup.id);
    assert.equal((await you(cup, d)).waitlist_position, 2);
    await cups.withdrawRegistration(a.id, cup.id);
    assert.equal((await entry(cup, c)).status, 'Approved');
    assert.equal((await you(cup, d)).waitlist_position, 1);
    await refuses(async () => await cups.approveRegistration(cup.id, (await entry(cup, d)).id, true), 409, /Every seat/);
  });

  test('someone the desk turned away cannot come back', async () => {
    const cup = await cupFor('Mortal Kombat 1');
    const a = await member();
    await cups.joinTournament(a.id, cup.id);
    await cups.approveRegistration(cup.id, (await entry(cup, a)).id, false);
    await refuses(async () => await cups.joinTournament(a.id, cup.id), 409, /closed by the desk/);
    await refuses(async () => await cups.approveRegistration(cup.id, (await entry(cup, a)).id, false), 409, /already closed/);
  });

  test('check-in runs on the day, until 15 minutes before the start, one player at a time', async () => {
    const cup = await cupFor('WWE 2K26', { starts_at: '2027-01-09 19:00' });
    const [[a, b]] = await fill(cup, 1);
    await refuses(async () => await cups.checkIn(a.id, cup.id), 409, /day of the cup/);
    at('2027-01-09 18:44');
    await cups.checkIn(a.id, cup.id);
    assert.equal((await entry(cup, a)).checked_in, false);
    assert.equal((await entry(cup, a)).half_checked_in, true);
    assert.equal((await you(cup, b)).can_check_in, true);
    at('2027-01-09 18:45');
    await refuses(async () => await cups.checkIn(b.id, cup.id), 409, /Check-in has closed/);
    await cups.deskCheckIn(cup.id, (await entry(cup, a)).id, true);
    assert.equal((await entry(cup, a)).checked_in, true);
  });

  test('unclaimed seats go to the waitlist', async () => {
    const cup = await cupFor('Mortal Kombat 1', { capacity: 2 });
    const [[a], [b]] = await fill(cup, 2);
    const c = await member();
    await cups.joinTournament(c.id, cup.id);
    await cups.checkIn(a.id, cup.id);
    await cups.releaseUnclaimed(cup.id);
    assert.equal((await entry(cup, b)).status, 'NoShow');
    assert.equal((await entry(cup, c)).status, 'Approved');
  });
});

describe('the bracket', () => {
  test('every size plays through to one champion, in 1v1 and 2v2', async () => {
    for (const game of ['Mortal Kombat 1', 'WWE 2K26']) {
      for (let count = 2; count <= 8; count += 1) {
        const cup = await cupFor(game, { capacity: 8, starts_at: '2027-01-09 19:00' });
        const sides = await fill(cup, count);
        assert.equal((await draw(cup.id)).matches, count - 1);
        const slots = (await desk(cup)).matches.filter((match) => match.status === 'Scheduled').map((match) => match.scheduled_at);
        assert.equal(slots[0], '2027-01-09 19:00');
        assert.equal(new Set(slots).size, count - 1);
        let played = 0;
        while (await ready(cup)) {
          await play(cup);
          played += 1;
        }
        assert.equal(played, count - 1);
        const done = await view(cup);
        assert.equal(done.status, 'Completed');
        // The first of the two always won here.
        assert.equal(done.champion.username, sides[0][0].username);
        assert.equal(done.champion.partner?.username, sides[0][1]?.username);
        const results = await db.prepare('SELECT * FROM tournament_results WHERE tournament_id = ?').all(cup.id);
        assert.equal(results.length, count * cup.team_size);
        assert.equal(results.filter((row) => row.champion).length, cup.team_size);
        assert.equal(results.filter((row) => row.placement === 2).length, cup.team_size);
        // A pass to the next round is not a win.
        assert.equal(results.reduce((sum, row) => sum + row.wins, 0), (count - 1) * cup.team_size);
        for (const player of sides[0]) assert.equal((await cups.memberTournamentProfile(player.id)).stats.championships, 1);
      }
    }
  });

  test('needs two approved entries, and closes entry for good', async () => {
    const cup = await cupFor('Mortal Kombat 1');
    await fill(cup, 1);
    await refuses(async () => await draw(cup.id), 400, /at least two/);
    await fill(cup, 1);
    const late = await member();
    await cups.joinTournament(late.id, cup.id);
    await draw(cup.id);
    assert.equal((await entry(cup, late)).status, 'Waitlist');
    await refuses(async () => await draw(cup.id), 409, /already drawn/);
    await refuses(async () => await cups.setTournamentStatus(cup.id, 'Open'), 409, /bracket is set/);
    await refuses(async () => await cups.joinTournament((await member()).id, cup.id), 409, /closed/);
    await refuses(async () => await cups.approveRegistration(cup.id, (await entry(cup, late)).id, true), 409, /bracket is set/);
    await refuses(async () => await cups.withdrawRegistration(late.id, cup.id), 409, /settled for the draw/);
  });

  test('without a date the queue starts now, and moving the date moves the queue', async () => {
    at('2027-01-02 18:03');
    const undated = await cupFor('Mortal Kombat 1');
    await fill(undated, 4);
    await draw(undated.id);
    assert.deepEqual((await desk(undated)).matches.map((match) => match.scheduled_at.slice(11)), ['18:05', '18:25', '18:45']);
    const dated = await cupFor('Mortal Kombat 1', { starts_at: '2027-01-09 19:00' });
    await fill(dated, 4);
    await draw(dated.id);
    await cups.updateTournament(dated.id, { starts_at: '2027-01-10 23:30' });
    assert.deepEqual((await desk(dated)).matches.map((match) => match.scheduled_at), ['2027-01-10 23:30', '2027-01-10 23:50', '2027-01-11 00:10']);
  });

  test('one PS5: one live match across every cup', async () => {
    const one = await cupFor('Mortal Kombat 1');
    const two = await cupFor('WWE 2K26');
    for (const cup of [one, two]) {
      await fill(cup, 2);
      await draw(cup.id);
    }
    await cups.startMatch(one.id, (await ready(one)).id);
    await refuses(async () => await cups.startMatch(two.id, (await ready(two)).id), 409, /already running/);
    await refuses(async () => await cups.updateTournament(one.id, { enabled: false }), 409, /being played/);
    await play(one);
    await cups.startMatch(two.id, (await ready(two)).id);
  });

  test('a result needs two different whole scores', async () => {
    const cup = await cupFor('Mortal Kombat 1');
    await fill(cup, 2);
    await draw(cup.id);
    const match = await ready(cup);
    await refuses(async () => await cups.recordResult(cup.id, match.id, { score1: 1, score2: 1 }), 400, /level/);
    await refuses(async () => await cups.recordResult(cup.id, match.id, {}), 400, /who won/);
    for (const scores of [{ score1: '', score2: 2 }, { score1: -1, score2: 2 }, { score1: 1.5, score2: 2 }]) {
      await refuses(async () => await cups.recordResult(cup.id, match.id, scores), 400, /between 0 and 99/);
    }
    await cups.recordResult(cup.id, match.id, { score1: 0, score2: 3 });
    assert.equal((await view(cup)).status, 'Completed');
    await refuses(async () => await cups.recordResult(cup.id, match.id, { score1: 3, score2: 0 }), 409, /already finished/);
  });

  test('who won is enough: a match needs no score', async () => {
    const cup = await cupFor('Mortal Kombat 1');
    await fill(cup, 4);
    await draw(cup.id);
    const first = await ready(cup);
    await refuses(async () => await cups.recordResult(cup.id, first.id, { winner_registration_id: 'someone' }), 400, /one of the two sides/);
    await refuses(async () => await cups.recordResult(cup.id, first.id, { score1: 3, score2: 1, winner_registration_id: first.player2_registration_id }), 400, /higher score/);
    await cups.recordResult(cup.id, first.id, { winner_registration_id: first.player2_registration_id });
    const kept = (await view(cup)).bracket.rounds[0].matches[0];
    assert.deepEqual([kept.status, kept.walkover, kept.score1, kept.score2, kept.winner_registration_id],
      ['Completed', false, null, null, first.player2_registration_id]);
    // Taken back and given again, the other way round.
    await cups.undoResult(cup.id, first.id);
    await cups.recordResult(cup.id, first.id, { winner_registration_id: first.player1_registration_id });
    for (let i = 0; i < 2; i += 1) {
      const next = await ready(cup);
      await cups.recordResult(cup.id, next.id, { winner_registration_id: next.player1_registration_id });
    }
    const done = await view(cup);
    assert.equal(done.status, 'Completed');
    assert.equal(done.champion.username, done.bracket.rounds[1].matches[0].player1.username);
  });

  test('a wrong result can be taken back until the winner plays on', async () => {
    const cup = await cupFor('Mortal Kombat 1');
    const sides = await fill(cup, 4);
    await draw(cup.id);
    const [first, second, last] = (await desk(cup)).matches;
    await play(cup, first, [2, 0]);
    await cups.undoResult(cup.id, first.id);
    assert.equal((await desk(cup)).status, 'Closed');
    assert.equal((await desk(cup)).matches[2].player1_registration_id, null);
    await play(cup, (await desk(cup)).matches[0], [0, 2]);
    await play(cup, second, [2, 0]);
    await play(cup, (await desk(cup)).matches[2], [2, 0]);
    await refuses(async () => await cups.undoResult(cup.id, first.id), 409, /later match/);
    const wrong = (await view(cup)).champion.username;
    await cups.undoResult(cup.id, last.id);
    assert.equal((await view(cup)).champion, null);
    assert.equal((await cups.hallOfFame()).some((row) => row.id === cup.id), false);
    await play(cup, (await desk(cup)).matches[2], [0, 2]);
    assert.notEqual((await view(cup)).champion.username, wrong);
    const right = (await view(cup)).champion.username;
    const winner = sides.flat().find((player) => player.username === right);
    const loser = sides.flat().find((player) => player.username === wrong);
    assert.equal((await cups.memberTournamentProfile(winner.id)).stats.championships, 1);
    assert.equal((await cups.memberTournamentProfile(loser.id)).stats.championships, 0);
    // Points for playing are paid once, however often the final is replayed.
    for (const player of [winner, loser]) {
      assert.equal((await db.prepare('SELECT loyalty_points AS p FROM users WHERE id = ?').get(player.id)).p, 25);
    }
    const told = db.prepare("SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND template = 'tournament_champion' AND status = 'Queued'");
    assert.equal((await told.get(loser.id)).n, 0);
    assert.equal((await told.get(winner.id)).n, 1);
  });

  test('an absent side gives their opponent a walkover, now or once there is one', async () => {
    const cup = await cupFor('WWE 2K26', { capacity: 4 });
    const [[a], , , [d]] = await fill(cup, 4);
    await draw(cup.id);
    // The first meets the fourth, who is not here: the first is in the final.
    await cups.declareNoShow(cup.id, (await entry(cup, d)).id);
    assert.equal((await desk(cup)).matches[0].walkover, true);
    assert.equal((await desk(cup)).matches[2].player1_registration_id, (await entry(cup, a)).id);
    // Then the first leaves before the other semi is played: its winner takes the cup.
    await cups.declareNoShow(cup.id, (await entry(cup, a)).id);
    assert.equal((await view(cup)).status, 'Live');
    await play(cup);
    assert.equal((await view(cup)).status, 'Completed');
    await refuses(async () => await cups.declareNoShow(cup.id, (await entry(cup, a)).id), 409, /finished/);
    assert.equal((await db.prepare('SELECT loyalty_points AS p FROM users WHERE id = ?').get(d.id)).p, 0);
  });

  test('someone out of the cup cannot be marked absent, or replaced', async () => {
    const cup = await cupFor('Mortal Kombat 1');
    const [, , , [d]] = await fill(cup, 4);
    await draw(cup.id);
    await play(cup);
    await refuses(async () => await cups.declareNoShow(cup.id, (await entry(cup, d)).id), 409, /already out/);
    await refuses(async () => await cups.replaceWithWaitlist(cup.id, (await entry(cup, d)).id), 409, /already played/);
  });

  test('a waiting entry can step in before the first match, and only a complete one', async () => {
    const cup = await cupFor('WWE 2K26', { capacity: 3 });
    const [[a]] = await fill(cup, 3);
    const [solo, e, f] = await members(3);
    await cups.joinTournament(solo.id, cup.id);
    await cups.joinTournament(e.id, cup.id, { partner: f.username });
    await cups.answerInvitation(f.id, cup.id, (await entry(cup, e)).id, true);
    await draw(cup.id);
    // The first had a pass to the final; the replacement takes over that place.
    await cups.replaceWithWaitlist(cup.id, (await entry(cup, a)).id);
    assert.equal((await entry(cup, e)).status, 'Approved');
    assert.equal((await desk(cup)).matches[2].player1_registration_id, (await entry(cup, e)).id);
    await refuses(async () => await cups.replaceWithWaitlist(cup.id, (await entry(cup, e)).id), 409, /ready to play/);
    while (await ready(cup)) await play(cup);
    assert.equal((await view(cup)).champion.username, e.username);
    assert.equal((await cups.memberTournamentProfile(a.id)).stats.joined, 0);
  });

  test('any mix of results, absences and corrections still ends with one champion', async () => {
    // A fixed sequence of "random" numbers, so a failure can be repeated.
    let state = 7;
    const random = (below) => {
      state = (state * 1103515245 + 12345) % 2147483648;
      return Math.floor((state / 2147483648) * below);
    };
    for (let round = 0; round < 60; round += 1) {
      const cup = await cupFor(round % 2 ? 'EA FC 26' : 'Mortal Kombat 1', { capacity: 8 });
      await fill(cup, 2 + random(7));
      await draw(cup.id);
      let steps = 0;
      while ((await view(cup)).status !== 'Completed') {
        steps += 1;
        assert.ok(steps < 200, 'the cup got stuck');
        const state = await desk(cup);
        const undoable = state.matches.filter((match) => match.can_undo);
        const playing = state.registrations.filter((row) => row.playing && row.status === 'Approved');
        const roll = random(10);
        if (roll === 0 && undoable.length) await cups.undoResult(cup.id, undoable[random(undoable.length)].id);
        else if (roll === 1 && playing.length) await cups.declareNoShow(cup.id, playing[random(playing.length)].id);
        else if (await ready(cup)) await play(cup, await ready(cup), random(2) ? [2, 1] : [0, 2]);
      }
      const { matches } = await desk(cup);
      assert.equal(matches.every((match) => ['Completed', 'Bye'].includes(match.status) && match.winner_registration_id), true);
      const results = await db.prepare('SELECT * FROM tournament_results WHERE tournament_id = ?').all(cup.id);
      assert.equal(results.filter((row) => row.champion).length, cup.team_size);
      const paid = (await db.prepare(`
        SELECT MAX(n) AS most FROM (SELECT COUNT(*) AS n FROM loyalty_transactions WHERE type = 'tournament' GROUP BY user_id) AS paid
      `).get()).most;
      assert.equal(paid, 1);
    }
  });
});

/** A cup with its bracket drawn: a draft, or on the site with \`shown\`. */
async function drawn(count, { game = 'Mortal Kombat 1', shown = false, ...extra } = {}) {
  const cup = await cupFor(game, { starts_at: '2027-01-09 18:00', ...extra });
  const sides = await fill(cup, count);
  if (shown) await draw(cup.id);
  else await cups.drawBracket(cup.id);
  return { cup, sides };
}
const firstRound = async (cup) => (await desk(cup)).matches.filter((match) => Number(match.round_no) === 1);
const pairs = async (cup) => (await firstRound(cup)).map((match) => [match.player1_name, match.player2_name].sort().join(' v ')).sort();
const seatsOf = async (cup) => (await firstRound(cup)).flatMap((match) => [match.player1_registration_id, match.player2_registration_id]);
const times = async (cup) => (await desk(cup)).matches.filter((match) => match.status !== 'Bye').map((match) => match.scheduled_at.slice(11));

describe('the draft', () => {
  test('only the desk sees it, and entries are settled meanwhile', async () => {
    const cup = await cupFor('Mortal Kombat 1', { starts_at: '2027-01-09 18:00' });
    const [[a]] = await fill(cup, 4);
    const late = await member();
    await cups.joinTournament(late.id, cup.id);
    const before = await view(cup, a);
    await cups.drawBracket(cup.id);
    const during = await view(cup, a);
    assert.deepEqual([during.bracket.rounds, during.up_next, during.current_round, during.third_place], [[], null, null, null]);
    assert.deepEqual([during.status_label, during.pending_count, during.players.length], ['Registration closed', 1, 4]);
    assert.deepEqual(during.players, before.players);
    assert.deepEqual([during.you.next_match, during.you.can_withdraw, during.you.registration.status], [null, false, 'Approved']);
    assert.equal(JSON.stringify(during).includes('draft'), false);
    assert.deepEqual([(await listed(cup)).current_round, (await listed(cup)).approved, (await listed(cup)).status_label], [null, 4, 'Registration closed']);
    const at = await desk(cup);
    assert.deepEqual([at.draft, at.can_arrange, at.status_label, at.matches.length], [true, true, 'Draft bracket', 3]);

    await refuses(async () => await cups.withdrawRegistration(a.id, cup.id), 409, /settled for the draw/);
    await refuses(async () => await cups.approveRegistration(cup.id, (await entry(cup, late)).id, true), 409, /Go back to the entries/);
    await refuses(async () => await cups.startMatch(cup.id, at.matches[0].id), 409, /still a draft/);
    await refuses(async () => await cups.recordResult(cup.id, at.matches[0].id, { score1: 1, score2: 0 }), 409, /still a draft/);
    await refuses(async () => await cups.declareNoShow(cup.id, (await entry(cup, a)).id), 409, /still a draft/);
    await refuses(async () => await cups.replaceWithWaitlist(cup.id, (await entry(cup, a)).id), 409, /still a draft/);

    await cups.showBracket(cup.id);
    const after = await view(cup, a);
    assert.equal(after.bracket.rounds.length, 2);
    assert.ok(after.you.next_match);
    assert.equal((await entry(cup, late)).status, 'Waitlist');
    await refuses(async () => await cups.showBracket(cup.id), 409, /already/);
  });

  test('the draw is random, and so is who goes straight through', async () => {
    const seen = new Set();
    const free = new Set();
    const { cup, sides } = await drawn(5);
    for (let i = 0; i < 40; i += 1) {
      seen.add((await pairs(cup)).join());
      for (const match of await firstRound(cup)) if (match.status === 'Bye') free.add(match.winner_registration_id);
      await cups.shuffleBracket(cup.id);
    }
    assert.ok(seen.size > 5, `only ${seen.size} different draws`);
    assert.equal(free.size, sides.length);
  });

  test('shuffle always changes who meets whom, and keeps everyone, the times and the free passes', async () => {
    for (let count = 3; count <= 8; count += 1) {
      const { cup } = await drawn(count);
      const clock = await times(cup);
      for (let i = 0; i < 6; i += 1) {
        const [before, seats] = [await pairs(cup), await seatsOf(cup)];
        await cups.shuffleBracket(cup.id);
        assert.notDeepEqual(await pairs(cup), before);
        const now = await seatsOf(cup);
        assert.deepEqual([...now].filter(Boolean).sort(), [...seats].filter(Boolean).sort());
        assert.deepEqual(now.map(Boolean), seats.map(Boolean));
        assert.deepEqual(await times(cup), clock);
      }
      await cups.showBracket(cup.id);
      while (await ready(cup)) await play(cup);
      assert.equal((await view(cup)).status, 'Completed');
    }
    const { cup: two } = await drawn(2);
    await refuses(async () => await cups.shuffleBracket(two.id), 409, /only one match/);
  });

  test('two can trade places, a free pass included, until a match begins', async () => {
    const { cup } = await drawn(5);
    const seats = await seatsOf(cup);
    const alone = (await firstRound(cup)).find((match) => match.status === 'Bye');
    const [pass, plays1] = [alone.winner_registration_id, (await firstRound(cup)).find((match) => match.status !== 'Bye').player1_registration_id];
    await cups.swapEntries(cup.id, pass, plays1);
    assert.deepEqual(await seatsOf(cup), seats.map((id) => (id === pass ? plays1 : id === plays1 ? pass : id)));
    assert.equal((await firstRound(cup)).find((match) => match.id === alone.id).winner_registration_id, plays1);
    const second = (await desk(cup)).matches.filter((match) => Number(match.round_no) === 2).flatMap((match) => [match.player1_registration_id, match.player2_registration_id]);
    assert.ok(second.includes(plays1) && !second.includes(pass));

    // On the site too, but there it can't be shuffled.
    await cups.showBracket(cup.id);
    await cups.swapEntries(cup.id, pass, plays1);
    assert.deepEqual(await seatsOf(cup), seats);
    await refuses(async () => await cups.shuffleBracket(cup.id), 409, /off the site/);
    for (const [one, two] of [[pass, pass], [pass, 'nobody'], ['', ''], [pass, null]]) {
      await refuses(async () => await cups.swapEntries(cup.id, one, two), 400, /two entries/);
    }
    const match = await ready(cup);
    await cups.startMatch(cup.id, match.id);
    for (const change of [() => cups.swapEntries(cup.id, pass, plays1), () => cups.hideBracket(cup.id)]) await refuses(change, 409, /places are fixed/);
    // Started by mistake: back to waiting, and the places are free again.
    await cups.stopMatch(cup.id, match.id);
    assert.equal((await desk(cup)).status, 'Closed');
    await cups.swapEntries(cup.id, pass, plays1);
    await refuses(async () => await cups.stopMatch(cup.id, match.id), 409, /not being played/);
  });

  test('off the site again, and back to the entries', async () => {
    const cup = await cupFor('Mortal Kombat 1', { starts_at: '2027-01-09 18:00', capacity: 4 });
    const [[a]] = await fill(cup, 3);
    const [fourth, fifth] = await members(2);
    for (const player of [fourth, fifth]) await cups.joinTournament(player.id, cup.id);
    assert.deepEqual([(await entry(cup, fourth)).status, (await entry(cup, fifth)).status], ['Pending', 'Waitlist']);
    await draw(cup.id);
    assert.equal((await entry(cup, fourth)).status, 'Waitlist');
    await refuses(async () => await cups.clearBracket(cup.id), 409, /off the site first/);
    await cups.hideBracket(cup.id);
    assert.deepEqual((await view(cup, a)).bracket.rounds, []);
    await cups.clearBracket(cup.id);
    const back = await desk(cup);
    assert.deepEqual([back.draft, back.bracket, back.status], [false, 0, 'Closed']);
    assert.deepEqual([(await entry(cup, fourth)).status, (await entry(cup, fifth)).status], ['Pending', 'Waitlist'], 'as they were');
    assert.equal((await you(cup, a)).can_withdraw, true);
    await cups.approveRegistration(cup.id, (await entry(cup, fourth)).id, true);
    await cups.setTournamentStatus(cup.id, 'Open');
    await draw(cup.id);
    assert.equal((await desk(cup)).approved, 4);
  });

  test('someone absent holds the places until they are back or replaced', async () => {
    const { cup } = await drawn(3, { shown: true });
    const pass = (await firstRound(cup)).find((match) => match.status === 'Bye').winner_registration_id;
    const other = (await ready(cup)).player1_registration_id;
    await cups.declareNoShow(cup.id, pass);
    assert.equal((await desk(cup)).can_arrange, true, 'no match has been decided');
    await refuses(async () => await cups.swapEntries(cup.id, pass, other), 409, /marked absent/);
    await cups.bringBack(cup.id, pass);
    await cups.swapEntries(cup.id, pass, other);
    await cups.declareNoShow(cup.id, pass);
    await refuses(async () => await cups.bringBack(cup.id, pass), 409, /Undo that result/);
    await refuses(async () => await cups.bringBack(cup.id, other), 409, /not marked absent/);
  });
});

describe('the clock', () => {
  test('running late moves what is left, and nothing already played', async () => {
    const { cup } = await drawn(4, { shown: true });
    assert.deepEqual(await times(cup), ['18:00', '18:20', '18:40']);
    await play(cup);
    await cups.delayMatches(cup.id, 10);
    assert.deepEqual(await times(cup), ['18:00', '18:30', '18:50']);
    for (const minutes of [0, -5, 1.5, 181, NaN]) await refuses(async () => await cups.delayMatches(cup.id, minutes), 400, /between 1 and 180/);
    await cups.scheduleQueue(cup.id, '2027-01-09 19:15');
    assert.deepEqual(await times(cup), ['18:00', '19:15', '19:35']);
    while (await ready(cup)) await play(cup);
    await refuses(async () => await cups.delayMatches(cup.id, 10), 409, /no matches left/);
  });

  test('moving one match keeps its slot clear before and after', async () => {
    const { cup } = await drawn(5);
    assert.deepEqual(await times(cup), ['18:00', '18:20', '18:40', '19:00']);
    const [, second, third] = (await desk(cup)).matches.filter((match) => match.status !== 'Bye');
    await cups.setMatchTime(cup.id, second.id, '2027-01-09 18:45');
    assert.deepEqual(await times(cup), ['18:00', '18:45', '19:05', '19:25'], 'the later ones make room');
    await cups.setMatchTime(cup.id, second.id, '2027-01-09 18:20');
    assert.deepEqual(await times(cup), ['18:00', '18:20', '19:05', '19:25'], 'and stay where they are when there is room');
    await refuses(async () => await cups.setMatchTime(cup.id, third.id, '2027-01-09 18:30'), 409, /Choose 6:40 pm or later/);
    await refuses(async () => await cups.setMatchTime(cup.id, third.id, 'soon'), 400, /valid time/);
  });

  test('a draft left lying starts at the next free moment when it is shown', async () => {
    at('2027-01-09 17:00');
    const { cup } = await drawn(4);
    at('2027-01-09 18:12');
    await cups.showBracket(cup.id);
    assert.deepEqual(await times(cup), ['18:15', '18:35', '18:55']);
  });
});

describe('third place', () => {
  const thirdOf = async (cup) => (await desk(cup)).matches.find((match) => match.third_place);
  const placed = async (cup) => Object.fromEntries((await db.prepare(`
    SELECT u.username, r.placement, r.wins, r.losses FROM tournament_results r JOIN users u ON u.id = r.user_id WHERE r.tournament_id = ?
  `).all(cup.id)).map((row) => [row.username, [row.placement, row.wins, row.losses]]));

  test('the two who lose the semi-finals play for it, before the final', async () => {
    const { cup, sides } = await drawn(4);
    const [[a], [b], [c], [d]] = sides;
    // A known draw: a meets d, b meets c, and the first side wins each match.
    const order = [a, d, b, c];
    for (const [i, player] of order.entries()) {
      const [here, wanted] = [(await seatsOf(cup))[i], (await entry(cup, player)).id];
      if (here !== wanted) await cups.swapEntries(cup.id, here, wanted);
    }
    await cups.setThirdPlace(cup.id, true);
    await cups.setThirdPlace(cup.id, true);
    assert.deepEqual((await desk(cup)).matches.map((match) => match.round_label), ['Semi Finals', 'Semi Finals', 'Third place', 'Final']);
    assert.deepEqual(await times(cup), ['18:00', '18:20', '18:40', '19:00']);
    await cups.shuffleBracket(cup.id);
    for (const [i, player] of order.entries()) {
      const [here, wanted] = [(await seatsOf(cup))[i], (await entry(cup, player)).id];
      if (here !== wanted) await cups.swapEntries(cup.id, here, wanted);
    }
    await cups.showBracket(cup.id);
    await play(cup);
    await play(cup);
    const third = await thirdOf(cup);
    assert.deepEqual([third.player1_name, third.player2_name], [`@${d.username}`, `@${c.username}`]);
    const shown = await view(cup, d);
    assert.deepEqual(shown.bracket.rounds.map((round) => round.matches.length), [2, 1], 'it stands beside the bracket');
    assert.equal(shown.third_place.id, third.id);
    assert.equal(shown.up_next.id, third.id);
    assert.deepEqual(shown.progress, { completed: 2, total: 4, percent: 50 });
    assert.deepEqual(shown.you.journey, { ended: false, champion: false, reached: 'Semi Finals' });
    const final = (await desk(cup)).matches.at(-1);
    await refuses(async () => await cups.startMatch(cup.id, final.id), 409, /third-place match first/);
    await refuses(async () => await cups.recordResult(cup.id, final.id, { score1: 1, score2: 0 }), 409, /third-place match first/);
    await play(cup);
    assert.equal((await view(cup)).status, 'Live');
    assert.deepEqual((await you(cup, d)).journey, { ended: true, champion: false, reached: 'Third place' });
    await refuses(async () => await cups.setThirdPlace(cup.id, false), 409, /has started/);
    await play(cup);
    assert.equal((await view(cup)).champion.username, a.username);
    assert.deepEqual(await placed(cup), { [a.username]: [1, 2, 0], [b.username]: [2, 1, 1], [d.username]: [3, 1, 1], [c.username]: [4, 0, 2] });
    assert.equal((await cups.memberTournamentProfile(d.id)).stats.best_placement, 3);
  });

  test('it needs two semi-finals, and can come and go until it is played', async () => {
    for (const count of [2, 3]) {
      const { cup } = await drawn(count, { starts_at: '' });
      assert.equal((await desk(cup)).can_have_third, false);
      await refuses(async () => await cups.setThirdPlace(cup.id, true), 409, /at least four/);
    }
    const { cup } = await drawn(6, { shown: true });
    for (let i = 0; i < 3; i += 1) await play(cup);
    // Switched on after the first semi-final: its loser is waiting there.
    await cups.setThirdPlace(cup.id, true);
    assert.ok((await thirdOf(cup)).player1_registration_id);
    assert.equal((await thirdOf(cup)).player2_registration_id, null);
    const clock = await times(cup);
    await cups.setThirdPlace(cup.id, false);
    assert.equal((await times(cup)).length, clock.length - 1);
    await play(cup);
    await cups.setThirdPlace(cup.id, true);
    await play(cup, await thirdOf(cup));
    await play(cup);
    assert.equal((await view(cup)).status, 'Completed');
    await refuses(async () => await cups.setThirdPlace(cup.id, false), 409, /has started/);
  });

  test('an absent loser gives it to the other, and nobody plays it if neither is here', async () => {
    const { cup } = await drawn(4, { shown: true });
    await cups.setThirdPlace(cup.id, true);
    const [first, second] = await firstRound(cup);
    await cups.declareNoShow(cup.id, first.player2_registration_id);
    await play(cup, second, [2, 0]);
    let third = await thirdOf(cup);
    assert.deepEqual([third.status, third.walkover, third.winner_registration_id], ['Completed', true, second.player2_registration_id]);
    await refuses(async () => await cups.undoResult(cup.id, third.id), 409, /semi-final they missed/);
    // The other semi-final was wrong: its loser, and the walkover, step back.
    await cups.undoResult(cup.id, second.id);
    third = await thirdOf(cup);
    assert.deepEqual([third.status, third.player2_registration_id, third.player1_registration_id], ['Scheduled', null, first.player2_registration_id]);
    await cups.declareNoShow(cup.id, second.player1_registration_id);
    assert.equal(await thirdOf(cup), undefined, 'neither is here');
    await refuses(async () => await cups.setThirdPlace(cup.id, true), 409, /is here to play/);
    await play(cup);
    assert.equal((await view(cup)).status, 'Completed');
  });

  test('a finalist who leaves gives the cup away only once third place is played', async () => {
    const { cup } = await drawn(4, { shown: true });
    await cups.setThirdPlace(cup.id, true);
    await play(cup);
    await play(cup);
    const final = (await desk(cup)).matches.at(-1);
    await cups.declareNoShow(cup.id, final.player1_registration_id);
    assert.equal((await view(cup)).status, 'Live');
    await refuses(async () => await cups.declareNoShow(cup.id, final.player2_registration_id), 409, /absent too/);
    await play(cup, await thirdOf(cup));
    assert.equal((await view(cup)).status, 'Completed');
    assert.equal((await desk(cup)).matches.at(-1).winner_registration_id, final.player2_registration_id);
    await refuses(async () => await cups.undoResult(cup.id, (await thirdOf(cup)).id), 409, /final has been played/);
  });

  test('any mix of changes still ends with one champion and every place filled once', async () => {
    let state = 11;
    const random = (below) => {
      state = (state * 1103515245 + 12345) % 2147483648;
      return Math.floor((state / 2147483648) * below);
    };
    for (let round = 0; round < 60; round += 1) {
      const count = 4 + random(5);
      const { cup } = await drawn(count, { shown: true });
      if (random(3)) await cups.setThirdPlace(cup.id, true);
      let steps = 0;
      while ((await view(cup)).status !== 'Completed') {
        steps += 1;
        assert.ok(steps < 200, 'the cup got stuck');
        const now = await desk(cup);
        const undoable = now.matches.filter((match) => match.can_undo);
        const playing = now.registrations.filter((row) => row.playing && row.status === 'Approved');
        const away = now.registrations.filter((row) => row.playing && row.status === 'NoShow');
        const roll = random(12);
        // Each of these may be refused, with a reason; none may leave the cup broken.
        const attempt = async (work) => await work().catch((error) => assert.equal(error.status, 409, error.stack));
        if (roll === 0 && undoable.length) await cups.undoResult(cup.id, undoable[random(undoable.length)].id);
        else if (roll <= 2 && playing.length) await attempt(() => cups.declareNoShow(cup.id, playing[random(playing.length)].id));
        else if (roll === 3 && away.length) await attempt(() => cups.bringBack(cup.id, away[random(away.length)].id));
        else if (roll === 4) await attempt(() => cups.setThirdPlace(cup.id, Boolean(random(2))));
        else if (roll === 5) await attempt(() => cups.delayMatches(cup.id, 10));
        else if (await ready(cup)) await play(cup, await ready(cup), random(2) ? [2, 1] : [0, 2]);
      }
      const { matches } = await desk(cup);
      assert.equal(matches.every((match) => ['Completed', 'Bye'].includes(match.status) && match.winner_registration_id), true);
      assert.equal(matches.filter((match) => !match.third_place && match.status !== 'Bye').length, count - 1);
      const places = Object.values(await placed(cup)).map(([place]) => place);
      assert.equal(places.length, count);
      for (const place of [1, 2]) assert.equal(places.filter((value) => value === place).length, 1);
      if (matches.some((match) => match.third_place)) for (const place of [3, 4]) assert.equal(places.filter((value) => value === place).length, 1);
    }
  });
});
