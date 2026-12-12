// "My reservation": the guest proves ownership with reservation ID + phone number.
// Then they can see the booking, change the preorder, cancel, and – once the waiter
// has checked them in – order food from the table.

import { h, clear } from '../dom.js';
import { t, formatMoney, formatTime } from '../i18n.js';
import { post, newKey } from '../api.js';
import { session, readJson, reservationUrl } from '../util.js';
import { LIMITS, extractReservationId, normalizePhone } from '../shared/rules.js';
import { encodeQr } from '../qr.js';
import {
  notice, errorText, field, detailsList, reservationRows, statusBadge, orderBadge,
  linesList, menuPicker, cartItems, confirmDialog, qrSvg, loading
} from '../components.js';

let auth = null;          // { id, phone } – or { token } from the waiter's guest QR code
let current = null;       // latest reservation data from the server
let orderCart = {};       // dishes chosen for the next order at the table
let orderKey = null;      // idempotency key for that order
let editPreorder = null;  // cart while the preorder is being changed, otherwise null

function forget() {
  auth = null;
  current = null;
  orderCart = {};
  orderKey = null;
  editPreorder = null;
  session.remove('manage');
}

export function renderManage(env, prefillId = '') {
  const { root, config, menu } = env;
  if (!auth) auth = readJson(session, 'manage');
  if (prefillId && auth && auth.id !== prefillId) forget();

  const heading = h('h1', { tabindex: '-1' }, t('manage.title'));
  const body = h('div');
  root.append(heading, body);

  const form = { id: prefillId || '', phone: '', errors: {} };
  let msg = null;
  let busy = false;

  function draw() {
    if (!env.alive()) return;
    clear(body);
    if (auth && current) body.append(viewReservation());
    else if (auth && !current) body.append(loading());
    else body.append(viewForm());
  }

  function setMessage(type, text) {
    msg = type ? { type, text } : null;
  }

  async function refresh(silent = false) {
    if (!auth) return;
    const r = await post('/api/customer/lookup', auth);
    if (!env.alive() || !auth) return;
    if (r.ok) {
      const changed = JSON.stringify(r.data.reservation) !== JSON.stringify(current);
      current = r.data.reservation;
      // Do not rebuild the page while the guest is choosing dishes.
      const composing = editPreorder !== null || cartItems(orderCart).length > 0;
      if (!silent || (changed && !composing)) draw();
    } else if (r.error.code === 'NO_MATCH' || r.error.code === 'LINK_INVALID') {
      forget();
      setMessage('error', t('error.' + r.error.code));
      draw();
    } else if (!silent) {
      setMessage('error', errorText(r.error));
      if (!current) forget();
      draw();
    }
  }

  // ---------- form: ID + phone ----------

  function viewForm() {
    const idInput = h('input', {
      type: 'text', id: 'm-id', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false',
      maxlength: 120, value: form.id, placeholder: 'K7Q2-M9XD', onInput: (e) => { form.id = e.target.value; }
    });
    const phoneInput = h('input', {
      type: 'tel', id: 'm-phone', autocomplete: 'tel', inputmode: 'tel', maxlength: LIMITS.phoneRawMax,
      value: form.phone, onInput: (e) => { form.phone = e.target.value; }
    });

    async function onSubmit(e) {
      e.preventDefault();
      if (busy) return;
      const errors = {};
      const id = extractReservationId(form.id);
      if (!id) errors.id = 'ID_INVALID';
      if (!form.phone.trim()) errors.phone = 'PHONE_REQUIRED';
      else if (!normalizePhone(form.phone, config.defaultCountryCode)) errors.phone = 'INVALID_PHONE';
      form.errors = errors;
      setMessage(null);
      if (Object.keys(errors).length) {
        draw();
        const bad = body.querySelector('[aria-invalid="true"]');
        if (bad) bad.focus();
        return;
      }
      busy = true;
      draw();
      const r = await post('/api/customer/lookup', { id, phone: form.phone });
      busy = false;
      if (!env.alive()) return;
      if (r.ok) {
        auth = { id, phone: form.phone };
        session.set('manage', JSON.stringify(auth));
        current = r.data.reservation;
        form.phone = '';
        draw();
        heading.focus();
      } else {
        setMessage('error', errorText(r.error));
        draw();
      }
    }

    return h('section', { class: 'card' },
      h('p', null, t('manage.intro')),
      msg ? notice(msg.type, msg.text) : null,
      h('form', { novalidate: true, id: 'manage-form', onSubmit },
        h('div', { class: 'form-grid two' },
          field({ id: 'm-id', label: t('manage.id'), control: idInput, error: form.errors.id, hint: t('manage.idHint') }),
          field({ id: 'm-phone', label: t('book.phone'), control: phoneInput, error: form.errors.phone, hint: t('manage.phoneHint') })),
        h('button', { type: 'submit', class: 'btn btn-primary', id: 'm-open', disabled: busy }, busy ? t('common.pleaseWait') : t('manage.open'))));
  }

  // ---------- the reservation ----------

  async function cancelReservation() {
    const yes = await confirmDialog({
      title: t('manage.cancelTitle'),
      text: t('manage.cancelText', { id: current.id }),
      confirmLabel: t('manage.cancelConfirm'),
      danger: true
    });
    if (!yes || busy) return;
    busy = true;
    const r = await post('/api/customer/cancel', auth);
    busy = false;
    if (!env.alive()) return;
    if (r.ok) {
      current = r.data.reservation;
      setMessage('success', t('manage.cancelledNow'));
    } else {
      setMessage('error', errorText(r.error));
      await refresh(true);
    }
    draw();
    heading.focus();
  }

  async function savePreorder() {
    if (busy) return;
    busy = true;
    const r = await post('/api/customer/preorder', { ...auth, items: cartItems(editPreorder) });
    busy = false;
    if (!env.alive()) return;
    if (r.ok) {
      current = r.data.reservation;
      editPreorder = null;
      setMessage('success', t('manage.preorderSaved'));
    } else {
      setMessage('error', errorText(r.error));
      if (r.error.code === 'PREORDER_LOCKED') editPreorder = null;
    }
    draw();
  }

  async function sendOrder() {
    if (busy) return;
    const items = cartItems(orderCart);
    if (!items.length) {
      setMessage('error', t('field.EMPTY_ORDER'));
      draw();
      return;
    }
    if (!orderKey) orderKey = newKey();
    busy = true;
    draw();
    const r = await post('/api/customer/orders', { ...auth, items, idempotencyKey: orderKey });
    busy = false;
    if (!env.alive()) return;
    if (r.ok) {
      current = r.data.reservation;
      orderCart = {};
      orderKey = null;
      setMessage('success', t('manage.orderSent'));
    } else {
      setMessage('error', `${errorText(r.error)} ${r.status === 0 ? t('book.retryHint') : ''}`.trim());
      if (r.error.code === 'NOT_CHECKED_IN') await refresh(true);
    }
    draw();
    window.scrollTo(0, 0);
  }

  function statusInfo(status) {
    const map = {
      checked_in: ['success', 'manage.checkedInInfo'],
      cancelled: ['warning', 'manage.cancelledInfo'],
      completed: ['info', 'manage.completedInfo'],
      no_show: ['warning', 'manage.noShowInfo']
    };
    return map[status] ? notice(map[status][0], t(map[status][1])) : null;
  }

  function viewReservation() {
    const r = current;
    const p = r.permissions;
    const wrap = h('div');
    if (msg) wrap.append(notice(msg.type, msg.text));
    wrap.append(statusInfo(r.status) || '');

    // Booking details + QR code (the waiter can scan it on arrival).
    wrap.append(h('section', { class: 'card' },
      h('div', { class: 'row-between' }, h('h2', null, t('manage.yourReservation')), statusBadge(r.status)),
      h('p', null, t('confirm.idLabel'), ': ', h('strong', { id: 'manage-id' }, r.id)),
      detailsList(reservationRows(r)),
      r.status === 'booked'
        ? h('figure', { class: 'qr qr-small' }, qrSvg(encodeQr(reservationUrl(config, r.id), 'M'), t('confirm.qrAlt', { id: r.id })), h('figcaption', null, t('confirm.qrCaption')))
        : null));

    // Preorder
    if (r.preorder || r.status === 'booked') {
      const pre = h('section', { class: 'card' }, h('h2', null, t('manage.preorderTitle')));
      if (editPreorder) {
        pre.append(
          menuPicker({ menu, cart: editPreorder, allergens: r.allergens, currency: config.currency, idPrefix: 'edit' }),
          h('div', { class: 'actions' },
            h('button', { type: 'button', class: 'btn btn-primary', id: 'save-preorder', disabled: busy, onClick: savePreorder }, t('manage.savePreorder')),
            h('button', { type: 'button', class: 'btn btn-secondary', onClick: () => { editPreorder = null; draw(); } }, t('common.cancel'))));
      } else {
        pre.append(r.preorder ? linesList(r.preorder.lines, r.preorder.totalCents, config.currency) : h('p', null, t('book.noPreorder')));
        if (p.canEditPreorder) {
          pre.append(h('button', {
            type: 'button', class: 'btn btn-secondary', id: 'edit-preorder',
            onClick: () => {
              editPreorder = {};
              for (const l of (r.preorder ? r.preorder.lines : [])) editPreorder[l.itemId] = l.qty;
              setMessage(null);
              draw();
            }
          }, r.preorder ? t('manage.changePreorder') : t('manage.addPreorder')));
        } else if (r.status === 'booked') {
          pre.append(h('p', { class: 'hint' }, t('manage.preorderLocked', { minutes: config.preorderCutoffMinutes })));
        }
      }
      wrap.append(pre);
    }

    // Ordering at the table
    if (p.canOrder) {
      wrap.append(h('section', { class: 'card' },
        h('h2', null, t('manage.orderTitle')),
        h('p', { class: 'hint' }, t('manage.orderIntro')),
        menuPicker({ menu, cart: orderCart, allergens: r.allergens, currency: config.currency, idPrefix: 'order' }),
        h('div', { class: 'actions' },
          h('button', { type: 'button', class: 'btn btn-primary btn-lg', id: 'send-order', disabled: busy, onClick: sendOrder },
            busy ? t('common.pleaseWait') : t('manage.sendOrder')))));
    } else if (r.status === 'booked') {
      wrap.append(h('section', { class: 'card' }, h('h2', null, t('manage.orderTitle')), h('p', null, t('manage.orderLater'))));
    }

    if (r.orders.length) {
      const list = h('section', { class: 'card' }, h('h2', null, t('manage.ordersTitle')));
      for (const o of r.orders) {
        list.append(h('div', { class: 'review-section' },
          h('div', { class: 'row-between' }, h('strong', null, formatTime(o.createdAt, config.timezone)), orderBadge(o.status)),
          linesList(o.lines, o.totalCents, config.currency)));
      }
      wrap.append(list);
    }

    const bill = (r.preorder ? r.preorder.totalCents : 0) + r.orders.reduce((sum, o) => sum + o.totalCents, 0);
    if (bill > 0) {
      wrap.append(h('p', { class: 'total card' }, h('span', null, t('manage.billTotal')), h('span', null, formatMoney(bill, config.currency))));
    }

    const actions = h('div', { class: 'actions' });
    if (p.canCancel) {
      actions.append(h('button', { type: 'button', class: 'btn btn-danger', id: 'cancel-booking', disabled: busy, onClick: cancelReservation }, t('manage.cancel')));
    } else if (r.status === 'booked') {
      wrap.append(h('p', { class: 'hint' }, t('manage.cancelTooLate')));
    }
    actions.append(h('button', {
      type: 'button', class: 'btn btn-secondary', id: 'manage-close',
      onClick: () => { forget(); setMessage(null); draw(); heading.focus(); }
    }, t('manage.close')));
    wrap.append(actions);
    return wrap;
  }

  // ---------- start ----------
  if (auth && !current) refresh();
  else if (auth && current) refresh(true);
  draw();

  // Keep the page up to date (e.g. the waiter checks the guest in, an order is served).
  const timer = setInterval(() => {
    if (auth && document.visibilityState === 'visible') refresh(true);
  }, 15000);
  return () => clearInterval(timer);
}

// ---------- guest QR code from the waiter: #/join/<token> ----------
// Logs the guests in to their visit (only while checked in) and shows the order page.
// The secret is taken out of the address bar so it does not stay in the browser history.
export function renderJoin(env, rawToken) {
  let token = '';
  try { token = decodeURIComponent(rawToken || ''); } catch { token = ''; }
  forget();
  auth = { token };
  session.set('manage', JSON.stringify(auth));
  if (window.history && window.history.replaceState) window.history.replaceState(null, '', '#/manage');
  return renderManage(env);
}
