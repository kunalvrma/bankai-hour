# Bankai Hour

*Unleash your final form, one hour at a time.*

A single-user, offline-first PWA. When you're bored, tap **Start**, pick where you are, **Unseal** a Technique, and run a timer. Active time is logged to IndexedDB on your device. No backend, no framework, no build step.

## Run locally

ES modules and service workers need `http://`, not `file://`. From this folder:

```bash
python3 -m http.server 8080      # or: npx serve .
```

Open `http://localhost:8080`. To test on your phone, use your computer's LAN IP (`http://192.168.x.x:8080`). Installability and the service worker need HTTPS, except on `localhost`, so test install on a deployed copy.

## Deploy (static files, free)

**GitHub Pages:** push this folder to a repo, then Settings, Pages, deploy from the `main` branch root. The app works under a sub-path (`/repo-name/`) because every URL is relative.

**Netlify:** drag the folder onto app.netlify.com/drop, or connect the repo with no build command and publish directory `.`.

**Shipping an update:** edit files, then bump `CACHE` in `sw.js` (for example `bankai-hour-v9` to `v10`). The service worker serves from cache first, activates updates automatically, and prompts open tabs with **Update ready — tap to reload**.

## Install on Android

1. Open the deployed HTTPS URL in Chrome.
2. Menu (three dots), **Install app** (or **Add to Home screen**).
3. Launch it from the home screen icon. It runs standalone and works offline after the first load.

## Telegram backup setup (manual, optional)

1. In Telegram, message **@BotFather**, send `/newbot`, and copy the bot token.
2. Connect either a direct DM (simplest) or a private channel:
   - **Direct DM:** open your bot in Telegram and send `/start`.
   - **Private channel:** create a channel, add your bot as an **administrator** with permission to post, and send any message in the channel.
3. Open `https://api.telegram.org/bot<TOKEN>/getUpdates` in your browser and find `chat.id` (a positive integer like `123456789` for a DM, or `-100xxxxxxxxxx` for a private channel).
4. In the app: swipe right (or tap **☰**) → **Settings → Telegram**, paste the bot token and **only the numeric Chat ID** (not the surrounding JSON block), then tap **Save credentials**.
5. **Settings → Backup → Backup** sends `bankaihour-backup-YYYY-MM-DD.json` to that chat. **Download JSON** saves a local copy. **Restore from file** validates, asks for confirmation, then replaces all data.

**Security notes**
- The bot token and chat ID are stored in IndexedDB **on your own device**. They are never in the source code or the repo.
- The backup file contains all stores, **including those credentials**. Treat exported backup files as sensitive. If a token ever leaks, revoke it with BotFather (`/revoke`).
- Backup is manual only. Nothing is sent automatically.

## How it behaves

