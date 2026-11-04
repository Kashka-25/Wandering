# ADR 0011 — Network integrations (YOU, Kronk) behind contracts, never dependencies

- **Status:** Accepted for structure. Implementation is deferred to Phase 5.
- **Date:** 2026-11-04

## Decision

- Wandering has its **own identity**. Supabase Auth is the only authority for Wandering sessions. YOU and Kronk accounts are *linked* to a Wandering account and never used to sign in. A future "Sign in with YOU" would be an additional OIDC provider and would require its own ADR.
- Linking uses **OAuth 2.0 Authorization Code + PKCE**, with OIDC where the partner supports it. The flow runs in an Edge Function. Tokens are stored encrypted (Supabase Vault) in the non-exposed `private` schema and are never sent to the client.
- **Linking grants nothing by itself.** Each data flow needs its own row in `integration_permissions`. Example scopes:
  - `journeys.summary.export`
  - `moments.selected.export`
  - `profile.basic.read`

  Each row has `granted_at`/`revoked_at`.
- Every exchange is written to `integration_audit_log` with direction, scope, record count and timestamp.
- Revocation deletes the tokens, marks the permissions revoked and calls the partner's revoke endpoint if one exists.
- Code shape: `IntegrationProvider` interface (`authorizeUrl`, `exchangeCode`, `revoke`, `push(scope, payload)`, `pull(scope)`). **No YOU or Kronk endpoints are invented.** Each provider is a stub that throws `NotConfigured` until real contracts and credentials exist.
- If an integration is unreachable or unconfigured, no core feature degrades.

## Consequences

A proposed contract for each partner will be written in `docs/integrations/` before Phase 5. It must be agreed with the YOU and Kronk owners.
