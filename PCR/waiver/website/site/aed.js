/* =====================================================================
   The UAE Dirham symbol: one module for PRS, the website and every PDF  (website/site/aed.js, v146)
   ---------------------------------------------------------------------
   On the screen an amount is   <aed-amt><aed-sym>AED</aed-sym> 1,500.00</aed-amt>
   The text stays "AED 1,500.00": screen readers, copy and paste, exports and programs that read the text get the currency code.
   The eye sees the official symbol (SVG of the Central Bank of the UAE, path unchanged) as a mask in the colour of the text: as high as the
   digits, on their line, never on another line than the amount. Without mask support, or without this style, "AED 1,500.00" is shown.
     amt(x)      x = amount as text or HTML ("1,500.00", "<b>1,500</b>") -> symbol + amount          (HTML)
     html(n)     number -> symbol + 1,500.00   · text(n)  number -> AED 1,500.00 (messages, exports, titles of fields)
     SYM         the symbol alone, for labels: Amount (SYM)
     mark(html)  puts the symbol into finished HTML or escaped text wherever AED stands at an amount, or as a unit "(AED)".
                 Only text is changed: never tags, attributes, options, text fields, scripts. o.label: also "Total AED" at the end of a label.
     put(el, t)  the same as el.textContent = t, with the symbol.
     pdf(lib)    teaches jsPDF the symbol, for all documents made afterwards; no layout changes (the symbol is narrower than "AED").
                 Search and copy in the PDF still give "AED".
     family(f), canvas(t)   charts: the font list with the symbol, and "symbol amount" for labels drawn on a canvas.
   Never used for: database, API, payment links, Excel, CSV, JSON, WhatsApp, SMS and e-mail texts. They keep "AED".
   Rules of the Central Bank: left of the number, same height and line as the digits, one colour, never together with the letters AED.
   ===================================================================== */
