# Restaurant Table Reservation – Web App (DE/EN)

Guests reserve a table online, optionally preorder food, get a reservation ID with a QR code,
and order from the table once the waiter has checked them in. Waiters see the day's reservations,
check guests in, see new orders and mark them as served. Everything works in German and English.

Built for the project brief *"Restaurant Table Reservation Web App"* (Workflow v1, functional
criterion, quality scenario, the other team's checks, plus booking ownership).

![Waiter view](docs/screenshots/07-waiter-dashboard-en.png)

**Live version:** https://softwareentwicklungv0-production.up.railway.app (see [Online version](#online-version-railway))

**Evidence for the course (acceptance criterion → issue → change → tool output):** [EVIDENCE.md](EVIDENCE.md)
· Robot Framework suites in `tests/robot/` (`double_booking.robot`, `table_suitability.robot`, `table_size.robot`)
· Test report: [TEST-REPORT.md](TEST-REPORT.md)

---

## 1. Start it (5 minutes)

1. Install **Node.js** (version 18 or newer, the "LTS" version) from https://nodejs.org.
   Check in a terminal: `node --version`
2. Get the code and start it (or on GitHub: *Code → Download ZIP*, unzip, open a terminal in the
   folder `restaurant-reservation`):

   ```
   git clone https://github.com/jgklein811-spec/Software_Entwicklung_v0.git
   cd Software_Entwicklung_v0/restaurant-reservation
   node server.js
   ```

   Windows PowerShell: type the commands one after another (`&&` does not work there).

3. Open **http://localhost:3000** in your browser.
4. The terminal shows the **waiter password** (created on the very first start – write it down).
   Waiter area: **http://localhost:3000/#/staff**, user name `waiter`.

There is nothing to install with `npm install` – the app has **no dependencies**.
Stop the server with `Ctrl+C`. The data is kept in the `data` folder.

| What you want | Command |
|---|---|
| Phones/tablets in the same Wi-Fi should open it too | `node server.js --lan` |
| Another port | `node server.js --port 8080` |
| Separate data, e.g. for a demo | `node server.js --data ./demo-data` |
| Pretend it is Saturday evening (for demos) | `node server.js --now "2026-12-12T18:30"` |
| Set your own waiter password | `node server.js --staff-password YourPassword123` |
| Forgot the waiter password | stop the server, then `node server.js --reset-staff-password` |
| Run all automated tests | `npm test` |
| Load test with 50 simultaneous guests | `npm run loadtest` |
| All options | `node server.js --help` |

### Online version (Railway)

The app runs on [Railway](https://railway.app) at https://softwareentwicklungv0-production.up.railway.app,
built directly from this repository (folder `restaurant-reservation`). Settings:

| Setting | Value | Why |
|---|---|---|
| Start command | `node server.js --trust-proxy` | Railway puts HTTPS in front of the app |
| `HOST` | `0` | listen on all network interfaces (default is only this computer) |
| `STAFF_PASSWORD` | the waiter password (secret, not in the repository) | |
| `DATA_DIR` | `/data`, a Railway **volume** | the reservations survive a restart or new deployment |
| Instances | exactly 1 | the double-booking protection works inside one process (see [EVIDENCE.md](EVIDENCE.md)) |

Railway sets `PORT` itself.

---

## 2. Demo for the class (follows the brief)

Use `--now`, because check-in only works on the day of the reservation and the restaurant is
closed on Mondays:

```
node server.js --data ./demo-data --now "2026-12-12T18:00"
```

1. **Customer A** (normal browser window): *Reserve a table* → 12 Dec, 19:00, 4 guests →
   table **T4** → name + phone → no preorder → *Reserve*. The confirmation shows the
   **reservation ID**, the **QR code** and the **download button**.
2. **Waiter** (private/incognito window): `…/#/staff` → log in → type the ID (or scan the QR code)
   → the page shows table T4, 19:00, 4 guests → *Check in*.
3. **Customer B** (another private window): search 12 Dec, 19:00, 4 guests → **T4 is not offered**.
   Book another table → **the ID is different**.
4. **Ownership**: *My reservation* with A's ID and B's phone number → **refused**, nothing changes.
   With A's phone number (written any way, e.g. `0151…` or `+49 151…`) → A's reservation opens.
5. **Ordering at the table**: A is checked in → *My reservation* shows the menu → *Send order* →
   the waiter sees it under *New orders from tables* → *Mark as served*.
6. Switch **DE/EN** in the top right corner at any time.
7. **Guest QR code**: after *Check in* the waiter sees a QR code. The guests scan it with their
   phone and land on their own page, ready to order – no ID or phone number needed. The code
   only works while the guests are checked in; *Guests have left* makes it invalid.
   *Show guest QR code* on the reservation page shows it again, *New code* replaces it.
8. **Walk-in** (guests without a reservation): waiter dashboard → *Walk-in* → number of guests →
   choose a free table on the plan → *Seat guests and show QR code*. The table is blocked for the
   reservation duration (tables with a reservation in that time are not offered), and the guests
   order with the QR code like everyone else. Only possible during opening hours.

With `--lan` the terminal prints an address like `http://192.168.1.20:3000`. Open it on phones in
the same Wi-Fi. A logged-in waiter phone that scans a guest's QR code goes straight to the check-in page.
(Campus Wi-Fi often blocks connections between devices – a phone hotspot works.)

---

## 3. Check the results yourself

Everything below runs on your own computer and does not touch the `data` folder. Expected results are
from our last run (see [TEST-REPORT.md](TEST-REPORT.md)).

**a) Automated tests** – in this folder:

```
npm test
```

Expected: `# tests 95`, `# pass 95`, `# fail 0`. The tests start their own server with an empty data
folder and a fixed clock, so the result does not depend on the date.

**b) Robot Framework** (acceptance criteria *no double booking*, *table suitability*, *table size*).
Needs Python 3. Once:

