// Business rules of the restaurant – the heart of the application.
// Everything here is plain JavaScript without HTTP, so it is easy to test.
//
// Reservation status (state machine):
//
//   booked ──check in (waiter, on the day)──► checked_in ──complete (waiter)──► completed
//     │ ├──cancel (guest before start, or waiter)──► cancelled
//     │ └──no-show (waiter, 15 min after start)───► no_show
//
// Only "booked" and "checked_in" reservations block a table.

import crypto from 'node:crypto';
import {
  ALLERGENS, LIMITS, ID_ALPHABET, cleanText, normalizePhone,
  normalizeReservationId, validateName, validateNotes
} from '../public/js/shared/rules.js';
import {
  isValidDateString, toMinutes, fromMinutes, dayNumber, addDays,
  weekdayKey, absMinutes, nowInZone
} from './time.js';

const ACTIVE = new Set(['booked', 'checked_in']);
const KEY_RE = /^[A-Za-z0-9-]{8,100}$/;

// Every rule returns either { ok: true, ... } or this shape.
const fail = (status, code, extra = {}) => ({ ok: false, status, error: { code, ...extra } });

function randomCode(length) {
  let s = '';
  for (let i = 0; i < length; i++) s += ID_ALPHABET[crypto.randomInt(ID_ALPHABET.length)];
  return s;
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

export function createDomain({ config, menu, store, clock = () => new Date() }) {
  const data = store.data;
  const duration = config.reservationDurationMinutes;
  const tablesById = new Map(config.tables.map((t) => [t.id, t]));
  const itemsById = new Map(menu.items.map((i) => [i.id, i]));

  // ---------- Indexes (fast lookups, rebuilt from the saved data at start) ----------
  const byId = new Map();
  const byDate = new Map();
  const ordersByReservation = new Map();
  const ordersById = new Map();

  function indexReservation(r) {
    byId.set(r.id, r);
    if (!byDate.has(r.date)) byDate.set(r.date, []);
    byDate.get(r.date).push(r);
  }
  function indexOrder(o) {
    ordersById.set(o.id, o);
    if (!ordersByReservation.has(o.reservationId)) ordersByReservation.set(o.reservationId, []);
    ordersByReservation.get(o.reservationId).push(o);
  }
  // Guest links: a random secret per visit, shown as a QR code by the waiter.
  // Whoever scans it can see this visit and order from the table without logging in.
  const byGuestToken = new Map();
  function rebuildIndexes() {
    byId.clear(); byDate.clear(); ordersByReservation.clear(); ordersById.clear(); byGuestToken.clear();
    data.reservations.forEach(indexReservation);
    data.reservations.forEach((r) => { if (r.guestToken) byGuestToken.set(r.guestToken, r.id); });
    data.orders.forEach(indexOrder);
  }
  rebuildIndexes();

  const now = () => nowInZone(config.timezone, clock());
  const isActive = (r) => ACTIVE.has(r.status);
  const isSuitable = (table, guests) => guests >= table.minGuests && guests <= table.seats;
  const startAbs = (r) => absMinutes(r.date, toMinutes(r.time));
  const publicTable = (t) => ({ id: t.id, seats: t.seats, area: t.area });

  // ---------- Opening hours and time slots ----------

  // All start times of a day (minutes after midnight). A reservation must END before closing.
  function openingSlots(date) {
    if (config.closedDates.includes(date)) return [];
    const windows = config.openingHours[weekdayKey(date)] || [];
    const out = new Set();
    for (const [open, close] of windows) {
      const o = toMinutes(open);
      const c = toMinutes(close);
      for (let m = o; m + duration <= c; m += config.slotIntervalMinutes) out.add(m);
    }
    return [...out].sort((a, b) => a - b);
  }

  // Which slots can still be booked on this date (not in the past, not too short notice)?
  function dayInfo(date, n = now()) {
    if (!isValidDateString(date)) return { status: 'INVALID_DATE', slots: [] };
    const diff = dayNumber(date) - dayNumber(n.date);
    if (diff < 0) return { status: 'PAST', slots: [] };
    if (diff > config.bookingHorizonDays) return { status: 'BEYOND_HORIZON', slots: [] };
    const all = openingSlots(date);
    if (!all.length) return { status: 'CLOSED', slots: [] };
    const bookable = all.filter((m) => absMinutes(date, m) >= n.abs + config.minLeadMinutes);
    if (!bookable.length) return { status: 'NO_SLOTS_LEFT', slots: [] };
    return { status: 'OPEN', slots: bookable };
  }

  function nextOpenDate(n = now()) {
    for (let i = 0; i <= config.bookingHorizonDays; i++) {
      const d = addDays(n.date, i);
      if (dayInfo(d, n).status === 'OPEN') return d;
    }
    return null;
  }

  // ---------- Tables ----------

  // A table is blocked if an active reservation on it overlaps in time.
  // Example with 90 min duration: a booking at 19:00 blocks 18:00, 18:30, 19:00, 19:30, 20:00.
  function isTableFree(tableId, date, startMin) {
    for (const r of byDate.get(date) || []) {
      if (r.tableId !== tableId || !isActive(r)) continue;
      if (Math.abs(toMinutes(r.time) - startMin) < duration) return false;
    }
    return true;
  }

  function freeTables(date, startMin, guests) {
    return config.tables
      .filter((t) => isSuitable(t, guests) && isTableFree(t.id, date, startMin))
      .sort((a, b) => a.seats - b.seats || a.id.localeCompare(b.id, 'en', { numeric: true }));
  }

  // Workflow step 3a: no table free -> suggest the nearest free time slots.
  // First the same day (closest to the wished time), otherwise the following days.
  function suggestions(date, startMin, guests, n = now(), limit = 4) {
    const out = [];
    if (!isValidDateString(date) || !Number.isInteger(guests)) return out;
    const byDistance = (slots) => [...slots].sort((a, b) => Math.abs(a - startMin) - Math.abs(b - startMin) || a - b);

    const info = dayInfo(date, n);
    if (info.status === 'OPEN') {
      for (const m of byDistance(info.slots)) {
        if (m === startMin) continue;
        if (freeTables(date, m, guests).length) out.push({ date, time: fromMinutes(m) });
        if (out.length >= limit) break;
      }
    }
    if (out.length === 0) {
      const base = dayNumber(date) < dayNumber(n.date) ? addDays(n.date, -1) : date;
      for (let i = 1; i <= 14 && out.length < 3; i++) {
        const day = addDays(base, i);
        const di = dayInfo(day, n);
        if (di.status === 'BEYOND_HORIZON') break;
        if (di.status !== 'OPEN') continue;
        const best = byDistance(di.slots).find((m) => freeTables(day, m, guests).length > 0);
        if (best !== undefined) out.push({ date: day, time: fromMinutes(best) });
      }
    }
    return out;
  }

  // ---------- Menu lines (preorder and orders at the table) ----------

  // The client only sends item IDs and quantities. Prices always come from the menu
  // on the server – a manipulated browser cannot change what something costs.
  // Prices are copied into the order ("snapshot"), so a later price change on the
  // menu does not change orders that already exist. Money is counted in whole cents
  // to avoid rounding errors (0.1 + 0.2 !== 0.3 in JavaScript).
  function buildLines(items) {
    if (items === undefined || items === null) return { lines: [], totalCents: 0 };
    if (!Array.isArray(items)) return { error: 'INVALID_ITEMS' };
    if (items.length > LIMITS.linesMax) return { error: 'TOO_MANY_ITEMS' };
    const qty = new Map();
    for (const it of items) {
      const item = it && typeof it.itemId === 'string' ? itemsById.get(it.itemId) : undefined;
      if (!item || !item.available) return { error: 'INVALID_ITEM' };
      if (!Number.isInteger(it.qty) || it.qty < 1 || it.qty > LIMITS.qtyMax) return { error: 'INVALID_QTY' };
      qty.set(item.id, (qty.get(item.id) || 0) + it.qty);
    }
    const lines = [];
    for (const [itemId, q] of qty) {
      if (q > LIMITS.qtyMax) return { error: 'INVALID_QTY' };
      const item = itemsById.get(itemId);
      lines.push({
        itemId,
        name: { en: item.name.en, de: item.name.de },
        unitPriceCents: item.priceCents,
        qty: q,
        lineTotalCents: item.priceCents * q,
        allergens: [...item.allergens]
      });
    }
    return { lines, totalCents: lines.reduce((sum, l) => sum + l.lineTotalCents, 0) };
  }

  // ---------- Creating a reservation (workflow steps 2–6) ----------

  function validateReservationInput(body) {
    const b = body && typeof body === 'object' ? body : {};
    const fields = {};

    const date = b.date;
    if (!isValidDateString(date)) fields.date = 'INVALID_DATE';
    const startMin = typeof b.time === 'string' && b.time !== '24:00' ? toMinutes(b.time) : null;
    if (startMin === null) fields.time = 'INVALID_TIME';
    const guests = b.guests;
    if (!Number.isInteger(guests) || guests < 1 || guests > config.maxGuests) fields.guests = 'INVALID_GUESTS';

    const table = typeof b.tableId === 'string' ? tablesById.get(b.tableId) : undefined;
    if (!table) fields.tableId = 'INVALID_TABLE';
    else if (!fields.guests && !isSuitable(table, guests)) fields.tableId = 'TABLE_NOT_SUITABLE';

    const name = validateName(b.name);
    if (name.error) fields.name = name.error;

    const phone = cleanText(typeof b.phone === 'string' ? b.phone : '');
    let phoneNormalized = null;
    if (!phone) fields.phone = 'PHONE_REQUIRED';
    else {
      phoneNormalized = normalizePhone(phone, config.defaultCountryCode);
      if (!phoneNormalized) fields.phone = 'INVALID_PHONE';
    }

    let allergens = [];
    if (b.allergens !== undefined && b.allergens !== null) {
      if (!Array.isArray(b.allergens) || !b.allergens.every((a) => ALLERGENS.includes(a))) fields.allergens = 'INVALID_ALLERGEN';
      else allergens = ALLERGENS.filter((a) => b.allergens.includes(a)); // removes duplicates, fixed order
    }
    // Allergies are health data (GDPR Art. 9): we only store them with explicit consent.
    if (allergens.length && b.allergenConsent !== true) fields.allergenConsent = 'CONSENT_REQUIRED';

    const notes = validateNotes(typeof b.notes === 'string' ? b.notes : '');
    if (notes.error) fields.notes = notes.error;

    const pre = buildLines(b.preorder);
    if (pre.error) fields.preorder = pre.error;

    if (b.idempotencyKey !== undefined && (typeof b.idempotencyKey !== 'string' || !KEY_RE.test(b.idempotencyKey))) {
      fields.idempotencyKey = 'INVALID_KEY';
    }

    if (Object.keys(fields).length) return { fields };
    return {
      value: {
        date, time: b.time, startMin, guests, tableId: table.id,
        name: name.value, phone, phoneNormalized, allergens,
        notes: notes.value, preorder: pre, lang: b.lang === 'de' ? 'de' : 'en'
      }
    };
  }

  function bookingHash(v) {
    const essence = [v.date, v.time, v.guests, v.tableId, v.name, v.phoneNormalized, v.allergens, v.notes,
      v.preorder.lines.map((l) => [l.itemId, l.qty])];
    return crypto.createHash('sha256').update(JSON.stringify(essence)).digest('hex');
  }

  function generateReservationId() {
    for (;;) {
      const s = randomCode(8);
      const id = s.slice(0, 4) + '-' + s.slice(4);
      if (!byId.has(id)) return id;
    }
  }

  // IMPORTANT: this function contains no "await". Node.js runs it from start to end
  // without interruption, so "check if the table is free" and "save the booking"
  // happen as one step. Two guests clicking at the same millisecond can therefore
  // never both get the same table.
  function createReservation(body) {
    const n = now();
    const v = validateReservationInput(body);
    if (v.fields) return fail(400, 'VALIDATION', { fields: v.fields });
    const value = v.value;
    const key = body.idempotencyKey;
    const hash = bookingHash(value);

    // Same request sent twice (double click, network retry)? Return the first result.
    if (key) {
      const prev = data.idempotency['r:' + key];
      if (prev) {
        if (prev.hash !== hash) return fail(409, 'IDEMPOTENCY_CONFLICT');
        const existing = byId.get(prev.id);
        if (existing) return { ok: true, status: 200, reservation: existing, replay: true };
      }
    }

    const info = dayInfo(value.date, n);
    if (info.status !== 'OPEN') {
      return fail(422, 'SLOT_UNAVAILABLE', { reason: info.status, suggestions: suggestions(value.date, value.startMin, value.guests, n) });
    }
    if (!info.slots.includes(value.startMin)) {
      const reason = openingSlots(value.date).includes(value.startMin) ? 'TOO_SOON' : 'INVALID_TIME';
      return fail(422, 'SLOT_UNAVAILABLE', { reason, suggestions: suggestions(value.date, value.startMin, value.guests, n) });
    }

    const samePhone = (byDate.get(value.date) || [])
      .filter((r) => isActive(r) && r.phoneNormalized === value.phoneNormalized).length;
    if (samePhone >= config.maxActiveReservationsPerPhonePerDay) {
      return fail(409, 'PHONE_LIMIT', { limit: config.maxActiveReservationsPerPhonePerDay });
    }

    if (!isTableFree(value.tableId, value.date, value.startMin)) {
      const tables = freeTables(value.date, value.startMin, value.guests).map(publicTable);
      return fail(409, 'TABLE_TAKEN', {
        tables,
        suggestions: tables.length ? [] : suggestions(value.date, value.startMin, value.guests, n)
      });
    }

    const ts = clock().toISOString();
    const r = {
      id: generateReservationId(),
      date: value.date,
      time: value.time,
      guests: value.guests,
      tableId: value.tableId,
      name: value.name,
      phone: value.phone,
      phoneNormalized: value.phoneNormalized,
      allergens: value.allergens,
      allergenConsent: value.allergens.length > 0,
      notes: value.notes,
      preorder: value.preorder.lines.length
        ? { lines: value.preorder.lines, totalCents: value.preorder.totalCents, updatedAt: ts }
        : null,
      status: 'booked',
      lang: value.lang,
      createdAt: ts,
      updatedAt: ts,
      history: [{ at: ts, action: 'created', by: 'customer' }]
    };
    data.reservations.push(r);
    indexReservation(r);
    if (key) data.idempotency['r:' + key] = { id: r.id, hash, at: ts };
    return { ok: true, status: 201, reservation: r };
  }

  // ---------- Ownership: reservation ID + phone number ----------

  // Returns the reservation only if BOTH the ID and the phone number match.
  // The caller must not tell the user which of the two was wrong.
  function findOwned(idRaw, phoneRaw) {
    const id = normalizeReservationId(idRaw);
    const phone = typeof phoneRaw === 'string' ? normalizePhone(phoneRaw, config.defaultCountryCode) : null;
    if (!id || !phone) return { id, reservation: null };
    const r = byId.get(id);
    if (!r || !r.phoneNormalized || !safeEqual(r.phoneNormalized, phone)) return { id, reservation: null };
    return { id, reservation: r };
  }

  function customerPermissions(r, n = now()) {
    return {
      canCancel: r.status === 'booked' && n.abs < startAbs(r),
      canEditPreorder: r.status === 'booked' && n.abs <= startAbs(r) - config.preorderCutoffMinutes,
      canOrder: r.status === 'checked_in'
    };
  }

  function staffActions(r, n = now()) {
    const actions = [];
    if (r.status === 'booked') {
      if (r.date === n.date) actions.push('checkin');
      if (n.abs >= startAbs(r) + config.noShowAfterMinutes) actions.push('noshow');
      actions.push('cancel');
    } else if (r.status === 'checked_in') {
      actions.push('complete');
    }
    return actions;
  }

  function record(r, action, by) {
    const ts = clock().toISOString();
    r.updatedAt = ts;
    r.history.push({ at: ts, action, by });
  }

  function customerCancel(r) {
    if (r.status !== 'booked') return fail(409, 'INVALID_STATE', { status: r.status });
    if (!customerPermissions(r).canCancel) return fail(409, 'CANCEL_TOO_LATE');
    r.status = 'cancelled';
    record(r, 'cancelled', 'customer');
    return { ok: true, status: 200, reservation: r };
  }

  function customerSetPreorder(r, items) {
    if (!customerPermissions(r).canEditPreorder) return fail(409, 'PREORDER_LOCKED');
    const pre = buildLines(items);
    if (pre.error) return fail(400, 'VALIDATION', { fields: { preorder: pre.error } });
    r.preorder = pre.lines.length ? { lines: pre.lines, totalCents: pre.totalCents, updatedAt: clock().toISOString() } : null;
    record(r, 'preorder_updated', 'customer');
    return { ok: true, status: 200, reservation: r };
  }

  function customerPlaceOrder(r, items, key) {
    if (key !== undefined && (typeof key !== 'string' || !KEY_RE.test(key))) {
      return fail(400, 'VALIDATION', { fields: { idempotencyKey: 'INVALID_KEY' } });
    }
    if (r.status !== 'checked_in') return fail(409, 'NOT_CHECKED_IN', { status: r.status });
    const built = buildLines(items);
    if (built.error) return fail(400, 'VALIDATION', { fields: { items: built.error } });
    if (!built.lines.length) return fail(400, 'VALIDATION', { fields: { items: 'EMPTY_ORDER' } });
    const hash = crypto.createHash('sha256')
      .update(JSON.stringify([r.id, built.lines.map((l) => [l.itemId, l.qty])])).digest('hex');
    if (key) {
      const prev = data.idempotency['o:' + key];
      if (prev) {
        if (prev.hash !== hash) return fail(409, 'IDEMPOTENCY_CONFLICT');
        const existing = ordersById.get(prev.id);
        if (existing) return { ok: true, status: 200, order: existing, reservation: r, replay: true };
      }
    }
    const ts = clock().toISOString();
    const order = {
      id: 'O-' + randomCode(10),
      reservationId: r.id,
      tableId: r.tableId,
      lines: built.lines,
      totalCents: built.totalCents,
      status: 'new',
      createdAt: ts,
      servedAt: null
    };
    data.orders.push(order);
    indexOrder(order);
    if (key) data.idempotency['o:' + key] = { id: order.id, hash, at: ts };
    record(r, 'order_placed', 'customer');
    return { ok: true, status: 201, order, reservation: r };
  }

  // ---------- Waiter actions ----------

  const ACTION_TO_STATUS = { checkin: 'checked_in', complete: 'completed', noshow: 'no_show', cancel: 'cancelled' };

  function staffAction(r, action, username) {
    if (!ACTION_TO_STATUS[action]) return fail(404, 'NOT_FOUND');
    const n = now();
    if (!staffActions(r, n).includes(action)) {
      let code = 'INVALID_STATE';
      if (r.status === 'booked' && action === 'checkin') code = 'NOT_TODAY';
      if (r.status === 'booked' && action === 'noshow') code = 'TOO_EARLY';
      return fail(409, code, { status: r.status });
    }
    r.status = ACTION_TO_STATUS[action];
    if (r.status === 'checked_in') issueGuestToken(r);
    else revokeGuestToken(r);
    record(r, action, 'staff:' + username);
    return { ok: true, status: 200, reservation: r };
  }

  // ---------- Guest link (QR code shown by the waiter) ----------

  function issueGuestToken(r) {
    revokeGuestToken(r);
    r.guestToken = crypto.randomBytes(18).toString('base64url'); // 144 random bits, cannot be guessed
    byGuestToken.set(r.guestToken, r.id);
    return r.guestToken;
  }

  function revokeGuestToken(r) {
    if (r.guestToken) byGuestToken.delete(r.guestToken);
    delete r.guestToken;
  }

  // Only valid while the guests are checked in. After "guests have left" the link stops working.
  function findByGuestToken(token) {
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{20,60}$/.test(token)) return null;
    const r = byId.get(byGuestToken.get(token));
    return r && r.status === 'checked_in' && r.guestToken === token ? r : null;
  }

  function staffRenewGuestToken(r, username) {
    if (r.status !== 'checked_in') return fail(409, 'INVALID_STATE', { status: r.status });
    issueGuestToken(r);
    record(r, 'guest_link_renewed', 'staff:' + username);
    return { ok: true, status: 200, reservation: r };
  }

  // ---------- Walk-in guests (no reservation) ----------

  // Is the restaurant open right now (inside one of today's opening windows)?
  function isOpenNow(n) {
    if (config.closedDates.includes(n.date)) return false;
    return (config.openingHours[weekdayKey(n.date)] || [])
      .some(([open, close]) => n.minutes >= toMinutes(open) && n.minutes < toMinutes(close));
  }

  // Tables that fit the group and are free from now on for a whole reservation duration.
  // A table with a reservation in the next 90 minutes is not free for a walk-in.
  function walkInTables(guests, n = now()) {
    return config.tables
      .filter((t) => isSuitable(t, guests) && isTableFree(t.id, n.date, n.minutes))
      .map((t) => t.id);
  }

  function createWalkIn(body, username) {
    const b = body && typeof body === 'object' ? body : {};
    const fields = {};
    const guests = b.guests;
    if (!Number.isInteger(guests) || guests < 1 || guests > config.maxGuests) fields.guests = 'INVALID_GUESTS';
    const table = typeof b.tableId === 'string' ? tablesById.get(b.tableId) : undefined;
    if (!table) fields.tableId = 'INVALID_TABLE';
    else if (!fields.guests && !isSuitable(table, guests)) fields.tableId = 'TABLE_NOT_SUITABLE';
    let name = cleanText(typeof b.name === 'string' ? b.name : '');
    if (name.length > LIMITS.nameMax) fields.name = 'NAME_LENGTH';
    if (Object.keys(fields).length) return fail(400, 'VALIDATION', { fields });
    if (!name) name = 'Walk-in';

    const n = now();
    if (!isOpenNow(n)) return fail(409, 'CLOSED_NOW');
    if (!isTableFree(table.id, n.date, n.minutes)) {
      return fail(409, 'TABLE_TAKEN', { freeIds: walkInTables(guests, n) });
    }
    const ts = clock().toISOString();
    const r = {
      id: generateReservationId(),
      date: n.date,
      time: fromMinutes(n.minutes),
      guests,
      tableId: table.id,
      name,
      phone: '',
      phoneNormalized: null,
      allergens: [],
      allergenConsent: false,
      notes: '',
      preorder: null,
      status: 'checked_in',
      walkIn: true,
      lang: 'en',
      createdAt: ts,
      updatedAt: ts,
      history: [{ at: ts, action: 'walk_in', by: 'staff:' + username }]
    };
    data.reservations.push(r);
    indexReservation(r);
    issueGuestToken(r);
    return { ok: true, status: 201, reservation: r };
  }

  function staffMarkServed(orderId, username) {
    const order = ordersById.get(orderId);
    if (!order) return fail(404, 'NOT_FOUND');
    if (order.status !== 'new') return fail(409, 'INVALID_STATE', { status: order.status });
    order.status = 'served';
    order.servedAt = clock().toISOString();
    const r = byId.get(order.reservationId);
    if (r) record(r, 'order_served', 'staff:' + username);
    return { ok: true, status: 200, order };
  }

  // ---------- What each audience is allowed to see ----------

  const orderView = (o) => ({
    id: o.id, tableId: o.tableId, lines: o.lines, totalCents: o.totalCents,
    status: o.status, createdAt: o.createdAt, servedAt: o.servedAt
  });

  function customerView(r, n = now()) {
    const table = tablesById.get(r.tableId);
    return {
      id: r.id,
      date: r.date,
      time: r.time,
      guests: r.guests,
      table: table ? publicTable(table) : { id: r.tableId, seats: null, area: null },
      name: r.name,
      phone: r.phone,
      allergens: r.allergens,
      notes: r.notes,
      preorder: r.preorder,
      status: r.status,
      createdAt: r.createdAt,
      orders: (ordersByReservation.get(r.id) || []).map(orderView),
      permissions: customerPermissions(r, n)
    };
  }

  function staffView(r, n = now()) {
    return {
      ...customerView(r, n), history: r.history, allowedActions: staffActions(r, n), anonymized: !!r.anonymized,
      walkIn: !!r.walkIn, guestToken: r.status === 'checked_in' ? r.guestToken || null : null
    };
  }

  function staffDay(date) {
    const n = now();
    const list = [...(byDate.get(date) || [])].sort((a, b) =>
      a.time.localeCompare(b.time) || a.tableId.localeCompare(b.tableId, 'en', { numeric: true }));
    const active = list.filter(isActive);
    return {
      date,
      tables: config.tables.map(publicTable),
      reservations: list.map((r) => staffView(r, n)),
      summary: {
        reservations: active.length,
        guests: active.reduce((sum, r) => sum + r.guests, 0),
        checkedIn: list.filter((r) => r.status === 'checked_in').length
      }
    };
  }

  function openOrders() {
    return data.orders
      .filter((o) => o.status === 'new')
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((o) => {
        const r = byId.get(o.reservationId);
        return {
          ...orderView(o),
          reservation: r ? { id: r.id, name: r.name, date: r.date, time: r.time, tableId: r.tableId, allergens: r.allergens } : null
        };
      });
  }

  function publicConfig() {
    const n = now();
    return {
      name: config.name,
      timezone: config.timezone,
      currency: config.currency,
      defaultCountryCode: config.defaultCountryCode,
      maxGuests: config.maxGuests,
      bookingHorizonDays: config.bookingHorizonDays,
      reservationDurationMinutes: config.reservationDurationMinutes,
      preorderCutoffMinutes: config.preorderCutoffMinutes,
      openingHours: config.openingHours,
      closedDates: config.closedDates.filter((d) => d >= n.date),
      publicBaseUrl: config.publicBaseUrl || '',
      today: n.date,
      nowMinutes: n.minutes,
      nextOpenDate: nextOpenDate(n),
      allergens: ALLERGENS,
      // For the floor plan in the booking form: the room, not who sits where.
      tables: config.tables.map((tb) => ({ ...publicTable(tb), minGuests: tb.minGuests }))
    };
  }

  function publicMenu() {
    return {
      categories: menu.categories,
      items: menu.items.filter((i) => i.available).map((i) => ({
        id: i.id, category: i.category, name: i.name, description: i.description,
        priceCents: i.priceCents, allergens: i.allergens, diet: i.diet ?? null
      }))
    };
  }

  // ---------- Data protection: anonymise and delete old data ----------
  function runRetention() {
    const n = now();
    let anonymized = 0;
    let deleted = 0;
    const kept = [];
    const deletedIds = new Set();
    for (const r of data.reservations) {
      const age = dayNumber(n.date) - dayNumber(r.date);
      if (age > config.deleteAfterDays) { deleted++; deletedIds.add(r.id); continue; }
      if (age > config.anonymizeAfterDays && !r.anonymized) {
        r.name = '—';
        r.phone = '';
        r.phoneNormalized = null;
        r.allergens = [];
        r.allergenConsent = false;
        r.notes = '';
        r.anonymized = true;
        revokeGuestToken(r);
        anonymized++;
      }
      kept.push(r);
    }
    if (deleted) {
      data.reservations = kept;
      data.orders = data.orders.filter((o) => !deletedIds.has(o.reservationId));
    }
    // Idempotency keys are only needed for a short time (retries).
    let purged = 0;
    const cutoff = clock().getTime() - 2 * 86400000;
    for (const [key, entry] of Object.entries(data.idempotency)) {
      if (!entry || Date.parse(entry.at) < cutoff) { delete data.idempotency[key]; purged++; }
    }
    if (deleted) rebuildIndexes();
    return { anonymized, deleted, purged, changed: anonymized + deleted + purged > 0 };
  }

  // Safety net used by tests and the load test: no table may be double booked.
  function findConflicts() {
    const conflicts = [];
    for (const [date, list] of byDate) {
      const active = list.filter(isActive);
      for (let i = 0; i < active.length; i++) {
        for (let j = i + 1; j < active.length; j++) {
          const a = active[i];
          const b = active[j];
          if (a.tableId === b.tableId && Math.abs(toMinutes(a.time) - toMinutes(b.time)) < duration) {
            conflicts.push({ date, tableId: a.tableId, a: a.id, b: b.id });
          }
        }
      }
    }
    return conflicts;
  }

  return {
    now,
    dayInfo,
    nextOpenDate,
    openingSlots,
    freeTables: (date, startMin, guests) => freeTables(date, startMin, guests).map(publicTable),
    suggestions,
    createReservation,
    findOwned,
    findByGuestToken,
    staffRenewGuestToken,
    walkInTables,
    createWalkIn,
    findById: (id) => byId.get(normalizeReservationId(id) || '') || null,
    customerView,
    staffView,
    customerCancel,
    customerSetPreorder,
    customerPlaceOrder,
    staffAction,
    staffMarkServed,
    staffDay,
    openOrders,
    publicConfig,
    publicMenu,
    runRetention,
    findConflicts
  };
}
