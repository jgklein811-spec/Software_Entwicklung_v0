# Restaurant Table Reservation – Semester Project

A web app for a restaurant, in German and English: guests reserve a table online, optionally preorder food
and get a reservation ID with a QR code. At the restaurant the waiter checks them in; then the guests order
from their table with their phone. Waiters see the day on a floor plan, seat walk-in guests and mark orders
as served.

**Live version:** https://softwareentwicklungv0-production.up.railway.app
(waiter area: [`/#/staff`](https://softwareentwicklungv0-production.up.railway.app/#/staff), user name `waiter`,
password on request from the team)

**Team:** [@jgklein811-spec](https://github.com/jgklein811-spec) · [@vinc808D](https://github.com/vinc808D) ·
[@luiszaengerlein06-web](https://github.com/luiszaengerlein06-web) · [@Jan-wnck](https://github.com/Jan-wnck)

**Submitted version:** Git tag [`v1.0`](https://github.com/jgklein811-spec/Software_Entwicklung_v0/tree/v1.0)

![Waiter dashboard with floor plan](restaurant-reservation/docs/screenshots/07-waiter-dashboard-en.png)

## Run it in 3 steps

You need [Node.js](https://nodejs.org) 18 or newer (the "LTS" version). The app has no other dependencies –
no `npm install`, no database, no build step.

```
git clone https://github.com/jgklein811-spec/Software_Entwicklung_v0.git
cd Software_Entwicklung_v0/restaurant-reservation
node server.js
```

Then open http://localhost:3000. The terminal shows the waiter password on the first start.
(Windows PowerShell: type the three commands one after another; `&&` does not work there.)

## Check the results

From the folder `restaurant-reservation`:

| What | Command | Expected |
|---|---|---|
| Automated tests | `npm test` | 95 tests, 95 passed |
| Robot Framework suites (acceptance criteria) | see [README → 3. Check the results yourself](restaurant-reservation/README.md#3-check-the-results-yourself) | 30 tests, 30 passed |
| Quality scenario: 50 guests booking at the same time | `npm run loadtest` | PASS, 0 double-booked tables |
| Demo of the whole workflow in the browser | [README → 2. Demo](restaurant-reservation/README.md#2-demo-for-the-class-follows-the-brief) | as described there |

The sample data for a run is the demo restaurant in `restaurant-reservation/config/`
(`restaurant.json`: opening hours and 7 tables, `menu.json`: menu with prices and allergens).
The demo walkthrough creates the bookings.

## Documents

| Document | Content |
|---|---|
| [restaurant-reservation/README.md](restaurant-reservation/README.md) | Setup, demo, how the brief is covered, design decisions, code structure, known limits |
| [restaurant-reservation/EVIDENCE.md](restaurant-reservation/EVIDENCE.md) | Evidence record: acceptance criterion *no double booking* → issue [#8](https://github.com/jgklein811-spec/Software_Entwicklung_v0/issues/8) → change → Robot Framework output |
| [restaurant-reservation/TEST-REPORT.md](restaurant-reservation/TEST-REPORT.md) | Test report: automated tests, Robot Framework, load test, quality scenario, browser checks |

## What is where

| Folder | Content |
|---|---|
| [`restaurant-reservation/`](restaurant-reservation/) | **The app** (server, browser pages, configuration, tests) |
| [`archive/v0-html-prototype/`](archive/v0-html-prototype/) | First click prototype: one HTML page, no server (1 Dec) |
| [`archive/v0-tisch-und-genuss/`](archive/v0-tisch-und-genuss/) | First working prototype “Tisch & Genuss” (React, data only in the browser) – the “before” in the evidence record |
| [`archive/demo-ordering-changes/`](archive/demo-ordering-changes/) | Experiment (7 Dec): ordering without check-in; not part of the app and not runnable on its own |
