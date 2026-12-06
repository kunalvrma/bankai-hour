// roll.js — Technique selection. Pure functions, no DOM, no storage.
const DAY = 86400000;
export const WINDOW_DAYS = 14;

// weight = 1 / (1 + minutes_last_14_days / 30); never-done => 1
export const weightFor = minutes => 1 / (1 + minutes / 30);

const whenOf = s => Date.parse(s.finishedAt || s.startedAt);

// Completed minutes only (skipped sessions never count) in the last 14 days.
export function recentMinutes(sessions, activityId, now = Date.now()) {
  const cutoff = now - WINDOW_DAYS * DAY;
  let sum = 0;
  for (const s of sessions) {
    if (s.activityId !== activityId || s.status !== 'completed') continue;
    if (whenOf(s) < cutoff) continue;
    sum += s.activeMinutes || 0;
  }
  return sum;
}

export function lastSession(sessions) {
  let best = null;
  for (const s of sessions) {
    if (!best || Date.parse(s.startedAt) > Date.parse(best.startedAt)) best = s;
  }
  return best;
}

export const PIN_LIMIT = 3;

export const pinnedActivities = activities => activities
  .filter(a => a.enabled && a.pinned)
  .sort((a, b) => (a.pinnedAt || 0) - (b.pinnedAt || 0) || a.name.localeCompare(b.name))
  .slice(0, PIN_LIMIT);

// Steps 1-2 (+ re-roll exclusion + logical-day snooze). If "most recent session" or
// "rest today" would leave the spot empty, each relaxes cleanly so a spot stays usable;
// the first-rolled exclusion never is.
export function candidatePool(activities, sessions, context, excludeIds = [], today = '') {
  const inContext = activities.filter(a => a.enabled && a.context === context);
  const active = today ? inContext.filter(a => a.snoozedDay !== today) : inContext;
  const base = active.length ? active : inContext;
  const ex = new Set(excludeIds);
  let pool = base;
  if (base.length > 1) {
    const last = lastSession(sessions);
    if (last) pool = base.filter(a => a.id !== last.activityId);
  }
  let result = pool.filter(a => !ex.has(a.id));
  if (!result.length) result = base.filter(a => !ex.has(a.id));
  if (!result.length && base !== inContext) result = inContext.filter(a => !ex.has(a.id));
  return result;
}

export function pickWeighted(items, weights, rng = Math.random) {
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rng() * total;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i];
    if (r < 0) return items[i];
  }
  return items[items.length - 1];
}

export function rollActivity({ activities, sessions, context, excludeIds = [], today = '', now = Date.now(), rng = Math.random }) {
  const pool = candidatePool(activities, sessions, context, excludeIds, today);
  if (!pool.length) return null;
  const weights = pool.map(a => weightFor(recentMinutes(sessions, a.id, now)));
  return pickWeighted(pool, weights, rng);
}
