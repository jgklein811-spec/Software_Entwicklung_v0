// Waiter area: login, reservations of the day, check-in (workflow step 7), table orders.

import { h, clear, append } from '../dom.js';
import { t, formatDate, formatTime, formatDateTime, formatMoney, guestsText } from '../i18n.js';
import { get, post } from '../api.js';
import { session, enc, guestLoginUrl } from '../util.js';
import { addDays, isValidDateString } from '../shared/time.js';
import { extractReservationId } from '../shared/rules.js';
import {
  notice, errorText, field, loading, statusBadge, orderBadge, allergenList,
  linesList, confirmDialog, detailsList, tableText, guestQrDialog
} from '../components.js';
import { renderManage } from './manage.js';
import { floorPlan, guestPlan } from '../floorplan.js';

const REFRESH_MS = 15000;
let staffDate = null;
let showAll = false;

function goToLogin() {
  session.set('staffReturn', window.location.hash);
  window.location.hash = '#/staff/login';
}

// ---------- login ----------

export function renderStaffLogin(env) {
  const { root } = env;
  const state = { username: 'waiter', password: '', error: null, busy: false };
  const heading = h('h1', { tabindex: '-1' }, t('staff.loginTitle'));
  const body = h('section', { class: 'card' });
  root.append(heading, body);

  function draw() {
    if (!env.alive()) return;
    clear(body);
    const user = h('input', { type: 'text', id: 's-user', autocomplete: 'username', value: state.username, onInput: (e) => { state.username = e.target.value; } });
    const pass = h('input', { type: 'password', id: 's-pass', autocomplete: 'current-password', onInput: (e) => { state.password = e.target.value; } });
    append(body, [
      state.error ? notice('error', state.error) : null,
      h('form', {
        novalidate: true,
        onSubmit: async (e) => {
          e.preventDefault();
          if (state.busy) return;
          state.busy = true;
          const r = await post('/api/staff/login', { username: state.username, password: state.password });
          state.busy = false;
          if (!env.alive()) return;
          if (r.ok) {
            const back = session.get('staffReturn');
            session.remove('staffReturn');
            const safeBack = back && (back.startsWith('#/staff/r/') || back.startsWith('#/r/')) ? back : '#/staff';
            window.location.hash = safeBack;
          } else {
            state.error = errorText(r.error);
            state.password = '';
            draw();
            body.querySelector('#s-pass').focus();
          }
        }
      },
      field({ id: 's-user', label: t('staff.username'), control: user }),
      field({ id: 's-pass', label: t('staff.password'), control: pass }),
      h('button', { type: 'submit', class: 'btn btn-primary', id: 's-login' }, t('staff.login'))),
      h('p', { class: 'hint' }, t('staff.loginHint'))]);
  }
  draw();
}

function staffHeader(env, title) {
  const logout = h('button', {
    type: 'button', class: 'btn btn-secondary btn-small', id: 's-logout',
    onClick: async () => {
      await post('/api/staff/logout');
      window.location.hash = '#/staff/login';
    }
  }, t('staff.logout'));
  return h('div', { class: 'row-between' }, h('h1', { tabindex: '-1' }, title), logout);
}

async function doAction(env, id, action, onDone) {
  if (action === 'cancel' || action === 'noshow' || action === 'complete') {
    const yes = await confirmDialog({
      title: t('staff.confirmTitle.' + action),
      text: t('staff.confirmText.' + action, { id }),
      confirmLabel: t('staff.action.' + action),
      danger: action !== 'complete'
    });
    if (!yes) return onDone(null);
  }
  const r = await post(`/api/staff/reservations/${enc(id)}/${action}`);
  if (r.status === 401) return goToLogin();
  if (r.ok && action === 'checkin') showGuestQr(env, r.data.reservation);
  onDone(r.ok ? null : errorText(r.error));
}

// After check-in (reservation or walk-in) the waiter shows this QR code at the table.
// The guests scan it and are logged in to their own page – no ID or phone number needed.
function showGuestQr(env, r) {
  if (!r || !r.guestToken) return;
  guestQrDialog({
    title: t('guestQr.title', { table: r.table.id }),
    url: guestLoginUrl(env.config, r.guestToken),
    onRenew: async () => {
      const res = await post(`/api/staff/reservations/${enc(r.id)}/guest-link`);
      if (res.status === 401) { goToLogin(); return null; }
      return res.ok && res.data.reservation.guestToken ? guestLoginUrl(env.config, res.data.reservation.guestToken) : null;
    }
  });
}

