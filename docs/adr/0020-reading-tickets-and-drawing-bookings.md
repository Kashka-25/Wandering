# ADR 0020 — Reading PDF tickets, and drawing booked legs on the map

- **Status:** Accepted
- **Date:** 2026-11-17

## Context

Typing every flight's airports, times and reference from an e-ticket is slow and error-prone. The
owner asked (17 Nov 2026) for an uploaded ticket to fill in a booking, for the same on "Plan a
route", and for an expedition's map to draw the trip from its bookings.

Tickets hold a traveller's name, references and sometimes document numbers. The owner chose:
- **Wandering's own server reads PDFs only**; no outside company sees tickets. Photos and
  screenshots are not read (that would need OCR or an AI service).
- **A built-in airport table** places flights, offline; other bookings are placed by one place
  search when saved.

## Decision

1. **`ticket-text` Edge Function.** A signed-in user posts one PDF (checked by its `%PDF-` header,
   up to 10 MB). The function returns the text printed in it (`unpdf`, at most 50,000 characters).
   The file and text exist only in memory for that request: nothing is stored, logged or forwarded.
2. **The phone finds the flights** (`readTicket` in `@wandering/geo`): flight numbers, the two
   airports between them, dates and times as printed, the booking reference and the total. It is a
   best guess that fills a form; the traveller checks it. A ticket with several flights fills the
   booking with the first and adds the others as their own bookings on save; the PDF is attached to
   the first. "Plan a route" plans through the airports in order and keeps no copy of the PDF.
3. **Airport table.** `scripts/build-airports.mjs` turns OurAirports' public-domain `airports.csv`
   into `packages/geo/src/airports.data.ts`: airports with an IATA code and scheduled service
   (about 4,000, ~150 KB), code → latitude, longitude, town.
4. **Bookings may carry map points**: `origin_lat/origin_lng` and `destination_lat/destination_lng`
   (pairs, in range; migration `20261117002600`). The app fills them on saving: kept if From/To are
   unchanged, else the ticket's airport, else the airport table for flights, else one place search
   (the From/To text goes to the search provider through the `geocode` proxy, as any search does).
   Offline or not found: no point, and the leg isn't drawn.
5. **Booked legs on the map**: flights, trains, buses, ferries and car legs that aren't cancelled,
   in time order, drawn over the itinerary line. A flight without saved points is still placed if
   its From/To names an airport.

## Consequences

- An app older than this release drops a booking's map points when it re-saves that booking; the
  next save from a newer app restores them.
- Photo tickets still need typing. Reading them would need a separate decision on OCR or AI.
- The booking editor gains a **Done** button at the bottom that saves what changed and closes.
