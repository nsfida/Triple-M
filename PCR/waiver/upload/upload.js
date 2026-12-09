/* =====================================================================
   PRS · Customer document upload (upload/upload.js, v51) — PUBLIC page
   The customer opens the secure link from the e-mail / WhatsApp:
       <PRS address>/upload/#k=<key>
   The key is in the part after "#", so it is never sent to a web server or logged; it is moved out
   of the address bar at once (kept for this browser tab only). Only three database functions can
   be reached from here, and each needs the key: pub_doc_request, pub_doc_upload, pub_doc_submit.
   They return nothing about the customer except the first name and the documents asked for.
   Photos are made smaller on the phone (max 2000 px, JPEG) before they are sent.
   ===================================================================== */
(function (global) {
'use strict';
const { API } = global.PCR;
const box = document.getElementById('upBody');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const SS = 'pcr_upload_k';
let key = (/[#&]k=([A-Za-z0-9_-]{40,64})/.exec(location.hash) || [])[1] || '';
try { if (key) sessionStorage.setItem(SS, key); else key = sessionStorage.getItem(SS) || ''; } catch (e) { /* private mode */ }
if (location.hash) history.replaceState(null, '', location.pathname);   // the key leaves the address bar

const fail = (title, text) => { box.innerHTML = `<h1>${esc(title)}</h1><p>${esc(text)}</p><p class="up-muted">Premium Car Rentals · +971 4 360 9991 · <a href="https://www.pcr.ae" rel="noopener noreferrer">www.pcr.ae</a></p>`; };
const call = async (fn, p) => { try { return await API.rpc(fn, p); } catch (e) { throw new Error(/permission|function|schema/i.test(e.message) ? 'The service is not available right now. Please try again later.' : e.message); } };
const DOCS = { eid: 'Emirates ID', dl: 'UAE driving licence', passport: 'Passport', idl: 'International driving licence' };
const fmt = v => new Date(v).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

async function shrink(file) {
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) { if (file.size > 5 * 1048576) throw new Error('The PDF is larger than 5 MB.'); return { blob: file, mime: 'application/pdf' }; }
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const s = Math.min(1, 2000 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
    c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s); c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.86));
    if (blob && blob.size > 1000) return { blob, mime: 'image/jpeg' };
  } catch (e) { /* e.g. HEIC on a browser that cannot show it — send as it is */ }
  if (file.size > 5 * 1048576) throw new Error('The photo is larger than 5 MB. Please choose a smaller photo.');
  return { blob: file, mime: file.type || 'image/jpeg' };
}
const b64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = () => rej(new Error('The file could not be read.')); r.readAsDataURL(blob); });

