/* =====================================================================
   PRS · Free rental day (gift/gift.js, v140): PUBLIC page behind "Redeem Now" in the New Year e-mail
       <PRS address>/gift/#k=<key>
   The key is in the part after "#", so no web server ever sees it; it leaves the address bar at once. Only two database
   functions can be reached from here and each needs the key: pub_gift_get, pub_gift_redeem (SQL_103). They return the
   first name and the gift, nothing else. The request then waits in PRS → Customers Base → Free days.
   ===================================================================== */
(function (global) {
'use strict';
const { API } = global.PCR, box = document.getElementById('gfBody'), SS = 'pcr_gift_k';
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
let key = (/[#&]k=([A-Za-z0-9_-]{40,64})/.exec(location.hash) || [])[1] || '';
try { if (key) sessionStorage.setItem(SS, key); else key = sessionStorage.getItem(SS) || ''; } catch (e) { /* private mode */ }
if (location.hash) history.replaceState(null, '', location.pathname);
const call = async (fn, p) => { try { return await API.rpc(fn, p); } catch (e) { throw new Error(/permission|function|schema|fetch|network/i.test(e.message) ? 'The service cannot be reached right now. Please try again in a few minutes.' : e.message); } };
const day = v => new Date(String(v).slice(0, 10) + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const page = (a, b, t, ok) => { box.innerHTML = `${ok ? '<div class="gf-ok"><svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12.500l5.200 5.200L20 6.800"/></svg></div>' : ''}<h1 tabindex="-1">${esc(a)} <em>${esc(b)}</em></h1><p class="gf-lead">${esc(t)}</p>`; if (ok) box.querySelector('h1').focus({ preventScroll: false }); };
const received = nm => page(`Thank you${nm ? ', ' + nm : ''}.`, 'We have it.', 'We check your rental and send you an e-mail with the new return date. Until you have that e-mail, please keep your present return date.', true);

async function start() {
  if (!key) return page('This link is', 'not complete.', 'Please press “Redeem Now” in the e-mail from Premium Car Rentals once more.');
  let d; try { d = await call('pub_gift_get', { p_key: key }); } catch (e) { return page('One moment,', 'please.', e.message); }
  if (!d || !d.ok) {
    const r = d && d.reason; if (r === 'requested') return received(d.first_name);
    if (r === 'confirmed') return page('Your free day is', 'confirmed.', 'You have our e-mail with the new return date. If you cannot find it, please call us.', true);
    if (r === 'expired') return page('This gift has', 'ended.', 'The last day to redeem it has passed. Our team is glad to help you with your next rental.');
    return page('This link is', 'not valid.', 'Please use the button in our most recent e-mail, or call us.');
  }
  const n = d.days === 1 ? 'One free day' : `${d.days} free days`;
  box.innerHTML = `<h1>${n}, <em>on us.</em></h1><p class="gf-lead">${d.first_name ? esc(d.first_name) + ', thank' : 'Thank'} you for renting with us. Send this form and we add ${d.days === 1 ? 'one free day' : d.days + ' free days'} to your rental.</p>
    <form class="gf-form" novalidate><label>Mobile number *<input name="mobile" type="tel" inputmode="tel" autocomplete="tel" placeholder="+971 50 123 4567" required></label>
      <label>Car plate or contract number<input name="plate" maxlength="40" autocomplete="off" placeholder="For example 12345"><small>Helps us to find your rental faster.</small></label>
      <label>Message for us<textarea name="note" maxlength="500" rows="2"></textarea></label><p class="gf-err" role="alert"></p><button class="gf-btn">Redeem my free day</button></form>
    <p class="gf-terms">To redeem until ${esc(day(d.expires_on))}. Once for each customer, valid after our confirmation by e-mail. Salik, traffic fines, fuel and extra kilometres are charged as usual.</p>`;
  const f = box.querySelector('form'), b = f.querySelector('button'), er = f.querySelector('.gf-err');
  f.onsubmit = async e => {
    e.preventDefault(); er.textContent = ''; const digits = f.mobile.value.replace(/\D/g, ''); if (digits.length < 8 || digits.length > 15) { er.textContent = 'Enter your mobile number with the country code, for example +971 50 123 4567.'; f.mobile.focus(); return; }
    b.disabled = true; b.textContent = 'Sending…';
    try { await call('pub_gift_redeem', { p_key: key, p_data: { mobile: f.mobile.value, plate: f.plate.value, note: f.note.value } }); received(d.first_name); scrollTo({ top: 0, behavior: 'smooth' }); }
    catch (x) { er.textContent = x.message; b.disabled = false; b.textContent = 'Redeem my free day'; }
  };
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})(window);