```
pip install robotframework robotframework-requests
```

Terminal 1 – start a server with its own data folder and a fixed date:

```
node server.js --data ./robot-data --now "2026-12-08T10:00"
```

Terminal 2 – in this folder:

```
robot --outputdir tests/robot/results tests/robot/
```

Expected: `30 tests, 30 passed, 0 failed` (double booking 4, table suitability 6, table size 20).
The report is `tests/robot/results/report.html`. The suites cancel their own bookings, so they can be
repeated on the same server. Stop the server with `Ctrl+C` and delete `robot-data` afterwards.

**c) Quality scenario** (50 guests booking at the same time, reservation ID within 3 s):

```
npm run loadtest
```

Expected: `RESULT: PASS`, `Double-booked tables: 0`. It starts its own temporary server.

**d) In the browser:** follow the demo in section 2. The timing of the quality scenario in the browser
(3 s from *Reserve* to the reservation ID) is described in [TEST-REPORT.md](TEST-REPORT.md).

---

## 4. How the brief is covered

| Brief | Where in the code | Automated test |
|---|---|---|
| Users: customer and waiter | `public/js/views/book.js`, `manage.js` (guest) · `staff.js` + `src/auth.js` (waiter login) | `tests/waiter-and-ordering.test.js` |
| Web app only, any browser | plain HTML/CSS/JS modules, no build step, `legacy.js` message for very old browsers | browser checks, see [TEST-REPORT.md](TEST-REPORT.md) |
| English and German | `public/js/i18n.js`, switch in the header, choice is remembered | `tests/i18n.test.js` (both languages complete) |
| 1 Open the reservation page (DE/EN) | `public/js/app.js` | – |
| 2 Date, time, number of guests | wizard step 1, `GET /api/day` | `booking-rules.test.js` (opening hours) |
| 3 Show free tables | `GET /api/availability`, `freeTables()` in `src/domain.js` | `brief.test.js` |
| 3a No table → nearest free times | `suggestions()` in `src/domain.js` | `brief.test.js` (workflow 3a) |
| 4 Table, name, phone, allergens, notes | wizard steps 2–3 | `booking-rules.test.js` (input validation) |
| 5 / 5a / 5b Preorder with summary and total | wizard step 4, `menuPicker()` in `components.js` | `booking-rules.test.js` (server prices) |
| 6 Save, confirmation with ID and QR code | `POST /api/reservations`, `createReservation()`, `views/confirmation.js`, `qr.js` | `brief.test.js`, `units.test.js` (QR) |
| 7 Waiter looks up the ID, checks the guest in | `views/staff.js`, `GET /api/staff/reservations/:id`, `…/checkin` | `brief.test.js`, `waiter-and-ordering.test.js` |
| Functional criterion (save, table no longer offered, unique ID) | `createReservation()` + `isTableFree()` | `brief.test.js` |
| Other team's functional check (T4, A and B) | – | `brief.test.js` |
| Quality scenario (50 users, ID within 3 s, DE/EN, download button) | one server process, saving in batches | `scripts/loadtest.js` + browser timing in [TEST-REPORT.md](TEST-REPORT.md) |
| Booking ownership (only the owner can cancel) | `findOwned()` in `src/domain.js`, `withOwner()` in `src/app.js` | `brief.test.js` (ownership) |
| Order food from the table | `views/manage.js`, `POST /api/customer/orders` | `waiter-and-ordering.test.js` |
| Guest QR code after check-in, walk-in guests (added) | `views/staff.js` (walk-in, QR dialog), `createWalkIn()` in `src/domain.js` | `walk-in-and-guest-qr.test.js` |

