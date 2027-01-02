/*
 * Collection Center · DEPOSIT REFUNDS (v37)
 *
 *  1. Import the Caryaati "To Refund" report (deposit per contract, open / closed, close date).
 *     A deposit is due for refund 30 days after the contract is closed (Settings).
 *  2. For each contract the original deposit payment is looked up in the saved daily
 *     reconciliations (bank POS / payment-link lines with contract and card) and in Received
 *     (Fine Deposit column, merchant text "CN … · POS ****1234 · Auth-…"). Expenses → FD REFUND
 *     shows refunds already paid out.
 *  3. The team checks the side panel: payment found, deductions (Salik, fuel, collection…),
 *     customer contact (Customers Base / Deposit Waiver contract) → Approve.
 *  4. Approved refunds go into the bank's own Excel file (PREFORMATTED EXCEL – Refund),
 *     filled cell by cell in the bank's template (xlsx-template.js) → "Sent to bank".
 *  5. The bank POS report shows the refund (Received → Import → Refunds, cc.card_refunds):
 *     it is matched by card + amount → "Refunded".
 *  6. The customer gets the refund confirmation email (same layout as our Outlook email,
 *     opened in Outlook by the Outlook helper, or downloaded as .eml) and / or WhatsApp → "Notified".
 *  Data: cc.refunds + cc.refund_events (migrations/SQL_014.sql).
 */
import { fillBankRefundWorkbook, fillLinkRefundWorkbook } from './xlsx-template.js?v=34';

