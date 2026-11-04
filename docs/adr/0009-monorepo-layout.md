# ADR 0009 — Repository layout: npm-workspaces monorepo

- **Status:** Accepted (pending owner review of Phase 0)
- **Date:** 2026-11-04

## Decision

```
Wandering/
├─ apps/
│  └─ mobile/               Expo app (Expo Router)
│     └─ src/
│        ├─ app/            routes: (tabs)/atlas, social, plan, journal; settings; auth
│        ├─ features/       one folder per domain (atlas, expeditions, journeys, journal, social, stories, ...)
│        ├─ location/       LocationTracker, LiveShareBroadcaster
│        ├─ data/           local SQLite schema, repositories, sync engine
│        └─ ui/             design-system components
├─ packages/
│  ├─ domain/               pure TS: entity types, zod schemas, status machines, freshness rules (no React or IO)
│  ├─ design-tokens/        tokens -> TS theme + MapLibre style generators
│  └─ geo/                  geodesic distance, simplification, MapProvider/Geocoding/Routing interfaces
├─ supabase/
│  ├─ migrations/           SQL, one domain per migration file where practical
│  ├─ functions/            Edge Functions grouped by domain
│  └─ tests/                pgTAP: RLS and "access another user's data" tests
└─ docs/                    product, architecture, schema, privacy, design, roadmap, adr/
```

- **Package manager:** npm workspaces. npm is already installed, and Expo supports npm monorepos without the symlink caveats pnpm can introduce.
- **Tooling:** TypeScript strict, ESLint, Prettier, Vitest (packages), Jest with `jest-expo` (app), pgTAP (DB).
- **CI:** GitHub Actions runs typecheck, lint, unit tests and `supabase test db` against a throwaway local stack.

## Consequences

`packages/domain` is the single source of truth for status transitions and freshness rules. SQL constraints mirror it, and tests compare the two.
