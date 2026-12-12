// Floor plan for the waiter dashboard: every table drawn in its room area,
// coloured by what is happening there on the chosen day.
//
//   free      – no open reservation left for this day
//   reserved  – the next reservation that has not arrived yet
//   seated    – guests are checked in (shows the bill so far and new orders)

import { h } from './dom.js';
import { t, formatMoney } from './i18n.js';

const ZONE_ORDER = ['window', 'corner', 'main'];

function shapeFor(seats) {
  if (seats <= 2) return 'round';
  if (seats <= 4) return 'square';
  return 'long';
}

// What the plan shows for one table.
export function tableState(tableId, reservations) {
  const mine = reservations
    .filter((r) => r.table.id === tableId && (r.status === 'booked' || r.status === 'checked_in'))
    .sort((a, b) => a.time.localeCompare(b.time));
  const seated = mine.find((r) => r.status === 'checked_in');
  const shown = seated || mine[0] || null;
  const later = shown ? mine.filter((r) => r !== shown && r.status === 'booked').length : 0;
  if (!shown) return { state: 'free', reservation: null, later: 0 };
  return { state: seated ? 'seated' : 'reserved', reservation: shown, later };
}

function chairs(seats, shape) {
  if (shape === 'long') {
    const top = Math.ceil(seats / 2);
    const row = (n, cls) => h('span', { class: 'tbl-chairs ' + cls, 'aria-hidden': 'true' },
      Array.from({ length: n }, () => h('span', { class: 'chair' })));
    return [row(top, 'tbl-chairs--top'), row(seats - top, 'tbl-chairs--bottom')];
  }
  // Round and square tables: chairs evenly around the table, starting on the left.
  return Array.from({ length: seats }, (_, i) => {
    const el = h('span', { class: 'chair chair--around', 'aria-hidden': 'true' });
    el.style.setProperty('--a', `${270 + (360 / seats) * i}deg`);
    return el;
  });
}

// The drawn table: shape by number of seats, chairs around it.
function tableFigure(table, dot = false) {
  const shape = shapeFor(table.seats);
  const figure = h('span', { class: `tbl-fig tbl-fig--${shape}` },
    chairs(table.seats, shape),
    h('span', { class: 'tbl-shape' },
      h('span', { class: 'tbl-id' }, table.id),
      h('span', { class: 'tbl-seats' }, t('table.seats', { n: table.seats }))),
    dot ? h('span', { class: 'tbl-dot', 'aria-hidden': 'true' }) : null);
  if (shape === 'long') figure.style.setProperty('--len', String(Math.ceil(table.seats / 2)));
  return figure;
}

// The room: one zone per area (window, corner, main …), each with its tables.
function planRoom(tables, tile) {
  const areas = [...new Set(tables.map((tb) => tb.area))]
    .sort((a, b) => (ZONE_ORDER.indexOf(a) + 1 || 99) - (ZONE_ORDER.indexOf(b) + 1 || 99));
  return h('div', { class: 'plan-room' }, areas.map((area) => h('div', { class: `plan-zone plan-zone--${area}` },
    h('h3', { class: 'plan-zone-name' }, t('plan.zone.' + area)),
    h('div', { class: 'plan-tables' }, tables.filter((tb) => tb.area === area).map(tile)))));
}

