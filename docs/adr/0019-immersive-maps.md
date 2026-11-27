# ADR 0019 — Immersive maps: round buttons and small cards instead of panels

- **Status:** Accepted
- **Date:** 2026-11-17

## Context

Tester feedback (15 Nov 2026) asked for the Atlas to become "a full screen experience where all
the extra buttons and writing and tools become reduced to interactive processes", and for an
expedition's places to be explored on a map you can move around freely. The Atlas then showed a
header card, a search bar, a sync pill, a legend panel and an "Add a place" card at once; full
screen was hidden behind tapping the map. The Social map had the same header and a folding panel.
The expedition screen had no map at all.

The owner chose (17 Nov 2026): the tab bar fades while the map moves; status colours live in the
layers card (no permanent key); Social gets the same treatment.

## Decision

1. **The map fills the screen** (`MapScreen`). There is no visible title: the tab names the screen,
   and a hidden heading names it for screen readers. Map tabs draw under the tab bar, which floats.
2. **Round buttons replace panels** (`MapButton`, 44 pt, spoken labels, count badges):
   - Atlas: search, layers, find me, add a place.
   - Social: share my location, new Story, friends (with requests), activity (with unread).
   - Expedition map: back, search for a stop.
3. **Cards appear only when asked for** (`MapCard`): a peek at a tapped place (the map flies to it;
   "Open place" opens it), a search result, the layers card (each status is its own key and switch,
   plus routes and journeys), the crosshair, a location note. Back and the cross close them. Social
   keeps one short card for the sharing state, since whether you share must always be visible
   (PRIVACY_MODEL), with chips for friends who share with you.
4. **The tab bar and buttons fade while a finger moves the map** and return 0.7 s after it settles.
   Only gestures count, never an animated camera move. Reduced motion skips the fade.
5. **Sync has no pill.** A dot on the profile photo appears only when changes wait, need review, or
   the phone is offline.
6. **Holding the map saves a place**, taught by a one-off tip ("Hold anywhere…", stored on the
   phone). The add button keeps the crosshair, so adding never depends on a long-press.
7. **An expedition opens on its own map** ("See on map"): numbered stops in order, the itinerary as
   a quiet line, booked legs drawn on top (ADR 0020), a strip of stops, and search or hold to add a
   stop (a new place is saved as Planned and joins the itinerary).

## Consequences

- The legend panel (`MapLegend`) is no longer on the Atlas; the component stays for other uses.
- Tests now open search and layers through their buttons, and a marker opens a card first.
- The map's own compass and the web zoom buttons sit on the left, under the profile photo, so the
  right edge belongs to the buttons.

## Amendment, 27 November 2026 (Cassidy's feedback)

- **Menus no longer hide on their own.** An eye button under the profile photo hides the tab bar and
  the map buttons, and brings them back. Moving the map changes nothing.
- **Sides swapped on the two map tabs:** map buttons on the left, the profile photo on the right.
- **Social:** sharing is one small "Sharing location" / "Share location" pill at the top middle. The
  white card at the bottom is gone; friends who share with you are small chips over the map. The
  Atlas shows the same pill while you share. On every other screen, sharing shows only as a green
  dot on the left of the profile photo; the app-wide sharing pill is gone.
- **Less to read elsewhere:** a shared drop-down (`ui/Fold.tsx`) now holds the Profile sections
  (Edit profile, Celestial Atlas, Privacy & data, Testing Wandering with the version shown, This
  device), the Journal's search and tags, "How sharing works" and the birth-time explanation. Journal
  entries are one line each: the title and the date it happened.
