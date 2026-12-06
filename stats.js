// stats.js — derived numbers. Pure functions. Only COMPLETED sessions count.
const DAY = 86400000;
const whenOf = s => s.finishedAt || s.startedAt;

export function parseCutoff(hhmm) {
  if (typeof hhmm !== 'string') return 0;
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return 0;
  const h = +m[1], min = +m[2];
  return h >= 0 && h <= 23 && min >= 0 && min <= 59 ? h * 60 + min : 0;
}

// Local calendar date as YYYY-MM-DD (device timezone), shifted by custom day-end cutoff.
export const dayKey = (d, cutoffMinutes = 0) => {
  const x = new Date(d);
  if (cutoffMinutes > 0 && x.getHours() * 60 + x.getMinutes() < cutoffMinutes) x.setDate(x.getDate() - 1);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
};
const prevDay = key => {
  const [y, m, d] = key.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d - 1)); // DST-safe
};

const completed = sessions => sessions.filter(s => s.status === 'completed');

export const totalMinutes = sessions =>
  completed(sessions).reduce((n, s) => n + (s.activeMinutes || 0), 0);

export const todayMinutes = (sessions, now = Date.now(), cutoffMinutes = 0) => {
  const today = dayKey(now, cutoffMinutes);
  return completed(sessions)
    .filter(s => dayKey(whenOf(s), cutoffMinutes) === today)
    .reduce((n, s) => n + (s.activeMinutes || 0), 0);
};

// Consecutive local days with >=1 completed session. Alive if today has none yet
// but yesterday had one. Skipped sessions neither count nor break it by themselves.
export function streak(sessions, now = Date.now(), cutoffMinutes = 0) {
  const days = new Set(completed(sessions).map(s => dayKey(whenOf(s), cutoffMinutes)));
  let cursor = dayKey(now, cutoffMinutes);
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
export function groupByDay(list, cutoffMinutes = 0) {
  const sorted = [...list].sort((a, b) => Date.parse(whenOf(b)) - Date.parse(whenOf(a)));
  const map = new Map();
  for (const s of sorted) {
    const k = dayKey(whenOf(s), cutoffMinutes);
    if (!map.has(k)) map.set(k, { key: k, date: Date.parse(whenOf(s)), items: [], minutes: 0 });
    const g = map.get(k);
    g.items.push(s);
    if (s.status === 'completed') g.minutes += s.activeMinutes || 0;
  }
  return [...map.values()];
}

export function lastCommentFor(sessions, activityId) {
  if (!activityId) return '';
  let best = '';
  let bestMs = -Infinity;
  for (const s of sessions) {
    if (s.activityId !== activityId) continue;
    const c = typeof s.comment === 'string' ? s.comment.trim() : '';
    if (!c) continue;
    const ms = Date.parse(whenOf(s)) || 0;
    if (ms >= bestMs) { bestMs = ms; best = c; }
  }
  return best;
}

// Completed minutes per Technique over the last 30 days, biggest first.
export function perActivity(sessions, now = Date.now()) {
  const cutoff = now - 30 * DAY;
  const map = new Map();
  for (const s of completed(sessions)) {
    if (Date.parse(whenOf(s)) < cutoff) continue;
    const e = map.get(s.activityId) || { id: s.activityId, name: s.activityName, minutes: 0 };
    e.name = s.activityName;
    e.minutes += s.activeMinutes || 0;
    map.set(s.activityId, e);
  }
  return [...map.values()].sort((a, b) => b.minutes - a.minutes);
}

export function weekMinutes(sessions, now = Date.now(), cutoffMinutes = 0) {
  const thisDays = new Set();
  const prevDays = new Set();
  let cur = dayKey(now, cutoffMinutes);
  for (let i = 0; i < 7; i++) { thisDays.add(cur); cur = prevDay(cur); }
  for (let i = 0; i < 7; i++) { prevDays.add(cur); cur = prevDay(cur); }
  let thisWeek = 0, lastWeek = 0;
  for (const s of completed(sessions)) {
    const k = dayKey(whenOf(s), cutoffMinutes);
    if (thisDays.has(k)) thisWeek += s.activeMinutes || 0;
    else if (prevDays.has(k)) lastWeek += s.activeMinutes || 0;
  }
  return { thisWeek, lastWeek };
}

export function completionStats(sessions) {
  let completedCount = 0, skippedCount = 0;
  for (const s of sessions) {
    if (s.status === 'completed') completedCount++;
    else if (s.status === 'skipped') skippedCount++;
  }
  const total = completedCount + skippedCount;
  return { completedCount, skippedCount, rate: total ? Math.round((completedCount / total) * 100) : null };
}

export function isBackupDue(lastBackupAt, sessionCount, now = Date.now(), days = 7) {
  if (!sessionCount) return false;
  if (!lastBackupAt) return true;
  const ms = typeof lastBackupAt === 'number' ? lastBackupAt : Date.parse(lastBackupAt);
  return !Number.isFinite(ms) || now - ms >= days * DAY;
}
