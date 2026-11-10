# Background location: Play declaration and video

Google Play requires a declaration and a short video for apps that use location in the background
(`ACCESS_BACKGROUND_LOCATION`). Wandering uses it for three features, each off until the person turns it
on, each with its own explanation screen and a notification that shows the whole time.

## Declaration text (Play Console → App content → Sensitive permissions → Location)

**What is the main purpose of your app?**
> A private travel atlas and journal, with optional location sharing between friends.

**Which features use location in the background?**
> 1. Recording a journey with the screen off: while a person records a journey they started and chose
>    "Keep recording with the screen off", the app keeps drawing their path so it isn't cut off when the
>    phone goes into a pocket. Recording stops when they pause, finish or discard the journey.
> 2. Automatic journeys: if a person turns on "Notice my journeys automatically" in Privacy & data, the
>    app checks their approximate position about once a minute to notice when they set off and arrive,
>    and holds each noticed journey on the phone for them to keep or dismiss. Nothing leaves the phone
>    until they keep it. They can turn it off at any time.
> 3. Live location sharing: while a person shares their location with friends they chose, for a time
>    they chose (15 minutes to until stopped), the app sends their current position so those friends can
>    meet up with them. Only the current position is kept, never a history, and it is deleted when sharing
>    ends.
>
> Each feature is off by default, is explained in a full-screen disclosure before Android asks for
> permission, and shows a persistent notification while it runs.

**Why can't the feature work with foreground-only location?**
> Journeys are recorded and friends meet up while the phone is in a pocket or bag with the screen off.
> Foreground-only location would stop the recording or the sharing as soon as the screen locks. People
> who don't grant background location can still record and share while the app is open.

## Video script (30 to 60 seconds, screen recording of the Android app)

Record on a phone with a test account and made-up data. Use `adb shell screenrecord` or the phone's own
screen recorder, keep the system status bar visible, and keep moving so frames aren't dropped.

1. **0–5 s:** Open Wandering on the Atlas. Tap the compass, then **Start a journey**.
2. **5–15 s:** Turn on **Keep recording with the screen off**. The explanation screen appears: scroll
   slowly through What / When / Why / Who sees it / How it stops. Tap **Continue**.
3. **15–22 s:** Android's permission dialog: choose **While using the app**, then on the next screen
   **Allow all the time**. Back in the app, the switch is on.
4. **22–30 s:** Tap **Start recording**. Pull down the notification shade: "Wandering is recording your
   journey". Lock the screen for 2 seconds, unlock.
5. **30–38 s:** Tap **Finish and save**. The notification disappears.
6. **38–50 s:** Social tab → **Share my location**: choose friends, **15 min**, **Start sharing**. Show the
   "Wandering is sharing your location" notification, then **Stop sharing**.
7. **50–60 s:** Profile → Privacy & data → **Notice my journeys automatically** → the explanation →
   **Keep it off**.

Upload the video unlisted on YouTube and paste the link into the declaration.
