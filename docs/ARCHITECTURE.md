# Wandering — Architecture

> Status: Phase 0 proposal (2026-11-04). The decisions behind this document are in [adr/](adr/README.md).

## 1. Environment inspection (Phase 0, steps 1–4)

| Item | Finding |
|---|---|
| Existing Wandering project | None on disk. The only remote is the new private repo `Kashka-25/Wandering` (initial commit: README + Node `.gitignore`). |
| Repository decision | That repo is the standalone source of truth, cloned to `C:\Users\cassi\Projects\Wandering`. Nothing in the YOU, YOUrigin, CommYOUnity or Kronk folders was read or changed. |
| OS / machine | Windows 11 laptop. **No Mac**, so iOS builds must go through EAS Build. |
| Runtimes | Node 24.16, npm 11.13, Java 21, Python 3.14, Git 2.45, GitHub CLI (authenticated as Kashka-25), Supabase CLI 2.115. |
| Missing | Docker (needed for the local Supabase stack), `adb` on PATH (the SDK is installed), EAS CLI (installed per project via npx). |
| Android | SDK at `%LOCALAPPDATA%\Android\Sdk`: platforms 34–36, build-tools 34–36, emulator. No device attached at inspection. Primary test device is a Samsung phone. |
| Backend account constraint | The Supabase free plan was last recorded at its 2-project limit. See ADR 0003 for hosting options. |

## 2. Stack recommendation

| Layer | Choice | ADR |
|---|---|---|
| Mobile client | React Native + Expo (dev builds), Expo Router, TypeScript strict | 0002 |
| Maps | MapLibre React Native, two generated styles, provider interfaces | 0004 |
| Local data | expo-sqlite + SQLCipher, Drizzle ORM, key in SecureStore | 0005 |
| Sync | Custom outbox push + cursor pull, LWW with a conflict log | 0005 |
| Backend | Supabase: Postgres + PostGIS, RLS, Auth, Storage, Realtime, pg_cron, Edge Functions | 0003 |
| Location | `LocationTracker` (expo-location + task-manager) and an independent `LiveShareBroadcaster` | 0007, 0008 |
| Push | expo-notifications (FCM/APNs through Expo push) | — |
| Testing | Vitest (packages), Jest + RNTL (app), pgTAP (RLS/privacy), Maestro (device E2E, later) | 0009 |

### Key trade-offs

1. **Logic in Postgres (RLS + RPC) vs an application server.**
   - Benefit: privacy is enforced where the data lives, and every client path is covered, including Realtime and Storage.
   - Cost: SQL-heavy logic needs disciplined migrations and pgTAP tests.
   - Escape hatch: Edge Functions for anything procedural.
2. **Owning the sync engine vs PowerSync.**
   - Benefit: no extra paid service, and the scope is limited to owner-private tables.
   - Cost: we must test it hard. PowerSync is the documented fallback.
3. **Expo vs fully native.**
   - Benefit: one TS codebase, which fits a single developer without a Mac.
   - Cost: background-location edge cases depend on Expo modules or a paid plugin (ADR 0008).

## 3. System context

```
┌────────────── Mobile app (Expo) ──────────────┐        ┌──────────── Supabase ────────────┐
│ UI (Expo Router: Atlas/Social/Plan/Journal)    │        │ Auth (JWT)                       │
│   │ reads only from ↓                          │  HTTPS │ PostgREST + RPC ── RLS ── Postgres│
│ Local SQLite (SQLCipher) ◄── repositories      │◄──────►│                     + PostGIS    │
│   │ outbox             ▲ pull                  │        │ Storage (private buckets)        │
│ Sync engine ───────────┘                       │   WSS  │ Realtime (RLS-checked)           │
│ PersonalTracker ─► local track points          │◄──────►│ pg_cron (expiry, retention)      │
│ LiveShareBroadcaster ─► live_locations (direct)│        │ Edge Functions (export, delete,  │
│ Media queue ─► Storage (TUS)                   │        │   EXIF strip, integrations)      │
└────────────────────────────────────────────────┘        └──────────────────────────────────┘
          │ tiles/geocoding                                         │ OAuth (Phase 5)
          ▼                                                         ▼
   Map provider (MapTiler/…)                              YOU / Kronk (optional, behind interfaces)
```

## 4. Domain boundaries

Each domain owns its tables, migrations, RPCs and client feature folder. Cross-domain access goes only through the listed interfaces.