**Additional workflow steps** (added to Workflow v1):
8 the guest opens *My reservation* with ID + phone → views, changes the preorder (until 60 min before) or cancels (until the start time) ·
9 after check-in the guest orders from the table → the waiter marks the order as served ·
10 the waiter records *No-show* (15 min after the start) or *Guests have left* → the table is free again.

---

## 5. Problems we thought about – and what the app does

**Bookings**
- *Two guests press "Reserve" for the same table at the same moment:* the server checks and saves in one
  uninterrupted step, so only one gets it. The other immediately sees the tables that are still free.
  (Tested with 25 simultaneous clicks.)
- *Double click or a shaky mobile connection sends the booking twice:* every submit carries a random key.
  The server recognises a repeat and returns the first reservation instead of creating a second one.
- *A reservation lasts 90 minutes:* a table booked at 19:00 is also blocked at 18:00 and 20:00, not just at 19:00.
- *Times in the past, closed days (Monday, 24/25 Dec), too short notice (30 min), too far ahead (60 days),
  times like 19:15 or 23:00 (reservation would end after closing):* refused by the server, not only hidden in the browser.
- *Table too small or far too big for the party:* each table has a minimum and maximum number of guests.
- *Groups larger than 8:* the app asks them to contact the restaurant.
- *Someone books many tables with one phone number:* at most 2 reservations per number per day.

**Ownership and privacy**
- Only **reservation ID + matching phone number** open, change or cancel a reservation. A wrong phone
  number and an unknown ID give the **same** message, so nobody can find out which IDs exist.
- After 5 wrong attempts for an ID, it is paused for 15 minutes (prevents guessing phone numbers).
- IDs are random (`K7Q2-M9XD`, about 1 trillion possibilities), not counting up. They use no
  look-alike characters, and typing `O` instead of `0` still works.
- Phone numbers are compared in a standard form, so `0151 1111111`, `+49 151 1111111`,
  `0049-151-1111111` and `+49 (0)151 1111111` count as the same number.
- Allergies are health data: they are only saved after explicit consent (checkbox).
- Name, phone, allergies and notes are removed automatically 30 days after the visit, and
  everything is deleted after 365 days.
- Public answers (free tables, opening hours) never contain other guests' data. API answers are never cached.

**Security**
- Waiter passwords are stored as salted hashes (scrypt). The session cookie cannot be read by JavaScript
  and is not sent by other websites. 5 wrong passwords pause the login for 15 minutes.
- A guest name like `<script>…</script>` is shown as text, never executed (tested on the waiter page),
  and a Content-Security-Policy blocks foreign scripts.
- Requests from other websites, wrong content types, broken JSON and requests over 32 KB are refused.
  Files outside the `public` folder cannot be downloaded.

**Reliability**
- Saving writes a temporary file and then swaps it in, so a crash or power cut cannot leave a half-written file.
  The previous version is kept as `db.json.bak`. A damaged file is moved aside (not overwritten), and the backup is used.
- Starting the app twice on the same data folder is refused, because two copies would overwrite each other's bookings.
- Errors in the configuration (unknown time zone, table IDs twice, menu with unknown allergen …) are
  listed on start instead of causing strange behaviour later.

**Guests' devices**
- "Today" and all times come from the server in restaurant time (Europe/Berlin), not from the guest's
  phone clock or time zone. Daylight-saving changes are handled.
- The page works on phones over plain `http://` in the local network (no features that need HTTPS are required).
- No connection or server not answering → a clear message, and pressing *Reserve* again is safe.
- Allergen warnings: dishes containing the guest's allergens are marked when ordering, and the waiter
  sees allergies in red on the list, the detail page and every table order.
- Keyboard and screen-reader friendly: labels, error messages linked to fields, focus moves to new content.

---

## 6. Change things (no programming needed for most)

| Change | File |
|---|---|
| Restaurant name, opening hours, closed days, tables, reservation length, deadlines | `config/restaurant.json` |
| Dishes, prices (**in cents**: 1390 = €13.90), allergens | `config/menu.json` |
| Any text on the pages (always change **both** `en` and `de`) | `public/js/i18n.js` |
| Colours | top of `public/css/styles.css` |

Restart the server after changing `config/…`. If something is wrong, it tells you what and where.
Run `npm test` after changes – the tests also check that both languages are complete.
A new test file must also be added to the `test` script in `package.json` (`npm test` lists the files in `tests/`
explicitly).

---

## 7. How the code is organised

