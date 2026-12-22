# Testing Wandering with real friends

*10 November 2026. Version 0.2.0 (build 2), Android, on `wandering-staging`.*

## How ready is it?

**About 80% of the way to a comfortable test with a handful of friends.**

| | Ready? |
|---|---|
| Everything you'd test: atlas, Journal, journeys, friends, live sharing, Stories, Ask to meet, nearby | ✅ built, 429 server-side privacy checks pass |
| A standalone app that runs without the PC | ✅ on your S23 |
| Friends can sign up and stay signed in (email + password, no email code) | ✅ |
| Invite a friend, and in-app feedback | ✅ |
| Getting the app onto a friend's phone | ⚠️ by hand: send them the app file (see below). Google Play's closed test is the proper route later |
| Knowing when a friend asks to meet, reacts or replies **while the app is closed** | ❌ no push notifications yet; they show when the app is opened. Needs a free Firebase project (owner) |
| Password reset by email | ❌ needs Resend and a domain; until then, reset passwords in the Supabase dashboard |
| Tried with two real phones | ❌ not yet: social features are only tested in code and with made-up data |
| Background recording and sharing tested outdoors on the S23 (Phase 3e) | ❌ not yet |

The remaining 20% is mostly trying it for real, plus push notifications. A couple of friends could start
today if they don't mind opening the app to check for invitations.

## Giving a friend the app (Android only, for now)

1. The app file is `apps/mobile/android/app/build/outputs/apk/release/app-release.apk` (about 56 MB).
   Upload it to a private Google Drive or Dropbox folder and share the link only with the friend.
2. On their phone they open the link, download it, and allow "Install unknown apps" for their browser
   or Files app when Android asks. (They can switch that back off afterwards.)
3. They open Wandering, **Create an account**, and choose a name and @handle.
4. In Wandering, one of you goes to **Social → Find friends** (or **Profile → Invite a friend**) and
   finds the other by @handle.

From version 0.2.1, the app checks for a newer test build when it opens and shows **"A new version of
Wandering is ready"** with an **Update** button: it downloads the new file from the same link, and installing
it over the old version keeps everything. (Anyone on 0.2.0 or older updates once by opening the link again.)

To publish a new build (Claude): bump `expo.version` and `expo.android.versionCode` in `apps/mobile/app.json`,
build, then `node scripts/publish-test-app.mjs upload --notes "What's new"`.

**Invite a friend** sends one link for everyone: the welcome page
https://kashka-25.github.io/Wandering/, which shows iPhone or Android steps to suit the phone (with a
switch), with a button for each. When the build has `EXPO_PUBLIC_BETA_URL` (written by
`npm run test-app:publish`), the link ends `#a=wandering-<hex>`, the test app's folder, and the page
turns it into a **Download the Android app** button. The folder stays out of the public page, and the
page only ever builds a link into staging's `downloads` bucket. Without it, Android readers are asked
for an invite link and offered Wandering in Chrome. Builds made before 6 Dec 2026 still send the old
message until they're updated.

## iPhone friends: the web app (ADR 0019, 5 Dec 2026)

iPhone friends use Wandering in Safari, with their own account on the same staging server, so
Android and iPhone friends can find each other. No App Store or TestFlight.

1. Send them **https://kashka-25.github.io/Wandering/**: a welcome page with these steps, pictured,
   and an **Open Wandering** button. The app itself is at https://kashka-25.github.io/Wandering/app/ (live once GitHub Pages is switched on
   and this branch is merged). **Invite a friend** links to it automatically
   (`EXPO_PUBLIC_WEB_APP_URL`, defaulting to this address). Readers stuck in another app's browser
   (Instagram, WhatsApp, Gmail) get **Open in Safari** and **Copy this link** buttons.
2. In Safari they tap **Share → Add to Home Screen**, then open Wandering from the new icon (it opens
   full-screen, like an app).
3. **Create an account** (email + password; no email code needed), choose a name and @handle.
4. When Wandering first asks for their location (a check-in or Moment), they tap **Allow**. If they
   refused by mistake: **aA** in Safari's address bar → Website Settings → Location → Allow (and
   Settings → Privacy → Location Services → Safari Websites must be on).

What's different from the Android app:

