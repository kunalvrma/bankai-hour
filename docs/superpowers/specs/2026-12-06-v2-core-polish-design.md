# Bankai Hour v2.0.0 Design: Pinned Focus, Tactile Timing, History Insights & Offline Polish

## Scope
Evolve `Bankai Hour` (`v1.3.0` -> `v2.0.0`) using **Approach A (Modular UI Split + Pure Core Logic)** across all three upgrade tiers while keeping `DB_VERSION = 1`, zero external runtime dependencies, offline-first operation, and 100% compatibility with live user IndexedDB data:

1. **Pinned Focus (max 3) & "Rest today" Snooze** (`roll.js`, `index.html`, `styles.css`, `ui.js`, `settings-view.js`)
   - Pin/unpin up to 3 Techniques in **Settings** (`Pinned X/3` indicator; attempting a 4th prompts `"Unpin one first (max 3 pinned)."`).
   - Always render enabled pinned cards below the `UNSEAL` button on Roll (showing Technique name, spot badge, and latest comment preview regardless of chosen spot).
   - Tapping a pinned card opens **Timer (`Ready`)** immediately using the Technique's own `context`, counting fully toward **Minutes**, **Reiatsu**, **Spirit Rank**, 14-day roll weights, and `lastSession`.
   - Keep `UNSEAL` random rotation completely unchanged; add a **Rest today** control on revealed Roll cards (`snoozedDay = dayKey(now, cutoffMinutes)`), automatically expiring when the user's logical shift day advances (with safe fallback if every item in a context is snoozed, plus clear-snooze in Settings).

2. **`15 / 30 / 60 min`, Interval Bell & Opt-in Zero Notification** (`timer.js`, `audio.js`, `ui.js`, `settings-view.js`, `sw.js`)
   - Expand duration controls to `15 / 30 / 60 min` and persist `defaultDuration` (`settings`). Display the selector both on Roll (revealed) and **Timer (`Ready`)** so 1-tap pinned starts can still adjust duration before starting.
   - Add **Interval bell** (`Off` / `Every 15 min` / `Every 30 min`) in **Settings → Schedule**, firing `playIntervalBell()` + brief vibration once per interval boundary crossed (suppressed at the planned target minute when the zero alert fires).
   - Add **Zero alert notification** opt-in toggle (`notificationsEnabled`) in **Settings → Schedule** requesting `Notification.requestPermission()` only on enable and calling `reg.showNotification(...)` via `sw.js` when crossing `00:00`.

3. **History Insights, Skill Bar Filter, Session Delete & Audio/Backup/Font/SW Polish** (`stats.js`, `audio.js`, `backup.js`, `history-view.js`, `settings-view.js`, `styles.css`, `sw.js`)
   - Add weekly summary (**This week vs Last week** + **Completion ratio**) in History using `dayEndTime` cutoff.
   - Make **Last 30 days** Technique bars clickable to filter History to that skill; tapping a History session row supports both editing its comment and deleting the entry (confirmed).
   - Add `playComplete()` chime on session completion and a **Test** button next to **Bankai & Unseal FX** in Settings.
   - Enrich [`sendToTelegram`](file:///c:/Users/NITRO/KunalV/bankaiHourFinal/backup.js#L20-L40) captions with live summary stats (`Reiatsu`, total minutes, logged sessions) and show a dismissible **"Backup due (7+ days)"** link on Home/Drawer when Telegram is configured and overdue.
   - Self-host OFL `fonts/anton-latin-400.woff2` (`@font-face` `"Anton"` in `styles.css`, pre-cached in `sw.js` `SHELL`) and prompt `"Update ready — tap to reload"` when a new Service Worker version becomes ready.
   - Bump `APP_VERSION` to `'v2.0.0'` and `CACHE` to `'bankai-hour-v7'`.

## Architecture & Module Boundaries
- **`roll.js`**: Adds optional `today = ''` snooze filtering in `candidatePool` / `rollActivity` (relaxing snooze if a context would otherwise be empty) plus `pinnedActivities(activities)`.
- **`stats.js`**: Adds pure functions `weekMinutes(sessions, now, cutoffMinutes)`, `completionStats(sessions)`, and `isBackupDue(lastBackupAt, sessionCount, now, days)`.
- **`timer.js`**: Adds `nextIntervalCount(elapsedMs, intervalMin)` and `notifyZero(title, body)`.
- **`audio.js`**: Adds `playComplete()`, `playIntervalBell()`, and `testBankaiAudio()`.
- **`backup.js`**: Updates `sendToTelegram(summary)` caption formatting and `validateBackup` optional fields (`pinned`, `pinnedAt`, `snoozedDay`).
- **`history-view.js`** *(new)* & **`settings-view.js`** *(new)*: Extracted view/interaction modules keeping `ui.js` focused on routing, drawer gestures, Home/Roll/Timer lifecycle, and SW updates.

## Compatibility & Safety Invariants
- `DB_VERSION` stays `1` on database `bankaihour`; all new fields on `activities` (`pinned`, `pinnedAt`, `snoozedDay`), `sessions` (`comment`), and `settings` (`dayEndTime`, `defaultDuration`, `intervalMinutes`, `notificationsEnabled`, `backupNudgeDismissedDay`) are optional with safe defaults.
- Existing backups without v2 fields validate and restore cleanly via `validateBackup`.
- All screens stay within `360×800` mobile bounds with zero horizontal overflow (`scrollWidth === clientWidth`).
