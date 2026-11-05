# Wandering

A modern explorer's atlas for documenting adventures, planning journeys, preserving memories and discovering where friends are.

*The world is your story. Keep exploring.*

Wandering has two equal experiences:

- **My Wandering:** a private, geographical record of where you've been, where you dream of going and the expeditions you're preparing.
- **Social Wandering:** a live map of friends who *choose* to share where they are, their temporary Stories, and chances to meet in real life.

The two use separate maps and separate privacy boundaries. Wandering is a standalone product. Integrations with YOU and Kronk are optional and never required.

## Status

**Phase 1: Application foundation, in progress.** All six slices are done:

- 1a: workspace and shared packages
- 1b: database foundation and privacy tests
- 1c: app shell
- 1d: accounts
- 1e: encrypted offline storage and sync engine
- 1f: maps, privacy settings, data export and account deletion

Nothing has run on a phone yet. Phase 2 (My Wandering) comes next. See the [roadmap](docs/DEVELOPMENT_ROADMAP.md).

## Getting started

Requirements:

- Node 22+ (24 recommended)
- npm
- For the database: [Docker Desktop](https://www.docker.com/products/docker-desktop/) (Windows needs WSL 2) and the [Supabase CLI](https://supabase.com/docs/guides/cli)

```bash
npm install
npm run check      # typecheck, lint, format check, unit tests
npm run db:start   # local Supabase stack in Docker; applies supabase/migrations
npm run db:test    # pgTAP privacy and access-control tests
npm run test:integration  # end-to-end sync against the running local stack
npm run env:local  # writes apps/mobile/.env.local so the app (and your phone, on the same Wi-Fi) reaches the local stack
npm run env:staging  # points the app at the hosted staging project instead (works from anywhere)
npm run web --workspace @wandering/mobile      # app preview in a browser
npm run android --workspace @wandering/mobile  # Android (needs a development build; see below)
```

The app uses native modules, so on a phone it runs as an Expo **development build**, not in Expo Go. The first Android build needs a connected phone with USB debugging, or an emulator: `npx expo run:android` inside `apps/mobile`.

CI (`.github/workflows/ci.yml`) runs all of the above on every push.

**Local backend.** Docker Desktop starts when you sign in to Windows, and the Supabase containers restart on their own. You only need `npm run db:start` the first time, or after `supabase stop`. The local stack is for development:

- it runs on this laptop
- only phones on the same Wi-Fi can reach it
- it stops while the laptop sleeps

Real users need the hosted project ([ADR 0003](docs/adr/0003-backend-supabase-modular-monolith.md)).

**Photo cleanup, locally.** `media-cleanup` needs a shared secret: put `MEDIA_CLEANUP_SECRET=<random>` in `supabase/functions/.env` (git-ignored). Then store the same value and `http://supabase_kong_wandering:8000/functions/v1` in Vault as `wandering_media_cleanup_secret` and `wandering_functions_url`. For a hosted project, use `scripts/configure-media-cleanup.mjs`.

**Maps** use OpenFreeMap tiles by default and need no key. To use MapTiler instead, set `EXPO_PUBLIC_MAP_PROVIDER=maptiler` and `EXPO_PUBLIC_MAPTILER_KEY` in `apps/mobile/.env.local`.

| Path | Contents |
|---|---|
| `apps/mobile` | Expo app: routes in `src/app`, design-system components in `src/ui`, features in `src/features` |
| `packages/domain` | Destination lifecycle, location-freshness rules, sharing durations, Story lifetime |
| `packages/design-tokens` | Colours, type, spacing and motion, with WCAG contrast tests |
| `packages/geo` | Geodesic distance, track simplification, provider interfaces, the two map styles and tile-provider selection, offline straight-line routing |
| `packages/local-data` | Offline-first data layer: SQLite schema, repositories, outbox, sync engine (tested on Node's built-in SQLite) |
| `supabase/migrations` | Identity, social-graph primitives, destinations + sync RPCs, data export and account deletion, all with RLS |
| `supabase/tests/database` | Tests that try to read or change another user's data |

## Documentation

| Document | Contents |
|---|---|
| [Product spec](docs/PRODUCT_SPEC.md) | Principles, requirements, MVP acceptance criteria, open decisions |
| [Architecture](docs/ARCHITECTURE.md) | Environment inspection, stack, domains, client and security architecture |
| [Database schema](docs/DATABASE_SCHEMA.md) | Tables, sensitivity, indexing, retention |
| [Privacy model](docs/PRIVACY_MODEL.md) | Access predicates, threat model, required privacy tests |
| [Design system](docs/DESIGN_SYSTEM.md) | Tokens, typography, components, navigation |
| [Roadmap](docs/DEVELOPMENT_ROADMAP.md) | Phases, slices, risks |
| [Hosting plan](docs/HOSTING_PLAN.md) | Moving from local Docker to hosted Supabase: staging, then production |
| [ADRs](docs/adr/README.md) | Architecture decision records |

## Planned stack (pending owner sign-off)

| Area | Choice |
|---|---|
| Mobile app | React Native + Expo dev builds, TypeScript |
| Maps | MapLibre |
| Local data | SQLCipher SQLite with offline outbox sync |
| Backend | Supabase (Postgres + PostGIS, RLS, Auth, Storage, Realtime) |

## Repository rules

- Never commit secrets. Use `.env` files (git-ignored). `.env.example` documents the variable names.
- Privacy is enforced on the backend. Every new table ships with RLS policies and pgTAP tests.
- Significant decisions get an ADR in `docs/adr/`.
