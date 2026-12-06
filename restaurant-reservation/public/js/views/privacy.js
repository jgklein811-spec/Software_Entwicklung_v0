import { h } from '../dom.js';
import { t } from '../i18n.js';

// Template text – the restaurant must adapt it (name, address, contact) and have it checked.
export function renderPrivacy(env) {
  const { root, config } = env;
  const sections = ['what', 'why', 'allergies', 'storage', 'rights'];
  root.append(
    h('h1', { tabindex: '-1' }, t('privacy.title')),
    h('section', { class: 'card' },
      notice(),
      ...sections.flatMap((key) => [
        h('h2', null, t(`privacy.${key}Title`)),
        h('p', null, t(`privacy.${key}Text`, { name: config.name }))
      ])));

  function notice() {
    return h('p', { class: 'notice notice-info' }, t('privacy.template'));
  }
}
