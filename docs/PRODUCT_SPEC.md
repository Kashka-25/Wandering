# Wandering — Product Specification

> Source: *Wandering Master Product & Development Brief* (owner, 2026-11-04). This document condenses the brief into testable requirements. Where this spec **adds** something not in the brief, it is marked **[Proposed]** and needs owner confirmation.

**North star:** *The world is your story. Keep exploring.* Opening Wandering should feel like opening a modern explorer's atlas.

## 1. Non-negotiable principles

1. Standalone product. No YOU or Kronk account is needed.
2. Personal memories are private by default.
3. The personal and social maps are separate experiences.
4. Private Moments never automatically become social Stories.
5. Personal GPS tracking and social live-location sharing are independent systems.
6. Users control who sees their location, and for how long.
7. Automatic journey tracking is optional and transparent.
8. Offline recording is supported.
9. Users own their data, and can export and delete it.
10. YOU and Kronk integrations are never dependencies.
11. Encourage meaningful exploration and connection, not compulsive engagement.
12. Security and privacy are enforced by the backend.

These take precedence over any other requirement in this repository.

## 2. Experiences and navigation

| Destination | Purpose |
|---|---|
| **Atlas** (My Wandering) | Personal map: destinations by status, routes, journeys, memories |
| **Social** (Social Wandering) | Live friend map: shared locations, stories, nearby friends, meetups |
| **Plan** | Expeditions, itineraries, routes, checklists |
| **Journal** | Moments and memories by time and by place |

There is also the centre **Compass** capture action. See [DESIGN_SYSTEM.md §8](DESIGN_SYSTEM.md).

## 3. Functional requirements

### 3.1 Atlas and destinations

| ID | Requirement | Phase |
|---|---|---|
| D-1 | Show the personal map with destinations coloured and shaped by status (visited, wishlist, planned, in progress, saved), plus routes, journeys and memory pins | 2 |
| D-2 | Collapsible legend | 2 |
| D-3 | Search a destination (geocoding) or long-press the map to add one | 2 |
| D-4 | Destination actions: wishlist · plan adventure · add to expedition · save as place of interest · notes · photos · activities · approximate dates · tags | 2 |
| D-5 | Lifecycle WISHLIST → PLANNED → IN PROGRESS → VISITED. Revisits keep earlier history, visits and memories (ADR 0010). | 2 |
| D-6 | Destination card fields: name, coordinates, description, cover, intention, notes, activities, dates, expeditions, status, related memories | 2 |
| D-7 | Zoom from local to global. Clustering at low zoom. | 2 |

### 3.2 Routes and expeditions

| ID | Requirement | Phase |
|---|---|---|
| R-1 | Draw routes with ordered waypoints. Edit, reorder and preview them. | 2 |
| R-2 | Distance (geodesic first, then routed where a provider is available). Travel mode. Route notes. | 2 |
| R-3 | Compare a planned route against a recorded journey | 3 |
| E-1 | Expeditions: name, description, cover, region, dates, optional budget, optional companions (informational), ordered destinations, routes, activities, prep notes, intentions, checklist, photos/documents, status | 2 |
| E-2 | Create an expedition from selected wishlist destinations | 2 |
| E-3 | Start an expedition, which creates an active journey. On completion, memories and routes stay in Atlas and Journal. | 3 |

### 3.3 Journey tracking

| ID | Requirement | Phase |
|---|---|---|
| J-1 | Manual flow: start adventure, check in, add destinations, record a route, notes, photos/video, Moments, finish | 2–3 |
| J-2 | Tracking modes: OFF / ACTIVE JOURNEY / AUTOMATIC, with plain-language explanations and OS permission flows | 3 |
| J-3 | Background recording within platform rules (Android foreground service; iOS Always) | 3 |
| J-4 | Pause, stop, GPS-noise filtering, offline recording, and later sync | 3 |
| J-5 | Automatic detections are held for review and never published | 3 |

### 3.4 Journal

| ID | Requirement | Phase |
|---|---|---|
| M-1 | Moment: title, entry, photos, video, audio, location, date/time, tags, expedition, reflections. Always private. | 2 |
| M-2 | Browse chronologically and geographically. Search, filters, expedition grouping, media gallery. | 2 |
| M-3 | Edit and delete Moments. Export is covered by A-4. | 2 |
| M-4 | "Share as Story" creates a separate record after an explicit composer and confirmation (ADR 0006) | 4 |

### 3.5 Social Wandering

