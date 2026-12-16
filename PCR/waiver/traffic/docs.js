/* =====================================================================
   Traffic Fines & Salik · documents (v35)
   - Tax invoice PDF for fines / Salik trips (A4, Poppins + PCR logo from the
     fines workflow project: invoice-assets.js), lines exactly as issued
   - Ticket PDF: the RTA ticket image (ticket.js) on an A4 page
   - Customer e-mails: fines = the wording / design of the fines workflow
     project (email-assets.js images); Salik = the same design, Salik wording
   - .eml builder (opens as an unsent draft in Outlook, attachments included)
   ===================================================================== */
(function (root) {
'use strict';

const COMPANY = {
  name: 'Premium Car Rentals DMCC',
  addr1: 'Jumeirah Business Center 1, Lobby, Cluster G, JLT',
  addr2: 'Dubai, United Arab Emirates',
  trn: '100035111200003',
  phone: '+971 4 360 9991'
};
const money = n => (Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const clean = s => String(s == null ? '' : s).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
// Poppins subset in the assets has Latin only: keep text printable
const latin = s => clean(s).replace(/[^\u0020-\u007E\u00A0-\u017F\u2010-\u2027\u2030-\u203A]/g, '').replace(/\s+/g, ' ').trim();
const dmy = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
const hm = iso => { const m = /T?(\d{2}):(\d{2})/.exec(String(iso || '').slice(10)); return m ? `${m[1]}:${m[2]}` : ''; };

/* ------------------------------ invoice PDF ------------------------------ */
// inv = tr.invoices row: {kind, invoice_no, invoice_date, contract_no, customer_name, company_name, email, mobile, vehicle, lines[], subtotal, admin_fee, vat, total, status}
function invoicePdf(JsPDF, inv, assets) {
  assets = assets || root.INV_ASSETS;
  const fines = inv.kind === 'fines';
  const pkLine = l => l.service === 'parking' || /^PK-/.test(String(l.ref || ''));
  const pk = !fines && (/^PK-/.test(String(inv.invoice_no || '')) || ((inv.lines || []).length > 0 && (inv.lines || []).every(pkLine)));
  // v93: DARB (Abu Dhabi) toll trips — invoices DB-…
  const db = !fines && !pk && (/^DB-/.test(String(inv.invoice_no || '')) || ((inv.lines || []).length > 0 && (inv.lines || []).every(l => l.service === 'darb' || /^DARB-/.test(String(l.ref || '')))));
  const doc = new JsPDF({ unit: 'pt', format: 'a4', compress: true });
  doc.addFileToVFS('Poppins-Regular.ttf', assets.poppinsRegular);
  doc.addFont('Poppins-Regular.ttf', 'Poppins', 'normal');
  doc.setProperties({ title: `${fines ? 'Fines' : pk ? 'Parking' : db ? 'DARB' : 'Salik'} Tax Invoice ${inv.invoice_no}`, author: COMPANY.name });
  const W = 595.28, H = 841.89, L = 34, R = W - 34;
  const T = (s, x, y, o = {}) => {
    doc.setFont('Poppins', 'normal'); doc.setFontSize(o.size || 9);
    const c = o.color || [20, 20, 20]; doc.setTextColor(c[0], c[1], c[2]);
    if (o.bold) { doc.setDrawColor(c[0], c[1], c[2]); doc.setLineWidth(o.sw || 0.3); doc.text(String(s), x, y, { align: o.align || 'left', renderingMode: 'fillThenStroke' }); }
    else doc.text(String(s), x, y, { align: o.align || 'left' });
  };
  const tw = (s, size) => { doc.setFont('Poppins', 'normal'); doc.setFontSize(size); return doc.getTextWidth(String(s)); };
  const fit = (s, size, max, min = 6) => { let z = size; while (tw(s, z) > max && z > min) z -= 0.2; return z; };
  const fill = (x, y, w, h, c) => { doc.setFillColor(c[0], c[1], c[2]); doc.rect(x, y, w, h, 'F'); };
  const line = (x1, y1, x2, y2, c = [190, 194, 202], w = 0.6) => { doc.setDrawColor(c[0], c[1], c[2]); doc.setLineWidth(w); doc.line(x1, y1, x2, y2); };
  const GREY = [129, 130, 133], INK = [16, 15, 15], SOFT = [92, 98, 112];

  // header: logo top-left, company, title + invoice number top-right
  doc.addImage(assets.logo, 'PNG', L - 6, 26, 96, 69.3);
  T(COMPANY.name, L + 100, 44, { size: 12, bold: true });
  T('TRN: ' + COMPANY.trn, L + 100, 59, { size: 9 });
  T(COMPANY.addr1, L + 100, 72, { size: 9 });
  T(`${COMPANY.addr2} · ${COMPANY.phone}`, L + 100, 85, { size: 9 });
  T(fines ? 'Fines Tax Invoice' : pk ? 'Parking Tax Invoice' : db ? 'DARB Tax Invoice' : 'Salik Tax Invoice', R, 44, { size: 17, align: 'right', bold: true, sw: 0.2 });
  T(inv.status === 'void' ? 'VOID' : '', R, 64, { size: 13, align: 'right', color: [215, 20, 26], bold: true });
  line(L, 108, R, 108, [210, 213, 220], 0.8);

  // bill-to (left) and invoice details (right)
  let y = 128;
  const kv = (k, v, x, yy, maxW) => { T(k, x, yy, { size: 9, color: SOFT }); const z = fit(latin(v) || '-', 9.6, maxW); T(latin(v) || '-', x + 74, yy, { size: z }); };
  T('BILL TO', L, y, { size: 8, color: GREY, bold: true, sw: 0.15 });
  T('INVOICE', 330, y, { size: 8, color: GREY, bold: true, sw: 0.15 });
  y += 16;
  kv('Customer', inv.customer_name, L, y, 210); kv('Invoice No.', inv.invoice_no, 330, y, 150); y += 15;
  kv('Company', inv.company_name || '-', L, y, 210); kv('Date', dmy(inv.invoice_date), 330, y, 150); y += 15;
  kv('Mobile', inv.mobile ? '+' + String(inv.mobile).replace(/^\+/, '') : '-', L, y, 210); kv(inv.agreement_no && !inv.contract_no ? 'Agreement' : 'Contract No.', inv.contract_no || inv.agreement_no || '-', 330, y, 150); y += 15;
  kv('Email', inv.email, L, y, 210); kv('Vehicle', inv.vehicle, 330, y, 150); y += 24;

  // table
  const cols = fines
    ? [['Description', L, 214, 'left'], ['Fine', 248, 48, 'right'], ['RTA Fee', 300, 44, 'right'], ['Admin 10%', 352, 52, 'right'], ['VAT 5%', 408, 44, 'right'], ['Total (AED)', R, 70, 'right']]
    : [['Description', L, 250, 'left'], [pk ? 'Amount' : 'Trip', 300, 48, 'right'], ['Admin', 352, 48, 'right'], ['VAT 5%', 408, 48, 'right'], ['Total (AED)', R, 70, 'right']];
  const colX = c => c[3] === 'right' ? c[1] + (c[0] === 'Total (AED)' ? 0 : c[2]) : c[1];
  const head = yy => {
    fill(L, yy, R - L, 20, GREY);
    cols.forEach(c => T(c[0], c[3] === 'right' ? (c[0] === 'Total (AED)' ? R - 6 : c[1] + c[2]) : c[1] + 6, yy + 13.5, { size: 8.6, color: [255, 255, 255], align: c[3] === 'right' ? 'right' : 'left', bold: true, sw: 0.1 }));
    return yy + 20;
  };
  y = head(y);
  const lines = inv.lines || [];
  const ROW = 26;
  lines.forEach((l, i) => {
    if (y + ROW > H - 190) { doc.addPage(); y = head(40); }
    if (i % 2 === 1) fill(L, y, R - L, ROW, [246, 247, 250]);
    const d1 = fines ? `Fine No. ${l.ref} · ${l.plate}` : `${pkLine(l) ? 'Parking' : 'Salik'} ${l.ref} · ${l.plate}`;
    const d2 = fines ? `${dmy(l.date)} ${hm(l.date)} · ${latin(l.source)}${l.details ? ' · ' + latin(l.details) : ''}` : `${dmy(l.date)} ${hm(l.date)} · ${latin(l.gate)}${l.direction ? ' (' + latin(l.direction) + ')' : ''}`;
    const dw = cols[0][2] - 8;
    T(d1, L + 6, y + 11, { size: fit(d1, 8.8, dw) });
    let d2s = d2; while (tw(d2s, 7.2) > dw && d2s.length > 10) d2s = d2s.slice(0, -2);
    T(d2s === d2 ? d2 : d2s.trim() + '…', L + 6, y + 21, { size: 7.2, color: SOFT });
    const vals = fines ? [l.fine, l.rta, l.admin, l.vat, l.total] : [l.amount, l.admin, l.vat, l.total];
    vals.forEach((v, k) => { const c = cols[k + 1]; T(money(v), c[0] === 'Total (AED)' ? R - 6 : c[1] + c[2], y + 16, { size: 8.8, align: 'right', bold: k === vals.length - 1, sw: 0.15 }); });
    line(L, y + ROW, R, y + ROW, [225, 228, 234], 0.5);
    y += ROW;
  });
  line(L, y, R, y, [150, 155, 165], 0.8);

  // totals (right) + notes (left)
  if (y > H - 200) { doc.addPage(); y = 40; }
  y += 14;
  const tot = [[fines ? 'Fines + RTA fees' : pk ? 'Parking' : db ? 'DARB trips' : 'Salik trips', inv.subtotal], ['Admin fees', inv.admin_fee], ['VAT 5%', inv.vat]];
  let ty = y;
  tot.forEach(([k, v]) => { T(k, 380, ty + 10, { size: 9, color: SOFT }); T(money(v), R - 6, ty + 10, { size: 9.4, align: 'right' }); ty += 17; });
  fill(372, ty + 2, R - 372, 26, [31, 42, 68]);
  T('TOTAL (AED)', 380, ty + 19, { size: 10, color: [255, 255, 255], bold: true, sw: 0.15 });
  T(money(inv.total), R - 6, ty + 19.5, { size: 11.5, color: [255, 255, 255], align: 'right', bold: true, sw: 0.2 });
  const notes = fines
    ? ['Fine amounts are as issued by the authority. The RTA fee (AED 20) applies to Dubai Police and RTA parking fines.',
       'Admin fee: 10% of (fine + RTA fee). VAT: 5% of the admin fee.', 'Fines must be paid to the rental office (rental agreement terms).']
    : pk ? ['Parking amounts are what Salik deducted for each parking.', 'Admin fee: AED 1.00 per parking. VAT: 5% of (parking + admin fee).']
    : db ? ['DARB amounts are the Abu Dhabi toll charged by DARB for each trip.', 'Admin fee: AED 1.00 per trip. VAT: 5% of (trip + admin fee).']
    : ['Salik amounts are the toll charged by RTA for each trip.', 'Admin fee: AED 1.00 per trip. VAT: 5% of (trip + admin fee).'];
  let ny = y + 8;
  T('Notes', L, ny + 4, { size: 8.5, bold: true, sw: 0.12 }); ny += 16;
  notes.forEach(n => { doc.setFontSize(7.8); const parts = doc.splitTextToSize(n, 320); parts.forEach(p => { T(p, L, ny, { size: 7.8, color: SOFT }); ny += 11; }); });
  // footer
  const fy = H - 70;
  line(L, fy, R, fy, [210, 213, 220], 0.6);
  T('This is a system generated invoice and does not require a signature.', W / 2, fy + 16, { size: 8.2, align: 'center', color: SOFT });
  T(`Questions about this invoice: ${COMPANY.phone}`, W / 2, fy + 29, { size: 8.2, align: 'center', color: SOFT });
  T('Thank you for your business!', W / 2, fy + 44, { size: 9, align: 'center', bold: true, sw: 0.15 });
  const pages = doc.getNumberOfPages();
  if (pages > 1) for (let i = 1; i <= pages; i += 1) { doc.setPage(i); T(`${inv.invoice_no} · page ${i} of ${pages}`, R, H - 14, { size: 7, align: 'right', color: GREY }); }
  return doc;
}

/* ------------------------------ ticket PDF ------------------------------- */
// the RTA ticket image(s) on A4 pages (one ticket per page, scaled to the page width)
async function ticketPdf(JsPDF, tickets, opt) {
  const doc = new JsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape', compress: true });
  const W = 841.89, H = 595.28, M = 28;
  tickets.forEach((t, i) => {
    if (i) doc.addPage();
    const cv = root.TrTicket.render(t, 2, opt || {});
    const k = Math.min((W - 2 * M) / cv.width, (H - 2 * M) / cv.height);
    doc.addImage(cv.toDataURL('image/jpeg', 0.93), 'JPEG', M, M, cv.width * k, cv.height * k);
  });
  doc.setProperties({ title: 'Traffic fine ticket ' + tickets.map(t => t.no).join(', ') });
  return doc;
}

/* ------------------------------ e-mails ---------------------------------- */
const DISCLAIMER = 'Disclaimer: This email and any files transmitted with it are confidential and intended solely for the use of the individual or entity to whom they are addressed. If you have received this email in error please notify the system manager. This message contains confidential information and is intended only for the individual named. If you are not the named addressee you should not disseminate, distribute or copy this e-mail. Please notify the sender immediately by e-mail if you have received this e-mail by mistake and delete this e-mail from your system. If you are not the intended recipient you are notified that disclosing, copying, distributing or taking any action in reliance on the contents of this information is strictly prohibited.';
const GREEN = 'Save Environment Initiative: PCR operates in a paperless environment, saving thousands of trees. Please do NOT print this email unless you really need to';
const FINE_TERMS = [
  'Fine payments are automatically processed from the registered card only if your rental account is active/open.',
  'If your rental account is closed, fines under AED 1000 will be deducted from your deposit. For fines exceeding AED 1000, payment will still be processed from your registered card.',
  'Should your card decline payment for any reason, you have 24 hours to settle the fine manually. Failure to do so within this timeframe may result in vehicle immobilization (Only for fines over AED 400).'
];
const SALIK_TERMS = [
  'Salik charges are automatically processed from the registered card only if your rental account is active/open.',
  'If your rental account is closed, the Salik charges will be deducted from your deposit or charged to your registered card.',
  'Each Salik trip is charged at the RTA toll amount plus an administration fee of AED 1.00 and 5% VAT, as per your rental agreement.'
];
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const greetName = n => clean(n).split(' ').slice(0, 3).join(' ');
const m2 = n => (Math.round((+n + Number.EPSILON) * 100) / 100).toFixed(2);

/* d = {kind, name, contract, total, items:[{ref, when, plate, amount, label}], count, to, cc:[], sign:{name,title}, web, phone, address} */
/* ---------- (v75) template e-mails: black points transfer, reminders ----------
   d.tpl = { subject, headline, body, lines:[…] } with {{placeholders}} already in d.vars.
   Markup: blank line = new paragraph · "1. " lines = numbered steps · "- " lines = bullets · **bold** ·
   [[ … ]] = optional part, left out when a placeholder inside it is empty. */
function fillTpl(t, vars) {
  const val = k => { const v = vars ? vars[k] : ''; return v == null ? '' : String(v); };
  return String(t || '').replace(/\[\[([\s\S]*?)\]\]/g, (m, inner) => { const keys = [...inner.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map(x => x[1]); return keys.some(k => !val(k).trim()) ? '' : inner; })
    .replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k) => val(k));
}
const inl = t => esc(t).replace(/\*\*([\s\S]+?)\*\*/g, '<b>$1</b>');
function mdBlocks(text) {
  return String(text || '').replace(/\r/g, '').split(/\n\s*\n/).map(b => b.split('\n').map(l => l.trimEnd()).filter(l => l.trim())).filter(b => b.length).map(lines => {
    if (lines.every(l => /^\s*\d+[.)]\s+/.test(l))) return { kind: 'ol', items: lines.map(l => l.replace(/^\s*\d+[.)]\s+/, '')) };
    if (lines.every(l => /^\s*[-•]\s+/.test(l))) return { kind: 'ul', items: lines.map(l => l.replace(/^\s*[-•]\s+/, '')) };
    return { kind: 'p', items: lines };
  });
}
function tplHtml(d, mode, assets) {
  assets = assets || root.EMAIL_ASSETS;
  const img = (k, w, h, alt) => { const a = assets[k], src = mode === 'cid' ? 'cid:' + k + '@pcr.ae' : `data:${a.mime};base64,${a.b64}`; return `<img src="${src}" width="${w}" height="${h}" alt="${alt || ''}" border="0" style="display:block;border:0;outline:none;max-width:100%;height:auto;">`; };
  const CAN = 'font-family:Candara,Calibri,Arial,sans-serif;', CAL = "font-family:Calibri,'Segoe UI',Arial,sans-serif;", ARI = 'font-family:Arial,Helvetica,sans-serif;';
  const BLUE = '#365F91', body = `${CAL}font-size:11pt;line-height:135%;color:${BLUE};`;
  const T = d.tpl, v = d.vars || {};
  const blocks = mdBlocks(fillTpl(T.body, v)).map(b => b.kind === 'p'
    ? `<p style="margin:0 0 14px 0;text-align:left;${body}">${b.items.map(inl).join('<br>')}</p>`
    : `<${b.kind} style="margin:0 0 14px 0;padding-left:26px;text-align:left;${body}">${b.items.map(x => `<li style="margin:0 0 6px 0;${body}">${inl(x)}</li>`).join('')}</${b.kind}>`).join('');
  const lines = (T.lines || []).map(l => inl(fillTpl(l, v))).join('<br>');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(subject(d))}</title>