(function (root) {
'use strict';
if (root.PCRAed) return;
const PATH = 'm88.3 1c0.4 0.6 2.6 3.3 4.7 5.9 15.3 18.2 26.8 47.8 33 85.1 4.1 24.5 4.3 32.2 4.3 125.6v87h-41.8c-38.2 0-42.6-0.2-50.1-1.7-11.8-2.5-24-9.2-32.2-17.8-6.5-6.9-6.3-7.3-5.9 13.6 0.5 17.3 0.7 19.2 3.2 28.6 4 14.9 9.5 26 17.8 35.9 11.3 13.6 22.8 21.2 39.2 26.3 3.5 1 10.9 1.4 37.1 1.6l32.7 0.5v43.3 43.4l-46.1-0.3-46.3-0.3-8-3.2c-9.5-3.8-13.8-6.6-23.1-14.9l-6.8-6.1 0.4 19.1c0.5 17.7 0.6 19.7 3.1 28.7 8.7 31.8 29.7 54.5 57.4 61.9 6.9 1.9 9.6 2 38.5 2.4l30.9 0.4v89.6c0 54.1-0.3 94-0.8 100.8-0.5 6.2-2.1 17.8-3.5 25.9-6.5 37.3-18.2 65.4-35 83.6l-3.4 3.7h169.1c101.1 0 176.7-0.4 187.8-0.9 19.5-1 63-5.3 72.8-7.4 3.1-0.6 8.9-1.5 12.7-2.1 8.1-1.2 21.5-4 40.8-8.9 27.2-6.8 52-15.3 76.3-26.1 7.6-3.4 29.4-14.5 35.2-18 3.1-1.8 6.8-4 8.2-4.7 3.9-2.1 10.4-6.3 19.9-13.1 4.7-3.4 9.4-6.7 10.4-7.4 4.2-2.8 18.7-14.9 25.3-21 25.1-23.1 46.1-48.8 62.4-76.3 2.3-4 5.3-9 6.6-11.1 3.3-5.6 16.9-33.6 18.2-37.8 0.6-1.9 1.4-3.9 1.8-4.3 2.6-3.4 17.6-50.6 19.4-60.9 0.6-3.3 0.9-3.8 3.4-4.3 1.6-0.3 24.9-0.3 51.8-0.1 53.8 0.4 53.8 0.4 65.7 5.9 6.7 3.1 8.7 4.5 16.1 11.2 9.7 8.7 8.8 10.1 8.2-11.7-0.4-12.8-0.9-20.7-1.8-23.9-3.4-12.3-4.2-14.9-7.2-21.1-9.8-21.4-26.2-36.7-47.2-44l-8.2-3-33.4-0.4-33.3-0.5 0.4-11.7c0.4-15.4 0.4-45.9-0.1-61.6l-0.4-12.6 44.6-0.2c38.2-0.2 45.3 0 49.5 1.1 12.6 3.5 21.1 8.3 31.5 17.8l5.8 5.4v-14.8c0-17.6-0.9-25.4-4.5-37-7.1-23.5-21.1-41-41.1-51.8-13-7-13.8-7.2-58.5-7.5-26.2-0.2-39.9-0.6-40.6-1.2-0.6-0.6-1.1-1.6-1.1-2.4 0-0.8-1.5-7.1-3.5-13.9-23.4-82.7-67.1-148.4-131-197.1-8.7-6.7-30-20.8-38.6-25.6-3.3-1.9-6.9-3.9-7.8-4.5-4.2-2.3-28.3-14.1-34.3-16.6-3.6-1.6-8.3-3.6-10.4-4.4-35.3-15.3-94.5-29.8-139.7-34.3-7.4-0.7-17.2-1.8-21.7-2.2-20.4-2.3-48.7-2.6-209.4-2.6-135.8 0-169.9 0.3-169.4 1zm330.7 43.3c33.8 2 54.6 4.6 78.9 10.5 74.2 17.6 126.4 54.8 164.3 117 3.5 5.8 18.3 36 20.5 42.1 10.5 28.3 15.6 45.1 20.1 67.3 1.1 5.4 2.6 12.6 3.3 16 0.7 3.3 1 6.4 0.7 6.7-0.5 0.4-100.9 0.6-223.3 0.5l-222.5-0.2-0.3-128.5c-0.1-70.6 0-129.3 0.3-130.4l0.4-1.9h71.1c39 0 78 0.4 86.5 0.9zm297.5 350.3c0.7 4.3 0.7 77.3 0 80.9l-0.6 2.7-227.5-0.2-227.4-0.3-0.2-42.4c-0.2-23.3 0-42.7 0.2-43.1 0.3-0.5 97.2-0.8 227.7-0.8h227.2zm-10.2 171.7c0.5 1.5-1.9 13.8-6.8 33.8-5.6 22.5-13.2 45.2-20.9 62-3.8 8.6-13.3 27.2-15.6 30.7-1.1 1.6-4.3 6.7-7.1 11.2-18 28.2-43.7 53.9-73 72.9-10.7 6.8-32.7 18.4-38.6 20.2-1.2 0.3-2.5 0.9-3 1.3-0.7 0.6-9.8 4-20.4 7.8-19.5 6.9-56.6 14.4-86.4 17.5-19.3 1.9-22.4 2-96.7 2h-76.9v-129.7-129.8l220.9-0.4c121.5-0.2 221.6-0.5 222.4-0.7 0.9-0.1 1.8 0.5 2.1 1.2z';
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 869.6"><path d="${PATH}"/></svg>`, URI = `url("data:image/svg+xml,${SVG.replace(/"/g, "'").replace(/</g, '%3C').replace(/>/g, '%3E').replace(/#/g, '%23')}")`;
const CSS = `aed-amt{white-space:nowrap;direction:ltr;unicode-bidi:isolate}@supports (mask-size:1px 1px) or (-webkit-mask-size:1px 1px){aed-sym{display:inline-block;width:.8165em;height:.71em;overflow:hidden;white-space:nowrap;text-indent:3em;letter-spacing:0;vertical-align:baseline;background:currentColor;-webkit-mask:${URI} 50% 50%/100% 100% no-repeat;mask:${URI} 50% 50%/100% 100% no-repeat;-webkit-print-color-adjust:exact;print-color-adjust:exact;forced-color-adjust:none}@supports (height:1cap){aed-sym{width:1.15cap;height:1cap}}}@media (forced-colors:active){aed-sym{background:CanvasText}}`;
const SYM = '<aed-sym>AED</aed-sym>', amt = x => `<aed-amt>${SYM} ${x}</aed-amt>`;
const num = (n, dec = 2) => (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: Math.max(dec, 2) });
const text = (n, dec) => `AED ${num(n, dec)}`, html = (n, dec) => amt(num(n, dec));

/* where AED stands at an amount (n = the amount) or is a unit: "(AED)", "AED", "Total AED" in a label; not "Amounts in AED", "AED card" */
const NUM = /^([ \u00a0]?)([-\u2212\u2013+]?\d+(?:,\d+)*(?:\.\d+)?)/;
function spots(t, label) {
  const l = []; for (let i = t.indexOf('AED'); i >= 0; i = t.indexOf('AED', i + 3)) {
    const a = t.slice(0, i), z = t.slice(i + 3), n = NUM.exec(z); if (/\w$/.test(a) || /^[A-Za-z_]/.test(z)) continue;
    if (n) l.push({ i, n: n[2], len: 3 + n[0].length });
    else if ((/(^|[(\/])\s*$/.test(a) && /^\s*($|[),\/+])/.test(z)) || (label && !z.trim() && !/\bin\s$/.test(a))) l.push({ i, len: 3 });
  } return l;
}
// <small>AED</small>1,250 in the big figures: the symbol is as high as the figure, not as the small letters
const SMALL = /<small>(?:AED|<aed-sym>AED<\/aed-sym>)<\/small>\s*([-\u2212]?\d[\d,.]*\s?[KMB]?)(?=<|$)/g;
const SKIP = /<(script|style|textarea|option|title|aed-amt|aed-sym)\b[^>]*>[\s\S]*?<\/\1>|<!--[\s\S]*?-->|<[^>]*>/gi;
const AR = /(\d+(?:,\d+)*(?:\.\d+)?)[ \u00a0]\u062f\u0631\u0647\u0645[\u0627\u064b]*(?![\u0600-\u06ff])/g;      // "50 derhem" in Arabic text: symbol + 50
function mark(h, o) {
  h = String(h == null ? '' : h); const ar = h.indexOf('\u062f\u0631\u0647\u0645') >= 0; if (!ar && h.indexOf('AED') < 0) return h;
  const out = []; let at = 0, m; SKIP.lastIndex = 0;      // out: text, tag, text, tag …
  while ((m = SKIP.exec(h))) { out.push(h.slice(at, m.index), m[0]); at = m.index + m[0].length; } out.push(h.slice(at));
  for (let i = 0; i < out.length; i += 2) {
    const t = out[i]; if (ar && t) out[i] = t.replace(AR, (x, n) => amt(n)); if (t.indexOf('AED') < 0) continue;
    let next = false; if (/AED\s*$/.test(t)) { let j = i + 2; while (j < out.length && !out[j].trim()) j += 2; next = j < out.length && /^\s*[-\u2212\u2013+]?\d/.test(out[j]); }
    let r = '', p = 0; spots(t, next || (o && o.label)).forEach(x => { r += t.slice(p, x.i) + (x.n ? amt(x.n) : SYM); p = x.i + x.len; }); out[i] = r + t.slice(p); if (ar) out[i] = out[i].replace(AR, (x, n) => amt(n));
  }
  return out.join('').replace(SMALL, (x, n) => amt(n));
}

// an element that shows plain text (instead of textContent): safe, with the symbol
const put = (el, t) => { el.innerHTML = mark(String(t == null ? '' : t).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])), { label: true }); return el; };