| ID | Requirement | Phase |
|---|---|---|
| S-1 | Social map with friend avatars, freshness indicators and active-story rings | 4 |
| S-2 | Friend card: name, avatar, shared location, last updated, sharing status, active story, status message, meetup action, open profile | 4 |
| S-3 | Live sharing is off by default. Audience: all friends / groups / individuals. Duration: 15 m / 1 h / 8 h / until stopped. Always-visible indicator. Stop immediately. | 4 |
| S-4 | Stale locations are clearly marked. An old location is never shown as current (ADR 0007). | 4 |
| S-5 | Nearby friends, with a configurable radius, when both parties permit it | 4 |
| S-6 | **[Proposed]** Approximate-location sharing (about 1 km grid) as an alternative to precise | 4 |
| S-7 | **[Proposed]** Status message on the sharing session (short text, expires with the session) | 4 |
| S-8 | **[Proposed]** Meetup action v1 = "Ask to meet" message. It reveals nothing new. Directions open in the external maps app. | 4 |

### 3.6 Stories, music and friends

| ID | Requirement | Phase |
|---|---|---|
| ST-1 | Story: photo/video/text, optional location (place label; optional approximate pin), music reference, timestamp, caption | 4 |
| ST-2 | Audience chosen before publishing. Automatic expiry (default 24 h, **[Proposed]** maximum 7 days). | 4 |
| ST-3 | Reactions and private replies | 4 |
| MU-1 | Provider-independent track metadata. Links out to providers. No streaming or redistribution. | 4 (basic), 6 |
| F-1 | Friend requests (send / accept / decline), remove, block, report, groups, audience management | 4 |
| F-2 | Friendship never implies location access. Social features work without sharing location. | 4 |

### 3.7 Account, privacy and data

| ID | Requirement | Phase |
|---|---|---|
| A-1 | Sign up / sign in (email + password, or an emailed 6-digit code instead of a magic link, because a code works whichever device opens the email), profile, sign out, sign out and remove this account's data from the device | 1 |
| A-2 | Privacy settings hub: tracking, sharing, nearby discovery, friend-request policy, retention | 1 |
| A-3 | **[Proposed]** Optional biometric app lock | 1 |
| A-4 | Data export (JSON + GPX + GeoJSON + media) | 1 (JSON), 2+ (full) |
| A-5 | Account deletion with a 7-day grace period **[Proposed duration]** | 1 |
| A-6 | **[Proposed]** Raw GPS retention default of 365 days, configurable (see DATABASE_SCHEMA §3) | 3 |

### 3.8 Integrations

| ID | Requirement | Phase |
|---|---|---|
| I-1 | Link and unlink YOU and Kronk accounts (OAuth/OIDC). Per-scope permissions, audit log, revocation (ADR 0011). | 5 |
| I-2 | No invented APIs. Providers stay behind interfaces until real contracts exist. | 5 |

## 4. Quality requirements

- Mobile-first, accessible (WCAG 2.2 AA), OS font scaling, screen-reader labels on all map markers.
- Every screen has loading, empty, error and offline states.
- No placeholder buttons. No fabricated live or social data. Demo or simulated data is visibly labelled "Simulated".
- Secrets live only in environment configuration.
- Automated tests for privacy-critical paths (PRIVACY_MODEL §6), sync and status machines.

## 5. MVP acceptance criteria

These are copied from brief §20 and tracked in [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md).

**Personal.** A user can:

1. create an account
2. open the Atlas
3. search a destination
4. add it to the wishlist and see it in the correct colour
5. convert it to a planned adventure
6. create a multi-destination expedition
7. draw or organise a route
8. record a journey
9. add private Moments
10. review the journey later
11. see visited destinations in the correct colour

**Social.** A user can:

1. connect with another user
2. open the Social Map
3. enable sharing
4. choose an audience
5. choose a duration
6. see a friend's location
7. identify when it is stale
8. open the friend card
9. view a friend's Story
10. create a Story
11. stop sharing
12. block a user

**Privacy.** Tests verify that:

- Moments are inaccessible to friends
- travel history and the wishlist are not exposed
- Stories respect their audience
- sharing expires
- revocation takes effect
- blocked users lose access
- personal tracking is independent of sharing
- export and deletion work

## 6. Open product questions (owner decisions)

| # | Question | Recommendation |
|---|---|---|
| Q1 | Backend hosting for Phase 1 (ADR 0003) | **Decided 2026-11-04:** local Supabase via Docker. Hosted project before real-world testing. |
| Q2 | Map tile and geocoding provider (ADR 0004) | **Decided 2026-11-05:** OpenFreeMap tiles by default (no key), MapTiler by configuration. Place search through Wandering's `geocode` proxy, using Photon. **Changed 2026-11-29 (ADR 0022):** Geoapify's free plan, because Photon refuses requests from Supabase. |
| Q3 | Automatic-tracking library (ADR 0008) | **Decided 2026-11-09:** Expo-based first (ADR 0015). Re-evaluate the paid plugin after device testing. |
| Q4 | Accept the **[Proposed]** items above (S-6/7/8, ST-2 max, A-3, A-5, A-6)? | Yes, as specified |
| Q5 | iOS timing: Apple Developer account and EAS | **Decided (owner, 2026-11-10):** iOS once the final name and domain are set. |
