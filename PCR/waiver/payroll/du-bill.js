/* =====================================================================
   PRS · Attendance & Payroll — Du (Emirates Integrated Telecommunications) business bill reader
   (payroll/du-bill.js, v83)
   ---------------------------------------------------------------------
   How a Du business bill is organised (checked on the October 2026 bill, 70 pages):
     page 1   summary: previous bill charges, this month's charges, non-taxable / taxable / VAT, total due
     page 2   Bill Summary: previous charges table, "This month's charges breakdown" (taxable and non-taxable rows,
              Subtotal of non-taxable / taxable services, VAT at 5% per column, VAT Adjustment, SubTotal)
     page 3   "Charges summary by services": ONE ROW PER MOBILE NUMBER — Monthly, National, International, Roaming,
              Additional charges, Discounts, Credits, Commitment fees, Subtotal (before VAT); Total row
     pages 4+ free units usage, then for every number: a detail page ("Service ID", "User ID", tariff, the charge
              lines with their Total) followed by its call / SMS breakdown pages
   Read here: every page is classified (none is skipped); the numbers come from the services table; each number's
   detail page total must equal its table subtotal and its charge lines must add up; the table must add up to the
   bill; the non-taxable part of each number = its breakdown items whose short code is in the non-taxable list
   (default 1003, 5156, 9911 — third-party parking amounts, which on the October bill add up exactly to the bill's
   non-taxable 28.12); VAT 5% of the taxable part, rounded per number, the cent difference to the bill's VAT on the
   largest line. Every check is reported; nothing is assumed silently.
   parse(pages, options) — pages: [[{ s, x, y, w }]] (text items with PDF coordinates, one array per page)
   read(file, options)   — browser: pdf.js text for every page (OCR with Tesseract for pages without text)
   ===================================================================== */
