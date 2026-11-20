# ADR 0021 — The planning trail, and passport stamps

- **Status:** Accepted
- **Date:** 2026-11-18

## Context

The owner asked (18 Nov 2026) for planning an expedition to be "super easy, simple, beautiful and
streamlined", and engaging, so that finishing a plan brings satisfaction and a sense of
achievement. An expedition was one long form of eight cards with no sense of what was left or when
it was done. The owner chose the sketch of a five-step trail, guided steps for new expeditions,
and a stamp collected in a passport ("the passport/journal of achieved memories").

## Decision

1. **Five planning steps, ticked off from the data itself** (`planningTrail.ts`), nothing extra to
   maintain:
   - The dream: a name and a line on why (`intention`).
   - Places: at least one stop.
   - Dates: start and end.
   - Getting there: at least one booking, and every booking that isn't cancelled is booked.
   - Ready to go: a checklist with every item ticked.
2. **The expedition opens on the trail**: an ink sketch of the route (tap for the map), any stamps
   earned, the trail with a brass progress bar ("3 of 5 charted"), and one button naming the next
   step. Everything else (bookings, itinerary, routes, journeys, lists, details, status) sits under
   "All details".
3. **Each step is one short screen** (`expedition/step`): a friendly question, the simplest way to
   answer it (search or atlas chips for places, the calendar, "Read a PDF ticket" (ADR 0020),
   suggestion chips for the list), Continue and "Skip for now". A new expedition asks only for a
   name, then walks the five steps in turn.
4. **Stamps.** When all five steps are first done, the expedition is **charted**: `charted_on` is
   set and a full-screen moment presses a brass "Expedition charted" stamp (spring animation, a
   short vibration, a fade with reduced motion) with the trip's stops, days, distance and bookings.
   Marking it completed sets `completed_on` and presses an "Expedition complete" stamp. A stamp
   stays earned if the plan changes later.
5. **The passport** (`/passport`, and a card on Plan) collects every stamp, newest first. It is
   private, like all of My Wandering.
6. **Storage.** `expeditions.charted_on` and `completed_on` (dates, optional; migration
   `20261118002700`, pgTAP 024; local schema v11). An older app that doesn't send them keeps them.

## Consequences

- Brass appears for progress and stamps only, keeping "brass is earned" (DESIGN_SYSTEM §1).
- A trip with nothing to book can't finish "Getting there" yet; a "nothing to book" choice may be
  added if travellers ask.
- The vibration uses React Native's `Vibration` (the app already holds the permission), so no new
  native module is needed.
