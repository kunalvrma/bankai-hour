// ui.js — entry module. Screens, flow, animations. All state lives in IndexedDB;
// the only in-memory state is the pre-session "draft" and the loaded session in progress.
import { openDB, getAll, put, del, getSetting, setSetting, seedIfEmpty, uuid } from './db.js';
import { rollActivity, candidatePool } from './roll.js';
import {
  createSession, pauseSession, resumeSession, finishSession, logSkipped, getOpenSession,
  discardSession, elapsedMs, formatClock, keepAwake, alertUser,
} from './timer.js';
import {
  preloadBankaiAudio, primeAudio, setSoundEnabled, isSoundEnabled,
  playBankai, playUnseal, playTick,
} from './audio.js';
import {
  totalMinutes, todayMinutes, streak, levelInfo, groupByDay, perActivity, dayKey,
  parseCutoff, lastCommentFor,
} from './stats.js';
import { sendToTelegram, downloadBackup, readBackupFile, restoreBackup } from './backup.js';

const APP_VERSION = 'v1.3.0';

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
let navDepth = 0;
let drawerOpen = false;
let ignorePops = 0;
let modalClose = null;
let recoveryOpen = false;
let dayCutoff = 0;
let histCommentOnly = false;

async function load() {
  const [acts, sess, endTime, soundPref] = await Promise.all([
    getAll('activities'), getAll('sessions'), getSetting('dayEndTime'), getSetting('soundEffects'),
  ]);
  activities = acts;
  sessions = sess;
  dayCutoff = parseCutoff(endTime);
  setSoundEnabled(soundPref !== false);
}

/* ---------- drawer + navigation + Android Back routing ---------- */
const RENDER = { home: renderHome, history: renderHistory, settings: renderSettings };
const curScreen = () => document.body.dataset.screen || 'home';

