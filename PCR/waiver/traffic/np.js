/* =====================================================================
   PRS · Traffic Fines · Non-Payable Fines (v75)
   #/fines/nonpayable — fines with Ticket Status "No" in the Dubai Police report: the company cannot pay them,
   the fine and its black points are transferred to the renter.
     · renter and rental by exact identifiers only (database: tr.np_info) — check / conflict / unmatched are shown,
       a person links or confirms; never by a similar name
     · black points transfer: pending → done / not required, notes, history
     · follow-ups: first notice + reminders at set intervals (Settings → Follow-ups), e-mail (Outlook draft via
       the Outlook helper, or downloaded .eml) and WhatsApp (wa.me with the text ready). Nothing is sent by itself;
       each prepared message is recorded once per step (tr.followups) and can be marked sent.
     · Abu Dhabi Police / Sharjah Police transfer forms (forms.js) — only for fines of those authorities
   Also the payment reminders of payable fines (Fines → Reminders due, and the fine panel).
   ===================================================================== */
(function (global) {
'use strict';
const { U, API, $, $$, icon, Toast, Modal, DataTable, Libs } = global.PCR;
const esc = U.esc;
const A = () => global.TrApp;
const F = () => global.TrForms;
const DAY = 86400000;
const money = n => (Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
const dmyhm = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(String(iso || '')); return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : dmy(iso); };
const hm12 = iso => { const m = /[T ](\d{2}):(\d{2})/.exec(String(iso || '')); if (!m) return ''; const h = +m[1]; return `${h % 12 || 12}:${m[2]} ${h >= 12 ? 'PM' : 'AM'}`; };
const longDate = iso => { const d = new Date(String(iso || '').slice(0, 10) + 'T00:00:00'); return isNaN(d) ? '' : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' }); };
const localIso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const okMail = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(e || '').trim());
function waNumber(m) {
  let d = String(m || '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (/^0\d{9}$/.test(d)) d = '971' + d.slice(1);          // 05x xxx xxxx (UAE mobile)
  if (/^5\d{8}$/.test(d)) d = '971' + d;
  return d.length >= 10 ? d : '';
}

/* ------------------------------ settings: follow-ups and forms ------------------------------ */
const STEPS_TXT = `1. Open the **MOI UAE** app (App Store / Google Play) and sign in with **UAE PASS**.
2. Tap **Services**, then **Traffic Services**.
3. Open **Traffic File** (My Traffic File).
4. Your **Traffic File Number** is shown at the top — take a screenshot.
5. Reply to this e-mail with the screenshot and a clear copy of your **driving licence** (front and back).
6. We submit the transfer of fine **{{fine_no}}** and its black points to your traffic file.
7. You receive a notification from the MOI UAE app when the transfer is done.
8. The fine then appears under **Fines** in your traffic file — pay it there (app, MOI website or any police service centre).`;
const DEFAULTS = {
  np: {
    days: [0, 3, 7, 14],
    first: {
      subject: 'Traffic Fine – Black Points Transfer Required | Fine No. {{fine_no}}',
      headline: 'Traffic fine **{{fine_no}}** — black points transfer required',
      body: `A traffic fine was issued by **{{authority}}** on **{{fine_date}} at {{fine_time}}** for the vehicle **{{plate}}** during your rental[[ (agreement **{{contract_no}}**)]].

This fine **cannot be paid by the rental company**: the authority requires the fine and its **black points** to be transferred to the traffic file of the driver.

To complete the transfer, please send us your **Traffic File Number**[[ (our records show **{{traffic_file_no}}** — please confirm it)]]. You can find it in the MOI UAE app:

${STEPS_TXT}

Please reply within **3 working days**. As per the rental agreement, traffic fines and black points incurred during the rental period are the responsibility of the renter.`,
      wa: `Dear {{customer_name}}, this is Premium Car Rentals. A traffic fine (No. {{fine_no}}, {{fine_date}} {{fine_time}}, {{authority}}, AED {{fine_amount}}) was issued during your rental of vehicle {{plate}}[[, agreement {{contract_no}}]]. It cannot be paid by us: the fine and its black points must be transferred to your traffic file. Please send us your Traffic File Number (MOI UAE app → Services → Traffic Services → Traffic File) and a copy of your driving licence. Thank you.`
    },
    reminder: {
      subject: 'Reminder {{reminder_no}}: Black Points Transfer Pending | Fine No. {{fine_no}}',
      headline: 'Reminder {{reminder_no}} — traffic fine **{{fine_no}}** is waiting for the black points transfer',
      body: `We wrote to you on **{{first_notice_date}}** about traffic fine **{{fine_no}}** ({{authority}}, {{fine_date}} at {{fine_time}}, vehicle **{{plate}}**). The fine cannot be paid by the rental company and must be transferred to your traffic file together with its black points.

We have not received your **Traffic File Number** yet. Please reply to this e-mail with a screenshot of your traffic file from the MOI UAE app (Services → Traffic Services → Traffic File) and a copy of your driving licence.`,
      wa: `Dear {{customer_name}}, reminder from Premium Car Rentals: traffic fine No. {{fine_no}} ({{authority}}, {{fine_date}}) must be transferred to your traffic file with its black points. Please send us your Traffic File Number (MOI UAE app → Traffic Services → Traffic File) and a copy of your driving licence. Thank you.`
    },
    final: {
      subject: 'Final Reminder: Black Points Transfer | Fine No. {{fine_no}}',
      headline: 'Final reminder — traffic fine **{{fine_no}}**',
      body: `Despite our messages since **{{first_notice_date}}**, the black points transfer of traffic fine **{{fine_no}}** ({{authority}}, {{fine_date}} at {{fine_time}}, vehicle **{{plate}}**) is still pending.

Please send your **Traffic File Number** and a copy of your driving licence **within 2 working days**. If we do not hear from you, we will proceed with the transfer using the details of your rental agreement and the authority's procedures.`,
      wa: `Dear {{customer_name}}, final reminder from Premium Car Rentals: traffic fine No. {{fine_no}} ({{authority}}, {{fine_date}}) is still waiting for the black points transfer to your traffic file. Please send your Traffic File Number and driving licence within 2 working days. Thank you.`
    }
  },
  pay: {
    days: [7, 14, 21],
    reminder: {
      subject: 'Payment Reminder {{reminder_no}} | Invoice {{invoice_no}} | AED {{amount}}',
      headline: 'Reminder {{reminder_no}} — invoice **{{invoice_no}}** of **AED {{amount}}** is unpaid',
      body: `This is a friendly reminder that invoice **{{invoice_no}}** for **{{count}} traffic fine(s)**[[ on rental **{{contract_no}}**]], sent on **{{invoice_emailed}}**, is still unpaid.

Please settle **AED {{amount}}** at your earliest convenience and reply to this e-mail with the payment confirmation. If you have already paid, please ignore this message and accept our thanks.`,
      wa: `Dear {{customer_name}}, reminder from Premium Car Rentals: invoice {{invoice_no}} for {{count}} traffic fine(s), AED {{amount}}, is still unpaid. Please settle it and send us the payment confirmation. Thank you.`
    },
    final: {
      subject: 'Final Payment Reminder | Invoice {{invoice_no}} | AED {{amount}}',
      headline: 'Final reminder — invoice **{{invoice_no}}** of **AED {{amount}}**',
      body: `Invoice **{{invoice_no}}** for **{{count}} traffic fine(s)**[[ on rental **{{contract_no}}**]], sent on **{{invoice_emailed}}**, is still unpaid despite our reminders.

Please settle **AED {{amount}}** **within 2 working days**. Unpaid traffic fines may be deducted from the security deposit as per the rental agreement.`,
      wa: `Dear {{customer_name}}, final reminder from Premium Car Rentals: invoice {{invoice_no}} (traffic fines, AED {{amount}}) is still unpaid. Please settle it within 2 working days — unpaid fines may be deducted from the deposit. Thank you.`
    }
  },
  forms: { writer: 'محمد محمود محمد حسين', applicant: 'محمد محمود محمد حسين', rep_name: 'محمد محمود', phone: '0525934906', service: 'points' }
};
const PLACEHOLDERS = {
  np: ['customer_name', 'fine_no', 'fine_date', 'fine_time', 'authority', 'plate', 'violation', 'fine_amount', 'contract_no', 'traffic_file_no', 'company_traffic_file', 'reminder_no', 'first_notice_date'],
  pay: ['customer_name', 'invoice_no', 'amount', 'count', 'contract_no', 'invoice_date', 'invoice_emailed', 'fines', 'reminder_no']
};
function conf() {
  const s = (A() && A().settings()) || {}, u = s.followups || {};
  const merge = (d, x) => { const o = JSON.parse(JSON.stringify(d)); if (!x) return o; Object.keys(o).forEach(k => { if (k === 'days') { if (Array.isArray(x.days) && x.days.length) o.days = x.days.map(Number).filter(n => Number.isFinite(n) && n >= 0); } else if (x[k]) Object.assign(o[k], Object.fromEntries(Object.entries(x[k]).filter(([, v]) => String(v || '').trim()))); }); return o; };
  return { np: merge(DEFAULTS.np, u.np), pay: merge(DEFAULTS.pay, u.pay), forms: Object.assign({}, DEFAULTS.forms, Object.fromEntries(Object.entries(s.forms || {}).filter(([, v]) => String(v || '').trim()))) };
}

/* ------------------------------ follow-up schedule ------------------------------ */
// non-payable: step 0 = first notice, steps 1… = reminders after N days from the first notice
function npNext(r) {
  const c = conf().np;
  if (r.category !== 'nonpayable') return { stop: 'Now payable (Ticket Status Yes)' };
  if (r.dp_state === 'cleared') return { stop: 'Paid to Dubai Police' };
  if (r.bp_status === 'transferred') return { stop: 'Transfer done' };
  if (r.bp_status === 'not_required') return { stop: 'Transfer not required' };
  if (r.np_fu_stop) return { stop: 'Reminders stopped' + (r.fu_stop_note ? ' — ' + r.fu_stop_note : '') };
  const sched = (r.followups || []).filter(x => x.track === 'nonpayable' && x.kind === 'scheduled' && x.status !== 'cancelled');
  const first = sched.filter(x => x.step === 0).sort((a, b) => String(a.at).localeCompare(String(b.at)))[0];
  if (!first) return { step: 0, due: new Date(), isDue: true, label: 'First notice' };
  for (let k = 1; k < c.days.length; k++) {
    if (sched.some(x => x.step === k)) continue;
    const due = new Date(new Date(first.at).getTime() + c.days[k] * DAY);
    return { step: k, due, isDue: Date.now() >= due.getTime(), label: k === c.days.length - 1 ? 'Final reminder' : `Reminder ${k}`, first: first.at };
  }
  return { done: true, first: first.at, label: 'All reminders prepared' };
}
// payable: the invoice e-mail is the notice; reminders N days after it
function payNext(r, fu) {
  const c = conf().pay;
  if (r.category === 'nonpayable' || !['invoiced', 'emailed'].includes(r.status)) return null;
  if (r.pay_fu_stop || (fu && fu.stop)) return { stop: 'Reminders stopped' + (r.fu_stop_note ? ' — ' + r.fu_stop_note : '') };
  if (!r.emailed_at) return { stop: 'Invoice not e-mailed yet' };
  const items = ((fu && fu.items) || []).filter(x => x.kind === 'scheduled' && x.status !== 'cancelled');
  for (let k = 1; k <= c.days.length; k++) {
    if (items.some(x => x.step === k)) continue;
    const due = new Date(new Date(r.emailed_at).getTime() + c.days[k - 1] * DAY);
    return { step: k, due, isDue: Date.now() >= due.getTime(), label: k === c.days.length ? 'Final reminder' : `Reminder ${k}` };
  }
  return { done: true, label: 'All reminders prepared' };
}
const payDue = (r, fu) => { const n = payNext(r, fu); return n && n.isDue ? n : null; };
const fuText = n => !n ? '—' : n.stop ? n.stop : n.done ? n.label : n.isDue ? `${n.label} due${n.step ? ' since ' + dmy(localIso(n.due)) : ''}` : `${n.label} on ${dmy(localIso(n.due))}`;

/* ------------------------------ state ------------------------------ */
const ST = { rows: null, scope: 'active', f: { q: '', emirate: '', from: '', to: '', bp: '', fu: '', state: '', kpi: '' }, can: {}, cleared: 0, nowPayable: 0, table: null, openId: null };
const STATE = { ok: ['Matched', 't-green', 'Renter and rental found by exact identifiers (or confirmed by hand)'], check: ['Check', 't-amber', 'Found, but a person has to confirm the renter'],
  conflict: ['Conflict', 't-rose', 'The sources disagree — check before contacting anyone'], unmatched: ['No rental', 't-rose', 'No rental found for this plate at the fine time'] };
const BP = { pending: ['Transfer pending', 't-amber'], transferred: ['Transfer done', 't-green'], not_required: ['Not required', 't-slate'] };
const emirateOf = r => F().emirateKey(r.source) || '';
const EM_LABEL = Object.fromEntries((global.TrForms ? global.TrForms.EMIRATES : []).map(([k, l]) => [k, l]));

async function load(force) {
  if (ST.rows && !force) return ST.rows;
  const r = await API.call('tr_np_list', { p_scope: ST.scope });
  ST.rows = r.rows || []; ST.can = r.can || {}; ST.cleared = r.cleared || 0; ST.nowPayable = r.now_payable || 0;
  if (r.settings && A()) A().S.settings = r.settings;
  if (A()) { A().S.npCount = ST.rows.filter(x => x.category === 'nonpayable' && x.dp_state === 'listed').length; const nb = $('[data-badge="np"]'); if (nb) nb.textContent = A().S.npCount || ''; }
  return ST.rows;
}
function invalidate() { ST.rows = null; }
async function route(el, force) {
  if (!ST.rows || force) el.innerHTML = A().skeleton();
  await load(force);
  render(el);
}
function replace(list) {
  (list || []).forEach(n => { const i = ST.rows.findIndex(r => r.id === n.id); if (i >= 0) ST.rows[i] = n; else ST.rows.push(n); });
}

/* ------------------------------ the list ------------------------------ */
function filtered() {
  const f = ST.f, q = f.q.trim().toLowerCase();
  return (ST.rows || []).filter(r => {
    const n = npNext(r);
    if (f.kpi === 'outstanding' && !(r.category === 'nonpayable' && r.dp_state === 'listed')) return false;
    if (f.kpi === 'pending' && !(r.category === 'nonpayable' && r.dp_state === 'listed' && r.bp_status === 'pending')) return false;
    if (f.kpi === 'done' && r.bp_status !== 'transferred') return false;
    if (f.kpi === 'due' && !n.isDue) return false;
    if (f.kpi === 'unmatched' && r.state === 'ok') return false;
    if (f.kpi === 'cleared' && r.dp_state !== 'cleared') return false;
    if (q && ![r.ticket_no, r.customer_name, r.mobile, r.email, `${r.plate_code} ${r.plate_no}`, `${r.plate_code}${r.plate_no}`, r.contract_no, r.agreement_no, r.offense].some(x => String(x || '').toLowerCase().includes(q))) return false;
    if (f.emirate && emirateOf(r) !== f.emirate) return false;
    if (f.from && String(r.fine_at || '').slice(0, 10) < f.from) return false;
    if (f.to && String(r.fine_at || '').slice(0, 10) > f.to) return false;
    if (f.bp && r.bp_status !== f.bp) return false;
    if (f.state && r.state !== f.state) return false;
    if (f.fu === 'due' && !n.isDue) return false;
    if (f.fu === 'waiting' && !(n.step != null && !n.isDue)) return false;
    if (f.fu === 'prepared' && !(r.followups || []).some(x => x.track === 'nonpayable' && x.status === 'prepared')) return false;
    if (f.fu === 'none' && (r.followups || []).some(x => x.track === 'nonpayable' && x.status !== 'cancelled')) return false;
    if (f.fu === 'stopped' && !n.stop) return false;
    return true;
  });
}
function render(el) {
  const rows = ST.rows || [], kp = A().kpi;
  const active = rows.filter(r => r.category === 'nonpayable' && r.dp_state === 'listed');
  const pending = active.filter(r => r.bp_status === 'pending'), done = rows.filter(r => r.bp_status === 'transferred');
  const due = rows.filter(r => npNext(r).isDue), unm = rows.filter(r => r.state !== 'ok' && r.category === 'nonpayable' && r.dp_state === 'listed');
  const fee = l => money(l.reduce((t, r) => t + Number(r.report_fee || 0), 0));
  const f = ST.f, edit = !!ST.can.edit;
  const ems = [...new Set(rows.map(emirateOf).filter(Boolean))];
  el.innerHTML = `
    <div class="kpis tr-kpis tr-np-kpis">
      ${kp('t-rose', 'alert', 'Outstanding', active.length, `AED ${fee(active)} · listed at Dubai Police`, 'outstanding')}
      ${kp('t-amber', 'clock', 'Pending transfers', pending.length, 'black points not transferred yet', 'pending')}
      ${kp('t-green', 'check', 'Transfers done', done.length, 'waiting for the renter to pay', 'done')}
      ${kp('t-blue', 'mail', 'Awaiting follow-up', due.length, 'notice / reminder due now', 'due')}
      ${kp('t-violet', 'people', 'Unmatched / to check', unm.length, 'renter or rental not certain', 'unmatched')}
      ${kp('t-slate', 'receipt', 'Cleared', ST.scope === 'all' ? rows.filter(r => r.dp_state === 'cleared').length : ST.cleared, 'paid to Dubai Police', 'cleared')}
    </div>
    <div class="tr-bar tr-np-filters">
      <input class="input input-sm" data-f="q" placeholder="Fine no., customer, plate, contract…" value="${esc(f.q)}" style="min-width:220px">
      <select class="select input-sm" data-f="emirate"><option value="">All authorities</option>${ems.map(k => `<option value="${k}" ${f.emirate === k ? 'selected' : ''}>${esc(EM_LABEL[k] || k)}</option>`).join('')}</select>
      <input type="date" class="input input-sm" data-f="from" value="${esc(f.from)}" title="Fine date from"><input type="date" class="input input-sm" data-f="to" value="${esc(f.to)}" title="Fine date to">
      <select class="select input-sm" data-f="bp"><option value="">Any transfer status</option>${Object.entries(BP).map(([k, v]) => `<option value="${k}" ${f.bp === k ? 'selected' : ''}>${v[0]}</option>`).join('')}</select>
      <select class="select input-sm" data-f="fu"><option value="">Any follow-up</option>${[['due', 'Due now'], ['waiting', 'Next one scheduled'], ['prepared', 'Prepared, not marked sent'], ['none', 'Not contacted yet'], ['stopped', 'Stopped / finished']].map(([k, l]) => `<option value="${k}" ${f.fu === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <select class="select input-sm" data-f="state"><option value="">Any match</option>${Object.entries(STATE).map(([k, v]) => `<option value="${k}" ${f.state === k ? 'selected' : ''}>${v[0]}</option>`).join('')}</select>
      <span class="spacer"></span>
      <select class="select input-sm" data-scope><option value="active" ${ST.scope === 'active' ? 'selected' : ''}>Listed at Dubai Police</option><option value="all" ${ST.scope === 'all' ? 'selected' : ''}>All, incl. cleared &amp; now payable (history)</option></select>
      ${Object.values(f).some(Boolean) ? '<button class="btn btn-sm ghost" data-clear>Clear filters</button>' : ''}
    </div>
    <p class="tr-hint">Ticket Status <b>No</b> in the Dubai Police report: the fine cannot be paid by the company — it and its black points go to the renter's traffic file. Not charged by PRS. A fine shown as <b>Yes</b> in a later report moves to Fines (payable); a fine missing from a complete report is marked <b>Paid to Dubai Police</b>. Contact only renters marked <span class="chip sm t-green">Matched</span>.${ST.nowPayable ? ` ${ST.nowPayable} former non-payable fine(s) are payable now (see “All”).` : ''}</p>
    <div id="npTable"></div>`;
  const cols = [
    { key: 'fine_at', label: 'Date & time', html: r => `<span class="mono">${dmyhm(r.fine_at) || esc(r.fine_when)}</span>`, get: r => r.fine_at || '' },
    { key: 'ticket_no', label: 'Fine No.', html: r => `<b class="mono">${esc(r.ticket_no)}</b><span class="tr-sub">${esc(r.source)}</span>` },
    { key: 'plate', label: 'Plate', html: r => `<span class="tr-plate">${esc(r.plate_code)} ${esc(r.plate_no)}</span><span class="tr-sub">${esc(r.vehicle || r.plate_category || '')}</span>`, get: r => `${r.plate_code} ${r.plate_no}` },
    { key: 'offense', label: 'Violation', html: r => `<span class="tr-clip" title="${esc(r.offense)}">${esc(r.offense)}</span><span class="tr-sub">AED ${money(r.report_fee)}</span>` },
    { key: 'customer_name', label: 'Renter · contact', html: r => `<span class="tr-name">${esc(r.customer_name || '—')}</span><span class="tr-sub">${esc([r.mobile, r.email].filter(Boolean).join(' · ') || 'no contact details')}</span>`, get: r => r.customer_name || '' },
    { key: 'contract_no', label: 'Rental', html: r => `<span class="mono">${esc(r.agreement_no || (r.contract_no ? 'CN ' + r.contract_no : '—'))}</span><span class="tr-sub"><span class="chip sm ${STATE[r.state][1]}" title="${esc(STATE[r.state][2])}">${STATE[r.state][0]}</span></span>`, get: r => r.agreement_no || r.contract_no || '' },
    { key: 'bp_status', label: 'Transfer', html: r => `<span class="chip ${BP[r.bp_status][1]}">${BP[r.bp_status][0]}</span>${r.dp_state === 'cleared' ? '<span class="tr-sub tr-dp">Paid to Dubai Police</span>' : ''}${r.category === 'payable' ? '<span class="tr-sub tr-dp">Now payable (Yes)</span>' : ''}`, get: r => BP[r.bp_status][0] },
    { key: 'fu', label: 'Follow-up', html: r => { const n = npNext(r), c = (r.followups || []).filter(x => x.track === 'nonpayable' && x.status !== 'cancelled').length; return `<span class="${n.isDue ? 'tr-due' : ''}">${esc(fuText(n))}</span><span class="tr-sub">${c ? `${c} message${c === 1 ? '' : 's'} prepared` : 'not contacted'}</span>`; }, get: r => fuText(npNext(r)) },
    { key: 'form', label: 'Form', html: r => { const k = F().kindOf(r.source); return k ? `<span class="chip sm ${k === 'ad' ? 't-teal' : 't-indigo'}">${k === 'ad' ? 'Abu Dhabi' : 'Sharjah'}</span>` : '<span class="muted">—</span>'; }, get: r => F().kindOf(r.source) || '' }
  ];
  const bulk = edit ? `<button class="btn btn-xs btn-primary" data-nb="email">Prepare e-mails</button><button class="btn btn-xs" data-nb="transferred">Mark transfer done</button><button class="btn btn-xs" data-nb="verify">Confirm renter</button><button class="btn btn-xs" data-nb="stop">Stop reminders</button><button class="btn btn-xs" data-nb="resume">Resume reminders</button>` : '';
  const t = new DataTable($('#npTable', el), { title: 'Non-Payable Fines', exportName: 'non_payable_fines', rowKey: r => r.id, selectable: edit, bulk, pageSize: 50, psKey: 'tr_ps',
    sort: { key: 'fine_at', dir: 'desc' }, columns: cols, onRowClick: r => open(r.id), emptyText: rows.length ? 'Nothing matches the filters.' : 'No non-payable fines — every fine of the latest report has Ticket Status Yes.', canExport: !!ST.can.export, search: false });
  t.setRows(filtered());
  ST.table = t;
  $$('[data-stage]', el).forEach(k => { k.classList.toggle('on', k.dataset.stage === f.kpi); });
  el.onclick = async e => {
    const k = e.target.closest('[data-stage]'); if (k && !e.target.closest('#npTable')) { f.kpi = f.kpi === k.dataset.stage ? '' : k.dataset.stage; render(el); return; }
    if (e.target.closest('[data-clear]')) { Object.keys(f).forEach(x => { f[x] = ''; }); render(el); return; }
    const b = e.target.closest('[data-nb]'); if (!b) return;
    e.stopPropagation();
    const sel = t.selectedRows(); if (!sel.length) return Toast.warn('Select fines first.');
    try { await bulk_(b.dataset.nb, sel); } catch (err) { Toast.err(err.message); }
  };
  let tm = null;
  el.oninput = e => { const x = e.target.closest('[data-f="q"]'); if (!x) return; clearTimeout(tm); tm = setTimeout(() => { f.q = x.value; t.setRows(filtered()); }, 200); };
  el.onchange = async e => {
    const x = e.target.closest('[data-f]'); if (x && x.dataset.f !== 'q') { f[x.dataset.f] = x.value; render(el); return; }
    if (e.target.matches('[data-scope]')) { ST.scope = e.target.value; el.innerHTML = A().skeleton(); await load(true); render(el); }
  };
}
const rerender = () => { const el = $('#view-np'); if (el && A().S.view === 'fines-np') render(el); };

async function act(ids, action, data) {
  const res = await API.call('tr_np_action', { p_ids: ids, p_action: action, p_data: data || {} });
  replace(res.rows); rerender();
  return res;
}
async function bulk_(what, sel) {
  const P = A().prompt;
  if (what === 'email') return prepare(sel, 'email');
  if (what === 'transferred') { const note = await P(`Black points transfer done for ${sel.length} fine${sel.length === 1 ? '' : 's'}`, 'Note (e.g. transferred to traffic file 12345678 on MOI)'); if (note === null) return; await act(sel.map(r => r.id), 'transferred', { note }); return Toast.ok('Marked transfer done', 'Their reminders stop.'); }
  if (what === 'stop') { const reason = await P(`Stop black points reminders for ${sel.length} fine${sel.length === 1 ? '' : 's'}`, 'Reason'); if (!reason) return; await act(sel.map(r => r.id), 'stop', { track: 'nonpayable', reason }); return Toast.ok('Reminders stopped'); }
  if (what === 'resume') { await act(sel.map(r => r.id), 'resume', { track: 'nonpayable' }); return Toast.ok('Reminders resumed'); }
  if (what === 'verify') {
    const can = sel.filter(r => r.state !== 'ok' && r.info && r.info.rental && r.customer_id);
    if (!can.length) return Toast.warn('Only fines with a rental and a customer that are not confirmed yet can be confirmed. Open a fine to link the renter.');
    const ok = await Modal.confirm(`Confirm the renter of ${can.length} fine${can.length === 1 ? '' : 's'}?`, `${can.map(r => `${esc(r.ticket_no)} → ${esc(r.customer_name)} (${esc(r.agreement_no || 'CN ' + r.contract_no)})`).join('<br>')}<br><br>Only confirm after checking the rental agreement and the customer record. Conflicts: ${can.filter(r => r.state === 'conflict').length}.`, 'Confirm');
    if (!ok) return; await act(can.map(r => r.id), 'verify', {}); return Toast.ok('Confirmed');
  }
}

/* ------------------------------ messages ------------------------------ */
function sendSettings() {
  const s = A().settings();
  return { from: s.from, cc: String(s.cc || '').split(/[;,]/).map(x => x.trim()).filter(Boolean), sign: { name: s.sign_name, title: s.sign_title }, web: s.web, phone: s.phone, address: s.address };
}
function npVars(r, step, first) {
  const c = conf().np, F_ = F();
  return { customer_name: r.customer_name || 'Customer', fine_no: r.ticket_no, fine_date: longDate(r.fine_at), fine_time: hm12(r.fine_at), authority: r.source || '', plate: `${r.plate_code} ${r.plate_no}`.trim(),
    violation: String(r.offense || '').split(' / ').pop().trim(), violation_ar: F_.violationAr(r.offense), fine_amount: money(r.report_fee), contract_no: r.agreement_no || (r.contract_no ? String(r.contract_no) : ''),
    traffic_file_no: (r.extra && r.extra.traffic_file_no) || '', company_traffic_file: r.traffic_file_no || '', reminder_no: step > 0 ? String(step) : '',
    first_notice_date: first ? longDate(String(first).slice(0, 10)) : longDate(new Date().toISOString()), total_reminders: String(c.days.length - 1) };
}
function npTpl(step) { const c = conf().np; return step === 0 ? c.first : step >= c.days.length - 1 ? c.final : c.reminder; }
// e-mail (Outlook draft / .eml) or WhatsApp for non-payable fines: first notice / next reminder; manual = an extra reminder now
async function prepare(rows, channel, manual) {
  const A_ = A(), ready = [], skip = [];
  for (const r of rows) {
    const n = npNext(r);
    if (r.state !== 'ok') { skip.push(`${r.ticket_no}: renter not confirmed (${STATE[r.state][0]})`); continue; }
    if (n.stop) { skip.push(`${r.ticket_no}: ${n.stop}`); continue; }
    if (n.done && !manual) { skip.push(`${r.ticket_no}: all reminders prepared — use “Extra reminder”`); continue; }
    if (!manual && !n.isDue) { skip.push(`${r.ticket_no}: ${n.label} is due on ${dmy(localIso(n.due))} — use “Extra reminder” to write now`); continue; }
    if (channel === 'email' && !okMail(r.email)) { skip.push(`${r.ticket_no}: no valid e-mail`); continue; }
    if (channel === 'whatsapp' && !waNumber(r.mobile)) { skip.push(`${r.ticket_no}: no mobile number`); continue; }
    ready.push([r, n]);
  }
  if (!ready.length) { Modal.open({ title: 'Nothing to prepare', size: 'narrow', body: `<p class="muted">${skip.map(esc).join('<br>')}</p>`, foot: '<button class="btn btn-primary" data-close>OK</button>' }); return; }
  if (channel === 'whatsapp' && ready.length > 1) return Toast.warn('WhatsApp: one fine at a time (each opens its own chat).');
  if (ready.length > 1 || skip.length) {
    const ok = await Modal.confirm(`Prepare ${ready.length} e-mail${ready.length === 1 ? '' : 's'}?`, `Each renter gets their own e-mail with the traffic ticket attached. Each opens in Outlook (or is downloaded) for you to check and press Send — nothing is sent by itself.${skip.length ? `<br><br><b>Skipped (${skip.length}):</b><br>${skip.slice(0, 12).map(esc).join('<br>')}` : ''}`, 'Prepare');
    if (!ok) return;
  }
  const J = channel === 'email' ? await A_.pdfLib() : null;
  let opened = 0, saved = 0, dup = 0;
  for (const [r, n] of ready) {
    try {
      const step = manual ? (n.step > 0 ? n.step : conf().np.days.length - 1) : n.step;
      const T = npTpl(step), vars = npVars(r, step, n.first);
      const kind = manual ? 'manual' : 'scheduled';
      if (channel === 'whatsapp') {
        const txt = global.TrDocs.fillTpl(T.wa, vars);
        const lg = await API.call('tr_followup_log', { p_ids: [r.id], p_track: 'nonpayable', p_step: step, p_channel: 'whatsapp', p_kind: kind, p_recipient: r.mobile, p_note: '' });
        if (!(lg.logged || []).length) { dup += 1; continue; }
        global.open(`https://wa.me/${waNumber(r.mobile)}?text=${encodeURIComponent(txt)}`, '_blank', 'noopener');
        opened += 1; continue;
      }
      const lg = await API.call('tr_followup_log', { p_ids: [r.id], p_track: 'nonpayable', p_step: step, p_channel: 'email', p_kind: kind, p_recipient: r.email, p_note: '' });
      if (!(lg.logged || []).length) { dup += 1; continue; }
      const d = Object.assign({ kind: 'fines', name: r.customer_name, to: r.email, vars, tpl: { subject: T.subject, headline: T.headline, body: T.body, attach: 'Please **Download** the attached traffic fine ticket for the details**!**',
        lines: ['Fine No. **{{fine_no}}** – {{fine_date}}, {{fine_time}} – {{authority}}', 'Vehicle **{{plate}}** – AED {{fine_amount}}', '{{violation}}'] } }, sendSettings());
      const tk = await global.TrDocs.ticketPdf(J, [A_.ticketOf(r)], { emirate: A_.settings().emirate });
      const eml = global.TrDocs.makeEml(d, [{ name: `Fine ticket ${r.ticket_no}.pdf`, mime: 'application/pdf', bytes: new Uint8Array(tk.output('arraybuffer')) }]);
      const blob = new Blob([eml], { type: 'message/rfc822' }), fname = `Black points ${r.ticket_no} ${A_.safe(r.customer_name)}.eml`;
      if (await A_.helperOpen(blob, fname)) opened += 1; else { A_.saveBlob(blob, fname); saved += 1; }
      if (ready.length > 1) await new Promise(res => setTimeout(res, 400));
    } catch (e) { Toast.err(`${r.ticket_no}: ${e.message}`); }
  }
  await load(true); rerender();
  if (ST.openId) open(ST.openId);
  if (dup) Toast.warn(`${dup} already prepared for this step — not prepared twice.`, 'Cancel the earlier one in the fine’s Follow-ups to prepare it again.');
  if (channel === 'whatsapp') { if (opened) Toast.ok('WhatsApp opened with the message ready', 'Press send in WhatsApp, then “Mark sent” here.'); return; }
  if (opened || saved) Toast.ok(opened ? `${opened} e-mail${opened === 1 ? '' : 's'} opened in Outlook` : `${saved} e-mail draft${saved === 1 ? '' : 's'} downloaded`, opened ? 'Check each one, press Send, then “Mark sent”.' : 'Open the .eml files in Outlook to send them. The Outlook helper opens them directly.');
}

/* ------------------------------ payment reminders (payable fines) ------------------------------ */
function payPanel(r, fu, edit) {
  const n = payNext(r, fu), items = ((fu && fu.items) || []);
  return `<div class="panel"><h4>${icon('mail')}Payment reminders</h4>
    <p class="tr-note ${n && n.isDue ? 'warn' : ''}">${r.emailed_at ? `Invoice e-mailed ${dmy(r.emailed_at)}. ` : 'The invoice e-mail is the first notice — e-mail it first. '}${esc(fuText(n))}.</p>
    ${items.length ? `<div class="timeline">${items.map(x => fuLine(x)).join('')}</div>` : ''}
    ${edit ? `<div class="tr-actions">${n && !n.stop && !n.done ? `<button class="btn btn-sm ${n.isDue ? 'btn-primary' : ''}" data-pay="email">${icon('mail')}${n.isDue ? 'Prepare ' + n.label.toLowerCase() : 'Reminder now'}</button><button class="btn btn-sm" data-pay="whatsapp">WhatsApp</button>` : ''}
      ${r.pay_fu_stop ? '<button class="btn btn-sm ghost" data-pay="resume">Resume reminders</button>' : '<button class="btn btn-sm ghost" data-pay="stop">Stop reminders</button>'}</div>` : ''}</div>`;
}
const fuLine = x => `<div class="tl ${x.status === 'cancelled' ? 'off' : ''}"><b>${x.kind === 'manual' ? 'Extra reminder' : x.step === 0 ? (x.track === 'payable' ? 'Payment notice' : 'First notice') : x.track === 'nonpayable' && x.step >= conf().np.days.length - 1 ? 'Final reminder' : 'Reminder ' + x.step} · ${x.channel === 'email' ? 'e-mail' : 'WhatsApp'} · <span class="chip sm ${x.status === 'sent' ? 't-green' : x.status === 'cancelled' ? 't-slate' : 't-amber'}">${x.status === 'sent' ? 'Sent' : x.status === 'cancelled' ? 'Cancelled' : 'Prepared'}</span></b>
  <small>${new Date(x.at).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}${x.by ? ' · ' + esc(x.by) : ''}${x.recipient ? ' · ' + esc(x.recipient) : ''}${x.sent_at ? ' · sent ' + dmy(x.sent_at) : ''}</small>
  ${x.status === 'prepared' && ST.can.edit !== false ? `<span class="tl-acts"><button class="btn btn-xs" data-fu-mark="${x.id}" data-st="sent">Mark sent</button><button class="btn btn-xs ghost" data-fu-mark="${x.id}" data-st="cancelled">Cancel</button></span>` : ''}</div>`;
async function payPanelClick(e, r) {
  const m = e.target.closest('[data-fu-mark]');
  if (m) { await API.call('tr_followup_mark', { p_id: Number(m.dataset.fuMark), p_status: m.dataset.st }); await A().load('fines', true); A().openRecord('fines', r.id); return true; }
  const b = e.target.closest('[data-pay]'); if (!b) return false;
  const w = b.dataset.pay;
  if (w === 'stop') { const reason = await A().prompt('Stop payment reminders', 'Reason (e.g. customer promised to pay on …)'); if (!reason) return true; await API.call('tr_np_action', { p_ids: [r.id], p_action: 'stop', p_data: { track: 'payable', reason } }); }
  else if (w === 'resume') await API.call('tr_np_action', { p_ids: [r.id], p_action: 'resume', p_data: { track: 'payable' } });
  else { await payReminders([r], w, true); return true; }
  await A().load('fines', true); A().openRecord('fines', r.id); if (A().S.view === 'fines') A().renderList($('#view-fines'), 'fines');
  return true;
}
// one reminder per invoice (all its fines), e-mail with the invoice PDF and tickets, or WhatsApp
async function payReminders(sel, channel = 'email', fromPanel = false) {
  const A_ = A(), S = A_.S;
  const rows = sel.filter(r => ['invoiced', 'emailed'].includes(r.status) && r.invoice_id && r.category !== 'nonpayable');
  if (!rows.length) return Toast.warn('Payment reminders are for invoiced fines that are not paid.');
  const invIds = [...new Set(rows.map(r => r.invoice_id))];
  const invs = (await API.call('tr_invoices', { p_kind: 'fines', p_ids: invIds })).filter(i => i.status === 'issued');
  const jobs = [], skip = [];
  for (const inv of invs) {
    const fines = (S.data.fines || []).filter(r => r.invoice_id === inv.id);
    const nx = fines.map(r => payNext(r, S.fu && S.fu.get(r.id))).filter(Boolean);
    const stop = nx.find(x => x.stop); if (stop) { skip.push(`${inv.invoice_no}: ${stop.stop}`); continue; }
    const pend = nx.filter(x => !x.done).sort((a, b) => a.step - b.step)[0];
    const manual = !pend || !pend.isDue;
    if (manual && !fromPanel) { skip.push(`${inv.invoice_no}: ${pend ? `${pend.label} due ${dmy(localIso(pend.due))}` : 'all reminders prepared'}`); continue; }
    if (channel === 'email' && !okMail(inv.email)) { skip.push(`${inv.invoice_no}: no valid e-mail`); continue; }
    if (channel === 'whatsapp' && !waNumber(inv.mobile)) { skip.push(`${inv.invoice_no}: no mobile number`); continue; }
    jobs.push({ inv, fines, step: pend ? pend.step : conf().pay.days.length, manual });
  }
  if (!jobs.length) { Modal.open({ title: 'No reminder to prepare', size: 'narrow', body: `<p class="muted">${skip.map(esc).join('<br>') || 'Nothing is due.'}</p>`, foot: '<button class="btn btn-primary" data-close>OK</button>' }); return; }
  if (channel === 'whatsapp' && jobs.length > 1) return Toast.warn('WhatsApp: one invoice at a time.');
  if (jobs.length > 1 || skip.length) { if (!(await Modal.confirm(`Prepare ${jobs.length} payment reminder${jobs.length === 1 ? '' : 's'}?`, `One per invoice, with the invoice and the tickets attached. Nothing is sent by itself.${skip.length ? `<br><br><b>Skipped:</b><br>${skip.slice(0, 12).map(esc).join('<br>')}` : ''}`, 'Prepare'))) return; }
  const J = channel === 'email' ? await A_.pdfLib() : null, c = conf().pay;
  let n = 0, dup = 0;
  for (const j of jobs) {
    const inv = j.inv, T = j.step >= c.days.length ? c.final : c.reminder;
    const vars = { customer_name: inv.customer_name, invoice_no: inv.invoice_no, amount: money(inv.total), count: String((inv.lines || []).length), contract_no: inv.agreement_no || (inv.contract_no ? String(inv.contract_no) : ''),
      invoice_date: longDate(inv.invoice_date), invoice_emailed: longDate(String(j.fines.map(r => r.emailed_at).filter(Boolean).sort()[0] || inv.invoice_date)), fines: (inv.lines || []).map(l => l.ref).join(', '), reminder_no: String(j.step) };
    try {
      const lg = await API.call('tr_followup_log', { p_ids: j.fines.map(r => r.id), p_track: 'payable', p_step: j.step, p_channel: channel, p_kind: j.manual ? 'manual' : 'scheduled', p_recipient: channel === 'email' ? inv.email : inv.mobile, p_note: inv.invoice_no });
      if (!(lg.logged || []).length) { dup += 1; continue; }
      if (channel === 'whatsapp') { global.open(`https://wa.me/${waNumber(inv.mobile)}?text=${encodeURIComponent(global.TrDocs.fillTpl(T.wa, vars))}`, '_blank', 'noopener'); n += 1; continue; }
      const d = Object.assign({ kind: 'fines', name: inv.customer_name, to: inv.email, vars, tpl: { subject: T.subject, headline: T.headline, body: T.body, attach: 'Please **Download** the attached invoice and traffic fine tickets**!**',
        lines: (inv.lines || []).slice(0, 30).map(l => `Fine No. **${l.ref}** – ${A_.whenText(l.date) || l.when || ''} – AED ${money(l.total)}`) } }, sendSettings());
      const atts = [{ name: `${inv.invoice_no} ${A_.safe(inv.customer_name)}.pdf`, mime: 'application/pdf', bytes: new Uint8Array(global.TrDocs.invoicePdf(J, inv).output('arraybuffer')) }];
      const tk = await global.TrDocs.ticketPdf(J, j.fines.map(A_.ticketOf), { emirate: A_.settings().emirate });
      atts.push({ name: `Fine tickets ${inv.invoice_no}.pdf`, mime: 'application/pdf', bytes: new Uint8Array(tk.output('arraybuffer')) });
      const blob = new Blob([global.TrDocs.makeEml(d, atts)], { type: 'message/rfc822' }), fname = `Payment reminder ${inv.invoice_no} ${A_.safe(inv.customer_name)}.eml`;
      if (!(await A_.helperOpen(blob, fname))) A_.saveBlob(blob, fname);
      n += 1;
    } catch (e) { Toast.err(`${inv.invoice_no}: ${e.message}`); }
  }
  await A_.load('fines', true);
  if (S.view === 'fines') A_.renderList($('#view-fines'), 'fines');
  if (S.openId) A_.openRecord('fines', S.openId);
  if (dup) Toast.warn(`${dup} reminder(s) were already prepared for this step — not prepared twice.`);
  if (n) Toast.ok(`${n} payment reminder${n === 1 ? '' : 's'} prepared`, channel === 'email' ? 'Check each e-mail in Outlook and press Send, then “Mark sent”.' : 'Press send in WhatsApp, then “Mark sent”.');
}

/* ------------------------------ the side panel ------------------------------ */
async function open(id) {
  ST.openId = id;
  const P = A().Panel, base = (ST.rows || []).find(r => r.id === id) || {};
  P.open(`<div class="dr-head"><div class="dr-id"><span class="avatar">${icon('alert')}</span><div><h2>Fine ${esc(base.ticket_no || '')}</h2><p><span class="skeleton" style="display:inline-block;height:11px;width:160px"></span></p></div></div><button class="icon-btn ghost close" data-close>${icon('x')}</button></div><div class="dr-body"><div class="skeleton" style="height:300px"></div></div>`);
  let r;
  try { r = await API.call('tr_np_get', { p_id: id }); } catch (e) { Toast.err(e.message); return P.close(); }
  if (ST.openId !== id) return;
  r.extra = r.customer_extra || null;
  const i = (ST.rows || []).findIndex(x => x.id === id); if (i >= 0) ST.rows[i] = Object.assign({}, ST.rows[i], r);
  panel(r);
}
function panel(r) {
  const P = A().Panel, edit = !!r.can_edit, info = r.info || {}, rk = info.rental, st = STATE[r.state] || STATE.unmatched, bp = BP[r.bp_status], n = npNext(r);
  const kind = F().kindOf(r.source), cu = r.customer;
  const fus = (r.followups || []).filter(x => x.track === 'nonpayable');
  const html = `
    <div class="dr-head"><div class="dr-id"><span class="avatar">${icon('alert')}</span><div style="min-width:0">
      <h2>Fine ${esc(r.ticket_no)}</h2><p><span class="tr-plate">${esc(r.plate_code)} ${esc(r.plate_no)}</span>${esc(r.vehicle || '')} · ${esc(dmyhm(r.fine_at))} · ${esc(r.source)}</p></div></div>
      <div class="dr-chips"><span class="chip t-rose">Non-payable</span><span class="chip ${st[1]}">${st[0]}</span><span class="chip ${bp[1]}">${bp[0]}</span>${r.dp_state === 'cleared' ? '<span class="chip t-slate">Paid to Dubai Police</span>' : ''}${r.category === 'payable' ? '<span class="chip t-green">Now payable</span>' : ''}</div>
      <button class="icon-btn ghost close" data-close>${icon('x')}</button></div>
    <div class="dr-body">
      ${r.category === 'payable' ? `<div class="tr-okbox">Ticket Status is <b>Yes</b> now (since ${dmyhm(r.category_changed_at)}): this fine is payable and follows the normal fines workflow. Black points follow-ups have stopped. <a href="#/fines" data-open-fine>Open in Fines</a></div>` : ''}
      ${r.dp_state === 'cleared' ? `<div class="tr-okbox">Paid to Dubai Police — not in the complete report of ${dmyhm(r.dp_cleared_at)}. Reminders stopped.</div>` : ''}
      ${r.invoice_no && r.category === 'nonpayable' ? `<div class="tr-warn">Invoiced (${esc(r.invoice_no)}) before it was known as non-payable — check the invoice.</div>` : ''}
      <div class="money-grid tr-money"><div class="money"><small>Fine (authority)</small><b>${money(r.report_fee)}</b></div><div class="money"><small>Charged by PRS</small><b>0.00</b></div><div class="money hl"><small>Follow-up</small><b style="font-size:13px">${esc(fuText(n))}</b></div></div>

      <div class="panel"><h4>${icon('people')}Renter &amp; rental</h4>
        <p class="tr-note ${r.state === 'ok' ? '' : 'warn'}"><b>${st[0]}</b> — ${esc(st[2])}${info.customer_basis ? ` · customer: ${esc(info.customer_basis)}` : ''}</p>
        ${(info.conflicts || []).map(c => `<div class="tr-warn">${esc(c)}</div>`).join('')}
        ${(info.notes || []).map(c => `<p class="tr-note">${esc(c)}</p>`).join('')}
        <dl class="kv">
          ${rk ? `<dt>Rental</dt><dd><b>${rk.agreement_no ? esc(rk.agreement_no) : 'CN ' + esc(rk.contract_no)}</b>${rk.agreement_no && rk.contract_no ? ` · CN ${esc(rk.contract_no)}` : ''} <small class="muted">(${esc(rk.how || '')})</small></dd>
            <dt>Period</dt><dd>${rk.start ? dmyhm(rk.start) : '—'} → ${rk.end ? dmyhm(rk.end) : rk.open ? 'still open' : '—'}</dd>` : `<dt>Rental</dt><dd class="muted">${esc(r.match_note || 'No rental found at the fine time.')}</dd>`}
          <dt>Renter</dt><dd>${cu ? `<a href="../customers/#/customer/${cu.id}" target="_blank" rel="noopener">${esc(cu.name)} ↗</a> <small class="muted">#${cu.id}</small>` : `<span class="muted">${esc(r.customer_name || 'not found in the Customers Base')}</span>`}</dd>
          <dt>Contact</dt><dd>${esc(r.mobile || '—')}${r.email ? ' · ' + esc(r.email) : ''}</dd>
          ${cu ? `<dt>Nationality</dt><dd>${esc(cu.nationality || '—')}${cu.nationality ? ` · ${esc(F().countryAr(cu.nationality))}` : ''}</dd><dt>Licence</dt><dd>${cu.dl_no ? esc(cu.dl_no) + (cu.dl_expiry ? ` · expires ${dmy(cu.dl_expiry)}` : '') : edit ? '<span class="muted">not in the Customers Base</span>' : '<span class="muted">hidden</span>'}</dd>` : ''}
          ${info.caryaati ? `<dt>Caryaati report</dt><dd>CN ${esc(info.caryaati.contract_no || '—')} · ${esc(info.caryaati.customer || '')}${info.caryaati.inv_no ? ` · ${esc(info.caryaati.inv_no)} (${esc(info.caryaati.status || '')})` : ''}</dd>` : ''}
        </dl>
        ${edit ? `${(info.candidates || []).length > 1 || (info.candidates || []).length === 1 && r.state !== 'ok' ? `<div class="tr-cands"><small class="muted">Customers Base records with this mobile / e-mail — click the renter:</small>${info.candidates.map(c => `<button class="tr-cand ${Number(c.id) === Number(r.customer_id) ? 'on' : ''}" data-link="${c.id}"><b>#${c.id}</b> ${esc(c.name)}<small>${[c.by_mobile ? 'mobile' : '', c.by_email ? 'e-mail' : '', c.same_name ? 'same name' : ''].filter(Boolean).join(' + ')} · ${esc(c.mobile || '')} ${esc(c.email || '')}</small></button>`).join('')}</div>` : ''}
          <div class="tr-assign"><input class="input input-sm" id="npQ" placeholder="Find the renter: name, mobile, e-mail, customer no., licence no."><button class="btn btn-sm" data-act="find">Search</button>
            ${r.state !== 'ok' && rk && r.customer_id ? '<button class="btn btn-sm btn-primary" data-act="verify">Confirm renter &amp; rental</button>' : ''}${r.np_verified ? '<button class="btn btn-sm ghost" data-act="unverify">Remove confirmation</button>' : ''}
            ${!rk ? '<button class="btn btn-sm ghost" data-act="match">Choose the rental</button>' : ''}</div><div id="npFound"></div>` : ''}
      </div>

      <div class="panel"><h4>${icon('check')}Black points transfer</h4>
        <p class="tr-note">${bp[0]}${r.bp_done_at ? ` · ${dmyhm(r.bp_done_at)}${r.bp_done_by ? ' · ' + esc(r.bp_done_by) : ''}` : ''}</p>
        <textarea class="input" id="npBpNote" rows="2" ${edit ? '' : 'disabled'} placeholder="Transfer note (traffic file no. received, MOI reference…)">${esc(r.bp_note || '')}</textarea>
        ${edit ? `<div class="tr-actions">${r.bp_status === 'pending' ? '<button class="btn btn-sm btn-primary" data-act="transferred">Mark transfer done</button><button class="btn btn-sm ghost" data-act="not_required">Not required</button>' : '<button class="btn btn-sm ghost" data-act="reopen">Reopen (pending)</button>'}
          ${kind ? `<button class="btn btn-sm" data-act="form">${icon('doc')}${kind === 'ad' ? 'Abu Dhabi' : 'Sharjah'} transfer form</button>` : ''}</div>` : ''}
        ${kind ? '' : '<p class="tr-hint" style="margin-top:6px">No transfer form for this authority (forms exist for Abu Dhabi Police and Sharjah Police fines).</p>'}
      </div>

      <div class="panel"><h4>${icon('mail')}Follow-ups</h4>
        <p class="tr-note ${n.isDue ? 'warn' : ''}">${esc(fuText(n))}${r.state !== 'ok' && !n.stop ? ' · confirm the renter before contacting them' : ''}</p>
        ${fus.length ? `<div class="timeline">${fus.map(fuLine).join('')}</div>` : '<small class="muted">Nobody contacted yet.</small>'}
        ${edit && !n.stop ? `<div class="tr-actions">${!n.done ? `<button class="btn btn-sm ${n.isDue ? 'btn-primary' : ''}" data-act="email" ${n.isDue ? '' : 'disabled title="Not due yet — use Extra reminder"'}>${icon('mail')}${esc(n.label)} · e-mail</button><button class="btn btn-sm" data-act="wa" ${n.isDue ? '' : 'disabled'}>WhatsApp</button>` : ''}
          ${n.step !== 0 ? '<button class="btn btn-sm ghost" data-act="manual">Extra reminder now</button><button class="btn btn-sm ghost" data-act="manual-wa">Extra · WhatsApp</button>' : ''}
          <button class="btn btn-sm ghost" data-act="stop">Stop reminders</button></div>` : ''}
        ${edit && r.np_fu_stop ? '<div class="tr-actions"><button class="btn btn-sm" data-act="resume">Resume reminders</button></div>' : ''}
      </div>

      <div class="panel"><h4>${icon('doc')}Fine details</h4><dl class="kv">
        <dt>Authority</dt><dd>${esc(r.source || '—')}</dd><dt>Violation</dt><dd>${esc(r.offense || '—')}</dd><dt>Ticket status</dt><dd>${esc(r.ticket_status || '—')}</dd>
        <dt>Traffic file</dt><dd>${esc(r.traffic_file_no || '—')}</dd><dt>First imported</dt><dd>${dmyhm(r.first_seen_at)}</dd></dl>
        <div class="tr-ticket"><canvas id="npTicket"></canvas></div>
        <div class="tr-actions"><button class="btn btn-sm" data-act="ticket">⬇ Ticket PDF</button></div></div>
      <div class="panel"><h4>${icon('note')}Notes</h4><textarea class="input" id="npNotes" rows="2" ${edit ? '' : 'disabled'} placeholder="Anything the team should know">${esc(r.notes || '')}</textarea>${edit ? '<div class="tr-actions"><button class="btn btn-sm" data-act="save">Save notes</button></div>' : ''}</div>
      <div class="panel"><h4>${icon('history')}History</h4><div class="timeline">${(r.events || []).map(e => `<div class="tl"><b>${esc(e.summary || e.action)}</b><small>${new Date(e.at).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}${e.username ? ' · ' + esc(e.username) : ''}</small></div>`).join('') || '<small class="muted">Imported — no changes yet.</small>'}</div></div>
    </div>`;
  const dr = P.open(html);
  try { const cv = global.TrTicket.render(A().ticketOf(r), 1, { emirate: A().settings().emirate }); const c = $('#npTicket', dr); c.width = cv.width; c.height = cv.height; c.getContext('2d').drawImage(cv, 0, 0); } catch (e) { /* preview only */ }
  dr.onclick = async e => {
    const lk = e.target.closest('[data-link]'), mk = e.target.closest('[data-fu-mark]'), a = e.target.closest('[data-act]')?.dataset.act;
    if (e.target.closest('[data-open-fine]')) { e.preventDefault(); location.hash = '#/fines'; setTimeout(() => A().openRecord('fines', r.id), 400); return; }
    try {
      if (mk) { await API.call('tr_followup_mark', { p_id: Number(mk.dataset.fuMark), p_status: mk.dataset.st }); await load(true); rerender(); return open(r.id); }
      if (lk) {
        const c = (info.candidates || []).find(x => String(x.id) === lk.dataset.link) || { id: lk.dataset.link, name: lk.textContent };
        if (!(await Modal.confirm(`Link customer #${c.id} as the renter?`, `${esc(c.name || '')}. Only link after checking the rental agreement — the transfer and all messages use this customer.`, 'Link renter'))) return;
        await act([r.id], 'link_customer', { customer_id: Number(c.id) }); Toast.ok('Renter linked'); return open(r.id);
      }
      if (!a) return;
      if (a === 'find') {
        const q = $('#npQ', dr).value.trim(); const list = await API.call('tr_np_customer_search', { p_q: q });
        info.candidates = list.map(c => ({ id: c.id, name: c.name, mobile: c.mobile, email: c.email }));
        $('#npFound', dr).innerHTML = list.length ? `<div class="tr-cands">${list.map(c => `<button class="tr-cand" data-link="${c.id}"><b>#${c.id}</b> ${esc(c.name)}<small>${esc(c.mobile || '')} ${esc(c.email || '')}${c.nationality ? ' · ' + esc(c.nationality) : ''}${c.dl_last4 ? ' · licence …' + esc(c.dl_last4) : ''}${c.archived ? ' · archived' : ''}</small></button>`).join('')}</div>` : '<p class="tr-note warn">No customer found.</p>';
        return;
      }
      if (a === 'verify') {
        const ok = await Modal.confirm('Confirm the renter and the rental?', `${esc(r.customer_name)} · ${esc(rk.agreement_no || 'CN ' + rk.contract_no)} · ${dmyhm(rk.start)} → ${rk.end ? dmyhm(rk.end) : 'open'}.${(info.conflicts || []).length ? `<br><br><b>Conflicts:</b><br>${info.conflicts.map(esc).join('<br>')}` : ''}<br><br>Confirm only after checking the rental agreement and the customer record.`, 'Confirm');
        if (!ok) return; await act([r.id], 'verify', {}); Toast.ok('Confirmed'); return open(r.id);
      }
      if (a === 'unverify') { await act([r.id], 'unverify', {}); return open(r.id); }
      if (a === 'match') { A().Panel.close(); location.hash = '#/fines'; setTimeout(() => A().openRecord('fines', r.id), 500); return; }
      if (a === 'transferred') { const note = $('#npBpNote', dr).value.trim(); await act([r.id], 'transferred', { note }); Toast.ok('Transfer done', 'Reminders stop for this fine.'); return open(r.id); }
      if (a === 'not_required') { const reason = await A().prompt('Transfer not required', 'Reason'); if (!reason) return; await act([r.id], 'not_required', { reason }); return open(r.id); }
      if (a === 'reopen') { await act([r.id], 'reopen', {}); return open(r.id); }
      if (a === 'stop') { const reason = await A().prompt('Stop black points reminders', 'Reason'); if (!reason) return; await act([r.id], 'stop', { track: 'nonpayable', reason }); return open(r.id); }
      if (a === 'resume') { await act([r.id], 'resume', { track: 'nonpayable' }); return open(r.id); }
      if (a === 'email' || a === 'manual') return prepare([r], 'email', a === 'manual');
      if (a === 'wa' || a === 'manual-wa') return prepare([r], 'whatsapp', a === 'manual-wa');
      if (a === 'ticket') { const J = await A().pdfLib(); const doc = await global.TrDocs.ticketPdf(J, [A().ticketOf(r)], { emirate: A().settings().emirate }); return A().saveBlob(new Blob([doc.output('arraybuffer')], { type: 'application/pdf' }), `Fine ticket ${r.ticket_no}.pdf`); }
      if (a === 'save') {
        const notes = $('#npNotes', dr).value, bn = $('#npBpNote', dr).value;
        if (notes !== (r.notes || '')) await act([r.id], 'note', { notes });
        if (bn !== (r.bp_note || '')) await act([r.id], 'bp_note', { note: bn });
        Toast.ok('Saved'); return open(r.id);
      }
      if (a === 'form') return form(r);
    } catch (err) { Toast.err(err.message); }
  };
}

