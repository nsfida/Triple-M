/*
 * Cash Vault — "Check dates": finds daily counts that stand on the wrong date and corrects them together.
 *
 * Every date can have one count. The saved counts are compared with everything that says which day a count belongs to:
 *   an Excel backup (optional) · the cash the books show for each day · the counted figure kept with a cash difference ·
 *   the day the count was entered · the date it had before · the date on this screen (changes that could not be saved).
 * proposeCashDates() only proposes; nothing is saved before the user presses Save, and cc_cash_counts_fix saves all or nothing.
 */
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const dmy = iso => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');
const money = n => (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const CASH_VALUES = { qty_1000: 100000, qty_500: 50000, qty_200: 20000, qty_100: 10000, qty_50: 5000, qty_20: 2000, qty_10: 1000, qty_5: 500, qty_1: 100, qty_050: 50, qty_025: 25 };
const FIELDS = Object.keys(CASH_VALUES);
const qtyOf = row => { const q = {}; FIELDS.forEach(f => { q[f] = Math.max(0, Math.round(Number(row[f]) || 0)); }); return q; };
const centsOf = q => FIELDS.reduce((t, f) => t + q[f] * CASH_VALUES[f], 0);
const sameQty = (a, b) => FIELDS.every(f => a[f] === b[f]);
const toCents = v => Math.round(Number(v) * 100);
const addDay = (iso, n) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const validDay = (d, today) => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && d >= '2015-01-01' && d <= today;

// best assignment rows → columns (rows ≤ columns), highest total score (Hungarian method)
function assign(score) {
  const n = score.length, m = n ? score[0].length : 0, INF = 1e15;
  const u = Array(n + 1).fill(0), v = Array(m + 1).fill(0), p = Array(m + 1).fill(0), way = Array(m + 1).fill(0);
  for (let i = 1; i <= n; i += 1) {
    p[0] = i; let j0 = 0; const minv = Array(m + 1).fill(INF), used = Array(m + 1).fill(false);
    do {
      used[j0] = true; const i0 = p[j0]; let delta = INF, j1 = 0;
      for (let j = 1; j <= m; j += 1) if (!used[j]) {
        const cur = -score[i0 - 1][j - 1] - u[i0] - v[j];
        if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
        if (minv[j] < delta) { delta = minv[j]; j1 = j; }
      }
      for (let j = 0; j <= m; j += 1) if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta;
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  const out = Array(n).fill(-1);
  for (let j = 1; j <= m; j += 1) if (p[j]) out[p[j] - 1] = j - 1;
  return out;
}

/* data: {today, rows, books, counted} from cc_cash_counts_check · screen: rows kept on this device · backup: [{count_date, qty_…}] */
export function proposeCashDates(data, screen = [], backup = []) {
  const { today, rows, books = {}, counted = {} } = data;
  const onScreen = new Map(screen.filter(s => s.id).map(s => [s.id, s]));
  const bak = new Map(backup.map(b => [b.count_date, qtyOf(b)]));
  const perDay = {}; rows.forEach(r => { perDay[r.entered] = (perDay[r.entered] || 0) + 1; });
  const days = new Set();
  rows.forEach(r => [r.count_date, r.first_date, r.entered, onScreen.get(r.id)?.count_date].forEach(d => { if (validDay(d, today)) days.add(d); }));
  bak.forEach((_, d) => { if (validDay(d, today)) days.add(d); });
  const sorted = [...days].sort();
  if (sorted.length) for (let d = sorted[0], i = 0; d <= today && i < 420; d = addDay(d, 1), i += 1) days.add(d);
  let spare = sorted[0] || today; while (days.size < rows.length) { spare = addDay(spare, -1); days.add(spare); }
  const cols = [...days].sort();

  // are the counts entered on the same day or the next morning? (from the counts that agree with the books on one day only)
  let same = 0, next = 0;
  rows.forEach(r => { if (perDay[r.entered] > 2) return; const c = centsOf(qtyOf(r)), at = c ? cols.filter(d => books[d] != null && toCents(books[d]) === c) : []; if (at.length === 1) { if (at[0] === r.entered) same += 1; else if (addDay(at[0], 1) === r.entered) next += 1; } });
  const lag = next > same ? 1 : 0;

  const rate = (r, day) => {
    const s = onScreen.get(r.id), saved = qtyOf(r), variants = [{ from: 'saved', q: saved }];
    if (s && !sameQty(qtyOf(s), saved)) variants.push({ from: 'screen', q: qtyOf(s) });
    const b = bak.get(day); let pts = 0; const why = [];
    const add = (n, text) => { pts += n; if (text) why.push(text); };
    let best = null;
    variants.forEach(v => {
      const c = centsOf(v.q), w = []; let p = 0;
      if (b && sameQty(b, v.q)) { p += 200; w.push('same count in the Excel backup'); }
      if (c > 0 && books[day] != null && toCents(books[day]) === c) { p += 40; w.push('equals the cash in the books that day'); if (r.count_date === day) p += 35; }
      if (c > 0 && counted[day] != null && toCents(counted[day]) === c) { p += 30; w.push('equals the counted cash kept for that day'); }
      if (!best || p > best.p) best = { ...v, p, w };
    });
    add(best.p); why.push(...best.w);
    if (r.first_date === day) add(20, 'the date it had before it was changed');
    if (perDay[r.entered] <= 2) { if (r.entered === addDay(day, lag)) add(30, lag ? 'entered the next day, as usual' : 'entered on that day'); else if (r.entered === addDay(day, 1 - lag)) add(8); }
    if (r.count_date === day) add(6);
    if (s && s.count_date === day) add(5);
    if (books[day] != null || r.count_date === day) pts -= Math.min(4, Math.abs(Date.parse(day) - Date.parse(validDay(r.count_date, today) ? r.count_date : today)) / 86400000 * 0.05);
    return { pts, why, from: best.from, q: best.q, sure: why.length > 0 };
  };
  const rated = rows.map(r => cols.map(d => rate(r, d)));
  const pick = rows.length ? assign(rated.map(line => line.map(x => x.pts))) : [];
  const list = rows.map((r, i) => {
    const day = cols[pick[i]], x = rated[i][pick[i]], s = onScreen.get(r.id), saved = qtyOf(r), variants = { saved };
    if (s && !sameQty(qtyOf(s), saved)) variants.screen = qtyOf(s);
    let from = x.from; const b = bak.get(day);
    if (b && !sameQty(b, variants[from])) {
      variants.backup = b;
      const ok = q => books[day] != null && toCents(books[day]) === centsOf(q);
      if (ok(b) && !ok(variants[from])) from = 'backup';
    }
    return { key: r.id, id: r.id, updated_at: r.updated_at, now: r.count_date, screen: s && s.count_date !== r.count_date ? s.count_date : '', day, from, variants, why: x.why, sure: x.sure, on: true, entered: r.entered };
  });
  // counts that are not in the database: typed on this device and never saved, or only in the backup
  const taken = new Set(list.map(x => x.day));
  const extra = (row, from, key) => {
    const q = qtyOf(row); if (!centsOf(q)) return;
    if (from === 'screen' && list.some(x => Object.values(x.variants).some(v => sameQty(v, q)) && (x.day === row.count_date || !validDay(row.count_date, today) || taken.has(row.count_date)))) return;   // a pasted copy
    const hit = cols.find(d => !taken.has(d) && books[d] != null && toCents(books[d]) === centsOf(q));
    const own = validDay(row.count_date, today) && !taken.has(row.count_date) ? row.count_date : '';
    const day = own && (!hit || toCents(books[own] ?? NaN) === centsOf(q) || from === 'backup') ? own : hit || own;
    if (from === 'backup' && !day) return;
    if (day) taken.add(day);
    list.push({ key, id: '', now: '', screen: from === 'screen' ? row.count_date : '', day: day || '', from, variants: { [from]: q }, why: [from === 'backup' ? 'only in the Excel backup' : 'typed on this device, not saved yet'].concat(day && toCents(books[day] ?? NaN) === centsOf(q) ? [`equals the cash in the books on ${dmy(day)}`] : []), sure: Boolean(day), on: Boolean(day), entered: '' });
  };
  screen.filter(s => !s.id).forEach((s, i) => extra(s, 'screen', `s${i}`));
  bak.forEach((q, d) => { if (validDay(d, today) && !taken.has(d)) extra({ ...q, count_date: d }, 'backup', `b${d}`); });
  return list.sort((a, b) => (a.day || '9').localeCompare(b.day || '9'));
}

export const cashChanged = x => x.on && (!x.id || x.day !== x.now || x.from !== 'saved');

export function createCashRepair(app) {
  const panel = document.getElementById('cashDatesPanel'), body = document.getElementById('cashDatesBody'), foot = document.getElementById('cashDatesFooter'), sub = document.getElementById('cashDatesSub');
  let data = null, list = [], backup = [], backupName = '', all = false, busy = false, before = null;
  const FROM = { saved: 'as saved', screen: 'as typed on this device', backup: 'from the Excel backup' };
  const bookDiff = x => (x.day && data.books[x.day] != null ? toCents(data.books[x.day]) - centsOf(x.variants[x.from]) : null);

  function problems() {
    const seen = new Map(), bad = new Map();
    list.filter(x => x.on || x.id).forEach(x => {
      const d = x.on ? x.day : x.now;
      if (x.on && !validDay(x.day, data.today)) bad.set(x.key, 'Choose a date (not in the future).');
      else if (seen.has(d)) { bad.set(x.key, `Another count is on ${dmy(d)}.`); bad.set(seen.get(d), `Another count is on ${dmy(d)}.`); } else seen.set(d, x.key);
    });
    return bad;
  }

  function render() {
    const bad = problems(), changes = list.filter(cashChanged), unsure = list.filter(x => x.on && !x.sure);
    const show = all ? list : list.filter(x => cashChanged(x) || !x.on || bad.has(x.key) || !x.sure || x.screen);
    sub.textContent = `${data.rows.length} saved counts · ${changes.length} to correct${unsure.length ? ` · ${unsure.length} to check yourself` : ''}`;
    body.innerHTML = `<p class="cdr-help">PRS compared every saved count with the cash in the books of each day, the day it was entered${backup.length ? ', the Excel backup' : ''} and the dates on this screen. <b>Nothing is changed until you press Save.</b> You can change any date here. If you have an Excel export from before the mistake, add it: it is the surest proof.</p>
      <div class="cdr-bar"><button type="button" class="sp-btn" data-cdr="file">${backup.length ? 'Use another Excel file' : 'Compare with an Excel backup'}</button><input type="file" accept=".xlsx,.xls" hidden data-cdr-file>${backupName ? `<span>${esc(backupName)} · ${backup.length} counts</span>` : ''}${unsure.some(x => x.screen && x.day !== x.screen) ? '<button type="button" class="sp-btn" data-cdr="screen" title="For the counts that nothing proves: take the date shown on this screen before">Unproven counts: use the dates on this screen</button>' : ''}<label class="cdr-all"><input type="checkbox" data-cdr-all ${all ? 'checked' : ''}> Show all ${list.length}</label></div>
      ${show.length ? `<div class="cdr-wrap"><table class="cdr-table"><thead><tr><th></th><th>Date</th><th class="n">Counted</th><th class="n">Books that day</th><th>Saved now</th><th>On this screen</th><th>Why</th></tr></thead><tbody>${show.map(x => {
        const diff = bookDiff(x), err = bad.get(x.key), moved = x.id && x.day !== x.now;
        return `<tr data-k="${esc(x.key)}" class="${err ? 'bad' : cashChanged(x) ? 'chg' : ''}${x.on ? '' : ' off'}"><td>${x.id ? '' : `<input type="checkbox" data-cdr-on ${x.on ? 'checked' : ''} aria-label="Add this count">`}</td>
          <td><input type="date" data-cdr-day value="${esc(x.day)}" max="${esc(data.today)}" aria-label="Date of the count">${err ? `<small class="cdr-err">${esc(err)}</small>` : ''}</td>
          <td class="n"><b>${money(centsOf(x.variants[x.from]) / 100)}</b>${Object.keys(x.variants).length > 1 ? `<select data-cdr-from aria-label="Which count">${Object.entries(x.variants).map(([k, q]) => `<option value="${k}" ${k === x.from ? 'selected' : ''}>${money(centsOf(q) / 100)} ${FROM[k]}</option>`).join('')}</select>` : ''}</td>
          <td class="n">${x.day && data.books[x.day] != null ? money(data.books[x.day]) : '—'}${diff ? `<small class="cdr-diff">difference ${money(-diff / 100)}</small>` : ''}</td>
          <td class="${moved ? 'was' : ''}">${x.id ? dmy(x.now) : 'not saved'}</td><td>${x.screen ? dmy(x.screen) : ''}</td>
          <td class="why">${x.why.length ? esc(x.why.join(' · ')) : `<span class="cdr-chk">Nothing proves the day — please check${x.entered ? ` (entered ${dmy(x.entered)})` : ''}</span>`}</td></tr>`;
      }).join('')}</tbody></table></div>` : '<div class="cdr-ok"><b>All dates look right.</b><span>Every saved count agrees with its date.</span></div>'}`;
    foot.innerHTML = `<button type="button" class="sp-btn" data-cdr="close">Close</button>${app.hasAside() ? '<button type="button" class="sp-btn" data-cdr="drop" title="Forget the changes on this device that could not be saved">Keep the saved counts</button>' : ''}<span class="dpr-spacer"></span><button type="button" class="sp-btn sp-btn-primary" data-cdr="save" ${!changes.length || bad.size || busy || !app.canFix() ? 'disabled' : ''}>${busy ? 'Saving…' : changes.length ? `Save ${changes.length} correction${changes.length === 1 ? '' : 's'}` : 'Nothing to correct'}</button>`;
  }
  const propose = () => { list = proposeCashDates(data, app.screenRows(), backup); };

  async function load() {
    body.innerHTML = '<div class="cdr-ok"><span>Comparing the counts…</span></div>'; foot.innerHTML = ''; sub.textContent = '';
    data = await app.call('cc_cash_counts_check', {}); propose(); render();
  }
  async function readBackup(file) {
    const XLSX = await app.loadXLSX(), rows = app.readCashSheet(XLSX, XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: false }));
    if (!rows || !rows.length) throw new Error('This file has no “Cash Vault” sheet with daily counts.');
    const seen = new Set(); backup = rows.filter(r => !seen.has(r.count_date) && seen.add(r.count_date)); backupName = file.name; propose(); render();
  }
  const payload = (x, day = x.day, q = x.variants[x.from]) => ({ id: x.id || null, updated_at: x.updated_at || null, count_date: day, ...q });

  async function save() {
    const changes = list.filter(cashChanged); if (!changes.length || busy) return;
    busy = true; render();
    try {
      const old = changes.filter(x => x.id).map(x => ({ id: x.id, count_date: x.now, ...x.variants.saved }));
      const res = await app.call('cc_cash_counts_fix', { p_rows: changes.map(x => payload(x)), p_note: 'Check dates' });
      before = old.length ? old : null; busy = false; panel.close();
      await app.onFixed({ changed: res.changed, undo: Boolean(before) });
    } catch (error) { busy = false; render(); app.showToast(`Nothing was changed: ${error.message}`, true); }
  }
  // puts the counts of the last correction back (made in this window)
  async function undo() {
    if (!before) return;
    const now = await app.call('cc_cash_counts_check', {}), at = new Map(now.rows.map(r => [r.id, r.updated_at]));
    const res = await app.call('cc_cash_counts_fix', { p_rows: before.filter(x => at.has(x.id)).map(x => ({ ...x, updated_at: at.get(x.id) })), p_note: 'Correction undone' });
    before = null; await app.onFixed({ changed: res.changed, undo: false, undone: true });
  }

  panel.addEventListener('click', async event => {
    const act = event.target.closest('[data-cdr]')?.dataset.cdr; if (!act || busy) return;
    if (act === 'close') panel.close();
    if (act === 'file') body.querySelector('[data-cdr-file]').click();
    if (act === 'screen') { list.filter(x => x.on && !x.sure && validDay(x.screen, data.today)).forEach(x => { x.day = x.screen; x.why = ['the date on this screen']; x.sure = true; }); render(); }
    if (act === 'save') save();
    if (act === 'drop' && await app.ask('Keep the saved counts?', 'The changes on this device that could not be saved are forgotten. The counts in the database stay exactly as they are.', 'Keep the saved counts')) { app.dropAside(); panel.close(); }
  });
  panel.addEventListener('change', async event => {
    const t = event.target;
    if (t.matches('[data-cdr-all]')) { all = t.checked; render(); return; }
    if (t.matches('[data-cdr-file]')) { const f = t.files[0]; if (f) try { await readBackup(f); } catch (error) { app.showToast(error.message, true); } return; }
    const x = list.find(y => y.key === t.closest('[data-k]')?.dataset.k); if (!x) return;
    if (t.matches('[data-cdr-day]')) { x.day = t.value; x.why = ['date chosen by you']; x.sure = true; if (!x.id) x.on = true; }
    if (t.matches('[data-cdr-from]')) x.from = t.value;
    if (t.matches('[data-cdr-on]')) x.on = t.checked;
    render();
  });
  document.getElementById('closeCashDates').addEventListener('click', () => { if (!busy) panel.close(); });
  panel.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
  return {
    undo,
    async open() { if (!panel.open) panel.showModal(); try { await load(); } catch (error) { panel.close(); app.showToast(`The counts could not be checked: ${error.message}`, true); } }
  };
}
