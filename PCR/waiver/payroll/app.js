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
const { API, U, $, $$, icon, Toast, Modal, DataTable, Theme, Shell, ROOT, Skel, Files, Libs } = window.PCR;
const PCR = window.PCR;
PCR.Time12.start();   // v131: AM / PM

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
const field = (name, label, val, o = {}) => `<label class="field ${o.cls || ''}"><span>${PCRAed.mark(label)}${o.req ? ' <i class="req">*</i>' : ''}</span>${o.select ? `<select class="select" name="${name}">${o.select}</select>` : `<input class="input ${o.mono ? 'mono' : ''}" name="${name}" type="${o.type || 'text'}" value="${esc(val == null ? '' : val)}" ${o.attrs || ''} ${o.ph ? `placeholder="${esc(o.ph)}"` : ''}>`}${o.hint ? `<small>${o.hint}</small>` : ''}</label>`;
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
const busy = (btn, on, txt) => { if (!btn) return; if (on) { btn._h = btn.innerHTML; btn.disabled = true; btn.innerHTML = PCRAed.mark(`<span class="ap-spin"></span>${txt || 'Working…'}`); } else { btn.disabled = false; if (btn._h) btn.innerHTML = PCRAed.mark(btn._h); } };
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
  calendar: ['Year Calendar', 'Public holidays, Eid, National Day and other days off, marked in advance for the whole year'],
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
      document.body.innerHTML = PCRAed.mark(`<div class="ap-denied"><div class="card empty-state"><h3>Administrators only</h3><p>Attendance &amp; Payroll holds salary, bank and attendance information. Only an administrator can open it.</p><a class="btn btn-primary" href="${ROOT}">Back to Home</a></div></div>`);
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
    const fn = { dashboard: Dash.render, staff: Staff.render, qr: QR.render, devices: Devices.render, attendance: Att.render, calendar: Cal.render, payroll: Pay.render, 'payroll-history': Pay.history,
      bills: Bills.render, bill: Bills.review, 'bill-history': Bills.history, 'bill-payments': BillPay.render, settings: Settings.render }[v];
    Promise.resolve(fn.call(null, el, parts.slice(1))).catch(e => { el.innerHTML = PCRAed.mark(`<div class="card empty-state"><h3>Could not load</h3><p>${esc(e.message)}</p></div>`); });
    $('.views').scrollTop = 0; window.scrollTo(0, 0);
  }
};

