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
// English terms (Caryaati agreement, Premium Car Rentals wording). 12 shows this contract's own
// fuel / mileage terms. Arabic: the same clauses, same numbering.
const TERMS_EN = p => [
  'In the event of non-payment by the hirer, the discount offered will be revoked and actual rental charges will be recovered legally.',
  'Each Salik toll transaction will be charged AED 5 to AED 07 + VAT.',
  'A surcharge of 10% will be applicable on all traffic fines in addition to the actual fine amount and AED 20 (RTA knowledge fee). Customer cannot pay fines directly. All fines must be paid to Rental Office.',
  'All our cars are non-smoking, smoke smell or burns will be charged a minimum of AED 500.',
  'The prices in the agreement are inclusive of the applicable UAE VAT (5%) subject to any change from FTA.',
  'I have read and agreed to the terms & conditions on both sides of this agreement and confirm that if payment is to be made by credit card my signature below shall constitute authority to debit my credit card with the total amount due. I also agree to pay all charges for traffic and other violations.',
  'Terms and conditions continued on the reverse.',
  'In case of the vehicle is not being returned or extended on the expected check-in date, Contract will be auto-extended till the vehicle is received by the rental office.',
  'Deposit Payment Cannot be Adjusted towards Active Contract.',
  'PRE-MATURE CONTRACT, EARLY TERMINATION FEE - AED 400 DAILY/WEEKLY & AED 800 FOR MONTHLY (+ VAT).',
  'If the car key is lost or damaged, the customer is liable to pay the insurance excess mentioned in the contract.',
  `Less Fuel Charge for Every 5%: AED ${p.fuel} | Excess Kilometer AED ${p.km} / Per KM (+ VAT).`,
  'Customers may purchase a Collision Damage Waiver (CDW) for an additional fee. In the event of any accident or damage to the vehicle, a valid police report is mandatory for the CDW coverage to apply.',
  // v123: term 14 — the insurance excess (it was a line under the total): one basic line; AED 0.00 while the customer pays CDW
  `Insurance Excess amount in case of an accident or damage to the vehicle: AED ${p.excess} + VAT.`
];
const TERMS_AR = p => [
  'في حالة عدم الدفع من قبل المستأجر، يُلغى الخصم الممنوح وتُسترد رسوم الإيجار الفعلية بالطرق القانونية.',
  'تُحتسب على كل عبور لبوابة سالك رسوم من 5 إلى 7 دراهم + ضريبة القيمة المضافة.',
  'تُطبق رسوم إضافية بنسبة 10٪ على جميع المخالفات المرورية بالإضافة إلى قيمة المخالفة الفعلية و20 درهماً (رسوم المعرفة لهيئة الطرق والمواصلات). لا يجوز للعميل دفع المخالفات مباشرة، ويجب دفع جميع المخالفات لمكتب التأجير.',
  'جميع سياراتنا لغير المدخنين، وتُفرض رسوم لا تقل عن 500 درهم عن رائحة الدخان أو الحروق.',
  'الأسعار الواردة في الاتفاقية شاملة لضريبة القيمة المضافة المطبقة في دولة الإمارات العربية المتحدة (5٪) مع مراعاة أي تغيير من الهيئة الاتحادية للضرائب.',
  'لقد قرأت الشروط والأحكام الواردة على جانبي هذه الاتفاقية ووافقت عليها، وأؤكد أنه في حال الدفع ببطاقة الائتمان فإن توقيعي أدناه يُعد تفويضاً بخصم المبلغ الإجمالي المستحق من بطاقتي، كما أوافق على دفع جميع رسوم المخالفات المرورية وغيرها من المخالفات.',
  'تتمة الشروط والأحكام على الصفحة الخلفية.',
  'في حال عدم إعادة المركبة أو عدم تمديد العقد في تاريخ الإرجاع المتوقع، يُمدَّد العقد تلقائياً حتى استلام المركبة من قبل مكتب التأجير.',
  'لا يمكن تسوية مبلغ التأمين المدفوع مقابل العقد الساري.',
  'إنهاء العقد قبل موعده: رسوم الإنهاء المبكر 400 درهم للعقود اليومية والأسبوعية و800 درهم للعقود الشهرية (+ ضريبة القيمة المضافة).',
  'في حال فقدان مفتاح السيارة أو تلفه، يلتزم العميل بدفع قيمة التحمل التأميني المذكورة في العقد.',
  `رسوم نقص الوقود: ${p.fuel} درهم لكل 5٪ | الكيلومترات الزائدة: ${p.km} درهم لكل كيلومتر (+ ضريبة القيمة المضافة).`,
  'يمكن للعملاء شراء إعفاء من أضرار التصادم (CDW) مقابل رسوم إضافية. وفي حال وقوع أي حادث أو ضرر للمركبة، يُشترط تقديم تقرير شرطة ساري المفعول لتطبيق تغطية الإعفاء.',
  `قيمة التحمل التأميني في حال وقوع حادث أو ضرر للمركبة: ${p.excess} درهم + ضريبة القيمة المضافة.`
];
// the standard terms as editable templates: {fuel} and {km} are filled with this contract's own rates
const TERM_P = { fuel: '{fuel}', km: '{km}', excess: '{excess}' };
const TERMS_DEFAULT = TERMS_EN(TERM_P).map((en, i) => ({ en, ar: TERMS_AR(TERM_P)[i] }));
const EXCESS_TERM = TERMS_DEFAULT[TERMS_DEFAULT.length - 1];
// v123: own terms (Settings) saved before without the insurance excess get it as the last term: an agreement always states it
const withExcess = list => (list.some(t => /\{excess\}/.test(`${t.en || ''}${t.ar || ''}`)) ? list : [...list, EXCESS_TERM]);
const fillTerm = (t, p) => (Number(p.excess) ? String(t || '') : String(t || '').replace(/(\{excess\})(\s*درهم)?\s*\+\s*(?:VAT|ضريبة القيمة المضافة)/g, '$1$2'))   // nothing to pay: no “+ VAT”
  .replace(/\{fuel\}/g, money(p.fuel)).replace(/\{km\}/g, money(p.km)).replace(/\{excess\}/g, money(p.excess));
const termsOf = (list, p) => withExcess((Array.isArray(list) ? list : []).some(t => String(t.en || '').trim() || String(t.ar || '').trim()) ? list : TERMS_DEFAULT)
  .filter(t => String(t.en || '').trim() || String(t.ar || '').trim()).map(t => ({ en: fillTerm(t.en, p), ar: fillTerm(t.ar, p) }));
const ACK = 'I have read and agreed the terms and conditions on both sides of this agreement and confirm that if payment to be made by credit card my signature below shall constitute authority to debit my credit card company with the total amount due. I also agree to pay charges for traffic and other violations.';
const ACK_AR = 'لقد قرأت الشروط والأحكام الواردة على جانبي هذه الاتفاقية ووافقت عليها، وأؤكد أنه في حال الدفع ببطاقة الائتمان فإن توقيعي أدناه يشكل تفويضاً لشركة بطاقة الائتمان الخاصة بي بخصم المبلغ الإجمالي المستحق. كما أوافق على دفع رسوم مخالفات المرور وغيرها من المخالفات.';
const money = n => (Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const d8 = v => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m ? `${m[3]}-${MON[+m[2] - 1]}-${m[1]}` : ''; };
const dt = v => { const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(String(v || '')); if (!m) return d8(v); const h = +m[4]; return `${m[3]}-${MON[+m[2] - 1]}-${m[1]} ${h % 12 || 12}:${m[5]} ${h >= 12 ? 'PM' : 'AM'}`; };
const dts = v => { const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(String(v || '')); return m ? `${m[3]}-${MON[+m[2] - 1]}-${m[1].slice(2)} ${m[4]}:${m[5]}` : ''; };
// a time stamp with a time zone (created_at) in the local time of the computer
const ldt = v => { const d = new Date(v); if (isNaN(d)) return d8(v); const p = n => String(n).padStart(2, '0'); return dt(`${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`); };
const hours = (a, b) => (Date.parse(String(b).replace(' ', 'T')) - Date.parse(String(a).replace(' ', 'T'))) / 3600000;
const daysOf = (a, b) => Math.max(Math.ceil(hours(a, b) / 24 - 1e-9), 1);
const per = b => ({ day: 'day', week: 'week', month: 'month' })[b] || b;
const asc = s => String(s == null ? '' : s).replace(/[\u2013\u2014]/g, '-').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[^\x20-\x7E\xA0-\xFF]/g, '').replace(/\s+/g, ' ').trim();
const cat = (a, b) => daysOf(a, b) < 30 ? 'Short-term (daily / weekly)' : 'Monthly';
const rent = (a, b, basis, rate) => Math.round(Number(rate || 0) * daysOf(a, b) / ({ day: 1, week: 7, month: 30 }[basis] || 1) * 100) / 100;
const TERMS = TERMS_EN({ fuel: money(18.25), km: money(0.5), excess: money(1500) });
const vat5 = n => Math.round(Number(n || 0) * 5) / 100;
const phone = s => s ? '+' + String(s).replace(/^\+/, '') : '';
// v106: a free-days invoice (value line + 100% discount line) shown as ONE line: the days, their value, no charge
function freeLines(inv) {
  const ls = inv.lines || [];
  if (inv.kind !== 'free' || ls.length < 2) return ls;
  const pos = ls.filter(l => Number(l.amount) > 0), value = pos.reduce((t, l) => t + Number(l.amount), 0), days = pos.reduce((t, l) => t + Number(l.qty || 0), 0);
  const m = /(\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}) to (\d{2}\/\d{2}\/\d{4} \d{2}:\d{2})/.exec((pos[0] || {}).detail || '');
  return [{ label: `Free days (complimentary) · ${days} day${days === 1 ? '' : 's'}`, qty: days, rate: 0, amount: 0, vat: true, free: true,
    detail: `${m ? `${m[1]} to ${m[2]} · ` : ''}value AED ${money(value)} · 100% discount, no charge` }];
}
// v120: the rent invoice of a reservation / rental with free days also lists them (days and period as on the agreement, AED 0).
// Only shown: the saved invoice, its lines and totals stay as they are; read from the rental at the moment of printing.
function freeInfo(inv, a) {
  const n = Number(a && a.free_days || 0);
  if (!(n > 0) || !a.close_at || inv.kind !== 'rental' || inv.status === 'void' || Number(inv.total) < 0 || (inv.head && inv.head !== 'rent')) return null;
  const fr = (a.renewals || []).filter(r => r.status === 'active').sort((x, y) => String(x.from_at).localeCompare(String(y.from_at)))[0];
  const to = String(fr ? fr.from_at : a.close_at).slice(0, 16).replace(' ', 'T');
  return { days: n, from: minusDays(to, n), to };
}
function invLines(inv, a) {
  const ls = freeLines(inv), f = freeInfo(inv, a);
  if (!f || ls.some(l => l.free)) return ls;
  let at = 0; ls.forEach((l, i) => { if (/^(rent|discount)/i.test(l.label || '')) at = i + 1; });
  return [...ls.slice(0, at), { label: `Free days (${f.days})`, detail: `${dt(f.from)} - ${dt(f.to)} · complimentary, no charge`, qty: f.days, rate: 0, amount: 0, vat: true, free: true }, ...ls.slice(at)];
}
// insurance excess (AED, + VAT): the vehicle's own amount, else the standard one (Rentals → Settings), else 1,500
// v80: CDW (full insurance) on the rental → no insurance excess for the customer
const CDW_RE = /(^|[^a-z])s?cdw([^a-z]|$)|full\s*insurance|collision\s*damage/i;
// v123: a reservation goes by its own charges (its invoice may be from before CDW was added or taken off)
const hasCdw = a => { const res = !('version' in a) && !!a.res_no && !a.returned_at, inv = res ? [] : (a.invoices || []).filter(i => i.status === 'issued');
  const lines = inv.length ? inv.flatMap(i => i.lines || []) : (a.extras || []);
  return lines.filter(x => CDW_RE.test(x.label || '')).reduce((t, x) => t + Number(x.amount || 0), 0) > 0.005; };
// v123: CDW period by period — the first period and every renewal: covered when CDW was bought for it (its invoice, its extras, or a charge
// added while it runs). → [{from, to, cdw}], neighbours with the same answer joined. o.proposed: a renewal sent to the customer before it is paid.
function cdwPeriods(a, o = {}) {
  const T16 = v => String(v || '').slice(0, 16).replace(' ', 'T'), p = o.proposed || null, isCdw = x => CDW_RE.test(x.label || '');
  const dubai = v => { const d = new Date(v); return isNaN(d) ? T16(v) : new Date(d.getTime() + 4 * 3600e3).toISOString().slice(0, 16); };
  if (o.cdw != null) return [{ from: T16(a.open_at), to: T16(p ? p.to_at : a.close_at), cdw: !!o.cdw }];
  const sum = l => (l || []).filter(isCdw).reduce((t, x) => t + Number(x.amount || 0), 0);
  if (!('version' in a) && a.res_no && !a.returned_at) return [{ from: T16(a.open_at), to: T16(a.close_at), cdw: sum(a.extras) > 0.005 }];   // a reservation: its own charges
  const ren = (a.renewals || []).filter(r => r.status === 'active' && !(p && p.id === r.id)).concat(p && p.to_at ? [{ id: p.id, from_at: p.from_at || a.close_at, to_at: p.to_at, extras: p.extras, invoice_id: p.invoice_id }] : [])
    .sort((x, y) => T16(x.from_at).localeCompare(T16(y.from_at)));
  const per = [{ from: T16(a.open_at), to: T16(ren.length ? ren[0].from_at : a.close_at), n: 0 }].concat(ren.map(r => ({ id: r.id, inv: r.invoice_id, x: r.extras, from: T16(r.from_at), to: T16(r.to_at), n: 0 })));
  const inv = (a.invoices || []).filter(i => i.status === 'issued');
  inv.forEach(i => { const n = sum(i.lines); if (!n) return;
    const at = T16(i.period_from) || dubai(i.created_at || i.invoice_date);
    const own = per.find(q => q.id != null && (q.id === i.renewal_id || q.inv === i.id)) || (i.kind === 'rental' ? per[0] : per.filter(q => q.from <= at).pop() || per[0]);
    own.n += n; });
  per.forEach((q, k) => { if (k && !inv.some(i => i.id === q.inv || i.renewal_id === q.id)) q.n += sum(q.x); });   // a renewal without its invoice here yet
  if (!inv.length) per[0].n += sum(a.extras);
  return per.reduce((l, q) => { const c = q.n > 0.005, last = l[l.length - 1]; if (last && last.cdw === c) last.to = q.to; else l.push({ from: q.from, to: q.to, cdw: c }); return l; }, []);
}
const excessOf = (a, o = {}) => { const x = [o.excess, (a.vehicle || {}).insurance_excess, o.excessDefault].find(n => n != null && n !== '' && Number(n) > 0); return x != null ? Number(x) : 1500; };