const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const neg = value => (Number(value) > 0 ? '−' : '') + money(value);
const money = value => (Math.round(Number(value || 0) * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = value => { const n = Number(String(value ?? '').replace(/,/g, '')); return Number.isFinite(n) ? n : 0; };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dmy = iso => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '');
const dMonY = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? `${m[3]}-${MONTHS[+m[2] - 1]}-${m[1]}` : ''; };
const ddmm = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? `${m[3]}/${m[2]}` : ''; };
const addDays = (iso, days) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };
const diffDays = (a, b) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86400000);
const onlyDigits = value => String(value || '').replace(/\D/g, '');
const normName = value => String(value || '').toUpperCase().replace(/[^A-Z؀-ۿ ]/g, ' ').replace(/\s+/g, ' ').trim();
const tokens = value => new Set(normName(value).split(' ').filter(t => t.length > 1));
const shareTokens = (a, b) => { const A = tokens(a); let n = 0; tokens(b).forEach(t => { if (A.has(t)) n += 1; }); return n; };
const titleCase = value => String(value || '').toLowerCase().replace(/(^|[\s'-])([a-z])/g, (m, p, c) => p + c.toUpperCase());
const parseCaryaatiDate = text => {
  const m = /^(\d{1,2})[-/ ]([A-Za-z]{3})[-/ ](\d{4})/.exec(String(text || '').trim());
  if (m) { const mi = MONTHS.findIndex(x => x.toLowerCase() === m[2].toLowerCase()); if (mi >= 0) return `${m[3]}-${String(mi + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`; }
  const n = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(String(text || '').trim());
  if (n) return `${n[3]}-${n[2].padStart(2, '0')}-${n[1].padStart(2, '0')}`;
  if (/^\d{4}-\d{2}-\d{2}/.test(String(text || ''))) return String(text).slice(0, 10);
  if (typeof text === 'number' && text > 20000) { const d = new Date(Date.UTC(1899, 11, 30) + Math.round(text) * 86400000); return d.toISOString().slice(0, 10); }
  return null;
};
// bank POS card "441363XXX1691" → bank form "441363XXXXXX1691"
const formCard = (card, last4 = '') => {
  const raw = String(card || '').toUpperCase().replace(/[\s*-]/g, '');
  const bin = (/^(\d{6})/.exec(raw) || [])[1] || '';
  const tail = (/(\d{4})$/.exec(raw) || [])[1] || last4 || '';
  return bin && tail ? `${bin}XXXXXX${tail}` : raw;
};
const cardOk = card => /^\d{6}X{6}\d{4}$/.test(String(card || ''));
const last4Of = card => (/(\d{4})$/.exec(String(card || '')) || [])[1] || '';
// a card number as the bank / provider forms want it: first 6 + XXXXXX + last 4 ("4111 11** **** 1111" → 411111XXXXXX1111)
const cardForm = card => { const t = String(card || '').toUpperCase().replace(/[\s-]/g, ''); const m = /^(\d{6})[\dX*]{2,9}(\d{4})$/.exec(t); return m ? `${m[1]}XXXXXX${m[2]}` : t; };
// v118: a wrong number / address is shown and corrected on the spot (PCR.Contact); '' = cancelled
const askWa = async (raw, r) => (window.PCR && window.PCR.Contact ? (await window.PCR.Contact.whatsapp({ number: raw, customerId: r.customer_id, name: r.customer_name, email: r.c_email || r.email, where: 'Deposit refunds' })) || '' : waNumber(raw));
const waNumber = raw => {
  let d = onlyDigits(raw);
  if (d.startsWith('00')) d = d.slice(2);
  if (/^05\d{8}$/.test(d)) d = `971${d.slice(1)}`;
  if (/^5\d{8}$/.test(d)) d = `971${d}`;
  return d;
};

export const STAGES = [
  ['due', 'Due now', 'Closed 30+ days ago — check and approve'],
  ['owes', 'Deduction more than 1K', 'Deductions over the limit (AED 1,000) — send the balance notice, reminders and a follow-up'],
  ['waiting', 'Not due yet', 'Closed, waiting for the 30 days'],
  ['held', 'Deposit held', 'Contract still open'],
  ['approved', 'Approved', 'Card refunds go into the bank file; cash / bank transfer / payment-link refunds: pay back, then “Mark refunded”. Press and hold a row to move it up or down.'],
  ['sent', 'Sent to bank', 'In a bank refund file — waiting for the bank'],
  ['refunded', 'Refunded · tell customer', 'The bank refunded it — send the email / WhatsApp'],
  ['done', 'Done', 'Refunded and the customer was told'],
  ['hold', 'On hold / no refund', 'Kept aside, nothing to refund, or not in Caryaati any more'],
  ['all', 'All', 'Every contract with a deposit']
];
const STAGE_TONE = { owes: 'rose', due: 'amber', waiting: 'slate', held: 'blue', approved: 'violet', sent: 'indigo', refunded: 'green', done: 'teal', hold: 'rose', cancelled: 'slate', gone: 'slate' };
const STAGE_LABEL = { owes: 'Deduction > 1K', due: 'Due now', waiting: 'Not due yet', held: 'Deposit held', approved: 'Approved', sent: 'Sent to bank', refunded: 'Refunded', done: 'Done', hold: 'On hold', no_refund: 'No refund', cancelled: 'Cancelled', gone: 'Not in Caryaati' };
// v111: the kind of refund (default: deposit). The bank e-mail names the kind after the contract and customer.
export const RTYPE = { deposit: 'Deposit refund', duplicate: 'Duplicated transaction', rental: 'Rental / other charges', other: 'Other refund' };
const RTYPE_MAIL = { deposit: '', duplicate: 'Duplicate Transaction Refund', rental: 'Rental Refund', other: 'Refund' };
const DEDUCTION_PRESETS = ['Rent', 'Salik', 'Fines', 'Car Collection Charges', 'Less Fuel charges', 'Pickup / Delivery', 'Damage', 'Extra KM', 'Cleaning', 'Late return', 'Other'];

export function createDepositRefunds(app) {
  const pane = document.getElementById('depositRefundsPane');
  const panel = document.getElementById('refundPanel');
  const panelBody = document.getElementById('refundPanelBody');
  const panelFoot = document.getElementById('refundPanelFooter');
  const panelTitle = document.getElementById('refundPanelTitle');
  const panelSub = document.getElementById('refundPanelSub');
  let rows = [], can = { add: false, edit: null, delete: false }   /* edit: null = not known yet */, lastImport = null;
  let loaded = false, loading = null, missing = false, loadError = '';
  let panelTab = { id: null, key: '' };   // v100: the open tab of the refund panel (kept while the same refund is re-drawn)
  let stage = 'due', table = null, currentId = null, panelMode = 'refund', helperOnline = null, lastInfo = null, lastReconcile = 0;
  const settings = () => ({ refund_after_days: 30, merchant_id: '713585314000', link_merchant_id: '905954000', link_vmid: '', from_name: 'Premium Car Rentals DMCC', from_email: 'contact@pcr.ae',
    cc: 'Premium Car Rentals (Accounts) <accounts@pcr.ae>; Premium Car Rentals (Billing Dept) <billing@pcr.ae>', signature: 'Accounts Department',
    big_deduction: 1000, owe_remind_days: 7, owe_follow_days: 7, ...(app.getRefundSettings() || {}) });
  const bigLimit = () => Math.max(0, Number(settings().big_deduction) || 1000);
  const kLabel = n => n % 1000 === 0 ? `${n / 1000}K` : money(n).replace(/\.00$/, '');
  const today = () => app.today();
  const quiet = async fn => { try { if (fn) await fn(); } catch (e) { /* the section is not available to this user */ } };

  // ---- data -------------------------------------------------------------------------------
  let autoDone = false;
  let order = {};   // v124: places of the approved list (cc_refund_order)
  let dates = [];   // v120: refunds whose day is the day of the original payment (cc_refund_date_checks)
  let moves = [];   // v119: the same deposit on an older and a newer contract (cc_refund_moves)
  async function load(force = false) {
    if (loading && !force) return loading;
    loading = (async () => {
      try {
        // the deductions PRS can find (Caryaati balance, Salik trips, traffic fines) — once per visit and after an import.
        // v89: filled first, so the list is read once (the function checks the edit permission itself).
        if (can.edit !== false && (force === 'autofill' || !autoDone)) {
          autoDone = true;
          try { await app.call('cc_refund_autofill', { p_ids: null }); } catch (e) { /* view-only user, or SQL_035 not run yet */ }
        }
        const data = await app.call('cc_refunds_list');
        can = data.can || can;
        try { order = await app.call('cc_refund_order', { p_ids: null }) || {}; } catch (e) { /* before SQL_088: by approval time */ }   // v124: the order of the approved list
        try { dates = can.edit ? await app.call('cc_refund_date_checks') || [] : []; } catch (e) { dates = []; }
        try { moves = can.edit ? await app.call('cc_refund_moves') || [] : []; } catch (e) { moves = []; }
        rows = (data.rows || []).map(enrich); lastImport = data.last_import || null; missing = false; loadError = '';
      } catch (e) {
        if (e.missing) { missing = true; rows = []; }
        else loadError = /statement timeout|canceling statement/i.test(e.message) ? 'TIMEOUT' : e.message;
      }
      loaded = true; loading = null;
      render();
    })();
    return loading;
  }
  // v117: a refund of a PRS rental (integration ON) shows the number of its own contract
  const isPrs = r => r.source === 'prs';
  function enrich(r) {
    if (isPrs(r)) r.contract_no = String(r.prs_no || r.contract_no).replace(/^CNo-?/i, '');
    const s = settings();
    const close = r.close_date ? String(r.close_date).slice(0, 10) : null;
    r.due_date = close ? addDays(close, Number(s.refund_after_days) || 30) : null;
    r.days_to_due = r.due_date ? diffDays(r.due_date, today()) : null;
    const cu = r.customer || {}, k = r.contract || {};
    r.c_email = r.email || cu.email || k.email || '';
    r.c_mobile = r.mobile || cu.whatsapp || cu.mobile || k.mobile || '';
    r.ded_total = (Array.isArray(r.deductions) ? r.deductions : []).reduce((t, d) => t + num(d.amount), 0);
    r.owed = Math.round(Math.max(r.ded_total - num(r.deposit_amount), 0) * 100) / 100;
    r.owe = oweState(r, s);
    r.stage = stageOf(r);
    r.search = [r.contract_no, r.customer_name, r.vehicle, r.card_no, r.auth_code, r.c_email, r.c_mobile, r.batch_no, r.refund_arn, ...(r.moved_from || []).map(m => m.contract_no), ...Object.values(r.pay_details || {}), ...Object.values(r.refund_details || {})].join(' ').toLowerCase();
    return r;
  }
  // balance messages already sent and the next one (notice → reminder after N days → final follow-up after N days)
  function oweState(r, s) {
    const mails = Array.isArray(r.owe_mails) ? r.owe_mails : [];
    const last = k => mails.filter(m => m.kind === k).map(m => String(m.at)).sort().pop() || null;
    const n = last('notice'), rm = last('reminder'), fu = last('followup');
    const plus = (at, d) => addDays(String(at).slice(0, 10), Number(d) || 7);
    let next = null, due = null;
    if (!n) { next = 'notice'; due = today(); }
    else if (r.owed > 0 && !rm) { next = 'reminder'; due = plus(n, s.owe_remind_days); }
    else if (r.owed > 0 && !fu) { next = 'followup'; due = plus(rm, s.owe_follow_days); }
    const lastMail = mails.slice().sort((a, b) => String(a.at).localeCompare(String(b.at))).pop() || null;
    return { mails, next, due, overdue: !!(next && due && due <= today()), last: lastMail };
  }
  function stageOf(r) {
    if (r.moved_to) return 'moved';   // v119: the deposit is on another contract now — that entry carries on
    if (r.status === 'cancelled') return 'cancelled';
    if (r.status === 'no_refund' || r.status === 'on_hold') return 'hold';
    if (r.status === 'notified') return 'done';
    if (r.status === 'refunded') return 'refunded';
    if (r.status === 'requested') return 'sent';
    if (r.status === 'approved') return 'approved';
    if (!r.in_last_import) return 'gone';
    if (/open/i.test(r.caryaati_status) || !r.close_date) return 'held';
    if (r.ded_total > bigLimit()) return 'owes';   // v90: deductions over the limit get their own tab, not "Due now"
    return r.days_to_due > 0 ? 'waiting' : 'due';
  }
  const inStage = (r, s) => r.stage === 'moved' ? false : s === 'all' ? r.stage !== 'cancelled' : s === 'hold' ? ['hold', 'gone', 'cancelled'].includes(r.stage) : r.stage === s;
  const byId = id => rows.find(r => r.id === Number(id));
  function replaceRow(saved) { const e = enrich(saved); const i = rows.findIndex(r => r.id === e.id); if (i >= 0) rows[i] = e; else rows.push(e); return e; }
  async function save(id, patch, kind = 'updated', summary = null) {
    const saved = await app.call('cc_refund_save', { p_id: id, p_patch: patch, p_kind: kind, p_summary: summary });
    return replaceRow(saved);
  }
  async function bulk(ids, patch, kind, summary) {
    const list = await app.call('cc_refund_bulk', { p_ids: ids, p_patch: patch, p_kind: kind, p_summary: summary });
    (list || []).forEach(replaceRow);
  }

  // ---- where was the deposit paid? -------------------------------------------------------
  // Searched in the database (SQL_018), in ALL saved reports whatever their date or import date:
  // Caryaati receipts, bank POS lines, payment-link lines and Received. The automatic fill only
  // uses a payment tied to the contract; nothing entered by hand is replaced.
  async function reconcile(force = false, ids = null) {
    if (!can.edit || missing) return 0;
    if (!force && Date.now() - lastReconcile < 20000) return 0;
    lastReconcile = Date.now();
    try {
      // v92 (SQL_064): without ids the database checks only the refunds that need it, 15 per call, and says how many
      // remain — called again until done, so no single request runs long
      let filled = 0, guard = 0, res;
      do {
        res = await app.call('cc_refund_reconcile', { p_ids: ids });
        (res.rows || []).forEach(replaceRow);
        filled += res.filled || 0;
        if ((res.rows || []).length) render();
      } while (!ids && res.remaining > 0 && ++guard < 200);
      if (filled) app.showToast(`The deposit payment (date, card, auth code) was found for ${filled} refund${filled === 1 ? '' : 's'}.`);
      return filled;
    } catch (e) {
      if (/cc_refund_reconcile|Could not find the function/i.test(e.message)) app.showToast('Run migrations/SQL_018.sql in Supabase to match refunds with historical reports.', true);
      return 0;
    }
  }
  // FD REFUND already paid in Expenses (e.g. cash refunds)
  // v89: skeleton while the refunds list loads (KPI cards + table rows), instead of a line of text
  function loadingSkel() {
    if (!(window.PCR && PCR.Skel)) return '<div class="dpr-loading">Loading deposit refunds…</div>';
    const card = '<div class="dpr-sk-card"><div class="skeleton" style="height:10px;width:45%"></div><div class="skeleton" style="height:22px;width:60%;margin-top:10px"></div></div>';
    return `<div class="dpr-skel" aria-busy="true" aria-label="Loading deposit refunds"><div class="dpr-sk-kpis">${card.repeat(5)}</div>${PCR.Skel.table(10)}</div>`;
  }
  function findPaidRefunds(r) {
    return (app.expenseRows() || []).filter(row => num(row.fd_refund) > 0 && (shareTokens(row.supplier || row.description || row.details || '', r.customer_name) >= 2
      || new RegExp(`\\b${r.contract_no}\\b`).test(`${row.supplier || ''} ${row.description || ''} ${row.invoice_number || ''} ${row.details || ''}`)))
      .map(row => ({ date: row.entry_date, amount: num(row.fd_refund), text: row.supplier || row.description || '' }));
  }
  // ---- page --------------------------------------------------------------------------------
  function kpis() {
    const sum = list => list.reduce((s, r) => s + Number(r.refund_amount || 0), 0);
    const of = s => rows.filter(r => r.stage === s);
    const card = (k, label, list, note, tone, total = null) => `<button type="button" class="dpr-kpi ${tone} ${stage === k ? 'on' : ''}" data-stage="${k}"><span>${label}</span><strong>${list.length}</strong><small>${PCRAed.amt(money(total ?? sum(list)))}${note ? ` · ${note}` : ''}</small></button>`;
    const due = of('due');
    const soon = of('waiting').filter(r => r.days_to_due <= 7);
    return `<div class="dpr-kpis">
      ${card('due', 'Due now', due, due.length ? `${due.filter(r => r.days_to_due < -14).length} over 2 weeks late` : 'nothing waiting', 'amber')}
      ${card('owes', `Deduction more than ${kLabel(bigLimit())}`, of('owes'), `owed · ${of('owes').filter(r => r.owe.overdue).length} message${of('owes').filter(r => r.owe.overdue).length === 1 ? '' : 's'} to send`, 'rose', of('owes').reduce((t, r) => t + r.owed, 0))}
      ${card('waiting', 'Not due yet', of('waiting'), `${soon.length} due within 7 days`, 'slate')}
      ${card('held', 'Deposits held', of('held'), 'open contracts', 'blue')}
      ${card('approved', 'Approved', of('approved'), (() => { const c = of('approved').filter(r => refundHow(r) === 'card').length, o = of('approved').length - c; return o ? `${c} for the bank file · ${o} to pay back (cash / transfer / link)` : 'for the bank file'; })(), 'violet')}
      ${card('sent', 'Sent to bank', of('sent'), 'waiting for the bank', 'indigo')}
      ${card('refunded', 'Tell the customer', of('refunded'), 'refunded, not told yet', 'green')}
    </div>`;
  }
  function render() {
    if (!pane || pane.classList.contains('hidden')) return;
    if (!loaded) { pane.innerHTML = PCRAed.mark(loadingSkel()); load(); return; }
    if (missing) {
      pane.innerHTML = `<div class="dpr-empty card"><h3>Deposit refunds are not set up yet</h3><p>Run <b>migrations/SQL_014.sql</b> in Supabase (SQL Editor → paste → Run), then refresh this page.</p></div>`;
      return;
    }
    if (loadError) {
      pane.innerHTML = PCRAed.mark(`<div class="dpr-empty card"><h3>Deposit refunds could not be loaded</h3>
        <p>${loadError === 'TIMEOUT' ? 'The database took too long to answer. Run <b>migrations/SQL_015.sql</b> in Supabase (SQL Editor → paste → Run) — it makes the refund list fast — then press Try again.' : esc(loadError)}</p>
        <p style="margin-top:12px"><button type="button" class="sp-btn sp-btn-primary" data-rf="retry">Try again</button></p></div>`);
      return;
    }
    const counts = Object.fromEntries(STAGES.map(([k]) => [k, rows.filter(r => inStage(r, k)).length]));
    const s = settings();
    pane.innerHTML = PCRAed.mark(`
      <div class="dpr-head">
        <div class="dpr-title"><h2>Deposit refunds</h2>
          <p>Deposits are due ${s.refund_after_days} days after the contract is closed. ${lastImport && lastImport.at ? `Caryaati report imported ${esc(new Date(lastImport.at).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }))}${lastImport.file ? ` · ${esc(lastImport.file)}` : ''}.` : 'Import the Caryaati “To Refund” report to start.'}</p></div>
        <div class="dpr-actions">
          ${can.add ? `<label class="sp-btn sp-btn-primary dpr-import">⬆ Import Caryaati report<input type="file" id="rfFile" accept=".xlsx,.xls,.csv" hidden></label>` : ''}
          ${can.edit ? `<button type="button" class="sp-btn" data-rf="bankfile">⬇ Bank refund file <i class="dpr-badge">${rows.filter(r => r.stage === 'approved' && refundHow(r) === 'card').length}</i></button>
          <button type="button" class="sp-btn" data-rf="linkfile" title="The payment-link provider's refund form (Magnati), filled in">⬇ Link refund file <i class="dpr-badge">${rows.filter(r => r.stage === 'approved' && refundHow(r) === 'link').length}</i></button>
          <button type="button" class="sp-btn" data-rf="match">⇄ Match bank refunds</button>` : ''}
          <button type="button" class="sp-btn dpr-bell ${inbox.new ? 'has' : ''}" data-rf="inbox" title="Customer answers: bank details and refund / keep confirmations">${BELL}${inbox.new ? `<i class="dpr-badge">${inbox.new}</i>` : ''}</button>
          <button type="button" class="sp-btn" data-rf="helper" title="Outlook helper and settings">⚙ Email &amp; settings</button>
        </div>
      </div>
      ${kpis()}
      <div class="dpr-stages" role="tablist">${STAGES.map(([k, label, hint]) => k === 'owes' ? [k, `Deduction more than ${kLabel(bigLimit())}`, `Deductions over ${PCRAed.amt(money(bigLimit()))} — send the balance notice, reminders and a follow-up`] : [k, label, hint]).map(([k, label, hint]) => `<button type="button" role="tab" class="dpr-stage ${stage === k ? 'on' : ''}" data-stage="${k}" title="${esc(hint)}">${label}<i>${counts[k]}</i></button>`).join('')}</div>
      <p class="dpr-hint">${esc(stage === 'owes' ? `Deductions over AED ${money(bigLimit())} — these are not in “Due now”. Send the balance notice, then a reminder after ${settings().owe_remind_days} days and a final follow-up ${settings().owe_follow_days} days later (Email & settings).` : (STAGES.find(x => x[0] === stage) || [])[2] || '')}</p>
      ${dates.length && can.edit ? `<div class="dpr-dup"><span><b>${dates.length} refund${dates.length === 1 ? ' has a date' : 's have dates'} to check.</b> The date of the original payment was taken as the refund date, or day and month are changed over. PRS suggests the right date.</span><button type="button" class="sp-btn sp-btn-primary" data-rf="dates">Review ${dates.length}</button></div>` : ''}
      ${moves.length && can.edit ? `<div class="dpr-dup"><span><b>${moves.length} refund${moves.length === 1 ? ' is' : 's are'} in the list twice.</b> The same customer has the same deposit on a newer contract. Join them so each deposit is refunded once.</span><button type="button" class="sp-btn sp-btn-primary" data-rf="moves">Review ${moves.length}</button></div>` : ''}
      <div id="rfTable"></div>`);
    buildTable();
  }
  // v94: date range of the refund date (Refunded · tell customer / Done) — kept for the next visit
  let rfRange = (() => { try { return JSON.parse(localStorage.getItem('pcr_rf_done_range') || 'null') || { mode: 'all' }; } catch (_) { return { mode: 'all' }; } })();
  const isoD = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  function rangeOf(rg) {
    const t = new Date(`${today()}T00:00:00`), add = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
    if (rg.mode === 'today') return { from: isoD(t), to: isoD(t) };
    if (rg.mode === 'yesterday') return { from: isoD(add(t, -1)), to: isoD(add(t, -1)) };
    if (rg.mode === 'week') { const m = add(t, -((t.getDay() + 6) % 7)); return { from: isoD(m), to: isoD(add(m, 6)) }; }
    if (rg.mode === 'month') return { from: isoD(new Date(t.getFullYear(), t.getMonth(), 1)), to: isoD(new Date(t.getFullYear(), t.getMonth() + 1, 0)) };
    if (rg.mode === 'last-month') return { from: isoD(new Date(t.getFullYear(), t.getMonth() - 1, 1)), to: isoD(new Date(t.getFullYear(), t.getMonth(), 0)) };
    if (rg.mode === '30') return { from: isoD(add(t, -29)), to: isoD(t) };
    if (rg.mode === 'custom' && (rg.from || rg.to)) return { from: rg.from || rg.to, to: rg.to || rg.from };
    return null;
  }
  const rangeStages = ['done', 'refunded'];
  function rangeToolbar(total, shown) {
    if (!rangeStages.includes(stage)) return '';
    const r = rangeOf(rfRange);
    const opt = (v, l) => `<option value="${v}" ${rfRange.mode === v ? 'selected' : ''}>${l}</option>`;
    return `<div class="dpr-range ${r ? 'on' : ''}" title="Refund date"><span>Refunded</span>
      <select data-rng="mode">${opt('all', 'All dates')}${opt('today', 'Today')}${opt('yesterday', 'Yesterday')}${opt('week', 'This week')}${opt('month', 'This month')}${opt('last-month', 'Last month')}${opt('30', 'Last 30 days')}${opt('custom', 'Custom range…')}</select>
      <input type="date" data-rng="from" value="${esc(r ? r.from : '')}" aria-label="From"><i>–</i><input type="date" data-rng="to" value="${esc(r ? r.to : '')}" aria-label="To">
      ${r ? `<small>${shown} of ${total}</small><button type="button" class="dpr-range-x" data-rng="clear" title="All dates" aria-label="All dates">×</button>` : ''}</div>`;
  }
  // v117: source and refund status (only while the PRS integration is ON)
  const prsFilter = { source: '', status: '' };
  function prsToolbar() {
    if (!(app.prsOn && app.prsOn())) return '';
    const o = (v, l, cur) => `<option value="${esc(v)}" ${cur === v ? 'selected' : ''}>${esc(l)}</option>`;
    return `<div class="dpr-range on"><span>Source</span><select data-prsf="source">${o('', 'All', prsFilter.source)}${o('prs', 'PRS', prsFilter.source)}${o('caryaati', 'Caryaati', prsFilter.source)}</select><span>PRS status</span><select data-prsf="status">${o('', 'All', prsFilter.status)}${['Pending', 'Partially Refunded', 'Refunded', 'On Hold', 'Cancelled / Not Eligible'].map(x => o(x, x, prsFilter.status)).join('')}</select></div>`;
  }
  function prsCard(r) {
    const p = r.prs; if (!p) return '';
    return `<div class="dpr-orig"><div class="dpr-orig-st"><span class="dpr-chip violet">PRS</span><span class="dpr-chip ${{ Refunded: 'green', Pending: 'amber', 'Partially Refunded': 'blue', 'On Hold': 'amber' }[p.status] || 'slate'}">${esc(p.status)}</span><span>The rental account is the source of these figures.</span></div>
      <dl class="dpr-kv"><dt>Contract</dt><dd><a href="../rentals/#/agreements/id/${p.agreement_id}" target="_blank" rel="noopener">${esc(p.agreement_no)} ↗</a> · closed ${dmy(String(p.closed || '').slice(0, 10))}</dd><dt>Registration</dt><dd class="dpr-mono">${esc(p.plate || '—')}</dd><dt>Original deposit</dt><dd>${PCRAed.amt(money(p.received))}</dd>
      <dt>Used for charges</dt><dd>${PCRAed.amt(money(p.adjusted))}</dd><dt>Refunded before</dt><dd>${PCRAed.amt(money(p.refunded))}</dd><dt>Remaining deposit</dt><dd>${PCRAed.amt(money(p.held))}</dd><dt>Still outstanding</dt><dd>${PCRAed.amt(money(p.balance))}</dd><dt>Can be refunded</dt><dd><b>${PCRAed.amt(money(['Refunded', 'Cancelled / Not Eligible'].includes(p.status) ? 0 : r.refund_amount))}</b></dd></dl>
      <p class="dpr-help">“Mark refunded” here also posts the refund (and takes the outstanding charges from the deposit) in the PRS rental, once. No cash entry is made in Received.</p></div>`;
  }
  function buildTable() {
    const host = pane.querySelector('#rfTable');
    if (!host || !window.PCR) return;
    const { DataTable } = window.PCR;
    const inStageList = rows.filter(r => inStage(r, stage));
    const rr = rangeStages.includes(stage) ? rangeOf(rfRange) : null;
    const prsF = app.prsOn && app.prsOn() ? prsFilter : { source: '', status: '' };
    const dated = rr ? inStageList.filter(r => { const d = String(r.refunded_at || '').slice(0, 10); return d && d >= rr.from && d <= rr.to; }) : inStageList;
    const list = dated.filter(r => (!prsF.source || (isPrs(r) ? 'prs' : 'caryaati') === prsF.source) && (!prsF.status || (r.prs && r.prs.status === prsF.status)));
    const ordered = stage === 'approved' ? approvedOrder(rows.filter(r => inStage(r, 'approved'))) : null, place = ordered ? new Map(ordered.map((r, i) => [r.id, i + 1])) : null;
    const dueCell = r => {
      if (!r.due_date) return '<span class="dpr-muted">—</span>';
      const d = r.days_to_due;
      const tone = r.stage === 'due' ? (d < -14 ? 'rose' : 'amber') : r.stage === 'waiting' ? (d <= 7 ? 'blue' : 'slate') : ['approved', 'sent'].includes(r.stage) ? (d > 0 ? 'blue' : d < -14 ? 'rose' : 'amber') : 'slate';
      return `<span class="dpr-date">${dmy(r.due_date)}</span><span class="dpr-chip ${tone}">${r.stage === 'approved' || r.stage === 'sent' ? DUE_TXT(d) : r.stage === 'due' || r.stage === 'waiting' ? (d > 0 ? `in ${d} day${d === 1 ? '' : 's'}` : d === 0 ? 'today' : `${-d} day${d === -1 ? '' : 's'} late`) : ''}</span>`;
    };
    const payCell = r => {
      const pd = r.pay_details || {};
      if (r.pay_channel === 'link') return `<span class="dpr-chip violet">Payment link</span>${pd.link_ref ? `<span class="dpr-sub dpr-mono">${esc(pd.link_ref)}</span>` : ''}`;
      if (r.pay_channel === 'cash') return `<span class="dpr-chip slate">Cash</span>${pd.receipt_no ? `<span class="dpr-sub">receipt ${esc(pd.receipt_no)}</span>` : ''}`;
      if (r.pay_channel === 'bank') return `<span class="dpr-chip slate">Bank transfer</span>${pd.transfer_ref || pd.sender_account ? `<span class="dpr-sub dpr-mono">${esc(pd.transfer_ref ? 'ref ' + pd.transfer_ref : pd.sender_account)}</span>` : ''}`;
      if (r.card_no) return `<span class="dpr-mono">${esc(r.card_no)}</span>${r.auth_code ? `<span class="dpr-sub">auth ${esc(r.auth_code)} · ${dmy(r.txn_date)}</span>` : ''}${cardOk(r.card_no) ? '' : '<span class="dpr-chip amber">first 6 digits missing</span>'}`;
      return '<span class="dpr-chip amber">not set</span>';
    };
    const oweCell = r => {
      const o = r.owe, last = o.last ? `<span class="dpr-sub">${esc(OWE_KIND[o.last.kind])} ${o.last.via === 'whatsapp' ? 'WhatsApp' : '✉'} ${dmy(String(o.last.at).slice(0, 10))}</span>` : '';
      if (!o.next) return `<span class="dpr-chip green">${r.owed > 0 ? 'all sent' : 'told'}</span>${last}`;
      const d = diffDays(o.due, today());
      return `<span class="dpr-chip ${o.overdue ? 'rose' : 'slate'}">${esc(OWE_KIND[o.next])} ${o.overdue ? (o.next === 'notice' ? 'to send' : d < 0 ? `due ${-d}d ago` : 'due today') : `on ${ddmm(o.due)}`}</span>${last}`;
    };
    const contactCell = r => `${r.customer ? `<span class="dpr-chip ${r.customer.matched_by === 'linked' ? 'teal' : 'blue'}" title="Customers Base">CB</span>` : ''}${r.c_email ? '<span class="dpr-ico" title="' + esc(r.c_email) + '">✉</span>' : '<span class="dpr-ico off" title="No email">✉</span>'}${r.c_mobile ? '<span class="dpr-ico" title="' + esc(r.c_mobile) + '">✆</span>' : '<span class="dpr-ico off" title="No mobile">✆</span>'}${r.emailed_at ? '<span class="dpr-chip green">emailed</span>' : ''}${r.whatsapp_at ? '<span class="dpr-chip green">WhatsApp</span>' : ''}`;
    const cols = [
      ...(place ? [{ key: 'ord', label: '#', numeric: true, width: '46px', html: r => `<span class="dpr-grip" ${can.edit ? 'title="Press and hold the row, then drag it up or down"' : ''}>${place.get(r.id) || ''}</span>`, sortGet: r => place.get(r.id) || 9999, get: r => place.get(r.id) || '' }] : []),
      ...(app.prsOn && app.prsOn() ? [{ key: 'source', label: 'Source', html: r => `<span class="dpr-chip ${isPrs(r) ? 'violet' : 'blue'}">${isPrs(r) ? 'PRS' : 'Caryaati'}</span>${r.prs ? `<span class="dpr-sub">${esc(r.prs.status)}</span>` : ''}`, get: r => (isPrs(r) ? 'PRS' : 'Caryaati') }] : []),
      { key: 'contract_no', label: 'Contract', numeric: true, html: r => `<b class="dpr-mono">${esc(r.contract_no)}</b>${isPrs(r) ? '<span class="dpr-chip violet">PRS</span>' : ''}${r.batch_no ? `<span class="dpr-sub">file ${esc(r.batch_no)}</span>` : ''}${(r.moved_from || []).length ? `<span class="dpr-sub" title="The same deposit was on ${esc((r.moved_from || []).map(m => 'CN ' + m.contract_no).join(', '))} before">was CN ${esc(r.moved_from[r.moved_from.length - 1].contract_no)}</span>` : ''}` },
      { key: 'customer_name', label: 'Customer', html: r => `<span class="dpr-name">${esc(r.customer_name)}</span>${r.refund_type && r.refund_type !== 'deposit' ? `<span class="dpr-chip violet dpr-type">${esc(RTYPE[r.refund_type] || r.refund_type)}</span>` : ''}<span class="dpr-sub">${esc(r.vehicle)}</span>` },
      { key: 'open_date', label: 'Opened', type: 'date', html: r => r.open_date ? dmy(r.open_date) : '<span class="dpr-muted">—</span>', sortGet: r => r.open_date || '' },
      { key: 'close_date', label: 'Closed', type: 'date', html: r => r.close_date ? dmy(r.close_date) : '<span class="dpr-chip blue">open</span>', sortGet: r => r.close_date || '9999' },
      // v119: the day the bank refunded it (and the day the customer was told) — sortable, newest first
      ...(['done', 'refunded'].includes(stage) ? [{ key: 'refunded_at', label: 'Refund date', type: 'date', html: r => r.refunded_at ? `<span class="dpr-date">${dmy(String(r.refunded_at).slice(0, 10))}</span>` : '<span class="dpr-muted">—</span>', sortGet: r => String(r.refunded_at || '').slice(0, 10), get: r => String(r.refunded_at || '').slice(0, 10) }] : []),
      ...(stage === 'done' ? [{ key: 'told_at', label: 'Customer told', type: 'date', html: r => { const t = r.emailed_at || r.whatsapp_at; return t ? `<span class="dpr-date">${dmy(isoD(new Date(t)))}</span><span class="dpr-sub">${[r.emailed_at && 'email', r.whatsapp_at && 'WhatsApp'].filter(Boolean).join(' + ')}</span>` : '<span class="dpr-muted">marked by hand</span>'; }, sortGet: r => String(r.emailed_at || r.whatsapp_at || ''), get: r => { const t = r.emailed_at || r.whatsapp_at; return t ? isoD(new Date(t)) : ''; } }] : []),
      ...(stage === 'sent' ? [{ key: 'requested_at', label: 'Sent on', type: 'date', html: r => r.requested_at ? `<span class="dpr-date">${dmy(isoD(new Date(r.requested_at)))}</span><span class="dpr-sub">${Math.max(0, diffDays(today(), isoD(new Date(r.requested_at))))} days ago</span>` : '<span class="dpr-muted">—</span>', sortGet: r => String(r.requested_at || ''), get: r => r.requested_at ? isoD(new Date(r.requested_at)) : '' }] : []),
      ...(['done', 'refunded'].includes(stage) ? [] : [{ key: 'due_date', label: 'Refund due', html: dueCell, sortGet: r => r.due_date || '9999', get: r => r.due_date || '' }]),
      // v124: when and by whom it was approved, and whether that was before the refund day
      ...(stage === 'approved' ? [{ key: 'approved_at', label: 'Approved', type: 'date', html: r => { const a = approvedOn(r), early = a && r.due_date ? diffDays(r.due_date, a) : 0; return a ? `<span class="dpr-date">${dmy(a)}</span>${early > 0 ? `<span class="dpr-chip violet" title="Approved ${early} day${early === 1 ? '' : 's'} before the refund day">${early}d early</span>` : ''}<span class="dpr-sub">${esc(r.approved_by || '')}</span>` : '<span class="dpr-muted">—</span>'; }, sortGet: r => String(r.approved_at || ''), get: r => approvedOn(r) }] : []),
      { key: 'deposit_amount', label: 'Deposit', align: 'right', numeric: true, sum: true, html: r => money(r.deposit_amount), get: r => Number(r.deposit_amount) },
      { key: 'deductions_total', label: 'Deductions', align: 'right', numeric: true, sum: true, html: r => Number(r.deductions_total) ? `<span class="dpr-neg">AED −${money(r.deductions_total)}</span>` : '<span class="dpr-muted">—</span>', get: r => Number(r.deductions_total) },
      { key: 'refund_amount', label: 'Refund', align: 'right', numeric: true, sum: true, html: r => `<b>AED ${money(r.refund_amount)}</b>`, get: r => Number(r.refund_amount) },
      { key: 'card_no', label: 'Deposit paid with', html: payCell, get: r => r.pay_channel === 'card' || !r.pay_channel ? r.card_no : r.pay_channel },
      { key: 'contact', label: 'Customer contact', sortable: false, html: contactCell, get: r => [r.c_email, r.c_mobile].filter(Boolean).join(' ') },
      ...(stage === 'owes' ? [{ key: 'owe_next', label: 'Balance messages', html: r => oweCell(r), sortGet: r => r.owe.next ? (r.owe.due || '') : '9999', get: r => r.owe.last ? `${OWE_KIND[r.owe.last.kind]} ${dmy(String(r.owe.last.at).slice(0, 10))}` : 'none sent' },
        { key: 'owed', label: 'Customer owes', align: 'right', numeric: true, sum: true, html: r => r.owed ? `<b class="dpr-neg">AED ${money(r.owed)}</b>` : '<span class="dpr-muted">—</span>', get: r => r.owed }] : []),
      { key: 'stage', label: 'Stage', html: r => `<span class="dpr-chip ${STAGE_TONE[r.stage]}">${STAGE_LABEL[r.stage] || r.stage}</span>${r.refunded_at ? `<span class="dpr-sub">refunded ${dmy(r.refunded_at)}</span>` : ''}`, get: r => STAGE_LABEL[r.stage] }
    ];
    const bulkHtml = can.edit ? `${stage === 'due' || stage === 'all' ? '<button class="btn btn-xs btn-primary" data-bulk="approve">✓ Approve</button>' : ''}
      ${stage === 'approved' ? '<button class="btn btn-xs btn-primary" data-bulk="bankfile">⬇ Bank file</button>' : ''}
      ${stage === 'refunded' ? '<button class="btn btn-xs btn-primary" data-bulk="notified">✓ Mark customers told</button>' : ''}
      <button class="btn btn-xs" data-bulk="hold">On hold</button>` : '';
    table = new DataTable(host, {
      title: 'Deposit refunds', exportName: `deposit_refunds_${stage}${rr ? `_${rr.from}_${rr.to}` : ''}`, rowKey: r => r.id, selectable: can.edit, bulk: bulkHtml, pageSize: 50, psKey: 'rf_ps', ...(stage === 'approved' ? { prefKey: 'rf_approved_order' } : {}),
      toolbar: rangeToolbar(inStageList.length, list.length) + prsToolbar(),
      sort: stage === 'approved' ? { key: 'ord', dir: 'asc' } : stage === 'owes' ? { key: 'owe_next', dir: 'asc' } : stage === 'due' ? { key: 'due_date', dir: 'asc' } : stage === 'waiting' ? { key: 'due_date', dir: 'asc' } : ['done', 'refunded'].includes(stage) ? { key: 'refunded_at', dir: 'desc' } : stage === 'sent' ? { key: 'requested_at', dir: 'desc' } : { key: 'close_date', dir: 'desc' },
      columns: cols, onRowClick: r => open(r.id),
      emptyText: stage === 'due' ? 'No deposit is due for refund right now.' : rr ? 'No refund in this period.' : 'Nothing here.'
    });
    table.setRows(list);
    if (stage === 'approved' && can.edit) holdToMove(host, moveApproved);
    const setRange = next => { rfRange = next; try { localStorage.setItem('pcr_rf_done_range', JSON.stringify(rfRange)); } catch (_) { /* not kept */ } render(); };
    host.addEventListener('change', event => {
      const el = event.target.closest('[data-rng]'); if (!el) return;
      if (el.dataset.rng === 'mode') setRange(el.value === 'custom' ? { mode: 'custom', from: (rangeOf(rfRange) || {}).from || today(), to: (rangeOf(rfRange) || {}).to || today() } : { mode: el.value });
      else { const cur = rangeOf(rfRange) || {}; const nx = { mode: 'custom', from: cur.from || '', to: cur.to || '' }; nx[el.dataset.rng] = el.value; if (nx.from && nx.to && nx.from > nx.to) nx[el.dataset.rng === 'from' ? 'to' : 'from'] = el.value;
        // v121: after the box is left (Tab goes on to the next one); the list is drawn again and the focus stays where it is
        setTimeout(() => { const at = document.activeElement?.dataset?.rng; setRange(nx); if (at) host.querySelector(`[data-rng="${at}"]`)?.focus(); }, 0); }
    });
    host.querySelectorAll('[data-prsf]').forEach(x => { x.onchange = () => { prsFilter[x.dataset.prsf] = x.value; render(); }; });
    host.addEventListener('click', event => { if (event.target.closest('[data-rng="clear"]')) { event.stopPropagation(); setRange({ mode: 'all' }); } }, true);
    host.addEventListener('click', event => {
      const b = event.target.closest('[data-bulk]'); if (!b) return;
      event.stopPropagation();
      const sel = table.selectedRows();
      if (!sel.length) { app.showToast('Select refunds first.', true); return; }
      bulkAction(b.dataset.bulk, sel);
    }, true);
  }
  // ---- v124: Approved — own order, by press-and-hold like Expenses / Received ----
  const DUE_TXT = d => (d > 0 ? `due in ${d} day${d === 1 ? '' : 's'}` : d === 0 ? 'due today' : `due ${-d} day${d === -1 ? '' : 's'} ago`);
  const approvedOn = r => (r.approved_at ? isoD(new Date(r.approved_at)) : '');
  // the place the user gave it; approved (again) later → at the end, in the order of approval
  function approvedOrder(list) {
    const at = r => { const o = order[r.id]; return o && !(r.approved_at && new Date(r.approved_at) > new Date(o.at)) ? o.pos : null; };
    return list.slice().sort((a, b) => { const x = at(a), y = at(b); if (x !== null && y !== null) return x - y || a.id - b.id; if (x !== null) return -1; if (y !== null) return 1; return String(a.approved_at || '').localeCompare(String(b.approved_at || '')) || a.id - b.id; });
  }
  async function moveApproved(id, targetId, after) {
    // the list as it is on the screen (also when it was sorted by a column); entries hidden by a search or filter keep their place behind
    const all = approvedOrder(rows.filter(r => inStage(r, 'approved'))), base = table.sort && table.sort.key === 'ord' && table.sort.dir !== 'desc' ? all : [...table.view, ...all.filter(r => !table.view.includes(r))];
    const row = base.find(r => String(r.id) === id), next = base.filter(r => r !== row); let to = next.findIndex(r => String(r.id) === targetId);
    if (!row || to < 0) return; if (after) to += 1; next.splice(to, 0, row);
    if (next.every((r, i) => r === base[i])) return;
    const was = order, now = new Date(Date.now() + 1000).toISOString(); order = Object.fromEntries(next.map((r, i) => [r.id, { pos: i + 1, at: now }]));
    const page = table.page, y = pane.querySelector('#rfTable .dt-scroll')?.scrollLeft || 0; table.sort = { key: 'ord', dir: 'asc' }; keepOrdSort(); render(); table.page = page; table.render(); const sc = pane.querySelector('#rfTable .dt-scroll'); if (sc) sc.scrollLeft = y;
    try { order = await app.call('cc_refund_order', { p_ids: next.map(r => r.id) }) || order; app.showToast('Row moved.'); }
    catch (e) { order = was; render(); app.showToast(/function|schema/i.test(e.message) ? 'The order could not be saved: run migrations/SQL_088.sql in Supabase first.' : `The row could not be moved: ${e.message}`, true); }
  }
  const keepOrdSort = () => { try { window.PCR.Prefs.set('sort:rf_approved_order', { key: 'ord', dir: 'asc' }); } catch (_) { /* not remembered */ } };
  // press and hold a row (0.45 s), then drag; a short click still opens the refund
  function holdToMove(box, onDrop) {
    const tbody = box.querySelector('tbody'); let wait = null, drag = null, raf = 0;
    const clear = () => tbody.querySelectorAll('.drop-before, .drop-after').forEach(n => n.classList.remove('drop-before', 'drop-after'));
    const noScroll = e => { if (drag) e.preventDefault(); }, noMenu = e => { if (wait || drag) e.preventDefault(); };
    const aim = () => {
      const trs = [...tbody.querySelectorAll('tr[data-k]')]; if (!drag || !trs.length) return;
      let hit = document.elementFromPoint(drag.x, drag.y)?.closest('tr[data-k]'), after; if (hit && !tbody.contains(hit)) hit = null;
      if (hit) { const q = hit.getBoundingClientRect(); after = drag.y >= q.top + q.height / 2; } else if (drag.y < trs[0].getBoundingClientRect().top) { hit = trs[0]; after = false; } else if (drag.y > trs[trs.length - 1].getBoundingClientRect().bottom) { hit = trs[trs.length - 1]; after = true; } else return;
      clear(); drag.target = hit; drag.after = after; if (hit !== drag.tr) hit.classList.add(after ? 'drop-after' : 'drop-before');
    };
    const tick = () => { if (!drag) return; const h = window.innerHeight, by = drag.y < 90 ? -Math.min(22, (90 - drag.y) / 3 + 4) : drag.y > h - 70 ? Math.min(22, (drag.y - h + 70) / 3 + 4) : 0; if (by) { let n = tbody.parentElement; while (n && !(n.scrollHeight > n.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(n).overflowY))) n = n.parentElement; (n || document.scrollingElement).scrollTop += by; } aim(); raf = requestAnimationFrame(tick); };
    const stop = () => { if (wait) clearTimeout(wait.timer); wait = null; cancelAnimationFrame(raf); if (drag) drag.tr.classList.remove('row-dragging'); clear(); document.body.classList.remove('reordering-rows'); drag = null;
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', stop); window.removeEventListener('touchmove', noScroll); window.removeEventListener('contextmenu', noMenu, true); };
    const start = () => { if (!wait) return; drag = { tr: wait.tr, x: wait.x, y: wait.y, target: null }; wait = null; drag.tr.classList.add('row-dragging'); document.body.classList.add('reordering-rows'); try { getSelection().removeAllRanges(); navigator.vibrate?.(15); } catch (_) { /* */ } raf = requestAnimationFrame(tick); };
    const move = e => { if (wait) { wait.x = e.clientX; wait.y = e.clientY; if (Math.hypot(e.clientX - wait.sx, e.clientY - wait.sy) > 6) stop(); } else if (drag) { drag.x = e.clientX; drag.y = e.clientY; aim(); } };
    const up = () => { const d = drag; stop(); if (!d) return; const swallow = e => { e.stopPropagation(); e.preventDefault(); }; window.addEventListener('click', swallow, { capture: true, once: true }); setTimeout(() => window.removeEventListener('click', swallow, true), 60);   // the release is not a click on the row
      if (d.target && d.target !== d.tr) onDrop(d.tr.dataset.k, d.target.dataset.k, d.after); };
    tbody.addEventListener('pointerdown', e => {
      if (e.button !== 0 || wait || drag || e.target.closest('input, button, a, label, select')) return; const tr = e.target.closest('tr[data-k]'); if (!tr) return;
      wait = { tr, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, timer: setTimeout(start, 450) };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', stop); window.addEventListener('touchmove', noScroll, { passive: false }); window.addEventListener('contextmenu', noMenu, true);
    });
  }
  async function bulkAction(kind, sel) {
    try {
      if (kind === 'approve') {
        const bad = sel.filter(r => !r.pay_channel && !r.card_no);
        if (bad.length && !(await confirmBox(`${bad.length} refund${bad.length === 1 ? ' has' : 's have'} no deposit payment details yet`, 'Approve anyway? You can add the card details before making the bank file.', 'Approve'))) return;
        await bulk(sel.map(r => r.id), { status: 'approved', approved_at: new Date().toISOString(), approved_by: app.userName() }, 'approved', 'Approved for refund');
        app.showToast(`${sel.length} refund${sel.length === 1 ? '' : 's'} approved.`);
      }
      if (kind === 'hold') { await bulk(sel.map(r => r.id), { status: 'on_hold' }, 'status', 'Put on hold'); app.showToast('Put on hold.'); }
      if (kind === 'notified') { await bulk(sel.map(r => r.id), { status: 'notified' }, 'status', 'Customer told'); app.showToast('Marked as told.'); }
      if (kind === 'bankfile') { openBankFile(sel.map(r => r.id), sel.length && sel.every(r => refundHow(r) === 'link') ? 'link' : 'card'); return; }
      render();
    } catch (e) { app.showToast(e.message, true); }
  }
  // a small confirm that opens above the side panel (both are in the top layer)
  function confirmBox(title, text, ok = 'OK') {
    return new Promise(resolve => {
      const box = document.createElement('dialog');
      box.className = 'dpr-confirm';
      box.innerHTML = PCRAed.mark(`<form method="dialog"><h3>${PCRAed.mark(esc(title))}</h3><p>${PCRAed.mark(esc(text))}</p><div class="dpr-confirm-actions"><button type="submit" value="no" class="sp-btn">Cancel</button><button type="submit" value="yes" class="sp-btn sp-btn-primary" autofocus>${esc(ok)}</button></div></form>`);
      (panel?.closest('.cc-root') || document.body).appendChild(box);
      box.addEventListener('close', () => { resolve(box.returnValue === 'yes'); box.remove(); });
      box.showModal();
    });
  }

  // ---- import the Caryaati report ------------------------------------------------------------
  async function importFile(file) {
    try {
      const XLSX = await app.loadXLSX();
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: false });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const table = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' });
      const head = (table[0] || []).map(h => String(h).toLowerCase().replace(/[^a-z]/g, ''));
      const col = (...names) => head.findIndex(h => names.includes(h));
      const c = { cust: col('customer', 'customername', 'name'), cno: col('contractno', 'contract', 'contractnumber'), veh: col('vehicleno', 'vehicle'), open: col('opendate'), close: col('closedate'),
        type: col('type'), status: col('status'), rcv: col('depositrcv', 'depositreceived'), used: col('depositused'), amount: col('depositamount', 'deposit') };
      if (c.cno < 0 || c.cust < 0 || c.amount < 0) throw new Error('This is not the Caryaati “To Refund” report (columns Customer, Contract no., Deposit Amount are needed).');
      const out = [];
      table.slice(1).forEach(row => {
        const rawNo = String(row[c.cno] || '').trim();
        const no = (/^(\d+)/.exec(rawNo) || [])[1];
        if (!no) return;
        // Caryaati glues the customer type to the name and the contract no. ("19380Walk-in")
        const suffix = rawNo.slice(no.length).trim();
        let name = String(row[c.cust] || '').trim();
        if (suffix && name.endsWith(suffix)) name = name.slice(0, -suffix.length).trim();
        out.push({
          contract_no: no, customer_name: name.replace(/\s+/g, ' '), customer_type: suffix, vehicle: c.veh >= 0 ? String(row[c.veh] || '').trim() : '',
          open_date: c.open >= 0 ? parseCaryaatiDate(row[c.open]) : null, close_date: c.close >= 0 ? parseCaryaatiDate(row[c.close]) : null,
          caryaati_status: c.status >= 0 ? String(row[c.status] || '').trim() : '',
          deposit_received: c.rcv >= 0 ? num(row[c.rcv]) : null, deposit_used: c.used >= 0 ? num(row[c.used]) : 0, deposit_amount: num(row[c.amount])
        });
      });
      if (!out.length) throw new Error('No contracts were found in the file.');
      // v119: the same customer with a new contract number = the same deposit, moved to the next rental — the entry takes
      // the new number instead of a second refund being added
      if (can.edit) {
        const found = await app.call('cc_refund_import_check', { p_rows: out }).catch(e => { if (e.missing || /Could not find/i.test(e.message)) return []; throw e; });
        if (found && found.length && (await askMoves(found, 'import', file.name)) === null) { app.showToast('Import stopped — nothing was changed.'); return; }
      }
      const res = await app.call('cc_refund_import', { p_rows: out, p_file: file.name });
      await load('autofill');
      reconcile(true);
      const inFile = new Set(out.map(x => String(x.contract_no)));
      if (moves.length && can.edit && (await askMoves(moves, 'dup'))) await load('autofill');
      const gone = rows.filter(r => !r.moved_to && ['open', 'approved', 'requested', 'on_hold'].includes(r.status) && !isPrs(r) && !inFile.has(String(r.contract_no)));
      app.showToast(`Caryaati report imported: ${res.new} new, ${res.updated} updated, ${res.unchanged} unchanged.${gone.length ? ` ${gone.length} refund${gone.length === 1 ? ' is' : 's are'} not in this report — check ${gone.length === 1 ? 'it' : 'them'}.` : ''}`);
      if (gone.length && can.edit) { const nx = await app.call('cc_refund_next_rentals', { p_ids: gone.map(r => r.id) }).catch(() => ({})); openReview(gone, file.name, inFile.size, nx || {}); }
    } catch (e) {
      app.showToast(e.missing ? 'Run migrations/SQL_014.sql in Supabase first.' : `Import failed: ${e.message}`, true);
    }
  }
  // v120: the day a refund was made — suggested, confirmed or changed here. The refund, the card refund in Reports and the entry in
  // Expenses get the same date (cc_refund_date_set). Answers the number saved.
  function askDates(list) {
    return new Promise(resolve => {
      panelMode = 'dates'; currentId = null; let done = false; const one = list.length === 1;
      panelTitle.textContent = one ? 'Date of the refund' : 'Refund dates to check';
      panelSub.textContent = one ? `${titleCase(list[0].name || '')}${list[0].contract ? ` · CN ${list[0].contract}` : ''}` : `${list.length} refunds — the suggested date can be changed`;
      panelBody.innerHTML = PCRAed.mark(`<p class="dpr-help">Ticked refunds get the date shown here, also in Reports and in Expenses. ${list.some(x => x.told) ? 'Customers who were already told are marked: send them the corrected message if you wish.' : ''}</p>
        <div class="dpr-rvlist">${list.map((x, i) => `<div class="dpr-dt" data-dt="${i}"><label class="dpr-dth"><input type="checkbox" data-dton checked><b>${esc(titleCase(x.name || 'Customer not known'))}</b><span>${x.contract ? `CN ${esc(x.contract)} · ` : ''}${PCRAed.amt(money(x.amount))} · ****${esc(x.card || '')}${x.auth ? ` · auth ${esc(x.auth)}` : ''}</span>${x.told ? '<span class="dpr-chip amber">customer already told</span>' : ''}</label>
          <div class="dpr-dtg"><div><small>Refund date now</small><b class="${x.suggest !== x.now ? 'dpr-neg' : ''}">${dmy(x.now)}</b>${x.original && x.now === x.original ? '<small>= the original payment</small>' : ''}</div><i aria-hidden="true">→</i>
            <label class="sp-field"><span>Refund date</span><input type="date" data-dtd value="${esc(x.suggest || x.now)}" min="${esc(x.original || '')}" max="${today()}"></label></div>
          ${x.why ? `<small class="dpr-dtw">Suggested ${esc(x.why)}.</small>` : ''}
          ${x.orig_suggest ? `<label class="dpr-dtw"><input type="checkbox" data-dto checked> Also correct the original payment date: <b>${dmy(x.orig_now)}</b> → <b>${dmy(x.orig_suggest)}</b> (day and month were changed over; the report says ${dmy(x.orig_suggest)})</label>` : ''}</div>`).join('')}</div>`);
      panelFoot.innerHTML = '<button type="button" class="sp-btn" data-dtx="stop">Later</button><span class="dpr-spacer"></span><button type="button" class="sp-btn sp-btn-primary" data-dtx="ok"></button>';
      const items = () => [...panelBody.querySelectorAll('[data-dt]')], ok = panelFoot.querySelector('[data-dtx="ok"]');
      const paint = () => { const n = items().filter(el => { const on = el.querySelector('[data-dton]').checked; el.classList.toggle('on', on); return on; }).length; ok.textContent = one ? 'Save the date' : `Save ${n}`; ok.disabled = !n; };
      const end = v => { if (done) return; done = true; panel.removeEventListener('close', onClose); panelFoot.removeEventListener('click', onFoot); panelBody.onchange = null; if (panel.open) panel.close(); setTimeout(() => resolve(v), 40); };
      let saved = 0; const onClose = () => end(saved);
      const onFoot = async e => {
        const b = e.target.closest('[data-dtx]'); if (!b) return; e.stopPropagation();
        if (b.dataset.dtx === 'stop') return end(saved);
        ok.disabled = true; ok.textContent = 'Saving…'; const bad = [], notes = [];
        for (const el of items().filter(y => y.querySelector('[data-dton]').checked)) {
          const x = list[+el.dataset.dt], day = el.querySelector('[data-dtd]').value, o = el.querySelector('[data-dto]');
          try {
            const r = await app.call('cc_refund_date_set', { p_refund: x.refund_id || null, p_line: x.line_id || null, p_date: day || null, p_original: o && o.checked ? x.orig_suggest : null });
            saved += 1; if (r.note) notes.push(r.note); el.remove();
          } catch (err) { bad.push(`${x.contract ? 'CN ' + x.contract + ': ' : ''}${err.message}`); }
        }
        app.onRefundDates?.();
        if (bad.length) { app.showToast(bad.join(' · '), true); paint(); return; }
        app.showToast(`${saved} refund date${saved === 1 ? '' : 's'} saved.${notes.length ? ' ' + [...new Set(notes)].join(' ') : ''}`, !!notes.length); end(saved);
      };
      panelBody.onclick = null; panelBody.onchange = paint; panelFoot.addEventListener('click', onFoot); paint();
      if (!panel.open) panel.showModal();
      panel.addEventListener('close', onClose);
    });
  }
  // the list of deposits that moved to a newer contract; answers the number moved, 0 = none, null = stopped
  function askMoves(list, why, fileName) {
    return new Promise(resolve => {
      panelMode = 'moves'; currentId = null; let done = false;
      const imp = why === 'import', d = v => (v ? dmy(String(v).slice(0, 10)) : '—');
      panelTitle.textContent = imp ? 'Same customer, new contract' : 'The same deposit is in the list twice';
      panelSub.textContent = imp ? `${list.length} deposit${list.length === 1 ? '' : 's'} in “${fileName}” moved to a new rental` : `${list.length} older entr${list.length === 1 ? 'y' : 'ies'} to join with the newer contract`;
      panelBody.innerHTML = PCRAed.mark(`<p class="dpr-help">${imp ? 'These customers already have a refund here under an older contract, which is not in the new report. Ticked: the refund takes the new contract number, so there is still <b>one</b> refund. Not ticked: the new contract is added as a second deposit.'
        : 'Ticked: the newer contract stays, and the older entry leaves the list. The payment details, notes and history are kept, nothing is deleted.'}</p>
        <label class="dpr-mvall"><input type="checkbox" data-mvall ${list.every(x => x.sure) ? 'checked' : ''}> All ${list.length}</label>
        <div class="dpr-rvlist">${list.map((x, i) => `<label class="dpr-mv ${x.sure ? 'on' : ''}"><input type="checkbox" data-mv="${i}" ${x.sure ? 'checked' : ''}><span class="dpr-mvn"><b>${esc(titleCase(x.name))}</b>${x.sure ? '' : `<span class="dpr-chip amber">${x.status === 'requested' ? 'already sent to the bank' : Number(x.from_amount) !== Number(x.to_amount) ? 'different amount' : 'check the dates'}</span>`}</span>
          <span class="dpr-mvc"><b class="dpr-mono">CN ${x.from}</b><small>${x.from_vehicle ? esc(x.from_vehicle) + ' · ' : ''}${d(x.from_open)} – ${d(x.from_close)}</small><small>${PCRAed.amt(money(x.from_amount))}</small></span><i aria-hidden="true">→</i>
          <span class="dpr-mvc"><b class="dpr-mono">CN ${x.to}</b><small>${x.to_vehicle ? esc(x.to_vehicle) + ' · ' : ''}${d(x.to_open)} – ${d(x.to_close)}</small><small>${PCRAed.amt(money(x.to_amount))}</small></span></label>`).join('')}</div>`);
      panelFoot.innerHTML = PCRAed.mark(`<button type="button" class="sp-btn" data-mvx="stop">${imp ? 'Cancel the import' : 'Later'}</button><span class="dpr-spacer"></span><button type="button" class="sp-btn sp-btn-primary" data-mvx="ok"></button>`);
      const boxes = () => [...panelBody.querySelectorAll('[data-mv]')], ok = panelFoot.querySelector('[data-mvx="ok"]');
      const paint = () => { const n = boxes().filter(b => b.checked).length; boxes().forEach(b => b.closest('.dpr-mv').classList.toggle('on', b.checked)); ok.textContent = imp ? (n ? `Move ${n} and import` : 'Import') : `Join ${n}`; ok.disabled = !imp && !n; };
      const end = v => { if (done) return; done = true; panel.removeEventListener('close', onClose); panelFoot.removeEventListener('click', onFoot); panelBody.onchange = null; if (panel.open) panel.close(); setTimeout(() => resolve(v), 40); };   // after the panel's own close event
      const onClose = () => end(imp ? null : 0);
      const onFoot = async e => {
        const b = e.target.closest('[data-mvx]'); if (!b) return; e.stopPropagation();
        if (b.dataset.mvx === 'stop') return end(imp ? null : 0);
        const pairs = boxes().filter(x => x.checked).map(x => list[+x.dataset.mv]).map(x => ({ from: x.from, to: x.to }));
        if (!pairs.length) return end(0);
        ok.disabled = true; ok.textContent = 'Saving…';
        try {
          const r = await app.call('cc_refund_move', { p_pairs: pairs });
          app.showToast(`${r.moved} deposit${r.moved === 1 ? '' : 's'} moved to the new contract.${r.errors.length ? ' Not moved: ' + r.errors.join(' · ') : ''}`, !!r.errors.length); end(r.moved);
        } catch (err) { app.showToast(err.message, true); paint(); }
      };
      panelBody.onclick = null; panelBody.onchange = e => { if (e.target.matches('[data-mvall]')) boxes().forEach(b => { b.checked = e.target.checked; }); paint(); };
      panelFoot.addEventListener('click', onFoot); paint();
      if (!panel.open) panel.showModal();
      panel.addEventListener('close', onClose);
    });
  }
  // after an import: the deposit payment is filled in by itself when exactly one is found
  // ---- side panel: one refund --------------------------------------------------------------
  async function open(id) {
    if (panelTab.id !== Number(id)) panelTab = { id: Number(id), key: '' };
    currentId = Number(id); panelMode = 'refund';
    const r = byId(id); if (!r) return;
    panelTitle.textContent = `${titleCase(r.customer_name)} · CN ${r.contract_no}`;
    panelSub.textContent = [r.vehicle, r.open_date ? `opened ${dmy(r.open_date)}` : '', r.close_date ? `closed ${dmy(r.close_date)}` : 'contract still open'].filter(Boolean).join(' · ');
    panelBody.innerHTML = PCRAed.mark((window.PCR && PCR.Skel) ? `<div class="dpr-skel" aria-busy="true">${PCR.Skel.lines([40, 14, 14])}${PCR.Skel.panel(3)}${PCR.Skel.panel(4)}${PCR.Skel.panel(2)}</div>` : '<div class="dpr-loading">Looking for the deposit payment…</div>');
    panelFoot.innerHTML = '';
    if (!panel.open) panel.showModal();
    let info;
    const [, got] = await Promise.all([quiet(app.ensureExpensesLoaded), app.call('cc_refund_payments', { p_id: Number(id) }).catch(e => ({ error: e.message }))]);
    info = got || {};
    if (currentId !== Number(id)) return;
    renderRefund(byId(id), info);
    loadHistory(id);
  }
  let draft = null;
  // the original transaction as it stands on the refund (with where it was found)
  function originalCard(r, info, pays) {
    let st = r.source_kind === 'prs' ? ['teal', 'PRS receipt'] : MATCH[r.source_kind === 'manual' ? 'manual' : info.status || r.match_status] || null;
    if (r.source_kind !== 'prs' && info.status === 'none' && (r.txn_date || r.card_no || r.original_amount)) st = MATCH.manual;   // entered by hand: not "no receiving entry"
    if (st && info.status === 'review' && pays.length && pays.every(p => p.basis === 'amount') && !(r.txn_date || r.card_no || r.original_amount)) st = ['rose', 'No linked payment'];
    const rec = info.received, k = info.contract || r.contract || {};
    const has = r.txn_date || r.card_no || r.original_amount;
    return `<div class="dpr-orig">
      ${st ? `<div class="dpr-orig-st"><span class="dpr-chip ${st[0]}">${st[1]}</span><span>${info.status === 'several' ? `${info.strong} payments of this contract have a Fine Deposit — choose the right one below.` : info.status === 'review' && !has ? (pays.length && pays.every(p => p.small) ? `Only payments smaller than the deposit were found for CN ${r.contract_no}. The deposit may have been paid on an earlier rental or in a bank report not imported yet.` : pays.some(p => p.basis === 'earlier') ? 'The deposit may have been paid on an earlier rental of this customer — check the payment below and click it to use it.'
          : pays.length && pays.every(p => p.basis === 'amount') ? `Nothing is linked to CN ${esc(r.contract_no)} or to this customer — only a bank payment of the same amount around the opening date. It can be another customer’s payment.`
          : 'Only payments with a similar customer name were found (no contract number). Check and click one to use it.') : info.status === 'none' && !has ? `No receiving entry for this customer — please import the reports of the day the customer paid (searched ${esc(searchDays(r))}).` : r.source_note ? esc(r.source_note) : ''}</span></div>` : ''}
      <dl class="dpr-kv">
        <dt>Customer</dt><dd>${esc(titleCase(r.customer_name))}${r.customer ? ' <span class="dpr-chip teal">Customers Base</span>' : ''}</dd>
        <dt>Rental</dt><dd>CN ${r.contract_no}${r.vehicle ? ` · ${esc(r.vehicle)}` : ''}${k.pickup_at ? ` · ${dmy(String(k.pickup_at).slice(0, 10))} – ${k.dropoff_at ? dmy(String(k.dropoff_at).slice(0, 10)) : 'open'}` : ''}</dd>
        <dt>Original transaction</dt><dd>${has ? `${r.txn_date ? dmy(String(r.txn_date).slice(0, 10)) : '—'} · ${HOW[r.pay_channel] || '—'} · <b>${PCRAed.amt(r.original_amount != null ? money(r.original_amount) : '—')}</b>` : '<span class="dpr-muted">not set yet</span>'}</dd>
        ${(r.pay_channel || 'card') === 'card' ? `<dt>Card · auth code</dt><dd class="dpr-mono">${esc(r.card_no || '—')} · ${esc(r.auth_code || '—')}</dd>` : `<dt>${esc(HOW[r.pay_channel] || 'Payment')} details</dt><dd>${esc(detailsText(r.pay_details, PAY_FIELDS[r.pay_channel], PAY_OLD[r.pay_channel])) || '<span class="dpr-muted">not entered yet</span>'}</dd>`}
        ${(() => { const l = info.linked || {}; const auths = [...new Set(l.auths || [])], arns = [...new Set(l.arns || [])], rrns = [...new Set(l.rrns || [])];
          return auths.length || arns.length || rrns.length ? `<dt>Bank details <small>(linked transaction, live)</small></dt><dd class="dpr-mono">${auths.length ? 'Auth ' + esc(auths.join(', ')) : ''}${arns.length ? `${auths.length ? ' · ' : ''}ARN ${esc(arns.join(', '))}` : ''}${rrns.length ? ` · RRN ${esc(rrns.join(', '))}` : ''}${r.auth_code && auths.length && !auths.includes(r.auth_code) ? ' <span class="dpr-chip amber">differs from the auth on this refund</span>' : ''}</dd>` : ''; })()}
        <dt>Refund</dt><dd><b>${PCRAed.amt(money(r.refund_amount))}</b> (deposit AED ${money(r.deposit_amount)}${Number(r.deductions_total) ? ` − deductions AED ${money(r.deductions_total)}` : ''})</dd>
        ${rec ? `<dt>Received record</dt><dd>${dmy(String(rec.date).slice(0, 10))} · ${esc(rec.name)} · ${PCRAed.amt(money(rec.total))}${Number(rec.deposit) ? ` (Fine Deposit AED ${money(rec.deposit)})` : ''}<br><small class="dpr-mono">${esc(rec.merchant)}</small></dd>` : ''}
      </dl></div>`;
  }
  const HOW = { card: 'Card (POS)', link: 'Payment link', bank: 'Bank transfer', cash: 'Cash' };
  // v88: what is asked for each way of paying (deposit) and of paying back (refund)
  const PAY_FIELDS = {
    cash: [['receipt_no', 'Receipt number', 'Caryaati / PRS receipt', false], ['received_by', 'Received by', 'staff who took the cash', false]],
    link: [['link_ref', 'Payment-link transaction ID', 'reference in the payment-link report', true], ['payer', 'Paid by (name / email)', 'as shown in the link report', false]],
    // v90: a bank transfer only needs the reference and the sender (Premium Car Rentals DMCC by default, can be changed);
    // the amount is the "Amount paid" field. Older records keep showing what they had (PAY_OLD).
    bank: [['transfer_ref', 'Reference number', 'from the bank statement', false], ['sender_name', 'Sender', '', false, 'Premium Car Rentals DMCC']]
  };
  const PAY_OLD = { bank: [['sender_bank', 'Sender bank'], ['sender_account', 'Sender IBAN / account']] };
  const REFUND_FIELDS = {
    card: [['refund_auth', 'Refund auth code', '', false], ['refund_arn', 'ARN', '', false]],
    cash: [['paid_by', 'Paid by (staff)', 'who handed over the cash', false], ['handed_to', 'Handed to', 'customer or the person who collected it', false], ['voucher_no', 'Voucher / receipt number', '', false]],
    link: [['link_ref', 'Refund reference', 'from the payment-link provider', true]],
    // v92: a refund by bank transfer asks the reference and the sender (the company, can be changed); the amount is "Amount refunded"
    bank: [['transfer_ref', 'Reference number', 'from the bank statement', false], ['sender', 'Sender', '', false, 'Premium Car Rentals DMCC']]
  };
  const REFUND_OLD = { bank: [['beneficiary', 'Beneficiary name'], ['iban', 'IBAN / account'], ['bank_name', 'Bank']] };
  // how a refund is paid back: what was chosen when it was refunded, else how the deposit was paid
  const refundHow = r => (r.refund_details && r.refund_details.method) || r.pay_channel || 'card';
  const fieldsHtml = (defs, vals, attr, editable) => defs.map(([k, label, hint, wide, def]) => `<label class="sp-field ${wide ? 'dpr-wide' : ''}"><span>${label}${hint ? ` <small>${hint}</small>` : ''}</span><input ${attr}="${k}" ${/iban|account|ref|_no/.test(k) ? 'class="dpr-mono"' : ''} value="${esc((vals || {})[k] || (editable && def ? def : ''))}" ${editable ? '' : 'disabled'}></label>`).join('');
  const detailsText = (d, defs, old) => [...(defs || []), ...(old || [])].filter(([k]) => d && d[k]).map(([k, label]) => `${label}: ${d[k]}`).join(' · ');
  // a payment already used by another refund (approved, sent to the bank, refunded): shown as such everywhere
  const LIVE = ['approved', 'requested', 'refunded', 'notified'];
  function payUsedBy(p, r) {
    const l4 = p.last4 || last4Of(p.card || ''), d = String(p.date || '').slice(0, 10);
    return rows.find(o => o.id !== r.id && LIVE.includes(o.status) && (
      (p.received_id && o.received_id && o.received_id === p.received_id) ||
      (p.line_id && o.pay_line_id && Number(o.pay_line_id) === Number(p.line_id)) ||
      (p.auth && o.auth_code && o.auth_code === p.auth && l4 && last4Of(o.card_no || '') === l4 && (!d || !o.txn_date || String(o.txn_date).slice(0, 10) === d)) ||
      (p.how !== 'card' && p.ref && o.pay_details && [o.pay_details.link_ref, o.pay_details.receipt_no, o.pay_details.transfer_ref].includes(p.ref)))) || null;
  }
  const usedLabel = o => o.status === 'refunded' || o.status === 'notified' ? `Refunded${o.refunded_at ? ' ' + dmy(o.refunded_at) : ''} · CN ${o.contract_no}` : o.status === 'requested' ? `Sent to the bank · CN ${o.contract_no}` : `Approved for refund · CN ${o.contract_no}`;
  const MATCH = {
    auto: ['green', 'Matched automatically'],
    manual: ['slate', 'Entered / chosen by hand'],
    several: ['amber', 'Several possible payments'],
    review: ['amber', 'Possible payment — check it'],
    none: ['rose', 'No receiving entry found']
  };
  const depOf = r => Number(r.deposit_received) > 0 ? Number(r.deposit_received) : Number(r.deposit_amount || 0);
  // the payment now on the refund: same channel, date and amount — and the same card / auth when both are known
  // v101: a payment found only by the same amount / a similar name — no contract number, no same card. It may be
  // another customer's payment, so it is never used without the user confirming it.
  // the days searched for the deposit payment (customers often pay before the rental starts)
  const searchDays = r => { if (!r.open_date) return 'the days around the rental start'; const d = new Date(String(r.open_date).slice(0, 10) + 'T00:00:00Z');
    const f = n => { const x = new Date(d.getTime() + n * 86400000); return `${String(x.getUTCDate()).padStart(2, '0')}/${String(x.getUTCMonth() + 1).padStart(2, '0')}/${x.getUTCFullYear()}`; };
    return `${f(-45)} – ${f(3)} (the rental started ${f(0)})`; };
  const weakPay = p => !p.exact && p.basis === 'amount';   // v102: no longer offered by the database (kept for older data)
  function isCurPay(p, r) {
    if (p.how !== r.pay_channel || String(p.date).slice(0, 10) !== String(r.txn_date || '').slice(0, 10) || Math.abs(p.amount - Number(r.original_amount || 0)) >= 0.01) return false;
    if (r.card_no && p.card && last4Of(p.card) && last4Of(r.card_no) && last4Of(p.card) !== last4Of(r.card_no)) return false;
    if (r.auth_code && p.auth && p.auth !== r.auth_code) return false;
    return true;
  }
  // why a payment is in the list
  function payWhy(p, r) {
    const dep = `AED ${money(depOf(r))}`;
    if (p.basis === 'earlier') {
      const was = p.from_cn ? `CN ${p.from_cn}, an earlier rental of this customer` : 'an earlier rental of this customer';
      if (p.exact) return `Exactly the deposit (${dep}) · paid on ${was}${p.samecard ? ' (same card)' : ''} · carried over to CN ${r.contract_no}`;
      const n = String(p.auths_all || '').split(',').filter(x => x.trim()).length;
      if ((p._pays || []).some(q => q.exact && q.basis === 'earlier' && String(q.date).slice(0, 10) === String(p.date).slice(0, 10))) return `The Received row of that payment on CN ${p.from_cn || '—'} (Fine Deposit ${dep} with the other charges paid that day)`;
      return `Fine Deposit ${dep} paid on ${was} — carried over to CN ${r.contract_no}? Check before using.${n > 1 ? ` Paid in ${n} card payments: import the bank POS report of ${dmy(p.date)} (Received → Import) for the exact ${dep} payment and its ARN.` : ''}`;
    }
    if (p.exact) return p.basis === 'card_amount' ? `Exactly the deposit (${dep}) · same card as a payment of CN ${r.contract_no} · no contract number on it`
      : p.basis === 'name_amount' ? `Exactly the deposit (${dep}) · same customer name · no contract number on it` : `Exactly the deposit (${dep}) · contract CN ${r.contract_no}`;
    if (p.small) return `Smaller than the deposit (${dep}) — another payment of CN ${r.contract_no}, not the deposit`;
    if (p.basis === 'amount') return `Same amount as the deposit around the opening date, but no contract number or name — check before using`;
    if (p.basis === 'name') return 'Same customer name, no contract number — check before using';
    return p.score >= 8 ? `Contract CN ${r.contract_no}` : `Another payment of CN ${r.contract_no} (not the deposit)`;
  }
  // the ARN of the payment on this refund: the linked bank line, else the matching payment in the list
  function arnOf(r, info, pays) {
    const l = (info && info.linked) || {}; const arns = [...new Set(l.arns || [])];
    if (arns.length) return arns.join(', ');
    const m = pays.find(p => isCurPay(p, r));
    return m && m.arn ? m.arn : '';
  }
  function renderRefund(r, info = lastInfo) {
    lastInfo = info = info || {};
    draft = { deductions: (Array.isArray(r.deductions) ? r.deductions : []).map(d => ({ ...d })), pick: null };
    const s = settings();
    const pays = (info.payments || []).map(p => ({ ...p, amount: Number(p.amount), deposit: Number(p.deposit) })), paid = findPaidRefunds(r);
    pays.forEach(p => { Object.defineProperty(p, '_pays', { value: pays, enumerable: false }); Object.defineProperty(p, 'usedBy', { value: payUsedBy(p, r), enumerable: false, writable: true }); });
    const bank = r.refunded_at ? [] : (info.bank || []);
    // card known but no auth code: the auth of the same payment (same last 4 digits) when exactly one fits
    const sameCard = r.card_no && !r.auth_code ? pays.filter(p => (p.how === 'card' || p.how === 'link') && p.how === (r.pay_channel || 'card') && p.auth && (p.last4 || last4Of(p.card)) === last4Of(r.card_no)) : [];
    const authHint = sameCard.length === 1 ? sameCard[0] : null;
    const k = r.contract || {}, cu = r.customer;
    const editable = can.edit && !['done', 'cancelled'].includes(r.stage);
    const suggestBalance = Number(k.balance) > 0 && !draft.deductions.some(d => /balance|outstanding/i.test(d.label) || /^(cy_|caryaati)/.test(d.auto || ''));
    const stageNote = {
      owes: `Deductions AED ${money(r.ded_total)} are more than AED ${money(bigLimit())}${r.owed > 0 ? ` — the customer owes AED ${money(r.owed)} after the deposit` : ''}. ${r.owe.next ? `Next: ${OWE_KIND[r.owe.next]}${r.owe.next === 'notice' ? '' : ` on ${dmy(r.owe.due)}`}.` : 'All balance messages were sent.'}`,
      due: `Due since ${dmy(r.due_date)} (${-r.days_to_due} day${r.days_to_due === -1 ? '' : 's'}). Check the payment and the deductions, then approve.`,
      waiting: `Due on ${dmy(r.due_date)} — in ${r.days_to_due} day${r.days_to_due === 1 ? '' : 's'}. You can prepare it now.`,
      held: 'The contract is still open in Caryaati. The deposit is held.',
      approved: `Approved${r.approved_at ? ` on ${dmy(approvedOn(r))}${r.approved_by ? ` by ${r.approved_by}` : ''}` : ''}${r.due_date ? ` · refund ${DUE_TXT(r.days_to_due)} (${dmy(r.due_date)})` : ''}. ${refundHow(r) === 'card' ? 'It will be in the next bank refund file.' : 'Pay it back, then mark it refunded.'}`,
      sent: `Sent to the bank${r.batch_no ? ` in file ${r.batch_no}` : ''}${r.requested_at ? ` on ${dmy(String(r.requested_at).slice(0, 10))}` : ''}. When the bank POS report shows the refund it is matched by itself.`,
      refunded: `Refunded on ${dmy(r.refunded_at)}. Tell the customer by email or WhatsApp.`,
      done: `Refunded on ${dmy(r.refunded_at)} and the customer was told${r.emailed_at ? ` by email (${new Date(r.emailed_at).toLocaleDateString('en-GB')})` : ''}${r.whatsapp_at ? `${r.emailed_at ? ' and' : ' by'} WhatsApp` : ''}.`,
      hold: r.status === 'no_refund' ? 'Nothing to refund.' : 'On hold.',
      gone: 'This contract is no longer in the Caryaati “To Refund” report: the deposit was refunded or used in Caryaati. Check, then close it here.',
      cancelled: 'Cancelled.'
    }[r.stage] || '';
    panelBody.innerHTML = PCRAed.mark(`
      <div class="dpr-top">
        <div class="dpr-money"><span>Deposit</span><strong>AED ${money(r.deposit_amount)}</strong><small>received AED ${money(r.deposit_received)}${Number(r.deposit_used) ? ` · used AED ${money(r.deposit_used)}` : ''}</small></div>
        <div class="dpr-money neg"><span>Deductions</span><strong id="rfDedTotal">AED ${neg(r.deductions_total)}</strong><small>${draft.deductions.length} item${draft.deductions.length === 1 ? '' : 's'}</small></div>
        <div class="dpr-money pos"><span>Refund</span><strong id="rfRefundTotal">AED ${money(r.refund_amount)}</strong><small>${r.pay_channel === 'link' ? 'via payment link' : r.pay_channel === 'cash' ? 'in cash' : r.pay_channel === 'bank' ? 'by bank transfer' : 'to the card'}</small></div>
      </div>
      <div class="dpr-stagebar"><span class="dpr-chip ${STAGE_TONE[r.stage]}">${STAGE_LABEL[r.stage]}</span><span>${esc(stageNote)}${r.refunded_at && can.edit ? ' <button type="button" class="sp-btn-link" data-rf="chgdate" title="Correct the day of the refund">Change date</button>' : ''}</span>
        <label class="dpr-typesel" title="Type of refund"><span>Type</span><select id="rfType" ${editable ? '' : 'disabled'}>${Object.entries(RTYPE).map(([k, l]) => `<option value="${k}" ${(r.refund_type || 'deposit') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
      ${r.refunded_at && dates.some(x => Number(x.refund_id) === Number(r.id)) ? `<div class="dpr-warn">Check the date before you tell the customer: ${(x => x.suggest !== x.now ? `<b>${dmy(x.now)}</b> is the original payment, the refund was probably made on <b>${dmy(x.suggest)}</b> (${esc(x.why || '')}).` : `the original payment date <b>${dmy(x.orig_now)}</b> should be <b>${dmy(x.orig_suggest)}</b>.`)(dates.find(x => Number(x.refund_id) === Number(r.id)))}${can.edit ? ' <button type="button" class="sp-btn" data-rf="chgdate">Check the date</button>' : ''}</div>` : ''}

      <section class="dpr-sec"><h4>1 · Deposit payment <small>what the bank form needs</small></h4>
        ${info.error ? `<div class="dpr-warn">The payment search is not available: ${esc(info.error)}${/cc_refund_payments|Could not find/i.test(info.error) ? ' — run migrations/SQL_018.sql in Supabase.' : ''}</div>` : ''}
        ${prsCard(r)}${originalCard(r, info, pays)}
        ${pays.length ? `<div class="dpr-found">${pays.map((p, i) => `<button type="button" class="dpr-pay ${isCurPay(p, r) ? 'on' : ''} ${p.usedBy ? 'used' : ''} ${weakPay(p) ? 'weak' : ''}" data-pay="${i}" ${editable ? '' : 'disabled'}>
            <span class="dpr-chip ${p.how === 'card' ? 'indigo' : p.how === 'link' ? 'violet' : 'slate'}">${HOW[p.how] || p.how}</span>
            <b>${PCRAed.amt(money(p.amount))}</b>${p.usedBy ? `<span class="dpr-chip rose" title="This payment was already used for the deposit refund of CN ${p.usedBy.contract_no}">${esc(usedLabel(p.usedBy))}</span>` : ''}${p.exact ? '<span class="dpr-chip green">Deposit</span>' : p.small ? '<span class="dpr-chip amber">Not the deposit</span>' : p.basis === 'earlier' ? '<span class="dpr-chip blue">Earlier rental</span>' : weakPay(p) ? '<span class="dpr-chip rose dpr-weakchip" title="No contract number, no customer name, not the same card — only the amount and the date are close">Not linked to this customer</span>' : ''}${p.exact && p.basis === 'earlier' && p.from_cn ? `<span class="dpr-chip blue">from CN ${esc(p.from_cn)}</span>` : ''}<span class="dpr-pay-when">${dmy(p.date)}</span>
            <span class="dpr-pay-ids">${[p.card ? esc(p.card) : '', p.auth ? `auth ${esc(p.auth)}` : p.auths_all ? `auth ${esc(p.auths_all)}` : '', p.arn ? `ARN ${esc(p.arn)}` : ''].filter(Boolean).map(t => `<i>${t}</i>`).join('')}</span>
            <small>${esc((p.sources || [p.src]).join(' + '))}${p.deposit ? ` · Fine Deposit AED ${money(p.deposit)}` : ''}${p.split ? ` · paid in several card transactions: ${esc(p.split)}` : ''}${p.name ? ` · ${esc(p.name)}` : ''}${p.auth_from ? ' · auth from the bank POS report' : ''}</small>
            <small class="${p.exact || (p.score >= 8 && !p.small) || /^The Received row of that payment/.test(payWhy(p, r)) ? '' : 'dpr-warn-t'}">${payWhy(p, r)}${p.ref && p.basis !== 'earlier' && ![p.arn, p.rrn, p.auth].includes(p.ref) ? ` · ${esc(String(p.ref).replace(/^CN\s*[\d/ ,]+·\s*/, '').slice(0, 70))}` : ''}</small></button>`).join('')}</div>
          <p class="dpr-help">${pays.every(weakPay) ? `<b class="dpr-weak-t">Nothing in the reports is linked to contract ${esc(r.contract_no)} or to this customer.</b> ${pays.length === 1 ? 'This payment was' : 'These payments were'} found only by the same amount around the opening date — it can be another customer’s payment. Use it only after checking (card slip / card ending with the customer).` : pays.length === 1 ? 'Click the payment to use it.' : `${pays.length} payments found${pays[0].exact ? ' — the deposit payment is first' : ''}. Click another one to use it instead: its card, auth code and ARN are filled in.`} Searched in every imported Caryaati, bank POS and payment-link report and in Received, whatever their date.</p>`
          : r.card_no || (r.pay_channel && r.pay_channel !== 'card') ? `<p class="dpr-help">${r.source_kind === 'prs' ? 'Taken from the PRS rental' : 'Entered by hand'}${r.source_note ? ` · ${esc(r.source_note)}` : ''}.</p>` : `<div class="dpr-warn"><b>No receiving entry found</b> for ${esc(titleCase(r.customer_name))} (contract ${esc(r.contract_no)}): nothing in Received, the Caryaati receipts or the bank POS / payment-link reports with this contract number, the customer’s name or a card used on this contract. Payments of other customers with the same amount are not shown.<br><b>Please import the reports of the day the customer paid</b> (Received → Import: Caryaati, bank POS and payment-link reports) — the payment is matched by itself. Searched: ${esc(searchDays(r))}. Or enter it below by hand.</div>`}
        <div class="dpr-grid">
          <label class="sp-field"><span>Paid by</span><select id="rfChannel" ${editable ? '' : 'disabled'}>${[['card', 'Card (POS)'], ['link', 'Payment link'], ['cash', 'Cash'], ['bank', 'Bank transfer']].map(([v, l]) => `<option value="${v}" ${(r.pay_channel || 'card') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <label class="sp-field"><span>Date of transaction</span><input id="rfTxnDate" type="date" value="${esc(r.txn_date ? String(r.txn_date).slice(0, 10) : '')}" ${editable ? '' : 'disabled'}></label>
          <div class="dpr-wide dpr-ch" data-ch="card" data-ch2="link" ${['card', 'link'].includes(r.pay_channel || 'card') ? '' : 'hidden'}><div class="dpr-grid">
          <label class="sp-field dpr-wide"><span>Card number <small>first 6 + last 4 digits</small></span><input id="rfCard" class="dpr-mono" maxlength="20" placeholder="441363XXXXXX1691" value="${esc(r.card_no)}" ${editable ? '' : 'disabled'}><small id="rfCardMsg" class="dpr-fieldmsg"></small></label>
          <label class="sp-field"><span>Auth code</span><input id="rfAuth" class="dpr-mono" maxlength="12" value="${esc(r.auth_code || authHint?.auth || '')}" ${editable ? '' : 'disabled'}>${!r.auth_code && authHint ? `<small class="dpr-fieldmsg bad">Found in ${esc(authHint.from)}${authHint.also ? ` + ${esc(authHint.also)}` : ''} — press Save to keep it</small>` : ''}</label>
          <label class="sp-field"><span>ARN <small>from the bank report of this payment</small></span><input id="rfArn" class="dpr-mono" readonly tabindex="-1" placeholder="—" value="${esc(arnOf(r, info, pays))}"></label>
          </div></div>
          ${['cash', 'link', 'bank'].map(c => `<div class="dpr-wide dpr-ch" data-ch="${c}" ${(r.pay_channel || 'card') === c ? '' : 'hidden'}><div class="dpr-grid">${fieldsHtml(PAY_FIELDS[c], (r.pay_channel === c && r.pay_details) || {}, 'data-pd', editable)}</div></div>`).join('')}
          <label class="sp-field"><span id="rfOrigLbl">${(r.pay_channel || 'card') === 'card' ? 'Original transaction amount' : 'Amount paid'}</span><input id="rfOrig" type="number" step="0.01" min="0" value="${r.original_amount != null ? esc(r.original_amount) : ''}" ${editable ? '' : 'disabled'}><small id="rfOrigMsg" class="dpr-fieldmsg ${r.original_amount != null && Number(r.original_amount) < depOf(r) - 0.005 ? 'bad' : ''}">${r.original_amount != null && Number(r.original_amount) < depOf(r) - 0.005 ? `Less than the deposit (${PCRAed.amt(money(depOf(r)))}) — is this the deposit payment?` : ''}</small></label>
        </div>
        ${paid.length ? `<div class="dpr-warn">Expenses already has an FD REFUND for this customer: ${paid.map(p => `${PCRAed.amt(money(p.amount))} on ${dmy(p.date)}`).join(', ')}. It may have been refunded already (e.g. in cash).</div>` : ''}
      </section>

      <section class="dpr-sec"><h4>2 · Deductions <small>outstanding charges taken from the deposit</small></h4>
        ${suggestBalance && editable ? `<div class="dpr-suggest">Caryaati shows an outstanding balance of <b>${PCRAed.amt(money(k.balance))}</b> on this contract${k.itemised === false ? ` (${esc(k.balance_from || 'Caryaati')}${k.balance_at ? ', ' + dmy(String(k.balance_at).slice(0, 10)) : ''})` : ` (rent AED ${money(k.rent)}, Salik AED ${money(k.salik)}, fines AED ${money(k.fine)})`}. <button type="button" class="sp-btn" data-rf="refill">Add as deductions</button></div>` : ''}
        <div id="rfDeds" class="dpr-deds"></div>
        ${editable ? `<div class="dpr-presets">${r.status === 'open' ? '<button type="button" class="dpr-preset dpr-refill" data-rf="refill" title="Replace these lines with what is found now on the Caryaati contract, Salik Trips and Traffic Fines">↻ Fill again from Caryaati</button>' : ''}${DEDUCTION_PRESETS.map(p => `<button type="button" class="dpr-preset" data-ded="${esc(p)}">+ ${esc(p)}</button>`).join('')}</div>` : ''}
      </section>

      <section class="dpr-sec"><h4>3 · Contact <small>for the confirmation email / WhatsApp</small></h4>
        ${cu ? `<div class="dpr-cu"><span class="dpr-chip ${cu.matched_by === 'linked' ? 'teal' : 'blue'}">Customers Base</span><b>${esc(cu.name)}</b><span>${[cu.email, cu.mobile ? '+' + cu.mobile : ''].filter(Boolean).map(esc).join(' · ')}</span><a class="sp-btn" href="../customers/#/customer/${cu.id}" target="_blank" rel="noopener">Open ↗</a></div>`
          : '<div class="dpr-help">Not found in the Customers Base (matched by mobile + first name, or full name).</div>'}
        <div class="dpr-grid">
          <label class="sp-field dpr-wide"><span>Email</span><input id="rfEmail" type="email" placeholder="${esc(cu?.email || k.email || 'customer@example.com')}" value="${esc(r.email)}" ${editable || r.stage === 'done' ? '' : 'disabled'}><small class="dpr-fieldmsg">${r.email ? 'Entered here' : r.c_email ? `Using ${esc(r.c_email)} (${cu?.email === r.c_email ? 'Customers Base' : 'Caryaati contract'})` : 'No email on file'}</small></label>
          <label class="sp-field"><span>WhatsApp / mobile</span><input id="rfMobile" type="tel" placeholder="${esc(r.c_mobile || '+971 50 123 4567')}" value="${esc(r.mobile)}"></label>
          ${cu ? '' : `<label class="sp-field"><span>Customers Base ID</span><input id="rfCuId" type="number" placeholder="optional" value="${esc(r.customer_id || '')}"></label>`}
        </div>
      </section>
      ${refundToHtml(r)}

      ${r.stage === 'owes' || (r.owe && r.owe.mails.length) ? `<section class="dpr-sec dpr-owe"><h4>Balance messages <small>deductions more than ${PCRAed.amt(money(bigLimit()))}</small></h4>
        <div class="dpr-owe-sum"><span>Charges <b>${PCRAed.amt(money(r.ded_total))}</b></span><span>Deposit <b>${PCRAed.amt(money(r.deposit_amount))}</b></span><span>${r.owed > 0 ? `Customer owes <b class="dpr-neg">${PCRAed.amt(money(r.owed))}</b>` : `Refund <b>${PCRAed.amt(money(Math.max(num(r.deposit_amount) - r.ded_total, 0)))}</b>`}</span></div>
        ${r.owe.mails.length ? `<ul class="dpr-owe-list">${r.owe.mails.slice().sort((a, b) => String(a.at).localeCompare(String(b.at))).map(m => `<li><span class="dpr-chip ${m.kind === 'followup' ? 'rose' : m.kind === 'reminder' ? 'amber' : 'blue'}">${esc(OWE_KIND[m.kind] || m.kind)}</span>${m.via === 'whatsapp' ? 'WhatsApp' : 'E-mail'}${m.to ? ` to ${esc(m.to)}` : ''} · ${esc(new Date(m.at).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }))} · ${esc(m.by || '')}</li>`).join('')}</ul>` : '<p class="dpr-help">Nothing sent yet. Start with the balance notice.</p>'}
        ${r.owe.next ? `<p class="dpr-help">Next: <b>${OWE_KIND[r.owe.next]}</b>${r.owe.next === 'notice' ? ' — now' : ` — ${r.owe.overdue ? 'due since' : 'on'} ${dmy(r.owe.due)}`}. Use “✉ Balance message” below; the e-mail opens in Outlook for you to check and send.</p>` : ''}
      </section>` : ''}
      ${['sent', 'refunded', 'done', 'approved'].includes(r.stage) || r.refunded_at || bank.length ? `<section class="dpr-sec"><h4>4 · ${(r.pay_channel || 'card') === 'card' ? 'Bank refund <small>from the bank POS report (Received → Import → Refunds)</small>' : `Refund paid <small>${HOW[r.pay_channel] || ''} deposit — record how it was paid back</small>`}</h4>
        ${r.refunded_at && r.refund_amount_bank != null && Number(r.refund_amount_bank) < Number(r.refund_amount) - 0.005 ? `<div class="dpr-warn">The bank refunded <b>${PCRAed.amt(money(r.refund_amount_bank))}</b>, <b>${PCRAed.amt(money(Number(r.refund_amount) - Number(r.refund_amount_bank)))}</b> less than the refund in this record (deposit AED ${money(r.deposit_amount)}${Number(r.deductions_total) ? ` − deductions AED ${money(r.deductions_total)}` : ''}). Add the deductions that explain it (section 2) and press Save before telling the customer — the email and WhatsApp list them.${editable ? ' <button type="button" class="sp-btn" data-rf="adddiff">+ Add the difference as a deduction</button>' : ''}</div>` : ''}
        ${r.refunded_at ? `<div class="dpr-okbox">Refunded <b>${PCRAed.amt(money(r.refund_amount_bank ?? r.refund_amount))}</b> on ${dmy(r.refunded_at)}${r.refund_details && r.refund_details.method ? ` · ${esc(HOW[r.refund_details.method] || r.refund_details.method)}${detailsText(r.refund_details, REFUND_FIELDS[r.refund_details.method], REFUND_OLD[r.refund_details.method]) ? ' · ' + esc(detailsText(r.refund_details, REFUND_FIELDS[r.refund_details.method], REFUND_OLD[r.refund_details.method])) : ''}` : ''}${r.refund_card ? ` · ${esc(r.refund_card)}` : ''}${r.refund_auth ? ` · auth ${esc(r.refund_auth)}` : ''}${r.refund_arn ? ` · ARN ${esc(r.refund_arn)}` : ''} <small>(${r.refund_source === 'bank_report' ? ((m => (m.src === 'Payment-link report' || /link/i.test(m.txn_type || '') ? 'payment-link report' : 'bank report'))((info.bank || []).find(x => (r.refund_line_id && Number(x.line_id) === Number(r.refund_line_id)) || (r.card_refund_id && String(x.id) === String(r.card_refund_id))) || {})) : 'entered by hand'})</small></div>` : ''}
        ${!r.refunded_at && bank.length ? `<div class="dpr-found">${bank.map(x => `<button type="button" class="dpr-pay" data-bankref="${esc(x.id || 'L' + x.line_id)}" ${x.used_by || !editable ? `disabled title="${x.used_by ? `Already used for CN ${x.used_by}` : ''}"` : ''}><span class="dpr-chip green">Bank refund</span><b>${PCRAed.amt(money(x.amount))}</b>${x.src ? `<small>${esc(x.src)}</small>` : ''}<span>${dmy(x.refund_date)} · ${esc(x.card_number || '****' + x.card_last4)} · auth ${esc(x.auth_code || '—')}</span><small>${x.original_date ? `refunds the payment of ${dmy(x.original_date)} · ` : ''}ARN ${esc(x.arn || '—')}${x.customer_name ? ` · ${esc(x.customer_name)}` : ''}${x.used_by ? ` · already used for CN ${x.used_by}` : ''}</small><small>${esc(x.why || '')}</small></button>`).join('')}</div><p class="dpr-help">${['sent', 'approved', 'refunded', 'done'].includes(r.stage) ? 'Click the bank refund line to mark this refund as done.' : 'The bank already shows a refund that fits this deposit (e.g. refunded directly in the bank portal). Click it to mark this refund as done.'}</p>` : ''}
        ${!r.refunded_at && !bank.length ? ((r.pay_channel || 'card') === 'card' ? '<p class="dpr-help">Not in the imported bank reports yet. After the bank refunds it, import that day’s bank POS report in Received → Import, or enter it below.</p>' : '<p class="dpr-help">Not a card payment, so it is not in the bank refund file. When the deposit is paid back, enter how below and mark it as refunded.</p>') : ''}
        ${!r.refunded_at && editable ? `<div class="dpr-grid dpr-manual">
          <label class="sp-field"><span>Refunded on</span><input id="rfRefDate" type="date" value="${today()}"></label>
          <label class="sp-field"><span>Refunded by</span><select id="rfRefHow">${[['card', 'Card (bank refund)'], ['cash', 'Cash'], ['bank', 'Bank transfer'], ['link', 'Payment-link refund']].map(([v, l]) => `<option value="${v}" ${(r.pay_channel || 'card') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
          <label class="sp-field" id="rfRefAmtF" ${(r.pay_channel || 'card') === 'card' ? 'hidden' : ''}><span>Amount refunded</span><input id="rfRefAmt" type="number" step="0.01" min="0" value="${esc(Number(r.refund_amount || 0).toFixed(2))}"></label>
          ${Object.keys(REFUND_FIELDS).map(c => `<div class="dpr-wide dpr-rch" data-rch="${c}" ${(r.pay_channel || 'card') === c ? '' : 'hidden'}><div class="dpr-grid">${fieldsHtml(REFUND_FIELDS[c], {}, 'data-rd', true)}</div></div>`).join('')}
          <div class="dpr-wide"><button type="button" class="sp-btn" data-rf="manualref">Mark refunded</button></div></div>` : ''}
      </section>` : ''}

      <section class="dpr-sec" data-key="rentals"><h4>Customer <small>every contract of this customer in Caryaati and PRS</small></h4><div id="rfRentals">${(window.PCR && PCR.Skel) ? PCR.Skel.lines([14, 14, 14, 14]) : '<span class="dpr-muted">Loading…</span>'}</div></section>
      <section class="dpr-sec"><h4>Notes</h4><textarea id="rfNotes" rows="2" maxlength="2000" placeholder="Anything the team should know" ${can.edit ? '' : 'disabled'}>${esc(r.notes)}</textarea></section>
      <section class="dpr-sec"><h4>History</h4><div id="rfHistory" class="dpr-history">${(window.PCR && PCR.Skel) ? PCR.Skel.lines([14, 14, 14]) : '<span class="dpr-muted">Loading…</span>'}</div></section>`);
    paintDeductions(r, editable);
    bindRefund(r, editable, pays, bank);
    bindRefundTo(r);
    makeTabs(r);
    const canNotify = ['refunded', 'done'].includes(r.stage) || r.refunded_at;
    const mobInput = panelBody.querySelector('#rfMobile'); if (mobInput && window.PCR?.Contact) window.PCR.Contact.attach(mobInput, { passive: true, name: r.customer_name });   // v118: marks a wrong number while typing
    panelFoot.innerHTML = PCRAed.mark(`
      ${can.edit && !['cancelled', 'done'].includes(r.stage) ? `<div class="dpr-more dd dd-left" data-dd><button type="button" class="sp-btn" data-rf="moremenu">More ▾</button><div class="dd-menu">
        ${r.status !== 'on_hold' ? '<button data-status="on_hold">Put on hold</button>' : '<button data-status="open">Take off hold</button>'}
        <button data-status="no_refund">Nothing to refund</button>
        ${['approved', 'requested'].includes(r.status) ? '<button data-status="open">Back to “due”</button>' : ''}
        ${can.delete ? '<hr><button data-status="cancelled" class="danger">Cancel this refund</button>' : ''}</div></div>` : ''}
      <span class="dpr-spacer"></span>
      ${can.edit && (r.stage === 'owes' || (r.owe && r.owe.mails.length)) && !r.refunded_at ? `<div class="dpr-more dd" data-dd><button type="button" class="sp-btn ${r.owe.overdue ? 'sp-btn-warn' : ''}" data-rf="owemenu">✉ Balance message${r.owe.next ? ` · ${OWE_KIND[r.owe.next]}` : ''} ▾</button><div class="dd-menu dd-up">
        ${['notice', 'reminder', 'followup'].map(k => `<button data-owe="${k}|email">${k === r.owe.next ? '● ' : ''}E-mail · ${OWE_KIND[k]}</button>`).join('')}<hr>
        ${['notice', 'reminder', 'followup'].map(k => `<button data-owe="${k}|whatsapp">${k === r.owe.next ? '● ' : ''}WhatsApp · ${OWE_KIND[k]}</button>`).join('')}</div></div>` : ''}
      ${canNotify ? `<button type="button" class="sp-btn" data-rf="whatsapp">WhatsApp</button><button type="button" class="sp-btn" data-rf="email">✉ Email customer</button>` : ''}
      ${editable ? '<button type="button" class="sp-btn" data-rf="save">Save</button>' : ''}
      ${editable && ['due', 'owes', 'waiting', 'held', 'gone'].includes(r.stage) ? '<button type="button" class="sp-btn sp-btn-primary" data-rf="approve">✓ Save &amp; approve</button>' : ''}
      ${editable && r.stage === 'approved' ? (refundHow(r) === 'card' ? '<button type="button" class="sp-btn sp-btn-primary" data-rf="bankfile1">⬇ Bank file</button>'
        : refundHow(r) === 'link' ? '<button type="button" class="sp-btn sp-btn-primary" data-rf="bankfile1">⬇ Link refund file</button><button type="button" class="sp-btn" data-rf="markref">✓ Mark refunded</button>'
        : `<button type="button" class="sp-btn sp-btn-primary" data-rf="markref">✓ Mark refunded · ${esc(HOW[refundHow(r)] || refundHow(r))}</button>`) : ''}`);
  }
  function paintDeductions(r, editable) {
    const box = panelBody.querySelector('#rfDeds');
    const total = draft.deductions.reduce((s, d) => s + num(d.amount), 0);
    const autoNote = r.ded_source === 'auto' && draft.deductions.some(d => d.auto) ? `<div class="dpr-suggest dpr-auto">Filled in automatically from ${[...new Set(draft.deductions.filter(d => d.auto).map(d => d.auto === 'cy_rest' && /Customers Base|contracts import/i.test(d.note || '') ? 'the Caryaati contracts import (Customers Base)' : /^(cy_|caryaati)/.test(d.auto) ? 'the Caryaati contract (Deposit Waiver)' : ({ salik: 'Salik Trips', fines: 'Traffic Fines' })[d.auto] || 'PRS'))].join(', ')}. Check them — change an amount, remove a line or add one before approving.</div>` : '';
    box.innerHTML = PCRAed.mark(autoNote + (draft.deductions.length ? draft.deductions.map((d, i) => `<div class="dpr-ded ${d.auto ? 'is-auto' : ''}">
        <input data-dl="${i}" value="${esc(d.label)}" placeholder="What for" ${editable ? '' : 'disabled'} title="${d.auto ? 'Found automatically' : ''}">
        <input data-dn="${i}" value="${esc(d.note || '')}" placeholder="Note (optional)" title="${esc(d.note || '')}" ${editable ? '' : 'disabled'}>
        <input data-da="${i}" type="number" step="0.01" min="0" class="dpr-mono" value="${d.amount === '' || d.amount == null ? '' : esc(typeof d.amount === 'number' ? d.amount.toFixed(2) : d.amount)}" placeholder="0.00" ${editable ? '' : 'disabled'}>
        ${editable ? `<button type="button" class="dpr-x" data-drm="${i}" title="Remove">×</button>` : ''}</div>`).join('')
      + `<div class="dpr-found" id="rfFound">${foundHint()}</div>`
      + `<div class="dpr-ded total"><span>Total deductions</span><b>${PCRAed.amt(money(total))}</b></div>`
      : `<p class="dpr-help">No deductions — the full deposit is refunded.${r.ded_source === '' ? ' Nothing owed was found on this contract (Caryaati balance, Salik trips, traffic fines).' : ''}</p>`));
    const refund = Math.max(num(r.deposit_amount) - total, 0);
    PCRAed.put(panelBody.querySelector('#rfDedTotal'), 'AED ' + neg(total));
    PCRAed.put(panelBody.querySelector('#rfRefundTotal'), 'AED ' + money(refund));
    if (total > num(r.deposit_amount)) box.insertAdjacentHTML('beforeend', PCRAed.mark(`<div class="dpr-warn">The deductions (AED ${money(total)}) are more than the deposit — the refund is 0 and ${PCRAed.amt(money(total - num(r.deposit_amount)))} is still to be collected from the customer.</div>`));
  }
  // lines PRS found whose amount a person changed: "Salik: found AED 20.50, now 15.00"
  function foundHint() {
    return draft.deductions.filter(d => d.full != null && d.full !== '' && Math.abs(num(d.amount) - num(d.full)) > 0.004)
      .map(d => `${esc(d.label || 'Line')}: found AED ${money(d.full)}, now ${money(num(d.amount))}`).join(' · ');
  }
  function readForm(r) {
    const v = id => panelBody.querySelector(id)?.value ?? null;
    const patch = {};
    const set = (k, val) => { if (val !== null && String(val) !== String(r[k] ?? '')) patch[k] = val; };
    set('pay_channel', v('#rfChannel'));
    set('txn_date', v('#rfTxnDate'));
    const card = v('#rfCard'); if (card !== null) set('card_no', card.toUpperCase().replace(/\s/g, ''));
    set('auth_code', v('#rfAuth'));
    const orig = v('#rfOrig'); if (orig !== null) set('original_amount', orig === '' ? '' : Number(orig));
    // v88: the details of a cash / link / bank-transfer deposit
    const ch = v('#rfChannel') || r.pay_channel || 'card';
    if (ch !== 'card') {
      const pd = {}; panelBody.querySelectorAll(`.dpr-ch[data-ch="${ch}"] [data-pd]`).forEach(i => { const t = i.value.trim(); if (t) pd[i.dataset.pd] = t; });
      if (JSON.stringify(pd) !== JSON.stringify(r.pay_channel === ch ? (r.pay_details || {}) : {})) patch.pay_details = pd;
    }
    set('email', v('#rfEmail')); set('mobile', v('#rfMobile')); set('notes', v('#rfNotes'));
    set('refund_type', v('#rfType'));
    const cuId = v('#rfCuId'); if (cuId !== null) set('customer_id', cuId);
    const deds = draft.deductions.filter(d => String(d.label || '').trim() || num(d.amount)).map(d => ({ label: String(d.label || 'Other').trim() || 'Other', amount: Math.round(num(d.amount) * 100) / 100, ...(d.note ? { note: String(d.note).trim() } : {}), ...(d.auto ? { auto: d.auto } : {}), ...(Array.isArray(d.ids) ? { ids: d.ids } : {}), ...(d.full != null && d.full !== '' ? { full: Number(d.full) } : {}) }));
    const canon = list => JSON.stringify((list || []).map(d => Object.keys(d).sort().reduce((o, k) => { o[k] = k === 'amount' ? Math.round(num(d[k]) * 100) / 100 : d[k]; return o; }, {})));
    if (canon(deds) !== canon(r.deductions)) patch.deductions = deds;
    if (Object.keys(patch).some(k => ['card_no', 'auth_code', 'txn_date', 'original_amount', 'pay_channel', 'pay_details'].includes(k))) {
      patch.source_kind = r.source_kind === 'auto' && !('card_no' in patch) ? 'auto' : 'manual';
      // a payment picked from the list keeps its link to the Received record / report line
      if (draft.pick) { patch.received_id = draft.pick.received_id || ''; patch.pay_line_id = draft.pick.pay_line_id || ''; patch.source_note = `Chosen from ${draft.pick.note}`; }
    }
    return patch;
  }
  function validate(patch, r, forBank = false) {
    const card = patch.card_no ?? r.card_no, channel = patch.pay_channel ?? r.pay_channel;
    const email = patch.email ?? r.email;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'The email address is not valid.';
    if (forBank && (channel || 'card') === 'card') {
      if (!cardOk(card)) return 'The card number must be the first 6 and last 4 digits, e.g. 441363XXXXXX1691.';
      if (!(patch.auth_code ?? r.auth_code)) return 'The auth code of the deposit payment is needed for the bank.';
      if (!(patch.txn_date ?? r.txn_date)) return 'The date of the deposit payment is needed for the bank.';
    }
    if (forBank && channel === 'bank' && !((patch.pay_details ?? r.pay_details ?? {}).transfer_ref)) return 'Enter the reference number of the bank transfer.';
    const orig = num(patch.original_amount ?? r.original_amount), deds = (patch.deductions ?? r.deductions ?? []).reduce((s, d) => s + num(d.amount), 0);
    const refund = Math.max(num(r.deposit_amount) - deds, 0);
    if (orig && refund > orig + 0.001) return `The refund (AED ${money(refund)}) can not be more than the original transaction (AED ${money(orig)}).`;
    return null;
  }
  function bindRefund(r, editable, pays, bankLines = []) {
    const cardMsg = () => {
      const input = panelBody.querySelector('#rfCard'), msg = panelBody.querySelector('#rfCardMsg');
      if (!input || !msg) return;
      const v = input.value.toUpperCase().replace(/\s/g, '');
      msg.textContent = !v ? 'Needed for card refunds' : cardOk(v) ? '✓ Bank format' : /^\*+\d{4}$|^X+\d{4}$/.test(v) ? 'Add the first 6 digits (from the bank POS report or the card slip)' : 'Format: 6 digits + XXXXXX + 4 digits';
      msg.classList.toggle('bad', Boolean(v) && !cardOk(v));
    };
    cardMsg();
    const showChannel = ch => {
      panelBody.querySelectorAll('.dpr-ch').forEach(x => { x.hidden = x.dataset.ch !== ch && x.dataset.ch2 !== ch; });   // a link payment also has its card + auth code
      const ol = panelBody.querySelector('#rfOrigLbl'); if (ol) ol.textContent = ch === 'card' ? 'Original transaction amount' : 'Amount paid';
    };
    panelBody.querySelector('#rfChannel')?.addEventListener('change', e => showChannel(e.target.value));
    panelBody.querySelector('#rfRefHow')?.addEventListener('change', e => { panelBody.querySelectorAll('.dpr-rch').forEach(x => { x.hidden = x.dataset.rch !== e.target.value; });
      const af = panelBody.querySelector('#rfRefAmtF'); if (af) af.hidden = e.target.value === 'card'; });
    panelBody.querySelector('#rfCard')?.addEventListener('input', event => {
      const input = event.target; let v = input.value.toUpperCase().replace(/[^0-9X*]/g, '');
      // 16 digits typed or pasted → masked to the bank format
      if (/^\d{15,19}$/.test(v)) v = `${v.slice(0, 6)}XXXXXX${v.slice(-4)}`;
      input.value = v; cardMsg();
    });
    panelBody.addEventListener('input', event => {
      const t = event.target;
      if (t.dataset.dl != null) draft.deductions[+t.dataset.dl].label = t.value;
      if (t.dataset.dn != null) draft.deductions[+t.dataset.dn].note = t.value;
      if (t.dataset.da != null) { draft.deductions[+t.dataset.da].amount = t.value; const total = draft.deductions.reduce((s, d) => s + num(d.amount), 0); PCRAed.put(panelBody.querySelector('#rfDedTotal'), 'AED ' + neg(total)); PCRAed.put(panelBody.querySelector('#rfRefundTotal'), 'AED ' + money(Math.max(num(r.deposit_amount) - total, 0))); const tot = panelBody.querySelector('.dpr-ded.total b'); if (tot) PCRAed.put(tot, `AED ${money(total)}`); const fh = panelBody.querySelector('#rfFound'); if (fh) fh.innerHTML = PCRAed.mark(foundHint()); }
    });
    panelBody.onclick = async event => {
      const pay = event.target.closest('[data-pay]');
      if (pay && editable) {
        const p = pays[+pay.dataset.pay];
        if (p.usedBy && !confirm(`This payment was already used for the deposit refund of CN ${p.usedBy.contract_no} (${usedLabel(p.usedBy)}). Use it for this refund too?`)) return;
        if (weakPay(p) && !(await confirmBox('Not linked to this customer — use it?',
          `This ${p.src === 'Received' ? 'Received row' : 'bank payment'} (AED ${money(p.amount)} on ${dmy(p.date)}${p.card ? `, card ${p.card}` : ''}${p.auth ? `, auth ${p.auth}` : ''}) has no contract number${p.name ? ` and is in the name “${p.name}”` : ' and no customer name'}. It was found only because ${p.basis === 'name' ? 'the name is similar' : 'the amount and the date are close to this rental'}. It can be another customer’s payment — use it only if you checked it (card slip or card ending with ${titleCase(r.customer_name)}).`, 'Use this payment'))) return;
        panelBody.querySelector('#rfChannel').value = p.how === 'bank' ? 'bank' : p.how;
        showChannel(panelBody.querySelector('#rfChannel').value);
        const pdSet = (k, val) => { const i = panelBody.querySelector(`.dpr-ch[data-ch="${p.how}"] [data-pd="${k}"]`); if (i && val && !i.value) i.value = val; };
        if (p.how === 'link') { pdSet('link_ref', p.ref || p.rrn || p.arn || ''); pdSet('payer', p.name || ''); }
        if (p.how === 'cash') pdSet('receipt_no', p.ref || '');
        if (p.how === 'bank') pdSet('transfer_ref', p.ref || '');
        panelBody.querySelector('#rfTxnDate').value = p.date || '';
        panelBody.querySelector('#rfCard').value = p.how === 'card' || p.how === 'link' ? cardForm(p.card) : '';
        panelBody.querySelector('#rfAuth').value = p.how === 'card' || p.how === 'link' ? (p.auth || '') : '';
        panelBody.querySelector('#rfOrig').value = p.amount;
        panelBody.querySelector('#rfArn').value = p.arn || '';
        const om = panelBody.querySelector('#rfOrigMsg');
        if (om) { const low = p.amount < depOf(r) - 0.005; om.className = 'dpr-fieldmsg' + (low ? ' bad' : ''); PCRAed.put(om, low ? `Less than the deposit (AED ${money(depOf(r))}) — is this the deposit payment?` : ''); }
        draft.pick = { received_id: p.received_id || null, pay_line_id: p.line_id || null, note: (p.sources || [p.src]).join(' + ') };
        panelBody.querySelectorAll('[data-pay]').forEach(b => b.classList.toggle('on', b === pay));
        cardMsg();
        pay.dispatchEvent(new CustomEvent('dpr-dirty', { bubbles: true }));
        return;
      }
      if (event.target.closest('[data-rf="refill"]')) {
        if (draft.deductions.length && !confirm('Replace the deductions with the lines found now on the Caryaati contract, Salik Trips and Traffic Fines? Changes you made to them are replaced.')) return;
        try {
          const saved = replaceRow(await app.call('cc_refund_refill', { p_id: r.id }));
          app.showToast(saved.deductions?.length ? 'Deductions filled again.' : 'Nothing owed was found on this contract.');
          renderRefund(saved); loadHistory(r.id); render();
        } catch (e) { app.showToast(e.message, true); }
        return;
      }
      const preset = event.target.closest('[data-ded]');
      if (preset) { draft.deductions.push({ label: preset.dataset.ded === 'Other' ? '' : preset.dataset.ded, amount: '' }); paintDeductions(r, editable); panelBody.querySelector(`[data-da="${draft.deductions.length - 1}"]`)?.focus(); return; }
      const rm = event.target.closest('[data-drm]');
      if (rm) { draft.deductions.splice(+rm.dataset.drm, 1); paintDeductions(r, editable); return; }
      if (event.target.closest('[data-rf="adddiff"]')) {
        draft.deductions.push({ label: '', amount: Math.round((Number(r.refund_amount) - Number(r.refund_amount_bank)) * 100) / 100, note: '' });
        paintDeductions(r, editable);
        const lab = panelBody.querySelector(`[data-dl="${draft.deductions.length - 1}"]`); if (lab) { lab.scrollIntoView({ block: 'center' }); lab.focus(); lab.placeholder = 'What was deducted (e.g. Salik, fines, damage)'; }
        return;
      }
      if (event.target.closest('[data-rf="addbalance"]')) { draft.deductions.push({ label: 'Outstanding balance (Caryaati)', amount: Number(r.contract.balance) }); paintDeductions(r, editable); event.target.closest('.dpr-suggest')?.remove(); return; }
      const bankref = event.target.closest('[data-bankref]');
      if (bankref) {
        const x = bankLines.find(c => String(c.id || 'L' + c.line_id) === bankref.dataset.bankref);
        if (!x) return;
        try {
          const saved = await save(r.id, { status: 'refunded', refunded_at: x.refund_date, refund_arn: x.arn || '', refund_auth: x.auth_code || '', refund_card: x.card_number || '', refund_amount_bank: Number(x.amount), refund_source: 'bank_report', card_refund_id: x.id || '', refund_line_id: x.line_id || '' }, 'refunded', `Refunded by the bank on ${dmy(x.refund_date)}`);
          app.showToast('Matched with the bank refund.'); renderRefund(saved); loadHistory(r.id); render();
        } catch (e) { app.showToast(e.message, true); }
        return;
      }
      if (event.target.closest('[data-rf="chgdate"]')) {   // v120: the day of the refund, with the suggestion when there is one
        const f = dates.find(x => Number(x.refund_id) === Number(r.id)) || { refund_id: r.id, line_id: r.refund_line_id, contract: r.prs_no || r.contract_no, name: r.customer_name, amount: r.refund_amount_bank ?? r.refund_amount, card: last4Of(r.refund_card || r.card_no || ''), auth: r.refund_auth, now: String(r.refunded_at).slice(0, 10), suggest: String(r.refunded_at).slice(0, 10), told: !!(r.emailed_at || r.whatsapp_at) };
        panel.close(); setTimeout(async () => { const n = await askDates([f]); if (n) await load('autofill'); open(r.id); }, 60); return;
      }
      if (event.target.closest('[data-rf="manualref"]')) { markRefundedManual(r); return; }
    };
  }
  // record a refund paid back by hand (cash, bank transfer, payment link — or a card refund not in a bank report yet)
  async function markRefundedManual(r) {
    const dateIn = panelBody.querySelector('#rfRefDate');
    if (!dateIn) { app.showToast('Open the refund to enter how it was paid back.', true); return; }
    const date = dateIn.value;
    if (!date) { app.showToast('Enter the refund date.', true); dateIn.focus(); return; }
    const how = panelBody.querySelector('#rfRefHow') ? panelBody.querySelector('#rfRefHow').value : 'card';
    const rd = { method: how }; panelBody.querySelectorAll(`.dpr-rch[data-rch="${how}"] [data-rd]`).forEach(i => { const t = i.value.trim(); if (t) rd[i.dataset.rd] = t; });
    const focusSec = sel => { const el = panelBody.querySelector(sel); if (el) { showTabOf(el); el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.focus(); } };
    if (how === 'link' && !rd.link_ref) { app.showToast('Enter the refund reference of the payment-link provider.', true); focusSec('.dpr-rch[data-rch="link"] [data-rd="link_ref"]'); return; }
    if (how === 'bank' && !rd.transfer_ref) { app.showToast('Enter the reference number of the bank transfer.', true); focusSec('.dpr-rch[data-rch="bank"] [data-rd="transfer_ref"]'); return; }
    const amtIn = panelBody.querySelector('#rfRefAmt');
    const amount = how === 'card' || !amtIn ? Number(r.refund_amount) : Number(amtIn.value);
    if (!(amount >= 0)) { app.showToast('Enter the amount refunded.', true); focusSec('#rfRefAmt'); return; }
    try {
      const saved = await save(r.id, { status: 'refunded', refunded_at: date, refund_auth: rd.refund_auth || '', refund_arn: rd.refund_arn || '', refund_card: how === 'card' ? r.card_no : '', refund_details: { ...keepAccount(r, how), ...rd },
        refund_amount_bank: Math.round(amount * 100) / 100, refund_source: 'manual' }, 'refunded', `Marked refunded on ${dmy(date)} · ${HOW[how] || how} · AED ${money(amount)}${rd.transfer_ref ? ' · ref ' + rd.transfer_ref : ''}${rd.link_ref ? ' · ref ' + rd.link_ref : ''}${rd.voucher_no ? ' · voucher ' + rd.voucher_no : ''}`);
      app.showToast('Marked as refunded — now tell the customer.'); renderRefund(saved); loadHistory(r.id); render();
    } catch (e) { app.showToast(e.message, true); }
  }
  async function loadHistory(id) {
    try {
      const events = await app.call('cc_refund_events', { p_id: id });
      const box = panelBody.querySelector('#rfHistory'); if (!box || currentId !== Number(id)) return;
      const label = k => ({ deductions: 'Deductions', card_no: 'Card', auth_code: 'Auth code', txn_date: 'Payment date', original_amount: 'Original amount', status: 'Status', email: 'Email', mobile: 'Mobile', notes: 'Notes', close_date: 'Close date', deposit_amount: 'Deposit', customer_name: 'Name', caryaati_status: 'Caryaati status', pay_channel: 'Paid by', batch_no: 'Bank file', refunded_at: 'Refunded on', emailed_at: 'Emailed', whatsapp_at: 'WhatsApp' })[k] || k.replace(/_/g, ' ');
      const val = v => Array.isArray(v) ? v.map(d => `${d.label} ${money(d.amount)}`).join(', ') || '—' : v == null || v === '' ? '—' : String(v).length > 40 ? String(v).slice(0, 40) + '…' : String(v);
      box.innerHTML = PCRAed.mark((events || []).map(e => `<div class="dpr-ev"><b>${esc(e.summary || e.kind)}</b><small>${new Date(e.at).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}${e.username ? ` · ${esc(e.username)}` : ''}</small>
        ${e.changes && Object.keys(e.changes).length ? `<div class="dpr-chg">${Object.entries(e.changes).filter(([key]) => !['source_note', 'source_kind', 'approved_at', 'approved_by', 'requested_at', 'requested_by', 'emailed_by', 'whatsapp_by', 'in_last_import'].includes(key)).slice(0, 8).map(([key, v]) => `<span>${esc(label(key))}: <s>${esc(val(v[0]))}</s> → ${esc(val(v[1]))}</span>`).join('')}</div>` : ''}</div>`).join('') || '<span class="dpr-muted">No history.</span>');
    } catch (e) { /* history is optional */ }
  }
  async function footAction(action) {
    const r = byId(currentId); if (!r) return;
    if (action === 'save' || action === 'approve') {
      const patch = readForm(r);
      const err = validate(patch, r, action === 'approve' && (patch.pay_channel ?? r.pay_channel ?? 'card') === 'card');
      if (err) { app.showToast(err, true); showTabFor(err); return; }
      if (action === 'approve') Object.assign(patch, { status: 'approved', approved_at: new Date().toISOString(), approved_by: app.userName() });
      try {
        const saved = await save(r.id, patch, action === 'approve' ? 'approved' : 'updated', action === 'approve' ? `Approved · refund AED ${money(Math.max(num(r.deposit_amount) - (patch.deductions || r.deductions || []).reduce((s, d) => s + num(d.amount), 0), 0))}` : null);
        app.showToast(action === 'approve' ? (refundHow(saved) === 'card' ? 'Approved — it will go into the next bank file.' : `Approved — pay it back by ${(HOW[refundHow(saved)] || '').toLowerCase()}, then press “Mark refunded”.`) : 'Saved.');
        renderRefund(saved); loadHistory(r.id); render();
      } catch (e) { app.showToast(e.message, true); }
    }
    if (action === 'email') emailCustomer(r);
    if (action === 'whatsapp') whatsappCustomer(r);
    if (action === 'bankfile1') openBankFile([r.id], refundHow(r) === 'link' ? 'link' : 'card');
    if (action === 'markref') markRefundedManual(r);
  }
  async function setStatus(status) {
    const r = byId(currentId); if (!r) return;
    const words = { on_hold: 'Put on hold', open: 'Back to due', no_refund: 'Nothing to refund', cancelled: 'Cancelled' };
    if (status === 'cancelled' && !(await confirmBox('Cancel this refund?', 'It is kept in the list under “On hold / no refund” with its history.', 'Cancel refund'))) return;
    try {
      const patch = { status };
      if (status === 'open') Object.assign(patch, { batch_no: '', requested_at: '', approved_at: '' });
      const saved = await save(r.id, patch, 'status', words[status]);
      renderRefund(saved); loadHistory(r.id); render();
    } catch (e) { app.showToast(e.message, true); }
  }

  // ---- refund files: the bank's own Excel (card / POS) and the payment-link provider's form (v93) ---------------
  // via 'card': PREFORMATTED EXCEL – Refund (bank, Merchant ID 12 digits) · via 'link': MAGNATI_LINK (provider, Merchant
  // ID 9 digits + optional Virtual MID). Same checks, same "sent" step; each file holds only its own kind of refund.
  const FILES = {
    card: { title: 'Bank refund file', sub: 'PREFORMATTED EXCEL – Refund · the bank’s own workbook, filled in', midLen: 12, midKey: 'merchant_id', template: '../assets/bank-refund-template.xlsx',
      name: (d, m, y) => `PREFORMATTED EXCEL- Refund ${d}-${m}-${y}.xlsx`, batch: (d, m, y) => `${d}-${m}-${y}`, to: 'the bank', button: '⬇ Download bank file', none: 'No approved card refund. Approve refunds first (stage “Due now”).' },
    link: { title: 'Payment-link refund file', sub: 'MAGNATI_LINK · the payment-link provider’s own form, filled in', midLen: 9, midKey: 'link_merchant_id', template: '../assets/link-refund-template.xlsx',
      name: (d, m, y) => `MAGNATI_LINK_${d}-${m}-${y}.xlsx`, batch: (d, m, y) => `LINK ${d}-${m}-${y}`, to: 'the payment-link provider', button: '⬇ Download link refund file', none: 'No approved payment-link refund. Approve refunds first (stage “Due now”).' }
  };
  let fileVia = 'card';
  function openBankFile(ids = null, via = 'card') {
    panelMode = 'bank'; currentId = null; fileVia = via;
    const F = FILES[via];
    const pool = approvedOrder(ids ? rows.filter(r => ids.includes(r.id)) : rows.filter(r => r.stage === 'approved'));   // v124: the file follows the order of the list
    const list = pool.filter(r => refundHow(r) === via);
    const other = pool.filter(r => refundHow(r) !== via);
    const s = settings();
    const check = r => {
      const problems = [];
      if (!cardOk(r.card_no)) problems.push('card number (first 6 + last 4)');
      if (!r.auth_code) problems.push('auth code');
      if (!r.txn_date) problems.push('transaction date');
      else if (diffDays(today(), String(r.txn_date).slice(0, 10)) > 365) problems.push(`transaction is more than a year old (the ${via === 'link' ? 'provider' : 'bank'} form allows one year)`);
      if (!r.original_amount) problems.push('original amount');
      else if (Number(r.refund_amount) > Number(r.original_amount) + 0.001) problems.push('refund is more than the original transaction');
      if (!(Number(r.refund_amount) > 0)) problems.push('refund amount is 0');
      const twin = rows.find(o => o.id !== r.id && o.card_no && o.card_no === r.card_no && o.auth_code === r.auth_code && String(o.txn_date) === String(r.txn_date) && ['approved', 'requested', 'refunded', 'notified'].includes(o.status));
      if (twin) problems.push(`same ${via === 'link' ? 'link' : 'card'} payment as CN ${twin.contract_no} — refunded twice?`);
      return problems;
    };
    panelTitle.textContent = F.title;
    panelSub.textContent = F.sub;
    const fileDate = today();
    const otherVia = via === 'card' ? 'link' : 'card';
    const otherN = other.filter(r => refundHow(r) === otherVia).length;
    panelBody.innerHTML = PCRAed.mark(`
      <div class="dpr-bankhead">
        <label class="sp-field"><span>Merchant ID (${F.midLen} digits)</span><input id="rfMid" class="dpr-mono" maxlength="${F.midLen}" value="${esc(s[F.midKey] || '')}"></label>
        ${via === 'link' ? `<label class="sp-field"><span>Virtual MID <small>if required · 9 digits</small></span><input id="rfVmid" class="dpr-mono" maxlength="9" value="${esc(s.link_vmid || '')}"></label>` : ''}
        <label class="sp-field"><span>File date</span><input id="rfFileDate" type="date" value="${fileDate}"></label>
      </div>
      <p class="dpr-help">Every refund below becomes one row of the <b>Sales_Refund_Request</b> sheet: Request Type <i>Refund</i>, Date of Transaction, Merchant ID, Card Number (first 6 + last 4), Auth Code, Original Transaction Amount and Claim Amount (the refund)${via === 'link' ? ', and the Virtual MID when entered' : ''}. All other sheets, the protection, the formats and the drop-down lists of the ${via === 'link' ? 'provider' : 'bank'} form stay exactly as they are.</p>
      <div class="dpr-banklist">${list.map(r => { const p = check(r); return `<label class="dpr-bankrow ${p.length ? 'bad' : ''}"><input type="checkbox" data-bf="${r.id}" ${p.length ? '' : 'checked'}>
          <span><b>CN ${r.contract_no} · ${esc(titleCase(r.customer_name))}</b><small>${dmy(r.txn_date)} · ${esc(r.card_no || '—')} · auth ${esc(r.auth_code || '—')} · original ${r.original_amount ? 'AED ' + money(r.original_amount) : '—'}</small>${p.length ? `<em>Missing: ${esc(p.join(', '))}</em>` : ''}</span>
          <strong>AED ${money(r.refund_amount)}</strong><button type="button" class="sp-btn" data-open="${r.id}">Edit</button></label>`; }).join('') || `<p class="dpr-help">${F.none}</p>`}</div>
      ${other.length ? `<div class="dpr-warn">${other.length} ${ids ? 'chosen' : 'approved'} refund${other.length === 1 ? ' is' : 's are'} not ${via === 'link' ? 'payment-link' : 'card'} refunds (${other.map(r => `CN ${r.contract_no} – ${HOW[refundHow(r)] || refundHow(r)}`).join(', ')}): they are not in this file.${otherN ? ` <button type="button" class="sp-btn" data-rf="${otherVia}file">Open the ${otherVia === 'link' ? 'payment-link' : 'bank'} refund file (${otherN})</button>` : ''}</div>` : ''}
      <div class="dpr-banktotal"><span id="rfBankCount"></span><b id="rfBankSum"></b></div>`);
    const paint = () => {
      const sel = [...panelBody.querySelectorAll('[data-bf]:checked')].map(i => byId(i.dataset.bf));
      panelBody.querySelector('#rfBankCount').textContent = `${sel.length} refund${sel.length === 1 ? '' : 's'} in the file`;
      PCRAed.put(panelBody.querySelector('#rfBankSum'), `AED ${money(sel.reduce((s, r) => s + Number(r.refund_amount), 0))}`);
      panelFoot.querySelector('[data-rf="downloadbank"]').disabled = !sel.length;
      const mb = panelFoot.querySelector('[data-rf="mailbank"]'); if (mb) mb.disabled = !sel.length;
    };
    panelFoot.innerHTML = PCRAed.mark(`<span class="dpr-spacer"></span><button type="button" class="sp-btn" data-close-panel>Close</button><button type="button" class="sp-btn" data-rf="downloadbank">${F.button}</button><button type="button" class="sp-btn sp-btn-primary" data-rf="mailbank" title="Makes the same file and opens an e-mail to ${F.to} with it attached">✉ E-mail to ${via === 'link' ? 'the provider' : 'the bank'}</button>`);
    panelBody.onclick = event => {
      const o = event.target.closest('[data-open]'); if (o) { event.preventDefault(); open(o.dataset.open); return; }
      const sw = event.target.closest('[data-rf="linkfile"], [data-rf="cardfile"]'); if (sw) { event.preventDefault(); openBankFile(ids, sw.dataset.rf === 'linkfile' ? 'link' : 'card'); }
    };
    panelBody.onchange = paint;
    paint();
    if (!panel.open) panel.showModal();
  }
  async function downloadBankFile(mail = false) {
    const via = fileVia, F = FILES[via];
    const sel = [...panelBody.querySelectorAll('[data-bf]:checked')].map(i => byId(i.dataset.bf));
    const mid = onlyDigits(panelBody.querySelector('#rfMid').value);
    const vmid = via === 'link' ? onlyDigits(panelBody.querySelector('#rfVmid')?.value || '') : '';
    const fileDate = panelBody.querySelector('#rfFileDate').value || today();
    if (mid.length !== F.midLen) { app.showToast(`The Merchant ID must be ${F.midLen} digits.`, true); return; }
    if (vmid && vmid.length !== 9) { app.showToast('The Virtual MID must be 9 digits (or leave it empty).', true); return; }
    const bad = sel.filter(r => !cardOk(r.card_no) || !r.auth_code || !r.txn_date);
    if (bad.length && !(await confirmBox(`${bad.length} row${bad.length === 1 ? ' is' : 's are'} incomplete`, `${via === 'link' ? 'The provider' : 'The bank'} may reject rows without card number, auth code or date. Make the file anyway?`, 'Make the file'))) return;
    try {
      const template = await fetch(new URL(F.template, import.meta.url)).then(res => { if (!res.ok) throw new Error(`The ${via === 'link' ? 'payment-link' : 'bank'} template file is missing (collection-center/assets).`); return res.arrayBuffer(); });
      const items = sel.map(r => ({ type: 'Refund', date: String(r.txn_date).slice(0, 10), merchantId: mid, card: r.card_no, auth: r.auth_code, original: Number(r.original_amount), claim: Number(r.refund_amount), vmid }));
      const blob = via === 'link' ? await fillLinkRefundWorkbook(template, items) : await fillBankRefundWorkbook(template, items);
      const [y, m, d] = fileDate.split('-');
      const name = F.name(d, m, y);
      if (mail) { if (!(await mailBankFile({ via, sel, blob, name, mid, vmid, fileDate }))) return; }
      else {
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      }
      if (mid !== settings()[F.midKey] || (via === 'link' && vmid !== (settings().link_vmid || ''))) app.saveRefundSettings?.({ ...settings(), [F.midKey]: mid, ...(via === 'link' ? { link_vmid: vmid } : {}) });
      if (await confirmBox(`Mark ${sel.length} refund${sel.length === 1 ? '' : 's'} as sent to ${F.to}?`, `“${name}” was ${mail ? 'attached to the e-mail' : 'downloaded'}. Mark them as sent once you have emailed the file to ${F.to}.`, 'Mark as sent')) {
        await bulk(sel.map(r => r.id), { status: 'requested', batch_no: F.batch(d, m, y), requested_at: new Date().toISOString(), requested_by: app.userName() }, 'requested', `Sent to ${F.to} in ${name}`);
        app.showToast(`${sel.length} refund${sel.length === 1 ? '' : 's'} marked as sent to ${F.to}.`);
        panel.close(); stage = 'sent'; render();
      }
    } catch (e) { app.showToast(`The ${via === 'link' ? 'payment-link refund' : 'bank'} file could not be made: ${e.message}`, true); }
  }

  // ---- v111: e-mail the refund file to the bank / provider (styled like the other PCR e-mails, file attached) ----------
  const MAIL_DEF = { card: { to: 'MerchantHD@network.global', cc: 'Premium Car Rentals (Accounts) <accounts@pcr.ae>; billing@pcr.ae; contact@pcr.ae' }, link: { to: '', cc: 'Premium Car Rentals (Accounts) <accounts@pcr.ae>; billing@pcr.ae; contact@pcr.ae' } };
  const mailLine = r => `${r.contract_no} ${String(r.customer_name || '').replace(/\s+/g, ' ').trim()}${RTYPE_MAIL[r.refund_type || 'deposit'] ? ` – ${RTYPE_MAIL[r.refund_type]}` : ''}`;
  function bankMailHtml(sel) {
    const s = settings();
    return window.RaDocs.letterHtml({ banner: 'Top Urgent Request!!', hello: 'Dear Team,', paras: ['Hope you all are doing well.', 'Please find the attached refund request:'],
      list: sel.map(mailLine), after: [`Total: ${sel.length} refund${sel.length === 1 ? '' : 's'} · AED ${money(sel.reduce((t, r) => t + Number(r.refund_amount), 0))}`],
      sign: { name: s.signature || 'Accounts Department', lines: [`Office: ${window.RaDocs.CO.phone}`, s.from_email ? `Email: ${s.from_email}` : '', `Website: ${window.RaDocs.CO.web}`] } });
  }
  function mailBankFile({ via, sel, blob, name, mid, vmid, fileDate }) {
    const s = settings(), def = MAIL_DEF[via], key = via === 'link' ? 'link_mail' : 'bank_mail';
    const subject = `Refund Request for MID # ${mid}${vmid ? ` / VMID # ${vmid}` : ''} (Dated: ${dMonY(fileDate)})`;
    return new Promise(resolve => {
      const box = document.createElement('dialog'); box.className = 'dpr-confirm dpr-mailbox';
      box.innerHTML = PCRAed.mark(`<form method="dialog"><h3>E-mail to ${via === 'link' ? 'the payment-link provider' : 'the bank'}</h3>
        <label class="sp-field"><span>To</span><input id="bmTo" value="${esc(s[key + '_to'] ?? def.to)}" placeholder="e-mail address"></label>
        <label class="sp-field"><span>CC <small>separate with ;</small></span><input id="bmCc" value="${esc(s[key + '_cc'] ?? def.cc)}"></label>
        <label class="sp-field"><span>Subject</span><input id="bmSub" value="${esc(subject)}"></label>
        <div class="dpr-mailprev"><b>High importance</b> · attachment <i>${esc(name)}</i><ul>${sel.map(r => `<li>${esc(mailLine(r))}</li>`).join('')}</ul></div>
        <div class="dpr-confirm-actions"><button type="button" class="sp-btn" value="no">Cancel</button><button type="button" class="sp-btn sp-btn-primary" value="go">✉ Open the e-mail</button></div></form>`);
      (panel?.closest('.cc-root') || document.body).appendChild(box);
      const done = v => { if (box.open) box.close(); box.remove(); resolve(v); };
      box.addEventListener('cancel', () => done(false));
      box.querySelector('[value="no"]').onclick = () => done(false);
      box.querySelector('[value="go"]').onclick = async () => {
        const to = box.querySelector('#bmTo').value.trim(), cc = box.querySelector('#bmCc').value.trim(), sub = box.querySelector('#bmSub').value.trim() || subject;
        if (!/@/.test(to)) { app.showToast('Enter the e-mail address to send to.', true); box.querySelector('#bmTo').focus(); return; }
        try {
          const img = (await logo()).replace(/\s+/g, '');
          const split = t => t.split(';').map(x => x.trim()).filter(Boolean);
          const eml = window.RaDocs.eml({ to: split(to).join(', '), cc: split(cc), subject: sub, html: bankMailHtml(sel), importance: 'high' },
            img ? [{ cid: 'pcrlogo', mime: 'image/png', name: 'pcr_logo.png', b64: img }] : [], [{ name, mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', bytes: new Uint8Array(await blob.arrayBuffer()) }]);
          const opened = await openMail(sub.replace(/[\\/:*?"<>|#]/g, ' ').replace(/\s+/g, ' ').trim(), eml);
          app.showToast(opened ? 'The e-mail is open in Outlook with the file attached — check it and press Send.' : 'The e-mail was downloaded (.eml) with the file attached — open it to send from Outlook.');
          if (s[key + '_to'] !== to || s[key + '_cc'] !== cc) app.saveRefundSettings?.({ ...settings(), [key + '_to']: to, [key + '_cc']: cc });
          done(true);
        } catch (e) { app.showToast(`The e-mail could not be prepared: ${e.message}`, true); }
      };
      box.showModal(); box.querySelector('#bmTo').focus();
    });
  }

  // ---- v111: after a new Caryaati report: the refunds still waiting here that are NOT in the new report ----------
  // (deposit refunded in Caryaati, moved to the customer's next rental, …) — the user decides for each one.
  const REVIEW = [['keep', 'Leave as it is'], ['refunded', 'Already refunded'], ['transferred', 'Deposit moved to a new contract'], ['active', 'Customer has an active rental — keep the deposit'], ['no_refund', 'Nothing to refund (used for charges)'], ['on_hold', 'Put on hold']];
  function openReview(list, fileName, fileCount, next = {}) {
    const guess = r => (next[r.id] && r.status !== 'requested' ? next[r.id] : null);   // v119: the customer's later rental
    list = list.slice().sort((a, b) => !!guess(b) - !!guess(a));
    panelMode = 'review'; currentId = null;
    panelTitle.textContent = 'Not in the new Caryaati report';
    panelSub.textContent = `${list.length} refund${list.length === 1 ? '' : 's'} still open here are not in “${fileName}”`;
    const waiting = rows.filter(r => ['open', 'approved', 'requested', 'on_hold'].includes(r.status)).length;
    panelBody.innerHTML = PCRAed.mark(`
      ${fileCount < waiting / 2 ? `<div class="dpr-warn"><b>The file has only ${fileCount} contract${fileCount === 1 ? '' : 's'}.</b> If it is not the full “To Refund” report, leave these as they are.</div>` : ''}
      <p class="dpr-help">For each one choose what happened. A deposit moved to a new contract keeps its entry under the new number, so the customer is not listed for the old one any more. Nothing changes until you press <b>Apply</b>; every change is kept in the refund’s history.</p>
      <div class="dpr-rvbulk"><span>Set all to</span><select id="rvAll"><option value="">—</option>${REVIEW.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></div>
      <div class="dpr-rvlist">${list.map(r => `<div class="dpr-rv" data-rv="${r.id}">
        <div class="dpr-rvh"><b>CN ${r.contract_no} · ${esc(titleCase(r.customer_name))}</b><span class="dpr-chip ${STAGE_TONE[r.stage]}">${STAGE_LABEL[r.stage] || r.stage}</span><strong>${PCRAed.amt(money(r.refund_amount))}</strong>
          <small>${HOW[refundHow(r)] || ''}${r.batch_no ? ` · file ${esc(r.batch_no)}` : ''}${r.close_date ? ` · closed ${dmy(r.close_date)}` : ''}</small></div>
        ${guess(r) ? `<div class="dpr-rvg">Later rental found: <b class="dpr-mono">CN ${guess(r).contract_no}</b> · ${esc(guess(r).vehicle || '')} · from ${dmy(String(guess(r).open_date || '').slice(0, 10))}${guess(r).status ? ` · ${esc(guess(r).status)}` : ''}</div>` : ''}
        <div class="dpr-rvrow"><select data-rva>${REVIEW.map(([k, l]) => `<option value="${k}" ${guess(r) && fileCount >= waiting / 2 && k === 'transferred' ? 'selected' : ''}>${l}</option>`).join('')}</select>
          <span class="dpr-rvx" data-x="refunded" hidden><select data-rvhow>${Object.entries(HOW).map(([k, l]) => `<option value="${k}" ${refundHow(r) === k ? 'selected' : ''}>${l}</option>`).join('')}</select><input type="date" data-rvdate value="${today()}"><input data-rvref placeholder="Reference (ARN / transfer / voucher)"></span>
          <span class="dpr-rvx" data-x="transferred" hidden><input data-rvnext inputmode="numeric" placeholder="New contract no." value="${guess(r) ? guess(r).contract_no : ''}"></span>
          <span class="dpr-rvx" data-x="any" hidden><input data-rvnote placeholder="Note (optional)"></span></div></div>`).join('')}</div>`);
    const paint = () => {
      panelBody.querySelectorAll('.dpr-rv').forEach(el => { const a = el.querySelector('[data-rva]').value; el.classList.toggle('on', a !== 'keep');
        el.querySelectorAll('.dpr-rvx').forEach(x => { x.hidden = !(x.dataset.x === a || (x.dataset.x === 'any' && a !== 'keep')); }); });
      const n = [...panelBody.querySelectorAll('[data-rva]')].filter(s => s.value !== 'keep').length;
      const b = panelFoot.querySelector('[data-rf="applyreview"]'); b.disabled = !n; b.textContent = n ? `Apply to ${n}` : 'Apply';
    };
    panelFoot.innerHTML = `<span class="dpr-spacer"></span><button type="button" class="sp-btn" data-close-panel>Later</button><button type="button" class="sp-btn sp-btn-primary" data-rf="applyreview" disabled>Apply</button>`;
    panelBody.onchange = e => { if (e.target.id === 'rvAll' && e.target.value) panelBody.querySelectorAll('[data-rva]').forEach(s => { s.value = e.target.value; }); paint(); };
    panelBody.onclick = null;
    paint();
    if (!panel.open) panel.showModal();
  }
  async function applyReview() {
    const items = [...panelBody.querySelectorAll('.dpr-rv')].map(el => ({ r: byId(el.dataset.rv), a: el.querySelector('[data-rva]').value, el })).filter(x => x.r && x.a !== 'keep');
    const btn = panelFoot.querySelector('[data-rf="applyreview"]'); btn.disabled = true;
    let done = 0, moved = 0; const errs = [];
    for (const { r, a, el } of items) {
      const note = el.querySelector('[data-rvnote]').value.trim(), why = 'not in the new Caryaati report';
      const notes = t => [r.notes, t].filter(Boolean).join('\n');
      try {
        if (a === 'refunded') {
          const how = el.querySelector('[data-rvhow]').value, date = el.querySelector('[data-rvdate]').value || today(), ref = el.querySelector('[data-rvref]').value.trim();
          const rd = { method: how, ...(ref ? (how === 'bank' ? { transfer_ref: ref } : how === 'link' ? { link_ref: ref } : how === 'cash' ? { voucher_no: ref } : { refund_arn: ref }) : {}), ...(note ? { note } : {}) };
          await save(r.id, { status: 'refunded', refunded_at: date, refund_arn: how === 'card' ? ref : r.refund_arn || '', refund_card: how === 'card' ? r.card_no : '', refund_details: { ...keepAccount(r, how), ...rd }, refund_amount_bank: Number(r.refund_amount), refund_source: 'manual' },
            'refunded', `Marked refunded on ${dmy(date)} · ${HOW[how] || how}${ref ? ' · ref ' + ref : ''} (${why})`);
        } else if (a === 'transferred') {
          const nx = onlyDigits(el.querySelector('[data-rvnext]').value);
          const t = `Deposit moved to a new contract${nx ? ' CNo ' + nx : ''}${note ? ' — ' + note : ''}`;
          if (nx) {   // v119: the entry itself goes to the new contract (or joins the one that is there)
            const mv = await app.call('cc_refund_move', { p_pairs: [{ from: r.contract_no, to: nx, why: [why, note].filter(Boolean).join(' — ') }] }); if (mv.errors.length) throw new Error(mv.errors[0]);
            moved += 1;
          } else await save(r.id, { status: 'no_refund', notes: notes(t) }, 'status', `${t} (${why})`);
        } else if (a === 'active') {
          const t = `Customer has an active rental — deposit kept${note ? ' — ' + note : ''}`;
          await save(r.id, { status: 'no_refund', notes: notes(t) }, 'status', `${t} (${why})`);
        } else {
          const t = a === 'no_refund' ? 'Nothing to refund' : 'Put on hold';
          await save(r.id, { status: a, ...(note ? { notes: notes(note) } : {}) }, 'status', `${t}${note ? ' — ' + note : ''} (${why})`);
        }
        done += 1; el.remove();
      } catch (e) { errs.push(`CN ${r.contract_no}: ${e.message}`); }
    }
    if (moved) await load('autofill'); else render();
    if (errs.length) { app.showToast(`${done} updated · ${errs.length} not: ${errs.join(' · ')}`, true); btn.disabled = false; return; }
    app.showToast(`${done} refund${done === 1 ? '' : 's'} updated.`);
    if (!panelBody.querySelector('.dpr-rv')) panel.close();
  }

  // ---- match the bank's refund lines ---------------------------------------------------------
  async function matchBank() {
    let pairs = [];
    try { pairs = (await app.call('cc_refund_bank_matches')).map(x => [replaceRow(x.refund), x.line, x.others]); }
    catch (e) { app.showToast(e.message, true); return; }
    panelMode = 'match'; currentId = null;
    panelTitle.textContent = 'Match bank refunds';
    panelSub.textContent = 'Refund lines of every imported bank POS report';
    panelBody.innerHTML = PCRAed.mark(`<p class="dpr-help">Every bank refund line imported so far (Received → Import → bank POS report → Refunds) is compared with every refund not yet marked refunded — also refunds still “due” that were refunded directly in the bank. The bank shows the <b>original payment date</b> on a refund line; it is matched with the deposit payment by card, amount, date and contract. A line is proposed only when it fits one refund.</p>
      ${pairs.length ? `<div class="dpr-banklist">${pairs.map(([r, x, others], i) => `<label class="dpr-bankrow"><input type="checkbox" data-mp="${i}" checked><span><b>CN ${r.contract_no} · ${esc(titleCase(r.customer_name))}</b> <span class="dpr-chip ${STAGE_TONE[r.stage]}">${STAGE_LABEL[r.stage]}</span><small>bank refund ${dmy(x.refund_date)}${x.original_date ? ` of the payment of ${dmy(x.original_date)}` : ''} · ${esc(x.card_number || '****' + x.card_last4)} · auth ${esc(x.auth_code || '—')} · ARN ${esc(x.arn || '—')}</small><small>${esc(x.why || '')}${others ? ` · ${others} weaker line${others === 1 ? '' : 's'} not used` : ''}</small></span><strong>AED ${money(x.amount)}</strong></label>`).join('')}</div>`
        : '<div class="dpr-okbox">Nothing new to match. Import the latest bank POS report in Received → Import first.</div>'}`);
    panelFoot.innerHTML = PCRAed.mark(`<span class="dpr-spacer"></span><button type="button" class="sp-btn" data-close-panel>Close</button>${pairs.length ? '<button type="button" class="sp-btn sp-btn-primary" data-rf="confirmmatch">Mark matched as refunded</button>' : ''}`);
    panelFoot._pairs = pairs;
    if (!panel.open) panel.showModal();
  }
  async function confirmMatch() {
    const pairs = panelFoot._pairs || [];
    const chosen = [...panelBody.querySelectorAll('[data-mp]:checked')].map(i => pairs[+i.dataset.mp]);
    let n = 0;
    for (const [r, x] of chosen) {
      try { await save(r.id, { status: 'refunded', refunded_at: x.refund_date, refund_arn: x.arn || '', refund_auth: x.auth_code || '', refund_card: x.card_number || '', refund_amount_bank: Number(x.amount), refund_source: 'bank_report', card_refund_id: x.id || '', refund_line_id: x.line_id || '' }, 'refunded', `Refunded by the bank on ${dmy(x.refund_date)}`); n += 1; }
      catch (e) { app.showToast(e.message, true); break; }
    }
    app.showToast(`${n} refund${n === 1 ? '' : 's'} marked as refunded — now tell the customers.`);
    panel.close(); stage = 'refunded'; render();
  }

  // ---- customer email (same layout as the Outlook email) -----------------------------------
  // ---- customer e-mails (v90) ------------------------------------------------------------------
  // One layout for every e-mail: grey page, white centred card (600px on desktop, full width on a phone), tables + inline
  // styles so Outlook (desktop / web / mobile) and Gmail show it the same way.
  //   refundMail(r)        "deposit refunded" — the wording follows how it was refunded (card / POS, payment link, cash, bank)
  //   oweMail(r, kind)     deductions more than the limit: balance notice, reminder, final follow-up
  const REFUND_NOTES = {
    card: 'Please note that this is not a bank transfer but a POS refund issued to the same card it was originally paid with, which typically takes 01 to 02 working days to reflect in your account. In case you don’t receive the funds within this timeframe, kindly let us know so we can provide you the ARN#, which you can email to your bank to trace the transaction.',
    link: 'This refund was made through our online payment-link provider, back to the same card you used to pay online. The time it takes to appear in your account depends on your bank. If you don’t see it after a few working days, kindly let us know and we will send you the refund reference to share with your bank.',
    cash: 'This refund was paid to you in cash at our office. Please keep the receipt voucher for your records. If anything in this email is not correct, simply reply to it.',
    bank: 'This refund was sent by bank transfer to the account you gave us. Depending on your bank, it can take a few working days to appear in your account. If it has not arrived, kindly let us know and we will send you the transfer confirmation.'
  };
  const OWE_TEXTS = {
    notice: 'Thank you for renting with Premium Car Rentals. After rental contract {contract} was closed, the charges below came to more than your security deposit of AED {deposit}. Your deposit was used towards these charges and a balance of AED {amount} is still due.',
    reminder: 'This is a friendly reminder that the balance of AED {amount} for rental contract {contract} is still unpaid. The details are below.',
    followup: 'We have not yet received the balance of AED {amount} for rental contract {contract}, despite our earlier reminders. Please settle it as soon as possible, or contact us if you have any questions about these charges.'
  };
  const OWE_PAY = 'How to pay: reply to this email and we will send you a secure payment link, or pay at our office.';
  const OWE_KIND = { notice: 'Balance notice', reminder: 'Reminder', followup: 'Final follow-up' };
  const refundMethod = r => (r.refund_details && r.refund_details.method) || (r.refund_source === 'bank_report' ? 'card' : (r.pay_channel || 'card'));
  const maskAcc = v => { const t = String(v || '').replace(/\s+/g, ''); return t.length > 4 ? `****${t.slice(-4)}` : t; };
  const custLabel = l => String(l || '').replace(/^less\s+/i, '').replace(/\s*\((Caryaati|Deposit Waiver|Customers Base)\)\s*/gi, ' ').trim();
  const fillText = (t, m) => String(t || '').replace(/\{(\w+)\}/g, (x, k) => (k in m ? m[k] : x));
  function mailHtml(o) {
    const s = settings();
    const F = "font-family:'Segoe UI',Calibri,Arial,Helvetica,sans-serif;";
    const ink = '#1F2A44', soft = '#5B6476', line = '#E3E7EF', red = '#D7141A', green = '#0F8A4B';
    const row = (k, v, style = '') => `<tr><td style="${F}padding:7px 0;font-size:13px;color:${soft};border-bottom:1px solid ${line};">${k}</td><td align="right" style="${F}padding:7px 0;font-size:13px;color:${ink};border-bottom:1px solid ${line};${style}">${v}</td></tr>`;
    const rowsHtml = o.rows.map(x => x.last
      ? `<tr><td style="${F}padding:7px 0;font-size:13px;color:${soft};">${x.k}</td><td align="right" style="${F}padding:7px 0;font-size:13px;color:${x.tone === 'red' ? red : green};font-weight:600;">${x.v}</td></tr>`
      : row(x.k, x.v, x.tone === 'red' ? `color:${red};${x.big ? 'font-size:14px;' : ''}` : x.mono ? 'font-family:Consolas,Menlo,monospace;' : '')).join('');
    // the first sentence of the note is highlighted (as in the card refund e-mail the team has been sending)
    const note = String(o.note || '').trim(), cut = note.search(/[.!?](\s|$)/);
    const noteHtml = !note ? '' : cut > 0
      ? `<b><u><span style="background:#FFF200;">${esc(note.slice(0, cut + 1))}</span></u></b>${esc(note.slice(cut + 1))}`
      : `<b><u><span style="background:#FFF200;">${esc(note)}</span></u></b>`;
    return `<!DOCTYPE html><html><head><meta http-equiv="Content-Type" content="text/html; charset=utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="x-apple-disable-message-reformatting">
<style>@media only screen and (max-width:620px){.pcr-card{width:100% !important;}.pcr-pad{padding-left:18px !important;padding-right:18px !important;}.pcr-amt{font-size:30px !important;}}</style></head>
<body style="margin:0;padding:0;background:#EEF1F6;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#EEF1F6;"><tr><td align="center" style="padding:28px 10px;">
<!--[if mso]><table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0"><tr><td><![endif]-->
<table role="presentation" class="pcr-card" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;width:100%;background:#FFFFFF;border-radius:14px;border:1px solid ${line};">
<tr><td class="pcr-pad" style="padding:28px 34px 6px 34px;"><img src="cid:pcrlogo" width="96" height="96" alt="Premium Car Rentals" style="display:block;width:96px;height:96px;border:0;border-radius:12px;"></td></tr>
<tr><td class="pcr-pad" style="${F}padding:18px 34px 0 34px;color:${ink};">
  <div style="font-size:14px;line-height:21px;">Dear ${esc(o.name || 'Customer')},<br>Hope you are doing well.</div>
  ${o.intro ? `<div style="font-size:14px;line-height:21px;margin-top:12px;">${esc(o.intro)}</div>` : ''}
  <div style="font-size:22px;line-height:28px;font-weight:600;margin-top:18px;">${esc(o.title)}</div>
  ${o.amount != null ? `<div class="pcr-amt" style="font-size:34px;line-height:42px;font-weight:600;color:${o.amountTone === 'red' ? red : ink};margin-top:6px;">${PCRAed.amt(esc(o.amount))}</div>` : ''}
  ${o.big ? `<div class="pcr-amt" style="font-size:34px;line-height:42px;font-weight:600;color:${ink};margin-top:6px;letter-spacing:.5px;">${esc(o.big)}</div>` : ''}
  ${o.sub ? `<div style="font-size:13px;color:${soft};margin-top:4px;">${o.sub}</div>` : ''}
  ${o.chip ? `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin-top:12px;"><tr><td style="${F}border:1px solid ${line};border-radius:6px;padding:4px 10px;font-size:12px;font-weight:700;color:${ink};">${esc(o.chip)}</td></tr></table>` : ''}
</td></tr>
<tr><td class="pcr-pad" style="padding:22px 34px 0 34px;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border:1px solid ${line};border-radius:12px;">
    <tr><td style="${F}background:#F5F7FB;border-radius:12px 12px 0 0;padding:13px 16px;font-size:14px;font-weight:600;color:${ink};border-bottom:1px solid ${line};">${esc(o.boxTitle)}</td></tr>
    <tr><td style="padding:6px 16px 10px 16px;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">${rowsHtml}</table></td></tr>
  </table>
</td></tr>
${o.button && o.button.url ? `<tr><td class="pcr-pad" align="center" style="padding:22px 34px 0 34px;">
  <!-- one plain link styled as a button (Outlook desktop / web / mobile, Gmail, Apple Mail) -->
  <table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center"><tr><td align="center" bgcolor="#D7141A" style="background:#D7141A;border-radius:9px;mso-padding-alt:13px 34px;">
    <a href="${esc(o.button.url)}" target="_blank" style="${F}display:inline-block;padding:13px 34px;font-size:15px;font-weight:700;line-height:20px;color:#ffffff;text-decoration:none;border-radius:9px;">${esc(o.button.label)}</a></td></tr></table>
  ${o.button.note ? `<div style="${F}font-size:11px;color:${soft};margin-top:8px;">🔒 ${esc(o.button.note)}</div>` : ''}</td></tr>` : ''}
${(o.paras || []).filter(Boolean).map(t => `<tr><td class="pcr-pad" style="${F}padding:16px 34px 0 34px;font-size:13.5px;line-height:20px;color:${ink};">${esc(t).replace(/\*([^*\n]+)\*/g, '<b>$1</b>')}</td></tr>`).join('')}
${note ? `<tr><td class="pcr-pad" style="${F}padding:20px 34px 0 34px;font-size:13px;line-height:20px;color:${ink};"><b>Note:</b> ${noteHtml}</td></tr>` : ''}
${o.ask ? `<tr><td class="pcr-pad" style="padding:16px 34px 0 34px;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td style="${F}background:#F5F7FB;border-radius:10px;padding:12px 14px;font-size:13px;line-height:19px;color:${ink};">
    ${esc(o.ask)}${s.from_email ? ` You can also write to <a href="mailto:${esc(s.from_email)}" style="color:#1F5FBF;font-weight:600;">${esc(s.from_email)}</a>.` : ''}
  </td></tr></table>
</td></tr>` : ''}
<tr><td class="pcr-pad" style="${F}padding:20px 34px 28px 34px;font-size:13px;line-height:19px;color:${ink};">
  Thanks &amp; Regards,<br><b>${esc(s.signature || 'Accounts Department')}</b><br><span style="color:${soft};">${esc(s.from_name || '')}</span>
</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table>
</body></html>`;
  }
  function refundFacts(r) {
    const s = settings(), method = refundMethod(r), rd = r.refund_details || {}, pd = r.pay_details || {};
    const card = r.refund_card || (r.card_no ? r.card_no.replace(/X{6}/, 'XXX') : '');
    const auth = r.auth_code || r.refund_auth || '';
    const amount = money(r.refund_amount_bank ?? r.refund_amount);
    const deds = (r.deductions || []).filter(d => num(d.amount));
    const dedTotal = deds.reduce((s2, d) => s2 + num(d.amount), 0);
    const iso = String(r.refunded_at || today()).slice(0, 10), refundedOn = dMonY(iso).replace(/-/g, ' ');
    const brand = /^4/.test(card) ? 'VISA' : /^(5[1-5]|2[2-7])/.test(card) ? 'Mastercard' : /^3[47]/.test(card) ? 'AMEX' : 'Card';
    const note = (s[`note_${method}`] || '').trim() || REFUND_NOTES[method] || REFUND_NOTES.card;
    return { s, method, rd, pd, card, auth, amount, deds, dedTotal, iso, refundedOn, brand, last4: last4Of(card), note };
  }
  function emailParts(r) {
    const f = refundFacts(r), { method, rd, pd, card, auth, amount, deds, dedTotal, refundedOn } = f;
    const name = String(r.customer_name || '').toUpperCase();
    const rows = [{ k: 'Rental contract no.', v: esc(r.contract_no) }];
    if (r.vehicle) rows.push({ k: 'Vehicle', v: esc(r.vehicle) });
    let sub, chip = '';
    if (method === 'card') {
      sub = `Reversed on <b>${esc(refundedOn)}</b> to your card`; chip = `${f.brand}  ****${f.last4}`;
      rows.push({ k: 'Original transaction date', v: esc(dmy(String(r.txn_date || '').slice(0, 10)) || '—') }, { k: 'Card no.', v: esc(card || '—'), mono: true },
        { k: 'Type', v: 'REFUNDS' }, { k: 'Auth code', v: esc(auth || '—'), mono: true });
    } else if (method === 'link') {
      sub = `Refunded on <b>${esc(refundedOn)}</b> through the payment link, to the card you paid with online`;
      rows.push({ k: 'Paid by', v: 'Online payment link' });
      if (r.txn_date) rows.push({ k: 'Original payment date', v: esc(dmy(String(r.txn_date).slice(0, 10))) });
      if (pd.link_ref) rows.push({ k: 'Payment reference', v: esc(pd.link_ref), mono: true });
      if (rd.link_ref) rows.push({ k: 'Refund reference', v: esc(rd.link_ref), mono: true });
    } else if (method === 'cash') {
      sub = `Paid to you in cash on <b>${esc(refundedOn)}</b>`;
      rows.push({ k: 'Refunded by', v: 'Cash' });
      if (rd.handed_to) rows.push({ k: 'Handed to', v: esc(rd.handed_to) });
      if (rd.voucher_no) rows.push({ k: 'Voucher / receipt no.', v: esc(rd.voucher_no), mono: true });
    } else {
      sub = `Sent by bank transfer on <b>${esc(refundedOn)}</b>`; chip = rd.iban ? `Account ${maskAcc(rd.iban)}` : '';
      rows.push({ k: 'Refunded by', v: 'Bank transfer' });
      if (rd.beneficiary) rows.push({ k: 'Beneficiary', v: esc(rd.beneficiary) });
      if (rd.bank_name) rows.push({ k: 'Bank', v: esc(rd.bank_name) });
      if (rd.iban) rows.push({ k: 'Account / IBAN', v: esc(maskAcc(rd.iban)), mono: true });
      if (rd.transfer_ref) rows.push({ k: 'Transfer reference', v: esc(rd.transfer_ref), mono: true });
    }
    rows.push({ k: 'Deposit', v: `AED ${esc(money(r.deposit_amount))}` });
    deds.forEach(d => rows.push({ k: `Less: ${esc(custLabel(d.label))}`, v: `AED ${esc(money(d.amount))}`, tone: 'red' }));
    if (deds.length) rows.push({ k: '<b>Total deductions</b>', v: `<b>${PCRAed.amt(esc(money(dedTotal)))}</b>`, tone: 'red' });
    rows.push({ k: '<b>Refund amount</b>', v: `<b>${PCRAed.amt(esc(amount))}</b>`, tone: 'red', big: true });
    rows.push({ k: 'Transaction status', v: 'Refunded', last: true });
    const html = mailHtml({ name: titleCase(r.customer_name), title: 'Deposit Refunded Successfully', amount, sub, chip, boxTitle: 'Premium Car Rentals · Deposit refund',
      rows, note: f.note, ask: method === 'cash' ? '' : 'Please confirm once you have received the funds — simply reply to this email.' });
    return { subject: `Deposit Refund******Cno${r.contract_no} ${name}`, html, card, auth, amount, deds, method };
  }
  // ---- deductions more than the limit: what the customer owes ----
  function oweFacts(r) {
    const s = settings(), deds = (r.deductions || []).filter(d => num(d.amount));
    const dedTotal = deds.reduce((t, d) => t + num(d.amount), 0), deposit = num(r.deposit_amount);
    const owed = Math.round(Math.max(dedTotal - deposit, 0) * 100) / 100, refund = Math.round(Math.max(deposit - dedTotal, 0) * 100) / 100;
    return { s, deds, dedTotal, deposit, owed, refund, map: { contract: r.contract_no, amount: money(owed), deposit: money(deposit), deductions: money(dedTotal), refund: money(refund), vehicle: r.vehicle || '' } };
  }
  function oweMail(r, kind) {
    const f = oweFacts(r), { s, deds, dedTotal, deposit, owed, refund } = f;
    const name = String(r.customer_name || '').toUpperCase();
    const intro = owed > 0 ? fillText((s[`owe_${kind}_text`] || '').trim() || OWE_TEXTS[kind], f.map)
      : `After rental contract ${r.contract_no} was closed, the charges below were deducted from your security deposit of AED ${money(deposit)}. The remaining AED ${money(refund)} will be refunded to you.`;
    const rows = [{ k: 'Rental contract no.', v: esc(r.contract_no) }];
    if (r.vehicle) rows.push({ k: 'Vehicle', v: esc(r.vehicle) });
    if (r.open_date || r.close_date) rows.push({ k: 'Rental period', v: `${esc(dmy(r.open_date) || '—')} – ${esc(dmy(r.close_date) || '—')}` });
    deds.forEach(d => rows.push({ k: esc(custLabel(d.label)), v: `AED ${esc(money(d.amount))}` }));
    rows.push({ k: '<b>Total charges</b>', v: `<b>${PCRAed.amt(esc(money(dedTotal)))}</b>` });
    rows.push({ k: 'Less: security deposit', v: `AED ${esc(money(Math.min(deposit, dedTotal)))}` });
    rows.push(owed > 0 ? { k: '<b>Balance due</b>', v: `<b>${PCRAed.amt(esc(money(owed)))}</b>`, tone: 'red', big: true } : { k: '<b>Refund to you</b>', v: `<b>${PCRAed.amt(esc(money(refund)))}</b>`, big: true });
    rows.push(owed > 0 ? { k: 'Payment status', v: 'Unpaid', last: true, tone: 'red' } : { k: 'Status', v: 'Refund pending', last: true });
    const title = owed <= 0 ? 'Deductions from your security deposit' : kind === 'notice' ? 'Outstanding balance on your rental' : kind === 'reminder' ? 'Payment reminder' : 'Final reminder';
    const pre = owed <= 0 ? 'Security deposit' : kind === 'notice' ? 'Outstanding balance' : kind === 'reminder' ? 'Reminder: outstanding balance' : 'Final reminder: outstanding balance';
    const html = mailHtml({ name: titleCase(r.customer_name), intro, title, amount: money(owed > 0 ? owed : dedTotal), amountTone: owed > 0 ? 'red' : '',
      sub: owed > 0 ? `Balance after your security deposit of AED ${esc(money(deposit))}` : `Deducted from your security deposit of AED ${esc(money(deposit))}`,
      boxTitle: 'Premium Car Rentals · Rental charges', rows,
      note: owed > 0 ? ((s.owe_pay_text || '').trim() || OWE_PAY) : '',
      ask: owed > 0 ? 'If you have already paid, please reply with the payment details so we can update our records.' : 'If you have any questions about these charges, simply reply to this email.' });
    return { subject: `${pre}******Cno${r.contract_no} ${name}`, html, owed, refund, dedTotal, deds, deposit };
  }
  function oweWhatsapp(r, kind) {
    const f = oweFacts(r), first = titleCase(String(r.customer_name || '').split(' ')[0]);
    const intro = f.owed > 0 ? fillText((f.s[`owe_${kind}_text`] || '').trim() || OWE_TEXTS[kind], f.map).replace(/AED ([\d,.]+)/, '*AED $1*')
      : `After rental contract *${r.contract_no}* was closed, the charges below were deducted from your security deposit of AED ${money(f.deposit)}. The remaining *AED ${money(f.refund)}* will be refunded to you.`;
    return [`Dear ${first || 'Customer'},`, '', intro, '', ...f.deds.map(d => `• ${custLabel(d.label)}: AED ${money(d.amount)}`), `Total charges: AED ${money(f.dedTotal)}`,
      `Less security deposit: AED ${money(Math.min(f.deposit, f.dedTotal))}`, f.owed > 0 ? `*Balance due: AED ${money(f.owed)}*` : `*Refund to you: AED ${money(f.refund)}*`,
      ...(f.owed > 0 ? ['', (f.s.owe_pay_text || '').trim() || OWE_PAY] : []), '', `${f.s.signature} – ${f.s.from_name}`].join('\n');
  }
  const b64 = text => { const bytes = typeof text === 'string' ? new TextEncoder().encode(text) : new Uint8Array(text); let bin = ''; for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]); return btoa(bin).replace(/.{76}/g, '$&\r\n'); };
  const mimeWord = text => /^[\x20-\x7e]*$/.test(text) ? text : `=?UTF-8?B?${b64(text).replace(/\r\n/g, '')}?=`;
  let logoB64 = null;
  async function logo() {
    if (logoB64 !== null) return logoB64;
    try { const res = await fetch(new URL('../../assets/brand/pcr/pcr_logo.png', import.meta.url)); logoB64 = res.ok ? b64(await res.arrayBuffer()) : ''; } catch (e) { logoB64 = ''; }
    return logoB64;
  }
  // .eml: the HTML plus the PCR logo as an inline picture (cid:pcrlogo), so Outlook shows it without "download pictures"
  async function buildEml(r, to, parts = null) {
    const s = settings();
    const { subject, html } = parts || emailParts(r);
    const img = await logo();
    const boundary = `pcr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    // no From header: Outlook opens the draft in the signed-in user's own account (each team member sends as themselves)
    const head = ['X-Unsent: 1', `To: ${window.PCR ? window.PCR.U.emailTo(to) : to}`, s.cc ? `Cc: ${s.cc}` : null, `Subject: ${mimeWord(subject)}`, 'MIME-Version: 1.0'].filter(Boolean);
    if (!img) return [...head, 'Content-Type: text/html; charset="utf-8"', 'Content-Transfer-Encoding: base64', '', b64(html)].join('\r\n');
    return [...head, `Content-Type: multipart/related; boundary="${boundary}"; type="text/html"`, '',
      `--${boundary}`, 'Content-Type: text/html; charset="utf-8"', 'Content-Transfer-Encoding: base64', '', b64(html),
      `--${boundary}`, 'Content-Type: image/png; name="pcr_logo.png"', 'Content-Transfer-Encoding: base64', 'Content-ID: <pcrlogo>', 'Content-Disposition: inline; filename="pcr_logo.png"', '', img,
      `--${boundary}--`, ''].join('\r\n');
  }
  async function helperPing() {
    try { const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 1200); const res = await fetch('http://127.0.0.1:8765/ping', { signal: ctl.signal }); clearTimeout(t); helperOnline = res.ok; }
    catch (e) { helperOnline = false; }
    return helperOnline;
  }
  // before telling the customer: unsaved deductions are saved, and the deductions must explain the bank amount
  async function readyToNotify(r) {
    const patch = readForm(r);
    if (patch.deductions) { try { r = await save(r.id, { deductions: patch.deductions }, 'updated', 'Deductions updated before telling the customer'); renderRefund(r); loadHistory(r.id); } catch (e) { app.showToast(e.message, true); return null; } }
    if (r.refund_amount_bank != null && Math.abs(Number(r.refund_amount_bank) - Number(r.refund_amount)) > 0.005
        && !(await confirmBox('The amounts do not agree', `The bank refunded AED ${money(r.refund_amount_bank)} but deposit AED ${money(r.deposit_amount)} − deductions AED ${money(r.deductions_total)} = AED ${money(r.refund_amount)}. Add the missing deduction first (section 2), or continue anyway.`, 'Continue anyway'))) return null;
    return r;
  }
  async function emailCustomer(r) {
    r = await readyToNotify(r); if (!r) return;
    const to = (panelBody.querySelector('#rfEmail')?.value || '').trim() || r.c_email;
    if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) { app.showToast('Enter the customer’s email address first.', true); reveal('#rfEmail'); return; }
    if (to !== r.c_email && can.edit) { try { await save(r.id, { email: to }); } catch (e) { /* keep going */ } }
    const eml = await buildEml(byId(r.id) || r, to);
    const name = `Deposit Refund Cno${r.contract_no} ${r.customer_name}`.slice(0, 80);
    let opened = false;
    try {
      const res = await fetch(`http://127.0.0.1:8765/open?name=${encodeURIComponent(name)}`, { method: 'POST', body: new Blob([eml], { type: 'message/rfc822' }) });
      opened = res.ok;
    } catch (e) { opened = false; }
    if (!opened) {
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([eml], { type: 'message/rfc822' })); a.download = `${name}.eml`; document.body.appendChild(a); a.click(); a.remove();
      app.showToast('The email was downloaded (.eml) — open it to send from Outlook. Install the Outlook helper (Email & settings) to open it in Outlook directly.');
    } else app.showToast('The email is open in Outlook — check it and press Send.');
    try {
      const fresh = byId(r.id) || r;
      const saved = await save(r.id, { emailed_at: new Date().toISOString(), emailed_by: app.userName(), ...(fresh.status === 'refunded' ? { status: 'notified' } : {}) }, 'emailed', `Refund email ${opened ? 'opened in Outlook' : 'downloaded'} for ${to}`);
      if (currentId === r.id) { renderRefund(saved); loadHistory(r.id); }
      render();
    } catch (e) { app.showToast(e.message, true); }
  }
  function whatsappText(r) {
    const { card, auth, amount, deds, method } = emailParts(r), f = refundFacts(r), rd = f.rd, pd = f.pd;
    const first = titleCase(String(r.customer_name || '').split(' ')[0]);
    const on = dMonY(String(r.refunded_at || today()).slice(0, 10));
    const how = {
      card: [`Your deposit for rental contract *${r.contract_no}* has been refunded to your card on *${on}*.`, '', `• Amount: *AED ${amount}*`, `• Card: ${card || '—'}`,
        `• Original payment: ${ddmm(String(r.txn_date || '').slice(0, 10)) || '—'}`, `• Auth code: ${auth || '—'}`],
      link: [`Your deposit for rental contract *${r.contract_no}* has been refunded through the payment link on *${on}*, to the card you paid with online.`, '', `• Amount: *AED ${amount}*`,
        ...(pd.link_ref ? [`• Payment reference: ${pd.link_ref}`] : []), ...(rd.link_ref ? [`• Refund reference: ${rd.link_ref}`] : [])],
      cash: [`Your deposit for rental contract *${r.contract_no}* was refunded to you in cash on *${on}*.`, '', `• Amount: *AED ${amount}*`,
        ...(rd.handed_to ? [`• Handed to: ${rd.handed_to}`] : []), ...(rd.voucher_no ? [`• Voucher / receipt: ${rd.voucher_no}`] : [])],
      bank: [`Your deposit for rental contract *${r.contract_no}* was sent to you by bank transfer on *${on}*.`, '', `• Amount: *AED ${amount}*`,
        ...(rd.beneficiary ? [`• Beneficiary: ${rd.beneficiary}`] : []), ...(rd.iban ? [`• Account: ${maskAcc(rd.iban)}`] : []), ...(rd.transfer_ref ? [`• Transfer reference: ${rd.transfer_ref}`] : [])]
    }[method] || [];
    return [`Dear ${first || 'Customer'},`, '', ...how,
      ...(deds.length ? ['', '*Deductions:*', ...deds.map(d => `• ${custLabel(d.label)}: AED ${money(d.amount)}`), `Total: AED ${money(deds.reduce((s, d) => s + num(d.amount), 0))}`] : []),
      '', f.note, ...(method === 'cash' ? [] : ['', 'Please confirm once you have received the funds.']), '', `${settings().signature} – ${settings().from_name}`].join('\n');
  }
  // ---- balance messages for deductions more than the limit (notice → reminder → final follow-up) ----
  async function sendOwe(r, kind, via) {
    const patch = readForm(r);
    if (patch.deductions) { try { r = await save(r.id, { deductions: patch.deductions }, 'updated', 'Deductions updated before writing to the customer'); } catch (e) { app.showToast(e.message, true); return; } }
    r = byId(r.id) || r;
    let to = '';
    if (via === 'email') {
      to = (panelBody.querySelector('#rfEmail')?.value || '').trim() || r.c_email;
      if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) { app.showToast('Enter the customer’s email address first (section 3).', true); reveal('#rfEmail'); return; }
      if (to !== r.c_email && can.edit) { try { r = await save(r.id, { email: to }); } catch (e) { /* keep going */ } }
      const parts = oweMail(r, kind), eml = await buildEml(r, to, parts);
      const name = `${OWE_KIND[kind]} Cno${r.contract_no} ${r.customer_name}`.slice(0, 80);
      let opened = false;
      try { const res = await fetch(`http://127.0.0.1:8765/open?name=${encodeURIComponent(name)}`, { method: 'POST', body: new Blob([eml], { type: 'message/rfc822' }) }); opened = res.ok; } catch (e) { opened = false; }
      if (!opened) {
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([eml], { type: 'message/rfc822' })); a.download = `${name}.eml`; document.body.appendChild(a); a.click(); a.remove();
        app.showToast('The email was downloaded (.eml) — open it to send from Outlook.');
      } else app.showToast('The email is open in Outlook — check it and press Send.');
    } else {
      const number = await askWa((panelBody.querySelector('#rfMobile')?.value || '').trim() || r.c_mobile, r); if (!number) return;
      to = number ? '+' + number : '';
      window.open(`https://wa.me/${number}?text=${encodeURIComponent(oweWhatsapp(r, kind))}`, '_blank', 'noopener');
    }
    try {
      const saved = replaceRow(await app.call('cc_refund_owe_mail', { p_id: r.id, p_kind: kind, p_via: via, p_to: to }));
      if (currentId === r.id) { renderRefund(saved); loadHistory(r.id); }
      render();
    } catch (e) { app.showToast(/cc_refund_owe_mail|Could not find/i.test(e.message) ? 'Opened, but not recorded: run migrations/SQL_062.sql in Supabase.' : e.message, true); }
  }
  async function whatsappCustomer(r) {
    r = await readyToNotify(r); if (!r) return;
    const number = await askWa((panelBody.querySelector('#rfMobile')?.value || '').trim() || r.c_mobile, r); if (!number) return;
    window.open(`https://wa.me/${number}?text=${encodeURIComponent(whatsappText(r))}`, '_blank', 'noopener');
    try {
      const saved = await save(r.id, { whatsapp_at: new Date().toISOString(), whatsapp_by: app.userName(), ...(r.status === 'refunded' ? { status: 'notified' } : {}) }, 'whatsapp', `WhatsApp opened${number ? ` for +${number}` : ''}`);
      if (currentId === r.id) { renderRefund(saved); loadHistory(r.id); }
      render();
    } catch (e) { app.showToast(e.message, true); }
  }

  // ---- email & settings panel (Outlook helper download) --------------------------------------
  async function openHelper() {
    panelMode = 'helper'; currentId = null;
    const s = settings();
    panelTitle.textContent = 'Email & refund settings';
    panelSub.textContent = 'Outlook helper · bank form · email sender';
    const tool = file => new URL(`../tools/${file}`, import.meta.url).href;
    panelBody.innerHTML = PCRAed.mark(`
      <section class="dpr-sec"><h4>Outlook helper <small>opens the refund email straight in Outlook</small></h4>
        <div class="dpr-helper"><span class="dpr-dot" id="rfHelperDot"></span><span id="rfHelperState">Checking this PC…</span><button type="button" class="sp-btn" data-rf="pinghelper">Check again</button></div>
        <ol class="dpr-steps"><li>Download <b>both</b> files into the same folder.</li><li>Double-click <b>Install Outlook Helper (run once).bat</b>. It copies the helper to this PC and starts it with Windows.</li><li>Press <b>✉ Email customer</b> on a refund: the email opens in Outlook, ready to send.</li></ol>
        <div class="dpr-dl"><a class="sp-btn sp-btn-primary" href="${tool('Install Outlook Helper (run once).bat')}" download="Install Outlook Helper (run once).bat">⬇ Install Outlook Helper (run once).bat</a><a class="sp-btn" href="${tool('OutlookHelper.ps1')}" download="OutlookHelper.ps1">⬇ OutlookHelper.ps1</a></div>
        <p class="dpr-help">Without the helper the email is downloaded as an .eml file — double-click it to open it in Outlook.</p></section>
      <section class="dpr-sec"><h4>Settings</h4><div class="dpr-grid">
        <label class="sp-field"><span>Refund due after (days after closing)</span><input id="rfsDays" type="number" min="0" max="365" value="${esc(s.refund_after_days)}"></label>
        <label class="sp-field"><span>Merchant ID (bank form)</span><input id="rfsMid" class="dpr-mono" maxlength="12" value="${esc(s.merchant_id)}"></label>
        <label class="sp-field"><span>Merchant ID (payment-link form, 9 digits)</span><input id="rfsLinkMid" class="dpr-mono" maxlength="9" value="${esc(s.link_merchant_id || '')}"></label>
        <label class="sp-field"><span>Virtual MID (payment-link form, if required)</span><input id="rfsLinkVmid" class="dpr-mono" maxlength="9" value="${esc(s.link_vmid || '')}"></label>
        <label class="sp-field"><span>Company name in the email</span><input id="rfsFromName" value="${esc(s.from_name)}"></label>
        <label class="sp-field"><span>Contact address shown in the email text (the email itself is sent from your own Outlook account)</span><input id="rfsFrom" type="email" value="${esc(s.from_email)}"></label>
        <label class="sp-field dpr-wide"><span>Cc (separate with ;)</span><input id="rfsCc" value="${esc(s.cc)}"></label>
        <label class="sp-field dpr-wide"><span>Signature</span><input id="rfsSig" value="${esc(s.signature)}"></label>
      </div></section>
      <section class="dpr-sec"><h4>Refund e-mail · note per refund method <small>empty = the standard wording (shown in grey); the first sentence is highlighted</small></h4><div class="dpr-grid">
        <label class="sp-field dpr-wide"><span>Card (POS refund)</span><textarea id="rfsNoteCard" rows="3" placeholder="${esc(REFUND_NOTES.card)}">${esc(s.note_card || '')}</textarea></label>
        <label class="sp-field dpr-wide"><span>Payment link</span><textarea id="rfsNoteLink" rows="3" placeholder="${esc(REFUND_NOTES.link)}">${esc(s.note_link || '')}</textarea></label>
        <label class="sp-field dpr-wide"><span>Cash</span><textarea id="rfsNoteCash" rows="3" placeholder="${esc(REFUND_NOTES.cash)}">${esc(s.note_cash || '')}</textarea></label>
        <label class="sp-field dpr-wide"><span>Bank transfer</span><textarea id="rfsNoteBank" rows="3" placeholder="${esc(REFUND_NOTES.bank)}">${esc(s.note_bank || '')}</textarea></label>
      </div></section>
      <section class="dpr-sec"><h4>Deductions more than the limit <small>own tab, balance notice → reminder → final follow-up</small></h4><div class="dpr-grid">
        <label class="sp-field"><span>Limit (${PCRAed.SYM}) — deductions above it leave “Due now”</span><input id="rfsBig" type="number" min="0" step="100" value="${esc(s.big_deduction)}"></label>
        <label class="sp-field"><span>Reminder after the notice (days)</span><input id="rfsRemind" type="number" min="1" max="90" value="${esc(s.owe_remind_days)}"></label>
        <label class="sp-field"><span>Final follow-up after the reminder (days)</span><input id="rfsFollow" type="number" min="1" max="90" value="${esc(s.owe_follow_days)}"></label>
        <p class="dpr-help dpr-wide">In the texts you can use {contract}, {amount} (balance due), {deposit}, {deductions} and {vehicle}. Empty = the standard wording.</p>
        <label class="sp-field dpr-wide"><span>Balance notice — opening text</span><textarea id="rfsOweNotice" rows="3" placeholder="${esc(OWE_TEXTS.notice)}">${esc(s.owe_notice_text || '')}</textarea></label>
        <label class="sp-field dpr-wide"><span>Reminder — opening text</span><textarea id="rfsOweReminder" rows="3" placeholder="${esc(OWE_TEXTS.reminder)}">${esc(s.owe_reminder_text || '')}</textarea></label>
        <label class="sp-field dpr-wide"><span>Final follow-up — opening text</span><textarea id="rfsOweFollow" rows="3" placeholder="${esc(OWE_TEXTS.followup)}">${esc(s.owe_followup_text || '')}</textarea></label>
        <label class="sp-field dpr-wide"><span>How to pay (shown as the note)</span><textarea id="rfsOwePay" rows="2" placeholder="${esc(OWE_PAY)}">${esc(s.owe_pay_text || '')}</textarea></label>
      </div>${app.canSettings() ? '' : '<p class="dpr-help">Only users who can change Collection Center settings can save these.</p>'}</section>`);
    panelFoot.innerHTML = PCRAed.mark(`<span class="dpr-spacer"></span><button type="button" class="sp-btn" data-close-panel>Close</button>${app.canSettings() ? '<button type="button" class="sp-btn sp-btn-primary" data-rf="savesettings">Save settings</button>' : ''}`);
    if (!panel.open) panel.showModal();
    paintHelper();
  }
  async function paintHelper() {
    const ok = await helperPing();
    const dot = panelBody.querySelector('#rfHelperDot'), state = panelBody.querySelector('#rfHelperState');
    if (!dot) return;
    dot.classList.toggle('on', ok);
    state.textContent = ok ? 'The Outlook helper is running on this PC.' : 'The Outlook helper is not running on this PC (or is not installed).';
  }
  async function saveSettings() {
    const v = id => panelBody.querySelector(id).value.trim();
    const next = { ...settings(), refund_after_days: Math.max(0, Number(v('#rfsDays')) || 30), merchant_id: onlyDigits(v('#rfsMid')), link_merchant_id: onlyDigits(v('#rfsLinkMid')), link_vmid: onlyDigits(v('#rfsLinkVmid')), from_name: v('#rfsFromName'), from_email: v('#rfsFrom'), cc: v('#rfsCc'), signature: v('#rfsSig'),
      note_card: v('#rfsNoteCard'), note_link: v('#rfsNoteLink'), note_cash: v('#rfsNoteCash'), note_bank: v('#rfsNoteBank'),
      big_deduction: Math.max(0, Number(v('#rfsBig')) || 1000), owe_remind_days: Math.min(90, Math.max(1, Number(v('#rfsRemind')) || 7)), owe_follow_days: Math.min(90, Math.max(1, Number(v('#rfsFollow')) || 7)),
      owe_notice_text: v('#rfsOweNotice'), owe_reminder_text: v('#rfsOweReminder'), owe_followup_text: v('#rfsOweFollow'), owe_pay_text: v('#rfsOwePay') };
    if (next.merchant_id && next.merchant_id.length !== 12) { app.showToast('The Merchant ID must be 12 digits.', true); return; }
    if (next.link_merchant_id && next.link_merchant_id.length !== 9) { app.showToast('The payment-link Merchant ID must be 9 digits.', true); return; }
    if (next.link_vmid && next.link_vmid.length !== 9) { app.showToast('The Virtual MID must be 9 digits (or empty).', true); return; }
    try { await app.saveRefundSettings(next); rows = rows.map(enrich); app.showToast('Refund settings saved.'); panel.close(); render(); }
    catch (e) { app.showToast(e.message, true); }
  }


  // ==== v98: refund to card / UAE bank account, customer requests (secure page refund/#k=…), customer answers inbox ====
  const BELL = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" style="vertical-align:-3px"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  let inbox = { new: 0, items: [] }, inboxTimer = null, reqCache = new Map();
  const ibanOk = v => { const s = String(v || '').toUpperCase().replace(/\s/g, ''); if (!/^AE\d{21}$/.test(s)) return false; const t = s.slice(4) + '1014' + s.slice(2, 4); let x = 0; for (const ch of t) x = (x * 10 + Number(ch)) % 97; return x === 1; };
  const ibanFmt = v => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/(.{4})(?=.)/g, '$1 ');
  const keepAccount = (r, how) => { const rd = r.refund_details || {}; if (how !== 'bank') return {}; const o = {}; ['beneficiary', 'bank_name', 'iban', 'account_no', 'details_from', 'details_at'].forEach(k => { if (rd[k]) o[k] = rd[k]; }); return o; };
  const REQ_KIND = { bank: 'Bank details request', confirm: 'Refund or keep — confirmation' };
  const reqState = q => q.status === 'answered' ? ['green', 'Answered'] : q.status === 'applied' ? ['teal', 'Applied'] : q.status === 'dismissed' ? ['slate', 'Set aside'] : q.status === 'closed' ? ['slate', 'Replaced'] : q.status === 'expired' || !q.open ? ['rose', 'Expired'] : ['amber', q.sent_at ? 'Waiting for the customer' : 'Not sent yet'];
  const answerText = (q, r) => { const a = q.answer || {}; if (a.choice === 'keep') return 'Keep the deposit for the next rental'; if (a.choice === 'card') return `Refund to the card${last4Of(r && r.card_no) ? ' ending ' + last4Of(r.card_no) : ''}`;
    return a.iban ? `${a.holder} · ${a.bank} · IBAN ${ibanFmt(a.iban)}${a.account ? ' · Acc. ' + a.account : ''}` : ''; };
  /* ---- v100: the sections of the refund panel as tabs ------------------------------------------------
     Every section stays in the panel (only hidden), so “Save” / “Save & approve” still read every field of every tab. */
  const TAB_OF = h => /Deposit payment/i.test(h) ? 'pay' : /Deductions/i.test(h) ? 'ded' : /Contact/i.test(h) ? 'cust' : /^Refund to/i.test(h) ? 'to'
    : /Balance messages/i.test(h) ? 'owe' : /^Notes|^History/i.test(h) ? 'notes' : 'bank';
  function makeTabs(r) {
    const secs = [...panelBody.querySelectorAll(':scope > section.dpr-sec')]; if (secs.length < 2) return;
    const tabs = [];
    secs.forEach(sec => {
      const h = sec.querySelector('h4'); const title = h ? (h.firstChild?.textContent || h.textContent).trim() : '';
      const key = sec.dataset.key || TAB_OF(title); sec.dataset.tab = key;
      if (!tabs.some(t => t.key === key)) tabs.push({ key, label: key === 'notes' ? 'Notes · History' : title });
    });
    const order = ['pay', 'ded', 'cust', 'to', 'owe', 'bank', 'rentals', 'notes']; tabs.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
    const nDed = draft.deductions.length;
    const bar = document.createElement('div'); bar.className = 'dpr-tabs'; bar.setAttribute('role', 'tablist');
    bar.innerHTML = PCRAed.mark(tabs.map(t => `<button type="button" role="tab" data-ptab="${t.key}">${esc(t.label)}${t.key === 'ded' && nDed ? `<i>${nDed}</i>` : ''}<b class="dpr-dot" title="Changed — not saved yet"></b></button>`).join(''));
    const after = panelBody.querySelector('.dpr-stagebar') || panelBody.firstElementChild; after.after(bar);
    // the order of the sections follows the tabs
    tabs.forEach(t => secs.filter(x => x.dataset.tab === t.key).forEach(x => panelBody.appendChild(x)));
    const want = panelTab.id === r.id && tabs.some(t => t.key === panelTab.key) ? panelTab.key : tabs[0].key;
    showTab(want);
    bar.onclick = e => { const b = e.target.closest('[data-ptab]'); if (b) showTab(b.dataset.ptab); };
    // a change not saved yet: a dot on its tab and on Save (listeners attached once; the panel body is re-used)
    if (!panelBody._dprTabs) {
      panelBody._dprTabs = true;
      const mark = e => { if (panelMode !== 'refund') return; const sec = e.target.closest('section.dpr-sec[data-tab]'); if (!sec || e.target.closest('#rfTo')) return;   // “Refund to” saves by itself
        panelBody.querySelector(`.dpr-tabs [data-ptab="${sec.dataset.tab}"]`)?.classList.add('dirty'); panelFoot.querySelector('[data-rf="save"]')?.classList.add('dpr-unsaved'); };
      panelBody.addEventListener('input', mark); panelBody.addEventListener('change', mark);
      panelBody.addEventListener('click', e => { if (e.target.closest('[data-drm], [data-ded]')) mark(e); });
      panelBody.addEventListener('dpr-dirty', mark);   // a payment was used (after the user confirmed it)
    }
  }
  function showTab(key) {
    if (panelTab.id === currentId) panelTab.key = key; else panelTab = { id: currentId, key };
    panelBody.querySelectorAll('.dpr-tabs [data-ptab]').forEach(b => { const on = b.dataset.ptab === key; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    panelBody.querySelectorAll(':scope > section.dpr-sec[data-tab]').forEach(sec => { sec.hidden = sec.dataset.tab !== key; });
    if (key === 'rentals') loadRentals(currentId);
  }
  /* v126: the tab "Customer" — all contracts of this customer (read when the tab is opened, kept for a minute) */
  const rentalsKept = new Map();
  async function loadRentals(id) {
    const draw = d => {
      const box = panelBody.querySelector('#rfRentals'); if (!box || currentId !== id) return; const rows = d.rows || [], due = x => Math.max(0, Number(x.due) || 0), c = d.customer, root = (window.PCR && PCR.ROOT) || '../', st = v => { const k = String(v || '').toLowerCase(); return `<span class="dpr-chip ${k === 'open' ? 'green' : k === 'closed' ? 'slate' : 'amber'}">${esc(v ? titleCase(v) : '—')}</span>`; };
      const tab = panelBody.querySelector('.dpr-tabs [data-ptab="rentals"]'); if (tab && !tab.querySelector('i') && rows.length) tab.querySelector('.dpr-dot').insertAdjacentHTML('beforebegin', PCRAed.mark(`<i>${rows.length}</i>`));
      box.innerHTML = PCRAed.mark(`${c ? `<p class="dpr-help"><b>${esc(titleCase(c.name || ''))}</b>${c.mobile ? ' · ' + esc(c.mobile) : ''}${c.email ? ' · ' + esc(c.email) : ''} · <a href="${root}customers/#/customer/${d.customer_id}" target="_blank" rel="noopener">Open in Customers Base</a></p>` : ''}
        ${rows.length ? `<div class="dpr-ctw"><table class="dpr-ct"><thead><tr><th>Contract no.</th><th>Name</th><th>Last vehicle</th><th>Open date</th><th>Close date</th><th>Status</th><th class="r">Outstanding</th></tr></thead><tbody>${rows.map(x => `<tr class="${x.this ? 'on' : ''}"><td class="dpr-mono">${x.src === 'prs' ? `<a href="${root}rentals/#/agreements/id/${x.agreement}" target="_blank" rel="noopener">${esc(x.no)}</a>` : esc(x.no)}${x.this ? '<small>this refund</small>' : x.refund && x.refund !== id ? `<small><button type="button" class="dpr-link" data-orf="${x.refund}">its refund</button></small>` : ''}</td><td>${esc(titleCase(x.name || '—'))}</td><td>${esc(x.car || '—')}</td><td>${x.open ? dmy(String(x.open).slice(0, 10)) : '—'}</td><td>${x.close ? dmy(String(x.close).slice(0, 10)) : '—'}</td><td>${st(x.status)}</td><td class="r dpr-mono ${due(x) ? 'dpr-neg' : ''}" ${Number(x.due) < -0.005 ? `title="Balance in Caryaati: AED ${money(x.due)}"` : ''}>${x.due == null ? '—' : 'AED ' + money(due(x))}</td></tr>`).join('')}</tbody>${Number(d.due) > 0.005 ? `<tfoot><tr><td colspan="6">Total outstanding (${d.due_n} contract${d.due_n === 1 ? '' : 's'})</td><td class="r dpr-mono dpr-neg">AED ${money(d.due)}</td></tr></tfoot>` : ''}</table></div><p class="dpr-help">${rows.length} contract${rows.length === 1 ? '' : 's'}, newest first. For an open contract the close date is the planned return.${d.at ? ` Outstanding amounts are from the Caryaati report of ${dmy(String(d.at).slice(0, 10))}${rows.some(x => x.src === 'prs') ? ' and, for PRS rentals, from the rental account' : ''}.` : ''}</p>` : '<p class="dpr-help">No other contract was found for this customer.</p>'}`);
      box.querySelectorAll('[data-orf]').forEach(b => { b.onclick = () => open(Number(b.dataset.orf)); });
    };
    const k = rentalsKept.get(id); if (k && Date.now() - k.at < 60000) return draw(k.d);
    try { const d = await app.call('cc_refund_customer', { p_id: Number(id) }); rentalsKept.set(id, { at: Date.now(), d }); draw(d || {}); }
    catch (e) { const box = panelBody.querySelector('#rfRentals'); if (box && currentId === id) box.innerHTML = PCRAed.mark(`<div class="dpr-warn">${/function|schema cache|not find/i.test(e.message) ? 'Run SQL_090 in Supabase first.' : esc(e.message)}</div>`); }
  }
  function showTabOf(el) { const sec = el && el.closest('section.dpr-sec[data-tab]'); if (sec && sec.hidden) showTab(sec.dataset.tab); }
  function reveal(sel) { const el = panelBody.querySelector(sel); if (!el) return; showTabOf(el); el.focus(); }
  function showTabFor(msg) { const k = /card|auth|payment|transaction/i.test(msg) ? 'pay' : /email|mobile|whatsapp/i.test(msg) ? 'cust' : /deduction/i.test(msg) ? 'ded' : ''; if (k && panelBody.querySelector(`[data-ptab="${k}"]`)) showTab(k); }

  function refundToHtml(r) {
    if (r.refunded_at || ['refunded', 'done', 'cancelled'].includes(r.stage) || r.status === 'no_refund') return '';
    const rd = r.refund_details || {}, how = refundHow(r), l4 = last4Of(r.card_no), ed = can.edit;
    const acct = rd.iban ? `<div class="dpr-acct"><span class="dpr-chip ${rd.details_from === 'customer' ? 'green' : 'blue'}">${rd.details_from === 'customer' ? 'From the customer' : 'Entered by the team'}${rd.details_at ? ' · ' + esc(dmy(String(rd.details_at).slice(0, 10))) : ''}</span>
        <dl><dt>Account holder</dt><dd>${esc(rd.beneficiary || '—')}</dd><dt>Bank</dt><dd>${esc(rd.bank_name || '—')}</dd><dt>IBAN</dt><dd class="dpr-mono">${esc(ibanFmt(rd.iban))}${ibanOk(rd.iban) ? ' <span class="dpr-ok">✓ UAE IBAN</span>' : ' <span class="dpr-neg">check</span>'}</dd><dt>Account no.</dt><dd class="dpr-mono">${esc(rd.account_no || '—')}</dd></dl>
        ${ed ? '<button type="button" class="dpr-preset" data-to="editacct">Change</button>' : ''}</div>` : '';
    return `<section class="dpr-sec" id="rfTo"><h4>Refund to <small>how the customer gets the deposit back</small></h4>
      <div class="dpr-grid"><label class="sp-field"><span>Refund by</span><select id="rfToHow" ${ed ? '' : 'disabled'}>${[['card', `Same card${l4 ? ' ····' + l4 : ''}`], ['bank', 'Bank transfer (UAE account)'], ['cash', 'Cash'], ['link', 'Payment-link refund']].map(([v, l]) => `<option value="${v}" ${how === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        ${rd.confirmed_by_customer ? `<div class="dpr-help dpr-wide">✓ The customer confirmed the refund to the card on ${esc(dmy(String(rd.confirmed_by_customer).slice(0, 10)))}.</div>` : ''}</div>
      <div data-tob ${how === 'bank' ? '' : 'hidden'}>
        ${acct || `<div class="dpr-q"><b>Do you have the customer’s UAE bank details?</b><div class="dpr-qb"><button type="button" class="sp-btn" data-to="have" ${ed ? '' : 'disabled'}>Yes — enter them</button><button type="button" class="sp-btn" data-to="ask" ${ed ? '' : 'disabled'}>No — ask the customer</button></div></div>`}
        <div data-topane="have" hidden><div class="dpr-grid">
          <label class="sp-field dpr-wide"><span>Account holder name</span><input data-ta="beneficiary" maxlength="120" value="${esc(rd.beneficiary || '')}"></label>
          <label class="sp-field"><span>Bank name</span><input data-ta="bank_name" maxlength="80" value="${esc(rd.bank_name || '')}"></label>
          <label class="sp-field"><span>Account number</span><input data-ta="account_no" class="dpr-mono" maxlength="24" value="${esc(rd.account_no || '')}"></label>
          <label class="sp-field dpr-wide"><span>IBAN <small>UAE only · AE + 21 digits</small></span><input data-ta="iban" class="dpr-mono" maxlength="29" placeholder="AE00 0000 0000 0000 0000 000" value="${esc(ibanFmt(rd.iban || ''))}"><small class="dpr-fieldmsg" data-ibanmsg></small></label>
          <div class="dpr-wide"><button type="button" class="sp-btn sp-btn-primary" data-to="saveacct">Save bank details</button> <button type="button" class="sp-btn" data-to="cancelacct">Cancel</button></div></div></div>
        <div data-topane="ask" hidden><p class="dpr-help">The customer gets a professional e-mail (or WhatsApp) with a <b>secure link</b> to enter the UAE bank account — or simply replies to the e-mail. The answer arrives in the 🔔 of Deposit refunds.</p>
          <div class="dpr-qb"><button type="button" class="sp-btn sp-btn-primary" data-req="bank|email">✉ E-mail: request bank details</button><button type="button" class="sp-btn" data-req="bank|whatsapp">WhatsApp</button></div></div>
      </div>
      <details class="dpr-askfirst" ${(reqCache.get(r.id) || []).some(q => q.kind === 'confirm') ? 'open' : ''}><summary>Regular customer? Ask first: refund${l4 ? ` to card ····${l4}` : ''} — or keep the deposit for the next rental</summary>
        <p class="dpr-help">Sends “your deposit is due for a refund … please confirm” with a secure link: refund to the card, refund to a UAE bank account, or keep the deposit for the next rental.</p>
        <div class="dpr-qb"><button type="button" class="sp-btn" data-req="confirm|email" ${ed ? '' : 'disabled'}>✉ E-mail: ask to confirm</button><button type="button" class="sp-btn" data-req="confirm|whatsapp" ${ed ? '' : 'disabled'}>WhatsApp</button></div></details>
      <div id="rfReqs" class="dpr-reqs">${reqCache.has(r.id) ? reqsHtml(r, reqCache.get(r.id)) : ''}</div>
    </section>`;
  }
  function reqsHtml(r, list) {
    if (!list || !list.length) return '';
    return `<ul class="dpr-reqlist">${list.slice(0, 6).map(q => { const [tone, label] = reqState(q); return `<li><span class="dpr-chip ${tone}">${label}</span><b>${esc(REQ_KIND[q.kind])}</b>
        <small>${q.sent_at ? `sent ${esc(new Date(q.sent_at).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }))} by ${esc((q.sent_via || []).map(v => v === 'email' ? 'e-mail' : 'WhatsApp').join(' + '))}` : `made ${esc(new Date(q.created_at).toLocaleDateString('en-GB'))}`}${q.open ? ` · valid until ${esc(new Date(q.expires_at).toLocaleDateString('en-GB'))}` : ''}${q.handled_by ? ` · ${esc(q.status)} by ${esc(q.handled_by)}` : ''}</small>
        ${q.answer ? `<div class="dpr-ans">${esc(answerText(q, r))}${q.answer.note ? `<i>“${esc(q.answer.note)}”</i>` : ''}<small>answered ${esc(new Date(q.answered_at).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }))}</small></div>` : ''}
        ${q.status === 'answered' && can.edit ? `<span class="dpr-qb"><button type="button" class="sp-btn sp-btn-primary" data-apply="${q.id}">${q.answer.choice === 'keep' ? 'Apply: keep (on hold)' : 'Apply to this refund'}</button><button type="button" class="sp-btn" data-dismiss="${q.id}">Set aside</button></span>` : ''}</li>`; }).join('')}</ul>`;
  }
  async function loadReqs(r) {
    try { const list = await app.call('cc_refund_requests', { p_refund: r.id }); reqCache.set(r.id, list || []); const box = panelBody.querySelector('#rfReqs'); if (box && currentId === r.id) box.innerHTML = PCRAed.mark(reqsHtml(r, list)); }
    catch (e) { const box = panelBody.querySelector('#rfReqs'); if (box) box.innerHTML = PCRAed.mark(/cc_refund_requests|Could not find/i.test(e.message) ? '<div class="dpr-warn">Customer requests need migrations/SQL_069.sql.</div>' : ''); }
  }
  function bindRefundTo(r) {
    const sec = panelBody.querySelector('#rfTo'); if (!sec) return;
    loadReqs(r);
    const pane = k => { sec.querySelectorAll('[data-topane]').forEach(p => { p.hidden = p.dataset.topane !== k; }); };
    const sel = sec.querySelector('#rfToHow');
    sel?.addEventListener('change', async () => {
      sec.querySelector('[data-tob]').hidden = sel.value !== 'bank';
      try { const saved = await save(r.id, { refund_details: { ...(r.refund_details || {}), method: sel.value } }, 'updated', `Refund by: ${HOW[sel.value] || sel.value}`); r = saved; app.showToast(`Refund by ${HOW[sel.value] || sel.value}`); }
      catch (e) { app.showToast(e.message, true); }
    });
    const ib = sec.querySelector('[data-ta="iban"]'), msg = sec.querySelector('[data-ibanmsg]');
    const chk = () => { if (!ib) return; const v = ib.value.replace(/\s/g, ''); msg.textContent = !v ? '' : ibanOk(v) ? '✓ Valid UAE IBAN' : v.length >= 23 ? 'Not a valid UAE IBAN' : 'AE + 21 digits'; msg.className = 'dpr-fieldmsg ' + (ibanOk(v) ? 'ok' : v.length >= 23 ? 'bad' : ''); };
    ib?.addEventListener('input', () => { ib.value = ibanFmt(ib.value).slice(0, 29); chk(); });
    sec.addEventListener('click', async e => {
      const t = e.target.closest('[data-to]')?.dataset.to;
      if (t === 'have' || t === 'editacct') { pane('have'); const q = sec.querySelector('.dpr-q'); if (q) q.hidden = true; sec.querySelector('[data-ta="beneficiary"]').focus(); chk(); return; }
      if (t === 'ask') { pane('ask'); return; }
      if (t === 'cancelacct') { pane(''); const q = sec.querySelector('.dpr-q'); if (q) q.hidden = false; return; }
      if (t === 'saveacct') {
        const v = k => sec.querySelector(`[data-ta="${k}"]`).value.trim(), iban = v('iban').replace(/\s/g, '').toUpperCase();
        if (v('beneficiary').length < 3) return app.showToast('Enter the account holder name.', true);
        if (v('bank_name').length < 2) return app.showToast('Enter the bank name.', true);
        if (!ibanOk(iban)) return app.showToast('Enter a valid UAE IBAN (AE + 21 digits).', true);
        try { const saved = await save(r.id, { refund_details: { ...(r.refund_details || {}), method: 'bank', beneficiary: v('beneficiary').toUpperCase(), bank_name: v('bank_name'), iban, account_no: v('account_no').replace(/\D/g, ''), details_from: 'staff', details_at: new Date().toISOString().slice(0, 16).replace('T', ' ') } }, 'updated', `Bank account for the refund: ${v('beneficiary')} · ${v('bank_name')} · IBAN ****${iban.slice(-4)}`);
          app.showToast('Bank details saved'); renderRefund(saved); loadHistory(r.id); render(); } catch (err) { app.showToast(err.message, true); }
        return;
      }
      const rq = e.target.closest('[data-req]'); if (rq) { const [kind, via] = rq.dataset.req.split('|'); return sendRequest(byId(r.id) || r, kind, via); }
      const ap = e.target.closest('[data-apply]'); if (ap) return applyAnswer(+ap.dataset.apply, 'apply');
      const di = e.target.closest('[data-dismiss]'); if (di) return applyAnswer(+di.dataset.dismiss, 'dismiss');
    });
  }
  // ---- the e-mails / WhatsApp to the customer (same layout as the refund e-mail) ----
  function requestMail(r, kind, url, expires) {
    const name = String(r.customer_name || '').toUpperCase(), l4 = last4Of(r.card_no), until = expires ? new Date(expires).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
    if (kind === 'bank') {
      // no deposit / charges / refund amounts at this point (the user's wording, 17 Dec)
      const html = mailHtml({ name: titleCase(r.customer_name), intro: 'Please note that',
        title: 'Your deposit is due for a refund and we need your bank account details.', sub: `Security deposit of rental contract <b>${esc(r.contract_no)}</b>`, chip: r.vehicle || '',
        boxTitle: 'Bank details we need — UAE bank account only', rows: [
          { k: 'Account holder name', v: '<span style="color:#5B6476;">as on your bank statement</span>' },
          { k: 'Bank name', v: '<span style="color:#5B6476;">e.g. Emirates NBD, ADCB, FAB…</span>' },
          { k: 'IBAN (<b style="color:#D7141A;">UAE only</b>)', v: '<span style="color:#5B6476;font-family:Consolas,Menlo,monospace;">AE00 0000 0000 0000 0000 000</span>' },
          { k: 'Account number', v: '<span style="color:#5B6476;">your account number</span>', last: true }],
        button: { url, label: 'Share my bank details securely', note: `Secure Premium Car Rentals page${until ? ` · link valid until ${until}` : ''}` },
        paras: ['To send your refund by bank transfer, we kindly request you to provide the details of your *UAE bank account* above — by the secure button, or simply by replying to this email.'],
        note: 'Refund amount will be transferred including the bank charges. It will be processed within 02–03 working days after the complete details are received.',
        ask: 'Please let us know if you need anything else or have any question.' });
      return { subject: `Deposit Refund · Bank Details Required******Cno${r.contract_no} ${name}`, html,
        wa: [`Dear ${titleCase(String(r.customer_name || '').split(' ')[0]) || 'Customer'},`, '', 'Hope you are doing well.', '', `Please note that your security deposit for rental contract *${r.contract_no}* is due for a refund and we need your bank account details.`, '',
          'To send it by bank transfer, kindly share your *UAE bank account* details through this secure link:', url, '', 'Account holder name · Bank name · IBAN (UAE only) · Account number', '',
          'It will be processed within 02–03 working days after the complete details are received. The refund amount will be transferred including the bank charges.', '', `${settings().signature} – ${settings().from_name}`].join('\n') };
    }
    const rows = [{ k: 'Rental contract no.', v: esc(r.contract_no) }];
    if (r.vehicle) rows.push({ k: 'Vehicle', v: esc(r.vehicle) });
    if (r.open_date || r.close_date) rows.push({ k: 'Rental period', v: `${esc(dmy(r.open_date) || '—')} – ${esc(dmy(r.close_date) || '—')}` });
    rows.push({ k: 'Refund to', v: l4 ? `Card ending ${esc(l4)}` : 'The card used for the deposit', last: true });
    const html = mailHtml({ name: titleCase(r.customer_name), intro: 'Please note that your security deposit is due for a refund.',
      title: l4 ? 'Can be refunded to your card' : 'Can be refunded to the card used for the deposit', big: l4 ? `XXXX-${l4}` : '',
      sub: `Security deposit of rental contract <b>${esc(r.contract_no)}</b>`, chip: r.vehicle || '',
      boxTitle: 'Premium Car Rentals · Security deposit', rows,
      paras: [`Kindly *confirm* so we can proceed with the refund to your card${l4 ? ` ending ${l4}` : ''}.`,
        'Alternatively, if you plan to rent with us again, you may *keep the deposit* on your account and we will use it for your next rental. You can also ask for the refund to a UAE bank account instead.'],
      button: { url, label: 'Confirm: refund or keep my deposit', note: `Secure Premium Car Rentals page${until ? ` · link valid until ${until}` : ''}` },
      ask: 'You can also simply reply to this email with your choice. Please let us know if you need anything else or have any question.' });
    return { subject: `Deposit Refund · Your Confirmation Needed******Cno${r.contract_no} ${name}`, html,
      wa: [`Dear ${titleCase(String(r.customer_name || '').split(' ')[0]) || 'Customer'},`, '', 'Hope you are doing well.', '',
        `Please note that your security deposit for rental contract *${r.contract_no}* is due for a refund. It can be refunded to your card${l4 ? ` ending *${l4}*` : ''}.`, '',
        'Kindly confirm so we can proceed — or, if you plan to rent with us again, you may keep the deposit for your next rental:', url, '',
        'You can also simply reply to this message with your choice.', '', `${settings().signature} – ${settings().from_name}`].join('\n') };
  }
  async function openMail(name, eml) {
    let opened = false;
    try { const res = await fetch(`http://127.0.0.1:8765/open?name=${encodeURIComponent(name)}`, { method: 'POST', body: new Blob([eml], { type: 'message/rfc822' }) }); opened = res.ok; } catch (e) { opened = false; }
    if (!opened) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([eml], { type: 'message/rfc822' })); a.download = `${name}.eml`; document.body.appendChild(a); a.click(); a.remove(); }
    return opened;
  }
  async function sendRequest(r, kind, via) {
    const to = (panelBody.querySelector('#rfEmail')?.value || '').trim() || r.c_email || r.email;
    const mob = (panelBody.querySelector('#rfMobile')?.value || '').trim() || r.c_mobile || r.mobile;
    if (via === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to || '')) { app.showToast('Enter the customer’s email address first (3 · Customer).', true); reveal('#rfEmail'); return; }
    let num = ''; if (via === 'whatsapp') { num = await askWa(mob, r); if (!num) return; }
    // unsaved changes in the panel (e.g. the deposit payment just picked → card ****1919) are saved first,
    // so the e-mail, the WhatsApp text and the customer's page show the right card
    if (can.edit) {
      const patch = readForm(r);
      if (Object.keys(patch).length) {
        const err = validate(patch, r, false); if (err) { app.showToast(err, true); showTabFor(err); return; }
        try { const saved = await save(r.id, patch, 'updated', 'Saved before sending the request to the customer'); r = saved; renderRefund(saved); loadHistory(saved.id); render(); }
        catch (e) { app.showToast(e.message, true); return; }
      }
    }
    if (kind === 'confirm' && !last4Of(r.card_no) && !(await confirmBox('No card number yet', 'The card of the deposit payment is not filled in, so the e-mail will say “the card used for the deposit” instead of the card ending digits. Send anyway?', 'Send anyway'))) return;
    const open = (reqCache.get(r.id) || []).find(q => q.kind === kind && q.open && q.status === 'open');
    if (open && !(await confirmBox('Send a new link?', `A ${REQ_KIND[kind].toLowerCase()} was already made${open.sent_at ? ` and sent on ${new Date(open.sent_at).toLocaleDateString('en-GB')}` : ''}. A new link replaces it (the old link stops working).`, 'Send a new link'))) return;
    let q; try { q = await app.call('cc_refund_request_make', { p_refund: r.id, p_kind: kind, p_days: 14 }); } catch (e) { app.showToast(e.message, true); return; }
    const url = new URL((window.PCR ? window.PCR.ROOT : '/') + 'refund/', location.href).href + '#k=' + q.key;
    const m = requestMail(r, kind, url, q.expires_at);
    let opened = false;
    if (via === 'email') {
      if (to !== r.c_email && can.edit) { try { await save(r.id, { email: to }); } catch (e) { /* keep going */ } }
      opened = await openMail(`${kind === 'bank' ? 'Deposit Refund Bank Details' : 'Deposit Refund Confirmation'} Cno${r.contract_no} ${r.customer_name}`.slice(0, 80), await buildEml(r, to, { subject: m.subject, html: m.html }));
      app.showToast(opened ? 'The email is open in Outlook — check it and press Send.' : 'The email was downloaded (.eml) — open it to send from Outlook.');
    } else {
      const w = window.open(`https://wa.me/${num}?text=${encodeURIComponent(m.wa)}`, '_blank', 'noopener');
      if (!w) app.showToast('Allow pop-ups for PRS — WhatsApp opens in a new tab.', true);
    }
    try { await app.call('cc_refund_request_sent', { p_request: q.id, p_via: via }); } catch (e) { /* the link works anyway */ }
    await loadReqs(r); loadHistory(r.id);
  }
  async function applyAnswer(id, action) {
    const it = inbox.items.find(x => x.id === id) || [...reqCache.values()].flat().find(x => x.id === id);
    const r = it && it.refund ? byId(it.refund.id) || it.refund : byId(currentId);
    if (action === 'apply' && it && it.answer && it.answer.choice === 'keep' && !(await confirmBox('Keep the deposit?', `The customer chose to keep the deposit of contract ${r ? r.contract_no : ''} for the next rental. The refund is put on hold with a note.`, 'Put on hold'))) return;
    try {
      const res = await app.call('cc_refund_request_apply', { p_request: id, p_action: action });
      if (res.refund) replaceRow(res.refund);
      app.showToast(action === 'apply' ? 'Applied to the refund' : 'Set aside');
      await loadInbox(); render();
      if (currentId && res.refund_id === currentId) { const fresh = byId(currentId); if (fresh) { renderRefund(fresh); loadHistory(currentId); } }
      if (document.getElementById('rfInbox')) paintInbox();
    } catch (e) { app.showToast(e.message, true); }
  }
  // ---- the 🔔: answers from customers ----
  async function loadInbox() {
    try { inbox = await app.call('cc_refund_inbox'); } catch (e) { inbox = { new: 0, items: [] }; }
    const b = pane?.querySelector('[data-rf="inbox"]'); if (b) { b.classList.toggle('has', !!inbox.new); b.innerHTML = PCRAed.mark(BELL + (inbox.new ? `<i class="dpr-badge">${inbox.new}</i>` : '')); }
    if (document.getElementById('rfInbox')) paintInbox();
  }
  function startInboxPoll() { if (inboxTimer) return; inboxTimer = setInterval(() => { if (document.visibilityState === 'visible' && pane && !pane.classList.contains('hidden')) loadInbox(); }, 90000); }
  function paintInbox() {
    const box = document.getElementById('rfInbox'); if (!box) return;
    const fresh = inbox.items.filter(x => x.status === 'answered'), old = inbox.items.filter(x => x.status !== 'answered');
    const card = x => { const r = x.refund, a = x.answer || {};
      return `<div class="dpr-ib ${x.status}"><div class="dpr-ib-h"><span class="dpr-chip ${a.choice === 'keep' ? 'amber' : a.choice === 'card' ? 'indigo' : 'green'}">${a.choice === 'keep' ? 'Keep deposit' : a.choice === 'card' ? 'Refund to card' : 'Bank details'}</span>
          <b>${esc(titleCase(r.customer_name))}</b><span class="dpr-ib-cn">CN ${esc(r.contract_no)}</span><small>${esc(new Date(x.answered_at || x.created_at).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }))}</small></div>
        <div class="dpr-ib-r">${esc(r.vehicle || '')}${r.vehicle ? ' · ' : ''}Deposit ${PCRAed.amt(esc(money(r.deposit_amount)))} · refund <b>${PCRAed.amt(esc(money(r.refund_amount)))}</b>${r.email ? ' · ' + esc(r.email) : ''}${r.mobile ? ' · +' + esc(onlyDigits(r.mobile)) : ''}</div>
        ${a.choice === 'bank' ? `<dl class="dpr-ib-acct"><dt>Account holder</dt><dd>${esc(a.holder)}</dd><dt>Bank</dt><dd>${esc(a.bank)}</dd><dt>IBAN</dt><dd class="dpr-mono">${esc(ibanFmt(a.iban))} ${ibanOk(a.iban) ? '<span class="dpr-ok">✓</span>' : ''}</dd><dt>Account no.</dt><dd class="dpr-mono">${esc(a.account || '—')}</dd></dl>`
          : `<div class="dpr-ib-r">${esc(answerText(x, r))}</div>`}
        ${a.note ? `<div class="dpr-ib-note">“${esc(a.note)}”</div>` : ''}
        ${x.status === 'answered' ? `<div class="dpr-qb"><button type="button" class="sp-btn sp-btn-primary" data-ib-apply="${x.id}" ${can.edit ? '' : 'disabled'}>${a.choice === 'keep' ? 'Apply: keep (on hold)' : 'Apply to the refund'}</button><button type="button" class="sp-btn" data-ib-open="${r.id}">Open refund</button><button type="button" class="sp-btn" data-ib-dismiss="${x.id}" ${can.edit ? '' : 'disabled'}>Set aside</button></div>`
          : `<div class="dpr-ib-r"><span class="dpr-chip ${x.status === 'applied' ? 'teal' : 'slate'}">${x.status === 'applied' ? 'Applied' : 'Set aside'}</span> by ${esc(x.handled_by || '')} · <a href="#" data-ib-open="${r.id}">open refund</a></div>`}</div>`; };
    box.querySelector('.dpr-ib-list').innerHTML = PCRAed.mark((fresh.length ? fresh.map(card).join('') : '<p class="dpr-help">No new answer from customers.</p>') + (old.length ? `<h5>Handled in the last 14 days</h5>${old.map(card).join('')}` : ''));
  }
  function openInbox() {
    let box = document.getElementById('rfInbox');
    if (box) { box.remove(); return; }
    box = document.createElement('div'); box.id = 'rfInbox'; box.className = 'dpr-inbox';
    box.innerHTML = PCRAed.mark(`<div class="dpr-ib-top"><b>${BELL} Customer answers</b><small>Bank details and refund / keep confirmations sent from the secure page</small><button type="button" class="sp-btn" data-ib-close>✕</button></div><div class="dpr-ib-list"></div>`);
    (document.querySelector('.cc-root.cc-workspace') || document.body).appendChild(box); paintInbox(); loadInbox();   // inside .cc-root: the refund styles apply
    box.addEventListener('click', e => {
      if (e.target.closest('[data-ib-close]')) { box.remove(); return; }
      const ap = e.target.closest('[data-ib-apply]'); if (ap) return applyAnswer(+ap.dataset.ibApply, 'apply');
      const di = e.target.closest('[data-ib-dismiss]'); if (di) return applyAnswer(+di.dataset.ibDismiss, 'dismiss');
      const op = e.target.closest('[data-ib-open]'); if (op) { e.preventDefault(); box.remove(); panelTab = { id: +op.dataset.ibOpen, key: 'to' }; open(+op.dataset.ibOpen); }
    });
  }

  // ---- events ----------------------------------------------------------------------------------
  pane?.addEventListener('click', event => {
    const st = event.target.closest('[data-stage]');
    if (st) { stage = st.dataset.stage; render(); return; }
    const a = event.target.closest('[data-rf]')?.dataset.rf;
    if (a === 'bankfile') openBankFile();
    if (a === 'linkfile') openBankFile(null, 'link');
    if (a === 'match') matchBank();
    if (a === 'dates') askDates(dates).then(async n => { if (n) await load('autofill'); });
    if (a === 'moves') askMoves(moves, 'dup').then(async n => { if (n) { await load('autofill'); reconcile(true); } });
    if (a === 'helper') openHelper();
    if (a === 'inbox') openInbox();
    if (a === 'retry') { pane.innerHTML = PCRAed.mark(loadingSkel()); load(true); }
  });
  pane?.addEventListener('change', event => { if (event.target.id === 'rfFile' && event.target.files[0]) { importFile(event.target.files[0]); event.target.value = ''; } });
  panelFoot?.addEventListener('click', event => {
    const st = event.target.closest('[data-status]');
    if (st) { event.target.closest('.dd')?.classList.remove('open'); setStatus(st.dataset.status); return; }
    if (event.target.closest('[data-close-panel]')) { panel.close(); return; }
    const ow = event.target.closest('[data-owe]');
    if (ow) { event.target.closest('.dd')?.classList.remove('open'); const r = byId(currentId); const [k, via] = ow.dataset.owe.split('|'); if (r) sendOwe(r, k, via); return; }
    const a = event.target.closest('[data-rf]')?.dataset.rf;
    if (!a) return;
    if (a === 'moremenu' || a === 'owemenu') { panelFoot.querySelectorAll('.dd.open').forEach(d => { if (d !== event.target.closest('.dd')) d.classList.remove('open'); }); event.target.closest('.dd')?.classList.toggle('open'); return; }
    if (a === 'downloadbank') downloadBankFile();
    else if (a === 'mailbank') downloadBankFile(true);
    else if (a === 'applyreview') applyReview();
    else if (a === 'confirmmatch') confirmMatch();
    else if (a === 'savesettings') saveSettings();
    else footAction(a);
  });
  panelBody?.addEventListener('click', event => { if (event.target.closest('[data-rf="pinghelper"]')) paintHelper(); });
  document.getElementById('closeRefundPanel')?.addEventListener('click', () => panel.close());
  panel?.addEventListener('close', () => { currentId = null; panelBody.onclick = null; panelBody.onchange = null; });

  return {
    show() { render(); (loaded ? load(true) : loading || Promise.resolve()).then(() => { if (rows.length) reconcile(); }); loadInbox(); startInboxPoll(); },
    // v103: #refunds/<id> — open one refund (home page notifications / global search)
    async openId(id) {
      for (let k = 0; k < 60 && !loaded; k++) { if (loading) { try { await loading; } catch (e) { /* */ } } else await new Promise(r => setTimeout(r, 150)); }
      if (!byId(Number(id))) { try { await load(true); } catch (e) { /* */ } }
      if (byId(Number(id))) return open(Number(id));
      app.showToast('That deposit refund is not in the list (it may be cancelled).', true);
    },
    // a report was imported / saved somewhere else: look again next time (and now, if the page is open)
    invalidate() { lastReconcile = 0; if (loaded && pane && !pane.classList.contains('hidden')) reconcile(true); },
    hide() {},
    refresh: () => load(true),
    open,
    // used by tests / other modules
    _rows: () => rows, emailParts, buildEml, whatsappText, reconcile, requestMail, loadInbox
  };
}
