# ADR 0007 — Live location: current position only, server-enforced expiry, separate from personal tracking

- **Status:** Accepted
- **Date:** 2026-11-04

## Context

Principles 5–6 and §9 of the brief require that live sharing:

- is off by default
- reaches a chosen audience
- can be temporary
- stops immediately when asked
- respects blocks and revocation
- never reveals location history
- never shows an old location as current

## Decision

1. **Two independent pipelines on the device:**
   - The `PersonalTracker` writes track points to the encrypted local DB and syncs them to owner-only `journey_track_points`.
   - The `LiveShareBroadcaster` sends the current position to `live_locations`.

   Neither reads from the other's store. Each has its own toggle, permission explanation and status indicator. Stopping one never stops the other.
2. **`location_sharing_sessions`** records what the user agreed to: audience, precision, `expires_at` (or null for "until stopped") and `stopped_at`.
3. **`live_locations` holds one row per user and is overwritten on every update.** No history table exists. The row is deleted when sharing stops or expires.
4. **Expiry is enforced three ways:**
   - The read-side predicate requires an active session with `expires_at > now()`.
   - A pg_cron job deletes expired rows every minute.
   - The client stops broadcasting at expiry.
5. **Reads** go through `private.can_view_live_location(viewer, owner)`. It requires all of the following:
   - an accepted friendship
   - no block in either direction
   - an active session
   - the viewer is in the session audience, resolved **at read time**, so removing someone from a group revokes access immediately
6. **Freshness:** the server returns `recorded_at`. Clients label a location "live" only if it is under 2 minutes old, show "last seen N min ago" between 2 and 15 minutes, and show "location unavailable" after 15 minutes. These thresholds are tunable constants in `packages/domain`.
7. **Precision.** A session is `precise` or `approximate`. For approximate sessions the server snaps coordinates to a grid of about 1 km before storage, so precise coordinates never reach the database row. *This is a proposed product addition and is listed as such in PRODUCT_SPEC.*
8. **Notifications** about friends' locations never include coordinates or place names finer than the city.

## Consequences

- Friends cannot reconstruct a path from the server, because there is only ever one point. A friend's client could record points while it is allowed to view them. That cannot be prevented technically, so it is stated honestly in the privacy copy.
- Sending updates costs battery. The broadcaster uses an adaptive interval: about 30 s when moving, slower when still, and it stops when the app has no foreground or background permission.
