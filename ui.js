// ui.js — entry module. Screens, flow, animations. All state lives in IndexedDB;
// the only in-memory state is the pre-session "draft" and the loaded session in progress.
import { openDB, getAll, put, del, getSetting, setSetting, seedIfEmpty, uuid } from './db.js';
import { rollActivity, candidatePool } from './roll.js';
import {
  createSession, pauseSession, resumeSession, finishSession, logSkipped, getOpenSession,
  discardSession, elapsedMs, formatClock, keepAwake, primeAudio, alertUser,
} from './timer.js';
import { totalMinutes, todayMinutes, streak, levelInfo, groupByDay, perActivity, dayKey } from './stats.js';
import { sendToTelegram, downloadBackup, readBackupFile, restoreBackup } from './backup.js';

/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const fmt = n => String(Number((n || 0).toFixed(1)));
const retrigger = (el, cls) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };

const CTX = {
  phone: { label: 'Phone only' },
  room: { label: 'Room' },
  outside: { label: 'Gym or outside' },
};
const CTX_ORDER = ['phone', 'room', 'outside'];

const letterSpans = word => [...word].map((c, i) => `<span style="--i:${i}">${esc(c)}</span>`).join('');

// Per-letter markup for the Technique reveal. --p runs 0..1 across the whole name so
// later letters hit harder; --d staggers them over a fixed ~380ms regardless of length.
function splitWords(text) {
  const words = text.trim().toUpperCase().split(/\s+/).filter(Boolean);
  const total = words.join('').length;
  let i = 0;
  return words.map(w => '<span class="w">' + [...w].map(ch => {
    const p = i++ / Math.max(1, total - 1);
    const r = ((Math.random() * 2 - 1) * 16).toFixed(1);
    return `<span class="l" style="--p:${p.toFixed(3)};--r:${r}deg;--d:${Math.round(p * 380)}ms">${esc(ch)}</span>`;
  }).join('') + '</span>').join('');
}

let toastT;
function toast(text) {
  const el = $('#toast');
  el.textContent = text;
  el.classList.add('on');
  clearTimeout(toastT);
  toastT = setTimeout(() => el.classList.remove('on'), 2800);
}

/* ---------- state ---------- */
let activities = [];
let sessions = [];
let draft = null;      // { context, first, current, rerollUsed, planned }
let active = null;     // the open (running/paused) session
let tickId = null;
let alerted = false;
let busy = false;      // unseal animation in flight
let opBusy = false;    // a timer action is in flight
let rollGen = 0;
let lastClockKey = '';

async function load() {
  [activities, sessions] = await Promise.all([getAll('activities'), getAll('sessions')]);
}

/* ---------- navigation ---------- */
const RENDER = { home: renderHome, history: renderHistory, settings: renderSettings };
function go(name) {
  if (name !== 'roll') rollGen++;
  const inTimer = name === 'timer';
  $$('.bar button').forEach(b => { b.disabled = inTimer; });
  $$('.screen').forEach(s => s.classList.toggle('on', s.id === 's-' + name));
  document.body.dataset.screen = name;
  $('#app').scrollTop = 0;
  if (RENDER[name]) RENDER[name]();
  fitTitle();
  if (name === 'home') fitStart();
  if (name === 'context') fitCtx();
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-go]');
  if (!t) return;
  if (document.body.dataset.screen === 'timer' && t.closest('.bar')) return;
  go(t.dataset.go);
});

/* ---------- dialogs ---------- */
function dialog(html) {
  return new Promise(resolve => {
    const m = $('#modal');
    m.innerHTML = `<div class="card">${html}</div>`;
    m.hidden = false;
    m.onclick = e => {
      const b = e.target.closest('[data-r]');
      if (!b) return;
      const r = b.dataset.r;
      if (r === 'resume') primeAudio();
      if (r === 'save') {
        const bad = $$('[required]', m).find(el => !el.value.trim());
        if (bad) { bad.classList.add('bad'); bad.focus(); return; }
      }
      const values = Object.fromEntries($$('[name]', m).map(el => [el.name, el.type === 'checkbox' ? el.checked : el.value.trim()]));
      m.hidden = true;
      m.innerHTML = '';
      m.onclick = null;
      resolve({ r, values });
    };
  });
}
const ask = async (title, body, ok = 'Confirm', cancel = 'Cancel') =>
  (await dialog(`<h3 class="disp">${esc(title)}</h3><p>${esc(body)}</p>
    <div class="dlg-row"><button class="btn ghost" data-r="no">${esc(cancel)}</button><button class="btn" data-r="ok">${esc(ok)}</button></div>`)).r === 'ok';

