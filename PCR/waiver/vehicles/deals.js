/* =====================================================================
   PRS · Vehicles Center · purchase invoices and money received (v134, SQL_097)
   One form for both, used in the side panels: "Add to the fleet" (RTA report), "Why is it missing?", "Change status" and on
   the vehicle (Purchase & sale). Everything is optional: with the switches off the panels do exactly what they did before.
   The vehicle step, the invoice and the entry in Collection Center are saved together, or nothing is saved.
   ===================================================================== */
(function (global) {
'use strict';
const { U, API, $, $$, icon, Toast, Files } = global.PCR;
const { App, State, V, Drawer, R, can, Side } = global.VC;
const esc = U.esc, money = n => U.money(n), r2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
const num = v => { const n = parseFloat(String(v == null ? '' : v).replace(/[,\s]/g, '')); return isFinite(n) ? n : 0; };
const msg = e => /vc_deal|vc_rta_\w+_deal|vc_status_deal|vc_party|schema cache/i.test(e.message) ? 'Run migrations/SQL_097.sql in Supabase first.' : String(e.message || e).replace(/^.*?CONFIRM: /, '');
const COLS = { purchase: [['other_exp', 'OTHER'], ['misc_exp', 'Misc Exp.'], ['heyaza', 'Heyaza'], ['new_reg', 'New Reg.'], ['director', 'Director'], ['drawing', 'Drawing']], sale: [['sold_cars', 'Sold Cars'], ['ins_exc', 'Ins. Exc.'], ['damage', 'Damage'], ['others', 'Others']] };
const SOURCE = { buyer: ['Buyer', 'user'], insurance: ['Insurance company', 'shield'], other: ['Other', 'note'] };
const T = {
  purchase: { tab: 'Purchase invoice', tone: 'green', ico: 'receipt', who: 'Dealer', whoL: 'Company / dealer name', doc: 'Invoice number', book: 'Expenses', sw: 'Record it in Expenses', swS: 'Makes the entry in Collection Center → Expenses. Off: only the invoice is kept with the vehicle.', paid: 'How was it paid?', day: 'Paid on' },
  sale: { tab: 'Money received', tone: 'green', ico: 'cash', who: 'Received from', whoL: 'Name or company', doc: 'Receipt / contract no.', book: 'Received', sw: 'Record it in Received', swS: 'Makes the entry in Collection Center → Received. Off: only the details are kept with the vehicle.', paid: 'How was it received?', day: 'Received on' }
};

const D = global.VCDeals = {
  setup: null, msg,
  may(a) { return can('vc.deals', a || 'add'); },
  async load(force) { if (!this.setup || force) this.setup = await API.call('vc_deal_setup'); return this.setup; },
  confirm(m, e, yes) { return global.VCMaint.ask(m, msg(e), yes || 'Yes, add another one'); },

  /** the switch that opens the section */
  toggle(kind, id) {
    return `<label class="dl-sw" id="${id}"><span class="dl-ic">${icon(T[kind].ico)}</span><span class="grow"><b>${kind === 'purchase' ? 'Add the purchase invoice' : 'Money was received for it'}</b><small>${kind === 'purchase' ? 'Dealer, amount and payment, with the invoice file if you have it.' : 'From the buyer or the insurance company: who, how much and how.'}</small></span><span class="switch"><input type="checkbox" data-dl-on><i></i></span></label>`;
  },

  /**
   * the form inside box. o: { kind, cars: [{ key, plate (html), name }], deal (when correcting), reason }
   * returns { payload(), nets(), upload(deal), reason(k), focus() }
   */
  form(box, o) {
    const k = o.kind, t = T[k], S = this.setup, d = o.deal || null, pt = (d && d.party) || {}, many = o.cars.length > 1;
    const methods = k === 'purchase' ? S.expense_methods : S.received_methods, mayBook = k === 'purchase' ? S.can_expense : S.can_received;
    const saved = S.parties.filter(p => k === 'purchase' ? p.dealer : p.buyer).concat(S.parties.filter(p => k === 'purchase' ? !p.dealer : !p.buyer));
    let vatMode = d && +d.vat ? 'plus' : 'none', vatHand = !!d,      // 'incl': the typed amounts contain the VAT
       method = d ? d.method : null, source = d ? d.source : null, touched = !!d, files = [], dayHand = !!d;
    const f = (key, l, v, more = '', cls = '') => `<label class="field ${cls}"><span>${l}</span><input class="input" data-d="${key}" value="${esc(v == null ? '' : v)}" autocomplete="off" ${more}></label>`;
    const seg = (name, list, cur) => `<div class="dl-seg" data-seg="${name}">${list.map(([v, l, ic]) => `<button type="button" data-v="${esc(v)}" class="${v === cur ? 'on' : ''}">${ic ? icon(ic) : ''}${esc(l)}</button>`).join('')}</div>`;
    box.innerHTML = PCRAed.mark(`
      <div class="panel"><h4>${icon(k === 'purchase' ? 'building' : 'user')}${t.who}<span class="spacer"></span><button type="button" class="btn btn-xs" data-dl-pick ${saved.length ? '' : 'hidden'}>${icon('search')}Saved ${k === 'purchase' ? 'dealers' : 'names'} <i class="dl-n">${saved.length}</i></button></h4>
        <div class="dl-list" data-dl-list hidden></div>
        ${k === 'sale' ? seg('source', Object.entries(SOURCE).map(([v, [l, ic]]) => [v, l, ic]), source) : ''}
        <div class="wo-g2 ${k === 'sale' ? 'mt-sm' : ''}"><div class="dl-who">${f('name', t.whoL + ' *', pt.name, 'maxlength="160"')}<div class="dl-sug" data-dl-sug hidden></div></div>${f('person', 'Contact person', pt.person, 'maxlength="120"')}</div>
        <div class="wo-g3 mt-sm">${f('trn', 'TRN', pt.trn, 'inputmode="numeric" maxlength="22" placeholder="15 digits"')}${f('phone', k === 'purchase' ? 'Phone' : 'Mobile', pt.phone, 'inputmode="tel" maxlength="60"')}${f('email', 'E-mail', pt.email, 'type="email" maxlength="160"')}</div>
        <div class="mt-sm">${f('address', 'Address', pt.address, 'maxlength="300"')}</div>
        <label class="check mt-sm"><input type="checkbox" data-d="keep" checked><span></span>Save ${k === 'purchase' ? 'this dealer' : 'this name'} for next time</label></div>
      <div class="panel"><h4>${icon(k === 'purchase' ? 'receipt' : 'cash')}${k === 'purchase' ? 'Invoice' : 'Amount'}</h4>
        <div class="wo-g2">${f('doc_no', t.doc + (k === 'purchase' ? ' *' : ''), d && d.doc_no, 'maxlength="80"')}${f('doc_date', (k === 'purchase' ? 'Invoice date' : 'Date') + ' *', d ? d.doc_date : k === 'purchase' ? '' : U.todayISO(), `type="date" max="${U.todayISO()}"`)}</div>
        ${many ? `<div class="dl-cars mt-sm"><div class="dl-ch"><span>One ${k === 'purchase' ? 'invoice' : 'payment'} for these ${o.cars.length} vehicles. Enter the amount of each<em data-dl-al></em>.</span><button type="button" class="btn btn-xs" data-dl-same>Same for all</button></div>${o.cars.map(c => `<div class="dl-car">${c.plate}<span class="grow">${c.name}</span><input class="input" inputmode="decimal" data-net="${esc(c.key)}" aria-label="Amount" placeholder="0.00" value="${c.net ? c.net : ''}"></div>`).join('')}</div>` : ''}
        <div class="${many ? 'wo-g2' : 'wo-g3'} mt-sm">${many ? '' : `<label class="field"><span data-dl-al>Amount (${PCRAed.SYM}) *</span><input class="input" inputmode="decimal" data-net="${esc(o.cars[0].key)}" placeholder="0.00" value="${o.cars[0].net || ''}"></label>`}
          <label class="field"><span>VAT (${PCRAed.SYM})</span><input class="input" inputmode="decimal" data-d="vat" placeholder="0.00" value="${d && +d.vat ? d.vat : ''}"></label><div class="field"><span>Total</span><output class="dl-tot" data-dl-tot>0.00</output></div></div>
        <div class="dl-row mt-sm">${seg('vat', [['none', 'No VAT'], ['plus', 'Add 5% VAT'], ['incl', 'VAT is included']], vatMode)}</div></div>
      <div class="panel"><h4>${icon('wallet')}Payment</h4>
        <div class="field"><span>${t.paid}</span>${seg('method', methods.map(m => [m, m]).concat(method && !methods.includes(method) ? [[method, method]] : []), method)}</div>
        <div class="wo-g2 mt-sm">${f('paid_on', t.day, d && d.paid_on, `type="date" max="${U.todayISO()}"`)}${f('reference', 'Payment reference', d && d.reference, 'maxlength="120" placeholder="Transfer or cheque number…"')}</div>
        <label class="field mt-sm"><span>Note (optional)</span><textarea class="input" data-d="note" rows="2" maxlength="1000">${esc(d ? d.note : '')}</textarea></label></div>
      <div class="panel"><h4>${icon('pdf')}${k === 'purchase' ? 'Invoice file' : 'Receipt or contract file'} <small class="muted">optional</small></h4>
        <label class="dl-drop" data-dl-drop>${icon('upload')}<span><b>Choose or drop files</b><small>PDF or photo, up to 8 MB each</small></span><input type="file" accept="application/pdf,image/*" multiple hidden></label><div class="dl-files" data-dl-files></div></div>
      <div class="panel dl-book"><label class="dl-sw"><span class="dl-ic">${icon('cash')}</span><span class="grow"><b>${t.sw}</b><small>${mayBook || (d && d.cc_id) ? t.swS : `You do not have permission to add entries in ${t.book}.`}</small></span><span class="switch"><input type="checkbox" data-dl-book ${d && d.entry ? 'checked' : ''} ${mayBook || (d && d.cc_id) ? '' : 'disabled'}><i></i></span></label>
        <div data-dl-bk hidden><div class="wo-g2 mt-sm"><label class="field"><span>Column in ${t.book}</span><select class="input" data-d="col">${COLS[k].map(([v, l]) => `<option value="${v}" ${d && d.cc_col === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>${k === 'purchase' ? f('by', 'Spent by', d && d.entry ? d.cc_by : S.me, 'maxlength="100"') : ''}</div><p class="dl-line" data-dl-line></p></div></div>`);
    const g = key => $(`[data-d="${key}"]`, box), val = key => g(key).value.trim(), typed = () => $$('[data-net]', box).map(i => ({ key: i.dataset.net, net: r2(num(i.value)) })), total = L => r2(L.reduce((a, x) => a + x.net, 0));
    const nets = () => typed().map(x => ({ key: x.key, net: vatMode === 'incl' ? r2(x.net / 1.05) : x.net })), sum = () => total(nets());
    const mark = () => { Side.dirty = true; };
    const calc = () => {
      if (vatMode === 'none') g('vat').value = '';
      if (vatMode === 'plus' && !vatHand) g('vat').value = sum() ? r2(sum() * 0.05).toFixed(2) : '';
      if (vatMode === 'incl') g('vat').value = sum() ? r2(total(typed()) - sum()).toFixed(2) : '';
      g('vat').readOnly = vatMode === 'incl'; PCRAed.put($('[data-dl-al]', box), many ? { none: '', plus: ' without VAT', incl: ' with VAT' }[vatMode] : { none: 'Amount (AED) *', plus: 'Amount without VAT (AED) *', incl: 'Amount with VAT (AED) *' }[vatMode]);
      const tot = r2(sum() + num(g('vat').value)); PCRAed.put($('[data-dl-tot]', box), 'AED ' + money(tot)); line();
    };
    const line = () => { const on = $('[data-dl-book]', box).checked; $('[data-dl-bk]', box).hidden = !on; if (!on) return;
      const col = (COLS[k].find(c => c[0] === g('col').value) || [])[1], v = num(g('vat').value), dt = val('paid_on') || val('doc_date');
      $('[data-dl-line]', box).innerHTML = PCRAed.mark(method ? `${icon('check')}<span>${t.book} · ${dt ? U.fmtDate(dt) : 'date missing'} · <b>${esc(val('name') || '…')}</b> · ${esc(col)} AED ${money(sum())}${v ? ` + VAT AED ${money(v)}` : ''} · ${esc(method)}</span>` : `${icon('alert')}<span>Choose ${k === 'purchase' ? 'how it was paid' : 'how the money was received'} above.</span>`); };
    const press = (name, v) => $$(`[data-seg="${name}"] button`, box).forEach(b => b.classList.toggle('on', b.dataset.v === v));
    const take = p => { [['name', p.name], ['person', p.person], ['trn', p.trn], ['phone', p.phone], ['email', p.email], ['address', p.address]].forEach(([key, v]) => { g(key).value = v || ''; }); $('[data-dl-list]', box).hidden = true; $('[data-dl-sug]', box).hidden = true; mark(); line(); };
    const row = p => `<button type="button" data-party="${p.id}"><b>${esc(p.name)}</b><small>${esc([p.person, p.phone, p.trn ? 'TRN ' + p.trn : ''].filter(Boolean).join(' · ') || 'no more details')}</small></button>`;
    const list = q => { const w = String(q || '').toLowerCase(), L = saved.filter(p => !w || [p.name, p.person, p.trn, p.phone].join(' ').toLowerCase().includes(w));
      return L.slice(0, 40).map(p => `<div class="dl-p">${row(p)}${D.may('edit') ? `<button type="button" class="icon-btn ghost" data-forget="${p.id}" title="Remove from the list" aria-label="Remove ${esc(p.name)} from the list">${icon('x')}</button>` : ''}</div>`).join('') || '<p class="small muted">Nobody found.</p>'; };
    const drawFiles = () => { const old = (d && d.files) || [];
      $('[data-dl-files]', box).innerHTML = PCRAed.mark(old.map(x => `<div class="dl-f">${icon(x.mime === 'application/pdf' ? 'pdf' : 'eye')}<button type="button" class="dl-fn" data-fopen="${x.id}">${esc(x.name)}</button><button type="button" class="icon-btn ghost" data-fdel="${x.id}" title="Remove" aria-label="Remove">${icon('x')}</button></div>`).join('') + files.map((x, i) => `<div class="dl-f">${icon(/pdf$/i.test(x.type || x.name) ? 'pdf' : 'eye')}<span class="dl-fn">${esc(x.name)}</span><small class="muted">${x.size > 900000 ? (x.size / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(x.size / 1024)) + ' KB'}</small><button type="button" class="icon-btn ghost" data-fx="${i}" title="Remove" aria-label="Remove">${icon('x')}</button></div>`).join('')); };
    const addFiles = L => { for (const x of L) { if (!(/^image\//.test(x.type) || /pdf$/i.test(x.type || x.name))) Toast.warn('Only PDF or photos', x.name); else if (x.size > 8 * 1048576) Toast.warn('Larger than 8 MB', x.name); else if (files.length < 10) files.push(x); } mark(); drawFiles(); };
    box.onclick = async e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.v !== undefined) { const s = b.parentNode.dataset.seg, v = b.dataset.v; mark();
        if (s === 'method') { method = method === v ? null : v; press(s, method); if (method && !val('paid_on') && val('doc_date')) g('paid_on').value = val('doc_date'); line(); }
        if (s === 'source') { source = v; touched = true; press(s, v); }
        if (s === 'vat') { vatHand = false; vatMode = v; press(s, v); calc(); }
        return; }
      if (b.dataset.dlPick !== undefined) { const l = $('[data-dl-list]', box); l.hidden = !l.hidden; if (!l.hidden) { l.innerHTML = PCRAed.mark(`${saved.length > 6 ? '<input class="input" type="search" data-dl-q placeholder="Name, phone or TRN" aria-label="Find">' : ''}<div data-dl-in>${list('')}</div>`); const q = $('[data-dl-q]', l); if (q) { q.focus(); q.oninput = () => { $('[data-dl-in]', l).innerHTML = PCRAed.mark(list(q.value)); }; } } return; }
      if (b.dataset.party) return take(S.parties.find(p => p.id === +b.dataset.party));
      if (b.dataset.forget) { try { await API.call('vc_party_forget', { p_id: +b.dataset.forget }); const i = saved.findIndex(p => p.id === +b.dataset.forget); saved.splice(i, 1); S.parties = S.parties.filter(p => p.id !== +b.dataset.forget); b.parentNode.remove(); $('.dl-n', box).textContent = saved.length; } catch (x) { Toast.err('Not removed', msg(x)); } return; }
      if (b.dataset.dlSame !== undefined) { const L = $$('[data-net]', box), v = (L.find(i => num(i.value)) || {}).value; if (!v) return Toast.warn('Enter the amount of the first vehicle'); L.forEach(i => { i.value = v; }); mark(); calc(); return; }
      if (b.dataset.fx) { files.splice(+b.dataset.fx, 1); return drawFiles(); }
      if (b.dataset.fopen) return D.openFile(+b.dataset.fopen);
      if (b.dataset.fdel) { if (!(await global.VCMaint.ask($('#vcSide'), 'Remove this file?', 'Remove'))) return; try { const r = await API.call('vc_deal_file_remove', { p_file: +b.dataset.fdel }); d.files = r.files; drawFiles(); } catch (x) { Toast.err('Not removed', msg(x)); } }
    };
    box.oninput = e => { const i = e.target;
      if (i.dataset.net !== undefined || i.dataset.d === 'vat') { if (i.dataset.d === 'vat') { vatHand = true; vatMode = 'plus'; press('vat', vatMode); } else if (vatMode === 'plus') vatHand = false; calc(); }
      else if (i.dataset.d === 'name') { const q = i.value.trim().toLowerCase(), s = $('[data-dl-sug]', box), L = q ? saved.filter(p => p.name.toLowerCase().includes(q) && p.name.toLowerCase() !== q).slice(0, 5) : []; s.hidden = !L.length; s.innerHTML = PCRAed.mark(L.map(row).join('')); line(); }
      else line(); };
    box.onchange = e => { const i = e.target; if (i.type === 'file') { addFiles([...i.files]); i.value = ''; return; } if (i.dataset.d === 'paid_on') dayHand = true; if (i.dataset.d === 'doc_date' && method && !dayHand) g('paid_on').value = i.value; if (i.dataset.net !== undefined && num(i.value)) i.value = r2(num(i.value)).toFixed(2); line(); };
    g('name').addEventListener('blur', () => setTimeout(() => { const s = $('[data-dl-sug]', box); if (s) s.hidden = true; }, 180));
    const dz = $('[data-dl-drop]', box); ['dragover', 'dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.toggle('over', ev === 'dragover'); if (ev === 'drop') addFiles([...e.dataTransfer.files]); }));
    drawFiles(); calc();
    const api = {
      nets,
      reason(rs) { if (touched || k !== 'sale') return; source = ['total_loss', 'stolen'].includes(rs) ? 'insurance' : 'buyer'; press('source', source); },
      /** the first thing that is missing, shown at its field; '' when complete */
      check() {
        const bad = (el, m) => { $$('.dl-bad', box).forEach(x => x.classList.remove('dl-bad')); if (el) { el.classList.add('dl-bad'); el.scrollIntoView({ block: 'center' }); if (el.focus) el.focus({ preventScroll: true }); } return m; };
        if (!val('name')) return bad(g('name'), k === 'purchase' ? 'Enter the dealer or company' : 'Enter from whom the money was received');
        const trn = val('trn').replace(/[\s-]/g, ''); if (trn && !/^\d{15}$/.test(trn)) return bad(g('trn'), 'The TRN has 15 digits');
        if (k === 'purchase' && !val('doc_no')) return bad(g('doc_no'), 'Enter the invoice number');
        if (!val('doc_date')) return bad(g('doc_date'), k === 'purchase' ? 'Enter the invoice date' : 'Enter the date');
        const z = $$('[data-net]', box).find(i => num(i.value) <= 0); if (z) return bad(z, many ? 'Enter the amount of every vehicle' : 'Enter the amount');
        if ($('[data-dl-book]', box).checked && !method) return bad($('[data-seg="method"]', box), k === 'purchase' ? 'Choose how it was paid' : 'Choose how the money was received');
        return bad(null, '');
      },
      payload() { return { party: { name: val('name'), person: val('person'), trn: val('trn'), phone: val('phone'), email: val('email'), address: val('address') }, keep_party: g('keep').checked, source: k === 'sale' ? source || 'buyer' : '', doc_no: val('doc_no'), doc_date: val('doc_date'), vat: r2(num(g('vat').value)), method, paid_on: val('paid_on') || null, reference: val('reference'), note: val('note'),
        entry: { on: $('[data-dl-book]', box).checked, col: g('col').value, by: k === 'purchase' ? val('by') : '' } }; },
      /** after saving: the chosen files. A file that fails never undoes the saved entry */
      async upload(deal) {
        const fail = [];
        for (const x of files) { try { const a = new Uint8Array(await x.arrayBuffer()); let s = ''; for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode.apply(null, a.subarray(i, i + 32768)); await API.call('vc_deal_file_add', { p_deal: deal.id, p_name: x.name, p_mime: /pdf$/i.test(x.type || x.name) ? 'application/pdf' : x.type, p_b64: btoa(s) }); } catch (e) { fail.push(`${x.name}: ${msg(e)}`); } }
        if (files.length && Files) Files.sweep({ force: true });
        if (fail.length) Toast.err('Saved, but a file was not attached', fail.join(' · ') + ' Add it on the vehicle, under Purchase & sale.');
      }
    };
    return api;
  },

  /** after a save: the lists and the dealers are up to date */
  async done(r, form) { this.setup = null; await form.upload(r.deal); (r.vehicles || []).forEach(v => App.vehicleChanged(v)); },
  text(r) { const d = r.deal; return `${T[d.kind].tab} · AED ${money(d.total)}${d.entry ? ` · entered in ${T[d.kind].book}` : ''}`; },
  async openFile(id) { try { const f = await API.call('vc_deal_file_get', { p_file: id }), u = URL.createObjectURL(new Blob([await Files.bytes(f, 'b64')], { type: f.mime })); window.open(u, '_blank'); setTimeout(() => URL.revokeObjectURL(u), 60000); } catch (e) { Toast.err('The file did not open', msg(e)); } },

  /**
   * a switch in an open side panel: on = the second tab appears and opens. o: { kind, cars(), at (selector of the switch) }
   * returns { on(), form, check(), reason(k), show(bool) }
   */
  attach(m, o) {
    const sw = $(o.at, m), inp = $('[data-dl-on]', sw), pane = $('[data-pane="deal"]', m), tabs = $('.dr-tabs', m), btn = $('[data-side="deal"]', tabs);
    let form = null, rs = null; tabs.hidden = true;
    const x = {
      on: () => inp.checked && !sw.hidden, get form() { return form; },
      set(on) { inp.checked = on; tabs.hidden = !on; btn.hidden = !on; if (!on) Side.tab('main'); },
      reason(k) { rs = k; if (form) form.reason(k); }, show(on) { sw.hidden = !on; if (!on && inp.checked) this.set(false); },
      check() { if (!this.on()) return ''; const t = form.check(); if (t) { Side.tab('deal'); form.check(); Toast.warn(t); } return t; }
    };
    inp.onchange = async () => {
      if (!inp.checked) return x.set(false);
      if (!form) { inp.disabled = true; try { await D.load(); form = D.form(pane, { kind: o.kind, cars: o.cars() }); if (rs) form.reason(rs); } catch (e) { inp.checked = false; Toast.err('Cannot be opened', msg(e)); return; } finally { inp.disabled = false; } }
      x.set(true); Side.tab('deal');
    };
    return x;
  },

  /* ---------- on the vehicle: Purchase & sale ---------- */
  cars(v) { return [{ key: String(v.id), plate: R.plate(v), name: esc(V.title(v)) }]; },
  async list(id, box) {
    if (!box) return; const v = State.byId.get(id);
    try { const L = await API.call('vc_deals', { p_vehicle: id }); if (!box.isConnected) return;
      const sec = (k, title, empty) => { const X = L.filter(d => d.kind === k); return `<div class="panel"><h4>${icon(T[k].ico)}${title}<span class="spacer"></span>${D.may('add') ? `<button class="btn btn-xs ${X.length ? '' : 'btn-primary'}" data-dl-new="${k}">${icon('plus')}Add</button>` : ''}</h4>${X.map(d => D.card(d, id)).join('') || `<p class="small muted">${empty}</p>`}</div>`; };
      box.innerHTML = PCRAed.mark(sec('purchase', 'Purchase invoices', 'No purchase invoice yet.') + sec('sale', 'Money received', 'No money received for this vehicle yet: from a buyer when it is sold, or from the insurance company.'));
      box.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.dlNew) return D.edit(v, b.dataset.dlNew); if (b.dataset.dlEdit) return D.edit(v, null, L.find(d => d.id === +b.dataset.dlEdit)); if (b.dataset.dlDel) return D.remove(v, L.find(d => d.id === +b.dataset.dlDel)); if (b.dataset.fopen) return D.openFile(+b.dataset.fopen); };
    } catch (e) { if (box.isConnected) box.innerHTML = PCRAed.mark(`<div class="notice amber">${icon('alert')}<span>${esc(msg(e))}</span></div>`); }
  },
  card(d, id) {
    const p = d.party, me = d.vehicles.find(x => x.id === id) || {}, o = d.vehicles.length > 1, kv = (l, x) => x ? `<dt>${l}</dt><dd>${x}</dd>` : '';
    return `<div class="dl-card"><div class="dl-top"><div class="grow"><b>${esc(p.name)}</b><small>${esc([d.doc_no, U.fmtDate(d.doc_date), d.kind === 'sale' ? SOURCE[d.source || 'other'][0] : ''].filter(Boolean).join(' · '))}</small></div><div class="dl-amt"><b>${PCRAed.amt(money(o ? me.total : d.total))}</b><small>${+d.vat ? 'with VAT' : 'no VAT'}${o ? ` · of AED ${money(d.total)} for ${d.vehicles.length} vehicles` : ''}</small></div></div>
      <dl class="kv">${kv('Contact', esc([p.person, p.phone, p.email].filter(Boolean).join(' · ')))}${kv('TRN', p.trn ? `<span class="mono">${esc(p.trn)}</span>` : '')}${kv('Address', esc(p.address))}${kv('Payment', d.method ? esc([d.method, U.fmtDate(d.paid_on), d.reference].filter(Boolean).join(' · ')) : '<span class="muted">not entered</span>')}${kv('Note', esc(d.note))}
        ${kv(T[d.kind].book, d.entry ? `<span class="chip sm t-green">${icon('check')}Entered</span> ${U.fmtDate(d.entry.date)}${+d.entry.total !== +d.total ? ` <span class="chip sm t-amber">${PCRAed.amt(money(d.entry.total))} there</span>` : ''}` : d.cc_id ? '<span class="chip sm t-amber">The entry was deleted there</span>' : '<span class="muted">no entry</span>')}</dl>
      <div class="dl-act">${d.files.map(f => `<button class="btn btn-xs" data-fopen="${f.id}">${icon(f.mime === 'application/pdf' ? 'pdf' : 'eye')}${esc(f.name)}</button>`).join('')}<span class="spacer"></span>${D.may('edit') ? `<button class="btn btn-xs" data-dl-edit="${d.id}">${icon('edit')}Edit</button>` : ''}${D.may('delete') ? `<button class="btn btn-xs btn-ghost" data-dl-del="${d.id}">${icon('trash')}Remove</button>` : ''}</div>
      <small class="muted">by ${esc(d.created_by || '')} ${U.fmtTS(d.created_at)}${d.updated_at !== d.created_at && d.updated_by ? ` · changed by ${esc(d.updated_by)} ${U.fmtTS(d.updated_at)}` : ''}</small></div>`;
  },
  async edit(v, kind, deal) {
    const k = deal ? deal.kind : kind, t = T[k];
    try { await this.load(); } catch (e) { return Toast.err('Cannot be opened', msg(e)); }
    const cars = deal ? deal.vehicles.map(x => ({ key: String(x.id), plate: `<span class="plate"><i></i>${esc(x.plate)}</span>`, name: esc(x.name), net: x.net })) : this.cars(v); let form;
    Side.open({ ico: t.ico, tone: t.tone, title: deal ? `Edit · ${t.tab.toLowerCase()}` : t.tab, sub: `${R.plate(v)}<span>${esc(V.title(v))}</span>`, wide: cars.length > 1, body: '<div class="dl-pane dl-form"></div>',
      foot: `<span class="spacer"></span><button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="dlSave">${icon('check')}Save</button>`,
      onOpen: m => {
        form = this.form($('.dl-form', m), { kind: k, cars, deal }); if (!deal) form.reason(v.off_reason || v.status);
        $('#dlSave', m).onclick = async () => {
          const bad = form.check(); if (bad) return Toast.warn(bad);
          const b = $('#dlSave', m); b.disabled = true;
          const go = more => API.call('vc_deal_save', { p_id: deal ? deal.id : null, p_data: Object.assign({ kind: k, reason: deal ? deal.reason : v.off_reason || '', vehicles: form.nets().map(x => ({ id: +x.key, net: x.net })) }, form.payload(), more) });
          try { let r; try { r = await go(); } catch (e) { if (!/CONFIRM:/.test(e.message)) throw e; if (!(await this.confirm(m, e))) { b.disabled = false; return; } r = await go({ ack: true }); }
            Side.dirty = false; await this.done(r, form); Side.close(); if (Drawer.id) Drawer.loadEvents(); Toast.ok('Saved', this.text(r)); }
          catch (e) { b.disabled = false; Toast.err('Not saved', msg(e)); }
        };
      } });
  },
  remove(v, d) {
    const t = T[d.kind];
    Side.open({ ico: 'trash', tone: 'rose', title: `Remove · ${t.tab.toLowerCase()}`, sub: `${R.plate(v)}<span>${esc(d.party.name)} · ${PCRAed.amt(money(d.total))}</span>`,
      body: `${d.vehicles.length > 1 ? `<div class="notice amber">${icon('alert')}<span>It belongs to <b>${d.vehicles.length} vehicles</b> and is removed from all of them.</span></div>` : ''}<div class="panel"><h4>${icon('note')}Why?</h4><label class="field"><span>Reason *</span><input class="input" id="dlWhy" maxlength="300" placeholder="Entered twice, wrong vehicle…"></label></div>
        ${d.entry ? `<div class="panel"><label class="dl-sw"><span class="dl-ic">${icon('cash')}</span><span class="grow"><b>Delete the entry in ${t.book} too</b><small>${U.fmtDate(d.entry.date)} · ${PCRAed.amt(money(d.entry.total))}. Off: the entry stays in Collection Center.</small></span><span class="switch"><input type="checkbox" id="dlEntry"><i></i></span></label></div>` : ''}`,
      foot: `<span class="spacer"></span><button class="btn" data-close>Cancel</button><button class="btn btn-danger" id="dlGo">${icon('trash')}Remove</button>`,
      onOpen: m => { $('#dlGo', m).onclick = async () => { const why = $('#dlWhy', m).value.trim(), c = $('#dlEntry', m); if (!why) return Toast.warn('Enter the reason'); const b = $('#dlGo', m); b.disabled = true;
        try { const r = await API.call('vc_deal_void', { p_id: d.id, p_reason: why, p_entry: !!(c && c.checked) }); this.setup = null; (r.vehicles || []).forEach(x => App.vehicleChanged(x)); Side.close(); if (Drawer.id) Drawer.loadEvents(); Toast.ok('Removed', c && c.checked ? `The entry in ${t.book} was deleted too.` : ''); } catch (e) { b.disabled = false; Toast.err('Not removed', msg(e)); } }; } });
  }
};
})(window);
