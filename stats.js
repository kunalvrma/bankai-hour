// stats.js — derived numbers. Pure functions. Only COMPLETED sessions count.
const DAY = 86400000;
const whenOf = s => s.finishedAt || s.startedAt;

// Local calendar date as YYYY-MM-DD (device timezone).
export const dayKey = d => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};
const prevDay = key => {
  const [y, m, d] = key.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d - 1)); // DST-safe
};

const completed = sessions => sessions.filter(s => s.status === 'completed');

export const totalMinutes = sessions =>
  completed(sessions).reduce((n, s) => n + (s.activeMinutes || 0), 0);

export const todayMinutes = (sessions, now = Date.now()) => {
  const today = dayKey(now);
  return completed(sessions)
    .filter(s => dayKey(whenOf(s)) === today)
    .reduce((n, s) => n + (s.activeMinutes || 0), 0);
};

// Consecutive local days with >=1 completed session. Alive if today has none yet
// but yesterday had one. Skipped sessions neither count nor break it by themselves.
export function streak(sessions, now = Date.now()) {
  const days = new Set(completed(sessions).map(s => dayKey(whenOf(s))));
  let cursor = dayKey(now);
  if (!days.has(cursor)) {
    cursor = prevDay(cursor);
    if (!days.has(cursor)) return 0;
  }
  let n = 0;
  while (days.has(cursor)) { n++; cursor = prevDay(cursor); }
  return n;
}

// level = floor(sqrt(totalMinutes / 30)) + 1, plus progress toward the next level.
export function levelInfo(total) {
  const t = Math.max(0, total);
  const level = Math.floor(Math.sqrt(t / 30)) + 1;
  const lo = 30 * (level - 1) ** 2;
  const hi = 30 * level ** 2;
  return { level, lo, hi, pct: Math.min(1, Math.max(0, (t - lo) / (hi - lo))) };
}

// History: newest day first; each group = { key, date, items, minutes }.
export function groupByDay(list) {
  const sorted = [...list].sort((a, b) => Date.parse(whenOf(b)) - Date.parse(whenOf(a)));
  const map = new Map();
  for (const s of sorted) {
    const k = dayKey(whenOf(s));
    if (!map.has(k)) map.set(k, { key: k, date: Date.parse(whenOf(s)), items: [], minutes: 0 });
    const g = map.get(k);
    g.items.push(s);
    if (s.status === 'completed') g.minutes += s.activeMinutes || 0;
  }
  return [...map.values()];
}

// Completed minutes per Technique over the last 30 days, biggest first.
export function perActivity(sessions, now = Date.now()) {
  const cutoff = now - 30 * DAY;
  const map = new Map();
  for (const s of completed(sessions)) {
    if (Date.parse(whenOf(s)) < cutoff) continue;
    const e = map.get(s.activityId) || { name: s.activityName, minutes: 0 };
    e.name = s.activityName;
    e.minutes += s.activeMinutes || 0;
    map.set(s.activityId, e);
  }
  return [...map.values()].sort((a, b) => b.minutes - a.minutes);
}