// ---------- walk-in: guests without a reservation ----------
// The waiter enters the number of guests, picks a free table on the plan and seats them.
function walkInSection(env, onSeated) {
  const { config } = env;
  let guests = 2;
  let tableId = null;
  let tables = null;
  let freeIds = [];
  let error = null;
  let busy = false;

  const guestsInput = h('select', {
    id: 'w-guests',
    onChange: (e) => { guests = Number(e.target.value); tableId = null; loadTables(); }
  }, Array.from({ length: config.maxGuests }, (_, i) => h('option', { value: i + 1, selected: i + 1 === guests }, guestsText(i + 1))));
  const nameInput = h('input', { type: 'text', id: 'w-name', maxlength: 80, autocomplete: 'off', placeholder: t('walkin.namePlaceholder') });
  const planBox = h('div', { id: 'w-plan' });
  const errorBox = h('div');
  const seatBtn = h('button', { type: 'submit', class: 'btn btn-primary', id: 'w-seat' }, t('walkin.seat'));

  function drawPlan() {
    clear(planBox);
    clear(errorBox);
    if (error) errorBox.append(notice('error', error));
    if (!tables) { planBox.append(loading()); return; }
    if (!freeIds.length) planBox.append(notice('info', t('walkin.noTable')));
    planBox.append(guestPlan({ tables, freeIds, guests, selectedId: tableId, selectedLabel: t('walkin.selected'), onSelect: (id) => { tableId = id; } }));
    seatBtn.disabled = busy || !freeIds.length;
  }

  async function loadTables() {
    if (!Number.isInteger(guests) || guests < 1 || guests > config.maxGuests) {
      error = t('field.INVALID_GUESTS');
      tables = tables || [];
      freeIds = [];
      return drawPlan();
    }
    const res = await get('/api/staff/walk-in-tables?guests=' + guests);
    if (!env.alive()) return undefined;
    if (res.status === 401) return goToLogin();
    if (res.ok) {
      tables = res.data.tables;
      freeIds = res.data.freeIds;
      error = null;
      if (!freeIds.includes(tableId)) tableId = freeIds[0] || null;
    } else {
      error = errorText(res.error);
    }
    return drawPlan();
  }

  async function onSubmit(e) {
    e.preventDefault();
    if (busy) return undefined;
    if (!tableId) { error = t('walkin.chooseTable'); return drawPlan(); }
    busy = true;
    seatBtn.disabled = true;
    const res = await post('/api/staff/walk-ins', { guests, tableId, name: nameInput.value });
    busy = false;
    if (res.status === 401) return goToLogin();
    if (res.ok) {
      error = null;
      nameInput.value = '';
      details.open = false;
      showGuestQr(env, res.data.reservation);
      onSeated();
    } else {
      error = errorText(res.error);
    }
    return loadTables();
  }

  const details = h('details', { class: 'card walkin', id: 'walkin' },
    h('summary', null, h('strong', null, t('walkin.title')), ' – ', t('walkin.summary')),
    h('form', { novalidate: true, id: 'walkin-form', onSubmit },
      h('div', { class: 'form-grid two' },
        field({ id: 'w-guests', label: t('label.guests'), control: guestsInput }),
        field({ id: 'w-name', label: t('walkin.name'), control: nameInput, hint: t('walkin.nameHint') })),
      h('p', null, t('walkin.chooseTable')),
      planBox,
      errorBox,
      seatBtn));
  details.addEventListener('toggle', () => { if (details.open) loadTables(); });
  return details;
}

function actionButtons(env, r, onDone) {
  const order = ['checkin', 'complete', 'noshow', 'cancel'];
  return order.filter((a) => r.allowedActions.includes(a)).map((a) => h('button', {
    type: 'button',
    class: `btn btn-small ${a === 'checkin' || a === 'complete' ? 'btn-primary' : 'btn-danger'}`,
    id: `act-${a}-${r.id}`,
    onClick: (e) => {
      e.currentTarget.disabled = true;
      doAction(env, r.id, a, onDone);
    }
  }, t('staff.action.' + a)));
}

