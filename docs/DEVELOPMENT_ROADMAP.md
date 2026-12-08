# Wandering — Development Roadmap

Work proceeds in reviewable phases. Each phase ships **working vertical slices** with tests, never disconnected screens. Every phase ends with a report covering:

- what is complete
- what is incomplete
- test results
- decisions made
- risks
- the recommended next step

## Phase 0 — Discovery and architecture ✅ (this branch)

- [x] Inspect the environment and tooling ([ARCHITECTURE §1](ARCHITECTURE.md))
- [x] Confirm the standalone repository (`Kashka-25/Wandering`). No existing project was found.
- [x] Recommend the stack (ADRs 0002–0005, 0008, 0009)
- [x] Document the architecture and domain boundaries
- [x] Define the database schema and the privacy model
- [x] Define navigation and the design system
- [x] Write this plan
- [ ] **Owner decisions:** Q1–Q5 in [PRODUCT_SPEC §6](PRODUCT_SPEC.md). Q1 is decided (local Docker).

## Phase 1 progress

- [x] **1a:** npm workspaces, strict TS, ESLint, Prettier, Vitest, CI. `@wandering/domain`, `@wandering/design-tokens` (with contrast tests) and `@wandering/geo`.
- [x] **1b:** Supabase config, migrations (foundation, identity, social-graph primitives), pgTAP privacy suites 001–002. Run in CI. Local runs need Docker.
- [x] **1c:** Expo SDK 58 app (`apps/mobile`): Expo Router tabs (Atlas, Social, Plan, Journal) and the Compass capture sheet with a separate Private / Share-with-friends split. Fraunces + Inter fonts, theme from the design tokens, base components (Text, Button, Card, StatusBadge/Marker, MapLegend, ActivityPill, EmptyState, ErrorState, OfflineBanner, Skeleton), route error boundary, not-found screen. 14 Jest tests. Checked in a browser preview at phone size. **Not yet run on a phone.**
- [x] **1e:** `@wandering/local-data`, an encrypted-SQLite data layer. It has a migrator, a serialised transaction queue, UUIDv7 ids, a destinations repository (lifecycle-checked), a coalescing outbox and a sync engine (push with version checks, conflict log, keyset pull with overlap, tombstones). Server side: the `destinations` table with RLS, a lifecycle trigger and `sync_push/pull_destinations` RPCs. pgTAP suite 003 and a SQL↔domain mirror test. App: SQLCipher driver (fails closed), per-user key in SecureStore, `SyncBadge`. **Not yet wired into screens**: the database opens per signed-in user, which needs 1d. **Not yet run on a phone.** ADR 0012.
- [x] **1d:** Accounts. Sign-up (name, optional handle, privacy-first wording), sign-in with password or emailed 6-digit code (does not reveal whether an email has an account), sessions in SecureStore (chunked, AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY), protected routes (`Stack.Protected`), profile view/edit with handle validation and a "taken" message, sign out, and "sign out and remove my data from this phone" with an unsynced-changes warning. Signing in now opens the user's encrypted database and syncs on open, foreground, reconnect and after changes. `npm run env:local` writes the app's connection to the local stack. Checked in the browser preview against local Supabase: sign-up → profile save → sign-out → protected-route redirect → email-code sign-in. End-to-end sync tests against the real stack run in CI. **Avatar upload deferred** (needs image picker + EXIF stripping + storage policies). **Not yet run on a phone.**
- [x] **1f:** Maps and privacy.
  - **Maps:** full-screen MapLibre maps on Atlas and Social, with two styles generated from the design tokens. The styles are validated against the MapLibre style spec, and label contrast is tested.
  - **Tiles:** OpenFreeMap by default (no key), MapTiler by configuration (ADR 0004).
  - **Map behaviour:** attribution is always visible. If tiles can't load there is a clear error with a retry, and an offline note appears when offline. MapLibre's on-device tile cache keeps areas already viewed. The web preview uses maplibre-gl with the same style.
  - **Privacy & data screen:** settings are read from and saved to `user_settings`. They are cached in the encrypted database for offline viewing, but editable only online, so the server stays authoritative. Location features are shown but fixed off until their feature and disclosure ship.
  - **JSON export v1:** goes through the share sheet (download on web). It syncs this phone first and says if anything was left out.
  - **Account deletion:** 7-day grace period, cancel, immediate profile hiding and an hourly purge (pgTAP suite 004).
  - **Android:** unneeded storage permissions are blocked.
  - Checked in the browser preview against local Supabase.
  - **Not yet run on a phone. Explicit offline map regions are deferred** (ADR 0004: users choose regions; Phase 2).

