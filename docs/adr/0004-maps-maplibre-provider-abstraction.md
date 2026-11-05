# ADR 0004 — Maps: MapLibre with a provider-independent abstraction

- **Status:** Accepted. Tiles and place search decided 2026-11-05 (see below).
- **Date:** 2026-11-04

## Context

The Atlas needs a custom cartographic style: parchment land, muted water and topographic feel. Social needs a cleaner, contemporary style. Both need smooth vector rendering, route lines, clustering, offline map regions and no vendor lock-in.

## Decision

- **Rendering:** `@maplibre/maplibre-react-native`. It is open-source (BSD), renders vector tiles, uses fully customisable style JSON, and supports offline packs.
- **Two styles from one token set:**
  - `atlas-style.json` is atmospheric: parchment land, hand-drawn-feeling contours and serif labels.
  - `social-style.json` is clean and high-contrast.
  - Both are generated from [design tokens](../DESIGN_SYSTEM.md) rather than hand-maintained.
- **Abstractions in `packages/geo`**, so providers are swappable configuration:
  - `MapProvider` covers style URLs, tile endpoints and attribution.
  - `GeocodingProvider` covers search and reverse geocoding.
  - `RoutingProvider` covers routed paths for walk/cycle/drive.
- **Routing at first:** "as the crow flies" polylines with geodesic distance, which needs no provider. A routing provider (OpenRouteService, GraphHopper or Valhalla) is added behind `RoutingProvider` in Phase 2.

## Tile provider: decided 2026-11-05

**OpenFreeMap by default, MapTiler by configuration.** Both serve the same OpenMapTiles vector schema, so one token-built style (`packages/geo/src/mapStyle.ts`) works with either. Switching is a configuration change (`EXPO_PUBLIC_MAP_PROVIDER`, `EXPO_PUBLIC_MAPTILER_KEY`), not a code change.

- OpenFreeMap needs no key, account or cookies and has no request limits, so the map works for everyone from day one and nothing secret ships in the app. It has no SLA. Its tiles can be self-hosted from the same project, which is the path for heavy use.
- MapTiler stays available for when an SLA, satellite imagery or its geocoding API is wanted. A missing key is shown as a clear error rather than a broken map.
- The Atlas style uses italic sans labels, because neither free glyph server offers a serif font. A self-hosted glyph set can add one later.
- Contour hints need a terrain source and are deferred.

## Place search: decided 2026-11-05

**Photon (komoot, OpenStreetMap data), called only through Wandering's own `geocode` Edge Function.** The app never talks to the provider directly.

- The function accepts only signed-in users. The platform verifies the session, then `public.geocode_allowance()` allows 30 searches a minute and 1,000 a day per user.
- Only the search text and a position rounded to about 10 km are sent for searches. Reverse lookups (naming a long-pressed point) send that point, but never who asked.
- Nothing about searches is stored. The allowance records only the time of each request, and those records are pruned after a day and removed with the account.
- The public Photon instance is fair-use with no uptime promise. Before launch, either self-host Photon or switch provider. That is a server change, not an app update.
- Results show "Search by Photon · © OpenStreetMap contributors".
- Nominatim's public service remains not allowed.

### Options considered

| Option | Notes |
|---|---|
| **OpenFreeMap** (chosen default) | Free public instance with no key and no limits, OpenMapTiles schema, self-hostable. |
| **MapTiler** (supported by configuration) | Free tier for development, vector tiles plus geocoding API, custom styles. Requires an API key, held in env config and never committed. |
| Stadia Maps | Similar offer, with a good free tier for non-commercial use. |
| Protomaps (self-hosted PMTiles) | Cheapest at scale, with no per-request billing. Needs hosting and a separate geocoder. A good production target. |
| Public OSM tiles / Nominatim | **Not allowed.** Their usage policies forbid this kind of app traffic. |

## Consequences

- Attribution (OSM and provider) must be shown on every map.
- Offline regions count against provider limits. The app should let users choose regions explicitly rather than pre-caching silently.
- MapLibre native requires a development build (ADR 0002).
