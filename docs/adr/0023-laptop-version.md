# ADR 0023 — The laptop version: the web build with your real atlas, synced, kept in memory

- **Status:** Accepted
- **Date:** 2026-11-29

## Context

The owner wants to plan expeditions on a laptop and have them appear on the phone (29 Nov 2026).
Until now the web build stored no personal data: it opened only the fictional demo, and a signed-in
person saw empty Atlas, Journal and Plan screens. The plan is in the "Wandering on the Laptop" page.

## Decision

1. **Same app, same sync.** In the web build, a signed-in person's data goes into a SQLite database
   in the tab (sql.js, WebAssembly; `data/browserDatabase.web.ts`) with the app's real schema. The
   normal sync engine (ADR 0005, 0012) downloads everything on sign-in and sends each change to the
   server, so the phone receives it on its next sync. No new server code or permissions: RLS
   applies exactly as for the phone.
2. **Nothing kept on the computer (for now).** The database lives in memory only. Closing the tab or
   signing out discards it; opening again downloads a fresh copy. The tab fetches changes every
   minute while visible, and the browser asks before closing a tab that still has changes waiting
   to go up.
3. **Laptop layout.** Wider than 900 px, the web build shows the tabs as a sidebar (Capture as a row
   with the compass), and pages sit in a 760 px reading column. Phones and narrow windows are
   unchanged.

## Consequences

- Expeditions, places, routes, bookings, the journal and Social work on a laptop. Recording
  journeys, check-ins and live sharing stay on the phone (they need its GPS).
- The birth chart is device-only unless its private backup is on; on the laptop it can be restored
  from the backup or entered again.
- Later: an encrypted, persistent copy for a "trusted laptop" (offline use), two-pane screens,
  hosting at the final domain with security headers, and browser tests.
