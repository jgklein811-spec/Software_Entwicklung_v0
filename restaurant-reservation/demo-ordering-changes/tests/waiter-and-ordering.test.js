// Waiter login, check-in (workflow step 7), ordering at the table, preorder changes,
// and the status rules (state machine) of a reservation.

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, booking, uniquePhone, STAFF_PASSWORD } from './helpers.js';

describe('Waiter login', () => {
  let srv;
  before(async () => { srv = await startServer(); });
  after(() => srv.close());

  it('waiter pages need a login', async () => {
    for (const path of ['/api/staff/reservations?date=2026-12-05', '/api/staff/orders', '/api/staff/me']) {
      const res = await srv.get(path);
      assert.equal(res.status, 401, path);
    }
  });

  it('wrong password is refused, and after 5 attempts the account is paused', async () => {
    for (let i = 0; i < 5; i++) {
      const res = await srv.post('/api/staff/login', { username: 'waiter', password: 'wrong-' + i });
      assert.equal(res.status, 401);
    }
    const blocked = await srv.post('/api/staff/login', { username: 'waiter', password: STAFF_PASSWORD });
    assert.equal(blocked.status, 429);
  });

  it('the session cookie cannot be read by JavaScript and is not sent by other websites', async () => {
    const fresh = await startServer();
    try {
      const res = await fresh.post('/api/staff/login', { username: 'waiter', password: STAFF_PASSWORD });
      assert.equal(res.status, 200);
      const cookie = res.headers.get('set-cookie');
      assert.match(cookie, /HttpOnly/);
      assert.match(cookie, /SameSite=Strict/);
      const me = await fresh.get('/api/staff/me', { Cookie: cookie.split(';')[0] });
      assert.equal(me.body.username, 'waiter');
      const out = await fresh.post('/api/staff/logout', {}, { Cookie: cookie.split(';')[0] });
      assert.equal(out.status, 200);
      const after = await fresh.get('/api/staff/me', { Cookie: cookie.split(';')[0] });
      assert.equal(after.status, 401);
    } finally {
      await fresh.close();
    }
  });
});

describe('Check-in, ordering at the table and serving', () => {
  let srv;
  let cookie;
  let id;
  const phone = '0151 3333333';
  before(async () => {
    srv = await startServer({ now: '2026-12-05T17:00' }); // Saturday 17:00
    cookie = await srv.staffCookie();
    const r = await srv.post('/api/reservations', booking({ date: '2026-12-05', time: '18:00', tableId: 'T3', phone }));
    assert.equal(r.status, 201);
    id = r.body.reservation.id;
  });
  after(() => srv.close());

  const staffPost = (path) => srv.post(path, {}, { Cookie: cookie });

  it('a guest cannot order before being checked in', async () => {
    const res = await srv.post('/api/customer/orders', { id, phone, items: [{ itemId: 'water', qty: 1 }] });
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'NOT_CHECKED_IN');
  });

  it('no-show cannot be recorded before the reservation time', async () => {
    const res = await staffPost(`/api/staff/reservations/${id}/noshow`);
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'TOO_EARLY');
  });

  it('the waiter checks the guest in on the day', async () => {
    const res = await staffPost(`/api/staff/reservations/${id}/checkin`);
    assert.equal(res.status, 200);
    assert.equal(res.body.reservation.status, 'checked_in');
    assert.deepEqual(res.body.reservation.allowedActions, ['complete']);
  });

  it('after check-in the guest cannot cancel online any more', async () => {
    const res = await srv.post('/api/customer/cancel', { id, phone });
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'INVALID_STATE');
  });

  it('the guest orders from the table; a double tap does not create two orders', async () => {
    const body = { id, phone, items: [{ itemId: 'schnitzel', qty: 2 }, { itemId: 'red-wine', qty: 1 }], idempotencyKey: 'order-key-001' };
    const [a, b] = await Promise.all([srv.post('/api/customer/orders', body), srv.post('/api/customer/orders', body)]);
    assert.deepEqual([a.status, b.status].sort(), [200, 201]);
    assert.equal(a.body.order.id, b.body.order.id);
    assert.equal(a.body.order.totalCents, 2 * 1890 + 690);
    const empty = await srv.post('/api/customer/orders', { id, phone, items: [] });
    assert.equal(empty.body.error.fields.items, 'EMPTY_ORDER');
  });

  it('the waiter sees the open order and marks it as served', async () => {
    const open = await srv.get('/api/staff/orders', { Cookie: cookie });
    assert.equal(open.body.orders.length, 1);
    const order = open.body.orders[0];
    assert.equal(order.tableId, 'T3');
    assert.equal(order.reservation.id, id);
    const served = await staffPost(`/api/staff/orders/${order.id}/served`);
    assert.equal(served.status, 200);
    assert.equal(served.body.order.status, 'served');
    const again = await staffPost(`/api/staff/orders/${order.id}/served`);
    assert.equal(again.status, 409);
    const none = await srv.get('/api/staff/orders', { Cookie: cookie });
    assert.equal(none.body.orders.length, 0);
    const guest = await srv.post('/api/customer/lookup', { id, phone });
    assert.equal(guest.body.reservation.orders[0].status, 'served');
  });

  it('"guests have left" frees the table again', async () => {
    const before = await srv.get('/api/availability?date=2026-12-05&time=18:30&guests=4');
    assert.ok(!before.body.tables.some((t) => t.id === 'T3'));
    const res = await staffPost(`/api/staff/reservations/${id}/complete`);
    assert.equal(res.status, 200);
    const after = await srv.get('/api/availability?date=2026-12-05&time=18:30&guests=4');
    assert.ok(after.body.tables.some((t) => t.id === 'T3'));
  });

  it('check-in is only possible on the day of the reservation', async () => {
    const r = await srv.post('/api/reservations', booking({ date: '2026-12-06', tableId: 'T5', phone: uniquePhone() }));
    const res = await staffPost(`/api/staff/reservations/${r.body.reservation.id}/checkin`);
    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'NOT_TODAY');
  });

  it('a no-show can be recorded 15 minutes after the start and frees the table', async () => {
    const r = await srv.post('/api/reservations', booking({ date: '2026-12-05', time: '19:00', tableId: 'T6', guests: 6, phone: uniquePhone() }));
    srv.setNow('2026-12-05T19:20');
    const res = await staffPost(`/api/staff/reservations/${r.body.reservation.id}/noshow`);
    assert.equal(res.status, 200);
    assert.equal(res.body.reservation.status, 'no_show');
    assert.deepEqual(srv.app.domain.findConflicts(), []);
    srv.setNow('2026-12-05T17:00');
  });
});