| # | Domain | Owns (tables) | Exposes | Must never |
|---|---|---|---|---|
| 1 | Identity & Accounts | `profiles`, `user_settings`, `push_tokens`, `data_export_requests`, `account_deletion_requests` | profile read (public subset), settings (owner) | expose email or settings to other users |
| 2 | Personal Journeys | `journeys`, `journey_track_points`, `location_check_ins` | owner CRUD, `upload_track_points` RPC | be readable by anyone except the owner |
| 3 | Destinations & Expeditions | `destinations`, `destination_status_events`, `destination_visits`, `activities`, `expeditions`, `expedition_destinations`, `expedition_companions`, `checklist_items`, `routes`, `route_waypoints` | owner CRUD | be readable by companions (collaboration is Phase 6 and needs an explicit ADR) |
| 4 | Personal Memories | `moments`, `moment_media` | owner CRUD | have a visibility column, or be returned by any cross-user function (ADR 0006) |
| 5 | Location Services | none (client + `packages/geo`) | geocoding/routing/map provider interfaces, distance, simplification | persist provider responses containing user location to third parties beyond the query itself |
| 6 | Social Graph | `friendships`, `friend_groups`, `friend_group_members`, `blocks`, `reports` | `private.are_friends`, `private.is_blocked`, request/accept RPCs | imply location access from friendship alone |
| 7 | Live Location Sharing | `location_sharing_sessions`, `location_sharing_audience`, `live_locations` | `private.can_view_live_location`, `get_friend_locations()`, `nearby_friends()` | read personal-journey tables, or keep history |
| 8 | Social Stories | `social_stories`, `social_story_media`, `social_story_audience`, `story_reactions`, `story_replies`, `music_track_refs` | `private.can_view_story`, story feed RPC | read `moments` |
| 9 | Notifications | `notifications` | insert via triggers or functions only; recipient reads own | include precise coordinates |
| 10 | Network Integrations | `integration_connections`, `integration_permissions`, `integration_audit_log` (`private` schema for tokens) | Edge Functions per provider | share data without an explicit permission row |
| 11 | Media Management | `media_assets`, buckets `private-media`, `story-media`, `avatars` | signed URLs, upload queue, EXIF stripping | serve story media without `can_view_story` |

**Dependency direction.** Social domains (6–9) may read Identity, and Stories and Live Sharing may read the Social Graph. Personal domains (2–4) depend only on Identity and Media. **Nothing social reads anything personal.** This rule is enforced by RLS and by the absence of cross-domain `SECURITY DEFINER` functions, and is reviewed in every migration.

## 5. Client architecture

- **Routing:** Expo Router.
  - `(auth)` group for sign-in and sign-up.
  - `(tabs)` group: `atlas`, `social`, `plan`, `journal`.
  - Modal routes: capture sheet, destination card, friend card, story viewer, story composer.
  - Settings stack: privacy, tracking, sharing, integrations, data and account.
- **Features:** `src/features/<domain>/` contains screens, hooks, a repository for local data access, and an API client for online-only social data.
- **State:**
  - The local DB is the source of truth for personal data, using reactive queries via Drizzle + `useLiveQuery`.
  - TanStack Query handles online social data. It has short stale times, and freshness is computed from `recorded_at`.
  - A small Zustand store holds UI-only state.
- **Background tasks:** registered at module scope (an Expo TaskManager requirement):
  - `wandering.personal-tracking`
  - `wandering.live-share`

  The two tasks are separate on purpose.
- **Global indicators:** a persistent status pill appears whenever personal recording or live sharing is active. There are two visually different pills, and tapping one opens its controls. No hidden activity.

## 6. Security architecture (summary; detail in [PRIVACY_MODEL.md](PRIVACY_MODEL.md))

- Short-lived JWTs, with refresh tokens in SecureStore. No secrets in the app bundle beyond the public anon key and map key.
- RLS on every table. Cross-user predicates are `private.*` `SECURITY DEFINER` functions with `search_path` pinned. The API exposes only `public` and `storage`.
- Storage: no public buckets. Story-media read policy calls `private.can_view_story`. Signed URLs live for 10 minutes or less.
- Rate limits:
  - Supabase Auth limits for sign-in.
  - Per-user counters in Postgres for friend requests, reports, story creation and `nearby_friends` calls.
- Secrets live in `.env` files (git-ignored) and in Supabase and EAS secrets. `.env.example` documents the names only.

## 7. Environments

| Env | Backend | Purpose |
|---|---|---|
| local | `supabase start` (Docker) | Development and pgTAP tests |
| ci | `supabase start` on GitHub Actions | Migration and RLS test gate on every PR |
| staging | hosted Supabase project (ADR 0003 decision) | Real-device testing, friends' beta |
| production | hosted Supabase (Pro) | Launch |

## 8. Observability

- Client: Sentry (or equivalent) with PII scrubbing. **Coordinates are never sent in error reports.**
- Server: Supabase logs, plus an `audit_events` table for security-relevant actions (sharing started or stopped, block, export, deletion, integration link or revoke).