/* =============================== dashboard =============================== */
const Dash = {
  day: null,          // the day shown in the "Today" card (null = today); ‹ › and the date jump to any earlier day
  fromToday(d) {
    return { date: d.today, today: d.today, workday: d.workday, holiday: d.holiday, rows: d.today_rows || [], others: (d.absent_names || []).map(n => ({ name: n, status: 'not_yet' })), present: d.present, checked_out: d.checked_out, fromDash: true };
  },
  dayCard(x) {
    const isToday = x.date === x.today, dow = new Date(x.date + 'T00:00:00').getDay(), wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dow];
    const off = !x.workday, lateOf = r => r.late_h != null ? r.late_h : Att.lateH(hhmm(String(r.in_at || '').replace(' ', 'T')), x.date);
    const st = o => o.status === 'leave' ? chip((o.leave && o.leave.short) || 'Leave', 't-violet plain') : o.status === 'off' ? chip('Day off', 't-slate plain') : o.status === 'not_yet' ? '' : chip('Absent', 't-rose plain');
    const away = (x.others || []).filter(o => o.status !== 'off');
    return `<div class="card-head ap-dayhead">
        <div class="ap-daynav">
          <button type="button" class="icon-btn ghost" data-day-step="-1" title="Previous day (←)" aria-label="Previous day">${icon('chevron')}</button>
          <h3>${icon('clock')}${isToday ? 'Today' : `${wd} ${dmy(x.date)}`}</h3>
          <button type="button" class="icon-btn ghost" data-day-step="1" title="Next day (→)" aria-label="Next day" ${isToday ? 'disabled' : ''}>${icon('chevron')}</button>
        </div>
        <input type="date" class="input input-sm ap-daypick" id="dashDate" value="${x.date}" max="${x.today}" title="Jump to a date">
        ${isToday ? '' : `<button type="button" class="btn btn-xs" data-day-today>Today</button>`}
        <span class="spacer"></span><a class="btn btn-xs btn-ghost" href="#/attendance" data-month-sheet="${x.date.slice(0, 7)}">Month sheet</a></div>
      <div class="card-body">
        ${off ? `<p class="ap-dayoff">${icon('calendar')}${x.holiday ? `Day off: <b>${esc(x.holiday)}</b>` : `<b>${wd}</b> — weekly day off`}${x.rows.length ? ' · worked:' : ''}</p>` : ''}
        ${x.rows.length ? `<table class="ap-mini"><thead><tr><th>Employee</th><th>Check in</th><th>Check out</th>${x.fromDash ? '' : '<th class="r">Hours</th>'}</tr></thead><tbody>${x.rows.map(r => {
            const lh = off ? 0 : lateOf(r);
            return `<tr><td>${esc(r.name)}</td><td class="mono">${hm(r.in_at)}${lh ? ` <span class="ap-b late" title="Late ${lh} h">${lh}h</span>` : ''}</td><td class="mono">${r.out_at ? hm(r.out_at) : '—'}</td>${x.fromDash ? '' : `<td class="r mono">${r.hours != null ? Number(r.hours).toFixed(1) : '—'}</td>`}</tr>`; }).join('')}</tbody></table>`
          : `<p class="muted ap-dayempty">${off ? 'Nobody checked in.' : 'No check-ins on this day.'}</p>`}
        ${away.length ? `<p class="small muted ap-mt">${isToday ? 'Not checked in' : 'Not present'}: ${away.map(o => `${esc(o.name)}${st(o) ? ' ' + st(o) : ''}`).join(', ')}</p>` : ''}
      </div>`;
  },
  async goDay(date) {
    const box = $('#dashDay'); if (!box || !date) return;
    const today = (S.dash && S.dash.today) || todayISO();
    if (date > today) date = today;
    box.classList.add('ap-loading');
    try {
      const x = date === today && S.dash ? Dash.fromToday(S.dash) : await API.call('ap_day', { p_date: date });
      Dash.day = date === today ? null : x;
      if ($('#dashDay') === box) box.innerHTML = PCRAed.mark(Dash.dayCard(x));
    } catch (e) { Toast.err('Could not load that day', e.message); }
    finally { box.classList.remove('ap-loading'); }
  },
  bindDay(el) {
    el.addEventListener('click', e => {
      const st = e.target.closest('[data-day-step]');
      if (st) { const cur = (Dash.day && Dash.day.date) || S.dash.today, d = new Date(cur + 'T12:00:00'); d.setDate(d.getDate() + Number(st.dataset.dayStep)); return Dash.goDay(d.toISOString().slice(0, 10)); }
      if (e.target.closest('[data-day-today]')) return Dash.goDay(S.dash.today);
      const ms = e.target.closest('[data-month-sheet]'); if (ms) { e.preventDefault(); Att.month = ms.dataset.monthSheet; location.hash = '#/attendance'; }
    });
    el.addEventListener('change', e => { if (e.target.id === 'dashDate' && /^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) Dash.goDay(e.target.value); });
    el.addEventListener('keydown', e => {
      if (!e.target.closest('#dashDay') || e.target.id === 'dashDate') return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { const b = $(`#dashDay [data-day-step="${e.key === 'ArrowLeft' ? -1 : 1}"]`); if (b && !b.disabled) { e.preventDefault(); b.click(); } }
    });
  },
  async render(el) {
    if (!el._dayBound) { el._dayBound = true; Dash.bindDay(el); }
    if (!S.dash) el.innerHTML = PCRAed.mark(Skel ? Skel.panel(4) : '');
    const d = S.dash = await API.call('ap_dashboard'); App.badges();
    const b = d.bill, m = d.month || {};
    el.innerHTML = PCRAed.mark(`
      ${(() => { const v = S.staff.filter(x => x.active && visaDays(x.visa_expiry) != null && visaDays(x.visa_expiry) <= 30); return v.length ? `<div class="notice ${v.some(x => visaDays(x.visa_expiry) < 0) ? 'rose' : 'amber'} ap-mb">${icon('idcard')}<span><b>Visa:</b> ${v.map(x => `${esc(x.name)} (${visaDays(x.visa_expiry) < 0 ? 'expired ' + dmy(x.visa_expiry) : 'expires ' + dmy(x.visa_expiry)})`).join(', ')} — <a href="#/staff">Staff Management</a></span></div>` : ''; })()}
      ${!d.qr_active ? `<div class="notice amber ap-mb">${icon('alert')}<span>No active attendance QR code yet — <a href="#/qr"><b>create and print it</b></a>.</span></div>` : ''}
      <div class="kpis ap-kpis">
        ${kpi('t-teal', 'users', 'Total staff', U.int(d.staff), 'active employees', '#/staff')}
        ${kpi('t-green', 'check', 'Present today', U.int(d.present), `${U.int(d.checked_out)} checked out · ${dmy(d.today)}`, '#/attendance')}
        ${kpi('t-rose', 'alert', 'Absent today', d.workday ? U.int(d.absent) : '—', d.workday ? 'not checked in yet' : d.holiday ? 'day off: ' + esc(d.holiday) : 'weekly day off', '#/attendance')}
        ${kpi('t-amber', 'phone', 'Pending device approvals', U.int(d.pending_devices), 'registration requests', '#/devices')}
      </div>
      <div class="kpis ap-kpis">
        ${kpi('t-indigo', 'wallet', 'Payroll this month', d.payroll ? `<small>${PCRAed.SYM}</small>${money(d.payroll.total)}` : '—', d.payroll ? `${d.payroll.status} · ${U.plural(d.payroll.count, 'employee')}` : `not prepared · salaries ${PCRAed.amt(money(d.salary_total))}`, '#/payroll')}
        ${kpi('t-sky', 'receipt', 'Latest du bill', b ? `<small>${PCRAed.SYM}</small>${money(b.totals && b.totals.this_month)}` : '—', b ? `${dmy(b.period_from)} – ${dmy(b.period_to)} · ${b.status}` : 'no bill imported', b ? '#/bill/' + b.id : '#/bills')}
        ${kpi('t-violet', 'cash', 'Pending mobile payments', U.int(d.pending_pay), `employees · ${PCRAed.amt(money(d.pending_amount))} open`, '#/bill-payments')}
        ${kpi('t-orange', 'alert', 'Unmatched numbers', U.int(d.unmatched), 'on bills under review', b ? '#/bill/' + b.id : '#/bills')}
      </div>
      ${m.out_pending ? `<a class="ap-alertbar" href="#/attendance">${icon('alert')}<b>${m.out_pending} check-out${m.out_pending === 1 ? '' : 's'} outside the office</b> this month ${m.out_pending === 1 ? 'is' : 'are'} waiting for your approval — open the attendance sheet</a>` : ''}
      <div class="ap-grid2">
        <div class="card ap-daycard" id="dashDay">${Dash.dayCard(Dash.day && Dash.day.date !== d.today ? Dash.day : Dash.fromToday(d))}</div>
        <div class="card"><div class="card-head"><h3>${icon('calendar')}${monLabel(d.today.slice(0, 7))}</h3><span class="spacer"></span><small class="muted">${U.int(m.present || 0)} present · ${U.int(m.late || 0)} late${m.late_hours ? ' (' + m.late_hours + ' h)' : ''} · ${U.int(m.incomplete || 0)} incomplete · ${U.int(m.absent || 0)} absent</small></div>
          <div class="card-body">${(d.month_staff || []).length ? `<table class="ap-mini"><thead><tr><th>Employee</th><th class="r">Present</th><th class="r">Late (h)</th><th class="r">Incomplete</th><th class="r">Absent</th><th class="r">Hours</th></tr></thead><tbody>${d.month_staff.map(r => `<tr><td>${esc(r.name)}</td><td class="r">${r.present}</td><td class="r">${r.late ? `${r.late} (${r.late_hours}h)` : ''}</td><td class="r">${r.incomplete || ''}</td><td class="r">${r.absent || ''}</td><td class="r mono">${Number(r.hours || 0).toFixed(1)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">Add your employees in Staff Management.</p>'}</div></div>
      </div>`);
  }
};

/* =============================== staff =============================== */
const Staff = {
  f: 'active',
  render(el) {
    const L = S.staff, F = { active: ['Active', s => s.active], inactive: ['Inactive', s => !s.active], all: ['All', () => true], nosal: ['No salary', s => s.active && !s.salary], nomob: ['No mobile', s => s.active && !s.mobile_key], visa: ['Visa expiring', s => s.active && visaDays(s.visa_expiry) != null && visaDays(s.visa_expiry) <= 30], novisa: ['No visa date', s => s.active && !s.visa_expiry] };
    el.innerHTML = PCRAed.mark(`<div class="filter-chips ap-mb">${Object.entries(F).map(([k, [l, fn]]) => `<button class="fchip ${Staff.f === k ? 'active' : ''}" data-sf="${k}">${l}<i>${U.int(L.filter(fn).length)}</i></button>`).join('')}</div><div id="stTable"></div>`);
    const t = new DataTable($('#stTable', el), {
      title: 'Staff', exportName: 'staff', rowKey: s => s.id, sort: { key: 'name', dir: 'asc' }, pageSize: 50, psKey: 'ap_ps', search: true, canExport: true,
      columns: [
        { key: 'emp_uid', label: 'Employee Unique ID', html: s => `<b class="mono">${esc(s.emp_uid)}</b><span class="cell-sub">${esc(s.record_type)}</span>` },
        { key: 'name', label: 'Employee', html: s => `<b>${esc(s.name)}</b><span class="cell-sub">${esc([s.designation, s.department].filter(Boolean).join(' · ') || '—')}</span>` },
        { key: 'mobile', label: 'Mobile', html: s => s.mobile ? `<span class="mono">${esc(s.mobile)}</span>` : chip('no mobile', 't-amber plain') },
        { key: 'account', label: 'Account with agent', get: s => s.account, html: s => `<span class="mono">${esc(maskAcc(s.account))}</span><span class="cell-sub">${s.account_kind === 'iban' ? 'IBAN' : 'agent account'} · routing <span class="mono">${esc(s.routing_code)}</span></span>` },
        { key: 'salary', label: 'Total salary', align: 'right', numeric: true, get: s => s.salary ? Number(s.salary.total) : 0, html: s => s.salary ? `<b>AED ${money(s.salary.total)}</b><span class="cell-sub">from ${dmy(s.salary.effective_from)}</span>` : chip('not set', 't-amber plain') },
        { key: 'joining_date', label: 'Joined', html: s => dmy(s.joining_date), get: s => s.joining_date || '' },
        { key: 'visa_expiry', label: 'Visa expiry', get: s => s.visa_expiry || '9999', html: s => visaCell(s.visa_expiry), exp: s => s.visa_expiry ? dmy(s.visa_expiry) : '' },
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
        const foot = () => { $('#stSave', m).hidden = !['details', 'salary'].includes(tab); $('#stSave', m).innerHTML = PCRAed.mark(`${icon('check')}${tab === 'salary' ? 'Save new salary structure' : id ? 'Save' : 'Create employee'}`); };
        foot();
        bindM(m, 'click', async e => {
          const tb = e.target.closest('[data-tab]'); if (tb) { tab = tb.dataset.tab; $$('.ap-tabs button', m).forEach(b => b.classList.toggle('on', b === tb)); $('#stBody', m).innerHTML = PCRAed.mark(Staff.tab(s, tab)); foot(); return; }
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
        ${field('visa_expiry', 'Visa expiry date', s.visa_expiry, { type: 'date', hint: s.visa_expiry && visaDays(s.visa_expiry) <= 30 ? (visaDays(s.visa_expiry) < 0 ? '<b class="ap-bad">Expired</b>' : `<b class="ap-warn">Expires in ${visaDays(s.visa_expiry)} days</b>`) : 'Shown in red when expired, amber 30 days before' })}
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
          <div class="ap-saltot">Total salary <b>${PCRAed.SYM} <span id="salTot">${money(cur.total || 0)}</span></b></div></div>
        <div><h4>History</h4>${next ? `<div class="notice ap-mb">${icon('info')}<span>A new structure starts on <b>${dmy(next.effective_from)}</b> (${PCRAed.amt(money(next.total))}).</span></div>` : ''}
          <table class="ap-mini"><thead><tr><th>From</th>${COMP.map(([, l]) => `<th class="r">${esc(l.replace(' Allowance', '').replace('Income Fixed Component', 'Fixed').replace('Leave Encashment', 'Leave enc.'))}</th>`).join('')}<th class="r">Total</th><th>By</th></tr></thead>
          <tbody>${(s.salaries || []).map(x => `<tr class="${cur.id === x.id ? 'ap-cur' : ''}"><td class="mono">${dmy(x.effective_from)}</td>${COMP.map(([k]) => `<td class="r mono">${Number(x[k]) ? money(x[k]) : '<span class="muted">0</span>'}</td>`).join('')}<td class="r mono"><b>${money(x.total)}</b></td><td class="small muted">${esc(x.created_by || '')} ${dmy(x.created_at)}${x.note ? '<br>' + esc(x.note) : ''}</td></tr>`).join('') || `<tr><td colspan="11" class="muted">No salary structure yet.</td></tr>`}</tbody></table></div></div>`;
    }
    if (tab === 'devices') return (s.device_list || []).length ? `<table class="ap-mini"><thead><tr><th>Device</th><th>Approved</th><th>Last used</th><th>Status</th><th></th></tr></thead><tbody>${s.device_list.map(d => `<tr><td>${esc(devName(d.info))}<span class="cell-sub mono">${esc(d.id)}</span></td><td>${when(d.approved_at)}<span class="cell-sub">${esc(d.approved_by || '')}</span></td><td>${d.last_seen_at ? when(d.last_seen_at) : '—'}</td><td>${d.status === 'active' ? chip('active', 't-green') : chip('revoked', 't-slate') + `<span class="cell-sub">${esc(d.revoke_reason || '')}</span>`}</td><td>${d.status === 'active' ? `<button class="btn btn-xs ghost" data-revoke="${d.id}">Revoke</button>` : ''}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No attendance device yet. The employee scans the office QR code once; approve the request in Device Requests.</p>';
    return `<div class="ap-timeline">${(s.history || []).map(h => `<div><b>${esc(h.summary)}</b><small>${when(h.at)} · ${esc(h.username || 'system')}</small></div>`).join('') || '<p class="muted">No history yet.</p>'}</div>`;
  }
};
// visa: expired / expiring within 30 days
const visaDays = d => { if (!d) return null; const t = new Date(todayISO() + 'T00:00:00'), v = new Date(String(d).slice(0, 10) + 'T00:00:00'); return Math.round((v - t) / 86400000); };
const visaCell = d => { const n = visaDays(d); if (n == null) return '<span class="muted">—</span>';
  return `<span class="mono">${dmy(d)}</span>${n < 0 ? `<span class="cell-sub ap-bad">expired ${-n} day${n === -1 ? '' : 's'} ago</span>` : n <= 30 ? `<span class="cell-sub ap-warn">expires in ${n} day${n === 1 ? '' : 's'}</span>` : ''}`; };
const devName = i => { i = i || {}; const ua = i.ua || i.ua_server || ''; const os = /iPhone|iPad/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : 'Device';
  const br = /CriOS|Chrome/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : /Firefox/.test(ua) ? 'Firefox' : ''; return `${os}${br ? ' · ' + br : ''}${i.screen ? ' · ' + i.screen : ''}`; };

/* =============================== QR code =============================== */
const QR = {
  async render(el) {
    const list = S.qr = await API.call('ap_qr_list'), cur = list.find(q => q.active);
    el.innerHTML = PCRAed.mark(`<div class="ap-grid2">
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
      <div class="card ap-mt"><div class="card-head"><h3>${icon('history')}All QR codes</h3></div><div class="card-body"><table class="ap-mini"><thead><tr><th>#</th><th>Label</th><th>Created</th><th>Status</th><th></th></tr></thead><tbody>${list.map(q => `<tr><td class="mono">${q.id}</td><td>${esc(q.label)}</td><td>${when(q.created_at)} · ${esc(q.created_by || '')}</td><td>${q.active ? chip('active', 't-green') : chip('deactivated', 't-slate') + `<span class="cell-sub">${q.deactivated_at ? when(q.deactivated_at) : ''}</span>`}</td><td>${q.active ? '' : `<button class="btn btn-xs ghost" data-q="on" data-id="${q.id}">Activate again</button>`}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">None yet.</td></tr>'}</tbody></table></div></div>`);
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
    w.document.write(`<!DOCTYPE html><html><head><title>Attendance QR</title><style>${PCRAed.CSS}@page{size:A4;margin:16mm}body{font-family:Arial,sans-serif;text-align:center;color:#0f172a}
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
    el.innerHTML = PCRAed.mark(`
      <div class="card"><div class="card-head"><h3>${icon('phone')}Waiting for approval</h3><span class="spacer"></span>${chip(U.int(pend.length) + ' pending', pend.length ? 't-amber' : 't-slate plain')}</div>
        <div class="card-body">${pend.length ? `<table class="ap-mini ap-req"><thead><tr><th>Name entered</th><th>Device</th><th>Requested</th><th>Assign to employee</th><th></th></tr></thead><tbody>${pend.map(r => `<tr data-req="${r.id}">
          <td><b>${esc(r.name)}</b></td><td>${esc(devName(r.info))}<span class="cell-sub mono">id …${esc(r.token_tail)}</span>${r.same_device ? `<span class="cell-sub ap-warn">Same browser was approved before: ${r.same_device.map(x => esc(x.staff) + ' (' + x.status + ')').join(', ')}</span>` : ''}</td>
          <td>${when(r.created_at)}</td><td><select class="select input-sm" data-assign>${staffOpts(guess(r.name))}</select></td>
          <td class="nowrap"><button class="btn btn-xs btn-primary" data-dec="approve">${icon('check')}Approve</button> <button class="btn btn-xs ghost" data-dec="reject">Reject</button></td></tr>`).join('')}</tbody></table>`
          : '<p class="muted">No pending requests. When someone scans the office QR code on a new phone, their request appears here.</p>'}</div></div>
      <div class="card ap-mt"><div class="card-head"><h3>${icon('check')}Approved devices</h3><span class="spacer"></span><small class="muted">${U.int(act.length)} active</small></div><div class="card-body"><div id="devTable"></div></div></div>
      <div class="card ap-mt"><div class="card-head"><h3>${icon('history')}All requests</h3></div><div class="card-body"><table class="ap-mini"><thead><tr><th>Requested</th><th>Name entered</th><th>Device</th><th>Status</th><th>Decision</th></tr></thead><tbody>${d.requests.filter(r => r.status !== 'pending').slice(0, 100).map(r => `<tr><td>${when(r.created_at)}</td><td>${esc(r.name)}</td><td>${esc(devName(r.info))}</td><td>${r.status === 'approved' ? chip('approved', 't-green') : chip('rejected', 't-rose')}</td><td class="small">${r.staff_name ? '→ ' + esc(r.staff_name) + ' · ' : ''}${esc(r.decided_by || '')} ${r.decided_at ? when(r.decided_at) : ''}${r.note ? '<br><span class="muted">' + esc(r.note) + '</span>' : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">None yet.</td></tr>'}</tbody></table></div></div>`);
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

/* =============================== monthly attendance (v84: the month as a sheet) ===============================
   Rows = the days of the month, columns = employees, each with In / Out. Sundays (days not in work_days) and
   marked days off (public holiday, Eid…) are paid days off. Late: check-in after 09:15 = 1 h, after 10:15 = 2 h…;
   early: check-out before 18:30 = 1 h, before 17:30 = 2 h… (v131: the timing of each day comes from Office timings, see Hours below).
   Click a time → change it (with reason, kept in the log) · a date → day off · an employee → their month.
   Print / PDF / Excel of the same sheet, plus detailed reports (daily log, summary, days off, changes, refused). */
const ST_LABEL = { present: ['Present', 't-green'], missing_out: ['No check-out', 't-amber'], missing_in: ['No check-in', 't-amber'], in: ['Checked in', 't-sky'],
  absent: ['Absent', 't-rose'], not_yet: ['Not yet', 't-slate'], off: ['Paid off', 't-slate'], leave: ['On leave', 't-violet'] };
const CERT_TXT = { pending: 'certificate to be submitted', submitted: 'certificate submitted', verified: 'certificate checked' };
const certBadge = l => !l || !l.cert || l.cert === 'none' ? '' : `<i class="ap-b cert ${l.cert}" title="${esc(CERT_TXT[l.cert])}">${l.cert === 'pending' ? 'cert?' : 'cert ✓'}</i>`;
const OFF_KINDS = [['public_holiday', 'Public holiday'], ['national_day', 'National Day'], ['eid', 'Eid holiday'], ['government', 'Government-announced holiday'], ['company', 'Company day off'], ['other', 'Other']];
const offKind = k => k === 'weekly' ? 'Weekly off' : ((OFF_KINDS.find(x => x[0] === k) || [0, 'Day off'])[1]);
const WD = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const hhmm = s => s ? String(s).slice(11, 16) : '';
const minOf = t => { const m = /^(\d\d):(\d\d)/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; };
/* =============================== Monthly Attendance › Summary ===============================
   The month in one compact sheet like the company's Excel: a day × employee grid (Off / Worked / leave / Absent /
   late hours), then per employee the salary, day and hour rates, days paid, amount, late / early, fines, other
   deductions, phone bills, advances and the total to pay.
   Figures: the month's payroll when it is prepared (exactly what is paid); otherwise worked out with the same
   payroll rules (ap.pay_deductions) and marked "estimate". Fines / phone bills / advances are deductions added on
   the payroll line (named so); du bills of the month are shown for information.
   Select cells with the mouse (drag, Shift+click, Ctrl+A) → Ctrl+C copies them (paste into Excel); Sum / Average / Count below. */
const SUM_CAT = it => {
  if (it.key === 'late') return 'late'; if (it.key === 'early') return 'early';
  if (it.key === 'absent' || it.key === 'unpaid_leave') return 'absence';
  const l = String(it.label || '').toLowerCase();
  if (/^before joining/.test(l)) return 'absence';   // v119: joined during the month — days not employed yet, taken off the days paid
  if (/fine|traffic|salik|parking|penalt/.test(l)) return 'fines';
  if (/phone|mobile|\bdu\b|sim|bill/.test(l)) return 'phone';
  if (/advance|loan/.test(l)) return 'advance';
  return 'other';
};
const Sum = {
  month: null, el: null, G: null, P: null, mode: 'marks', sel: null,
  async render(el, parts) {
    Sum.el = el;
    if (parts && /^\d{4}-\d{2}$/.test(parts[1] || '')) Sum.month = parts[1];
    Sum.month = Sum.month || Att.month || monthISO();
    el.innerHTML = PCRAed.mark(`${Att.tabs('summary')}
      <div class="card ap-bar ap-attbar">
        <label class="field"><span>Month</span><input class="input input-sm" type="month" id="smMonth" value="${Sum.month}"></label>
        <div class="field"><span>Show in the days</span><div class="seg-sm" id="smMode"><button type="button" data-m="marks" class="${Sum.mode === 'marks' ? 'on' : ''}">Marks</button><button type="button" data-m="times" class="${Sum.mode === 'times' ? 'on' : ''}">Check-in times</button></div></div>
        <span class="spacer"></span>
        <div class="btn-group"><button class="btn btn-sm" data-s="copy" title="Copy the selected cells (Ctrl+C) — or the whole sheet when nothing is selected">${icon('copy')}Copy</button>
          <button class="btn btn-sm" data-s="png">${icon('download')}Image</button>
          <div class="ap-menu"><button class="btn btn-sm btn-primary" data-s="menu" aria-haspopup="menu">${icon('download')}Download ▾</button><div class="ap-menu-pop" id="smMenu" role="menu" hidden>
            <button data-s="xlsx" role="menuitem">${icon('xls')}<span><b>Excel</b><small>The full summary with colours, ready to print</small></span></button>
            <button data-s="pdf" role="menuitem">${icon('pdf')}<span><b>PDF</b><small>The full summary on one page, full names</small></span></button><hr>
            <button data-s="oldxlsx" role="menuitem">${icon('xls')}<span><b>Old Format Excel</b><small>The company’s Calculation sheet, with its formulas</small></span></button>
            <button data-s="oldpdf" role="menuitem">${icon('pdf')}<span><b>Old Format PDF</b><small>The same Calculation sheet as PDF</small></span></button></div></div></div>
      </div>
      <div id="smBody">${Skel ? Skel.panel(6) : ''}</div>`);
    $('#smMonth', el).onchange = e => { if (/^\d{4}-\d{2}$/.test(e.target.value)) { Sum.month = Att.month = e.target.value; history.replaceState(null, '', '#/attendance/summary/' + Sum.month); Sum.load(); } };
    $('#smMode', el).onclick = e => { const b = e.target.closest('[data-m]'); if (!b) return; Sum.mode = b.dataset.m; $$('#smMode button', el).forEach(x => x.classList.toggle('on', x === b)); Sum.draw(); };
    el.onclick = e => { const b = e.target.closest('[data-s]'), pop = $('#smMenu', el); if (b && b.dataset.s === 'menu') { pop.hidden = !pop.hidden; return; } if (pop) pop.hidden = true; if (b) Sum.action(b.dataset.s, b.closest('.ap-menu') ? $('[data-s=menu]', el) : b); };
    await Sum.load();
  },
  async load() {
    const box = $('#smBody', Sum.el); if (!box) return;
    box.innerHTML = PCRAed.mark(Skel ? Skel.panel(6) : '');
    try {
      const [G, P] = await Promise.all([API.call('ap_att_grid', { p_month: `${Sum.month}-01`, p_staff: null }), API.call('ap_month_pay', { p_month: `${Sum.month}-01` })]);
      Sum.G = G; Sum.P = P; Sum.build(); Sum.draw();
    } catch (e) { box.innerHTML = PCRAed.mark(`<div class="card empty-state"><h3>Could not load the summary</h3><p>${esc(e.message)}</p></div>`); }
  },
  // the sheet as data: rows of cells { t: text, v: number|null, cls } — used by screen, copy, Excel, PDF and image
  build() {
    const G = Sum.G, P = Sum.P;
    const pay = Object.fromEntries((P.staff || []).map(x => [x.staff_id, x]));
    const ids = [...new Set([...G.staff.map(x => x.id), ...(P.staff || []).map(x => x.staff_id)])];
    const people = ids.map(id => { const g = G.staff.find(x => x.id === id) || {}, p = pay[id] || {}; return { id, name: g.name || p.name || '', joining: g.joining_date || p.joining_date, pay: p, sum: g.summary || {} }; })
      .filter(x => x.name).sort((a, b) => a.name.localeCompare(b.name));
    // short column names like the Excel (first name; more when two are the same)
    const first = n => n.split(/\s+/)[0], cnt = {}; people.forEach(x => { cnt[first(x.name)] = (cnt[first(x.name)] || 0) + 1; });
    people.forEach(x => { const w = x.name.split(/\s+/); x.short = cnt[w[0]] > 1 && w[1] ? `${w[0]} ${w[1][0]}.` : w[0]; });
    const cell = {}; (G.rows || []).forEach(r => { (cell[r.staff_id] = cell[r.staff_id] || {})[r.date] = r; });
    const today = P.today || todayISO();
    const days = G.days.map(d => {
      const off = !!d.off_kind, label = d.off_kind === 'weekly' ? WD[d.dow] === 'Sun' ? 'Sunday' : `${WD[d.dow]} — weekly off` : d.off_kind ? (d.off_reason || offKind(d.off_kind)) : '';
      // the same day in plain words, for the old Calculation sheet (leave runs through Sundays there)
      const plain = people.map(x => {
        const r = (cell[x.id] || {})[d.date], lv = r && r.leave || (G.leaves || []).find(l => l.staff_id === x.id && l.date_from <= d.date && l.date_to >= d.date);
        if (x.joining && d.date < x.joining) return { t: '' }; if (r && off && r.in_at) return { t: 'Worked' };
        if (lv && !(r && r.in_at)) return { t: lv.short || lv.label || 'Leave', leave: lv.kind }; if (x.joining && d.date === x.joining) return { t: 'Joined' };
        if (off) return { t: d.date > today ? '' : 'Off' }; return { t: r && r.status === 'absent' ? 'Absent' : '' };
      });
      const cells = people.map(x => {
        const r = (cell[x.id] || {})[d.date], future = d.date > today, ot = ((x.pay.ot || {}).days || []).find(q => q.date === d.date);
        if (x.joining && d.date < x.joining) return { t: '', cls: 'pre', title: 'Before joining' };
        const joined = x.joining && d.date === x.joining;
        if (!r) return { t: joined ? 'Joined' : future ? '' : off ? 'Off' : '', cls: joined ? 'join' : off ? 'off' : '' };
        const lh = Number(r.late_h) || 0, eh = Number(r.early_h) || 0, time = r.in_at ? hhmm(String(r.in_at).replace(' ', 'T')) : '';
        let t = '', cls = '';
        if (r.status === 'off') { t = 'Off'; cls = 'off'; }
        else if (off && r.in_at) { t = Sum.mode === 'times' ? time : 'Worked'; cls = 'worked'; }
        else if (r.status === 'leave') { t = (r.leave && r.leave.short) || 'Leave'; cls = r.leave && r.leave.paid === false ? 'unpaid' : 'leave'; }
        else if (r.status === 'absent') { t = 'Absent'; cls = 'absent'; }
        else if (r.status === 'missing_out') { t = Sum.mode === 'times' ? `${time} · no out` : 'No out'; cls = 'warn'; }
        else if (r.status === 'missing_in') { t = 'No in'; cls = 'warn'; }
        else if (r.in_at) { t = Sum.mode === 'times' ? time : lh || eh ? [lh ? `Late ${lh}h` : '', eh ? `Early ${eh}h` : ''].filter(Boolean).join(' · ') : ''; cls = lh || eh ? 'late' : 'ok'; }
        if (joined && !t) t = 'Joined';
        return { t, cls, title: `${x.name} · ${dmy(d.date)}${r.in_at ? ` · in ${time}` : ''}${r.out_at ? ` · out ${hhmm(String(r.out_at).replace(' ', 'T'))}` : ''}${lh ? ` · late ${lh} h` : ''}${eh ? ` · early ${eh} h` : ''}${ot ? ` · ${ot.hours} h paid as overtime: AED ${Number(ot.amount).toFixed(2)}` : off && r.in_at ? ' · not paid as overtime yet (check-out missing or to approve)' : ''}${r.leave ? ` · ${r.leave.label}${r.leave.paid === false ? ' (unpaid)' : ''}` : ''}` };
      });
      return { date: d.date, off, hol: off && d.off_kind !== 'weekly', label, cells, plain };
    });
    // money per employee from the payroll line (or the estimate with the same rules)
    const amt = (x, cat) => (x.pay.items || []).filter(i => SUM_CAT(i) === cat && !i.waived).reduce((t, i) => t + Number(i.amount || 0), 0);
    const qty = (x, key) => (x.pay.items || []).filter(i => i.key === key && !i.waived).reduce((t, i) => t + Number(i.qty || 0), 0);
    const has = x => x.pay.source === 'payroll' || x.pay.source === 'estimate';
    const bills = {}; (P.bills || []).forEach(b => { const o = bills[b.staff_id] = bills[b.staff_id] || { total: 0, paid: 0 }; o.total += Number(b.total || 0); o.paid += Number(b.paid || 0); });
    const R = (label, f, o = {}) => ({ label, cells: people.map(x => { const v = has(x) || o.always ? f(x) : null; return v == null ? { t: o.blank || '—', v: null } : { t: o.fmt ? o.fmt(v) : String(v), v: typeof v === 'number' ? v : null, cls: o.cls ? o.cls(v, x) : '' }; }), sum: o.sum, cls: o.rowCls || '' });
    const m2 = v => Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const n0 = v => Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 });
    const money0 = v => v ? m2(v) : '0.00';
    const attRows = [
      R('Present', x => Number(x.sum.present || 0), { always: true, fmt: n0, sum: true }),
      R('Absent (days)', x => Number(x.sum.absent || 0), { always: true, fmt: n0, sum: true, cls: v => v ? 'neg' : '' }),
      R('Leave (paid / unpaid)', x => `${x.sum.paid_leave || 0} / ${x.sum.unpaid_leave || 0}`, { always: true }),
      R('Late (hours)', x => Number(x.sum.late_hours || 0), { always: true, fmt: n0, sum: true, cls: v => v ? 'neg' : '' }),
      R('Early out (hours)', x => Number(x.sum.early_hours || 0), { always: true, fmt: n0, sum: true, cls: v => v ? 'neg' : '' }),
      R('Worked on a day off', x => days.reduce((t, d, i) => t + (d.cells[people.indexOf(x)].cls === 'worked' ? 1 : 0), 0), { always: true, fmt: n0, sum: true }),
      R('Overtime (hours)', x => x.pay.ot_pay && r2(x.pay.hourly) ? r2(Number((x.pay.ot || {}).edited ? x.pay.ot_pay / x.pay.hourly : (x.pay.ot || {}).hours || 0)) : 0, { always: true, fmt: n0, sum: true })
    ];
    const payRows = [
      R('Salary', x => Number(x.pay.total || 0), { fmt: money0, sum: true, rowCls: 'strong', blank: 'no salary' }),
      R('Rate / day', x => r2(x.pay.daily), { fmt: m2 }),
      R('Rate / hour', x => r2(x.pay.hourly), { fmt: m2 }),
      R('Days in month', x => Number(x.pay.days || 0), { fmt: n0 }),
      R('Days paid', x => Number(x.pay.days || 0) - qty(x, 'absent') - qty(x, 'unpaid_leave') - (x.pay.items || []).reduce((s, i) => s + (/^before joining: (\d+)/i.test(i.label || '') ? +RegExp.$1 : 0), 0), { fmt: n0, rowCls: 'hl' }),
      R('Amount', x => r2(Number(x.pay.total || 0) - amt(x, 'absence')), { fmt: money0, sum: true }),
      R('Overtime (days off)', x => Number(x.pay.ot_pay || 0), { fmt: money0, sum: true, rowCls: 'ot' }),
      R('Late', x => amt(x, 'late'), { fmt: money0, sum: true, cls: v => v ? 'neg' : '' }),
      R('Early out', x => amt(x, 'early'), { fmt: money0, sum: true, cls: v => v ? 'neg' : '' }),
      R('Fines', x => amt(x, 'fines'), { fmt: money0, sum: true, cls: v => v ? 'neg' : '' }),
      R('Deductions', x => amt(x, 'other'), { fmt: money0, sum: true, cls: v => v ? 'neg' : '' }),
      R('Phone bills', x => amt(x, 'phone'), { fmt: money0, sum: true, cls: v => v ? 'neg' : '' }),
      R('Advances', x => amt(x, 'advance'), { fmt: money0, sum: true, cls: v => v ? 'neg' : '' }),
      R('Total', x => Number(x.pay.net || 0), { fmt: money0, sum: true, rowCls: 'total' }),
      R('du bill (info)', x => bills[x.id] ? bills[x.id].total : null, { always: true, fmt: money0, sum: true, rowCls: 'info', blank: '', cls: (v, x) => bills[x.id] && bills[x.id].total - bills[x.id].paid > 0.005 ? 'open' : 'paidb' })
    ];
    // figures for the old Calculation sheet: hours and days follow the amounts, so a change made by hand is carried too
    people.forEach(x => { const ok = has(x), h = Number(x.pay.hourly) || 0, dd = Number(x.pay.daily) || 0, q = v => Math.round(v * 100) / 100;
      x.fig = { sal: ok ? Number(x.pay.total || 0) : 0, days: ok ? q(P.days - (dd ? amt(x, 'absence') / dd : 0)) : 0, lateH: h ? q((amt(x, 'late') + amt(x, 'early')) / h) : 0, ot: Number(x.pay.ot_pay || 0), otH: h ? q(Number(x.pay.ot_pay || 0) / h) : 0,
        fines: amt(x, 'fines'), other: amt(x, 'other'), phone: amt(x, 'phone'), adv: amt(x, 'advance'), net: ok ? Number(x.pay.net || 0) : 0 }; });
    Sum.S = { people, days, attRows, payRows, m2, bills, dim: P.days, printed: dmy(todayISO()), source: P.payroll ? `Payroll ${P.payroll.status}` : 'Estimate — payroll not prepared yet' };
  },
  draw() {
    const box = $('#smBody', Sum.el); if (!box || !Sum.G) return;
    Sum.build();
    const { people, days, attRows, payRows, m2 } = Sum.S, P = Sum.P;
    const est = people.filter(x => x.pay.source === 'estimate').length, nos = people.filter(x => x.pay.source === 'none');
    const sumOf = row => row.sum ? row.cells.reduce((t, c) => t + (c.v || 0), 0) : null;
    let r = 0;
    const tr = (cells, o = {}) => { const ri = r++; return `<tr class="${o.cls || ''}">${cells.map((c, ci) => `<td data-r="${ri}" data-c="${ci}" class="${c.cls || ''}"${c.v != null ? ` data-v="${c.v}"` : ''}${c.title ? ` title="${esc(c.title)}"` : ''}>${esc(c.t)}</td>`).join('')}</tr>`; };
    const head = [{ t: 'Date', cls: 'hd' }, ...people.map(x => ({ t: x.name, cls: 'hd nm', title: x.name })), { t: '', cls: 'hd' }];
    // joined during this month: the payroll starts from the full month; the days before joining are taken off when the user says so
    const joined = people.map(x => ({ x, n: x.joining && x.joining.slice(0, 7) === Sum.month ? +x.joining.slice(8) - 1 : 0 })).filter(j => j.n > 0 && j.x.pay.source === 'payroll' && !(j.x.pay.items || []).some(i => /^before joining/i.test(i.label || '')));
    // days off worked that cannot be paid yet
    const open = people.flatMap(x => ((x.pay.ot || {}).open || []).map(o => ({ x, o })));
    box.innerHTML = PCRAed.mark(`${P.stale ? `<div class="notice amber ap-mt">${icon('alert')}<span><b>The payroll draft is older than the attendance.</b> ${P.stale} employee${P.stale === 1 ? '' : 's'}: overtime or deductions are different now. Work it out again to use the latest attendance — changes made by hand are kept.</span><button class="btn btn-sm btn-primary" data-s="recalc">${icon('refresh')}Work out again</button></div>` : ''}
      ${P.payroll && P.payroll.status === 'draft' ? joined.map(({ x, n }) => `<div class="notice amber ap-mt">${icon('user')}<span><b>${esc(x.name)} joined on ${dmy(x.joining)}</b>, but the payroll has the full month. ${U.plural(n, 'day')} before joining = ${PCRAed.amt(money(n * Number(x.pay.daily || 0)))}.</span><button class="btn btn-sm" data-s="joined" data-line="${x.pay.line_id}" data-id="${x.id}" data-n="${n}">Pay from the joining date</button></div>`).join('') : ''}
      ${open.length ? `<div class="notice ap-mt">${icon('clock')}<span><b>Worked on a day off, not paid yet:</b> ${open.map(({ x, o }) => `<a href="#/attendance/p/${x.id}/${Sum.month}">${esc(x.name)} ${dmy(o.date).slice(0, 5)}</a> (${esc(o.why)})`).join(', ')}. Enter or approve the check-out and the hours are added.</span></div>` : ''}<div class="card ap-mt ap-sumcard">
        <div class="card-head"><h3>${icon('grid')}Summary · ${monLabel(Sum.month)}</h3><span class="spacer"></span>
          ${chip(Sum.S.source, P.payroll ? (P.payroll.status === 'finalized' ? 't-green' : 't-sky') : 't-amber')}
          ${P.payroll ? `<a class="btn btn-xs btn-ghost" href="#/payroll">Open payroll</a>` : `<a class="btn btn-xs btn-ghost" href="#/payroll">Prepare payroll</a>`}</div>
        <div class="ap-sumwrap" id="smWrap" tabindex="0"><table class="ap-sum" id="smTable">
          <thead>${tr(head, { cls: 'hdr' })}</thead>
          <tbody>
          ${days.map(d => tr([{ t: `${d.date.slice(8)}-${MONTHS[+d.date.slice(5, 7) - 1].slice(0, 3)}`, cls: 'dt' }, ...d.cells, { t: d.label, cls: 'lab' }], { cls: d.off ? 'offrow' + (d.hol ? ' hol' : '') : '' })).join('')}
          ${tr([{ t: 'Attendance', cls: 'sec' }, ...people.map(() => ({ t: '', cls: 'sec' })), { t: 'Month', cls: 'sec' }], { cls: 'secrow' })}
          ${attRows.map(row => tr([{ t: row.label, cls: 'rl' }, ...row.cells, row.sum ? { t: String(sumOf(row)), v: sumOf(row), cls: 'tot' } : { t: '', cls: 'tot' }], { cls: row.cls })).join('')}
          ${tr([{ t: 'Pay', cls: 'sec' }, ...people.map(() => ({ t: '', cls: 'sec' })), { t: 'Total', cls: 'sec' }], { cls: 'secrow' })}
          ${payRows.map(row => tr([{ t: row.label, cls: 'rl' }, ...row.cells, row.sum ? { t: m2(sumOf(row)), v: r2(sumOf(row)), cls: 'tot' } : { t: '', cls: 'tot' }], { cls: row.cls })).join('')}
          </tbody></table></div>
        <div class="ap-sumfoot"><span id="smSel" class="ap-selsum" hidden></span><span class="spacer"></span>
          <span class="small muted">${est ? `${est} employee${est === 1 ? '' : 's'}: <b>estimate</b> with the payroll rules (per day = salary ÷ ${P.days} days, per hour = per day ÷ 10) — counted to ${dmy(Sum.P.staff.find(x => x.counted_to) ? String(Sum.P.staff.find(x => x.counted_to).counted_to) : P.today)}. ` : ''}${nos.length ? `No salary: ${nos.map(x => esc(x.name)).join(', ')}. ` : ''}Overtime = hours worked on a Sunday or public holiday × rate per hour. Fines, phone bills and advances come from the deductions added on the payroll line. Drag over cells to select · Ctrl+C copies.</span></div>
      </div>`);
    Sum.bindSel();
  },
  // ---------- cell selection (drag / Shift+click / Ctrl+A) and copy ----------
  bindSel() {
    const t = $('#smTable'), wrap = $('#smWrap'); if (!t) return;
    let a = null, down = false;
    const pos = td => td && td.dataset.r != null ? [+td.dataset.r, +td.dataset.c] : null;
    const paint = () => {
      const s = Sum.sel; $$('td.sel', t).forEach(x => x.classList.remove('sel'));
      if (!s) { $('#smSel').hidden = true; return; }
      const [r1, r2_, c1, c2] = [Math.min(s[0][0], s[1][0]), Math.max(s[0][0], s[1][0]), Math.min(s[0][1], s[1][1]), Math.max(s[0][1], s[1][1])];
      let n = 0, sum = 0, cnt = 0;
      $$('td[data-r]', t).forEach(td => { const r = +td.dataset.r, c = +td.dataset.c; if (r >= r1 && r <= r2_ && c >= c1 && c <= c2) { td.classList.add('sel'); n++; if (td.dataset.v != null) { sum += +td.dataset.v; cnt++; } } });
      const el = $('#smSel'); el.hidden = n < 2 && !cnt;
      el.innerHTML = PCRAed.mark(`${n} cell${n === 1 ? '' : 's'}${cnt ? ` · <b>Sum ${Sum.S.m2(sum)}</b> · Average ${Sum.S.m2(sum / cnt)} · Count ${cnt}` : ''} · <kbd>Ctrl</kbd>+<kbd>C</kbd> copies`);
    };
    t.addEventListener('mousedown', e => { const p = pos(e.target.closest('td')); if (!p) return; e.preventDefault(); wrap.focus({ preventScroll: true }); down = true; if (e.shiftKey && a) Sum.sel = [a, p]; else { a = p; Sum.sel = [p, p]; } paint(); });
    t.addEventListener('mouseover', e => { if (!down) return; const p = pos(e.target.closest('td')); if (p && a) { Sum.sel = [a, p]; paint(); } });
    document.addEventListener('mouseup', () => { down = false; });
    wrap.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); const last = $$('td[data-r]', t).pop(); Sum.sel = [[0, 0], [+last.dataset.r, +last.dataset.c]]; a = [0, 0]; paint(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') { e.preventDefault(); Sum.copy(); }
      if (e.key === 'Escape') { Sum.sel = null; paint(); }
    });
    Sum.sel = null; paint();
  },
  matrix(selOnly) {
    const t = $('#smTable'); const rows = {};
    let box = null;
    if (selOnly && Sum.sel) { const s = Sum.sel; box = [Math.min(s[0][0], s[1][0]), Math.max(s[0][0], s[1][0]), Math.min(s[0][1], s[1][1]), Math.max(s[0][1], s[1][1])]; }
    $$('td[data-r]', t).forEach(td => { const r = +td.dataset.r, c = +td.dataset.c; if (box && (r < box[0] || r > box[1] || c < box[2] || c > box[3])) return; (rows[r] = rows[r] || [])[c - (box ? box[2] : 0)] = td.dataset.v != null && !/[a-z]/i.test(td.textContent) ? td.dataset.v : td.textContent; });
    return Object.keys(rows).sort((x, y) => x - y).map(k => Array.from(rows[k], v => v == null ? '' : v));
  },
  async copy() {
    const m = Sum.matrix(true), txt = m.map(r => r.join('\t')).join('\r\n');
    try { await navigator.clipboard.writeText(txt); Toast.ok(Sum.sel ? 'Selection copied' : 'Sheet copied', `${m.length} row${m.length === 1 ? '' : 's'} — paste into Excel`); }
    catch (e) { const ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); Toast.ok('Copied'); }
  },
  async action(k, btn) {
    if (!Sum.S) return;
    const name = `Attendance_Summary_${Sum.month}`;
    if (k === 'copy') return Sum.copy();
    if (k === 'joined') { const x = Sum.S.people.find(q => String(q.id) === btn.dataset.id), n = +btn.dataset.n, amount = r2(n * Number(x.pay.daily || 0)); busy(btn, true, 'Saving…');
      try { await API.call('ap_payroll_deductions_save', { p_line: +btn.dataset.line, p_items: [...(x.pay.items || []), { key: 'manual', label: `Before joining: ${U.plural(n, 'day')}`, amount, note: `Joined ${dmy(x.joining)}` }], p_note: '' }); Toast.ok('Paid from the joining date', `AED ${money(amount)} less`); await Sum.load(); } catch (e) { busy(btn, false); Toast.err('Not saved', e.message); } return; }
    if (k === 'recalc') { busy(btn, true, 'Working out…'); try { const r = await API.call('ap_payroll_deductions_recalc', { p_run: Sum.P.payroll.id }); Toast.ok('Payroll worked out again', `Net AED ${money(r.line_total)}`); await Sum.load(); } catch (e) { busy(btn, false); Toast.err('Not done', e.message); } return; }
    if (['xlsx', 'pdf', 'oldxlsx', 'oldpdf'].includes(k)) {   // v119: payroll/sheets.js — one sheet model for Excel and PDF
      busy(btn, true, 'Preparing…');
      try {
        if (!window.PCRSheets) await Libs.script(new URL('sheets.js?v=146', document.baseURI).href);
        const old = k.startsWith('old'), X = window.PCRSheets, m = old ? X.oldModel(Sum.S, Sum.month) : X.newModel(Sum.S, Sum.month), file = old ? `Calculation_${Sum.month}` : name;
        if (k.endsWith('xlsx')) download(X.xlsx(m), file + '.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        else {
          if (!(window.jspdf && window.jspdf.jsPDF)) await Libs.script(new URL('../collection-center/js/vendor/jspdf/jspdf.umd.min.js', document.baseURI).href);
          if (!window.PCRSheetFonts) await Libs.script(new URL('sheet-fonts.js?v=126', document.baseURI).href).catch(() => {});
          X.pdf(m, window.jspdf.jsPDF).save(file + '.pdf');
        }
        Toast.ok('Downloaded', file + (k.endsWith('xlsx') ? '.xlsx' : '.pdf'));
      } catch (e) { Toast.err('The file was not made', e.message); } finally { busy(btn, false); btn.innerHTML = PCRAed.mark(`${icon('download')}Download ▾`); }
      return;
    }
    if (k === 'png') { busy(btn, true, 'Image…'); try { await Sum.png(name); } catch (e) { Toast.err('Image not made', e.message); } finally { busy(btn, false); } }
  },
  // colours shared by PDF and image (light, print friendly)
  fill(td, tr) {
    if (tr.classList.contains('hdr') || td.classList.contains('hd')) return [15, 23, 42, 255, 255, 255];
    if (tr.classList.contains('secrow')) return [226, 232, 240, 30, 41, 59];
    if (tr.classList.contains('total')) return [219, 234, 254, 15, 23, 42];
    if (tr.classList.contains('hl')) return [191, 219, 254, 15, 23, 42];
    if (td.classList.contains('absent') || td.classList.contains('unpaid')) return tr.classList.contains('offrow') ? [146, 208, 80, 185, 28, 28] : [255, 255, 255, 185, 28, 28];
    if (tr.classList.contains('offrow')) return [146, 208, 80, 15, 23, 42];
    if (td.classList.contains('leave')) return [237, 233, 254, 91, 33, 182];
    if (td.classList.contains('late') || td.classList.contains('warn')) return [254, 243, 199, 146, 64, 14];
    if (td.classList.contains('neg')) return [255, 255, 255, 185, 28, 28];
    if (tr.classList.contains('info')) return [248, 250, 252, 100, 116, 139];
    return [255, 255, 255, 15, 23, 42];
  },
  async png(name) {
    const trs = $$('#smTable tr'); const rows = trs.map(tr => $$('td', tr).map(td => ({ t: td.textContent, f: Sum.fill(td, tr), bold: tr.classList.contains('total') || tr.classList.contains('hdr') || tr.classList.contains('strong'), left: td.classList.contains('rl') || td.classList.contains('dt') || td.classList.contains('lab') || td.classList.contains('sec') })));
    const k = 2, font = 12, rowH = 22, cols = rows[0].length;
    const cv = document.createElement('canvas'), g = cv.getContext('2d');
    g.font = `600 ${font}px "Plus Jakarta Sans", Arial, sans-serif`;
    const w = Array.from({ length: cols }, (_, c) => Math.max(54, ...rows.map(r => r[c] ? g.measureText(r[c].t).width + 14 : 0)));
    const titleH = 40, W = w.reduce((a, b) => a + b, 0) + 2, H = titleH + rows.length * rowH + 2;
    cv.width = W * k; cv.height = H * k; g.scale(k, k);
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#0f172a'; g.font = `700 15px "Plus Jakarta Sans", Arial, sans-serif`; g.fillText(`Attendance & salary summary — ${monLabel(Sum.month)}`, 6, 18);
    g.fillStyle = '#64748b'; g.font = `500 11px "Plus Jakarta Sans", Arial, sans-serif`; g.fillText(Sum.S.source, 6, 33);
    rows.forEach((r, ri) => { let x = 1; const y = titleH + ri * rowH; r.forEach((c, ci) => {
      g.fillStyle = `rgb(${c.f[0]},${c.f[1]},${c.f[2]})`; g.fillRect(x, y, w[ci], rowH);
      g.strokeStyle = '#94a3b8'; g.lineWidth = .6; g.strokeRect(x + .3, y + .3, w[ci], rowH);
      g.fillStyle = `rgb(${c.f[3]},${c.f[4]},${c.f[5]})`; g.font = `${c.bold ? 700 : 500} ${font}px "Plus Jakarta Sans", Arial, sans-serif`;
      g.textBaseline = 'middle'; g.textAlign = c.left ? 'left' : 'center'; g.fillText(c.t, c.left ? x + 6 : x + w[ci] / 2, y + rowH / 2 + .5);
      x += w[ci]; }); });
    const blob = await new Promise(res => cv.toBlob(res, 'image/png'));
    download(await blob.arrayBuffer(), name + '.png', 'image/png');
  }
};

const Att = {
  month: null, staff: '', G: null, el: null,
  cfg(date) { const h = Hours.of(date); return { la: h.late_after, eb: h.early_before, step: Number(h.step) || 60 }; },
  lateH(t, date) { const c = Att.cfg(date), m = minOf(t), a = minOf(c.la); return m != null && m > a ? Math.ceil((m - a) / c.step) : 0; },
  earlyH(t, date) { const c = Att.cfg(date), m = minOf(t), b = minOf(c.eb); return m != null && m < b ? Math.ceil((b - m) / c.step) : 0; },
  tabs(cur) {
    return `<div class="tabs ap-atttabs" role="tablist"><a class="tab ${cur === 'sheet' ? 'active' : ''}" href="#/attendance" role="tab">${icon('calendar')}Sheet</a><a class="tab ${cur === 'summary' ? 'active' : ''}" href="#/attendance/summary/${Att.month || monthISO()}" role="tab">${icon('grid')}Summary</a><a class="tab ${cur === 'calendar' ? 'active' : ''}" href="#/calendar/${(Att.month || monthISO()).slice(0, 4)}" role="tab">${icon('calendar')}Year calendar</a></div><button type="button" class="btn btn-sm ap-hoursbtn" data-hours title="Office hours, Ramadan, late and early out">${icon('clock')}Office timings</button>`;
  },
  async render(el, parts) {
    if (parts && parts[0] === 'summary') return Sum.render(el, parts);
    Att.el = el;
    const person = parts && parts[0] === 'p' ? Number(parts[1]) : null;
    if (parts && parts[2] && /^\d{4}-\d{2}$/.test(parts[2])) Att.month = parts[2];
    Att.month = Att.month || monthISO(); Att.person = person;
    el.innerHTML = PCRAed.mark(`${person ? '' : Att.tabs('sheet')}<div class="card ap-bar ap-attbar">
        ${person ? `<a class="btn btn-sm btn-ghost" href="#/attendance">← All employees</a>` : ''}
        <label class="field"><span>Month</span><input class="input input-sm" type="month" id="atMonth" value="${Att.month}"></label>
        ${person ? '' : `<label class="field"><span>Employees</span><select class="select input-sm" id="atStaff"><option value="">All employees</option>${S.staff.map(s => `<option value="${s.id}" ${String(Att.staff) === String(s.id) ? 'selected' : ''}>${esc(s.name)}${s.active ? '' : ' (inactive)'}</option>`).join('')}</select></label>`}
        <span class="spacer"></span>
        <div class="btn-group"><button class="btn btn-sm" data-r="print">${icon('print')}Print</button><button class="btn btn-sm" data-r="pdf">${icon('pdf')}PDF</button><button class="btn btn-sm" data-r="xlsx">${icon('xls')}Excel</button>
        <div class="ap-menu"><button class="btn btn-sm" data-r="menu">${icon('download')}Detailed reports ▾</button><div class="ap-menu-pop" hidden>
          <button data-r="d-log">${icon('xls')}<span><b>Detailed workbook (Excel)</b><small>Daily log, summary, days off, changes, refused attempts</small></span></button>
          <button data-r="d-people">${icon('pdf')}<span><b>Employee reports (PDF)</b><small>${person ? 'This employee' : 'One page per employee'} — every day, late / early hours, totals</small></span></button>
          <button data-r="d-sum">${icon('pdf')}<span><b>Monthly summary (PDF)</b><small>Present, late, early, absent, days off, hours per employee</small></span></button>
        </div></div></div></div>
      <div class="ap-legend small muted"><span id="atRule">${Att.ruleHtml()}</span>
        ${chip('late', 't-amber plain')} ${chip('early', 't-orange plain')} ${chip('absent', 't-rose plain')} ${chip('paid off', 't-slate plain')} ${chip('changed by hand', 't-sky plain')} ${chip('leave', 't-violet plain')} · click a time to change it, a date for a day off${person ? '' : ', a name for the employee\'s month'}</div>
      <div id="atBody">${Skel ? Skel.panel(5) : ''}</div>`);
    $('#atMonth', el).onchange = e => { if (/^\d{4}-\d{2}$/.test(e.target.value)) { Att.month = e.target.value; Att.load(); } };
    const sf = $('#atStaff', el); if (sf) sf.onchange = e => { Att.staff = e.target.value; Att.load(); };
    el.onclick = e => Att.click(e);
    await Att.load();
  },
  monthDays() { const m = Att.month || monthISO(), n = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 0)).getUTCDate(); return Array.from({ length: n }, (_, i) => `${m}-${pad(i + 1)}`); },
  ruleHtml() { return Hours.rule(Att.monthDays(), t => `<b>${esc(t)}</b>`); },
  async load() {
    const el = Att.el, box = $('#atBody', el);
    const sid = Att.person || (Att.staff ? Number(Att.staff) : null);
    const G = Att.G = await API.call('ap_att_grid', { p_month: `${Att.month}-01`, p_staff: sid });
    G.cell = {}; G.rows.forEach(r => { (G.cell[r.staff_id] = G.cell[r.staff_id] || {})[r.date] = r; });
    G.dayBy = {}; G.days.forEach(d => { G.dayBy[d.date] = d; }); { const r = $('#atRule', el); if (r) r.innerHTML = PCRAed.mark(Att.ruleHtml()); }
    if (Att.person) return Att.renderPerson(box, G.staff.find(s => s.id === Att.person));
    const offN = G.days.filter(d => d.off_kind).length, hol = G.holidays.filter(h => h.active);
    const lvs = G.leaves || [], certOpen = lvs.filter(l => l.cert_status === 'pending').length;
    const pend = Object.values(G.cell || {}).flatMap(m => Object.values(m)).filter(r => r && r.out_review === 'pending').sort((a, b) => (a.date + a.name).localeCompare(b.date + b.name));
    box.innerHTML = PCRAed.mark(`${pend.length ? `<div class="card ap-mt ap-revcard"><div class="card-head"><h3>${icon('alert')}Check-outs outside the office · waiting for approval</h3><span class="spacer"></span>${chip(String(pend.length), 't-amber')}</div>
        <div class="card-body"><table class="ap-mini"><thead><tr><th>Day</th><th>Employee</th><th>Check in</th><th>Check out</th><th class="r">From the office</th><th></th></tr></thead><tbody>${pend.map(r => `<tr class="click" data-review="${r.staff_id}|${r.date}">
          <td class="mono">${dmy(r.date)}</td><td><b>${esc(r.name)}</b></td><td class="mono">${hhmm(r.in_at)}</td><td class="mono">${hhmm(r.out_at)} <i class="ap-b rev">⚠</i></td><td class="r">${r.out_distance != null ? (r.out_distance >= 1000 ? (r.out_distance / 1000).toFixed(1) + ' km' : Math.round(r.out_distance) + ' m') : '—'}</td><td class="r"><button class="btn btn-sm">Review</button></td></tr>`).join('')}</tbody></table>
        <p class="small muted">The check-out was recorded away from the office. Open it to see the location, then approve it or reject it with the correct time.</p></div></div>` : ''}<div class="card ap-mt ap-sheetcard">${G.staff.length ? `<div class="ap-sheetwrap">${Att.sheetHtml(G)}</div>` : '<div class="empty-state"><h3>No employees</h3><p>Add employees in Staff Management.</p></div>'}</div>
      <div class="card ap-mt"><div class="card-head"><h3>${icon('calendar')}Leave · ${monLabel(Att.month)}</h3><span class="spacer"></span>${certOpen ? chip(`${certOpen} certificate${certOpen === 1 ? '' : 's'} to be submitted`, 't-amber') : ''}<small class="muted">click an absent day to mark leave</small></div><div class="card-body">
        ${lvs.length ? `<table class="ap-mini"><thead><tr><th>Employee</th><th>Type</th><th>From</th><th>Until</th><th class="r">Days</th><th>Paid</th><th>Certificate</th><th>Reason</th><th>Entered</th></tr></thead><tbody>${lvs.map(l => `<tr class="click" data-cell="${l.staff_id}|${l.date_from < G.from ? G.from : l.date_from}">
          <td><b>${esc(l.staff_name)}</b></td><td>${chip(l.short, 't-violet plain')}</td><td class="mono">${dmy(l.date_from)}</td><td class="mono">${dmy(l.date_to)}</td><td class="r">${l.days}</td><td>${l.paid ? 'Paid' : '<b class="ap-warn">Unpaid</b>'}</td>
          <td>${l.cert_status === 'none' ? '<span class="muted">—</span>' : l.cert_status === 'pending' ? chip('to be submitted', 't-amber') : chip(l.cert_status === 'verified' ? 'checked' : 'submitted', 't-green')}${l.files.length ? ` <small class="muted">${icon('doc')}${l.files.length}</small>` : ''}</td>
          <td class="small">${esc(l.reason || '')}</td><td class="small muted">${esc(l.created_by || '')}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No leave this month. Click an “Absent” day (or any day) of an employee and choose “Leave / absence”.</p>'}</div></div>
      <div class="ap-grid2 ap-mt">
        <div class="card"><div class="card-head"><h3>${icon('calendar')}Days off · ${monLabel(Att.month)}</h3><span class="spacer"></span><small class="muted">${offN} paid days off</small> <a class="btn btn-xs" href="#/calendar/${Att.month.slice(0, 4)}">${icon('calendar')}Year calendar</a></div><div class="card-body">
          <table class="ap-mini"><tbody>${G.days.filter(d => d.off_kind).map(d => `<tr class="click" data-day="${d.date}"><td class="mono">${dmy(d.date)}</td><td>${WD[d.dow]}</td><td>${chip(offKind(d.off_kind), d.off_kind === 'weekly' ? 't-slate plain' : 't-violet plain')}</td><td>${esc(d.off_reason || '')}</td></tr>`).join('') || '<tr><td class="muted">None.</td></tr>'}</tbody></table>
          ${G.holidays.filter(h => !h.active).length ? `<p class="small muted ap-mt">Removed: ${G.holidays.filter(h => !h.active).map(h => `${dmy(h.work_date)} (${esc(h.reason)})`).join(', ')}</p>` : ''}
          <p class="small muted ap-mt">Click a date in the sheet to mark a public holiday, or plan the whole year in the <a href="#/calendar/${Att.month.slice(0, 4)}">Year calendar</a>.</p></div></div>
        <div class="card"><div class="card-head"><h3>${icon('edit')}Changes made by hand</h3><span class="spacer"></span><small class="muted">${G.corrections.length}</small></div><div class="card-body">${G.corrections.length ? `<table class="ap-mini"><thead><tr><th>Day</th><th>Employee</th><th>Was</th><th>Now</th><th>Reason</th><th>By</th></tr></thead><tbody>${G.corrections.slice(0, 60).map(x => `<tr><td class="mono">${dmy(x.work_date)}</td><td>${esc((S.staff.find(s => s.id === x.staff_id) || {}).name || '')}</td><td class="mono small">${hhmm(x.old_in_l) || '—'}–${hhmm(x.old_out_l) || '—'}</td><td class="mono small">${hhmm(x.new_in_l) || '—'}–${hhmm(x.new_out_l) || '—'}</td><td class="small">${esc(x.reason)}</td><td class="small">${esc(x.by_user || '')}<br>${when(x.at_l)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No changes this month.</p>'}</div></div></div>
      <details class="card ap-mt ap-det"><summary>${icon('alert')}Refused check-ins / check-outs (${G.refused.length}) — outside the office, poor GPS, duplicates…</summary><div class="card-body">${G.refused.length ? `<table class="ap-mini"><thead><tr><th>When</th><th>Employee</th><th></th><th>Reason</th></tr></thead><tbody>${G.refused.slice(0, 120).map(a => `<tr><td class="small">${when(a.at)}</td><td>${esc(a.name || 'unknown device')}</td><td>${esc(a.kind || '')}</td><td class="small">${esc(a.reason)}${a.accuracy_m ? ` · ±${Math.round(a.accuracy_m)} m` : ''}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">None this month.</p>'}</div></details>`);
    if (hol.length === 0) { /* nothing */ }
  },
  // one cell pair of the sheet → { html, print text, class } for screen, print, PDF and Excel
  pair(r, d, G, sid) {
    const future = d.date > G.today;
    if (!r && sid && !d.off_kind) { const l = Att.leaveOn(sid, d.date);
      if (l) return { one: true, cls: `lv lv-${esc(l.kind)}${l.paid ? '' : ' unpaid'} planned`, text: `${l.short}${l.paid || /unpaid/i.test(l.short) ? '' : ' (unpaid)'}`, html: `<span class="ap-lv">${esc(l.short)}${l.paid || /unpaid/i.test(l.short) ? '' : ' <small>unpaid</small>'}</span>`,
        title: `${l.label} ${dmy(l.from || l.date_from)} – ${dmy(l.to || l.date_to)} (planned)${l.reason ? ' · ' + l.reason : ''}` }; }
    if (!r) return { one: true, cls: future ? 'fut' : 'na', text: '', html: '', title: future ? '' : 'Not employed yet / no record' };
    const inT = hhmm(r.in_at), outT = hhmm(r.out_at), nd = r.out_at && r.out_at.slice(0, 10) !== r.date;
    if (!inT && !outT) {
      if (r.status === 'leave' && r.leave) { const l = r.leave;
        return { one: true, cls: `lv lv-${esc(l.kind)}${l.paid ? '' : ' unpaid'}`, text: `${l.short}${l.paid || /unpaid/i.test(l.short) ? '' : ' (unpaid)'}${l.cert && l.cert !== 'none' ? ' · ' + CERT_TXT[l.cert] : ''}`,
          html: `<span class="ap-lv">${esc(l.short)}${l.paid || /unpaid/i.test(l.short) ? '' : ' <small>unpaid</small>'}</span>${certBadge(l)}`, title: `${l.label} ${dmy(l.from)} – ${dmy(l.to)}${l.paid ? ' (paid)' : ' (unpaid)'}${l.reason ? ' · ' + l.reason : ''}${l.cert && l.cert !== 'none' ? ' · ' + CERT_TXT[l.cert] : ''}` }; }
      if (r.status === 'off') return { one: true, cls: 'off', text: 'OFF', html: '<span class="ap-off">OFF</span>', title: r.off_reason || 'Paid day off' };
      if (r.status === 'absent') return { one: true, cls: 'abs', text: 'Absent', html: 'Absent', title: 'No check-in on a working day' };
      if (r.status === 'not_yet') return { one: true, cls: 'na', text: '', html: '<span class="muted">—</span>', title: 'Not checked in yet today' };
    }
    const iCls = ['in', r.late_h > 0 ? 'late' : '', r.corrected ? 'cor' : '', !inT ? 'miss' : ''].filter(Boolean).join(' ');
    const oCls = ['out', r.early_h > 0 ? 'early' : '', r.corrected ? 'cor' : '', !outT && r.status === 'missing_out' ? 'miss' : '', r.out_review === 'pending' ? 'rev' : ''].filter(Boolean).join(' ');
    // v90: check-out made away from the office — a small warning mark until an administrator approves it
    const rv = r.out_review === 'pending' ? '<i class="ap-b rev" title="Checked out outside the office — waiting for approval">⚠</i>' : '';
    const rvT = r.out_review === 'pending' ? ' ⚠ outside office, not approved' : '';
    return { one: false,
      a: { cls: iCls, text: inT ? inT + (r.late_h ? ` (+${r.late_h}h)` : '') : (r.status === 'missing_in' ? 'missing' : ''), html: inT ? `${inT}${r.late_h ? `<i class="ap-b late">${r.late_h}h</i>` : ''}` : (r.status === 'missing_in' ? '<span class="ap-missing">missing</span>' : '') },
      b: { cls: oCls, text: outT ? outT + (nd ? ' +1d' : '') + (r.early_h ? ` (-${r.early_h}h)` : '') + rvT : (r.status === 'missing_out' ? 'missing' : r.status === 'in' ? 'in office' : ''),
           html: outT ? `${outT}${nd ? '<sup>+1</sup>' : ''}${r.early_h ? `<i class="ap-b early">${r.early_h}h</i>` : ''}${rv}` : (r.status === 'missing_out' ? '<span class="ap-missing">missing</span>' : r.status === 'in' ? '<span class="muted small">in office</span>' : '') },
      title: `${r.leave ? `On ${r.leave.label} — still checked in · ` : ''}${r.name} · ${dmy(r.date)}${r.hours != null ? ` · ${Number(r.hours).toFixed(2)} h` : ''}${r.late_h ? ` · ${r.late_h} h late` : ''}${r.early_h ? ` · ${r.early_h} h early` : ''}${r.corrected ? ` · changed: ${r.note}` : ''}${r.off_kind ? ` · worked on a day off (${r.off_reason})` : ''}${r.out_review === 'pending' ? ' · ⚠ checked out outside the office — waiting for approval' : r.out_review === 'approved' ? ` · check-out outside the office approved by ${r.out_review_by}` : r.out_review === 'rejected' ? ` · check-out outside the office rejected by ${r.out_review_by}` : ''}` };
  },
  /** days with their own hours (Ramadan …) show them under the date */
  hourMark(date) { const h = Hours.of(date); return h.kind === 'period' ? `<small class="ap-hp" title="${esc(h.name)}: ${h.start} – ${h.end}, late after ${h.late_after}, early out before ${h.early_before}">${h.start} – ${h.end}</small>` : ''; },
  sumRows(staff) {
    const s = x => x.summary || {};
    return [['Present (days)', x => s(x).present || 0], ['Late (days · hours)', x => s(x).late ? `${s(x).late} · ${s(x).late_hours} h` : '0'],
      ['Early out (days · hours)', x => s(x).early ? `${s(x).early} · ${s(x).early_hours} h` : '0'], ['Absent (days)', x => s(x).absent || 0],
      ['Leave (days)', x => s(x).leave ? `${s(x).leave}${Object.keys(s(x).leave_by || {}).length ? ' · ' + Object.entries(s(x).leave_by).map(([k, v]) => `${k} ${v}`).join(', ') : ''}` : '0'],
      ['Paid off (days)', x => s(x).off || 0], ['Missing check-in/out', x => s(x).incomplete || 0], ['Hours worked', x => Number(s(x).hours || 0).toFixed(2)]];
  },
  sheetHtml(G) {
    const st = G.staff;
    let h = `<table class="ap-sheet"><thead><tr><th class="ap-dh" rowspan="2">Date</th>${st.map(s => `<th colspan="2" class="ap-nh" data-person="${s.id}" title="Open ${esc(s.name)}'s month"><b>${esc(s.name)}</b><small>${esc(s.emp_uid)}${(s.summary || {}).late ? ` · ${s.summary.late} late` : ''}</small></th>`).join('')}</tr>
      <tr>${st.map(() => '<th class="ap-io">In</th><th class="ap-io">Out</th>').join('')}</tr></thead><tbody>`;
    G.days.forEach(d => {
      const off = !!d.off_kind, today = d.date === G.today;
      h += `<tr class="${off ? 'off' : ''} ${off && d.off_kind !== 'weekly' ? 'hol' : ''} ${today ? 'today' : ''} ${d.dow === 7 ? 'sun' : ''}"><th class="ap-dc" data-day="${d.date}" title="${off ? esc(d.off_reason) + ' — click to change' : 'Click to mark as day off'}"><b>${d.date.slice(8)}</b> ${WD[d.dow]}${off ? `<small>${esc(d.off_kind === 'weekly' ? 'Paid off' : d.off_reason)}</small>` : Att.hourMark(d.date)}</th>`;
      st.forEach(s => {
        const p = Att.pair((G.cell[s.id] || {})[d.date], d, G, s.id), k = `data-cell="${s.id}|${d.date}"`;
        h += p.one ? `<td colspan="2" class="ap-c ${p.cls}" ${k} title="${esc(p.title)}">${p.html}</td>`
          : `<td class="ap-c ${p.a.cls}" ${k} title="${esc(p.title)}">${p.a.html}</td><td class="ap-c ${p.b.cls}" ${k} title="${esc(p.title)}">${p.b.html}</td>`;
      });
      h += '</tr>';
    });
    h += `</tbody><tfoot>${Att.sumRows(st).map(([l, f]) => `<tr><th class="ap-dc">${l}</th>${st.map(s => `<td colspan="2" class="ap-c ap-sum" data-person="${s.id}">${f(s)}</td>`).join('')}</tr>`).join('')}</tfoot></table>`;
    return h;
  },
  renderPerson(box, s) {
    const G = Att.G; if (!s) { box.innerHTML = '<div class="card empty-state"><h3>Employee not found</h3></div>'; return; }
    const m = s.summary || {}, rows = G.days.map(d => ({ d, r: (G.cell[s.id] || {})[d.date] }));
    const pairOf = (r, d) => Att.pair(r, d, G, s.id);
    box.innerHTML = PCRAed.mark(`<div class="ap-person-h ap-mt"><span class="ap-av">${esc(s.name.split(/\s+/).map(w => w[0]).slice(0, 2).join(''))}</span><div><h2>${esc(s.name)}</h2><small class="muted">${esc(s.emp_uid)}${s.designation ? ' · ' + esc(s.designation) : ''} · ${monLabel(Att.month)}</small></div></div>
      <div class="kpis ap-kpis ap-k8 ap-mt">
        ${kpi('t-green', 'check', 'Present', U.int(m.present || 0), `of ${U.int(m.workdays || 0)} working days`)}
        ${kpi('t-amber', 'clock', 'Late', `${U.int(m.late || 0)}<small> days</small>`, `${U.int(m.late_hours || 0)} hours late in total`)}
        ${kpi('t-orange', 'clock', 'Early out', `${U.int(m.early || 0)}<small> days</small>`, `${U.int(m.early_hours || 0)} hours early in total`)}
        ${kpi('t-rose', 'alert', 'Absent', U.int(m.absent || 0), 'working days without check-in')}
        ${kpi('t-violet', 'calendar', 'Leave', `${U.int(m.leave || 0)}<small> days</small>`, m.leave ? `${U.int(m.paid_leave || 0)} paid · ${U.int(m.unpaid_leave || 0)} unpaid${Object.keys(m.leave_by || {}).length ? ' · ' + Object.entries(m.leave_by).map(([k, v]) => `${k} ${v}`).join(', ') : ''}` : 'vacation, sick leave…')}
        ${kpi('t-slate', 'calendar', 'Paid off', U.int(m.off || 0), 'Sundays & holidays')}
        ${kpi('t-sky', 'alert', 'Missing in/out', U.int(m.incomplete || 0), 'check-in or check-out missing')}
        ${kpi('t-indigo', 'history', 'Hours worked', Number(m.hours || 0).toFixed(1), 'from check-in to check-out')}</div>
      <div class="card ap-mt"><div class="ap-sheetwrap"><table class="ap-sheet ap-psheet"><thead><tr><th class="ap-dh">Date</th><th>Check in</th><th>Check out</th><th>Hours</th><th>Late</th><th>Early out</th><th>Status</th><th>Remarks</th></tr></thead><tbody>
        ${rows.map(({ d, r }) => { const p = pairOf(r, d), k = `data-cell="${s.id}|${d.date}"`, off = !!d.off_kind;
          return `<tr class="${off ? 'off' : ''} ${off && d.off_kind !== 'weekly' ? 'hol' : ''} ${d.date === G.today ? 'today' : ''}"><th class="ap-dc" data-day="${d.date}"><b>${d.date.slice(8)}</b> ${WD[d.dow]}${off ? '' : Att.hourMark(d.date)}</th>
            ${p.one ? `<td colspan="2" class="ap-c ${p.cls}" ${k}>${p.html}</td>` : `<td class="ap-c ${p.a.cls}" ${k}>${p.a.html}</td><td class="ap-c ${p.b.cls}" ${k}>${p.b.html}</td>`}
            <td class="ap-c r" ${k}>${r && r.hours != null ? Number(r.hours).toFixed(2) : ''}</td><td class="ap-c r ${r && r.late_h ? 'late' : ''}" ${k}>${r && r.late_h ? r.late_h + ' h' : ''}</td><td class="ap-c r ${r && r.early_h ? 'early' : ''}" ${k}>${r && r.early_h ? r.early_h + ' h' : ''}</td>
            <td class="ap-c txt" ${k}>${r ? chip((ST_LABEL[r.status] || [r.status])[0], (ST_LABEL[r.status] || [0, 't-slate'])[1]) : ''}</td>
            <td class="ap-c txt small ap-rem" ${k}>${esc([off ? d.off_reason : '', r && r.leave ? `${r.leave.label}${r.leave.reason ? ': ' + r.leave.reason : ''}${r.leave.cert && r.leave.cert !== 'none' ? ' (' + CERT_TXT[r.leave.cert] + ')' : ''}` : '', r && r.corrected ? 'Changed: ' + r.note : ''].filter(Boolean).join(' · '))}</td></tr>`; }).join('')}
      </tbody><tfoot><tr><th class="ap-dc">Total</th><td colspan="2" class="ap-c">${U.int(m.present || 0)} present · ${U.int(m.leave || 0)} leave · ${U.int(m.absent || 0)} absent · ${U.int(m.off || 0)} off</td><td class="ap-c r"><b>${Number(m.hours || 0).toFixed(2)}</b></td><td class="ap-c r"><b>${U.int(m.late_hours || 0)} h</b></td><td class="ap-c r"><b>${U.int(m.early_hours || 0)} h</b></td><td colspan="2" class="ap-c">${U.int(m.late || 0)} late days · ${U.int(m.early || 0)} early days</td></tr></tfoot></table></div></div>`);
  },
  click(e) {
    const r = e.target.closest('[data-r]');
    if (r) { const k = r.dataset.r, pop = $('.ap-menu-pop', Att.el);
      if (k === 'menu') { pop.hidden = !pop.hidden; return; } pop.hidden = true;
      return Att.report(k).catch(err => Toast.err('Report not created', err.message)); }
    if (!e.target.closest('.ap-menu')) { const pop = $('.ap-menu-pop', Att.el); if (pop) pop.hidden = true; }
    const p = e.target.closest('[data-person]'); if (p) { location.hash = `#/attendance/p/${p.dataset.person}/${Att.month}`; return; }
    const rv = e.target.closest('[data-review]'); if (rv) { const [sid, date] = rv.dataset.review.split('|'); return Att.edit(Number(sid), date, 'time'); }
    const c = e.target.closest('[data-cell]'); if (c) { const [sid, date] = c.dataset.cell.split('|'); return Att.edit(Number(sid), date); }
    const d = e.target.closest('[data-day]'); if (d) return Att.day(d.dataset.day);
  },
  // v86: a day opens on "Leave / absence" when the employee was absent or on leave, otherwise on "Check-in / out"
  async edit(sid, date, tab) {
    const s = (Att.G.staff.find(x => x.id === sid)) || S.staff.find(x => x.id === sid) || {}, r = (Att.G.cell[sid] || {})[date] || {};
    let info; try { info = await API.call('ap_att_cell', { p_staff: sid, p_date: date }); } catch (e) { return Toast.err(e.message); }
    const lv = Att.leaveOn(sid, date);
    tab = tab || (info.day && info.day.out_review === 'pending' ? 'time' : lv || r.status === 'absent' || r.status === 'leave' || date > Att.G.today ? 'leave' : 'time');
    const dl = (x, def) => x ? String(x).slice(0, 16) : def;
    const dayInfo = Att.G.dayBy[date] || {};
    // an empty day opens with that date and the working hours of that day filled in; a future check-out stays empty
    const cs = Att.G.settings || {}, hr = Hours.of(date, cs), ws = hr.start, we = hr.end;
    const nowL = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Dubai' })), nowS = `${nowL.getFullYear()}-${pad(nowL.getMonth() + 1)}-${pad(nowL.getDate())}T${pad(nowL.getHours())}:${pad(nowL.getMinutes())}`;
    const defIn = `${date}T${ws}`, defOut = `${date}T${we}` <= nowS ? `${date}T${we}` : '';
    const inV = dl(r.in_at, r.out_at ? '' : (defIn <= nowS ? defIn : '')), outV = dl(r.out_at, r.in_at || inV ? defOut : '');
    const filled = !r.in_at && !r.out_at && (inV || outV);
    const maxOut = (() => { const t = new Date(date + 'T00:00:00'); t.setDate(t.getDate() + 1); return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}T23:59`; })();
    // v90: check-out away from the office — location, approve / reject with the time to use
    const dy = info.day || {}, oEv = [...(info.events || [])].reverse().find(x => x.kind === 'out');
    const km = m => m == null ? '—' : m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`;
    const mapUrl = oEv && oEv.lat != null ? `https://www.google.com/maps/search/?api=1&query=${oEv.lat},${oEv.lng}` : '';
    const reviewHtml = dy.out_review === 'pending' ? `<div class="ap-review" id="atReview">
        <div class="ap-review-h"><i class="ap-b rev">⚠</i><b>Checked out outside the office — waiting for approval</b></div>
        <div class="ap-review-g"><span>Recorded</span><b class="mono">${when(dy.out_at)}</b><span>Where</span><b>${km(oEv && oEv.distance_m)} from the office${oEv && oEv.accuracy_m ? ` · GPS ±${Math.round(oEv.accuracy_m)} m` : ''}</b>
          <span>Location</span><b>${mapUrl ? `<a href="${mapUrl}" target="_blank" rel="noopener" id="atMap">${icon('external')}Open in Google Maps</a> <small class="muted mono">${Number(oEv.lat).toFixed(5)}, ${Number(oEv.lng).toFixed(5)}</small>` : '<span class="muted">not available</span>'}</b></div>
        <div class="form-grid ap-form"><label class="field"><span>Check-out time to use</span><input class="input mono" type="datetime-local" name="rv_out" value="${dl(dy.out_at, '')}" min="${date}T00:00" max="${maxOut}"><small>Approve keeps it (or the time you enter). Reject uses the time you enter — leave it empty for no check-out.</small></label>
          <label class="field"><span>Note</span><input class="input" name="rv_note" placeholder="e.g. delivery in Sharjah — confirmed with the customer"></label></div>
        <div class="ap-review-b"><button class="btn btn-danger" id="atReject">${icon('x')}Reject</button><button class="btn btn-primary" id="atApprove">${icon('check')}Approve</button></div></div>`
      : dy.out_review === 'approved' || dy.out_review === 'rejected' ? `<div class="ap-review done"><i class="ap-b rev">⚠</i> Checked out outside the office · <b>${dy.out_review}</b> by ${esc(dy.out_review_by || '')} ${when(dy.out_review_at)}${dy.out_review_note ? ' · ' + esc(dy.out_review_note) : ''}${mapUrl ? ` · <a href="${mapUrl}" target="_blank" rel="noopener">location</a>` : ''}</div>` : '';
    const types = Att.leaveTypes(), cur = lv || { kind: (types[0] || {}).key, date_from: date, date_to: date, paid: (types[0] || {}).paid !== false, reason: '', cert_status: 'none', files: [] };
    const tOf = k => types.find(t => t.key === k) || Att.leaveTypes(true).find(t => t.key === k) || {};
    const CERT = [['none', 'Not needed / not asked'], ['pending', 'To be submitted'], ['submitted', 'Submitted'], ['verified', 'Submitted & checked']];
    Modal.open({ title: `${esc(s.name || '')} · ${WD[dayInfo.dow || 0]} ${dmy(date)}`, sub: dayInfo.off_kind ? `Paid day off: ${esc(dayInfo.off_reason)}` : lv ? `${esc(lv.label)} ${dmy(lv.date_from)} – ${dmy(lv.date_to)}` : (r.status === 'absent' ? 'Absent — no check-in' : 'Working day'), size: '',
      body: `<div class="ap-tabs"><button type="button" data-etab="leave" class="${tab === 'leave' ? 'on' : ''}">${icon('calendar')}Leave / absence${lv ? ' ●' : ''}</button><button type="button" data-etab="time" class="${tab === 'time' ? 'on' : ''}">${icon('clock')}Check-in / out</button></div>
        <div data-pane="leave" ${tab === 'leave' ? '' : 'hidden'}>
          <div class="form-grid ap-form">
            <label class="field span2"><span>Type of leave *</span><select class="select" name="lv_kind">${types.concat(lv && !types.some(t => t.key === lv.kind) ? [tOf(lv.kind)] : []).map(t => `<option value="${esc(t.key)}" ${t.key === cur.kind ? 'selected' : ''}>${esc(t.label)}${t.paid === false ? ' (unpaid)' : ''}</option>`).join('')}</select></label>
            <label class="field"><span>From *</span><input class="input" type="date" name="lv_from" value="${cur.date_from}"></label>
            <label class="field"><span>Until (last day) *</span><input class="input" type="date" name="lv_to" value="${cur.date_to}" min="${cur.date_from}"></label>
            <div class="span2 small muted" id="lvDays"></div>
            <label class="field span2"><span class="ap-switch"><input type="checkbox" name="lv_paid" ${cur.paid ? 'checked' : ''}><span></span>Paid leave</span><small>Shown on the sheet and in the reports; payroll amounts are not changed automatically.</small></label>
            <div class="span2 ap-cert" id="lvCert">
              <label class="field"><span>Medical certificate</span><select class="select" name="lv_cert">${CERT.map(([k, l]) => `<option value="${k}" ${k === cur.cert_status ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
              <label class="field"><span>Attach (optional)</span><input class="input" type="file" name="lv_file" accept="application/pdf,image/*" multiple><small>PDF or photo, up to 5 MB each</small></label>
            </div>
            <label class="field span2"><span>Reason / notes${cur.kind === 'other' ? ' *' : ''}</span><input class="input" name="lv_reason" value="${esc(cur.reason || '')}" placeholder="e.g. annual leave to home country, flu — clinic visit"></label>
          </div>
          ${lv && lv.files.length ? `<div class="ap-files"><b>Attached</b>${lv.files.map(f => `<div class="ap-file"><span>${icon(f.mime === 'application/pdf' ? 'pdf' : 'doc')}${esc(f.file_name)} <small class="muted">${(f.size / 1024).toFixed(0)} KB · ${esc(f.uploaded_by || '')} ${when(f.uploaded_at)}</small></span><button type="button" class="btn btn-xs" data-fopen="${f.id}">View</button><button type="button" class="btn btn-xs btn-ghost" data-fdel="${f.id}">Remove</button></div>`).join('')}</div>` : ''}
          ${lv ? `<p class="muted small">Entered by ${esc(lv.created_by || '')} ${when(lv.created_at)}${lv.updated_by && lv.updated_at !== lv.created_at ? ` · changed by ${esc(lv.updated_by)} ${when(lv.updated_at)}` : ''}</p>` : '<p class="muted small">Every working day in this period shows the leave instead of “Absent” (Sundays and public holidays stay paid days off). If the employee checks in on one of these days, the times are shown.</p>'}
        </div>
        <div data-pane="time" ${tab === 'time' ? '' : 'hidden'}>${reviewHtml}
          <div class="form-grid ap-form">
            <label class="field"><span>Check in (date &amp; time)</span><input class="input mono" type="datetime-local" name="in" value="${inV}" min="${date}T00:00" max="${date}T23:59"></label>
            <label class="field"><span>Check out (date &amp; time)</span><input class="input mono" type="datetime-local" name="out" value="${outV}" min="${date}T00:00" max="${maxOut}"></label>
            ${filled ? `<div class="span2 small ap-fillnote">${icon('info')}No attendance on ${dmy(date)} — the working hours ${esc(ws)} – ${esc(we)} are filled in. Change them if needed, enter the reason and save.</div>` : ''}
            <div class="span2 ap-calc" id="atCalc"></div>
            <label class="field span2"><span>Reason for the change *</span><input class="input" name="reason" placeholder="e.g. forgot the phone — confirmed by the manager"></label></div>
          <p class="muted small">Leave both empty to remove the attendance of this day. The original phone check-ins are never changed; every change is kept with the old and new times, the reason and your name.</p>
          <div class="ap-cellinfo">
            <h4>From the phone</h4>${info.events.length ? `<ul>${info.events.map(x => `<li><b>${x.kind === 'in' ? 'Check in' : 'Check out'}</b> ${when(x.at)} · ${x.distance_m != null ? Math.round(x.distance_m) + ' m from the office' : ''}${x.accuracy_m ? ` · ±${Math.round(x.accuracy_m)} m` : ''}${x.lat ? ` · <a href="https://www.google.com/maps?q=${x.lat},${x.lng}" target="_blank" rel="noopener">map</a>` : ''}</li>`).join('')}</ul>` : '<p class="muted small">No check-in / check-out from the phone.</p>'}
            ${info.refused.length ? `<h4>Refused attempts</h4><ul>${info.refused.map(x => `<li>${when(x.at)} · ${esc(x.kind || '')} · ${esc(x.reason)}</li>`).join('')}</ul>` : ''}
            ${info.corrections.length ? `<h4>Changes</h4><ul>${info.corrections.map(x => `<li>${when(x.at)} · ${esc(x.by_user || '')}: in ${hhmm(x.old_in) || '—'} → ${hhmm(x.new_in) || '—'}, out ${hhmm(x.old_out) || '—'} → ${hhmm(x.new_out) || '—'} · ${esc(x.reason)}</li>`).join('')}</ul>` : ''}</div>
        </div>`,
      foot: `<button class="btn" data-close>Cancel</button><span class="spacer"></span><button class="btn btn-ghost" id="atClear">${tab === 'leave' ? 'Remove leave' : 'Remove attendance'}</button><button class="btn btn-primary" id="atSave">${icon('check')}${tab === 'leave' ? (lv ? 'Save leave' : 'Mark leave') : 'Save'}</button>`,
      onOpen: m => {
        let cur2 = tab;
        const foot = () => { $('#atSave', m).innerHTML = PCRAed.mark(`${icon('check')}${cur2 === 'leave' ? (lv ? 'Save leave' : 'Mark leave') : 'Save'}`); $('#atClear', m).textContent = cur2 === 'leave' ? 'Remove leave' : 'Remove attendance'; $('#atClear', m).hidden = cur2 === 'leave' && !lv; };
        const calc = () => { const i = $('[name=in]', m).value, o = $('[name=out]', m).value, lh = i ? Att.lateH(i.slice(11), date) : 0, eh = o && o.slice(0, 10) === date ? Att.earlyH(o.slice(11), date) : 0;
          const hrs = i && o ? (new Date(o) - new Date(i)) / 3600000 : null;
          $('#atCalc', m).innerHTML = PCRAed.mark(`${hrs != null ? `<span>${hrs > 0 ? hrs.toFixed(2) + ' h worked' : '<b class="ap-bad">check-out before check-in</b>'}</span>` : ''}${lh ? `<span class="ap-warn">${lh} h late</span>` : i ? '<span>on time</span>' : ''}${eh ? `<span class="ap-warn">${eh} h early</span>` : ''}`); };
        const lvInfo = () => { const k = $('[name=lv_kind]', m).value, t = tOf(k), f = $('[name=lv_from]', m).value, to = $('[name=lv_to]', m).value;
          $('#lvCert', m).hidden = !(t.cert || k === 'sick' || ($('[name=lv_cert]', m).value !== 'none'));
          $('[name=lv_to]', m).min = f;
          if (f && to && to >= f) { let n = 0, wd = 0; for (let d = new Date(f + 'T12:00:00'); d <= new Date(to + 'T12:00:00'); d.setDate(d.getDate() + 1)) { n++; const iso = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; const dw = (d.getDay() + 6) % 7 + 1; if ((cs.work_days || [1, 2, 3, 4, 5, 6]).map(Number).includes(dw) && !(Att.G.dayBy[iso] && Att.G.dayBy[iso].off_kind && Att.G.dayBy[iso].off_kind !== 'weekly')) wd++; }
            $('#lvDays', m).textContent = `${U.plural(n, 'day')} (${U.plural(wd, 'working day')}) · ${dmy(f)} – ${dmy(to)}`; } else $('#lvDays', m).textContent = ''; };
        bindM(m, 'input', e => { calc(); if (e.target.name && e.target.name.startsWith('lv_')) lvInfo(); });
        bindM(m, 'change', e => { if (e.target.name === 'lv_kind') { const t = tOf(e.target.value); $('[name=lv_paid]', m).checked = t.paid !== false; if (t.cert && $('[name=lv_cert]', m).value === 'none') $('[name=lv_cert]', m).value = 'pending'; } lvInfo(); });
        bindM(m, 'click', async e => {
          const rvb = e.target.closest('#atApprove, #atReject'); if (rvb) {
            const decision = rvb.id === 'atApprove' ? 'approved' : 'rejected', outV2 = $('[name=rv_out]', m).value, note = $('[name=rv_note]', m).value.trim();
            if (decision === 'rejected' && outV2 && outV2 === dl(dy.out_at, '') && !(await Modal.confirm('Remove the check-out?', 'To reject, enter the correct check-out time. Press Remove to reject it with no check-out for this day.', 'Remove', true))) return;
            busy(rvb, true, decision === 'approved' ? 'Approving…' : 'Rejecting…');
            try { await API.call('ap_att_out_review', { p_staff: sid, p_date: date, p_decision: decision, p_out: decision === 'rejected' && outV2 === dl(dy.out_at, '') ? '' : outV2, p_note: note });
              Modal.close(); Toast.ok(decision === 'approved' ? 'Check-out approved' : 'Check-out rejected', `${s.name} · ${dmy(date)}`); await Att.load(); }
            catch (err) { busy(rvb, false); Toast.err('Not saved', err.message); }
            return;
          }
          const tb = e.target.closest('[data-etab]'); if (tb) { cur2 = tb.dataset.etab; $$('[data-etab]', m).forEach(b => b.classList.toggle('on', b === tb)); $$('[data-pane]', m).forEach(p => { p.hidden = p.dataset.pane !== cur2; }); foot(); return; }
          const fo = e.target.closest('[data-fopen]'); if (fo) { try { const f = await API.call('ap_leave_file_get', { p_file: Number(fo.dataset.fopen) }); const u = URL.createObjectURL(new Blob([await Files.bytes(f, 'b64')], { type: f.mime })); window.open(u, '_blank'); } catch (err) { Toast.err(err.message); } return; }
          const fd = e.target.closest('[data-fdel]'); if (fd) { if (!(await Modal.confirm('Remove this file?', 'It is kept in the log but no longer shown.', 'Remove', true))) return Att.edit(sid, date, 'leave');
            try { await API.call('ap_leave_file_remove', { p_file: Number(fd.dataset.fdel) }); Toast.ok('File removed'); await Att.load(); } catch (err) { Toast.err(err.message); } return Att.edit(sid, date, 'leave'); }
        });
        calc(); lvInfo(); foot();
        const saveTime = async (inV2, outV2, btn) => {
          const reason = $('[name=reason]', m).value.trim(); if (!reason) { Toast.warn('Enter the reason for the change.'); $('[name=reason]', m).focus(); return; }
          busy(btn, true, 'Saving…');
          try { await API.call('ap_att_set', { p_staff: sid, p_date: date, p_in: inV2, p_out: outV2, p_reason: reason }); Modal.close(); Toast.ok('Attendance saved', `${s.name} · ${dmy(date)}`); await Att.load(); }
          catch (err) { busy(btn, false); Toast.err('Not saved', err.message); }
        };
        const saveLeave = async btn => {
          const files = Array.from(($('[name=lv_file]', m) || {}).files || []);
          const big = files.find(f => f.size > 5 * 1024 * 1024); if (big) return Toast.warn(`${big.name} is larger than 5 MB.`);
          busy(btn, true, 'Saving…');
          try {
            const lt = $('[name=lv_kind]', m).value, data = { staff_id: sid, kind: lt, date_from: $('[name=lv_from]', m).value, date_to: $('[name=lv_to]', m).value || $('[name=lv_from]', m).value,
              paid: $('[name=lv_paid]', m).checked, reason: $('[name=lv_reason]', m).value.trim(), cert_status: $('#lvCert', m).hidden ? 'none' : $('[name=lv_cert]', m).value };
            const saved = await API.call('ap_leave_set', { p_id: lv ? lv.id : null, p_data: data });
            for (const f of files) { const b = new Uint8Array(await f.arrayBuffer()); await API.call('ap_leave_file_add', { p_leave: saved.id, p_name: f.name, p_mime: f.type || (/\.pdf$/i.test(f.name) ? 'application/pdf' : 'image/jpeg'), p_b64: b64(b) }); }
            if (files.length) Files.sweep({ force: true });   // the certificate goes on to the private file storage
            Modal.close(); Toast.ok(lv ? 'Leave saved' : 'Leave marked', `${s.name} · ${saved.label} · ${dmy(saved.date_from)} – ${dmy(saved.date_to)}${files.length ? ` · ${U.plural(files.length, 'file')}` : ''}`); await Att.load();
          } catch (err) { busy(btn, false); Toast.err('Not saved', err.message); }
        };
        $('#atSave', m).onclick = e => cur2 === 'leave' ? saveLeave(e.currentTarget) : saveTime($('[name=in]', m).value, $('[name=out]', m).value, e.currentTarget);
        $('#atClear', m).onclick = async e => {
          if (cur2 !== 'leave') return saveTime('', '', e.currentTarget);
          const v = await ask(`Remove ${esc(lv.label)}`, `<p>${dmy(lv.date_from)} – ${dmy(lv.date_to)} (${U.plural(lv.days, 'day')}). The working days become “Absent” again unless there is attendance. It stays in the log.</p><label class="field"><span>Why *</span><input class="input" name="reason"></label>`, 'Remove leave');
          if (!v) return Att.edit(sid, date, 'leave');
          try { await API.call('ap_leave_cancel', { p_id: lv.id, p_reason: v.reason }); Toast.ok('Leave removed'); await Att.load(); } catch (err) { Toast.err(err.message); Att.edit(sid, date, 'leave'); }
        };
      } });
  },
  leaveOn(sid, date) { return (Att.G.leaves || []).find(l => l.staff_id === sid && l.date_from <= date && l.date_to >= date) || null; },
  leaveTypes(all) { const t = ((Att.G && Att.G.settings) || S.settings || {}).leave_types || []; return all ? t : t.filter(x => x.active !== false); },
  async day(date) {
    const d = Att.G.dayBy[date]; if (!d) return;
    const hol = d.off_kind && d.off_kind !== 'weekly';
    if (d.off_kind === 'weekly') {
      return Modal.open({ title: `${WD[d.dow]} ${dmy(date)}`, sub: 'Weekly day off (paid)', size: 'narrow',
        body: `<p>${esc(d.off_reason)}: nobody is counted absent; anybody who checks in is shown as working on a day off.</p><p class="muted small">The weekly days off follow the working days in Settings (Monday – Saturday).</p>`,
        foot: '<button class="btn" data-close>Close</button>' });
    }
    if (hol) {
      const v = await ask(`${WD[d.dow]} ${dmy(date)} · ${esc(offKind(d.off_kind))}`, `<p><b>${esc(d.off_reason)}</b> — a paid day off for everybody${d.off_by ? ` (set by ${esc(d.off_by)})` : ''}.</p>
        <p class="muted small">Make it a working day again? Employees without a check-in will then count as absent.</p><label class="field"><span>Why (optional)</span><input class="input" name="reason"></label>`, 'Make it a working day');
      if (!v) return;
      try { await API.call('ap_holiday_clear', { p_date: date, p_reason: v.reason }); Toast.ok('Working day again', dmy(date)); await Att.load(); } catch (e) { Toast.err(e.message); }
      return;
    }
    const v = await ask(`Day off · ${WD[d.dow]} ${dmy(date)}`, `<div class="form-grid ap-form">
        <label class="field span2"><span>Type *</span><select class="select" name="kind">${OFF_KINDS.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>
        <label class="field span2"><span>Reason *</span><input class="input" name="reason" placeholder="e.g. UAE National Day, Eid Al Fitr (announced by the government)"></label>
        <label class="field"><span>From</span><input class="input" type="date" name="from" value="${date}" readonly></label>
        <label class="field"><span>Until (for more days)</span><input class="input" type="date" name="to" value="${date}" min="${date}"></label></div>
      <p class="muted small">A paid day off for everybody: nobody is counted absent. Anybody who checks in that day is shown as working on a day off.</p>`, 'Mark as day off');
    if (!v) return;
    try { const r = await API.call('ap_holiday_set', { p_from: date, p_to: v.to || date, p_kind: v.kind, p_reason: v.reason }); Toast.ok('Day off saved', `${U.plural(r.days, 'day')} · ${v.reason}`); await Att.load(); }
    catch (e) { Toast.err('Not saved', e.message); }
  },

  /* ----------------------------- reports: one model → print, PDF, Excel ----------------------------- */
  model(G, person) {
    const st = person ? [person] : G.staff;
    const title = person ? `Attendance — ${person.name}` : 'Attendance sheet', sub = `${monLabel(Att.month)} · ${dmy(G.from)} – ${dmy(G.to)}`;
    if (person) {
      const head = [['Date', 'Day', 'Check in', 'Check out', 'Hours', 'Late (h)', 'Early (h)', 'Status', 'Remarks']];
      const body = G.days.map(d => { const r = (G.cell[person.id] || {})[d.date], p = Att.pair(r, d, G, person.id);
        const c = [{ t: dmy(d.date) }, { t: WD[d.dow] }];
        if (p.one) c.push({ t: p.text, cls: p.cls, span: 2 }); else c.push({ t: p.a.text, cls: p.a.cls }, { t: p.b.text, cls: p.b.cls });
        c.push({ t: r && r.hours != null ? Number(r.hours).toFixed(2) : '' }, { t: r && r.late_h ? String(r.late_h) : '', cls: r && r.late_h ? 'late' : '' }, { t: r && r.early_h ? String(r.early_h) : '', cls: r && r.early_h ? 'early' : '' },
          { t: r ? (ST_LABEL[r.status] || [r.status])[0] : '' }, { t: [d.off_kind ? d.off_reason : '', r && r.leave ? `${r.leave.label}${r.leave.reason ? ': ' + r.leave.reason : ''}` : '', r && r.corrected ? 'Changed: ' + r.note : ''].filter(Boolean).join(' · ') });
        return { off: !!d.off_kind, cells: c }; });
      const m = person.summary || {};
      const foot = [[{ t: 'Total', span: 2 }, { t: `${m.present || 0} present · ${m.leave || 0} leave · ${m.absent || 0} absent · ${m.off || 0} paid off`, span: 2 }, { t: Number(m.hours || 0).toFixed(2) }, { t: `${m.late_hours || 0}` }, { t: `${m.early_hours || 0}` }, { t: `${m.late || 0} late days · ${m.early || 0} early days`, span: 2 }]];
      return { title, sub, person, head, body, foot, cols: 9 };
    }
    const head = [[{ t: 'Date', rows: 2 }, ...st.map(s => ({ t: s.name, span: 2 }))], [...st.flatMap(() => [{ t: 'In' }, { t: 'Out' }])]];
    const body = G.days.map(d => ({ off: !!d.off_kind, cells: [{ t: `${d.date.slice(8)} ${WD[d.dow]}${d.off_kind ? ' — ' + (d.off_kind === 'weekly' ? 'Paid off' : d.off_reason) : ''}` },
      ...st.flatMap(s => { const p = Att.pair((G.cell[s.id] || {})[d.date], d, G, s.id); return p.one ? [{ t: p.text, cls: p.cls, span: 2 }] : [{ t: p.a.text, cls: p.a.cls }, { t: p.b.text, cls: p.b.cls }]; })] }));
    const foot = Att.sumRows(st).map(([l, f]) => [{ t: l }, ...st.map(s => ({ t: String(f(s)), span: 2 }))]);
    return { title, sub, head, body, foot, cols: 1 + st.length * 2, staff: st };
  },
  async report(k) {
    const G = Att.G; if (!G) return;
    const person = Att.person ? G.staff.find(s => s.id === Att.person) : null;
    const base = person ? `attendance_${person.name.replace(/\W+/g, '_')}_${Att.month}` : `attendance_${Att.month}`;
    if (k === 'print') return Att.print([Att.model(G, person)]);
    if (k === 'pdf') return Att.pdf([Att.model(G, person)], base + '.pdf');
    if (k === 'xlsx') return Att.xlsx([Att.model(G, person)], base + '.xlsx');
    if (k === 'd-people') return Att.pdf((person ? [person] : G.staff).map(s => Att.model(G, s)), (person ? base : `attendance_employees_${Att.month}`) + '.pdf');
    if (k === 'd-sum') return Att.pdf([Att.summaryModel(G)], `attendance_summary_${Att.month}.pdf`);
    if (k === 'd-log') return Att.workbook(G, base + '_detailed.xlsx');
  },
  summaryModel(G) {
    const head = [['Employee Unique ID', 'Employee', 'Working days', 'Present', 'Late days', 'Late hours', 'Early days', 'Early hours', 'Absent', 'Leave (paid / unpaid)', 'Paid off', 'Missing in/out', 'Hours worked']];
    const body = G.staff.map(s => { const m = s.summary || {}; return { cells: [s.emp_uid, s.name, m.workdays || 0, m.present || 0, m.late || 0, m.late_hours || 0, m.early || 0, m.early_hours || 0, m.absent || 0, `${m.leave || 0} (${m.paid_leave || 0} / ${m.unpaid_leave || 0})`, m.off || 0, m.incomplete || 0, Number(m.hours || 0).toFixed(2)].map((t, i) => ({ t: String(t), cls: (i === 4 || i === 5) && Number(t) ? 'late' : (i === 8 && Number(t) ? 'abs' : '') })) }; });
    return { title: 'Attendance summary', sub: `${monLabel(Att.month)} · ${dmy(G.from)} – ${dmy(G.to)}`, head, body, foot: [], cols: 13 };
  },
  cellHtml(c, tag = 'td') { const o = typeof c === 'string' ? { t: c } : c; return `<${tag}${o.span ? ` colspan="${o.span}"` : ''}${o.rows ? ` rowspan="${o.rows}"` : ''} class="${o.cls || ''}">${esc(o.t)}</${tag}>`; },
  print(models) {
    const w = window.open('', '_blank'); if (!w) return Toast.warn('Allow pop-ups to print.');
    const wide = Math.max(...models.map(m => m.cols)) > 12;
    w.document.write(PCRAed.mark(`<!DOCTYPE html><html><head><title>${esc(models[0].title)}</title><style>${PCRAed.CSS}
      @page{size:${wide ? 'A3' : 'A4'} landscape;margin:9mm}body{font-family:Arial,sans-serif;color:#0f172a;font-size:${wide ? 8 : 9.5}px;margin:0}
      h1{font-size:16px;margin:0}.sub{color:#475569;margin:2px 0 8px;font-size:11px}.hd{display:flex;gap:12px;align-items:center;border-bottom:2px solid #cc1414;padding-bottom:6px;margin-bottom:8px}.hd img{height:46px;width:46px;object-fit:contain}
      table{border-collapse:collapse;width:100%;page-break-inside:auto}th,td{border:1px solid #cbd5e1;padding:2px 4px;text-align:center;white-space:nowrap}thead th{background:#e2e8f0}
      tbody th,tbody td:first-child,tfoot th,tfoot td:first-child{text-align:left}tbody th{font-weight:normal;width:1%;white-space:nowrap}tr{page-break-inside:avoid}tr.off td,tr.off th{background:#f1f5f9;color:#64748b}
      .late{background:#fef3c7}.early{background:#ffedd5}.abs{background:#fee2e2;color:#991b1b}.lv{background:#ede9fe;color:#5b21b6}.lv.unpaid{background:#f5f3ff;color:#7c2d12}.miss{color:#b45309}.off{color:#64748b}.cor{text-decoration:underline dotted}
      tfoot td,tfoot th{background:#f8fafc;font-weight:bold}.pb{page-break-after:always}.lg{color:#64748b;font-size:9px;margin-top:6px}</style></head><body>
      ${models.map((m, i) => `<div class="${i < models.length - 1 ? 'pb' : ''}"><div class="hd"><img src="${new URL(ROOT + 'assets/brand/pcr/pcr_logo.png', location.href).href}" alt=""><div><h1>${esc(m.title)}</h1><div class="sub">Premium Car Rentals · ${esc(m.sub)}</div></div></div>
        <table><thead>${m.head.map((r, ri) => `<tr>${r.map(c => Att.cellHtml(typeof c === 'string' ? { t: c } : c, 'th')).join('')}</tr>`).join('')}</thead>
        <tbody>${m.body.map(r => `<tr class="${r.off ? 'off' : ''}">${r.cells.map((c, ci) => Att.cellHtml(c, ci === 0 && !m.person ? 'th' : 'td')).join('')}</tr>`).join('')}</tbody>
        ${m.foot.length ? `<tfoot>${m.foot.map(r => `<tr>${r.map(c => Att.cellHtml(c)).join('')}</tr>`).join('')}</tfoot>` : ''}</table>
        <div class="lg">${esc(Hours.rule(Att.monthDays()))} · (+1h) late, (-1h) early · OFF = paid day off · printed ${esc(when(new Date().toISOString()))} by ${esc(S.me.username || '')}</div></div>`).join('')}
      <script>window.onload=function(){setTimeout(function(){window.print()},300)}<\/script></body></html>`));
    w.document.close();
  },
  async pdf(models, name) {
    await PCR.Libs.load('pdf');
    const cols = Math.max(...models.map(m => m.cols));
    const doc = new window.jspdf.jsPDF({ orientation: 'landscape', unit: 'pt', format: cols > 13 ? 'a3' : 'a4' });
    const FILL = { late: [254, 243, 199], early: [255, 237, 213], abs: [254, 226, 226], off: [241, 245, 249], lv: [237, 233, 254] };
    models.forEach((m, i) => {
      if (i) doc.addPage();
      const y = PCR.Exporter.pdfHeader(doc, m.title, m.sub);
      const cv = c => { const o = typeof c === 'string' ? { t: c } : c; return { content: PCR.Exporter.ascii ? PCR.Exporter.ascii(o.t) : o.t, colSpan: o.span || 1, rowSpan: o.rows || 1, _cls: o.cls || '' }; };
      doc.autoTable({ startY: y, head: m.head.map(r => r.map(cv)), body: m.body.map(r => r.cells.map(cv).map(c => Object.assign(c, { _off: r.off }))), foot: m.foot.map(r => r.map(cv)),
        theme: 'grid', margin: { left: 24, right: 24 }, styles: { fontSize: cols > 20 ? 5.5 : cols > 13 ? 6.5 : 7.5, cellPadding: 2, halign: 'center', lineColor: [203, 213, 225], lineWidth: .4, textColor: [15, 23, 42] },
        headStyles: { fillColor: [226, 232, 240], textColor: [15, 23, 42], fontStyle: 'bold' }, footStyles: { fillColor: [248, 250, 252], textColor: [15, 23, 42], fontStyle: 'bold' },
        columnStyles: { 0: { halign: 'left' } }, showFoot: 'lastPage',
        didParseCell: h => { const raw = h.cell.raw || {}; if (h.section !== 'body') return; const cls = String(raw._cls || '');
          const f = /\blv\b/.test(cls) ? FILL.lv : cls.includes('abs') ? FILL.abs : cls.includes('late') ? FILL.late : cls.includes('early') ? FILL.early : (raw._off || cls.includes('off')) ? FILL.off : null;
          if (f) h.cell.styles.fillColor = f; if (cls.includes('abs')) h.cell.styles.textColor = [153, 27, 27]; if (cls.includes('miss')) h.cell.styles.textColor = [180, 83, 9]; } });
    });
    PCR.Exporter.pdfFooter(doc); doc.save(name); Toast.ok('PDF downloaded', name);
  },
  async xlsx(models, name) {
    await PCR.Libs.load('xlsx');
    const wb = XLSX.utils.book_new();
    models.forEach((m, i) => XLSX.utils.book_append_sheet(wb, Att.sheetOf(m), (m.person ? m.person.name : 'Attendance ' + Att.month).replace(/[\\/?*[\]:]/g, '').slice(0, 31) || 'Sheet' + (i + 1)));
    XLSX.writeFile(wb, name, { compression: true }); Toast.ok('Excel downloaded', name);
  },
  sheetOf(m) {
    const aoa = [[m.title], [`Premium Car Rentals · ${m.sub}`], []], merges = [], start = 3;
    const put = (rows, offset) => rows.forEach((r, ri) => { const out = []; let c = 0;
      if (offset === start + 1 && m.head.length === 2 && m.head[0][0] && m.head[0][0].rows) { out.push(''); c = 1; }   // under the 2-row "Date"
      r.forEach(cell => { const o = typeof cell === 'string' ? { t: cell } : cell; out[c] = o.t;
        if ((o.span || 1) > 1) { merges.push({ s: { r: offset + ri, c }, e: { r: offset + ri, c: c + o.span - 1 } }); for (let k = 1; k < o.span; k++) out[c + k] = ''; }
        if ((o.rows || 1) > 1) merges.push({ s: { r: offset + ri, c }, e: { r: offset + ri + o.rows - 1, c } });
        c += o.span || 1; });
      aoa[offset + ri] = out; });
    put([m.head[0]], start); if (m.head[1]) put([m.head[1]], start + 1);
    const b0 = start + m.head.length; put(m.body.map(r => r.cells), b0); put(m.foot, b0 + m.body.length);
    aoa.push([], [`${Hours.rule(Att.monthDays())} · OFF = paid day off`]);
    const ws = XLSX.utils.aoa_to_sheet(aoa); ws['!merges'] = merges;
    ws['!cols'] = Array.from({ length: m.cols }, (_, i) => ({ wch: i === 0 ? (m.person ? 12 : 26) : m.person && i === 8 ? 40 : 12 }));
    ws['!freeze'] = { xSplit: 1, ySplit: b0 };
    return ws;
  },
  async workbook(G, name) {
    await PCR.Libs.load('xlsx');
    const wb = XLSX.utils.book_new(), add = (rows, title) => { const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ '': 'Nothing this month' }]);
      const keys = Object.keys(rows[0] || { '': '' }); ws['!cols'] = keys.map(k => ({ wch: Math.min(50, Math.max(10, k.length + 2, ...rows.slice(0, 300).map(r => String(r[k] == null ? '' : r[k]).length + 1))) })); XLSX.utils.book_append_sheet(wb, ws, title); };
    add(G.staff.map(s => { const m = s.summary || {}; return { 'Employee Unique ID': s.emp_uid, Employee: s.name, 'Working days': m.workdays || 0, Present: m.present || 0, 'Late days': m.late || 0, 'Late hours': m.late_hours || 0,
      'Early days': m.early || 0, 'Early hours': m.early_hours || 0, Absent: m.absent || 0, 'Leave days': m.leave || 0, 'Paid leave': m.paid_leave || 0, 'Unpaid leave': m.unpaid_leave || 0,
      'Leave by type': Object.entries(m.leave_by || {}).map(([k, v]) => `${k} ${v}`).join(', '), 'Paid off': m.off || 0, 'Missing in/out': m.incomplete || 0, 'Hours worked': Number(m.hours || 0) }; }), 'Summary');
    add(G.rows.map(r => ({ 'Employee Unique ID': r.emp_uid, Employee: r.name, Date: dmy(r.date), Day: WD[(G.dayBy[r.date] || {}).dow || 0], Status: (ST_LABEL[r.status] || [r.status])[0],
      'Day off': r.off_kind ? `${offKind(r.off_kind)} — ${r.off_reason}` : '', Leave: r.leave ? `${r.leave.label}${r.leave.paid ? '' : ' (unpaid)'}` : '', 'Leave reason': r.leave ? r.leave.reason || '' : '',
      Certificate: r.leave && r.leave.cert !== 'none' ? CERT_TXT[r.leave.cert] : '', 'Check in': hhmm(r.in_at), 'Check out': r.out_at ? (r.out_at.slice(0, 10) !== r.date ? dmy(r.out_at.slice(0, 10)) + ' ' : '') + hhmm(r.out_at) : '',
      Hours: r.hours != null ? Number(r.hours) : '', 'Late (h)': r.late_h || 0, 'Early (h)': r.early_h || 0, 'Late (min after start)': r.late_min || 0,
      'In: m from office': r.in_distance != null ? Math.round(r.in_distance) : '', 'Out: m from office': r.out_distance != null ? Math.round(r.out_distance) : '', 'Changed by hand': r.corrected ? 'Yes' : '', Note: r.note || '' })), 'Daily log');
    add((G.leaves || []).map(l => ({ 'Employee Unique ID': l.emp_uid, Employee: l.staff_name, Type: l.label, From: dmy(l.date_from), Until: dmy(l.date_to), Days: l.days, Paid: l.paid ? 'Yes' : 'No',
      Certificate: l.cert_status === 'none' ? '' : CERT_TXT[l.cert_status], Files: l.files.length, Reason: l.reason || '', 'Entered by': l.created_by || '' })), 'Leaves');
    add(G.days.filter(d => d.off_kind).map(d => ({ Date: dmy(d.date), Day: WD[d.dow], Type: offKind(d.off_kind), Reason: d.off_reason, 'Set by': d.off_by || '' })), 'Days off');
    add(G.corrections.map(x => ({ Date: dmy(x.work_date), Employee: (S.staff.find(s => s.id === x.staff_id) || {}).name || '', 'Was in': hhmm(x.old_in_l), 'Was out': hhmm(x.old_out_l), 'Now in': hhmm(x.new_in_l), 'Now out': hhmm(x.new_out_l), Reason: x.reason, By: x.by_user || '', When: when(x.at_l) })), 'Changes');
    add(G.refused.map(a => ({ When: when(a.at), Employee: a.name || 'unknown device', Kind: a.kind || '', Reason: a.reason, 'Distance (m)': a.distance_m != null ? Math.round(a.distance_m) : '', 'Accuracy (m)': a.accuracy_m != null ? Math.round(a.accuracy_m) : '' })), 'Refused attempts');
    XLSX.utils.book_append_sheet(wb, Att.sheetOf(Att.model(G, null)), 'Sheet');
    XLSX.writeFile(wb, name, { compression: true }); Toast.ok('Detailed workbook downloaded', name);
  }
};

const tm = s => { if (!s) return '—'; const m = /(\d{2}):(\d{2})/.exec(dz(s).slice(10)); return m ? `${m[1]}:${m[2]}` : '—'; };

/* =============================== payroll =============================== */
const Pay = {
  month: null,
  async render(el, parts) {
    if (parts && parts[0] && /^\d{4}-\d{2}$/.test(parts[0])) Pay.month = parts[0];
    Pay.month = Pay.month || monthISO();
    el.innerHTML = PCRAed.mark(`<div class="card ap-bar"><label class="field"><span>Payroll month</span><input class="input input-sm" type="month" id="pyMonth" value="${Pay.month}"></label><span class="spacer"></span><div id="pyActs" class="btn-group"></div></div><div id="pyBody">${Skel ? Skel.panel(4) : ''}</div>`);
    $('#pyMonth', el).onchange = e => { if (/^\d{4}-\d{2}$/.test(e.target.value)) { Pay.month = e.target.value; Pay.load(el); } };
    await Pay.load(el);
  },
  async load(el) {
    const run = Pay.run = await API.call('ap_payroll_get', { p_month: `${Pay.month}-01` });
    const draft = !run || run.status === 'draft', box = $('#pyBody', el);
    $('#pyActs', el).innerHTML = PCRAed.mark(`${draft ? `<button class="btn btn-sm" data-p="prep">${icon('users')}${run ? 'Add / refresh employees' : 'Prepare payroll'}</button>` : ''}
      ${run && draft && run.count ? `<button class="btn btn-sm" data-p="recalc" title="Work out the pay for days off and the late / early / absent / unpaid-leave deductions again from the attendance">${icon('refresh')}Recalculate overtime &amp; deductions</button>` : ''}
      ${run && run.count ? `<button class="btn btn-sm" data-p="dedrep">${icon('doc')}Deduction details</button>` : ''}
      ${run && run.count ? `<button class="btn btn-sm btn-primary" data-p="review">${icon('xls')}Bank report (SIF)</button>` : ''}
      ${run && draft && run.count ? `<button class="btn btn-sm" data-p="final">${icon('lock')}Finalize</button>` : ''}
      ${run && draft ? `<button class="btn btn-sm btn-ghost ap-bad" data-p="delete" title="Delete this draft payroll">${icon('trash')}Delete draft</button>` : ''}`);
    if (!run) box.innerHTML = PCRAed.mark(`<div class="card empty-state ap-mt"><h3>No payroll for ${monLabel(Pay.month)} yet</h3><p>Prepare it: every active employee gets a line from their salary structure and their attendance for the month. You can edit every value before you finalize.</p><button class="btn btn-primary" data-p="prep">${icon('users')}Prepare payroll</button></div>`);
    else {
      const lines = run.lines || [];
      box.innerHTML = PCRAed.mark(`<div class="kpis ap-kpis ap-mt">
          ${kpi(run.status === 'finalized' ? 't-green' : 't-amber', run.status === 'finalized' ? 'lock' : 'edit', 'Status', run.status === 'finalized' ? 'Finalized' : 'Draft', run.status === 'finalized' ? `${when(run.finalized_at)} · ${esc(run.finalized_by || '')}` : 'editable')}
          ${kpi('t-indigo', 'users', 'Employees', U.int(lines.length), monLabel(Pay.month))}
          ${kpi('t-teal', 'wallet', 'Net salary (to the bank)', `<small>${PCRAed.SYM}</small>${money(run.line_total)}`, `gross AED ${money(run.gross_total ?? run.line_total)}${Number(run.ot_total) ? ` (overtime AED ${money(run.ot_total)})` : ''} · deductions AED ${money(run.ded_total || 0)}`)}
          ${kpi('t-rose', 'clock', 'Deductions', `<small>${PCRAed.SYM}</small>${money(run.ded_total || 0)}`, `${lines.filter(l => Number(l.deduction) > 0).length} employee(s) · late / early / absent / unpaid leave`)}
          ${kpi('t-sky', 'download', 'SIF downloads', U.int(run.export_count || 0), run.exported_at ? when(run.exported_at) : 'not downloaded yet')}</div>
        ${run.status === 'finalized' ? `<div class="notice ap-mb">${icon('lock')}<span>Finalized — these values are frozen (salary changes made later do not touch them). The SIF can be downloaded again at any time.</span></div>` : `<div class="notice amber ap-mb">${icon('info')}<span>Draft: deductions are worked out from the attendance — late check-in / early check-out per hour (total salary ÷ days ÷ 10), absent and unpaid-leave days per day (total salary ÷ days). Click a line to see or change its deductions. Hours worked on a Sunday or public holiday are added as overtime (hours × rate per hour); other agreed overtime is entered on the line. Finalize when it is right.</span></div>
        ${lines.some(l => (l.ded_meta || {}).pending_out) ? `<div class="notice amber ap-mb">${icon('alert')}<span>Some check-outs outside the office are still waiting for approval — the deductions use the recorded times. Approve or reject them in Attendance, then press “Recalculate deductions”.</span></div>` : ''}
        ${draft && lines.some(l => l.ded_meta && l.ded_meta.counted_to && l.ded_meta.counted_to < l.pay_end) ? `<div class="notice ap-mb">${icon('info')}<span>The attendance was counted up to ${dmy(lines.find(l => l.ded_meta && l.ded_meta.counted_to).ded_meta.counted_to)}. Press “Recalculate deductions” after the month ends so the last days are included.</span></div>` : ''}
        ${draft && lines.some(l => !l.ded_meta || !l.ded_meta.calc_at) ? `<div class="notice ap-mb">${icon('info')}<span>${lines.filter(l => !l.ded_meta || !l.ded_meta.calc_at).length} line(s) were prepared before automatic deductions — press “Recalculate deductions” to work them out.</span></div>` : ''}`}
        <div class="card"><div class="card-body"><div id="pyTable"></div></div></div>`);
      const t = new DataTable($('#pyTable', box), { title: `Payroll ${monLabel(Pay.month)}`, exportName: `payroll_${Pay.month}`, rowKey: l => l.id, pageSize: 100, search: true, canExport: true, sort: { key: 'name', dir: 'asc' },
        exportExtra: `<hr><button data-p="review">${icon('xls')}Bank report — SIF (.xls)</button><button data-p="dedxls">${icon('xls')}Deduction details (.xlsx)</button>`,
        columns: [{ key: 'emp_uid', label: 'Employee Unique ID', html: l => `<span class="mono small">${esc(l.emp_uid)}</span>` },
          { key: 'name', label: 'Employee', html: l => `<b>${esc(l.name)}</b>${Object.keys(l.edited || {}).length ? '<span class="cell-sub ap-warn">edited</span>' : ''}${l.staff_active ? '' : '<span class="cell-sub">inactive</span>'}` },
          { key: 'account', label: 'Account', html: l => `<span class="mono small">${esc(maskAcc(l.account))}</span><span class="cell-sub mono">${esc(l.routing_code)}</span>${l.account && /^[A-Z]/.test(l.account) && !l.iban_ok ? '<span class="cell-sub ap-bad">IBAN not valid</span>' : ''}` },
          { key: 'days', label: 'Days', align: 'right', get: l => l.days_in_period, html: l => `${l.days_in_period}${l.days_on_leave ? `<span class="cell-sub">${l.days_on_leave} leave</span>` : ''}` },
          { key: 'att', label: 'Attendance', get: l => (l.attendance || {}).present, html: l => { const a = l.attendance || {}; return `<span class="small">${a.present || 0} present${a.out_pending ? ` · <b class="ap-warn" title="Check-outs outside the office waiting for approval in Attendance">⚠ ${a.out_pending} check-out${a.out_pending === 1 ? '' : 's'} to approve</b>` : ''}${a.absent ? ` · ${a.absent} absent` : ''}${a.incomplete ? ` · ${a.incomplete} incompl.` : ''}${a.late ? ` · ${a.late} late${a.late_hours ? ' (' + a.late_hours + ' h)' : ''}` : ''}${a.early ? ` · ${a.early} early${a.early_hours ? ' (' + a.early_hours + ' h)' : ''}` : ''}${a.leave ? ` · ${a.leave} leave${a.unpaid_leave ? ` (${a.unpaid_leave} unpaid)` : ''}` : ''}${a.off ? ` · ${a.off} off` : ''}</span>`; } },
          ...COMP.map(([k, lbl]) => ({ key: k, label: lbl.replace(' Allowance', '').replace('Income Fixed Component', 'Fixed').replace('Leave Encashment', 'Leave enc.'), align: 'right', numeric: true, sum: true, get: l => Number(l[k]), html: l => Number(l[k]) ? `<span class="mono">${money(l[k])}</span>${k === 'overtime' && Number(l.ot_pay) ? `<span class="cell-sub ap-good" title="Worked on a Sunday / public holiday">${(l.ot_meta || {}).hours ? l.ot_meta.hours + ' h ' : ''}days off ${money(l.ot_pay)}</span>` : ''}` : '<span class="muted">0</span>' })),
          { key: 'variable', label: 'Variable', align: 'right', numeric: true, sum: true, get: l => Number(l.variable), html: l => `<span class="mono">${money(l.variable)}</span>` },
          { key: 'total', label: 'Gross', align: 'right', numeric: true, sum: true, get: l => Number(l.total), html: l => `<span class="mono">${money(l.total)}</span>` },
          { key: 'deduction', label: 'Deductions', align: 'right', numeric: true, sum: true, get: l => Number(l.deduction || 0), html: l => Number(l.deduction) ? `<b class="mono ap-bad">−${money(l.deduction)}</b><span class="cell-sub">${esc(Pay.dedShort(l))}</span>` : '<span class="muted">0</span>' },
          { key: 'net', label: 'Net (to the bank)', align: 'right', numeric: true, sum: true, get: l => Number(l.net ?? l.total), html: l => `<b class="mono">AED ${money(l.net ?? l.total)}</b>` }],
        onRowClick: l => Pay.deductions(l, el, draft), emptyText: 'No lines.' });
      t.setRows(lines);
    }
    el.onclick = async e => {
      const b = e.target.closest('[data-p]'); if (!b) return;
      try {
        if (b.dataset.p === 'prep') {
          const act = S.staff.filter(s => s.active);
          const v = await ask(`Prepare payroll · ${monLabel(Pay.month)}`, `<p class="muted small">Every chosen employee gets a line from the salary structure valid at the month end, with the month's attendance. Employees without a salary structure are skipped (listed after).</p>
            <div class="ap-checks">${act.map(s => `<label class="ap-chk"><input type="checkbox" name="s_${s.id}" checked>${esc(s.name)} <small class="muted">${s.salary ? PCRAed.amt(money(s.salary.total)) : 'no salary'}</small></label>`).join('')}</div>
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
        if (b.dataset.p === 'dedrep') return Pay.dedReport(el);
        if (b.dataset.p === 'dedxls') return Pay.dedExcel();
        if (b.dataset.p === 'recalc') {
          const before = Number(Pay.run.ded_total || 0);
          const r = await API.call('ap_payroll_deductions_recalc', { p_run: Pay.run.id });
          Toast.ok('Deductions worked out again', `AED ${money(before)} → AED ${money(r.ded_total)} · deductions added by hand were kept`); return Pay.load(el);
        }
        if (b.dataset.p === 'delete') {
          const v = await ask(`Delete the draft payroll · ${monLabel(Pay.month)}?`, `<p>This deletes the draft and its ${U.plural(Pay.run.count || 0, 'line')} (${PCRAed.amt(money(Pay.run.line_total))}). Salary structures, staff and attendance are not touched. A copy is kept in the log.</p>
            ${field('reason', 'Reason *', '', { ph: 'e.g. made for a test' })}`, 'Delete draft', '');
          if (!v) return;
          await API.call('ap_payroll_delete', { p_run: Pay.run.id, p_reason: v.reason }); Toast.ok('Draft payroll deleted', monLabel(Pay.month)); return Pay.load(el);
        }
      } catch (err) { Toast.err(err.message); }
    };
  },
  // ---- v91 · deductions ----
  dedShort(l) {
    return (l.deductions || []).filter(d => Number(d.amount)).map(d => d.key === 'manual' ? d.label : `${d.label.replace('check-in', '').replace('check-out', '').trim()} ${d.qty}${d.unit === 'hour' ? 'h' : 'd'}`).join(' · ');
  },
  dedDays(d) {
    const days = d.days || [];
    if (!days.length) return '';
    return days.map(x => `${dmy(x.date).slice(0, 5)}${x.time ? ' ' + x.time : ''}${d.unit === 'hour' ? ` (${x.qty} h)` : ''}${x.info ? ' · ' + x.info : ''}${x.pending ? ' ⚠' : ''}`).join(', ');
  },
  async deductions(l, el, draft) {
    const meta = l.ded_meta || {}, gross = Number(l.total), days = Number(l.days_in_period) || 30, ot = Number(l.ot_pay || 0), otm = l.ot_meta || {}, base = gross - ot;
    const daily = base / days, hourly = daily / 10;
    let items = (l.deductions || []).map(d => Object.assign({}, d));
    const rowHtml = (d, i) => `<tr data-i="${i}">
        <td>${d.key === 'manual' && draft ? `<input class="input input-sm" data-f="label" value="${esc(d.label)}" placeholder="e.g. traffic fine">` : `<b>${esc(d.label)}</b>`}
          ${d.key !== 'manual' ? `<span class="cell-sub">${esc(Pay.dedDays(d))}</span>` : ''}</td>
        <td class="r mono">${d.key !== 'manual' ? `${d.qty} ${d.unit === 'hour' ? 'h' : d.qty === 1 ? 'day' : 'days'} × AED ${money(d.rate)}` : '—'}</td>
        <td class="r">${draft ? `<input class="input input-sm mono r" data-f="amount" type="number" step="0.01" min="0" value="${esc(Number(d.amount).toFixed(2))}" style="width:110px">` : `<b class="mono">AED ${money(d.amount)}</b>`}
          ${d.key !== 'manual' && d.qty && Math.abs(Number(d.amount) - Math.round(d.qty * d.rate * 100) / 100) > 0.004 ? '<span class="cell-sub ap-warn">changed</span>' : ''}</td>
        <td>${draft ? `<input class="input input-sm" data-f="note" value="${esc(d.note || '')}" placeholder="note">` : esc(d.note || '')}</td>
        <td>${draft ? `<button class="icon-btn sm ghost" data-del="${i}" title="Remove">${icon('x')}</button>` : ''}</td></tr>`;
    const body = () => {
      const tot = items.reduce((t, d) => t + (Number(d.amount) || 0), 0);
      return `<div class="ap-ded-sum"><span>Gross <b class="mono">${PCRAed.amt(money(gross))}</b></span><span>Deductions <b class="mono ap-bad">${PCRAed.amt(money(tot))}</b></span><span>Net to the bank <b class="mono">${PCRAed.amt(money(gross - tot))}</b></span></div>
        ${ot || (otm.open || []).length ? `<div class="ap-otbox"><h4>${icon('clock')}Worked on days off<span class="spacer"></span><b class="mono">+ ${PCRAed.amt(money(ot))}</b></h4>${(otm.days || []).map(q => `<div><span>${dmy(q.date)} · ${esc(q.reason || 'day off')}</span><span class="mono">${esc(q.in)} – ${esc(q.out)}</span><span class="mono">${q.hours} h × AED ${money(otm.hourly)}</span><b class="mono">AED ${money(q.amount)}</b></div>`).join('')}${(otm.open || []).map(q => `<div class="open"><span>${dmy(q.date)} · ${esc(q.reason || 'day off')}</span><span class="mono">${esc(q.in || '')}</span><span class="ap-warn">${esc(q.why)} — not paid yet</span><b>—</b></div>`).join('')}${otm.edited ? `<p class="small ap-warn">The amount was changed by hand${otm.edited_by ? ' by ' + esc(otm.edited_by) : ''}${otm.auto != null ? ` (worked out: AED ${money(otm.auto)})` : ''}.</p>` : ''}</div>` : ''}
        <p class="small muted">Per day = AED ${money(base)} ÷ ${days} days = <b>${PCRAed.amt(money(daily))}</b> · per hour = ÷ 10 = <b>${PCRAed.amt(money(hourly))}</b>${meta.counted_to ? ` · attendance counted up to ${dmy(meta.counted_to)}` : ''}${meta.edited ? ` · <span class="ap-warn">changed by hand${meta.edited_by ? ' by ' + esc(meta.edited_by) : ''}</span>` : ''}</p>
        ${meta.pending_out ? `<div class="notice amber ap-mb">${icon('alert')}<span>${meta.pending_out} check-out(s) outside the office wait for approval (⚠) — the recorded time is used.</span></div>` : ''}
        ${meta.incomplete ? `<div class="notice ap-mb">${icon('info')}<span>${meta.incomplete} day(s) without a check-out (or check-in) — not deducted; correct them in Attendance if needed.</span></div>` : ''}
        ${meta.absent_before_start ? `<div class="notice ap-mb">${icon('info')}<span>${meta.absent_before_start} working day(s) before attendance recording started (${dmy(meta.att_start)}) are not counted as absent.</span></div>` : ''}
        <table class="ap-mini ap-dedt"><thead><tr><th>Deduction</th><th class="r">Worked out</th><th class="r">Amount (${PCRAed.SYM})</th><th>Note</th><th></th></tr></thead>
          <tbody>${items.length ? items.map(rowHtml).join('') : `<tr><td colspan="5" class="muted">No deductions — no late, early, absent or unpaid-leave days${meta.calc_at ? '' : ' (not worked out yet: press “Work out again”)'}.</td></tr>`}</tbody>
          <tfoot><tr><td colspan="2"><b>Total deductions</b></td><td class="r"><b class="mono ap-bad">${money(tot)}</b></td><td colspan="2"></td></tr></tfoot></table>
        ${draft ? `<button class="btn btn-sm ap-mt" data-add>${icon('plus')}Add a deduction</button>` : ''}
        ${draft ? `<label class="field ap-mt"><span>Reason for the change (kept in the log)</span><input class="input" id="dedNote" placeholder="e.g. late hours waived — approved by the manager"></label>` : ''}`;
    };
    Modal.open({ title: `${esc(l.name)} · overtime & deductions · ${monLabel(Pay.month)}`, sub: draft ? 'Worked out from the attendance — you can change the amounts, remove a line or add one' : 'Finalized — read only', size: 'wide',
      body: `<div id="dedBox">${body()}</div>`,
      foot: draft ? `<button class="btn" data-close>Cancel</button><button class="btn" id="dedRecalc" title="Late / early / absent / unpaid leave from the attendance again (lines added by hand are kept)">${icon('refresh')}Work out again</button><button class="btn" id="dedSalary">${icon('edit')}Salary &amp; bank details</button><span class="spacer"></span><button class="btn btn-primary" id="dedSave">${icon('check')}Save deductions</button>`
        : `<span class="spacer"></span><button class="btn" data-close>Close</button>`,
      onOpen: m => {
        const box = $('#dedBox', m), redraw = () => { const n = ($('#dedNote', m) || {}).value; box.innerHTML = PCRAed.mark(body()); if (n && $('#dedNote', m)) $('#dedNote', m).value = n; };
        bindM(m, 'input', e => { const tr = e.target.closest('tr[data-i]'), f = e.target.dataset.f; if (!tr || !f) return; const d = items[+tr.dataset.i]; d[f] = f === 'amount' ? e.target.value : e.target.value;
          const tot = items.reduce((t, x) => t + (Number(x.amount) || 0), 0); const sum = $('.ap-ded-sum', m); if (sum) sum.innerHTML = PCRAed.mark(`<span>Gross <b class="mono">${PCRAed.amt(money(gross))}</b></span><span>Deductions <b class="mono ap-bad">${PCRAed.amt(money(tot))}</b></span><span>Net to the bank <b class="mono">${PCRAed.amt(money(gross - tot))}</b></span>`);
          const ft = $('tfoot .ap-bad', m); if (ft) PCRAed.put(ft, 'AED ' + money(tot)); });
        bindM(m, 'click', async e => {
          if (e.target.closest('[data-add]')) { items.push({ key: 'manual', label: '', amount: 0, note: '' }); redraw(); const ins = $$('[data-f="label"]', m); if (ins.length) ins[ins.length - 1].focus(); return; }
          const del = e.target.closest('[data-del]'); if (del) { items.splice(+del.dataset.del, 1); redraw(); return; }
          if (e.target.closest('#dedSalary')) { Modal.close(); return Pay.edit(l, el); }
          if (e.target.closest('#dedRecalc')) {
            const btn = $('#dedRecalc', m); busy(btn, true, 'Working out…');
            try { await API.call('ap_payroll_deductions_recalc', { p_run: Pay.run.id, p_line: l.id }); const fresh = await API.call('ap_payroll_get', { p_month: `${Pay.month}-01` }); Pay.run = fresh;
              Modal.close(); Toast.ok('Deductions worked out again', l.name); await Pay.load(el); const nl = (fresh.lines || []).find(x => x.id === l.id); if (nl) Pay.deductions(nl, el, draft); }
            catch (err) { busy(btn, false); Toast.err('Not done', err.message); }
            return;
          }
          if (e.target.closest('#dedSave')) {
            const bad = items.find(d => !String(d.label || '').trim()); if (bad) return Toast.warn('Enter a description for every deduction.');
            if (items.some(d => !(Number(d.amount) >= 0))) return Toast.warn('Amounts must be 0 or more.');
            const tot = items.reduce((t, d) => t + Number(d.amount), 0); if (tot > gross + 0.001) return Toast.warn(`The deductions (AED ${money(tot)}) are more than the salary (AED ${money(gross)}).`);
            const btn = $('#dedSave', m); busy(btn, true, 'Saving…');
            try { await API.call('ap_payroll_deductions_save', { p_line: l.id, p_items: items.map(d => Object.assign({}, d, { amount: Math.round(Number(d.amount) * 100) / 100 })), p_note: ($('#dedNote', m) || {}).value || '' });
              Modal.close(); Toast.ok('Deductions saved', `${l.name} · AED ${money(tot)}`); Pay.load(el); }
            catch (err) { busy(btn, false); Toast.err('Not saved', err.message); }
          }
        });
      } });
  },
  // all deductions of the month, per employee, with the days behind them
  async dedReport(el) {
    const run = Pay.run, L = (run.lines || []).slice().sort((a, b) => a.name.localeCompare(b.name));
    const rows = L.map(l => `<tr><td><b>${esc(l.name)}</b><span class="cell-sub mono">${esc(l.emp_uid)}</span></td><td class="r mono">${money(l.total)}${Number(l.ot_pay) ? `<span class="cell-sub">incl. overtime AED ${money(l.ot_pay)}</span>` : ''}</td>
        <td>${(l.deductions || []).filter(d => Number(d.amount) || d.key !== 'manual').map(d => `<div class="ap-dedline"><span>${esc(d.label)}${d.key !== 'manual' ? ` · ${d.qty} ${d.unit === 'hour' ? 'h' : 'd'} × AED ${money(d.rate)}` : ''}${d.note ? ` · <i>${esc(d.note)}</i>` : ''}</span><b class="mono">AED ${money(d.amount)}</b>
          ${d.key !== 'manual' ? `<small class="muted">${esc(Pay.dedDays(d))}</small>` : ''}</div>`).join('') || '<span class="muted">none</span>'}</td>
        <td class="r mono ap-bad">${Number(l.deduction) ? money(l.deduction) : '0.00'}</td><td class="r mono"><b>${money(l.net ?? l.total)}</b></td></tr>`).join('');
    Modal.open({ title: `Deduction details · ${monLabel(Pay.month)}`, sub: `${U.plural(L.length, 'employee')} · per hour = total salary ÷ days ÷ 10 · per day = total salary ÷ days`, size: 'xl',
      body: `<div class="ap-rv-wrap"><table class="ap-mini ap-dedrep"><thead><tr><th>Employee</th><th class="r">Gross</th><th>Deductions (days)</th><th class="r">Deducted</th><th class="r">Net</th></tr></thead><tbody>${rows}</tbody>
        <tfoot><tr><td><b>Total</b></td><td class="r mono">${money(run.gross_total ?? run.line_total)}</td><td></td><td class="r mono ap-bad"><b>${money(run.ded_total || 0)}</b></td><td class="r mono"><b>${money(run.line_total)}</b></td></tr></tfoot></table></div>`,
      foot: `<span class="spacer"></span><button class="btn" id="drPrint">${icon('print')}Print</button><button class="btn btn-primary" id="drXls">${icon('xls')}Excel</button><button class="btn" data-close>Close</button>`,
      onOpen: m => {
        $('#drXls', m).onclick = () => Pay.dedExcel();
        $('#drPrint', m).onclick = () => { const w = window.open('', '_blank'); if (!w) return Toast.warn('Allow pop-ups to print.');
          w.document.write(PCRAed.mark(`<!DOCTYPE html><html><head><title>Deductions ${monLabel(Pay.month)}</title><style>${PCRAed.CSS}body{font:12px Arial,sans-serif;margin:18px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #ccc;padding:5px 7px;vertical-align:top;text-align:left}.r{text-align:right}.ap-dedline{display:flex;flex-wrap:wrap;justify-content:space-between;gap:2px 10px}.ap-dedline small{flex-basis:100%;color:#666}.cell-sub{display:block;color:#666;font-size:10px}h2{margin:0 0 4px}</style></head><body>
            <h2>Premium Car Rentals · Salary deductions · ${esc(monLabel(Pay.month))}</h2><p>Per hour = total salary ÷ days ÷ 10 · per day = total salary ÷ days · ${run.status === 'finalized' ? 'Finalized' : 'Draft'}</p>${$('.ap-dedrep', m).outerHTML}</body></html>`));
          w.document.close(); w.focus(); setTimeout(() => w.print(), 300); };
      } });
  },
  async dedExcel() {
    await PCR.Libs.load('xlsx');
    const run = Pay.run, L = (run.lines || []).slice().sort((a, b) => a.name.localeCompare(b.name));
    const sum = L.map(l => {
      const by = k => (l.deductions || []).filter(d => d.key === k);
      const qty = k => by(k).reduce((t, d) => t + Number(d.qty || 0), 0), amt = k => Math.round(by(k).reduce((t, d) => t + Number(d.amount || 0), 0) * 100) / 100;
      return { 'Employee Unique ID': l.emp_uid, 'Employee Name': l.name, 'Days in Period': l.days_in_period, 'Salary': r2(Number(l.total) - Number(l.ot_pay || 0)), 'Overtime Hours (days off)': Number((l.ot_meta || {}).hours || 0), 'Overtime Pay (days off)': Number(l.ot_pay || 0), 'Gross Salary': Number(l.total),
        'Per Day': r2((Number(l.total) - Number(l.ot_pay || 0)) / (Number(l.days_in_period) || 30)), 'Per Hour': r2((Number(l.total) - Number(l.ot_pay || 0)) / (Number(l.days_in_period) || 30) / 10),
        'Late Hours': qty('late'), 'Late Deduction': amt('late'), 'Early Hours': qty('early'), 'Early Deduction': amt('early'),
        'Absent Days': qty('absent'), 'Absent Deduction': amt('absent'), 'Unpaid Leave Days': qty('unpaid_leave'), 'Unpaid Leave Deduction': amt('unpaid_leave'),
        'Other Deductions': amt('manual'), 'Total Deductions': Number(l.deduction || 0), 'Net Salary': Number(l.net ?? l.total) };
    });
    const det = [];
    L.forEach(l => (l.deductions || []).forEach(d => {
      if (d.key === 'manual' || !(d.days || []).length) det.push({ 'Employee Name': l.name, 'Deduction': d.label, 'Date': '', 'Time': '', 'Hours / Days': d.qty || '', 'Rate': d.rate || '', 'Amount': Number(d.amount), 'Note': d.note || '' });
      else d.days.forEach((x, i) => det.push({ 'Employee Name': l.name, 'Deduction': d.label, 'Date': dmy(x.date), 'Time': x.time || '', 'Hours / Days': x.qty, 'Rate': Number(d.rate),
        'Amount': i === d.days.length - 1 ? Number(d.amount) : '', 'Note': [x.info, x.pending ? 'check-out outside the office, waiting for approval' : '', i === d.days.length - 1 ? d.note : ''].filter(Boolean).join(' · ') }));
    }));
    const wb = XLSX.utils.book_new();
    const add = (rows, name) => { const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ '': 'No deductions' }]); const keys = Object.keys(rows[0] || { '': '' });
      ws['!cols'] = keys.map(k => ({ wch: Math.min(40, Math.max(10, k.length + 2, ...rows.map(r => String(r[k] == null ? '' : r[k]).length + 1))) })); XLSX.utils.book_append_sheet(wb, ws, name); };
    add(sum, 'Summary'); add(det, 'Details');
    const name = `Deductions_${Pay.month}.xlsx`; XLSX.writeFile(wb, name, { compression: true }); Toast.ok('Excel downloaded', name);
  },
  async edit(l, el) {
    const v = await ask(`${esc(l.name)} · ${monLabel(Pay.month)}`, `<div class="form-grid ap-form">
        ${field('name', 'Employee name', l.name, { cls: 'span2' })}${field('record_type', 'Record type', l.record_type, { mono: true })}${field('routing_code', 'Routing code', l.routing_code, { mono: true })}
        ${field('account', 'Employee Account with Agent', l.account, { mono: true, cls: 'span2' })}
        ${field('days_in_period', 'Days in period', l.days_in_period, { type: 'number', attrs: 'min="1" max="31"' })}${field('days_on_leave', 'Days on leave for period', l.days_on_leave, { type: 'number', attrs: 'min="0" max="31"' })}
        ${COMP.map(([k, lbl]) => field(k, lbl, k === 'overtime' ? r2(Number(l[k]) - Number(l.ot_pay || 0)) : Number(l[k]), { type: 'number', mono: true, attrs: 'step="0.01" min="0"' })).join('')}
        ${field('ot_pay', 'Pay for days off worked', Number(l.ot_pay || 0), { type: 'number', mono: true, attrs: 'step="0.01" min="0"', hint: 'From the attendance; a change here is kept until “Work out again”' })}
        ${field('note', 'Note (why changed)', l.note, { cls: 'span2' })}</div>
        <p class="muted small">Only this month's line changes; the employee's salary structure stays as it is. Every change is logged.</p>`, 'Save line', 'wide');
    if (!v) return;
    v.overtime = r2(Number(v.overtime || 0) + Number(l.ot_pay || 0));   // the column holds both; the pay for days off is sent on its own too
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
    // v91: what goes into the bank file — the amounts after deductions (PCRSif.netParts); amounts are changed in the line / deduction windows
    L.forEach(l => { l._p = PCRSif.netParts(l); });
    const tot = () => L.reduce((t, l) => t + l._p.net, 0);
    const fv = (l, k) => `<span class="mono">${money(l._p[k])}</span>`;
    const inp = (l, k, w) => draft ? `<input class="input input-sm mono ap-ri" data-l="${l.id}" data-k="${k}" value="${esc(l[k])}" ${w ? `style="width:${w}px"` : ''}>` : `<span class="mono">${esc(typeof l[k] === 'number' || /^\d/.test(l[k]) && !['routing_code', 'account', 'emp_uid'].includes(k) ? money(l[k]) : l[k])}</span>`;
    Modal.open({ title: `Review the SIF · ${monLabel(Pay.month)}`, sub: `${draft ? 'Draft — you can still correct values here' : 'Finalized — values are frozen'} · ${U.plural(L.length, 'employee')}`, size: 'xl ap-review',
      body: `<div class="ap-rv-scr">${['mol_company_no', 'routing_code', 'file_date', 'file_time', 'salary_month', 'currency'].map(k => `<span><small>${esc({ mol_company_no: 'MOL company', routing_code: 'Routing bank code', file_date: 'File date', file_time: 'File time', salary_month: 'Salary month', currency: 'Currency' }[k])}</small><b class="mono">${esc(scr[k])}</b></span>`).join('')}</div>
        <div class="ap-rv-wrap"><table class="ap-rv"><thead><tr><th>Record</th><th>Employee Unique ID</th><th>Employee Name</th><th>Routing Code</th><th>Account with Agent</th><th>Pay start</th><th>Pay end</th><th>Days</th><th>Fixed</th><th>Variable</th><th>Leave days</th>${ALLOW.map(k => `<th>${esc(COMP.find(c => c[0] === k)[1].replace(' Allowance', '').replace('Leave Encashment', 'Leave enc.'))}</th>`).join('')}<th class="ap-rv-x">Gross</th><th class="ap-rv-x">Deductions</th><th>Net</th></tr></thead>
        <tbody>${L.map(l => `<tr data-row="${l.id}"><td>${esc(l.record_type)}</td><td class="mono">${esc(l.emp_uid)}</td><td>${inp(l, 'name', 190)}</td><td>${inp(l, 'routing_code', 92)}</td><td>${inp(l, 'account', 200)}</td><td class="mono">${PCRSif.dU(l.pay_start)}</td><td class="mono">${PCRSif.dU(l.pay_end)}</td><td class="mono">${esc(l.days_in_period)}</td><td>${fv(l, 'fixed')}</td><td>${fv(l, 'variable')}</td><td class="mono">${esc(l.days_on_leave || 0)}</td>${ALLOW.map(k => `<td>${fv(l, k)}</td>`).join('')}<td class="mono ap-rv-x">${money(l.total)}</td><td class="mono ap-rv-x ap-bad">${Number(l.deduction) ? '−' + money(l.deduction) : '0.00'}</td><td class="mono"><b>${money(l._p.net)}</b></td></tr>`).join('')}</tbody></table></div>
        <div class="ap-rv-foot"><span>EDR count <b>${L.length}</b></span><span>Total salary <b class="mono" id="rvTot">${PCRAed.amt(money(tot()))}</b></span><span class="muted small">The file is the bank's own template. Deductions come off the Income Fixed Component (then the allowances if larger), so Fixed + Variable = net. Variable = sum of the 7 allowances · Medical Allowance and Leave Encashment are left empty when 0. Grey columns are for checking only.</span></div>`,
      foot: `<button class="btn" data-close>Cancel</button><span class="spacer"></span><label class="ap-chk"><input type="checkbox" id="rvOk">I have checked every employee, account and amount</label><button class="btn btn-primary" id="rvGo" disabled>${icon('xls')}Confirm &amp; download .xls</button>`,
      onOpen: m => {
        const changed = new Map();
        bindM(m, 'input', e => {
          const i = e.target.closest('[data-l]'); if (i) { const l = L.find(x => String(x.id) === i.dataset.l), k = i.dataset.k; l[k] = i.value.trim(); changed.set(l.id, true); }
          if (e.target.id === 'rvOk') $('#rvGo', m).disabled = !e.target.checked;
        });
        bindM(m, 'change', e => { if (e.target.id === 'rvOk') $('#rvGo', m).disabled = !e.target.checked; });
        $('#rvGo', m).onclick = async () => {
          const btn = $('#rvGo', m); busy(btn, true, 'Saving & creating…');
          try {
            for (const id of changed.keys()) {
              const l = L.find(x => x.id === id), d = { name: l.name, routing_code: l.routing_code, account: l.account };
              await API.call('ap_payroll_line_save', { p_line: id, p_data: d });
            }
            const fresh = changed.size ? await API.call('ap_payroll_get', { p_month: `${Pay.month}-01` }) : run;
            const bytes = PCRSif.buildBank({ lines: fresh.lines, scr });   // v91: written into the bank's own template
            const name = `SIF_File_${Pay.month}_${scr.mol_company_no || 'PCR'}.xls`;
            download(bytes, name, 'application/vnd.ms-excel');
            await API.call('ap_payroll_exported', { p_run: run.id, p_scr: Object.assign({ file: name, total: PCRSif.bankRows({ lines: fresh.lines, scr }).total }, scr) });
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
        { key: 'line_total', label: 'Total salary', align: 'right', numeric: true, html: r => `<b class="mono">AED ${money(r.line_total)}</b>` },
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
    el.innerHTML = PCRAed.mark(`<div class="card ap-drop" id="duDrop" tabindex="0">
        <input type="file" id="duFile" accept="application/pdf,.pdf" hidden>
        <div class="ap-drop-in">${icon('upload')}<div><b>Import du PDF bill</b><span>Drop the monthly du bill here, or <a href="#" id="duBrowse">browse</a>. Every page is read (text; OCR for scanned pages), every mobile number is matched to an employee.</span></div></div>
        <div id="duProg" hidden></div></div>
      ${open.length ? `<div class="card ap-mt"><div class="card-head"><h3>${icon('alert')}Waiting for review</h3></div><div class="card-body">${open.map(b => `<a class="ap-billrow" href="#/bill/${b.id}"><b>${esc(b.file_name)}</b><span>${dmy(b.period_from)} – ${dmy(b.period_to)} · bill ${esc(b.bill_no)}</span><span>${U.int(b.unmatched)} unmatched · ${PCRAed.amt(money(b.totals && b.totals.this_month))}</span>${chip('review', 't-amber')}</a>`).join('')}</div></div>` : ''}
      <div id="duPreview"></div>
      <div class="card ap-mt"><div class="card-head"><h3>${icon('history')}Recent imports</h3><span class="spacer"></span><a class="btn btn-xs btn-ghost" href="#/bill-history">All</a></div><div class="card-body">${list.slice(0, 5).map(b => `<a class="ap-billrow" href="#/bill/${b.id}"><b>${esc(b.file_name)}</b><span>${dmy(b.period_from)} – ${dmy(b.period_to)} · ${U.int(b.pages)} pages</span><span>${PCRAed.amt(money(b.totals && b.totals.this_month))}</span>${b.status === 'finalized' ? chip('finalized', 't-green') : chip('review', 't-amber')}</a>`).join('') || '<p class="muted">No bill imported yet.</p>'}</div></div>`);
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
    const show = (stage, n, tot, extra = '') => { pr.innerHTML = PCRAed.mark(`<div class="ap-prog"><div class="ap-prog-h"><b>${esc(file.name)}</b><span class="muted">${(file.size / 1048576).toFixed(2)} MB</span><span class="spacer"></span><span>${esc(stage)}</span></div>
      <div class="ap-prog-bar"><i style="width:${tot ? Math.round(n / tot * 100) : 5}%"></i></div><small class="muted">${tot ? `page ${n} of ${tot} pages detected` : ''} ${extra}</small></div>`); };
    show('Opening…', 0, 0);
    try {
      const res = await PCRDuBill.read(file, { pdfjs, nontaxable_codes: S.settings.du_nontaxable_codes, onProgress: p => show(p.stage === 'ocr' ? 'OCR (scanned page)…' : 'Reading text…', p.page, p.pages) });
      show('Checking for duplicates…', res.pages, res.pages);
      const dup = await API.call('ap_bill_check', { p_sha: res.sha256, p_account: res.meta.account_no || '', p_bill_no: res.meta.bill_no || '' });
      Bills.working = false; pr.hidden = true;
      Bills.preview(res, dup, el);
    } catch (e) { Bills.working = false; pr.innerHTML = PCRAed.mark(`<div class="notice rose">${icon('alert')}<span>Could not read <b>${esc(file.name)}</b>: ${esc(e.message)}</span></div>`); }
  },
  preview(res, dup, el) {
    const box = $('#duPreview', el), t = res.totals;
    const staffByKey = new Map(S.staff.filter(s => s.mobile_key).map(s => [s.mobile_key, s]));
    const keyOf = n => { const d = String(n).replace(/\D/g, ''); return /^05\d{8}$/.test(d) ? '971' + d.slice(1) : d; };
    const bad = res.checks.filter(c => !c.ok);
    box.innerHTML = PCRAed.mark(`<div class="card ap-mt"><div class="card-head"><h3>${icon('doc')}${esc(res.file_name)}</h3><span class="spacer"></span>${res.ok ? chip('all checks passed', 't-green') : chip(bad.length + ' check(s) failed', 't-rose')}</div><div class="card-body">
      ${dup.duplicate ? `<div class="notice rose ap-mb">${icon('alert')}<span>${dup.same_file ? 'This exact PDF' : `Bill ${esc(dup.bill_no)}`} was already imported on ${when(dup.imported_at)} (${esc(dup.file_name)}). <a href="#/bill/${dup.id}">Open it</a>. It cannot be imported twice.</span></div>` : ''}
      <div class="ap-facts">
        <span><small>Account</small><b class="mono">${esc(res.meta.account_no || '—')}</b></span><span><small>Bill number</small><b class="mono">${esc(res.meta.bill_no || '—')}</b></span>
        <span><small>Bill period</small><b>${dmy(res.meta.period_from)} – ${dmy(res.meta.period_to)}</b></span><span><small>Issued / due</small><b>${dmy(res.meta.issue_date)} · ${dmy(res.meta.due_date)}</b></span>
        <span><small>Pages detected</small><b>${res.pages}</b></span><span><small>Pages read</small><b>${res.page_results.filter(p => p.status === 'ok').length} / ${res.pages}</b></span>
        <span><small>Mobile numbers</small><b>${res.lines.length}</b></span><span><small>Matched to staff</small><b>${res.lines.filter(l => staffByKey.has(keyOf(l.service_no))).length}</b></span>
        <span><small>Charges before VAT</small><b class="mono">AED ${money(t.charges_ex_vat)}</b></span><span><small>VAT 5%</small><b class="mono">AED ${money(t.vat)}</b></span>
        <span><small>This month's charges</small><b class="mono">${PCRAed.amt(money(t.this_month))}</b></span><span><small>Previous balance (company)</small><b class="mono">AED ${money(t.previous_remaining)}</b></span></div>
      <h4 class="ap-h4">Checks</h4><ul class="ap-checklist">${res.checks.map(c => `<li class="${c.ok ? 'ok' : 'bad'}">${c.ok ? icon('check') : icon('alert')}<span>${esc(c.label)}${c.value != null && c.expected != null ? ` <span class="mono muted">AED ${money(c.value)} vs AED ${money(c.expected)}</span>` : ''}${c.detail ? ` <span class="muted">${esc(c.detail)}</span>` : ''}</span></li>`).join('')}</ul>
      <h4 class="ap-h4">Numbers found</h4><div class="ap-rv-wrap"><table class="ap-mini"><thead><tr><th>Mobile</th><th>Name on bill</th><th>Employee (by number)</th><th class="r">Subtotal</th><th class="r">VAT</th><th class="r">Total</th><th>Pages</th></tr></thead><tbody>
        ${res.lines.map(l => { const s = staffByKey.get(keyOf(l.service_no)); return `<tr><td class="mono">${esc(l.service_no)}</td><td class="small">${esc(l.bill_user)}</td><td>${s ? `<b>${esc(s.name)}</b> <span class="mono small muted">${esc(s.emp_uid)}</span>` : chip('unmatched', 't-rose plain')}</td><td class="r mono">${money(l.subtotal)}</td><td class="r mono">${money(l.vat)}</td><td class="r mono"><b>${money(l.total)}</b></td><td class="small">${l.pages.join(', ')}</td></tr>`; }).join('')}
        <tr class="ap-tot"><td colspan="3">Total</td><td class="r mono">${money(res.lines.reduce((a, l) => a + l.subtotal, 0))}</td><td class="r mono">${money(res.lines.reduce((a, l) => a + l.vat, 0))}</td><td class="r mono">${money(res.lines.reduce((a, l) => a + l.total, 0))}</td><td></td></tr></tbody></table></div>
      <div class="btn-group ap-mt"><button class="btn btn-primary" id="duSave" ${dup.duplicate ? 'disabled' : ''}>${icon('check')}Save import → review &amp; allocate</button><button class="btn" id="duCancel">Discard</button></div>
      <p class="muted small">Saving keeps the original PDF and these results. Nothing is final until you review the allocation and finalize the bill.</p></div></div>`);
    $('#duCancel', box).onclick = () => { box.innerHTML = ''; };
    $('#duSave', box).onclick = async e => {
      const btn = e.target.closest('button'); busy(btn, true, 'Saving…');
      try {
        const data = { sha256: res.sha256, file_name: res.file_name, pages: res.pages, account_no: res.meta.account_no, bill_no: res.meta.bill_no, period_from: res.meta.period_from, period_to: res.meta.period_to,
          issue_date: res.meta.issue_date, due_date: res.meta.due_date, totals: Object.assign({}, t, { cycle: res.meta.cycle, tax_reg_no: res.meta.tax_reg_no }), checks: res.checks, page_results: res.page_results,
          lines: res.lines.map(l => Object.assign({}, l, { warnings: l.warnings, detail: l.detail.concat(l.nontax_items.map(n => ({ label: `Non-taxable item ${n.code}`, amount: n.amount, group: 'nontaxable', page: n.page }))) })) };
        const b = await API.call('ap_bill_import', { p_data: data, p_pdf_b64: b64(res.buffer) });
        Toast.ok('Bill imported', `${b.line_count} numbers · ${b.matched} matched`); Files.sweep({ force: true }); await App.loadBase(); location.hash = '#/bill/' + b.id;   // the PDF goes on to the private file storage
      } catch (err) { busy(btn, false); Toast.err('Not saved', err.message); }
    };
    box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  },
  async review(el, parts) {
    const id = Number(parts[0]); if (!id) { location.hash = '#/bills'; return; }
    el.innerHTML = PCRAed.mark(Skel ? Skel.panel(5) : '');
    const b = await API.call('ap_bill_get', { p_id: id }), t = b.totals || {}, fin = b.status === 'finalized';
    const bad = (b.checks || []).filter(c => !c.ok), badPages = (b.page_results || []).filter(p => !['ok', 'reviewed'].includes(p.status));
    const diff = r2(Number(t.this_month || 0) - Number(b.lines_total || 0)), recon = Math.abs(diff) < 0.005 && !bad.length && !badPages.length;
    const lineDue = l => r2(Number(l.total) - Number(l.paid) - Number(l.waived));
    const staffOpts = l => `<option value="">— unassigned —</option><option value="company" ${l.match === 'company' ? 'selected' : ''}>Company line (not recovered)</option>${S.staff.map(s => `<option value="${s.id}" ${l.staff_id === s.id ? 'selected' : ''}>${esc(s.name)}${s.active ? '' : ' (inactive)'}${s.mobile ? ' · ' + esc(s.mobile) : ''}</option>`).join('')}`;
    el.innerHTML = PCRAed.mark(`<div class="ap-bill-head"><a class="btn btn-sm btn-ghost" href="#/bills">← Mobile bills</a><h2>${esc(b.file_name)}</h2>${fin ? chip('finalized', 't-green') : chip('review', 't-amber')}<span class="spacer"></span><button class="btn btn-sm" data-b="csv">${icon('csv')}Employee-wise report</button><button class="btn btn-sm" data-b="pdf">${icon('pdf')}Original PDF</button>${!fin ? `<button class="btn btn-sm btn-primary" data-b="final">${icon('lock')}Finalize allocation</button>` : ''}</div>
      <div class="kpis ap-kpis ap-k8">
        ${kpi('t-slate', 'doc', 'PDF pages', U.int(b.pages), `${(b.page_results || []).filter(p => ['ok', 'reviewed'].includes(p.status)).length} read · ${badPages.length} to check`)}
        ${kpi('t-sky', 'phone', 'Mobile numbers', U.int(b.line_count), `${dmy(b.period_from)} – ${dmy(b.period_to)}`)}
        ${kpi('t-green', 'users', 'Employees matched', U.int(b.matched), 'numbers allocated to staff')}
        ${kpi('t-rose', 'alert', 'Unmatched numbers', U.int(b.unmatched), 'assign or mark company line')}
        ${kpi('t-indigo', 'receipt', 'Total of the bill', `<small>${PCRAed.SYM}</small>${money(t.this_month)}`, `this month · total due AED ${money(t.total_due)}`)}
        ${kpi('t-teal', 'coins', 'Charges identified', `<small>${PCRAed.SYM}</small>${money(b.lines_total)}`, `before VAT AED ${money(t.charges_ex_vat)} · VAT AED ${money(t.vat)}`)}
        ${kpi('t-green', 'wallet', 'Allocated to employees', `<small>${PCRAed.SYM}</small>${money(b.allocated)}`, `company lines AED ${money(b.company)}`)}
        ${kpi(Number(b.unassigned) > 0.005 ? 't-amber' : 't-slate', 'alert', 'Requiring review', `<small>${PCRAed.SYM}</small>${money(b.unassigned)}`, 'not allocated yet')}
      </div>
      <div class="notice ${recon ? '' : 'rose'} ap-mb">${icon(recon ? 'check' : 'alert')}<span>${recon ? `Reconciled: the ${b.line_count} numbers add up exactly to this month's charges (${PCRAed.amt(money(t.this_month))}) — VAT AED ${money(t.vat)}, non-taxable AED ${money(t.nontaxable)}. The previous balance of ${PCRAed.amt(money(t.previous_remaining))} is the company's account with du, not employee charges.`
        : `Does not reconcile: ${diff ? `difference ${PCRAed.amt(money(diff))} between the numbers and this month's charges; ` : ''}${bad.length ? bad.map(c => esc(c.label)).join('; ') : ''}${badPages.length ? ` · ${badPages.length} page(s) not read: ${badPages.map(p => 'p.' + p.page).join(', ')}` : ''}. Finalizing needs a written reason.`}</span></div>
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
        <div class="card"><div class="card-head"><h3>${icon('check')}Checks</h3></div><div class="card-body"><ul class="ap-checklist">${(b.checks || []).map(c => `<li class="${c.ok ? 'ok' : 'bad'}">${c.ok ? icon('check') : icon('alert')}<span>${esc(c.label)}${c.value != null && c.expected != null ? ` <span class="mono muted">AED ${money(c.value)} vs AED ${money(c.expected)}</span>` : ''}${c.detail ? ` <span class="muted">${esc(c.detail)}</span>` : ''}</span></li>`).join('')}</ul></div></div>
        <div class="card"><div class="card-head"><h3>${icon('doc')}Pages (${b.pages})</h3></div><div class="card-body"><div class="ap-pages">${(b.page_results || []).map(p => `<span class="ap-pg ${p.status}" title="${esc(`Page ${p.page}: ${p.kind}${p.service ? ' · ' + p.service : ''}${p.note ? ' · ' + p.note : ''}`)}" ${!['ok', 'reviewed'].includes(p.status) && !fin ? `data-pgrev="${p.page}"` : ''}>${p.page}</span>`).join('')}</div>
          <p class="small muted ap-mt">${Object.entries(PG).map(([k, v]) => `${chip(v[0], v[1] + ' plain')} ${(b.page_results || []).filter(p => p.status === k).length}`).join(' ')}</p>${badPages.length && !fin ? '<p class="small">Click a red / amber page to mark it as checked by hand.</p>' : ''}</div></div></div>
      <div class="card ap-mt"><div class="card-head"><h3>${icon('history')}History</h3></div><div class="card-body"><div class="ap-timeline">${(b.history || []).map(h => `<div><b>${esc(h.summary)}</b><small>${when(h.at)} · ${esc(h.username || '')}</small></div>`).join('')}</div></div></div>`);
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
        if (a.dataset.b === 'pdf') { busy(a, true, ''); const r = await API.call('ap_bill_pdf', { p_id: b.id }); const pdfBytes = await Files.bytes(r, 'b64'); busy(a, false); const u = URL.createObjectURL(new Blob([pdfBytes], { type: 'application/pdf' })); window.open(u, '_blank'); return; }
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
      body: `<table class="ap-mini"><thead><tr><th>Charge (as on the bill)</th><th>Page</th><th class="r">${PCRAed.SYM}</th></tr></thead><tbody>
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
        { key: 'total', label: 'Bill total', align: 'right', numeric: true, get: b => Number((b.totals || {}).this_month || 0), html: b => `<span class="mono">AED ${money((b.totals || {}).this_month)}</span>` },
        { key: 'allocated', label: 'Allocated', align: 'right', numeric: true, html: b => `<span class="mono">AED ${money(b.allocated)}</span><span class="cell-sub">${b.matched} of ${b.line_count} numbers</span>` },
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
    el.innerHTML = PCRAed.mark(`<div class="notice ap-mb">${icon('info')}<span>What employees pay back for the charges on their own number. This is separate from paying du (the company's bill).</span></div>
      <div class="filter-chips ap-mb">${Object.entries(F).map(([k, [lbl, fn]]) => `<button class="fchip ${BillPay.f === k ? 'active' : ''}" data-bf="${k}">${lbl}<i>${U.int(L.filter(fn).length)}</i></button>`).join('')}<span class="spacer"></span><span class="small">Open: <b class="mono">${PCRAed.amt(money(L.filter(F.open[1]).reduce((a, l) => a + l.due, 0)))}</b></span></div>
      <div class="card"><div class="card-body"><div id="bpTable"></div></div></div>
      <div class="card ap-mt"><div class="card-head"><h3>${icon('history')}Payment history</h3></div><div class="card-body"><table class="ap-mini"><thead><tr><th>Date</th><th>Employee</th><th>Number · bill</th><th>Kind</th><th class="r">Amount</th><th>Reference</th><th>Recorded</th><th></th></tr></thead><tbody>
        ${d.payments.map(p => `<tr class="${p.status === 'reversed' ? 'ap-void' : ''}"><td class="mono">${dmy(p.paid_at)}</td><td>${esc(p.name || '')}</td><td class="small mono">${esc(p.service_no)} · ${esc(p.bill_no)}</td><td>${p.kind === 'waiver' ? chip('waiver', 't-slate') : chip('payment', 't-green')}${p.status === 'reversed' ? chip('reversed', 't-rose') : ''}</td><td class="r mono">${money(p.amount)}</td><td class="small">${esc(p.reference)}${p.note ? '<br><span class="muted">' + esc(p.note) + '</span>' : ''}${p.reverse_reason ? '<br><span class="ap-bad">' + esc(p.reverse_reason) + '</span>' : ''}</td><td class="small">${esc(p.created_by || '')}<br>${when(p.created_at)}</td><td>${p.status === 'posted' ? `<button class="btn btn-xs ghost" data-rev="${p.id}">Reverse</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="8" class="muted">No payments yet.</td></tr>'}</tbody></table></div></div>`);
    const t = new DataTable($('#bpTable', el), { title: 'Employee mobile bill payments', exportName: 'mobile_bill_recovery', rowKey: l => l.id, pageSize: 100, search: true, canExport: true, sort: { key: 'period_to', dir: 'desc' },
      columns: [{ key: 'emp_uid', label: 'Employee Unique ID', html: l => `<span class="mono small">${esc(l.emp_uid)}</span>` },
        { key: 'staff_name', label: 'Employee', html: l => `<b>${esc(l.staff_name)}</b>` },
        { key: 'service_no', label: 'Mobile', html: l => `<span class="mono">${esc(l.service_no)}</span>` },
        { key: 'period_to', label: 'Bill period', html: l => `${dmy(l.period_from)} – ${dmy(l.period_to)}<span class="cell-sub mono">bill ${esc(l.bill_no)}</span>`, get: l => l.period_to },
        { key: 'total', label: 'Amount', align: 'right', numeric: true, sum: true, get: l => Number(l.total), html: l => `<span class="mono">AED ${money(l.total)}</span>` },
        { key: 'paid', label: 'Paid', align: 'right', numeric: true, sum: true, get: l => Number(l.paid), html: l => `<span class="mono">AED ${money(l.paid)}</span>${Number(l.waived) ? `<span class="cell-sub">waived AED ${money(l.waived)}</span>` : ''}` },
        { key: 'due', label: 'Remaining', align: 'right', numeric: true, sum: true, html: l => l.due > 0.005 ? `<b class="mono ap-bad">AED ${money(l.due)}</b>` : `<span class="mono muted">0.00</span>` },
        { key: 'pst', label: 'Status', get: l => l.pst ? PST[l.pst][0] : 'Bill under review', html: l => l.pst ? chip(PST[l.pst][0], PST[l.pst][1]) : chip('bill under review', 't-slate plain') },
        { key: 'act', label: '', html: l => l.pst && l.due > 0.005 ? `<button class="btn btn-xs btn-primary" data-pay="${l.id}">Record</button>` : '' }],
      emptyText: 'Nothing here.' });
    t.setRows(L.filter(F[BillPay.f][1]));
    el.onclick = async e => {
      const f = e.target.closest('[data-bf]'); if (f) { BillPay.f = f.dataset.bf; return BillPay.render(el); }
      const p = e.target.closest('[data-pay]');
      if (p) { const l = L.find(x => String(x.id) === p.dataset.pay);
        const v = await ask(`Record · ${esc(l.staff_name)}`, `<p class="muted small">${esc(l.service_no)} · bill ${dmy(l.period_from)} – ${dmy(l.period_to)} · ${PCRAed.amt(money(l.total))} · remaining <b>AED ${money(l.due)}</b></p><div class="form-grid ap-form">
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

/* =============================== year calendar (v119) ===============================
   The whole year at a glance: public holidays, Eid, National Day… are marked in advance. A marked day is a paid day off
   everywhere (sheet, summary, payroll): nobody is absent, and whoever works that day is paid the hours as overtime. */
const Cal = {
  y: null, D: null, el: null, sel: null, kind: 'public_holiday',
  async render(el, parts) {
    Cal.el = el; Cal.y = /^\d{4}$/.test((parts && parts[0]) || '') ? +parts[0] : Cal.y || +todayISO().slice(0, 4); Cal.sel = null;
    if (!Cal.D || Cal.D.year !== Cal.y) el.innerHTML = PCRAed.mark(Att.tabs('calendar') + Skel.panel(8));
    Cal.D = await API.call('ap_year_calendar', { p_year: Cal.y }); Cal.draw();
  },
  // following days with the same name and type are one entry
  groups() { const g = []; Cal.D.days.forEach(d => { const l = g[g.length - 1], n = l && new Date(Date.parse(l.to + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10); if (l && n === d.date && l.reason === d.reason && l.kind === d.kind) { l.to = d.date; l.n++; } else g.push({ from: d.date, to: d.date, kind: d.kind, reason: d.reason, by: d.by, n: 1 }); }); return g; },
  draw() {
    const D = Cal.D, by = {}, wk = {}, wd = (D.work_days || []).map(Number); D.days.forEach(d => { by[d.date] = d; }); D.worked.forEach(w => { wk[w.date] = w; });
    const mon = m => { const f = new Date(Date.UTC(Cal.y, m, 1)), n = new Date(Date.UTC(Cal.y, m + 1, 0)).getUTCDate(), lead = (f.getUTCDay() + 6) % 7, key = `${Cal.y}-${pad(m + 1)}`, hn = D.days.filter(d => d.date.startsWith(key)).length;
      return `<div class="cal-m"><h4><a href="#/attendance/summary/${key}" title="Open the summary of this month">${MONTHS[m]}</a>${hn ? `<small>${U.plural(hn, 'day')} off</small>` : ''}</h4><div class="cal-g">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(x => `<i>${x}</i>`).join('')}${'<span></span>'.repeat(lead)}${Array.from({ length: n }, (_, i) => { const iso = `${key}-${pad(i + 1)}`, h = by[iso], w = wk[iso], dow = (lead + i) % 7 + 1, off = !wd.includes(dow);
        return `<button type="button" data-cd="${iso}" class="${h ? 'k-' + h.kind : off ? 'wo' : ''} ${iso === D.today ? 'now' : ''}" title="${esc(`${WD[dow]} ${dmy(iso)}${h ? ` · ${h.reason} (${offKind(h.kind)})` : off ? ' · weekly day off' : ''}${w ? ` · worked: ${w.names}` : ''}`)}">${i + 1}${w ? `<em>${w.n}</em>` : ''}</button>`; }).join('')}</div></div>`; };
    const g = Cal.groups();
    Cal.el.innerHTML = PCRAed.mark(`${Att.tabs('calendar')}
      <div class="card ap-bar ap-attbar"><div class="btn-group"><a class="btn btn-sm" href="#/calendar/${Cal.y - 1}" title="Year before">‹</a><b class="cal-y">${Cal.y}</b><a class="btn btn-sm" href="#/calendar/${Cal.y + 1}" title="Next year">›</a></div>
        <div class="cal-lg">${OFF_KINDS.map(([k, l]) => `<span><i class="k-${k}"></i>${{ government: 'Government', company: 'Company', eid: 'Eid' }[k] || l}</span>`).join('')}<span><i class="wo"></i>Weekly off</span><span><i class="wk">2</i>worked that day</span></div>
        <button class="btn btn-sm" data-cal="fixed" title="New Year (1 January) and National Day (2–3 December): the same dates every year">${icon('plus')}Add fixed holidays</button><button class="btn btn-sm btn-primary" data-cal="add">${icon('plus')}Day off</button></div>
      <div class="cal-w ap-mt"><div class="cal-year">${Array.from({ length: 12 }, (_, m) => mon(m)).join('')}</div>
        <div class="card cal-side"><div class="card-head"><h3>${icon('calendar')}Days off ${Cal.y}</h3><span class="spacer"></span><small class="muted">${U.plural(D.days.length, 'day')}</small></div><div class="card-body">
          ${g.length ? g.map((h, i) => `<div class="cal-it ${h.to < D.today ? 'past' : ''}"><i class="k-${h.kind}"></i><span class="grow"><b>${esc(h.reason)}</b><small>${dmy(h.from).slice(0, 5)}${h.n > 1 ? ' – ' + dmy(h.to).slice(0, 5) : ''} · ${WD[(new Date(h.from + 'T00:00:00Z').getUTCDay() + 6) % 7 + 1]} · ${U.plural(h.n, 'day')} · ${offKind(h.kind)}</small></span><button class="icon-btn sm ghost" data-cal-ed="${i}" title="Change">${icon('edit')}</button><button class="icon-btn sm ghost" data-cal-rm="${i}" title="Make working days again">${icon('trash')}</button></div>`).join('') : '<p class="muted">Nothing marked for this year yet. Click a day in the calendar, or drag over several days.</p>'}
          <p class="small muted ap-mt">Click a day, or drag over several days, to mark them. A marked day is a paid day off for everybody; whoever works that day is paid the hours worked as overtime.</p></div></div></div>`);
    const yr = $('.cal-year', Cal.el); let a = null, b = null;
    const at = e => { const x = e.target.closest('[data-cd]'); return x && x.dataset.cd; }, paint = () => { const [f, t] = a && b ? (a < b ? [a, b] : [b, a]) : ['', '']; $$('[data-cd]', yr).forEach(x => x.classList.toggle('sel', !!f && x.dataset.cd >= f && x.dataset.cd <= t)); };
    yr.onpointerdown = e => { const d = at(e); if (!d || e.button) return; a = b = d; paint(); };
    yr.onpointerover = e => { const d = at(e); if (a && d && e.buttons) { b = d; paint(); } };
    yr.onpointerup = () => { if (!a) return; const [f, t] = a < b ? [a, b] : [b, a]; a = b = null; const h = f === t && Cal.groups().find(x => x.from <= f && x.to >= f); Cal.form(h || { from: f, to: t }, !!h).finally(paint); };
    yr.onkeydown = e => { const d = at(e); if (d && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); const h = Cal.groups().find(x => x.from <= d && x.to >= d); Cal.form(h || { from: d, to: d }, !!h); } };
    Cal.el.onclick = e => { const x = e.target.closest('[data-cal],[data-cal-ed],[data-cal-rm]'); if (!x) return;
      if (x.dataset.calEd != null) return Cal.form(g[+x.dataset.calEd], true); if (x.dataset.calRm != null) return Cal.remove(g[+x.dataset.calRm]);
      if (x.dataset.cal === 'add') return Cal.form({ from: `${Cal.y}-${D.today.slice(5)}`, to: `${Cal.y}-${D.today.slice(5)}` }, false); if (x.dataset.cal === 'fixed') return Cal.fixed(); };
  },
  async after(from, to, msg) {
    Cal.D = await API.call('ap_year_calendar', { p_year: Cal.y }); Cal.draw();
    const drafts = Object.entries(Cal.D.payroll || {}).filter(([m, s]) => m >= from.slice(0, 7) && m <= to.slice(0, 7)), fin = drafts.filter(x => x[1] === 'finalized');
    Toast.ok(msg, fin.length ? `The payroll of ${fin.map(x => monLabel(x[0])).join(', ')} is finalized and does not change.` : drafts.length ? 'Open the payroll and press “Recalculate” to use it there.' : '');
  },
  async form(h, old) {
    const v = await ask(old ? 'Change the days off' : 'Mark days off', `<div class="form-grid ap-form">
        <label class="field span2"><span>Name *</span><input class="input" name="reason" maxlength="80" list="calNames" value="${esc(h.reason || '')}" placeholder="e.g. Eid Al Fitr"><datalist id="calNames">${['New Year', 'Eid Al Fitr', 'Arafat Day', 'Eid Al Adha', 'Islamic New Year', 'Prophet’s Birthday', 'National Day', 'Company day off', 'No electricity'].map(x => `<option value="${x}">`).join('')}</datalist></label>
        <label class="field span2"><span>Type *</span><select class="select" name="kind">${OFF_KINDS.map(([k, l]) => `<option value="${k}" ${k === (h.kind || Cal.kind) ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="field"><span>From *</span><input class="input" type="date" name="from" value="${h.from}"></label><label class="field"><span>Until *</span><input class="input" type="date" name="to" value="${h.to}"></label></div>
      <p class="muted small">Paid day off for everybody. Dates that depend on the moon can be changed here at any time.</p>`, old ? 'Save' : 'Mark as day off');
    if (!v) return; const from = v.from, to = v.to || v.from; if (!v.reason || !v.reason.trim()) return Toast.warn('Enter the name of the holiday.'); if (!from || to < from) return Toast.warn('The last day must be on or after the first day.');
    try {
      await API.call('ap_holiday_set', { p_from: from, p_to: to, p_kind: v.kind, p_reason: v.reason.trim() }); Cal.kind = v.kind;
      if (old) { const prev = d => new Date(Date.parse(d + 'T00:00:00Z') - 864e5).toISOString().slice(0, 10), next = d => new Date(Date.parse(d + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10), rm = [];   // days that no longer belong to it
        if (to < h.from || from > h.to) rm.push([h.from, h.to]); else { if (h.from < from) rm.push([h.from, prev(from)]); if (h.to > to) rm.push([next(to), h.to]); }
        for (const [a, b] of rm) await API.call('ap_holiday_clear_range', { p_from: a, p_to: b, p_reason: 'dates changed' }); }
      await Cal.after(old && h.from < from ? h.from : from, old && h.to > to ? h.to : to, old ? 'Days off changed' : 'Days off marked');
    } catch (e) { Toast.err('Not saved', e.message); await Cal.render(Cal.el, [String(Cal.y)]); }
  },
  async remove(h) {
    const v = await ask(`Working ${h.n > 1 ? 'days' : 'day'} again?`, `<p><b>${esc(h.reason)}</b> · ${dmy(h.from)}${h.n > 1 ? ' – ' + dmy(h.to) : ''}. Employees without a check-in ${h.n > 1 ? 'on these days' : 'that day'} then count as absent.</p><label class="field"><span>Why (optional)</span><input class="input" name="reason"></label>`, 'Make working days'); if (!v) return;
    try { await API.call('ap_holiday_clear_range', { p_from: h.from, p_to: h.to, p_reason: v.reason || '' }); await Cal.after(h.from, h.to, 'Working days again'); } catch (e) { Toast.err('Not done', e.message); }
  },
  async fixed() {
    const has = new Set(Cal.D.days.map(d => d.date)), l = [[`${Cal.y}-01-01`, `${Cal.y}-01-01`, 'public_holiday', 'New Year'], [`${Cal.y}-12-02`, `${Cal.y}-12-03`, 'national_day', 'National Day']].filter(x => !has.has(x[0]));
    if (!l.length) return Toast.info ? Toast.info('Already marked', 'New Year and National Day are in the calendar.') : Toast.ok('Already marked');
    const v = await ask(`Add the fixed holidays of ${Cal.y}?`, `<p>${l.map(x => `<b>${x[3]}</b> · ${dmy(x[0])}${x[0] !== x[1] ? ' – ' + dmy(x[1]) : ''}`).join('<br>')}</p><p class="muted small">Eid and the other moon-dependent holidays are announced by the government: mark them when the dates are known.</p>`, 'Add them'); if (!v) return;
    try { for (const x of l) await API.call('ap_holiday_set', { p_from: x[0], p_to: x[1], p_kind: x[2], p_reason: x[3] }); await Cal.after(l[0][0], l[l.length - 1][1], 'Fixed holidays added'); } catch (e) { Toast.err('Not saved', e.message); }
  }
};

/* =============================== office timings (v131) ===============================
   Side panel: normal hours (valid from a date) and periods with their own hours (Ramadan …). A day takes the period it is in,
   otherwise the normal hours valid on that day, so a change never touches the late / early hours of other days (ap.office_hours). */
const h12 = t => PCR.Time12.fmt(t).replace(' ', '\u00a0');      // the panel speaks AM / PM; the narrow sheet keeps 09:15
const HH = { min: t => +t.slice(0, 2) * 60 + +t.slice(3, 5), str: m => `${pad(Math.floor(m / 60) % 24)}:${pad(((m % 60) + 60) % 60)}` };
const Hours = {
  /** the timing of a day out of the list that comes with the settings */
  of(date, s) {
    const l = (s || (Att.G && Att.G.settings) || S.settings || {}).office_hours || [], d = date || todayISO();
    return l.find(h => h.kind === 'period' && h.from <= d && h.to >= d) || l.filter(h => h.kind === 'regular' && (!h.from || h.from <= d)).sort((a, b) => (b.from || '').localeCompare(a.from || ''))[0]
      || { name: '', start: '09:00', end: '19:00', late_after: '09:15', early_before: '18:30', step: 60, late_min: 15, early_min: 30 };
  },
  /** the different timings of some days: [{ h, from, to }] in the order of the days */
  parts(days) { const o = []; days.forEach(d => { const h = Hours.of(d), l = o[o.length - 1]; if (l && l.h === h) l.to = d; else o.push({ h, from: d, to: d }); }); return o; },
  /** the rule in one line for the sheet, print, PDF and Excel */
  rule(days, tag = t => t) {
    const p = Hours.parts(days), one = p.length === 1, same = p.every(x => x.h.step === p[0].h.step), step = h => `1 h, each further ${h.step} min +1 h`;
    if (one) return `${p[0].h.name ? tag(p[0].h.name) + ': late' : 'Late'} = check-in after ${tag(p[0].h.late_after)}, early = check-out before ${tag(p[0].h.early_before)} (${step(p[0].h)})`;
    return p.map(x => `${tag(x.h.name || 'Normal hours')} ${dmy(x.from).slice(0, 5)} – ${dmy(x.to).slice(0, 5)}: late after ${tag(x.h.late_after)}, early before ${tag(x.h.early_before)}${same ? '' : ` (${step(x.h)})`}`).join(' · ') + (same ? ` (${step(p[0].h)})` : '');
  },
  days(from, to) { const o = []; for (let d = new Date(from + 'T12:00:00Z'), e = new Date(to + 'T12:00:00Z'); d <= e && o.length < 400; d.setUTCDate(d.getUTCDate() + 1)) o.push(d.toISOString().slice(0, 10)); return o; },
  /** next Ramadan by the Umm al-Qura calendar (expected dates: the moon decides) */
  ramadan(after) {
    try {
      const f = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { month: 'numeric', timeZone: 'UTC' }); let from = '', to = '';
      for (let i = 0, d = new Date(after + 'T12:00:00Z'); i < 420; i++, d.setUTCDate(d.getUTCDate() + 1)) { const r = parseInt(f.format(d), 10) === 9, iso = d.toISOString().slice(0, 10); if (r) { from = from || iso; to = iso; } else if (from) break; }
      return from ? { name: `Ramadan ${from.slice(0, 4)}`, from, to } : null;
    } catch (e) { return null; }
  },
  pay(map, from, to) { const m = Object.entries(map || {}).filter(([k]) => k >= String(from).slice(0, 7) && k <= String(to).slice(0, 7)), f = m.filter(x => x[1] === 'finalized').map(x => monLabel(x[0]));
    return f.length ? `The finalized payroll of ${f.join(', ')} does not change.` : m.length ? 'Open the payroll draft and press “Recalculate” to use it there.' : ''; },

  async open(tab) {
    let sc = $('#hrScrim'), dr = $('#hrSide');
    if (!dr) {
      sc = document.createElement('div'); sc.id = 'hrScrim'; sc.className = 'scrim hr-scrim'; sc.hidden = true; dr = document.createElement('aside'); dr.id = 'hrSide'; dr.className = 'drawer hr-side';
      dr.setAttribute('role', 'dialog'); dr.setAttribute('aria-modal', 'true'); dr.setAttribute('aria-label', 'Office timings'); dr.tabIndex = -1; document.body.append(sc, dr);
      sc.onmousedown = () => Hours.leave(); document.addEventListener('keydown', e => { if (e.key === 'Escape' && dr.classList.contains('open') && $('#modalWrap').hidden) { e.preventDefault(); e.stopImmediatePropagation(); Hours.leave(); } }, true);
      dr.addEventListener('click', e => Hours.click(e)); dr.addEventListener('input', e => { if (e.target.closest('.hr-form')) { Hours.dirty = true; Hours.live(e.target); } });
    }
    Hours.back = document.activeElement; Hours.tab = tab || Hours.tab || 'regular'; Hours.edit = null; Hours.dirty = false;
    dr.innerHTML = PCRAed.mark(`<div class="dr-head"><button class="icon-btn ghost close" data-h="close" title="Close" aria-label="Close">${icon('x')}</button><div class="dr-id"><span class="avatar hr-av">${icon('clock')}</span><div style="min-width:0"><h2>Office timings</h2><p>&nbsp;</p></div></div></div><div class="dr-body">${Skel ? Skel.panel(4) : ''}</div>`);
    sc.hidden = false; requestAnimationFrame(() => { dr.classList.add('open'); dr.focus({ preventScroll: true }); });
    try { Hours.D = await API.call('ap_hours_list'); Hours.draw(); }
    catch (e) { $('.dr-body', dr).innerHTML = PCRAed.mark(`<div class="card empty-state"><h3>Could not load</h3><p>${/could not find|does not exist|schema cache/i.test(e.message) ? 'Run <b>migrations/SQL_094.sql</b> in Supabase first.' : esc(e.message)}</p></div>`); }
  },
  async leave() { if (Hours.dirty && !(await Modal.confirm('Close without saving?', 'The changed timing is not saved yet.', 'Close', true))) return; Hours.dirty = false; $('#hrSide').classList.remove('open'); $('#hrScrim').hidden = true; if (Hours.back && Hours.back.isConnected) Hours.back.focus(); if (/settings\/hours/.test(location.hash)) history.replaceState(null, '', '#/settings'); },

  form(o) {
    const per = o.kind === 'period';
    return `<div class="card hr-form" data-kind="${o.kind}"><div class="hr-g">
      ${per ? `<label class="field hr-n"><span>Name</span><input class="input" name="name" maxlength="60" value="${esc(o.name || '')}" placeholder="e.g. Ramadan 2027"></label>
        <label class="field"><span>First day</span><input class="input" type="date" name="from" value="${o.from || ''}"></label><label class="field"><span>Last day</span><input class="input" type="date" name="to" value="${o.to || ''}"></label>` : ''}
      <label class="field"><span>Office opens</span><input class="input hr-t" type="time" name="start" value="${o.start}"></label><label class="field"><span>Office closes</span><input class="input hr-t" type="time" name="end" value="${o.end}"></label>
      ${per ? '' : `<label class="field"><span>Valid from</span>${o.id && !o.from ? '<input class="input" value="Since the start" disabled>' : `<input class="input" type="date" name="from" value="${o.from || Hours.D.today}">`}</label>`}
      <label class="field"><span>Late, after opening</span><span class="hr-u"><input class="input" type="number" name="late_min" min="0" max="240" step="5" value="${o.late_min}"><i>min</i></span></label>
      <label class="field"><span>Early, before closing</span><span class="hr-u"><input class="input" type="number" name="early_min" min="0" max="240" step="5" value="${o.early_min}"><i>min</i></span></label>
      <label class="field"><span>Then 1 h more every</span><span class="hr-u"><input class="input" type="number" name="step" min="15" max="240" step="5" value="${o.step || 60}"><i>min</i></span></label></div>
      <div class="hr-q">Closes at ${['16:00', '16:30', '17:00', '19:00'].map(t => `<button type="button" class="fchip" data-end="${t}">${h12(t)}</button>`).join('')}</div>
      <div class="hr-live" aria-live="polite"></div>
      <div class="hr-act"><small class="muted">${per ? 'Before and after these days the normal hours count.' : o.id ? (o.from ? '' : 'This changes all days without other hours.') : 'Days before this date keep the hours they have.'}</small><span class="spacer"></span>${o.cancel ? '<button type="button" class="btn btn-sm" data-h="cancel">Cancel</button>' : ''}<button type="button" class="btn btn-sm btn-primary" data-h="save">${icon('check')}${o.id ? 'Save changes' : per ? 'Save period' : 'Save hours'}</button></div></div>`;
  },
  line(h) {
    const t = Hours.D.today, now = Hours.D.now && Hours.D.now.id === h.id, per = h.kind === 'period', old = per ? h.to < t : !now && (h.from || '') <= t && Hours.D.regular.some(x => x !== h && (x.from || '') > (h.from || '') && x.from <= t);
    const next = per ? '' : Hours.D.regular.filter(x => (x.from || '') > (h.from || '')).map(x => x.from).sort()[0];
    return `<div class="hr-l ${now ? 'now' : ''} ${old ? 'old' : ''}"><span class="hr-tm">${h12(h.start)} – ${h12(h.end)}</span><span class="grow"><b>${per ? esc(h.name) : h.from ? `From ${dmy(h.from)}` : 'Since the start'}${!per && next ? ` <small>until the hours from ${dmy(next)}</small>` : ''}</b><small>${per ? `${dmy(h.from)} – ${dmy(h.to)} · ` : ''}late after ${h12(h.late_after)} · early out before ${h12(h.early_before)}</small></span>
      ${now ? chip('today', 't-green') : per && h.from > t ? chip('coming', 't-sky plain') : old ? chip('past', 't-slate plain') : !per && (h.from || '') > t ? chip('coming', 't-sky plain') : ''}
      <button type="button" class="icon-btn ghost" data-ed="${h.id}" title="Change" aria-label="Change">${icon('edit')}</button>${per || h.from ? `<button type="button" class="icon-btn ghost" data-rm="${h.id}" title="Remove" aria-label="Remove">${icon('trash')}</button>` : '<span class="hr-sp"></span>'}</div>`;
  },
  draw() {
    const D = Hours.D, n = D.now || {}, dr = $('#hrSide'), per = Hours.tab === 'periods', all = D.regular.concat(D.periods), e = Hours.edit;
    const cur = D.regular.filter(h => (h.from || '') <= D.today).sort((a, b) => (b.from || '').localeCompare(a.from || ''))[0] || D.regular[0];
    let form = '';
    if (e && e.id) form = Hours.form({ ...all.find(h => h.id === e.id), cancel: true });
    else if (per && e) { const last = D.periods[0], r = Hours.ramadan(D.today), free = r && !D.periods.some(p => p.from <= r.to && p.to >= r.from) ? r : { name: '', from: '', to: '' }; form = Hours.form({ kind: 'period', start: cur.start, end: last ? last.end : '16:00', late_min: cur.late_min, early_min: cur.early_min, step: cur.step, ...free, cancel: true }); if (free.from) form = form.replace('<div class="hr-live"', '<p class="hr-note">Expected dates of Ramadan. Change them when the first and last day are announced.</p><div class="hr-live"'); }
    else if (!per) form = Hours.form({ ...cur, id: null, from: '', kind: 'regular' });
    dr.innerHTML = PCRAed.mark(`<div class="dr-head"><button class="icon-btn ghost close" data-h="close" title="Close" aria-label="Close">${icon('x')}</button><div class="dr-id"><span class="avatar hr-av">${icon('clock')}</span><div style="min-width:0"><h2>Office timings</h2><p>Today ${chip(n.name || 'Normal hours', n.name ? 't-violet' : 't-green')}<span><b>${h12(n.start)} – ${h12(n.end)}</b> · late after ${h12(n.late_after)} · early out before ${h12(n.early_before)}</span></p></div></div></div>
      <div class="dr-tabs" role="tablist"><button type="button" role="tab" aria-selected="${!per}" class="${per ? '' : 'on'}" data-t="regular">Normal hours</button><button type="button" role="tab" aria-selected="${per}" class="${per ? 'on' : ''}" data-t="periods">Ramadan &amp; other periods${D.periods.length ? `<i>${D.periods.length}</i>` : ''}</button></div>
      <div class="dr-body">${per && !e ? `<button type="button" class="btn hr-add" data-h="add">${icon('plus')}Add a period</button>` : ''}${form}
        ${per ? (D.periods.length ? `<div class="card hr-list">${D.periods.map(Hours.line).join('')}</div>` : e ? '' : '<div class="card empty-state hr-e"><h3>No special periods</h3><p>Add Ramadan or any other days with their own hours. They start and end by themselves.</p></div>')
      : `<div class="card hr-list"><h4>Normal hours by date</h4>${D.regular.map(Hours.line).join('')}</div>`}</div>`);
    Hours.live();
  },
  read() { const f = $('#hrSide .hr-form'); if (!f) return null; const v = vals(f); return { ...v, kind: f.dataset.kind }; },
  live(t) {
    const f = $('#hrSide .hr-form'); if (!f) return; const v = Hours.read(), box = $('.hr-live', f), ok = /^\d\d:\d\d$/.test(v.start) && /^\d\d:\d\d$/.test(v.end);
    if (t && t.name === 'from' && v.kind === 'period' && v.from && (!v.to || v.to < v.from)) { $('[name=to]', f).min = v.from; }
    $$('[data-end]', f).forEach(b => b.classList.toggle('active', b.dataset.end === v.end));
    const s = ok ? HH.min(v.start) : 0, e = ok ? HH.min(v.end) : 0, la = s + (+v.late_min || 0), eb = e - (+v.early_min || 0), st = +v.step || 60;
    if (!ok || e <= s || eb <= la) { box.innerHTML = PCRAed.mark(`<p class="hr-bad">${icon('alert')}${!ok ? 'Enter the opening and closing time.' : e <= s ? 'The closing time must be after the opening time.' : 'The minutes are too many for these hours.'}</p>`); return; }
    const w = x => ((x - s) / (e - s) * 100).toFixed(2), at = m => h12(HH.str(m)), late = at(la), early = at(eb);
    box.innerHTML = PCRAed.mark(`<div class="hr-bar" aria-hidden="true"><i class="a" style="width:${w(la)}%"></i><i class="b" style="left:${w(la)}%;right:${(100 - w(eb)).toFixed(2)}%"></i><i class="c" style="left:${w(eb)}%"></i></div><div class="hr-ends" aria-hidden="true"><span>${h12(v.start)}</span><span>${h12(v.end)}</span></div>
      <div class="hr-r"><span><b>In by ${late}</b> on time</span><span><b>${at(la + 1)} – ${at(la + st)}</b> 1 h late</span><span><b>${at(la + st + 1)}</b> on 2 h …</span></div>
      <div class="hr-r e"><span><b>Out from ${early}</b> full day</span><span><b>${at(eb - st)} – ${at(eb - 1)}</b> 1 h early</span><span><b>before ${at(eb - st)}</b> 2 h …</span></div>`);
  },
  async click(e) {
    const q = s => e.target.closest(s); let b;
    if ((b = q('[data-end]'))) { const i = $('#hrSide [name=end]'); i.value = b.dataset.end; Hours.dirty = true; return Hours.live(i); }
    if ((b = q('[data-t]')) || (b = q('[data-ed]')) || q('[data-h=add]') || q('[data-h=cancel]')) {
      if (Hours.dirty && !(await Modal.confirm('Leave without saving?', 'The changed timing is not saved yet.', 'Leave', true))) return; Hours.dirty = false;
      if (b && b.dataset.t) { Hours.tab = b.dataset.t; Hours.edit = null; } else if (b) Hours.edit = { id: +b.dataset.ed }; else Hours.edit = q('[data-h=add]') ? {} : null;
      Hours.draw(); $('#hrSide .dr-body').scrollTop = 0; if (Hours.edit) { const i = $('#hrSide .hr-form input:not([disabled])'); if (i) i.focus(); } return;
    }
    if (q('[data-h=close]')) return Hours.leave();
    if ((b = q('[data-rm]'))) {
      const h = Hours.D.regular.concat(Hours.D.periods).find(x => x.id === +b.dataset.rm), per = h.kind === 'period';
      if (!(await Modal.confirm(per ? `Remove “${h.name}”?` : `Remove the hours from ${dmy(h.from)}?`, per ? `${dmy(h.from)} – ${dmy(h.to)} get the normal hours again. Late and early hours of these days are counted again.` : 'The hours before them count on these days again. Late and early hours are counted again.', 'Remove', true))) return;
      try { await Hours.after(await API.call('ap_hours_remove', { p_id: h.id }), 'Timing removed'); } catch (err) { Toast.err('Not removed', err.message); } return;
    }
    if ((b = q('[data-h=save]'))) {
      const v = Hours.read(), id = (Hours.edit && Hours.edit.id) || null; busy(b, true, 'Saving…');
      try { await Hours.after(await API.call('ap_hours_save', { p_id: id, p_data: v }), 'Office timing saved'); } catch (err) { busy(b, false); Toast.err('Not saved', err.message); }
    }
  },
  async after(r, title) {
    Hours.dirty = false; Hours.edit = null; const b = r.before, a = r.after;
    const eff = b && a && (b.late !== a.late || b.early !== a.early) ? [b.late !== a.late ? `late hours ${b.late} → ${a.late}` : '', b.early !== a.early ? `early hours ${b.early} → ${a.early}` : ''].filter(Boolean).join(', ') : '';
    Toast.ok(title, [eff && `All employees on these days: ${eff}.`, eff && Hours.pay(r.payroll, r.from, r.to)].filter(Boolean).join(' '));
    const [D, s] = await Promise.all([API.call('ap_hours_list'), API.call('ap_settings_get')]); Hours.D = D; S.settings = s; if (Att.G) Att.G.settings = s;
    if ($('#hrSide').classList.contains('open')) Hours.draw();
    if (S.view === 'settings') { const c = $('#stHours'); if (c) c.innerHTML = PCRAed.mark(Hours.card()); } else App.route();
  },
  /** the short line on the settings page */
  card() { const h = Hours.of(todayISO(), S.settings), l = (S.settings.office_hours || []).filter(x => x.kind === 'period' && x.to >= todayISO()).sort((a, b) => a.from.localeCompare(b.from)).filter(x => x.from > todayISO());
    return `<div class="hr-l now"><span class="hr-tm">${h12(h.start)} – ${h12(h.end)}</span><span class="grow"><b>${esc(h.name || 'Normal hours')} · today</b><small>late after ${h12(h.late_after)} · early out before ${h12(h.early_before)}${l[0] ? ` · next: ${esc(l[0].name)} from ${dmy(l[0].from)}, ${h12(l[0].start)} – ${h12(l[0].end)}` : ''}</small></span><button type="button" class="btn btn-sm" data-hours>${icon('clock')}Office timings</button></div>`; }
};
window.addEventListener('hashchange', () => { const d = $('#hrSide'); if (d && d.classList.contains('open') && !Hours.dirty && !/settings\/hours/.test(location.hash)) Hours.leave(); });   // browser back
document.addEventListener('click', e => { const b = e.target.closest('[data-hours]'); if (b) Hours.open(b.dataset.hours || ''); });

/* =============================== settings =============================== */
const Settings = {
  ltRow(t) { return `<tr data-key="${esc(t.key || '')}"><td><input class="input input-sm" data-lt="label" value="${esc(t.label || '')}" placeholder="e.g. Study leave"></td><td><input class="input input-sm" data-lt="short" value="${esc(t.short || '')}" style="width:110px" placeholder="Short name"></td>
    <td><input type="checkbox" data-lt="paid" ${t.paid !== false ? 'checked' : ''}></td><td><input type="checkbox" data-lt="cert" ${t.cert ? 'checked' : ''}></td><td><input type="checkbox" data-lt="active" ${t.active !== false ? 'checked' : ''}></td></tr>`; },
  async render(el, parts) {
    const s = S.settings = await API.call('ap_settings_get'); if (parts && parts[0] === 'hours') Hours.open(parts[1]);
    const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    el.innerHTML = PCRAed.mark(`<div class="card"><div class="card-head"><h3>${icon('gear')}Attendance</h3></div><div class="card-body"><div class="form-grid ap-form">
        ${field('office_name', 'Office', s.office_name, { cls: 'span2' })}
        ${field('office_lat', 'Office latitude', s.office_lat, { type: 'number', mono: true, attrs: 'step="0.000001"' })}${field('office_lng', 'Office longitude', s.office_lng, { type: 'number', mono: true, attrs: 'step="0.000001"' })}
        ${field('radius_m', 'Allowed radius (m)', s.radius_m, { type: 'number', attrs: 'min="50" max="100" step="1"', hint: 'Between 50 and 100 m (default 75)' })}
        ${field('max_accuracy_m', 'Required GPS accuracy (±m)', s.max_accuracy_m, { type: 'number', attrs: 'min="10" max="150"', hint: 'Readings less accurate than this are refused' })}
        ${field('max_position_age_s', 'Maximum age of the reading (s)', s.max_position_age_s, { type: 'number', attrs: 'min="15" max="600"' })}
        <div class="field span2"><span>Working hours, late and early out</span><div id="stHours">${Hours.card()}</div></div>
        <div class="field span2"><span>Overtime</span><label class="ap-chk"><input type="checkbox" id="stOt" ${s.ot_off_days !== false ? 'checked' : ''}>Pay the hours worked on a Sunday or public holiday<small class="muted"> (rate per hour = salary ÷ days ÷ 10)</small></label></div>
        <div class="field span2"><span>Working days</span><div class="ap-days">${DAYS.map((d, i) => `<label class="ap-chk"><input type="checkbox" data-wd="${i + 1}" ${(s.work_days || []).map(Number).includes(i + 1) ? 'checked' : ''}>${d}</label>`).join('')}</div><small>Other days (Sunday) are paid days off. Public holidays: click the date in Monthly Attendance.</small></div>
      </div><p class="muted small ap-mt">Map check: <a href="https://www.google.com/maps?q=${s.office_lat},${s.office_lng}" target="_blank" rel="noopener">open the office coordinates</a>.</p></div></div>
      <div class="card ap-mt"><div class="card-head"><h3>${icon('calendar')}Leave types</h3><span class="spacer"></span><button class="btn btn-xs" id="ltAdd">${icon('plus')}Leave type</button></div><div class="card-body">
        <table class="ap-mini ap-lt"><thead><tr><th>Name</th><th>On the sheet</th><th>Paid by default</th><th>Ask for medical certificate</th><th>In use</th></tr></thead><tbody id="ltBody">${(s.leave_types || []).map(t => Settings.ltRow(t)).join('')}</tbody></table>
        <p class="muted small ap-mt">Used when an absent day is marked as leave (Monthly Attendance → click the day). “Paid” is only the default — it can be changed for each leave. A type in use cannot be deleted, only switched off.</p></div></div>
      <div class="card ap-mt"><div class="card-head"><h3>${icon('xls')}WPS / SIF file</h3></div><div class="card-body"><div class="form-grid ap-form">
        ${field('mol_company_no', 'MOL Company Number', s.mol_company_no, { mono: true, ph: 'DMCC000126805' })}${field('employer_routing_code', 'Employer Routing Bank Code', s.employer_routing_code, { mono: true, ph: '9 digits' })}${field('currency', 'Payment currency', s.currency || 'AED', { mono: true })}</div></div></div>
      <div class="card ap-mt"><div class="card-head"><h3>${icon('receipt')}du bill reading</h3></div><div class="card-body"><div class="form-grid ap-form">
        ${field('du_nontaxable_codes', 'Non-taxable item codes', (s.du_nontaxable_codes || []).join(', '), { mono: true, cls: 'span2', hint: 'Short codes whose amounts carry no VAT (third-party parking: 1003, 5156, 9911 — they add up exactly to the non-taxable amount of the October 2026 bill). The import checks that they match the bill.' })}</div></div></div>
      <div class="btn-group ap-mt"><button class="btn btn-primary" id="stSaveSet">${icon('check')}Save settings</button></div>
      <div class="card ap-mt"><div class="card-head"><h3>${icon('shield')}How the location check works</h3></div><div class="card-body small ap-howto">
        <p>The phone's browser reports its GPS position and how accurate it is. The <b>database</b> (not the phone) checks the distance to the office, the accuracy (±${esc(s.max_accuracy_m)} m or better) and how old the reading is, and uses its own clock for the time. Refused attempts are kept with the reason.</p>
        <p><b>Limits of browser location:</b> a phone with developer tools or a "fake GPS" app can report a false position — no web page can fully prevent that. Protection here: only approved phones (a random device key, approved by you), fresh high-accuracy readings, server time, a log of every attempt with coordinates and accuracy, and a rate limit. Look at the refused-attempts list and unusual distances in the monthly sheet.</p></div></div>
      <div class="card ap-mt"><div class="card-head"><h3>${icon('history')}Activity log</h3><span class="spacer"></span>${PCR.Shell.logsBtn('payroll')}</div><div class="card-body"><div id="logTable"></div></div></div>`);
    $('#ltAdd', el).onclick = () => { $('#ltBody', el).insertAdjacentHTML('beforeend', PCRAed.mark(Settings.ltRow({ key: '', label: '', short: '', paid: true, cert: false, active: true }))); $('#ltBody tr:last-child [data-lt="label"]', el).focus(); };
    $('#stSaveSet', el).onclick = async e => {
      const btn = e.target.closest('button'), v = vals(el);
      Object.keys(v).filter(k => k.startsWith('lt_')).forEach(k => delete v[k]);
      const used = new Set();
      v.leave_types = $$('#ltBody tr', el).map(tr => { const g = k => $(`[data-lt="${k}"]`, tr); const label = g('label').value.trim(); if (!label) return null;
        let key = tr.dataset.key || label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').replace(/^(\d)/, 'l$1').slice(0, 30) || 'leave';
        if (!/^[a-z]/.test(key)) key = 'l_' + key; let k2 = key, n = 2; while (used.has(k2)) k2 = key + '_' + n++; used.add(k2);
        return { key: k2, label, short: g('short').value.trim() || label.split(/[\s/(]+/)[0], paid: g('paid').checked, cert: g('cert').checked, active: g('active').checked }; }).filter(Boolean);
      v.ot_off_days = !!($('#stOt', el) || {}).checked;
      v.work_days = $$('[data-wd]', el).filter(x => x.checked).map(x => Number(x.dataset.wd));
      v.du_nontaxable_codes = String(v.du_nontaxable_codes || '').split(/[\s,;]+/).filter(Boolean);
      ['office_lat', 'office_lng', 'radius_m', 'max_accuracy_m', 'max_position_age_s'].forEach(k => { v[k] = Number(v[k]); });
      busy(btn, true, 'Saving…');
      try { S.settings = await API.call('ap_settings_save', { p_data: v }); Toast.ok('Settings saved'); } catch (err) { Toast.err('Not saved', err.message); } finally { busy(btn, false); }
    };
    const log = await API.call('ap_audit', { p_limit: 500 });
    const t = new DataTable($('#logTable', el), { title: 'Activity', exportName: 'attendance_payroll_log', rowKey: a => a.id, pageSize: 50, search: true, sort: { key: 'at', dir: 'desc' },
      columns: [{ key: 'at', label: 'When', html: a => when(a.at) }, { key: 'username', label: 'User', html: a => esc(a.username || 'system / phone') }, { key: 'entity', label: 'What' }, { key: 'summary', label: 'Change', html: a => esc(a.summary) }], emptyText: 'Nothing yet.' });
    t.setRows(log);
    const lg = $('[data-logs]', el); if (lg) lg.onclick = () => PCR.Shell.logs(['payroll'], async () => { try { t.setRows(await API.call('ap_audit', { p_limit: 500 })); } catch (e) { /* the list stays */ } });
  }
};

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => App.boot()); else App.boot();
})();
