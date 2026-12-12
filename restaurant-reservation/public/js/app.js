// Start of the browser app: loads settings and menu, draws header/footer and
// shows the right page for the address (hash routing: #/book, #/manage, #/staff …).

import { h, clear } from './dom.js';
import { t, initLang, setLang, getLang, LANGS } from './i18n.js';
import { get } from './api.js';
import { notice } from './components.js';
import { renderHome } from './views/home.js';
import { renderBook } from './views/book.js';
import { renderConfirmation } from './views/confirmation.js';
import { renderManage, renderJoin } from './views/manage.js';
import { renderStaffLogin, renderStaffDashboard, renderStaffDetail, renderQrEntry } from './views/staff.js';
import { renderPrivacy } from './views/privacy.js';

const routes = [
  { pattern: /^#?\/?$/, view: renderHome, title: 'nav.home' },
  { pattern: /^#\/book$/, view: renderBook, title: 'book.title' },
  { pattern: /^#\/confirmation$/, view: renderConfirmation, title: 'confirm.title' },
  { pattern: /^#\/manage$/, view: renderManage, title: 'manage.title' },
  { pattern: /^#\/join\/([^/?#]+)$/, view: renderJoin, title: 'manage.title' },
  { pattern: /^#\/r\/([^/?#]+)$/, view: renderQrEntry, title: 'manage.title' },
  { pattern: /^#\/staff$/, view: renderStaffDashboard, title: 'staff.dashboardTitle' },
  { pattern: /^#\/staff\/login$/, view: renderStaffLogin, title: 'staff.loginTitle' },
  { pattern: /^#\/staff\/r\/([^/?#]+)$/, view: renderStaffDetail, title: 'staff.dashboardTitle' },
  { pattern: /^#\/privacy$/, view: renderPrivacy, title: 'privacy.title' }
];

const main = document.getElementById('app');
const headerEl = document.getElementById('site-header');
const footerEl = document.getElementById('site-footer');
const app = { config: null, menu: null, loadedAt: 0 };
let renderId = 0;
let cleanup = null;

async function loadSettings(force = false) {
  // Settings contain "today" – reload them now and then, e.g. if the page stays open overnight.
  if (!force && app.config && Date.now() - app.loadedAt < 60000) return true;
  const [config, menu] = await Promise.all([get('/api/config'), get('/api/menu')]);
  if (!config.ok || !menu.ok) return Boolean(app.config); // keep old settings if we have some
  app.config = config.data;
  app.menu = menu.data;
  app.loadedAt = Date.now();
  return true;
}

function drawChrome() {
  clear(headerEl);
  clear(footerEl);
  const name = app.config ? app.config.name : '';
  headerEl.append(h('div', { class: 'inner' },
    h('a', { class: 'brand', href: '#/' }, name || t('nav.home')),
    h('div', { class: 'lang-switch', role: 'group', 'aria-label': 'Sprache / Language' },
      LANGS.map((lang) => h('button', {
        type: 'button', lang, 'aria-pressed': String(getLang() === lang), id: 'lang-' + lang,
        onClick: () => { if (getLang() !== lang) { setLang(lang); drawChrome(); render(); } }
      }, lang.toUpperCase())))));
  footerEl.append(h('div', { class: 'inner' },
    h('nav', { 'aria-label': t('nav.footer') },
      h('a', { href: '#/book' }, t('home.book')),
      h('a', { href: '#/manage' }, t('home.manage')),
      h('a', { href: '#/privacy' }, t('nav.privacy')),
      h('a', { href: '#/staff' }, t('nav.staff'))),
    h('span', { class: 'muted' }, name)));
  document.getElementById('skip-link').textContent = t('nav.skip');
}

async function render() {
  const id = ++renderId;
  if (cleanup) {
    try { cleanup(); } catch { /* ignore */ }
    cleanup = null;
  }
  const hash = window.location.hash || '#/';
  const ok = await loadSettings();
  if (id !== renderId) return; // the user already navigated somewhere else

  clear(main);
  if (!ok) {
    main.append(
      h('h1', { tabindex: '-1' }, t('error.startTitle')),
      notice('error', t('error.NETWORK')),
      h('button', { type: 'button', class: 'btn btn-primary', onClick: () => render() }, t('common.retry')));
    return;
  }
  drawChrome();

  const route = routes.find((r) => r.pattern.test(hash));
  if (!route) {
    main.append(h('h1', { tabindex: '-1' }, t('error.pageNotFound')), h('p', null, h('a', { href: '#/' }, t('nav.home'))));
    return;
  }
  document.title = `${t(route.title)} – ${app.config.name}`;
  const params = hash.match(route.pattern).slice(1).map((p) => {
    try { return decodeURIComponent(p); } catch { return p; }
  });
  const env = {
    root: main,
    config: app.config,
    menu: app.menu,
    alive: () => id === renderId // false once the user has left this page
  };
  const result = await route.view(env, ...params);
  if (typeof result === 'function') {
    if (id === renderId) cleanup = result;
    else result();
  }
  if (id === renderId) {
    const heading = main.querySelector('h1');
    if (heading && document.activeElement !== heading && !main.contains(document.activeElement)) heading.focus();
  }
}

initLang();
document.getElementById('skip-link').addEventListener('click', () => main.focus());
window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });
render();
