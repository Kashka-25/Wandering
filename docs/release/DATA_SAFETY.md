# Google Play Data safety answers (draft)

Based on what the code does on 17 November 2026. Re-check if features change.

**Does your app collect or share any of the required user data types?** Yes.
**Is all of the user data collected by your app encrypted in transit?** Yes (HTTPS/TLS to Supabase).
**Do you provide a way for users to request that their data is deleted?** Yes: in the app (Privacy & data →
Delete my account) and at `https://<domain>/delete-account`.

"Shared" in Google's sense means sent to a third party. Showing your location or Stories to friends you
chose is a feature you start, which Google counts as user-initiated and not "sharing"; the hosting provider
(Supabase) is a service provider, also not "sharing". So **nothing is marked as shared**.

| Data type | Collected | Optional? | Purpose | Notes |
|---|---|---|---|---|
| Location → Precise location | Yes | Optional | App functionality | Journeys, check-ins, automatic journeys, live sharing. Background only while recording, automatic journeys or sharing is on, with a notification |
| Location → Approximate location | Yes | Optional | App functionality | Approximate live sharing (about 1 km) |
| Personal info → Name | Yes | Required | Account management, App functionality | Display name |
| Personal info → Email address | Yes | Required | Account management | Sign-in |
| Personal info → Other info | Only if “Back up privately” is on | Optional | App functionality | Celestial Atlas birth date, time and place (when it launches). On the phone by default; sent to Wandering only for the owner-only backup. Answer “No” while the feature is unreleased |
| Personal info → User IDs | Yes | Required | Account management | @handle and account id |
| Photos and videos → Photos | Yes | Optional | App functionality | Moments, Stories, profile photo. Re-encoded; location details removed |
| Files and docs | Yes | Optional | App functionality | Tickets and booking confirmations attached to expeditions (owner-only, ADR 0018). A PDF you choose to read is processed on Wandering's server for its text and not kept (ADR 0020) |
| Messages → Other in-app messages | Yes | Optional | App functionality | Story replies |
| App activity → Other user-generated content | Yes | Optional | App functionality | Moments, places, routes, expeditions, Stories |
| App activity → Other user-generated content (Ask the atlas questions) | Yes, when it launches | Optional | App functionality | Sent to Anthropic as a service provider to write the answer; not stored by Wandering. Counts as processed ephemerally for this item |
| App activity → In-app search history | No | | | Searches aren't stored |
| App info and performance → Crash logs | No | | | (Change to Yes if Sentry is added: PRIVACY_MODEL T14) |
| Device or other IDs | No | | | No advertising ID is used |
| Contacts, calendar, health, financial, audio, web browsing | No | | | Booking prices are typed notes, not payment information |

**Celestial Atlas membership:** answer Financial info → Purchase history (collected, optional, App
functionality and Account management). Today Ko-fi reports each membership payment (email, amount,
date, transaction id) and Wandering keeps it for 400 days with an entitlement record. **On Google Play
the Ko-fi link must not appear in the app**: unlocking features bought inside a Play app has to use
Google Play Billing, so the Play build needs Play Billing (Stage F) or the membership left out.

**Is data processed ephemerally?** Live location: kept only as the current position and deleted when
sharing ends, but it is stored briefly, so answer "No" to ephemeral to be safe.

**Security practices:** encrypted in transit; encrypted at rest on the device (SQLCipher) and by the host;
users can request deletion; follows Google's Families policy: not applicable (18+).
