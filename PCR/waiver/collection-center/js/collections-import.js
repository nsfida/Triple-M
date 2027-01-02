/*
 * Import panel → "Collections" (Received).
 *
 * Takes the day's Caryaati report (+ optional payment-link report and bank POS report),
 * shows the reconciliation, lets the user choose the Received payment type for each
 * channel (Link / Card / Bank transfer) and adds one Received entry per customer payment.
 * After adding, the reconciliation stays on screen, is saved as "last reconciliation"
 * and can be downloaded as Excel.
 */

import { reconcile, defaultLeftover, RECEIVED_COLUMN_LABELS } from './daily-reports.js?v=recon-20';

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const money = cents => (cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = iso => (iso ? iso.split('-').reverse().join('/') : '');
const SHEETJS_URL = new URL('./vendor/sheetjs/xlsx.js', import.meta.url).href;

const CHANNELS = {
  link: { label: 'Payment link', short: 'Link', guess: [/^link$/i, /payment\s*link/i, /\blink\b/i] },
  card: { label: 'Card machine (POS)', short: 'Card', guess: [/^card$/i, /^credit\s*card$/i, /^debit\s*card$/i, /card/i, /^pos$/i] },
  bank: { label: 'Bank transfer', short: 'Bank', guess: [/^bank$/i, /bank\s*transfer/i, /transfer/i, /bank/i] }
};
const STATUS = {
  matched: { label: 'Matched', css: 'ok' },
  unverified: { label: 'Not in these reports', css: 'grey' },
  unmatched: { label: 'Not found in bank / link', css: 'bad' },
  unknown: { label: 'Payment method unknown', css: 'warn' },
  imported: { label: 'Already in Received', css: 'grey' },
  resolved: { label: 'Resolved', css: 'ok' },
  small: { label: 'Matched · fils diff', css: 'warn' },
  old: { label: 'Before edit window', css: 'warn' }
};

export function createCollectionsImport(app, { section, footer }) {
  let reports = { caryaati: null, link: null, bank: null };
  let result = null;
  let include = new Map();       // entry key → ticked
  let leftover = null;           // card postings not in the added report(s): 'link' | 'card' (null = automatic)
  let chanOverride = new Map();  // entry key → channel switched by hand in the review (Card ⇄ Link)
  let filter = 'all';
  let useWorkDate = false;
  let phase = 'review';          // 'review' | 'done' | 'last'
  let snapshot = null;           // reconciliation shown in 'done' / 'last'
  let busy = false;
  let typeMap = loadTypeMap();
  let acks = {};            // exception key → { status: 'resolved' | 'ignored', note, at }
  let storedAdded = null;   // entries_added of the saved reconciliation for this date (if any)

  function loadTypeMap() {
    try { return JSON.parse(localStorage.getItem(app.storageKey('collection-types')) || '{}') || {}; } catch (_) { return {}; }
  }
  function saveTypeMap() {
    try { localStorage.setItem(app.storageKey('collection-types'), JSON.stringify(typeMap)); } catch (_) { /* private mode */ }
  }

  // ---- Data ---------------------------------------------------------------------
  function addReport(kind, report) {
    const replaced = Boolean(reports[kind]);
    reports[kind] = report;
    leftover = null;   // a new report: back to the automatic choice
    phase = 'review';
    recompute();
    return replaced;
  }

  function recompute() {
    result = reports.caryaati ? reconcile({ ...reports, leftover, tolerance: Math.round((app.matchTolerance?.() ?? 1) * 100) }) : null;
    include = new Map();
    chanOverride = new Map();
    if (result) {
      loadAcks(result.date);
      refreshStatuses(true);
    }
  }

  // ---- Resolve / ignore differences ----------------------------------------------
  const ackKey = date => app.storageKey(`recon-acks:${date}`);
  function loadAcks(date) {
    try { acks = JSON.parse(localStorage.getItem(ackKey(date)) || '{}') || {}; } catch (_) { acks = {}; }
    storedAdded = null;
    // A reconciliation saved earlier (any computer) brings its resolutions along.
    app.loadCollectionReportFor?.(date).then(saved => {
      if (!saved || !result || result.date !== date) return;
      storedAdded = saved.entries_added ?? 0;
      (saved.snapshot?.exceptions || []).forEach(item => { if (item.key && item.ack && !acks[item.key]) acks[item.key] = item.ack; });
      saveAcksLocal();
      render();
    }).catch(() => {});
  }
  function saveAcksLocal() {
    if (!result) return;
    try { localStorage.setItem(ackKey(result.date), JSON.stringify(acks)); } catch (_) { /* ignore */ }
  }
  const openErrors = () => (result ? result.exceptions.filter(item => item.severity === 'error' && !acks[item.key]) : []);
  function setAck(key, value) {
    if (value) acks[key] = value; else delete acks[key];
    saveAcksLocal();
    refreshStatuses();
    if (phase === 'done' && snapshot) { snapshot = buildSnapshot(snapshot.added); saveLast(snapshot); }
    // Keep the saved reconciliation (Reports) in step.
    if (storedAdded != null && !(result.blockers || []).length) storeReconciliation(buildSnapshot(storedAdded), storedAdded);
    render();
  }

  // v108: delete the Received rows this day's vouchers already have (imported rows only; a CSV of them is downloaded
  // first), so the day is added again from the correct reports
  async function replaceDay() {
    if (!result || busy || (result.blockers || []).length) return;
    const rows = app.importedReceivedRows(result.date, result.entries.flatMap(entry => entry.vouchers));
    if (!rows.length) return;
    const sum = rows.reduce((t, row) => t + Math.round(Number(row.total || 0) * 100), 0);
    if (!window.confirm(`Replace the ${dmy(result.date)} entries?\n\n${rows.length} imported row${rows.length === 1 ? '' : 's'} (AED ${money(sum)}) with this Caryaati report's vouchers will be deleted from Received, then you add them again from these reports.\n\nRows entered by hand and rows of other vouchers are kept. A CSV copy of the deleted rows is downloaded first.`)) return;
    busy = true; render();
    try {
      const out = await app.deleteImportedReceived(rows, `received-${result.date}-replaced`);
      refreshStatuses(true);
      app.showToast(out.failure ? out.failure : `${out.removed} row${out.removed === 1 ? '' : 's'} removed. Check the entries and add them again.`, Boolean(out.failure));
    } finally { busy = false; render(); }
  }

  // Duplicate / edit-window checks against the Received sheet as it is now.
  function refreshStatuses(resetTicks = false) {
    const existing = app.existingReceivedVouchers();
    result.entries.forEach(entry => {
      if (!entry.origChannel) entry.origChannel = entry.channel;
      entry.channel = chanOverride.get(entry.key) || entry.origChannel;
      entry.uiStatus = entry.status;
      if (entry.status === 'unmatched' && result.exceptions.some(item => item.entry === entry && acks[item.key])) entry.uiStatus = 'resolved';
      if (entry.status === 'matched' && entry.smallDiff) entry.uiStatus = 'small';
      // a voucher split over two cards / methods: only the part already in Received counts (rows saved before the
      // split existed hold the whole voucher, so they count for every part — nothing is added twice)
      if (entry.vouchers.some(voucher => entry.parts?.[voucher] && app.receivedHasPart ? app.receivedHasPart(voucher, entry.parts[voucher]) : existing.has(voucher))) entry.uiStatus = 'imported';
      if (resetTicks || !include.has(entry.key)) {
        include.set(entry.key, !['imported', 'old', 'unknown'].includes(entry.uiStatus));
      }
      if (['imported', 'old'].includes(entry.uiStatus)) include.set(entry.key, false);
    });
  }

  // entries already in Received whose bank POS match has an auth code
  // (re-import) everything the bank / link reports say about entries already in Received
  const matchesOf = entry => entry.matches?.length ? entry.matches : entry.match ? [entry.match] : [];
  const authItems = () => (result ? result.entries : []).filter(entry => entry.uiStatus === 'imported').map(entry => ({
    vouchers: entry.vouchers,
    parts: entry.parts || {},
    date: entry.date,
    cents: entry.cents,
    auths: [...new Set(matchesOf(entry).map(match => String(match?.auth || '').trim()).filter(Boolean))],
    arns: [...new Set(matchesOf(entry).map(match => String(match?.arn || '').trim()).filter(Boolean))],
    rrns: [...new Set(matchesOf(entry).filter(match => match && !match.arn).map(match => String(match?.rrn || '').trim()).filter(Boolean))],
    last4s: [...new Set(matchesOf(entry).map(match => String(match?.last4 || '').trim()).filter(Boolean))]
  }));
  const reimport = () => app.enrichReceived ? app.enrichReceived(authItems(), true) : { enriched: [], unchanged: 0, conflicts: [], unmatched: [] };
  // what this import did, for the import history
  function logThisImport(added, applied) {
    if (!app.logImport || !result) return;
    const files = ['caryaati', 'bank', 'link'].map(kind => reports[kind]?.fileName).filter(Boolean);
    const existing = result.entries.filter(entry => entry.uiStatus === 'imported').length;
    app.logImport({ kind: 'collections', files, period_from: result.date, period_to: result.date,
      counts: { entries: result.entries.length, created: added, matched: existing, enriched: applied.enriched.length, unchanged: applied.unchanged,
                conflicts: applied.conflicts.length, unmatched: applied.unmatched.length, bank: reports.bank?.txns?.length || 0, link: reports.link?.txns?.length || 0 },
      details: { enriched: applied.enriched, conflicts: applied.conflicts, unmatched: applied.unmatched } });
  }
  const ticked = () => result ? result.entries.filter(entry => include.get(entry.key) && !['imported', 'old'].includes(entry.uiStatus) && entry.channel !== 'unknown') : [];

  // Received payment type for each channel: remembered choice, else a sensible guess.
  function typeFor(channel) {
    const all = app.allTypes();
    const remembered = typeMap[channel];
    if (remembered && all.some(type => type.name === remembered)) return remembered;
    for (const pattern of CHANNELS[channel].guess) {
      const hit = all.find(type => pattern.test(type.name) && !(channel === 'card' && /link/i.test(type.name)) && !(channel === 'link' && !/link/i.test(type.name)));
      if (hit) return hit.name;
    }
    return '';
  }

  function channelsInUse() {
    return Object.keys(CHANNELS).filter(channel => ticked().some(entry => entry.channel === channel));
  }

  function typeProblems() {
    const problems = [];
    for (const channel of channelsInUse()) {
      const name = typeFor(channel);
      if (!name) problems.push(`Choose the Received type for ${CHANNELS[channel].label}.`);
      else if (app.isCashType(name)) problems.push(`“${name}” counts as cash. Choose a non-cash type for ${CHANNELS[channel].label}.`);
    }
    const used = channelsInUse();
    if (used.includes('link') && used.includes('card') && typeFor('link') && typeFor('link') === typeFor('card')) problems.push(`Payment link and Card machine are both set to “${typeFor('link')}”. Choose a different Received type for each.`);
    if (used.includes('link') && typeFor('link') && /card|pos/i.test(typeFor('link')) && !/link/i.test(typeFor('link'))) problems.push(`Payment link is set to “${typeFor('link')}”, a card type. Choose the Link type for payment links.`);
    return problems;
  }

  function merchantText(entry) {
    const cards = (entry.cards || [entry.last4]).filter(Boolean).map(last4 => `****${last4}`).join(' ') || '****----';
    const refs = (entry.refs || [entry.ref]).filter(Boolean).join(', ');
    const how = entry.channel === 'link' ? `Link ${cards}` : entry.channel === 'card' ? `POS ${cards}` : `Transfer ${refs}`.trim();
    const contracts = (entry.contracts || [entry.contract]).filter(Boolean).join('/');
    // Auth code(s) from the matched bank POS / payment-link transaction(s)
    const auths = [...new Set((entry.matches?.length ? entry.matches : entry.match ? [entry.match] : [])
      .map(match => String(match?.auth || '').trim()).filter(Boolean))];
    const auth = auths.length ? ` · Auth-${auths.join(', Auth-')}` : '';
    const matched = entry.matches?.length ? entry.matches : entry.match ? [entry.match] : [];
    const arns = [...new Set(matched.map(match => String(match?.arn || '').trim()).filter(Boolean))];
    const rrns = [...new Set(matched.filter(match => match && !match.arn).map(match => String(match?.rrn || '').trim()).filter(Boolean))];
    const vouchers = entry.vouchers.map(voucher => entry.parts?.[voucher] ? `${voucher} (part ${entry.parts[voucher]})` : voucher).join(', ');
    return `CN ${contracts} · ${how} · ${vouchers}${auth}${arns.length ? ` · ARN-${arns.join(', ARN-')}` : ''}${rrns.length ? ` · RRN-${rrns.join(', RRN-')}` : ''}`;
  }

  // ---- Snapshot (what the reconciliation report shows / saves / exports) ---------
  function buildSnapshot(addedCount = 0) {
    const entryOf = new Map(result.entries.flatMap(entry => (entry.matches?.length ? entry.matches : entry.match ? [entry.match] : []).map(match => [match, entry])));
    const cash = app.receivedCashOn(result.date);
    return {
      savedAt: new Date().toISOString(),
      date: result.date,
      files: Object.values(reports).filter(Boolean).map(report => ({ kind: report.kind, fileName: report.fileName })),
      totals: (() => {   // link / card totals follow any channel switched by hand
        const by = channel => result.entries.filter(entry => entry.channel === channel).reduce((sum, entry) => sum + entry.cents, 0);
        const t = { ...result.totals, link: by('link'), pos: by('card') };
        t.linkDiff = t.linkReport == null ? null : t.link - t.linkReport;
        t.posDiff = t.posReport == null ? null : t.pos - t.posReport;
        return t;
      })(),
      cash: { cents: result.cash.cents, vouchers: result.cash.vouchers.length, customers: result.cash.customers, sheetCents: cash.cents, sheetCount: cash.count },
      warnings: result.warnings,
      exceptions: result.exceptions.map(item => ({ key: item.key, title: item.title, detail: item.detail, severity: item.severity, cents: item.cents, ack: acks[item.key] || null })),
      counts: {
        link: reports.link?.txns.length ?? null,
        linkMatched: result.link.matched.length,
        pos: reports.bank ? reports.bank.txns.filter(txn => !txn.voided).length : null,
        posMatched: result.pos.matched.length,
        voided: result.pos.voided.length
      },
      added: addedCount,
      types: Object.fromEntries(Object.keys(CHANNELS).map(channel => [channel, typeFor(channel)])),
      entries: result.entries.map(entry => ({
        date: entry.date, name: entry.name, contract: entry.contract, vouchers: entry.vouchers, channel: entry.channel,
        status: entry.uiStatus || entry.status, cents: entry.cents, last4: entry.last4, ref: entry.ref, columns: entry.columns,
        matchRef: entry.match ? (entry.match.source === 'link' ? `Link ${entry.match.rrn}` : `POS auth ${entry.match.auth}`) : '',
        // v93: the auth code of a payment-link (or POS) payment, when the row has exactly one
        auth: (auths => (auths.length === 1 ? auths[0] : ''))([...new Set(matchesOf(entry).map(match => String(match?.auth || '').trim()).filter(Boolean))]),
        notes: entry.notes, added: Boolean(entry.added), split: Boolean(entry.split)
      })),
      bank: reports.bank ? reports.bank.txns.map(txn => ({
        date: txn.date, card: txn.cardNo, type: txn.type, auth: txn.auth, arn: txn.arn, cents: txn.cents, netCents: txn.netCents,
        status: txn.voided ? 'voided' : entryOf.has(txn) ? 'matched' : 'unmatched',
        name: entryOf.get(txn)?.name || '', contract: entryOf.get(txn)?.contract || ''
      })) : [],
      // v105: the refunds of the bank POS report AND of the payment-link report (source 'link'), each with what the bank /
      // provider really took (net)
      refunds: [...(result.refunds || []), ...(result.linkRefunds || [])].map(txn => ({ originalDate: txn.originalDate || txn.date, card: txn.cardNo, type: txn.type, source: txn.source === 'link' ? 'link' : 'pos',
        arn: txn.arn, auth: txn.auth, cents: -txn.cents, feeCents: -(txn.feeCents || 0), netCents: txn.netCents })),
      link: reports.link ? reports.link.txns.map(txn => ({
        date: txn.date, order: txn.order, card: txn.cardNo, rrn: txn.rrn, auth: txn.auth || '', arn: txn.arn || '', cents: txn.cents, netCents: txn.netCents,
        status: entryOf.has(txn) ? 'matched' : 'unmatched', name: entryOf.get(txn)?.name || '', contract: entryOf.get(txn)?.contract || txn.contract
      })) : []
    };
  }

  // Stored in the database (collection_reports) so Reports can show fees and settlements.
  async function storeReconciliation(snap, added) {
    if (!app.saveCollectionReport || !snap?.date) return false;
    const { entries, bank, link, ...rest } = snap;
    try {
      return await app.saveCollectionReport({
        report_date: snap.date,
        totals: { ...snap.totals, cashSheet: snap.cash.sheetCents, cashCount: snap.cash.vouchers, linkCount: snap.counts.link, linkMatched: snap.counts.linkMatched, posCount: snap.counts.pos, posMatched: snap.counts.posMatched, exceptions: snap.exceptions.filter(item => item.severity === 'error' && !item.ack).length, resolved: snap.exceptions.filter(item => item.ack).length, smallCount: snap.exceptions.filter(item => item.severity === 'small').length, version: 2 },
        snapshot: { ...rest, entries, bank, link },
        files: snap.files.map(file => file.fileName),
        entries_added: added
      });
    } catch (error) {
      app.showToast(`The reconciliation could not be saved: ${error?.message || error}`, true);
      return false;
    }
  }

  function saveLast(snap) {
    try { localStorage.setItem(app.storageKey('last-reconciliation'), JSON.stringify(snap)); } catch (_) { /* too large / private */ }
  }

  function readLast() {
    try { return JSON.parse(localStorage.getItem(app.storageKey('last-reconciliation')) || 'null'); } catch (_) { return null; }
  }

  // ---- Rendering ------------------------------------------------------------------
  // Red: differences still to resolve. Yellow: only fils differences or resolved/ignored ones.
  function statusPill(snap) {
    const open = snap.exceptions.filter(item => item.severity === 'error' && !item.ack).length;
    const small = snap.exceptions.filter(item => item.severity === 'small').length;
    const resolved = snap.exceptions.filter(item => item.ack).length;
    if (open) return `<span class="rc-pill bad">${open} to resolve</span>`;
    if (small || resolved) return `<span class="rc-pill warn">Matched · ${[small && `${small} small`, resolved && `${resolved} resolved`].filter(Boolean).join(' · ')}</span>`;
    if (snap.totals.linkReport != null && snap.totals.posReport != null) return '<span class="rc-pill ok">All matched</span>';
    return '<span class="rc-pill grey">Partly checked</span>';
  }

  function diffCell(diff, snap) {
    if (diff == null) return '<td class="num muted">—</td>';
    if (diff === 0) return '<td class="num rc-ok">✓ 0.00</td>';
    const open = snap ? snap.exceptions.some(item => item.severity === 'error' && !item.ack) : true;
    const tolerance = snap?.totals?.tolerance ?? 100;
    const small = !open || Math.abs(diff) <= tolerance;
    return `<td class="num ${small ? 'rc-warn' : 'rc-bad'}" title="${small ? 'Small or resolved difference' : 'Difference to resolve'}">AED ${diff > 0 ? '+' : '−'}${money(Math.abs(diff))}</td>`;
  }

  function exceptionHtml(item, editable) {
    const ack = item.ack;
    const tone = ack ? 'acked' : item.severity;
    const label = { error: 'Difference', small: 'Fils difference', warn: 'Check', info: 'Info' }[item.severity] || '';
    return `<div class="rc-ex ${tone}">
      <div class="rc-ex-text"><span><em class="rc-ex-tag">${ack ? (ack.status === 'resolved' ? 'Resolved' : 'Ignored') : label}</em>${escapeHtml(item.title)}</span><small>${escapeHtml(item.detail)}</small>
        ${ack ? `<small class="rc-ack-note">${ack.status === 'resolved' ? '✓ Resolved' : 'Ignored'}${ack.note ? `: ${escapeHtml(ack.note)}` : ''}${ack.by ? ` · ${escapeHtml(ack.by)}` : ''} · ${escapeHtml(new Date(ack.at).toLocaleString('en-GB'))}</small>` : ''}</div>
      ${editable && item.key && (item.severity === 'error' || item.severity === 'warn' || ack) ? `<div class="rc-ex-actions">${ack
        ? `<button type="button" class="rc-act" data-ack-undo="${escapeHtml(item.key)}">Undo</button>`
        : `<button type="button" class="rc-act resolve" data-ack-resolve="${escapeHtml(item.key)}" title="Mark as resolved (e.g. corrected manually in Caryaati) with a note">✓ Resolve</button><button type="button" class="rc-act" data-ack-ignore="${escapeHtml(item.key)}" title="Ignore this difference">Ignore</button>`}</div>` : ''}
    </div>`;
  }

  function reconciliationHtml(snap) {
    const t = snap.totals;
    const cashDiff = snap.cash.sheetCents - snap.cash.cents;
    const settlement = (t.linkNet ?? 0) - (t.linkRefundsNet || 0) + (t.posNet ?? 0);   // v105: link refunds come out of the link payout
    const reportSum = t.linkReport != null && t.posReport != null ? t.linkReport + t.posReport + t.bank : null;
    return `
      <div class="rc-card">
        <div class="rc-head"><div><strong>Collections · ${escapeHtml(dmy(snap.date))}</strong><small>${snap.files.map(file => escapeHtml(file.fileName)).join(' · ')}</small></div>${statusPill(snap)}</div>
        <table class="rc-table">
          <thead><tr><th>Channel</th><th class="num">Caryaati</th><th class="num">Report</th><th class="num">Diff</th></tr></thead>
          <tbody>
            <tr><td>Payment link<small>${snap.counts.link == null ? 'link report not uploaded' : `${snap.counts.linkMatched} of ${snap.counts.link} payments identified`}</small></td><td class="num">AED ${money(t.link)}</td><td class="num">${t.linkReport == null ? '—' : 'AED ' + money(t.linkReport)}</td>${diffCell(t.linkDiff, snap)}</tr>
            <tr><td>Card machine (POS)<small>${snap.counts.pos == null ? 'bank report not uploaded' : `${snap.counts.posMatched} of ${snap.counts.pos} transactions matched${snap.counts.voided ? ` · ${snap.counts.voided} voided` : ''}`}</small></td><td class="num">AED ${money(t.pos)}</td><td class="num">${t.posReport == null ? '—' : 'AED ' + money(t.posReport)}</td>${diffCell(t.posDiff, snap)}</tr>
            <tr><td>Bank transfer<small>not in these reports: check the bank statement</small></td><td class="num">AED ${money(t.bank)}</td><td class="num muted">—</td><td class="num muted">—</td></tr>
            ${t.unknown ? `<tr><td>Unknown method</td><td class="num">AED ${money(t.unknown)}</td><td class="num muted">—</td><td class="num muted">—</td></tr>` : ''}
            <tr class="rc-total"><td>Total non-cash<small>link + POS + bank transfer</small></td><td class="num">AED ${money(t.nonCash)}</td><td class="num">${reportSum == null ? '—' : 'AED ' + money(reportSum)}</td>${diffCell(reportSum == null ? null : t.nonCash - reportSum, snap)}</tr>
          </tbody>
        </table>
        <div class="rc-grid">
          <div><span>Cash in Caryaati</span><strong>AED ${money(snap.cash.cents)}</strong><small>not imported · entered manually</small></div>
          <div class="${cashDiff === 0 ? 'ok' : 'warn'}"><span>Cash in Received ${escapeHtml(dmy(snap.date))}</span><strong>AED ${money(snap.cash.sheetCents)}</strong><small>${cashDiff === 0 ? '✓ matches Caryaati' : `AED ${cashDiff > 0 ? '+' : '−'}${money(Math.abs(cashDiff))} vs Caryaati`} · ${snap.cash.sheetCount} row${snap.cash.sheetCount === 1 ? '' : 's'}</small></div>
          ${t.linkFees != null ? `<div><span>Link fees</span><strong>AED ${money(t.linkFees)}</strong><small>net AED ${money(t.linkNet)}</small></div>` : ''}
          ${t.linkRefundsCount ? `<div class="warn"><span>Refunds in link report</span><strong>AED −${money(t.linkRefundsNet)}</strong><small>${t.linkRefundsCount} refund${t.linkRefundsCount === 1 ? '' : 's'} · ${PCRAed.amt(money(t.linkRefunds))} to the customers, AED ${money(t.linkRefundsNet)} taken from the link payout (charges given back)</small></div>` : ''}
          ${t.posFees != null ? `<div><span>POS fees</span><strong>AED ${money(t.posFees)}</strong><small>commission + VAT on the sales · net payable AED ${money(t.posNet)}</small></div>` : ''}
          ${t.posExtra || (t.posExtraLines || []).length ? `<div class="warn"><span>Other deduction</span><strong>AED ${t.posExtra < 0 ? '+' : '−'}${money(Math.abs(t.posExtra))}</strong><small>${(t.posExtraLines || []).map(c => `${escapeHtml(c.label)} AED ${money(c.cents)}`).join(' · ')} · already deducted in the net payable</small></div>` : ''}
          ${t.refundsCount ? `<div class="warn"><span>Card refunds in bank report</span><strong>AED −${money(t.refunds)}</strong><small>${t.refundsCount} refund${t.refundsCount === 1 ? '' : 's'} of earlier payments · fees back AED ${money(t.refundsFeesReturned)} · see Refunds tab</small></div>` : ''}
          ${t.linkNet != null || t.posNet != null ? `<div class="rc-wide"><span>Expected card settlement (net)</span><strong>AED ${money(settlement)}</strong><small>link net${t.linkRefundsCount ? ' − link refunds' : ''} + bank net payable${t.refundsCount ? ' (after refunds)' : ''}${t.linkNet == null || t.posNet == null ? ' (one report missing)' : ''}</small></div>` : ''}
        </div>
        ${snap.warnings.length ? `<ul class="rc-notes">${snap.warnings.map(text => `<li>${escapeHtml(text)}</li>`).join('')}</ul>` : ''}
        ${snap.exceptions.length ? `<div class="rc-exceptions"><strong>${snap.exceptions.some(item => item.severity === 'error' && !item.ack) ? `Needs attention (${snap.exceptions.filter(item => item.severity === 'error' && !item.ack).length})` : 'Checks'} <span class="rc-ex-legend"><i class="lg-bad"></i>to resolve <i class="lg-warn"></i>small / fils <i class="lg-ok"></i>resolved</span></strong>${snap.exceptions.slice().sort((a, b) => (Number(Boolean(a.ack)) - Number(Boolean(b.ack))) || (['error', 'warn', 'small', 'info'].indexOf(a.severity) - ['error', 'warn', 'small', 'info'].indexOf(b.severity))).map(item => exceptionHtml(item, phase === 'review' || phase === 'done')).join('')}</div>` : ''}
      </div>`;
  }

  function typeSelectHtml(channel) {
    const selected = typeFor(channel);
    const received = app.receivedTypes().map(type => type.name);
    const all = app.allTypes();
    const options = all.map(type => {
      const note = app.isCashType(type.name) ? ' (cash)' : received.includes(type.name) ? '' : ' (not in Received list yet)';
      return `<option value="${escapeHtml(type.name)}" ${type.name === selected ? 'selected' : ''}>${escapeHtml(type.name + note)}</option>`;
    }).join('');
    const missingLink = channel === 'link' && !all.some(type => /link/i.test(type.name));
    return `<div class="cl-type-row">
        <span>${CHANNELS[channel].label}</span>
        <select data-channel="${channel}"><option value="" ${selected ? '' : 'selected'}>Choose…</option>${options}</select>
        ${missingLink && app.canManageTypes() ? '<button class="sp-btn sp-btn-small" type="button" data-action="create-link-type">+ Create “Link”</button>' : ''}
      </div>`;
  }

  function columnsText(columns) {
    return Object.entries(columns).filter(([, cents]) => cents).map(([field, cents]) => `${RECEIVED_COLUMN_LABELS[field] || field} ${money(cents)}`).join(' · ');
  }

  function entryRowHtml(entry) {
    const status = STATUS[entry.uiStatus] || STATUS.matched;
    const canTick = !['imported', 'old'].includes(entry.uiStatus) && entry.channel !== 'unknown';
    const channel = entry.channel === 'unknown' ? '?' : CHANNELS[entry.channel].short;
    const matchText = (entry.matches?.length ? entry.matches : entry.match ? [entry.match] : []).map(match => (match.source === 'link' ? `link ${match.order || match.rrn}` : `POS auth ${match.auth}`)).join(' + ');
    return `<tr class="cl-${status.css}">
      <td class="ri-check"><input type="checkbox" data-key="${escapeHtml(entry.key)}" ${include.get(entry.key) && canTick ? 'checked' : ''} ${canTick ? '' : 'disabled'} aria-label="Add ${escapeHtml(entry.name)}"></td>
      <td><strong class="cl-name">${escapeHtml(entry.name)}</strong>
        <div class="ri-sub">CN ${escapeHtml((entry.contracts || [entry.contract]).filter(Boolean).join('/'))} · ${escapeHtml(entry.vouchers.join(', '))}${(entry.cards || [entry.last4]).filter(Boolean).length ? ` · ${(entry.cards || [entry.last4]).filter(Boolean).map(last4 => `****${escapeHtml(last4)}`).join(' ')}` : ''}${(entry.refs || [entry.ref]).filter(Boolean).length ? ` · ref ${escapeHtml((entry.refs || [entry.ref]).filter(Boolean).join(', '))}` : ''}${entry.merged ? ` · <b>${entry.merged} payments in one row</b>` : ''}</div>
        <div class="ri-sub">${escapeHtml(columnsText(entry.columns))}</div>
        ${(() => { const notes = entry.channel !== entry.origChannel ? entry.notes.filter(note => !/→ entered as/.test(note)).concat(`Entered as ${CHANNELS[entry.channel].label} (changed by you).`) : entry.notes;
          return notes.length || entry.others.length ? `<div class="ri-sub ri-note">${[...notes, ...entry.others.map(text => `OTHERS: ${text}`)].map(escapeHtml).join('<br>')}</div>` : ''; })()}</td>
      <td class="num"><span class="strong">AED ${money(entry.cents)}</span>
        <div>${entry.leftover && ['link', 'card'].includes(entry.channel) && canTick
          ? `<button type="button" class="cl-chan cl-chan-${entry.channel} cl-chan-switch" data-switch="${escapeHtml(entry.key)}" title="Not matched with a report — click to enter it as ${entry.channel === 'link' ? 'Card machine' : 'Payment link'} instead">${channel} ⇄</button>`
          : `<span class="cl-chan cl-chan-${entry.channel}">${channel}</span>`}${entry.channel !== entry.origChannel ? '<div class="ri-sub">changed by you</div>' : ''}</div>
        <div><span class="ri-pill cl-st-${status.css}">${status.label}</span></div>
        ${entry.split ? '<div><span class="ri-pill cl-st-info" title="One link payment posted over several contracts">Split link</span></div>' : ''}
        ${matchText ? `<div class="ri-sub">${escapeHtml(matchText)}</div>` : ''}</td>
    </tr>`;
  }

  // The three daily reports belong together: show which are in and ask for the rest.
  const REPORT_SLOTS = [
    { kind: 'caryaati', badge: 'CAR', css: 'im-car', label: 'Caryaati daily report', role: 'Received entries are made from it', file: 'Excel' },
    { kind: 'link', badge: 'LINK', css: 'im-link', label: 'Payment-link report', role: 'identifies link payments and checks their total', file: 'Excel / CSV' },
    { kind: 'bank', badge: 'POS', css: 'im-pos', label: 'Bank merchant (POS) report', role: 'checks the card-machine total', file: 'PDF' }
  ];
  const missingReports = () => REPORT_SLOTS.filter(slot => !reports[slot.kind]);

  function checklistHtml() {
    const missing = missingReports();
    const dateOf = report => (report?.date ? dmy(report.date) : '');
    const onlyBank = Boolean(reports.caryaati);   // the link and bank reports are optional: matching works with what is there
    return `<div class="cl-checklist ${missing.length && !onlyBank ? 'incomplete' : 'complete'}">
      <div class="cl-check-head"><strong>${onlyBank ? `✓ Ready to match — add ${missing.map(slot => slot.kind === 'bank' ? 'the bank POS report if there were card-machine sales' : 'the payment-link report if there were link payments').join(', and ')}` : missing.length ? `Add the other ${missing.length === 1 ? 'report' : `${missing.length} reports`} for matching` : '✓ All three daily reports added'}</strong>
        ${missing.length ? `<button type="button" class="sp-btn sp-btn-small" data-action="add-files">+ Add ${missing.length === 1 ? 'file' : 'files'}</button>` : ''}</div>
      ${REPORT_SLOTS.map(slot => {
        const report = reports[slot.kind];
        return `<div class="cl-slot ${report ? 'on' : 'off'}"><span class="im-badge ${slot.css}">${slot.badge}</span>
          <div><strong>${slot.label}</strong><small>${report ? `${escapeHtml(report.fileName)} · ${escapeHtml(dateOf(report))}` : slot.kind === 'link' && app.linkWaiting?.() ? `${escapeHtml(app.linkWaiting())} · set the refund date above` : `Missing (${slot.file}): ${slot.role}`}</small></div>
          <span class="cl-slot-state">${report ? '✓' : slot.kind === 'bank' ? 'Optional — only if there were card-machine sales' : slot.kind === 'link' && app.linkWaiting?.() ? 'Refund date needed' : slot.kind === 'link' ? 'Optional — only if there were link payments' : 'Needed'}</span></div>`;
      }).join('')}
    </div>`;
  }

  // Card postings that no added report confirms: how they go into Received (only asked when a report is missing).
  function leftoverHtml() {
    if (!result || (reports.link && reports.bank)) return '';
    const current = result.leftoverAs, n = result.entries.filter(entry => entry.leftover).length;
    if (!n) return '';
    const why = reports.bank ? 'No payment-link report: a card payment that is not in the bank POS report was not a card-machine sale.'
      : reports.link ? 'No bank POS report (no card-machine sales that day): a card payment that is not in the link report is most likely a payment link.'
        : 'No payment-link and no bank POS report: tell PRS how the card payments of this day were received.';
    return `<div class="cl-leftover"><div><strong>Card payments not found in ${reports.link || reports.bank ? 'the added report' : 'any report'} (${n})</strong><small>${escapeHtml(why)} You can still switch single rows below (click Link ⇄ / Card ⇄).</small></div>
      <div class="cl-seg">${[['link', 'Payment link'], ['card', 'Card machine (POS)']].map(([key, label]) => `<button type="button" class="${current === key ? 'on' : ''}" data-leftover="${key}">${label}</button>`).join('')}</div></div>`;
  }

  function render() {
    if (phase === 'done' || phase === 'last') { renderReport(); return; }
    if (!result) {
      const pending = Object.entries(reports).filter(([, report]) => report).map(([kind]) => kind);
      section.innerHTML = PCRAed.mark(pending.length ? checklistHtml() : '');
      renderFooter();
      return;
    }
    refreshStatuses();
    const counts = { all: result.entries.length };
    ['link', 'card', 'bank'].forEach(channel => { counts[channel] = result.entries.filter(entry => entry.channel === channel).length; });
    const isIssue = entry => !['matched', 'unverified', 'resolved'].includes(entry.uiStatus) || entry.split || entry.matchedBy?.[0] === 'amount only';
    counts.issues = result.entries.filter(isIssue).length;
    const shown = result.entries.filter(entry => filter === 'all' ? true : filter === 'issues' ? isIssue(entry) : entry.channel === filter);
    const snap = buildSnapshot();

    section.innerHTML = PCRAed.mark(`
      ${missingReports().length ? checklistHtml() : ''}
      ${reconciliationHtml(snap)}
      ${leftoverHtml()}
      <div class="sp-toolbar ap-tight"><span class="sp-section-label">RECEIVED TYPE FOR EACH CHANNEL</span></div>
      <div class="cl-types">${Object.keys(CHANNELS).map(typeSelectHtml).join('')}</div>
      <p class="ri-hint">Cash postings are not imported: you enter cash yourself when it is received.</p>
      <p class="ri-hint">One row per customer per day and payment channel: deposit, rent, VAT, Salik… paid in several payments go into the matching columns of the same row.</p>
      <div class="sp-toolbar ap-tight"><span class="sp-section-label">ENTRIES FROM CARYAATI</span>
        <span class="cl-bulk"><button type="button" class="sp-btn-link" data-action="tick-all">Tick all</button> · <button type="button" class="sp-btn-link" data-action="tick-none">None</button></span></div>
      <div class="cl-filters">${[['all', 'All'], ['link', 'Link'], ['card', 'Card'], ['bank', 'Bank'], ['issues', 'Issues']].map(([key, label]) => `<button type="button" class="cl-filter ${filter === key ? 'on' : ''}" data-filter="${key}">${label} <span>${counts[key]}</span></button>`).join('')}</div>
      <div class="ri-table-wrap ri-entries-wrap cl-entries">
        <table class="ri-table"><thead><tr><th></th><th>Customer · contract · vouchers</th><th class="num">Amount</th></tr></thead>
        <tbody>${shown.map(entryRowHtml).join('') || '<tr><td colspan="3" class="ri-empty">Nothing in this view.</td></tr>'}</tbody></table>
      </div>`);
    renderFooter();
  }

  function renderReport() {
    const snap = snapshot;
    if (!snap) { section.innerHTML = ''; renderFooter(); return; }
    section.innerHTML = PCRAed.mark(`
      ${phase === 'done'
        ? `<div class="cl-done"><strong>✓ ${snap.added} entr${snap.added === 1 ? 'y' : 'ies'} added to Received</strong><small>Saving automatically. Link → ${escapeHtml(snap.types.link || '—')} · Card → ${escapeHtml(snap.types.card || '—')} · Bank transfer → ${escapeHtml(snap.types.bank || '—')}</small></div>`
        : `<p class="ap-note">Last reconciliation, saved ${escapeHtml(new Date(snap.savedAt).toLocaleString('en-GB'))}${snap.added ? ` · ${snap.added} entries were added` : ''}.</p>`}
      ${reconciliationHtml(snap)}
      <div class="sp-toolbar ap-tight"><span class="sp-section-label">BANK POS · ${snap.bank.length}</span></div>
      ${snap.bank.length ? `<div class="ri-table-wrap"><table class="ri-table"><tbody>${snap.bank.map(txn => `<tr class="cl-${txn.status === 'matched' ? 'ok' : txn.status === 'voided' ? 'grey' : 'bad'}"><td><span class="mono">${escapeHtml(txn.card)}</span><div class="ri-sub">${escapeHtml(txn.type)} · auth ${escapeHtml(txn.auth)}${txn.name ? ` · ${escapeHtml(txn.name)} · CN ${escapeHtml(txn.contract)}` : ''}</div></td><td class="num"><span class="strong">AED ${money(txn.cents)}</span><div><span class="ri-pill cl-st-${txn.status === 'matched' ? 'ok' : txn.status === 'voided' ? 'grey' : 'bad'}">${txn.status === 'matched' ? 'Matched' : txn.status === 'voided' ? 'Voided' : 'Not in Caryaati'}</span></div></td></tr>`).join('')}</tbody></table></div>` : '<p class="ri-hint">Bank POS report not added.</p>'}
      <div class="sp-toolbar ap-tight"><span class="sp-section-label">PAYMENT LINK · ${snap.link.length}</span></div>
      ${snap.link.length ? `<div class="ri-table-wrap"><table class="ri-table"><tbody>${snap.link.map(txn => `<tr class="cl-${txn.status === 'matched' ? 'ok' : 'bad'}"><td>${escapeHtml(txn.order || txn.rrn)}<div class="ri-sub"><span class="mono">${escapeHtml(txn.card)}</span> · ${escapeHtml(dmy(txn.date))}${txn.name ? ` · ${escapeHtml(txn.name)}` : ''}</div></td><td class="num"><span class="strong">AED ${money(txn.cents)}</span><div><span class="ri-pill cl-st-${txn.status === 'matched' ? 'ok' : 'bad'}">${txn.status === 'matched' ? 'Matched' : 'Not in Caryaati'}</span></div></td></tr>`).join('')}</tbody></table></div>` : '<p class="ri-hint">Payment-link report not added.</p>'}`);
    renderFooter();
  }

  // Footer: summary + buttons for the current phase.
  function renderFooter() {
    const summary = footer.querySelector('[data-role="summary"]');
    const message = footer.querySelector('[data-role="message"]');
    const actions = footer.querySelector('[data-role="actions"]');
    if (phase === 'done' || phase === 'last') {
      PCRAed.put(summary, snapshot ? `Collections ${dmy(snapshot.date)} · non-cash AED ${money(snapshot.totals.nonCash)}` : '');
      message.textContent = '';
      actions.innerHTML = PCRAed.mark(`<button class="sp-btn" type="button" data-action="download">⬇ Reconciliation (Excel)</button>${phase === 'done' ? '<button class="sp-btn" type="button" data-action="open-received">Open Received</button>' : '<button class="sp-btn" type="button" data-action="back-review">Back</button>'}<button class="sp-btn sp-btn-primary" type="button" data-action="close">Done</button>`);
      return;
    }
    if (!result) {
      summary.textContent = '';
      message.textContent = '';
      const last = readLast();
      actions.innerHTML = PCRAed.mark(last ? `<button class="sp-btn" type="button" data-action="show-last">View last reconciliation (${escapeHtml(dmy(last.date))})</button>` : '');
      return;
    }
    const chosen = ticked();
    const total = chosen.reduce((sum, entry) => sum + entry.cents, 0);
    const re = reimport();
    const existing = result.entries.filter(entry => entry.uiStatus === 'imported').length;
    PCRAed.put(summary, `${chosen.length} new of ${result.entries.length} · AED ${money(total)}${existing ? ` · ${existing} already in Received: ${re.enriched.length} to complete, ${re.unchanged} unchanged${re.conflicts.length ? `, ${re.conflicts.length} conflict${re.conflicts.length === 1 ? '' : 's'}` : ''}` : ''}`);
    const blockers = result.blockers || [];
    const problems = blockers.length ? blockers : typeProblems();
    message.textContent = busy ? 'Adding entries…' : (!app.canAddReceived() ? 'Your access does not include editing Received.' : problems[0] || '');
    const disabled = busy || !chosen.length || problems.length || !app.canAddReceived();
    const authMissing = re.enriched.length;
    if (blockers.length) {
      summary.textContent = 'Reports of different dates — nothing was processed';
      actions.innerHTML = '<button class="sp-btn sp-btn-primary" type="button" disabled>Add to Received</button>';
      return;
    }
    // v108: entries of this day imported before (e.g. with a wrong report): remove them, then add them again from these reports
    const oldRows = app.importedReceivedRows ? app.importedReceivedRows(result.date, result.entries.flatMap(entry => entry.vouchers)) : [];
    actions.innerHTML = PCRAed.mark(`${oldRows.length && app.canAddReceived() && !busy ? `<button class="sp-btn" type="button" data-action="replace-day" title="Delete the ${oldRows.length} rows this day's Caryaati vouchers already have in Received (imported rows only), then add them again from these reports">↻ Replace ${oldRows.length} imported row${oldRows.length === 1 ? '' : 's'}</button>` : ''}${re.conflicts.length ? `<button class="sp-btn" type="button" data-action="conflicts" title="Saved values that differ from this report — nothing was changed">⚠ Conflicts (${re.conflicts.length})</button>` : ''}${authMissing && !busy && app.canAddReceived() ? `<button class="sp-btn" type="button" data-action="add-auth" title="Entries already in Received: add the auth code / ARN / RRN this report has and they do not (no new rows)">Complete ${authMissing} existing entr${authMissing === 1 ? 'y' : 'ies'}</button>` : ''}<button class="sp-btn" type="button" data-action="download">⬇ Excel</button><button class="sp-btn" type="button" data-action="save-recon" title="Save this reconciliation for Reports without adding entries">Save</button><button class="sp-btn sp-btn-primary" type="button" data-action="add" ${disabled ? 'disabled' : ''}>Add ${chosen.length} entr${chosen.length === 1 ? 'y' : 'ies'} to Received</button>`);
  }

  // ---- Actions --------------------------------------------------------------------
  async function addEntries() {
    if (busy) return;
    const unresolved = openErrors().length;
    if (unresolved && !window.confirm(`${unresolved} difference${unresolved === 1 ? ' is' : 's are'} not resolved yet (red). Add the entries anyway?\n\nTip: use Resolve or Ignore on each difference first.`)) return;
    // The link and bank reports are both optional. Before adding, say plainly what goes in as what.
    const pick = ticked(), per = channel => pick.filter(entry => entry.channel === channel);
    const lines = Object.keys(CHANNELS).filter(channel => per(channel).length).map(channel => `• ${per(channel).length} × ${CHANNELS[channel].label} → Received type “${typeFor(channel)}” (AED ${money(per(channel).reduce((t, e) => t + e.cents, 0))})`);
    const notConfirmed = pick.filter(entry => entry.leftover).length;
    if (pick.length && !window.confirm(`Add ${pick.length} entr${pick.length === 1 ? 'y' : 'ies'} to Received?\n\n${lines.join('\n')}${notConfirmed ? `\n\n${notConfirmed} of them ${notConfirmed === 1 ? 'is' : 'are'} not confirmed by a report — check the Link / Card choice of ${notConfirmed === 1 ? 'that row' : 'those rows'}.` : ''}${missingReports().length ? `\n\nNot added: ${missingReports().map(slot => slot.label).join(', ')}.` : ''}`)) return;
    busy = true;
    renderFooter();
    try {
      await app.ensureReceivedLoaded();
      refreshStatuses();
      const chosen = ticked();
      // Rows already in Received (e.g. added before the bank report came in) get the bank auth code
      // and card digits added to their MERCHANT text. Amounts are never touched.
      const applied = app.enrichReceived ? app.enrichReceived(authItems()) : { enriched: [], unchanged: 0, conflicts: [], unmatched: [] };
      const enriched = applied.enriched.length;
      if (!chosen.length) {
        logThisImport(0, applied);
        app.showToast(enriched ? `Nothing new to add. ${enriched} Received entr${enriched === 1 ? 'y was' : 'ies were'} completed with the auth code / ARN of this report.${applied.conflicts.length ? ` ${applied.conflicts.length} conflict(s) left unchanged for review.` : ''}` : 'Nothing to add: the ticked entries are already in Received.', !enriched);
        return;
      }
      addEntries.applied = applied;
      if (typeProblems().length) return;
      // Make sure each chosen type is offered in the Received TYPE list.
      for (const channel of channelsInUse()) {
        const name = typeFor(channel);
        if (!app.receivedTypes().some(type => type.name === name) && app.canManageTypes()) await app.enableTypeForReceived(name);
      }
      const rows = chosen.map(entry => ({
        entry_date: entry.date, // always the report's own date
        name: entry.name,
        merchant: merchantText(entry),
        transaction_type: typeFor(entry.channel),
        amounts: entry.columns
      }));
      const added = app.addReceivedEntries(rows);
      chosen.forEach(entry => { entry.added = true; });
      snapshot = buildSnapshot(added);
      saveLast(snapshot);
      storeReconciliation(snapshot, added);
      storedAdded = added;
      logThisImport(added, addEntries.applied || { enriched: [], unchanged: 0, conflicts: [], unmatched: [] });
      phase = 'done';
      app.showToast(`Added ${added} Received entr${added === 1 ? 'y' : 'ies'} (AED ${money(chosen.reduce((sum, entry) => sum + entry.cents, 0))})${enriched ? ` and auth codes to ${enriched} already there` : ''}. Saving automatically.`);
    } catch (error) {
      app.showToast(error?.message || 'The entries could not be added.', true);
    } finally {
      busy = false;
      render();
    }
  }

  async function download() {
    const snap = phase === 'review' ? buildSnapshot() : snapshot;
    if (!snap) return;
    try {
      const XLSX = await import(SHEETJS_URL);
      const book = XLSX.utils.book_new();
      const t = snap.totals;
      const amount = cents => cents == null ? '' : Math.round(cents) / 100;
      const summary = [
        ['Collections reconciliation', dmy(snap.date)],
        ['Files', snap.files.map(file => file.fileName).join(', ')],
        [],
        ['Channel', 'Caryaati', 'Report', 'Difference', 'Details'],
        ['Payment link', amount(t.link), amount(t.linkReport), amount(t.linkDiff), snap.counts.link == null ? 'Link report not uploaded' : `${snap.counts.linkMatched} of ${snap.counts.link} identified`],
        ['Card machine (POS)', amount(t.pos), amount(t.posReport), amount(t.posDiff), snap.counts.pos == null ? 'Bank report not uploaded' : `${snap.counts.posMatched} of ${snap.counts.pos} matched, ${snap.counts.voided} voided`],
        ['Bank transfer', amount(t.bank), '', '', 'Check with bank statement'],
        ['Total non-cash', amount(t.nonCash), t.linkReport != null && t.posReport != null ? amount(t.linkReport + t.posReport + t.bank) : '', t.linkReport != null && t.posReport != null ? amount(t.nonCash - t.linkReport - t.posReport - t.bank) : '', 'Bank transfers counted on both sides'],
        [],
        ['Cash in Caryaati (not imported)', amount(snap.cash.cents)],
        ['Cash in Received sheet', amount(snap.cash.sheetCents), '', amount(snap.cash.sheetCents - snap.cash.cents), `${snap.cash.sheetCount} rows`],
        ['Link fees', amount(t.linkFees), 'Link net', amount(t.linkNet)],
        ...(t.linkRefundsCount ? [['Link refunds (taken from the payout)', amount(t.linkRefundsNet), 'To the customers', amount(t.linkRefunds)]] : []),
        ['POS fees', amount(t.posFees), 'POS net payable', amount(t.posNet)],
        ...(t.posExtra ? [['Other deduction', amount(t.posExtra), (t.posExtraLines || []).map(c => `${c.label} ${(c.cents / 100).toFixed(2)}`).join(' · ')]] : []),
        [],
        ['Warnings'], ...snap.warnings.map(text => [text]),
        [],
        ['Needs attention'], ...snap.exceptions.map(item => [item.title, item.detail])
      ];
      XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(summary), 'Summary');
      const fields = Object.keys(RECEIVED_COLUMN_LABELS);
      const entries = [['Date', 'Customer', 'Contract', 'Vouchers', 'Channel', 'Status', 'Card', 'Ref', 'Matched to', 'Added', 'Amount', ...fields.map(field => RECEIVED_COLUMN_LABELS[field]), 'Notes'],
        ...snap.entries.map(entry => [dmy(entry.date), entry.name, entry.contract, entry.vouchers.join(', '), entry.channel, entry.status, entry.last4 ? `****${entry.last4}` : '', entry.ref, entry.matchRef, entry.added ? 'Yes' : '', amount(entry.cents), ...fields.map(field => entry.columns[field] ? amount(entry.columns[field]) : ''), entry.notes.join(' ')])];
      XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(entries), 'Entries');
      if (snap.bank.length) XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Date', 'Card', 'Type', 'Auth', 'ARN', 'Amount', 'Net', 'Status', 'Customer', 'Contract'], ...snap.bank.map(txn => [dmy(txn.date), txn.card, txn.type, txn.auth, txn.arn, amount(txn.cents), amount(txn.netCents), txn.status, txn.name, txn.contract])]), 'Bank POS');
      if (snap.refunds?.length) XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Original date', 'Card', 'Type', 'ARN', 'Auth', 'Refund', 'Fee returned', 'Net effect'], ...snap.refunds.map(item => [dmy(item.originalDate), item.card, item.type, item.arn, item.auth, amount(item.cents), amount(item.feeCents), amount(item.netCents)])]), 'Refunds');
      if (snap.link.length) XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Date', 'Order', 'Card', 'RRN', 'Amount', 'Net', 'Status', 'Customer', 'Contract'], ...snap.link.map(txn => [dmy(txn.date), txn.order, txn.card, txn.rrn, amount(txn.cents), amount(txn.netCents), txn.status, txn.name, txn.contract])]), 'Payment link');
      XLSX.writeFile(book, `Reconciliation_${snap.date || 'collections'}.xlsx`);
    } catch (error) {
      app.showToast(`The Excel file could not be created: ${error?.message || error}`, true);
    }
  }

  function onClick(event) {
    const ackButton = event.target.closest('[data-ack-resolve], [data-ack-ignore], [data-ack-undo]');
    if (ackButton) {
      const { ackResolve, ackIgnore, ackUndo } = ackButton.dataset;
      if (ackUndo) { setAck(ackUndo, null); return; }
      if (ackResolve) {
        const note = window.prompt('How was this resolved? (e.g. “corrected manually in Caryaati”, “customer paid in two parts”)', '');
        if (note === null) return;
        setAck(ackResolve, { status: 'resolved', note: note.trim(), at: new Date().toISOString(), by: app.userName?.() || '' });
      } else setAck(ackIgnore, { status: 'ignored', note: '', at: new Date().toISOString(), by: app.userName?.() || '' });
      return;
    }
    const lo = event.target.closest('[data-leftover]');
    if (lo) { leftover = lo.dataset.leftover; recompute(); render(); return; }
    const sw = event.target.closest('[data-switch]');
    if (sw) { const entry = result.entries.find(item => item.key === sw.dataset.switch); if (entry) { const next = entry.channel === 'link' ? 'card' : 'link'; if (next === entry.origChannel) chanOverride.delete(entry.key); else chanOverride.set(entry.key, next); } render(); return; }
    const target = event.target.closest('[data-action], [data-filter]');
    if (!target) return;
    if (target.dataset.filter) { filter = target.dataset.filter; render(); return; }
    const action = target.dataset.action;
    if (action === 'add') addEntries();
    if (action === 'add-auth') {
      app.ensureReceivedLoaded().then(() => {
        const applied = app.enrichReceived(authItems());
        logThisImport(0, applied);
        app.showToast(applied.enriched.length ? `${applied.enriched.length} Received entr${applied.enriched.length === 1 ? 'y' : 'ies'} completed (no new rows). Saving automatically.${applied.conflicts.length ? ` ${applied.conflicts.length} conflict(s) left unchanged.` : ''}` : 'Nothing to complete.', !applied.enriched.length);
        renderFooter();
      });
    }
    if (action === 'conflicts') {
      const list = reimport().conflicts;
      app.showConflicts?.(list);
    }
    else if (action === 'download') download();
    else if (action === 'replace-day') replaceDay();
    else if (action === 'save-recon') {
      if (result && result.blockers && result.blockers.length) return;
      const snap = buildSnapshot(0);
      saveLast(snap);
      storedAdded = storedAdded ?? 0;
      storeReconciliation(snap, storedAdded).then(ok => { if (ok) app.showToast(`Reconciliation for ${dmy(snap.date)} saved. It now shows in Reports.`); });
    }
    else if (action === 'tick-all' || action === 'tick-none') {
      result.entries.forEach(entry => include.set(entry.key, action === 'tick-all' && !['imported', 'old', 'unknown'].includes(entry.uiStatus)));
      render();
    } else if (action === 'create-link-type') {
      app.addPaymentType('Link').then(() => { typeMap.link = 'Link'; saveTypeMap(); render(); app.showToast('“Link” type created for Expenses and Received.'); })
        .catch(error => app.showToast(error?.message || 'The type could not be created.', true));
    } else if (action === 'add-files') app.chooseFiles?.();
    else if (action === 'show-last') { snapshot = readLast(); phase = 'last'; render(); }
    else if (action === 'back-review') { phase = 'review'; render(); }
    else if (action === 'open-received') { app.close(); app.openReceived(); }
    else if (action === 'close') app.close();
  }

  function onChange(event) {
    const box = event.target.closest('input[type="checkbox"][data-key]');
    if (box) { include.set(box.dataset.key, box.checked); renderFooter(); return; }
    const select = event.target.closest('select[data-channel]');
    if (select) { typeMap[select.dataset.channel] = select.value; saveTypeMap(); render(); return; }
    if (event.target.closest('[data-action="use-work-date"]')) { useWorkDate = event.target.checked; render(); }
  }

  section.addEventListener('click', onClick);
  section.addEventListener('change', onChange);
  footer.addEventListener('click', onClick);

  return {
    addReport,
    render,
    hasData: () => Boolean(result) || Object.values(reports).some(Boolean),
    hasLast: () => Boolean(readLast()),
    missingKinds: () => missingReports().map(slot => slot.kind),
    isShowingReport: () => phase !== 'review' && Boolean(snapshot),
    entryCount: () => (result ? result.entries.length : 0),
    showLast() { snapshot = readLast(); phase = snapshot ? 'last' : 'review'; },
    reset() {
      reports = { caryaati: null, link: null, bank: null };
      result = null;
      leftover = null;
      chanOverride = new Map();
      include = new Map();
      filter = 'all';
      useWorkDate = false;
      phase = 'review';
      snapshot = null;
      busy = false;
      typeMap = loadTypeMap();
      section.innerHTML = '';
    },
    summaryLabel() {
      if (!result) return 'Collections';
      return `Received · Collections (${result.entries.length})`;
    }
  };
}
