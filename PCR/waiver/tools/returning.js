/* =====================================================================
   PRS · Tools Box › Returning Customers Report  (tools/returning.js, v132)
   ---------------------------------------------------------------------
   Customers who said at the closing of a rental when they will rent again (Rentals → Close rental → "The customer will return").
   Contract, name, closing date, car, rental rate and the expected return date; whoever rented or reserved again since is marked "Back".
   Excel (payroll/sheets.js: a formatted sheet) and PDF (with the company logo) of exactly the rows on the screen.
   Database: ra_returning_list, ra_returning_save (SQL_095).
   ===================================================================== */
(function () {
'use strict';
const { API, $, $$, icon, U, Toast, Modal, ROOT, Perms, DataTable, Libs, Exporter, Skel } = window.PCR;
const esc = U.esc, V = '?v=' + String(window.PCR.VERSION || '').replace(/^v/, '');
const S = { el: null, user: null, rows: null, f: 'open', T: null };
const money = n => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = s => (s ? `${String(s).slice(8, 10)}/${String(s).slice(5, 7)}/${String(s).slice(0, 4)}` : '—');
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date());
const days = d => Math.round((Date.parse(d) - Date.parse(today())) / 864e5);
const st = r => (r.back ? 'back' : days(r.expected_on) < 0 ? 'late' : days(r.expected_on) <= 7 ? 'soon' : 'later');
const F = [['open', 'Expected', r => !r.back], ['soon', 'Next 7 days', r => st(r) === 'soon'], ['late', 'Date passed', r => st(r) === 'late'], ['back', 'Back with us', r => !!r.back], ['all', 'All', () => true]];
const stText = r => { const n = days(r.expected_on); return r.back ? `Back: ${r.back.no}` : n < 0 ? `${-n} day${n === -1 ? '' : 's'} ago` : n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `In ${n} days`; };
const basis = b => ({ day: 'day', week: 'week', month: 'month' }[b] || b || '');
const carOf = r => [r.car, r.plate].filter(Boolean).join(' · ');

function render(el, user) {
  S.el = el; S.user = user; S.edit = Perms.can(user, 'tb.returning', 'edit') || Perms.can(user, 'ra.agreements', 'edit'); S.exp = Perms.can(user, 'tb.returning', 'export'); S.link = Perms.can(user, 'ra.agreements');
  el.innerHTML = `<div class="rc-wrap"><div class="rc-f" id="rcF" role="group" aria-label="Show"></div><div id="rcT"><div class="card">${Skel.table(8)}</div></div></div>`;
  el.onclick = click; load();
}
async function load() {
  try { S.rows = await API.call('ra_returning_list') || []; }
  catch (e) { const m = /could not find|does not exist|schema cache/i.test(e.message || ''); $('#rcT', S.el).innerHTML = `<div class="card empty-state"><h3>${m ? 'One database step is missing' : 'Could not load the report'}</h3><p>${m ? 'Run <b>migrations/SQL_095.sql</b> in Supabase, then open this page again.' : esc(e.message)}</p></div>`; return; }
  const box = $('#rcT', S.el); if (!box) return; box.innerHTML = '<div></div>';
  S.T = new DataTable(box.firstElementChild, { title: 'Returning customers', exportName: 'returning-customers', canExport: false, rowKey: r => r.id, pageSize: 25, psKey: 'rc_ps', sort: { key: 'exp', dir: 'asc' }, totals: false, emptyText: 'No customer here. Turn on “The customer will return” when you close a rental and enter the expected date.',
    toolbar: S.exp ? `<button class="btn btn-sm" data-r="xlsx">${icon('xls')}Excel</button><button class="btn btn-sm" data-r="pdf">${icon('pdf')}PDF</button>` : '',
    columns: [{ key: 'no', label: 'Contract', get: r => r.agreement_no, html: r => (S.link ? `<a href="${ROOT}rentals/#/agreements/id/${r.id}"><b class="mono">${esc(r.agreement_no)}</b></a>` : `<b class="mono">${esc(r.agreement_no)}</b>`) },
      { key: 'name', label: 'Customer', get: r => `${r.customer || ''} ${r.mobile || ''}`, sortGet: r => (r.customer || '').toLowerCase(), html: r => `<b>${esc(r.customer || '—')}</b>${r.mobile ? `<br><small class="muted">+${esc(String(r.mobile).replace(/^\+/, ''))}</small>` : ''}` },
      { key: 'closed', label: 'Rental closed', get: r => dmy(r.closed_on), sortGet: r => r.closed_on || '', html: r => `<span class="nowrap">${dmy(r.closed_on)}</span>` },
      { key: 'car', label: 'Car', get: r => carOf(r), html: r => `${esc(r.car || '—')}${r.plate ? `<br><small class="mono muted">${esc(r.plate)}</small>` : ''}` },
      { key: 'rate', label: 'Rental rate', align: 'right', get: r => Number(r.rate), html: r => `<span class="nowrap"><b class="mono">${money(r.rate)}</b> <small class="muted">/ ${basis(r.rate_basis)}</small></span>` },
      { key: 'exp', label: 'Expected return', get: r => `${dmy(r.expected_on)} ${stText(r)}`, sortGet: r => r.expected_on, html: r => { const k = st(r); return `<b class="nowrap">${dmy(r.expected_on)}</b><br>${r.back ? `<a class="chip t-green" href="${ROOT}rentals/#/${r.back.kind === 'agreement' ? `agreements/id/${r.back.id}` : `reservations/open/${r.back.id}`}">${esc(stText(r))}</a>` : `<span class="chip ${k === 'late' ? 't-rose' : k === 'soon' ? 't-amber' : 't-blue'}">${stText(r)}</span>`}`; } },
      { key: 'note', label: 'Note', get: r => r.note || '', html: r => `<span class="rc-note">${esc(r.note || '')}</span>` },
      ...(S.edit ? [{ key: 'act', label: '', sortable: false, html: r => `<span class="rc-act"><button class="icon-btn sm ghost" data-ed="${r.id}" title="Change the date" aria-label="Change the date of ${esc(r.agreement_no)}">${icon('edit')}</button><button class="icon-btn sm ghost" data-rm="${r.id}" title="Take off the list" aria-label="Take ${esc(r.agreement_no)} off the list">${icon('trash')}</button></span>` }] : [])] });
  paint();
}
function paint() {
  $('#rcF', S.el).innerHTML = F.map(([k, l, t]) => `<button type="button" data-rf="${k}" class="${S.f === k ? 'on' : ''}" aria-pressed="${S.f === k}">${l}<i>${S.rows.filter(t).length}</i></button>`).join('');
  S.T.setRows(S.rows.filter(F.find(x => x[0] === S.f)[2]));
}

/* ------------------------------ Excel and PDF: the rows on the screen, in their order ------------------------------ */
const COLS = [['No.', 5], ['Contract', 14], ['Customer', 32], ['Mobile', 17], ['Rental closed', 14], ['Car', 30], ['Plate', 12], ['Rate (AED)', 12], ['Per', 9], ['Expected return', 16], ['Status', 24], ['Note', 34]];
const fileName = () => `Returning Customers ${today()}`;
const scope = l => `${F.find(x => x[0] === S.f)[1]} | ${l.length} customer${l.length === 1 ? '' : 's'}${S.T.q ? ` | search: ${S.T.q}` : ''}`;
async function excel(l) {
  if (!window.PCRSheets) await Libs.script(ROOT + 'payroll/sheets.js' + V);
  const serial = d => Math.round(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 864e5) + 25569, line = 'D5DCE6', T = 'thin', bd = [T, T, T, T], n = COLS.length, blank = s => Array.from({ length: n }, () => ({ s }));
  const c = (v, o = {}, i = 0) => ({ v: v == null ? '' : v, s: { sz: 10, va: 'center', bd, line, fill: i % 2 ? 'F6F8FB' : null, ...o } }), D = 'dd/mm/yyyy';
  const first = (v, s, h) => ({ h, cells: blank(s).map((x, i) => (i ? x : { v, s })) });
  const rows = [first('Premium Car Rentals', { b: 1, sz: 11, color: 'D3121B', va: 'center' }, 18), first('Returning Customers Report', { b: 1, sz: 16, color: '0F172A', va: 'center' }, 26),
    first(`${scope(l).replace(/ \| /g, ' · ')} · made ${dmy(today())}${S.user ? ' by ' + S.user.username : ''}`, { sz: 9, color: '64748B', va: 'center' }, 16), { h: 8, cells: [] },
    { h: 24, cells: COLS.map(([t]) => ({ v: t, s: { b: 1, sz: 10, color: 'FFFFFF', fill: '1F2937', va: 'center', h: ['No.', 'Per', 'Rental closed', 'Expected return'].includes(t) ? 'center' : t === 'Rate (AED)' ? 'right' : 'left', bd, line: '1F2937', wrap: 1 } })) },
    ...l.map((r, i) => ({ h: Math.max(20, 7 + 13.5 * Math.max(Math.ceil((r.note || '').length / 32), Math.ceil((r.customer || '').length / 30), Math.ceil((r.car || '').length / 28))), cells: [c(i + 1, { h: 'center', color: '64748B' }, i), c(r.agreement_no, { b: 1 }, i), c(r.customer, { wrap: 1 }, i), c(r.mobile ? '+' + String(r.mobile).replace(/^\+/, '') : '', {}, i),
      c(r.closed_on ? serial(r.closed_on) : '', { nf: D, h: 'center' }, i), c(r.car, { wrap: 1 }, i), c(r.plate, {}, i), c(Number(r.rate), { nf: '#,##0.00', h: 'right' }, i), c(basis(r.rate_basis), { h: 'center' }, i), c(serial(r.expected_on), { nf: D, h: 'center', b: 1 }, i),
      c(stText(r), { color: { back: '15803D', late: 'BE123C', soon: 'B45309', later: '1D4ED8' }[st(r)] }, i), c(r.note, { wrap: 1, color: '475569' }, i)] }))];
  const last = String.fromCharCode(64 + n), bytes = window.PCRSheets.xlsx({ name: 'Returning customers', cols: COLS.map(x => x[1]), rows, freeze: [0, 5], grid: false, margin: 0.4, fitH: 0, area: `A1:${last}${rows.length}`, repeat: [5, 5], filter: `A5:${last}${rows.length}`, merge: [1, 2, 3].map(k => `A${k}:${last}${k}`) });
  Exporter.download(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fileName() + '.xlsx');
}
async function pdf(l) {
  await Libs.load('pdf'); const doc = Exporter.pdfDoc('landscape'); if (!doc) return;
  const a = Exporter.ascii, meta = Exporter.meta; Exporter.meta = () => Object.assign({}, meta(), { brand: '' }); let y; try { y = Exporter.pdfHeader(doc, 'Returning Customers Report', scope(l)); } finally { Exporter.meta = meta; }
  const tone = { back: [21, 128, 61], late: [190, 18, 60], soon: [180, 83, 9], later: [29, 78, 216] };
  doc.autoTable({ startY: y, theme: 'grid', head: [['#', 'Contract', 'Customer', 'Rental closed', 'Car', 'Rental rate (AED)', 'Expected return', 'Note']],
    body: l.map((r, i) => [i + 1, a(r.agreement_no), a(r.customer || '-') + (r.mobile ? `\n+${a(String(r.mobile).replace(/^\+/, ''))}` : ''), dmy(r.closed_on), a(r.car || '-') + (r.plate ? `\n${a(r.plate)}` : ''), `${money(r.rate)}\nper ${basis(r.rate_basis)}`, `${dmy(r.expected_on)}\n${a(stText(r))}`, a(r.note || '')]),
    styles: { fontSize: 8.5, cellPadding: { top: 4.5, bottom: 4.5, left: 5, right: 5 }, lineColor: [222, 228, 237], lineWidth: .5, textColor: [30, 41, 59], valign: 'middle', overflow: 'linebreak' }, headStyles: { fillColor: [31, 41, 55], textColor: 255, fontStyle: 'bold', fontSize: 8.5 }, alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: { 0: { cellWidth: 26, halign: 'center', textColor: [100, 116, 139] }, 1: { cellWidth: 72, fontStyle: 'bold' }, 2: { cellWidth: 160 }, 3: { cellWidth: 72, halign: 'center' }, 4: { cellWidth: 140 }, 5: { cellWidth: 82, halign: 'right' }, 6: { cellWidth: 98, halign: 'center', fontStyle: 'bold' } },
    didParseCell: d => { if (d.section === 'head' && [0, 3, 6].includes(d.column.index)) d.cell.styles.halign = 'center'; if (d.section === 'head' && d.column.index === 5) d.cell.styles.halign = 'right'; if (d.section === 'body' && d.column.index === 6) d.cell.styles.textColor = tone[st(l[d.row.index])]; },
    margin: { left: 30, right: 30, bottom: 36 }, rowPageBreak: 'avoid' });
  Exporter.pdfFooter(doc); doc.save(fileName() + '.pdf');
}

async function click(e) {
  const f = e.target.closest('[data-rf]'); if (f) { S.f = f.dataset.rf; return paint(); }
  const x = e.target.closest('[data-r]');
  if (x) { const l = (S.T.view || []).slice(); if (!l.length) return Toast.warn('There is nothing to download here.'); x.disabled = true;
    try { await (x.dataset.r === 'pdf' ? pdf : excel)(l); Toast.ok(`${x.dataset.r === 'pdf' ? 'PDF' : 'Excel'} downloaded`, `${l.length} customer${l.length === 1 ? '' : 's'}`); } catch (err) { Toast.err('The file could not be made', err.message); } finally { x.disabled = false; } return; }
  const ed = e.target.closest('[data-ed]'), rm = e.target.closest('[data-rm]'), r = (ed || rm) && S.rows.find(q => String(q.id) === (ed ? ed.dataset.ed : rm.dataset.rm)); if (!r) return;
  if (rm) { if (!(await Modal.confirm(`Take ${esc(r.customer || r.agreement_no)} off the list?`, `The expected return on ${dmy(r.expected_on)} is removed from the report. The rental ${esc(r.agreement_no)} does not change.`, 'Take off the list', true))) return;
    try { await API.call('ra_returning_save', { p_id: r.id, p_on: null, p_note: '' }); S.rows = S.rows.filter(q => q !== r); paint(); Toast.ok('Taken off the list'); } catch (err) { Toast.err(err.message); } return; }
  const t = new Date(today() + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + 1); const min = t.toISOString().slice(0, 10);
  Modal.open({ title: 'Expected return', sub: `${esc(r.customer || '')} · ${esc(r.agreement_no)}`, size: 'narrow', body: `<label class="field"><span>Expected return date</span><input class="input" type="date" id="rcOn" min="${min}" value="${r.expected_on}"></label><label class="field" style="margin-top:10px"><span>Note</span><input class="input" id="rcNote" maxlength="300" value="${esc(r.note || '')}"></label>`,
    foot: '<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="rcOk">Save</button>',
    onOpen: m => { $('#rcOk', m).onclick = async () => { const on = $('#rcOn', m).value; if (!on) return Toast.err('Enter the expected return date.');
      try { await API.call('ra_returning_save', { p_id: r.id, p_on: on, p_note: $('#rcNote', m).value.trim() }); Modal.close(); Toast.ok('Saved', `Expected back on ${dmy(on)}`); load(); } catch (err) { Toast.err(err.message); } }; } });
}
window.PCRReturning = { render };
})();
