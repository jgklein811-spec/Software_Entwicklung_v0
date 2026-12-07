// Date and time helpers (used by the server AND the browser).
//
// Important design decision: reservation times are stored as the restaurant's
// local wall-clock time ("2026-12-12" + "19:00"), never converted to UTC.
// A guest booking 19:00 means 19:00 in the restaurant, whatever time zone their
// phone or the server is set to. We only need the time zone to answer
// "what is the date and time in the restaurant right now?".

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export function isValidDateString(s) {
  if (typeof s !== 'string') return false;
  const m = DATE_RE.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  // Rejects impossible dates such as 2026-02-30 (JavaScript would silently roll them over).
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

// "19:30" -> 1170 (minutes after midnight); null if invalid. "24:00" is allowed as a closing time.
export function toMinutes(hhmm) {
  if (hhmm === '24:00') return 1440;
  if (typeof hhmm !== 'string') return null;
  const m = TIME_RE.exec(hhmm);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

export function fromMinutes(total) {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
}

// Days since 1970-01-01 – lets us compare and subtract dates without time zones.
export function dayNumber(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
}

export function addDays(dateStr, n) {
  const ms = (dayNumber(dateStr) + n) * 86400000;
  return new Date(ms).toISOString().slice(0, 10);
}

export function weekdayKey(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

// A single number for "date + minutes" so moments on different days can be compared.
export function absMinutes(dateStr, minutes) {
  return dayNumber(dateStr) * 1440 + minutes;
}

// What date/time is it in the restaurant right now?
export function nowInZone(timeZone, instant = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(instant);
  const get = (type) => parts.find((p) => p.type === type).value;
  const date = `${get('year')}-${get('month')}-${get('day')}`;
  const minutes = Number(get('hour')) * 60 + Number(get('minute'));
  return { date, minutes, abs: absMinutes(date, minutes) };
}

// Converts a local wall-clock time in a time zone to a UTC timestamp (ms).
// Used for the --now option and for calendar files.
export function zonedTimeToUtcMs(dateStr, hhmm, timeZone) {
  const [y, mo, d] = dateStr.split('-').map(Number);
  const [h, mi] = hhmm.split(':').map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const offset = (ms) => {
    const p = nowInZone(timeZone, new Date(ms));
    return absMinutes(p.date, p.minutes) * 60000 - Math.floor(ms / 60000) * 60000;
  };
  let ms = guess - offset(guess);
  ms = guess - offset(ms); // second pass handles daylight-saving changes
  return ms;
}
