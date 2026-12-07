// Small building blocks: phone numbers, reservation IDs, text cleaning, time helpers,
// QR code, configuration checks.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  normalizePhone, normalizeReservationId, extractReservationId, cleanText, validateName
} from '../public/js/shared/rules.js';
import { addDays, weekdayKey, isValidDateString, nowInZone, zonedTimeToUtcMs } from '../public/js/shared/time.js';
import { encodeQr } from '../public/js/qr.js';
import { validateConfig } from '../src/config.js';
import { ROOT_DIR } from '../src/app.js';

describe('Phone numbers', () => {
  it('treats different spellings of the same number as equal', () => {
    const expected = '+491511111111';
    for (const p of ['0151 1111111', '+49 151 1111111', '0049 151 1111111', '+49 (0)151 1111111', '0151/111-1111', '+49-151-111 11 11']) {
      assert.equal(normalizePhone(p, '49'), expected, p);
    }
  });
  it('rejects things that are not phone numbers', () => {
    for (const p of ['', '123', 'abc', '151 1111111', '+0 151 1111', '0'.repeat(40), null, 12345]) {
      assert.equal(normalizePhone(p, '49'), null, String(p));
    }
  });
});

describe('Reservation IDs', () => {
  it('accepts typical ways of typing an ID', () => {
    assert.equal(normalizeReservationId('k7q2m9xd'), 'K7Q2-M9XD');
    assert.equal(normalizeReservationId(' K7Q2 - M9XD '), 'K7Q2-M9XD');
    assert.equal(normalizeReservationId('O1I2-L3AB'), '0112-13AB'); // O->0, I/L->1
    assert.equal(normalizeReservationId('K7Q2-M9X'), null);
    assert.equal(normalizeReservationId('K7Q2-M9XU'), null); // U is not used
  });
  it('reads the ID from a QR code link', () => {
    assert.equal(extractReservationId('http://192.168.1.5:3000/#/r/K7Q2-M9XD'), 'K7Q2-M9XD');
    assert.equal(extractReservationId('https://example.org/#/r/k7q2-m9xd'), 'K7Q2-M9XD');
    assert.equal(extractReservationId('https://example.org/#/book'), null);
  });
});

describe('Text cleaning', () => {
  it('removes control and direction-override characters', () => {
    assert.equal(cleanText('  Ann\u0000a \u202Edrol  '), 'Ann a drol');
    assert.equal(cleanText('line1\r\n\r\n\r\n\r\nline2', { multiline: true }), 'line1\n\nline2');
  });
  it('accepts names in any alphabet', () => {
    for (const n of ['Müller', 'Łukasz', '李雷', 'O\'Brien', 'Anne-Marie']) assert.equal(validateName(n).error, null, n);
  });
});

describe('Dates and times', () => {
  it('handles month ends, leap years and weekdays', () => {
    assert.equal(addDays('2026-12-31', 1), '2027-01-01');
    assert.equal(addDays('2028-02-28', 1), '2028-02-29');
    assert.equal(weekdayKey('2026-12-07'), 'mon');
    assert.equal(isValidDateString('2026-02-29'), false);
    assert.equal(isValidDateString('2028-02-29'), true);
  });
  it('knows the restaurant time even across daylight-saving changes', () => {
    // 29 March 2026: clocks in Berlin jump from 02:00 to 03:00
    assert.deepEqual(nowInZone('Europe/Berlin', new Date('2026-03-29T00:30:00Z')).date, '2026-03-29');
    assert.equal(new Date(zonedTimeToUtcMs('2026-03-28', '19:00', 'Europe/Berlin')).toISOString(), '2026-03-28T18:00:00.000Z');
    assert.equal(new Date(zonedTimeToUtcMs('2026-03-29', '19:00', 'Europe/Berlin')).toISOString(), '2026-03-29T17:00:00.000Z');
    assert.equal(new Date(zonedTimeToUtcMs('2026-12-12', '19:00', 'Europe/Berlin')).toISOString(), '2026-12-12T18:00:00.000Z');
  });
});

describe('QR code', () => {
  it('produces the expected symbol (checked once with an independent QR decoder)', () => {
    const qr = encodeQr('http://localhost:3000/#/r/ABCD-EFGH', 'M');
    assert.equal(qr.version, 3);
    assert.equal(qr.size, 29);
    const fingerprint = crypto.createHash('sha256').update(qr.modules.map((row) => row.map((m) => (m ? 1 : 0)).join('')).join('\n')).digest('hex');
    assert.equal(fingerprint, '023df5bbad6cddc25359fddfd9b9ad8ad2a3a6154efafc999ee74198641581d2');
  });
  it('has the three finder squares in the corners', () => {
    const { modules, size } = encodeQr('test', 'M');
    for (const [x, y] of [[0, 0], [size - 7, 0], [0, size - 7]]) {
      assert.equal(modules[y][x], true);
      assert.equal(modules[y + 1][x + 1], false);
      assert.equal(modules[y + 3][x + 3], true);
    }
  });
  it('refuses text that does not fit into a QR code', () => {
    assert.throws(() => encodeQr('x'.repeat(5000), 'L'), RangeError);
  });
});

describe('Configuration check', () => {
  const load = () => ({
    config: JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'config/restaurant.json'), 'utf8')),
    menu: JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'config/menu.json'), 'utf8'))
  });
  it('the shipped configuration is valid', () => {
    const { config, menu } = load();
    assert.deepEqual(validateConfig(config, menu), []);
  });
  it('finds typical mistakes', () => {
    const { config, menu } = load();
    config.timezone = 'Europe/Mannheim';
    config.maxGuests = 12;
    config.openingHours.tue = [['17:30', '18:00']];
    menu.items[0].allergens = ['bananas'];
    const problems = validateConfig(config, menu).join('\n');
    assert.match(problems, /timezone/);
    assert.match(problems, /maxGuests/);
    assert.match(problems, /openingHours\.tue/);
    assert.match(problems, /allergens/);
  });
});
