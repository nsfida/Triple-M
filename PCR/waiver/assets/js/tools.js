/* =====================================================================
   PRS · Tools Box (assets/js/tools.js) — small utilities opened from the home page
     link · Create Link — the payment-link provider's batch file (eInvoice batch upload) for one or more customers:
            search the Customers Base as you type, set amount / info / validity, download the CSV (same file as
            Deposit Waiver → Payment-link batch CSV: PCR.LinkBatch in core.js)
     pdf  · PDF Tools — JPG / PNG → one PDF and PDF → JPG (one image per page, several pages in a ZIP).
            Everything happens in this browser: no file is uploaded anywhere.
   ===================================================================== */
(function () {
'use strict';
const { API, $, $$, icon, U, Toast, Modal, ROOT, Prefs, Libs, Exporter, LinkBatch, Apps } = window.PCR;
if (!LinkBatch) return;
const V = '?v=' + String(window.PCR.VERSION || '').replace(/^v/, '');

const can = (u, a, x) => window.PCR.Perms.can(u, a, x || 'view');
const TOOLS = [          // need = who sees it: the section itself (tb.*, Users & Access) and what the tool reads
  { id: 'nrm', icon: 'file-check', page: true, need: u => can(u, 'tb.nrm'), title: 'NRM Contracts', desc: 'Make an NRM rental agreement: pick the driver and the car, print it, and find every saved contract', keys: 'nrm contracts contract rental agreement driver drivers signature print existing records' },
  { id: 'returning', icon: 'calendar', page: true, need: u => can(u, 'tb.returning'), title: 'Returning Customers Report', desc: 'Customers who told us at closing when they will rent again, with Excel and PDF', keys: 'returning customers report expected return date come back closed rental follow up excel pdf' },
  { id: 'replacement', icon: 'refresh', page: true, need: u => can(u, 'tb.replacement'), title: 'Replacement Cars', desc: 'Contracts that drive a replacement car: see when the booked car is available, tell the customer, arrange the exchange', keys: 'replacement car cars exchange waiting booked vehicle available whatsapp email follow up' },
  { id: 'parking', icon: 'car', page: true, need: u => can(u, 'tb.parking') && (can(u, 'cu.customers') || can(u, 'ra.agreements')), title: 'Parking Messages', desc: 'Parkin pay-later SMS and Dubai Police “move your vehicle” messages → find the renter → e-mail / WhatsApp (recorded, never sent twice)', keys: 'parking messages parkin sms paylater pay later city walk mall emirates damac rigga customer whatsapp email' },
  { id: 'parkpatch', icon: 'download', page: true, need: u => can(u, 'tb.parkpatch') && (can(u, 'tr.salik', 'edit') || can(u, 'tr.salik', 'export')), title: 'Parking Patch', desc: 'Parking trips as a Salik Trips Report (ExportTrips.xls), ready for the upload in Caryaati', keys: 'parking patch salik caryaati export trips report excel xls exporttrips non toll transactions download upload' },
  { id: 'quote', icon: 'doc', page: true, need: u => can(u, 'tb.quote') && can(u, 'ra.reservations'), title: 'Quotation', desc: 'A price offer for a customer: vehicle, rate, days, free days, deposit or waiver — saved, edited and sent as a PDF', keys: 'quotation quote offer price estimate proposal customer rate days free deposit waiver pdf' },
  { id: 'link', icon: 'link', need: u => can(u, 'tb.link'), title: 'Create Link', desc: 'Payment-link batch file for the provider — one or many customers at once', keys: 'create link payment link batch csv einvoice provider customer' },
  { id: 'pdf', icon: 'pdf', need: u => can(u, 'tb.pdf'), title: 'PDF Tools', desc: 'JPG → PDF and PDF → JPG, right here in the browser', keys: 'pdf tools jpg jpeg png image convert merge pages' }
];

const esc = U.esc;
const money = v => U.money ? U.money(v) : Number(v || 0).toFixed(2);
const ART = {
  nrm: `<svg viewBox="0 0 96 96" class="hm-art" aria-hidden="true"><defs>
      <linearGradient id="tlN1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2f5b91"/><stop offset="1" stop-color="#1f3a5f"/></linearGradient>
      <linearGradient id="tlN2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#e8eef6"/></linearGradient></defs>
    <rect x="16" y="8" width="58" height="76" rx="9" fill="url(#tlN2)" stroke="#c3d1e2" stroke-width="2"/>
    <path d="M24 20h22" stroke="#1f3a5f" stroke-width="5" stroke-linecap="round"/><path d="M58 20h8" stroke="#dc2626" stroke-width="5" stroke-linecap="round"/>
    <rect x="24" y="30" width="19" height="6" rx="2" fill="url(#tlN1)"/><rect x="47" y="30" width="19" height="6" rx="2" fill="url(#tlN1)"/>
    <path d="M24 43h19M24 50h19M47 43h19M47 50h19" stroke="#a9bbd0" stroke-width="3.4" stroke-linecap="round"/><rect x="24" y="57" width="42" height="6" rx="2" fill="url(#tlN1)"/>
    <path d="M27 75c4-7 7-7 7-1s4 3 7-1 4 1 9 0" fill="none" stroke="#1f3a5f" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M60 78l3-10 17-17a4.6 4.6 0 016.6 6.6l-17 17z" fill="#f59e0b" stroke="#fff" stroke-width="2.4" stroke-linejoin="round"/></svg>`,
  returning: `<svg viewBox="0 0 96 96" class="hm-art" aria-hidden="true"><defs>
      <linearGradient id="tlR1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#14b8a6"/><stop offset="1" stop-color="#0d7c74"/></linearGradient>
      <linearGradient id="tlR2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#e6fbf7"/></linearGradient></defs>
    <rect x="12" y="16" width="60" height="58" rx="11" fill="url(#tlR2)" stroke="#a7e8df" stroke-width="2"/><path d="M12 27a11 11 0 0111-11h38a11 11 0 0111 11v6H12z" fill="url(#tlR1)"/>
    <path d="M27 10v11M57 10v11" stroke="#0f5f59" stroke-width="5" stroke-linecap="round"/>
    <circle cx="33" cy="47" r="6.5" fill="#14b8a6"/><path d="M21.5 66c1.4-7 6-10 11.5-10s10 3 11.5 10" fill="#14b8a6"/><path d="M52 45h12M52 54h9" stroke="#8fdcd1" stroke-width="4" stroke-linecap="round"/>
    <circle cx="70" cy="68" r="18" fill="#f97316" stroke="#fff" stroke-width="3"/><path d="M78 68a8 8 0 11-2.6-5.9M76 57v6h-6" fill="none" stroke="#fff" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  replacement: `<svg viewBox="0 0 96 96" class="hm-art" aria-hidden="true"><defs>
      <linearGradient id="tlX1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#60a5fa"/><stop offset="1" stop-color="#2447d8"/></linearGradient>
      <linearGradient id="tlX2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e3e8f2"/><stop offset="1" stop-color="#b6c0d3"/></linearGradient></defs>
    <path d="M10 37l6-12.500a7 7 0 016.300-4h18.400a7 7 0 016.300 4L53 37v14a3.500 3.500 0 01-3.500 3.500h-3A3.500 3.500 0 0143 51v-2H20v2a3.500 3.500 0 01-3.500 3.500h-3A3.500 3.500 0 0110 51z" fill="url(#tlX2)"/><path d="M18.500 34l3.600-7.600a2.500 2.500 0 012.300-1.400h14.200a2.500 2.500 0 012.300 1.400L44.500 34z" fill="#fff"/><circle cx="18" cy="41.500" r="3" fill="#fff"/><circle cx="45" cy="41.500" r="3" fill="#fff"/>
    <path d="M38 65l7-14.500a8 8 0 017.200-4.500h20.600a8 8 0 017.200 4.500L87 65v16a4 4 0 01-4 4h-3.500a4 4 0 01-4-4v-2.500h-26V81a4 4 0 01-4 4H42a4 4 0 01-4-4z" fill="url(#tlX1)" stroke="#fff" stroke-width="3" stroke-linejoin="round"/><path d="M47.500 61.500l4.200-8.800a3 3 0 012.700-1.700h16.200a3 3 0 012.700 1.700l4.200 8.800z" fill="#eaf2ff"/><circle cx="47.500" cy="70.500" r="3.400" fill="#fff"/><circle cx="77.500" cy="70.500" r="3.400" fill="#fff"/>
    <path d="M62 14c9 0 15 5 17 12m1.500-9.500L79.500 27l-10-2.500M28 82c-8 0-13.500-4.500-15.500-11m-2 9.500L12 70.500l9.500 3" fill="none" stroke="#f59e0b" stroke-width="4.600" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  parkpatch: `<svg viewBox="0 0 96 96" class="hm-art" aria-hidden="true"><defs>
      <linearGradient id="tlP1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0ea5e9"/><stop offset="1" stop-color="#2563eb"/></linearGradient>
      <linearGradient id="tlP2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#22a565"/><stop offset="1" stop-color="#14804a"/></linearGradient></defs>
    <rect x="34" y="10" width="50" height="62" rx="9" fill="#fff" stroke="#b7e4cb" stroke-width="2"/><path d="M34 19a9 9 0 019-9h32a9 9 0 019 9v7H34z" fill="url(#tlP2)"/>
    <path d="M42 36h34M42 46h34M42 56h34M54 32v30M66 32v30" stroke="#b7e4cb" stroke-width="2.6" stroke-linecap="round"/>
    <rect x="9" y="32" width="38" height="38" rx="10" fill="url(#tlP1)" stroke="#fff" stroke-width="3"/><path d="M22.500 61V41h8a6.300 6.300 0 010 12.600h-8" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="68" cy="70" r="16" fill="#f59e0b" stroke="#fff" stroke-width="3"/><path d="M68 62v14m-6-5.500l6 6 6-6" fill="none" stroke="#fff" stroke-width="3.800" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  quote: `<svg viewBox="0 0 96 96" class="hm-art" aria-hidden="true"><defs>
      <linearGradient id="tlQ1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f59e0b"/><stop offset="1" stop-color="#ea580c"/></linearGradient>
      <linearGradient id="tlQ2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#fff7ed"/></linearGradient></defs>
    <rect x="14" y="10" width="56" height="72" rx="10" fill="url(#tlQ2)" stroke="#fed7aa" stroke-width="2"/>
    <rect x="14" y="10" width="56" height="16" rx="10" fill="url(#tlQ1)"/><rect x="14" y="18" width="56" height="8" fill="url(#tlQ1)"/>
    <path d="M24 38h24M24 47h34M24 56h18" stroke="#fdba74" stroke-width="4" stroke-linecap="round"/>
    <circle cx="66" cy="68" r="19" fill="url(#tlQ1)"/>
    <path d="M66 58v20M71 61.5c-1-1.6-2.8-2.5-5-2.5-3 0-5 1.6-5 3.8 0 5.4 10.5 2.9 10.5 8.6 0 2.3-2.2 4.1-5.5 4.1-2.4 0-4.4-1-5.5-2.7" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round"/></svg>`,
  parking: `<svg viewBox="0 0 96 96" class="hm-art" aria-hidden="true"><defs>
      <linearGradient id="tlC1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0ea5e9"/><stop offset="1" stop-color="#2563eb"/></linearGradient>
      <linearGradient id="tlC2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#34d399"/><stop offset="1" stop-color="#059669"/></linearGradient></defs>
    <rect x="10" y="10" width="54" height="54" rx="13" fill="url(#tlC1)"/>
    <path d="M28 52V22h12a9 9 0 010 18H28" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M46 52h34a6 6 0 016 6v16a6 6 0 01-6 6H62l-9 8v-8h-7a6 6 0 01-6-6V58a6 6 0 016-6z" fill="url(#tlC2)" stroke="#fff" stroke-width="2.5"/>
    <path d="M51 62h26M51 70h17" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/></svg>`,
  link: `<svg viewBox="0 0 96 96" class="hm-art" aria-hidden="true"><defs>
      <linearGradient id="tlA1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8b5cf6"/><stop offset="1" stop-color="#6366f1"/></linearGradient>
      <linearGradient id="tlA2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#ede9fe"/></linearGradient></defs>
    <rect x="12" y="18" width="56" height="66" rx="10" fill="#ddd6fe"/><rect x="18" y="12" width="56" height="66" rx="10" fill="url(#tlA2)" stroke="#ddd6fe"/>
    <path d="M28 28h24M28 37h34M28 46h18" stroke="#c4b5fd" stroke-width="4" stroke-linecap="round"/>
    <circle cx="66" cy="66" r="20" fill="url(#tlA1)"/>
    <path d="M60 72l-3 3a5 5 0 01-7-7l5-5a5 5 0 017 0M72 60l3-3a5 5 0 017 7l-5 5a5 5 0 01-7 0M61 71l10-10" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round"/></svg>`,
  pdf: `<svg viewBox="0 0 96 96" class="hm-art" aria-hidden="true"><defs>
      <linearGradient id="tlB1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f43f5e"/><stop offset="1" stop-color="#e11d48"/></linearGradient>
      <linearGradient id="tlB2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#38bdf8"/><stop offset="1" stop-color="#0ea5e9"/></linearGradient></defs>
    <rect x="10" y="14" width="44" height="56" rx="8" fill="#fff" stroke="#fecdd3" stroke-width="2"/><rect x="10" y="14" width="44" height="14" rx="8" fill="url(#tlB1)"/><rect x="10" y="22" width="44" height="6" fill="url(#tlB1)"/>
    <text x="32" y="25" text-anchor="middle" font-family="Arial, sans-serif" font-weight="700" font-size="10" fill="#fff">PDF</text>
    <path d="M18 38h28M18 46h22M18 54h26" stroke="#fda4af" stroke-width="3.4" stroke-linecap="round"/>
    <rect x="42" y="42" width="44" height="40" rx="8" fill="url(#tlB2)"/><circle cx="55" cy="54" r="5" fill="#e0f2fe"/><path d="M46 78l12-12 8 8 6-6 12 10" fill="#bae6fd" stroke="#e0f2fe" stroke-width="2" stroke-linejoin="round"/>
    <path d="M58 30c8 0 13 4 15 10" fill="none" stroke="#94a3b8" stroke-width="3" stroke-linecap="round"/><path d="M68 39l5 2 2-5" fill="none" stroke="#94a3b8" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`
};

/* ============================== Create Link ============================== */
function openLink(user) {
  const saved = Prefs.get('tools.link') || {};
  const st = {
    orderName: saved.orderName || 'Outstanding Balance', message: saved.message || 'Please pay the amount.',
    days: Number(saved.days) || 5, time: saved.time || '15:00:00', language: saved.language || 'en', invoiceType: saved.invoiceType || 'Once', currency: saved.currency || 'AED',
    rows: []
  };
  const canSearch = Apps.canOpen('cu', user || {});
  let seq = 0, keyN = 0;
  const expiry = () => LinkBatch.expiry(st.days, st.time);
  const ids = () => st.rows.filter(r => r.on).map(r => r.orderId.trim().toUpperCase());
  const rowOut = r => ({
    OrderID: r.orderId.trim(), OrderName: st.orderName, OrderInfo: r.info, Amount: String(U.r2 ? U.r2(r.amount) : Math.round(r.amount * 100) / 100),
    Currency: st.currency, EffectiveStartDate: '', ExpiryDate: expiry(), CardHolderName: U.clean ? U.clean(r.name) : String(r.name || '').trim(),
    CardHolderEmail: U.emailTo(r.email || ''), CardHolderMobile: LinkBatch.mobile(r.mobile), Language: st.language, InvoiceType: st.invoiceType, Message: st.message
  });
  const uniqueId = base => { let id = base, n = 2; const taken = new Set(st.rows.map(r => r.orderId.trim().toUpperCase())); while (taken.has(id.toUpperCase())) id = `${base}-${n++}`; return id; };

  Modal.open({
    title: `${icon('link')} Create Link`, size: 'wide tl-wide',
    sub: 'Payment-link batch file for the provider · add one or more customers, check the amounts, download the CSV and upload it to the provider',
    body: `<div class="tl-form">
        <div class="tl-grid4">
          <label class="field"><span>OrderName</span><input class="input" id="tlName" value="${esc(st.orderName)}"></label>
          <label class="field"><span>Message</span><input class="input" id="tlMsg" value="${esc(st.message)}"></label>
          <label class="field"><span>Link expires after (days)</span><input class="input" type="number" min="1" max="90" id="tlDays" value="${st.days}"></label>
          <label class="field"><span>Expiry time</span><input class="input mono" id="tlTime" value="${esc(st.time)}" placeholder="15:00:00"></label>
        </div>
        <div class="tl-exp" id="tlExp"></div>
        <div class="tl-add">
          <label class="tl-search">${icon('search')}<input id="tlQ" type="search" autocomplete="off" placeholder="${canSearch ? 'Add a customer — type a name, mobile or Emirates ID…' : 'Customer search needs access to the Customers Base — add rows by hand'}" ${canSearch ? '' : 'disabled'}>
            <span class="tl-spin" hidden></span></label>
          <div class="tl-res" id="tlRes" hidden></div>
          <button type="button" class="btn" id="tlBlank">${icon('plus')}Empty row</button>
        </div>
        <div class="tl-tablew"><table class="tl-table"><thead><tr><th class="cb"></th><th>OrderID</th><th>Customer</th><th>Mobile</th><th>Email</th><th>OrderInfo</th><th class="right">Amount (${PCRAed.SYM})</th><th></th></tr></thead>
          <tbody id="tlBody"></tbody></table></div>
        <div class="tl-sumrow"><span id="tlWarn"></span><span class="spacer"></span><b id="tlSum"></b></div>
      </div>`,
    foot: `<span class="small muted tl-format">Format: ${LinkBatch.COLUMNS.join(', ')}</span><span class="spacer"></span>
      <button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="tlGo" disabled>${icon('download')}Download CSV</button>`,
    onOpen: m => {
      const body = $('#tlBody', m), q = $('#tlQ', m), res = $('#tlRes', m);
      const draw = () => {
        const ex = expiry(); $('#tlExp', m).innerHTML = PCRAed.mark(`${icon('clock')}Links expire on <b class="mono">${esc(ex)}</b> (provider time format MM-DD-YYYY HH:MM:SS)`);
        body.innerHTML = PCRAed.mark(st.rows.map(r => `<tr data-k="${r.k}" class="${r.on ? '' : 'off'}">
            <td class="cb"><label class="check"><input type="checkbox" data-f="on" ${r.on ? 'checked' : ''}><span></span></label></td>
            <td><input class="tl-in mono" data-f="orderId" value="${esc(r.orderId)}" placeholder="Cno12345" style="width:118px">
              ${r.contracts.length > 1 ? `<select class="tl-sel" data-f="contract">${r.contracts.map(c => `<option value="${esc(c.contract_no)}" ${String(c.contract_no) === String(r.contract) ? 'selected' : ''}>CN ${esc(c.contract_no)}${Number(c.balance) > 0 ? ` · due AED ${money(c.balance)}` : ''}</option>`).join('')}</select>` : r.contracts.length === 1 && Number(r.contracts[0].balance) > 0 ? `<small class="tl-hint">CN ${esc(r.contracts[0].contract_no)} · due AED ${money(r.contracts[0].balance)}</small>` : ''}</td>
            <td>${r.customerId ? `<span class="tl-name">${esc(r.name)}</span><small class="tl-hint">${esc(r.sub || '')}</small>` : `<input class="tl-in" data-f="name" value="${esc(r.name)}" placeholder="Customer name" style="width:160px">`}</td>
            <td><input class="tl-in mono ${r.mobile ? '' : 'bad'}" data-f="mobile" value="${esc(r.mobile)}" placeholder="501234567" style="width:112px"></td>
            <td><input class="tl-in ${r.email ? '' : 'bad'}" data-f="email" value="${esc(r.email)}" placeholder="name@example.com" style="width:190px"></td>
            <td><input class="tl-in" data-f="info" value="${esc(r.info)}" style="width:150px"></td>
            <td class="right"><input class="tl-in mono right ${Number(r.amount) > 0 ? '' : 'bad'}" type="number" step="0.01" min="0" data-f="amount" value="${r.amount === '' ? '' : esc(r.amount)}" style="width:96px"></td>
            <td><button type="button" class="icon-btn ghost" data-del title="Remove">${icon('x')}</button></td></tr>`).join('')
          || `<tr class="tl-empty"><td colspan="8">${icon('link')}<b>No customer yet</b><small>Search above to add customers — or add an empty row and type the details.</small></td></tr>`);
        paint();
      };
      const paint = () => {
        const on = st.rows.filter(r => r.on), total = on.reduce((t, r) => t + (Number(r.amount) || 0), 0);
        PCRAed.put($('#tlSum', m), `${on.length} row${on.length === 1 ? '' : 's'} · total ${st.currency} ${money(total)}`);
        const idList = ids(), dup = idList.filter((x, i) => idList.indexOf(x) !== i);
        const probs = [];
        if (on.some(r => !/^[A-Za-z0-9-]+$/.test(r.orderId.trim()))) probs.push('an OrderID is empty or has spaces / signs');
        if (dup.length) probs.push(`OrderID ${[...new Set(dup)].join(', ')} is used twice (the provider needs each once)`);
        if (on.some(r => !(Number(r.amount) > 0))) probs.push('an amount is missing');
        const noMob = on.filter(r => !String(r.mobile || '').trim()).length, noMail = on.filter(r => !String(r.email || '').trim()).length;
        $('#tlWarn', m).innerHTML = PCRAed.mark((probs.length ? `<span class="tl-bad">${icon('alert')}Fix before downloading: ${esc(probs.join(' · '))}</span>` : '')
          + (noMob || noMail ? `<span class="tl-warn">${icon('alert')}${[noMob ? `${noMob} without mobile` : '', noMail ? `${noMail} without e-mail` : ''].filter(Boolean).join(' · ')} — the provider may reject those rows</span>` : ''));
        $('#tlGo', m).disabled = !on.length || probs.length > 0;
      };
      const add = r => { st.rows.push(Object.assign({ k: ++keyN, on: true, customerId: null, name: '', sub: '', mobile: '', email: '', contracts: [], contract: '', orderId: '', info: 'Outstanding balance', amount: '' }, r)); draw(); };
      const pick = async c => {
        res.hidden = true; q.value = ''; q.focus();
        if (st.rows.some(r => r.customerId === c.id)) { Toast.warn(`${c.name} is already in the list`, 'Change the amount on that row, or add an empty row for a second link.'); return; }
        let contracts = [];
        try { const full = await API.call('cu_get', { p_id: c.id }); contracts = (full && full.contracts) || []; } catch (e) { /* without the contracts */ }
        const due = contracts.filter(k => Number(k.balance) > 0);
        const k = due[0] || contracts[0] || null;
        add({ customerId: c.id, name: c.name, sub: [c.category === 'tourist' ? 'Tourist' : c.category === 'resident' ? 'UAE resident' : '', c.nationality || ''].filter(Boolean).join(' · '),
          mobile: c.mobile || '', email: U.emailTo(c.email || ''), contracts: due.length ? due : contracts.slice(0, 8), contract: k ? k.contract_no : '',
          orderId: uniqueId(k ? 'Cno' + k.contract_no : 'Cno'), amount: k && Number(k.balance) > 0 ? Number(k.balance) : '' });
      };
      const search = U.debounce(async () => {
        const text = q.value.trim(), my = ++seq;
        if (text.length < 2) { res.hidden = true; return; }
        $('.tl-spin', m).hidden = false;
        try {
          const r = await API.call('cu_search', { p_q: text, p_limit: 8 });
          if (my !== seq) return;
          const list = (r && r.customers) || [];
          res.innerHTML = PCRAed.mark(list.map((c, i) => `<button type="button" class="tl-ri" data-i="${i}"><span class="tl-av">${esc(U.initials(c.name))}</span>
              <span><b>${esc(c.name)}</b><small>${[c.mobile ? '+' + esc(c.mobile) : '', c.email ? esc(c.email) : '', c.driver_of ? 'Driver of ' + esc(c.main_name || '') : ''].filter(Boolean).join(' · ') || 'No mobile / e-mail'}</small></span>
              ${st.rows.some(x => x.customerId === c.id) ? '<em>added</em>' : icon('plus')}</button>`).join('') || `<div class="tl-none">No customer matches “${esc(text)}” — use “Empty row” to type the details.</div>`);
          res._list = list; res.hidden = false;
        } catch (e) { res.innerHTML = PCRAed.mark(`<div class="tl-none">${esc(e.message)}</div>`); res.hidden = false; }
        finally { if (my === seq) $('.tl-spin', m).hidden = true; }
      }, 200);
      q.addEventListener('input', search);
      q.addEventListener('keydown', e => {
        if (e.key === 'Escape' && !res.hidden) { e.stopPropagation(); res.hidden = true; }
        if (e.key === 'Enter') { e.preventDefault(); const f = res._list && res._list[0]; if (f && !res.hidden) pick(f); }
        if (e.key === 'ArrowDown') { const b = res.querySelector('.tl-ri'); if (b) { e.preventDefault(); b.focus(); } }
      });
      res.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) pick(res._list[+b.dataset.i]); });
      res.addEventListener('keydown', e => {
        const b = e.target.closest('.tl-ri'); if (!b) return;
        if (e.key === 'ArrowDown' && b.nextElementSibling) { e.preventDefault(); b.nextElementSibling.focus(); }
        if (e.key === 'ArrowUp') { e.preventDefault(); (b.previousElementSibling || q).focus(); }
      });
      m.addEventListener('click', e => { if (!e.target.closest('.tl-add')) res.hidden = true; });
      $('#tlBlank', m).addEventListener('click', () => { add({ orderId: uniqueId('Cno') }); const ins = body.querySelectorAll('tr:last-child [data-f="orderId"]'); if (ins[0]) ins[0].focus(); });
      const rowOf = el => st.rows.find(r => r.k === +el.closest('tr').dataset.k);
      body.addEventListener('input', e => {
        const f = e.target.dataset.f; if (!f || f === 'on' || f === 'contract') return;
        const r = rowOf(e.target); r[f] = f === 'amount' ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value;
        if (['mobile', 'email', 'amount'].includes(f)) e.target.classList.toggle('bad', f === 'amount' ? !(Number(r.amount) > 0) : !String(r[f]).trim());
        paint();
      });
      body.addEventListener('change', e => {
        const f = e.target.dataset.f;
        if (f === 'on') { rowOf(e.target).on = e.target.checked; draw(); }
        if (f === 'contract') { const r = rowOf(e.target), k = r.contracts.find(c => String(c.contract_no) === e.target.value); r.contract = e.target.value; r.orderId = ''; r.orderId = uniqueId('Cno' + e.target.value); if (k && Number(k.balance) > 0) r.amount = Number(k.balance); draw(); }
      });
      body.addEventListener('click', e => { if (e.target.closest('[data-del]')) { const r = rowOf(e.target); st.rows = st.rows.filter(x => x !== r); draw(); } });
      $('#tlName', m).addEventListener('input', e => { st.orderName = e.target.value; });
      $('#tlMsg', m).addEventListener('input', e => { st.message = e.target.value; });
      $('#tlDays', m).addEventListener('input', e => { st.days = Math.min(90, Math.max(1, +e.target.value || 1)); draw(); });
      $('#tlTime', m).addEventListener('change', e => { st.time = e.target.value.trim(); draw(); });
      $('#tlGo', m).addEventListener('click', () => {
        const on = st.rows.filter(r => r.on); if (!on.length) return;
        const csv = LinkBatch.csv(on.map(rowOut));
        const name = LinkBatch.fileName();
        Exporter.download(new Blob([csv], { type: 'text/csv;charset=utf-8' }), name);
        Prefs.set('tools.link', { orderName: st.orderName, message: st.message, days: st.days, time: st.time, language: st.language, invoiceType: st.invoiceType, currency: st.currency });
        Modal.close();
        Toast.ok(`${name} · ${on.length} link${on.length === 1 ? '' : 's'}`, `AED ${money(on.reduce((t, r) => t + Number(r.amount), 0))} — upload it to the payment-link provider`);
      });
      draw();
      setTimeout(() => q.focus(), 60);
    }
  });
}

