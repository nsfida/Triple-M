/* =====================================================================
   PRS · Salik "Trips Report" file writer  (tools/salik-xls.js, v145)
   ---------------------------------------------------------------------
   Makes the same Excel 97 file as Salik's own ExportTrips.xls: the same records in the same order, the same fonts, colours, borders,
   column widths, hidden columns, row heights, merged cells, logo, print header and totals line. Written record by record, because
   Excel libraries lose the logo and the formats. Check: fed with the trips of a real Salik report it gives back that file, byte for byte.
   T = the parts of the report that never change (styles, logo, page set-up). No trips, no account number.
     PCRSalikXls.build({ rows, account, from, to, now }) -> Uint8Array
     row = { id, date: 'YYYY-MM-DD', time: 'HH:MM:SS', post: 'YYYY-MM-DD', gate, direction, tag, country, emirate, category, code, number, amount, vat }
   ===================================================================== */
(function (global) {
'use strict';
const T = {
  book: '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AAAAwCDgABQAAAAAAPX/IAAA9AAAAAAAAAAAwCDgABQAAAAAAAEAIAAAAAAAAAAAAAAAwCDgABQAAQArAPX/IAAA+AAAAAAAAAAAwCDgABQAAQApAPX/IAAA+AAAAAAAAAAAwCDgABQAAQAsAPX/IAAA+AAAAAAAAAAAwCDgABQAAQAqAPX/IAAA+AAAAAAAAAAAwCDgABQAAQAJAPX/IAAA+AAAAAAAAAAAwCDgABQABQAAAAAACQBAAAAAAAAAAAAAAADgABQABgAAAAAACQBAAAAAAAAAAAAAAADgABQABwAAAAAACABAAAAAAAAAAAAAAADgABQACAAAAAAACQBAAAARAAALBgAAAADgABQAAAAAAAAACAAAAAARAAALBgAAAADgABQACQAAAAAACQBAABEBiwULAAAEDQDgABQAAAAAAAAACAAAABABgAULAAAAAADgABQACgAAAAAACQBAABEBiwULAAAEDQDgABQAAAAAAAAACAAAAAABAAALAAAAAADgABQACQAAAAAACQBAABEBiwULAAAEDgDgABQACgAAAAAACQBAABEBiwULAAAEDgDgABQACwAAAAAACABAABERjwePBwAAAADgABQAAAAAAAAACAAAABARgAePBwAAAADgABQADAAAAAAACwBAAAERCwCLBQAAAADgABQADAAAAAAACwBAAAARAACLBQAAAADgABQAAAAAAAAACAAAAAARAACLBQAAAADgABQADAAAAAAACQBAAAARAACLBQAAAADgABQADQAAAAAACQBAAAERCwCLBQAAAADgABQADQAAAAAACQBAAAARAACLBQAAAADgABQADQAAAAAACQBAABARgAWLBQAAAACTAgQAEIAD/5MCBAARgAb/kwIEABKABP+TAgQAE4AH/5MCBAAAgAD/kwIEABSABf9gAQIAAQCSACIACAAAAAAAICAgAKurjwCpqakAaWlpAMzMuwD///8A09PTAIUAEQDSFAAAAAAJAFZpZXdUcmlwc64BBAABAAEEFwAIAAEAAAAAAAAAGAAbACAAAAELAAAAAQAAAAAAAAc7AAAAAAoAAAD/AOsAWAoPAADwUAoAAAAABvAYAAAAAgQAAAIAAAACAAAAAQAAAAEAAAACAAAAHwAB8PYJAABSAAfw7gkAAAUF0Im3+jLAQzVhU1pjaX3hs/8AygkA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',
  page: 'DQACAAEADAACAGQADwACAAEAEQACAAAAEAAIAPyp8dJNYlA/XwACAAEAKgACAAAAKwACAAAAggACAAEAJQIEAAAA/wCAAAgAAAAAAAAAAACBAAIAwQSDAAIAAACEAAIAAABVAAIACAChACIAAABkAAEAAQABAAAAAAAAAJqZmZmZmck/mpmZmZmZyT8BACgACACamZmZmZnJPykACADGQTnpCRHiPyYACACamZmZmZnJPycACACamZmZmZnJPw==',
  cols: 'fQAMAAAAAADbAA8AAAAAAH0ADAABAAEAAAAPAAAAAAB9AAwAAgACALYNDwAAAAAAfQAMAAMAAwAAAw8AAAAAAH0ADAAEAAQA2wcPAAAAAAB9AAwABQAFACQLDwAAAAAAfQAMAAYABgBJCg8AAAAAAH0ADAAHAAcAAAsPAAAAAAB9AAwACAAIALYADwAAAAAAfQAMAAkACQC2Cg8AAAAAAH0ADAAKAAoAbQYPAAAAAAB9AAwACwALAAAADwAAAAAAfQAMAAwADAAAAA8AAAAAAH0ADAANAA0AAAAPAAAAAAB9AAwADgAOALYEDwAAAAAAfQAMAA8ADwDbBw8AAAAAAH0ADAAQABAASQgPAAAAAAB9AAwAEQARACQJDwAAAAAAfQAMABIAEgAABg8AAAAAAH0ADAATABMAtggPAAAAAAB9AAwAFAAUAG0IDwAAAAAAfQAMABUAFQBJCg8AAAAAAH0ADAAWABYASQsPAAAAAAA=',
  tail: '7ADgAA8AAvDYAAAAEAAI8AgAAAACAAAAAAQAAA8AA/DAAAAADwAE8CgAAAABAAnwEAAAAAAAAAAAAAAAAAAAAAAAAAACAArwCAAAAAAEAAAFAAAADwAE8IgAAACyBArwCAAAAAAEAAAACgAAIwAL8E4AAAAEQQEAAAAFwUIAAAAzADcAZQBiADEANQA3AGMAMgBkADgAMAA0AGYAYwAxAGEAZAA2ADkAOAAxADgANAA4ADgAYwBmADYAOQBkADkAAAAAABDwEgAAAAAAAQAAAAEAAAADAAAEAQAAAQAAEfAAAAAAXQAmABUAEgAIAAEAEWAAAAAAAAAAAAAAAAAHAAIA//8IAAIAAQAAAAAAPgISALwGAAAAAEAAAAAAAAAAAAAAAEEACgAAAAsACwAAAAIAHQAPAAMAAAAAAAABAAAAAAAAAA==',
  end: '7wAGAAAANwAAAAoAAAA='
};
const MAX = 15000;      // more rows need another kind of file container
const un64 = s => { const b = atob(s), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], p2 = n => String(n).padStart(2, '0');
const r2 = n => Math.round((Number(n) || 0) * 100 + 1e-7) / 100;
const dMon = s => `${s.slice(8, 10)} ${MON[+s.slice(5, 7) - 1]} ${s.slice(0, 4)}`, dNum = s => `${s.slice(8, 10)}-${s.slice(5, 7)}-${s.slice(0, 4)}`;
const t12 = s => { const h = +s.slice(0, 2); return `${p2(h % 12 || 12)}:${s.slice(3, 5)}:${s.slice(6, 8) || '00'} ${h < 12 ? 'AM' : 'PM'}`; };

/* ---- bytes ---- */
class Out {
  constructor() { this.a = new Uint8Array(1 << 18); this.n = 0; }
  room(k) { if (this.n + k > this.a.length) { const b = new Uint8Array(Math.max(this.a.length * 2, this.n + k)); b.set(this.a); this.a = b; } }
  raw(u) { this.room(u.length); this.a.set(u, this.n); this.n += u.length; }
  w(...v) { this.room(v.length * 2); for (const x of v) { this.a[this.n++] = x & 255; this.a[this.n++] = (x >>> 8) & 255; } }
  d(...v) { for (const x of v) this.w(x & 0xffff, (x >>> 16) & 0xffff); }
}
const str = s => { s = String(s == null ? '' : s); let wide = false; for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) > 255) { wide = true; break; } return { s, wide, len: 3 + s.length * (wide ? 2 : 1) }; };
function putStr(o, t) { o.w(t.s.length); o.room(1 + t.len); o.a[o.n++] = t.wide ? 1 : 0; for (let i = 0; i < t.s.length; i++) { const c = t.s.charCodeAt(i); o.a[o.n++] = c & 255; if (t.wide) o.a[o.n++] = c >>> 8; } }
const label = (o, r, c, xf, s) => { const t = str(s); o.w(0x204, 6 + t.len, r, c, xf); putStr(o, t); };
const blank = (o, r, c, xf) => o.w(0x201, 6, r, c, xf);
const blanks = (o, r, c, xfs) => o.w(0xbe, 6 + xfs.length * 2, r, c, ...xfs, c + xfs.length - 1);
// a number in the short form of Excel (30 bits); null when it does not fit
const dv = new DataView(new ArrayBuffer(8));
const hi30 = v => { dv.setFloat64(0, v); return dv.getUint32(4) === 0 && (dv.getUint32(0) & 3) === 0 ? dv.getUint32(0) : null; };
function rk(v) { let x = hi30(v); if (x != null) return x; x = hi30(Math.round(v * 100)); return x != null && Math.round(v * 100) / 100 === v ? (x | 1) >>> 0 : null; }
const rkInt = v => (Number.isInteger(v) && Math.abs(v) < 536870911 ? ((v << 2) | 2) >>> 0 : null);
function number(o, r, c, xf, v, k) { if (k != null) { o.w(0x27e, 10, r, c, xf); o.d(k); } else { dv.setFloat64(0, v); o.w(0x203, 14, r, c, xf); o.d(dv.getUint32(4), dv.getUint32(0)); } }
function money3(o, r, xf, v) { const k = v.map(rk); if (k.every(x => x != null)) { o.w(0xbd, 24, r, 20); k.forEach((x, i) => { o.w(xf[i]); o.d(x); }); o.w(22); } else v.forEach((x, i) => number(o, r, 20 + i, xf[i], x, k[i])); }

