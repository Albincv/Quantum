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
const draw = async (cupId) => {
  await cups.drawBracket(cupId);
  await cups.showBracket(cupId);
};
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
    // Three hours: 6 pm to 9 pm.
    assert.deepEqual(await openHours(), [16, 17, 21, 22, 23]);
    assert.deepEqual(await openHours(DAY, 120), [16, 21, 22]);
    assert.equal((await openHours('2027-03-07')).length, 8);
    const taken = await slotAt('19:00');
    assert.deepEqual([taken.reason, taken.cup], ['Reserved', { id: cup.id, title: 'MK1 Cup' }]);
    assert.equal((await slotAt('17:00')).free_after, 0, 'no free hour runs into the cup');
    assert.equal((await slotAt('17:00')).cup, null);
  });

  test('it is three hours for a small cup too, and VR waits as well', async () => {
    const cup = await cupAt(`${DAY} 18:00`, { capacity: 2 });
    assert.deepEqual(await openHours(), [16, 17, 21, 22, 23]);
    assert.deepEqual([(await desk(cup)).room.from, (await desk(cup)).room.until], ['18:00', '21:00']);
    const vr = (await availability({ date: DAY, hardwareId: 'vr', durationMinutes: 20 })).slots.filter((slot) => !slot.open);
    assert.deepEqual([vr.length, vr[0].time, vr.at(-1).time], [9, '18:00', '20:40']);
  });

  test('a cup that runs to closing, or starts before opening, holds what falls inside the evening', async () => {
    const late = await cupAt(`${DAY} 22:00`);
    assert.deepEqual(await openHours(), [16, 17, 18, 19, 20, 21]);
    assert.equal((await desk(late)).room.until, '00:00');
    await cups.updateTournament(late.id, { starts_at: `${DAY} 14:30` });
    assert.deepEqual(await openHours(), [18, 19, 20, 21, 22, 23]);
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
  test('the draw leaves the three hours as they are, and the end gives the room back', async () => {
    const cup = await cupAt(`${DAY} 18:00`);
    await enter(cup, 3);
    assert.deepEqual(await openHours(), [16, 17, 21, 22, 23]);
    await draw(cup.id);
    assert.deepEqual(await openHours(), [16, 17, 21, 22, 23]);
    assert.deepEqual([(await desk(cup)).room.from, (await desk(cup)).room.until], ['18:00', '21:00']);

    at(`${DAY} 18:05`);
    const play = async () => {
      const match = (await matchesOf(cup)).find((row) => row.status === 'Scheduled' && row.player1_registration_id && row.player2_registration_id);
      await cups.startMatch(cup.id, match.id);
      return async () => await cups.recordResult(cup.id, match.id, { score1: 2, score2: 0 });
    };
    const first = await play();
    await refreshStations();
    assert.equal((await db.prepare("SELECT status FROM stations WHERE hardware_type LIKE 'PS5%'").get()).status, 'In-Session');
    at(`${DAY} 20:25`);
    // Running late: the match on now and the final still need 40 minutes.
    assert.deepEqual(await openHours(), [22, 23]);
    await first();
    const final = await play();
    assert.deepEqual((await openTonight()).slots, ['21:00', '22:00', '23:00'], 'the final fits in the three hours');
    at(`${DAY} 20:10`);
    await final();
    assert.deepEqual(await openHours(), [20, 21, 22, 23], 'over: the hour it is can be sold');
    await refreshStations();
    assert.equal((await db.prepare("SELECT status FROM stations WHERE hardware_type LIKE 'PS5%'").get()).status, 'Available');
  });

  test('a cup drawn without a date has the room from now', async () => {
    const cup = await cupAt('');
    await enter(cup, 4);
    at(`${DAY} 17:00`);
    await draw(cup.id);
    assert.equal((await desk(cup)).room.from, '17:00');
    assert.deepEqual(await openHours(), [20, 21, 22, 23]);
  });

  test('a draft asks for no hours of its own: only the date does', async () => {
    const undated = await cupAt('');
    await enter(undated, 4);
    at(`${DAY} 16:00`);
    await cups.drawBracket(undated.id);
    assert.equal((await openHours()).length, 8);
    assert.equal((await desk(undated)).room, null);
    at(`${DAY} 17:02`);
    await cups.showBracket(undated.id);
    assert.equal((await desk(undated)).room.from, '17:05', 'it starts when it is shown, not when it was drawn');
    assert.deepEqual(await openHours(), [21, 22, 23]);
  });

  test('a cup drawn after its start keeps the hours it was given', async () => {
    const cup = await cupAt(`${DAY} 18:00`);
    await enter(cup, 4);
    await book('21:00');
    at(`${DAY} 18:25`);
    await draw(cup.id);
    assert.deepEqual((await desk(cup)).room, { from: '18:00', until: '21:00', clashes: [] });
  });
});