// ---------- dashboard ----------

export function renderStaffDashboard(env) {
  const { root, config } = env;
  if (!staffDate) staffDate = config.today;
  let data = null;
  let orders = [];
  let error = null;
  let updatedAt = null;

  root.append(staffHeader(env, t('staff.dashboardTitle')));

  // Toolbar is built once; only the lists below are redrawn on refresh,
  // so a waiter typing an ID is not interrupted by the automatic update.
  const dateInput = h('input', { type: 'date', id: 's-date', value: staffDate, onChange: (e) => setDate(e.target.value) });
  const lookupInput = h('input', { type: 'search', id: 's-lookup', placeholder: 'K7Q2-M9XD', autocomplete: 'off' });
  const lookupError = h('p', { class: 'field-error', id: 's-lookup-error', hidden: true }, t('field.ID_INVALID'));
  root.append(
    h('div', { class: 'toolbar' },
      h('button', { type: 'button', class: 'btn btn-secondary btn-small', 'aria-label': t('staff.prevDay'), onClick: () => setDate(addDays(staffDate, -1)) }, '←'),
      field({ id: 's-date', label: t('label.date'), control: dateInput }),
      h('button', { type: 'button', class: 'btn btn-secondary btn-small', 'aria-label': t('staff.nextDay'), onClick: () => setDate(addDays(staffDate, 1)) }, '→'),
      h('button', { type: 'button', class: 'btn btn-secondary btn-small', onClick: () => setDate(config.today) }, t('staff.today'))),
    h('form', {
      class: 'toolbar', novalidate: true,
      onSubmit: (e) => {
        e.preventDefault();
        const id = extractReservationId(lookupInput.value);
        lookupError.hidden = Boolean(id);
        if (!id) {
          lookupInput.setAttribute('aria-invalid', 'true');
          lookupInput.focus();
          return;
        }
        window.location.hash = '#/staff/r/' + id;
      }
    },
    field({ id: 's-lookup', label: t('staff.lookup'), control: lookupInput, hint: t('staff.lookupHint') }),
    h('button', { type: 'submit', class: 'btn btn-primary', id: 's-lookup-btn' }, t('staff.open'))),
    lookupError);
  lookupInput.setAttribute('aria-describedby', 's-lookup-hint s-lookup-error');

  root.append(walkInSection(env, () => { if (staffDate !== config.today) setDate(config.today); else load(); }));

  const body = h('div');
  root.append(body);

  async function load() {
    const [res, ord] = await Promise.all([
      get('/api/staff/reservations?date=' + enc(staffDate)),
      get('/api/staff/orders')
    ]);
    if (!env.alive()) return;
    if (res.status === 401 || ord.status === 401) return goToLogin();
    if (res.ok && ord.ok) {
      if (res.data.date !== staffDate) return; // answer for a date the waiter already left
      data = res.data;
      orders = ord.data.orders;
      error = null;
      updatedAt = new Date();
    } else {
      error = errorText((res.ok ? ord : res).error);
    }
    draw();
  }

  function setDate(d) {
    if (!isValidDateString(d)) return;
    staffDate = d;
    dateInput.value = d;
    data = null;
    draw();
    load();
  }

  function draw() {
    if (!env.alive()) return;
    clear(body);
    if (error) body.append(notice('error', error));

    // Floor plan of the day: one look shows which tables are free, reserved or seated.
    if (data && data.tables) body.append(floorPlan(data.tables, data.reservations, config.currency));

    // Open orders from tables
    if (orders.length) {
      const box = h('section', { class: 'card' }, h('h2', null, t('staff.openOrders', { n: orders.length })));
      for (const o of orders) {
        box.append(h('div', { class: 'order-card' },
          h('div', { class: 'row-between' },
            h('strong', null, `${t('table.label', { id: o.tableId })} · ${o.reservation ? o.reservation.name : ''} · ${formatTime(o.createdAt, config.timezone)}`),
            orderBadge(o.status)),
          o.reservation && o.reservation.allergens.length
            ? h('p', { class: 'flag-allergen' }, '⚠ ' + t('label.allergens') + ': ' + allergenList(o.reservation.allergens))
            : null,
          linesList(o.lines, o.totalCents, config.currency),
          h('div', { class: 'res-actions' },
            h('button', {
              type: 'button', class: 'btn btn-primary btn-small', id: 'served-' + o.id,
              onClick: async (e) => {
                e.currentTarget.disabled = true;
                const r = await post(`/api/staff/orders/${enc(o.id)}/served`);
                if (r.status === 401) return goToLogin();
                if (!r.ok) error = errorText(r.error);
                return load();
              }
            }, t('staff.markServed')))));
      }
      body.append(box);
    }

    const list = h('section', { class: 'card' });
    list.append(h('div', { class: 'row-between' },
      h('h2', null, t('staff.reservationsFor', { date: formatDate(staffDate, 'long') })),
      h('label', { class: 'check', for: 's-all' },
        h('input', { type: 'checkbox', id: 's-all', checked: showAll, onChange: (e) => { showAll = e.target.checked; draw(); } }),
        h('span', null, t('staff.showAll')))));

    if (!data) {
      list.append(loading());
    } else {
      list.append(h('p', { class: 'summary-stats' },
        h('span', null, h('strong', null, String(data.summary.reservations)), ' ', t('staff.statReservations')),
        h('span', null, h('strong', null, String(data.summary.guests)), ' ', t('staff.statGuests')),
        h('span', null, h('strong', null, String(data.summary.checkedIn)), ' ', t('staff.statCheckedIn'))));
      const rows = data.reservations.filter((r) => showAll || r.status === 'booked' || r.status === 'checked_in');
      if (!rows.length) list.append(h('p', { class: 'muted' }, t('staff.noReservations')));
      const ul = h('ul', { class: 'res-list' });
      for (const r of rows) {
        const inactive = !(r.status === 'booked' || r.status === 'checked_in');
        const flags = [];
        if (r.allergens.length) flags.push(h('span', { class: 'flag-allergen' }, '⚠ ' + allergenList(r.allergens)));
        if (r.preorder) flags.push(h('span', null, '🍽 ' + t('staff.hasPreorder', { n: r.preorder.lines.reduce((sum, l) => sum + l.qty, 0) })));
        if (r.notes) flags.push(h('span', null, '📝 ' + r.notes));
        ul.append(h('li', { class: 'res-row' + (inactive ? ' inactive' : ''), id: 'row-' + r.id },
          h('div', { class: 'res-top' },
            h('span', { class: 'res-time' }, r.time),
            h('span', { class: 'res-table' }, r.table.id),
            h('span', null, guestsText(r.guests)),
            h('strong', null, r.name),
            r.walkIn ? h('span', { class: 'badge badge-walkin' }, t('walkin.badge')) : null,
            statusBadge(r.status)),
          flags.length ? h('div', { class: 'res-flags' }, flags) : null,
          h('div', { class: 'res-actions' },
            actionButtons(env, r, (err) => { if (err) error = err; load(); }),
            h('a', { class: 'btn btn-secondary btn-small', href: '#/staff/r/' + r.id }, t('staff.details')))));
      }
      list.append(ul);
      if (updatedAt) list.append(h('p', { class: 'updated' }, t('staff.updated', { time: formatTime(updatedAt.toISOString()) })));
    }
    body.append(list);
  }

  draw();
  load();
  const timer = setInterval(() => { if (document.visibilityState === 'visible') load(); }, REFRESH_MS);
  return () => clearInterval(timer);
}

