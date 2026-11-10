# ADR 0008 — Personal journey tracking: modes, platform limits and library choice

- **Status:** Accepted. Automatic mode takes option A (ADR 0017); option B stays the fallback after device testing.
- **Date:** 2026-11-04

## Context

The brief asks for tracking modes OFF, ACTIVE JOURNEY and AUTOMATIC, all transparent, battery-aware and offline-capable. Detected journeys must be reviewed before they are saved.

Platform reality:

- **Android 10+** asks for background location ("Allow all the time") as a separate step after foreground permission.
- **Android 14+** requires a foreground service of type `location` with a persistent notification while recording. Google Play requires a declaration and video for background-location use, and reviews it.
- Samsung's aggressive battery optimisation can kill background work. Users may need to exempt the app.
- **iOS** requires "Always" authorisation for background updates, shows the blue location indicator, and may suspend apps. Significant-location-change and region monitoring are the battery-friendly wake-up mechanisms.
- Neither OS allows truly unlimited background GPS.

## Decision

- A single `LocationTracker` interface lives in `apps/mobile/src/location/`. It has modes, start/pause/stop, and an event stream of `TrackPoint`.
- **ACTIVE JOURNEY (Phase 3, MVP)** uses `expo-location` `startLocationUpdatesAsync` with `expo-task-manager`:
  - Android foreground service with a persistent "Wandering is recording your journey" notification and a Stop action.
  - Accuracy is `Balanced` or `High`, chosen by the user.
  - Distance filter of about 10–25 m, depending on travel mode.
  - Points are written straight to encrypted local SQLite.
- **Point filtering** runs before saving:
  - drop fixes with `accuracy > 50 m`
  - drop impossible speeds for the travel mode
  - de-duplicate stationary jitter
- **Simplification:** when a journey is saved, a simplified polyline (Douglas–Peucker, about 5 m tolerance) is computed for display.
- **AUTOMATIC mode (after ACTIVE is proven on device)** detects journeys and holds them in `pending_review` locally. They never sync until the user accepts them, and they **never** create social content. Two implementation paths, chosen by the owner:

| Option | Pros | Cons |
|---|---|---|
| **A. Build on Expo** (significant-change / geofence wake-ups + speed heuristics) | Free and fully open source | Weaker motion detection. More of our own heuristics to test on real devices. |
| **B. `react-native-background-geolocation` (Transistor Software)** | Industry-standard motion detection, battery optimisation, Samsung-specific workarounds | **Paid licence** for Android release builds. Third-party dependency. |

**Recommendation:** start with A behind the interface. Re-evaluate B after Phase 3 testing on the Samsung phone if detection quality or battery use is not acceptable.

## Consequences

- Tracking cannot be called production-ready without real-device testing (brief §19 Phase 3).
- The Play Store background-location declaration needs a privacy policy and in-app disclosure screens. These are designed in Phase 3.
