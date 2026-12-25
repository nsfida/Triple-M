/* Triplem VIP · Triplem's Jarvis, instant understanding (2026-12-25)
 *
 * Pure logic without page, network or database access, so it can be tested on its own:
 *   understand()   what the person wants: one of the known requests with period, amount, names ...
 *                  English, Urdu, Arabic and Urdu written in Latin letters; follow-up questions
 *                  ("compare that with October") use the previous request.
 *   compose()      turns the verified result of a tool into a natural answer (text, table, speech).
 *   guard()        checks a sentence of the language model: figures that no tool returned are refused.
 *   sentences(), speakable()   text for the voice.
 * Amounts are never calculated here except sums and differences of figures a tool returned.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.TriplemJarvisBrain = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const DAY = 86400000;
  const pad = n => String(n).padStart(2, "0");
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const at = (y, m, d) => new Date(y, m, d, 12);
  const parseIso = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || "")); return m ? at(+m[1], +m[2] - 1, +m[3]) : null; };

  // ---- text ------------------------------------------------------------------------------------
  function digits(s) {
    return String(s || "").replace(/[٠-٩]/g, c => c.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, c => c.charCodeAt(0) - 0x6F0).replace(/٫/g, ".").replace(/٬/g, ",");
  }
  function norm(s) {
    return digits(s).toLowerCase().replace(/[\u064B-\u0652\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/[’`]/g, "'").replace(/[?!،؟۔؛]+/g, " ").replace(/\.(?=\s|$)/g, " ").replace(/\s+/g, " ").trim();
  }
  const ROMAN_URDU = /\b(kitna|kitne|kitni|kharcha|kharch|kharche|mahina|mahine|maheene|dikhao|dikhaein|batao|bataen|bataein|mera|mere|meri|mujhe|qarz|udhaar|udhar|qist|qistein|karo|kardo|karein|hai|hain|kya|kaun|kis|paise|raqam|aaj|kal|pichle|pichla|bacha|baqi|baqaya|jama|nikalo|yaad|dilao|madad)\b/;
  function language(text) {
    const s = String(text || "");
    if (/[\u0600-\u06FF]/.test(s)) return /[ٹڈڑںھہےۓگچپژک]/.test(s) || /\b(اور|کی|کا|کے|میں|سے|یہ|کتنا|کتنی|دکھاو)\b/.test(s) ? "ur" : "ar";
    const hits = (s.toLowerCase().match(new RegExp(ROMAN_URDU.source, "g")) || []).length;
    return hits >= 2 ? "ur" : "en";
  }

  // ---- amounts and currencies ------------------------------------------------------------------------
  const CUR = [["AED", /\b(aed|dhs?|dirhams?|durh?ams?|dirams?|dirhum)\b|درهم|درہم|دراهم|ترحن|دِرہم/], ["SAR", /\b(sar|riyals?|saudi)\b|ريال|ریال/], ["PKR", /\b(pkr|rupees?|rupaye|rupay|rs\.?)\b|روپے|روپیہ|روبية/], ["USD", /\b(usd|dollars?)\b|\$|ڈالر|دولار/], ["EUR", /\b(eur|euros?)\b|€|یورو|يورو/], ["INR", /\b(inr|indian rupees?)\b|₹/]];
  const currencyOf = t => (CUR.find(([, re]) => re.test(t)) || [])[0] || "";
  const WORDS = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
  const SCALE = { hundred: 100, thousand: 1000, hazar: 1000, hazaar: 1000, lakh: 1e5, lac: 1e5, lakhs: 1e5, million: 1e6, crore: 1e7, "ہزار": 1000, "لاکھ": 1e5, "الف": 1000, "مليون": 1e6 };
  function wordsToNumber(list) {
    let total = 0, part = 0, any = false;
    for (const w of list) {
      if (w in WORDS) { part += WORDS[w]; any = true; }
      else if (w === "hundred") { part = (part || 1) * 100; any = true; }
      else if (w in SCALE) { total += (part || 1) * SCALE[w]; part = 0; any = true; }
      else if (w !== "and") return null;
    }
    return any ? total + part : null;
  }
  /** Every amount in the text: [{value, index, currency}] (dates and counts are filtered by the callers). */
  function amounts(text) {
    const t = norm(text), out = [];
    const re = /(?<![\d.\-\/])(\d{1,3}(?:,\d{2,3})+(?:\.\d+)?|\d+(?:\.\d+)?)\s*(k|thousand|hazaa?r|lakhs?|lac|million|m|crore|ہزار|لاکھ|الف|مليون)?(?![\d\/\-])/g;
    let m;
    while ((m = re.exec(t))) {
      const mult = m[2] === "k" ? 1000 : m[2] === "m" ? 1e6 : SCALE[m[2]] || 1;
      const value = Math.round(parseFloat(m[1].replace(/,/g, "")) * mult * 1e8) / 1e8;
      const near = t.slice(Math.max(0, m.index - 8), re.lastIndex + 12);
      out.push({ value, index: m.index, end: re.lastIndex, currency: currencyOf(near) });
    }
    if (!out.length) {
      const words = t.replace(/-/g, " ").split(/[^a-z\u0600-\u06FF]+/);
      for (let i = 0; i < words.length; i++) {
        if (!(words[i] in WORDS)) continue;
        let j = i; while (j < words.length && (words[j] in WORDS || words[j] in SCALE || words[j] === "and")) j++;
        while (words[j - 1] === "and") j--;
        const v = wordsToNumber(words.slice(i, j));
        if (v != null && (v >= 10 || currencyOf(words.slice(j, j + 2).join(" ")))) out.push({ value: v, index: t.indexOf(words[i]), end: 0, currency: currencyOf(words.slice(j, j + 2).join(" ")) });
        i = j;
      }
    }
    return out;
  }

  // ---- dates and periods -------------------------------------------------------------------------------
  const MONTHS = [["january", "jan", "جنوری", "يناير"], ["february", "feb", "فروری", "فبراير"], ["march", "mar", "مارچ", "مارس"], ["april", "apr", "اپریل", "ابريل"], ["may", "مئی", "مايو"], ["june", "jun", "جون", "يونيو"], ["july", "jul", "جولائی", "يوليو"], ["august", "aug", "اگست", "اغسطس"], ["september", "sept", "sep", "ستمبر", "سبتمبر"], ["october", "oct", "اکتوبر", "اكتوبر"], ["november", "nov", "نومبر", "نوفمبر"], ["december", "dec", "دسمبر", "ديسمبر"]];
  const MONTH_NAMES = MONTHS.map(m => m[0][0].toUpperCase() + m[0].slice(1));
  const monthRe = new RegExp(`(?:^|[^a-z\\u0600-\\u06FF])(${MONTHS.flat().sort((a, b) => b.length - a.length).join("|")})(?![a-z\\u0600-\\u06FF])\\.?(?:\\s*,?\\s*(\\d{4}))?`, "g");
  const monthIndex = w => MONTHS.findIndex(m => m.includes(w));
  const month = (y, m) => ({ from: iso(at(y, m, 1)), to: iso(at(y, m + 1, 0)), label: `${MONTH_NAMES[((m % 12) + 12) % 12]} ${at(y, m, 1).getFullYear()}`, unit: "month" });
  const has = (t, re) => re.test(t);

  function period(text, today = new Date()) {
    const t = norm(text), y = today.getFullYear(), mo = today.getMonth(), d = today.getDate();
    const now = at(y, mo, d), dow = (now.getDay() + 6) % 7;                               // Monday = 0
    const day = (off, label) => { const x = new Date(+now + off * DAY); return { from: iso(x), to: iso(x), label, unit: "day" }; };
    const span = (n, label) => ({ from: iso(new Date(+now - (n - 1) * DAY)), to: iso(now), label, unit: "days" });
    let m;
    if ((m = /(\d{4}-\d{2}-\d{2})\s*(?:to|until|till|-|–|se|سے|الى)\s*(\d{4}-\d{2}-\d{2})/.exec(t))) return { from: m[1], to: m[2], label: `${m[1]} to ${m[2]}`, unit: "range" };
    if ((m = /(\d{1,2})[\/.](\d{1,2})[\/.](\d{4})\s*(?:to|until|till|-|–|se|سے|الى)\s*(\d{1,2})[\/.](\d{1,2})[\/.](\d{4})/.exec(t))) return { from: `${m[3]}-${pad(m[2])}-${pad(m[1])}`, to: `${m[6]}-${pad(m[5])}-${pad(m[4])}`, label: `${m[1]}/${m[2]}/${m[3]} to ${m[4]}/${m[5]}/${m[6]}`, unit: "range" };
    if (has(t, /\b(today|aaj)\b|(^| )(آج|اليوم)( |$)/)) return day(0, "today");
    if (has(t, /\byesterday\b|گزشتہ روز|(^| )(امس|البارحة)( |$)/)) return day(-1, "yesterday");
    if ((m = /(?:last|past|previous|pichle|پچھلے|اخر)\s+(\d{1,3})\s+(days?|weeks?|months?|din|haft[ae]|mahine|دن|ہفتے|مہینے|يوم|ايام|اسابيع|اشهر)/.exec(t))) {
      const n = +m[1], u = m[2];
      if (/^(month|mahine|مہینے|اشهر)/.test(u)) { const a = at(y, mo - n, 1); return { from: iso(a), to: iso(at(y, mo, 0)), label: `the last ${n} months`, unit: "months" }; }
      return span(/^(week|haft|ہفتے|اسابيع)/.test(u) ? n * 7 : n, `the last ${n} ${/^(week|haft|ہفتے|اسابيع)/.test(u) ? "weeks" : "days"}`);
    }
    if (has(t, /\b(this|current) week\b|\bis haft[ae]\b|اس ہفتے|هذا الاسبوع/)) return { from: iso(new Date(+now - dow * DAY)), to: iso(now), label: "this week", unit: "week" };
    if (has(t, /\b(last|previous) week\b|\bpichle haft[ae]\b|پچھلے ہفتے|الاسبوع الماضي/)) return { from: iso(new Date(+now - (dow + 7) * DAY)), to: iso(new Date(+now - (dow + 1) * DAY)), label: "last week", unit: "week" };
    if (has(t, /\b(this|current) month\b|\bis (mahine|maheene)\b|اس (مہینے|ماہ)|هذا الشهر|\bmonth to date\b/)) return { ...month(y, mo), label: "this month" };
    if (has(t, /\b(last|previous) month\b|\bpichle (mahine|maheene)\b|(پچھلے|گزشتہ) (مہینے|ماہ)|الشهر الماضي/)) return { ...month(y, mo - 1), label: "last month" };
    if ((m = /\bq([1-4])\b(?:\s*(\d{4}))?/.exec(t))) { const yy = +(m[2] || y), q = +m[1] - 1; return { from: iso(at(yy, q * 3, 1)), to: iso(at(yy, q * 3 + 3, 0)), label: `Q${q + 1} ${yy}`, unit: "quarter" }; }
    if (has(t, /\bthis quarter\b/)) { const q = Math.floor(mo / 3); return { from: iso(at(y, q * 3, 1)), to: iso(at(y, q * 3 + 3, 0)), label: "this quarter", unit: "quarter" }; }
    if (has(t, /\blast quarter\b/)) { const q = Math.floor(mo / 3) - 1; return { from: iso(at(y, q * 3, 1)), to: iso(at(y, q * 3 + 3, 0)), label: "last quarter", unit: "quarter" }; }
    if (has(t, /\b(this|current) year\b|\bis saal\b|اس سال|هذا العام|هذه السنة|\byear to date\b/)) return { from: iso(at(y, 0, 1)), to: iso(at(y, 11, 31)), label: "this year", unit: "year" };
    if (has(t, /\b(last|previous) year\b|\bpichle saal\b|پچھلے سال|العام الماضي|السنة الماضية/)) return { from: iso(at(y - 1, 0, 1)), to: iso(at(y - 1, 11, 31)), label: "last year", unit: "year" };
    monthRe.lastIndex = 0;
    if ((m = monthRe.exec(t))) {
      // "may" is also a normal word: only as a month after a preposition or with a year
      if (m[1] !== "may" || m[2] || /\b(in|of|for|during|and|with|vs|to|from) may\b/.test(t) || /^may\b(?! (i|we|you|be|not)\b)/.test(t)) {
        const i = monthIndex(m[1]); const yy = m[2] ? +m[2] : i > mo ? y - 1 : y;
        const dayBefore = /(\d{1,2})(?:st|nd|rd|th)?\s*$/.exec(t.slice(0, m.index + 1));
        if (!dayBefore) return month(yy, i);
      }
    }
    if ((m = /(?:^|\s)(20[1-3]\d)(?:\s|$)/.exec(t)) && !/\d\s*(aed|dirham)|\b(add|pay|paid|transfer|move|lent|spent|bought|received|deposit)\b/.test(t)) return { from: `${m[1]}-01-01`, to: `${m[1]}-12-31`, label: m[1], unit: "year" };
    if (has(t, /\b(all time|ever|overall|so far|in total|altogether)\b|اب تک|حتى الان/)) return { from: "", to: "", label: "all records", unit: "all" };
    return null;
  }
  function previous(p) {
    if (!p || !p.from) return null;
    const a = parseIso(p.from), b = parseIso(p.to);
    if (p.unit === "month") return month(a.getFullYear(), a.getMonth() - 1);
    if (p.unit === "year") return { from: iso(at(a.getFullYear() - 1, 0, 1)), to: iso(at(a.getFullYear() - 1, 11, 31)), label: String(a.getFullYear() - 1), unit: "year" };
    if (p.unit === "quarter") return { from: iso(at(a.getFullYear(), a.getMonth() - 3, 1)), to: iso(at(a.getFullYear(), a.getMonth(), 0)), label: "the quarter before", unit: "quarter" };
    const n = Math.round((b - a) / DAY) + 1;
    return { from: iso(new Date(+a - n * DAY)), to: iso(new Date(+a - DAY)), label: p.unit === "week" ? "the week before" : "the period before", unit: p.unit };
  }
  /** One day (for new records). Default: null. */
  function oneDay(text, today = new Date(), future = false) {
    const t = norm(text), y = today.getFullYear(), mo = today.getMonth(), d = today.getDate(); let m;
    if ((m = /(\d{4})-(\d{2})-(\d{2})/.exec(t))) return `${m[1]}-${m[2]}-${m[3]}`;
    if ((m = /(?:^|\s)(\d{1,2})[\/.](\d{1,2})(?:[\/.](\d{2,4}))?(?=\s|$)/.exec(t)) && +m[2] <= 12 && +m[1] <= 31) return iso(at(m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : y, +m[2] - 1, +m[1]));
    const mn = MONTHS.flat().sort((a, b) => b.length - a.length).join("|");
    if ((m = new RegExp(`(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${mn})\\.?(?:\\s*,?\\s*(\\d{4}))?`).exec(t)) || (m = new RegExp(`(${mn})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:\\s*,?\\s*(\\d{4}))?(?!\\d)`).exec(t))) {
      const dd = /^\d/.test(m[1]) ? +m[1] : +m[2], mm = monthIndex(/^\d/.test(m[1]) ? m[2] : m[1]);
      const got = at(m[3] ? +m[3] : y, mm, dd);
      return iso(future && !m[3] && got < at(y, mo, d) ? at(y + 1, mm, dd) : got);
    }
    if (/\bday after tomorrow\b|پرسوں|بعد غد/.test(t)) return iso(at(y, mo, d + 2));
    if (/\b(tomorrow|kal subah)\b|(^| )(کل|غدا)( |$)/.test(t)) return iso(at(y, mo, d + 1));
    if (/\byesterday\b|(^| )امس( |$)/.test(t)) return iso(at(y, mo, d - 1));
    if (/\b(today|now|aaj)\b|(^| )(آج|اليوم)( |$)/.test(t)) return iso(at(y, mo, d));
    if ((m = /\bin (\d{1,3}) (day|week|month)s?\b/.exec(t))) return iso(m[2] === "month" ? at(y, mo + +m[1], d) : at(y, mo, d + +m[1] * (m[2] === "week" ? 7 : 1)));
    const wd = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"].findIndex(w => new RegExp(`\\b${w}\\b`).test(t));
    if (wd >= 0) { let n = (wd - at(y, mo, d).getDay() + 7) % 7; if (!n) n = 7; if (/\blast\b/.test(t)) n -= 7; return iso(at(y, mo, d + n)); }
    return null;
  }
  function clock(text) {
    const t = norm(text); let m;
    if ((m = /(?:^|\s|at )(\d{1,2})(?::(\d{2}))?\s*(am|pm|a\.m\.|p\.m\.|صباحا|مساء|بجے)/.exec(t))) { let h = +m[1] % 12; if (/^(p|مساء)/.test(m[3])) h += 12; if (m[3] === "بجے") h = +m[1]; return `${pad(h)}:${m[2] || "00"}`; }
    if ((m = /\bat (\d{1,2}):(\d{2})\b/.exec(t)) || (m = /\b([01]?\d|2[0-3]):([0-5]\d)\b/.exec(t))) return `${pad(m[1])}:${m[2]}`;
    if (/\bmorning\b|\bsubah\b|صبح/.test(t)) return "09:00";
    if (/\bnoon\b|دوپہر/.test(t)) return "12:00";
    if (/\bafternoon\b/.test(t)) return "15:00";
    if (/\b(evening|tonight|shaam)\b|شام|المساء/.test(t)) return "18:00";
    return null;
  }

  // ---- understanding ------------------------------------------------------------------------------------------
  const R = {
    spend: /\b(spen[dt]|spending|expens\w*|expenditure|kharch\w*|cost me|costs?|paid for)\b|خرچ|اخراجات|مصروف|مصاريف|انفق|صرفت/,
    how: /\b(how much|total|sum|what (did|have|is|was|are|were)|kitn[aei]|show|tell me|summary|summari[sz]e)\b|کتن|کل|كم|اجمالي|مجموع|دکھا/,
    wallet: /\b(wallets?|balances?|bank accounts?|accounts? balance|cash in hand|how much money|kitne paise)\b|بیلنس|والٹ|رصيد|محفظ/,
    loan: /\b(loans?|lent|borrowed|owe[sd]?|debts?|udhaa?r|qarz|receivable from|pay me back|pay back)\b|قرض|ادھار|دين|ديون|مدين/,
    inst: /\b(instal?lments?|emis?|qist\w*|monthly payments?)\b|قسط|اقساط|تقسيط/,
    stock: /\b(stocks?|inventory|products?|items? left|units?|maal)\b|اسٹاک|سٹاک|مال|مخزون|بضاعة|منتج/,
    sales: /\b(sales?|sold|selling|sellers?|revenue|invoices?|bikri|farokht)\b|فروخت|سیل|مبيعات|بيع|فواتير/,
    cust: /\b(customers?|clients?|suppliers?|vendors?|gahak)\b|گاہک|سپلائر|عميل|عملاء|زبائن|مورد/,
    asset: /\b(assets?|depreciation|book value|equipment)\b|اثاث|اصول|استهلاك/,
    acct: /\b(profit|loss|net income|p&l|p and l|trial balance|balance sheet|ledger|journal|vat|tax|aging|ageing|cash ?flow|books|munafa|nuqsan)\b|منافع|نقصان|ربح|خسارة|ضريبة|ٹیکس/,
    ins: /\b(insurance|premium|polic(y|ies)|commission)\b|انشورنس|تامين/,
    note: /\bnotes?\b|نوٹ|ملاحظ/,
    remind: /\b(remind\w*|yaad dila\w*)\b|یاد دلا|یاددہانی|ذكرني|تذكير/
  };
  const SECTIONS = [["dashboard", /dashboard|ڈیش بورڈ|لوحة/], ["inventory2", /inventory 2|point of sale|\bpos\b/], ["expenses", /expenses?|wallets?|اخراجات|المصروفات/], ["goods", /inventory|stock|انوینٹری|المخزون/], ["loans", /loans?|قرض|القروض/], ["installments", /instal?lments?|قسط|الاقساط/], ["assets", /assets?|اثاث|الاصول/], ["accounting", /accounting|accounts department|اکاؤنٹنگ|المحاسبة/], ["audit", /audit/], ["insurance", /insurance|انشورنس|التامين/], ["notes", /notes?|نوٹ|الملاحظات/], ["bitcoin", /bitcoin/], ["triplem-ai", /triplem ai/], ["drive", /triplem drive|drive/], ["admin", /admin/], ["home", /home|ہوم|الرئيسية/]];
  // Words that describe the request itself, not a category or a name.
  const STOP = new Set(("a an the my our your all any each every of for in on at to from with by and or is are was were be been do did does have has had how much many what which who whom whose where when why show me tell give list find get see check display please jarvis hey ok okay can could would will you i we us it its this that these those last next past previous current week month year day days weeks months today yesterday tomorrow total sum amount amounts money spent spend spending expense expenses expenditure cost costs summary summarise summarize overview report reports about only just also now so far until during between than more most highest lowest largest biggest top recent latest single entries entry records record transactions transaction category categories compare compared versus vs same there left still really exactly quick quickly detailed full prepare make open overdue upcoming due outstanding loan loans installment installments instalment instalments " +
    "kitna kitne kitni kharcha kharch kharche hua hue hui ka ke ki ko ne se mein me par is us mahine maheene haftay dikhao batao mera mere meri aaj hai hain kya " + "aed sar pkr usd eur inr dirham dirhams rupees three four five ten twenty " +
    "customer customers client clients supplier suppliers vendor vendors balance balances wallet " +
    "اس یہ وہ کا کی کے کو نے سے میں پر ہے ہیں تھا تھی کیا کون کتنا کتنی کتنے کل مجھے میرا میری میرے ہمارا دکھاؤ دکھاو دکھائیں بتاؤ بتاو بتائیں مہینے ماہ ہفتے سال آج اج خرچ خرچہ اخراجات بیلنس والٹ اور صرف مہینہ سب " +
    "كم ما من في على الى هذا هذه هل لي لدي عندي كل اعرض اظهر اخبرني مصروفات مصروفاتي المصروفات مصاريف الشهر الاسبوع السنة العام اليوم رصيد رصيدي محفظة المحفظة محافظ اجمالي مجموع انفقت صرفت فقط عن الماضي").split(" "));
  function subject(t) {
    // words after on / for / under / about; otherwise words that are left when the usual ones are removed
    const m = /(?:\bon|\bfor|\bunder|\babout|\bcalled|\bnamed|\bonly|\bjust|\bwith|\bfrom|\bof)\s+(?:my |the |me |only |just )*([a-z\u0600-\u06FF][a-z\u0600-\u06FF0-9&'\- ]{1,50})/g;
    let hit, best = "";
    while ((hit = m.exec(t))) { const w = tidy(hit[1]); if (w) best = w; m.lastIndex = hit.index + 3; }
    return best || tidy(t);
  }
  function tidy(s) {
    monthRe.lastIndex = 0;
    return String(s).replace(/'s\b/g, "").replace(monthRe, " ").replace(/\b(last|past|previous|this|current)\s+\d*\s*(days?|weeks?|months?|years?|quarter)\b/g, " ").replace(/(^|\s)[+-]?\d[\d,.\/\-]*(?=\s|$)/g, " ").split(/[^a-z\u0600-\u06FF0-9&'\-]+/).filter(w => w.length > 1 && !STOP.has(w)).slice(0, 5).join(" ").trim();
  }

  /**
   * @returns {{intent:string, args:object, period?:object, confidence:number, ...}|null}
   * ctx.last = the previous request (same shape), ctx.skills = [{id,name,triggers}], ctx.main = Main Admin.
   */
  function understand(text, ctx = {}) {
    const today = ctx.today || new Date(), raw = String(text || "").trim(), t0 = norm(raw).replace(/^(hey |ok |okay |hi |hello )?(triple ?m'?s? |triplem'?s? )?(jarvis|jarwis|جاروس|جارفس|جاروِس)[,: ]*/i, "").trim();
    const t = t0 || norm(raw), lang = language(raw), p = period(t, today), last = ctx.last || null, amts = amounts(t);
    const hit = (intent, args = {}, extra = {}) => ({ intent, args, period: extra.period === undefined ? p : extra.period, lang, confidence: extra.confidence || 0.9, text: raw, ...extra });
    if (!t0 || /^(jarvis|hey|yes|yeah|ok|okay)$/.test(t0)) return hit("greet");
    if (/^(cancel|never ?mind|no|منسوخ|الغاء)$/.test(t)) return hit("stop");

    // 1. skills the Main Admin defined come first
    for (const s of ctx.skills || []) if ([s.name, ...(s.triggers || [])].some(x => { const k = norm(x); return k.length > 3 && (t === k || t.includes(k)); })) return hit("skill", {}, { skill: s, confidence: 1 });

    // 2. small talk and control
    if (/^(stop|quiet|silence|enough|be quiet|shut up|bas|ruko|chup|خاموش|بس|رکو|توقف|اسكت)\b/.test(t) && t.split(" ").length < 4) return hit("stop");
    if (/^(hi|hello|hey|salam|assalam\w*( o)?( alaikum)?|good (morning|afternoon|evening)|السلام عليكم|السلام علیکم|مرحبا|سلام)( .{0,12})?$/.test(t)) return hit("greet");
    if (/^(thanks?|thank you|shukriya|شکریہ|شكرا)\b/.test(t) && t.length < 40) return hit("thanks");
    if (/\bhow (are|is) (things|everything|it going|we doing|my business)\b|\b(daily|morning) (brief|summary)\b|\bbrief me\b|\bquick overview\b|کیا حال|كيف الامور/.test(t)) return hit("brief");
    if (/^(help|madad|مدد|مساعدة)$|what can you (do|help)|what are you able|your (abilities|features|capabilities)|kya kar sakt/.test(t)) return hit("help");
    if (/\bwho are you\b|\bwhat is your name\b|تم کون|من انت/.test(t)) return hit("who");

    // 3. memory and training
    let m;
    if ((m = /^(?:please )?(?:remember|note) (?:that |this:? )?(.{4,})$/i.exec(raw.replace(/^(hey |ok )?(triplem'?s? )?jarvis[,: ]*/i, "").trim())) && !R.remind.test(t)) return hit("remember", { body: m[1].replace(/[.]+$/, "") }, { confidence: 1 });
    if (/^(forget|delete) (that|this|what|everything|my memory|all memor)/.test(t)) return hit("forget", { all: /everything|all/.test(t), query: tidy(t.replace(/^(forget|delete)/, "")) });
    if (/what do you (remember|know) about me|show (my )?memor/.test(t)) return hit("memories");
    if (ctx.main && (/\b(your|the) (previous|last) answer (was|is) (wrong|incorrect|not correct)\b/.test(t) || /^(that'?s|that is|this is) (wrong|incorrect|not (right|correct))[,.: ]/.test(t))) return hit("teach", { kind: "correction", body: raw });
    if (ctx.main && (/\b(whenever|when|every time|each time) i (ask|say|request|want)\b.{8,}/.test(t) || /^(learn|teach|train|new rule|from now on|always|never)\b.{8,}/.test(t) || /\bthis is how .{4,60} (works|is done)\b/.test(t))) return hit("teach", { kind: /\bthis is how|process|workflow|steps?\b/.test(t) ? "workflow" : /\bnever|always|rule\b/.test(t) ? "rule" : "instruction", body: raw });

    // two periods in one sentence: "compare October with September"
    if (/\b(compare|versus|vs\.?|against|difference between)\b|قارن|موازنہ/.test(t)) {
      const cut = t.split(/\s(?:with|and|to|vs\.?|versus|against|مع|اور|سے)\s/), ps = cut.map(x => period(x, today)).filter(Boolean);
      if (ps.length > 1 && ps[0].from !== ps[1].from) { const first = understand(t.replace(/\b(compare|versus|vs\.?|against|difference between)\b/g, " ").trim(), { ...ctx, last: null }), base = first && first.period !== undefined && ["spending", "sales", "money_review", "accounting", "list_expenses"].includes(first.intent) ? first : { intent: last && ["sales", "money_review", "accounting"].includes(last.intent) ? last.intent : "spending", args: last ? { ...last.args } : { category: "" } }; const [a, b] = ps[0].from > ps[1].from ? [ps[0], ps[1]] : [ps[1], ps[0]]; return { ...base, intent: base.intent === "list_expenses" ? "spending" : base.intent, period: a, compare: b, lang, text: raw, confidence: 0.9 }; }
    }

    // 4. follow-ups to the last request
    if (last && !/^(how|can|where|why|explain) /.test(t) && t.split(" ").length <= 14) {
      const compare = /\b(compare|compared|versus|vs\.?|against|difference|than)\b|موازنہ|مقابل|قارن/.test(t);
      if (compare && last.period && ["spending", "list_expenses", "largest", "money_review", "sales", "top_category", "accounting", "change"].includes(last.intent) && !R.loan.test(t) && !R.inst.test(t)) {
        const other = p || previous(last.period);
        if (other) return { ...last, intent: ["top_category", "list_expenses", "largest", "change"].includes(last.intent) ? "spending" : last.intent, compare: other, lang, text: raw, confidence: 0.95 };
      }
      if (/\bwhich\b.{0,30}\b(increased|grew|went up|rose|changed|decreased|dropped)\b|\b(increased|decreased) (the )?most\b|کس میں سب سے زیادہ اضافہ/.test(t) && last.period && (last.compare || previous(last.period))) return { ...last, intent: "change", compare: last.compare || previous(last.period), lang, text: raw, confidence: 0.95 };
      if (/^(wait|no|and|only|just|what about|how about|now|then|ok|okay|same|aur|اور|و|فقط|صرف|ماذا عن)\b/.test(t) || (p && !tidy(t) && t.split(" ").length <= 6)) {
        const s = tidy(t.replace(/^(wait|no|and|only|just|what about|how about|now|then|ok|okay|same)[, ]*/g, ""));
        const next = { ...last, args: { ...last.args }, lang, text: raw, confidence: 0.85, compare: null };
        const money = ["spending", "top_category", "largest", "list_expenses", "change", "unusual"].includes(last.intent);
        const own = { loans: "loan", installments: "inst", sales: "sales", accounting: "acct", assets: "asset", find_stock: "stock", customer: "cust", wallets: "wallet" }[last.intent];
        const switched = Object.keys(R).some(k => k !== "how" && k !== own && !(k === "spend" && money) && R[k].test(t)) || /\bcategor(y|ies)\b/.test(t);
        if (!switched && (p || s)) {
          if (p) next.period = p;
          if (s) { if (["spending", "top_category", "largest", "list_expenses", "change"].includes(last.intent)) { next.args.category = s; if (last.intent !== "list_expenses" && last.intent !== "largest") next.intent = "spending"; if (last.intent === "list_expenses") next.args.query = s; } else if ("person" in last.args || last.intent === "loans" || last.intent === "installments") next.args.person = s; else next.args.query = s; }
          return next;
        }
      }
      if (/^(export|download|save) (it|this|that)|\b(as|in|to) (csv|excel|pdf)\b/.test(t)) return hit("export", { format: /pdf/.test(t) ? "pdf" : "csv" });
      if (/^(details?|more details?|show (me )?(the )?details|explain (it|that|this)|why|تفصیل|تفاصيل)$/.test(t)) return hit("details", {}, { confidence: 0.7 });
    }

    if (/\bwhat (does|do|did) (the|my|this|that) (document|file|pdf|contract|upload\w*|agreement|invoice file)\b/.test(t)) return hit("document", { query: raw });

    // 5. explanations go to the knowledge base (before words like "installment" are taken as a data question)
    const explain = /^(how (does|do|is|are|can|should) (?!.*\b(much|many)\b)|how to|explain|what (is|are|does) (a |an |the )?[a-z ]{3,40}(mean|work|calculated|counted)|what does|what counts|why (is|does|are|do|was)|where (can|do|is) (i|the)|can i|is it possible|guide me|teach me how|difference between|kaise|kese|کیسے|کیوں|كيف|لماذا|ما معنى)/.test(t) || /\bhow (does|do|is|are) .{3,60} (work|works|calculated|decided|counted)\b|\bexplain (how|the)\b/.test(t);
    if (explain && !(p && R.how.test(t) && amts.length)) return hit("explain", { query: raw });

    // 6. changes
    const verbAdd = /\b(add|record|enter|save|create|log|put|new|make|likho|darj|dalo|daalo|daal)\b|شامل کر|درج کر|لکھو|اضف|سجل|انشئ/.test(t);
    if (R.remind.test(t) && !/\b(show|list|what|which|my) .{0,12}reminders?\b/.test(t)) return hit("act", { tool: "add_reminder", message: raw.replace(/^(hey |ok )?(triplem'?s? )?jarvis[,: ]*/i, "").replace(/^(please )?(remind me|set a reminder|create a reminder|add a reminder|make a reminder)( to| about| that| for)?/i, "").replace(/\s*\b(on |by )?(today|tomorrow|day after tomorrow|next (week|month|monday|tuesday|wednesday|thursday|friday|saturday|sunday))\b/ig, "").replace(/\s*\b(on )\d{1,2}(st|nd|rd|th)?( of)? [a-z]+( \d{4})?\b/ig, "").replace(/\s*\bat \d{1,2}(:\d{2})?\s*(am|pm)?\b/ig, "").replace(/^\s*to\s+/i, "").replace(/[.\s]+$/, "").trim(), day: oneDay(t, today, true), clock: clock(t) });
    if (/\b(transfer|move)\b.{0,40}\b(from|to)\b|منتقل|حول /.test(t) && amts.length) { const f = /\bfrom ([a-z\u0600-\u06FF0-9 &'\-]+?)(?= to |$)/.exec(t), g = /\bto ([a-z\u0600-\u06FF0-9 &'\-]+?)(?= from | on |$)/.exec(t); return hit("act", { tool: "transfer_money", amount: amts[0].value, from_wallet: f ? wn(f[1]) : "", to_wallet: g ? wn(g[1]) : "", day: oneDay(t, today) }); }
    if (/^(delete|remove|حذف|احذف|مٹا)/.test(t) && (R.spend.test(t) || /\b(it|that|this|last|exp-)/.test(t))) return hit("act", { tool: "delete_expense", query: tidy(t.replace(/^(delete|remove)/, "")), ref: (/exp-[0-9a-f]{6,10}/.exec(t) || [""])[0], amount: amts[0]?.value });
    if (/^(restore|undelete|bring back)/.test(t) && !/backup/.test(t)) return hit("act", { tool: "restore_expense", query: tidy(t.replace(/^(restore|undelete|bring back)/, "")) });
    if (/^(change|edit|correct|update|fix)\b/.test(t) && amts.length && !R.loan.test(t) && !R.stock.test(t)) { const to = /\bto\b(.*)$/.exec(t); const v = to ? amounts(to[1]) : amts; return hit("act", { tool: "edit_expense", query: tidy(t.replace(/^(change|edit|correct|update|fix)/, "").replace(/\bto\b.*$/, "")), amount: v.length ? v[v.length - 1].value : undefined, day: to ? oneDay(to[1], today) : null }); }
    if (/\b(adjust|add|remove|increase|reduce|decrease)\b.{0,40}\bstock\b|\bstock\b.{0,20}\b(adjust|correct)/.test(t) && amts.length) { const neg = /\b(remove|reduce|decrease|less|damaged|lost)\b/.test(t); return hit("act", { tool: "stock_adjust", quantity: neg ? -amts[0].value : amts[0].value, query: tidy(t.replace(/\b(?:because|reason:?|due to)\b.*$/, "").replace(/(^|\s)[+-]?\d+(\.\d+)?(?=\s)/, " ").replace(/\b(adjust|add|remove|increase|reduce|decrease|stock|units?|pieces?|pcs|because|reason)\b/g, " ")), reason: (/\b(?:because|reason:?|due to)\b\s*(.+)$/.exec(t) || ["", ""])[1] }); }
    if (/\b(paid|pay|received|got|repaid|returned|payment)\b/.test(t) && !/\bplan\b/.test(t) && R.inst.test(t) && amts.length) return hit("act", { tool: "installment_payment", amount: amts[0].value, person: person(t), day: oneDay(t, today), wallet: walletAfter(t, person(t)) });
    if (/\b(paid (me )?back|repaid|received back|returned|repayment)\b/.test(t) && amts.length) return hit("act", { tool: "loan_repayment", amount: amts[0].value, person: person(t), direction: /\b(paid me|repaid me|received|gave me back|returned (it )?to me|paid back to me)\b/.test(t) ? "given" : /\bi (paid|repaid|returned)\b/.test(t) ? "taken" : "", day: oneDay(t, today), wallet: walletAfter(t, person(t)) });
    if ((/\bi (lent|gave|borrowed|took)\b/.test(t) || verbAdd && R.loan.test(t)) && amts.length) return hit("act", { tool: "add_loan", amount: amts[0].value, currency: amts[0].currency || currencyOf(t), person: person(t), direction: /\b(lent|gave|given|lend)\b/.test(t) ? "given" : /\b(borrowed|took|taken|from)\b/.test(t) ? "taken" : "", day: oneDay(t, today), wallet: walletAfter(t, person(t)) });
    if (verbAdd && R.inst.test(t) && amts.length) { const c = /(\d{1,3})\s*(?:monthly\s*)?(?:instal?lments?|months?)/.exec(t); return hit("act", { tool: "add_installment_plan", amount: (amts.find(a => !c || a.value !== +c[1]) || amts[0]).value, currency: amts[0].currency || currencyOf(t), installment_count: c ? +c[1] : undefined, name: person(t) || tidy(t.replace(/\b(add|new|create|plan|monthly)\b/g, " ")), day: oneDay(t, today) }); }
    if ((verbAdd || /^note(:| that| down| this)/.test(t0.replace(/\s+/g, " ")) || /^(please )?note[:,]/i.test(raw.replace(/^(hey |ok )?(triplem'?s? )?jarvis[,: ]*/i, ""))) && R.note.test(t) && !R.how.test(t)) return hit("act", { tool: "add_note", content: raw.replace(/^(hey |ok )?(triplem'?s? )?jarvis[,: ]*/i, "").replace(/^(please )?(add|create|make|save|write|new|take)?( me)?( a| an)?( new)? ?note( that| saying| about| to| down)?:?/i, "").trim() });
    if (verbAdd && R.asset.test(t) && amts.length) return hit("act", { tool: "add_asset", name: tidy(t.replace(/\b(add|new|asset|worth|bought|price|value)\b/g, " ")), amount: amts[0].value, currency: amts[0].currency || currencyOf(t), day: oneDay(t, today) });
    if (amts.length && (/\b(add|put|deposit|received|receive|got)\b.{0,40}\b(money|to|into|in|income|salary|deposit)\b/.test(t) && !R.spend.test(t) && !/\bfor\b/.test(t) || /\b(top ?up|add money|deposit)\b|پیسے جمع|رقم جمع|ايداع/.test(t))) return hit("act", { tool: "add_money", amount: amts[0].value, currency: amts[0].currency, wallet: walletAfter(t), day: oneDay(t, today) });
    if (amts.length && (verbAdd && R.spend.test(t) || /^(i |maine |main ne )?(spent|paid|bought|purchased)\b/.test(t) || /\b(expense|kharcha)\b.{0,20}\d/.test(t) && !R.how.test(t))) {
      const u = /\b(?:under|category|as)\s+([a-z\u0600-\u06FF &\-]{3,40}?)(?=\s+(?:from|using|with|on|today|yesterday|for|by|in)\b|$)/.exec(t), f = /\b(?:for|on)\s+(?!the \d|\d)([a-z\u0600-\u06FF0-9 &'\-]{2,60}?)(?=\s+(?:from|under|using|with|today|yesterday|by|on|category|in the)\b|$)/.exec(t);
      return hit("act", { tool: "add_expense", amount: amts[0].value, currency: amts[0].currency, expense_type: u ? title(u[1]) : "", item_name: f && !oneDay(f[1], today) ? title(f[1]) : u ? title(u[1]) : title(tidy(t.replace(/\b(?:from|using|with|via)\b.*$/, "").replace(/\b(add|record|enter|save|create|log|new|paid|bought|purchased|spent|from|using|wallet|card|bank)\b/g, " "))), wallet: walletAfter(t), day: oneDay(t, today) });
    }

    // 7. opening sections, exports, documents, web
    if (/^(open|go to|take me to|navigate|show me the .* (section|page|screen)|kholo|کھولو|افتح)/.test(t) || /\b(section|page|screen)$/.test(t) && /^(open|show|go)/.test(t)) { const s = SECTIONS.find(([, re]) => re.test(t)); if (s) return hit("open", { section: s[0] }); }
    if (/\b(export|download)\b.{0,40}\b(csv|excel|pdf|report|table|file)\b/.test(t) && !/^how/.test(t)) return hit("export", { format: /pdf/.test(t) ? "pdf" : "csv" });
    if (/\b(search|look up|check|research) (on |in )?(the )?(web|internet|online|wikipedia)\b|\bsearch online\b/.test(t)) return hit("web", { query: raw.replace(/^.*?\b(web|internet|online|wikipedia)\b\s*(for|about)?\s*/i, "").trim() || raw });
    if (/\b(summari[sz]e|analy[sz]e|read|compare)\b.{0,30}\b(document|file|pdf|contract|upload)/.test(t) || /\bin (the|my) (document|file|pdf|contract)\b/.test(t)) return hit("document", { query: raw });

    // 8. questions about data
    if (/\b(backup|restore)\b|بیک اپ|نسخة احتياطية/.test(t)) return hit("explain", { query: raw });
    if (/\b(accounts?|users?|trials?)\b.{0,30}\b(registered|do we have|on trial|ending|signed up|total)\b|\bhow many (users|accounts|trials)\b/.test(t)) return hit("admin");
    if (/\b(my (plan|subscription|trial|account status|access|permissions))\b|\bwhen does my .{0,20}(end|expire)/.test(t)) return hit("account");
    if (/\bunread\b|\bnotifications?\b|اطلاعات|الاشعارات/.test(t)) return hit("notifications");
    if (/\breminders?\b/.test(t)) return hit("reminders");
    if (R.ins.test(t)) return hit(/\b(owe|balance|outstanding|due)\b/.test(t) ? "insurance_balances" : "insurance", { query: "" });
    if (/\b(financial (position|review|summary|situation|status|overview)|monthly (financial )?review|money (in|out)|cash ?flow|income and expenses?|how (am|are) (i|we) doing|net worth|overall position|summari[sz]e my finances?)\b|مالی|الوضع المالي/.test(t) && !/accounting|books/.test(t)) return hit("money_review", {}, { period: p || month(today.getFullYear(), today.getMonth()) });
    if (R.inst.test(t)) return hit("installments", { status: /\b(over ?due|late|missed|due now)\b|بقایا|متاخر|زائد المیعاد/.test(t) ? "overdue" : /\b(upcoming|next|coming|due)\b|اگلی|القادم/.test(t) ? "upcoming" : /\b(closed|finished|completed)\b/.test(t) ? "closed" : /\ball\b/.test(t) && !/\b(outstanding|open|active|unpaid)\b/.test(t) ? "all" : "active", person: person(t), days: +((/next (\d{1,3}) days/.exec(t) || [])[1] || 30) });
    if (R.loan.test(t)) {
      const given = /\b(owes? me|pay me|gave|given|lent|receivable|who owes|people owe|mera qarz)\b|میرا|مجھے دین|مدين لي|يدين لي|لي عند/.test(t), taken = /\b(i owe|we owe|do i owe|have to pay|need to pay|taken|borrowed|payable)\b|مجھ پر|علي /.test(t);
      return hit("loans", { direction: given && !taken ? "given" : taken && !given ? "taken" : "all", status: /\bclosed|settled\b/.test(t) ? "closed" : /\ball loans\b/.test(t) ? "all" : "active", person: person(t) });
    }
    if (/\b(low|out of|minimum|reorder|running out|finished|khatam|kam)\b.{0,24}\b(stock|inventory|items?|products?|maal)\b|\bstock\b.{0,16}\b(low|finished)\b|کم اسٹاک|کم سٹاک|مخزون منخفض|نفد/.test(t)) return hit("low_stock");
    if (R.cust.test(t)) {
      const kind = /\b(supplier|vendor)s?\b|سپلائر|مورد/.test(t) ? "supplier" : "customer", who = person(t) || tidy(t.replace(/\b(customers?|clients?|suppliers?|vendors?|this|balance|statement|transactions?|details?|history|sales?)\b/g, " "));
      if (/\b(by|per) customer\b|\b(best|top) customers?\b/.test(t)) return hit("sales", { kind: "sales_by_customer" }, { period: p || month(today.getFullYear(), today.getMonth()) });
      if (/\b(owe|owing|outstanding|due|balance)\b/.test(t) && !who) return hit("customers", { kind, owing: true });
      if (!who && /\b(this|that) (customer|client|supplier|vendor)\b/.test(t)) return hit("customer", { kind, name: last?.args?.name || "" });
      return who && who.split(" ").length <= 4 ? hit("customer", { kind, name: who }) : hit("customers", { kind });
    }
    if (R.sales.test(t) && !R.asset.test(t)) {
      const kind = /\bby (product|item)\b|\b(best|top)[ -]?(selling|sellers?|products?)\b|sold (the )?most/.test(t) ? "sales_by_product" : /\bby category\b/.test(t) ? "sales_by_category" : /\bby (staff|cashier|user)\b/.test(t) ? "sales_by_staff" : "sales_summary";
      if (/\b(last|latest|recent)\b.{0,16}\b(sales|invoices?)\b/.test(t) && !p) return hit("search_sales", { query: "", limit: count(t, 5) });
      return hit("sales", { kind }, { period: p || month(today.getFullYear(), today.getMonth()) });
    }
    if (/\b(purchases?|bought)\b.{0,30}\b(suppliers?|stock|goods)\b|\bpurchases\b/.test(t) && !R.spend.test(t)) return hit("purchases", { query: "" });
    if (R.stock.test(t)) { const s = tidy(t.replace(/\b(stocks?|inventory|products?|items?|units?|price|value|worth|overall|qty|quantity|available|availability)\b/g, " ")); return s && !/\b(value|worth|overview|summary)\b/.test(t) ? hit("find_stock", { query: s }) : /\b(value|worth|overview|summary|position)\b/.test(t) || !s ? hit("stock") : hit("find_stock", { query: s }); }
    if (R.acct.test(t)) {
      const kind = /trial balance/.test(t) ? "trial_balance" : /balance sheet/.test(t) ? "balance_sheet" : /\bvat\b|\btax\b|ضريبة|ٹیکس/.test(t) ? "vat_summary" : /payable/.test(t) ? "ap_aging" : /ag(e)?ing|receivable/.test(t) ? "ar_aging" : /cash ?flow/.test(t) ? "cash_flow" : "profit_loss";
      return hit("accounting", { kind }, { period: p || month(today.getFullYear(), today.getMonth()) });
    }
    if (R.asset.test(t)) return hit("assets", { query: "" });
    if (/\b(which|what|top)\b.{0,24}\bcategor(y|ies)\b|\bmost (money|expensive) (on|category)\b|\bwhere (does|did|is) my money\b|سب سے زیادہ خرچ|اكثر فئة/.test(t)) return hit("top_category", { category: "" }, { period: p || month(today.getFullYear(), today.getMonth()) });
    if (/\b(unusual|strange|abnormal|suspicious|anomal\w+)\b|غیر معمولی|غير عادي/.test(t)) return hit("unusual", {}, { period: p || month(today.getFullYear(), today.getMonth()) });
    if (/\b(largest|biggest|highest|most expensive|top \d+)\b.{0,30}\b(expens|purchase|payment|spend|transaction)/.test(t)) return hit("largest", { limit: count(t, 5), category: "" });
    if (/\b(deleted|recycle bin|archived)\b/.test(t)) return hit("deleted", { query: "" });
    if (/\b(last|latest|recent)\b.{0,16}\b(expenses?|transactions?|payments?|entries)\b|\b(list|show)( me)?( all)?( my)? (expenses|transactions)\b/.test(t)) {
      if (!p || /\b(last|latest|recent) (\d+|five|ten|three|twenty|few)?\s*(expenses?|transactions?|payments?|entries)\b/.test(t) || tidy(t)) return hit("list_expenses", { query: tidy(t), category: "", limit: count(t, 10) });
      return hit("spending", { category: "" });                        // "show my expenses for November": total with the categories
    }
    if (R.wallet.test(t) && !R.spend.test(t)) return hit("wallets", { name: tidy(t.replace(/\b(wallets?|balances?|accounts?|bank|hand|paise)\b/g, " ")) });
    if (R.spend.test(t)) { const c = subject(t.replace(/\b(spen[dt]|spending|expens\w*|kharch\w*)\b/g, " ")); return hit("spending", { category: c }, { period: p || month(today.getFullYear(), today.getMonth()), confidence: c && c.split(" ").length > 3 ? 0.55 : 0.9 }); }
    if ((m = /\b(?:transactions?|statement|history|account|balance|record)s? (?:of|for|with|from) (.{2,60})$/.exec(t)) && tidy(m[1])) return hit("customer", { kind: "customer", name: tidy(m[1]) });
    if (R.note.test(t)) return hit("notes", { query: tidy(t.replace(/\bnotes?\b/g, " ")) });
    if ((m = /^(?:find|search|search for|look for|who is|تلاش|ابحث عن)\s+(.{2,80})$/.exec(t))) return hit("find", { query: m[1] });
    return null;
  }
  const count = (t, d) => { const m = /\b(?:last|latest|recent|top|show|list)\s+(\d{1,2})\b/.exec(t) || /\b(five|ten|three|twenty)\b/.exec(t); return m ? Math.min(50, WORDS[m[1]] || +m[1]) : d; };
  const wn = s => String(s || "").replace(/\b(my|the|wallet|account|today|yesterday|tomorrow)\b/g, " ").replace(/\s+/g, " ").trim();
  const title = s => String(s || "").trim().replace(/\s+/g, " ").replace(/^./, c => c.toUpperCase());
  function walletAfter(t, not = "") { const m = /\b(?:from|using|with|into|in|to|via)\s+(?:my |the )?([a-z\u0600-\u06FF0-9 &'\-]{2,40}?)(?=\s+(?:for|on|today|yesterday|under|as|by|because)\b|$)/g; let h, best = ""; while ((h = m.exec(t))) { const w = wn(h[1]); if (!/^\d/.test(h[1]) && !monthIndexIn(h[1]) && w && (!not || !w.includes(not)) && !/^(me|my|stock|instal\w*)$/.test(w)) best = w; m.lastIndex = h.index + 3; } return best; }
  const monthIndexIn = s => { monthRe.lastIndex = 0; return monthRe.test(" " + s); };
  function person(t) {
    const m = /\b(?:to|from|by|with|for|of|does|is|has|owe|customer|client|supplier|lent|gave)\s+(?!me\b|my\b|the\b|a\b|an\b|i\b|we\b|customer\b|client\b|supplier\b|this\b|last\b|next\b|all\b|each\b|\d)([a-z\u0600-\u06FF][a-z\u0600-\u06FF.'\-]*(?: [a-z\u0600-\u06FF][a-z\u0600-\u06FF.'\-]*){0,2})/g;
    let h; while ((h = m.exec(t))) { const w = tidy(h[1].replace(/\b(owe|owes|paid|back|today|yesterday|overdue|loan|loans|installments?|wallet|pay|repaid|returned|received)\b.*$/, "")); if (w) return w; m.lastIndex = h.index + 3; }
    const n = /^([a-z\u0600-\u06FF]+(?: [a-z\u0600-\u06FF]+)?) (?:paid|owes|repaid|returned|gave)\b/.exec(t); return n && !STOP.has(n[1]) ? tidy(n[1]) : "";
  }

  // ---- money and dates for people --------------------------------------------------------------------------------------
  function num(v) { const n = Number(v); return Number.isFinite(n) ? n : 0; }
  function amt(v, d) { const n = num(v), a = Math.abs(n), dec = d != null ? d : a % 1 < 1e-9 ? 0 : 2; return n.toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec }); }
  const money = (v, c) => `${c || ""} ${amt(v)}`.trim();
  function dateText(s, fmt = "dd mmm yyyy") { const d = parseIso(s); if (!d) return String(s || ""); const D = pad(d.getDate()), M = pad(d.getMonth() + 1), Y = d.getFullYear(); return fmt === "dd/mm/yyyy" ? `${D}/${M}/${Y}` : fmt === "yyyy-mm-dd" ? `${Y}-${M}-${D}` : fmt === "mm/dd/yyyy" ? `${M}/${D}/${Y}` : `${d.getDate()} ${MONTH_NAMES[d.getMonth()].slice(0, 3)} ${Y}`; }
  const join = (list, and = "and") => list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} ${and} ${list[list.length - 1]}`;
  const pick = (list, seed) => list[Math.abs(seed) % list.length];

  const LABEL = { ur: { "this month": "اس مہینے", "last month": "پچھلے مہینے", today: "آج", yesterday: "گزشتہ روز", "this week": "اس ہفتے", "last week": "پچھلے ہفتے", "this year": "اس سال", "last year": "پچھلے سال" }, ar: { "this month": "هذا الشهر", "last month": "الشهر الماضي", today: "اليوم", yesterday: "أمس", "this week": "هذا الأسبوع", "last week": "الأسبوع الماضي", "this year": "هذه السنة", "last year": "السنة الماضية" } };
  function when(p, lang) {
    if (!p) return ""; if (LABEL[lang]?.[p.label]) return LABEL[lang][p.label];
    if (lang !== "en" && p.unit === "month") { const d = parseIso(p.from), n = MONTHS[d.getMonth()]; return lang === "ur" ? `${n.find(x => /[ئیںےگچپکٹڈ]/.test(x) || /[\u0600-\u06FF]/.test(x))} ${d.getFullYear()} میں` : `في ${n[n.length - 1]} ${d.getFullYear()}`; }
    return p.unit === "month" && !/^(this|last)/.test(p.label) ? `in ${p.label}` : p.unit === "all" ? "in all records" : p.unit === "range" ? `from ${p.label}` : /^(this|last|today|yesterday)/.test(p.label) ? p.label : `in ${p.label}`;
  }

  /**
   * Natural answer for a verified tool result.
   * @returns {{text:string, say?:string, table?:{columns:string[],rows:any[][]}, chips?:string[], records?:object[]}}
   */
  function compose(req, data, o = {}) {
    const L = o.lang === "ur" || o.lang === "ar" ? o.lang : "en", fmt = o.dateFormat, seed = o.seed || 0, w = when(req.period, L), dt = s => dateText(s, fmt);
    const none = { en: `I found no matching records${w ? " " + w : ""}.`, ur: "مجھے کوئی ریکارڈ نہیں ملا۔", ar: "لم أجد أي سجلات مطابقة." }[L];
    const say = (en, ur, ar) => ({ en, ur: ur || en, ar: ar || en }[L]);
    switch (req.intent) {
      case "spending": case "change": case "top_category": {
        const cur = data.main, old = data.compare, cat = req.args.category;
        if (!cur?.totals?.length && !old?.totals?.length) return { text: cat ? say(`I found no spending on ${cat}${w ? " " + w : ""}.`, `${w} "${cat}" پر کوئی خرچ نہیں ملا۔`, `لم أجد مصروفات على ${cat} ${w}.`) : say(`There is no spending recorded${w ? " " + w : ""}.`, `${w} کوئی خرچ درج نہیں۔`, `لا توجد مصروفات مسجلة ${w}.`), chips: ["Show my last 10 expenses", "Show my wallet balances"] };
        const total = join((cur?.totals || []).map(x => money(x.total, x.currency)), say("and", "اور", "و")) || money(0, old?.totals?.[0]?.currency);
        const table = { columns: ["Category", "Currency", "Amount", "Records"], rows: (cur?.categories || []).map(c => [c.category, c.currency, num(c.total), c.count]) };
        if (old) {
          const parts = (cur?.totals?.length ? cur.totals : old.totals).map(x => { const c = num(cur.totals.find(z => z.currency === x.currency)?.total), b = num(old.totals.find(z => z.currency === x.currency)?.total), d = c - b; return { currency: x.currency, c, b, d, pct: b ? Math.round(d / b * 1000) / 10 : null }; });
          const ch = []; const all = new Map(); [...(cur.categories || []).map(c => [c, 1]), ...(old.categories || []).map(c => [c, 0])].forEach(([c, now]) => { const k = `${c.category}|${c.currency}`; const e = all.get(k) || { category: c.category, currency: c.currency, now: 0, before: 0 }; e[now ? "now" : "before"] = num(c.total); all.set(k, e); });
          all.forEach(e => ch.push({ ...e, diff: e.now - e.before })); ch.sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
          const t2 = { columns: ["Category", "Currency", title(req.period.label), title(req.compare.label), "Change"], rows: ch.map(e => [e.category, e.currency, e.now, e.before, e.diff]) };
          const w2 = when(req.compare, L);
          if (req.intent === "change") { const down = /decreas|drop|went down/.test(norm(req.text)); const best = ch.filter(e => down ? e.diff < 0 : e.diff > 0).sort((a, b) => down ? a.diff - b.diff : b.diff - a.diff)[0];
            return { text: best ? say(`${best.category} ${down ? "decreased" : "increased"} the most, by ${money(Math.abs(best.diff), best.currency)}: ${best.now ? money(best.now, best.currency) : "nothing"} ${w}, compared with ${best.before ? money(best.before, best.currency) : "nothing"} ${w2}.`, `سب سے زیادہ فرق ${best.category} میں ہے: پہلے ${money(best.before, best.currency)}، اب ${money(best.now, best.currency)}۔`, `أكبر تغير في ${best.category}: من ${money(best.before, best.currency)} إلى ${money(best.now, best.currency)}.`) : say(`No category ${down ? "decreased" : "increased"} compared with ${req.compare.label}.`), table: t2 }; }
          return { text: parts.map((x, i) => say(!x.b ? `${i ? "You also spent" : cat ? `On ${cat} you spent` : "You spent"} ${money(x.c, x.currency)} ${w}, and nothing ${i ? "in that currency " : ""}${w2}.` : `${cat ? title(cat) + " spending" : "Spending"} ${w} is ${money(x.c, x.currency)}, against ${money(x.b, x.currency)} ${w2}. That is ${x.d === 0 ? "the same" : `${money(Math.abs(x.d), x.currency)} ${x.d > 0 ? "more" : "less"}${x.pct != null ? ` (${amt(Math.abs(x.pct), 1)}%)` : ""}`}.`, `${w} خرچ ${money(x.c, x.currency)} ہے، جبکہ ${w2} ${money(x.b, x.currency)} تھا۔ فرق ${money(Math.abs(x.d), x.currency)} ${x.d > 0 ? "زیادہ" : "کم"} ہے۔`, `المصروفات ${w}: ${money(x.c, x.currency)}، مقابل ${money(x.b, x.currency)} ${w2}. الفرق ${money(Math.abs(x.d), x.currency)}.`)).join(" "), table: t2, chips: ["Which category increased the most?", "Show the largest expenses"] };
        }
        const top = cur.categories?.[0];
        if (req.intent === "top_category") return { text: top ? say(`${top.category} is your highest category ${w}, with ${money(top.total, top.currency)}${cur.categories[1] ? `. Next is ${cur.categories[1].category} with ${money(cur.categories[1].total, cur.categories[1].currency)}` : ""}.`, `${w} سب سے زیادہ خرچ ${top.category} پر ہوا: ${money(top.total, top.currency)}۔`, `أعلى فئة ${w} هي ${top.category} بمبلغ ${money(top.total, top.currency)}.`) : none, table, chips: ["Compare with the month before", "Show the largest expenses"] };
        const n = cur.totals.reduce((s, x) => s + num(x.count), 0);
        return { text: cat ? say(`You spent ${total} on ${cat} ${w}, in ${n} record${n === 1 ? "" : "s"}.`, `${w} آپ نے ${cat} پر ${total} خرچ کیے۔`, `أنفقت ${total} على ${cat} ${w}.`)
          : say(pick([`Your spending ${w} comes to ${total}, across ${n} record${n === 1 ? "" : "s"}.`, `You spent ${total} ${w}, in ${n} record${n === 1 ? "" : "s"}.`], seed) + (top && cur.categories.length > 1 ? ` The largest part is ${top.category} with ${money(top.total, top.currency)}.` : ""), `${w} آپ کا کل خرچ ${total} ہے۔${top ? ` سب سے زیادہ ${top.category} پر: ${money(top.total, top.currency)}۔` : ""}`, `إجمالي مصروفاتك ${w} هو ${total}.${top ? ` الأكبر ${top.category}: ${money(top.total, top.currency)}.` : ""}`), table, chips: ["Compare that with the month before", "Which category increased the most?", "Show the largest expenses"] };
      }
      case "largest": case "list_expenses": case "deleted": {
        const rows = (data.rows || []).filter(r => req.intent !== "list_expenses" || !/\b(expenses?|spen\w+|spending)\b|خرچ|مصروف/.test(norm(req.text || "")) || r.type !== "TOPUP" && r.category !== "Transfer").slice(0, req.args.limit || 50); if (!rows.length) return { text: none };
        const f = rows[0];
        return { text: req.intent === "largest" ? say(`Your largest expense ${w || "on record"} is ${f.title} with ${money(f.amount, f.currency)} on ${dt(f.date)}.${rows.length > 1 ? ` Here are the top ${rows.length}.` : ""}`, `سب سے بڑا خرچ ${f.title} ہے: ${money(f.amount, f.currency)}۔`, `أكبر مصروف هو ${f.title}: ${money(f.amount, f.currency)}.`)
          : req.intent === "deleted" ? `There ${rows.length === 1 ? "is 1 deleted record" : `are ${rows.length} deleted records`}.` : say(`Here are the latest ${rows.length} records${req.args.query ? ` for ${req.args.query}` : ""}. The most recent is ${f.title}, ${money(f.amount, f.currency)} on ${dt(f.date)}.`, `یہ آخری ${rows.length} ریکارڈ ہیں۔`, `هذه آخر ${rows.length} سجلات.`),
          table: { columns: ["Date", "Description", "Category", "Wallet", "Currency", "Amount"], rows: rows.map(r => [dt(r.date), r.title, r.category || (r.type === "TOPUP" ? "Money added" : ""), r.wallet || "", r.currency, r.type === "TOPUP" ? num(r.amount) : -num(r.amount)]) }, records: rows.map(r => ({ id: r.id, group_id: r.group_id, module: "expenses", type: r.type === "TOPUP" ? "top_up" : "expense" })) };
      }
      case "wallets": {
        let rows = data.rows || []; const name = norm(req.args.name || "");
        if (name) { const f = rows.filter(r => norm(r.name).includes(name) || name.split(" ").some(x => x.length > 2 && norm(r.name).includes(x))); if (f.length) rows = f; }
        if (!rows.length) return { text: say("There are no wallets yet.", "ابھی کوئی والٹ نہیں ہے۔", "لا توجد محافظ بعد.") };
        const sums = {}; rows.forEach(r => { sums[r.currency] = (sums[r.currency] || 0) + num(r.balance); });
        return { text: rows.length === 1 ? say(`${rows[0].name} has ${money(rows[0].balance, rows[0].currency)}.`, `${rows[0].name} میں ${money(rows[0].balance, rows[0].currency)} ہیں۔`, `رصيد ${rows[0].name}: ${money(rows[0].balance, rows[0].currency)}.`) : say(`You have ${join(Object.entries(sums).map(([c, v]) => money(v, c)))} across ${rows.length} wallets.`, `آپ کے ${rows.length} والٹس میں کل ${join(Object.entries(sums).map(([c, v]) => money(v, c)), "اور")} ہیں۔`, `لديك ${join(Object.entries(sums).map(([c, v]) => money(v, c)), "و")} في ${rows.length} محافظ.`),
          table: { columns: ["Wallet", "Type", "Currency", "Balance"], rows: rows.map(r => [r.name, r.type, r.currency, num(r.balance)]) }, chips: ["How much did I spend this month?"] };
      }
      case "loans": {
        const rows = data.positions || [], g = rows.filter(r => r.direction === "given"), k = rows.filter(r => r.direction === "taken");
        if (!rows.length) return { text: req.args.person ? `I found no ${req.args.status === "active" ? "open " : ""}loan for ${title(req.args.person)}.` : say("There are no open loans.", "کوئی کھلا قرض نہیں ہے۔", "لا توجد قروض مفتوحة.") };
        const part = (list, en, ur, ar) => { const s = {}; list.forEach(r => { s[r.currency] = (s[r.currency] || 0) + num(r.remaining); }); return list.length ? say(en(list.length, join(Object.entries(s).map(([c, v]) => money(v, c)))), ur(list.length, join(Object.entries(s).map(([c, v]) => money(v, c)), "اور")), ar(list.length, join(Object.entries(s).map(([c, v]) => money(v, c)), "و"))) : ""; };
        const one = rows.length === 1 ? rows[0] : null;
        return { text: one ? say(one.direction === "given" ? `${one.person} still owes you ${money(one.remaining, one.currency)} of ${money(one.principal, one.currency)}.` : `You still owe ${one.person} ${money(one.remaining, one.currency)} of ${money(one.principal, one.currency)}.`, one.direction === "given" ? `${one.person} نے آپ کو ${money(one.remaining, one.currency)} دینے ہیں۔` : `آپ نے ${one.person} کو ${money(one.remaining, one.currency)} دینے ہیں۔`, one.direction === "given" ? `${one.person} مدين لك بمبلغ ${money(one.remaining, one.currency)}.` : `أنت مدين لـ ${one.person} بمبلغ ${money(one.remaining, one.currency)}.`)
          : [part(g, (n, s) => `${n === 1 ? "One person owes" : `${n} people owe`} you ${s} in total.`, (n, s) => `${n} لوگوں نے آپ کو کل ${s} دینے ہیں۔`, (n, s) => `${n} أشخاص مدينون لك بمبلغ ${s}.`), part(k, (n, s) => `You owe ${s} to ${n === 1 ? "one person" : `${n} people`}.`, (n, s) => `آپ نے ${n} لوگوں کو ${s} دینے ہیں۔`, (n, s) => `أنت مدين بمبلغ ${s} لـ ${n} أشخاص.`)].filter(Boolean).join(" "),
          table: { columns: ["Person", "Type", "Currency", "Principal", "Repaid", "Remaining", "Status"], rows: rows.map(r => [r.person, r.direction === "given" ? "Owes you" : "You owe", r.currency, num(r.principal), num(r.paid), num(r.remaining), r.status]) }, records: rows.map(r => ({ module: "loans", type: "loan", person: r.person, direction: r.direction, group_id: (r.group_ids || [])[0] })) };
      }
      case "installments": {
        const rows = data.rows || [], od = rows.filter(r => r.overdue > 0);
        if (!rows.length) return { text: req.args.status === "overdue" ? say("Good news: no installment is overdue.", "کوئی قسط زائد المیعاد نہیں ہے۔", "لا توجد أقساط متأخرة.") : say("There are no matching installment plans.", "کوئی قسط کا منصوبہ نہیں ملا۔", "لا توجد خطط أقساط مطابقة.") };
        const s = {}; rows.forEach(r => { const v = req.args.status === "overdue" ? num(r.overdue_amount) : num(r.remaining); s[r.currency] = (s[r.currency] || 0) + v; });
        const tot = join(Object.entries(s).map(([c, v]) => money(v, c)));
        return { text: req.args.status === "overdue" ? say(`${rows.length === 1 ? "One plan has" : `${rows.length} plans have`} overdue installments, ${tot} in total. The oldest is ${rows[0].name}, due since ${dt(rows[0].oldest_due)}.`, `${rows.length} منصوبوں کی قسطیں زائد المیعاد ہیں، کل ${tot}۔ سب سے پرانی: ${rows[0].name}، ${dt(rows[0].oldest_due)} سے۔`, `${rows.length} خطط بها أقساط متأخرة بمجموع ${tot}.`)
          : say(`${rows.length === 1 ? "One plan is" : `${rows.length} plans are`} ${req.args.status === "closed" ? "closed" : "running"}, with ${tot} still open.${od.length ? ` ${od.length} ${od.length === 1 ? "has" : "have"} overdue payments.` : ""}${rows[0].next_due ? ` The next payment is ${money(rows[0].next_amount, rows[0].currency)} for ${rows[0].name} on ${dt(rows[0].next_due)}.` : ""}`, `${rows.length} منصوبے جاری ہیں، باقی رقم ${tot}۔`, `${rows.length} خطط جارية، المتبقي ${tot}.`),
          table: req.args.status === "overdue" ? { columns: ["Plan", "Currency", "Overdue", "Since", "Remaining", "Type"], rows: rows.map(r => [r.name, r.currency, num(r.overdue_amount), dt(r.oldest_due), num(r.remaining), r.plan_type === "sold" ? "Sold" : "Bought"]) } : { columns: ["Plan", "Type", "Currency", "Total", "Paid", "Remaining", "Next due", "Next amount", "Overdue"], rows: rows.map(r => [r.name, r.plan_type === "sold" ? "Sold" : "Bought", r.currency, num(r.total), num(r.paid), num(r.remaining), r.next_due ? dt(r.next_due) : "", r.next_due ? num(r.next_amount) : "", r.overdue ? `${r.overdue} (${amt(r.overdue_amount)})` : ""]) }, records: rows.map(r => ({ module: "installments", type: "installment_plan", group_id: r.group_id })), chips: od.length && req.args.status !== "overdue" ? ["Show overdue installments"] : [] };
      }
      case "money_review": {
        const s = data.main?.summary || [], b = data.compare?.summary; if (!s.length) return { text: none };
        const lines = s.map((x, i) => { const n = num(x.net_movement); return say(`${i ? (num(x.money_in) || num(x.money_out) ? "In " + x.currency + ", " : "") : title(w) + ", "}${num(x.money_in) ? money(x.money_in, x.currency) : "nothing"} came in and ${num(x.money_out) ? money(x.money_out, x.currency) : "nothing"} went out${n && num(x.money_in) && num(x.money_out) ? `, so ${money(Math.abs(n), x.currency)} ${n > 0 ? "more came in" : "more went out"}` : ""}.`, `${x.currency}: آمد ${amt(x.money_in)}، خرچ ${amt(x.money_out)}، خالص ${amt(x.net_movement)}۔`, `${x.currency}: وارد ${amt(x.money_in)}، صادر ${amt(x.money_out)}، الصافي ${amt(x.net_movement)}.`); });
        const cmp = b ? s.map(x => { const o2 = b.find(z => z.currency === x.currency); return o2 ? `Compared with ${req.compare.label}, money out ${num(x.money_out) >= num(o2.money_out) ? "rose" : "fell"} by ${money(Math.abs(num(x.money_out) - num(o2.money_out)), x.currency)}.` : ""; }).filter(Boolean) : [];
        return { text: [...lines, ...(L === "en" ? cmp : [])].join(" ") + say(" This is cash movement, not accounting profit.", "", ""), table: { columns: ["Section", "Currency", "Money in", "Money out", "Internal transfers", "Records"], rows: (data.main.modules || []).map(m => [m.module, m.currency, num(m.money_in), num(m.money_out), num(m.internal_out), m.record_count]) }, chips: ["Which category has the highest expenses?", "Show overdue installments", "Compare that with the month before"] };
      }
      case "stock": {
        if (data.version === 1) { const r = data.rows || []; if (!r.length) return { text: none }; return { text: r.map(x => `${x.items} products worth ${money(x.stock_value, x.currency)} at cost; ${x.low_stock} low and ${x.sold_out} sold out.`).join(" "), table: { columns: ["Currency", "Products", "Stock value", "Low", "Sold out", "Sales", "Still owed"], rows: r.map(x => [x.currency, x.items, num(x.stock_value), x.low_stock, x.sold_out, num(x.sales_total), num(x.outstanding_total)]) } }; }
        const c = data.currency, s = data.stock || {};
        return { text: say(`You have ${s.products} products with ${amt(data.units_on_hand)} units in stock, worth ${money(s.value, c)} at cost. ${num(s.low) || num(s.out) ? `${s.low} ${num(s.low) === 1 ? "is" : "are"} low and ${s.out} out of stock.` : "Nothing is low or out of stock."}${num(data.payable) ? ` You owe suppliers ${money(data.payable, c)}.` : ""}${num(data.receivable) ? ` Customers owe you ${money(data.receivable, c)}.` : ""}`, `اسٹاک میں ${s.products} مصنوعات ہیں، مالیت ${money(s.value, c)}۔ ${s.low} کم ہیں اور ${s.out} ختم ہیں۔`, `لديك ${s.products} منتجات بقيمة ${money(s.value, c)}. ${s.low} منخفضة و ${s.out} نافدة.`), chips: ["Show low stock", "Best selling products this month"] };
      }
      case "low_stock": {
        const r = data.rows || []; if (!r.length) return { text: say("Stock looks fine. Nothing is low or out of stock.", "اسٹاک ٹھیک ہے۔ کوئی چیز کم یا ختم نہیں۔", "المخزون جيد. لا يوجد نقص.") };
        const name = x => x.name || x.item || ""; return { text: say(`${r.length} product${r.length === 1 ? " needs" : "s need"} attention: ${join(r.slice(0, 3).map(x => `${name(x)} (${amt(x.qty)} left)`))}${r.length > 3 ? " and more" : ""}.`, `${r.length} مصنوعات کم یا ختم ہیں۔`, `${r.length} منتجات تحتاج إلى انتباه.`), table: { columns: ["Product", "In stock", "Minimum"], rows: r.map(x => [name(x), num(x.qty), x.min_stock != null ? num(x.min_stock) : ""]) } };
      }
      case "find_stock": {
        const r = data.rows || []; if (!r.length) return { text: say(`I found no product matching "${req.args.query}".`, `"${req.args.query}" نہیں ملا۔`, `لم أجد منتجاً باسم "${req.args.query}".`) };
        const nm = x => x.name || x.person_name || x.item_name, qty = x => num(x.qty != null ? x.qty : x.remaining_qty), f = r[0];
        return { text: r.length === 1 ? say(`${nm(f)}: ${amt(qty(f))} ${f.unit || "in stock"}${f.sell_price ? `, selling price ${money(f.sell_price, data.currency)}` : ""}.`, `${nm(f)}: اسٹاک میں ${amt(qty(f))}۔`, `${nm(f)}: المتوفر ${amt(qty(f))}.`) : say(`I found ${data.total_count || r.length} products.`, `${data.total_count || r.length} مصنوعات ملیں۔`, `وجدت ${data.total_count || r.length} منتجات.`), table: { columns: ["Product", "Code", "In stock", "Cost", "Price"], rows: r.map(x => [nm(x), x.sku || x.item_code || "", qty(x), x.cost_price != null ? num(x.cost_price) : "", x.sell_price != null ? num(x.sell_price) : ""]) } };
      }
      case "sales": {
        const r = data.main || {}, tt = r.totals || {}, c = r.currency, cols = { sales_by_product: ["Product", "Quantity", "Net sales", "Profit"], sales_by_customer: ["Customer", "Invoices", "Net sales", "Profit"], sales_by_category: ["Category", "Quantity", "Net sales", "Profit"], sales_by_staff: ["Staff", "Invoices", "Net sales", "Profit"], sales_summary: ["Date", "Invoices", "Net sales", "Profit"] }[r.kind] || ["Name", "Quantity", "Net", "Profit"];
        const rows = (r.rows || []).map(x => [r.kind === "sales_summary" ? x.period : x.name, num(r.kind === "sales_by_product" || r.kind === "sales_by_category" ? (x.qty_net ?? x.qty_sold ?? x.qty) : x.invoices), num(x.net), x.profit != null ? num(x.profit) : ""]);
        const net = tt.net != null ? num(tt.net) : rows.reduce((s, x) => s + num(x[2]), 0), profit = tt.profit;
        if (!rows.length) return { text: say(`There are no completed sales ${w}.`, `${w} کوئی فروخت نہیں ہوئی۔`, `لا توجد مبيعات ${w}.`) };
        const lead = r.kind === "sales_summary" ? "" : ` The best is ${rows[0][0]} with ${money(rows[0][2], c)}.`, o2 = data.compare?.totals;
        return { text: say(`Net sales ${w} are ${money(net, c)}${profit != null ? ` with a profit of ${money(profit, c)}` : ""}.${lead}${o2 ? ` That compares with ${money(o2.net, c)} ${when(req.compare, L)}.` : ""}`, `${w} خالص فروخت ${money(net, c)}${profit != null ? ` اور منافع ${money(profit, c)}` : ""}۔`, `صافي المبيعات ${w}: ${money(net, c)}${profit != null ? ` والربح ${money(profit, c)}` : ""}.`), table: { columns: cols, rows }, chips: ["Best selling products this month", "Show low stock"] };
      }
      case "search_sales": case "purchases": {
        const r = data.rows || []; if (!r.length) return { text: none }; const who = x => x.customer_name || x.supplier_name || (req.intent === "purchases" ? "" : "Walk-in"), due = r.filter(x => num(x.due) > 0);
        return { text: `Here are the latest ${r.length} ${req.intent === "purchases" ? "purchases" : "sales"}.${due.length ? ` ${due.length} ${due.length === 1 ? "is" : "are"} not fully paid.` : ""}`, table: { columns: ["Date", "Number", req.intent === "purchases" ? "Supplier" : "Customer", "Total", "Due", "Status"], rows: r.map(x => [dt(x.doc_date || x.sold_date), x.doc_no || "", who(x), num(x.total ?? x.total_sold_price), num(x.due), x.status || ""]) } };
      }
      case "customers": {
        let r = data.rows || (data.results || []).map(x => ({ name: x.title, balance: x.details?.balance })); if (req.args.owing) r = r.filter(x => num(x.balance) > 0);
        if (!r.length) return { text: req.args.owing ? say(`No ${req.args.kind || "customer"} balance is open.`, "کوئی بقایا نہیں ہے۔", "لا توجد أرصدة مستحقة.") : none };
        const sum = r.reduce((s, x) => s + num(x.balance), 0); return { text: say(`${r.length} ${req.args.kind || "customer"}${r.length === 1 ? "" : "s"}${sum ? `, with ${amt(sum)} open in total` : ", with nothing open"}.`, `${r.length} گاہک، کل بقایا ${amt(sum)}۔`, `${r.length} عملاء، المستحق ${amt(sum)}.`), table: { columns: ["Name", "Phone", "Balance"], rows: r.map(x => [x.name, x.phone || "", num(x.balance)]) } };
      }
      case "customer": {
        if (data.results) return data.results.length ? { text: `I found ${data.results.length} matching record${data.results.length === 1 ? "" : "s"} for ${title(req.args.name)}.`, table: { columns: ["Name", "Section"], rows: data.results.map(x => [x.title, x.module]) } } : { text: none };
        if (!num(data.found)) return { text: `I found no ${req.args.kind} named ${title(req.args.name)}.` };
        if (data.choices) return { text: `I found several: ${join(data.choices, "or")}. Which one do you mean?`, chips: data.choices };
        const st = data.statement || []; return { text: `${data.name} has ${num(data.balance) > 0 ? `an open balance of ${amt(data.balance)}` : "no open balance"}.${st.length ? ` The latest entry is ${st[0].kind} ${st[0].doc_no || ""} on ${dt(st[0].d)}.` : ""}`, table: { columns: ["Date", "Entry", "Number", "Debit", "Credit"], rows: st.map(x => [dt(x.d), x.kind, x.doc_no || "", num(x.debit), num(x.credit)]) } };
      }
      case "assets": {
        const r = data.rows || [], tt = data.totals || []; if (!r.length) return { text: none };
        return { text: tt.map(x => say(`You have ${x.assets} asset${num(x.assets) === 1 ? "" : "s"} bought for ${money(x.purchase, x.currency)}; ${x.active} active.${num(x.revenue) || num(x.sale) ? ` Income so far is ${money(num(x.revenue) + num(x.sale), x.currency)}.` : ""}${num(x.depreciation_book_value) ? ` The depreciation list has a book value of ${money(x.depreciation_book_value, x.currency)}.` : ""}`, `آپ کے ${x.assets} اثاثے ہیں، قیمت خرید ${money(x.purchase, x.currency)}۔`, `لديك ${x.assets} أصول بقيمة شراء ${money(x.purchase, x.currency)}.`)).join(" "), table: { columns: ["Asset", "Type", "Status", "Currency", "Purchase price", "Date"], rows: r.map(x => [x.name, x.type, x.status, x.currency, num(x.purchase_price), dt(x.purchase_date)]) }, records: r.map(x => ({ module: "assets", type: "asset", id: x.id })) };
      }
      case "accounting": {
        const r = data.main || {}; if (!r.rows?.length) return { text: `The books have no posted entries for ${r.title || "this report"} ${w}.` };
        const c = r.currency || "";
        if (r.kind === "profit_loss") { const v = r.net; return { text: say(`Net ${num(v) < 0 ? "loss" : "profit"} ${w} is ${money(Math.abs(num(v)), c)}, from posted accounting entries: income ${money(r.income, c)}, expenses ${money(r.expense, c)}.`, `${w} خالص ${num(v) < 0 ? "نقصان" : "منافع"} ${money(Math.abs(num(v)), c)} ہے۔`, `صافي ${num(v) < 0 ? "الخسارة" : "الربح"} ${w}: ${money(Math.abs(num(v)), c)}.`), table: { columns: r.columns, rows: r.rows }, chips: ["Show the balance sheet", "Show VAT for this quarter"] }; }
        if (r.kind === "vat_summary" && r.vat) return { text: `Output VAT ${w} is ${money(r.vat.output, c)} and input VAT is ${money(r.vat.input, c)}. Net VAT is ${money(Math.abs(num(r.vat.net)), c)} ${num(r.vat.net) >= 0 ? "payable" : "in your favour"}. Please have your accountant confirm it before filing.`, table: { columns: r.columns, rows: r.rows } };
        return { text: `Here is the ${r.title} ${w}, with ${r.rows.length} ${r.rows.length === 1 ? "line" : "lines"}.`, table: { columns: r.columns, rows: r.rows } };
      }
      case "insurance": {
        const s = data.sales?.by_currency || [], k = data.commission?.by_currency || []; if (!s.length && !k.length) return { text: none };
        const pickN = (x, ...n) => { for (const a of n) if (x && x[a] != null) return num(x[a]); return 0; };
        return { text: s.map(x => `${data.sales.total} polic${num(data.sales.total) === 1 ? "y" : "ies"} sold for ${money(pickN(x, "sale_price", "total_sale", "sale_total"), x.currency)}.`).concat(k.map(x => `Commission still to receive: ${money(pickN(x, "outstanding", "balance", "balance_to_receive"), x.currency)}.`)).join(" "), table: { columns: ["Currency", ...Object.keys(s[0] || {}).filter(z => z !== "currency").slice(0, 7).map(z => title(z.replace(/_/g, " ")))], rows: s.map(x => [x.currency, ...Object.keys(s[0]).filter(z => z !== "currency").slice(0, 7).map(z => num(x[z]))]) } };
      }
      case "insurance_balances": { const r = data.rows || []; return r.length ? { text: `${r.length} insurance customer${r.length === 1 ? " has" : "s have"} a balance.`, table: { columns: ["Customer", "Currency", "Balance"], rows: r.map(x => [x.customer_name || x.name, x.currency, num(x.balance ?? x.outstanding)]) } } : { text: none }; }
      case "notes": case "find": {
        const r = data.results || [], cu = data.customers || []; if (!r.length && !cu.length) return { text: say(`I found nothing for "${req.args.query}" in the sections I may read.`, `"${req.args.query}" نہیں ملا۔`, `لم أجد شيئاً عن "${req.args.query}".`) };
        const first = r.length ? String(r[0].title).replace(/[.\s]+$/, "").slice(0, 110) : "", mine = req.intent === "notes" && !req.args.query;
        return { text: r.length ? say(mine ? `Here are your latest ${r.length} notes. The newest is “${first}”.` : `I found ${r.length} record${r.length === 1 ? "" : "s"}. The best match is “${first}” in ${String(r[0].module).replace(/_/g, " ")}${r[0].record_date ? `, ${dt(r[0].record_date)}` : ""}.`, `${r.length} ریکارڈ ملے۔`, `وجدت ${r.length} سجلات.`) : `I found ${cu.length} customer${cu.length === 1 ? "" : "s"}: ${join(cu.map(x => x.name))}.`, table: { columns: ["Record", "Section", "Date"], rows: [...r.map(x => [x.title, String(x.module).replace(/_/g, " "), x.record_date ? dt(x.record_date) : ""]), ...cu.map(x => [x.name, "customers", ""])] }, records: r.map(x => ({ id: x.record_id, group_id: x.group_id, module: x.module, type: x.record_type, raw: x })) };
      }
      case "reminders": { const r = data.pending || []; return r.length ? { text: `You have ${r.length} pending reminder${r.length === 1 ? "" : "s"}. Next: ${r[0].message || "Reminder"}, ${String(r[0].remind_at).slice(0, 16).replace("T", " ")}.`, table: { columns: ["When", "Reminder"], rows: r.map(x => [String(x.remind_at).slice(0, 16).replace("T", " "), x.message || ""]) } } : { text: say("You have no pending reminders.", "کوئی یاددہانی باقی نہیں ہے۔", "لا توجد تذكيرات معلقة.") }; }
      case "notifications": { const r = data.rows || []; return { text: num(data.unread) ? `You have ${data.unread} unread notification${num(data.unread) === 1 ? "" : "s"}.` : say("You have no unread notifications.", "کوئی نئی اطلاع نہیں ہے۔", "لا توجد إشعارات غير مقروءة."), ...(r.length ? { table: { columns: ["Date", "Title", "Read"], rows: r.map(x => [dt(x.date), x.title, x.read ? "Yes" : "No"]) } } : {}) }; }
      case "account": return { text: `You are signed in as ${data.name}${data.company ? ` (${data.company})` : ""} on the ${data.plan} plan${data.expires ? `, valid until ${dt(data.expires)}` : " without an end date"}.${data.read_only ? " The account is read-only at the moment." : ""}` };
      case "admin": return { text: `There are ${data.accounts} accounts: ${data.full} on a full plan and ${data.trial} on trial, plus ${data.team_members} team members. ${data.trials_ending_7_days} trial${num(data.trials_ending_7_days) === 1 ? " ends" : "s end"} within 7 days, and ${data.new_30_days} account${num(data.new_30_days) === 1 ? " was" : "s were"} created in the last 30 days. Triplem's Jarvis is on for ${data.jarvis_users} user${num(data.jarvis_users) === 1 ? "" : "s"} besides you.` };
      case "drive": return { text: "Here is the Triplem Drive overview." };
      default: return { text: "" };
    }
  }

  /** Categories that are clearly above their usual level: at least 1.5 times the average of the earlier periods and a real amount. */
  function unusual(cur, earlier) {
    const out = [];
    for (const c of cur.categories || []) {
      const past = earlier.map(e => num((e.categories || []).find(x => x.category === c.category && x.currency === c.currency)?.total)), avg = past.reduce((a, b) => a + b, 0) / Math.max(1, past.length), total = num((cur.totals || []).find(x => x.currency === c.currency)?.total);
      if (num(c.total) >= total * 0.03 && past.filter(Boolean).length >= 2 && avg > 0 && num(c.total) >= avg * 1.5) out.push({ category: c.category, currency: c.currency, now: num(c.total), usual: Math.round(avg * 100) / 100 });
    }
    return out.sort((a, b) => (b.now - b.usual) - (a.now - a.usual)).slice(0, 5);
  }

  // ---- figures in language-model text ------------------------------------------------------------------------------------------
  function numbersIn(value, set = new Set()) {
    if (value == null) return set;
    if (typeof value === "number") add(value); else if (typeof value === "string") { const s = digits(value); (s.match(/\d[\d,]*(?:\.\d+)?/g) || []).forEach(x => add(parseFloat(x.replace(/,/g, "")))); } else if (Array.isArray(value)) { add(value.length); value.forEach(v => numbersIn(v, set)); } else if (typeof value === "object") Object.values(value).forEach(v => numbersIn(v, set));
    return set;
    function add(n) { if (!Number.isFinite(n)) return; n = Math.abs(n); set.add(Math.round(n * 100) / 100); set.add(Math.round(n)); set.add(Math.round(n * 10) / 10); }
  }
  /** true = every figure in the sentence was returned by a tool (or said by the user). Years and days of a month pass. */
  function guard(sentence, known) {
    const s = digits(sentence), bad = [];
    (s.match(/\d[\d,]*(?:\.\d+)?%?/g) || []).forEach(x => {
      const pct = x.endsWith("%"), n = parseFloat(x.replace(/[,%]/g, ""));
      if (!Number.isFinite(n)) return;
      const near = s.slice(Math.max(0, s.indexOf(x) - 6), s.indexOf(x) + x.length + 9);
      const isMoney = currencyOf(norm(near)) !== "" || pct || /[.,]\d/.test(x);
      if (!isMoney && (n <= 2 || (n >= 1990 && n <= 2100))) return;
      // a day of the month may stand beside a month name; any other count must come from a tool
      if (!isMoney && n <= 31) { monthRe.lastIndex = 0; const at = s.indexOf(x); if (monthRe.test(" " + norm(s.slice(Math.max(0, at - 12), at + 16)) + " ")) return; }
      if (known.has(Math.round(n * 100) / 100)) return;
      bad.push(x);
    });
    return { ok: !bad.length, bad };
  }

  // ---- voice ------------------------------------------------------------------------------------------------------------------------
  const SAY = { en: { AED: ["dirham", "dirhams"], SAR: ["riyal", "riyals"], PKR: ["rupee", "rupees"], INR: ["Indian rupee", "Indian rupees"], USD: ["dollar", "dollars"], EUR: ["euro", "euros"] }, ur: { AED: ["درہم", "درہم"], SAR: ["ریال", "ریال"], PKR: ["روپے", "روپے"], INR: ["بھارتی روپے", "بھارتی روپے"], USD: ["ڈالر", "ڈالر"], EUR: ["یورو", "یورو"] }, ar: { AED: ["درهم", "درهم"], SAR: ["ريال", "ريال"], PKR: ["روبية", "روبية"], INR: ["روبية هندية", "روبية هندية"], USD: ["دولار", "دولار"], EUR: ["يورو", "يورو"] } };
  function speakable(text, lang = "en") {
    const names = SAY[lang] || SAY.en;
    return String(text || "")
      .replace(/```[\s\S]*?```/g, " ").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/https?:\/\/\S+/g, "").replace(/[*_`#|>]+/g, "")
      .replace(/\b(AED|SAR|PKR|INR|USD|EUR)\s?(-?)(\d[\d,]*(?:\.\d+)?)/g, (_, c, neg, v) => { const n = parseFloat(v.replace(/,/g, "")); const whole = Math.trunc(n), cents = Math.round((n - whole) * 100); return `${neg ? (lang === "en" ? "minus " : "-") : ""}${lang === "en" ? whole.toLocaleString("en-US") : whole}${cents ? (lang === "en" ? ` point ${pad(cents).replace(/0$/, "")}` : `.${pad(cents)}`) : ""} ${names[c][n === 1 ? 0 : 1]}`; })
      .replace(/(\d+(?:\.\d+)?)%/g, lang === "ur" ? "$1 فیصد" : lang === "ar" ? "$1 بالمئة" : "$1 percent").replace(/\bVAT\b/g, "V A T").replace(/\bJARVIS\b/g, "Jarvis").replace(/\bVIP\b/g, "V I P").replace(/\s*&\s*/g, lang === "en" ? " and " : " ").replace(/\((s)\)/g, "$1").replace(/[()]/g, ", ").replace(/\s+([,.!?])/g, "$1").replace(/,\s*,/g, ",").replace(/\s+/g, " ").trim();
  }
  /** Cuts complete sentences off a growing text. The first piece may end at a comma so that the voice starts early. */
  function sentences(buffer, first = false, final = false) {
    const out = []; let rest = buffer;
    for (;;) {
      const m = /^([\s\S]*?(?:[.!?](?=\s|$)|[۔؟。]|\n))\s*/.exec(rest);
      const abbreviation = m && /(?:\b(?:Mr|Mrs|Dr|No|vs|e\.g|i\.e|approx|Ltd|Co)|\s[A-Z]|\d)\.$/.test(m[1].trimEnd()) && !(final && m[0].length === rest.length) && !/\d{2,}\.$/.test(m[1].trimEnd());
      if (m && !abbreviation && (m[0].length < rest.length || final || /\n$/.test(m[1]) || /[۔؟]$/.test(m[1]))) { const s = m[1].trim(); if (s) out.push(s); rest = rest.slice(m[0].length); first = false; if (!rest) break; continue; }
      if (abbreviation) { const n = /^([\s\S]*?[.!?])\s+/.exec(rest.slice(m[0].length)); if (n) { out.push((m[0] + n[1]).trim()); rest = rest.slice(m[0].length + n[0].length); continue; } }
      if (first && !final) { const c = /^([\s\S]{28,120}?[,،;:])\s+\S/.exec(rest); if (c) { out.push(c[1].trim()); rest = rest.slice(c[1].length).trimStart(); first = false; continue; } }
      break;
    }
    if (final && rest.trim()) { out.push(rest.trim()); rest = ""; }
    return { sentences: out, rest };
  }

  // ---- skills -------------------------------------------------------------------------------------------------------------------------
  /** Fills {{placeholders}} of a skill step. Unknown placeholders are removed. */
  function fillArgs(args, req, inputs = {}, today = new Date()) {
    const P = { period: req.period || period("this month", today), this_month: period("this month", today), last_month: period("last month", today), this_week: period("this week", today), last_week: period("last week", today), this_year: period("this year", today) };
    P.previous = previous(P.period);
    const out = {};
    for (const [k, v] of Object.entries(args || {})) {
      const m = /^\{\{([a-z_]+)\.?([a-z0-9_]*)\}\}$/.exec(String(v));
      if (!m) { out[k] = v; continue; }
      const val = m[1] === "today" ? iso(today) : m[1] === "input" ? (Object.prototype.hasOwnProperty.call(inputs, m[2]) ? inputs[m[2]] : undefined) : Object.prototype.hasOwnProperty.call(P, m[1]) ? P[m[1]]?.[m[2] || k] : undefined;
      if (val !== undefined && val !== null && val !== "") out[k] = val;
    }
    return out;
  }

  const YES = /^(yes|yep|yeah|yup|sure|ok|okay|confirm|confirmed|go ahead|do it|save it|correct|right|please do|haan|han|jee|ji|theek hai|kar do|ہاں|جی|ٹھیک ہے|کر دو|نعم|تمام|موافق|اكد|اكيد)\b/, NO = /^(no|nope|cancel|stop|don'?t|do not|never ?mind|wrong|nahi|nahin|na|mat karo|نہیں|مت|لا|الغ|الغاء)(\s|$|\b)/;
  function yesNo(text) { const t = norm(text); if (t.split(" ").length > 6) return null; return NO.test(t) ? "no" : YES.test(t) || /(^|\s)(ہاں|جی|نعم|تمام|موافق)(\s|$)/.test(t) ? "yes" : /(^|\s)(نہیں|لا)(\s|$)/.test(t) ? "no" : null; }

  return { understand, compose, unusual, period, previous, oneDay, clock, amounts, currencyOf, language, norm, digits, guard, numbersIn, speakable, sentences, fillArgs, yesNo, money, amt, dateText, title, join, when, tidy, iso };
});
