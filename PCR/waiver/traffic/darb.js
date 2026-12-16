/* =====================================================================
   PRS · Traffic — DARB (Abu Dhabi toll, Q Mobility) "Financial Report" PDF reader   (v93)
   ---------------------------------------------------------------------
   The report lists every toll payment in a table:
     Reference Number (a UUID, printed over 3 lines) · Payment Method · Financial Date (date + time) ·
     Transaction Date (date + time, when the car passed the gate) · Vehicles (plate "S-29858") ·
     Gate ("Al Saadiyat Exit Gate", over 1–2 lines) · Amount ("4 AED/درهم")
   The PDF text layer is read with PDF.js (already in PRS). Columns are found from the table heading of
   each page; a row starts at its amount, and everything between two amounts belongs to that row.
   Returns { rows: [{ ref, method, posted_at, trip_at, plate, plate_code, plate_no, gate, direction, amount }],
             total (the report's own "Total Toll Fees Payment Transactions Amount"), from, to, problems }.
   ===================================================================== */

const MDY = /(\d{1,2})\/(\d{1,2})\/(\d{4})/;
const HMS = /(\d{1,2}):(\d{2}):(\d{2})\s*([AP]M)/i;
const pad = n => String(n).padStart(2, '0');

// "12/12/2026" + "4:54:10 PM" → "2026-12-12T16:54:10" (the time in the UAE, as printed)
export function darbDateTime(text) {
  const d = MDY.exec(text || ''), t = HMS.exec(text || '');
  if (!d) return null;
  let iso = `${d[3]}-${pad(d[1])}-${pad(d[2])}`;
  if (t) {
    let h = Number(t[1]) % 12; if (/pm/i.test(t[4])) h += 12;
    iso += `T${pad(h)}:${t[2]}:${t[3]}`;
  }
  return iso;
}
const mdyIso = text => { const d = MDY.exec(text || ''); return d ? `${d[3]}-${pad(d[1])}-${pad(d[2])}` : null; };

// the plate as printed ("S-29858", "CC-85326", "AA 74779") → code + number
export function darbPlate(text) {
  const s = String(text || '').replace(/\s+/g, ' ').trim().toUpperCase();
  const m = /^([A-Z]{1,3})\s*-?\s*(\d{1,6})$/.exec(s) || /^(\d{1,6})\s*-?\s*([A-Z]{1,3})$/.exec(s);
  if (!m) return { plate: s, plate_code: '', plate_no: s.replace(/[^0-9]/g, '') };
  const code = /^\d/.test(m[1]) ? m[2] : m[1], no = /^\d/.test(m[1]) ? m[1] : m[2];
  return { plate: `${code}-${no}`, plate_code: code, plate_no: no };
}

