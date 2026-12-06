// history-view.js — History insights, clickable Last 30 days bars, filters, comment edit & delete.
import { dayKey, groupByDay, perActivity, weekMinutes, completionStats } from './stats.js';

export function initHistoryView(ctx) {
  const { $, esc, fmt, promptComment, ask, put, del, load, renderHome, syncDrawerMeta, getState } = ctx;
  let commentOnly = false;
  let filterActId = '';

  const dayLabel = (key, cutoff) => {
    if (key === dayKey(Date.now(), cutoff)) return 'Today';
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short' }).replace(',', '');
  };
  const timeLabel = iso => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  function renderHistory() {
    const { sessions, dayCutoff } = getState();
    const done = sessions.filter(s => s.status === 'completed' || s.status === 'skipped');

    if (filterActId && !done.some(s => s.activityId === filterActId)) filterActId = '';

    const wk = weekMinutes(sessions, Date.now(), dayCutoff);
    const comp = completionStats(done);
    $('#hist-insights').innerHTML = done.length
      ? `<div class="ins-grid">
          <div class="ins-cell cut"><small>Last 7 days</small><b class="disp">${fmt(wk.thisWeek)} min</b><small>vs ${fmt(wk.lastWeek)} prev 7d</small></div>
          <div class="ins-cell cut"><small>Completion</small><b class="disp">${comp.rate}%</b><small>${comp.completedCount} done · ${comp.skippedCount} skipped</small></div>
        </div>`
      : '';

    const per = perActivity(sessions);
    const max = Math.max(1, ...per.map(p => p.minutes));
    $('#hist-totals').innerHTML = per.length
      ? `<h3 class="sec disp">Last 30 days</h3>` + per.map(p =>
          `<button type="button" class="brow" data-actid="${esc(p.id)}" aria-pressed="${filterActId === p.id}"><span>${esc(p.name)}</span><b>${fmt(p.minutes)}</b><i style="--w:${(p.minutes / max).toFixed(3)}"></i></button>`).join('')
      : '';

    $('#hist-bar').hidden = done.length === 0;
    $('#btn-hist-comments').setAttribute('aria-pressed', String(commentOnly));
    const chip = $('#hist-active-tech');
    if (filterActId) {
      const match = per.find(p => p.id === filterActId) || done.find(s => s.activityId === filterActId);
      chip.hidden = false;
      chip.textContent = `${match ? (match.name || match.activityName) : 'Filtered'} ×`;
    } else {
      chip.hidden = true;
      chip.textContent = '';
    }

    const shown = done.filter(s =>
      (!filterActId || s.activityId === filterActId) &&
      (!commentOnly || (typeof s.comment === 'string' && s.comment.trim()))
    );
    const groups = groupByDay(shown, dayCutoff);
    $('#hist-list').innerHTML = groups.length
      ? groups.map(g => `<section class="day"><header><h3 class="disp">${esc(dayLabel(g.key, dayCutoff))}</h3><span>${fmt(g.minutes)} min</span></header>
          ${g.items.map(s => {
            const c = typeof s.comment === 'string' ? s.comment.trim() : '';
            return `<button type="button" class="hrow ${s.status}" data-sid="${esc(s.id)}"><time>${timeLabel(s.finishedAt || s.startedAt)}</time><span>${esc(s.activityName)}</span><b>${s.status === 'completed' ? fmt(s.activeMinutes) + ' min' : 'skipped'}</b>${c ? `<p class="hcomment">${esc(c)}</p>` : ''}</button>`;
          }).join('')}
        </section>`).join('')
      : `<p class="empty-note">${done.length ? 'No sessions match this filter. Clear a filter or tap another session.' : 'Nothing logged yet. Press Start to unseal your first Technique.'}</p>`;
  }

  $('#btn-hist-comments').onclick = () => {
    commentOnly = !commentOnly;
    renderHistory();
  };

  $('#hist-active-tech').onclick = () => {
    filterActId = '';
    renderHistory();
  };

  $('#hist-totals').onclick = e => {
    const bar = e.target.closest('.brow[data-actid]');
    if (!bar) return;
    const id = bar.dataset.actid;
    filterActId = filterActId === id ? '' : id;
    renderHistory();
  };

  $('#hist-list').onclick = async e => {
    const row = e.target.closest('.hrow[data-sid]');
    if (!row) return;
    const { sessions } = getState();
    const s = sessions.find(x => x.id === row.dataset.sid);
    if (!s) return;
    const { r, values } = await promptComment(s.comment || '', { allowDelete: true });
    if (r === 'delete') {
      if (!(await ask('Delete session?', `Remove ${s.activityName} (${s.status === 'completed' ? fmt(s.activeMinutes) + ' min' : 'skipped'}) from History and stats?`, 'Delete'))) return;
      await del('sessions', s.id);
    } else if (r === 'save') {
      await put('sessions', { ...s, comment: (values.comment || '').trim() });
    } else {
      return;
    }
    await load();
    renderHome();
    syncDrawerMeta();
    renderHistory();
  };

  return {
    renderHistory,
    resetFilters() { commentOnly = false; filterActId = ''; },
  };
}