/* ------------------------------ transfer forms (Abu Dhabi / Sharjah) ------------------------------ */
const EM_AR_OPTS = () => Object.values({ dubai: 'دبي', abudhabi: 'أبوظبي', sharjah: 'الشارقة', ajman: 'عجمان', ummalquwain: 'أم القيوين', rasalkhaimah: 'رأس الخيمة', fujairah: 'الفجيرة' });
// what the records give, field by field: [value, where it comes from]
function prefill(kind, r, fines) {
  const T = F(), c = conf().forms, cu = r.customer || {}, x = r.extra || {}, v = r.vehicle_rec || {}, rk = (r.info || {}).rental || {};
  const lt = iso => iso ? String(iso).replace(' ', 'T').slice(0, 16) : '';
  const p = {
    renter_name: [x.name_ar || cu.name || '', x.name_ar ? 'saved (Arabic)' : cu.name ? 'Customers Base' : ''],
    nationality: [T.countryAr(cu.nationality), cu.nationality ? `Customers Base (${cu.nationality})` : ''],
    dl_no: [cu.dl_no || '', cu.dl_no ? 'Customers Base' : ''],
    dl_emirate: [x.dl_emirate || '', x.dl_emirate ? 'saved' : ''],
    dl_expiry: [cu.dl_expiry || '', cu.dl_expiry ? 'Customers Base' : ''],
    contract_no: [rk.contract_no ? String(rk.contract_no) : rk.agreement_no || '', rk.contract_no ? 'Caryaati contract' : rk.agreement_no ? 'PRS rental' : ''],
    out_at: [lt(rk.start), rk.start ? 'Rental' : ''],
    back_at: [lt(rk.end), rk.end ? 'Rental' : ''],
    veh_no: [r.plate_no || v.plate_no || '', 'Dubai Police report'],
    veh_code: [r.plate_code || v.plate_code || '', 'Dubai Police report'],
    veh_emirate: [T.emirateAr(v.emirate), v.emirate ? 'Vehicles Center' : ''],
    veh_color: [T.colorAr(v.color), v.color ? 'Vehicles Center' : ''],
    veh_type: [T.typeAr(r.plate_category || v.plate_category), r.plate_category ? 'Dubai Police report' : ''],
    writer: [c.writer, 'Settings'], applicant: [c.applicant, 'Settings'], rep_name: [c.rep_name, 'Settings'], phone: [c.phone, 'Settings'],
    transfer_date: [new Date().toISOString().slice(0, 10), 'today'], service: [c.service || 'points', 'Settings']
  };
  const fd = r.form_data || {};
  Object.keys(fd).forEach(k => { if (p[k] && String(fd[k] || '').trim()) p[k] = [fd[k], 'entered by hand']; });
  fines.forEach(f => { const t = (f.form_data || {})['type_ar'] || T.violationAr(f.offense); f._type = t; });
  return p;
}
async function form(r) {
  const T = F(), kind = T.kindOf(r.source);
  if (!kind) return Toast.warn('There is no transfer form for this authority.');
  const max = T.FORMS[kind].max;
  // other non-payable fines of the same renter, rental and authority can go on the same form
  const same = (ST.rows || []).filter(x => x.id !== r.id && x.category === 'nonpayable' && x.dp_state === 'listed' && T.kindOf(x.source) === kind && x.customer_id && x.customer_id === r.customer_id
    && ((r.agreement_id && x.agreement_id === r.agreement_id) || (r.contract_no && String(x.contract_no) === String(r.contract_no))));
  let picked = [r.id];
  const fines = () => [r, ...same].filter(x => picked.includes(x.id)).sort((a, b) => String(a.fine_at).localeCompare(String(b.fine_at)));
  const p = prefill(kind, r, [r, ...same]);
  const fields = T.FIELDS[kind];
  const inp = (key, label) => {
    const [val, src] = p[key] || ['', ''];
    const miss = !String(val || '').trim();
    let ctl;
    if (key === 'out_at' || key === 'back_at') ctl = `<input type="datetime-local" class="input input-sm" data-fk="${key}" value="${esc(val)}">`;
    else if (key === 'dl_expiry' || key === 'transfer_date') ctl = `<input type="date" class="input input-sm" data-fk="${key}" value="${esc(val)}">`;
    else if (key === 'dl_emirate' || key === 'veh_emirate') ctl = `<select class="select input-sm" data-fk="${key}" dir="rtl"><option value=""></option>${EM_AR_OPTS().map(o => `<option ${o === val ? 'selected' : ''}>${o}</option>`).join('')}${val && !EM_AR_OPTS().includes(val) ? `<option selected>${esc(val)}</option>` : ''}</select>`;
    else if (key === 'service') ctl = `<select class="select input-sm" data-fk="service"><option value="points" ${val !== 'fines_points' ? 'selected' : ''}>تحويل النقاط المرورية على المستأجر (points)</option><option value="fines_points" ${val === 'fines_points' ? 'selected' : ''}>تحويل المخالفات والنقاط المرورية على المستأجر (fines + points)</option></select>`;
    else ctl = `<input class="input input-sm" data-fk="${key}" value="${esc(val)}" ${/name|nationality|color|type|writer|applicant|rep_name/.test(key) ? 'dir="auto"' : ''} ${key === 'veh_color' ? 'list="npColors"' : key === 'nationality' ? 'list="npNat"' : ''}>`;
    return `<label class="field np-f ${miss ? 'miss' : ''}"><span>${esc(label)}${miss ? ' <em>missing</em>' : src ? ` <small>${esc(src)}</small>` : ''}</span>${ctl}</label>`;
  };
  const finesHtml = () => `<div class="np-fines">${[r, ...same].map(x => `<label class="tr-chk"><input type="checkbox" data-fine="${x.id}" ${picked.includes(x.id) ? 'checked' : ''} ${x.id === r.id ? 'disabled' : ''}> <span><b class="mono">${esc(x.ticket_no)}</b> · ${dmyhm(x.fine_at)} · ${esc(x.source)}</span></label>
      ${kind === 'ad' && picked.includes(x.id) ? `<input class="input input-sm" dir="rtl" data-ftype="${x.id}" value="${esc(x._type || '')}" placeholder="نوع المخالفة">` : ''}`).join('')}</div>`;
  const state = r.state;
  Modal.open({ title: `${kind === 'ad' ? 'Abu Dhabi Police' : 'Sharjah Police'} — black points transfer form`, sub: `Fine ${esc(r.ticket_no)} · ${esc(r.customer_name || '')} · the original police form, filled in`, size: 'wide',
    body: `${state !== 'ok' ? `<div class="tr-warn"><b>${STATE[state][0]}:</b> ${esc(STATE[state][2])}. The form can be prepared only after the renter and rental are certain — close this and confirm them in the panel.</div>` : ''}
      <div class="np-form"><div class="np-grid">${fields.map(([k, l]) => inp(k, l)).join('')}</div>
      <h4 style="margin:12px 0 6px">Fines on this form <small class="muted">(max ${max}; same renter, rental and authority)</small></h4>${'<div id="npFines"></div>'}
      <div id="npCheck"></div><div id="npPrev"></div></div>
      <datalist id="npColors">${Object.values(T.COLOR_AR).filter((v, i, a) => a.indexOf(v) === i).map(v => `<option value="${v}">`).join('')}</datalist>
      <datalist id="npNat">${[...new Set(Object.values(T.COUNTRY_AR))].map(v => `<option value="${v}">`).join('')}</datalist>`,
    foot: `<button class="btn" data-close>Close</button><span class="spacer"></span><button class="btn" id="npFSave">Save details</button><button class="btn" id="npFPrev">Preview</button><button class="btn btn-primary" id="npFDl">⬇ Download PDF</button>`,
    onOpen: m => {
      const fEl = $('#npFines', m); fEl.innerHTML = finesHtml();
      const read = () => {
        const d = {}; $$('[data-fk]', m).forEach(i => { d[i.dataset.fk] = i.value.trim(); });
        $$('[data-ftype]', m).forEach(i => { const f = [r, ...same].find(x => String(x.id) === i.dataset.ftype); if (f) f._type = i.value.trim(); });
        d.fines = fines().map(f => ({ no: f.ticket_no, at: f.fine_at, source_ar: T.sourceAr(f.source), type_ar: f._type || '' }));
        return d;
      };
      const show = () => {
        const d = read(), c = T.check(kind, d);
        $$('.np-f', m).forEach(l => { const i = $('[data-fk]', l); l.classList.toggle('miss', !String(i.value || '').trim()); });
        $('#npCheck', m).innerHTML = c.ok && state === 'ok' ? '<div class="tr-okbox">Everything is filled in and the fine time is inside the rental period.</div>'
          : `<div class="tr-warn">${[...c.missing.map(x => 'Missing: ' + x.label), ...c.errors].map(esc).join('<br>') || esc(STATE[state][2])}</div>`;
        return { d, c };
      };
      fEl.onchange = e => { const cb = e.target.closest('[data-fine]'); if (!cb) return; const id = Number(cb.dataset.fine); picked = cb.checked ? [...new Set([...picked, id])] : picked.filter(x => x !== id); if (picked.length > max) { cb.checked = false; picked = picked.filter(x => x !== id); Toast.warn(`This form holds ${max} fines.`); } fEl.innerHTML = finesHtml(); show(); };
      const body = $('.m-body', m); body.addEventListener('input', () => show()); body.addEventListener('change', () => show());   // the form's own body (the modal frame is shared)
      show();
      const save = async quiet => {
        const d = read(), fd = {};
        Object.keys(p).forEach(k => { const i = $(`[data-fk="${k}"]`, m); if (i && i.value.trim() !== String(p[k][0] || '').trim()) fd[k] = i.value.trim(); });
        const ids = fines().map(f => f.id);
        const ex = {}; if (r.customer && d.renter_name && /[؀-ۿ]/.test(d.renter_name)) ex.name_ar = d.renter_name; if (d.dl_emirate) ex.dl_emirate = d.dl_emirate;
        for (const f of fines()) await API.call('tr_np_action', { p_ids: [f.id], p_action: 'form_save', p_data: { form_data: Object.assign({}, fd, kind === 'ad' ? { type_ar: f._type || '' } : {}), customer_extra: ex, summary: `${kind === 'ad' ? 'Abu Dhabi' : 'Sharjah'} transfer form details saved` } });
        Object.keys(fd).forEach(k => { p[k] = [fd[k], 'entered by hand']; });
        if (!quiet) Toast.ok('Details saved', `Kept for ${ids.length} fine${ids.length === 1 ? '' : 's'}${ex.name_ar || ex.dl_emirate ? ' and for this customer' : ''}.`);
      };
      const build = async () => {
        const { d, c } = show();
        if (state !== 'ok') throw new Error('Confirm the renter and the rental first.');
        if (!c.ok) throw new Error('Fill in the missing details first.');
        await save(true);
        const J = await A().pdfLib(); await Libs.load('pdflib');
        const get = async u => { const x = await fetch(u); if (!x.ok) throw new Error('Could not load ' + u); return x.arrayBuffer(); };
        const [blank, fontReg, fontBold] = await Promise.all([get(`forms/${T.FORMS[kind].file}?v=76`), get('../rentals/fonts/pcr-arabic.ttf?v=76'), get('fonts/pcr-arabic-bold.ttf?v=76')]);
        return T.fill(kind, d, { jsPDF: J, PDFLib: global.PDFLib, blank, fontReg, fontBold });
      };
      $('#npFSave', m).onclick = async () => { try { await save(); } catch (e) { Toast.err(e.message); } };
      $('#npFPrev', m).onclick = async () => { try { const b = await build(); const url = URL.createObjectURL(new Blob([b], { type: 'application/pdf' })); $('#npPrev', m).innerHTML = `<iframe class="np-pdf" src="${url}#toolbar=0&view=FitH" title="Preview"></iframe>`; } catch (e) { Toast.err(e.message); } };
      $('#npFDl', m).onclick = async () => { try { const b = await build(); const ids = fines().map(f => f.ticket_no); A().saveBlob(new Blob([b], { type: 'application/pdf' }), `${kind === 'ad' ? 'Abu Dhabi' : 'Sharjah'} transfer form ${ids.join(', ').slice(0, 60)} ${A().safe(r.customer_name)}.pdf`);
        Toast.ok('Form downloaded', 'Check it, sign and stamp it, then submit it to the police.'); } catch (e) { Toast.err(e.message); } };
    } });
}