/* ============================== PDF Tools ============================== */
let pdfjsP = null;
const pdfjs = () => (pdfjsP = pdfjsP || import(ROOT + 'collection-center/js/vendor/pdfjs/pdf.min.js').then(m => { m.GlobalWorkerOptions.workerSrc = ROOT + 'collection-center/js/vendor/pdfjs/pdf.worker.min.js'; return m; }).catch(e => { pdfjsP = null; throw e; }));
const jspdf = async () => { if (!(window.jspdf && window.jspdf.jsPDF)) await Libs.script(ROOT + 'collection-center/js/vendor/jspdf/jspdf.umd.min.js'); return window.jspdf.jsPDF; };
const baseName = n => String(n || 'file').replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]+/g, '_').slice(0, 80) || 'file';
const sizeTxt = b => b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => resolve({ img, url }); img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(`${file.name} is not an image this browser can read`)); };
    img.src = url;
  });
}
function canvasJpeg(img, maxSide, quality) {
  let w = img.naturalWidth, h = img.naturalHeight; const k = Math.min(1, maxSide / Math.max(w, h)); w = Math.round(w * k); h = Math.round(h * k);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h);   // PNG transparency on white
  return { data: c.toDataURL('image/jpeg', quality), w, h };
}

function openPdf(tab = 'topdf') {
  const S = { tab, images: [], pdf: null, pages: [], busy: false };
  Modal.open({
    title: `${icon('pdf')} PDF Tools`, size: 'wide',
    sub: 'Convert in your browser — files never leave this computer',
    body: `<div class="tl-form">
      <div class="tl-tabs" role="tablist"><button type="button" data-tab="topdf" class="${tab === 'topdf' ? 'on' : ''}">${icon('upload')}JPG → PDF</button><button type="button" data-tab="tojpg" class="${tab === 'tojpg' ? 'on' : ''}">${icon('pdf')}PDF → JPG</button></div>
      <div data-pane="topdf" ${tab === 'topdf' ? '' : 'hidden'}>
        <label class="tl-drop" data-drop="img"><input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden id="tlImgIn">${icon('upload')}<b>Drop JPG / PNG images here or click to choose</b><small>Several images become one PDF, one image per page, in the order below (drag to change it)</small></label>
        <div class="tl-thumbs" id="tlImgs"></div>
        <div class="tl-grid4">
          <label class="field"><span>Page size</span><select class="select" id="tlSize"><option value="a4">A4 (image fitted)</option><option value="letter">Letter (image fitted)</option><option value="image">Same as the image</option></select></label>
          <label class="field"><span>Orientation</span><select class="select" id="tlOri"><option value="auto">Automatic (per image)</option><option value="p">Portrait</option><option value="l">Landscape</option></select></label>
          <label class="field"><span>Margin</span><select class="select" id="tlMargin"><option value="0">None</option><option value="20" selected>Small</option><option value="40">Normal</option></select></label>
          <label class="field"><span>File name</span><input class="input" id="tlPdfName" placeholder="images.pdf"></label>
        </div>
      </div>
      <div data-pane="tojpg" ${tab === 'tojpg' ? '' : 'hidden'}>
        <label class="tl-drop" data-drop="pdf"><input type="file" accept="application/pdf,.pdf" hidden id="tlPdfIn">${icon('upload')}<b>Drop a PDF here or click to choose</b><small>Each page becomes a JPG image — one page downloads as a JPG, several as a ZIP</small></label>
        <div class="tl-pdfhead" id="tlPdfHead" hidden></div>
        <div class="tl-thumbs pages" id="tlPages"></div>
        <div class="tl-grid4">
          <label class="field"><span>Image size</span><select class="select" id="tlScale"><option value="1.5">Medium (good for e-mail)</option><option value="2.2" selected>High (sharp text)</option><option value="3">Very high (print)</option></select></label>
          <label class="field"><span>JPG quality</span><select class="select" id="tlQ"><option value="0.75">Smaller files</option><option value="0.88" selected>Balanced</option><option value="0.95">Best</option></select></label>
          <div class="field"><span>Pages</span><div class="tl-pagebtns"><button type="button" class="btn btn-sm" data-pg="all">All</button><button type="button" class="btn btn-sm" data-pg="none">None</button></div></div>
        </div>
      </div>
      <div class="tl-prog" id="tlProg" hidden><i></i><span></span></div>
    </div>`,
    foot: `<span class="small muted" id="tlPdfInfo"></span><span class="spacer"></span><button class="btn" data-close>Close</button><button class="btn btn-primary" id="tlPdfGo" disabled>${icon('download')}<span>Make PDF</span></button>`,
    onOpen: m => {
      const go = $('#tlPdfGo', m), prog = $('#tlProg', m);
      const setProg = (t, f) => { prog.hidden = t == null; if (t != null) { prog.querySelector('span').textContent = t; prog.querySelector('i').style.width = `${Math.round((f || 0) * 100)}%`; } };
      const paintGo = () => {
        if (S.tab === 'topdf') { go.querySelector('span').textContent = S.images.length ? `Make PDF (${S.images.length} page${S.images.length === 1 ? '' : 's'})` : 'Make PDF'; go.disabled = !S.images.length || S.busy; $('#tlPdfInfo', m).textContent = S.images.length ? `${S.images.length} image${S.images.length === 1 ? '' : 's'} · ${sizeTxt(S.images.reduce((t, x) => t + x.file.size, 0))}` : ''; }
        else { const n = S.pages.filter(p => p.on).length; go.querySelector('span').textContent = n > 1 ? `Download ${n} JPGs (ZIP)` : 'Download JPG'; go.disabled = !n || S.busy; $('#tlPdfInfo', m).textContent = S.pdf ? `${S.pdf.name} · ${S.pages.length} page${S.pages.length === 1 ? '' : 's'}` : ''; }
      };
      $$('.tl-tabs [data-tab]', m).forEach(b => b.addEventListener('click', () => {
        S.tab = b.dataset.tab; $$('.tl-tabs [data-tab]', m).forEach(x => x.classList.toggle('on', x === b));
        $$('[data-pane]', m).forEach(p => { p.hidden = p.dataset.pane !== S.tab; }); paintGo();
      }));
      // ---- images
      const drawImgs = () => {
        $('#tlImgs', m).innerHTML = PCRAed.mark(S.images.map((x, i) => `<div class="tl-thumb" draggable="true" data-i="${i}"><img src="${x.url}" alt=""><span class="tl-n">${i + 1}</span>
            <small title="${esc(x.file.name)}">${esc(x.file.name)}</small><button type="button" class="tl-x" data-rm="${i}" title="Remove">${icon('x')}</button></div>`).join(''));
        if (S.images.length && !$('#tlPdfName', m).value) $('#tlPdfName', m).placeholder = baseName(S.images[0].file.name) + '.pdf';
        paintGo();
      };
      const addImages = async files => {
        for (const f of [...files]) {
          if (!/^image\/(jpeg|png|webp)$/.test(f.type) && !/\.(jpe?g|png|webp)$/i.test(f.name)) { Toast.warn(`${f.name} skipped`, 'Only JPG, PNG or WEBP images.'); continue; }
          try { const r = await loadImage(f); S.images.push({ file: f, img: r.img, url: r.url }); } catch (e) { Toast.err(e.message); }
        }
        drawImgs();
      };
      $('#tlImgIn', m).addEventListener('change', e => { addImages(e.target.files); e.target.value = ''; });
      let dragI = null;
      $('#tlImgs', m).addEventListener('dragstart', e => { const t = e.target.closest('.tl-thumb'); if (t) { dragI = +t.dataset.i; t.classList.add('drag'); } });
      $('#tlImgs', m).addEventListener('dragover', e => { if (dragI != null) e.preventDefault(); });
      $('#tlImgs', m).addEventListener('drop', e => {
        e.preventDefault(); const t = e.target.closest('.tl-thumb'); if (dragI == null || !t) return;
        const to = +t.dataset.i, [x] = S.images.splice(dragI, 1); S.images.splice(to, 0, x); dragI = null; drawImgs();
      });
      $('#tlImgs', m).addEventListener('dragend', () => { dragI = null; $$('.tl-thumb.drag', m).forEach(x => x.classList.remove('drag')); });
      $('#tlImgs', m).addEventListener('click', e => { const r = e.target.closest('[data-rm]'); if (r) { const [x] = S.images.splice(+r.dataset.rm, 1); URL.revokeObjectURL(x.url); drawImgs(); } });
      // ---- pdf
      const drawPages = () => {
        $('#tlPages', m).innerHTML = PCRAed.mark(S.pages.map((p, i) => `<label class="tl-thumb page ${p.on ? '' : 'off'}"><input type="checkbox" data-pg-i="${i}" ${p.on ? 'checked' : ''}><img src="${p.thumb}" alt=""><span class="tl-n">${i + 1}</span><small>Page ${i + 1}</small></label>`).join(''));
        paintGo();
      };
      const openPdfFile = async f => {
        if (!/pdf$/i.test(f.type) && !/\.pdf$/i.test(f.name)) return Toast.warn('Choose a PDF file');
        S.busy = true; S.pages = []; drawPages(); setProg('Opening the PDF…', 0.05);
        try {
          const lib = await pdfjs();
          const doc = await lib.getDocument({ data: new Uint8Array(await f.arrayBuffer()), isEvalSupported: false }).promise;
          S.pdf = { name: f.name, doc };
          $('#tlPdfHead', m).hidden = false; $('#tlPdfHead', m).innerHTML = PCRAed.mark(`${icon('pdf')}<b>${esc(f.name)}</b><small>${doc.numPages} page${doc.numPages === 1 ? '' : 's'} · ${sizeTxt(f.size)}</small>`);
          for (let i = 1; i <= doc.numPages; i += 1) {
            const page = await doc.getPage(i), vp = page.getViewport({ scale: 0.32 });
            const c = document.createElement('canvas'); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
            await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
            S.pages.push({ n: i, on: true, thumb: c.toDataURL('image/jpeg', 0.7) });
            setProg(`Reading page ${i} of ${doc.numPages}…`, i / doc.numPages);
            if (i % 4 === 0 || i === doc.numPages) drawPages();
          }
        } catch (e) { Toast.err('The PDF could not be opened', /password/i.test(e.message) ? 'It is protected with a password.' : e.message); S.pdf = null; }
        finally { S.busy = false; setProg(null); drawPages(); }
      };
      $('#tlPdfIn', m).addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) openPdfFile(f); });
      $('#tlPages', m).addEventListener('change', e => { const i = e.target.dataset.pgI; if (i != null) { S.pages[+i].on = e.target.checked; e.target.closest('.tl-thumb').classList.toggle('off', !e.target.checked); paintGo(); } });
      $$('[data-pg]', m).forEach(b => b.addEventListener('click', () => { S.pages.forEach(p => { p.on = b.dataset.pg === 'all'; }); drawPages(); }));
      // ---- drop zones
      $$('[data-drop]', m).forEach(z => {
        z.addEventListener('dragover', e => { if ([...(e.dataTransfer.types || [])].includes('Files')) { e.preventDefault(); z.classList.add('over'); } });
        z.addEventListener('dragleave', () => z.classList.remove('over'));
        z.addEventListener('drop', e => { e.preventDefault(); z.classList.remove('over'); const fs = e.dataTransfer.files; if (!fs.length) return; if (z.dataset.drop === 'img') addImages(fs); else openPdfFile(fs[0]); });
      });
      // ---- make
      go.addEventListener('click', async () => {
        if (S.busy) return; S.busy = true; paintGo();
        try {
          if (S.tab === 'topdf') {
            const J = await jspdf(), size = $('#tlSize', m).value, ori = $('#tlOri', m).value, mg = +$('#tlMargin', m).value;
            let doc = null;
            for (let i = 0; i < S.images.length; i += 1) {
              setProg(`Adding image ${i + 1} of ${S.images.length}…`, (i + 1) / S.images.length);
              const { img } = S.images[i], j = canvasJpeg(img, size === 'image' ? 4000 : 3000, 0.9);
              const land = ori === 'l' || (ori === 'auto' && j.w > j.h);
              let fmt, pw, ph;
              if (size === 'image') { pw = j.w * 0.75 + mg * 2; ph = j.h * 0.75 + mg * 2; fmt = [pw, ph]; }
              else { fmt = size; const base = size === 'letter' ? [612, 792] : [595.28, 841.89]; [pw, ph] = land ? [base[1], base[0]] : base; }
              const o = size === 'image' ? (pw > ph ? 'l' : 'p') : (land ? 'l' : 'p');
              if (!doc) doc = new J({ unit: 'pt', format: fmt, orientation: o, compress: true }); else doc.addPage(fmt, o);
              const k = Math.min((pw - mg * 2) / j.w, (ph - mg * 2) / j.h), w = j.w * k, h = j.h * k;
              doc.addImage(j.data, 'JPEG', (pw - w) / 2, (ph - h) / 2, w, h, undefined, 'FAST');
              await new Promise(r => setTimeout(r, 0));
            }
            const name = (baseName($('#tlPdfName', m).value.trim() || $('#tlPdfName', m).placeholder || 'images')) + '.pdf';
            Exporter.download(doc.output('blob'), name);
            Toast.ok(`${name} downloaded`, `${S.images.length} page${S.images.length === 1 ? '' : 's'}`);
          } else {
            const scale = +$('#tlScale', m).value, quality = +$('#tlQ', m).value, chosen = S.pages.filter(p => p.on), base = baseName(S.pdf.name), files = [];
            for (let i = 0; i < chosen.length; i += 1) {
              setProg(`Making page ${chosen[i].n} (${i + 1} of ${chosen.length})…`, (i + 1) / chosen.length);
              const page = await S.pdf.doc.getPage(chosen[i].n), vp = page.getViewport({ scale });
              const c = document.createElement('canvas'); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
              const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
              await page.render({ canvasContext: g, viewport: vp }).promise;
              const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', quality));
              files.push({ name: `${base}${S.pdf.doc.numPages > 1 ? `-page-${String(chosen[i].n).padStart(String(S.pdf.doc.numPages).length, '0')}` : ''}.jpg`, blob });
              c.width = c.height = 0;
            }
            if (files.length === 1) Exporter.download(files[0].blob, files[0].name);
            else {
              setProg('Packing the ZIP…', 1);
              const { zipStore } = await import(ROOT + 'collection-center/js/xlsx-template.js' + V);
              const zip = zipStore(await Promise.all(files.map(async f => ({ name: f.name, bytes: new Uint8Array(await f.blob.arrayBuffer()) }))));
              Exporter.download(zip, `${base}-jpg.zip`);
            }
            Toast.ok(files.length === 1 ? `${files[0].name} downloaded` : `${base}-jpg.zip downloaded`, `${files.length} JPG image${files.length === 1 ? '' : 's'}`);
          }
        } catch (e) { Toast.err('The file could not be made', e.message); }
        finally { S.busy = false; setProg(null); paintGo(); }
      });
      paintGo();
      Modal._onClose = () => { S.images.forEach(x => URL.revokeObjectURL(x.url)); if (S.pdf && S.pdf.doc) try { S.pdf.doc.destroy(); } catch (e) { /* closed */ } };
    }
  });
}

