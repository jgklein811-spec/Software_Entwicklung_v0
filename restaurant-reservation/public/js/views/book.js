// Booking wizard – follows "Workflow v1" of the brief:
//   1 date/time/guests → 2 free tables (3a: suggestions) → 3 name, phone, allergens, notes
//   → 4 preorder yes/no (5a/5b) → 5 review → save → confirmation (step 6)

import { h, clear } from '../dom.js';
import { t, getLang, formatDate, guestsText } from '../i18n.js';
import { get, post, newKey } from '../api.js';
import { enc } from '../util.js';
import { addDays, toMinutes } from '../shared/time.js';
import { ALLERGENS, LIMITS, normalizePhone, validateName, validateNotes } from '../shared/rules.js';
import {
  notice, loading, errorText, field, detailsList, tableText, allergenList,
  menuPicker, cartItems, cartLines, linesList
} from '../components.js';
import { guestPlan } from '../floorplan.js';
import { setConfirmation } from './confirmation.js';

// The wizard keeps its state while the page is open, so switching the
// language or going back and forth does not lose what the guest typed.
let s = null;
let dayRequest = 0;

function freshState(config) {
  return {
    step: 1,
    date: config.nextOpenDate || config.today,
    time: '',
    guests: Math.min(2, config.maxGuests),
    day: null,
    dayLoading: false,
    tables: [],
    suggestions: [],
    tableId: '',
    name: '',
    phone: '',
    allergens: [],
    consent: false,
    notes: '',
    wantsPreorder: false,
    cart: {},
    key: null,        // idempotency key of the current submit attempt
    busy: false,
    notice: null,
    errors: {}
  };
}

// Prefer the slot closest to 19:00 – the most common wish.
function preferredTime(slots) {
  if (!slots.length) return '';
  return [...slots].sort((a, b) => Math.abs(toMinutes(a) - 1140) - Math.abs(toMinutes(b) - 1140))[0];
}

const STEP_KEYS = ['book.step1', 'book.step2', 'book.step3', 'book.step4', 'book.step5'];