## Phase 1 — Application foundation

Delivered as six reviewable slices:

| Slice | Contents | Done when |
|---|---|---|
| **1a Repo skeleton** | npm workspaces, TS strict, ESLint/Prettier, Vitest, CI workflow (typecheck, lint, test). `packages/domain` with status machine and freshness rules, plus tests. | CI green on PR |
| **1b Backend foundation** | Supabase project config, migrations for Identity (`profiles`, `user_settings`, `audit_events`) and Social-graph primitives (`blocks`, `private.is_blocked`, `private.are_friends`). pgTAP harness with the first cross-user tests. | `supabase test db` green locally and in CI |
| **1c App shell** | Expo app (dev build), Expo Router tabs (Atlas / Social / Plan / Journal + Compass sheet), design tokens, fonts, base components, empty, error and offline states | App runs on the Samsung phone via a dev build |
| **1d Auth and profile** | Sign up, sign in, magic link, sign out, profile edit, avatar upload (private bucket), SecureStore sessions | Two real accounts can be created on device |
| **1e Local persistence** | SQLCipher DB, Drizzle schema + migrations, outbox + sync engine skeleton (`user_settings` + `destinations` as the first synced table), sync status UI | Offline edit → reconnect → server row matches. Tests cover replay and conflict. |
| **1f Map + privacy settings** | MapLibre with `atlas` and `social` styles from tokens, provider config via env, attribution. Privacy settings hub, wired to `user_settings`. JSON data export v1 and account-deletion request. | Maps render offline-tolerant. Settings persist and sync. Export downloads. |

## Phase 2 — My Wandering

### Phase 2 slices

