# ADR 0003 — Backend: Supabase (Postgres + PostGIS) as a modular monolith

- **Status:** Accepted
- **Date:** 2026-11-04
- **Hosting decision (owner, 2026-11-04):** Option A. Phase 1 runs on a **local Supabase stack in Docker**. CI runs the same stack on GitHub Actions. A hosted project is chosen before real-world testing.

## Context

The backend needs:

- relational data with geospatial queries
- privacy enforced on the server and in the database
- managed authentication
- object storage with access control
- real-time delivery of live locations
- scheduled jobs (expiry, retention)
- server functions (export, deletion, integrations)

There is one developer, so operational load must stay low.

## Decision

Use **Supabase** as a managed modular monolith:

| Supabase feature | Wandering use |
|---|---|
| **Postgres 15+ with PostGIS** | System of record. Domains are separated by table prefix and by a `private` schema for internal helpers that are not exposed via the API. |
| **Row Level Security on every table** | The primary authorisation layer. Cross-user reads go through `private.*` `SECURITY DEFINER` predicate functions (see [PRIVACY_MODEL.md](../PRIVACY_MODEL.md)). |
| **Supabase Auth** | Email + password and magic link at first. Apple and Google sign-in later. Auth is never shared with YOU or Kronk (see ADR 0011). |
| **Supabase Storage** | Private buckets only, with signed URLs. |
| **Supabase Realtime** | `postgres_changes` (RLS-checked) on `live_locations`, plus RLS-authorised private broadcast channels if scale demands it. |
| **pg_cron** | Expiry of sharing sessions and stories, and retention jobs. |
| **Edge Functions (Deno/TS)** | Data export, account deletion, EXIF stripping and integrations. These functions are the "application service" layer, grouped by domain. |
| **Tests** | pgTAP for schema and RLS tests, run with `supabase test db`. |

All schema changes are SQL migrations in `supabase/migrations`, committed to this repository.

## Hosting: OWNER DECISION REQUIRED

Wandering must **not** share the existing "YOU" Supabase project. That would create exactly the dependency the brief forbids. However, the owner's Supabase account was last recorded as being at the **free-plan limit of 2 active projects**.

| Option | Cost | Notes |
|---|---|---|
| A. **Local Supabase stack for Phase 1** (`supabase start`), then a hosted project before real-world testing | Free | **Recommended now.** Needs Docker Desktop (not installed). The phone can reach the local stack over Wi-Fi. CI can run the same stack on GitHub Actions. |
| B. Pro plan for a dedicated Wandering project | ~$25/month plus usage | Needed eventually for production: backups, no auto-pause, more storage. |
| C. Pause or delete one existing free project | Free | Affects other projects. Only the owner can judge this. |

## Alternatives considered

| Option | Why not chosen |
|---|---|
| **Firebase** | No relational model or PostGIS. Security rules are awkward for the friend/group/audience/block graph, and lock-in is high. |
| **Custom Node backend (Fastify/NestJS) + managed Postgres + S3 + own WebSockets** | Most flexible, but much more to build and operate (auth, realtime, storage auth). It remains the migration path, because the schema is plain Postgres. |
| **PocketBase / Appwrite** | Weaker geospatial support. |

## Consequences

- Much of the business logic lives in SQL: RLS policies, RPC functions and triggers. This needs rigorous pgTAP tests, which are a Phase 1 deliverable.
- Plain Postgres + PostGIS and standard OIDC keep an exit path open to self-hosting or a custom backend.
- Realtime `postgres_changes` checks RLS per subscriber. This is fine for MVP scale. If needed, move to broadcast fan-out from an Edge Function.
- **The local stack is for development only.** It runs on one laptop and is reachable only on the home network. It stops when the laptop sleeps and has no backups. Real users need a hosted project (option B).
  - Moving is a configuration change: the same migrations are pushed with `supabase db push`, and the app's `EXPO_PUBLIC_SUPABASE_URL` and key change.
  - Locally, Docker Desktop starts at sign-in, and every Supabase container has the `unless-stopped` restart policy. The stack comes back on its own after a restart (checked 2026-11-05).
