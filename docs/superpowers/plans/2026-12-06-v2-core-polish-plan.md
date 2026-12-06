# Bankai Hour v2.0.0 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver `v2.0.0` (max-3 Pinned Focus cards below `UNSEAL`, logical-day `"Rest today"` snooze, `15 / 30 / 60 min` remembered duration, interval bell, opt-in background zero notifications, History bar filter / weekly insights / session delete, audio complete chime + Settings test, Telegram summary caption + overdue nudge, bundled OFL Anton font, and SW update prompt) while refactoring History and Settings views into focused modules.

**Architecture:** Pure domain rules live in `roll.js`, `stats.js`, `timer.js`, `audio.js`, and `backup.js` with full Node unit-test coverage in `tests.js`. UI screens are cleanly split with zero circular imports: `history-view.js` and `settings-view.js` export `initHistoryView(ctx)` and `initSettingsView(ctx)` wired by `ui.js`, keeping `ui.js` focused on routing, drawer gestures, SW update prompt, Home, Roll/Pinned, and Timer execution.

**Tech Stack:** Plain HTML, CSS, vanilla ES modules, IndexedDB (`bankaihour` v1), Web Audio API, History API, Service Worker (`CACHE = 'bankai-hour-v7'`), self-hosted OFL `fonts/anton-latin-400.woff2`.

**Spec:** `docs/superpowers/specs/2026-12-06-v2-core-polish-design.md`

## Global Constraints
- Zero runtime dependencies, zero build step; preserve `DB_VERSION = 1` and full backward compatibility for existing IndexedDB rows and JSON backups.
- Strict TDD for all logic in `roll.js`, `stats.js`, `timer.js`, and `backup.js` (`node tests.js`).
- Keep `360×800` viewport fit invariants (`scrollWidth === clientWidth`) across every new card, badge, bar, and modal.
- `sw.js` `SHELL` must list every static asset including `fonts/anton-latin-400.woff2`, `history-view.js`, and `settings-view.js`, bumping `CACHE` to `'bankai-hour-v7'`.

---

### Task 1: Pure logic (TDD) — Pinned & Snooze (`roll.js`), Insights & Bar IDs (`stats.js`), Interval & Notification (`timer.js`), Caption & Sanitize (`backup.js`)

**Files:**
- Modify: `tests.js`
- Modify: `roll.js`
- Modify: `stats.js`
- Modify: `timer.js`
- Modify: `backup.js`

**Interfaces:**
- Produces from `roll.js`: `candidatePool(activities, sessions, context, excludeIds = [], today = '')`, `rollActivity({ ..., today = '' })`, `pinnedActivities(activities)`.
- Produces from `stats.js`: `perActivity(sessions, now)` items `{ id, name, minutes }`, `weekMinutes(sessions, now = Date.now(), cutoffMinutes = 0)` -> `{ thisWeek, lastWeek }`, `completionStats(sessions)` -> `{ completedCount, skippedCount, rate }`, `isBackupDue(lastBackupAt, sessionCount, now = Date.now(), days = 7)`.
- Produces from `timer.js`: `nextIntervalCount(ms, intervalMin)`, `notifyZero(title, body)`.
- Produces from `backup.js`: `sendToTelegram(summary = '')`, `validateBackup(d)` preserving `pinned`, `pinnedAt`, `snoozedDay` on activities.

- [x] **Step 1: Add failing unit tests in `tests.js`** for snooze filtering + empty-context fallback, `pinnedActivities` max-3 cap & enabled filtering, `perActivity` `id` field, `weekMinutes` shift comparison, `completionStats`, `isBackupDue`, `nextIntervalCount`, and `validateBackup` activity flags.
- [x] **Step 2: Run `node tests.js`** and verify FAIL (`Verify RED`).
- [x] **Step 3: Implement minimal pure code** in `roll.js`, `stats.js`, `timer.js`, and `backup.js`.
- [x] **Step 4: Run `node tests.js`** and verify 100% PASS (`Verify GREEN`).

---

### Task 2: Audio chimes & test helper (`audio.js`) + Self-hosted OFL font (`fonts/anton-latin-400.woff2`) + HTML/CSS (`index.html`, `styles.css`)

**Files:**
- Create: `fonts/anton-latin-400.woff2`
- Modify: `audio.js`
- Modify: `index.html`
- Modify: `styles.css`

