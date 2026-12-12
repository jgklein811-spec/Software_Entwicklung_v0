// HTTP API + static file server. Connects the web requests to the business rules in domain.js.

import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.js';
import { createStore } from './store.js';
import { createDomain } from './domain.js';
import { createAuth, generatePassword, SESSION_COOKIE } from './auth.js';
import { createRateLimiter } from './rateLimit.js';
import { HttpError, SECURITY_HEADERS, parseCookies, readJsonBody, sendError, sendJson, serveStatic } from './http.js';
import { fromMinutes, isValidDateString, toMinutes } from './time.js';
import { normalizeReservationId } from '../public/js/shared/rules.js';

export const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BODY_LIMIT = 32 * 1024; // 32 KB is far more than any valid request needs
const MINUTE = 60 * 1000;

export async function createApp(options = {}) {
  const rootDir = options.rootDir || ROOT_DIR;
  const loaded = options.config ? { config: options.config, menu: options.menu } : loadConfig(rootDir);
  const config = { ...loaded.config };
  const menu = loaded.menu;
  if (options.publicBaseUrl && !config.publicBaseUrl) config.publicBaseUrl = options.publicBaseUrl;

  const log = options.log || console;
  const clock = options.clock || (() => new Date());
  const store = createStore(options.dataDir || path.join(rootDir, 'data'), { log });
  const domain = createDomain({ config, menu, store, clock });
  const auth = createAuth({ store, clock });
  const trustProxy = Boolean(options.trustProxy);
  const publicDir = path.join(rootDir, 'public');

  // Waiter account: a random password is generated on the very first start.
  let generatedPassword = null;
  if (options.staffPassword) {
    await auth.setPassword('waiter', options.staffPassword);
    store.saveSync();
  } else if (!auth.hasUsers()) {
    generatedPassword = generatePassword();
    await auth.setPassword('waiter', generatedPassword);
    store.saveSync();
  }

  if (domain.runRetention().changed) store.saveSync();

  // Failed attempts allowed per 15 minutes.
  const limits = {
    ownerById: createRateLimiter({ windowMs: 15 * MINUTE, max: 5 }),
    ownerByIp: createRateLimiter({ windowMs: 15 * MINUTE, max: 30 }),
    loginByUser: createRateLimiter({ windowMs: 15 * MINUTE, max: 5 }),
    loginByIp: createRateLimiter({ windowMs: 15 * MINUTE, max: 20 })
  };

  // ---------- helpers ----------

  const clientIp = (req) => {
    if (trustProxy && req.headers['x-forwarded-for']) return String(req.headers['x-forwarded-for']).split(',')[0].trim();
    return req.socket.remoteAddress || 'unknown';
  };
  const isHttps = (req) => Boolean(req.socket.encrypted) || (trustProxy && req.headers['x-forwarded-proto'] === 'https');
  const requestHost = (req) => (trustProxy && req.headers['x-forwarded-host']) || req.headers.host;

  // Blocks other websites from sending requests in the name of a logged-in waiter (CSRF).
  function sameOrigin(req) {
    const origin = req.headers.origin;
    if (!origin) return true;
    try { return new URL(origin).host === requestHost(req); } catch { return false; }
  }

  function errorFrom(res, result, headers) {
    const { code, ...extra } = result.error;
    return sendError(res, result.status, code, extra, headers);
  }

  // Answer only after the change is safely written to disk.
  async function saveThenSend(res, status, body) {
    try {
      await store.save();
    } catch (err) {
      log.error('[store] Saving failed:', err);
      return sendError(res, 503, 'STORAGE_ERROR');
    }
    return sendJson(res, status, body);
  }

  function rateLimited(res, pairs) {
    const blocked = pairs.filter(([limiter, key]) => limiter.isLimited(key));
    if (!blocked.length) return false;
    const retryAfter = Math.max(...blocked.map(([limiter, key]) => limiter.retryAfterSeconds(key)));
    sendError(res, 429, 'RATE_LIMITED', { retryAfter }, { 'Retry-After': String(retryAfter) });
    return true;
  }

  // Customer ownership check: reservation ID + phone number must both match.
  // Wrong phone and unknown ID give the same answer, so the form cannot be used
  // to find out which reservation IDs exist.
  function withOwner(ctx, action) {
    const { body, res, ip } = ctx;
    // Logged in via the guest QR code from the waiter (only while checked in).
    if (body.token !== undefined) {
      const ipKey = 'ip:' + ip;
      if (rateLimited(res, [[limits.ownerByIp, ipKey]])) return undefined;
      const r = domain.findByGuestToken(body.token);
      if (!r) {
        limits.ownerByIp.hit(ipKey);
        return sendError(res, 404, 'LINK_INVALID');
      }
      return action(r);
    }
    const idKey = 'id:' + (normalizeReservationId(body.id) || 'invalid');
    const ipKey = 'ip:' + ip;
    if (rateLimited(res, [[limits.ownerById, idKey], [limits.ownerByIp, ipKey]])) return undefined;
    const { reservation } = domain.findOwned(body.id, body.phone);
    if (!reservation) {
      limits.ownerById.hit(idKey);
      limits.ownerByIp.hit(ipKey);
      return sendError(res, 404, 'NO_MATCH');
    }
    limits.ownerById.reset(idKey);
    return action(reservation);
  }

  function slotProblem(date, startMin, guests) {
    const info = domain.dayInfo(date);
    if (info.status !== 'OPEN') return { reason: info.status, suggestions: domain.suggestions(date, startMin, guests) };
    if (!info.slots.includes(startMin)) {
      const reason = domain.openingSlots(date).includes(startMin) ? 'TOO_SOON' : 'INVALID_TIME';
      return { reason, suggestions: domain.suggestions(date, startMin, guests) };
    }
    return null;
  }

  const sessionCookie = (req, token, maxAgeSeconds) =>
    `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAgeSeconds}${isHttps(req) ? '; Secure' : ''}`;

  // ---------- routes ----------

  const route = (method, pattern, handler, opts = {}) => ({ method, pattern, handler, ...opts });

  const routes = [
    route('GET', /^\/api\/health$/, ({ res }) => sendJson(res, 200, { ok: true })),
    route('GET', /^\/api\/config$/, ({ res }) => sendJson(res, 200, domain.publicConfig())),
    route('GET', /^\/api\/menu$/, ({ res }) => sendJson(res, 200, domain.publicMenu())),

    // Which times can be booked on a date?
    route('GET', /^\/api\/day$/, ({ res, url }) => {
      const date = url.searchParams.get('date');
      if (!isValidDateString(date)) return sendError(res, 400, 'VALIDATION', { fields: { date: 'INVALID_DATE' } });
      const info = domain.dayInfo(date);
      return sendJson(res, 200, { date, status: info.status, slots: info.slots.map(fromMinutes) });
    }),

    // Workflow step 3: free tables for date + time + guests (3a: suggestions if none).
    // Contains no personal data of other guests.
    route('GET', /^\/api\/availability$/, ({ res, url }) => {
      const date = url.searchParams.get('date');
      const time = url.searchParams.get('time');
      const guests = Number(url.searchParams.get('guests'));
      const fields = {};
      if (!isValidDateString(date)) fields.date = 'INVALID_DATE';
      const startMin = time && time !== '24:00' ? toMinutes(time) : null;
      if (startMin === null) fields.time = 'INVALID_TIME';
      if (!Number.isInteger(guests) || guests < 1 || guests > config.maxGuests) fields.guests = 'INVALID_GUESTS';
      if (Object.keys(fields).length) return sendError(res, 400, 'VALIDATION', { fields });
      const problem = slotProblem(date, startMin, guests);
      if (problem) return sendError(res, 422, 'SLOT_UNAVAILABLE', problem);
      const tables = domain.freeTables(date, startMin, guests);
      return sendJson(res, 200, {
        date, time, guests, tables,
        suggestions: tables.length ? [] : domain.suggestions(date, startMin, guests)
      });
    }),

    // Workflow step 6: save the reservation.
    route('POST', /^\/api\/reservations$/, async ({ res, body }) => {
      const result = domain.createReservation(body);
      if (!result.ok) return errorFrom(res, result);
      const payload = { reservation: domain.customerView(result.reservation) };
      if (result.replay) return sendJson(res, 200, payload);
      return saveThenSend(res, 201, payload);
    }),

    // ---- Guest: manage own reservation with ID + phone ----
    route('POST', /^\/api\/customer\/lookup$/, (ctx) =>
      withOwner(ctx, (r) => sendJson(ctx.res, 200, { reservation: domain.customerView(r) }))),

    route('POST', /^\/api\/customer\/cancel$/, (ctx) =>
      withOwner(ctx, (r) => {
        const result = domain.customerCancel(r);
        if (!result.ok) return errorFrom(ctx.res, result);
        return saveThenSend(ctx.res, 200, { reservation: domain.customerView(r) });
      })),

    route('POST', /^\/api\/customer\/preorder$/, (ctx) =>
      withOwner(ctx, (r) => {
        const result = domain.customerSetPreorder(r, ctx.body.items);
        if (!result.ok) return errorFrom(ctx.res, result);
        return saveThenSend(ctx.res, 200, { reservation: domain.customerView(r) });
      })),

    route('POST', /^\/api\/customer\/orders$/, (ctx) =>
      withOwner(ctx, (r) => {
        const result = domain.customerPlaceOrder(r, ctx.body.items, ctx.body.idempotencyKey);
        if (!result.ok) return errorFrom(ctx.res, result);
        const payload = { order: result.order, reservation: domain.customerView(r) };
        if (result.replay) return sendJson(ctx.res, 200, payload);
        return saveThenSend(ctx.res, 201, payload);
      })),

    // ---- Waiter ----
    route('POST', /^\/api\/staff\/login$/, async ({ req, res, body, ip }) => {
      const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
      const userKey = 'user:' + username;
      const ipKey = 'ip:' + ip;
      if (rateLimited(res, [[limits.loginByUser, userKey], [limits.loginByIp, ipKey]])) return undefined;
      const session = await auth.login(username, body.password);
      if (!session) {
        limits.loginByUser.hit(userKey);
        limits.loginByIp.hit(ipKey);
        return sendError(res, 401, 'INVALID_CREDENTIALS');
      }
      limits.loginByUser.reset(userKey);
      return sendJson(res, 200, { username: session.username },
        { 'Set-Cookie': sessionCookie(req, session.token, Math.floor(auth.ttl / 1000)) });
    }),

    route('POST', /^\/api\/staff\/logout$/, ({ req, res, session }) => {
      auth.logout(session.token);
      return sendJson(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(req, '', 0) });
    }, { staff: true }),

    route('GET', /^\/api\/staff\/me$/, ({ res, session }) => sendJson(res, 200, { username: session.username }), { staff: true }),

    route('GET', /^\/api\/staff\/reservations$/, ({ res, url }) => {
      const date = url.searchParams.get('date');
      if (!isValidDateString(date)) return sendError(res, 400, 'VALIDATION', { fields: { date: 'INVALID_DATE' } });
      return sendJson(res, 200, domain.staffDay(date));
    }, { staff: true }),

    // Workflow step 7: the waiter looks up the reservation ID.
    route('GET', /^\/api\/staff\/reservations\/([^/]+)$/, ({ res, params }) => {
      const r = domain.findById(params[0]);
      if (!r) return sendError(res, 404, 'NOT_FOUND');
      return sendJson(res, 200, { reservation: domain.staffView(r) });
    }, { staff: true }),

    route('POST', /^\/api\/staff\/reservations\/([^/]+)\/(checkin|complete|noshow|cancel)$/, ({ res, params, session }) => {
      const r = domain.findById(params[0]);
      if (!r) return sendError(res, 404, 'NOT_FOUND');
      const result = domain.staffAction(r, params[1], session.username);
      if (!result.ok) return errorFrom(res, result);
      return saveThenSend(res, 200, { reservation: domain.staffView(r) });
    }, { staff: true }),

    // Walk-in: which tables can be given to a group right now?
    route('GET', /^\/api\/staff\/walk-in-tables$/, ({ res, url }) => {
      const guests = Number(url.searchParams.get('guests'));
      if (!Number.isInteger(guests) || guests < 1 || guests > config.maxGuests) {
        return sendError(res, 400, 'VALIDATION', { fields: { guests: 'INVALID_GUESTS' } });
      }
      return sendJson(res, 200, {
        guests,
        tables: config.tables.map((tb) => ({ id: tb.id, seats: tb.seats, area: tb.area, minGuests: tb.minGuests })),
        freeIds: domain.walkInTables(guests)
      });
    }, { staff: true }),

    // Walk-in: seat guests without a reservation; they are checked in at once.
    route('POST', /^\/api\/staff\/walk-ins$/, ({ res, body, session }) => {
      const result = domain.createWalkIn(body, session.username);
      if (!result.ok) return errorFrom(res, result);
      return saveThenSend(res, 201, { reservation: domain.staffView(result.reservation) });
    }, { staff: true }),

    // New guest QR code (the old one stops working).
    route('POST', /^\/api\/staff\/reservations\/([^/]+)\/guest-link$/, ({ res, params, session }) => {
      const r = domain.findById(params[0]);
      if (!r) return sendError(res, 404, 'NOT_FOUND');
      const result = domain.staffRenewGuestToken(r, session.username);
      if (!result.ok) return errorFrom(res, result);
      return saveThenSend(res, 200, { reservation: domain.staffView(r) });
    }, { staff: true }),

    route('GET', /^\/api\/staff\/orders$/, ({ res }) => sendJson(res, 200, { orders: domain.openOrders() }), { staff: true }),

    route('POST', /^\/api\/staff\/orders\/([^/]+)\/served$/, ({ res, params, session }) => {
      const result = domain.staffMarkServed(params[0], session.username);
      if (!result.ok) return errorFrom(res, result);
      return saveThenSend(res, 200, { order: result.order });
    }, { staff: true })
  ];

  async function handleApi(req, res, url) {
    const method = req.method === 'HEAD' ? 'GET' : req.method;
    if (method !== 'GET' && !sameOrigin(req)) return sendError(res, 403, 'FORBIDDEN_ORIGIN');

    let pathMatched = false;
    for (const r of routes) {
      const m = r.pattern.exec(url.pathname);
      if (!m) continue;
      pathMatched = true;
      if (r.method !== method) continue;

      let params;
      try {
        params = m.slice(1).map((p) => decodeURIComponent(p));
      } catch {
        return sendError(res, 400, 'BAD_REQUEST');
      }
      const ctx = { req, res, url, params, ip: clientIp(req), body: {} };
      if (r.staff) {
        const session = auth.getSession(parseCookies(req.headers.cookie));
        if (!session) return sendError(res, 401, 'UNAUTHENTICATED');
        ctx.session = session;
      }
      if (method === 'POST') {
        try {
          ctx.body = await readJsonBody(req, BODY_LIMIT);
        } catch (err) {
          if (!(err instanceof HttpError)) throw err;
          return sendError(res, err.status, err.code, {}, { Connection: 'close' });
        }
      }
      return r.handler(ctx);
    }
    if (pathMatched) return sendError(res, 405, 'METHOD_NOT_ALLOWED');
    return sendError(res, 404, 'NOT_FOUND');
  }

  async function handle(req, res) {
    const started = Date.now();
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
    let url;
    try {
      url = new URL(req.url, 'http://localhost');
    } catch {
      return sendError(res, 400, 'BAD_REQUEST');
    }
    if (url.pathname.startsWith('/api/')) await handleApi(req, res, url);
    else await serveStatic(req, res, publicDir);
    if (options.logRequests) log.info(`${req.method} ${url.pathname} ${res.statusCode} ${Date.now() - started}ms`);
    return undefined;
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch((err) => {
      log.error('[http] Unexpected error:', err);
      if (!res.headersSent) sendError(res, 500, 'INTERNAL');
      else res.end();
    });
  });

  // Housekeeping: forget old failed attempts and sessions; apply data retention hourly.
  const housekeeping = setInterval(() => {
    Object.values(limits).forEach((l) => l.cleanup());
    auth.cleanup();
  }, 10 * MINUTE);
  const retentionTimer = setInterval(() => {
    if (domain.runRetention().changed) store.save().catch((err) => log.error('[store] Saving failed:', err));
  }, 60 * MINUTE);
  housekeeping.unref();
  retentionTimer.unref();

  async function close() {
    clearInterval(housekeeping);
    clearInterval(retentionTimer);
    await new Promise((resolve) => {
      server.close(() => resolve());
      if (server.closeAllConnections) server.closeAllConnections();
    });
    try {
      await store.save();
    } finally {
      store.releaseLock();
    }
  }

  return { server, domain, store, auth, config, generatedPassword, close };
}
