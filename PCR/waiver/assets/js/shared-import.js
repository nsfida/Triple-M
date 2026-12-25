/* =====================================================================
   Shared import (v125) — one upload updates every section that uses the file
   ---------------------------------------------------------------------
   Two Caryaati files are used by more than one section:
     ContractDetails → Deposit Waiver, Customers Base (rental check), Vehicles Center (who has each car)
     CustomerData    → Deposit Waiver, Customers Base
   Each section keeps its own importer and its own rules. When a file is
   saved in one section, the other sections are opened out of sight, one
   after the other, and import the same file themselves — exactly as if it
   had been uploaded there. Pages register with PCR.Shared.host(...).
   ===================================================================== */
(function (global) {
'use strict';
const P = global.PCR, { U, API, $, $$, icon, Perms } = P, esc = U.esc;
const T = {
  dw: { label: 'Deposit Waiver', page: 'deposit-waiver/', open: 'deposit-waiver/#/import', area: 'dw.import', icon: 'shield',
    what: { contracts: 'contracts with a waiver, Cardoo booking or claim', customers: 'mobile numbers with country code of those contracts' } },
  cu: { label: 'Customers Base', page: 'customers/', open: { contracts: 'customers/#/rental-check', customers: 'customers/#/import' }, area: 'cu.customers', icon: 'people',
    what: { contracts: 'rental check — who has or had a rental in Caryaati', customers: 'new customers are added, customers on file are not changed' } },
  vc: { label: 'Vehicles Center', page: 'vehicles/', open: 'vehicles/#/maintenance', area: 'vc.maintenance', icon: 'car', what: { contracts: 'who has each car now' } }
};
const USE = { contracts: ['dw', 'cu', 'vc'], customers: ['dw', 'cu'] }, NAME = { contracts: 'ContractDetails', customers: 'CustomerData' };
const user = () => P.Shell.user || Perms.current || {};
const may = id => P.Apps.canOpen(id, user()) && Perms.can(user(), T[id].area, 'import');
const day = d => U.fmtDate(d), url = (id, kind) => P.ROOT + (typeof T[id].open === 'string' ? T[id].open : T[id].open[kind]);

let last = null, lastAt = 0;
async function status(force) {
  if (last && !force && Date.now() - lastAt < 60000) return last;
  try { last = await API.call('prs_import_status') || []; lastAt = Date.now(); S.missing = false; } catch (e) { last = []; S.missing = /not set up/i.test(e.message); }
  return last;
}
/** the date of the data: the date in the file name, else the day the file was saved */
function asOf(file) { const m = /(20\d{2})[-_]?(\d{2})[-_]?(\d{2})/.exec(file.name || ''); if (m && +m[2] <= 12 && +m[3] <= 31) return `${m[1]}-${m[2]}-${m[3]}`; const d = new Date(file.lastModified || Date.now()); return `${d.getFullYear()}-${U.pad(d.getMonth() + 1)}-${U.pad(d.getDate())}`; }
async function sha(file) { try { const h = await crypto.subtle.digest('SHA-256', await file.arrayBuffer()); return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join(''); } catch (e) { return ''; } }
/** which shared file is it? (from the column names) */
function kindOf(headers) {
  const h = new Set((headers || []).map(x => String(x == null ? '' : x).toLowerCase().replace(/[^a-z]/g, '')));
  if (h.has('contractno') && h.has('customername') && h.has('contractstatus') && h.has('pickup')) return 'contracts';
  if ((h.has('customerid') || h.has('customerno')) && h.has('nationality') && h.has('mobile')) return 'customers';
  return null;
}

/* ---------- "This file also updates" ---------- */
/** o: { kind, file, from, only } — puts the choice into `host`; returns { go(), file } or null when nobody else uses the file */
function box(host, o) {
  const ids = USE[o.kind].filter(id => id !== o.from), meta = { as_of: asOf(o.file), sha: '' };
  host.innerHTML = `<div class="si-box"><div class="si-h">${icon('refresh')}<b>${NAME[o.kind]} also updates</b><small>no need to upload it there again</small><span class="spacer"></span>${o.only === false ? '' : '<button type="button" class="btn btn-xs" data-si-only>Update only these</button>'}</div>
    <div class="si-rows">${ids.map(id => `<label class="si-row ${may(id) ? '' : 'off'}" data-si="${id}"><input type="checkbox" ${may(id) ? 'checked' : 'disabled'}><span class="si-ico">${icon(T[id].icon)}</span><span class="si-t"><b>${T[id].label}</b><small>${T[id].what[o.kind]}</small></span><em class="chip sm ${may(id) ? 't-slate' : 't-amber'}">${may(id) ? '…' : 'no import permission'}</em></label>`).join('')}</div></div>`;
  const el = host.firstElementChild, only = $('[data-si-only]', el), C = { kind: o.kind, file: o.file, from: o.from, meta, done: false,
    picked: () => ids.filter(id => { const i = $(`[data-si="${id}"] input`, el); return i && i.checked && !i.disabled; }),
    go: () => run(C), saved: ok => note(C, o.from, ok) };
  const upd = () => { if (only) only.disabled = !C.picked().length || C.done; };
  el.addEventListener('change', upd);
  if (only) only.onclick = () => { only.disabled = true; run(C); };
  C.ready = Promise.all([status(true), sha(o.file)]).then(([st, h]) => {
    meta.sha = h;
    ids.filter(may).forEach(id => {
      const x = st.find(s => s.kind === o.kind && s.target === id), row = $(`[data-si="${id}"]`, el), chip = $('em', row), inp = $('input', row); let txt = 'not imported yet', tone = 't-slate';
      if (S.missing) { txt = 'run SQL_089 first'; tone = 't-amber'; inp.checked = false; inp.disabled = true; row.classList.add('off'); }
      else if (x && h && x.sha === h) { txt = `has this file · ${U.fmtTS(x.at)}`; tone = 't-green'; inp.checked = false; }
      else if (x && x.as_of && x.as_of > meta.as_of) { txt = `has newer data · ${day(x.as_of)}`; tone = 't-amber'; inp.checked = false; row.title = 'This file is older than what the section has. Tick it only if you are sure.'; C.older = true; }
      else if (x) txt = `last ${x.as_of ? 'data ' + day(x.as_of) : 'import ' + day(x.at)}`;
      chip.className = 'chip sm ' + tone; chip.textContent = txt;
    }); upd(); if (o.onReady) o.onReady(C);
  }).catch(() => { upd(); });
  C.did = id => { const row = $(`[data-si="${id}"]`, el), c = $('em', row), i = $('input', row); c.className = 'chip sm t-green'; c.textContent = 'updated'; i.checked = false; i.disabled = true; upd(); };
  upd(); return C;
}
async function note(C, target, res) {
  try { await C.ready; if (!S.missing) await API.call('prs_import_log', { p_data: { kind: C.kind, target, file: C.file.name, sha: C.meta.sha, as_of: C.meta.as_of, rows: (res && res.rows) || null, via: C.from, ok: true, note: (res && res.text) || '' } }); lastAt = 0; } catch (e) { /* the log only: the import itself is saved */ }
}

/* ---------- the other sections import the file themselves ---------- */
let chain = Promise.resolve(), busy = 0;
global.addEventListener('beforeunload', e => { if (busy) { e.preventDefault(); e.returnValue = ''; } });
function dock() {
  let d = $('#siDock'); if (d) return d;
  d = document.createElement('div'); d.id = 'siDock'; d.className = 'si-dock'; d.setAttribute('role', 'status');
  d.innerHTML = `<div class="si-dh"><b>Updating the other sections</b><span class="spacer"></span><button type="button" class="icon-btn sm ghost" data-si-x title="Close" aria-label="Close" hidden>${icon('x')}</button></div><div class="si-dl"></div>`;
  document.body.appendChild(d); $('[data-si-x]', d).onclick = () => d.remove(); return d;
}
function line(C, id) {
  const l = document.createElement('div'); l.className = 'si-l wait'; l.innerHTML = `<span class="si-st">${icon('clock')}</span><span class="si-t"><b>${T[id].label}</b><small>waiting…</small></span>`;
  $('.si-dl', dock()).appendChild(l);
  return (st, txt, link) => { l.className = 'si-l ' + st; $('.si-st', l).innerHTML = st === 'work' ? '<i class="si-spin"></i>' : icon({ ok: 'check', warn: 'info', bad: 'alert', wait: 'clock' }[st]); $('small', l).textContent = txt; if (link && !$('a', l)) l.insertAdjacentHTML('beforeend', `<a class="btn btn-xs" href="${url(id, C.kind)}" target="_blank" rel="noopener">Open</a>`); };
}
function run(C) {
  const ids = C.picked(); if (!ids.length || C.done) return Promise.resolve([]); C.done = true; busy++;
  const d = dock(), x = $('[data-si-x]', d); x.hidden = true; $('.si-dh b', d).textContent = 'Updating the other sections';
  const jobs = ids.map(id => [id, line(C, id)]), out = [];
  chain = chain.then(async () => {
    await C.ready;
    for (const [id, say] of jobs) {
      say('work', 'opening…');
      try { const r = await inside(id, C, t => say('work', t)); out.push(Object.assign({ id }, r)); say(r.skip ? 'warn' : r.check ? 'warn' : 'ok', r.text, r.check || r.skip); if (!r.skip) { await note(C, id, r); if (C.did) C.did(id); } }
      catch (e) { out.push({ id, error: e.message }); say('bad', `Not updated: ${e.message}`, true); }
    }
  }).finally(() => { busy--; if (!busy) { const bad = $$('.si-l.bad', d).length; $('.si-dh b', d).textContent = bad ? 'Some sections were not updated' : 'All sections are up to date'; x.hidden = false; status(true).then(() => document.dispatchEvent(new CustomEvent('pcr:shared', { detail: out }))); } });
  return chain.then(() => out);
}
/** open the section out of sight and hand the file to its own importer */
async function inside(id, C, say) {
  const f = document.createElement('iframe'); f.className = 'si-frame'; f.setAttribute('aria-hidden', 'true'); f.tabIndex = -1; f.title = T[id].label; f.src = `${P.ROOT}${T[id].page}?import=1`; document.body.appendChild(f);
  try {
    const t0 = Date.now(); let h = null;
    while (!h) { if (Date.now() - t0 > 60000) throw new Error('the section did not open in time — upload the file there'); await U.sleep(150); try { const w = f.contentWindow; h = w && w.PCR && w.PCR.Shared && w.PCR.Shared._host && w.PCR.Shared._host.id === id ? w.PCR.Shared._host : null; } catch (e) { throw new Error('the section could not be opened'); } }
    say('loading its data…'); await limit(h.ready(), 90000, 'the section did not load in time');
    return await limit(h.run(C.kind, C.file, say), 15 * 60000, 'it took too long');
  } finally { f.remove(); }
}
const limit = (p, ms, m) => new Promise((res, rej) => { const t = setTimeout(() => rej(new Error(m)), ms); Promise.resolve(p).then(v => { clearTimeout(t); res(v); }, e => { clearTimeout(t); rej(e); }); });

/* ---------- which section has which data ---------- */
async function strip(el, kinds) {
  if (!el) return; const st = await status(); if (!el.isConnected) return; if (S.missing) { el.innerHTML = ''; return; }
  el.innerHTML = `<div class="si-strip"><div class="si-sh">${icon('layers')}<b>Files used by several sections</b><small>upload once, here or in any of them</small></div>${kinds.map(k => {
    const x = st.filter(s => s.kind === k), top = x.map(s => s.as_of).filter(Boolean).sort().pop();
    return `<div class="si-sr"><b>${NAME[k]}</b><span class="si-sc">${USE[k].map(id => { const s = x.find(y => y.target === id), old = s && top && s.as_of && s.as_of < top;
      return `<span class="chip sm ${!s ? 't-slate' : old ? 't-amber' : 't-green'}" title="${s ? esc(`${s.file || ''} · imported ${U.fmtTS(s.at)}${s.username ? ' by ' + s.username : ''}${s.note ? ' · ' + s.note : ''}`) : 'Not imported yet'}">${T[id].label} · ${s ? (s.as_of ? 'data ' + day(s.as_of) : 'imported ' + day(s.at)) : 'never'}</span>`; }).join('')}</span></div>`; }).join('')}</div>`;
}
const S = P.Shared = { box, strip, status, kindOf, missing: false, embed: P.EMBED, host(id, o) { S._host = Object.assign({ id }, o); }, _host: null };
document.addEventListener('pcr:shared', () => $$('[data-si-strip]').forEach(e => strip(e, e.dataset.siStrip.split(','))));
})(window);
