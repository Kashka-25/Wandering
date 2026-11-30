# Celestial Atlas: audit, research and proposed design

*Proposal, 20 November 2026; decisions recorded the same day (§9). Stages A–E, G and H are built and tested. In F, the entitlements are built; billing waits on decision 2. It answers Stages 1–3 of the Celestial Atlas
brief: what Wandering already has, how the astronomy should be calculated, what the licences allow, and
how the feature fits in. It becomes an ADR (the next free number) when the first code merges.*

## 1. The short version

- **A self-contained feature.** It is a new package, `packages/celestial`, and a `features/celestial`
  folder in the app. Nothing that already works gets rewritten. It plugs into the map, places, Moments and
  expeditions through small, named hooks.
- **Real astronomy, on the phone.** Planet positions come from **Astronomy Engine** (MIT licence; it
  works offline and is pure TypeScript). It is checked against NASA JPL Horizons. No positions are invented
  or hard-coded. Each chart is worked out the same way every time, and it is fast: 40 lines take well under
  a second.
- **The birth time matters most.** Being four minutes out on the birth time moves every line by 1° of
  longitude (about 110 km). That is 100 times more than the ephemeris error. So most of the design effort
  goes into getting the time and time zone right, and into being honest when the time is uncertain.
- **Birth details are private and stay on the device by default.** They are kept in the encrypted local
  database. Backing them up is your choice, and the backup is owner-only.
- **Premium means Google Play Billing.** Wandering has no payment system yet. Play requires its own
  billing for digital features. Access is recorded in an `entitlements` table that only the server can
  write. Beta testers can be given free access by hand.
- **No numeric scores, plus a clear disclaimer.** Astrocartography is a reflective, symbolic practice, not
  science, and the app says so in plain words.

## 2. Audit of Wandering today (Stage 1)