<style>@media only screen and (max-width:640px){.pcr-w{width:100% !important}.pcr-p{padding-left:18px !important;padding-right:18px !important}}</style></head>
<body style="margin:0;padding:0;background:#ffffff">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background:#ffffff"><tr><td align="center" style="padding:0">
<!--[if mso]><table role="presentation" width="605" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" class="pcr-w" align="center" width="605" cellpadding="0" cellspacing="0" border="0" style="width:605px;max-width:100%;margin:0 auto;background:#ffffff;border:1px solid #CCCCCC;border-collapse:collapse">
<tr><td style="padding:0;border:none">${img('banner', 605, 93, 'Premium Car Rentals')}</td></tr>
<tr><td class="pcr-p" style="padding:25px 50px 0 50px;border:none;${CAN}text-align:left">
  ${T.opening ? fillTpl(T.opening, Object.assign({}, v, { customer_name: greetName(d.name) })).split('\n').filter(l => l.trim()).map((l, i) => `<p style="margin:0 0 3px 0;line-height:125%;${CAN}font-size:${i === 0 ? '13pt' : '11pt'};color:${i === 0 ? '#2F3542' : '#000000'}">${inl(l)}</p>`).join('')
  : `<p style="margin:0 0 2px 0;line-height:115%"><b style="font-size:14pt;color:#2F3542;${CAN}">Dear ${esc(greetName(d.name))}</b><span style="font-size:10pt;color:#000000;${CAN}">,</span></p>
  <p style="margin:0;font-size:10pt;line-height:115%;color:#000000;${CAN}">We hope this email finds you well.</p>`}
