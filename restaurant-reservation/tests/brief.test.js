// Tests for the requirements in the project brief (functional criterion, the other
// team's functional check, workflow step 3a) and for booking ownership.
// Run all tests with:  npm test

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, booking, uniquePhone } from './helpers.js';

const ID_FORMAT = /^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/;
const tableIds = (r) => r.body.tables.map((t) => t.id);

describe('Functional criterion: save, stop offering the table, unique ID', () => {
  let srv;
  before(async () => { srv = await startServer(); });
  after(() => srv.close());

  it('saves the reservation, no longer offers the table for this slot and shows a unique ID', async () => {
    const before = await srv.get('/api/availability?date=2026-12-06&time=19:00&guests=4');
    assert.equal(before.status, 200);
    assert.ok(tableIds(before).includes('T4'), 'T4 must be free at first');

    const created = await srv.post('/api/reservations', booking());
    assert.equal(created.status, 201);
    const r = created.body.reservation;
    assert.match(r.id, ID_FORMAT);
    assert.equal(r.status, 'booked');
    assert.equal(r.table.id, 'T4');

    const after = await srv.get('/api/availability?date=2026-12-06&time=19:00&guests=4');
    assert.ok(!tableIds(after).includes('T4'), 'T4 must not be offered any more');

    // "saves": the reservation can be read back (and survives a restart, see persistence.test.js)
    const lookup = await srv.post('/api/customer/lookup', { id: r.id, phone: '+49 151 1111111' });
    assert.equal(lookup.status, 200);
    assert.equal(lookup.body.reservation.id, r.id);
  });

  it('works with name and phone only (allergens, notes and preorder are optional)', async () => {
    const res = await srv.post('/api/reservations', booking({ tableId: 'T3', name: 'Min Imal', phone: uniquePhone() }));
    assert.equal(res.status, 201);
    assert.deepEqual(res.body.reservation.allergens, []);
    assert.equal(res.body.reservation.preorder, null);
  });
});

describe("Other team's functional check (T4, four guests, 19:00)", () => {
  let srv;
  before(async () => { srv = await startServer(); });
  after(() => srv.close());

  it('A books T4, waiter confirms table/time/guests, B no longer sees T4, IDs differ', async () => {
    const a = await srv.post('/api/reservations', booking({ name: 'Customer A', phone: '0151 1111111' }));
    assert.equal(a.status, 201);
    const idA = a.body.reservation.id;

    const cookie = await srv.staffCookie();
    const waiter = await srv.get('/api/staff/reservations/' + idA, { Cookie: cookie });
    assert.equal(waiter.status, 200);
    assert.equal(waiter.body.reservation.table.id, 'T4');
    assert.equal(waiter.body.reservation.time, '19:00');
    assert.equal(waiter.body.reservation.guests, 4);

    const searchB = await srv.get('/api/availability?date=2026-12-06&time=19:00&guests=4');
    assert.ok(!tableIds(searchB).includes('T4'));
    assert.ok(searchB.body.tables.length > 0, 'other tables are still free');

    const b = await srv.post('/api/reservations', booking({ tableId: searchB.body.tables[0].id, name: 'Customer B', phone: '0151 2222222' }));
    assert.equal(b.status, 201);
    assert.notEqual(b.body.reservation.id, idA);
  });

  it('the waiter can also find the reservation by the QR link or lower-case ID', async () => {
    const a = await srv.post('/api/reservations', booking({ tableId: 'T5', phone: uniquePhone() }));
    const cookie = await srv.staffCookie();
    const res = await srv.get('/api/staff/reservations/' + a.body.reservation.id.toLowerCase(), { Cookie: cookie });
    assert.equal(res.status, 200);
  });
});

