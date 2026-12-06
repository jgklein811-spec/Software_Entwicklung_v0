// All communication with the server goes through these functions.
// They never throw: the result is always { ok, status, data } or { ok: false, status, error: { code } }.

const TIMEOUT_MS = 15000;

async function request(method, path, body) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(path, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
      cache: 'no-store',
      signal: controller.signal
    });
    let data = null;
    try { data = await res.json(); } catch { /* empty or non-JSON answer */ }
    if (res.ok) return { ok: true, status: res.status, data };
    return { ok: false, status: res.status, error: (data && data.error) || { code: 'HTTP_' + res.status } };
  } catch (err) {
    // No connection, server down, or timeout.
    return { ok: false, status: 0, error: { code: err && err.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK' } };
  } finally {
    clearTimeout(timer);
  }
}

export const get = (path) => request('GET', path);
export const post = (path, body) => request('POST', path, body || {});

// A random key that identifies one submit attempt. If the same request is sent twice
// (double click, flaky mobile network), the server recognises it and books only once.
// crypto.randomUUID only exists on HTTPS/localhost, so there is a fallback for
// phones that open the app via http://192.168.x.x in the local network.
export function newKey() {
  if (window.crypto && typeof window.crypto.randomUUID === 'function') {
    try { return window.crypto.randomUUID(); } catch { /* not a secure context */ }
  }
  const bytes = new Uint8Array(16);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
