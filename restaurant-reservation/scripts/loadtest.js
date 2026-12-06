#!/usr/bin/env node
// Load test for the quality scenario: 50 guests booking at the same time.
// Every virtual guest does what a real guest does: load the times of a day,
// search for free tables, pick one and press "Reserve". We measure the time
// from "Reserve" until the answer with the reservation ID arrives.
//
//   node scripts/loadtest.js
//       starts its own temporary server (your real data is not touched),
//       50 guests x 3 bookings each, then prints the result
//
//   node scripts/loadtest.js --url http://localhost:3000 --duration 120
//       sends 2 minutes of background load to a running server, e.g. while you
//       time bookings by hand in the browser (quality check "with 50 concurrent users").
//       WARNING: this creates real bookings – start that server with its own
//       data folder:  node server.js --data ./loadtest-data
//
//   --skip-days 10   leave the next 10 open days alone, so that you still find
//                    free tables there while you time bookings by hand

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { parseArgs } from 'node:util';
import { performance } from 'node:perf_hooks';
import { createApp } from '../src/app.js';

const { values: args } = parseArgs({
  options: {
    url: { type: 'string' },
    users: { type: 'string', default: '50' },
    rounds: { type: 'string', default: '3' },
    duration: { type: 'string' },
    limit: { type: 'string', default: '3000' },
    'skip-days': { type: 'string', default: '0' }
  }
});
const USERS = Number(args.users);
const ROUNDS = Number(args.rounds);
const DURATION_MS = args.duration ? Number(args.duration) * 1000 : null;
const LIMIT_MS = Number(args.limit);

