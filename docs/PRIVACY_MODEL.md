# Wandering — Privacy Model

> Privacy is enforced by Postgres Row Level Security, `SECURITY DEFINER` predicate functions, storage policies and server-side jobs. **Client-side hiding is never treated as a control.**

## 1. Data classes and default visibility

| Class | Examples | Who can ever read it |
|---|---|---|
| Personal (private, always) | Moments, journeys, track points, check-ins, destinations/wishlist, expeditions, routes, notes, settings, personal media | **Owner only.** There is no sharing path. To share, the user creates a separate Story (ADR 0006). |
| Profile basics | handle, display name, avatar | Authenticated users, except where a block exists either way |
| Social graph | friendships | The two parties |
| Friend groups | group names and members | Owner only |
| Live location | current position | Audience of an **active, unexpired** session who are accepted, unblocked friends |
| Stories | content, media, location label | Author plus the resolved audience, until expiry |
| Reactions / replies | | Author of the story plus the sender |

## 2. Core predicates (`private` schema, `SECURITY DEFINER`, `search_path = ''`)

```sql
private.is_blocked(a uuid, b uuid) returns bool
  -- true if a row exists in blocks in either direction

private.are_friends(a uuid, b uuid) returns bool
  -- accepted friendship and not is_blocked(a,b)

private.in_audience(viewer uuid, owner uuid, kind audience_kind, audience_table, parent_id uuid) returns bool
  -- all_friends : are_friends(viewer, owner)
  -- individuals : row with member_id = viewer AND are_friends
  -- groups      : viewer ∈ friend_group_members of a listed group (owned by owner) AND are_friends

private.can_view_live_location(viewer uuid, owner uuid) returns bool
  -- viewer <> owner
  -- AND active session s for owner: stopped_at is null AND (expires_at is null OR expires_at > now())
  -- AND in_audience(viewer, owner, s.audience, location_sharing_audience, s.id)

private.can_view_story(viewer uuid, story_id uuid) returns bool
  -- author = viewer
  -- OR (deleted_at is null AND expires_at > now() AND in_audience(...))
```

Every check is evaluated **at read time**, so revocation is immediate. This covers:

- unfriending
- blocking
- removing someone from a group
- stopping sharing
- expiry

## 3. Threats and mitigations

| # | Threat | Mitigation |
|---|---|---|
| T1 | A friend queries `moments`, `journeys`, `destinations` etc. directly through the API | Owner-only RLS. No cross-user functions exist for personal domains. Covered by pgTAP tests. |
| T2 | A friend reconstructs someone's movement history from live sharing | Only one current row is stored, overwritten, with no history table. Approximate mode snaps coordinates **before storage**. *Residual risk: a viewer's own client could log what it sees. This is disclosed in the UI.* |
| T3 | An old location is shown as current | Server `recorded_at` is always returned. The client freshness rules come from `packages/domain`. Expired rows are deleted by cron and hidden by the predicate even before cron runs. |
| T4 | Trilateration via `nearby_friends` | Only friends who already share with the caller are included, both parties must opt in to nearby discovery, distances are bucketed, and calls are rate-limited (e.g. 30/hour). |
| T5 | A blocked user keeps access | The block trigger removes the friendship, group memberships and the viewer's live-location visibility. `is_blocked` is part of every predicate. Profile search hides blocked users both ways. |
| T6 | Story media is fetched by URL after expiry or revocation | Private buckets, a storage RLS policy calling `can_view_story`, signed URLs valid for 10 minutes or less, and cron deletion of objects. |
| T7 | Location leaks via photo EXIF | An Edge Function re-encodes story media and strips EXIF/GPS **before** the media's `status = ready`. Viewers can only fetch `ready` media. Personal media keeps EXIF, because it stays owner-only. |
| T8 | Location leaks via notifications or push payloads | Push payloads carry only ids and generic text. Coordinates and fine place names are banned from `notifications.payload` by a check constraint and tests. |
| T9 | Automatic tracking publishes something | The social pipeline has no code path from the tracker. Detected journeys stay local in `pending_review` and queue nothing until kept (ADR 0017). Tested by a unit test plus a DB test that `journeys` never feed social tables. |
| T10 | A stolen or lost phone | SQLCipher-encrypted DB with its key in Keystore/Keychain. An optional app lock (biometric) is proposed for Phase 1. Remote sign-out revokes refresh tokens. |
| T11 | Token theft | Refresh tokens are stored in SecureStore only, short JWT lifetimes, and no service-role key ever reaches the client. |
| T12 | Abuse: friend-request spam, report flooding | Per-user rate counters in `private.rate_limits`, plus the `friend_requests_from` setting. |
| T13 | Integration over-sharing | Linking grants no scopes. Each scope is explicit and revocable, and every exchange is audit-logged (ADR 0011). |
| T14 | Error telemetry leaks location | The Sentry `beforeSend` hook scrubs coordinate-like values. Breadcrumbs never contain location payloads. |

