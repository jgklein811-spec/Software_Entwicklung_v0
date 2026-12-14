#!/usr/bin/env node
// Start the restaurant reservation app:   node server.js
// Show all options:                       node server.js --help

import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { createApp, ROOT_DIR } from './src/app.js';
import { loadConfig } from './src/config.js';
import { createStore } from './src/store.js';
import { createAuth, generatePassword } from './src/auth.js';
import { isValidDateString, toMinutes, zonedTimeToUtcMs } from './src/time.js';

const HELP = `
Restaurant table reservation – start options

  node server.js                     start on http://localhost:3000 (only this computer)
  node server.js --lan               also reachable from phones/tablets in the same Wi-Fi
  node server.js --port 8080         use another port
  node server.js --data ./demo-data  keep the data in another folder
  node server.js --staff-password <password>
                                     set the waiter password (min. 8 characters)
  node server.js --reset-staff-password
                                     create a new random waiter password and exit
  node server.js --now "2026-12-12T18:45"
                                     pretend it is this date/time (restaurant time) –
                                     handy for demos of check-in and ordering at the table
  node server.js --demo-ordering     TEST ONLY: guests can order right after booking,
                                     without being checked in by the waiter
  node server.js --trust-proxy       when running behind a reverse proxy (HTTPS)
  node server.js --log-requests      print every request (method, path, status, time)
`;

function fail(message) {
  console.error(`\n${message}\n`);
  process.exit(1);
}

let args;
try {
  ({ values: args } = parseArgs({
    options: {
      port: { type: 'string' },
      host: { type: 'string' },
      lan: { type: 'boolean' },
      data: { type: 'string' },
      'staff-password': { type: 'string' },
      'reset-staff-password': { type: 'boolean' },
      now: { type: 'string' },
      'trust-proxy': { type: 'boolean' },
      'log-requests': { type: 'boolean' },
      'demo-ordering': { type: 'boolean' },
      help: { type: 'boolean', short: 'h' }
    },
    strict: true
  }));
} catch (err) {
  fail(`${err.message}\n${HELP}`);
}

if (args.help) {
  console.log(HELP);
  process.exit(0);
}

let loaded;
try {
  loaded = loadConfig(ROOT_DIR);
} catch (err) {
  fail(err.message);
}

const dataDir = path.resolve(args.data || process.env.DATA_DIR || path.join(ROOT_DIR, 'data'));
const port = Number(args.port || process.env.PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) fail(`Invalid port "${args.port}".`);
const host = args.host || process.env.HOST || (args.lan ? '0.0.0.0' : '127.0.0.1');

const staffPassword = args['staff-password'] || process.env.STAFF_PASSWORD;
if (staffPassword !== undefined && staffPassword.length < 8) fail('The waiter password must have at least 8 characters.');

if (args['reset-staff-password']) {
  let store;
  try {
    store = createStore(dataDir);
  } catch (err) {
    fail(err.message);
  }
  const auth = createAuth({ store });
  const password = generatePassword();
  await auth.setPassword('waiter', password);
  store.saveSync();
  store.releaseLock();
  console.log(`\nNew waiter password:  ${password}\n(user name: waiter)\n`);
  process.exit(0);
}

// Optional simulated clock for demos: time runs normally, starting at the given moment.
let clock;
if (args.now) {
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})$/.exec(args.now.trim());
  if (!m || !isValidDateString(m[1]) || toMinutes(m[2]) === null) fail('--now must look like "2026-12-12T18:45".');
  const offset = zonedTimeToUtcMs(m[1], m[2], loaded.config.timezone) - Date.now();
  clock = () => new Date(Date.now() + offset);
}

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push(a.address);
  }
  return out;
}

const listensOnAll = host === '0.0.0.0' || host === '::';
const lanUrls = listensOnAll ? lanAddresses().map((ip) => `http://${ip}:${port}`) : [];

let app;
try {
  app = await createApp({
    config: loaded.config,
    menu: loaded.menu,
    dataDir,
    clock,
    staffPassword,
    trustProxy: args['trust-proxy'],
    logRequests: args['log-requests'],
    demoOrdering: args['demo-ordering'],
    // With --lan, QR codes should contain an address that other devices can open.
    publicBaseUrl: lanUrls[0]
  });
} catch (err) {
  fail(err.message);
}

app.server.on('error', (err) => {
  app.store.releaseLock();
  if (err.code === 'EADDRINUSE') fail(`Port ${port} is already in use. Try: node server.js --port ${port + 1}`);
  if (err.code === 'EACCES') fail(`No permission to use port ${port}. Try a port above 1024, e.g. --port 3000.`);
  fail(err.message);
});

app.server.listen(port, host, () => {
  const local = listensOnAll || host === '127.0.0.1' || host === 'localhost' ? `http://localhost:${port}` : `http://${host}:${port}`;
  const lines = [
    '',
    `  ${loaded.config.name} – table reservation is running`,
    '',
    `  Guests:      ${local}`,
    `  Waiter:      ${local}/#/staff   (user name: waiter)`
  ];
  if (app.generatedPassword) {
    lines.push(`  Password:    ${app.generatedPassword}   <- created now, please write it down`);
  } else if (staffPassword) {
    lines.push('  Password:    the one given with --staff-password');
  } else {
    lines.push('  Password:    unchanged (forgotten? node server.js --reset-staff-password)');
  }
  for (const u of lanUrls) lines.push(`  Same Wi-Fi:  ${u}`);
  if (!listensOnAll) lines.push('  Phones/tablets: start with  node server.js --lan');
  if (clock) lines.push(`  Simulated time starts at ${args.now} (${loaded.config.timezone})`);
  if (args['demo-ordering']) lines.push('  DEMO MODE: guests can order without check-in (testing only!)');
  lines.push(`  Data file:   ${app.store.file}`, '', '  Stop with Ctrl+C', '');
  console.log(lines.join('\n'));
});

let stopping = false;
async function shutdown() {
  if (stopping) return;
  stopping = true;
  console.log('\nStopping… saving data.');
  try {
    await app.close();
  } finally {
    process.exit(0);
  }
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