/* ---- the sheet ---- */
const HEAD = ['Transaction ID', 'Trip Date', null, 'Trip Time', 'Transaction Post Date', 'Toll Gate', null, 'Direction', 'Tag Number', 4, 'Country', 'Emirate', 'Category', 'Code', 'Number', 'Amount (AED)', '5% VAT Amount (AED)', 'Total Amount (AED)\n(Incl. VAT)'];
const TOP = [216, 675, 44, 299, 246, 360, 360, 29, 360, 21, 360, 40, 263, 100, 360];      // heights of the lines above the trips
function workbook(opt) {
  const rows = opt.rows, n = rows.length, last = 15 + n, all = last + 2, o = new Out(), now = opt.now || new Date();
  const sum = k => r2(rows.reduce((t, r) => t + Math.round((Number(r[k]) || 0) * 100), 0) / 100), A = sum('amount'), V = sum('vat'), W = r2(A + V);
  o.raw(un64(T.book));
  o.raw(Uint8Array.from([9, 8, 16, 0, 0, 6, 16, 0, 0xbb, 13, 0xcc, 7, 0xc9, 0xc0, 0, 0, 6, 2, 0, 0].slice(0, 20)));
  const nb = Math.ceil(all / 32), ix = o.n; o.w(0x20b, 16 + nb * 4); o.d(0, 0, all, 0); for (let i = 0; i < nb; i++) o.d(0);
  o.raw(un64(T.page));
  const h12 = `${p2(now.getHours() % 12 || 12)}:${p2(now.getMinutes())}:${p2(now.getSeconds())} ${now.getHours() < 12 ? 'AM' : 'PM'}`;
  const ph = str(`&L&"RTA Light"&8 Run Date/Time: ${p2(now.getDate())}-${p2(now.getMonth() + 1)}-${now.getFullYear()} ${h12} &C&R&"RTA Light"&8Page &P of &N `); o.w(0x15, ph.len); putStr(o, ph);
  o.raw(un64(T.cols));
  o.w(0x200, 14); o.d(0, all); o.w(0, 23, 0);
  const cells = (r) => {
    if (r === 3) return label(o, r, 1, 21, 'Trips Report');
    if (r === 5) return label(o, r, 2, 22, `Account No: ${opt.account}`);
    if (r === 6) return label(o, r, 1, 22, `Trip(s) From ${dNum(opt.from)} To ${dNum(opt.to)}`);
    if (r === 8) return label(o, r, 1, 22, 'Trip(s) Type: All types of trips');
    if (r === 10) return label(o, r, 2, 22, 'All Vehicle(s)');
    if (r === 12) return label(o, r, 2, 23, 'Trips Details');
    if (r === 14) { let c = 2; HEAD.forEach(h => { if (h === 4) { blanks(o, r, c, [25, 25, 25, 25]); c += 4; } else { if (h == null) blank(o, r, c, 25); else label(o, r, c, 24, h); c++; } }); return; }
    if (r > 14 && r < last) {
      const t = rows[r - 15], odd = (r - 15) % 2 === 1, L = odd ? 30 : 26, X = odd ? 31 : 28, tag = /^\d+$/.test(String(t.tag || '')) ? Number(t.tag) : null;
      label(o, r, 2, L, t.id); label(o, r, 3, L, dMon(t.date)); blank(o, r, 4, 27); label(o, r, 5, X, t12(t.time)); label(o, r, 6, X, dMon(t.post)); label(o, r, 7, X, t.gate); blank(o, r, 8, 27); label(o, r, 9, X, t.direction);
      if (tag != null) number(o, r, 10, X, tag, hi30(tag) != null ? hi30(tag) : rkInt(tag)); else if (t.tag) label(o, r, 10, X, t.tag); else blank(o, r, 10, X);
      blanks(o, r, 11, [29, 29, 29, 27]); label(o, r, 15, X, t.country); label(o, r, 16, X, t.emirate); label(o, r, 17, X, t.category); label(o, r, 18, X, t.code); label(o, r, 19, X, t.number);
      return money3(o, r, [X, X, X], [r2(t.amount), r2(t.vat), r2(r2(t.amount) + r2(t.vat))]);
    }
    if (r === last) {
      blanks(o, r, 2, [32, 32, 33, 32, 34, 35, 36]); label(o, r, 9, 34, 'TotalTrips:'); number(o, r, 10, 37, n, rk(n)); blanks(o, r, 11, [36, 36, 36, 36, 37, 34, 34, 34]);
      label(o, r, 19, 38, 'Total Amount (AED):'); money3(o, r, [39, 39, 40], [A, V, W]);
    }
  };
  // blocks of 32 lines: first the heights, then the cells, then the index of the block
  let prev = 0; const rows0 = o.n;      // the index counts from the first line record, as in Salik's file
  for (let b = 0; b < nb; b++) {
    const a = b * 32, z = Math.min(a + 32, all), start = o.n, sizes = [];
    for (let r = a; r < z; r++) { const end = r === all - 1, h = r < 15 ? TOP[r] : r === last ? 359 : end ? 1 : 360; o.w(0x208, 16, r, 0, 22, h, 0, 0, r < 14 || end ? 0x0140 : 0x0100, 15); }
    for (let r = a; r < z; r++) { const s = o.n; cells(r); sizes.push(o.n - s); }
    sizes[0] += (z - a) * 20 + (b ? prev : 1); if (sizes.length % 2) sizes.push(0);
    const at = o.n; o.w(0xd7, 4 + sizes.length * 2); o.d(at - start); o.w(...sizes); prev = o.n - at;
    for (let k = 0, p = ix + 20 + b * 4; k < 4; k++) o.a[p + k] = ((at - rows0) >>> (8 * k)) & 255;
  }
  o.raw(un64(T.tail));
  const m = [[1, 1, 1, 3], [3, 3, 1, 7], [5, 5, 2, 12], [6, 6, 1, 12], [8, 8, 1, 10], [10, 10, 2, 12], [12, 12, 2, 11]];
  for (let r = 14; r <= last; r++) m.push([r, r, 3, 4], [r, r, 7, 8], [r, r, 10, 14]);
  for (let i = 0; i < m.length; i += 1024) { const k = m.slice(i, i + 1024); o.w(0xe5, 2 + k.length * 8, k.length); k.forEach(x => o.w(...x)); }
  o.raw(un64(T.end));
  return o.a.subarray(0, o.n);
}

