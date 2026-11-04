# ADR 0004 — Maps: MapLibre with a provider-independent abstraction

- **Status:** Proposed. The library choice is accepted. **The tile and geocoding provider needs an owner decision.**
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

## Provider: OWNER DECISION REQUIRED

| Option | Notes |
|---|---|
| **MapTiler** (recommended for development) | Free tier for development, vector tiles plus geocoding API, custom styles. Requires an API key, held in env config and never committed. |
| Stadia Maps | Similar offer, with a good free tier for non-commercial use. |
| Protomaps (self-hosted PMTiles) | Cheapest at scale, with no per-request billing. Needs hosting and a separate geocoder. A good production target. |
| Public OSM tiles / Nominatim | **Not allowed.** Their usage policies forbid this kind of app traffic. |

## Consequences

- Attribution (OSM and provider) must be shown on every map.
- Offline regions count against provider limits. The app should let users choose regions explicitly rather than pre-caching silently.
- MapLibre native requires a development build (ADR 0002).
