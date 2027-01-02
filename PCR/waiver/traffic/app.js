/* =====================================================================
   PRS · Traffic Fines & Salik Trips (v35)
   #/fines            fines: review → assigned → invoiced → e-mailed → paid (payable: Ticket Status Yes)
   #/fines/nonpayable non-payable fines (Ticket Status No): black points transfer, follow-ups, forms (np.js, v75)
   #/fines/invoices   fine invoices
   #/salik            Salik trips (same flow)
   #/salik/invoices   Salik invoices
   #/imports          upload history     #/settings   e-mail sender / Cc / signature
   Data: schema tr (migrations/SQL_016.sql). Matching to the rental is done in
   the database: the Caryaati contract active on that plate at that exact time.
   ===================================================================== */
(function (global) {
'use strict';
const { U, API, $, $$, icon, Toast, Modal, DataTable, Libs, Perms, Shell, Theme, ROOT, Skel } = global.PCR;
const esc = U.esc;
const money = n => (Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dmy = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
const dmyhm = iso => { const s = String(iso || ''); const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(s); return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : dmy(s); };
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const norm = s => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const str = v => v == null ? '' : typeof v === 'number' ? (Number.isInteger(v) ? v.toFixed(0) : String(v)) : String(v).replace(/ /g, ' ').trim();
// libraries: the self-hosted copies of the Collection Center (no CDN needed)
let XL = null;
async function xlsx() { if (!XL) XL = await import(new URL('../collection-center/js/vendor/sheetjs/xlsx.js', document.baseURI).href); global.XLSX = global.XLSX || XL; return XL; }
async function pdfLib() {
  if (!(global.jspdf && global.jspdf.jsPDF)) await Libs.script(new URL('../collection-center/js/vendor/jspdf/jspdf.umd.min.js', document.baseURI).href);
  return global.jspdf.jsPDF;
}
const num = v => { const n = Number(String(v ?? '').replace(/[,\s]/g, '')); return Number.isFinite(n) ? n : 0; };

const S = { me: null, view: 'fines', kind: 'fines', data: { fines: null, salik: null }, scope: { fines: 'open', salik: 'open' }, stage: { fines: 'review', salik: 'review' },
  range: { fines: { from: '', to: '' }, salik: { from: '', to: '' } }, settings: {}, can: {}, importsOf: {}, helper: null };
const can = (area, action = 'view') => Perms.can(S.me, area, action);
const AREA = { fines: 'tr.fines', salik: 'tr.salik' };
const KIND_WORD = { fines: ['fine', 'fines'], salik: ['trip', 'trips'] };

const STATUS = {
  review:    ['Review', 't-amber', 'Not matched with certainty — choose the rental'],
  assigned:  ['To invoice', 't-blue', 'Matched to a rental — make the invoice'],
  invoiced:  ['Invoiced', 't-violet', 'Invoice made — e-mail the customer'],
  emailed:   ['E-mailed', 't-indigo', 'Customer told — waiting for payment'],
  paid:      ['Paid', 't-green', 'Paid'],
  ext:       ['Paid by Customer to Relevant Department', 't-teal', 'The customer paid the department himself — not a PRS receipt'],   // v117
  waived:    ['Waived', 't-slate', 'Not charged to the customer'],
  cancelled: ['Cancelled', 't-slate', 'Cancelled']
};
const stOf = r => (r.ext_paid ? STATUS.ext : STATUS[r.status]);
const MATCH = { auto: ['Matched', 't-green'], manual: ['By hand', 't-teal'], ambiguous: ['Two rentals', 't-rose'], between: ['Between rentals', 't-amber'],
  no_rental: ['No rental', 't-amber'], unknown_vehicle: ['Unknown plate', 't-rose'], no_time: ['No time', 't-rose'], none: ['—', 't-slate'] };
const settings = () => Object.assign({ from: 'Premium Car Rentals DMCC <contact@pcr.ae>', cc: 'billing@pcr.ae; mo@pcr.ae', sign_name: 'Zafar Yousuf', sign_title: 'Accounts Team / Collection',
  web: 'www.pcr.ae', phone: '+971 4 360 9991', address: 'Jumeirah Lakes Tower | Cluster G | Building: JBC-1 | Ground Floor Lobby', emirate: 'DUBAI' }, S.settings || {});

/* =============================== reading the reports =============================== */
function parseDateCell(v) {
  const r = { d: null, m: null, y: null, hh: null, mm: null, ss: 0 };
  if (typeof v === 'number') { const p = XL.SSF.parse_date_code(v); if (p) Object.assign(r, { d: p.d, m: p.m, y: p.y, hh: p.H, mm: p.M, ss: p.S }); return r; }
  const s = str(v);
  let m = /(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/.exec(s);
  if (m) { r.d = +m[1]; r.m = +m[2]; r.y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; }
  else if ((m = /(\d{1,2})[\s\-]([A-Za-z]{3})[A-Za-z]*[\s\-](\d{4})/.exec(s))) { r.d = +m[1]; r.m = MON.findIndex(x => x.toLowerCase() === m[2].toLowerCase()) + 1 || null; r.y = +m[3]; }
  else if ((m = /(\d{4})-(\d{2})-(\d{2})/.exec(s))) { r.y = +m[1]; r.m = +m[2]; r.d = +m[3]; }
  const t = /(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?/.exec(s.replace(/^\d{4}-\d{2}-\d{2}/, ''));
  if (t) { let h = +t[1]; const ap = (t[4] || '').toLowerCase(); if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0; r.hh = h; r.mm = +t[2]; r.ss = +(t[3] || 0); }
  return r;
}
function timeFromCell(v) {
  if (typeof v === 'number' && v < 1) { const t = Math.round(v * 86400); return { hh: Math.floor(t / 3600) % 24, mm: Math.floor(t / 60) % 60, ss: t % 60 }; }
  const r = parseDateCell(v); return { hh: r.hh, mm: r.mm, ss: r.ss };
}
function isoOf(dv, tv) {
  const d = parseDateCell(dv);
  if (!d.y || !d.m || !d.d) return null;
  let { hh, mm, ss } = d;
  if (tv !== undefined && tv !== '') { const t = timeFromCell(tv); if (t.hh != null) ({ hh, mm, ss } = t); }
  if (hh == null) return null;                        // no time: cannot be matched to a rental safely
  const p = n => String(n).padStart(2, '0');
  return `${d.y}-${p(d.m)}-${p(d.d)}T${p(hh)}:${p(mm)}:${p(ss || 0)}`;
}
const whenText = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso || ''); if (!m) return ''; const h = +m[4]; return `${m[3]} ${MON[+m[2] - 1]} ${m[1]}, ${h % 12 || 12}:${m[5]} ${h >= 12 ? 'pm' : 'am'}`; };
const findCol = (hdr, names) => { for (const n of names) { const i = hdr.indexOf(n); if (i >= 0) return i; } return -1; };

// Dubai Police "traffic violations" export (same reading as the fines workflow project)
function parseFines(wb) {
  const out = [], info = { sheets: [], declaredCount: null, declaredAmount: null, fileNo: '' }, problems = [];
  for (const name of wb.SheetNames) {
    const rows = XL.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: '' });
    const h = rows.findIndex(r => r.some(c => norm(c) === 'ticketnumber'));
    if (h < 0) continue;
    const hdr = rows[h].map(norm);
    let main = false;
    for (let i = 0; i < h; i++) {
      const hh = rows[i].map(norm);
      if (hh.includes('totaltickets') && rows[i + 1]) { const nx = rows[i + 1]; info.fileNo = str(nx[hh.indexOf('trafficfileno')]); info.declaredCount = +str(nx[hh.indexOf('totaltickets')]) || null; info.declaredAmount = +str(nx[hh.indexOf('totalamount')]) || null; main = true; }
    }
    const c = { plate: findCol(hdr, ['platenumber']), cat: findCol(hdr, ['platecategory']), code: findCol(hdr, ['platecode']), no: findCol(hdr, ['ticketnumber']),
      date: findCol(hdr, ['ticketdate']), time: findCol(hdr, ['tickettime']), src: findCol(hdr, ['finessource', 'finesource', 'source']),
      fee: findCol(hdr, ['ticketfee', 'valueinsteadofbooking']), off: findCol(hdr, ['thetermsoftheoffense', 'textviolation', 'offense']),
      days: findCol(hdr, ['numberofdaysofbooking']), status: findCol(hdr, ['ticketstatus']) };
    let n = 0;
    for (let i = h + 1; i < rows.length; i++) {
      const r = rows[i]; const no = str(r[c.no]);
      if (!no || !/\d/.test(no)) continue;
      let plate = str(r[c.plate]), cat = c.cat >= 0 ? str(r[c.cat]) : '', code = c.code >= 0 ? str(r[c.code]) : '';
      if (c.cat < 0 && plate.includes(' ')) { const p = plate.split(/\s+/); plate = p[0]; cat = p[1] || ''; code = p.slice(2).join(' '); }
      const iso = isoOf(r[c.date], c.time >= 0 ? r[c.time] : '');
      if (!iso) problems.push(`Ticket ${no}: date / time could not be read — it will wait in Review.`);
      if (c.fee < 0 || !Number.isFinite(Number(String(r[c.fee]).replace(/[,\s]/g, '')))) problems.push(`Ticket ${no}: amount could not be read.`);
      out.push({ ticket_no: no, plate_no: plate, plate_code: code, plate_category: cat, source: c.src >= 0 ? str(r[c.src]) : '', fine_at: iso, fine_when: iso ? whenText(iso) : str(r[c.date]),
        report_fee: num(r[c.fee]), offense: c.off >= 0 ? str(r[c.off]) : '', ticket_status: c.status >= 0 ? str(r[c.status]) : '', booking_days: c.days >= 0 ? str(r[c.days]) : '', sheet: name, traffic_file_no: info.fileNo });
      n += 1;
    }
    info.sheets.push(`${name}: ${n}`);
    if (main) { info.mainSheet = name; info.mainRows = n; }
  }
  return { list: out, info, problems };
}

// RTA Salik "Trips Report" export (ExportTrips.xls)
function parseSalik(wb) {
  const out = [], info = { sheets: [], account: '', period: '', declaredCount: null, declaredAmount: null }, problems = [];
  for (const name of wb.SheetNames) {
    const rows = XL.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: '' });
    rows.slice(0, 12).forEach(r => r.forEach(c => { const s = str(c); if (/Account No/i.test(s)) info.account = s.replace(/.*Account No:?\s*/i, ''); if (/Trip\(s\) From/i.test(s)) info.period = s.replace(/Trip\(s\)\s*/i, ''); }));
    const h = rows.findIndex(r => r.some(c => norm(c) === 'transactionid'));
    if (h < 0) continue;
    const hdr = rows[h].map(norm);
    const c = { id: findCol(hdr, ['transactionid']), date: findCol(hdr, ['tripdate']), time: findCol(hdr, ['triptime']), post: findCol(hdr, ['transactionpostdate']),
      gate: findCol(hdr, ['tollgate']), dir: findCol(hdr, ['direction']), tag: findCol(hdr, ['tagnumber']), emirate: findCol(hdr, ['emirate']), cat: findCol(hdr, ['category']),
      code: findCol(hdr, ['code']), plate: findCol(hdr, ['number', 'platenumber']), amount: findCol(hdr, ['amountaed', 'amount']), vat: findCol(hdr, ['5vatamountaed', 'vatamountaed', 'vat']) };
    if (c.amount < 0 || c.date < 0) { problems.push(`Sheet ${name}: the Amount / Trip Date columns were not found.`); continue; }
    let n = 0;
    for (let i = h + 1; i < rows.length; i++) {
      const r = rows[i]; const id = str(r[c.id]);
      if (!id || !/\d/.test(id)) {                     // totals line at the bottom
        const t = r.map(str); const ti = t.findIndex(x => /TotalTrips/i.test(x)); if (ti >= 0) info.declaredCount = num(t[ti + 1]);
        const ai = t.findIndex(x => /Total Amount/i.test(x)); if (ai >= 0) info.declaredAmount = num(t[ai + 1]);
        continue;
      }
      const iso = isoOf(r[c.date], c.time >= 0 ? r[c.time] : '');
      if (!iso) problems.push(`Trip ${id}: date / time could not be read — it will wait in Review.`);
      const post = parseDateCell(r[c.post]);
      out.push({ txn_id: id, trip_at: iso, post_date: post.y ? `${post.y}-${String(post.m).padStart(2, '0')}-${String(post.d).padStart(2, '0')}` : null, gate: str(r[c.gate]), direction: c.dir >= 0 ? str(r[c.dir]) : '',
        tag_no: c.tag >= 0 ? str(r[c.tag]) : '', plate_no: str(r[c.plate]), plate_code: c.code >= 0 ? str(r[c.code]) : '', plate_category: c.cat >= 0 ? str(r[c.cat]) : '',
        plate_emirate: c.emirate >= 0 ? str(r[c.emirate]) : '', amount: num(r[c.amount]), report_vat: c.vat >= 0 ? num(r[c.vat]) : 0 });
      n += 1;
    }
    info.sheets.push(`${name}: ${n}`);
  }
  return { list: out, info, problems };
}

// Caryaati fine invoices Excel (Contract No · Inv# · Customer · Fine No …): Caryaati invoice numbers only
function parseCaryaatiInvoices(wb) {
  const out = [];
  for (const name of wb.SheetNames) {
    const rows = XL.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: '' });
    const h = rows.findIndex(r => { const n = r.map(norm); return n.includes('fineno') && (n.includes('inv') || n.includes('invoice') || n.includes('invoiceno')); });
    if (h < 0) continue;
    const hdr = rows[h].map(norm), fi = hdr.indexOf('fineno'), ii = findCol(hdr, ['inv', 'invoice', 'invoiceno', 'invoicenumber']);
    rows.slice(h + 1).forEach(r => { const f = str(r[fi]), inv = str(r[ii]); if (/\d/.test(f) && inv) out.push({ fine_no: f, inv }); });
  }
  return out;
}

// (v75) Caryaati fines report: Contract no. · Inv. · Customer · Mobile · Email · Inv. Date · Trip Date Time · Fine No · Plate No. · amounts · Status · Remarks
function parseCaryaatiFines(wb) {
  const out = [];
  for (const name of wb.SheetNames) {
    const rows = XL.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: '' });
    const h = rows.findIndex(r => { const n = r.map(norm); return n.includes('fineno') && (n.includes('contractno') || n.includes('inv') || n.includes('invoiceno')); });
    if (h < 0) continue;
    const hdr = rows[h].map(norm), col = names => findCol(hdr, names);
    const c = { fine: col(['fineno']), cn: col(['contractno', 'contract']), inv: col(['inv', 'invoice', 'invoiceno', 'invoicenumber']), cust: col(['customer', 'customername']),
      mob: col(['mobile', 'mobileno']), em: col(['email']), invd: col(['invdate', 'invoicedate']), trip: col(['tripdatetime', 'tripdate', 'finedate']), plate: col(['plateno', 'plate']),
      fa: col(['fineamount']), rta: col(['rtaamount']), sur: col(['surchargeamount']), vat: col(['vatsuramount', 'vatamount', 'vat']), tot: col(['totalamount', 'total']),
      cst: col(['contractstatus']), st: col(['status']), rem: col(['remarks']) };
    const get = (r, i) => i >= 0 ? str(r[i]) : '';
    const n = (r, i) => i >= 0 && str(r[i]) !== '' ? num(r[i]) : null;
    rows.slice(h + 1).forEach(r => {
      const f = get(r, c.fine); if (!/\d/.test(f)) return;
      const d = c.invd >= 0 ? parseDateCell(r[c.invd]) : {};
      out.push({ fine_no: f, contract_no: get(r, c.cn).replace(/\D/g, ''), inv: get(r, c.inv), customer: get(r, c.cust).replace(/\s+/g, ' '), mobile: get(r, c.mob), email: get(r, c.em),
        inv_date: d.y ? `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}` : null, trip_at: c.trip >= 0 ? isoOf(r[c.trip]) : null, plate: get(r, c.plate),
        fine_amount: n(r, c.fa), rta_amount: n(r, c.rta), surcharge: n(r, c.sur), vat: n(r, c.vat), total: n(r, c.tot), contract_status: get(r, c.cst), status: get(r, c.st), remarks: get(r, c.rem) });
    });
  }
  return out;
}
const isDpReport = wb => wb.SheetNames.some(n => XL.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }).slice(0, 15).some(r => r.some(c => norm(c) === 'ticketnumber')));

/* ================================ data ================================ */
async function load(kind, force) {
  if (!can(AREA[kind])) return null;
  if (S.data[kind] && !force) return S.data[kind];
  if (kind === 'salik') return loadSalik();
  const r = S.range[kind];
  const res = await API.call('tr_list', { p_kind: kind, p_scope: S.scope[kind], p_from: S.scope[kind] === 'all' && r.from ? r.from : null, p_to: S.scope[kind] === 'all' && r.to ? r.to : null });
  S.data[kind] = res.rows || [];
  S.can[kind] = res.can || {};
  S.settings = res.settings || S.settings || {};
  S.importsOf[kind] = res.imports || [];
  S.contractsSynced = res.contracts_synced;
  if (kind === 'fines') {
    S.npCount = res.nonpayable;
    // (v75) payment reminders of invoiced fines (for “Reminders due”)
    try { S.fu = new Map((await API.call('tr_followups', { p_track: 'payable' }) || []).map(x => [x.fine_id, x])); } catch (e) { S.fu = new Map(); }
    if (global.TrFU) global.TrFU.load(true).then(() => { const c = $('.tr-fu-chip i'); if (c) c.textContent = S.fuCount != null ? S.fuCount : ''; }).catch(() => null);
  }
  badges();
  return S.data[kind];
}
/* v129: Salik trips stay in the database, the page has only the trips on the screen (SQL_093). S.sf = the figures of ALL
   trips of the period (counted by the database); S.data.salik = the trips of the page that is shown. */
