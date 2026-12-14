// Reproduces a known gap: what happens to a booking when saving to disk fails?
//
// Not part of `npm test` – this script documents an open problem, it does not guard a rule.
// Run from the restaurant-reservation folder:
//   node docs/evidence/storage-error/reproduce-storage-error.js
//
// Steps:
//   1. Start the real app in this process (empty temp data folder, clock 2026-12-08 10:00).
//   2. Create a FOLDER called db.json.tmp, so the next write of db.json.tmp fails.
//   3. Guest A books T4 on 2026-12-17 at 19:00 -> expects 503, and gets no reservation ID.
//   4. Guest B books the same table -> 409 TABLE_TAKEN (A's booking is still in memory).
//   5. Remove the folder and trigger another booking, which saves everything.
//   6. Is A's booking now in db.json? If yes, A has a reservation A was never told about.
//
// Output goes to the console and to result.txt next to this script.
// Exit code 1 + "GAP CONFIRMED" if the gap exists, 0 + "GAP CLOSED" if it is fixed.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from '../../../tests/helpers.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const lines = [];
const out = (line = '') => { lines.push(line); console.log(line); };

const srv = await startServer({ now: '2026-12-08T10:00' });
const dbFile = path.join(srv.dir, 'db.json');
const tmpPath = dbFile + '.tmp';

const bookingFor = (name, phone, extra = {}) => ({
  date: '2026-12-17', time: '19:00', guests: 4, tableId: 'T4', name, phone, ...extra
});

out('Storage error reproduction – ' + new Date().toISOString());
out('App time: 2026-12-08 10:00 (Europe/Berlin), data folder: temporary, empty');
out();

// Step 2: make the next save fail
fs.mkdirSync(tmpPath);
out('1. Created a folder "db.json.tmp" in the data folder -> the next save will fail.');

// Step 3: guest A
const a = await srv.post('/api/reservations', bookingFor('Guest A', '0151 7000001'));
const aId = a.body && a.body.reservation ? a.body.reservation.id : null;
out(`2. Guest A books T4 on 2026-12-17 19:00 -> HTTP ${a.status} ${a.body?.error?.code || ''}, reservation ID: ${aId || 'none'}`);
const aOk = a.status === 503 && !aId;
out(`   expected 503 without ID: ${aOk ? 'yes' : 'NO'}`);

// Step 4: guest B, same table and time
const b = await srv.post('/api/reservations', bookingFor('Guest B', '0151 7000002'));
out(`3. Guest B books the same table -> HTTP ${b.status} ${b.body?.error?.code || ''}`);
const bBlocked = b.status === 409 && b.body?.error?.code === 'TABLE_TAKEN';
out(`   expected 409 TABLE_TAKEN: ${bBlocked ? 'yes – the table is blocked by a booking A was told had failed' : 'NO'}`);

// Step 5: storage works again, another booking triggers a save
fs.rmSync(tmpPath, { recursive: true, force: true });
const c = await srv.post('/api/reservations', bookingFor('Guest C', '0151 7000003', { tableId: 'T5' }));
out(`4. Removed the folder. Guest C books T5 -> HTTP ${c.status}`);

// Step 6: look into db.json
const saved = JSON.parse(fs.readFileSync(dbFile, 'utf8'));
const ghost = saved.reservations.find((r) => r.name === 'Guest A');
out(`5. Guest A's booking in db.json: ${ghost ? `yes (ID ${ghost.id}, status ${ghost.status})` : 'no'}`);
out();

srv.close();

const gap = Boolean(ghost) || bBlocked;
if (gap) {
  out('GAP CONFIRMED: Guest A was told the booking failed (503, no ID), but it stays in memory,');
  out('blocks the table for other guests and is written to db.json with the next save.');
  out('A cannot find, change or cancel it, and the restaurant expects a guest who does not know about it.');
} else {
  out('GAP CLOSED: a failed save no longer leaves a booking behind.');
}

fs.writeFileSync(path.join(here, 'result.txt'), lines.join('\n') + '\n');
process.exit(gap ? 1 : 0);
