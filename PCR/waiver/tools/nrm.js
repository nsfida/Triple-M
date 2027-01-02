/* =====================================================================
   PRS · Tools Box › NRM Contracts  (tools/nrm.js, v132)
   ---------------------------------------------------------------------
   The separate NRM tool, now part of PRS: the same agreement page, drivers, signatures, saved contracts and contract numbers.
     #/nrm                 the contract form (opens ready to fill, with the next number)
     #/nrm/records         Existing Contracts
     #/nrm/contract/<id>   a saved contract (only to look at and print)
   The agreement itself is tools/nrm/sheet.html in a frame of its own: its sizes and print rules stay exactly as they were and never mix
   with those of PRS. Vehicles come from the Vehicles Center (every status) and are only read. Sign-in and rights: PRS (area tb.nrm).
   Database: SQL_095 (schema nrm); drivers and signatures: NRM_drivers.sql.
   ===================================================================== */
(function () {
'use strict';
const { API, $, $$, icon, U, Toast, Modal, ROOT, Perms, DataTable, Time12, Skel } = window.PCR;
const esc = U.esc, V = '?v=' + String(window.PCR.VERSION || '').replace(/^v/, '');
const S = { el: null, user: null, D: null, mine: null, draft: null, list: null, form: null, view: '', saved: null, id: null };
const can = a => Perms.can(S.user, 'tb.nrm', a), admin = () => Perms.isAdmin(S.user);
const missing = e => /could not find|does not exist|schema cache|not set up/i.test(e.message || '');
const when = v => { const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}:\d{2}))?/.exec(String(v || '')); return m ? `${m[3]}/${m[2]}/${m[1]}${m[4] ? ' ' + Time12.fmt(m[4]) : ''}` : '—'; };
const nextNo = d => (d.has_saved ? Number(d.contract_no) + 1 : Number(d.contract_no));
const errCard = e => `<div class="card empty-state"><h3>${missing(e) ? 'One database step is missing' : 'Could not load'}</h3><p>${missing(e) ? 'Run <b>migrations/SQL_095.sql</b> in Supabase, then open this page again.' : esc(e.message)}</p></div>`;

