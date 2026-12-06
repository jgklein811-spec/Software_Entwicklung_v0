import { h } from '../dom.js';
import { t, formatDate, weekdayName } from '../i18n.js';

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

export function renderHome(env) {
  const { root, config } = env;

  const hours = h('dl', { class: 'hours' });
  for (const day of DAYS) {
    const windows = config.openingHours[day] || [];
    hours.append(
      h('dt', null, weekdayName(day)),
      h('dd', null, windows.length ? windows.map(([a, b]) => `${a}–${b}`).join(', ') : t('home.closed'))
    );
  }

  root.append(
    h('section', { class: 'hero' },
      h('h1', { tabindex: '-1' }, config.name),
      h('p', { class: 'lead' }, t('home.lead')),
      h('div', { class: 'actions' },
        h('a', { class: 'btn btn-primary btn-lg', href: '#/book', id: 'start-booking' }, t('home.book')),
        h('a', { class: 'btn btn-secondary btn-lg', href: '#/manage', id: 'start-manage' }, t('home.manage')))),
    h('section', { class: 'card' },
      h('h2', null, t('home.howTitle')),
      h('ol', { class: 'how' },
        h('li', null, t('home.how1')),
        h('li', null, t('home.how2')),
        h('li', null, t('home.how3')),
        h('li', null, t('home.how4')))),
    h('section', { class: 'card' },
      h('h2', null, t('home.hours')),
      hours,
      config.closedDates.length
        ? h('p', { class: 'hint' }, t('home.closedDates', { dates: config.closedDates.map((d) => formatDate(d, 'short')).join(', ') }))
        : null,
      h('p', { class: 'hint' }, t('home.timezoneHint', { tz: config.timezone })))
  );
}
