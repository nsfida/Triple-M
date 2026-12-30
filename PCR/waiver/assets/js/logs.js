/* =====================================================================
   PRS · clearing the activity logs (v135, SQL_098) — PCR.Logs.open(key, after)
   One side panel for every module, for administrators only. dw.log_list() in the database says which logs there are and which
   lines are never cleared (notes, who saw a card number, the list of cleared logs).
   ===================================================================== */
(function (global) {
'use strict';
const { U, API, $, $$, icon, Toast, Perms, Skel, Shell } = global.PCR, esc = U.esc;
const AGE = [[365, '1 year'], [180, '6 months'], [90, '3 months'], [30, '1 month'], [0, 'Everything']], NF = { 365: 'n365', 180: 'n180', 90: 'n90', 30: 'n30', 0: 'n' };
const kb = b => b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : b >= 1024 ? Math.round(b / 1024) + ' KB' : (b || 0) + ' B';
const err = e => /prs_log|schema cache/i.test(e.message) ? 'Run migrations/SQL_098.sql in Supabase first.' : e.message;
let D = null, days = 180, pick = new Set(), only = null, after = null, busy = false, back = null, changed = false;
const P = () => $('#lgPanel'), L = () => D.logs.filter(l => !only || only.includes(l.key)), num = l => Number(l[NF[days]] || 0), chosen = () => L().filter(l => pick.has(l.key) && num(l));
function draw() {
  const p = P(), n = chosen().reduce((a, l) => a + num(l), 0);
  $('.lg-body', p).innerHTML = `<div class="panel"><h4>${icon('clock')}Which lines?</h4><div class="lg-age" role="group">${AGE.map(([k, l]) => `<button type="button" class="${k === days ? 'on' : ''}" data-age="${k}" aria-pressed="${k === days}">${k ? 'Older than ' : ''}${l}</button>`).join('')}</div></div>
    <div class="panel"><h4>${icon('list')}Logs<span class="spacer"></span>${L().length > 1 ? `<button type="button" class="btn btn-xs" data-lall>${L().every(l => pick.has(l.key)) ? 'None' : 'Select all'}</button>` : ''}</h4>
      ${L().map(l => `<label class="lg-row ${num(l) ? '' : 'none'}"><span class="check"><input type="checkbox" data-lk="${l.key}" ${pick.has(l.key) ? 'checked' : ''}><span></span></span><span class="grow"><b>${esc(l.module)}</b><small>${esc(l.label)}${l.keep ? `. Always kept: ${esc(l.keep)}` : ''}</small></span><span class="lg-n"><b>${U.int(num(l))}</b><small>of ${U.int(l.n)} · ${kb(l.bytes)}</small></span></label>`).join('')}
      ${only ? '<button type="button" class="btn btn-xs mt-sm" data-lmore>Show the logs of all modules</button>' : ''}</div>
    <div class="notice amber">${icon('info')}<span>Only the history lines go. Customers, rentals, vehicles, payments and settings are not touched, but the <b>History</b> tabs of these records become shorter too. Cash counts and payments keep their own history, which cannot be cleared here.</span></div>
    ${D.cleared.length ? `<div class="panel"><h4>${icon('history')}Cleared before</h4>${D.cleared.map(c => `<div class="lg-old"><span class="grow">${esc(c.d.log || '')}<small>${c.d.older_than_days ? `older than ${c.d.older_than_days} days` : 'everything'} · ${U.int(c.d.lines)} lines</small></span><small>${esc(c.by || '')}<br>${esc(U.fmtTS(c.at))}</small></div>`).join('')}</div>` : ''}`;
  foot(n);
}
function foot(n, ask) {
  $('.lg-foot', P()).innerHTML = ask ? `<span class="lg-ask">${icon('alert')}<span><b>Delete ${U.int(n)} lines for good?</b><small>This cannot be undone.</small></span></span><span class="spacer"></span><button type="button" class="btn" data-lno>Cancel</button><button type="button" class="btn btn-danger" data-lyes>${icon('trash')}Yes, delete</button>`
    : `<small class="muted">${n ? `${U.int(n)} lines chosen` : 'Nothing to delete with this choice'}</small><span class="spacer"></span><button type="button" class="btn" data-lx>Close</button><button type="button" class="btn btn-danger" data-lgo ${n ? '' : 'disabled'}>${icon('trash')}Delete…</button>`;
}
async function load() { try { D = await API.call('prs_logs'); if (P() && !P().hidden) draw(); } catch (e) { $('.lg-body', P()).innerHTML = `<div class="notice rose">${icon('alert')}<span>${esc(err(e))}</span></div>`; } }
async function run() {
  busy = true; let total = 0; const f = $('.lg-foot', P()), say = t => { f.innerHTML = `<span class="lg-ask">${icon('refresh')}<span><b>${esc(t)}</b><small>Please keep this panel open.</small></span></span>`; };
  try { for (const l of chosen()) { let done = 0, until = null, r; say(`${l.module}…`); do { r = await API.call('prs_log_clear', { p_key: l.key, p_days: days, p_until: until, p_done: done }); done += r.n; total += r.n; until = r.until; say(`${l.module}: ${U.int(done)} lines deleted`); } while (r.left > 0 && r.n > 0); }
    changed = true; Toast.ok(`${U.int(total)} lines deleted`, 'The space is used again for new records.'); } catch (e) { Toast.err('Stopped', `${total ? `${U.int(total)} lines were deleted. ` : ''}${err(e)}`); } finally { busy = false; }
  await load();
}
function close() { const p = P(); if (!p || busy) return; p.classList.remove('open'); setTimeout(() => { p.hidden = true; }, 180); document.documentElement.classList.remove('nf-lock'); if (back && back.isConnected) back.focus(); if (changed && after) after(); }
function open(keys, cb) {
  let p = P(); back = document.activeElement; only = keys ? [].concat(keys) : null; pick = new Set(only || []); after = cb; changed = false; D = null;
  if (!p) {
    p = document.createElement('div'); p.id = 'lgPanel'; p.className = 'nf-wrap'; p.innerHTML = `<div class="nf-back" data-lx></div><aside class="nf-side lg-side" role="dialog" aria-modal="true" aria-label="Clear activity logs"><header><span class="nf-hic">${icon('archive')}</span><div><h3>Clear activity logs</h3><p>Administrators only</p></div><span class="spacer"></span><button type="button" class="icon-btn ghost" data-lx aria-label="Close">${icon('x')}</button></header><div class="lg-body"></div><footer class="lg-foot"></footer></aside>`; document.body.appendChild(p);
    p.addEventListener('click', e => { const q = s => e.target.closest(s); let b; if (busy) return; if (q('[data-lx]')) return close(); if ((b = q('[data-age]'))) { days = Number(b.dataset.age); return draw(); } if (q('[data-lmore]')) { only = null; return draw(); }
      if (q('[data-lall]')) { const all = L().every(l => pick.has(l.key)); L().forEach(l => pick[all ? 'delete' : 'add'](l.key)); return draw(); } const n = D ? chosen().reduce((a, l) => a + num(l), 0) : 0; if (q('[data-lgo]')) return foot(n, true); if (q('[data-lno]')) return foot(n); if (q('[data-lyes]')) return run(); });
    p.addEventListener('change', e => { const k = e.target.dataset.lk; if (k) { pick[e.target.checked ? 'add' : 'delete'](k); draw(); } });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !p.hidden) { e.preventDefault(); e.stopImmediatePropagation(); close(); } }, true);      // the lists are drawn again, so the focus can be anywhere
  }
  $('.lg-body', p).innerHTML = Skel.lines([60, 50, 50, 50]); $('.lg-foot', p).innerHTML = ''; p.hidden = false; document.documentElement.classList.add('nf-lock'); requestAnimationFrame(() => { p.classList.add('open'); $('[data-lx].icon-btn', p).focus(); }); load();
}
global.PCR.Logs = { open };
})(window);
