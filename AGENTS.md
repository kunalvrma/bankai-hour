# Agent & Developer Guide (`Bankai Hour`)

Self-contained reference for maintaining or extending this repository without prior thread context.

## Architecture & Constraints

- **Zero build step / zero dependencies:** Plain HTML, CSS, and browser ES modules served directly from `main` root (`https://kunalvrma.github.io/bankai-hour/`). Keep every URL relative (`./`) so sub-path hosting keeps working.
- **UI module boundaries (no circular imports):**
  - `ui.js` owns boot, drawer gestures, `History API` routing, Home + overdue backup nudge, Context, Roll + Pinned Focus launch, Timer, Service Worker update banner (`#update-banner`), and `APP_VERSION`.
  - `history-view.js` (`initHistoryView(ctx)`) and `settings-view.js` (`initSettingsView(ctx)`) receive shared helpers and `getState()` from `ui.js` rather than importing `ui.js`.
  - Pure logic stays DOM-free and unit-tested in `roll.js`, `stats.js`, `timer.js`, and `backup.js`.

## IndexedDB Contract (`bankaihour`, `DB_VERSION = 1`)

Users store live sessions on-device in Chrome PWA storage. **Never** make destructive schema changes or wipe stores on upgrade. Any new fields must be optional with safe defaults and handled in `backup.js` `validateBackup()`:

- **`activities`** (`keyPath: 'id'`):
  `{ id, name, description, context ('phone'|'room'|'outside'), enabled, createdAt, pinned?, pinnedAt?, snoozedDay? ('YYYY-MM-DD') }`
- **`sessions`** (`keyPath: 'id'`):
  `{ id, activityId, activityName, context, plannedMinutes, segments: [{ start, end }], activeMinutes, status ('running'|'paused'|'completed'|'skipped'), rerollUsed, startedAt, finishedAt, comment? }`
- **`settings`** (`keyPath: 'key'`): `{ key, value }` for:
  - `dayEndTime` (`"HH:MM"`, default `"00:00"` — logical day rollover for night shifts)
  - `soundEffects` (`boolean`, default `true`)
  - `defaultDuration` (`15 | 30 | 60`, default `30`)
  - `intervalMinutes` (`0 | 15 | 30`, default `0`)
  - `notificationsEnabled` (`boolean`, default `false`)
  - `telegramBotToken`, `telegramChatId`, `lastBackupAt` (ISO string)
  - `backupNudgeDismissedDay` (`"YYYY-MM-DD"`)

## Service Worker Rules (`sw.js`)

- Keep `SHELL` synchronized with every HTML/CSS/JS/font/audio/icon asset (`history-view.js`, `settings-view.js`, `fonts/anton-latin-400.woff2`, `audio/bankai.mp3`, icons). A single missing file rejects `cache.addAll()`.
- Always bump `CACHE` (currently `'bankai-hour-v9'`) when shipping UI or asset changes (`APP_VERSION` lives in `ui.js` + `index.html`).
- Preserve both fetch guards in `sw.js`:
  - Skip cross-origin requests (`api.telegram.org` uploads must never be intercepted).
  - Cache only `res.status === 200` (avoids Chrome `Cache.put()` errors on `206` media responses).

## Critical Behavioral & Layout Invariants

- **Timestamp integrity:** Elapsed time in `timer.js` derives strictly from open/closed `segments` timestamps; never count `setInterval` ticks. Crossing `00:00` must never auto-complete a session.
- **Navigation & gesture safety (`ui.js`):**
  - Left-edge swipes (`sx < 20`) are ignored so Android's system Back edge gesture is never hijacked.
  - `Running` / `Paused` timers stay locked on `popstate` until **Complete** or **Skip**.
  - Programmatic `history.back()` / `history.go(-steps)` increments `ignorePops`, and `dialog()` awaits its own `popstate` before resolving so chained `dialog()` → `closeOut()` (`#t-complete`, `#t-skip`) never race.
- **Audio (`audio.js`):** `preloadBankaiAudio()` ignores non-audio / `text/html` fallback responses and pre-decodes `./audio/bankai.mp3` via `OfflineAudioContext` on boot (falling back to `AudioContext` in `primeAudio()`) so the first **Start** tap plays the voice clip cleanly. Zero-timer alerts remain active even when FX are muted.
- **Pinned & Snooze rules (`roll.js`):** `PIN_LIMIT` is `3` enabled Techniques. `pinnedActivities()` launches straight to Timer Ready with full stats/Reiatsu credit, while `UNSEAL` keeps its weighted 14-day + last-session exclusion intact. Snoozing (`snoozedDay`) compares against `dayKey(now, dayCutoff)` and relaxes cleanly if a spot would otherwise be empty.
- **Mobile viewport (`360×800`):** Keep `#app.scrollWidth === clientWidth` across all screens (watch `.time-kanji` / `.rank-big` right offsets and dynamic `fitStart` / `fitTitle` / `fitCtx` / `fitTech` / `fitClock` scalers). `body` sets `user-select: none` while `input, textarea, select` re-enable `user-select: text`.

## Verification Before Pushing

```bash
npm test      # runs node tests.js (all pure domain, shift-day, roll, timer & backup checks)
npm run check # syntax-checks every *.js module
```

Serve locally over HTTP (`python3 -m http.server 8080` or `npx serve .` — required for ES modules & SW), verify UI flows at `360×800` with zero console errors, and follow `CHECKLIST.md` for Android hardware checks.