</td></tr>
<tr><td class="pcr-p" style="padding:20px 50px;border:none">${img('bar', 44, 4, '')}</td></tr>
<tr><td class="pcr-p" style="padding:0 50px;border:none">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%">
   ${T.headline || lines ? `<tr><td align="center" bgcolor="#EEEEEE" style="background:#EEEEEE;padding:8px 10px;text-align:center;font-size:12pt;line-height:125%;color:#FF0000;${CAN}">${inl(fillTpl(T.headline, v))}${lines ? `<div style="margin-top:8px;font-size:13px;line-height:150%;color:#000000">${lines}</div>` : ''}</td></tr>` : ''}
   ${T.attach ? `<tr><td bgcolor="#FFE599" style="background:#FFE599;padding:0">
     <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
       <td align="center" valign="middle" style="padding:6px 8px;text-align:center;font-size:11pt;line-height:115%;color:#000000;${CAN}">${inl(fillTpl(T.attach, v))}</td>
       <td width="75" valign="middle" style="width:75px;padding:2px 6px 2px 0">${img('pdf', 61, 61, 'PDF')}</td>
     </tr></table></td></tr>` : ''}
  </table>
</td></tr>
<tr><td class="pcr-p" style="padding:32px 50px 36px 50px;border:none;${body}">
  ${blocks}
  <p style="margin:6px 0 15px 0;text-align:center;${body}${CAN}">We appreciate your attention to this matter and thank you for your cooperation. If you have any questions, please do not hesitate to contact us.</p>
  <p style="margin:0;text-align:center;${body}${CAN}">Sincerely,</p>
  <p style="margin:0;text-align:center;${body}${CAN}"><b>${esc(d.sign.name)}</b></p>
  <p style="margin:0;text-align:center;font-size:9pt;line-height:115%;color:${BLUE};${CAN}">${esc(d.sign.title)}</p>
