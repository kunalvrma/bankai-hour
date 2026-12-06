// settings-view.js — Audio, schedule/notifications, Technique pin/snooze/CRUD, and Telegram/JSON backup.
import { PIN_LIMIT } from './roll.js';
import { dayKey, totalMinutes, streak } from './stats.js';

export function initSettingsView(ctx) {
  const {
    $, esc, fmt, ask, dialog, toast, put, del, load, getSetting, setSetting,
    renderHome, syncDrawerMeta, checkOpenSession, setSoundEnabled, isSoundEnabled,
    primeAudio, testBankaiAudio, sendToTelegram, downloadBackup, readBackupFile, restoreBackup,
    CTX, CTX_ORDER, uuid, getState,
  } = ctx;

  const actRow = (a, today) => {
    const resting = a.snoozedDay === today;
    return `<div class="arow ${a.enabled ? '' : 'off'}" data-id="${esc(a.id)}">
      <button class="sw" data-act="toggle" role="switch" aria-checked="${a.enabled}" aria-label="Enabled: ${esc(a.name)}"></button>
      <div class="ainfo">
        <b>${esc(a.name)}</b>
        <small>${esc(a.description)}</small>
        ${resting ? `<button type="button" class="snooze-tag" data-act="unsnooze">Resting today · tap to wake</button>` : ''}
      </div>
      <button class="mini pin" data-act="pin" aria-pressed="${!!a.pinned}" aria-label="${a.pinned ? 'Unpin' : 'Pin'} ${esc(a.name)}">${a.pinned ? 'Pinned' : 'Pin'}</button>
      <button class="mini" data-act="edit" aria-label="Edit ${esc(a.name)}">Edit</button>
      <button class="mini del" data-act="del" aria-label="Delete ${esc(a.name)}">Delete</button>
    </div>`;
  };

  function renderActs() {
    const { activities, dayCutoff } = getState();
    const today = dayKey(Date.now(), dayCutoff);
    const pinTotal = activities.filter(a => a.enabled && a.pinned).length;
    $('#pin-count').textContent = `Pinned ${pinTotal}/${PIN_LIMIT}`;
    $('#set-acts').innerHTML = CTX_ORDER.map(k => {
      const items = activities.filter(a => a.context === k).sort((x, y) => x.name.localeCompare(y.name));
      return `<div class="grp"><h4>${CTX[k].label}</h4>${items.map(a => actRow(a, today)).join('') || '<small>None yet.</small>'}</div>`;
    }).join('');
  }

  async function renderBackupMeta() {
    const last = await getSetting('lastBackupAt');
    $('#bk-last').textContent = last ? 'Last backup: ' + new Date(last).toLocaleString() : 'No backup sent yet.';
  }

  async function renderSettings() {
    const { notifyOn, intervalMin } = getState();
    $('#btn-sound').setAttribute('aria-checked', String(isSoundEnabled()));
    $('#day-end').value = (await getSetting('dayEndTime')) || '00:00';
    $('#interval-bell').value = String(intervalMin || 0);
    $('#btn-notify').setAttribute('aria-checked', String(!!notifyOn));
    renderActs();
    $('#tg-token').value = (await getSetting('telegramBotToken')) || '';
    $('#tg-chat').value = (await getSetting('telegramChatId')) || '';
    $('#bk-msg').textContent = '';
    await renderBackupMeta();
  }

  $('#btn-sound').onclick = async () => {
    const next = !isSoundEnabled();
    setSoundEnabled(next);
    $('#btn-sound').setAttribute('aria-checked', String(next));
    await setSetting('soundEffects', next);
    if (next) primeAudio();
  };

  $('#btn-sound-test').onclick = () => {
    if (!isSoundEnabled()) { toast('Turn on Bankai & Unseal FX first.'); return; }
    primeAudio();
    testBankaiAudio();
  };

  $('#day-end').onchange = async e => {
    const val = e.target.value || '00:00';
    e.target.value = val;
    await setSetting('dayEndTime', val);
    await load();
    renderHome();
    syncDrawerMeta();
    renderActs();
    toast(getState().dayCutoff ? `Day ends at ${val}.` : 'Day ends at midnight.');
  };

  $('#interval-bell').onchange = async e => {
    const min = Number(e.target.value) || 0;
    await setSetting('intervalMinutes', min);
    await load();
    toast(min ? `Interval bell every ${min} min.` : 'Interval bell off.');
  };

  $('#btn-notify').onclick = async () => {
    const next = !getState().notifyOn;
    if (next) {
      if (typeof Notification === 'undefined') { toast('Notifications are unavailable in this browser.'); return; }
      const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
      if (perm !== 'granted') {
        $('#btn-notify').setAttribute('aria-checked', 'false');
        toast('Notification permission denied.');
        return;
      }
    }
    await setSetting('notificationsEnabled', next);
    await load();
    $('#btn-notify').setAttribute('aria-checked', String(next));
    toast(next ? 'Zero-time notification enabled.' : 'Zero-time notification off.');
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
      ...(a || {}),
      id: a ? a.id : uuid(),
      createdAt: a ? a.createdAt : new Date().toISOString(),
      name: values.name,
      description: values.description,
      context: values.context,
      enabled: values.enabled,
      pinned: values.enabled ? !!cur.pinned : false,
      pinnedAt: values.enabled ? (cur.pinnedAt || 0) : 0,
    });
    await load();
    renderActs();
  }

  let actBusy = false;
  $('#set-acts').onclick = async e => {
    const btn = e.target.closest('[data-act]');
    if (!btn || actBusy) return;
    actBusy = true;
    try {
      const { activities } = getState();
      const a = activities.find(x => x.id === btn.closest('.arow').dataset.id);
      if (!a) return;
      const act = btn.dataset.act;
      if (act === 'toggle') {
        const nextOn = !a.enabled;
        await put('activities', { ...a, enabled: nextOn, pinned: nextOn ? !!a.pinned : false, pinnedAt: nextOn ? (a.pinnedAt || 0) : 0 });
      } else if (act === 'pin') {
        if (a.pinned) {
          await put('activities', { ...a, pinned: false, pinnedAt: 0 });
        } else {
          if (!a.enabled) { toast('Enable Technique before pinning.'); return; }
          const pinCount = activities.filter(x => x.enabled && x.pinned).length;
          if (pinCount >= PIN_LIMIT) { toast(`Unpin one first (max ${PIN_LIMIT} pinned).`); return; }
          await put('activities', { ...a, pinned: true, pinnedAt: Date.now() });
        }
      } else if (act === 'unsnooze') {
        await put('activities', { ...a, snoozedDay: '' });
        toast(`${a.name} ready again.`);
      } else if (act === 'edit') {
        await editActivity(a);
        return;
      } else if (act === 'del') {
        if (!(await ask('Delete Technique?', `"${a.name}" will be removed. Past sessions keep its name.`, 'Delete'))) return;
        await del('activities', a.id);
      }
      await load();
      renderActs();
    } finally {
      actBusy = false;
    }
  };

  $('#btn-add').onclick = () => editActivity(null);

  const msg = (text, err = false) => { const m = $('#bk-msg'); m.textContent = text; m.classList.toggle('err', err); };

  $('#btn-tg-save').onclick = async () => {
    await setSetting('telegramBotToken', $('#tg-token').value.trim());
    await setSetting('telegramChatId', $('#tg-chat').value.trim());
    await load();
    renderHome();
    msg('Credentials saved on this device.');
  };

  $('#btn-backup').onclick = async e => {
    const b = e.currentTarget;
    b.disabled = true;
    msg('Sending to Telegram...');
    try {
      const { sessions, dayCutoff } = getState();
      const doneCount = sessions.filter(s => s.status === 'completed' || s.status === 'skipped').length;
      const summary = `Reiatsu ${streak(sessions, Date.now(), dayCutoff)} · ${fmt(totalMinutes(sessions))} min · ${doneCount} sessions`;
      await sendToTelegram(summary);
      await load();
      renderHome();
      msg('Backup delivered to Telegram.');
      await renderBackupMeta();
    } catch (err) {
      msg(err.message, true);
    } finally {
      b.disabled = false;
    }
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
      renderHome();
      syncDrawerMeta();
      await renderSettings();
      msg('Restored from backup.');
      await checkOpenSession();
    } catch (err) {
      msg(err.message, true);
    }
  };

  return { renderSettings };
}
