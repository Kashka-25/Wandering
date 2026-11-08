# ADR 0012 — Local data layer and sync protocol

- **Status:** Accepted
- **Date:** 2026-11-04
- **Amends:** ADR 0005 (replaces "Drizzle ORM" with a thin typed repository layer, and makes the conflict rule precise)

## Context

ADR 0005 chose encrypted SQLite on the device, an outbox and cursor-based pull. Building it (Phase 1e) raised three practical questions:

1. Which ORM, if any.
2. How to test sync logic without a phone.
3. Exactly what "last writer wins with a conflict log" means.

## Decision

### 1. Plain SQL in a platform-independent package (`packages/local-data`)
- Repositories write hand-written SQL through a four-method `SqlDriver` interface (`exec`, `run`, `all`, `first`).
- The app supplies an `expo-sqlite` driver. Tests use Node's built-in `node:sqlite`.
- The same SQL and sync code therefore run under Vitest in CI.
- **Drizzle is not used.** It would add Metro `.sql` inlining and a migration generator for a schema that is small and changes slowly.
- Local migrations are an append-only list tracked with `PRAGMA user_version`.

### 2. One queue for all database access
- `LocalDatabase` serialises every read and transaction.
- Reason: expo-sqlite's `withTransactionAsync` is not isolated. Any query issued meanwhile joins the transaction.
- With one queue, `BEGIN IMMEDIATE…COMMIT` is genuinely atomic for the UI, the sync engine and (in Phase 3) the background tracker.

### 3. Encryption and file layout
- There is one database file per user, `wandering-<userId>.db`.
- It is encrypted with SQLCipher using a raw 256-bit key from expo-crypto.
- The key is stored in SecureStore with `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`. That way background recording can write while the phone is locked, and the key is never backed up or transferred.
- Opening **fails closed**: if `PRAGMA cipher_version` returns nothing, the build lacks SQLCipher and the app refuses to store personal data.
- The web preview stores no personal data.

### 4. Sync protocol (server: `sync_push_<table>` / `sync_pull_<table>` RPCs)
- **Security:** RPCs are `SECURITY INVOKER`, so RLS applies to every row read or written. The owner comes from the session, never the payload.
- **Push:**
  - Each outbox entry is sent with the `base_updated_at` the device last saw.
  - The server applies the change only if its row still has that `updated_at`. Otherwise it answers `conflict` with its current row.
  - An upsert with `base = null` whose content already matches the stored row answers `ok`. This makes retries after a lost reply idempotent.
  - Each item runs in its own subtransaction. A rejected item never blocks the rest.
- **Conflict rule:**
  - The server version wins on the device.
  - The device's version is kept in `conflict_log`, together with the server version, and the row is marked `conflict` for review.
  - Nothing is silently discarded.
  - Client clocks are never used to decide a winner.
- **Rejected items** (validation failures, an invalid lifecycle move, an id already taken by another account) go to `conflict_log` with the reason. They are not retried forever.
- **Pull:**
  - Rows are returned in keyset order of `(updated_at, id)` with a page size limit, so ties on `updated_at` are safe.
  - Each run starts 10 s behind the saved cursor, so rows committed late with earlier timestamps are not missed. Re-applied rows are harmless.
  - Rows with queued local changes are never overwritten by a pull. Their push detects the conflict instead.
- **Deletes** are tombstones (`deleted_at`). A row deleted before it ever reached the server is simply forgotten locally. If it was deleted while its creation was in flight, a delete follows.
- **Retries:** network errors leave all local state untouched, and the run is retried later. Concurrent `sync()` calls share one run.

### 5. Lifecycle parity
- The server enforces the destination lifecycle with a trigger.
- Its allowed pairs sit between `-- transitions:begin/end` markers in the migration.
- A Vitest test reads that block and compares it with `packages/domain`. Drift fails CI.

## Consequences

- The fake server used in unit tests (`packages/local-data/src/testing/fakeServer.ts`) must follow the same rules as the SQL RPCs. pgTAP suite 003 tests the real RPCs, so both sides are covered.
- Only `destinations` syncs so far. Each new personal table needs a local migration, a `SyncTableSpec`, server RPCs and pgTAP tests.
- A conflict-review screen, where the user can restore their version from `conflict_log`, is required before Phase 2 ships. Until then conflicts are counted in the sync status.