// the company logo drawn at its own proportions inside a box (never stretched or cut)
function drawLogo(doc, src, x, y, maxW, maxH) {
  if (!src) return 0;
  let w = maxW, h = maxH;
  try { const p = doc.getImageProperties(src); const r = p.width / p.height; if (maxW / maxH > r) { h = maxH; w = h * r; } else { w = maxW; h = w / r; } } catch (e) { h = maxW * 356 / 841; w = maxW; }
  doc.addImage(src, 'PNG', x, y, w, h, undefined, 'FAST');
  return h;
}
// one shared kit for every document: Latin (helvetica) + Arabic (embedded DejaVu subset, shaped by jsPDF)
// v104: "YYYY-MM-DDTHH:MM" minus whole days (local time, as the rental dates are kept)
function minusDays(s, n) { const d = new Date(String(s).slice(0, 19).replace(' ', 'T')); d.setDate(d.getDate() - n); const z = x => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`; }
// v110: black & white printing — every text and line in black (white text on dark bars stays white), dark fills
// (navy headers) black, light fills kept. Applied to each document as it is made.
// v110: "GB" → "United Kingdom" (full names on the prints; a name or an unknown code stays as it is)
function cname(v) {
  const s = String(v || '').trim(); if (!/^[A-Za-z]{2}$/.test(s)) return s;
  const C = (typeof window !== 'undefined' && window.PCRCountries) || null;
  const c = C && (C.byCode ? C.byCode(s.toUpperCase()) : C.get ? C.get(s.toUpperCase()) : null);
  return (c && (c.name || c[1])) || s;
}
function mono(doc) {
  if (!doc || doc.__mono) return doc;
  doc.__mono = true;
  const lum = (r, g, b) => (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const args = a => (a.length >= 3 ? [Number(a[0]), Number(a[1]), Number(a[2])] : typeof a[0] === 'string' && /^#/.test(a[0]) ? [1, 3, 5].map(i => parseInt(a[0].slice(i, i + 2), 16)) : [Number(a[0]), Number(a[0]), Number(a[0])]);
  const st = doc.setTextColor.bind(doc), sd = doc.setDrawColor.bind(doc), sf = doc.setFillColor.bind(doc);
  doc.setTextColor = (...a) => { const [r, g, b] = args(a); return lum(r, g, b) > 0.92 ? st(255, 255, 255) : st(0, 0, 0); };
  doc.setDrawColor = (...a) => { const [r, g, b] = args(a); return lum(r, g, b) > 0.97 ? sd(255, 255, 255) : sd(0, 0, 0); };
  doc.setFillColor = (...a) => { const [r, g, b] = args(a); return lum(r, g, b) < 0.6 ? sf(0, 0, 0) : sf(r, g, b); };
  return doc;
}
function kit(doc, o) {
  mono(doc);
  const INK = [22, 28, 45], SOFT = [100, 108, 124], LINE = [196, 202, 212], BRAND = [31, 73, 125];
  let ar = false;
  if (o.arabic) { try { doc.addFileToVFS('pcr-ar.ttf', o.arabic); doc.addFont('pcr-ar.ttf', 'PCRAr', 'normal'); ar = true; } catch (e) { ar = false; } }
  const color = c => doc.setTextColor(c[0], c[1], c[2]);
  const T = (s, x, y, opt = {}) => { doc.setFont('helvetica', opt.bold ? 'bold' : 'normal'); doc.setFontSize(opt.size || 7); color(opt.color || INK); doc.text(asc(s), x, y, { align: opt.align || 'left', maxWidth: opt.max }); };
  // Arabic: right-aligned, reordered for display; brackets swapped because the line is mirrored
  const AR = (s, x, y, opt = {}) => { if (!ar || !s) return; doc.setFont('PCRAr', 'normal'); doc.setFontSize(opt.size || 6.4); color(opt.color || INK);
    doc.text(String(s).replace(/[()]/g, c => (c === '(' ? ')' : '(')), x, y, { align: opt.align || 'right', isInputVisual: false, isOutputVisual: true, isInputRtl: true, isOutputRtl: false }); };
  const wrap = (s, w, size, arabic) => { doc.setFont(arabic ? 'PCRAr' : 'helvetica', 'normal'); doc.setFontSize(size); return doc.splitTextToSize(arabic ? String(s) : asc(s), w); };
  const rect = (x, y, w, h, fill, line = true) => { doc.setDrawColor(LINE[0], LINE[1], LINE[2]); doc.setLineWidth(0.5); if (fill) { doc.setFillColor(fill[0], fill[1], fill[2]); doc.rect(x, y, w, h, line ? 'FD' : 'F'); } else doc.rect(x, y, w, h); };
  return { INK, SOFT, LINE, BRAND, ar, T, AR, wrap, rect };
}

/* ------------------------------ rental agreement (one A4 page) ------------------------------ */
// o: {brand (logo + footer; off = company letterhead), logo, arabic (base64 TTF), proposed: {to_at, rate, rate_basis, total},
//     officer, exchanges: [...]}. Returns {doc, overflow}.
function agreementPdf(J, a, o = {}) {
  let r;
  for (const scale of [1.2, 1.14, 1.08, 1, 0.95, 0.9, 0.86]) { r = agreementLayout(J, a, o, scale, 1); if (!r.overflow) return r; }
  // still too long (many or long terms): only the terms get smaller, the rest stays readable
  for (const ts of [0.94, 0.88, 0.82, 0.76, 0.7, 0.64, 0.58]) { r = agreementLayout(J, a, o, 0.86, ts); if (!r.overflow) return r; }
  return r;
}
function agreementLayout(J, a, o, S, TS = 1) {
  const doc = new J({ unit: 'pt', format: 'a4', compress: true });
  // v110: printed from a reservation (no rental yet) → Departure Km and Fuel stay empty until the rental is finalised
  const resPrint = !('version' in a) && !!a.res_no && !a.returned_at;   // a reservation (a rental always has a version)
  const W = 595.28, H = 841.89, L = 20, R = W - 20, CW = R - L;
  const brand = !!o.brand;
  const TOP = brand ? 16 : 100, BOTTOM = brand ? H - 26 : H - 58;    // letterhead: room for its printed header and footer
  const K = kit(doc, o), { T, AR, wrap, rect, SOFT, BRAND } = K, LABEL = [0, 0, 0];
  const c = Object.assign({}, o.customerExtra || {}, ...Object.entries(a.customer || {}).filter(([, val]) => val != null && val !== '').map(([k, val]) => ({ [k]: val }))), v = a.vehicle || {}, co = a.company || null, drivers = a.drivers || [];
  const p = o.proposed || null, closeAt = p ? p.to_at : a.close_at;
  const fs = n => n * S;
  // section bar: English left, Arabic right
  const bar = (en, ar, x, y, w) => { doc.setFillColor(BRAND[0], BRAND[1], BRAND[2]); doc.rect(x, y, w, fs(10.5), 'F'); T(en, x + 4, y + fs(7.6), { bold: true, size: fs(6.6), color: [255, 255, 255] }); AR(ar, x + w - 4, y + fs(7.7), { size: fs(6.6), color: [255, 255, 255] }); return y + fs(10.5); };
  // grid of labelled cells: rows = [[ [en, ar, value, span], ... ], ...]
  const grid = (x, y, w, cols, rows) => {
    const cw = w / cols, rh = fs(17);
    rows.forEach(row => { let cx = x; row.forEach(([en, ar, val, span = 1]) => {
      const ww = cw * span; rect(cx, y, ww, rh);
      T(en, cx + 3, y + fs(6), { size: fs(5.3), color: LABEL });
      // the Arabic label gets what is left of the cell; it is made smaller rather than overlapping
      if (K.ar && ar) { doc.setFont('helvetica', 'normal'); doc.setFontSize(fs(5.3)); const room = ww - 10 - doc.getTextWidth(asc(en)); doc.setFont('PCRAr', 'normal'); let z = fs(5.3); while (z > fs(3.6) && doc.getTextWidth(ar) * z / fs(5.3) > room) z -= 0.2; doc.setFontSize(fs(5.3)); if (doc.getTextWidth(ar) * z / fs(5.3) <= room) AR(ar, cx + ww - 3, y + fs(6.1), { size: z, color: LABEL }); }
      let vz = fs(6.9); if (val) { doc.setFont('helvetica', 'normal'); doc.setFontSize(vz); while (vz > fs(5) && doc.getTextWidth(asc(val)) > ww - 6) { vz -= 0.2; doc.setFontSize(vz); } }
      T(val || '', cx + 3, y + fs(13.6), { size: vz, max: ww - 6 }); cx += ww; }); y += rh; });
    return y;
  };
  let y = TOP;
  // header
  const lh = brand && o.logo ? drawLogo(doc, o.logo, L, y + 2, 104, 34) : 0;
  const cy = lh ? y + 2 + lh + fs(9) : y + fs(14);
  T(CO.name, L, cy, { bold: true, size: fs(lh ? 7.6 : 8.4) }); T(`TRN ${CO.trn}`, L, cy + fs(lh ? 9 : 11), { size: fs(lh ? 6.6 : 7) });
  T('RENTAL AGREEMENT', W / 2, y + fs(14), { bold: true, size: fs(12), align: 'center', color: BRAND }); AR('عقد إيجار سيارة', W / 2, y + fs(26), { size: fs(9), align: 'center', color: BRAND });
  T('Contract No.', R, y + fs(9), { size: fs(6.2), align: 'right', color: LABEL }); T(a.agreement_no || a.contract_no || a.res_no || '', R, y + fs(19), { size: fs(8.6), align: 'right' });
  if (p) T(`Renewal to ${dt(p.to_at)}`, R, y + fs(31), { size: fs(6.5), align: 'right', color: [180, 83, 9] });
  y = Math.max(y + (brand ? fs(52) : fs(36)), cy + fs(lh ? 15 : 0));
  // hirer + billing
  const hw = CW * 0.64, bw = CW - hw - 6, bx = L + hw + 6;
  const tourist = c.category === 'tourist' || (!c.eid_no && c.passport_no);
  let yh = bar('Hirer Information', 'معلومات المستأجر', L, y, hw);
  yh = grid(L, yh, hw, 4, [
    [['Name', 'الاسم', c.name, 2], ['Nationality', 'الجنسية', cname(c.nationality)], ['Date of Birth', 'تاريخ الولادة', d8(c.dob)]],
    [[tourist ? 'Passport No.' : 'Emirates ID', tourist ? 'رقم جواز السفر' : 'رقم الهوية الإماراتية', tourist ? c.passport_no : (c.eid_no || c.passport_no)], ['Issue Date', 'تاريخ الإصدار', d8(tourist ? c.passport_issue : (c.eid_no ? c.eid_issue : c.passport_issue))], ['Expiry Date', 'تاريخ الانتهاء', d8(tourist ? c.passport_expiry : c.eid_expiry)], ['Mobile No.', 'رقم الهاتف', phone(c.mobile)]],
    [['WhatsApp No.', 'رقم الواتساب', phone(c.whatsapp)], ['Gender', 'الجنس', ({ male: 'Male', female: 'Female' })[c.gender] || ''], ['E-Mail', 'البريد الإلكتروني', c.email, 2]],
    [['Address', 'عنوان السكن', c.address, 4]],
    [[c.dl_no ? 'UAE Driving License No.' : 'Driving License No.', 'رقم رخصة القيادة', c.dl_no || c.idl_no], ['Place of Issue', 'مكان الصدور', c.dl_no ? 'UAE' : cname(c.idl_country || '')], ['Date of Issue', 'تاريخ الإصدار', d8(c.dl_no ? c.dl_issue : c.idl_issue)], ['Date of Expiry', 'تاريخ الانتهاء', d8(c.dl_no ? c.dl_expiry : c.idl_expiry)]]
  ]);
  const bill = co || {};
  let yb = bar('Billing Information', 'معلومات الفوترة', bx, y, bw);
  yb = grid(bx, yb, bw, 2, [
    [['Name', 'الاسم', co ? co.name : c.name, 2]],
    [['E-mail', 'البريد الإلكتروني', bill.email || c.email, 2]],
    [['TRN No.', 'رقم التسجيل الضريبي', bill.trn || ''], ['Trade License No.', 'رقم الرخصة التجارية', bill.trade_licence || '']],
    [['Phone', 'هاتف', phone(bill.mobile || c.mobile)], ['Contract', 'العقد', a.agreement_no || a.contract_no || a.res_no]],
    [['Address', 'العنوان', bill.address || c.address, 2]]
  ]);
  y = Math.max(yh, yb) + fs(5);
  // additional drivers: only when there are some
  if (drivers.length) {
    y = bar('Additional Driver', 'سائق إضافي', L, y, CW);
    // v94: two lines per driver — the second one with nationality, mobile, ID / passport expiry, licence issue and e-mail
    y = grid(L, y, CW, 6, drivers.slice(0, 3).flatMap(d => [
      [['Name', 'الاسم', d.name, 2], ['D/L No.', 'رقم الرخصة', d.dl_no || d.idl_no], ['Exp. Date', 'تاريخ الانتهاء', d8(d.dl_expiry || d.idl_expiry)],
        ['Emirates ID / Passport', 'الهوية / الجواز', d.eid_no || d.passport_no], ['DOB', 'تاريخ الولادة', d8(d.dob)]],
      [['Nationality', 'الجنسية', cname(d.nationality)], ['Mobile No.', 'رقم الهاتف', phone(d.mobile || d.whatsapp)], ['ID / Passport Expiry', 'انتهاء الهوية / الجواز', d8(d.eid_no ? d.eid_expiry : d.passport_expiry)],
        ['D/L Issue · Place', 'إصدار الرخصة', [d8(d.dl_no ? d.dl_issue : d.idl_issue), d.dl_no ? 'UAE' : cname(d.idl_country || d.dl_country || '')].filter(Boolean).join(' · ')], ['E-Mail', 'البريد الإلكتروني', d.email, 2]]]));
    y += fs(5);
  }
  // vehicle + charges
  const vw = CW * 0.56, cx0 = L + vw + 6, chw = CW - vw - 6;
  const days = daysOf(a.open_at, closeAt), monthly = daysOf(a.open_at, closeAt) >= 30;
  let yv = bar('Vehicle Details', 'بيانات السيارة', L, y, vw);
  yv = grid(L, yv, vw, 3, [
    [['Car', 'سيارة', [v.make, v.model, v.model_year].filter(Boolean).join(' '), 2], ['Type', 'النوع', v.body_type]],
    [['Plate Number', 'رقم السيارة', v.plate], ['Color', 'اللون', v.color], ['Location', 'بلد المنشأ', v.emirate || 'Dubai']],
    [['On Hire Date & Time', 'تاريخ ووقت الاستئجار', dt(a.open_at)], ['Off Hire Date & Time', 'تاريخ ووقت الإرجاع', dt(closeAt)], ['Departure Km', 'كم عند المغادرة', !resPrint && a.km_out != null ? Number(a.km_out).toLocaleString('en-US') : '']],
    [['Fuel', 'الوقود', !resPrint && a.fuel_out != null ? a.fuel_out + '%' : ''], [monthly ? 'Km Limit / 30 Days' : 'Daily Km Limit', monthly ? 'حد الكيلومترات / 30 يوماً' : 'حد الكيلومتر اليومي', monthly ? Number(a.km_limit_month || 4500).toLocaleString('en-US') : String(a.km_limit_daily || 200)], ['No. of Days', 'عدد الأيام', String(days)]]
  ]);
  // charges
  const basis = p ? p.rate_basis : a.rate_basis, rate = p ? p.rate : a.rate;
  // v104: free days — the rent is charged up to the end of the paid days; the free days are listed at AED 0
  const fd = p ? 0 : Number(a.free_days || 0), payEnd = fd ? minusDays(a.close_at, fd) : a.close_at;
  const rentAmt = p ? rent(a.close_at, p.to_at, basis, rate) : rent(a.open_at, payEnd, basis, rate);
  const ex = p ? [] : (a.extras || []).filter(e => Number(e.amount));
  const pick = re => ex.filter(e => re.test(e.label || '')).reduce((s, e) => s + Number(e.amount), 0);
  const known = /deliver|pick|cdw|collision|deposit waiver|waiver|discount/i;
  const rows = [['Applied Rent', 'الإيجار المطبق', `${money(rate)} /per ${per(basis)}`, rentAmt], ['Delivery Charges', 'رسوم التوصيل', '', pick(/deliver/i)], ['Pickup Charges', 'رسوم الاستلام', '', pick(/pick/i)],
    ['Other Charges', 'رسوم الخدمات الإضافية', '', ex.filter(e => !known.test(e.label || '')).reduce((s, e) => s + Number(e.amount), 0)], ['CDW', 'ضرر المواجهة', '', pick(/cdw|collision/i)],
    ['Deposit Waiver', 'التنازل عن الودائع', '', pick(/waiver/i)]];
  if (pick(/discount/i)) rows.push(['Discount', 'الخصم', '', pick(/discount/i)]);
  if (fd) rows.splice(1, 0, [`Free Days (${fd})`, 'أيام مجانية', [`${dt(payEnd)} -`, dt(a.close_at)], 0]);
  const taxable = rows.reduce((s, r) => s + r[3], 0), total = taxable + (p ? vat5(rentAmt) : vat5(rentAmt) + ex.reduce((s, e) => s + (e.vat === false ? 0 : vat5(e.amount)), 0));
  let yc = bar('Rental Charges Information', 'معلومات الرسوم', cx0, y, chw);
  const rh = fs(11.2);
  // VAT on its own row; the refundable deposit is listed after the total (it is not part of it)
  // the refundable deposit is part of the amount charged at the start (renewals: already held, not charged again);
  // the insurance excess is not a charge of the rental: it stands in the terms (term 14, v123)
  const totAll = p ? Number(p.total || total) : total, vatAmt = Math.round((totAll - taxable) * 100) / 100;
  const dep = Number(a.deposit || 0);
  // v124: a deposit taken over from a rental before: which one, and the day it was first received
  const dpf = ((o.deposit && o.deposit.from) || []).find(x => x.kind === 'moved' || x.kind === 'account'), depSub = dpf && dep > 0 ? [`previous deposit${dpf.from_no ? ' ' + dpf.from_no : ''}`, `received ${d8(dpf.first_on)}`] : '';
  // v108: old balance of the customer's earlier rentals (live) — its own row, added to the total; the parts below it
  const ob = !p && o.oldBalance && Number(o.oldBalance.amount) > 0.005 ? o.oldBalance : null, obAmt = ob ? Number(ob.amount) : 0;
  rows.concat([['VAT 5%', 'ضريبة القيمة المضافة 5%', '', vatAmt],
    p ? ['Deposit (held, refundable)', 'تأمين مسترد', '', dep] : ['Deposit (refundable)', 'تأمين مسترد', depSub, dep]],
    ob ? [['Old Balance', 'الرصيد السابق', '', obAmt], [`${ob.parts} · ${(ob.contracts || []).join(', ')}`, '', '', '', 'note']] : [], [
    [p ? 'Total (Inc. VAT)' : ob ? 'Total (Inc. VAT, Deposit & Old Bal.)' : 'Total (Inc. VAT & Deposit)', 'المجموع', '', p ? totAll : totAll + dep + obAmt, 'tot']]).forEach(r => {
    if (r[4] === 'note') {   // v108: one line of small text across the row (what the old balance is made of)
      const nl = wrap(String(r[0] || ''), chw - 6, fs(5.4)).slice(0, 3), nh = Math.max(rh * 0.8, nl.length * fs(6.4) + fs(3));
      rect(cx0, yc, chw, nh, [253, 246, 235]); nl.forEach((t, i) => T(t, cx0 + 3, yc + fs(6) + i * fs(6.4), { size: fs(5.4), color: LABEL })); yc += nh; return; }
    const last = r[4] === 'tot', amt = typeof r[3] === 'number' ? money(r[3]) : r[3];
    // v120: the small text (rate, free-day dates) stays between the Arabic label and the amount: a period goes on two lines, and it gets smaller if needed
    let sub = r[2] ? [].concat(r[2]) : [], sz = fs(5.4);
    if (sub.length) {
      doc.setFont('helvetica', last ? 'bold' : 'normal'); doc.setFontSize(fs(6.6)); const room = chw * 0.36 - 3 - doc.getTextWidth(asc(amt)) - fs(4);
      const wide = () => { doc.setFont('helvetica', 'normal'); doc.setFontSize(sz); return Math.max(...sub.map(t => doc.getTextWidth(asc(t)))); };
      while (sz > fs(3.8) && wide() > room) sz -= 0.1;
    }
    const h = sub.length > 1 ? rh + (sub.length - 1) * fs(5.6) : rh, mid = yc + (h - rh) / 2 + rh;
    rect(cx0, yc, chw, h, last ? [236, 241, 248] : null);
    T(r[0], cx0 + 3, mid - fs(3.4), { size: fs(6.3), bold: last }); AR(r[1], cx0 + chw * 0.62, mid - fs(3.3), { size: fs(5.4), color: LABEL });
    sub.forEach((t, i) => T(t, cx0 + chw * 0.64, (sub.length > 1 ? yc + rh - fs(3.8) + i * fs(5.8) : mid - fs(3.4)), { size: sz, color: LABEL }));
    T(amt, cx0 + chw - 3, mid - fs(3.4), { size: fs(6.6), align: 'right', bold: last }); yc += h; });
  y = Math.max(yv, yc) + fs(5);
  // vehicle replacement history (only when the vehicle was exchanged)
  const exch = o.exchanges || a.exchanges || [];
  if (exch.length) {
    y = bar('Vehicle Replacement History', 'سجل استبدال السيارة', L, y, CW);
    y = grid(L, y, CW, 7, exch.slice(0, 3).map(e => [['Plate', 'رقم السيارة', e.old_plate], ['Out Date', 'تاريخ الخروج', dts(e.old_from)], ['In Date', 'تاريخ الدخول', dts(e.at)],
      ['KM Out', 'كم الخروج', e.old_km_out != null ? String(e.old_km_out) : ''], ['KM In', 'كم الدخول', e.old_km_in != null ? String(e.old_km_in) : ''], ['Fuel Out', 'وقود الخروج', e.old_fuel_out != null ? e.old_fuel_out + '%' : ''], ['Fuel In', 'وقود الدخول', e.old_fuel_in != null ? e.old_fuel_in + '%' : '']]));
    y += fs(5);
  }
  // remarks
  if (a.notes) { y = bar('Additional Remarks', 'ملاحظات إضافية', L, y, CW); const nl = wrap(a.notes, CW - 8, fs(6.6)); rect(L, y, CW, nl.length * fs(8) + fs(5)); nl.forEach((l, i) => T(l, L + 4, y + fs(8) + i * fs(8), { size: fs(6.6) })); y += nl.length * fs(8) + fs(10); }
  // card authorisation (filled in)
  const idno = c.eid_no || c.passport_no || '________', cno = a.agreement_no || a.contract_no || a.res_no || '________';
  const auth = `I am ${c.name || '________'} holder of Emirates ID / Passport No. ${idno}, I authorize Premium Car Rentals to debit from my credit/debit card No. ____________________ to pay all dues related to Contract No. ${cno}.`;
  const authAr = `أنا ${c.name || '________'} حامل الهوية الإماراتية / جواز السفر رقم ${idno}، أفوض Premium Car Rentals بالخصم من بطاقة الائتمان / الخصم الخاصة بي رقم ____________________ لدفع جميع المستحقات المتعلقة بالعقد رقم ${cno}.`;
  y = bar('Card Authorization', 'تفويض البطاقة', L, y, CW);
  const al = wrap(auth, CW - 8, fs(6.3)), aal = K.ar ? wrap(authAr, CW - 8, fs(6.3), true) : [];
  const ah = (al.length + aal.length) * fs(7.6) + fs(5); rect(L, y, CW, ah);
  al.forEach((l, i) => T(l, L + 4, y + fs(7.5) + i * fs(7.6), { size: fs(6.3) }));
  aal.forEach((l, i) => AR(l, R - 4, y + fs(7.5) + (al.length + i) * fs(7.6), { size: fs(6.3) }));
  y += ah + fs(5);
  // terms: English left, Arabic right — every clause, same numbering
  // v123: the excess is 0 while the customer pays CDW: the period the contract runs to (the last renewal, else the rental) decides
  const cdw = cdwPeriods(a, o).pop().cdw, pol = { fuel: a.fuel_rate ?? 18.25, km: a.extra_km_rate ?? 0.5, excess: cdw ? 0 : excessOf(a, o) };
  const terms = termsOf(o.terms, pol);
  y = bar('Terms and Conditions', 'الشروط والأحكام', L, y, CW);
  const colW = (CW - 14) / 2, tfs = fs(5.9) * TS, tlh = fs(6.9) * TS;
  const en = terms.map((t, i) => wrap(t.en ? `${i + 1}. ${t.en}` : `${i + 1}.`, colW - 8, tfs));
  const arl = K.ar ? terms.map((t, i) => (t.ar ? wrap(t.ar, colW - 14, tfs, true) : ['']).map((l, j) => [l, j === 0 ? `${i + 1}.` : ''])) : [];
  const enH = en.reduce((s, x) => s + x.length, 0) * tlh + en.length * fs(1.2) * TS, arH = arl.reduce((s, x) => s + x.length, 0) * tlh + arl.length * fs(1.2) * TS;
  const th = Math.max(enH, arH) + fs(6); rect(L, y, CW, th); doc.setDrawColor(K.LINE[0], K.LINE[1], K.LINE[2]); doc.line(L + CW / 2, y, L + CW / 2, y + th);
  let ty = y + fs(7.5); en.forEach(lines => { lines.forEach(l => { T(l, L + 4, ty, { size: tfs }); ty += tlh; }); ty += fs(1.2) * TS; });
  ty = y + fs(7.5); arl.forEach(lines => { lines.forEach(([l, n]) => { if (n) T(n, R - 4, ty, { size: tfs, align: 'right' }); AR(l, R - 16, ty, { size: tfs }); ty += tlh; }); ty += fs(1.2) * TS; });
  if (!K.ar) T('(Arabic text could not be loaded)', R - 4, y + fs(7.5), { size: tfs, align: 'right', color: SOFT });
  y += th + fs(5);
  // acknowledgement
  y = bar('Acknowledgement from Hirer', 'إقرار من المستأجر', L, y, CW);
  const kl = wrap(ACK, CW - 8, fs(6.2)), kal = K.ar ? wrap(ACK_AR, CW - 8, fs(6.2), true) : [];
  const kh = (kl.length + kal.length) * fs(7.4) + fs(5); rect(L, y, CW, kh);
  kal.forEach((l, i) => AR(l, R - 4, y + fs(7.4) + i * fs(7.4), { size: fs(6.2) }));
  kl.forEach((l, i) => T(l, L + 4, y + fs(7.4) + (kal.length + i) * fs(7.4), { size: fs(6.2) }));
  y += kh + fs(14);
  // officer (printed) · customer name and signature
  // "Officer Name | اسم الموظف  <name>": each part measured, so the name never runs into the Arabic
  const sigLabel = (en, ar, x, yy) => {
    doc.setFont('helvetica', 'normal'); doc.setFontSize(fs(6.6)); const ew = doc.getTextWidth(asc(en));
    let aw = 0; if (K.ar) { doc.setFont('PCRAr', 'normal'); doc.setFontSize(fs(6.2)); aw = doc.getTextWidth(ar); }
    T(en, x, yy, { size: fs(6.6), color: LABEL }); AR(ar, x + ew + 4 + aw, yy, { size: fs(6.2), color: LABEL });
    return x + ew + 4 + aw + fs(8);
  };
  T(o.officer || '', sigLabel('Officer Name |', 'اسم الموظف', L, y), y, { size: fs(7), bold: true, max: W / 2 - L - 120 });
  T(c.name || '', sigLabel('Customer Name |', 'اسم العميل', W / 2, y), y, { size: fs(7), bold: true, max: R - W / 2 - 110 });
  y += fs(22);
  const sx = sigLabel('Signature |', 'التوقيع', W / 2, y);
  doc.setDrawColor(120, 125, 135); doc.line(sx, y + 1, R, y + 1);
  y += fs(6);
  if (brand) {
    doc.setDrawColor(K.LINE[0], K.LINE[1], K.LINE[2]); doc.line(L, H - 22, R, H - 22);
    T(`${CO.name} · TRN ${CO.trn} · ${CO.address} · Tel ${CO.phone} · ${CO.web}`, W / 2, H - 12, { size: 6.4, align: 'center', color: SOFT });
  }
  doc.setProperties({ title: `Rental Agreement ${a.agreement_no || a.contract_no || a.res_no || ''}`, author: CO.name });
  return { doc, overflow: y > BOTTOM, scale: S, arabic: K.ar };
}

const HEAD_NAME = { rent: 'Rent', delivery: 'Delivery', pickup: 'Pick-up / collection', insurance: 'CDW & waivers', extras: 'Extras', fuel: 'Fuel', mileage: 'Excess mileage', damages: 'Damages', other: 'Other charges', salik: 'Salik', fines: 'Traffic fines', vat: 'VAT 5%' };
const METHOD_NAME = { card: 'Card (POS)', link: 'Payment link', cash: 'Cash', bank: 'Bank transfer', other: 'Other', credit: 'Customer credit' };
// v110: a receipt paid from the security deposit / the customer credit says so
const payText = p => p.source === 'deposit' || (!p.source && p.method === 'other' && p.reference === 'Adjusted from the security deposit') ? 'Adjusted from the security deposit' : p.source === 'credit' || (!p.source && p.method === 'other' && p.reference === 'Adjusted from customer credit') ? 'Adjusted from customer credit' : [METHOD_NAME[p.method] || p.method, p.card_last4 ? `${p.card_network || 'Card'} ****${p.card_last4}` : '', p.reference, p.gateway_ref ? 'gateway ' + p.gateway_ref : '', p.link_ref ? 'link ' + p.link_ref : ''].filter(Boolean).join(' · ');
/* ------------------------------ invoice and receipt: top half of an A4 page ------------------------------ */
// Printed on A4: the whole document, footer included, stays in the TOP HALF of the sheet (148.5 mm).
// It is drawn at full size, made a little smaller when needed; only a very long document (many lines) uses the
// full page, with the footer at the bottom.
const HALF = { W: 595.28, H: 420.94, FULL: 841.89 };
function halfDoc(J, o, build) {
  for (const S of [1, 0.94, 0.88, 0.82, 0.76]) {
    const doc = new J({ unit: 'pt', format: 'a4', compress: true });
    const end = build(doc, kit(doc, o), S, HALF.H);
    if (end <= HALF.H - 26) return doc;
  }
  const doc = new J({ unit: 'pt', format: 'a4', compress: true }); build(doc, kit(doc, o), 1, HALF.FULL); return doc;
}
function halfHead(doc, K, o, S, title, titleAr, no, date) {
  const L = 28, R = HALF.W - 28, { T, AR, SOFT, BRAND } = K, f = n => n * S;
  drawLogo(doc, o.logo, L, f(14), f(86), f(30));
  T(CO.name, L, f(56), { bold: true, size: f(9) });
  T(`TRN ${CO.trn} · ${CO.address}`, L, f(66), { size: f(6.6), color: SOFT, max: 330 });
  T(`Tel ${CO.phone} · ${CO.email} · ${CO.web}`, L, f(75), { size: f(6.6), color: SOFT });
  T(title, R, f(27), { bold: true, size: f(13), align: 'right', color: title === 'VOID' ? [200, 30, 30] : BRAND }); AR(titleAr, R, f(40), { size: f(8.4), color: BRAND });
  T(no, R, f(56), { bold: true, size: f(10), align: 'right' }); T(`Date ${date}`, R, f(67), { size: f(7), align: 'right', color: SOFT });
  doc.setDrawColor(K.LINE[0], K.LINE[1], K.LINE[2]); doc.line(L, f(83), R, f(83));
  return f(96);
}
function halfFoot(doc, K, H, text) {
  doc.setDrawColor(K.LINE[0], K.LINE[1], K.LINE[2]); doc.line(28, H - 22, HALF.W - 28, H - 22);
  K.T(text || 'This is a system generated document and does not require a signature.', HALF.W / 2, H - 12, { size: 6.4, align: 'center', color: K.SOFT });
}
// v114: printed for the customer to sign (switch in the print window, on by default): officer and customer
// signature lines under the document; off → "This is a system generated document and does not require a signature."
function halfSign(doc, K, y, f, o, cust) {
  const L = 28, R = HALF.W - 28, M = HALF.W / 2, { T, SOFT } = K;
  y += f(30);
  doc.setDrawColor(110, 115, 125); doc.setLineWidth(0.5);
  doc.line(L, y, M - 30, y); doc.line(M + 30, y, R, y);
  T('Officer signature', L, y + f(9), { size: f(6.8), color: SOFT }); if (o.officer) T(o.officer, M - 30, y + f(9), { size: f(6.8), align: 'right', bold: true, max: 150 });
  T('Customer signature', M + 30, y + f(9), { size: f(6.8), color: SOFT }); if (cust) T(cust, R, y + f(9), { size: f(6.8), align: 'right', bold: true, max: 150 });
  return y + f(16);
}
const NOSIGN = 'This is a system generated document and does not require a signature.';
// "CNo-000003" (contract) and "RS-000010" (reservation), each with its own label
const refLines = (a, o) => {
  const cno = o.contract || a.agreement_no || a.contract_no || a.res_no || '', rs = '';   // v110: the contract no. only (no RS / RI numbers)
  return [cno ? `Contract No. ${cno}` : '', rs ? `Reservation ${rs}` : ''].filter(Boolean);
};
// invoice of a reservation or rental. o: {logo, arabic, paid (received against it), payments, contract,
//   deposit: {agreed, held} — the refundable security deposit, shown apart from the taxable charges}
function invoicePdf(J, inv, a, o = {}) {
  const doc = halfDoc(J, o, (doc, K, S, H) => {
    const { T, SOFT, BRAND } = K, L = 28, R = HALF.W - 28, f = n => n * S, MID = 318;
    const credit = Number(inv.total) < 0;
    // header: logo + title / number / date; the company and the customer side by side in From / To
    const title = inv.status === 'void' ? 'VOID' : credit ? 'TAX CREDIT NOTE' : 'TAX INVOICE';
    drawLogo(doc, o.logo, L, f(14), f(86), f(30));
    T(title, R, f(25), { bold: true, size: f(13), align: 'right', color: title === 'VOID' ? [200, 30, 30] : BRAND }); K.AR(credit ? 'إشعار دائن ضريبي' : 'فاتورة ضريبية', R, f(37), { size: f(8.4), color: BRAND });
    T(inv.invoice_no, R, f(50), { bold: true, size: f(10), align: 'right' }); T(`${inv.created_at ? ldt(inv.created_at) : d8(inv.invoice_date)}`, R, f(60), { size: f(7.4), align: 'right', color: [0, 0, 0] });
    let y = f(68);
    const c = a.customer || {}, co = a.company, v = a.vehicle || {};
    const kindTxt = ({ rental: 'Rental', renewal: 'Renewal / extension', closing: 'Closing / final settlement', adjustment: 'Adjustment', free: 'Free days (no charge)' })[inv.kind] || '';
    const gap = f(12), bw = (R - L - gap) / 2, lh = f(9.6);
    const addr = co ? (co.address || c.address) : c.address, mail = co ? (co.email || c.email) : c.email;
    const fromL = [[CO.name, 1], [`TRN ${CO.trn}`], ...K.wrap(CO.address, bw - 16, f(7)).map(t => [t]), [`Tel ${CO.phone} · ${CO.email}`], [CO.web]];
    const toL = [[co ? co.name : (c.name || ''), 1], co ? [`TRN ${co.trn || '-'} · Attn. ${c.name || ''}`] : null,
      [`Contract No. ${o.contract || a.agreement_no || a.contract_no || a.res_no || ''}`, 2],
      c.mobile ? [`Mobile ${phone(c.mobile)}`] : null, mail ? [`E-mail ${mail}`] : null,
      ...(addr ? K.wrap(`Address ${addr}`, bw - 16, f(7)).map(t => [t]) : [])].filter(Boolean);
    const bh = Math.max(fromL.length, toL.length) * lh + f(20);
    [['FROM', fromL, L], ['TO', toL, L + bw + gap]].forEach(([t, lines, x]) => {
      doc.setDrawColor(K.LINE[0], K.LINE[1], K.LINE[2]); doc.setLineWidth(0.6); doc.roundedRect(x, y, bw, bh, 3, 3); doc.setFillColor(BRAND[0], BRAND[1], BRAND[2]); doc.rect(x, y, 2.5, bh, 'F');
      T(t, x + 9, y + f(10), { bold: true, size: f(6.4), color: BRAND });
      lines.forEach((l, j) => T(l[0], x + 9, y + f(20) + j * lh, { size: l[1] === 1 ? f(8) : f(7), bold: !!l[1], max: bw - 14 }));
    });
    y += bh + f(8);
    // the rental this invoice is for: vehicle, period, kind
    const free = freeInfo(inv, a);
    const rent = [[v.plate, v.make, v.model, v.model_year].filter(Boolean).join(' '),
      inv.period_from ? (inv.period_to < inv.period_from ? `Returned ${dt(inv.period_to)} · paid until ${dt(inv.period_from)}` : `${dt(inv.period_from)} – ${dt(inv.period_to)}`) : '',
      inv.period_from && !(inv.period_to < inv.period_from) ? `${daysOf(inv.period_from, inv.period_to)} day(s)${free ? ` + ${free.days} free` : ''}` : '', kindTxt, inv.head && inv.head !== 'rent' ? (HEAD_NAME[inv.head] || inv.head) : ''].filter(Boolean).join(' · ');
    if (rent) { T('RENTAL', L, y + f(2), { bold: true, size: f(6.4), color: SOFT }); T(rent, L + f(40), y + f(2), { size: f(7.4), max: R - L - f(40) }); y += f(10); }
    y += f(5);
    const cQ = 380, cR = 440, cV = 490;
    const thead = () => { doc.setFillColor(BRAND[0], BRAND[1], BRAND[2]); doc.rect(L, y, R - L, f(15), 'F');
      [['Description', L + 4, 'left'], ['Qty', cQ, 'right'], ['Rate', cR, 'right'], ['VAT 5%', cV, 'right'], ['Amount', R - 4, 'right']].forEach(h => T(h[0], h[1], y + f(10.5), { bold: true, size: f(7), color: [255, 255, 255], align: h[2] }));
      y += f(15); };
    // full-page mode only (a very long invoice): continue on a new page, footer on every page
    const brk = (need, head) => { if (H !== HALF.FULL || y + need <= H - 30) return; halfFoot(doc, K, H, `${inv.invoice_no} · continued on the next page`); doc.addPage(); y = 36; if (head) thead(); };
    thead();
    invLines(inv, a).forEach((l, i) => {
      const det = K.wrap(l.detail || '', cQ - L - 40, f(6)), h = f(12) + det.length * f(7.2);
      brk(h, true);
      if (i % 2) { doc.setFillColor(246, 247, 250); doc.rect(L, y, R - L, h, 'F'); }
      T(l.label, L + 4, y + f(9), { size: f(7.6), bold: true, max: cQ - L - 40 }); det.forEach((d, j) => T(d, L + 4, y + f(16) + j * f(7.2), { size: f(6), color: SOFT }));
      T(String(l.qty ?? 1), cQ, y + f(9), { size: f(7.6), align: 'right' }); T(money(l.rate ?? l.amount), cR, y + f(9), { size: f(7.6), align: 'right' });
      T(l.vat === false ? '-' : money(vat5(l.amount)), cV, y + f(9), { size: f(7.6), align: 'right' }); T(money(l.amount), R - 4, y + f(9), { size: f(7.6), align: 'right', bold: true });
      y += h;
    });
    doc.setDrawColor(150, 155, 165); doc.line(L, y, R, y); y += f(13);
    brk(f(150), false);
    // the refundable security deposit of a rental invoice is added after the VAT total (no VAT on it)
    const dep = o.deposit, agreed = dep ? Number(dep.agreed || 0) : 0;
    const withDep = !!(dep && agreed > 0 && !credit && inv.kind === 'rental' && inv.status !== 'void');
    const held = withDep ? Math.max(Number(dep.held || 0), 0) : 0;
    // right: totals of this invoice
    const TX = 372, paid = o.paid != null ? Number(o.paid) : null;
    // v108: old balance of the customer's earlier rentals (live, still open there) added to the rental invoice
    const ob = o.oldBalance && Number(o.oldBalance.amount) > 0.005 && !credit && inv.kind === 'rental' && inv.status !== 'void' ? o.oldBalance : null, obAmt = ob ? Number(ob.amount) : 0;
    const grand = Number(inv.total) + (withDep ? agreed : 0) + obAmt, got = paid != null ? paid + held : null, bal = got != null ? grand - got : null;
    let yr = y;
    [['Subtotal (excl. VAT)', inv.subtotal], ['VAT 5%', inv.vat]].concat(withDep || ob ? [['Total incl. VAT', inv.total]] : []).concat(withDep ? [['Security deposit (refundable)', agreed]] : []).concat(ob ? [['Old balance (earlier rentals)', obAmt]] : [])
      .forEach(r => { T(r[0], TX + 6, yr, { size: f(7.4), color: SOFT }); T(money(r[1]), R - 4, yr, { size: f(7.4), align: 'right' }); yr += f(11); });
    doc.setFillColor(31, 42, 68); doc.rect(TX, yr - f(4), R - TX, f(17), 'F');
    T(withDep && ob ? 'TOTAL incl. deposit & old bal.' : ob ? 'TOTAL incl. old balance (AED)' : withDep ? 'TOTAL incl. deposit (AED)' : 'TOTAL incl. VAT (AED)', TX + 6, yr + f(7.5), { bold: true, size: f(7.4), color: [255, 255, 255] }); T(money(grand), R - 4, yr + f(7.5), { bold: true, size: f(8.6), align: 'right', color: [255, 255, 255] });
    yr += f(24);
    if (got != null) [['Amount received', got], ['Balance due', bal]].forEach(r => { T(r[0], TX + 6, yr, { size: f(7.4), color: SOFT }); T(money(r[1]), R - 4, yr, { size: f(7.4), align: 'right', bold: r[0] === 'Balance due' }); yr += f(11); });
    // left: what the security deposit is (refundable, no VAT)
    let yl = y; const LW = TX - L - 16;
    if (withDep) {
      const note = K.wrap('Refundable 30 days after the vehicle is returned, less any unpaid rent, Salik, traffic fines, damages or other charges. Not subject to VAT.', LW - 12, f(6.2));
      const bh = f(16) + note.length * f(7.4);
      doc.setDrawColor(BRAND[0], BRAND[1], BRAND[2]); doc.setFillColor(240, 245, 252); doc.setLineWidth(0.6); doc.rect(L, yl - f(2), LW, bh, 'FD');
      T('SECURITY DEPOSIT (refundable)', L + 6, yl + f(8), { bold: true, size: f(7.6), color: BRAND }); T(`AED ${money(agreed)}`, L + LW - 6, yl + f(8), { bold: true, size: f(8.4), align: 'right', color: BRAND });
      // no "received / not received" line: the invoice is usually printed at delivery, before the deposit is taken
      note.forEach((t, i) => T(t, L + 6, yl + f(18) + i * f(7.4), { size: f(6.2), color: SOFT }));
      yl += bh + f(6);
      // v124: paid with an earlier rental's deposit — its contract, first receipt and date; not collected again
      const df = (dep.from || []).slice(0, 3);
      if (df.length) {
        const dl = df.flatMap(x => K.wrap(`${x.title}: ${x.sub}  =  AED ${money(x.amount)}`, LW - 12, f(6.4))), h2 = f(14) + dl.length * f(7.6);
        doc.setDrawColor(21, 128, 61); doc.setFillColor(238, 249, 242); doc.setLineWidth(0.6); doc.rect(L, yl - f(2), LW, h2, 'FD');
        T('PREVIOUS DEPOSIT USED — not collected again', L + 6, yl + f(7.5), { bold: true, size: f(7), color: [21, 100, 50] });
        dl.forEach((t, i) => T(t, L + 6, yl + f(16.5) + i * f(7.6), { size: f(6.4) })); yl += h2 + f(6);
      }
    }
    if (ob) {   // what the old balance is made of, per earlier contract
      // v124: every invoice, toll group and fine on its own line; with many of them one line per rental
      const nIt = (ob.rentals || []).reduce((n, r) => n + (r.lines || []).length, 0), short = nIt > 12 || !nIt;
      const lines = (ob.rentals || []).flatMap(r => short ? [`${r.agreement_no}: ${r.parts}  =  AED ${money(r.amount)}`]
        : [`${r.agreement_no}${r.period ? ` (${r.period}${r.plate ? `, ${r.plate}` : ''})` : ''}  =  AED ${money(r.amount)}`].concat(r.lines.map(l => `   • ${l.label}${l.no ? ` ${l.no}` : ''}${l.sub ? ` · ${String(l.sub).slice(0, 90)}` : ''}: ${money(l.amount)}`)));
      const wr = lines.flatMap(t => K.wrap(t, LW - 12, f(6.4))), note = K.wrap('Still open on the earlier rental(s) — paid there; the amounts are as on the print date.', LW - 12, f(6));
      const bh = f(16) + wr.length * f(7.6) + note.length * f(7);
      doc.setDrawColor(190, 120, 30); doc.setFillColor(253, 246, 235); doc.setLineWidth(0.6); doc.rect(L, yl - f(2), LW, bh, 'FD');
      T('OLD BALANCE · earlier rentals', L + 6, yl + f(8), { bold: true, size: f(7.6), color: [150, 90, 10] }); T(`AED ${money(obAmt)}`, L + LW - 6, yl + f(8), { bold: true, size: f(8.4), align: 'right', color: [150, 90, 10] });
      wr.forEach((t, i) => T(t, L + 6, yl + f(18) + i * f(7.6), { size: f(6.4) }));
      note.forEach((t, i) => T(t, L + 6, yl + f(18) + wr.length * f(7.6) + i * f(7), { size: f(6), color: SOFT }));
      yl += bh + f(6);
    }
    y = Math.max(yl, yr) + f(2);
    const pl = (o.payments || []).filter(p => p.status === 'posted');
    if (pl.length) {
      T('PAYMENTS RECEIVED AGAINST THIS INVOICE', L, y, { bold: true, size: f(6.4), color: SOFT }); y += f(9);
      pl.forEach(p => { T(`${d8(p.paid_at)} · ${p.receipt_no || ''} · ${payText(p)}`, L, y, { size: f(6.8), max: 400 }); T(money(p.amount), R - 4, y, { size: f(6.8), align: 'right' }); y += f(9.5); });
    }
    // v104: a confirmed renewal is valid already — the note is only for a renewal still waiting for its payment
    const renWait = inv.kind === 'renewal' && inv.status === 'issued' && !(a.renewals || []).some(r => r.invoice_id === inv.id && r.status === 'active');
    if (renWait) { y += f(4); T('The renewal period becomes valid when this invoice is paid.', L, y, { size: f(6.8), bold: true, color: [133, 77, 14] }); y += f(8); }
    if (inv.kind === 'free') { y += f(4); T('Complimentary days: no charge. Shown for the rental period only.', L, y, { size: f(6.8), bold: true, color: [21, 128, 61] }); y += f(8); }
    if (inv.status === 'void' && inv.void_reason) { y += f(4); T(`Void: ${inv.void_reason}`, L, y, { size: f(6.8), color: [200, 30, 30] }); y += f(8); }
    // v128: the copy of the customer in the website account also says the payment status and the main terms
    if (o.state) { y += f(3); T(`Payment status: ${o.state}`, L, y, { size: f(8), bold: true, color: o.state === 'Paid' ? [21, 100, 50] : [150, 40, 20] }); y += f(11); }
    if (o.terms) K.wrap(o.terms, R - L, f(6.4)).forEach(t => { T(t, L, y, { size: f(6.4), color: SOFT }); y += f(7.8); });
    if (o.sign) y = halfSign(doc, K, y, f, o, (a.company && a.company.name) || (a.customer || {}).name || '');
    halfFoot(doc, K, H, `Prices in AED · VAT 5% shown per line · TRN ${CO.trn}${o.sign ? '' : ' · ' + NOSIGN}`);
    return y;
  });
  doc.setProperties({ title: `Invoice ${inv.invoice_no}`, author: CO.name });
  return doc;
}
// payment receipt (top half of A4)
function receiptPdf(J, pay, a, o = {}) {
  const rc = o.receipt, lines = rc ? rc.lines.filter(l => l.status === 'posted') : [{ kind: pay.kind, amount: pay.amount, invoice_no: '', status: pay.status }];
  const src = rc || pay, total = lines.reduce((t, l) => t + (l.kind === 'deposit_refund' ? 0 : Number(l.amount)), 0), refund = lines.filter(l => l.kind === 'deposit_refund').reduce((t, l) => t + Number(l.amount), 0);
  const allVoid = rc ? !lines.length : pay.status !== 'posted';
  const doc = halfDoc(J, o, (doc, K, S, H) => {
    const { T, SOFT, BRAND } = K, L = 28, R = HALF.W - 28, f = n => n * S;
    // v104: one payment received with several methods → one receipt (rc.parts: the receipts of each method)
    const parts = rc && rc.parts && rc.parts.length > 1 ? rc.parts : null;
    let y = halfHead(doc, K, o, S, allVoid ? 'VOID' : 'PAYMENT RECEIPT', 'إيصال دفع', parts ? parts.map(r => r.receipt_no).join(' + ') : (src.receipt_no || pay.receipt_no || `P-${pay.id}`), `${d8(src.paid_at)}`);
    const c = a.customer || {}, co = a.company, refs = refLines(a, o).join(' · ');
    const rows = [['Received from', co ? `${co.name} (${c.name})` : c.name], ['Rental', `${refs} · ${[a.vehicle && a.vehicle.plate, a.vehicle && a.vehicle.make, a.vehicle && a.vehicle.model].filter(Boolean).join(' ')}`],
      ...(a.open_at && a.close_at ? [['Rental period', `${dt(a.open_at)} - ${dt(a.close_at)}${Number(a.free_days) ? ` (incl. ${a.free_days} free day${Number(a.free_days) === 1 ? '' : 's'})` : ''}`]] : []),
      ['Payment method', parts ? parts.map(r => `${payText(r)}: AED ${money(r.total)}`).join(' + ') : payText(src)], ['Received by', parts ? [...new Set(parts.map(r => r.received_by || r.created_by).filter(Boolean))].join(', ') : (src.received_by || src.created_by || '')],
      // v110: paid from the deposit / the credit — what was used and what the deposit is now
      ...((parts || [src]).some(r => r.source === 'deposit') ? [['Security deposit', `AED ${money((parts || [src]).filter(r => r.source === 'deposit').reduce((t, r) => t + Number(r.total ?? lines.reduce((t2, l) => t2 + Number(l.amount), 0)), 0))} used from the deposit · AED ${money((a.payments || []).filter(p => p.status === 'posted' && (p.kind === 'deposit' || p.kind === 'deposit_refund')).reduce((t, p) => t + (p.kind === 'deposit' ? 1 : -1) * Number(p.amount), 0))} still held`]] : []),
      ...((parts || [src]).some(r => r.source === 'credit') ? [['Customer credit', `AED ${money((parts || [src]).filter(r => r.source === 'credit').reduce((t, r) => t + Number(r.total ?? lines.reduce((t2, l) => t2 + Number(l.amount), 0)), 0))} used from the customer credit`]] : []),
      ['Notes', src.note || '']].filter(r => r[1]);
    rows.forEach(r => { T(r[0], L, y, { size: f(7.2), color: SOFT }); T(r[1], 120, y, { size: f(7.6), max: R - 120 }); y += f(12.5); });
    y += f(4);
    doc.setFillColor(BRAND[0], BRAND[1], BRAND[2]); doc.rect(L, y, R - L, f(14), 'F');
    T('Payment for', L + 4, y + f(9.8), { bold: true, size: f(7), color: [255, 255, 255] }); T('Document', 330, y + f(9.8), { bold: true, size: f(7), color: [255, 255, 255] }); T('Amount (AED)', R - 4, y + f(9.8), { bold: true, size: f(7), color: [255, 255, 255], align: 'right' });
    y += f(14);
    // v106: each line says what it paid — the invoice (kind, period, days), what that invoice charges and what is left on it
    const invOf = no => (a.invoices || []).find(i => i.invoice_no === no);
    const KIND = { rental: 'Rental invoice', renewal: 'Renewal / extension invoice', closing: 'Closing invoice', adjustment: 'Invoice', free: 'Free days' };
    const paidOn = id => (a.payments || []).filter(p => p.status === 'posted' && p.invoice_id === id).reduce((t, p) => t + Number(p.amount), 0);
    // v114: a line that paid one PART of an invoice (rent, deposit waiver, delivery, Salik …) shows only that part:
    // its own charges, VAT and what is left of it (o.partHead gives the part of an invoice line, as in Receive payment)
    const partOf = (inv, l) => {
      if (!o.partHead || !l.note) return null;
      const all = freeLines(inv).filter(x => Math.abs(Number(x.amount || 0)) > 0.005), g = new Map();
      all.forEach(x => { const h = o.partHead(x, inv), e = g.get(h) || { head: h, gross: 0, ls: [] }; e.ls.push(x); e.gross += Number(x.amount) + (x.vat === false || !Number(inv.vat) ? 0 : Number(x.amount) * 0.05); g.set(h, e); });
      let list = [...g.values()]; const neg = list.filter(e => e.gross <= 0.005); list = list.filter(e => e.gross > 0.005);
      if (list.length && neg.length) neg.forEach(n => { list[0].ls.push(...n.ls); list[0].gross += n.gross; });
      if (list.length <= 1) return null;
      return list.find(e => e.head === l.note) || null;
    };
    // v114: a Salik trip / parking / DARB / traffic fine line shows its own details (gate, offense, source, amount)
    const itemOf = l => {
      const m = /^(Fine|Salik) (\S+)/.exec(l.item || ''); if (!m) return null;
      const it = ((m[1] === 'Fine' ? a.fines : a.salik) || []).find(z => String(z.ref) === m[2]); if (!it) return null;
      return m[1] === 'Fine' ? [[String(it.offense || '').replace(/[^\x00-\x7F]+/g, ' ').replace(/^[\s/\-·.]+/, '').replace(/\s{2,}/g, ' ').trim(), it.source ? `issued by ${it.source}` : ''].filter(Boolean).join(' · '), `Fine amount AED ${money(it.total)}`].filter(Boolean)
        : [it.gate || '', `Charge AED ${money(it.total)}`].filter(Boolean);
    };
    const detailOf = l => {
      if (l.item) return itemOf(l) || [];
      const inv = l.invoice_no && invOf(l.invoice_no); if (!inv) return [];
      const out = [], pt = partOf(inv, l);
      if (pt) {
        if (inv.period_from && inv.period_to) { const dd = Math.max(1, Math.round((new Date(String(inv.period_to).slice(0, 16)) - new Date(String(inv.period_from).slice(0, 16))) / 864e5)); out.push(`${pt.head} · period ${dt(inv.period_from)} - ${dt(inv.period_to)} (${dd} day${dd === 1 ? '' : 's'})`); }
        const net = pt.ls.reduce((t, x) => t + Number(x.amount), 0), vat = Math.round(pt.ls.reduce((t, x) => t + (x.vat === false || !Number(inv.vat) ? 0 : Number(x.amount) * 0.05), 0) * 100) / 100;
        out.push(`Charges: ${pt.ls.map(x => `${x.label} ${money(x.amount)}`).join(' · ')}${vat ? ` · VAT ${money(vat)}` : ''} = AED ${money(net + vat)}`);
        const paidPart = (a.payments || []).filter(p => p.status === 'posted' && p.invoice_id === inv.id && p.note === pt.head).reduce((t, p) => t + Number(p.amount), 0);
        const left = Math.max(0, Math.round((net + vat - paidPart) * 100) / 100);
        out.push(left > 0.005 ? `Still due on ${pt.head} (${inv.invoice_no}): AED ${money(left)}` : `${pt.head} fully paid · ${inv.invoice_no}`);
        return out;
      }
      if (inv.period_from && inv.period_to) { const dd = Math.max(1, Math.round((new Date(String(inv.period_to).slice(0, 16)) - new Date(String(inv.period_from).slice(0, 16))) / 864e5)); out.push(`${KIND[inv.kind] || 'Invoice'} · period ${dt(inv.period_from)} - ${dt(inv.period_to)} (${dd} day${dd === 1 ? '' : 's'})`); }
      else out.push(KIND[inv.kind] || 'Invoice');
      const ls = (inv.lines || []).filter(x => Number(x.amount)).map(x => `${x.label} ${money(x.amount)}`);
      if (ls.length) out.push(`Charges: ${ls.join(' · ')}${Number(inv.vat) ? ` · VAT ${money(inv.vat)}` : ''} = AED ${money(inv.total)}`);
      const left = Math.max(0, Math.round((Number(inv.total) - paidOn(inv.id)) * 100) / 100);
      out.push(left > 0.005 ? `Still due on ${inv.invoice_no}: AED ${money(left)}` : `${inv.invoice_no} fully paid`);
      return out;
    };
    lines.forEach((l, i) => {
      const det = detailOf(l), rh = f(13) + det.length * f(9);
      if (i % 2) { doc.setFillColor(246, 247, 250); doc.rect(L, y, R - L, rh, 'F'); }
      det.forEach((t, k) => T(t, L + 10, y + f(18) + k * f(9), { size: f(6.4), color: SOFT, max: R - L - 70 }));
      let what = l.item || ({ rent: l.invoice_no ? (l.note && !/^Old balance/.test(l.note) ? l.note : `${HEAD_NAME[l.head] || 'Rent'} invoice`) : 'Advance / on account', deposit: 'Security deposit (refundable 30 days after the vehicle is returned)', deposit_refund: 'Security deposit refunded', fine: 'Traffic fine', salik: 'Salik' })[l.kind] || l.kind;
      // v108: a line paid on an EARLIER rental of the customer (old balance) says which one
      if (l.kind === 'rent' && !l.invoice_no && /credit \/ advance/i.test(l.note || '')) what = 'Credit / advance on account';
      const oldNo = l.agreement_no && l.agreement_no !== a.agreement_no ? l.agreement_no : '';
      if (oldNo) what = `Old balance ${oldNo} · ${what}`;
      T(what, L + 4, y + f(9), { size: f(7.2), max: 300 }); T(l.invoice_no || '', 330, y + f(9), { size: f(7.2) }); T((l.kind === 'deposit_refund' ? '-' : '') + money(l.amount), R - 4, y + f(9), { size: f(7.2), align: 'right' }); y += rh;
    });
    y += f(8);
    doc.setFillColor(31, 42, 68); doc.rect(L, y, R - L, f(24), 'F');
    T(refund && !total ? 'AMOUNT REFUNDED (AED)' : 'TOTAL RECEIVED (AED)', L + 8, y + f(15.5), { bold: true, size: f(8.4), color: [255, 255, 255] });
    T(money(refund && !total ? refund : total), R - 8, y + f(16.5), { bold: true, size: f(12), align: 'right', color: [255, 255, 255] });
    y += f(36);
    if (o.balance != null) { T(`Balance still due on this ${a.agreement_no ? 'rental' : 'reservation'}: AED ${money(Math.max(o.balance, 0))}`, L, y, { size: f(7.4), color: SOFT }); y += f(12); }
    if (!rc && pay.status === 'reversed') { T(`Reversed: ${pay.reverse_reason}`, L, y, { size: f(7.4), color: [200, 30, 30] }); y += f(12); }
    if (o.sign) y = halfSign(doc, K, y - f(8), f, o, (a.company && a.company.name) || c.name || '');
    halfFoot(doc, K, H, o.sign ? `${CO.name} · TRN ${CO.trn} · ${CO.phone} · ${CO.web}` : NOSIGN);
    return y;
  });
  doc.setProperties({ title: `Receipt ${src.receipt_no || pay.id}`, author: CO.name });
  return doc;
}
// v116: service work order — the invoice's page (top half of A4, same header, logo, footer and signature lines; a long one
// takes the full page). o: {logo, sign, officer, terms, prices, typeLabel, statusLabel, vehicle, interval}
function workOrderPdf(J, w, o = {}) {
  const v = o.vehicle || {}, n = x => Number(x).toLocaleString('en-US'), km = x => (x ? `${n(x)} km` : ''), done = w.status === 'completed', dead = w.status === 'cancelled';
  const doc = halfDoc(J, o, (doc, K, S, H) => {
    const { T, SOFT, BRAND } = K, L = 28, R = HALF.W - 28, f = q => q * S, MID = HALF.W / 2 + 8;
    let y = halfHead(doc, K, o, S, 'SERVICE WORK ORDER', '', w.wo_no, d8(w.opened_on));
    const brk = need => { if (H !== HALF.FULL || y + need <= H - 34) return; halfFoot(doc, K, H, `${w.wo_no} · continued on the next page`); doc.addPage(); y = 36; };
    const rows = (list, x, wd) => { let yy = y; list.filter(r => r[1]).forEach(r => { T(r[0], x, yy, { size: f(6.8), color: SOFT }); const ls = K.wrap(r[1], wd - f(82), f(7.4)).slice(0, 3); ls.forEach((t, i) => T(t, x + f(82), yy + i * f(8.6), { size: f(7.4), bold: !!r[2] })); yy += f(11) + (ls.length - 1) * f(8.6); }); return yy; };
    const y1 = rows([['Vehicle', [v.make || w.make, v.model || w.model, v.model_year].filter(Boolean).join(' '), 1], ['Registration', [w.plate_code, w.plate_no].filter(Boolean).join(' '), 1], ['Chassis no.', w.chassis_no],
      ['Mileage at opening', km(w.odometer)], ['Previous service', [km(w.last_service_km), w.last_service_date ? d8(w.last_service_date) : ''].filter(Boolean).join(' · ')], ['Service due at', km(w.next_service_km)]], L, MID - L - 14);
    const y2 = rows([['Status', o.statusLabel || w.status, 1], ['Service type', o.typeLabel || w.wo_type], ['Handling', w.handling === 'customer' ? 'Customer self-service' : 'Arranged by the company'],
      ['Customer', w.customer_name], ['Contract', w.contract_ref ? 'CNo ' + String(w.contract_ref).replace(/^CNo-?/i, '') : ''], ['Contact', [w.customer_mobile ? '+' + w.customer_mobile : '', w.customer_email].filter(Boolean).join(' · ')],
      ['Workshop', [w.vendor, w.vendor_contact].filter(Boolean).join(' · ')], ['Replacement car', w.need_replacement ? 'Required' + (w.replacement_note ? ' · ' + w.replacement_note : '') : '']], MID, R - MID);
    y = Math.max(y1, y2) + f(4);
    const bar = (t, r) => { brk(f(30)); doc.setFillColor(BRAND[0], BRAND[1], BRAND[2]); doc.rect(L, y, R - L, f(14), 'F'); T(t, L + 4, y + f(9.8), { bold: true, size: f(7), color: [255, 255, 255] }); (r || []).forEach(c => T(c[0], c[1], y + f(9.8), { bold: true, size: f(7), color: [255, 255, 255], align: 'right' })); y += f(14); };
    bar('Work to be done');
    T(w.title || '', L + 4, y + f(10), { bold: true, size: f(8), max: R - L - 8 }); y += f(14);
    [w.reason ? 'Reason: ' + w.reason : '', w.description].filter(Boolean).forEach(t => String(t).split('\n').forEach(p => K.wrap(p, R - L - 8, f(7.2)).forEach(l => { brk(f(9)); T(l, L + 4, y + f(6), { size: f(7.2) }); y += f(8.8); })));
    y += f(5);
    const items = w.items || [], prices = o.prices !== false;
    if (items.length) {
      const cQ = 400, cR = 470; bar('Parts and labour', [['Qty', cQ]].concat(prices ? [['Rate', cR], ['Amount (AED)', R - 4]] : []));
      items.forEach((it, i) => { const ls = K.wrap(`${it.kind === 'labour' ? 'Labour: ' : ''}${it.desc}`, cQ - L - 40, f(7.2)), h = f(4) + ls.length * f(8.6); brk(h);
        if (i % 2) { doc.setFillColor(246, 247, 250); doc.rect(L, y, R - L, h, 'F'); }
        ls.forEach((t, j) => T(t, L + 4, y + f(8.4) + j * f(8.6), { size: f(7.2) })); T(String(it.qty ?? 1), cQ, y + f(8.4), { size: f(7.2), align: 'right' });
        if (prices) { T(money(it.price), cR, y + f(8.4), { size: f(7.2), align: 'right' }); T(money(it.amount), R - 4, y + f(8.4), { size: f(7.2), align: 'right' }); } y += h; });
      y += f(6);
    }
    if (done) {
      bar('Service completed');
      const yy = y + f(10); y = yy; const a = rows([['Mileage at service', km(w.completed_km || w.odometer), 1], ['Completed on', w.completed_at ? dt(w.completed_at) : d8(w.completed_on), 1], ['Recorded by', w.completed_by || '']], L + 4, MID - L - 18);
      const b = rows([['Next service at', km(w.next_due_km), 1], ['Invoice ref.', w.invoice_ref || ''], ['Notes', w.completion_notes || '']], MID, R - MID); y = Math.max(a, b);
      if (prices) { brk(f(24)); doc.setFillColor(31, 42, 68); doc.rect(L, y, R - L, f(17), 'F'); T('TOTAL SERVICE COST (AED)', L + 6, y + f(11.5), { bold: true, size: f(7.6), color: [255, 255, 255] }); T(money(w.total), R - 6, y + f(12), { bold: true, size: f(9.4), align: 'right', color: [255, 255, 255] }); y += f(24); }
    } else {
      brk(f(20)); T(dead ? `Cancelled${w.cancel_reason ? ': ' + w.cancel_reason : ''}` : `This work order is ${String(o.statusLabel || w.status).toLowerCase()} - completion mileage, date and cost are not recorded yet.`, L, y + f(8), { size: f(7.2), bold: true, max: R - L }); y += f(16);
      if (!dead) { brk(f(18)); ['Mileage at service', 'Date and time', 'Cost (AED)'].forEach((t, i) => { const x = L + i * (R - L) / 3; T(t, x, y + f(8), { size: f(6.8), color: SOFT }); doc.setDrawColor(150, 155, 165); doc.line(x + f(66), y + f(9), x + (R - L) / 3 - 12, y + f(9)); }); y += f(18); }
    }
    if (o.terms) K.wrap(o.terms, R - L, f(6.4)).forEach(l => { brk(f(8)); T(l, L, y + f(6), { size: f(6.4), color: SOFT }); y += f(7.6); });
    if (o.sign) { brk(f(52)); y = halfSign(doc, K, y - f(4), f, o, w.handling === 'customer' ? w.customer_name || '' : ''); }
    halfFoot(doc, K, H, `Service work order - not a tax invoice · ${CO.name} · TRN ${CO.trn}${o.sign ? '' : ' · ' + NOSIGN}`);
    return y;
  });
  doc.setProperties({ title: `Service work order ${w.wo_no}`, author: CO.name });
  return doc;
}
// final settlement statement of a rental, A4: every invoice and payment, the closing calculation, the balance
function settlementPdf(J, a, o = {}) {
  const doc = new J({ unit: 'pt', format: 'a4', compress: true });
  const K = kit(doc, o), { T, AR, SOFT, BRAND } = K, W = 595.28, L = 32, R = W - 32;
  drawLogo(doc, o.logo, L, 26, 100, 40);
  // o.only: 'salik' | 'fines' → a document with only the Salik trips / the traffic fines (tickets) of the rental
  const ttl = o.only === 'salik' ? ['SALIK TOLL TRIPS', 'رحلات سالك'] : o.only === 'fines' ? ['TRAFFIC FINES', 'المخالفات المرورية'] : a.status === 'closed' ? ['FINAL SETTLEMENT', 'التسوية النهائية'] : ['STATEMENT OF ACCOUNT', 'كشف حساب'];
  T(ttl[0], R, 40, { bold: true, size: 14, align: 'right', color: BRAND }); AR(ttl[1], R, 56, { size: 9, color: BRAND });
  T(a.agreement_no, R, 72, { bold: true, size: 10, align: 'right' }); T(`${CO.name} · TRN ${CO.trn}`, L, 88, { size: 7.4, color: SOFT });
  doc.setDrawColor(K.LINE[0], K.LINE[1], K.LINE[2]); doc.line(L, 96, R, 96);
  const c = a.customer || {}, v = a.vehicle || {};
  let y = 112;
  [['Customer', `${c.name}${a.company ? ' · ' + a.company.name : ''}`], ['Vehicle', [v.plate, v.make, v.model].filter(Boolean).join(' ')],
   ['Agreed period', `${dt(a.open_at)} – ${dt(a.close_at)}`], ['Handed over', a.handover_at ? dt(a.handover_at) : dt(a.open_at)], ['Returned', a.returned_at ? dt(a.returned_at) : 'not yet returned'],
   ['Mileage', a.km_in != null ? `${Number(a.km_out).toLocaleString('en-US')} → ${Number(a.km_in).toLocaleString('en-US')} km (${(a.km_in - a.km_out).toLocaleString('en-US')} km driven)` : `${a.km_out != null ? Number(a.km_out).toLocaleString('en-US') : '-'} km at handover`],
   ['Fuel', a.fuel_in != null ? `${a.fuel_out}% → ${a.fuel_in}%` : `${a.fuel_out ?? '-'}% at handover`]]
    .forEach(r => { T(r[0], L, y, { size: 8, color: SOFT }); T(r[1], L + 100, y, { size: 8.4 }); y += 13; });
  y += 8;
  // nr: number of right-aligned (amount) columns at the end; foot: a bold total row
  const table = (title, head, rows, widths, nr = 1, foot = null) => {
    if (y > 730) { doc.addPage(); y = 40; }
    const al = i => (i >= head.length - nr ? 'right' : 'left'), xs = []; let x0 = L; widths.forEach(w => { xs.push(x0); x0 += w; });
    const px = (i) => (al(i) === 'right' ? (i === head.length - 1 ? R - 5 : xs[i] + widths[i] - 5) : xs[i] + 5);
    doc.setFillColor(BRAND[0], BRAND[1], BRAND[2]); doc.rect(L, y, R - L, 15, 'F'); T(title, L + 5, y + 10.5, { bold: true, size: 8, color: [255, 255, 255] }); y += 15;
    head.forEach((h, i) => T(h, px(i), y + 10, { bold: true, size: 7, color: SOFT, align: al(i) })); y += 14;
    rows.forEach((r, k) => { if (y > 770) { doc.addPage(); y = 40; } if (k % 2) { doc.setFillColor(246, 247, 250); doc.rect(L, y, R - L, 13, 'F'); }
      r.forEach((cell, i) => { doc.setFont('helvetica', 'normal'); doc.setFontSize(7.4); let t = asc(String(cell == null ? '' : cell)).replace(/\s{2,}/g, ' ').replace(/^[\s.\/·]+/, ''); const mw = widths[i] - 8;
        if (doc.getTextWidth(t) > mw) { while (t.length > 1 && doc.getTextWidth(t + '...') > mw) t = t.slice(0, -1); t = t.trimEnd() + '...'; }
        T(t, px(i), y + 9, { size: 7.4, align: al(i) }); }); y += 13; });
    if (foot) { doc.setDrawColor(K.LINE[0], K.LINE[1], K.LINE[2]); doc.line(L, y, R, y); foot.forEach((cell, i) => T(cell, px(i), y + 10, { size: 7.6, bold: true, align: al(i), max: widths[i] - 4 })); y += 15; }
    y += 8;
  };
  const G = o.only ? null : o.ledger;
  if (G) {
    const hs = Object.values(G.heads).filter(h => h.rows.length);
    table('Ledger by category', ['Category', 'Items', 'Charged', 'Paid', 'Balance (AED)'], hs.map(h => [HEAD_NAME[h.key] || h.name || h.key, String(h.rows.length), money(h.charged), money(h.paid), money(h.balance)]), [150, 60, 110, 110, 101], 4);
  }
  const invs = (a.invoices || []).filter(i => i.status !== 'deleted');
  const pI = id => (G ? G.paidInv(id) : 0), iss = invs.filter(i => i.status === 'issued');
  // v103: each invoice with the receipts paid against it (statement of account)
  const allPays = (a.payments || []).filter(p => p.status !== 'deleted');
  if (!o.only && invs.length) {
    if (y > 720) { doc.addPage(); y = 40; }
    const cols = [L + 5, L + 112, L + 170, L + 352], rx = [R - 118, R - 62, R - 5];
    doc.setFillColor(BRAND[0], BRAND[1], BRAND[2]); doc.rect(L, y, R - L, 15, 'F'); T('Invoices & payments', L + 5, y + 10.5, { bold: true, size: 8, color: [255, 255, 255] }); y += 15;
    [['Invoice / receipt', 0], ['Date', 1], ['Category / period · method', 2]].forEach(([h, i]) => T(h, cols[i], y + 10, { bold: true, size: 7, color: SOFT }));
    [['Amount', 0], ['Paid', 1], ['Due (AED)', 2]].forEach(([h, i]) => T(h, rx[i], y + 10, { bold: true, size: 7, color: SOFT, align: 'right' })); y += 14;
    const cut = (t, w) => { let x = asc(String(t || '')); doc.setFontSize(7.4); if (doc.getTextWidth(x) > w) { while (x.length > 1 && doc.getTextWidth(x + '...') > w) x = x.slice(0, -1); x = x.trimEnd() + '...'; } return x; };
    invs.forEach(i => {
      const ip = allPays.filter(p => p.invoice_id === i.id), iss = i.status === 'issued', pd = iss ? pI(i.id) : 0;
      const hh = 14;   // the previous number on its own small line: the period is never cut
      const need = hh + 1 + ip.length * 12 + 4; if (y + need > 780) { doc.addPage(); y = 40; }
      doc.setFillColor(240, 242, 248); doc.rect(L, y, R - L, hh, 'F');
      T(i.invoice_no, cols[0], y + 9.6, { bold: true, size: 7.6 }); T(d8(i.invoice_date), cols[1], y + 9.6, { size: 7.4 });
      T(cut(`${HEAD_NAME[i.head] || i.kind}${i.period_from ? ` · ${dts(i.period_from)} – ${dts(i.period_to)}` : ''}${!iss ? ` · ${i.status}` : ''}`, 178), cols[2], y + 9.6, { size: 7.4 });
      T(money(i.total), rx[0], y + 9.6, { size: 7.6, bold: true, align: 'right' }); T(iss ? money(pd) : '-', rx[1], y + 9.6, { size: 7.4, align: 'right' });
      T(iss ? money(Number(i.total) - pd) : '-', rx[2], y + 9.6, { size: 7.6, bold: true, align: 'right', color: iss && Number(i.total) - pd > 0.005 ? [190, 18, 60] : undefined }); y += hh;
      ip.forEach(p => {
        doc.setDrawColor(200, 205, 215); doc.line(L + 9, y - 1, L + 9, y + 9); doc.line(L + 9, y + 5, L + 14, y + 5);
        T(p.receipt_no || 'Payment', cols[0] + 14, y + 8.4, { size: 7.2, color: p.status === 'posted' ? undefined : SOFT }); T(d8(p.paid_at), cols[1], y + 8.4, { size: 7.2 });
        T(cut(`${payText(p)}${p.status !== 'posted' ? ' · ' + p.status : ''}`, 178), cols[2], y + 8.4, { size: 7.2, color: SOFT });
        T((p.status === 'posted' ? '' : '(') + money(p.amount) + (p.status === 'posted' ? '' : ')'), rx[1], y + 8.4, { size: 7.2, align: 'right' }); y += 12;
      });
      y += 3;
    });
    doc.setDrawColor(K.LINE[0], K.LINE[1], K.LINE[2]); doc.line(L, y, R, y);
    T('Total invoices', cols[0], y + 10, { size: 7.6, bold: true });
    T(money(iss.reduce((t, i) => t + Number(i.total), 0)), rx[0], y + 10, { size: 7.6, bold: true, align: 'right' }); T(money(iss.reduce((t, i) => t + pI(i.id), 0)), rx[1], y + 10, { size: 7.6, bold: true, align: 'right' });
    T(money(iss.reduce((t, i) => t + Number(i.total) - pI(i.id), 0)), rx[2], y + 10, { size: 7.6, bold: true, align: 'right' }); y += 22;
  }
  // Salik and traffic fines with every part of the charge, exactly as stored by Traffic (Salik: trip + AED 1 admin
  // per trip + 5% VAT on both; fines: fine + RTA fee + admin 10% of (fine + RTA fee) + 5% VAT on the admin fee)
  const A = o.account, sum = (l, k) => l.reduce((t, r) => t + Number(r[k] || 0), 0);
  if (A && (A.salik || []).length && o.only !== 'fines') {
    const S = A.salik, dts2 = S.map(r => r.trip_at).filter(Boolean).sort();
    table(`Salik toll trips${S.some(r => /^PK-/.test(String(r.txn_id || ''))) ? ' & parking' : ''}${S.some(r => /^DARB-/.test(String(r.txn_id || ''))) ? ' & DARB' : ''} · ${dt(dts2[0])} – ${dt(dts2[dts2.length - 1])}`, ['Period', 'Trips', 'Trips amount', 'Admin fee', 'VAT 5%', 'Total', 'Paid', 'Due (AED)'],
      [[`${d8(dts2[0])} – ${d8(dts2[dts2.length - 1])}`, String(S.length), money(sum(S, 'amount')), money(sum(S, 'admin_fee')), money(sum(S, 'vat')), money(sum(S, 'total')), money(S.reduce((t, r) => t + (r.status === 'paid' ? Number(r.total) : Number(r.paid || 0)), 0)), money(S.reduce((t, r) => t + (r.status === 'paid' ? 0 : Math.max(Number(r.total) - Number(r.paid || 0), 0)), 0))]],
      [125, 35, 62, 55, 50, 55, 70, 79], 6);
    table('Salik trips in detail', ['Date & time', 'Gate / parking', 'Amount', 'Admin', 'VAT', 'Total (AED)'], S.map(r => [ldt(r.trip_at), [r.gate, r.direction].filter(Boolean).join(' · '), money(r.amount), money(r.admin_fee), money(r.vat), money(r.total)]), [110, 191, 60, 55, 55, 60], 4,
      [`${S.length} trips`, '', money(sum(S, 'amount')), money(sum(S, 'admin_fee')), money(sum(S, 'vat')), money(sum(S, 'total'))]);
  }
  if (A && (A.fines || []).length && o.only !== 'salik') {
    const Fn = A.fines;
    table('Traffic fines', ['Date', 'Ticket / offence', 'Fine', 'RTA fee', 'Admin fee', 'VAT 5%', 'Total', 'Due (AED)'],
      Fn.map(f => [d8(f.fine_at), `${f.ticket_no || ''}${f.ext ? ' · paid by customer to dept.' : ''}${f.offense ? ' · ' + asc(f.offense).replace(/^[\s.\/·]+/, '') : ''}`, money(f.fine_amount), money(f.rta_fee), money(f.admin_fee), money(f.vat), money(f.total), f.status === 'paid' ? '0.00' : money(Math.max(Number(f.total) - Number(f.paid || 0), 0))]),
      [55, 156, 52, 50, 55, 50, 56, 57], 6,
      [`${Fn.length} fine${Fn.length === 1 ? '' : 's'}`, '', money(sum(Fn, 'fine_amount')), money(sum(Fn, 'rta_fee')), money(sum(Fn, 'admin_fee')), money(sum(Fn, 'vat')), money(sum(Fn, 'total')), money(Fn.reduce((t, f) => t + (f.status === 'paid' ? 0 : Math.max(Number(f.total) - Number(f.paid || 0), 0)), 0))]);
  }
  if (o.only === 'fines' && A) {
    // each ticket on its own: everything printed on the RTA / police ticket + the charge parts
    (A.fines || []).forEach(f => {
      if (y > 700) { doc.addPage(); y = 40; }
      doc.setDrawColor(K.LINE[0], K.LINE[1], K.LINE[2]); doc.roundedRect(L, y, R - L, 92, 6, 6); 
      T(`Ticket ${f.ticket_no || '-'}`, L + 10, y + 16, { bold: true, size: 9.4 }); T(ldt(f.fine_at), R - 10, y + 16, { size: 8.4, align: 'right' });
      T(asc(f.offense || '').replace(/^[\s.\/·]+/, '').slice(0, 120), L + 10, y + 30, { size: 8, color: SOFT, max: R - L - 20 });
      [['Fine', f.fine_amount], ['RTA fee', f.rta_fee], ['Admin fee', f.admin_fee], ['VAT 5%', f.vat], ['Total', f.total]].forEach((r2, i) => { const x = L + 10 + i * ((R - L - 20) / 5);
        T(r2[0], x, y + 56, { size: 7.4, color: SOFT }); T('AED ' + money(r2[1]), x, y + 70, { size: 9, bold: i === 4 }); });
      T(`Status: ${f.ext ? 'Paid by Customer to Relevant Department' : f.status}${f.invoice_no ? ' · invoice ' + f.invoice_no : ''}`, L + 10, y + 85, { size: 7, color: SOFT });
      y += 102;
    });
  }
  if (o.only) {
    if (o.pay && o.pay.url) { if (y > 760) { doc.addPage(); y = 40; } T('Pay securely online:', L, y, { size: 8, bold: true }); doc.setTextColor(31, 95, 191); doc.textWithLink(String(o.pay.url).slice(0, 90), L + 92, y, { url: o.pay.url }); doc.setTextColor(0, 0, 0); y += 16; }
    T('Amounts as charged by Premium Car Rentals: Salik = trip + AED 1 admin fee per trip + 5% VAT; fines = fine + RTA fee + admin fee (10% of fine + RTA fee) + 5% VAT on the admin fee.', L, Math.min(y + 6, 790), { size: 6.8, color: SOFT, max: R - L });
    doc.setDrawColor(K.LINE[0], K.LINE[1], K.LINE[2]); doc.line(L, 806, R, 806); T(`${CO.name} · ${CO.address} · Tel ${CO.phone} · ${CO.web}`, W / 2, 818, { size: 6.6, align: 'center', color: SOFT });
    doc.setProperties({ title: `${ttl[0]} ${a.agreement_no}`, author: CO.name });
    return doc;
  }
  const closing = invs.find(i => i.kind === 'closing' && i.status === 'issued');
  if (closing) table('Closing charges', ['Charge', 'Calculation', 'Amount (AED)'], (closing.lines || []).map(l => [l.label, l.detail || '', money(l.amount)]), [110, 330, 91]);
  if (o.pay && o.pay.url) { if (y > 760) { doc.addPage(); y = 40; } T('Pay securely online:', L, y, { size: 8, bold: true }); doc.setTextColor(31, 95, 191); doc.textWithLink(String(o.pay.url).slice(0, 90), L + 92, y, { url: o.pay.url }); doc.setTextColor(0, 0, 0); y += 16; }
  const other = allPays.filter(p => !p.invoice_id);
  if (other.length) table('Other payments — deposit, Salik / fines, on account', ['Receipt', 'Date', 'Method', 'For', 'Amount (AED)'],
    other.map(p => [p.receipt_no || '-', d8(p.paid_at), `${payText(p)}${p.status !== 'posted' ? ' · ' + p.status : ''}`, ({ deposit: 'Security deposit', deposit_refund: 'Deposit refund', salik: 'Salik / parking / DARB', fine: 'Traffic fine', rent: 'On account' })[p.kind] || p.kind.replace('_', ' '), money(p.amount)]), [92, 66, 182, 110, 81]);
  const inv = G ? G.total : Number(a.invoiced || 0), paid = G ? G.paid : Number(a.paid || 0), direct = G ? G.direct || 0 : 0, bal = inv - paid - direct;
  if (y > 740) { doc.addPage(); y = 40; }
  doc.setDrawColor(K.LINE[0], K.LINE[1], K.LINE[2]); doc.line(320, y, R, y); y += 14;
  [['Total charged (incl. VAT)', inv], ['Total received', paid]].concat(direct ? [['Paid to department by customer', direct]] : []).concat([['Balance', bal], ['Security deposit held', G ? G.deposit : Number(a.deposit_held || 0)]]).forEach(r => { T(r[0], 330, y, { size: 8.4, color: SOFT, bold: r[0] === 'Balance' }); T(money(r[1]), R - 5, y, { size: 8.6, align: 'right', bold: r[0] === 'Balance' }); y += 14; });
  y += 6;
  T(a.status === 'closed' ? (bal > 0.005 ? 'Rental closed — balance still to be paid.' : bal < -0.005 ? 'Rental closed — overpaid: refund due to the customer.' : 'Rental closed and financially settled.') : 'Rental still open.', L, y, { bold: true, size: 8.6, color: bal > 0.005 ? [180, 83, 9] : [21, 128, 61] });
  doc.setDrawColor(K.LINE[0], K.LINE[1], K.LINE[2]); doc.line(L, 806, R, 806); T(`${CO.name} · ${CO.address} · Tel ${CO.phone} · ${CO.web}`, W / 2, 818, { size: 6.6, align: 'center', color: SOFT });
  doc.setProperties({ title: `Settlement ${a.agreement_no}`, author: CO.name });
  return doc;
}

/* ------------------------------ Salik trips / traffic fines list (A4) ------------------------------ */
// o: {kind: 'salik' | 'fines', filter: 'all' | 'paid' | 'unpaid', account (ra_account), logo, arabic}
// From (company) / To (customer and contract), one line per trip / fine with amount, admin fee, VAT and total,
// totals at the bottom, company footer and page numbers on every page.
function partyBoxes(doc, K, a, y, L, R) {
  const { T, wrap, SOFT, BRAND } = K, c = a.customer || {}, co = a.company || null, v = a.vehicle || {};
  const gap = 14, w = (R - L - gap) / 2, xs = [L, L + w + gap];
  const from = [[CO.name, true], [`TRN ${CO.trn}`], ...wrap(CO.address, w - 16, 7.6).map(t => [t]), [`Tel ${CO.phone}`], [`${CO.email} · ${CO.web}`]];
  const to = [[co ? co.name : (c.name || ''), true], co ? [`Attn. ${c.name || ''}${co.trn ? ' · TRN ' + co.trn : ''}`] : null,
    [`Contract No. ${a.agreement_no || a.contract_no || a.res_no || ''}`],
    c.mobile ? [`Mobile ${phone(c.mobile)}`] : null, (co ? co.email || c.email : c.email) ? [`E-mail ${co ? co.email || c.email : c.email}`] : null,
    ...((co ? co.address || c.address : c.address) ? wrap(`Address ${co ? co.address || c.address : c.address}`, w - 16, 7.6).map(t => [t]) : []),
    [`Vehicle ${[v.plate, v.make, v.model, v.model_year].filter(Boolean).join(' ')}`]].filter(Boolean);
  const h = Math.max(from.length, to.length) * 11 + 26;
  [['FROM', from], ['TO', to]].forEach(([ttl, lines], i) => {
    const x = xs[i]; doc.setDrawColor(K.LINE[0], K.LINE[1], K.LINE[2]); doc.setLineWidth(0.6); doc.roundedRect(x, y, w, h, 4, 4);
    doc.setFillColor(BRAND[0], BRAND[1], BRAND[2]); doc.rect(x, y, 3, h, 'F');
    T(ttl, x + 10, y + 13, { bold: true, size: 7, color: BRAND });
    lines.forEach((l, j) => T(l[0], x + 10, y + 26 + j * 11, { size: l[1] ? 8.6 : 7.6, bold: !!l[1], color: l[1] ? K.INK : [40, 46, 60], max: w - 16 }));
  });
  return y + h;
}
// the Salik trips / parking / DARB trips / fines of a rental account for a statement (filter all | paid | unpaid)
const trDirect = r => r.ext ? Math.max(Number(r.total) - Number(r.paid || 0), 0) : 0;   // v117: paid by the customer to the department, not to us
const trPaidAmt = r => r.status === 'paid' && !r.ext ? Number(r.total) : Math.min(Number(r.paid || 0), Number(r.total));
const trIsPaid = r => r.status === 'paid' || trPaidAmt(r) >= Number(r.total) - 0.005;
function trafficRows(A, kind, f) {
  const salik = kind !== 'fines', park = kind === 'parking', darb = kind === 'darb';
  const isPk = r => r.service === 'parking' || /^PK-/.test(String(r.txn_id || ''));
  const isDb = r => r.service === 'darb' || /^DARB-/.test(String(r.txn_id || ''));   // v93: DARB (Abu Dhabi) toll trips
  const all = (salik ? ((A || {}).salik || []).filter(r => park ? isPk(r) : darb ? isDb(r) : !isPk(r) && !isDb(r)) : (A || {}).fines) || [], at = r => (salik ? r.trip_at : r.fine_at) || '';
  return all.filter(r => !['waived', 'cancelled'].includes(r.status)).filter(r => f === 'all' || (f === 'paid' ? trIsPaid(r) : !trIsPaid(r))).sort((x, y2) => String(at(x)).localeCompare(String(at(y2))));
}
const TR_SECTION = { salik: ['Salik toll trips', 'رحلات سالك'], parking: ['Parking (paid through Salik)', 'رسوم المواقف'], darb: ['DARB toll trips (Abu Dhabi)', 'رحلات درب'], fines: ['Traffic fines', 'المخالفات المرورية'] };
// o.combined: one section of the "Tolls, parking & fines" statement (trafficPdfAll): o.doc = the document so far
function trafficPdf(J, a, o = {}) {
  const doc = o.doc || new J({ unit: 'pt', format: 'a4', compress: true });
  const K = kit(doc, o), { T, AR, SOFT, BRAND } = K, W = 595.28, H = 841.89, L = 32, R = W - 32;
  const salik = o.kind !== 'fines', park = o.kind === 'parking', darb = o.kind === 'darb', f = o.filter || 'all', A = o.account || {};
  const paidAmt = trPaidAmt, isPaid = trIsPaid;
  const rows = trafficRows(A, o.kind, f);
  const what = park ? 'parkings' : salik ? 'trips' : 'fines', fname = { all: `All ${what} (paid and unpaid)`, paid: `Paid ${what}`, unpaid: `Unpaid ${what}` }[f];
  const ttl = o.combined ? ['TOLLS, PARKING & FINES STATEMENT', 'كشف رحلات سالك والمواقف والمخالفات'] : park ? ['PARKING STATEMENT', 'كشف رسوم المواقف'] : darb ? ['DARB TRIPS STATEMENT (ABU DHABI)', 'كشف رحلات درب'] : salik ? ['SALIK TRIPS STATEMENT', 'كشف رحلات سالك'] : ['TRAFFIC FINES STATEMENT', 'كشف المخالفات المرورية'];
  let y;
  if (o.doc) { doc.addPage(); y = 40; }
  else {
    // header
    drawLogo(doc, o.logo, L, 24, 104, 40);
    T(ttl[0], R, 38, { bold: true, size: 13.5, align: 'right', color: BRAND }); AR(ttl[1], R, 53, { size: 8.6, color: BRAND });
    T(o.combined ? { all: 'All items (paid and unpaid)', paid: 'Paid items', unpaid: 'Unpaid items' }[f] : fname, R, 68, { bold: true, size: 8.6, align: 'right' });
    const now = new Date(), p2 = n => String(n).padStart(2, '0');
    T(`Printed ${dt(`${now.getFullYear()}-${p2(now.getMonth() + 1)}-${p2(now.getDate())}T${p2(now.getHours())}:${p2(now.getMinutes())}`)}`, R, 79, { size: 7, align: 'right', color: SOFT });
    y = partyBoxes(doc, K, a, 92, L, R) + 16;
  }
  if (o.combined) {   // section heading
    const sec = TR_SECTION[o.kind] || [what, ''];
    doc.setFillColor(238, 241, 247); doc.rect(L, y, R - L, 20, 'F');
    T(`${sec[0]} · ${rows.length} · ${{ all: 'paid and unpaid', paid: 'paid', unpaid: 'unpaid' }[f]}`, L + 6, y + 13.5, { bold: true, size: 9, color: BRAND }); AR(sec[1], R - 6, y + 13.5, { size: 8, color: BRAND });
    y += 26;
  }
  // table
  const cols = salik
    ? [['#', 18, 'l'], [park ? 'Time in' : 'Date & time', 70, 'l'], ['Plate', 52, 'l'], [park ? 'Location · zone · time' : 'Gate · direction', 122, 'l'], [park ? 'Transaction' : 'Trip ID', 62, 'l'], ['Status', 40, 'l'], ['Amount', 38, 'r'], ['Admin', 34, 'r'], ['VAT 5%', 38, 'r'], ['Total', 57.28, 'r']]
    : [['#', 18, 'l'], ['Date & time', 68, 'l'], ['Ticket', 58, 'l'], ['Plate', 46, 'l'], ['Offence · source', 112, 'l'], ['Status', 38, 'l'], ['Fine', 38, 'r'], ['RTA', 30, 'r'], ['Admin', 34, 'r'], ['VAT 5%', 34, 'r'], ['Total', 57.28, 'r']];
  const xs = []; let x0 = L; cols.forEach(c => { xs.push(x0); x0 += c[1]; });
  const px = i => cols[i][2] === 'r' ? xs[i] + cols[i][1] - 5 : xs[i] + 5;
  const cell = (t, i, yy, opt = {}) => { doc.setFont('helvetica', opt.bold ? 'bold' : 'normal'); doc.setFontSize(opt.size || 7.3); let s2 = asc(String(t == null ? '' : t)); const mw = cols[i][1] - 8;
    if (doc.getTextWidth(s2) > mw) { while (s2.length > 1 && doc.getTextWidth(s2 + '...') > mw) s2 = s2.slice(0, -1); s2 = s2.trimEnd() + '...'; }
    T(s2, px(i), yy, { size: opt.size || 7.3, bold: opt.bold, align: cols[i][2] === 'r' ? 'right' : 'left', color: opt.color }); };
  const head = () => { doc.setFillColor(BRAND[0], BRAND[1], BRAND[2]); doc.rect(L, y, R - L, 16, 'F'); cols.forEach((c, i) => cell(c[0], i, y + 11, { bold: true, size: 7, color: [255, 255, 255] })); y += 16; };
  const BOTTOM = H - 46;
  head();
  const amt = r => salik ? [r.amount, r.admin_fee, r.vat, r.total] : [r.fine_amount, r.rta_fee, r.admin_fee, r.vat, r.total];
  const stTxt = r => r.ext ? 'Direct *' : isPaid(r) ? 'Paid' : paidAmt(r) > 0.005 ? 'Part paid' : 'Unpaid';
  // date and time as 06/05/2026 10:40 (local); the gate / offence wraps to 2 lines, nothing else is cut
  const dtm = v => { const d = new Date(v); if (isNaN(d)) return d8(v); const q = n => String(n).padStart(2, '0'); return `${q(d.getDate())}/${q(d.getMonth() + 1)}/${d.getFullYear()} ${q(d.getHours())}:${q(d.getMinutes())}`; };
  const wi = salik ? 3 : 4;
  rows.forEach((r, k) => {
    const base = salik ? [String(k + 1), dtm(r.trip_at), r.plate || '', [r.gate, r.direction].filter(Boolean).join(' · '), r.txn_id || '', stTxt(r)]
      : [String(k + 1), dtm(r.fine_at), r.ticket_no || '', r.plate || '', [asc(r.offense || '').replace(/^[\s.\/·]+/, ''), r.source].filter(Boolean).join(' · '), stTxt(r)];
    const wl = K.wrap(base[wi], cols[wi][1] - 8, 7.3).slice(0, 2), rh = 15 + (wl.length - 1) * 8.5;
    if (y + rh > BOTTOM) { doc.addPage(); y = 40; head(); }
    if (k % 2) { doc.setFillColor(246, 247, 250); doc.rect(L, y, R - L, rh, 'F'); }
    base.concat(amt(r).map(money)).forEach((t, i) => { if (i === wi) return; cell(t, i, y + 10.5, { bold: i === cols.length - 1, color: i === base.length - 1 ? (isPaid(r) ? [21, 128, 61] : [190, 24, 93]) : undefined }); });
    wl.forEach((t, j) => cell(t, wi, y + 10.5 + j * 8.5));
    y += rh;
  });
  if (!rows.length) { T(`No ${f === 'all' ? '' : f + ' '}${what} on this rental.`, L + 5, y + 14, { size: 8, color: SOFT }); y += 22; }
  // totals row
  const sums = rows.reduce((t, r) => amt(r).map((v, i) => t[i] + Number(v || 0)), amt({}).map(() => 0));
  if (y + 18 > BOTTOM) { doc.addPage(); y = 40; head(); }
  doc.setDrawColor(120, 125, 135); doc.setLineWidth(0.8); doc.line(L, y, R, y);
  const nb = cols.length - sums.length;
  cell(`Total · ${rows.length} ${rows.length === 1 ? what.slice(0, -1) : what}`, 1, y + 11.5, { bold: true, size: 7.6 });
  sums.forEach((v, i) => cell(money(v), nb + i, y + 11.5, { bold: true, size: 7.6 }));
  y += 22;
  // summary
  const tot = rows.reduce((t, r) => t + Number(r.total || 0), 0), pd = rows.reduce((t, r) => t + paidAmt(r), 0), direct = rows.reduce((t, r) => t + trDirect(r), 0), due = tot - pd - direct;
  if (y + 70 > BOTTOM) { doc.addPage(); y = 40; }
  const bx = R - 210;
  [[`Total ${what} (incl. VAT)`, tot], ['Paid', pd]].concat(direct > 0.005 ? [['Paid to department *', direct]] : []).forEach(r => { T(r[0], bx, y + 10, { size: 8.2, color: SOFT }); T(`AED ${money(r[1])}`, R - 5, y + 10, { size: 8.4, align: 'right' }); y += 14; });
  doc.setFillColor(31, 42, 68); doc.rect(bx - 6, y, R - bx + 6, 20, 'F');
  T('BALANCE DUE (AED)', bx, y + 13.5, { bold: true, size: 8.2, color: [255, 255, 255] }); T(money(due), R - 5, y + 13.5, { bold: true, size: 9.6, align: 'right', color: [255, 255, 255] });
  y += 32;
  const note = park ? 'Each parking: the amount Salik deducted + AED 1 admin fee + 5% VAT on both. Parking of AED 0 carries no fee.'
    : salik ? `Each ${darb ? 'DARB' : 'Salik'} trip: toll amount + AED 1 admin fee + 5% VAT on both. Trips with no toll charged (AED 0) carry no fee.`
      : 'Each fine: fine + RTA fee + admin fee (10% of fine + RTA fee) + 5% VAT on the admin fee.';
  if (direct > 0.005) { T('* Paid by Customer to Relevant Department - not received by Premium Car Rentals.', L, Math.min(y - 24, BOTTOM - 14), { size: 6.8, color: SOFT, max: 300 }); }
  if (o.combined) { T(note, L, Math.min(y, BOTTOM - 4), { size: 6.8, color: SOFT, max: R - L }); return { doc, count: rows.length, tot, paid: pd, direct, due, label: (TR_SECTION[o.kind] || [what])[0] }; }
  T(park ? 'Each parking: the amount Salik deducted + AED 1 admin fee + 5% VAT on both. Parking of AED 0 carries no fee.'
    : salik ? 'Each Salik trip: toll amount + AED 1 admin fee + 5% VAT on both. Trips with no toll charged (AED 0) carry no fee.'
          : 'Each fine: fine + RTA fee + admin fee (10% of fine + RTA fee) + 5% VAT on the admin fee.', L, Math.min(y, BOTTOM - 4), { size: 6.8, color: SOFT, max: R - L });
  // footer on every page
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setDrawColor(K.LINE[0], K.LINE[1], K.LINE[2]); doc.setLineWidth(0.5); doc.line(L, H - 30, R, H - 30);
    T(`${CO.name} · TRN ${CO.trn} · Tel ${CO.phone} · ${CO.email} · ${CO.web}`, L, H - 18, { size: 6.4, color: SOFT });
    T(`${a.agreement_no || ''} · page ${i} / ${n}`, R, H - 18, { size: 6.4, align: 'right', color: SOFT }); }
  doc.setProperties({ title: `${ttl[0]} ${a.agreement_no || ''}`, author: CO.name });
  return doc;
}

// v94: one statement of everything on the rental account: Salik trips, parking, DARB trips and traffic fines (each its
// own section with its totals) and a summary — all, paid only or unpaid only
function trafficPdfAll(J, a, o = {}) {
  const f = o.filter || 'all', A = o.account || {};
  const kinds = ['salik', 'parking', 'darb', 'fines'].filter(k => trafficRows(A, k, f).length);
  const use = kinds.length ? kinds : ['salik', 'fines'];
  let doc = null; const parts = [];
  use.forEach(kind => { const r = trafficPdf(J, a, Object.assign({}, o, { kind, combined: true, doc })); doc = r.doc; parts.push(r); });
  const K = kit(doc, o), { T, SOFT, BRAND } = K, W = 595.28, H = 841.89, L = 32, R = W - 32;
  // summary of all sections
  doc.addPage(); let y = 40;
  T('SUMMARY', L, y + 4, { bold: true, size: 11, color: BRAND }); y += 16;
  const cx = [L, L + 250, L + 330, L + 420, R];
  doc.setFillColor(BRAND[0], BRAND[1], BRAND[2]); doc.rect(L, y, R - L, 16, 'F');
  [['Section', 0, 'left'], ['Items', 1, 'right'], ['Total (incl. VAT)', 2, 'right'], ['Paid', 3, 'right'], ['Due (AED)', 4, 'right']].forEach(([t, i, al]) => T(t, al === 'right' ? cx[i] - 5 : cx[i] + 5, y + 11, { bold: true, size: 7.4, align: al, color: [255, 255, 255] }));
  y += 16;
  const line = (cells, bold) => { cells.forEach((t, i) => T(t, i === 0 ? cx[0] + 5 : cx[i] - 5, y + 11, { size: 8, bold, align: i === 0 ? 'left' : 'right' })); y += 16; };
  parts.forEach((p, k) => { if (k % 2) { doc.setFillColor(246, 247, 250); doc.rect(L, y, R - L, 16, 'F'); } line([p.label, String(p.count), money(p.tot), money(p.paid), money(p.due)]); if (p.direct > 0.005) line(['   of which paid by the customer to the department', '', money(p.direct), '-', '0.00']); });
  const sum = key => parts.reduce((t, p) => t + Number(p[key] || 0), 0);
  doc.setDrawColor(120, 125, 135); doc.setLineWidth(0.8); doc.line(L, y, R, y);
  line(['Total', String(sum('count')), money(sum('tot')), money(sum('paid')), money(sum('due'))], true);
  y += 8; const bx = R - 210;
  doc.setFillColor(31, 42, 68); doc.rect(bx - 6, y, R - bx + 6, 20, 'F');
  T('BALANCE DUE (AED)', bx, y + 13.5, { bold: true, size: 8.2, color: [255, 255, 255] }); T(money(sum('due')), R - 5, y + 13.5, { bold: true, size: 9.6, align: 'right', color: [255, 255, 255] });
  // footer on every page
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setDrawColor(K.LINE[0], K.LINE[1], K.LINE[2]); doc.setLineWidth(0.5); doc.line(L, H - 30, R, H - 30);
    T(`${CO.name} · TRN ${CO.trn} · Tel ${CO.phone} · ${CO.email} · ${CO.web}`, L, H - 18, { size: 6.4, color: SOFT });
    T(`${a.agreement_no || ''} · page ${i} / ${n}`, R, H - 18, { size: 6.4, align: 'right', color: SOFT }); }
  doc.setProperties({ title: `Tolls, parking & fines ${a.agreement_no || ''}`, author: CO.name });
  return doc;
}

/* ------------------------------ renewal e-mail ------------------------------ */
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// One e-mail layout for every customer e-mail (renewals, reminders, balances, closing, receipts …), the same as the
// deposit-refund e-mail: grey page, white card (600 px), PCR logo inline (cid:pcrlogo), tables + inline styles so
// Outlook desktop / web / mobile and Gmail show it the same way.
// o = {first, intro: [text], title, amount, amountNote, chip, cards: [{title, rows: [[label, value, style?]], total: [label, value]}],
//      pay: {url, amount, label}, paras: [text], note, sign: {name, title}, replyTo}
function mailCard(o) {
  const F = "font-family:'Segoe UI',Calibri,Arial,Helvetica,sans-serif;", ink = '#1F2A44', soft = '#5B6476', line = '#E3E7EF', red = '#D7141A';
  const txt = t => esc(t).replace(/\*([^*\n]+)\*/g, '<b>$1</b>').replace(/\n/g, '<br>');
  const row = (k, v, st = '') => `<tr><td style="${F}padding:7px 0;font-size:13px;color:${soft};border-bottom:1px solid ${line};vertical-align:top;">${k}</td><td align="right" style="${F}padding:7px 0 7px 12px;font-size:13px;color:${ink};border-bottom:1px solid ${line};white-space:nowrap;${st}">${v}</td></tr>`;
  const card = c => `<tr><td class="pcr-pad" style="padding:18px 34px 0 34px;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border:1px solid ${line};border-radius:12px;">
    <tr><td style="${F}background:#F5F7FB;border-radius:12px 12px 0 0;padding:13px 16px;font-size:14px;font-weight:600;color:${ink};border-bottom:1px solid ${line};">${esc(c.title)}</td></tr>
    <tr><td style="padding:6px 16px 10px 16px;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
      ${(c.rows || []).map(r => r.text ? `<tr><td colspan="2" style="${F}padding:7px 0;font-size:12.5px;line-height:18px;color:${ink};border-bottom:1px solid ${line};">${esc(r.text)}</td></tr>` : r.sub ? `<tr><td colspan="2" style="${F}padding:12px 0 4px;font-size:12px;font-weight:700;color:${ink};text-transform:uppercase;letter-spacing:.04em;border-bottom:1px solid ${line};">${esc(r.sub)}</td></tr>` : row(r[0], r[1], r[2] || '')).join('')}
      ${c.total ? `<tr><td style="${F}padding:10px 0 4px;font-size:14px;font-weight:700;color:${ink};">${esc(c.total[0])}</td><td align="right" style="${F}padding:10px 0 4px;font-size:15px;font-weight:700;color:${red};white-space:nowrap;">${esc(c.total[1])}</td></tr>` : ''}
    </table></td></tr></table></td></tr>`;
  const pay = o.pay && o.pay.url ? `<tr><td class="pcr-pad" align="center" style="padding:22px 34px 0 34px;">
    <!-- one plain link, styled as a button: works in Outlook (desktop / web / mobile), Gmail and Apple Mail -->
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center"><tr><td align="center" bgcolor="#D7141A" style="background:#D7141A;border-radius:9px;mso-padding-alt:13px 34px;">
      <a href="${esc(o.pay.url)}" target="_blank" style="${F}display:inline-block;padding:13px 34px;font-size:15px;font-weight:700;line-height:20px;color:#ffffff;text-decoration:none;border-radius:9px;">${esc(o.pay.label || 'Pay now')}</a></td></tr></table>
    <div style="${F}font-size:11px;color:${soft};margin-top:8px;">${o.pay.note ? esc(o.pay.note) : `Secure card payment${o.pay.amount ? ` · AED ${esc(o.pay.amount)}` : ''}`}</div></td></tr>` : '';
  const html = `<!DOCTYPE html><html><head><meta http-equiv="Content-Type" content="text/html; charset=utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="x-apple-disable-message-reformatting">
<style>@media only screen and (max-width:620px){.pcr-card{width:100% !important;}.pcr-pad{padding-left:18px !important;padding-right:18px !important;}.pcr-amt{font-size:30px !important;}}</style></head>
<body style="margin:0;padding:0;background:#EEF1F6;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#EEF1F6;"><tr><td align="center" style="padding:28px 10px;">
<!--[if mso]><table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0"><tr><td><![endif]-->
<table role="presentation" class="pcr-card" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;width:100%;background:#FFFFFF;border-radius:14px;border:1px solid ${line};">
<tr><td class="pcr-pad" style="padding:28px 34px 6px 34px;"><img src="cid:pcrlogo" width="96" height="96" alt="Premium Car Rentals" style="display:block;width:96px;height:96px;border:0;border-radius:12px;"></td></tr>
<tr><td class="pcr-pad" style="${F}padding:18px 34px 0 34px;color:${ink};">
  <div style="font-size:14px;line-height:21px;">Dear ${esc(o.first || 'Customer')},<br>${esc(o.hello || 'Greetings from Premium Car Rentals. Hope you are doing well.')}</div>
  ${o.title ? `<div style="font-size:22px;line-height:28px;font-weight:600;margin-top:18px;">${esc(o.title)}</div>` : ''}
  ${o.amount ? `<div class="pcr-amt" style="font-size:34px;line-height:42px;font-weight:600;color:${ink};margin-top:6px;">AED ${esc(o.amount)}</div>` : ''}
  ${o.amountNote ? `<div style="font-size:13px;color:${soft};margin-top:4px;">${txt(o.amountNote)}</div>` : ''}
  ${o.chip ? `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin-top:12px;"><tr><td style="${F}border:1px solid ${line};border-radius:6px;padding:4px 10px;font-size:12px;font-weight:700;color:${ink};">${esc(o.chip)}</td></tr></table>` : ''}
</td></tr>
${(o.intro || []).filter(Boolean).map(p => `<tr><td class="pcr-pad" style="${F}padding:14px 34px 0 34px;font-size:14px;line-height:21px;color:${ink};">${txt(p)}</td></tr>`).join('')}
${(o.cards || []).filter(c => c && ((c.rows && c.rows.length) || c.total)).map(card).join('')}
${pay}
${(o.paras || []).filter(Boolean).map(p => `<tr><td class="pcr-pad" style="${F}padding:16px 34px 0 34px;font-size:13px;line-height:20px;color:${ink};">${txt(p)}</td></tr>`).join('')}
${o.note ? `<tr><td class="pcr-pad" style="padding:16px 34px 0 34px;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td style="${F}background:#F5F7FB;border-radius:10px;padding:12px 14px;font-size:13px;line-height:19px;color:${ink};">${txt(o.note)}</td></tr></table></td></tr>` : ''}
<tr><td class="pcr-pad" style="${F}padding:20px 34px 28px 34px;font-size:13px;line-height:19px;color:${ink};">
  Thanks &amp; Regards,<br>${o.sign && o.sign.lines && o.sign.lines.length
    ? o.sign.lines.map((l, i) => (i === (o.sign.bold != null ? o.sign.bold : 0) ? `<b>${esc(l)}</b>` : /@/.test(l) ? `<a href="mailto:${esc(l)}" style="color:#1F5FBF;">${esc(l)}</a>` : `<span>${esc(l)}</span>`)).join('<br>')
    : `<b>${esc((o.sign && o.sign.name) || 'Accounts Department')}</b><br><span style="color:${soft};">${esc((o.sign && o.sign.title) || CO.name)} · ${esc(CO.phone)} · ${esc(CO.web)}</span>`}
</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table>
</body></html>`;
  return html;
}
// v111: business letter e-mail (insurance company, bank): the same frame as the customer e-mails (grey page, white
// card, PCR logo inline), plain paragraphs, an optional table and list, and the sender's signature.
// o: {hello, banner, paras[], table:{head[], rows[][]}, list[], after[], sign:{name, lines[]}}
function letterHtml(o) {
  const F = "font-family:'Segoe UI',Calibri,Arial,Helvetica,sans-serif;", ink = '#1F2A44', soft = '#5B6476', line = '#E3E7EF', red = '#D7141A';
  const txt = t => esc(t).replace(/\*([^*\n]+)\*/g, '<b>$1</b>').replace(/\n/g, '<br>');
  const p = (t, top = 14) => `<tr><td class="pcr-pad" style="${F}padding:${top}px 34px 0 34px;font-size:14px;line-height:21px;color:${ink};">${txt(t)}</td></tr>`;
  const tb = o.table && o.table.rows && o.table.rows.length ? `<tr><td class="pcr-pad" style="padding:18px 34px 0 34px;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border:1px solid ${line};border-collapse:separate;border-radius:10px;">
      <tr>${o.table.head.map((h, i) => `<td style="${F}background:#F5F7FB;padding:9px 10px;font-size:12px;font-weight:700;color:${ink};border-bottom:1px solid ${line};${i === 0 ? 'border-radius:10px 0 0 0;' : ''}${i === o.table.head.length - 1 ? 'border-radius:0 10px 0 0;' : ''}">${esc(h)}</td>`).join('')}</tr>
      ${o.table.rows.map((r, j) => `<tr>${r.map((c, i) => `<td style="${F}padding:8px 10px;font-size:12.5px;color:${ink};white-space:nowrap;${j < o.table.rows.length - 1 ? `border-bottom:1px solid ${line};` : ''}${(o.table.mono || []).includes(i) ? 'font-family:Consolas,Menlo,monospace;font-size:12px;' : ''}${i === 0 ? 'font-weight:600;' : ''}">${esc(c)}</td>`).join('')}</tr>`).join('')}
    </table></td></tr>` : '';
  const ls = (o.list || []).length ? `<tr><td class="pcr-pad" style="padding:14px 34px 0 34px;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border:1px solid ${line};border-radius:10px;">
      ${o.list.map((l, j) => `<tr><td style="${F}padding:8px 14px;font-size:13.5px;color:${ink};${j < o.list.length - 1 ? `border-bottom:1px solid ${line};` : ''}">${txt(l)}</td></tr>`).join('')}</table></td></tr>` : '';
  const sg = o.sign || {};
  return `<!DOCTYPE html><html><head><meta http-equiv="Content-Type" content="text/html; charset=utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="x-apple-disable-message-reformatting">
<style>@media only screen and (max-width:680px){.pcr-card{width:100% !important;}.pcr-pad{padding-left:16px !important;padding-right:16px !important;}}</style></head>
<body style="margin:0;padding:0;background:#EEF1F6;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#EEF1F6;"><tr><td align="center" style="padding:28px 10px;">
<!--[if mso]><table role="presentation" width="680" cellspacing="0" cellpadding="0" border="0"><tr><td><![endif]-->
<table role="presentation" class="pcr-card" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:680px;width:100%;background:#FFFFFF;border-radius:14px;border:1px solid ${line};">
<tr><td class="pcr-pad" style="padding:28px 34px 6px 34px;"><img src="cid:pcrlogo" width="96" height="96" alt="Premium Car Rentals" style="display:block;width:96px;height:96px;border:0;border-radius:12px;"></td></tr>
${o.banner ? `<tr><td class="pcr-pad" style="${F}padding:16px 34px 0 34px;"><span style="display:inline-block;background:#FDECEC;color:${red};border:1px solid #F6C9CB;border-radius:6px;padding:5px 12px;font-size:13px;font-weight:700;">${esc(o.banner)}</span></td></tr>` : ''}
${p(o.hello || 'Good day!', 16)}
${(o.paras || []).filter(Boolean).map(t => p(t)).join('')}
${tb}${ls}
${(o.after || []).filter(Boolean).map(t => p(t, 18)).join('')}
<tr><td class="pcr-pad" style="${F}padding:22px 34px 28px 34px;font-size:13px;line-height:20px;color:${ink};">
  Thanks &amp; Regards,<br><b style="font-size:14px;">${esc(sg.name || 'Accounts Department')}</b><br>
  ${(sg.lines || []).filter(Boolean).map(l => `<span style="color:${soft};">${/@/.test(l) && !/\s/.test(l.split(':').pop().trim()) ? esc(l.split(':').slice(0, -1).join(':')) + (l.includes(':') ? ': ' : '') + `<a href="mailto:${esc(l.split(':').pop().trim())}" style="color:#1F5FBF;">${esc(l.split(':').pop().trim())}</a>` : esc(l)}</span>`).join('<br>')}
  <br><span style="color:${soft};">${esc(CO.name)}</span>
</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table>
</body></html>`;
}
// ---------------------------------------------------------------------------------------------------------------
// BILLING SUMMARY (renewal bill): one page, one line per thing to pay — the renewal, each other open invoice, the
// Salik trips as ONE line (count, from – to, trips amount, admin fee, VAT) and the traffic fines as ONE line; the
// trip / ticket details are separate attachments. o: {logo, ledger (L), account (ra_account), renewal, renInv, pay:{url}}
const BANK = { name: 'PREMIUM CAR RENTALS DMCC', bank: 'RAK BANK (Ras Al Khaimah Bank)', branch: 'Diamond Marina', account: '8342156575901', iban: 'AE57 0400 0083 4215 6575 901', swift: 'NRAKAEAK' };
function billingRows(a, o) {
  const L = o.ledger, A = o.account || {}, ren = o.renewal, ri = o.renInv, rows = [];
  const due = (t, p) => Math.round((Number(t) - Number(p)) * 100) / 100;
  const invLine = (i, desc) => { const pd = L ? L.paidInv(i.id) : 0; return { desc, ref: i.invoice_no, net: Number(i.subtotal), admin: null, vat: Number(i.vat), total: Number(i.total), paid: pd, due: due(i.total, pd), kind: 'invoice' }; };
  if (ri && ri.status === 'issued') rows.push(invLine(ri, `Rental renewal · ${ren ? ren.days + ' days · ' : ''}${ren ? `${d8(ren.from_at)} - ${d8(ren.to_at)}` : (ri.period_from ? `${d8(ri.period_from)} - ${d8(ri.period_to)}` : '')}`));
  (L ? L.invs : []).filter(i => i.status === 'issued' && (!ri || i.id !== ri.id)).forEach(i => {
    const pd = L.paidInv(i.id); if (Math.abs(Number(i.total) - pd) <= 0.005) return;      // credit notes not used yet count too (negative)
    const labels = freeLines(i).map(l => l.label).filter(Boolean), what = labels.slice(0, 2).join(', ') + (labels.length > 2 ? ` +${labels.length - 2} more` : '');
    rows.push(invLine(i, `${Number(i.total) < 0 ? 'Credit note · ' : ''}${what || 'Invoice'}${i.period_from && !(i.period_to < i.period_from) ? ` · ${d8(i.period_from)} - ${d8(i.period_to)}` : ''}`));
  });
  const open = l => (l || []).filter(x => !['paid', 'waived', 'cancelled'].includes(x.status) && Number(x.total) - Number(x.paid || 0) > 0.005);
  const sum = (l, k) => l.reduce((t, x) => t + Number(x[k] || 0), 0), refs = l => [...new Set(l.map(x => x.invoice_no).filter(Boolean))].join(', ');
  const pkOf = x => x.service === 'parking' || /^PK-/.test(String(x.txn_id || ''));
  const dbOf = x => x.service === 'darb' || /^DARB-/.test(String(x.txn_id || ''));
  const sk = open(A.salik).filter(x => !pkOf(x) && !dbOf(x)), pk = open(A.salik).filter(pkOf), db = open(A.salik).filter(dbOf);
  if (db.length) { const ts = db.map(x => x.trip_at).filter(Boolean).sort();
    rows.push({ desc: `DARB toll trips (Abu Dhabi) · ${db.length} trip${db.length === 1 ? '' : 's'} · ${d8(ts[0])} - ${d8(ts[ts.length - 1])}`, ref: refs(db) || 'DARB', net: sum(db, 'amount'), admin: sum(db, 'admin_fee'), vat: sum(db, 'vat'), total: sum(db, 'total'), paid: sum(db, 'paid'), due: due(sum(db, 'total'), sum(db, 'paid')), kind: 'darb', count: db.length, from: ts[0], to: ts[ts.length - 1] }); }
  if (pk.length) { const ts = pk.map(x => x.trip_at).filter(Boolean).sort();
    rows.push({ desc: `Parking (paid through Salik) · ${pk.length} · ${d8(ts[0])} - ${d8(ts[ts.length - 1])}`, ref: refs(pk) || 'Parking', net: sum(pk, 'amount'), admin: sum(pk, 'admin_fee'), vat: sum(pk, 'vat'), total: sum(pk, 'total'), paid: sum(pk, 'paid'), due: due(sum(pk, 'total'), sum(pk, 'paid')), kind: 'parking', count: pk.length, from: ts[0], to: ts[ts.length - 1] }); }
  if (sk.length) { const ts = sk.map(x => x.trip_at).filter(Boolean).sort();
    rows.push({ desc: `Salik toll trips · ${sk.length} trip${sk.length === 1 ? '' : 's'} · ${d8(ts[0])} - ${d8(ts[ts.length - 1])}`, ref: refs(sk) || 'Salik', net: sum(sk, 'amount'), admin: sum(sk, 'admin_fee'), vat: sum(sk, 'vat'), total: sum(sk, 'total'), paid: sum(sk, 'paid'), due: due(sum(sk, 'total'), sum(sk, 'paid')), kind: 'salik', count: sk.length, from: ts[0], to: ts[ts.length - 1] }); }
  const fn = open(A.fines);
  if (fn.length) { const ts = fn.map(x => x.fine_at).filter(Boolean).sort();
    rows.push({ desc: `Traffic fines · ${fn.length} fine${fn.length === 1 ? '' : 's'} · ${d8(ts[0])} - ${d8(ts[ts.length - 1])}`, ref: refs(fn) || 'Fines', net: sum(fn, 'fine_amount') + sum(fn, 'rta_fee'), admin: sum(fn, 'admin_fee'), vat: sum(fn, 'vat'), total: sum(fn, 'total'), paid: sum(fn, 'paid'), due: due(sum(fn, 'total'), sum(fn, 'paid')), kind: 'fines', count: fn.length, from: ts[0], to: ts[ts.length - 1] }); }
  if (L && L.onAccount > 0.005) rows.push({ desc: 'Payments received on account (not yet allocated)', ref: '', net: null, admin: null, vat: null, total: null, paid: L.onAccount, due: -L.onAccount, kind: 'account' });
  return rows;
}
function billingPdf(J, a, o = {}) {
  const doc = new J({ unit: 'pt', format: 'a4', compress: true });
  const K = kit(doc, o), { T, AR, SOFT, BRAND } = K, W = 595.28, L = 32, R = W - 32;
  const rows = billingRows(a, o), total = Math.max(rows.reduce((t, r) => t + r.due, 0), 0);
  drawLogo(doc, o.logo, L, 26, 100, 40);
  T('BILLING SUMMARY', R, 40, { bold: true, size: 14, align: 'right', color: BRAND }); AR('ملخص الفواتير', R, 56, { size: 9, color: BRAND });
  T(a.agreement_no, R, 72, { bold: true, size: 10, align: 'right' }); T(`Date ${d8(new Date().toISOString())}`, R, 84, { size: 7.4, align: 'right', color: SOFT });
  T(`${CO.name} · TRN ${CO.trn} · ${CO.phone} · ${CO.email}`, L, 84, { size: 7.4, color: SOFT });
  doc.setDrawColor(K.LINE[0], K.LINE[1], K.LINE[2]); doc.line(L, 94, R, 94);
  const c = a.customer || {}, v = a.vehicle || {}, ren = o.renewal, M = 318;
  let y = 110;
  T('BILL TO', L, y, { bold: true, size: 6.6, color: SOFT }); T('RENTAL', M, y, { bold: true, size: 6.6, color: SOFT }); y += 12;
  const left = [a.company ? a.company.name : c.name, a.company ? `Attn. ${c.name}` : '', c.mobile ? '+' + String(c.mobile).replace(/^\+/, '') : '', (a.company && a.company.email) || c.email || ''].filter(Boolean);
  const right = [`Contract No. ${a.agreement_no}`, [v.plate, v.make, v.model, v.model_year].filter(Boolean).join(' '), `Current period ${dt(a.open_at)} - ${dt(a.close_at)}`,
    ren ? `Renewal ${dt(ren.from_at)} - ${dt(ren.to_at)} (${ren.days} days) · AED ${money(ren.rate)} per ${ren.rate_basis}` : ''].filter(Boolean);
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) { T(left[i] || '', L, y, { size: 8, max: M - L - 10, bold: i === 0 }); T(right[i] || '', M, y, { size: 8, max: R - M, bold: i === 0 }); y += 11.5; }
  y += 8;
  // the lines
  const cols = [['Description', 170, 'left'], ['Invoice', 80, 'left'], ['Amount', 52, 'right'], ['Admin fee', 46, 'right'], ['VAT 5%', 42, 'right'], ['Total', 52, 'right'], ['Paid', 42, 'right'], ['Due (AED)', 45, 'right']];
  const xs = []; let x0 = L; cols.forEach(cl => { xs.push(x0); x0 += cl[1]; });
  const px = i => cols[i][2] === 'right' ? (i === cols.length - 1 ? R - 5 : xs[i] + cols[i][1] - 4) : xs[i] + 5;
  doc.setFillColor(BRAND[0], BRAND[1], BRAND[2]); doc.rect(L, y, R - L, 16, 'F');
  cols.forEach((cl, i) => T(cl[0], px(i), y + 11, { bold: true, size: 7, color: [255, 255, 255], align: cl[2] })); y += 16;
  const cell = (t, i, yy, bold) => { doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(7.6); let s = asc(t); const mw = cols[i][1] - 8;
    if (doc.getTextWidth(s) > mw) { while (s.length > 1 && doc.getTextWidth(s + '...') > mw) s = s.slice(0, -1); s = s.trimEnd() + '...'; } T(s, px(i), yy, { size: 7.6, bold, align: cols[i][2] }); };
  const fm = n => (n == null ? '-' : money(n));
  rows.forEach((r, k) => {
    const desc = K.wrap(r.desc, cols[0][1] - 8, 7.6), h = Math.max(18, 8 + desc.length * 9.5);
    if (k % 2) { doc.setFillColor(246, 247, 250); doc.rect(L, y, R - L, h, 'F'); }
    desc.forEach((d, j) => T(d, px(0), y + 12 + j * 9.5, { size: 7.6, bold: j === 0 && r.kind !== 'account' }));
    const refs = K.wrap(r.ref || '', cols[1][1] - 8, 7); refs.slice(0, 3).forEach((d, j) => T(d, px(1), y + 12 + j * 9, { size: 7, color: SOFT }));
    [r.net, r.admin, r.vat, r.total, r.paid].forEach((n, i) => cell(fm(n), i + 2, y + 12));
    cell(money(r.due), 7, y + 12, true);
    y += h;
  });
  if (!rows.length) { T('Nothing is due on this rental.', L + 5, y + 14, { size: 8, color: SOFT }); y += 22; }
  doc.setDrawColor(150, 155, 165); doc.line(L, y, R, y); y += 10;
  doc.setFillColor(31, 42, 68); doc.rect(L + 260, y, R - L - 260, 24, 'F');
  T('TOTAL DUE (AED)', L + 268, y + 15.5, { bold: true, size: 9, color: [255, 255, 255] }); T(money(total), R - 8, y + 16, { bold: true, size: 12, align: 'right', color: [255, 255, 255] });
  // what is behind the Salik / fines lines
  let yl = y + 4;
  const sk = rows.find(r => r.kind === 'salik'), fn = rows.find(r => r.kind === 'fines'), pkr = rows.find(r => r.kind === 'parking'), dbr = rows.find(r => r.kind === 'darb');
  const notes = [sk ? `Salik: ${sk.count} trips (${d8(sk.from)} - ${d8(sk.to)}), AED 1 admin fee per trip + 5% VAT. The trip-by-trip report is attached / on request.` : '',
    dbr ? `DARB (Abu Dhabi tolls): ${dbr.count} trips (${d8(dbr.from)} - ${d8(dbr.to)}), AED 1 admin fee per trip + 5% VAT, like Salik. The trip-by-trip report is attached / on request.` : '',
    pkr ? `Parking: ${pkr.count} (${d8(pkr.from)} - ${d8(pkr.to)}), the amount paid through Salik + AED 1 admin fee + 5% VAT on both. The parking report is attached / on request.` : '',
    fn ? `Traffic fines: ${fn.count} (${d8(fn.from)} - ${d8(fn.to)}), fine + RTA fee + 10% admin fee + 5% VAT on the admin fee. The fine tickets are attached / on request.` : ''].filter(Boolean);
  notes.forEach(n => K.wrap(n, 250, 7).forEach(t => { T(t, L, yl, { size: 7, color: SOFT }); yl += 9; }));
  y = Math.max(y + 40, yl + 10);
  // how to pay
  T('HOW TO PAY', L, y, { bold: true, size: 7, color: SOFT }); y += 12;
  if (o.pay && o.pay.url) { T('Online (card / payment link / bank-transfer receipt):', L, y, { size: 7.8, bold: true }); y += 10; K.wrap(o.pay.url, R - L, 7.4).forEach(t => { T(t, L, y, { size: 7.4, color: BRAND }); y += 9.5; }); y += 4; }
  [['Bank transfer', `${BANK.name} · ${BANK.bank} · ${BANK.branch} branch`], ['Account / IBAN', `${BANK.account} · IBAN ${BANK.iban} · SWIFT ${BANK.swift}`], ['Reference', `Contract ${a.agreement_no}`], ['At our office', 'Card or cash · ' + CO.address]]
    .forEach(r => { T(r[0], L, y, { size: 7.6, color: SOFT }); T(r[1], L + 95, y, { size: 7.6, max: R - L - 95 }); y += 11; });
  y += 6;
  K.wrap(`Each line above is a separate tax invoice (numbers shown). ${ren ? 'The renewal becomes effective once it is paid. ' : ''}Questions about any charge? Reply to our e-mail or call ${CO.phone}.`, R - L, 7).forEach(t => { T(t, L, y, { size: 7, color: SOFT }); y += 9; });
  doc.setDrawColor(K.LINE[0], K.LINE[1], K.LINE[2]); doc.line(L, 806, R, 806);
  T(`${CO.name} · ${CO.address} · TRN ${CO.trn} · This is a system generated document.`, W / 2, 818, { size: 6.4, align: 'center', color: SOFT });
  doc.setProperties({ title: `Billing summary ${a.agreement_no}`, author: CO.name });
  return doc;
}
function renewalEmail(a, ren, inv, s, extra = {}) {
  const c = a.customer || {}, v = a.vehicle || {};
  const first = String(c.name || 'Customer').toLowerCase().replace(/(^|\s)\S/g, m => m.toUpperCase()).split(' ').slice(0, 3).join(' ');
  const subject = `Rental Renewal ✦ Agreement ${a.agreement_no} ✦ ${v.plate || ''} ✦ due ${d8(a.close_at)} (AED ${money(extra.totalDue != null ? extra.totalDue : ren.total)})`;
  const cards = [{ title: 'Premium Car Rentals · Rental renewal', rows: [['Rental contract no.', esc(a.agreement_no)], ['Vehicle', esc(`${[v.make, v.model, v.model_year].filter(Boolean).join(' ')} · ${v.plate || ''}`)],
      ['Current period', esc(`${dt(a.open_at)} – ${dt(a.close_at)}`)], ['New period', esc(`${dt(ren.from_at)} – ${dt(ren.to_at)} (${ren.days} days)`)], ['Rate', esc(`AED ${money(ren.rate)} per ${per(ren.rate_basis)}`)],
      ['Rent', 'AED ' + money(ren.rent)], ['VAT 5%', 'AED ' + money(ren.vat)], ...(inv ? [['Renewal invoice', esc(inv.invoice_no), 'font-family:Consolas,Menlo,monospace;']] : [])], total: ['Renewal amount', `AED ${money(ren.total)}`] }]
    .concat(extra.cards || []);
  const html = mailCard({ first, title: 'Your rental renewal', amount: money(extra.totalDue != null ? extra.totalDue : ren.total), amountNote: extra.totalDue != null && Math.abs(extra.totalDue - ren.total) > 0.005 ? `Renewal AED ${money(ren.total)} + other open charges — details below` : `Due before *${dt(a.close_at)}*`,
    chip: `${v.plate || ''} · ${[v.make, v.model].filter(Boolean).join(' ')}`,
    intro: [`We hope you are enjoying your ${[v.make, v.model].filter(Boolean).join(' ') || 'vehicle'}. Your current rental period under contract *${a.agreement_no}* ends on *${dt(a.close_at)}*. To keep the vehicle without interruption, please find the next rental period below.`],
    cards, pay: extra.pay,
    paras: [`*How to pay:* ${s.payment_text || 'by card at our office, through the secure payment link, or by bank transfer quoting your contract number.'}`,
      `The renewal becomes effective once the payment is received. If you plan to return the vehicle instead, kindly let us know before *${dt(a.close_at)}* to arrange the return. The statement of account, the renewal invoice and the updated rental agreement are attached.`],
    note: 'Questions about any charge? Simply reply to this e-mail — we are happy to help.', sign: extra.sign || { name: s.sign_name, title: s.sign_title } });
  const text = [`Dear ${first},`, '', `Your rental period under contract ${a.agreement_no} ends on ${dt(a.close_at)}.`, `New period: ${dt(ren.from_at)} – ${dt(ren.to_at)} (${ren.days} days)`,
    `Rate: AED ${money(ren.rate)} per ${per(ren.rate_basis)} · Rent AED ${money(ren.rent)} + VAT AED ${money(ren.vat)} = AED ${money(ren.total)}`, extra.pay && extra.pay.url ? `Pay securely: ${extra.pay.url}` : '', '',
    'The renewal becomes effective once the payment is received. The statement, invoice and updated agreement are attached.', '', 'Kind regards,', s.sign_name || 'Accounts Department', CO.name].join('\r\n');
  return { subject, html, text };
}
function b64bytes(u8) { let s = ''; const CH = 0x8000; for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH)); return btoa(s); }
const utf8 = s => new TextEncoder().encode(s);
const fold = b => b.replace(/(.{76})/g, '$1\r\n').replace(/\r\n$/, '');
const word = s => /^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64bytes(utf8(s))}?=`;
// mail = {from, to, cc:[], subject, html, text}; inline = [{cid, mime, b64}]; files = [{name, mime, bytes}]
function eml(mail, inline, files) {
  const k = Date.now().toString(36) + Math.random().toString(36).slice(2, 7), bm = 'pcr_m_' + k, br = 'pcr_r_' + k;
  const out = ['X-Unsent: 1', 'MIME-Version: 1.0'];
  // no From header: Outlook uses the default account of the person who opens the e-mail (each team member sends as themselves)
  if (mail.to) out.push('To: ' + ((typeof window !== 'undefined' && window.PCR && window.PCR.U.emailTo) || (x => x))(mail.to));   // v94: digits typed after the address dropped
  if (mail.cc && mail.cc.length) out.push('Cc: ' + mail.cc.join(', '));
  out.push('Subject: ' + word(mail.subject));
  if (mail.importance === 'high') out.push('Importance: High', 'X-Priority: 1 (Highest)');   // v111: bank refund requests
  const related = [`--${br}`, 'Content-Type: text/html; charset="utf-8"', 'Content-Transfer-Encoding: base64', '', fold(b64bytes(utf8(mail.html))), ''];
  (inline || []).forEach(i => related.push(`--${br}`, `Content-Type: ${i.mime}; name="${i.name || i.cid + '.png'}"`, 'Content-Transfer-Encoding: base64', `Content-ID: <${i.cid}>`,
    `Content-Disposition: inline; filename="${i.name || i.cid + '.png'}"`, '', fold(i.b64), ''));
  related.push(`--${br}--`, '');
  if (!(files || []).length) { out.push(`Content-Type: multipart/related; boundary="${br}"; type="text/html"`, '', ...related); return out.join('\r\n'); }
  out.push(`Content-Type: multipart/mixed; boundary="${bm}"`, '', `--${bm}`, `Content-Type: multipart/related; boundary="${br}"; type="text/html"`, '', ...related);
  files.forEach(f => out.push(`--${bm}`, `Content-Type: ${f.mime}; name="${f.name.replace(/[^\x20-\x7E]/g, '_')}"`, 'Content-Transfer-Encoding: base64',
    `Content-Disposition: attachment; filename="${f.name.replace(/[^\x20-\x7E]/g, '_')}"`, '', fold(b64bytes(f.bytes)), ''));
  out.push(`--${bm}--`, '');
  return out.join('\r\n');
}

/* ------------------------------ v104: quotation (Tools Box › Quotation), A4 ------------------------------ */
// q: {quote_no, quote_date, valid_until, customer_name, customer_mobile, customer_email, customer_type, vehicle, rate_basis, rate,
//     days, free_days, deposit, waiver, km_limit, extras: [{label, amount, vat}], notes, rent, vat, total}. o: {logo, arabic}
const QT_PER = { day: 'day', week: 'week', month: 'month (30 days)' };
function quotationPdf(J, q, o = {}) {
  const doc = new J({ unit: 'pt', format: 'a4', compress: true });
  const K = kit(doc, o), { T, AR, SOFT, BRAND, LINE } = K, W = 595.28, H = 841.89, L = 36, R = W - 36;
  const fd = Number(q.free_days || 0), days = Number(q.days || 1), exs = (q.extras || []).filter(x => Number(x.amount));
  // header: logo, title, number, dates
  drawLogo(doc, o.logo, L, 28, 120, 46);
  T('QUOTATION', R, 44, { bold: true, size: 20, align: 'right', color: BRAND }); AR('عرض سعر', R, 60, { size: 10, color: BRAND });
  T(q.quote_no, R, 76, { bold: true, size: 11, align: 'right' });
  T(`Date ${d8(q.quote_date)}  ·  Valid until ${d8(q.valid_until)}`, R, 88, { size: 7.6, align: 'right', color: SOFT });
  doc.setDrawColor(BRAND[0], BRAND[1], BRAND[2]); doc.setLineWidth(1.2); doc.line(L, 98, R, 98); doc.setLineWidth(0.5);
  // from / to
  let y = 112; const gap = 14, bw = (R - L - gap) / 2, lh = 11;
  const fromL = [[CO.name, 1], [`TRN ${CO.trn}`], ...K.wrap(CO.address, bw - 18, 7.6).map(t => [t]), [`Tel ${CO.phone}`], [`${CO.email} · ${CO.web}`]];
  const toL = [[q.customer_name || 'Customer', 1], q.customer_mobile ? [`Mobile ${q.customer_mobile}`] : null, q.customer_email ? [`E-mail ${q.customer_email}`] : null,
    [q.customer_type === 'resident' ? 'UAE resident' : q.customer_type === 'tourist' ? 'Tourist / visitor' : 'Resident or tourist']].filter(Boolean);
  const bh = Math.max(fromL.length, toL.length) * lh + 22;
  [['FROM', fromL, L], ['PREPARED FOR', toL, L + bw + gap]].forEach(([t, ls, x]) => {
    doc.setDrawColor(LINE[0], LINE[1], LINE[2]); doc.roundedRect(x, y, bw, bh, 4, 4); doc.setFillColor(BRAND[0], BRAND[1], BRAND[2]); doc.rect(x, y, 3, bh, 'F');
    T(t, x + 11, y + 12, { bold: true, size: 6.8, color: BRAND });
    ls.forEach((l, j) => T(l[0], x + 11, y + 24 + j * lh, { size: l[1] ? 9 : 7.6, bold: !!l[1], max: bw - 18 }));
  });
  y += bh + 16;
  // the offer: vehicle + period
  doc.setFillColor(240, 245, 252); doc.setDrawColor(BRAND[0], BRAND[1], BRAND[2]); doc.roundedRect(L, y, R - L, 44, 4, 4, 'FD');
  T('VEHICLE', L + 12, y + 14, { bold: true, size: 6.8, color: SOFT }); T(q.vehicle, L + 12, y + 31, { bold: true, size: 12.5, max: 270 });
  T('RENTAL PERIOD', 330, y + 14, { bold: true, size: 6.8, color: SOFT });
  T(`${days} day${days === 1 ? '' : 's'}${fd ? ` + ${fd} free day${fd === 1 ? '' : 's'} = ${days + fd} days` : ''}`, 330, y + 31, { bold: true, size: 11 });
  y += 58;
  // price table
  const cQ = 380, cR = 460;
  doc.setFillColor(BRAND[0], BRAND[1], BRAND[2]); doc.rect(L, y, R - L, 17, 'F');
  [['Description', L + 6, 'left'], ['Qty', cQ, 'right'], ['Rate (AED)', cR, 'right'], ['Amount (AED)', R - 6, 'right']].forEach(h => T(h[0], h[1], y + 11.5, { bold: true, size: 7.6, color: [255, 255, 255], align: h[2] }));
  y += 17;
  const perDay = Number(q.rate) / ({ month: 30, week: 7 }[q.rate_basis] || 1);
  const lines = [[`Rent — ${q.vehicle}`, `AED ${money(q.rate)} per ${QT_PER[q.rate_basis] || q.rate_basis}`, `${days} day${days === 1 ? '' : 's'}`, q.rate_basis === 'day' ? money(q.rate) : money(perDay) + ' /day', money(q.rent)]];
  if (fd) lines.push([`Free days (complimentary)`, `${fd} extra day${fd === 1 ? '' : 's'} after the paid period, at no charge (value AED ${money(perDay * fd)})`, `${fd} day${fd === 1 ? '' : 's'}`, '0.00', '0.00']);
  exs.forEach(x => lines.push([x.label, x.vat === false ? 'No VAT' : '', '1', money(x.amount), money(x.amount)]));
  lines.forEach((l, i) => {
    const h = l[1] ? 25 : 16;
    if (i % 2) { doc.setFillColor(246, 247, 250); doc.rect(L, y, R - L, h, 'F'); }
    T(l[0], L + 6, y + 11, { bold: true, size: 8.4, max: cQ - L - 50, color: /^Free days/.test(l[0]) ? [21, 128, 61] : undefined }); if (l[1]) T(l[1], L + 6, y + 20.5, { size: 6.8, color: SOFT, max: cQ - L - 40 });
    T(l[2], cQ, y + 11, { size: 8.2, align: 'right' }); T(l[3], cR, y + 11, { size: 8.2, align: 'right' }); T(l[4], R - 6, y + 11, { size: 8.4, align: 'right', bold: true });
    y += h;
  });
  doc.setDrawColor(150, 155, 165); doc.line(L, y, R, y); y += 14;
  // totals (right) + deposit / waiver (left)
  const TX = 360; let yr = y;
  [['Subtotal (excl. VAT)', Number(q.rent) + exs.reduce((t, x) => t + Number(x.amount), 0)], ['VAT 5%', q.vat]].forEach(r => { T(r[0], TX + 6, yr, { size: 8, color: SOFT }); T(money(r[1]), R - 6, yr, { size: 8, align: 'right' }); yr += 13; });
  doc.setFillColor(31, 42, 68); doc.rect(TX, yr - 5, R - TX, 21, 'F');
  T('TOTAL incl. VAT (AED)', TX + 8, yr + 9, { bold: true, size: 8.4, color: [255, 255, 255] }); T(money(q.total), R - 8, yr + 9.5, { bold: true, size: 11, align: 'right', color: [255, 255, 255] });
  yr += 26;
  let yl = y; const LW = TX - L - 16;
  const dep = Number(q.deposit || 0), wv = Number(q.waiver || 0);
  if (dep || wv) {
    const rows = [dep ? ['Security deposit (refundable)', `AED ${money(dep)}`, 'Refundable 30 days after the vehicle is returned, less any unpaid rent, Salik, traffic fines, damages or other charges. Not subject to VAT.'] : null,
      wv ? [dep ? 'Or: deposit waiver' : 'Deposit waiver', `AED ${money(wv)}`, `No security deposit is needed with the deposit waiver (+ VAT, non-refundable)${dep ? ' — instead of the deposit above' : ''}.`] : null].filter(Boolean);
    const blocks = rows.map(r => ({ r, note: K.wrap(r[2], LW - 14, 6.6) })), bhh = blocks.reduce((t, b) => t + 16 + b.note.length * 8 + 4, 6);
    doc.setDrawColor(BRAND[0], BRAND[1], BRAND[2]); doc.setFillColor(240, 245, 252); doc.rect(L, yl - 8, LW, bhh, 'FD');
    let yy = yl + 4; blocks.forEach(b => { T(b.r[0].toUpperCase(), L + 7, yy, { bold: true, size: 7.2, color: BRAND }); T(b.r[1], L + LW - 7, yy, { bold: true, size: 8.4, align: 'right', color: BRAND });
      b.note.forEach((t, i) => T(t, L + 7, yy + 10 + i * 8, { size: 6.6, color: SOFT })); yy += 16 + b.note.length * 8 + 4; });
    yl += bhh;
  }
  if (q.km_limit) { T('Mileage', L, yl + 6, { bold: true, size: 7.4, color: SOFT }); T(q.km_limit, L + 50, yl + 6, { size: 7.6, max: LW - 50 }); yl += 14; }
  y = Math.max(yl, yr) + 14;
  if (q.notes) { const nl = K.wrap(q.notes, R - L - 12, 7.6); T('NOTES', L, y, { bold: true, size: 6.8, color: SOFT }); nl.forEach((t, i) => T(t, L, y + 11 + i * 10, { size: 7.6 })); y += 14 + nl.length * 10 + 6; }
  // required documents
  const sec = (title) => { doc.setFillColor(BRAND[0], BRAND[1], BRAND[2]); doc.rect(L, y, R - L, 15, 'F'); T(title, L + 6, y + 10.5, { bold: true, size: 7.8, color: [255, 255, 255] }); y += 22; };
  sec('DOCUMENTS REQUIRED FOR THE RENTAL');
  const cols = [['UAE residents', ['Emirates ID (front and back)', 'UAE driving licence (front and back)']], ['Tourists / visitors', ['Passport', 'International driving licence']],
    ['Everyone', ['E-mail address', 'Mobile number', 'Residence address']]].filter(c => !(q.customer_type === 'resident' && c[0] === 'Tourists / visitors') && !(q.customer_type === 'tourist' && c[0] === 'UAE residents'));
  const cw = (R - L - (cols.length - 1) * 10) / cols.length; let ymax = y;
  cols.forEach(([t, items], i) => { const x = L + i * (cw + 10);
    doc.setDrawColor(LINE[0], LINE[1], LINE[2]); doc.roundedRect(x, y - 4, cw, 16 + items.length * 11 + 6, 3, 3);
    T(t, x + 8, y + 7, { bold: true, size: 7.8, color: BRAND }); items.forEach((it, j) => { doc.setFillColor(BRAND[0], BRAND[1], BRAND[2]); doc.circle(x + 10, y + 17 + j * 11, 1.3, 'F'); T(it, x + 15, y + 19 + j * 11, { size: 7.4 }); });
    ymax = Math.max(ymax, y - 4 + 16 + items.length * 11 + 6); });
  y = ymax + 14;
  // terms
  sec('TERMS & CONDITIONS');
  const terms = [`This quotation is valid until ${d8(q.valid_until)} and is subject to the vehicle being available when the booking is confirmed.`,
    'Prices are in AED. VAT (5%) is shown separately and included in the total.',
    fd ? `The ${fd} free day${fd === 1 ? '' : 's'} follow${fd === 1 ? 's' : ''} the paid rental period at no charge and ${fd === 1 ? 'is' : 'are'} part of the same rental contract.` : null,
    TERMS[1], TERMS[2], TERMS[3], TERMS[12],
    'The rental agreement is signed at the vehicle handover; its terms and conditions apply to the rental.'].filter(Boolean);
  terms.forEach((t, i) => { const tl = K.wrap(t, R - L - 18, 7.2); if (y + tl.length * 9 > H - 50) { doc.addPage(); y = 44; } T(`${i + 1}.`, L, y, { size: 7.2, color: SOFT }); tl.forEach((l, j) => T(l, L + 14, y + j * 9, { size: 7.2 })); y += tl.length * 9 + 4; });
  // footer on every page
  const pages = doc.getNumberOfPages();
  for (let pg = 1; pg <= pages; pg += 1) { doc.setPage(pg); doc.setDrawColor(LINE[0], LINE[1], LINE[2]); doc.line(L, H - 34, R, H - 34);
    T(`${CO.name} · TRN ${CO.trn} · ${CO.phone} · ${CO.email} · ${CO.web}`, W / 2, H - 22, { size: 6.8, align: 'center', color: SOFT });
    T(`${q.quote_no} · This is a system generated quotation and does not require a signature.${pages > 1 ? ` · Page ${pg} of ${pages}` : ''}`, W / 2, H - 13, { size: 6.4, align: 'center', color: SOFT }); }
  doc.setProperties({ title: `Quotation ${q.quote_no}`, author: CO.name });
  return doc;
}
root.RaDocs = { freeLines, quotationPdf, hasCdw, cdwPeriods, trafficPdf, trafficPdfAll, partyBoxes, TERMS_DEFAULT, withExcess, excessOf, agreementPdf, invoicePdf, receiptPdf, workOrderPdf, settlementPdf, billingPdf, billingRows, renewalEmail, mailCard, letterHtml, eml, money, dt, d8, daysOf, hours, rent, cat, CO, TERMS };
})(window);