window.PCRTools = { list: TOOLS, art: id => ART[id] || '',
  forUser: u => TOOLS.filter(t => !t.need || t.need(u || {})),
  // a tool with its own page (not a dialog): drawn into the Tools Box section; its script is loaded when it is opened
  page(id, el, user) {
    const [file, name] = { nrm: ['nrm.js', 'PCRNrm'], returning: ['returning.js', 'PCRReturning'], replacement: ['replacement.js', 'PCRReplacement'], quote: ['quote.js', 'PCRQuote'], parking: ['parking.js', 'PCRParking'], parkpatch: ['parkpatch.js', 'PCRParkPatch'] }[id] || [];
    if (!file) return;
    const go = () => window[name].render(el, user); el.onclick = null;
    if (window[name]) return go();
    el.innerHTML = PCRAed.mark(window.PCR.Skel ? window.PCR.Skel.panel(4) : '');
    return Libs.script(ROOT + 'tools/' + file + V).then(go).catch(e => { el.innerHTML = PCRAed.mark(`<div class="card empty-state"><h3>Could not open the tool</h3><p>${esc(e.message)}</p></div>`); });
  },
  open(id, user, onClose) {
    if (id === 'link') openLink(user); else if (id === 'pdf') openPdf(); else return;
    if (onClose) { const prev = Modal._onClose; Modal._onClose = () => { if (prev) prev(); onClose(); }; }
  } };
})();
