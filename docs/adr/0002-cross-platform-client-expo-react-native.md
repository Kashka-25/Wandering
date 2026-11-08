# ADR 0002 — Cross-platform client: React Native with Expo development builds, TypeScript

- **Status:** Accepted (pending owner review of Phase 0)
- **Date:** 2026-11-04

## Context

Wandering needs native location (including background), offline storage, vector maps with custom styling, media capture, push notifications, and one codebase for Android and iOS.

Development environment, as inspected:

- Windows 11 laptop. There is **no macOS machine**, so iOS binaries must be built in the cloud.
- Node 24, npm 11, Git, GitHub CLI, Java 21, Python 3.14, Supabase CLI 2.115.
- Android SDK installed (platforms 34–36, build-tools 34–36, emulator, platform-tools). `adb` is not on PATH, and no device was attached during inspection.
- The primary test device is a Samsung Android phone.
- The owner's existing projects are TypeScript + React. YOUrigin is a Vite PWA, and there is some Kotlin/Compose tooling on the machine.

## Decision

Use **React Native through Expo (current SDK, New Architecture), with Expo development builds rather than Expo Go**. Write all code in **TypeScript (strict)** and use **Expo Router** for navigation.

The key native capabilities come from these libraries:

| Need | Library |
|---|---|
| Foreground and background location | `expo-location` and `expo-task-manager`, behind a `LocationTracker` interface (see ADR 0008) |
| Maps | `@maplibre/maplibre-react-native` (see ADR 0004) |
| Local database | `expo-sqlite` with SQLCipher and Drizzle ORM (see ADR 0005) |
| Secrets on device | `expo-secure-store` |
| Media | `expo-image-picker`, `expo-camera`, `expo-audio`, `expo-file-system` |
| Push | `expo-notifications` |
| Builds | Local Android builds via Gradle. iOS and store builds via EAS Build. |

## Alternatives considered

| Option | Why not chosen |
|---|---|
| **PWA / Capacitor** (the YOUrigin approach) | Browsers cannot record GPS in the background, which breaks the core journey-tracking requirement. Capacitor background-location plugins are weaker and less maintained. |
| **Flutter** | Technically capable, but Dart is a second language for the owner's ecosystem. Its strongest background-geolocation plugin comes from the same vendor that is available to React Native, so Flutter brings no advantage there. |
| **Native Kotlin + Swift** | Best platform fidelity, but two codebases. Swift development needs a Mac, which is not available. |
| **Kotlin / Compose Multiplatform** | Tooling exists on the machine, but the iOS side still needs a Mac for good debugging, and the map and offline ecosystems are thinner. |

## Consequences

- Native modules mean Expo Go cannot be used. A development build must be installed on the phone. This is a one-time setup per native-dependency change.
- iOS needs an Apple Developer account ($99/yr) and EAS Build before any iOS testing. Android-first development is the realistic order.
- A web build of the Atlas remains possible later (Expo web with MapLibre GL JS), but it is not a Phase 1 target.
