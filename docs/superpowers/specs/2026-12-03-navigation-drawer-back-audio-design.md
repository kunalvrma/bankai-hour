# Bankai Hour v1.2.0 Design: Swipe Sidebar, Back-Gesture Routing & Hybrid Audio

## Scope
Upgrade the shipped `Bankai Hour` PWA with four tightly scoped UX and audio enhancements while preserving the Persona-5/Bleach visual system, offline-first zero-dependency vanilla JS architecture, and all v1 data/timer/roll invariants:
1. **Swipeable left sidebar drawer** containing an emphasized **History** entry, relocated **Settings**, **How to use**, **About**, and a **version tag** (`v1.2.0`).
2. **Cleaner top bar** containing only the `☰` menu trigger and `Bankai Hour` wordmark.
3. **Android system Back-gesture navigation** (`History API` + `popstate`) replacing all inline `← Back` buttons.
4. **Hybrid audio subsystem (`audio.js`)** playing the bundled `audio/bankai.mp3` voice clip (pre-decoded at boot) layered with synthesized Web Audio explosion & blade FX simultaneously with `BANKAI` and `UNSEAL` bursts, plus a **Bankai & Unseal FX** (`#btn-sound`) toggle in Settings.

## Architecture & Boundaries
- **`audio.js`** *(new)*: Owns `AudioContext` lifecycle, `./audio/bankai.mp3` `ArrayBuffer` preload and `OfflineAudioContext` decode on boot (with lazy `AudioContext` fallback in `primeAudio()`), `playBankai()`, `playUnseal()`, `playTick()`, `playZeroAlert()`, and `soundEnabled` state. Guards non-audio/404 HTML responses on preload so missing clips fail silently.
- **`timer.js`**: Keeps timestamp-segment timing, Wake Lock (`keepAwake`), and `alertUser()` vibration, delegating `primeAudio` / `playZeroAlert` to `audio.js` while preserving existing exported symbols.
- **`index.html` & `styles.css`**:
  - Top bar (`header.bar`) holds `#btn-menu` (`☰`) + `.wordmark`.
  - Left drawer (`aside#drawer` + `#drawer-backdrop`) holds emphasized `.drawer-history` slab, secondary `.drawer-link` items (`Settings`, `How to use`, `About`), and `.drawer-foot` with `#app-version` (`v1.2.0`).
  - Removes all `.back` buttons from screens; adds `#s-howto` and `#s-about` screens and `#btn-sound` switch in `#s-settings`.
  - All drawer/new-screen typography respects the `360px` viewport fit rules (`overflow-wrap: anywhere`, responsive `.screen-title`, zero horizontal overflow).
- **`ui.js`**:
  - **Drawer & gestures:** Opens via rightward swipe (`dx > 52px`, `|dx| > |dy| * 1.5`, starting at `x >= 20px` outside inputs so Android's native left-edge system Back gesture is not hijacked) or tapping `#btn-menu`; closes via leftward swipe (`dx < -45px`), backdrop tap, nav selection, or Back gesture. Locked on `timer`.
  - **History API Back routing:** Tracks `navDepth` synced with `history.pushState`/`replaceState` and `popstate`:
    - Modals (except mandatory startup recovery, which re-arms guard state) and the open drawer close first on Back.
    - `History`, `Settings`, `How to use`, `About`, `Context` → `Home`; `Roll` → `Context` (cancelling in-flight `unseal()` via `rollGen++`); `Timer (Ready)` → `Roll`.
    - `Timer (Running/Paused)` re-arms a guard state on `popstate` and shows `"Tap Complete or Skip to finish."`.
    - Completing or skipping a session unwinds `history.go(-navDepth)` back to `Home (depth 0)` so subsequent Back on `Home` cleanly exits/minimizes the PWA.
- **`sw.js`**: Includes `audio.js` and `audio/bankai.mp3` in `SHELL`, sets `CACHE` to `'bankai-hour-v5'`, and restricts runtime caching to `res.status === 200` (so partial `206` media responses never fail `Cache.put()`).

## Verification
- `node tests.js` (`22/22`) + `node --check` on all `.js` files.
- Headless Chromium (`360×800`) verification covering: zero `.back` buttons, swipe/button drawer open & close, `History` emphasis, `How to use` & `About` + version tag, Settings `Bankai & Unseal FX` persistence, `popstate` Back routing across every screen (including `Timer Ready` vs `Timer Running` lock and post-Complete depth unwind), Web Audio verification on first-tap `audio/bankai.mp3` + `BANKAI`/`UNSEAL`/mute, `SHELL` pre-caching, and `<= 360px` layout bounds.
