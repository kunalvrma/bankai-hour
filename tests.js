// tests.js — unit-style checks for roll weighting, streak, level and timer math.
// Node:    node tests.js          Browser: open tests.html via a local server
import { weightFor, recentMinutes, candidatePool, rollActivity } from './roll.js';
import {
  streak, levelInfo, totalMinutes, todayMinutes, dayKey, groupByDay,
  parseCutoff, lastCommentFor,
} from './stats.js';
import { elapsedMs, toMinutes, formatClock } from './timer.js';
import { validateBackup } from './backup.js';

const at = (daysAgo, hour = 12) => {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};
const sess = (activityId, status, mins, daysAgo) => ({
  activityId, status, activeMinutes: mins, segments: [], startedAt: at(daysAgo), finishedAt: at(daysAgo),
});
const act = (id, context = 'room', enabled = true) => ({ id, name: id, description: '', context, enabled });
const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

export function run() {
  const results = [];
  const check = (name, fn) => {
    try { results.push({ name, ok: !!fn() }); } catch (e) { results.push({ name: `${name} (${e.message})`, ok: false }); }
  };

  // --- roll weighting ---
  check('weight: never done = 1, 30 min = 0.5, 60 min = 1/3', () =>
    weightFor(0) === 1 && weightFor(30) === 0.5 && near(weightFor(60), 1 / 3));

  check('14-day minutes: completed only, inside window', () => {
    const s = [sess('a', 'completed', 20, 3), sess('a', 'skipped', 30, 1), sess('a', 'completed', 40, 20), sess('a', 'completed', 10, 13), sess('b', 'completed', 99, 1)];
    return recentMinutes(s, 'a') === 30;
  });

  check('pool excludes last session activity when more than one is available', () => {
    const acts = [act('a'), act('b'), act('c')];
    const ids = candidatePool(acts, [sess('b', 'completed', 10, 0)], 'room').map(a => a.id);
    return ids.length === 2 && !ids.includes('b');
  });

  check('pool keeps the only activity even if it was the last one', () =>
    candidatePool([act('a')], [sess('a', 'completed', 10, 0)], 'room').length === 1);

  check('pool respects context and enabled flag', () => {
    const acts = [act('a', 'room'), act('b', 'phone'), act('c', 'room', false)];
    const ids = candidatePool(acts, [], 'room').map(a => a.id);
    return ids.length === 1 && ids[0] === 'a';
  });

  check('re-roll never returns the first rolled activity', () => {
    const acts = [act('a'), act('b'), act('c')];
    for (let i = 0; i < 200; i++) {
      const r = rollActivity({ activities: acts, sessions: [], context: 'room', excludeIds: ['a'] });
      if (!r || r.id === 'a') return false;
    }
    return true;
  });

  check('re-roll with two activities falls back to the other one', () => {
    const acts = [act('a'), act('b')];
    const r = rollActivity({ activities: acts, sessions: [sess('a', 'completed', 5, 0)], context: 'room', excludeIds: ['b'] });
    return r && r.id === 'a';
  });

  check('roll returns null with nothing enabled / nothing left to re-roll', () =>
    rollActivity({ activities: [act('a', 'room', false)], sessions: [], context: 'room' }) === null &&
    rollActivity({ activities: [act('a')], sessions: [], context: 'room', excludeIds: ['a'] }) === null);

  check('weighted pick: never-done is chosen ~3x as often as 60-min-recent', () => {
    let seed = 12345;
    const rng = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    const acts = [act('fresh'), act('worn')];
    const sessions = [sess('worn', 'completed', 60, 2), sess('elsewhere', 'completed', 5, 0)]; // last session is not in this context
    const counts = { fresh: 0, worn: 0 };
    for (let i = 0; i < 20000; i++) counts[rollActivity({ activities: acts, sessions, context: 'room', rng }).id]++;
    const ratio = counts.fresh / counts.worn; // expected 1 / (1/3) = 3
    return ratio > 2.8 && ratio < 3.2;
  });

  // --- streak ---
  check('streak: no sessions = 0', () => streak([]) === 0);
  check('streak: today + yesterday + day before = 3', () =>
    streak([sess('a', 'completed', 5, 0), sess('a', 'completed', 5, 1), sess('a', 'completed', 5, 2)]) === 3);
  check('streak: alive if only yesterday and before (none today yet)', () =>
    streak([sess('a', 'completed', 5, 1), sess('a', 'completed', 5, 2)]) === 2);
  check('streak: broken when the last completed day is 2+ days ago', () =>
    streak([sess('a', 'completed', 5, 2), sess('a', 'completed', 5, 3)]) === 0);
  check('streak: gap yesterday means today counts as 1', () =>
    streak([sess('a', 'completed', 5, 0), sess('a', 'completed', 5, 2)]) === 1);
  check('streak: skipped sessions do not count and do not break an alive streak', () =>
    streak([sess('a', 'completed', 5, 1), sess('a', 'skipped', 0, 0)]) === 1);
  check('streak: several sessions on one day count once', () =>
    streak([sess('a', 'completed', 5, 0), sess('b', 'completed', 5, 0)]) === 1);

  // --- level + totals ---
  check('level thresholds: 0->1, 29.9->1, 30->2, 119->2, 120->3, 270->4', () =>
    levelInfo(0).level === 1 && levelInfo(29.9).level === 1 && levelInfo(30).level === 2 &&
    levelInfo(119).level === 2 && levelInfo(120).level === 3 && levelInfo(270).level === 4);
  check('level progress: 75 min is halfway from 30 to 120', () => near(levelInfo(75).pct, 0.5));
  check('totals count completed only', () => {
    const s = [sess('a', 'completed', 30, 0), sess('a', 'skipped', 50, 0), sess('a', 'completed', 12.5, 1)];
    return totalMinutes(s) === 42.5 && todayMinutes(s) === 30;
  });

  // --- timer math ---
  check('elapsed = sum of segments, open segment uses now (pauses excluded)', () => {
    const segs = [{ start: 0, end: 60000 }, { start: 120000, end: 180000 }, { start: 300000, end: null }];
    return elapsedMs(segs, 330000) === 150000;
  });
  check('active minutes round to one decimal', () => toMinutes(150000) === 2.5 && toMinutes(1800000) === 30 && toMinutes(91000) === 1.5);
  check('clock formatting', () => formatClock(0) === '00:00' && formatClock(1799) === '29:59' && formatClock(3600) === '60:00');

  // --- night-shift day cutoff ---
  check('parseCutoff parses HH:MM cleanly and defaults invalid values to 0', () =>
    parseCutoff('00:00') === 0 && parseCutoff('06:00') === 360 && parseCutoff('04:30') === 270 &&
    parseCutoff('') === 0 && parseCutoff(null) === 0 && parseCutoff('25:99') === 0);

  check('dayKey shifts early-morning timestamps to previous day when cutoff is set', () => {
    const early = new Date(2026, 11, 7, 2, 30).getTime();
    const after = new Date(2026, 11, 7, 6, 0).getTime();
    return dayKey(early, 360) === '2026-12-06' && dayKey(after, 360) === '2026-12-07' && dayKey(early, 0) === '2026-12-07';
  });

  check('night-shift cutoff groups todayMinutes, streak, and history by logical shift day', () => {
    const tShift1 = new Date(2026, 11, 6, 4, 0).toISOString();   // Dec 5 shift (before 06:00)
    const tShift2a = new Date(2026, 11, 6, 23, 0).toISOString(); // Dec 6 shift
    const tShift2b = new Date(2026, 11, 7, 2, 30).toISOString(); // Dec 6 shift (before 06:00)
    const now = new Date(2026, 11, 7, 3, 0).getTime();           // Dec 6 shift is still "today"
    const s = [
      { id: '1', activityId: 'a', activityName: 'A', status: 'completed', activeMinutes: 20, segments: [], startedAt: tShift1, finishedAt: tShift1 },
      { id: '2', activityId: 'a', activityName: 'A', status: 'completed', activeMinutes: 15, segments: [], startedAt: tShift2a, finishedAt: tShift2a },
      { id: '3', activityId: 'b', activityName: 'B', status: 'completed', activeMinutes: 30, segments: [], startedAt: tShift2b, finishedAt: tShift2b },
    ];
    const groups = groupByDay(s, 360);
    return todayMinutes(s, now, 360) === 45 &&
      streak(s, now, 360) === 2 &&
      groups.length === 2 && groups[0].key === '2026-12-06' && groups[0].minutes === 45 &&
      groups[1].key === '2026-12-05' && groups[1].minutes === 20;
  });

  // --- session comments + backup ---
  check('lastCommentFor picks newest non-empty comment for activity', () => {
    const list = [
      { activityId: 'a', status: 'completed', startedAt: at(3), finishedAt: at(3), comment: 'older note' },
      { activityId: 'a', status: 'completed', startedAt: at(1), finishedAt: at(1), comment: '   ' },
      { activityId: 'b', status: 'completed', startedAt: at(0), finishedAt: at(0), comment: 'other activity' },
      { activityId: 'a', status: 'completed', startedAt: at(2), finishedAt: at(2), comment: '  newest note  ' },
    ];
    return lastCommentFor(list, 'a') === 'newest note' && lastCommentFor(list, 'missing') === '';
  });

  check('validateBackup preserves comments and handles legacy sessions without comments', () => {
    const parsed = validateBackup({
      app: 'bankaihour', schema: 1,
      activities: [{ id: 'a1', name: 'Test', context: 'room' }],
      sessions: [
        { id: 's1', status: 'completed', segments: [{ start: 10, end: 20 }] },
        { id: 's2', status: 'completed', segments: [{ start: 30, end: 40 }], comment: 'felt good' },
      ],
      settings: [{ key: 'dayEndTime', value: '06:00' }],
    });
    return parsed.sessions[0].comment === '' && parsed.sessions[1].comment === 'felt good' && parsed.settings[0].value === '06:00';
  });

  return results;
}

const results = run();
const text = results.map(r => `${r.ok ? 'PASS' : 'FAIL'}  ${r.name}`).join('\n') +
  `\n\n${results.filter(r => r.ok).length}/${results.length} passed`;
if (typeof document !== 'undefined') {
  document.getElementById('out').textContent = text;
} else {
  console.log(text);
  if (results.some(r => !r.ok)) process.exitCode = 1;
}
