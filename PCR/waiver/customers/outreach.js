/* =====================================================================
   PRS · Customers Base · Outreach (customers/outreach.js, v48)
   ---------------------------------------------------------------------
   #/reminders      document reminders (Emirates ID / UAE licence for residents,
                    passport / international licence for tourists): expired or
                    expiring, customers with an ACTIVE rental first
   #/campaigns      offers (limited time, with an end date) and seasonal greetings
                    to a chosen audience — mostly customers WITHOUT an active rental
   #/rental-check   Caryaati "Contract Details" report → which customers have a
                    rental open there (kept apart: cu.ext_contracts, read only)
   Every e-mail uses the same layout as the refund / rental e-mails (RaDocs.mailCard,
   original PCR logo inline). E-mails open in Outlook (or download as .eml) for a
   person to check and send; WhatsApp opens wa.me with the text ready. Every
   message is logged (cu.messages). Database: migrations/SQL_026.sql.
   v140: offers and greetings use the design of mail-design.js. The New Year e-mail can carry a free rental day (switch):
   every customer gets a personal link to /gift/, the request arrives in #/free-days and in the notifications, a person
   enters the rental period (from Caryaati) and sends the confirmation. Database: SQL_103.sql.
   ===================================================================== */
(function (global) {
'use strict';
if (global.PCR_CUSTOMERS_EMBED || !global.PCRCustomers) return;
const { U, API, $, $$, icon, Toast, Modal, DataTable, Exporter, Libs, Brand, Files } = global.PCR;
const M = global.PCRCustomers, S = M.S, esc = U.esc;
const D = () => global.RaDocs;

/* ------------------------------ shared ------------------------------ */
// the button of offers and greetings opens the official website; an address of the new website that was saved before is not used (owner, 31 Dec 2026)
const BOOK = 'https://www.pcr.ae', bookLink = () => { try { const v = localStorage.getItem('cu_book_link') || ''; return /^https?:\/\//.test(v) && !/triplem\.vip/i.test(v) ? v : BOOK; } catch (e) { return BOOK; } };
const O = { stats: null, statsAt: 0, mail: null, offers: null, logo: null };
const DAY = 864e5;
const todayD = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const pd = v => { if (!v) return null; const d = new Date(String(v).slice(0, 10) + 'T00:00:00'); return isNaN(d) ? null : d; };
const daysTo = v => { const d = pd(v); return d ? Math.round((d - todayD()) / DAY) : null; };
const fmtD = v => { const d = pd(v); return d ? D().d8(String(v).slice(0, 10)) : ''; };
const longD = v => { const d = pd(v); return d ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : ''; };
const firstName = n => String(n || 'Customer').toLowerCase().replace(/(^|\s)\S/g, m => m.toUpperCase()).split(' ').slice(0, 2).join(' ');
const CT = global.PCR.Contact;   // v118: wrong numbers are shown and corrected
const waOf = c => { const w = CT.phone(c.whatsapp), m = CT.phone(c.mobile); return w.ok ? w.num : m.ok ? m.num : String(c.whatsapp || c.mobile || '').replace(/\D/g, ''); };
const waAsk = c => CT.whatsapp({ number: waOf(c), customerId: c.id, name: c.name, email: c.email, where: 'Customers Base' }).then(n => { if (n) c.whatsapp = n; return n; });
const NOMAIL = /^(a+@a+\.com|no[_.-]?e?mail@.*)$/i;   // placeholders typed in Caryaati when there is no address
const hasMail = c => /@/.test(c.email || '') && !NOMAIL.test(String(c.email).trim());
const ago = v => { if (!v) return ''; const d = Math.floor((Date.now() - new Date(v)) / DAY); return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d < 31 ? d + ' days ago' : d < 365 ? Math.round(d / 30) + ' months ago' : Math.round(d / 365) + ' years ago'; };
const canEdit = () => M.canC('edit');

async function loadStats(force) {
  if (O.stats && !force && Date.now() - O.statsAt < 120000) return O.stats;
  if (O.statsP && !force) return O.statsP;            // one request shared by everyone asking at the same time
  O.statsP = loadStats0().finally(() => { O.statsP = null; });
  return O.statsP;
}
async function loadStats0() {
  const map = new Map();
  try {
    (await API.call('cu_rental_stats')).forEach(a => map.set(a[0], { active: a[1], ref: a[2], until: a[3], last: a[4], n: a[5], mo: a[6], wk: a[7], dy: a[8], msgAt: a[9], msgTpl: a[10], src: a[11] }));
  } catch (e) { Toast.err('Rental information could not be loaded', e.message); }
  O.stats = map; O.statsAt = Date.now();
  return map;
}
const st = c => (O.stats && O.stats.get(c.id)) || { active: false, n: 0, mo: 0, wk: 0, dy: 0 };
async function mailSettings() { if (!O.mail) { try { O.mail = await API.call('cu_mail_settings'); } catch (e) { O.mail = { from: 'Premium Car Rentals DMCC <contact@pcr.ae>', sign_name: 'Customer Care', sign_title: 'Premium Car Rentals DMCC' }; } } return O.mail; }
async function loadOffers(force) { if (!O.offers || force) { try { O.offers = await API.call('cu_offers'); } catch (e) { O.offers = []; } } return O.offers; }
async function mailLogo() {
  if (O.logo) return O.logo;
  try { const b = new Uint8Array(await (await fetch(Brand.pcr)).arrayBuffer()); let t = ''; for (let k = 0; k < b.length; k += 0x8000) t += String.fromCharCode.apply(null, b.subarray(k, k + 0x8000));
    O.logo = [{ cid: 'pcrlogo', mime: 'image/png', name: 'pcr_logo.png', b64: btoa(t) }]; } catch (e) { O.logo = []; }
  return O.logo;
}
function saveBlob(blob, name) { const x = document.createElement('a'); x.href = URL.createObjectURL(blob); x.download = name; document.body.appendChild(x); x.click(); x.remove(); setTimeout(() => URL.revokeObjectURL(x.href), 60000); }
// opens the e-mail in Outlook through the local helper, or downloads the .eml
async function openEml(m) {
  const s = await mailSettings(), inline = m.inline || await mailLogo();
  if (m.to && !CT.mail(m.to).ok) { const a = await CT.email({ email: m.to, customerId: m.customerId, name: m.who, where: 'Customers Base' }); if (a) m.to = a; }
  const eml = D().eml({ from: s.from, to: m.to || '', cc: m.cc || [], subject: m.subject, html: m.html, text: m.text }, inline, []);
  const bcc = m.bcc && m.bcc.length ? eml.replace('MIME-Version: 1.0', 'Bcc: ' + m.bcc.map(U.emailTo).filter(Boolean).join(', ') + '\r\nMIME-Version: 1.0') : eml;
  const name = String(m.name || m.subject).replace(/[\\/:*?"<>|]/g, '_').slice(0, 90) + '.eml', blob = new Blob([bcc], { type: 'message/rfc822' });
  let opened = false; try { const r = await fetch('http://127.0.0.1:8765/open?name=' + encodeURIComponent(name), { method: 'POST', body: blob }); opened = r.ok; } catch (e) { opened = false; }
  if (!opened) saveBlob(blob, name);
  return opened;
}
const openWa = (num, text) => window.open(`https://wa.me/${String(num).replace(/\D/g, '')}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
const logMsgs = items => API.call('cu_message_log', { p_items: items }).catch(e => Toast.warn('Sent, but not logged', e.message));

/* the owner's design (mail-design.js): offers, greetings and the confirmation of a free day */
const showMail = r => (r.inline ? r.inline.reduce((h, i) => h.split('cid:' + i.cid + '"').join(`data:${i.mime};base64,${i.b64}"`), r.html) : r.html.replace(/cid:pcrlogo/g, Brand.pcr));
async function renderDesign(msg, c, s, first) {
  const p = (global.PCRMailSig && PCRMailSig.cached()) || {}, a = msg.art, sign = p.full_name ? { name: p.full_name, title: p.title, company: p.company || 'Premium Car Rentals', phone: p.phone, email: p.email } : { name: s.sign_name || 'Customer Care', title: '', company: 'Premium Car Rentals', phone: D().CO.phone, email: 'contact@pcr.ae' };
  const plain = t => String(t || '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  const r = await global.PCRMailDesign.build({ first, banner: a.banner, alt: a.alt || msg.title, line: a.line, lineFile: a.lineFile, sub: a.sub ? (msg.intro || [])[0] : '', chip: msg.chip, intro: a.sub ? (msg.intro || []).slice(1) : msg.intro, card: a.card, rental: msg.rental, terms: a.terms, gift: msg.gift, link: msg.cta && msg.cta.url, paras: msg.paras, sign });
  const L = [`Dear ${first},`, '', `*${msg.title}*`, '', a.line.filter(Boolean).join(' '), '']; (msg.intro || []).filter(Boolean).forEach(t => L.push(t, ''));
  if (msg.chip) L.push(msg.chip, ''); if (a.card) { L.push(`*${a.card.title}*`); a.card.rows.forEach(x => L.push(`• ${plain(x[0])}: ${plain(x[1])}`)); L.push(''); }
  if (msg.rental) { L.push(`*${msg.rental.title}*`); msg.rental.rows.forEach(x => L.push(`• ${plain(x[0])}: ${plain(x[1])}`)); L.push(''); }
  if (msg.gift) L.push(`*${msg.gift.title}*`, msg.gift.text, `*Redeem now:* ${msg.gift.url}`, '');
  if (msg.cta) L.push(`*Explore offers:* ${msg.cta.url}`, ''); (msg.paras || []).filter(Boolean).forEach(t => L.push(t, ''));
  if ((a.terms || []).length) { L.push('*Terms & conditions*'); a.terms.forEach((t, i) => L.push(`${i + 1}. ${t}`)); L.push(''); }
  L.push('Warm regards,', sign.name, [sign.title, sign.company].filter(Boolean).join(' · '), [sign.phone, sign.email].filter(Boolean).join(' | '));
  return { html: r.html, inline: r.inline, text: L.join('\n').replace(/\n{3,}/g, '\n\n') };
}

/* ------------------------------ one free rental day (New Year e-mail) ------------------------------ */
const giftUntil0 = () => { const d = new Date(); return `${d.getMonth() === 11 ? d.getFullYear() + 1 : d.getFullYear()}-01-31`; };
const GIFT = (url, until) => ({ url, title: 'Our New Year gift to you: one day of free rental', text: `Press *Redeem Now* and we add one free day to your rental. Valid until ${longD(until)}.` });
const giftBase = () => new URL(global.PCR.ROOT + 'gift/', location.href).href, giftPlaceholder = () => giftBase() + '#k=made-when-you-send';
async function giftLink(c, campaign, until) { const r = await API.call('cu_gift_link', { p_customer: c.id, p_campaign: campaign, p_until: until, p_days: 1 }); return giftBase() + '#k=' + r.key; }
/** the same message with the personal link of this customer */
const withGift = async (msg, c, campaign, until) => Object.assign({}, msg, { gift: GIFT(await giftLink(c, campaign, until), until) });

// one message = {subject, title, amount?, amountNote?, chip?, intro[], cards[], cta?, paras[], note?} → e-mail HTML + WhatsApp text
async function render(msg, c) {
  const s = await mailSettings();
  const first = c ? firstName(c.name) : 'Valued Customer';
  if (msg.art) return renderDesign(msg, c, s, first);
  const html = D().mailCard({ first, hello: msg.hello, title: msg.title, amount: msg.amount, amountNote: msg.amountNote, chip: msg.chip, intro: msg.intro, cards: msg.cards,
    pay: msg.cta ? { url: msg.cta.url, label: msg.cta.label, note: msg.cta.note || 'Reply to this e-mail or message us on WhatsApp to book' } : null, paras: msg.paras, note: msg.note,
    sign: (global.PCRMailSig && PCRMailSig.sign()) || { name: s.sign_name, title: s.sign_title } });
  const strip = t => String(t || '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  const lines = [`Dear ${first},`, '', msg.hello || 'Greetings from Premium Car Rentals. Hope you are doing well.', ''];
  if (msg.title) lines.push(`*${msg.title}*`, '');
  (msg.intro || []).forEach(p => lines.push(p, ''));
  (msg.cards || []).forEach(cd => { lines.push(`*${cd.title}*`); (cd.rows || []).forEach(r => { if (r.text) lines.push(r.text); else if (r.sub) lines.push(`_${r.sub}_`); else lines.push(`• ${strip(r[0])}: ${strip(r[1])}`); }); if (cd.total) lines.push(`*${cd.total[0]}: ${cd.total[1]}*`); lines.push(''); });
  if (msg.cta) lines.push(`*${msg.cta.label}:* ${msg.cta.url}`, msg.cta.note ? `_${msg.cta.note}_` : '', '');
  (msg.paras || []).forEach(p => lines.push(p, ''));
  if (msg.note) lines.push(msg.note, '');
  const my = global.PCRMailSig && PCRMailSig.lines();
  if (my) lines.push('Thanks & Regards,', ...my); else lines.push('Thanks & Regards,', s.sign_name || 'Customer Care', `${s.sign_title || 'Premium Car Rentals DMCC'} · ${D().CO.phone} · ${D().CO.web}`);
  return { html, text: lines.join('\n') };
}

/* ------------------------------ secure document-update links ------------------------------ */
// One link per customer (cu_doc_link): a 256-bit key in the part after "#" (never sent to any server log), the
// database keeps only its hash. The customer page is /upload/ (public, works only with a valid, open key).
const uploadBase = () => new URL(global.PCR.ROOT + 'upload/', location.href).href;
const PLACEHOLDER = () => uploadBase() + '#k=· · · (made when you send)';
async function makeLink(c, docs) {
  const r = await API.call('cu_doc_link', { p_customer: c.id, p_docs: docs && docs.length ? docs : null, p_days: 7 });
  return { url: uploadBase() + '#k=' + r.key, expires_at: r.expires_at, request_id: r.request_id };
}
const linkCta = (url, exp) => ({ url, label: 'Update my documents', note: `Secure link for you only${exp ? ' · valid until ' + fmtD(String(exp).slice(0, 10)) : ''} · photos from your phone gallery or camera` });
// builds the reminder WITH a fresh secure link (falls back to no link when the user may not create links)
async function docMsgWithLink(c, issues, active, opts = {}) {
  let ln = null;
  if (opts.link !== false && canEdit()) { try { ln = await makeLink(c, [...new Set(issues.map(i => i.k))]); } catch (e) { Toast.warn('No upload link', e.message); } }
  const m = issues.length ? docMessage(c, issues, active, ln) : docRequestMessage(c, ln);
  return m;
}
// "please send your documents" without an expiry reason (missing documents / profile update)
function docRequestMessage(c, ln) {
  const tourist = c.category === 'tourist', list = tourist ? 'passport and international driving licence' : 'Emirates ID (both sides) and UAE driving licence (both sides)';
  return { kind: 'doc', template: 'doc_request', subject: 'Please update your documents · Premium Car Rentals', title: 'Update your documents',
    intro: [`To keep your customer file up to date and make your next rental quick and easy, please send us a clear copy of your *${list}*.`],
    cta: ln ? linkCta(ln.url, ln.expires_at) : null,
    paras: [ln ? 'Press the button above, take a photo or choose it from your gallery, one side at a time, and press Submit — it takes less than a minute. The link works only for you.' : 'Simply reply to this e-mail or send the photos to us on WhatsApp.'],
    note: 'Your documents are kept confidential and used only for your rental agreement and as required by UAE regulations.' };
}

/* ------------------------------ document reminders ------------------------------ */
const DOCDEF = {
  eid: ['Emirates ID', 'eid_expiry', 'eid_no'], dl: ['UAE driving licence', 'dl_expiry', 'dl_no'],
  passport: ['Passport', 'passport_expiry', 'passport_no'], idl: ['International driving licence', 'idl_expiry', 'idl_no']
};
// the documents that matter for this customer: residents EID + UAE licence, tourists passport + international licence
const docsFor = c => (c.category === 'resident' ? ['eid', 'dl'] : c.category === 'tourist' ? ['passport', 'idl'] : ['eid', 'dl', 'passport', 'idl'].filter(k => c[DOCDEF[k][1]]));
function docIssues(c, soonDays = 30) {
  const out = [];
  docsFor(c).forEach(k => { const exp = c[DOCDEF[k][1]]; if (!exp) return; const d = daysTo(exp); if (d == null) return;
    if (d < 0) out.push({ k, label: DOCDEF[k][0], exp, days: d, state: 'expired' }); else if (d <= soonDays) out.push({ k, label: DOCDEF[k][0], exp, days: d, state: 'soon' }); });
  return out;
}
function docMessage(c, issues, active, ln) {
  const s = st(c), expired = issues.filter(i => i.state === 'expired'), names = issues.map(i => i.label);
  const list = names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1] : names[0];
  const tourist = c.category === 'tourist';
  const subject = `${expired.length ? 'Action required: ' : 'Reminder: '}your ${list} ${expired.length === issues.length ? (issues.length > 1 ? 'have' : 'has') + ' expired' : 'expiring soon'} · Premium Car Rentals`;
  const intro = [active
    ? `Thank you for renting with Premium Car Rentals. While checking the documents on file for your current rental${s.ref ? ` (*${s.ref.replace('Caryaati #', 'contract ')}*)` : ''}, we noticed that your *${list}* ${expired.length ? (expired.length === issues.length ? (issues.length > 1 ? 'have expired' : 'has expired') : 'needs attention') : (issues.length > 1 ? 'will expire soon' : 'will expire soon')}.`
    : `We are updating our customer records so that your next booking with us is quick and easy. Our records show that your *${list}* ${expired.length ? (expired.length === issues.length ? (issues.length > 1 ? 'have expired' : 'has expired') : 'needs attention') : 'will expire soon'}.`];
  const rows = issues.map(i => [esc(i.label), i.state === 'expired' ? `<span style="color:#D7141A;font-weight:600;">Expired on ${fmtD(i.exp)}</span>` : `<span style="color:#B45309;font-weight:600;">Expires on ${fmtD(i.exp)} (${i.days === 0 ? 'today' : 'in ' + i.days + ' day' + (i.days === 1 ? '' : 's')})</span>`]);
  const paras = [];
  if (active) {
    paras.push(`As per UAE traffic regulations and the terms of your rental agreement, the hirer and every authorised driver must hold a valid ${tourist ? 'passport and a valid international driving licence (or a licence accepted in the UAE)' : 'Emirates ID and a valid UAE driving licence'} for the full rental period. Driving with an expired document may affect your insurance cover in the event of an accident.`);
    paras.push(`*What we need from you:* ${ln ? 'press *Update my documents* above and add a clear photo (front and back)' : 'please reply to this e-mail or send us on WhatsApp a clear copy (front and back)'} of your renewed ${list}${expired.length ? ' at your earliest convenience, and in any case within 48 hours' : ' as soon as you have it'}. If the renewal is in progress, simply send us the application receipt and we will update your file.`);
  } else {
    paras.push(`${ln ? 'Press *Update my documents* above and add a photo of' : 'Please reply to this e-mail or send us on WhatsApp a copy of'} your renewed ${list} whenever it is convenient. Keeping your profile up to date means faster check-in and no delays at delivery when you next rent with us.`);
  }
  return { kind: 'doc', template: 'doc_' + (expired.length ? 'expired' : 'soon') + (active ? '_active' : ''), subject, title: expired.length ? 'Document update required' : 'Document expiry reminder',
    chip: active && s.ref ? `Active rental · contract ${s.ref.replace(/^Caryaati #/, '')}` : '', intro, cards: [{ title: 'Documents on file', rows }], paras,
    cta: ln ? linkCta(ln.url, ln.expires_at) : null,
    note: 'Your documents are kept confidential and used only for your rental agreement and as required by UAE regulations.' };
}

/* ------------------------------ offers + greetings ------------------------------ */
// Offer catalogue: wording for the customer + an internal note on why it pays. Every offer ends on its end date.
const OFFERS = {
  two_plus_one: { name: '2 + 1 Monthly — pay 2 months, get the 3rd month free', params: { min_category: '' },
    why: 'Three months of the car on rent with two months paid up front: cash in advance, a 3-month commitment and no idle days. Effective discount 33% — best on models with spare capacity.',
    build: (o, p) => ({ title: '2 + 1 Monthly Offer', chip: `Limited time · book before ${fmtD(o.ends_on)}`, amount: '', headline: 'Pay for 2 months — drive the 3rd month free',
      intro: [`For a limited time we are offering our *2 + 1 Monthly Offer*: rent any eligible car for two months, pay both months in advance, and enjoy the *third month completely free of rent*.`,
        'It is the easiest way to secure a reliable car for the season at the lowest monthly cost — no renewals to worry about for three full months.'],
      rows: [['Offer', '2 months paid in advance + 1 month free'], ['Effective saving', 'one full month of rent (33%)'], ['Book and pay by', longD(o.ends_on)], ...(p.min_category ? [['Eligible cars', esc(p.min_category)]] : [])],
      terms: ['The two months must be paid in full in advance, before the end date of the offer.', 'The free month follows the two paid months without a break (90 days in total).', 'The standard security deposit applies and is refundable as per the rental agreement.',
        'Salik, traffic fines, fuel and kilometres above the monthly allowance are charged as usual.', 'Early return cancels the free month; it cannot be exchanged for cash, split or moved to another rental.', 'One offer per rental, subject to vehicle availability; cannot be combined with other offers.'] }) },
  free_days: { name: 'Free days on longer rentals — monthly +3 days, weekly +1 day', params: { monthly_days: 3, weekly_days: 1 },
    why: 'Moves customers from daily to weekly / monthly contracts (higher value, fewer handovers). The free days cost little when the car would otherwise wait for the next booking.',
    build: (o, p) => ({ title: 'Extra free days on your rental', chip: `Limited time · until ${fmtD(o.ends_on)}`, headline: `${p.monthly_days} days free on monthly · ${p.weekly_days} day${Number(p.weekly_days) === 1 ? '' : 's'} free on weekly`,
      intro: [`Planning to rent for a week or a month? Until *${longD(o.ends_on)}* we add free days to your rental: *${p.monthly_days} free days on every monthly rental* and *${p.weekly_days} free day${Number(p.weekly_days) === 1 ? '' : 's'} on every weekly rental*.`],
      rows: [['Monthly rental (30 days)', `+ ${p.monthly_days} days free`], ['Weekly rental (7 days)', `+ ${p.weekly_days} day${Number(p.weekly_days) === 1 ? '' : 's'} free`], ['Book by', longD(o.ends_on)]],
      terms: ['The free days are added at the end of the paid period, in one block, with the same car.', 'Valid for new rentals booked and paid by the end date of the offer.', 'Kilometre allowance, Salik, fines and fuel as per the rental agreement.',
        'Free days cannot be exchanged for cash or moved to another rental; early return cancels them.', 'Subject to vehicle availability; cannot be combined with other offers.'] }) },
  free_2days: { name: 'Free rental days — only a refundable deposit', params: { days: 2, deposit: 1000, refund_days: 30, km_per_day: 200 },
    why: 'Brings inactive customers back in the showroom and in a car; most of them extend or book again. Cost = 2 days of an otherwise idle car; Salik, fines and fuel are covered by the deposit.',
    build: (o, p) => ({ title: `${p.days} days free — on us`, chip: `Limited time · until ${fmtD(o.ends_on)}`, headline: `${p.days} free rental days · only a refundable deposit`, amount: '',
      intro: [`As a thank-you for choosing Premium Car Rentals before, we would like to offer you *${p.days} days of rental completely free*. You only leave a refundable security deposit of *AED ${D().money(p.deposit)}*, returned ${p.refund_days} days after the car comes back.`],
      rows: [['Free rental', `${p.days} days`], ['Security deposit', `AED ${D().money(p.deposit)} (refundable)`], ['Deposit refund', `${p.refund_days} days after the car is returned`], ['Kilometres included', `${p.km_per_day} km per day`], ['Book by', longD(o.ends_on)]],
      terms: [`The deposit is refunded ${p.refund_days} days after the return date, less any Salik, traffic fines, fuel, excess kilometres or damage.`, 'One free rental per customer, for the car category chosen by Premium Car Rentals, subject to availability.',
        'A valid Emirates ID and UAE driving licence (residents) or passport and international driving licence (tourists) are required.', 'Extending the rental is charged at the standard daily rate; the offer cannot be exchanged for cash or combined with other offers.'] }) },
  winback: { name: 'We miss you — discount on the next monthly rental', params: { percent: 10 },
    why: 'Win-back for customers who have not rented for months: a modest discount on a full monthly contract still leaves a healthy margin and re-activates the customer.',
    build: (o, p) => ({ title: 'We miss you', chip: `Welcome-back offer · until ${fmtD(o.ends_on)}`, headline: `${p.percent}% off your next monthly rental`,
      intro: [`It has been a while since your last rental with us and we would love to welcome you back. Book a monthly rental before *${longD(o.ends_on)}* and enjoy *${p.percent}% off the rent* of your first month.`],
      rows: [['Discount', `${p.percent}% off the first month's rent`], ['Rental type', 'Monthly (30 days or more)'], ['Book by', longD(o.ends_on)]],
      terms: ['Discount on the rent of the first 30 days; VAT, Salik, fines and fuel are charged as usual.', 'Standard deposit applies. One offer per customer; cannot be combined with other offers. Subject to availability.'] }) },
  upgrade: { name: 'Free upgrade on monthly rentals', params: {},
    why: 'Uses spare higher-category cars instead of leaving them idle, at no extra cost, and the customer often keeps the bigger car on renewal at its normal rate.',
    build: o => ({ title: 'Free upgrade', chip: `Limited time · until ${fmtD(o.ends_on)}`, headline: 'Drive the next category up — at the same price',
      intro: [`Book a monthly rental before *${longD(o.ends_on)}* and we will upgrade you to the next car category *at no extra cost* for the first month.`],
      rows: [['Upgrade', 'next category, same monthly rate'], ['Valid for', 'monthly rentals'], ['Book by', longD(o.ends_on)]],
      terms: ['Upgrade for the first 30 days, subject to availability on the day of delivery; renewals at the rate of the car you keep.', 'Standard deposit, Salik, fines and fuel apply. Cannot be combined with other offers.'] }) },
  referral: { name: 'Refer a friend — free days for both', params: { days: 3 },
    why: 'New customers at the cost of a few free days, paid only when the friend has completed a monthly rental — the lowest-cost way to acquire a customer.',
    build: (o, p) => ({ title: 'Refer a friend', chip: `Until ${fmtD(o.ends_on)}`, headline: `${p.days} free days for you and ${p.days} for your friend`,
      intro: [`Know someone who needs a car? When a friend you refer completes a monthly rental with us, *you both receive ${p.days} free rental days*. Just ask your friend to mention your name when booking.`],
      rows: [['You receive', `${p.days} free days on your next rental`], ['Your friend receives', `${p.days} free days added to the first monthly rental`], ['Referrals until', longD(o.ends_on)]],
      terms: ['The friend must be a new customer and complete a monthly rental (30 days) paid in full.', 'Free days are added to a rental of at least 7 days and cannot be exchanged for cash.', 'Subject to availability; cannot be combined with other offers.'] }) },
  long_term: { name: 'Long-term rental — 6 or 12 months at a fixed rate', params: { months: 6, percent: 12 },
    why: 'Locks a car on rent for half a year or more: predictable income, almost no handover or cleaning cost, and a discount that is smaller than the idle days it avoids.',
    build: (o, p) => ({ title: 'Long-term rental offer', chip: `Limited time · until ${fmtD(o.ends_on)}`, headline: `${p.percent}% off the monthly rate for ${p.months} months or more`,
      intro: [`Need a car for the long run? Sign a rental of *${p.months} months or more* before *${longD(o.ends_on)}* and enjoy *${p.percent}% off the monthly rate*, fixed for the whole period, with free delivery and collection.`],
      rows: [['Minimum period', `${p.months} months`], ['Discount', `${p.percent}% off the monthly rate, fixed`], ['Delivery and collection', 'free'], ['Sign by', longD(o.ends_on)]],
      terms: ['Monthly payment in advance; early termination fee as per the rental agreement.', 'Standard deposit, Salik, fines, fuel and excess kilometres apply.', 'Subject to availability; cannot be combined with other offers.'] }) },
  weekend: { name: 'Weekend special — fixed price Friday to Sunday', params: { price: 199 },
    why: 'Fills the cars that are free over the weekend with a short paid rental; many weekend renters return for weekly or monthly contracts.',
    build: (o, p) => ({ title: 'Weekend special', chip: `Weekends until ${fmtD(o.ends_on)}`, headline: `Friday to Sunday from AED ${D().money(p.price)}`,
      intro: [`Make the most of your weekend: pick up a car on Friday, return it on Sunday evening, for *AED ${D().money(p.price)}* all-in rent. Valid every weekend until *${longD(o.ends_on)}*.`],
      rows: [['Weekend rent', `AED ${D().money(p.price)} (Friday – Sunday)`], ['Valid', `every weekend until ${longD(o.ends_on)}`]],
      terms: ['Pick-up from Friday 9 AM, return by Sunday 10 PM; extra days at the standard daily rate.', 'Standard deposit, Salik, fines and fuel apply. Subject to availability.'] }) },
  custom: { name: 'Custom offer', params: { headline: '', details: '' }, why: 'Your own offer text.',
    build: (o, p) => ({ title: o.title, chip: `Limited time · until ${fmtD(o.ends_on)}`, headline: p.headline || o.title, intro: String(p.details || '').split(/\n{2,}/).filter(Boolean),
      rows: [['Valid until', longD(o.ends_on)]], terms: ['Subject to availability; cannot be combined with other offers. Terms of the rental agreement apply.'] }) }
};
const offerContent = o => { const def = OFFERS[o.kind] || OFFERS.custom; return def.build(o, Object.assign({}, def.params, o.params || {})); };

// v140: short texts in the owner's design. banner = words on the picture, line = the large line (white, silver)
const GREETINGS = {
  newyear: { name: 'Happy New Year', subject: y => `Happy New Year ${y} from Premium Car Rentals`, title: y => `Happy New Year ${y}`,
    banner: y => (y === 2027 ? { file: 'head-newyear-2027.jpg' } : { base: 'base-fireworks', small: 'Happy New Year', big: String(y) }), line: ['Here’s to the', 'road ahead.'], lineFile: 'line-road-ahead.png',
    intro: y => [`Thank you for choosing Premium Car Rentals.\nWishing you and your loved ones a joyful ${y} and\u00a0safe\u00a0travels.`] },
  nationalday: { name: 'UAE National Day (Eid Al Etihad)', subject: () => 'Happy UAE National Day · Eid Al Etihad from Premium Car Rentals', title: () => 'Happy UAE National Day',
    banner: () => ({ base: 'base-fireworks', small: 'Happy UAE', big: 'National Day' }), line: ['One nation,', 'one journey.'],
    intro: () => ['Thank you for being part of our story.\nWe join the nation in celebrating Eid Al Etihad and wish you a joyful holiday and\u00a0safe\u00a0travels.'] },
  ramadan: { name: 'Ramadan Kareem', subject: () => 'Ramadan Kareem from Premium Car Rentals', title: () => 'Ramadan Kareem',
    banner: () => ({ base: 'base-moon', small: 'Ramadan', big: 'Kareem' }), line: ['Wishing you a', 'blessed month.'],
    intro: () => ['May this holy month bring you and your family peace, good health and happiness.'],
    paras: () => ['During Ramadan our office follows the adjusted working hours. You can always reach us by e-mail or WhatsApp. Please drive with extra care around Iftar time.'] },
  eid_fitr: { name: 'Eid Al Fitr Mubarak', subject: () => 'Eid Al Fitr Mubarak from Premium Car Rentals', title: () => 'Eid Al Fitr Mubarak',
    banner: () => ({ base: 'base-moon', small: 'Eid Al Fitr', big: 'Mubarak' }), line: ['Time to be', 'together.'],
    intro: () => ['Heartfelt Eid greetings to you and your loved ones.\nMay this Eid bring happiness, peace and prosperity to your home.'] },
  eid_adha: { name: 'Eid Al Adha Mubarak', subject: () => 'Eid Al Adha Mubarak from Premium Car Rentals', title: () => 'Eid Al Adha Mubarak',
    banner: () => ({ base: 'base-moon', small: 'Eid Al Adha', big: 'Mubarak' }), line: ['Wishing you a', 'joyful Eid.'],
    intro: () => ['Warm Eid wishes to you and your family.\nMay your sacrifices and prayers be accepted, and may this Eid bring you happiness and good health.'] },
  extend: { name: 'Rental ends soon: ask to extend', subject: () => 'Your rental ends soon. Would you like to keep the car?', title: () => 'Keep your car a little longer',
    banner: () => ({ base: 'base-night', small: 'Your rental', big: 'Extend' }), line: ['Stay on the road', 'a little longer.'],
    intro: () => ['Your rental is coming to its end.\nWould you like to keep the car? Simply reply to this e-mail and we extend it for you.'] },
  thankyou: { name: 'Thank you / loyal customer', subject: () => 'Thank you for choosing Premium Car Rentals', title: () => 'Thank you for being our customer',
    banner: () => ({ base: 'base-night', small: 'We say', big: 'Thank you' }), line: ['The road is better', 'with you.'],
    intro: () => ['Thank you for choosing Premium Car Rentals. We truly value your trust.\nWhenever you need a car again, for a day, a week or a month, our team is ready.'] }
};
function greetingMessage(key, year, link) { const g = GREETINGS[key], b = g.banner(year); return { kind: 'greeting', template: 'greeting_' + key, subject: g.subject(year), title: g.title(year), intro: g.intro(year), paras: g.paras ? g.paras(year) : [], cta: link ? { url: link, label: 'Explore Offers' } : null, art: { banner: b, line: g.line, lineFile: g.lineFile || '' } }; }
// the picture and the large line of each offer
const OFFER_ART = {
  two_plus_one: () => ['Monthly offer', '2 + 1', 'Pay for two months,', 'drive three.'], free_days: p => ['Extra free days', `+${p.monthly_days} days`, 'Stay longer,', 'pay less.'], free_2days: p => ['Free rental', `${p.days} days`, `${p.days} days free,`, 'on us.'],
  winback: p => ['We miss you', `${p.percent}% off`, 'It is time to', 'drive again.'], upgrade: () => ['Enjoy a free', 'Upgrade', 'Same price,', 'better car.'], referral: p => ['Refer a friend', `${p.days} days`, 'Good for you,', 'good for them.'],
  long_term: p => ['Long-term rental', `${p.percent}% off`, 'One car,', 'one fixed rate.'], weekend: p => ['Weekend special', `AED ${Number(p.price).toLocaleString('en-US')}`, 'Your weekend', 'starts here.'], custom: () => ['Limited time', 'Offer', 'Something special', 'for you.'] };
function offerArt(o) { const def = OFFERS[o.kind] || OFFERS.custom, [small, big, a, b] = (OFFER_ART[o.kind] || OFFER_ART.custom)(Object.assign({}, def.params, o.params || {})); return { banner: { base: 'base-night', small, big }, alt: `${small} ${big}`, line: [a, b], sub: true }; }
function offerMessage(o, link) {
  const x = offerContent(o);
  return { kind: 'offer', template: 'offer_' + o.kind, offer_id: o.id, subject: `${x.title} · ${x.headline} · until ${fmtD(o.ends_on)}`, title: x.title, chip: x.chip, intro: [x.headline, ...x.intro],
    cta: link ? { url: link, label: 'Explore Offers' } : null,
    paras: [`To book, simply reply to this e-mail or message us on WhatsApp with the dates you need. The offer is valid until ${longD(o.ends_on)} or while cars are available.`],
    art: Object.assign(offerArt(o), { card: { title: 'Offer details', rows: x.rows.map(r => [esc(r[0]), esc(r[1])]) }, terms: x.terms }) };
}
// a greeting can carry an offer below it
function withOffer(msg, o, link) {
  if (!o) return msg; const x = offerContent(o), om = offerMessage(o, link);
  return Object.assign({}, msg, { offer_id: o.id, chip: x.chip, cta: om.cta || msg.cta, paras: [...(msg.paras || []), om.paras[0]], art: Object.assign({}, msg.art, { card: { title: `${x.title} · ${x.headline}`, rows: om.art.card.rows }, terms: om.art.terms }) });
}

/* ------------------------------ one customer: compose (profile + lists) ------------------------------ */
async function compose(c, preset = {}) {
  await Promise.all([loadStats(), loadOffers()]);
  const issues = docIssues(c, 60), active = st(c).active, offers = (O.offers || []).filter(o => o.status === 'active');
  const year = new Date().getMonth() === 11 ? new Date().getFullYear() + 1 : new Date().getFullYear();
  if (global.PCRMailSig && !(await PCRMailSig.ensure())) return;
  const opts = [...(issues.length ? [['doc', 'Document reminder (' + issues.map(i => i.label).join(', ') + ')']] : []), ['doclink', 'Request documents (secure upload link)'], ...Object.keys(GREETINGS).map(k => ['g:' + k, 'Greeting · ' + GREETINGS[k].name]),
    ...offers.map(o => ['o:' + o.id, `Offer · ${o.title} (until ${fmtD(o.ends_on)})`]), ['custom', 'Custom message']];
  let key = preset.key || (issues.length ? 'doc' : opts[0][0]);
  const link0 = bookLink(), canRent = await global.CuRentals.load().then(() => !!global.CuRentals.withRent({}, c).rental).catch(() => false);   // only when this customer has an open rental
  const ph = { url: PLACEHOLDER(), expires_at: new Date(Date.now() + 7 * DAY).toISOString() };
  const build = (k, link) => k === 'doc' ? docMessage(c, issues, active, canEdit() ? ph : null) : k === 'doclink' ? docRequestMessage(c, canEdit() ? ph : null) : k.startsWith('g:') ? greetingMessage(k.slice(2), year, link) : k.startsWith('o:') ? offerMessage(offers.find(o => 'o:' + o.id === k), link)
    : { kind: 'custom', template: 'custom', subject: 'Premium Car Rentals', title: '', intro: [''], paras: [] };
  Modal.open({ title: `Message ${esc(c.name)}`, sub: `${active ? `Active rental · ${esc(st(c).ref || '')}` : 'No active rental'} · you check it and press Send`, size: 'wide co-xl',
    body: `<div class="co-compose"><div class="co-left">
        <label class="field"><span>Message</span><select class="select" name="key">${opts.map(o => `<option value="${o[0]}" ${o[0] === key ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}</select></label>
        <div class="co-seg"><button type="button" class="on" data-ch="email">${icon('mail')}E-mail</button><button type="button" data-ch="whatsapp">${icon('whatsapp')}WhatsApp</button></div>
        <label class="field"><span data-tol>To</span><input class="input" name="to"></label>
        <label class="field" data-subj><span>Subject</span><input class="input" name="subject"></label>
        <label class="switch co-gift" data-giftrow hidden><input type="checkbox" name="gift"><i></i><span><b>One day free rental</b><small>Adds the "Redeem Now" button with a link only for this customer</small></span></label>
        <label class="field" data-giftdate hidden><span>Can be redeemed until</span><input class="input" type="date" name="giftuntil" min="${U.todayISO()}" value="${giftUntil0()}"></label>
        <label class="switch co-gift" data-rentrow hidden><input type="checkbox" name="rent" ${preset.rent ? 'checked' : ''}><i></i><span><b>Show the rental</b><small>Car and return date</small></span></label>
        <label class="field" data-link hidden><span>"Explore Offers" button link</span><input class="input" name="link" value="${esc(link0)}"></label>
        <label class="field"><span>Text (first paragraph — edit freely)</span><textarea class="input" name="intro" rows="6"></textarea></label>
        <small class="muted" data-linknote hidden>${canEdit() ? 'A secure upload link only for this customer is made when you press Open — valid 7 days. Their photos arrive in <b>Document updates</b>.' : 'You may not create upload links (Customers: edit) — the e-mail asks them to reply with the photos.'}</small>
        <details class="co-sigbox"><summary>${icon('edit')}My signature</summary>${global.PCRMailSig ? PCRMailSig.fieldsHtml() + '<button type="button" class="btn btn-xs" data-sigsave>Save signature</button>' : ''}</details>
        <small class="muted">The greeting, detail cards, terms and signature are added in the company layout. Preview on the right.</small></div>
      <div class="co-right"><iframe class="co-prev" title="Preview"></iframe></div></div>`,
    foot: '<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="coGo">Open e-mail</button>',
    onOpen: m => {
      const nm = n => m.querySelector(`[name="${n}"]`); let ch = 'email', msg = null;
      const preview = async () => { const r = await render(cur(), c); const f = $('.co-prev', m); f.srcdoc = ch === 'email' ? showMail(r) : `<pre style="font:13px/1.5 'Segoe UI',Arial;white-space:pre-wrap;padding:14px">${esc(r.text)}</pre>`; };
      const cur = () => Object.assign({}, msg, { subject: nm('subject').value, intro: [nm('intro').value, ...((msg.intro || []).slice(1))] , cta: msg.cta || msg.art ? (nm('link').value.trim() ? Object.assign({ label: 'Explore Offers' }, msg.cta, { url: nm('link').value.trim() }) : msg.art ? null : msg.cta) : msg.cta, gift: giftOn() ? GIFT(giftPlaceholder(), nm('giftuntil').value) : null }, rentOn() ? { rental: global.CuRentals.withRent({}, c).rental } : {});
      const rentOn = () => /^[og]:/.test(key) && canRent && nm('rent').checked;
      const giftOn = () => key === 'g:newyear' && canEdit() && nm('gift').checked;
      const fill = () => { msg = build(key, nm('link').value.trim()); nm('subject').value = msg.subject; nm('intro').value = (msg.intro || [''])[0]; $('[data-link]', m).hidden = !/^[og]:/.test(key); $('[data-giftrow]', m).hidden = key !== 'g:newyear' || !canEdit(); $('[data-rentrow]', m).hidden = !/^[og]:/.test(key) || !canRent; $('[data-giftdate]', m).hidden = !giftOn(); $('[data-linknote]', m).hidden = !key.startsWith('doc'); preview(); };
      const sigBox = $('.co-sigbox', m);
      const saved0 = global.PCRMailSig ? Object.assign({}, PCRMailSig.cached()) : null;   // the saved signature (restored when the window closes unsaved)
      if (sigBox && saved0) {
        sigBox.oninput = U.debounce(() => { Object.assign(PCRMailSig.cached(), PCRMailSig.read(sigBox)); preview(); }, 300);   // preview only
        $('[data-sigsave]', sigBox).onclick = async () => { try { Object.assign(saved0, await PCRMailSig.save(PCRMailSig.read(sigBox))); Toast.ok('Signature saved', 'Used in all your customer e-mails.'); preview(); } catch (e) { Toast.err(e.message); } };
        Modal._onClose = () => { const cch = PCRMailSig.cached(); if (cch) Object.assign(cch, saved0); };
      }
      const chan = () => { $$('[data-ch]', m).forEach(b => b.classList.toggle('on', b.dataset.ch === ch)); $('[data-subj]', m).hidden = ch !== 'email';
        $('[data-tol]', m).textContent = ch === 'email' ? 'To (e-mail)' : 'To (WhatsApp number with country code)'; nm('to').value = ch === 'email' ? U.emailTo(c.email || '') : waOf(c); $('#coGo', m).textContent = ch === 'email' ? 'Open e-mail' : 'Open WhatsApp'; preview(); };
      nm('key').onchange = () => { key = nm('key').value; if (key === 'g:extend') nm('rent').checked = true; fill(); }; nm('rent').onchange = preview;
      nm('gift').onchange = nm('giftuntil').onchange = () => { $('[data-giftdate]', m).hidden = !giftOn(); preview(); };
      ['subject', 'intro', 'link'].forEach(n => { nm(n).oninput = U.debounce ? U.debounce(preview, 300) : preview; });
      $$('[data-ch]', m).forEach(b => { b.onclick = () => { ch = b.dataset.ch; chan(); live.paint(); }; });
      fill(); chan();
      const live = CT.attach(nm('to'), { kind: () => ch, customerId: c.id, name: c.name, number: c.whatsapp || c.mobile, email: c.email, where: 'Customers Base', saved: (k, v) => { c[k] = v; } });
      $('#coGo', m).onclick = async () => {
        try {
          let x = cur();
          if (sigBox && saved0) { const sv = PCRMailSig.read(sigBox); if (['company', 'title', 'full_name', 'phone', 'email'].some(k => (saved0[k] || '') !== (sv[k] || ''))) Object.assign(saved0, await PCRMailSig.save(sv)); }
          if (key === 'doc' || key === 'doclink') {   // the real, personal link — made now
            const edited = nm('intro').value, subj = nm('subject').value;
            const real = key === 'doc' ? await docMsgWithLink(c, issues, active) : await docMsgWithLink(c, [], active);
            x = Object.assign({}, real, { subject: subj, intro: [edited, ...((real.intro || []).slice(1))] });
          }
          let to = nm('to').value.trim(); if (ch === 'whatsapp') { const p = CT.phone(to); if (!p.ok) { live.paint(); nm('to').focus(); return Toast.err('The WhatsApp number is not right', p.why); } to = p.num; } else if (!CT.mail(to).ok) { nm('to').focus(); return Toast.err('Enter a valid e-mail address.'); } else to = CT.mail(to).value;
          if (giftOn()) x = await withGift(x, c, 'newyear:' + year, nm('giftuntil').value);   // the real, personal link, made now
          const r = await render(x, c);
          if (ch === 'email') { if (!/@/.test(to)) return Toast.warn('Enter the e-mail address.'); const op = await openEml({ to, subject: x.subject, html: r.html, text: r.text, inline: r.inline, name: `${x.subject} ${c.name}` }); Toast.ok(op ? 'The e-mail is open in Outlook' : 'The e-mail was downloaded (.eml)', 'Check it and press Send.'); }
          else { if (to.replace(/\D/g, '').length < 8) return Toast.warn('Enter the WhatsApp number with the country code.'); openWa(to, r.text); Toast.ok('WhatsApp opened with the message'); }
          if (key.startsWith('o:') || key.startsWith('g:')) try { localStorage.setItem('cu_book_link', nm('link').value.trim()); } catch (e) { /* */ }
          await logMsgs([{ customer_id: c.id, channel: ch, kind: x.kind, template: x.template, offer_id: x.offer_id || null, subject: ch === 'email' ? x.subject : '', recipient: to, campaign: 'single' }]);
          O.statsAt = 0; Modal.close(); if (preset.after) preset.after();
        } catch (e) { Toast.err(e.message); }
      };
    } });
}

/* ------------------------------ profile card ------------------------------ */
async function profile(el, c) {
  const head = $('.cu-head-act', el);
  if (head && !$('[data-co-msg]', head)) { const b = document.createElement('button'); b.className = 'btn'; b.dataset.coMsg = '1'; b.innerHTML = PCRAed.mark(`${icon('send')}Message`); b.onclick = e => { e.preventDefault(); compose(S.byId.get(c.id) || c, { after: () => M.App.refreshView() }); }; head.prepend(b); }
  const main = $('.cu-prof-main', el); if (!main) return;
  const box = document.createElement('div'); box.className = 'card co-card'; box.innerHTML = '<div class="card-body"><div class="skeleton" style="height:44px"></div></div>'; main.prepend(box);
  // this customer only (cu_rental_stat, SQL_040), its messages and the documents it sent — all at once
  const one = API.call('cu_rental_stat', { p_customer: c.id }).then(a => a && { active: a[1], ref: a[2], until: a[3], last: a[4], n: a[5], mo: a[6], wk: a[7], dy: a[8], msgAt: a[9], msgTpl: a[10], src: a[11] })
    .catch(() => loadStats().then(m => m.get(c.id)));
  const inbox = API.call('cu_doc_inbox', { p_status: 'all', p_customer: c.id }).catch(() => []);
  const [x0, msgs] = await Promise.all([one, API.call('cu_messages', { p_customer: c.id }).catch(() => [])]);
  if (!box.isConnected) return;
  const x = x0 || { n: 0 }, row = S.byId.get(c.id) || c, issues = docIssues(row, 60);
  if (O.stats && x0) O.stats.set(c.id, x0);
  box.innerHTML = PCRAed.mark(`<div class="card-head"><h3>${icon('car')}Rentals &amp; messages</h3><span class="spacer"></span>${x.active ? `<span class="chip t-green">Active rental · ${esc(x.ref || '')}${x.until ? ' · until ' + fmtD(x.until) : ''}</span>` : '<span class="chip t-slate">No active rental</span>'}</div>
    <div class="card-body"><div class="co-kv"><span>Rentals on record</span><b>${x.n || 0}${x.n ? ` <small class="muted">(${[x.mo && x.mo + ' monthly', x.wk && x.wk + ' weekly', x.dy && x.dy + ' daily'].filter(Boolean).join(' · ')})</small>` : ''}</b></div>
      <div class="co-kv"><span>Last rental</span><b>${x.last ? fmtD(x.last) + ` <small class="muted">${ago(x.last)}</small>` : '—'}</b></div>
      ${issues.length ? `<div class="co-kv"><span>Documents</span><b>${issues.map(i => `<span class="chip sm ${i.state === 'expired' ? 't-rose' : 't-amber'}">${esc(i.label)} ${i.state === 'expired' ? 'expired' : 'expires ' + fmtD(i.exp)}</span>`).join(' ')} <button class="btn btn-xs" data-co-doc>${icon('send')}Send reminder</button></b></div>` : ''}
      <div class="co-kv"><span>Messages</span><b>${msgs.length ? msgs.slice(0, 4).map(mm => `<small class="co-msg">${mm.channel === 'whatsapp' ? 'WhatsApp' : 'E-mail'} · ${esc(mm.subject || mm.template || '')} · ${esc(mm.created_by || '')} ${ago(mm.created_at)}</small>`).join('') : '<span class="muted">none yet</span>'}</b></div>
      <small class="muted">Rentals from PRS and from the Caryaati report (Customers → Rental check).</small></div>`);
  const d = $('[data-co-doc]', box); if (d) d.onclick = () => compose(row, { key: 'doc', after: () => M.App.refreshView() });
  try {
    const reqs = await inbox;
    if (reqs.length) { const sec = document.createElement('div'); sec.className = 'card co-card'; sec.innerHTML = PCRAed.mark(`<div class="card-head"><h3>${icon('upload')}Documents sent by the customer</h3><span class="spacer"></span>${canEdit() ? `<button class="btn btn-xs" data-again="${c.id}">${icon('send')}New upload link</button>` : ''}</div><div class="card-body co-reqs co-reqs-in"></div>`);
      box.after(sec); const inner = $('.co-reqs', sec); inner.innerHTML = PCRAed.mark(reqs.slice(0, 4).map(reqCard).join('')); bindReqs(sec, reqs.slice(0, 4), () => M.App.refreshView()); }
  } catch (e) { /* view only */ }
}

/* ------------------------------ #/reminders ------------------------------ */
async function remindersView(el) {
  el.innerHTML = '<div class="skeleton" style="height:120px"></div>';
  await loadStats();
  const f = Object.assign({ who: 'active', state: 'both', days: 30 }, S.filters.co || {}); S.filters.co = f;
  const rows = M.Data.mains().map(c => { const is = docIssues(c, f.days); return is.length ? { c, is, x: st(c) } : null; }).filter(Boolean)
    .filter(r => (f.state === 'both' || r.is.some(i => i.state === f.state)) && (f.who === 'all' || (f.who === 'active') === !!r.x.active));
  const cnt = (who) => M.Data.mains().filter(c => { const is = docIssues(c, f.days); return is.length && (who === 'all' || (who === 'active') === !!st(c).active); }).length;
  el.innerHTML = PCRAed.mark(`<div class="notice">${icon('info')}<span>Residents: Emirates ID and UAE driving licence · Tourists: passport and international driving licence. <b>Active rental</b> = an open rental in PRS or an <a href="#/rental-check">open Caryaati contract</a>. Each e-mail opens in Outlook for you to check and send.</span></div>
    <div class="filter-chips mt">${[['active', 'Active rental'], ['none', 'No active rental'], ['all', 'All customers']].map(([k, l]) => `<a class="fchip ${f.who === k ? 'active' : ''}" data-who="${k}">${l} <em>${U.int(cnt(k))}</em></a>`).join('')}
      <span class="spacer"></span><select class="select input-sm" data-state><option value="both">Expired + expiring</option><option value="expired" ${f.state === 'expired' ? 'selected' : ''}>Expired only</option><option value="soon" ${f.state === 'soon' ? 'selected' : ''}>Expiring only</option></select>
      <select class="select input-sm" data-days>${[15, 30, 60, 90].map(d => `<option value="${d}" ${f.days === d ? 'selected' : ''}>expiring within ${d} days</option>`).join('')}</select></div>
    <div id="coRemT" class="mt"></div>`);
  const t = new DataTable($('#coRemT', el), { title: 'Document reminders', exportName: 'document_reminders', rowKey: r => r.c.id, selectable: true, pageSize: 50,
    bulk: `<button class="btn btn-xs btn-primary" data-bulk="mail">${icon('mail')}Prepare e-mails</button><button class="btn btn-xs" data-bulk="wa">${icon('whatsapp')}WhatsApp list (Excel)</button>`,
    columns: [
      { key: 'name', label: 'Customer', get: r => r.c.name, html: r => `<span class="co-cust">${M.avatar(r.c)}<span class="co-nm"><b>${esc(r.c.name)}</b><small>${M.catChip(r.c, true)}</small></span></span>` },
      { key: 'docs', label: 'Documents', get: r => r.is.map(i => i.label).join(', '), html: r => r.is.map(i => `<span class="chip sm ${i.state === 'expired' ? 't-rose' : 't-amber'}" title="${fmtD(i.exp)}">${esc(i.label)} · ${i.state === 'expired' ? 'expired ' + fmtD(i.exp) : 'in ' + i.days + ' d'}</span>`).join(' ') },
      { key: 'rental', label: 'Rental', get: r => r.x.active ? r.x.ref : '', html: r => r.x.active ? `<span class="chip sm t-green">${esc(r.x.ref || 'active')}</span><small class="co-sub">${r.x.until ? 'until ' + fmtD(r.x.until) : ''}</small>` : `<small class="muted">${r.x.last ? 'last ' + fmtD(r.x.last) : 'no rental on record'}</small>` },
      { key: 'contact', label: 'Contact', get: r => r.c.email || '', html: r => `<small>${hasMail(r.c) ? esc(r.c.email) : '<span class="muted">no e-mail</span>'}<br>${waOf(r.c) ? '+' + esc(waOf(r.c)) : ''}</small>` },
      { key: 'msg', label: 'Last message', get: r => r.x.msgAt || '', html: r => r.x.msgAt ? `<small>${esc((r.x.msgTpl || '').replace(/_/g, ' '))}<br>${ago(r.x.msgAt)}</small>` : '<small class="muted">—</small>' },
      { key: 'act', label: '', html: r => `<span class="co-acts"><button class="btn btn-xs" data-mail="${r.c.id}" ${hasMail(r.c) ? '' : 'disabled'}>${icon('mail')}E-mail</button><button class="btn btn-xs" data-wa="${r.c.id}" ${waOf(r.c) ? '' : 'disabled'}>${icon('whatsapp')}</button></span>` }
    ], onRowClick: r => { location.hash = '#/customer/' + r.c.id; }, emptyText: 'No documents expired or expiring for this group.' });
  t.setRows(rows.sort((a, b) => Math.min(...a.is.map(i => i.days)) - Math.min(...b.is.map(i => i.days))));
  el.onclick = async e => {
    const w = e.target.closest('[data-who]'); if (w) { f.who = w.dataset.who; return remindersView(el); }
    const one = e.target.closest('[data-mail],[data-wa]');
    if (one) { e.stopPropagation(); const r = rows.find(x => String(x.c.id) === (one.dataset.mail || one.dataset.wa)); return quickDoc(r, one.dataset.mail ? 'email' : 'whatsapp', () => remindersView(el)); }
    const b = e.target.closest('[data-bulk]'); if (!b) return;
    const sel = t.selectedRows(); if (!sel.length) return Toast.warn('Tick the customers first.');
    if (b.dataset.bulk === 'mail') return bulkPersonal(sel.filter(r => hasMail(r.c)).map(r => ({ c: r.c, msg: () => docMsgWithLink(r.c, r.is, r.x.active) })), 'doc-reminders', () => remindersView(el));
    return exportList(sel.map(r => ({ c: r.c, msg: () => docMsgWithLink(r.c, r.is, r.x.active) })), 'document_reminders', 'doc-reminders');
  };
  el.onchange = e => { if (e.target.matches('[data-state]')) { f.state = e.target.value; remindersView(el); } if (e.target.matches('[data-days]')) { f.days = Number(e.target.value); remindersView(el); } };
}
async function quickDoc(r, ch, after) {
  if (global.PCRMailSig && !(await PCRMailSig.ensure())) return;
  const num = ch === 'email' ? '' : await waAsk(r.c); if (ch !== 'email' && !num) return;
  const msg = await docMsgWithLink(r.c, r.is, r.x.active), out = await render(msg, r.c);
  if (ch === 'email') { const op = await openEml({ to: r.c.email, subject: msg.subject, html: out.html, text: out.text, inline: out.inline, name: `${msg.subject} ${r.c.name}` }); Toast.ok(op ? 'The e-mail is open in Outlook' : 'The e-mail was downloaded (.eml)', 'Check it and press Send.'); }
  else openWa(num, out.text);
  await logMsgs([{ customer_id: r.c.id, channel: ch, kind: 'doc', template: msg.template, subject: ch === 'email' ? msg.subject : '', recipient: ch === 'email' ? U.emailTo(r.c.email) : num, campaign: 'doc-reminders' }]);
  O.statsAt = 0; after && after();
}
// one personal e-mail per customer, opened one after another (max 30 at a time)
const msgOf = async it => { if (typeof it.msg === 'function') it.msg = await it.msg(); return it.msg; };
async function bulkPersonal(list, campaign, after) {
  if (!list.length) return Toast.warn('None of them has an e-mail address.');
  if (global.PCRMailSig && !(await PCRMailSig.ensure())) return;
  const take = list.slice(0, 30);
  if (!(await Modal.confirm(`Prepare ${take.length} personal e-mail${take.length === 1 ? '' : 's'}?`, `Each customer gets their own e-mail, opened in Outlook (or downloaded) for you to check and press Send.${list.length > 30 ? ` Only the first 30 of ${list.length} — run again for the rest, or use the BCC / Excel options for large groups.` : ''}`, 'Prepare e-mails'))) return;
  let ok = 0; const done = [];
  for (const it of take) {
    try { await msgOf(it); const r = await render(it.msg, it.c); await openEml({ to: it.c.email, subject: it.msg.subject, html: r.html, text: r.text, inline: r.inline, name: `${it.msg.subject} ${it.c.name}` });
      await logMsgs([{ customer_id: it.c.id, channel: 'email', kind: it.msg.kind, template: it.msg.template, offer_id: it.msg.offer_id || null, subject: it.msg.subject, recipient: it.c.email, campaign }]); ok += 1; done.push(it.c);
      await new Promise(res => setTimeout(res, 350)); } catch (e) { Toast.err(`${it.c.name}: ${e.message}`); }
  }
  O.statsAt = 0; Toast.ok(`${ok} e-mail${ok === 1 ? '' : 's'} prepared`, 'Check each one and press Send.'); after && after(); return done;
}
// Excel for WhatsApp Business broadcast / mail merge: one row per customer with the personal text
async function exportList(list, file, campaign, logIt = true) {
  if (global.PCRMailSig && !(await PCRMailSig.ensure())) return;
  await Libs.load('xlsx');
  const rows = [];
  for (const it of list) { try { await msgOf(it); } catch (x) { Toast.err(`${it.c.name}: ${x.message}`); it.skip = true; continue; } const r = await render(it.msg, it.c); rows.push({ Name: it.c.name, 'First name': firstName(it.c.name), WhatsApp: waOf(it.c) ? '+' + waOf(it.c) : '', 'E-mail': U.emailTo(it.c.email || ''), Category: (it.c.category || ''), Subject: it.msg.subject, Message: r.text,
    'WhatsApp link': waOf(it.c) ? `https://wa.me/${waOf(it.c)}?text=${encodeURIComponent(r.text)}` : '' }); }
  const wb = XLSX.utils.book_new(), ws = XLSX.utils.json_to_sheet(rows); ws['!cols'] = [{ wch: 30 }, { wch: 14 }, { wch: 16 }, { wch: 30 }, { wch: 10 }, { wch: 50 }, { wch: 80 }, { wch: 40 }];
  XLSX.utils.book_append_sheet(wb, ws, 'Messages'); XLSX.writeFile(wb, `${file}_${U.todayISO()}.xlsx`, { compression: true });
  if (logIt) await logMsgs(list.filter(it => !it.skip).map(it => ({ customer_id: it.c.id, channel: 'export', kind: it.msg.kind, template: it.msg.template, offer_id: it.msg.offer_id || null, subject: it.msg.subject, recipient: waOf(it.c) || it.c.email || '', campaign })));
  O.statsAt = 0; Toast.ok(`${rows.length} message${rows.length === 1 ? '' : 's'} exported`, 'Open the WhatsApp link per row, or use the file for a WhatsApp Business broadcast / mail merge.');
}

/* ------------------------------ #/campaigns ------------------------------ */
const AUD_DEF = { rental: 'none', last: 'any', cat: 'all', type: 'any', contact: 'email', skipDays: 14, skipSame: true };
function audience(a, campaign) {
  const now = Date.now();
  return M.Data.mains().filter(c => {
    const x = st(c);
    if (a.rental === 'none' && x.active) return false;
    if (a.rental === 'active' && !x.active) return false;
    const months = x.last ? (now - new Date(x.last)) / (30 * DAY) : null;
    if (a.last === 'never' && x.n) return false;
    if (a.last === 'r3' && !(months != null && months <= 3)) return false;
    if (a.last === 'r12' && !(months != null && months <= 12)) return false;
    if (a.last === 'l3' && !(months != null && months > 3)) return false;
    if (a.last === 'l6' && !(months != null && months > 6)) return false;
    if (a.last === 'l12' && !(months != null && months > 12)) return false;
    if (a.last === 'past' && !x.n) return false;
    if (a.cat !== 'all' && c.category !== a.cat) return false;
    if (a.type === 'monthly' && !x.mo) return false;
    if (a.type === 'weekly' && !x.wk) return false;
    if (a.type === 'daily' && !x.dy) return false;
    if (a.type === 'repeat' && x.n < 2) return false;
    if (a.contact === 'email' && !hasMail(c)) return false;
    if (a.contact === 'whatsapp' && !waOf(c)) return false;
    if (a.contact === 'any' && !hasMail(c) && !waOf(c)) return false;
    if (a.skipDays && x.msgAt && (now - new Date(x.msgAt)) / DAY < a.skipDays) return false;
    if (a.skipSame && campaign && O.sent && O.sent.has(campaign + ':' + c.id)) return false;
    return true;
  });
}
async function campaignsView(el) {
  el.innerHTML = '<div class="skeleton" style="height:160px"></div>';
  await Promise.all([loadStats(), loadOffers(true), global.PCRMailSig ? PCRMailSig.get() : null]);
  const offers = O.offers || [], active = offers.filter(o => o.status === 'active');
  const C = S.filters.camp = Object.assign({ type: active.length ? 'o:' + active[0].id : 'g:newyear', add: '', link: bookLink(), gift: false, rent: false, giftUntil: giftUntil0(), pick: [] }, S.filters.camp || {}, { aud: Object.assign({}, AUD_DEF, (S.filters.camp || {}).aud || {}) });
  if (C.type.startsWith('o:') && !active.some(o => 'o:' + o.id === C.type)) C.type = 'g:newyear';
  const year = new Date().getMonth() === 11 ? new Date().getFullYear() + 1 : new Date().getFullYear();
  const offerOf = k => active.find(o => 'o:' + o.id === k);
  const msgOf = () => C.type.startsWith('o:') ? offerMessage(offerOf(C.type), C.link) : withOffer(greetingMessage(C.type.slice(2), year, C.link), C.add ? offerOf(C.add) : null, C.link);
  const gift = () => C.gift && C.type === 'g:newyear' && canEdit(), own = () => gift() || C.rent, rentOf = (m, c) => (C.rent ? global.CuRentals.withRent(m, c) : m);
  const personal = m => (own() ? async c => (gift() ? withGift(rentOf(m, c), c, 'newyear:' + year, C.giftUntil) : rentOf(m, c)) : null);
  if (C.rent) await global.CuRentals.load().catch(e => { C.rent = false; Toast.err('The rental list could not be loaded', e.message); });
  const campaignKey = () => C.type.startsWith('o:') ? 'offer:' + offerOf(C.type).id : `greeting:${C.type.slice(2)}:${C.type === 'g:extend' ? U.todayISO().slice(0, 7) : year}`;   // asking to extend is possible every month
  const sel = (k, opts) => `<select class="select input-sm" data-a="${k}">${opts.map(([v, l]) => `<option value="${v}" ${String(C.aud[k]) === String(v) ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  if (O.sentFor !== campaignKey()) { O.sentFor = campaignKey(); O.sent = new Set(); }
  const picked = new Set(C.pick), list = picked.size ? M.Data.mains().filter(c => picked.has(c.id) && !(C.aud.skipSame && O.sent.has(campaignKey() + ':' + c.id))) : audience(C.aud, campaignKey());
  el.innerHTML = PCRAed.mark(`
    <div class="card"><div class="card-head"><div><h3>${icon('tag')}Offers</h3><p>Limited-time offers with an end date — ended offers stop showing automatically</p></div><span class="spacer"></span>${canEdit() ? `<button class="btn btn-sm btn-primary" data-new-offer>${icon('plus')}New offer</button>` : ''}</div>
      <div class="card-body co-offers">${offers.map(o => { const d = daysTo(o.ends_on); return `<div class="co-offer ${o.status}"><div class="grow"><b>${esc(o.title)}</b><small>${esc((OFFERS[o.kind] || OFFERS.custom).name)} · ${o.status === 'active' ? `ends ${fmtD(o.ends_on)} (${d === 0 ? 'today' : d + ' days left'})` : 'ended ' + fmtD(o.ends_on)} · sent to ${U.int(o.sent || 0)}</small></div>
        <span class="chip sm ${o.status === 'active' ? 't-green' : 't-slate'}">${o.status}</span>${canEdit() ? `<button class="btn btn-xs ghost" data-edit-offer="${o.id}">Edit</button>${o.status === 'active' ? `<button class="btn btn-xs ghost" data-end-offer="${o.id}">End now</button>` : `<button class="btn btn-xs ghost" data-arch-offer="${o.id}">Hide</button>`}` : ''}</div>`; }).join('') || '<p class="muted">No offers yet. Create one with its end date — e.g. the 2 + 1 Monthly Offer.</p>'}</div></div>
    <div class="co-sigrow mt">${icon('edit')}<span>Your signature: <b>${esc(((global.PCRMailSig && PCRMailSig.lines()) || ['not set yet']).join(' · '))}</b></span><button class="btn btn-xs" data-mysig>Change</button></div>
    <div class="co-camp mt">
      <div class="card"><div class="card-head"><h3>${icon('send')}Campaign</h3></div><div class="card-body co-form">
        <label class="field"><span>Send</span><select class="select" data-c="type"><optgroup label="Offers">${active.map(o => `<option value="o:${o.id}" ${C.type === 'o:' + o.id ? 'selected' : ''}>${esc(o.title)} — until ${fmtD(o.ends_on)}</option>`).join('') || '<option disabled>no active offer</option>'}</optgroup>
          <optgroup label="Greetings">${Object.entries(GREETINGS).map(([k, g]) => `<option value="g:${k}" ${C.type === 'g:' + k ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</optgroup></select></label>
        ${C.type.startsWith('g:') ? `<label class="field"><span>Add an offer below the greeting</span><select class="select" data-c="add"><option value="">— no offer —</option>${active.map(o => `<option value="o:${o.id}" ${C.add === 'o:' + o.id ? 'selected' : ''}>${esc(o.title)}</option>`).join('')}</select></label>` : ''}
        ${C.type === 'g:newyear' && canEdit() ? `<div class="co-giftbox ${C.gift ? 'on' : ''}"><label class="switch co-gift"><input type="checkbox" data-c="gift" ${C.gift ? 'checked' : ''}><i></i><span><b>One day free rental</b><small>${C.gift ? 'The e-mail has the "Redeem Now" button. Each customer gets a personal link that works once.' : 'Off: the e-mail goes out without the free day.'}</small></span></label>
          ${C.gift ? `<label class="field"><span>Can be redeemed until</span><input class="input" type="date" data-c="giftUntil" min="${U.todayISO()}" value="${esc(C.giftUntil)}"></label><small class="muted">Requests arrive in <a href="#/free-days">Free days</a> and in your notifications.</small>` : ''}</div>` : ''}
        ${canEdit() ? `<div class="co-giftbox ${C.rent ? 'on' : ''}"><label class="switch co-gift"><input type="checkbox" data-c="rent" ${C.rent ? 'checked' : ''}><i></i><span><b>Show the rental</b><small>${C.rent ? 'Each e-mail shows the car and the return date of the customer. Customers without an open rental get it without.' : 'Off: the e-mail has no rental details.'}</small></span></label></div>` : ''}
        <label class="field"><span>"Explore Offers" button link</span><input class="input" data-c="link" value="${esc(C.link)}"></label>
        <h4 class="co-h">Who receives it</h4>
        <div class="co-picks"><button class="btn btn-sm ${picked.size ? 'btn-primary' : ''}" data-pickc>${icon('people')}${picked.size ? `${picked.size} selected customer${picked.size === 1 ? '' : 's'}` : 'Choose customers one by one'}</button>${picked.size ? `<button class="btn btn-sm ghost" data-pickx>Clear</button><small class="muted">Only these customers. The groups below are not used.</small>` : '<small class="muted">or use the groups below</small>'}<a class="btn btn-sm ghost" href="#/rental-list">${icon('key')}Choose from the rental list</a></div>
        <div class="co-aud ${picked.size ? 'dim' : ''}">
          <label>Rental ${sel('rental', [['none', 'No active rental'], ['all', 'Everyone'], ['active', 'Active rental only']])}</label>
          <label>Last rental ${sel('last', [['any', 'Any'], ['r3', 'Within 3 months'], ['r12', 'Within 12 months'], ['l3', 'More than 3 months ago'], ['l6', 'More than 6 months ago'], ['l12', 'More than 12 months ago'], ['past', 'Rented at least once'], ['never', 'Never rented']])}</label>
          <label>Customer ${sel('cat', [['all', 'Residents + tourists'], ['resident', 'UAE residents'], ['tourist', 'Tourists']])}</label>
          <label>Has rented ${sel('type', [['any', 'Any type'], ['monthly', 'Monthly before'], ['weekly', 'Weekly before'], ['daily', 'Daily before'], ['repeat', '2+ rentals (loyal)']])}</label>
          <label>Contact ${sel('contact', [['email', 'Has e-mail'], ['whatsapp', 'Has WhatsApp'], ['any', 'E-mail or WhatsApp']])}</label>
          <label>Skip if messaged in the last ${sel('skipDays', [[0, 'never skip'], [3, '3 days'], [7, '7 days'], [14, '14 days'], [30, '30 days']])}</label>
          <label class="co-chk"><input type="checkbox" data-a="skipSame" ${C.aud.skipSame ? 'checked' : ''}>Skip customers who already received this campaign</label>
        </div>
        <div class="co-count"><b>${U.int(list.length)}</b> customer${list.length === 1 ? '' : 's'} · ${U.int(list.filter(hasMail).length)} with e-mail · ${U.int(list.filter(c => waOf(c)).length)} with WhatsApp</div>
        ${C.type.startsWith('o:') ? `<div class="notice amber co-why">${icon('info')}<span><b>Why this offer pays (internal):</b> ${esc((OFFERS[offerOf(C.type).kind] || OFFERS.custom).why)}</span></div>` : ''}
        <div class="co-send">
          <button class="btn btn-primary" data-send="personal">${icon('mail')}Personal e-mails (up to 30)</button>
          <button class="btn" data-send="bcc" ${own() ? 'disabled title="Every customer gets a different e-mail (free day or rental details). Use the personal e-mails."' : ''}>${icon('mail')}BCC e-mails · batches of 50</button>
          <button class="btn" data-send="excel">${icon('xls')}Excel for WhatsApp / mail merge</button>
          <button class="btn" data-send="wa">${icon('whatsapp')}WhatsApp one by one</button>
        </div>
        <small class="muted">Personal = "Dear first name", one e-mail each. BCC = one e-mail to many ("Dear Valued Customer"), recipients hidden from each other. Everything opens in Outlook for you to check and send, and is logged on each customer.</small>
      </div></div>
      <div class="card co-prevcard"><div class="card-head"><h3>${icon('eye')}Preview</h3><span class="spacer"></span><small class="muted">${list[0] ? 'for ' + esc(list[0].name) : ''}</small></div><iframe class="co-prev" title="Preview"></iframe></div>
    </div>`);
  // already sent per campaign (for "skip customers who already received this campaign")
  const msg = msgOf(), one = personal(msg), forC = c => (one ? { c, msg: () => one(c) } : { c, msg });
  const shown = list[0] ? rentOf(msg, list[0]) : msg;
  render(gift() ? Object.assign({}, shown, { gift: GIFT(giftPlaceholder(), C.giftUntil) }) : shown, list[0] || null).then(r => { const f = $('.co-prev', el); if (f) f.srcdoc = showMail(r); }).catch(e => Toast.err(e.message));
  el.onchange = e => {
    const a = e.target.dataset.a, k = e.target.dataset.c;
    if (a) { C.aud[a] = e.target.type === 'checkbox' ? e.target.checked : (a === 'skipDays' ? Number(e.target.value) : e.target.value); return campaignsView(el); }
    if (k === 'gift') { C.gift = e.target.checked; if (C.gift && !C.pick.length && C.aud.rental === 'none') { C.aud.rental = 'active'; Toast.ok('Changed to customers with an active rental', 'A free day is added to a running rental. You can change it below.'); } return campaignsView(el); }
    if (k === 'rent') { C.rent = e.target.checked; return campaignsView(el); }
    if (k) { C[k] = e.target.value.trim(); if (k === 'type' && C.type === 'g:extend') C.rent = true; if (k === 'giftUntil' && !C[k]) C[k] = giftUntil0(); if (k === 'link') try { localStorage.setItem('cu_book_link', C.link); } catch (x) { /* */ } return campaignsView(el); }
  };
  el.onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    try {
      if (b.dataset.mysig != null) { await PCRMailSig.editor(); return campaignsView(el); }
      if (b.dataset.pickc != null) return pickCustomers(C.pick, ids => { C.pick = ids; campaignsView(el); });
      if (b.dataset.pickx != null) { C.pick = []; return campaignsView(el); }
      if (b.dataset.newOffer != null) return offerForm(null, () => campaignsView(el));
      if (b.dataset.editOffer) return offerForm(offers.find(o => String(o.id) === b.dataset.editOffer), () => campaignsView(el));
      if (b.dataset.endOffer) { if (!(await Modal.confirm('End this offer now?', 'It will no longer be offered in new messages. Messages already sent stay as they are.', 'End offer'))) return; await API.call('cu_offer_save', { p_id: Number(b.dataset.endOffer), p_data: { status: 'ended' } }); return campaignsView(el); }
      if (b.dataset.archOffer) { await API.call('cu_offer_save', { p_id: Number(b.dataset.archOffer), p_data: { status: 'archived' } }); return campaignsView(el); }
      const how = b.dataset.send; if (!how) return;
      if (!list.length) return Toast.warn('Nobody matches — change who receives it.');
      if (global.PCRMailSig && !(await PCRMailSig.ensure())) return;
      const ck = campaignKey(), mark = cs => cs.forEach(c => O.sent.add(ck + ':' + c.id));
      if (how === 'personal') { const l = list.filter(hasMail).slice(0, 30); const done = await bulkPersonal(l.map(forC), ck); mark(done || []); return campaignsView(el); }
      if (how === 'excel') { await exportList(list.map(forC), 'campaign_' + ck.replace(/[^\w]+/g, '_'), ck); mark(list); return campaignsView(el); }
      if (how === 'wa') return waQueue(list.filter(c => waOf(c)), one || msg, ck, () => campaignsView(el));
      if (how === 'bcc') {
        const l = list.filter(hasMail), batches = []; for (let i = 0; i < l.length; i += 50) batches.push(l.slice(i, i + 50));
        if (!(await Modal.confirm(`Prepare ${batches.length} BCC e-mail${batches.length === 1 ? '' : 's'}?`, `${l.length} recipients in batches of 50 (Bcc, hidden from each other), "Dear Valued Customer". Each e-mail opens in Outlook for you to send.`, 'Prepare'))) return;
        const r = await render(msg, null);
        for (const [i, bt] of batches.entries()) { await openEml({ to: '', bcc: bt.map(c => c.email.trim()), subject: msg.subject, html: r.html, text: r.text, inline: r.inline, name: `${msg.subject} (${i + 1} of ${batches.length})` }); await new Promise(res => setTimeout(res, 400)); }
        await logMsgs(l.map(c => ({ customer_id: c.id, channel: 'email_bcc', kind: msg.kind, template: msg.template, offer_id: msg.offer_id || null, subject: msg.subject, recipient: c.email, campaign: ck })));
        mark(l); O.statsAt = 0; Toast.ok(`${batches.length} BCC e-mail${batches.length === 1 ? '' : 's'} prepared`, 'Check each and press Send.'); return campaignsView(el);
      }
    } catch (err) { Toast.err(err.message); }
  };
}
// WhatsApp one by one: a list with one button per customer (each opens WhatsApp with the personal text)
async function waQueue(list, msg, ck, after) {
  if (global.PCRMailSig && !(await PCRMailSig.ensure())) return;
  Modal.open({ title: `WhatsApp · ${list.length} customer${list.length === 1 ? '' : 's'}`, sub: 'Press Open for each customer — WhatsApp opens with the personal text ready; press Send there', size: 'wide',
    body: `<div class="co-waq">${list.slice(0, 300).map(c => `<div class="co-waqi" data-id="${c.id}"><span class="grow"><b>${esc(c.name)}</b><small>${CT.phone(waOf(c)).ok ? esc(CT.show(waOf(c))) : `<span class="ct-wrongtxt">${CT.html(waOf(c))}</span> — press Open to correct it`}</small></span><button class="btn btn-xs" data-open="${c.id}">${icon('whatsapp')}Open</button></div>`).join('')}</div>${list.length > 300 ? '<small class="muted">First 300 shown — use the Excel option for more.</small>' : ''}`,
    foot: '<button class="btn" data-close>Done</button>',
    onOpen: m => { $('.co-waq', m).onclick = async e => { const b = e.target.closest('[data-open]'); if (!b) return; const c = list.find(x => String(x.id) === b.dataset.open), num = await waAsk(c); if (!num) return; let mm; try { mm = typeof msg === 'function' ? await msg(c) : msg; } catch (x) { return Toast.err(x.message); } const r = await render(mm, c); openWa(num, r.text);
      b.closest('.co-waqi').classList.add('done'); b.textContent = 'Opened'; O.sent && O.sent.add(ck + ':' + c.id);
      await logMsgs([{ customer_id: c.id, channel: 'whatsapp', kind: mm.kind, template: mm.template, offer_id: mm.offer_id || null, subject: '', recipient: num, campaign: ck }]); O.statsAt = 0; };
      Modal._onClose = after; } });
}
function offerForm(o, after) {
  const isNew = !o, kind0 = o ? o.kind : 'two_plus_one';
  const def = new Date(); def.setDate(def.getDate() + 30);
  const pfields = (kind, p) => Object.entries(OFFERS[kind].params).map(([k, v]) => { const val = p && p[k] != null ? p[k] : v;
    const lab = { min_category: 'Eligible cars (optional, e.g. "economy and compact")', monthly_days: 'Free days on monthly', weekly_days: 'Free days on weekly', days: 'Free days', deposit: 'Refundable deposit (AED)', refund_days: 'Deposit refunded after (days from return)', km_per_day: 'Kilometres per day', percent: 'Discount %', months: 'Minimum months', price: 'Weekend price (AED)', headline: 'Headline', details: 'Details (paragraphs)' }[k] || k;
    return k === 'details' ? `<label class="field co-wide"><span>${lab}</span><textarea class="input" rows="4" data-p="${k}">${esc(val)}</textarea></label>` : `<label class="field"><span>${lab}</span><input class="input" data-p="${k}" ${typeof v === 'number' ? 'type="number" step="any"' : ''} value="${esc(val)}"></label>`; }).join('');
  Modal.open({ title: isNew ? 'New offer' : `Edit offer · ${esc(o.title)}`, sub: 'Limited time: the offer stops on its end date', size: 'wide',
    body: `<div class="co-form"><div class="co-grid"><label class="field"><span>Offer</span><select class="select" name="kind" ${isNew ? '' : 'disabled'}>${Object.entries(OFFERS).map(([k, x]) => `<option value="${k}" ${k === kind0 ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
      <label class="field"><span>Title (shown to customers)</span><input class="input" name="title" value="${esc(o ? o.title : '')}"></label>
      <label class="field"><span>Offer ends on *</span><input class="input" type="date" name="ends_on" min="${U.todayISO()}" value="${esc(o ? String(o.ends_on).slice(0, 10) : def.toISOString().slice(0, 10))}"></label></div>
      <div class="co-grid" data-params>${pfields(kind0, o && o.params)}</div><div class="notice co-why" data-why>${icon('info')}<span>${esc(OFFERS[kind0].why)}</span></div></div>`,
    foot: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="ofSave">${isNew ? 'Create offer' : 'Save'}</button>`,
    onOpen: m => {
      const nm = n => m.querySelector(`[name="${n}"]`);
      const titleDef = k => ({ two_plus_one: '2 + 1 Monthly Offer', free_days: 'Extra free days on weekly and monthly rentals', free_2days: '2 days free rental', winback: 'Welcome back — monthly discount', upgrade: 'Free upgrade on monthly rentals', referral: 'Refer a friend', long_term: 'Long-term rental offer', weekend: 'Weekend special', custom: '' })[k];
      if (isNew) nm('title').value = titleDef(kind0);
      nm('kind').onchange = () => { const k = nm('kind').value; $('[data-params]', m).innerHTML = PCRAed.mark(pfields(k)); $('[data-why] span', m).textContent = OFFERS[k].why; nm('title').value = titleDef(k); };
      $('#ofSave', m).onclick = async () => {
        try { const k = nm('kind').value, params = {}; $$('[data-p]', m).forEach(i => { params[i.dataset.p] = i.type === 'number' ? Number(i.value || 0) : i.value.trim(); });
          if (!nm('ends_on').value) return Toast.warn('Choose the date the offer ends.');
          await API.call('cu_offer_save', { p_id: o ? o.id : null, p_data: { kind: k, title: nm('title').value.trim() || titleDef(k), params, ends_on: nm('ends_on').value } });
          Toast.ok(isNew ? 'Offer created' : 'Offer saved'); Modal.close(); await loadOffers(true); after && after(); } catch (e) { Toast.err(e.message); } };
    } });
}

/** tick customers one by one */
function pickCustomers(now, done) {
  const set = new Set(now), all = M.Data.mains(); let only = false;
  Modal.open({ title: 'Choose customers', sub: 'Search by name, mobile, e-mail or company, tick, then press Use', size: 'wide',
    body: `<div class="co-pickh"><input class="input" name="q" placeholder="Search…" autocomplete="off"><label class="check"><input type="checkbox" name="act"><span></span>Active rental only</label><label class="check"><input type="checkbox" name="only"><span></span>Selected only</label></div><div class="co-waq co-pickl"></div><small class="muted" data-n></small>`,
    foot: '<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="pkGo">Use</button>',
    onOpen: m => {
      const q = m.querySelector('[name=q]'), box = $('.co-pickl', m), act = m.querySelector('[name=act]');
      const run = () => { const t = q.value.trim().toLowerCase(); const l = all.filter(c => (!t || c.search.includes(t)) && (!act.checked || st(c).active) && (!only || set.has(c.id))).sort((a, b) => (set.has(b.id) - set.has(a.id)) || (st(b).active - st(a).active) || String(a.name).localeCompare(b.name));
        box.innerHTML = PCRAed.mark(l.slice(0, 150).map(c => `<label class="co-waqi co-pk"><input type="checkbox" data-id="${c.id}" ${set.has(c.id) ? 'checked' : ''}><span class="grow"><b>${esc(c.name)}</b><small>${hasMail(c) ? esc(c.email) : '<span class="ct-wrongtxt">no e-mail</span>'}${waOf(c) ? ' · +' + esc(waOf(c)) : ''}</small></span>${st(c).active ? `<span class="chip sm t-green">${esc(st(c).ref || 'active rental')}</span>` : ''}</label>`).join('') || '<small class="muted">Nobody found.</small>');
        $('[data-n]', m).textContent = `${set.size} selected${l.length > 150 ? ` · first 150 of ${U.int(l.length)} shown, search to find more` : ''}`; };
      q.oninput = U.debounce(run, 150); act.onchange = run; m.querySelector('[name=only]').onchange = e => { only = e.target.checked; run(); };
      box.onchange = e => { const i = e.target.dataset.id; if (!i) return; if (e.target.checked) set.add(Number(i)); else set.delete(Number(i)); $('[data-n]', m).textContent = `${set.size} selected`; }; run(); q.focus();
      $('#pkGo', m).onclick = () => { Modal.close(); done([...set]); };
    } });
}

/* ------------------------------ #/free-days (requests from the New Year e-mail) ------------------------------ */
const GCHIP = { sent: ['t-sky', 'Offered'], requested: ['t-amber', 'Waiting for you'], confirmed: ['t-green', 'Confirmed'], declined: ['t-slate', 'Declined'] };
const local16 = v => (v ? String(v).replace(' ', 'T').slice(0, 16) : ''), plusDays = (v, n) => { if (!v) return ''; const d = new Date(v + ':00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 16); };
const longDT = v => { const x = local16(v); if (!x) return ''; const h = +x.slice(11, 13); return `${longD(x)}, ${h % 12 || 12}:${x.slice(14, 16)} ${h >= 12 ? 'PM' : 'AM'}`; };
/** the confirmation that the customer gets */
function giftConfirmed(g, v) {
  const rows = [['Contract', v.contract], ['Vehicle', v.vehicle], ['Free day added', `${g.days} day${g.days === 1 ? '' : 's'}`], ['New return date', `<span style="color:#FF5A64;">${longDT(v.new_to)}</span>`]].filter(r => r[1]).map(r => [esc(r[0]), /^<|<br>/.test(r[1]) ? r[1] : esc(r[1])]);
  return { kind: 'gift', template: 'gift_confirmed', subject: 'Your free rental day is confirmed · Premium Car Rentals', title: 'Your free rental day is confirmed', intro: ['Your free day has been added to your rental.\nEnjoy the extra time on the road.', v.note].filter(Boolean),
    cta: { url: bookLink(), label: 'Explore Offers' }, paras: ['Salik, traffic fines, fuel and extra kilometres are charged as usual. If a date is not right, simply reply to this e-mail.'],
    art: { banner: { base: 'base-fireworks', small: 'Your free day is', big: 'Confirmed' }, alt: 'Your free day is confirmed', line: ['One more day', 'on the road.'], card: { title: 'Your rental', rows } } };
}
async function freeDaysView(el, rest) {
  const f = S.filters.gd = Object.assign({ st: 'requested' }, S.filters.gd || {}), focus = rest && Number(rest[0]); if (focus) history.replaceState(null, '', '#/free-days');
  el.innerHTML = '<div class="skeleton" style="height:140px"></div>'; let list, n;
  try { [list, n] = await Promise.all([API.call('cu_gifts', { p_status: f.st }), API.call('cu_gift_count')]); } catch (e) { el.innerHTML = PCRAed.mark(`<div class="notice rose">${icon('alert')}<span>${/could not find|does not exist|schema cache/i.test(e.message) ? 'Run <b>migrations/SQL_103.sql</b> in Supabase first.' : esc(e.message)}</span></div>`); return; }
  giftBadge(n.requested);
  el.innerHTML = PCRAed.mark(`<div class="notice">${icon('info')}<span>Customers press <b>Redeem Now</b> in the New Year e-mail. Look up the contract in Caryaati, enter the return date here and send the confirmation. PRS changes nothing in Caryaati: extend the contract there too.</span></div>
    <div class="filter-chips mt">${[['requested', 'Waiting for you'], ['confirmed', 'Confirmed'], ['sent', 'Offered, not redeemed'], ['declined', 'Declined'], ['all', 'All']].map(([k, l]) => `<a class="fchip ${f.st === k ? 'active' : ''}" data-st="${k}">${l}${n[k] != null ? ` <em>${U.int(n[k])}</em>` : ''}</a>`).join('')}</div><div id="coGiftT" class="mt"></div>`);
  $$('[data-st]', el).forEach(a => { a.onclick = () => { f.st = a.dataset.st; freeDaysView(el); }; });
  const t = new DataTable($('#coGiftT', el), { title: 'Free days', exportName: 'free_days', rowKey: r => r.id, pageSize: 50, columns: [
    { key: 'customer', label: 'Customer', html: r => `<b>${esc(r.customer)}</b><small class="co-sub">${esc(r.email || 'no e-mail')}</small>` },
    { key: 'request', label: 'Sent by the customer', get: r => (r.request || {}).mobile || '', html: r => { const q = r.request || {}; return q.mobile ? `<small>${esc(q.mobile)}${q.plate ? ' · ' + esc(q.plate) : ''}${q.note ? `<br>${esc(q.note)}` : ''}</small>` : `<small class="muted">${r.opened_at ? 'opened the page ' + ago(r.opened_at) : 'not opened yet'}</small>`; } },
    { key: 'open', label: 'Open in Caryaati', get: r => ((r.open || []).find(x => x.open) || {}).no || '', html: r => { const x = (r.open || []).find(k => k.open); return x ? `<b class="mono">${esc(x.no)}</b><small class="co-sub">${esc(x.vehicle || '')} · until ${fmtD(x.to)}</small>` : '<small class="muted">none in the last report</small>'; } },
    { key: 'status', label: 'Status', html: r => `<span class="chip sm ${GCHIP[r.status][0]}">${r.expired ? 'Not redeemed in time' : GCHIP[r.status][1]}</span><small class="co-sub">${r.status === 'confirmed' ? 'return ' + fmtD(r.new_to) + ' · ' + esc(r.decided_by || '') : r.status === 'requested' ? ago(r.requested_at) : r.status === 'declined' ? esc(r.note) : 'until ' + fmtD(r.expires_on)}</small>` },
    { key: 'act', label: '', html: r => !canEdit() || r.status === 'declined' ? '' : `<span class="co-acts"><button class="btn btn-xs ${r.status === 'requested' ? 'btn-primary' : ''}" data-gok="${r.id}">${r.status === 'confirmed' ? 'Correct / send again' : 'Confirm'}</button>${r.status === 'requested' ? `<button class="btn btn-xs ghost" data-gno="${r.id}">Decline</button>` : ''}</span>` }
  ], emptyText: f.st === 'requested' ? 'No request is waiting.' : 'Nothing in this list.' }); t.setRows(list);
  const open = async id => { const g = list.find(x => x.id === id) || (await API.call('cu_gifts', { p_id: id }))[0]; if (g && canEdit() && g.status !== 'declined') giftConfirm(g, () => freeDaysView(el)); };
  el.onclick = e => { const a = e.target.closest('[data-gok]'), b = e.target.closest('[data-gno]'); if (a) open(Number(a.dataset.gok)); if (b) { const g = list.find(x => x.id === Number(b.dataset.gno));
    Modal.open({ title: `Decline · ${esc(g.customer)}`, sub: 'No e-mail is sent. Tell the customer yourself if needed.', body: '<label class="field"><span>Reason (only for your team) *</span><input class="input" name="why"></label>', foot: '<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="gnGo">Decline</button>',
      onOpen: m => { $('#gnGo', m).onclick = async () => { try { await API.call('cu_gift_decide', { p_id: g.id, p_do: 'decline', p_data: { note: m.querySelector('[name=why]').value } }); Toast.ok('Declined'); Modal.close(); freeDaysView(el); } catch (x) { Toast.err(x.message); } }; } }); } };
  if (focus) open(focus);
}
async function giftConfirm(g, after) {
  if (global.PCRMailSig && !(await PCRMailSig.ensure())) return; const c = S.byId.get(g.customer_id) || { id: g.customer_id, name: g.customer, email: g.email }, x = (g.open || []).find(k => k.open) || {}, q = g.request || {}, again = g.status === 'confirmed';
  const v0 = again ? { contract: g.contract_no, vehicle: g.vehicle, from: local16(g.rent_from), to: local16(g.rent_to), new_to: local16(g.new_to), note: g.note } : { contract: x.no || '', vehicle: x.vehicle || '', from: local16(x.from), to: local16(x.to), new_to: plusDays(local16(x.to), g.days), note: '' };
  Modal.open({ title: `${again ? 'Free day' : 'Confirm the free day'} · ${esc(g.customer)}`, sub: 'Enter the return date from Caryaati, check the e-mail, then save and open it. The customer sees only the new return date', size: 'wide co-xl',
    body: `<div class="co-compose"><div class="co-left">${q.mobile || q.plate || q.note ? `<div class="notice">${icon('info')}<span>From the customer: <b>${esc(q.mobile || '')}</b>${q.plate ? ' · ' + esc(q.plate) : ''}${q.note ? '<br>' + esc(q.note) : ''}</span></div>` : ''}
        ${x.no && !again ? `<small class="muted">Filled in from the last Caryaati report. Please check it in Caryaati.</small>` : ''}
        <label class="field"><span>To (e-mail)</span><input class="input" name="to" value="${esc(U.emailTo(c.email || g.email || ''))}"></label>
        <div class="co-grid2"><label class="field"><span>Contract number</span><input class="input" name="contract" value="${esc(v0.contract)}"></label><label class="field"><span>Vehicle</span><input class="input" name="vehicle" value="${esc(v0.vehicle)}" placeholder="e.g. Nissan Sunny · 12345"></label></div>
        <label class="field"><span>Rental from (only kept in PRS)</span><input class="input" type="datetime-local" name="from" value="${v0.from}"></label><label class="field"><span>Rental until (before the free day) *</span><input class="input" type="datetime-local" name="to_at" value="${v0.to}"></label>
        <label class="field"><span>New return date and time *</span><input class="input" type="datetime-local" name="new_to" value="${v0.new_to}"><small>Filled in: ${g.days} day later. You can change it.</small></label>
        <label class="field"><span>Extra line for the customer (optional)</span><textarea class="input" name="note" rows="2">${esc(v0.note)}</textarea></label></div>
      <div class="co-right"><iframe class="co-prev" title="Preview"></iframe></div></div>`,
    foot: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="gcGo">${icon('mail')}${again ? 'Save and open the e-mail' : 'Confirm and open the e-mail'}</button>`,
    onOpen: m => {
      const nm = n => m.querySelector(`[name="${n}"]`), val = () => ({ contract: nm('contract').value.trim(), vehicle: nm('vehicle').value.trim(), from: nm('from').value, to: nm('to_at').value, new_to: nm('new_to').value, note: nm('note').value.trim() });
      const show = async () => { const v = val(), r = await render(giftConfirmed(g, v), c), fr = $('.co-prev', m); if (fr) fr.srcdoc = showMail(r); }; let own = again;
      nm('new_to').onchange = () => { own = true; show(); }; nm('to_at').onchange = () => { if (!own) nm('new_to').value = plusDays(nm('to_at').value, g.days); show(); }; ['contract', 'vehicle', 'note'].forEach(n => { nm(n).oninput = U.debounce(show, 300); }); nm('from').onchange = show; show();
      $('#gcGo', m).onclick = async () => { try {
        const v = val(), to = nm('to').value.trim(); if (!CT.mail(to).ok) { nm('to').focus(); return Toast.err('Enter a valid e-mail address.'); }
        await API.call('cu_gift_decide', { p_id: g.id, p_do: 'confirm', p_data: v }); const msg = giftConfirmed(g, v), r = await render(msg, c), op = await openEml({ to: CT.mail(to).value, subject: msg.subject, html: r.html, text: r.text, inline: r.inline, name: `Free day confirmed ${c.name}` });
        await logMsgs([{ customer_id: c.id, channel: 'email', kind: 'gift', template: msg.template, subject: msg.subject, recipient: CT.mail(to).value, campaign: g.campaign }]);
        Toast.ok(op ? 'Confirmed. The e-mail is open in Outlook' : 'Confirmed. The e-mail was downloaded (.eml)', 'Check it and press Send. Extend the contract in Caryaati too.'); O.statsAt = 0; Modal.close(); after();
      } catch (e) { Toast.err(e.message); } };
    } });
}
const giftBadge = n => { const b = $('[data-badge="freedays"]'); if (b) b.textContent = n ? U.int(n) : ''; };
let lastGift = null;
async function pollGifts() { try { const r = await API.call('cu_gift_count'); giftBadge(r.requested); if (lastGift != null && r.requested > lastGift) Toast.ok('A customer redeemed the free rental day', 'Messages → Free days'); lastGift = r.requested; } catch (e) { /* SQL_103 not run yet, no right, offline */ } }

/* ------------------------------ #/rental-check (Caryaati report) ------------------------------ */
const MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
function cdt(v) {   // "07-Dec-2026 6:25 PM" (also 2026-12-07 18:25, 07/12/2026)
  const s = String(v || '').trim(); let m = /^(\d{1,2})[-\s/]([A-Za-z]{3})[A-Za-z]*[-\s/](\d{4})(?:\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?)?/.exec(s), p2 = n => String(n).padStart(2, '0');
  if (m) { let h = Number(m[4] || 0); if (m[6]) { h = h % 12 + (/p/i.test(m[6]) ? 12 : 0); } return `${m[3]}-${p2(MON[m[2].toLowerCase()] + 1)}-${p2(m[1])}T${p2(h)}:${m[5] || '00'}`; }
  m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(s); if (m) return `${m[1]}-${m[2]}-${m[3]}T${m[4] || '00'}:${m[5] || '00'}`;
  m = /^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})(?:\s+(\d{1,2}):(\d{2}))?/.exec(s); if (m) return `${m[3]}-${p2(m[2])}-${p2(m[1])}T${p2(m[4] || 0)}:${m[5] || '00'}`;
  return '';
}
async function readTable(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  if ((buf[0] === 0xD0 && buf[1] === 0xCF) || (buf[0] === 0x50 && buf[1] === 0x4B)) { await Libs.load('xlsx'); const wb = XLSX.read(buf, { type: 'array', raw: false }); return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' }); }
  let text = new TextDecoder('utf-8').decode(buf); if (text.includes('�')) text = new TextDecoder('windows-1252').decode(buf);
  text = text.replace(/^﻿/, ''); const first = text.split(/\r?\n/, 1)[0];
  return M.parseDelimited(text, first.includes('\t') ? '\t' : ',');
}
async function rentalCheckView(el) {
  el.innerHTML = '<div class="skeleton" style="height:120px"></div>';
  let sum; try { sum = await API.call('cu_ext_summary'); } catch (e) { el.innerHTML = PCRAed.mark(`<div class="notice rose">${icon('alert')}<span>${esc(e.message)}</span></div>`); return; }
  const imp = sum.imports[0];
  el.innerHTML = PCRAed.mark(`<div class="notice">${icon('info')}<span>Import the Caryaati <b>Contract Details</b> report (Reports → Contract Details, all statuses). PRS only uses it to know which customers have a rental <b>open in Caryaati</b>, when they last rented and how often — for document reminders and offers. It does not create or change rentals or customers. The same file is used by the Deposit Waiver and the Vehicles Center: upload it once, in any of them. Import it again any time; contracts are updated by number.</span></div>
    <div class="mt" data-si-strip="contracts"></div>
    <div class="kpis mt">${[['t-sky', 'database', 'Caryaati contracts', sum.total, imp ? 'last import ' + ago(imp.created_at) + ' · ' + esc(imp.created_by || '') : 'not imported yet'], ['t-green', 'key', 'Open in Caryaati', sum.open, `${U.int(sum.open_matched)} linked to a customer`],
      ['t-amber', 'alert', 'Open, not linked', sum.open - sum.open_matched, 'link them to the right customer below'], ['t-violet', 'people', 'Customers with history', sum.customers, 'matched by mobile + name, e-mail or name']].map(k => `<div class="card kpi ${k[0]}"><div class="kpi-top"><span class="kpi-ico">${icon(k[1])}</span><span class="kpi-label">${k[2]}</span></div><div class="kpi-value">${U.int(k[3])}</div><div class="kpi-sub">${k[4]}</div></div>`).join('')}</div>
    ${M.canC('import') ? `<div class="card mt"><div class="card-body co-imp"><label class="dropzone co-drop" id="coDrop"><input type="file" accept=".xls,.xlsx,.csv,.txt" hidden><b>${icon('upload')}Choose the Contract Details file</b><small>ContractDetails_YYYYMMDD.xls — tab separated or Excel</small></label><div id="coImpStat" class="muted"></div></div></div>` : ''}
    <div class="co-send mt"><a class="btn btn-sm" href="#/customers/all?rental=active">${icon('people')}Customers with an active rental</a><a class="btn btn-sm" href="#/customers/all?rental=caryaati">Active in Caryaati</a><a class="btn btn-sm" href="#/reminders">${icon('alert')}Their document reminders</a></div>
    <div id="coOpenT" class="mt"></div>`);
  if (global.PCR.Shared) global.PCR.Shared.strip($('[data-si-strip]', el), ['contracts']);
  const t = new DataTable($('#coOpenT', el), { title: 'Open Caryaati contracts', exportName: 'caryaati_open_contracts', rowKey: r => r.contract_no, pageSize: 50,
    columns: [
      { key: 'contract_no', label: 'Contract', html: r => `<b class="mono">${r.contract_no}</b><small class="co-sub">${esc(r.rental_type || '')}</small>` },
      { key: 'customer_name', label: 'Caryaati customer', html: r => `<b>${esc(r.customer_name)}</b><small class="co-sub">${esc(r.mobile || '')} · ${esc(r.email || '')}</small>` },
      { key: 'vehicle', label: 'Vehicle', html: r => `<span class="mono">${esc(r.plate || '')}</span><small class="co-sub">${esc(r.vehicle || '')}</small>` },
      { key: 'dropoff_at', label: 'Pickup → return', html: r => `<small>${fmtD(r.pickup_at)} → <b>${fmtD(r.dropoff_at)}</b></small>` },
      { key: 'customer', label: 'PRS customer', get: r => r.customer || '', html: r => r.customer_id ? `<a href="#/customer/${r.customer_id}" class="cu-link">${esc(r.customer)}</a><small class="co-sub">${esc(r.match_kind || '')}</small>` : '<span class="chip sm t-amber">not linked</span>' },
      { key: 'docs', label: 'Documents', get: r => '', html: r => { const c = S.byId.get(r.customer_id); if (!c) return ''; const is = docIssues(c, 30); return is.length ? is.map(i => `<span class="chip sm ${i.state === 'expired' ? 't-rose' : 't-amber'}">${esc(i.label)} ${i.state === 'expired' ? 'expired' : 'expiring'}</span>`).join(' ') : '<span class="chip sm t-green">valid</span>'; } },
      { key: 'act', label: '', html: r => M.canC('edit') ? `<button class="btn btn-xs ghost" data-link="${r.contract_no}">${r.customer_id ? 'Change' : 'Link'}</button>` : '' }
    ], emptyText: 'No open contracts — import the Caryaati report.' });
  t.setRows(sum.open_list);
  const dz = $('#coDrop', el);
  if (dz) { const inp = $('input', dz); inp.onchange = () => inp.files[0] && importFile(inp.files[0], el); dz.ondragover = e => e.preventDefault(); dz.ondrop = e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) importFile(f, el); }; }
  el.onclick = e => { const b = e.target.closest('[data-link]'); if (!b) return; e.stopPropagation(); linkDialog(sum.open_list.find(r => String(r.contract_no) === b.dataset.link), () => rentalCheckView(el)); };
}
/** the ContractDetails report as rows for the rental check */
async function readExt(file, table) {
  const tb = (table || await readTable(file)).filter(r => r && r.some(x => String(x).trim() !== ''));
  const h = (tb[0] || []).map(x => String(x).trim().toLowerCase().replace(/[^a-z]/g, ''));
  const col = (...names) => { for (const n of names) { const i = h.indexOf(n); if (i >= 0) return i; } return -1; };
  const I = { no: col('contractno', 'contract', 'contractnumber'), name: col('customername', 'customer'), email: col('email'), mobile: col('mobile', 'mobileno'), vehicle: col('vehicle'), plate: col('carno', 'plate', 'plateno'),
    pick: col('pickup', 'pickupdate'), drop: col('dropoff', 'dropoffdate', 'returndate'), days: col('days'), status: col('contractstatus', 'status'), type: col('rentaltype'), company: col('companyname'), total: col('totalamount'), bal: col('balance') };
  if (I.no < 0 || I.status < 0 || I.name < 0) throw new Error('This is not the Caryaati Contract Details report (ContractNo., CustomerName and ContractStatus columns are needed).');
  const g = (r, i) => (i >= 0 ? String(r[i] == null ? '' : r[i]).trim() : '');
  const rows = tb.slice(1).map(r => ({ contract_no: g(r, I.no).replace(/\D/g, ''), customer_name: g(r, I.name), email: g(r, I.email), mobile: g(r, I.mobile), vehicle: g(r, I.vehicle), plate: g(r, I.plate),
    pickup_at: cdt(g(r, I.pick)), dropoff_at: cdt(g(r, I.drop)), days: g(r, I.days).replace(/[^\d]/g, ''), status: g(r, I.status), rental_type: g(r, I.type), company_name: g(r, I.company),
    total_amount: g(r, I.total).replace(/[^\d.-]/g, ''), balance: g(r, I.bal).replace(/[^\d.-]/g, '') })).filter(r => r.contract_no);
  return { rows, open: rows.filter(r => /^open/i.test(r.status)).length, headers: tb[0] || [] };
}
async function saveExt(rows, name, say) {
  let id = null, done = 0; const B = 400, n = { rows: rows.length, new: 0, changed: 0, counted: false };
  for (let i = 0; i < rows.length; i += B) {
    const part = rows.slice(i, i + B), last = i + B >= rows.length;
    const r = await API.call('cu_ext_import', { p_import: id, p_file: name, p_rows: part, p_finish: last }); id = r.import_id; done += part.length;
    if (r.new != null) { n.new += r.new; n.changed += r.changed; n.counted = true; }
    say(`importing… ${U.int(done)} of ${U.int(rows.length)}`);
  }
  n.text = n.counted ? `${U.int(n.new)} new · ${U.int(n.changed)} changed · ${U.int(rows.length - n.new - n.changed)} same` : `${U.int(rows.length)} contracts`; return n;
}
async function importFile(file, el, after, table) {
  const stat = $('#coImpStat', el), say = t => { if (stat) stat.innerHTML = PCRAed.mark(t); }, SH = global.PCR.Shared;
  try {
    say('Reading the file…'); const tb = table || await readTable(file);
    if (!table && global.CuRentals && global.CuRentals.parse(tb)) return global.CuRentals.take(file, el, rentalCheckView);      // the other report (Rental Contracts): v140
    const { rows, open, headers } = await readExt(file, tb); let sh = null; const div = document.createElement('div');
    const p = Modal.confirm(`Import ${U.int(rows.length)} Caryaati contracts?`, `${U.int(open)} open, ${U.int(rows.length - open)} closed. Here they are used only to see which customers have an active rental — nothing else in the Customers Base is changed.`, 'Import');
    if (SH && SH.kindOf(headers) === 'contracts') { sh = SH.box(div, { kind: 'contracts', file, from: 'cu', only: false }); const m = $('#modal'), b = $('p.muted', m).parentElement; m.classList.remove('narrow'); div.className = 'mt'; b.appendChild(div); }
    if (!(await p)) { say(''); return; }
    const n = await saveExt(rows, file.name, t => say(U.esc(t[0].toUpperCase() + t.slice(1))));
    if (sh) sh.saved(n).then(() => sh.go());
    O.statsAt = 0; Toast.ok(`${U.int(rows.length)} Caryaati contracts imported`, `${U.int(open)} open · ${n.text}`); (after || rentalCheckView)(el);
  } catch (e) { say(''); Toast.err('Import failed', e.message); }
}
/* v125: files uploaded in another section are imported here by the same code */
if (global.PCR.Shared) global.PCR.Shared.host('cu', {
  ready: async () => { for (let i = 0; i < 400 && !(S.me && S.loaded); i++) await U.sleep(150); if (!S.me) throw new Error('the Customers Base did not open'); },
  run: async (kind, file, say) => {
    if (kind === 'customers') return M.Import.auto(file, say);
    say('reading the file…'); const { rows } = await readExt(file); return saveExt(rows, file.name, say);
  }
});
function linkDialog(r, after) {
  Modal.open({ title: `Link Caryaati contract ${r.contract_no}`, sub: `${esc(r.customer_name)} · ${esc(r.mobile || '')} · ${esc(r.email || '')}`, size: 'wide',
    body: `<label class="field"><span>Find the PRS customer</span><input class="input" name="q" value="${esc(r.customer_name)}"></label><div class="co-waq" data-res></div>`,
    foot: `<button class="btn" data-close>Cancel</button>${r.customer_id ? '<button class="btn" id="lkNone">Remove link</button>' : ''}`,
    onOpen: m => {
      const q = m.querySelector('[name=q]'), box = $('[data-res]', m);
      const run = () => { const t = q.value.trim().toLowerCase(); const hits = t.length < 2 ? [] : M.Data.mains().filter(c => c.search.includes(t)).slice(0, 30);
        box.innerHTML = PCRAed.mark(hits.map(c => `<div class="co-waqi"><span class="grow"><b>${esc(c.name)}</b><small>${esc(c.mobile ? '+' + c.mobile : '')} · ${esc(c.email || '')}</small></span><button class="btn btn-xs" data-pick="${c.id}">Link</button></div>`).join('') || '<small class="muted">No customer found — type part of the name, mobile or e-mail.</small>'); };
      q.oninput = run; run();
      box.onclick = async e => { const b = e.target.closest('[data-pick]'); if (!b) return; try { await API.call('cu_ext_link', { p_contract: r.contract_no, p_customer: Number(b.dataset.pick) }); Toast.ok('Linked'); O.statsAt = 0; Modal.close(); after(); } catch (err) { Toast.err(err.message); } };
      const n = $('#lkNone', m); if (n) n.onclick = async () => { try { await API.call('cu_ext_link', { p_contract: r.contract_no, p_customer: null }); O.statsAt = 0; Modal.close(); after(); } catch (err) { Toast.err(err.message); } };
    } });
}

/* ------------------------------ #/doc-updates (documents sent by customers through the secure link) ------------------------------ */
const SLOT_LABEL = { eid_front: 'Emirates ID · front', eid_back: 'Emirates ID · back', dl_front: 'UAE licence · front', dl_back: 'UAE licence · back', passport: 'Passport · photo page', visa: 'Visa / entry stamp',
  home_front: 'Home licence · front', home_back: 'Home licence · back', ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`idp_${i + 1}`, `Int. permit · page ${i + 1}`])), idl_front: 'Int. licence · front', idl_back: 'Int. licence · back', other: 'Other' };
const DOC_FIELDS = { eid: [['eid_no', 'Emirates ID number'], ['eid_expiry', 'Emirates ID expiry']], dl: [['dl_no', 'UAE licence number'], ['dl_expiry', 'UAE licence expiry']],
  passport: [['passport_no', 'Passport number'], ['passport_expiry', 'Passport expiry']], idl: [['idl_no', 'Int. licence number'], ['idl_expiry', 'Int. licence expiry']] };
const STATUS_CHIP = { submitted: ['t-amber', 'Waiting for review'], accepted: ['t-green', 'Accepted'], rejected: ['t-rose', 'Rejected'], open: ['t-sky', 'Link sent'], expired: ['t-slate', 'Link expired'], replaced: ['t-slate', 'Replaced by a newer link'] };
const fileCache = new Map();
async function fileUrl(id) {
  if (fileCache.has(id)) return fileCache.get(id);
  const f = await API.call('cu_doc_file', { p_upload: id }); const u8 = await Files.bytes(f, 'b64');   // database or Storage
  const v = { url: URL.createObjectURL(new Blob([u8], { type: f.mime })), mime: f.mime }; fileCache.set(id, v); return v;
}
function reqCard(r) {
  const chip = STATUS_CHIP[r.status] || ['t-slate', r.status], det = r.details || {};
  const typed = Object.entries(det).filter(([k]) => k !== 'note').map(([k, v]) => `<span class="chip sm plain">${esc((Object.values(DOC_FIELDS).flat().find(f => f[0] === k) || [k, k])[1])}: <b>${esc(/expiry/.test(k) ? fmtD(v) : v)}</b></span>`).join(' ');
  return `<div class="card co-req" data-req="${r.id}"><div class="card-head"><div><h3><a href="#/customer/${r.customer_id}" class="cu-link">${esc(r.customer)}</a></h3>
      <p>${esc(r.docs.map(d => ({ eid: 'Emirates ID', dl: 'UAE licence', passport: 'Passport', idl: 'International licence', home: 'Home country licence', idp: 'International Driving Permit' })[d] || d).join(' · '))} · ${r.submitted_at ? 'received ' + ago(r.submitted_at) + ' (' + new Date(r.submitted_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) + ')' : 'link sent ' + ago(r.created_at) + ' by ' + esc(r.created_by || '') + (r.opened_at ? ' · opened ' + ago(r.opened_at) : ' · not opened yet')}</p></div>
      <span class="spacer"></span><span class="chip ${chip[0]}">${chip[1]}</span></div>
    <div class="card-body">${r.files.length ? `<div class="co-files">${r.files.map(f => `<button type="button" class="co-file" data-file="${f.id}" title="${esc(SLOT_LABEL[f.slot] || f.slot)}"><span class="co-thumb" data-thumb="${f.id}">${f.mime === 'application/pdf' ? 'PDF' : ''}</span><small>${esc(SLOT_LABEL[f.slot] || f.slot)}</small></button>`).join('')}</div>` : ''}
      ${typed ? `<div class="co-typed"><small class="muted">Typed by the customer (check against the photo):</small> ${typed}</div>` : ''}${det.note ? `<div class="co-typed"><small class="muted">Note:</small> ${esc(det.note)}</div>` : ''}
      ${r.review_note || r.reviewed_by ? `<small class="muted">${r.status === 'rejected' ? 'Rejected' : 'Reviewed'} by ${esc(r.reviewed_by || '')} ${ago(r.reviewed_at)}${r.review_note ? ' · ' + esc(r.review_note) : ''}</small>` : ''}
      ${r.status === 'submitted' && canEdit() ? `<div class="co-send mt-sm"><button class="btn btn-sm btn-primary" data-accept="${r.id}">${icon('check')}Accept &amp; update profile</button><button class="btn btn-sm" data-reject="${r.id}">${icon('x')}Reject</button></div>` : ''}
      ${['rejected', 'expired', 'replaced'].includes(r.status) && (canEdit() || M.canC('delete')) ? `<div class="co-send mt-sm">${canEdit() && r.status !== 'replaced' ? `<button class="btn btn-sm" data-again="${r.customer_id}">${icon('send')}Send a new link</button>` : ''}${M.canC('delete') ? `<button class="btn btn-sm co-del" data-del="${r.id}">${icon('trash')}Delete permanently</button>` : ''}</div>` : ''}</div></div>`;
}
async function bindReqs(box, list, reload) {
  // thumbnails
  for (const r of list) for (const f of r.files) { if (f.mime === 'application/pdf') continue; const t = $(`[data-thumb="${f.id}"]`, box); if (!t) continue; if (!fileCache.has(f.id)) t.classList.add('skeleton');
    fileUrl(f.id).then(v => { t.style.backgroundImage = `url("${v.url}")`; t.classList.remove('skeleton'); }).catch(() => t.classList.remove('skeleton')); }
  box.onclick = async e => {
    const fb = e.target.closest('[data-file]');
    if (fb) { e.stopPropagation(); const fid = Number(fb.dataset.file), ff = list.flatMap(x => x.files).find(x => x.id === fid) || {};
      if (/pdf|heic/.test(ff.mime || '')) { const w = window.open('', '_blank'); const v = await fileUrl(fid); if (w) w.location = v.url; else window.open(v.url, '_blank', 'noopener'); return; }
      // opens at once with a skeleton; the photo fades in when it has arrived
      const mm = Modal.open({ title: esc(fb.title), size: 'wide', body: `<div class="co-big fv-stage"><div class="skeleton fv-sk"></div><div class="fv-msg"><span class="fv-spin"></span>Loading the photo…</div></div>`,
        foot: `<button class="btn" data-close>Close</button>` });
      let v; try { v = await fileUrl(fid); } catch (err) { $('.co-big', mm).innerHTML = PCRAed.mark(`<div class="notice rose">${icon('alert')}<span>${esc(err.message)}</span></div>`); return; }
      if (!mm.isConnected || !$('.co-big', mm)) return;
      Modal.open({ title: esc(fb.title), size: 'wide', body: `<div class="co-big"><img src="${v.url}" alt=""></div>`, foot: `<a class="btn" href="${v.url}" download="${esc(fb.title)}.jpg">${icon('download')}Download</a><button class="btn" data-rot>Rotate</button><button class="btn btn-primary" data-close>Close</button>`,
        onOpen: m => { let a = 0; $('[data-rot]', m).onclick = () => { a = (a + 90) % 360; $('img', m).style.transform = `rotate(${a}deg)`; }; } }); return; }
    const ac = e.target.closest('[data-accept]'), rj = e.target.closest('[data-reject]'), ag = e.target.closest('[data-again]'), dl = e.target.closest('[data-del]');
    if (dl) { const r = list.find(x => String(x.id) === dl.dataset.del);
      if (!(await Modal.confirm(`Delete this document update of ${esc(r.customer)}?`, `The ${r.files.length} photo${r.files.length === 1 ? '' : 's'} / file${r.files.length === 1 ? '' : 's'}, the request and its activity lines are removed permanently — nothing is kept and it can not be undone.`, 'Delete permanently', true))) return;
      try { const x = await API.call('cu_doc_delete', { p_request: r.id }); r.files.forEach(f => { const v = fileCache.get(f.id); if (v) { URL.revokeObjectURL(v.url); fileCache.delete(f.id); } });
        Toast.ok('Deleted permanently', `${x.files} file${x.files === 1 ? '' : 's'} removed`); reload(); } catch (err) { Toast.err(err.message); }
      return; }
    if (ac) return acceptReq(list.find(r => String(r.id) === ac.dataset.accept), reload);
    if (rj) { const r = list.find(x => String(x.id) === rj.dataset.reject);
      Modal.open({ title: `Reject · ${esc(r.customer)}`, sub: 'e.g. photo not readable, wrong document, still expired', body: '<label class="field"><span>Reason *</span><input class="input" name="why"></label>',
        foot: '<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="rjGo">Reject</button>',
        onOpen: m => { $('#rjGo', m).onclick = async () => { try { await API.call('cu_doc_review', { p_request: r.id, p_decision: 'rejected', p_note: m.querySelector('[name=why]').value }); Toast.ok('Rejected', 'Send a new link when you have told the customer what to change.'); Modal.close(); reload(); } catch (err) { Toast.err(err.message); } }; } });
      return; }
    if (ag) { const c = S.byId.get(Number(ag.dataset.again)); if (c) compose(c, { key: docIssues(c, 60).length ? 'doc' : 'doclink', after: reload }); }
  };
}
// accept: check the numbers / dates against the photos, update the customer (cu_save, same checks as the form), close the request
function acceptReq(r, reload) {
  const det = r.details || {}, cur = r.current || {}, docs = r.docs.map(d => (d === 'idp' || (d === 'home' && (!cur.idl_no || cur.idl_no === det.idl_no)) ? 'idl' : d)), fields = ['eid', 'dl', 'passport', 'idl'].filter(d => docs.includes(d)).flatMap(d => DOC_FIELDS[d]);
  Modal.open({ title: `Accept documents · ${esc(r.customer)}`, sub: 'Check each value against the photos, then save — the customer profile is updated', size: 'wide',
    body: `<div class="co-acc"><div class="co-files">${r.files.map(f => `<button type="button" class="co-file" data-file="${f.id}" title="${esc(SLOT_LABEL[f.slot] || f.slot)}"><span class="co-thumb" data-thumb="${f.id}">${f.mime === 'application/pdf' ? 'PDF' : ''}</span><small>${esc(SLOT_LABEL[f.slot] || f.slot)}</small></button>`).join('')}</div>
      <div class="co-grid">${fields.map(([k, l]) => `<label class="field"><span>${l}${cur[k] ? ` <small class="muted">(now: ${esc(/expiry/.test(k) ? fmtD(cur[k]) : cur[k])})</small>` : ''}</span><input class="input" ${/expiry/.test(k) ? 'type="date"' : ''} data-k="${k}" value="${esc(det[k] || (/expiry/.test(k) ? '' : cur[k] || ''))}"></label>`).join('')}</div>
      <label class="field"><span>Note (optional)</span><input class="input" name="note"></label><div class="notice amber" data-warn hidden></div></div>`,
    foot: '<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="acGo">Accept &amp; update profile</button>',
    onOpen: m => {
      r.files.forEach(f => { if (f.mime !== 'application/pdf') fileUrl(f.id).then(v => { const t = $(`[data-thumb="${f.id}"]`, m); if (t) t.style.backgroundImage = `url("${v.url}")`; }); });
      $('.co-files', m).onclick = async e => { const fb = e.target.closest('[data-file]'); if (fb) window.open((await fileUrl(Number(fb.dataset.file))).url, '_blank', 'noopener'); };
      $('#acGo', m).onclick = async () => {
        try {
          const patch = {}; $$('[data-k]', m).forEach(i => { const v = i.value.trim(); if (v && v !== String(cur[i.dataset.k] || '').slice(0, /expiry/.test(i.dataset.k) ? 10 : 99)) patch[i.dataset.k] = v; });
          const noExp = r.docs.filter(d => DOC_FIELDS[d] && !$(`[data-k="${DOC_FIELDS[d][1][0]}"]`, m).value);
          if (noExp.length && !m.dataset.warned) { m.dataset.warned = '1'; const w = $('[data-warn]', m); w.hidden = false; w.textContent = `No new expiry date for: ${noExp.map(d => DOC_FIELDS[d][1][1].replace(' expiry', '')).join(', ')}. Enter it from the photo, or press Accept again to accept without it.`; return; }
          if (Object.keys(patch).length) { const full = await API.call('cu_save', { p_id: r.customer_id, p_data: patch }); M.Data.upsert(full); }
          await API.call('cu_doc_review', { p_request: r.id, p_decision: 'accepted', p_note: m.querySelector('[name=note]').value || (Object.keys(patch).length ? 'Profile updated: ' + Object.keys(patch).join(', ') : '') });
          Toast.ok('Documents accepted', Object.keys(patch).length ? 'The customer profile is updated.' : ''); Modal.close(); pollDocs(true); reload();
        } catch (err) { Toast.err(err.message); }
      };
    } });
}
async function docUpdatesView(el, rest) {
  const f = S.filters.du = Object.assign({ st: 'submitted' }, S.filters.du || {});
  // v103: #/doc-updates/<id> — one submission (home page notifications)
  const focus = rest && Number(rest[0]) ? Number(rest[0]) : (docUpdatesView.focus || null); docUpdatesView.focus = null;
  if (rest && Number(rest[0])) history.replaceState(null, '', '#/doc-updates');
  pollDocs(true);
  el.innerHTML = '<div class="skeleton" style="height:140px"></div>';
  let list = []; try { list = await API.call('cu_doc_inbox', { p_status: f.st }); } catch (e) { el.innerHTML = PCRAed.mark(`<div class="notice rose">${icon('alert')}<span>${esc(e.message)}</span></div>`); return; }
  el.innerHTML = PCRAed.mark(`<div class="notice">${icon('shield')}<span>Customers send their documents through a <b>secure link made only for them</b> (in the document reminder e-mail / WhatsApp). The link opens one upload page for that customer only, expires after 7 days and closes once they submit. Their photos are visible only here, to PRS users with access to the Customers Base.</span></div>
    <div class="filter-chips mt">${[['submitted', 'Waiting for review'], ['reviewed', 'Reviewed'], ['open', 'Links sent, not submitted'], ['all', 'All']].map(([k, l]) => `<a class="fchip ${f.st === k ? 'active' : ''}" data-st="${k}">${l}</a>`).join('')}</div>
    <div class="co-reqs mt">${list.map(reqCard).join('') || `<div class="card empty-state"><div class="dz-ico">${icon('check')}</div><h3>Nothing here</h3><p>${f.st === 'submitted' ? 'No documents waiting for review.' : 'No document updates in this list.'}</p></div>`}</div>`);
  $$('[data-st]', el).forEach(a => { a.onclick = () => { f.st = a.dataset.st; docUpdatesView(el); }; });
  bindReqs($('.co-reqs', el), list, () => docUpdatesView(el));
  if (focus) {
    if (!list.some(r => r.id === focus) && f.st !== 'all') { f.st = 'all'; docUpdatesView.focus = focus; return docUpdatesView(el); }
    const c = $(`.co-req[data-req="${focus}"]`, el); if (c) { c.classList.add('cu-focus'); setTimeout(() => c.scrollIntoView({ block: 'center', behavior: 'smooth' }), 80); }
  }
}
// menu badge + notification when new documents arrive (checked every minute while Customers Base is open)
let lastDocN = null;
async function pollDocs(quiet) {
  try {
    const r = await API.call('cu_doc_count'), n = r.submitted || 0, b = $('[data-badge="docupd"]'); if (b) b.textContent = n ? U.int(n) : '';
    let seen = 0; try { seen = Number(localStorage.getItem('cu_docupd_seen') || 0); } catch (e) { /* */ }
    if (!quiet && lastDocN != null && n > lastDocN) Toast.ok(`New documents received from ${n - lastDocN} customer${n - lastDocN === 1 ? '' : 's'}`, 'Open Messages → Document updates to review them.');
    else if (!quiet && lastDocN == null && n > 0 && r.latest && new Date(r.latest).getTime() > seen) Toast.ok(`${n} document update${n === 1 ? '' : 's'} waiting for review`, 'Messages → Document updates');
    lastDocN = n; try { localStorage.setItem('cu_docupd_seen', String(Date.now())); } catch (e) { /* */ }
  } catch (e) { /* no permission / offline */ }
}
document.addEventListener('DOMContentLoaded', () => { if (global.PCR.EMBED) return; setTimeout(() => { pollDocs(false); pollGifts(); }, 2500); setInterval(() => { if (!document.hidden) { pollDocs(false); pollGifts(); } }, 60000); });

/* ------------------------------ register ------------------------------ */
Object.assign(M.VIEW_META, {
  reminders: ['Document reminders', 'Expired and expiring Emirates ID, UAE licence, passport and international licence — customers with an active rental first'],
  campaigns: ['Offers & greetings', 'Limited-time offers and seasonal greetings for customers — mostly those without an active rental'],
  'free-days': ['Free days', 'Customers who redeemed the free rental day of the New Year e-mail'],
  'doc-updates': ['Document updates', 'Documents customers sent through their secure link — check and accept them here'],
  'rental-check': ['Rental check (Caryaati)', 'Which customers have a rental open in Caryaati — from the Contract Details report, kept apart']
});
Object.assign(M.Views, { 'free-days': freeDaysView, 'doc-updates': docUpdatesView, reminders: remindersView, campaigns: campaignsView, 'rental-check': rentalCheckView });
global.CuOutreach = { kit: { O, st, hasMail, waOf, fmtD, longD, ago, canEdit, cdt, readTable, importFile, linkDialog, compose, loadStats }, profile, compose, docIssues, OFFERS, GREETINGS, loadStats, stats: () => O.stats };
})(window);
