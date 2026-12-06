// Validation rules shared by the browser AND the server.
// The server imports this file too, so a rule only has to be written once.
// Rule of thumb: the browser checks early for a nicer user experience,
// the server checks again because anything sent from a browser can be faked.

// The 14 allergens that must be declared in the EU (Regulation (EU) No 1169/2011, Annex II).
export const ALLERGENS = [
  'gluten', 'crustaceans', 'eggs', 'fish', 'peanuts', 'soy', 'milk',
  'nuts', 'celery', 'mustard', 'sesame', 'sulphites', 'lupin', 'molluscs'
];

export const LIMITS = {
  nameMin: 2,
  nameMax: 80,
  notesMax: 500,
  phoneRawMax: 30,
  qtyMax: 20,        // max quantity of one dish per order
  linesMax: 30       // max different dishes per order
};

// Reservation IDs use Crockford's Base32 alphabet: no I, L, O, U,
// so guests cannot confuse 0/O or 1/I/L when reading the ID aloud.
export const ID_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

// Removes characters that have no business in a name or note:
// control characters and "bidi override" characters (can be used to disguise text).
const BIDI = /[‪-‮⁦-⁩]/g;

export function cleanText(raw, { multiline = false } = {}) {
  if (typeof raw !== 'string') return '';
  let s = raw.normalize('NFC').replace(BIDI, '');
  if (multiline) {
    s = s.replace(/\r\n?/g, '\n')
      .replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n');
  } else {
    s = s.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ');
  }
  return s.trim();
}

// Returns { value, error } – error is a code like 'NAME_REQUIRED' or null.
export function validateName(raw) {
  const value = cleanText(raw);
  if (!value) return { value, error: 'NAME_REQUIRED' };
  if (value.length < LIMITS.nameMin || value.length > LIMITS.nameMax) return { value, error: 'NAME_LENGTH' };
  if (!/\p{L}/u.test(value)) return { value, error: 'NAME_INVALID' };
  return { value, error: null };
}

export function validateNotes(raw) {
  const value = cleanText(raw, { multiline: true });
  if (value.length > LIMITS.notesMax) return { value, error: 'NOTES_TOO_LONG' };
  return { value, error: null };
}

// Turns any common way of writing a phone number into one comparable form (E.164),
// e.g. "0151 1111111", "+49 151 1111111", "0049-151-1111111" and "+49 (0)151 1111111"
// all become "+491511111111". Returns null if it is not a plausible phone number.
// This matters for ownership: the guest must be able to type the number differently
// when cancelling than when booking.
export function normalizePhone(raw, defaultCountryCode = '49') {
  if (typeof raw !== 'string' || raw.length > LIMITS.phoneRawMax) return null;
  let s = raw.trim().replace(/\(0\)/g, '').replace(/[\s\-().\/]/g, '');
  if (s.startsWith('00')) s = '+' + s.slice(2);
  else if (s.startsWith('0')) s = '+' + defaultCountryCode + s.slice(1);
  return /^\+[1-9]\d{6,14}$/.test(s) ? s : null;
}

// Accepts "k7q2m9xd", "K7Q2 M9XD", "K7Q2-M9XD" and also the typical misreadings O→0, I/L→1.
// Returns the canonical form "K7Q2-M9XD" or null.
export function normalizeReservationId(raw) {
  if (typeof raw !== 'string' || raw.length > 40) return null;
  const s = raw.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  if (!/^[0-9A-HJKMNP-TV-Z]{8}$/.test(s)) return null;
  return s.slice(0, 4) + '-' + s.slice(4);
}

// The QR code on the confirmation contains a link like https://host/#/r/K7Q2-M9XD.
// Staff can paste either that link or the bare ID into the search field.
export function extractReservationId(text) {
  if (typeof text !== 'string') return null;
  const m = text.match(/#\/r\/([^/?#\s]+)/i);
  let candidate = text;
  if (m) {
    try { candidate = decodeURIComponent(m[1]); } catch { candidate = m[1]; }
  }
  return normalizeReservationId(candidate.trim());
}