/* ------------------------------ the page ------------------------------ */
async function render(el, user) {
  S.el = el; S.user = user; S.form = S.saved = null; S.view = '';
  el.innerHTML = PCRAed.mark(`<div class="nr-wrap">
    <div class="nr-bar card"><div class="nr-tabs" role="tablist">${can('add') ? `<a href="#/nrm" data-nv="form" role="tab">${icon('doc')}Contract Form</a>` : ''}<a href="#/nrm/records" data-nv="records" role="tab">${icon('archive')}Existing Contracts</a></div>
      <span class="spacer"></span><span class="nr-state" id="nrState"></span><div class="nr-acts" id="nrActs"></div></div>
    <div id="nrNote"></div>
    <section data-ns="form" hidden><div class="nr-frame" id="nrForm"></div></section><section data-ns="records" hidden><div id="nrList"></div></section><section data-ns="contract" hidden><div class="nr-frame" id="nrSaved"></div></section></div>`);
  el.onclick = click; pageRule();
  const box = $('#nrForm', el); if (can('add')) box.innerHTML = PCRAed.mark(`<div class="nr-sk">${Skel.panel(6)}</div>`);
  try { S.D = await API.call('nrm_start'); } catch (e) { $('.nr-wrap', el).innerHTML = PCRAed.mark(errCard(e)); return; }
  if (!box.isConnected) return;
  $('#nrState', el).textContent = `${U.plural(S.D.drivers.length, 'driver')} · ${U.plural(S.D.vehicles.length, 'vehicle')}`;
  note(); route();
}
function route() {
  if (!S.el || !S.el.isConnected || !/^#\/nrm(\/|$)/.test(location.hash) || !S.D) return;
  const p = location.hash.replace(/^#\//, '').split('/'); let v = p[1] === 'records' ? 'records' : p[1] === 'contract' && p[2] ? 'contract' : 'form';
  if (v === 'form' && !can('add')) { history.replaceState(null, '', '#/nrm/records'); v = 'records'; }
  S.view = v; $$('[data-ns]', S.el).forEach(x => { x.hidden = x.dataset.ns !== v; });
  $$('[data-nv]', S.el).forEach(x => { const on = x.dataset.nv === (v === 'form' ? 'form' : 'records'); x.classList.toggle('on', on); x.setAttribute('aria-selected', on); });
  $('#nrState', S.el).hidden = v !== 'form'; actions();
  if (v === 'form') openForm(); else if (v === 'records') records(); else openSaved(p[2]);
}
window.addEventListener('hashchange', route);
function actions() {
  const b = (id, ic, t, c = '') => `<button class="btn btn-sm ${c}" data-n="${id}">${icon(ic)}${t}</button>`, print = b('print', 'print', 'Print / Save PDF', 'btn-primary');
  $('#nrActs', S.el).innerHTML = PCRAed.mark(S.view === 'form' ? print + b('new', 'plus', 'New contract') + (can('edit') ? b('savedriver', 'check', 'Save driver') + b('drivers', 'users', 'Drivers') : '')
    : S.view === 'contract' ? `<a class="btn btn-sm" href="#/nrm/records">${icon('arrow-right')}<span>All contracts</span></a>` + print : b('refresh', 'refresh', 'Refresh') + (admin() && S.D.old !== 'none' ? b('old', 'database', 'Old NRM tool') : ''));
}
// the contracts of the separate tool are still there: say it until they are brought over (or there are none)
function note() {
  const n = $('#nrNote', S.el); if (!n) return;
  n.innerHTML = PCRAed.mark(S.D.old !== 'open' ? '' : `<div class="notice amber nr-old">${icon('alert')}<span class="grow"><b>The saved contracts of the separate NRM tool are not in PRS yet.</b> ${admin() ? 'Bring them over first, so the contract numbers go on from there.' : 'Check the contract number before you save, and ask an administrator to bring them over.'}</span>
    ${admin() ? `<button class="btn btn-sm btn-primary" data-n="old">${icon('download')}Bring them over</button><button class="btn btn-sm ghost" data-n="oldskip">There are none</button>` : ''}</div>`);
}

/* ------------------------------ the agreement in its frame ------------------------------ */
const waiting = new Map();
window.NRMSheetReady = w => { const f = $$('iframe.nr-sheet').find(x => x.contentWindow === w), go = f && waiting.get(f); if (go) { waiting.delete(f); go(w.NRMSheet, f); } };
function sheet(box, title) {
  return new Promise((ok, bad) => {
    box.innerHTML = ''; const f = document.createElement('iframe'); f.className = 'nr-sheet'; f.title = title; waiting.set(f, (api) => ok({ f, api }));
    f.addEventListener('error', () => bad(new Error('The agreement page could not be opened.'))); f.src = ROOT + 'tools/nrm/sheet.html' + V; box.append(f);
    setTimeout(() => { if (waiting.has(f) && f.isConnected) bad(new Error('The agreement page did not open. Check the connection and reload the page.')); }, 25000);
  });
}
const signs = new Map();
const signature = d => { if (!signs.has(d.sign)) signs.set(d.sign, API.call('nrm_signature', { p_name: d.name }).then(r => (r ? r.image : null)).catch(e => { signs.delete(d.sign); throw e; })); return signs.get(d.sign); };
const sized = f => h => { f.style.height = Math.max(h, 200) + 'px'; };

async function openForm() {
  if (S.form) return S.form.api.fit(); if (S.opening) return; S.opening = true;
  const box = $('#nrForm', S.el);
  try {
    const { f, api } = await sheet(box, 'Rental agreement'); S.form = { f, api };
    const keep = S.draft; if (!keep) S.mine = null;
    api.form({ drivers: S.D.drivers, vehicles: S.D.vehicles, no: nextNo(S.D), draft: keep }, { signature, save, print: () => print(), height: sized(f), input: () => { S.draft = api.draft(); } });
  } catch (e) { box.innerHTML = PCRAed.mark(errCard(e)); } finally { S.opening = false; }
}
async function openSaved(id) {
  if (S.saved && S.id === id) return S.saved.api.fit(); S.id = id; S.saved = null;
  const box = $('#nrSaved', S.el); box.innerHTML = PCRAed.mark(`<div class="nr-sk">${Skel.panel(6)}</div>`);
  try {
    const r = await API.call('nrm_get', { p_id: id }); if (S.id !== id) return;
    const { f, api } = await sheet(box, `Saved contract ${r.contract_no}`); api.saved(r, { height: sized(f), print: () => print() }); S.saved = { f, api, no: r.contract_no };
    f.insertAdjacentHTML('beforebegin', PCRAed.mark(`<p class="nr-savedh"><b>Saved contract · CNo. ${esc(r.contract_no)}</b><span>${esc(r.saved_by ? `Saved by ${r.saved_by}` : r.source === 'old' ? 'Made in the separate NRM tool' : 'Saved')} · ${U.esc(U.fmtTS(r.updated_at))} · only to look at and print</span></p>`));
  } catch (e) { if (S.id === id) { box.innerHTML = PCRAed.mark(errCard(e)); S.id = null; } }
}

/* ------------------------------ print ------------------------------ */
let rule = null;
function pageRule() { if (!rule) { rule = document.createElement('style'); rule.textContent = '@media print { @page { size: A4 portrait; margin: 0; } }'; } }
async function print() {
  const x = S.view === 'contract' ? S.saved : S.form; if (!x) return;
  try { await x.api.ready(); } catch (e) { /* without the signature */ }
  const t = document.title, no = S.view === 'contract' ? x.no : x.api.no, w = x.f.contentWindow; document.title = w.document.title = `Contract ${no} | Rental Agreement`;   // the name of the PDF file
  const back = () => { document.title = t; document.body.classList.remove('nr-print'); rule.remove(); };
  if (/iP(hone|ad|od)/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1)) {   // iPhone / iPad print the whole window: show only the agreement
    document.head.append(rule); document.body.classList.add('nr-print'); window.addEventListener('afterprint', back, { once: true }); setTimeout(() => window.print(), 60); return;
  }
  w.addEventListener('afterprint', back, { once: true }); w.focus(); w.print();
}
document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'p' && S.el && S.el.isConnected && /^#\/nrm(\/contract\/.+)?$/.test(location.hash)) { e.preventDefault(); print(); } });

/* ------------------------------ save, new ------------------------------ */
async function save(replace) {
  const { api, f } = S.form, no = api.no; if (!/^\d{1,15}$/.test(no)) { Toast.err('Enter a valid whole contract number.'); api.focus('cno'); return; }
  const btn = f.contentDocument.getElementById('saveCnoBtn'); if (btn.disabled) return; btn.disabled = true; btn.textContent = 'Saving…';
  const done = () => { btn.disabled = false; btn.textContent = 'Save'; };
  try {
    btn.textContent = 'Save'; const snapshot = api.collect(); btn.textContent = 'Saving…';
    const r = await API.call('nrm_save', { p_contract_no: Number(no), p_snapshot: snapshot, p_mine: S.mine, p_replace: replace === true });
    if (r.exists) { done(); return taken(r); }
    S.mine = r.id; S.list = null; S.id = null; S.D.contract_no = r.contract_no; S.D.has_saved = true; S.draft = api.draft(); Toast.ok(`Contract ${r.contract_no} saved`, r.updated ? 'The saved contract was updated.' : 'It is in Existing Contracts.');
  } catch (e) { Toast.err('Not saved', missing(e) ? 'Run migrations/SQL_095.sql in Supabase first.' : e.message); } finally { done(); }
}
// the number belongs to another saved contract: never replaced without a clear yes
function taken(r) {
  Modal.open({ title: `Contract ${r.contract_no} is already saved`, size: 'narrow', body: `<dl class="kv"><dt>Name</dt><dd>${esc(r.customer_name || '—')}</dd><dt>Vehicle</dt><dd>${esc(r.vehicle_label || '—')}</dd><dt>Out</dt><dd>${when(r.contract_datetime)}</dd><dt>Saved</dt><dd>${r.saved_by ? esc(r.saved_by) + ' · ' : ''}${U.esc(U.fmtTS(r.saved_at))}</dd></dl>
      <p class="muted">Save this one under the next free number, or replace the saved contract.</p>`,
    foot: `<button class="btn" data-close>Cancel</button>${can('edit') ? '<button class="btn btn-danger" data-rep>Replace it</button>' : ''}<button class="btn btn-primary" data-free>Save as ${esc(r.free_no)}</button>`,
    onOpen: m => { const a = $('[data-rep]', m); if (a) a.onclick = () => { Modal.close(); S.mine = r.id; save(true); }; $('[data-free]', m).onclick = () => { Modal.close(); S.form.api.no = r.free_no; save(); }; } });
}
async function fresh() {
  if (!(await Modal.confirm('Start a new contract?', 'All contract fields will be cleared and the contract number will go up by 1.', 'New contract'))) return;
  try { Object.assign(S.D, await API.call('nrm_contract_no')); } catch (e) { return Toast.err('Could not load the contract number', e.message); }
  S.mine = null; S.draft = null; S.form.api.clear(nextNo(S.D)); S.form.api.focus('name');
}

/* ------------------------------ drivers (side panel) ------------------------------ */
const F = [['name', 'Name *'], ['gender', 'Gender'], ['nationality', 'Nationality'], ['residence', 'Residence'], ['dob', 'Date of birth', 1], ['mobile', 'Mobile'], ['email', 'E-mail'], ['eid', 'Emirates ID / Passport'], ['eidIssue', 'ID issue date', 1], ['eidExpiry', 'ID expiry date', 1], ['license', 'Driving licence'], ['licIssue', 'Licence issue date', 1], ['licExpiry', 'Licence expiry date', 1], ['licPlace', 'Licence place of issue']];
const dmyFix = v => { const s = String(v || '').trim(), d = s.replace(/\D/g, ''); return /^\d{8}$/.test(d) && !/[-/.]/.test(s) ? `${d.slice(0, 2)}-${d.slice(2, 4)}-${d.slice(4)}` : s.replace(/[/.]/g, '-'); };
const Drv = {
  cur: null, sign: '', dirty: false, q: '',
  open(d) {
    let sc = $('#nrScrim'), dr = $('#nrSide');
    if (!dr) {
      sc = document.createElement('div'); sc.id = 'nrScrim'; sc.className = 'scrim'; sc.hidden = true; dr = document.createElement('aside'); dr.id = 'nrSide'; dr.className = 'drawer nr-side'; dr.tabIndex = -1;
      dr.setAttribute('role', 'dialog'); dr.setAttribute('aria-modal', 'true'); dr.setAttribute('aria-label', 'Drivers'); document.body.append(sc, dr);
      sc.onmousedown = () => Drv.leave(); document.addEventListener('keydown', e => { if (e.key === 'Escape' && dr.classList.contains('open') && $('#modalWrap').hidden) { e.preventDefault(); Drv.leave(); } });
      dr.addEventListener('click', e => Drv.click(e)); dr.addEventListener('submit', e => { e.preventDefault(); Drv.save(); });
      dr.addEventListener('input', e => { if (e.target.id === 'nrDq') { Drv.q = e.target.value; Drv.list(); } else if (e.target.name) Drv.dirty = true; });
      dr.addEventListener('change', e => { if (e.target.id === 'nrSignFile') Drv.file(e.target); }); dr.addEventListener('focusout', e => { if (e.target.dataset && e.target.dataset.dmy) e.target.value = dmyFix(e.target.value); });
    }
    dr.innerHTML = PCRAed.mark(`<div class="dr-head"><button class="icon-btn ghost close" data-d="close" title="Close" aria-label="Close">${icon('x')}</button><div class="dr-id"><span class="avatar">${icon('users')}</span><div style="min-width:0"><h2>Drivers</h2><p>Details and signatures for the NRM contract</p></div></div></div>
      <div class="nr-dl"><div class="nr-dlist"><div class="nr-dq">${icon('search')}<input type="search" id="nrDq" placeholder="Name, mobile or licence…" autocomplete="off"></div><button class="btn btn-sm" type="button" data-d="new">${icon('plus')}New driver</button><div id="nrDl" class="nr-ditems"></div></div><form id="nrDf" class="nr-dform" autocomplete="off" novalidate></form></div>
      <div class="dr-foot nr-dfoot"><button class="btn" type="button" data-d="use">${icon('arrow-right')}Use in the contract</button><span class="spacer"></span><button class="btn" type="button" data-d="close">Close</button><button class="btn btn-primary" type="button" data-d="save">${icon('check')}Save driver</button></div>`);
    Drv.q = ''; Drv.show(d || null); sc.hidden = false; requestAnimationFrame(() => { dr.classList.add('open'); });
  },
  list() {
    const t = Drv.q.trim().toUpperCase(), l = S.D.drivers.filter(d => !t || `${d.name} ${d.mobile || ''} ${d.license || ''}`.toUpperCase().includes(t)).sort((a, b) => a.name.localeCompare(b.name));
    $('#nrDl').innerHTML = PCRAed.mark(l.map(d => `<button type="button" data-drv="${d.id}" class="${Drv.cur && Drv.cur.id === d.id ? 'on' : ''}"><b>${esc(d.name)}</b><small>${esc([d.mobile, d.license && 'Licence ' + d.license].filter(Boolean).join(' · '))}</small></button>`).join('') || '<p class="muted small">No drivers found.</p>');
  },
  show(d) {
    Drv.cur = d; Drv.sign = ''; Drv.dirty = false; const v = k => esc((d && d[k]) || ''), use = $('[data-d="use"]', $('#nrSide')); use.hidden = !d || S.view !== 'form';
    $('#nrDf').innerHTML = PCRAed.mark(`<div class="nr-g">${F.map(([k, l, dt]) => `<label class="field ${k === 'name' ? 'full' : ''}"><span>${l}</span><input class="input" name="${k}" value="${v(k)}" ${dt ? 'data-dmy="1" placeholder="dd-mm-yyyy" inputmode="numeric"' : ''}></label>`).join('')}
        <label class="field full"><span>Address</span><textarea class="input" name="address" rows="2">${v('address')}</textarea></label></div>
      <div class="nr-sign"><div class="nr-signp" id="nrSignP">${d && d.sign ? '<span class="skeleton"></span>' : '<small class="muted">No signature yet</small>'}</div><div><b>Signature</b><small class="muted">Printed on the contract. PNG with a clear or white background is best. Saved contracts keep the signature they were made with.</small>
        <label class="btn btn-sm">${icon('upload')}${d && d.sign ? 'Change signature' : 'Add signature'}<input type="file" id="nrSignFile" accept="image/png,image/jpeg" hidden></label></div></div>`);
    Drv.list(); if (d && d.sign) signature(d).then(src => { if (Drv.cur === d && !Drv.sign) Drv.pic(src); }).catch(() => { if (Drv.cur === d) Drv.pic(null); });
  },
  pic(src) { const p = $('#nrSignP'); if (p) p.innerHTML = PCRAed.mark(src ? `<img src="${src}" alt="Signature">` : '<small class="muted">Could not load the signature</small>'); },
  file(inp) {
    const f = inp.files && inp.files[0]; if (!f) return; if (!/^image\/(png|jpeg)$/.test(f.type)) return Toast.err('Choose a PNG or JPG picture.');
    const img = new Image(), url = URL.createObjectURL(f);
    img.onload = () => { const k = Math.min(1, 700 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k)); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      Drv.sign = c.toDataURL('image/png'); if (Drv.sign.length > 690000) { const g = c.getContext('2d'); g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); Drv.sign = c.toDataURL('image/jpeg', .85); } Drv.dirty = true; Drv.pic(Drv.sign); };
    img.onerror = () => { URL.revokeObjectURL(url); Toast.err('This picture could not be read.'); }; img.src = url;
  },
  async ok() { return !Drv.dirty || Modal.confirm('Leave without saving?', 'The changed driver details are not saved yet.', 'Leave', true); },
  async leave() { if (!(await Drv.ok())) return; Drv.dirty = false; $('#nrSide').classList.remove('open'); $('#nrScrim').hidden = true; },
  async click(e) {
    const it = e.target.closest('[data-drv]'); if (it) { if (await Drv.ok()) Drv.show(S.D.drivers.find(d => String(d.id) === it.dataset.drv)); return; }
    const b = e.target.closest('[data-d]'); if (!b) return; const k = b.dataset.d;
    if (k === 'close') return Drv.leave(); if (k === 'save') return Drv.save();
    if (k === 'new') { if (await Drv.ok()) { Drv.show(null); $('#nrDf [name="name"]').focus(); } return; }
    if (k === 'use' && Drv.cur) { if (!(await Drv.ok())) return; Drv.dirty = false; S.form.api.fillDriver(Drv.cur); Drv.leave(); }
  },
  async save() {
    const d = { id: Drv.cur ? Drv.cur.id : null }; $$('#nrDf [name]').forEach(i => { d[i.name] = i.dataset.dmy ? dmyFix(i.value) : i.value.trim(); }); if (Drv.sign) d.signature = Drv.sign;
    if (!d.name) { $('#nrDf [name="name"]').focus(); return Toast.err('Driver name is required.'); }
    const b = $('[data-d="save"]', $('#nrSide')); b.disabled = true;
    try { const r = await API.call('nrm_driver_save', { p_driver: d }); keepDriver(r); Drv.show(r); if (S.form && S.view === 'form') S.form.api.fillDriver(r); Toast.ok('Driver saved', S.view === 'form' ? `${r.name} is in the contract.` : r.name); }   // as in the NRM tool: the saved driver goes into the contract
    catch (e) { Toast.err('Driver not saved', e.message); } finally { b.disabled = false; }
  }
};
function keepDriver(r) { const i = S.D.drivers.findIndex(x => x.id === r.id); if (i >= 0) S.D.drivers[i] = r; else S.D.drivers.push(r); if (S.form) S.form.api.setDrivers(S.D.drivers); $('#nrState', S.el).textContent = `${U.plural(S.D.drivers.length, 'driver')} · ${U.plural(S.D.vehicles.length, 'vehicle')}`; }
async function saveDriver() {
  const d = S.form.api.driverOfForm(); if (!d.name) { Toast.err('Enter a driver name first.'); return S.form.api.focus('name'); }
  try { const r = await API.call('nrm_driver_save', { p_driver: d }); keepDriver(r); S.form.api.linkDriver(r); Toast.ok('Driver saved', r.name); } catch (e) { Toast.err('Driver not saved', e.message); }
}

