const { test, describe, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const { db, addMember } = require('./setup');
const { availability, createBooking, rescheduleBooking, setBookingStatus, refreshStations, openTonight, joinWaitlist } = require('../db');
const cups = require('../tournaments');

const DAY = '2027-03-06';

/** Sets the clock, in the venue's time. */
function at(stamp) {
  mock.timers.reset();
  mock.timers.enable({ apis: ['Date'], now: new Date(`${stamp.replace(' ', 'T')}:00+05:30`) });
}

let n = 0;
async function member() {
  n += 1;
  const id = await addMember(`guest_${n}`);
  await db.prepare('UPDATE users SET phone = ? WHERE id = ?').run(`+9190000${20000 + n}`, id);
  return await db.prepare('SELECT * FROM users WHERE id = ?').get(id);
}
const cupAt = async (starts_at, extra = {}) => await cups.createTournament({
  title: 'MK1 Cup', game: 'Mortal Kombat 1', prize: 'A trophy', entry_fee: 100, capacity: 8, starts_at, ...extra
});
const book = async (start_time, hours = 1, day = DAY) => await createBooking(await member(), {
  player_count: 2, booking_date: day, start_time, duration_minutes: hours * 60
});
/** The start times of an hour's session that are open, by their hour. */
const openHours = async (day = DAY, minutes = 60) => (await availability({ date: day, hardwareId: 'ps5', durationMinutes: minutes }))
  .slots.filter((slot) => slot.open).map((slot) => Number(slot.time.slice(0, 2)));
const slotAt = async (time, day = DAY) => (await availability({ date: day, hardwareId: 'ps5', durationMinutes: 60 }))
  .slots.find((slot) => slot.time === time);
const desk = async (cup) => (await cups.adminSnapshot()).tournaments.find((row) => row.id === cup.id);
const matchesOf = async (cup) => (await cups.adminSnapshot()).matches.filter((row) => row.tournament_id === cup.id);
const refuses = async (work, status, words) => assert.rejects(work, (error) => {
  assert.equal(error.status, status, error.message);
  assert.match(error.message, words);
  return true;
});
async function enter(cup, count) {
  for (let i = 0; i < count; i += 1) {
    const player = await member();
    await cups.joinTournament(player.id, cup.id);
    const entry = (await cups.adminSnapshot()).registrations.find((row) => row.tournament_id === cup.id && row.username === player.username);
    await cups.approveRegistration(cup.id, entry.id, true);
  }
}

beforeEach(async () => {
  at('2027-03-01 12:00');
  await db.exec("UPDATE tournament_matches SET status = 'Scheduled' WHERE status = 'Live'");
  await db.exec("UPDATE tournaments SET status = 'Hidden'");
  await db.exec("UPDATE bookings SET status = 'Cancelled'");
  await db.exec("UPDATE waitlist SET status = 'Cancelled'");
  await db.exec('DELETE FROM notifications');
});

describe('a cup has the room while it is played', () => {
  test('its hours close for every session that would run into them, and only that day', async () => {
    assert.deepEqual(await openHours(), [16, 17, 18, 19, 20, 21, 22, 23]);
    const cup = await cupAt(`${DAY} 18:00`);
    // Seven matches of 20 minutes and 10 to spare: 6 pm to 8:30 pm.
    assert.deepEqual(await openHours(), [16, 17, 21, 22, 23]);
    assert.deepEqual(await openHours(DAY, 120), [16, 21, 22]);
    assert.equal((await openHours('2027-03-07')).length, 8);
    const taken = await slotAt('19:00');
    assert.deepEqual([taken.reason, taken.cup], ['Reserved', { id: cup.id, title: 'MK1 Cup' }]);
    assert.equal((await slotAt('17:00')).free_after, 0, 'no free hour runs into the cup');
    assert.equal((await slotAt('17:00')).cup, null);
  });

  test('fewer seats hold it for less time, and VR waits as well', async () => {
    await cupAt(`${DAY} 18:00`, { capacity: 4 });
    assert.deepEqual(await openHours(), [16, 17, 20, 21, 22, 23]);
    const vr = (await availability({ date: DAY, hardwareId: 'vr', durationMinutes: 20 })).slots.filter((slot) => !slot.open);
    assert.deepEqual(vr.map((slot) => slot.time), ['18:00', '18:20', '18:40', '19:00']);
  });

  test('a cup that runs to closing, or starts before opening, holds what falls inside the evening', async () => {
    const late = await cupAt(`${DAY} 22:00`);
    assert.deepEqual(await openHours(), [16, 17, 18, 19, 20, 21]);
    assert.equal((await desk(late)).room.until, '00:00');
    await cups.updateTournament(late.id, { starts_at: `${DAY} 14:30` });
    assert.deepEqual(await openHours(), [17, 18, 19, 20, 21, 22, 23]);
  });

  test('no booking or move gets in, from the site or the desk', async () => {
    await cupAt(`${DAY} 18:00`);
    await refuses(book('18:00'), 409, /kept for MK1 Cup/);
    await refuses(book('16:00', 3), 409, /kept for MK1 Cup/);
    const booking = await book('16:00');
    await refuses(rescheduleBooking(booking.user_id, booking.id, { booking_date: DAY, start_time: '20:00' }), 409, /kept for MK1 Cup/);
    await rescheduleBooking(booking.user_id, booking.id, { booking_date: DAY, start_time: '21:00' });
    await refuses(book('21:00'), 409, /already booked/);
  });

  test('a cup that is off, finished or without a date holds nothing', async () => {
    const cup = await cupAt('');
    assert.equal((await openHours()).length, 8);
    await cups.updateTournament(cup.id, { starts_at: `${DAY} 18:00` });
    assert.equal((await openHours()).length, 5);
    await cups.updateTournament(cup.id, { enabled: false });
    assert.equal((await openHours()).length, 8);
    assert.equal((await desk(cup)).room, null);
    await cups.updateTournament(cup.id, { enabled: true });
    assert.equal((await openHours()).length, 5);
    await cups.updateTournament(cup.id, { starts_at: '' });
    assert.equal((await openHours()).length, 8);
  });
});

describe('from the draw to the final', () => {
  test('the bracket holds only the matches it has, and gives the room back at the end', async () => {
    const cup = await cupAt(`${DAY} 18:00`);
    await enter(cup, 3);
    assert.deepEqual(await openHours(), [16, 17, 21, 22, 23]);
    await cups.generateBracket(cup.id);
    // Two matches, so 50 minutes.
    assert.deepEqual(await openHours(), [16, 17, 19, 20, 21, 22, 23]);
    assert.deepEqual([(await desk(cup)).room.from, (await desk(cup)).room.until], ['18:00', '19:00']);

    at(`${DAY} 18:05`);
    const play = async () => {
      const match = (await matchesOf(cup)).find((row) => row.status === 'Scheduled' && row.player1_registration_id && row.player2_registration_id);
      await cups.startMatch(cup.id, match.id);
      return async () => await cups.recordResult(cup.id, match.id, { score1: 2, score2: 0 });
    };
    const first = await play();
    await refreshStations();
    assert.equal((await db.prepare("SELECT status FROM stations WHERE hardware_type LIKE 'PS5%'").get()).status, 'In-Session');
    at(`${DAY} 18:55`);
    // Running late: the match on now and the final still need 40 minutes.
    assert.ok(!(await openHours()).includes(19));
    await first();
    const final = await play();
    assert.ok(!(await openTonight()).slots.includes('19:00'), 'the final still has 20 minutes and the prize to go');
    await final();
    assert.ok((await openHours()).includes(18), 'over: the rest of the hour can be sold');
    await refreshStations();
    assert.equal((await db.prepare("SELECT status FROM stations WHERE hardware_type LIKE 'PS5%'").get()).status, 'Available');
  });

  test('a cup drawn without a date has the room from now', async () => {
    const cup = await cupAt('');
    await enter(cup, 4);
    at(`${DAY} 17:00`);
    await cups.generateBracket(cup.id);
    assert.deepEqual(await openHours(), [19, 20, 21, 22, 23]);
  });
});

describe('a date only goes where the room is free', () => {
  test("a member's booking comes first, and the desk is told whose it is", async () => {
    const booking = await book('19:00', 2);
    await refuses(cupAt(`${DAY} 18:00`), 409, new RegExp(`6 Mar from 6 pm to 8:30 pm, but ${booking.customer_name} \\(${booking.booking_reference}\\) has it from 7 pm to 9 pm`));
    assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM tournaments WHERE status = 'Open'").get()).n, 0, 'nothing is left half made');

    const cup = await cupAt('');
    await refuses(cups.updateTournament(cup.id, { starts_at: `${DAY} 18:00` }), 409, /Choose another time/);
    assert.equal((await desk(cup)).starts_at, null);
    await cups.updateTournament(cup.id, { starts_at: `${DAY} 16:30` });
    assert.equal((await desk(cup)).room.until, '19:00');

    await setBookingStatus(booking.id, 'Cancelled');
    await cups.updateTournament(cup.id, { starts_at: `${DAY} 18:00` });
    assert.deepEqual(await openHours(), [16, 17, 21, 22, 23]);
  });

  test('two cups never share the room, and more seats have to fit too', async () => {
    const small = await cupAt(`${DAY} 18:00`, { title: 'Small Cup', capacity: 4 });
    await refuses(cupAt(`${DAY} 19:00`), 409, /but Small Cup has it from 6 pm to 7:10 pm/);
    const off = await cupAt(`${DAY} 19:00`, { enabled: false });
    await refuses(cups.updateTournament(off.id, { enabled: true }), 409, /Small Cup/);
    await book('20:00');
    await refuses(cups.updateTournament(small.id, { capacity: 8 }), 409, /has it from 8 pm to 9 pm/);
    // Its name and prize don't ask for the room.
    await cups.updateTournament(small.id, { title: 'Little Cup' });
    assert.equal((await desk(small)).title, 'Little Cup');
  });

  test('a clash that is there already shows on the desk', async () => {
    const cup = await cupAt('');
    await enter(cup, 4);
    const booking = await book('18:00');
    at(`${DAY} 17:15`);
    await cups.generateBracket(cup.id);
    assert.deepEqual((await desk(cup)).room, {
      from: '17:15', until: '19:00',
      clashes: [{ name: booking.customer_name, reference: booking.booking_reference, from: '6 pm', until: '7 pm' }]
    });
  });
});

test('members waiting for that evening hear of it when the cup moves', async () => {
  const cup = await cupAt(`${DAY} 18:00`);
  const waiting = await member();
  await joinWaitlist(waiting, { booking_date: DAY, start_time: '19:00', duration_minutes: 60 });
  const offers = async () => (await db.prepare("SELECT message FROM notifications WHERE template = 'waitlist_opened'").all()).map((row) => row.message);
  await cups.updateTournament(cup.id, { prize: 'A bigger trophy' });
  assert.deepEqual(await offers(), []);
  await cups.updateTournament(cup.id, { starts_at: '2027-03-13 18:00' });
  assert.match((await offers())[0], /opened on 2027-03-06 at 6 pm/);
  assert.equal((await offers()).length, 1);
});
