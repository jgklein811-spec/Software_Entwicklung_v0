# Nachweis: Keine Doppelbuchung

Kurzer Nachweis für die Abgabe: **Akzeptanzkriterium → Befund (Issue) → Änderung → Werkzeug-Ergebnis.**

| | |
|---|---|
| Akzeptanzkriterium | **AC-1 Keine Doppelbuchung** (unten) |
| Befund | GitHub-Issue [#8 „Ein Tisch kann doppelt gebucht werden“](https://github.com/jgklein811-spec/Software_Entwicklung_v0/issues/8) |
| Vorher | Erster Prototyp **„Tisch & Genuss“** (React/Vite, nur im Browser, Daten im `localStorage`) |
| Änderung | Neu aufgebaut mit Server: Prüfung „Tisch noch frei?“ und Speichern in einem Schritt, zentral gespeichert, `createReservation()` in `src/domain.js` |
| Werkzeuge | Robot Framework (`tests/robot/double_booking.robot`), Node-Testrunner (`npm test`), Playwright-Prüfskript für den alten Prototyp |
| Geprüfte App-Version | `b307ba5` (Tag `v0.2`) |
| Ergebnis vorher | Alter Prototyp: T7 um 19:00 **zweimal gespeichert**, im selben Browser und auf zwei Geräten |
| Ergebnis nachher | Robot: **4 von 4 bestanden**, genau 1 von 20 gleichzeitigen Buchungen gespeichert · `npm test`: 70 von 70 |

---

## 1. Akzeptanzkriterium AC-1

> **Gegeben** ein Tisch ist für eine Uhrzeit reserviert,
> **wenn** ein anderer Gast denselben Tisch für eine überlappende Zeit bucht (auch im selben Moment),
> **dann** wird genau eine Reservierung gespeichert, und der andere Gast bekommt die klare Meldung
> „Tisch schon vergeben“ mit den Tischen, die noch frei sind.

Überlappend heißt: Eine Reservierung dauert 90 Minuten. Eine Buchung um 19:00 blockiert den Tisch
deshalb auch für Startzeiten von 18:00 bis 20:00. Um 17:30 und um 20:30 ist er frei.

## 2. Befund (vorher)

Beim Ausprobieren unseres ersten Prototyps **„Tisch & Genuss“** haben wir gemerkt, dass ein Tisch doppelt
gebucht werden kann: Zwei Gäste konnten denselben Tisch zur selben Zeit reservieren, und beide bekamen
die Bestätigung „Reservierung gespeichert“. Festgehalten in Issue
[#8](https://github.com/jgklein811-spec/Software_Entwicklung_v0/issues/8).

Der erste Prototyp war eine React/Vite-App, die nur im Browser läuft. Wir haben die App danach neu
aufgebaut. Der heutige Code beginnt mit dem Upload `2164b4a` (06.12.2026). Den ersten Prototyp haben wir
zum Vergleich in [`archive/v0-tisch-und-genuss/`](../archive/v0-tisch-und-genuss/) abgelegt, mit Anleitung zum Starten.
Im alten Prototyp gab es **zwei Ursachen**:

1. **Keine Prüfung:** `createReservation()` in `src/context/RestaurantContext.tsx` legt die Reservierung
   an, ohne nachzusehen, ob der Tisch zu dieser Zeit schon belegt ist.
2. **Kein gemeinsamer Speicher:** Alle Daten liegen im `localStorage` des jeweiligen Browsers. Zwei Gäste
   auf zwei Geräten sehen die Buchungen des anderen gar nicht.

**Wiederholbare Prüfung des alten Prototyps:**
[`docs/evidence/double-booking/before-original/check-old-version.cjs`](docs/evidence/double-booking/before-original/check-old-version.cjs)
(Playwright, über die Oberfläche, denn der alte Prototyp hat keinen Server). Ergebnis
([`result.txt`](docs/evidence/double-booking/before-original/result.txt)):

```
Case 1 – same browser, T7 at 19:00, two bookings: 2 saved (Gast B (Prüfskript), Gast A (Prüfskript))
Case 2 – two devices, T7 at 19:00: device 1 confirmed [Gast C (Gerät 1)], device 2 confirmed [Gast D (Gerät 2)]
RESULT: FAIL – AC-1 violated, the table was booked twice
```

Screenshot: [`case1-two-bookings-same-table.png`](docs/evidence/double-booking/before-original/case1-two-bookings-same-table.png).
Zwei Reservierungen für Tisch T7 um 19:00 und zweimal die Meldung „Reservierung gespeichert“.

**Erkennt auch der Robot-Test den Fehler?** Der alte Prototyp hat keine Programmierschnittstelle (API),
deshalb kann der Robot-Test ihn nicht direkt prüfen. Damit der Robot-Test trotzdem einen Vorher-Lauf hat,
haben wir in einer **Kopie** der heutigen App genau die eine Prüfung ausgeschaltet, die Doppelbuchungen
verhindert ([`reconstructed-defect.diff`](docs/evidence/double-booking/before/reconstructed-defect.diff)).
Diese Kopie ist nicht Teil des Repositorys. Ergebnis: Der Robot-Test schlägt in 3 von 4 Fällen fehl,
und von 20 gleichzeitigen Buchungen werden **20** gespeichert. Der Test erkennt den Fehler also.

## 3. Änderung

Wir haben die App neu aufgebaut, mit einem Server, der alle Buchungen zentral speichert (`src/store.js`).
Damit sehen alle Geräte dieselben Daten (Ursache 2). Gegen Ursache 1 passiert in `src/domain.js` → `createReservation()` die Prüfung, ob der Tisch frei ist
(`isTableFree()`, berücksichtigt die 90 Minuten), **im selben Schritt** wie das Anlegen der Reservierung:

```js
if (!isTableFree(value.tableId, value.date, value.startMin)) {
  const tables = freeTables(value.date, value.startMin, value.guests).map(publicTable);
  return fail(409, 'TABLE_TAKEN', { tables, ... });
}
// … erst danach wird die Reservierung angelegt und gespeichert
```

- **Warum das reicht:** Node.js arbeitet eine Anfrage ohne Unterbrechung ab, solange kein `await`
  dazwischen steht. Zwischen der Prüfung und dem Anlegen kann deshalb keine zweite Buchung „dazwischenrutschen“.
- **Klare Meldung:** Wer zu spät ist, bekommt `409 TABLE_TAKEN` mit den noch freien Tischen.
  Die Buchungsseite zeigt dann „Leider wurde dieser Tisch gerade von jemand anderem gebucht. Bitte wählen
  Sie einen anderen Tisch.“ und bietet die freien Tische an (`public/js/views/book.js`).
- **Doppelklick:** Jede Buchung trägt einen zufälligen Schlüssel. Kommt dieselbe Anfrage zweimal, gibt
  der Server die erste Reservierung zurück, statt eine zweite anzulegen.
- Die Prüfung liegt **auf dem Server**, nicht nur im Browser. Eine Anfrage am Browser vorbei wird also auch abgelehnt.

## 4. Wiederholbare Prüfung

### Robot Framework: `tests/robot/double_booking.robot`

| Test | Prüft | Vorher (Kopie mit Fehler) | Nachher |
|---|---|---|---|
| TC-DB-1 | Zweite Buchung für denselben Tisch und dieselbe Zeit → `409 TABLE_TAKEN`, freie Tische ohne T4, T4 wird nicht mehr angeboten | FAIL (201 statt 409) | PASS |
| TC-DB-2 | Grenzwerte der 90 Minuten: 18:00, 18:30, 19:30, 20:00 abgelehnt, 17:30 und 20:30 frei | FAIL (18:00 wurde angenommen) | PASS |
| TC-DB-3 | 20 Anfragen **gleichzeitig** (Threads mit Startsignal, `ParallelBooking.py`) → genau 1 gespeichert, 19 × `TABLE_TAKEN` | FAIL (**20 von 20 gespeichert**) | PASS |
| TC-DB-4 | Regression: Nach dem Stornieren durch den Besitzer ist der Tisch wieder buchbar | PASS | PASS |

Berichte (im Browser öffnen):
- Vorher, Kopie mit Fehler: [`docs/evidence/double-booking/before/report.html`](docs/evidence/double-booking/before/report.html)
- Nachher: [`docs/evidence/double-booking/after/report.html`](docs/evidence/double-booking/after/report.html)

TC-DB-4 besteht auch vorher. Das ist erwartet, denn er prüft das Stornieren, und das betrifft der Fehler nicht.
Er stellt sicher, dass die Korrektur den Tisch nicht dauerhaft sperrt.

### Node-Testrunner: `npm test`

`tests/booking-rules.test.js` → *„25 guests clicking "Reserve" for the same table at the same moment:
exactly one wins“* sowie `tests/brief.test.js` → *„Functional criterion: save, stop offering the table, unique ID“*.
Ergebnis nachher: 70 von 70 bestanden ([`docs/evidence/double-booking/after/npm-test.txt`](docs/evidence/double-booking/after/npm-test.txt)).

### Selbst wiederholen

Terminal 1, im Ordner `restaurant-reservation`:

```
node server.js --data ./robot-data --now "2026-12-08T10:00"
```

Terminal 2 (einmalig: `pip install robotframework robotframework-requests`):

```
robot --outputdir tests/robot/results tests/robot/double_booking.robot
npm test
```

Die Robot-Suite storniert ihre eigenen Buchungen und lässt sich deshalb beliebig oft wiederholen.
Den alten Prototyp startet und prüft ihr wie in [`archive/v0-tisch-und-genuss/README.md`](../archive/v0-tisch-und-genuss/README.md) beschrieben.
Zum Nachstellen des Robot-Vorher-Laufs: eine Kopie des Ordners anlegen, darin die Änderung aus
`reconstructed-defect.diff` einbauen, die Kopie mit `--port 3001` starten und
`robot --variable BASE_URL:http://localhost:3001 …` ausführen.

## 5. Was der Nachweis belegt und was nicht

**Belegt:**
- Mit **einem** Server-Prozess wird ein Tisch pro Zeitraum nur einmal vergeben, auch bei 20 bis 25
  gleichzeitigen Anfragen und an den Grenzen der 90 Minuten.
- Im ersten Prototyp war die Doppelbuchung wirklich möglich, im selben Browser und auf zwei Geräten.
- Der Robot-Test erkennt den Fehler: Ohne die Prüfung schlagen 3 von 4 Fällen fehl.
- Der Lasttest (`npm run loadtest`, siehe `TEST-REPORT.md`) fand nach 651 Buchungen 0 doppelt vergebene Tische.

**Noch offen bzw. nicht belegt:**
- **Mehrere Server-Instanzen:** Der Schutz wirkt nur innerhalb eines Prozesses. Die Online-Version auf
  **Railway** läuft deshalb als genau eine Instanz mit einem Volume für die Daten. Würden zwei Instanzen
  gleichzeitig laufen, würde keine die Buchungen der anderen kennen, und eine Doppelbuchung wäre möglich.
  Für echten Betrieb braucht es eine gemeinsame Datenbank mit einer Eindeutigkeitsregel.
  Lokal verhindert eine Sperrdatei, dass zwei Prozesse denselben Datenordner nutzen.
- Getestet wird über die Programmierschnittstelle (API). Dass die Buchungsseite die Meldung richtig
  anzeigt, haben wir nur von Hand im Browser geprüft (Chrome), nicht automatisch.
- Die Robot-Suite läuft bisher von Hand und noch nicht automatisch bei jedem Pull Request (CI).
