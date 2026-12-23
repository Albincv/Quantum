const { test, describe, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const { db, addMember } = require('./setup');
const cups = require('../tournaments');

/** Sets the clock, in the venue's time. */
function at(stamp) {
  mock.timers.reset();
  mock.timers.enable({ apis: ['Date'], now: new Date(`${stamp.replace(' ', 'T')}:00+05:30`) });
}

let n = 0;
const member = (name = 'p') => {
  n += 1;
  const username = `${name}_${n}`;
  return { id: addMember(username), username };
};
const members = (count) => Array.from({ length: count }, () => member());
const cupFor = (game, extra = {}) => cups.createTournament({ title: `${game} Cup`, game, prize: 'A trophy', entry_fee: 150, ...extra });
const view = (cup, viewer) => cups.publicTournament(cups.getTournament(cup.id), viewer?.id || null);
const you = (cup, viewer) => view(cup, viewer).you;
const listed = (cup) => cups.listTournaments(null).find((row) => row.id === cup.id);
const desk = (cup) => {
  const all = cups.adminSnapshot();
  return {
    ...all.tournaments.find((row) => row.id === cup.id),
    registrations: all.registrations.filter((row) => row.tournament_id === cup.id),
    matches: all.matches.filter((row) => row.tournament_id === cup.id)
  };
};
const entry = (cup, player) => desk(cup).registrations.find((row) => row.username === player.username || row.partner_username === player.username);
const refuses = (work, status, words) => assert.throws(work, (error) => {
  assert.equal(error.status, status, error.message);
  assert.match(error.message, words);
  return true;
});

/** Fills a cup with approved entries: players, or teams of two. */
function fill(cup, count) {
  const sides = [];
  for (let i = 0; i < count; i += 1) {
    const captain = member();
    if (cup.team_size === 2) {
      const partner = member();
      cups.joinTournament(captain.id, cup.id, { partner: partner.username });
      cups.answerInvitation(partner.id, cup.id, entry(cup, captain).id, true);
      sides.push([captain, partner]);
    } else {
      cups.joinTournament(captain.id, cup.id);
      sides.push([captain]);
    }
    cups.approveRegistration(cup.id, entry(cup, captain).id, true);
  }
  return sides;
}

const ready = (cup) => desk(cup).matches.find((match) => ['Live', 'Scheduled'].includes(match.status)
  && match.player1_registration_id && match.player2_registration_id);
function play(cup, match = ready(cup), score = [2, 1]) {
  if (match.status === 'Scheduled') cups.startMatch(cup.id, match.id);
  cups.recordResult(cup.id, match.id, { score1: score[0], score2: score[1] });
}

beforeEach(() => {
  at('2027-01-02 12:00');
  // Put away what the last test left, its live match included.
  db.exec("UPDATE tournaments SET status = 'Hidden'");
  db.exec("UPDATE tournament_matches SET status = 'Scheduled' WHERE status = 'Live'");
});

describe('the game decides the format', () => {
  test('Mortal Kombat is 1v1; football and wrestling are 2v2', () => {
    assert.equal(cupFor('Mortal Kombat 1').team_size, 1);
    assert.equal(cupFor('WWE 2K26').team_size, 2);
    assert.equal(cupFor('EA FC 26').team_size, 2);
    assert.equal(cupFor('EA Sports FC 26').team_size, 2);
    assert.equal(cupFor('UFC 5').team_size, 1);
    assert.equal(view(cupFor('WWE 2K26', { capacity: 4 })).format, 'Single elimination · 4 teams of 2');
    assert.equal(view(cupFor('Mortal Kombat 1')).format, 'Single elimination · 8 players');
  });

  test('the launch cups follow it, with the same number of players as before', () => {
    const seed = (id) => db.prepare('SELECT team_size, capacity FROM tournaments WHERE id = ?').get(id);
    assert.deepEqual({ ...seed('trn_mk1') }, { team_size: 1, capacity: 8 });
    assert.deepEqual({ ...seed('trn_wwe') }, { team_size: 2, capacity: 4 });
    assert.deepEqual({ ...seed('trn_fc26') }, { team_size: 2, capacity: 4 });
  });
});

describe('the switch and the date', () => {
  test('a cup can be on without a date: open for entries, no countdown', () => {
    const cup = cupFor('Mortal Kombat 1');
    assert.equal(listed(cup).starts_at, null);
    assert.equal(listed(cup).countdown, false);
    assert.equal(listed(cup).registration_open, true);
  });

  test('a date brings the countdown, which the desk can leave out', () => {
    const cup = cupFor('Mortal Kombat 1', { starts_at: '2027-01-09T19:00' });
    assert.equal(listed(cup).starts_at, '2027-01-09 19:00');
    assert.equal(listed(cup).countdown, true);
    cups.updateTournament(cup.id, { countdown: false });
    assert.equal(listed(cup).countdown, false);
    assert.equal(listed(cup).starts_at, '2027-01-09 19:00');
    cups.updateTournament(cup.id, { countdown: true, starts_at: '' });
    assert.equal(listed(cup).countdown, false);
    assert.equal(listed(cup).registration_open, true);
  });

  test('an off cup is not listed and takes no entries, and keeps the ones it has', () => {
    const cup = cupFor('Mortal Kombat 1');
    fill(cup, 2);
    cups.updateTournament(cup.id, { enabled: false });
    assert.equal(listed(cup), undefined);
    assert.equal(desk(cup).status_label, 'Off');
    refuses(() => cups.joinTournament(member().id, cup.id), 409, /closed/);
    refuses(() => cups.generateBracket(cup.id), 409, /Switch the cup on/);
    cups.updateTournament(cup.id, { enabled: true });
    assert.equal(listed(cup).entries, 2);
  });

  test('entries close at the start, and a lapsed cup needs a new date', () => {
    const cup = cupFor('Mortal Kombat 1', { starts_at: '2027-01-09 19:00' });
    at('2027-01-09 18:59');
    assert.equal(listed(cup).registration_open, true);
    at('2027-01-09 19:00');
    assert.equal(listed(cup).registration_open, false);
    assert.equal(desk(cup).status_label, 'Date passed');
    refuses(() => cups.joinTournament(member().id, cup.id), 409, /closed/);
    at('2027-01-10 19:01');
    assert.equal(listed(cup), undefined);
    cups.updateTournament(cup.id, { enabled: false });
    refuses(() => cups.updateTournament(cup.id, { enabled: true }), 409, /date has passed/);
    cups.updateTournament(cup.id, { enabled: true, starts_at: '2027-01-20 19:00' });
    assert.equal(listed(cup).registration_open, true);
  });

  test('dates must be real and ahead', () => {
    for (const starts_at of ['2027-01-01 10:00', '2027-02-30 19:00', '2027-01-09 25:00', 'soon']) {
      refuses(() => cupFor('Mortal Kombat 1', { starts_at }), 400, /date/);
    }
  });

  test('the soonest cup comes first, then the ones without a date, then the finished', () => {
    const later = cupFor('WWE 2K26', { starts_at: '2027-02-13 19:00' });
    const undated = cupFor('Mortal Kombat 1');
    const sooner = cupFor('EA FC 26', { starts_at: '2027-01-09 19:00' });
    const over = cupFor('UFC 5');
    fill(over, 2);
    cups.generateBracket(over.id);
    play(over);
    assert.deepEqual(cups.listTournaments(null).map((cup) => cup.id), [sooner.id, later.id, undated.id, over.id]);
    fill(undated, 2);
    cups.generateBracket(undated.id);
    cups.startMatch(undated.id, ready(undated).id);
    assert.equal(cups.listTournaments(null)[0].id, undated.id);
  });

  test('seats can grow, and shrink down to the ones taken', () => {
    const cup = cupFor('Mortal Kombat 1', { capacity: 2 });
    fill(cup, 2);
    const third = member();
    cups.joinTournament(third.id, cup.id);
    assert.equal(entry(cup, third).status, 'Waitlist');
    cups.updateTournament(cup.id, { capacity: 3 });
    assert.equal(entry(cup, third).status, 'Approved');
    refuses(() => cups.updateTournament(cup.id, { capacity: 2 }), 409, /3 seats are taken/);
    refuses(() => cups.updateTournament(cup.id, { capacity: 9 }), 400, /2 to 8/);
  });
});

describe('teams of two', () => {
  test('a named partner has to say yes before the desk can approve the team', () => {
    const cup = cupFor('WWE 2K26');
    const [a, b] = members(2);
    cups.joinTournament(a.id, cup.id, { partner: `@${b.username.toUpperCase()}` });
    assert.equal(entry(cup, a).partner_status, 'Invited');
    assert.equal(entry(cup, a).complete, false);
    assert.deepEqual(you(cup, b).invitations.map((row) => row.username), [a.username]);
    assert.equal(cups.memberTournamentProfile(b.id).invitations.length, 1);
    refuses(() => cups.approveRegistration(cup.id, entry(cup, a).id, true), 409, /second player/);
    cups.answerInvitation(b.id, cup.id, entry(cup, a).id, true);
    cups.approveRegistration(cup.id, entry(cup, a).id, true);
    assert.equal(you(cup, b).role, 'partner');
    assert.equal(you(cup, b).partner.player.username, a.username);
    assert.equal(cups.joinTournament(b.id, cup.id).already, true);
    assert.equal(listed(cup).entries, 1);
  });

  test('two who enter alone are paired', () => {
    const cup = cupFor('EA FC 26');
    const [a, b, c] = members(3);
    cups.joinTournament(a.id, cup.id);
    cups.joinTournament(b.id, cup.id);
    cups.joinTournament(c.id, cup.id);
    assert.equal(entry(cup, a).partner_username, b.username);
    assert.equal(entry(cup, c).partner_status, 'Looking');
    assert.equal(listed(cup).entries, 2);
  });

  test('inviting each other is a yes', () => {
    const cup = cupFor('EA FC 26');
    const [a, b] = members(2);
    cups.joinTournament(a.id, cup.id, { partner: b.username });
    cups.joinTournament(b.id, cup.id, { partner: a.username });
    assert.equal(entry(cup, a).complete, true);
    assert.equal(listed(cup).entries, 1);
  });

  test('a no frees the captain to choose again, never pairing them with a stranger unasked', () => {
    const cup = cupFor('EA FC 26');
    const [a, b, c] = members(3);
    cups.joinTournament(a.id, cup.id, { partner: b.username });
    cups.answerInvitation(b.id, cup.id, entry(cup, a).id, false);
    cups.joinTournament(c.id, cup.id);
    assert.equal(entry(cup, a).partner_status, 'None');
    assert.equal(you(cup, a).can_choose_partner, true);
    refuses(() => cups.answerInvitation(b.id, cup.id, entry(cup, a).id, true), 409, /no longer open/);
    assert.equal(cups.choosePartner(a.id, cup.id).complete, true);
    assert.equal(you(cup, a).partner.player.username, c.username);
    assert.equal(you(cup, c).partner.player.username, a.username);
    assert.equal(entry(cup, a).id, entry(cup, c).id);
    assert.equal(listed(cup).entries, 1);
  });

  test('joining a team closes your own entry and turns down the rest', () => {
    const cup = cupFor('WWE 2K26');
    const [a, b, c, d] = members(4);
    cups.joinTournament(a.id, cup.id, { partner: d.username });
    cups.joinTournament(b.id, cup.id, { partner: d.username });
    cups.joinTournament(d.id, cup.id, { partner: c.username });
    assert.equal(listed(cup).entries, 3);
    cups.answerInvitation(d.id, cup.id, entry(cup, a).id, true);
    assert.equal(entry(cup, b).partner_status, 'None');
    assert.equal(you(cup, c).invitations.length, 0);
    assert.equal(listed(cup).entries, 2);
    refuses(() => cups.choosePartner(b.id, cup.id, { partner: d.username }), 409, /already on a team/);
  });

  test('nobody can be a partner by mistake', () => {
    const cup = cupFor('WWE 2K26');
    const a = member();
    const staff = `desk_${n}`;
    addMember(staff, 'staff');
    refuses(() => cups.joinTournament(a.id, cup.id, { partner: a.username }), 400, /someone else/);
    refuses(() => cups.joinTournament(a.id, cup.id, { partner: 'nobody_here' }), 404, /No member/);
    refuses(() => cups.joinTournament(a.id, cup.id, { partner: staff }), 404, /No member/);
    assert.equal(listed(cup).entries, 0);
  });

  test('when the second player leaves, the team stays but has to be confirmed again', () => {
    const cup = cupFor('WWE 2K26');
    const [[a, b]] = fill(cup, 1);
    cups.withdrawRegistration(b.id, cup.id);
    assert.equal(entry(cup, a).status, 'Pending');
    assert.equal(entry(cup, a).complete, false);
    assert.equal(you(cup, b).can_register, true);
    const c = member();
    cups.setPartner(cup.id, entry(cup, a).id, c.username);
    assert.equal(entry(cup, a).partner_username, c.username);
  });

  test('when the captain leaves, the team is out and the partner can enter again', () => {
    const cup = cupFor('WWE 2K26');
    const [[a, b]] = fill(cup, 1);
    cups.withdrawRegistration(a.id, cup.id);
    assert.equal(listed(cup).entries, 0);
    assert.equal(cups.joinTournament(b.id, cup.id).already, false);
    assert.equal(cups.joinTournament(a.id, cup.id).already, false);
    assert.equal(listed(cup).entries, 1);
  });

  test('a team on the waitlist takes the seat its new player gave up', () => {
    const cup = cupFor('WWE 2K26', { capacity: 2 });
    fill(cup, 1);
    const [a, b] = members(2);
    cups.joinTournament(a.id, cup.id);
    cups.joinTournament(b.id, cup.id, { partner: a.username });
    assert.equal(entry(cup, b).status, 'Waitlist');
    cups.answerInvitation(a.id, cup.id, entry(cup, b).id, true);
    assert.equal(entry(cup, b).status, 'Pending');
    assert.equal(listed(cup).entries, 2);
  });
});

describe('seats, waitlist and check-in', () => {
  test('a freed seat goes to the first in line', () => {
    const cup = cupFor('Mortal Kombat 1', { capacity: 2 });
    const [[a]] = fill(cup, 2);
    const [c, d] = members(2);
    cups.joinTournament(c.id, cup.id);
    cups.joinTournament(d.id, cup.id);
    assert.equal(you(cup, d).waitlist_position, 2);
    cups.withdrawRegistration(a.id, cup.id);
    assert.equal(entry(cup, c).status, 'Approved');
    assert.equal(you(cup, d).waitlist_position, 1);
    refuses(() => cups.approveRegistration(cup.id, entry(cup, d).id, true), 409, /Every seat/);
  });

  test('someone the desk turned away cannot come back', () => {
    const cup = cupFor('Mortal Kombat 1');
    const a = member();
    cups.joinTournament(a.id, cup.id);
    cups.approveRegistration(cup.id, entry(cup, a).id, false);
    refuses(() => cups.joinTournament(a.id, cup.id), 409, /closed by the desk/);
    refuses(() => cups.approveRegistration(cup.id, entry(cup, a).id, false), 409, /already closed/);
  });

  test('check-in runs on the day, until 15 minutes before the start, one player at a time', () => {
    const cup = cupFor('WWE 2K26', { starts_at: '2027-01-09 19:00' });
    const [[a, b]] = fill(cup, 1);
    refuses(() => cups.checkIn(a.id, cup.id), 409, /day of the cup/);
    at('2027-01-09 18:44');
    cups.checkIn(a.id, cup.id);
    assert.equal(entry(cup, a).checked_in, false);
    assert.equal(entry(cup, a).half_checked_in, true);
    assert.equal(you(cup, b).can_check_in, true);
    at('2027-01-09 18:45');
    refuses(() => cups.checkIn(b.id, cup.id), 409, /Check-in has closed/);
    cups.deskCheckIn(cup.id, entry(cup, a).id, true);
    assert.equal(entry(cup, a).checked_in, true);
  });

  test('unclaimed seats go to the waitlist', () => {
    const cup = cupFor('Mortal Kombat 1', { capacity: 2 });
    const [[a], [b]] = fill(cup, 2);
    const c = member();
    cups.joinTournament(c.id, cup.id);
    cups.checkIn(a.id, cup.id);
    cups.releaseUnclaimed(cup.id);
    assert.equal(entry(cup, b).status, 'NoShow');
    assert.equal(entry(cup, c).status, 'Approved');
  });
});

describe('the bracket', () => {
  test('every size plays through to one champion, in 1v1 and 2v2', () => {
    for (const game of ['Mortal Kombat 1', 'WWE 2K26']) {
      for (let count = 2; count <= 8; count += 1) {
        const cup = cupFor(game, { capacity: 8, starts_at: '2027-01-09 19:00' });
        const sides = fill(cup, count);
        assert.equal(cups.generateBracket(cup.id).matches, count - 1);
        const slots = desk(cup).matches.filter((match) => match.status === 'Scheduled').map((match) => match.scheduled_at);
        assert.equal(slots[0], '2027-01-09 19:00');
        assert.equal(new Set(slots).size, count - 1);
        let played = 0;
        while (ready(cup)) {
          play(cup);
          played += 1;
        }
        assert.equal(played, count - 1);
        const done = view(cup);
        assert.equal(done.status, 'Completed');
        // The top seed always won here.
        assert.equal(done.champion.username, sides[0][0].username);
        assert.equal(done.champion.partner?.username, sides[0][1]?.username);
        const results = db.prepare('SELECT * FROM tournament_results WHERE tournament_id = ?').all(cup.id);
        assert.equal(results.length, count * cup.team_size);
        assert.equal(results.filter((row) => row.champion).length, cup.team_size);
        assert.equal(results.filter((row) => row.placement === 2).length, cup.team_size);
        // A pass to the next round is not a win.
        assert.equal(results.reduce((sum, row) => sum + row.wins, 0), (count - 1) * cup.team_size);
        for (const player of sides[0]) assert.equal(cups.memberTournamentProfile(player.id).stats.championships, 1);
      }
    }
  });

  test('needs two approved entries, and closes entry for good', () => {
    const cup = cupFor('Mortal Kombat 1');
    fill(cup, 1);
    refuses(() => cups.generateBracket(cup.id), 400, /at least two/);
    fill(cup, 1);
    const late = member();
    cups.joinTournament(late.id, cup.id);
    cups.generateBracket(cup.id);
    assert.equal(entry(cup, late).status, 'Waitlist');
    refuses(() => cups.generateBracket(cup.id), 409, /already set/);
    refuses(() => cups.setTournamentStatus(cup.id, 'Open'), 409, /bracket is set/);
    refuses(() => cups.joinTournament(member().id, cup.id), 409, /closed/);
    refuses(() => cups.approveRegistration(cup.id, entry(cup, late).id, true), 409, /bracket is set/);
    refuses(() => cups.withdrawRegistration(late.id, cup.id), 409, /bracket is set/);
  });

  test('without a date the queue starts now, and moving the date moves the queue', () => {
    at('2027-01-02 18:03');
    const undated = cupFor('Mortal Kombat 1');
    fill(undated, 4);
    cups.generateBracket(undated.id);
    assert.deepEqual(desk(undated).matches.map((match) => match.scheduled_at.slice(11)), ['18:05', '18:25', '18:45']);
    const dated = cupFor('Mortal Kombat 1', { starts_at: '2027-01-09 19:00' });
    fill(dated, 4);
    cups.generateBracket(dated.id);
    cups.updateTournament(dated.id, { starts_at: '2027-01-10 23:30' });
    assert.deepEqual(desk(dated).matches.map((match) => match.scheduled_at), ['2027-01-10 23:30', '2027-01-10 23:50', '2027-01-11 00:10']);
  });

  test('one PS5: one live match across every cup', () => {
    const one = cupFor('Mortal Kombat 1');
    const two = cupFor('WWE 2K26');
    for (const cup of [one, two]) {
      fill(cup, 2);
      cups.generateBracket(cup.id);
    }
    cups.startMatch(one.id, ready(one).id);
    refuses(() => cups.startMatch(two.id, ready(two).id), 409, /already running/);
    refuses(() => cups.updateTournament(one.id, { enabled: false }), 409, /being played/);
    play(one);
    cups.startMatch(two.id, ready(two).id);
  });

  test('a result needs two different whole scores', () => {
    const cup = cupFor('Mortal Kombat 1');
    fill(cup, 2);
    cups.generateBracket(cup.id);
    const match = ready(cup);
    refuses(() => cups.recordResult(cup.id, match.id, { score1: 1, score2: 1 }), 400, /level/);
    for (const scores of [{}, { score1: '', score2: 2 }, { score1: -1, score2: 2 }, { score1: 1.5, score2: 2 }]) {
      refuses(() => cups.recordResult(cup.id, match.id, scores), 400, /between 0 and 99/);
    }
    cups.recordResult(cup.id, match.id, { score1: 0, score2: 3 });
    assert.equal(view(cup).status, 'Completed');
    refuses(() => cups.recordResult(cup.id, match.id, { score1: 3, score2: 0 }), 409, /already finished/);
  });

  test('a wrong result can be taken back until the winner plays on', () => {
    const cup = cupFor('Mortal Kombat 1');
    const sides = fill(cup, 4);
    cups.generateBracket(cup.id);
    const [first, second, last] = desk(cup).matches;
    play(cup, first, [2, 0]);
    cups.undoResult(cup.id, first.id);
    assert.equal(desk(cup).status, 'Closed');
    assert.equal(desk(cup).matches[2].player1_registration_id, null);
    play(cup, desk(cup).matches[0], [0, 2]);
    play(cup, second, [2, 0]);
    play(cup, desk(cup).matches[2], [2, 0]);
    refuses(() => cups.undoResult(cup.id, first.id), 409, /later match/);
    const wrong = view(cup).champion.username;
    cups.undoResult(cup.id, last.id);
    assert.equal(view(cup).champion, null);
    assert.equal(cups.hallOfFame().some((row) => row.id === cup.id), false);
    play(cup, desk(cup).matches[2], [0, 2]);
    assert.notEqual(view(cup).champion.username, wrong);
    const winner = sides.flat().find((player) => player.username === view(cup).champion.username);
    const loser = sides.flat().find((player) => player.username === wrong);
    assert.equal(cups.memberTournamentProfile(winner.id).stats.championships, 1);
    assert.equal(cups.memberTournamentProfile(loser.id).stats.championships, 0);
    // Points for playing are paid once, however often the final is replayed.
    for (const player of [winner, loser]) {
      assert.equal(db.prepare('SELECT loyalty_points AS p FROM users WHERE id = ?').get(player.id).p, 25);
    }
    const told = db.prepare("SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND template = 'tournament_champion' AND status = 'Queued'");
    assert.equal(told.get(loser.id).n, 0);
    assert.equal(told.get(winner.id).n, 1);
  });

  test('an absent side gives their opponent a walkover, now or once there is one', () => {
    const cup = cupFor('WWE 2K26', { capacity: 4 });
    const [[a], , , [d]] = fill(cup, 4);
    cups.generateBracket(cup.id);
    // 1 meets 4: seed 4 is not here, so seed 1 is in the final.
    cups.declareNoShow(cup.id, entry(cup, d).id);
    assert.equal(desk(cup).matches[0].walkover, true);
    assert.equal(desk(cup).matches[2].player1_registration_id, entry(cup, a).id);
    // Then seed 1 leaves before the other semi is played: its winner takes the cup.
    cups.declareNoShow(cup.id, entry(cup, a).id);
    assert.equal(view(cup).status, 'Live');
    play(cup);
    assert.equal(view(cup).status, 'Completed');
    refuses(() => cups.declareNoShow(cup.id, entry(cup, a).id), 409, /finished/);
    assert.equal(db.prepare('SELECT loyalty_points AS p FROM users WHERE id = ?').get(d.id).p, 0);
  });

  test('someone out of the cup cannot be marked absent, or replaced', () => {
    const cup = cupFor('Mortal Kombat 1');
    const [, , , [d]] = fill(cup, 4);
    cups.generateBracket(cup.id);
    play(cup);
    refuses(() => cups.declareNoShow(cup.id, entry(cup, d).id), 409, /already out/);
    refuses(() => cups.replaceWithWaitlist(cup.id, entry(cup, d).id), 409, /already played/);
  });

  test('a waiting entry can step in before the first match, and only a complete one', () => {
    const cup = cupFor('WWE 2K26', { capacity: 3 });
    const [[a]] = fill(cup, 3);
    const [solo, e, f] = members(3);
    cups.joinTournament(solo.id, cup.id);
    cups.joinTournament(e.id, cup.id, { partner: f.username });
    cups.answerInvitation(f.id, cup.id, entry(cup, e).id, true);
    cups.generateBracket(cup.id);
    // Seed 1 had a pass to the final; the replacement takes over that place.
    cups.replaceWithWaitlist(cup.id, entry(cup, a).id);
    assert.equal(entry(cup, e).status, 'Approved');
    assert.equal(entry(cup, e).seed, 1);
    refuses(() => cups.replaceWithWaitlist(cup.id, entry(cup, e).id), 409, /ready to play/);
    while (ready(cup)) play(cup);
    assert.equal(view(cup).champion.username, e.username);
    assert.equal(cups.memberTournamentProfile(a.id).stats.joined, 0);
  });

  test('any mix of results, absences and corrections still ends with one champion', () => {
    // A fixed sequence of "random" numbers, so a failure can be repeated.
    let state = 7;
    const random = (below) => {
      state = (state * 1103515245 + 12345) % 2147483648;
      return Math.floor((state / 2147483648) * below);
    };
    for (let round = 0; round < 60; round += 1) {
      const cup = cupFor(round % 2 ? 'EA FC 26' : 'Mortal Kombat 1', { capacity: 8 });
      fill(cup, 2 + random(7));
      cups.generateBracket(cup.id);
      let steps = 0;
      while (view(cup).status !== 'Completed') {
        steps += 1;
        assert.ok(steps < 200, 'the cup got stuck');
        const state = desk(cup);
        const undoable = state.matches.filter((match) => match.can_undo);
        const playing = state.registrations.filter((row) => row.playing && row.status === 'Approved');
        const roll = random(10);
        if (roll === 0 && undoable.length) cups.undoResult(cup.id, undoable[random(undoable.length)].id);
        else if (roll === 1 && playing.length) cups.declareNoShow(cup.id, playing[random(playing.length)].id);
        else if (ready(cup)) play(cup, ready(cup), random(2) ? [2, 1] : [0, 2]);
      }
      const { matches } = desk(cup);
      assert.equal(matches.every((match) => ['Completed', 'Bye'].includes(match.status) && match.winner_registration_id), true);
      const results = db.prepare('SELECT * FROM tournament_results WHERE tournament_id = ?').all(cup.id);
      assert.equal(results.filter((row) => row.champion).length, cup.team_size);
      const paid = db.prepare(`
        SELECT MAX(n) AS most FROM (SELECT COUNT(*) AS n FROM loyalty_transactions WHERE type = 'tournament' GROUP BY user_id)
      `).get().most;
      assert.equal(paid, 1);
    }
  });
});