/** pdf: a PDF.js document. Reads every page. */
export async function parseDarbPdf(pdf) {
  const rows = [], problems = [];
  let total = null, from = null, to = null, owner = '';
  for (let p = 1; p <= pdf.numPages; p += 1) {
    const page = await pdf.getPage(p);
    const tc = await page.getTextContent();
    const items = tc.items.filter(it => it.str && it.str.trim()).map(it => ({ s: it.str.trim(), x: it.transform[4], y: it.transform[5], w: it.width || 0 }));
    const all = items.map(i => i.s).join(' ');
    if (p === 1) {
      const tm = /Total Toll Fees Payment Transactions Amount\s+([\d,.]+)/i.exec(all);
      if (tm) total = Number(tm[1].replace(/,/g, ''));
      const fm = /Date From\s+(\d{1,2}\/\d{1,2}\/\d{4})/i.exec(all), tt = /Date To\s+(\d{1,2}\/\d{1,2}\/\d{4})/i.exec(all);
      from = fm ? mdyIso(fm[1]) : null; to = tt ? mdyIso(tt[1]) : null;
      const om = /English Name\s+(.+?)\s+(?:Traffic Numbers|[؀-ۿ])/.exec(all); owner = om ? om[1].trim() : '';
      if (!/Toll Fees Payment/i.test(all) || !/Q\s*Mobility|DARB|qmobility/i.test(all + ' ' + (tc.items.map(i => i.str).join('')))) {
        if (!/Toll Fees Payment/i.test(all)) throw new Error('This is not a DARB financial report (no "Toll Fees Payment" table).');
      }
    }
    // column edges from the headings of this page (they are repeated on every page that has the table heading;
    // pages without it use the edges of the previous page)
    const head = name => items.find(i => i.s === name);
    const cols = {
      ref: head('Reference'), method: head('Payment'), fin: head('Financial'), txn: head('Transaction'),
      veh: head('Vehicles'), gate: head('Gate'), amt: head('Amount')
    };
    if (cols.ref && cols.amt && cols.veh) parseDarbPdf.lastCols = cols;
    const c = parseDarbPdf.lastCols || {
      // the layout of the report (page 2 onwards repeat these positions)
      ref: { x: 42 }, method: { x: 108 }, fin: { x: 172 }, txn: { x: 243 }, veh: { x: 320 }, gate: { x: 396 }, amt: { x: 497 }
    };
    // boundaries half-way between the heading positions (the headings are centred over their column)
    const order = ['ref', 'method', 'fin', 'txn', 'veh', 'gate', 'amt'];
    const centre = k => (c[k].x + (c[k].w || 0) / 2);
    const edges = order.map((k, i) => (i === 0 ? -Infinity : (centre(order[i - 1]) + centre(k)) / 2));
    const colOf = it => { const mid = it.x + it.w / 2; let k = 0; for (let i = 0; i < order.length; i += 1) if (mid >= edges[i]) k = i; return order[k]; };
    // the table body. Top: the table heading ("Reference / Number" + its Arabic line) or, on pages without it,
    // the "Date From" line. Bottom: the report's "Total /" line (last page) or the "Generation Date" box.
    const dateFromY = (items.find(i => /^Date From/.test(i.s)) || { y: Infinity }).y;
    const topY = cols.ref ? cols.ref.y - 25 : dateFromY - 8;
    const genY = (items.find(i => /^Generation Date/.test(i.s)) || { y: -Infinity }).y;
    const totalY = (items.find(i => /^Total(\s*\/)?\s*$/i.test(i.s)) || { y: -Infinity }).y;
    const bottomY = Math.max(genY, totalY);
    // the Arabic labels come out of this PDF as unreadable glyphs: only plain text is kept (the amount keeps its "AED")
    const plain = t => /^[\x20-\x7E]*$/.test(t.replace(/AED\/.*/, 'AED'));
    const body = items.filter(i => i.y < topY && i.y > bottomY + 3 && plain(i.s));
    // each row starts at its amount ("4 AED/درهم"): everything from that line down to the next amount is the row
    const anchors = body.filter(i => colOf(i) === 'amt' && /^\d+(\.\d+)?\s*AED/i.test(i.s)).sort((a, b) => b.y - a.y);
    anchors.forEach((a, n) => {
      const top = a.y + 3, bottom = n + 1 < anchors.length ? anchors[n + 1].y + 3 : -Infinity;
      const part = body.filter(i => i.y <= top && i.y > bottom).sort((u, v) => v.y - u.y || u.x - v.x);
      const get = k => part.filter(i => colOf(i) === k).map(i => i.s);
      const ref = get('ref').join('').replace(/\s+/g, '');
      const fin = get('fin').join(' '), txn = get('txn').join(' ');
      const plate = darbPlate(get('veh').join(' '));
      const gate = get('gate').join(' ').replace(/\s+/g, ' ').trim();
      const amount = Number((/^(\d+(?:\.\d+)?)/.exec(a.s) || [])[1]);
      const row = { ref, method: get('method').join(' '), posted_at: darbDateTime(fin), trip_at: darbDateTime(txn), ...plate, gate,
        direction: /\bentry\b/i.test(gate) ? 'Entry' : /\bexit\b/i.test(gate) ? 'Exit' : '', amount, page: p };
      const bad = [];
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(ref)) bad.push('reference number');
      if (!row.trip_at || !/T\d/.test(row.trip_at)) bad.push('transaction date');
      if (!row.plate_no) bad.push('plate');
      if (!(amount >= 0)) bad.push('amount');
      if (bad.length) problems.push(`Page ${p}, row ${n + 1}: could not read the ${bad.join(', ')}${ref ? ` (${ref})` : ''}.`);
      else rows.push(row);
    });
  }
  delete parseDarbPdf.lastCols;
  // the period: from the report heading, else the first / last trip; the owner name: plain words only (the Arabic
  // text of the PDF comes out as unreadable glyphs)
  const days = rows.map(r => String(r.trip_at).slice(0, 10)).sort();
  from = from || days[0] || null; to = to || days[days.length - 1] || null;
  owner = String(owner || '').split(/\s+/).filter(w => /^[A-Za-z0-9.,&()'-]+$/.test(w)).join(' ');
  const sum = Math.round(rows.reduce((t, r) => t + Number(r.amount || 0), 0) * 100) / 100;
  if (total != null && Math.abs(sum - total) > 0.005) problems.push(`The trips read add up to AED ${sum.toFixed(2)}, the report total is AED ${Number(total).toFixed(2)}.`);
  const refs = rows.map(r => r.ref), twice = refs.length - new Set(refs).size;
  if (twice) problems.push(`${twice} reference number(s) appear twice in the report (kept once).`);
  return { rows, total, sum, from, to, owner, problems };
}
