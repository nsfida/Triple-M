/* =====================================================================
   PRS · Tools Box › Parking Patch  (tools/parkpatch.js, v145)
   ---------------------------------------------------------------------
   Caryaati takes parking only in its Salik section. This tool writes the parking trips as a Salik "Trips Report", the same Excel file
   as ExportTrips.xls of Salik (salik-xls.js), ready for the upload in Caryaati. Only parking, never toll trips.
     From PRS:          the last import (new parking of the newest robot run, or an earlier one), a period, or all
     From an Excel file: the parking list copied from the Salik website (three lines for each parking: date, duration, plate, location, zone,
                         amount / Service, Time in, Time out, Tag number, Transaction ID, Deducted amount / the values). Nothing is stored.
   Where the values go: zone → Toll Gate, location → Direction, time in → Trip Date and Trip Time, day of time out → Transaction Post Date,
   amount deducted → Amount; 5% VAT and Total like the toll trips of Salik (can be switched off).
   Database: tb_parking_patch (SQL_107), it only reads.
   ===================================================================== */
(function () {
'use strict';
const { API, $, $$, icon, U, Toast, Perms, Skel, DateQuick } = window.PCR;
const esc = U.esc, V = '?v=' + String(window.PCR.VERSION || '').replace(/^v/, ''), X = () => window.PCRSalikXls;
const S = { el: null, user: null, src: 'prs', q: 'last', from: '', to: '', imp: null, imports: [], account: '', rows: null, left: [], file: '', vat: true, seq: 0, busy: false, err: '' };
const money = n => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), r2 = n => X().r2(n);
const dmy = s => (s ? `${s.slice(8, 10)}-${s.slice(5, 7)}-${s.slice(0, 4)}` : ''), one = (n, w) => `${Number(n).toLocaleString('en-US')} ${w}${n === 1 ? '' : 's'}`;
const today = () => DateQuick.today(), add = DateQuick.add, clean = v => String(v == null ? '' : v).replace(/[\s\u00a0]+/g, ' ').trim();
const when = iso => new Date(iso).toLocaleString('en-GB', { timeZone: 'Asia/Dubai', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true }).replace(',', '');
const Q = [['last', 'Last import'], ['today', 'Today', () => [today(), today()]], ['yest', 'Yesterday', () => [add(today(), '-1d'), add(today(), '-1d')]], ['d3', '3 days', () => [add(today(), '-2d'), today()]],
  ['d7', '7 days', () => [add(today(), '-6d'), today()]], ['m1', '1 month', () => [add(add(today(), '-1m'), '1d'), today()]], ['all', 'All parking']];

/* ------------------------------ one parking → one line of the report ------------------------------ */
function line(p) {
  const id = String(p.id || '').replace(/^PK-/i, ''), at = p.in || p.at || '', day = at.slice(0, 10), loc = clean(p.loc), zone = clean(p.zone);
  const post = [String(p.post || '').slice(0, 10), String(p.out || '').slice(0, 10), day].filter(Boolean).sort().pop() || '';
  return { id: /^\d+$/.test(id) ? id : id.replace(/\D/g, ''), date: day, time: (at.slice(11, 19) || '00:00:00').padEnd(8, ':00'), post, gate: zone || loc || clean(p.gate) || 'Parking', direction: loc || zone || clean(p.gate) || 'Parking',
    tag: clean(p.tag), country: 'AE', emirate: 'Dubai', category: 'Private', code: clean(p.code), number: clean(p.no), amount: r2(p.amount) };
}
// what cannot go into the file (no number, no date), and no number twice
function take(list) {
  const seen = new Set(), rows = [], left = [];
  list.map(line).forEach(r => { if (!r.id || !/^\d{4}-\d\d-\d\d$/.test(r.date)) return left.push(r); if (seen.has(r.id)) return; seen.add(r.id); rows.push(r); });
  rows.sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time)); S.rows = rows; S.left = left;
}