- **Navigation & gesture back:** Swipe right across the screen (`≥ 20px` from the left edge, or tap the top-left **☰** button) to open the left sidebar for **History**, **Settings**, **How to use**, **About**, and the version badge (`v2.0.2`). Android's Back gesture closes open modals/sidebar first, steps backward through screens cleanly (cancelling unsealed reveals cleanly and stepping `Ready` timer back to `Roll`), and locks `Running`/`Paused` timers until **Complete** or **Skip**. UI chrome disables accidental browser text selection while keeping form fields selectable.
- **Pinned Focus & "Rest today":** Pin up to 3 enabled Techniques in **Settings**. All pinned picks always appear below `UNSEAL` on the Roll screen (showing spot badge and last comment) for 1-tap start straight into **Timer (`Ready`)**, counting identically toward **Minutes**, **Reiatsu**, **Spirit Rank**, and 14-day roll weights. `UNSEAL` keeps its weighted anti-repeat rotation untouched; tapping **Not feeling this? Rest today** hides a pull for the current logical day (auto-resetting at **Day ends at**).
- **Audio & Timing:** `audio.js` preloads and pre-decodes `audio/bankai.mp3` (bundled in `sw.js` `SHELL`) on boot for first-tap **Start** sync, plays `UNSEAL` / tick / completion chimes, and offers a **Test** button under **Settings → Audio**. Choose **15, 30, or 60 min** (remembered across launches), configure optional **Interval bells** (`Off`, `15 min`, `30 min`), and opt into **Zero-time notifications** (`Notification` API via `sw.js`) for background tab alerts.
- **Night-shift day boundary:** **Settings → Schedule → Day ends at** defaults to `00:00` (midnight). Setting an earlier/morning cutoff such as `06:00` shifts late-night sessions before that time to the previous logical day across **Home** today minutes, **Reiatsu** streaks, **Last 7 days** insights, **History** day groups, and **Rest today** snooze without altering stored timestamps.
- **History, comments & delete:** Tapping **Complete** immediately logs the session, chimes, and opens an optional 1-field comment prompt (**Skip** or **Save**). **History** displays **Last 7 days vs prev 7d** and **Completion %**, clickable **Last 30 days** skill bars to filter by Technique, a **Commented only** toggle, inline comments, and tap-to-edit/delete per row. The latest comment for a Technique surfaces automatically next time it appears on Roll/Timer.
- **Telegram summary & overdue nudge:** Backups include a live summary caption (`Reiatsu · min · sessions`); if Telegram is configured and no backup was sent for 7+ days after logging sessions, **Home** shows a dismissible **Backup due** nudge.
- **Timer:** stores timestamps, never counts ticks. Pause closes a segment, Resume opens one, elapsed = sum of segments. Closing or reloading mid-session restores it; you get a Resume or Discard prompt first. Hitting zero fires vibration, sound, optional notification, and an in-app message, but does **not** complete the session. Keep going and it counts overtime; tap **Complete** or **Skip** to end it. The screen wake lock is held while running, where supported.
- **Unseal:** picks within your context, excludes today's snoozed Techniques (falling back cleanly if all are snoozed) and skips the last session's Technique, weighting by `1 / (1 + minutes_last_14_days / 30)` (completed minutes only). One re-roll per session, never the same as the first.
- **Spirit Rank** = `floor(sqrt(totalMinutes / 30)) + 1`. **Reiatsu** = consecutive logical days (respecting **Day ends at**) with a completed session (alive until the end of a day with none; skips neither count nor break it by themselves).
- Seed Techniques load only when the Techniques store is empty on first run. Edit them freely in Settings.

## Files

| File | Role |
|---|---|
| `index.html`, `styles.css` | Shell, screens, swipe drawer, Pinned Focus UI, `How to use`, `About`, theme |
| `ui.js` | Entry module: routing, swipe drawer, Home/nudge, Roll/Pinned, Timer, SW update prompt |
| `history-view.js` | History weekly insights, clickable 30-day bars, filters, comment/delete modal |
| `settings-view.js` | Audio test, schedule/interval/notifications, Pins/snooze/CRUD, Telegram/JSON backup |
| `audio.js`, `audio/bankai.mp3` | Hybrid FX synthesizer, complete/interval chimes & pre-decoded Bankai voice clip |
| `fonts/anton-latin-400.woff2` | Self-hosted OFL condensed display font (`Anton`) cached offline |
| `db.js` | IndexedDB wrapper (`bankaihour` v1) + seed data |
| `roll.js` | Technique selection, weighting, snooze & max-3 pinned helper |
| `timer.js` | Segment timing, session lifecycle, interval count, wake lock, alert/notification |
| `stats.js` | Minutes, Reiatsu, Spirit Rank, 7d comparison, completion stats, history grouping |
| `backup.js` | Telegram send with summary caption, JSON export, validate + restore |
| `sw.js`, `manifest.webmanifest`, `icons/` | Offline PWA cache (`SHELL`), notification click handler, manifest, icons |
| `tests.js`, `tests.html`, `package.json` | Unit-style checks (`npm test` / `node tests.js` and browser runner) |
| `AGENTS.md`, `README.md`, `CHECKLIST.md`, `docs/` | Developer/agent invariants, setup guide, Android QA checklist, specs & plans |

## Tests

```bash
npm test               # or: node tests.js (roll weighting, pins/snooze, shift days, streak, level, timer & backup math)
npm run check          # syntax-checks every *.js file
```

Or open `tests.html` through the local server. Then work through `CHECKLIST.md` on a real Android device.

## Fonts

Display headings, wordmark, and timer digits self-host OFL **Anton** (`fonts/anton-latin-400.woff2`) via `@font-face` in `styles.css`, pre-cached in `sw.js` `SHELL` with condensed system fallbacks (`Bebas Neue`, `Oswald`, `Roboto Condensed`).
