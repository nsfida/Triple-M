/* PRS · Attendance & Payroll — the summary as a file (v119)
   One model of a sheet → a real, formatted Excel file (.xlsx, written here, no library) and the same sheet as PDF.
     PCRSheets.oldModel(S, month)  the company's own "Calculation" sheet: the same rows, colours, borders, sizes and formulas
     PCRSheets.newModel(S, month)  the full PRS summary
     PCRSheets.xlsx(model) → Uint8Array · PCRSheets.pdf(model, jsPDF) → doc
   model = { name, cols: [width in Excel units], rows: [{ h, hidden, level, cells: [{ v, f, t, s }] }], freeze: [cols, rows], area: 'A1:T50', repeat: rows, paper, title }
   optional: filter 'A5:J5' (filter arrows), fitH 0 (as many pages down as needed)
   v = value (number | text), f = formula (without "="), t = text shown in the PDF, s = style */
(function (global) {
'use strict';
const r2 = v => Math.round((Number(v) || 0) * 100) / 100;
const L = n => { let s = ''; n++; while (n) { s = String.fromCharCode(65 + (n - 1) % 26) + s; n = Math.floor((n - 1) / 26); } return s; };
const x = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const serial = iso => Math.round(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 864e5) + 25569;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const day = iso => `${+iso.slice(8)}-${MON[+iso.slice(5, 7) - 1]}`;

/* ------------------------------ .xlsx ------------------------------ */
const crcT = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = crcT[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function zip(files) {   // stored, not compressed: small sheets, opens everywhere
  const enc = new TextEncoder(), parts = [], dir = []; let off = 0;
  files.forEach(([name, text]) => {
    const n = enc.encode(name), d = enc.encode(text), c = crc(d), h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(12, 0x5D77, true); h.setUint32(14, c, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, n.length, true);
    parts.push(new Uint8Array(h.buffer), n, d);
    const e = new DataView(new ArrayBuffer(46)); e.setUint32(0, 0x02014b50, true); e.setUint16(4, 20, true); e.setUint16(6, 20, true); e.setUint16(8, 0x0800, true); e.setUint16(14, 0x5D77, true); e.setUint32(16, c, true); e.setUint32(20, d.length, true); e.setUint32(24, d.length, true); e.setUint16(28, n.length, true); e.setUint32(42, off, true);
    dir.push(new Uint8Array(e.buffer), n); off += 30 + n.length + d.length;
  });
  const dl = dir.reduce((t, p) => t + p.length, 0), z = new DataView(new ArrayBuffer(22)); z.setUint32(0, 0x06054b50, true); z.setUint16(8, files.length, true); z.setUint16(10, files.length, true); z.setUint32(12, dl, true); z.setUint32(16, off, true);
  const all = [...parts, ...dir, new Uint8Array(z.buffer)], out = new Uint8Array(all.reduce((t, p) => t + p.length, 0)); let o = 0; all.forEach(p => { out.set(p, o); o += p.length; }); return out;
}
function xlsx(m) {
  const fonts = [], fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'], borders = [], nfs = [], xfs = [];
  const idx = (a, v) => { let i = a.indexOf(v); if (i < 0) { a.push(v); i = a.length - 1; } return i; };
  const NF = { General: 0, '0': 1, '0.00': 2, '#,##0': 3, '#,##0.00': 4 };
  const style = s => {
    s = s || {};
    const f = idx(fonts, `<font>${s.b ? '<b/>' : ''}${s.i ? '<i/>' : ''}<sz val="${s.sz || 11}"/>${s.color ? `<color rgb="FF${s.color}"/>` : '<color theme="1"/>'}<name val="Calibri"/><family val="2"/>${s.minor === false ? '' : '<scheme val="minor"/>'}</font>`);
    const fl = s.fill ? idx(fills, `<fill><patternFill patternType="solid"><fgColor rgb="FF${s.fill}"/><bgColor indexed="64"/></patternFill></fill>`) : 0;
    const e = (n, v) => (v ? `<${n} style="${v}"><color ${s.line ? `rgb="FF${s.line}"` : 'indexed="64"'}/></${n}>` : `<${n}/>`), bd = s.bd || [];
    const b = idx(borders, `<border>${e('left', bd[0])}${e('right', bd[1])}${e('top', bd[2])}${e('bottom', bd[3])}<diagonal/></border>`);
    const nf = s.nf || 'General'; let id = NF[nf]; if (id == null) id = 164 + idx(nfs, nf);
    return idx(xfs, `<xf numFmtId="${id}" fontId="${f}" fillId="${fl}" borderId="${b}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment${s.h ? ` horizontal="${s.h}"` : ''}${s.va ? ` vertical="${s.va}"` : ''}${s.wrap ? ' wrapText="1"' : ''}/></xf>`);
  };
  style({});
  const rows = m.rows.map((r, i) => `<row r="${i + 1}"${r.h ? ` ht="${r.h}" customHeight="1"` : ''}${r.hidden ? ' hidden="1"' : ''}${r.level ? ` outlineLevel="${r.level}"` : ''}>${r.cells.map((c, j) => {
    if (!c) return ''; const ref = L(j) + (i + 1), s = style(c.s), a = `<c r="${ref}" s="${s}"`;
    if (c.f) return `${a}><f>${x(c.f)}</f><v>${Number(c.v) || 0}</v></c>`;
    if (c.v == null || c.v === '') return `${a}/>`;
    return typeof c.v === 'number' ? `${a}><v>${c.v}</v></c>` : `${a} t="inlineStr"><is><t xml:space="preserve">${x(c.v)}</t></is></c>`;
  }).join('')}</row>`).join('');
  const sheet = m.name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31), fz = m.freeze || [0, 0], tl = L(fz[0]) + (fz[1] + 1), q = `'${sheet.replace(/'/g, "''")}'`;
  const pane = fz[0] || fz[1] ? `<pane${fz[0] ? ` xSplit="${fz[0]}"` : ''}${fz[1] ? ` ySplit="${fz[1]}"` : ''} topLeftCell="${tl}" activePane="${fz[0] && fz[1] ? 'bottomRight' : fz[1] ? 'bottomLeft' : 'topRight'}" state="frozen"/>` : '';
  const ws = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView${m.grid === false ? ' showGridLines="0"' : ''} tabSelected="1" workbookViewId="0">${pane}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"${m.rows.some(r => r.level) ? ' outlineLevelRow="1"' : ''}/><cols>${m.cols.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rows}</sheetData>${m.filter ? `<autoFilter ref="${m.filter}"/>` : ''}${(m.merge || []).length ? `<mergeCells count="${m.merge.length}">${m.merge.map(r => `<mergeCell ref="${r}"/>`).join('')}</mergeCells>` : ''}<pageMargins left="${m.margin || 0.70866141732283472}" right="${m.margin || 0.70866141732283472}" top="${m.margin || 0.74803149606299213}" bottom="${m.margin || 0.74803149606299213}" header="0.31496062992125984" footer="0.31496062992125984"/><pageSetup paperSize="${m.paper === 'a3' ? 8 : 9}" orientation="landscape" fitToWidth="1" fitToHeight="${m.fitH == null ? 1 : m.fitH}"/></worksheet>`;
  const H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', P = 'http://schemas.openxmlformats.org/package/2006/', O = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const names = [m.area ? `<definedName name="_xlnm.Print_Area" localSheetId="0">${x(q)}!${m.area.replace(/([A-Z]+)(\d+)/g, '$$$1$$$2')}</definedName>` : '', m.repeat ? `<definedName name="_xlnm.Print_Titles" localSheetId="0">${x(q)}!$${m.repeat[0]}:$${m.repeat[1]}</definedName>` : ''].join('');
  return zip([
    ['[Content_Types].xml', `${H}<Types xmlns="${P}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ['_rels/.rels', `${H}<Relationships xmlns="${P}relationships"><Relationship Id="rId1" Type="${O}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${H}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${O}"><bookViews><workbookView xWindow="0" yWindow="0" windowWidth="28800" windowHeight="15000"/></bookViews><sheets><sheet name="${x(sheet)}" sheetId="1" r:id="rId1"/></sheets>${names ? `<definedNames>${names}</definedNames>` : ''}<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${H}<Relationships xmlns="${P}relationships"><Relationship Id="rId1" Type="${O}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${O}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/worksheets/sheet1.xml', ws],
    ['xl/styles.xml', `${H}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${nfs.length ? `<numFmts count="${nfs.length}">${nfs.map((n, i) => `<numFmt numFmtId="${164 + i}" formatCode="${x(n)}"/>`).join('')}</numFmts>` : ''}<fonts count="${fonts.length}">${fonts.join('')}</fonts><fills count="${fills.length}">${fills.join('')}</fills><borders count="${borders.length}">${borders.join('')}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`]
  ]);
}

/* ------------------------------ PDF: the same model, on one page ------------------------------ */
const show = c => {
  if (!c) return ''; if (c.t != null) return c.t; if (c.v == null || c.v === '') return ''; if (typeof c.v === 'string') return c.v;
  const nf = (c.s && c.s.nf) || 'General', g = (v, d) => v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  if (nf === '0') return String(Math.round(c.v)); if (nf === '0.00') return c.v.toFixed(2); if (nf === '#,##0.00') return g(c.v, 2); if (nf === '#,##0') return g(c.v, 0);
  if (/mmm/.test(nf)) { const d = new Date((c.v - 25569) * 864e5); return `${nf.startsWith('dd') ? String(d.getUTCDate()).padStart(2, '0') : d.getUTCDate()}-${MON[d.getUTCMonth()]}`; }
  return String(r2(c.v));
};
const rgb = h => [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
const ptW = w => Math.trunc((256 * w + Math.trunc(128 / 7)) / 256 * 7) * 0.75;   // Excel column width → points
function pdf(m, jsPDF) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: m.paper || 'a4', compress: true }), F = global.PCRSheetFonts;
  let font = 'helvetica';
  if (F) { doc.addFileToVFS('C-R.ttf', F.regular); doc.addFont('C-R.ttf', 'Carlito', 'normal'); doc.addFileToVFS('C-B.ttf', F.bold); doc.addFont('C-B.ttf', 'Carlito', 'bold'); font = 'Carlito'; }
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), mg = (m.margin || 0.7) * 72, rows = m.rows.filter(r => !r.hidden), cw = m.cols.map(ptW), tw = cw.reduce((a, b) => a + b, 0), th = rows.reduce((t, r) => t + (r.h || 15), 0);
  const k = Math.min((W - 2 * mg) / tw, (H - 2 * mg) / th, 1.25), X = [mg]; cw.forEach(w => X.push(X[X.length - 1] + w * k));
  const x0 = m.center ? (W - tw * k) / 2 - mg : 0; if (x0) X.forEach((v, i) => { X[i] = v + x0; });
  const lines = []; let y = mg;
  rows.forEach(r => {
    const h = (r.h || 15) * k;
    r.cells.forEach((c, j) => {
      if (!c) return; const s = c.s || {}, span = c.span || 1, x1 = X[j], x2 = X[Math.min(j + span, X.length - 1)];
      if (s.fill) { doc.setFillColor(...rgb(s.fill)); doc.rect(x1, y, x2 - x1, h, 'F'); }
      (s.bd || []).forEach((b, i) => { if (b) lines.push([b, s.line, i === 0 ? [x1, y, x1, y + h] : i === 1 ? [x2, y, x2, y + h] : i === 2 ? [x1, y, x2, y] : [x1, y + h, x2, y + h]]); });
      const t = show(c); if (!t) return;
      let sz = (s.sz || 11) * k; doc.setFont(font, s.b ? 'bold' : 'normal'); doc.setTextColor(...rgb(s.color || '000000')); doc.setFontSize(sz);
      const room = x2 - x1 - 3 * k, free = s.over || !(s.bd || [])[1];
      let tx = s.wrap ? doc.splitTextToSize(t, room) : [t];
      const wide = () => Math.max(...tx.map(l => doc.getTextWidth(l)));
      while ((!free && wide() > room || tx.length * sz * 1.16 > h + .5) && sz > 3.2) { sz -= .15; doc.setFontSize(sz); if (s.wrap) tx = doc.splitTextToSize(t, room); }
      const al = s.h === 'left' || !s.h && typeof c.v === 'string' ? 'left' : s.h === 'right' ? 'right' : 'center', px = al === 'left' ? x1 + 2 * k : al === 'right' ? x2 - 2 * k : (x1 + x2) / 2;
      const lh = sz * 1.16, top = y + (h - tx.length * lh) / 2; tx.forEach((l, i) => doc.text(l, px, top + i * lh + sz * .92, { align: al }));
    });
    y += h;
  });
  lines.sort((a, b) => (a[0] === 'medium') - (b[0] === 'medium')).forEach(([b, col, p]) => { doc.setDrawColor(...rgb(col || '000000')); doc.setLineWidth((b === 'medium' ? 1.5 : .6) * k); doc.setLineCap('square'); doc.line(...p); });
  doc.setProperties({ title: m.title || m.name, creator: 'PRS' });
  return doc;
}

