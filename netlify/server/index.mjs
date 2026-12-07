// Netlify Server entry: runs the existing reservation API (restaurant-reservation/src/app.js)
// on Netlify. The static frontend in restaurant-reservation/public is served by Netlify's CDN,
// so this server only receives /api/* requests.
//
// The app itself is unchanged. This file only does what restaurant-reservation/server.js does
// locally: load the configuration, pick a data folder and hand the HTTP server to Netlify.

import { createApp } from '../../restaurant-reservation/src/app.js';
import { validateConfig } from '../../restaurant-reservation/src/config.js';
import restaurant from '../../restaurant-reservation/config/restaurant.json' with { type: 'json' };
import menu from '../../restaurant-reservation/config/menu.json' with { type: 'json' };

const problems = validateConfig(restaurant, menu);
if (problems.length) throw new Error('Configuration problems:\n  - ' + problems.join('\n  - '));

// The deployed filesystem is read-only except /tmp (per instance, cleared when it stops).
const dataDir = process.env.DATA_DIR || '/tmp/restaurant-reservation-data';

const staffPassword = process.env.STAFF_PASSWORD || undefined;
if (!staffPassword) {
  console.warn('[server] STAFF_PASSWORD is not set – a random waiter password was generated and nobody can log in.');
} else if (staffPassword.length < 8) {
  throw new Error('STAFF_PASSWORD must have at least 8 characters.');
}

const app = await createApp({ config: restaurant, menu, dataDir, staffPassword, demoOrdering: process.env.DEMO_ORDERING === 'true' });

export const config = { path: '/api/*' };

// A node:http server that is not listening yet – Netlify sends the requests to it.
export default app.server;