(function (global) {
'use strict';

const MONEY = /^-?(\d{1,3}(,\d{3})*|\d+)\.\d\d$/;
const num = s => Number(String(s).replace(/,/g, ''));
const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const pad = n => String(n).padStart(2, '0');
// "2nd Nov 2026" → 2026-11-02 (year optional: taken from p_year)
function dmy(s, year) {
  const m = /(\d{1,2})(st|nd|rd|th)?\s+([A-Za-z]{3})[a-z]*\.?\s*(\d{4})?/.exec(String(s || '')); if (!m) return null;
  const y = m[4] || year; const mo = MON[m[3].toLowerCase()]; if (!y || !mo) return null;
  return `${y}-${pad(mo)}-${pad(m[1])}`;
}
const SERVICE = /^0\d{8,9}$/;
const COLS = ['monthly', 'national', 'international', 'roaming', 'additional', 'discounts', 'credits', 'commitment', 'subtotal'];
const HEADS = { monthly: /^Monthly$/, national: /^National$/, international: /^International$/, roaming: /^Roaming$/, additional: /^Additional$/,
  discounts: /^Discounts$/, credits: /^Credits$/, commitment: /^Commitment$/, subtotal: /^Subtotal$/ };

/** rows of a page: items grouped by y (tolerance), each row sorted by x */
function rowsOf(items, tol = 3.2) {
  const sorted = items.slice().sort((a, b) => b.y - a.y || a.x - b.x), rows = [];
  sorted.forEach(i => { const r = rows.find(x => Math.abs(x.y - i.y) <= tol); if (r) { r.items.push(i); r.y = (r.y * (r.items.length - 1) + i.y) / r.items.length; } else rows.push({ y: i.y, items: [i] }); });
  rows.forEach(r => { r.items.sort((a, b) => a.x - b.x); r.text = r.items.map(i => i.s).join(' '); });
  return rows.sort((a, b) => b.y - a.y);
}
const textOf = items => items.map(i => i.s).join(' ');
const lastMoney = items => { for (let i = items.length - 1; i >= 0; i--) if (MONEY.test(items[i].s.trim())) return num(items[i].s); return null; };

function classify(items) {
  const t = textOf(items);
  if (!items.length) return 'empty';
  if (/Bill history/.test(t) && /Total amount due/.test(t)) return 'summary';
  if (/Bill Summary/.test(t) && /charges breakdown/.test(t)) return 'bill_summary';
  if (/Charges summary by services/.test(t)) return 'services_summary';
  if (/Free units usage summary/i.test(t)) return 'free_units';
  if (items.some(i => i.s.trim() === 'Service ID') && /Tariff Plan/.test(t)) return 'service_detail';
  if (/Date\s+Time\s+Number/.test(t) || /Services breakdown/.test(t)) return 'service_breakdown';
  if (/Service ID\s+Rate Plan\s+Benefits\s+Usage/.test(t)) return 'free_units';
  return 'other';
}

function parse(pages, opts = {}) {
  const nontaxCodes = new Set((opts.nontaxable_codes || ['1003', '5156', '9911']).map(String));
  const res = { meta: {}, totals: {}, lines: [], page_results: [], checks: [], warnings: [] };
  const check = (key, label, ok, extra = {}) => res.checks.push(Object.assign({ key, label, ok: !!ok }, extra));
  const P = pages.map((items, i) => ({ n: i + 1, items, kind: classify(items), rows: rowsOf(items) }));
  // ---- bill information (footer of every page)
  for (const p of P) {
    const row = p.rows.find(r => /^\d{1,2}(st|nd|rd|th) [A-Za-z]{3}( \d{4})? - \d{1,2}(st|nd|rd|th) [A-Za-z]{3} \d{4}$/.test((r.items[0] || {}).s || ''));
    if (row && row.items.length >= 6) {
      const v = row.items.map(i => i.s.trim()), m = /^(.+?) - (.+ (\d{4}))$/.exec(v[0]);
      res.meta = { cycle: v[0], period_from: dmy(m[1], m[3]), period_to: dmy(m[2]), issue_date: dmy(v[1]), bill_no: v[2], account_no: v[3], tax_reg_no: v[4],
        due_date: dmy(v[5]), credit_limit: v[6] || '' };
      break;
    }
  }
  // ---- totals (page 2: Bill Summary)
  const bs = P.find(p => p.kind === 'bill_summary');
  if (bs) {
    const row = re => bs.rows.find(r => re.test(r.text));
    const v = (re) => { const r = row(re); return r ? lastMoney(r.items) : null; };
    res.totals.nontaxable = v(/^Subtotal of non-taxable services/);
    res.totals.taxable = v(/^Subtotal of taxable services/);
    res.totals.vat = v(/^VAT at 5%/);
    res.totals.vat_adjustment = v(/^VAT Adjustment/) || 0;
    res.totals.this_month = v(/^SubTotal\b/);
    res.totals.total_due = v(/^Total amount due/);
    res.totals.previous_remaining = v(/^Total remaining/);
    const vr = row(/^VAT at 5%/); if (vr) res.totals.vat_by_column = vr.items.filter(i => MONEY.test(i.s)).map(i => num(i.s));
    if (res.totals.nontaxable != null && res.totals.taxable != null) res.totals.charges_ex_vat = r2(res.totals.nontaxable + res.totals.taxable);
  } else res.warnings.push('The "Bill Summary" page was not found.');
  const sp = P.find(p => p.kind === 'summary');
  if (sp) {
    const tx = textOf(sp.items);
    const m = /Non-taxable services\s+Taxable services\s+VAT \(5%\)\s+(-?[\d,]+\.\d\d)\s+(-?[\d,]+\.\d\d)\s+(-?[\d,]+\.\d\d)/.exec(tx);
    res.totals.page1 = m ? { nontaxable: num(m[1]), taxable: num(m[2]), vat: num(m[3]) } : null;
  }
  // ---- services table (one row per number)
  const ssIdx = P.findIndex(p => p.kind === 'services_summary');
  const rows = {}; let tableTotal = null;
  if (ssIdx >= 0) {
    let heads = null;
    for (let k = ssIdx; k < P.length && tableTotal == null; k++) {
      const p = P[k];
      if (k > ssIdx && p.kind !== 'services_summary' && p.kind !== 'other') break;
      // column headers (first line of the two-line headers)
      const hs = {}; p.items.forEach(i => { for (const c of COLS) if (HEADS[c].test(i.s.trim()) && !(c in hs)) hs[c] = i.x + (i.w || 0) / 2; });
      if (Object.keys(hs).length === COLS.length) heads = hs;
      if (!heads) { res.warnings.push(`Page ${p.n}: the services table headers were not found.`); continue; }
      const colOf = i => { const c = i.x + (i.w || 0) / 2; let best = null, d = 1e9; for (const k2 of COLS) { const dd = Math.abs(heads[k2] - c); if (dd < d) { d = dd; best = k2; } } return best; };
      const anchors = p.items.filter(i => SERVICE.test(i.s.trim()) && i.x < 60);
      const totalItem = p.items.find(i => i.s.trim() === 'Total' && i.x < heads.monthly - 20);
      const ys = anchors.map(a => a.y).concat(totalItem ? [totalItem.y] : []);
      const nearest = y => { let best = null, d = 1e9; ys.forEach(a => { const dd = Math.abs(a - y); if (dd < d) { d = dd; best = a; } }); return d <= 12 ? best : null; };
      const byRow = new Map(); ys.forEach(y => byRow.set(y, { money: [], plan: [] }));
      p.items.forEach(i => {
        if (SERVICE.test(i.s.trim()) && i.x < 60) return; if (totalItem && i === totalItem) return;
        const a = nearest(i.y); if (a == null) return;
        if (MONEY.test(i.s.trim())) { if (Math.abs(a - i.y) <= 4) byRow.get(a).money.push(i); }
        else if (i.x > 60 && i.x < heads.monthly - 20) byRow.get(a).plan.push(i);
      });
      anchors.forEach(a => {
        const r = byRow.get(a.y), o = { service_no: a.s.trim(), rate_plan: r.plan.sort((x, y) => y.y - x.y || x.x - y.x).map(i => i.s.trim()).join(' '), table_page: p.n };
        COLS.forEach(c => { o[c] = 0; });
        r.money.forEach(i => { o[colOf(i)] = num(i.s); });
        o._cols = r.money.length;
        if (rows[o.service_no]) res.warnings.push(`Number ${o.service_no} appears twice in the services table.`);
        rows[o.service_no] = o;
      });
      if (totalItem) { const r = byRow.get(totalItem.y); tableTotal = {}; COLS.forEach(c => { tableTotal[c] = 0; }); r.money.forEach(i => { tableTotal[colOf(i)] = num(i.s); }); }
    }
  } else res.warnings.push('The "Charges summary by services" table was not found.');
  // ---- detail sections (Service ID pages + their breakdown pages)
  const det = {}; let cur = null;
  P.forEach(p => {
    if (p.kind === 'service_detail') {
      const val = label => { const r = p.rows.find(x => x.items[0] && x.items[0].s.trim() === label); return r ? r.items.slice(1).map(i => i.s).join(' ').trim() : ''; };
      const id = val('Service ID');
      cur = det[id] = det[id] || { service_no: id, bill_user: val('User ID'), tariff: val('Tariff Plan'), pages: [], items: [], total: null, plan_fees: null, usage_fees: null, nontaxable: 0, nontax_items: [] };
      cur.pages.push(p.n); p.service = id;
      // charge lines: label on the left, amount at the right edge
      let group = 'plan';
      // the charge lines sit between the "Plan monthly fees" line and the "Total" line
      const yTop = (p.rows.find(r => r.items[0] && r.items[0].x < 300 && /^Plan monthly fees$/.test(r.items.filter(i => i.x < 300).map(i => i.s).join(' ').trim())) || {}).y;
      const yBot = (p.rows.find(r => r.items.some(i => i.s.trim() === 'Total' && i.x > 480)) || {}).y;
      if (yTop == null || yBot == null) res.warnings.push(`Page ${p.n}: the charge lines of ${id} were not found.`);
      p.rows.forEach(r => {
        if (yTop == null || yBot == null || r.y > yTop + 1 || r.y < yBot - 1) return;
        const left = r.items.filter(i => i.x < 300), right = r.items.filter(i => i.x > 480 && MONEY.test(i.s.trim()));
        if (!left.length || !right.length) return;
        const label = left.map(i => i.s).join(' ').replace(/\s+/g, ' ').trim(), amt = num(right[right.length - 1].s);
        if (/^Plan monthly fees$/.test(label)) { cur.plan_fees = amt; group = 'plan'; return; }
        if (/^Extra usage & one-time fees$/.test(label)) { cur.usage_fees = amt; group = 'usage'; return; }
        if (/^Total$/.test(label)) return;
        cur.items.push({ label, amount: amt, group, page: p.n });
      });
      const tr = p.rows.find(r => r.items.some(i => i.s.trim() === 'Total' && i.x > 480));
      if (tr) cur.total = lastMoney(tr.items);
    } else if (p.kind === 'service_breakdown' && cur) {
      cur.pages.push(p.n); p.service = cur.service_no;
    }
    // non-taxable items in the breakdown (detail page too: the breakdown can start there)
    if (cur && (p.kind === 'service_detail' || p.kind === 'service_breakdown')) {
      p.rows.forEach(r => [r.items.filter(i => i.x < 300), r.items.filter(i => i.x >= 300)].forEach(h => {
        if (!h.length || !/^\d\d\/\d\d/.test(h[0].s.trim())) return;
        const toks = h.map(i => i.s.trim()).join(' ').split(/\s+/); const code = toks.find((t, k) => k >= 1 && /^\+?\d{3,15}$/.test(t) && !/^\d\d:\d\d/.test(t));
        const amt = lastMoney(h); if (code && amt && nontaxCodes.has(code)) { cur.nontaxable = r2(cur.nontaxable + amt); cur.nontax_items.push({ code, amount: amt, page: p.n }); }
      }));
    }
  });
  // ---- page results: every page accounted for
  P.forEach(p => {
    const known = ['summary', 'bill_summary', 'services_summary', 'free_units', 'service_detail', 'service_breakdown'];
    let status = 'ok', note = '';
    if (p.kind === 'empty') { status = 'no_text'; note = 'No text on this page (scanned image?)'; }
    else if (!known.includes(p.kind)) {
      // e.g. a page that only continues the free-units tables / legends: fine if it has the bill footer
      if (/Your bill\s+cycle/.test(textOf(p.items))) { note = 'Information page (no charges)'; }
      else { status = 'unrecognised'; note = 'Layout not recognised — check this page'; }
    }
    res.page_results.push({ page: p.n, kind: p.kind, items: p.items.length, service: p.service || null, status, note });
  });
  // ---- lines + checks
  const ids = Object.keys(rows);
  check('pages', `Every page read (${P.length})`, res.page_results.every(x => x.status === 'ok'), { detail: res.page_results.filter(x => x.status !== 'ok').map(x => `p.${x.page}: ${x.note}`).join('; ') });
  check('meta', 'Bill number, account and period found', !!(res.meta.bill_no && res.meta.account_no && res.meta.period_from && res.meta.period_to), { detail: res.meta.cycle || '' });
  check('table_cols', 'Every number has all 9 amounts in the services table', ids.every(id => rows[id]._cols === 9), { detail: ids.filter(id => rows[id]._cols !== 9).join(', ') });
  if (tableTotal) COLS.forEach(c => { const s = r2(ids.reduce((t, id) => t + rows[id][c], 0)); if (s !== r2(tableTotal[c])) check('table_' + c, `Services table: ${c} column adds up to its Total`, false, { value: s, expected: tableTotal[c] }); });
  check('table_total', 'Services table rows add up to its Total row', tableTotal && r2(ids.reduce((t, id) => t + rows[id].subtotal, 0)) === r2(tableTotal.subtotal), { value: r2(ids.reduce((t, id) => t + rows[id].subtotal, 0)), expected: tableTotal ? tableTotal.subtotal : null });
  check('table_vs_bill', 'Services table Total = bill charges before VAT (taxable + non-taxable)', tableTotal && r2(tableTotal.subtotal) === r2(res.totals.charges_ex_vat), { value: tableTotal ? tableTotal.subtotal : null, expected: res.totals.charges_ex_vat });
  if (res.totals.page1) check('page1', 'Page 1 summary = Bill Summary page (non-taxable, taxable, VAT)', res.totals.page1.nontaxable === res.totals.nontaxable && res.totals.page1.taxable === res.totals.taxable && res.totals.page1.vat === res.totals.vat);
  check('vat_rate', 'Bill VAT = 5% of the taxable charges (by column)', res.totals.vat != null && Math.abs(r2(res.totals.taxable * 0.05) - res.totals.vat) <= 0.05, { value: res.totals.vat, expected: r2((res.totals.taxable || 0) * 0.05) });
  check('this_month', 'Charges before VAT + VAT = this month\'s charges', res.totals.this_month != null && r2(res.totals.charges_ex_vat + res.totals.vat + (res.totals.vat_adjustment || 0)) === res.totals.this_month, { value: r2((res.totals.charges_ex_vat || 0) + (res.totals.vat || 0)), expected: res.totals.this_month });
  const missingDet = ids.filter(id => !det[id]), extraDet = Object.keys(det).filter(id => !rows[id]);
  check('details', 'Every number has its detail page (and no detail page without a table row)', !missingDet.length && !extraDet.length, { detail: [missingDet.length ? 'no detail: ' + missingDet.join(', ') : '', extraDet.length ? 'not in table: ' + extraDet.join(', ') : ''].filter(Boolean).join(' · ') });
  // non-taxable split
  const ntSum = r2(ids.reduce((t, id) => t + (det[id] ? det[id].nontaxable : 0), 0));
  const ntOk = res.totals.nontaxable != null && ntSum === r2(res.totals.nontaxable);
  check('nontaxable', `Non-taxable items found on the numbers = bill non-taxable (codes ${[...nontaxCodes].join(', ')})`, ntOk, { value: ntSum, expected: res.totals.nontaxable });
  const lines = ids.map(id => {
    const r = rows[id], d = det[id] || {}, w = [];
    const sumCols = r2(r.monthly + r.national + r.international + r.roaming + r.additional + r.discounts + r.credits + r.commitment);
    if (sumCols !== r2(r.subtotal)) w.push(`Table columns add up to ${sumCols}, subtotal is ${r.subtotal}`);
    if (d.total != null && r2(d.total) !== r2(r.subtotal)) w.push(`Detail page total ${d.total} ≠ table subtotal ${r.subtotal}`);
    const itemSum = r2((d.items || []).reduce((t, i) => t + i.amount, 0));
    if (d.items && r2(itemSum) !== r2(d.total)) w.push(`Charge lines add up to ${itemSum}, detail total is ${d.total}`);
    if (d.plan_fees != null && r2((d.items || []).filter(i => i.group === 'plan').reduce((t, i) => t + i.amount, 0)) !== r2(d.plan_fees)) w.push('Plan fee lines do not add up to "Plan monthly fees"');
    if (d.usage_fees != null && r2((d.items || []).filter(i => i.group === 'usage').reduce((t, i) => t + i.amount, 0)) !== r2(d.usage_fees)) w.push('Usage lines do not add up to "Extra usage & one-time fees"');
    if (!d.service_no) w.push('No detail page found for this number');
    return { service_no: id, bill_user: d.bill_user || '', rate_plan: r.rate_plan || d.tariff || '', monthly: r.monthly, national: r.national, international: r.international,
      roaming: r.roaming, additional: r.additional, discounts: r.discounts, credits: r.credits, commitment: r.commitment, subtotal: r.subtotal,
      nontaxable: ntOk ? (d.nontaxable || 0) : 0, nontax_items: d.nontax_items || [],
      pages: [...new Set([r.table_page].concat(d.pages || []))].sort((a, b) => a - b),
      detail: (d.items || []).map(i => ({ label: i.label, amount: i.amount, group: i.group, page: i.page })), plan_fees: d.plan_fees, usage_fees: d.usage_fees, detail_total: d.total, warnings: w };
  });
  // non-taxable not found exactly: spread it over the lines' national charges (clearly flagged)
  if (!ntOk && res.totals.nontaxable) {
    const base = r2(lines.reduce((t, l) => t + Math.max(l.national, 0), 0));
    let left = r2(res.totals.nontaxable);
    lines.forEach((l, k) => { const share = k === lines.length - 1 ? left : r2(res.totals.nontaxable * (base ? Math.max(l.national, 0) / base : 1 / lines.length)); l.nontaxable = share; left = r2(left - share); l.warnings.push('Non-taxable part estimated (spread over national charges) — check'); });
  }
  // VAT 5% of the taxable part per number; the rounding cent(s) go to the largest line so the total is the bill's VAT
  lines.forEach(l => { l.vat = r2((l.subtotal - l.nontaxable) * 0.05); });
  const vatDiff = r2((res.totals.vat || 0) + (res.totals.vat_adjustment || 0) - lines.reduce((t, l) => t + l.vat, 0));
  if (vatDiff && lines.length) {
    if (Math.abs(vatDiff) <= 0.01 * lines.length) { const big = lines.slice().sort((a, b) => (b.subtotal - b.nontaxable) - (a.subtotal - a.nontaxable))[0]; big.vat = r2(big.vat + vatDiff); big.warnings.push(`VAT rounding ${vatDiff > 0 ? '+' : ''}${vatDiff.toFixed(2)} put on this line`); }
    else check('vat_split', 'VAT per number adds up to the bill VAT', false, { value: r2(lines.reduce((t, l) => t + l.vat, 0)), expected: res.totals.vat });
  }
  lines.forEach(l => { l.total = r2(l.subtotal + l.vat); });
  check('lines_vat', 'VAT per number adds up to the bill VAT', r2(lines.reduce((t, l) => t + l.vat, 0)) === r2((res.totals.vat || 0) + (res.totals.vat_adjustment || 0)), { value: r2(lines.reduce((t, l) => t + l.vat, 0)), expected: res.totals.vat });
  check('lines_total', 'Numbers\' totals add up to this month\'s charges', r2(lines.reduce((t, l) => t + l.total, 0)) === r2(res.totals.this_month), { value: r2(lines.reduce((t, l) => t + l.total, 0)), expected: res.totals.this_month });
  check('line_checks', 'Every number: detail page = table, charge lines add up', lines.every(l => !l.warnings.some(w => !/VAT rounding/.test(w))), { detail: lines.filter(l => l.warnings.some(w => !/VAT rounding/.test(w))).map(l => l.service_no).join(', ') });
  res.lines = lines;
  res.ok = res.checks.every(c => c.ok);
  return res;
}

/* ---------- browser: read a PDF file page by page ---------- */
async function read(file, opts = {}) {
  const prog = opts.onProgress || (() => {});
  const buf = new Uint8Array(await file.arrayBuffer());
  const shaBuf = await crypto.subtle.digest('SHA-256', buf);
  const sha256 = [...new Uint8Array(shaBuf)].map(b => b.toString(16).padStart(2, '0')).join('');
  const pdfjs = await opts.pdfjs();
  const doc = await pdfjs.getDocument({ data: buf.slice(), isEvalSupported: false }).promise;
  const pages = [], ocrPages = [], failed = [];
  for (let n = 1; n <= doc.numPages; n++) {
    prog({ stage: 'text', page: n, pages: doc.numPages });
    let items = [], tries = 0;
    while (true) {
      try {
        const pg = await doc.getPage(n), tc = await pg.getTextContent();
        items = tc.items.filter(i => i.str && i.str.trim()).map(i => ({ s: i.str, x: +i.transform[4].toFixed(1), y: +i.transform[5].toFixed(1), w: +(i.width || 0).toFixed(1) }));
        break;
      } catch (e) { if (++tries >= 3) { failed.push({ page: n, error: e.message }); break; } }
    }
    if (items.length < 3 && !failed.some(f => f.page === n)) {
      // no selectable text: OCR (Tesseract, loaded only when needed)
      try { prog({ stage: 'ocr', page: n, pages: doc.numPages }); items = await ocrPage(doc, n, opts); ocrPages.push(n); }
      catch (e) { failed.push({ page: n, error: 'OCR: ' + e.message }); items = []; }
    }
    pages.push(items);
    if (n % 10 === 0) await new Promise(r => setTimeout(r, 0));   // let the page breathe on very large files
  }
  const out = parse(pages, opts);
  ocrPages.forEach(n => { const r = out.page_results[n - 1]; if (r) { r.ocr = true; if (r.status === 'ok') { r.status = 'ocr'; r.note = 'Read by OCR — compare the amounts with the PDF'; } } });
  failed.forEach(f => { const r = out.page_results[f.page - 1]; if (r) { r.status = 'failed'; r.note = 'Could not be read: ' + f.error; } });
  out.checks[0] = { key: 'pages', label: `Every page read (${doc.numPages})`, ok: out.page_results.every(x => x.status === 'ok'),
    detail: out.page_results.filter(x => x.status !== 'ok').map(x => `p.${x.page}: ${x.note}`).join('; ') };
  out.ok = out.checks.every(c => c.ok);
  return Object.assign(out, { sha256, pages: doc.numPages, file_name: file.name, file_size: file.size, buffer: buf });
}
let tessP = null;
async function ocrPage(doc, n, opts) {
  if (!global.Tesseract) {
    tessP = tessP || new Promise((res, rej) => { const s = document.createElement('script'); s.src = opts.tesseractUrl || 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js'; s.onload = res; s.onerror = () => { tessP = null; rej(new Error('the OCR engine could not be loaded (internet needed)')); }; document.head.appendChild(s); });
    await tessP;
  }
  const pg = await doc.getPage(n), vp = pg.getViewport({ scale: 2.5 }), cv = document.createElement('canvas');
  cv.width = vp.width; cv.height = vp.height;
  await pg.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
  const r = await global.Tesseract.recognize(cv, 'eng');
  const sc = 2.5, H = vp.height;
  return (r.data.words || []).filter(w => w.text.trim() && w.confidence > 30).map(w => ({ s: w.text, x: +(w.bbox.x0 / sc).toFixed(1), y: +((H - w.bbox.y1) / sc).toFixed(1), w: +((w.bbox.x1 - w.bbox.x0) / sc).toFixed(1) }));
}

const api = { parse, read, rowsOf, classify, dmy };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
global.PCRDuBill = api;
})(typeof window !== 'undefined' ? window : globalThis);