/* ---- PDF: a font with one character, made from the same path (the outline of the official SVG) ---- */
const TTF = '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', ADV = 0.85, CHAR = '\u20C3';
// exact letter widths of Helvetica (jsPDF rounds them, in a long line the symbol would touch the word before it)
const HV = { normal: [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584], bold: [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584] };
const wide = (doc, f, p) => { const h = /^(helvetica|arial)$/i.test(f.fontName) && HV[f.fontStyle]; return h && /^[\x20-\x7e\u00a0]*$/.test(p) ? p.split('').reduce((n, c) => n + h[c === '\u00a0' ? 0 : c.charCodeAt(0) - 32], 0) / 1000 : doc.getStringUnitWidth(p, { doKerning: false }); };
function hook(doc) {
  const plain = doc.text; if (plain.aed) return;
  const font = () => { if (!doc.getFontList().PCRDirham) { doc.addFileToVFS('pcr-dirham.ttf', TTF); doc.addFont('pcr-dirham.ttf', 'PCRDirham', 'normal'); } };
  const text = function (s, x, y, opt) {
    const list = Array.isArray(s) ? s : [s];
    if (typeof x !== 'number' || typeof y !== 'number' || !list.some(t => typeof t === 'string' && t.indexOf('AED') >= 0)) return plain.apply(this, arguments);
    const o = opt && typeof opt === 'object' ? opt : {}, al = o.align || 'left';
    if (arguments.length > 4 || o.angle || o.charSpace || o.horizontalScale || o.isInputRtl || o.isOutputRtl || o.isInputVisual === false || al === 'justify' || list.some(t => typeof t !== 'string') || (opt != null && typeof opt !== 'object')) return plain.apply(this, arguments);
    try {
      font(); const f = doc.getFont(), size = doc.getFontSize(), k = doc.internal.scaleFactor, lh = size * doc.getLineHeightFactor() / k, rest = Object.assign({}, o, { align: 'left' }); delete rest.maxWidth;
      const lines = list.flatMap(t => (o.maxWidth ? doc.splitTextToSize(t, o.maxWidth) : t.split(/\r?\n/)));
      lines.forEach((t, i) => {
        const parts = []; let at = 0; spots(t, true).forEach(p => { if (p.i > at) parts.push(t.slice(at, p.i)); parts.push(null); at = p.i + 3; }); if (at < t.length) parts.push(t.slice(at));
        const yy = y + i * lh; if (!parts.includes(null)) return plain.call(doc, t, x, yy, Object.assign({}, rest, { align: al }));
        const w = parts.map(p => (p == null ? ADV * size / k : wide(doc, f, p) * size / k)), all = w.reduce((a, b) => a + b, 0); let cx = al === 'right' ? x - all : al === 'center' ? x - all / 2 : x;
        parts.forEach((p, j) => {
          if (p == null) { doc.setFont('PCRDirham', 'normal'); doc.internal.write('/Span <</ActualText (AED)>> BDC'); plain.call(doc, CHAR, cx, yy, rest); doc.internal.write('EMC'); doc.setFont(f.fontName, f.fontStyle); } else plain.call(doc, p, cx, yy, rest);
          cx += w[j];
        });
      });
      return doc;
    } catch (e) { return plain.apply(this, arguments); }      // the letters AED instead
  };
  text.aed = true; doc.text = text;
  // no line break between the symbol and its amount
  const split = doc.splitTextToSize, keep = t => (typeof t === 'string' && t.indexOf('AED ') >= 0 ? t.replace(/\bAED (?=[-+]?\d)/g, 'AED\u00a0') : t);
  doc.splitTextToSize = function (t) { const a = [].slice.call(arguments); a[0] = Array.isArray(t) ? t.map(keep) : keep(t); const r = split.apply(this, a); return Array.isArray(r) ? r.map(x => (typeof x === 'string' ? x.replace(/AED\u00a0/g, 'AED ') : x)) : r; };
}
function pdf(lib) {
  const J = (lib && (lib.jsPDF || lib)) || (root.jspdf && root.jspdf.jsPDF); if (!J || !J.API || J.API.aed) return J;
  J.API.aed = true; J.API.events.push(['initialized', function () { hook(this); }]); return J;
}

