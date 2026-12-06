// timer.js — timestamp-based timing. Nothing here counts seconds: elapsed time is
// always derived from stored segment timestamps, so throttling/freezing is harmless.
import { getAll, put, del, uuid } from './db.js';
import { primeAudio, playZeroAlert } from './audio.js';

export { primeAudio };

export const elapsedMs = (segments, now = Date.now()) =>
  segments.reduce((sum, g) => sum + Math.max(0, (g.end ?? now) - g.start), 0);

// one decimal place
export const toMinutes = ms => Math.round(ms / 6000) / 10;

export const formatClock = secs => {
  const m = Math.floor(secs / 60), s = secs % 60;
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
};

const closeOpen = (s, now) => {
  const g = s.segments[s.segments.length - 1];
  if (g && g.end === null) g.end = now;
};

export async function getOpenSession() {
  const all = await getAll('sessions');
  return all
    .filter(s => s.status === 'running' || s.status === 'paused')
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0] || null;
}

// Persisted on every state change below, so a reload restores the session.
export async function createSession({ activity, context, plannedMinutes, rerollUsed }) {
  if (await getOpenSession()) throw new Error('A session is already open. Resume or discard it first.');
  const now = Date.now();
  const s = {
    id: uuid(), activityId: activity.id, activityName: activity.name, context, plannedMinutes,
    segments: [{ start: now, end: null }], activeMinutes: 0, status: 'running',
    rerollUsed: !!rerollUsed, startedAt: new Date(now).toISOString(), finishedAt: null,
  };
  await put('sessions', s);
  return s;
}

export async function pauseSession(s, now = Date.now()) {
  if (s.status !== 'running') return s;
  closeOpen(s, now);
  s.status = 'paused';
  await put('sessions', s);
  return s;
}

export async function resumeSession(s, now = Date.now()) {
  if (s.status !== 'paused') return s;
  s.segments.push({ start: now, end: null });
  s.status = 'running';
  await put('sessions', s);
  return s;
}

export async function finishSession(s, status, now = Date.now()) {
  closeOpen(s, now);
  s.activeMinutes = toMinutes(elapsedMs(s.segments, now));
  s.status = status; // 'completed' | 'skipped'
  s.finishedAt = new Date(now).toISOString();
  await put('sessions', s);
  return s;
}

// Skip before the timer was ever started: log a zero-minute skipped session.
export async function logSkipped({ activity, context, plannedMinutes, rerollUsed }) {
  const now = new Date().toISOString();
  const s = {
    id: uuid(), activityId: activity.id, activityName: activity.name, context, plannedMinutes,
    segments: [], activeMinutes: 0, status: 'skipped', rerollUsed: !!rerollUsed,
    startedAt: now, finishedAt: now,
  };
  await put('sessions', s);
  return s;
}

export const discardSession = id => del('sessions', id);

// ---- Screen Wake Lock (where supported) ----
let sentinel = null;
let wanted = false;
async function acquire() {
  if (!wanted || sentinel || typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
  try {
    sentinel = await navigator.wakeLock.request('screen');
    sentinel.addEventListener('release', () => { sentinel = null; });
  } catch { /* denied or unsupported: timer still works */ }
}
export function keepAwake(on) {
  wanted = on;
  if (on) acquire();
  else if (sentinel) { sentinel.release().catch(() => {}); sentinel = null; }
}
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') acquire(); });
}

export const nextIntervalCount = (ms, intervalMin) =>
  intervalMin > 0 && ms > 0 ? Math.floor(ms / (intervalMin * 60000)) : 0;

// ---- Alert: vibration + sound + optional background notification ----
export function alertUser() {
  try { if (navigator.vibrate) navigator.vibrate([400, 150, 400, 150, 800]); } catch { /* ignore */ }
  playZeroAlert();
}

export async function notifyZero(title, body) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return false;
  try {
    const reg = typeof navigator !== 'undefined' && navigator.serviceWorker
      ? await navigator.serviceWorker.ready
      : null;
    if (reg && reg.showNotification) {
      await reg.showNotification(title, { body, icon: 'icons/icon-192.png', tag: 'bankai-zero', renotify: true });
      return true;
    }
    new Notification(title, { body, icon: 'icons/icon-192.png', tag: 'bankai-zero' });
    return true;
  } catch {
    return false;
  }
}