/* ------------------------------ existing contracts ------------------------------ */
async function records(again) {
  const box = $('#nrList', S.el); if (S.list && !again && box.childElementCount) return;
  if (!S.list) box.innerHTML = PCRAed.mark(`<div class="card">${Skel.table(8)}</div>`);
  try { S.list = await API.call('nrm_list'); } catch (e) { box.innerHTML = PCRAed.mark(errCard(e)); return; }
  if (!box.isConnected) return; box.innerHTML = '<div></div>';
  const link = (r, t) => `<a href="#/nrm/contract/${r.id}">${t}</a>`;
  const T = new DataTable(box.firstElementChild, { title: 'NRM contracts', exportName: 'nrm-contracts', canExport: false, rowKey: r => r.id, pageSize: 25, psKey: 'nrm_ps', sort: { key: 'no', dir: 'desc' }, totals: false,
    emptyText: S.list.length ? 'No contract matches.' : 'No saved contracts yet. Save a completed contract to see it here.', onRowClick: r => { location.hash = '#/nrm/contract/' + r.id; },
    columns: [{ key: 'no', label: 'CNo.', get: r => Number(r.contract_no), html: r => link(r, `<b class="mono">${esc(r.contract_no)}</b>`) }, { key: 'name', label: 'Name', get: r => r.customer_name || '—' }, { key: 'veh', label: 'Vehicle', get: r => r.vehicle_label || '—' },
      { key: 'out', label: 'Out', get: r => `${when(r.contract_datetime)}`, sortGet: r => r.contract_datetime || '', html: r => `<span class="nowrap">${when(r.contract_datetime)}</span>` }, { key: 'ret', label: 'Off-hire return', get: r => when(r.return_datetime), sortGet: r => r.return_datetime || '', html: r => `<span class="nowrap">${when(r.return_datetime)}</span>` },
      { key: 'days', label: 'Days', align: 'right', get: r => Number(r.days) || 0, html: r => esc(r.days || '—') }, { key: 'total', label: 'Total (AED)', align: 'right', get: r => Number(String(r.total || '').replace(/,/g, '')) || 0, html: r => `<span class="mono">${esc(r.total || '—')}</span>` },
      { key: 'by', label: 'Saved', get: r => `${r.saved_by || (r.source === 'old' ? 'old NRM tool' : '')} ${U.fmtTS(r.updated_at)}`, sortGet: r => r.updated_at, html: r => `<small>${esc(r.saved_by || (r.source === 'old' ? 'Old NRM tool' : '—'))}<br><span class="muted nowrap">${U.esc(U.fmtTS(r.updated_at))}</span></small>` }] });
  T.setRows(S.list);
}

