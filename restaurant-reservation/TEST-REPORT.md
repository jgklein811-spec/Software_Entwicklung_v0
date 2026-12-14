# Test report

Last test run: **14 December 2026**, on the version in `main` from commit `8fc5338` on (new opening hours:
Monday evening open, Wednesday open all day; new dishes), started in an empty data folder. Node.js 22.
Browsers: Chrome automated (headless, Playwright); Firefox, Safari and Edge tested by hand.
The first full run was on 30 November 2026 (70 tests); rows that were not repeated say so.

## 1. Automated tests – `npm test`

**95 tests in 29 groups, 95 passed, 0 failed** (about 3 s).

| File | What is checked |
|---|---|
| `tests/brief.test.js` | functional criterion · the other team's functional check (T4, Customer A/B, waiter lookup, different IDs) · workflow 3a suggestions (and that each suggested time really has a free table) · booking ownership (non-owner refused, reservation stays *booked* and the table stays blocked, the same answer for an unknown ID, owner may cancel with a differently written phone number, the table is free again) · guessing protection |
| `tests/booking-rules.test.js` | 25 simultaneous bookings of one table → exactly 1 succeeds · the 90-minute duration blocks overlapping times · opening hours (Monday evening open, Wednesday 46 start times from 00:00 to 22:30), past times, holidays 24/25 Dec closed, booking horizon, odd times · input validation (guests, table size, name, phone, allergens + consent, notes, preorder) · server-side prices · phone limit · double-submit protection |
| `tests/waiter-and-ordering.test.js` | waiter login, lockout, cookie flags, logout · check-in only on the day · ordering only after check-in · double tap creates one order · mark as served · *guests have left* frees the table · no-show only after 15 min · preorder deadline · cancel deadline · waiter cancel · day list and summary |
| `tests/walk-in-and-guest-qr.test.js` | walk-in guests: only waiters can seat them, only free and fitting tables, the table is then blocked for online bookings, not while the restaurant is closed · guest QR code: created at check-in, logs the guest in without ID and phone, wrong links refused, a new code replaces the old one, stops working after *guests have left*, survives a server restart |
| `tests/security-and-storage.test.js` | security headers · no files outside `public/` (path traversal) · wrong content type, broken JSON, over 32 KB · requests from other websites · no personal data in public answers · data survives a restart · second copy on the same data folder is refused · lock left by a crash is taken over · damaged file is kept aside and the backup is used · automatic anonymisation after 30 days, deletion after 365 days |
| `tests/extra-checks.test.js` | last start time per weekday (Tue/Thu 21:30, Fri 22:00 and 22:30 refused, Sun 13:30 and 21:00) · booking horizon: day 60 bookable, day 61 refused · waiter session still valid after 11 h, extended by use, ended after 12.5 h · public menu: price, allergens, names in German and English, no internal `available` flag, new dishes included · file server: 405 for other methods, 400 for broken URL encoding and null byte, 304 for a matching ETag |
| `tests/units.test.js` | phone number spellings · reservation ID input (lower case, spaces, O/0, QR link) · text cleaning · names in any alphabet · dates, leap years, daylight-saving time · QR code · configuration check |
| `tests/i18n.test.js` | German and English have the same keys and placeholders · every text key used in the code exists · every error code the server can send has a message in both languages |

## 2. Robot Framework – acceptance criteria

