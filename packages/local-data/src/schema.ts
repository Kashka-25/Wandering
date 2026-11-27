import type { LocalDatabase } from './driver';

/**
 * Local schema migrations, tracked with PRAGMA user_version.
 * Append new entries only. Never edit a shipped migration, because devices
 * that already ran it will not run it again.
 *
 * Only owner-private data is stored locally. Social data is never mirrored (ADR 0005).
 */
export const LOCAL_MIGRATIONS: readonly { version: number; sql: string }[] = [
  {
    version: 1,
    sql: `
      CREATE TABLE destinations (
        id                TEXT PRIMARY KEY,
        owner_id          TEXT NOT NULL,
        name              TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 200),
        lat               REAL NOT NULL CHECK (lat BETWEEN -90 AND 90),
        lng               REAL NOT NULL CHECK (lng BETWEEN -180 AND 180),
        place_ref         TEXT,
        description       TEXT,
        intention         TEXT,
        notes             TEXT,
        status            TEXT NOT NULL CHECK (status IN ('saved','wishlist','planned','in_progress','visited')),
        tags              TEXT NOT NULL DEFAULT '[]',
        est_start         TEXT,
        est_end           TEXT,
        created_at        TEXT NOT NULL,
        local_updated_at  TEXT NOT NULL,
        server_updated_at TEXT,
        deleted_at        TEXT,
        sync_state        TEXT NOT NULL DEFAULT 'pending' CHECK (sync_state IN ('synced','pending','conflict'))
      );
      CREATE INDEX destinations_owner_status ON destinations (owner_id, status) WHERE deleted_at IS NULL;

      CREATE TABLE outbox (
        seq             INTEGER PRIMARY KEY AUTOINCREMENT,
        table_name      TEXT NOT NULL,
        row_id          TEXT NOT NULL,
        op              TEXT NOT NULL CHECK (op IN ('upsert','delete')),
        payload         TEXT NOT NULL,
        created_at      TEXT NOT NULL,
        attempts        INTEGER NOT NULL DEFAULT 0,
        last_error      TEXT,
        next_attempt_at TEXT
      );
      CREATE INDEX outbox_row ON outbox (table_name, row_id);

      CREATE TABLE sync_cursors (
        table_name TEXT PRIMARY KEY,
        updated_at TEXT NOT NULL,
        row_id     TEXT NOT NULL
      );

      CREATE TABLE conflict_log (
        id             INTEGER PRIMARY KEY AUTOINCREMENT,
        table_name     TEXT NOT NULL,
        row_id         TEXT NOT NULL,
        reason         TEXT NOT NULL CHECK (reason IN ('server_changed','rejected')),
        detail         TEXT,
        local_payload  TEXT NOT NULL,
        server_payload TEXT,
        created_at     TEXT NOT NULL,
        resolved_at    TEXT
      );

      CREATE TABLE sync_meta (
        key   TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `,
  },
  {
    // Phase 2c: visits and Moments (both owner-private, both synced).
    version: 2,
    sql: `
      CREATE TABLE destination_visits (
        id                TEXT PRIMARY KEY,
        owner_id          TEXT NOT NULL,
        destination_id    TEXT NOT NULL,
        arrived_at        TEXT NOT NULL,
        left_at           TEXT,
        notes             TEXT,
        created_at        TEXT NOT NULL,
        local_updated_at  TEXT NOT NULL,
        server_updated_at TEXT,
        deleted_at        TEXT,
        sync_state        TEXT NOT NULL DEFAULT 'pending' CHECK (sync_state IN ('synced','pending','conflict'))
      );
      CREATE INDEX destination_visits_destination ON destination_visits (destination_id, arrived_at)
        WHERE deleted_at IS NULL;

      CREATE TABLE moments (
        id                TEXT PRIMARY KEY,
        owner_id          TEXT NOT NULL,
        title             TEXT,
        body              TEXT,
        lat               REAL CHECK (lat BETWEEN -90 AND 90),
        lng               REAL CHECK (lng BETWEEN -180 AND 180),
        place_name        TEXT,
        occurred_at       TEXT NOT NULL,
        tags              TEXT NOT NULL DEFAULT '[]',
        destination_id    TEXT,
        created_at        TEXT NOT NULL,
        local_updated_at  TEXT NOT NULL,
        server_updated_at TEXT,
        deleted_at        TEXT,
        sync_state        TEXT NOT NULL DEFAULT 'pending' CHECK (sync_state IN ('synced','pending','conflict'))
      );
      CREATE INDEX moments_owner_time ON moments (owner_id, occurred_at DESC) WHERE deleted_at IS NULL;
    `,
  },
  {
    // Phase 2d: photos on Moments. upload_state tracks the file; the row syncs once it is uploaded.
    version: 3,
    sql: `
      CREATE TABLE moment_photos (
        id                TEXT PRIMARY KEY,
        owner_id          TEXT NOT NULL,
        moment_id         TEXT NOT NULL,
        object_path       TEXT NOT NULL,
        width             INTEGER NOT NULL,
        height            INTEGER NOT NULL,
        bytes             INTEGER NOT NULL,
        position          INTEGER NOT NULL DEFAULT 0,
        local_uri         TEXT,
        upload_state      TEXT NOT NULL DEFAULT 'local' CHECK (upload_state IN ('local','uploaded')),
        created_at        TEXT NOT NULL,
        local_updated_at  TEXT NOT NULL,
        server_updated_at TEXT,
        deleted_at        TEXT,
        sync_state        TEXT NOT NULL DEFAULT 'pending' CHECK (sync_state IN ('synced','pending','conflict'))
      );
      CREATE INDEX moment_photos_moment ON moment_photos (moment_id, position) WHERE deleted_at IS NULL;
    `,
  },
  {
    // Phase 2e: expeditions, one synced record each with its lists inside (ADR 0013).
    version: 4,
    sql: `
      CREATE TABLE expeditions (
        id                TEXT PRIMARY KEY,
        owner_id          TEXT NOT NULL,
        title             TEXT NOT NULL,
        description       TEXT,
        region_name       TEXT,
        start_date        TEXT,
        end_date          TEXT,
        budget_amount     REAL,
        budget_currency   TEXT,
        intention         TEXT,
        prep_notes        TEXT,
        status            TEXT NOT NULL DEFAULT 'planning'
                            CHECK (status IN ('planning','active','completed','abandoned')),
        itinerary         TEXT NOT NULL DEFAULT '[]',
        checklist         TEXT NOT NULL DEFAULT '[]',
        companions        TEXT NOT NULL DEFAULT '[]',
        created_at        TEXT NOT NULL,
        local_updated_at  TEXT NOT NULL,
        server_updated_at TEXT,
        deleted_at        TEXT,
        sync_state        TEXT NOT NULL DEFAULT 'pending' CHECK (sync_state IN ('synced','pending','conflict'))
      );
    `,
  },
  {
    // Phase 2f: planned routes, one synced record each with its waypoints inside (ADR 0014).
    version: 5,
    sql: `
      CREATE TABLE routes (
        id                TEXT PRIMARY KEY,
        owner_id          TEXT NOT NULL,
        expedition_id     TEXT,
        name              TEXT NOT NULL,
        travel_mode       TEXT NOT NULL DEFAULT 'walk'
                            CHECK (travel_mode IN ('walk','cycle','drive','transit','boat','flight')),
        notes             TEXT,
        waypoints         TEXT NOT NULL DEFAULT '[]',
        created_at        TEXT NOT NULL,
        local_updated_at  TEXT NOT NULL,
        server_updated_at TEXT,
        deleted_at        TEXT,
        sync_state        TEXT NOT NULL DEFAULT 'pending' CHECK (sync_state IN ('synced','pending','conflict'))
      );
      CREATE INDEX routes_expedition ON routes (expedition_id) WHERE deleted_at IS NULL;
    `,
  },
  {
    // Moments remember the time zone they were written in.
    version: 6,
    sql: `ALTER TABLE moments ADD COLUMN tz TEXT;`,
  },
  {
    // Phase 3a: recorded journeys and their raw GPS points (ADR 0008, ADR 0015). Points never sync
    // in 3a; a journey syncs once it is saved.
    version: 7,
    sql: `
      CREATE TABLE journeys (
        id                TEXT PRIMARY KEY,
        owner_id          TEXT NOT NULL,
        title             TEXT NOT NULL,
        notes             TEXT,
        travel_mode       TEXT NOT NULL DEFAULT 'walk'
                            CHECK (travel_mode IN ('walk','cycle','drive','transit','boat','flight')),
        status            TEXT NOT NULL CHECK (status IN ('recording','paused','saved')),
        started_at        TEXT NOT NULL,
        ended_at          TEXT,
        distance_m        REAL NOT NULL DEFAULT 0,
        moving_s          INTEGER NOT NULL DEFAULT 0,
        path              TEXT NOT NULL DEFAULT '[]',
        current_segment   INTEGER NOT NULL DEFAULT 0,
        expedition_id     TEXT,
        planned_route_id  TEXT,
        created_at        TEXT NOT NULL,
        local_updated_at  TEXT NOT NULL,
        server_updated_at TEXT,
        deleted_at        TEXT,
        sync_state        TEXT NOT NULL DEFAULT 'pending' CHECK (sync_state IN ('synced','pending','conflict'))
      );
      CREATE INDEX journeys_started ON journeys (started_at) WHERE deleted_at IS NULL;
      CREATE TABLE track_points (
        journey_id  TEXT NOT NULL,
        recorded_at TEXT NOT NULL,
        segment     INTEGER NOT NULL DEFAULT 0,
        lat         REAL NOT NULL,
        lng         REAL NOT NULL,
        accuracy_m  REAL,
        altitude_m  REAL,
        speed_mps   REAL,
        heading     REAL,
        PRIMARY KEY (journey_id, recorded_at)
      );
    `,
  },
  {
    // Phase 3b: raw points are backed up once their journey is saved and synced (DATABASE_SCHEMA §3).
    version: 8,
    sql: `ALTER TABLE journeys ADD COLUMN points_backed_up_at TEXT;`,
  },
  {
    // Phase 3d: automatic journeys are detected ('detecting') and held for review ('pending_review')
    // on the phone, and remember where they came from (ADR 0017). SQLite can't change a CHECK, so
    // the table is rebuilt.
    version: 9,
    sql: `
      CREATE TABLE journeys_v9 (
        id                  TEXT PRIMARY KEY,
        owner_id            TEXT NOT NULL,
        title               TEXT NOT NULL,
        notes               TEXT,
        travel_mode         TEXT NOT NULL DEFAULT 'walk'
                              CHECK (travel_mode IN ('walk','cycle','drive','transit','boat','flight')),
        status              TEXT NOT NULL
                              CHECK (status IN ('recording','paused','saved','detecting','pending_review')),
        source              TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','automatic')),
        started_at          TEXT NOT NULL,
        ended_at            TEXT,
        distance_m          REAL NOT NULL DEFAULT 0,
        moving_s            INTEGER NOT NULL DEFAULT 0,
        path                TEXT NOT NULL DEFAULT '[]',
        current_segment     INTEGER NOT NULL DEFAULT 0,
        expedition_id       TEXT,
        planned_route_id    TEXT,
        created_at          TEXT NOT NULL,
        local_updated_at    TEXT NOT NULL,
        server_updated_at   TEXT,
        deleted_at          TEXT,
        sync_state          TEXT NOT NULL DEFAULT 'pending' CHECK (sync_state IN ('synced','pending','conflict')),
        points_backed_up_at TEXT
      );
      INSERT INTO journeys_v9 (id, owner_id, title, notes, travel_mode, status, started_at, ended_at, distance_m,
        moving_s, path, current_segment, expedition_id, planned_route_id, created_at, local_updated_at,
        server_updated_at, deleted_at, sync_state, points_backed_up_at)
      SELECT id, owner_id, title, notes, travel_mode, status, started_at, ended_at, distance_m,
        moving_s, path, current_segment, expedition_id, planned_route_id, created_at, local_updated_at,
        server_updated_at, deleted_at, sync_state, points_backed_up_at FROM journeys;
      DROP TABLE journeys;
      ALTER TABLE journeys_v9 RENAME TO journeys;
      CREATE INDEX journeys_started ON journeys (started_at) WHERE deleted_at IS NULL;
    `,
  },
  {
    // Bookings and ticket files on expeditions (ADR 0018). upload_state tracks each file; its row
    // syncs once the file is uploaded, as for photos.
    version: 10,
    sql: `
      ALTER TABLE expeditions ADD COLUMN bookings TEXT NOT NULL DEFAULT '[]';
      CREATE TABLE expedition_documents (
        id                TEXT PRIMARY KEY,
        owner_id          TEXT NOT NULL,
        expedition_id     TEXT NOT NULL,
        booking_id        TEXT,
        file_name         TEXT NOT NULL,
        mime_type         TEXT NOT NULL CHECK (mime_type IN ('application/pdf','image/jpeg')),
        object_path       TEXT NOT NULL,
        bytes             INTEGER NOT NULL,
        position          INTEGER NOT NULL DEFAULT 0,
        local_uri         TEXT,
        upload_state      TEXT NOT NULL DEFAULT 'local' CHECK (upload_state IN ('local','uploaded')),
        created_at        TEXT NOT NULL,
        local_updated_at  TEXT NOT NULL,
        server_updated_at TEXT,
        deleted_at        TEXT,
        sync_state        TEXT NOT NULL DEFAULT 'pending' CHECK (sync_state IN ('synced','pending','conflict'))
      );
      CREATE INDEX expedition_documents_expedition ON expedition_documents (expedition_id, position)
        WHERE deleted_at IS NULL;
    `,
  },
  {
    // Passport stamps (ADR 0021): the days an expedition was charted and completed.
    version: 11,
    sql: `
      ALTER TABLE expeditions ADD COLUMN charted_on TEXT;
      ALTER TABLE expeditions ADD COLUMN completed_on TEXT;
    `,
  },
  {
    // Celestial Atlas birth details. Kept on this phone only: never queued for sync, deleted for
    // good (no tombstone), and removed with the rest of the local data.
    version: 12,
    sql: `
      CREATE TABLE birth_charts (
        id                 TEXT PRIMARY KEY,
        owner_id           TEXT NOT NULL,
        label              TEXT NOT NULL DEFAULT 'Me',
        birth_date         TEXT NOT NULL,
        birth_time         TEXT,
        time_accuracy      TEXT NOT NULL CHECK (time_accuracy IN ('exact','window','unknown')),
        window_start       TEXT,
        window_end         TEXT,
        place_name         TEXT NOT NULL,
        lat                REAL NOT NULL,
        lng                REAL NOT NULL,
        tz_name            TEXT NOT NULL,
        utc_offset_seconds INTEGER,
        offset_overridden  INTEGER NOT NULL DEFAULT 0,
        utc_instant        TEXT,
        engine_version     TEXT NOT NULL,
        created_at         TEXT NOT NULL,
        updated_at         TEXT NOT NULL
      );
      CREATE UNIQUE INDEX birth_charts_owner_label ON birth_charts (owner_id, label);
    `,
  },
];

export const LOCAL_SCHEMA_VERSION = LOCAL_MIGRATIONS.at(-1)?.version ?? 0;

/** Brings the local database up to the latest schema. Each migration runs in its own transaction. */
export async function migrate(db: LocalDatabase): Promise<number> {
  const row = await db.first<{ user_version: number }>('PRAGMA user_version');
  let current = row?.user_version ?? 0;
  if (current > LOCAL_SCHEMA_VERSION) {
    throw new Error(
      `Local database is version ${current}, newer than this app (${LOCAL_SCHEMA_VERSION}). Update the app.`,
    );
  }
  for (const m of LOCAL_MIGRATIONS) {
    if (m.version <= current) continue;
    await db.transaction(async (tx) => {
      await tx.exec(m.sql);
      await tx.exec(`PRAGMA user_version = ${m.version}`);
    });
    current = m.version;
  }
  return current;
}
