/* =====================================================================
   PRS · Customer payment page (pay/pay.js, v54) — PUBLIC page
   Opened from the Pay button in rental e-mails / WhatsApp:  <PRS>/pay/#k=<key>
   The key is after "#" (never sent to a web server), moved out of the address bar at once.
   Three ways to pay:
     1. Pay by card now   → the provider's payment link (+ optional receipt upload)
     2. Update card details → card holder, 16-digit Visa / Mastercard number, expiry — NO CVV / PIN / OTP
     3. Bank transfer     → company bank details + transfer receipt upload
   Photos are made small on the phone (max 1600 px JPEG) before they are sent.
   Database functions (need the key): pub_pay_request, pub_pay_card, pub_pay_receipt.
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
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) { if (file.size > 4 * 1048576) throw new Error('The PDF is larger than 4 MB.'); return { blob: file, mime: 'application/pdf' }; }
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const s = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
    c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.8));
    if (blob && blob.size > 800) return { blob, mime: 'image/jpeg' };
  } catch (e) { /* e.g. HEIC on a browser that cannot show it — sent as it is */ }
  if (file.size > 4 * 1048576) throw new Error('The photo is larger than 4 MB. Please choose a smaller photo or a screenshot.');
  return { blob: file, mime: file.type || 'image/jpeg' };
}
const b64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = () => rej(new Error('The file could not be read.')); r.readAsDataURL(blob); });

