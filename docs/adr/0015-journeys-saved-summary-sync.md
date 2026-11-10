# ADR 0015 — A journey records on the phone and syncs as one saved summary

- **Status:** Accepted
- **Date:** 2026-11-09
- **Builds on:** ADR 0008 (tracking modes), ADR 0012 (sync), ADR 0014 (routes)

## Context

Phase 3 starts journey recording (PRODUCT_SPEC J-1, J-4). Raw GPS points are the most sensitive data in Wandering (DATABASE_SCHEMA §3). ADR 0008 chose Expo's location tools for ACTIVE JOURNEY recording, but left the AUTOMATIC-mode library open (Q3).

## Decision

- **Q3:** take ADR 0008's recommendation and build on Expo first (option A). The paid plugin (option B) is reconsidered only if device testing on the Samsung phone shows detection or battery problems. The recorder sits behind a `LocationTracker` interface (`apps/mobile/src/location`), so it can be swapped.
- **Recording stays on the phone.** A journey being recorded (or paused) and its raw points live only in the encrypted local database. Fixes are filtered before they are kept:
  - drop accuracy worse than 50 m
  - drop impossible speeds for the travel mode
  - drop stationary jitter under 8 m

  Each pause starts a new segment, and distance and moving time never bridge a pause.
- **Only a saved journey syncs**, as one owner-only record:
  - title, notes, travel mode and source
  - start and end times, distance and moving time
  - the path simplified with Douglas–Peucker at 5 m, at most 5,000 points

  The server builds the line from that path, and accepts only `status = 'saved'`. So a journey still recording, or an automatic one awaiting review, can never reach it (pgTAP suite 013).
- **The recording is fixed once saved.** Title, notes, travel mode and links to an expedition or a planned route can change; times, totals and path cannot. Links follow ADR 0014: no foreign keys, and RLS refuses another person's expedition or route.
- **Raw points don't upload in Phase 3a.** Uploading them (`upload_track_points`, batches, the 365-day retention and nightly purge in DATABASE_SCHEMA §3) arrives with background recording in 3b, together with its disclosure. Until then, another device sees a saved journey's simplified path, not its raw fixes.

## Consequences

- Recording works offline and costs no network until you finish.
- Phase 3a records **while Wandering is open** (foreground permission, as for check-ins). Recording with the screen off needs Android's foreground service, its notification and the "Allow all the time" flow, which is Phase 3b.
- Comparing a planned route with the recorded journey (R-3) can use the saved summary alone.