## 4. Independence of personal tracking and social sharing

| | Personal tracking | Live sharing |
|---|---|---|
| Toggle | Settings → Tracking (`off` / `active_journey` / `automatic`) | Social → Share location (off by default) |
| Background task | `wandering.personal-tracking` | `wandering.live-share` |
| Storage | Local SQLite → `journey_track_points` (owner-only) | `live_locations` (one row) |
| Indicator | "Recording journey" pill (terracotta) | "Sharing location" pill on the Atlas and Social maps; a green dot on the profile photo elsewhere |

Stopping or failing one has no effect on the other.

## 4d. Profile photo

- One file per person (`avatars/{user_id}/avatar.jpg`), processed like every photo.
- It is visible exactly when the profile is: signed-in people only, never to someone blocked in either direction, and not while account deletion is pending.
- The phone keeps no copy. The file is removed with the account.

## 4c. Photos

- Re-encoded on the phone (largest side 2048 px), which drops EXIF including GPS. The bytes are then checked for EXIF, XMP and IPTC blocks, and a photo that still has any is refused.
- Stored in the owner's folder of a private bucket. No one else can read, list or add to it. Other devices of the owner use signed links valid for 10 minutes.
- Deleting a photo, its Moment, or the account removes the files (within about 15 minutes, by `media-cleanup`).
- The app asks for camera access only when "Take a photo" is tapped. It requests no microphone or broad storage permission on Android.

## 4e. Tickets and bookings (ADR 0018)

- Bookings (times, references, prices) live inside the owner-only expedition record.
- Ticket files are stored in the owner's folder of the private `private-documents` bucket. No one else can read, list or add to it. Other devices of the owner fetch them once through signed links valid for 10 minutes, then keep them in the app's private folder.
- A photo or screenshot of a ticket is re-encoded like every photo (no EXIF or GPS). A PDF is kept as issued, after checking it really is a PDF, up to 10 MB.
- Opening a ticket hands the file to a viewer the person picks through the system share sheet; nothing is sent anywhere else.
- Deleting a ticket, its booking, its expedition or the account removes the files (within about 15 minutes, by `media-cleanup`). Files are picked through the system document picker, so no storage permission is requested.

### Reading a ticket (ADR 0020)

- "Read a PDF ticket" sends that one PDF to Wandering's own `ticket-text` function, signed in. It returns the text printed in the PDF and keeps nothing: no file, no text, no log. No outside company sees it.
- The flights, times, reference and price are found on the phone from that text. Photos and screenshots are never sent for reading.
- To draw a booking on the expedition's map, flights are placed with a built-in airport table, on the phone. Other bookings' From and To text is looked up once, when saved, through the place search proxy (§4b): only that text and no position are sent. The points are stored inside the owner-only booking.

## 4f. Celestial Atlas birth details (in development; proposal in `docs/proposals/CELESTIAL_ATLAS.md`)