- **Nothing is stored on the iPhone.** Their data downloads each time Wandering opens and lives only
  while it's open. Changes are sent straight away; if they close it while changes are still waiting,
  Safari asks first. Without a connection, Wandering can't open.
- **Android app only:** recording a journey with the screen off, noticing journeys automatically,
  sharing location with the screen off, attaching ticket files, and the compass following the phone's
  heading. Each place says so. Journeys and live sharing work while the page stays open.
- Photos: choose from Photos or take one; location and other hidden details are removed before
  anything is saved, as on Android.
- Feedback from the web shows in Notion with **[web]** in the title.

## Publishing a new Android test app (Windows PowerShell)

Saved 22 Dec 2026 for the next update (0.3.1, build 5, is ready in `app.json`). Windows PowerShell
doesn't accept `&&`, so run each line on its own:

```powershell
cd C:\Users\cassi\Projects\Wandering
git pull
npm install
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
cd apps\mobile
npx expo prebuild --platform android --no-install
cd android
.\gradlew assembleRelease --max-workers=1 -PreactNativeArchitectures=arm64-v8a --init-script ..\..\..\scripts\android-windows-build.gradle
cd ..\..\..
npm run test-app:publish -- --notes "Invites now open an install page for iPhone, Android and computers"
```

The build takes about 15–20 minutes. If publishing says it can't read the staging key, run
`npx supabase login` first. Before the next update after this one, bump `version` and `versionCode`
in `apps/mobile/app.json`.

## Using Wandering on a computer (22 Dec 2026)

The web app works in Chrome, Edge, Safari and Firefox on a computer, with the same account as the
phone. The welcome page opens on a **Computer** tab there. In Chrome or Edge, the install icon in the
address bar makes it an app with its own window; on a Mac, Safari's File → Add to Dock does the same.
Screens sit in a 760-pixel column on wide windows.

## What to try together

- [ ] Send and accept a friend request.
- [ ] One of you shares your location (try **15 min**, then **About 1 km**), with a status.
- [ ] The other opens **Social**, taps you, and tries **Ask to meet** and **Directions**.
- [ ] Answer the invitation from **Activity**.
- [ ] Turn on **Let friends see I'm nearby** on both phones, near each other.
- [ ] Post a Story to chosen friends; react and reply.
- [ ] Stop sharing: the other phone should lose you within a minute.
- [ ] Block and unblock (on a test basis!).
- [ ] Send feedback from **Profile → Send feedback**.

## Reading feedback

Feedback arrives in your **Notion Build Notes**, filed under Project **Wandering**, Source
**Beta feedback**, Status **New**: the kind (🐞 bug, 💡 idea, 💛 loved), what they wrote, their @handle,
the app version and phone type. Never their location.

It's also kept in Supabase (dashboard → wandering-staging → Table editor → `feedback`), so nothing is
lost if Notion is unreachable: anything not yet filed is retried the next time that person sends feedback.

### One-time setup: connect Notion (owner)

1. Go to **notion.so/profile/integrations** → **New integration**. Name it "Wandering feedback",
   choose your workspace, type **Internal**, and save. Under **Capabilities**, tick
   **Read content** and **Insert content** (nothing else).
2. Copy its **Internal Integration Secret** (starts `ntn_`). Don't paste it in chat.
3. Open **Build Notes** in Notion → **⋯** → **Connections** → add **Wandering feedback**.
4. Create the file `supabase/.env.notion.local` (git-ignored) containing one line:
   `NOTION_TOKEN=ntn_...your secret...`
5. Tell Claude it's there. Claude runs `npm run notion:connect`, which checks the key can see Build
   Notes and stores it as the server function's secret. It's never printed or committed.

### Checking in on feedback (owner → Claude)

Say "check the Wandering build notes". Claude reads Build Notes for **Project = Wandering** with
**Status = New** (testers' **Beta feedback** and your own **Quick notes**), makes the changes, then sets
each note's **Status** to Done (or Doing / Not doing) with a **Claude's note** saying what changed and
where. Anything that needs your decision stays New with a question in Claude's note.

## Known limits during the test

- Staging is the shared test server. Treat everything as test data.
- No push notifications: open the app to see new activity (the Social tab shows a badge).
- Map tiles need a connection; the atlas itself works offline.
- No native iOS app yet (decided: after the name and domain). iPhone friends use the web app above.
