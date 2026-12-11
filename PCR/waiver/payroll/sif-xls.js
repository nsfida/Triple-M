/* =====================================================================
   PRS · Attendance & Payroll — WPS Salary Information File (SIF) writer (payroll/sif-xls.js, v83)
   ---------------------------------------------------------------------
   Writes the payroll as a real Excel 97-2003 workbook (.xls, BIFF8 in an OLE2 compound file), laid out
   exactly like the company's template "SIF_File_OCt_2026_pcre.xls":
     row 1      18 headers (Record Type … Leave Encashment) — Arial 10 bold, yellow fill, centred, wrapped
     rows 2..n  one EDR row per employee — Arial 10, thin borders, right aligned (name left aligned);
                IDs / codes / dates / days are text cells, amounts are number cells; Medical Allowance and
                Leave Encashment are left empty when 0 (as in the template)
     next row   SCR headers (Record Type … Employer Reference) — bold, yellow
     next row   SCR: MOL company no., routing bank code, file creation date (DD-Mon-YYYY) and time (HHMM),
                salary month (Mon), EDR count, total salary (Σ fixed + variable), currency
   Same column widths and row heights as the template. "Income Variable Component" = the sum of the 7
   allowances (as in every row of the template). No formulas (the template has none).
   Usage: PCRSif.build({ lines, scr }) → Uint8Array (the .xls file);  PCRSif.rows(…) → the cell grid.
   ===================================================================== */
