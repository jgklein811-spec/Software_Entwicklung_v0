// Starts a real server in the test process, with its own empty data folder and a
// clock that the test controls (so "today" and "now" are always the same).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { zonedTimeToUtcMs } from '../src/time.js';

const TZ = 'Europe/Berlin';
export const STAFF_PASSWORD = 'test-password-1';

// "2026-12-05T16:00" (restaurant time) -> UTC milliseconds
export function localToMs(local) {
  const [date, time] = local.split('T');
  return zonedTimeToUtcMs(date, time, TZ);
}

export const silentLog = { info() {}, warn() {}, error() {} };

export async function startServer({ now = '2026-12-05T16:00', dataDir, demoOrdering = false } = {}) {
  const dir = dataDir || fs.mkdtempSync(path.join(os.tmpdir(), 'rr-test-'));
  const clock = { ms: localToMs(now) };
  const app = await createApp({ dataDir: dir, clock: () => new Date(clock.ms), staffPassword: STAFF_PASSWORD, log: silentLog, demoOrdering });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${app.server.address().port}`;

  async function call(method, urlPath, body, headers = {}) {
    const res = await fetch(base + urlPath, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json', ...headers } : headers,
      body: body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, body: json, text, headers: res.headers };
  }

  return {
    app,
    base,
    dir,
    setNow(local) { clock.ms = localToMs(local); },
    get: (p, headers) => call('GET', p, undefined, headers),
    post: (p, body, headers) => call('POST', p, body ?? {}, headers),
    async staffCookie() {
      const r = await call('POST', '/api/staff/login', { username: 'waiter', password: STAFF_PASSWORD });
      if (r.status !== 200) throw new Error('staff login failed: ' + r.status);
      return r.headers.get('set-cookie').split(';')[0];
    },
    close: () => app.close()
  };
}

let phoneCounter = 1000000;
export function uniquePhone() {
  phoneCounter += 1;
  return `0151 ${phoneCounter}`;
}

export function booking(overrides = {}) {
  return {
    date: '2026-12-06',
    time: '19:00',
    guests: 4,
    tableId: 'T4',
    name: 'Customer A',
    phone: '+49 151 1111111',
    ...overrides
  };
}
