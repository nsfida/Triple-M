/*
 * Expenses — TRN numbers of the suppliers.
 *
 *   • trnIndex(rows)      one entry per supplier (upper / lower case and spaces do not matter) with every TRN written for it
 *   • bestTrn(...)        the TRN to fill in for a supplier: the valid one used most, then the latest
 *   • createTrnCheck(app) the side panel "TRN check": suppliers with different TRNs → choose the right one → the entries are
 *                         corrected and saved like any other change; entries without a TRN that is known → filled in
 *
 * Nothing is changed before the user presses a button.
 */
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const dmy = iso => (iso ? `${String(iso).slice(8, 10)}/${String(iso).slice(5, 7)}/${String(iso).slice(0, 4)}` : '—');
export const supplierKey = value => String(value ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
/** the TRN without spaces and dashes; '' when there is none (---, N/A, 0 …) */
export function trnKey(value) {
  const text = String(value ?? '').replace(/[^0-9a-z]/gi, '').toUpperCase();
  return !text || /^(NA|NIL|NONE|NO|NOTRN|0+)$/.test(text) ? '' : text;
}
/** a UAE tax registration number has 15 digits and starts with 1 */
export const trnValid = key => /^1\d{14}$/.test(key);

export function trnIndex(rows) {
  const map = new Map();
  rows.forEach((row, index) => {
    const key = supplierKey(row.supplier); if (!key) return;
    let s = map.get(key); if (!s) { s = { key, name: '', trns: new Map(), missing: [], rows: 0 }; map.set(key, s); }
    s.name = s.name || String(row.supplier).replace(/\s+/g, ' ').trim(); s.rows += 1;
    const trn = trnKey(row.trn_number); if (!trn) { s.missing.push(row); return; }
    let t = s.trns.get(trn); if (!t) { t = { trn, shown: '', rows: [], last: '', at: 0, valid: trnValid(trn) }; s.trns.set(trn, t); }
    t.rows.push(row); t.shown = String(row.trn_number).trim(); t.at = index; if ((row.entry_date || '') > t.last) t.last = row.entry_date || '';
  });
  return map;
}
export const bestTrn = s => (s ? [...s.trns.values()].sort((a, b) => Number(b.valid) - Number(a.valid) || b.rows.length - a.rows.length || b.at - a.at)[0] || null : null);
/** more than one TRN, and nobody confirmed that exactly these are all right */
export function trnConflict(s, checked = {}) {
  if (!s || s.trns.size < 2) return false;
  const ok = new Set(((checked[s.key] || {}).trns || []).map(trnKey));
  return [...s.trns.keys()].some(k => !ok.has(k));
}

export function createTrnCheck(app) {
  const panel = document.getElementById('trnPanel'), body = document.getElementById('trnBody'), foot = document.getElementById('trnFooter'), sub = document.getElementById('trnSub'), tabs = document.getElementById('trnTabs');
  let checked = {}, tab = 'diff', pick = new Map(), open = new Set(), off = new Set(), busy = false, find = '';
  const lists = () => {
    const all = [...trnIndex(app.rows()).values()];
    return { diff: all.filter(s => trnConflict(s, checked)).sort((a, b) => b.rows - a.rows), ok: all.filter(s => s.trns.size > 1 && !trnConflict(s, checked)),
      missing: all.filter(s => s.trns.size && s.missing.length && !trnConflict(s, checked)).sort((a, b) => b.missing.length - a.missing.length) };
  };
  const hit = s => !find || s.key.includes(find) || [...s.trns.keys()].some(k => k.includes(find.toUpperCase()));
  const chosen = s => { const k = pick.get(s.key); return k && s.trns.has(k) ? s.trns.get(k) : null; };
  const wrongOf = s => { const c = chosen(s); return c ? [...s.trns.values()].filter(t => t !== c).flatMap(t => t.rows) : []; };

  function render() {
    const L = lists(), canEdit = app.canEdit();
    sub.textContent = L.diff.length ? `${L.diff.length} supplier${L.diff.length === 1 ? '' : 's'} with different TRNs` : 'Every supplier has one TRN';
    tabs.innerHTML = [['diff', 'Different TRNs', L.diff.length], ['missing', 'TRN missing', L.missing.reduce((n, s) => n + s.missing.length, 0)], ['ok', 'Checked', L.ok.length]]
      .map(([k, l, n]) => `<button type="button" data-trn-tab="${k}" class="${k === tab ? 'on' : ''}">${l}${n ? `<i>${n}</i>` : ''}</button>`).join('');
    const list = L[tab].filter(hit), shown = list.slice(0, 80);
    const search = L[tab].length > 6 ? `<input type="search" class="trn-find" data-trn-find placeholder="Find a supplier or TRN" value="${esc(find)}" aria-label="Find a supplier or TRN">` : '';
    const line = r => `<li><span>${dmy(r.entry_date)}</span><span>${esc(r.invoice_number || 'no invoice no.')}</span><span>${esc(r.spent_by || '')}</span><button type="button" class="sp-btn sp-btn-small" data-trn-go="${esc(r.clientId)}">Open</button></li>`;
    const card = s => {
      const all = [...s.trns.values()].sort((a, b) => b.rows.length - a.rows.length), c = chosen(s), wrong = wrongOf(s);
      return `<section class="trn-card" data-s="${esc(s.key)}"><header><b>${esc(s.name)}</b><small>${s.rows} entr${s.rows === 1 ? 'y' : 'ies'}${s.missing.length ? ` · ${s.missing.length} without TRN` : ''}</small></header>
        ${all.map(t => { const id = `${s.key}|${t.trn}`; return `<div class="trn-row ${c === t ? 'on' : c ? 'wrong' : ''}"><label><input type="radio" name="trn-${esc(s.key)}" data-trn-pick="${esc(t.trn)}" ${c === t ? 'checked' : ''} ${tab === 'ok' || !canEdit ? 'disabled' : ''}><span class="trn-no">${esc(t.shown)}</span></label>
          <span class="trn-tags">${t.valid ? '' : `<em class="trn-tag bad" title="A TRN has 15 digits and starts with 1">${/^\d+$/.test(t.trn) ? `${t.trn.length} digits` : 'not a number'}</em>`}${t === all[0] && all.length > 1 && t.rows.length > all[1].rows.length ? '<em class="trn-tag">used most</em>' : ''}</span>
          <button type="button" class="trn-count" data-trn-list="${esc(id)}" aria-expanded="${open.has(id)}">${t.rows.length} entr${t.rows.length === 1 ? 'y' : 'ies'} · last ${dmy(t.last)}</button></div>
          ${open.has(id) ? `<ul class="trn-list">${[...t.rows].reverse().slice(0, 30).map(line).join('')}${t.rows.length > 30 ? `<li class="muted">and ${t.rows.length - 30} more</li>` : ''}</ul>` : ''}`; }).join('')}
        ${canEdit ? `<footer>${tab === 'ok' ? `<span>Confirmed by ${esc((checked[s.key] || {}).by || '')}</span><button type="button" class="sp-btn" data-trn="unok">Check again</button>`
          : `<span>${c ? `${wrong.length} entr${wrong.length === 1 ? 'y gets' : 'ies get'} ${esc(c.shown)}` : 'Choose the right TRN'}</span><button type="button" class="sp-btn" data-trn="ok" title="This supplier really has more than one TRN (branches)">All are right</button><button type="button" class="sp-btn sp-btn-primary" data-trn="fix" ${wrong.length ? '' : 'disabled'}>Correct ${wrong.length || ''}</button>`}</footer>` : ''}</section>`;
    };
    const miss = s => { const b = bestTrn(s); return `<label class="trn-miss"><input type="checkbox" data-trn-miss="${esc(s.key)}" ${off.has(s.key) ? '' : 'checked'} ${canEdit ? '' : 'disabled'}><span><b>${esc(s.name)}</b><small>${s.missing.length} entr${s.missing.length === 1 ? 'y' : 'ies'} without TRN</small></span><span class="trn-no">${esc(b.shown)}</span></label>`; };
    body.innerHTML = `${search}${shown.length ? (tab === 'missing' ? `<div class="trn-misses">${shown.map(miss).join('')}</div>` : shown.map(card).join('')) + (list.length > shown.length ? `<p class="cdr-help">and ${list.length - shown.length} more — use the search.</p>` : '')
      : `<div class="cdr-ok"><b>${find ? 'Nothing found.' : tab === 'diff' ? 'No supplier has different TRNs.' : tab === 'missing' ? 'No TRN is missing.' : 'Nothing here.'}</b><span>${tab === 'missing' && !find ? 'Only suppliers whose TRN is known from another entry are listed.' : ''}</span></div>`}`;
    const fill = L.missing.filter(s => !off.has(s.key)).reduce((n, s) => n + s.missing.length, 0);
    foot.innerHTML = `<button type="button" class="sp-btn" data-trn="close">Close</button><span class="dpr-spacer"></span>${tab === 'missing' && L.missing.length && canEdit ? `<button type="button" class="sp-btn sp-btn-primary" data-trn="fill" ${fill ? '' : 'disabled'}>Fill in ${fill} TRN${fill === 1 ? '' : 's'}</button>` : ''}`;
  }

  async function mark(s, trns) { busy = true; try { checked = await app.call('cc_trn_ok', { p_supplier: s.key, p_trns: trns }); } catch (error) { app.showToast(/function|schema/i.test(error.message) ? 'Run migrations/SQL_088.sql in Supabase first.' : error.message, true); } busy = false; render(); app.changed(); }

  panel.addEventListener('click', event => {
    if (busy) return;
    const t = event.target.closest('[data-trn-tab]'); if (t) { tab = t.dataset.trnTab; find = ''; render(); body.scrollTop = 0; return; }
    const l = event.target.closest('[data-trn-list]'); if (l) { const id = l.dataset.trnList; if (open.has(id)) open.delete(id); else open.add(id); render(); return; }
    const go = event.target.closest('[data-trn-go]'); if (go) { panel.close(); app.goTo(go.dataset.trnGo); return; }
    const act = event.target.closest('[data-trn]')?.dataset.trn; if (!act) return;
    if (act === 'close') { panel.close(); return; }
    if (act === 'fill') { const L = lists(), jobs = L.missing.filter(s => !off.has(s.key)).flatMap(s => { const b = bestTrn(s); return s.missing.map(row => [row, b.shown]); }); const n = app.setTrn(jobs); app.showToast(`${n} TRN${n === 1 ? '' : 's'} filled in. Saving automatically.`); render(); return; }
    const s = trnIndex(app.rows()).get(event.target.closest('[data-s]')?.dataset.s); if (!s) return;
    if (act === 'fix') { const c = chosen(s), wrong = wrongOf(s); if (!c || !wrong.length) return; const n = app.setTrn(wrong.map(row => [row, c.shown])); app.showToast(`${s.name}: ${n} entr${n === 1 ? 'y' : 'ies'} corrected to ${c.shown}. Saving automatically.`); pick.delete(s.key); render(); }
    if (act === 'ok') mark(s, [...s.trns.keys()]);
    if (act === 'unok') mark(s, []);
  });
  panel.addEventListener('change', event => {
    const p = event.target.closest('[data-trn-pick]'); if (p) { pick.set(p.closest('[data-s]').dataset.s, p.dataset.trnPick); render(); }
    const m = event.target.closest('[data-trn-miss]'); if (m) { if (m.checked) off.delete(m.dataset.trnMiss); else off.add(m.dataset.trnMiss); render(); }
  });
  panel.addEventListener('input', event => { if (event.target.matches('[data-trn-find]')) { find = event.target.value.trim().toLowerCase(); render(); const i = body.querySelector('[data-trn-find]'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } } });
  document.getElementById('closeTrnPanel').addEventListener('click', () => panel.close());

  return {
    checked: () => checked,
    async load() { try { checked = (await app.call('cc_trn_ok', {})) || {}; } catch (_) { checked = {}; } app.changed(); },   // before SQL_088: every difference is shown
    open(key) { tab = 'diff'; find = ''; open = new Set(); off = new Set(); if (!lists().diff.length) tab = lists().missing.length ? 'missing' : 'diff'; if (key) find = key; if (!panel.open) panel.showModal(); render(); body.scrollTop = 0; }
  };
}
