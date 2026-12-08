/* =====================================================================
   PRS · My e-mail signature (assets/js/mail-signature.js, v51)
   Each team member sets their own signature once (company, designation, name, phone,
   e-mail). It is kept in the database for their user (prs_mail_profile_get / _save),
   so it follows them on every PC, and it is used in every customer e-mail they prepare
   (Customers Base reminders, offers, greetings · Rentals messages and renewals).
   ===================================================================== */
(function (global) {
'use strict';
const { API, Modal, Toast, U } = global.PCR;
const esc = U.esc;
let cache = null, loading = null;

const Sig = {
  /** {saved, company, title, full_name, phone, email} */
  async get(force) {
    if (cache && !force) return cache;
    if (!loading || force) loading = API.call('prs_mail_profile_get').then(p => (cache = p)).catch(() => (cache = { saved: false, company: 'Premium Car Rentals', title: '', full_name: '', phone: '', email: '' })).finally(() => { loading = null; });
    return loading;
  },
  cached: () => cache,
  async save(p) { cache = await API.call('prs_mail_profile_save', { p_data: p }); return cache; },
  /** lines under "Thanks & Regards," — company, designation, name, Contact: phone, e-mail */
  lines(p) {
    p = p || cache; if (!p || !p.full_name) return null;
    return [p.company || 'Premium Car Rentals', p.title, p.full_name, p.phone ? 'Contact: ' + p.phone : '', p.email].filter(x => x && String(x).trim());
  },
  /** for RaDocs.mailCard: {lines, bold} (the name in bold); null when not set */
  sign(p) { p = p || cache; const l = Sig.lines(p); return l ? { lines: l, bold: l.indexOf(p.full_name) } : null; },
  text(p) { const l = Sig.lines(p); return l ? ['Thanks & Regards,', ...l].join('\n') : null; },
  fieldsHtml(p) {
    p = p || cache || {};
    const f = (k, l, ph) => `<label class="field"><span>${l}</span><input class="input" data-sig="${k}" value="${esc(p[k] || '')}" placeholder="${esc(ph)}"></label>`;
    return `<div class="sig-grid">${f('company', 'Company', 'Premium Car Rentals')}${f('title', 'Designation', 'e.g. Documents Controller')}${f('full_name', 'Your name *', 'e.g. Maribel Factura')}${f('phone', 'Contact number', '+971 56 759 5736')}${f('email', 'E-mail (optional)', 'name@pcr.ae')}</div>`;
  },
  read(root) { const o = {}; root.querySelectorAll('[data-sig]').forEach(i => { o[i.dataset.sig] = i.value.trim(); }); return o; },
  /** modal to set / change the signature; resolves with the saved profile (or null) */
  editor(opts = {}) {
    return new Promise(async resolve => {
      const p = await Sig.get();
      let done = false;
      Modal.open({ title: 'My e-mail signature', sub: opts.sub || 'Set it once — it is added to every customer e-mail you prepare. Change it here any time.', size: 'wide',
        body: `${Sig.fieldsHtml(p)}<div class="sig-prev" data-prev></div>`,
        foot: '<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="sigSave">Save signature</button>',
        onOpen: m => {
          const prev = () => { const l = Sig.lines(Object.assign({}, Sig.read(m), { full_name: Sig.read(m).full_name || '…' })); const nm = Sig.read(m).full_name || '…'; m.querySelector('[data-prev]').innerHTML = 'Thanks &amp; Regards,<br>' + l.map(x => (x === nm ? `<b>${esc(x)}</b>` : esc(x))).join('<br>'); };
          m.querySelectorAll('[data-sig]').forEach(i => { i.oninput = prev; }); prev();
          m.querySelector('#sigSave').onclick = async () => {
            try { const r = await Sig.save(Sig.read(m)); done = true; Toast.ok('Signature saved', 'It is used in all your customer e-mails.'); Modal.close(); resolve(r); } catch (e) { Toast.err(e.message); }
          };
          Modal._onClose = () => { if (!done) resolve(null); };
        } });
    });
  },
  /** the saved signature; asks for it first when it was never set */
  async ensure() { const p = await Sig.get(); if (p && p.saved && p.full_name) return p; return Sig.editor({ sub: 'Before your first e-mail: set your signature once (company, designation, name, contact number).' }); }
};
global.PCRMailSig = Sig;
})(window);