- Birth date, time and place are treated as sensitive: together with a name they can help someone
  guess security answers.
- **On the phone by default**: in the local `birth_charts` table (SQLCipher), never in the outbox,
  never synced. "Delete my birth details" removes the row for good (no tombstone). "Remove my data from
  this phone" removes it with everything else.
- **Optional private backup**: only when the owner switches on "Back up privately" does the app write
  one row to `public.birth_charts`, readable and writable by the owner only. Friends, other users and
  anon can't read it or tell that it exists (pgTAP 025). Switching the backup off, or deleting the birth
  details, deletes the row. Deleting the account deletes it (cascade). It is included in the export.
- **All astronomy runs on the phone.** Lines, readings and comparisons are never sent anywhere. A
  birthplace search sends only the typed text, with no map position and no date (§4b).
- What syncs is only what the owner saves from a reading: a place (with a `celestial` tag and the
  intention words) or a Moment. These are ordinary owner-only rows.
- Interpretations come with a disclaimer that astrocartography is reflective, not scientific.

### Ask the atlas (members)

- A question about one place is sent to Wandering's `ask-atlas` function with only the facts the
  phone worked out for that place: lines within 500 km (planet, angle, band, rounded distance), up to
  five nearby crossings, the themes, and whether the birth time is exact or a window.
- Never sent: the birth date, time, place or offset, or the whole chart (the function refuses any
  other field). Sending all 40 lines would let someone work back to the birth moment, so it is
  deliberately limited to one place.
- The function checks membership and a daily limit (20) through `note_atlas_question`, which records
  only who asked and when (`private.atlas_questions`, rows kept two days). It then asks Claude
  (Anthropic's API) for the answer. The question, facts and answer are not stored or logged by
  Wandering. Anthropic is a processor for this, under its commercial API terms.
- An answer is kept only if the member taps "Keep as a Moment": an ordinary owner-only Moment.
- **Ask your map** (29 Nov 2026): one question across the member's own places (atlas and expedition
  stops) and any place they add to that question with search without saving it, at most 30. For each place the phone sends its name, which lines are near as a band only
  (strong, noticeable, subtle; no kilometres), nearby crossings without distances, and the themes.
  Exact distances to many named places could be worked back to the lines and so the birth moment,
  so the function refuses any distance, coordinate or other field for these questions. Place
  names are the member's own data, sent only when they ask, and not stored. Same membership check,
  daily limit and no-storage rule as above.
