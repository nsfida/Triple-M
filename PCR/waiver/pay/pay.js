/* =====================================================================
   PRS · Customer payment page (pay/pay.js, v54, v135) — PUBLIC page
   Opened from the Pay button in rental e-mails / WhatsApp:  <PRS>/pay/#k=<key>
   The key is after "#" (never sent to a web server), moved out of the address bar at once.
   Four ways to pay:
     1. Pay by card now   → the provider's payment link (+ optional receipt upload)
     2. Update card details → card holder, 16-digit Visa / Mastercard number, expiry — NO CVV / PIN / OTP
     3. Bank transfer     → company bank details + transfer receipt upload
     4. Charge my card on file → a request with the customer's authorisation; the team charges the card by hand
   Every answer needs the security check ("I am not a robot", the one of the website: web_check, pow.js or Turnstile).
   Photos and large PDFs are made small on the phone (assets/js/shrink.js) before they are sent.
   Database functions (need the key): pub_pay_request, pub_pay_check, pub_pay_card, pub_pay_receipt, pub_pay_charge.
   ===================================================================== */
(function (global) {
'use strict';
const { API } = global.PCR;
const box = document.getElementById('upBody');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const money = n => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const SS = 'pcr_pay_k';
const BANK = [['Account name', 'PREMIUM CAR RENTALS DMCC'], ['Bank', 'RAK BANK (Ras Al Khaimah Bank)'], ['Branch', 'Diamond Marina'], ['Account number', '8342156575901'], ['IBAN', 'AE57 0400 0083 4215 6575 901'], ['SWIFT / BIC', 'NRAKAEAK'], ['Currency', 'AED']];
let key = (/[#&]k=([A-Za-z0-9_-]{40,64})/.exec(location.hash) || [])[1] || '';
try { if (key) sessionStorage.setItem(SS, key); else key = sessionStorage.getItem(SS) || ''; } catch (e) { /* private mode */ }
if (location.hash) history.replaceState(null, '', location.pathname);

const fail = (title, text) => { box.innerHTML = `<h1>${esc(title)}</h1><p>${esc(text)}</p><p class="up-muted">Premium Car Rentals · +971 4 360 9991 · <a href="https://www.pcr.ae" rel="noopener noreferrer">www.pcr.ae</a></p>`; };
const call = async (fn, p) => { try { return await API.rpc(fn, p); } catch (e) { throw new Error(/permission|function|schema/i.test(e.message) ? 'The service is not available right now. Please try again later.' : e.message); } };
const fmt = v => new Date(String(v).replace(' ', 'T')).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const fmtD = v => new Date(v).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

async function shrink(file) {
  const r = await global.PCR.Shrink.file(file);
  if (r.blob.size > 4 * 1048576) throw new Error(r.mime === 'application/pdf' ? 'The PDF is larger than 4 MB. Please send a photo or a screenshot of the receipt.' : 'The photo is larger than 4 MB. Please choose a smaller photo or a screenshot.');
  return r;
}
const b64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = () => rej(new Error('The file could not be read.')); r.readAsDataURL(blob); });

/* ---------- security check ---------- */
const V = (/[?&]v=(\d+)/.exec((document.querySelector('script[src*="pay.js"]') || {}).src || '') || [])[1] || '';
const Cap = {
  html: '<button type="button" class="pay-cap" data-cap aria-live="polite"><span class="bx"></span><b>I am not a robot</b><small>🛡️ Security check</small></button>',
  el: r => r.querySelector('[data-cap]'), val: r => { const b = Cap.el(r); return b ? b._v || null : null; },
  text(b, t) { b.querySelector('b').textContent = t; },
  again(r, t) { const b = Cap.el(r); if (!b) return; b._v = null; b.disabled = false; b.className = 'pay-cap' + (t ? ' no' : ''); b.querySelector('.bx').textContent = ''; Cap.text(b, t || 'I am not a robot'); },
  async run(b, r) {
    if (b._v || b.classList.contains('run')) return; b.className = 'pay-cap run'; Cap.text(b, 'Checking…');
    const ok = v => { b._v = v; b.disabled = true; b.className = 'pay-cap ok'; b.querySelector('.bx').textContent = '✓'; Cap.text(b, 'Checked. Thank you.'); b._t = setTimeout(() => Cap.again(r), 14 * 60000); }, no = t => { if (b.isConnected) Cap.again(r, t || 'Please try again'); };
    let c; try { c = await call('pub_pay_check', { p_key: key }); } catch (e) { return no(e.message); } if (!c || !c.ok) return no(c && c.error);
    if (c.turnstile) {      // Cloudflare Turnstile, when its key is in PRS → Website → Security check
      try { await new Promise((y, n) => { if (global.turnstile) return y(); const s = document.createElement('script'); s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; s.onload = y; s.onerror = n; document.head.append(s); });
        const h = document.createElement('div'); h.style.margin = '10px 0'; b.after(h);
        global.turnstile.render(h, { sitekey: c.turnstile, callback: async t => { const x = await fetch(global.PCR.CONFIG.SUPABASE_URL.replace(/\/$/, '') + '/functions/v1/pcr-guard', { method: 'POST', headers: { 'content-type': 'application/json', apikey: global.PCR.CONFIG.SUPABASE_KEY }, body: JSON.stringify({ id: c.id, token: t }) }).then(k => k.json()).catch(() => null); h.remove(); if (x && x.ok) ok({ id: c.id }); else no(); } }); } catch (e) { no(); }
      return;
    }
    const w = new Worker('pow.js?v=' + V), t0 = Date.now(); w.onmessage = m => { w.terminate(); setTimeout(() => ok({ id: c.id, n: m.data }), Math.max(0, 500 - (Date.now() - t0))); }; w.onerror = () => { w.terminate(); no(); }; w.postMessage({ salt: c.salt, bits: c.bits });
  }
};

const receiptForm = (kind, d) => `<div class="up-fields">
    <label><span>Amount paid (${PCRAed.SYM})</span><input type="number" step="0.01" min="0" inputmode="decimal" data-amt value="${d.due ? Number(d.due).toFixed(2) : ''}"></label>
    <label>${kind === 'bank_receipt' ? 'Transfer reference (optional)' : 'Payment reference (optional)'}<input type="text" maxlength="60" data-ref></label>
    <label>Receipt — photo from your gallery, a screenshot or a PDF<input type="file" accept="image/*,application/pdf" data-file></label>
    <label>Message for us (optional)<textarea rows="2" maxlength="500" data-note></textarea></label></div>
  ${Cap.html}<button class="up-btn primary" data-sendrc="${kind}">Send receipt</button><div class="up-msg" data-err hidden></div>`;

function done(title, text) { try { sessionStorage.removeItem(SS); sessionStorage.setItem(SS + '_done', '1'); } catch (e) { /* */ }
  box.innerHTML = `<div class="up-done"><div class="up-tick">✓</div><h1>${esc(title)}</h1><p>${esc(text)}</p><p class="up-muted">You can close this page now.</p></div>`; }

async function start() {
  let sent = false; try { sent = sessionStorage.getItem(SS + '_done') === '1'; } catch (e) { /* */ }
  if (!key && sent) return fail('Thank you', 'We have received your details. You can close this page.');
  if (!key) return fail('This link is not complete', 'Please open the payment link exactly as it is in the e-mail or WhatsApp message from Premium Car Rentals.');
  let d; try { d = await call('pub_pay_request', { p_key: key }); } catch (e) { return fail('Something went wrong', e.message); }
  if (!d || !d.ok) {
    try { sessionStorage.removeItem(SS); } catch (e) { /* */ }
    if (d && d.reason === 'expired') return fail('This payment link has expired', 'For your security each link works for a limited time. Please contact Premium Car Rentals and we will send you a new one.');
    return fail('This payment link is not valid', 'It may have been replaced by a newer link. Please use the most recent message from Premium Car Rentals, or contact us.');
  }
  const ren = d.renewal, onFile = d.card && d.card.last4 ? `${({ VISA: 'Visa', MASTERCARD: 'Mastercard' })[String(d.card.brand || '').toUpperCase()] || 'Card'} ending ${d.card.last4}` : '';
  box.innerHTML = `<h1>Hello ${esc(d.first_name || '')}</h1>
    <p>Rental contract <b>${esc(d.contract)}</b> · ${esc(d.vehicle || '')}</p>
    <div class="pay-due"><small>Amount due</small><b>${PCRAed.amt(money(d.due))}</b>${ren ? `<small>Includes the renewal ${esc(fmt(ren.from_at))} → ${esc(fmt(ren.to_at))} (${PCRAed.amt(money(ren.total))})</small>` : `<small>Rental paid until ${esc(fmt(d.close_at))}</small>`}</div>
    <p class="up-muted">Choose how you would like to pay. This secure page works until ${esc(fmtD(d.expires_at))}.</p>
    <div class="pay-opts">
      <button type="button" class="pay-opt" data-opt="card"><i>💳</i><span><b>Pay by card now</b><small>Visa or Mastercard — secure online payment</small></span></button>
      <button type="button" class="pay-opt" data-opt="update"><i>🔐</i><span><b>Update my card details</b><small>We charge your card for this contract — no CVV needed</small></span></button>
      <button type="button" class="pay-opt" data-opt="bank"><i>🏦</i><span><b>Bank transfer</b><small>Our bank details · upload the transfer receipt</small></span></button>
      <button type="button" class="pay-opt" data-opt="file"><i>🗂️</i><span><b>Charge my card on file</b><small>${onFile ? `${esc(onFile)} — we charge it for you` : 'We charge the card you registered with us'}</small></span></button>
    </div><div data-pane></div>`;
  const pane = box.querySelector('[data-pane]');
  const show = opt => {
    box.querySelectorAll('[data-opt]').forEach(b => b.classList.toggle('on', b.dataset.opt === opt));
    if (opt === 'card') pane.innerHTML = `<div class="pay-pane"><h2>Pay by card now</h2>${d.link ? `<p>You will go to our payment provider's secure page to pay <b>${PCRAed.amt(money(d.link.amount))}</b>.</p>
        <a class="up-btn primary" href="${esc(d.link.url)}" target="_blank" rel="noopener noreferrer"><span>Pay ${PCRAed.amt(money(d.link.amount))} securely →</span></a>
        <div class="pay-note green">After paying you can upload the payment confirmation below (optional) — it helps us match your payment faster.</div>${receiptForm('link_receipt', d)}`
      : '<div class="pay-note">The online card-payment link for this amount is being prepared. Please choose <b>Update my card details</b> or <b>Bank transfer</b>, or contact us and we will send it.</div>'}</div>`;
    if (opt === 'update') pane.innerHTML = `<div class="pay-pane"><h2>Update my card details</h2>
        <div class="pay-note">🔒 <b>No CVV, PIN or OTP is needed — never enter them.</b> We only need the card holder's name, the 16-digit card number and the expiry date. Your card number is encrypted and seen only by our accounts team.</div>
        <div class="pay-cards"><span>VISA</span><span>MASTERCARD</span></div>
        <div class="up-fields"><label>Card holder name (as on the card)<input type="text" maxlength="80" autocomplete="cc-name" data-holder></label>
          <label>Card number (16 digits)<input type="text" inputmode="numeric" autocomplete="cc-number" maxlength="19" placeholder="1234 5678 9012 3456" class="mono" data-pan></label>
          <div class="pay-row2"><label>Expiry date (MM/YY)<input type="text" inputmode="numeric" autocomplete="cc-exp" maxlength="5" placeholder="MM/YY" class="mono" data-exp></label><span></span></div></div>
        <label class="pay-chk"><input type="checkbox" data-agree>I authorise Premium Car Rentals DMCC to charge this card for the charges of rental contract ${esc(d.contract)} (rent, renewals, Salik, fines and other charges under the rental agreement).</label>
        ${Cap.html}<button class="up-btn primary" data-sendcard>Save my card securely</button><div class="up-msg" data-err hidden></div></div>`;
    if (opt === 'bank') pane.innerHTML = `<div class="pay-pane"><h2>Bank transfer</h2><p>Please transfer <b>${PCRAed.amt(money(d.due))}</b> to:</p>
        <table class="pay-bank">${BANK.map(([k, v]) => `<tr><td>${esc(k)}</td><td><span class="${/Account number|IBAN|SWIFT/.test(k) ? 'mono' : ''}">${esc(v)}</span>${/Account number|IBAN|SWIFT|Account name/.test(k) ? `<button type="button" class="pay-copy" data-copy="${esc(v.replace(/ /g, k === 'Account name' ? ' ' : ''))}">Copy</button>` : ''}</td></tr>`).join('')}
          <tr><td>Reference</td><td><b>${esc(d.contract)}</b><button type="button" class="pay-copy" data-copy="${esc(d.contract)}">Copy</button></td></tr></table>
        <div class="pay-note green">Please write your contract number <b>${esc(d.contract)}</b> as the transfer reference, then upload the transfer receipt here.</div>${receiptForm('bank_receipt', d)}</div>`;
    if (opt === 'file') pane.innerHTML = `<div class="pay-pane"><h2>Charge my card on file</h2>${d.charge ? `<div class="pay-note green">We already have your request of ${esc(fmt(d.charge))}. Our accounts team will charge your card and send you the receipt. You do not need to do anything else.</div>`
      : !(Number(d.due) > 0) ? '<div class="pay-note green">There is nothing to pay on this contract at the moment. Thank you.</div>'
      : `<p>We charge <b>${PCRAed.amt(money(d.due))}</b> to ${onFile ? `your card <b>${esc(onFile)}</b>` : 'the card you registered with us for this rental'}. You do not need to enter any card details.</p>
        <div class="pay-note">Your card is not charged at once: our accounts team does it and sends you the receipt. Do you have a new card? Please choose <b>Update my card details</b> instead.</div>
        <div class="up-fields"><label>Message for us (optional)<textarea rows="2" maxlength="500" data-note></textarea></label></div>
        <label class="pay-chk"><input type="checkbox" data-agree><span>I authorise Premium Car Rentals DMCC to charge ${PCRAed.amt(money(d.due))} to my card on file for rental contract ${esc(d.contract)}.</span></label>
        ${Cap.html}<button class="up-btn primary" data-sendfile>Submit</button><div class="up-msg" data-err hidden></div>`}</div>`;
    bind();
  };
  const bind = () => {
    pane.querySelectorAll('[data-copy]').forEach(b => { b.onclick = async () => { try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy'; }, 1500); } catch (e) { /* */ } }; });
    const pan = pane.querySelector('[data-pan]'); if (pan) pan.oninput = () => { const v = pan.value.replace(/\D/g, '').slice(0, 16); pan.value = v.replace(/(\d{4})(?=\d)/g, '$1 '); };
    const exp = pane.querySelector('[data-exp]'); if (exp) exp.oninput = () => { let v = exp.value.replace(/\D/g, '').slice(0, 4); if (v.length > 2) v = v.slice(0, 2) + '/' + v.slice(2); exp.value = v; };
    const err = t => { const e = pane.querySelector('[data-err]'); e.textContent = t; e.hidden = !t; };
    const cb = Cap.el(pane); if (cb) cb.onclick = () => { err(''); Cap.run(cb, pane); };
    const checked = () => { if (Cap.val(pane)) return true; err('Please tick “I am not a robot”.'); cb.classList.add('no'); cb.scrollIntoView({ block: 'center' }); return false; };
    const failed = e => { const m = String(e.message).replace(/^.*SECURITY_CHECK: /, ''); if (/SECURITY_CHECK/.test(e.message)) Cap.again(pane, 'Please tick again'); err(m); };
    const sf = pane.querySelector('[data-sendfile]');
    if (sf) sf.onclick = async () => {
      err(''); if (!pane.querySelector('[data-agree]').checked) return err('Please tick the authorisation box.'); if (!checked()) return;
      sf.disabled = true; sf.innerHTML = '<span class="up-spin"></span> Sending…';
      try { await call('pub_pay_charge', { p_key: key, p_agree: true, p_note: pane.querySelector('[data-note]').value.trim(), p_check: Cap.val(pane) }); done('Request received', `Thank you — our accounts team will charge your card on file for contract ${d.contract} and send you the receipt.`); }
      catch (e) { failed(e); sf.disabled = false; sf.textContent = 'Submit'; }
    };
    const sc = pane.querySelector('[data-sendcard]');
    if (sc) sc.onclick = async () => {
      err(''); const holder = pane.querySelector('[data-holder]').value.trim(), n = pan.value.replace(/\D/g, ''), ex = exp.value.trim();
      if (holder.length < 3) return err('Enter the card holder name.'); if (n.length !== 16) return err('Enter the 16-digit card number.'); if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(ex)) return err('Enter the expiry date as MM/YY.');
      if (!pane.querySelector('[data-agree]').checked) return err('Please tick the authorisation box.'); if (!checked()) return;
      sc.disabled = true; sc.innerHTML = '<span class="up-spin"></span> Saving securely…';
      try { const r = await call('pub_pay_card', { p_key: key, p_holder: holder, p_number: n, p_exp: ex, p_check: Cap.val(pane) }); pan.value = ''; done('Card saved', `Thank you — your ${r.brand === 'VISA' ? 'Visa' : 'Mastercard'} ending ${r.last4} is saved securely. Our accounts team will charge contract ${d.contract} and send you the receipt.`); }
      catch (e) { failed(e); sc.disabled = false; sc.textContent = 'Save my card securely'; }
    };
    const sr = pane.querySelector('[data-sendrc]');
    if (sr) sr.onclick = async () => {
      err(''); const f = pane.querySelector('[data-file]').files[0]; if (!f) return err('Choose the receipt (photo, screenshot or PDF).'); if (!checked()) return;
      sr.disabled = true; sr.innerHTML = '<span class="up-spin"></span> Sending…';
      try { const s = await shrink(f), data = await b64(s.blob);
        await call('pub_pay_receipt', { p_key: key, p_kind: sr.dataset.sendrc, p_b64: data, p_amount: Number(pane.querySelector('[data-amt]').value || 0), p_reference: pane.querySelector('[data-ref]').value.trim(), p_note: pane.querySelector('[data-note]').value.trim(), p_check: Cap.val(pane) });
        if (global.PCR.Files) global.PCR.Files.sweep({ key, force: true });   // the receipt goes on to the private file storage
        done('Receipt received', `Thank you — we will check your payment for contract ${d.contract} and send you the receipt.`); }
      catch (e) { failed(e); sr.disabled = false; sr.textContent = 'Send receipt'; }
    };
  };
  box.querySelectorAll('[data-opt]').forEach(b => { b.onclick = () => show(b.dataset.opt); });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})(window);
