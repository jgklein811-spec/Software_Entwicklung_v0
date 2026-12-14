// Booking rules: double booking, overlapping times, opening hours, input checks, idempotency.

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, booking, uniquePhone } from './helpers.js';

const tableIds = (r) => r.body.tables.map((t) => t.id);

describe('No double booking', () => {
  let srv;
  before(async () => { srv = await startServer(); });
  after(() => srv.close());

  it('25 guests clicking "Reserve" for the same table at the same moment: exactly one wins', async () => {
    const attempts = Array.from({ length: 25 }, (_, i) =>
      srv.post('/api/reservations', booking({ date: '2026-12-12', tableId: 'T4', name: `Racer ${i}`, phone: uniquePhone() })));
    const results = await Promise.all(attempts);
    const created = results.filter((r) => r.status === 201);
    const taken = results.filter((r) => r.status === 409 && r.body.error.code === 'TABLE_TAKEN');
    assert.equal(created.length, 1);
    assert.equal(taken.length, 24);
    // the losers immediately get the tables that are still free
    assert.ok(taken.every((r) => !r.body.error.tables.some((t) => t.id === 'T4')));
    assert.deepEqual(srv.app.domain.findConflicts(), []);
  });

  it('a reservation blocks the table for its whole duration (90 min), not only the start time', async () => {
    const r = await srv.post('/api/reservations', booking({ date: '2026-12-13', tableId: 'T3', phone: uniquePhone() }));
    assert.equal(r.status, 201);
    for (const time of ['18:00', '18:30', '19:00', '19:30', '20:00']) {
      const a = await srv.get(`/api/availability?date=2026-12-13&time=${time}&guests=4`);
      assert.ok(!tableIds(a).includes('T3'), `T3 must be blocked at ${time}`);
    }
    // Boundary values: 17:30 is exactly 90 min before and 20:30 exactly 90 min after – both free
    const at1730 = await srv.get('/api/availability?date=2026-12-13&time=17:30&guests=4');
    assert.ok(tableIds(at1730).includes('T3'), 'T3 is free at 17:30 (exactly 90 min before)');
    const at2030 = await srv.get('/api/availability?date=2026-12-13&time=20:30&guests=4');
    assert.ok(tableIds(at2030).includes('T3'), 'T3 is free again at 20:30');
  });
});

describe('Opening hours and time rules', () => {
  let srv;
  before(async () => { srv = await startServer({ now: '2026-12-05T16:00' }); }); // Saturday 16:00
  after(() => srv.close());

  const reason = async (q) => (await srv.get('/api/availability?' + q)).body.error.reason;

  it('lists only bookable start times (reservation must end before closing)', async () => {
    const sat = await srv.get('/api/day?date=2026-12-12');
    assert.deepEqual(sat.body.slots, ['12:00', '12:30', '13:00', '13:30', '17:30', '18:00', '18:30', '19:00', '19:30', '20:00', '20:30', '21:00', '21:30', '22:00']);
    // Monday is open in the evening (17:30–23:00): last start 21:30 = closing minus 90 min
    const mon = await srv.get('/api/day?date=2026-12-07');
    assert.equal(mon.body.slots[0], '17:30');
    assert.equal(mon.body.slots.at(-1), '21:30');
    // Wednesday is open all day (00:00–24:00): 46 start times from 00:00 to 22:30
    const wed = await srv.get('/api/day?date=2026-12-09');
    assert.equal(wed.body.slots.length, 46);
    assert.equal(wed.body.slots[0], '00:00');
    assert.equal(wed.body.slots.at(-1), '22:30');
    // Holidays stay closed
    const xmas = await srv.get('/api/day?date=2026-12-24');
    assert.equal(xmas.body.status, 'CLOSED');
  });

  it('today: past and too-short-notice times are not offered', async () => {
    const today = await srv.get('/api/day?date=2026-12-05');
    assert.equal(today.body.slots[0], '17:30'); // 16:00 now + 30 min lead time
    assert.equal(await reason('date=2026-12-05&time=12:00&guests=2'), 'TOO_SOON');
  });

  it('rejects past dates, closed days, holidays, too far ahead and odd times', async () => {
    assert.equal(await reason('date=2026-12-04&time=19:00&guests=2'), 'PAST');
    assert.equal(await reason('date=2026-12-24&time=19:00&guests=2'), 'CLOSED');
    assert.equal(await reason('date=2026-12-25&time=19:00&guests=2'), 'CLOSED');
    assert.equal(await reason('date=2027-03-01&time=19:00&guests=2'), 'BEYOND_HORIZON');
    assert.equal(await reason('date=2026-12-12&time=19:15&guests=2'), 'INVALID_TIME');
    assert.equal(await reason('date=2026-12-12&time=23:00&guests=2'), 'INVALID_TIME');
  });

  it('also enforces these rules when booking directly (not only when searching)', async () => {
    const res = await srv.post('/api/reservations', booking({ date: '2026-12-24', phone: uniquePhone() }));
    assert.equal(res.status, 422);
    assert.equal(res.body.error.reason, 'CLOSED');
  });

  it('rejects impossible dates', async () => {
    const res = await srv.get('/api/availability?date=2026-02-30&time=19:00&guests=2');
    assert.equal(res.status, 400);
    assert.equal(res.body.error.fields.date, 'INVALID_DATE');
  });
});

