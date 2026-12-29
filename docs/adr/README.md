# Architecture Decision Records

| # | Decision | Status |
|---|---|---|
| [0001](0001-record-architecture-decisions.md) | Record architecture decisions | Accepted |
| [0002](0002-cross-platform-client-expo-react-native.md) | Client: React Native + Expo dev builds, TypeScript | Accepted* |
| [0003](0003-backend-supabase-modular-monolith.md) | Backend: Supabase (Postgres/PostGIS, RLS) modular monolith | Accepted (local Docker for Phase 1) |
| [0004](0004-maps-maplibre-provider-abstraction.md) | Maps: MapLibre + provider abstraction | **Proposed: tile provider** |
| [0005](0005-offline-first-local-store-and-sync.md) | Offline-first: SQLCipher SQLite + outbox sync | Accepted* |
| [0006](0006-moments-and-stories-are-separate-records.md) | Moments and Stories are separate records | Accepted |
| [0007](0007-live-location-current-only-server-enforced-expiry.md) | Live location: current-only, server-enforced expiry | Accepted |
| [0008](0008-personal-journey-tracking.md) | Journey tracking modes and library | Accepted (library: Expo first, ADR 0015) |
| [0009](0009-monorepo-layout.md) | npm-workspaces monorepo layout | Accepted* |
| [0010](0010-destinations-unify-saved-places-with-status-history.md) | Destinations unify SavedPlace, with status history | Accepted* |
| [0011](0011-network-integration-layer.md) | Integration layer for YOU and Kronk | Accepted (structure) |
| [0012](0012-local-data-layer-and-sync-protocol.md) | Local data layer and sync protocol (amends 0005) | Accepted |
| [0013](0013-expeditions-as-one-synced-document.md) | An expedition syncs as one record, with its lists inside | Accepted |
| [0014](0014-routes-as-one-synced-record.md) | A route syncs as one record, with its waypoints inside | Accepted |
| [0015](0015-journeys-saved-summary-sync.md) | A journey records on the phone and syncs as one saved summary (decides Q3) | Accepted |
| [0016](0016-background-journey-recording.md) | Recording a journey with the screen off | Accepted |
| [0018](0018-expedition-bookings-and-ticket-files.md) | Bookings inside the expedition, ticket files as their own synced records | Accepted |
| [0024](0024-web-app-for-iphone-testers.md) | A web app for iPhone testers: in-memory local data, no SQLCipher in the browser | Proposed |
| [0025](0025-app-translations.md) | App translations: English text as the key, the device's language by default | Proposed |
| [0019](0019-immersive-maps.md) | Immersive maps: round buttons and small cards instead of panels | Accepted |
| [0020](0020-reading-tickets-and-drawing-bookings.md) | Reading PDF tickets, and drawing booked legs on the map | Accepted |
| [0021](0021-planning-trail-and-passport.md) | The planning trail, and passport stamps | Accepted |
| [0022](0022-geoapify-place-search.md) | Place search through Geoapify (Photon refuses Supabase's addresses) | Accepted |
| [0023](0023-laptop-version.md) | The laptop version: the web build with your real atlas, synced, kept in memory | Accepted |

\* Accepted pending the owner's review of Phase 0.
