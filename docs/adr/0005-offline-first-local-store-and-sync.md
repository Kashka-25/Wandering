# ADR 0005 — Offline-first: encrypted local SQLite with an outbox sync engine

- **Status:** Accepted (pending owner review of Phase 0). **Amended by [ADR 0012](0012-local-data-layer-and-sync-protocol.md):** no Drizzle; precise sync and conflict rules.
- **Date:** 2026-11-04

## Context

Explorers lose signal. The app must create Moments, record GPS tracks, save destinations, edit journeys and queue media offline, then sync without losing anything. Personal data on the device should be encrypted at rest.

## Decision

1. **Local store:** `expo-sqlite`, with **SQLCipher enabled** through its config plugin. The database key is generated on first run and kept in `expo-secure-store` (Android Keystore / iOS Keychain). **Drizzle ORM** provides typed queries and local migrations.
2. **Local first for personal domains.** These are read and written locally first:
   - Destinations
   - Expeditions
   - Routes
   - Journeys and track points
   - Moments
   - Check-ins
   - Media queue

   The UI only ever reads from the local DB.
3. **Ids are generated on the client** (UUIDv7, time-ordered), so records exist before the server knows about them.
4. **Outbox pattern.** Every local mutation writes the row and appends an `outbox` entry `{table, id, op, payload, attempt, created_at}` in one transaction. The sync worker pushes entries in order when the device is online, using upserts through the Supabase API. RLS is still enforced on every write.
5. **Pull.** For each table, the client pulls rows where `updated_at > cursor`. The server sets `updated_at`, and the client never trusts its own clock for ordering.
6. **Conflicts.** The default is row-level last-writer-wins on server `updated_at`, with the losing version kept in a local `conflict_log` so the user can recover it. Append-only data (track points, media links, status-history events) never conflicts. Deletions are tombstones (`deleted_at`) and propagate like updates.
7. **Track points** are buffered locally and uploaded in compressed batches through an RPC, not one row per request.
8. **Media** is copied into the app's document directory on capture. An upload queue uses resumable (TUS) uploads to Supabase Storage. The record references media by id, so the record can sync before its media does.
9. **Social data is online-only**: live locations, stories and friend lists. It may be cached for display, but is **never shown as current when stale**. Freshness is always derived from the server `recorded_at`.
10. **Sync status is visible**: a per-record pending indicator and a global "N changes waiting to sync" state.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| **PowerSync** | A strong Supabase-compatible sync product. It adds a paid service and its own sync-rules language. It stays the documented fallback if the custom engine proves costly. |
| **WatermelonDB** | Mature, but its sync protocol needs custom server endpoints anyway, and its encryption story is weaker. |
| **ElectricSQL** | Shape-based sync is promising, but write-path tooling is still young. |

## Consequences

- We own the sync engine. It needs thorough tests, including offline/online toggling, partial failures, replays and clock skew.
- The local schema mirrors only the owner-private tables. Social tables are not mirrored.
