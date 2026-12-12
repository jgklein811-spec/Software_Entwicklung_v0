// Walk-in guests (no reservation) and the guest QR code the waiter shows after check-in.
// The QR code holds a secret link: guests are logged in to their visit without ID and phone,
// but only while they are checked in.

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, booking } from './helpers.js';

describe('Walk-in guests', () => {
  let srv;
  let cookie;
  const staff = (method, path, body) => (method === 'GET'
    ? srv.get(path, { Cookie: cookie })
    : srv.post(path, body, { Cookie: cookie }));

  before(async () => {
    srv = await startServer({ now: '2026-12-05T18:00' }); // Saturday 18:00, restaurant open
    cookie = await srv.staffCookie();
    // T3 is reserved at 19:00 → not free for a walk-in at 18:00 (90 min would overlap).
    const r = await srv.post('/api/reservations', booking({ date: '2026-12-05', time: '19:00', tableId: 'T3', phone: '0151 4444001' }));
    assert.equal(r.status, 201);
  });
  after(() => srv.close());

  it('only waiters can seat walk-ins or see the walk-in tables', async () => {
    assert.equal((await srv.post('/api/staff/walk-ins', { guests: 2, tableId: 'T1' })).status, 401);
    assert.equal((await srv.get('/api/staff/walk-in-tables?guests=2')).status, 401);
  });

  it('lists only tables that fit the group and are free for the whole duration', async () => {
    const res = await staff('GET', '/api/staff/walk-in-tables?guests=4');
    assert.equal(res.status, 200);
    assert.ok(!res.body.freeIds.includes('T3'), 'T3 has a reservation at 19:00');
    assert.ok(!res.body.freeIds.includes('T1'), 'T1 is too small for 4');
    assert.ok(res.body.freeIds.includes('T4'));
  });

  it('refuses a table that is reserved soon, too small, or unknown', async () => {
    const taken = await staff('POST', '/api/staff/walk-ins', { guests: 4, tableId: 'T3' });
    assert.equal(taken.status, 409);
    assert.equal(taken.body.error.code, 'TABLE_TAKEN');
    const small = await staff('POST', '/api/staff/walk-ins', { guests: 4, tableId: 'T1' });
    assert.equal(small.status, 400);
    assert.equal(small.body.error.fields.tableId, 'TABLE_NOT_SUITABLE');
    const unknown = await staff('POST', '/api/staff/walk-ins', { guests: 2, tableId: 'T99' });
    assert.equal(unknown.status, 400);
  });

  it('seats a walk-in: checked in at once, with a guest link, and the table is blocked', async () => {
    const res = await staff('POST', '/api/staff/walk-ins', { guests: 3, tableId: 'T4', name: 'Family Weber' });
    assert.equal(res.status, 201);
    const r = res.body.reservation;
    assert.equal(r.status, 'checked_in');
    assert.equal(r.walkIn, true);
    assert.equal(r.time, '18:00');
    assert.ok(r.guestToken && r.guestToken.length >= 20);

    // Nobody can book T4 online for 18:30 any more.
    const online = await srv.post('/api/reservations', booking({ date: '2026-12-05', time: '18:30', guests: 3, tableId: 'T4', phone: '0151 4444002' }));
    assert.equal(online.status, 409);
    // …and a second walk-in cannot get it either.
    const again = await staff('POST', '/api/staff/walk-ins', { guests: 2, tableId: 'T4' });
    assert.equal(again.status, 409);
  });

  it('a walk-in without a name is shown as "Walk-in"', async () => {
    const res = await staff('POST', '/api/staff/walk-ins', { guests: 2, tableId: 'T1' });
    assert.equal(res.status, 201);
    assert.equal(res.body.reservation.name, 'Walk-in');
  });

  it('cannot seat walk-ins while the restaurant is closed', async () => {
    srv.setNow('2026-12-05T16:00'); // between lunch and dinner
    const res = await staff('POST', '/api/staff/walk-ins', { guests: 2, tableId: 'T2' });
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'CLOSED_NOW');
    srv.setNow('2026-12-05T18:00');
  });
});