- **Places around the world** (on by default, the owner's decision of 30 Nov 2026): Ask your map
  also checks a built-in list of about 140 well-known places worldwide and sends, by name, up to 60
  that have one of the member's lines within 250 km, with the same band-only facts, so "where in
  the world…" questions can be answered. An **Only my places** switch (remembered on the device)
  leaves them out. This shows more of the pattern of their lines than a handful of places (enough to
  estimate the chart roughly), and the screen says so plainly; birth date, time, place and
  coordinates are still never sent, and nothing is stored.

### Memberships (`entitlements`)

- People can read their own entitlement rows; only the server grants or revokes them (a tester grant by
  hand, a Ko-fi payment, a gift code, or later a verified Google Play purchase). Included in the export;
  deleted with the account (pgTAP 026).
- **Ko-fi** (monthly membership): the `kofi-webhook` function accepts only calls carrying Ko-fi's
  verification token. It records membership payments in `private.kofi_payments` (email, amount,
  currency, tier, date, transaction id; never card details) and gives the account with the same email
  access until 35 days after the payment. Payment rows are deleted after 400 days. Someone who paid
  with another email claims it with the transaction id from their receipt (wrong guesses are limited to
  10 a day). Ko-fi can't say when a membership ends, so access simply lapses when payments stop.
- **Gift codes**: made only by Cassidy's script with the service key; only a SHA-256 hash of each code
  is stored. Single-use by default, with a redeem-by date; wrong codes are limited to 10 a day per
  person (pgTAP 027).

## 4g. The laptop version (ADR 0023)

In the web build, a signed-in person's data is downloaded into a database held in memory in the
browser tab and is never written to the computer: closing the tab or signing out discards it. Every
change goes to the server through the normal sync, under the same RLS as the phone. The browser asks
before closing a tab that still has changes waiting to go up.

## 4b. Place search

Place search goes through Wandering's `geocode` Edge Function, never straight from the phone to a provider (ADR 0004):

- the provider sees Wandering's server, not the person;
- searches send only the text and a position rounded to about 10 km;
- the search text is not stored;
- rate-limit records hold only a user id, an action name and a time, are kept for one day, and are deleted with the account.

## 4f. The web app (ADR 0024)

- Browsers cannot encrypt local data with a key the page can't read, so the web app keeps personal
  data **only in memory** in the open tab. It downloads it after sign-in and throws it away when the
  tab closes or the person signs out. Nothing personal is written to browser storage; only the
  sign-in session is kept (in the site's localStorage), as on any website.
- Photos are re-encoded in the browser (canvas → new JPEG) and checked for EXIF, XMP and IPTC as on
  Android; a photo waiting to upload exists only in the tab's memory.
- The service worker caches only the site's own build files, never data, photos or signed links.
- Location is asked for by the browser, only on tap, and works only over HTTPS. Background location
  does not exist on the web, so screen-off recording, automatic journeys and screen-off sharing
  are Android-only.

## 5. User rights

- **Export v1 (Phase 1, built):** `export_my_data()` returns every row the user owns as one JSON document: profile, settings, places, friend ids, blocks and activity log. It runs as the user, with an explicit owner filter on top of RLS, and is handed straight to the device. Nothing is stored on the server.
- **Full export (Phase 2+):** an Edge Function produces a ZIP containing:
  - JSON of every owned row
  - GPX per journey
  - GeoJSON for destinations and routes
  - all owned media

  It is delivered through a signed URL that lasts 24 hours.
- **Deletion (Phase 1, built):** there is a 7-day grace period, during which the user can cancel. The profile is hidden from everyone as soon as deletion is requested. After that:
  - all rows cascade-delete
  - storage objects are removed
  - integrations are revoked
  - audit rows are anonymised
- Everything is behind confirmation screens that say plainly what will happen.

## 6. Required privacy tests (pgTAP, Phase 1+, run in CI)

For users **A** (owner), **B** (friend), **C** (stranger), **D** (blocked by A):

1. B, C and D cannot select, update or delete A's moments, journeys, track points, destinations, expeditions, routes, check-ins, settings, friend groups or personal media objects.
2. B cannot read A's live location when:
   - A has no active session
   - the session has expired
   - the session was stopped
   - B is not in the audience
   - B was removed from the audience group
   - B was unfriended
   - B is blocked
3. B can read A's live location only while all conditions in `can_view_live_location` hold. The coordinates are snapped when precision is approximate.
4. Stories: B sees a story only when B is in the audience and the story is unexpired. C never sees it, and D never sees it.
5. Story-media objects follow the story rules. Personal-media objects are never readable by others.
6. `source_moment_id` is never returned to viewers.
7. `nearby_friends` returns only bucketed distances for eligible friends, and is rate-limited.
8. Notifications contain no coordinates.
9. After A blocks D: no friendship remains, no group membership remains, and no access path exists.
10. Account deletion removes every row owned by A. Export contains every row owned by A and nothing owned by anyone else.
11. (Celestial Atlas) B, C and anon cannot read, change or delete A's birth-details backup, and A can't
    write one for anyone else (pgTAP 025).
12. (Celestial Atlas) Nobody can grant themselves an entitlement or read the question log, and only
    members within the daily limit can ask the atlas (pgTAP 026).
13. (Celestial Atlas) Only the server records Ko-fi payments or makes gift codes; payments unlock only
    the matching email or a correct transaction-id claim; codes are hashed, single-use and expire
    (pgTAP 027).
