/* =====================================================================
   PRS · Traffic Fines · black-points transfer forms (v75)
   The ORIGINAL Abu Dhabi Police and Sharjah Police forms, filled in.
     traffic/forms/abu-dhabi-blank.pdf   "نموذج تحويل المخالفات لمكاتب الإيجار" (F02-02-SOP/TP-CO-IMS04)
     traffic/forms/sharjah-blank.pdf     "نموذج التحويل لمكاتب التأجير" (SPGHQ – TP – OP – 04 / 20)
   Each blank is the original PDF with only the sample values taken out (every label, line, logo and
   instruction is the original page, untouched). The values are written on a transparent layer at the
   exact cells and baselines of the originals (jsPDF, Arabic shaped by its Arabic plugin, DejaVu fonts)
   and that layer is laid over the original page with pdf-lib. Sharjah: the original tick mark of the
   form is placed in the chosen service box.
   TrForms.kindOf(source) · TrForms.check(kind, data) · TrForms.fill(kind, data, libs) → Uint8Array
   ===================================================================== */
(function (root) {
'use strict';

/* ------------------------------ Arabic names ------------------------------ */
const EMIRATE_AR = { dubai: 'دبي', abudhabi: 'أبوظبي', sharjah: 'الشارقة', ajman: 'عجمان', ummalquwain: 'أم القيوين', rasalkhaimah: 'رأس الخيمة', fujairah: 'الفجيرة' };
const EMIRATES = [['dubai', 'Dubai'], ['abudhabi', 'Abu Dhabi'], ['sharjah', 'Sharjah'], ['ajman', 'Ajman'], ['ummalquwain', 'Umm Al Quwain'], ['rasalkhaimah', 'Ras Al Khaimah'], ['fujairah', 'Fujairah']];
const k = s => String(s || '').toLowerCase().replace(/[^a-z]/g, '');
function emirateKey(s) {
  const n = k(s);
  if (!n) return '';
  if (/dubai|dxb/.test(n)) return 'dubai';
  if (/abudhabi|abudhaby|auh|^ad$/.test(n)) return 'abudhabi';
  if (/sharjah|shj/.test(n)) return 'sharjah';
  if (/ajman/.test(n)) return 'ajman';
  if (/umm?alq|uaq|quwain|quwian|quewain/.test(n)) return 'ummalquwain';
  if (/ras|rak|khaim|khaym/.test(n)) return 'rasalkhaimah';
  if (/fujair|fuj/.test(n)) return 'fujairah';
  return '';
}
const emirateAr = s => { if (/[؀-ۿ]/.test(s || '')) return String(s).trim(); return EMIRATE_AR[emirateKey(s)] || ''; };
// fine source on the Abu Dhabi form: written as on the original ("ابو ظبي")
const SOURCE_AR = { abudhabi: 'ابو ظبي', sharjah: 'الشارقة', dubai: 'دبي', ajman: 'عجمان', ummalquwain: 'أم القيوين', rasalkhaimah: 'رأس الخيمة', fujairah: 'الفجيرة' };
const COLOR_AR = { white: 'أبيض', black: 'أسود', grey: 'رمادي', gray: 'رمادي', silver: 'فضي', blue: 'أزرق', darkblue: 'أزرق داكن', navy: 'كحلي', navyblue: 'كحلي', red: 'أحمر', maroon: 'عنابي', burgundy: 'عنابي',
  green: 'أخضر', yellow: 'أصفر', orange: 'برتقالي', brown: 'بني', beige: 'بيج', gold: 'ذهبي', golden: 'ذهبي', bronze: 'برونزي', purple: 'بنفسجي', pink: 'وردي', champagne: 'شمبانيا',
  pearlwhite: 'أبيض لؤلؤي', darkgrey: 'رمادي داكن', darkgray: 'رمادي داكن', lightgrey: 'رمادي فاتح', lightgray: 'رمادي فاتح', graphite: 'رمادي غامق', skyblue: 'أزرق سماوي', cream: 'كريمي', offwhite: 'أبيض' };
// "White/Black", "White / Black" → "أبيض/أسود" (two-tone colours from the fleet register)
const colorAr = s => { if (/[\u0600-\u06FF]/.test(s || '')) return String(s).trim(); const p = String(s || '').split('/').map(x => COLOR_AR[k(x)] || ''); return p.every(Boolean) ? p.join('/') : ''; };
const TYPE_AR = { private: 'خاصة', commercial: 'تجارية', taxi: 'أجرة', rental: 'تأجير', rent: 'تأجير', public: 'عامة', motorcycle: 'دراجة نارية', export: 'تصدير', trade: 'تجارية' };
const typeAr = s => { if (/[؀-ۿ]/.test(s || '')) return String(s).trim(); return TYPE_AR[k(s)] || ''; };
// ISO 3166-1 alpha-2 → Arabic country name (the Customers Base keeps the code)
const COUNTRY_AR = {
  AF: 'أفغانستان', AL: 'ألبانيا', DZ: 'الجزائر', AD: 'أندورا', AO: 'أنغولا', AG: 'أنتيغوا وباربودا', AR: 'الأرجنتين', AM: 'أرمينيا', AU: 'أستراليا', AT: 'النمسا', AZ: 'أذربيجان',
  BS: 'جزر البهاما', BH: 'البحرين', BD: 'بنغلاديش', BB: 'باربادوس', BY: 'بيلاروسيا', BE: 'بلجيكا', BZ: 'بليز', BJ: 'بنين', BT: 'بوتان', BO: 'بوليفيا', BA: 'البوسنة والهرسك', BW: 'بوتسوانا',
  BR: 'البرازيل', BN: 'بروناي', BG: 'بلغاريا', BF: 'بوركينا فاسو', BI: 'بوروندي', CV: 'الرأس الأخضر', KH: 'كمبوديا', CM: 'الكاميرون', CA: 'كندا', CF: 'أفريقيا الوسطى', TD: 'تشاد', CL: 'تشيلي',
  CN: 'الصين', CO: 'كولومبيا', KM: 'جزر القمر', CG: 'الكونغو', CD: 'الكونغو الديمقراطية', CR: 'كوستاريكا', CI: 'ساحل العاج', HR: 'كرواتيا', CU: 'كوبا', CY: 'قبرص', CZ: 'التشيك',
  DK: 'الدنمارك', DJ: 'جيبوتي', DM: 'دومينيكا', DO: 'الدومينيكان', EC: 'الإكوادور', EG: 'مصر', SV: 'السلفادور', GQ: 'غينيا الاستوائية', ER: 'إريتريا', EE: 'إستونيا', SZ: 'إسواتيني', ET: 'إثيوبيا',
  FJ: 'فيجي', FI: 'فنلندا', FR: 'فرنسا', GA: 'الغابون', GM: 'غامبيا', GE: 'جورجيا', DE: 'ألمانيا', GH: 'غانا', GR: 'اليونان', GD: 'غرينادا', GT: 'غواتيمالا', GN: 'غينيا', GW: 'غينيا بيساو', GY: 'غيانا',
  HT: 'هايتي', HN: 'هندوراس', HK: 'هونغ كونغ', HU: 'المجر', IS: 'آيسلندا', IN: 'الهند', ID: 'إندونيسيا', IR: 'إيران', IQ: 'العراق', IE: 'أيرلندا', IT: 'إيطاليا', JM: 'جامايكا', JP: 'اليابان',
  JO: 'الأردن', KZ: 'كازاخستان', KE: 'كينيا', KI: 'كيريباتي', KP: 'كوريا الشمالية', KR: 'كوريا الجنوبية', XK: 'كوسوفو', KW: 'الكويت', KG: 'قيرغيزستان', LA: 'لاوس', LV: 'لاتفيا', LB: 'لبنان',
  LS: 'ليسوتو', LR: 'ليبيريا', LY: 'ليبيا', LI: 'ليختنشتاين', LT: 'ليتوانيا', LU: 'لوكسمبورغ', MO: 'ماكاو', MG: 'مدغشقر', MW: 'مالاوي', MY: 'ماليزيا', MV: 'جزر المالديف', ML: 'مالي', MT: 'مالطا',
  MH: 'جزر مارشال', MR: 'موريتانيا', MU: 'موريشيوس', MX: 'المكسيك', FM: 'ميكرونيزيا', MD: 'مولدوفا', MC: 'موناكو', MN: 'منغوليا', ME: 'الجبل الأسود', MA: 'المغرب', MZ: 'موزمبيق', MM: 'ميانمار',
  NA: 'ناميبيا', NR: 'ناورو', NP: 'نيبال', NL: 'هولندا', NZ: 'نيوزيلندا', NI: 'نيكاراغوا', NE: 'النيجر', NG: 'نيجيريا', MK: 'مقدونيا الشمالية', NO: 'النرويج', OM: 'عمان', PK: 'باكستان', PW: 'بالاو',
  PS: 'فلسطين', PA: 'بنما', PG: 'بابوا غينيا الجديدة', PY: 'باراغواي', PE: 'بيرو', PH: 'الفلبين', PL: 'بولندا', PT: 'البرتغال', PR: 'بورتوريكو', QA: 'قطر', RO: 'رومانيا', RU: 'روسيا', RW: 'رواندا',
  KN: 'سانت كيتس ونيفيس', LC: 'سانت لوسيا', VC: 'سانت فينسنت والغرينادين', WS: 'ساموا', SM: 'سان مارينو', ST: 'ساو تومي وبرينسيب', SA: 'السعودية', SN: 'السنغال', RS: 'صربيا', SC: 'سيشل',
  SL: 'سيراليون', SG: 'سنغافورة', SK: 'سلوفاكيا', SI: 'سلوفينيا', SB: 'جزر سليمان', SO: 'الصومال', ZA: 'جنوب أفريقيا', SS: 'جنوب السودان', ES: 'إسبانيا', LK: 'سريلانكا', SD: 'السودان', SR: 'سورينام',
  SE: 'السويد', CH: 'سويسرا', SY: 'سوريا', TW: 'تايوان', TJ: 'طاجيكستان', TZ: 'تنزانيا', TH: 'تايلاند', TL: 'تيمور الشرقية', TG: 'توغو', TO: 'تونغا', TT: 'ترينيداد وتوباغو', TN: 'تونس', TR: 'تركيا',
  TM: 'تركمانستان', TV: 'توفالو', UG: 'أوغندا', UA: 'أوكرانيا', AE: 'الإمارات', GB: 'المملكة المتحدة', UK: 'المملكة المتحدة', US: 'الولايات المتحدة', UY: 'الأوروغواي', UZ: 'أوزبكستان', VU: 'فانواتو',
  VA: 'الفاتيكان', VE: 'فنزويلا', VN: 'فيتنام', YE: 'اليمن', ZM: 'زامبيا', ZW: 'زيمبابوي'
};
const countryAr = s => { const t = String(s || '').trim(); if (/[؀-ۿ]/.test(t)) return t; return COUNTRY_AR[t.toUpperCase()] || ''; };
// the Arabic part of a Dubai Police violation text ("عدم ترك مسافة … . / Tailgating …")
function violationAr(offense) {
  const s = String(offense || '');
  if (!/[؀-ۿ]/.test(s)) return '';
  const cut = s.lastIndexOf('/');
  const ar = cut > 0 && /[؀-ۿ]/.test(s.slice(0, cut)) ? s.slice(0, cut) : s;
  return ar.replace(/\s*\.\s*-\s*/g, ' - ').replace(/[\s.]+$/, '').replace(/\s+/g, ' ').trim();
}
// which form a fine needs: Abu Dhabi Police or Sharjah Police; any other authority → none
function kindOf(source) {
  const n = k(source);
  if (/abudhabi/.test(n) && !/municipal|transport|parking/.test(n)) return 'ad';
  if (/sharjah/.test(n) && !/municipal/.test(n)) return 'sh';
  return null;
}

/* ------------------------------ layouts (PDF points, top = distance from the top edge, base = text baseline) */
// cells measured on the originals; sizes and baselines are those of the sample values
const AD = {
  file: 'abu-dhabi-blank.pdf', max: 4, name: 'Abu Dhabi Police — black points transfer form',
  cells: {
    veh_no: [314.7, 385.5, 219.98, 8.8], veh_color: [265.0, 314.0, 220.34, 8.8], veh_code: [216.0, 264.3, 220.10, 8.8], veh_emirate: [64.1, 148.3, 220.34, 8.8],
    renter_name: [216.0, 385.5, 238.10, 8.8], nationality: [64.1, 148.3, 238.10, 8.8],
    dl_no: [216.0, 385.5, 255.98, 8.8], dl_emirate: [64.1, 148.3, 256.34, 8.8],
    dl_expiry: [216.0, 385.5, 274.22, 8.8], contract_no: [64.1, 148.3, 274.22, 8.8],
    out_date: [216.0, 385.5, 292.01, 8.8], out_time: [64.1, 148.3, 292.13, 8.8],
    back_date: [216.0, 385.5, 309.65, 8.8], back_time: [64.1, 148.3, 309.89, 8.8]
  },
  // fine rows: [top, bottom] of the 4 rows; columns [x0, x1, size]
  rows: [[365.2, 386.3], [387.1, 402.5], [403.2, 419.6], [420.3, 437.1]], rowBase0: 378.65,
  cols: { no: [435.2, 506.1, 8.8], date: [363.7, 434.5, 8.8], time: [310.1, 362.9, 9.6], source: [242.4, 309.4, 9.6], type: [64.1, 241.7, 8.8] },
  // signature lines: right edge (the text ends where the label's colon starts), baseline, size, bold
  lines: { writer: [434.6, 625.90, 11.2, false], applicant: [431.6, 649.06, 11.2, false], transfer_date: [441.0, 673.06, 11.2, false], phone: [441.2, 699.36, 12.8, true] }
};
const SH = {
  file: 'sharjah-blank.pdf', max: 9, name: 'Sharjah Police — black points transfer form',
  cells: {
    contract_no: [323.8, 488.6, 134.54, 13], renter_name: [323.8, 488.6, 175.46, 13], nationality: [323.8, 488.6, 195.26, 13], dl_no: [323.8, 488.6, 215.06, 13], dl_emirate: [323.8, 488.6, 235.82, 13],
    veh_no: [323.7, 486.1, 297.29, 13], veh_code: [323.7, 486.1, 315.53, 13], veh_emirate: [323.7, 486.1, 333.53, 13], veh_type: [323.7, 486.1, 350.81, 13], veh_color: [323.7, 486.1, 368.09, 13],
    out_day: [396.4, 485.4, 409.97, 12], out_month: [307.0, 395.9, 409.97, 12], out_year: [217.5, 306.5, 409.97, 12], out_hour: [128.1, 217.0, 409.97, 12], out_minute: [38.6, 127.6, 409.97, 12],
    back_day: [396.4, 485.4, 426.77, 12], back_month: [307.0, 395.9, 426.77, 12], back_year: [217.5, 306.5, 426.77, 12], back_hour: [128.1, 217.0, 426.77, 12], back_minute: [38.6, 127.6, 426.77, 12],
    rep_name: [262.0, 351.5, 519.55, 12], phone: [66.0, 152.5, 518.95, 11, false]
  },
  rowBases: [206.42, 224.54, 242.78, 260.93, 279.17, 297.29, 315.53, 333.65, 351.89],
  cols: { no: [159.3, 264.2, 13], date: [39.0, 158.8, 12] },
  // the form's own tick (Form XObject /Meta191) — y of its box: [fines + points, points only]
  tick: { name: 'Meta191', a: 0.20833, d: 0.28125, x: 267, y: { fines_points: 654.44, points: 629.24 } }
};
const FORMS = { ad: AD, sh: SH };

/* ------------------------------ the data a form needs ------------------------------ */
const p2 = n => String(n).padStart(2, '0');
const parseAt = s => { const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(String(s || '')); return m ? { y: m[1], mo: m[2], d: m[3], h: m[4], mi: m[5], t: Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)) } : null; };
const dmyDash = a => a ? `${a.d}-${a.mo}-${a.y}` : '';
const hm24 = a => a && a.h != null ? `${a.h}:${a.mi}` : '';
const hm12 = a => { if (!a || a.h == null) return ''; const h = +a.h; return `${p2(h % 12 || 12)}:${a.mi} ${h >= 12 ? 'PM' : 'AM'}`; };
// every field the form shows: [key, English label, required]
const FIELDS = {
  ad: [['renter_name', 'Renter name (Arabic)', true], ['nationality', 'Nationality (Arabic)', true], ['dl_no', 'Driving licence no.', true], ['dl_emirate', 'Licence issued by (emirate)', true],
    ['dl_expiry', 'Licence expiry date', true], ['contract_no', 'Rental contract no.', true], ['out_at', 'Vehicle out (date & time)', true], ['back_at', 'Vehicle back (date & time)', true],
    ['veh_no', 'Plate number', true], ['veh_code', 'Plate code', true], ['veh_emirate', 'Plate emirate', true], ['veh_color', 'Vehicle colour (Arabic)', true],
    ['writer', 'Contract written by', true], ['applicant', 'Applicant', true], ['phone', 'Phone', true], ['transfer_date', 'Transfer date', true]].map(f => f[0] === 'back_at' ? [f[0], 'Vehicle back (date & time) — empty while the car is still out', false] : f),
  sh: [['service', 'Service', true], ['contract_no', 'Rental contract no.', true], ['renter_name', 'Renter name (Arabic)', true], ['nationality', 'Nationality (Arabic)', true], ['dl_no', 'Driving licence no.', true],
    ['dl_emirate', 'Licence issued by (emirate)', true], ['veh_no', 'Plate number', true], ['veh_code', 'Plate code', true], ['veh_emirate', 'Plate emirate', true], ['veh_type', 'Vehicle type (Arabic)', true],
    ['veh_color', 'Vehicle colour (Arabic)', true], ['out_at', 'Vehicle out (date & time)', true], ['back_at', 'Vehicle back (date & time) — empty while the car is still out', false], ['rep_name', 'Representative', true], ['phone', 'Phone', true]]
};
// check before printing: nothing missing, every fine inside the rental period, not more fines than the form holds
function check(kind, d) {
  const f = FORMS[kind]; if (!f) return { ok: false, errors: ['There is no form for this traffic authority.'], missing: [] };
  const errors = [], missing = [];
  FIELDS[kind].forEach(([key, label, req]) => { if (req && !String(d[key] == null ? '' : d[key]).trim()) missing.push({ key, label }); });
  const fines = d.fines || [];
  if (!fines.length) errors.push('No fine is selected.');
  if (fines.length > f.max) errors.push(`This form holds ${f.max} fines; ${fines.length} are selected.`);
  const out = parseAt(d.out_at), back = parseAt(d.back_at);
  ['out_at', 'back_at'].forEach(x => { if (d[x] && !(parseAt(d[x]) || {}).h) errors.push(`${x === 'out_at' ? 'Vehicle out' : 'Vehicle back'}: the date needs a time.`); });
  if (out && back && back.t < out.t) errors.push('The vehicle comes back before it went out.');
  fines.forEach(x => {
    const a = parseAt(x.at);
    if (!x.no) errors.push('A fine has no number.');
    if (!a || a.h == null) errors.push(`Fine ${x.no}: the date / time of the fine is missing.`);
    else if (out && (a.t < out.t || (back && a.t > back.t))) errors.push(`Fine ${x.no} (${dmyDash(a)} ${hm24(a)}) is not inside the rental period ${dmyDash(out)} ${hm24(out)} – ${back ? dmyDash(back) + ' ' + hm24(back) : 'still out'}.`);
    if (kind === 'ad' && !x.type_ar) missing.push({ key: 'fine_type_' + x.no, label: `Fine ${x.no}: violation (Arabic)` });
  });
  if (kind === 'ad' && d.dl_expiry && !parseAt(d.dl_expiry)) errors.push('Licence expiry date is not a date.');
  if (d.dl_expiry && out && parseAt(d.dl_expiry) && parseAt(d.dl_expiry).t < out.t) errors.push('The driving licence had expired when the rental started.');
  return { ok: !errors.length && !missing.length, errors, missing };
}

