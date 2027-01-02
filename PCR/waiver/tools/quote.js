/* =====================================================================
   PRS · Tools Box › Quotation  (tools/quote.js, v104)
   A quick price offer for a customer who asks: the vehicle is typed by hand (name and model), the rate per day /
   week / month, the number of days, free days, the deposit and / or the deposit waiver, extras and notes.
   Saved in ra.quotations (SQL_073): QT-ddmmyy-NN. Edit, delete (kept in the database, hidden) and the PDF
   (RaDocs.quotationPdf: logo, company details, price table, documents required, terms).
   ===================================================================== */
(function () {
'use strict';
const { API, $, $$, icon, U, Toast, Modal, ROOT, Libs, Brand } = window.PCR;
const esc = U.esc;
const VQ = '?v=' + String(window.PCR.VERSION || '').replace(/^v/, '');
const money = n => Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const r2 = n => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const vat = n => r2(Number(n || 0) * 0.05);
const pad = n => String(n).padStart(2, '0');
const dmy = iso => (iso ? `${String(iso).slice(8, 10)}/${String(iso).slice(5, 7)}/${String(iso).slice(0, 4)}` : '');
const today = () => { const d = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Dubai' })); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const plusDays = (iso, n) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const DIV = { day: 1, week: 7, month: 30 };
const BASIS = [['day', 'Day'], ['week', 'Week'], ['month', 'Month (30 days)']];
const TYPES = [['both', 'Resident or tourist'], ['resident', 'UAE resident'], ['tourist', 'Tourist']];
const S = { el: null, user: null, list: null, q: '', canAdd: false, canEdit: false };

// the money of a quotation, as the database counts it (ra.quote_money)
function calc(f) {
  const rent = r2(Number(f.rate || 0) * Math.max(Number(f.days || 1), 1) / (DIV[f.rate_basis] || 1));
  const ex = (f.extras || []).filter(x => String(x.label || '').trim() && Number(x.amount));
  const exAmt = r2(ex.reduce((t, x) => t + Number(x.amount), 0)), v = r2(vat(rent) + ex.reduce((t, x) => t + (x.vat === false ? 0 : vat(x.amount)), 0));
  return { rent, exAmt, vat: v, total: r2(rent + exAmt + v), perDay: r2(Number(f.rate || 0) / (DIV[f.rate_basis] || 1)) };
}

async function docs() {
  if (!window.RaDocs) await Libs.script(ROOT + 'rentals/docs.js' + VQ);
  if (!(window.jspdf && window.jspdf.jsPDF)) await Libs.script(ROOT + 'collection-center/js/vendor/jspdf/jspdf.umd.min.js');
  let logo = null; try { logo = Brand && Brand.loadLogo ? await Brand.loadLogo() : null; } catch (e) { logo = null; }
  return { J: window.jspdf.jsPDF, D: window.RaDocs, logo };
}

function render(el, user) {
  S.el = el; S.user = user;
  const P = window.PCR.Perms;
  S.canAdd = !!(P && P.can(user, 'ra.reservations', 'add')); S.canEdit = !!(P && P.can(user, 'ra.reservations', 'edit'));
  el.innerHTML = PCRAed.mark(`<div class="qt-wrap">
    <div class="qt-head card">
      <div class="qt-hi">${icon('doc')}<div><b>Quotations</b><small>A price offer in a minute: vehicle, rate, days, free days, deposit or waiver — then the PDF to send</small></div></div>
      <div class="qt-tools"><div class="qt-search">${icon('search')}<input type="search" id="qtQ" placeholder="Search number, customer, mobile, vehicle…" autocomplete="off"></div>
        ${S.canAdd ? `<button class="btn btn-primary" id="qtNew">${icon('plus')}New quotation</button>` : ''}</div>
    </div>
    <div id="qtList" class="qt-list"></div>
  </div>`);
  el.onclick = onClick;
  $('#qtQ', el).addEventListener('input', e => { clearTimeout(S.t); S.t = setTimeout(() => { S.q = e.target.value.trim(); load(); }, 250); });
  load();
}

async function load() {
  const box = $('#qtList', S.el); if (!box) return;
  if (!S.list) box.innerHTML = PCRAed.mark(`<div class="card qt-sk">${[0, 1, 2, 3].map(() => '<div class="qt-row"><span class="sk sk-ic"></span><span class="grow"><span class="sk sk-l"></span><span class="sk sk-s"></span></span><span class="sk sk-a"></span></div>').join('')}</div>`);
  try { S.list = await API.call('ra_quote_list', { p_q: S.q }) || []; }
  catch (e) { box.innerHTML = PCRAed.mark(`<div class="card empty-state"><h3>Could not load the quotations</h3><p>${esc(e.message)}</p></div>`); return; }
  paint();
}

function paint() {
  const box = $('#qtList', S.el); if (!box) return;
  const L = S.list || [];
  if (!L.length) { box.innerHTML = PCRAed.mark(`<div class="card empty-state qt-empty">${icon('doc')}<h3>${S.q ? 'Nothing found' : 'No quotations yet'}</h3><p>${S.q ? 'Try another word.' : 'Make the first one — it takes a minute.'}</p>${!S.q && S.canAdd ? `<button class="btn btn-primary" data-qnew>${icon('plus')}New quotation</button>` : ''}</div>`); return; }
  const exp = q => q.valid_until && q.valid_until < today();
  box.innerHTML = PCRAed.mark(`<div class="card qt-card"><div class="qt-cols"><span>Quotation</span><span>Customer</span><span>Vehicle &amp; period</span><span class="r">Total</span><span></span></div>
    ${L.map(q => `<div class="qt-row" data-qid="${q.id}">
      <span class="qt-no"><b class="mono">${esc(q.quote_no)}</b><small>${dmy(q.quote_date)} · ${exp(q) ? '<em class="qt-exp">expired</em>' : `valid to ${dmy(q.valid_until)}`}</small></span>
      <span class="qt-cu"><b>${esc(q.customer_name)}</b><small>${esc([q.customer_mobile, q.customer_email].filter(Boolean).join(' · ') || '—')}</small></span>
      <span class="qt-veh"><b>${esc(q.vehicle)}</b><small>${q.days} day${q.days === 1 ? '' : 's'} × ${PCRAed.amt(money(q.rate))} / ${q.rate_basis}${q.free_days ? ` · <i class="qt-free">+ ${q.free_days} free</i>` : ''}</small></span>
      <span class="qt-tot r"><b>${PCRAed.amt(money(q.total))}</b><small>${Number(q.deposit) ? `deposit AED ${money(q.deposit)}` : ''}${Number(q.deposit) && Number(q.waiver) ? ' · ' : ''}${Number(q.waiver) ? `waiver AED ${money(q.waiver)}` : ''}</small></span>
      <span class="qt-act"><button class="btn btn-xs" data-qpdf="${q.id}">${icon('pdf')}PDF</button>${S.canEdit ? `<button class="icon-btn sm ghost" data-qedit="${q.id}" title="Edit">${icon('edit')}</button><button class="icon-btn sm ghost qt-del" data-qdel="${q.id}" title="Delete">${icon('trash')}</button>` : ''}</span>
    </div>`).join('')}</div>`);
}

async function onClick(e) {
  const b = e.target.closest('button'); if (!b) return;
  const find = id => (S.list || []).find(q => String(q.id) === String(id));
  try {
    if (b.id === 'qtNew' || b.dataset.qnew != null) return editor(null);
    if (b.dataset.qedit) return editor(find(b.dataset.qedit));
    if (b.dataset.qpdf) return showPdf(find(b.dataset.qpdf));
    if (b.dataset.qdel) {
      const q = find(b.dataset.qdel);
      if (!(await Modal.confirm(`Delete ${esc(q.quote_no)}?`, `The quotation for <b>${esc(q.customer_name)}</b> (${esc(q.vehicle)}, ${PCRAed.amt(money(q.total))}) is removed from the list.`, 'Delete', true))) return;
      await API.call('ra_quote_delete', { p_id: q.id }); Toast.ok(`${q.quote_no} deleted`); return load();
    }
  } catch (err) { Toast.err(err.message); }
}

function editor(q) {
  const f = q ? JSON.parse(JSON.stringify(q)) : { customer_name: '', customer_mobile: '', customer_email: '', customer_type: 'both', vehicle: '', rate_basis: 'day', rate: '', days: 1, free_days: 0, deposit: 1000, waiver: 0, km_limit: '', extras: [], notes: '', valid_until: plusDays(today(), 7) };
  f.extras = (f.extras || []).map(x => ({ label: x.label, amount: Number(x.amount), vat: x.vat !== false }));
  const fld = (label, html, cls = '') => `<label class="field ${cls}"><span>${PCRAed.mark(label)}</span>${html}</label>`;
  const inp = (n, v, attr = '') => `<input class="input" name="${n}" value="${esc(v == null ? '' : v)}" ${attr}>`;
  Modal.open({ title: q ? `Edit ${esc(q.quote_no)}` : 'New quotation', sub: 'The vehicle is typed by hand — name and model', size: 'wide',
    body: `<div class="qt-form">
      <section><h4>${icon('user')}Customer</h4><div class="qt-g3">
        ${fld('Name *', inp('customer_name', f.customer_name, 'autocomplete="off" placeholder="Customer name"'))}${fld('Mobile', inp('customer_mobile', f.customer_mobile, 'inputmode="tel" placeholder="+971…"'))}${fld('E-mail', inp('customer_email', f.customer_email, 'type="email" placeholder="name@example.com"'))}</div>
        <div class="qt-seg" role="radiogroup" aria-label="Customer">${TYPES.map(([k, l]) => `<label><input type="radio" name="customer_type" value="${k}" ${f.customer_type === k ? 'checked' : ''}><span>${l}</span></label>`).join('')}<small class="muted">sets the documents listed on the quotation</small></div></section>
      <section><h4>${icon('car')}Vehicle &amp; rate</h4><div class="qt-g4">
        ${fld('Vehicle (name and model) *', inp('vehicle', f.vehicle, 'autocomplete="off" placeholder="e.g. Nissan Sunny 2024"'), 'span2')}
        ${fld('Rate per', `<select class="select" name="rate_basis">${BASIS.map(([k, l]) => `<option value="${k}" ${f.rate_basis === k ? 'selected' : ''}>${l}</option>`).join('')}</select>`)}
        ${fld('Rate (AED, excl. VAT) *', inp('rate', f.rate, 'type="number" step="0.01" min="0" class="input mono" placeholder="0.00"'))}
        ${fld('Days *', inp('days', f.days, 'type="number" min="1" max="1000" step="1"'))}
        ${fld('Free days', inp('free_days', f.free_days, 'type="number" min="0" max="90" step="1"'))}
        <div class="field span2"><span>Quick</span><div class="qt-quick">${[[1, 'day'], [7, 'week'], [30, 'month']].map(([n, b]) => `<button type="button" class="btn btn-xs" data-qlen="${n}" data-qb="${b}">${n === 1 ? '1 day' : n === 7 ? '1 week' : '1 month'}</button>`).join('')}${[1, 2, 3, 5].map(n => `<button type="button" class="btn btn-xs ghost" data-qfree="${n}">+${n} free</button>`).join('')}</div></div></div></section>
      <section><h4>${icon('shield')}Deposit &amp; extras</h4><div class="qt-g4">
        ${fld('Security deposit (AED, refundable)', inp('deposit', f.deposit, 'type="number" step="0.01" min="0"'))}
        ${fld('Deposit waiver (AED + VAT)', inp('waiver', f.waiver, 'type="number" step="0.01" min="0" placeholder="0 = not offered"'))}
        ${fld('Mileage', inp('km_limit', f.km_limit, 'placeholder="e.g. 250 km per day"'))}
        ${fld('Valid until', inp('valid_until', f.valid_until, 'type="date"'))}</div>
        <div class="qt-ex" id="qtEx"></div>
        <div class="qt-quick">${['CDW (full insurance)', 'Delivery', 'Collection', 'Additional driver', 'Child seat'].map(l => `<button type="button" class="btn btn-xs ghost" data-qex="${esc(l)}">+ ${esc(l)}</button>`).join('')}</div></section>
      <section><h4>${icon('note')}Notes <small class="muted">printed on the quotation</small></h4><textarea class="input" name="notes" rows="2" placeholder="Optional">${esc(f.notes || '')}</textarea></section>
      <div class="qt-sum" id="qtSum"></div>
    </div>`,
    foot: `<button class="btn" data-close>Cancel</button><span class="spacer"></span><button class="btn" id="qtSave">Save</button><button class="btn btn-primary" id="qtSavePdf">${icon('pdf')}Save &amp; PDF</button>`,
    onOpen: m => {
      const nm = n => m.querySelector(`[name="${n}"]`);
      const read = () => { ['customer_name', 'customer_mobile', 'customer_email', 'vehicle', 'rate_basis', 'km_limit', 'valid_until', 'notes'].forEach(k => { f[k] = nm(k).value; });
        f.customer_type = (m.querySelector('[name="customer_type"]:checked') || {}).value || 'both';
        ['rate', 'deposit', 'waiver'].forEach(k => { f[k] = nm(k).value === '' ? '' : Number(nm(k).value); });
        f.days = Math.max(1, Math.floor(Number(nm('days').value) || 1)); f.free_days = Math.max(0, Math.min(90, Math.floor(Number(nm('free_days').value) || 0))); };
      const paintEx = () => { $('#qtEx', m).innerHTML = PCRAed.mark(f.extras.map((x, i) => `<div class="qt-exr"><input class="input input-sm" data-xl="${i}" value="${esc(x.label)}" placeholder="Description"><input class="input input-sm mono" type="number" step="0.01" data-xa="${i}" value="${x.amount || ''}" placeholder="AED"><label class="ra-chk"><input type="checkbox" data-xv="${i}" ${x.vat !== false ? 'checked' : ''}>VAT</label><button type="button" class="icon-btn sm ghost" data-xr="${i}" title="Remove">${icon('x')}</button></div>`).join('')); };
      const sum = () => { read(); const c = calc(f);
        $('#qtSum', m).innerHTML = PCRAed.mark(`<div class="qt-sumg"><div><small>Rent · ${f.days} day${f.days === 1 ? '' : 's'}${f.rate_basis !== 'day' && f.rate ? ` (${PCRAed.amt(money(c.perDay))}/day)` : ''}</small><b>AED ${money(c.rent)}</b></div>
          ${f.free_days ? `<div class="free"><small>Free days</small><b>+ ${f.free_days} · ${PCRAed.amt('0')}</b></div>` : ''}${c.exAmt ? `<div><small>Extras</small><b>AED ${money(c.exAmt)}</b></div>` : ''}
          <div><small>VAT 5%</small><b>AED ${money(c.vat)}</b></div><div class="tot"><small>Total</small><b>${PCRAed.amt(money(c.total))}</b></div>
          ${Number(f.deposit) ? `<div><small>Deposit (refundable)</small><b>AED ${money(f.deposit)}</b></div>` : ''}${Number(f.waiver) ? `<div><small>or deposit waiver</small><b>AED ${money(f.waiver)}</b></div>` : ''}</div>
          ${f.free_days ? `<small class="muted">${f.days} paid + ${f.free_days} free = ${f.days + f.free_days} days in all</small>` : ''}`); };
      m.addEventListener('input', e => { const t = e.target;
        if (t.dataset.xl != null) f.extras[+t.dataset.xl].label = t.value; if (t.dataset.xa != null) f.extras[+t.dataset.xa].amount = Number(t.value || 0); sum(); });
      m.addEventListener('change', e => { const t = e.target; if (t.dataset.xv != null) f.extras[+t.dataset.xv].vat = t.checked; sum(); });
      m.addEventListener('click', async e => { const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.qlen) { nm('days').value = b.dataset.qlen; nm('rate_basis').value = b.dataset.qb; sum(); }
        if (b.dataset.qfree) { nm('free_days').value = Number(b.dataset.qfree); sum(); }
        if (b.dataset.qex) { read(); f.extras.push({ label: b.dataset.qex, amount: 0, vat: true }); paintEx(); sum(); const a = $$('[data-xa]', m).pop(); if (a) a.focus(); }
        if (b.dataset.xr != null) { read(); f.extras.splice(+b.dataset.xr, 1); paintEx(); sum(); }
        if (b.id === 'qtSave' || b.id === 'qtSavePdf') {
          read();
          if (!String(f.customer_name).trim()) { nm('customer_name').focus(); return Toast.err('Enter the customer name.'); }
          if (!String(f.vehicle).trim()) { nm('vehicle').focus(); return Toast.err('Enter the vehicle (name and model).'); }
          if (!(Number(f.rate) > 0)) { nm('rate').focus(); return Toast.err('Enter the rate.'); }
          $$('#qtSave,#qtSavePdf', m).forEach(x => { x.disabled = true; });
          try {
            const data = { customer_name: f.customer_name.trim(), customer_mobile: f.customer_mobile.trim(), customer_email: f.customer_email.trim(), customer_type: f.customer_type, vehicle: f.vehicle.trim(),
              rate_basis: f.rate_basis, rate: Number(f.rate), days: f.days, free_days: f.free_days, deposit: Number(f.deposit || 0), waiver: Number(f.waiver || 0), km_limit: f.km_limit.trim(),
              extras: f.extras.filter(x => String(x.label || '').trim() && Number(x.amount)), notes: f.notes.trim(), valid_until: f.valid_until || null };
            const saved = await API.call('ra_quote_save', { p_id: q ? q.id : null, p_data: data });
            Toast.ok(`${saved.quote_no} saved`, `AED ${money(saved.total)}`); Modal.close(); await load();
            if (b.id === 'qtSavePdf') showPdf(saved);
          } catch (err) { $$('#qtSave,#qtSavePdf', m).forEach(x => { x.disabled = false; }); Toast.err(err.message); }
        } });
      paintEx(); sum();
      // the first field gets the focus once — never taken away from a field the user is already typing in
      if (q) setTimeout(() => { const ae = document.activeElement; if (!ae || ae === document.body || !m.contains(ae) || ae === nm('customer_name')) nm('rate').focus(); }, 80);
    } });
}

async function showPdf(q) {
  if (!q) return;
  Modal.open({ title: `Quotation ${esc(q.quote_no)}`, sub: `${esc(q.customer_name)} · ${esc(q.vehicle)} · AED ${money(q.total)}`, size: 'wide qt-pdfm',
    body: '<div class="qt-pdf" id="qtPdf"><div class="qt-pdf-sk"><span class="sk"></span></div></div>',
    foot: `<button class="btn" data-close>Close</button><span class="spacer"></span><button class="btn btn-primary" id="qtDl" disabled>${icon('download')}Download PDF</button>` });
  try {
    const { J, D, logo } = await docs();
    const doc = D.quotationPdf(J, q, { logo });
    const blob = doc.output('blob'), url = URL.createObjectURL(blob), name = `${q.quote_no} ${q.customer_name}.pdf`.replace(/[\\/:*?"<>|]+/g, ' ');
    const box = $('#qtPdf'); if (!box) return;
    box.innerHTML = PCRAed.mark(`<iframe title="Quotation ${esc(q.quote_no)}" src="${url}#toolbar=0&view=FitH"></iframe>`);
    const dl = $('#qtDl'); dl.disabled = false;
    dl.onclick = () => { const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); };
  } catch (e) { const box = $('#qtPdf'); if (box) box.innerHTML = PCRAed.mark(`<div class="qt-err">Could not make the PDF: ${esc(e.message)}</div>`); }
}

window.PCRQuote = { render, calc };
})();
