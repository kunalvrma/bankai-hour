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

**Shipping an update:** edit files, then bump `CACHE` in `sw.js` (for example `bankai-hour-v5` to `v6`). The service worker serves from cache first and refreshes in the background, so a new version appears on the second launch after deploy.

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

- **Navigation & gesture back:** Swipe right across the screen (`≥ 20px` from the left edge, or tap the top-left **☰** button) to open the left sidebar for **History**, **Settings**, **How to use**, **About**, and the version badge (`v1.2.0`). Android's Back gesture closes open modals/sidebar first, steps backward through screens cleanly (cancelling unsealed reveals cleanly and stepping `Ready` timer back to `Roll`), and locks `Running`/`Paused` timers until **Complete** or **Skip**.
- **Audio:** `audio.js` preloads and pre-decodes `audio/bankai.mp3` (bundled and pre-cached in `sw.js` `SHELL`) during boot so even the very first **Start** tap plays the Bankai voice clip simultaneously with synthesized Web Audio explosion/blade FX (`BANKAI`, `UNSEAL`, re-roll tick, and zero-timer alerts). Toggling **Bankai & Unseal FX** under **Settings → Audio** silences explosion and UI FX while keeping zero-timer alerts active. Replace `audio/bankai.mp3` anytime to customize the clip.
- **Timer:** stores timestamps, never counts ticks. Pause closes a segment, Resume opens one, elapsed = sum of segments. Closing or reloading mid-session restores it; you get a Resume or Discard prompt first. Hitting zero fires vibration, sound and an in-app message, but does **not** complete the session. Keep going and it counts overtime; tap **Complete** or **Skip** to end it. The screen wake lock is held while running, where supported.
- **Unseal:** picks within your context, skips the last session's Technique, weights by `1 / (1 + minutes_last_14_days / 30)` (completed minutes only). One re-roll per session, never the same as the first.
- **Spirit Rank** = `floor(sqrt(totalMinutes / 30)) + 1`. **Reiatsu** = consecutive local days with a completed session (alive until the end of a day with none; skips neither count nor break it by themselves).
- Seed Techniques load only when the Techniques store is empty on first run. Edit them freely in Settings.

## Files

| File | Role |
|---|---|
| `index.html`, `styles.css` | Shell, screens, swipe drawer, `How to use`, `About`, theme |
| `ui.js` | Entry module: screens, swipe drawer, History API Back routing, animations |
| `audio.js`, `audio/bankai.mp3` | Hybrid FX synthesizer + preloaded/pre-decoded Bankai voice clip |
| `db.js` | IndexedDB wrapper (`bankaihour`) + seed data |
| `roll.js` | Technique selection and weighting |
| `timer.js` | Segment timing, session lifecycle, wake lock, alert |
| `stats.js` | Minutes, Reiatsu, Spirit Rank, history grouping |
| `backup.js` | Telegram send, JSON export, validate + restore |
| `sw.js`, `manifest.webmanifest`, `icons/` | Offline PWA cache (`SHELL`), web manifest, icons |
| `tests.js`, `tests.html`, `package.json` | Unit-style checks (`node tests.js` and browser runner) |
| `README.md`, `CHECKLIST.md`, `docs/` | Setup guide, Android QA checklist, design specs & plans |

## Tests

```bash
node tests.js          # roll weighting, re-roll rules, streak, level, timer math
```

Or open `tests.html` through the local server. Then work through `CHECKLIST.md` on a real Android device.

## Fonts

Headings use a heavy condensed stack (Bebas Neue, Anton, Oswald if installed, then Android's built-in Roboto Condensed). For the exact look everywhere, self-host Anton or Bebas Neue (both OFL) via `@font-face` in `styles.css` and add the file to `SHELL` in `sw.js`.