function syncDrawerMeta() {
  const doneCount = sessions.filter(s => s.status === 'completed' || s.status === 'skipped').length;
  $('#drawer-hist-meta').textContent = `${fmt(totalMinutes(sessions))} min · ${doneCount} logged`;
  const cur = curScreen();
  $$('[data-nav]').forEach(b => {
    if (b.dataset.nav === cur) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
}

function setDrawerDOM(open) {
  drawerOpen = open;
  const d = $('#drawer'), bg = $('#drawer-backdrop');
  d.classList.toggle('open', open);
  d.setAttribute('aria-hidden', String(!open));
  $('#btn-menu').setAttribute('aria-expanded', String(open));
  if (open) {
    bg.hidden = false;
    requestAnimationFrame(() => bg.classList.add('open'));
  } else {
    bg.classList.remove('open');
    setTimeout(() => { if (!drawerOpen) bg.hidden = true; }, 220);
  }
}

function openDrawer() {
  if (drawerOpen || modalClose || recoveryOpen || curScreen() === 'timer') return;
  syncDrawerMeta();
  navDepth++;
  history.pushState({ screen: curScreen(), depth: navDepth, overlay: 'drawer' }, '');
  setDrawerDOM(true);
}

function closeDrawer(viaPop = false) {
  if (!drawerOpen) return;
  setDrawerDOM(false);
  if (!viaPop && history.state?.overlay === 'drawer') {
    ignorePops++;
    navDepth = Math.max(0, navDepth - 1);
    history.back();
  }
}

function showScreen(name) {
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

function navigate(name) {
  if (name === curScreen()) return;
  navDepth++;
  history.pushState({ screen: name, depth: navDepth, overlay: null }, '');
  showScreen(name);
}

function goHome() {
  setDrawerDOM(false);
  if (navDepth > 0) {
    ignorePops++;
    const steps = navDepth;
    navDepth = 0;
    history.go(-steps);
  }
  showScreen('home');
}

document.addEventListener('click', e => {
  const nav = e.target.closest('[data-nav]');
  if (nav) {
    const dest = nav.dataset.nav;
    if (dest === 'home') { goHome(); return; }
    if (dest === curScreen()) { closeDrawer(); return; }
    setDrawerDOM(false);
    if (history.state?.overlay === 'drawer') {
      history.replaceState({ screen: dest, depth: navDepth, overlay: null }, '');
      showScreen(dest);
    } else {
      navigate(dest);
    }
    return;
  }
  const t = e.target.closest('[data-go]');
  if (!t) return;
  if (curScreen() === 'timer' && t.closest('.bar')) return;
  if (t.dataset.go === 'home') goHome();
  else navigate(t.dataset.go);
});

$('#btn-menu').onclick = openDrawer;
$('#drawer-backdrop').onclick = () => closeDrawer();

window.addEventListener('popstate', e => {
  if (ignorePops > 0) {
    ignorePops--;
    navDepth = e.state?.depth ?? navDepth;
    return;
  }
  if (recoveryOpen) {
    navDepth++;
    history.pushState({ screen: curScreen(), depth: navDepth, overlay: 'recovery' }, '');
    return;
  }
  if (modalClose) {
    navDepth = e.state?.depth ?? Math.max(0, navDepth - 1);
    modalClose();
    return;
  }
  if (drawerOpen && e.state?.overlay !== 'drawer') {
    setDrawerDOM(false);
    navDepth = e.state?.depth ?? Math.max(0, navDepth - 1);
    return;
  }
  if (curScreen() === 'timer' && active) {
    navDepth = (e.state?.depth ?? 0) + 1;
    history.pushState({ screen: 'timer', depth: navDepth, overlay: null, locked: true }, '');
    toast('Tap Complete or Skip to finish.');
    return;
  }
  navDepth = e.state?.depth ?? 0;
  const target = e.state?.screen || 'home';
  showScreen(target);
  if (e.state?.overlay === 'drawer') {
    syncDrawerMeta();
    setDrawerDOM(true);
  }
});

/* ---------- touch swipe for left drawer ---------- */
(() => {
  let sx = 0, sy = 0, st = 0, mode = null, locked = false, lastDx = 0;
  const drawer = $('#drawer');
  document.addEventListener('touchstart', e => {
    if (e.touches.length !== 1 || modalClose || recoveryOpen) { mode = null; return; }
    const t = e.touches[0];
    sx = t.clientX; sy = t.clientY; st = Date.now(); lastDx = 0; locked = false;
    if (drawerOpen) mode = 'close';
    else if (curScreen() !== 'timer' && sx >= 20 && !e.target.closest('input,select,textarea')) mode = 'open';
    else mode = null;
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (!mode || e.touches.length !== 1) return;
    const t = e.touches[0], dx = t.clientX - sx, dy = t.clientY - sy;
    if (!locked) {
      if (Math.hypot(dx, dy) < 12) return;
      if (Math.abs(dy) > Math.abs(dx) * 0.85) { mode = null; return; }
      locked = true;
      drawer.classList.add('dragging');
    }
    lastDx = dx;
    const w = drawer.offsetWidth || 280;
    const tx = mode === 'open' ? Math.min(0, -w + Math.max(0, dx)) : Math.min(0, dx);
    drawer.style.transform = `translateX(${tx}px)`;
  }, { passive: true });
  const end = () => {
    if (!mode) return;
    const m = mode, dx = lastDx, dt = Date.now() - st;
    mode = null;
    drawer.classList.remove('dragging');
    drawer.style.transform = '';
    if (!locked) return;
    if (m === 'open' && (dx > 52 || (dx > 28 && dt < 240))) openDrawer();
    else if (m === 'close' && (dx < -45 || (dx < -24 && dt < 240))) closeDrawer();
  };
  document.addEventListener('touchend', end, { passive: true });
  document.addEventListener('touchcancel', end, { passive: true });
})();

/* ---------- dialogs ---------- */
function dialog(html, { backCancel = true } = {}) {
  return new Promise(resolve => {
    const m = $('#modal');
    m.innerHTML = `<div class="card">${html}</div>`;
    m.hidden = false;
    let done = false;
    const finish = (r, values = {}, viaPop = false) => {
      if (done) return;
      done = true;
      modalClose = null;
      m.hidden = true;
      m.innerHTML = '';
      m.onclick = null;
      if (!viaPop && backCancel && history.state?.overlay === 'modal') {
        ignorePops++;
        navDepth = Math.max(0, navDepth - 1);
        let settled = false;
        const donePop = () => {
          if (settled) return;
          settled = true;
          window.removeEventListener('popstate', donePop);
          resolve({ r, values });
        };
        window.addEventListener('popstate', donePop, { once: true });
        history.back();
        setTimeout(donePop, 60);
        return;
      }
      resolve({ r, values });
    };
    if (backCancel) {
      navDepth++;
      history.pushState({ screen: curScreen(), depth: navDepth, overlay: 'modal' }, '');
      modalClose = () => finish('cancel', {}, true);
    }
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
      finish(r, values);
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
  $('#h-reiatsu').textContent = streak(sessions, Date.now(), dayCutoff);
  $('#h-min').textContent = fmt(total);
  $('#h-today').textContent = `${fmt(todayMinutes(sessions, Date.now(), dayCutoff))} today`;
}

$('#btn-start').onclick = async () => {
  primeAudio();
  if (await getOpenSession()) return checkOpenSession();
  playBankai();
  burst('BANKAI');
  setTimeout(() => { if (curScreen() === 'home' && !drawerOpen) navigate('context'); }, reduced ? 0 : 480); // swap hides under the flash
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
  navigate('roll');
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

function setLastNote(el, activityId) {
  const note = lastCommentFor(sessions, activityId);
  el.hidden = !note;
  el.innerHTML = note ? `<b>Last comment:</b> ${esc(note)}` : '';
}

function reveal(pick) {
  draft.current = pick;
  if (!draft.first) draft.first = pick;
  const t = $('#tech');
  t.innerHTML = splitWords(pick.name);
  $('#tech-desc').textContent = pick.description;
  setLastNote($('#r-last-comment'), pick.id);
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
      playUnseal();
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
        playTick();
        await sleep(delay);
        if (gen !== rollGen || !draft) return;
        delay = Math.max(40, delay * 0.76);
      }
      playUnseal();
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
  const aid = session ? session.activityId : src.id;
  const desc = session ? (activities.find(a => a.id === session.activityId) || {}).description || '' : draft.current.description;
  $('#t-name').textContent = session ? session.activityName : src.name;
  $('#t-desc').textContent = desc;
  setLastNote($('#t-last-comment'), aid);
  const overdue = session && elapsedMs(session.segments) >= session.plannedMinutes * 60000;
  alerted = !!overdue;                // restored past zero: show the message, no fresh buzz
  $('#t-alert').hidden = !overdue;
  setTs(session ? session.status : 'ready');
  navigate('timer');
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
  if (navDepth > 0) {
    ignorePops++;
    const steps = navDepth;
    navDepth = 0;
    history.go(-steps);
  }
  await load();
  showScreen('home');
  toast(msg);
}

async function promptComment(initial = '', { title = 'Session comment', skipLabel = 'Cancel' } = {}) {
  return dialog(`<h3 class="disp">${esc(title)}</h3>
    <p>Optional note—shown in History and next time you unseal this Technique.</p>
    <label class="fld"><span>Comment</span><textarea name="comment" maxlength="200" placeholder="What clicked, where you stopped, or one takeaway...">${esc(initial)}</textarea></label>
    <div class="dlg-row"><button class="btn ghost" data-r="cancel">${esc(skipLabel)}</button><button class="btn" data-r="save">Save</button></div>`);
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
  stopTick();
  keepAwake(false);
  active = null;
  const { r, values } = await promptComment('', { title: 'Add a comment?', skipLabel: 'Skip' });
  const c = (values.comment || '').trim();
  if (r === 'save' && c) await put('sessions', { ...s, comment: c });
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
  recoveryOpen = true;
  const secs = Math.floor(elapsedMs(open.segments) / 1000);
  const { r } = await dialog(`<h3 class="disp">Unfinished Technique</h3>
    <p><b>${esc(open.activityName)}</b> is still ${open.status}, with ${formatClock(secs)} on the clock. Time while the app was closed counts if it was running.</p>
    <div class="dlg-row"><button class="btn ghost" data-r="discard">Discard</button><button class="btn" data-r="resume">Resume</button></div>`, { backCancel: false });
  recoveryOpen = false;
  if (r === 'discard') { await discardSession(open.id); await load(); showScreen('home'); return; }
  primeAudio();
  showTimer(open);
}

/* ---------- history ---------- */
const dayLabel = key => {
  if (key === dayKey(Date.now(), dayCutoff)) return 'Today';
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short' }).replace(',', '');
};
const timeLabel = iso => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

function renderHistory() {
  const done = sessions.filter(s => s.status === 'completed' || s.status === 'skipped');
  const per = perActivity(sessions);
  const max = Math.max(1, ...per.map(p => p.minutes));
  $('#hist-totals').innerHTML = per.length
    ? `<h3 class="sec disp">Last 30 days</h3>` + per.map(p =>
        `<div class="brow"><span>${esc(p.name)}</span><b>${fmt(p.minutes)}</b><i style="--w:${(p.minutes / max).toFixed(3)}"></i></div>`).join('')
    : '';
  $('#hist-bar').hidden = done.length === 0;
  $('#btn-hist-comments').setAttribute('aria-pressed', String(histCommentOnly));
  const shown = histCommentOnly ? done.filter(s => typeof s.comment === 'string' && s.comment.trim()) : done;
  const groups = groupByDay(shown, dayCutoff);
  $('#hist-list').innerHTML = groups.length
    ? groups.map(g => `<section class="day"><header><h3 class="disp">${esc(dayLabel(g.key))}</h3><span>${fmt(g.minutes)} min</span></header>
        ${g.items.map(s => {
          const c = typeof s.comment === 'string' ? s.comment.trim() : '';
          return `<button type="button" class="hrow ${s.status}" data-sid="${esc(s.id)}"><time>${timeLabel(s.finishedAt || s.startedAt)}</time><span>${esc(s.activityName)}</span><b>${s.status === 'completed' ? fmt(s.activeMinutes) + ' min' : 'skipped'}</b>${c ? `<p class="hcomment">${esc(c)}</p>` : ''}</button>`;
        }).join('')}
      </section>`).join('')
    : `<p class="empty-note">${done.length ? 'No commented sessions yet. Toggle Commented only off and tap any session to add one.' : 'Nothing logged yet. Press Start to unseal your first Technique.'}</p>`;
}

$('#btn-hist-comments').onclick = () => {
  histCommentOnly = !histCommentOnly;
  renderHistory();
};

$('#hist-list').onclick = e => guarded(async () => {
  const row = e.target.closest('.hrow[data-sid]');
  if (!row) return;
  const s = sessions.find(x => x.id === row.dataset.sid);
  if (!s) return;
  const { r, values } = await promptComment(s.comment || '');
  if (r !== 'save') return;
  await put('sessions', { ...s, comment: (values.comment || '').trim() });
  await load();
  renderHistory();
});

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
  $('#btn-sound').setAttribute('aria-checked', String(isSoundEnabled()));
  $('#day-end').value = (await getSetting('dayEndTime')) || '00:00';
  renderActs();
  $('#tg-token').value = (await getSetting('telegramBotToken')) || '';
  $('#tg-chat').value = (await getSetting('telegramChatId')) || '';
  $('#bk-msg').textContent = '';
  await renderBackupMeta();
}

$('#day-end').onchange = async e => {
  const val = e.target.value || '00:00';
  e.target.value = val;
  dayCutoff = parseCutoff(val);
  await setSetting('dayEndTime', val);
  renderHome();
  syncDrawerMeta();
  toast(dayCutoff ? `Day ends at ${val}.` : 'Day ends at midnight.');
};

$('#btn-sound').onclick = async () => {
  const next = !isSoundEnabled();
  setSoundEnabled(next);
  $('#btn-sound').setAttribute('aria-checked', String(next));
  await setSetting('soundEffects', next);
  if (next) primeAudio();
};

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
  preloadBankaiAudio();
  try {
    await openDB();
    await seedIfEmpty();
    await load();
  } catch (e) {
    $('#app').innerHTML = `<p class="empty-note">Storage is unavailable: ${esc(e.message)}. Bankai Hour needs IndexedDB, so it will not run in private browsing.</p>`;
    return;
  }
  $('#app-version').textContent = APP_VERSION;
  $('#about-version').textContent = APP_VERSION;
  $('#start-word').innerHTML = letterSpans('START');
  $('#unseal-word').innerHTML = letterSpans('UNSEAL');
  history.replaceState({ screen: 'home', depth: 0, overlay: null }, '');
  navDepth = 0;
  showScreen('home');
  await checkOpenSession();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
boot();