/* ---------- burst + quake ---------- */
let fxT;
function burst(word) {
  if (reduced) return;
  const fx = $('#fx');
  fx.innerHTML = `<div class="flash"></div><i class="ring" style="--d:300"></i><i class="ring" style="--d:390"></i><div class="word">${letterSpans(word)}</div>`;
  fx.classList.add('go');
  quake();
  clearTimeout(fxT);
  fxT = setTimeout(() => { fx.classList.remove('go'); fx.innerHTML = ''; }, 1100);
}
const quake = () => { if (!reduced) retrigger($('#shell'), 'quake'); };

/* ---------- home ---------- */
function renderHome() {
  const total = totalMinutes(sessions);
  const lv = levelInfo(total);
  $('#h-rank').textContent = lv.level;
  $('#h-rank-big').textContent = lv.level;
  $('#h-blade').style.setProperty('--p', lv.pct.toFixed(3));
  $('#h-next').textContent = `${Math.round(lv.pct * 100)}% to Spirit Rank ${lv.level + 1}`;
  $('#h-reiatsu').textContent = streak(sessions);
  $('#h-min').textContent = fmt(total);
  $('#h-today').textContent = `${fmt(todayMinutes(sessions))} today`;
}

$('#btn-start').onclick = async () => {
  if (await getOpenSession()) return checkOpenSession();
  primeAudio();
  burst('BANKAI');
  setTimeout(() => { if (document.body.dataset.screen === 'home') go('context'); }, reduced ? 0 : 480); // swap hides under the flash
};

/* ---------- responsive typography fit ---------- */
function fitTitle() {
  const t = $('.screen.on .screen-title');
  if (!t || !t.clientWidth) return;
  t.style.fontSize = '';
  const limit = t.getBoundingClientRect().right - 2;
  const fits = () => [...t.children].every(s => s.getBoundingClientRect().right <= limit) && t.scrollWidth <= t.clientWidth + 1;
  for (let fs = 25; fs >= 12 && !fits(); fs -= 0.5) t.style.fontSize = `calc(var(--u)*${fs})`;
}

function fitStart() {
  const sw = $('#start-word'), app = $('#app');
  if (!sw || !app.clientWidth) return;
  sw.style.transform = '';
  const r = sw.getBoundingClientRect(), limit = app.getBoundingClientRect().right - 4;
  if (r.right > limit && r.width > 0) {
    const scale = Math.max(0.5, (limit - r.left) / r.width);
    sw.style.transformOrigin = 'left bottom';
    sw.style.transform = `skewX(-8deg) scale(${scale.toFixed(3)})`;
  }
}

function fitCtx() {
  $$('.ctx').forEach(b => {
    const lab = b.querySelector('.ctx-lab');
    if (!lab || !b.clientWidth) return;
    lab.style.fontSize = '';
    const limit = b.getBoundingClientRect().right - 8;
    for (let fs = 17; fs >= 9 && lab.getBoundingClientRect().right > limit; fs -= 0.5) {
      lab.style.fontSize = `calc(var(--u)*${fs})`;
    }
  });
}