export function renderBook(env) {
  const { root, config, menu } = env;
  if (!s) s = freshState(config);
  if (s.date && s.date < config.today) { s.date = config.nextOpenDate || config.today; s.day = null; }

  const heading = h('h1', { tabindex: '-1' }, t('book.title'));
  const stepsEl = h('div');
  const body = h('section', { class: 'card', 'aria-labelledby': 'step-title' });
  root.append(heading, stepsEl, body);

  function draw() {
    if (!env.alive()) return;
    clear(stepsEl);
    stepsEl.append(h('ol', { class: 'steps', 'aria-label': t('book.progress') },
      STEP_KEYS.map((key, i) => h('li', {
        class: i + 1 < s.step ? 'done' : null,
        'aria-current': i + 1 === s.step ? 'step' : null
      }, t(key)))));
    clear(body);
    const views = [null, viewSlot, viewTables, viewDetails, viewPreorder, viewReview];
    body.append(views[s.step]());
  }

  function go(step) {
    s.step = step;
    s.notice = null;
    draw();
    heading.focus();
    window.scrollTo(0, 0);
  }

  function focusFirstError() {
    const el = body.querySelector('[aria-invalid="true"]');
    if (el) el.focus();
  }

  // ---------- data loading ----------

  async function loadDay() {
    const id = ++dayRequest;
    if (!s.date) {
      s.day = { status: 'INVALID_DATE', slots: [] };
      return;
    }
    s.dayLoading = true;
    draw();
    const r = await get('/api/day?date=' + enc(s.date));
    if (id !== dayRequest) return; // an older answer arrived after a newer one – ignore it
    s.dayLoading = false;
    if (r.ok) {
      s.day = r.data;
      if (!s.day.slots.includes(s.time)) s.time = preferredTime(s.day.slots);
    } else {
      s.day = { status: r.status === 400 ? 'INVALID_DATE' : 'ERROR', slots: [] };
      if (r.status !== 400) s.notice = { type: 'error', text: errorText(r.error) };
    }
  }

  async function search() {
    if (!s.date || !s.time || s.busy) return;
    s.busy = true;
    s.notice = null;
    draw();
    const r = await get(`/api/availability?date=${enc(s.date)}&time=${enc(s.time)}&guests=${s.guests}`);
    s.busy = false;
    if (!env.alive()) return;
    if (r.ok) {
      s.tables = r.data.tables;
      s.suggestions = r.data.suggestions;
      if (!s.tables.some((tb) => tb.id === s.tableId)) s.tableId = '';
      go(2);
      return;
    }
    if (r.error.code === 'SLOT_UNAVAILABLE') s.suggestions = r.error.suggestions || [];
    s.notice = { type: 'error', text: errorText(r.error) };
    draw();
  }

  async function chooseSuggestion(sg) {
    s.date = sg.date;
    s.tableId = '';
    s.key = null;
    await loadDay();
    s.time = sg.time;
    await search();
  }

  function suggestionBlock() {
    if (!s.suggestions.length) return h('p', null, t('book.noSuggestions'));
    return h('div', { class: 'suggestions' },
      h('p', null, h('strong', null, t('book.suggestionsIntro'))),
      h('ul', { class: 'suggestion-list' }, s.suggestions.map((sg) => h('li', null,
        h('button', { type: 'button', class: 'btn btn-secondary suggestion', onClick: () => chooseSuggestion(sg) },
          sg.date === s.date ? sg.time : `${formatDate(sg.date, 'short')}, ${sg.time}`)))));
  }

  // ---------- step 1: date, time, guests ----------

  function viewSlot() {
    const maxDate = addDays(config.today, config.bookingHorizonDays);
    const dateInput = h('input', {
      type: 'date', id: 'f-date', min: config.today, max: maxDate, value: s.date, required: true,
      onChange: async (e) => {
        s.date = e.target.value;
        s.tableId = '';
        s.key = null;
        s.suggestions = [];
        s.notice = null;
        await loadDay();
        draw();
        const again = body.querySelector('#f-date');
        if (again) again.focus();
      }
    });

    let timePart;
    if (s.dayLoading || !s.day) {
      timePart = loading();
    } else if (s.day.status !== 'OPEN') {
      timePart = h('div', null,
        notice('info', t('day.' + s.day.status)),
        config.nextOpenDate && config.nextOpenDate !== s.date
          ? h('button', {
            type: 'button', class: 'btn btn-secondary', id: 'next-open',
            onClick: async () => { s.date = config.nextOpenDate; await loadDay(); draw(); }
          }, t('book.nextOpen', { date: formatDate(config.nextOpenDate, 'short') }))
          : null);
    } else {
      const select = h('select', { id: 'f-time', onChange: (e) => { s.time = e.target.value; s.tableId = ''; s.key = null; } },
        s.day.slots.map((slot) => h('option', { value: slot, selected: slot === s.time }, slot)));
      timePart = field({ id: 'f-time', label: t('book.time'), control: select, hint: t('book.durationHint', { minutes: config.reservationDurationMinutes }) });
    }

    const guestsSelect = h('select', { id: 'f-guests', onChange: (e) => { s.guests = Number(e.target.value); s.tableId = ''; s.key = null; } },
      Array.from({ length: config.maxGuests }, (_, i) => i + 1).map((n) => h('option', { value: n, selected: n === s.guests }, guestsText(n))));

    const canSearch = s.day && s.day.status === 'OPEN' && s.time && !s.busy;
    return h('form', { novalidate: true, onSubmit: (e) => { e.preventDefault(); search(); } },
      h('h2', { id: 'step-title' }, t('book.step1Title')),
      s.notice ? notice(s.notice.type, s.notice.text) : null,
      field({ id: 'f-date', label: t('book.date'), control: dateInput }),
      timePart,
      field({ id: 'f-guests', label: t('book.guests'), control: guestsSelect, hint: t('book.largeGroups', { max: config.maxGuests }) }),
      s.suggestions.length ? suggestionBlock() : null,
      h('div', { class: 'actions' },
        h('button', { type: 'submit', class: 'btn btn-primary btn-lg', id: 'search-btn', disabled: !canSearch },
          s.busy ? t('common.pleaseWait') : t('book.search'))));
  }

  // ---------- step 2: choose a table (or 3a: suggestions) ----------

  function viewTables() {
    const continueBtn = h('button', {
      type: 'button', class: 'btn btn-primary', id: 'tables-continue', disabled: !s.tableId, onClick: () => go(3)
    }, t('common.continue'));

    let content;
    if (s.tables.length) {
      content = config.tables && config.tables.length
        ? h('fieldset', null,
          h('legend', null, t('book.chooseTable')),
          h('p', { class: 'hint' }, t('plan.guest.hint')),
          guestPlan({
            tables: config.tables,
            freeIds: s.tables.map((tb) => tb.id),
            guests: s.guests,
            selectedId: s.tableId,
            onSelect: (id) => { s.tableId = id; s.key = null; continueBtn.disabled = false; }
          }))
        : h('fieldset', null,
        h('legend', null, t('book.chooseTable')),
        h('div', { class: 'choices' }, s.tables.map((tb) => {
          const id = 'table-' + tb.id;
          return h('label', { class: 'choice', for: id },
            h('input', {
              type: 'radio', name: 'table', id, value: tb.id, checked: s.tableId === tb.id,
              onChange: () => { s.tableId = tb.id; s.key = null; continueBtn.disabled = false; }
            }),
            h('span', { class: 'choice-main' }, t('table.label', { id: tb.id })),
            h('span', { class: 'choice-sub' }, `${t('table.seats', { n: tb.seats })} · ${t('area.' + tb.area)}`));
        })));
    } else {
      content = h('div', null, notice('warning', t('book.noTables')), suggestionBlock());
    }

    return h('div', null,
      h('h2', { id: 'step-title' }, t('book.step2Title')),
      h('p', { class: 'muted' }, t('book.searchSummary', { date: formatDate(s.date, 'long'), time: s.time, guests: guestsText(s.guests) })),
      s.notice ? notice(s.notice.type, s.notice.text) : null,
      content,
      h('div', { class: 'nav-buttons' },
        h('button', { type: 'button', class: 'btn btn-secondary', onClick: () => go(1) }, t('common.back')),
        s.tables.length ? continueBtn : null));
  }

  // ---------- step 3: guest details ----------

  function validateDetails() {
    const e = {};
    const name = validateName(s.name);
    if (name.error) e.name = name.error;
    if (!s.phone.trim()) e.phone = 'PHONE_REQUIRED';
    else if (!normalizePhone(s.phone, config.defaultCountryCode)) e.phone = 'INVALID_PHONE';
    if (s.allergens.length && !s.consent) e.allergenConsent = 'CONSENT_REQUIRED';
    if (validateNotes(s.notes).error) e.notes = 'NOTES_TOO_LONG';
    s.errors = e;
    return Object.keys(e).length === 0;
  }

  function viewDetails() {
    const consentInput = h('input', {
      type: 'checkbox', id: 'f-consent', checked: s.consent,
      onChange: (e) => { s.consent = e.target.checked; s.key = null; }
    });
    if (s.errors.allergenConsent) consentInput.setAttribute('aria-invalid', 'true');
    const consentBox = h('div', { class: 'consent', hidden: s.allergens.length === 0 },
      h('label', { class: 'check', for: 'f-consent' }, consentInput, h('span', null, t('book.consent'))),
      s.errors.allergenConsent ? h('p', { class: 'field-error' }, t('field.CONSENT_REQUIRED')) : null);

    const allergenBoxes = h('div', { class: 'check-grid' }, ALLERGENS.map((code) => h('label', { class: 'check', for: 'al-' + code },
      h('input', {
        type: 'checkbox', id: 'al-' + code, value: code, checked: s.allergens.includes(code),
        onChange: (e) => {
          s.allergens = e.target.checked ? [...s.allergens, code] : s.allergens.filter((a) => a !== code);
          s.allergens = ALLERGENS.filter((a) => s.allergens.includes(a));
          consentBox.hidden = s.allergens.length === 0;
          s.key = null;
        }
      }),
      h('span', null, t('allergen.' + code)))));

    const counter = h('div', { class: 'counter', 'aria-live': 'polite' }, `${s.notes.length} / ${LIMITS.notesMax}`);
    const notes = h('textarea', {
      id: 'f-notes', maxlength: LIMITS.notesMax, rows: 3,
      onInput: (e) => { s.notes = e.target.value; s.key = null; counter.textContent = `${s.notes.length} / ${LIMITS.notesMax}`; }
    });
    notes.value = s.notes;

    return h('form', {
      novalidate: true,
      onSubmit: (e) => {
        e.preventDefault();
        if (validateDetails()) go(4);
        else { draw(); focusFirstError(); }
      }
    },
    h('h2', { id: 'step-title' }, t('book.step3Title')),
    s.notice ? notice(s.notice.type, s.notice.text) : null,
    h('div', { class: 'form-grid two' },
      field({
        id: 'f-name', label: t('book.name'), error: s.errors.name,
        control: h('input', {
          type: 'text', id: 'f-name', autocomplete: 'name', maxlength: LIMITS.nameMax, value: s.name, required: true,
          onInput: (e) => { s.name = e.target.value; s.key = null; }
        })
      }),
      field({
        id: 'f-phone', label: t('book.phone'), error: s.errors.phone, hint: t('book.phoneHint'),
        control: h('input', {
          type: 'tel', id: 'f-phone', autocomplete: 'tel', inputmode: 'tel', maxlength: LIMITS.phoneRawMax, value: s.phone, required: true,
          onInput: (e) => { s.phone = e.target.value; s.key = null; }
        })
      })),
    h('fieldset', null, h('legend', null, t('book.allergens')), h('p', { class: 'hint' }, t('book.allergensHint')), allergenBoxes),
    consentBox,
    field({ id: 'f-notes', label: t('book.notes'), control: notes, hint: t('book.notesHint'), error: s.errors.notes }),
    counter,
    h('p', { class: 'hint' }, t('book.privacyNote'), ' ', h('a', { href: '#/privacy' }, t('nav.privacy'))),
    h('div', { class: 'nav-buttons' },
      h('button', { type: 'button', class: 'btn btn-secondary', onClick: () => go(2) }, t('common.back')),
      h('button', { type: 'submit', class: 'btn btn-primary', id: 'details-continue' }, t('common.continue'))));
  }

  // ---------- step 4: preorder (5a no / 5b yes) ----------

  function viewPreorder() {
    const choose = (wants) => {
      s.wantsPreorder = wants;
      s.key = null;
      s.errors = {};
      draw();
      const el = body.querySelector(wants ? '#pre-yes' : '#pre-no');
      if (el) el.focus();
    };
    const radio = (id, checked, label, wants) => h('label', { class: 'choice', for: id },
      h('input', { type: 'radio', name: 'preorder', id, checked, onChange: () => choose(wants) }),
      h('span', { class: 'choice-main' }, label));

    return h('div', null,
      h('h2', { id: 'step-title' }, t('book.step4Title')),
      h('p', null, t('book.preorderIntro')),
      h('fieldset', null, h('legend', null, t('book.preorderQuestion')),
        h('div', { class: 'choices' },
          radio('pre-no', !s.wantsPreorder, t('book.preorderNo'), false),
          radio('pre-yes', s.wantsPreorder, t('book.preorderYes'), true))),
      s.wantsPreorder
        ? menuPicker({ menu, cart: s.cart, allergens: s.allergens, currency: config.currency, idPrefix: 'pre', onChange: () => { s.key = null; } })
        : null,
      s.errors.preorder ? notice('error', t('field.' + s.errors.preorder)) : null,
      h('div', { class: 'nav-buttons' },
        h('button', { type: 'button', class: 'btn btn-secondary', onClick: () => go(3) }, t('common.back')),
        h('button', {
          type: 'button', class: 'btn btn-primary', id: 'preorder-continue',
          onClick: () => {
            if (s.wantsPreorder && cartItems(s.cart).length === 0) {
              s.errors = { preorder: 'PREORDER_EMPTY' };
              draw();
              return;
            }
            s.errors = {};
            go(5);
          }
        }, t('common.continue'))));
  }

  // ---------- step 5: review and submit ----------

  function viewReview() {
    if (!s.key) s.key = newKey();
    const table = s.tables.find((tb) => tb.id === s.tableId) || { id: s.tableId };
    const pre = s.wantsPreorder ? cartLines(s.cart, menu) : { lines: [], totalCents: 0 };
    const editBtn = (step) => h('button', { type: 'button', class: 'btn btn-link btn-small', onClick: () => go(step) }, t('common.change'));

    return h('div', null,
      h('h2', { id: 'step-title' }, t('book.step5Title')),
      s.notice ? notice(s.notice.type, s.notice.text) : null,
      h('div', { class: 'review-section' },
        h('div', { class: 'row-between' }, h('h3', null, t('book.reviewSlot')), editBtn(1)),
        detailsList([
          [t('label.date'), formatDate(s.date, 'long')],
          [t('label.time'), s.time],
          [t('label.guests'), guestsText(s.guests)],
          [t('label.table'), tableText(table)]
        ])),
      h('div', { class: 'review-section' },
        h('div', { class: 'row-between' }, h('h3', null, t('book.reviewGuest')), editBtn(3)),
        detailsList([
          [t('label.name'), s.name.trim()],
          [t('label.phone'), s.phone.trim()],
          [t('label.allergens'), s.allergens.length ? allergenList(s.allergens) : t('common.none')],
          [t('label.notes'), s.notes.trim()]
        ])),
      h('div', { class: 'review-section' },
        h('div', { class: 'row-between' }, h('h3', null, t('book.reviewPreorder')), editBtn(4)),
        pre.lines.length ? linesList(pre.lines, pre.totalCents, config.currency) : h('p', null, t('book.noPreorder'))),
      h('div', { class: 'nav-buttons' },
        h('button', { type: 'button', class: 'btn btn-secondary', onClick: () => go(4), disabled: s.busy }, t('common.back')),
        h('button', {
          type: 'button', class: 'btn btn-primary btn-lg', id: 'reserve-btn', disabled: s.busy,
          'aria-busy': s.busy ? 'true' : null, onClick: submit
        }, s.busy ? t('book.reserving') : t('book.reserve'))));
  }

  async function submit() {
    if (s.busy) return; // ignore double clicks
    s.busy = true;
    s.notice = null;
    draw();
    const result = await post('/api/reservations', {
      date: s.date,
      time: s.time,
      guests: s.guests,
      tableId: s.tableId,
      name: s.name,
      phone: s.phone,
      allergens: s.allergens,
      allergenConsent: s.allergens.length > 0 && s.consent,
      notes: s.notes,
      preorder: s.wantsPreorder ? cartItems(s.cart) : [],
      lang: getLang(),
      idempotencyKey: s.key
    });
    s.busy = false;

    if (result.ok) {
      setConfirmation(result.data.reservation);
      s = null; // start fresh next time
      window.location.hash = '#/confirmation';
      return;
    }
    if (!env.alive()) return;

    const err = result.error;
    switch (err.code) {
      case 'TABLE_TAKEN':
        // Somebody else was faster – show the tables that are still free.
        s.tables = err.tables || [];
        s.suggestions = err.suggestions || [];
        s.tableId = '';
        s.key = null;
        s.step = 2;
        s.notice = { type: 'warning', text: t('error.TABLE_TAKEN') };
        break;
      case 'SLOT_UNAVAILABLE':
        s.suggestions = err.suggestions || [];
        s.key = null;
        s.step = 1;
        s.notice = { type: 'error', text: errorText(err) };
        s.day = null;
        loadDay().then(draw);
        break;
      case 'PHONE_LIMIT':
        s.key = null;
        s.step = 3;
        s.notice = { type: 'error', text: errorText(err) };
        break;
      case 'VALIDATION': {
        const fields = err.fields || {};
        s.key = null;
        if (['name', 'phone', 'allergenConsent', 'notes', 'allergens'].some((f) => fields[f])) {
          s.errors = fields;
          s.step = 3;
        } else if (fields.preorder) {
          s.errors = { preorder: fields.preorder };
          s.step = 4;
        } else {
          s.step = 1;
          s.notice = { type: 'error', text: t('error.VALIDATION') };
        }
        break;
      }
      default:
        // Network problem etc.: keep the same key, so pressing the button again
        // can never create a second reservation.
        s.notice = { type: 'error', text: `${errorText(err)} ${t('book.retryHint')}` };
    }
    draw();
    heading.focus();
  }

  if (!s.day) loadDay().then(draw);
  draw();
}

export function resetBooking() {
  s = null;
}