/* ------------------------------ drawing ------------------------------ */
const AR_RE = /[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
// DejaVu is wider than the forms' Arial / Calibri: sizes scaled so a value takes the same room as on the original
// (sample "26185": 22.2 pt wide in Calibri Bold 8.8 → DejaVu Condensed Bold 7.1)
const K_LAT = 0.8, K_AR = 0.86;
function writer(doc, hasBold) {
  const font = bold => doc.setFont(bold && hasBold ? 'PCRArB' : 'PCRAr', 'normal');
  const width = (s, size, bold) => { font(bold); doc.setFontSize(size); return doc.getTextWidth(String(s)); };
  const draw = (s, x, y, size, bold) => {
    font(bold); doc.setFontSize(size); doc.setTextColor(0, 0, 0);
    if (AR_RE.test(s)) doc.text(String(s), x, y, { isInputVisual: false, isOutputVisual: true, isInputRtl: true, isOutputRtl: false });
    else doc.text(String(s), x, y);
  };
  // fit: shrink to the cell (never below 5.5 pt); align center / right
  const put = (s, x0, x1, base, size, opt = {}) => {
    s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); if (!s) return;
    size = size * (opt.scale || (AR_RE.test(s) ? K_AR : K_LAT));
    const bold = opt.bold !== false, room = (x1 - x0) - 2 * (opt.pad == null ? 2.5 : opt.pad);
    let sz = size; while (sz > 5.5 && width(s, sz, bold) > room) sz -= 0.2;
    const w = width(s, sz, bold);
    const x = opt.align === 'right' ? x1 - w : x0 + (x1 - x0 - w) / 2;
    draw(s, x, base, sz, bold);
  };
  // up to two lines in a cell (long violation texts)
  const put2 = (s, x0, x1, top, bottom, size, bold = true) => {
    s = String(s || '').replace(/\s+/g, ' ').trim(); if (!s) return;
    const room = (x1 - x0) - 5, mid = (top + bottom) / 2;
    if (width(s, size * K_AR, bold) <= room) return put(s, x0, x1, mid + size * 0.33, size, { bold });
    size = size * K_AR;
    let sz = size, lines;
    for (; sz >= 5.5; sz -= 0.2) {
      const words = s.split(' '); lines = ['']; words.forEach(w => { const t = lines[lines.length - 1] ? lines[lines.length - 1] + ' ' + w : w; if (width(t, sz, bold) <= room || !lines[lines.length - 1]) lines[lines.length - 1] = t; else lines.push(w); });
      if (lines.length <= 2 && lines.every(l => width(l, sz, bold) <= room) && sz * 2.1 <= (bottom - top)) break;
    }
    lines = lines.slice(0, 2); const lh = sz * 1.05, y0 = mid - (lines.length - 1) * lh / 2 + sz * 0.33;
    lines.forEach((l, i) => put(l, x0, x1, y0 + i * lh, sz / K_AR, { bold }));
  };
  return { put, put2, width };
}

