# Wandering

A modern explorer's atlas for documenting adventures, planning journeys, preserving memories and discovering where friends are.

*The world is your story. Keep exploring.*

Wandering has two equal experiences:

- **My Wandering:** a private, geographical record of where you've been, where you dream of going and the expeditions you're preparing.
- **Social Wandering:** a live map of friends who *choose* to share where they are, their temporary Stories, and chances to meet in real life.

The two use separate maps and separate privacy boundaries. Wandering is a standalone product. Integrations with YOU and Kronk are optional and never required.

## Status

**Phase 0: Discovery and architecture.** Documentation only, with no application code yet. See the [roadmap](docs/DEVELOPMENT_ROADMAP.md) for what comes next and the owner decisions it is waiting on.

## Documentation

| Document | Contents |
|---|---|
| [Product spec](docs/PRODUCT_SPEC.md) | Principles, requirements, MVP acceptance criteria, open decisions |
| [Architecture](docs/ARCHITECTURE.md) | Environment inspection, stack, domains, client and security architecture |
| [Database schema](docs/DATABASE_SCHEMA.md) | Tables, sensitivity, indexing, retention |
| [Privacy model](docs/PRIVACY_MODEL.md) | Access predicates, threat model, required privacy tests |
| [Design system](docs/DESIGN_SYSTEM.md) | Tokens, typography, components, navigation |
| [Roadmap](docs/DEVELOPMENT_ROADMAP.md) | Phases, slices, risks |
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