**Interfaces:**
- Produces from `audio.js`: `playComplete()`, `playIntervalBell()`, `testBankaiAudio()`.
- Produces DOM hooks in `index.html`: `#h-backup-nudge`, `#r-pinned`, `#r-pinned-list`, `#btn-snooze`, `[data-dur="15|30|60"]` in `#r-controls` and `#t-dur`, `#hist-insights`, `#hist-active-tech`, `#btn-sound-test`, `#interval-bell`, `#btn-notify`, `#pin-count`, `#update-banner`, `v2.0.0` version badges.

- [x] **Step 1: Fetch OFL `anton-latin-400.woff2`** into `fonts/anton-latin-400.woff2` and add `@font-face` (`font-family: "Anton"`) in `styles.css`.
- [x] **Step 2: Add `playComplete()`, `playIntervalBell()`, `testBankaiAudio()`** to `audio.js` with `soundEnabled` & `ac` guards.
- [x] **Step 3: Update `index.html` and `styles.css`** with pinned focus cards below `UNSEAL`, `15 / 30 / 60` controls on Roll + Timer (`Ready`), Snooze button, History insights & filter strip, Settings audio Test / Schedule interval bell / Notifications toggle / Pin badge & controls, overdue backup nudge, update banner, and updated `How to use` / `About` (`v2.0.0`) copy.

---

### Task 3: Extract `history-view.js` & `settings-view.js` and wire `ui.js` + `sw.js` (`bankai-hour-v7`)

**Files:**
- Create: `history-view.js`
- Create: `settings-view.js`
- Modify: `ui.js`
- Modify: `sw.js`

**Interfaces:**
- `initHistoryView(ctx)` accepts `{ $, esc, fmt, ask, promptComment, put, del, load, renderHome, syncDrawerMeta, getState }` and exposes `renderHistory()` + `resetHistoryFilters()`.
- `initSettingsView(ctx)` accepts `{ $, $$, esc, ask, dialog, toast, put, del, load, getSetting, setSetting, renderHome, syncDrawerMeta, checkOpenSession, setSoundEnabled, isSoundEnabled, primeAudio, testBankaiAudio, sendToTelegram, downloadBackup, readBackupFile, restoreBackup, getState, setCutoff }` and exposes `renderSettings()`.

- [x] **Step 1: Create `history-view.js`** implementing weekly comparison (`This week vs Last week`), completion rate, clickable **Last 30 days** bars (`data-actid`), **Commented only** filter + active skill chip clear, inline comment editing, and confirmed session deletion (`del('sessions', s.id)`).
- [x] **Step 2: Create `settings-view.js`** implementing Audio toggle + Test, Schedule (`dayEndTime`, `intervalMinutes`, `notificationsEnabled`), Techniques (`Pinned X/3` enforcement max 3, Pin/Unpin toggle, Snoozed badge + clear snooze, Add/Edit/Delete/Enable), Telegram save, Backup with stats summary caption, Download, and Restore.
- [x] **Step 3: Update `ui.js`** (`APP_VERSION = 'v2.0.0'`, `initHistoryView`, `initSettingsView`, `defaultDuration` persistence, `Timer (Ready)` `15 / 30 / 60`, Pinned launch cards below `UNSEAL`, `"Rest today"` snooze, running interval bell check, background `notifyZero`, `playComplete()` on Complete, overdue backup nudge on Home, and Service Worker update reload prompt).
- [x] **Step 4: Update `sw.js`** (`CACHE = 'bankai-hour-v7'`, `SHELL` includes `fonts/anton-latin-400.woff2`, `history-view.js`, `settings-view.js`, and `notificationclick` handler focusing existing client window).

---

### Task 4: Sync docs (`README.md`, `CHECKLIST.md`) and run full verification + live deploy

**Files:**
- Modify: `README.md`
- Modify: `CHECKLIST.md`

- [x] **Step 1: Update `README.md` & `CHECKLIST.md`** with all `v2.0.0` capabilities, module table (`history-view.js`, `settings-view.js`, `fonts/anton-latin-400.woff2`), and `bankai-hour-v7`.
- [x] **Step 2: Run full test & Chromium `360×800` verification suite** (`node --check *.js`, `node tests.js`, `verify_mp3.mjs`, and `verify_v2.mjs` covering Pinned max-3 + 1-tap counted launch + Reiatsu credit, Snooze `"Rest today"` + shift reset + fallback, `15/30/60` persistence across Roll/Timer Ready, Interval bell spy, Notification toggle guard, History weekly insights + bar filter + delete session + comment edit, Audio complete chime + Test button, Telegram summary caption payload check + backup due nudge, bundled font loaded check, SW `bankai-hour-v7` offline shell + update reload banner, legacy data compatibility, and visual inspection of `360×800` screenshots).
- [x] **Step 3: Commit & push** cleanly to `origin/main` and verify GitHub Pages `"status": "built"`.