function salikArgs(o) {
  const all = S.scope.salik === 'all', r = S.range.salik;
  return Object.assign({ p_scope: S.scope.salik, p_from: all && r.from ? r.from : null, p_to: all && r.to ? r.to : null }, o);
}
function takeFigures(res) {
  S.sf = { list: res.figures || [] };
  S.can.salik = res.can || {}; S.settings = res.settings || S.settings || {}; S.importsOf.salik = res.imports || []; S.contractsSynced = res.contracts_synced;
  badges();
}
// only the figures and settings (no trips)
async function loadSalik() { takeFigures(await API.call('tr_salik_page', salikArgs({ p_limit: 0 }))); S.data.salik = []; return S.data.salik; }
const svcOf = r => (r.service === 'parking' || r.service === 'darb' ? r.service : 'toll');
// number and AED of a stage / service, from the figures
function salikSum(stage, svc) {
  return ((S.sf && S.sf.list) || []).filter(x => (!stage || stage === 'all' || x.status === stage) && (!svc || svc === 'all' || svcOf(x) === svc)).reduce((t, x) => ({ n: t.n + Number(x.n), sum: t.sum + Number(x.total) }), { n: 0, sum: 0 });
}
function badges() {
  ['fines', 'salik'].forEach(k => { const b = $(`[data-badge="${k}"]`); if (b) b.textContent = k === 'salik' ? (S.sf ? salikSum('review').n.toLocaleString('en-US').replace(/^0$/, '') : '') : S.data[k] ? (S.data[k].filter(r => r.status === 'review').length || '') : ''; });
  const nb = $('[data-badge="np"]'); if (nb && S.npCount != null) nb.textContent = S.npCount || '';
}
function replaceRows(kind, list) {
  if (kind === 'salik') { S.sf = null; return; }     // the page and the figures are read again
  const rows = S.data[kind] || [];
  (list || []).forEach(n => { const i = rows.findIndex(r => r.id === n.id); if (i >= 0) rows[i] = n; else rows.push(n); });
  if (S.scope[kind] === 'open') S.data[kind] = rows.filter(r => !['paid', 'waived', 'cancelled'].includes(r.status) || (list || []).some(n => n.id === r.id));
  badges();
}