describe('a date only goes where the room is free', () => {
  test("a member's booking comes first, and the desk is told whose it is", async () => {
    const booking = await book('19:00', 2);
    await refuses(cupAt(`${DAY} 18:00`), 409, new RegExp(`6 Mar from 6 pm to 9 pm, but ${booking.customer_name} \\(${booking.booking_reference}\\) has it from 7 pm to 9 pm`));
    assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM tournaments WHERE status = 'Open'").get()).n, 0, 'nothing is left half made');

    const cup = await cupAt('');
    await refuses(cups.updateTournament(cup.id, { starts_at: `${DAY} 18:00` }), 409, /Choose another time/);
    assert.equal((await desk(cup)).starts_at, null);
    await cups.updateTournament(cup.id, { starts_at: `${DAY} 16:00` });
    assert.equal((await desk(cup)).room.until, '19:00');

    await setBookingStatus(booking.id, 'Cancelled');
    await cups.updateTournament(cup.id, { starts_at: `${DAY} 18:00` });
    assert.deepEqual(await openHours(), [16, 17, 21, 22, 23]);
  });

  test('two cups never share the room, and a change that asks for no more of it goes through', async () => {
    const small = await cupAt(`${DAY} 18:00`, { title: 'Small Cup', capacity: 4 });
    await refuses(cupAt(`${DAY} 19:00`), 409, /but Small Cup has it from 6 pm to 9 pm/);
    const off = await cupAt(`${DAY} 19:00`, { enabled: false });
    await refuses(cups.updateTournament(off.id, { enabled: true }), 409, /Small Cup/);
    await cups.updateTournament(small.id, { title: 'Little Cup', capacity: 8 });
    assert.deepEqual([(await desk(small)).title, (await desk(small)).room.until], ['Little Cup', '21:00']);
  });

  test('a clash that is there already shows on the desk', async () => {
    const cup = await cupAt('');
    await enter(cup, 4);
    const booking = await book('18:00');
    at(`${DAY} 17:15`);
    await draw(cup.id);
    assert.deepEqual((await desk(cup)).room, {
      from: '17:15', until: '21:00',
      clashes: [{ name: booking.customer_name, reference: booking.booking_reference, from: '6 pm', until: '7 pm' }]
    });
  });
});

describe('an hour can be booked until a quarter past', () => {
  test('then the next hour is the first on offer, on the booking page and the home page', async () => {
    at(`${DAY} 17:14`);
    assert.equal((await openHours())[0], 17);
    assert.equal((await openTonight()).slots[0], '17:00');
    at(`${DAY} 17:15`);
    assert.equal((await openHours())[0], 18);
    assert.equal((await openHours(DAY, 180))[0], 18, 'a long session starts no earlier');
    assert.equal((await openTonight()).slots[0], '18:00');
    assert.equal((await openHours('2027-03-07'))[0], 16, 'other days are untouched');
    at(`${DAY} 23:15`);
    assert.deepEqual((await openTonight()).slots, []);
  });

  test('a page left open since then is refused, and so is a move', async () => {
    const later = await book('21:00');
    at(`${DAY} 17:14`);
    await setBookingStatus((await book('17:00')).id, 'Cancelled');
    at(`${DAY} 17:15`);
    await refuses(book('17:00', 2), 409, /^5 pm has already started\. Pick a later time\.$/);
    await refuses(rescheduleBooking(later.user_id, later.id, { booking_date: DAY, start_time: '17:00' }), 409, /5 pm has already started/);
    assert.equal((await book('18:00')).start_time, '18:00');
  });

  test('the desk can still book the hour that is on, for a guest who walks in', async () => {
    at(`${DAY} 17:40`);
    const guest = await member();
    const now = { player_count: 2, booking_date: DAY, start_time: '17:00', duration_minutes: 60 };
    // What a request says about itself changes nothing.
    await refuses(createBooking(guest, { ...now, channel: 'lounge', running: true }), 409, /already started/);
    assert.equal((await createBooking(guest, now, { running: true })).start_time, '17:00');
    await refuses(createBooking(guest, { ...now, start_time: '16:00' }, { running: true }), 400, /already ended/);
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
