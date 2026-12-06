// Workflow step 6: confirmation with reservation ID, QR code and download button.

import { h } from '../dom.js';
import { t, formatDate, guestsText } from '../i18n.js';
import { session, readJson, downloadBlob, reservationUrl } from '../util.js';
import { zonedTimeToUtcMs } from '../shared/time.js';
import { encodeQr } from '../qr.js';
import { detailsList, reservationRows, linesList, qrSvg, copyButton, tableText } from '../components.js';

let last = null;

export function setConfirmation(reservation) {
  last = reservation;
  // Kept for this browser tab only, so a page reload still shows the confirmation.
  session.set('confirmation', JSON.stringify(reservation));
}

export function renderConfirmation(env) {
  const { root, config } = env;
  const r = last || readJson(session, 'confirmation');
  if (!r) {
    root.append(
      h('h1', { tabindex: '-1' }, t('confirm.missingTitle')),
      h('p', null, t('confirm.missing')),
      h('div', { class: 'actions' },
        h('a', { class: 'btn btn-primary', href: '#/manage' }, t('home.manage')),
        h('a', { class: 'btn btn-secondary', href: '#/book' }, t('home.book'))));
    return;
  }

  const url = reservationUrl(config, r.id);
  const qr = encodeQr(url, 'M');

  root.append(
    h('div', { class: 'confirm-head', role: 'status' }, h('h1', { tabindex: '-1' }, t('confirm.title'))),
    h('p', { class: 'lead' }, t('confirm.lead', { name: r.name })),
    h('section', { class: 'card' },
      h('div', { class: 'id-block' },
        h('div', { class: 'id-label' }, t('confirm.idLabel')),
        h('div', { class: 'res-id', id: 'reservation-id' }, r.id),
        copyButton(r.id)),
      h('figure', { class: 'qr' }, qrSvg(qr, t('confirm.qrAlt', { id: r.id })), h('figcaption', null, t('confirm.qrCaption'))),
      detailsList(reservationRows(r)),
      r.preorder
        ? h('div', { class: 'review-section' }, h('h3', null, t('book.reviewPreorder')), linesList(r.preorder.lines, r.preorder.totalCents, config.currency))
        : null),
    h('div', { class: 'actions no-print' },
      h('button', { type: 'button', class: 'btn btn-primary', id: 'download-btn', onClick: () => downloadPng(r, qr, config) }, t('confirm.download')),
      h('button', { type: 'button', class: 'btn btn-secondary', id: 'calendar-btn', onClick: () => downloadIcs(r, config, url) }, t('confirm.calendar')),
      h('button', { type: 'button', class: 'btn btn-secondary', onClick: () => window.print() }, t('confirm.print'))),
    h('p', { class: 'hint' }, t('confirm.keepInfo')),
    h('div', { class: 'actions no-print' },
      h('a', { class: 'btn btn-secondary', href: '#/manage' }, t('confirm.manage')),
      h('a', { class: 'btn btn-link', href: '#/book' }, t('confirm.another'))));
}

// Picture of the confirmation (PNG) – easy to keep on a phone.
function downloadPng(r, qr, config) {
  const W = 600;
  const H = 820;
  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = W * scale;
  canvas.height = H * scale;
  const c = canvas.getContext('2d');
  c.scale(scale, scale);
  const font = (size, weight = 'normal', family = 'system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif') => `${weight} ${size}px ${family}`;

  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, W, H);
  c.fillStyle = '#1f5c46';
  c.fillRect(0, 0, W, 96);
  c.fillStyle = '#ffffff';
  c.font = font(28, 'bold');
  c.fillText(config.name, 32, 50);
  c.font = font(18);
  c.fillText(t('confirm.title'), 32, 78);

  c.fillStyle = '#5b625f';
  c.font = font(16);
  c.fillText(t('confirm.idLabel'), 32, 136);
  c.fillStyle = '#1d1f1e';
  c.font = font(44, 'bold', 'ui-monospace, Menlo, Consolas, monospace');
  c.fillText(r.id, 32, 186);

  const border = 4;
  const cells = qr.size + border * 2;
  const module = Math.floor(260 / cells);
  const qrX = Math.round((W - cells * module) / 2);
  const qrY = 210;
  c.fillStyle = '#000000';
  for (let y = 0; y < qr.size; y++) {
    for (let x = 0; x < qr.size; x++) {
      if (qr.modules[y][x]) c.fillRect(qrX + (x + border) * module, qrY + (y + border) * module, module, module);
    }
  }

  const rows = [
    [t('label.date'), formatDate(r.date, 'long')],
    [t('label.time'), r.time],
    [t('label.guests'), guestsText(r.guests)],
    [t('label.table'), tableText(r.table)],
    [t('label.name'), r.name]
  ];
  let y = qrY + cells * module + 40;
  for (const [label, value] of rows) {
    c.fillStyle = '#5b625f';
    c.font = font(16);
    c.fillText(label, 32, y);
    c.fillStyle = '#1d1f1e';
    c.font = font(18, 'bold');
    c.fillText(String(value), 170, y, W - 200);
    y += 34;
  }
  c.fillStyle = '#5b625f';
  c.font = font(14);
  c.fillText(t('confirm.pngFooter'), 32, H - 28, W - 64);

  const filename = `reservation-${r.id}.png`;
  if (canvas.toBlob) {
    canvas.toBlob((blob) => downloadBlob(blob, filename), 'image/png');
  } else {
    const binary = atob(canvas.toDataURL('image/png').split(',')[1]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    downloadBlob(new Blob([bytes], { type: 'image/png' }), filename);
  }
}

// Calendar entry (.ics) – works with Google, Apple and Outlook calendars.
function downloadIcs(r, config, url) {
  const start = zonedTimeToUtcMs(r.date, r.time, config.timezone);
  const end = start + config.reservationDurationMinutes * 60000;
  const stamp = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const fold = (line) => {
    const parts = [];
    for (let i = 0; i < line.length; i += 73) parts.push((i ? ' ' : '') + line.slice(i, i + 73));
    return parts.join('\r\n');
  };
  const description = [
    `${t('confirm.idLabel')}: ${r.id}`,
    `${t('label.guests')}: ${guestsText(r.guests)}`,
    `${t('label.table')}: ${tableText(r.table)}`,
    url
  ].join('\n');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Restaurant Reservation//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${r.id}@restaurant-reservation`,
    `DTSTAMP:${stamp(Date.now())}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    `SUMMARY:${esc(t('confirm.icsSummary', { name: config.name }))}`,
    `DESCRIPTION:${esc(description)}`,
    'END:VEVENT',
    'END:VCALENDAR'
  ].map(fold);
  downloadBlob(new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/calendar;charset=utf-8' }), `reservation-${r.id}.ics`);
}
