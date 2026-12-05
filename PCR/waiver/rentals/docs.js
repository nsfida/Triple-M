/* =====================================================================
   Rentals · documents (v36)
   - Rental agreement: ONE A4 page (jsPDF, vector text). "Include logo and footer"
     off = blank top / bottom for the company letterhead.
   - Rental / renewal / closing invoice PDF
   - Renewal e-mail (HTML + .eml draft with attachments)
   ===================================================================== */
(function (root) {
'use strict';
const CO = { name: 'Premium Car Rentals DMCC', trn: '100035111200003', address: 'Jumeirah Business Center 1 Lobby, Cluster G, Jumeirah Lakes Towers, Dubai, UAE', phone: '+971 4 360 9991', web: 'www.pcr.ae', email: 'contact@pcr.ae' };
const TERMS = [
  'In the event of non-payment by the hirer, any discount offered will be revoked and the actual rental charges will be recovered legally.',
  'Each Salik toll trip is charged at the RTA toll amount plus an administration fee of AED 1.00 and 5% VAT.',
  'A surcharge of 10% applies to all traffic fines in addition to the actual fine amount and the AED 20 RTA knowledge fee (Dubai fines), plus VAT on the surcharge. The customer cannot pay fines directly; all fines must be paid to the rental office.',
  'All our cars are non-smoking. Smoke smell or burns will be charged a minimum of AED 500.',
  'Prices in this agreement are subject to the applicable UAE VAT (5%), subject to any change by the FTA.',
  'If payment is made by credit card, the hirer\'s signature constitutes authority to debit the card with the total amount due, including charges for traffic and other violations.',
  'If the vehicle is not returned or extended on the expected return date, the agreement is automatically extended until the vehicle is received by the rental office, at the agreed rate.',
  'The security deposit cannot be adjusted against the rent of an active agreement.',
  'Pre-mature termination: early termination fee AED 400 for daily / weekly rentals and AED 800 for monthly rentals (+ VAT).',
  'If the car key is lost or damaged, the customer is liable to pay the insurance excess mentioned in this agreement.',
  'Less fuel is charged AED 40.00 for every 10% below the fuel level at handover. Excess kilometres are charged at the rate shown in this agreement.',
  'Customers may purchase a Collision Damage Waiver (CDW). In case of any accident or damage, a valid police report is mandatory for the CDW coverage to apply.',
  'The hirer is responsible for the vehicle, its use and all violations during the rental period, including additional drivers named in this agreement.'
];
const ACK = 'I have read and agreed to the terms and conditions of this agreement and confirm that if payment is to be made by credit card, my signature below shall constitute authority to debit my credit card with the total amount due. I also agree to pay charges for traffic and other violations.';
const money = n => (Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const d8 = v => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m ? `${m[3]}-${MON[+m[2] - 1]}-${m[1]}` : ''; };
const dt = v => { const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(String(v || '')); if (!m) return d8(v); const h = +m[4]; return `${m[3]}-${MON[+m[2] - 1]}-${m[1]} ${h % 12 || 12}:${m[5]} ${h >= 12 ? 'PM' : 'AM'}`; };
const hours = (a, b) => (Date.parse(String(b).replace(' ', 'T')) - Date.parse(String(a).replace(' ', 'T'))) / 3600000;
const daysOf = (a, b) => Math.max(Math.ceil(hours(a, b) / 24 - 1e-9), 1);
const per = b => ({ day: 'day', week: 'week', month: 'month' })[b] || b;
const asc = s => String(s == null ? '' : s).replace(/[^\x20-\x7E -ÿ]/g, '').replace(/\s+/g, ' ').trim();
const cat = (a, b) => hours(a, b) < 720 ? 'Short-term (daily / weekly)' : 'Monthly';
const rent = (a, b, basis, rate) => Math.round(Number(rate || 0) * daysOf(a, b) / ({ day: 1, week: 7, month: 30 }[basis] || 1) * 100) / 100;

/* ------------------------------ agreement (1 page) ------------------------------ */
// a: agreement (or reservation draft) · o: {brand, logo (data URL), proposed: {to_at, rate, rate_basis, total} for a renewal draft, money: {invoiced, paid}, officer}
function agreementPdf(J, a, o = {}) {
  const doc = new J({ unit: 'pt', format: 'a4', compress: true });
  const W = 595.28, H = 841.89, L = 26, R = W - 26, CW = R - L;
  const brand = !!o.brand;
  const TOP = brand ? 24 : 112, BOTTOM = brand ? H - 34 : H - 70;   // letterhead: room for its header and footer
  const INK = [22, 28, 45], SOFT = [95, 103, 120], LINE = [200, 205, 214], BRAND = [31, 73, 125], FILL = [242, 245, 250];
  const T = (s, x, y, opt = {}) => { doc.setFont('helvetica', opt.bold ? 'bold' : 'normal'); doc.setFontSize(opt.size || 7.4); const c = opt.color || INK; doc.setTextColor(c[0], c[1], c[2]); doc.text(asc(s), x, y, { align: opt.align || 'left', maxWidth: opt.max }); };
  const box = (x, y, w, h, fill) => { doc.setDrawColor(LINE[0], LINE[1], LINE[2]); doc.setLineWidth(0.6); if (fill) { doc.setFillColor(fill[0], fill[1], fill[2]); doc.rect(x, y, w, h, 'FD'); } else doc.rect(x, y, w, h); };
  const head = (s, x, y, w) => { doc.setFillColor(BRAND[0], BRAND[1], BRAND[2]); doc.rect(x, y, w, 12, 'F'); T(s, x + 5, y + 8.6, { bold: true, size: 7.2, color: [255, 255, 255] }); return y + 12; };
  // key / value rows inside a box: pairs [[label, value], …], cols = 2 or 3
  const kv = (x, y, w, pairs, cols = 2, rowH = 14.5) => {
    const cw = w / cols;
    pairs.forEach((p, i) => {
      const cx = x + (i % cols) * cw, cy = y + Math.floor(i / cols) * rowH;
      T(p[0], cx + 5, cy + 6.2, { size: 5.6, color: SOFT });
      doc.setFont('helvetica', 'bold'); doc.setFontSize(7.4);
      let v = asc(p[1] == null || p[1] === '' ? '-' : p[1]); while (doc.getTextWidth(v) > cw - 9 && v.length > 4) v = v.slice(0, -2);
      T(v, cx + 5, cy + 13, { bold: true, size: 7.4 });
    });
    const rows = Math.ceil(pairs.length / cols);
    for (let r = 1; r < rows; r++) { doc.setDrawColor(232, 235, 240); doc.line(x, y + r * rowH, x + w, y + r * rowH); }
    return y + rows * rowH;
  };
  const c = a.customer || {}, v = a.vehicle || {}, co = a.company || null, drivers = a.drivers || [];
  const p = o.proposed || null;
  const closeAt = p ? p.to_at : a.close_at;
  // ---------- header ----------
  let y = TOP;
  if (brand) {
    if (o.logo) doc.addImage(o.logo, 'PNG', L, y, 118, 118 * 356 / 841);
    T(CO.name, L + 128, y + 13, { bold: true, size: 10.5 });
    T(`TRN: ${CO.trn}`, L + 128, y + 24, { size: 7.4, color: SOFT });
    T(CO.address, L + 128, y + 34, { size: 7.4, color: SOFT });
    T(`Tel: ${CO.phone} · ${CO.web}`, L + 128, y + 44, { size: 7.4, color: SOFT });
  } else {
    T(`${CO.name} · TRN ${CO.trn}`, L, y + 13, { size: 7.4, color: SOFT });
  }
  T('RENTAL AGREEMENT', R, y + 13, { bold: true, size: 12.5, align: 'right', color: BRAND });
  T(a.agreement_no || a.res_no || 'DRAFT', R, y + 30, { bold: true, size: 15, align: 'right' });
  T([a.version ? `Version ${a.version}` : '', a.res_no && a.agreement_no ? `Reservation ${a.res_no}` : '', `Printed ${d8(new Date().toISOString())}`].filter(Boolean).join(' · '), R, y + 41, { size: 6.4, align: 'right', color: SOFT });
  y += brand ? 56 : 48;
  if (p) { doc.setFillColor(255, 243, 205); doc.rect(L, y, CW, 13, 'F'); T(`RENEWAL / EXTENSION — the new period below becomes valid only when its payment of AED ${money(p.total)} is received.`, L + 6, y + 9, { bold: true, size: 7, color: [133, 77, 14] }); y += 17; }
  // ---------- hirer | billing ----------
  const half = (CW - 8) / 2;
  let yl = head('HIRER INFORMATION', L, y, half);
  yl = kv(L, yl, half, [
    ['Name', c.name], ['Nationality', c.nationality], ['Mobile / WhatsApp', c.mobile ? '+' + String(c.mobile).replace(/^\+/, '') : ''], ['E-mail', c.email],
    ['Emirates ID / Passport', c.eid_no || c.passport_no], ['ID expiry', d8(c.eid_expiry || c.passport_expiry)], ['Date of birth', d8(c.dob)], ['Driving licence', [c.dl_no || c.idl_no, c.dl_country || c.idl_country].filter(Boolean).join(' · ')],
    ['Licence issue', d8(c.dl_issue)], ['Licence expiry', d8(c.dl_expiry || c.idl_expiry)]]);
  T('Address: ' + (c.address || '-'), L + 5, yl + 8, { size: 6.4, max: half - 10 }); yl += 12;
  box(L, y, half, yl - y);
  let yr = head('BILLING INFORMATION', L + half + 8, y, half);
  yr = kv(L + half + 8, yr, half, co ? [['Company', co.name], ['TRN', co.trn], ['Trade licence', co.trade_licence], ['Phone', co.mobile ? '+' + co.mobile : ''], ['E-mail', co.email], ['Address', co.address]]
    : [['Bill to', c.name], ['E-mail', c.email], ['Phone', c.mobile ? '+' + c.mobile : ''], ['TRN', '-'], ['Address', c.address], ['Payment', 'Card / cash / bank']]);
  yr = head('VEHICLE DETAILS', L + half + 8, yr, half);
  yr = kv(L + half + 8, yr, half, [['Car', [v.make, v.model, v.model_year].filter(Boolean).join(' ')], ['Plate', v.plate], ['Colour', v.color], ['Type', v.body_type], ['Emirate', v.emirate || 'Dubai'], ['Fleet / chassis', v.fleet_no || v.chassis_no]], 3);
  const top2 = Math.max(yl, yr);
  box(L + half + 8, y, half, top2 - y);
  if (yl < top2) box(L, y, half, top2 - y);
  y = top2 + 6;
  // ---------- rental period ----------
  y = head('RENTAL DETAILS', L, y, CW);
  const y0 = y;
  y = kv(L, y, CW, [
    ['On-hire date & time', dt(a.open_at)], ['Off-hire (return) date & time', dt(closeAt)], ['Duration', `${daysOf(a.open_at, closeAt)} day(s) · ${Math.round(hours(a.open_at, closeAt))} h`], ['Category', cat(a.open_at, closeAt)],
    ['KM at departure', a.km_out != null ? Number(a.km_out).toLocaleString('en-US') : ''], ['Fuel at departure', a.fuel_out != null ? a.fuel_out + '%' : ''], ['Daily KM limit', a.km_limit_daily ? a.km_limit_daily + ' km' : 'Unlimited'], ['Excess KM', a.extra_km_rate ? `AED ${money(a.extra_km_rate)} / km` : '-']], 4);
  if (a.returned_at) y = kv(L, y, CW, [['Returned', dt(a.returned_at)], ['KM in', a.km_in != null ? Number(a.km_in).toLocaleString('en-US') : ''], ['Fuel in', a.fuel_in != null ? a.fuel_in + '%' : ''], ['Damage', a.damage_notes || 'None noted']], 4);
  box(L, y0 - 12, CW, y - y0 + 12);
  y += 6;
  // ---------- additional drivers ----------
  y = head(`ADDITIONAL DRIVER${drivers.length === 1 ? '' : 'S'}`, L, y, CW);
  const dcols = [['Name', 0.3], ['Licence no.', 0.16], ['Licence expiry', 0.13], ['Emirates ID / Passport', 0.2], ['Nationality', 0.11], ['Date of birth', 0.1]];
  let dx = L; dcols.forEach(([h, f]) => { T(h, dx + 5, y + 7.5, { size: 5.6, color: SOFT }); dx += CW * f; });
  let dy = y + 10;
  (drivers.length ? drivers.slice(0, 4) : [{}]).forEach(d => {
    dx = L; [d.name || (drivers.length ? '' : 'None'), d.dl_no || d.idl_no, d8(d.dl_expiry || d.idl_expiry), d.eid_no || d.passport_no, d.nationality, d8(d.dob)].forEach((val, i) => { T(val || (drivers.length ? '-' : ''), dx + 5, dy + 8, { bold: i === 0, size: 7, max: CW * dcols[i][1] - 8 }); dx += CW * dcols[i][1]; });
    dy += 11;
  });
  if (drivers.length > 4) { T(`+ ${drivers.length - 4} more: ${drivers.slice(4).map(d => d.name).join(', ')}`, L + 5, dy + 7, { size: 6.4, color: SOFT, max: CW - 10 }); dy += 10; }
  box(L, y - 12, CW, dy - y + 14); y = dy + 6;
  // ---------- charges ----------
  y = head('RENTAL CHARGES (AED)', L, y, CW);
  const basis = p ? p.rate_basis : a.rate_basis, rate = p ? p.rate : a.rate;
  const rentAmt = p ? rent(a.close_at, p.to_at, basis, rate) : rent(a.open_at, a.close_at, basis, rate);
  const extras = p ? [] : (a.extras || []).filter(e => Number(e.amount));
  const lines = [[p ? `Renewal rent ${dt(a.close_at)} to ${dt(p.to_at)}` : 'Applied rent', `${money(rate)} per ${per(basis)}`, rentAmt], ...extras.map(e => [e.label, '', Number(e.amount)])];
  const vat = lines.reduce((s, l) => s + Math.round(l[2] * 5) / 100, 0);
  const sub = lines.reduce((s, l) => s + l[2], 0);
  const cx = [L + 5, L + CW * 0.55, R - 5];
  T('Particular', cx[0], y + 7.5, { size: 5.6, color: SOFT }); T('Rate', cx[1], y + 7.5, { size: 5.6, color: SOFT }); T('Amount', cx[2], y + 7.5, { size: 5.6, color: SOFT, align: 'right' });
  let ly = y + 9;
  lines.forEach(l => { T(l[0], cx[0], ly + 8, { size: 7.2, max: CW * 0.5 }); T(l[1], cx[1], ly + 8, { size: 7.2 }); T(money(l[2]), cx[2], ly + 8, { size: 7.2, bold: true, align: 'right' }); ly += 10.5; });
  doc.setDrawColor(232, 235, 240); doc.line(L, ly + 2, R, ly + 2);
  const sums = [['Subtotal', sub], ['VAT 5%', vat], ['Total (incl. VAT)', sub + vat], ['Security deposit', Number(a.deposit || 0)]];
  if (o.money && !p) sums.push(['Paid so far', Number(o.money.paid || 0)], ['Balance due', Number(o.money.invoiced || 0) - Number(o.money.paid || 0)]);
  const sw = CW / sums.length;
  sums.forEach((s, i) => { T(s[0], L + i * sw + 5, ly + 11, { size: 5.6, color: SOFT }); T(money(s[1]), L + i * sw + 5, ly + 21, { size: 8.4, bold: true, color: i === 2 ? BRAND : INK }); });
  ly += 25;
  box(L, y - 12, CW, ly - y + 12); y = ly + 6;
  if (a.notes) { T('Remarks: ' + a.notes, L, y + 6, { size: 6.6, max: CW }); y += 6 + Math.ceil(doc.getTextWidth(asc(a.notes)) / CW) * 8 + 2; }
  // ---------- card authorisation ----------
  doc.setFillColor(FILL[0], FILL[1], FILL[2]); doc.rect(L, y, CW, 17, 'F');
  T(`I, ${c.name || '________________'}, holder of Emirates ID / Passport No. ${c.eid_no || c.passport_no || '______________'}, authorise ${CO.name} to debit my credit / debit card No. ____________________ to pay all dues related to agreement No. ${a.agreement_no || '________'}.`, L + 5, y + 7, { size: 6.4, max: CW - 10 });
  y += 21;
  // ---------- terms ----------
  y = head('TERMS AND CONDITIONS', L, y, CW);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(6.15);
  let ty = y + 7.5;
  const colW = (CW - 16) / 2;
  const tl = TERMS.map((t, i) => doc.splitTextToSize(`${i + 1}. ${t}`, colW));
  const totalLines = tl.reduce((s, x) => s + x.length, 0);
  let acc = 0, col = 0, yy = ty;
  tl.forEach(lns => {
    if (col === 0 && acc + lns.length > Math.ceil(totalLines / 2) + 1) { col = 1; yy = ty; }
    lns.forEach(ln => { T(ln, L + 5 + col * (colW + 6), yy, { size: 6.15 }); yy += 7.1; });
    if (col === 0) acc += lns.length;
    yy += 1.2;
  });
  const termsEnd = ty + Math.max(acc, totalLines - acc) * 7.1 + 10;
  box(L, y - 12, CW, termsEnd - y + 12); y = termsEnd + 4;
  // ---------- acknowledgement & signatures ----------
  T(ACK, L, y + 6, { size: 6.2, max: CW, color: SOFT });
  y += 20;
  const sigY = Math.min(Math.max(y, BOTTOM - 46), BOTTOM - 40);
  const sw3 = (CW - 16) / 3;
  [['Hirer', c.name], ['Additional driver(s)', drivers.map(d => d.name).join(', ')], ['For ' + CO.name, o.officer || '']].forEach((s, i) => {
    const x = L + i * (sw3 + 8);
    doc.setDrawColor(LINE[0], LINE[1], LINE[2]); doc.line(x, sigY + 26, x + sw3, sigY + 26);
    T(`${s[0]} — signature`, x, sigY + 34, { size: 6.2, color: SOFT });
    T(s[1] || '', x, sigY + 41, { size: 6.4, bold: true, max: sw3 });
  });
  if (brand) {
    doc.setDrawColor(LINE[0], LINE[1], LINE[2]); doc.line(L, H - 26, R, H - 26);
    T(`${CO.name} · ${CO.address} · Tel ${CO.phone} · ${CO.web}`, W / 2, H - 15, { size: 6.4, align: 'center', color: SOFT });
  }
  doc.setProperties({ title: `Rental agreement ${a.agreement_no || a.res_no || ''}`, author: CO.name });
  return { doc, overflow: sigY + 41 > BOTTOM + 2 || y > BOTTOM };
}

/* ------------------------------ invoice ------------------------------ */
function invoicePdf(J, inv, a, o = {}) {
  const doc = new J({ unit: 'pt', format: 'a4', compress: true });
  const W = 595.28, H = 841.89, L = 34, R = W - 34;
  const INK = [22, 28, 45], SOFT = [95, 103, 120], BRAND = [31, 73, 125];
  const T = (s, x, y, opt = {}) => { doc.setFont('helvetica', opt.bold ? 'bold' : 'normal'); doc.setFontSize(opt.size || 9); const c = opt.color || INK; doc.setTextColor(c[0], c[1], c[2]); doc.text(asc(s), x, y, { align: opt.align || 'left', maxWidth: opt.max }); };
  if (o.logo) doc.addImage(o.logo, 'PNG', L, 28, 130, 130 * 356 / 841);
  T(CO.name, L + 142, 42, { bold: true, size: 11 }); T('TRN: ' + CO.trn, L + 142, 55, { color: SOFT, size: 8.5 }); T(CO.address, L + 142, 66, { color: SOFT, size: 8.5 }); T(`Tel ${CO.phone} · ${CO.web}`, L + 142, 77, { color: SOFT, size: 8.5 });
  T(inv.status === 'void' ? 'VOID' : 'TAX INVOICE', R, 42, { bold: true, size: 15, align: 'right', color: inv.status === 'void' ? [215, 20, 26] : BRAND });
  T(inv.invoice_no, R, 58, { bold: true, size: 11, align: 'right' }); T('Date ' + d8(inv.invoice_date), R, 70, { size: 8.5, align: 'right', color: SOFT });
  doc.setDrawColor(210, 214, 222); doc.line(L, 98, R, 98);
  const c = a.customer || {}, co = a.company;
  let y = 116;
  T('BILL TO', L, y, { bold: true, size: 7.5, color: SOFT }); T('RENTAL', 330, y, { bold: true, size: 7.5, color: SOFT }); y += 14;
  [[co ? co.name : c.name, `Agreement ${a.agreement_no}`], [co ? `TRN ${co.trn || '-'} · attn. ${c.name}` : (c.email || ''), [a.vehicle && a.vehicle.make, a.vehicle && a.vehicle.model, a.vehicle && a.vehicle.plate].filter(Boolean).join(' ')],
   [c.mobile ? '+' + c.mobile : '', inv.period_from ? `${dt(inv.period_from)} – ${dt(inv.period_to)}` : ''], [co ? (co.email || c.email || '') : '', ({ rental: 'Rental', renewal: 'Renewal / extension', closing: 'Closing charges', adjustment: 'Adjustment' })[inv.kind] || '']]
    .forEach(r => { T(r[0], L, y, { size: 9, max: 280 }); T(r[1], 330, y, { size: 9, max: R - 330 }); y += 13; });
  y += 10;
  doc.setFillColor(BRAND[0], BRAND[1], BRAND[2]); doc.rect(L, y, R - L, 20, 'F');
  [['Description', L + 6, 'left'], ['Qty', 340, 'right'], ['Rate', 410, 'right'], ['VAT 5%', 470, 'right'], ['Amount (AED)', R - 6, 'right']].forEach(h => T(h[0], h[1], y + 13.5, { bold: true, size: 8.5, color: [255, 255, 255], align: h[2] }));
  y += 20;
  (inv.lines || []).forEach((l, i) => {
    if (i % 2) { doc.setFillColor(246, 247, 250); doc.rect(L, y, R - L, 26, 'F'); }
    T(l.label, L + 6, y + 11, { size: 9, bold: true, max: 280 }); T(l.detail || '', L + 6, y + 21, { size: 7.2, color: SOFT, max: 290 });
    T(String(l.qty ?? 1), 340, y + 15, { align: 'right' }); T(money(l.rate ?? l.amount), 410, y + 15, { align: 'right' });
    T(l.vat === false ? '-' : money(Math.round(Number(l.amount) * 5) / 100), 470, y + 15, { align: 'right' }); T(money(l.amount), R - 6, y + 15, { align: 'right', bold: true });
    y += 26;
  });
  doc.setDrawColor(150, 155, 165); doc.line(L, y, R, y); y += 16;
  [['Subtotal', inv.subtotal], ['VAT 5%', inv.vat]].forEach(r => { T(r[0], 380, y, { color: SOFT }); T(money(r[1]), R - 6, y, { align: 'right' }); y += 15; });
  doc.setFillColor(31, 42, 68); doc.rect(372, y - 6, R - 372, 24, 'F'); T('TOTAL (AED)', 380, y + 10, { bold: true, color: [255, 255, 255] }); T(money(inv.total), R - 6, y + 10, { bold: true, size: 11, align: 'right', color: [255, 255, 255] });
  y += 36;
  if (o.paid != null) { T(`Paid against this invoice: AED ${money(o.paid)}   ·   Balance: AED ${money(Number(inv.total) - Number(o.paid))}`, L, y, { size: 8.5, color: SOFT }); y += 14; }
  if (inv.kind === 'renewal') T('The renewal period becomes valid only when this invoice is paid.', L, y, { size: 8.5, bold: true, color: [133, 77, 14] });
  doc.setDrawColor(210, 214, 222); doc.line(L, H - 60, R, H - 60);
  T('This is a system generated invoice and does not require a signature.', W / 2, H - 44, { size: 8, align: 'center', color: SOFT });
  T(`${CO.name} · ${CO.phone} · ${CO.web}`, W / 2, H - 31, { size: 8, align: 'center', color: SOFT });
  doc.setProperties({ title: `Invoice ${inv.invoice_no}`, author: CO.name });
  return doc;
}

/* ------------------------------ renewal e-mail ------------------------------ */
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function renewalEmail(a, ren, inv, s) {
  const c = a.customer || {}, v = a.vehicle || {};
  const first = String(c.name || 'Customer').toLowerCase().replace(/(^|\s)\S/g, m => m.toUpperCase()).split(' ').slice(0, 3).join(' ');
  const subject = `Rental Renewal ✦ Agreement ${a.agreement_no} ✦ ${v.plate || ''} ✦ due ${d8(a.close_at)} (AED ${money(ren.total)})`;
  const F = "font-family:'Segoe UI',Calibri,Arial,sans-serif;", ink = '#1F2A44', soft = '#5B6476', line = '#E3E7EF';
  const row = (k, val, st = '') => `<tr><td style="${F}padding:7px 0;font-size:13px;color:${soft};border-bottom:1px solid ${line};">${k}</td><td align="right" style="${F}padding:7px 0;font-size:13px;color:${ink};border-bottom:1px solid ${line};${st}">${val}</td></tr>`;
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<style>@media only screen and (max-width:620px){.c{width:100% !important}.p{padding-left:18px !important;padding-right:18px !important}}</style></head>
<body style="margin:0;padding:0;background:#EEF1F6;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#EEF1F6;"><tr><td align="center" style="padding:28px 10px;">
<!--[if mso]><table role="presentation" width="600"><tr><td><![endif]-->
<table role="presentation" class="c" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;width:100%;background:#fff;border-radius:14px;border:1px solid ${line};">
<tr><td class="p" style="padding:26px 34px 4px;"><img src="cid:pcrlogo" width="150" alt="Premium Car Rentals" style="display:block;width:150px;height:auto;border:0;"></td></tr>
<tr><td class="p" style="${F}padding:16px 34px 0;color:${ink};font-size:14px;line-height:21px;">
 Dear ${esc(first)},<br><br>We hope you are enjoying your ${esc([v.make, v.model].filter(Boolean).join(' '))}. Your current rental period under agreement <b>${esc(a.agreement_no)}</b> ends on <b>${esc(dt(a.close_at))}</b>.
 To continue using the vehicle without interruption, please find below the details of the next rental period.</td></tr>
<tr><td class="p" style="padding:18px 34px 0;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border:1px solid ${line};border-radius:12px;">
 <tr><td style="${F}background:#F5F7FB;border-radius:12px 12px 0 0;padding:12px 16px;font-size:14px;font-weight:600;color:${ink};border-bottom:1px solid ${line};">Renewal details</td></tr>
 <tr><td style="padding:6px 16px 10px;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
  ${row('Agreement no.', esc(a.agreement_no))}${row('Vehicle', esc(`${[v.make, v.model, v.model_year].filter(Boolean).join(' ')} · ${v.plate || ''}`))}
  ${row('Current period', esc(`${dt(a.open_at)} – ${dt(a.close_at)}`))}${row('Renewal date', esc(dt(ren.from_at)))}${row('New period', esc(`${dt(ren.from_at)} – ${dt(ren.to_at)} (${ren.days} days)`))}
  ${row('Rate', esc(`AED ${money(ren.rate)} per ${per(ren.rate_basis)}`))}${row('Rent', 'AED ' + money(ren.rent))}${row('VAT 5%', 'AED ' + money(ren.vat))}
  <tr><td style="${F}padding:9px 0;font-size:14px;font-weight:700;color:${ink};">Amount payable</td><td align="right" style="${F}padding:9px 0;font-size:15px;font-weight:700;color:#D7141A;">AED ${money(ren.total)}</td></tr>
 </table></td></tr></table></td></tr>
<tr><td class="p" style="${F}padding:18px 34px 0;font-size:13px;line-height:20px;color:${ink};">
 <b>How to pay:</b> ${esc(s.payment_text || 'by card at our office, through the payment link we can send you, or by bank transfer. Please quote your agreement number as the reference.')}<br><br>
 <b>Please note:</b> the renewal becomes effective once the payment is received. If you plan to return the vehicle instead, kindly let us know before <b>${esc(dt(a.close_at))}</b> to arrange the return.
 The renewal invoice (<b>${esc(inv ? inv.invoice_no : '')}</b>) and the updated rental agreement are attached for your reference.</td></tr>
<tr><td class="p" style="${F}padding:18px 34px 26px;font-size:13px;line-height:19px;color:${ink};">Thank you for choosing Premium Car Rentals.<br><br>Kind regards,<br><b>${esc(s.sign_name || 'Accounts Department')}</b><br><span style="color:${soft};">${esc(s.sign_title || CO.name)} · ${esc(CO.phone)} · ${esc(CO.web)}</span></td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;
  const text = [`Dear ${first},`, '', `Your rental period under agreement ${a.agreement_no} ends on ${dt(a.close_at)}.`, `New period: ${dt(ren.from_at)} – ${dt(ren.to_at)} (${ren.days} days)`,
    `Rate: AED ${money(ren.rate)} per ${per(ren.rate_basis)} · Rent AED ${money(ren.rent)} + VAT AED ${money(ren.vat)} = AED ${money(ren.total)}`, '',
    'The renewal becomes effective once the payment is received. The invoice and the updated agreement are attached.', '', 'Kind regards,', s.sign_name || 'Accounts Department', CO.name].join('\r\n');
  return { subject, html, text };
}
function b64bytes(u8) { let s = ''; const CH = 0x8000; for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH)); return btoa(s); }
const utf8 = s => new TextEncoder().encode(s);
const fold = b => b.replace(/(.{76})/g, '$1\r\n').replace(/\r\n$/, '');
const word = s => /^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64bytes(utf8(s))}?=`;
// mail = {from, to, cc:[], subject, html, text}; inline = [{cid, mime, b64}]; files = [{name, mime, bytes}]
function eml(mail, inline, files) {
  const k = Date.now().toString(36), bm = '----=_m' + k, br = '----=_r' + k, ba = '----=_a' + k;
  const out = ['X-Unsent: 1', 'MIME-Version: 1.0'];
  if (mail.from) out.push('From: ' + mail.from);
  if (mail.to) out.push('To: ' + mail.to);
  if (mail.cc && mail.cc.length) out.push('Cc: ' + mail.cc.join(', '));
  out.push('Subject: ' + word(mail.subject), `Content-Type: multipart/mixed; boundary="${bm}"`, '', `--${bm}`, `Content-Type: multipart/related; boundary="${br}"`, '',
    `--${br}`, `Content-Type: multipart/alternative; boundary="${ba}"`, '',
    `--${ba}`, 'Content-Type: text/plain; charset="utf-8"', 'Content-Transfer-Encoding: base64', '', fold(b64bytes(utf8(mail.text))), '',
    `--${ba}`, 'Content-Type: text/html; charset="utf-8"', 'Content-Transfer-Encoding: base64', '', fold(b64bytes(utf8(mail.html))), '', `--${ba}--`, '');
  (inline || []).forEach(i => out.push(`--${br}`, `Content-Type: ${i.mime}`, 'Content-Transfer-Encoding: base64', `Content-ID: <${i.cid}>`, 'Content-Disposition: inline', '', fold(i.b64), ''));
  out.push(`--${br}--`, '');
  (files || []).forEach(f => out.push(`--${bm}`, `Content-Type: ${f.mime}; name="${f.name.replace(/[^\x20-\x7E]/g, '_')}"`, 'Content-Transfer-Encoding: base64',
    `Content-Disposition: attachment; filename="${f.name.replace(/[^\x20-\x7E]/g, '_')}"`, '', fold(b64bytes(f.bytes)), ''));
  out.push(`--${bm}--`, '');
  return out.join('\r\n');
}

root.RaDocs = { agreementPdf, invoicePdf, renewalEmail, eml, money, dt, d8, daysOf, hours, rent, cat, CO, TERMS };
})(window);