/* ------------------------------ the Excel file (Book1.xlsx: copied from the Salik website) ------------------------------ */
const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 }, p2 = n => String(n).padStart(2, '0');
function dateOf(v) {
  if (typeof v === 'number') return v > 20000 && v < 90000 ? new Date(Math.round((Math.floor(v) - 25569) * 864e5)).toISOString().slice(0, 10) : '';
  const s = clean(v); let m = /^(\d{4})-(\d\d)-(\d\d)/.exec(s); if (m) return m[0];
  m = /^(\d{1,2})[\s\-/.]+([a-z]{3})[a-z]*[\s\-/.,]+(\d{2,4})/i.exec(s); if (m && MON[m[2].toLowerCase()]) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${p2(MON[m[2].toLowerCase()])}-${p2(m[1])}`;
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/.exec(s); return m && +m[2] <= 12 ? `${m[3]}-${p2(m[2])}-${p2(m[1])}` : '';
}
function timeOf(v) {
  if (typeof v === 'number') { const t = Math.round((v % 1) * 86400) % 86400; return `${p2(Math.floor(t / 3600))}:${p2(Math.floor(t / 60) % 60)}:${p2(t % 60)}`; }
  const m = /(\d{1,2}):(\d\d)(?::(\d\d))?\s*([ap])?/i.exec(clean(v)); if (!m) return ''; let h = +m[1]; if (m[4]) h = (h % 12) + (/p/i.test(m[4]) ? 12 : 0); return `${p2(h)}:${m[2]}:${m[3] || '00'}`;
}
const num = v => (typeof v === 'number' ? v : Number(String(v == null ? '' : v).replace(/[^\d.-]/g, '')) || 0);
function parseBook(wb, XL) {
  const out = []; let others = 0, bad = 0;
  for (const name of wb.SheetNames) {
    const R = XL.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: '' }), key = v => clean(v).toLowerCase();
    let head = null;
    R.forEach((r, i) => {
      const k = r.map(key);
      if (k.includes('service') && k.some(x => /^transaction/.test(x))) {      // the small title line: the parking is the line above, its values are the line below
        const at = re => k.findIndex(x => re.test(x)), c = { svc: at(/^service/), in: at(/^time in/), out: at(/^time out/), tag: at(/^tag/), id: at(/^transaction/), ded: at(/^deducted/) }, d = R[i + 1] || [];
        if (!/park/i.test(clean(d[c.svc]))) { others++; head = null; return; }
        if (!head) { bad++; return; }
        const pl = clean(head[2]), m = /^(.*?)[\s-]*(\d+)$/.exec(pl) || [0, '', pl], day = dateOf(head[0]), a = timeOf(d[c.in]), z = timeOf(d[c.out]), dur = /(\d+)\s*h/i.exec(clean(head[1]));
        let end = '';
        if (day && a && z) { const t0 = Date.parse(`${day}T${a}Z`); let t1 = Date.parse(`${day}T${z}Z`); if (t1 < t0) t1 += 864e5; while (dur && (t1 - t0) / 36e5 + 1 < +dur[1]) t1 += 864e5; end = new Date(t1).toISOString().slice(0, 19); }   // left after midnight, or days later
        const id = clean(d[c.id]), ded = num(d[c.ded]);
        if (!/\d{4,}/.test(id) || !day) bad++; else out.push({ id, in: `${day}T${a || '00:00:00'}`, out: end, loc: head[3], zone: head[4], tag: clean(d[c.tag]), code: clean(m[1]), no: m[2], amount: ded > 0 ? ded : num(head[5]) });
        head = null; return;
      }
      if (dateOf(r[0]) && /\d/.test(clean(r[2]))) head = r;
    });
  }
  return { list: out, others, bad };
}
let XL = null;
async function readFile(file) {
  const k = ++S.seq; S.busy = true; S.err = ''; S.rows = null; S.file = file.name; paint();
  try {
    if (!XL) XL = await import(new URL('../collection-center/js/vendor/sheetjs/xlsx.js', document.baseURI).href);
    const wb = XL.read(await file.arrayBuffer(), { type: 'array' }), r = parseBook(wb, XL); if (k !== S.seq) return;
    if (!r.list.length) throw new Error('No parking was found in this file. It needs the list as copied from the Salik website: a line with date, hours, plate, location, zone and amount, then “Service, Time in, Time out, Tag number, Transaction ID, Deducted amount” and the values.');
    if (!S.account) { const i = await API.call('tb_parking_patch', { p_mode: 'info' }); S.account = i.account || ''; S.imports = i.imports || []; }
    if (k !== S.seq) return; take(r.list); if (r.bad) Toast.warn(`${one(r.bad, 'parking')} could not be read`, 'A date or a transaction ID is missing in the file.');
  } catch (e) { if (k !== S.seq) return; S.err = msg(e); S.rows = null; }
  S.busy = false; paint();
}
const msg = e => (/tb_parking_patch|schema cache|not set up yet|Could not find the function/i.test(e.message) ? 'Run SQL_107.sql in Supabase first.' : e.message);

/* ------------------------------ the parking in PRS ------------------------------ */
async function load() {
  const k = ++S.seq; S.busy = true; S.err = ''; S.rows = null; paint();
  const mode = S.q === 'last' ? 'last' : S.q === 'all' ? 'all' : 'range', all = [];
  try {
    for (let off = 0, n = 1; off < n; off += 3000) {
      const r = await API.call('tb_parking_patch', { p_mode: mode, p_from: mode === 'range' ? S.from : null, p_to: mode === 'range' ? S.to : null, p_import: mode === 'last' ? S.imp : null, p_limit: 3000, p_offset: off });
      if (k !== S.seq) return; n = Number(r.count) || 0; if (!off) { S.imports = r.imports || []; S.account = r.account || ''; }
      if (n > X().MAX) throw new Error(`These are ${n.toLocaleString('en-US')} parking trips. One file holds up to ${X().MAX.toLocaleString('en-US')}: choose a shorter period.`);
      all.push(...r.rows); if (!r.rows.length) break;
    }
    take(all);
  } catch (e) { if (k !== S.seq) return; S.err = msg(e); }
  S.busy = false; paint();
}

/* ------------------------------ the file ------------------------------ */
const vatOf = r => (S.vat ? r2(r.amount * 0.05) : 0);
function period() {
  const d = S.rows.map(r => r.date).sort(); return S.src === 'prs' && !['last', 'all'].includes(S.q) ? [S.from, S.to] : [d[0], d[d.length - 1]];
}
function download() {
  try {
    const [from, to] = period(), now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Dubai' }));
    const u = X().build({ rows: S.rows.map(r => Object.assign({}, r, { vat: vatOf(r) })), account: S.account, from, to, now });
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([u], { type: 'application/vnd.ms-excel' })); a.download = `ExportTrips Parking ${dmy(from)}${from === to ? '' : ' to ' + dmy(to)}.xls`;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    Toast.ok(`${one(S.rows.length, 'parking trip')} in the file`, 'Upload it in Caryaati, in the Salik section.');
  } catch (e) { Toast.err(e.message); }
}

/* ------------------------------ the page ------------------------------ */
function shell() {
  S.el.innerHTML = PCRAed.mark(`<div class="tb-wrap pp">
    <div class="tb-intro">${icon('download')}<div><b>Parking for the Salik section of Caryaati</b><small>Makes the same Excel file as the Trips Report of Salik (ExportTrips.xls), with parking trips only. Nothing in PRS is changed.</small></div></div>
    <div class="card pp-c"><div class="pp-seg" role="group" aria-label="Where the parking comes from"><button type="button" data-src="prs">${icon('grid')}From PRS</button><button type="button" data-src="file">${icon('upload')}From an Excel file</button></div>
      <div data-prs><div class="pp-q">${Q.map(([k, l]) => `<button type="button" data-q="${k}">${l}</button>`).join('')}
          <span class="pp-own"><input class="input input-sm" type="date" id="ppFrom" aria-label="First day"><i>to</i><input class="input input-sm" type="date" id="ppTo" aria-label="Last day"></span></div>
        <label class="pp-imp" id="ppImp" hidden><span>Import</span><select class="select input-sm" id="ppSel"></select></label></div>
      <label class="pp-drop" data-file hidden><input type="file" id="ppFile" accept=".xlsx,.xls,.xlsm" hidden>${icon('upload')}<span><b id="ppFn">Choose or drop the parking Excel</b><small>The list copied from the Salik website (Non-Toll Transactions). It is only read here, not stored in PRS.</small></span></label></div>
    <div id="ppOut"></div></div>`);
  S.el.onclick = e => {
    const b = e.target.closest('button'); if (!b || !S.el.contains(b)) return; const d = b.dataset;
    if (d.src && d.src !== S.src) { S.src = d.src; S.seq++; S.busy = false; S.rows = null; S.left = []; S.err = ''; S.file = ''; $('#ppFile', S.el).value = ''; if (d.src === 'prs') load(); else paint(); return; }
    if (d.q) { S.q = d.q; S.imp = null; const p = Q.find(x => x[0] === d.q)[2]; [S.from, S.to] = p ? p() : ['', '']; return load(); }
    if (b.id === 'ppDl') return download(); if (d.again != null) return S.src === 'prs' ? load() : $('#ppFile', S.el).click();
  };
  S.el.onchange = e => {
    const t = e.target;
    if (t.id === 'ppFrom' || t.id === 'ppTo') { const a = $('#ppFrom', S.el).value, z = $('#ppTo', S.el).value; if (!a && !z) return; S.q = 'own'; S.imp = null; S.from = a || z; S.to = z || a; if (S.from > S.to) { if (t.id === 'ppFrom') S.to = S.from; else S.from = S.to; } return load(); }
    if (t.id === 'ppSel') { S.imp = Number(t.value) || null; return load(); }
    if (t.id === 'ppVat') { S.vat = t.checked; try { localStorage.setItem('pp_vat', S.vat ? '1' : '0'); } catch (x) { /* */ } return paint(); }
    if (t.id === 'ppFile' && t.files[0]) { const f = t.files[0]; readFile(f).then(() => { t.value = ''; }); }
  };
  const drop = $('[data-file]', S.el); ['dragover', 'dragleave', 'drop'].forEach(k => drop.addEventListener(k, e => { e.preventDefault(); drop.classList.toggle('over', k === 'dragover'); if (k === 'drop' && e.dataTransfer.files[0]) readFile(e.dataTransfer.files[0]); }));
}
function paint() {
  const el = S.el; if (!el || !$('#ppOut', el)) return; const prs = S.src === 'prs';
  $$('[data-src]', el).forEach(b => { const on = b.dataset.src === S.src; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  $$('[data-q]', el).forEach(b => { const on = b.dataset.q === S.q; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  $('[data-prs]', el).hidden = !prs; $('[data-file]', el).hidden = prs; $('#ppFn', el).textContent = S.file || 'Choose or drop the parking Excel';
  const f = $('#ppFrom', el), t = $('#ppTo', el); if (f.value !== S.from) f.value = S.from; if (t.value !== S.to) t.value = S.to; $('.pp-own', el).classList.toggle('on', S.q === 'own');
  const im = $('#ppImp', el); im.hidden = S.q !== 'last' || !S.imports.length;
  if (!im.hidden) $('#ppSel', el).innerHTML = PCRAed.mark(S.imports.map((x, i) => `<option value="${x.id}" ${S.imp === x.id || (!S.imp && !i) ? 'selected' : ''}>${esc(when(x.at))}: ${one(x.n, 'new parking trip')}${i ? '' : ' (newest)'}</option>`).join(''));
  const out = $('#ppOut', el);
  if (S.busy) { out.innerHTML = PCRAed.mark(`<div class="card pp-c">${Skel ? Skel.table(6) : 'Loading…'}</div>`); return; }
  if (S.err) { out.innerHTML = PCRAed.mark(`<div class="card empty-state pp-c"><h3>That did not work</h3><p>${esc(S.err)}</p><button type="button" class="btn" data-again>${prs ? 'Try again' : 'Choose another file'}</button></div>`); return; }
  if (!S.rows) { out.innerHTML = ''; return; }
  if (!S.rows.length) { out.innerHTML = PCRAed.mark(`<div class="card empty-state pp-c"><h3>No parking trips</h3><p>${S.q === 'last' ? 'No parking was imported in PRS yet. Press Run in Salik Trips first.' : 'PRS has no parking in this period. Choose another one, or run the robot in Salik Trips.'}</p></div>`); return; }
  const R = S.rows, [a, z] = period(), sum = r2(R.reduce((n, r) => n + r.amount, 0)), vat = r2(R.reduce((n, r) => n + vatOf(r), 0)), noTag = R.filter(r => !/^\d+$/.test(r.tag)).length, noPl = R.filter(r => !r.number).length, shown = R.slice(0, 200);
  const warn = [noTag ? `${one(noTag, 'trip')} without a tag number` : '', noPl ? `${one(noPl, 'trip')} without a plate` : '', S.left.length ? `${one(S.left.length, 'trip')} left out (no date or transaction ID)` : '', S.account ? '' : 'no Salik account number known for the head of the report'].filter(Boolean);
  out.innerHTML = PCRAed.mark(`<div class="card pp-c"><div class="pp-sum"><div><b>${one(R.length, 'parking trip')}</b><small>${dmy(a)}${a === z ? '' : ' to ' + dmy(z)}, ${one(new Set(R.map(r => r.code + r.number)).size, 'car')}</small></div>
        <dl><div><dt>Amount</dt><dd>AED ${money(sum)}</dd></div><div><dt>VAT 5%</dt><dd>AED ${money(vat)}</dd></div><div><dt>Total</dt><dd>AED ${money(sum + vat)}</dd></div></dl>
        <button type="button" class="btn btn-primary" id="ppDl">${icon('download')}Download for Caryaati</button></div>
      <label class="pp-vat"><span class="switch"><input type="checkbox" id="ppVat" ${S.vat ? 'checked' : ''}><i></i></span><span><b>Fill in 5% VAT and the total like Salik does for toll trips</b><small>Off: VAT 0.00, and the total is the amount Salik deducted.</small></span></label>
      ${warn.length ? `<div class="notice amber pp-w">${icon('alert')}<span>${esc(warn.join(', '))}. Please check before the upload.</span></div>` : ''}
      <div class="pp-t"><table><thead><tr><th>Transaction ID</th><th>Trip date</th><th>Trip time</th><th>Post date</th><th>Toll gate</th><th>Direction</th><th>Tag number</th><th>Plate</th><th class="r">Amount</th><th class="r">VAT</th><th class="r">Total</th></tr></thead><tbody>
        ${shown.map(r => `<tr><td class="mono">${esc(r.id)}</td><td>${dmy(r.date)}</td><td>${t12(r.time)}</td><td>${dmy(r.post)}</td><td>${esc(r.gate)}</td><td>${esc(r.direction)}</td><td class="mono">${esc(r.tag) || '<em>missing</em>'}</td><td class="nowrap">${esc(`${r.code} ${r.number}`.trim()) || '<em>missing</em>'}</td><td class="r">AED ${money(r.amount)}</td><td class="r">AED ${money(vatOf(r))}</td><td class="r"><b>AED ${money(r.amount + vatOf(r))}</b></td></tr>`).join('')}</tbody></table></div>
      ${R.length > shown.length ? `<small class="muted">The newest ${shown.length} are shown. All ${R.length.toLocaleString('en-US')} are in the file.</small>` : ''}</div>`);
}
const t12 = s => { const h = +s.slice(0, 2); return `${p2(h % 12 || 12)}:${s.slice(3, 5)} ${h < 12 ? 'AM' : 'PM'}`; };
async function render(host, user) {
  host.innerHTML = '<div></div>'; const el = host.firstChild; S.el = el; S.user = user; try { S.vat = localStorage.getItem('pp_vat') !== '0'; } catch (e) { /* */ }
  if (!X()) await window.PCR.Libs.script(window.PCR.ROOT + 'tools/salik-xls.js' + V);
  shell(); if (S.src === 'file') paint(); else load();
}
window.PCRParkPatch = { render, _t: { parseBook, line, take, S } };
})();
