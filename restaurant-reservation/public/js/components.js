// Reusable pieces of the user interface.

import { h, append, clear, svg } from './dom.js';
import { t, formatDate, formatMoney, localized, guestsText } from './i18n.js';
import { LIMITS } from './shared/rules.js';
import { qrPathData, encodeQr } from './qr.js';

export function notice(type, text, ...extra) {
  // role="alert" makes screen readers announce errors immediately.
  return h('div', { class: `notice notice-${type}`, role: type === 'error' ? 'alert' : 'status' }, h('strong', null, text), ...extra);
}

export function loading(text) {
  return h('p', { class: 'loading', role: 'status' }, text || t('common.loading'));
}

// Turns an error from the server (or the network) into a sentence for the user.
export function errorText(error) {
  if (!error || !error.code) return t('error.GENERIC');
  if (error.code === 'RATE_LIMITED') {
    return t('error.RATE_LIMITED', { minutes: Math.max(1, Math.ceil((error.retryAfter || 60) / 60)) });
  }
  if (error.code === 'SLOT_UNAVAILABLE') return t('slot.' + (error.reason || 'INVALID_TIME'));
  if (error.code === 'PHONE_LIMIT') return t('error.PHONE_LIMIT', { limit: error.limit || 1 });
  const key = 'error.' + error.code;
  const text = t(key);
  return text === key ? t('error.GENERIC') : text;
}

export function statusBadge(status) {
  return h('span', { class: `badge status-${status}` }, t('status.' + status));
}

export function orderBadge(status) {
  return h('span', { class: `badge order-${status}` }, t('orderStatus.' + status));
}

export function tableText(table) {
  if (!table) return '';
  const parts = [t('table.label', { id: table.id })];
  if (table.seats) parts.push(t('table.seats', { n: table.seats }));
  if (table.area) parts.push(t('area.' + table.area));
  return parts.join(' · ');
}

export function allergenList(codes) {
  return codes.map((c) => t('allergen.' + c)).join(', ');
}

// A form field with label, optional hint and error – connected for screen readers.
export function field({ id, label, control, error, hint, errorParams }) {
  const describedBy = [];
  let hintEl = null;
  let errorEl = null;
  if (hint) {
    hintEl = h('p', { class: 'hint', id: id + '-hint' }, hint);
    describedBy.push(id + '-hint');
  }
  if (error) {
    errorEl = h('p', { class: 'field-error', id: id + '-error' }, t('field.' + error, errorParams));
    describedBy.push(id + '-error');
    control.setAttribute('aria-invalid', 'true');
  }
  if (describedBy.length) control.setAttribute('aria-describedby', describedBy.join(' '));
  return h('div', { class: 'field' + (error ? ' has-error' : '') }, h('label', { for: id }, label), hintEl, control, errorEl);
}

export function detailsList(rows) {
  const dl = h('dl', { class: 'details' });
  for (const [label, value] of rows) {
    if (value === null || value === undefined || value === '') continue;
    dl.append(h('dt', null, label), h('dd', null, value));
  }
  return dl;
}

export function reservationRows(r, { withPersonal = true } = {}) {
  const rows = [
    [t('label.date'), formatDate(r.date, 'long')],
    [t('label.time'), r.time],
    [t('label.guests'), guestsText(r.guests)],
    [t('label.table'), tableText(r.table)]
  ];
  if (withPersonal) {
    rows.push([t('label.name'), r.name], [t('label.phone'), r.phone]);
    rows.push([t('label.allergens'), r.allergens && r.allergens.length ? allergenList(r.allergens) : t('common.none')]);
    if (r.notes) rows.push([t('label.notes'), r.notes]);
  }
  return rows;
}

// List of ordered dishes with prices. lines: [{ name: {en,de}, qty, lineTotalCents }]
export function linesList(lines, totalCents, currency) {
  const list = h('ul', { class: 'lines' });
  for (const l of lines) {
    list.append(h('li', null, h('span', null, `${l.qty} × ${localized(l.name)}`), h('span', null, formatMoney(l.lineTotalCents, currency))));
  }
  return h('div', null, list, h('div', { class: 'total' }, h('span', null, t('common.total')), h('span', null, formatMoney(totalCents, currency))));
}

