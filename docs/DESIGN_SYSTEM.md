# Wandering — Design System

> Identity: **Modern Explorer.** A premium contemporary exploration instrument with an old-world explorer soul. The design is original, and no film artwork, logos or characters are referenced. Tokens live in `packages/design-tokens` and generate the app theme and both MapLibre styles.

## 1. Principles

1. **Instrument first, ornament second.** Controls are modern, legible and fast. The explorer character comes from type, colour, texture and small cartographic details.
2. **Parchment is a surface, not a costume.** Use it on cards, the journal and the Atlas map. Never use it behind dense forms or settings.
3. **Brass is earned.** Antique gold is reserved for the primary action, active selection and moments of achievement, such as completing an expedition.
4. **Status is never colour alone.** Every destination status has colour **and** shape **and** label.
5. **Calm, not compulsive.** No streaks, red badges for social pressure or infinite feeds.

## 2. Colour tokens

### Brand palette

| Token | Hex | Use |
|---|---|---|
| `forest.900` | `#16291F` | Dark surfaces, nav bar (dark) |
| `forest.700` | `#1F3A2C` | Primary brand, headers |
| `forest.500` | `#2F5A43` | Primary interactive (light theme) |
| `parchment.50` | `#FBF7EE` | App background (light) |
| `parchment.100` | `#F4ECDB` | Cards, journal pages |
| `parchment.200` | `#E9DCC0` | Atlas land, dividers |
| `gold.500` | `#B08A3E` | Primary action, selection |
| `gold.300` | `#D6B872` | Highlights, compass details |
| `olive.600` | `#5F6B3A` | Secondary accents, tags |
| `terracotta.600` | `#B4532F` | Active and recording states |
| `sandstone.300` | `#D8C3A0` | Secondary surfaces |
| `earth.700` | `#5B4332` | Body text on parchment, contour lines |
| `charcoal.900` | `#1E1F1C` | Primary text (light), dark background |
| `charcoal.600` | `#4A4B45` | Secondary text |

### Semantic: destination status

| Status | Colour token | Hex | Marker shape | Label |
|---|---|---|---|---|
| Visited | `status.visited` | `#3E7A4F` | Filled circle with ✓ | Visited |
| Wishlist | `status.wishlist` | `#C4922A` | Outlined star | Wishlist |
| Planned | `status.planned` | `#4A6E8E` | Flag / pennant | Planned |
| In progress | `status.inProgress` | `#C2562C` | Compass rose with pulse ring | In progress |
| Saved place | `status.saved` | `#7A6E5C` | Small diamond | Saved |

These were chosen to be separable under common colour-vision deficiencies when combined with shape. Phase 1 adds an automated contrast and colour-blind simulation check in the tokens package test suite.

### Semantic: routes

| Token | Hex | Use |
|---|---|---|
| `route.ink` | `#5B4332` (`earth.700`) | Planned route lines, like a pen line on an atlas plate. Dashed for flights and crossings. |
| `route.casing` | `#FBF7EE` (`parchment.50`) | A soft casing under the ink, so lines read across roads and water |
| `route.waypoint` | `#B08A3E` (`gold.500`) | Numbered waypoint discs, outlined in ink |
| `route.waypointText` | `#1E1F1C` (`charcoal.900`) | Waypoint numbers |
| `route.journey` | `#A84A29` (deep terracotta) | Journeys you recorded (Phase 3), solid, so they never read as a plan. `terracotta.600` falls just short of 3:1 on the atlas water |

The ink meets 3:1 against every atlas surface it crosses, and waypoint numbers meet 4.5:1 on brass. Both are tested in the tokens package.

### Semantic: social and system

| Token | Hex | Use |
|---|---|---|
| `social.accent` | `#2F7F86` | Social map accents, the "sharing on" pill (a deep teal, still earthy) |
| `fresh.live` | `#3E7A4F` | Ring around a live avatar (< 2 min) |
| `fresh.recent` | `#C4922A` | Dashed ring (2–15 min) plus a "N min ago" label |
| `fresh.stale` | `#8A8578` | Greyed avatar plus "Location unavailable" |
| `danger` | `#A63D2F` | Destructive actions |
| `success` | `#3E7A4F` | |

**Contrast rules.** Text meets WCAG 2.2 AA (4.5:1 for body, 3:1 for large text and UI graphics). `charcoal.900` on `parchment.50` gives about 15:1. `forest.700` on `parchment.100` gives about 11:1. Gold is **never** used for body text on parchment.

## 3. Typography

| Role | Family | Notes |
|---|---|---|
| Display / headings / expressive | **Fraunces** (variable, SIL OFL) | Editorial serif with optical sizing and "soft"/"wonk" axes for character. Use for headings, expedition titles and journal titles. |
| UI / body / data | **Inter** (variable, SIL OFL) | Highly legible. Tabular figures for distances, dates and coordinates. |
| Field-note accent (sparingly) | Fraunces Italic | Captions, map labels for user places, empty-state lines |

**Type scale** (pt): 12 caption · 14 body-sm · 16 body · 18 lead · 22 h3 · 28 h2 · 34 h1 · 44 display.

- Line height is 1.4 for body text and 1.15 for display text.
- Text respects OS font scaling up to 200%, and layouts must reflow.

## 4. Space, shape and elevation

