// Waiter login.
// - Passwords are never stored in plain text, only as a salted scrypt hash.
// - Sessions are random 256-bit tokens in an HttpOnly cookie (JavaScript in the page
//   cannot read it, which protects against stolen sessions via XSS).
// - Sessions live in memory: after a server restart the waiter logs in again.

import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(crypto.scrypt);
const KEY_LENGTH = 64;
export const SESSION_COOKIE = 'sid';

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt, KEY_LENGTH);
  return `scrypt:${salt.toString('hex')}:${key.toString('hex')}`;
}

export async function verifyPassword(password, stored) {
  const [scheme, saltHex, keyHex] = String(stored).split(':');
  if (scheme !== 'scrypt' || !saltHex || !keyHex) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = await scrypt(password, Buffer.from(saltHex, 'hex'), expected.length);
  return crypto.timingSafeEqual(expected, actual);
}

export function generatePassword() {
  // 12 characters, no look-alike characters, easy to type on a tablet.
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  let s = '';
  for (let i = 0; i < 12; i++) s += alphabet[crypto.randomInt(alphabet.length)];
  return s.slice(0, 4) + '-' + s.slice(4, 8) + '-' + s.slice(8);
}

export function createAuth({ store, clock = () => new Date(), sessionHours = 12 }) {
  const sessions = new Map(); // token -> { username, expiresAt }
  const ttl = sessionHours * 3600 * 1000;
  // Used to make "unknown user" take as long as "wrong password" (no username probing).
  const dummyHashPromise = hashPassword('dummy-password-for-timing');

  const findUser = (username) => store.data.staff.find((u) => u.username === username);

  async function setPassword(username, password) {
    const passwordHash = await hashPassword(password);
    const user = findUser(username);
    if (user) {
      user.passwordHash = passwordHash;
      user.updatedAt = clock().toISOString();
    } else {
      store.data.staff.push({ username, passwordHash, createdAt: clock().toISOString() });
    }
    // Existing sessions of this user end when the password changes.
    for (const [token, s] of sessions) if (s.username === username) sessions.delete(token);
  }

  async function login(username, password) {
    if (typeof username !== 'string' || typeof password !== 'string' || password.length > 200) return null;
    const user = findUser(username.trim().toLowerCase());
    const ok = user
      ? await verifyPassword(password, user.passwordHash)
      : (await verifyPassword(password, await dummyHashPromise), false);
    if (!ok) return null;
    const token = crypto.randomBytes(32).toString('base64url');
    sessions.set(token, { username: user.username, expiresAt: clock().getTime() + ttl });
    return { token, username: user.username };
  }

  function getSession(cookies) {
    const token = cookies[SESSION_COOKIE];
    if (!token) return null;
    const s = sessions.get(token);
    if (!s) return null;
    if (s.expiresAt < clock().getTime()) {
      sessions.delete(token);
      return null;
    }
    s.expiresAt = clock().getTime() + ttl; // sliding expiry while the waiter is active
    return { token, username: s.username };
  }

  function logout(token) {
    sessions.delete(token);
  }

  function cleanup() {
    const t = clock().getTime();
    for (const [token, s] of sessions) if (s.expiresAt < t) sessions.delete(token);
  }

  return { setPassword, login, getSession, logout, cleanup, hasUsers: () => store.data.staff.length > 0, ttl };
}