/* ---- charts (canvas): the same character as a font in the memory of the page; until it is there, the letters AED ---- */
let ready = false;
const family = f => { if (!ready && root.FontFace && root.document && root.document.fonts && !family.on) { family.on = true; try { new root.FontFace('PCR Dirham', Uint8Array.from(atob(TTF), c => c.charCodeAt(0)), { unicodeRange: 'U+20C3' }).load().then(x => { root.document.fonts.add(x); ready = true; const C = root.Chart; if (C && C.instances) Object.values(C.instances).forEach(c => c.update('none')); }, () => {}); } catch (e) { /* AED */ } } return `'PCR Dirham', ${f}`; };
const canvas = t => `${ready ? CHAR : 'AED'} ${t}`;

if (root.document && root.document.head && !root.document.querySelector('style[data-aed],link[data-aed]')) { const s = root.document.createElement('style'); s.setAttribute('data-aed', ''); s.textContent = CSS; root.document.head.prepend(s); }
root.PCRAed = { SYM, amt, num, text, html, mark, put, pdf, family, canvas, spots, CSS, SVG, CHAR, CODE: 'AED' };
if (root.jspdf) pdf();                  // a page that loads jsPDF by itself, before this file (Deposit Waiver)
})(typeof window !== 'undefined' ? window : globalThis);
if (typeof module !== 'undefined' && module.exports) module.exports = globalThis.PCRAed;