`robot --outputdir tests/robot/results tests/robot/` against a server started with
`node server.js --data ./robot-data --now "2026-12-08T10:00"` (how to run it: [README, section 3](README.md#3-check-the-results-yourself)).
**30 tests, 30 passed, 0 failed.** Report: [`tests/robot/results/report.html`](tests/robot/results/report.html).
The suites were run twice in a row on the same server: same result (they cancel their own bookings).
*Not repeated after the opening-hours change (commit `8fc5338`): Python/Robot was not available in that run.
Please run it again before handing in – the suites book Tue–Wed evenings, which are still open.*

| Suite | Criterion | Result |
|---|---|---|
| `double_booking.robot` | AC-1 no double booking (also 20 simultaneous bookings of one table → exactly 1 saved) – see [EVIDENCE.md](EVIDENCE.md) | 4 of 4 passed |
| `table_suitability.robot` | criterion 8: a table is only offered/bookable if the party fits; groups over 8 contact the restaurant | 6 of 6 passed |
| `table_size.robot` | equivalence classes guests × table size (8 valid, 12 invalid combinations) | 20 of 20 passed |

## 3. Quality scenario – time from "Reserve" to the visible reservation ID

Measured in Chrome from the click on **Reserve** until the reservation ID is visible, with a free table
each time (rule from the revised check: within 3 s in at least 4 of 5 attempts per browser and language).

| | English | German |
|---|---|---|
| Normal operation | 5 of 5 under 3 s (56, 57, 59, 55, 60 ms) | 5 of 5 under 3 s (57, 53, 50, 57, 54 ms) |
| While 50 simulated guests book at the same time | 5 of 5 under 3 s (61, 60, 66, 43, 60 ms) | 5 of 5 under 3 s (44, 62, 59, 46, 60 ms) |

The **download button** was visible on every confirmation (20 of 20).

**Background load during the second row** (`scripts/loadtest.js --duration 60`): 50 guests booking
non-stop for 60 s → 994 reservations confirmed, slowest confirmation 106 ms, no errors.
Afterwards, the data file was checked: 1,019 reservations, **0 double-booked tables**.

**Standard load test** (`npm run loadtest`, 50 guests × 3 bookings at the same time, 14 Dec): 150 confirmed,
median 19 ms, slowest 51 ms, 0 double-booked tables → **PASS**.
**Stress test** (30 November, not repeated): 50 guests × 40 bookings, until the restaurant was fully booked
for 60 days: 834 confirmed, 120 simultaneous clicks on an already-taken table handled correctly,
slowest confirmation 70 ms, 0 double bookings.

The timing above was measured automatically in Chrome. **Firefox, Safari and Edge were tested by hand**
by the team (see section 4).

## 4. Further checks in the browser

| Check | Result |
|---|---|
| 14 Dec: guest journey (book with allergy and preorder → confirmation → *My reservation*: wrong phone refused, right phone → order at the table) and waiter journey (login → check in with guest QR code → walk-in → order served), desktop and phone size, German and English | passed, no JavaScript errors |
| Firefox, Safari and Edge, tested by hand: guest and waiter journey | passed |
| 30 Nov: complete guest and waiter journey including *guests have left*, desktop and phone size, German and English | passed, no JavaScript errors |
| Every page in both languages scanned for leftovers ("null", "undefined", `{placeholder}`, untranslated keys) | none found |
| QR code on the confirmation and in the downloaded PNG decoded with an independent decoder (OpenCV) | decodes to the reservation link |
| QR generator: all 40 sizes × 4 error-correction levels × 8 masks decoded with OpenCV | 170 of 170 correct |
| Calendar file (.ics): 18:30 in Berlin | `DTSTART:…T173000Z` – correct in UTC |
| Guest name `<img src=x onerror=…>` and note `<script>…</script>` shown on the waiter page | shown as text, no script executed |
| Waiter types an ID while the list refreshes itself | the typed text and the focus are kept |
| Starting a second copy on the same data folder, and `--reset-staff-password` while the server runs | both refused with an explanation |

## 5. Known gaps

What we know is **not** covered or not solved. We show these openly instead of hiding them.

| Gap | What it means | Evidence |
|---|---|---|
| **Booking stays behind after a storage error** (reproduced by an AI) | If saving to disk fails, the guest gets an error (503) and no reservation ID. The booking still stays in memory, blocks the table for other guests (409) and is written to `db.json` with the next successful save. The guest does not know about it and cannot find or cancel it. Not fixed. | `node docs/evidence/storage-error/reproduce-storage-error.js` → `GAP CONFIRMED`, output in [`docs/evidence/storage-error/result.txt`](docs/evidence/storage-error/result.txt) |
| **Time rules TOO_SOON and INVALID_TIME only tested on the search** | Tests check them on `GET /api/availability`, but not on `POST /api/reservations` (booking directly). The server code uses the same check for both, but no test proves it for booking. | `tests/booking-rules.test.js`, `tests/extra-checks.test.js` |
| **Browser journeys without a script** | The guest and waiter journeys in the browser were checked by hand and with one-off Playwright runs. No browser test is part of `npm test`, so a broken page would not make the tests fail. | section 4 |
| **Only one server process tested** | All tests, the load test and Robot run against one process with one data file. Several processes or servers (e.g. several instances on a hosting service) would not share bookings; this is not tested and not supported. | `src/store.js` (lock file refuses a second process on the same folder) |

