# ADR 0022 — Place search through Geoapify

- **Status:** Accepted
- **Date:** 2026-11-29

## Context

Place search (ADR 0004) sent every search through Wandering's `geocode` Edge Function to komoot's
public Photon server. In November 2026 every search on staging failed with "provider 403". The same
request, with the same headers (User-Agent, Accept, Deno's defaults), answered 200 from the owner's
PC, so the only difference was where it came from: Supabase Edge Functions leave from shared cloud
addresses used by many projects. komoot's terms for the public server allow fair use and reserve the
right to throttle or ban heavy use, with no guarantees. Nothing in Wandering's request can fix a
refusal by address, and routing around it would not be right.

Options compared on 29 Nov 2026 (pricing and terms pages): Geoapify, LocationIQ, MapTiler and Stadia
Maps all need a key. MapTiler's and Stadia's terms forbid calling their API from your own server
without approval; LocationIQ's free plan only lets results be cached for 48 hours and allows 2
requests a second; Stadia's free plan is non-commercial. Self-hosting Photon needs a large server.

## Decision

1. **Geoapify** (OpenStreetMap data) answers place search when the `GEOAPIFY_KEY` function secret is
   set: the Autocomplete API for type-ahead search, the Reverse Geocoding API for naming a point.
   Without the secret the function still uses Photon, which works for local development.
2. Its free plan (chosen by the owner, 29 Nov 2026): 3,000 requests a day and 5 a second for the whole
   app, no card, commercial production use allowed with attribution. Nothing in its terms forbids one
   key held on our server. The search box shows "Powered by Geoapify · © OpenStreetMap contributors",
   linking to geoapify.com, under Geoapify results.
3. Privacy is unchanged: only the search text, a position rounded to 0.1° (as a ranking bias, not a
   filter) and Wandering's key leave the server. Searches are never logged. Geoapify sees Supabase's
   address, never a user's; it is hosted in the EU and keeps request details for about a day.
4. A result's `placeRef` is `osm:<type><id>` when Geoapify includes the OpenStreetMap object (not in
   its documented schema), otherwise `geoapify:<place_id>`. Places saved earlier keep their Photon
   references.
5. A bad key (401) or a used-up quota (429) is not retried; the status goes into the error message
   and the function log as before.

## Consequences

- The owner holds the Geoapify account and sets the key: `npx supabase secrets set GEOAPIFY_KEY=…`.
- Open with Geoapify, before a paid launch: whether saved results may be kept indefinitely (its terms
  only say so for its Places and Batch APIs), and what "with some limitations" on commercial use of
  the free plan means. If either fails, LocationIQ or a paid plan are the next options; only the
  `geocode` function changes.
- 3,000 requests a day is ample for testers (the app waits for a pause in typing) but a busy public
  app would need the $59/month plan.
