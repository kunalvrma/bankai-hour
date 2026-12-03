# Bankai Hour v1.2.0 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a swipeable left sidebar drawer (emphasized `History`, relocated `Settings`, `How to use`, `About`, version tag), Android Back-gesture routing (removing inline `← Back` buttons), and a hybrid Web Audio + optional `audio/bankai.mp3` explosion sound engine.

**Architecture:** Extract Web Audio logic into a standalone `audio.js` module, wire `timer.js` zero alerts through it, add drawer + `How to use`/`About` markup & Persona-5 styling in `index.html`/`styles.css`, and implement swipe gesture + `History API` (`pushState`/`replaceState`/`popstate`) navigation in `ui.js` while keeping `sw.js` cache-safe when `audio/bankai.mp3` is absent.

**Tech Stack:** Plain HTML, CSS, vanilla JavaScript (ES modules), IndexedDB (`bankaihour` v1), Web Audio API, History API, Service Worker.

**Spec:** `docs/superpowers/specs/2026-12-03-navigation-drawer-back-audio-design.md`

## Global Constraints
- Plain HTML, CSS, and vanilla ES modules; zero frameworks, zero external dependencies, zero build step.
- Offline-first: missing optional `audio/bankai.mp3` must never cause unhandled rejections or break `sw.js` `install`.
- Preserve all `360×800` responsive fit protections and existing roll/streak/timer invariants (`22/22` `tests.js`).

---

### Task 1: Create `audio.js` hybrid sound engine and connect `timer.js`
**Files:**
- Create: `audio.js`
- Modify: `timer.js:99-125`

**Interfaces:**
- Produces from `audio.js`: `preloadBankaiAudio()`, `primeAudio()`, `setSoundEnabled(on)`, `isSoundEnabled()`, `playBankai()`, `playUnseal()`, `playTick()`, `playZeroAlert()`.
- `timer.js` re-exports `primeAudio` and delegates tone synthesis in `alertUser()` to `playZeroAlert()`.

- [x] **Step 1: Write `audio.js`** with safe `typeof window` guards, `preloadBankaiAudio()` validating non-HTML `200 OK` responses before storing `ArrayBuffer`, boot pre-decode via `OfflineAudioContext` with `primeAudio()` fallback, synthesized sub-bass + filtered noise + metallic chime for `playBankai()` (layered with `audio/bankai.mp3` buffer), crystalline sweep for `playUnseal()`, subtle tick for `playTick()`, and 3-note zero alert in `playZeroAlert()`.
- [x] **Step 2: Update `timer.js`** to import `primeAudio` and `playZeroAlert` from `./audio.js`, re-export `primeAudio`, and invoke `playZeroAlert()` inside `alertUser()`.
- [x] **Step 3: Verify syntax and unit tests** (`node --check audio.js timer.js` and `node tests.js`).

---

### Task 2: Update `index.html` and `styles.css` for drawer, top bar, no-back layout, `How to use`, `About`, and sound toggle
**Files:**
- Modify: `index.html`
- Modify: `styles.css`

**Interfaces:**
- Produces DOM hooks `#btn-menu`, `#drawer`, `#drawer-backdrop`, `[data-nav="history|settings|howto|about"]`, `#drawer-hist-meta`, `#app-version`, `#s-howto`, `#s-about`, `#about-version`, and `#btn-sound`.
- Removes all `.back` buttons from `#s-context`, `#s-roll`, `#s-history`, `#s-settings`, and `.bar nav` from `header.bar`.

- [x] **Step 1: Update `index.html`** with `#btn-menu` in `header.bar`, `#drawer` + `#drawer-backdrop`, emphasized `History` slab + `Settings` / `How to use` / `About` + `v1.2.0` footer, `#btn-sound` switch in `#s-settings`, `#s-howto` and `#s-about` sections, and remove all `.back` buttons.
- [x] **Step 2: Update `styles.css`** for `.menu-btn`, left `.bar` alignment, `.drawer` / `.drawer.open` / `.drawer-backdrop` / `.drawer-history` / `.drawer-link` / `.drawer-foot` / `.ver-tag`, `.rowtop` right-alignment, and `.guide-list` / `.about-card` typography inside `360px`.
- [x] **Step 3: Check HTML/CSS layout rules** ensure `body[data-screen=timer] .menu-btn` hides cleanly alongside disabled `.wordmark`.

---

### Task 3: Wire drawer swipe/tap gestures, `History API` back-gesture routing, new screens, and audio in `ui.js` and `sw.js`
**Files:**
- Modify: `ui.js`
- Modify: `sw.js`

**Interfaces:**
- Consumes `audio.js` exports; reads/persists `soundEffects` in IndexedDB `settings`.
- Manages `navDepth`, `drawerOpen`, `activeModalClose`, `history.pushState`/`replaceState`/`popstate`, touch swipe listeners on `#shell`/`#drawer`, and `APP_VERSION = 'v1.2.0'`.

- [x] **Step 1: Update `ui.js`** with `APP_VERSION`, `drawer` open/close + swipe tracking (`x >= 20px` edge-safe threshold), `[data-nav]` routing, `History API` `pushState`/`replaceState`/`popstate` handling (including active `Timer` lock, `Ready` → `Roll`, `Roll` → `Context` with `rollGen++`, modal/drawer close first, and `history.go(-navDepth)` unwind in `closeOut()`).
- [x] **Step 2: Wire audio & settings** in `ui.js`: `preloadBankaiAudio()` and `soundEffects` setting load in `boot()`, `playBankai()` on `#btn-start`, `playUnseal()` on `#btn-unseal`, `playTick()`/`playUnseal()` on `#btn-reroll`, `#btn-sound` switch handler in `renderSettings()`, and `fitTitle()` across `#s-howto` and `#s-about`.
- [x] **Step 3: Update `sw.js`** to include `'audio.js'` and `'audio/bankai.mp3'` in `SHELL`, guard `res.status === 200` on runtime cache writes, and bump `CACHE` to `'bankai-hour-v5'`.

---

### Task 4: Update docs and run full automated + live Chromium verification
**Files:**
- Modify: `README.md`
- Modify: `CHECKLIST.md`

- [x] **Step 1: Update `README.md` & `CHECKLIST.md`** with sidebar/History/How-to/About, Android Back gesture, DM + channel Telegram setup, `audio.js` + bundled `audio/bankai.mp3`, and `v5` cache notes.
- [x] **Step 2: Run checks** (`node tests.js`, `node --check` on all `.js` files) and write/run headless Chromium `360×800` verification script testing swipe open/close, zero `.back` buttons, `popstate` back behavior (drawer, modal, Context, Roll, Timer Ready vs Timer Running lock, post-Complete unwind), `How to use`/`About`/version tag, first-tap `bankai.mp3` decode + FX/mute checks, `SHELL` pre-cache, and `360px` layout fit across every screen.
- [x] **Step 3: Commit & push** to `origin/main` and verify GitHub Pages `"built"` status.
