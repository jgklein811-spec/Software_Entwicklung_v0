# Archiv: erster Prototyp „Tisch & Genuss“ (v0)

Das ist unser **erster Prototyp** der Restaurant-Reservierung. Er ist mit Google AI Studio entstanden:
React, Vite und TypeScript, und er läuft **nur im Browser**. Alle Daten liegen im `localStorage`
des jeweiligen Browsers.

Er ist hier nur **zum Vergleich** abgelegt und wird nicht weiterentwickelt. Die aktuelle App steht in
[`../../restaurant-reservation/`](../../restaurant-reservation/).

## Warum wir ihn ersetzt haben

Beim Ausprobieren haben wir gemerkt, dass ein Tisch **doppelt gebucht** werden kann
(Issue [#8](https://github.com/jgklein811-spec/Software_Entwicklung_v0/issues/8)):

- `createReservation()` in `src/context/RestaurantContext.tsx` prüft nicht, ob der Tisch zu dieser Zeit
  schon belegt ist.
- Jeder Browser hat seine eigenen Daten. Zwei Gäste auf zwei Geräten sehen die Buchungen des anderen nicht.

Der ganze Nachweis mit Vorher- und Nachher-Ergebnis steht in
[`../../restaurant-reservation/EVIDENCE.md`](../../restaurant-reservation/EVIDENCE.md).

## Starten (für den Vorher-Vergleich)

Node.js muss installiert sein. In diesem Ordner:

```
npm install --legacy-peer-deps
npx vite --port 5174
```

Dann http://localhost:5174 öffnen. Ein Gemini-API-Schlüssel ist **nicht** nötig: Der Prototyp ruft
Gemini nicht auf, obwohl die ursprüngliche Anleitung von AI Studio das erwähnt
([`README-ai-studio.md`](README-ai-studio.md)).

## Doppelbuchung automatisch prüfen

Bei laufendem Prototyp, in einem zweiten Terminal (einmalig `npm install playwright` und
`npx playwright install chromium`):

```
node ../../restaurant-reservation/docs/evidence/double-booking/before-original/check-old-version.cjs
```

Erwartetes Ergebnis: `RESULT: FAIL – AC-1 violated, the table was booked twice`.
