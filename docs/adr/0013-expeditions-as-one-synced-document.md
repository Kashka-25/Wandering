# ADR 0013 — An expedition syncs as one record, with its lists inside

- **Status:** Accepted
- **Date:** 2026-11-06

## Context

The schema plan (DATABASE_SCHEMA §2) split an expedition across five tables:

- `expeditions`
- `expedition_destinations`
- `checklist_items`
- `expedition_companions`
- `activities`

Each new synced table needs its own local table, push and pull RPCs, conflict handling and tests (ADR 0012). The lists are short, always shown together, and edited by one person.

## Decision

`expeditions` is one synced row. Three short, owner-only lists live inside it as validated JSONB:

| List | Holds | Limit |
|---|---|---|
| `itinerary` | Ordered `{ destination_id, notes, arrive, depart }` | 100 |
| `checklist` | `{ id, label, done }` | 200 |
| `companions` | `{ name }`, informational only. It grants **no** access and is not a link to any account. | 20 |

The server checks each list's shape with `private.valid_expedition_lists()`. Itinerary entries refer to the owner's places by id. A removed place appears as "a place you removed" instead of disappearing.

## Consequences

- Reordering, ticking and adding all happen in one version-checked upload, and sync stays the same proven path.
- An edit to the same expedition on two devices while both are offline is a whole-record conflict. The server version wins, and the other is kept in the conflict log, as for every table. This is acceptable for one person's plans. If shared expeditions arrive (Phase 6), they need per-item rows and a new ADR.
- `activities` (per place or expedition) and expedition routes come later. Routes arrive in 2f.
