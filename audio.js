// audio.js — hybrid FX + ./audio/bankai.mp3 voice clip, pre-decoded on boot. Zero external dependencies.
const BANKAI_CLIP = './audio/bankai.mp3';

let ac = null;
let rawClip = null;
let clipBuffer = null;
let clipOffset = 0;
let decodeStarted = false;
let soundEnabled = true;

function ctx() {
  if (typeof window === 'undefined') return null;
  const C = window.AudioContext || window.webkitAudioContext;
  if (!C) return null;
  ac = ac || new C();
  return ac;
}

export function setSoundEnabled(on) { soundEnabled = !!on; }
export function isSoundEnabled() { return soundEnabled; }

export async function preloadBankaiAudio() {
  if (typeof fetch !== 'function') return false;
  try {
    const res = await fetch(BANKAI_CLIP, { cache: 'default' });
    const ct = (res.headers?.get('content-type') || '').toLowerCase();
    // Ignore 404 or SPA HTML fallback pages so missing optional clip never breaks audio decode.
    if (!res.ok || ct.includes('text/html')) return false;
    rawClip = await res.arrayBuffer();
    decodeLoaded();
    return true;
  } catch {
    return false;
  }
}

function decodeLoaded() {
  if (!rawClip || decodeStarted || typeof window === 'undefined') return;
  const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const decoder = ac || (Off ? new Off(1, 1, 44100) : null);
  if (!decoder) return;
  decodeStarted = true;
  decoder.decodeAudioData(rawClip.slice(0))
    .then(buf => {
      clipBuffer = buf;
      clipOffset = leadingSilenceOffset(buf);
    })
    .catch(() => { decodeStarted = false; clipBuffer = null; clipOffset = 0; });
}

function leadingSilenceOffset(buf) {
  const ch = buf.getChannelData(0);
  const limit = Math.min(ch.length, Math.floor(buf.sampleRate * 0.15));
  for (let i = 0; i < limit; i++) {
    if (Math.abs(ch[i]) > 0.015) return Math.max(0, i - 64) / buf.sampleRate;
  }
  return 0;
}

export function primeAudio() {
  try {
    const c = ctx();
    if (!c) return;
    if (c.state === 'suspended') c.resume().catch(() => {});
    if (rawClip && !decodeStarted) decodeLoaded();
  } catch { /* no audio */ }
}

function noiseBurst(c, t, dur, fStart, fEnd, peak) {
  const len = Math.max(1, Math.floor(c.sampleRate * dur));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource();
  src.buffer = buf;
  const filter = c.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = 1.6;
  filter.frequency.setValueAtTime(fStart, t);
  filter.frequency.exponentialRampToValueAtTime(fEnd, t + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(filter).connect(g).connect(c.destination);
  src.start(t);
  src.stop(t + dur + 0.02);
}

function tone(c, type, f0, f1, start, dur, peak) {
  const o = c.createOscillator(), g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, start);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, start + dur);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(peak, start + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  o.connect(g).connect(c.destination);
  o.start(start);
  o.stop(start + dur + 0.02);
}

export function playBankai() {
  if (!soundEnabled) return;
  primeAudio();
  if (!ac) return;
  try {
    const t = ac.currentTime;
    const hasClip = !!clipBuffer;
    if (hasClip) {
      const src = ac.createBufferSource();
      const g = ac.createGain();
      src.buffer = clipBuffer;
      g.gain.value = 0.9;
      src.connect(g).connect(ac.destination);
      src.start(t, clipOffset);
    }
    const scale = hasClip ? 0.45 : 1;
    tone(ac, 'sine', 135, 34, t, 0.48, 0.36 * scale);
    noiseBurst(ac, t, 0.42, 2200, 180, 0.24 * scale);
    tone(ac, 'triangle', 1320, 1280, t + 0.03, 0.38, 0.09 * scale);
    tone(ac, 'sine', 1980, 1940, t + 0.03, 0.42, 0.06 * scale);
  } catch { /* ignore */ }
}

export function playUnseal() {
  if (!soundEnabled) return;
  primeAudio();
  if (!ac) return;
  try {
    const t = ac.currentTime;
    tone(ac, 'triangle', 330, 990, t, 0.18, 0.18);
    noiseBurst(ac, t + 0.02, 0.18, 3200, 600, 0.16);
    tone(ac, 'sine', 1568, 1520, t + 0.07, 0.34, 0.12);
  } catch { /* ignore */ }
}

export function playTick() {
  if (!soundEnabled) return;
  primeAudio();
  if (!ac) return;
  try {
    tone(ac, 'sine', 920, 520, ac.currentTime, 0.025, 0.06);
  } catch { /* ignore */ }
}

export function playComplete() {
  if (!soundEnabled) return;
  primeAudio();
  if (!ac) return;
  try {
    const t = ac.currentTime;
    tone(ac, 'triangle', 587, 587, t, 0.14, 0.14);
    tone(ac, 'triangle', 880, 1175, t + 0.08, 0.28, 0.16);
  } catch { /* ignore */ }
}

export function playIntervalBell() {
  if (!soundEnabled) return;
  primeAudio();
  if (!ac) return;
  try {
    const t = ac.currentTime;
    tone(ac, 'sine', 880, 1320, t, 0.24, 0.12);
    if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate([120]);
  } catch { /* ignore */ }
}

export function testBankaiAudio() {
  if (!soundEnabled) return false;
  playBankai();
  return true;
}

export function playZeroAlert() {
  if (!ac) return;
  try {
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    const t = ac.currentTime;
    [0, 0.32, 0.64].forEach((d, i) => {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'square';
      o.frequency.value = i === 2 ? 880 : 587;
      g.gain.setValueAtTime(0.0001, t + d);
      g.gain.exponentialRampToValueAtTime(0.25, t + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.26);
      o.connect(g).connect(ac.destination);
      o.start(t + d);
      o.stop(t + d + 0.3);
    });
  } catch { /* ignore */ }
}
