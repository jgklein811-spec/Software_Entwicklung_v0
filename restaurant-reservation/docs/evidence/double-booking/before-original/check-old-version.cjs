// Repeatable check of the ORIGINAL first prototype "Tisch & Genuss" (React/Vite, before the rewrite).
// Same acceptance criterion AC-1 as tests/robot/double_booking.robot, but through the user interface,
// because the old prototype has no server and no API.
//
// 1. Start the old prototype (in archive/v0-tisch-und-genuss/):
//      npm install --legacy-peer-deps  then  npx vite --port 5174
// 2. Run:                      node check-old-version.cjs [http://127.0.0.1:5174]
//
// Needs Playwright (npm install playwright, then npx playwright install chromium).
// Exit code 0 = AC-1 met, 1 = AC-1 violated (double booking found).

const { chromium } = require('playwright');
const path = require('path');

const BASE = process.argv[2] || 'http://127.0.0.1:5174/';
const OUT = __dirname;
const TABLE = 'T7';
const TIME = '19:00';
const STORAGE_KEY = 'tisch_genuss_pos_state_v1';

async function book(page, name, phone) {
  await page.getByRole('button', { name: 'Neue Reservierung' }).first().click();
  await page.fill('#res-guest', name);
  await page.fill('#res-phone', phone);
  await page.fill('#res-party', '4');
  await page.fill('#res-time', TIME);
  await page.selectOption('#res-table', TABLE);
  await page.getByRole('button', { name: 'Reservierung speichern' }).click();
  await page.waitForTimeout(400);
}

async function savedFor(page) {
  return page.evaluate(({ key, table, time }) => {
    const state = JSON.parse(localStorage.getItem(key));
    const today = new Date().toISOString().slice(0, 10);
    return state.reservations
      .filter((r) => r.tableId === table && r.time === time && r.date === today && r.status !== 'storniert')
      .map((r) => r.guestName);
  }, { key: STORAGE_KEY, table: TABLE, time: TIME });
}

(async () => {
  const browser = await chromium.launch();
  const lines = [];
  const log = (s) => { console.log(s); lines.push(s); };

  // Case 1: two bookings in the same browser, one after the other
  const ctx = await browser.newContext({ viewport: { width: 1300, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await book(page, 'Gast A (Prüfskript)', '+49 151 1000001');
  await book(page, 'Gast B (Prüfskript)', '+49 151 1000002');
  const same = await savedFor(page);
  log(`Case 1 – same browser, ${TABLE} at ${TIME}, two bookings: ${same.length} saved (${same.join(', ')})`);
  await page.getByRole('button', { name: 'Reservierungen' }).first().click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, 'case1-two-bookings-same-table.png'), fullPage: true });

  // Case 2: two guests on two devices (two separate browsers) book the same table
  const ctxA = await browser.newContext();
  const ctxB = await browser.newContext();
  const pa = await ctxA.newPage();
  const pb = await ctxB.newPage();
  await pa.goto(BASE, { waitUntil: 'networkidle' });
  await pb.goto(BASE, { waitUntil: 'networkidle' });
  await book(pa, 'Gast C (Gerät 1)', '+49 151 1000003');
  await book(pb, 'Gast D (Gerät 2)', '+49 151 1000004');
  const a = await savedFor(pa);
  const b = await savedFor(pb);
  log(`Case 2 – two devices, ${TABLE} at ${TIME}: device 1 confirmed [${a.join(', ')}], device 2 confirmed [${b.join(', ')}]`);
  log('         each device keeps its own data (localStorage), so neither sees the other booking');

  const violated = same.length > 1 || (a.length >= 1 && b.length >= 1);
  log(violated ? 'RESULT: FAIL – AC-1 violated, the table was booked twice' : 'RESULT: PASS – AC-1 met');
  require('fs').writeFileSync(path.join(OUT, 'result.txt'), lines.join('\n') + '\n');
  await browser.close();
  process.exit(violated ? 1 : 0);
})();