/* ------------------------------ settings card ------------------------------ */
function settingsCard(editable) {
  const c = conf(), dis = editable ? '' : 'disabled';
  const tpl = (track, key, title) => { const t = c[track][key]; return `<details class="np-tpl"><summary><b>${title}</b> <small class="muted">${esc(t.subject)}</small></summary>
      <label class="field"><span>E-mail subject</span><input class="input" data-tpl="${track}.${key}.subject" value="${esc(t.subject)}" ${dis}></label>
      <label class="field"><span>Headline (red box)</span><input class="input" data-tpl="${track}.${key}.headline" value="${esc(t.headline)}" ${dis}></label>
      <label class="field"><span>E-mail text</span><textarea class="input" rows="9" data-tpl="${track}.${key}.body" ${dis}>${esc(t.body)}</textarea></label>
      <label class="field"><span>WhatsApp text (short)</span><textarea class="input" rows="3" data-tpl="${track}.${key}.wa" ${dis}>${esc(t.wa)}</textarea></label></details>`; };
  const f = conf().forms;
  return `<div class="card tr-settings tr-np-set" id="npSet"><h3>Follow-ups</h3>
    <p class="muted">Messages are prepared only when someone presses the button (Outlook draft / WhatsApp with the text ready) — nothing is sent by itself, and each step is prepared once per fine. Markup: blank line = new paragraph, “1. ” = numbered steps, “- ” = bullets, **bold**, [[ … ]] = left out when a placeholder in it is empty.</p>
    <div class="tr-grid"><label class="field"><span>Non-payable: first notice, then reminders after (days)</span><input class="input" data-days="np" value="${esc(c.np.days.join(', '))}" ${dis}></label>
      <label class="field"><span>Payable: reminders after the invoice e-mail (days)</span><input class="input" data-days="pay" value="${esc(c.pay.days.join(', '))}" ${dis}></label></div>
    <p class="tr-hint">Non-payable placeholders: ${PLACEHOLDERS.np.map(x => `<code>{{${x}}}</code>`).join(' ')}<br>Payable placeholders: ${PLACEHOLDERS.pay.map(x => `<code>{{${x}}}</code>`).join(' ')}</p>
    ${tpl('np', 'first', 'Non-payable · black points notice (first)')}${tpl('np', 'reminder', 'Non-payable · reminder')}${tpl('np', 'final', 'Non-payable · final reminder')}
    ${tpl('pay', 'reminder', 'Payable · payment reminder')}${tpl('pay', 'final', 'Payable · final payment reminder')}
    <h3 style="margin-top:18px">Transfer forms (Abu Dhabi / Sharjah)</h3><p class="muted">Written on the forms as in the originals.</p>
    <div class="tr-grid"><label class="field"><span>Contract written by (Abu Dhabi)</span><input class="input" dir="auto" data-form="writer" value="${esc(f.writer)}" ${dis}></label>
      <label class="field"><span>Applicant (Abu Dhabi)</span><input class="input" dir="auto" data-form="applicant" value="${esc(f.applicant)}" ${dis}></label>
      <label class="field"><span>Representative (Sharjah)</span><input class="input" dir="auto" data-form="rep_name" value="${esc(f.rep_name)}" ${dis}></label>
      <label class="field"><span>Phone on the forms</span><input class="input" data-form="phone" value="${esc(f.phone)}" ${dis}></label></div>
    ${editable ? '<div style="margin-top:14px"><button class="btn btn-primary" id="npSaveSet">Save follow-ups &amp; forms</button> <button class="btn ghost" id="npResetSet">Back to the default texts</button></div>' : ''}</div>`;
}
function settingsBind(el, editable) {
  if (!editable) return;
  const b = $('#npSaveSet', el), rs = $('#npResetSet', el);
  const save = async v => { try { A().S.settings = await API.call('tr_settings_save', { p_value: v }); Toast.ok('Saved'); A().renderSettingsAgain && A().renderSettingsAgain(); } catch (e) { Toast.err(e.message); } };
  if (b) b.onclick = () => {
    const v = Object.assign({}, A().S.settings || {}), fu = { np: { days: [] }, pay: { days: [] } };
    for (const t of ['np', 'pay']) {
      const days = $(`[data-days="${t}"]`, el).value.split(/[,;\s]+/).filter(Boolean).map(Number);
      if (!days.length || days.some(n => !Number.isFinite(n) || n < 0) || days.some((n, i) => i && n <= days[i - 1])) return Toast.err('Days must be increasing whole numbers, e.g. 0, 3, 7, 14.');
      if (t === 'np' && days[0] !== 0) return Toast.err('Non-payable: the first value is the first notice — use 0.');
      fu[t].days = days;
    }
    $$('[data-tpl]', el).forEach(i => { const [t, k, f] = i.dataset.tpl.split('.'); fu[t][k] = fu[t][k] || {}; if (i.value.trim() !== String(DEFAULTS[t][k][f]).trim()) fu[t][k][f] = i.value; });
    v.followups = fu;
    v.forms = {}; $$('[data-form]', el).forEach(i => { v.forms[i.dataset.form] = i.value.trim(); });
    save(v);
  };
  if (rs) rs.onclick = async () => { if (!(await Modal.confirm('Use the default texts again?', 'Your own subject lines and texts for follow-ups are replaced by the defaults. Intervals and form names are kept.', 'Use defaults'))) return;
    const v = Object.assign({}, A().S.settings || {}); const fu = (v.followups || {}); v.followups = { np: { days: (fu.np || {}).days }, pay: { days: (fu.pay || {}).days } }; await save(v); location.reload(); };
}

global.TrNP = { route, invalidate, payDue, payNext, npNext, payPanel, payPanelClick, payReminders, settingsCard, settingsBind, conf, DEFAULTS, waNumber, open };
})(window);
