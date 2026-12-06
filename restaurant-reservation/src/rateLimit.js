// Counts failed attempts per key (for example per reservation ID or per IP address)
// inside a time window. Used to stop people from guessing phone numbers or passwords.

export function createRateLimiter({ windowMs, max }) {
  const hits = new Map(); // key -> array of timestamps (ms)

  function recent(key, now) {
    const list = (hits.get(key) || []).filter((t) => now - t < windowMs);
    if (list.length) hits.set(key, list); else hits.delete(key);
    return list;
  }

  return {
    isLimited(key, now = Date.now()) {
      return recent(key, now).length >= max;
    },
    hit(key, now = Date.now()) {
      const list = recent(key, now);
      list.push(now);
      hits.set(key, list);
    },
    reset(key) {
      hits.delete(key);
    },
    // Seconds until the oldest counted attempt expires.
    retryAfterSeconds(key, now = Date.now()) {
      const list = recent(key, now);
      if (!list.length) return 0;
      return Math.max(1, Math.ceil((list[0] + windowMs - now) / 1000));
    },
    cleanup(now = Date.now()) {
      for (const key of [...hits.keys()]) recent(key, now);
    }
  };
}
