// German and English must always be complete: every text exists in both languages,
// every key used in the code exists, and every error the server can send has a message.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { dictionaries } from '../public/js/i18n.js';
import { ALLERGENS } from '../public/js/shared/rules.js';
import { ROOT_DIR } from '../src/app.js';

const { en, de } = dictionaries;
const placeholders = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

function filesIn(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? filesIn(path.join(dir, e.name)) : e.name.endsWith('.js') ? [path.join(dir, e.name)] : []);
}
const read = (f) => fs.readFileSync(f, 'utf8');
const browserCode = filesIn(path.join(ROOT_DIR, 'public/js')).filter((f) => !f.endsWith('i18n.js')).map(read).join('\n');
const serverCode = [...filesIn(path.join(ROOT_DIR, 'src')), path.join(ROOT_DIR, 'public/js/shared/rules.js')].map(read).join('\n');

describe('Translations', () => {
  it('German and English have exactly the same keys', () => {
    const missingInDe = Object.keys(en).filter((k) => !(k in de));
    const missingInEn = Object.keys(de).filter((k) => !(k in en));
    assert.deepEqual(missingInDe, [], 'missing in German');
    assert.deepEqual(missingInEn, [], 'missing in English');
  });

  it('both languages use the same placeholders and no text is empty', () => {
    for (const key of Object.keys(en)) {
      assert.deepEqual(placeholders(de[key]), placeholders(en[key]), key);
      assert.ok(en[key].trim() && de[key].trim(), key);
    }
  });

  it('every text key written in the code exists', () => {
    const prefixes = 'common|nav|home|book|table|area|label|allergen|diet|menu|status|orderStatus|day|slot|field|error|confirm|manage|staff|history|privacy';
    const used = new Set([...browserCode.matchAll(new RegExp(`'((?:${prefixes})\\.[A-Za-z0-9_.]+)'`, 'g'))].map((m) => m[1]));
    const dynamicPrefixes = [...browserCode.matchAll(new RegExp(`'((?:${prefixes})\\.(?:[A-Za-z0-9_]+\\.)?)'\\s*\\+`, 'g'))].map((m) => m[1]);
    const missing = [...used].filter((k) => !(k in en) && !dynamicPrefixes.includes(k));
    assert.deepEqual(missing, []);
  });

  it('every error code the server can send has a message', () => {
    const literals = new Set([...serverCode.matchAll(/'([A-Z][A-Z_]{3,})'/g)].map((m) => m[1]));
    // HTTP words and Node.js system error names are not our error codes
    for (const word of ['POST', 'HEAD', 'OPEN', 'DENY', 'EEXIST', 'EPERM']) literals.delete(word);
    const missing = [...literals].filter((code) => !['error', 'field', 'day', 'slot'].some((p) => `${p}.${code}` in en));
    assert.deepEqual(missing, []);
  });

  it('all value lists have texts (allergens, statuses, areas, reasons, actions)', () => {
    const config = JSON.parse(read(path.join(ROOT_DIR, 'config/restaurant.json')));
    const needed = [
      ...ALLERGENS.map((a) => `allergen.${a}`),
      ...['booked', 'checked_in', 'completed', 'cancelled', 'no_show'].map((s) => `status.${s}`),
      ...['new', 'served'].map((s) => `orderStatus.${s}`),
      ...[...new Set(config.tables.map((t) => t.area))].map((a) => `area.${a}`),
      ...['INVALID_DATE', 'PAST', 'BEYOND_HORIZON', 'CLOSED', 'NO_SLOTS_LEFT', 'ERROR'].map((s) => `day.${s}`),
      ...['INVALID_DATE', 'PAST', 'BEYOND_HORIZON', 'CLOSED', 'NO_SLOTS_LEFT', 'TOO_SOON', 'INVALID_TIME'].map((s) => `slot.${s}`),
      ...['checkin', 'complete', 'noshow', 'cancel'].map((a) => `staff.action.${a}`),
      ...['cancel', 'noshow', 'complete'].flatMap((a) => [`staff.confirmTitle.${a}`, `staff.confirmText.${a}`]),
      ...['created', 'cancelled', 'preorder_updated', 'order_placed', 'order_served', 'checkin', 'complete', 'noshow', 'cancel'].map((a) => `history.${a}`),
      ...['what', 'why', 'allergies', 'storage', 'rights'].flatMap((k) => [`privacy.${k}Title`, `privacy.${k}Text`]),
      ...['vegetarian', 'vegan'].map((d) => `diet.${d}`)
    ];
    assert.deepEqual(needed.filter((k) => !(k in en)), []);
  });
});