| Slice | Contents |
|---|---|
| **2a Places on the Atlas** ✅ | Long-press or "Add a place" (crosshair, for people who can't long-press), markers with status colour + shape + name, clustering, destination card (details, tags, approximate dates), lifecycle buttons limited to allowed steps, server-recorded status history, removal, legend counts. The Compass "Save a place" action works. |
| **2b Search** ✅ | Atlas search box through the `geocode` proxy (Photon), results fly the map there and can be added with their name and OpenStreetMap reference, name suggestions for long-pressed or crosshair points, legend entries that show or hide each status. Tag filters move to 2c with the Journal filters. |
| **2c Check-ins, visits and Moments** ✅ | Check in here (one-time foreground location, nearest of your places within 300 m or a new place), `destination_visits`, text Moments (title, entry, date and time, tags, linked place, optional position), Journal with a day-grouped timeline of Moments and visits, a map of Moments, word search and tag filters. Place cards show visits and linked Moments. |
| **2d Photos** ✅ | Up to 10 photos per Moment from the gallery or camera. Each is shrunk to 2048 px, re-encoded, and byte-checked for EXIF/XMP/IPTC before it is kept, so location is never uploaded. Files stay in the app's private folder, upload to the owner-only `private-media` bucket before their record syncs, and download once on other devices through 10-minute signed links. Deleted photos, deleted Moments and purged accounts have their files removed by the `media-cleanup` Edge Function. **Avatar and place covers move to 2e.** |
| **2e Expeditions and profile photo** ✅ | Plan tab. Create an expedition, optionally gathering wishlist and saved places in the order ticked; they become Planned. Itinerary reordering, checklist, informational companions (names only), dates, region, budget with currency, intention, preparation notes, and status (planning, completed, set aside). One synced record per expedition (ADR 0013). Profile photo: square crop, processed like every photo, in a private `avatars` bucket readable only by people who can see the profile (blocks and pending deletion hide it), shown in the header. **Place covers and per-place activities move to later.** |
| **2f Routes** ✅ | Route editor: waypoints from your places (tap a pin or pick from a list) or any spot (long-press), reorder and remove, distance per leg and in total (great-circle, as the crow flies), six travel modes, notes. A route can start from an expedition's itinerary, and expeditions list their routes. Lines are drawn in ink with great-circle arcs, dashed for flights and crossings, and ink in when opened (a plain draw with reduced motion). Routes show on the Atlas and the Plan tab. One synced record per route, with the line and distance worked out by the server (ADR 0014). |

**Bookings and tickets (17 Nov 2026, ADR 0018):** expeditions gain a Bookings timeline. Each booking (flight, stay, train, bus, ferry, car, activity, other) has a status (idea, to book, booked, cancelled), local times as printed on the ticket, from/to, provider, booking reference, price and notes. The expedition and Plan cards show "2 of 3 booked" and booked / to-go totals per currency. Tickets (a PDF from Files, a screenshot, or a photo of a paper ticket) attach to a booking, are kept in the app's private folder, upload to the owner-only `private-documents` bucket before their record syncs, and open in the phone's viewer. Deleting a ticket, booking, expedition or account removes the files through `media-cleanup`. pgTAP suite 022. Needs a new phone build (`expo-document-picker`).

**Immersive maps (17 Nov 2026, ADR 0022, tester feedback 15 Nov):** the Atlas and Social maps fill the screen. Round buttons (Atlas: search, layers, find me, add; Social: share, new Story, friends, activity) replace the header, legend, search bar, sync pill and panels; a tapped place opens a small peek card; the layers card holds the status key and switches plus routes and journeys; the tab bar fades while the map moves; holding the map saves a place (one-off tip). An expedition opens on its own map ("See on map") with numbered stops, booked legs, and search or hold to add a stop.

**Tickets fill in bookings (17 Nov 2026, ADR 0023):** "Read a PDF ticket" in the booking editor sends the PDF to the new `ticket-text` function (text only, nothing kept); the phone reads flights, times, reference and total, fills the booking and adds a ticket's other flights as bookings. "Plan it from a PDF ticket" on a new route plans through the airports. Booked legs are drawn on the expedition map using a built-in airport table (OurAirports, public domain, `scripts/build-airports.mjs`) or one place search on save; bookings gain optional map points (migration `20261117002600`, pgTAP 023). The booking editor has a Done button at the bottom. Deploy `ticket-text` to each hosted project.

**Planning trail and passport (18 Nov 2026, ADR 0024):** an expedition now opens on a five-step trail (the dream, places, dates, getting there, ready to go) that ticks itself off, with one "Next" button and a sketch of the route; the full sections sit under "All details". Each step is one short guided screen; a new expedition asks only for a name and then walks the steps. Finishing all five charts the expedition and presses a brass "Charted" stamp (animation, vibration); completing the trip presses a second. Stamps collect in the Passport (Plan tab and `/passport`). Migration `20261118002700` (`charted_on`, `completed_on`), local schema v11, pgTAP 024.

**From tester feedback (17 Nov 2026):** every form screen now moves above the keyboard (Android draws edge to edge, so the window no longer shrinks), so the text being typed stays visible. An expedition's "Add a place" panel can search for any place by name; the result is saved to the atlas as Planned (or the existing place is reused) and added to the itinerary.

**Refinements after Phase 2 (9 Nov 2026):**
- The Journal shows the six most-used tags, with the rest behind "More tags".
- Moments remember the time zone they were written in (`moments.tz`, pgTAP suite 012). Their times, day headings and edit form read as they did where they happened. Older app versions can't erase a stored zone. Visits still read in the phone's zone.
- Itinerary stops and route waypoints use compact icon buttons (`IconButton`, 44 pt targets with spoken labels) on one line.
- The splash screen shows the compass rose on forest green.

**2f notes:**
- pgTAP suite 011 covers routes: owner only, no links to someone else's place or expedition, waypoint shapes, the server's distance, the export, and account deletion. The end-to-end sync test syncs a place, an expedition and a route made offline, then a reorder from a second device.
- Distances are geodesic. Road and path routing can come later through a `RoutingProvider` (ADR 0004) without changing the record.
- The web preview can't store routes (no personal data on web), so routes are made on the phone.
- **To check on a phone:** the ink-in animation's smoothness, long-press inside the scrolling editor, and routes across the antimeridian.

**First phone run (8 Nov 2026):**
- The Android dev build ran on Cassidy's Galaxy S23 (SM-S911B) over USB against `wandering-staging`. Cassidy signed up and tried the app and reported it "works a treat". This meets the 1c "done when" (app runs on the Samsung phone).
- The sign-in screen rendered as designed (Fraunces and Inter, parchment card, brass button) with no errors in the device log.
- Not yet checked one by one on the phone: photo rotation (2d), marker clustering at low zoom, and offline-then-reconnect sync. These go in a phone test checklist with the refinements.
- Seen: the strip behind Android's navigation buttons is grey, not parchment.
- Building on Windows needed long paths, CMake 3.31.6 and a one-chip, low-memory build (see CLAUDE.md, `scripts/android-windows-build.gradle`).

**2a notes:**
- History is recorded by a server trigger when a change syncs, so several offline changes made before one sync appear as a single step. Visits arrive in 2c.
- The web preview stores no personal data, so places are added and seen only in the phone app. The browser shows why, and the flows are covered by Jest tests against a real SQLite database.
- **Markers have not yet been seen on a phone.**

**2e notes:**
- Expedition lists are checked on the server (`private.valid_expedition_lists`). Companions are names only; anything resembling an account link is refused.
- Account purge now empties the person's folder in both personal buckets (`media-cleanup`).
- The web preview cannot process photos (no local file system), so the profile photo is set on the phone.
- **Not yet run on a phone.**

**2d notes:**
- `moment_photos` replaces the `media_assets` + `moment_media` pair from the schema plan for now: one table, owner-only, synced. A photo row is refused until its file is in storage, and refused on a deleted Moment.
- Files can be deleted only through the Storage API, so pg_cron calls `media-cleanup` every 15 minutes with a shared secret. Each hosted project needs this set up once (`node scripts/configure-media-cleanup.mjs <ref>`); without it the job does nothing.
- Checked on the local server end to end: owner-only upload, JPEG-only, a working signed link, removal of a deleted Moment's file, and refusal of a wrong secret.
- The data export lists photos; the files themselves join the ZIP export later.
- **To check on a phone:** photo rotation on Android, which depends on the image loader honouring the camera's orientation.

**2c notes:**
- Moments and visits sync like places: offline first, version-checked, with tombstones. An end-to-end test syncs a place, a visit and a Moment, all created offline, between two devices. pgTAP suite 007 covers privacy (no visibility column; can't point at someone else's place).
- Location is asked for only when the person taps "Use my location" or "Use where I am", in the foreground. The Android build requests no background location.
- Checking in marks the place Visited and adds a visit. A note also becomes a private Moment linked to the place.
- Search in the Journal matches Moments only. While a search or tag filter is on, visits are hidden because they have no text or tags.
- **Not yet run on a phone.**

**2b notes:**
- Search needs a connection. Offline, the box says so.
- The proxy is a Supabase Edge Function (`supabase/functions/geocode`). Its parser is tested with Vitest, and the allowance with pgTAP suite 006. It was checked locally against the real Photon service.
- In the web preview, search and the result card work, but adding places still needs the phone (no local storage on web).


- Destinations: search (geocoding), long-press add, cards, status lifecycle with history and visits, legend, clustering
- Saved places, activities, tags, notes, photos (media queue)
- Expeditions: create from wishlist, itinerary ordering, checklist, budget, companions (informational)
- Routes: waypoint editor, ink-in animation, geodesic distance, travel modes. Routing provider behind the interface.
- Manual check-ins, private Moments (text, photo, audio, video), Journal (timeline, map, search, filters, gallery)
- pgTAP: full owner-only coverage for every personal table

## Phase 3 — Journey tracking

### Phase 3 slices

| Slice | Contents |
|---|---|
| **3a Record a journey** ✅ | "Start a journey" from the compass: name (suggested), travel mode, optional planned route. Records while Wandering is open, with fixes filtered and kept privately on the phone. Pause, resume, finish or discard. A "Recording journey" pill on every screen. The saved journey (simplified path, distance, moving time) syncs as one record, can be renamed and annotated, and shows on the Atlas in terracotta and in the Journal. ADR 0015, pgTAP suite 013. |
| 3b Background recording ✅ | **Done:** "Keep recording with the screen off" for each journey, off by default. An in-app disclosure comes before "Allow all the time" (and notifications on Android 13+). Android's recording service shows a persistent notification and keeps recording when the app is closed, with fixes saved straight to the encrypted database (ADR 0016). Raw points are backed up privately after a journey syncs (`upload_track_points`) and kept for the chosen 30 days / 365 days / forever, on the server (nightly purge) and on the phone. The Play declaration video script is in the release kit. |
| 3c Planned vs recorded ✅ | A saved journey that followed a route shows planned vs recorded distance, which stops it reached, and how much of the path followed the plan (`comparePlan` in @wandering/geo, R-3). An expedition records its own journeys, offering its routes first, and lists them; a route has "Record this route" and its journeys (E-3). |
| 3d Automatic mode ✅ | Privacy → "Notice my journeys automatically" (off by default, with its own explanation and notification). A tested detector notices leaving and arriving; detected journeys wait on the phone in the Journal's "To review" card until kept (then they sync) or dismissed (J-5, ADR 0017). |
| 3e Device test matrix | On the S23: battery saver, doze, airplane mode mid-journey, app killed |

**3b notes (so far):**
- The task is defined in the app's entry file (`apps/mobile/index.ts`), so Android finds it when it wakes the app headlessly.
- Pausing, finishing or discarding stops the service and its notification. Closing the app does not (`killServiceOnDestroy: false`).
- The gold compass on the Capture button turns with the phone so its north keeps to magnetic north, easing into place like a card floating in liquid. It reads the motion sensors (`expo-sensors` DeviceMotion), which need no permission and never use location, and only while the app is open and the tab bar shows. Without a sensor (and on the web) it drifts and settles gently instead. It stays still with reduced motion. The step-counter permission that `expo-sensors` brings is blocked.
- Opening the app: when the still native splash hides, an identical in-app screen takes over and the rose swings, settles on north and fades into the app (`LaunchCompass`, about two seconds, nothing waits on it). Android launcher icons can't animate, so the home-screen icon stays still.
- **To check on a phone:** the permission flow, the notification, recording with the screen locked, and the app closed mid-journey. Samsung battery settings may need "Unrestricted".

**3a notes:**
- Q3 is decided: build on Expo first (ADR 0015). The `LocationTracker` interface lets 3b swap in background recording, or the paid plugin if testing demands it.
- Filtering (ADR 0008) drops accuracy worse than 50 m, impossible speeds for the travel mode, and jitter under 8 m. Pauses start new segments, so time and distance never bridge them.
- Nothing leaves the phone while recording. The server accepts only saved journeys, and their recording is fixed once saved. Raw points stay on the phone until 3b.
- The end-to-end sync test records offline, checks nothing uploads mid-recording, then syncs the saved summary (but not the raw points) to a second device.
- **To check on a phone:** a real walk with the screen on; what happens when the screen locks (recording pauses in 3a: the reason for 3b).


- `LocationTracker`: ACTIVE JOURNEY mode with foreground service, filtering, local storage, batched upload, simplification
- Permission and disclosure flows (Play background-location requirements)
- Journey review, edit and complete. Planned vs recorded comparison.
- AUTOMATIC mode (ADR 0008 option A), with a pending-review queue
- **Real-device test matrix** on the Samsung phone (battery saver on/off, doze, airplane mode mid-journey, app killed). iOS via EAS if an account is available.

## Phase 4 — Social Wandering

### Phase 4 slices

| Slice | Scope |
|---|---|
| 4a Friends ✅ | Find people by name or @handle (`find_people`, rate-limited, never across a block), requests both ways, the friends list, a person card with add / accept / decline / cancel / remove, block (with confirmation) and report (reasons list, private to the reporter). Owner-only friend groups whose members need a friendship and leave with it. pgTAP 015. |
| 4b Live sharing ✅ | Share my location: who (all friends, groups, chosen friends), how long (15 min, 1 h, 8 h, until stopped), how precise (exact or about 1 km, snapped on the server before storage). One current position per person, never history; `can_view_live_location` is checked on every read, so stopping, expiry, leaving a group, unfriending and blocking end access at once; a job deletes expired positions every minute. Its own background service, notification and "Sharing location" pill, independent of journey recording; without "Allow all the time" it shares only while the app is open. The Social map shows friends ringed by freshness and never shows a stale position. pgTAP 016. |
| 4c Stories ✅ | New Story from the Capture sheet or the Social tab: text and/or one photo (cleaned of EXIF and GPS on the phone), an optional place name (never coordinates), audience, and an end after 1, 3 or 7 days. `can_view_story` at read time; viewers read only through `story_feed` (never `source_moment_id`); photos in the private `story-media` bucket, fetchable only while the Story may be seen. Reactions and replies are private between sender and author. Ended Stories lose their photo through media-cleanup and their rows a day later. pgTAP 017. |
| 4d Notifications (in-app) ✅ | Friend requests and acceptances, and reactions and replies to your Stories, written only by triggers, read only by the recipient, hidden across a block, kept 90 days; a check refuses any location-like key in the payload (T8). Activity screen and an unread badge on the Social tab. Push notifications need a Firebase project (release prep). pgTAP 018. |
| 4e Meeting up ✅ | Friend card on the social map (S-2): status, freshness, Ask to meet, Directions (the phone's own maps app), profile. Ask to meet (S-8) sends a message and nothing more; answers (On my way / Later today / Not now) from Activity. Sharing status message (S-7), gone with the session. Nearby friends (S-5): both must opt in (Privacy, with a radius), only to friends who already see you, rough distances only, the asker's point never stored, 30 checks an hour. pgTAP 019. |
| Friends beta ✅ | Invite a friend (share sheet with your @handle and, if set, the download link), Send feedback (private `feedback` table, pgTAP 020), the version on Profile, version 0.2.0. Guide: `docs/release/FRIENDS_BETA.md`. |


- Friend requests, groups, block and report
- Live sharing sessions, audience, duration, precision, the `LiveShareBroadcaster` task, Realtime subscription, freshness UI, cron expiry
- Social map, friend cards, nearby friends
- Stories (EXIF-strip pipeline, audience, expiry, reactions, replies), music metadata
- Notifications (in-app + push, with no coordinates)
- pgTAP: the complete PRIVACY_MODEL §6 suite

## Web app for iPhone testers (ADR 0019, branch `feat/web-app`, 5 Dec 2026)

| Step | Status |
|---|---|
| Demo on GitHub Pages (`.github/workflows/pages.yml`, `/Wandering/demo/`) | ✅ built and checked on an iPhone 15 viewport; goes live once Pages is switched on |
| Signed-in web app: in-memory sql.js database, full re-sync on open, outbox unchanged | ✅ |
| Browser sign-in/sign-up; staging redirect URLs in `config.toml` | ✅ (not yet pushed with `supabase config push`) |
| Check-ins, Moments, journeys and live sharing while open (browser geolocation); photos through the file input, re-encoded, EXIF checked | ✅ |
| "Android app only" notes: screen-off journeys, automatic journeys, screen-off sharing, ticket files, compass heading | ✅ |
| Add to Home Screen: manifest, Apple touch icon and meta, token colours, safe areas, 100dvh, 16px inputs, static-only service worker | ✅ |
| `npm run web:build` / `web:serve`; deploy to `/Wandering/app/` | ✅ build; deploys from `main` once GitHub Pages is switched on |
| Feedback recorded as `platform = web`, titled "[web]" in Notion | ✅ |
| Persist data in IndexedDB (ADR 0019 option B) | Not built: needs the owner's approval |

## Translations (ADR 0020, branch `feat/i18n`, 6 Dec 2026)

| Step | Status |
|---|---|
| `t()` / `tn()` with English text as the key; device language, Profile → Language override | ✅ |
| Português (Brasil), Español (Latinoamérica), हिन्दी for all app strings; dates, times and distances by language | ✅ machine-made: needs native-speaker review |
| Welcome page in the same languages (`?lang=` links) | ✅ |
| Server text: sign-in emails, notifications | Not started |

## Phase 5 — Network integration

`IntegrationProvider` framework, permission and audit UI, then YOU and Kronk providers **once real contracts and credentials exist**.

## Phase 6 — Expansion

Music integrations, AI journey summaries (opt-in), collaborative expeditions (needs a new privacy ADR), discovery, advanced visualisation, group adventures.

## Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Background location killed by Samsung battery optimisation | Lost journey segments | Foreground service, user guidance for battery exemption, gap detection in the UI, option B library (ADR 0008) |
| Google Play background-location review | Release delay | Design disclosure screens early in Phase 3. Prepare the policy and demo video. |
| No Mac means slow iOS feedback | iOS bugs found late | EAS Build + TestFlight before the social beta |
| Self-built sync engine | Data loss or duplication | Outbox design with idempotent upserts, extensive tests, PowerSync fallback |
| Business logic in SQL | Harder to review | One migration per domain, pgTAP mandatory, CI gate |
| Supabase project limit or cost | Blocks hosted testing | ADR 0003 options |
| Map provider costs at scale | Running cost | Provider abstraction, Protomaps self-hosting path |
| The backend runs on a laptop | Nobody outside the home Wi-Fi can use the app, and it stops when the laptop sleeps | Development only. Move to a hosted Supabase project (ADR 0003 option B) before anyone else uses the app |