/* ================================ import ================================ */
// (v76) progress of a long import: one card with each step (reading, checking, saving…, billing, reconciliation)
const Prog = {
  on: false,
  show(title) {
    let el = $('#trProg');
    if (!el) { el = document.createElement('div'); el.id = 'trProg'; el.className = 'tr-prog'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite'); document.body.appendChild(el); }
    el.innerHTML = PCRAed.mark(`<div class="tr-prog-h"><span class="tr-spin"></span><b>${esc(title)}</b></div><ol class="tr-prog-steps"></ol>`);
    el.hidden = false; this.on = true; this.el = el;
    const b = $('#importBtn'); if (b) b.disabled = true;
  },
  step(key, label, done, total) {
    if (!this.on) return;
    const ol = $('.tr-prog-steps', this.el);
    let li = ol.querySelector(`[data-k="${key}"]`);
    if (!li) { $$('li.run', ol).forEach(x => { x.classList.remove('run'); x.classList.add('ok'); }); li = document.createElement('li'); li.dataset.k = key; li.className = 'run'; ol.appendChild(li); }
    const pct = total ? Math.min(100, Math.round(done / total * 100)) : null;
    li.innerHTML = PCRAed.mark(`<span class="tr-prog-l">${esc(label)}${total ? ` <small>${done.toLocaleString('en-US')} / ${total.toLocaleString('en-US')}</small>` : ''}</span>${pct != null ? `<span class="tr-prog-bar"><i style="width:${pct}%"></i></span>` : ''}`);
  },
  done(key) { if (!this.on) return; const li = $(`.tr-prog-steps [data-k="${key}"]`, this.el); if (li) { li.classList.remove('run'); li.classList.add('ok'); } },
  fail(msg) { if (!this.on) return; const li = $('.tr-prog-steps li.run', this.el); if (li) { li.classList.remove('run'); li.classList.add('bad'); } },
  hide() { this.on = false; const el = $('#trProg'); if (el) el.hidden = true; const b = $('#importBtn'); if (b) b.disabled = false; }
};
const tick = () => new Promise(r => setTimeout(r, 30));     // let the page paint before heavy work
const isTimeout = e => /statement timeout|canceling statement/i.test((e && e.message) || '');
// send rows in parts; a part the server could not finish in time (nothing of it was saved) is sent again in smaller parts
async function inParts(list, size, call, onDone) {
  let i = 0, sz = size;
  while (i < list.length) {
    const part = list.slice(i, i + sz);
    try { await call(part); i += part.length; if (onDone) onDone(i); }
    catch (e) { if (isTimeout(e) && sz > 20) { sz = Math.max(20, Math.floor(sz / 2)); continue; } throw e; }
  }
}
// billing in steps (the database bills at most 25 rentals per call)
async function processAll(kind, imp) {
  let pr = null; const billed = [];
  for (let k = 0; k < 400; k++) {
    pr = await API.call('tr_process', { p_kind: kind, p_import: imp, p_limit: 25 });
    billed.push(...(pr.billed || []));
    Prog.step('bill', billed.length ? `Billing to rental accounts… ${billed.length} done` : 'Billing to rental accounts');
    if ((pr.billed || []).length < 25) break;
  }
  return Object.assign({}, pr, { billed });
}
// (v75) one upload for both fine reports: the Dubai Police report and / or the Caryaati fines report, in any order.
// Dubai Police first (fines, Ticket Status, matching), then Caryaati (contract / customer of each fine number), then the
// billing run, then — only for a complete Dubai Police report and after a confirmation — fines no longer listed.
async function importFiles(files) {
  files = [...(files || [])];
  if (!files.length) return;
  if (S.kind !== 'fines') { if (files.length > 1) Toast.warn('One Salik report at a time — the first file is imported.'); return /\.pdf$/i.test(files[0].name) ? importDarb(files[0]) : importFile(files[0]); }
  if (!can('tr.fines', 'import')) return Toast.err('You cannot import here.');
  if (Prog.on) return Toast.warn('An import is already running.');
  let started = false;
  try {
    Prog.show(files.length > 1 ? `Importing ${files.length} reports` : 'Importing the report');
    Prog.step('lib', 'Loading the Excel reader'); await xlsx(); Prog.done('lib');
    let dp = null, cy = null; const other = [];
    for (const [n, f] of files.entries()) {
      Prog.step('read' + n, `Reading ${f.name}`); await tick();
      const wb = XL.read(await f.arrayBuffer(), { type: 'array' }); Prog.done('read' + n);
      if (isDpReport(wb)) { if (dp) throw new Error('Two Dubai Police reports were chosen — import one at a time.'); dp = { file: f, ...parseFines(wb) }; continue; }
      const rows = parseCaryaatiFines(wb);
      if (rows.length) { if (cy) throw new Error('Two Caryaati fines reports were chosen — import one at a time.'); cy = { file: f, rows }; continue; }
      other.push(f.name);
    }
    if (other.length) throw new Error(`${other.join(', ')}: not the Dubai Police fines report (no “Ticket Number” column) nor the Caryaati fines report (no “Fine No” column).`);
    if (dp && !dp.list.length) throw new Error('No fines found in the Dubai Police report. The file must have a “Ticket Number” column.');
    let prev = [];
    if (dp) {
      Prog.step('chk', 'Checking the fines (new, known, customer)', 0, dp.list.length);
      await inParts(dp.list, 200, async part => { prev = prev.concat(await API.call('tr_fines_preview', { p_rows: part }) || []); }, n => Prog.step('chk', 'Checking the fines (new, known, customer)', n, dp.list.length));
      Prog.done('chk');
    }
    Prog.hide();
    const choice = await finesPreview(prev, dp, cy);
    if (!choice) return;
    started = true;
    Prog.show('Importing — keep this page open');
    const viewEl = $('#view-' + (S.view === 'fines-np' ? 'np' : 'fines')); if (viewEl) viewEl.innerHTML = PCRAed.mark(skeleton());
    const res = { n: { new: 0, known: 0, changed_after_invoice: 0, to_payable: 0, to_nonpayable: 0, listed_again: 0 }, imp: null, cy: null, pr: null, rec: null, complete: choice.complete };
    if (dp) {
      const lbl = 'Saving the Dubai Police fines and matching them to the rentals';
      Prog.step('dp', lbl, 0, dp.list.length);
      await inParts(dp.list, 150, async part => {
        const r = await API.call('tr_fines_import', { p_rows: part, p_file: dp.file.name, p_import: res.imp, p_info: res.imp ? {} : Object.assign({}, dp.info, { confirmedComplete: !!choice.complete }) });
        res.imp = r.import_id; ['new', 'known', 'changed_after_invoice', 'to_payable', 'to_nonpayable', 'listed_again'].forEach(k => { res.n[k] += Number(r[k] || 0); });
      }, n => Prog.step('dp', lbl, n, dp.list.length));
      Prog.done('dp');
    }
    if (cy) {
      let cimp = null; const tot = { new: 0, known: 0, invoice_numbers: 0, fines_found: 0, paid: 0, reopened: 0 };
      Prog.step('cy', 'Saving the Caryaati fines report', 0, cy.rows.length);
      await inParts(cy.rows, 300, async part => {
        const r = await API.call('tr_fines_caryaati_import', { p_rows: part, p_file: cy.file.name, p_import: cimp });
        cimp = r.import_id; Object.keys(tot).forEach(k => { tot[k] += Number(r[k] || 0); });
      }, n => Prog.step('cy', 'Saving the Caryaati fines report', n, cy.rows.length));
      Prog.done('cy');
      res.cy = Object.assign(tot, { rows: cy.rows.length, file: cy.file.name });
    }
    if (dp) {
      Prog.step('bill', 'Billing to rental accounts');
      try { res.pr = await processAll('fines', res.imp); Prog.done('bill'); } catch (e) { Prog.fail(); Toast.err('Imported, but not billed: ' + e.message, 'Use “Match again” to bill them.'); }
      Prog.step('rec', 'Checking which fines are no longer in the report');
      try { res.rec = await API.call('tr_fines_reconcile', { p_import: res.imp, p_apply: false, p_confirm: false }); Prog.done('rec'); } catch (e) { Prog.fail(); res.rec = { complete: false, reasons: [e.message], to_clear: [] }; }
    }
    Prog.step('load', 'Loading the lists'); if (global.TrNP) global.TrNP.invalidate(); if (global.TrFU) global.TrFU.invalidate();
    await refresh(); Prog.hide();
    processResult('fines', res.n, res.pr, res);
  } catch (e) {
    Prog.fail(); Prog.hide();
    Toast.err(isTimeout(e) ? 'The server took too long for one step of the import.' : e.message, started ? 'What was saved before this step is kept — import the same files again to finish (nothing is doubled).' : '');
    if (started) { if (global.TrNP) global.TrNP.invalidate(); refresh().catch(() => null); }
  }
}
async function importFile(file) {
  const kind = S.kind;
  if (kind === 'fines') return importFiles([file]);
  if (!can(AREA[kind], 'import')) return Toast.err('You cannot import here.');
  try {
    Prog.show('Reading the Salik report'); Prog.step('read', `Reading ${file.name}`); await tick();
    await xlsx();
    const wb = XL.read(await file.arrayBuffer(), { type: 'array' });
    const { list, info, problems } = parseSalik(wb);
    Prog.hide();
    if (!list.length) throw new Error('No Salik trips found. The file must have a “Transaction ID” column.');
    const ids = list.map(r => r.txn_id);
    const dups = ids.length - new Set(ids).size;
    const total = list.reduce((s, r) => s + r.amount, 0);
    const declared = info.declaredCount;
    const head = `${esc(file.name)} · ${esc(info.sheets.join(' · '))} · AED ${money(total)}${declared != null ? ` · the report says ${declared}${info.declaredAmount != null ? ` / AED ${money(info.declaredAmount)}` : ''}` : ''}.` +
      `${dups ? ` ${dups} number(s) appear twice in the file (kept once).` : ''}${problems.length ? ` ${problems.length} warning(s): ${esc(problems.slice(0, 3).join(' '))}` : ''}`;
    const ok = await Modal.confirm(`Import ${list.length} ${KIND_WORD[kind][list.length === 1 ? 0 : 1]}?`, `${head} Trips already imported are recognised by their number and are not added or charged again. Each new trip goes to the rental of that car at that moment and is billed to that customer's account.`, 'Import and bill');
    if (!ok) return;
    let imp = null, n = { new: 0, known: 0, changed_after_invoice: 0 };
    Prog.show('Importing the Salik report — keep this page open');
    Prog.step('sk', 'Saving the trips and matching them to the rentals', 0, list.length);
    await inParts(list, 300, async chunk => {
      const r = await API.call('tr_salik_import', { p_rows: chunk, p_file: file.name, p_import: imp, p_info: imp ? {} : info });
      imp = r.import_id; n.new += r.new; n.known += r.known; n.changed_after_invoice += r.changed_after_invoice || 0;
    }, k => Prog.step('sk', 'Saving the trips and matching them to the rentals', k, list.length));
    Prog.step('bill', 'Billing to rental accounts');
    let pr = null; try { pr = await processAll(kind, imp); } catch (e) { Prog.fail(); Toast.err('Imported, but not billed: ' + e.message, 'Use “Match again” to bill them.'); }
    Prog.step('load', 'Loading the lists'); await refresh(); Prog.hide();
    processResult(kind, n, pr);
  } catch (e) { Prog.fail(); Prog.hide(); Toast.err(isTimeout(e) ? 'The server took too long for one step of the import.' : e.message, isTimeout(e) ? 'Import the same file again to finish — nothing is doubled.' : ''); }
}

// v93 — DARB (Abu Dhabi tolls): the DARB "Financial report" PDF (Toll Fees Payment Transactions). Every trip with its
// reference, date and time, plate, gate and amount goes to the toll list as a DARB trip, to the rental of that car at
// that moment, and is billed like a Salik trip. A reference already imported is not added or charged again.
let pdfjsP = null;
const pdfjsLib = () => (pdfjsP = pdfjsP || import(new URL('../collection-center/js/vendor/pdfjs/pdf.min.js', document.baseURI).href)
  .then(m => { m.GlobalWorkerOptions.workerSrc = new URL('../collection-center/js/vendor/pdfjs/pdf.worker.min.js', document.baseURI).href; return m; }).catch(e => { pdfjsP = null; throw e; }));
async function importDarb(file) {
  if (!can('tr.salik', 'import')) return Toast.err('You cannot import here.');
  if (Prog.on) return Toast.warn('An import is already running.');
  try {
    Prog.show('Reading the DARB report'); Prog.step('read', `Reading ${file.name}`); await tick();
    const [lib, mod] = await Promise.all([pdfjsLib(), import(new URL('./darb.js?v=126', document.baseURI).href)]);
    const pdf = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
    const rep = await mod.parseDarbPdf(pdf);
    Prog.hide();
    const list = [...new Map(rep.rows.map(r => [r.ref.toLowerCase(), r])).values()];
    if (!list.length) throw new Error('No DARB trips found in this PDF. Use the DARB “Financial report” (Toll Fees Payment Transactions).');
    const total = list.reduce((t, r) => t + Number(r.amount || 0), 0), plates = new Set(list.map(r => r.plate)).size;
    const charge = list.reduce((t, r) => { const a = Number(r.amount || 0), fee = a > 0 ? 1 : 0; return t + a + fee + Math.round((a + fee) * 5) / 100; }, 0);
    const okTotal = rep.total == null || Math.abs(rep.total - total) < 0.005;
    const ok = await Modal.confirm(`Import ${list.length} DARB trip${list.length === 1 ? '' : 's'}?`,
      `${esc(file.name)} · ${rep.owner ? esc(rep.owner) + ' · ' : ''}${rep.from ? `${dmy(rep.from)} – ${dmy(rep.to)}` : ''} · ${plates} vehicle${plates === 1 ? '' : 's'} · AED ${money(total)}` +
      `${rep.total != null ? ` · the report says AED ${money(rep.total)}${okTotal ? ' ✓' : ' — not the same, check the report'}` : ''}.` +
      `${rep.problems.length ? ` ${rep.problems.length} warning(s): ${esc(rep.problems.slice(0, 3).join(' '))}` : ''}` +
      ` Trips already imported are recognised by their DARB reference and are not added or charged again. Each new trip goes to the rental of that car at that moment and is billed like a Salik trip: amount + AED 1 admin fee + 5% VAT (AED ${money(charge)} for all ${list.length} if every one is new).`,
      'Import DARB trips');
    if (!ok) return;
    const rows = list.map(r => ({ ref: r.ref, trip_at: r.trip_at, post_date: r.posted_at || r.trip_at, plate_code: r.plate_code, plate_no: r.plate_no, gate: r.gate, direction: r.direction, amount: r.amount, method: r.method }));
    const info = { report: 'darb_financial', from: rep.from, to: rep.to, owner: rep.owner, total: rep.total, trips: list.length };
    let imp = null; const n = { new: 0, known: 0, changed_after_invoice: 0 };
    Prog.show('Importing the DARB report — keep this page open');
    Prog.step('sk', 'Saving the DARB trips and matching them to the rentals', 0, rows.length);
    await inParts(rows, 300, async chunk => {
      const r = await API.call('tr_darb_import', { p_rows: chunk, p_file: file.name, p_import: imp, p_info: imp ? {} : info });
      imp = r.import_id; n.new += r.new; n.known += r.known; n.changed_after_invoice += r.changed_after_invoice || 0;
    }, k => Prog.step('sk', 'Saving the DARB trips and matching them to the rentals', k, rows.length));
    Prog.step('bill', 'Billing to rental accounts');
    let pr = null; try { pr = await processAll('salik', imp); } catch (e) { Prog.fail(); Toast.err('Imported, but not billed: ' + e.message, 'Use “Match again” to bill them.'); }
    S.svc = 'darb';
    Prog.step('load', 'Loading the lists'); await refresh(); Prog.hide();
    processResult('salik', n, pr);
  } catch (e) { Prog.fail(); Prog.hide(); Toast.err(isTimeout(e) ? 'The server took too long for one step of the import.' : e.message, isTimeout(e) ? 'Import the same file again to finish — nothing is doubled.' : ''); }
}

// the reports before importing: new payable fines with their charge and customer, non-payable fines (black points),
// Ticket Status changes, the Caryaati report, and whether the Dubai Police report is complete
function finesPreview(prev, dp, cy) {
  const fresh = prev.filter(p => !p.known), known = prev.filter(p => p.known);
  const freshPay = fresh.filter(p => p.category !== 'nonpayable'), freshNp = fresh.filter(p => p.category === 'nonpayable');
  const toYes = known.filter(p => p.known_category === 'nonpayable' && p.category === 'payable'), toNo = known.filter(p => p.known_category === 'payable' && p.category === 'nonpayable');
  const back = known.filter(p => p.known_dp_state === 'cleared');
  const where = p => { const m = p.match || {};
    if (m.kind === 'auto' && m.agreement_id) return `<span class="chip sm t-green">${esc(m.agreement_no)}</span><b class="tr-pv-c">${esc(m.customer_name || '')}</b><small class="tr-sub">${p.category === 'nonpayable' ? 'renter — black points transfer' : 'billed to the rental account'}</small>`;
    if (m.kind === 'auto' && m.contract_no) return `<span class="chip sm t-blue">CN ${esc(m.contract_no)}</span><b class="tr-pv-c">${esc(m.customer_name || '')}</b><small class="tr-sub">${p.category === 'nonpayable' ? 'renter — black points transfer' : 'Caryaati contract — To invoice'}</small>`;
    return `<span class="chip sm t-amber">${p.category === 'nonpayable' ? 'Find the renter' : 'Review'}</span><small class="tr-sub">${esc(m.note || 'no rental found')}</small>`; };
  const toAcc = freshPay.filter(p => p.match && p.match.kind === 'auto' && p.match.agreement_id), toCy = freshPay.filter(p => p.match && p.match.kind === 'auto' && p.match.contract_no), toRev = freshPay.filter(p => !(p.match && p.match.kind === 'auto'));
  const sum = l => money(l.reduce((t, p) => t + Number(p.total || 0), 0)), fee = l => money(l.reduce((t, p) => t + Number(p.report_fee || 0), 0));
  const info = dp ? dp.info : null;
  const ids = dp ? dp.list.map(r => r.ticket_no) : [], dups = ids.length - new Set(ids).size;
  const total = dp ? dp.list.reduce((s, r) => s + Number(r.report_fee || 0), 0) : 0;
  const complete = !!(info && info.declaredCount && info.fileNo && info.mainRows === info.declaredCount);
  const why = !dp ? '' : !info.fileNo ? 'the report has no Traffic File No.' : !info.declaredCount ? 'the report has no “Total Tickets” line' : info.mainRows !== info.declaredCount ? `the report says ${info.declaredCount} tickets but ${info.mainRows || 0} were read` : '';
  const head = dp ? `${dp.file.name} · ${info.sheets.join(' · ')} · AED ${money(total)}${info.declaredCount != null ? ` · the report says ${info.declaredCount}${info.declaredAmount != null ? ` / AED ${money(info.declaredAmount)}` : ''}` : ''}${dups ? ` · ${dups} number(s) twice in the file (kept once)` : ''}${dp.problems.length ? ` · ${dp.problems.length} warning(s)` : ''}` : '';
  const cyHead = cy ? `${cy.file.name} · ${cy.rows.length} fine${cy.rows.length === 1 ? '' : 's'} with their Caryaati contract, customer and invoice` : '';
  const row = p => `<tr><td class="mono"><b>${esc(p.ticket_no)}</b><small class="tr-sub">${esc(p.source)}</small></td><td class="mono">${dmyhm(p.fine_at) || '—'}</td><td><span class="tr-plate">${esc(p.plate)}</span></td><td class="tr-pv-off" title="${esc(p.offense)}"><span class="tr-clamp">${esc(p.offense)}</span></td>
            <td class="r">AED ${money(p.report_fee)}</td><td class="r">${p.category === 'nonpayable' ? '<span class="chip sm t-rose">Black points</span><small class="tr-sub">not charged</small>' : `<b>AED ${money(p.total)}</b><small class="tr-sub">admin AED ${money(p.admin_fee)} + VAT AED ${money(p.vat)}</small>`}</td><td class="tr-pv-to">${where(p)}</td></tr>`;
  return new Promise(resolve => {
    let done = false;
    const title = dp ? `${fresh.length} new fine${fresh.length === 1 ? '' : 's'} in this report` : 'Caryaati fines report';
    Modal.open({ title, sub: [head, cyHead].filter(Boolean).join(' — '), size: 'wide',
      body: `${dp ? `<div class="tr-pv-sum"><div><b>${toAcc.length}</b><span>to rental accounts</span><small>${PCRAed.amt(sum(toAcc))}</small></div><div><b>${toCy.length}</b><span>Caryaati contracts</span><small>${PCRAed.amt(sum(toCy))}</small></div><div class="${toRev.length ? 'warn' : ''}"><b>${toRev.length}</b><span>to Review</span><small>${PCRAed.amt(sum(toRev))}</small></div>
          <div class="${freshNp.length ? 'np' : ''}"><b>${freshNp.length}</b><span>non-payable (Ticket Status No)</span><small>${PCRAed.amt(fee(freshNp))} · black points transfer</small></div><div class="muted"><b>${known.length}</b><span>already imported</span><small>not charged again</small></div></div>
        ${toYes.length || toNo.length || back.length ? `<div class="tr-pv-chg">${toYes.length ? `<p><span class="chip sm t-green">No → Yes</span> <b>${toYes.length}</b> non-payable fine${toYes.length === 1 ? ' is' : 's are'} payable now — ${toYes.map(p => esc(p.ticket_no)).join(', ')}. They move to the normal fines workflow (billed like any payable fine); black points reminders stop; the history is kept.</p>` : ''}
          ${toNo.length ? `<p><span class="chip sm t-rose">Yes → No</span> <b>${toNo.length}</b> fine${toNo.length === 1 ? ' is' : 's are'} non-payable now — ${toNo.map(p => esc(p.ticket_no) + (p.known_invoice ? ` (invoice ${esc(p.known_invoice)})` : '')).join(', ')}.</p>` : ''}
          ${back.length ? `<p><span class="chip sm t-amber">Listed again</span> <b>${back.length}</b> fine${back.length === 1 ? ' was' : 's were'} marked “Paid to Dubai Police” but ${back.length === 1 ? 'is' : 'are'} in this report again — ${back.map(p => esc(p.ticket_no)).join(', ')}.</p>` : ''}</div>` : ''}
        ${fresh.length ? `<div class="tr-pv"><table class="tr-tbl"><thead><tr><th>Fine No.</th><th>Date &amp; time</th><th>Plate</th><th>Violation</th><th class="r">Fine</th><th class="r">To charge (${PCRAed.SYM})</th><th>Customer · rental</th></tr></thead><tbody>
          ${freshNp.map(row).join('')}${freshPay.map(row).join('')}
          </tbody><tfoot><tr><td colspan="5">${fresh.length} new fine${fresh.length === 1 ? '' : 's'}${freshNp.length ? ` (${freshNp.length} non-payable)` : ''}</td><td class="r"><b>${sum(freshPay)}</b></td><td></td></tr></tfoot></table></div>` : '<p class="muted">Every fine of this report was already imported — nothing new is charged.</p>'}
        <div class="tr-complete ${complete ? '' : 'bad'}">${complete
          ? `<label class="tr-chk"><input type="checkbox" id="trPvComplete"> <span>This is the <b>complete</b> Dubai Police report of traffic file <b>${esc(info.fileNo)}</b> (all ${info.declaredCount} tickets, read: ${info.mainRows}). Fines of this file that are not in it were paid to Dubai Police — show them after the import to mark them.</span></label>`
          : `<p><b>Not a complete report</b> — ${esc(why)}. The fines are imported, but no fine is marked “Paid to Dubai Police” from this file.</p>`}</div>` : ''}
        ${cy ? `<p class="tr-hint" style="margin-top:10px"><b>Caryaati fines report:</b> ${cy.rows.length} row${cy.rows.length === 1 ? '' : 's'}. Saved by fine number (a second import updates them, nothing is doubled; empty cells never erase what is known). The contract and customer of a fine number are used to find the renter of non-payable fines; the Caryaati invoice number is added to the fine.</p>` : ''}
        ${dp ? `<p class="tr-hint" style="margin-top:10px">Payable fines that go to a rental account get their invoice there at once. Non-payable fines (Ticket Status No) are not charged by PRS: they wait in <b>Non-Payable Fines</b> for the black points transfer to the renter. Nothing is sent to any customer by the import.</p>` : ''}`,
      foot: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="trPvOk">${dp ? (fresh.length ? `Import${toAcc.length ? ` and bill ${toAcc.length} to accounts` : ''}` : 'Import (update the known fines)') : 'Import the Caryaati report'}${dp && cy ? ' + Caryaati report' : ''}</button>`,
      onOpen: m => { $('#trPvOk', m).onclick = () => { done = true; const c = $('#trPvComplete', m); const v = { complete: !!(c && c.checked) }; Modal.close(); resolve(v); }; } });
    const wrap = $('#modalWrap'); const obs = new MutationObserver(() => { if (wrap.hidden) { obs.disconnect(); if (!done) resolve(null); } }); obs.observe(wrap, { attributes: true, attributeFilter: ['hidden'] });
  });
}
// what the upload did: billed per rental account, Caryaati contracts to invoice, Review, non-payable, Caryaati report,
// and the fines no longer in a complete Dubai Police report (marked only after one more confirmation)
function processResult(kind, n, pr, x) {
  const w = KIND_WORD[kind];
  x = x || {};
  if (!pr && !x.cy) { Toast.ok(`${n.new} new ${w[1]}, ${n.known} already known`); return; }
  const billed = (pr && pr.billed) || [], cnt = billed.reduce((t, b) => t + Number(b.count), 0), amt = billed.reduce((t, b) => t + Number(b.total), 0);
  const rec = x.rec, clear = rec ? rec.to_clear || [] : [];
  const recHtml = !rec ? '' : !x.complete
    ? (clear.length ? `<div class="tr-complete bad"><p><b>${clear.length}</b> fine${clear.length === 1 ? ' of this traffic file is' : 's of this traffic file are'} not in this report. Nothing was marked “Paid to Dubai Police” because the report was not confirmed as complete.</p></div>` : '')
    : !rec.complete
    ? `<div class="tr-complete bad"><p><b>Not marked:</b> ${esc((rec.reasons || []).join(' '))}</p></div>`
    : clear.length
    ? `<div class="tr-complete"><p><b>${clear.length}</b> fine${clear.length === 1 ? ' is' : 's are'} no longer in the complete Dubai Police report of traffic file <b>${esc(rec.file_no)}</b> (${rec.saved} saved of ${rec.declared}):</p>
        <div class="tr-pv" style="max-height:220px"><table class="tr-tbl"><thead><tr><th>Fine No.</th><th>Date</th><th>Plate</th><th>Type</th><th>Status here</th><th>Customer</th></tr></thead><tbody>${clear.map(f => `<tr><td class="mono"><b>${esc(f.ticket_no)}</b><small class="tr-sub">${esc(f.source)}</small></td><td class="mono">${dmyhm(f.fine_at)}</td><td><span class="tr-plate">${esc(f.plate)}</span></td><td>${f.category === 'nonpayable' ? '<span class="chip sm t-rose">Non-payable</span>' : '<span class="chip sm t-slate">Payable</span>'}</td><td>${esc((STATUS[f.status] || [f.status])[0])}${f.invoice_no ? ` · ${esc(f.invoice_no)}` : ''}</td><td>${esc(f.customer_name || '')}</td></tr>`).join('')}</tbody></table></div>
        <label class="tr-chk" style="margin-top:8px"><input type="checkbox" id="trRecOk"> <span>Mark them <b>Paid to Dubai Police</b>. Non-payable fines leave the active list and their reminders stop; payable fines keep their invoice and payment status. Every change is in the fine's history and is undone if a fine appears in a later report.</span></label></div>`
    : `<div class="tr-complete"><p>Complete report: every known fine of traffic file ${esc(rec.file_no)} is still listed — nothing to mark.</p></div>`;
  Modal.open({ title: `${n.new} new ${w[n.new === 1 ? 0 : 1]}${pr ? ` · ${cnt} billed to ${billed.length} rental account${billed.length === 1 ? '' : 's'}` : ''}`, sub: `${n.known} already known${n.changed_after_invoice ? ` · ${n.changed_after_invoice} invoiced record(s) have a different amount now — check them` : ''}${x.cy ? ` · Caryaati report: ${x.cy.new} new, ${x.cy.known} updated, ${x.cy.fines_found} matched to fines${x.cy.paid ? `, ${x.cy.paid} paid in Caryaati → moved to Paid` : ''}${x.cy.reopened ? `, ${x.cy.reopened} unpaid again → reopened` : ''}` : ''}`, size: 'wide',
    body: `${billed.length ? `<div class="tr-pv"><table class="tr-tbl"><thead><tr><th>Rental</th><th>Customer</th><th class="r">${kind === 'fines' ? 'Fines' : 'Trips'}</th><th>Invoice</th><th class="r">${PCRAed.SYM}</th></tr></thead><tbody>
        ${billed.map(b => `<tr><td class="mono"><b>${esc(b.agreement_no)}</b></td><td>${esc(b.customer_name || '')}</td><td class="r">${b.count}</td><td class="mono">${esc(b.invoice_no)}</td><td class="r"><b>AED ${money(b.total)}</b></td></tr>`).join('')}
        </tbody><tfoot><tr><td colspan="2">${billed.length} rental account${billed.length === 1 ? '' : 's'}</td><td class="r">${cnt}</td><td></td><td class="r"><b>AED ${money(amt)}</b></td></tr></tfoot></table></div>` : pr ? `<p class="muted">Nothing new to bill to rental accounts.</p>` : ''}
      ${pr ? `<div class="tr-pv-sum" style="margin-top:12px"><div class="${pr.review ? 'warn' : ''}"><b>${pr.review}</b><span>waiting in Review</span><small>${PCRAed.amt(money(pr.review_amount))} · choose the rental</small></div><div><b>${pr.caryaati}</b><span>Caryaati contracts — To invoice</span><small>${PCRAed.amt(money(pr.caryaati_amount))}</small></div>
        ${kind === 'fines' ? `<div class="np"><b>${S.npCount != null ? S.npCount : '—'}</b><span>non-payable fines listed</span><small>${n.to_payable ? `${n.to_payable} became payable (No → Yes)` : 'black points transfer'}${n.to_nonpayable ? ` · ${n.to_nonpayable} became non-payable` : ''}</small></div>` : ''}</div>` : ''}
      ${n.listed_again ? `<p class="tr-hint" style="margin-top:8px">${n.listed_again} fine(s) marked “Paid to Dubai Police” earlier are in this report again — listed again.</p>` : ''}
      ${recHtml}`,
    foot: `${pr && pr.review ? `<button class="btn" data-go-review>Open Review</button>` : ''}${kind === 'fines' ? '<button class="btn" data-go-np>Open Non-Payable Fines</button>' : ''}<span class="spacer"></span>${clear.length && x.complete && rec.complete ? `<button class="btn btn-primary" id="trRecApply" disabled>Mark ${clear.length} paid to Dubai Police</button><button class="btn" data-close>Not now</button>` : '<button class="btn btn-primary" data-close>Done</button>'}`,
    onOpen: m => {
      const g = $('[data-go-review]', m); if (g) g.onclick = () => { Modal.close(); S.stage[kind] = 'review'; if (S.view === kind) renderList($('#view-' + kind), kind); else location.hash = '#/fines'; };
      const np = $('[data-go-np]', m); if (np) np.onclick = () => { Modal.close(); location.hash = '#/fines/nonpayable'; };
      const ok = $('#trRecOk', m), ap = $('#trRecApply', m);
      if (ok && ap) { ok.onchange = () => { ap.disabled = !ok.checked; }; ap.onclick = async () => {
        ap.disabled = true;
        try { const r = await API.call('tr_fines_reconcile', { p_import: x.imp, p_apply: true, p_confirm: true }); Modal.close(); await refresh(); if (global.TrNP) global.TrNP.invalidate(); Toast.ok(`${r.cleared} fine${r.cleared === 1 ? '' : 's'} marked Paid to Dubai Police`, 'See them in Non-Payable Fines → All, or in each fine’s history.'); }
        catch (e) { ap.disabled = false; Toast.err(e.message); } }; }
    } });
}
// take trips / fines off their customer (wrong rental, late vehicle exchange…): back to Review, invoice re-made
async function unassign(kind, sel) {
  const take = sel.filter(r => (r.agreement_id || r.contract_no || r.customer_name) && !['paid', 'waived', 'cancelled'].includes(r.status));
  if (!take.length) return Toast.warn('Choose records that belong to a customer and are not paid.');
  const reason = await prompt(`Take ${take.length} ${KIND_WORD[kind][take.length === 1 ? 0 : 1]} off the customer`, 'Reason (e.g. vehicle exchange entered late — belongs to another customer)');
  if (!reason) return;
  const res = await API.call('tr_unassign', { p_kind: kind, p_ids: take.map(r => r.id), p_reason: reason });
  replaceRows(kind, res.rows); if (S.view === kind) renderList($('#view-' + kind), kind);
  const iv = (res.invoices || []).map(i => i.new ? `${i.voided} → ${i.new}` : `${i.voided} voided`).join(', ');
  Toast.ok(`${res.updated} back in Review`, `${iv ? 'Invoices: ' + iv + '. ' : ''}Assign them to the right rental.`);
  return res;
}
async function assignToRental(kind, ids, no) {
  const a = await API.call('tr_find_agreement', { p_no: no });
  if (!a) return false;
  const ok = await Modal.confirm(`Assign ${ids.length} ${KIND_WORD[kind][ids.length === 1 ? 0 : 1]} to ${a.agreement_no}?`, `${esc(a.customer_name)} · ${esc(a.plate || '')} · out ${dmyhm(a.open_at)} · ${a.returned_at ? 'returned ' + dmyhm(a.returned_at) : 'still open'}. It is billed to that rental account at once.`, 'Assign and bill');
  if (!ok) return true;
  const res = await API.call('tr_assign_agreement', { p_kind: kind, p_ids: ids, p_agreement: a.id });
  replaceRows(kind, res.rows); if (S.view === kind) renderList($('#view-' + kind), kind);
  Toast.ok(`Assigned to ${a.agreement_no}`, 'Billed to that rental account.');
  if (ids.length === 1 && S.openId === ids[0]) openRecord(kind, ids[0]);
  return true;
}

/* ================================ views ================================ */
const VIEWS = {
  fines: ['Traffic Fines', 'Dubai Police fines matched to the rental at the time of the fine'],
  'fines-invoices': ['Fine invoices', 'Invoices made for traffic fines'],
  'fines-fu': ['Follow-ups', 'Unpaid fines sent to the customer — status, notes, reminders; paid ones move to Paid'],
  'fines-np': ['Non-Payable Fines', 'Ticket Status “No”: black points transfer to the renter, follow-ups and transfer forms'],
  salik: ['Salik Trips', 'Salik toll trips, parking and DARB (Abu Dhabi) trips matched to the rental at that time'],
  'salik-invoices': ['Salik invoices', 'Invoices made for Salik trips (SK-), parking (PK-) and DARB trips (DB-)'],
  imports: ['Import history', 'Every Dubai Police and Salik report uploaded'],
  settings: ['Settings', 'E-mail sender, Cc and signature for fine and Salik e-mails']
};
function setPageSub(t) { $('#pageSub').textContent = t; }
async function route(force) {
  const parts = location.hash.replace(/^#\/?/, '').split('/');
  // v103: #/fines/id/<id> · #/salik/id/<id> — one fine / trip (home page global search)
  if ((parts[0] === 'fines' || parts[0] === 'salik') && parts[1] === 'id' && Number(parts[2])) { S.deepRec = { kind: parts[0], id: Number(parts[2]) }; history.replaceState(null, '', '#/' + parts[0]); parts.length = 1; }
  let v = parts[0] || '';
  if (v === 'fines' && parts[1] === 'invoices') v = 'fines-invoices';
  if (v === 'fines' && parts[1] === 'nonpayable') v = 'fines-np';
  if (v === 'fines' && parts[1] === 'followups') v = 'fines-fu';
  if (v === 'salik' && parts[1] === 'invoices') v = 'salik-invoices';
  if (!VIEWS[v]) v = can('tr.fines') ? 'fines' : 'salik';
  if (v.startsWith('fines') && !can('tr.fines')) v = 'salik';
  if (v.startsWith('salik') && !can('tr.salik')) v = 'fines';
  S.view = v;
  if (v.startsWith('fines')) S.kind = 'fines'; else if (v.startsWith('salik')) S.kind = 'salik';
  Shell.appId = S.kind === 'salik' ? 'sl' : 'tf'; Shell.switcher();
  $('.brand-text b').textContent = S.kind === 'salik' ? 'Salik Trips' : 'Traffic Fines';
  $$('#nav a').forEach(a => a.classList.toggle('active', a.dataset.view === v));
  const sec = v.endsWith('invoices') ? 'invoices' : v === 'fines-np' ? 'np' : v === 'fines-fu' ? 'fu' : v;
  $$('.view').forEach(x => x.classList.toggle('active', x.id === 'view-' + sec));
  $('#pageTitle').textContent = VIEWS[v][0]; setPageSub(VIEWS[v][1]); Shell.title(VIEWS[v][0]);
  $('#importBtn').hidden = !(['fines', 'salik', 'fines-np', 'fines-fu'].includes(v) && can(AREA[S.kind], 'import'));
  $('#importBtn span').textContent = S.kind === 'salik' ? 'Import Salik report' : 'Import fine reports';
  $('#fileIn').multiple = S.kind === 'fines';
  const dbb = $('#darbBtn'); if (dbb) dbb.hidden = !(v === 'salik' && can('tr.salik', 'import'));
  const rb = $('#robotBtn'); if (rb) { const was = rb.hidden; rb.hidden = !(v === 'salik' && can('tr.salik', 'import')); if (!rb.hidden && was) robotBadge(); }
  const el = $('#view-' + sec);
  try {
    if (v === 'fines' || v === 'salik') {
      if (v === 'salik') { if (force) S.sf = null; await renderList(el, 'salik'); }
      else { if (!S.data[S.kind] || force) el.innerHTML = PCRAed.mark(skeleton()); await load(S.kind, force); renderList(el, S.kind); }
      if (S.deepRec && S.deepRec.kind === S.kind) { const d = S.deepRec; S.deepRec = null; openRecord(d.kind, d.id); } }
    else if (sec === 'invoices') { if (!S.can[S.kind]) { el.innerHTML = PCRAed.mark(skeleton()); await load(S.kind); } renderInvoices(el, S.kind); }
    else if (v === 'fines-np') { await global.TrNP.route(el, force); }
    else if (v === 'fines-fu') { await global.TrFU.route(el, force); }
    else if (v === 'imports') { await Promise.all(['fines', 'salik'].filter(k => can(AREA[k])).map(k => load(k, force))); renderImports(el); }
    else if (v === 'settings') { if (!S.data.fines && !S.data.salik) await load(can('tr.fines') ? 'fines' : 'salik'); renderSettings(el); }
  } catch (e) {
    el.innerHTML = PCRAed.mark(`<div class="card empty-state"><h3>Could not load</h3><p>${esc(/not set up|Could not find/i.test(e.message) ? 'Run the newest file of migrations/ in Supabase (SQL Editor → paste → Run), then reload.' : e.message)}</p></div>`);
  }
}
const skeleton = () => '<div class="skeleton" style="height:96px"></div><div class="skeleton" style="height:420px;margin-top:12px"></div>';

function kpi(tone, ico, label, value, sub, stage) {
  return `<div class="card kpi ${tone} ${stage ? 'click' : ''}" ${stage ? `data-stage="${stage}"` : ''}><div class="kpi-top"><span class="kpi-ico">${icon(ico)}</span><span class="kpi-label">${label}</span></div>
    <div class="kpi-value">${value}</div><div class="kpi-sub">${sub}</div></div>`;
}
function renderList(el, kind) {
  const salik = kind === 'salik';
  const rows = salik ? [] : S.data[kind] || [];
  const w = KIND_WORD[kind];
  // (v75) payment reminders due (invoiced / e-mailed fines, Settings → Follow-ups)
  const isDue = r => kind === 'fines' && global.TrNP && !!global.TrNP.payDue(r, S.fu && S.fu.get(r.id));
  const of = st => st === 'due' ? rows.filter(isDue) : rows.filter(r => r.status === st);
  const sum = list => list.reduce((s, r) => s + Number(r.total || 0), 0);
  // figures: fines from the list, Salik from the database (every trip of the period, not only this page)
  const nOf = st => salik ? (S.sf ? salikSum(st).n.toLocaleString('en-US') : '…') : st === 'all' ? rows.length : of(st).length;
  const aed = st => salik ? (S.sf ? money(salikSum(st).sum) : '…') : money(sum(of(st)));
  let st = S.stage[kind];
  const nDue = kind === 'fines' ? of('due').length : 0;
  if (st === 'due' && !nDue) st = S.stage[kind] = 'emailed';
  const stages = [['review', 'Review'], ['assigned', 'To invoice'], ['invoiced', 'To e-mail'], ['emailed', 'E-mailed'], ...(nDue ? [['due', 'Reminders due']] : []), ...(S.scope[kind] === 'all' ? [['paid', 'Paid'], ['waived', 'Waived']] : []), ['all', 'All']];
  const svc = kind === 'salik' ? (S.svc || 'all') : 'all';
  const inSvc = r => svc === 'all' || (svc === 'parking' ? r.service === 'parking' : svc === 'darb' ? r.service === 'darb' : r.service !== 'parking' && r.service !== 'darb');
  const list = (st === 'all' ? rows : of(st)).filter(inSvc);
  const nPark = S.sf ? salikSum('all', 'parking').n.toLocaleString('en-US') : '…', nDarb = S.sf ? salikSum('all', 'darb').n.toLocaleString('en-US') : '…';
  const synced = S.contractsSynced ? new Date(S.contractsSynced) : null;
  el.innerHTML = PCRAed.mark(`
    <div class="kpis tr-kpis">
      ${kpi('t-amber', 'alert', 'Review', nOf('review'), `${PCRAed.amt(aed('review'))} · choose the rental`, 'review')}
      ${kpi('t-blue', 'receipt', 'To invoice', nOf('assigned'), `${PCRAed.amt(aed('assigned'))} · matched to a rental`, 'assigned')}
      ${kpi('t-violet', 'mail', 'To e-mail', nOf('invoiced'), `${PCRAed.amt(aed('invoiced'))} · invoiced, customer not told`, 'invoiced')}
      ${kpi('t-indigo', 'clock', 'Waiting for payment', nOf('emailed'), `${PCRAed.amt(aed('emailed'))} · customer told`, 'emailed')}
    </div>
    <div class="tr-bar">
      <div class="filter-chips" style="margin:0">${stages.map(([k, l]) => `<button class="fchip ${st === k ? 'active' : ''}" data-stage="${k}">${l}<i>${nOf(k)}</i></button>`).join('')}${kind === 'fines' ? `<a class="fchip tr-fu-chip" href="#/fines/followups">${icon('clock')}Follow-ups<i>${S.fuCount != null ? S.fuCount : '…'}</i></a>` : ''}</div>
      ${kind === 'salik' ? `<div class="filter-chips" style="margin:0">${[['all', 'Tolls + parking'], ['toll', 'Toll trips'], ['parking', 'Parking'], ['darb', 'DARB']].map(([k, l]) => `<button class="fchip ${svc === k ? 'active' : ''}" data-svc="${k}">${l}${k === 'parking' ? `<i>${nPark}</i>` : k === 'darb' ? `<i>${nDarb}</i>` : ''}</button>`).join('')}</div>` : ''}
      <span class="spacer"></span>
      <label class="tr-scope">${S.scope[kind] === 'all' ? `<input type="date" class="input input-sm" data-range="from" value="${esc(S.range[kind].from)}" title="From"><input type="date" class="input input-sm" data-range="to" value="${esc(S.range[kind].to)}" title="To">` : ''}
        <select class="select input-sm" data-scope><option value="open" ${S.scope[kind] === 'open' ? 'selected' : ''}>Open ${w[1]}</option><option value="all" ${S.scope[kind] === 'all' ? 'selected' : ''}>All, incl. paid (history)</option></select></label>
      ${kind === 'fines' && S.can[kind] && S.can[kind].edit ? `<button class="btn btn-sm btn-primary" data-act="send" title="E-mail the fines with their Caryaati invoice and tickets, or WhatsApp — as in the fines workflow">${icon('mail')}Send to customers</button>` : ''}
      ${S.can[kind] && S.can[kind].edit ? `<button class="btn btn-sm" data-act="rematch" title="Match the records in Review again — after importing the latest Caryaati contracts in Deposit Waiver">${icon('refresh')}Match again</button>` : ''}
    </div>
    ${kind === 'fines' && S.npCount ? `<a class="tr-np-link" href="#/fines/nonpayable">${icon('alert')}<span><b>${S.npCount} non-payable fine${S.npCount === 1 ? '' : 's'}</b> (Ticket Status No) are not in this list — black points transfer to the renter</span><em>Open Non-Payable Fines →</em></a>` : ''}
    <p class="tr-hint">${esc(st === 'due' ? 'Invoiced fines whose next payment reminder is due (intervals in Settings → Follow-ups)' : STATUS[st] ? STATUS[st][2] : 'Every record in this list')}. Each upload is matched by plate + exact date and time: a PRS rental gets it in its account and invoice at once; Caryaati-only contracts wait in “To invoice”. Wrong customer? Select → <b>Take off customer</b> → assign to the right rental. Caryaati contracts${synced ? ` (last synced ${synced.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })})` : ''}.</p>
    <div id="trTable"></div>`);
  const cols = kind === 'fines' ? [
    { key: 'fine_at', label: 'Date & time', html: r => `<span class="mono">${dmyhm(r.fine_at) || esc(r.fine_when)}</span>`, get: r => r.fine_at || '' },
    { key: 'ticket_no', label: 'Fine No.', html: r => `<b class="mono">${esc(r.ticket_no)}</b><span class="tr-sub">${esc(r.source)}</span>` },
    { key: 'plate_key', label: 'Plate', html: r => `<span class="tr-plate">${esc(r.plate_code)} ${esc(r.plate_no)}</span><span class="tr-sub">${esc(r.vehicle)}</span>` },
    { key: 'offense', label: 'Violation', html: r => `<span class="tr-clip" title="${esc(r.offense)}">${esc(r.offense)}</span>` },
    { key: 'customer_name', label: 'Customer · contract', html: custCell, get: r => `${r.customer_name} ${r.contract_no || ''}` },
    { key: 'report_fee', label: 'Fine', align: 'right', numeric: true, html: r => `${money(r.fine_amount)}${Number(r.rta_fee) ? `<span class="tr-sub">+ RTA AED ${money(r.rta_fee)}</span>` : ''}`, get: r => Number(r.report_fee) },
    { key: 'total', label: 'To charge', align: 'right', numeric: true, html: r => `<b>AED ${money(r.total)}</b>`, get: r => Number(r.total) },
    { key: 'status', label: 'Status', html: statusCell, get: r => stOf(r)[0] }
  ] : [
    { key: 'trip_at', label: 'Date & time', html: r => `<span class="mono">${dmyhm(r.trip_at)}</span>`, get: r => r.trip_at || '' },
    { key: 'gate', label: 'Toll gate · parking', html: r => `${r.service === 'parking' ? '<span class="tr-svc">Parking</span>' : r.service === 'darb' ? '<span class="tr-svc">DARB</span>' : ''}${esc(r.gate)}<span class="tr-sub">${esc(r.direction)}</span>`, get: r => `${r.service === 'parking' ? 'Parking ' : r.service === 'darb' ? 'DARB ' : ''}${r.gate}` },
    { key: 'plate_key', label: 'Plate', html: r => `<span class="tr-plate">${esc(r.plate_code)} ${esc(r.plate_no)}</span><span class="tr-sub">${esc(r.vehicle || r.plate_emirate)}</span>` },
    { key: 'customer_name', label: 'Customer · contract', html: custCell, get: r => `${r.customer_name} ${r.contract_no || ''}` },
    { key: 'amount', label: 'Amount', align: 'right', numeric: true, html: r => money(r.amount), get: r => Number(r.amount) },
    { key: 'total', label: 'To charge', align: 'right', numeric: true, html: r => `<b>AED ${money(r.total)}</b>`, get: r => Number(r.total) },
    { key: 'txn_id', label: 'Transaction', html: r => `<span class="mono tr-sub" style="margin:0">${esc(r.txn_id)}</span>` },
    { key: 'status', label: 'Status', html: statusCell, get: r => stOf(r)[0] }
  ];
  const edit = S.can[kind] && S.can[kind].edit;
  const bulk = edit ? `<button class="btn btn-xs btn-primary" data-bulk="invoice">Make invoices</button><button class="btn btn-xs" data-bulk="email">E-mail</button>${kind === 'fines' ? '<button class="btn btn-xs" data-bulk="send">Send to customer</button><button class="btn btn-xs" data-bulk="remind">Payment reminder</button>' : ''}
    <button class="btn btn-xs" data-bulk="paid">Mark paid</button><button class="btn btn-xs" data-bulk="assign">Assign to rental</button><button class="btn btn-xs" data-bulk="unassign">Take off customer</button><button class="btn btn-xs" data-bulk="waive">Waive</button>` : '';
  // Salik: one page at a time; the same page, search and order after an action
  const at = `${st}|${svc}|${S.scope.salik}|${S.range.salik.from}|${S.range.salik.to}`, was = salik && S.sat && S.sat.at === at ? S.sat : null;
  const remote = async ({ limit, offset, q, sort, part }) => {
    const figures = !part && (!S.sf || !!q), ask = [at, q, limit, offset, sort && sort.key, sort && sort.dir].join('|');
    if (S.pre && S.pre.ask === ask && S.sf) { const x = S.pre; S.pre = null; return x.page; }     // came together with the figures
    const res = await API.call('tr_salik_page', salikArgs({ p_stage: st, p_service: svc, p_q: q || '', p_sort: sort ? sort.key : 'trip_at', p_dir: sort ? sort.dir : 'desc', p_limit: limit, p_offset: offset, p_figures: figures }));
    if (part) return { rows: res.rows };
    S.data.salik = res.rows; S.sat = { at, q, page: Math.floor(offset / limit) + 1 };
    const page = () => ({ rows: res.rows, total: q ? res.count : S.sf ? salikSum(st, svc).n : offset + res.rows.length });
    if (figures) { const fresh = !S.sf, had = S.can.salik; takeFigures(res); if (fresh) { if (!had) S.pre = { ask, page: page() }; paintSalik(el, had); } }
    return page();
  };
  const t = new DataTable($('#trTable', el), { title: VIEWS[kind][0], exportName: `${kind}_${st}`, rowKey: r => r.id, selectable: edit, bulk, pageSize: 50, psKey: 'tr_ps', ...(salik ? { remote, sizes: [25, 50, 100, 250], q: was ? was.q : '', page: was ? was.page : 1, errorText: e => (/Could not find|does not exist/i.test(e.message) ? 'Run migrations/SQL_093.sql in Supabase (SQL Editor → paste → Run), then reload.' : isTimeout(e) ? 'The database took too long. Try again.' : e.message) } : {}),
    sort: { key: kind === 'fines' ? 'fine_at' : 'trip_at', dir: 'desc' }, columns: cols, onRowClick: r => openRecord(kind, r.id),
    emptyText: st === 'review' ? 'Nothing waiting for review.' : 'Nothing here.', canExport: !!(S.can[kind] && S.can[kind].export) });
  S.table = t;
  const ready = salik ? t.fetch() : t.setRows(list);
  $('#trTable', el).addEventListener('click', e => {
    const b = e.target.closest('[data-bulk]'); if (!b) return;
    e.stopPropagation();
    const sel = t.selectedRows ? t.selectedRows() : [];
    if (!sel.length) return Toast.warn('Select records first.');
    bulkAction(kind, b.dataset.bulk, sel);
  }, true);
  el.onclick = async e => {
    const sg = e.target.closest('[data-stage]'); if (sg && !e.target.closest('#trTable')) { S.stage[kind] = sg.dataset.stage; renderList(el, kind); return; }
    const sv = e.target.closest('[data-svc]'); if (sv) { S.svc = sv.dataset.svc; renderList(el, kind); return; }
    const a = e.target.closest('[data-act]');
    if (a && a.dataset.act === 'send') { global.TrNP.sendOpen([]); return; }
    if (a && a.dataset.act === 'rematch') {
      if (Prog.on) return;
      try {
        Prog.show('Matching again'); const r = { checked: 0 }; let after = 0;
        for (let k = 0; k < 3000; k++) { const x = await API.call('tr_rematch_step', { p_kind: kind, p_after: after, p_limit: 300 }); r.checked += x.checked; Prog.step('m', 'Matching to the rentals… ' + r.checked + ' checked'); if (x.done || !x.last_id) break; after = x.last_id; }
        Prog.done('m'); Prog.step('bill', 'Billing to rental accounts');
        let pr = null; try { pr = await processAll(kind, null); } catch (e2) { /* billing needs the permission */ }
        Prog.step('load', 'Loading the list'); el.innerHTML = PCRAed.mark(skeleton()); await load(kind, true); Prog.hide(); renderList(el, kind);
        const b = pr ? pr.billed.reduce((t, x) => t + Number(x.count), 0) : 0; Toast.ok(`${r.checked} record(s) checked again.`, `${b ? `${b} billed to ${pr.billed.length} rental account(s). ` : ''}${salik ? salikSum('review').n.toLocaleString('en-US') : (S.data[kind] || []).filter(x => x.status === 'review').length} still in Review.`); }
      catch (err) { Prog.hide(); Toast.err(isTimeout(err) ? 'The server took too long — press Match again once more (it continues).' : err.message); }
    }
  };
  el.onchange = async e => {
    if (e.target.matches('[data-scope]')) { S.scope[kind] = e.target.value; if (S.scope[kind] === 'all' && !S.range[kind].from) { const d = new Date(); d.setMonth(d.getMonth() - 3); S.range[kind].from = d.toISOString().slice(0, 10); } if (salik) { S.sf = null; return renderList(el, kind); } el.innerHTML = PCRAed.mark(skeleton()); await load(kind, true); renderList(el, kind); }
    if (e.target.matches('[data-range]')) { S.range[kind][e.target.dataset.range] = e.target.value; if (salik) { S.sf = null; return renderList(el, kind); } await load(kind, true); renderList(el, kind); }
  };
  return ready;
}
// the figures have arrived: the cards and the numbers on the buttons (the list itself stays)
function paintSalik(el, had) {
  if (S.view !== 'salik') return;
  if (!had) { renderList(el, 'salik'); return; }     // first time: also the buttons the user may use
  const n = (sel, v) => { const i = $(sel, el); if (i) i.textContent = v; };
  ['review', 'assigned', 'invoiced', 'emailed'].forEach(k => { const c = $(`.tr-kpis [data-stage="${k}"]`, el), x = salikSum(k); if (!c) return; $('.kpi-value', c).textContent = x.n.toLocaleString('en-US'); const s = $('.kpi-sub', c); PCRAed.put(s, s.textContent.replace(/^AED \S+/, `AED ${money(x.sum)}`)); });
  $$('.tr-bar [data-stage]', el).forEach(b => { $('i', b).textContent = salikSum(b.dataset.stage).n.toLocaleString('en-US'); });
  n('[data-svc="parking"] i', salikSum('all', 'parking').n.toLocaleString('en-US')); n('[data-svc="darb"] i', salikSum('all', 'darb').n.toLocaleString('en-US'));
}
function custCell(r) {
  if (!r.customer_name && !r.contract_no && !r.agreement_id && r.cy && r.cy.customer) return `<span class="tr-name">${esc(r.cy.customer)}</span><span class="tr-sub">Caryaati report · CN ${esc(r.cy.contract_no || '—')}${r.cy.inv_no ? ' · ' + esc(r.cy.inv_no) : ''} · ${esc(r.cy.status || '')}</span><span class="tr-sub"><span class="chip sm ${MATCH[r.match_kind] ? MATCH[r.match_kind][1] : 't-slate'}">${MATCH[r.match_kind] ? MATCH[r.match_kind][0] : '—'}</span> by plate &amp; time</span>`;
  if (!r.customer_name && !r.contract_no && !r.agreement_id) return `<span class="chip ${MATCH[r.match_kind] ? MATCH[r.match_kind][1] : 't-slate'}">${MATCH[r.match_kind] ? MATCH[r.match_kind][0] : '—'}</span><span class="tr-sub tr-clip" title="${esc(r.match_note)}">${esc(r.match_note)}</span>`;
  return `<span class="tr-name">${esc(r.customer_name)}</span><span class="tr-sub">${r.contract_no ? `CN ${r.contract_no}` : r.agreement_no ? esc(r.agreement_no) : ''}${r.company_name ? ` · ${esc(r.company_name)}` : ''}${r.match_kind === 'manual' ? ' · by hand' : ''}</span>`;
}
function statusCell(r) {
  const s = stOf(r) || ['?', 't-slate'];
  const fu = S.fu && S.fu.get(r.id), rem = fu ? fu.items.filter(x => x.status !== 'cancelled' && x.channel === 'email' && x.step > 0).length : 0;
  return `<span class="chip ${s[1]}">${s[0]}</span>${r.invoice_no ? `<span class="tr-sub mono">${esc(r.invoice_no)}</span>` : ''}${r.emailed_at ? `<span class="tr-sub">e-mailed ${dmy(r.emailed_at)}${rem ? ` · ${rem} reminder${rem === 1 ? '' : 's'}` : ''}</span>` : ''}${r.dp_state === 'cleared' ? '<span class="tr-sub tr-dp">Paid to Dubai Police</span>' : ''}${r.category === 'nonpayable' ? '<span class="tr-sub tr-np">Ticket Status No</span>' : ''}`;
}

/* ================================ side panel ================================ */
const Panel = {
  open(html, foot) {
    let scrim = $('#trScrim'), dr = $('#trDrawer');
    if (!dr) {
      scrim = document.createElement('div'); scrim.className = 'scrim'; scrim.id = 'trScrim'; scrim.hidden = true;
      dr = document.createElement('aside'); dr.className = 'drawer tr-drawer'; dr.id = 'trDrawer';
      document.body.append(scrim, dr);
      scrim.addEventListener('mousedown', () => Panel.close());
      document.addEventListener('keydown', e => { if (e.key === 'Escape' && dr.classList.contains('open') && $('#modalWrap').hidden) Panel.close(); });
    }
    dr.innerHTML = PCRAed.mark(html + (foot ? `<div class="tr-foot">${foot}</div>` : ''));
    scrim.hidden = false; requestAnimationFrame(() => dr.classList.add('open'));
    $$('[data-close]', dr).forEach(b => b.addEventListener('click', () => Panel.close()));
    return dr;
  },
  close() { const dr = $('#trDrawer'); if (!dr) return; dr.classList.remove('open'); $('#trScrim').hidden = true; S.openId = null; }
};
async function openRecord(kind, id) {
  S.openId = id;
  const base = (S.data[kind] || []).find(r => r.id === id) || {};
  Panel.open(`<div class="dr-head"><div class="dr-id"><span class="avatar">${icon(kind === 'fines' ? 'alert' : 'tag')}</span><div><h2>${esc(kind === 'fines' ? `Fine ${base.ticket_no}` : `${base.service === 'parking' ? 'Parking' : base.service === 'darb' ? 'DARB' : 'Salik'} ${base.txn_id}`)}</h2><p><span class="skeleton" style="display:inline-block;height:11px;width:160px"></span></p></div></div><button class="icon-btn ghost close" data-close>${icon('x')}</button></div><div class="dr-body"><div class="skeleton" style="height:300px"></div></div>`);
  let r;
  try { r = await API.call('tr_get', { p_kind: kind, p_id: id }); } catch (e) { Toast.err(e.message); return Panel.close(); }
  if (S.openId !== id) return;
  renderRecord(kind, r);
}
function renderRecord(kind, r) {
  const fines = kind === 'fines';
  const edit = S.can[kind] && S.can[kind].edit;
  const s = stOf(r), m = MATCH[r.match_kind] || MATCH.none;
  const cu = r.customer || null, k = r.contract || null;
  const email = r.email || (cu && cu.email) || '';
  const cands = Array.isArray(r.candidates) ? r.candidates : [];
  const locked = !!r.invoice_id;
  const breakdown = fines
    ? [['Fine amount', r.fine_amount], ['RTA fee', r.rta_fee], ['Admin fee 10%', r.admin_fee], ['VAT 5%', r.vat]]
    : r.service === 'parking' ? [['Parking amount', r.amount], ['Admin fee', r.admin_fee], ['VAT 5%', r.vat]]
    : [['Trip amount', r.amount], ['Admin fee', r.admin_fee], ['VAT 5%', r.vat]];
  const html = `
    <div class="dr-head"><div class="dr-id"><span class="avatar">${icon(fines ? 'alert' : 'tag')}</span><div style="min-width:0">
      <h2>${esc(fines ? `Fine ${r.ticket_no}` : `${r.service === 'parking' ? 'Parking' : r.service === 'darb' ? 'DARB trip' : 'Salik trip'} ${r.txn_id}`)}</h2>
      <p><span class="tr-plate">${esc(r.plate_code)} ${esc(r.plate_no)}</span>${esc(r.vehicle || '')} · ${esc(dmyhm(fines ? r.fine_at : r.trip_at) || r.fine_when || '')}</p></div></div>
      <div class="dr-chips"><span class="chip ${s[1]}">${s[0]}</span><span class="chip ${m[1]}">${m[0]}</span>${r.invoice_no ? `<span class="chip t-violet plain mono">${esc(r.invoice_no)}</span>` : ''}${r.caryaati_invoice_no ? `<span class="chip t-slate plain">Caryaati inv ${esc(r.caryaati_invoice_no)}</span>` : ''}</div>
      <button class="icon-btn ghost close" data-close>${icon('x')}</button></div>
    <div class="dr-body">
      <div class="money-grid tr-money">${breakdown.map(([l, v]) => `<div class="money"><small>${l}</small><b>AED ${money(v)}</b></div>`).join('')}<div class="money hl"><small>To charge the customer</small><b>${PCRAed.amt(money(r.total))}</b></div></div>
      ${fines && r.report_fee_latest != null && Number(r.report_fee_latest) !== Number(r.report_fee) ? `<div class="tr-warn">The latest Dubai Police report shows ${PCRAed.amt(money(r.report_fee_latest))} for this fine (invoiced with ${PCRAed.amt(money(r.report_fee))}). Void the invoice and make a new one if the amount changed.</div>` : ''}
      ${fines && r.category === 'nonpayable' ? `<div class="tr-warn">Ticket Status <b>No</b> — non-payable: black points transfer to the renter. ${r.invoice_id ? `It was invoiced (${esc(r.invoice_no)}) before it was known as non-payable — check the invoice.` : 'Not charged by PRS.'} <a href="#/fines/nonpayable">Open in Non-Payable Fines</a></div>` : ''}
      ${fines && r.dp_state === 'cleared' ? `<div class="tr-okbox">Paid to Dubai Police — not in the complete report of ${dmyhm(r.dp_cleared_at)}${r.dp_cleared_by ? ' (marked by ' + esc(r.dp_cleared_by) + ')' : ''}.</div>` : ''}
      ${fines && r.was_nonpayable && r.category === 'payable' ? `<div class="tr-okbox">Was non-payable (Ticket Status No); payable since ${dmyhm(r.category_changed_at)} — normal fines workflow.</div>` : ''}
      ${!fines && r.amount_latest != null && Number(r.amount_latest) !== Number(r.amount) ? `<div class="tr-warn">The latest Salik report shows ${PCRAed.amt(money(r.amount_latest))} for this trip (invoiced with ${PCRAed.amt(money(r.amount))}).</div>` : ''}
      <div class="panel"><h4>${icon('people')}Rental at that moment</h4>
        <p class="tr-note ${r.match_kind === 'auto' || r.match_kind === 'manual' ? '' : 'warn'}">${esc(r.match_note || '—')}</p>
        ${r.contract_no || r.agreement_id ? `<dl class="kv"><dt>${r.agreement_id ? 'Agreement' : 'Contract'}</dt><dd><b>${r.agreement_id ? `<a href="../rentals/#/agreements/all" target="_blank" rel="noopener">${esc(r.agreement_no)}</a>` : 'CN ' + r.contract_no}</b>${k ? ` · ${esc(k.status || '')}` : ''}</dd>
          <dt>Customer</dt><dd>${esc(r.customer_name)}${r.company_name ? ` · ${esc(r.company_name)}` : ''}</dd>
          ${k ? `<dt>Rental</dt><dd>${dmyhm(k.pickup_at)} → ${k.dropoff_at ? dmyhm(k.dropoff_at) : 'open'}</dd>` : ''}
          <dt>E-mail</dt><dd>${edit ? `<input class="input input-sm" id="trEmail" type="email" value="${esc(r.email || '')}" placeholder="${esc(cu && cu.email || 'customer@example.com')}">` : esc(email || '—')}${cu && cu.email && cu.email !== r.email ? `<small class="muted">Customers Base: ${esc(cu.email)}</small>` : ''}</dd>
          <dt>Mobile</dt><dd>${esc(r.mobile || (cu && cu.mobile) || '—')}</dd>
          ${cu ? `<dt>Customers Base</dt><dd><a href="../customers/#/customer/${cu.id}" target="_blank" rel="noopener">${esc(cu.name)} ↗</a></dd>` : ''}</dl>` : ''}
        ${cands.length && !locked && edit ? `<div class="tr-cands"><small class="muted">${r.match_kind === 'auto' ? 'Contract found' : 'Contracts of this vehicle around that time'} — click to assign:</small>${cands.map(c => `<button class="tr-cand ${(c.agreement_id ? Number(c.agreement_id) === Number(r.agreement_id) : Number(c.contract_no) === Number(r.contract_no)) ? 'on' : ''}" ${c.agreement_id ? `data-assign-ra="${c.agreement_id}"` : `data-assign="${c.contract_no}"`}><b>${c.agreement_id ? esc(c.agreement_no) : 'CN ' + c.contract_no}</b> ${esc(c.customer_name || '')}<small>${c.pickup_at ? 'out ' + dmyhm(c.pickup_at) : ''}${c.dropoff_at ? ' · in ' + dmyhm(c.dropoff_at) : c.when === 'before' ? '' : ' · open'}${c.when ? ` · ${c.when === 'before' ? 'rental before' : 'rental after'}` : ''}</small></button>`).join('')}</div>` : ''}
        ${(r.agreement_id || r.contract_no || r.customer_name) && !['paid', 'waived', 'cancelled'].includes(r.status) && edit ? `<div class="tr-takeoff"><span>${r.agreement_id ? `In the account of rental <b>${esc(r.agreement_no)}</b>${r.invoice_no ? ` · invoice ${esc(r.invoice_no)}` : ''}` : 'Belongs to this customer'}. Wrong customer (e.g. vehicle exchange entered late)?</span><button class="btn btn-sm" data-act="takeoff">Take off customer</button></div>` : ''}
        ${!locked && edit ? `<div class="tr-assign"><input class="input input-sm" id="trCno" placeholder="CNo-000123 or contract no." value=""><button class="btn btn-sm" data-act="assign-no">Assign to rental</button>
          <button class="btn btn-sm ghost" data-act="near">Show contracts of this plate</button>${r.match_kind === 'manual' ? '<button class="btn btn-sm ghost" data-act="auto">Match automatically again</button>' : ''}</div><div id="trNear"></div>` : ''}
      </div>
      ${fines ? cyPanel(r, edit && !locked) : ''}
      <div class="panel"><h4>${icon('doc')}${fines ? 'Fine details' : r.service === 'parking' ? 'Parking details' : r.service === 'darb' ? 'DARB trip details (Abu Dhabi)' : 'Trip details'}</h4><dl class="kv">
        ${fines ? `<dt>Source</dt><dd>${esc(r.source || '—')}</dd><dt>Violation</dt><dd>${esc(r.offense || '—')}</dd><dt>In the report</dt><dd>${PCRAed.amt(money(r.report_fee))} · ${r.rta_included ? `includes the ${PCRAed.amt('20')} RTA fee` : 'no RTA fee included'}${edit && !locked ? ` <button class="btn btn-xs ghost" data-act="rta">${r.rta_included ? 'No RTA fee' : `<span>Contains ${PCRAed.amt('20')} RTA fee</span>`}</button>` : ''}</dd>
          <dt>Ticket status</dt><dd>${esc(r.ticket_status || '—')}</dd>${r.booking_days ? `<dt>Booking days</dt><dd>${esc(r.booking_days)}</dd>` : ''}<dt>Traffic file</dt><dd>${esc(r.traffic_file_no || '—')}</dd>`
          : r.service === 'parking'
          ? `<dt>Parking</dt><dd>${esc(r.park_location)}${r.park_zone ? ' · ' + esc(r.park_zone) : ''}</dd><dt>Time in → out</dt><dd>${dmyhm(r.park_in) || '—'} → ${dmyhm(r.park_out) || '—'}${r.duration ? ' (' + esc(r.duration) + ')' : ''}</dd><dt>Tag</dt><dd class="mono">${esc(r.tag_no || '—')}</dd><dt>Deducted by Salik</dt><dd>${PCRAed.amt(money(r.amount))}</dd>`
          : r.service === 'darb'
          ? `<dt>Toll gate</dt><dd>${esc(r.gate)} ${r.direction ? '(' + esc(r.direction) + ')' : ''}</dd><dt>DARB reference</dt><dd class="mono">${esc(String(r.txn_id || '').replace(/^DARB-/, ''))}</dd><dt>Posted</dt><dd>${dmy(r.post_date)}</dd><dt>In the report</dt><dd>${PCRAed.amt(money(r.amount))} (paid from the DARB wallet)</dd>`
          : `<dt>Toll gate</dt><dd>${esc(r.gate)} ${r.direction ? '(' + esc(r.direction) + ')' : ''}</dd><dt>Tag</dt><dd class="mono">${esc(r.tag_no || '—')}</dd><dt>Posted</dt><dd>${dmy(r.post_date)}</dd><dt>In the report</dt><dd>${PCRAed.amt(money(r.amount))} + VAT AED ${money(r.report_vat)}</dd>`}
        <dt>First imported</dt><dd>${new Date(r.first_seen_at).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</dd>${r.paid_at ? `<dt>Paid</dt><dd>${dmy(r.paid_at)} ${esc(r.paid_ref || '')}</dd>` : ''}
      </dl>${fines ? `<div class="tr-ticket"><canvas id="trTicket"></canvas></div>` : ''}</div>
      ${fines && global.TrNP && r.category !== 'nonpayable' && (['invoiced', 'emailed'].includes(r.status) || (S.fu && S.fu.get(r.id) && S.fu.get(r.id).cy_inv && !['paid', 'waived', 'cancelled'].includes(r.status))) ? global.TrNP.payPanel(r, S.fu && S.fu.get(r.id), edit) : ''}
      <div class="panel"><h4>${icon('note')}Notes</h4><textarea class="input" id="trNotes" rows="2" ${edit ? '' : 'disabled'} placeholder="Anything the team should know">${esc(r.notes || '')}</textarea></div>
      <div class="panel"><h4>${icon('history')}History</h4><div class="timeline">${(r.events || []).map(e => `<div class="tl"><b>${esc(e.summary || e.action)}</b><small>${new Date(e.at).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}${e.username ? ' · ' + esc(e.username) : ''}</small></div>`).join('') || '<small class="muted">Imported — no changes yet.</small>'}</div></div>
    </div>`;
  const foot = edit ? `
    ${r.status === 'review' || r.status === 'assigned' ? `<button class="btn btn-sm ghost" data-act="waive">Waive</button>` : ''}
    ${r.ext_paid ? `<a class="btn btn-sm" href="../rentals/#/agreements/id/${r.agreement_id}" target="_blank" rel="noopener" title="This status is changed in the customer rental account, tab Salik & fines">Open the rental account ↗</a>` : ['paid', 'waived'].includes(r.status) ? '<button class="btn btn-sm ghost" data-act="reopen">Reopen</button>' : ''}
    <span class="spacer"></span>
    ${fines ? '<button class="btn btn-sm" data-act="ticket">⬇ Ticket PDF</button>' : ''}
    ${r.invoice_id ? '<button class="btn btn-sm" data-act="pdf">⬇ Invoice</button>' : ''}
    ${['invoiced', 'emailed'].includes(r.status) ? '<button class="btn btn-sm" data-act="paid">Mark paid</button>' : ''}
    <button class="btn btn-sm" data-act="save">Save</button>
    ${r.status === 'assigned' ? '<button class="btn btn-sm btn-primary" data-act="invoice">Make invoice</button>' : ''}
    ${['invoiced', 'emailed'].includes(r.status) ? `<button class="btn btn-sm btn-primary" data-act="email">${icon('mail')}${r.emailed_at ? 'E-mail again' : 'E-mail customer'}</button>` : ''}` : `<span class="spacer"></span>${fines ? '<button class="btn btn-sm" data-act="ticket">⬇ Ticket PDF</button>' : ''}${r.invoice_id ? '<button class="btn btn-sm" data-act="pdf">⬇ Invoice</button>' : ''}`;
  const dr = Panel.open(html, foot);
  if (fines) { try { const cv = global.TrTicket.render(ticketOf(r), 1, { emirate: settings().emirate }); const c = $('#trTicket', dr); c.width = cv.width; c.height = cv.height; c.getContext('2d').drawImage(cv, 0, 0); } catch (e) { /* preview only */ } }
  dr.onclick = async e => {
    const as = e.target.closest('[data-assign]'), asr = e.target.closest('[data-assign-ra]');
    const a = e.target.closest('[data-act]')?.dataset.act;
    try {
      if (fines && global.TrNP && await global.TrNP.payPanelClick(e, r)) return;
      if (a === 'use-cy' && r.cy) { if (!(await Modal.confirm(`Assign to Caryaati contract ${r.cy.contract_no}?`, `${esc(r.cy.customer)} · ${esc(r.cy.email || '')} · ${esc(r.cy.mobile || '')} — from the Caryaati fines report (same fine number). It will not be re-matched automatically.`, 'Assign'))) return;
        return update(kind, [r.id], 'assign', { contract_no: Number(r.cy.contract_no), customer_name: r.cy.customer, email: r.cy.email, mobile: r.cy.mobile, reason: 'Caryaati fines report', summary: `Assigned to CN ${r.cy.contract_no} (${r.cy.customer}) from the Caryaati fines report` }, true); }
      if (as) return assign(kind, [r.id], Number(as.dataset.assign));
      if (asr) { if (!(await Modal.confirm('Assign to this rental?', 'It is billed to that rental account at once and will not be re-matched automatically.', 'Assign and bill'))) return; const res = await API.call('tr_assign_agreement', { p_kind: kind, p_ids: [r.id], p_agreement: Number(asr.dataset.assignRa) }); replaceRows(kind, res.rows); if (S.view === kind) renderList($('#view-' + kind), kind); Toast.ok('Assigned', 'Billed to that rental account.'); return openRecord(kind, r.id); }
      if (!a) return;
      if (a === 'assign-no') { const v = $('#trCno', dr).value.trim(); if (!v) return Toast.warn('Enter the PRS rental (CNo-…) or the Caryaati contract number.');
        if (/[a-z]/i.test(v) || !(await API.call('tr_contract', { p_contract: Number(v.replace(/\D/g, '')) || 0 }).catch(() => null))) { if (await assignToRental(kind, [r.id], v)) return; return Toast.err(`${v} was not found (PRS rental or Caryaati contract).`); }
        return assign(kind, [r.id], Number(v.replace(/\D/g, ''))); }
      if (a === 'takeoff') { const res = await unassign(kind, [r]); if (res) openRecord(kind, r.id); return; }
      if (a === 'near') { const list = await API.call('tr_contracts_near', { p_plate_key: `${r.plate_code}${r.plate_no}`, p_at: fines ? r.fine_at : r.trip_at }); $('#trNear', dr).innerHTML = PCRAed.mark(list.length ? `<div class="tr-cands">${list.map(c => `<button class="tr-cand" data-assign="${c.contract_no}"><b>CN ${c.contract_no}</b> ${esc(c.customer_name)}<small>out ${dmyhm(c.pickup_at)} · ${c.dropoff_at ? 'in ' + dmyhm(c.dropoff_at) : 'open'} · ${esc(c.status || '')}</small></button>`).join('')}</div>` : '<p class="tr-note warn">No Caryaati contract of this plate was found.</p>'); return; }
      if (a === 'auto') return update(kind, [r.id], 'rematch', {}, true);
      if (a === 'rta') return update(kind, [r.id], 'rta', { rta_included: !r.rta_included, summary: r.rta_included ? 'RTA fee removed' : 'RTA fee AED 20 added' }, true);
      if (a === 'save') {
        const notes = $('#trNotes', dr).value, em = $('#trEmail', dr) ? $('#trEmail', dr).value.trim() : null;
        if (em && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return Toast.err('The e-mail address is not valid.');
        if (notes !== (r.notes || '')) await update(kind, [r.id], 'note', { notes, summary: 'Notes changed' });
        if (em !== null && em !== (r.email || '')) await update(kind, [r.id], 'contact', { email: em, summary: 'E-mail changed' });
        Toast.ok('Saved'); return openRecord(kind, r.id);
      }
      if (a === 'waive') { const reason = await prompt('Waive — reason', 'Why is this not charged to the customer?'); if (reason) await update(kind, [r.id], 'waive', { reason, summary: 'Waived: ' + reason }, true); return; }
      if (a === 'reopen') return update(kind, [r.id], 'reopen', { summary: 'Reopened' }, true);
      if (a === 'paid') return markPaid(kind, [r]);
      if (a === 'invoice') return makeInvoices(kind, [r]);
      if (a === 'pdf') { const inv = r.invoice || (await API.call('tr_invoices', { p_kind: kind, p_ids: [r.invoice_id] }))[0]; return downloadInvoice(inv); }
      if (a === 'ticket') return downloadTickets([r]);
      if (a === 'email') { const inv = r.invoice || (await API.call('tr_invoices', { p_kind: kind, p_ids: [r.invoice_id] }))[0]; return emailInvoices(kind, [inv]); }
    } catch (err) { Toast.err(err.message); }
  };
}
// (v79) the Caryaati fines report line of this fine: contract, customer, e-mail, mobile, invoice, amounts, paid / unpaid
function cyPanel(r, canAssign) {
  const c = r.cy, k = r.cy_contract, fu = r.fu;
  if (!c) return `<div class="panel"><h4>${icon('doc')}Caryaati fines report</h4><p class="tr-note warn">No details available — fine ${esc(r.ticket_no)} is not in the Caryaati fines report. Import the latest report (Import fine reports) to see the customer, contract and invoice.</p></div>`;
  const matched = r.agreement_id || r.contract_no;
  const other = matched && r.contract_no && c.contract_no && Number(c.contract_no) !== Number(r.contract_no);
  return `<div class="panel"><h4>${icon('doc')}Caryaati fines report</h4>
    ${other ? `<div class="tr-warn">The Caryaati report puts this fine on contract ${esc(c.contract_no)}; it is matched here to CN ${esc(r.contract_no)}.</div>` : ''}
    <dl class="kv"><dt>Contract</dt><dd><b>CN ${esc(c.contract_no || '—')}</b>${c.contract_status ? ` · ${esc(c.contract_status)}` : ''}${k ? ` · ${dmyhm(k.pickup_at)} → ${k.dropoff_at ? dmyhm(k.dropoff_at) : 'open'}` : ''}</dd>
      <dt>Customer</dt><dd>${esc(c.customer || '—')}</dd><dt>Mobile</dt><dd>${esc(c.mobile || '—')}</dd><dt>E-mail</dt><dd>${esc(c.email || '—')}</dd>
      <dt>Invoice</dt><dd>${esc(c.inv_no || '—')}${c.inv_date ? ` · ${dmy(c.inv_date)}` : ''} · <span class="chip sm ${/unpaid/i.test(c.status || '') ? 't-amber' : 't-green'}">${esc(c.status || '—')}</span></dd>
      <dt>Amounts</dt><dd>Fine AED ${money(c.fine_amount)} + RTA AED ${money(c.rta_amount)} + surcharge AED ${money(c.surcharge)} + VAT AED ${money(c.vat)} = <b>${PCRAed.amt(money(c.total))}</b></dd>
      <dt>Sent</dt><dd>${c.sent_at ? `${dmyhm(c.sent_at)}${c.sent_by ? ' · ' + esc(c.sent_by) : ''} (${esc(c.sent_how || '')})` : 'not sent yet'}${fu && fu.status ? ` · follow-up: <b>${esc(fu.status)}</b>` : ''}${fu && fu.note ? ` · ${esc(fu.note)}` : ''}</dd>
      ${c.remarks ? `<dt>Remarks</dt><dd>${esc(c.remarks)}</dd>` : ''}</dl>
    ${!matched && canAssign && c.contract_no ? `<div class="tr-actions"><button class="btn btn-sm" data-act="use-cy">Use this contract for the fine</button></div>` : ''}</div>`;
}
const ticketOf = r => ({ no: r.ticket_no, plate: r.plate_no, cat: r.plate_category, code: r.plate_code, when: r.fine_when || whenText(r.fine_at), src: r.source, fee: String(Number(r.report_fee)), off: r.offense, days: r.booking_days, status: r.ticket_status });

async function update(kind, ids, action, data, reopen) {
  // many records: in parts, so no step takes too long
  const res = { rows: [] };
  await inParts(ids, 200, async part => { const x = await API.call('tr_update', { p_kind: kind, p_ids: part, p_action: action, p_data: data || {} }); Object.assign(res, x, { rows: res.rows.concat(x.rows || []) }); });
  replaceRows(kind, res.rows);
  if (S.view === kind) renderList($('#view-' + kind), kind);
  if (reopen && ids.length === 1 && S.openId === ids[0]) openRecord(kind, ids[0]);
  return res;
}
async function assign(kind, ids, contractNo) {
  const c = await API.call('tr_contract', { p_contract: contractNo });
  if (!c) return Toast.err(`Contract ${contractNo} is not in the Caryaati contracts (Deposit Waiver → Import).`);
  const ok = await Modal.confirm(`Assign ${ids.length} ${KIND_WORD[kind][ids.length === 1 ? 0 : 1]} to CN ${contractNo}?`, `${c.customer_name} · ${c.vehicle || ''} ${c.plate || ''} · out ${dmyhm(c.pickup_at)} · ${c.dropoff_at ? 'in ' + dmyhm(c.dropoff_at) : 'still open'}. It will not be re-matched automatically.`, 'Assign');
  if (!ok) return;
  await update(kind, ids, 'assign', { contract_no: contractNo, summary: `Assigned to CN ${contractNo} (${c.customer_name})` }, true);
  Toast.ok(`Assigned to CN ${contractNo}`);
}
function prompt(title, label, value = '') {
  return new Promise(resolve => {
    let done = false;
    Modal.open({ title, size: 'narrow', body: `<label class="field"><span>${esc(label)}</span><input class="input" id="trPrompt" value="${esc(value)}"></label>`,
      foot: '<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="trPromptOk">OK</button>',
      onOpen: m => { const i = $('#trPrompt', m); i.focus(); const ok = () => { done = true; const v = i.value.trim(); Modal.close(); resolve(v || null); }; $('#trPromptOk', m).onclick = ok; i.onkeydown = e => { if (e.key === 'Enter') ok(); }; } });
    const wrap = $('#modalWrap'); const obs = new MutationObserver(() => { if (wrap.hidden) { obs.disconnect(); if (!done) resolve(null); } }); obs.observe(wrap, { attributes: true, attributeFilter: ['hidden'] });
  });
}

/* ================================ bulk actions ================================ */
async function bulkAction(kind, act, sel) {
  try {
    if (act === 'invoice') return makeInvoices(kind, sel);
    if (act === 'paid') return markPaid(kind, sel);
    if (act === 'waive') {
      if (sel.some(r => r.invoice_id)) return Toast.err('Invoiced records cannot be waived — void the invoice first.');
      const reason = await prompt(`Waive ${sel.length} ${KIND_WORD[kind][1]}`, 'Reason'); if (!reason) return;
      await update(kind, sel.map(r => r.id), 'waive', { reason, summary: 'Waived: ' + reason }); return Toast.ok('Waived');
    }
    if (act === 'unassign') return unassign(kind, sel);
    if (act === 'remind') return global.TrNP.payReminders(sel);
    if (act === 'send') return global.TrNP.sendOpen(sel.map(r => r.ticket_no));
    if (act === 'assign') {
      if (sel.some(r => r.invoice_id)) return Toast.err('Some of them already belong to a customer — use “Take off customer” first, then assign.');
      const v = await prompt(`Assign ${sel.length} ${KIND_WORD[kind][1]} to a rental`, 'PRS rental (CNo-000123) or Caryaati contract no.'); if (!v) return;
      if (/[a-z]/i.test(v) || !(await API.call('tr_contract', { p_contract: Number(v.replace(/\D/g, '')) || 0 }).catch(() => null))) { if (await assignToRental(kind, sel.map(r => r.id), v)) return; return Toast.err(`${v} was not found (PRS rental or Caryaati contract).`); }
      await assign(kind, sel.map(r => r.id), Number(v.replace(/\D/g, ''))); return;
    }
    if (act === 'email') {
      const ids = [...new Set(sel.map(r => r.invoice_id).filter(Boolean))];
      if (!ids.length) return Toast.warn('Make the invoices first — e-mails are sent with the invoice.');
      const invs = await API.call('tr_invoices', { p_kind: kind, p_ids: ids });
      return emailInvoices(kind, invs.filter(i => i.status === 'issued'));
    }
  } catch (e) { Toast.err(e.message); }
}
// one invoice per contract (or per customer when no contract)
async function makeInvoices(kind, sel) {
  const ready = sel.filter(r => r.status === 'assigned' && !r.invoice_id);
  if (!ready.length) return Toast.warn('Only records in “To invoice” can be invoiced (matched to a rental, not invoiced yet).');
  const groups = new Map();
  ready.forEach(r => { const k = r.contract_no ? 'C' + r.contract_no : r.agreement_id ? 'A' + r.agreement_id : 'N' + String(r.customer_name).toUpperCase(); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); });
  const total = ready.reduce((s, r) => s + Number(r.total), 0);
  const ok = await Modal.confirm(`Make ${groups.size} invoice${groups.size === 1 ? '' : 's'}?`, `${ready.length} ${KIND_WORD[kind][ready.length === 1 ? 0 : 1]}, AED ${money(total)} — one invoice per contract.${sel.length > ready.length ? ` ${sel.length - ready.length} selected record(s) are skipped (not in “To invoice”).` : ''}`, 'Make invoices');
  if (!ok) return;
  const made = [];
  for (const g of groups.values()) {
    try { made.push(await API.call('tr_invoice_create', { p_kind: kind, p_ids: g.map(r => r.id), p_date: today() })); }
    catch (e) { Toast.err(`CN ${g[0].contract_no || g[0].customer_name}: ${e.message}`); }
  }
  if (kind === 'salik') S.sf = null; else await load(kind, true);
  if (S.view === kind) renderList($('#view-' + kind), kind);
  if (made.length === 1 && S.openId) openRecord(kind, S.openId);
  if (made.length) Toast.ok(`${made.length} invoice${made.length === 1 ? '' : 's'} made`, 'Now e-mail them to the customers (stage “To e-mail”).');
}
async function markPaid(kind, sel) {
  const ok = sel.filter(r => ['assigned', 'invoiced', 'emailed'].includes(r.status));
  if (!ok.length) return Toast.warn('Only assigned / invoiced records can be marked paid.');
  const ref = await prompt(`Mark ${ok.length} ${KIND_WORD[kind][ok.length === 1 ? 0 : 1]} paid`, 'Payment reference (e.g. Caryaati receipt RCV-…, card auth)'); if (ref === null) return;
  await update(kind, ok.map(r => r.id), 'paid', { paid_at: today(), paid_ref: ref, summary: `Paid${ref ? ' · ' + ref : ''}` }, true);
  Toast.ok('Marked paid');
}

/* ================================ documents & e-mail ================================ */
function saveBlob(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
const safe = s => String(s || '').replace(/[\\/:*?"<>|]/g, '_').replace(/[. ]+$/, '').trim();
async function downloadInvoice(inv) {
  const J = await pdfLib();
  const doc = global.TrDocs.invoicePdf(J, inv);
  saveBlob(new Blob([doc.output('arraybuffer')], { type: 'application/pdf' }), `${inv.invoice_no} ${safe(inv.customer_name)}.pdf`);
}
async function downloadTickets(rows) {
  const J = await pdfLib();
  const doc = await global.TrDocs.ticketPdf(J, rows.map(ticketOf), { emirate: settings().emirate });
  saveBlob(new Blob([doc.output('arraybuffer')], { type: 'application/pdf' }), `Fine ticket ${rows.map(r => r.ticket_no).join(', ').slice(0, 80)}.pdf`);
}
async function helperOpen(blob, fname) {
  try { const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 30000); const r = await fetch('http://127.0.0.1:8765/open?name=' + encodeURIComponent(fname), { method: 'POST', body: blob, signal: ac.signal }); clearTimeout(tm); return r.ok; }
  catch (e) { return false; }
}
// one e-mail per invoice: the invoice PDF (+ the RTA ticket PDF for fines) — prepared as an Outlook draft, never sent by itself
async function emailInvoices(kind, invs) {
  if (!invs.length) return;
  const s = settings();
  const noMail = invs.filter(i => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(i.email || ''));
  if (noMail.length && !(await Modal.confirm(`${noMail.length} invoice${noMail.length === 1 ? ' has' : 's have'} no customer e-mail`, `${noMail.map(i => `${i.invoice_no} (${i.customer_name})`).slice(0, 6).join(', ')} — the draft opens without a recipient. Continue?`, 'Continue'))) return;
  if (invs.length > 1 && !(await Modal.confirm(`Prepare ${invs.length} e-mails?`, 'Each customer gets their own e-mail with only their invoice and tickets. Each opens in Outlook (or is downloaded) for you to check and press Send.', 'Prepare all'))) return;
  const J = await pdfLib();
  const rows = S.data[kind] || [];
  let opened = 0, saved = 0;
  for (const inv of invs) {
    try {
      const items = (inv.lines || []).map(l => kind === 'fines'
        ? { ref: l.ref, when: whenText(l.date) || l.when || '', plate: l.plate, amount: l.total }
        : { ref: l.ref, when: dmyhm(l.date), plate: l.plate, label: `${l.gate}${l.plate ? ' · ' + l.plate : ''}`, amount: l.total });
      const d = { kind, parking: kind === 'salik' && /^PK-/.test(inv.invoice_no || ''), darb: kind === 'salik' && /^DB-/.test(inv.invoice_no || ''), name: inv.customer_name, contract: inv.contract_no || inv.agreement_no || '', total: inv.total, count: items.length, items, to: inv.email || '',
        from: s.from, cc: String(s.cc || '').split(/[;,]/).map(x => x.trim()).filter(Boolean), sign: { name: s.sign_name, title: s.sign_title }, web: s.web, phone: s.phone, address: s.address };
      const atts = [{ name: `${inv.invoice_no} ${safe(inv.customer_name)}.pdf`, mime: 'application/pdf', bytes: new Uint8Array(global.TrDocs.invoicePdf(J, inv).output('arraybuffer')) }];
      if (kind === 'fines') {
        const fr = (inv.lines || []).map(l => rows.find(r => r.id === l.id) || { ticket_no: l.ref, plate_no: String(l.plate).split(' ').pop(), plate_code: String(l.plate).split(' ').length > 1 ? String(l.plate).split(' ')[0] : '', fine_when: whenText(l.date), source: l.source, report_fee: Number(l.fine) + Number(l.rta), offense: l.details });
        const tk = await global.TrDocs.ticketPdf(J, fr.map(ticketOf), { emirate: s.emirate });
        atts.push({ name: `Fine ticket${fr.length > 1 ? 's' : ''} ${fr.map(r => r.ticket_no).join(', ').slice(0, 60)}.pdf`, mime: 'application/pdf', bytes: new Uint8Array(tk.output('arraybuffer')) });
      }
      const eml = global.TrDocs.makeEml(d, atts);
      const blob = new Blob([eml], { type: 'message/rfc822' }), fname = `${kind === 'fines' ? 'Fines' : /^PK-/.test(inv.invoice_no || '') ? 'Parking' : /^DB-/.test(inv.invoice_no || '') ? 'DARB' : 'Salik'} ${inv.invoice_no} ${safe(inv.customer_name)}.eml`;
      if (await helperOpen(blob, fname)) opened += 1; else { saveBlob(blob, fname); saved += 1; }
      await API.call('tr_update', { p_kind: kind, p_ids: inv.item_ids, p_action: 'emailed', p_data: { summary: `E-mail ${inv.invoice_no} prepared for ${inv.email || 'no recipient'}` } });
      if (invs.length > 1) await new Promise(r => setTimeout(r, 400));
    } catch (e) { Toast.err(`${inv.invoice_no}: ${e.message}`); }
  }
  if (kind === 'salik') S.sf = null; else await load(kind, true);
  if (S.view === kind) renderList($('#view-' + kind), kind);
  if (S.view === kind + '-invoices') renderInvoices($('#view-invoices'), kind);
  Toast.ok(opened ? `${opened} e-mail${opened === 1 ? '' : 's'} opened in Outlook` : `${saved} e-mail draft${saved === 1 ? '' : 's'} downloaded`, opened ? 'Check each one and press Send.' : 'Open the .eml files to send them from Outlook. Install the Outlook helper (Collection Center → Refunds → Email & settings) to open them directly.');
}

/* ================================ invoices view ================================ */
function renderInvoices(el, kind) {
  el.innerHTML = `<div class="tr-bar"><p class="tr-hint" style="margin:0">One invoice per contract. A fine / trip can be on one valid invoice only; voiding an invoice puts its lines back in “To invoice”.</p></div><div id="trInv"></div>`;
  const edit = S.can[kind] && S.can[kind].edit;
  const t = new DataTable($('#trInv', el), { title: VIEWS[kind + '-invoices'][0], exportName: `${kind}_invoices`, rowKey: r => r.id, selectable: edit, pageSize: 50, psKey: 'tr_ps', sizes: [25, 50, 100, 250], pickMax: 200,
    // v129: one page at a time, without the lines (they are read when an invoice is printed or e-mailed)
    remote: async ({ limit, offset, q, sort }) => { const x = await API.call('tr_invoice_page', { p_kind: kind, p_q: q || '', p_sort: sort ? sort.key : 'created_at', p_dir: sort ? sort.dir : 'desc', p_limit: limit, p_offset: offset }); return { rows: x.rows, total: x.count }; },
    errorText: e => (/Could not find|does not exist/i.test(e.message) ? 'Run migrations/SQL_093.sql in Supabase (SQL Editor → paste → Run), then reload.' : e.message),
    bulk: edit ? '<button class="btn btn-xs btn-primary" data-ibulk="email">E-mail selected</button><button class="btn btn-xs" data-ibulk="pdf">Download PDFs</button>' : '',
    sort: { key: 'created_at', dir: 'desc' }, columns: [
      { key: 'invoice_no', label: 'Invoice', html: r => `<b class="mono">${esc(r.invoice_no)}</b><span class="tr-sub">${dmy(r.invoice_date)}</span>` },
      { key: 'customer_name', label: 'Customer', html: r => `${esc(r.customer_name)}<span class="tr-sub">${r.contract_no ? 'CN ' + r.contract_no : esc(r.agreement_no || '')}${r.company_name ? ' · ' + esc(r.company_name) : ''}</span>` },
      { key: 'vehicle', label: 'Vehicle', html: r => esc(r.vehicle) },
      { key: 'lines', label: kind === 'fines' ? 'Fines' : 'Trips', numeric: true, html: r => r.n_lines, get: r => r.n_lines },
      { key: 'total', label: 'Total', align: 'right', numeric: true, html: r => `<b>AED ${money(r.total)}</b>`, get: r => Number(r.total) },
      { key: 'email', label: 'E-mail', html: r => esc(r.email || '—') },
      { key: 'status', label: 'Status', html: r => r.status === 'void' ? `<span class="chip t-slate">Void</span><span class="tr-sub">${esc(r.void_reason)}</span>` : '<span class="chip t-violet">Issued</span>', get: r => r.status },
      { key: 'actions', label: '', sortable: false, html: r => `<button class="btn btn-xs" data-ipdf="${r.id}">PDF</button>${edit && r.status === 'issued' ? ` <button class="btn btn-xs" data-imail="${r.id}">E-mail</button> <button class="btn btn-xs ghost" data-ivoid="${r.id}">Void</button>` : ''}` }
    ], emptyText: 'No invoices yet.' });
  t.fetch();
  const full = ids => API.call('tr_invoices', { p_kind: kind, p_ids: ids });
  $('#trInv', el).addEventListener('click', async e => {
    const by = (attr) => { const b = e.target.closest(`[${attr}]`); return b ? t.rows.find(i => String(i.id) === b.getAttribute(attr)) : null; };
    try {
      const pdf = by('data-ipdf'), mail = by('data-imail'), vo = by('data-ivoid');
      if (pdf || mail || vo) e.stopPropagation();
      if (pdf) return downloadInvoice((await full([pdf.id]))[0]);
      if (mail) return emailInvoices(kind, await full([mail.id]));
      if (vo) {
        const reason = await prompt(`Void invoice ${vo.invoice_no}`, 'Reason (the lines go back to “To invoice”)'); if (!reason) return;
        await API.call('tr_invoice_void', { p_id: vo.id, p_reason: reason }); S.data[kind] = null; if (kind === 'salik') S.sf = null; t.fetch(); return Toast.ok('Invoice void');
      }
      const b = e.target.closest('[data-ibulk]');
      if (b) {
        e.stopPropagation();
        const sel = t.selectedRows().filter(i => i.status === 'issued');
        if (!sel.length) return Toast.warn('Select issued invoices.');
        const invs = await full(sel.map(i => i.id));
        if (b.dataset.ibulk === 'email') return emailInvoices(kind, invs);
        for (const i of invs) { await downloadInvoice(i); await new Promise(r => setTimeout(r, 300)); }
      }
    } catch (err) { Toast.err(err.message); }
  }, true);
}

/* ================================ imports & settings ================================ */
function renderImports(el) {
  const list = [].concat(S.importsOf.fines || [], S.importsOf.salik || []);     // v129: both reports (it showed only one of them)
  el.innerHTML = '<div id="trImp"></div>';
  const t = new DataTable($('#trImp', el), { title: 'Import history', exportName: 'traffic_imports', rowKey: r => r.id, pageSize: 25, sort: { key: 'at', dir: 'desc' }, columns: [
    { key: 'at', label: 'When', html: r => new Date(r.at).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }), get: r => r.at },
    { key: 'kind', label: 'Report', html: r => ({ fines: 'Dubai Police fines', salik: 'Salik trips', fine_invoices: 'Caryaati fine invoices' })[r.kind] || r.kind },
    { key: 'file_name', label: 'File', html: r => esc(r.file_name) },
    { key: 'rows_in', label: 'Rows', numeric: true, html: r => r.rows_in },
    { key: 'new_rows', label: 'New', numeric: true, html: r => `<b>${r.new_rows}</b>` },
    { key: 'known_rows', label: 'Already known / updated', numeric: true, html: r => r.known_rows },
    { key: 'username', label: 'By', html: r => esc(r.username || '') }], emptyText: 'Nothing imported yet.' });
  t.setRows(list);
}
// v129: how much room the Salik trips take in the database (500 MB in the Supabase Free plan)
async function spaceCard(box) {
  let d; try { d = await API.call('tr_salik_space'); } catch (e) { return; }
  const MB = n => (n / 1048576).toLocaleString('en-US', { maximumFractionDigits: n < 1e7 ? 1 : 0 }) + ' MB', LIM = 500 * 1048576, free = Math.max(0, LIM - d.db), per = d.trips ? (d.bytes + d.history) / d.trips : 900;
  const months = d.last_30 > 0 ? free / (per * d.last_30) : null, pct = n => Math.max(.6, Math.min(100, n / LIM * 100)).toFixed(1) + '%';
  box.innerHTML = PCRAed.mark(`<h3>Space of the Salik trips</h3><p class="muted">The trips are in their own table of the database, next to the rentals, because every trip is matched, billed and searched there. The page loads only the trips you see.</p>
    <div class="tr-space" role="img" aria-label="${MB(d.db)} of 500 MB used"><i class="a" style="width:${pct(d.bytes)}"></i><i class="b" style="width:${pct(Math.max(0, d.db - d.bytes))}"></i></div>
    <div class="tr-space-k"><span><i class="a"></i><b>${MB(d.bytes)}</b> ${d.trips.toLocaleString('en-US')} trips</span><span><i class="b"></i><b>${MB(Math.max(0, d.db - d.bytes))}</b> everything else</span><span><i></i><b>${MB(free)}</b> free of 500 MB</span></div>
    <p class="muted" style="margin-top:8px">${d.trips ? `Room for about ${Math.floor(free / per / 1000).toLocaleString('en-US')},000 more trips with their invoices and history${months && months < 600 ? `, at the present pace ${months >= 24 ? `about ${Math.floor(months / 12)} years` : `about ${Math.floor(months)} months`} if nothing else grows` : ''}. ` : ''}500 MB is the limit of the Supabase Free plan.</p>`);
  box.hidden = false;
}
function renderSettings(el) {
  const s = settings(), editable = can('tr.settings', 'edit');
  const f = (k, label, wide) => `<label class="field ${wide ? 'tr-wide' : ''}"><span>${label}</span><input class="input" data-k="${k}" value="${esc(s[k] || '')}" ${editable ? '' : 'disabled'}></label>`;
  el.innerHTML = PCRAed.mark(`<div class="card tr-settings"><h3>E-mails to customers</h3><p class="muted">Used in the fine and Salik e-mails. The e-mails open in Outlook as drafts (Outlook helper) — nothing is sent by itself.</p>
    <div class="tr-grid">${f('cc', 'Cc (separate with ;)', true)}${f('sign_name', 'Signature — name')}${f('sign_title', 'Signature — title')}${f('web', 'Website')}${f('phone', 'Phone')}${f('address', 'Address line', true)}${f('emirate', 'Emirate on the ticket plate')}</div>
    <h3 style="margin-top:18px">Charges</h3><p class="muted">Fines: fine + RTA fee ${PCRAed.amt('20')} (only Dubai Police and RTA parking fines, where the report amount already includes it) + admin fee 10% of (fine + RTA fee) + VAT 5% of the admin fee.<br>Salik: trip amount (without the report VAT) + admin fee ${PCRAed.amt('1.00')} per trip + VAT 5% of (trip + admin fee).<br>Parking (Salik website): parking amount + admin fee ${PCRAed.amt('1.00')} per parking + VAT 5% of (parking + admin fee), the same as Salik trips. An amount of ${PCRAed.amt('0')} is not charged.</p>
    ${editable ? '<div style="margin-top:14px"><button class="btn btn-primary" id="trSaveSettings">Save settings</button></div>' : ''}</div>${can('tr.fines') && global.TrNP ? global.TrNP.settingsCard(editable) : ''}${can('tr.salik') ? '<div class="card tr-settings" id="trSpace" hidden></div>' : ''}${robotSettings()}`);
  if (can('tr.salik')) spaceCard($('#trSpace', el));
  robotSettingsBind(el);
  if (can('tr.fines') && global.TrNP) global.TrNP.settingsBind(el, editable);
  const b = $('#trSaveSettings', el);
  if (b) b.onclick = async () => {
    const v = Object.assign({}, S.settings || {}); $$('[data-k]', $('.tr-settings', el)).forEach(i => { v[i.dataset.k] = i.value.trim(); });
    try { S.settings = await API.call('tr_settings_save', { p_value: v }); Toast.ok('Settings saved'); } catch (e) { Toast.err(e.message); }
  };
}

/* ================================ Salik website robot: the Run button ================================ */
// Run → the Edge Function "prs-salik" queues the run; the PRS Salik Robot on an office PC in the UAE picks it up within
// 20 seconds (salik.ae is not reachable from abroad). It signs in to the Salik website with the saved Salik login, reads the toll trips (Excel report) and the parking (Non-Toll Transactions) and sends them to
// PRS, where they are matched to the rentals and billed like an import. The page follows the run every few seconds.
const ROBOT_PERIODS = [[1, 'Last 24 hours'], [3, 'Last 3 days'], [7, 'Last 7 days'], [30, 'Last 30 days']];
const RUN_ST = { queued: ['Starting', 't-amber'], running: ['Running', 't-blue'], done: ['Done', 't-green'], failed: ['Stopped', 't-rose'] };
const Robot = {
  url() { return global.PCR.CONFIG.SUPABASE_URL.replace(/\/$/, '') + '/functions/v1/prs-salik'; },
  token() { return API.token || (API.loadSession() || {}).token || null; },
  async post(body) {
    let r; try { r = await fetch(this.url(), { method: 'POST', headers: { 'content-type': 'application/json', apikey: global.PCR.CONFIG.SUPABASE_KEY }, body: JSON.stringify({ ...body, token: this.token() }) }); }
    catch (e) { throw new Error('The Salik robot cannot be reached. Check your connection.'); }
    let j = {}; try { j = await r.json(); } catch (e) { /* */ }
    if (r.status === 401 && /session/i.test(j.error || '')) { if (API.onExpired) API.onExpired(); }
    if (!r.ok || j.error) throw new Error(r.status === 404 ? 'The Salik robot (Edge Function “prs-salik”) is not deployed yet — see Settings → Salik website.' : (j.error || `Salik robot error (${r.status})`));
    return j;
  },
  status(run) { return API.call('tr_robot_status', { p_run: run || null }); },
  active(st) { return (st.runs || []).find(r => r.status === 'queued' || r.status === 'running') || null; },
  timer: null, watching: null, modalOpen: false
};
const runWhen = iso => iso ? new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
function runSummary(r) {
  const x = r.result || {}, t = x.trips, p = x.parking, b = x.billed || [];
  const parts = [];
  if (t) parts.push(`Toll trips: <b>${t.new}</b> new${t.known ? ` · ${t.known} known` : ''}`);
  if (p) parts.push(`Parking: <b>${p.new}</b> new${p.known ? ` · ${p.known} known` : ''}`);
  if (r.status === 'done') parts.push(b.length ? `billed to <b>${new Set(b.map(i => i.agreement_id)).size}</b> rental account(s)` : 'nothing new to bill');
  if (r.status === 'done' && x.review) parts.push(`<span class="tr-warn-t">${x.review} in Review</span>`);
  return parts.join(' · ') || (r.status === 'failed' ? '' : esc(r.progress || ''));
}
function runChip(r) { const s = RUN_ST[r.status] || [r.status, 't-slate']; return `<span class="chip sm ${s[1]}">${s[0]}</span>`; }
async function robotBadge() {
  const b = $('#robotBtn'); if (!b || b.hidden) return;
  try {
    const st = await Robot.status(); const act = Robot.active(st);
    b.classList.toggle('is-running', !!act); $('span', b).textContent = act ? 'Running…' : 'Run';
    if (act && !Robot.timer) robotWatch(act.id);
  } catch (e) { /* the Run dialog shows the error */ }
}
// follow a run (dialog open: every 3 s, closed: every 6 s); at the end: refresh the list and say what happened
function robotWatch(id) {
  clearTimeout(Robot.timer); Robot.watching = id;
  const tick = async () => {
    let st; try { st = await Robot.status(id); } catch (e) { Robot.timer = setTimeout(tick, 8000); return; }
    const r = st.run;
    if (Robot.modalOpen && $('#rbBody')) robotRender($('#rbBody').closest('.modal') || document, st);
    if (r && (r.status === 'done' || r.status === 'failed')) {
      Robot.timer = null; Robot.watching = null;
      const b = $('#robotBtn'); if (b) { b.classList.remove('is-running'); $('span', b).textContent = 'Run'; }
      if (r.status === 'done') {
        S.data.salik = null; S.sf = null;
        if (S.view === 'salik') await renderList($('#view-salik'), 'salik');
        if (!Robot.modalOpen) Toast.ok('Salik website: finished', runSummary(r).replace(/<[^>]+>/g, ''));
      } else if (!Robot.modalOpen) Toast.err('Salik website: the run stopped', r.error || '');
      return;
    }
    Robot.timer = setTimeout(tick, Robot.modalOpen ? 3000 : 6000);
  };
  tick();
}
function robotLogin(st, back) {
  const had = st && st.login;
  return `<div class="rb-login"><h4>${icon('lock')}${had ? 'Change the Salik login' : 'Salik website login'}</h4>
    <p class="muted">The username and password of the company account on <b>salik.ae</b>. Saved once and used for every Run — the password is encrypted and is never shown again; it can only be replaced.</p>
    <div class="tr-grid"><label class="field"><span>Salik username</span><input class="input" id="rbUser" autocomplete="off" value="${esc(had ? st.login.username : '')}"></label>
    <label class="field"><span>Salik password</span><div class="rb-pw"><input class="input" id="rbPass" type="password" autocomplete="new-password"><button type="button" class="icon-btn ghost" id="rbEye" title="Show">${icon('eye')}</button></div></label></div>
    <div class="rb-actions">${back ? '<button class="btn" id="rbBack">Back</button>' : ''}<button class="btn btn-primary" id="rbSave">${icon('check')}Save login</button></div></div>`;
}
function robotRender(m, st) {
  const body = $('#rbBody', m); if (!body) return;
  const foot = $('#rbFoot', m);
  if (!st.login) { body.innerHTML = PCRAed.mark(robotLogin(st, false)); if (foot) foot.innerHTML = '<button class="btn" data-close>Close</button>'; robotBind(m, st); return; }
  const act = Robot.active(st), cur = st.run && Robot.watching === st.run.id ? st.run : null;
  const login = `<div class="rb-acc">${icon('user')}<div><b>${esc(st.login.username)}</b><small class="muted">Salik login · saved ${runWhen(st.login.saved_at)}${st.login.saved_by ? ' by ' + esc(st.login.saved_by) : ''}</small></div><span class="spacer"></span>${st.can_run ? '<button class="btn btn-xs" id="rbChange">Change login</button>' : ''}</div>`
    + `<div class="rb-acc rb-agent">${icon('gauge')}<div><b>Robot PC</b><span class="rb-ag">${agentLine(st.agent)}</span></div></div>`;
  let main;
  const r = cur || act;
  if (r && (r.status === 'queued' || r.status === 'running' || cur)) {
    const log = (cur && cur.log) || [];
    const done = r.status === 'done', failed = r.status === 'failed';
    const b = (r.result && r.result.billed) || [];
    main = `<div class="rb-run ${r.status}"><div class="rb-run-h">${runChip(r)}<b>Run #${r.id}</b><span class="muted">${esc(r.parts.map(p => p === 'trips' ? 'toll trips' : 'parking').join(' + '))} · ${esc((ROBOT_PERIODS.find(p => p[0] === r.days) || [0, `last ${r.days} days`])[1].toLowerCase())}</span><span class="spacer"></span>${!done && !failed ? '<span class="fv-spin"></span>' : ''}</div>
      ${!done && !failed ? `<p class="rb-prog">${esc(r.progress || 'Starting the robot…')}</p>` : ''}
      ${failed ? `<div class="notice rose">${icon('alert')}<span>${esc(r.error || 'The run stopped.')}</span></div>` : ''}
      ${done ? `<p class="rb-sum">${runSummary(r)}</p>` : ''}
      ${done && b.length ? `<div class="tr-pv"><table class="tr-tbl"><thead><tr><th>Rental</th><th>Customer</th><th>What</th><th class="r">Count</th><th>Invoice</th><th class="r">${PCRAed.SYM}</th></tr></thead><tbody>
        ${b.map(x => `<tr><td class="mono"><b>${esc(x.agreement_no)}</b></td><td>${esc(x.customer_name || '')}</td><td>${x.service === 'parking' ? 'Parking' : 'Toll trips'}</td><td class="r">${x.count}</td><td class="mono">${esc(x.invoice_no)}</td><td class="r"><b>AED ${money(x.total)}</b></td></tr>`).join('')}</tbody>
        <tfoot><tr><td colspan="3">${b.length} invoice(s)</td><td class="r">${b.reduce((t, x) => t + Number(x.count), 0)}</td><td></td><td class="r"><b>AED ${money(b.reduce((t, x) => t + Number(x.total), 0))}</b></td></tr></tfoot></table></div>` : ''}
      ${log.length ? `<details class="rb-log" ${!done ? 'open' : ''}><summary>Steps (${log.length})</summary><ol>${log.map(l => `<li><span class="mono">${new Date(l.at).toLocaleTimeString('en-GB')}</span>${esc(l.msg)}</li>`).join('')}</ol></details>` : ''}
      ${(r.diag || []).length ? `<div class="rb-files"><span class="muted">Saved from the Salik page:</span>${r.diag.map(d => `<button class="btn btn-xs" data-diag="${esc(d)}" data-run="${r.id}">${icon(/screen/.test(d) ? 'eye' : 'download')}${esc(d.replace(/-/g, ' '))}</button>`).join('')}</div>` : ''}</div>`;
  } else main = '';
  const last = Number(localStorage.getItem('tr_rb_days')) || 7;
  const form = !act ? `<div class="rb-form"><label class="field"><span>Period</span><select class="select" id="rbDays">${ROBOT_PERIODS.map(([d, l]) => `<option value="${d}" ${d === last ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="ra-chk"><input type="checkbox" id="rbTrips" checked>Toll trips</label><label class="ra-chk"><input type="checkbox" id="rbPark" checked>Parking</label>
      <p class="muted rb-note">Trips and parking already in PRS are recognised by their transaction number and are not added or charged again — a longer period is safe. Each new one goes to the rental of that car at that moment and is billed to that customer's account (parking on its own PK- invoice).</p></div>` : '';
  const hist = (st.runs || []).filter(x => !r || x.id !== r.id).slice(0, 8);
  body.innerHTML = PCRAed.mark(`${login}${main}${form}
    ${hist.length ? `<div class="rb-hist"><h4>${icon('history')}Recent runs</h4>${hist.map(x => `<div class="rb-h"><span class="mono">#${x.id}</span>${runChip(x)}<span class="grow"><small>${runWhen(x.requested_at)} · ${esc(x.requested_name || x.requested_by)}</small><small class="muted">${x.status === 'failed' ? esc(x.error) : runSummary(x)}</small></span>${x.diag.length ? `<button class="btn btn-xs" data-open-run="${x.id}">Details</button>` : `<button class="btn btn-xs ghost" data-open-run="${x.id}">Details</button>`}</div>`).join('')}</div>` : ''}`);
  if (foot) foot.innerHTML = PCRAed.mark(`<button class="btn" data-close>Close</button>${act ? '<span class="muted rb-bg">You can close this — the run continues and the list updates when it finishes.</span>' : (st.can_run ? `<button class="btn btn-primary" id="rbGo" ${st.agent && st.agent.online ? '' : 'title="The robot PC is offline"'}>${icon('download')}Run now</button>` : '')}`);
  robotBind(m, st);
}
function robotBind(m, st) {
  $$('[data-close]', m).forEach(b => { b.onclick = () => Modal.close(); });
  const eye = $('#rbEye', m); if (eye) eye.onclick = () => { const i = $('#rbPass', m); i.type = i.type === 'password' ? 'text' : 'password'; };
  const back = $('#rbBack', m); if (back) back.onclick = () => robotRender(m, st);
  const ch = $('#rbChange', m); if (ch) ch.onclick = () => { $('#rbBody', m).innerHTML = PCRAed.mark(robotLogin(st, true)); $('#rbFoot', m).innerHTML = '<button class="btn" data-close>Close</button>'; robotBind(m, st); $('#rbPass', m).focus(); };
  const save = $('#rbSave', m);
  if (save) save.onclick = async () => {
    const u = $('#rbUser', m).value.trim(), p = $('#rbPass', m).value;
    if (!u || !p) return Toast.warn('Enter the Salik username and password.');
    save.disabled = true;
    try { await Robot.post({ action: 'save_login', username: u, password: p }); Toast.ok('Salik login saved', 'It is used for every Run from now on.'); robotRender(m, await Robot.status(Robot.watching)); }
    catch (e) { Toast.err(e.message); save.disabled = false; }
  };
  const go = $('#rbGo', m);
  if (go) go.onclick = async () => {
    const days = +$('#rbDays', m).value, parts = [$('#rbTrips', m).checked && 'trips', $('#rbPark', m).checked && 'parking'].filter(Boolean);
    if (!parts.length) return Toast.warn('Tick toll trips, parking or both.');
    try { localStorage.setItem('tr_rb_days', String(days)); } catch (e) { /* */ }
    go.disabled = true; go.innerHTML = '<span class="fv-spin"></span>Starting…';
    try {
      const r = await Robot.post({ action: 'run', days, parts });
      const b = $('#robotBtn'); if (b) { b.classList.add('is-running'); $('span', b).textContent = 'Running…'; }
      Robot.watching = r.run.id; robotWatch(r.run.id);
    } catch (e) { Toast.err(e.message); robotRender(m, await Robot.status().catch(() => st)); }
  };
  $$('[data-open-run]', m).forEach(b => { b.onclick = async () => { Robot.watching = +b.dataset.openRun; robotRender(m, await Robot.status(Robot.watching)); }; });
  $$('[data-diag]', m).forEach(b => { b.onclick = async () => {
    const which = b.dataset.diag, run = +b.dataset.run;
    try {
      const res = await API.call('tr_robot_diag', { p_run: run, p_which: which });
      const blob = new Blob([await global.PCR.Files.bytes(res)], { type: res.mime || 'application/octet-stream' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = res.name || which; document.body.appendChild(a); a.click(); a.remove();
    } catch (e) { Toast.err(e.message); }
  }; });
}
async function robotOpen() {
  Robot.modalOpen = true;
  const m = Modal.open({ title: 'Get trips from the Salik website', sub: 'Toll trips and parking — read from salik.ae and billed to the rentals', size: 'wide',
    body: `<div id="rbBody">${Skel.lines([52, 14, 14, 120])}</div>`, foot: '<div id="rbFoot" class="rb-foot"><button class="btn" data-close>Close</button></div>' });
  const wrap = $('#modalWrap'); const obs = new MutationObserver(() => { if (wrap.hidden || !$('#rbBody')) { obs.disconnect(); Robot.modalOpen = false; } }); obs.observe(wrap, { attributes: true, attributeFilter: ['hidden'], subtree: true, childList: true });
  try {
    const st = await Robot.status(Robot.watching);
    const act = Robot.active(st);
    if (act && Robot.watching !== act.id) { Robot.watching = act.id; robotRender(m, await Robot.status(act.id)); robotWatch(act.id); return; }
    robotRender(m, st);
  } catch (e) { $('#rbBody', m).innerHTML = PCRAed.mark(`<div class="notice rose">${icon('alert')}<span>${esc(/tr_robot_status|Could not find/i.test(e.message) ? 'Run migrations/SQL_042.sql in Supabase first.' : e.message)}</span></div>`); }
}
// Settings → Salik website: the login, the robot PC (online / offline) and what is needed to set it up
const agentLine = ag => !ag ? `<span class="chip sm t-amber">not set up</span><small class="muted">No robot PC yet — install the PRS Salik Robot on an office PC (steps below).</small>`
  : ag.online ? `<span class="chip sm t-green">online</span><small class="muted">${esc(ag.name)} · checked in ${runWhen(ag.seen_at)}${ag.version ? ' · ' + esc(ag.version) : ''}</small>`
  : `<span class="chip sm t-rose">offline</span><small class="muted">${esc(ag.name)} · last seen ${runWhen(ag.seen_at)} — turn that PC on and sign in to Windows</small>`;
function robotSettings() {
  if (!can('tr.salik', 'import')) return '';
  return `<div class="card tr-settings" id="rbSet"><h3>Salik website (Run button)</h3>
    <p class="muted">salik.ae only works from the UAE, so the robot runs on an office PC: the <b>PRS Salik Robot</b>. When someone presses Run in Salik Trips, that PC signs in to salik.ae, reads the toll trips and the parking, and PRS bills them like an import. The PC must be on and signed in to Windows.</p>
    <div id="rbSetBody">${Skel.lines(2)}</div></div>`;
}
async function robotSettingsBind(el) {
  const box = $('#rbSetBody', el); if (!box) return;
  const draw = async () => {
    let st = null, su = null, err = '';
    try { st = await Robot.status(); } catch (e) { err = e.message; }
    try { su = await Robot.post({ action: 'setup' }); } catch (e) { err = err || e.message; }
    const ok = (v, l, hint) => `<li class="${v ? 'ok' : 'no'}">${icon(v ? 'check' : 'x')}<b>${l}</b>${v ? '' : `<small class="muted">${hint}</small>`}</li>`;
    const api = (su && su.api) || Robot.url();
    box.innerHTML = PCRAed.mark(`<div class="rb-acc">${icon('user')}<div>${st && st.login ? `<b>${esc(st.login.username)}</b><small class="muted">Salik login · saved ${runWhen(st.login.saved_at)} by ${esc(st.login.saved_by || '')}</small>` : '<b>No Salik login saved yet</b>'}</div><span class="spacer"></span><button class="btn btn-xs" id="rbSetLogin">${st && st.login ? 'Change login' : 'Enter login'}</button></div>
      <div class="rb-acc">${icon('gauge')}<div><b>Robot PC</b><span class="rb-ag">${agentLine(st && st.agent)}</span></div></div>
      <ul class="rb-check">${su ? ok(su.robot_key, 'PRS_ROBOT_KEY saved in Supabase', 'Supabase → Edge Functions → Secrets (make a key below)') : `<li class="no">${icon('x')}<b>${esc(err || 'Not checked')}</b></li>`}</ul>
      <div class="rb-setup"><b>Robot PC setup (once):</b><ol>
        <li>On an office PC in the UAE, install <b>Node.js</b> (LTS) from nodejs.org.</li>
        <li>Copy the folder <b>PRS Salik Robot</b> to it (for example C:\\PRS Salik Robot) and double-click <b>setup.cmd</b>.</li>
        <li>It asks for the <b>robot address</b> and the <b>robot key</b>:</li></ol>
        <div class="rb-key"><code>${esc(api)}</code><button class="btn btn-xs" data-copy="${esc(api)}">${icon('copy')}Copy address</button></div></div>
      <div class="rb-actions"><button class="btn btn-xs" id="rbKey">${icon('key')}Make a robot key</button><button class="btn btn-xs" id="rbRecheck">${icon('refresh')}Check again</button></div><div id="rbKeyOut"></div>`);
    $('#rbSetLogin', box).onclick = () => robotOpen().then(() => { const b = $('#rbChange'); if (b) b.click(); });
    $('#rbRecheck', box).onclick = () => { box.innerHTML = Skel.lines(2); draw(); };
    $$('[data-copy]', box).forEach(b => { b.onclick = () => navigator.clipboard.writeText(b.dataset.copy).then(() => Toast.ok('Copied')); });
    $('#rbKey', box).onclick = () => {
      const a = new Uint8Array(30); crypto.getRandomValues(a); const k = Array.from(a, x => 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'[x % 57]).join('');
      $('#rbKeyOut', box).innerHTML = PCRAed.mark(`<div class="rb-key"><code>${k}</code><button class="btn btn-xs" id="rbCopy">${icon('copy')}Copy</button></div><small class="muted">Only needed if you have no key yet or want a new one. Save it as PRS_ROBOT_KEY in Supabase (Edge Functions → Secrets) and enter the same key in setup.cmd on the robot PC. It is not stored here.</small>`);
      $('#rbCopy', box).onclick = () => { navigator.clipboard.writeText(k).then(() => Toast.ok('Copied')); };
    };
  };
  draw();
}

/* ================================ boot ================================ */
async function refresh() { S.data[S.kind] = null; if (S.kind === 'salik') S.sf = null; await route(true); }
async function boot() {
  API.onExpired = () => { API.clearSession(); location.replace(ROOT + '?expired=1&next=' + encodeURIComponent('traffic/' + location.hash)); };
  try { API.init(); } catch (e) { return Toast.err(e.message); }
  const s = API.loadSession();
  if (!s || !s.token) { location.replace(ROOT + '?next=' + encodeURIComponent('traffic/' + location.hash)); return; }
  const toLogin = () => location.replace(ROOT + '?next=' + encodeURIComponent('traffic/' + location.hash));
  S.me = await API.fastSession(toLogin);   // saved user at once, confirmed in the background
  if (!S.me) { API.clearSession(); toLogin(); return; }
  if (!can('tr.fines') && !can('tr.salik')) { location.replace(ROOT + '?denied=tf'); return; }
  $('#app').hidden = false;
  await Shell.mount(/salik/.test(location.hash) ? 'sl' : 'tf', S.me);
  try { if (localStorage.getItem('dw_side') === 'collapsed') $('#app').classList.add('collapsed'); } catch (e) { /* */ }
  $$('[data-need="fines"]').forEach(a => { a.hidden = !can('tr.fines'); });
  $$('[data-need="salik"]').forEach(a => { a.hidden = !can('tr.salik'); });
  window.addEventListener('hashchange', () => { Panel.close(); route(); });
  Theme.bindButton($('#themeBtn'));
  $('#refreshBtn').addEventListener('click', () => refresh());
  $('#sideCollapse').addEventListener('click', () => { const c = $('#app').classList.toggle('collapsed'); try { localStorage.setItem('dw_side', c ? 'collapsed' : ''); } catch (e) { /* */ } });
  $('#menuBtn').addEventListener('click', () => $('#app').classList.toggle('menu-open'));
  $('#nav').addEventListener('click', () => $('#app').classList.remove('menu-open'));
  $('#importBtn').addEventListener('click', () => $('#fileIn').click());
  const rbb = $('#robotBtn'); if (rbb) rbb.addEventListener('click', () => robotOpen());
  $('#fileIn').addEventListener('change', e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) importFiles(f); });
  const dbb = $('#darbBtn'); if (dbb) dbb.addEventListener('click', () => $('#darbIn').click());
  const dbi = $('#darbIn'); if (dbi) dbi.addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) importDarb(f); });
  await route();
  const b = $('#boot'); if (b) { b.classList.add('out'); setTimeout(() => b.remove(), 350); }
}
document.addEventListener('DOMContentLoaded', boot);
global.TrApp = { parseFines, parseSalik, parseCaryaatiFines, S, Panel, settings, helperOpen, saveBlob, safe, pdfLib, ticketOf, whenText, openRecord, update, prompt, kpi, load, refresh,
  replaceRows, renderList, money, dmy, dmyhm, today, can, STATUS, MATCH, skeleton, setPageSub, importFiles };
})(window);
