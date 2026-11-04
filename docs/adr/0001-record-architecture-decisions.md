# ADR 0001 — Record architecture decisions

- **Status:** Accepted
- **Date:** 2026-11-04

## Context

Wandering is a long-lived product with privacy-critical behaviour. Decisions about location data, sharing and storage must stay explainable to future contributors and reviewers.

## Decision

Record every significant architectural or product-shaping decision as a numbered ADR in `docs/adr/`, using this format: Status, Date, Context, Decision, Consequences, and Alternatives where useful.

Status values: `Proposed` (needs owner sign-off), `Accepted`, `Superseded by NNNN`, `Deprecated`.

An ADR is never edited to change its meaning once accepted. A new ADR supersedes it.

## Consequences

- Decisions that conflict with the non-negotiable principles in [PRODUCT_SPEC.md](../PRODUCT_SPEC.md) must say so explicitly, and the principles win.
- `Proposed` ADRs mark the points where the product owner must decide before implementation continues.
