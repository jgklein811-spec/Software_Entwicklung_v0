// Security headers, request limits, privacy of the public endpoints,
// saving to disk, recovery from a damaged file, and data retention.

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { startServer, booking, uniquePhone } from './helpers.js';

function rawRequest(port, text) {
  return new Promise((resolve, reject) => {
    const socket = net.connect(port, '127.0.0.1', () => socket.write(text));
    let data = '';
    socket.on('data', (d) => { data += d; });
    socket.on('end', () => resolve(data));
    socket.on('error', reject);
  });
}

describe('Security', () => {
  let srv;
  before(async () => { srv = await startServer(); });
  after(() => srv.close());

  it('sends security headers on pages and API answers', async () => {
    for (const p of ['/', '/api/config']) {
      const res = await srv.get(p);
      assert.match(res.headers.get('content-security-policy'), /script-src 'self'/);
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(res.headers.get('x-frame-options'), 'DENY');
    }
    assert.equal((await srv.get('/api/config')).headers.get('cache-control'), 'no-store');
  });

  it('does not serve files outside the public folder', async () => {
    const port = srv.app.server.address().port;
    for (const target of ['/../server.js', '/..%2fserver.js', '/%2e%2e/package.json', '/css/../../config/restaurant.json']) {
      const answer = await rawRequest(port, `GET ${target} HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n`);
      assert.match(answer, /^HTTP\/1\.1 404/, target);
    }
  });

  it('refuses wrong content types, invalid JSON and too large requests', async () => {
    const text = await srv.post('/api/reservations', 'hello', { 'Content-Type': 'text/plain' });
    assert.equal(text.status, 415);
    const bad = await srv.post('/api/reservations', '{"date":');
    assert.equal(bad.status, 400);
    assert.equal(bad.body.error.code, 'INVALID_JSON');
    const big = await srv.post('/api/reservations', booking({ notes: 'x'.repeat(40000) }));
    assert.equal(big.status, 413);
  });

  it('blocks requests from other websites (CSRF)', async () => {
    const res = await srv.post('/api/customer/lookup', { id: 'AAAA-AAAA', phone: '0151 1' }, { Origin: 'https://evil.example' });
    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, 'FORBIDDEN_ORIGIN');
  });

  it('public answers never contain other guests\' personal data', async () => {
    await srv.post('/api/reservations', booking({ name: 'Secret Person', phone: '0151 7777777', notes: 'secret note' }));
    for (const p of ['/api/availability?date=2026-12-06&time=19:00&guests=4', '/api/day?date=2026-12-06', '/api/config']) {
      const res = await srv.get(p);
      assert.ok(!/Secret|7777777|secret note/.test(res.text), p);
    }
  });

  it('unknown API routes and wrong methods give clean errors', async () => {
    assert.equal((await srv.get('/api/nothing')).status, 404);
    assert.equal((await srv.get('/api/reservations')).status, 405);
  });
});

describe('Saving and recovery', () => {
  it('reservations survive a restart', async () => {
    const first = await startServer();
    const r = await first.post('/api/reservations', booking({ phone: uniquePhone() }));
    await first.close();
    const second = await startServer({ dataDir: first.dir });
    try {
      const avail = await second.get('/api/availability?date=2026-12-06&time=19:00&guests=4');
      assert.ok(!avail.body.tables.some((t) => t.id === 'T4'));
      assert.ok(second.app.store.data.reservations.some((x) => x.id === r.body.reservation.id));
    } finally {
      await second.close();
    }
  });

  it('refuses to run twice on the same data folder (would overwrite bookings)', async () => {
    const first = await startServer();
    await first.close();
    // pretend another running program (our parent process) owns the folder
    fs.writeFileSync(path.join(first.dir, 'server.lock'), String(process.ppid));
    await assert.rejects(startServer({ dataDir: first.dir }), /already using the data folder/);
  });

  it('takes over a lock left behind by a crashed program', async () => {
    const first = await startServer();
    await first.close();
    fs.writeFileSync(path.join(first.dir, 'server.lock'), '2147483646');
    const second = await startServer({ dataDir: first.dir });
    await second.close();
    assert.equal(fs.existsSync(path.join(first.dir, 'server.lock')), false, 'lock is removed on a clean stop');
  });

  it('a damaged data file is kept aside and the backup is used', async () => {
    const first = await startServer();
    await first.post('/api/reservations', booking({ phone: uniquePhone() }));
    await first.post('/api/reservations', booking({ tableId: 'T3', phone: uniquePhone() })); // creates db.json.bak
    await first.close();
    fs.writeFileSync(path.join(first.dir, 'db.json'), '{"reservations": [ broken');
    const second = await startServer({ dataDir: first.dir });
    try {
      const files = fs.readdirSync(first.dir);
      assert.ok(files.some((f) => f.startsWith('db.corrupt-')), 'damaged file is kept for inspection');
      assert.ok(second.app.store.data.reservations.length >= 1, 'data restored from backup');
    } finally {
      await second.close();
    }
  });
});

describe('Data retention (privacy)', () => {
  let srv;
  before(async () => { srv = await startServer(); });
  after(() => srv.close());

  it('removes personal data 30 days after the visit and deletes everything after 365 days', async () => {
    const r = await srv.post('/api/reservations', booking({
      phone: uniquePhone(), allergens: ['milk'], allergenConsent: true, notes: 'window seat please'
    }));
    const id = r.body.reservation.id;
    srv.setNow('2027-01-06T10:00'); // 31 days after 2026-12-06
    srv.app.domain.runRetention();
    const anon = srv.app.store.data.reservations.find((x) => x.id === id);
    assert.equal(anon.name, '—');
    assert.equal(anon.phoneNormalized, null);
    assert.deepEqual(anon.allergens, []);
    assert.equal(anon.notes, '');
    srv.setNow('2027-12-08T10:00'); // > 365 days
    srv.app.domain.runRetention();
    assert.equal(srv.app.store.data.reservations.find((x) => x.id === id), undefined);
  });
});