/* ------------------------------ the records of the separate NRM tool (administrator) ------------------------------
   Read once from its own database with its access key. The key is typed here, used for this and forgotten. */
async function oldTool() {
  let o; try { o = await API.call('nrm_old_info'); } catch (e) { return Toast.err('Could not open', e.message); }
  if (!o || !o.url) return Toast.warn('The address of the old tool is not known', 'Run NRM_drivers.sql in Supabase once, then try again.');
  Modal.open({ title: 'Bring over the old NRM contracts', size: 'narrow',
    body: `<p class="muted">PRS reads the saved contracts, drivers and the last contract number from the separate NRM tool. Nothing is changed there, and nothing saved in PRS is replaced. It can be done again later.</p>
      <label class="field"><span>Access key of the old NRM tool</span><input class="input" type="password" id="noKey" autocomplete="off" maxlength="128"></label><div class="us-prog nr-prog" id="noProg" hidden><i></i></div><p class="small" id="noMsg" role="status"></p>`,
    foot: '<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="noGo">Bring them over</button>',
    onOpen: m => { const go = $('#noGo', m), key = $('#noKey', m), msg = (t, bad) => { const p = $('#noMsg', m); p.textContent = t; p.classList.toggle('nr-bad', !!bad); }, bar = v => { $('#noProg', m).hidden = false; $('#noProg i', m).style.width = Math.round(v * 100) + '%'; };
      key.addEventListener('keydown', e => { if (e.key === 'Enter') go.click(); });
      go.onclick = async () => {
        if (!key.value) { key.focus(); return msg('Enter the access key.', true); } go.disabled = key.disabled = true; let token = null;
        const old = async (fn, body) => { let r; try { r = await fetch(`${o.url}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: o.key, Authorization: `Bearer ${o.key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store' }); } catch (e) { throw new Error('The old NRM database cannot be reached. It may be paused in Supabase.'); }
          let j = null; try { j = await r.json(); } catch (e) { /* */ } if (!r.ok) throw new Error((j && j.message) || `The old tool answered ${r.status}.`); return j; };
        try {
          msg('Signing in…'); const l = await old('nrm_login', { p_key: key.value }); if (!l || !l.ok || !l.token) throw new Error((l && l.message) || 'Invalid access key.'); token = l.token; key.value = '';
          msg('Reading the list…'); const [drivers, no, list] = await Promise.all([old('nrm_get_drivers', { p_token: token }), old('nrm_get_contract_no', { p_token: token }), old('nrm_list_contracts', { p_token: token })]);
          const all = [], q = (Array.isArray(list) ? list : []).slice(), n = q.length;
          await Promise.all([0, 1, 2, 3, 4, 5].map(async () => { while (q.length) { const c = q.shift(), r = await old('nrm_get_contract', { p_token: token, p_contract_id: c.id }); if (!r || !r.snapshot) throw new Error(`Contract ${c.contract_no} could not be read.`); all.push({ contract_no: r.contract_no, snapshot: r.snapshot, created_at: r.created_at, updated_at: r.updated_at }); bar(all.length / n * .7); msg(`Reading contract ${all.length} of ${n}…`); } }));
          all.sort((a, b) => a.contract_no - b.contract_no); const sum = { new: 0, updated: 0, same: 0, kept: [] }; let i = 0, last;
          do { const part = all.slice(i, i + 40); i += 40; msg(`Saving in PRS… ${Math.min(i, n)} of ${n}`); last = await API.call('nrm_old_bring', { p_data: { contracts: part, drivers: i >= n ? drivers : [], last_no: i >= n ? Number(no.contract_no) : null, has_saved: no.has_saved !== false, last: i >= n } });
            ['new', 'updated', 'same'].forEach(k => { sum[k] += last[k]; }); sum.kept.push(...last.kept); bar(.7 + .3 * Math.min(i, n) / Math.max(n, 1)); } while (i < n);
          const free = S.form && !S.mine && String(S.form.api.no) === String(nextNo(S.D));
          S.D = Object.assign(await API.call('nrm_start')); S.list = null; if (S.form) { S.form.api.setDrivers(S.D.drivers); if (free) S.form.api.no = nextNo(S.D); }
          Modal.close(); note(); if (S.view === 'records') { actions(); records(true); }
          Toast.ok(`${U.plural(n, 'contract')} read from the old tool`, [`${sum.new} new`, sum.updated && `${sum.updated} updated`, sum.same && `${sum.same} already here`].filter(Boolean).join(' · ') + ` · next number ${nextNo(S.D)}`);
          if (sum.kept.length) Modal.open({ title: 'Kept as they are in PRS', size: 'narrow', body: `<p>These numbers were saved in PRS and in the old tool with different contents. The PRS contract stays: <b>${sum.kept.join(', ')}</b>. Compare them in the old tool.</p>`, foot: '<button class="btn btn-primary" data-close>OK</button>' });
        } catch (e) { msg(e.message, true); } finally { if (token) old('nrm_logout', { p_token: token }).catch(() => {}); if (go.isConnected) { go.disabled = key.disabled = false; } }
      }; } });
}

async function click(e) {
  const b = e.target.closest('[data-n]'); if (!b) return; const k = b.dataset.n;
  if ((k === 'new' || k === 'savedriver' || k === 'print') && S.view === 'form' && !S.form) return Toast.warn('The contract is still opening.');
  if (k === 'print') return print(); if (k === 'new') return fresh(); if (k === 'savedriver') return saveDriver();
  if (k === 'drivers') { const id = S.form && S.form.api.driverOfForm().id; return Drv.open(S.D.drivers.find(d => d.id === id) || null); }
  if (k === 'refresh') return records(true); if (k === 'old') return oldTool();
  if (k === 'oldskip') { if (!(await Modal.confirm('No old contracts to bring over?', 'The note disappears. You can still bring them over later: Existing Contracts → Old NRM tool.', 'There are none'))) return;
    try { await API.call('nrm_old_skip'); S.D.old = 'done'; note(); } catch (err) { Toast.err(err.message); } }
}
window.PCRNrm = { render };
})();
