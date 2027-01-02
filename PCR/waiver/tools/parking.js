/* =====================================================================
   PRS · Tools Box › Parking Messages  (tools/parking.js, v97)
   Parkin "pay later" SMS (City Walk, Mall of the Emirates, DAMAC Mall, Al Rigga building…) → the renter → a polite
   e-mail (same layout as the other customer e-mails: RaDocs.mailCard) or WhatsApp with the official Parkin pay link.
     1. Import the Caryaati "Rental Contracts — Active Contracts" Excel (kept in this browser until a newer one).
        Current car of a contract = the Exchange Plate No. when there is one, otherwise the Vehicle Plate No.
     2. Paste one or many Parkin messages (or open a .txt). Each message is read: plate, place, time / pay-by,
        duration, amount, link. Mathematical bold letters (𝗗 𝟮𝟰𝟬𝟵𝟭) are read as normal text.
     3. The renter is the contract whose current car is that plate (PRS rentals with exact exchange times first);
        e-mail / mobile come from the Customers Base (Caryaati customer ID, else mobile), else the Excel mobile.
     4. Every message sent is recorded (tb.parking_msgs, SQL_068): imported again → "Already sent", never twice by
        mistake ("Send again" asks first).
   ===================================================================== */
(function () {
'use strict';
const { API, $, $$, icon, U, Toast, Modal, ROOT, Libs, Brand } = window.PCR;
const esc = U.esc;
const VQ = '?v=' + String(window.PCR.VERSION || '').replace(/^v/, '');
const LS = 'pcr_parking_contracts';
const pad = n => String(n).padStart(2, '0');
const pk = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const money = n => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const amt = n => { const v = Number(n); return Number.isInteger(v) ? String(v) : money(v); };
const titleName = n => String(n || 'Customer').replace(/\s+/g, ' ').trim().toLowerCase().replace(/(^|[\s'-])\S/g, m => m.toUpperCase());
const firstNames = n => titleName(n).split(' ').slice(0, 2).join(' ');
const dmy = iso => iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '';
const dmyhm = iso => iso ? `${dmy(iso)} ${iso.slice(11, 16)}` : '';
const nice = iso => { if (!iso) return ''; const d = new Date(iso.slice(0, 19)); return `${d.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}, ${iso.slice(11, 16)}`; };
const nowIso = () => { const d = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Dubai' })); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`; };

/* ---------------------------------------------------------------- reading the Parkin messages */
const P = {
  // "17/12/2026" + "00:41" → ISO; "21-12-2026 16:36:27" → ISO
  iso(d, t) { const m = /(\d{1,2})[/-](\d{1,2})[/-](\d{4})/.exec(d || ''); if (!m) return ''; const tm = /(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(t || '') || [0, '00', '00', '00']; return `${m[3]}-${pad(m[2])}-${pad(m[1])}T${pad(tm[1])}:${tm[2]}:${tm[3] || '00'}`; },
  // v102: Dubai Police "please move your vehicle (81457 Y DXB) which blocks other vehicles" — English and / or Arabic
  POLICE_EN: /(?:(?:Hi|Hello|Dear\s+\S+)\s*,?\s*)?please\s+move\s+your\s+vehicle\s*\(([^)]{3,40})\)[\s\S]*?(?:others['’]?\s*time\s*\.?|(?=\n\s*\n)|$)/gi,
  POLICE_AR: /(?:مرحب[اًا]+\s*,?\s*)?[^\n(]*?بتحريك\s+مركبتك\s*\(([^)]{3,40})\)[\s\S]*?(?:ا[لآ]?لآخرين|الاخرين|الآخرين)\s*\.?/g,
  police(text) {
    const spans = [];
    for (const re of [P.POLICE_AR, P.POLICE_EN]) { re.lastIndex = 0; let m; while ((m = re.exec(text))) { if (!m[0]) { re.lastIndex++; continue; } spans.push({ a: m.index, b: m.index + m[0].length, plate: pk(m[1]) }); } }
    spans.sort((x, y) => x.a - y.a);
    // the Arabic and the English text of ONE message (same plate, next to each other) are one message
    const msgs = [];
    spans.forEach(sp => { const last = msgs[msgs.length - 1];
      if (last && last.plate === sp.plate && sp.a - last.b <= 40 && last.parts < 2) { last.b = Math.max(last.b, sp.b); last.parts++; } else msgs.push({ ...sp, parts: 1 }); });
    return msgs;
  },
  split(text) {
    let t = String(text || '').normalize('NFKC').replace(/\r/g, '');
    const pol = P.police(t).map(sp => t.slice(sp.a, sp.b));
    P.police(t).reverse().forEach(sp => { t = t.slice(0, sp.a) + '\n' + t.slice(sp.b); });   // the rest: Parkin messages
    const out = []; const re = /https?:\/\/(?:www\.)?parkin\.ae\/[^\s]+/gi; let last = 0, m;
    while ((m = re.exec(t))) { out.push(t.slice(last, m.index + m[0].length)); last = m.index + m[0].length; }
    const rest = t.slice(last).trim(); if (rest && /vehicle|مركبة/i.test(rest)) out.push(rest);   // a message without a link
    return [...pol, ...out].map(s => s.replace(/^\s*\d{1,3}\s*[.)]\s*$/gm, '').replace(/[\u200e\u200f\u202a-\u202e]/g, '').trim()).filter(Boolean);
  },
  // "81457 Y DXB" / "Y 81457 DXB" / "DXB Y 81457" → code Y, number 81457, emirate DXB
  plateOf(t) {
    const tok = String(t || '').toUpperCase().replace(/[^A-Z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
    const EM = ['DXB', 'DUBAI', 'AUH', 'AD', 'SHJ', 'AJM', 'RAK', 'FUJ', 'UAQ'];
    const number = tok.find(x => /^\d{1,6}$/.test(x)) || '', emirate = tok.find(x => EM.includes(x)) || '', code = tok.find(x => /^[A-Z]{1,3}$/.test(x) && !EM.includes(x)) || '';
    return { code, number, emirate: emirate === 'DUBAI' ? 'DXB' : emirate };
  },
  readPolice(raw) {
    const s = raw, x = { raw: s.trim(), warn: [], kind: 'police', link: '', zone: '', amount: null, duration: '', pay_by: '' };
    const m = /move\s+your\s+vehicle\s*\(([^)]+)\)/i.exec(s) || /بتحريك\s+مركبتك\s*\(([^)]+)\)/.exec(s);
    const pl = P.plateOf(m ? m[1] : '');
    x.code = pl.code; x.number = pl.number; x.emirate = pl.emirate;
    x.plate = [x.code, x.number].filter(Boolean).join(' '); x.key = pk(x.plate);
    x.plateFull = [x.number, x.code, x.emirate].filter(Boolean).join(' ');
    x.location = 'Dubai Police — move the vehicle';
    x.event_at = nowIso(); x.received = true;   // the SMS has no time: it is about the car right now
    if (!x.key) x.warn.push('plate not found'); if (x.emirate && x.emirate !== 'DXB') x.warn.push(`${x.emirate} plate`);
    return x;
  },
  read(raw) {
    if (/move\s+your\s+vehicle\s*\(|بتحريك\s+مركبتك/i.test(raw) && !/parkin\.ae/i.test(raw)) return P.readPolice(raw);
    const s = raw, en = s.replace(/\s+/g, ' '), x = { raw: s.trim(), warn: [] };
    const link = /https?:\/\/(?:www\.)?parkin\.ae\/[^\s]+/i.exec(s); x.link = link ? link[0].replace(/[).,]+$/, '') : '';
    let q = {}; try { q = Object.fromEntries(new URL(x.link).searchParams); } catch (e) { /* no link */ }
    x.zone = q.zoneId || '';
    // plate: "Vehicle D 27909" / "vehicle I 26311" / "مركبة C 36641"; the number is checked with the link
    const pm = /vehicle\s+([A-Z]{1,3})\s*[- ]?\s*(\d{1,6})\b/i.exec(en) || /مركبة\s+([A-Z]{1,3})\s*(\d{1,6})/.exec(en) || /\b([A-Z]{1,3})\s(\d{3,6})\b/.exec(en);
    x.code = pm ? pm[1].toUpperCase() : ''; x.number = pm ? pm[2] : (q.plateNo || '');
    if (q.plateNo && x.number && q.plateNo !== x.number) x.warn.push(`plate number in the link is ${q.plateNo}`);
    if (!x.number && q.plateNo) x.number = q.plateNo;
    x.plate = [x.code, x.number].filter(Boolean).join(' '); x.key = pk(x.plate);
    // where
    const L = [/exited\s+(.+?)\s+on\s+\d/i, /passed through\s+(.+?)\s+(?:parking\s+)?at\s+\d/i, /Thank you for (?:visiting|using)\s+(.+?)\s*[.!](?:\s|$)/i, /exited from\s+(.+?)\s+on\s/i];
    for (const r of L) { const m = r.exec(en); if (m && !/^on\s/i.test(m[1])) { x.location = m[1].replace(/(?<!car)\s+parking$/i, '').replace(/\s+/g, ' ').trim(); break; } }
    if (!x.location) x.location = q.source === 'MALL' ? 'Mall parking' : x.zone ? `Parkin zone ${x.zone}` : 'Parkin parking';
    // when
    let m = /on\s+(\d{1,2}\/\d{1,2}\/\d{4})\s+at\s+(\d{1,2}:\d{2})/i.exec(en) || /at\s+(\d{1,2}:\d{2})\s+on\s+(\d{1,2}\/\d{1,2}\/\d{4})/i.exec(en);
    if (m) x.event_at = /:/.test(m[1]) ? P.iso(m[2], m[1]) : P.iso(m[1], m[2]);
    if (!x.event_at) { m = /بتاريخ\s+(\d{1,2}\/\d{1,2}\/\d{4})\s+(?:الساعة\s+)?(\d{1,2}:\d{2})/.exec(en); if (m) x.event_at = P.iso(m[1], m[2]); }
    m = /within\s+(\d{1,2}-\d{1,2}-\d{4}\s+\d{1,2}:\d{2}(?::\d{2})?)/i.exec(en) || /اقصاه\s+(\d{1,2}-\d{1,2}-\d{4}\s+\d{1,2}:\d{2}(?::\d{2})?)/.exec(en);
    if (m) { const [d, t] = m[1].split(/\s+/); x.pay_by = P.iso(d, t); }
    // how long, how much
    m = /Duration:\s*(\d+)\s*(?:h|hours?)\s*(?:and\s*)?(\d+)\s*(?:m|min|minutes?)/i.exec(en);
    if (m) x.duration = `${m[1]} h ${m[2]} min`;
    m = /AED\s*([\d,]+(?:\.\d+)?)\s*due/i.exec(en) || /total fee is\s*AED\s*([\d,]+(?:\.\d+)?)/i.exec(en) || /fees?\s*(?:is|:)?\s*AED\s*([\d,]+(?:\.\d+)?)/i.exec(en) || /الرسوم\s*:?\s*([\d.]+)\s*درهم/.exec(en);
    x.amount = m ? Number(m[1].replace(/,/g, '')) : null;
    if (!x.key) x.warn.push('plate not found'); if (!x.link) x.warn.push('no Parkin link');
    if (!x.event_at && !x.pay_by) x.warn.push('no date');
    return x;
  },
  async keyOf(x) {
    // a police message: the same car on the same day is one message (pasted again → "Already sent")
    const base = x.kind === 'police' ? [x.key, 'police', String(x.event_at || '').slice(0, 10)].join('|') : [x.key, x.event_at || '', x.pay_by || '', x.zone, x.amount == null ? '' : x.amount].join('|');
    const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(base));
    return 'PK-' + Array.from(new Uint8Array(h)).slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
  }
};

/* ---------------------------------------------------------------- the Caryaati contracts Excel */
const X = {
  data: null,
  load() { if (X.data) return X.data; try { X.data = JSON.parse(localStorage.getItem(LS) || 'null'); } catch (e) { X.data = null; } return X.data; },
  save(d) { X.data = d; try { localStorage.setItem(LS, JSON.stringify(d)); } catch (e) { /* too big / private mode: kept for this visit */ } },
  dt(v) { // "16-12-2026 11:00" or an Excel date
    if (v == null || v === '') return '';
    if (v instanceof Date) return `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}T${pad(v.getHours())}:${pad(v.getMinutes())}:00`;
    const m = /(\d{1,2})-(\d{1,2})-(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/.exec(String(v)); return m ? `${m[3]}-${pad(m[2])}-${pad(m[1])}T${pad(m[4] || 0)}:${m[5] || '00'}:00` : '';
  },
  async read(file) {
    const XLSX = window.XLSX || await import(ROOT + 'collection-center/js/vendor/sheetjs/xlsx.js');
    const wb = XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: 'array', cellDates: true });
    const ws = wb.Sheets[wb.SheetNames[0]], aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
    const hi = aoa.findIndex(r => r.some(c => /^contract no\.?$/i.test(String(c).trim())) && r.some(c => /plate/i.test(String(c))));
    if (hi < 0) throw new Error('This is not the Caryaati "Rental Contracts" Excel (no "Contract No." / "Vehicle Plate No." columns).');
    const H = aoa[hi].map(c => String(c).trim().toLowerCase()), col = (...names) => { for (const n of names) { const i = H.indexOf(n.toLowerCase()); if (i >= 0) return i; } return -1; };
    const C = { no: col('Contract No.'), cid: col('Customer ID'), name: col('Customer Name'), company: col('Company Name'), mobile: col('Mobile No.'), vehicle: col('Vehicle'), plate: col('Vehicle Plate No.'),
      xv: col('Exchange Vehicle'), xp: col('Exchange Plate No.'), xc: col('Exchange Contract No.'), dep: col('Departure Date/Time'), drop: col('Drop-off Date/Time'), close: col('Closing Date/Time'), status: col('Status'), period: col('Rental Period') };
    if (C.no < 0 || C.plate < 0) throw new Error('The "Contract No." or "Vehicle Plate No." column is missing.');
    const g = (r, i) => (i < 0 ? '' : String(r[i] == null ? '' : r[i]).trim());
    const rows = aoa.slice(hi + 1).filter(r => g(r, C.no) && /\d/.test(g(r, C.no)) && g(r, C.plate)).map(r => {
      const xp = g(r, C.xp), plate = g(r, C.plate);
      return { no: g(r, C.no), cid: g(r, C.cid), name: g(r, C.name), company: g(r, C.company), mobile: g(r, C.mobile), status: g(r, C.status), period: g(r, C.period),
        plate, vehicle: g(r, C.vehicle), xp, xv: g(r, C.xv),
        // the customer's CURRENT car: the exchange car when there is one, otherwise the contract vehicle
        cur: xp || plate, curVehicle: xp ? g(r, C.xv) : g(r, C.vehicle),
        dep: X.dt(r[C.dep]), drop: X.dt(r[C.drop]), close: X.dt(r[C.close]) };
    });
    const head = aoa.slice(0, hi).map(r => r.join(' ')).join('\n');
    const gm = /Generated:\s*(\d{1,2})\/(\d{1,2})\/(\d{4}),?\s*(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?/i.exec(head);
    let generated = '';
    if (gm) { let h = +gm[4]; if (gm[6]) { if (/PM/i.test(gm[6]) && h < 12) h += 12; if (/AM/i.test(gm[6]) && h === 12) h = 0; } generated = `${gm[3]}-${pad(gm[1])}-${pad(gm[2])}T${pad(h)}:${gm[5]}:00`; }
    const section = (/Report Section:\s*([^\n]+)/i.exec(head) || [])[1] || '';
    return { file: file.name, generated, section: section.trim(), imported: nowIso(), rows };
  }
};

/* ---------------------------------------------------------------- who had the car */
function candidates(msg, rows, prs, cust) {
  const t = msg.event_at || msg.pay_by || nowIso(), exact = !!msg.event_at, out = [];
  // PRS rentals: the exact car history (exchanges with their time)
  (prs || []).forEach(a => {
    const ex = a.exchanges || []; let from = a.open_at, to = a.returned_at || a.close_at, plate = a.plate_key, segs = [];
    if (ex.length) { let cur = ex[0].old_plate_key || a.plate_key, start = a.open_at; ex.forEach(e => { segs.push([cur, start, e.at]); cur = e.new_plate_key; start = e.at; }); segs.push([cur, start, a.returned_at || a.close_at]); }
    else segs = [[plate, from, to]];
    segs.filter(sg => sg[0] === msg.key).forEach(sg => {
      const inside = sg[1] <= t && (!sg[2] || (a.status === 'open' && !a.returned_at) || sg[2] >= t);
      out.push({ src: 'prs', id: 'prs-' + a.id, contract: a.agreement_no, name: a.customer, cid: a.caryaati_id ? String(a.caryaati_id) : '', cuId: a.customer_id, mobile: a.mobile, email: a.email,
        vehicle: '', from: sg[1], to: sg[2], role: inside ? 'now' : 'other', rank: inside ? 0 : 5, why: inside ? 'PRS rental — had this car at that time' : 'PRS rental, another time' });
    });
  });
  (rows || []).forEach(r => {
    if (pk(r.cur) === msg.key) {
      const started = !r.dep || r.dep <= t;
      out.push({ src: 'xl', id: 'xl-' + r.no, contract: r.no, name: r.name, cid: r.cid, mobile: r.mobile, company: r.company, vehicle: r.curVehicle, from: r.dep, to: r.drop,
        exchanged: !!r.xp, role: started ? 'now' : 'later', rank: started ? 1 : 4,
        why: started ? (r.xp ? `Current car (exchange) on contract ${r.no}` : `Current car on contract ${r.no}`) : `Contract starts ${dmyhm(r.dep)} — after the parking` });
    } else if (r.xp && pk(r.plate) === msg.key) {
      out.push({ src: 'xl', id: 'xl-' + r.no + '-old', contract: r.no, name: r.name, cid: r.cid, mobile: r.mobile, company: r.company, vehicle: r.vehicle, from: r.dep, to: '',
        role: 'earlier', rank: 3, why: `Earlier car on contract ${r.no} (now drives ${r.xp})` });
    }
  });
  out.sort((a, b) => a.rank - b.rank || String(b.from || '').localeCompare(String(a.from || '')));
  // contact details from the Customers Base
  out.forEach(c => {
    const hit = (cust || []).find(k => (c.cuId && k.id === c.cuId) || (c.cid && String(k.caryaati_id) === c.cid))
      || (cust || []).find(k => c.mobile && k.mobile && String(k.mobile).replace(/\D/g, '').slice(-9) === String(c.mobile).replace(/\D/g, '').slice(-9));
    if (hit) { c.cu = hit; c.cuId = hit.id; c.email = hit.email || c.email || ''; c.mobile = hit.mobile || c.mobile; c.wa = hit.whatsapp || hit.mobile || c.mobile; if (!c.name) c.name = hit.name; }
    else c.wa = c.mobile;
    c.email = U.emailTo ? U.emailTo(c.email || '') : (c.email || '');
  });
  const now = out.filter(c => c.role === 'now');
  return { list: out, pick: now[0] || null, sure: now.length === 1 && (exact || now[0].src === 'prs'), several: now.length > 1, exact };
}

/* ---------------------------------------------------------------- the messages to the customer */
function texts(m, c, sig) {
  if (m.kind === 'police') return policeTexts(m, c, sig);
  const first = firstNames(c && c.name), when = m.event_at ? nice(m.event_at) : '', veh = c && c.vehicle ? `${m.plate} (${c.vehicle})` : m.plate;
  const lines = [
    `📍 Location: ${m.location}`,
    when ? `🕒 Exit: ${when}` : '',
    m.duration ? `⏱ Duration: ${m.duration}` : '',
    m.amount != null ? `💳 Amount due: AED ${amt(m.amount)}` : '',
    m.pay_by ? `📅 Please pay before: ${nice(m.pay_by)}` : ''].filter(Boolean);
  const wa = [`Dear ${first},`, '', 'Greetings from Premium Car Rentals.', '',
    `We have received a parking fee notice from Parkin for your rental vehicle *${veh}*${c && c.contract ? ` (contract ${c.contract})` : ''}:`, '', ...lines, '',
    'To avoid a parking fine, kindly pay the fee directly through the official Parkin link below:', m.link, '',
    'If the fee is not paid in time, the resulting fine will be charged to your rental account as per the rental agreement terms.',
    'If you have already paid, please disregard this message. Thank you!', '',
    sig && sig.text ? sig.text : 'Kind regards,\nPremium Car Rentals'].join('\n');
  const subject = `Parking fee to pay ✦ ${m.plate} ✦ ${m.location}${m.event_at ? ` ✦ ${dmy(m.event_at)}` : ''}${m.amount != null ? ` (AED ${amt(m.amount)})` : ''}`;
  let html = '';
  if (window.RaDocs && window.RaDocs.mailCard) {
    html = window.RaDocs.mailCard({
      first, title: 'Parking fee to pay', amount: m.amount != null ? amt(m.amount) : '',
      amountNote: m.pay_by ? `Please pay before *${nice(m.pay_by)}*` : 'Please pay through the Parkin link below to avoid a fine',
      chip: [m.plate, c && c.vehicle].filter(Boolean).join(' · '),
      intro: [`We have received a parking fee notice from *Parkin* for your rental vehicle *${veh}*. The parking fee has not been paid yet; please find the details below.`],
      cards: [{ title: 'Parkin · parking details', rows: [
        ...(c && c.contract ? [['Rental contract no.', esc(c.contract)]] : []),
        ['Vehicle', esc(veh)], ['Location', esc(m.location)],
        ...(when ? [['Exit date & time', esc(when)]] : []), ...(m.duration ? [['Duration', esc(m.duration)]] : []),
        ...(m.pay_by ? [['Pay before', esc(nice(m.pay_by))]] : [])],
        total: m.amount != null ? ['Amount due', `AED ${amt(m.amount)}`] : null }],
      pay: { url: m.link, label: 'Pay parking on Parkin', note: 'Official Parkin payment page · parkin.ae · paid directly to Parkin' },
      paras: ['To avoid a parking fine, kindly pay the fee directly through the official Parkin link above.',
        'If the fee is not paid in time, the resulting fine will be charged to your rental account as per the rental agreement terms.'],
      note: 'If you have already paid this parking fee, please disregard this e-mail. Questions? Simply reply to this e-mail — we are happy to help.',
      sign: (sig && sig.mail) || { name: 'Accounts Department', title: 'Premium Car Rentals' } });
  }
  const text = wa.replace(/\*/g, '').replace(/[📍🕒⏱💳📅]\s?/gu, '');
  return { wa, subject, html, text };
}

// v102: Dubai Police — "please move your vehicle, it blocks other vehicles"
function policeTexts(m, c, sig) {
  const first = firstNames(c && c.name), plate = m.plateFull || m.plate, veh = c && c.vehicle ? `${plate} (${c.vehicle})` : plate;
  const wa = [`Dear ${first},`, '', '🚨 *Urgent — message from Dubai Police*', '',
    `Dubai Police has informed us that your rental vehicle *${veh}*${c && c.contract ? ` (contract ${c.contract})` : ''} is blocking other vehicles.`, '',
    '*Kindly move the vehicle immediately.*', '',
    'Please also avoid parking this way in future. Dubai Police may issue a fine for obstructing traffic, and any such fine will be charged to your rental account as per the rental agreement terms.',
    'If you have already moved the vehicle, thank you — please disregard this message.', '',
    sig && sig.text ? sig.text : 'Kind regards,\nPremium Car Rentals'].join('\n');
  const subject = `Urgent: please move your vehicle ✦ ${plate} ✦ Dubai Police`;
  let html = '';
  if (window.RaDocs && window.RaDocs.mailCard) {
    html = window.RaDocs.mailCard({
      first, title: 'Please move your vehicle now', amountNote: '*Urgent* — request from Dubai Police',
      chip: [plate, c && c.vehicle].filter(Boolean).join(' · '),
      intro: [`Dubai Police has informed us that your rental vehicle *${veh}* is parked in a way that is *blocking other vehicles*.`],
      cards: [{ title: 'Dubai Police · vehicle blocking others', rows: [
        ...(c && c.contract ? [['Rental contract no.', esc(c.contract)]] : []),
        ['Vehicle', esc(veh)], ['Plate', esc(plate)], ['Request', 'Move the vehicle immediately'],
        ['Message received', esc(nice(m.event_at))]] }],
      paras: ['*Kindly move the vehicle immediately.*',
        'Please also avoid parking this way in future: Dubai Police may issue a fine for obstructing traffic, and any such fine will be charged to your rental account as per the rental agreement terms.'],
      note: 'If you have already moved the vehicle, thank you — please disregard this e-mail. Questions? Simply reply to this e-mail or call us.',
      sign: (sig && sig.mail) || { name: 'Accounts Department', title: 'Premium Car Rentals' } });
  }
  const text = wa.replace(/\*/g, '').replace(/🚨\s?/gu, '');
  return { wa, subject, html, text };
}

/* ---------------------------------------------------------------- e-mail: Outlook (local helper) or .eml */
let logoP = null;
const mailLogo = () => (logoP = logoP || fetch(Brand.pcr).then(r => (r.ok ? r.arrayBuffer() : null)).then(b => {
  if (!b) return []; const u = new Uint8Array(b); let t = ''; for (let k = 0; k < u.length; k += 0x8000) t += String.fromCharCode.apply(null, u.subarray(k, k + 0x8000));
  return [{ cid: 'pcrlogo', mime: 'image/png', name: 'pcr_logo.png', b64: btoa(t) }];
}).catch(() => []));
async function openEml(mail) {
  const eml = window.RaDocs.eml({ to: mail.to, cc: [], subject: mail.subject, html: mail.html, text: mail.text }, await mailLogo(), []);
  const name = `${mail.subject}`.replace(/[\\/:*?"<>|✦]/g, '_').replace(/_+/g, '_').slice(0, 90) + '.eml', blob = new Blob([eml], { type: 'message/rfc822' });
  let opened = false; try { const r = await fetch('http://127.0.0.1:8765/open?name=' + encodeURIComponent(name), { method: 'POST', body: blob }); opened = r.ok; } catch (e) { opened = false; }
  if (!opened) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); }
  return opened;
}
const waNo = n => { let d = String(n || '').replace(/\D/g, ''); if (/^0\d{9}$/.test(d)) d = '971' + d.slice(1); if (/^5\d{8}$/.test(d)) d = '971' + d; return d; };

/* ---------------------------------------------------------------- the page */
const S = { el: null, user: null, msgs: [], sent: new Map(), filter: 'all', tab: 'messages', hist: null, sig: null, busy: false };
const libs = async () => {
  if (!window.RaDocs) await Libs.script(ROOT + 'rentals/docs.js' + VQ);
  if (!window.PCRMailSig) await Libs.script(ROOT + 'assets/js/mail-signature.js' + VQ);
};
async function signature() {
  const Sig = window.PCRMailSig; if (!Sig) return null;
  const p = await Sig.ensure(); if (!p) return null;
  return (S.sig = { mail: Sig.sign(p), text: Sig.text(p) });
}

function render(el, user) {
  S.el = el; S.user = user;
  el.innerHTML = PCRAed.mark(`<div class="pk-wrap">
    <div class="pk-tabs" role="tablist"><button type="button" data-pt="messages" class="${S.tab === 'messages' ? 'on' : ''}">${icon('send')}Messages</button><button type="button" data-pt="history" class="${S.tab === 'history' ? 'on' : ''}">${icon('history')}Sent history</button></div>
    <div data-pp="messages" ${S.tab === 'messages' ? '' : 'hidden'}>
      <div class="pk-top">
        <div class="card pk-step" id="pkXl"></div>
        <div class="card pk-step">
          <div class="pk-sh"><span class="pk-n">2</span><div><b>Parkin &amp; Dubai Police messages</b><small>Paste one or many SMS (Parkin pay-later, Dubai Police “move your vehicle”) — or open a .txt file</small></div></div>
          <textarea class="input pk-ta" id="pkText" placeholder="Paste the messages here, one or many, as they come: Parkin (each ends with its parkin.ae link) and Dubai Police “please move your vehicle (81457 Y DXB)…”"></textarea>
          <div class="pk-acts"><label class="btn btn-sm">${icon('upload')}Open .txt<input type="file" accept=".txt,text/plain" id="pkTxt" hidden></label>
            <button class="btn btn-sm ghost" id="pkClear">${icon('x')}Clear</button><span class="spacer"></span>
            <button class="btn btn-primary" id="pkRead">${icon('search')}Find the customers</button></div>
        </div>
      </div>
      <div id="pkRes"></div>
    </div>
    <div data-pp="history" ${S.tab === 'history' ? '' : 'hidden'}><div id="pkHist"></div></div>
  </div>`);
  drawXl();
  el.onclick = onClick; el.onchange = onChange;
  $('#pkText', el).addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); readMsgs(); } });
  if (S.msgs.length) drawRes();
  if (S.tab === 'history') loadHist();
}
function drawXl() {
  const box = $('#pkXl', S.el), d = X.load();
  const age = d && d.generated ? Math.round((Date.now() - new Date(d.generated).getTime()) / 36e5) : null;
  box.innerHTML = PCRAed.mark(`<div class="pk-sh"><span class="pk-n ${d ? 'ok' : ''}">${d ? icon('check') : '1'}</span><div><b>Active contracts (Caryaati Excel)</b><small>Rental Contracts › Active Contracts — the current car is the exchange car, else the vehicle</small></div></div>
    <label class="pk-drop" id="pkDrop">${d ? `${icon('xls')}<span><b>${esc(d.file)}</b><small>${U.int(d.rows.length)} contracts${d.generated ? ` · generated ${esc(dmyhm(d.generated))}` : ''} · imported ${esc(dmyhm(d.imported))}</small></span><em>Import a newer one</em>`
      : `${icon('upload')}<span><b>Drop the Excel here or click to choose</b><small>Rental_Contracts_Active_Contracts_….xlsx</small></span>`}<input type="file" accept=".xlsx,.xls" id="pkXlIn" hidden></label>
    ${d && age != null && age > 30 ? `<p class="pk-warn">${icon('alert')}This Excel is ${age > 48 ? Math.round(age / 24) + ' days' : age + ' hours'} old — import today's report so new rentals and car exchanges are known.</p>` : ''}`);
  const dz = $('#pkDrop', box);
  dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('over'); });
  dz.addEventListener('dragleave', () => dz.classList.remove('over'));
  dz.addEventListener('drop', e => { e.preventDefault(); dz.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) importXl(f); });
}
async function importXl(f) {
  try { const d = await X.read(f); X.save(d); drawXl(); Toast.ok(`${U.int(d.rows.length)} contracts imported`, d.generated ? `Report generated ${dmyhm(d.generated)}` : f.name); if (S.msgs.length) await match(); }
  catch (e) { Toast.err('Excel not read', e.message); }
}
async function readMsgs() {
  const txt = $('#pkText', S.el).value;
  const parts = P.split(txt); if (!parts.length) return Toast.warn('No Parkin or Dubai Police message found', 'Paste the SMS text — Parkin messages have their parkin.ae link; Dubai Police messages say “please move your vehicle (plate)”.');
  const msgs = parts.map(P.read);
  for (const m of msgs) m.msg_key = await P.keyOf(m);
  const seen = new Set(); msgs.forEach(m => { m.dup = seen.has(m.msg_key); seen.add(m.msg_key); });
  S.msgs = msgs; S.filter = 'all';
  await match();
}
async function match() {
  const btn = $('#pkRead', S.el); if (btn) { btn.disabled = true; btn.innerHTML = '<span class="tl-spin"></span>Finding…'; }
  try {
    if (!X.load()) Toast.warn('Import the contracts Excel first', 'Without it only PRS rentals can be found.');
    const rows = (X.load() || {}).rows || [];
    const keys = [...new Set(S.msgs.map(m => m.key).filter(Boolean))];
    const xlHits = rows.filter(r => keys.includes(pk(r.cur)) || (r.xp && keys.includes(pk(r.plate))));
    const r = await API.call('tb_parking_lookup', { p_customer_ids: [...new Set(xlHits.map(x => x.cid).filter(Boolean))], p_mobiles: [...new Set(xlHits.map(x => x.mobile).filter(Boolean))],
      p_plates: keys, p_keys: S.msgs.map(m => m.msg_key) });
    // PRS customers' contact details too
    S.sent = new Map((r.sent || []).map(x => [x.msg_key, x]));
    S.msgs.forEach(m => { m.m = candidates(m, rows, (r.agreements || []), r.customers || []); if (!m.choice || !m.m.list.find(c => c.id === m.choice.id)) m.choice = m.m.pick; });
    drawRes();
  } catch (e) { Toast.err('Could not look up the customers', e.message); }
  finally { const b = $('#pkRead', S.el); if (b) { b.disabled = false; b.innerHTML = PCRAed.mark(`${icon('search')}Find the customers`); } }
}
const stateOf = m => m.dup ? 'dup' : S.sent.get(m.msg_key) ? 'sent' : !m.choice ? 'none' : 'new';
function drawRes() {
  const box = $('#pkRes', S.el); if (!box) return;
  const n = k => S.msgs.filter(m => k === 'all' || stateOf(m) === k).length;
  const F = [['all', 'All'], ['new', 'To send'], ['sent', 'Already sent'], ['none', 'No customer found'], ['dup', 'Repeated']];
  const list = S.msgs.map((m, i) => [m, i]).filter(([m]) => S.filter === 'all' || stateOf(m) === S.filter);
  const toMail = S.msgs.filter(m => stateOf(m) === 'new' && m.choice && /@/.test(m.choice.email || ''));
  box.innerHTML = PCRAed.mark(`<div class="card pk-res">
    <div class="pk-resh"><div class="pk-sh"><span class="pk-n">3</span><div><b>${S.msgs.length} message${S.msgs.length === 1 ? '' : 's'}</b><small>Check the customer, then send by e-mail or WhatsApp — every message sent is recorded</small></div></div>
      <div class="filter-chips">${F.map(([k, l]) => n(k) || k === 'all' ? `<button class="fchip ${S.filter === k ? 'active' : ''}" data-pf="${k}">${l}<i>${n(k)}</i></button>` : '').join('')}</div>
      <span class="spacer"></span>${toMail.length ? `<button class="btn btn-sm btn-primary" data-pall title="Opens every e-mail still to send together — one per customer">${icon('mail')}Send all e-mails at once (${toMail.length})</button>` : ''}</div>
    <div class="pk-list">${list.map(([m, i]) => row(m, i)).join('') || '<p class="muted pk-empty">Nothing in this list.</p>'}</div></div>`);
}
function row(m, i) {
  const c = m.choice, st = stateOf(m), sent = S.sent.get(m.msg_key);
  const others = m.m ? m.m.list.filter(x => !c || x.id !== c.id) : [];
  const badge = { new: `<span class="chip sm t-sky">To send</span>`, sent: `<span class="chip sm t-green">${icon('check')}Already sent</span>`, none: `<span class="chip sm t-rose">No customer found</span>`, dup: `<span class="chip sm t-slate">Repeated in this paste</span>` }[st];
  const sentTxt = sent ? [sent.email_at ? `e-mail ${esc(U.fmtTS(sent.email_at))} by ${esc(sent.email_by || '')}${sent.email_count > 1 ? ` (${sent.email_count}×)` : ''}` : '', sent.wa_at ? `WhatsApp ${esc(U.fmtTS(sent.wa_at))} by ${esc(sent.wa_by || '')}${sent.wa_count > 1 ? ` (${sent.wa_count}×)` : ''}` : ''].filter(Boolean).join(' · ') : '';
  const conf = !c ? '' : m.m.several ? `<span class="chip sm t-amber" title="Several contracts have this car — the exchange date is not in the Excel">${icon('alert')}Check — ${m.m.list.filter(x => x.role === 'now').length} contracts</span>` : c.src === 'prs' ? '<span class="chip sm t-green plain">PRS rental</span>' : '';
  return `<div class="pk-row ${st}" data-i="${i}">
    <div class="pk-msg">
      <div class="pk-plate"><span class="pk-plt">${esc(m.plate || '—')}</span>${m.kind === 'police' ? `<span class="chip sm t-rose pk-pol">${icon('alert')}Dubai Police</span>` : m.amount != null ? `<b>${PCRAed.amt(esc(amt(m.amount)))}</b>` : '<small class="muted">amount on the link</small>'}</div>
      <div class="pk-where"><b>${esc(m.kind === 'police' ? 'Move the vehicle — it blocks other vehicles' : m.location)}</b><small>${m.kind === 'police' ? `${esc(m.plateFull || '')} · pasted ${esc(nice(m.event_at))} — the renter at this moment` : m.event_at ? esc(nice(m.event_at)) : ''}${m.duration ? ` · ${esc(m.duration)}` : ''}${m.pay_by ? `${m.event_at ? ' · ' : ''}pay before ${esc(nice(m.pay_by))}` : ''}</small>
        ${m.warn.length ? `<small class="pk-wtxt">${icon('alert')}${esc(m.warn.join(' · '))}</small>` : ''}
        <span class="pk-tools">${m.link ? `<a href="${esc(m.link)}" target="_blank" rel="noopener" title="Open the Parkin page">${icon('external')}Parkin link</a>` : ''}<button type="button" data-pa="raw">${icon('doc')}SMS</button></span></div>
    </div>
    <div class="pk-cust">${c ? `<b>${esc(titleName(c.name))}</b>${conf}
        <small>${c.contract ? `Contract ${esc(c.contract)}` : ''}${c.vehicle ? ` · ${esc(c.vehicle)}` : ''}${c.company ? ` · ${esc(c.company)}` : ''}</small>
        <small class="pk-contact">${c.wa || c.mobile ? `${icon('phone')}${window.PCR.Contact.phone(c.wa).ok || window.PCR.Contact.phone(c.mobile).ok ? esc(window.PCR.Contact.show(window.PCR.Contact.phone(c.wa).ok ? c.wa : window.PCR.Contact.phone(c.mobile).num)) : `<span class="ct-wrongtxt" title="Wrong number — press WhatsApp to correct it">${window.PCR.Contact.html(c.mobile || c.wa)}</span>`}` : `<span class="pk-miss">no mobile</span>`} ${c.email ? `${icon('mail')}${esc(c.email)}` : `<span class="pk-miss">no e-mail</span>`}${c.cu ? '' : ' <span class="chip sm t-slate plain" title="Not in the Customers Base — mobile from the Excel">Excel only</span>'}</small>
        <small class="muted">${esc(c.why || '')}</small>`
      : `<b class="pk-miss">No rental found for ${esc(m.plate || 'this plate')}</b><small class="muted">${X.load() ? 'Not a current car in the Excel and not in the PRS rentals.' : 'Import the contracts Excel.'}</small>`}
      ${others.length || !c ? `<button type="button" class="btn btn-xs ghost" data-pa="pick">${icon('people')}${c ? `Other customer (${others.length})` : 'Choose the customer'}</button>` : ''}
    </div>
    <div class="pk-st">${badge}${sentTxt ? `<small>${sentTxt}</small>` : ''}${sent && sent.note ? `<small class="pk-note">${icon('note')}${esc(sent.note)}</small>` : ''}</div>
    <div class="pk-act">
      <button class="btn btn-sm ${st === 'new' ? 'btn-primary' : ''}" data-pa="email" ${c && /@/.test(c.email || '') ? '' : 'disabled title="No e-mail address"'}>${icon('mail')}${sent && sent.email_at ? 'E-mail again' : 'E-mail'}</button>
      <button class="btn btn-sm pk-wa" data-pa="wa" ${c ? '' : 'disabled'}>${icon('whatsapp')}${sent && sent.wa_at ? 'Again' : 'WhatsApp'}</button>
      <button class="icon-btn sm ghost" data-pa="more" title="Copy the message · note">${icon('more')}</button>
    </div></div>`;
}
async function send(m, ch, o = {}) {
  const c = m.choice; if (!c) return;
  const sent = S.sent.get(m.msg_key);
  if (!o.noAsk && sent && (ch === 'email' ? sent.email_at : sent.wa_at) && !(await Modal.confirm('Send again?', `This message was already sent by ${ch === 'email' ? 'e-mail' : 'WhatsApp'} on ${esc(U.fmtTS(ch === 'email' ? sent.email_at : sent.wa_at))} by ${esc(ch === 'email' ? sent.email_by : sent.wa_by)}. Send it once more?`, 'Send again'))) return;
  if (m.dup) return Toast.warn('Repeated message', 'The same message is in the list twice — send the first one.');
  await libs();
  const sig = S.sig || await signature(); if (!sig) return;
  const t = texts(m, c, sig), CT = window.PCR.Contact, who = { number: CT.phone(c.wa).ok ? c.wa : c.mobile || c.wa, customerId: c.cuId, name: c.name, email: c.email, where: 'Parking messages' };
  if (ch === 'wa') {
    const num = await CT.whatsapp(who); if (!num) return; c.wa = num;   // v118: a wrong number is corrected first
    CT.open(num, t.wa);
  } else {
    if (!o.quiet) { const a = await CT.email(who); if (!a) return; c.email = a; }
    const opened = await openEml({ to: c.email, subject: t.subject, html: t.html, text: t.text });
    if (o.quiet) o.opened = opened; else Toast.ok(opened ? 'The e-mail is open in Outlook' : 'The e-mail was downloaded (.eml) — open it to send', 'Check it and press Send.');
  }
  try {
    const r = await API.call('tb_parking_mark', { p_channel: ch === 'wa' ? 'whatsapp' : 'email', p_data: { msg_key: m.msg_key, plate: m.plate, plate_key: m.key, location: m.location, event_at: m.event_at || '', pay_by: m.pay_by || '',
      amount: m.amount == null ? '' : m.amount, duration: m.duration || '', link: m.link, raw: m.raw, contract_no: c.contract || '', customer_ref: c.cid || '', customer_id: c.cuId || '',
      customer_name: c.name || '', email: c.email || '', mobile: String(c.wa || c.mobile || '') } });
    S.sent.set(m.msg_key, r); S.hist = null; if (!o.noRedraw) drawRes();
    return r;
  } catch (e) { Toast.err('Sent, but not recorded', e.message); }
}
async function emailAll() {
  const list = S.msgs.filter(m => stateOf(m) === 'new' && m.choice && /@/.test(m.choice.email || ''));
  if (!list.length) return;
  if (!(await Modal.confirm(`Open ${list.length} e-mail${list.length === 1 ? '' : 's'} at once?`, `All ${list.length} e-mails open together in Outlook (or download as .eml files) — one per customer, each with its own Parkin link. Check them and press Send. Each one is recorded as sent.`, `Open ${list.length} e-mail${list.length === 1 ? '' : 's'}`))) return;
  await libs(); const sig = S.sig || await signature(); if (!sig) return;
  const btn = $('[data-pall]', S.el); if (btn) { btn.disabled = true; btn.textContent = 'Opening…'; }
  const o = { quiet: true, noAsk: true, noRedraw: true }; let ok = 0, inOutlook = 0;
  // all at once: every e-mail is prepared and opened together (no wait between them)
  const res = await Promise.all(list.map(async m => { const x = { ...o }; const r = await send(m, 'email', x).catch(() => null); return { r, opened: x.opened }; }));
  res.forEach(x => { if (x.r) ok++; if (x.opened) inOutlook++; });
  drawRes();
  if (inOutlook) Toast.ok(`${inOutlook} e-mail${inOutlook === 1 ? ' is' : 's are'} open in Outlook`, `Check each one and press Send.${ok < list.length ? ` ${list.length - ok} could not be recorded.` : ''}`);
  else Toast.ok(`${list.length} e-mails downloaded (.eml)`, 'Open them to send. If the browser asks, allow PRS to download several files.');
}
/* Sent history → send the same message again (e-mail or WhatsApp), from what was recorded */
async function resend(id, ch) {
  const r = (S.hist || []).find(x => String(x.id) === String(id)); if (!r) return;
  const live = S.msgs.find(x => x.msg_key === r.msg_key);   // the same message in today's import (has the vehicle name)
  const m = { msg_key: r.msg_key, plate: r.plate, key: r.plate_key, location: r.location, kind: /^Dubai Police/.test(r.location || '') ? 'police' : '', event_at: r.event_at || '', pay_by: r.pay_by || '', amount: r.amount == null ? null : Number(r.amount),
    duration: r.duration || '', link: r.link, raw: r.raw || '',
    choice: { name: r.customer_name, email: r.email, mobile: r.mobile, wa: r.mobile, contract: r.contract_no, cid: r.customer_ref, cuId: r.customer_id || '',
      vehicle: live && live.choice && live.choice.contract === r.contract_no ? live.choice.vehicle : '' } };
  const when = ch === 'email' ? r.email_at : r.wa_at;
  if (!(await Modal.confirm(`${when ? 'Resend' : 'Send'} by ${ch === 'email' ? 'e-mail' : 'WhatsApp'}?`,
    `${esc(titleName(r.customer_name))} · ${esc(r.plate)} · ${esc(r.location)}${when ? ` — last sent by ${ch === 'email' ? 'e-mail' : 'WhatsApp'} on ${esc(U.fmtTS(when))}${(ch === 'email' ? r.email_count : r.wa_count) > 1 ? ` (${ch === 'email' ? r.email_count : r.wa_count}×)` : ''}` : ''}.`, when ? 'Resend' : 'Send'))) return;
  const saved = await send(m, ch === 'email' ? 'email' : 'wa', { noAsk: true, noRedraw: !S.msgs.length });
  if (saved) { S.hist = null; loadHist(true); }
}
function pickDialog(m) {
  const L = m.m ? m.m.list : [];
  Modal.open({ title: `${icon('people')} Who had ${esc(m.plate)}?`, size: 'wide', sub: `${esc(m.location)}${m.event_at ? ' · ' + esc(nice(m.event_at)) : ''}`,
    body: `${L.length ? `<div class="pk-picks">${L.map((c, k) => `<button type="button" class="pk-pick ${m.choice && m.choice.id === c.id ? 'on' : ''}" data-k="${k}"><b>${esc(titleName(c.name))}</b>
        <small>${c.contract ? 'Contract ' + esc(c.contract) : ''}${c.from ? ` · from ${esc(dmyhm(c.from))}` : ''}${c.to ? ` to ${esc(dmyhm(c.to))}` : ''}</small><small class="muted">${esc(c.why || '')}</small>
        <small>${c.mobile ? '+' + esc(String(c.mobile).replace(/\D/g, '')) : 'no mobile'} · ${c.email ? esc(c.email) : 'no e-mail'}</small></button>`).join('')}</div>` : ''}
      <label class="tl-search mt">${icon('search')}<input id="pkQ" type="search" placeholder="Or search the Customers Base — name, mobile, Emirates ID…" autocomplete="off"></label><div id="pkQres" class="pk-picks"></div>`,
    foot: '<button class="btn" data-close>Close</button>',
    onOpen: md => {
      const choose = c => { m.choice = c; Modal.close(); drawRes(); };
      md.addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) choose(L[+b.dataset.k]); const s = e.target.closest('[data-cs]'); if (s) choose(md._res[+s.dataset.cs]); });
      let t = null; $('#pkQ', md).addEventListener('input', e => { clearTimeout(t); const q = e.target.value.trim(); t = setTimeout(async () => {
        if (q.length < 2) { $('#pkQres', md).innerHTML = ''; return; }
        try { const r = await API.call('cu_search', { p_q: q, p_limit: 8 }); md._res = (r.customers || []).map(x => ({ id: 'cu-' + x.id, src: 'cu', name: x.name, cuId: x.id, cid: x.caryaati_id ? String(x.caryaati_id) : '', mobile: x.mobile, wa: x.mobile, email: U.emailTo ? U.emailTo(x.email || '') : x.email, cu: x, why: 'Chosen from the Customers Base' }));
          $('#pkQres', md).innerHTML = PCRAed.mark(md._res.map((c, k) => `<button type="button" class="pk-pick" data-cs="${k}"><b>${esc(titleName(c.name))}</b><small>${c.mobile ? '+' + esc(c.mobile) : 'no mobile'} · ${c.email ? esc(c.email) : 'no e-mail'}</small></button>`).join('') || '<p class="muted small">No customer found.</p>'); }
        catch (err) { $('#pkQres', md).innerHTML = PCRAed.mark(`<p class="muted small">${esc(err.message)}</p>`); }
      }, 220); });
    } });
}
async function moreMenu(m) {
  await libs();
  const t = texts(m, m.choice, S.sig || null), sent = S.sent.get(m.msg_key);
  Modal.open({ title: `${icon('send')} Message · ${esc(m.plate)}`, size: 'wide', sub: m.choice ? esc(titleName(m.choice.name)) : 'No customer chosen',
    body: `<div class="pk-prev"><div><b>WhatsApp / SMS text</b><textarea class="input" readonly rows="14">${esc(t.wa)}</textarea><button class="btn btn-sm" data-cp="wa">${icon('copy')}Copy text</button></div>
      <div><b>Parkin message</b><textarea class="input" readonly rows="14">${esc(m.raw)}</textarea></div></div>
      ${sent ? `<label class="field mt"><span>Note on this message (e.g. customer paid, not our car)</span><input class="input" id="pkNote" value="${esc(sent.note || '')}"></label>` : '<p class="muted small mt">A note can be added once the message is sent.</p>'}`,
    foot: `<button class="btn" data-close>Close</button>${sent ? '<button class="btn btn-primary" id="pkNoteSave">Save note</button>' : ''}`,
    onOpen: md => {
      md.addEventListener('click', async e => { if (e.target.closest('[data-cp]')) { try { await navigator.clipboard.writeText(t.wa); Toast.ok('Copied'); } catch (err) { Toast.warn('Copy not allowed', 'Select the text and press Ctrl+C.'); } } });
      const sv = $('#pkNoteSave', md); if (sv) sv.onclick = async () => { try { const r = await API.call('tb_parking_note', { p_key: m.msg_key, p_note: $('#pkNote', md).value }); S.sent.set(m.msg_key, r); S.hist = null; Modal.close(); drawRes(); Toast.ok('Note saved'); } catch (err) { Toast.err(err.message); } };
    } });
}
const shortTS = v => { if (!v) return ''; const d = new Date(v); return `${d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`; };
async function loadHist(fresh) {
  const box = $('#pkHist', S.el); if (!box) return;
  if (!S.hist || fresh) { box.innerHTML = PCRAed.mark(window.PCR.Skel ? `<div class="card">${window.PCR.Skel.table(8)}</div>` : ''); try { S.hist = await API.call('tb_parking_list', { p_limit: 500 }); } catch (e) { box.innerHTML = PCRAed.mark(`<div class="card empty-state"><h3>History not available</h3><p>${esc(e.message)}</p></div>`); return; } }
  const t = new window.PCR.DataTable(box, { title: 'Parking messages sent', exportName: 'parking_messages', rowKey: r => r.id, pageSize: 50, search: true, canExport: true, sort: { key: 'last_at', dir: 'desc' },
    columns: [
      { key: 'last_at', label: 'Last sent', type: 'date', dt: true, html: r => `<span class="nowrap" title="${esc(U.fmtTS(r.last_at))}">${esc(shortTS(r.last_at))}</span>` },
      { key: 'plate', label: 'Plate', html: r => `<span class="pk-plt">${esc(r.plate)}</span>` },
      { key: 'location', label: 'Parking', html: r => `<b>${esc(r.location)}</b><span class="cell-sub">${esc(r.event_at ? nice(r.event_at) : r.pay_by ? 'pay before ' + nice(r.pay_by) : '')}${r.link ? ` · <a href="${esc(r.link)}" target="_blank" rel="noopener">Parkin link</a>` : ''}</span>` },
      { key: 'amount', label: 'AED', align: 'right', numeric: true, html: r => r.amount == null ? '—' : esc(amt(r.amount)) },
      { key: 'customer_name', label: 'Customer', html: r => `<b>${esc(titleName(r.customer_name))}</b><span class="cell-sub pk-hcust">${esc([r.contract_no ? 'Contract ' + r.contract_no : '', r.email, r.mobile ? '+' + r.mobile.replace(/\D/g, '') : ''].filter(Boolean).join(' · '))}</span>` },
      { key: 'email_at', label: 'E-mail', html: r => r.email_at ? `<span class="nowrap" title="${esc(U.fmtTS(r.email_at))}">${esc(shortTS(r.email_at))}</span><span class="cell-sub">${esc(r.email_by || '')}${r.email_count > 1 ? ` · ${r.email_count}×` : ''}</span>` : '<span class="muted">—</span>' },
      { key: 'wa_at', label: 'WhatsApp', html: r => r.wa_at ? `<span class="nowrap" title="${esc(U.fmtTS(r.wa_at))}">${esc(shortTS(r.wa_at))}</span><span class="cell-sub">${esc(r.wa_by || '')}${r.wa_count > 1 ? ` · ${r.wa_count}×` : ''}</span>` : '<span class="muted">—</span>' },
      { key: 'note', label: 'Note', html: r => r.note ? `<span class="pk-hnote">${esc(r.note)}</span>` : '' },
      { key: 'resend', label: 'Resend', sortable: false, export: false, html: r => `<span class="pk-resend">
        <button type="button" class="icon-btn sm" data-ph="email" data-id="${esc(r.id)}" aria-label="Resend by e-mail" ${/@/.test(r.email || '') ? `title="${r.email_at ? 'Resend' : 'Send'} by e-mail to ${esc(r.email)}"` : 'disabled title="No e-mail address"'}>${icon('mail')}</button>
        <button type="button" class="icon-btn sm pk-wa" data-ph="wa" data-id="${esc(r.id)}" aria-label="Resend by WhatsApp" ${waNo(r.mobile).length >= 9 ? `title="${r.wa_at ? 'Resend' : 'Send'} by WhatsApp to +${esc(waNo(r.mobile))}"` : 'disabled title="No mobile number"'}>${icon('whatsapp')}</button></span>` }] });
  t.setRows(S.hist || []);
}
async function onClick(e) {
  const el = S.el;
  const tb = e.target.closest('[data-pt]'); if (tb) { S.tab = tb.dataset.pt; $$('[data-pt]', el).forEach(b => b.classList.toggle('on', b === tb)); $$('[data-pp]', el).forEach(p => { p.hidden = p.dataset.pp !== S.tab; }); if (S.tab === 'history') loadHist(); return; }
  if (e.target.closest('#pkRead')) return readMsgs();
  if (e.target.closest('#pkClear')) { $('#pkText', el).value = ''; S.msgs = []; $('#pkRes', el).innerHTML = ''; return; }
  const f = e.target.closest('[data-pf]'); if (f) { S.filter = f.dataset.pf; drawRes(); return; }
  if (e.target.closest('[data-pall]')) return emailAll();
  const h = e.target.closest('[data-ph]'); if (h) { try { await resend(h.dataset.id, h.dataset.ph); } catch (err) { Toast.err(err.message); } return; }
  const a = e.target.closest('[data-pa]'); if (!a) return;
  const m = S.msgs[+a.closest('[data-i]').dataset.i]; if (!m) return;
  const k = a.dataset.pa;
  try {
    if (k === 'email') await send(m, 'email');
    if (k === 'wa') await send(m, 'wa');
    if (k === 'pick') pickDialog(m);
    if (k === 'more' || k === 'raw') await moreMenu(m);
  } catch (err) { Toast.err(err.message); }
}
function onChange(e) {
  if (e.target.id === 'pkXlIn' && e.target.files[0]) { importXl(e.target.files[0]); e.target.value = ''; }
  if (e.target.id === 'pkTxt' && e.target.files[0]) { const f = e.target.files[0]; e.target.value = ''; f.text().then(t => { $('#pkText', S.el).value = t; readMsgs(); }); }
}

window.PCRParking = { render, P, X, candidates, texts };
})();
