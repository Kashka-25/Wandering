# ADR 0017 — Automatic journeys, held for review

- **Status:** Accepted
- **Date:** 2026-11-10
- **Builds on:** ADR 0008 (tracking modes; this takes option A), ADR 0015 (journeys), ADR 0016 (background recording)

## Context

PRODUCT_SPEC J-2 asks for an AUTOMATIC tracking mode, and J-5 says automatic detections are held for review and never published. ADR 0008 left the library choice open: build on Expo (A, free) or license Transistor's `react-native-background-geolocation` (B, paid). PRIVACY_MODEL T9 requires that automatic tracking can never publish anything.

## Decision

- **Option A, on Expo.** `expo-location` `startLocationUpdatesAsync` runs a second task (`wandering-automatic-journeys`) at Balanced accuracy, about once a minute, as a foreground service with its own always-visible notification ("Wandering notices your journeys"). It is defined in the entry file, next to the recording task.
- **A switch on this phone, off by default.** Privacy & data → "Notice my journeys automatically". Turning it on opens an explanation (`/journey/automatic`) that covers what, when, why, who sees it and how it stops; Android is asked only after "Turn on". Turning it off stops the service at once and ends any journey underway (held for review). `user_settings.tracking_mode` records the choice on the account; the switch itself is per device (a SecureStore marker), because only this phone's service is running.
- **The detector** (`packages/local-data/src/autoDetect.ts`) is a small, tested state machine:
  - Leaving the place you were resting by 250 m starts a journey from that place.
  - 10 minutes without a 60 m move ends it.
  - Fixes worse than 100 m are ignored.
  - Journeys under 400 m are dropped as pottering about.
  - The travel mode is guessed from moving speed.

  Its state lives in the encrypted database (`sync_meta`), so it survives Android closing the app. While a journey is recorded by hand, detection stands aside.
- **Held for review, on the phone only.** A detected journey is `detecting` while underway and then `pending_review` (local statuses; local schema v9 adds them and a `source` column). Neither queues anything in the outbox, so nothing leaves the phone. The Journal shows a "To review" card. Keep turns it into an ordinary saved journey with `source = 'automatic'`, which syncs. Dismiss deletes it and its points. The server still accepts only `saved` journeys (pgTAP 013), and no social table reads journeys (T9).
- **Waking.** On opening the app, a journey that went quiet while Android had the app closed is ended, and the service is restarted if Android stopped it (or turned off if permission was withdrawn).

## Consequences

- Detection quality and battery use must be checked on the Galaxy S23 (Phase 3e). If either is poor, option B can replace the task behind the same `detect()` call without changing the review flow.
- A Play release declares background location for two features (recording with the screen off, automatic journeys). The two explanation screens serve as the prominent disclosures.
- iOS stays off until Q5.
