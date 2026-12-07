// Loads config/restaurant.json and config/menu.json and checks them for mistakes.
// If something is wrong the server refuses to start and lists every problem –
// much better than a restaurant noticing on Saturday evening that 19:00 is missing.

import fs from 'node:fs';
import path from 'node:path';
import { ALLERGENS } from '../public/js/shared/rules.js';
import { toMinutes, isValidDateString } from './time.js';

const WEEKDAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    throw new Error(`Cannot read ${file}: ${err.message}`);
  }
}

const isInt = (n, min = -Infinity, max = Infinity) => Number.isInteger(n) && n >= min && n <= max;

export function validateConfig(config, menu) {
  const problems = [];
  const need = (cond, msg) => { if (!cond) problems.push(msg); };

  need(typeof config.name === 'string' && config.name.trim(), 'name: must be a non-empty text');
  try {
    new Intl.DateTimeFormat('en', { timeZone: config.timezone });
  } catch {
    problems.push(`timezone: "${config.timezone}" is not a valid IANA time zone (e.g. "Europe/Berlin")`);
  }
  need(/^[A-Z]{3}$/.test(config.currency || ''), 'currency: must be a 3-letter code like "EUR"');
  need(/^[1-9]\d{0,3}$/.test(config.defaultCountryCode || ''), 'defaultCountryCode: digits only, e.g. "49"');
  need(typeof config.publicBaseUrl === 'string', 'publicBaseUrl: must be a text (may be empty)');
  need(isInt(config.slotIntervalMinutes, 5, 240), 'slotIntervalMinutes: whole number 5–240');
  need(isInt(config.reservationDurationMinutes, 15, 600), 'reservationDurationMinutes: whole number 15–600');
  need(isInt(config.minLeadMinutes, 0, 1440), 'minLeadMinutes: whole number 0–1440');
  need(isInt(config.bookingHorizonDays, 1, 730), 'bookingHorizonDays: whole number 1–730');
  need(isInt(config.maxGuests, 1, 100), 'maxGuests: whole number 1–100');
  need(isInt(config.maxActiveReservationsPerPhonePerDay, 1, 50), 'maxActiveReservationsPerPhonePerDay: whole number 1–50');
  need(isInt(config.preorderCutoffMinutes, 0, 10080), 'preorderCutoffMinutes: whole number 0–10080');
  need(isInt(config.noShowAfterMinutes, 0, 600), 'noShowAfterMinutes: whole number 0–600');
  need(isInt(config.anonymizeAfterDays, 1, 3650), 'anonymizeAfterDays: whole number 1–3650');
  need(isInt(config.deleteAfterDays, 1, 3650), 'deleteAfterDays: whole number 1–3650');
  need(config.deleteAfterDays >= config.anonymizeAfterDays, 'deleteAfterDays must be >= anonymizeAfterDays');

  const hours = config.openingHours || {};
  for (const day of WEEKDAY_KEYS) {
    const windows = hours[day];
    if (!Array.isArray(windows)) { problems.push(`openingHours.${day}: must be a list (use [] for closed)`); continue; }
    windows.forEach((w, i) => {
      const open = Array.isArray(w) ? toMinutes(w[0]) : null;
      const close = Array.isArray(w) ? toMinutes(w[1]) : null;
      if (open === null || close === null) problems.push(`openingHours.${day}[${i}]: use ["HH:MM", "HH:MM"]`);
      else if (close - open < config.reservationDurationMinutes) {
        problems.push(`openingHours.${day}[${i}]: window shorter than one reservation (${config.reservationDurationMinutes} min)`);
      }
    });
  }
  need(Array.isArray(config.closedDates) && config.closedDates.every(isValidDateString), 'closedDates: list of "YYYY-MM-DD"');

  const tables = Array.isArray(config.tables) ? config.tables : [];
  need(tables.length > 0, 'tables: at least one table is needed');
  const tableIds = new Set();
  for (const t of tables) {
    need(typeof t.id === 'string' && /^[A-Za-z0-9-]{1,10}$/.test(t.id), `tables: invalid id "${t.id}"`);
    need(!tableIds.has(t.id), `tables: duplicate id "${t.id}"`);
    tableIds.add(t.id);
    need(isInt(t.seats, 1, 100), `tables.${t.id}.seats: whole number 1–100`);
    need(isInt(t.minGuests, 1, 100) && t.minGuests <= t.seats, `tables.${t.id}.minGuests: 1..seats`);
    need(typeof t.area === 'string' && t.area, `tables.${t.id}.area: text needed`);
  }
  const biggest = Math.max(0, ...tables.map((t) => t.seats || 0));
  need(config.maxGuests <= biggest, `maxGuests (${config.maxGuests}) is larger than the biggest table (${biggest})`);

  // Menu
  const catIds = new Set();
  for (const c of menu.categories || []) {
    need(typeof c.id === 'string' && c.id, 'menu.categories: id needed');
    need(c.name && c.name.en && c.name.de, `menu.categories.${c.id}: name.en and name.de needed`);
    catIds.add(c.id);
  }
  const itemIds = new Set();
  for (const it of menu.items || []) {
    need(typeof it.id === 'string' && /^[a-z0-9-]{1,40}$/.test(it.id), `menu.items: invalid id "${it.id}"`);
    need(!itemIds.has(it.id), `menu.items: duplicate id "${it.id}"`);
    itemIds.add(it.id);
    need(catIds.has(it.category), `menu.items.${it.id}: unknown category "${it.category}"`);
    need(isInt(it.priceCents, 0, 1000000), `menu.items.${it.id}.priceCents: whole number of cents`);
    need(it.name && it.name.en && it.name.de, `menu.items.${it.id}: name.en and name.de needed`);
    need(it.description && typeof it.description.en === 'string' && typeof it.description.de === 'string',
      `menu.items.${it.id}: description.en and description.de needed`);
    need(Array.isArray(it.allergens) && it.allergens.every((a) => ALLERGENS.includes(a)),
      `menu.items.${it.id}.allergens: only ${ALLERGENS.join(', ')}`);
    need([null, 'vegetarian', 'vegan'].includes(it.diet ?? null), `menu.items.${it.id}.diet: null, "vegetarian" or "vegan"`);
    need(typeof it.available === 'boolean', `menu.items.${it.id}.available: true or false`);
  }

  return problems;
}

export function loadConfig(rootDir) {
  const config = readJson(path.join(rootDir, 'config', 'restaurant.json'));
  const menu = readJson(path.join(rootDir, 'config', 'menu.json'));
  const problems = validateConfig(config, menu);
  if (problems.length) {
    throw new Error('Configuration problems:\n  - ' + problems.join('\n  - '));
  }
  return { config, menu };
}