/* ------------------------------ the old "Calculation" sheet ------------------------------ */
// names as in the company's sheet: Muhammad Ali → Ali, Nadeem Shahzad Fida → N.Fida when another Nadeem is there
const MU = /^(muhamm?[ae]d|mohamm?[ae]d|mohd|md)\.?$/i;
const cap = w => w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : '';
function oldNames(list) {
  const p = list.map(n => { const w = String(n).trim().split(/\s+/).filter(Boolean), mu = w.length > 1 && MU.test(w[0]), a = mu ? w.slice(1) : w; return { w, mu, a, n: cap(a[0] || '') + (/^ullah$/i.test(a[1] || '') ? 'ullah' : '') }; });
  const by = {}; p.forEach(q => (by[q.n] = by[q.n] || []).push(q));
  Object.values(by).filter(g => g.length > 1).forEach(g => { const keep = g.find(q => q.mu) || g[0]; g.forEach(q => { if (q !== keep) q.n = q.a.length > 1 ? `${q.a[0][0].toUpperCase()}.${cap(q.a[q.a.length - 1])}` : q.mu ? `M.${q.n}` : q.n; }); });
  const seen = {}; p.forEach(q => { seen[q.n] = (seen[q.n] || 0) + 1; if (seen[q.n] > 1) q.n += ' ' + seen[q.n]; });
  return p.map(q => q.n);
}
const OLD_W = { zafar: 12.5703125, ali: 9.140625, zamir: 10.5703125, 'n.fida': 9.85546875, aimal: 9.85546875, mahmood: 10.140625, usman: 9.5703125, ilyas: 9.140625, nadeem: 9.7109375, michael: 12.28515625, asmatullah: 11, afsar: 11, maribel: 10.85546875, muzammil: 11.7109375 };
const OLD_LEAVE = { sick: 'Medical Leave' };
const OLD_ORDER = ['zafar', 'muzammil', 'ali', 'zamir', 'aisha', 'n.fida', 'aimal', 'mahmood', 'usman', 'ilyas', 'nadeem', 'michael', 'asmatullah', 'afsar', 'maribel'];
function oldModel(S0, month) {
  // the employees in the order of the old sheet; new ones after them
  const nm = oldNames(S0.people.map(p => p.name)), at = i => { const k = OLD_ORDER.indexOf(nm[i].toLowerCase()); return k < 0 ? 99 : k; }, ord = nm.map((_, i) => i).sort((a, b) => at(a) - at(b) || Number(S0.people[a].id || 0) - Number(S0.people[b].id || 0));
  const S = Object.assign({}, S0, { people: ord.map(i => S0.people[i]), days: S0.days.map(d => Object.assign({}, d, { plain: ord.map(i => d.plain[i]) })) });
  const n = S.people.length, D = S.days.length, last = n, T = n + 1, names = ord.map(i => nm[i]), G = '92D050', t = 'thin', m = 'medium', rows = [];
  const A = S.people.map(p => p.fig), C = i => L(i + 1);   // figures of an employee, column letter (A = dates)
  const bd = (j, top, bot) => [j === 0 ? m : t, j === last ? m : t, top, bot];
  const lab = (v, o) => ({ v, s: Object.assign({ h: 'center', bd: bd(0, o.top, o.bot) }, o.s) });
  const row = (label, cell, o) => { const r = { h: o.h, hidden: o.hidden, cells: [lab(label, { top: o.top, bot: o.bot, s: Object.assign({ va: 'center' }, o.ls) })] }; for (let i = 0; i < n; i++) { const c = cell(i, C(i)) || {}; r.cells.push(Object.assign({ v: c.v }, c.f ? { f: c.f } : {}, { s: Object.assign({ h: 'center', va: 'center', bd: bd(i + 1, o.top, o.bot) }, o.s, c.s) })); } if (o.right) r.cells.push(o.right); rows.push(r); return rows.length; };
  // 1 · names
  row('Date', i => ({ v: names[i] }), { h: 15.75, top: m, bot: m, s: { b: 1 }, ls: { b: 1 } });
  // 2 … · the days
  S.days.forEach((d, k) => {
    const off = d.off, r = { h: k === D - 1 ? 15.75 : null, level: 1, cells: [Object.assign({ v: serial(d.date), s: { nf: 'd-mmm', h: 'center', va: 'center', bd: bd(0, t, t) } }, k ? { f: `+A${k + 1}+1` } : {})] };
    if (off) r.cells[0].s.fill = G;
    S.people.forEach((p, i) => { const v = d.plain[i]; r.cells.push({ v: OLD_LEAVE[v.leave] || v.t, s: Object.assign({ b: 1, h: 'center', va: 'center', bd: bd(i + 1, t, t) }, v.leave && (OLD_LEAVE[v.leave] || v.t).length > 9 ? { sz: 9 } : {}, off ? { fill: G } : {}) }); });
    r.cells.push(off ? { v: d.label, s: { h: 'left', va: 'center', over: 1 } } : null); rows.push(r);
  });
  const nz = v => (v ? { v } : { v: null });
  const e = D + 1, R = { tot: e + 1, rate: e + 2, late: e + 3, ot: e + 4, half: e + 5, tot2: e + 6, n: e + 7, sal: e + 9, day: e + 10, days: e + 11, amt: e + 12, o: e + 13, lat: e + 14, fine: e + 15, ded: e + 16, tel: e + 17, adv: e + 18, end: e + 19 }, A$ = `$A$${R.n}`;
  row('Total', (i, c) => (A[i].otH ? { v: A[i].otH } : { v: 0, f: `SUM(${c}2:${c}${e})` }), { h: 15.75, top: m, bot: m, s: { b: 1, color: 'FF0000', va: null }, ls: { b: 1 } });
  row('Rate', (i, c) => ({ v: A[i].sal / S.dim / 10, f: `${c}${R.sal}/${A$}/10` }), { top: null, bot: t, s: { nf: '0.00' }, ls: { va: null } });
  row('Late(s)', i => nz(A[i].lateH), { h: 15.75, top: null, bot: t, s: { nf: '0.00' }, ls: { va: null } });
  row('Over Time', (i, c) => ({ v: A[i].ot, f: `+${c}${R.rate}*${c}${R.tot}` }), { h: 15.75, hidden: true, top: t, bot: t, s: { nf: '0.00' }, ls: { va: null } });
  row('Full/Half Day', () => ({ v: null }), { h: 15.75, hidden: true, top: t, bot: null, s: { nf: '0' }, ls: { va: null } });
  row('Total', (i, c) => ({ v: A[i].ot, f: `+${c}${R.ot}+${c}${R.half}` }), { h: 15.75, top: m, bot: m, s: { b: 1, nf: '0' }, ls: { va: null } });
  rows.push({ cells: [{ v: S.dim, s: { b: 1, color: 'FF0000', h: 'center' } }] }); rows.push({ h: 15.75, cells: [] });
  const sum = (r, v) => ({ v, f: `SUM(B${r}:${C(n - 1)}${r})`, s: { b: 1, nf: '0', h: 'center', va: 'center' } }), tot = k => A.reduce((s, a) => s + a[k], 0);
  row('Salary', i => ({ v: A[i].sal }), { top: m, bot: t, s: { b: 1 }, ls: { b: 1 }, right: sum(R.sal, tot('sal')) });
  row('Rate', (i, c) => ({ v: A[i].sal / S.dim, f: `+${c}${R.sal}/${A$}` }), { top: t, bot: t, s: { nf: '0.00' } });
  row('Days Worked', i => ({ v: A[i].days }), { top: t, bot: t, s: { nf: '0.00', fill: 'ADB9CA' }, ls: { fill: 'ADB9CA' } });
  row('Amount', (i, c) => ({ v: A[i].sal / S.dim * A[i].days, f: `+${c}${R.day}*${c}${R.days}` }), { top: t, bot: t, s: { nf: '0' }, right: sum(R.amt, S.people.reduce((s, p, i) => s + A[i].sal / S.dim * A[i].days, 0)) });
  row('O.T', (i, c) => ({ v: A[i].ot, f: `+${c}${R.tot2}` }), { top: t, bot: t, s: { nf: '0.00', fill: 'AEAAAA' }, ls: { fill: 'AEAAAA' } });
  row('Late', (i, c) => ({ v: A[i].sal / S.dim / 10 * A[i].lateH, f: `${c}${R.rate}*${c}${R.late}` }), { top: t, bot: t, s: { nf: '0.00' }, right: sum(R.lat, S.people.reduce((s, p, i) => s + A[i].sal / S.dim / 10 * A[i].lateH, 0)) });
  row('Fines', i => nz(A[i].fines), { top: t, bot: t, right: sum(R.fine, tot('fines')) });
  row('Deductions', i => nz(A[i].other), { top: t, bot: t });
  row('Phone Bills', i => nz(A[i].phone), { top: t, bot: t, right: sum(R.tel, tot('phone')) });
  row('Advances', i => nz(A[i].adv), { h: 15.75, top: t, bot: null, right: { v: 'Total', s: { b: 1, h: 'center', va: 'center' } } });
  const net = S.people.map((p, i) => { const a = A[i]; return a.sal / S.dim * a.days + a.ot - a.sal / S.dim / 10 * a.lateH - a.other - a.phone - a.adv - a.fines; });
  // the payroll never pays below 0 and may carry a deduction changed by hand: then its own figure is written, not the formula
  row('Total', (i, c) => (Math.abs(net[i] - A[i].net) > .06 ? { v: r2(A[i].net) } : { v: net[i], f: `(+${c}${R.amt}+${c}${R.o})-${c}${R.lat}-${c}${R.ded}-${c}${R.tel}-${c}${R.adv}-${c}${R.fine}` }), { h: 15.75, top: m, bot: m, s: { b: 1, nf: '0' }, ls: { b: 1 }, right: sum(R.end, S.people.reduce((s, p, i) => s + (Math.abs(net[i] - A[i].net) > .06 ? r2(A[i].net) : net[i]), 0)) });
  rows.forEach(r => { r.cells.forEach(c => { if (c && c.s) Object.keys(c.s).forEach(k => c.s[k] == null && delete c.s[k]); }); });
  return { name: `Salary ${MON[+month.slice(5) - 1]} ${month.slice(0, 4)}`, title: `Salary ${FULL[+month.slice(5) - 1]} ${month.slice(0, 4)}`, cols: [12.42578125, ...names.map(q => OLD_W[q.toLowerCase()] || Math.max(9.140625, q.length * 1.15 + 1.5)), 13.28515625], rows, freeze: [0, 1], area: `A1:${L(T)}${rows.length}` };
}

