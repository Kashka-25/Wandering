# ADR 0019 — A web app for iPhone testers: in-memory local data, no SQLCipher in the browser

- **Status:** Proposed (memory-only is the default; persistence needs the owner's approval)
- **Date:** 2026-12-05
- **Amends:** [ADR 0005](0005-offline-first-local-store-and-sync.md) for the web build only

## Context

Friends with iPhones want to test Wandering now. A native iOS build waits for the final name and
domain (Q5, decided 10 Nov 2026), and TestFlight needs an Apple developer account. The web export
already works for the fictional demo (react-native-web, MapLibre GL, sql.js), but a signed-in
person could not use it: `openLocalDatabase.web.ts` refused to store anything, because ADR 0005
requires personal data on a device to be encrypted at rest (SQLCipher, key in Keystore/Keychain).

Browsers cannot run SQLCipher with a key the page cannot read. Anything a page can store
(IndexedDB, OPFS, localStorage) is readable by any script running on that origin and by anyone
with the unlocked device, and Safari may delete it after 7 days without a visit.

## Options

| Option | For | Against |
|---|---|---|
| **A. Memory only + full re-sync on load** (chosen default) | No personal data at rest in the browser. Sign-out and closing the tab leave nothing. Nothing new to secure. | Every page load downloads everything again (fine for a tester's data, slower for years of it). Offline only within an open tab; unsynced changes are lost if the tab is closed or Safari discards it. |
| B. Persist the sql.js database in IndexedDB, per user | Fast start, works offline after a reload, closer to the phone app. | Personal data at rest, unencrypted (WebCrypto with a key in the same origin adds little). Must be cleared on sign-out and survives a crash before that. Safari may evict it anyway. |
| C. Persist in IndexedDB encrypted with a key derived from a passphrase | Real encryption at rest. | A second password for testers; key handling in JS; still evictable. Too much for a beta. |
| D. Online-only (no local database, read straight from the API) | No storage. | A second data path beside the outbox engine; every screen would need changes. |

## Decision

1. **The web build uses option A.** `openLocalDatabase.web.ts` opens an empty in-memory SQLite
   (sql.js, the same driver as the demo) with the app's real migrations. The outbox sync engine runs
   unchanged: on open its cursors are empty, so the first sync downloads everything; local changes
   are pushed through the outbox as on a phone. RLS on the server is unchanged.
2. **Nothing personal is written to browser storage.** The only thing kept is the Supabase session
   (access and refresh token) in the site's `localStorage`, so testers stay signed in, as on any
   website. Signing out removes it.
3. **Unsynced changes are protected as far as a browser allows:** a sync runs as soon as the tab is
   hidden, and while changes are waiting the browser asks before the tab is closed or reloaded.
4. **Photos** are chosen through the browser's file input, drawn onto a canvas (applying their
   orientation), shrunk to 2048 px and saved as a new JPEG, which carries no EXIF, GPS, XMP or IPTC.
   The bytes are still checked with `findJpegMetadata`, as on Android. A photo is held only in the
   tab's memory (`blob:` URL) until uploaded; others are shown through 10-minute signed links and
   not saved. Tickets attached on Android open in a new tab through a signed link; attaching tickets
   needs the Android app.
5. **Features a browser cannot do say so** with an "Android app only" note instead of disappearing:
   recording a journey with the screen off, automatic journeys, live sharing with the screen off,
   attaching tickets, and the compass heading (it drifts gently instead). Check-ins, Moments,
   recording a journey and live sharing work while the page is open, using browser geolocation
   (HTTPS only).
6. **The service worker caches only the site's own static, content-hashed files.** It never caches
   pages, API responses, signed links, photos or map tiles.
7. **Persistence (option B) is not built** and needs the owner's approval first.

## Consequences

- iPhone testers can use Wandering from Safari, signed in with their own account on
  `wandering-staging`, and add it to the Home Screen.
- Reloading costs a full download. Acceptable for friends-beta data sizes; revisit (option B or C)
  if load times hurt, or before any public web release.
- Offline use on the web is limited to an open tab. The Android app stays the main app.
- Feedback sent from the web is recorded with `platform = web` and filed in Notion as "[web]".
