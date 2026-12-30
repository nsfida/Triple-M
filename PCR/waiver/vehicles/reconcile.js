/* =====================================================================
   PRS · Vehicles Center · RTA report = fleet reconciliation (v117, SQL_082)
   The database compares the report with the fleet (vc.rta_plan); this file shows it. Preview → confirm → then a person
   adds new cars and says why a car is missing. Nothing is added, marked or deleted by the upload itself.
   ===================================================================== */
(function (global) {
'use strict';
const { U, API, $, $$, icon, Toast, Modal, Skel } = global.PCR;
const { App, State, V, Views, Drawer, R, can, canEdit, STATUS, Side } = global.VC;
const esc = U.esc, ask = (m, t, y) => global.VCMaint.ask(m, t, y);
const plt = (code, no) => `<span class="plate"><i>${esc(code || '')}</i>${esc(no || '—')}</span>`;
const pltS = s => { if (!s) return '<span class="muted">—</span>'; const p = String(s).split(' '); return p.length > 1 ? plt(p[0], p.slice(1).join(' ')) : plt('', s); };
const nm = r => esc([r.make, r.model].filter(Boolean).join(' ') + (r.model_year ? ' ' + r.model_year : '')) || '<span class="muted">not in the report</span>';
const day = d => (d ? U.fmtDate(d) : '—');
const REASON = { sold: ['Sold', 'cash', 'slate'], stolen: ['Stolen', 'flag', 'rose'], total_loss: ['Total loss', 'x', 'slate'], transferred: ['Transferred', 'out', 'violet'], deregistered: ['Deregistered', 'file-check', 'slate'], disposed: ['Disposed', 'trash', 'slate'], other: ['Other', 'note', 'slate'],
  not_sure: ['Not sure / Requires verification', 'alert', 'amber'] };
const NEED = { plate_no: 'registration', plate_code: 'plate code', make: 'make', model: 'model', model_year: 'year', reg_expiry_date: 'expiry' };
const err = e => String(e && e.message || e).replace(/^.*?(CHANGED|CONFIRM|PLATE_KNOWN|SALIK_OFF): /, '');
const noSql = e => /vc_rta_|vc_reg_history|vc_salik_move|schema cache/i.test(e.message) ? 'Run migrations/SQL_082.sql in Supabase first.' : err(e);

const Rc = global.VCRta = {
  plan: null, last: null, log: [], tab: null, q: '', skip: new Set(), eff: {}, opt: { fines: true, complete: true },
  box() { return $('#imRta'); },
  canImport() { return canEdit() && can('vc.import', 'import'); },

  /* ---------- 1. preview ---------- */
  async read(parsed, file) {
    if (!this.canImport()) throw new Error('You do not have permission to import vehicle files.');
    this.rows = parsed.all; this.file = file; this.bad = parsed.errors || []; this.skip = new Set(); this.eff = {}; this.q = '';
    $('#imPlan').innerHTML = ''; this.box().innerHTML = `<div class="card"><div class="card-body">${Skel && Skel.rows ? Skel.rows(6) : '<div class="skeleton" style="height:180px"></div>'}</div></div>`;
    await this.replan();
    this.opt = { fines: true, complete: !this.plan.short };
    this.tab = ['reg', 'new', 'missing', 'conflict', 'dates', 'fines', 'same'].find(k => this.list(k).length) || 'reg';
    this.show(); this.box().scrollIntoView({ behavior: 'smooth', block: 'start' });
  },
  async replan() { try { this.plan = await API.call('vc_rta_preview', { p_rows: this.rows }); } catch (e) { this.plan = null; this.box().innerHTML = ''; throw new Error(noSql(e)); } },
  list(k) {
    const p = this.plan; if (!p) return [];
    const m = p.matched;
    return k === 'reg' ? m.filter(x => x.reg) : k === 'dates' ? m.filter(x => x.dates) : k === 'fines' ? m.filter(x => x.fines) : k === 'same' ? m.filter(x => !x.reg && !x.dates && !x.fines) : p[k] || [];
  },
  TABS: [['reg', 'Registration Updates', 'indigo'], ['new', 'New Vehicles Found in RTA Report', 'green'], ['missing', 'Vehicles Missing from Latest RTA Report', 'amber'], ['conflict', 'Unmatched / Conflicting', 'rose'], ['dates', 'Dates renewed', 'teal'], ['fines', 'Fines changed', 'orange'], ['same', 'Unchanged', 'slate']],
  hit(...t) { return !this.q || t.filter(Boolean).join(' ').toLowerCase().replace(/\s+/g, ' ').includes(this.q); },
  table(head, rows, empty) { return `<div class="rx-tbl"><table class="tbl"><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.slice(0, 500).join('') || `<tr><td colspan="${head.length}"><div class="dt-empty">${icon('check')}<b>${empty}</b></div></td></tr>`}</tbody></table></div>${rows.length > 500 ? `<p class="small muted mt-sm">Showing 500 of ${rows.length} — search to find one.</p>` : ''}`; },
  previewTable() {
    const k = this.tab, L = this.list(k), g = id => State.byId.get(+id) || {}, T = this.hit.bind(this);
    if (k === 'reg') return this.table(['Update', 'Vehicle', 'Previous registration', 'New registration', 'In force from', 'Match'], L.filter(x => { const v = g(x.v); return T(V.title(v), v.chassis_no, x.old, x.new); }).map(x => { const v = g(x.v);
      return `<tr><td><label class="check"><input type="checkbox" data-skip="${x.r.row}" ${this.skip.has(x.r.row) ? '' : 'checked'}><span></span></label></td><td>${R.vehicle(v)}</td><td>${pltS(x.old)}</td><td>${pltS(x.new)}${x.rental ? `<span class="cell-sub">on rental ${esc(x.rental)} — its fines follow both numbers</span>` : ''}</td><td><input class="input input-sm" type="date" data-eff="${x.r.row}" value="${esc(this.eff[x.r.row] || x.effective || '')}" max="${U.todayISO()}"></td><td><span class="chip sm t-green">${esc(x.by)}</span></td></tr>`; }), 'No registration number changed');
    if (k === 'dates') return this.table(['Vehicle', 'Registration', 'Expiry now', 'Expiry in the report', 'Match'], L.filter(x => { const v = g(x.v); return T(V.title(v), v.chassis_no, x.old); }).map(x => `<tr><td>${R.vehicle(g(x.v))}</td><td>${pltS(x.old)}</td><td><span class="chg-old">${day(x.old_expiry)}</span></td><td><span class="chg-new">${day(x.r.reg_expiry_date)}</span></td><td><span class="chip sm t-green">${esc(x.by)}</span></td></tr>`), 'No date changed');
    if (k === 'fines') return this.table(['Vehicle', 'Registration', 'Fines now', 'Fines in the report'], L.filter(x => { const v = g(x.v); return T(V.title(v), v.chassis_no, x.old); }).map(x => { const v = g(x.v); return `<tr><td>${R.vehicle(v)}</td><td>${pltS(x.old)}</td><td class="mono">${U.money(v.fines_amount || 0)} (${v.fines_count || 0})</td><td class="mono"><b>${U.money(x.r.fines_amount || 0)} (${x.r.fines_count || 0})</b></td></tr>`; }), 'No fines changed');
    if (k === 'same') return this.table(['Vehicle', 'Registration', 'Expiry'], L.filter(x => { const v = g(x.v); return T(V.title(v), v.chassis_no, x.old); }).map(x => { const v = g(x.v); return `<tr><td>${R.vehicle(v)}</td><td>${pltS(x.old)}</td><td>${day(v.reg_expiry_date)}${x.older ? '<span class="cell-sub">the report has an older date — kept as it is</span>' : ''}</td></tr>`; }), 'Nothing here');
    if (k === 'new') return `<p class="small muted rx-hint">${icon('info')}Nothing is added by the import. After you confirm, you add each car here in PRS, complete what is missing and enter its Salik tag.</p>` + this.table(['Registration', 'Vehicle', 'Chassis no.', 'Traffic file', 'Expiry', 'Still needed'], L.filter(x => T(x.r.chassis_no, x.r.plate_no, x.r.make, x.r.model)).map(x => `<tr><td>${plt(x.r.plate_code, x.r.plate_no)}${x.was ? `<span class="cell-sub">was on ${esc(x.was.vehicle)} before</span>` : ''}</td><td>${nm(x.r)}</td><td class="mono small">${esc(x.r.chassis_no)}</td><td>${esc(x.r.traffic_file || '—')}</td><td>${day(x.r.reg_expiry_date)}</td><td>${x.need.length ? `<span class="chip sm t-amber">${esc(x.need.map(n => NEED[n] || n).join(', '))}</span>` : '<span class="chip sm t-green">Complete</span>'} <span class="chip sm t-sky">Salik tag</span></td></tr>`), 'No new vehicle in the report');
    if (k === 'missing') return `<p class="small muted rx-hint">${icon('info')}These active vehicles are not in the report. Their status does not change by itself: after you confirm, you say for each one why it is missing.</p>` + this.table(['Vehicle', 'Registration', 'Status', 'On rental', 'Last answer'], L.filter(x => { const v = g(x.v); return T(V.title(v), v.chassis_no, x.plate); }).map(x => `<tr class="click" data-open-vehicle="${x.v}"><td>${R.vehicle(g(x.v))}</td><td>${pltS(x.plate)}</td><td>${R.status(x.status, true)}</td><td>${x.rental ? `${esc(x.rental.no)}<span class="cell-sub">${esc(x.rental.customer || '')}</span>` : '<span class="muted">—</span>'}</td><td>${x.last ? `${esc((REASON[x.last.reason] || [x.last.reason])[0])}<span class="cell-sub">${esc(x.last.by || '')} · ${U.fmtTS(x.last.at)}</span>` : '<span class="muted">—</span>'}</td></tr>`), 'Every active vehicle is in the report');
    return `<p class="small muted rx-hint">${icon('info')}Not taken over. After the import these lines stay open until somebody has checked them.</p>` + this.table(['Row', 'In the report', 'Chassis no.', 'What is wrong', 'PRS vehicle'], L.filter(x => T(x.r.chassis_no, x.r.plate_no, x.why)).map(x => `<tr><td class="muted">${x.r.row}</td><td>${plt(x.r.plate_code, x.r.plate_no)}<span class="cell-sub">${nm(x.r)}</span></td><td class="mono small">${esc(x.r.chassis_no || '—')}</td><td class="rx-why">${esc(x.why)}</td><td>${x.v && State.byId.get(+x.v) ? `<button class="btn btn-xs" data-open-vehicle="${x.v}">${esc(g(x.v).plate)}</button>` : '—'}</td></tr>`), 'No conflicts');
  },
  show() {
    const p = this.plan, b = this.box(); if (!b || !p) return;
    const reg = this.list('reg').filter(x => !this.skip.has(x.r.row)).length, n = reg + this.list('dates').length;
    b.innerHTML = `<div class="card rx-card"><div class="card-head"><div><h3>Check the RTA report</h3><p>${esc(this.file)} · ${U.int(p.rows_n)} rows · ${U.int(p.counts.matched)} matched to the fleet of ${U.int(p.active)}${p.dup ? ` · ${p.dup} repeated row${p.dup === 1 ? '' : 's'} merged` : ''} · <b>nothing is saved yet</b></p></div><span class="spacer"></span><button class="btn btn-sm" id="rcCancel">${icon('x')}Cancel</button></div>
      <div class="card-body">
      ${p.short ? `<div class="notice amber mb-sm">${icon('alert')}<span><b>${U.int(p.counts.missing)} active vehicles are not in this file.</b> It looks like a part of the fleet, not the whole list. If it is incomplete, leave “This is the full fleet report” off: the missing cars are then not recorded.</span></div>` : ''}
      <div class="rx-opts"><label class="switch"><input type="checkbox" id="rcFull" ${this.opt.complete ? 'checked' : ''}><i></i><span>This is the <b>full fleet report</b> — list the cars that are missing</span></label><label class="switch"><input type="checkbox" id="rcFines" ${this.opt.fines ? 'checked' : ''}><i></i><span>Also update the traffic fines (amount and count)</span></label><span class="spacer"></span><input class="input input-sm" id="rcQ" type="search" placeholder="Search plate, chassis, model…" value="${esc(this.q)}"></div>
      <div class="filter-chips" id="rcTabs">${this.TABS.map(([k, l, t]) => `<button class="fchip ${this.tab === k ? 'active' : ''}" data-chip="${k}"><span class="dot t-${t}" style="background:var(--t)"></span>${l}<i>${U.int(this.list(k).length)}</i></button>`).join('')}</div>
      <div id="rcList">${this.previewTable()}</div>
      <div class="vc-plan-foot"><span class="muted small"><b>${reg}</b> registration${reg === 1 ? '' : 's'} · <b>${this.list('dates').length}</b> date${this.list('dates').length === 1 ? '' : 's'}${this.opt.fines ? ` · <b>${this.list('fines').length}</b> fines` : ''} will be updated. New, missing and conflicting vehicles are only listed.</span><span class="spacer"></span><button class="btn" id="rcCancel2">Cancel</button><button class="btn btn-primary" id="rcGo">${icon('check')}Confirm the import</button></div></div></div>`;
    $('#rcTabs', b).onclick = e => { const c = e.target.closest('[data-chip]'); if (c) { this.tab = c.dataset.chip; this.show(); } };
    $('#rcCancel', b).onclick = $('#rcCancel2', b).onclick = () => { this.plan = null; this.rows = null; Toast.ok('Import cancelled', 'Nothing was changed.'); this.home(); };
    $('#rcFull', b).onchange = e => { this.opt.complete = e.target.checked; }; $('#rcFines', b).onchange = e => { this.opt.fines = e.target.checked; this.show(); };
    $('#rcQ', b).oninput = U.debounce(e => { this.q = e.target.value.trim().toLowerCase(); $('#rcList', b).innerHTML = this.previewTable(); }, 150);
    $('#rcList', b).onchange = e => { const s = e.target.closest('[data-skip]'), f = e.target.closest('[data-eff]'); if (s) { if (s.checked) this.skip.delete(+s.dataset.skip); else this.skip.add(+s.dataset.skip); const l = $('.vc-plan-foot b', b); l.textContent = this.list('reg').filter(x => !this.skip.has(x.r.row)).length; } if (f) this.eff[f.dataset.eff] = f.value; };
    $('#rcGo', b).onclick = () => this.apply();
  },
  async apply() {
    const p = this.plan, reg = this.list('reg').filter(x => !this.skip.has(x.r.row)).length, btn = $('#rcGo'); if (!p || btn.disabled) return;
    if (!(await Modal.confirm('Confirm this import?', `${reg} registration number${reg === 1 ? '' : 's'} and ${this.list('dates').length} registration date${this.list('dates').length === 1 ? '' : 's'} are updated. The old numbers stay in the registration history of each car. ${p.counts.new} new, ${this.opt.complete ? p.counts.missing : 0} missing and ${p.counts.conflict} conflicting vehicles are listed for you to decide. No vehicle is added, marked or deleted.`, 'Confirm'))) return;
    btn.disabled = true; btn.innerHTML = `${icon('refresh')}Saving…`;
    try {
      const r = await API.call('vc_rta_apply', { p_rows: this.rows, p_meta: { file: this.file }, p_sel: { fines: this.opt.fines, complete: this.opt.complete, skip: [...this.skip], eff: this.eff, expect: p.counts } });
      this.plan = null; this.rows = null; this.tab = null; await App.load(false); await this.load(r); Toast.ok('Report imported', `${r.summary.reg_updated} registrations updated`); this.home(true);
    } catch (e) {
      if (/CHANGED:/.test(e.message)) { try { await this.replan(); } catch (x) { /* shown below */ } this.show(); Toast.warn('The fleet changed meanwhile', 'This is the new preview — check it and confirm again.'); return; }
      Toast.err('Nothing was saved', noSql(e)); btn.disabled = false; btn.innerHTML = `${icon('check')}Confirm the import`;
    }
  },

  /* ---------- 2. the last report: summary and what is still open ---------- */
  async load(imp) {
    try { const d = imp ? { import: imp, log: (await API.call('vc_rta_open', { p_import: imp.id })).log } : await API.call('vc_rta_open', {}); this.last = d.import; this.log = d.log || []; this.err = null; }
    catch (e) { this.err = noSql(e); this.last = null; this.log = []; }
  },
  async home(fresh) {
    const b = this.box(); if (!b) return;
    if (this.plan) return this.show();
    if (!this.last && !this.err) { b.innerHTML = ''; await this.load(); if (this.plan || !this.box()) return; }
    const x = this.last, bx = this.box();
    if (this.err) { bx.innerHTML = `<div class="notice amber mb-sm">${icon('alert')}<span>${esc(this.err)}</span></div>`; return; }
    if (!x) { bx.innerHTML = ''; return; }
    const s = x.summary, open = s.open_new + s.open_missing + s.review;
    if (!this.htab) this.htab = s.open_new ? 'new' : s.open_missing ? 'missing' : s.conflicts ? 'conflict' : 'registration';
    const card = (l, n, t, sub) => `<div class="rx-n ${t ? 't-' + t : ''}"><small>${l}</small><b>${U.int(n)}</b>${sub ? `<span>${sub}</span>` : ''}</div>`;
    const tabs = [['new', 'New vehicles', s.open_new, 'green'], ['missing', 'Missing from the report', s.open_missing + s.not_sure, 'amber'], ['conflict', 'Unmatched / conflicting', x.items.filter(i => i.sec === 'conflict' && i.state === 'pending').length, 'rose'], ['registration', 'Registration updates', s.reg_updated, 'indigo'], ['dates', 'Dates renewed', x.items.filter(i => i.sec === 'dates').length, 'teal'], ['log', 'All reports', this.log.length, 'slate']];
    bx.innerHTML = `<div class="card rx-card"><div class="card-head"><div><h3>${fresh ? 'Import finished' : 'Last RTA report'}</h3><p>${esc(x.file)} · ${U.fmtTS(x.at)} · ${esc(x.username || '')}${x.complete ? '' : ' · imported as an incomplete report'}${open ? ` · <b>${open} still to decide</b>` : ' · everything decided'}</p></div></div><div class="card-body">
      <div class="rx-sum">${card('Vehicles matched', s.matched)}${card('Registrations updated', s.reg_updated, s.reg_updated ? 'indigo' : '')}${card('New vehicles found', s.new_found, s.new_found ? 'green' : '', `${s.new_added} added`)}${card('Missing vehicles', s.missing, s.missing ? 'amber' : '')}${card('Marked sold', s.sold)}${card('Marked stolen', s.stolen)}${card('Marked total loss', s.total_loss)}${card('Other inactive', s.other_off)}${card('Salik tag missing', s.salik_missing, s.salik_missing ? 'rose' : 'green', '<a href="#/salik" data-rcsalik>open list</a>')}${card('Unmatched / conflicting', s.conflicts, s.conflicts ? 'rose' : '')}${card('Manual review', s.review, s.review ? 'amber' : '')}</div>
      <div class="filter-chips" id="rcH">${tabs.map(([k, l, n, t]) => `<button class="fchip ${this.htab === k ? 'active' : ''}" data-chip="${k}"><span class="dot t-${t}" style="background:var(--t)"></span>${l}<i>${U.int(n)}</i></button>`).join('')}</div><div id="rcHL">${this.homeTable()}</div></div></div>`;
    $('#rcH', bx).onclick = e => { const c = e.target.closest('[data-chip]'); if (c) { this.htab = c.dataset.chip; this.home(fresh); } };
    const sl = $('[data-rcsalik]', bx); if (sl) sl.onclick = () => { State.ui.salik.chip = 'missing'; };
    $('#rcHL', bx).onclick = e => {
      const a = e.target.closest('[data-rc]'); if (!a) return; e.stopPropagation();
      const it = x.items.find(i => i.id === +a.dataset.id), picked = $$('[data-pick]:checked', bx).map(c => x.items.find(i => i.id === +c.dataset.pick)).filter(Boolean);
      const f = { add: () => this.addPanel([it]), addmany: () => (picked.length ? this.addPanel(picked) : Toast.warn('Tick the vehicles first')), decide: () => this.decidePanel([it]), decidemany: () => (picked.length ? this.decidePanel(picked) : Toast.warn('Tick the vehicles first')), resolve: () => this.resolvePanel(it),
        log: async () => { this.last = (await API.call('vc_rta_open', { p_import: +a.dataset.id })).import; this.htab = null; this.home(); } }[a.dataset.rc];
      if (f) Promise.resolve(f()).catch(er => Toast.err('Could not open', noSql(er)));
    };
    $('#rcHL', bx).onchange = e => { if (e.target.matches('[data-all]')) $$('[data-pick]', bx).forEach(c => { c.checked = e.target.checked; }); };
  },
  homeTable() {
    const x = this.last, k = this.htab, L = x.items.filter(i => i.sec === k), ok = this.canImport();
    const st = i => ({ pending: '<span class="chip sm t-amber">To decide</span>', added: `<span class="chip sm t-green">Added</span>`, not_sure: '<span class="chip sm t-amber">Not sure</span>', decided: `<span class="chip sm t-slate">${esc((REASON[i.reason] || [i.reason])[0])}</span>`, resolved: '<span class="chip sm t-green">Checked</span>', superseded: '<span class="chip sm t-slate">In a newer report</span>', skipped: '<span class="chip sm t-slate">Not updated</span>', applied: '<span class="chip sm t-green">Updated</span>' })[i.state] + (i.done_by && i.state !== 'applied' && i.state !== 'superseded' ? `<span class="cell-sub">${esc(i.done_by)} · ${U.fmtTS(i.done_at)}</span>` : '');
    const pick = i => ok && ['pending', 'not_sure'].includes(i.state) ? `<label class="check"><input type="checkbox" data-pick="${i.id}"><span></span></label>` : '', all = ok ? '<label class="check"><input type="checkbox" data-all><span></span></label>' : '';
    const bar = (l, a) => ok && L.filter(i => ['pending', 'not_sure'].includes(i.state)).length > 1 ? `<div class="rx-bar"><button class="btn btn-sm" data-rc="${a}">${icon('check')}${l}</button></div>` : '';
    if (k === 'new') return bar('Add the ticked vehicles…', 'addmany') + this.table([all, 'Registration', 'Vehicle', 'Chassis no.', 'Expiry', 'Still needed', 'State', ''], L.map(i => `<tr><td>${pick(i)}</td><td>${pltS(i.plate)}</td><td>${nm(i.data)}</td><td class="mono small">${esc(i.chassis_no)}</td><td>${day(i.data.reg_expiry_date)}</td><td>${i.state !== 'pending' ? '—' : (i.data.need || []).length ? `<span class="chip sm t-amber">${esc(i.data.need.map(n => NEED[n] || n).join(', '))}</span>` : '<span class="chip sm t-green">Complete</span>'}</td><td>${st(i)}</td><td class="right">${i.state === 'pending' && ok ? `<button class="btn btn-xs btn-primary" data-rc="add" data-id="${i.id}">${icon('plus')}Add to the fleet</button>` : i.vehicle ? `<button class="btn btn-xs" data-open-vehicle="${i.vehicle.id}">Open</button>${i.vehicle.salik_tag_id ? '' : ' <span class="chip sm t-rose">Salik tag missing</span>'}` : ''}</td></tr>`), 'No new vehicle in this report');
    if (k === 'missing') return (x.complete ? '' : `<p class="small muted rx-hint">${icon('info')}Imported as an incomplete report: the missing vehicles were not recorded.</p>`) + bar('Say why for the ticked vehicles…', 'decidemany') + this.table([all, 'Vehicle', 'Registration', 'Status now', 'Answer', ''], L.map(i => { const v = i.vehicle || {}; return `<tr><td>${pick(i)}</td><td><div class="cell-main">${esc(v.name || '')}</div><span class="cell-sub mono">${esc(i.chassis_no)}</span></td><td>${pltS(i.plate)}</td><td>${v.status ? R.status(v.status, true) : '—'}${i.data.rental ? `<span class="cell-sub">rental ${esc(i.data.rental.no)}</span>` : ''}</td><td>${st(i)}${i.effective_date ? `<span class="cell-sub">effective ${day(i.effective_date)}${i.reference ? ' · ' + esc(i.reference) : ''}</span>` : ''}${i.notes && i.state !== 'superseded' ? `<span class="cell-sub">${esc(i.notes)}</span>` : ''}</td><td class="right">${['pending', 'not_sure'].includes(i.state) && ok ? `<button class="btn btn-xs btn-primary" data-rc="decide" data-id="${i.id}">Why is it missing?</button>` : v.id ? `<button class="btn btn-xs" data-open-vehicle="${v.id}">Open</button>` : ''}</td></tr>`; }), 'Every active vehicle was in this report');
    if (k === 'conflict') return this.table(['Row', 'In the report', 'What is wrong', 'State', ''], L.map(i => `<tr><td class="muted">${i.data.row || ''}</td><td>${pltS(i.plate)}<span class="cell-sub mono">${esc(i.chassis_no || 'no chassis no.')}</span></td><td class="rx-why">${esc(i.why)}${i.notes ? `<span class="cell-sub">${esc(i.notes)}</span>` : ''}</td><td>${st(i)}</td><td class="right">${i.vehicle ? `<button class="btn btn-xs" data-open-vehicle="${i.vehicle.id}">${esc(i.vehicle.plate || 'Open')}</button> ` : ''}${i.state === 'pending' && ok ? `<button class="btn btn-xs btn-primary" data-rc="resolve" data-id="${i.id}">Check</button>` : ''}</td></tr>`), 'No conflicts in this report');
    if (k === 'registration' || k === 'dates') return this.table(['Vehicle', k === 'dates' ? 'Registration' : 'Previous → new registration', 'In force from', 'Expiry', 'How it was matched', 'State'], L.map(i => `<tr class="click" data-open-vehicle="${i.vehicle_id}"><td><div class="cell-main">${esc((i.vehicle || {}).name || '')}</div><span class="cell-sub mono">${esc(i.chassis_no || '')}</span></td><td>${k === 'dates' ? pltS(i.plate) : `${pltS(i.old_plate)} → ${pltS(i.plate)}`}</td><td>${day(i.effective_date)}</td><td>${i.data.dates ? `<span class="chg-old">${day(i.data.old_expiry)}</span> → <span class="chg-new">${day(i.data.reg_expiry_date)}</span>` : day(i.data.reg_expiry_date)}</td><td>${esc(i.why || '')}</td><td>${st(i)}</td></tr>`), 'Nothing was changed by this report');
    return this.table(['Report', 'When', 'By', 'Matched', 'Registrations', 'New (added)', 'Missing', 'Off fleet', 'Review', ''], this.log.map(l => { const s = l.summary; return `<tr><td>${esc(l.file)}${l.complete ? '' : '<span class="cell-sub">incomplete report</span>'}</td><td>${U.fmtTS(l.at)}</td><td>${esc(l.username || '')}</td><td>${U.int(s.matched)}</td><td>${s.reg_updated}</td><td>${s.new_found} (${s.new_added})</td><td>${s.missing}</td><td>${s.sold + s.stolen + s.total_loss + s.other_off}</td><td>${s.review}</td><td class="right">${l.id === x.id ? '<span class="chip sm t-indigo">Shown</span>' : `<button class="btn btn-xs" data-rc="log" data-id="${l.id}">Open</button>`}</td></tr>`; }), 'No report yet');
  },

  /* ---------- 3. side panels ---------- */
  addPanel(items) {
    const Dl = global.VCDeals, deals = !!Dl && Dl.may('add');   // v134: the purchase invoice, only when its switch is on
    const inp = (i, k, l, type, val, need, ph) => `<label class="field"><span>${l}${need ? ' *' : ''}</span><input class="input ${need && !val ? 'rx-need' : ''}" data-f="${k}" type="${type}" value="${esc(val == null ? '' : val)}" placeholder="${esc(ph || '')}"></label>`;
    const one = i => { const d = i.data; return `<div class="panel" data-item="${i.id}"><h4>${icon('car')}${nm(d)}<span class="spacer"></span><span class="mono small">${esc(i.chassis_no)}</span></h4>
      <div class="wo-g3">${inp(i, 'plate_code', 'Plate code', 'text', d.plate_code, 1)}${inp(i, 'plate_no', 'Registration number', 'text', d.plate_no, 1)}${inp(i, 'reg_expiry_date', 'Registration expiry', 'date', d.reg_expiry_date, 1)}</div>
      <div class="wo-g3 mt-sm">${inp(i, 'make', 'Make', 'text', d.make, 1)}${inp(i, 'model', 'Model', 'text', d.model, 1)}${inp(i, 'model_year', 'Year', 'number', d.model_year, 1)}</div>
      <div class="wo-g3 mt-sm">${inp(i, 'color', 'Colour', 'text', '', 0)}${inp(i, 'fleet_no', 'Fleet no.', 'text', d.fleet_no, 0)}${inp(i, 'salik_tag_id', 'Salik tag number', 'text', '', 0, 'needed before the first rental')}</div>
      <div data-msg></div></div>`; };
    Side.open({ ico: 'plus', tone: 'green', title: items.length === 1 ? 'Add this vehicle to the fleet' : `Add ${items.length} vehicles to the fleet`, sub: `From the RTA report ${esc(this.last.file)}`, wide: items.length > 1, tabs: deals ? [['main', items.length === 1 ? 'Vehicle' : `Vehicles`], ['deal', 'Purchase invoice']] : null,
      body: `<div class="dl-pane" data-pane="main"><div class="notice">${icon('tag')}<span>A vehicle without its <b>Salik tag number</b> can be added, but it cannot be rented until the tag is entered.</span></div>${items.map(one).join('')}${deals ? `<div class="panel">${Dl.toggle('purchase', 'dlOn')}</div>` : ''}
        <label class="check rx-conf"><input type="checkbox" id="rcOk"><span></span>I checked the chassis number${items.length === 1 ? '' : 's'}: ${items.length === 1 ? 'this is a new vehicle' : 'these are new vehicles'} of the company and not one that is already in the fleet.</label></div>${deals ? '<div class="dl-pane dl-form" data-pane="deal" hidden></div>' : ''}`,
      foot: `<span class="spacer"></span><button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="rcAdd" disabled>${icon('check')}Add ${items.length === 1 ? 'the vehicle' : items.length + ' vehicles'}</button>`,
      onOpen: m => {
        $('#rcOk', m).onchange = e => { $('#rcAdd', m).disabled = !e.target.checked; };
        const dl = deals ? Dl.attach(m, { kind: 'purchase', at: '#dlOn', cars: () => items.map(i => ({ key: String(i.id), plate: pltS(i.plate), name: nm(i.data) })) }) : null;
        const read = box => { const data = {}; $$('[data-f]', box).forEach(f => { const v = f.value.trim(); if (v) data[f.dataset.f] = v; }); return data; };
        const say = (box, t, h) => { $('[data-msg]', box).innerHTML = h ? `<div class="notice ${t} mt-sm">${icon(t === 'green' ? 'check' : 'alert')}<span>${h}</span></div>` : ''; };
        /** with the invoice: all the vehicles, the invoice and the entry together, or nothing */
        const withDeal = async btn => {
          if (dl.check()) return; const boxes = $$('[data-item]', m), more = {}; let ack = false; btn.disabled = true; boxes.forEach(b => say(b));
          if (boxes.some(b => b.dataset.done)) { btn.disabled = false; return Toast.warn('Some of these vehicles are already added', 'Turn the invoice off, and add it on the vehicles under Purchase & sale.'); }
          for (;;) {
            try {
              const nets = new Map(dl.form.nets().map(x => [x.key, x.net]));
              const r = await API.call('vc_rta_add_deal', { p_items: boxes.map(b => ({ item: +b.dataset.item, net: nets.get(b.dataset.item), data: Object.assign(read(b), more[b.dataset.item] || {}) })), p_deal: Object.assign(dl.form.payload(), ack ? { ack } : {}) });
              Side.dirty = false; await Dl.done(r, dl.form); await this.refresh(); Side.close(); Toast.ok(boxes.length === 1 ? 'Vehicle added' : `${boxes.length} vehicles added`, Dl.text(r)); return;
            } catch (e) {
              const it = /ITEM (\d+): ([\s\S]*)/.exec(e.message), box = it && boxes.find(b => b.dataset.item === it[1]);
              if (box) { Side.tab('main'); if (/PLATE_KNOWN:/.test(it[2]) && !more[it[1]] && await ask(m, err(it[2]), 'Yes, another car')) { more[it[1]] = { confirm_plate: true }; continue; } say(box, 'rose', esc(err(it[2]))); box.scrollIntoView({ block: 'center' }); }
              else if (/CONFIRM:/.test(e.message) && !ack && await Dl.confirm(m, e)) { ack = true; continue; }
              else if (!/CONFIRM:/.test(e.message)) Toast.err('Nothing was saved', Dl.msg(e));
              btn.disabled = false; Side.dirty = true; return;
            }
          }
        };
        $('#rcAdd', m).onclick = async () => {
          const btn = $('#rcAdd', m); if (dl && dl.on()) return withDeal(btn); btn.disabled = true; let done = 0;
          for (const box of $$('[data-item]', m)) {
            if (box.dataset.done) { done++; continue; }
            const data = {}; $$('[data-f]', box).forEach(f => { const v = f.value.trim(); if (v) data[f.dataset.f] = v; });
            const say = (t, h) => { $('[data-msg]', box).innerHTML = `<div class="notice ${t} mt-sm">${icon(t === 'green' ? 'check' : 'alert')}<span>${h}</span></div>`; };
            const go = async more => { const r = await API.call('vc_rta_add', { p_item: +box.dataset.item, p_data: Object.assign({}, data, more) }); V.upsert(r.vehicle); return r; };
            try { let r; try { r = await go(); } catch (e) { if (/PLATE_KNOWN:/.test(e.message)) { if (!(await ask(m, err(e), 'Yes, another car'))) { say('amber', 'Not added.'); continue; } r = await go({ confirm_plate: true }); } else throw e; }
              box.dataset.done = 1; done++; say('green', `Added to the fleet${r.vehicle.salik_tag_id ? ' — ready to rent' : ' — <b>Salik tag missing</b>, not rentable yet'}.`); }
            catch (e) { say('rose', esc(noSql(e))); }
          }
          await this.refresh();
          if (done === items.length) { Side.close(); Toast.ok(done === 1 ? 'Vehicle added' : `${done} vehicles added`, 'They are in the fleet now.'); } else { btn.disabled = false; Side.dirty = true; }
        };
      } });
  },
  decidePanel(items) {
    let reason = null; const Dl = global.VCDeals, deals = !!Dl && Dl.may('add');   // v134: money received, only when its switch is on
    Side.open({ ico: 'search', tone: 'amber', title: items.length === 1 ? 'Why is this vehicle missing?' : `Why are these ${items.length} vehicles missing?`, sub: `Not in the RTA report ${esc(this.last.file)}`, tabs: deals ? [['main', 'What happened'], ['deal', 'Money received']] : null,
      body: `<div class="dl-pane" data-pane="main"><div class="panel"><h4>${icon('car')}${items.length === 1 ? 'Vehicle' : 'Vehicles — the same answer for all'}</h4><div class="rx-cars">${items.map(i => { const v = i.vehicle || {}; return `<div class="mini-item"><div class="grow"><b>${esc(v.name || '')}</b><small class="muted" style="display:block">${esc(i.chassis_no)}</small></div>${pltS(i.plate)}${v.status ? R.status(v.status, true) : ''}${i.data.rental ? `<span class="chip sm t-blue">Rental ${esc(i.data.rental.no)}</span>` : ''}</div>`; }).join('')}</div></div>
        <div class="panel"><h4>${icon('flag')}What happened?</h4><div class="vc-status-grid" id="rcR">${Object.entries(REASON).map(([k, [l, ic, t]]) => `<button type="button" class="vc-st t-${t}" data-r="${k}">${icon(ic)}<b>${l}</b></button>`).join('')}</div></div>
        <div class="panel" id="rcD"><h4>${icon('calendar')}Details</h4><div class="wo-g2"><label class="field"><span id="rcDl">Effective date *</span><input class="input" type="date" id="rcDate" max="${U.todayISO()}"></label><label class="field"><span>Reference (contract, police report, claim…)</span><input class="input" id="rcRef"></label></div><label class="field mt-sm"><span>Notes</span><textarea class="input" id="rcNote" rows="3"></textarea></label></div>
        <div class="notice" id="rcInfo">${icon('info')}<span>Choose the reason. Rentals, documents and history of the vehicle always stay in PRS.</span></div>${deals ? `<div class="panel" id="rcMoney" hidden>${Dl.toggle('sale', 'dlOn')}</div>` : ''}</div>${deals ? '<div class="dl-pane dl-form" data-pane="deal" hidden></div>' : ''}`,
      foot: `<span class="spacer"></span><button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="rcSave" disabled>${icon('check')}Confirm</button>`,
      onOpen: m => {
        const dl = deals ? Dl.attach(m, { kind: 'sale', at: '#dlOn', cars: () => items.map(i => ({ key: String(i.id), plate: pltS(i.plate), name: esc((i.vehicle || {}).name || '') })) }) : null;
        $('#rcR', m).onclick = e => { const b = e.target.closest('[data-r]'); if (!b) return; reason = b.dataset.r; Side.dirty = true; $$('[data-r]', m).forEach(x => x.classList.toggle('on', x === b)); $('#rcSave', m).disabled = false; const ns = reason === 'not_sure';
          if (dl) { $('#rcMoney', m).hidden = ns; dl.show(!ns); dl.reason(reason); }
          $('#rcDl', m).textContent = ns ? 'Date (optional)' : 'Effective date *';
          $('#rcInfo', m).innerHTML = `${icon('info')}<span>${ns ? 'The status does <b>not</b> change. The vehicle stays under “Manual review” until somebody knows.' : `The vehicle leaves the active fleet: <b>${['sold', 'stolen', 'total_loss'].includes(reason) ? STATUS[reason].label : 'Inactive · ' + REASON[reason][0]}</b>. It cannot be reserved or rented any more. Its rentals, documents and history stay.`}</span>`; };
        $('#rcSave', m).onclick = async () => {
          const btn = $('#rcSave', m), money = !!dl && dl.on();
          if (money) { if (!$('#rcDate', m).value) { Side.tab('main'); $('#rcDate', m).focus(); return Toast.warn('Enter the effective date'); } if (dl.check()) return; }
          btn.disabled = true;
          const d = { reason, effective_date: $('#rcDate', m).value, reference: $('#rcRef', m).value, notes: $('#rcNote', m).value };
          const go = more => API.call('vc_rta_decide', { p_items: items.map(i => i.id), p_data: Object.assign({}, d, more) });
          if (money) {   // the status, the money and the entry together, or nothing
            const nets = dl.form.nets().map(x => ({ item: +x.key, net: x.net })), ack = {};
            for (;;) {
              try { const r = await API.call('vc_rta_decide_deal', { p_items: nets, p_data: Object.assign({}, d, ack.car ? { ack: true } : {}), p_deal: Object.assign(dl.form.payload(), ack.deal ? { ack: true } : {}) });
                Side.dirty = false; await Dl.done(r, dl.form); await this.refresh(); Side.close(); Toast.ok(`Marked ${REASON[reason][0].toLowerCase()}`, Dl.text(r)); return; }
              catch (e) { const k = /Money received is saved already/.test(e.message) ? 'deal' : 'car'; if (/CONFIRM:/.test(e.message)) { if (!ack[k] && await ask(m, err(e), k === 'deal' ? 'Yes, add another one' : 'Mark it anyway')) { ack[k] = 1; continue; } } else Toast.err('Nothing was saved', Dl.msg(e)); btn.disabled = false; return; }
            }
          }
          try { let r; try { r = await go(); } catch (e) { if (!/CONFIRM:/.test(e.message)) throw e; if (!(await ask(m, err(e), 'Mark it anyway'))) { btn.disabled = false; return; } r = await go({ ack: true }); }
            (r.vehicles || []).forEach(v => V.upsert(v)); await this.refresh(); Side.close(); Toast.ok(reason === 'not_sure' ? 'Kept for review' : `Marked ${REASON[reason][0].toLowerCase()}`, `${r.n} vehicle${r.n === 1 ? '' : 's'}`); }
          catch (e) { Toast.err('Not saved', noSql(e)); btn.disabled = false; }
        };
      } });
  },
  resolvePanel(i) {
    const v = i.vehicle, d = i.data;
    Side.open({ ico: 'alert', tone: 'rose', title: 'Check this line of the report', sub: `Row ${esc(d.row || '')} of ${esc(this.last.file)}`,
      body: `<div class="notice rose">${icon('alert')}<span>${esc(i.why)}</span></div>
        <div class="panel"><h4>${icon('file-check')}In the report</h4><dl class="kv"><dt>Registration</dt><dd>${pltS(i.plate)}</dd><dt>Vehicle</dt><dd>${nm(d)}</dd><dt>Chassis no.</dt><dd class="mono">${esc(i.chassis_no || '—')}</dd><dt>Expiry</dt><dd>${day(d.reg_expiry_date)}</dd></dl></div>
        ${v ? `<div class="panel"><h4>${icon('car')}In PRS</h4><dl class="kv"><dt>Registration</dt><dd>${pltS(v.plate)}</dd><dt>Vehicle</dt><dd>${esc(v.name)}</dd><dt>Chassis no.</dt><dd class="mono">${esc(v.chassis_no)}</dd><dt>Status</dt><dd>${R.status(v.status, true)}</dd></dl><button class="btn btn-sm mt-sm" data-open-vehicle="${v.id}">Open the vehicle</button></div>` : ''}
        <label class="field"><span>What did you find? *</span><textarea class="input" id="rcN" rows="3" placeholder="E.g. chassis number corrected in PRS, the car was sold in May…"></textarea></label>`,
      foot: `<span class="spacer"></span><button class="btn" data-close>Cancel</button>${d.can_link && v ? `<button class="btn" id="rcLink">${icon('link')}It is this vehicle — take the dates</button>` : ''}<button class="btn btn-primary" id="rcDone">${icon('check')}Checked</button>`,
      onOpen: m => { const go = async link => { try { await API.call('vc_rta_resolve', { p_item: i.id, p_data: { notes: $('#rcN', m).value, link } }); if (link) await App.load(false); await this.refresh(); Side.close(); Toast.ok('Line checked'); } catch (e) { Toast.err('Not saved', noSql(e)); } };
        $('#rcDone', m).onclick = () => go(false); const l = $('#rcLink', m); if (l) l.onclick = () => go(true); } });
  },
  async refresh() { const id = this.last && this.last.id; const d = await API.call('vc_rta_open', { p_import: id || null }); this.last = d.import; this.log = d.log; App.badges(); this.home(); const t = State.view; if (t && t !== 'import' && Views[t] && Views[t].update) Views[t].update($(`#view-${t}`)); },

  /* ---------- registration history in the vehicle panel ---------- */
  hist: new Map(),
  async history(id, box) {
    try { if (!this.hist.has(id)) this.hist.set(id, await API.call('vc_reg_history', { p_vehicle: id })); } catch (e) { if (box) box.innerHTML = `<p class="small muted">${esc(noSql(e))}</p>`; return; }
    const L = this.hist.get(id); this.hist.delete(id); if (!box || !box.isConnected) return;
    const SRC = { rta: 'RTA report', manual: 'edited in PRS', csv: 'CSV update' };
    box.innerHTML = L.length ? L.map(h => `<div class="mini-item"><div class="grow">${pltS(h.old_plate)} → ${pltS(h.new_plate)}<small class="muted" style="display:block">in force from ${day(h.effective_date)} · ${SRC[h.source] || esc(h.source)}${h.file ? ' ' + esc(h.file) : ''}${h.import_id ? ` (import ${h.import_id})` : ''} · ${esc(h.username || '')} ${U.fmtTS(h.at)}</small></div></div>`).join('') : '<p class="small muted">This vehicle always had the same registration number in PRS.</p>';
  }
};
})(window);