const receiptForm = (kind, d) => `<div class="up-fields">
    <label>Amount paid (AED)<input type="number" step="0.01" min="0" inputmode="decimal" data-amt value="${d.due ? Number(d.due).toFixed(2) : ''}"></label>
    <label>${kind === 'bank_receipt' ? 'Transfer reference (optional)' : 'Payment reference (optional)'}<input type="text" maxlength="60" data-ref></label>
    <label>Receipt — photo from your gallery, a screenshot or a PDF<input type="file" accept="image/*,application/pdf" data-file></label>
    <label>Message for us (optional)<textarea rows="2" maxlength="500" data-note></textarea></label></div>
  <button class="up-btn primary" data-sendrc="${kind}">Send receipt</button><div class="up-msg" data-err hidden></div>`;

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
  const ren = d.renewal;
  box.innerHTML = `<h1>Hello ${esc(d.first_name || '')}</h1>
    <p>Rental contract <b>${esc(d.contract)}</b> · ${esc(d.vehicle || '')}</p>
    <div class="pay-due"><small>Amount due</small><b>AED ${money(d.due)}</b>${ren ? `<small>Includes the renewal ${esc(fmt(ren.from_at))} → ${esc(fmt(ren.to_at))} (AED ${money(ren.total)})</small>` : `<small>Rental paid until ${esc(fmt(d.close_at))}</small>`}</div>
    <p class="up-muted">Choose how you would like to pay. This secure page works until ${esc(fmtD(d.expires_at))}.</p>
    <div class="pay-opts">
      <button type="button" class="pay-opt" data-opt="card"><i>💳</i><span><b>Pay by card now</b><small>Visa or Mastercard — secure online payment</small></span></button>
      <button type="button" class="pay-opt" data-opt="update"><i>🔐</i><span><b>Update my card details</b><small>We charge your card for this contract — no CVV needed</small></span></button>
      <button type="button" class="pay-opt" data-opt="bank"><i>🏦</i><span><b>Bank transfer</b><small>Our bank details · upload the transfer receipt</small></span></button>
    </div><div data-pane></div>`;
  const pane = box.querySelector('[data-pane]');
  const show = opt => {
    box.querySelectorAll('[data-opt]').forEach(b => b.classList.toggle('on', b.dataset.opt === opt));
    if (opt === 'card') pane.innerHTML = `<div class="pay-pane"><h2>Pay by card now</h2>${d.link ? `<p>You will go to our payment provider's secure page to pay <b>AED ${money(d.link.amount)}</b>.</p>
        <a class="up-btn primary" href="${esc(d.link.url)}" target="_blank" rel="noopener noreferrer">Pay AED ${money(d.link.amount)} securely →</a>
        <div class="pay-note green">After paying you can upload the payment confirmation below (optional) — it helps us match your payment faster.</div>${receiptForm('link_receipt', d)}`
      : '<div class="pay-note">The online card-payment link for this amount is being prepared. Please choose <b>Update my card details</b> or <b>Bank transfer</b>, or contact us and we will send it.</div>'}</div>`;
    if (opt === 'update') pane.innerHTML = `<div class="pay-pane"><h2>Update my card details</h2>
        <div class="pay-note">🔒 <b>No CVV, PIN or OTP is needed — never enter them.</b> We only need the card holder's name, the 16-digit card number and the expiry date. Your card number is encrypted and seen only by our accounts team.</div>
        <div class="pay-cards"><span>VISA</span><span>MASTERCARD</span></div>
        <div class="up-fields"><label>Card holder name (as on the card)<input type="text" maxlength="80" autocomplete="cc-name" data-holder></label>
          <label>Card number (16 digits)<input type="text" inputmode="numeric" autocomplete="cc-number" maxlength="19" placeholder="1234 5678 9012 3456" class="mono" data-pan></label>
          <div class="pay-row2"><label>Expiry date (MM/YY)<input type="text" inputmode="numeric" autocomplete="cc-exp" maxlength="5" placeholder="MM/YY" class="mono" data-exp></label><span></span></div></div>
        <label class="pay-chk"><input type="checkbox" data-agree>I authorise Premium Car Rentals DMCC to charge this card for the charges of rental contract ${esc(d.contract)} (rent, renewals, Salik, fines and other charges under the rental agreement).</label>
        <button class="up-btn primary" data-sendcard>Save my card securely</button><div class="up-msg" data-err hidden></div></div>`;
    if (opt === 'bank') pane.innerHTML = `<div class="pay-pane"><h2>Bank transfer</h2><p>Please transfer <b>AED ${money(d.due)}</b> to:</p>
        <table class="pay-bank">${BANK.map(([k, v]) => `<tr><td>${esc(k)}</td><td><span class="${/Account number|IBAN|SWIFT/.test(k) ? 'mono' : ''}">${esc(v)}</span>${/Account number|IBAN|SWIFT|Account name/.test(k) ? `<button type="button" class="pay-copy" data-copy="${esc(v.replace(/ /g, k === 'Account name' ? ' ' : ''))}">Copy</button>` : ''}</td></tr>`).join('')}
          <tr><td>Reference</td><td><b>${esc(d.contract)}</b><button type="button" class="pay-copy" data-copy="${esc(d.contract)}">Copy</button></td></tr></table>
        <div class="pay-note green">Please write your contract number <b>${esc(d.contract)}</b> as the transfer reference, then upload the transfer receipt here.</div>${receiptForm('bank_receipt', d)}</div>`;
    bind();
  };
  const bind = () => {
    pane.querySelectorAll('[data-copy]').forEach(b => { b.onclick = async () => { try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy'; }, 1500); } catch (e) { /* */ } }; });
    const pan = pane.querySelector('[data-pan]'); if (pan) pan.oninput = () => { const v = pan.value.replace(/\D/g, '').slice(0, 16); pan.value = v.replace(/(\d{4})(?=\d)/g, '$1 '); };
    const exp = pane.querySelector('[data-exp]'); if (exp) exp.oninput = () => { let v = exp.value.replace(/\D/g, '').slice(0, 4); if (v.length > 2) v = v.slice(0, 2) + '/' + v.slice(2); exp.value = v; };
    const err = t => { const e = pane.querySelector('[data-err]'); e.textContent = t; e.hidden = !t; };
    const sc = pane.querySelector('[data-sendcard]');
    if (sc) sc.onclick = async () => {
      err(''); const holder = pane.querySelector('[data-holder]').value.trim(), n = pan.value.replace(/\D/g, ''), ex = exp.value.trim();
      if (holder.length < 3) return err('Enter the card holder name.'); if (n.length !== 16) return err('Enter the 16-digit card number.'); if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(ex)) return err('Enter the expiry date as MM/YY.');
      if (!pane.querySelector('[data-agree]').checked) return err('Please tick the authorisation box.');
      sc.disabled = true; sc.innerHTML = '<span class="up-spin"></span> Saving securely…';
      try { const r = await call('pub_pay_card', { p_key: key, p_holder: holder, p_number: n, p_exp: ex }); pan.value = ''; done('Card saved', `Thank you — your ${r.brand === 'VISA' ? 'Visa' : 'Mastercard'} ending ${r.last4} is saved securely. Our accounts team will charge contract ${d.contract} and send you the receipt.`); }
      catch (e) { err(e.message); sc.disabled = false; sc.textContent = 'Save my card securely'; }
    };
    const sr = pane.querySelector('[data-sendrc]');
    if (sr) sr.onclick = async () => {
      err(''); const f = pane.querySelector('[data-file]').files[0]; if (!f) return err('Choose the receipt (photo, screenshot or PDF).');
      sr.disabled = true; sr.innerHTML = '<span class="up-spin"></span> Sending…';
      try { const s = await shrink(f), data = await b64(s.blob);
        await call('pub_pay_receipt', { p_key: key, p_kind: sr.dataset.sendrc, p_b64: data, p_amount: Number(pane.querySelector('[data-amt]').value || 0), p_reference: pane.querySelector('[data-ref]').value.trim(), p_note: pane.querySelector('[data-note]').value.trim() });
        if (global.PCR.Files) global.PCR.Files.sweep({ key, force: true });   // the receipt goes on to the private file storage
        done('Receipt received', `Thank you — we will check your payment for contract ${d.contract} and send you the receipt.`); }
      catch (e) { err(e.message); sr.disabled = false; sr.textContent = 'Send receipt'; }
    };
  };
  box.querySelectorAll('[data-opt]').forEach(b => { b.onclick = () => show(b.dataset.opt); });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})(window);