// Turns the cart object { itemId: qty } into request items / display lines.
export function cartItems(cart) {
  return Object.entries(cart).filter(([, qty]) => qty > 0).map(([itemId, qty]) => ({ itemId, qty }));
}

export function cartLines(cart, menu) {
  const lines = [];
  for (const { itemId, qty } of cartItems(cart)) {
    const item = menu.items.find((i) => i.id === itemId);
    if (!item) continue;
    lines.push({ itemId, name: item.name, qty, lineTotalCents: item.priceCents * qty, allergens: item.allergens });
  }
  return { lines, totalCents: lines.reduce((s, l) => s + l.lineTotalCents, 0) };
}

// Menu with + / − buttons. Dishes that contain one of the guest's allergens are marked.
export function menuPicker({ menu, cart, allergens = [], currency, onChange, idPrefix = 'menu' }) {
  const wrap = h('div', { class: 'menu' });
  const summary = h('div', { class: 'cart-summary', 'aria-live': 'polite' });

  function updateSummary() {
    clear(summary);
    const { lines, totalCents } = cartLines(cart, menu);
    if (!lines.length) {
      summary.append(h('span', { class: 'muted' }, t('menu.empty')));
      return;
    }
    summary.append(h('strong', null, t('menu.summary')), linesList(lines, totalCents, currency));
    const conflicts = lines.filter((l) => l.allergens.some((a) => allergens.includes(a)));
    if (conflicts.length) {
      summary.append(h('p', { class: 'menu-warning' }, t('menu.conflictSummary', { dishes: conflicts.map((l) => localized(l.name)).join(', ') })));
    }
  }

  for (const cat of menu.categories) {
    const items = menu.items.filter((i) => i.category === cat.id);
    if (!items.length) continue;
    wrap.append(h('h3', null, localized(cat.name)));
    const list = h('ul', { class: 'menu-list' });
    for (const item of items) {
      const name = localized(item.name);
      const conflicts = item.allergens.filter((a) => allergens.includes(a));
      const qtyEl = h('output', { class: 'qty', id: `${idPrefix}-qty-${item.id}` }, String(cart[item.id] || 0));
      const minus = h('button', {
        type: 'button', class: 'stepper', 'aria-label': t('menu.decrease', { dish: name }),
        disabled: !(cart[item.id] > 0), onClick: () => change(-1)
      }, '−');
      const plus = h('button', {
        type: 'button', class: 'stepper', 'aria-label': t('menu.increase', { dish: name }),
        id: `${idPrefix}-add-${item.id}`, disabled: (cart[item.id] || 0) >= LIMITS.qtyMax, onClick: () => change(1)
      }, '+');
      function change(delta) {
        const q = Math.max(0, Math.min(LIMITS.qtyMax, (cart[item.id] || 0) + delta));
        if (q) cart[item.id] = q; else delete cart[item.id];
        qtyEl.textContent = String(q);
        minus.disabled = q === 0;
        plus.disabled = q >= LIMITS.qtyMax;
        updateSummary();
        if (onChange) onChange();
      }
      list.append(h('li', { class: 'menu-item' + (conflicts.length ? ' has-conflict' : '') },
        h('div', null,
          h('div', { class: 'menu-name' }, name, ' ', item.diet ? h('span', { class: 'badge diet' }, t('diet.' + item.diet)) : null),
          item.description ? h('div', { class: 'menu-desc' }, localized(item.description)) : null,
          h('div', { class: 'menu-allergens' }, t('menu.allergens') + ': ' + (item.allergens.length ? allergenList(item.allergens) : t('common.none'))),
          conflicts.length ? h('div', { class: 'menu-warning' }, '⚠ ' + t('menu.conflict', { list: allergenList(conflicts) })) : null),
        h('div', { class: 'menu-side' },
          h('span', { class: 'price' }, formatMoney(item.priceCents, currency)),
          h('span', { class: 'stepper-group', role: 'group', 'aria-label': name }, minus, qtyEl, plus))));
    }
    wrap.append(list);
  }
  wrap.append(h('p', { class: 'hint' }, t('menu.allergenDisclaimer')));
  wrap.append(summary);
  updateSummary();
  return wrap;
}