function fitTech(name) {
  const t = $('#tech'), stage = $('#stage'), rev = t.parentElement;
  const maxW = rev.clientWidth - 14;
  if (maxW <= 0) return;
  const words = name.trim().split(/\s+/).filter(Boolean);
  const longest = Math.max(1, ...words.map(w => w.length));
  t.classList.toggle('inline', words.length >= 6);
  t.classList.remove('wrap');
  t.classList.add('measuring');
  const stageRight = stage.getBoundingClientRect().right - 2;
  const maxH = Math.max(180, $('#app').clientHeight - 280);
  const fits = () => t.getBoundingClientRect().right <= stageRight && t.scrollWidth <= maxW + 1 && rev.offsetHeight <= maxH;
  let fs = words.length >= 6 ? 15 : Math.min(25, Math.max(9, 86 / (longest * 0.5)));
  for (; fs >= 5.5; fs -= 0.5) {
    t.style.setProperty('--fs', fs.toFixed(1));
    if (fits()) break;
  }
  if (!fits()) {
    t.classList.add('wrap');
    for (fs = Math.min(12, Math.max(fs + 3, 7)); fs >= 5.5; fs -= 0.5) {
      t.style.setProperty('--fs', fs.toFixed(1));
      if (fits()) break;
    }
  }
  t.classList.remove('measuring');
  void t.offsetWidth;
}

function fitClock(over, text) {
  const key = `${text.length}:${over ? 1 : 0}`;
  if (key === lastClockKey) return;
  const box = $('#s-timer');
  if (!box.clientWidth) return;
  lastClockKey = key;
  const el = $('#clock');
  const limit = box.getBoundingClientRect().right - 2;
  for (let fs = over ? 35 : 43; fs >= 14; fs -= 1) {
    el.style.setProperty('--cfs', fs.toFixed(1));
    if (el.getBoundingClientRect().right <= limit && el.scrollWidth <= box.clientWidth) break;
  }
}

/* ---------- context + roll ---------- */
$$('.ctx').forEach(b => { b.onclick = () => openRoll(b.dataset.ctx); });

function openRoll(context) {
  rollGen++;
  draft = { context, first: null, current: null, rerollUsed: false, planned: 30 };
  busy = false;
  const empty = candidatePool(activities, sessions, context).length === 0;
  $('#r-ctx').textContent = CTX[context].label;
  $('#r-empty').hidden = !empty;
  $('#stage').hidden = empty;
  $('#stage').dataset.state = 'sealed';
  $('#stage').classList.remove('boom');
  $('#r-controls').hidden = true;
  setDur(30);
  go('roll');
}