</td></tr>
<tr><td style="padding:10px 0 6px 0;border-top:1px solid #CCCCCC" align="center">
  <table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0"><tr>
    <td valign="middle" style="padding:0 10px">${img('logo', 123, 30, 'Premium Car Rentals')}</td>
    <td valign="middle" align="center" style="padding:0 10px;${ARI}font-size:8.5pt;color:#333333;white-space:nowrap"><a href="http://${esc(d.web)}" style="color:#0563C1;text-decoration:underline">${esc(d.web)}</a> &nbsp;|&nbsp; ${esc(d.phone)}</td>
  </tr></table>
</td></tr>
<tr><td align="center" style="padding:4px 10px 8px 10px;text-align:center;${ARI}font-size:8pt;color:#333333"><b>${esc(d.address)}</b></td></tr>
<tr><td style="padding:6px 9px 9px 9px;border-top:1px solid #CCCCCC;text-align:center">
  <p style="margin:0 0 6px 0;text-align:center;${ARI}font-size:6.5pt;line-height:115%;color:#595959">${esc(DISCLAIMER)}</p>
  <p style="margin:0;text-align:center;${ARI}font-size:5.5pt;line-height:115%;color:#008000">${esc(GREEN)}</p>
</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table>
</body></html>`;
}
const plain = t => String(t).replace(/\*\*([\s\S]+?)\*\*/g, '$1');
function tplText(d) {
  const T = d.tpl, v = d.vars || {};
  const body = mdBlocks(fillTpl(T.body, v)).map(b => b.kind === 'ol' ? b.items.map((x, i) => `${i + 1}. ${plain(x)}`).join('\r\n') : b.kind === 'ul' ? b.items.map(x => '• ' + plain(x)).join('\r\n') : b.items.map(plain).join('\r\n')).join('\r\n\r\n');
  const open = T.opening ? plain(fillTpl(T.opening, Object.assign({}, v, { customer_name: greetName(d.name) }))).split('\n') : [`Dear ${greetName(d.name)},`, '', 'We hope this email finds you well.'];
  return [...open, '', ...(T.headline ? [plain(fillTpl(T.headline, v))] : []), ...(T.lines || []).map(l => plain(fillTpl(l, v))), '', body, '',
    'Sincerely,', d.sign.name, d.sign.title, '', `${d.web} | ${d.phone}`, d.address].join('\r\n');
}

function subject(d) {
  if (d.tpl) return plain(fillTpl(d.tpl.subject, d.vars || {})).replace(/\s+/g, ' ').trim();
  const n = String(d.count || 1).padStart(2, '0');
  if (d.kind === 'salik' && d.darb) return `${n} DARB Trip${d.count > 1 ? 's' : ''} (Abu Dhabi) ✦✦✦ CNo${clean(d.contract)} ${clean(d.name)} ✦ (AED ${m2(d.total)})`;
  if (d.kind === 'salik' && d.parking) return `${n} Parking Charge${d.count > 1 ? 's' : ''} (Salik) ✦✦✦ CNo${clean(d.contract)} ${clean(d.name)} ✦ (AED ${m2(d.total)})`;
  if (d.kind === 'salik') return `${n} Salik Trip${d.count > 1 ? 's' : ''} ✦✦✦ CNo${clean(d.contract)} ${clean(d.name)} ✦ (AED ${m2(d.total)})`;
  return `${n} New Traffic Ticket${d.count > 1 ? 's' : ''} ✦✦✦ CNo${clean(d.contract)} ${clean(d.name)} ✦ (AED ${m2(d.total)}) ✦ (${d.items.map(i => i.ref).join(', ')})`;
}
function emailHtml(d, mode, assets) {
  if (d.tpl) return tplHtml(d, mode, assets);
  assets = assets || root.EMAIL_ASSETS;
  const salik = d.kind === 'salik';
  const img = (k, w, h, alt) => { const a = assets[k], src = mode === 'cid' ? 'cid:' + k + '@pcr.ae' : `data:${a.mime};base64,${a.b64}`; return `<img src="${src}" width="${w}" height="${h}" alt="${alt || ''}" border="0" style="display:block;border:0;outline:none;max-width:100%;height:auto;">`; };
  const CAN = 'font-family:Candara,Calibri,Arial,sans-serif;', CAL = "font-family:Calibri,'Segoe UI',Arial,sans-serif;", ARI = 'font-family:Arial,Helvetica,sans-serif;';
  const BLUE = '#365F91';
  const body = `${CAL}font-size:11pt;line-height:115%;color:${BLUE};`;
  const amt = 'AED ' + m2(d.total), many = d.count > 1;
  const headline = salik && d.darb ? `You have <u>${String(d.count).padStart(2, '0')} DARB toll trip${many ? 's' : ''}</u> (Abu Dhabi) with a total of <u>${amt}</u>`
    : salik && d.parking ? `You have <u>${String(d.count).padStart(2, '0')} parking charge${many ? 's' : ''}</u> (paid through Salik) with a total of <u>${amt}</u>`
    : salik
    ? `You have <u>${String(d.count).padStart(2, '0')} Salik toll trip${many ? 's' : ''}</u> with a total of <u>${amt}</u>`
    : many ? `You have <u>${String(d.count).padStart(2, '0')} new Traffic Fines</u> with a total of <u>${amt}</u>` : `You have a new <u>Traffic Fine</u> of <u>${amt}</u>`;
  const rows = d.items.slice(0, 40).map(i => salik
    ? `${esc(i.when)} &ndash; ${esc(i.label)} &ndash; AED ${m2(i.amount)}`
    : `Fine No. <b>${esc(i.ref)}</b> &ndash; ${esc(i.when)} &ndash; AED ${m2(i.amount)}`).join('<br>') + (d.items.length > 40 ? `<br>… and ${d.items.length - 40} more (see the attached invoice)` : '');
  const regret = salik && d.darb ? `Please find attached the DARB toll invoice for your rental agreement no. ${esc(clean(d.contract))}. It lists every Abu Dhabi toll gate crossing (DARB) made with the vehicle during your rental.`
    : salik && d.parking ? `Please find attached the parking invoice for your rental agreement no. ${esc(clean(d.contract))}. It lists every parking paid through the vehicle's Salik tag during your rental.`
    : salik
    ? `Please find attached the Salik toll invoice for your rental agreement no. ${esc(clean(d.contract))}. It lists every toll gate crossing made with the vehicle during your rental.`
    : many ? 'We regret to inform you that new traffic fines have been issued in your rental account. Attached, you\'ll find the relevant Fine Tickets and Payment Invoice for your reference.'
      : 'We regret to inform you that a new traffic fine has been issued in your rental account. Attached, you\'ll find the relevant Fine Ticket and Payment Invoice for your reference.';
  const terms = salik ? SALIK_TERMS : FINE_TERMS;
  const li = (t, red) => `<li style="margin:0 0 6px 0;${body}${red ? 'color:#FF0000;' : ''}">${esc(t)}</li>`;
  const thanks = 'We appreciate your attention to this matter and we thank you for your cooperation. If you have any questions or concerns, please do not hesitate to contact us.';
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(subject(d))}</title>
<style>@media only screen and (max-width:640px){.pcr-w{width:100% !important}.pcr-p{padding-left:18px !important;padding-right:18px !important}}</style></head>
<body style="margin:0;padding:0;background:#ffffff">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background:#ffffff"><tr><td align="center" style="padding:0">
<!--[if mso]><table role="presentation" width="605" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" class="pcr-w" align="center" width="605" cellpadding="0" cellspacing="0" border="0" style="width:605px;max-width:100%;margin:0 auto;background:#ffffff;border:1px solid #CCCCCC;border-collapse:collapse">
<tr><td style="padding:0;border:none">${img('banner', 605, 93, 'Premium Car Rentals')}</td></tr>
<tr><td class="pcr-p" style="padding:25px 50px 0 50px;border:none;${CAN}text-align:left">
  <p style="margin:0 0 2px 0;line-height:115%"><b style="font-size:14pt;color:#2F3542;${CAN}">Dear ${esc(greetName(d.name))}</b><span style="font-size:10pt;color:#000000;${CAN}">,</span></p>
  <p style="margin:0;font-size:10pt;line-height:115%;color:#000000;${CAN}">We hope this email finds you well.</p>