async function start() {
  let sent = false; try { sent = sessionStorage.getItem(SS + '_done') === '1'; } catch (e) { /* */ }
  if (!key && sent) return fail('Documents received', 'Thank you — we have received your documents. You can close this page.');
  if (!key) return fail('This link is not complete', 'Please open the link exactly as it is in the e-mail or WhatsApp message from Premium Car Rentals.');
  let d; try { d = await call('pub_doc_request', { p_key: key }); } catch (e) { return fail('Something went wrong', e.message); }
  if (!d || !d.ok) {
    try { sessionStorage.removeItem(SS); } catch (e) { /* */ }
    if (d && d.reason === 'submitted') return fail('Documents already received', 'Thank you — we have received your documents through this link. Our team will check them and contact you if anything else is needed.');
    if (d && d.reason === 'expired') return fail('This link has expired', 'For your security each link works for a limited time. Please contact Premium Car Rentals and we will send you a new one.');
    return fail('This link is not valid', 'It may have been replaced by a newer link. Please use the most recent message from Premium Car Rentals, or contact us for a new link.');
  }
  const done = new Set(d.uploaded || []);
  box.innerHTML = `<h1>Hello ${esc(d.first_name || '')}, please update your documents</h1>
    <p>Add a clear photo of each document below — take it with your camera or choose it from your gallery. One side at a time.</p>
    <p class="up-muted">This secure link is only for you and works until <b>${esc(fmt(d.expires_at))}</b>.</p>
    ${d.slots.map(s => `<div class="up-slot ${done.has(s.slot) ? 'done' : ''}" data-slot="${esc(s.slot)}"><div class="up-slot-h">${esc(s.label)} ${s.required ? '<span class="up-req">required</span>' : '<span class="up-opt">optional</span>'}<span class="up-ok" ${done.has(s.slot) ? '' : 'hidden'}>✓ Added</span></div>
      <div class="up-row"><span class="up-prev" hidden></span><label class="up-btn"><span data-lbl>${done.has(s.slot) ? 'Replace photo' : 'Add photo'}</span><input type="file" accept="image/*,application/pdf"></label></div><div class="up-msg" hidden></div></div>`).join('')}
    <div class="up-sec"><h2>New expiry date (optional)</h2><p class="up-muted">It helps us update your file faster.</p><div class="up-fields">
      ${d.docs.map(k => `<label>${esc(DOCS[k] || k)} — expiry date<input type="date" data-exp="${k}_expiry"></label>`).join('')}
      <label>Message for us (optional)<textarea rows="2" maxlength="500" data-note></textarea></label></div></div>
    <button class="up-btn primary" id="upSend" disabled>Submit documents</button><div class="up-msg" id="upErr" hidden></div>`;
  const req = d.slots.filter(s => s.required).map(s => s.slot), send = document.getElementById('upSend');
  const ready = () => { send.disabled = !req.every(s => done.has(s)); };
  ready();
  box.querySelectorAll('[data-slot]').forEach(el => {
    const inp = el.querySelector('input[type=file]'), msg = el.querySelector('.up-msg'), prev = el.querySelector('.up-prev'), lbl = el.querySelector('[data-lbl]');
    inp.onchange = async () => {
      const f = inp.files[0]; if (!f) return;
      msg.hidden = true; el.classList.remove('err'); lbl.innerHTML = '<span class="up-spin"></span> Sending…'; inp.disabled = true; send.disabled = true;
      try {
        const s = await shrink(f), data = await b64(s.blob);
        await call('pub_doc_upload', { p_key: key, p_slot: el.dataset.slot, p_mime: s.mime, p_b64: data });
        if (global.PCR.Files) global.PCR.Files.sweep({ key, force: true });   // the photo goes on to the private file storage
        done.add(el.dataset.slot); el.classList.add('done'); el.querySelector('.up-ok').hidden = false; lbl.textContent = 'Replace photo';
        prev.hidden = false; if (s.mime === 'application/pdf') prev.textContent = 'PDF'; else { prev.textContent = ''; prev.style.backgroundImage = `url("${URL.createObjectURL(s.blob)}")`; }
      } catch (e) { el.classList.add('err'); msg.textContent = e.message; msg.hidden = false; lbl.textContent = done.has(el.dataset.slot) ? 'Replace photo' : 'Add photo'; }
      inp.disabled = false; inp.value = ''; ready();
    };
  });
  send.onclick = async () => {
    const err = document.getElementById('upErr'); err.hidden = true; send.disabled = true; send.innerHTML = '<span class="up-spin"></span> Submitting…';
    const det = {}; box.querySelectorAll('[data-exp]').forEach(i => { if (i.value) det[i.dataset.exp] = i.value; }); const note = box.querySelector('[data-note]').value.trim(); if (note) det.note = note;
    try {
      await call('pub_doc_submit', { p_key: key, p_details: det });
      if (global.PCR.Files) global.PCR.Files.sweep({ key, force: true, rounds: 3 });
      try { sessionStorage.removeItem(SS); sessionStorage.setItem(SS + '_done', '1'); } catch (e) { /* */ }
      box.innerHTML = `<div class="up-done"><div class="up-tick">✓</div><h1>Thank you${d.first_name ? ', ' + esc(d.first_name) : ''}!</h1><p>We have received your documents. Our team will check them and update your file. If anything else is needed we will contact you.</p><p class="up-muted">You can close this page now.</p></div>`;
    } catch (e) { err.textContent = e.message; err.hidden = false; send.textContent = 'Submit documents'; ready(); }
  };
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})(window);