Main is at `a265953` (PR #13, bookings). `feat/immersive-atlas` (ADRs 0019–0021) is not merged yet. It
changes the map screens this feature will use, so **Celestial Atlas should start after that branch
merges**.

| Area | What exists | What Celestial Atlas reuses |
|---|---|---|
| App shell | Expo SDK 58, RN 0.88.1, Expo Router, tabs: Atlas, Plan, Compass, Journal, Social | No new tab; see §6 |
| Map | MapLibre RN 11.5 (phone) and maplibre-gl 6.16 (web demo); GeoJSON sources with line layers in `features/map/routeLines.ts`; the `LayersCard` toggles (immersive branch) | The same source and layer pattern for 40 lines; the planets as extra rows in the layers card |
| Geometry | `packages/geo`: haversine, great-circle paths, path bounds, simplify | Distance from a place to a line, and the line paths themselves |
| Place search | `geocode` Edge Function (Photon, no identity sent) | Finding the birthplace; finding places to compare |
| Local data | SQLCipher, versioned migrations (schema v9+), outbox sync, owner-only RLS tables with pgTAP tests | One new local table for birth charts; an optional synced copy |
| Places, Moments, expeditions | Destinations with statuses, Moments, expeditions with bookings and a planning trail | Saved celestial places = destinations; reflections = Moments; an expedition card |
| Design | `packages/design-tokens` ("Modern Explorer": parchment, ink, brass/gold), contrast tests | Ten planet colours added as tokens, checked for contrast on both map styles |
| Privacy | PRIVACY_MODEL, export and deletion, Data safety draft | Birth data added to export, deletion, policy and Data safety |
| Payments | **None.** No billing library, no entitlements, no paywall | Built new (§7) |
| Web demo | The real app running on in-memory sql.js with Rowan Avery's data | Works unchanged, because the engine is pure TypeScript; Rowan gets a fictional birth chart |

Nothing in the audit stops this feature. The only new native dependency is the billing library (§7).

## 3. Calculation approach (Stage 2)

### 3.1 What a line is

For each of the ten bodies (Sun, Moon, Mercury, Venus, Mars, Jupiter, Saturn, Uranus, Neptune, Pluto) at
the birth moment, the engine works out:

- its **apparent geocentric right ascension α and declination δ**, of date: corrected for light-time,
  aberration, precession and nutation;
- the **Greenwich apparent sidereal time** (GAST) at that moment.

Each line marks the places on Earth where, at that moment, the body sat exactly on one of the four
angles. This is the standard *in mundo* method that astrocartography uses:

| Line | Where the body was… | Longitude (east positive) |
|---|---|---|
| **MC** | on the upper meridian (overhead) | λ = α − GAST, at every latitude |
| **IC** | on the lower meridian | λ = α − GAST + 180° |
| **AC** | rising on the eastern horizon | λ = α − GAST − H₀(φ) |
| **DC** | setting on the western horizon | λ = α − GAST + H₀(φ) |

Here cos H₀ = −tan φ · tan δ. MC and IC are straight north–south lines. AC and DC curve, and they exist
only where |φ| < 90° − |δ|. Beyond that latitude the body never rises or sets that day, so the curves stop
short of the poles. They stop exactly where the maths says, not at a fixed cut-off.

Conventions, written down so the results can be repeated and tested:

- The horizon is the **geometric horizon** (altitude 0°). No refraction is added, which is the
  astrocartography convention. A test pins this so it can't drift.
- Positions are **geocentric**, including the Moon. Topocentric Moon parallax (up to about 1°) is a
  possible later option, clearly labelled.
- Angles are computed in double precision and normalised to −180…180°.

### 3.2 Ephemeris choice

| | **Astronomy Engine** 2.1.19 | Swiss Ephemeris (`swisseph` and others) | Hand-written VSOP87 / Meeus |
|---|---|---|---|
| Licence | **MIT**: free to use in a paid app | **AGPL-3.0** or a paid commercial licence (Astrodienst) | Our own |
| Accuracy | About ±1 arcminute for planets; Moon better than 1′ (its stated aim) | Sub-arcsecond | Depends on effort |
| Runs offline on the phone | Yes, pure TypeScript, about 300 KB | Native C plus data files; no maintained RN binding | Yes |
| Web demo | Works | Would need WASM | Works |
| Upkeep | Stable; last release Dec 2023, the maths doesn't age | Active | All on us |

**Recommendation: Astronomy Engine.** An arcminute of right ascension moves an MC line by about 1.8 km at
the equator. That is far below anything a map can show at country scale, and far below the error from a
birth time rounded to the nearest five minutes (about 140 km). Swiss Ephemeris is more precise than this
feature can use. Its AGPL licence would mean publishing Wandering's source code, or buying a commercial
licence. Asteroids, nodes or parans in a later version may need it. The engine sits behind one interface
(`Ephemeris.position(body, utc)`), so it can be swapped then without touching anything else.

Valid range: the engine is checked for births from **1800 to 2100**. Dates outside that range are refused
with a clear message, rather than giving a quietly worse answer.

### 3.3 Turning a birth time into UTC

This is where most real-world errors happen, so the flow is careful and shows its working:

1. **Birthplace**: searched through the existing `geocode` proxy, which gives a name, latitude and longitude.
2. **Time zone**: `@photostructure/tz-lookup` (CC0, offline, updated Nov 2026) turns latitude and longitude
   into an IANA zone (e.g. `Australia/Sydney`).
3. **Offset on that date**: worked out from IANA history, so it includes DST and past changes such as the
   UK's British Double Summer Time in 1941–45, Queensland's single DST summer in 1971–72, and Nepal's
   +5:30 → +5:45 in 1986.
   - Hermes `Intl` reads the phone's own zone data, which differs between Android versions. So the
     resolver bundles its own trimmed copy of the tz database (built at compile time, about 100 KB).
     The answer is then the same on every phone and in the web demo.
4. **Shown, never hidden**: "Born 3:20 pm local time, AEDT (UTC+11:00, daylight saving) → 04:20 UTC". A
   **"The offset was different"** control lets someone override it. That covers wartime time, places
   that kept local mean time, and family records known to use another clock.
5. **Edge cases handled explicitly**:
   - *Repeated hour* (clocks went back): the app asks "first or second 2:30?".
   - *Skipped hour* (clocks went forward): the app explains the time didn't exist and asks to check it.
   - *Before standard time*: before about 1880–1920, depending on the country, IANA gives local mean time,
     which the app shows as "Local mean time (UTC+10:04:52)".

### 3.4 Unknown or approximate birth time

The Earth turns 360° a day, so **without a birth time, MC/IC and AC/DC lines can be anywhere**. Drawing
noon-chart lines as if they were real would be misleading. The design has three levels, chosen when
someone enters their details:

| Time known as | What the map shows |
|---|---|
| **Exact** (birth certificate, to the minute) | Thin, crisp lines |
| **Approximate** ("around 9 am", or a window such as 6–9 am) | Each line drawn as a **soft band** covering the whole window (3 hours = 45° of longitude), the centre line faint. Reports speak in "possibly" terms |
| **Unknown** | **No angular lines.** A gentle explanation, and an invitation to add a time window later. Reports that don't depend on the time can still be shown |

Accuracy is a field stored with the chart, so the UI can never lose track of it.

### 3.5 Distance from a place to a line

- **MC/IC** (meridians): the exact great-circle distance from a point to a meridian,
  d = R · asin(|sin Δλ| · cos φ).
- **AC/DC** (curves): sampled every 0.25° of latitude near the place, then the minimum cross-track distance
  to each segment on the sphere (built on `packages/geo`). The error is well under 1 km.
- The bands from the brief, with gentle words instead of scores: **Strong** 0–100 km, **Noticeable**
  100–250 km, **Subtle** 250–500 km, **Distant** 500 km and more.
- **Crossings** (two lines meeting): found by intersecting the line paths, then listed in location
  reports. Parans (latitude crossings) are a later version.

## 4. Product architecture (Stage 3)

### 4.1 Code layout

```
packages/celestial/              pure TypeScript, no React, tested with vitest
  src/ephemeris.ts               the Ephemeris interface + the Astronomy Engine adapter
  src/birthTime.ts               local time + place → UTC, with the offset explained
  src/tzdata.generated.ts        trimmed IANA history (built by scripts/build-tzdata.mjs)
  src/lines.ts                   40 lines: MC/IC/AC/DC paths, polar cut-offs, antimeridian splits
  src/proximity.ts               distance to each line, bands, crossings
  src/report.ts                  location report: nearby lines in order, themes, crossings
  src/compare.ts                 compares places by theme (no scores)
  src/interpretations/           40 texts + theme tags (en), with a version number
  src/__fixtures__/              JPL Horizons and reference-chart fixtures
apps/mobile/src/features/celestial/
  BirthDetailsScreen, CelestialLayer (map), PlanetLegendCard, LocationReportSheet,
  ComparePlaces, CelestialConnectionCard (expeditions), Paywall, useEntitlement
apps/mobile/src/app/celestial/   routes: index (intro), birth, report/[lat],[lng], compare
```

### 4.2 Data model

**On the phone (SQLCipher, new migration):**

```
birth_charts
  id, owner_id, label ("Me")
  local_date (YYYY-MM-DD), local_time (HH:MM, null when unknown)
  time_accuracy ('exact' | 'window' | 'unknown'), window_start, window_end
  place_name, lat, lng
  tz_name, utc_offset_seconds, offset_overridden (bool), utc_instant
  engine_version, created_at, updated_at, deleted_at
```

- Lines are **not stored**. They are recalculated from the chart, which is quick and always matches the
  engine version. Because of `engine_version`, a future engine change can be noticed and explained.
- Saved celestial places are **ordinary destinations** with a `celestial_note` link (chart id, planet,
  angle, distance band at the time of saving). Then they show up in the Atlas, Plan and Journal as usual.
- Reflections are **Moments** with an optional `celestial` tag.

**On the server (only if birth-chart backup is chosen, §9.3):** a `birth_charts` table with the same
columns, owner-only RLS (select, insert, update and delete only where `owner_id = auth.uid()`), included
in export and account deletion, with a pgTAP suite to prove nobody else can read it. Friends never see it.

**Entitlements (server):** see §7.

### 4.3 Map

- One GeoJSON source, `celestial-lines`. Each feature carries `planet`, `angle` and `accuracy`.
  - Lines are split where they cross the antimeridian, so they never streak across the map.
  - The approximate-time bands are polygons in a second source.
- Line styles follow convention, so people who know astrocartography can read the map:
  - MC: solid and strongest.
  - IC: solid and thinner.
  - AC: long dash.
  - DC: short dash.
  - Labels ("♀ AC") sit along the line via a symbol layer.
- **Planet colours** become design tokens (Sun gold, Moon silver, Mercury …, Pluto plum). Each one is
  checked for contrast on both map styles by the existing contrast test. Colour is never the only cue:
  each line also has a glyph and a dash pattern, for colour-blind users.
- **Legend and toggles**: a "Celestial" section in the layers card. Each planet can be shown or hidden,
  each angle can be shown or hidden, and there are quick presets (e.g. "Love & connection: Venus, Moon").
  Choices are remembered per device.
- **Tapping the map** anywhere opens a location report for that spot.

### 4.4 Interpretations, reports and comparisons

- **40 interpretations** (10 planets × 4 angles). Each has a short summary, a longer reflective text,
  the themes it touches (e.g. *home, creativity, relationships, career, rest, challenge*) and a "gentle
  invitation" (a reflective prompt, not advice).
  - The tone is nuanced and non-fatalistic: no line is "bad". Saturn and Pluto lines are framed as depth
    and growth.
  - Texts are original. Astrocartography authors' interpretations are copyright, so none are copied or
    closely paraphrased.
- **Location report**: lines within 500 km, ordered by distance, each with its band and summary; any
  crossings nearby; the themes the place leans towards. It is framed as "what this place may bring up for
  you", and it always carries the disclaimer.
- **Compare places**: two to four places side by side, by theme (e.g. *Lisbon leans to creativity and
  connection; Kyoto to rest and reflection*). It lists which lines touch each place. **No numbers,
  rankings or "best place" verdicts**, as the brief asks.
- **Disclaimer** (on first use, in every report, and in the policy): *"Astrocartography is a symbolic and
  reflective practice, not a science. Use it for inspiration and self-reflection, not for decisions about
  health, money, safety or relationships."*

### 4.5 Fitting into travel (§6 places it in the app)

- **Atlas**: the Celestial layer is off until chosen in the layers card.
- **Place screen**: a small "Celestial connection" row when a line passes within 500 km. One tap opens the
  report.
- **Expedition**: a "Your celestial connection" card listing the lines near the expedition's places. It
  is optional, and can be hidden for each expedition.
- **Save from a report**: "Save to my places" (a destination with the link) and "Write a reflection" (a
  Moment).
- **Profile**: "Birth details" under Privacy & data. View, change, back up or delete them.

## 5. Accuracy and testing

| What | How it is checked | Tolerance |
|---|---|---|
| Planet α, δ | Fixtures from **JPL Horizons** (apparent, geocentric, of date) for all 10 bodies at about 12 dates from 1850 to 2090 | ≤ 1.5′ (Moon ≤ 1′) |
| Sidereal time | IAU 2006 GAST values from the USNO/IERS formula at fixed instants | ≤ 0.1 s |
| Line longitudes | Lines computed independently from the Horizons positions with the same formulas, plus 3 published reference charts (values taken as facts, not code) | MC/IC ≤ 0.05°; AC/DC ≤ 0.1° below 60° latitude |
| Polar cut-offs | High-δ Moon charts; checked that curves end at 90° − |δ| | exact |
| Antimeridian | Charts with lines crossing 180° | no segment longer than 180° |
| Time zones | London 1941 (BDST, UTC+2), Sydney DST change-overs (repeated and skipped hours), Brisbane 1971–72, Kolkata +5:30, Kathmandu before and after 1986, a pre-1900 local mean time case, the US 2007 DST rule change | exact offset |
| Proximity | Known distances to meridians; curve sampling compared with dense brute force | ≤ 1 km |
| Privacy | pgTAP: another user, a friend and anon can't read, write or tell if a birth chart exists; entitlements writable only by the service role | pass |
| App flows | Jest screen tests: entering details, the unknown-time path, toggles, report, save to places, paywall locked and unlocked | pass |

All fixtures are stored in the repo with their sources, so anyone can re-check them.

## 6. Where it lives in the app

**No new tab** (five is already a full bar). The entry points are:

1. a **"Celestial Atlas" card** on the Compass/landing screen, which opens an intro, then birth details,
   then the map;
2. the **Celestial section of the Atlas layers card**;
3. **Profile → Birth details**.

Before purchase, all three lead to a preview: one sample chart for Rowan Avery and the full explanation,
so people can see what they would get.

## 7. Premium entitlement

Google Play's Payments policy requires **Google Play Billing** for digital features unlocked inside an
Android app. The building blocks are:

| Piece | Proposal |
|---|---|
| Client library | **RevenueCat** (`react-native-purchases` 11, MIT SDK, hosted service; check their current free tier before signing up) **or** `react-native-iap` 17 (MIT, no third party), with our own verifying Edge Function. RevenueCat is less work and handles renewals and refunds. `react-native-iap` keeps everything in-house. See §9.2 |
| Server truth | New table `entitlements (user_id, product, source ['play','tester','promo'], purchase_token_hash, granted_at, expires_at, revoked_at)`. RLS lets a user **read** their own rows. **Only the service role writes**: the RevenueCat webhook or the `verify-purchase` function (Google Play Developer API) |
| Unlock in the app | `useEntitlement('celestial_atlas')` reads the table and caches the result on the device (encrypted), so it works offline |
| Beta testers | `select public.grant_entitlement('<user id>', 'celestial_atlas', 'tester')`, service role only. No payment needed for friends |
| Bypass risk | The calculations run on the phone, so a determined person could unlock the screens. That is acceptable for this feature. The server stays the record of who paid |
| Store set-up | Needs the Play developer account, a merchant profile and the final app name (still open), so billing can be built and tested with Play's test cards before launch |

Pricing (§9.1) decides whether the product is a one-off **in-app product** or a **subscription**.

## 8. Privacy

- **Birth date + birthplace + name** can help someone guess security answers and steal an identity. They
  are treated as **sensitive personal information**:
  - stored on the device by default (SQLCipher);
  - kept out of logs and analytics, and never sent to the geocoder together with the date;
  - never shared with friends;
  - never used for anything other than drawing the chart.
- Backup (if chosen) is owner-only, covered by RLS, pgTAP-tested, and removed by "Delete my account" and
  by "Delete birth details".
- Updates needed when it ships: `PRIVACY_MODEL.md`, the privacy policy (new row: "Birth date, time and
  place, if you add them"), `DATA_SAFETY.md` (Personal info → Other info: collected, optional, App
  functionality; **plus Financial info → Purchase history** once billing is added).
- **Naming**: "Astro\*Carto\*Graphy" is a trademark of its originator's estate. Wandering uses
  "astrocartography" (generic) and "Celestial Atlas" only.

## 9. Decisions (Cassidy, 20 November 2026)

1. **Price model: a subscription.** Members keep their chart, the map and reports, and can **ask the atlas
   questions** about places (§9.1). The ongoing cost of answering questions is what the subscription pays for.
2. **Payments: still open.** RevenueCat was explained, and Cassidy asked about using the donation tool
   from The Art of Free Flow. Play's rules allow only Google Play Billing for unlocking features in an
   Android app, so a donation link can't unlock the subscription. It could still sit beside it as a "support
   the maker" link where Play's donation rules allow. To be settled before Stage F.
3. **Birth details: kept on the phone by default**, with a "Back up privately" switch.
4. **Birth time matters.** A time is asked for, with a clear reason. An approximate window is accepted and
   drawn as bands. With no time at all, no angular lines are drawn (§3.4).
5. **Interpretations: Claude drafts all 40.** Cassidy may send them to an astrologer to review before
   release.
6. **All 40 lines, with a Simple view.** A switch at the top of the legend changes between **Simple** (Sun,
   Moon, Venus, Mars and Jupiter on all four angles: 20 lines, the default for a first chart) and **All
   40**. Single planets can still be turned on or off in either view.
7. **Build now, release later.** The feature is built now, behind a switch that is off in release builds,
   and launched once the rest of the app is in a really good place.

### 9.1 Ask the atlas (new, from decision 1)

Members can ask things like *"What might Lisbon bring up for me?"* or *"Where is good for a creative
retreat in Europe?"*. The design:

- The **phone** works out the facts first: which lines pass near the place, at what distance and with
  which themes, using the same engine as the reports.
- Only those facts and the question go to a new `ask-atlas` Edge Function, which asks a language model
  (Claude, through Anthropic's API) to answer in Wandering's voice.
  - **The birth date, time and place are never sent.** The function checks the subscription first.
- The answers follow the same rules as everything else: reflective, never fatalistic, no scores, and the
  disclaimer every time.
- Questions and answers are kept only on the phone, unless saved as a Moment.
- Anthropic becomes a processor named in the privacy policy, and the policy line "we don't use your data
  to train AI" still holds.

## 10. Implementation plan (after the decisions)

Each stage ends with `npm run check` green and a PR.

| Stage | What | Depends on |
|---|---|---|
| **A. Engine** ✓ | `packages/celestial`: ephemeris adapter, birth-time resolver with bundled tz data, 40 lines, proximity, crossings; Horizons and time zone fixtures | Nothing |
| **B. Birth details** ✓ | Screen with place search, date and time pickers, accuracy levels, offset explanation and override; local table and migration | A |
| **C. Map** ✓ | Celestial layer, approximate-time bands, legend and toggles in the layers card, planet tokens with contrast tests, web demo chart for Rowan | A, B, immersive branch merged |
| **D. Meaning** ✓ | 40 interpretations, location report, compare places, disclaimer | A; texts approved (§9.5) |
| **E. Travel** ✓ | Place-screen row, expedition card, save to places, reflection Moments | C, D |
| **F. Premium** (entitlements ✓; billing waits on decision 2) | Entitlements table + RLS + pgTAP, billing library, verification, paywall, tester grants | Decisions 9.1–9.2; Play account |
| **H. Ask the atlas** ✓ | `ask-atlas` Edge Function, question screen, facts-only prompt, rate limits, tests | D, F |
| **G. Privacy and release** ✓ (backup and documents; store text at launch) | Optional backup table + pgTAP, export and deletion, policy, Data safety, store listing text | B, F |

Rough size: A and B are the careful core (about a third of the work). C–E are mostly UI on top of
patterns that already exist. F depends on the Play Console set-up more than on code.

## 11. Stage A notes (20 November 2026)

- `packages/celestial` holds the engine: `computeChart`, `resolveBirthTime`, `linesNear`, `findCrossings`
  and `LINE_VIEWS` (Simple and All 40). 174 tests.
- Every one of the 90 positions (10 bodies × 9 dates, 1850–2095) is within 1.5′ of NASA JPL Horizons, and
  every line is within 0.05° (MC/IC) or 0.1° (AC/DC) of the same line drawn from NASA's positions.
- Sidereal time differs from Horizons by up to 0.4 s. That is UT1 − UTC, which Horizons applies and the
  engine doesn't, and it moves a line by about 0.2 km. The phone has no live UT1 data, so this is
  accepted and written down.
- The time-zone tests caught a real case: **Queensland had daylight saving in 1989–92** (a trial), as well
  as in 1971–72. That's exactly why the history is bundled instead of guessed.
- The time zone history is IANA 2026f, bundled with the app as a 715 KB source file
  (`scripts/build-tzdata.mjs`). Each zone is unpacked only when it is first needed.
- Re-fetch the NASA fixtures with `node scripts/fetch-horizons-fixtures.mjs`.

## 12. Stage B notes (20 November 2026)

- **Profile → Celestial Atlas → Birth details** (`/celestial/birth`). It shows in development builds, or
  when a build sets `EXPO_PUBLIC_CELESTIAL=1`, and is hidden in release builds for friends (decision 7).
- The birthplace comes from the existing place search, with no map position sent. The date uses the
  calendar with a new year chooser (tap the month), and future dates can't be picked. The time can be set
  to any minute.
- Three time levels: exact, a window (earliest and latest), or not known yet (saved with no time, offset
  or UTC moment).
- The screen shows its working, e.g. "14:07 local time (WEST, UTC+01:00) is 13:07 UTC on Sunday 15 July
  1990":
  - a repeated hour asks "the first or the second 02:30?";
  - a skipped hour is refused, with an explanation;
  - local mean time is named;
  - "The offset was different" accepts a typed offset such as `+10:00`.
- The details are kept in the local `birth_charts` table (schema v12). Nothing is queued for sync: tests
  check that the outbox stays empty and that no request mentions the birth date. "Delete my birth
  details" removes the row for good. The "Back up privately" switch comes with Stage G.
- The schema version follows `feat/immersive-atlas` (v11), so this branch is built on top of it
  (PR #14).

## 13. Stage C notes (20 November 2026)

- **The Atlas draws your lines.** In "What the map shows" there is a new Celestial Atlas section:
  - **Off / Simple / All 40.** Simple, the default, shows the Sun, Moon, Venus, Mars and Jupiter
    (20 lines).
  - Each planet can be switched on and off.
  - A key explains the angles: MC solid, IC thin, AC long dash, DC short dash.
  - Lines are labelled along their length (e.g. "Venus AC"). They sit under routes and journeys, on a
    parchment casing.
- **Without birth details**, the section offers "Add birth details". With details but no time, it asks
  for a time, even a rough one, and draws nothing.
- **A time window** is drawn as its middle line, plus a soft band of faint lines every 15 minutes across
  the window.
- **Planet colours** are design tokens (`planet` in `packages/design-tokens`):
  - Sun `#8A5E0E` gold, Moon `#56626E` silver-slate, Mercury `#2F6658`, Venus `#A63A62` rose,
    Mars `#A8291F` red, Jupiter `#4F3F9E` violet, Saturn `#4F4A3F` umber, Uranus `#176575` teal,
    Neptune `#284F8C` sea blue, Pluto `#6B2E5F` plum.
  - A test checks each reaches 3:1 on every land, park, wood and water colour of both map styles.
- **The web demo**: Rowan has fictional birth details (Edinburgh, 12 March 1991, 07:42 GMT). They only
  appear in a demo built with `EXPO_PUBLIC_CELESTIAL=1`. Checked in a browser: Rowan's Sun AC line runs
  just west of Edinburgh, which fits a birth just after sunrise there.
- **Not yet**: the view and hidden planets aren't remembered between visits. Tapping the map for a
  location report comes with Stage D.

## 14. Stage D notes (20 November 2026)

- **The 40 interpretations** live in `packages/celestial/src/interpretations.ts` (version
  `2026-11-20-draft`). Each has a summary, a reflection, an invitation (a question) and 2–3 themes from
  a fixed list of 20.
  - They are Claude's original draft. Tests check that every entry is complete and distinct, and that
    none uses fatalistic words.
- **For the astrologer:** `npm run celestial:interpretations` writes `docs/celestial/INTERPRETATIONS.md`,
  a readable copy with space for reviewer notes under each entry. Edit the `.ts` file, then re-run.
- **A celestial reading** (`/celestial/report`) opens from **Celestial reading** on a place card or a
  search result on the Atlas. It shows:
  - the themes the place leans towards, as words;
  - each line within 500 km, nearest first, with its band ("Strong · about 40 km away"), what the angle
    means, and the interpretation;
  - where lines cross within 300 km;
  - the disclaimer.
  - Distances are rounded ("about 140 km") so they never look more precise than they are. Everything is
    worked out on the phone.
- **Compare places** (`/celestial/compare`): up to four places, the one you came from plus any saved
  places. Each gets "Leans towards …" and the lines that touch it. There are no scores, ranks or "best
  place"; a test checks that no number appears in the comparison sentences.
- The disclaimer is shown on every reading and comparison.

## 15. Stage E notes (20 November 2026)

- **From a reading:**
  - **Write a reflection** opens a new Moment titled "<place>: a celestial reflection". Its body starts
    with the nearest line's question, it is tagged `celestial`, and it is linked to the place when the
    reading is for a saved place.
  - **Save to my places** (shown when the reading isn't already for a saved place) opens the new-place
    form. The intention is filled in ("Celestial Atlas: leans towards …") and the tag is `celestial`;
    both can be changed before saving.
- **A place's screen** shows a "Celestial connection" row when one of your lines passes within 500 km
  (e.g. "Jupiter AC · Strong and 2 more"), with a way into the full reading.
- **An expedition** shows "Your celestial connection": its stops that sit near your lines, which lines,
  and what they may bring. "Hide for this expedition" hides it; the choice is remembered on this phone
  (SecureStore), and "Show your celestial connection" brings it back.
- **No new tables.** Saved places and reflections are ordinary places and Moments, with a `celestial`
  tag. What syncs is only what the person saves: the place, its intention words and the Moment text.
  Birth details still never leave the phone.
- **Not yet:** no new Atlas tab or onboarding card. The entry points are Profile → Birth details, the
  layers card, place cards, search results, place screens and expeditions.

## 16. Stage G notes (20 November 2026)

- **Back up privately** (decision 3) is on the birth details screen, off by default.
  - Switching it on writes one row to `public.birth_charts` (migration `20261120002800`): owner-only for
    select, insert, update and delete. The row carries no owner id from the app; the server fills it in
    from the signed-in user.
  - Saving updates the copy. Switching it off deletes it. "Delete my birth details" deletes both copies.
  - On a new phone with nothing saved, the screen offers "Restore my birth details".
- **pgTAP 025** checks that:
  - the owner can read, change, export and delete the row;
  - a friend, a stranger and anon can't see it or change it;
  - nobody can write a row for someone else;
  - impossible combinations are refused;
  - deleting the account deletes the row.
- **Export** includes `birth_chart` (without the account id). Account deletion cascades.
- **Documents updated:** `PRIVACY_MODEL.md` (§4f and test 11), `DATABASE_SCHEMA.md`, the privacy
  policy (a new row and a retention line) and the Data safety draft (Personal info → Other info, plus a
  note to add Purchase history when the subscription launches). All are marked "when it launches".
- **Staging:** the migration is not pushed yet. Push it with `npx supabase db push` when the feature is
  ready to try against staging (needs Cassidy's OK, as always).
- **At launch:** add the Celestial Atlas to the store listing text, and answer "Yes" to the Data safety
  row.

## 17. Stage H notes (20 November 2026)

- **Ask the atlas** (`/celestial/ask`), from **Ask the atlas** on any reading:
  - Members type a question or tap a suggestion. The answer appears with the disclaimer, and **Keep as
    a Moment** saves the question and answer as a Moment tagged `celestial`.
  - Non-members see that it is part of the membership.
- **What is sent:** the question, the place's name, the lines within 500 km of it (planet, angle,
  band, rounded km), up to five nearby crossings, the themes, and whether the time is exact or a
  window.
  - The `ask-atlas` function refuses any other field, so birth details can't reach it even by mistake
    (tested).
  - Only one place's lines are sent, never the whole chart, which could be worked back to the birth
    moment.
- **The `ask-atlas` function** (`supabase/functions/ask-atlas`):
  - It checks sign-in, membership and the daily limit (20), through `note_atlas_question`, which keeps
    only who asked and when.
  - It then calls Claude with the official SDK (`npm:@anthropic-ai/sdk@1.6.0`, type-checked against
    that version): model `claude-sonnet-5-5` (Cassidy's choice, 21 November 2026), effort `low`, and server-side refusal fallback (`fallbacks:
    "default"`).
  - The system prompt is fixed and cached. It holds the voice rules: reflective, never fatalistic, no
    scores, no advice on health, money, safety, legal or relationship decisions, under 160 words,
    ending with a question.
  - A declined answer gets a kind message. Nothing is stored.
- **Entitlements** (the payment-agnostic half of Stage F, migration `20261120002900`, pgTAP 026):
  - `entitlements` is readable by its owner and writable only by the server.
  - `has_entitlement`, plus `grant_entitlement` and `revoke_entitlement` (service role only).
  - Grant a tester:
    `npx supabase db query --linked "select public.grant_entitlement('<user id>', 'celestial_atlas', 'tester')"`.
- **Cost:** each question is one short Claude Sonnet 5.5 call ($2 / $10 per million tokens). That is
  roughly 0.5–1¢ including thinking at effort `low`: about half of Claude Opus 5.5 (1–2¢) and well
  above Claude Haiku 5.5 (under 0.1¢).
  - A member asking the full 20 a day for a month would cost about US$3–5. Most will ask far fewer.
    Keep that in mind when setting the price and the daily limit.
  - Sonnet was chosen over Haiku for its care with the voice rules and with tricky questions. Over
    Opus, it keeps that quality at half the cost.
- **To switch it on against staging** (each needs Cassidy's OK):
  1. Push the migrations: `npx supabase db push`.
  2. Set the key: `npx supabase secrets set ANTHROPIC_API_KEY=...` (Cassidy creates the key in the
     Anthropic Console; it is never written to the repo).
  3. Deploy: `npx supabase functions deploy ask-atlas`.
  4. Grant testers access as above.
- **Not yet:** questions across many places ("where in Europe for a creative retreat?"). Answering
  those would mean sending the whole chart, so it needs a different, privacy-safe design (e.g. the
  phone shortlisting places first).

## 18. Open to everyone, as a Ko-fi membership (22 November 2026)

Cassidy's decisions:
- the whole Celestial Atlas is for members;
- members pay with a monthly Ko-fi membership, matched to their account by email;
- gift codes give friends free access, for 1 month by default.

- **Everyone sees the Celestial Atlas** (Profile → Open the Celestial Atlas, and the layers card). A
  build made with `EXPO_PUBLIC_CELESTIAL=0` leaves it out.
- **The membership screen** (`/celestial`):
  - Non-members see what membership includes, a sample reading for Rowan Avery in Lisbon, **Join on
    Ko-fi** (https://ko-fi.com/yourownuniverse; a build can override it with `EXPO_PUBLIC_KOFI_URL`, or
    set it empty to show "Memberships open soon"), **I've paid: check
    again**, **Paid with a different email?** (claim by Ko-fi transaction id) and **Have a gift code?**.
  - Members see "Member until …" and the way in.
  - Birth details, readings, comparisons and Ask the atlas send non-members there. Map lines, the place
    row and the expedition card show only for members.
- **Ko-fi:**
  - `kofi-webhook` (no sign-in; Ko-fi's verification token in the `KOFI_VERIFICATION_TOKEN` secret)
    counts only membership payments (`is_subscription_payment`, or type `Subscription`).
  - Each payment extends access to 35 days after it was paid. Ko-fi has no "membership ended" event,
    so access lapses on its own if payments stop.
  - Ko-fi retries until it gets a 200; recording is idempotent by `message_id`.
- **Gift codes:**
  - `npm run celestial:gift` (`--days 30`, `--uses 1`, `--valid 90`, `--note "For Bea"`) makes a code
    like `MOON-HARBOUR-27` (or your own, with `--code`) and saves only its hash on staging.
  - Friends redeem it in the app. Wrong guesses are limited to 10 a day.
- **Google Play:** the Ko-fi link is only for the direct-download build. A Play build must use Play
  Billing for this, or leave the membership out (see `docs/release/DATA_SAFETY.md`).
- **To switch it on** (each needs Cassidy's OK):
  1. Push migration `20261122003000` and deploy `kofi-webhook`.
  2. In Ko-fi → Settings → API, set the webhook URL to
     `https://pbivqtcwutiuogpyimnj.supabase.co/functions/v1/kofi-webhook`.
  3. Copy the verification token into `npx supabase secrets set KOFI_VERIFICATION_TOKEN=...`.
  4. Create the monthly membership tier on Ko-fi (the app already links to
     https://ko-fi.com/yourownuniverse).
  5. Build and publish the test app.
- **Tests:** pgTAP 027 (payments, claims, extension, codes, limits), webhook parsing (9 tests) and the
  membership screen (7 tests).
