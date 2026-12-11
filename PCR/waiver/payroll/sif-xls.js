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
  const data = stream.slice();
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
  entry('Workbook', 2, FREE, 0, data.length);
  while (dir.length < 512) { const e = new Buf(); for (let i = 0; i < 64; i++) e.u8(0); e.u16(0).u8(0).u8(0).u32(FREE).u32(FREE).u32(FREE); while (e.length < 128) e.u8(0); dir.bytes(e.a); }
  const f = new Buf(); fat.forEach(v => f.u32(v >>> 0));
  return new Uint8Array(h.a.concat(data, dir.a, f.a));
}

function build(o) {
  const r = rows(o);
  return compound(workbookStream(r.grid));
}
const api = { build, rows, HEAD, SCR_HEAD, dU, dT };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
global.PCRSif = api;
})(typeof window !== 'undefined' ? window : globalThis);