describe('Preorder changes and cancellation deadlines', () => {
  let srv;
  before(async () => { srv = await startServer({ now: '2026-12-05T16:00' }); });
  after(() => srv.close());

  it('the guest can change the preorder until 60 minutes before, then it is locked', async () => {
    const phone = uniquePhone();
    const r = await srv.post('/api/reservations', booking({ date: '2026-12-05', time: '18:00', tableId: 'T4', phone }));
    const id = r.body.reservation.id;
    const change = await srv.post('/api/customer/preorder', { id, phone, items: [{ itemId: 'tiramisu', qty: 4 }] });
    assert.equal(change.status, 200);
    assert.equal(change.body.reservation.preorder.totalCents, 4 * 690);
    srv.setNow('2026-12-05T17:01');
    const locked = await srv.post('/api/customer/preorder', { id, phone, items: [] });
    assert.equal(locked.status, 409);
    assert.equal(locked.body.error.code, 'PREORDER_LOCKED');
    srv.setNow('2026-12-05T16:00');
  });

  it('the guest can cancel until the reservation starts, not afterwards', async () => {
    const phone = uniquePhone();
    const r = await srv.post('/api/reservations', booking({ date: '2026-12-05', time: '18:00', tableId: 'T5', phone }));
    srv.setNow('2026-12-05T18:00');
    const late = await srv.post('/api/customer/cancel', { id: r.body.reservation.id, phone });
    assert.equal(late.status, 409);
    assert.equal(late.body.error.code, 'CANCEL_TOO_LATE');
    srv.setNow('2026-12-05T16:00');
  });

  it('the waiter can cancel any booked reservation', async () => {
    const cookie = await srv.staffCookie();
    const r = await srv.post('/api/reservations', booking({ date: '2026-12-06', tableId: 'T3', phone: uniquePhone() }));
    const res = await srv.post(`/api/staff/reservations/${r.body.reservation.id}/cancel`, {}, { Cookie: cookie });
    assert.equal(res.status, 200);
    assert.equal(res.body.reservation.status, 'cancelled');
    assert.equal(res.body.reservation.history.at(-1).by, 'staff:waiter');
  });

  it('the waiter list shows the day sorted by time with a summary', async () => {
    const cookie = await srv.staffCookie();
    await srv.post('/api/reservations', booking({ date: '2026-12-13', time: '20:00', tableId: 'T1', guests: 2, phone: uniquePhone() }));
    await srv.post('/api/reservations', booking({ date: '2026-12-13', time: '18:00', tableId: 'T2', guests: 1, phone: uniquePhone() }));
    const res = await srv.get('/api/staff/reservations?date=2026-12-13', { Cookie: cookie });
    assert.deepEqual(res.body.reservations.map((r) => r.time), ['18:00', '20:00']);
    assert.deepEqual(res.body.summary, { reservations: 2, guests: 3, checkedIn: 0 });
  });
});

describe('Demo mode --demo-ordering (testing only)', () => {
  let srv;
  before(async () => { srv = await startServer({ demoOrdering: true }); });
  after(() => srv.close());

  it('a guest can order right after booking, without check-in', async () => {
    const phone = uniquePhone();
    const r = await srv.post('/api/reservations', booking({ phone }));
    assert.equal(r.body.reservation.permissions.canOrder, true);
    const order = await srv.post('/api/customer/orders', { id: r.body.reservation.id, phone, items: [{ itemId: 'espresso', qty: 1 }] });
    assert.equal(order.status, 201);
  });

  it('cancelled reservations still cannot order', async () => {
    const phone = uniquePhone();
    const r = await srv.post('/api/reservations', booking({ tableId: 'T3', phone }));
    await srv.post('/api/customer/cancel', { id: r.body.reservation.id, phone });
    const order = await srv.post('/api/customer/orders', { id: r.body.reservation.id, phone, items: [{ itemId: 'espresso', qty: 1 }] });
    assert.equal(order.status, 409);
  });
});
