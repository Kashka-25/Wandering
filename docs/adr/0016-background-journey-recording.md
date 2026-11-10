# ADR 0016 — Recording a journey with the screen off

- **Status:** Accepted
- **Date:** 2026-11-09
- **Builds on:** ADR 0008 (tracking modes), ADR 0015 (journeys)

## Context

Phase 3a records only while Wandering is open, so a journey stops when the phone goes into a pocket. PRODUCT_SPEC J-3 asks for background recording within platform rules. On Android 14+ that means:

- a foreground service of type `location`, with a persistent notification
- the "Allow all the time" permission, asked for separately after foreground permission
- for Google Play, a prominent in-app disclosure before asking, and a declaration

PRODUCT_SPEC principles 6 and 7 require tracking to be optional and transparent.

## Decision

- **A choice for each journey, off by default.** The start screen has "Keep recording with the screen off". Turning it on the first time opens an explanation screen (`/journey/background`) covering what is collected, when, why, who sees it, and how you know and how it stops. Android is asked only after "Continue": foreground, then background, then (on Android 13+) notifications, so the recording notification is visible. Declining still lets you record while the app is open.
- **Android's recording service.** `expo-location` `startLocationUpdatesAsync` with a `foregroundService` notification ("Wandering is recording your journey"), run by an `expo-task-manager` task:
  - **Defined in the app's entry file** (`apps/mobile/index.ts`), so a headless wake-up finds the task.
  - **`killServiceOnDestroy: false`**, so closing the app does not end a journey; only pausing, finishing or discarding does.
  - **Small white compass icon** for the notification.
- **Where fixes go** (`src/location/recordingSink.ts`):
  - While the app's JavaScript is running, fixes go to the journey recorder, as in 3a.
  - If Android closed the app mid-journey, the task opens the person's encrypted database itself and adds the fixes to the recording journey, using a small marker in secure storage: user id, journey id, and whether it records in the background.
  - With no marker, stray fixes are dropped.
- **Stopping:** pausing, finishing or discarding stops the service and its notification. On reopening, the recorder reconnects to a recording that kept running. Leaving the screen tree only detaches; it never ends a background recording.

## Consequences

- The Android build gains `ACCESS_BACKGROUND_LOCATION`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_LOCATION` and `RECEIVE_BOOT_COMPLETED`. A Play release needs the background-location declaration and a short video of this flow. The disclosure screen is written to serve as both.
- Samsung's battery optimisation can still stop the service. The disclosure screen says how to set battery use to "Unrestricted". Device testing (3e) checks this.
- iOS background recording (`isIosBackgroundLocationEnabled`) stays off until the iOS timeline (Q5) is decided.
- Uploading raw points with the 365-day retention (DATABASE_SCHEMA §3) is still to come in Phase 3b. Until then, raw points stay on the phone (ADR 0015).