// ---------- one reservation (after lookup / QR scan) ----------

export function renderStaffDetail(env, rawId) {
  const { root, config } = env;
  const id = extractReservationId(rawId || '');
  root.append(h('p', null, h('a', { href: '#/staff' }, '← ' + t('staff.backToList'))));
  const body = h('div');
  root.append(body);
  let r = null;
  let error = null;
  let notFound = false;

  async function load() {
    if (!id) { notFound = true; draw(); return; }
    const res = await get('/api/staff/reservations/' + enc(id));
    if (!env.alive()) return;
    if (res.status === 401) return goToLogin();
    if (res.ok) { r = res.data.reservation; notFound = false; }
    else if (res.status === 404) notFound = true;
    else error = errorText(res.error);
    draw();
  }

  function draw() {
    if (!env.alive()) return;
    clear(body);
    if (notFound) {
      body.append(h('h1', { tabindex: '-1' }, t('staff.notFoundTitle')), notice('error', t('staff.notFound', { id: rawId || '' })));
      return;
    }
    if (!r) {
      body.append(h('h1', { tabindex: '-1' }, t('staff.reservation', { id: id || '' })), error ? notice('error', error) : loading());
      return;
    }
    append(body, [
      h('div', { class: 'row-between' }, h('h1', { tabindex: '-1' }, t('staff.reservation', { id: r.id })), statusBadge(r.status)),
      error ? notice('error', error) : null,
      r.date !== config.today && r.status === 'booked' ? notice('info', t('staff.otherDay', { date: formatDate(r.date, 'long') })) : null,
      h('div', { class: 'facts' },
        fact(t('label.time'), r.time),
        fact(t('label.table'), r.table.id),
        fact(t('label.guests'), String(r.guests)),
        fact(t('label.date'), formatDate(r.date, 'short'))),
      r.allergens.length ? h('div', { class: 'allergen-alert', role: 'note' }, '⚠ ' + t('label.allergens') + ': ' + allergenList(r.allergens)) : null,
      h('section', { class: 'card' },
        detailsList([
          [t('label.name'), r.name],
          [t('label.phone'), r.phone ? h('a', { href: 'tel:' + r.phone.replace(/[^\d+]/g, '') }, r.phone) : ''],
          [t('label.table'), tableText(r.table)],
          [t('label.notes'), r.notes]
        ]),
        h('div', { class: 'res-actions', id: 'detail-actions' },
          r.status === 'checked_in' && r.guestToken
            ? h('button', { type: 'button', class: 'btn btn-secondary btn-small', id: 'show-guest-qr', onClick: () => showGuestQr(env, r) }, t('guestQr.show'))
            : null,
          actionButtons(env, r, (err) => { error = err; load(); })))]);

    if (r.preorder) {
      body.append(h('section', { class: 'card' }, h('h2', null, t('manage.preorderTitle')), linesList(r.preorder.lines, r.preorder.totalCents, config.currency)));
    }
    if (r.orders.length) {
      const sec = h('section', { class: 'card' }, h('h2', null, t('manage.ordersTitle')));
      for (const o of r.orders) {
        sec.append(h('div', { class: 'review-section' },
          h('div', { class: 'row-between' }, h('strong', null, formatTime(o.createdAt, config.timezone)), orderBadge(o.status)),
          linesList(o.lines, o.totalCents, config.currency),
          o.status === 'new'
            ? h('button', {
              type: 'button', class: 'btn btn-primary btn-small', id: 'served-' + o.id,
              onClick: async (e) => {
                e.currentTarget.disabled = true;
                const res = await post(`/api/staff/orders/${enc(o.id)}/served`);
                if (res.status === 401) return goToLogin();
                error = res.ok ? null : errorText(res.error);
                return load();
              }
            }, t('staff.markServed'))
            : null));
      }
      body.append(sec);
    }
    const bill = (r.preorder ? r.preorder.totalCents : 0) + r.orders.reduce((s, o) => s + o.totalCents, 0);
    if (bill) body.append(h('p', { class: 'total card' }, h('span', null, t('manage.billTotal')), h('span', null, formatMoney(bill, config.currency))));

    const history = h('ul', { class: 'history' });
    for (const ev of r.history) {
      history.append(h('li', null, `${formatDateTime(ev.at, config.timezone)} – ${t('history.' + ev.action)} (${ev.by.startsWith('staff:') ? ev.by.slice(6) : t('history.byGuest')})`));
    }
    body.append(h('section', { class: 'card' }, h('h2', null, t('staff.history')), history));
  }

  function fact(label, value) {
    return h('div', { class: 'fact' }, h('span', { class: 'label' }, label), h('span', { class: 'value' }, value));
  }

  draw();
  load();
  const timer = setInterval(() => { if (document.visibilityState === 'visible') load(); }, REFRESH_MS);
  return () => clearInterval(timer);
}

// ---------- QR code link: #/r/<ID> ----------
// Waiter (logged in) → check-in page. Anybody else → "my reservation" with the ID filled in.
export async function renderQrEntry(env, rawId) {
  const id = extractReservationId(rawId || '');
  env.root.append(loading());
  const me = await get('/api/staff/me');
  if (!env.alive()) return undefined;
  clear(env.root);
  if (me.ok && id) return renderStaffDetail(env, id);
  return renderManage(env, id || '');
}

