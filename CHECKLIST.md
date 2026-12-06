# Manual test checklist (Android Chrome, deployed HTTPS copy)

**Install and offline**
- [ ] Chrome offers Install; the app opens standalone with the Bankai Hour icon and name.
- [ ] Airplane mode, force-close, reopen: the app loads, plays `audio/bankai.mp3` + explosion FX, and runs offline.

**Navigation, sidebar & audio**
- [ ] Swipe right across the screen (`>= 20px` from left edge, or tap **☰**) opens the left sidebar with **History** emphasized, **Settings**, **How to use**, **About**, and `v1.3.0`; swipe left, tap outside, or press Back closes it without breaking left-edge Android Back.
- [ ] Tapping/holding normal non-input labels and cards does not trigger Android Chrome text selection highlights.
- [ ] Android Back gesture closes the sidebar/modal first, returns cleanly across `Context`, `Roll`, `History`, `Settings`, `How to use`, `About`, and `Timer (Ready)`, and locks active `Running`/`Paused` timers with `"Tap Complete or Skip to finish."`.
- [ ] Very first **Start** tap plays `audio/bankai.mp3` simultaneously with the synthesized explosion and flash; muting **Bankai & Unseal FX** under **Settings → Audio** silences explosion/UI FX while keeping zero-timer alerts active.

**Core flow**
- [ ] First run: Settings lists 16 Techniques (6 Phone only, 6 Room, 4 Gym or outside).
- [ ] Start plays the BANKAI burst, then Context shows three options.
- [ ] Unseal plays the UNSEAL burst, then a Technique slams in with a one-line description.
- [ ] Re-roll works once, gives a different Technique, then the button is disabled.
- [ ] 30/60 toggle changes the clock (30:00 / 60:00) on the Timer screen.
- [ ] Start, Pause, Resume: the clock freezes while paused and continues after.

**Timer integrity**
- [ ] Lock the screen for 2 minutes while running, unlock: elapsed time is correct (not frozen, not doubled).
- [ ] Pause for 2 minutes, Complete: logged minutes exclude the pause.
- [ ] Swipe the app away mid-session, reopen: the Resume or Discard prompt appears before anything else.
- [ ] Use a 30 min session (or temporarily edit `plannedMinutes` via a short test build): at zero you get vibration, sound and the in-app message; the session stays open and counts `+overtime`.
- [ ] Complete logs the right minutes, returns Home, and Minutes, Reiatsu and Spirit Rank update.
- [ ] Skip asks to confirm, logs as skipped, and adds nothing to Minutes or Reiatsu.
- [ ] Screen stays awake while running (no dimming).

**Roll logic**
- [ ] Never the same Technique as your previous session (when 2 or more are enabled).
- [ ] Disable all Techniques in one context: Unseal shows the empty message and a Settings link.
- [ ] Do the same Technique several times: it shows up less often than untouched ones.

**History & Comments**
- [ ] Completing a session opens the optional comment modal (minutes frozen); tapping **Skip** or **Save** logs cleanly and unwinds to Home.
- [ ] Sessions grouped by logical day (matching **Day ends at** in Settings) with minutes per day; skipped entries are struck through.
- [ ] Tapping any row in History lets you add or edit its comment; toggling **Commented only** filters to commented sessions; the latest comment surfaces on Roll/Timer when that Technique returns.
- [ ] Last 30 days shows per-Technique bars.

**Settings and backup**
- [ ] Add, edit (change context), toggle, delete a Technique; deleted names remain in History.
- [ ] Changing **Settings → Schedule → Day ends at** (e.g. `06:00`) persists across reloads and groups after-midnight sessions under the shift day you started.
- [ ] Save Telegram token and numeric Chat ID, then **Backup**: success message and `.json` file arrives in your bot DM or channel.
- [ ] Backup with wrong token: a clear error, no crash. Offline: a clear network error.
- [ ] Download JSON saves a file; Restore with it asks for confirmation and then replaces the data.
- [ ] Restore with a random non-backup JSON: rejected with a reason, data untouched.
- [ ] Reload after saving credentials: token field is still filled (stored on device only).
