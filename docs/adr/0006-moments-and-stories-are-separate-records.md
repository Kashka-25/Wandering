# ADR 0006 — Private Moments and Social Stories are separate records; Moments have no visibility field

- **Status:** Accepted
- **Date:** 2026-11-04

## Context

Principles 2–4 say that memories are private by default, the personal and social maps are separate, and Moments never automatically become Stories. A common design is a `visibility` column on one "post" table. That design is a standing risk: one bug, migration or default changes a private memory into a public one.

## Decision

- `moments` has **no visibility, audience or sharing column**. Its RLS policies are owner-only, with no exceptions. No `SECURITY DEFINER` function returns moment content to anyone other than the owner, except the owner's own data export.
- `social_stories` is a separate table with its own audience model, expiry and media.
- "Share this Moment" is a **client-side composer flow** that creates a *new* story:
  1. The user edits and confirms the story contents, which are copied, not linked.
  2. The user chooses the audience.
  3. The user confirms explicitly.
- The story stores `source_moment_id` **only on the author's side**. The column is not readable by viewers, because the story-viewer RPC never returns it.
- Moment media and story media live in different storage buckets. Story media is re-encoded and has **EXIF/GPS metadata stripped** before it becomes visible.

## Consequences

- A small amount of duplicated content when a user shares a memory. This is intentional.
- Editing or deleting a Moment does not change a published Story, and the other way round. The UI explains this at share time.
