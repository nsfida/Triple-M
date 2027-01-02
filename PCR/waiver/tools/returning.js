/* =====================================================================
   PRS · Tools Box › Returning Customers Report  (tools/returning.js, v132)
   ---------------------------------------------------------------------
   Customers who said at the closing of a rental when they will rent again (Rentals → Close rental → "The customer will return").
   or were added by hand here (v133: found in the Customers Base, with their last rental from PRS or the Caryaati contracts).
   Contract, name, closing date, car, rental rate and the expected return date; whoever rented or reserved again since is marked "Back".
   Dates (v133): one button ‹ any period › for the expected return or the closing date, with quick periods, one day or from – to.
   Excel (payroll/sheets.js: a formatted sheet) and PDF (with the company logo) of exactly the rows on the screen.
   Database: ra_returning_list, ra_returning_save (SQL_095); ra_returning_find / _add / _manual_save (SQL_096).
   ===================================================================== */
(function () {
'use strict';
const { API, $, $$, icon, U, Toast, Modal, ROOT, Perms, DataTable, Libs, Exporter, Skel, DateQuick } = window.PCR;
const esc = U.esc, V = '?v=' + String(window.PCR.VERSION || '').replace(/^v/, '');
const S = { el: null, user: null, rows: null, f: 'open', T: null, d: { by: 'expected_on', from: '', to: '' }, one: false };
const money = n => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = s => (s ? `${String(s).slice(8, 10)}/${String(s).slice(5, 7)}/${String(s).slice(0, 4)}` : '—');
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date());
const days = d => Math.round((Date.parse(d) - Date.parse(today())) / 864e5);
const st = r => (r.back ? 'back' : days(r.expected_on) < 0 ? 'late' : days(r.expected_on) <= 7 ? 'soon' : 'later');
const F = [['open', 'Expected', r => !r.back], ['late', 'Date passed', r => st(r) === 'late'], ['back', 'Back with us', r => !!r.back], ['all', 'All', () => true]];
const stText = r => { const n = days(r.expected_on); return r.back ? `Back: ${r.back.no}` : n < 0 ? `${-n} day${n === -1 ? '' : 's'} ago` : n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `In ${n} days`; };
const basis = b => ({ day: 'day', week: 'week', month: 'month' }[b] || b || '');
const carOf = r => [r.car, r.plate].filter(Boolean).join(' · ');
const key = r => (r.mid ? 'm' + r.mid : 'a' + r.id), rateOf = r => (r.rate == null || r.rate === '' ? null : Number(r.rate));
const closedText = r => (r.still_open ? `Still rented${r.closed_on ? ', until ' + dmy(r.closed_on) : ''}` : dmy(r.closed_on));

/* ------------------------------ the period: ‹ [button] › ------------------------------ */
const add = DateQuick.add, m1 = d => d.slice(0, 8) + '01', mEnd = d => add(add(m1(d), '1m'), '-1d');
const P = () => { const t = today(), nm = add(m1(t), '1m'), pm = add(m1(t), '-1m'); return {
  any: ['Any date', '', ''], today: ['Today', t, t], tomorrow: ['Tomorrow', add(t, '1d'), add(t, '1d')], next7: ['Next 7 days', t, add(t, '6d')], a7: ['After 1 week', add(t, '7d'), ''], next30: ['Next 30 days', t, add(t, '29d')], a30: ['After 1 month', add(t, '1m'), ''], thism: ['This month', m1(t), mEnd(t)], nextm: ['Next month', nm, mEnd(nm)],
  yest: ['Yesterday', add(t, '-1d'), add(t, '-1d')], last7: ['Last 7 days', add(t, '-6d'), t], last30: ['Last 30 days', add(t, '-29d'), t], lastm: ['Previous month', pm, mEnd(pm)] }; };
const COMING = ['tomorrow', 'next7', 'a7', 'next30', 'a30', 'nextm'], EARLIER = ['yest', 'last7', 'last30', 'lastm'], NOW = ['today', 'thism'];
const presetOf = () => Object.keys(P()).find(k => { const p = P()[k]; return p[1] === S.d.from && p[2] === S.d.to; }) || '';
const inPeriod = r => { const { by, from, to } = S.d; if (!from && !to) return true; const v = by === 'closed_on' && r.still_open ? '' : String(r[by] || '').slice(0, 10); return !!v && (!from || v >= from) && (!to || v <= to); };
const short = d => { const k = d.slice(0, 4) === today().slice(0, 4); return k ? dmy(d).slice(0, 5) : dmy(d); };
function periodText() {
  const { from, to } = S.d, k = presetOf(); if (k) return P()[k][0]; if (from && from === to) return dmy(from);
  if (from && to && from === m1(from) && to === mEnd(from)) return new Date(from + 'T12:00:00Z').toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return from && to ? `${short(from)} – ${short(to)}` : from ? `From ${dmy(from)}` : `Until ${dmy(to)}`;
}
function step(n) {      // the same length earlier / later; a whole month moves to the next month; an open end moves by a week
  let { from, to } = S.d; if (!from && !to) return setPeriod(n > 0 ? add(today(), '1d') : add(today(), '-1d'), n > 0 ? add(today(), '1d') : add(today(), '-1d'));
  if (from && to && from === m1(from) && to === mEnd(from)) { from = add(from, n + 'm'); to = mEnd(from); }
  else { const len = from && to ? Math.round((Date.parse(to) - Date.parse(from)) / 864e5) + 1 : 7; if (from) from = add(from, n * len + 'd'); if (to) to = add(to, n * len + 'd'); }
  setPeriod(from, to);
}
function setPeriod(from, to, keepBoxes) { if (from && to && to < from) [from, to] = [to, from]; S.d.from = from; S.d.to = to; if (!keepBoxes) S.one = !!from && from === to; paintPeriod(keepBoxes); paint(); }
function periodHtml() {
  const q = k => `<button type="button" data-pq="${k}">${P()[k][0]}</button>`;
  return `<button type="button" class="rc-st" data-pstep="-1" title="Earlier" aria-label="Earlier period">${icon('chevron')}</button>
    <div class="dd" id="rcDd"><button type="button" class="btn btn-sm rc-pb" aria-haspopup="true">${icon('calendar')}<span id="rcPl"></span>${icon('chevron', 'chev')}</button>
      <div class="dd-menu rc-pm"><div class="rc-seg" role="group" aria-label="Which date"><button type="button" data-pby="expected_on">Expected return</button><button type="button" data-pby="closed_on">Rental closed</button></div>
        <div class="rc-now">${q('any')}${NOW.map(q).join('')}</div>
        <div class="rc-cols"><div><b>Coming</b>${COMING.map(q).join('')}</div><div><b>Earlier</b>${EARLIER.map(q).join('')}</div></div>
        <div class="rc-own"><div class="rc-seg sm" role="group" aria-label="Own dates"><button type="button" data-pone="1">One day</button><button type="button" data-pone="0">From – to</button></div>
          <div class="rc-boxes"><input class="input input-sm" type="date" id="rcFrom" aria-label="From"><i>–</i><input class="input input-sm" type="date" id="rcTo" aria-label="To"></div></div></div></div>
    <button type="button" class="rc-st next" data-pstep="1" title="Later" aria-label="Later period">${icon('chevron')}</button>`;
}
function paintPeriod(keepBoxes) {
  const box = $('#rcP', S.el), on = !!(S.d.from || S.d.to), k = presetOf(); box.classList.toggle('on', on);
  $('#rcPl', box).textContent = (on || S.d.by === 'closed_on' ? (S.d.by === 'closed_on' ? 'Closed: ' : 'Return: ') : '') + periodText();
  $$('[data-pby]', box).forEach(b => { const x = b.dataset.pby === S.d.by; b.classList.toggle('on', x); b.setAttribute('aria-pressed', x); }); $$('[data-pq]', box).forEach(b => b.classList.toggle('on', b.dataset.pq === k)); $$('[data-pone]', box).forEach(b => b.classList.toggle('on', (b.dataset.pone === '1') === S.one));
  $('.rc-boxes', box).classList.toggle('one', S.one); if (!keepBoxes) { $('#rcFrom', box).value = S.d.from; $('#rcTo', box).value = S.d.to; }
}
function boxesChanged() { const f = $('#rcFrom', S.el).value, t = S.one ? f : $('#rcTo', S.el).value; setPeriod(f, t, true); }

function render(el, user) {
  S.el = el; S.user = user; S.edit = Perms.can(user, 'tb.returning', 'edit') || Perms.can(user, 'ra.agreements', 'edit'); S.exp = Perms.can(user, 'tb.returning', 'export'); S.link = Perms.can(user, 'ra.agreements');
  el.innerHTML = PCRAed.mark(`<div class="rc-wrap"><div class="rc-top"><div class="rc-f" id="rcF" role="group" aria-label="Show"></div><div class="rc-p" id="rcP">${periodHtml()}</div></div><div id="rcT"><div class="card">${Skel.table(8)}</div></div></div>`);
  el.onclick = click; $('#rcP', el).addEventListener('change', e => { if (e.target.type === 'date') boxesChanged(); }); paintPeriod(); load();
}
async function load() {
  try { S.rows = await API.call('ra_returning_list') || []; }
  catch (e) { const m = /could not find|does not exist|schema cache/i.test(e.message || ''); $('#rcT', S.el).innerHTML = PCRAed.mark(`<div class="card empty-state"><h3>${m ? 'One database step is missing' : 'Could not load the report'}</h3><p>${m ? 'Run <b>migrations/SQL_095.sql</b> in Supabase, then open this page again.' : esc(e.message)}</p></div>`); return; }
  const box = $('#rcT', S.el); if (!box) return; box.innerHTML = '<div></div>';
  S.T = new DataTable(box.firstElementChild, { title: 'Returning customers', exportName: 'returning-customers', canExport: false, rowKey: key, pageSize: 25, psKey: 'rc_ps', sort: { key: 'exp', dir: 'asc' }, totals: false, emptyText: `No customer here. Turn on “The customer will return” when you close a rental${S.edit ? ', or press “Add customer”' : ''}. Check the period if one is chosen.`,
    toolbar: (S.edit ? `<button class="btn btn-sm btn-primary" data-r="add">${icon('user-plus')}Add customer</button>` : '') + (S.exp ? `<button class="btn btn-sm" data-r="xlsx">${icon('xls')}Excel</button><button class="btn btn-sm" data-r="pdf">${icon('pdf')}PDF</button>` : ''),
    columns: [{ key: 'no', label: 'Contract', get: r => r.agreement_no || '', html: r => `${!r.agreement_no ? '<span class="muted">No rental yet</span>' : S.link && r.id ? `<a href="${ROOT}rentals/#/agreements/id/${r.id}"><b class="mono">${esc(r.agreement_no)}</b></a>` : `<b class="mono">${esc(r.agreement_no)}</b>`}${r.src === 'caryaati' ? '<br><small class="muted">Caryaati</small>' : ''}` },
      { key: 'name', label: 'Customer', get: r => `${r.customer || ''} ${r.mobile || ''}`, sortGet: r => (r.customer || '').toLowerCase(), html: r => `<b>${esc(r.customer || '—')}</b>${r.mobile ? `<br><small class="muted">+${esc(String(r.mobile).replace(/^\+/, ''))}</small>` : ''}` },
      { key: 'closed', label: 'Rental closed', get: closedText, sortGet: r => r.closed_on || '', html: r => (r.still_open ? `<span class="chip t-blue">Still rented</span>${r.closed_on ? `<br><small class="muted nowrap">until ${dmy(r.closed_on)}</small>` : ''}` : `<span class="nowrap">${dmy(r.closed_on)}</span>`) },
      { key: 'car', label: 'Car', get: r => carOf(r), html: r => `${esc(r.car || '—')}${r.plate ? `<br><small class="mono muted">${esc(r.plate)}</small>` : ''}` },
      { key: 'rate', label: 'Rental rate', align: 'right', get: r => rateOf(r) || 0, html: r => (rateOf(r) == null ? '<span class="muted">—</span>' : `<span class="nowrap"><b class="mono">AED ${money(r.rate)}</b> <small class="muted">/ ${basis(r.rate_basis)}</small></span>`) },
      { key: 'exp', label: 'Expected return', get: r => `${dmy(r.expected_on)} ${stText(r)}`, sortGet: r => r.expected_on, html: r => { const k = st(r); return `<b class="nowrap">${dmy(r.expected_on)}</b><br>${r.back && !r.back.id ? `<span class="chip t-green">${esc(stText(r))}</span>` : r.back ? `<a class="chip t-green" href="${ROOT}rentals/#/${r.back.kind === 'agreement' ? `agreements/id/${r.back.id}` : `reservations/open/${r.back.id}`}">${esc(stText(r))}</a>` : `<span class="chip ${k === 'late' ? 't-rose' : k === 'soon' ? 't-amber' : 't-blue'}">${stText(r)}</span>`}`; } },
      { key: 'note', label: 'Note', get: r => r.note || '', html: r => `<span class="rc-note">${esc(r.note || '')}</span>` },
      ...(S.edit ? [{ key: 'act', label: '', sortable: false, html: r => `<span class="rc-act"><button class="icon-btn sm ghost" data-ed="${key(r)}" title="Change the date" aria-label="Change the date of ${esc(r.customer)}">${icon('edit')}</button><button class="icon-btn sm ghost" data-rm="${key(r)}" title="Take off the list" aria-label="Take ${esc(r.customer)} off the list">${icon('trash')}</button></span>` }] : [])] });
  paint();
}
function paint() {
  if (!S.rows || !S.T) return; const l = S.rows.filter(inPeriod);
  $('#rcF', S.el).innerHTML = PCRAed.mark(F.map(([k, t, ok]) => `<button type="button" data-rf="${k}" class="${S.f === k ? 'on' : ''}" aria-pressed="${S.f === k}">${t}<i>${l.filter(ok).length}</i></button>`).join(''));
  S.T.setRows(l.filter(F.find(x => x[0] === S.f)[2]));
}

/* ------------------------------ Excel and PDF: the rows on the screen, in their order ------------------------------ */
const COLS = [['No.', 5], ['Contract', 16], ['Customer', 32], ['Mobile', 17], ['Rental closed', 14], ['Car', 30], ['Plate', 12], ['Rate (AED)', 12], ['Per', 9], ['Expected return', 16], ['Status', 24], ['Note', 34]];
const fileName = () => `Returning Customers ${today()}`;
const spell = () => { const { by, from, to } = S.d; return !from && !to ? '' : ` | ${by === 'closed_on' ? 'closed' : 'expected return'} ${from && from === to ? dmy(from) : from && to ? `${dmy(from)} to ${dmy(to)}` : from ? `from ${dmy(from)}` : `until ${dmy(to)}`}`; };
const scope = l => `${F.find(x => x[0] === S.f)[1]}${spell()} | ${l.length} customer${l.length === 1 ? '' : 's'}${S.T.q ? ` | search: ${S.T.q}` : ''}`;
async function excel(l) {
  if (!window.PCRSheets) await Libs.script(ROOT + 'payroll/sheets.js' + V);
  const serial = d => Math.round(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 864e5) + 25569, line = 'D5DCE6', T = 'thin', bd = [T, T, T, T], n = COLS.length, blank = s => Array.from({ length: n }, () => ({ s }));
  const c = (v, o = {}, i = 0) => ({ v: v == null ? '' : v, s: { sz: 10, va: 'center', bd, line, fill: i % 2 ? 'F6F8FB' : null, ...o } }), D = 'dd/mm/yyyy';
  const first = (v, s, h) => ({ h, cells: blank(s).map((x, i) => (i ? x : { v, s })) });
  const rows = [first('Premium Car Rentals', { b: 1, sz: 11, color: 'D3121B', va: 'center' }, 18), first('Returning Customers Report', { b: 1, sz: 16, color: '0F172A', va: 'center' }, 26),
    first(`${scope(l).replace(/ \| /g, ' · ')} · made ${dmy(today())}${S.user ? ' by ' + S.user.username : ''}`, { sz: 9, color: '64748B', va: 'center' }, 16), { h: 8, cells: [] },
    { h: 24, cells: COLS.map(([t]) => ({ v: t, s: { b: 1, sz: 10, color: 'FFFFFF', fill: '1F2937', va: 'center', h: ['No.', 'Per', 'Rental closed', 'Expected return'].includes(t) ? 'center' : t === 'Rate (AED)' ? 'right' : 'left', bd, line: '1F2937', wrap: 1 } })) },
    ...l.map((r, i) => ({ h: Math.max(20, 7 + 13.5 * Math.max(Math.ceil((r.note || '').length / 32), Math.ceil((r.customer || '').length / 30), Math.ceil((r.car || '').length / 28))), cells: [c(i + 1, { h: 'center', color: '64748B' }, i), c(r.agreement_no ? (r.src === 'caryaati' ? 'Caryaati ' : '') + r.agreement_no : 'No rental yet', { b: 1 }, i), c(r.customer, { wrap: 1 }, i), c(r.mobile ? '+' + String(r.mobile).replace(/^\+/, '') : '', {}, i),
      c(r.still_open ? 'Still rented' : r.closed_on ? serial(r.closed_on) : '', { nf: D, h: 'center' }, i), c(r.car, { wrap: 1 }, i), c(r.plate, {}, i), c(rateOf(r), { nf: '#,##0.00', h: 'right' }, i), c(rateOf(r) == null ? '' : basis(r.rate_basis), { h: 'center' }, i), c(serial(r.expected_on), { nf: D, h: 'center', b: 1 }, i),
      c(stText(r), { color: { back: '15803D', late: 'BE123C', soon: 'B45309', later: '1D4ED8' }[st(r)] }, i), c(r.note, { wrap: 1, color: '475569' }, i)] }))];
  const last = String.fromCharCode(64 + n), bytes = window.PCRSheets.xlsx({ name: 'Returning customers', cols: COLS.map(x => x[1]), rows, freeze: [0, 5], grid: false, margin: 0.4, fitH: 0, area: `A1:${last}${rows.length}`, repeat: [5, 5], filter: `A5:${last}${rows.length}`, merge: [1, 2, 3].map(k => `A${k}:${last}${k}`) });
  Exporter.download(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fileName() + '.xlsx');
}
async function pdf(l) {
  await Libs.load('pdf'); const doc = Exporter.pdfDoc('landscape'); if (!doc) return;
  const a = Exporter.ascii, meta = Exporter.meta; Exporter.meta = () => Object.assign({}, meta(), { brand: '' }); let y; try { y = Exporter.pdfHeader(doc, 'Returning Customers Report', scope(l)); } finally { Exporter.meta = meta; }
  const tone = { back: [21, 128, 61], late: [190, 18, 60], soon: [180, 83, 9], later: [29, 78, 216] };
  doc.autoTable({ startY: y, theme: 'grid', head: [['#', 'Contract', 'Customer', 'Rental closed', 'Car', 'Rental rate (AED)', 'Expected return', 'Note']],
    body: l.map((r, i) => [i + 1, a(r.agreement_no ? (r.src === 'caryaati' ? 'Caryaati\n' : '') + r.agreement_no : 'No rental yet'), a(r.customer || '-') + (r.mobile ? `\n+${a(String(r.mobile).replace(/^\+/, ''))}` : ''), r.still_open ? `Still rented${r.closed_on ? `\nuntil ${dmy(r.closed_on)}` : ''}` : r.closed_on ? dmy(r.closed_on) : '-', a(r.car || '-') + (r.plate ? `\n${a(r.plate)}` : ''), rateOf(r) == null ? '-' : `${money(r.rate)}\nper ${basis(r.rate_basis)}`, `${dmy(r.expected_on)}\n${a(stText(r))}`, a(r.note || '')]),
    styles: { fontSize: 8.5, cellPadding: { top: 4.5, bottom: 4.5, left: 5, right: 5 }, lineColor: [222, 228, 237], lineWidth: .5, textColor: [30, 41, 59], valign: 'middle', overflow: 'linebreak' }, headStyles: { fillColor: [31, 41, 55], textColor: 255, fontStyle: 'bold', fontSize: 8.5 }, alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: { 0: { cellWidth: 26, halign: 'center', textColor: [100, 116, 139] }, 1: { cellWidth: 72, fontStyle: 'bold' }, 2: { cellWidth: 160 }, 3: { cellWidth: 72, halign: 'center' }, 4: { cellWidth: 140 }, 5: { cellWidth: 82, halign: 'right' }, 6: { cellWidth: 98, halign: 'center', fontStyle: 'bold' } },
    didParseCell: d => { if (d.section === 'head' && [0, 3, 6].includes(d.column.index)) d.cell.styles.halign = 'center'; if (d.section === 'head' && d.column.index === 5) d.cell.styles.halign = 'right'; if (d.section === 'body' && d.column.index === 6) d.cell.styles.textColor = tone[st(l[d.row.index])]; },
    margin: { left: 30, right: 30, bottom: 36 }, rowPageBreak: 'avoid' });
  Exporter.pdfFooter(doc); doc.save(fileName() + '.pdf');
}

/* ------------------------------ add a customer by hand (side panel) ------------------------------ */
const Add = {
  c: null, l: [], seq: 0,
  open() {
    let sc = $('#rcScrim'), dr = $('#rcSide');
    if (!dr) {
      sc = document.createElement('div'); sc.id = 'rcScrim'; sc.className = 'scrim'; sc.hidden = true; dr = document.createElement('aside'); dr.id = 'rcSide'; dr.className = 'drawer rc-side';
      dr.setAttribute('role', 'dialog'); dr.setAttribute('aria-modal', 'true'); dr.setAttribute('aria-label', 'Add a returning customer'); document.body.append(sc, dr);
      sc.onmousedown = () => Add.leave(); document.addEventListener('keydown', e => { if (e.key === 'Escape' && dr.classList.contains('open') && $('#modalWrap').hidden) { e.preventDefault(); Add.leave(); } });
      dr.addEventListener('click', e => Add.click(e)); let t = 0;
      dr.addEventListener('input', e => { if (e.target.id === 'rcQ') { clearTimeout(t); t = setTimeout(() => Add.search(e.target.value), 260); } });
      dr.addEventListener('keydown', e => { if (e.target.id === 'rcQ' && (e.key === 'ArrowDown' || e.key === 'Enter')) { const b = $('.rc-hit', dr); if (b) { e.preventDefault(); if (e.key === 'Enter') b.click(); else b.focus(); } }
        else if (e.target.classList.contains('rc-hit') && /^Arrow(Up|Down)$/.test(e.key)) { e.preventDefault(); const n = e.key === 'ArrowDown' ? e.target.nextElementSibling : e.target.previousElementSibling || $('#rcQ'); if (n) n.focus(); } });
    }
    Add.c = null; Add.back = document.activeElement;
    dr.innerHTML = PCRAed.mark(`<div class="dr-head"><button class="icon-btn ghost close" data-a="close" title="Close" aria-label="Close">${icon('x')}</button><div class="dr-id"><span class="avatar">${icon('user-plus')}</span><div style="min-width:0"><h2>Add a returning customer</h2><p>From the Customers Base, with the last rental</p></div></div></div>
      <div class="dr-body" id="rcB"></div><div class="nr-dfoot"><span class="spacer"></span><button class="btn" type="button" data-a="close">Cancel</button><button class="btn btn-primary" type="button" data-a="save" disabled>${icon('check')}<span>Add to the list</span></button></div>`);
    Add.pick(null); sc.hidden = false; requestAnimationFrame(() => { dr.classList.add('open'); setTimeout(() => { const q = $('#rcQ'); if (q) q.focus(); }, 60); });
  },
  async leave() { const on = $('#rcOn2'); if (Add.c && on && on.value && !(await Modal.confirm('Close without adding?', `${esc(Add.c.name)} is not on the list yet.`, 'Close', true))) return; Add.close(); },
  close() { Add.c = null; Add.seq++; $('#rcSide').classList.remove('open'); $('#rcScrim').hidden = true; if (Add.back && Add.back.isConnected) Add.back.focus(); },
  last: l => (l ? `${l.src === 'caryaati' ? 'Caryaati ' : ''}${l.contract_no} · ${l.open ? 'still rented' : 'closed ' + dmy(l.closed_on)}${l.car ? ' · ' + l.car : ''}` : 'No rental yet'),
  async search(v) {
    const q = v.trim(), box = $('#rcHits'), my = ++Add.seq; if (!box) return; if (q.length < 2) { box.innerHTML = '<p class="muted small rc-tip">Type at least two letters of the name, or a mobile number.</p>'; return; }
    if (!box.querySelector('.rc-hit')) box.innerHTML = Skel.lines([34, 34, 34]);
    try { const l = await API.call('ra_returning_find', { p_q: q }); if (my !== Add.seq || !box.isConnected) return; Add.l = l;
      box.innerHTML = PCRAed.mark(l.map((c, i) => `<button type="button" class="rc-hit" data-pick="${i}"><span><b>${esc(c.name)}</b><small>${esc([c.mobile ? '+' + String(c.mobile).replace(/^\+/, '') : '', c.email].filter(Boolean).join(' · ') || 'No contact details')}</small></span><span class="rc-hl"><small>${esc(Add.last(c.last))}</small>${c.waiting ? `<em class="chip t-amber">On the list: ${dmy(c.waiting.on)}</em>` : ''}</span></button>`).join('')
        + (l.length >= 25 ? '<p class="muted small rc-tip">More customers match. Type more of the name.</p>' : '') || '<p class="muted small rc-tip">Nobody found in the Customers Base. Check the spelling, or search by the mobile number.</p>'); }
    catch (e) { if (my === Add.seq && box.isConnected) box.innerHTML = PCRAed.mark(`<p class="small rc-tip nr-bad">${/could not find|does not exist|schema cache/i.test(e.message) ? 'Run migrations/SQL_096.sql in Supabase first.' : esc(e.message)}</p>`); }
  },
  pick(c) {
    Add.c = c; const b = $('#rcB'), sv = $('[data-a="save"]', $('#rcSide')); sv.disabled = !c; sv.querySelector('span').textContent = c && c.waiting ? 'Save the new date' : 'Add to the list';
    if (!c) { b.innerHTML = PCRAed.mark(`<div class="card rc-card"><label class="field"><span>Customer</span><span class="rc-q">${icon('search')}<input class="input" type="search" id="rcQ" autocomplete="off" placeholder="Name, mobile or e-mail"></span></label><div id="rcHits" class="rc-hits"></div></div>`); Add.search(''); return; }
    const l = c.last, min = add(today(), '1d'), kv = (t, v) => `<div><small>${t}</small><b>${v}</b></div>`;
    b.innerHTML = PCRAed.mark(`<div class="card rc-card"><div class="rc-who"><span><b>${esc(c.name)}</b><small>${esc([c.mobile ? '+' + String(c.mobile).replace(/^\+/, '') : '', c.email].filter(Boolean).join(' · '))}</small></span><button type="button" class="btn btn-sm" data-a="other">${icon('search')}Other customer</button></div>
        ${l ? `<div class="rc-kv">${kv(l.src === 'caryaati' ? 'Last contract (Caryaati)' : 'Last contract', `<span class="mono">${esc(l.contract_no)}</span>`)}${kv(l.open ? 'Still rented, until' : 'Closed', dmy(l.open ? l.until : l.closed_on))}${kv('Car', esc(l.car || '—') + (l.plate ? ` <small class="mono">${esc(l.plate)}</small>` : ''))}${l.rate != null ? kv('Rental rate', `${PCRAed.amt(money(l.rate))} <small>/ ${basis(l.rate_basis)}</small>`) : ''}</div>` : '<p class="muted small" style="margin:0">This customer has no rental in PRS or in the Caryaati contracts yet.</p>'}
        ${c.waiting ? `<div class="notice amber">${icon('info')}<span>Already on the list for <b>${dmy(c.waiting.on)}</b>. Saving changes that entry.</span></div>` : ''}</div>
      <div class="card rc-card"><div class="field"><span>Expected return date *</span>${DateQuick.html(`<input class="input" type="date" id="rcOn2" aria-label="Expected return date" min="${min}" value="${c.waiting && c.waiting.on >= min ? c.waiting.on : ''}">`)}</div>
        ${l && l.rate == null ? `<div class="rc-rate"><label class="field"><span>Rental rate (${PCRAed.SYM}) <small>not known, optional</small></span><input class="input mono" type="number" min="0" step="0.01" id="rcRate" inputmode="decimal"></label><label class="field"><span>Per</span><select class="select" id="rcBasis"><option value="day">Day</option><option value="week">Week</option><option value="month">Month</option></select></label></div>` : ''}
        <label class="field"><span>Note</span><input class="input" id="rcNote2" maxlength="300" value="${esc(c.waiting ? c.waiting.note : '')}" placeholder="Optional, e.g. wants the same car"></label></div>`);
    $('#rcOn2').focus();
  },
  async click(e) {
    const h = e.target.closest('[data-pick]'); if (h) return Add.pick(Add.l[+h.dataset.pick]);
    const b = e.target.closest('[data-a]'); if (!b) return; if (b.dataset.a === 'close') return Add.leave();
    if (b.dataset.a === 'other') { Add.pick(null); $('#rcQ').focus(); return; }
    if (b.dataset.a !== 'save' || !Add.c) return; const on = $('#rcOn2').value, c = Add.c, rate = $('#rcRate');
    if (!on || on <= today()) { $('#rcOn2').focus(); return Toast.err(on ? 'The expected return date must be in the future.' : 'Enter the expected return date.'); }
    b.disabled = true;
    try { const r = await API.call('ra_returning_add', { p_data: { customer_id: c.id, expected_on: on, note: $('#rcNote2').value.trim(), rate: rate && rate.value !== '' ? Number(rate.value) : null, rate_basis: rate ? $('#rcBasis').value : null } });
      Add.close(); S.f = 'open'; S.d.from = S.d.to = ''; S.one = false; paintPeriod(); Toast.ok(r.changed ? 'Date changed' : `${c.name} added`, `Expected back on ${dmy(on)}`); await load(); }
    catch (err) { b.disabled = false; Toast.err('Not saved', err.message); }
  }
};

const save = (r, on, note) => (r.mid ? API.call('ra_returning_manual_save', { p_id: r.mid, p_on: on, p_note: note }) : API.call('ra_returning_save', { p_id: r.id, p_on: on, p_note: note }));
async function click(e) {
  const g = s => e.target.closest(s), f = g('[data-rf]'); if (f) { S.f = f.dataset.rf; return paint(); }
  if (g('.rc-pb')) return $('#rcDd', S.el).classList.toggle('open');
  const ps = g('[data-pstep]'); if (ps) return step(+ps.dataset.pstep);
  const by = g('[data-pby]'); if (by) { S.d.by = by.dataset.pby; paintPeriod(true); return paint(); }
  const pq = g('[data-pq]'); if (pq) { const p = P()[pq.dataset.pq]; $('#rcDd', S.el).classList.remove('open'); return setPeriod(p[1], p[2]); }
  const po = g('[data-pone]'); if (po) { S.one = po.dataset.pone === '1'; if (S.one && S.d.from) setPeriod(S.d.from, S.d.from); else paintPeriod(true); $('#rcFrom', S.el).focus(); return; }
  const x = g('[data-r]'); if (x && x.dataset.r === 'add') return Add.open();
  if (x) { const l = (S.T.view || []).slice(); if (!l.length) return Toast.warn('There is nothing to download here.'); x.disabled = true;
    try { await (x.dataset.r === 'pdf' ? pdf : excel)(l); Toast.ok(`${x.dataset.r === 'pdf' ? 'PDF' : 'Excel'} downloaded`, `${l.length} customer${l.length === 1 ? '' : 's'}`); } catch (err) { Toast.err('The file could not be made', err.message); } finally { x.disabled = false; } return; }
  const ed = g('[data-ed]'), rm = g('[data-rm]'), r = (ed || rm) && S.rows.find(q => key(q) === (ed ? ed.dataset.ed : rm.dataset.rm)); if (!r) return;
  if (rm) { if (!(await Modal.confirm(`Take ${esc(r.customer || r.agreement_no)} off the list?`, `The expected return on ${dmy(r.expected_on)} is removed from the report. ${r.agreement_no ? `The rental ${esc(r.agreement_no)} does not change.` : ''}`, 'Take off the list', true))) return;
    try { await save(r, null, ''); S.rows = S.rows.filter(q => q !== r); paint(); Toast.ok('Taken off the list'); } catch (err) { Toast.err(err.message); } return; }
  Modal.open({ title: 'Expected return', sub: [r.customer, r.agreement_no].filter(Boolean).map(esc).join(' · '), size: 'narrow', body: `<div class="field"><span>Expected return date</span>${DateQuick.html(`<input class="input" type="date" id="rcOn" aria-label="Expected return date" min="${add(today(), '1d')}" value="${r.expected_on}">`)}</div><label class="field" style="margin-top:10px"><span>Note</span><input class="input" id="rcNote" maxlength="300" value="${esc(r.note || '')}"></label>`,
    foot: '<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="rcOk">Save</button>',
    onOpen: m => { $('#rcOk', m).onclick = async () => { const on = $('#rcOn', m).value; if (!on) return Toast.err('Enter the expected return date.');
      try { await save(r, on, $('#rcNote', m).value.trim()); Modal.close(); Toast.ok('Saved', `Expected back on ${dmy(on)}`); load(); } catch (err) { Toast.err(err.message); } }; } });
}
window.PCRReturning = { render };
})();