describe('Workflow 3a: no table free -> nearest free times', () => {
  let srv;
  before(async () => { srv = await startServer(); });
  after(() => srv.close());

  it('suggests nearby times that really have a free table', async () => {
    // Fill every table that fits 4 guests at 19:00 on Sunday.
    for (const tableId of ['T3', 'T4', 'T5', 'T6']) {
      const r = await srv.post('/api/reservations', booking({ tableId, phone: uniquePhone() }));
      assert.equal(r.status, 201);
    }
    const res = await srv.get('/api/availability?date=2026-12-06&time=19:00&guests=4');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.tables, []);
    assert.ok(res.body.suggestions.length > 0, 'there must be suggestions');
    for (const sg of res.body.suggestions) {
      const check = await srv.get(`/api/availability?date=${sg.date}&time=${sg.time}&guests=4`);
      assert.ok(check.body.tables.length > 0, `${sg.date} ${sg.time} must really be free`);
    }
    // nearest first: the first suggestion is on the same day
    assert.equal(res.body.suggestions[0].date, '2026-12-06');
  });

  it('suggests other days when the restaurant is closed', async () => {
    const res = await srv.get('/api/availability?date=2026-12-24&time=19:00&guests=2'); // Christmas Eve = closed
    assert.equal(res.status, 422);
    assert.equal(res.body.error.reason, 'CLOSED');
    assert.ok(res.body.error.suggestions.length > 0);
    assert.ok(res.body.error.suggestions.every((s) => s.date > '2026-12-24'));
  });
});

describe('Booking ownership: only ID + matching phone may cancel', () => {
  let srv;
  let id;
  before(async () => {
    srv = await startServer();
    const r = await srv.post('/api/reservations', booking({ phone: '+49 151 1111111' }));
    id = r.body.reservation.id;
  });
  after(() => srv.close());

  it('denies a non-owner: reservation stays booked and the table stays blocked', async () => {
    const res = await srv.post('/api/customer/cancel', { id, phone: '+49 151 2222222' });
    assert.equal(res.status, 404);
    assert.equal(res.body.error.code, 'NO_MATCH');
    const stored = srv.app.store.data.reservations.find((r) => r.id === id);
    assert.equal(stored.status, 'booked');
    const avail = await srv.get('/api/availability?date=2026-12-06&time=19:00&guests=4');
    assert.ok(!tableIds(avail).includes('T4'), 'T4 must still be booked');
  });

  it('gives the same answer for an unknown ID (no hint which IDs exist)', async () => {
    const wrongPhone = await srv.post('/api/customer/lookup', { id, phone: '0170 9999999' });
    const unknownId = await srv.post('/api/customer/lookup', { id: 'ZZZZ-ZZZZ', phone: '+49 151 1111111' });
    assert.equal(wrongPhone.status, unknownId.status);
    assert.deepEqual(wrongPhone.body, unknownId.body);
  });

  it('lets the owner cancel – even with the phone number written differently – and frees the table', async () => {
    const res = await srv.post('/api/customer/cancel', { id: id.toLowerCase().replace('-', ''), phone: '0151 1111111' });
    assert.equal(res.status, 200);
    assert.equal(res.body.reservation.status, 'cancelled');
    const avail = await srv.get('/api/availability?date=2026-12-06&time=19:00&guests=4');
    assert.ok(tableIds(avail).includes('T4'), 'T4 must be available again for the same slot');
  });

  it('cannot cancel twice', async () => {
    const res = await srv.post('/api/customer/cancel', { id, phone: '0151 1111111' });
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'INVALID_STATE');
  });
});

describe('Guessing protection on the ownership check', () => {
  let srv;
  before(async () => { srv = await startServer(); });
  after(() => srv.close());

  it('blocks an ID after 5 wrong phone numbers (also for the right one) for a while', async () => {
    const r = await srv.post('/api/reservations', booking({ phone: '0151 1111111' }));
    const id = r.body.reservation.id;
    for (let i = 0; i < 5; i++) {
      const bad = await srv.post('/api/customer/lookup', { id, phone: `0151 999999${i}` });
      assert.equal(bad.status, 404);
    }
    const blocked = await srv.post('/api/customer/lookup', { id, phone: '0151 1111111' });
    assert.equal(blocked.status, 429);
    assert.equal(blocked.body.error.code, 'RATE_LIMITED');
    assert.ok(Number(blocked.headers.get('retry-after')) > 0);
  });
});