describe('Input validation', () => {
  let srv;
  before(async () => { srv = await startServer(); });
  after(() => srv.close());

  const fieldError = async (overrides) => {
    const res = await srv.post('/api/reservations', booking({ phone: uniquePhone(), ...overrides }));
    assert.equal(res.status, 400, JSON.stringify(res.body));
    return res.body.error.fields;
  };

  it('checks guests and table size', async () => {
    assert.equal((await fieldError({ guests: 0 })).guests, 'INVALID_GUESTS');
    assert.equal((await fieldError({ guests: 9 })).guests, 'INVALID_GUESTS');
    assert.equal((await fieldError({ guests: '4' })).guests, 'INVALID_GUESTS');
    assert.equal((await fieldError({ tableId: 'T1' })).tableId, 'TABLE_NOT_SUITABLE'); // 2 seats for 4 guests
    assert.equal((await fieldError({ guests: 2, tableId: 'T7' })).tableId, 'TABLE_NOT_SUITABLE'); // 8-seater for 2
    assert.equal((await fieldError({ tableId: 'T99' })).tableId, 'INVALID_TABLE');
  });

  it('checks name, phone, allergens, consent and notes', async () => {
    assert.equal((await fieldError({ name: '' })).name, 'NAME_REQUIRED');
    assert.equal((await fieldError({ name: '1234' })).name, 'NAME_INVALID');
    assert.equal((await fieldError({ name: 'x'.repeat(81) })).name, 'NAME_LENGTH');
    assert.equal((await fieldError({ phone: '' })).phone, 'PHONE_REQUIRED');
    assert.equal((await fieldError({ phone: '12345' })).phone, 'INVALID_PHONE');
    assert.equal((await fieldError({ phone: 'call me' })).phone, 'INVALID_PHONE');
    assert.equal((await fieldError({ allergens: ['milk', 'bananas'] })).allergens, 'INVALID_ALLERGEN');
    assert.equal((await fieldError({ allergens: ['milk'] })).allergenConsent, 'CONSENT_REQUIRED');
    assert.equal((await fieldError({ notes: 'x'.repeat(501) })).notes, 'NOTES_TOO_LONG');
  });

  it('checks preorders and always uses the menu prices from the server', async () => {
    assert.equal((await fieldError({ preorder: [{ itemId: 'caviar', qty: 1 }] })).preorder, 'INVALID_ITEM');
    assert.equal((await fieldError({ preorder: [{ itemId: 'tiramisu', qty: 0 }] })).preorder, 'INVALID_QTY');
    assert.equal((await fieldError({ preorder: [{ itemId: 'tiramisu', qty: 21 }] })).preorder, 'INVALID_QTY');
    assert.equal((await fieldError({ preorder: [{ itemId: 'tiramisu', qty: 15 }, { itemId: 'tiramisu', qty: 15 }] })).preorder, 'INVALID_QTY');

    const ok = await srv.post('/api/reservations', booking({
      tableId: 'T3', phone: uniquePhone(), allergens: ['milk'], allergenConsent: true,
      preorder: [{ itemId: 'carbonara', qty: 2, priceCents: 1 }, { itemId: 'water', qty: 1 }]
    }));
    assert.equal(ok.status, 201);
    assert.equal(ok.body.reservation.preorder.totalCents, 2 * 1390 + 590); // the fake price is ignored
    assert.deepEqual(ok.body.reservation.allergens, ['milk']);
  });

  it('stores names as text (no HTML is interpreted) and strips control characters', async () => {
    const res = await srv.post('/api/reservations', booking({ tableId: 'T5', phone: uniquePhone(), name: '<img src=x onerror=alert(1)>‮ Ann' }));
    assert.equal(res.status, 201);
    assert.equal(res.body.reservation.name, '<img src=x onerror=alert(1)> Ann');
  });

  it('limits reservations per phone number and day', async () => {
    const phone = uniquePhone();
    assert.equal((await srv.post('/api/reservations', booking({ date: '2026-12-13', tableId: 'T1', guests: 2, phone }))).status, 201);
    assert.equal((await srv.post('/api/reservations', booking({ date: '2026-12-13', tableId: 'T2', guests: 2, phone }))).status, 201);
    const third = await srv.post('/api/reservations', booking({ date: '2026-12-13', tableId: 'T3', guests: 2, phone }));
    assert.equal(third.status, 409);
    assert.equal(third.body.error.code, 'PHONE_LIMIT');
  });
});

describe('Double submit protection (idempotency key)', () => {
  let srv;
  before(async () => { srv = await startServer(); });
  after(() => srv.close());

  it('the same request sent twice creates only one reservation', async () => {
    const body = booking({ phone: uniquePhone(), idempotencyKey: 'key-0000-0001' });
    const [first, second] = await Promise.all([srv.post('/api/reservations', body), srv.post('/api/reservations', body)]);
    const statuses = [first.status, second.status].sort();
    assert.deepEqual(statuses, [200, 201]);
    assert.equal(first.body.reservation.id, second.body.reservation.id);
    assert.equal(srv.app.store.data.reservations.length, 1);
  });

  it('the same key with different data is refused', async () => {
    const res = await srv.post('/api/reservations', booking({ tableId: 'T3', phone: uniquePhone(), idempotencyKey: 'key-0000-0001' }));
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'IDEMPOTENCY_CONFLICT');
  });
});
