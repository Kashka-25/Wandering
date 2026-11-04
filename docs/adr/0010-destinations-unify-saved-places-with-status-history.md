# ADR 0010 — One `destinations` table (including saved places) with append-only status history and visits

- **Status:** Accepted (pending owner review of Phase 0)
- **Date:** 2026-11-04

## Context

The brief lists both `Destination` and `SavedPlace`. A destination moves WISHLIST → PLANNED → IN PROGRESS → VISITED, and revisiting must not erase earlier history or memories.

## Decision

- `destinations` holds every user-owned place.
- `status` is one of `saved | wishlist | planned | in_progress | visited`. **`saved` represents a SavedPlace** (a place of interest) and shows in the Atlas with a neutral marker.
- Every status change appends a row to `destination_status_events`. `destinations.status` is the current projection.
- Each actual visit is a `destination_visits` row (arrived/left, linked journey/expedition). A revisit adds a visit, and may move status back to `planned`/`in_progress` for the new trip. Earlier visits, moments and routes stay linked.
- Allowed transitions live in `packages/domain`:
  - forward along the lifecycle
  - `visited → planned` (to plan a revisit)
  - any status → `saved`
  - any status → archived (`deleted_at`)

## Consequences

- One query powers the Atlas.
- The full history of a place is reconstructable for the Journal and future AI reflections.
