/* =====================================================================
   PRS · Deposit refund page (refund/refund.js, v98) — PUBLIC page, no sign-in
   Opened from the deposit-refund e-mails / WhatsApp:  <PRS>/refund/#k=<key>
   The key is after "#" (never sent to a web server) and is moved out of the address bar at once.
     kind 'bank'    → the customer enters the UAE bank account (holder, bank, IBAN, account number)
     kind 'confirm' → refund to the card on file · refund to a UAE bank account · keep the deposit for the next rental
   Database: pub_refund_request, pub_refund_answer (SQL_069). The IBAN is checked here and again in the database.
   ===================================================================== */
(function (global) {
'use strict';
const { API } = global.PCR;
const box = document.getElementById('upBody');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const money = n => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtD = v => new Date(v).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const SS = 'pcr_refund_k';
const BANKS = ['Emirates NBD', 'Abu Dhabi Commercial Bank (ADCB)', 'First Abu Dhabi Bank (FAB)', 'Dubai Islamic Bank (DIB)', 'Mashreq Bank', 'RAKBANK', 'Commercial Bank of Dubai (CBD)',
  'Abu Dhabi Islamic Bank (ADIB)', 'Emirates Islamic', 'National Bank of Fujairah (NBF)', 'Sharjah Islamic Bank', 'Ajman Bank', 'HSBC UAE', 'Citibank UAE', 'Standard Chartered UAE',
  'Al Hilal Bank', 'Wio Bank', 'Liv (Emirates NBD)', 'Mbank', 'United Arab Bank', 'Invest Bank', 'Bank of Baroda UAE', 'Habib Bank AG Zurich'];
let key = (/[#&]k=([A-Za-z0-9_-]{40,64})/.exec(location.hash) || [])[1] || '';
try { if (key) sessionStorage.setItem(SS, key); else key = sessionStorage.getItem(SS) || ''; } catch (e) { /* private mode */ }
if (location.hash) history.replaceState(null, '', location.pathname);
// a second link opened in the same tab only changes the #hash: start again with the new key
window.addEventListener('hashchange', () => { if (/[#&]k=/.test(location.hash)) location.reload(); });

const fail = (title, text) => { box.innerHTML = `<h1>${esc(title)}</h1><p>${esc(text)}</p><p class="up-muted">Premium Car Rentals · +971 4 360 9991 · <a href="mailto:contact@pcr.ae">contact@pcr.ae</a></p>`; };
const call = async (fn, p) => { try { return await API.rpc(fn, p); } catch (e) { throw new Error(/permission|function|schema|fetch/i.test(e.message) ? 'The service is not available right now. Please try again later.' : e.message); } };
// UAE IBAN: AE + 21 digits, ISO 7064 mod 97
const ibanOk = v => { const s = String(v || '').toUpperCase().replace(/\s/g, ''); if (!/^AE\d{21}$/.test(s)) return false; const t = s.slice(4) + '1014' + s.slice(2, 4); let r = 0; for (const ch of t) r = (r * 10 + Number(ch)) % 97; return r === 1; };
const ibanFmt = v => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 23).replace(/(.{4})(?=.)/g, '$1 ');

function done(title, text) {
  try { sessionStorage.removeItem(SS); sessionStorage.setItem(SS + '_done', '1'); } catch (e) { /* */ }
  box.innerHTML = `<div class="up-done"><div class="up-tick">✓</div><h1>${esc(title)}</h1><p>${esc(text)}</p><p class="up-muted">You can close this page now. If anything changes, simply reply to our e-mail.</p></div>`;
}
const bankForm = () => `<div class="up-fields">
    <div class="pay-note">Refunds are sent to <b>UAE bank accounts only</b>. Please enter the details exactly as they appear on your bank statement.</div>
    <label>Account holder name<input type="text" maxlength="120" autocomplete="name" data-f="holder"></label>
    <label>Bank name<input type="text" maxlength="80" list="rfBanks" data-f="bank" placeholder="e.g. Emirates NBD"><datalist id="rfBanks">${BANKS.map(b => `<option value="${esc(b)}">`).join('')}</datalist></label>
    <label>IBAN (UAE only)<input type="text" inputmode="text" maxlength="29" autocomplete="off" class="mono" placeholder="AE00 0000 0000 0000 0000 000" data-f="iban"><span class="rf-hint" data-ibanmsg>AE followed by 21 digits</span></label>
    <label>Account number<input type="text" inputmode="numeric" maxlength="24" class="mono" data-f="account"></label>
    <label>Message for us (optional)<textarea rows="2" maxlength="500" data-f="note"></textarea></label>
    <label class="pay-chk"><input type="checkbox" data-agree>I confirm this UAE bank account is mine / authorised for this refund, and the details are correct.</label></div>`;

async function start() {
  let sent = false; try { sent = sessionStorage.getItem(SS + '_done') === '1'; } catch (e) { /* */ }
  if (!key && sent) return fail('Thank you', 'We have received your answer. You can close this page.');
  if (!key) return fail('This link is not complete', 'Please open the link exactly as it is in the e-mail or WhatsApp message from Premium Car Rentals.');
  let d; try { d = await call('pub_refund_request', { p_key: key }); } catch (e) { return fail('Something went wrong', e.message); }
  if (!d || !d.ok) {
    try { sessionStorage.removeItem(SS); } catch (e) { /* */ }
    if (d && d.reason === 'done') return fail('Already completed', 'Your answer has been received and processed by our team. Thank you!');
    if (d && d.reason === 'expired') return fail('This link has expired', 'For your security each link works for a limited time. Please reply to our e-mail or contact Premium Car Rentals and we will send you a new one.');
    return fail('This link is not valid', 'It may have been replaced by a newer link. Please use the most recent message from Premium Car Rentals, or contact us.');
  }
  const card = d.card_last4 ? `card ending ${d.card_last4}` : 'the card you paid with';
  const head = `<h1>Dear ${esc(d.first || 'Customer')},</h1>
    <p>Your security deposit for rental contract <b>${esc(d.contract_no)}</b>${d.vehicle ? ` (${esc(d.vehicle)})` : ''} is due for a refund.</p>
    <div class="rf-sum"><small>Amount to be refunded</small><b>AED ${money(d.refund)}</b>
      ${Number(d.deposit) !== Number(d.refund) ? `<table><tr><td>Security deposit</td><td>AED ${money(d.deposit)}</td></tr><tr><td>Charges deducted</td><td>AED ${money(Number(d.deposit) - Number(d.refund))}</td></tr></table>` : ''}</div>
    ${d.answered ? `<div class="pay-note green">We already received your answer${d.answer && d.answer.choice === 'bank' ? ` (account of ${esc(d.answer.holder)}, IBAN ending ${esc(d.answer.iban_last4)})` : d.answer && d.answer.choice === 'keep' ? ' (keep the deposit for the next rental)' : d.answer ? ` (refund to the ${esc(card)})` : ''}. You can change it below until we process it.</div>` : ''}
    <p class="up-muted">This secure page works until ${esc(fmtD(d.expires_at))}.</p>`;
  if (d.kind === 'bank') {
    box.innerHTML = `${head}<h2 class="rf-h">Your UAE bank account</h2>${bankForm()}<button class="up-btn primary" data-send>Submit bank details</button><div class="up-msg" data-err hidden></div>
      <p class="up-muted">The refund is processed within 2–3 working days after we receive complete details, and transferred including the bank charges.</p>`;
    bind(d, 'bank');
  } else {
    box.innerHTML = `${head}<p>Please choose how you would like to receive it:</p>
      <div class="pay-opts">
        <button type="button" class="pay-opt" data-opt="card"><i>💳</i><span><b>Refund to my ${esc(card)}</b><small>Back to the card used for the deposit · usually 1–2 working days after we process it</small></span></button>
        <button type="button" class="pay-opt" data-opt="bank"><i>🏦</i><span><b>Refund to my UAE bank account</b><small>Enter the account details (UAE accounts only)</small></span></button>
        <button type="button" class="pay-opt" data-opt="keep"><i>🔁</i><span><b>Keep it for my next rental</b><small>The deposit stays on your account and is used for your next rental with us</small></span></button>
      </div><div data-pane></div>`;
    const pane = box.querySelector('[data-pane]');
    box.querySelectorAll('[data-opt]').forEach(b => { b.onclick = () => {
      box.querySelectorAll('[data-opt]').forEach(x => x.classList.toggle('on', x === b));
      const o = b.dataset.opt;
      pane.innerHTML = `<div class="pay-pane">${o === 'bank' ? bankForm() : `<div class="up-fields"><label>Message for us (optional)<textarea rows="2" maxlength="500" data-f="note"></textarea></label></div>`}
        <button class="up-btn primary" data-send>${o === 'card' ? `Confirm refund to my ${esc(card)}` : o === 'keep' ? 'Keep the deposit for my next rental' : 'Submit bank details'}</button><div class="up-msg" data-err hidden></div></div>`;
      bind(d, o);
    }; });
  }
}
function bind(d, choice) {
  const err = t => { const e = box.querySelector('[data-err]'); e.textContent = t; e.hidden = !t; };
  const f = k => box.querySelector(`[data-f="${k}"]`);
  const ib = f('iban'), msg = box.querySelector('[data-ibanmsg]');
  if (ib) ib.oninput = () => { const pos = ib.value.length; ib.value = ibanFmt(ib.value); const s = ib.value.replace(/\s/g, ''); const good = ibanOk(s);
    ib.classList.toggle('bad', s.length >= 23 && !good); msg.className = good ? 'rf-ok' : 'rf-hint'; msg.textContent = good ? '✓ Valid UAE IBAN' : s.length >= 23 ? 'This IBAN is not valid — please check it' : 'AE followed by 21 digits'; void pos; };
  const acc = f('account'); if (acc) acc.oninput = () => { acc.value = acc.value.replace(/\D/g, '').slice(0, 20); };
  const btn = box.querySelector('[data-send]');
  btn.onclick = async () => {
    err('');
    const data = { choice, note: f('note') ? f('note').value.trim() : '' };
    if (choice === 'bank') {
      Object.assign(data, { holder: f('holder').value.trim(), bank: f('bank').value.trim(), iban: f('iban').value.replace(/\s/g, '').toUpperCase(), account: f('account').value.trim() });
      if (data.holder.length < 3) return err('Please enter the account holder name.');
      if (data.bank.length < 2) return err('Please enter the bank name.');
      if (!ibanOk(data.iban)) return err('Please enter a valid UAE IBAN (AE followed by 21 digits).');
      if (!box.querySelector('[data-agree]').checked) return err('Please tick the confirmation box.');
    }
    btn.disabled = true; const t = btn.textContent; btn.innerHTML = '<span class="up-spin"></span> Sending securely…';
    try {
      await call('pub_refund_answer', { p_key: key, p_data: data });
      done('Thank you!', choice === 'keep' ? `We will keep your deposit of AED ${money(d.refund)} on your account for your next rental with us.`
        : choice === 'card' ? `We will refund AED ${money(d.refund)} to your card${d.card_last4 ? ` ending ${d.card_last4}` : ''} and let you know once it is done.`
        : `We have received your bank details. The refund of AED ${money(d.refund)} will be processed within 2–3 working days and we will let you know once it is sent.`);
    } catch (e) { err(e.message); btn.disabled = false; btn.textContent = t; }
  };
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})(window);