describe('Guest QR code (log in without ID and phone)', () => {
  let srv;
  let cookie;
  let id;
  let token;
  const phone = '0151 5555001';
  const staffPost = (path, body) => srv.post(path, body, { Cookie: cookie });

  before(async () => {
    srv = await startServer({ now: '2026-12-05T17:00' });
    cookie = await srv.staffCookie();
    const r = await srv.post('/api/reservations', booking({ date: '2026-12-05', time: '18:00', tableId: 'T5', phone }));
    assert.equal(r.status, 201);
    id = r.body.reservation.id;
    srv.setNow('2026-12-05T18:00'); // the guests arrive
  });
  after(() => srv.close());

  it('a booked reservation has no guest link yet', async () => {
    const res = await srv.get('/api/staff/reservations/' + id, { Cookie: cookie });
    assert.equal(res.body.reservation.guestToken, null);
  });

  it('check-in creates the guest link', async () => {
    const res = await staffPost(`/api/staff/reservations/${id}/checkin`);
    assert.equal(res.status, 200);
    token = res.body.reservation.guestToken;
    assert.ok(token);
  });

  it('the guest is logged in with the link alone and can order', async () => {
    const look = await srv.post('/api/customer/lookup', { token });
    assert.equal(look.status, 200);
    assert.equal(look.body.reservation.id, id);
    assert.equal(look.body.reservation.guestToken, undefined, 'the guest view never contains the secret');
    const order = await srv.post('/api/customer/orders', { token, items: [{ itemId: 'water', qty: 2 }], idempotencyKey: 'qr-order-0001' });
    assert.equal(order.status, 201);
  });

  it('a wrong or malformed link is refused', async () => {
    for (const bad of ['x'.repeat(24), 'short', 123, '']) {
      const res = await srv.post('/api/customer/lookup', { token: bad });
      assert.equal(res.status, 404, String(bad));
      assert.equal(res.body.error.code, 'LINK_INVALID');
    }
  });

  it('ID and phone number still work as before', async () => {
    const res = await srv.post('/api/customer/lookup', { id, phone });
    assert.equal(res.status, 200);
  });

  it('a new code makes the old one stop working', async () => {
    const res = await staffPost(`/api/staff/reservations/${id}/guest-link`);
    assert.equal(res.status, 200);
    const fresh = res.body.reservation.guestToken;
    assert.notEqual(fresh, token);
    assert.equal((await srv.post('/api/customer/lookup', { token })).status, 404);
    assert.equal((await srv.post('/api/customer/lookup', { token: fresh })).status, 200);
    token = fresh;
  });

  it('only waiters can make a new code', async () => {
    const res = await srv.post(`/api/staff/reservations/${id}/guest-link`);
    assert.equal(res.status, 401);
  });

  it('after "guests have left" the link stops working', async () => {
    const done = await staffPost(`/api/staff/reservations/${id}/complete`);
    assert.equal(done.status, 200);
    assert.equal(done.body.reservation.guestToken, null);
    const res = await srv.post('/api/customer/lookup', { token });
    assert.equal(res.status, 404);
    const renew = await staffPost(`/api/staff/reservations/${id}/guest-link`);
    assert.equal(renew.status, 409);
  });

  it('the link survives a server restart while the guests are seated', async () => {
    const r = await srv.post('/api/reservations', booking({ date: '2026-12-05', time: '20:00', tableId: 'T6', guests: 4, phone: '0151 5555002' }));
    assert.equal(r.status, 201);
    const ci = await staffPost(`/api/staff/reservations/${r.body.reservation.id}/checkin`);
    const tok = ci.body.reservation.guestToken;
    await srv.close();
    srv = await startServer({ now: '2026-12-05T18:30', dataDir: srv.dir });
    const res = await srv.post('/api/customer/lookup', { token: tok });
    assert.equal(res.status, 200);
  });
});