/* ---- the file container (one stream "Workbook", placed like Salik does) ---- */
function container(wb, now) {
  const S = 512, END = 0xfffffffe, FREE = 0xffffffff, FAT = 0xfffffffd, ns = Math.ceil(wb.length / S); let nf = 1; while (nf * 128 < ns + nf + 1) nf++;
  if (nf > 109) throw new Error('Too many parking trips for one file. Choose a shorter period.');
  const first = nf + 1, out = new Uint8Array(S + (first + ns) * S + 1472), v = new DataView(out.buffer), d4 = (p, x) => v.setUint32(p, x >>> 0, true), d2 = (p, x) => v.setUint16(p, x, true);
  [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1].forEach((x, i) => { out[i] = x; }); d2(24, 0x3e); d2(26, 3); d2(28, 0xfffe); d2(30, 9); d2(32, 6);
  d4(44, nf); d4(48, 1); d4(56, 4096); d4(60, END); d4(64, 0); d4(68, END); d4(72, 0);
  const fs = i => (i ? i + 1 : 0);      // the tables are in sector 0, 2, 3 …; the directory is sector 1
  for (let i = 0; i < 109; i++) d4(76 + i * 4, i < nf ? fs(i) : FREE);
  for (let i = 0; i < nf * 128; i++) d4(S + fs(i >> 7) * S + (i & 127) * 4, i === 1 ? END : i < first ? FAT : i < first + ns - 1 ? i + 1 : i === first + ns - 1 ? END : FREE);
  const dir = (k, name, type, col, child) => { const p = S + S + k * 128; for (let i = 0; i < name.length; i++) d2(p + i * 2, name.charCodeAt(i)); d2(p + 64, name ? (name.length + 1) * 2 : 0); out[p + 66] = type; out[p + 67] = col; d4(p + 68, FREE); d4(p + 72, FREE); d4(p + 76, child); return p; };
  let p = dir(0, 'Root Entry', 5, 0, 1); [0x20, 8, 2, 0, 0, 0, 0, 0, 0xc0, 0, 0, 0, 0, 0, 0, 0x46].forEach((x, i) => { out[p + 80 + i] = x; });
  const ft = now.filetime != null ? BigInt(now.filetime) : (BigInt(now.getTime()) + 11644473600000n) * 10000n; d4(p + 108, Number(ft & 0xffffffffn)); d4(p + 112, Number(ft >> 32n)); d4(p + 116, END);
  p = dir(1, 'Workbook', 2, 1, FREE); d4(p + 116, first); d4(p + 120, wb.length); dir(2, '', 0, 0, FREE); dir(3, '', 0, 0, FREE);
  out.set(wb, S + first * S); return out;
}
function build(opt) {
  if (!opt.rows || !opt.rows.length) throw new Error('There is no parking trip to write.');
  if (opt.rows.length > MAX) throw new Error(`One file holds up to ${MAX.toLocaleString('en-US')} parking trips. Choose a shorter period.`);
  return container(workbook(opt), opt.now || new Date());
}
global.PCRSalikXls = { build, MAX, r2 };
})(typeof window !== 'undefined' ? window : globalThis);
