# Test report

Test run: 30 November 2026, on the packaged version (unzipped into an empty folder and started with
`node server.js`, no options). Node.js 22, browser: Chrome (headless, automated with Playwright).

## 1. Automated tests – `npm test`

**70 tests in 22 groups, 70 passed, 0 failed** (about 2.5 s).

| File | What is checked |
|---|---|
| `tests/brief.test.js` | functional criterion · the other team's functional check (T4, Customer A/B, waiter lookup, different IDs) · workflow 3a suggestions (and that each suggested time really has a free table) · booking ownership (non-owner refused, reservation stays *booked* and the table stays blocked, the same answer for an unknown ID, owner may cancel with a differently written phone number, the table is free again) · guessing protection |
| `tests/booking-rules.test.js` | 25 simultaneous bookings of one table → exactly 1 succeeds · the 120-minute duration blocks overlapping times · opening hours, past times, closed days, holidays, booking horizon, odd times · input validation (guests, table size, name, phone, allergens + consent, notes, preorder) · server-side prices · phone limit · double-submit protection |
| `tests/waiter-and-ordering.test.js` | waiter login, lockout, cookie flags, logout · check-in only on the day · ordering only after check-in · double tap creates one order · mark as served · *guests have left* frees the table · no-show only after 15 min · preorder deadline · cancel deadline · waiter cancel · day list and summary |
| `tests/security-and-storage.test.js` | security headers · no files outside `public/` (path traversal) · wrong content type, broken JSON, over 32 KB · requests from other websites · no personal data in public answers · data survives a restart · second copy on the same data folder is refused · lock left by a crash is taken over · damaged file is kept aside and the backup is used · automatic anonymisation after 30 days, deletion after 365 days |
| `tests/units.test.js` | phone number spellings · reservation ID input (lower case, spaces, O/0, QR link) · text cleaning · names in any alphabet · dates, leap years, daylight-saving time · QR code · configuration check |
| `tests/i18n.test.js` | German and English have the same keys and placeholders · every text key used in the code exists · every error code the server can send has a message in both languages |

## 2. Quality scenario – time from "Reserve" to the visible reservation ID

Measured in Chrome from the click on **Reserve** until the reservation ID is visible, with a free table
each time (rule from the revised check: within 3 s in at least 4 of 5 attempts per browser and language).

| | English | German |
|---|---|---|
| Normal operation | 5 of 5 under 3 s (85, 91, 64, 62, 69 ms) | 5 of 5 under 3 s (68, 66, 66, 63, 60 ms) |
| While 50 simulated guests book at the same time | 5 of 5 under 3 s (84, 82, 71, 87, 73 ms) | 5 of 5 under 3 s (78, 78, 66, 81, 85 ms) |

The **download button** was visible on every confirmation (20 of 20).

**Background load during the second row** (`scripts/loadtest.js --duration 60`): 50 guests booking
non-stop for 60 s → 631 reservations confirmed, slowest confirmation 76 ms, no errors.
Afterwards, the data file was checked: 651 reservations, **0 double-booked tables**.

**Standard load test** (`npm run loadtest`, 50 guests × 3 bookings at the same time): 150 of 150 confirmed,
median 24 ms, slowest 38 ms → **PASS**.
**Stress test** (50 guests × 40 bookings, until the restaurant was fully booked for 60 days): 834 confirmed,
120 simultaneous clicks on an already-taken table handled correctly, slowest confirmation 70 ms,
0 double bookings.

*Still to do by hand (as written in the brief):* the same timing in Firefox, Safari and Edge, in both
languages, with DevTools → Network. Only Chrome was available for the automated run.

## 3. Further checks in the browser

| Check | Result |
|---|---|
| Complete guest journey (book → confirmation → *My reservation* → order at the table) and waiter journey (login → check in → order served → guests have left), desktop and phone size, German and English | passed, no JavaScript errors |
| Every page in both languages scanned for leftovers ("null", "undefined", `{placeholder}`, untranslated keys) | none found |
| QR code on the confirmation and in the downloaded PNG decoded with an independent decoder (OpenCV) | decodes to the reservation link |
| QR generator: all 40 sizes × 4 error-correction levels × 8 masks decoded with OpenCV | 170 of 170 correct |
| Calendar file (.ics): 18:30 in Berlin | `DTSTART:…T173000Z` – correct in UTC |
| Guest name `<img src=x onerror=…>` and note `<script>…</script>` shown on the waiter page | shown as text, no script executed |
| Waiter types an ID while the list refreshes itself | the typed text and the focus are kept |
| Starting a second copy on the same data folder, and `--reset-staff-password` while the server runs | both refused with an explanation |
