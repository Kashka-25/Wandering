# From today to Google Play

**Owner** = Cassidy. **Claude** = the coding session. Steps that cost money, create accounts or
publish anything are the owner's.

## Already done

- [x] The app: My Wandering (places, Moments, photos, expeditions, routes, journeys with screen-off
      recording, automatic journeys, planned vs recorded) and Social Wandering (friends, groups, block
      and report, live location sharing, Stories, in-app notifications).
- [x] Privacy enforced on the server: 18 pgTAP suites, every case in PRIVACY_MODEL §6.
- [x] A standalone Android build that runs without the PC (signed like the development build, so it
      installs over it on Cassidy's phone).
- [x] An **upload key** for Google Play, made on this PC: `C:\Users\cassi\.wandering\wandering-upload.jks`,
      passwords in `C:\Users\cassi\.gradle\gradle.properties`. **Owner: back both up** somewhere safe
      (a password manager's file attachment, or an encrypted USB stick). Never commit or share them.
- [x] The disclosure screens Google requires for background location (screen-off recording,
      automatic journeys, live sharing).
- [x] Drafts: privacy policy, terms, store listing, Data safety answers, background-location
      declaration and video script.

## 1. Name and domain (owner)

- [ ] Choose the final name. Check it's free on Google Play and as a trademark in Australia (IP Australia's
      search) and anywhere you plan to launch.
- [ ] Register the domain.
- [ ] Claude: rename in the app (`app.json` name, slug, scheme; Android package `app.wandering.mobile`
      **can only be changed before the first Play upload**), the release kit, and the Creative Universe entry.

## 2. Production backend (owner approves, Claude does)

- [ ] Owner: create `wandering-prod` in the Wandering Supabase organisation (Pro, Sydney, as in
      HOSTING_PLAN). About US$10/month on top of the Pro plan.
- [ ] Claude: `supabase db push` all migrations, `supabase config push`, deploy `geocode` and
      `media-cleanup`, run the whole pgTAP suite against it.
- [ ] Owner: `node scripts/configure-media-cleanup.mjs <prod-ref>` once (stores the cleanup secret).
- [ ] Claude: point release builds at production (`npm run env:prod`, to be added like `env:staging`).

## 3. Email (owner)

- [ ] Resend account and a verified sending domain (`mail.<domain>`), API key into
      `supabase/.env.prod.local`. Needed for password-reset emails. Sign-up doesn't need an email code
      (decided 2026-11-10: no email-verify step; see DECISIONS.md).

## 4. Push notifications (optional for launch)

In-app notifications work today. Pushes to the lock screen need a Firebase project:

- [ ] Owner: create a Firebase project (free), add an Android app with the final package name, download
      `google-services.json` and put it in `apps/mobile/` (it's not secret, but keep it out of public repos).
- [ ] Claude: add `expo-notifications`, a `push_tokens` table and a send function. Payloads carry only
      ids and generic text, never places (PRIVACY_MODEL T8).

## 5. Google Play Console (owner)

- [ ] Create a Google Play developer account (US$25 once). As an individual, Google asks for ID
      verification and, for new personal accounts, a **closed test with at least 12 testers for 14 days**
      before production. Friends testing Social Wandering fit this well.
- [ ] Create the app. Play App Signing: on (Google holds the app signing key; you upload with the
      upload key above).
- [ ] Store listing: [PLAY_LISTING.md](PLAY_LISTING.md). Screenshots: take them from the web demo (made-up
      data), never from a real account.
- [ ] Privacy policy URL: host [PRIVACY_POLICY.md](PRIVACY_POLICY.md) at `https://<domain>/privacy`.
- [ ] Data safety: [DATA_SAFETY.md](DATA_SAFETY.md).
- [ ] Permissions declaration for background location: [BACKGROUND_LOCATION.md](BACKGROUND_LOCATION.md)
      (text and the video).
- [ ] Content rating questionnaire: user-generated content, users can share location with each other,
      no gambling or violence. Expect "Teen"/PEGI 12 because of sharing.
- [ ] Target audience: 18+ (or 16+; location sharing with minors brings extra rules, so 18+ is simplest).
- [ ] Account deletion URL (Play requires a web page too): `https://<domain>/delete-account`, explaining
      Profile → Privacy & data → Delete my account, and an email for people who can't sign in.

## 6. Build and upload (Claude, then owner)

```bash
cd apps/mobile && npx expo prebuild --platform android --no-install
cd android && ./gradlew bundleRelease -PwanderingPlay --max-workers=1 --init-script ../../../scripts/android-windows-build.gradle
```

- Bump `expo.android.versionCode` in `app.json` for every upload (1, 2, 3, ...) and `expo.version`
  for each release people see.
- Output: `apps/mobile/android/app/build/outputs/bundle/release/app-release.aab`, signed with the upload key.
- Owner uploads it to the closed testing track first.

## 7. iOS (later)

When the name and domain are set (owner, 2026-11-10): an Apple Developer account (US$99/year), EAS Build,
TestFlight. Background location on iOS needs its own review notes.