</td></tr>
<tr><td class="pcr-p" style="padding:20px 50px;border:none">${img('bar', 44, 4, '')}</td></tr>
<tr><td class="pcr-p" style="padding:0 50px;border:none">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%">
   <tr><td align="center" bgcolor="#EEEEEE" style="background:#EEEEEE;padding:8px 10px;text-align:center;font-size:12pt;line-height:115%;color:#FF0000;${CAN}">${headline}<div style="margin-top:8px;font-size:13px;color:#000000">${rows}</div></td></tr>
   <tr><td bgcolor="#FFE599" style="background:#FFE599;padding:0">
     <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
       <td align="center" valign="middle" style="padding:6px 8px;text-align:center;font-size:11pt;line-height:115%;color:#000000;${CAN}">Please <b>Download</b> the attached PDF ${salik ? 'invoice' : `bill and traffic fine ${many ? 'tickets' : 'ticket'}`} for details<b>!</b></td>
       <td width="75" valign="middle" style="width:75px;padding:2px 6px 2px 0">${img('pdf', 61, 61, 'PDF')}</td>
     </tr></table></td></tr>
  </table>
</td></tr>
<tr><td class="pcr-p" style="padding:40px 50px;border:none;${body}">
  <p style="margin:0 0 15px 0;text-align:center;${body}">${regret}</p>
  <p style="margin:0 0 15px 0;text-align:left;${body}"><b><u>Please be aware of our “${salik ? 'Salik Charges' : 'Traffic Fines'} Payment” process terms:</u></b></p>
  <ul style="margin:0 0 15px 0;padding-left:28px;text-align:left;${body}">${terms.map((t, i) => li(t, !salik && i === 2)).join('')}</ul>
  <p style="margin:0 0 15px 0;text-align:center;${body}${CAN}">${esc(thanks)}</p>
  <p style="margin:0;text-align:center;${body}${CAN}">Sincerely,</p>
  <p style="margin:0;text-align:center;${body}${CAN}"><b>${esc(d.sign.name)}</b></p>
  <p style="margin:0;text-align:center;font-size:9pt;line-height:115%;color:${BLUE};${CAN}">${esc(d.sign.title)}</p>
