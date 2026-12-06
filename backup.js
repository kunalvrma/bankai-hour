// backup.js — manual backup (Telegram sendDocument + local JSON) and restore.
import { STORES, dumpAll, replaceAll, getSetting, setSetting } from './db.js';
import { dayKey } from './stats.js';

const CONTEXTS = ['phone', 'room', 'outside'];
const STATUSES = ['running', 'paused', 'completed', 'skipped'];

export const fileName = (d = new Date()) => `bankaihour-backup-${dayKey(d)}.json`;

export async function buildBackup() {
  const data = await dumpAll();
  const at = new Date().toISOString();
  // The file records its own timestamp, so a restore shows the right "last backup".
  data.settings = data.settings.filter(s => s.key !== 'lastBackupAt').concat({ key: 'lastBackupAt', value: at });
  return { app: 'bankaihour', schema: 1, exportedAt: at, ...data };
}

const toBlob = obj => new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });

export async function sendToTelegram(summary = '') {
  const token = ((await getSetting('telegramBotToken')) || '').trim();
  const chat = ((await getSetting('telegramChatId')) || '').trim();
  if (!token || !chat) throw new Error('Save the bot token and chat ID in Settings first.');
  const payload = await buildBackup();
  const form = new FormData();
  form.append('chat_id', chat);
  form.append('caption', 'Bankai Hour backup' + (summary ? ` · ${summary}` : '') + ', ' + new Date().toLocaleString());
  form.append('document', toBlob(payload), fileName());
  let res;
  try {
    res = await fetch(`https://api.telegram.org/bot${token}/sendDocument`, { method: 'POST', body: form });
  } catch {
    throw new Error('Could not reach Telegram. Check your connection and try again.');
  }
  const json = await res.json().catch(() => null);
  if (!res.ok || !json || !json.ok) {
    throw new Error((json && json.description) || `Telegram refused the upload (HTTP ${res.status}).`);
  }
  await setSetting('lastBackupAt', payload.exportedAt);
}

export async function downloadBackup() {
  const url = URL.createObjectURL(toBlob(await buildBackup()));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName();
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function validateBackup(d) {
  const bad = why => { throw new Error('Not a valid Bankai Hour backup: ' + why); };
  if (!d || typeof d !== 'object' || d.app !== 'bankaihour') bad('app marker missing.');
  for (const k of STORES) if (!Array.isArray(d[k])) bad(`"${k}" list is missing.`);
  d.activities.forEach((a, i) => {
    if (!a || typeof a.id !== 'string' || typeof a.name !== 'string' || !CONTEXTS.includes(a.context)) {
      bad(`Technique #${i + 1} is malformed.`);
    }
  });
  d.sessions.forEach((s, i) => {
    const ok = s && typeof s.id === 'string' && STATUSES.includes(s.status) && Array.isArray(s.segments) &&
      s.segments.every(g => g && Number.isFinite(g.start) && (g.end === null || Number.isFinite(g.end)));
    if (!ok) bad(`session #${i + 1} is malformed.`);
  });
  d.settings.forEach((s, i) => { if (!s || typeof s.key !== 'string') bad(`setting #${i + 1} is malformed.`); });
  return {
    activities: d.activities.map(a => ({
      description: '', createdAt: new Date().toISOString(), ...a,
      enabled: a.enabled !== false,
      pinned: !!a.pinned,
      pinnedAt: Number.isFinite(a.pinnedAt) ? a.pinnedAt : 0,
      snoozedDay: typeof a.snoozedDay === 'string' ? a.snoozedDay : '',
    })),
    sessions: d.sessions.map(s => ({
      activeMinutes: 0, finishedAt: null, rerollUsed: false, ...s,
      comment: typeof s.comment === 'string' ? s.comment.trim() : '',
    })),
    settings: d.settings,
  };
}

export async function readBackupFile(file) {
  let parsed;
  try { parsed = JSON.parse(await file.text()); }
  catch { throw new Error('That file is not valid JSON.'); }
  return validateBackup(parsed);
}

export const restoreBackup = data => replaceAll(data);