(function (global) {
'use strict';

const HEAD = ['Record Type', 'Employee Unique ID', 'Employee Name', 'Routing Code', 'Employee Account with Agent', 'Pay Start Date', 'Pay End Date',
  'Days in Period', 'Income Fixed Component', 'Income Variable Component', 'Days on leave for period', 'Housing Allowance', 'Conveyance Allowance',
  'Medical Allowance', 'Annual Passage Allowance', 'Overtime Allowance', 'Other Allowance', 'Leave Encashment'];
const SCR_HEAD = ['Record Type', 'MOL Company Number', 'Routing Bank Code', 'File Creation Date', 'File Creation Time', 'Salary Month', 'EDR Count',
  'Total Salary', 'Payment Currency', 'Employer Reference'];
const COL_W = [7765, 8846, 8817, 8931, 9443, 8192, 8021, 6883, 7054, 7680, 8704, 3470, 3413, 3100, 2673, 3072, 3413, 3185];
const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
const pad = n => String(n).padStart(2, '0');
// 2026-10-01 → 01-OCT-2026 (EDR dates are upper case in the template); the SCR creation date is "01-Nov-2026"
const dU = iso => { const [y, m, d] = String(iso).slice(0, 10).split('-'); return `${d}-${MON[+m - 1]}-${y}`; };
const dT = iso => { const [y, m, d] = String(iso).slice(0, 10).split('-'); const s = MON[+m - 1]; return `${d}-${s[0]}${s.slice(1).toLowerCase()}-${y}`; };

/** the cell grid: [[{v, t:'s'|'n'|'b', st}]] — st = style key */
function rows(o) {
  const L = o.lines || [], scr = o.scr || {};
  const out = [HEAD.map((h, i) => ({ v: h, t: 's', st: i === 8 || i === 9 ? 'h2' : 'h' }))];
  let total = 0;
  L.forEach(l => {
    const variable = r2(Number(l.housing) + Number(l.conveyance) + Number(l.medical) + Number(l.annual_passage) + Number(l.overtime) + Number(l.other) + Number(l.leave_encashment));
    total = r2(total + r2(l.fixed) + variable);
    const num = v => ({ v: r2(v), t: 'n', st: 'dn' }), opt = v => (Number(v) ? num(v) : { t: 'b', st: 'dn' });
    out.push([{ v: l.record_type || 'EDR', t: 's', st: 'd' }, { v: l.emp_uid, t: 's', st: 'd' }, { v: l.name, t: 's', st: 'dname' }, { v: String(l.routing_code), t: 's', st: 'd' },
      { v: String(l.account), t: 's', st: 'd' }, { v: dU(l.pay_start), t: 's', st: 'dtxt' }, { v: dU(l.pay_end), t: 's', st: 'dtxt' }, { v: String(l.days_in_period), t: 's', st: 'd' },
      { v: r2(l.fixed), t: 'n', st: 'd2' }, { v: variable, t: 'n', st: 'd2' }, { v: String(l.days_on_leave || 0), t: 's', st: 'd' },
      num(l.housing), num(l.conveyance), opt(l.medical), num(l.annual_passage), num(l.overtime), num(l.other), opt(l.leave_encashment)]);
  });
  out.push(SCR_HEAD.map((h, i) => ({ v: h, t: 's', st: ['sh', 'sh0', 'sh', 'sh0', 'shtxt', 'shtxt', 'sh', 'sh', 'sh2', 'sh2'][i] })).concat([{ t: 'b', st: 'sh' }]));
  const now = scr.created_at ? new Date(scr.created_at) : new Date();
  out.push([{ v: 'SCR', t: 's', st: 's' }, { v: String(scr.mol_company_no || ''), t: 's', st: 'stxt' }, { v: String(scr.routing_code || ''), t: 's', st: 'sbd' },
    { v: scr.file_date || dT(`${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`), t: 's', st: 'stxt' },
    { v: scr.file_time || `${pad(now.getHours())}${pad(now.getMinutes())}`, t: 's', st: 'stxt' },
    { v: scr.salary_month || (L[0] ? MON[+String(L[0].pay_start).slice(5, 7) - 1][0] + MON[+String(L[0].pay_start).slice(5, 7) - 1].slice(1).toLowerCase() : ''), t: 's', st: 'stxt' },
    { v: L.length, t: 'n', st: 'stxt' }, { v: total, t: 'n', st: 's2' }, { v: scr.currency || 'AED', t: 's', st: 's2' }, { t: 'b', st: 's2' }, { t: 'b', st: 's' }]);
  return { grid: out, total, count: L.length };
}

/* ---------- BIFF8 ---------- */
// styles → XF index (16 + position). Font 0 = Arial 10, font 5 = Arial 10 bold. Formats: 0 General, 1 "0", 2 "0.00", 49 "@"
const STYLES = {
  h: { font: 5, fmt: 0, hal: 2, val: 1, wrap: 1, fill: 13 }, h2: { font: 5, fmt: 2, hal: 2, val: 1, wrap: 1, fill: 13 },
  d: { font: 0, fmt: 0, hal: 3, val: 2, border: 1 }, dname: { font: 0, fmt: 49, hal: 1, val: 2, border: 1 }, dtxt: { font: 0, fmt: 49, hal: 3, val: 2, border: 1 },
  d2: { font: 0, fmt: 2, hal: 3, val: 2, border: 1 }, dn: { font: 0, fmt: 0, hal: 3, val: 2, border: 1 },
  sh: { font: 5, fmt: 0, hal: 3, val: 2, fill: 13 }, sh0: { font: 5, fmt: 1, hal: 3, val: 2, fill: 13 }, shtxt: { font: 5, fmt: 49, hal: 3, val: 2, fill: 13 }, sh2: { font: 5, fmt: 2, hal: 3, val: 2, fill: 13 },
  s: { font: 0, fmt: 0, hal: 3, val: 2 }, stxt: { font: 0, fmt: 49, hal: 3, val: 2 }, sbd: { font: 0, fmt: 0, hal: 3, val: 2, border: 1 }, s2: { font: 0, fmt: 2, hal: 3, val: 2 }
};
const SKEYS = Object.keys(STYLES);

class Buf {
  constructor() { this.a = []; }
  u8(v) { this.a.push(v & 255); return this; }
  u16(v) { this.a.push(v & 255, (v >>> 8) & 255); return this; }
  u32(v) { this.u16(v & 0xffff); this.u16((v >>> 16) & 0xffff); return this; }
  f64(v) { const b = new ArrayBuffer(8); new DataView(b).setFloat64(0, v, true); this.a.push(...new Uint8Array(b)); return this; }
  bytes(x) { for (const v of x) this.a.push(v); return this; }
  get length() { return this.a.length; }
}
const rec = (out, type, body) => { const b = body instanceof Buf ? body.a : body; out.u16(type).u16(b.length).bytes(b); };
const wide = s => [...String(s)].some(c => c.charCodeAt(0) > 255);
// XLUnicodeString with 16-bit length (SST entries)
function ustr16(s) {
  s = String(s); const b = new Buf().u16(s.length);
  if (wide(s)) { b.u8(1); for (let i = 0; i < s.length; i++) b.u16(s.charCodeAt(i)); } else { b.u8(0); for (let i = 0; i < s.length; i++) b.u8(s.charCodeAt(i)); }
  return b.a;
}
// short string with 8-bit length (FONT, BOUNDSHEET)
function ustr8(s) {
  s = String(s); const b = new Buf().u8(s.length);
  if (wide(s)) { b.u8(1); for (let i = 0; i < s.length; i++) b.u16(s.charCodeAt(i)); } else { b.u8(0); for (let i = 0; i < s.length; i++) b.u8(s.charCodeAt(i)); }
  return b.a;
}
function font(bold) { const b = new Buf().u16(200).u16(bold ? 1 : 0).u16(0x7fff).u16(bold ? 700 : 400).u16(0).u8(0).u8(0).u8(0).u8(0); b.bytes(ustr8('Arial')); return b; }
function xf(s, style) {
  const b = new Buf();
  b.u16(s.font || 0).u16(s.fmt || 0);
  b.u16(style ? 0xfff5 : 0x0001);                                // style XF: locked + style + parent 0xFFF; cell XF: locked, parent 0
  b.u8((s.hal || 0) | ((s.wrap ? 1 : 0) << 3) | ((s.val == null ? 2 : s.val) << 4));
  b.u8(0); b.u8(0);
  b.u8(style ? 0 : 0xfc);                                          // cell XF: every attribute is its own
  const bd = s.border ? 1 : 0, ic = s.border ? 64 : 0;
  b.u32((bd) | (bd << 4) | (bd << 8) | (bd << 12) | (ic << 16) | (ic << 23));
  const fls = s.fill ? 1 : 0;
  b.u32((ic) | (ic << 7) | (fls << 26));
  b.u16(s.fill ? (s.fill | (64 << 7)) : (64 | (65 << 7)));
  return b;
}

function workbookStream(grid) {
  // shared strings
  const sst = [], idx = new Map(); let total = 0;
  grid.forEach(r => r.forEach(c => { if (c && c.t === 's') { total++; if (!idx.has(c.v)) { idx.set(c.v, sst.length); sst.push(c.v); } } }));
  const g = new Buf();
  rec(g, 0x0809, new Buf().u16(0x0600).u16(0x0005).u16(0x0DBB).u16(0x07CC).u32(0x41).u32(0x06));   // BOF workbook globals
  rec(g, 0x00E1, new Buf().u16(0x04B0));                                                              // INTERFACEHDR
  rec(g, 0x00C1, new Buf().u16(0));                                                                    // MMS
  rec(g, 0x00E2, []);                                                                                  // INTERFACEEND
  rec(g, 0x0042, new Buf().u16(0x04B0));                                                               // CODEPAGE (UTF-16)
  rec(g, 0x0161, new Buf().u16(0));                                                                    // DSF
  rec(g, 0x0019, new Buf().u16(0)); rec(g, 0x0012, new Buf().u16(0)); rec(g, 0x0013, new Buf().u16(0)); // WINDOWPROTECT, PROTECT, PASSWORD
  rec(g, 0x003D, new Buf().u16(0x0168).u16(0x00B4).u16(0x4290).u16(0x2328).u16(0x0038).u16(0).u16(0).u16(1).u16(0x0258)); // WINDOW1
  rec(g, 0x0040, new Buf().u16(0));                                                                    // BACKUP
  rec(g, 0x008D, new Buf().u16(0));                                                                    // HIDEOBJ
  rec(g, 0x0022, new Buf().u16(0)); rec(g, 0x000E, new Buf().u16(1)); rec(g, 0x01B7, new Buf().u16(0)); rec(g, 0x00DA, new Buf().u16(0)); // DATEMODE, PRECISION, REFRESHALL, BOOKBOOL
  [false, false, false, false, true].forEach(b => rec(g, 0x0031, font(b)));                           // fonts 0-3 Arial, 5 Arial bold (4 is skipped by Excel)
  for (let i = 0; i < 15; i++) rec(g, 0x00E0, xf({ font: 0, fmt: 0, val: 2 }, true));                // 15 style XFs
  rec(g, 0x00E0, xf({ font: 0, fmt: 0, val: 2 }, false));                                             // XF 15: default cell
  SKEYS.forEach(k => rec(g, 0x00E0, xf(STYLES[k], false)));                                           // XF 16+: the template's styles
  rec(g, 0x0293, new Buf().u16(0x8000).u8(0).u8(0xff));                                                // STYLE Normal
  const bsPos = g.length;
  rec(g, 0x0085, new Buf().u32(0).u16(0).bytes(ustr8('Sheet1')));                                     // BOUNDSHEET (offset patched below)
  rec(g, 0x008C, new Buf().u16(971).u16(971));                                                         // COUNTRY: UAE
  // SST (+ CONTINUE when needed; a new CONTINUE always starts at a string boundary)
  const head = new Buf().u32(total).u32(sst.length).a;
  let cur = head.slice(), recs = [], first = true;
  sst.forEach(s => { const e = ustr16(s); if (cur.length + e.length > 8224) { recs.push([first ? 0x00FC : 0x003C, cur]); first = false; cur = []; } cur.push(...e); });
  recs.push([first ? 0x00FC : 0x003C, cur]);
  recs.forEach(([t, b]) => rec(g, t, b));
  rec(g, 0x000A, []);                                                                                  // EOF globals
  // sheet
  const sheetPos = g.length;
  const s = new Buf();
  const nRows = grid.length, nCols = Math.max(...grid.map(r => r.length));
  rec(s, 0x0809, new Buf().u16(0x0600).u16(0x0010).u16(0x0DBB).u16(0x07CC).u32(0x41).u32(0x06));    // BOF worksheet
  rec(s, 0x000D, new Buf().u16(1)); rec(s, 0x000C, new Buf().u16(100)); rec(s, 0x000F, new Buf().u16(1)); rec(s, 0x0011, new Buf().u16(0));
  rec(s, 0x0010, new Buf().f64(0.001)); rec(s, 0x005F, new Buf().u16(1)); rec(s, 0x002A, new Buf().u16(0)); rec(s, 0x002B, new Buf().u16(0));
  rec(s, 0x0082, new Buf().u16(0)); rec(s, 0x0080, new Buf().u16(0).u16(0).u16(0).u16(0));
  rec(s, 0x0225, new Buf().u16(0).u16(255));                                                           // DEFAULTROWHEIGHT
  rec(s, 0x0081, new Buf().u16(0x04C1));                                                               // WSBOOL
  COL_W.forEach((w, i) => rec(s, 0x007D, new Buf().u16(i).u16(i).u16(w).u16(15).u16(0).u16(0)));      // COLINFO
  rec(s, 0x0200, new Buf().u32(0).u32(nRows).u16(0).u16(nCols).u16(0));                               // DIMENSIONS
  const height = r => r === 0 ? 792 : r >= nRows - 2 ? 255 : 240;
  grid.forEach((r, ri) => rec(s, 0x0208, new Buf().u16(ri).u16(0).u16(r.length).u16(height(ri)).u16(0).u16(0).u16(0x0140).u16(15)));
  grid.forEach((r, ri) => r.forEach((c, ci) => {
    const x = 16 + SKEYS.indexOf(c.st);
    if (c.t === 's') rec(s, 0x00FD, new Buf().u16(ri).u16(ci).u16(x).u32(idx.get(c.v)));
    else if (c.t === 'n') rec(s, 0x0203, new Buf().u16(ri).u16(ci).u16(x).f64(Number(c.v)));
    else rec(s, 0x0201, new Buf().u16(ri).u16(ci).u16(x));
  }));
  rec(s, 0x023E, new Buf().u16(0x06B6).u16(0).u16(0).u16(0x40).u16(0).u16(0).u16(0).u32(0));         // WINDOW2
  rec(s, 0x000A, []);                                                                                   // EOF
  const all = g.a.concat(s.a);
  // patch BOUNDSHEET offset (record header 4 bytes, then lbPlyPos)
  [0, 1, 2, 3].forEach(i => { all[bsPos + 4 + i] = (sheetPos >>> (8 * i)) & 255; });
  return all;
}

/* ---------- OLE2 compound file (one stream "Workbook") ---------- */
function compound(stream) {
  const data = stream.slice(), realSize = Math.max(stream.length, 4096);   // v91: the real stream size (no zero padding read as records)
  while (data.length < 4096) data.push(0);                    // below 4096 bytes a stream would go to the mini stream
  while (data.length % 512) data.push(0);
  const nData = data.length / 512, nDir = 1;
  let nFat = 1; while (nFat * 128 < nData + nDir + nFat) nFat++;
  if (nFat > 109) throw new Error('The payroll file is too large.');
  const FREE = 0xFFFFFFFF, END = 0xFFFFFFFE, FATSECT = 0xFFFFFFFD;
  const fat = new Array(nFat * 128).fill(FREE);
  for (let i = 0; i < nData; i++) fat[i] = i === nData - 1 ? END : i + 1;
  fat[nData] = END;                                            // directory
  for (let i = 0; i < nFat; i++) fat[nData + nDir + i] = FATSECT;
  const h = new Buf();
  h.bytes([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1]).bytes(new Array(16).fill(0)).u16(0x003E).u16(0x0003).u16(0xFFFE).u16(9).u16(6)
    .bytes(new Array(6).fill(0)).u32(0).u32(nFat).u32(nData).u32(0).u32(4096).u32(END).u32(0).u32(END).u32(0);
  for (let i = 0; i < 109; i++) h.u32(i < nFat ? nData + nDir + i : FREE);
  const dir = new Buf();
  const entry = (name, type, child, start, size) => {
    const nm = new Buf(); for (const ch of name) nm.u16(ch.charCodeAt(0)); nm.u16(0); while (nm.length < 64) nm.u8(0);
    dir.bytes(nm.a).u16((name.length + 1) * 2).u8(type).u8(1).u32(FREE).u32(FREE).u32(child).bytes(new Array(16).fill(0)).u32(0)
      .bytes(new Array(16).fill(0)).u32(start).u32(size).u32(0);
  };
  entry('Root Entry', 5, 1, END, 0);
  entry('Workbook', 2, FREE, 0, realSize);
  while (dir.length < 512) { const e = new Buf(); for (let i = 0; i < 64; i++) e.u8(0); e.u16(0).u8(0).u8(0).u32(FREE).u32(FREE).u32(FREE); while (e.length < 128) e.u8(0); dir.bytes(e.a); }
  const f = new Buf(); fat.forEach(v => f.u32(v >>> 0));
  return new Uint8Array(h.a.concat(data, dir.a, f.a));
}

function build(o) {
  const r = rows(o);
  return compound(workbookStream(r.grid));
}

/* =====================================================================
   v91 · Bank report from the bank's own file (payroll/sif-template.js): same fonts, colours, borders, widths,
   heights, comments, print settings and the Total Salary formula — only the cells are written.
   Template layout (0-based rows): 0 header · 1..12 EDR · 13 SCR header · 14 SCR · 15..23 formatted empty rows ·
   24..34 empty rows. With N employees everything from row 13 on moves by N − 12 rows, as when Excel inserts or
   deletes rows above the SCR header (the comments of the SCR header and the formula move with it).
   ===================================================================== */
const b64 = t => { const bin = typeof atob === 'function' ? atob(t) : Buffer.from(t, 'base64').toString('binary'); const a = new Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return a; };
const u16at = (a, i) => a[i] | (a[i + 1] << 8);
const put16 = (a, i, v) => { a[i] = v & 255; a[i + 1] = (v >>> 8) & 255; };
const put32 = (a, i, v) => { for (let k = 0; k < 4; k++) a[i + k] = (v >>> (8 * k)) & 255; };
const f64b = v => { const b = new ArrayBuffer(8); new DataView(b).setFloat64(0, v, true); return [...new Uint8Array(b)]; };
// RK number (exact only), in the order Excel tries it: truncated double, truncated double ×100, integer, integer ×100
function rkOf(v) {
  const hiLo = x => { const dv = new DataView(new ArrayBuffer(8)); dv.setFloat64(0, x, true); return [dv.getUint32(4, true), dv.getUint32(0, true)]; };
  let [hi, lo] = hiLo(v);
  if (lo === 0 && (hi & 3) === 0) return hi >>> 0;
  const c = v * 100;
  if (Math.abs(Math.round(c) - c) < 1e-9) { [hi, lo] = hiLo(Math.round(c)); if (lo === 0 && (hi & 3) === 0) return (hi | 1) >>> 0; }
  if (Number.isInteger(v) && Math.abs(v) < 0x1fffffff) return ((v << 2) | 2) >>> 0;
  const ci = Math.round(c);
  if (Math.abs(ci - c) < 1e-9 && Math.abs(ci) < 0x1fffffff) return ((ci << 2) | 3) >>> 0;
  return null;
}
// the template's cell styles (XF index) per column
const XF = {
  head: [63, 63, 63, 63, 63, 63, 63, 63, 77, 77, 63, 63, 63, 63, 63, 63, 63, 63],
  edr: [71, 71, 76, 71, 71, 72, 72, 70, 78, 78, 71, 70, 70, 70, 70, 70, 70, 70],
  scrHead: [67, 68, 67, 68, 69, 69, 67, 67, 79, 79, 67],
  scr: [66, 75, 71, 74, 74, 74, 74, 80, 80, 80, 73],
  trail: [62, 62, 62, 62, 62, 62, 62, 62, 81, 81, 62]
};

// a payroll line → the 18 EDR values; deductions come off the Income Fixed Component first (then the allowances
// from the last column back), so Fixed + Variable = the net salary that is paid
const ALLOW_ORDER = ['leave_encashment', 'other', 'overtime', 'annual_passage', 'medical', 'conveyance', 'housing'];
function netParts(l) {
  const p = { fixed: r2(l.fixed) }; ['housing', 'conveyance', 'medical', 'annual_passage', 'overtime', 'other', 'leave_encashment'].forEach(k => { p[k] = r2(l[k]); });
  let d = Math.min(r2(l.deduction), r2(p.fixed + ALLOW_ORDER.reduce((t, k) => t + p[k], 0)));
  const take = k => { const x = Math.min(p[k], d); p[k] = r2(p[k] - x); d = r2(d - x); };
  if (d > 0) take('fixed');
  ALLOW_ORDER.forEach(k => { if (d > 0) take(k); });
  p.variable = r2(p.housing + p.conveyance + p.medical + p.annual_passage + p.overtime + p.other + p.leave_encashment);
  p.net = r2(p.fixed + p.variable);
  return p;
}
function bankGrid(o) {
  const L = o.lines || [], scr = o.scr || {};
  const S = v => ({ t: 's', v: String(v == null ? '' : v) }), N = v => ({ t: 'n', v: r2(v) }), B = { t: 'b' };
  const grid = [HEAD.map(S)];
  let total = 0;
  L.forEach(l => {
    const p = netParts(l); total = r2(total + p.net);
    grid.push([S(l.record_type || 'EDR'), S(l.emp_uid), S(l.name), S(l.routing_code), S(l.account), S(dU(l.pay_start)), S(dU(l.pay_end)), S(l.days_in_period),
      N(p.fixed), N(p.variable), S(l.days_on_leave || 0), N(p.housing), N(p.conveyance), p.medical ? N(p.medical) : B, N(p.annual_passage), N(p.overtime), N(p.other),
      p.leave_encashment ? N(p.leave_encashment) : B]);
  });
  grid.push(SCR_HEAD.map(S).concat([B]));
  const now = scr.created_at ? new Date(scr.created_at) : new Date();
  const mon = L[0] ? MON[+String(L[0].pay_start).slice(5, 7) - 1] : '';
  grid.push([S('SCR'), S(scr.mol_company_no || ''), S(scr.routing_code || ''), S(scr.file_date || dT(`${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`)),
    S(scr.file_time || `${pad(now.getHours())}${pad(now.getMinutes())}`), S(scr.salary_month || (mon ? mon[0] + mon.slice(1).toLowerCase() : '')),
    N(L.length), { t: 'f', v: total }, S(scr.currency || 'AED'), B, B]);
  return { grid, total, count: L.length };
}
function buildBank(o) {
  const T = global.PCRSifTemplate;
  if (!T) throw new Error('The bank template (payroll/sif-template.js) is not loaded.');
  const { grid, total } = bankGrid(o);
  const n = grid.length - 3, delta = n - 12;               // EDR rows; template has 12
  const hdrRow = n + 1;                                   // SCR header row (0-based)
  const mv = r => r >= 13 ? r + delta : (delta < 0 && r >= 13 + delta ? 13 + delta : r);
  // ---- shared strings (in order of first use)
  const sst = [], idx = new Map(); let sstTotal = 0;
  grid.forEach(r => r.forEach(c => { if (c.t === 's') { sstTotal++; if (!idx.has(c.v)) { idx.set(c.v, sst.length); sst.push(c.v); } } }));
  const out = new Buf();
  const recAt = (type, body) => { const at = out.length; rec(out, type, body); return at; };
  // ---- workbook globals
  let bsAt = -1;
  T.glob.forEach(g => {
    if (g[0] === 'SST') {
      const chunks = []; let cur = new Buf().u32(sstTotal).u32(sst.length).a, starts = [];
      const pos = [];                                       // [chunk index, offset in chunk data] for each string
      sst.forEach(str => { const e = ustr16(str); if (cur.length + e.length > 8224) { chunks.push(cur); cur = []; } pos.push([chunks.length, cur.length]); cur = cur.concat(e); });
      chunks.push(cur);
      chunks.forEach((c, i) => { starts.push(out.length); rec(out, i === 0 ? 0x00FC : 0x003C, c); });
      const dsst = Math.max(8, Math.ceil(sst.length / 128)), ext = new Buf().u16(dsst);
      for (let i = 0; i < sst.length; i += dsst) { const [ci, off] = pos[i]; ext.u32(starts[ci] + 4 + off).u16(4 + off).u16(0); }
      rec(out, 0x00FF, ext);
      return;
    }
    const body = b64(g[1]);
    const at = recAt(g[0], body);
    if (g[0] === 0x0085) bsAt = at;
  });
  // ---- worksheet
  const sheetAt = out.length;
  put32(out.a, bsAt + 4, sheetAt);                         // BOUNDSHEET.lbPlyPos
  // rows: the template's ROW records, moved
  const R = T.rows, rowRecs = [];
  const protoRow = (src, r) => { const b = b64(R[src]); put16(b, 0, r); return b; };
  rowRecs.push([0, protoRow(0, 0)]);
  for (let i = 1; i <= n; i++) rowRecs.push([i, protoRow(1, i)]);
  rowRecs.push([hdrRow, protoRow(13, hdrRow)], [hdrRow + 1, protoRow(14, hdrRow + 1)]);
  for (let t = 15; t <= 34; t++) rowRecs.push([t + delta, protoRow(t, t + delta)]);
  const lastRow = 34 + delta;
  // cells per row
  const cellsOf = new Map();
  const xfRow = ri => ri === 0 ? XF.head : ri <= n ? XF.edr : ri === hdrRow ? XF.scrHead : XF.scr;
  grid.forEach((row, ri) => {
    const xs = xfRow(ri), recs = [];
    for (let ci = 0; ci < row.length;) {
      const c = row[ci], x = xs[ci];
      if (c.t === 's') { recs.push([0x00FD, new Buf().u16(ri).u16(ci).u16(x).u32(idx.get(c.v)).a]); ci++; continue; }
      if (c.t === 'f') {
        const f = b64(T.formula);
        if (f[38] !== 0x44) throw new Error('Unexpected template formula.');
        put16(f, 0, ri); put16(f, 2, ci); put16(f, 4, x); f64b(total).forEach((v, k) => { f[6 + k] = v; }); put16(f, 39, hdrRow);
        recs.push([0x0006, f]); ci++; continue;
      }
      if (c.t === 'b') {
        let j = ci; while (j < row.length && row[j].t === 'b') j++;
        if (j - ci === 1) recs.push([0x0201, new Buf().u16(ri).u16(ci).u16(x).a]);
        else { const b = new Buf().u16(ri).u16(ci); for (let k = ci; k < j; k++) b.u16(xs[k]); b.u16(j - 1); recs.push([0x00BE, b.a]); }
        ci = j; continue;
      }
      // numbers: runs of RK values → MULRK (as Excel writes them), otherwise RK / NUMBER
      let j = ci; while (j < row.length && row[j].t === 'n' && rkOf(row[j].v) != null) j++;
      if (j - ci >= 2) { const b = new Buf().u16(ri).u16(ci); for (let k = ci; k < j; k++) b.u16(xs[k]).u32(rkOf(row[k].v)); b.u16(j - 1); recs.push([0x00BD, b.a]); ci = j; continue; }
      const rk = rkOf(c.v);
      if (rk != null) recs.push([0x027E, new Buf().u16(ri).u16(ci).u16(x).u32(rk).a]);
      else recs.push([0x0203, new Buf().u16(ri).u16(ci).u16(x).f64(c.v).a]);
      ci++;
    }
    cellsOf.set(ri, recs);
  });
  // the formatted empty rows under the SCR (template rows 15..23)
  for (let t = 15; t <= 23; t++) { const ri = t + delta, b = new Buf().u16(ri).u16(0); XF.trail.forEach(x => b.u16(x)); b.u16(XF.trail.length - 1); cellsOf.set(ri, [[0x00BE, b.a]]); }
  let indexAt = -1, defColAt = -1; const dbcells = [];
  const nBlocks = Math.ceil((lastRow + 1) / 32);
  T.sheet.forEach(g => {
    if (g[0] === 'INDEX') { indexAt = recAt(0x020B, new Array(16 + 4 * nBlocks).fill(0)); return; }
    if (g[0] === 'DIMENSIONS') { recAt(0x0200, new Buf().u32(0).u32(lastRow + 1).u16(0).u16(18).u16(0).a); return; }
    if (g[0] === 'CELLS') {
      for (let bk = 0; bk < nBlocks; bk++) {
        const blk = rowRecs.filter(([r]) => Math.floor(r / 32) === bk).sort((a, b) => a[0] - b[0]);
        if (!blk.length) continue;
        const firstRowAt = out.length; blk.forEach(([, b]) => rec(out, 0x0208, b));
        // DBCELL as Excel writes it: the first offset is from the 2nd ROW record to where row 1's cells start,
        // then each row's start minus the previous row's start (0 for further rows without cells)
        const base = firstRowAt + 20, starts = [];
        blk.forEach(([r]) => { starts.push(out.length); (cellsOf.get(r) || []).forEach(([t, b]) => rec(out, t, b)); });
        const dbAt = out.length, db = new Buf().u32(dbAt - firstRowAt);
        starts.forEach((st, i) => db.u16(i === 0 ? st - base : st - starts[i - 1]));
        rec(out, 0x00D7, db); dbcells.push(dbAt);
      }
      return;
    }
    const body = b64(g[1]);
    if (g[0] === 0x00EC) {                                   // drawing: move the comment boxes with their rows
      for (let i = 0; i + 26 <= body.length; i++) if (body[i] === 0 && body[i + 1] === 0 && body[i + 2] === 0x10 && body[i + 3] === 0xF0 && u16at(body, i + 4) === 18) {
        put16(body, i + 14, mv(u16at(body, i + 14))); put16(body, i + 22, mv(u16at(body, i + 22)));
      }
    }
    if (g[0] === 0x001C) put16(body, 0, mv(u16at(body, 0)));  // NOTE (comment) row
    if (g[0] === 0x0055) defColAt = out.length;              // DEFCOLWIDTH (INDEX.ibXF)
    rec(out, g[0], body);
  });
  // INDEX: rows used + where DEFCOLWIDTH and each DBCELL are
  if (indexAt >= 0) { const a = out.a, b = indexAt + 4; put32(a, b, 0); put32(a, b + 4, 0); put32(a, b + 8, lastRow + 1); put32(a, b + 12, defColAt); dbcells.forEach((p, i) => put32(a, b + 16 + 4 * i, p)); }
  return compound(out.a);
}
const bankRows = o => bankGrid(o);
const api = { build, buildBank, bankRows, netParts, rows, HEAD, SCR_HEAD, dU, dT };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
global.PCRSif = api;
})(typeof window !== 'undefined' ? window : globalThis);