async function fill(kind, d, libs) {
  const f = FORMS[kind]; if (!f) throw new Error('There is no form for this traffic authority.');
  const { jsPDF, PDFLib, blank, fontReg, fontBold } = libs;
  const doc = new jsPDF({ unit: 'pt', format: [612, 792], compress: true });
  const b64 = ab => { const u = new Uint8Array(ab); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return (root.btoa || (x => Buffer.from(x, 'binary').toString('base64')))(s); };
  doc.addFileToVFS('pcr-ar.ttf', b64(fontReg)); doc.addFont('pcr-ar.ttf', 'PCRAr', 'normal');
  if (fontBold) { doc.addFileToVFS('pcr-ar-b.ttf', b64(fontBold)); doc.addFont('pcr-ar-b.ttf', 'PCRArB', 'normal'); }
  const W = writer(doc, !!fontBold);
  const C = (key, val, opt) => { const c = f.cells[key]; if (c) W.put(val, c[0], c[1], c[2], c[3], Object.assign({ bold: c[4] !== false }, opt)); };
  const out = parseAt(d.out_at), back = parseAt(d.back_at);
  if (kind === 'ad') {
    C('veh_no', d.veh_no); C('veh_color', d.veh_color); C('veh_code', d.veh_code); C('veh_emirate', d.veh_emirate);
    C('renter_name', d.renter_name); C('nationality', d.nationality);
    C('dl_no', d.dl_no); C('dl_emirate', d.dl_emirate);
    C('dl_expiry', dmyDash(parseAt(d.dl_expiry))); C('contract_no', d.contract_no);
    C('out_date', dmyDash(out)); C('out_time', hm24(out)); C('back_date', back ? dmyDash(back) : '-'); C('back_time', back ? hm24(back) : '-');
    (d.fines || []).slice(0, f.max).forEach((x, i) => {
      const r = f.rows[i], base = i === 0 ? f.rowBase0 : (r[0] + r[1]) / 2 + (f.rowBase0 - (f.rows[0][0] + f.rows[0][1]) / 2), a = parseAt(x.at), c = f.cols;
      W.put(x.no, c.no[0], c.no[1], base, c.no[2]); W.put(dmyDash(a), c.date[0], c.date[1], base, c.date[2]); W.put(hm24(a), c.time[0], c.time[1], base, c.time[2]);
      W.put(x.source_ar, c.source[0], c.source[1], base, c.source[2]); W.put2(x.type_ar, c.type[0], c.type[1], r[0], r[1], c.type[2]);
    });
    const L = f.lines;
    W.put(d.writer, L.writer[0] - 120, L.writer[0], L.writer[1], L.writer[2], { align: 'right', bold: L.writer[3], pad: 0, scale: 0.97 });
    W.put(d.applicant, L.applicant[0] - 120, L.applicant[0], L.applicant[1], L.applicant[2], { align: 'right', bold: L.applicant[3], pad: 0, scale: 0.97 });
    W.put(dmySlash(d.transfer_date), L.transfer_date[0] - 80, L.transfer_date[0], L.transfer_date[1], L.transfer_date[2], { align: 'right', bold: L.transfer_date[3], pad: 0, scale: 0.92 });
    W.put(d.phone, L.phone[0] - 90, L.phone[0], L.phone[1], L.phone[2], { align: 'right', bold: L.phone[3], pad: 0 });
  } else {
    C('contract_no', d.contract_no); C('renter_name', d.renter_name); C('nationality', d.nationality); C('dl_no', d.dl_no); C('dl_emirate', d.dl_emirate);
    C('veh_no', d.veh_no); C('veh_code', d.veh_code); C('veh_emirate', d.veh_emirate); C('veh_type', d.veh_type); C('veh_color', d.veh_color);
    if (out) { C('out_day', out.d); C('out_month', out.mo); C('out_year', out.y); C('out_hour', out.h); C('out_minute', out.mi); }
    if (back) { C('back_day', back.d); C('back_month', back.mo); C('back_year', back.y); C('back_hour', back.h); C('back_minute', back.mi); }
    else ['back_day', 'back_month', 'back_year', 'back_hour', 'back_minute'].forEach(x => C(x, '-'));   // still out: "-" in each cell
    C('rep_name', d.rep_name); C('phone', d.phone);
    (d.fines || []).slice(0, f.max).forEach((x, i) => {
      const a = parseAt(x.at), base = f.rowBases[i], c = f.cols;
      W.put(x.no, c.no[0], c.no[1], base, c.no[2]); W.put(a ? `${dmyDash(a)} ${hm12(a)}` : '', c.date[0], c.date[1], base, c.date[2]);
    });
  }
  doc.setProperties({ title: f.name, creator: 'PRS · Premium Car Rentals' });
  const layer = doc.output('arraybuffer');
  // the original page + the values layer (+ the form's own tick for Sharjah)
  const pdf = await PDFLib.PDFDocument.load(blank);
  const page = pdf.getPage(0);
  const [emb] = await pdf.embedPdf(layer);
  page.drawPage(emb, { x: 0, y: 0, width: 612, height: 792 });
  if (kind === 'sh') {
    const t = f.tick, y = t.y[d.service === 'fines_points' ? 'fines_points' : 'points'];
    const L = PDFLib;
    page.pushOperators(L.pushGraphicsState(), L.concatTransformationMatrix(t.a, 0, 0, t.d, t.x, y), L.drawObject(t.name), L.popGraphicsState());
  }
  pdf.setTitle(f.name); pdf.setProducer('PRS · Premium Car Rentals'); pdf.setCreator('PRS Traffic Fines');
  return await pdf.save();
}
const dmySlash = s => { const a = parseAt(s); return a ? `${a.d}/${a.mo}/${a.y}` : String(s || ''); };

root.TrForms = { kindOf, check, fill, FIELDS, FORMS, EMIRATES, emirateKey, emirateAr, SOURCE_AR, colorAr, typeAr, countryAr, violationAr, COUNTRY_AR, COLOR_AR,
  sourceAr: s => SOURCE_AR[emirateKey(s)] || emirateAr(s), parseAt };
})(typeof window !== 'undefined' ? window : globalThis);