/* ------------------------------ the PRS summary, formatted ------------------------------ */
function newModel(S, month) {
  const n = S.people.length, line = 'B6C2D2', all = ['thin', 'thin', 'thin', 'thin'], rows = [], T = n + 1, B = (o, c) => Object.assign({ bd: all, line, va: 'center', h: 'center', sz: 10 }, o, c);
  const isoff = d => d.off, title = `Attendance & salary summary — ${FULL[+month.slice(5) - 1]} ${month.slice(0, 4)}`;
  const top = (v, s) => { const c = Array(T + 1).fill(null); c[0] = { v, s, span: T + 1 }; return c; };
  rows.push({ h: 22, cells: top(title, { b: 1, sz: 15, color: '0F172A', h: 'left', va: 'center' }) }, { h: 15, cells: top(`Premium Car Rentals · ${S.source} · printed ${S.printed}`, { sz: 9, color: '64748B', h: 'left', va: 'center' }) });
  const longest = Math.max(...S.people.map(p => p.name.split(/\s+/).reduce((l, w) => { const k = l.length - 1; if (l[k] && (l[k] + ' ' + w).length <= 11) l[k] += ' ' + w; else l.push(w); return l; }, []).length), 1);
  rows.push({ h: Math.max(26, longest * 13.5 + 5), cells: ['Date', ...S.people.map(p => p.name), 'Remarks'].map(v => ({ v, s: B({ b: 1, color: 'FFFFFF', fill: '0F172A', line: '334155', wrap: 1, sz: 10 }) })) });
  const KC = { absent: ['FEE2E2', 'B91C1C', 1], unpaid: ['FEE2E2', 'B91C1C', 1], leave: ['EDE9FE', '5B21B6', 1], late: ['FEF3C7', '92400E'], warn: ['FFEDD5', 'C2410C'], join: ['DBEAFE', '1D4ED8', 1], pre: ['F1F5F9', '94A3B8'] };
  S.days.forEach(d => {
    const fill = d.hol ? 'A9D86E' : isoff(d) ? '92D050' : null, base = o => B(Object.assign({}, fill ? { fill } : {}, o));
    rows.push({ cells: [{ v: serial(d.date), s: base({ nf: 'dd-mmm', b: 1, h: 'left' }) }, ...d.cells.map(c => { const k = KC[c.cls]; return { v: c.t || null, s: base(isoff(d) ? { b: 1, color: c.cls === 'worked' ? '14532D' : '1E293B', ...(c.cls === 'worked' ? { fill: 'D9F2B4' } : {}) } : k ? { fill: k[0], color: k[1], b: k[2] } : {}) }; }), { v: d.label || null, s: base({ h: 'left', color: '14532D', b: d.hol ? 1 : 0, sz: 9 }) }] });
  });
  const sec = (a, b) => rows.push({ h: 16, cells: [a, ...Array(n).fill(null), b].map(v => ({ v, s: B({ b: 1, fill: 'E2E8F0', color: '1E293B', h: 'left', sz: 9.5 }) })) });
  const RS = { strong: { b: 1 }, hl: { b: 1, fill: 'BFDBFE' }, total: { b: 1, fill: '0F172A', color: 'FFFFFF', line: '334155', sz: 11 }, info: { i: 1, color: '64748B', fill: 'F8FAFC', sz: 9 }, ot: { b: 1, fill: 'DCFCE7', color: '166534' } };
  const body = (list, money) => list.forEach(r => {
    const st = RS[r.cls] || {}, num = money && !/^days/i.test(r.label), sm = r.sum ? r2(r.cells.reduce((t, c) => t + (c.v || 0), 0)) : null;
    rows.push({ h: r.cls === 'total' ? 19 : null, cells: [{ v: r.label, s: B({ h: 'left', b: 1 }, st) }, ...r.cells.map(c => ({ v: c.v != null ? c.v : c.t || null, s: B({ nf: c.v == null ? 'General' : num ? '#,##0.00' : 'General', color: c.cls === 'neg' ? 'B91C1C' : null }, st) })), { v: sm, s: B({ b: 1, nf: num ? '#,##0.00' : 'General', fill: 'F1F5F9' }, st) }] });
  });
  sec('Attendance', 'Month'); body(S.attRows, false); sec('Pay (AED)', 'Total'); body(S.payRows, true);
  rows.forEach(r => r.cells.forEach(c => { if (c && c.s) Object.keys(c.s).forEach(k => c.s[k] == null && delete c.s[k]); }));
  return { name: `Summary ${MON[+month.slice(5) - 1]} ${month.slice(0, 4)}`, title, cols: [21, ...S.people.map(() => 12.5), 20], rows, freeze: [1, 3], repeat: [1, 3], area: `A1:${L(T)}${rows.length}`, merge: [`A1:${L(T)}1`, `A2:${L(T)}2`], grid: false, margin: .3, paper: n > 16 ? 'a3' : 'a4', center: true };
}
global.PCRSheets = { xlsx, pdf, oldModel, newModel, oldNames, show };
})(typeof window === 'undefined' ? globalThis : window);