let app = null;
let base = args.url ? args.url.replace(/\/+$/, '') : null;
if (!base) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rr-load-'));
  app = await createApp({ dataDir: dir, staffPassword: 'loadtest-password', log: { info() {}, warn() {}, error: console.error } });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${app.server.address().port}`;
}

async function call(method, urlPath, body) {
  const res = await fetch(base + urlPath, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined
  });
  let json = null;
  try { json = await res.json(); } catch { /* ignore */ }
  return { status: res.status, body: json };
}

const random = (list) => list[Math.floor(Math.random() * list.length)];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Collect the open days once (like the date picker does).
const config = (await call('GET', '/api/config')).body;
const openDays = [];
for (let i = 0; i <= config.bookingHorizonDays; i++) {
  const d = new Date(Date.parse(config.today + 'T00:00:00Z') + i * 86400000).toISOString().slice(0, 10);
  const day = await call('GET', '/api/day?date=' + d);
  if (day.body && day.body.status === 'OPEN') openDays.push(d);
}
openDays.splice(0, Number(args['skip-days']));
if (!openDays.length) {
  console.error('No open days left to book (check --skip-days).');
  process.exit(1);
}

const stats = { attempts: 0, booked: 0, takenRetries: 0, full: 0, errors: {}, confirmMs: [], journeyMs: [] };

async function journey(user) {
  const started = performance.now();
  const date = random(openDays);
  const day = await call('GET', '/api/day?date=' + date);
  if (!day.body || !day.body.slots.length) { stats.full++; return; }
  let time = random(day.body.slots);
  let when = date;
  const guests = 1 + Math.floor(Math.random() * 6);
  let avail = await call('GET', `/api/availability?date=${when}&time=${time}&guests=${guests}`);
  let tables = avail.body && avail.body.tables ? avail.body.tables : [];
  if (!tables.length && avail.body && avail.body.suggestions && avail.body.suggestions.length) {
    ({ date: when, time } = avail.body.suggestions[0]);
    avail = await call('GET', `/api/availability?date=${when}&time=${time}&guests=${guests}`);
    tables = avail.body && avail.body.tables ? avail.body.tables : [];
  }
  if (!tables.length) { stats.full++; return; }

  for (let attempt = 0; attempt < 3; attempt++) {
    stats.attempts++;
    const t0 = performance.now();
    const res = await call('POST', '/api/reservations', {
      date: when, time, guests, tableId: random(tables).id,
      name: `Load Guest ${user}`, phone: `0170 ${String(crypto.randomInt(1e7)).padStart(7, '0')}`,
      idempotencyKey: crypto.randomUUID(), lang: Math.random() < 0.5 ? 'de' : 'en'
    });
    const ms = performance.now() - t0;
    if (res.status === 201) {
      stats.booked++;
      stats.confirmMs.push(ms);
      stats.journeyMs.push(performance.now() - started);
      return;
    }
    const code = res.body && res.body.error ? res.body.error.code : 'HTTP_' + res.status;
    if (code === 'TABLE_TAKEN') {
      stats.takenRetries++;
      tables = res.body.error.tables;
      if (!tables.length) { stats.full++; return; }
      continue;
    }
    stats.errors[code] = (stats.errors[code] || 0) + 1;
    return;
  }
}

async function virtualUser(user, deadline) {
  if (deadline) {
    while (Date.now() < deadline) {
      await journey(user);
      await sleep(300 + Math.random() * 900); // "thinking time" of a real guest
    }
  } else {
    for (let i = 0; i < ROUNDS; i++) await journey(user);
  }
}

console.log(`\nLoad test: ${USERS} guests at the same time against ${base}`);
console.log(DURATION_MS ? `Running for ${DURATION_MS / 1000} s …` : `${ROUNDS} booking(s) per guest …`);
const t0 = performance.now();
const deadline = DURATION_MS ? Date.now() + DURATION_MS : null;
await Promise.all(Array.from({ length: USERS }, (_, i) => virtualUser(i + 1, deadline)));
const seconds = ((performance.now() - t0) / 1000).toFixed(1);

const pct = (list, p) => {
  if (!list.length) return 0;
  const sorted = [...list].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
};
const fmt = (ms) => `${Math.round(ms)} ms`;
const under = stats.confirmMs.filter((ms) => ms < LIMIT_MS).length;
const share = stats.confirmMs.length ? (100 * under) / stats.confirmMs.length : 0;
const conflicts = app ? app.domain.findConflicts() : null;
const errorCount = Object.values(stats.errors).reduce((a, b) => a + b, 0);

console.log(`
Finished in ${seconds} s
  Booking attempts:           ${stats.attempts}
  Confirmed reservations:     ${stats.booked}
  Table taken by someone else
  at the same moment (retried): ${stats.takenRetries}
  No table left:              ${stats.full}
  Errors:                     ${errorCount ? JSON.stringify(stats.errors) : 'none'}

  Time "Reserve" -> reservation ID (server answer):
    median ${fmt(pct(stats.confirmMs, 50))}   95% ${fmt(pct(stats.confirmMs, 95))}   max ${fmt(Math.max(0, ...stats.confirmMs))}
    under ${LIMIT_MS / 1000} s: ${under} of ${stats.confirmMs.length} (${share.toFixed(1)} %)
  Whole guest journey (day + search + reserve):
    median ${fmt(pct(stats.journeyMs, 50))}   95% ${fmt(pct(stats.journeyMs, 95))}   max ${fmt(Math.max(0, ...stats.journeyMs))}
  Double-booked tables:       ${conflicts === null ? 'not checked (external server)' : conflicts.length}
`);

// Rule from the brief: ID within 3 s in at least 4 of 5 attempts (80 %).
const pass = stats.booked > 0 && share >= 80 && errorCount === 0 && (conflicts === null || conflicts.length === 0);
console.log(pass
  ? `RESULT: PASS – ${share.toFixed(1)} % of confirmations under ${LIMIT_MS / 1000} s (needed: 80 %), no errors, no double booking.\n`
  : 'RESULT: FAIL – see numbers above.\n');

if (app) await app.close();
process.exit(pass ? 0 : 1);