function tableTile(table, info, currency) {
  const shape = shapeFor(table.seats);
  const r = info.reservation;
  const newOrders = r ? r.orders.filter((o) => o.status === 'new').length : 0;
  const bill = r ? (r.preorder ? r.preorder.totalCents : 0) + r.orders.reduce((s, o) => s + o.totalCents, 0) : 0;
  const preorderItems = r && r.preorder ? r.preorder.lines.reduce((s, l) => s + l.qty, 0) : 0;

  const lines = [h('span', { class: 'tbl-state' }, t('plan.' + info.state))];
  if (r) lines.push(h('span', { class: 'tbl-who' }, r.name), h('span', { class: 'tbl-time' }, r.time));
  if (info.state === 'seated' && bill) lines.push(h('span', { class: 'tbl-extra tbl-money' }, t('plan.bill', { amount: formatMoney(bill, currency) })));
  if (info.state === 'reserved' && preorderItems) lines.push(h('span', { class: 'tbl-extra' }, t('plan.preorder', { n: preorderItems })));
  if (r && r.allergens.length) lines.push(h('span', { class: 'tbl-extra tbl-allergen' }, '⚠ ' + t('label.allergens')));
  if (newOrders) lines.push(h('span', { class: 'tbl-flag' }, t('plan.newOrder')));
  if (info.later) lines.push(h('span', { class: 'tbl-extra tbl-later' }, t('plan.later', { n: info.later })));

  const figure = tableFigure(table, newOrders > 0);

  const cls = `tbl tbl--${info.state} tbl--${shape}`;
  return r
    ? h('a', { class: cls, href: '#/staff/r/' + r.id, id: 'plan-' + table.id }, figure, h('span', { class: 'tbl-info' }, lines))
    : h('div', { class: cls, id: 'plan-' + table.id }, figure, h('span', { class: 'tbl-info' }, lines));
}

export function floorPlan(tables, reservations, currency) {
  const infos = new Map(tables.map((tb) => [tb.id, tableState(tb.id, reservations)]));
  const count = (s) => [...infos.values()].filter((i) => i.state === s).length;

  const room = planRoom(tables, (tb) => tableTile(tb, infos.get(tb.id), currency));

  return h('section', { class: 'card plan', 'aria-labelledby': 'plan-title' },
    h('div', { class: 'row-between' },
      h('h2', { id: 'plan-title' }, t('plan.title')),
      h('p', { class: 'plan-counts' },
        h('span', { class: 'plan-count plan-count--free' }, h('strong', null, String(count('free'))), ' ', t('plan.countFree')),
        h('span', { class: 'plan-count plan-count--reserved' }, h('strong', null, String(count('reserved'))), ' ', t('plan.countReserved')),
        h('span', { class: 'plan-count plan-count--seated' }, h('strong', null, String(count('seated'))), ' ', t('plan.countSeated')))),
    room);
}

// Guest booking (step 2): the same room, free tables can be chosen.
// Tables that are booked or do not fit the party are shown, but cannot be chosen.
// No names or other guests' details are shown here.
export function guestPlan({ tables, freeIds, guests, selectedId, onSelect, selectedLabel }) {
  const free = new Set(freeIds);
  const room = planRoom(tables, (tb) => {
    const shape = shapeFor(tb.seats);
    const id = 'table-' + tb.id;
    let state = 'available';
    let reason = '';
    if (!free.has(tb.id)) {
      if (guests > tb.seats) { state = 'unfit'; reason = t('plan.guest.tooSmall'); }
      else if (tb.minGuests && guests < tb.minGuests) { state = 'unfit'; reason = t('plan.guest.fromGuests', { n: tb.minGuests }); }
      else { state = 'taken'; reason = t('plan.guest.taken'); }
    }
    const input = h('input', {
      type: 'radio', name: 'table', id, value: tb.id, class: 'visually-hidden',
      checked: state === 'available' && selectedId === tb.id,
      disabled: state !== 'available',
      onChange: () => onSelect(tb.id)
    });
    const info = state === 'available'
      ? [h('span', { class: 'tbl-state tbl-when-unchecked' }, t('plan.guest.available')),
        h('span', { class: 'tbl-state tbl-when-checked' }, '✓ ' + (selectedLabel || t('plan.guest.selected')))]
      : [h('span', { class: 'tbl-state' }, reason)];
    return h('label', { class: `tbl tbl--guest tbl--${state} tbl--${shape}`, for: id },
      input, tableFigure(tb), h('span', { class: 'tbl-info' }, info));
  });
  return h('div', { class: 'plan plan--guest' }, room);
}
