// Extra checks: closing times per weekday, booking horizon, waiter session,
// the public menu and the file server. "Now" is fixed to Tuesday 2026-12-08 10:00.

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from './helpers.js';

const NOW = '2026-12-08T10:00';

describe('Closing times per weekday (last start = closing minus 90 min)', () => {
  let srv;
  before(async () => { srv = await startServer({ now: NOW }); });
  after(() => srv.close());

  const slots = async (date) => (await srv.get('/api/day?date=' + date)).body.slots;

  it('Tuesday and Thursday (17:30–23:00): last start 21:30', async () => {
    for (const date of ['2026-12-08', '2026-12-10']) {
      const s = await slots(date);
      assert.equal(s[0], '17:30', date);
      assert.equal(s.at(-1), '21:30', date);
    }
  });

  it('Friday (17:30–23:30): last start 22:00, 22:30 is refused when searching', async () => {
    assert.equal((await slots('2026-12-11')).at(-1), '22:00');
    const res = await srv.get('/api/availability?date=2026-12-11&time=22:30&guests=2');
    assert.equal(res.status, 422);
    assert.equal(res.body.error.reason, 'INVALID_TIME');
  });

  it('Sunday: last start 13:30 at lunch and 21:00 in the evening', async () => {
    const s = await slots('2026-12-13');
    assert.ok(s.includes('13:30'));
    assert.ok(!s.includes('14:00'), 'lunch ends at 15:00');
    assert.equal(s.at(-1), '21:00');
  });
});

describe('Booking horizon (60 days)', () => {
  let srv;
  before(async () => { srv = await startServer({ now: NOW }); });
  after(() => srv.close());

  it('day 60 (2027-02-06) can be booked, day 61 (2027-02-07) is too far ahead', async () => {
    const day60 = await srv.get('/api/availability?date=2027-02-06&time=19:00&guests=2');
    assert.equal(day60.status, 200);
    const day61 = await srv.get('/api/availability?date=2027-02-07&time=19:00&guests=2');
    assert.equal(day61.status, 422);
    assert.equal(day61.body.error.reason, 'BEYOND_HORIZON');
  });
});

describe('Waiter session (12 hours after last use)', () => {
  it('is still valid after 11 hours, and using it extends it', async () => {
    const srv = await startServer({ now: NOW });
    try {
      const cookie = await srv.staffCookie();
      srv.setNow('2026-12-08T21:00'); // 11 h later
      assert.equal((await srv.get('/api/staff/me', { Cookie: cookie })).status, 200);
      srv.setNow('2026-12-09T08:00'); // 22 h after login, but only 11 h after last use
      assert.equal((await srv.get('/api/staff/me', { Cookie: cookie })).status, 200);
    } finally {
      srv.close();
    }
  });

  it('ends 12.5 hours after the last use', async () => {
    const srv = await startServer({ now: NOW });
    try {
      const cookie = await srv.staffCookie();
      srv.setNow('2026-12-08T22:30'); // 12.5 h later
      assert.equal((await srv.get('/api/staff/me', { Cookie: cookie })).status, 401);
    } finally {
      srv.close();
    }
  });
});

describe('Public menu', () => {
  let srv;
  before(async () => { srv = await startServer({ now: NOW }); });
  after(() => srv.close());

  it('sends price, allergens and names in German and English, but not the internal "available" flag', async () => {
    const res = await srv.get('/api/menu');
    assert.equal(res.status, 200);
    for (const item of res.body.items) {
      assert.ok(Number.isInteger(item.priceCents), item.id);
      assert.ok(Array.isArray(item.allergens), item.id);
      assert.ok(item.name.de && item.name.en, item.id);
      assert.equal('available' in item, false, item.id);
    }
    const ids = res.body.items.map((i) => i.id);
    for (const id of ['pao-de-queijo', 'feijoada', 'augustiner-hell', 'veltins', 'bitburger']) {
      assert.ok(ids.includes(id), 'new dish missing: ' + id);
    }
  });
});

describe('File server (public folder)', () => {
  let srv;
  before(async () => { srv = await startServer({ now: NOW }); });
  after(() => srv.close());

  it('answers other methods than GET and HEAD with 405', async () => {
    for (const method of ['PUT', 'DELETE', 'PATCH']) {
      const res = await fetch(srv.base + '/index.html', { method });
      assert.equal(res.status, 405, method);
      assert.match(res.headers.get('allow') || '', /GET/);
    }
  });

  it('answers a broken URL encoding and a null byte with 400', async () => {
    assert.equal((await fetch(srv.base + '/%E0%A4%A')).status, 400);
    assert.equal((await fetch(srv.base + '/index.html%00.js')).status, 400);
  });

  it('answers a matching ETag with 304', async () => {
    const first = await fetch(srv.base + '/index.html');
    assert.equal(first.status, 200);
    const etag = first.headers.get('etag');
    assert.ok(etag);
    const again = await fetch(srv.base + '/index.html', { headers: { 'If-None-Match': etag } });
    assert.equal(again.status, 304);
  });
});