function setDur(n) {
  if (draft) draft.planned = n;
  $$('[data-dur]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.dur === n)));
}
$$('[data-dur]').forEach(b => { b.onclick = () => setDur(+b.dataset.dur); });

function updateReroll() {
  const b = $('#btn-reroll');
  const can = !draft.rerollUsed && candidatePool(activities, sessions, draft.context, [draft.first.id]).length > 0;
  b.disabled = !can;
  b.textContent = draft.rerollUsed ? 'Unseal spent' : can ? 'Unseal again' : 'No other Technique';
}

function reveal(pick) {
  draft.current = pick;
  if (!draft.first) draft.first = pick;
  const t = $('#tech');
  t.innerHTML = splitWords(pick.name);
  $('#tech-desc').textContent = pick.description;
  $('#stage').dataset.state = 'revealed';
  fitTech(pick.name);
  retrigger($('#stage'), 'boom');
  $('#r-controls').hidden = false;
  updateReroll();
}

async function unseal(isReroll) {
  if (busy || !draft) return;
  const pick = rollActivity({
    activities, sessions, context: draft.context,
    excludeIds: isReroll ? [draft.first.id] : [],
  });
  if (!pick) { toast('No other Technique to unseal here.'); return; }
  const gen = rollGen;
  busy = true;
  primeAudio();
  try {
    if (reduced) {
      reveal(pick);
    } else if (!isReroll) {
      burst('UNSEAL');          // letters slam under a flash; Technique lands as it clears
      await sleep(470);
      if (gen !== rollGen || !draft) return;
      reveal(pick);
    } else {
      // re-roll: short flicker through the pool, accelerating, then the slam
      $('#stage').dataset.state = 'charging';
      const names = activities.filter(a => a.enabled && a.context === draft.context).map(a => a.name.toUpperCase());
      const fl = $('#flick');
      let delay = 110;
      for (let k = 0; k < 6; k++) {
        fl.textContent = names[(Math.random() * names.length) | 0];
        await sleep(delay);
        if (gen !== rollGen || !draft) return;
        delay = Math.max(40, delay * 0.76);
      }
      quake();
      reveal(pick);
    }
  } finally {
    if (gen === rollGen) busy = false;
  }
}

$('#btn-unseal').onclick = () => unseal(false);
$('#btn-reroll').onclick = () => {
  if (busy || !draft || draft.rerollUsed) return;
  draft.rerollUsed = true;       // one re-roll per session
  $('#btn-reroll').disabled = true;
  unseal(true);
};
$('#btn-accept').onclick = () => { if (!busy && draft && draft.current) showTimer(null); };

/* ---------- timer ---------- */
function plannedMs() {
  return (active ? active.plannedMinutes : draft ? draft.planned : 30) * 60000;
}

function setTs(state) {
  $('#s-timer').dataset.ts = state;
  $('#t-start').hidden = state !== 'ready';
  $('#t-pause').hidden = state !== 'running';
  $('#t-resume').hidden = state !== 'paused';
  $('#t-complete').hidden = state === 'ready';
  $('#t-status').textContent = { ready: 'Ready', running: 'Running', paused: 'Paused' }[state];
}

function renderClock() {
  const plan = plannedMs();
  const el = active ? elapsedMs(active.segments) : 0;
  const rem = plan - el;
  const over = rem < 0;
  const text = (over ? '+' : '') + formatClock(over ? Math.floor(-rem / 1000) : Math.ceil(rem / 1000));
  $('#clock').textContent = text;
  $('#s-timer').classList.toggle('over', over);
  fitClock(over, text);
  $('#blade').style.setProperty('--p', Math.min(1, el / plan).toFixed(4));
  if (over) $('#t-status').textContent = active.status === 'paused' ? 'Paused, overtime' : 'Overtime';
  // The timer reaching zero never completes the session: it alerts and stays open.
  if (active && active.status === 'running' && rem <= 0 && !alerted) {
    alerted = true;
    $('#t-alert').hidden = false;
    alertUser();
  }
}
const startTick = () => { stopTick(); tickId = setInterval(renderClock, 250); }; // display refresh only
const stopTick = () => { if (tickId) clearInterval(tickId); tickId = null; };
document.addEventListener('visibilitychange', () => { if (!document.hidden && active) renderClock(); });

function showTimer(session) {
  active = session;
  const src = session || draft.current;
  const desc = session ? (activities.find(a => a.id === session.activityId) || {}).description || '' : draft.current.description;
  $('#t-name').textContent = session ? session.activityName : src.name;
  $('#t-desc').textContent = desc;
  const overdue = session && elapsedMs(session.segments) >= session.plannedMinutes * 60000;
  alerted = !!overdue;                // restored past zero: show the message, no fresh buzz
  $('#t-alert').hidden = !overdue;
  setTs(session ? session.status : 'ready');
  go('timer');
  lastClockKey = '';
  renderClock();
  if (session && session.status === 'running') { keepAwake(true); startTick(); }
}

async function guarded(fn) {
  if (opBusy) return;
  opBusy = true;
  try { await fn(); } catch (e) { toast(e.message || 'Something went wrong.'); } finally { opBusy = false; }
}

async function closeOut(msg) {
  stopTick();
  keepAwake(false);
  active = null;
  draft = null;
  await load();
  go('home');
  toast(msg);
}

$('#t-start').onclick = () => guarded(async () => {
  primeAudio();
  active = await createSession({
    activity: draft.current, context: draft.context,
    plannedMinutes: draft.planned, rerollUsed: draft.rerollUsed,
  });
  alerted = false;
  $('#t-alert').hidden = true;
  setTs('running');
  keepAwake(true);
  startTick();
  renderClock();
});
$('#t-pause').onclick = () => guarded(async () => {
  active = await pauseSession(active);
  stopTick();
  keepAwake(false);
  setTs('paused');
  renderClock();
});
$('#t-resume').onclick = () => guarded(async () => {
  primeAudio();
  active = await resumeSession(active);
  setTs('running');
  keepAwake(true);
  startTick();
  renderClock();
});
$('#t-complete').onclick = () => guarded(async () => {
  const s = await finishSession(active, 'completed');
  await closeOut(`Sealed. ${fmt(s.activeMinutes)} min logged.`);
});
$('#t-skip').onclick = () => guarded(async () => {
  const ok = await ask('Skip this Technique?', 'It is logged as skipped. Skipped time does not count toward Minutes, Reiatsu or Spirit Rank.', 'Skip');
  if (!ok) return;
  if (active) await finishSession(active, 'skipped');
  else await logSkipped({ activity: draft.current, context: draft.context, plannedMinutes: draft.planned, rerollUsed: draft.rerollUsed });
  await closeOut('Skipped.');
});

// Unfinished session on open: Resume or Discard before anything else.
async function checkOpenSession() {
  const open = await getOpenSession();
  if (!open) return;
  const secs = Math.floor(elapsedMs(open.segments) / 1000);
  const { r } = await dialog(`<h3 class="disp">Unfinished Technique</h3>
    <p><b>${esc(open.activityName)}</b> is still ${open.status}, with ${formatClock(secs)} on the clock. Time while the app was closed counts if it was running.</p>
    <div class="dlg-row"><button class="btn ghost" data-r="discard">Discard</button><button class="btn" data-r="resume">Resume</button></div>`);
  if (r === 'discard') { await discardSession(open.id); await load(); go('home'); return; }
  primeAudio();
  showTimer(open);
}

/* ---------- history ---------- */
const dayLabel = (key, ms) => key === dayKey(Date.now()) ? 'Today'
  : new Date(ms).toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short' }).replace(',', '');
const timeLabel = iso => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

function renderHistory() {
  const done = sessions.filter(s => s.status === 'completed' || s.status === 'skipped');
  const per = perActivity(sessions);
  const max = Math.max(1, ...per.map(p => p.minutes));
  $('#hist-totals').innerHTML = per.length
    ? `<h3 class="sec disp">Last 30 days</h3>` + per.map(p =>
        `<div class="brow"><span>${esc(p.name)}</span><b>${fmt(p.minutes)}</b><i style="--w:${(p.minutes / max).toFixed(3)}"></i></div>`).join('')
    : '';
  const groups = groupByDay(done);
  $('#hist-list').innerHTML = groups.length
    ? groups.map(g => `<section class="day"><header><h3 class="disp">${esc(dayLabel(g.key, g.date))}</h3><span>${fmt(g.minutes)} min</span></header>
        ${g.items.map(s => `<div class="hrow ${s.status}"><time>${timeLabel(s.finishedAt || s.startedAt)}</time><span>${esc(s.activityName)}</span><b>${s.status === 'completed' ? fmt(s.activeMinutes) + ' min' : 'skipped'}</b></div>`).join('')}
      </section>`).join('')
    : `<p class="empty-note">Nothing logged yet. Press Start to unseal your first Technique.</p>`;
}

/* ---------- settings ---------- */
const actRow = a => `<div class="arow ${a.enabled ? '' : 'off'}" data-id="${esc(a.id)}">
  <button class="sw" data-act="toggle" role="switch" aria-checked="${a.enabled}" aria-label="Enabled: ${esc(a.name)}"></button>
  <div class="ainfo"><b>${esc(a.name)}</b><small>${esc(a.description)}</small></div>
  <button class="mini" data-act="edit" aria-label="Edit ${esc(a.name)}">Edit</button>
  <button class="mini del" data-act="del" aria-label="Delete ${esc(a.name)}">Delete</button></div>`;

function renderActs() {
  $('#set-acts').innerHTML = CTX_ORDER.map(k => {
    const items = activities.filter(a => a.context === k).sort((x, y) => x.name.localeCompare(y.name));
    return `<div class="grp"><h4>${CTX[k].label}</h4>${items.map(actRow).join('') || '<small>None yet.</small>'}</div>`;
  }).join('');
}

async function renderBackupMeta() {
  const last = await getSetting('lastBackupAt');
  $('#bk-last').textContent = last ? 'Last backup: ' + new Date(last).toLocaleString() : 'No backup sent yet.';
}

async function renderSettings() {
  renderActs();
  $('#tg-token').value = (await getSetting('telegramBotToken')) || '';
  $('#tg-chat').value = (await getSetting('telegramChatId')) || '';
  $('#bk-msg').textContent = '';
  await renderBackupMeta();
}

async function editActivity(a) {
  const cur = a || { name: '', description: '', context: 'phone', enabled: true };
  const { r, values } = await dialog(`<h3 class="disp">${a ? 'Edit' : 'Add'} Technique</h3>
    <label class="fld"><span>Name</span><input name="name" required maxlength="60" value="${esc(cur.name)}"></label>
    <label class="fld"><span>One-line description</span><input name="description" maxlength="140" value="${esc(cur.description)}"></label>
    <label class="fld"><span>Where</span><select name="context">${CTX_ORDER.map(k => `<option value="${k}" ${k === cur.context ? 'selected' : ''}>${CTX[k].label}</option>`).join('')}</select></label>
    <label class="chk"><input type="checkbox" name="enabled" ${cur.enabled ? 'checked' : ''}><span>Enabled</span></label>
    <div class="dlg-row"><button class="btn ghost" data-r="cancel">Cancel</button><button class="btn" data-r="save">Save</button></div>`);
  if (r !== 'save') return;
  await put('activities', {
    id: a ? a.id : uuid(), createdAt: a ? a.createdAt : new Date().toISOString(),
    name: values.name, description: values.description, context: values.context, enabled: values.enabled,
  });
  await load();
  renderActs();
}

$('#set-acts').onclick = async e => {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const a = activities.find(x => x.id === btn.closest('.arow').dataset.id);
  if (!a) return;
  if (btn.dataset.act === 'toggle') { await put('activities', { ...a, enabled: !a.enabled }); }
  else if (btn.dataset.act === 'edit') { await editActivity(a); return; }
  else if (btn.dataset.act === 'del') {
    if (!(await ask('Delete Technique?', `"${a.name}" will be removed. Past sessions keep its name.`, 'Delete'))) return;
    await del('activities', a.id);
  }
  await load();
  renderActs();
};
$('#btn-add').onclick = () => editActivity(null);

const msg = (text, err = false) => { const m = $('#bk-msg'); m.textContent = text; m.classList.toggle('err', err); };

$('#btn-tg-save').onclick = async () => {
  await setSetting('telegramBotToken', $('#tg-token').value.trim());
  await setSetting('telegramChatId', $('#tg-chat').value.trim());
  msg('Credentials saved on this device.');
};
$('#btn-backup').onclick = async e => {
  const b = e.currentTarget;
  b.disabled = true;
  msg('Sending to Telegram...');
  try { await sendToTelegram(); msg('Backup delivered to Telegram.'); await renderBackupMeta(); }
  catch (err) { msg(err.message, true); }
  finally { b.disabled = false; }
};
$('#btn-download').onclick = async () => {
  try { await downloadBackup(); msg('JSON downloaded.'); } catch (err) { msg(err.message, true); }
};
$('#btn-restore').onclick = () => $('#file-restore').click();
$('#file-restore').onchange = async e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const data = await readBackupFile(f);
    const ok = await ask('Replace everything?',
      `This backup holds ${data.activities.length} Techniques and ${data.sessions.length} sessions. All data on this device will be erased and replaced.`, 'Restore');
    if (!ok) { msg('Restore cancelled.'); return; }
    await restoreBackup(data);
    await load();
    await renderSettings();
    msg('Restored from backup.');
    await checkOpenSession();
  } catch (err) { msg(err.message, true); }
};

window.addEventListener('resize', () => {
  const scr = document.body.dataset.screen;
  fitTitle();
  if (scr === 'home') fitStart();
  else if (scr === 'context') fitCtx();
  else if (scr === 'roll' && $('#stage').dataset.state === 'revealed' && draft?.current) fitTech(draft.current.name);
  else if (scr === 'timer') { lastClockKey = ''; renderClock(); }
});

/* ---------- boot ---------- */
async function boot() {
  try {
    await openDB();
    await seedIfEmpty();
    await load();
  } catch (e) {
    $('#app').innerHTML = `<p class="empty-note">Storage is unavailable: ${esc(e.message)}. Bankai Hour needs IndexedDB, so it will not run in private browsing.</p>`;
    return;
  }
  $('#start-word').innerHTML = letterSpans('START');
  $('#unseal-word').innerHTML = letterSpans('UNSEAL');
  go('home');
  await checkOpenSession();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
boot();