```
server.js              start script (options, startup message)
config/                restaurant settings and menu (JSON)
src/
  app.js               web server: all URLs of the API, security checks, sends the answers
  domain.js            the business rules: slots, free tables, booking, ownership, status changes
  store.js             saving to data/db.json (safe writing, backup, lock)
  auth.js              waiter login (password hash, sessions)
  config.js            reads and checks the configuration
  rateLimit.js         counts failed attempts (guessing protection)
  http.js              small helpers: JSON answers, reading requests, serving files
public/                everything the browser loads
  index.html           the single HTML page
  css/styles.css
  js/app.js            starts the app, header/footer, chooses the page from the address (#/book …)
  js/views/            one file per page: home, book, confirmation, manage, staff, privacy
  js/components.js     reusable parts: menu with +/−, messages, dialogs, form fields, QR picture
  js/floorplan.js      floor plan of the dining room (waiter overview, guests and walk-ins pick a table)
  js/i18n.js           all texts in English and German
  js/api.js            talks to the server
  js/qr.js             QR code generator (so no external library is needed)
  js/shared/           rules used by browser AND server (phone numbers, IDs, dates)
tests/                 automated tests (npm test)
tests/robot/           Robot Framework suites for the acceptance criteria
scripts/loadtest.js    load test for the quality scenario
docs/screenshots/      pictures of the app
```

**Suggested reading order to understand it:** `config/restaurant.json` → `src/domain.js`
(`createReservation`, `findOwned`) → `src/app.js` (the `routes` list) → `public/js/views/book.js`
→ `tests/brief.test.js`. One booking travels like this:
*book.js* → `post('/api/reservations')` in *api.js* → route in *app.js* → `createReservation()` in
*domain.js* → `save()` in *store.js* → answer → *confirmation.js* shows ID and QR code.

**API overview**

| Method | URL | Who | Purpose |
|---|---|---|---|
| GET | `/api/config`, `/api/menu` | everyone | settings, today's date, menu |
| GET | `/api/day?date=` | everyone | bookable times of a day |
| GET | `/api/availability?date=&time=&guests=` | everyone | free tables (+ suggestions) |
| POST | `/api/reservations` | guest | book |
| POST | `/api/customer/lookup` · `cancel` · `preorder` · `orders` | owner (ID + phone, or the guest QR code) | view, cancel, change preorder, order at the table |
| POST | `/api/staff/login` · `logout` | waiter | session |
| GET | `/api/staff/reservations?date=` · `/api/staff/reservations/:id` | waiter | day list, one reservation |
| POST | `/api/staff/reservations/:id/checkin` · `complete` · `noshow` · `cancel` | waiter | status changes |
| GET / POST | `/api/staff/orders` · `/api/staff/orders/:id/served` | waiter | table orders |
| POST | `/api/staff/reservations/:id/guest-link` | waiter | new guest QR code (the old one stops working) |
| GET / POST | `/api/staff/walk-in-tables?guests=` · `/api/staff/walk-ins` | waiter | free tables for walk-ins, seat walk-in guests |

---

## 8. Known limits (honest list)

- **Browsers:** automatically tested in Chrome; Firefox, Safari and Edge tested by hand.
- **Storage error:** if saving fails, the booking can stay behind although the guest got an error – see
  *Known gaps* in [TEST-REPORT.md](TEST-REPORT.md#5-known-gaps).
- **HTTPS:** not built in. In the local network, data travels unencrypted. For real use, put it behind a
  reverse proxy with HTTPS (e.g. Caddy) and start with `--trust-proxy` – the online version on Railway does this.
- **No SMS/e-mail verification:** someone could book with a wrong phone number. The limit of 2 per number
  and day reduces abuse. Confirmations are not sent by SMS or e-mail.
- **One shared waiter account**, no separate kitchen/manager roles, menu changes only in the JSON file.
- **No payment** – "total so far" is for information. No combining of tables for groups over 8.
- **Storage:** a JSON file is fine for one restaurant (tested with 800+ reservations). For a chain,
  replace `src/store.js` with a database.
- After 5 wrong attempts on an ID, the real owner is also paused for 15 minutes (the waiter can still help).
- After a server restart, waiters must log in again.
- The privacy text is a **template** and must be completed and checked before real use.

---

## 9. Troubleshooting

| Problem | Solution |
|---|---|
| `node` is not recognised | Install Node.js LTS, then open a **new** terminal |
| `Port 3000 is already in use` | `node server.js --port 3001` |
| `Another copy of the app … is already using the data folder` | close the other terminal window, or use `--data ./other-folder` |
| Phone cannot open the `--lan` address | same Wi-Fi? Allow Node.js in the firewall prompt. Campus/guest Wi-Fi often blocks it – use a phone hotspot |
| "The restaurant is closed on this day" | Mondays and 24/25 Dec are closed (see `config/restaurant.json`) |
| Check-in button missing | check-in is only possible on the day of the reservation (use `--now` for demos) |
| Start from scratch | stop the server and delete the `data` folder |
