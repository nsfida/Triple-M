/* =====================================================================
   PRS · Attendance & Payroll (payroll/app.js, v83) — administrators only
   ---------------------------------------------------------------------
   Views (hash routes)
     #/dashboard        today's attendance, month summary, payroll, latest du bill, open recoveries
     #/staff            employees (Employee Unique ID, bank, mobile, salary structure + history, devices)
     #/qr               the office attendance QR code (print / download / new code / deactivate)
     #/devices          device registration requests (approve → assign to an employee / reject), devices
     #/attendance       monthly attendance sheet (corrections with reason, refused attempts)
     #/payroll          monthly payroll: prepare from the salary structures, edit, finalize, SIF Excel
     #/payroll-history  every month's payroll
     #/bills            du PDF import (every page read) → review & allocation → finalize
     #/bill/<id>        one bill: reconciliation, numbers ↔ employees, pages
     #/bill-history     imported bills
     #/bill-payments    what employees pay back for their mobile charges
     #/settings         office location & radius, working hours, MOL / routing codes, du non-taxable codes, log
   Database: migrations/SQL_054.sql (schema ap). Every function checks that the user is an administrator.
   ===================================================================== */
(function () {
'use strict';
const { API, U, $, $$, icon, Toast, Modal, DataTable, Theme, Shell, ROOT, Skel } = window.PCR;

const S = { me: null, view: null, staff: [], settings: null, dash: null, devices: null, qr: null, bills: null, runs: null, built: {} };
const esc = U.esc;
const money = n => U.money ? U.money(Number(n || 0)) : Number(n || 0).toFixed(2);
const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
const pad = n => String(n).padStart(2, '0');
const todayISO = () => { const d = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Dubai' })); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const monthISO = () => todayISO().slice(0, 7);
// timestamptz values arrive with an offset (UTC) → shown in Dubai time; values already converted in SQL have none
const dz = s => { s = String(s || ''); if (!/(Z|[+-]\d\d(:?\d\d)?)$/.test(s) || !/T|\s\d\d:/.test(s)) return s; const d = new Date(s.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00')); if (isNaN(d)) return s;
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(d).reduce((o, x) => (o[x.type] = x.value, o), {});
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`; };
const dmy = s => { if (!s) return '—'; s = dz(s); const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s)); return m ? `${m[3]}/${m[2]}/${m[1]}` : String(s); };
const hm = s => { if (!s) return '—'; const m = /T?(\d{2}):(\d{2})/.exec(dz(s).replace(/^\d{4}-\d{2}-\d{2}/, '')); if (!m) return '—'; let h = +m[1]; const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return `${h}:${m[2]} ${ap}`; };
const when = s => { if (!s) return '—'; s = dz(s); return `${dmy(s.slice(0, 10))} ${hm(s.slice(10))}`; };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monLabel = iso => { const [y, m] = String(iso).split('-'); return `${MONTHS[+m - 1]} ${y}`; };
const COMP = [['fixed', 'Income Fixed Component'], ['housing', 'Housing Allowance'], ['conveyance', 'Conveyance Allowance'], ['medical', 'Medical Allowance'],
  ['annual_passage', 'Annual Passage Allowance'], ['overtime', 'Overtime Allowance'], ['other', 'Other Allowance'], ['leave_encashment', 'Leave Encashment']];
const ALLOW = COMP.slice(1).map(c => c[0]);
const maskAcc = a => !a ? '—' : a.length > 8 ? `${a.slice(0, 4)}•••${a.slice(-4)}` : a;
const field = (name, label, val, o = {}) => `<label class="field ${o.cls || ''}"><span>${label}${o.req ? ' <i class="req">*</i>' : ''}</span>${o.select ? `<select class="select" name="${name}">${o.select}</select>` : `<input class="input ${o.mono ? 'mono' : ''}" name="${name}" type="${o.type || 'text'}" value="${esc(val == null ? '' : val)}" ${o.attrs || ''} ${o.ph ? `placeholder="${esc(o.ph)}"` : ''}>`}${o.hint ? `<small>${o.hint}</small>` : ''}</label>`;
const vals = m => { const v = {}; $$('[name]', m).forEach(i => { v[i.name] = i.type === 'checkbox' ? i.checked : i.value.trim(); }); return v; };
const chip = (t, tone) => `<span class="chip sm ${tone}">${esc(t)}</span>`;
const kpi = (tone, ic, label, value, sub, href) => `<${href ? `a href="${href}"` : 'div'} class="card kpi ${tone} ${href ? 'click' : ''}"><div class="kpi-top"><span class="kpi-ico">${icon(ic)}</span><span class="kpi-label">${label}</span></div><div class="kpi-value">${value}</div><div class="kpi-sub">${sub}</div></${href ? 'a' : 'div'}>`;
const ask = (title, body, ok = 'Save', size = 'narrow') => new Promise(res => {
  let done = false;
  Modal._onClose = () => { if (!done) res(null); };
  Modal.open({ title, size, body, foot: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="apAskOk">${ok}</button>`,
    onOpen: m => { $('#apAskOk', m).onclick = () => { done = true; const v = vals(m); Modal._onClose = null; Modal.close(); res(v); }; } });
});
// the modal element is shared by every modal: listeners bound to it remove themselves once their modal's content is gone
const bindM = (m, type, fn) => { const mine = m.querySelector('.m-body'); const h = e => { if (!mine || !mine.isConnected) { m.removeEventListener(type, h); return; } fn(e); }; m.addEventListener(type, h); };
const busy = (btn, on, txt) => { if (!btn) return; if (on) { btn._h = btn.innerHTML; btn.disabled = true; btn.innerHTML = `<span class="ap-spin"></span>${txt || 'Working…'}`; } else { btn.disabled = false; if (btn._h) btn.innerHTML = btn._h; } };
const download = (bytes, name, mime) => { const b = new Blob([bytes], { type: mime }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); };
const b64 = bytes => { let s = ''; const ch = 0x8000; for (let i = 0; i < bytes.length; i += ch) s += String.fromCharCode.apply(null, bytes.subarray(i, i + ch)); return btoa(s); };
const fromB64 = s => { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
let pdfjsP = null;
const pdfjs = () => (pdfjsP = pdfjsP || import(new URL('../collection-center/js/vendor/pdfjs/pdf.min.js', document.baseURI).href)
  .then(m => { m.GlobalWorkerOptions.workerSrc = new URL('../collection-center/js/vendor/pdfjs/pdf.worker.min.js', document.baseURI).href; return m; }).catch(e => { pdfjsP = null; throw e; }));
const attUrl = key => new URL(ROOT + 'attendance/#q=' + key, location.href).href;

const VIEW_META = {
  dashboard: ['Dashboard', 'Attendance today, this month, payroll and mobile bills at a glance'],
  staff: ['Staff Management', 'Employees, bank details, mobile numbers and salary structures'],
  qr: ['QR Code', 'The office attendance QR code — print it and put it at the entrance'],
  devices: ['Device Requests', 'Phones that scanned the QR code: approve and assign to an employee, or reject'],
  attendance: ['Monthly Attendance', 'Check-in and check-out per employee and day · corrections are kept with their reason'],
  payroll: ['Payroll Management', 'Monthly payroll from the salary structures · edit, finalize, download the SIF Excel'],
  'payroll-history': ['Payroll History', 'Every month\'s payroll, draft and finalized'],
  bills: ['Mobile Bill Management', 'Import the du PDF bill: every page is read, every number matched to an employee'],
  bill: ['Mobile bill', 'Review, allocate to employees, reconcile and finalize'],
  'bill-history': ['Mobile Bill Import History', 'Every du bill imported'],
  'bill-payments': ['Employee Mobile Bill Payments', 'What each employee pays back for the charges on their number'],
  settings: ['Settings', 'Office location, attendance radius, working hours, WPS codes and du bill reading']
};

/* =============================== boot / routing =============================== */
const App = {
  async boot() {
    API.onExpired = () => { API.clearSession(); location.replace(ROOT + '?expired=1&next=' + encodeURIComponent('payroll/' + location.hash)); };
    try { API.init(); } catch (e) { this.hideBoot(); return Toast.err(e.message); }
    const s = API.loadSession();
    const toLogin = () => location.replace(ROOT + '?next=' + encodeURIComponent('payroll/' + location.hash));
    if (!s || !s.token) return toLogin();
    S.me = await API.fastSession(toLogin);
    if (!S.me) { API.clearSession(); return toLogin(); }
    if (S.me.role !== 'admin') {
      this.hideBoot();
      document.body.innerHTML = `<div class="ap-denied"><div class="card empty-state"><h3>Administrators only</h3><p>Attendance &amp; Payroll holds salary, bank and attendance information. Only an administrator can open it.</p><a class="btn btn-primary" href="${ROOT}">Back to Home</a></div></div>`;
      return;
    }
    $('#app').hidden = false;
    await Shell.mount('ap', S.me);
    try { if (localStorage.getItem('dw_side') === 'collapsed') $('#app').classList.add('collapsed'); } catch (e) { /* */ }
    this.bind();
    try { await this.loadBase(); } catch (e) { this.hideBoot(); if (/does not exist|Could not find|schema cache|ap_/i.test(e.message)) { $('#views').innerHTML = `<div class="card empty-state"><h3>Database not set up</h3><p>Run <b>migrations/SQL_054.sql</b> in Supabase (SQL Editor → paste → Run), then reload.</p></div>`; return; } return Toast.err('Could not load', e.message); }
    this.route();
    this.hideBoot();
  },
  hideBoot() { const b = $('#boot'); if (!b) return; b.classList.add('out'); setTimeout(() => b.remove(), 350); },
  bind() {
    window.addEventListener('hashchange', () => this.route());
    Theme.bindButton($('#themeBtn'));
    $('#refreshBtn').addEventListener('click', async () => { await this.loadBase(); this.route(true); Toast.ok('Reloaded'); });
    $('#sideCollapse').addEventListener('click', () => { const c = $('#app').classList.toggle('collapsed'); try { localStorage.setItem('dw_side', c ? 'collapsed' : ''); } catch (e) { /* */ } });
    $('#menuBtn').addEventListener('click', () => $('#app').classList.toggle('menu-open'));
    $('#nav').addEventListener('click', () => $('#app').classList.remove('menu-open'));
    $('#addStaffBtn').addEventListener('click', () => Staff.open(null));
  },
  async loadBase() {
    const [staff, settings, dash] = await Promise.all([API.call('ap_staff_list'), API.call('ap_settings_get'), API.call('ap_dashboard')]);
    S.staff = staff || []; S.settings = settings || {}; S.dash = dash; this.badges();
  },
  badges() {
    const set = (k, v) => { const b = $(`[data-badge="${k}"]`); if (b) b.textContent = v ? U.int(v) : ''; };
    set('staff', S.staff.filter(s => s.active).length); set('devices', S.dash && S.dash.pending_devices); set('bills', S.dash && S.dash.unmatched); set('pay', S.dash && S.dash.pending_pay);
  },
  route() {
    const parts = location.hash.replace(/^#\/?/, '').split('/');
    let v = parts[0] || 'dashboard'; if (!VIEW_META[v]) v = 'dashboard';
    S.view = v;
    $$('#nav a[data-view]').forEach(a => a.classList.toggle('active', a.dataset.view === (v === 'bill' ? 'bills' : v)));
    const sec = v === 'bill' ? 'bills' : v;
    $$('.view').forEach(x => x.classList.toggle('active', x.id === 'view-' + sec));
    $('#pageTitle').textContent = VIEW_META[v][0]; $('#pageSub').textContent = VIEW_META[v][1];
    Shell.title(VIEW_META[v][0]);
    const el = $('#view-' + sec);
    const fn = { dashboard: Dash.render, staff: Staff.render, qr: QR.render, devices: Devices.render, attendance: Att.render, payroll: Pay.render, 'payroll-history': Pay.history,
      bills: Bills.render, bill: Bills.review, 'bill-history': Bills.history, 'bill-payments': BillPay.render, settings: Settings.render }[v];
    Promise.resolve(fn.call(null, el, parts.slice(1))).catch(e => { el.innerHTML = `<div class="card empty-state"><h3>Could not load</h3><p>${esc(e.message)}</p></div>`; });
    $('.views').scrollTop = 0; window.scrollTo(0, 0);
  }
};

/* =============================== dashboard =============================== */
const Dash = {
  async render(el) {
    if (!S.dash) el.innerHTML = Skel ? Skel.panel(4) : '';
    const d = S.dash = await API.call('ap_dashboard'); App.badges();
    const b = d.bill, m = d.month || {};
    el.innerHTML = `
      ${!d.qr_active ? `<div class="notice amber ap-mb">${icon('alert')}<span>No active attendance QR code yet — <a href="#/qr"><b>create and print it</b></a>.</span></div>` : ''}
      <div class="kpis ap-kpis">
        ${kpi('t-teal', 'users', 'Total staff', U.int(d.staff), 'active employees', '#/staff')}
        ${kpi('t-green', 'check', 'Present today', U.int(d.present), `${U.int(d.checked_out)} checked out · ${dmy(d.today)}`, '#/attendance')}
        ${kpi('t-rose', 'alert', 'Absent today', d.workday ? U.int(d.absent) : '—', d.workday ? 'not checked in yet' : 'not a working day', '#/attendance')}
        ${kpi('t-amber', 'phone', 'Pending device approvals', U.int(d.pending_devices), 'registration requests', '#/devices')}
      </div>
      <div class="kpis ap-kpis">
        ${kpi('t-indigo', 'wallet', 'Payroll this month', d.payroll ? `<small>AED</small>${money(d.payroll.total)}` : '—', d.payroll ? `${d.payroll.status} · ${U.plural(d.payroll.count, 'employee')}` : `not prepared · salaries AED ${money(d.salary_total)}`, '#/payroll')}
        ${kpi('t-sky', 'receipt', 'Latest du bill', b ? `<small>AED</small>${money(b.totals && b.totals.this_month)}` : '—', b ? `${dmy(b.period_from)} – ${dmy(b.period_to)} · ${b.status}` : 'no bill imported', b ? '#/bill/' + b.id : '#/bills')}
        ${kpi('t-violet', 'cash', 'Pending mobile payments', U.int(d.pending_pay), `employees · AED ${money(d.pending_amount)} open`, '#/bill-payments')}
        ${kpi('t-orange', 'alert', 'Unmatched numbers', U.int(d.unmatched), 'on bills under review', b ? '#/bill/' + b.id : '#/bills')}
      </div>
      <div class="ap-grid2">
        <div class="card"><div class="card-head"><h3>${icon('clock')}Today</h3><span class="spacer"></span><a class="btn btn-xs btn-ghost" href="#/attendance">Month sheet</a></div>
          <div class="card-body">${(d.today_rows || []).length ? `<table class="ap-mini"><thead><tr><th>Employee</th><th>Check in</th><th>Check out</th></tr></thead><tbody>${d.today_rows.map(r => `<tr><td>${esc(r.name)}</td><td class="mono">${hm(r.in_at)}</td><td class="mono">${r.out_at ? hm(r.out_at) : '<span class="muted">—</span>'}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">Nobody has checked in today yet.</p>'}
          ${(d.absent_names || []).length ? `<p class="small muted ap-mt">Not checked in: ${d.absent_names.map(esc).join(', ')}</p>` : ''}</div></div>
        <div class="card"><div class="card-head"><h3>${icon('calendar')}${monLabel(d.today.slice(0, 7))}</h3><span class="spacer"></span><small class="muted">${U.int(m.present || 0)} present · ${U.int(m.late || 0)} late · ${U.int(m.incomplete || 0)} incomplete · ${U.int(m.absent || 0)} absent</small></div>
          <div class="card-body">${(d.month_staff || []).length ? `<table class="ap-mini"><thead><tr><th>Employee</th><th class="r">Present</th><th class="r">Late</th><th class="r">Incomplete</th><th class="r">Absent</th><th class="r">Hours</th></tr></thead><tbody>${d.month_staff.map(r => `<tr><td>${esc(r.name)}</td><td class="r">${r.present}</td><td class="r">${r.late || ''}</td><td class="r">${r.incomplete || ''}</td><td class="r">${r.absent || ''}</td><td class="r mono">${Number(r.hours || 0).toFixed(1)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">Add your employees in Staff Management.</p>'}</div></div>
      </div>`;
  }
};

/* =============================== staff =============================== */
const Staff = {
  f: 'active',
  render(el) {
    const L = S.staff, F = { active: ['Active', s => s.active], inactive: ['Inactive', s => !s.active], all: ['All', () => true], nosal: ['No salary', s => s.active && !s.salary], nomob: ['No mobile', s => s.active && !s.mobile_key] };
    el.innerHTML = `<div class="filter-chips ap-mb">${Object.entries(F).map(([k, [l, fn]]) => `<button class="fchip ${Staff.f === k ? 'active' : ''}" data-sf="${k}">${l}<i>${U.int(L.filter(fn).length)}</i></button>`).join('')}</div><div id="stTable"></div>`;
    const t = new DataTable($('#stTable', el), {
      title: 'Staff', exportName: 'staff', rowKey: s => s.id, sort: { key: 'name', dir: 'asc' }, pageSize: 50, psKey: 'ap_ps', search: true, canExport: true,
      columns: [
        { key: 'emp_uid', label: 'Employee Unique ID', html: s => `<b class="mono">${esc(s.emp_uid)}</b><span class="cell-sub">${esc(s.record_type)}</span>` },
        { key: 'name', label: 'Employee', html: s => `<b>${esc(s.name)}</b><span class="cell-sub">${esc([s.designation, s.department].filter(Boolean).join(' · ') || '—')}</span>` },
        { key: 'mobile', label: 'Mobile', html: s => s.mobile ? `<span class="mono">${esc(s.mobile)}</span>` : chip('no mobile', 't-amber plain') },
        { key: 'account', label: 'Account with agent', get: s => s.account, html: s => `<span class="mono">${esc(maskAcc(s.account))}</span><span class="cell-sub">${s.account_kind === 'iban' ? 'IBAN' : 'agent account'} · routing <span class="mono">${esc(s.routing_code)}</span></span>` },
        { key: 'salary', label: 'Total salary', align: 'right', numeric: true, get: s => s.salary ? Number(s.salary.total) : 0, html: s => s.salary ? `<b>${money(s.salary.total)}</b><span class="cell-sub">from ${dmy(s.salary.effective_from)}</span>` : chip('not set', 't-amber plain') },
        { key: 'joining_date', label: 'Joined', html: s => dmy(s.joining_date), get: s => s.joining_date || '' },
        { key: 'devices', label: 'Devices', align: 'right', numeric: true, html: s => s.devices ? chip(U.plural(s.devices, 'device'), 't-teal plain') : '<span class="muted">—</span>' },
        { key: 'active', label: 'Status', get: s => s.active ? 'Active' : 'Inactive', html: s => s.active ? chip('Active', 't-green') : chip('Inactive', 't-slate') },
        { key: 'email', label: 'E-mail', hidden: true }, { key: 'routing_code', label: 'Routing code', hidden: true }, { key: 'department', label: 'Department', hidden: true }, { key: 'designation', label: 'Designation', hidden: true }],
      onRowClick: s => Staff.open(s.id), emptyText: 'No employees here yet — use “+ Employee”.' });
    t.setRows(L.filter(F[Staff.f][1]));
    el.onclick = e => { const b = e.target.closest('[data-sf]'); if (b) { Staff.f = b.dataset.sf; Staff.render(el); } };
  },
  async open(id, tab = 'details') {
    let s = id ? await API.call('ap_staff_get', { p_id: id }) : { record_type: 'EDR', active: true, salaries: [], device_list: [], history: [] };
    const tabs = id ? [['details', 'Details'], ['salary', 'Salary'], ['devices', 'Devices'], ['history', 'History']] : [['details', 'Details']];
    const body = () => `<div class="ap-tabs">${tabs.map(([k, l]) => `<button type="button" data-tab="${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join('')}</div><div id="stBody">${Staff.tab(s, tab)}</div>`;
    Modal.open({ title: id ? esc(s.name) : 'New employee', sub: id ? `${esc(s.emp_uid)} · ${s.active ? 'active' : 'inactive'}` : 'All fields can be edited later', size: 'wide', body: body(),
      foot: `<span class="muted small" id="stFoot"></span><span class="spacer"></span><button class="btn" data-close>Close</button><button class="btn btn-primary" id="stSave">${icon('check')}${id ? 'Save' : 'Create employee'}</button>`,
      onOpen: m => {
        const foot = () => { $('#stSave', m).hidden = !['details', 'salary'].includes(tab); $('#stSave', m).innerHTML = `${icon('check')}${tab === 'salary' ? 'Save new salary structure' : id ? 'Save' : 'Create employee'}`; };
        foot();
        bindM(m, 'click', async e => {
          const tb = e.target.closest('[data-tab]'); if (tb) { tab = tb.dataset.tab; $$('.ap-tabs button', m).forEach(b => b.classList.toggle('on', b === tb)); $('#stBody', m).innerHTML = Staff.tab(s, tab); foot(); return; }
          const rv = e.target.closest('[data-revoke]'); if (rv) { const v = await ask('Revoke device', '<label class="field"><span>Reason *</span><input class="input" name="reason"></label>', 'Revoke'); if (!v) return Staff.open(s.id, 'devices');
            try { await API.call('ap_device_revoke', { p_device: Number(rv.dataset.revoke), p_reason: v.reason }); Toast.ok('Device revoked'); } catch (err) { Toast.err(err.message); } await App.loadBase(); return Staff.open(s.id, 'devices'); }
          if (e.target.closest('#stSave')) {
            const btn = $('#stSave', m), v = vals($('#stBody', m));
            busy(btn, true, 'Saving…');
            try {
              if (tab === 'salary') {
                const r = await API.call('ap_salary_save', { p_staff: s.id, p_data: v });
                Toast.ok('Salary structure saved', `AED ${money(r.total)} from ${dmy(r.effective_from)}`);
                await App.loadBase(); return Staff.open(s.id, 'salary');
              }
              v.active = $('[name=active]', m) ? $('[name=active]', m).checked : true;
              const r = await API.call('ap_staff_save', { p_id: id || null, p_data: v });
              Toast.ok(id ? 'Employee saved' : 'Employee created', `${r.name} · ${r.emp_uid}`);
              await App.loadBase(); if (S.view === 'staff') Staff.render($('#view-staff'));
              if (!id) return Staff.open(r.id, 'salary');
              Modal.close();
            } catch (err) { busy(btn, false); Toast.err('Not saved', err.message); }
          }
        });
        bindM(m, 'input', e => { if (tab === 'salary') { const t = COMP.reduce((x, [k]) => x + Number(($(`[name=${k}]`, m) || {}).value || 0), 0); const o = $('#salTot', m); if (o) o.textContent = money(t); } });
      } });
  },
  tab(s, tab) {
    if (tab === 'details') return `<div class="form-grid ap-form">
        ${field('emp_uid', 'Employee Unique ID', s.emp_uid, { req: true, mono: true, ph: 'DMCC0000259238', hint: 'MOL person ID — must be unique' })}
        ${field('name', 'Employee name', s.name, { req: true, ph: 'As in the labour card / bank', cls: 'span2' })}
        ${field('record_type', 'Record type', s.record_type || 'EDR', { req: true, mono: true, hint: 'Usually EDR' })}
        ${field('routing_code', 'Routing code', s.routing_code, { req: true, mono: true, ph: '9 digits', attrs: 'inputmode="numeric" maxlength="9"', hint: 'Bank / exchange routing code (9 digits)' })}
        ${field('account', 'Employee Account with Agent', s.account, { req: true, mono: true, cls: 'span2', ph: 'AE07 0331 2345 6789 0123 456', hint: 'IBAN (AE + 21 characters, check digits verified) or the agent / salary-card account number' })}
        ${field('mobile', 'Staff mobile number', s.mobile, { mono: true, ph: '050 123 4567', hint: 'Used to match the du bill. Saved as +971 5X XXX XXXX' })}
        ${field('email', 'E-mail address', s.email, { type: 'email' })}
        ${field('designation', 'Designation / position', s.designation)}
        ${field('department', 'Department', s.department)}
        ${field('joining_date', 'Joining date', s.joining_date, { type: 'date' })}
        <label class="field"><span>Employment status</span><label class="ap-switch"><input type="checkbox" name="active" ${s.active !== false ? 'checked' : ''}><span></span>Active</label><small>Inactive employees keep their history; their attendance devices stop working.</small></label>
        ${field('notes', 'Notes', s.notes, { cls: 'span2' })}
      </div>`;
    if (tab === 'salary') {
      const cur = s.salary || {}, next = s.salary_next;
      return `<div class="ap-sal">
        <div class="ap-salform"><h4>New salary structure</h4><p class="muted small">A new structure applies from its date; earlier months and finalized payroll are not changed. History is kept below.</p>
          <div class="form-grid ap-form">${field('effective_from', 'Effective from', `${monthISO()}-01`, { type: 'date', req: true })}
          ${COMP.map(([k, l]) => field(k, l, cur[k] != null ? Number(cur[k]) : 0, { type: 'number', mono: true, attrs: 'step="0.01" min="0"' })).join('')}
          ${field('note', 'Note', '', { cls: 'span2', ph: 'e.g. annual increment' })}</div>
          <div class="ap-saltot">Total salary <b>AED <span id="salTot">${money(cur.total || 0)}</span></b></div></div>
        <div><h4>History</h4>${next ? `<div class="notice ap-mb">${icon('info')}<span>A new structure starts on <b>${dmy(next.effective_from)}</b> (AED ${money(next.total)}).</span></div>` : ''}
          <table class="ap-mini"><thead><tr><th>From</th>${COMP.map(([, l]) => `<th class="r">${esc(l.replace(' Allowance', '').replace('Income Fixed Component', 'Fixed').replace('Leave Encashment', 'Leave enc.'))}</th>`).join('')}<th class="r">Total</th><th>By</th></tr></thead>
          <tbody>${(s.salaries || []).map(x => `<tr class="${cur.id === x.id ? 'ap-cur' : ''}"><td class="mono">${dmy(x.effective_from)}</td>${COMP.map(([k]) => `<td class="r mono">${Number(x[k]) ? money(x[k]) : '<span class="muted">0</span>'}</td>`).join('')}<td class="r mono"><b>${money(x.total)}</b></td><td class="small muted">${esc(x.created_by || '')} ${dmy(x.created_at)}${x.note ? '<br>' + esc(x.note) : ''}</td></tr>`).join('') || `<tr><td colspan="11" class="muted">No salary structure yet.</td></tr>`}</tbody></table></div></div>`;
    }
    if (tab === 'devices') return (s.device_list || []).length ? `<table class="ap-mini"><thead><tr><th>Device</th><th>Approved</th><th>Last used</th><th>Status</th><th></th></tr></thead><tbody>${s.device_list.map(d => `<tr><td>${esc(devName(d.info))}<span class="cell-sub mono">${esc(d.id)}</span></td><td>${when(d.approved_at)}<span class="cell-sub">${esc(d.approved_by || '')}</span></td><td>${d.last_seen_at ? when(d.last_seen_at) : '—'}</td><td>${d.status === 'active' ? chip('active', 't-green') : chip('revoked', 't-slate') + `<span class="cell-sub">${esc(d.revoke_reason || '')}</span>`}</td><td>${d.status === 'active' ? `<button class="btn btn-xs ghost" data-revoke="${d.id}">Revoke</button>` : ''}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No attendance device yet. The employee scans the office QR code once; approve the request in Device Requests.</p>';
    return `<div class="ap-timeline">${(s.history || []).map(h => `<div><b>${esc(h.summary)}</b><small>${when(h.at)} · ${esc(h.username || 'system')}</small></div>`).join('') || '<p class="muted">No history yet.</p>'}</div>`;
  }
};
const devName = i => { i = i || {}; const ua = i.ua || i.ua_server || ''; const os = /iPhone|iPad/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : 'Device';
  const br = /CriOS|Chrome/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : /Firefox/.test(ua) ? 'Firefox' : ''; return `${os}${br ? ' · ' + br : ''}${i.screen ? ' · ' + i.screen : ''}`; };

/* =============================== QR code =============================== */
const QR = {
  async render(el) {
    const list = S.qr = await API.call('ap_qr_list'), cur = list.find(q => q.active);
    el.innerHTML = `<div class="ap-grid2">
      <div class="card ap-qrcard">${cur ? `<div class="ap-qrimg" id="qrImg">${PCRQR.svg(attUrl(cur.qr_key), { level: 'M' })}</div>
          <div class="ap-qrmeta"><h3>${esc(cur.label)}</h3><p class="muted small">Created ${when(cur.created_at)} by ${esc(cur.created_by || '')}</p>
            <p class="small">Opens: <span class="mono ap-url">${esc(attUrl(cur.qr_key).replace(/#q=.*/, '#q=…'))}</span></p>
            <div class="btn-group"><button class="btn btn-primary" data-q="print">${icon('print')}Print</button><button class="btn" data-q="png">${icon('download')}Download PNG</button><button class="btn" data-q="svg">${icon('download')}SVG</button></div>
            <div class="btn-group ap-mt"><button class="btn btn-sm" data-q="new">${icon('refresh')}New code</button><button class="btn btn-sm btn-ghost" data-q="off" data-id="${cur.id}">Deactivate</button></div>
            <p class="muted small ap-mt">The code only opens the attendance page; it holds no employee information. A new code (or deactivating this one) stops this one working at once.</p></div>`
        : `<div class="empty-state"><h3>No active QR code</h3><p>Create the office attendance QR code, print it and put it at the office entrance.</p><button class="btn btn-primary" data-q="new">${icon('plus')}Create QR code</button></div>`}</div>
      <div class="card"><div class="card-head"><h3>${icon('info')}How attendance works</h3></div><div class="card-body ap-howto">
        <p><b>1.</b> The employee scans the QR code with the phone camera. The attendance page opens.</p>
        <p><b>2.</b> First time on that phone: they enter their name and send a registration request. You approve it in <a href="#/devices">Device Requests</a> and choose the employee.</p>
        <p><b>3.</b> From then on the page shows their name and <b>Check In</b> / <b>Check Out</b>.</p>
        <p><b>4.</b> Every check-in / check-out needs the phone's location: it must be within <b>${esc(S.settings.radius_m)} m</b> of ${esc(S.settings.office_name)} with accuracy better than ±${esc(S.settings.max_accuracy_m)} m. The time is the server's, never the phone's.</p>
        <p class="muted small">If a phone's browser data is cleared, it has to be registered again (approve the new request and revoke the old device).</p></div></div></div>
      <div class="card ap-mt"><div class="card-head"><h3>${icon('history')}All QR codes</h3></div><div class="card-body"><table class="ap-mini"><thead><tr><th>#</th><th>Label</th><th>Created</th><th>Status</th><th></th></tr></thead><tbody>${list.map(q => `<tr><td class="mono">${q.id}</td><td>${esc(q.label)}</td><td>${when(q.created_at)} · ${esc(q.created_by || '')}</td><td>${q.active ? chip('active', 't-green') : chip('deactivated', 't-slate') + `<span class="cell-sub">${q.deactivated_at ? when(q.deactivated_at) : ''}</span>`}</td><td>${q.active ? '' : `<button class="btn btn-xs ghost" data-q="on" data-id="${q.id}">Activate again</button>`}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">None yet.</td></tr>'}</tbody></table></div></div>`;
    el.onclick = async e => {
      const b = e.target.closest('[data-q]'); if (!b) return; const a = b.dataset.q;
      try {
        if (a === 'new') { const v = await ask(cur ? 'New QR code' : 'Create QR code', `<label class="field"><span>Label</span><input class="input" name="label" value="Office attendance — JBC1"></label>${cur ? '<p class="muted small">The current code stops working at once. Print the new one.</p>' : ''}`, cur ? 'Create & replace' : 'Create'); if (!v) return; await API.call('ap_qr_create', { p_label: v.label, p_replace: true }); Toast.ok('QR code created'); }
        if (a === 'off') { if (!(await Modal.confirm('Deactivate this QR code?', 'Nobody can check in or out with it any more until a new code is printed.', 'Deactivate', true))) return; await API.call('ap_qr_set', { p_id: Number(b.dataset.id), p_active: false }); Toast.ok('QR code deactivated'); }
        if (a === 'on') { await API.call('ap_qr_set', { p_id: Number(b.dataset.id), p_active: true }); Toast.ok('QR code active again'); }
        if (a === 'png') { const u = PCRQR.png(attUrl(cur.qr_key), 2048); const x = document.createElement('a'); x.href = u; x.download = 'attendance-qr.png'; x.click(); return; }
        if (a === 'svg') { download(PCRQR.svg(attUrl(cur.qr_key), { level: 'M' }), 'attendance-qr.svg', 'image/svg+xml'); return; }
        if (a === 'print') { QR.print(cur); return; }
        await App.loadBase(); QR.render(el);
      } catch (err) { Toast.err(err.message); }
    };
  },
  print(q) {
    const w = window.open('', '_blank'); if (!w) return Toast.warn('Allow pop-ups to print.');
    w.document.write(`<!DOCTYPE html><html><head><title>Attendance QR</title><style>@page{size:A4;margin:16mm}body{font-family:Arial,sans-serif;text-align:center;color:#0f172a}
      h1{font-size:30px;margin:10px 0 4px}p{font-size:15px;margin:4px 0;color:#334155}.qr{width:120mm;height:120mm;margin:12mm auto 8mm}.qr svg{width:100%;height:100%}.s{font-size:12px;color:#64748b;margin-top:14mm}img{height:22mm}</style></head>
      <body><img src="${new URL(ROOT + 'assets/brand/pcr/pcr_logo.png', location.href).href}" alt=""><h1>Staff Attendance</h1><p>Scan with your phone camera · Check In / Check Out</p>
      <div class="qr">${PCRQR.svg(attUrl(q.qr_key), { level: 'M' })}</div><p><b>Premium Car Rentals</b> · ${esc(S.settings.office_name || '')}</p>
      <p class="s">Location is checked: attendance works only inside the office. First time? Enter your name — the administrator approves your phone.</p>
      <script>window.onload=function(){setTimeout(function(){window.print()},300)}<\/script></body></html>`);
    w.document.close();
  }
};

/* =============================== devices =============================== */
const Devices = {
  async render(el) {
    const d = S.devices = await API.call('ap_devices');
    const pend = d.requests.filter(r => r.status === 'pending'), act = d.devices.filter(x => x.status === 'active');
    const staffOpts = sel => `<option value="">— choose the employee —</option>${S.staff.filter(s => s.active).map(s => `<option value="${s.id}" ${sel === s.id ? 'selected' : ''}>${esc(s.name)} · ${esc(s.emp_uid)}</option>`).join('')}`;
    const guess = name => { const n = String(name || '').toLowerCase().split(/\s+/).filter(x => x.length > 2); let best = null, sc = 0; S.staff.filter(s => s.active).forEach(s => { const k = n.filter(w => s.name.toLowerCase().includes(w)).length; if (k > sc) { sc = k; best = s.id; } }); return best; };
    el.innerHTML = `
      <div class="card"><div class="card-head"><h3>${icon('phone')}Waiting for approval</h3><span class="spacer"></span>${chip(U.int(pend.length) + ' pending', pend.length ? 't-amber' : 't-slate plain')}</div>
        <div class="card-body">${pend.length ? `<table class="ap-mini ap-req"><thead><tr><th>Name entered</th><th>Device</th><th>Requested</th><th>Assign to employee</th><th></th></tr></thead><tbody>${pend.map(r => `<tr data-req="${r.id}">
          <td><b>${esc(r.name)}</b></td><td>${esc(devName(r.info))}<span class="cell-sub mono">id …${esc(r.token_tail)}</span>${r.same_device ? `<span class="cell-sub ap-warn">Same browser was approved before: ${r.same_device.map(x => esc(x.staff) + ' (' + x.status + ')').join(', ')}</span>` : ''}</td>
          <td>${when(r.created_at)}</td><td><select class="select input-sm" data-assign>${staffOpts(guess(r.name))}</select></td>
          <td class="nowrap"><button class="btn btn-xs btn-primary" data-dec="approve">${icon('check')}Approve</button> <button class="btn btn-xs ghost" data-dec="reject">Reject</button></td></tr>`).join('')}</tbody></table>`
          : '<p class="muted">No pending requests. When someone scans the office QR code on a new phone, their request appears here.</p>'}</div></div>
      <div class="card ap-mt"><div class="card-head"><h3>${icon('check')}Approved devices</h3><span class="spacer"></span><small class="muted">${U.int(act.length)} active</small></div><div class="card-body"><div id="devTable"></div></div></div>
      <div class="card ap-mt"><div class="card-head"><h3>${icon('history')}All requests</h3></div><div class="card-body"><table class="ap-mini"><thead><tr><th>Requested</th><th>Name entered</th><th>Device</th><th>Status</th><th>Decision</th></tr></thead><tbody>${d.requests.filter(r => r.status !== 'pending').slice(0, 100).map(r => `<tr><td>${when(r.created_at)}</td><td>${esc(r.name)}</td><td>${esc(devName(r.info))}</td><td>${r.status === 'approved' ? chip('approved', 't-green') : chip('rejected', 't-rose')}</td><td class="small">${r.staff_name ? '→ ' + esc(r.staff_name) + ' · ' : ''}${esc(r.decided_by || '')} ${r.decided_at ? when(r.decided_at) : ''}${r.note ? '<br><span class="muted">' + esc(r.note) + '</span>' : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">None yet.</td></tr>'}</tbody></table></div></div>`;
    const t = new DataTable($('#devTable', el), { title: 'Devices', exportName: 'attendance_devices', rowKey: x => x.id, pageSize: 50, search: true, sort: { key: 'staff_name', dir: 'asc' },
      columns: [{ key: 'staff_name', label: 'Employee', html: x => `<b>${esc(x.staff_name)}</b><span class="cell-sub mono">${esc(x.emp_uid)}</span>` },
        { key: 'info', label: 'Device', get: x => devName(x.info), html: x => `${esc(devName(x.info))}<span class="cell-sub mono">id …${esc(x.token_tail)}</span>` },
        { key: 'approved_at', label: 'Approved', html: x => `${when(x.approved_at)}<span class="cell-sub">${esc(x.approved_by || '')}</span>` },
        { key: 'last_seen_at', label: 'Last used', html: x => x.last_seen_at ? when(x.last_seen_at) : '<span class="muted">never</span>' },
        { key: 'status', label: 'Status', html: x => x.status === 'active' ? chip('active', 't-green') : chip('revoked', 't-slate') + `<span class="cell-sub">${esc(x.revoke_reason)}</span>` },
        { key: 'act', label: '', html: x => x.status === 'active' ? `<button class="btn btn-xs" data-move="${x.id}">Reassign</button> <button class="btn btn-xs ghost" data-rev="${x.id}">Revoke</button>` : '' }],
      emptyText: 'No devices yet.' });
    t.setRows(d.devices);
    el.onclick = async e => {
      try {
        const dec = e.target.closest('[data-dec]');
        if (dec) {
          const tr = dec.closest('[data-req]'), rid = Number(tr.dataset.req), staff = Number($('[data-assign]', tr).value) || null;
          if (dec.dataset.dec === 'approve') { if (!staff) return Toast.warn('Choose the employee this phone belongs to.'); busy(dec, true, ''); await API.call('ap_device_decide', { p_request: rid, p_decision: 'approve', p_staff: staff, p_note: '' }); Toast.ok('Device approved', 'The employee can check in now.'); }
          else { const v = await ask('Reject request', '<label class="field"><span>Reason (optional)</span><input class="input" name="note"></label>', 'Reject'); if (!v) return; await API.call('ap_device_decide', { p_request: rid, p_decision: 'reject', p_staff: null, p_note: v.note }); Toast.ok('Request rejected'); }
          await App.loadBase(); return Devices.render(el);
        }
        const rv = e.target.closest('[data-rev]');
        if (rv) { const v = await ask('Revoke device', '<label class="field"><span>Reason *</span><input class="input" name="reason" placeholder="e.g. phone replaced"></label>', 'Revoke'); if (!v) return; await API.call('ap_device_revoke', { p_device: Number(rv.dataset.rev), p_reason: v.reason }); Toast.ok('Device revoked'); await App.loadBase(); return Devices.render(el); }
        const mv = e.target.closest('[data-move]');
        if (mv) { const v = await ask('Reassign device', `<label class="field"><span>New employee *</span><select class="select" name="staff">${staffOpts(null)}</select></label><label class="field"><span>Reason *</span><input class="input" name="reason"></label>`, 'Reassign'); if (!v) return;
          await API.call('ap_device_reassign', { p_device: Number(mv.dataset.move), p_staff: Number(v.staff) || null, p_reason: v.reason }); Toast.ok('Device reassigned'); return Devices.render(el); }
      } catch (err) { busy(e.target.closest('button'), false); Toast.err(err.message); }
    };
  }
};

/* =============================== monthly attendance =============================== */
const ST_LABEL = { present: ['Present', 't-green'], missing_out: ['No check-out', 't-amber'], missing_in: ['No check-in', 't-amber'], in: ['Checked in', 't-sky'], absent: ['Absent', 't-rose'], not_yet: ['Not yet', 't-slate'] };
const Att = {
  month: null, staff: '',
  async render(el) {
    Att.month = Att.month || monthISO();
    el.innerHTML = `<div class="card ap-bar"><label class="field"><span>Month</span><input class="input input-sm" type="month" id="atMonth" value="${Att.month}"></label>
        <label class="field"><span>Employee</span><select class="select input-sm" id="atStaff"><option value="">All employees</option>${S.staff.map(s => `<option value="${s.id}" ${String(Att.staff) === String(s.id) ? 'selected' : ''}>${esc(s.name)}${s.active ? '' : ' (inactive)'}</option>`).join('')}</select></label>
        <span class="spacer"></span><button class="btn btn-sm" id="atAdd">${icon('plus')}Add / correct a day</button></div><div id="atBody">${Skel ? Skel.panel(4) : ''}</div>`;
    $('#atMonth', el).onchange = e => { if (/^\d{4}-\d{2}$/.test(e.target.value)) { Att.month = e.target.value; Att.load(el); } };
    $('#atStaff', el).onchange = e => { Att.staff = e.target.value; Att.load(el); };
    $('#atAdd', el).onclick = () => Att.correct({ staff_id: Att.staff ? Number(Att.staff) : null, date: todayISO() < `${Att.month}-01` ? `${Att.month}-01` : (todayISO().slice(0, 7) === Att.month ? todayISO() : `${Att.month}-01`) }, el);
    await Att.load(el);
  },
  async load(el) {
    const box = $('#atBody', el);
    const r = await API.call('ap_att_month', { p_month: `${Att.month}-01`, p_staff: Att.staff ? Number(Att.staff) : null });
    const rows = r.rows || [];
    const by = {}; rows.forEach(x => { const s = by[x.staff_id] = by[x.staff_id] || { name: x.name, emp_uid: x.emp_uid, present: 0, absent: 0, incomplete: 0, late: 0, early: 0, hours: 0 };
      if (x.status === 'present') s.present++; if (x.status === 'absent') s.absent++; if (['missing_out', 'missing_in'].includes(x.status)) s.incomplete++; if (x.late_min > 0) s.late++; if (x.early_min > 0 && x.out_at) s.early++; s.hours += Number(x.hours || 0); });
    box.innerHTML = `<div class="card ap-mt"><div class="card-head"><h3>${icon('chart')}Summary · ${monLabel(Att.month)}</h3><span class="spacer"></span><small class="muted">Working hours ${esc(r.settings.work_start)}–${esc(r.settings.work_end)} · late after ${esc(r.settings.work_start)}${Number(r.settings.late_grace_min) ? ' + ' + r.settings.late_grace_min + ' min' : ''}</small></div>
        <div class="card-body"><table class="ap-mini"><thead><tr><th>Employee Unique ID</th><th>Employee</th><th class="r">Present</th><th class="r">Incomplete</th><th class="r">Absent</th><th class="r">Late</th><th class="r">Early out</th><th class="r">Hours</th></tr></thead>
        <tbody>${Object.values(by).map(s => `<tr><td class="mono">${esc(s.emp_uid)}</td><td>${esc(s.name)}</td><td class="r">${s.present}</td><td class="r">${s.incomplete || ''}</td><td class="r">${s.absent || ''}</td><td class="r">${s.late || ''}</td><td class="r">${s.early || ''}</td><td class="r mono">${s.hours.toFixed(2)}</td></tr>`).join('') || '<tr><td colspan="8" class="muted">No employees / records this month.</td></tr>'}</tbody></table></div></div>
      <div class="card ap-mt"><div class="card-head"><h3>${icon('calendar')}Daily sheet</h3></div><div class="card-body"><div id="atTable"></div></div></div>
      <div class="ap-grid2 ap-mt"><div class="card"><div class="card-head"><h3>${icon('edit')}Corrections</h3></div><div class="card-body">${(r.corrections || []).length ? `<table class="ap-mini"><thead><tr><th>Day</th><th>Employee</th><th>Was</th><th>Now</th><th>Reason</th><th>By</th></tr></thead><tbody>${r.corrections.map(c => `<tr><td class="mono">${dmy(c.work_date)}</td><td>${esc((S.staff.find(s => s.id === c.staff_id) || {}).name || '')}</td><td class="mono small">${tm(c.old_in)}–${tm(c.old_out)}</td><td class="mono small">${tm(c.new_in)}–${tm(c.new_out)}</td><td class="small">${esc(c.reason)}</td><td class="small">${esc(c.by_user || '')}<br>${when(c.at)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No corrections this month.</p>'}</div></div>
        <div class="card"><div class="card-head"><h3>${icon('alert')}Refused attempts</h3><span class="spacer"></span><small class="muted">outside the office, poor GPS, duplicates…</small></div><div class="card-body">${(r.refused || []).length ? `<table class="ap-mini"><thead><tr><th>When</th><th>Employee</th><th></th><th>Reason</th></tr></thead><tbody>${r.refused.slice(0, 80).map(a => `<tr><td class="small">${when(a.at)}</td><td>${esc(a.name || 'unknown device')}</td><td>${esc(a.kind || '')}</td><td class="small">${esc(a.reason)}${a.accuracy_m ? ` · ±${Math.round(a.accuracy_m)} m` : ''}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">None this month.</p>'}</div></div></div>`;
    const t = new DataTable($('#atTable', box), { title: 'Attendance', exportName: `attendance_${Att.month}`, rowKey: x => x.staff_id + '_' + x.date, pageSize: 100, search: true, canExport: true, sort: { key: 'date', dir: 'asc' },
      columns: [{ key: 'emp_uid', label: 'Employee Unique ID', html: x => `<span class="mono small">${esc(x.emp_uid)}</span>` },
        { key: 'name', label: 'Employee', html: x => `<b>${esc(x.name)}</b>` },
        { key: 'date', label: 'Date', html: x => `<span class="mono">${dmy(x.date)}</span><span class="cell-sub">${new Date(x.date + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short' })}${x.workday ? '' : ' · day off'}</span>` },
        { key: 'in_at', label: 'Check-in', get: x => tm(x.in_at), html: x => x.in_at ? `<span class="mono">${hm(x.in_at)}</span>${x.in_distance != null ? `<span class="cell-sub">${Math.round(x.in_distance)} m</span>` : ''}` : '<span class="muted">—</span>' },
        { key: 'out_at', label: 'Check-out', get: x => tm(x.out_at), html: x => x.out_at ? `<span class="mono">${hm(x.out_at)}</span>${x.out_distance != null ? `<span class="cell-sub">${Math.round(x.out_distance)} m</span>` : ''}` : '<span class="muted">—</span>' },
        { key: 'hours', label: 'Working hours', align: 'right', numeric: true, html: x => x.hours != null ? `<span class="mono">${Number(x.hours).toFixed(2)}</span>` : '<span class="muted">—</span>' },
        { key: 'status', label: 'Status', get: x => (ST_LABEL[x.status] || [x.status])[0], html: x => chip((ST_LABEL[x.status] || [x.status])[0], (ST_LABEL[x.status] || [0, 't-slate'])[1]) + (x.corrected ? `<span class="cell-sub" title="${esc(x.note)}">corrected</span>` : '') },
        { key: 'late_min', label: 'Late arrival', align: 'right', numeric: true, get: x => x.late_min || 0, html: x => x.late_min > 0 ? `<span class="ap-warn">${x.late_min} min</span>` : '<span class="muted">—</span>' },
        { key: 'early_min', label: 'Early departure', align: 'right', numeric: true, get: x => x.early_min || 0, html: x => x.early_min > 0 ? `<span class="ap-warn">${x.early_min} min</span>` : '<span class="muted">—</span>' },
        { key: 'missing', label: 'Missing', get: x => x.status === 'missing_out' ? 'Check-out' : x.status === 'missing_in' ? 'Check-in' : '', html: x => x.status === 'missing_out' ? chip('check-out', 't-amber plain') : x.status === 'missing_in' ? chip('check-in', 't-amber plain') : '' },
        { key: 'fix', label: '', html: () => `<button class="btn btn-xs ghost" data-fix>Correct</button>` }],
      onRowClick: x => Att.correct(x, el), emptyText: 'Nothing for this month.' });
    t.setRows(rows);
  },
  async correct(x, el) {
    const v = await ask('Correct attendance', `<div class="form-grid ap-form">
      <label class="field span2"><span>Employee *</span><select class="select" name="staff"><option value="">— choose —</option>${S.staff.map(s => `<option value="${s.id}" ${x.staff_id === s.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>
      ${field('date', 'Date *', x.date, { type: 'date', attrs: `max="${todayISO()}"` })}<span></span>
      ${field('in', 'Check-in', tm(x.in_at) === '—' ? '' : tm(x.in_at), { type: 'time' })}${field('out', 'Check-out', tm(x.out_at) === '—' ? '' : tm(x.out_at), { type: 'time' })}
      ${field('reason', 'Reason *', '', { cls: 'span2', ph: 'e.g. forgot the phone — confirmed by the manager' })}</div>
      <p class="muted small">The original check-ins / check-outs are never changed; this correction is kept with the old and new times and your name.</p>`, 'Save correction', '');
    if (!v) return;
    try { await API.call('ap_att_correct', { p_staff: Number(v.staff) || null, p_date: v.date, p_in: v.in, p_out: v.out, p_reason: v.reason }); Toast.ok('Attendance corrected'); Att.load(el); }
    catch (err) { Toast.err('Not saved', err.message); }
  }
};
const tm = s => { if (!s) return '—'; const m = /(\d{2}):(\d{2})/.exec(dz(s).slice(10)); return m ? `${m[1]}:${m[2]}` : '—'; };

/* =============================== payroll =============================== */
const Pay = {
  month: null,
  async render(el, parts) {
    if (parts && parts[0] && /^\d{4}-\d{2}$/.test(parts[0])) Pay.month = parts[0];
    Pay.month = Pay.month || monthISO();
    el.innerHTML = `<div class="card ap-bar"><label class="field"><span>Payroll month</span><input class="input input-sm" type="month" id="pyMonth" value="${Pay.month}"></label><span class="spacer"></span><div id="pyActs" class="btn-group"></div></div><div id="pyBody">${Skel ? Skel.panel(4) : ''}</div>`;
    $('#pyMonth', el).onchange = e => { if (/^\d{4}-\d{2}$/.test(e.target.value)) { Pay.month = e.target.value; Pay.load(el); } };
    await Pay.load(el);
  },
  async load(el) {
    const run = Pay.run = await API.call('ap_payroll_get', { p_month: `${Pay.month}-01` });
    const draft = !run || run.status === 'draft', box = $('#pyBody', el);
    $('#pyActs', el).innerHTML = `${draft ? `<button class="btn btn-sm" data-p="prep">${icon('users')}${run ? 'Add / refresh employees' : 'Prepare payroll'}</button>` : ''}
      ${run && run.count ? `<button class="btn btn-sm btn-primary" data-p="review">${icon('xls')}Review &amp; download SIF</button>` : ''}
      ${run && draft && run.count ? `<button class="btn btn-sm" data-p="final">${icon('lock')}Finalize</button>` : ''}`;
    if (!run) box.innerHTML = `<div class="card empty-state ap-mt"><h3>No payroll for ${monLabel(Pay.month)} yet</h3><p>Prepare it: every active employee gets a line from their salary structure and their attendance for the month. You can edit every value before you finalize.</p><button class="btn btn-primary" data-p="prep">${icon('users')}Prepare payroll</button></div>`;
    else {
      const lines = run.lines || [];
      box.innerHTML = `<div class="kpis ap-kpis ap-mt">
          ${kpi(run.status === 'finalized' ? 't-green' : 't-amber', run.status === 'finalized' ? 'lock' : 'edit', 'Status', run.status === 'finalized' ? 'Finalized' : 'Draft', run.status === 'finalized' ? `${when(run.finalized_at)} · ${esc(run.finalized_by || '')}` : 'editable')}
          ${kpi('t-indigo', 'users', 'Employees', U.int(lines.length), monLabel(Pay.month))}
          ${kpi('t-teal', 'wallet', 'Total salary', `<small>AED</small>${money(run.line_total)}`, `fixed ${money(lines.reduce((t, l) => t + Number(l.fixed), 0))} · variable ${money(lines.reduce((t, l) => t + Number(l.variable), 0))}`)}
          ${kpi('t-sky', 'download', 'SIF downloads', U.int(run.export_count || 0), run.exported_at ? when(run.exported_at) : 'not downloaded yet')}</div>
        ${run.status === 'finalized' ? `<div class="notice ap-mb">${icon('lock')}<span>Finalized — these values are frozen (salary changes made later do not touch them). The SIF can be downloaded again at any time.</span></div>` : `<div class="notice amber ap-mb">${icon('info')}<span>Draft: click a line to edit it. Overtime, leave and deductions are not calculated automatically — enter the agreed amounts. Finalize when it is right.</span></div>`}
        <div class="card"><div class="card-body"><div id="pyTable"></div></div></div>`;
      const t = new DataTable($('#pyTable', box), { title: `Payroll ${monLabel(Pay.month)}`, exportName: `payroll_${Pay.month}`, rowKey: l => l.id, pageSize: 100, search: true, canExport: true, sort: { key: 'name', dir: 'asc' },
        columns: [{ key: 'emp_uid', label: 'Employee Unique ID', html: l => `<span class="mono small">${esc(l.emp_uid)}</span>` },
          { key: 'name', label: 'Employee', html: l => `<b>${esc(l.name)}</b>${Object.keys(l.edited || {}).length ? '<span class="cell-sub ap-warn">edited</span>' : ''}${l.staff_active ? '' : '<span class="cell-sub">inactive</span>'}` },
          { key: 'account', label: 'Account', html: l => `<span class="mono small">${esc(maskAcc(l.account))}</span><span class="cell-sub mono">${esc(l.routing_code)}</span>${l.account && /^[A-Z]/.test(l.account) && !l.iban_ok ? '<span class="cell-sub ap-bad">IBAN not valid</span>' : ''}` },
          { key: 'days', label: 'Days', align: 'right', get: l => l.days_in_period, html: l => `${l.days_in_period}${l.days_on_leave ? `<span class="cell-sub">${l.days_on_leave} leave</span>` : ''}` },
          { key: 'att', label: 'Attendance', get: l => (l.attendance || {}).present, html: l => { const a = l.attendance || {}; return `<span class="small">${a.present || 0} present${a.absent ? ` · ${a.absent} absent` : ''}${a.incomplete ? ` · ${a.incomplete} incompl.` : ''}${a.late ? ` · ${a.late} late` : ''}</span>`; } },
          ...COMP.map(([k, lbl]) => ({ key: k, label: lbl.replace(' Allowance', '').replace('Income Fixed Component', 'Fixed').replace('Leave Encashment', 'Leave enc.'), align: 'right', numeric: true, sum: true, get: l => Number(l[k]), html: l => Number(l[k]) ? `<span class="mono">${money(l[k])}</span>` : '<span class="muted">0</span>' })),
          { key: 'variable', label: 'Variable', align: 'right', numeric: true, sum: true, get: l => Number(l.variable), html: l => `<span class="mono">${money(l.variable)}</span>` },
          { key: 'total', label: 'Total', align: 'right', numeric: true, sum: true, get: l => Number(l.total), html: l => `<b class="mono">${money(l.total)}</b>` }],
        onRowClick: l => draft ? Pay.edit(l, el) : null, emptyText: 'No lines.' });
      t.setRows(lines);
    }
    el.onclick = async e => {
      const b = e.target.closest('[data-p]'); if (!b) return;
      try {
        if (b.dataset.p === 'prep') {
          const act = S.staff.filter(s => s.active);
          const v = await ask(`Prepare payroll · ${monLabel(Pay.month)}`, `<p class="muted small">Every chosen employee gets a line from the salary structure valid at the month end, with the month's attendance. Employees without a salary structure are skipped (listed after).</p>
            <div class="ap-checks">${act.map(s => `<label class="ap-chk"><input type="checkbox" name="s_${s.id}" checked>${esc(s.name)} <small class="muted">${s.salary ? 'AED ' + money(s.salary.total) : 'no salary'}</small></label>`).join('')}</div>
            ${run ? '<label class="ap-chk ap-mt"><input type="checkbox" name="refresh">Refresh lines already in the draft from the salary structures (your edits on them are replaced)</label>' : ''}`, run ? 'Add / refresh' : 'Prepare', '');
          if (!v) return;
          const ids = Object.keys(v).filter(k => /^s_\d+$/.test(k) && v[k]).map(k => Number(k.slice(2)));
          if (!ids.length) return Toast.warn('Choose at least one employee.');
          const r = await API.call('ap_payroll_prepare', { p_month: `${Pay.month}-01`, p_staff: ids, p_refresh: !!v.refresh });
          Toast.ok(`Payroll ${monLabel(Pay.month)}`, `${r.added} added · ${r.refreshed} refreshed${r.skipped.length ? ` · skipped: ${r.skipped.map(x => x.name + ' (' + x.reason + ')').join(', ')}` : ''}`);
          return Pay.load(el);
        }
        if (b.dataset.p === 'final') {
          const scr = await Pay.scrForm('Finalize payroll', 'Finalize'); if (!scr) return;
          await API.call('ap_payroll_finalize', { p_run: Pay.run.id, p_scr: scr }); Toast.ok('Payroll finalized'); return Pay.load(el);
        }
        if (b.dataset.p === 'review') return Pay.review(el);
      } catch (err) { Toast.err(err.message); }
    };
  },
  async edit(l, el) {
    const v = await ask(`${esc(l.name)} · ${monLabel(Pay.month)}`, `<div class="form-grid ap-form">
        ${field('name', 'Employee name', l.name, { cls: 'span2' })}${field('record_type', 'Record type', l.record_type, { mono: true })}${field('routing_code', 'Routing code', l.routing_code, { mono: true })}
        ${field('account', 'Employee Account with Agent', l.account, { mono: true, cls: 'span2' })}
        ${field('days_in_period', 'Days in period', l.days_in_period, { type: 'number', attrs: 'min="1" max="31"' })}${field('days_on_leave', 'Days on leave for period', l.days_on_leave, { type: 'number', attrs: 'min="0" max="31"' })}
        ${COMP.map(([k, lbl]) => field(k, lbl, Number(l[k]), { type: 'number', mono: true, attrs: 'step="0.01" min="0"' })).join('')}
        ${field('note', 'Note (why changed)', l.note, { cls: 'span2' })}</div>
        <p class="muted small">Only this month's line changes; the employee's salary structure stays as it is. Every change is logged.</p>`, 'Save line', 'wide');
    if (!v) return;
    try { await API.call('ap_payroll_line_save', { p_line: l.id, p_data: v }); Toast.ok('Line saved'); Pay.load(el); } catch (err) { Toast.err('Not saved', err.message); }
  },
  async scrForm(title, ok) {
    const st = S.settings, now = new Date(), MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const fd = `${pad(now.getDate())}-${MON[now.getMonth()]}-${now.getFullYear()}`, ft = `${pad(now.getHours())}${pad(now.getMinutes())}`;
    const sc = (Pay.run && Pay.run.scr) || {};
    return ask(title, `<div class="form-grid ap-form">
      ${field('mol_company_no', 'MOL Company Number *', sc.mol_company_no || st.mol_company_no, { mono: true, ph: 'DMCC000126805' })}
      ${field('routing_code', 'Routing Bank Code (employer) *', sc.routing_code || st.employer_routing_code, { mono: true, ph: '9 digits' })}
      ${field('file_date', 'File Creation Date', fd, { mono: true })}${field('file_time', 'File Creation Time (HHMM)', ft, { mono: true })}
      ${field('salary_month', 'Salary Month', MON[+Pay.month.slice(5) - 1], { mono: true })}${field('currency', 'Payment Currency', st.currency || 'AED', { mono: true })}</div>
      <p class="muted small">These go into the SCR line of the SIF file. Save them in Settings so they are filled in next time.</p>`, ok, '');
  },
  // mandatory review before the SIF is made: every line, every value, editable while the payroll is a draft
  async review(el) {
    const run = Pay.run, draft = run.status === 'draft';
    const scr = await Pay.scrForm(`SIF file · ${monLabel(Pay.month)}`, 'Next: review the lines'); if (!scr) return;
    const L = run.lines.map(l => Object.assign({}, l));
    const tot = () => L.reduce((t, l) => t + r2(l.fixed) + ALLOW.reduce((u, k) => u + r2(l[k]), 0), 0);
    const inp = (l, k, w) => draft ? `<input class="input input-sm mono ap-ri" data-l="${l.id}" data-k="${k}" value="${esc(l[k])}" ${w ? `style="width:${w}px"` : ''}>` : `<span class="mono">${esc(typeof l[k] === 'number' || /^\d/.test(l[k]) && !['routing_code', 'account', 'emp_uid'].includes(k) ? money(l[k]) : l[k])}</span>`;
    Modal.open({ title: `Review the SIF · ${monLabel(Pay.month)}`, sub: `${draft ? 'Draft — you can still correct values here' : 'Finalized — values are frozen'} · ${U.plural(L.length, 'employee')}`, size: 'xl ap-review',
      body: `<div class="ap-rv-scr">${['mol_company_no', 'routing_code', 'file_date', 'file_time', 'salary_month', 'currency'].map(k => `<span><small>${esc({ mol_company_no: 'MOL company', routing_code: 'Routing bank code', file_date: 'File date', file_time: 'File time', salary_month: 'Salary month', currency: 'Currency' }[k])}</small><b class="mono">${esc(scr[k])}</b></span>`).join('')}</div>
        <div class="ap-rv-wrap"><table class="ap-rv"><thead><tr><th>Record</th><th>Employee Unique ID</th><th>Employee Name</th><th>Routing Code</th><th>Account with Agent</th><th>Pay start</th><th>Pay end</th><th>Days</th><th>Fixed</th><th>Variable</th><th>Leave days</th>${ALLOW.map(k => `<th>${esc(COMP.find(c => c[0] === k)[1].replace(' Allowance', '').replace('Leave Encashment', 'Leave enc.'))}</th>`).join('')}<th>Total</th></tr></thead>
        <tbody>${L.map(l => `<tr data-row="${l.id}"><td>${esc(l.record_type)}</td><td class="mono">${esc(l.emp_uid)}</td><td>${inp(l, 'name', 190)}</td><td>${inp(l, 'routing_code', 92)}</td><td>${inp(l, 'account', 200)}</td><td class="mono">${PCRSif.dU(l.pay_start)}</td><td class="mono">${PCRSif.dU(l.pay_end)}</td><td>${inp(l, 'days_in_period', 44)}</td><td>${inp(l, 'fixed', 84)}</td><td class="mono" data-var="${l.id}">${money(l.variable)}</td><td>${inp(l, 'days_on_leave', 44)}</td>${ALLOW.map(k => `<td>${inp(l, k, 74)}</td>`).join('')}<td class="mono" data-tot="${l.id}"><b>${money(l.total)}</b></td></tr>`).join('')}</tbody></table></div>
        <div class="ap-rv-foot"><span>EDR count <b>${L.length}</b></span><span>Total salary <b class="mono" id="rvTot">AED ${money(tot())}</b></span><span class="muted small">Variable = sum of the 7 allowances (as in the template) · Medical Allowance and Leave Encashment are left empty when 0</span></div>`,
      foot: `<button class="btn" data-close>Cancel</button><span class="spacer"></span><label class="ap-chk"><input type="checkbox" id="rvOk">I have checked every employee, account and amount</label><button class="btn btn-primary" id="rvGo" disabled>${icon('xls')}Confirm &amp; download .xls</button>`,
      onOpen: m => {
        const changed = new Map();
        bindM(m, 'input', e => {
          const i = e.target.closest('[data-l]'); if (i) { const l = L.find(x => String(x.id) === i.dataset.l), k = i.dataset.k; l[k] = ['name', 'routing_code', 'account'].includes(k) ? i.value.trim() : i.value; changed.set(l.id, true);
            const v = r2(ALLOW.reduce((u, kk) => u + Number(l[kk] || 0), 0)); l.variable = v; l.total = r2(Number(l.fixed || 0) + v);
            $(`[data-var="${l.id}"]`, m).textContent = money(v); $(`[data-tot="${l.id}"]`, m).innerHTML = `<b>${money(l.total)}</b>`; $('#rvTot', m).textContent = 'AED ' + money(tot()); }
          if (e.target.id === 'rvOk') $('#rvGo', m).disabled = !e.target.checked;
        });
        bindM(m, 'change', e => { if (e.target.id === 'rvOk') $('#rvGo', m).disabled = !e.target.checked; });
        $('#rvGo', m).onclick = async () => {
          const btn = $('#rvGo', m); busy(btn, true, 'Saving & creating…');
          try {
            for (const id of changed.keys()) {
              const l = L.find(x => x.id === id), d = { name: l.name, routing_code: l.routing_code, account: l.account, days_in_period: l.days_in_period, days_on_leave: l.days_on_leave, fixed: l.fixed };
              ALLOW.forEach(k => { d[k] = l[k]; });
              await API.call('ap_payroll_line_save', { p_line: id, p_data: d });
            }
            const fresh = changed.size ? await API.call('ap_payroll_get', { p_month: `${Pay.month}-01` }) : run;
            const bytes = PCRSif.build({ lines: fresh.lines, scr });
            const name = `SIF_File_${Pay.month}_${scr.mol_company_no || 'PCR'}.xls`;
            download(bytes, name, 'application/vnd.ms-excel');
            await API.call('ap_payroll_exported', { p_run: run.id, p_scr: Object.assign({ file: name, total: PCRSif.rows({ lines: fresh.lines, scr }).total }, scr) });
            Modal.close(); Toast.ok('SIF downloaded', `${name} · ${U.plural(fresh.lines.length, 'employee')}`); Pay.load(el);
          } catch (err) { busy(btn, false); Toast.err('Not created', err.message); }
        };
      } });
  },
  async history(el) {
    const runs = await API.call('ap_payroll_list');
    el.innerHTML = `<div class="card"><div class="card-body"><div id="phTable"></div></div></div>`;
    const t = new DataTable($('#phTable', el), { title: 'Payroll history', exportName: 'payroll_history', rowKey: r => r.id, pageSize: 50, sort: { key: 'period', dir: 'desc' },
      columns: [{ key: 'period', label: 'Month', html: r => `<b>${monLabel(String(r.period).slice(0, 7))}</b>` },
        { key: 'status', label: 'Status', html: r => r.status === 'finalized' ? chip('finalized', 't-green') : chip('draft', 't-amber') },
        { key: 'count', label: 'Employees', align: 'right', numeric: true },
        { key: 'line_total', label: 'Total salary', align: 'right', numeric: true, html: r => `<b class="mono">${money(r.line_total)}</b>` },
        { key: 'finalized_at', label: 'Finalized', html: r => r.finalized_at ? `${when(r.finalized_at)}<span class="cell-sub">${esc(r.finalized_by || '')}</span>` : '—' },
        { key: 'exported_at', label: 'SIF downloaded', html: r => r.exported_at ? `${when(r.exported_at)}<span class="cell-sub">${r.export_count}×</span>` : '—' }],
      onRowClick: r => { Pay.month = String(r.period).slice(0, 7); location.hash = '#/payroll/' + Pay.month; }, emptyText: 'No payroll yet.' });
    t.setRows(runs);
  }
};

/* =============================== du bills =============================== */
const MATCH = { auto: ['Employee matched', 't-green'], manual: ['Assigned by hand', 't-teal'], none: ['Unmatched number', 't-rose'], review: ['Manual review required', 't-amber'], company: ['Company line', 't-slate'] };
const PG = { ok: ['read', 't-green'], reviewed: ['reviewed by hand', 't-teal'], ocr: ['OCR — verify', 't-amber'], no_text: ['no text', 't-rose'], failed: ['processing failed', 't-rose'], unrecognised: ['not recognised', 't-amber'] };
const Bills = {
  async render(el) {
    const list = S.bills = await API.call('ap_bill_list');
    const open = list.filter(b => b.status === 'review');
    el.innerHTML = `<div class="card ap-drop" id="duDrop" tabindex="0">
        <input type="file" id="duFile" accept="application/pdf,.pdf" hidden>
        <div class="ap-drop-in">${icon('upload')}<div><b>Import du PDF bill</b><span>Drop the monthly du bill here, or <a href="#" id="duBrowse">browse</a>. Every page is read (text; OCR for scanned pages), every mobile number is matched to an employee.</span></div></div>
        <div id="duProg" hidden></div></div>
      ${open.length ? `<div class="card ap-mt"><div class="card-head"><h3>${icon('alert')}Waiting for review</h3></div><div class="card-body">${open.map(b => `<a class="ap-billrow" href="#/bill/${b.id}"><b>${esc(b.file_name)}</b><span>${dmy(b.period_from)} – ${dmy(b.period_to)} · bill ${esc(b.bill_no)}</span><span>${U.int(b.unmatched)} unmatched · AED ${money(b.totals && b.totals.this_month)}</span>${chip('review', 't-amber')}</a>`).join('')}</div></div>` : ''}
      <div id="duPreview"></div>
      <div class="card ap-mt"><div class="card-head"><h3>${icon('history')}Recent imports</h3><span class="spacer"></span><a class="btn btn-xs btn-ghost" href="#/bill-history">All</a></div><div class="card-body">${list.slice(0, 5).map(b => `<a class="ap-billrow" href="#/bill/${b.id}"><b>${esc(b.file_name)}</b><span>${dmy(b.period_from)} – ${dmy(b.period_to)} · ${U.int(b.pages)} pages</span><span>AED ${money(b.totals && b.totals.this_month)}</span>${b.status === 'finalized' ? chip('finalized', 't-green') : chip('review', 't-amber')}</a>`).join('') || '<p class="muted">No bill imported yet.</p>'}</div></div>`;
    const drop = $('#duDrop', el), inp = $('#duFile', el);
    $('#duBrowse', el).onclick = e => { e.preventDefault(); inp.click(); };
    drop.addEventListener('click', e => { if (!e.target.closest('a,button,input') && !Bills.working) inp.click(); });
    drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) Bills.read(f, el); });
    inp.onchange = () => { if (inp.files[0]) Bills.read(inp.files[0], el); inp.value = ''; };
  },
  async read(file, el) {
    if (Bills.working) return;
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') return Toast.warn('Choose the du bill PDF.');
    Bills.working = true;
    const pr = $('#duProg', el); pr.hidden = false;
    const show = (stage, n, tot, extra = '') => { pr.innerHTML = `<div class="ap-prog"><div class="ap-prog-h"><b>${esc(file.name)}</b><span class="muted">${(file.size / 1048576).toFixed(2)} MB</span><span class="spacer"></span><span>${esc(stage)}</span></div>
      <div class="ap-prog-bar"><i style="width:${tot ? Math.round(n / tot * 100) : 5}%"></i></div><small class="muted">${tot ? `page ${n} of ${tot} pages detected` : ''} ${extra}</small></div>`; };
    show('Opening…', 0, 0);
    try {
      const res = await PCRDuBill.read(file, { pdfjs, nontaxable_codes: S.settings.du_nontaxable_codes, onProgress: p => show(p.stage === 'ocr' ? 'OCR (scanned page)…' : 'Reading text…', p.page, p.pages) });
      show('Checking for duplicates…', res.pages, res.pages);
      const dup = await API.call('ap_bill_check', { p_sha: res.sha256, p_account: res.meta.account_no || '', p_bill_no: res.meta.bill_no || '' });
      Bills.working = false; pr.hidden = true;
      Bills.preview(res, dup, el);
    } catch (e) { Bills.working = false; pr.innerHTML = `<div class="notice rose">${icon('alert')}<span>Could not read <b>${esc(file.name)}</b>: ${esc(e.message)}</span></div>`; }
  },
  preview(res, dup, el) {
    const box = $('#duPreview', el), t = res.totals;
    const staffByKey = new Map(S.staff.filter(s => s.mobile_key).map(s => [s.mobile_key, s]));
    const keyOf = n => { const d = String(n).replace(/\D/g, ''); return /^05\d{8}$/.test(d) ? '971' + d.slice(1) : d; };
    const bad = res.checks.filter(c => !c.ok);
    box.innerHTML = `<div class="card ap-mt"><div class="card-head"><h3>${icon('doc')}${esc(res.file_name)}</h3><span class="spacer"></span>${res.ok ? chip('all checks passed', 't-green') : chip(bad.length + ' check(s) failed', 't-rose')}</div><div class="card-body">
      ${dup.duplicate ? `<div class="notice rose ap-mb">${icon('alert')}<span>${dup.same_file ? 'This exact PDF' : `Bill ${esc(dup.bill_no)}`} was already imported on ${when(dup.imported_at)} (${esc(dup.file_name)}). <a href="#/bill/${dup.id}">Open it</a>. It cannot be imported twice.</span></div>` : ''}
      <div class="ap-facts">
        <span><small>Account</small><b class="mono">${esc(res.meta.account_no || '—')}</b></span><span><small>Bill number</small><b class="mono">${esc(res.meta.bill_no || '—')}</b></span>
        <span><small>Bill period</small><b>${dmy(res.meta.period_from)} – ${dmy(res.meta.period_to)}</b></span><span><small>Issued / due</small><b>${dmy(res.meta.issue_date)} · ${dmy(res.meta.due_date)}</b></span>
        <span><small>Pages detected</small><b>${res.pages}</b></span><span><small>Pages read</small><b>${res.page_results.filter(p => p.status === 'ok').length} / ${res.pages}</b></span>
        <span><small>Mobile numbers</small><b>${res.lines.length}</b></span><span><small>Matched to staff</small><b>${res.lines.filter(l => staffByKey.has(keyOf(l.service_no))).length}</b></span>
        <span><small>Charges before VAT</small><b class="mono">${money(t.charges_ex_vat)}</b></span><span><small>VAT 5%</small><b class="mono">${money(t.vat)}</b></span>
        <span><small>This month's charges</small><b class="mono">AED ${money(t.this_month)}</b></span><span><small>Previous balance (company)</small><b class="mono">${money(t.previous_remaining)}</b></span></div>
      <h4 class="ap-h4">Checks</h4><ul class="ap-checklist">${res.checks.map(c => `<li class="${c.ok ? 'ok' : 'bad'}">${c.ok ? icon('check') : icon('alert')}<span>${esc(c.label)}${c.value != null && c.expected != null ? ` <span class="mono muted">${money(c.value)} vs ${money(c.expected)}</span>` : ''}${c.detail ? ` <span class="muted">${esc(c.detail)}</span>` : ''}</span></li>`).join('')}</ul>
      <h4 class="ap-h4">Numbers found</h4><div class="ap-rv-wrap"><table class="ap-mini"><thead><tr><th>Mobile</th><th>Name on bill</th><th>Employee (by number)</th><th class="r">Subtotal</th><th class="r">VAT</th><th class="r">Total</th><th>Pages</th></tr></thead><tbody>
        ${res.lines.map(l => { const s = staffByKey.get(keyOf(l.service_no)); return `<tr><td class="mono">${esc(l.service_no)}</td><td class="small">${esc(l.bill_user)}</td><td>${s ? `<b>${esc(s.name)}</b> <span class="mono small muted">${esc(s.emp_uid)}</span>` : chip('unmatched', 't-rose plain')}</td><td class="r mono">${money(l.subtotal)}</td><td class="r mono">${money(l.vat)}</td><td class="r mono"><b>${money(l.total)}</b></td><td class="small">${l.pages.join(', ')}</td></tr>`; }).join('')}
        <tr class="ap-tot"><td colspan="3">Total</td><td class="r mono">${money(res.lines.reduce((a, l) => a + l.subtotal, 0))}</td><td class="r mono">${money(res.lines.reduce((a, l) => a + l.vat, 0))}</td><td class="r mono">${money(res.lines.reduce((a, l) => a + l.total, 0))}</td><td></td></tr></tbody></table></div>
      <div class="btn-group ap-mt"><button class="btn btn-primary" id="duSave" ${dup.duplicate ? 'disabled' : ''}>${icon('check')}Save import → review &amp; allocate</button><button class="btn" id="duCancel">Discard</button></div>
      <p class="muted small">Saving keeps the original PDF and these results. Nothing is final until you review the allocation and finalize the bill.</p></div></div>`;
    $('#duCancel', box).onclick = () => { box.innerHTML = ''; };
    $('#duSave', box).onclick = async e => {
      const btn = e.target.closest('button'); busy(btn, true, 'Saving…');
      try {
        const data = { sha256: res.sha256, file_name: res.file_name, pages: res.pages, account_no: res.meta.account_no, bill_no: res.meta.bill_no, period_from: res.meta.period_from, period_to: res.meta.period_to,
          issue_date: res.meta.issue_date, due_date: res.meta.due_date, totals: Object.assign({}, t, { cycle: res.meta.cycle, tax_reg_no: res.meta.tax_reg_no }), checks: res.checks, page_results: res.page_results,
          lines: res.lines.map(l => Object.assign({}, l, { warnings: l.warnings, detail: l.detail.concat(l.nontax_items.map(n => ({ label: `Non-taxable item ${n.code}`, amount: n.amount, group: 'nontaxable', page: n.page }))) })) };
        const b = await API.call('ap_bill_import', { p_data: data, p_pdf_b64: b64(res.buffer) });
        Toast.ok('Bill imported', `${b.line_count} numbers · ${b.matched} matched`); await App.loadBase(); location.hash = '#/bill/' + b.id;
      } catch (err) { busy(btn, false); Toast.err('Not saved', err.message); }
    };
    box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  },
  async review(el, parts) {
    const id = Number(parts[0]); if (!id) { location.hash = '#/bills'; return; }
    el.innerHTML = Skel ? Skel.panel(5) : '';
    const b = await API.call('ap_bill_get', { p_id: id }), t = b.totals || {}, fin = b.status === 'finalized';
    const bad = (b.checks || []).filter(c => !c.ok), badPages = (b.page_results || []).filter(p => !['ok', 'reviewed'].includes(p.status));
    const diff = r2(Number(t.this_month || 0) - Number(b.lines_total || 0)), recon = Math.abs(diff) < 0.005 && !bad.length && !badPages.length;
    const lineDue = l => r2(Number(l.total) - Number(l.paid) - Number(l.waived));
    const staffOpts = l => `<option value="">— unassigned —</option><option value="company" ${l.match === 'company' ? 'selected' : ''}>Company line (not recovered)</option>${S.staff.map(s => `<option value="${s.id}" ${l.staff_id === s.id ? 'selected' : ''}>${esc(s.name)}${s.active ? '' : ' (inactive)'}${s.mobile ? ' · ' + esc(s.mobile) : ''}</option>`).join('')}`;
    el.innerHTML = `<div class="ap-bill-head"><a class="btn btn-sm btn-ghost" href="#/bills">← Mobile bills</a><h2>${esc(b.file_name)}</h2>${fin ? chip('finalized', 't-green') : chip('review', 't-amber')}<span class="spacer"></span><button class="btn btn-sm" data-b="csv">${icon('csv')}Employee-wise report</button><button class="btn btn-sm" data-b="pdf">${icon('pdf')}Original PDF</button>${!fin ? `<button class="btn btn-sm btn-primary" data-b="final">${icon('lock')}Finalize allocation</button>` : ''}</div>
      <div class="kpis ap-kpis ap-k8">
        ${kpi('t-slate', 'doc', 'PDF pages', U.int(b.pages), `${(b.page_results || []).filter(p => ['ok', 'reviewed'].includes(p.status)).length} read · ${badPages.length} to check`)}
        ${kpi('t-sky', 'phone', 'Mobile numbers', U.int(b.line_count), `${dmy(b.period_from)} – ${dmy(b.period_to)}`)}
        ${kpi('t-green', 'users', 'Employees matched', U.int(b.matched), 'numbers allocated to staff')}
        ${kpi('t-rose', 'alert', 'Unmatched numbers', U.int(b.unmatched), 'assign or mark company line')}
        ${kpi('t-indigo', 'receipt', 'Total of the bill', `<small>AED</small>${money(t.this_month)}`, `this month · total due ${money(t.total_due)}`)}
        ${kpi('t-teal', 'coins', 'Charges identified', `<small>AED</small>${money(b.lines_total)}`, `before VAT ${money(t.charges_ex_vat)} · VAT ${money(t.vat)}`)}
        ${kpi('t-green', 'wallet', 'Allocated to employees', `<small>AED</small>${money(b.allocated)}`, `company lines ${money(b.company)}`)}
        ${kpi(Number(b.unassigned) > 0.005 ? 't-amber' : 't-slate', 'alert', 'Requiring review', `<small>AED</small>${money(b.unassigned)}`, 'not allocated yet')}
      </div>
      <div class="notice ${recon ? '' : 'rose'} ap-mb">${icon(recon ? 'check' : 'alert')}<span>${recon ? `Reconciled: the ${b.line_count} numbers add up exactly to this month's charges (AED ${money(t.this_month)}) — VAT ${money(t.vat)}, non-taxable ${money(t.nontaxable)}. The previous balance of AED ${money(t.previous_remaining)} is the company's account with du, not employee charges.`
        : `Does not reconcile: ${diff ? `difference AED ${money(diff)} between the numbers and this month's charges; ` : ''}${bad.length ? bad.map(c => esc(c.label)).join('; ') : ''}${badPages.length ? ` · ${badPages.length} page(s) not read: ${badPages.map(p => 'p.' + p.page).join(', ')}` : ''}. Finalizing needs a written reason.`}</span></div>
      <div class="card"><div class="card-head"><h3>${icon('users')}Employee-wise mobile charges · ${dmy(b.period_from)} – ${dmy(b.period_to)}</h3><span class="spacer"></span>${['auto', 'manual', 'none', 'review', 'company'].map(k => chip(MATCH[k][0], MATCH[k][1] + ' plain')).join(' ')}</div><div class="card-body"><div class="ap-rv-wrap"><table class="ap-mini ap-billtab"><thead><tr>
        <th>Employee Unique ID</th><th>Employee</th><th>Mobile</th><th class="r">Subscription</th><th class="r">Usage</th><th class="r">Additional</th><th class="r">Discounts / adj.</th><th class="r">VAT</th><th class="r">Total</th><th>Status</th><th>Pages</th>${fin ? '<th class="r">Open</th>' : '<th>Assign</th>'}</tr></thead><tbody>
        ${b.lines.map(l => `<tr class="${l.staff_id ? 'ap-due' : ''}" data-line="${l.id}"><td class="mono small">${esc(l.emp_uid || '—')}</td><td>${l.staff_name ? `<b>${esc(l.staff_name)}</b>` : '<span class="muted">—</span>'}<span class="cell-sub">on bill: ${esc(l.bill_user)}</span></td>
          <td class="mono">${esc(l.service_no)}</td>
          <td class="r mono">${money(l.monthly)}</td><td class="r mono">${money(Number(l.national) + Number(l.international) + Number(l.roaming))}</td><td class="r mono">${money(Number(l.additional) + Number(l.commitment))}</td><td class="r mono">${money(Number(l.discounts) + Number(l.credits))}</td><td class="r mono">${money(l.vat)}</td><td class="r mono"><b>${money(l.total)}</b></td>
          <td class="ap-wrap">${chip(MATCH[l.match][0], MATCH[l.match][1])}${(l.warnings || []).length ? `<span class="cell-sub ap-warn" title="${esc(l.warnings.join(' · '))}">${l.warnings.length} note(s)</span>` : ''}<span class="cell-sub">${esc(l.match_note)}</span></td>
          <td class="small"><button class="btn btn-xs ghost" data-detail="${l.id}">p. ${l.pages.join(', ')}</button></td>
          ${fin ? `<td class="r mono">${l.staff_id ? money(lineDue(l)) : '—'}</td>` : `<td><select class="select input-sm" data-assign="${l.id}">${staffOpts(l)}</select></td>`}</tr>`).join('')}
        <tr class="ap-tot"><td colspan="3">Total · ${b.line_count} numbers</td><td class="r mono">${money(b.lines.reduce((a, l) => a + Number(l.monthly), 0))}</td><td class="r mono">${money(b.lines.reduce((a, l) => a + Number(l.national) + Number(l.international) + Number(l.roaming), 0))}</td><td class="r mono">${money(b.lines.reduce((a, l) => a + Number(l.additional) + Number(l.commitment), 0))}</td><td class="r mono">${money(b.lines.reduce((a, l) => a + Number(l.discounts) + Number(l.credits), 0))}</td><td class="r mono">${money(b.lines.reduce((a, l) => a + Number(l.vat), 0))}</td><td class="r mono"><b>${money(b.lines_total)}</b></td><td colspan="3">bill: <b class="mono">${money(t.this_month)}</b></td></tr></tbody></table></div></div></div>
      <div class="ap-grid2 ap-mt">
        <div class="card"><div class="card-head"><h3>${icon('check')}Checks</h3></div><div class="card-body"><ul class="ap-checklist">${(b.checks || []).map(c => `<li class="${c.ok ? 'ok' : 'bad'}">${c.ok ? icon('check') : icon('alert')}<span>${esc(c.label)}${c.value != null && c.expected != null ? ` <span class="mono muted">${money(c.value)} vs ${money(c.expected)}</span>` : ''}${c.detail ? ` <span class="muted">${esc(c.detail)}</span>` : ''}</span></li>`).join('')}</ul></div></div>
        <div class="card"><div class="card-head"><h3>${icon('doc')}Pages (${b.pages})</h3></div><div class="card-body"><div class="ap-pages">${(b.page_results || []).map(p => `<span class="ap-pg ${p.status}" title="${esc(`Page ${p.page}: ${p.kind}${p.service ? ' · ' + p.service : ''}${p.note ? ' · ' + p.note : ''}`)}" ${!['ok', 'reviewed'].includes(p.status) && !fin ? `data-pgrev="${p.page}"` : ''}>${p.page}</span>`).join('')}</div>
          <p class="small muted ap-mt">${Object.entries(PG).map(([k, v]) => `${chip(v[0], v[1] + ' plain')} ${(b.page_results || []).filter(p => p.status === k).length}`).join(' ')}</p>${badPages.length && !fin ? '<p class="small">Click a red / amber page to mark it as checked by hand.</p>' : ''}</div></div></div>
      <div class="card ap-mt"><div class="card-head"><h3>${icon('history')}History</h3></div><div class="card-body"><div class="ap-timeline">${(b.history || []).map(h => `<div><b>${esc(h.summary)}</b><small>${when(h.at)} · ${esc(h.username || '')}</small></div>`).join('')}</div></div></div>`;
    el.onchange = async e => {
      const s = e.target.closest('[data-assign]'); if (!s) return;
      try { await API.call('ap_bill_assign', { p_line: Number(s.dataset.assign), p_staff: /^\d+$/.test(s.value) ? Number(s.value) : null, p_company: s.value === 'company', p_note: '' }); Toast.ok('Allocation saved'); await App.loadBase(); Bills.review(el, parts); }
      catch (err) { Toast.err(err.message); Bills.review(el, parts); }
    };
    el.onclick = async e => {
      const d = e.target.closest('[data-detail]'); if (d) { const l = b.lines.find(x => String(x.id) === d.dataset.detail); return Bills.detail(l, b); }
      const pg = e.target.closest('[data-pgrev]'); if (pg) { const v = await ask(`Page ${pg.dataset.pgrev}`, '<p class="muted small">This page could not be read automatically. Open the original PDF, check the page and write what you checked (e.g. "terms & conditions only, no charges").</p><label class="field"><span>What you checked *</span><input class="input" name="note"></label>', 'Mark as reviewed'); if (!v) return;
        try { await API.call('ap_bill_page_review', { p_id: b.id, p_page: Number(pg.dataset.pgrev), p_note: v.note }); Toast.ok('Page marked as reviewed'); Bills.review(el, parts); } catch (err) { Toast.err(err.message); } return; }
      const a = e.target.closest('[data-b]'); if (!a) return;
      try {
        if (a.dataset.b === 'csv') {
          const cell = v => { const t = String(v == null ? '' : v); return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
          const head = ['Employee Unique ID', 'Employee', 'Mobile', 'Name on bill', 'Bill period', 'Subscription', 'Usage', 'Additional', 'Discounts / adjustments', 'Non-taxable', 'VAT', 'Total', 'Status', 'Paid', 'Waived', 'Remaining', 'Bill', 'Pages'];
          const rows = b.lines.map(l => [l.emp_uid || '', l.staff_name || (l.match === 'company' ? 'Company line' : ''), l.service_no, l.bill_user, `${dmy(b.period_from)} - ${dmy(b.period_to)}`,
            r2(l.monthly), r2(Number(l.national) + Number(l.international) + Number(l.roaming)), r2(Number(l.additional) + Number(l.commitment)), r2(Number(l.discounts) + Number(l.credits)),
            r2(l.nontaxable), r2(l.vat), r2(l.total), MATCH[l.match][0], r2(l.paid), r2(l.waived), l.staff_id ? lineDue(l) : '', b.bill_no, l.pages.join(' ')]);
          download('\ufeff' + [head, ...rows].map(r => r.map(cell).join(',')).join('\r\n'), `du_${b.bill_no}_employee_charges.csv`, 'text/csv;charset=utf-8');
          return;
        }
        if (a.dataset.b === 'pdf') { busy(a, true, ''); const r = await API.call('ap_bill_pdf', { p_id: b.id }); busy(a, false); const u = URL.createObjectURL(new Blob([fromB64(r.b64)], { type: 'application/pdf' })); window.open(u, '_blank'); return; }
        if (a.dataset.b === 'final') {
          let reason = '';
          if (!recon) { const v = await ask('Finalize although it does not reconcile?', `<div class="notice rose">${icon('alert')}<span>The allocation does not reconcile with the du bill. Explain why it is still right.</span></div><label class="field ap-mt"><span>Reason *</span><input class="input" name="reason"></label>`, 'Finalize'); if (!v) return; reason = v.reason; if (!reason) return Toast.warn('Write the reason.'); }
          else if (!(await Modal.confirm('Finalize this bill?', `${U.int(b.matched)} numbers are allocated to employees (AED ${money(b.allocated)}). After finalizing the allocation cannot change; you then record what each employee pays.`, 'Finalize'))) return;
          await API.call('ap_bill_finalize', { p_id: b.id, p_override_reason: reason }); Toast.ok('Bill finalized'); await App.loadBase(); return Bills.review(el, parts);
        }
      } catch (err) { busy(a, false); Toast.err(err.message); }
    };
  },
  detail(l, b) {
    const groups = { plan: 'Plan monthly fees', usage: 'Usage & one-time fees', nontaxable: 'Non-taxable items (no VAT)' };
    Modal.open({ title: `${esc(l.service_no)} · ${esc(l.staff_name || l.bill_user)}`, sub: `${esc(l.rate_plan)} · pages ${l.pages.join(', ')}`, size: 'wide',
      body: `<table class="ap-mini"><thead><tr><th>Charge (as on the bill)</th><th>Page</th><th class="r">AED</th></tr></thead><tbody>
        ${['plan', 'usage', 'nontaxable'].map(g => { const it = (l.detail || []).filter(x => x.group === g); return it.length ? `<tr class="ap-grp"><td colspan="3">${groups[g]}</td></tr>` + it.map(x => `<tr><td>${esc(x.label)}</td><td class="small">${x.page || ''}</td><td class="r mono">${money(x.amount)}</td></tr>`).join('') : ''; }).join('')}
        <tr class="ap-tot"><td colspan="2">Subtotal (before VAT) — same as the services table</td><td class="r mono">${money(l.subtotal)}</td></tr>
        <tr><td colspan="2">of which non-taxable</td><td class="r mono">${money(l.nontaxable)}</td></tr>
        <tr><td colspan="2">VAT 5% on ${money(Number(l.subtotal) - Number(l.nontaxable))}</td><td class="r mono">${money(l.vat)}</td></tr>
        <tr class="ap-tot"><td colspan="2">Total for this number</td><td class="r mono"><b>${money(l.total)}</b></td></tr></tbody></table>
        ${(l.warnings || []).length ? `<div class="notice amber ap-mt">${icon('info')}<span>${l.warnings.map(esc).join('<br>')}</span></div>` : ''}
        <p class="muted small ap-mt">Non-taxable items are not part of the "Plan" / "Usage" totals above — they are inside usage and only show which part carries no VAT.</p>`,
      foot: '<button class="btn" data-close>Close</button>' });
  },
  async history(el) {
    const list = await API.call('ap_bill_list');
    el.innerHTML = `<div class="card"><div class="card-body"><div id="bhTable"></div></div></div>`;
    const t = new DataTable($('#bhTable', el), { title: 'du bills', exportName: 'du_bills', rowKey: b => b.id, pageSize: 50, sort: { key: 'period_to', dir: 'desc' },
      columns: [{ key: 'period_to', label: 'Billing period', html: b => `<b>${dmy(b.period_from)} – ${dmy(b.period_to)}</b>`, get: b => b.period_to },
        { key: 'bill_no', label: 'Bill / account', html: b => `<span class="mono">${esc(b.bill_no)}</span><span class="cell-sub mono">${esc(b.account_no)}</span>` },
        { key: 'file_name', label: 'PDF', html: b => `${esc(b.file_name)}<span class="cell-sub">${U.int(b.pages)} pages · ${(b.file_size / 1048576).toFixed(2)} MB</span>` },
        { key: 'imported_at', label: 'Imported', html: b => `${when(b.imported_at)}<span class="cell-sub">${esc(b.imported_by || '')}</span>` },
        { key: 'total', label: 'Bill total', align: 'right', numeric: true, get: b => Number((b.totals || {}).this_month || 0), html: b => `<span class="mono">${money((b.totals || {}).this_month)}</span>` },
        { key: 'allocated', label: 'Allocated', align: 'right', numeric: true, html: b => `<span class="mono">${money(b.allocated)}</span><span class="cell-sub">${b.matched} of ${b.line_count} numbers</span>` },
        { key: 'status', label: 'Status', html: b => b.status === 'finalized' ? chip('finalized', 't-green') + `<span class="cell-sub">${when(b.finalized_at)}</span>` : chip('review', 't-amber') }],
      onRowClick: b => { location.hash = '#/bill/' + b.id; }, emptyText: 'No bill imported yet.' });
    t.setRows(list);
  }
};

/* =============================== employee mobile bill payments =============================== */
const PST = { pending: ['Pending', 't-rose'], partial: ['Partially paid', 't-amber'], paid: ['Paid', 't-green'], waived: ['Waived / adjusted', 't-slate'] };
const BillPay = {
  f: 'open',
  async render(el) {
    const d = await API.call('ap_bill_payments');
    const st = l => { const done = r2(Number(l.paid) + Number(l.waived)); if (l.bill_status !== 'finalized') return null; if (done >= Number(l.total) - 0.005) return Number(l.waived) > 0 && Number(l.paid) < 0.005 ? 'waived' : 'paid'; return done > 0.005 ? 'partial' : 'pending'; };
    const L = d.lines.map(l => Object.assign(l, { pst: st(l), due: r2(Number(l.total) - Number(l.paid) - Number(l.waived)) }));
    const F = { open: ['Open', l => l.pst === 'pending' || l.pst === 'partial'], paid: ['Settled', l => l.pst === 'paid' || l.pst === 'waived'], review: ['Bill under review', l => !l.pst], all: ['All', () => true] };
    el.innerHTML = `<div class="notice ap-mb">${icon('info')}<span>What employees pay back for the charges on their own number. This is separate from paying du (the company's bill).</span></div>
      <div class="filter-chips ap-mb">${Object.entries(F).map(([k, [lbl, fn]]) => `<button class="fchip ${BillPay.f === k ? 'active' : ''}" data-bf="${k}">${lbl}<i>${U.int(L.filter(fn).length)}</i></button>`).join('')}<span class="spacer"></span><span class="small">Open: <b class="mono">AED ${money(L.filter(F.open[1]).reduce((a, l) => a + l.due, 0))}</b></span></div>
      <div class="card"><div class="card-body"><div id="bpTable"></div></div></div>
      <div class="card ap-mt"><div class="card-head"><h3>${icon('history')}Payment history</h3></div><div class="card-body"><table class="ap-mini"><thead><tr><th>Date</th><th>Employee</th><th>Number · bill</th><th>Kind</th><th class="r">Amount</th><th>Reference</th><th>Recorded</th><th></th></tr></thead><tbody>
        ${d.payments.map(p => `<tr class="${p.status === 'reversed' ? 'ap-void' : ''}"><td class="mono">${dmy(p.paid_at)}</td><td>${esc(p.name || '')}</td><td class="small mono">${esc(p.service_no)} · ${esc(p.bill_no)}</td><td>${p.kind === 'waiver' ? chip('waiver', 't-slate') : chip('payment', 't-green')}${p.status === 'reversed' ? chip('reversed', 't-rose') : ''}</td><td class="r mono">${money(p.amount)}</td><td class="small">${esc(p.reference)}${p.note ? '<br><span class="muted">' + esc(p.note) + '</span>' : ''}${p.reverse_reason ? '<br><span class="ap-bad">' + esc(p.reverse_reason) + '</span>' : ''}</td><td class="small">${esc(p.created_by || '')}<br>${when(p.created_at)}</td><td>${p.status === 'posted' ? `<button class="btn btn-xs ghost" data-rev="${p.id}">Reverse</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="8" class="muted">No payments yet.</td></tr>'}</tbody></table></div></div>`;
    const t = new DataTable($('#bpTable', el), { title: 'Employee mobile bill payments', exportName: 'mobile_bill_recovery', rowKey: l => l.id, pageSize: 100, search: true, canExport: true, sort: { key: 'period_to', dir: 'desc' },
      columns: [{ key: 'emp_uid', label: 'Employee Unique ID', html: l => `<span class="mono small">${esc(l.emp_uid)}</span>` },
        { key: 'staff_name', label: 'Employee', html: l => `<b>${esc(l.staff_name)}</b>` },
        { key: 'service_no', label: 'Mobile', html: l => `<span class="mono">${esc(l.service_no)}</span>` },
        { key: 'period_to', label: 'Bill period', html: l => `${dmy(l.period_from)} – ${dmy(l.period_to)}<span class="cell-sub mono">bill ${esc(l.bill_no)}</span>`, get: l => l.period_to },
        { key: 'total', label: 'Amount', align: 'right', numeric: true, sum: true, get: l => Number(l.total), html: l => `<span class="mono">${money(l.total)}</span>` },
        { key: 'paid', label: 'Paid', align: 'right', numeric: true, sum: true, get: l => Number(l.paid), html: l => `<span class="mono">${money(l.paid)}</span>${Number(l.waived) ? `<span class="cell-sub">waived ${money(l.waived)}</span>` : ''}` },
        { key: 'due', label: 'Remaining', align: 'right', numeric: true, sum: true, html: l => l.due > 0.005 ? `<b class="mono ap-bad">${money(l.due)}</b>` : `<span class="mono muted">0.00</span>` },
        { key: 'pst', label: 'Status', get: l => l.pst ? PST[l.pst][0] : 'Bill under review', html: l => l.pst ? chip(PST[l.pst][0], PST[l.pst][1]) : chip('bill under review', 't-slate plain') },
        { key: 'act', label: '', html: l => l.pst && l.due > 0.005 ? `<button class="btn btn-xs btn-primary" data-pay="${l.id}">Record</button>` : '' }],
      emptyText: 'Nothing here.' });
    t.setRows(L.filter(F[BillPay.f][1]));
    el.onclick = async e => {
      const f = e.target.closest('[data-bf]'); if (f) { BillPay.f = f.dataset.bf; return BillPay.render(el); }
      const p = e.target.closest('[data-pay]');
      if (p) { const l = L.find(x => String(x.id) === p.dataset.pay);
        const v = await ask(`Record · ${esc(l.staff_name)}`, `<p class="muted small">${esc(l.service_no)} · bill ${dmy(l.period_from)} – ${dmy(l.period_to)} · AED ${money(l.total)} · remaining <b>${money(l.due)}</b></p><div class="form-grid ap-form">
          <label class="field"><span>Kind</span><select class="select" name="kind"><option value="payment">Payment (employee paid)</option><option value="waiver">Waived / adjusted</option></select></label>
          ${field('amount', 'Amount (AED) *', l.due.toFixed(2), { type: 'number', mono: true, attrs: 'step="0.01" min="0.01"' })}${field('paid_at', 'Date', todayISO(), { type: 'date' })}
          ${field('reference', 'Reference', '', { ph: 'receipt / salary deduction' })}${field('note', 'Notes', '', { cls: 'span2' })}</div>`, 'Record');
        if (!v) return;
        try { await API.call('ap_bill_pay', { p_line: l.id, p_data: v }); Toast.ok('Recorded'); await App.loadBase(); BillPay.render(el); } catch (err) { Toast.err('Not recorded', err.message); }
        return; }
      const r = e.target.closest('[data-rev]');
      if (r) { const v = await ask('Reverse payment', '<label class="field"><span>Reason *</span><input class="input" name="reason"></label>', 'Reverse'); if (!v) return;
        try { await API.call('ap_bill_pay_reverse', { p_payment: Number(r.dataset.rev), p_reason: v.reason }); Toast.ok('Reversed'); await App.loadBase(); BillPay.render(el); } catch (err) { Toast.err(err.message); } }
    };
  }
};

/* =============================== settings =============================== */
const Settings = {
  async render(el) {
    const s = S.settings = await API.call('ap_settings_get');
    const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    el.innerHTML = `<div class="card"><div class="card-head"><h3>${icon('gear')}Attendance</h3></div><div class="card-body"><div class="form-grid ap-form">
        ${field('office_name', 'Office', s.office_name, { cls: 'span2' })}
        ${field('office_lat', 'Office latitude', s.office_lat, { type: 'number', mono: true, attrs: 'step="0.000001"' })}${field('office_lng', 'Office longitude', s.office_lng, { type: 'number', mono: true, attrs: 'step="0.000001"' })}
        ${field('radius_m', 'Allowed radius (m)', s.radius_m, { type: 'number', attrs: 'min="50" max="100" step="1"', hint: 'Between 50 and 100 m (default 75)' })}
        ${field('max_accuracy_m', 'Required GPS accuracy (±m)', s.max_accuracy_m, { type: 'number', attrs: 'min="10" max="150"', hint: 'Readings less accurate than this are refused' })}
        ${field('max_position_age_s', 'Maximum age of the reading (s)', s.max_position_age_s, { type: 'number', attrs: 'min="15" max="600"' })}
        ${field('work_start', 'Working hours start', s.work_start, { type: 'time' })}${field('work_end', 'Working hours end', s.work_end, { type: 'time' })}
        ${field('late_grace_min', 'Late after (minutes of grace)', s.late_grace_min || 0, { type: 'number', attrs: 'min="0" max="120"' })}
        <div class="field span2"><span>Working days</span><div class="ap-days">${DAYS.map((d, i) => `<label class="ap-chk"><input type="checkbox" data-wd="${i + 1}" ${(s.work_days || []).map(Number).includes(i + 1) ? 'checked' : ''}>${d}</label>`).join('')}</div><small>Days counted as absent when nobody checks in.</small></div>
      </div><p class="muted small ap-mt">Map check: <a href="https://www.google.com/maps?q=${s.office_lat},${s.office_lng}" target="_blank" rel="noopener">open the office coordinates</a>.</p></div></div>
      <div class="card ap-mt"><div class="card-head"><h3>${icon('xls')}WPS / SIF file</h3></div><div class="card-body"><div class="form-grid ap-form">
        ${field('mol_company_no', 'MOL Company Number', s.mol_company_no, { mono: true, ph: 'DMCC000126805' })}${field('employer_routing_code', 'Employer Routing Bank Code', s.employer_routing_code, { mono: true, ph: '9 digits' })}${field('currency', 'Payment currency', s.currency || 'AED', { mono: true })}</div></div></div>
      <div class="card ap-mt"><div class="card-head"><h3>${icon('receipt')}du bill reading</h3></div><div class="card-body"><div class="form-grid ap-form">
        ${field('du_nontaxable_codes', 'Non-taxable item codes', (s.du_nontaxable_codes || []).join(', '), { mono: true, cls: 'span2', hint: 'Short codes whose amounts carry no VAT (third-party parking: 1003, 5156, 9911 — they add up exactly to the non-taxable amount of the October 2026 bill). The import checks that they match the bill.' })}</div></div></div>
      <div class="btn-group ap-mt"><button class="btn btn-primary" id="stSaveSet">${icon('check')}Save settings</button></div>
      <div class="card ap-mt"><div class="card-head"><h3>${icon('shield')}How the location check works</h3></div><div class="card-body small ap-howto">
        <p>The phone's browser reports its GPS position and how accurate it is. The <b>database</b> (not the phone) checks the distance to the office, the accuracy (±${esc(s.max_accuracy_m)} m or better) and how old the reading is, and uses its own clock for the time. Refused attempts are kept with the reason.</p>
        <p><b>Limits of browser location:</b> a phone with developer tools or a "fake GPS" app can report a false position — no web page can fully prevent that. Protection here: only approved phones (a random device key, approved by you), fresh high-accuracy readings, server time, a log of every attempt with coordinates and accuracy, and a rate limit. Look at the refused-attempts list and unusual distances in the monthly sheet.</p></div></div>
      <div class="card ap-mt"><div class="card-head"><h3>${icon('history')}Activity log</h3></div><div class="card-body"><div id="logTable"></div></div></div>`;
    $('#stSaveSet', el).onclick = async e => {
      const btn = e.target.closest('button'), v = vals(el);
      v.work_days = $$('[data-wd]', el).filter(x => x.checked).map(x => Number(x.dataset.wd));
      v.du_nontaxable_codes = String(v.du_nontaxable_codes || '').split(/[\s,;]+/).filter(Boolean);
      ['office_lat', 'office_lng', 'radius_m', 'max_accuracy_m', 'max_position_age_s', 'late_grace_min'].forEach(k => { v[k] = Number(v[k]); });
      busy(btn, true, 'Saving…');
      try { S.settings = await API.call('ap_settings_save', { p_data: v }); Toast.ok('Settings saved'); } catch (err) { Toast.err('Not saved', err.message); } finally { busy(btn, false); }
    };
    const log = await API.call('ap_audit', { p_limit: 500 });
    const t = new DataTable($('#logTable', el), { title: 'Activity', exportName: 'attendance_payroll_log', rowKey: a => a.id, pageSize: 50, search: true, sort: { key: 'at', dir: 'desc' },
      columns: [{ key: 'at', label: 'When', html: a => when(a.at) }, { key: 'username', label: 'User', html: a => esc(a.username || 'system / phone') }, { key: 'entity', label: 'What' }, { key: 'summary', label: 'Change', html: a => esc(a.summary) }], emptyText: 'Nothing yet.' });
    t.setRows(log);
  }
};

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => App.boot()); else App.boot();
})();
