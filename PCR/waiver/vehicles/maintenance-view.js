/* =====================================================================
   PRS · Vehicles Center · Maintenance page (v116): vehicles · reports · Caryaati import · message texts
   ===================================================================== */
(function (global) {
'use strict';
const { U, API, $, $$, icon, Toast, Modal, DataTable, Exporter, Libs, Skel, Service } = global.PCR;
const { App, State, V, Views, Drawer, WO, R, RegRent, can, gen, chipsHtml, STATUS, WO_STATUS, WO_TYPES } = global.VC;
const M = global.VCMaint, { FOLLOW, HSTATE, KIND, VIA, WORDS, km, cno, esc, msg } = M.consts;
const UI0 = { tab: 'cars', chip: 'all', make: '', status: '', follow: '', age: '' };
const ui = () => { const u = State.ui.maint = State.ui.maint || {}; for (const k in UI0) if (u[k] === undefined) u[k] = UI0[k]; return u; };   // always the same object: the filters keep a reference
const left = v => (v.svc.left == null ? 9e9 : v.svc.left);
const plateSort = v => (v.plate_code || '') + String(v.plate_no || '').padStart(8, '0');

/* ------------------------------ page ------------------------------ */
Views.maintenance = {
  build(el) {
    this.el = el;
    const tabs = [['cars', 'car', 'Vehicles'], ['reports', 'chart', 'Reports']].concat(can('vc.maintenance', 'import') ? [['import', 'upload', 'Import']] : [], can('vc.settings', 'edit') ? [['texts', 'mail', 'Message texts']] : []);
    el.innerHTML = PCRAed.mark(`<div class="mt-top"><div class="tpl-tabs" id="mtTabs">${tabs.map(([k, i, l]) => `<button data-t="${k}">${icon(i)}${l}</button>`).join('')}</div><span class="spacer"></span>
        ${can('vc.maintenance', 'import') ? `<button class="btn btn-sm" id="mtImp">${icon('upload')}Import Vehicle &amp; Customer Data</button>` : ''}${can('vc.workorders', 'add') ? `<button class="btn btn-sm btn-primary" id="mtNew">${icon('plus')}New work order</button>` : ''}</div>
      <div id="mt-cars"></div><div id="mt-reports" hidden></div><div id="mt-import" hidden></div><div id="mt-texts" hidden></div>`);
    $('#mtTabs', el).onclick = e => { const b = e.target.closest('[data-t]'); if (b) { ui().tab = b.dataset.t; this.update(el); } };
    const i = $('#mtImp', el), n = $('#mtNew', el); if (i) i.onclick = () => { ui().tab = 'import'; this.update(el); }; if (n) n.onclick = () => WO.edit(null);
    this.cars($('#mt-cars', el)); this.made = {};
  },
  update(el) {
    const t = ui().tab; $$('#mtTabs button', el).forEach(b => b.classList.toggle('on', b.dataset.t === t));
    ['cars', 'reports', 'import', 'texts'].forEach(k => { $('#mt-' + k, el).hidden = k !== t; });
    if (t === 'cars') return this.paintCars($('#mt-cars', el));
    const box = $('#mt-' + t, el), mod = { reports: Rep, import: Imp, texts: Texts }[t];
    if (!this.made[t]) { this.made[t] = true; mod.build(box); } else if (mod.update) mod.update(box);
  },
  /* ----- vehicles ----- */
  cars(box) {
    box.innerHTML = PCRAed.mark(`<div id="mtErr"></div><div class="mt-kpis" id="mtKpis"></div><div class="filter-chips" id="mtChips"></div>
      <div class="filters"><label>${icon('filter')}Filter</label><select class="select input-sm" id="mfMake"></select>
        <select class="select input-sm" id="mfStatus"><option value="">Vehicle status: any</option>${Object.entries(STATUS).filter(([, s]) => s.active).map(([k, s]) => `<option value="${k}">${s.label}</option>`).join('')}</select>
        <select class="select input-sm" id="mfFollow"><option value="">Follow-up: any</option>${Object.entries(FOLLOW).map(([k, f]) => `<option value="${k}">${f[0]}</option>`).join('')}</select>
        <select class="select input-sm" id="mfAge"><option value="">Mileage: any age</option><option value="14">Older than 14 days</option><option value="30">Older than 30 days</option><option value="60">Older than 60 days</option><option value="none">No mileage</option></select>
        <button class="btn btn-xs ghost" id="mfClear" hidden>${icon('x')}Clear</button></div><div id="mtTable"></div>`);
    const u = ui();
    [['#mfMake', 'make'], ['#mfStatus', 'status'], ['#mfFollow', 'follow'], ['#mfAge', 'age']].forEach(([q, k]) => { $(q, box).onchange = e => { u[k] = e.target.value; this.paintCars(box); }; });
    $('#mfClear', box).onclick = () => { Object.assign(u, { make: '', status: '', follow: '', age: '', chip: 'all' }); this.paintCars(box); };
    const chip = e => { const c = e.target.closest('[data-chip]'); if (c) { u.chip = c.dataset.chip; this.paintCars(box); } const g = e.target.closest('[data-go]'); if (g) { if (g.dataset.go === 'rep') { u.tab = 'reports'; Rep.cur = g.dataset.r; this.update(this.el); Rep.update($('#mt-reports', this.el)); } else { State.ui.wo.chip = g.dataset.go; location.hash = '#/workorders'; } } };
    $('#mtChips', box).onclick = chip; $('#mtKpis', box).onclick = chip;
    const h = v => M.holder(v);
    State.tables.maint = new DataTable($('#mtTable', box), {
      title: 'Vehicle maintenance', exportName: 'vehicle_maintenance', rowKey: v => v.id, sort: { key: 'left', dir: 'asc' }, pageSize: 50,
      columns: [
        { key: 'plate', label: 'Vehicle', get: v => v.plate, sortGet: plateSort, html: v => `${R.plate(v)}<span class="cell-sub vc-ell">${esc(V.title(v))}</span>`, xlabel: 'Plate' },
        { key: 'title', label: 'Model', hidden: true, get: v => V.title(v) },
        { key: 'status', label: 'Status', get: v => V.statusText(v), html: v => R.vstatus(v, true) },
        { key: 'customer', label: 'Customer', get: v => h(v).name || '', html: v => M.holderHtml(v) },
        { key: 'contract', label: 'Contract', hidden: true, get: v => h(v).ref || '' },
        { key: 'odometer', label: 'Mileage', align: 'right', numeric: true, html: v => M.kmHtml(v) },
        { key: 'odometer_date', label: 'Mileage date', hidden: true, type: 'date' },
        { key: 'last_service_km', label: 'Last service', align: 'right', numeric: true, html: v => v.last_service_km ? `<span class="amt">${U.int(v.last_service_km)}</span><span class="cell-sub">${U.fmtDate(v.last_service_date)}</span>` : '<span class="muted">—</span>' },
        { key: 'last_service_date', label: 'Last service date', hidden: true, type: 'date' },
        { key: 'next_service_km', label: 'Next service', align: 'right', numeric: true, html: v => v.next_service_km ? `<span class="amt">${U.int(v.next_service_km)}</span>${M.isFirst(v) ? '<span class="cell-sub" title="New car: set automatically">first service</span>' : ''}` : (can('vc.maintenance', 'edit') ? `<button class="btn btn-xs" data-mt="sched:${v.id}">Set</button>` : '—') },
        { key: 'left', label: 'Service', xlabel: 'Remaining km', align: 'right', numeric: true, get: v => v.svc.left, sortGet: left, html: v => `${Service.chip(v.svc)}${v.svc.left == null ? '' : `<span class="cell-sub mt-left ${v.svc.state}">${v.svc.left < 0 ? U.int(-v.svc.left) + ' km over' : U.int(v.svc.left) + ' km left'}</span>`}` },
        { key: 'due_on', label: 'Expected', xlabel: 'Service expected on', type: 'date', get: v => { const f = M.fc(v); return f.due ? f.iso : ''; }, sortGet: v => { const f = M.fc(v); return f.left != null && f.left <= 0 ? '0' : f.due ? f.iso : '9999'; }, html: v => { const f = M.fc(v), d = M.fcDays(f); return f.left != null && f.left <= 0 ? '<span class="muted">now</span>' : f.due ? `<span title="${f.by === 'prev' ? esc(`${M.holder(v).name || 'This customer'}${M.holder(v).ref ? ` (${M.holder(v).ref})` : ''} drove about ${U.int(Math.round(f.prev.per_day))} km a day with ${f.prev.plates} before the exchange`) : f.by === 'customer' ? `This customer drives about ${U.int(Math.round(f.per))} km a day` : `Average of the car: ${U.int(Math.round(f.car))} km a day`}">${U.fmtDate(f.iso)}<span class="cell-sub ${d <= 14 ? 'mt-old' : ''}">${d < 0 ? 'passed' : d === 0 ? 'today' : `in ${d} d`} · ${U.int(Math.round(f.rate))} km/day${f.by === 'car' ? ' *' : ''}</span></span>` : f.state === 'start' && v.next_service_km && can('vc.maintenance', 'edit') ? `<button class="btn btn-xs" data-mt="start:${v.id}" title="Enter the mileage when the customer got the car">Start km?</button>` : '<span class="muted">—</span>'; } },
        { key: 'per_day', label: 'Km a day', hidden: true, numeric: true, align: 'right', get: v => { const f = M.fc(v); return f.prev ? Math.round(f.rate) : f.state === 'ok' ? Math.round(f.per) : ''; } },
        { key: 'service', label: 'Service status', hidden: true, get: v => (Service.META[v.svc.state] || [''])[0] },
        { key: 'follow', label: 'Follow-up', get: v => (FOLLOW[M.row(v).follow] || [''])[0], html: v => M.followHtml(v) },
        { key: 'act', label: '', sortable: false, export: false, html: v => M.acts(v) }],
      onRowClick: v => Drawer.open(v.id, 'service')
    });
  },
  chips() {
    const a = V.active(), n = f => a.filter(f).length, s = k => n(v => v.svc.state === k);
    return [['all', 'All active', a.length, 'indigo'], ['attention', 'Needs service', n(v => Service.isDue(v.svc)), 'orange'], ['over', 'Overdue', s('over'), 'rose'], ['due', 'Due now', s('due'), 'orange'], ['soon', 'Due soon', s('soon'), 'amber'], ['ok', 'Not due', s('ok'), 'green'], ['exp', 'Expected in 14 days', n(v => { const d = M.fcDays(M.fc(v)); return d != null && d <= 14 && !Service.isDue(v.svc); }), 'orange'],
      ['setup', 'Set schedule', s('setup'), 'slate'], ['nokm', 'No mileage yet', s('nokm'), 'sky'], ['first', 'New car · first service', n(v => M.isFirst(v)), 'teal'], ['orders', 'With open order', n(v => M.wo(v)), 'violet'], ['awaiting', 'Awaiting mileage', n(v => M.row(v).follow === 'awaiting'), 'blue'], ['check', 'Customer to check', n(v => ['conflict', 'review', 'stale'].includes(M.holder(v).state)), 'amber'], ['badnum', 'Wrong WhatsApp number', n(v => M.badNum(v)), 'rose']].filter(c => c[2] || !['first', 'nokm', 'badnum', 'exp'].includes(c[0]) || c[0] === ui().chip);
  },
  paintCars(box) {
    const u = ui(), a = V.active(), wos = State.wos || [], cs = this.chips(), N = k => (cs.find(c => c[0] === k) || [0, 0, 0])[2], done = wos.filter(w => w.status === 'completed');
    $('#mtErr', box).innerHTML = PCRAed.mark(M.err ? `<div class="notice rose">${icon('alert')}<span>${esc(M.err)}</span></div>` : '');
    const k = (t, l, v, sub, at) => `<button type="button" class="mt-kpi t-${t} ${at.includes('data-chip="' + u.chip + '"') && u.chip !== 'all' ? 'on' : ''}" ${at}><small>${l}</small><b>${v}</b><em>${sub}</em></button>`;
    $('#mtKpis', box).innerHTML = PCRAed.mark(k('indigo', 'Active vehicles', U.int(a.length), `${N('setup')} no schedule`, 'data-chip="all"') + k('rose', 'Overdue', U.int(N('over')), 'past due', 'data-chip="over"') + k('orange', 'Due now', U.int(N('due')), '0 km left', 'data-chip="due"') + k('amber', 'Due soon', U.int(N('soon')), `≤ ${U.int(gen().service_alert_km)} km`, 'data-chip="soon"')
      + k('sky', 'Open orders', U.int(wos.filter(w => w.status === 'open').length), 'not started', 'data-go="open"') + k('blue', 'In progress', U.int(wos.filter(w => w.status === 'in_progress' || w.status === 'waiting_parts').length), 'at the workshop', 'data-go="active"')
      + k('violet', 'Awaiting mileage', U.int(N('awaiting')), 'customer asked', 'data-chip="awaiting"') + k('teal', 'Messages sent', U.int(M.sent), 'confirmed', 'data-go="rep" data-r="follow"') + k('green', 'Services done', U.int(done.length), 'in PRS', 'data-go="rep" data-r="history"') + k('slate', 'Total cost', U.compact ? U.compact(U.sum(done, w => +w.total)) : U.money(U.sum(done, w => +w.total)), `${gen().currency} spent`, 'data-go="rep" data-r="cost"'));
    $('#mtChips', box).innerHTML = PCRAed.mark(chipsHtml(cs, u.chip));
    $('#mfMake', box).innerHTML = PCRAed.mark('<option value="">Any make / model</option>' + [...new Set(a.map(V.name))].sort().map(x => `<option ${x === u.make ? 'selected' : ''}>${esc(x)}</option>`).join(''));
    [['#mfStatus', 'status'], ['#mfFollow', 'follow'], ['#mfAge', 'age']].forEach(([q, x]) => { $(q, box).value = u[x]; }); $('#mfClear', box).hidden = !(u.make || u.status || u.follow || u.age || u.chip !== 'all');
    const F = { all: () => true, exp: v => { const d = M.fcDays(M.fc(v)); return d != null && d <= 14 && !Service.isDue(v.svc); }, attention: v => Service.isDue(v.svc), first: v => M.isFirst(v), badnum: v => M.badNum(v), orders: v => M.wo(v), awaiting: v => M.row(v).follow === 'awaiting', check: v => ['conflict', 'review', 'stale'].includes(M.holder(v).state) }[u.chip] || (v => v.svc.state === u.chip);
    let rows = a.filter(F); if (u.make) rows = rows.filter(v => V.name(v) === u.make); if (u.status) rows = rows.filter(v => V.is(v, u.status)); if (u.follow) rows = rows.filter(v => (M.row(v).follow || 'none') === u.follow);
    if (u.age) rows = rows.filter(v => u.age === 'none' ? !v.odometer : v.odometer && (!v.odometer_date || -V.daysTo(v.odometer_date) > +u.age));
    State.tables.maint.o.pdfSub = `${cs.find(c => c[0] === u.chip)[1]} · ${U.plural(rows.length, 'vehicle')}`; State.tables.maint.setRows(rows);
  }
};

/* =====================================================================
   Reports — one filter bar, six reports; Excel, CSV, PDF and Print give exactly what is on the screen
   ===================================================================== */
const Rep = {
  cur: 'status', f: { from: '', to: '', q: '', type: '', vendor: '', svc: '', st: '', by: 'vehicle' },
  LIST: { status: 'Vehicle status', due: 'Due & overdue', history: 'Service history', orders: 'Work orders', cost: 'Expenditure', follow: 'Customer follow-up' },
  build(box) {
    const wos = State.wos || [], s = (id, k, first, o) => `<select class="select input-sm" id="${id}" data-f="${k}"><option value="">${first}</option>${o.map(([a, b]) => `<option value="${esc(a)}">${esc(b)}</option>`).join('')}</select>`;
    box.innerHTML = PCRAed.mark(`<div class="filter-chips" id="rpTabs">${Object.entries(this.LIST).map(([k, l]) => `<button class="fchip" data-r="${k}">${l}</button>`).join('')}</div>
      <div class="filters" id="rpF"><label>${icon('filter')}Filter</label><input class="input input-sm" type="search" data-f="q" placeholder="Plate, model or customer" style="width:190px">
        <span data-on="history orders cost follow"><label>${icon('calendar')}</label><input class="input input-sm" type="date" data-f="from" title="From"><span class="muted">→</span><input class="input input-sm" type="date" data-f="to" title="To"></span>
        <span data-on="status due">${s('rfSvc', 'svc', 'Service: any', Object.entries(Service.META).map(([k, m]) => [k, m[0]]))}</span><span data-on="status due follow">${s('rfSt', 'st', 'Vehicle status: any', Object.entries(STATUS).filter(([, x]) => x.active).map(([k, x]) => [k, x.label]))}</span>
        <span data-on="history orders cost">${s('rfType', 'type', 'Any type', Object.entries(WO_TYPES))}${s('rfVen', 'vendor', 'Any workshop', [...new Set(wos.map(w => w.vendor).filter(Boolean))].sort().map(x => [x, x]))}</span>
        <span data-on="orders">${s('rfWs', 'ws', 'Order status: any', Object.entries(WO_STATUS).map(([k, x]) => [k, x.label]))}</span>
        <span data-on="cost"><select class="select input-sm" data-f="by"><option value="vehicle">By vehicle</option><option value="type">By service type</option><option value="vendor">By workshop</option><option value="month">By month</option><option value="date">By date</option><option value="order">By work order</option></select></span></div>
      <div id="rpSum" class="mt-sum"></div><div id="rpT"></div>`);
    $('#rpTabs', box).onclick = e => { const b = e.target.closest('[data-r]'); if (b) { this.cur = b.dataset.r; this.update(box); } };
    const ch = e => { const k = e.target.dataset.f; if (!k) return; this.f[k] = e.target.value; clearTimeout(this._t); this._t = setTimeout(() => this.update(box, true), e.type === 'input' ? 200 : 0); };
    $('#rpF', box).oninput = ch; this.update(box);
  },
  async need(k) {
    if (k === 'history' && !M.hist) M.hist = await API.call('vc_service_history_all');
    if (k === 'follow') this.msgs = await API.call('vc_maint_messages');
  },
  inP(d) { const x = d ? U.isoDate(d) : ''; return (!this.f.from || (x && x >= this.f.from)) && (!this.f.to || (x && x <= this.f.to)); },
  hit(...t) { const q = this.f.q.trim().toLowerCase(); return !q || q.split(/\s+/).every(w => t.join(' ').toLowerCase().includes(w) || t.join('').replace(/\s/g, '').toLowerCase().includes(w)); },
  /** rows + columns + the summary line of one report */
  data() {
    const f = this.f, k = this.cur, a = V.active(), cur = gen().currency, h = v => M.holder(v), wos = State.wos || [], doneD = w => (w.completed_at || w.completed_on);
    const base = [{ key: 'plate', label: 'Plate', get: v => v.plate, sortGet: plateSort, html: R.plate }, { key: 'model', label: 'Vehicle', get: v => V.title(v) }, { key: 'status', label: 'Status', get: v => STATUS[v.status].label }];
    const svc = [{ key: 'odometer', label: 'Mileage', align: 'right', numeric: true, html: v => M.kmHtml(v) }, { key: 'odometer_date', label: 'Mileage date', type: 'date', html: v => U.fmtDate(v.odometer_date) || '—' }, { key: 'last_service_km', label: 'Last service', align: 'right', numeric: true, html: v => v.last_service_km ? U.int(v.last_service_km) : '—' }, { key: 'last_service_date', label: 'Last service date', type: 'date', html: v => U.fmtDate(v.last_service_date) || '—' },
      { key: 'next_service_km', label: 'Next service', align: 'right', numeric: true, html: v => v.next_service_km ? U.int(v.next_service_km) : '—' }, { key: 'left', label: 'Remaining km', align: 'right', numeric: true, get: v => v.svc.left, sortGet: left, html: v => v.svc.left == null ? '—' : `<span class="amt mt-left ${v.svc.state}">${U.int(v.svc.left)}</span>` }, { key: 'svc', label: 'Service', get: v => Service.META[v.svc.state][0], sortGet: left, html: v => Service.chip(v.svc) }, { key: 'due_on', label: 'Expected on', type: 'date', get: v => { const f = M.fc(v); return f.due ? f.iso : ''; }, html: v => { const f = M.fc(v); return f.due ? U.fmtDate(f.iso) : '—'; } }, { key: 'per_day', label: 'Km a day', align: 'right', numeric: true, get: v => { const f = M.fc(v); return f.state === 'ok' ? Math.round(f.per) : null; }, html: v => { const f = M.fc(v); return f.state === 'ok' ? U.int(Math.round(f.per)) : '—'; } }];
    const cust = [{ key: 'cust', label: 'Customer', get: v => h(v).name || '' }, { key: 'ref', label: 'Contract', get: v => h(v).ref || '' }];
    if (k === 'status' || k === 'due') {
      const rows = a.filter(v => (k === 'status' || Service.isDue(v.svc)) && (!f.svc || v.svc.state === f.svc) && (!f.st || V.is(v, f.st)) && this.hit(v.plate, V.title(v), h(v).name || ''));
      const n = s => rows.filter(v => v.svc.state === s).length;
      return { rows, sort: { key: 'left', dir: 'asc' }, cols: base.concat(svc, cust, k === 'due' ? [{ key: 'fu', label: 'Follow-up', get: v => (FOLLOW[M.row(v).follow] || FOLLOW.none)[0] }, { key: 'wo', label: 'Open order', get: v => (M.wo(v) || {}).wo_no || '' }] : []), sum: `${U.plural(rows.length, 'vehicle')} · ${n('over')} overdue · ${n('due')} due now · ${n('soon')} due soon${k === 'status' ? ` · ${n('ok')} not due · ${n('setup') + n('nokm')} to set up` : ''}`, open: v => Drawer.open(v.id, 'service') };
    }
    if (k === 'history') {
      const rows = wos.filter(w => w.status === 'completed').map(w => ({ id: 'w' + w.id, vid: w.vehicle_id, plate: w.plate, model: w.vehicle, d: doneD(w), t: WO_TYPES[w.wo_type] || w.wo_type, wt: w.wo_type, km: w.completed_km || w.odometer, by: w.vendor || '', cost: +w.total, src: w.wo_no, cu: w.customer_name || '' }))
        .concat((M.hist || []).map(x => { const v = State.byId.get(x.vehicle_id) || {}; return { id: 'h' + x.id, vid: x.vehicle_id, plate: v.plate || '', model: v.id ? V.title(v) : '', d: x.service_date, t: x.service_name, wt: x.category, km: x.km, by: x.provider || '', cost: x.cost == null ? null : +x.cost, src: 'Imported (Caryaati)', cu: '' }; }))
        .filter(x => this.inP(x.d) && (!f.type || x.wt === f.type) && (!f.vendor || x.by === f.vendor) && this.hit(x.plate, x.model, x.t, x.cu));
      return { rows, sort: { key: 'd', dir: 'desc' }, key: x => x.id, cols: [{ key: 'd', label: 'Date', type: 'date', html: x => U.fmtDate(x.d) || '—' }, { key: 'plate', label: 'Plate' }, { key: 'model', label: 'Vehicle' }, { key: 't', label: 'Service' }, { key: 'km', label: 'Mileage', align: 'right', numeric: true, html: x => x.km ? U.int(x.km) : '—' }, { key: 'by', label: 'Workshop' }, { key: 'cu', label: 'Customer' }, { key: 'src', label: 'Source' }, { key: 'cost', label: `Cost (${cur})`, type: 'num', align: 'right', numeric: true, sum: true, html: x => x.cost == null ? '<span class="muted">—</span>' : U.money(x.cost) }],
        sum: `${U.plural(rows.length, 'service')} · ${rows.filter(x => /^h/.test(x.id)).length} imported (their cost is not in the Caryaati file) · ${cur} ${U.money(U.sum(rows, x => x.cost || 0))}`, open: x => Drawer.open(x.vid, 'service') };
    }
    if (k === 'orders' || k === 'cost') {
      const ws = wos.filter(w => (k === 'orders' ? !f.ws || w.status === f.ws : w.status === 'completed') && this.inP(k === 'orders' ? w.opened_on : doneD(w)) && (!f.type || w.wo_type === f.type) && (!f.vendor || w.vendor === f.vendor) && this.hit(w.plate, w.vehicle, w.wo_no, w.title, w.customer_name || ''));
      const oc = [{ key: 'wo_no', label: 'Order' }, { key: 'plate', label: 'Plate' }, { key: 'vehicle', label: 'Vehicle' }, { key: 'wo_type', label: 'Type', get: w => WO_TYPES[w.wo_type] || w.wo_type }, { key: 'title', label: 'Job' }, { key: 'handling', label: 'Handling', get: w => w.handling === 'customer' ? 'Customer' : 'Company' }, { key: 'customer_name', label: 'Customer' }, { key: 'vendor', label: 'Workshop' }, { key: 'status', label: 'Status', get: w => WO_STATUS[w.status].label, html: w => R.wo(w.status) },
        { key: 'opened_on', label: 'Opened', type: 'date', html: w => U.fmtDate(w.opened_on) }, { key: 'completed_on', label: 'Completed', type: 'date', html: w => U.fmtDate(w.completed_on) || '—' }, { key: 'completed_km', label: 'Service km', align: 'right', numeric: true, html: w => w.completed_km ? U.int(w.completed_km) : '—' }, { key: 'total', label: `Cost (${cur})`, type: 'num', align: 'right', numeric: true, sum: true, get: w => (w.status === 'cancelled' ? 0 : +w.total), html: w => w.status === 'cancelled' ? '—' : U.money(w.total) }];
      const tot = U.sum(ws.filter(w => w.status !== 'cancelled'), w => +w.total);
      if (k === 'orders' || f.by === 'order') return { rows: ws, sort: { key: 'opened_on', dir: 'desc' }, cols: oc, sum: `${U.plural(ws.length, 'work order')} · ${cur} ${U.money(tot)}`, open: w => WO.edit(w.id) };
      const G = { vehicle: ['Vehicle', w => `${w.plate} · ${w.vehicle}`], type: ['Service type', w => WO_TYPES[w.wo_type] || w.wo_type], vendor: ['Workshop', w => w.vendor || 'Not entered'], month: ['Month', w => U.isoDate(doneD(w)).slice(0, 7)], date: ['Date', w => U.isoDate(doneD(w))] }[f.by], g = {};
      ws.forEach(w => { const x = G[1](w); const o = g[x] = g[x] || { k: x, n: 0, cost: 0, last: '' }; o.n++; o.cost = U.r2(o.cost + +w.total); const d = U.isoDate(doneD(w)); if (d > o.last) o.last = d; });
      const rows = Object.values(g); return { rows, key: x => x.k, sort: ['month', 'date'].includes(f.by) ? { key: 'k', dir: 'desc' } : { key: 'cost', dir: 'desc' }, cols: [{ key: 'k', label: G[0], html: x => esc(f.by === 'month' ? U.monthLabel(x.k) : f.by === 'date' ? U.fmtDate(x.k) : x.k) }, { key: 'n', label: 'Completed orders', align: 'right', numeric: true }, { key: 'avg', label: `Average (${cur})`, type: 'num', align: 'right', numeric: true, get: x => U.r2(x.cost / x.n), html: x => U.money(x.cost / x.n) }, { key: 'last', label: 'Last', type: 'date', html: x => U.fmtDate(x.last) }, { key: 'cost', label: `Cost (${cur})`, type: 'num', align: 'right', numeric: true, sum: true, html: x => U.money(x.cost) }], sum: `${U.plural(ws.length, 'completed order')} · ${cur} ${U.money(tot)}` };
    }
    const rows = (this.msgs || []).filter(x => { const v = State.byId.get(x.vehicle_id) || {}; return this.inP(x.created_at) && (!f.st || V.is(v, f.st)) && this.hit(v.plate || '', x.customer_name || '', x.contract_ref || ''); }), S = { sent: 'Sent', failed: 'Failed', not_sent: 'Not sent', opened: 'Not confirmed' };
    return { rows, sort: { key: 'created_at', dir: 'desc' }, cols: [{ key: 'created_at', label: 'When', type: 'date', dt: true, html: x => U.fmtTS(x.created_at), get: x => x.created_at }, { key: 'plate', label: 'Plate', get: x => (State.byId.get(x.vehicle_id) || {}).plate || '' }, { key: 'customer_name', label: 'Customer' }, { key: 'contract_ref', label: 'Contract' }, { key: 'kind', label: 'Message', get: x => KIND[x.kind] }, { key: 'via', label: 'By', get: x => VIA[x.via] }, { key: 'sent_to', label: 'To' }, { key: 'status', label: 'Result', get: x => S[x.status] }, { key: 'fu', label: 'Follow-up now', get: x => { const v = State.byId.get(x.vehicle_id); return v ? (FOLLOW[M.row(v).follow] || FOLLOW.none)[0] : ''; } }, { key: 'username', label: 'User' }],
      sum: `${U.plural(rows.length, 'message')} · ${rows.filter(x => x.status === 'sent').length} sent · ${rows.filter(x => x.status === 'opened').length} not confirmed · ${rows.filter(x => x.status === 'failed').length} failed`, open: x => Drawer.open(x.vehicle_id, 'service') };
  },
  async update(box) {
    const k = this.cur; $$('#rpTabs [data-r]', box).forEach(b => b.classList.toggle('active', b.dataset.r === k)); $$('[data-on]', box).forEach(x => { x.hidden = !x.dataset.on.split(' ').includes(k); });
    if ((k === 'history' && !M.hist) || k === 'follow') { if (!this.msgs || k === 'history') $('#rpT', box).innerHTML = PCRAed.mark(Skel ? Skel.table(6) : ''); try { await this.need(k); } catch (e) { $('#rpT', box).innerHTML = PCRAed.mark(`<div class="notice rose">${icon('alert')}<span>${esc(e.message)}</span></div>`); return; } if (this.cur !== k) return; }
    const d = this.data(), f = this.f, id = k + (k === 'cost' ? f.by : '');
    const per = !$('[data-on="history orders cost follow"]', box).hidden && (f.from || f.to) ? `${f.from ? U.fmtDate(f.from) : 'start'} – ${f.to ? U.fmtDate(f.to) : 'today'} · ` : '';
    $('#rpSum', box).textContent = per + d.sum;
    if (this.id !== id || !this.table || !$('.dt-bar', box)) { this.id = id; const t = $('#rpT', box), n = document.createElement('div'); n.id = 'rpT'; t.replaceWith(n);
      this.table = new DataTable(n, { title: `Maintenance · ${this.LIST[k]}`, exportName: `maintenance_${k}`, rowKey: d.key || (r => r.id), sort: d.sort, prefKey: false, search: false, pageSize: 50, columns: d.cols, onRowClick: d.open ? r => this.table.open(r) : undefined, toolbar: can('vc.maintenance', 'export') ? `<button class="btn btn-sm" data-print>${icon('print')}Print</button>` : '' });
      n.addEventListener('click', e => { if (e.target.closest('[data-print]')) this.print(); }); }
    this.table.open = d.open; this.table.o.pdfSub = $('#rpSum', box).textContent; this.table.setRows(d.rows);
  },
  async print() {
    const t = this.table; try { await Libs.load('pdf'); } catch (e) { return Toast.err('Could not load the PDF library'); }
    M.pdfView(t.o.title, t.o.pdfSub, async () => Exporter.pdfTable(t.o.title, t.cols, t.view, '', t.o.pdfSub, { blob: true }), `${t.o.exportName}_${U.todayISO()}.pdf`);
  }
};

/* =====================================================================
   Caryaati import — the maintenance report and / or the contracts file: read here, checked by the database (preview), then saved
   ===================================================================== */
const CAT = [[/engine oil/i, 'service'], [/oil filter|air filter|agency/i, 'general'], [/balanc|tyre|tyer|tire/i, 'tyres'], [/brake/i, 'brakes'], [/wash/i, 'cleaning'], [/battery/i, 'battery'], [/a\/c|air con/i, 'ac'], [/radiator|mechan/i, 'mechanical'], [/electr/i, 'electrical'], [/accident|damage/i, 'accident'], [/body|paint/i, 'bodywork']];
const MCODE = { ready: ['Ready to update', 'green'], partial: ['Missing information', 'amber'], review: ['Requires manual review', 'orange'], uptodate: ['Already up to date', 'slate'], vehicle_missing: ['Vehicle not found', 'rose'], vehicle_inactive: ['Not in the active fleet', 'slate'], vehicle_multiple: ['Multiple possible matches', 'rose'] };
const CCODE = { new: ['New allocation', 'green'], changed: ['New customer on the car', 'green'], confirmed: ['Same as PRS rental', 'teal'], uptodate: ['Already up to date', 'slate'], returned: ['Car returned', 'blue'], not_found: ['Customer not found', 'amber'], multiple: ['Multiple possible matches', 'amber'], name_differs: ['Name differs', 'orange'], files_differ: ['Files do not agree', 'orange'], vehicle_differs: ['Vehicle differs', 'orange'], conflict: ['Conflicting active contract', 'rose'], prs_newer: ['PRS is newer', 'slate'], older: ['Older than PRS', 'slate'],
  vehicle_missing: ['Vehicle not found', 'rose'], vehicle_inactive: ['Not in the active fleet', 'slate'], vehicle_multiple: ['Multiple vehicles', 'rose'] };
const BY = { contract: 'contract no.', mobile: 'mobile', email: 'e-mail', name: 'exact name' };
const Imp = {
  CAT, m: null, c: null, files: {},
  build(box) {
    this.box = box;
    box.innerHTML = PCRAed.mark(`<div class="grid g-2 mt-impg"><label class="dropzone" id="imz"><input type="file" id="imf" multiple accept=".xls,.xlsx,.csv,.txt"><div class="dz-ico">${icon('upload')}</div><h3>Drop the Caryaati files here</h3><p>Maintenance Services Report and / or ContractDetails — together or one by one</p></label>
        <div class="mt-rules"><b>What happens</b><span>${icon('eye')}First a preview. Nothing is saved until you press Apply.</span><span>${icon('car')}Cars are matched by their plate; model and year must agree. No car is ever added.</span><span>${icon('shield')}Newer PRS data is never replaced. Rentals, reservations, customers and vehicle status are not changed.</span><span>${icon('refresh')}The same file can be uploaded again without double records.</span></div></div>
      <div class="mt" data-si-strip="contracts"></div><div id="imBusy"></div><div id="imP"></div><div id="imLog"></div>`);
    if (global.PCR.Shared) global.PCR.Shared.strip($('[data-si-strip]', box), ['contracts']);
    const z = $('#imz', box), f = $('#imf', box); f.onchange = () => { const l = [...f.files]; f.value = ''; if (l.length) this.take(l); };
    ['dragover', 'dragleave', 'drop'].forEach(t => z.addEventListener(t, e => { e.preventDefault(); z.classList.toggle('over', t === 'dragover'); if (t === 'drop' && e.dataTransfer.files.length) this.take([...e.dataTransfer.files]); }));
    this.log();
    if (this.m || this.c) this.show(this.tab);   // the page is built again after saving: the preview stays
  },
  update() { this.log(); if (global.PCR.Shared) global.PCR.Shared.strip($('[data-si-strip]', this.box), ['contracts']); },
  /** v125: the ContractDetails file came from another section — the same preview and the same rules, then saved */
  async auto(file, say) {
    if (!can('vc.maintenance', 'import')) throw new Error('no permission to import here');
    say('reading the file…'); const a = await this.aoa(file), n = s => String(s || '').toLowerCase().replace(/[^a-z]/g, ''), hi = a.slice(0, 15).findIndex(r => { const h = r.map(n); return h.includes('contractno') && h.includes('contractstatus'); });
    if (hi < 0) throw new Error('this is not the ContractDetails file');
    this.files = { c: { name: file.name, ...this.readC(a[hi].map(n), a.slice(hi + 1), file) } }; this.older = false; this.crows = this.custRows(); const meta = this.meta('c');
    say('comparing with PRS…'); const d = await API.call('vc_alloc_import', { p_rows: this.crows, p_meta: meta, p_apply: false }), by = {}; d.rows.forEach(r => { by[r.act] = (by[r.act] || 0) + 1; });
    if (d.last_as_of && meta.as_of < d.last_as_of) return { skip: true, text: `Left as it is: it has newer data (${U.fmtDate(d.last_as_of)})` };
    const same = `${U.int(by.touch || 0)} unchanged`; if (!d.rows.some(r => r.act && r.act !== 'none')) return { rows: this.files.c.n, text: `Nothing new · ${same}` };
    say('saving…'); const code = new Map(d.rows.map(x => [x.plate, x.code]));
    const r = await API.call('vc_alloc_import', { p_rows: this.crows.map(x => (code.has(x.plate) ? { ...x, expect: code.get(x.plate) } : x)), p_meta: meta, p_apply: true });
    return { rows: this.files.c.n, check: (by.review || 0) > 0, text: `${U.plural(r.saved, 'car')} updated · ${U.int(r.ended)} returned · ${same}${by.review ? ` · ${U.int(by.review)} to check` : ''}` };
  },
  log() { const l = M.imports; $('#imLog', this.box).innerHTML = PCRAed.mark(l.length ? `<div class="panel mt"><h4>${icon('history')}Imports</h4><div class="mt-tbl"><table class="tbl"><tbody>${l.map(i => `<tr><td class="nowrap">${U.fmtTS(i.at)}</td><td><b>${i.kind === 'customers' ? 'Customers of the cars' : 'Maintenance report'}</b><span class="cell-sub">${esc(i.file || '')}${i.as_of ? ` · data of ${U.fmtDate(i.as_of)}` : ''}</span></td><td class="small">${i.kind === 'customers' ? `${i.counts.saved || 0} saved · ${i.counts.ended || 0} ended` : `${i.counts.updated || 0} cars · ${i.counts.history || 0} past services`}</td><td class="muted small">${esc(i.by || '')}</td></tr>`).join('')}</tbody></table></div></div>` : ''); },
  busy(t) { $('#imBusy', this.box).innerHTML = PCRAed.mark(t ? `<div class="notice mt-busy">${icon('refresh')}<span>${esc(t)}</span></div>` : ''); },
  /* ----- reading ----- */
  clean: x => { let s = String(x == null ? '' : x); for (let i = 0; i < 3 && /&(amp|lt|gt|quot|#39);/.test(s); i++) s = s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'); return s.replace(/\u00a0/g, ' ').trim(); },
  num: x => { const s = String(x == null ? '' : x).replace(/[, ]/g, ''); return /^\d+(\.\d+)?$/.test(s) && +s > 0 ? Math.round(+s) : null; },
  date(x, time) {
    if (x instanceof Date && !isNaN(x)) return `${x.getFullYear()}-${U.pad(x.getMonth() + 1)}-${U.pad(x.getDate())}`;
    if (typeof x === 'number' && x > 20000 && x < 80000) { const d = new Date(Math.round((x - 25569) * 864e5)); return d.toISOString().slice(0, 10); }
    const s = String(x || '').trim(), MON = 'janfebmaraprmayjunjulaugsepoctnovdec'; let m = /^(\d{1,2})[-/ ]([A-Za-z]{3})[A-Za-z]*[-/ ](\d{4})(?:\s+(\d{1,2}):(\d{2})\s*(AM|PM)?)?/i.exec(s), d = null, t = null;
    if (m) { const k = MON.indexOf(m[2].toLowerCase()) / 3 + 1; if (k >= 1 && Number.isInteger(k)) d = [m[3], k, +m[1]]; if (m[4]) { let h = +m[4] % 12; if (!m[6]) h = +m[4]; else if (/pm/i.test(m[6])) h += 12; t = `${U.pad(h)}:${m[5]}`; } }
    else if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/.exec(s))) d = [m[3], +m[2], +m[1]]; else if ((m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s))) d = [m[1], +m[2], +m[3]];
    if (!d || d[1] > 12 || d[2] > 31 || new Date(+d[0], d[1] - 1, d[2]).getDate() !== d[2]) return null;
    return `${d[0]}-${U.pad(d[1])}-${U.pad(d[2])}${time ? 'T' + (t || '00:00') : ''}`;
  },
  plate(s) { const m = /(?:^|\s)([A-Za-z]{0,3})[ .-]?(\d{1,6})$/.exec(String(s || '').trim()); return m ? (m[1] + m[2]).toUpperCase() : ''; },
  mobile(x) { const d = String(x || '').replace(/\D/g, '').replace(/^00/, ''); return /^5\d{8}$/.test(d) ? '971' + d : /^05\d{8}$/.test(d) ? '971' + d.slice(1) : d; },
  async aoa(file) {
    const buf = new Uint8Array(await file.arrayBuffer()), zip = buf[0] === 0x50 && buf[1] === 0x4B, ole = buf[0] === 0xD0 && buf[1] === 0xCF;
    if (!zip && !ole) { const t = new TextDecoder('utf-8').decode(buf).replace(/^\uFEFF/, ''); if (!/^\s*</.test(t) && t.slice(0, 2000).includes('\t')) return t.split(/\r?\n/).filter(Boolean).map(l => l.split('\t')); }
    await Libs.load('xlsx'); const wb = XLSX.read(buf, { type: 'array', cellStyles: false, cellHTML: false, cellFormula: false }); return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' });
  },
  async take(files) {
    for (const f of files) {
      this.busy(`Reading ${f.name}…`); await new Promise(r => setTimeout(r, 30));
      try {
        const a = await this.aoa(f), n = s => String(s || '').toLowerCase().replace(/[^a-z]/g, ''), hi = a.slice(0, 15).findIndex(r => { const h = r.map(n); return (h.includes('servicename') && h.includes('lastservicekm')) || (h.includes('contractno') && h.includes('contractstatus')); });
        if (hi < 0) throw new Error('It is neither the Maintenance Services Report nor the ContractDetails file.');
        const H = a[hi].map(n), rows = a.slice(hi + 1), kind = H.includes('servicename') ? 'm' : 'c'; this.files[kind] = { name: f.name, src: f, ...(kind === 'm' ? this.readM(H, rows) : this.readC(H, rows, f)) };
      } catch (e) { Toast.err(`${f.name} was not read`, e.message); }
    }
    if (!this.files.m && !this.files.c) return this.busy('');
    await this.preview();
  },
  /** one line per car: the best mileage, the oil service and the past services */
  readM(H, rows) {
    const c = k => H.indexOf(k), I = { v: c('vehicle'), st: c('vehiclestatus'), cu: c('customername'), mo: c('customermobile'), km: c('currentkm'), src: c('kmsource'), ref: c('kmreference'), kd: c('kmrecorddate') >= 0 ? c('kmrecorddate') : c('kmrecordeddate'), age: c('kmagedays'), hi: c('higherkmfound'), sn: c('servicename'), lk: c('lastservicekm'), ld: c('lastservicedate'), by: c('serviceby'), dk: c('duekm') };
    const cars = new Map(), asof = {};
    rows.forEach(r => {
      const veh = this.clean(r[I.v]); if (!veh) return; let x = cars.get(veh);
      if (!x) { x = { plate: this.plate(veh), vehicle: veh, status: this.clean(r[I.st]), name: this.clean(r[I.cu]), mobile: this.mobile(r[I.mo]), services: [], _r: [] }; cars.set(veh, x);
        const k = this.num(r[I.km]), d = this.date(r[I.kd]); if (k) x._r.push({ km: k, d, src: this.clean(r[I.src]) });
        this.clean(r[I.hi]).split(';').forEach(t => { const m = /^\s*([\d,]+)\s+in\s+(.+?)(?:\s*\((\d{2}-\d{2}-\d{4})\))?\s*$/.exec(t); if (m && this.num(m[1])) x._r.push({ km: this.num(m[1]), d: this.date(m[3]), src: m[2] }); });
        const ag = String(r[I.age] || '').trim(); if (d && /^\d+$/.test(ag)) { const z = new Date(d + 'T12:00:00'); z.setDate(z.getDate() + +ag); const s = `${z.getFullYear()}-${U.pad(z.getMonth() + 1)}-${U.pad(z.getDate())}`; asof[s] = (asof[s] || 0) + 1; } }
      const nm = this.clean(r[I.sn]), lk = this.num(r[I.lk]), ld = this.date(r[I.ld]); if (!nm || (!lk && !ld)) return;
      const cat = (CAT.find(q => q[0].test(nm)) || [0, 'other'])[1]; x.services.push({ name: nm, cat, km: lk, date: ld, by: this.clean(r[I.by]) }); if (lk) x._r.push({ km: lk, d: ld, src: nm, svc: 1 });
      if (/engine oil/i.test(nm)) { x.last_km = lk; x.last_date = ld; x.next_km = this.num(r[I.dk]); }
    });
    const out = [...cars.values()];
    out.forEach(x => {
      const dated = x._r.filter(q => q.d).sort((a, b) => a.d.localeCompare(b.d) || a.km - b.km), use = dated.length ? dated : x._r; if (use.length) {
        const last = use[use.length - 1], max = use.reduce((a, b) => (b.km >= a.km ? b : a)); x.km = last.km; x.km_date = last.d;
        if (max.km - last.km <= 1500) { x.km = max.km; if (max.d) x.km_date = last.d; }
        else x.issue = `The readings do not agree: ${U.int(max.km)} km${max.d ? ' on ' + U.fmtDate(max.d) : ''}, later ${U.int(last.km)} km on ${U.fmtDate(last.d) || '—'}`; }
      x.reads = x._r.map(q => `${U.int(q.km)} km · ${U.fmtDate(q.d) || 'no date'} · ${q.src}`); delete x._r;
    });
    const best = Object.entries(asof).sort((a, b) => b[1] - a[1])[0]; return { rows: out, as_of: best ? best[0] : U.todayISO() };
  },
  readC(H, rows, f) {
    const c = k => H.indexOf(k), I = { no: c('contractno'), mo: c('model'), v: c('vehicle'), car: c('carno'), cu: c('customername'), em: c('email'), mb: c('mobile'), pu: c('pickup'), dr: c('dropoff'), st: c('contractstatus'), co: c('companyname') }, open = [], dt = /(20\d{2})(\d{2})(\d{2})/.exec(f.name); let max = '';
    rows.forEach(r => { const pu = this.date(r[I.pu], true); if (pu && pu.slice(0, 10) <= U.todayISO() && pu > max) max = pu; if (!/^open$/i.test(this.clean(r[I.st]))) return;
      open.push({ plate: this.plate(this.clean(r[I.car])) || this.plate(this.clean(r[I.v])), vehicle: this.clean(r[I.v]), contract_no: this.clean(r[I.no]), name: this.clean(r[I.cu]), email: /@/.test(r[I.em] || '') ? this.clean(r[I.em]) : '', mobile: this.mobile(r[I.mb]), pickup: pu, dropoff: this.date(r[I.dr], true), company: this.clean(r[I.co]) }); });
    return { rows: open, n: rows.length, as_of: dt ? `${dt[1]}-${dt[2]}-${dt[3]}` : (max.slice(0, 10) || U.todayISO()) };
  },
  /** who has each car: the contracts file, checked against the maintenance report when both are here */
  custRows() {
    const m = this.files.m, c = this.files.c, out = new Map(), same = (a, b) => { const w = s => String(s).toUpperCase().split(/[^A-Z0-9]+/).filter(x => x.length > 2), y = w(b); return w(a).some(x => y.includes(x)); };
    if (c) {
      const mp = new Map((m ? m.rows : []).map(x => [x.plate, x]));
      c.rows.forEach(r => { const x = Object.assign({}, r), k = mp.get(r.plate);
        if (out.has(r.plate)) { const o = out.get(r.plate); o.issue = `Two open contracts on this car: ${o.contract_no} and ${r.contract_no}`; return; }
        if (k) { x.status = k.status; if (!k.name) x.issue = `Contract ${r.contract_no} is open, but the maintenance report shows “${k.status}” and no customer`; else if (!same(k.name, r.name)) x.issue = `Contracts file: ${r.name} · maintenance report: ${k.name}`; else if (k.mobile && k.mobile.slice(-9) === r.mobile.slice(-9)) Object.assign(x, { mobile: k.mobile, mobile_ok: true }); }
        x.mobile_ok = x.mobile_ok || /^971\d{9}$/.test(x.mobile); out.set(r.plate, x); });
      (m ? m.rows : []).forEach(k => { if (k.name && !out.has(k.plate)) out.set(k.plate, { plate: k.plate, vehicle: k.vehicle, name: k.name, mobile: k.mobile, mobile_ok: true, status: k.status, issue: 'The maintenance report shows this customer, but no contract is open in the contracts file' }); });
      V.active().forEach(v => { const p = ((v.plate_code || '') + v.plate_no).toUpperCase().replace(/[^A-Z0-9]/g, ''); if (!out.has(p)) out.set(p, { plate: p, vehicle: [v.make, v.model, v.model_year].join(' '), name: '', status: 'no open contract' }); });
    } else m.rows.forEach(k => out.set(k.plate, { plate: k.plate, vehicle: k.vehicle, name: k.name, mobile: k.mobile, mobile_ok: true, status: k.status }));
    return [...out.values()].filter(x => x.plate);
  },
  meta(k) { const m = this.files.m, c = this.files.c; return k === 'm' ? { file: m.name, as_of: m.as_of } : { file: [c, m].filter(Boolean).map(x => x.name).join(' + '), as_of: c ? c.as_of : m.as_of, older_ok: !!this.older }; },
  async preview() {
    this.busy('Comparing with PRS…');
    try {
      if (this.files.m) { this.mrows = this.files.m.rows; this.m = await API.call('vc_maint_import', { p_rows: this.mrows.map(({ reads, name, mobile, ...x }) => x), p_meta: this.meta('m'), p_apply: false }); this.sel = {}; }
      this.crows = this.custRows(); this.c = await API.call('vc_alloc_import', { p_rows: this.crows, p_meta: this.meta('c'), p_apply: false });
    } catch (e) { this.busy(''); return Toast.err('The preview failed', /schema cache|vc_maint_import/i.test(e.message) ? 'Run migrations/SQL_081.sql in Supabase first.' : e.message); }
    this.busy(''); this.show(this.files.m ? 'm' : 'c');
  },
  show(tab) {
    this.tab = tab; const p = $('#imP', this.box), T = [this.m && ['m', 'Maintenance data', this.m], this.c && ['c', 'Customers of the cars', this.c]].filter(Boolean), d = tab === 'm' ? this.m : this.c, CO = tab === 'm' ? MCODE : CCODE;
    const cs = [['all', 'All', d.rows.length, 'indigo']].concat(Object.keys(CO).filter(k => d.counts[k]).map(k => [k, CO[k][0], d.counts[k], CO[k][1]])); this.chip = 'all';
    const meta = this.meta(tab), old = tab === 'c' && d.last_as_of && meta.as_of < d.last_as_of, n = this.count();
    p.innerHTML = PCRAed.mark(`<div class="card mt-imp"><div class="mt-imh"><div class="tpl-tabs">${T.map(([k, l, x]) => `<button data-t="${k}" class="${k === tab ? 'on' : ''}">${l}${x.done ? ' ' + icon('check') : ''}</button>`).join('')}</div><span class="spacer"></span><small class="muted">${esc(meta.file)} · data of ${U.fmtDate(meta.as_of)}</small></div>
      ${old ? `<label class="notice rose"><input type="checkbox" id="imOld" ${this.older ? 'checked' : ''}><span>This file is <b>older</b> than the last one imported (${U.fmtDate(d.last_as_of)}). Newer data would be lost — tick only if you are sure.</span></label>` : ''}
      <div class="filter-chips" id="imC">${chipsHtml(cs, 'all')}</div><div id="imT"></div>${tab === 'c' && this.files.c ? '<div id="imS" class="mt-ims"></div>' : ''}
      <div class="mt-imf"><span id="imN" class="muted"></span><span class="spacer"></span><button class="btn" id="imX">Discard</button><button class="btn btn-primary" id="imGo" ${d.done ? 'disabled' : ''}>${icon('check')}<span></span></button></div></div>`);
    $('.tpl-tabs', p).onclick = e => { const b = e.target.closest('[data-t]'); if (b) this.show(b.dataset.t); };
    const o = $('#imOld', p); if (o) o.onchange = () => { this.older = o.checked; this.foot(); };
    $('#imC', p).onclick = e => { const b = e.target.closest('[data-chip]'); if (b) { this.chip = b.dataset.chip; $('#imC', p).innerHTML = PCRAed.mark(chipsHtml(cs, this.chip)); this.fillT(); } };
    // v125: the ContractDetails file is used by two more sections
    const cf = this.files.c && this.files.c.src, iS = $('#imS', p); if (iS && cf && global.PCR.Shared) { if (!this.sh || this.sh.file !== cf) { this.shEl = document.createElement('div'); this.sh = global.PCR.Shared.box(this.shEl, { kind: 'contracts', file: cf, from: 'vc' }); } iS.appendChild(this.shEl); }
    $('#imX', p).onclick = () => { this.files = {}; this.m = this.c = null; this.older = false; p.innerHTML = ''; };
    $('#imGo', p).onclick = () => this.apply();
    const code = r => `<span class="chip sm t-${CO[r.code][1]}">${CO[r.code][0]}</span>${r.why ? `<span class="cell-sub mt-why">${esc(r.why)}</span>` : ''}`, car = { key: 'plate', label: 'Vehicle', html: r => `<b class="mono">${esc(r.plate || '—')}</b><span class="cell-sub">${esc(r.vehicle || '')}</span>` }, prs = { key: 'prs', label: 'PRS record', html: r => r.prs ? esc(r.prs) : '<span class="muted">—</span>' };
    const arrow = (l, a) => `<div class="mt-ch"><small>${l}</small>${a[0] == null ? '' : `<s>${/date/i.test(l) ? U.fmtDate(a[0]) : U.int(a[0])}</s>`}<b>${/date/i.test(l) ? U.fmtDate(a[1]) : U.int(a[1])}</b></div>`;
    const cols = tab === 'm' ? [car, prs,
      { key: 'x', label: 'In the file', get: r => r.km || '', html: r => r.km || r.last_km ? `<span class="cell-sub">Mileage <b>${km(r.km)}</b></span><span class="cell-sub">Service ${km(r.last_km)}${r.last_date ? ' · ' + U.fmtDate(r.last_date) : ''} → ${km(r.next_km)}</span>` : '<span class="muted">—</span>' },
      { key: 'ch', label: 'Proposed changes', get: r => Object.keys(r.changes || {}).length, html: r => r.code === 'review' ? this.revHtml(r) : `${Object.entries(r.changes || {}).map(([k, a]) => arrow({ odometer: 'Mileage', last_service_km: 'Last service', last_service_date: 'Service date', next_service_km: 'Next service' }[k], a)).join('')}${r.history ? `<span class="cell-sub">+ ${U.plural(r.history, 'past service')}</span>` : ''}` || '—' },
      { key: 'code', label: 'Result', get: r => CO[r.code][0] + ' ' + (r.why || ''), html: code }]
      : [car, prs, { key: 'name', label: 'Excel customer', get: r => [r.name, r.contract_no, r.mobile, r.email].join(' '), html: r => r.name ? `<b>${esc(r.name)}</b><span class="cell-sub">${esc([cno(r.contract_no), r.mobile ? (r.mobile_ok ? '+' : '') + r.mobile : '', r.email].filter(Boolean).join(' · '))}</span>` : '<span class="muted">—</span>' },
        { key: 'match', label: 'Matched PRS customer', get: r => r.match || '', html: r => r.match ? `${esc(r.match)}${r.match_by ? `<span class="cell-sub">by ${BY[r.match_by]}</span>` : ''}` : '<span class="muted">—</span>' }, { key: 'agreement', label: 'Active contract', get: r => r.agreement || '', html: r => r.agreement ? `<b>${esc(cno(r.agreement))}</b><span class="cell-sub">${esc(r.agreement_customer || '')}</span>` : r.contract_no ? `<span class="muted">${esc(cno(r.contract_no))} · Caryaati</span>` : '<span class="muted">—</span>' }, { key: 'code', label: 'Result', get: r => CO[r.code][0] + ' ' + (r.why || ''), html: code }];
    this.t = new DataTable($('#imT', p), { title: tab === 'm' ? 'Maintenance import preview' : 'Customer import preview', exportName: tab === 'm' ? 'import_preview_maintenance' : 'import_preview_customers', rowKey: r => (r.plate || '') + (r.contract_no || ''), columns: cols, prefKey: false, pageSize: 50 });
    $('#imT', p).addEventListener('input', e => { const i = e.target.closest('[data-rv]'); if (!i) return; const s = this.sel[i.dataset.rv] = this.sel[i.dataset.rv] || {}; if (i.type === 'checkbox') s.ok = i.checked; else { s[i.dataset.k] = i.value; s.ok = true; const c = $(`input[type=checkbox][data-rv="${i.dataset.rv}"]`, p); if (c) c.checked = true; } this.foot(); });
    this.fillT();
  },
  revHtml(r) { const s = this.sel[r.plate] || {}, src = this.mrows.find(x => x.plate === r.plate) || {}, f = (k, l, v) => `<label><small>${l}</small><input class="input input-sm" type="number" min="0" data-rv="${esc(r.plate)}" data-k="${k}" value="${esc(s[k] != null ? s[k] : v == null ? '' : v)}"></label>`;
    return `<div class="mt-rev"><input type="checkbox" data-rv="${esc(r.plate)}" ${s.ok ? 'checked' : ''} title="Save this car with these values">${f('km', 'Mileage', r.km)}${f('last_km', 'Last service', r.last_km)}${f('next_km', 'Next service', r.next_km)}</div><details class="mt-reads"><summary>Readings in the file</summary>${(src.reads || []).map(esc).join('<br>')}</details>`; },
  fillT() { const d = this.tab === 'm' ? this.m : this.c; this.t.setRows(this.chip === 'all' ? d.rows : d.rows.filter(r => r.code === this.chip)); this.foot(); },
  count() { if (this.tab === 'm') return this.m.rows.filter(r => ['ready', 'partial'].includes(r.code) || (r.code === 'review' && (this.sel[r.plate] || {}).ok)).length; return this.c.rows.filter(r => ['save', 'review', 'end'].includes(r.act)).length; },
  foot() {
    const d = this.tab === 'm' ? this.m : this.c, n = this.count(), b = $('#imGo', this.box), meta = this.meta(this.tab), bad = this.tab === 'c' && d.last_as_of && meta.as_of < d.last_as_of && !this.older;
    b.disabled = !!d.done || !n || bad; $('span', b).textContent = d.done ? 'Saved' : n ? `Apply to ${U.plural(n, 'car')}` : 'Nothing to save';
    $('#imN', this.box).textContent = this.tab === 'm' ? `${(d.counts.review || 0)} to review: tick a car to save it with the values shown; the others are left as they are.` : `${this.c.rows.filter(r => r.act === 'review').length} are saved as “to check” — no message can go to them until somebody confirms the customer.`;
  },
  async apply() {
    const tab = this.tab, d = tab === 'm' ? this.m : this.c, n = this.count();
    if (!(await Modal.confirm(`Save ${U.plural(n, 'car')}?`, tab === 'm' ? 'Mileage, service schedule and past services are updated as shown. Rentals, customers and vehicle status do not change.' : 'The customer of each car is saved as shown. No rental, reservation or customer record is changed.', 'Apply'))) return;
    this.busy('Saving…'); const b = $('#imGo', this.box); b.disabled = true;
    try {
      let r;
      if (tab === 'm') { const code = new Map(d.rows.map(x => [x.plate, x.code]));
        r = await API.call('vc_maint_import', { p_rows: this.mrows.map(({ reads, name, mobile, ...x }) => { const s = this.sel[x.plate]; if (code.get(x.plate) === 'review' && s && s.ok) { x.accept = true; x.edit = Object.fromEntries(['km', 'last_km', 'next_km'].filter(k => s[k] != null).map(k => [k, s[k]])); } return x; }), p_meta: this.meta('m'), p_apply: true });
        Toast.ok(`${U.plural(r.updated, 'car')} updated`, `${U.plural(r.history, 'past service')} added`); }
      else { const code = new Map(d.rows.map(x => [x.plate, x.code])); r = await API.call('vc_alloc_import', { p_rows: this.crows.map(x => (code.has(x.plate) ? { ...x, expect: code.get(x.plate) } : x)), p_meta: this.meta('c'), p_apply: true }); Toast.ok(`${U.plural(r.saved, 'customer')} saved`, `${r.ended} ended${r.counts.changed_meanwhile ? ` · ${r.counts.changed_meanwhile} changed in PRS meanwhile — upload again to check them` : ''}`); }
      if (tab === 'c' && this.sh && this.files.c) { const s = this.sh; s.saved({ rows: this.files.c.n, text: `${r.saved} saved` }).then(() => s.go()); }
      d.done = true; await App.load(false);
    } catch (e) { this.busy(''); b.disabled = false; return Toast.err('Nothing was saved', msg(e)); }
  }
};

/* ------------------------------ message texts ------------------------------ */
const Texts = {
  build(box) {
    box.innerHTML = PCRAed.mark(`<div class="card"><div class="card-head"><div><h3>Message texts</h3><p>Used for WhatsApp and e-mail. The greeting, contract details and signature are added by themselves. *stars* = bold.</p></div></div><div class="card-body">
      <div class="mt-fields">${['vehicle', 'plate', 'km', 'next', 'left', 'date', 'workshop', 'contact', 'order', 'contract'].map(x => `<code>{${x}}</code>`).join('')}<small class="muted">A line whose field is empty is left out.</small></div>
      <div class="grid g-2">${Object.keys(WORDS).map(k => { const w = M.words(k); return `<div class="panel" data-w="${k}"><h4>${KIND[k]}</h4><label class="field"><span>E-mail subject</span><input class="input" data-s value="${esc(w.subj)}"></label><label class="field mt-sm"><span>Text</span><textarea class="input" rows="7" data-b>${esc(w.body)}</textarea></label></div>`; }).join('')}</div>
      <div class="btn-group mt"><button class="btn btn-primary btn-sm" id="twS">${icon('check')}Save the texts</button><button class="btn btn-sm" id="twR">Put the standard texts back</button></div></div></div>`);
    $('#twS', box).onclick = async () => { const o = {}; for (const p of $$('[data-w]', box)) { const k = p.dataset.w, s = $('[data-s]', p).value.trim(), b = $('[data-b]', p).value.trim(); if (!s || !b) return Toast.warn(`${KIND[k]}: subject and text are needed`);
        const bad = ((s + b).match(/\{(\w*)\}/g) || []).find(x => !['{vehicle}', '{plate}', '{km}', '{next}', '{left}', '{date}', '{workshop}', '{contact}', '{order}', '{contract}', '{customer}'].includes(x)); if (bad) return Toast.warn(`${KIND[k]}: unknown field ${bad}`); if (s !== WORDS[k].subj || b !== WORDS[k].body) o[k] = { subj: s, body: b }; }
      try { State.settings = await API.call('vc_save_settings', { p_key: 'maint_messages', p_value: o }); Toast.ok('Texts saved'); } catch (e) { Toast.err('Not saved', e.message); } };
    $('#twR', box).onclick = () => $$('[data-w]', box).forEach(p => { $('[data-s]', p).value = WORDS[p.dataset.w].subj; $('[data-b]', p).value = WORDS[p.dataset.w].body; });
  }
};
M.Rep = Rep; M.Imp = Imp;
/* v125: files uploaded in another section are imported here by the same code */
if (global.PCR.Shared) global.PCR.Shared.host('vc', {
  ready: async () => { for (let i = 0; i < 400 && !(State.user && State.loadedAt && State.view); i++) await U.sleep(150); if (!State.loadedAt) throw new Error('the Vehicles Center did not open'); },
  run: (kind, file, say) => Imp.auto(file, say)
});
})(window);
