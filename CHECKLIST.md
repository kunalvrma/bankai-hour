# Manual test checklist (Android Chrome, deployed HTTPS copy)

**Install and offline**
- [ ] Chrome offers Install; the app opens standalone with the Bankai Hour icon, Anton display font, and name.
- [ ] Airplane mode, force-close, reopen: the app loads, renders offline font & UI, plays `audio/bankai.mp3` + explosion FX, and runs offline.

**Navigation, sidebar & audio**
- [ ] Swipe right across the screen (`>= 20px` from left edge, or tap **☰**) opens the left sidebar with **History** emphasized, **Settings**, **How to use**, **About**, and `v2.0.1`; swipe left, tap outside, or press Back closes it without breaking left-edge Android Back.
- [ ] Tapping/holding normal non-input labels and cards does not trigger Android Chrome text selection highlights.
- [ ] Android Back gesture closes the sidebar/modal first, returns cleanly across `Context`, `Roll`, `History`, `Settings`, `How to use`, `About`, and `Timer (Ready)`, and locks active `Running`/`Paused` timers with `"Tap Complete or Skip to finish."`.
- [ ] Very first **Start** tap plays `audio/bankai.mp3` simultaneously with the synthesized explosion and flash; **Test** button under **Settings → Audio** previews audio, and **Complete** plays the seal chime; muting **Bankai & Unseal FX** silences FX while keeping zero-timer alerts active.

**Core flow & Pinned Focus**
- [ ] First run: Settings lists 16 Techniques (6 Phone only, 6 Room, 4 Gym or outside).
- [ ] Pinning up to 3 Techniques in Settings shows `Pinned X/3`; attempting a 4th prompts `"Unpin one first (max 3 pinned)."`.
- [ ] Pinned picks always appear below **Unseal** on Roll (even across different spots, with spot badge + last comment); tapping one opens Timer Ready directly and logs full **Minutes** / **Reiatsu** / **Spirit Rank** credit on Complete.
- [ ] Start plays the BANKAI burst, then Context shows three options.
- [ ] Unseal plays the UNSEAL burst (skipping last session), then a Technique slams in; tapping **Not feeling this? Rest today** hides it until the next logical day (falling back cleanly if all in spot are rested).
- [ ] Re-roll works once, gives a different Technique, then the button is disabled.
- [ ] **15 / 30 / 60 min** toggle works on both Roll and Timer Ready, persists as default duration, and updates the clock.
- [ ] Start, Pause, Resume: the clock freezes while paused and continues after.

**Timer integrity**
- [ ] Lock the screen for 2 minutes while running, unlock: elapsed time is correct (not frozen, not doubled).
- [ ] Optional **Interval bell** (`15` / `30 min`) chimes softly when crossing milestones while running.
- [ ] Opt-in **Zero-time notification** sends a notification on `00:00` when backgrounded in another tab.
- [ ] Pause for 2 minutes, Complete: logged minutes exclude the pause.
- [ ] Swipe the app away mid-session, reopen: the Resume or Discard prompt appears before anything else.
- [ ] Use a session to zero: vibration, sound, optional notification and the in-app message fire; the session stays open and counts `+overtime`.
- [ ] Complete logs the right minutes, returns Home, and Minutes, Reiatsu and Spirit Rank update.
- [ ] Skip asks to confirm, logs as skipped, and adds nothing to Minutes or Reiatsu.
- [ ] Screen stays awake while running (no dimming).

**Roll logic**
- [ ] Never the same Technique as your previous session (when 2 or more are enabled).
- [ ] Disable all Techniques in one context: Unseal shows the empty message and a Settings link while any Pinned picks remain accessible below.
- [ ] Do the same Technique several times: it shows up less often than untouched ones.

**History & Comments**
- [ ] Completing a session freezes minutes, plays chime, and opens the optional comment modal; tapping **Skip** or **Save** logs cleanly and unwinds to Home.
- [ ] Insights cards display **Last 7 days vs prev 7d** minutes and **Completion %**.
- [ ] Sessions grouped by logical day (matching **Day ends at** in Settings) with minutes per day; skipped entries are struck through.
- [ ] Tapping any row in History lets you add/edit its comment or **Delete session** (confirmed); toggling **Commented only** or tapping any **Last 30 days** skill bar filters cleanly; latest comment surfaces on Roll/Timer and Pinned cards.

**Settings and backup**
- [ ] Add, edit (change context), toggle, pin/unpin, wake snoozed, delete a Technique; deleted names remain in History.
- [ ] Changing **Settings → Schedule → Day ends at** (e.g. `06:00`) persists across reloads and groups after-midnight sessions under the shift day you started.
- [ ] Save Telegram token and numeric Chat ID, then **Backup**: success message + `.json` file (with Reiatsu/minutes/session summary caption) arrives in your bot DM or channel; overdue nudge appears on Home after 7+ days without backup and dismisses cleanly.
- [ ] Backup with wrong token: a clear error, no crash. Offline: a clear network error.
- [ ] Download JSON saves a file; Restore with it asks for confirmation and then replaces the data.
- [ ] Restore with a random non-backup JSON: rejected with a reason, data untouched.
- [ ] Reload after saving credentials: token field is still filled (stored on device only).
