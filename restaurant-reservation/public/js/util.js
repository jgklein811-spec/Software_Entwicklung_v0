// Small browser helpers.

// Browser storage can be disabled (private mode, strict settings) – then it simply does nothing.
function safeStorage(kind) {
  return {
    get(key) {
      try { return window[kind].getItem(key); } catch { return null; }
    },
    set(key, value) {
      try { window[kind].setItem(key, value); } catch { /* ignore */ }
    },
    remove(key) {
      try { window[kind].removeItem(key); } catch { /* ignore */ }
    }
  };
}
export const session = safeStorage('sessionStorage');
export const local = safeStorage('localStorage');

export function readJson(store, key) {
  const raw = store.get(key);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// Link that the QR code points to. Opening it on a logged-in waiter device shows
// the check-in page, on any other device the "manage reservation" page.
export function reservationUrl(config, id) {
  const base = (config.publicBaseUrl || window.location.origin).replace(/\/+$/, '');
  return `${base}/#/r/${encodeURIComponent(id)}`;
}

// Link inside the guest QR code: opens the guest's own page without ID and phone number.
export function guestLoginUrl(config, token) {
  const base = (config.publicBaseUrl || window.location.origin).replace(/\/+$/, '');
  return `${base}/#/join/${encodeURIComponent(token)}`;
}

export function enc(value) {
  return encodeURIComponent(value);
}
