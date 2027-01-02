/*
 * Collection Center · PRS COLLECTION & REFUND INTEGRATION (v117, SQL_082)
 *
 *  Dormant: while the switch is OFF this module shows only its Settings card (administrators); no PRS receipt, expected
 *  amount or refund is made, loaded or shown, and Received / Reports / Refunds work exactly as before.
 *  ON: the card, link and bank receipts of the PRS rentals are listed beside the Caryaati and typed ones, each payment
 *  counted once. They live in their own table and are never written into the Received sheet. Cash is never automatic.
 */
const { U, DataTable, Skel } = window.PCR;
const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const money = value => (Math.round(Number(value || 0) * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = iso => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—');
const when = ts => (ts ? new Date(ts).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const TITLE = 'PRS Collection & Refund Integration';
const DESC = 'Enable direct integration of PRS rental payments, collection records, and eligible deposit refunds with the Collection Center.';
const SRC = { PRS: 'violet', Caryaati: 'blue', 'Manual Cash': 'green', 'Manual Entry': 'slate' };
const STAGE = { received: ['Received', 'green'], allocated: ['Received · allocated', 'green'], confirmed: ['Confirmed by the bank', 'teal'], reversed: ['Reversed', 'slate'] };
const RECON = { posted: ['Only in PRS', 'violet'], matched: ['Same as Caryaati', 'teal'], review: ['To check', 'amber'], reversed: ['Reversed', 'slate'] };
const chip = (text, tone) => `<span class="dpr-chip ${tone}">${esc(text)}</span>`;
const rentalUrl = id => `../rentals/#/agreements/id/${id}`;

export function createPrsIntegration(app) {
  let state = { enabled: false, admin: false }, missing = false;
  let received = [], matched = {}, reviewCount = 0, over = null, view = 'all', loadError = '';
  const F = { from: '', to: '', source: '', type: '', stage: '', recon: '', q: '' };
  const pane = document.getElementById('prsPane');
  const panel = document.getElementById('prsPanel'), pTitle = document.getElementById('prsPanelTitle'), pSub = document.getElementById('prsPanelSub'), pBody = document.getElementById('prsPanelBody'), pFoot = document.getElementById('prsPanelFoot');
  document.getElementById('closePrsPanel').addEventListener('click', () => panel.close());
  panel.addEventListener('click', event => { if (event.target === panel) panel.close(); });
  const say = e => (e && e.missing ? 'Run migrations/SQL_082.sql in Supabase first.' : String(e && e.message || e).replace(/^CHANGED: /, ''));

  /* ---------- data ---------- */
  async function loadState() {
    try { state = await app.call('cc_prs_state', {}); missing = false; } catch (e) { missing = !!e.missing; state = { enabled: false, admin: false }; }
    app.onState(); return state;
  }
  // the line as Received and Reports know it (read-only)
  const toRow = x => Object.assign({ clientId: `prs:${x.id}`, _prs: true, _dirty: false, _isNew: false, source: 'PRS', entry_date: x.entry_date, name: x.customer_name, transaction_type: x.transaction_type, is_imported: false, created_at: x.created_at,
    merchant: [`PRS ${x.contract_no}`, x.card_last4 ? `${x.card_network || x.transaction_type} ****${x.card_last4}` : '', x.receipt_no, x.auth ? `Auth-${x.auth}` : ''].filter(Boolean).join(' · '), prs: x }, x.cols || {});
  async function loadReceived() {
    if (!state.enabled) { received = []; matched = {}; reviewCount = 0; return; }
    try { const d = await app.call('cc_prs_received', { p_from: null, p_to: null }); if (!d.enabled) { state.enabled = false; received = []; matched = {}; app.onState(); return; } received = (d.rows || []).map(toRow); matched = d.matched || {}; reviewCount = d.review || 0; loadError = ''; }
    catch (e) { received = []; matched = {}; loadError = say(e); app.showToast(`PRS receivings could not be loaded: ${loadError}`, true); }
    app.onState();
  }
  const sourceOf = row => (row._prs ? 'PRS' : row.is_imported ? 'Caryaati' : app.isCashType(row.transaction_type) ? 'Manual Cash' : 'Manual Entry');

  /* ---------- the page (only while the integration is ON) ---------- */
  async function show() {
    if (!state.enabled) return;
    if (!over) pane.innerHTML = PCRAed.mark(`<div class="dpr-skel">${Skel.table(8)}</div>`);
    try { await app.ensureReceivedLoaded(); await loadReceived(); over = await app.call('cc_prs_overview', { p_days: 120 }); } catch (e) { pane.innerHTML = PCRAed.mark(`<div class="dpr-empty card"><h3>Could not load</h3><p>${esc(say(e))}</p><p style="margin-top:12px"><button type="button" class="sp-btn sp-btn-primary" data-prs="retry">Try again</button></p></div>`); return; }
    if (!over.enabled) { state.enabled = false; app.onState(); return; }
    render();
  }
  function lists() {
    const all = app.receivedRows().filter(r => r.entry_date && app.rowTotal(r)).concat(received).map(r => { const x = r.prs || {}, cn = /CN\s*([0-9][0-9 /,]*)/i.exec(r.merchant || '');
      return { id: r.clientId, date: r.entry_date, source: sourceOf(r), customer: r.name || '', contract: r._prs ? x.contract_no : cn ? 'CN ' + cn[1].trim() : '', vehicle: r._prs ? x.vehicle : '', plate: r._prs ? x.plate : '', type: r.transaction_type, amount: app.rowTotal(r), ref: r.merchant || '',
        stage: r._prs ? (over.receipts.find(o => o.id === x.id) || {}).stage || 'received' : 'received', also: !r._prs && r.id ? matched[r.id] : '', row: r, prs: r._prs ? over.receipts.find(o => o.id === x.id) || x : null, recon: r._prs ? 'posted' : matched[r.id] ? 'matched' : 'none' }; });
    const one = x => ({ id: 'r:' + x.id, date: x.entry_date, source: 'PRS', customer: x.customer_name, contract: x.contract_no, vehicle: x.vehicle, plate: x.plate, type: x.transaction_type, amount: Number(x.amount), ref: [x.receipt_no, x.auth && `Auth-${x.auth}`, x.card_last4 && `****${x.card_last4}`].filter(Boolean).join(' · '), stage: x.stage, recon: x.state, prs: x });
    return { all, prs: over.receipts.map(one), review: over.receipts.filter(x => x.state === 'review').map(one), expected: over.expected };
  }
  function filtered(list) {
    const q = F.q.trim().toLowerCase();
    return list.filter(r => (!F.from || r.date >= F.from) && (!F.to || r.date <= F.to) && (!F.source || r.source === F.source) && (!F.type || r.type === F.type) && (!F.stage || r.stage === F.stage) && (!F.recon || r.recon === F.recon)
      && (!q || [r.customer, r.contract, r.vehicle, r.plate, r.ref, r.also].join(' ').toLowerCase().includes(q)));
  }
  function render() {
    const L = lists(), sum = l => l.reduce((t, r) => t + Number(r.amount ?? r.balance ?? 0), 0), of = s => L.prs.filter(r => r.recon === s);
    const tile = (label, list, note, tone, v) => `<button type="button" class="dpr-kpi ${tone} ${view === v ? 'on' : ''}" data-view="${v}"><span>${label}</span><strong>${list.length}</strong><small>${PCRAed.amt(money(sum(list)))} · ${note}</small></button>`;
    const sel = (k, label, opts) => `<select data-f="${k}" aria-label="${label}"><option value="">${label}: all</option>${opts.map(([v, l]) => `<option value="${esc(v)}" ${F[k] === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    pane.innerHTML = PCRAed.mark(`<div class="dpr-head"><div class="dpr-title"><h2>Receivings of every source</h2><p>PRS card, link and bank receipts beside the Caryaati import and what is typed by hand. A payment that is in both counts once. Cash is only what you enter yourself.</p></div><div class="dpr-actions"><button type="button" class="sp-btn" data-prs="retry">↻ Refresh</button></div></div>
      <div class="dpr-kpis">${tile('PRS receipts counted', of('posted'), 'only in PRS', 'violet', 'prs')}${tile('Also in Caryaati', of('matched'), 'counted once', 'teal', 'prs')}${tile('To check', L.review, 'not counted yet', 'amber', 'review')}${tile('Expected from rentals', L.expected, 'not received', 'slate', 'expected')}</div>
      <div class="dpr-stages" role="tablist">${[['all', 'All receivings', L.all.length], ['prs', 'PRS receipts', L.prs.length], ['review', 'To check', L.review.length], ['expected', 'Expected', L.expected.length]].map(([k, l, n]) => `<button type="button" role="tab" class="dpr-stage ${view === k ? 'on' : ''}" data-view="${k}">${l}<i>${n}</i></button>`).join('')}</div>
      <p class="dpr-hint">${{ all: 'Everything that counts in Received and in the reports, with its source.', prs: 'Every receipt taken over from the rentals, also the ones Caryaati has too and the reversed ones.', review: 'These look like a payment that is already in the Received sheet, but nothing proves it. They are not counted until you decide.', expected: 'Open balances of the rentals. This is money still to come: it is in no total and no report.' }[view]}</p>
      ${view === 'expected' ? '' : `<div class="prs-filters"><label>From <input type="date" data-f="from" value="${F.from}"></label><label>To <input type="date" data-f="to" value="${F.to}"></label>${view === 'all' ? sel('source', 'Source', Object.keys(SRC).map(s => [s, s])) : ''}${sel('type', 'Payment type', [...new Set(L.all.map(r => r.type))].sort().map(t => [t, t]))}${sel('stage', 'Transaction', Object.entries(STAGE).map(([k, v]) => [k, v[0]]))}${sel('recon', 'Reconciliation', Object.entries(RECON).map(([k, v]) => [k, v[0]]))}<input type="search" data-f="q" placeholder="Customer, contract, vehicle, plate, receipt…" value="${esc(F.q)}"></div>`}<div id="prsTable"></div>`);
    table(L);
  }
  function table(L) {
    const host = pane.querySelector('#prsTable'), exp = view === 'expected';
    const cols = exp ? [{ key: 'contract', label: 'Contract', html: r => `<b class="dpr-mono">${esc(r.contract)}</b><span class="dpr-sub">${esc(r.status)}</span>` }, { key: 'customer', label: 'Customer' }, { key: 'plate', label: 'Registration', html: r => `<b class="dpr-mono">${esc(r.plate)}</b><span class="dpr-sub">${esc(r.vehicle)}</span>` },
      { key: 'due_at', label: 'Rental ends', type: 'date', html: r => dmy(r.due_at) }, { key: 'balance', label: 'Expected (AED)', align: 'right', numeric: true, sum: true, html: r => `<b>AED ${money(r.balance)}</b>`, get: r => Number(r.balance) }, { key: 'st', label: 'State', html: r => (r.link ? chip('Payment link sent', 'blue') + `<span class="dpr-sub">${PCRAed.amt(money(r.link.amount))} · ${dmy(r.link.at)}</span>` : chip('Payable', 'slate')), get: r => (r.link ? 'Initiated' : 'Payable') }]
      : [{ key: 'date', label: 'Date', type: 'date', html: r => dmy(r.date) }, { key: 'source', label: 'Source', html: r => chip(r.source, SRC[r.source]) + (r.also ? `<span class="dpr-sub">also PRS ${esc(r.also)}</span>` : '') }, { key: 'customer', label: 'Customer', html: r => `<span class="dpr-name">${esc(r.customer)}</span>` }, { key: 'contract', label: 'Contract', html: r => `<b class="dpr-mono">${esc(r.contract || '—')}</b>` },
        { key: 'plate', label: 'Registration', html: r => (r.plate ? `<b class="dpr-mono">${esc(r.plate)}</b><span class="dpr-sub">${esc(r.vehicle)}</span>` : '<span class="dpr-muted">—</span>') }, { key: 'type', label: 'Payment type' }, { key: 'amount', label: 'Amount', align: 'right', numeric: true, sum: true, html: r => `<b>AED ${money(r.amount)}</b>`, get: r => Number(r.amount) },
        { key: 'ref', label: 'Reference', html: r => `<span class="dpr-sub dpr-mono" style="white-space:normal">${esc(r.ref)}</span>` }, { key: 'stage', label: 'Transaction', html: r => chip(...(STAGE[r.stage] || STAGE.received)), get: r => (STAGE[r.stage] || STAGE.received)[0] },
        { key: 'recon', label: 'Reconciliation', html: r => (RECON[r.recon] ? chip(...RECON[r.recon]) : '<span class="dpr-muted">—</span>'), get: r => (RECON[r.recon] || [''])[0] }];
    const t = new DataTable(host, { title: 'Receivings', exportName: `receivings_${view}`, rowKey: r => r.id || r.agreement_id, search: false, pageSize: 50, psKey: 'prs_ps', sort: exp ? { key: 'balance', dir: 'desc' } : { key: 'date', dir: 'desc' }, columns: cols,
      onRowClick: r => (exp ? window.open(rentalUrl(r.agreement_id), '_blank', 'noopener') : detail(r)), emptyText: view === 'review' ? 'Nothing to check.' : 'Nothing here.' });
    t.setRows(exp ? L.expected : filtered(L[view]));
    pane._t = t; pane._l = L;
  }
  pane.addEventListener('click', event => {
    const v = event.target.closest('[data-view]'); if (v) { view = v.dataset.view; render(); return; }
    if (event.target.closest('[data-prs="retry"]')) { over = null; show(); }
  });
  let timer; pane.addEventListener('input', event => { const f = event.target.closest('[data-f]'); if (!f) return; F[f.dataset.f] = f.value; clearTimeout(timer); timer = setTimeout(() => { if (pane._t && view !== 'expected') pane._t.setRows(filtered(pane._l[view])); }, 160); });

  /* ---------- one receiving ---------- */
  function openPanel(title, sub, body, foot = '', wide = false) { pTitle.textContent = title; pSub.textContent = sub; pBody.innerHTML = PCRAed.mark(body); pFoot.innerHTML = PCRAed.mark(foot); pFoot.hidden = !foot; panel.classList.toggle('prs-wide', wide); pBody.scrollTop = 0; if (!panel.open) panel.showModal(); }
  function detail(r) {
    const x = r.prs, kv = list => `<dl class="dpr-kv">${list.filter(Boolean).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
    const cols = app.receivedColumns(), src = x ? x.cols || {} : r.row, parts = cols.filter(([, k]) => Number(src[k])).map(([l, k]) => [esc(l), `AED ${money(src[k])}`]);
    const line = i => `<label class="prs-line"><input type="radio" name="prsRec" value="${i.id}"><span><b>${esc(i.name || '—')}</b> · ${dmy(i.date)} · ${esc(i.type)} · <b>${PCRAed.amt(money(i.total))}</b> ${chip(i.imported ? 'Caryaati' : 'Manual Entry', i.imported ? 'blue' : 'slate')}<small class="dpr-mono">${esc(i.merchant)}</small></span></label>`;
    openPanel(r.customer || 'Receiving', [r.source, r.contract, dmy(r.date)].filter(Boolean).join(' · '), `
      <div class="card prs-card">${kv([['Source', chip(r.source, SRC[r.source]) + (r.also ? ` <small>also PRS ${esc(r.also)} — counted once</small>` : '')], ['Date', dmy(r.date)], ['Amount', `<b>${PCRAed.amt(money(r.amount))}</b> · ${esc(r.type)}`], ['Contract', x && x.agreement_id ? `<a href="${rentalUrl(x.agreement_id)}" target="_blank" rel="noopener">${esc(r.contract)} ↗</a>` : esc(r.contract || '—')], x && ['Vehicle', `${esc(x.vehicle)} · <b class="dpr-mono">${esc(x.plate)}</b>`],
        x && ['PRS receipt', `<span class="dpr-mono">${esc(x.receipt_no || '—')}</span>`], x && ['Card · auth code', `<span class="dpr-mono">${esc(x.card_last4 ? '****' + x.card_last4 : '—')} · ${esc(x.auth || '—')}</span>`], x && x.gateway_ref && ['Gateway reference', esc(x.gateway_ref)], x && x.refs && ['Paid for', esc(x.refs)], !x && ['Merchant text', `<span class="dpr-mono">${esc(r.ref)}</span>`],
        ['Transaction', chip(...(STAGE[r.stage] || STAGE.received))], x && ['Reconciliation', chip(...RECON[x.state]) + (x.why ? `<br><small>${esc(x.why)}</small>` : '')], x && x.hist && ['Taken over', 'by the historical sync'], x && ['Entered in PRS', `${esc(x.created_by || '')} · ${when(x.created_at)}`]])}</div>
      <div class="card prs-card"><h4>What it is for</h4>${kv(parts.length ? parts : [['Amount', `${PCRAed.amt(money(r.amount))}`]])}</div>
      ${x && (x.received || []).length ? `<div class="card prs-card"><h4>${x.state === 'review' ? 'Is it one of these lines of the Received sheet?' : 'The line of the Received sheet'}</h4><div class="prs-lines">${x.received.map(line).join('')}</div></div>` : ''}
      ${x ? '<p class="sp-help">The Received sheet is not changed by this. To change the payment itself, open the rental.</p>' : ''}`,
      x && x.state !== 'reversed' && over.can_edit ? `<span class="spacer"></span>${x.decision ? '<button type="button" class="sp-btn" data-d="reset">Undo the decision</button>' : ''}${x.state !== 'posted' ? '<button type="button" class="sp-btn" data-d="different">A different payment — count it</button>' : ''}${x.state === 'review' ? '<button type="button" class="sp-btn sp-btn-primary" data-d="same">The same payment — count once</button>' : ''}` : '');
    const radios = pBody.querySelectorAll('[name="prsRec"]'); if (radios.length === 1) radios[0].checked = true; if (x && x.state !== 'review') radios.forEach(i => { i.hidden = true; });
    pFoot.onclick = async event => {
      const b = event.target.closest('[data-d]'); if (!b) return; const pick = pBody.querySelector('[name="prsRec"]:checked');
      if (b.dataset.d === 'same' && !pick) return app.showToast('Choose the line it belongs to.', true);
      b.disabled = true;
      try { await app.call('cc_prs_decide', { p_id: x.id, p_decision: b.dataset.d, p_received: b.dataset.d === 'same' ? [pick.value] : null }); app.showToast({ same: 'Linked: the payment counts once.', different: 'Counted as its own payment.', reset: 'Decision undone.' }[b.dataset.d]); panel.close(); await show(); }
      catch (e) { app.showToast(say(e), true); b.disabled = false; }
    };
  }

  /* ---------- Settings (administrators) ---------- */
  async function renderSettings(host, back) {
    host.innerHTML = PCRAed.mark(`${back}<div class="dpr-skel">${Skel.panel(4)}</div>`);
    await loadState(); if (!host.isConnected) return;
    if (missing) { host.innerHTML = PCRAed.mark(`${back}<p class="ap-note ap-note-warn">Run migrations/SQL_082.sql in Supabase first. Until then nothing changes in the Collection Center.</p>`); return; }
    if (!state.admin) { host.innerHTML = PCRAed.mark(`${back}<p class="ap-note ap-note-warn">Only an administrator can use this setting.</p>`); return; }
    const on = state.enabled, W = { switch: l => `Switched <b>${l.next ? 'ON' : 'OFF'}</b> (it was ${l.prev ? 'ON' : 'OFF'})${l.note ? ' · ' + esc(l.note) : ''}`, history: l => esc(l.note), decide: l => `Duplicate check · ${esc(l.note)}`, error: l => `<span class="prs-err">Not synced: ${esc(l.note)} (${esc((l.data || {}).what || '')})</span>` };
    host.innerHTML = PCRAed.mark(`${back}
      <div class="card prs-card prs-switch ${on ? 'on' : ''}"><div class="prs-sw-top"><div><strong>${TITLE}</strong><p>${DESC}</p></div><button type="button" class="prs-toggle" role="switch" aria-checked="${on}" data-prs="toggle" aria-label="${TITLE}"><i></i></button></div>
        <div class="prs-sw-state">${chip(on ? 'ON' : 'OFF', on ? 'green' : 'slate')}<span>${state.changed_at ? `Switched ${on ? 'on' : 'off'} by <b>${esc(state.changed_by || '')}</b> · ${when(state.changed_at)}` : 'Never switched on.'}</span></div></div>
      <div class="card prs-card"><h4>${on ? 'While it is ON' : 'While it is OFF'}</h4><ul class="prs-ul">${(on ? ['Card, link and bank receipts of the PRS rentals appear in “All sources” and count in the reports. A payment that Caryaati has too counts once.', 'Closed PRS rentals with a deposit to give back appear in Refunds.', 'The Caryaati import goes on as before.', '<b>Cash is never automatic</b>: a cash receipt in PRS makes no entry here.'] : ['Received, Reports, Refunds and the Caryaati import work exactly as before.', 'Nothing of PRS is generated, loaded or shown here.', 'Cash entries are typed by hand, as always.']).map(t => `<li>${t}</li>`).join('')}</ul>${on ? '<button type="button" class="sp-btn" data-prs="history">Historical sync…</button><small class="sp-help">Receipts and deposits from before the switch are only taken over when you choose them here.</small>' : ''}
        ${!on && state.kept && (state.kept.receipts || state.kept.refunds) ? `<p class="sp-help">Kept from the time it was on, not shown: ${state.kept.receipts} receipt line(s), ${state.kept.refunds} deposit refund(s). They come back, without duplicates, when it is switched on again.</p>` : ''}</div>
      <div class="sp-toolbar"><span class="sp-section-label">HISTORY</span></div><div class="prs-log">${(state.log || []).map(l => `<div class="sp-item"><div>${(W[l.action] || (() => esc(l.action)))(l)}<small>${esc(l.username || 'system')} · ${when(l.at)}</small></div></div>`).join('') || '<p class="sp-help">No change yet.</p>'}</div>`);
    host.onclick = event => { const b = event.target.closest('[data-prs]'); if (!b || !host.querySelector('.prs-switch')) return; if (b.dataset.prs === 'toggle') (state.enabled ? switchOff(host, back) : switchOn(host, back)); if (b.dataset.prs === 'history') history(host, back); };
  }
  const n = v => Number(v || 0).toLocaleString('en-US');
  const recTable = (rows, pick) => `<div class="prs-tbl"><table><thead><tr>${pick ? '<th><input type="checkbox" data-all aria-label="All"></th>' : ''}<th>Date</th><th>PRS receipt</th><th>Customer</th><th>Contract</th><th>Payment</th><th class="r">${PCRAed.SYM}</th><th>In the Received sheet</th></tr></thead><tbody>${rows.map(x => `<tr>${pick ? `<td><input type="checkbox" data-key="${esc(x.key)}" ${x.state === 'posted' ? 'checked' : ''} aria-label="Take over"></td>` : ''}<td>${dmy(x.date)}</td><td class="dpr-mono">${esc(x.receipt_no || '—')}</td><td>${esc(x.customer || '')}</td><td class="dpr-mono">${esc(x.contract || '')}</td><td>${esc(x.method)}${x.last4 ? ` ****${esc(x.last4)}` : ''}${x.auth ? ` · ${esc(x.auth)}` : ''}</td><td class="r"><b>AED ${money(x.amount)}</b></td>
    <td>${x.state === 'posted' ? chip('Not there', 'violet') : x.state === 'matched' ? chip('Already there', 'teal') : chip(/reference_amount|other_card/.test(x.rule) ? 'Conflict' : 'Maybe there', 'amber')}${x.why ? `<small>${esc(x.why)}</small>` : ''}${(x.received || []).map(q => `<small class="dpr-mono">${dmy(q.date)} · ${esc(q.name)} · AED ${money(q.total)}</small>`).join('')}</td></tr>`).join('') || `<tr><td colspan="8" class="dpr-muted">Nothing here.</td></tr>`}</tbody></table></div>`;
  const depTable = (rows, pick) => `<div class="prs-tbl"><table><thead><tr>${pick ? '<th></th>' : ''}<th>Closed</th><th>Contract</th><th>Customer</th><th>Registration</th><th class="r">Deposit</th><th class="r">Refunded</th><th class="r">Outstanding</th><th class="r">To refund</th><th></th></tr></thead><tbody>${rows.map(x => `<tr>${pick ? `<td><input type="checkbox" data-agr="${x.agreement_id}" ${x.sure ? 'disabled' : ''} aria-label="Take over"></td>` : ''}<td>${dmy(x.closed)}</td><td class="dpr-mono">${esc(x.contract)}</td><td>${esc(x.customer || '')}</td><td class="dpr-mono">${esc(x.plate || '')}</td><td class="r">AED ${money(x.received)}</td><td class="r">AED ${money(x.refunded)}</td><td class="r">AED ${money(x.balance)}</td><td class="r"><b>AED ${money(x.due)}</b></td><td>${x.caryaati ? chip(x.sure ? `Already in Refunds: CN ${x.caryaati}` : `Maybe CN ${x.caryaati}`, x.sure ? 'teal' : 'amber') : ''}</td></tr>`).join('') || '<tr><td colspan="10" class="dpr-muted">No deposit to refund.</td></tr>'}</tbody></table></div>`;
  const tiles = p => `<div class="prs-tiles">${[['PRS contracts', p.contracts.open, `open · ${n(p.contracts.owing)} with a balance`], ['PRS receipts', p.receipts.length, `card, link, bank · ${n(p.counts.new)} not in the sheet`], ['Confirmed duplicates', p.counts.duplicates, 'same payment reference'], ['Potential duplicates', p.counts.potential, 'only look alike', p.counts.potential ? 'amber' : ''], ['Conflicts', p.counts.conflicts, 'same reference, other amount', p.counts.conflicts ? 'rose' : ''], ['Manual review', p.counts.review, 'a person decides', p.counts.review ? 'amber' : ''], ['Deposit refunds', p.refunds.length, `${PCRAed.amt(money(p.refunds.reduce((t, x) => t + Number(x.due), 0)))}`], ['Caryaati receivings', p.caryaati.received, `${n(p.unmatched)} without a PRS receipt`], ['Typed by hand', p.caryaati.manual, `${n(p.caryaati.cash)} cash lines in all`], ['Caryaati refunds', p.caryaati.refunds, 'stay as they are']].map(([l, v, s, t]) => `<div class="${t || ''}"><small>${l}</small><b>${n(v)}</b><span>${s}</span></div>`).join('')}</div>`;
  const tabs = (list, on) => `<div class="dpr-stages">${list.map(([k, l, c]) => `<button type="button" class="dpr-stage ${k === on ? 'on' : ''}" data-pt="${k}">${l}<i>${c}</i></button>`).join('')}</div>`;
  const bindTabs = () => { pBody.querySelectorAll('[data-pt]').forEach(b => { b.onclick = () => { pBody.querySelectorAll('[data-pt]').forEach(x => x.classList.toggle('on', x === b)); pBody.querySelectorAll('[data-pp]').forEach(x => { x.hidden = x.dataset.pp !== b.dataset.pt; }); }; }); };
  async function previewOf(from, to) { return app.call('cc_prs_preview', { p_from: from || null, p_to: to || null }); }

  async function switchOn(host, back) {
    openPanel('Before you switch it on', 'What the integration would find — nothing is saved by this check', `<div class="dpr-skel">${Skel.panel(3)}${Skel.table(6)}</div>`, '', true);
    let p; try { p = await previewOf(); } catch (e) { pBody.innerHTML = PCRAed.mark(`<p class="ap-note ap-note-warn">${esc(say(e))}</p>`); return; }
    const dup = p.receipts.filter(x => x.state !== 'posted');
    pBody.innerHTML = PCRAed.mark(`<p class="sp-help">Checked: receipts of ${dmy(p.from)} – ${dmy(p.to)} against the Received sheet, and the deposits of closed rentals.</p>${tiles(p)}
      <div class="ap-note"><b>From the moment you switch it on</b>, new card, link and bank receipts of the rentals are taken over, and rentals that close with a deposit to refund go to Refunds. The older ones listed below are <b>not</b> taken over by themselves — use “Historical sync” afterwards and choose them.</div>
      ${tabs([['dup', 'Duplicates and conflicts', dup.length], ['new', 'Not in the Received sheet', p.counts.new], ['dep', 'Deposit refunds', p.refunds.length]], 'dup')}<div data-pp="dup">${recTable(dup)}</div><div data-pp="new" hidden>${recTable(p.receipts.filter(x => x.state === 'posted'))}</div><div data-pp="dep" hidden>${depTable(p.refunds)}</div>
      <div class="sp-field"><label for="prsNote">Note (optional)</label><input id="prsNote" type="text" maxlength="300"></div><label class="prs-sure"><input type="checkbox" id="prsSure"><span>I checked the figures above. Switch the integration on for the whole company. Cash stays manual, and the Caryaati import stays as it is.</span></label>`);
    pFoot.hidden = false; pFoot.innerHTML = '<button type="button" class="sp-btn" data-x="cancel">Cancel</button><span class="spacer"></span><button type="button" class="sp-btn sp-btn-primary" data-x="go" disabled>Switch the integration ON</button>';
    bindTabs(); pBody.querySelector('#prsSure').onchange = e => { pFoot.querySelector('[data-x="go"]').disabled = !e.target.checked; };
    pFoot.onclick = event => { const b = event.target.closest('[data-x]'); if (!b) return; if (b.dataset.x === 'cancel') return panel.close(); doSwitch(true, b, { counts: p.counts, refunds: p.refunds.length }, host, back); };
  }
  function switchOff(host, back) {
    openPanel('Switch the integration off?', TITLE, `<div class="card prs-card"><ul class="prs-ul"><li>PRS receipts, expected amounts and PRS deposit refunds disappear from the Collection Center, from its totals and from the reports.</li><li>Nothing is deleted. What was already refunded or received stays in the rentals.</li><li>New PRS receipts are not taken over while it is off.</li><li>Caryaati, typed and cash entries stay exactly as they are.</li></ul></div>
      <div class="sp-field"><label for="prsNote">Note (optional)</label><input id="prsNote" type="text" maxlength="300"></div>`, '<button type="button" class="sp-btn" data-x="cancel">Cancel</button><span class="spacer"></span><button type="button" class="sp-btn sp-btn-primary" data-x="go">Switch the integration OFF</button>');
    pFoot.onclick = event => { const b = event.target.closest('[data-x]'); if (!b) return; if (b.dataset.x === 'cancel') return panel.close(); doSwitch(false, b, {}, host, back); };
  }
  async function doSwitch(on, b, data, host, back) {
    b.disabled = true;
    try { state = await app.call('cc_prs_switch', { p_enable: on, p_expect: !on, p_note: pBody.querySelector('#prsNote').value, p_data: data }); panel.close(); app.showToast(on ? 'The integration is ON.' : 'The integration is OFF.'); }
    catch (e) { app.showToast(say(e), true); if (!/^CHANGED/.test(e.message)) { b.disabled = false; return; } panel.close(); }
    over = null; await loadState(); await loadReceived(); app.onSwitch(); if (host.isConnected) renderSettings(host, back);
  }
  async function history(host, back) {
    let from = U.addDaysISO(U.todayISO(), -60), to = U.todayISO();
    const draw = async () => {
      openPanel('Historical sync', 'Receipts and deposits from before the integration was switched on', `<div class="dpr-skel">${Skel.panel(2)}${Skel.table(8)}</div>`, '', true);
      let p; try { p = await previewOf(from, to); } catch (e) { pBody.innerHTML = PCRAed.mark(`<p class="ap-note ap-note-warn">${esc(say(e))}</p>`); return; }
      pBody.innerHTML = PCRAed.mark(`<div class="prs-filters"><label>From <input type="date" id="prsFrom" value="${from}"></label><label>To <input type="date" id="prsTo" value="${to}"></label><button type="button" class="sp-btn" data-x="load">Show</button></div>
        <p class="sp-help">Only ticked lines are taken over. “Already there” is linked to its line and counts once; “Maybe there” goes to “To check” and is not counted until somebody decides. Taking a line over twice changes nothing.</p>
        ${tabs([['rec', 'Receipts', p.receipts.length], ['dep', 'Deposit refunds', p.refunds.length]], 'rec')}<div data-pp="rec">${recTable(p.receipts, true)}</div><div data-pp="dep" hidden>${depTable(p.refunds, true)}</div>`);
      bindTabs(); pFoot.hidden = false; pFoot.innerHTML = '<span id="prsCnt" class="sp-help"></span><span class="spacer"></span><button type="button" class="sp-btn" data-x="cancel">Close</button><button type="button" class="sp-btn sp-btn-primary" data-x="go">Take over the ticked lines</button>';
      const cnt = () => { const k = pBody.querySelectorAll('[data-key]:checked').length, g = pBody.querySelectorAll('[data-agr]:checked').length; pFoot.querySelector('#prsCnt').textContent = `${k} receipt(s) · ${g} deposit refund(s) ticked`; pFoot.querySelector('[data-x="go"]').disabled = !(k + g); }; cnt();
      pBody.onchange = e => { if (e.target.matches('[data-all]')) pBody.querySelectorAll('[data-key]').forEach(i => { i.checked = e.target.checked; }); cnt(); };
      pBody.querySelector('[data-x="load"]').onclick = () => { from = pBody.querySelector('#prsFrom').value; to = pBody.querySelector('#prsTo').value; draw(); };
      pFoot.onclick = async event => { const b = event.target.closest('[data-x]'); if (!b) return; if (b.dataset.x === 'cancel') return panel.close(); b.disabled = true;
        try { const r = await app.call('cc_prs_history_apply', { p_keys: [...pBody.querySelectorAll('[data-key]:checked')].map(i => i.dataset.key), p_agreements: [...pBody.querySelectorAll('[data-agr]:checked')].map(i => Number(i.dataset.agr)) }); app.showToast(`${r.receipts} receipt(s) and ${r.refunds} deposit refund(s) taken over.`); over = null; await loadReceived(); app.onSwitch(); await draw(); if (host.isConnected) renderSettings(host, back); }
        catch (e) { app.showToast(say(e), true); b.disabled = false; } };
    };
    draw();
  }

  return { loadState, loadReceived, show, renderSettings, title: TITLE, enabled: () => !!state.enabled, review: () => reviewCount, rows: () => (state.enabled ? received : []), summary: () => (state.enabled ? 'ON · PRS receipts and refunds are taken over' : 'OFF · dormant') };
}