// Accessible yes/no dialog. Falls back to window.confirm in very old browsers.
export function confirmDialog({ title, text, confirmLabel, danger = false }) {
  return new Promise((resolve) => {
    const dialog = h('dialog', { 'aria-labelledby': 'dlg-title' });
    if (typeof dialog.showModal !== 'function') {
      resolve(window.confirm(`${title}\n\n${text}`));
      return;
    }
    const close = (value) => { dialog.close(); dialog.remove(); resolve(value); };
    append(dialog, [
      h('h2', { id: 'dlg-title' }, title),
      h('p', null, text),
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'btn btn-secondary', id: 'dlg-no', onClick: () => close(false) }, t('common.no')),
        h('button', { type: 'button', class: danger ? 'btn btn-danger solid' : 'btn btn-primary', id: 'dlg-yes', onClick: () => close(true) }, confirmLabel))
    ]);
    dialog.addEventListener('cancel', (e) => { e.preventDefault(); close(false); });
    document.body.append(dialog);
    dialog.showModal();
    dialog.querySelector('#dlg-no').focus();
  });
}

// Dialog for the waiter: QR code the guests scan to open their own page and order.
// onRenew (optional) asks the server for a new code; it returns the new link or null.
export function guestQrDialog({ title, url, onRenew }) {
  const dialog = h('dialog', { 'aria-labelledby': 'gq-title', class: 'guest-qr-dialog', id: 'guest-qr-dialog' });
  const box = h('div', { class: 'guest-qr' });
  const link = h('p', { class: 'guest-qr-link muted' });
  const show = (u) => {
    clear(box);
    box.append(qrSvg(encodeQr(u), t('guestQr.alt')));
    link.textContent = u;
    link.dataset.url = u;
  };
  const close = () => { dialog.close(); dialog.remove(); };
  append(dialog, [
    h('h2', { id: 'gq-title' }, title),
    h('p', null, t('guestQr.intro')),
    box,
    link,
    h('p', { class: 'muted' }, t('guestQr.note')),
    h('div', { class: 'actions' },
      onRenew ? h('button', {
        type: 'button', class: 'btn btn-secondary', id: 'gq-renew',
        onClick: async (e) => {
          const btn = e.currentTarget;
          btn.disabled = true;
          const u = await onRenew();
          btn.disabled = false;
          if (u) show(u);
        }
      }, t('guestQr.renew')) : null,
      h('button', { type: 'button', class: 'btn btn-primary', id: 'gq-close', onClick: close }, t('manage.close')))
  ]);
  show(url);
  dialog.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  document.body.append(dialog);
  if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open', '');
  dialog.querySelector('#gq-close').focus();
  return dialog;
}

export function qrSvg(qr, label, border = 4) {
  const dim = qr.size + border * 2;
  const el = svg('svg', { viewBox: `0 0 ${dim} ${dim}`, role: 'img', 'aria-label': label, 'shape-rendering': 'crispEdges' });
  el.append(svg('rect', { width: dim, height: dim, fill: '#ffffff' }));
  el.append(svg('path', { d: qrPathData(qr, border), fill: '#000000' }));
  return el;
}

export function copyButton(text) {
  if (!navigator.clipboard || !window.isSecureContext) return null; // clipboard API needs HTTPS or localhost
  const btn = h('button', { type: 'button', class: 'btn btn-secondary btn-small', onClick: async () => {
    try {
      await navigator.clipboard.writeText(text);
      btn.textContent = t('common.copied');
    } catch {
      btn.textContent = t('common.copyFailed');
    }
    setTimeout(() => { btn.textContent = t('common.copy'); }, 2500);
  } }, t('common.copy'));
  return btn;
}
