/* =====================================================================
   PRS · Customers Base · design of the offer and greeting e-mails (customers/mail-design.js, v140)
   ---------------------------------------------------------------------
   The owner's design of 31 Dec 2026: banner, "Dear …", large line, short text, red button, star line, signature
   between the silver curves. Pictures: assets/mail (cut from the owner's artwork, all on the same ground #020B19).
   Names, words, prices, terms and the signature are real text; only the banner, the large line, the button and the
   decoration are pictures, sent inside the e-mail (cid:), so nothing is loaded from the internet.
   Built with tables and plain images only: Outlook for Windows can draw neither CSS backgrounds nor web fonts.
   The banner words and the large line are drawn here, in the browser of the sender, from the values of the offer.
   ===================================================================== */
(function (global) {
'use strict';
const { U, ROOT, VERSION } = global.PCR, esc = U.esc, BASE = ROOT + 'assets/mail/', V = '?v=' + String(VERSION || 'v1').slice(1);
const BG = '#020B19', INK = '#FFFFFF', SOFT = '#C3CDDC', RED = '#F0202C', F = "font-family:'Segoe UI',Calibri,Arial,Helvetica,sans-serif;";
const cache = new Map(), once = (k, fn) => { if (!cache.has(k)) cache.set(k, fn().catch(e => { cache.delete(k); throw e; })); return cache.get(k); };

/* ---------- pictures ---------- */
const b64 = u8 => { let t = ''; for (let k = 0; k < u8.length; k += 0x8000) t += String.fromCharCode.apply(null, u8.subarray(k, k + 0x8000)); return btoa(t); };
const file = n => once('f:' + n, async () => { const r = await fetch(BASE + n + V); if (!r.ok) throw new Error(`The picture ${n} of the e-mail design is missing (assets/mail).`); return { mime: /\.png$/.test(n) ? 'image/png' : 'image/jpeg', b64: b64(new Uint8Array(await r.arrayBuffer())) }; });
const image = n => once('i:' + n, async () => { const f = await file(n), i = new Image(); i.src = `data:${f.mime};base64,${f.b64}`; await i.decode(); return i; });
const FONTS = [['PM Title', 'montserrat-latin-800-normal'], ['PM Big', 'russo-one-latin-400-normal'], ['PM Line', 'nunito-sans-latin-700-normal'], ['PM Script', 'philosopher-latin-700-italic']];
const fonts = () => once('fonts', () => Promise.all(FONTS.map(async ([n, f]) => { const x = new FontFace(n, `url(${BASE}fonts/${f}.woff2)`); await x.load(); document.fonts.add(x); })));
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const out = (c, mime, q) => ({ mime, b64: c.toDataURL(mime, q).split(',')[1] });
function spaced(g, t, x, y, gap) { [...t].forEach(k => { g.fillText(k, x, y); x += g.measureText(k).width + gap; }); return x - gap; }
const spacedW = (g, t, gap) => [...t].reduce((a, k) => a + g.measureText(k).width + gap, -gap);

/* the banner: the artwork without its words, and the words of this e-mail in the same place and style */
const banner = (base, small, big) => once(`b:${base}|${small}|${big}`, async () => {
  await fonts(); const im = await image(base + '.jpg'), [c, g] = canvas(1280, im.naturalHeight), L = 60; g.drawImage(im, 0, 0); g.textBaseline = 'alphabetic';
  let s = 52; const T = String(small).toUpperCase(); for (; s > 20; s--) { g.font = `800 ${s}px "PM Title"`; if (spacedW(g, T, s * .085) <= 612) break; } g.fillStyle = '#fff'; spaced(g, T, L, 190, s * .085);
  // the large word: slanted, a little wider than the font, white to silver, with a soft light
  const B = String(big).toUpperCase(), SX = 1.16, SK = -.21; let z = 188; for (; z > 40; z -= 2) { g.font = `400 ${z}px "PM Big"`; if (g.measureText(B).width * SX + z * .15 <= 556) break; }
  const cap = z * .7, y = 354 - Math.max(0, (131 - cap) / 2), gr = g.createLinearGradient(0, -cap, 0, 0); gr.addColorStop(0, '#FFFFFF'); gr.addColorStop(.62, '#F3F7FD'); gr.addColorStop(1, '#D3DFEE');
  g.save(); g.setTransform(SX, 0, SK, 1, L - 4 + cap * .02, y); g.shadowColor = 'rgba(120,175,255,.55)'; g.shadowBlur = 26; g.fillStyle = gr; g.fillText(B, 0, 0); g.shadowBlur = 0; g.fillText(B, 0, 0); g.restore();
  return out(c, 'image/jpeg', .9);
});
/* the large line: white words, then silver italic ones; two rows when it is long */
const line = (a, b) => once(`l:${a}|${b}`, async () => {
  await fonts(); const [, m] = canvas(8, 8), W = 1150, f1 = s => `700 ${s}px "PM Line"`, f2 = s => `italic 700 ${s * 1.06}px "PM Script"`, wa = s => { m.font = f1(s); return m.measureText(a).width; }, wb = s => { m.font = f2(s); return b ? m.measureText(b).width : 0; };
  let s = 78, two = false; const gap = k => (b ? k * .26 : 0); while (s > 58 && wa(s) + wb(s) + gap(s) > W) s -= 2; if (wa(s) + wb(s) + gap(s) > W) { two = !!b; s = 74; while (s > 34 && Math.max(wa(s), wb(s)) > W) s -= 2; }
  const H = two ? Math.round(s * 2.62) : Math.round(s * 1.42), [c, g] = canvas(1280, H); g.fillStyle = BG; g.fillRect(0, 0, 1280, H); g.textBaseline = 'alphabetic';
  const y1 = Math.round(s * 1.02), y2 = two ? Math.round(s * 2.22) : y1, x1 = two || !b ? (1280 - wa(s)) / 2 : (1280 - wa(s) - wb(s) - gap(s)) / 2, x2 = two ? (1280 - wb(s)) / 2 : x1 + wa(s) + gap(s);
  g.font = f1(s); g.fillStyle = '#F8FAFD'; g.fillText(a, x1, y1);
  if (b) { g.font = f2(s); const gr = g.createLinearGradient(0, y2 - s * .75, 0, y2 + s * .16); gr.addColorStop(0, '#F4F7FB'); gr.addColorStop(.45, '#C9D3E0'); gr.addColorStop(.72, '#8E9CB0'); gr.addColorStop(1, '#C2CCDA'); g.fillStyle = gr; g.fillText(b, x2, y2); g.lineWidth = .9; g.strokeStyle = 'rgba(255,255,255,.4)'; g.strokeText(b, x2, y2); }
  return Object.assign(out(c, 'image/png'), { h: H });
});

/* ---------- the e-mail ----------
   d = { first, banner: {file} | {base, small, big}, alt, line: [white, silver], lineFile, sub, chip, intro[], card and rental: {title, rows[[label, value]]}, terms[], paras[], link, sign: {name, title, company, phone, email} } */
async function build(d) {
  const inline = [], pic = (cid, name, f) => { inline.push({ cid, mime: f.mime, name: name + (f.mime === 'image/png' ? '.png' : '.jpg'), b64: f.b64 }); return f; };
  const [hd, ln, bt, rd, sr, cl, cr, cb, ph, ma] = await Promise.all([d.banner.file ? file(d.banner.file) : banner(d.banner.base, d.banner.small, d.banner.big), d.lineFile ? file(d.lineFile).then(f => Object.assign({ h: 107 }, f)) : line(d.line[0], d.line[1] || ''), ...['button.jpg', 'button-redeem.jpg', 'star.png', 'curve-left.jpg', 'curve-right.jpg', 'curve-bottom.jpg', 'phone.png', 'mail.png'].map(file)]);
  pic('pcrhead', 'premium-car-rentals', hd); pic('pcrline', 'line', ln); if (d.link) pic('pcrbutton', 'explore-offers', bt); if (d.gift) pic('pcrredeem', 'redeem-now', rd); pic('pcrstar', 'star', sr); pic('pcrleft', 'left', cl); pic('pcrright', 'right', cr); pic('pcrbottom', 'bottom', cb);
  const S = d.sign || {}; if (S.phone) pic('pcrphone', 'phone', ph); if (S.email) pic('pcrmail', 'mail', ma);
  const txt = t => esc(t).replace(/\b(\d{1,2}) ([A-Z][a-z]{2,8}) (20\d\d)\b/g, '$1&nbsp;$2&nbsp;$3').replace(/\*([^*\n]+)\*/g, '<b style="color:#FFFFFF;">$1</b>').replace(/\n/g, '<br>'), alt = [d.line && d.line.join(' ')].join('').trim();
  const img = (cid, w, h, a, x = '') => `<img src="cid:${cid}" width="${w}" height="${h}" alt="${esc(a)}" border="0" style="display:block;width:100%;max-width:${w}px;height:auto;border:0;outline:none;${F}color:#FFFFFF;font-size:20px;${x}">`;
  const full = (cid, h, a, href) => `<tr><td align="center" bgcolor="${BG}" style="padding:0;font-size:0;line-height:0;">${href ? `<a href="${esc(href)}" target="_blank" style="text-decoration:none;color:#FFFFFF;">${img(cid, 640, h, a)}</a>` : img(cid, 640, h, a)}</td></tr>`;
  const text = (html, css, top = 0, bottom = 0, cls = '') => `<tr><td class="pm-p ${cls}" align="center" bgcolor="${BG}" style="padding:${top}px 56px ${bottom}px 56px;${F}color:${INK};${css}">${html}</td></tr>`;
  const link = (href, t) => `<a href="${esc(href)}" style="color:#FFFFFF;text-decoration:none;white-space:nowrap;"><span style="color:#FFFFFF;text-decoration:none;">${esc(t)}</span></a>`;
  const long = !!(d.card || (d.terms || []).length), body = long ? 'font-size:16px;line-height:25px;' : 'font-size:19px;line-height:26px;';
  const table = (t, top) => `<tr><td class="pm-p" bgcolor="${BG}" style="padding:${top}px 40px 0 40px;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="#0A1730" style="background:#0A1730;border:1px solid #22314D;border-radius:14px;">
      <tr><td colspan="2" style="${F}padding:15px 20px 11px 20px;font-size:15px;line-height:20px;font-weight:700;color:#FFFFFF;border-bottom:2px solid ${RED};">${esc(t.title)}</td></tr>
      ${t.rows.map((r, i) => `<tr><td valign="top" style="${F}padding:11px 10px 11px 20px;font-size:14px;line-height:20px;color:#A9B7CC;${i ? 'border-top:1px solid #1B2943;' : ''}">${r[0]}</td><td valign="top" align="right" style="${F}padding:11px 20px 11px 10px;font-size:14px;line-height:20px;font-weight:600;color:#FFFFFF;${i ? 'border-top:1px solid #1B2943;' : ''}">${r[1]}</td></tr>`).join('')}</table></td></tr>`;
  const card = (d.rental ? table(d.rental, 26) : '') + (d.card ? table(d.card, d.rental ? 14 : 26) : '');
  const terms = (d.terms || []).length ? `<tr><td class="pm-p" bgcolor="${BG}" style="padding:20px 40px 0 40px;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td colspan="2" style="${F}padding:0 0 6px 0;font-size:13px;line-height:18px;font-weight:700;color:#FFFFFF;">Terms &amp; conditions</td></tr>
      ${d.terms.map((t, i) => `<tr><td valign="top" width="22" style="${F}padding:4px 0;font-size:12.5px;line-height:18px;color:${RED};font-weight:700;">${i + 1}.</td><td valign="top" style="${F}padding:4px 0;font-size:12.5px;line-height:18px;color:${SOFT};">${txt(t)}</td></tr>`).join('')}</table></td></tr>` : '';
  const chip = d.chip ? `<tr><td align="center" bgcolor="${BG}" style="padding:12px 20px 0 20px;"><table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center"><tr><td bgcolor="#2A0A14" style="${F}background:#2A0A14;border:1px solid #8E1722;border-radius:99px;padding:6px 18px;font-size:13px;line-height:18px;font-weight:600;color:#FFFFFF;">${esc(d.chip)}</td></tr></table></td></tr>` : '';
  const gift = d.gift ? `<tr><td class="pm-p" align="center" bgcolor="${BG}" style="padding:26px 56px 0 56px;"><div style="${F}font-size:18px;line-height:25px;font-weight:700;color:#FFFFFF;">${esc(d.gift.title)}</div><div style="${F}font-size:15px;line-height:22px;color:${SOFT};padding-top:5px;">${txt(d.gift.text)}</div></td></tr><tr><td height="4" bgcolor="${BG}" style="height:4px;font-size:0;line-height:0;">&nbsp;</td></tr>${full('pcrredeem', 114, 'Redeem your free day now', d.gift.url)}` : '';
  const ico = (cid, a) => `<img src="cid:${cid}" width="22" height="22" alt="${a}" border="0" style="width:22px;height:22px;border:0;vertical-align:middle;">`;
  const contact = [S.phone ? `<span style="white-space:nowrap;">${ico('pcrphone', 'Phone')}&nbsp; ${link('tel:' + S.phone.replace(/[^\d+]/g, ''), S.phone)}</span>` : '', S.email ? `<span style="white-space:nowrap;">${ico('pcrmail', 'E-mail')}&nbsp; ${link('mailto:' + S.email, S.email)}</span>` : ''].filter(Boolean).join(` <span class="pm-bar" style="color:#6E7C93;">&nbsp;&nbsp;|&nbsp;&nbsp;</span> `);
  const html = `<!DOCTYPE html><html lang="en"><head><meta http-equiv="Content-Type" content="text/html; charset=utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="x-apple-disable-message-reformatting"><meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark">
<style>.pm-p{text-wrap:balance;}.pm-p td{text-wrap:wrap;}@media only screen and (max-width:620px){.pm-p{padding-left:20px !important;padding-right:20px !important;}.pm-t{font-size:16px !important;line-height:24px !important;}.pm-bar{display:block !important;font-size:0 !important;line-height:8px !important;}}</style></head>
<body bgcolor="${BG}" style="margin:0;padding:0;background:${BG};">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" bgcolor="${BG}" style="background:${BG};"><tr><td align="center" bgcolor="${BG}" style="padding:0;">
<!--[if mso]><table role="presentation" width="640" cellspacing="0" cellpadding="0" border="0" align="center"><tr><td><![endif]-->
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" align="center" bgcolor="${BG}" style="max-width:640px;width:100%;background:${BG};">
${full('pcrhead', 299, d.alt)}
${text(`Dear ${esc(d.first)},`, 'font-size:21px;line-height:28px;font-weight:600;', 2, 14)}
${full('pcrline', Math.round(ln.h / 2), alt)}
${chip}
${d.sub ? text(txt(d.sub), 'font-size:18px;line-height:25px;font-weight:700;', 14) : ''}
${(d.intro || []).filter(Boolean).map((p, i) => text(txt(p), body, i || d.sub || d.chip ? 12 : 8, 0, 'pm-t')).join('')}
${card}
${gift}
${d.link ? `<tr><td height="6" bgcolor="${BG}" style="height:6px;font-size:0;line-height:0;">&nbsp;</td></tr>${full('pcrbutton', 114, 'Explore Offers', d.link)}` : `<tr><td height="26" bgcolor="${BG}" style="height:26px;font-size:0;line-height:0;">&nbsp;</td></tr>`}
${(d.paras || []).filter(Boolean).map(p => text(txt(p), `font-size:14px;line-height:21px;color:${SOFT};`, 0, 10)).join('')}
${terms}
${terms ? `<tr><td height="18" bgcolor="${BG}" style="height:18px;font-size:0;line-height:0;">&nbsp;</td></tr>` : ''}
${full('pcrstar', 18, '')}
<tr><td bgcolor="${BG}" style="padding:0;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr>
<td width="114" valign="bottom" bgcolor="${BG}" style="width:17.8%;padding:0;font-size:0;line-height:0;">${img('pcrleft', 114, 123, '')}</td>
<td align="center" valign="middle" bgcolor="${BG}" style="${F}padding:14px 0 16px 0;color:#FFFFFF;"><div style="font-size:16px;line-height:24px;color:#EEF2F8;">Warm regards,</div><div style="font-size:20px;line-height:28px;font-weight:700;color:#FFFFFF;">${esc(S.name || 'Customer Care')}</div><div style="font-size:15.5px;line-height:23px;color:${SOFT};">${[S.title, S.company || 'Premium Car Rentals'].filter(Boolean).map(esc).join(' &middot; ')}</div>${contact ? `<div style="font-size:15px;line-height:30px;color:#FFFFFF;padding-top:12px;">${contact}</div>` : ''}</td>
<td width="114" valign="bottom" align="right" bgcolor="${BG}" style="width:17.8%;padding:0;font-size:0;line-height:0;">${img('pcrright', 114, 123, '', 'margin-left:auto;')}</td></tr></table></td></tr>
${full('pcrbottom', 101, '')}
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table>
</body></html>`;
  return { html, inline };
}
global.PCRMailDesign = { build };
})(window);
