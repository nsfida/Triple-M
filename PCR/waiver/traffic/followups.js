/* =====================================================================
   PRS · Traffic Fines · Follow-ups (v79)   #/fines/followups
   Every fine sent to the customer (Send to customers e-mail / WhatsApp, "Mark as sent", black points notices,
   PRS invoices e-mailed) that is not paid yet — newest first, grouped by follow-up status.
   Paid = the Caryaati report says Paid / Customer Paid (updated by each Caryaati import), the fine is paid in PRS,
   or marked "Paid" here. Status: a list (Following, Will pay on renewal, …) or your own text; note per fine.
   Data: tr_fu_list / tr_fu_set (SQL_051). Sorting is remembered per user (core Prefs).
   ===================================================================== */
(function (global) {
'use strict';
const { U, API, $, $$, icon, Toast, Modal, DataTable } = global.PCR;
const esc = U.esc;
const A = () => global.TrApp;
const money = n => (Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
const dmyhm = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(String(iso || '')); return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : dmy(iso); };
const ago = iso => { if (!iso) return ''; const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000); return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`; };

// the follow-up statuses, in the order they are grouped
const STATUSES = ['Following', 'Will pay on renewal', 'Promised to pay', 'Not answering', 'Called', 'Email sent', 'WhatsApp sent', 'Disputed', 'Deduct from deposit', 'Paid'];
const TONE = { following: 't-blue', 'will pay on renewal': 't-violet', 'promised to pay': 't-teal', 'not answering': 't-rose', called: 't-indigo', 'email sent': 't-sky', 'whatsapp sent': 't-green', disputed: 't-amber', 'deduct from deposit': 't-orange', paid: 't-green' };
const S = { rows: null, scope: 'open', q: '', st: '', can: {}, custom: [], table: null };
// the status shown: the one set by hand, otherwise what was done last
const eff = r => r.status || (r.last_channel === 'whatsapp' ? 'WhatsApp sent' : r.last_channel === 'email' || r.sent_how === 'email' ? 'Email sent' : r.sent_how === 'whatsapp' ? 'WhatsApp sent' : r.sent_how === 'manual' ? 'Marked sent' : 'Sent');
const order = st => { const i = STATUSES.findIndex(x => x.toLowerCase() === String(st).toLowerCase()); return i < 0 ? 50 : i; };

async function load(force) {
  if (S.rows && !force) return S.rows;
  const r = await API.call('tr_fu_list', { p_scope: S.scope });
  S.rows = r.rows || []; S.can = r.can || {}; S.custom = (r.statuses || []).filter(x => !STATUSES.some(y => y.toLowerCase() === String(x).toLowerCase()));
  if (S.scope === 'open') { const b = $('[data-badge="fu"]'); if (b) b.textContent = S.rows.length || ''; A().S.fuCount = S.rows.length; }
  return S.rows;
}
function invalidate() { S.rows = null; }
async function route(el, force) {
  if (!S.rows || force) el.innerHTML = PCRAed.mark(A().skeleton());
  await load(force);
  render(el);
}
const opts = cur => {
  const list = [...STATUSES, ...S.custom];
  const has = cur && list.some(x => x.toLowerCase() === cur.toLowerCase());
  return `<option value="">— ${cur ? '' : 'choose'}</option>${list.map(x => `<option ${x.toLowerCase() === String(cur || '').toLowerCase() ? 'selected' : ''}>${esc(x)}</option>`).join('')}${cur && !has ? `<option selected>${esc(cur)}</option>` : ''}<option value="__own">✎ Type your own…</option>`;
};
function filtered() {
  const q = S.q.trim().toLowerCase();
  return (S.rows || []).filter(r => (!S.st || eff(r).toLowerCase() === S.st.toLowerCase())
    && (!q || [r.fine_no, r.customer, r.email, r.mobile, r.plate, r.contract, r.invoice, r.note, eff(r)].some(x => String(x || '').toLowerCase().includes(q))));
}
function render(el) {
  const rows = S.rows || [], edit = !!S.can.edit;
  const groups = new Map(); rows.forEach(r => { const k = eff(r); groups.set(k, (groups.get(k) || 0) + 1); });
  const gl = [...groups.entries()].sort((a, b) => order(a[0]) - order(b[0]) || a[0].localeCompare(b[0]));
  const total = rows.reduce((t, r) => t + Number(r.amount || 0), 0);
  el.innerHTML = PCRAed.mark(`
    <div class="kpis tr-kpis">
      ${A().kpi(S.scope === 'paid' ? 't-green' : 't-rose', S.scope === 'paid' ? 'check' : 'clock', S.scope === 'paid' ? 'Paid' : 'Unpaid — following up', rows.length, `${PCRAed.amt(money(total))}`, '')}
      ${gl.slice(0, 3).map(([k, n]) => A().kpi(TONE[k.toLowerCase()] || 't-slate', 'mail', esc(k), n, `${PCRAed.amt(money(rows.filter(r => eff(r) === k).reduce((t, r) => t + Number(r.amount || 0), 0)))}`, '')).join('')}
    </div>
    <div class="tr-bar">
      <div class="filter-chips" style="margin:0"><button class="fchip ${!S.st ? 'active' : ''}" data-st="">All<i>${rows.length}</i></button>${gl.map(([k, n]) => `<button class="fchip ${S.st.toLowerCase() === k.toLowerCase() ? 'active' : ''}" data-st="${esc(k)}">${esc(k)}<i>${n}</i></button>`).join('')}</div>
      <span class="spacer"></span>
      <input class="input input-sm" data-q placeholder="Fine no., customer, plate, contract, note…" value="${esc(S.q)}" style="max-width:260px">
      <select class="select input-sm" data-scope><option value="open" ${S.scope === 'open' ? 'selected' : ''}>Unpaid</option><option value="paid" ${S.scope === 'paid' ? 'selected' : ''}>Paid</option><option value="all" ${S.scope === 'all' ? 'selected' : ''}>All</option></select>
      ${edit ? `<button class="btn btn-sm btn-primary" data-send>${icon('mail')}Send to customers</button>` : ''}
    </div>
    <p class="tr-hint">Fines sent to the customer (e-mail, WhatsApp or marked as sent), newest first and grouped by status. A fine leaves this list when it is paid: the Caryaati report says Paid (each import updates it), it is paid in PRS, or you set the status <b>Paid</b>. Click a column title to sort — your choice is remembered.</p>
    <div id="fuTable"></div>`);
  const cols = [
    { key: 'fine_at', label: 'Date & time', html: r => `<span class="mono">${dmyhm(r.fine_at) || '—'}</span>`, get: r => r.fine_at || '' },
    { key: 'fine_no', label: 'Fine No.', html: r => `<b class="mono">${esc(r.fine_no)}</b><span class="tr-sub">${esc(r.source || '')}${r.category === 'nonpayable' ? ' · <span class="tr-np">black points</span>' : ''}</span>` },
    { key: 'plate', label: 'Plate', html: r => r.plate ? `<span class="tr-plate">${esc(r.plate)}</span>` : '—' },
    { key: 'customer', label: 'Customer · contact', html: r => `<span class="tr-name">${esc(r.customer || '—')}</span><span class="tr-sub">${esc([r.mobile, r.email].filter(Boolean).join(' · ') || 'no contact details')}</span>` },
    { key: 'contract', label: 'Contract · invoice', html: r => `<span class="mono">${r.contract ? 'CN ' + esc(r.contract) : '—'}</span><span class="tr-sub">${esc(r.invoice || '')}${r.cy_status ? ' · ' + esc(r.cy_status) : ''}</span>`, get: r => r.contract || '' },
    { key: 'amount', label: 'Amount', align: 'right', numeric: true, html: r => `<b>AED ${money(r.amount)}</b>`, get: r => Number(r.amount || 0) },
    { key: 'last_contact', label: 'Sent · last contact', html: r => `${r.sent_at ? dmy(r.sent_at) : '—'}<span class="tr-sub">${r.last_contact ? `last ${ago(r.last_contact)}` : ''}${r.contacts ? ` · ${r.contacts} message${r.contacts === 1 ? '' : 's'}` : ''}</span>`, get: r => r.last_contact || '' },
    { key: 'status', label: 'Status', html: r => `${edit ? `<select class="select input-sm fu-sel ${TONE[eff(r).toLowerCase()] || ''}" data-fu="${esc(r.fine_no)}">${opts(r.status)}</select>${r.status ? '' : `<span class="tr-sub">${esc(eff(r))} (automatic)</span>`}`
        : `<span class="chip ${TONE[eff(r).toLowerCase()] || 't-slate'}">${esc(eff(r))}</span>`}${r.status_at ? `<span class="tr-sub">${dmy(r.status_at)}${r.status_by ? ' · ' + esc(r.status_by) : ''}</span>` : ''}${r.paid ? `<span class="tr-sub tr-dp">${esc(r.paid_how)}</span>` : ''}<span class="tr-sub fu-note">${r.note ? `<span class="tr-clip" title="${esc(r.note)}">📝 ${esc(r.note)}</span>` : ''}${edit ? `<button class="btn btn-xs ghost" data-note="${esc(r.fine_no)}">${r.note ? 'Edit note' : '+ Note'}</button>` : ''}</span>`,
      // grouped by status, newest first inside each group
      get: r => `${String(order(eff(r))).padStart(3, '0')}|${eff(r).toLowerCase()}|${String(9e12 - new Date(r.fine_at || 0).getTime()).padStart(14, '0')}` },
  ];
  const bulk = edit ? `<button class="btn btn-xs btn-primary" data-fb="status">Set status</button><button class="btn btn-xs" data-fb="send">Send reminder</button><button class="btn btn-xs" data-fb="paid">Mark paid</button>` : '';
  const t = new DataTable($('#fuTable', el), { title: 'Fine follow-ups', exportName: `fine_followups_${S.scope}`, prefKey: 'tr-followups', rowKey: r => r.fine_no, selectable: edit, bulk, pageSize: 50, psKey: 'tr_ps',
    sort: { key: 'status', dir: 'asc' }, columns: cols, search: false, canExport: !!S.can.export,
    onRowClick: r => { if (!r.id) return Toast.warn('This fine is only in the Caryaati report (not in the Dubai Police import).'); if (r.category === 'nonpayable' && global.TrNP) return global.TrNP.open(r.id); A().openRecord('fines', r.id); },
    emptyText: S.scope === 'paid' ? 'No paid follow-ups yet.' : 'Nothing to follow up — fines appear here once they are sent to the customer.' });
  t.setRows(filtered());
  S.table = t;
  const tb = $('#fuTable', el);
  // the status list and the note button work inside the row without opening it
  tb.addEventListener('click', e => { if (e.target.closest('.fu-sel, [data-note]')) e.stopPropagation(); const n = e.target.closest('[data-note]'); if (n) note(n.dataset.note); }, true);
  tb.addEventListener('change', async e => {
    const s = e.target.closest('.fu-sel'); if (!s) return;
    let v = s.value;
    if (v === '__own') { v = await A().prompt('Follow-up status', 'Type the status (e.g. Customer abroad till 20/12)'); if (!v) { render(el); return; } }
    await save([s.dataset.fu], v, null);
  });
  tb.addEventListener('click', async e => {
    const b = e.target.closest('[data-fb]'); if (!b) return;
    e.stopPropagation();
    const sel = t.selectedRows(); if (!sel.length) return Toast.warn('Select fines first.');
    if (b.dataset.fb === 'send') return global.TrNP.sendOpen(sel.map(r => r.fine_no));
    if (b.dataset.fb === 'paid') { if (await Modal.confirm(`Mark ${sel.length} fine${sel.length === 1 ? '' : 's'} paid?`, 'They move to Paid. This is only the follow-up status — the Caryaati invoice is not changed.', 'Mark paid')) await save(sel.map(r => r.fine_no), 'Paid', null); return; }
    pickStatus(sel);
  }, true);
  el.onclick = e => {
    const c = e.target.closest('[data-st]'); if (c && !e.target.closest('#fuTable')) { S.st = c.dataset.st; render(el); return; }
    if (e.target.closest('[data-send]')) global.TrNP.sendOpen([]);
  };
  let tm = null;
  el.oninput = e => { const x = e.target.closest('[data-q]'); if (!x) return; clearTimeout(tm); tm = setTimeout(() => { S.q = x.value; t.setRows(filtered()); }, 200); };
  el.onchange = async e => { if (e.target.matches('[data-scope]')) { S.scope = e.target.value; S.st = ''; el.innerHTML = PCRAed.mark(A().skeleton()); await load(true); render(el); } };
}
const rerender = () => { const el = $('#view-fu'); if (el && A().S.view === 'fines-fu') render(el); };
async function save(fines, status, noteText) {
  try {
    await API.call('tr_fu_set', { p_fines: fines, p_status: status, p_note: noteText });
    const paid = status && status.toLowerCase() === 'paid';
    (S.rows || []).forEach(r => { if (fines.includes(r.fine_no)) { if (status != null) { r.status = status; r.status_at = new Date().toISOString(); } if (noteText != null) r.note = noteText; } });
    if (paid && S.scope === 'open') S.rows = S.rows.filter(r => !fines.includes(r.fine_no));
    if (status && !STATUSES.some(x => x.toLowerCase() === status.toLowerCase()) && !S.custom.includes(status)) S.custom.push(status);
    Toast.ok(paid ? `${fines.length} moved to Paid` : 'Saved');
  } catch (e) { Toast.err(e.message); }
  rerender();
}
async function note(fineNo) {
  const r = (S.rows || []).find(x => x.fine_no === fineNo); if (!r) return;
  const v = await A().prompt(`Note — fine ${fineNo}`, 'What was agreed / said', r.note || '');
  if (v === null) return;
  await save([fineNo], null, v);
}
function pickStatus(sel) {
  Modal.open({ title: `Status for ${sel.length} fine${sel.length === 1 ? '' : 's'}`, size: 'narrow',
    body: `<label class="field"><span>Status</span><select class="select" id="fuPick">${[...STATUSES, ...S.custom].map(x => `<option>${esc(x)}</option>`).join('')}<option value="__own">✎ Type your own…</option></select></label>
      <label class="field" id="fuOwnL" hidden><span>Your status</span><input class="input" id="fuOwn" maxlength="60"></label>`,
    foot: '<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="fuPickOk">Save</button>',
    onOpen: m => { $('#fuPick', m).onchange = () => { $('#fuOwnL', m).hidden = $('#fuPick', m).value !== '__own'; };
      $('#fuPickOk', m).onclick = async () => { let v = $('#fuPick', m).value; if (v === '__own') v = $('#fuOwn', m).value.trim(); if (!v) return Toast.warn('Type the status.'); Modal.close(); await save(sel.map(r => r.fine_no), v, null); }; } });
}

global.TrFU = { route, invalidate, load, STATUSES };
})(window);
