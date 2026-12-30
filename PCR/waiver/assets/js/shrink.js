/* =====================================================================
   PRS · small files (v135) — PCR.Shrink.file(file) → { blob, mime, before, after }
   Receipts of customers are made small on their own phone before they are sent, and the ones stored earlier can be made
   smaller in Rentals → Customer payments. Photo: WebP (JPEG where the browser cannot make WebP), short side at most 1000 px
   (long screenshots keep a readable width). PDF: only when it is large; its pages are drawn again as pictures in a new PDF.
   The result is used only when it is really smaller, otherwise the file stays as it is.
   ===================================================================== */
(function (global) {
'use strict';
const AIM = 140000, src = document.currentScript && document.currentScript.src, BASE = src ? src.replace(/assets\/js\/shrink\.js.*$/, '') : '../';
const enc = (c, t, q) => new Promise(r => c.toBlob(b => r(b && b.type === t ? b : null), t, q));
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); return [c, g]; };
async function best(c, types, aim) {
  let last = null;
  for (const t of types) { for (const q of [0.72, 0.6, 0.5, 0.42]) { const b = await enc(c, t, q); if (!b) break; if (!last || b.size < last.size) last = b; if (b.size <= aim) return b; } if (last) return last; }
  return last;
}
async function photo(blob) {
  const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' }), a = Math.max(bmp.width, bmp.height), b = Math.min(bmp.width, bmp.height);
  const s = Math.min(1, 1000 / b, (a / b > 2.2 ? 4200 : 1500) / a), [c, g] = canvas(bmp.width * s, bmp.height * s); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, c.width, c.height); if (bmp.close) bmp.close();
  return best(c, ['image/webp', 'image/jpeg'], AIM * Math.max(1, c.width * c.height / 1.5e6));
}
let lib = null;
const pdfjs = () => (lib = lib || import(BASE + 'collection-center/js/vendor/pdfjs/pdf.min.js').then(m => { m.GlobalWorkerOptions.workerSrc = BASE + 'collection-center/js/vendor/pdfjs/pdf.worker.min.js'; return m; }).catch(e => { lib = null; throw e; }));
/** a plain PDF, one JPEG on each page, in the size of the original page */
function pdfOf(pages) {
  const te = new TextEncoder(), parts = [], at = []; let n = 0; const add = x => { const u = typeof x === 'string' ? te.encode(x) : x; parts.push(u); n += u.length; }, obj = (i, x) => { at[i] = n; add(`${i} 0 obj\n`); x(); add('\nendobj\n'); };
  add('%PDF-1.4\n'); obj(1, () => add('<</Type/Catalog/Pages 2 0 R>>')); obj(2, () => add(`<</Type/Pages/Count ${pages.length}/Kids[${pages.map((p, i) => `${3 + i * 3} 0 R`).join(' ')}]>>`));
  pages.forEach((p, i) => { const k = 3 + i * 3, w = p.w.toFixed(2), h = p.h.toFixed(2), s = `q ${w} 0 0 ${h} 0 0 cm /I Do Q`;
    obj(k, () => add(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${w} ${h}]/Resources<</XObject<</I ${k + 2} 0 R>>>>/Contents ${k + 1} 0 R>>`)); obj(k + 1, () => add(`<</Length ${s.length}>>\nstream\n${s}\nendstream`));
    obj(k + 2, () => { add(`<</Type/XObject/Subtype/Image/Width ${p.pw}/Height ${p.ph}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${p.data.length}>>\nstream\n`); add(p.data); add('\nendstream'); }); });
  const x = n, c = at.length; add(`xref\n0 ${c}\n0000000000 65535 f \n${at.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${c}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`);
  return new Blob(parts, { type: 'application/pdf' });
}
async function pdf(blob) {
  const doc = await (await pdfjs()).getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise; if (doc.numPages > 6) return null; const pages = [];
  for (let i = 1; i <= doc.numPages; i++) { const pg = await doc.getPage(i), v = pg.getViewport({ scale: 1 }), k = Math.min(3, 1600 / Math.max(v.width, v.height)), vp = pg.getViewport({ scale: k }), [c, g] = canvas(vp.width, vp.height); await pg.render({ canvasContext: g, viewport: vp }).promise;
    const j = await best(c, ['image/jpeg'], AIM); if (!j) return null; pages.push({ w: v.width, h: v.height, pw: c.width, ph: c.height, data: new Uint8Array(await j.arrayBuffer()) }); }
  return pdfOf(pages);
}
async function file(f) {
  const isPdf = f.type === 'application/pdf' || /\.pdf$/i.test(f.name || ''), same = { blob: f, mime: isPdf ? 'application/pdf' : f.type || 'image/jpeg', before: f.size, after: f.size }; let b = null;
  try { b = isPdf ? (f.size > 250000 ? await pdf(f) : null) : await photo(f); } catch (e) { /* a protected PDF, or a photo this browser cannot read: sent as it is */ }
  return b && b.size > 800 && b.size < f.size * (isPdf ? 0.8 : 0.95) ? { blob: b, mime: b.type, before: f.size, after: b.size } : same;
}
global.PCR = global.PCR || {}; global.PCR.Shrink = { file, _pdfOf: pdfOf };
})(window);
