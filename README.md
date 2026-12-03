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

**Shipping an update:** edit files, then bump `CACHE` in `sw.js` (`bankai-hour-v1` to `v2`). The service worker serves from cache first and refreshes in the background, so a new version appears on the second launch after deploy.

## Install on Android

1. Open the deployed HTTPS URL in Chrome.
2. Menu (three dots), **Install app** (or **Add to Home screen**).
3. Launch it from the home screen icon. It runs standalone and works offline after the first load.

## Telegram backup setup (manual, optional)

1. In Telegram, message **@BotFather**, send `/newbot`, and copy the bot token.
2. Create a **private channel** and add your bot as an **administrator** (it needs permission to post).
3. Get the chat ID: for a private channel it looks like `-100xxxxxxxxxx`. Forward a channel post to a bot like @RawDataBot, or open `https://api.telegram.org/bot<TOKEN>/getUpdates` after posting something in the channel and read `chat.id`. A public channel's `@username` also works.
4. In the app: **Settings, Telegram**, paste the token and chat ID, **Save credentials**.
5. **Settings, Backup, Backup** sends `bankaihour-backup-YYYY-MM-DD.json` to the channel. **Download JSON** saves a local copy. **Restore from file** validates, asks for confirmation, then replaces all data.

**Security notes**
- The bot token and chat ID are stored in IndexedDB **on your own device**. They are never in the source code or the repo.
- The backup file contains all stores, **including those credentials**. Keep the channel private. If it ever leaks, revoke the token with BotFather (`/revoke`).
- Backup is manual only. Nothing is sent automatically.

## How it behaves

- **Navigation & gesture back:** Swipe right anywhere on screen (or tap the top-left menu icon) to open the left sidebar for **History**, **Settings**, **How to use**, **About**, and the app version. Android's Back gesture steps back through overlays and screens cleanly instead of closing the app (active running/paused timers stay protected until **Complete** or **Skip**).
- **Audio:** `audio.js` plays synthesized Web Audio impact/blade FX on **BANKAI** and **UNSEAL** bursts. To play a custom voice/explosion clip simultaneously with the **BANKAI** burst, place an MP3 file at `audio/bankai.mp3` (automatically runtime-cached offline on first load). Toggle FX in **Settings → Audio**.
- **Timer:** stores timestamps, never counts ticks. Pause closes a segment, Resume opens one, elapsed = sum of segments. Closing or reloading mid-session restores it; you get a Resume or Discard prompt first. Hitting zero fires vibration, sound and an in-app message, but does **not** complete the session. Keep going and it counts overtime; tap **Complete** or **Skip** to end it. The screen wake lock is held while running, where supported.
- **Unseal:** picks within your context, skips the last session's Technique, weights by `1 / (1 + minutes_last_14_days / 30)` (completed minutes only). One re-roll per session, never the same as the first.
- **Spirit Rank** = `floor(sqrt(totalMinutes / 30)) + 1`. **Reiatsu** = consecutive local days with a completed session (alive until the end of a day with none; skips neither count nor break it by themselves).
- Seed Techniques load only when the Techniques store is empty on first run. Edit them freely in Settings.

## Files

| File | Role |
|---|---|
| `index.html`, `styles.css` | Shell, screens, sidebar drawer, theme |
| `ui.js` | Entry module: screens, swipe drawer, Back routing, animations |
| `audio.js` | Hybrid FX + optional `audio/bankai.mp3` preloader & synthesis |
| `db.js` | IndexedDB wrapper + seed data |
| `roll.js` | Technique selection and weighting |
| `timer.js` | Segment timing, session lifecycle, wake lock, alert |
| `stats.js` | Minutes, Reiatsu, Spirit Rank, history grouping |
| `backup.js` | Telegram send, JSON export, validate + restore |
| `sw.js`, `manifest.webmanifest`, `icons/` | PWA (placeholder icons: replace anytime) |
| `tests.js`, `tests.html` | Unit-style checks |

## Tests

```bash
node tests.js          # roll weighting, re-roll rules, streak, level, timer math
```

Or open `tests.html` through the local server. Then work through `CHECKLIST.md` on a real Android device.

## Fonts

Headings use a heavy condensed stack (Bebas Neue, Anton, Oswald if installed, then Android's built-in Roboto Condensed). For the exact look everywhere, self-host Anton or Bebas Neue (both OFL) via `@font-face` in `styles.css` and add the file to `SHELL` in `sw.js`.