</td></tr>
<tr><td style="padding:10px 0 6px 0;border-top:1px solid #CCCCCC" align="center">
  <table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0"><tr>
    <td valign="middle" style="padding:0 10px">${img('logo', 123, 30, 'Premium Car Rentals')}</td>
    <td valign="middle" align="center" style="padding:0 10px;${ARI}font-size:8.5pt;color:#333333;white-space:nowrap"><a href="http://${esc(d.web)}" style="color:#0563C1;text-decoration:underline">${esc(d.web)}</a> &nbsp;|&nbsp; ${esc(d.phone)}</td>
  </tr></table>
</td></tr>
<tr><td align="center" style="padding:4px 10px 8px 10px;text-align:center;${ARI}font-size:8pt;color:#333333"><b>${esc(d.address)}</b></td></tr>
<tr><td style="padding:6px 9px 9px 9px;border-top:1px solid #CCCCCC;text-align:center">
  <p style="margin:0 0 6px 0;text-align:center;${ARI}font-size:6.5pt;line-height:115%;color:#595959">${esc(DISCLAIMER)}</p>
  <p style="margin:0;text-align:center;${ARI}font-size:5.5pt;line-height:115%;color:#008000">${esc(GREEN)}</p>
</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table>
</body></html>`;
}
function emailText(d) {
  if (d.tpl) return tplText(d);
  const salik = d.kind === 'salik';
  return [`Dear ${greetName(d.name)},`, '', 'We hope this email finds you well.', '',
    salik && d.darb ? `You have ${d.count} DARB toll trip(s) (Abu Dhabi) with a total of AED ${m2(d.total)}.` : salik && d.parking ? `You have ${d.count} parking charge(s) (paid through Salik) with a total of AED ${m2(d.total)}.` : salik ? `You have ${d.count} Salik toll trip(s) with a total of AED ${m2(d.total)}.` : `You have ${d.count} new traffic fine(s) with a total of AED ${m2(d.total)}.`,
    ...d.items.slice(0, 40).map(i => salik ? `${i.when} - ${i.label} - AED ${m2(i.amount)}` : `Fine No. ${i.ref} - ${i.when} - AED ${m2(i.amount)}`), '',
    'Please download the attached PDF documents for the details.', '',
    ...(salik ? SALIK_TERMS : FINE_TERMS).map(t => '• ' + t), '', 'Sincerely,', d.sign.name, d.sign.title, '', `${d.web} | ${d.phone}`, d.address].join('\r\n');
}

/* .eml draft (X-Unsent): html with inline pictures + attachments [{name, mime, bytes:Uint8Array}] */
function b64bytes(u8) { let s = ''; const CH = 0x8000; for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH)); return btoa(s); }
const utf8 = s => new TextEncoder().encode(s);
const fold = b => b.replace(/(.{76})/g, '$1\r\n').replace(/\r\n$/, '');
function encWord(s) { const parts = []; let cur = '', n = 0; for (const ch of s) { const l = utf8(ch).length; if (n + l > 36) { parts.push(cur); cur = ''; n = 0; } cur += ch; n += l; } if (cur) parts.push(cur); return parts.map(p => `=?UTF-8?B?${b64bytes(utf8(p))}?=`).join('\r\n '); }
const asciiName = n => n.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_');
let bn = 0;
const boundary = p => `----=_${p}_${Date.now().toString(36)}_${(++bn).toString(36)}`;
function makeEml(d, attachments, assets) {
  assets = assets || root.EMAIL_ASSETS;
  const bm = boundary('mixed'), br = boundary('rel'), ba = boundary('alt');
  const out = ['X-Unsent: 1', 'MIME-Version: 1.0'];
  // no From header: Outlook uses the default account of the person who opens the e-mail
  if (d.to) out.push('To: ' + ((typeof window !== 'undefined' && window.PCR && window.PCR.U.emailTo) || (x => x))(d.to));   // v94: digits typed after the address dropped
  if (d.cc && d.cc.length) out.push('Cc: ' + d.cc.join(', '));
  out.push('Subject: ' + encWord(subject(d)), `Content-Type: multipart/mixed; boundary="${bm}"`, '');
  out.push(`--${bm}`, `Content-Type: multipart/related; boundary="${br}"`, '');
  out.push(`--${br}`, `Content-Type: multipart/alternative; boundary="${ba}"`, '');
  out.push(`--${ba}`, 'Content-Type: text/plain; charset="utf-8"', 'Content-Transfer-Encoding: base64', '', fold(b64bytes(utf8(emailText(d)))), '');
  out.push(`--${ba}`, 'Content-Type: text/html; charset="utf-8"', 'Content-Transfer-Encoding: base64', '', fold(b64bytes(utf8(emailHtml(d, 'cid', assets)))), '');
  out.push(`--${ba}--`, '');
  ['banner', 'bar', 'pdf', 'logo'].forEach(k => {
    const a = assets[k]; if (!a) return;
    out.push(`--${br}`, `Content-Type: ${a.mime}; name="${k}.${a.mime.split('/')[1]}"`, 'Content-Transfer-Encoding: base64', `Content-ID: <${k}@pcr.ae>`, `Content-Disposition: inline; filename="${k}.${a.mime.split('/')[1]}"`, '', fold(a.b64), '');
  });
  out.push(`--${br}--`, '');
  (attachments || []).forEach(a => {
    const fn = asciiName(a.name);
    out.push(`--${bm}`, `Content-Type: ${a.mime}; name="${fn}"`, 'Content-Transfer-Encoding: base64', `Content-Disposition: attachment; filename="${fn}"; filename*=UTF-8''${encodeURIComponent(a.name)}`, '', fold(b64bytes(a.bytes)), '');
  });
  out.push(`--${bm}--`, '');
  return out.join('\r\n');
}

root.TrDocs = { invoicePdf, ticketPdf, emailHtml, emailText, subject, makeEml, money, COMPANY, fillTpl, mdBlocks };
})(window);
