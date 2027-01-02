/*
 * Restore from Excel backup (administrator).
 *
 * Reads the workbook made by "⬇ Excel → Full workbook" — from this Collection
 * Center or from the old Expense Vault — and adds its rows to this workspace:
 *
 *   Cash Vault     → daily denomination counts (one per date; dates already here are skipped)
 *   Expenses       → expense rows   (rows already here are skipped)
 *   Received       → received rows  (rows already here are skipped)
 *   Refunds        → card refund records (same ARN + auth + amount + card is skipped)
 *   Collections    → saved daily reconciliation totals for Reports (dates already here are skipped)
 *   Staff Balance  → staff members and their entries (newer backups only)
 *
 * Nothing that already exists is changed or deleted, so the same file can be
 * restored twice without creating duplicates. Restored Expenses/Received rows
 * are marked as imported: rows dated before the 3-day edit window are locked,
 * exactly like imported entries.
 */

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const keyOf = label => String(label ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const pad = n => String(n).padStart(2, '0');
const money = n => (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = iso => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');
const CHUNK = 200;

function isoDate(value) {
  if (value == null || value === '') return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  if (typeof value === 'number' && Number.isFinite(value)) {
    const ms = Date.UTC(1899, 11, 30) + Math.round(value) * 86400000;
    const d = new Date(ms);
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  }
  const s = String(value).trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/.exec(s);
  if (m) return `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
  return null;
}

// "27/11/2026, 17:22:37" (en-GB, Dubai time) → ISO timestamp
function isoDateTime(value) {
  if (value == null || value === '') return null;
  if (typeof value === 'number') { const d = isoDate(value); return d ? `${d}T00:00:00+04:00` : null; }
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(String(value).trim());
  if (m) return `${m[3]}-${pad(m[2])}-${pad(m[1])}T${pad(m[4])}:${m[5]}:${m[6] || '00'}+04:00`;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

const num = value => {
  if (value == null || value === '') return 0;
  const n = typeof value === 'number' ? value : Number(String(value).replace(/,/g, '').trim());
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
};
const text = value => (value == null ? '' : String(value).trim());
const cents = value => Math.round(num(value) * 100);

// v121: the "Cash Vault" sheet of an Excel export as daily counts (also used by Cash Vault → Check dates)
export function readCashSheet(XLSX, wb, columns, quantityFields) {
  const real = wb.SheetNames.find(n => n.trim().toLowerCase() === 'cash vault'); if (!real) return null;
  const matrix = XLSX.utils.sheet_to_json(wb.Sheets[real], { header: 1, raw: true, defval: null, blankrows: false }); if (!matrix.length) return [];
  const head = matrix[0].map(keyOf), at = field => head.indexOf(keyOf(columns.find(c => c.field === field)?.label));
  return matrix.slice(1).map(r => { const rec = { count_date: isoDate(r[at('count_date')]) }; quantityFields.forEach(f => { rec[f] = Math.max(0, Math.round(num(r[at(f)]))); }); return rec; }).filter(r => r.count_date);
}

export function createRestore(app) {
  const panel = document.getElementById('restorePanel');
  const body = document.getElementById('restoreBody');
  const foot = document.getElementById('restoreFooter');
  const sub = document.getElementById('restoreSub');
  let state = null;

  const SHEETS = [
    { id: 'cash', sheet: 'cash vault', label: 'Cash Vault counts', table: 'cash_vault_counts', section: 'cash_vault' },
    { id: 'expenses', sheet: 'expenses', label: 'Expenses', table: 'expense_records', section: 'expenses' },
    { id: 'received', sheet: 'received', label: 'Received', table: 'received_records', section: 'received' },
    { id: 'staff', sheet: 'staff balance', label: 'Staff Balance', table: 'staff_balance_transactions', section: 'cash_vault' },
    { id: 'refunds', sheet: 'refunds', label: 'Card refunds', table: 'card_refunds', section: 'expenses' },
    { id: 'collections', sheet: 'collections', label: 'Daily reconciliations', table: 'collection_reports', section: 'received' }
  ];

  // ---------- reading the workbook ----------
  function sheetRows(XLSX, wb, name) {
    const real = wb.SheetNames.find(n => n.trim().toLowerCase() === name);
    if (!real) return null;
    const matrix = XLSX.utils.sheet_to_json(wb.Sheets[real], { header: 1, raw: true, defval: null, blankrows: false });
    if (!matrix.length) return [];
    const head = matrix[0].map(keyOf);
    return matrix.slice(1).filter(r => r.some(v => v != null && String(v).trim() !== ''))
      .map(r => { const o = {}; head.forEach((k, i) => { if (k) o[k] = r[i]; }); return o; });
  }

  function parse(XLSX, wb) {
    const C = app.columns;
    const out = {};
    const fieldRow = (raw, columns) => {
      const row = {};
      columns.forEach(col => { row[col.field] = raw[keyOf(col.label)]; });
      return row;
    };
    let rows = sheetRows(XLSX, wb, 'cash vault');
    if (rows) out.cash = rows.map(r => fieldRow(r, C.cash)).map(r => {
      const rec = { count_date: isoDate(r.count_date) };
      app.quantityFields.forEach(f => { rec[f] = Math.max(0, Math.round(num(r[f]))); });
      return rec;
    }).filter(r => r.count_date);

    const ledger = (columns, amountFields, extra) => r0 => {
      const r = fieldRow(r0, columns);
      const rec = { entry_date: isoDate(r.entry_date) };
      extra(rec, r);
      amountFields.forEach(f => { rec[f] = num(r[f]); });
      rec.transaction_type = text(r.transaction_type) || 'Cash';
      rec.is_imported = true;
      return rec;
    };
    rows = sheetRows(XLSX, wb, 'expenses');
    if (rows) out.expenses = rows.map(ledger(C.expenses, app.amountFields.expenses, (rec, r) => {
      rec.supplier = text(r.supplier); rec.trn_number = text(r.trn_number) || '---'; rec.spent_by = text(r.spent_by); rec.invoice_number = text(r.invoice_number);
    })).filter(r => r.entry_date);
    rows = sheetRows(XLSX, wb, 'received');
    if (rows) out.received = rows.map(ledger(C.received, app.amountFields.received, (rec, r) => {
      rec.name = text(r.name); rec.merchant = text(r.merchant);
    })).filter(r => r.entry_date);

    rows = sheetRows(XLSX, wb, 'staff balance');
    if (rows) out.staff = rows.map(r => ({ date: isoDate(r.date), staff: text(r.staff || r.name), amount: num(r.amount), note: text(r.note) })).filter(r => r.date && r.staff);

    rows = sheetRows(XLSX, wb, 'refunds');
    if (rows) out.refunds = rows.map(r => {
      const card = text(r.card);
      const m = /^(.*?)\s*\*{2,}\s*(\d{4})$/.exec(card);
      return {
        refund_date: isoDate(r.refunddate), original_date: isoDate(r.originaldate), txn_type: text(r.type) || 'REFUNDS',
        card_number: '', card_brand: m ? m[1].trim() : card, card_last4: m ? m[2] : '',
        customer_name: text(r.customer), contract_no: text(r.contract), amount: Math.abs(num(r.amount)),
        fee_returned: num(r.feereturned), net_amount: num(r.neteffect), arn: text(r.arn), auth_code: text(r.auth),
        customer_email: text(r.email), customer_phone: text(r.phone).slice(0, 40),
        emailed_at: isoDateTime(r.emailed), whatsapp_at: isoDateTime(r.whatsapp), source_file: 'Restored from backup'
      };
    }).filter(r => r.refund_date);

    rows = sheetRows(XLSX, wb, 'collections');
    if (rows) out.collections = rows.map(r => {
      const has = k => r[k] != null && String(r[k]).trim() !== '';
      const t = { restored: true };
      const set = (key, col) => { if (has(col)) t[key] = cents(r[col]); };
      set('nonCash', 'caryaatinoncash'); set('link', 'link'); set('linkReport', 'linkreport'); set('pos', 'cardpos');
      set('posReport', 'bankposreport'); set('bank', 'banktransfer'); set('cash', 'cashcaryaati'); set('linkFees', 'linkfees');
      set('posFees', 'posfees'); set('refunds', 'refunds'); set('linkNet', 'linknet'); set('posNet', 'banknetpayable');
      if (t.link != null && t.linkReport != null) t.linkDiff = t.link - t.linkReport;
      if (t.pos != null && t.posReport != null) t.posDiff = t.pos - t.posReport;
      return { report_date: isoDate(r.date), totals: t, snapshot: { restored: true }, files: ['Restored from backup'], entries_added: Math.round(num(r.entriesadded)) };
    }).filter(r => r.report_date);
    return out;
  }

  // ---------- what is already in the database ----------
  async function fetchAll(table, columns, order) {
    const all = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await app.backend.from(table).select(columns).order(order).range(from, from + 999);
      if (error) throw error;
      all.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    return all;
  }

  const fp = {
    cash: r => r.count_date,
    expenses: r => [r.entry_date, text(r.supplier), text(r.trn_number) || '---', text(r.spent_by), text(r.invoice_number), r.transaction_type || 'Cash',
      ...app.amountFields.expenses.map(f => cents(r[f]))].join('|'),
    received: r => [r.entry_date, text(r.name), text(r.merchant), r.transaction_type || 'Cash', ...app.amountFields.received.map(f => cents(r[f]))].join('|'),
    refunds: r => [text(r.arn), text(r.auth_code), cents(r.amount), text(r.card_last4)].join('|'),
    collections: r => r.report_date,
    staff: r => [text(r.staff).toLowerCase().replace(/\s+/g, ' '), String(r.date).slice(0, 10), cents(r.amount), text(r.note)].join('|')
  };

  // Marks file rows already present (counting duplicates: two identical rows in the file and one in the database → one is added)
  function markExisting(fileRows, dbRows, key) {
    const have = new Map();
    dbRows.forEach(r => { const k = key(r); have.set(k, (have.get(k) || 0) + 1); });
    fileRows.forEach(r => {
      const k = key(r); const n = have.get(k) || 0;
      r._exists = n > 0;
      if (n > 0) have.set(k, n - 1);
    });
  }

  async function analyse(file) {
    const XLSX = await app.loadXLSX();
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: false });
    const data = parse(XLSX, wb);
    const found = SHEETS.filter(s => data[s.id]);
    if (!found.length) throw new Error('This file has no Cash Vault, Expenses, Received, Refunds, Collections or Staff Balance sheet. Choose the workbook downloaded with ⬇ Excel → Full workbook.');
    const db = {};
    await Promise.all(found.map(async s => {
      if (s.id === 'staff') {
        // staff entries already here: same staff name, date, amount and note
        const [tx, people] = await Promise.all([fetchAll('staff_balance_transactions', 'person_id, txn_date, amount, note', 'txn_date'), fetchAll('cash_people', 'id, name', 'name')]);
        const names = new Map(people.map(p => [p.id, p.name]));
        markExisting(data.staff, tx.map(t => ({ staff: names.get(t.person_id) || '', date: t.txn_date, amount: t.amount, note: t.note })), fp.staff);
        return;
      }
      const cols = { cash: 'count_date', expenses: '*', received: '*', refunds: 'arn, auth_code, amount, card_last4', collections: 'report_date' }[s.id];
      const order = { cash: 'count_date', expenses: 'entry_date', received: 'entry_date', refunds: 'refund_date', collections: 'report_date' }[s.id];
      db[s.id] = await fetchAll(s.table, cols, order);
      markExisting(data[s.id], db[s.id], fp[s.id]);
    }));
    // payment types used by the file
    const types = new Map();
    (data.expenses || []).forEach(r => { const t = types.get(r.transaction_type) || { exp: false, rec: false }; t.exp = true; types.set(r.transaction_type, t); });
    (data.received || []).forEach(r => { const t = types.get(r.transaction_type) || { exp: false, rec: false }; t.rec = true; types.set(r.transaction_type, t); });
    const known = new Map(app.getPaymentTypes().map(t => [t.name.toLowerCase(), t]));
    const typeWork = [...types.entries()].map(([name, use]) => {
      const t = known.get(name.toLowerCase());
      if (!t) return { name, create: true, use };
      const enable = { };
      if (use.exp && !t.use_in_expenses) enable.use_in_expenses = true;
      if (use.rec && !t.use_in_received) enable.use_in_received = true;
      // keep the exact spelling of the existing type
      [...(data.expenses || []), ...(data.received || [])].forEach(r => { if (r.transaction_type.toLowerCase() === name.toLowerCase()) r.transaction_type = t.name; });
      return Object.keys(enable).length ? { name: t.name, enable } : null;
    }).filter(Boolean);
    state = { file, data, found, typeWork, pick: Object.fromEntries(found.map(s => [s.id, true])), phase: 'review', log: [] };
  }

  // ---------- rendering ----------
  function range(rows, key) {
    const ds = rows.map(r => r[key]).filter(Boolean).sort();
    return ds.length ? `${dmy(ds[0])} – ${dmy(ds[ds.length - 1])}` : '';
  }
  function sheetStats(s) {
    const rows = state.data[s.id] || [];
    const existing = rows.filter(r => r._exists).length;
    const dateKey = { cash: 'count_date', expenses: 'entry_date', received: 'entry_date', staff: 'date', refunds: 'refund_date', collections: 'report_date' }[s.id];
    let amount = '';
    if (s.id === 'expenses' || s.id === 'received') {
      const fields = app.amountFields[s.id];
      amount = `AED ${money(rows.filter(r => !r._exists).reduce((a, r) => a + fields.reduce((b, f) => b + num(r[f]), 0), 0))}`;
    }
    return { total: rows.length, existing, add: rows.length - existing, period: range(rows, dateKey), amount };
  }

  function render() {
    foot.innerHTML = '';
    if (!state || state.phase === 'pick') {
      sub.textContent = 'Excel backup → this workspace';
      body.innerHTML = PCRAed.mark(`
        <div class="ri-drop" data-role="drop">
          <input type="file" accept=".xlsx,.xls" data-role="file" hidden>
          <p class="ri-drop-title">Drop the Excel backup here</p>
          <p class="muted ri-drop-sub">The workbook from ⬇ Excel → Full workbook — of this Collection Center or of the old Expense Vault</p>
          <button class="sp-btn" type="button" data-action="choose">Choose file…</button>
        </div>
        ${state?.error ? `<p class="sp-message">${esc(state.error)}</p>` : ''}
        <div class="sp-toolbar ap-tight"><span class="sp-section-label">WHAT IS RESTORED</span></div>
        <ul class="rs-list">
          <li><b>Cash Vault, Expenses, Received</b> — every row, in the same order.</li>
          <li><b>Card refunds</b> and the <b>daily reconciliation totals</b> used by Reports.</li>
          <li><b>Staff Balance</b> — included in backups made from now on.</li>
          <li>Rows that are already here are <b>skipped</b>: nothing is changed or deleted, so restoring the same file twice is safe.</li>
        </ul>`);
      return;
    }
    if (state.phase === 'loading') { body.innerHTML = '<p class="muted sp-empty">Reading the workbook and checking what is already here…</p>'; return; }
    if (state.phase === 'review') {
      sub.textContent = state.file.name;
      const staffMissing = !state.data.staff;
      body.innerHTML = PCRAed.mark(`
        <div class="sp-toolbar ap-tight"><span class="sp-section-label">SHEETS IN THIS FILE</span></div>
        <div class="rs-sheets">
          ${state.found.map(s => {
            const st = sheetStats(s);
            const allowed = app.canEdit(s.section) && (s.id !== 'staff' || app.isOwner());
            return `<label class="rs-sheet ${allowed ? '' : 'rs-off'}">
              <input type="checkbox" data-sheet="${s.id}" ${state.pick[s.id] && allowed && st.add ? 'checked' : ''} ${allowed && st.add ? '' : 'disabled'}>
              <span class="rs-main"><strong>${esc(s.label)}</strong><small>${st.period ? esc(st.period) + ' · ' : ''}${st.total} in file · ${st.existing} already here</small></span>
              <span class="rs-add">${st.add ? `<b>+${st.add}</b>${st.amount ? `<small>${esc(st.amount)}</small>` : ''}` : '<small>nothing new</small>'}</span>
            </label>`;
          }).join('')}
        </div>
        ${state.typeWork.length ? `<div class="sp-toolbar ap-tight"><span class="sp-section-label">PAYMENT TYPES</span></div>
          <p class="sp-help">${state.typeWork.map(t => t.create ? `<b>${esc(t.name)}</b> will be added` : `<b>${esc(t.name)}</b> will be enabled for ${[t.enable.use_in_expenses ? 'Expenses' : '', t.enable.use_in_received ? 'Received' : ''].filter(Boolean).join(' and ')}`).join(' · ')} (used by the restored rows; not counted as cash — change in Settings → Payment types).</p>` : ''}
        ${staffMissing ? `<p class="ap-note ap-note-warn">This file has no <b>Staff Balance</b> sheet (older Expense Vault backups did not include it). After restoring, add each staff member's current balance in Cash Vault → Staff Balance → + Add New.</p>` : ''}
        <p class="sp-help">Restored Expenses and Received rows are marked as imported.</p>`);
      foot.innerHTML = PCRAed.mark(`<span class="ri-summary">${state.found.filter(s => state.pick[s.id]).length} sheet(s) selected</span><span class="ri-message"></span>
        <div class="sp-actions"><button class="sp-btn" type="button" data-action="reset">Choose another file</button><button class="sp-btn sp-btn-primary" type="button" data-action="restore">Restore</button></div>`);
      return;
    }
    if (state.phase === 'running' || state.phase === 'done') {
      body.innerHTML = PCRAed.mark(`<div class="rs-log">${state.log.map(l => `<div class="rs-step ${l.state}"><span class="rs-dot"></span><span><strong>${esc(l.label)}</strong><small>${esc(l.text || '')}</small></span></div>`).join('')}</div>
        ${state.phase === 'done' ? `<p class="sp-message ${state.failed ? '' : 'ok'}">${state.failed ? 'Some rows could not be restored — see above. Rows that were restored stay; you can run the restore again to retry the rest.' : 'Restore complete.'}</p>` : ''}`);
      foot.innerHTML = PCRAed.mark(state.phase === 'done' ? `<span class="ri-summary"></span><span class="ri-message"></span><div class="sp-actions"><button class="sp-btn sp-btn-primary" type="button" data-action="reload">Open the restored data</button></div>` : '');
    }
  }

  // ---------- writing ----------
  async function insertChunks(step, table, rows) {
    let done = 0;
    for (let i = 0; i < rows.length; i += CHUNK) {
      const chunk = rows.slice(i, i + CHUNK).map(r => { const o = { ...r }; delete o._exists; return o; });
      const { error } = await app.backend.from(table).insert(chunk);
      if (error) throw new Error(`${error.message}${done ? ` (after ${done} rows)` : ''}`);
      done += chunk.length;
      step.text = `${done} of ${rows.length}`;
      render();
    }
    return done;
  }

  async function runRestore() {
    const picked = state.found.filter(s => state.pick[s.id] && app.canEdit(s.section));
    state.phase = 'running'; state.failed = false; state.log = [];
    const summary = {};
    const step = label => { const s = { label, state: 'run', text: '' }; state.log.push(s); render(); return s; };
    try {
      if (state.typeWork.length && (picked.some(s => s.id === 'expenses' || s.id === 'received'))) {
        const s = step('Payment types');
        if (!app.isOwner()) throw new Error('Only an administrator can add payment types.');
        for (const t of state.typeWork) {
          const res = t.create
            ? await app.backend.from('payment_types').insert({ name: t.name, counts_as_cash: false, use_in_expenses: !!t.use.exp, use_in_received: !!t.use.rec, sort_order: 50 })
            : await app.backend.from('payment_types').update(t.enable).eq('name', t.name);
          if (res.error) throw new Error(`${t.name}: ${res.error.message}`);
        }
        s.state = 'ok'; s.text = state.typeWork.map(t => t.name).join(', ');
        await app.reloadPaymentTypes();
      }
    } catch (error) { state.log[state.log.length - 1].state = 'err'; state.log[state.log.length - 1].text = error.message; state.failed = true; }

    for (const sheet of picked) {
      const rows = (state.data[sheet.id] || []).filter(r => !r._exists);
      const s = step(sheet.label);
      if (!rows.length) { s.state = 'ok'; s.text = 'Nothing new'; continue; }
      try {
        if (sheet.id === 'staff') {
          const { data, error } = await app.backend.rpc('restore_staff', { p_rows: rows });
          if (error) throw new Error(error.message);
          s.text = `${data.added} entries added${data.people_created ? `, ${data.people_created} staff created` : ''}${data.skipped ? `, ${data.skipped} already here` : ''}`;
          summary.staff = data.added;
        } else {
          const n = await insertChunks(s, sheet.table, rows);
          s.text = `${n} added`;
          summary[sheet.id] = n;
        }
        s.state = 'ok';
      } catch (error) {
        s.state = 'err'; s.text = error.message; state.failed = true;
        summary[sheet.id + '_error'] = error.message.slice(0, 200);
      }
      render();
    }
    try { await app.backend.rpc('log_restore', { p_file: state.file.name, p_summary: summary }); } catch (_) { /* log is best effort */ }
    state.phase = 'done';
    render();
    app.showToast(state.failed ? 'Restore finished with errors — see the panel.' : 'Backup restored.', state.failed);
  }

  async function pickFile(file) {
    if (!file) return;
    if (!/\.xlsx?$/i.test(file.name)) { state = { phase: 'pick', error: 'Choose an Excel file (.xlsx).' }; render(); return; }
    state = { phase: 'loading' }; render();
    try { await analyse(file); } catch (error) { state = { phase: 'pick', error: error.message || String(error) }; }
    render();
  }

  body.addEventListener('click', event => {
    const button = event.target.closest('[data-action]');
    if (button?.dataset.action === 'choose') body.querySelector('[data-role="file"]').click();
  });
  body.addEventListener('change', event => {
    if (event.target.matches('[data-role="file"]')) { pickFile(event.target.files[0]); event.target.value = ''; }
    const box = event.target.closest('[data-sheet]');
    if (box && state) { state.pick[box.dataset.sheet] = box.checked; const s = foot.querySelector('.ri-summary'); if (s) s.textContent = `${state.found.filter(x => state.pick[x.id]).length} sheet(s) selected`; }
  });
  body.addEventListener('dragover', event => { if (event.target.closest('[data-role="drop"]')) { event.preventDefault(); event.target.closest('[data-role="drop"]').classList.add('dragging'); } });
  body.addEventListener('dragleave', event => { event.target.closest('[data-role="drop"]')?.classList.remove('dragging'); });
  body.addEventListener('drop', event => {
    const zone = event.target.closest('[data-role="drop"]');
    if (!zone) return;
    event.preventDefault(); zone.classList.remove('dragging');
    pickFile(event.dataTransfer.files[0]);
  });
  foot.addEventListener('click', async event => {
    const action = event.target.closest('[data-action]')?.dataset.action;
    if (action === 'reset') { state = { phase: 'pick' }; render(); }
    if (action === 'restore') {
      if (!state.found.some(s => state.pick[s.id])) { app.showToast('Tick at least one sheet.', true); return; }
      const adds = state.found.filter(s => state.pick[s.id]).map(s => `${sheetStats(s).add} ${s.label}`).join(', ');
      if (!window.confirm(`Restore from “${state.file.name}”?\n\nThis adds: ${adds}.\nRows already here are skipped; nothing is changed or deleted.`)) return;
      await app.flush();
      await runRestore();
    }
    if (action === 'reload') { panel.close(); window.location.reload(); }
  });
  document.getElementById('closeRestorePanel').addEventListener('click', () => { if (state?.phase !== 'running') panel.close(); });
  panel.addEventListener('cancel', event => { if (state?.phase === 'running') event.preventDefault(); });

  return {
    open() {
      if (!app.isOwner()) { app.showToast('Only an administrator can restore a backup.', true); return; }
      state = { phase: 'pick' };
      render();
      if (!panel.open) panel.showModal();
    }
  };
}