| Category | Values |
|---|---|
| Spacing | 4-pt grid: `xs 4`, `sm 8`, `md 12`, `lg 16`, `xl 24`, `2xl 32`, `3xl 48` |
| Radius | `sm 6` (chips), `md 12` (cards), `lg 20` (sheets), `pill 999` |
| Borders | 1 px hairlines in `earth.700` at 20%. Featured cards may use an "inset rule" (double hairline) as a nod to atlas plate borders. |
| Elevation | Soft, warm shadows (`rgba(91,67,50,0.12)`), never pure black |
| Texture | One subtle paper-grain overlay (PNG, ≤ 4% opacity) on parchment surfaces only |
| Iconography | Custom 24 px line icons with a 1.75 px stroke and rounded joins. Themes: compass, sextant, pennant, field notebook, contour. Lucide is the fallback for generic UI glyphs. |

## 5. Motion

| Motion | Spec |
|---|---|
| Durations | 150 ms (micro), 250 ms (sheet / card), 600–1200 ms (route draw) |
| Easing | `cubic-bezier(0.2, 0.8, 0.2, 1)` |
| Route animation | Lines "ink in" along their length (dash-offset), with a brass waypoint pulse on arrival |
| Map camera | `flyTo` with a gentle zoom-out/zoom-in arc for long distances |
| Reduced motion | All of the above become fades when the OS setting asks for reduced motion |

## 6. Two expressions, one brand

| | My Wandering (Atlas, Plan, Journal) | Social Wandering |
|---|---|---|
| Map style | `atlas`: parchment land, ink-blue water, contour hints, serif place labels, no POI clutter | `social`: light neutral land, clear roads, sans labels, high contrast for avatars |
| Surfaces | Parchment cards, inset rules, Fraunces headings | Clean white / `parchment.50` cards, Inter-dominant |
| Markers | Status glyphs (above) | Circular avatars with a freshness ring, plus a story ring (gold) when a story is active |
| Mood | Reflective, editorial | Live, readable, immediate |

Shared elements:

- tab bar
- buttons
- sheets
- the compass action
- the token palette
- typography families

## 7. Core components (Phase 1 builds these first)

- `Button` (primary brass / secondary / ghost / destructive), `IconButton`, `Chip`, `Tag`
- `Card`, `ParchmentCard`, `Sheet` (bottom sheet with detents), `ListRow`, `SectionHeader`
- `TextField`, `TextArea`, `DateRangeField`, `Toggle`, `SegmentedControl`, `Stepper`
- `StatusBadge` + `StatusMarker` (colour + shape + label)
- `MapLegend` (collapsible; no longer on the Atlas, where `LayersCard` replaces it)
- Immersive maps (ADR 0019): `MapScreen` (full-bleed map, no visible title), `MapButton` (round, 44 pt, spoken label, count badge, brass when its card is open), `MapCard` (one small card at a time: a peek, a result, the layers), `ProfileCorner` (sync shows only as a dot when something needs attention)
- `AvatarMarker` (freshness and story rings)
- `FreshnessLabel`
- `ActivityPill` (recording / sharing indicators)
- `SyncBadge` (synced / pending / conflict / offline)
- State components:
  - `EmptyState` (illustrated, with one clear action)
  - `ErrorState` (retry)
  - `OfflineBanner`
  - `Skeleton`
- `AudiencePicker` (all friends / groups / individuals)
- `DurationPicker` (15 m / 1 h / 8 h / until stopped)
- `ConfirmShareSheet` (Moment → Story)

### Map screens (ADR 0019)

The map is the screen. Top left: the profile photo (or Back). Top right: a column of round buttons. Bottom: at most one small card, shown only when asked for. On the Atlas and Social tabs the tab bar floats over the map; it and the buttons fade out while a finger moves the map and return 0.7 s after it settles (no fade with reduced motion). Holding the Atlas saves a place there, taught once by a tip.

### Planning trail and passport (ADR 0021)

An expedition shows five planning steps on a vertical trail: brass discs with a tick when done, a brass ring for the next step, dashed sandstone for the rest, joined by a line that turns brass as it fills. One brass button names the next step. Finishing earns a **stamp**: a double brass ring with the compass, "Expedition / Charted" or "Complete" in Fraunces and the date, slightly tilted as if pressed by hand, shown on deep forest green. Stamps gather in the **Passport**. Brass here is earned, never decoration.

## 8. Navigation

```
┌──────────────────────────────────────────────┐
│  [avatar → Profile & Settings]   [status pills]│  ← header (per screen)
│                                              │
│                   content                    │
│                                              │
├──────┬────────┬────────────┬───────┬─────────┤
│ Atlas│ Social │  ◎ Compass │ Plan  │ Journal │  ← tab bar
└──────┴────────┴────────────┴───────┴─────────┘
```

- **Four destinations** (Atlas, Social, Plan, Journal) as bottom tabs. The two map experiences sit side by side as the first two tabs, so either is one tap away.
- **Compass (centre)** is a capture action, not a tab. Its gold rose turns with the phone to keep north (motion sensors only, no location; still with reduced motion). It opens a sheet split into two clearly labelled sections:
  - **Private:** Start journey · Check in · New Moment · Save a place
  - **Share with friends:** New Story · Share location

  The visual separation (parchment vs social accent) reinforces the boundary between private and social.
- Profile, settings, privacy, tracking, data export and integrations are reached from the avatar in the header. They do not take a tab.
- Status pills (recording / sharing) appear in the header on **every** screen while active.

*Proposed refinement for usability testing:* if the centre Compass button tests poorly, fall back to a floating action button per tab.
