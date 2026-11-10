# Decisions still open, explained

## Q4: the "[Proposed]" items in the product spec

When the product spec was written from your brief, a few details weren't in the brief. Claude proposed a
sensible default for each and marked it **[Proposed]**, meaning "built this way unless you say otherwise".
Q4 asks whether you're happy with them. Here they are in plain words, with what the app does today:

| Item | What it means | Built? | Recommendation |
|---|---|---|---|
| **S-6** Approximate sharing | When sharing your location, you can choose "About 1 km" instead of exactly. Your position is rounded on the server before it's stored, so friends only see roughly where you are. | Yes | Keep. Good for "I'm in town" without pinpointing your home. |
| **S-7** Status message | A short line on your sharing, like "At the beach till 5". It ends with the sharing. | Not yet | Small to add if you'd like it. |
| **S-8** "Ask to meet" | A button on a friend's position that sends them "Want to meet?" without revealing anything new. Directions open in Google Maps. | Not yet | Worth adding before launch: it's the point of the social map. About a day's work. |
| **ST-2** Story length | Stories last 24 hours by default, and at most 7 days. | Yes (1, 3 or 7 days) | Keep. |
| **A-3** App lock | An optional fingerprint or face lock when opening Wandering. | Not yet | Nice for privacy if someone borrows your phone. Small to add. |
| **A-5** Deletion grace period | "Delete my account" waits 7 days so you can change your mind, then deletes everything. | Yes | Keep. |
| **A-6** GPS detail kept 365 days | The full GPS detail of saved journeys is backed up for a year by default (30 days or forever if you choose), then only the simpler path is kept. | Yes | Keep. |

If you're happy, say "Q4: yes" and they become decided. If you'd like S-7, S-8 or A-3 built, say which.

## Q5: iOS

Decided 2026-11-10: **iOS comes once the name and domain are set.** Wandering's code already runs on
iOS (Expo), but iOS background location, App Store review and an Apple Developer account (US$99/year)
wait until then.

## The name

Wandering is the working name. The Android package name (`app.wandering.mobile`) can't change after the
first upload to Google Play, so the name should be final before step 5 of the checklist.

## Email verification

Decided 2026-11-10: **no email-verify step.** People sign up with email and password and stay signed in
on their phone (the session refreshes itself and is stored in the phone's secure storage).

*Trade-off, for the record:* without verification, someone could sign up using an email address that isn't
theirs. They couldn't read that person's data (each account is separate), but the real owner of that
address couldn't then sign up with it until it's freed. Password reset still needs a working email
sender (Resend, checklist step 3). Verification can be switched on later in one setting if it becomes a
problem.
