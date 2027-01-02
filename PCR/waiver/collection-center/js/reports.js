/*
 * Reports tab.
 *
 * Period (month / quarter / year / custom) → everything below is calculated in the
 * browser from:
 *   - Received and Expenses rows (already loaded for the sheets),
 *   - saved daily reconciliations (collection_reports: bank POS / payment-link totals,
 *     charges, net settlement, differences),
 *   - card refunds (card_refunds),
 *   - daily cash counts.
 *
 * Sections: key figures with change vs the previous period, collections by channel,
 * receivable vs actually received (after bank charges and refunds), daily chart and table
 * (monthly when the period is long), Received by column (Rent, VAT, Salik…), Expenses by
 * category and type, refunds with customer notification, and data checks.
 * Downloads: PDF (jsPDF), Excel (SheetJS) and Print.
 */

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// "-0.00" never shows: anything that rounds to zero is printed as 0.00
const money = cents => { const c = Math.round(Number(cents || 0)); return ((c === 0 ? 0 : c) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
const short = cents => {
  const value = Math.abs(cents / 100);
  const sign = cents < 0 ? '−' : '';
  if (value >= 1e6) return `${sign}${(value / 1e6).toFixed(2)}M`;
  if (value >= 1e4) return `${sign}${(value / 1e3).toFixed(1)}k`;
  return `${sign}${value.toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
};
const ico = name => `<svg viewBox="0 0 24 24" class="cc-ico"><use href="#i-${name}"/></svg>`;
const dmy = iso => (iso ? iso.split('-').reverse().join('/') : '');
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const pad = n => String(n).padStart(2, '0');
const isoOf = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const parseIso = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (iso, days) => { const date = parseIso(iso); date.setDate(date.getDate() + days); return isoOf(date); };
const daysIn = (from, to) => Math.round((parseIso(to) - parseIso(from)) / 86400000) + 1;
const pct = (part, whole) => (whole ? `${((part / whole) * 100).toFixed(1)}%` : '—');
const toCents = value => Math.round((Number(value) || 0) * 100);

import { attachTableFilters, BLANK } from './column-filter.js?v=30';

const CHANNELS = [
  { key: 'cash', label: 'Cash', color: '#c98a1a' },
  { key: 'card', label: 'Card (POS)', color: '#b5542c' },
  { key: 'link', label: 'Payment link', color: '#2b6fd6' },
  { key: 'bank', label: 'Bank transfer', color: '#126449' },
  { key: 'other', label: 'Other', color: '#8a94a6' }
];
const CHANNEL_OF = Object.fromEntries(CHANNELS.map(channel => [channel.key, channel]));

const PDF_SCRIPTS = ['./vendor/jspdf/jspdf.umd.min.js', './vendor/jspdf/jspdf.plugin.autotable.min.js'].map(path => new URL(path, import.meta.url).href);
let pdfLoading = null;
function loadPdfLibrary() {
  if (window.jspdf?.jsPDF?.API?.autoTable) return Promise.resolve(window.jspdf);
  if (!pdfLoading) {
    pdfLoading = PDF_SCRIPTS.reduce((chain, src) => chain.then(() => new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.onload = resolve;
      script.onerror = () => reject(new Error('The PDF library could not be loaded.'));
      document.head.appendChild(script);
    })), Promise.resolve()).then(() => { PCRAed.pdf(window.jspdf); return window.jspdf; }).catch(error => { pdfLoading = null; throw error; });
  }
  return pdfLoading;
}

export function createReports(app) {
  const pane = document.getElementById('reportsPane');
  let period = null;          // { from, to, label, preset }
  let data = null;            // computed figures
  let loading = false;
  let stale = true;
  let collectionsManaged = true;
  let refundsManaged = true;

  const canExport = () => (app.perm ? app.perm('cc.reports', 'export') : true);

  function presetPeriod(preset, base = null) {
    const today = parseIso(app.today());
    const y = today.getFullYear();
    const m = today.getMonth();
    if (preset === 'today') { const d = isoOf(today); return { from: d, to: d, label: `Today · ${dmy(d)}`, preset }; }
    if (preset === 'yesterday') { const d = addDays(isoOf(today), -1); return { from: d, to: d, label: `Yesterday · ${dmy(d)}`, preset }; }
    if (preset === 'this-week') { const from = addDays(isoOf(today), -((today.getDay() + 6) % 7)); return { from, to: addDays(from, 6), label: `Week ${dmy(from)} – ${dmy(addDays(from, 6))}`, preset }; }
    if (preset === 'this-month') return { from: isoOf(new Date(y, m, 1)), to: isoOf(new Date(y, m + 1, 0)), label: `${MONTHS_LONG[m]} ${y}`, preset };
    if (preset === 'last-month') return { from: isoOf(new Date(y, m - 1, 1)), to: isoOf(new Date(y, m, 0)), label: `${MONTHS_LONG[(m + 11) % 12]} ${m === 0 ? y - 1 : y}`, preset };
    if (preset === 'quarter') { const q = Math.floor(m / 3); return { from: isoOf(new Date(y, q * 3, 1)), to: isoOf(new Date(y, q * 3 + 3, 0)), label: `Q${q + 1} ${y}`, preset }; }
    if (preset === 'year') return { from: `${y}-01-01`, to: `${y}-12-31`, label: `Year ${y}`, preset };
    if (preset === 'last-30') return { from: addDays(isoOf(today), -29), to: isoOf(today), label: 'Last 30 days', preset };
    if (preset === 'month' && base) { const [yy, mm] = base.split('-').map(Number); return { from: isoOf(new Date(yy, mm - 1, 1)), to: isoOf(new Date(yy, mm, 0)), label: `${MONTHS_LONG[mm - 1]} ${yy}`, preset: 'month' }; }
    return null;
  }

  function customPeriod(from, to) {
    if (from > to) [from, to] = [to, from];
    if (from === to) return { from, to, label: `${WEEKDAYS_LONG[parseIso(from).getDay()]} ${dmy(from)}`, preset: 'custom' };
    return { from, to, label: `${dmy(from)} – ${dmy(to)}`, preset: 'custom' };
  }

  // ---- Calculation ----------------------------------------------------------------
  function channelOf(type) {
    const name = String(type || 'Cash');
    const map = app.collectionTypeMap();
    if (map.link && name === map.link) return 'link';
    if (map.card && name === map.card) return 'card';
    if (map.bank && name === map.bank) return 'bank';
    if (app.isCashType(name)) return 'cash';
    if (/link/i.test(name)) return 'link';
    if (/bank|transfer|cheque|check|wire/i.test(name)) return 'bank';
    if (/card|pos|visa|master|amex|debit|credit/i.test(name)) return 'card';
    return 'other';
  }

  function rowCents(row, fields) {
    return fields.reduce((sum, field) => sum + toCents(row[field]), 0);
  }
  // v30: Withdraw and Sold Cars are money coming in, but not revenue. Cash Vault keeps counting
  // them (the cash is really there); the reports show them on their own, outside the collection totals.
  const NON_REVENUE = [['Withdraw', 'withdraw'], ['Sold Cars', 'sold_cars']];
  const NON_REVENUE_FIELDS = NON_REVENUE.map(([, field]) => field);
  const revenueFields = () => app.receivedColumns().map(([, field]) => field).filter(field => !NON_REVENUE_FIELDS.includes(field));
  const nonRevenueFields = () => NON_REVENUE_FIELDS.filter(field => app.receivedColumns().some(([, f]) => f === field));

  // v119 — is a day still different? The figures of the bank / link report against Received AS IT IS NOW, so a correction made
  // after the import counts at once. Also settled: fils (up to AED 1.00), the same amount the other way round on the next
  // days (a payment counted a day later), what the import resolved, and what was marked resolved here (until it changes).
  let reconReviews = new Map(), reconNow = new Map();
  function liveRecon(items, days) {
    const list = items.slice().sort((a, b) => a.report_date.localeCompare(b.report_date)).map(item => {
      const t = item.totals || {}, d = days.get(item.report_date) || {};
      const pos = t.posReport != null ? t.posReport - (d.card || 0) - (d.nrCard || 0) : 0, link = t.linkReport != null ? t.linkReport - (d.link || 0) - (d.nrLink || 0) : 0;
      const saved = (t.linkDiff || 0) + (t.posDiff || 0), wasOpen = t.version >= 2 ? (t.exceptions || 0) > 0 : saved !== 0 || (t.exceptions || 0) > 0;
      return { date: item.report_date, pos, link, diff: Math.round(pos + link), saved, wasOpen, small: t.smallCount || 0, resolved: t.resolved || 0, state: '', with: '', review: reconReviews.get(item.report_date) || null };
    });
    list.forEach(x => {
      if (x.review && x.review.status === 'resolved' && Math.abs(Number(x.review.diff_cents) - x.diff) <= 2) x.state = Math.abs(x.diff) <= 2 ? 'ok' : 'resolved';
      else if (Math.abs(x.diff) <= 2) x.state = 'ok';
      else if (!x.wasOpen && Math.abs(x.saved - x.diff) <= 2) x.state = 'import';
    });
    list.forEach((x, i) => {
      for (let j = i + 1, sum = x.diff; !x.state && j < Math.min(i + 4, list.length); j += 1) {
        if (daysIn(x.date, list[j].date) > 5) break;
        if (list[j].state === 'ok') continue;
        if (list[j].state) break;
        sum += list[j].diff;
        if (Math.abs(sum) <= 2) { const run = list.slice(i, j + 1).filter(y => !y.state); run.forEach(y => { y.state = 'timing'; y.with = run.filter(z => z !== y).map(z => z.date).join(','); }); }
      }
      if (!x.state) x.state = Math.abs(x.diff) <= 100 ? 'small' : 'open';
    });
    const map = new Map(list.map(x => [x.date, x])); map.forEach((v, k) => reconNow.set(k, v));
    return map;
  }
  const reconText = x => (!x ? '' : x.state === 'ok' ? 'Matched' : x.state === 'timing' ? `Matched with ${String(x.with).split(',').map(v => dmy(v).slice(0, 5)).join(', ')}` : x.state === 'small' ? `Matched (${signed(x.diff)})` : x.state === 'open' ? `Diff ${signed(x.diff)}` : 'Resolved');
  function reconChip(x) {
    if (!x) return '';
    const tip = x.state === 'ok' ? (Math.abs(x.was || x.saved || 0) > 2 ? `Difference of ${signed(x.was || x.saved)} when imported — corrected since` : 'Received and the reports agree')
      : x.state === 'timing' ? `${signed(x.diff)} on this day comes back on ${String(x.with).split(',').map(dmy).join(' and ')}: the same payments on two days` : x.state === 'small' ? 'Up to AED 1.00: rounding'
      : x.state === 'resolved' ? `Resolved${x.review.by_user ? ' by ' + x.review.by_user : ''}: ${[x.review.reason, x.review.note].filter(Boolean).join(' — ')} (difference ${signed(x.diff)})` : x.state === 'import' ? `Resolved in the import (difference ${signed(x.diff)})` : 'Open the day to see which payments, and to mark it resolved';
    return x.state === 'open' ? `<span class="rp-pill bad" title="${escapeHtml(tip)}">diff ${signed(x.diff)}</span>` : `<span class="rp-pill ${x.state === 'ok' ? 'ok' : 'ok soft'}" title="${escapeHtml(tip)}">${{ ok: '✓ matched', timing: '✓ matched', small: `≈ matched`, resolved: '✓ resolved', import: '✓ resolved' }[x.state]}${x.state === 'timing' ? ` <small>with ${String(x.with).split(',').map(v => dmy(v).slice(0, 5)).join(', ')}</small>` : x.state === 'small' ? ` <small>${signed(x.diff)}</small>` : ''}</span>`;
  }
  function summarise(from, to, collections, refunds) {
    const inRange = date => date >= from && date <= to;
    const allReceivedFields = app.receivedColumns().map(([, field]) => field);
    const receivedFields = revenueFields();
    const nrFields = nonRevenueFields();
    const expenseFields = app.expenseColumns().map(([, field]) => field);
    const receivedAll = app.canViewReceived() ? app.receivedRows().filter(row => row.entry_date && inRange(row.entry_date) && rowCents(row, allReceivedFields) !== 0) : [];
    const received = receivedAll.filter(row => rowCents(row, receivedFields) !== 0);
    // Withdraw / Sold Cars: by channel, by column and by day
    const nonRevenue = { cents: 0, count: 0, cash: 0, byField: Object.fromEntries(nrFields.map(field => [field, 0])), byChannel: Object.fromEntries(CHANNELS.map(channel => [channel.key, 0])), rows: [] };
    const expenses = app.canViewExpenses() ? app.expenseRows().filter(row => row.entry_date && inRange(row.entry_date) && rowCents(row, expenseFields) !== 0) : [];

    const channels = Object.fromEntries(CHANNELS.map(channel => [channel.key, { cents: 0, count: 0 }]));
    const byType = new Map();
    const byReceivedColumn = Object.fromEntries(receivedFields.map(field => [field, 0]));
    const days = new Map();
    const day = date => {
      if (!days.has(date)) days.set(date, { date, cash: 0, card: 0, link: 0, bank: 0, other: 0, received: 0, expenses: 0, expensesCash: 0, charges: 0, otherDed: 0, refunds: 0, recon: null,
        nonRev: 0, nrCash: 0, nrCard: 0, nrLink: 0, nrBank: 0, nrOther: 0 });
      return days.get(date);
    };
    receivedAll.forEach(row => {
      const cents = rowCents(row, nrFields);
      if (!cents) return;
      const channel = channelOf(row.transaction_type);
      nonRevenue.cents += cents; nonRevenue.count += 1;
      if (channel === 'cash') nonRevenue.cash += cents;
      nonRevenue.byChannel[channel] += cents;
      nrFields.forEach(field => { nonRevenue.byField[field] += toCents(row[field]); });
      nonRevenue.rows.push(row);
      const d = day(row.entry_date);
      d.nonRev += cents;
      d['nr' + channel[0].toUpperCase() + channel.slice(1)] += cents;
    });
    let receivedTotal = 0;
    received.forEach(row => {
      const cents = rowCents(row, receivedFields);
      const channel = channelOf(row.transaction_type);
      channels[channel].cents += cents;
      channels[channel].count += 1;
      receivedTotal += cents;
      const type = row.transaction_type || 'Cash';
      const entry = byType.get(type) || { type, channel, cents: 0, count: 0 };
      entry.cents += cents;
      entry.count += 1;
      byType.set(type, entry);
      receivedFields.forEach(field => { byReceivedColumn[field] += toCents(row[field]); });
      const d = day(row.entry_date);
      d[channel] += cents;
      d.received += cents;
    });

    let expensesTotal = 0;
    let expensesCash = 0;
    const byExpenseColumn = Object.fromEntries(expenseFields.map(field => [field, 0]));
    const byExpenseType = new Map();
    expenses.forEach(row => {
      const cents = rowCents(row, expenseFields);
      expensesTotal += cents;
      const cash = app.isCashType(row.transaction_type || 'Cash');
      if (cash) expensesCash += cents;
      expenseFields.forEach(field => { byExpenseColumn[field] += toCents(row[field]); });
      const type = row.transaction_type || 'Cash';
      const entry = byExpenseType.get(type) || { type, cents: 0, count: 0, cash };
      entry.cents += cents;
      entry.count += 1;
      byExpenseType.set(type, entry);
      const d = day(row.entry_date);
      d.expenses += cents;
      if (cash) d.expensesCash += cents;
    });

    // Saved reconciliations: charges, report totals, differences.
    const live = liveRecon(collections.filter(item => inRange(item.report_date)), days);
    const recon = { days: 0, posExtra: 0, extraLines: [], linkFees: 0, posFees: 0, linkGross: 0, linkNet: 0, posSales: 0, posSalesNet: 0, posNet: 0, carNonCash: 0, carLink: 0, carCard: 0, carBank: 0, linkDiff: 0, posDiff: 0, diffDays: [], softDays: [], refundsInReports: 0 };
    collections.filter(item => inRange(item.report_date)).forEach(item => {
      const t = item.totals || {};
      recon.days += 1;
      recon.linkFees += t.linkFees || 0;
      recon.posFees += t.posFees || 0;
      recon.linkGross += t.linkReport || 0;
      recon.linkNet += t.linkNet || 0;
      recon.posSales += t.posReport || 0;
      recon.posSalesNet += t.posSalesNet ?? ((t.posReport || 0) - (t.posFees || 0));
      recon.posNet += t.posNet || 0;
      // v106: other bank charges (fraud shield, slice fee…), already inside the net payable
      recon.posExtra += t.posExtra || 0;
      (t.posExtraLines || []).forEach(line => recon.extraLines.push({ ...line, day: item.report_date }));
      recon.carNonCash += t.nonCash || 0;
      recon.carLink += t.link || 0;
      recon.carCard += t.pos || 0;
      recon.carBank += t.bank || 0;
      const L = live.get(item.report_date);
      recon.linkDiff += L.link;
      recon.posDiff += L.pos;
      recon.refundsInReports += t.refunds || 0;
      // version 2: differences can be resolved / ignored, fils differences are "small".
      // v119: the state NOW — Received as it is today against the reports — not the one of the import (liveRecon)
      const open = L.state === 'open', soft = ['small', 'timing', 'resolved', 'import'].includes(L.state);
      if (open) recon.diffDays.push(item.report_date);
      if (soft) recon.softDays.push(item.report_date);
      const d = day(item.report_date);
      d.charges += (t.linkFees || 0) + (t.posFees || 0);
      d.otherDed += t.posExtra || 0;   // v127: apart from the charges, in its own column
      d.recon = { ok: !open, soft, diff: L.diff, state: L.state, with: L.with, review: L.review, was: (t.linkDiff || 0) + (t.posDiff || 0), resolved: t.resolved || 0, small: t.smallCount || 0, files: item.files || [] };
    });

    const refundList = refunds.filter(item => inRange(item.refund_date));
    let refundsCents = refundList.reduce((sum, item) => sum + toCents(item.amount), 0);
    let refundFees = refundList.reduce((sum, item) => sum + toCents(item.fee_returned), 0);
    refundList.forEach(item => { day(item.refund_date).refunds += toCents(item.amount); });
    if (!refundList.length && recon.refundsInReports) { refundsCents = recon.refundsInReports; refundFees = 0; }

    const nonCash = channels.card.cents + channels.link.cents + channels.bank.cents + channels.other.cents;
    const charges = recon.linkFees + recon.posFees;
    const otherDed = recon.posExtra;   // v127: slice fee, fraud shield, loan recovery… taken by the bank besides the charges
    const netAfter = nonCash - charges - otherDed - (refundsCents - refundFees);

    // Days with card / link money in Received but no saved reconciliation.
    const unreconciled = [...days.values()].filter(d => (d.card || d.link) && !d.recon).map(d => d.date).sort();
    const untold = refundList.filter(item => !item.emailed_at && !item.whatsapp_at && !item.told_at);   // v119: told_at = told from Refunds

    const cashCounts = app.cashCounts().filter(item => inRange(item.count_date));

    // Expenses report: suppliers and largest entries.
    const supplierMap = new Map();
    expenses.forEach(row => {
      const name = String(row.supplier || row.spent_by || '(no supplier)').trim() || '(no supplier)';
      const entry = supplierMap.get(name.toUpperCase()) || { label: name, cents: 0, count: 0 };
      entry.cents += rowCents(row, expenseFields);
      entry.count += 1;
      supplierMap.set(name.toUpperCase(), entry);
    });
    const topSuppliers = [...supplierMap.values()].sort((a, b) => b.cents - a.cents).slice(0, 12);
    const largestExpenses = expenses.map(row => ({ row, cents: rowCents(row, expenseFields) })).sort((a, b) => b.cents - a.cents).slice(0, 10);
    const cashBook = buildCashBook(from, to, allReceivedFields, expenseFields);  // Cash Vault: Withdraw / Sold Cars cash is really in hand
    return {
      from, to,
      received, expenses,
      receivedTotal, expensesTotal, expensesCash,
      channels, byType: [...byType.values()].sort((a, b) => b.cents - a.cents),
      byReceivedColumn, byExpenseColumn, byExpenseType: [...byExpenseType.values()].sort((a, b) => b.cents - a.cents),
      days: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)),
      recon, refunds: refundList, refundsCents, refundFees,
      nonCash, charges, otherDed, netAfter, nonRevenue,
      unreconciled, untold, cashCounts,
      topSuppliers, largestExpenses, cashBook
    };
  }

  // Cash book: opening ledger cash, cash in / out, staff balance movements, expected
  // closing cash and the physical count of each day. The series runs over every
  // date (also before the period) so each counted day knows the previous count's
  // difference: "new" = the part of the difference that appeared on that day.
  let staffTxns = [];
  let cashDiffs = new Map();      // diff_date → saved review (SQL_010)
  let cashDiffsManaged = true;
  function cashSeries(receivedFields, expenseFields) {
    const canReceived = app.canViewReceived();
    const canExpenses = app.canViewExpenses();
    const cashIn = new Map(), cashOut = new Map(), staff = new Map();
    const add = (map, date, cents) => map.set(date, (map.get(date) || 0) + cents);
    if (canReceived) app.receivedRows().forEach(row => {
      if (!row.entry_date || !app.isCashType(row.transaction_type || 'Cash')) return;
      const cents = rowCents(row, receivedFields);
      if (cents) add(cashIn, row.entry_date, cents);
    });
    if (canExpenses) app.expenseRows().forEach(row => {
      if (!row.entry_date || !app.isCashType(row.transaction_type || 'Cash')) return;
      const cents = rowCents(row, expenseFields);
      if (cents) add(cashOut, row.entry_date, cents);
    });
    staffTxns.forEach(txn => { const cents = toCents(txn.amount); if (cents) add(staff, txn.txn_date, cents); });
    const counts = new Map(app.cashCounts().filter(item => item.count_date).map(item => [item.count_date, app.countCents(item)]));
    const dates = [...new Set([...cashIn.keys(), ...cashOut.keys(), ...staff.keys(), ...counts.keys()])].sort();
    let running = 0;
    let staffRun = 0;               // v83: cash held by staff (Staff Balance) at that moment
    let lastDiff = 0;
    let lastCountDate = null;
    const byDate = new Map();
    dates.forEach(date => {
      const inCents = cashIn.get(date) || 0;
      const outCents = cashOut.get(date) || 0;
      const staffCents = staff.get(date) || 0;
      const open = running;
      const staffOpen = staffRun;
      running += inCents - outCents - staffCents;
      staffRun += staffCents;
      const counted = counts.has(date) ? counts.get(date) : null;
      const diff = counted == null ? null : counted - running;
      const row = { date, open, staffOpen, staffClose: staffRun, in: inCents, out: outCents, staff: staffCents, close: running, counted, diff,
        prevDiff: lastDiff, prevCountDate: lastCountDate, newDiff: diff == null ? null : diff - lastDiff };
      if (diff != null) { lastDiff = diff; lastCountDate = date; }
      byDate.set(date, row);
    });
    return { dates, byDate, complete: canReceived && canExpenses && app.canViewCash() };
  }
  // Everything the cash book of one day needs, also for days without movements
  function cashDay(date) {
    const series = data?.cashBook?.series;
    if (!series) return null;
    if (series.byDate.has(date)) return series.byDate.get(date);
    const before = series.dates.filter(d => d < date).pop();
    const prev = before ? series.byDate.get(before) : null;
    const counted = [...series.dates].filter(d => d < date && series.byDate.get(d).diff != null).pop();
    const lastDiff = counted ? series.byDate.get(counted).diff : 0;
    const sb = prev ? (prev.staffClose || 0) : 0;
    return { date, open: prev ? prev.close : 0, staffOpen: sb, staffClose: sb, in: 0, out: 0, staff: 0, close: prev ? prev.close : 0, counted: null, diff: null, prevDiff: lastDiff, prevCountDate: counted || null, newDiff: null };
  }
  function buildCashBook(from, to, receivedFields, expenseFields) {
    const series = cashSeries(receivedFields, expenseFields);
    const inPeriod = series.dates.filter(date => date >= from && date <= to);
    const before = series.dates.filter(date => date < from).pop();
    const opening = before ? series.byDate.get(before).close : 0;
    const rowsOut = inPeriod.map(date => series.byDate.get(date));
    const sum = key => rowsOut.reduce((total, row) => total + row[key], 0);
    const diffRows = rowsOut.filter(row => row.diff != null && row.diff !== 0);
    const review = row => cashDiffs.get(row.date);
    return {
      opening, closing: rowsOut.length ? rowsOut[rowsOut.length - 1].close : opening, rows: rowsOut, series,
      totalIn: sum('in'), totalOut: sum('out'), totalStaff: sum('staff'),
      complete: series.complete,
      countDiffDays: diffRows.length,
      // days whose difference is not reviewed yet (or changed since it was reviewed)
      openDiffs: diffRows.filter(row => { const r = review(row); return !r || !['resolved', 'explained'].includes(r.status) || toCents(r.difference) !== row.diff; }).length,
      newDiffDays: rowsOut.filter(row => row.newDiff != null && row.newDiff !== 0).length
    };
  }

  // Payment-link payouts: the provider pays every Monday (configurable) for the
  // previous Monday–Sunday. Gross from Received (Link type), fees from saved daily
  // reconciliations, estimated with the average rate on days without one.
  let linkWeek = null;      // Monday (ISO) of the week shown in detail
  let collectionRows = [];
  const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const mondayOf = iso => { const date = parseIso(iso); const shift = (date.getDay() + 6) % 7; date.setDate(date.getDate() - shift); return isoOf(date); };
  function payoutDate(weekStart) {
    const target = WEEKDAYS.indexOf(String(app.getCompany().link_payout_day || 'Monday').trim().toLowerCase());
    let date = addDays(weekStart, 7); // the Monday after the week
    if (target >= 0) while (parseIso(date).getDay() !== target) date = addDays(date, 1);
    return date;
  }
  function linkRate() {
    const rows = collectionRows.filter(item => (item.totals?.linkReport || 0) > 0 && item.totals?.linkFees != null);
    const gross = rows.reduce((sum, item) => sum + item.totals.linkReport, 0);
    const fees = rows.reduce((sum, item) => sum + item.totals.linkFees, 0);
    return gross ? fees / gross : null;
  }
  function linkWeekData(weekStart) {
    const receivedFields = app.receivedColumns().map(([, field]) => field);
    const rate = linkRate();
    const byDate = new Map(collectionRows.map(item => [item.report_date, item.totals || {}]));
    const days = [];
    for (let i = 0; i < 7; i += 1) {
      const date = addDays(weekStart, i);
      const rowsOfDay = app.canViewReceived() ? app.receivedRows().filter(row => row.entry_date === date && channelOf(row.transaction_type) === 'link') : [];
      const received = rowsOfDay.reduce((sum, row) => sum + rowCents(row, receivedFields), 0);
      const t = byDate.get(date);
      // v30.1: a day with a saved link report uses the provider's own figures (what is really paid out —
      // the same as the Summary's "Received in bank → Link"); other days are estimated from Received.
      // v94: the EXPECTED link payment is what the provider pays into the bank: the NET of the link report — the same
      // figure as the Summary's "Received in bank (net) → Link". Days without a link report yet: the link payments in
      // Received less the usual charge rate (estimated).
      const actual = Boolean(t && t.linkReport != null);
      const gross = actual ? t.linkReport : received;
      const sales = actual ? (t.linkNet != null ? t.linkNet : t.linkReport - (t.linkFees || 0)) : received - (rate != null ? Math.round(received * rate) : 0);
      // v105: refunds in the link report are taken out of the payout (their net: the refund less the charges given back)
      const refunds = actual ? (t.linkRefundsNet || 0) : 0;
      const net = sales - refunds;
      days.push({ date, count: rowsOfDay.length, gross, fees: gross - sales, refunds, refundCount: actual ? (t.linkRefundsCount || 0) : 0, net, actual, received, future: date > app.today() });
    }
    const gross = days.reduce((sum, d) => sum + d.gross, 0);
    const fees = days.reduce((sum, d) => sum + d.fees, 0);
    const refunds = days.reduce((sum, d) => sum + d.refunds, 0);
    const net = days.reduce((sum, d) => sum + d.net, 0);
    return { refunds, weekStart, weekEnd: addDays(weekStart, 6), payout: payoutDate(weekStart), days, gross, expected: net, fees, net, count: days.reduce((sum, d) => sum + d.count, 0), estimated: days.some(d => d.gross && !d.actual), rate };
  }

  function linkPayoutHtml() {
    if (!app.canViewReceived()) return '';
    const today = app.today();
    const current = mondayOf(today);
    const week = linkWeek || current;
    const shown = linkWeekData(week);
    const payouts = app.getLinkPayouts();
    const dayName = iso => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][parseIso(iso).getDay()];
    const weekTitle = w => (w.weekStart === current ? 'This week' : w.weekStart === addDays(current, -7) ? 'Last week' : w.weekStart === addDays(current, 7) ? 'Next week' : `Week of ${dmy(w.weekStart)}`);
    const daysLeft = Math.max(0, Math.round((parseIso(addDays(current, 6)) - parseIso(today)) / 86400000));
    // the other tile: last week (and its payout status) when this week is shown, otherwise this week
    const side = linkWeekData(week === current ? addDays(current, -7) : current);
    const weekOptions = Array.from({ length: 14 }, (_, i) => addDays(current, 7 - 7 * i)).map(start => {
      const end = addDays(start, 6);
      const name = start === current ? 'This week' : start === addDays(current, -7) ? 'Last week' : start === addDays(current, 7) ? 'Next week' : '';
      return { start, label: `${name ? name + ' · ' : ''}${dmy(start).slice(0, 5)} – ${dmy(end)} · pays ${dmy(payoutDate(start)).slice(0, 5)}` };
    });
    if (!weekOptions.some(w => w.start === week)) weekOptions.push({ start: week, label: `${dmy(week).slice(0, 5)} – ${dmy(addDays(week, 6))} · pays ${dmy(payoutDate(week)).slice(0, 5)}` });

    const history = Array.from({ length: 8 }, (_, i) => linkWeekData(addDays(current, -7 * (i + 1))));
    const status = w => {
      const record = payouts[w.weekStart];
      if (record) return `<span class="rp-pill ok" title="${escapeHtml(record.note || '')}">Received ${record.amount != null ? 'AED ' + money(record.amount) : ''}${record.amount != null && record.amount !== w.expected ? ` (AED ${record.amount - w.expected > 0 ? '+' : '−'}${money(Math.abs(record.amount - w.expected))})` : ''}</span>${app.canMarkPayouts() ? ` <button type="button" class="rp-link-btn" data-payout-undo="${w.weekStart}">undo</button>` : ''}`;
      if (w.payout > today) return '<span class="rp-pill grey">Upcoming</span>';
      if (!w.gross) return '<span class="rp-pill grey">Nothing due</span>';
      return `<span class="rp-pill ${w.payout === today ? 'warn' : 'bad'}">${w.payout === today ? 'Due today' : 'Not marked'}</span>${app.canMarkPayouts() ? ` <button type="button" class="rp-link-btn" data-payout-mark="${w.weekStart}" data-payout-net="${w.expected}">Mark received</button>` : ''}`;
    };
    return `
      <section class="rp-card rp-link-card">
        <header><h3>Payment-link payouts</h3><span>Paid every ${escapeHtml(app.getCompany().link_payout_day || 'Monday')} for the previous Monday–Sunday${shown.rate != null ? ` · charges ≈ ${(shown.rate * 100).toFixed(2)}%` : ''}</span></header>
        <div class="rp-week-nav">
          <button type="button" class="rp-step" data-week="prev" aria-label="Previous week">‹</button>
          <label class="rp-week-pick"><span>Week</span><select data-week-pick aria-label="Choose the week">
            ${weekOptions.map(w => `<option value="${w.start}" ${w.start === week ? 'selected' : ''}>${w.label}</option>`).join('')}
          </select></label>
          <button type="button" class="rp-step" data-week="next" aria-label="Next week">›</button>
          ${week !== current ? '<button type="button" class="rp-link-btn" data-week="current">Back to this week</button>' : ''}
          <span class="rp-week-payout">${shown.payout > today ? 'expected in the bank' : shown.payout === today ? 'due in the bank today' : 'was due in the bank'} <b>${dayName(shown.payout)} ${dmy(shown.payout)}</b></span>
        </div>
        <div class="rp-link-tiles">
          <div class="rp-link-tile ${week === current ? 'next' : 'due'} rp-main-tile ${shown.payout === today ? 'today' : ''}">
            <span>${weekTitle(shown)} · ${shown.payout > today ? 'expected' : shown.payout === today ? 'due today' : 'was due'} ${dayName(shown.payout)} ${dmy(shown.payout)}</span>
            <strong>AED ${money(shown.expected)}</strong>
            <small>Week ${dmy(shown.weekStart)} – ${dmy(shown.weekEnd)} · ${shown.count} link payment${shown.count === 1 ? '' : 's'} · received in bank (net), as in the Summary · gross AED ${money(shown.gross)} − charges AED ${money(shown.fees)}${shown.refunds ? ` − refunds AED ${money(shown.refunds)}` : ''}${shown.estimated ? ' (some days estimated: no link report yet)' : ''}${week === current && today < shown.weekEnd ? ` · so far, ${daysLeft} day${daysLeft === 1 ? '' : 's'} to go` : ''}</small>
            <div>${status(shown)}</div>
          </div>
          ${side ? `<div class="rp-link-tile ${side.payout <= today && !payouts[side.weekStart] && side.gross ? 'due' : 'side'}">
            <span>${weekTitle(side)} · ${side.payout > today ? 'expected' : side.payout === today ? 'due today' : 'was due'} ${dayName(side.payout)} ${dmy(side.payout)}</span>
            <strong>AED ${money(side.expected)}</strong>
            <small>Week ${dmy(side.weekStart)} – ${dmy(side.weekEnd)} · ${side.count} payment${side.count === 1 ? '' : 's'} · received in bank (net) · gross AED ${money(side.gross)}${side.estimated ? ' · charges estimated' : ''}</small>
            <div>${status(side)} <button type="button" class="rp-link-btn" data-week-go="${side.weekStart}">Show this week</button></div>
          </div>` : ''}
        </div>
        <table class="rp-table">
          <thead><tr><th>Day</th><th class="num">Payments</th><th class="num">Gross</th><th class="num">Charges</th><th class="num" title="Refunds in the link report: the provider takes their net out of the payout">Refunds</th><th class="num">Net</th><th>Source</th></tr></thead>
          <tbody>${shown.days.map(day => `<tr class="${day.future ? 'rp-future' : ''}"><td>${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][shown.days.indexOf(day)]} ${dmy(day.date)}</td><td class="num">${day.count || ''}</td><td class="num">${day.gross ? money(day.gross) : ''}</td><td class="num">${day.fees ? `−${money(day.fees)}` : ''}</td><td class="num">${day.refunds ? `<span title="${day.refundCount} refund${day.refundCount === 1 ? '' : 's'} in the link report">−${money(day.refunds)}</span>` : ''}</td><td class="num">${day.gross || day.refunds ? money(day.net) : ''}</td><td>${day.gross ? (day.actual ? '<span class="rp-pill ok">from link report</span>' : '<span class="rp-pill warn">charges estimated</span>') : ''}${day.actual && day.received !== day.gross ? ` <small title="Link payments entered in Received for this day">Received ${money(day.received)}</small>` : ''}</td></tr>`).join('')}</tbody>
          <tfoot><tr><td>Expected payout ${dmy(shown.payout)} (received in bank, net)</td><td class="num">${shown.count}</td><td class="num">${money(shown.gross)}</td><td class="num">−${money(shown.fees)}</td><td class="num">${shown.refunds ? `−${money(shown.refunds)}` : ''}</td><td class="num"><b>${money(shown.net)}</b></td><td>${status(shown)}</td></tr></tfoot>
        </table>
        <details class="rp-history"><summary>Last 8 weeks</summary>
          <table class="rp-table"><thead><tr><th>Week</th><th>Payout</th><th class="num">Payments</th><th class="num">Gross</th><th class="num">Charges</th><th class="num">Refunds</th><th class="num">Expected (net)</th><th>Status</th></tr></thead>
          <tbody>${history.map(w => `<tr><td>${dmy(w.weekStart)} – ${dmy(w.weekEnd)}</td><td>${dmy(w.payout)}</td><td class="num">${w.count || ''}</td><td class="num">${w.gross ? money(w.gross) : ''}</td><td class="num">${w.fees ? `−${money(w.fees)}` : ''}</td><td class="num">${w.refunds ? `−${money(w.refunds)}` : ''}</td><td class="num">${w.gross ? money(w.net) : ''}</td><td>${status(w)}</td></tr>`).join('')}</tbody></table>
        </details>
      </section>`;
  }

  // Show another week in Payment-link payouts (loads the saved reports of older weeks when needed)
  function setLinkWeek(start) {
    const current = mondayOf(app.today());
    linkWeek = start === current ? null : start;
    const needs = linkWeek && !collectionRows.some(item => item.report_date >= linkWeek && item.report_date <= addDays(linkWeek, 6));
    if (needs && linkWeek < addDays(current, -63)) load(); else render();
    document.getElementById('rp-sec-link')?.scrollIntoView({ block: 'nearest' });
  }

  async function load() {
    if (!period) period = presetPeriod('this-month');
    loading = true;
    render();
    try {
      await Promise.all([
        app.canViewExpenses() ? app.ensureExpensesLoaded().catch(() => {}) : null,
        app.canViewReceived() ? app.ensureReceivedLoaded().catch(() => {}) : null,
        app.ensureCashCountsLoaded?.().catch(() => {})
      ]);
      const length = daysIn(period.from, period.to);
      const previous = { from: addDays(period.from, -length), to: addDays(period.from, -1) };
      const weeksFrom = addDays(mondayOf(app.today()), -7 * 9);
      const earliest = [previous.from, weeksFrom, linkWeek || weeksFrom].sort()[0];
      const latest = [period.to, addDays(mondayOf(app.today()), 6), linkWeek ? addDays(linkWeek, 6) : period.to].sort().pop();
      const [collections, refunds, staff, diffs] = await Promise.all([
        app.canViewReceived() ? app.loadCollectionReports({ from: earliest, to: latest }).catch(() => ({ rows: [], managed: false })) : { rows: [], managed: true },
        app.loadRefunds({ from: previous.from, to: period.to }).catch(() => ({ rows: [], managed: false })),
        app.canViewCash() ? app.loadStaffTransactions().catch(() => []) : [],
        app.loadCashDifferences ? app.loadCashDifferences({}).catch(() => ({ rows: [], managed: false })) : { rows: [], managed: false },
        app.call && app.canViewReceived() ? app.call('cc_recon_reviews').then(list => { reconReviews = new Map((list || []).map(r => [r.report_date, r])); }).catch(() => {}) : null
      ]);
      staffTxns = staff || [];
      cashDiffs = new Map((diffs.rows || []).map(item => [item.diff_date, item]));
      cashDiffsManaged = diffs.managed !== false;
      collectionRows = collections.rows;
      refundRows = refunds.rows || [];
      collectionsManaged = collections.managed;
      refundsManaged = refunds.managed;
      const before = summarise(previous.from, previous.to, collections.rows, refunds.rows);
      data = summarise(period.from, period.to, collections.rows, refunds.rows);
      data.previous = before;
      data.previousLabel = `${dmy(previous.from)} – ${dmy(previous.to)}`;
      stale = false;
    } catch (error) {
      app.showToast(`Reports could not be prepared: ${error?.message || error}`, true);
    } finally {
      loading = false;
      render();
    }
  }

  // ---- Rendering --------------------------------------------------------------------
  function delta(now, before, { invert = false } = {}) {
    if (!before && !now) return '';
    if (!before) return '<span class="rp-delta up">new</span>';
    const change = ((now - before) / Math.abs(before)) * 100;
    if (Math.abs(change) < 0.05) return '<span class="rp-delta flat">±0%</span>';
    const good = invert ? change < 0 : change > 0;
    return `<span class="rp-delta ${good ? 'up' : 'down'}" title="Previous period: AED ${money(before)}">${change > 0 ? '▲' : '▼'} ${Math.abs(change).toFixed(1)}%</span>`;
  }

  // v127: other deductions of the bank by type (each new type of the report gets its own line by itself)
  const dedSign = cents => `${cents < 0 ? '+' : '−'}${money(Math.abs(cents))}`;
  function dedTypes(lines) {
    const map = new Map(); (lines || []).forEach(line => { const label = String(line.label || 'Other').replace(/\s·\scard\s.*$/, ''), x = map.get(label) || { label, cents: 0, n: 0 }; x.cents += line.cents || 0; x.n += 1; map.set(label, x); });
    return [...map.values()].sort((a, b) => Math.abs(b.cents) - Math.abs(a.cents));
  }
  // Key figures shared by the screen, the PDF and the Excel file (v30 layout)
  function keyFigures(d) {
    const out = [];
    const showReceived = app.canViewReceived(), showExpenses = app.canViewExpenses();
    const actual = d.receivedTotal - d.charges - d.otherDed - (d.refundsCents - d.refundFees);
    if (showReceived) {
      out.push(['Total collection', d.receivedTotal, `${d.received.length} entries · without withdraw & sold cars`]);
      out.push(['Card payments', d.channels.card.cents, `${d.channels.card.count} entries · card machine (POS)`]);
      out.push(['Bank transfer', d.channels.bank.cents + d.channels.other.cents, `${d.channels.bank.count + d.channels.other.count} entries`]);
      out.push(['Link payment', d.channels.link.cents, `${d.channels.link.count} entries`]);
      out.push(['Cash received', d.channels.cash.cents, `${d.channels.cash.count} entries · without withdraw & sold cars`]);
      out.push(['Bank & link charges', -d.charges, `${pct(d.charges, d.channels.card.cents + d.channels.link.cents)} of card + link`]);
      if (d.otherDed) out.push(['Other deduction', -d.otherDed, `taken by the bank: ${dedTypes(d.recon.extraLines).map(x => `${x.label} ${money(x.cents)}`).join(', ')}`]);
      if (d.refundsCents) out.push(['Card refunds (net of fees back)', -(d.refundsCents - d.refundFees), `${d.refunds.length} refunds · fees back ${money(d.refundFees)}`]);
      out.push(['Actual received', actual, `total collection − charges${d.otherDed ? ' − other deduction' : ''} − card refunds`]);
      if (showExpenses) out.push(['Expenses', -d.expensesTotal, `${d.expenses.length} entries · cash ${money(d.expensesCash)}`], ['Net received', actual - d.expensesTotal, 'actual received − expenses']);
      NON_REVENUE.forEach(([label, field]) => out.push([`${label} (not revenue)`, d.nonRevenue.byField[field] || 0, 'counted in Cash Vault']));
    } else {
      out.push(['Card refunds', -d.refundsCents, `${d.refunds.length} refunds`]);
      if (showExpenses) out.push(['Expenses', -d.expensesTotal, `${d.expenses.length} entries · cash ${money(d.expensesCash)}`]);
    }
    return out;
  }

  function kpi(label, cents, note, { tone = '', prev = null, invert = false, sub = '' } = {}) {
    return `<div class="rp-kpi ${tone}"><span>${label}</span><strong>AED ${money(cents)}</strong><small>${note}${prev != null ? ` ${delta(cents, prev, { invert })}` : ''}</small>${sub ? `<em>${sub}</em>` : ''}</div>`;
  }

  function chartSvg(days, monthly) {
    const series = monthly ? groupMonthly(days) : days;
    if (!series.length) return '<p class="rp-empty">Nothing received in this period.</p>';
    const width = 920;
    const height = 210;
    const left = 46;
    const bottom = 26;
    const top = 10;
    const max = Math.max(1, ...series.map(item => Math.max(CHANNELS.reduce((sum, channel) => sum + Math.max(0, item[channel.key]), 0), item.expenses)));
    const scale = (height - bottom - top) / max;
    const slot = (width - left - 8) / series.length;
    const barWidth = Math.max(3, Math.min(34, slot * 0.62));
    const ticks = 4;
    let svg = `<svg viewBox="0 0 ${width} ${height}" class="rp-chart" role="img" aria-label="Received per ${monthly ? 'month' : 'day'} by channel">`;
    for (let i = 0; i <= ticks; i += 1) {
      const value = (max / ticks) * i;
      const y = height - bottom - value * scale;
      svg += `<line x1="${left}" x2="${width - 4}" y1="${y}" y2="${y}" class="rp-grid"/><text x="${left - 6}" y="${y + 3}" class="rp-axis" text-anchor="end">${short(value)}</text>`;
    }
    const labelEvery = Math.ceil(series.length / 16);
    series.forEach((item, index) => {
      const x = left + slot * index + (slot - barWidth) / 2;
      let y = height - bottom;
      const tip = [`${monthly ? item.label : dmy(item.date)}`, ...CHANNELS.filter(channel => item[channel.key]).map(channel => `${channel.label}: ${money(item[channel.key])}`), `Received: ${money(item.received)}`, `Expenses: ${money(item.expenses)}`].join('\n');
      svg += `<g><title>${escapeHtml(tip)}</title>`;
      CHANNELS.forEach(channel => {
        const value = Math.max(0, item[channel.key]);
        if (!value) return;
        const h = value * scale;
        y -= h;
        svg += `<rect x="${x}" y="${y}" width="${barWidth}" height="${Math.max(0.5, h)}" fill="${channel.color}" rx="1.5"/>`;
      });
      svg += `<rect x="${x}" y="${top}" width="${barWidth}" height="${height - bottom - top}" fill="transparent"/></g>`;
      if (item.expenses) {
        const ey = height - bottom - item.expenses * scale;
        svg += `<line x1="${x - 2}" x2="${x + barWidth + 2}" y1="${ey}" y2="${ey}" class="rp-exp-mark"><title>Expenses AED ${money(item.expenses)}</title></line>`;
      }
      if (index % labelEvery === 0) svg += `<text x="${x + barWidth / 2}" y="${height - 8}" class="rp-axis" text-anchor="middle">${monthly ? item.short : item.date.slice(8)}</text>`;
    });
    svg += '</svg>';
    return svg;
  }

  function groupMonthly(days) {
    const map = new Map();
    days.forEach(d => {
      const key = d.date.slice(0, 7);
      if (!map.has(key)) map.set(key, { key, label: `${MONTHS_LONG[Number(key.slice(5)) - 1]} ${key.slice(0, 4)}`, short: `${MONTHS[Number(key.slice(5)) - 1]} ${key.slice(2, 4)}`, cash: 0, card: 0, link: 0, bank: 0, other: 0, received: 0, nonRev: 0, expenses: 0, expensesCash: 0, charges: 0, otherDed: 0, refunds: 0, reconDays: 0, diffDays: 0 });
      const m = map.get(key);
      ['cash', 'card', 'link', 'bank', 'other', 'received', 'nonRev', 'expenses', 'expensesCash', 'charges', 'otherDed', 'refunds'].forEach(field => { m[field] += d[field] || 0; });
      if (d.recon) { m.reconDays += 1; if (!d.recon.ok) m.diffDays += 1; }
    });
    return [...map.values()].sort((a, b) => a.key.localeCompare(b.key));
  }

  function bars(list, total, colorFor = () => '#126449') {
    return list.map(item => `<div class="rp-bar-row"><span class="rp-bar-label">${escapeHtml(item.label)}</span><span class="rp-bar"><i style="width:${total ? Math.max(0.5, (Math.abs(item.cents) / total) * 100) : 0}%;background:${colorFor(item)}"></i></span><span class="rp-bar-value">AED ${money(item.cents)}</span><span class="rp-bar-pct">${pct(item.cents, total)}</span></div>`).join('');
  }

  const DIFF_STATUS = {
    open: { label: 'Open', tone: 'bad' }, investigating: { label: 'Investigating', tone: 'warn' },
    explained: { label: 'Explained', tone: 'info' }, resolved: { label: 'Resolved', tone: 'ok' }
  };
  const signed = cents => `${cents > 0 ? '+' : cents < 0 ? '−' : ''}${money(Math.abs(cents))}`;
  function reviewChip(row) {
    if (row.diff == null || row.diff === 0) return '';
    const r = cashDiffs.get(row.date);
    if (!r) return `<span class="rp-pill warn">To review</span>`;
    const st = DIFF_STATUS[r.status] || DIFF_STATUS.open;
    const changed = toCents(r.difference) !== row.diff;
    return `<span class="rp-pill ${st.tone}" title="${escapeHtml([r.reason, r.note].filter(Boolean).join(' · '))}">${st.label}</span>${changed ? ' <span class="rp-pill warn" title="The difference changed after it was reviewed">changed</span>' : ''}`;
  }
  let cbOnlyDiff = false;
  function cashBookHtml(d) {
    const book = d.cashBook;
    if (!app.canViewReceived() && !app.canViewExpenses()) return '';
    const rows = cbOnlyDiff ? book.rows.filter(row => row.diff != null && row.diff !== 0) : book.rows;
    const resolved = book.rows.filter(row => row.diff && cashDiffs.get(row.date) && ['resolved', 'explained'].includes(cashDiffs.get(row.date).status) && toCents(cashDiffs.get(row.date).difference) === row.diff).length;
    return `<section class="rp-card" id="rp-sec-cash">
      <header><h3>Cash book</h3><span>${book.complete ? 'Opening and closing match the Cash Vault (Available Cash)' : 'Partial: some sections are not visible to this user'}</span></header>
      <div class="rp-cash-tiles">
        <div><span>Opening cash ${dmy(d.from)}</span><strong>AED ${money(book.opening)}</strong></div>
        <div class="in"><span>Cash received</span><strong>AED +${money(book.totalIn)}</strong></div>
        <div class="out"><span>Cash expenses</span><strong>AED −${money(book.totalOut)}</strong></div>
        <div class="out"><span>Staff balance movements</span><strong>${book.totalStaff ? `AED ${book.totalStaff > 0 ? '−' : '+'}${money(Math.abs(book.totalStaff))}` : '0.00'}</strong></div>
        <div class="close"><span>Expected closing cash</span><strong>AED ${money(book.closing)}</strong></div>
      </div>
      ${book.countDiffDays ? `<div class="cd-bar">
        <span class="cd-sum"><b>${book.countDiffDays}</b> day${book.countDiffDays === 1 ? '' : 's'} with a difference · <b>${book.newDiffDays}</b> where it started · <b class="${book.openDiffs ? 'cd-bad' : 'cd-ok'}">${book.openDiffs}</b> to review · <b>${resolved}</b> resolved</span>
        <span class="cd-help">A difference carries on to the next days until it is fixed: look at <b>New that day</b> to find the day it started. Click a day to investigate.</span>
        <label class="cd-only"><input type="checkbox" data-cb="only" ${cbOnlyDiff ? 'checked' : ''}> Only days with a difference</label>
        ${cashDiffsManaged ? '' : '<span class="rp-pill warn">Run migrations/SQL_010.sql to save reviews</span>'}
      </div>` : ''}
      ${book.rows.length ? `<div class="rp-scroll"><table class="rp-table rp-daily rp-clickable">
        <thead><tr><th>Date</th><th class="num">Opening</th><th class="num">Cash in</th><th class="num">Cash out</th><th class="num">Staff</th><th class="num">Expected close</th><th class="num">Counted</th><th class="num">Difference</th><th class="num" title="Part of the difference that appeared on this day (difference minus the previous count’s difference)">New that day</th><th>Review</th></tr></thead>
        <tbody>${rows.map(row => `<tr data-day="${row.date}" data-focus="cash" title="Open the day report for ${dmy(row.date)}"><td><span class="rp-daylink">${dmy(row.date)}</span> <small>${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][parseIso(row.date).getDay()]}</small></td><td class="num">${money(row.open)}</td><td class="num">${row.in ? `+${money(row.in)}` : ''}</td><td class="num">${row.out ? `−${money(row.out)}` : ''}</td><td class="num">${row.staff ? `${row.staff > 0 ? '−' : '+'}${money(Math.abs(row.staff))}` : ''}</td><td class="num strong">${money(row.close)}</td><td class="num">${row.counted == null ? '<small>no count</small>' : money(row.counted)}</td><td class="num">${row.diff == null ? '' : row.diff === 0 ? '<span class="rp-pill ok">✓ 0.00</span>' : `<span class="rp-pill ${Math.abs(row.diff) <= 100 ? 'warn' : 'bad'}">${signed(row.diff)}</span>`}</td><td class="num">${row.newDiff == null ? '' : row.newDiff === 0 ? (row.diff ? '<small class="rp-carried" title="Same difference as the previous count: carried forward">carried</small>' : '') : `<b class="${row.newDiff < 0 ? 'rp-neg-text' : 'rp-pos-text'}">${signed(row.newDiff)}</b>`}</td><td>${reviewChip(row)}</td></tr>`).join('') || '<tr><td colspan="10" class="rp-empty">No day with a difference in this period.</td></tr>'}</tbody>
        <tfoot><tr><td>Period</td><td class="num">${money(book.opening)}</td><td class="num">+${money(book.totalIn)}</td><td class="num">−${money(book.totalOut)}</td><td class="num">${book.totalStaff ? signed(-book.totalStaff) : ''}</td><td class="num">${money(book.closing)}</td><td></td><td>${book.countDiffDays ? `<span class="rp-pill bad">${book.countDiffDays} day${book.countDiffDays === 1 ? '' : 's'} differ</span>` : ''}</td><td></td><td></td></tr></tfoot>
      </table></div>` : '<p class="rp-empty">No cash movements in this period.</p>'}
    </section>`;
  }

  function expensesReportHtml(d, expenseColumns) {
    if (!app.canViewExpenses()) return '';
    const cashShare = d.expensesTotal ? d.expensesCash / d.expensesTotal : 0;
    return `<section class="rp-card" id="rp-sec-expenses">
      <header><h3>Expenses report</h3><span>${d.expenses.length} entries · AED ${money(d.expensesTotal)} · cash ${(cashShare * 100).toFixed(0)}% ${delta(d.expensesTotal, d.previous.expensesTotal, { invert: true })}</span></header>
      <div class="rp-grid-3">
        <div><h4>By category</h4><div class="rp-bars">${bars(expenseColumns, d.expensesTotal, () => '#b5542c')}</div></div>
        <div><h4>By supplier (top ${d.topSuppliers.length})</h4><div class="rp-bars">${bars(d.topSuppliers.map(item => ({ label: `${item.label} (${item.count})`, cents: item.cents })), d.expensesTotal, () => '#6b5bd6')}</div></div>
        <div><h4>By payment type</h4><div class="rp-bars">${bars(d.byExpenseType.map(item => ({ label: `${item.type}${item.cash ? ' (cash)' : ''}`, cents: item.cents })), d.expensesTotal, item => (/\(cash\)/.test(item.label) ? '#c98a1a' : '#5d6b82'))}</div>
          <h4 class="rp-sub-h">Largest expenses</h4>
          <table class="rp-table rp-compact"><tbody>${d.largestExpenses.map(({ row, cents }) => `<tr><td>${dmy(row.entry_date)}</td><td>${escapeHtml(row.supplier || row.spent_by || '—')}<small> ${escapeHtml(row.invoice_number || '')}</small></td><td class="num">${money(cents)}</td></tr>`).join('')}</tbody></table>
        </div>
      </div>
    </section>`;
  }

  function render() {
    if (!period) period = presetPeriod('this-month');
    if (mode === 'summary') { renderSummary(); return; }
    pane.classList.remove('rp-summary-mode');
    const controls = `
      <div class="pane-heading rp-heading">
        <div>
          <p class="eyebrow">INSIGHTS</p>
          <h2>Reports</h2>
          <p class="muted heading-description">Collections, bank charges, refunds and expenses for any period. Calculated from your sheets and the saved daily reconciliations.</p>
        </div>
        <div class="rp-actions">
          <button class="button button-outline" type="button" data-rp="print">${ico('print')}Print</button>
          ${canExport() ? `<button class="button button-outline" type="button" data-rp="excel">${ico('xls')}Excel</button>
          <button class="button button-primary" type="button" data-rp="pdf">${ico('pdf')}PDF report</button>` : ''}
        </div>
      </div>
      <div class="rp-period">
        <div class="rp-month">
          <button type="button" class="rp-step" data-rp="prev" aria-label="Previous period">‹</button>
          <div class="rp-period-label"><strong>${escapeHtml(period.label)}</strong><small>${dmy(period.from)} – ${dmy(period.to)} · ${daysIn(period.from, period.to)} day${daysIn(period.from, period.to) === 1 ? '' : 's'}</small></div>
          <button type="button" class="rp-step" data-rp="next" aria-label="Next period">›</button>
        </div>
        <div class="rp-presets">
          ${[['today', 'Today'], ['yesterday', 'Yesterday'], ['this-week', 'This week'], ['this-month', 'This month'], ['last-month', 'Last month'], ['last-30', 'Last 30 days'], ['quarter', 'This quarter'], ['year', 'This year']].map(([key, label]) => `<button type="button" data-preset="${key}" class="${period.preset === key ? 'on' : ''}">${label}</button>`).join('')}
        </div>
        <div class="rp-custom">
          <label><span>Month</span><input type="month" data-rp="month" value="${period.from.slice(0, 7)}"></label>
          <label><span>From</span><input type="date" data-rp="from" value="${period.from}"></label>
          <label><span>To</span><input type="date" data-rp="to" value="${period.to}"></label>
          <button type="button" class="sp-btn sp-btn-small" data-rp="apply">Apply</button>
        </div>
      </div>`;
    if (loading || !data) {
      pane.innerHTML = PCRAed.mark(`${controls}${(window.PCR && PCR.Skel) ? `<div class="card" style="padding:14px;margin-top:10px">${PCR.Skel.table(8)}</div>` : ''}`);
      return;
    }
    const d = data;
    const p = d.previous;
    const monthly = daysIn(d.from, d.to) > 62;
    const nonCashPrev = p.nonCash;
    const receivedColumns = app.receivedColumns().map(([label, field]) => ({ label, cents: d.byReceivedColumn[field] || 0 })).filter(item => item.cents).sort((a, b) => b.cents - a.cents);
    const expenseColumns = app.expenseColumns().map(([label, field]) => ({ label, cents: d.byExpenseColumn[field] || 0 })).filter(item => item.cents).sort((a, b) => b.cents - a.cents);
    const vat = d.byReceivedColumn.vat || 0;
    const channelRows = CHANNELS.filter(channel => d.channels[channel.key].count || channel.key !== 'other');
    const charges = { card: d.recon.posFees, link: d.recon.linkFees };
    const actual = d.receivedTotal - d.charges - d.otherDed - (d.refundsCents - d.refundFees);
    const actualPrev = p.receivedTotal - p.charges - (p.otherDed || 0) - (p.refundsCents - p.refundFees);
    const showReceived = app.canViewReceived();
    const showExpenses = app.canViewExpenses();
    const table = monthly ? groupMonthly(d.days) : d.days;
    const checks = [];
    if (showReceived && !collectionsManaged) checks.push({ tone: 'warn', text: 'Saved reconciliations are not available yet: run migrations/SQL_006.sql so bank charges and settlements appear here.' });
    if (!refundsManaged) checks.push({ tone: 'warn', text: 'Refund records are not available yet: run migrations/SQL_006.sql.' });
    if (d.unreconciled.length) checks.push({ tone: 'warn', text: `${d.unreconciled.length} day${d.unreconciled.length === 1 ? '' : 's'} with card or link collections but no saved reconciliation: ${d.unreconciled.slice(0, 12).map(dmy).join(', ')}${d.unreconciled.length > 12 ? '…' : ''}. Import that day's three reports (or press Save in the Collections tab).` });
    if (d.recon.diffDays.length) checks.push({ tone: 'bad', text: `${d.recon.diffDays.length} reconciled day${d.recon.diffDays.length === 1 ? '' : 's'} with differences: ${d.recon.diffDays.map(dmy).join(', ')}.` });
    if (d.untold.length) checks.push({ tone: 'warn', text: `${d.untold.length} refund${d.untold.length === 1 ? '' : 's'} not yet communicated to the customer.` });
    if (d.channels.other.count) checks.push({ tone: 'info', text: `${d.channels.other.count} Received entr${d.channels.other.count === 1 ? 'y has' : 'ies have'} a type that is not cash, card, link or bank (${d.byType.filter(item => item.channel === 'other').map(item => item.type).join(', ')}).` });
    if (d.recon.softDays.length) checks.push({ tone: 'info', text: `${d.recon.softDays.length} day${d.recon.softDays.length === 1 ? '' : 's'} settled: rounding (fils), the same amount on the next day, or resolved: ${d.recon.softDays.map(dmy).join(', ')}.` });
    if (d.cashBook.openDiffs) checks.push({ tone: 'warn', text: `${d.cashBook.openDiffs} day${d.cashBook.openDiffs === 1 ? '' : 's'} where the counted cash differs from the expected cash and is not resolved yet (${d.cashBook.newDiffDays} day${d.cashBook.newDiffDays === 1 ? '' : 's'} where a new difference started) — see Cash book, click a day to investigate.` });
    if (showReceived) {
      const due = linkWeekData(addDays(mondayOf(app.today()), -7));
      if (due.gross && due.payout <= app.today() && !app.getLinkPayouts()[due.weekStart]) checks.push({ tone: 'warn', text: `Payment-link payout of ${money(due.expected)} (net) for ${dmy(due.weekStart)} – ${dmy(due.weekEnd)} ${due.payout === app.today() ? 'is due today' : `was due on ${dmy(due.payout)}`}: mark it when it arrives.` });
    }
    if (showReceived && d.nonRevenue.cents) checks.push({ tone: 'info', text: `${money(d.nonRevenue.cents)} received as ${NON_REVENUE.map(([label, field]) => `${label} (${money(d.nonRevenue.byField[field] || 0)})`).join(' and ')} is shown on its own: it is not revenue, so it is left out of the collection totals. Cash Vault still counts it.` });
    if (!checks.length) checks.push({ tone: 'ok', text: 'All good: every day with card or link collections is reconciled without differences, and every refund was communicated.' });

    pane.innerHTML = PCRAed.mark(`${controls}
      <div class="rp-kpis">
        ${showReceived ? `
        ${kpi('Total collection', d.receivedTotal, `${d.received.length} entries · without withdraw &amp; sold cars`, { prev: p.receivedTotal, tone: 'green' })}
        ${kpi('Card payments', d.channels.card.cents, `${d.channels.card.count} entries · card machine (POS)`, { prev: p.channels.card.cents })}
        ${kpi('Bank transfer', d.channels.bank.cents + d.channels.other.cents, `${d.channels.bank.count + d.channels.other.count} entries${d.channels.other.count ? ` · incl. other types ${short(d.channels.other.cents)}` : ''}`, { prev: p.channels.bank.cents + p.channels.other.cents })}
        ${kpi('Link payment', d.channels.link.cents, `${d.channels.link.count} entries · paid out weekly`, { prev: p.channels.link.cents })}
        ${kpi('Cash received', d.channels.cash.cents, `${d.channels.cash.count} entries · without withdraw &amp; sold cars`, { prev: p.channels.cash.cents })}
        ${kpi('Bank &amp; link charges', d.charges, `${pct(d.charges, d.channels.card.cents + d.channels.link.cents)} of card + link · ${d.recon.days} reconciled day${d.recon.days === 1 ? '' : 's'}${d.refundsCents ? ` · card refunds ${short(d.refundsCents)}` : ''}`, { tone: 'red', prev: p.charges, invert: true })}
        ${d.otherDed || p.otherDed ? kpi('Other deduction', d.otherDed, dedTypes(d.recon.extraLines).map(x => `${escapeHtml(x.label)} ${short(x.cents)}`).join(' · ') || 'none in this period', { tone: 'red', prev: p.otherDed || 0, invert: true }) : ''}
        ${kpi('Actual received', actual, `total collection − charges${d.otherDed ? ' − other deduction' : ''} − card refunds`, { tone: 'blue', prev: actualPrev })}
        ${showExpenses ? kpi('Net received', actual - d.expensesTotal, `actual received − expenses ${short(d.expensesTotal)} (cash ${short(d.expensesCash)})`, { tone: actual - d.expensesTotal < 0 ? 'red' : 'green', prev: actualPrev - p.expensesTotal }) : ''}
        ${kpi('Withdraw', d.nonRevenue.byField.withdraw || 0, 'not revenue · counted in Cash Vault', { tone: 'amber', prev: p.nonRevenue.byField.withdraw || 0 })}
        ${kpi('Sold cars', d.nonRevenue.byField.sold_cars || 0, 'not revenue · counted in Cash Vault', { tone: 'amber', prev: p.nonRevenue.byField.sold_cars || 0 })}`
        : `${kpi('Card refunds', d.refundsCents, `${d.refunds.length || '—'} refund${d.refunds.length === 1 ? '' : 's'}`, { tone: 'red', prev: p.refundsCents, invert: true })}
        ${showExpenses ? kpi('Expenses', d.expensesTotal, `${d.expenses.length} entries · cash ${short(d.expensesCash)}`, { prev: p.expensesTotal, invert: true }) : ''}`}
      </div>
      <p class="rp-compare">▲▼ compared with the previous period (${escapeHtml(d.previousLabel)}).</p>

      <div class="rp-checks">${checks.map(check => `<div class="rp-check ${check.tone}">${escapeHtml(check.text)}</div>`).join('')}</div>

      <nav class="rp-jump">${[['rp-sec-link', 'Link payouts'], ['rp-sec-collections', 'Collections'], ['rp-sec-cash', 'Cash book'], ['rp-sec-expenses', 'Expenses'], ['rp-sec-daily', 'Day by day'], ['rp-sec-refunds', 'Refunds']].map(([id, label]) => `<a href="#${id}" data-jump="${id}">${label}</a>`).join('')}</nav>
      <div id="rp-sec-link">${linkPayoutHtml()}</div>

      ${showReceived ? `
      <div class="rp-grid-2" id="rp-sec-collections">
        <section class="rp-card">
          <header><h3>Collections by channel</h3><span>${d.received.length} entries</span></header>
          <table class="rp-table">
            <thead><tr><th>Channel</th><th class="num">Entries</th><th class="num">Received</th><th class="num">Share</th><th class="num">Charges</th><th class="num">Net</th></tr></thead>
            <tbody>
              ${channelRows.map(channel => { const c = d.channels[channel.key]; const fee = charges[channel.key] || 0; return `<tr><td><i class="rp-dot" style="background:${channel.color}"></i>${channel.label}</td><td class="num">${c.count}</td><td class="num">${money(c.cents)}</td><td class="num">${pct(c.cents, d.receivedTotal)}</td><td class="num">${fee ? `−${money(fee)}` : '—'}</td><td class="num">${money(c.cents - fee)}</td></tr>`; }).join('')}
              ${d.refundsCents ? `<tr class="rp-neg"><td><i class="rp-dot" style="background:#a3321f"></i>Card refunds</td><td class="num">${d.refunds.length || ''}</td><td class="num">−${money(d.refundsCents)}</td><td class="num"></td><td class="num">+${money(d.refundFees)}</td><td class="num">−${money(d.refundsCents - d.refundFees)}</td></tr>` : ''}
              ${d.otherDed ? `<tr class="rp-neg"><td><i class="rp-dot" style="background:#7c3aed"></i>Other deduction <small>${dedTypes(d.recon.extraLines).map(x => escapeHtml(x.label)).join(', ')}</small></td><td class="num">${d.recon.extraLines.length || ''}</td><td class="num"></td><td class="num"></td><td class="num">${dedSign(d.otherDed)}</td><td class="num">${dedSign(d.otherDed)}</td></tr>` : ''}
              <tr class="rp-total"><td>Total collection</td><td class="num">${d.received.length}</td><td class="num">${money(d.receivedTotal - d.refundsCents)}</td><td class="num"></td><td class="num">−${money(d.charges + d.otherDed - d.refundFees)}</td><td class="num">${money(d.receivedTotal - d.refundsCents - d.charges - d.otherDed + d.refundFees)}</td></tr>
              ${d.nonRevenue.cents ? `<tr class="rp-nonrev-row"><td><i class="rp-dot" style="background:#d97706"></i>Withdraw &amp; sold cars <small>not revenue</small></td><td class="num">${d.nonRevenue.count}</td><td class="num">${money(d.nonRevenue.cents)}</td><td class="num"></td><td class="num"></td><td class="num"><small>${NON_REVENUE.map(([label, field]) => `${label} ${short(d.nonRevenue.byField[field] || 0)}`).join(' · ')}</small></td></tr>` : ''}
            </tbody>
          </table>
          <div class="rp-share">${CHANNELS.map(channel => d.channels[channel.key].cents > 0 ? `<i style="width:${(d.channels[channel.key].cents / Math.max(1, d.receivedTotal)) * 100}%;background:${channel.color}" title="${channel.label} ${pct(d.channels[channel.key].cents, d.receivedTotal)}"></i>` : '').join('')}</div>
          <div class="rp-types">${d.byType.map(item => `<span><i class="rp-dot" style="background:${CHANNEL_OF[item.channel].color}"></i>${escapeHtml(item.type)} <b>AED ${money(item.cents)}</b> <small>${item.count}</small></span>`).join('')}</div>
        </section>

        <section class="rp-card">
          <header><h3>Receivable vs actually received</h3><span>${d.recon.days} reconciled day${d.recon.days === 1 ? '' : 's'}</span></header>
          <dl class="rp-settle">
            <div><dt>Card + link + bank in Caryaati</dt><dd>AED ${money(d.recon.carNonCash)}</dd></div>
            <div class="sub"><dt>Card machine sales (bank report)</dt><dd>AED ${money(d.recon.posSales)}</dd></div>
            <div class="sub"><dt>Payment-link payments (provider report)</dt><dd>AED ${money(d.recon.linkGross)}</dd></div>
            <div class="sub"><dt>Bank transfers</dt><dd>AED ${money(d.recon.carBank)}</dd></div>
            <div class="${d.recon.posDiff || d.recon.linkDiff ? 'bad' : 'ok'}"><dt>Differences (card AED ${money(d.recon.posDiff)} · link AED ${money(d.recon.linkDiff)})</dt><dd>AED ${money(d.recon.posDiff + d.recon.linkDiff)}</dd></div>
            <div class="neg"><dt>Card machine charges (commission + VAT)</dt><dd>AED −${money(d.recon.posFees)}</dd></div>
            <div class="neg"><dt>Payment-link charges</dt><dd>AED −${money(d.recon.linkFees)}</dd></div>
            ${dedTypes(d.recon.extraLines).map(x => `<div class="neg"><dt>Other deduction: ${escapeHtml(x.label)}${x.n > 1 ? ` (${x.n})` : ''}</dt><dd>AED ${dedSign(x.cents)}</dd></div>`).join('')}
            <div class="neg"><dt>Card refunds paid (${d.refunds.length})</dt><dd>AED −${money(d.refundsCents)}</dd></div>
            <div class="pos"><dt>Fees returned on refunds</dt><dd>AED +${money(d.refundFees)}</dd></div>
            <div class="total"><dt>Expected into the bank</dt><dd>AED ${money(d.recon.posSales + d.recon.linkGross + d.recon.carBank - d.recon.posFees - d.recon.linkFees - d.recon.posExtra - d.refundsCents + d.refundFees)}</dd></div>
            <div class="sub"><dt>Bank net payable (POS reports, after refunds)</dt><dd>AED ${money(d.recon.posNet)}</dd></div>
            <div class="sub"><dt>Payment-link net</dt><dd>AED ${money(d.recon.linkNet)}</dd></div>
            <div class="sub"><dt>Effective charge rate</dt><dd>${pct(d.recon.posFees + d.recon.linkFees + d.recon.posExtra, d.recon.posSales + d.recon.linkGross)}</dd></div>
          </dl>
          ${d.recon.extraLines.length ? `<div class="rp-extra" id="rp-sec-ded"><h4>Other deduction · AED ${money(d.recon.posExtra)}</h4><table class="rp-table"><thead><tr><th>Date</th><th>Type</th><th>Reference</th><th class="num">${PCRAed.SYM}</th></tr></thead><tbody>${d.recon.extraLines.sort((a, b) => String(a.day).localeCompare(String(b.day))).map(c => `<tr><td>${escapeHtml(String(c.date || c.day).split("-").reverse().join("/"))}</td><td>${escapeHtml(c.label)}</td><td class="mono">${escapeHtml([c.ref, c.auth].filter(Boolean).join(' · ') || '—')}</td><td class="num">${money(c.cents)}</td></tr>`).join('')}</tbody></table></div>` : ''}
          ${d.recon.days ? '' : '<p class="rp-empty">No saved reconciliations in this period yet. Import the daily Caryaati, payment-link and bank reports, then add (or Save) the collections.</p>'}
        </section>
      </div>

      <section class="rp-card">
        <header><h3>${monthly ? 'Monthly' : 'Daily'} received by channel</h3><span class="rp-legend">${CHANNELS.map(channel => `<i class="rp-dot" style="background:${channel.color}"></i>${channel.label}`).join('')}<i class="rp-dash"></i>Expenses</span></header>
        ${chartSvg(d.days, monthly)}
      </section>` : ''}

      ${cashBookHtml(d)}
      ${expensesReportHtml(d, expenseColumns)}

      <section class="rp-card" id="rp-sec-daily">
        <header><h3>${monthly ? 'Month by month' : 'Day by day'}</h3><span>${table.length} ${monthly ? 'month' : 'day'}${table.length === 1 ? '' : 's'} with entries · ${monthly ? 'click a month to open it' : 'click a day for its full report'}</span></header>
        <div class="rp-scroll"><table class="rp-table rp-daily rp-clickable">
          <thead><tr><th>${monthly ? 'Month' : 'Date'}</th>${showReceived ? '<th class="num">Cash</th><th class="num">Card</th><th class="num">Link</th><th class="num">Bank</th><th class="num">Other</th><th class="num">Collection</th><th class="num" title="Withdraw and Sold Cars: money in, not revenue">W/D &amp; sold</th>' : ''}${showExpenses ? '<th class="num">Expenses</th>' : ''}${showReceived ? '<th class="num">Charges</th><th class="num" title="Taken by the bank besides the charges: slice fee, fraud shield, loan recovery…">Other deduction</th>' : ''}<th class="num">Refunds</th>${showReceived ? '<th>Reconciled</th>' : ''}</tr></thead>
          <tbody>${table.map(row => `<tr ${monthly ? `data-month="${row.key}" title="Show ${escapeHtml(row.label)}"` : `data-day="${row.date}" title="Open the day report for ${dmy(row.date)}"`}>
            <td>${monthly ? `<span class="rp-daylink">${escapeHtml(row.label)}</span>` : `<span class="rp-daylink">${dmy(row.date)}</span> <small>${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][parseIso(row.date).getDay()]}</small>`}</td>
            ${showReceived ? `<td class="num">${row.cash ? money(row.cash) : ''}</td><td class="num">${row.card ? money(row.card) : ''}</td><td class="num">${row.link ? money(row.link) : ''}</td><td class="num">${row.bank ? money(row.bank) : ''}</td><td class="num">${row.other ? money(row.other) : ''}</td><td class="num strong">${row.received ? money(row.received) : ''}</td><td class="num rp-nonrev">${row.nonRev ? money(row.nonRev) : ''}</td>` : ''}
            ${showExpenses ? `<td class="num">${row.expenses ? money(row.expenses) : ''}</td>` : ''}
            ${showReceived ? `<td class="num">${row.charges ? `−${money(row.charges)}` : ''}</td><td class="num">${row.otherDed ? dedSign(row.otherDed) : ''}</td>` : ''}
            <td class="num">${row.refunds ? `−${money(row.refunds)}` : ''}</td>
            ${showReceived ? `<td>${monthly ? `${row.reconDays} day${row.reconDays === 1 ? '' : 's'}${row.diffDays ? ` <span class="rp-pill bad">${row.diffDays} diff</span>` : ''}` : row.recon ? reconChip(row.recon) : (row.card || row.link ? '<span class="rp-pill warn">no report</span>' : '')}</td>` : ''}
          </tr>`).join('') || '<tr><td colspan="13" class="rp-empty">No entries in this period.</td></tr>'}</tbody>
          <tfoot><tr><td>Total</td>${showReceived ? `<td class="num">${money(d.channels.cash.cents)}</td><td class="num">${money(d.channels.card.cents)}</td><td class="num">${money(d.channels.link.cents)}</td><td class="num">${money(d.channels.bank.cents)}</td><td class="num">${money(d.channels.other.cents)}</td><td class="num">${money(d.receivedTotal)}</td><td class="num rp-nonrev">${money(d.nonRevenue.cents)}</td>` : ''}${showExpenses ? `<td class="num">${money(d.expensesTotal)}</td>` : ''}${showReceived ? `<td class="num">${d.charges ? `−${money(d.charges)}` : ''}</td><td class="num">${d.otherDed ? dedSign(d.otherDed) : ''}</td>` : ''}<td class="num">${d.refundsCents ? `−${money(d.refundsCents)}` : ''}</td>${showReceived ? '<td></td>' : ''}</tr></tfoot>
        </table></div>
      </section>

      <div class="rp-grid-2">
        ${showReceived ? `<section class="rp-card">
          <header><h3>Received by column</h3><span>VAT collected AED ${money(vat)}</span></header>
          <div class="rp-bars">${bars(receivedColumns, d.receivedTotal, item => (item.label === 'VAT' ? '#7a3fc2' : '#126449'))}</div>
        </section>` : ''}
        ${showReceived ? `<section class="rp-card">
          <header><h3>Received by type</h3><span>${d.byType.length} types</span></header>
          <div class="rp-bars">${bars(d.byType.map(item => ({ label: item.type, cents: item.cents })), d.receivedTotal, item => CHANNEL_OF[channelOf(item.label)].color)}</div>
        </section>` : ''}
      </div>

      <section class="rp-card" id="rp-sec-refunds">
        <header><h3>Card refunds</h3><span>${d.refunds.length} · AED ${money(d.refundsCents)}</span></header>
        ${d.refunds.length ? `<div class="rp-scroll"><table class="rp-table">
          <thead><tr><th>Refund date</th><th>Customer</th><th>Card</th><th>Original</th><th class="num">Amount</th><th class="num">Fee back</th><th>Reference</th><th>Customer told</th><th></th></tr></thead>
          <tbody>${d.refunds.map(item => `<tr>
            <td>${dmy(item.refund_date)}</td>
            <td><strong>${escapeHtml(item.customer_name || '—')}</strong>${item.contract_no ? `<small> CN ${escapeHtml(item.contract_no)}</small>` : ''}</td>
            <td>${escapeHtml(item.card_brand)} ****${escapeHtml(item.card_last4)}</td>
            <td>${dmy(item.original_date)}</td>
            <td class="num">${money(toCents(item.amount))}</td>
            <td class="num">${money(toCents(item.fee_returned))}</td>
            <td><small class="mono">ARN ${escapeHtml(item.arn)} · ${escapeHtml(item.auth_code)}</small></td>
            <td>${item.emailed_at || item.whatsapp_at || item.told_at ? `<span class="rp-pill ok" title="${escapeHtml(`Told on ${dmy(String(item.emailed_at || item.whatsapp_at || item.told_at).slice(0, 10))}${item.told_by ? ' by ' + item.told_by : ''}`)}">✓ ${[item.emailed_at && 'Email', item.whatsapp_at && 'WhatsApp'].filter(Boolean).join(' + ') || 'Told'}</span>` : '<span class="rp-pill warn">Not yet</span>'}</td>
            <td><button type="button" class="sp-btn sp-btn-small ${item.emailed_at || item.whatsapp_at || item.told_at ? 'sp-btn-quiet' : ''}" data-notify="${escapeHtml(item.id)}">${item.emailed_at || item.whatsapp_at || item.told_at ? 'Send again' : 'Notify'}</button></td>
          </tr>`).join('')}</tbody></table></div>` : `<p class="rp-empty">${refundsManaged ? 'No card refunds in this period.' : 'Run migrations/SQL_006.sql to keep refund records.'}</p>`}
      </section>
      <p class="rp-foot">Report for ${escapeHtml(app.getCompany().name)} · ${escapeHtml(period.label)} · created ${new Date().toLocaleString('en-GB')} · Amounts in AED.</p>`);
    attachReportFilters();
  }

  // Excel-like filters on every report table (kept while the same period is shown)
  const rpFilters = new Map();
  let rpPeriodKey = '';
  const parseAmount = text => { const t = String(text).replace(/[,\s]/g, '').replace(/−/g, '-').replace(/^\+/, ''); return t === '' ? 0 : (/^-?\d+(\.\d+)?$/.test(t) ? Math.round(Number(t) * 100) : null); };
  function attachReportFilters() {
    const key = `${period.from}|${period.to}`;
    if (rpPeriodKey !== key) { rpFilters.clear(); rpPeriodKey = key; }
    pane.querySelectorAll('table.rp-table').forEach((table, index) => {
      if (!table.tHead || !table.tBodies[0] || table.tBodies[0].rows.length < 2) return;
      const id = `${table.closest('[id]')?.id || 'rp'}#${index}`;
      if (!rpFilters.has(id)) rpFilters.set(id, new Map());
      attachTableFilters(table, rpFilters.get(id), {
        onChange: (visible, total, shown) => {
          const foot = table.tFoot?.rows[0];
          table.closest('.rp-card')?.querySelector('header .rp-filtnote')?.remove();
          if (rpFilters.get(id).size) table.closest('.rp-card')?.querySelector('header')?.insertAdjacentHTML('beforeend', PCRAed.mark(`<span class="rp-filtnote">Filtered: ${shown} of ${total} rows</span>`));
          if (!foot) return;
          [...foot.cells].forEach((td, col) => {
            if (td.dataset.all == null) td.dataset.all = td.innerHTML;
            if (!rpFilters.get(id).size || !td.classList.contains('num')) { td.innerHTML = PCRAed.mark(td.dataset.all); return; }
            let sum = 0, ok = true;
            visible.forEach(tr => { const v = parseAmount(tr.cells[col]?.textContent || ''); if (v == null) ok = false; else sum += v; });
            td.innerHTML = PCRAed.mark(ok ? (sum < 0 ? `−${money(-sum)}` : money(sum)) : td.dataset.all);
          });
        }
      });
    });
  }

  // ---- Downloads --------------------------------------------------------------------
  async function downloadPdf() {
    if (!data) return;
    const button = pane.querySelector('[data-rp="pdf"]');
    if (button) { button.disabled = true; button.textContent = 'Preparing PDF…'; }
    try {
      const { jsPDF } = await loadPdfLibrary();
      const d = data;
      const company = app.getCompany();
      const doc = new jsPDF({ unit: 'pt', format: 'a4' });
      const W = doc.internal.pageSize.getWidth();
      const green = [18, 100, 73];
      const showReceived = app.canViewReceived();
      const showExpenses = app.canViewExpenses();
      const m = cents => money(cents);
      // Branded header (company logo · title · period) shared with every PRS PDF
      const P = window.PCR;
      if (P?.Brand) await P.Brand.loadLogo();
      const prevMeta = P?.Exporter?.meta;
      if (P?.Exporter) P.Exporter.meta = () => ({ company: company.name || 'Premium Car Rentals', user: app.userName ? app.userName() : '', brand: 'Collection Center' });
      let y;
      if (P?.Exporter) {
        const line = [company.address, [company.phone, company.email].filter(Boolean).join('  |  '), company.trn ? `TRN ${company.trn}` : ''].filter(Boolean).join('  |  ');
        y = P.Exporter.pdfHeader(doc, 'Collections & Expenses Report', period.from === period.to ? dmy(period.from) : `${period.label} (${dmy(period.from)} - ${dmy(period.to)})`, line);
        doc.setTextColor(30, 40, 55);
      } else {
        doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.setTextColor(30, 40, 55);
        doc.text('Collections & Expenses Report', 36, 40); y = 70;
      }
      const section = title => {
        if (y > 740) { doc.addPage(); y = 50; }
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11.5);
        doc.setTextColor(...green);
        doc.text(plain(title), 36, y);
        doc.setTextColor(30, 40, 55);
        y += 8;
      };
      // Standard PDF fonts have no "−" (U+2212): use a plain hyphen-minus in the PDF.
      const plain = value => (typeof value === 'string' ? value.replace(/\u2212/g, '-') : value);
      const table = (head, rawBody, options = {}) => {
        const body = rawBody.map(row => row.map(plain));
        head = head.map(plain);
        doc.autoTable({
          startY: y, head: [head], body, margin: { left: 36, right: 36 },
          styles: { fontSize: 8.5, cellPadding: 4, lineColor: [228, 232, 240], lineWidth: 0.5 },
          headStyles: { fillColor: [240, 244, 248], textColor: [70, 80, 100], fontStyle: 'bold' },
          alternateRowStyles: { fillColor: [251, 252, 254] },
          columnStyles: options.columnStyles || {},
          didParseCell: cell => { if (options.totalRow && cell.section === 'body' && cell.row.index === body.length - 1) { cell.cell.styles.fontStyle = 'bold'; cell.cell.styles.fillColor = [236, 246, 241]; } if (cell.section === 'body' && typeof cell.cell.raw === 'string' && /^[−-]?[\d,]+\.\d{2}$|^[+−-]/.test(cell.cell.raw)) cell.cell.styles.halign = 'right'; },
          ...options.extra
        });
        y = doc.lastAutoTable.finalY + 20;
      };
      // Key figures
      section('Key figures');
      const k = keyFigures(d).map(([label, cents, note]) => [label, cents < 0 ? `−${m(-cents)}` : m(cents), note]);
      table(['Figure', 'AED', 'Notes'], k, { columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } } });
      if (showReceived) {
        section('Collections by channel');
        const rows = CHANNELS.filter(channel => d.channels[channel.key].count || channel.key !== 'other').map(channel => { const c = d.channels[channel.key]; const fee = channel.key === 'card' ? d.recon.posFees : channel.key === 'link' ? d.recon.linkFees : 0; return [channel.label, String(c.count), m(c.cents), pct(c.cents, d.receivedTotal), fee ? `−${m(fee)}` : '—', m(c.cents - fee)]; });
        if (d.refundsCents) rows.push(['Card refunds', String(d.refunds.length || ''), `−${m(d.refundsCents)}`, '', `+${m(d.refundFees)}`, `−${m(d.refundsCents - d.refundFees)}`]);
        if (d.otherDed) rows.push(['Other deduction', String(d.recon.extraLines.length || ''), '', '', `−${m(d.otherDed)}`, `−${m(d.otherDed)}`]);
        rows.push(['Total', String(d.received.length), m(d.receivedTotal - d.refundsCents), '', `−${m(d.charges + d.otherDed - d.refundFees)}`, m(d.receivedTotal - d.refundsCents - d.charges - d.otherDed + d.refundFees)]);
        if (d.nonRevenue.cents) rows.push(['Withdraw & sold cars (not revenue)', String(d.nonRevenue.count), m(d.nonRevenue.cents), '', '', '']);
        table(['Channel', 'Entries', 'Received', 'Share', 'Charges', 'Net'], rows, { totalRow: true, columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' } } });
        section(`Receivable vs actually received (${d.recon.days} reconciled days)`);
        table(['', 'AED'], [
          ['Card + link + bank transfers in Caryaati', m(d.recon.carNonCash)],
          ['   Card machine sales (bank report)', m(d.recon.posSales)],
          ['   Payment-link payments (provider report)', m(d.recon.linkGross)],
          ['   Bank transfers', m(d.recon.carBank)],
          ['Differences (card / link)', `${m(d.recon.posDiff)} / ${m(d.recon.linkDiff)}`],
          ['Less card machine charges', `−${m(d.recon.posFees)}`],
          ['Less payment-link charges', `−${m(d.recon.linkFees)}`],
          ...dedTypes(d.recon.extraLines).map(x => [`Less other deduction: ${x.label}`, `−${m(x.cents)}`]),
          ['Less card refunds paid', `−${m(d.refundsCents)}`],
          ['Plus fees returned on refunds', `+${m(d.refundFees)}`],
          ['Expected into the bank', m(d.recon.posSales + d.recon.linkGross + d.recon.carBank - d.recon.posFees - d.recon.linkFees - d.recon.posExtra - d.refundsCents + d.refundFees)]
        ], { totalRow: true, columnStyles: { 1: { halign: 'right' } } });
      }
      if (showReceived) {
        const current = mondayOf(app.today());
        const weeks = Array.from({ length: 9 }, (_, i) => linkWeekData(addDays(current, -7 * i)));
        const payouts = app.getLinkPayouts();
        section(`Payment-link payouts (paid ${app.getCompany().link_payout_day || 'Monday'} for the previous Monday–Sunday)`);
        table(['Week', 'Payout date', 'Payments', 'Gross', 'Charges', 'Refunds', 'Expected (net)', 'Status'], weeks.map(w => [`${dmy(w.weekStart)} – ${dmy(w.weekEnd)}`, dmy(w.payout), String(w.count || ''), w.gross ? m(w.gross) : '', w.fees ? `-${m(w.fees)}${w.estimated ? ' (est.)' : ''}` : '', w.refunds ? `-${m(w.refunds)}` : '', w.gross ? m(w.net) : '', payouts[w.weekStart] ? `Received ${m(payouts[w.weekStart].amount)}` : w.payout > app.today() ? 'Upcoming' : w.gross ? (w.payout === app.today() ? 'Due today' : 'Not marked') : '']), { columnStyles: { 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right', fontStyle: 'bold' } } });
      }
      if (d.cashBook.rows.length) {
        const book = d.cashBook;
        section('Cash book');
        table(['Date', 'Opening', 'Cash in', 'Cash out', 'Staff', 'Expected close', 'Counted', 'Difference'], [
          ...book.rows.map(row => [dmy(row.date), m(row.open), row.in ? m(row.in) : '', row.out ? `-${m(row.out)}` : '', row.staff ? m(-row.staff) : '', m(row.close), row.counted == null ? '' : m(row.counted), row.diff == null ? '' : m(row.diff)]),
          ['Period', m(book.opening), m(book.totalIn), `-${m(book.totalOut)}`, book.totalStaff ? m(-book.totalStaff) : '', m(book.closing), '', '']
        ], { totalRow: true, extra: { styles: { fontSize: 7.5, cellPadding: 3, lineColor: [228, 232, 240], lineWidth: 0.5 } } });
      }
      const monthly = daysIn(d.from, d.to) > 62;
      const rowsTable = monthly ? groupMonthly(d.days) : d.days;
      section(monthly ? 'Month by month' : 'Day by day');
      const head = [monthly ? 'Month' : 'Date', ...(showReceived ? ['Cash', 'Card', 'Link', 'Bank', 'Collection', 'W/D & sold'] : []), ...(showExpenses ? ['Expenses'] : []), ...(showReceived ? ['Charges', 'Other ded.'] : []), 'Refunds', ...(showReceived ? ['Reconciled'] : [])];
      const blank = cents => (cents ? m(cents) : '');
      const body = rowsTable.map(row => [monthly ? row.label : dmy(row.date), ...(showReceived ? [blank(row.cash), blank(row.card), blank(row.link), blank(row.bank + row.other), blank(row.received), blank(row.nonRev)] : []), ...(showExpenses ? [blank(row.expenses)] : []), ...(showReceived ? [row.charges ? `−${m(row.charges)}` : '', row.otherDed ? `−${m(row.otherDed)}` : ''] : []), row.refunds ? `−${m(row.refunds)}` : '', ...(showReceived ? [monthly ? `${row.reconDays} days` : row.recon ? reconText(row.recon) : (row.card || row.link ? 'Not reconciled' : '')] : [])]);
      body.push(['Total', ...(showReceived ? [m(d.channels.cash.cents), m(d.channels.card.cents), m(d.channels.link.cents), m(d.channels.bank.cents + d.channels.other.cents), m(d.receivedTotal), m(d.nonRevenue.cents)] : []), ...(showExpenses ? [m(d.expensesTotal)] : []), ...(showReceived ? [`−${m(d.charges)}`, d.otherDed ? `−${m(d.otherDed)}` : ''] : []), `−${m(d.refundsCents)}`, ...(showReceived ? [''] : [])]);
      table(head, body, { totalRow: true, extra: { styles: { fontSize: 7.5, cellPadding: 3, lineColor: [228, 232, 240], lineWidth: 0.5 } } });
      if (showReceived) {
        section('Received by column');
        const cols = app.receivedColumns().map(([label, field]) => [label, d.byReceivedColumn[field] || 0]).filter(([, cents]) => cents).sort((a, b) => b[1] - a[1]);
        table(['Column', 'AED', 'Share'], [...cols.map(([label, cents]) => [label, m(cents), pct(cents, d.receivedTotal)]), ['Total', m(d.receivedTotal), '100%']], { totalRow: true, columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' } } });
      }
      if (showExpenses) {
        section('Expenses by category');
        const cols = app.expenseColumns().map(([label, field]) => [label, d.byExpenseColumn[field] || 0]).filter(([, cents]) => cents).sort((a, b) => b[1] - a[1]);
        table(['Category', 'AED', 'Share'], [...cols.map(([label, cents]) => [label, m(cents), pct(cents, d.expensesTotal)]), ['Total', m(d.expensesTotal), '100%']], { totalRow: true, columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' } } });
        section('Expenses by supplier (top 12)');
        table(['Supplier', 'Entries', 'AED', 'Share'], d.topSuppliers.map(item => [item.label, String(item.count), m(item.cents), pct(item.cents, d.expensesTotal)]), { columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' } } });
        section('Largest expenses');
        table(['Date', 'Supplier', 'Name', 'Inv#', 'Type', 'AED'], d.largestExpenses.map(({ row, cents }) => [dmy(row.entry_date), row.supplier || '', row.spent_by || '', row.invoice_number || '', row.transaction_type || '', m(cents)]), { columnStyles: { 5: { halign: 'right' } } });
        section('Expenses by type');
        table(['Type', 'Entries', 'AED'], d.byExpenseType.map(item => [`${item.type}${item.cash ? ' (cash)' : ''}`, String(item.count), m(item.cents)]), { columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' } } });
      }
      if (d.refunds.length) {
        section('Card refunds');
        table(['Date', 'Customer', 'Card', 'Original', 'Amount', 'Fee back', 'ARN / auth', 'Told'], d.refunds.map(item => [dmy(item.refund_date), `${item.customer_name || '—'}${item.contract_no ? ` (CN ${item.contract_no})` : ''}`, `${item.card_brand} ****${item.card_last4}`, dmy(item.original_date), m(toCents(item.amount)), m(toCents(item.fee_returned)), `${item.arn} / ${item.auth_code}`, [item.emailed_at && 'Email', item.whatsapp_at && 'WhatsApp'].filter(Boolean).join(' + ') || 'No']), { extra: { styles: { fontSize: 7.5, cellPadding: 3 } }, columnStyles: { 4: { halign: 'right' }, 5: { halign: 'right' } } });
      }
      // Footer on every page
      if (P?.Exporter) { P.Exporter.pdfFooter(doc); P.Exporter.meta = prevMeta; }
      doc.save(`Report_${period.from}_to_${period.to}.pdf`);
      app.showToast('PDF report downloaded.');
    } catch (error) {
      app.showToast(`The PDF could not be created: ${error?.message || error}`, true);
    } finally {
      if (button) { button.disabled = false; button.innerHTML = PCRAed.mark(`${ico('pdf')}PDF report`); }
    }
  }

  async function downloadExcel() {
    if (!data) return;
    try {
      const XLSX = await import(new URL('./vendor/sheetjs/xlsx.js', import.meta.url).href);
      const d = data;
      const a = cents => (cents ? Math.round(cents) / 100 : null);
      const book = XLSX.utils.book_new();
      const summary = [
        [app.getCompany().name], ['Report', period.label, `${dmy(period.from)} – ${dmy(period.to)}`], [],
        ...keyFigures(d).map(([label, cents, note]) => [label, a(cents), note]), [],
        ['Channel', 'Entries', 'Received', 'Charges', 'Net'],
        ...CHANNELS.map(channel => { const c = d.channels[channel.key]; const fee = channel.key === 'card' ? d.recon.posFees : channel.key === 'link' ? d.recon.linkFees : 0; return [channel.label, c.count, a(c.cents), a(-fee), a(c.cents - fee)]; }),
        ['Withdraw & sold cars (not revenue)', d.nonRevenue.count, a(d.nonRevenue.cents), null, null]
      ];
      XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(summary), 'Summary');
      XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Date', 'Cash', 'Card', 'Link', 'Bank', 'Other', 'Total collection', 'Withdraw & sold cars', 'Expenses', 'Charges', 'Other deduction', 'Refunds', 'Reconciled'], ...d.days.map(row => [dmy(row.date), a(row.cash), a(row.card), a(row.link), a(row.bank), a(row.other), a(row.received), a(row.nonRev), a(row.expenses), a(-row.charges), a(-row.otherDed), a(-row.refunds), row.recon ? reconText(row.recon) : (row.card || row.link ? 'Not reconciled' : null)])]), 'Daily');
      XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Month', 'Cash', 'Card', 'Link', 'Bank', 'Other', 'Total collection', 'Withdraw & sold cars', 'Expenses', 'Charges', 'Other deduction', 'Refunds'], ...groupMonthly(d.days).map(row => [row.label, a(row.cash), a(row.card), a(row.link), a(row.bank), a(row.other), a(row.received), a(row.nonRev), a(row.expenses), a(-row.charges), a(-row.otherDed), a(-row.refunds)])]), 'Monthly');
      if (d.recon.extraLines.length) XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Date', 'Type', 'Reference', 'Auth', 'AED'], ...d.recon.extraLines.map(c => [dmy(c.date || c.day), c.label, c.ref || null, c.auth || null, a(c.cents)])]), 'Other deduction');
      XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Received column', 'AED'], ...app.receivedColumns().map(([label, field]) => [label, a(d.byReceivedColumn[field])]), [], ['Expense category', 'AED'], ...app.expenseColumns().map(([label, field]) => [label, a(d.byExpenseColumn[field])])]), 'Columns');
      if (d.cashBook.rows.length) XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Date', 'Opening', 'Cash in', 'Cash out', 'Staff', 'Expected close', 'Counted', 'Difference'], ...d.cashBook.rows.map(row => [dmy(row.date), a(row.open) ?? 0, a(row.in), a(-row.out), a(-row.staff), a(row.close) ?? 0, row.counted == null ? null : a(row.counted) ?? 0, row.diff == null ? null : a(row.diff) ?? 0])]), 'Cash book');
      if (app.canViewReceived()) {
        const current = mondayOf(app.today());
        XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Week from', 'Week to', 'Payout date', 'Payments', 'Gross', 'Charges', 'Refunds', 'Expected net', 'Charges estimated', 'Received'], ...Array.from({ length: 12 }, (_, i) => linkWeekData(addDays(current, -7 * i))).map(w => [dmy(w.weekStart), dmy(w.weekEnd), dmy(w.payout), w.count, a(w.gross), a(-w.fees), a(-(w.refunds || 0)), a(w.net), w.estimated ? 'Yes' : null, app.getLinkPayouts()[w.weekStart] ? a(app.getLinkPayouts()[w.weekStart].amount) : null])]), 'Link payouts');
      }
      if (d.topSuppliers.length) XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Supplier', 'Entries', 'AED'], ...d.topSuppliers.map(item => [item.label, item.count, a(item.cents)])]), 'Suppliers');
      if (d.refunds.length) XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Refund date', 'Customer', 'Contract', 'Card', 'Original date', 'Amount', 'Fee returned', 'Net', 'ARN', 'Auth', 'Email', 'Phone', 'Emailed', 'WhatsApp'], ...d.refunds.map(item => [dmy(item.refund_date), item.customer_name || null, item.contract_no || null, `${item.card_brand} ****${item.card_last4}`, dmy(item.original_date), Number(item.amount), Number(item.fee_returned), Number(item.net_amount), item.arn, item.auth_code, item.customer_email || null, item.customer_phone || null, item.emailed_at ? new Date(item.emailed_at).toLocaleString('en-GB') : null, item.whatsapp_at ? new Date(item.whatsapp_at).toLocaleString('en-GB') : null])]), 'Refunds');
      XLSX.writeFile(book, `Report_${period.from}_to_${period.to}.xlsx`);
    } catch (error) {
      app.showToast(`The Excel report could not be created: ${error?.message || error}`, true);
    }
  }

  // ---- Day report (side panel) ------------------------------------------------------
  // Click a date in "Day by day" or "Cash book": everything about that day in one place —
  // received and expenses entries, cash book and count, reconciliation, staff, refunds —
  // plus the cash-difference review (status, reason, note, adjustment, history).
  const dayDialog = document.getElementById('dayPanel');
  const dayBody = document.getElementById('dayPanelBody');
  const dayFoot = document.getElementById('dayPanelFooter');
  const WEEKDAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const DENOMS = [['qty_1000', 1000], ['qty_500', 500], ['qty_200', 200], ['qty_100', 100], ['qty_50', 50], ['qty_20', 20], ['qty_10', 10], ['qty_5', 5], ['qty_1', 1], ['qty_050', 0.5], ['qty_025', 0.25]];
  const REASONS = ['Counting error / count incomplete', 'Entry missing in Received', 'Entry missing in Expenses', 'Wrong payment type (cash ↔ card / bank)', 'Duplicate entry',
    'Wrong amount entered', 'Cash given to staff not recorded', 'Bank deposit not recorded', 'Shortage (cash missing)', 'Excess cash', 'Adjustment posted', 'Other'];
  let refundRows = [];
  const Day = {
    date: null, focus: '', col: '', totalKey: '', busy: false,
    open(date, focus) {
      if (!dayDialog) return;
      this.totalKey = '';
      this.col = focus && focus.startsWith('col:') ? focus.slice(4) : '';
      this.date = date; this.focus = this.col ? '' : (focus || '');
      if (this.col) this.tab = 'overview';   // a Summary cell: its explanation (on Overview) first
      else if (focus) this.tab = 'overview';
      this.navigable(true);
      this.render();
      if (!dayDialog.open) dayDialog.showModal();
      dayBody.scrollTop = 0;
      if (this.focus === 'cash') this.showTab('overview');
      if (this.focus === 'cash') setTimeout(() => dayBody.querySelector('#dpCash')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 60);
    },
    showTab(key) {
      this.tab = key;
      dayBody.querySelectorAll('[data-dtab]').forEach(el => { el.hidden = el.dataset.dtab !== key; });
      dayBody.querySelectorAll('[data-dtab-go]').forEach(b => { const on = b.dataset.dtabGo === key; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    },
    navigable(on) { ['dayPrev', 'dayNext'].forEach(id => { const b = document.getElementById(id); if (b) { b.disabled = !on; b.hidden = !on; } }); },
    /** Grand Total cell of the Summary: which days the figure is made of */
    openTotal(key) {
      if (!dayDialog || !key) return;
      const col = SM_COLS.find(item => item.k === key) || { label: key };
      this.totalKey = key; this.col = '';
      this.navigable(false);
      document.getElementById('dayPanelTitle').textContent = `Grand Total · ${col.k === 'date' ? 'days' : col.label}`;
      document.getElementById('dayPanelSub').textContent = `${period.label} · ${dmy(period.from)} – ${dmy(period.to)}${smFilters.size ? ' · filtered days only' : ''}`;
      dayBody.innerHTML = PCRAed.mark(`<section class="dp-sec dp-why">${tipTotal(key) || '<p class="rp-empty">Nothing to show.</p>'}</section>`);
      dayFoot.innerHTML = '<span class="dp-spacer"></span><small class="dp-hint">Click a day to open its details</small>';
      if (!dayDialog.open) dayDialog.showModal();
      dayBody.scrollTop = 0;
    },
    step(days) { this.date = addDays(this.date, days); this.focus = ''; this.render(); dayBody.scrollTop = 0; },
    gather(date) {
      const receivedCols = app.receivedColumns(), expenseCols = app.expenseColumns();
      const receivedFields = receivedCols.map(([, field]) => field), expenseFields = expenseCols.map(([, field]) => field);
      const received = app.canViewReceived() ? app.receivedRows().filter(row => row.entry_date === date && rowCents(row, receivedFields) !== 0) : [];
      const expenses = app.canViewExpenses() ? app.expenseRows().filter(row => row.entry_date === date && rowCents(row, expenseFields) !== 0) : [];
      const ch = Object.fromEntries(CHANNELS.map(c => [c.key, { cents: 0, count: 0 }]));
      const revFields = revenueFields(), nrFields = nonRevenueFields();
      received.forEach(row => { const cents = rowCents(row, revFields); if (!cents) return; const c = channelOf(row.transaction_type); ch[c].cents += cents; ch[c].count += 1; });
      const recTotal = received.reduce((s, row) => s + rowCents(row, revFields), 0);   // revenue only
      const nonRev = received.reduce((s, row) => s + rowCents(row, nrFields), 0);       // Withdraw + Sold Cars
      const nonRevRows = received.filter(row => rowCents(row, nrFields) !== 0);
      const expTotal = expenses.reduce((s, row) => s + rowCents(row, expenseFields), 0);
      const expCash = expenses.filter(row => app.isCashType(row.transaction_type || 'Cash')).reduce((s, row) => s + rowCents(row, expenseFields), 0);
      const recon = collectionRows.find(item => item.report_date === date) || null;
      const refunds = refundRows.filter(item => item.refund_date === date);
      const staff = staffTxns.filter(txn => txn.txn_date === date);
      const count = app.cashCounts().find(item => item.count_date === date) || null;
      const cash = cashDay(date);
      // v119: the reconciliation as it is now (kept from the period; worked out alone for a day outside it)
      const nrOf = key => received.filter(row => channelOf(row.transaction_type) === key).reduce((s, row) => s + rowCents(row, nrFields), 0);
      const cardNow = ch.card.cents + nrOf('card'), linkNow = ch.link.cents + nrOf('link');
      let live = recon ? reconNow.get(date) : null;
      if (recon && (!live || Math.abs(live.pos - ((recon.totals || {}).posReport != null ? recon.totals.posReport - cardNow : 0)) > 0 || Math.abs(live.link - ((recon.totals || {}).linkReport != null ? recon.totals.linkReport - linkNow : 0)) > 0)) live = liveRecon([recon], new Map([[date, { card: cardNow, link: linkNow }]])).get(date);
      if (live) live = { ...live, card: cardNow, linkIn: linkNow };
      return { date, live, received, expenses, ch, recTotal, nonRev, nonRevRows, nrFields, expTotal, expCash, recon, refunds, staff, count, cash, review: cashDiffs.get(date) || null,
        receivedCols, expenseCols, receivedFields, expenseFields,
        charges: recon ? (recon.totals?.linkFees || 0) + (recon.totals?.posFees || 0) : 0,
        otherDed: recon ? recon.totals?.posExtra || 0 : 0, dedLines: (recon && recon.totals?.posExtraLines) || [],
        refundCents: refunds.reduce((s, item) => s + toCents(item.amount), 0),
        refundTaken: refunds.reduce((s, item) => s + (Math.abs(toCents(item.net_amount || 0)) || toCents(item.amount)), 0) };
    },
    hints(g) {
      const c = g.cash, out = [];
      if (!c || c.diff == null || c.diff === 0) return out;
      const nd = c.newDiff, abs = Math.abs(nd || 0);
      if (c.counted != null && c.close > 0 && c.counted < c.close * 0.2) out.push(['bad', `The count looks incomplete: AED ${money(c.counted)} counted against AED ${money(c.close)} expected. Re-count, or complete the denominations in Cash Vault for ${dmy(g.date)}.`]);
      if (nd === 0 && c.prevCountDate) out.push(['info', `Same difference as the count of ${dmy(c.prevCountDate)}: it is carried forward. Fix that day first and this one corrects itself.`]);
      else if (c.prevDiff && nd !== 0) out.push(['info', `${signed(c.prevDiff)} was already there on ${dmy(c.prevCountDate)}; ${signed(nd)} is new on this day.`]);
      if (nd && abs <= 100) out.push(['ok', 'Small difference (up to AED 1.00): coins or rounding.']);
      if (nd > 0) out.push(['warn', 'More cash than expected: a cash receipt may be missing in Received, or an expense was entered as Cash but paid by card / bank.']);
      if (nd < 0) out.push(['warn', 'Less cash than expected: an expense may be missing in Expenses, cash given to staff not recorded in Staff Balance, a bank deposit not recorded, or a receipt entered as Cash but paid by card / link.']);
      if (abs > 100) {
        const near = [g.date, addDays(g.date, -1)];
        const same = [];
        app.receivedRows().forEach(row => { if (near.includes(row.entry_date) && Math.abs(rowCents(row, g.receivedFields)) === abs) same.push(`Received ${dmy(row.entry_date)} · ${row.name || '—'} · ${row.transaction_type || 'Cash'}`); });
        app.expenseRows().forEach(row => { if (near.includes(row.entry_date) && Math.abs(rowCents(row, g.expenseFields)) === abs) same.push(`Expense ${dmy(row.entry_date)} · ${row.supplier || row.spent_by || '—'} · ${row.transaction_type || 'Cash'}`); });
        staffTxns.forEach(txn => { if (near.includes(txn.txn_date) && Math.abs(toCents(txn.amount)) === abs) same.push(`Staff ${dmy(txn.txn_date)} · ${txn.person || ''} ${txn.note || ''}`); });
        if (same.length) out.push(['warn', `Same amount (AED ${money(abs)}) found: ${same.slice(0, 4).join('; ')}${same.length > 4 ? '…' : ''}. Check its payment type, or whether it was entered twice.`]);
        const dup = new Map();
        [...g.received.map(row => ['R', row.name, rowCents(row, g.receivedFields)]), ...g.expenses.map(row => ['E', row.supplier || row.spent_by, rowCents(row, g.expenseFields)])]
          .forEach(([k, n, v]) => { const key = `${k}|${String(n || '').toUpperCase()}|${v}`; dup.set(key, (dup.get(key) || 0) + 1); });
        const dups = [...dup.entries()].filter(([, n]) => n > 1).map(([key]) => key.split('|'));
        if (dups.length) out.push(['warn', `Possible duplicates on this day: ${dups.slice(0, 3).map(([k, n, v]) => `${k === 'R' ? 'Received' : 'Expense'} ${n || '—'} ${money(+v)}`).join('; ')}.`]);
      }
      return out;
    },
    render() {
      const g = this.gather(this.date);
      const d = parseIso(g.date);
      document.getElementById('dayPanelTitle').textContent = `${WEEKDAYS_LONG[d.getDay()]} ${dmy(g.date)}`;
      document.getElementById('dayPanelSub').textContent = `Day report · ${g.received.length} received · ${g.expenses.length} expenses${g.cash && g.cash.diff ? ` · cash difference ${signed(g.cash.diff)}` : ''}`;
      const tile = (label, cents, cls = '', sub = '') => `<div class="dp-tile ${cls}"><span>${label}</span><strong>AED ${money(cents)}</strong>${sub ? `<small>${sub}</small>` : ''}</div>`;
      const typeChip = type => `<span class="dp-type" style="--c:${CHANNEL_OF[channelOf(type)].color}">${escapeHtml(type || 'Cash')}</span>`;
      const cats = (row, cols) => cols.filter(([, f]) => toCents(row[f])).map(([l, f]) => `${escapeHtml(l)} ${money(toCents(row[f]))}`).join(' · ');
      const c = g.cash;
      const showCash = app.canViewReceived() || app.canViewExpenses();
      const r = g.review;
      const canReview = app.perm('cc.differences', 'edit') && cashDiffsManaged;
      const hasDiff = c && c.diff != null && c.diff !== 0;
      const sRow = this.col && lastSummary ? lastSummary.rows.find(item => item.date === g.date) : null;
      const why = sRow ? cellWhy(sRow, this.col) : '';
      // v105: the sections are tabs (as in the other side panels); the tab stays when moving to another day
      const TABS = [['overview', 'Overview'], app.canViewReceived() && ['received', 'Received', g.received.length], app.canViewExpenses() && ['expenses', 'Expenses', g.expenses.length],
        g.staff.length && ['staff', 'Staff', g.staff.length], app.canViewReceived() && ['recon', 'Reconciliation'], ['refunds', 'Refunds', '…']].filter(Boolean);
      if (!TABS.some(t => t[0] === this.tab)) this.tab = 'overview';
      dayBody.innerHTML = PCRAed.mark(`
        <div class="dpr-tabs dp-tabs" role="tablist">${TABS.map(([k, l, n]) => `<button type="button" role="tab" data-dtab-go="${k}" aria-selected="${k === this.tab}" class="${k === this.tab ? 'on' : ''}">${l}${n !== undefined && n !== '' && n !== 0 ? ` <i data-dtab-n="${k}">${n}</i>` : k === 'refunds' ? ' <i data-dtab-n="refunds">…</i>' : ''}</button>`).join('')}</div>
        <div data-dtab="overview">
        ${why ? `<section class="dp-sec dp-why" id="dpWhy"><div class="dp-why-tag">${escapeHtml((SM_COLS.find(item => item.k === this.col) || {}).label || '')} · why this figure</div>${why}</section>` : ''}
        <div class="dp-tiles">
          ${app.canViewReceived() ? tile('Collection', g.recTotal, 'green', `${g.received.length} entr${g.received.length === 1 ? 'y' : 'ies'} · without withdraw &amp; sold cars`) : ''}
          ${app.canViewReceived() ? tile('Cash in', g.ch.cash.cents, '', `card ${short(g.ch.card.cents)} · link ${short(g.ch.link.cents)} · bank ${short(g.ch.bank.cents + g.ch.other.cents)}`) : ''}
          ${app.canViewExpenses() ? tile('Expenses', g.expTotal, 'red', `cash ${short(g.expCash)} · ${g.expenses.length} entr${g.expenses.length === 1 ? 'y' : 'ies'}`) : ''}
          ${app.canViewReceived() && app.canViewExpenses() ? tile('Net', g.recTotal - g.expTotal, g.recTotal - g.expTotal < 0 ? 'red' : 'blue', 'collection − expenses') : ''}
          ${g.charges ? tile('Bank & link charges', -g.charges, 'red') : ''}
          ${g.otherDed ? tile('Other deduction', -g.otherDed, 'red', dedTypes(g.dedLines).map(x => `${escapeHtml(x.label)} AED ${money(x.cents)}`).join(' · ')) : ''}
          ${g.nonRev ? tile('Withdraw &amp; sold cars', g.nonRev, 'amber', 'not revenue · counted in Cash Vault') : ''}
          ${g.refundCents ? tile('Card &amp; link refunds', -g.refundTaken, 'red', `${g.refunds.length} · taken from us${g.refundTaken !== g.refundCents ? ` · ${short(g.refundCents)} to customers` : ''}`) : ''}
        </div>

        ${showCash && c ? `<section class="dp-sec" id="dpCash">
          <h4>Cash book ${hasDiff ? reviewChip(c) : c.diff === 0 ? '<span class="rp-pill ok">✓ count matches</span>' : '<span class="rp-pill grey">no count</span>'}</h4>
          <dl class="dp-book">
            <div><dt>Opening (expected)</dt><dd>AED ${money(c.open)}</dd></div>
            <div><dt>+ Cash received</dt><dd>${c.in ? 'AED ' + money(c.in) : '—'}</dd></div>
            <div><dt>− Cash expenses</dt><dd>${c.out ? 'AED ' + money(c.out) : '—'}</dd></div>
            <div><dt>− Staff balance movements</dt><dd>${c.staff ? 'AED ' + signed(-c.staff) : '—'}</dd></div>
            <div class="total"><dt>Expected closing cash</dt><dd>AED ${money(c.close)}</dd></div>
            <div><dt>Counted in Cash Vault</dt><dd>${c.counted == null ? '<small>not counted</small>' : 'AED ' + money(c.counted)}</dd></div>
            ${c.diff != null ? `<div class="${c.diff ? 'bad' : 'ok'}"><dt>Difference</dt><dd>AED ${signed(c.diff)}</dd></div>` : ''}
            ${hasDiff ? `<div class="${c.newDiff ? 'bad' : ''}"><dt>New on this day <small>(previous count ${c.prevCountDate ? dmy(c.prevCountDate) : '—'}: AED ${signed(c.prevDiff)})</small></dt><dd>AED ${signed(c.newDiff)}</dd></div>` : ''}
          </dl>
          ${g.count ? `<div class="dp-denoms">${DENOMS.filter(([f]) => Number(g.count[f])).map(([f, v]) => `<span><b>${v}</b>×${g.count[f]}</span>`).join('') || '<small>No notes or coins entered.</small>'}</div>` : ''}
          ${hasDiff || r ? this.reviewHtml(g, canReview) : ''}
        </section>` : ''}
        </div>

        ${app.canViewReceived() ? `<section class="dp-sec" data-dtab="received">
          <h4>Received <span>${g.received.length} · AED ${money(g.recTotal)}${g.nonRev ? ` + AED ${money(g.nonRev)} withdraw / sold cars` : ''}</span></h4>
          ${g.received.length ? `<div class="dp-chips">${CHANNELS.filter(x => g.ch[x.key].count).map(x => `<span><i class="rp-dot" style="background:${x.color}"></i>${x.label} <b>AED ${money(g.ch[x.key].cents)}</b> <small>${g.ch[x.key].count}</small></span>`).join('')}</div>
          <table class="rp-table dp-table"><thead><tr><th>Name</th><th>Type</th><th>Details</th><th class="num">Total</th></tr></thead><tbody>
            ${g.received.map(row => `<tr><td><b>${escapeHtml(row.name || '—')}</b></td><td>${typeChip(row.transaction_type)}</td><td><small>${cats(row, g.receivedCols)}${row.merchant ? `<br><span class="mono">${escapeHtml(row.merchant)}</span>` : ''}</small>${rowCents(row, g.nrFields) ? ` <span class="dp-nr" title="Withdraw / Sold Cars: not revenue">not revenue AED ${money(rowCents(row, g.nrFields))}</span>` : ''}</td><td class="num strong">${money(rowCents(row, g.receivedFields))}</td></tr>`).join('')}
          </tbody></table>` : '<p class="rp-empty">Nothing received on this day.</p>'}
        </section>` : ''}

        ${app.canViewExpenses() ? `<section class="dp-sec" data-dtab="expenses">
          <h4>Expenses <span>${g.expenses.length} · AED ${money(g.expTotal)}</span></h4>
          ${g.expenses.length ? `<table class="rp-table dp-table"><thead><tr><th>Supplier / spent by</th><th>Type</th><th>Category</th><th class="num">Total</th></tr></thead><tbody>
            ${g.expenses.map(row => `<tr><td><b>${escapeHtml(row.supplier || '—')}</b>${row.spent_by ? `<br><small>${escapeHtml(row.spent_by)}</small>` : ''}${row.invoice_number ? ` <small class="mono">${escapeHtml(row.invoice_number)}</small>` : ''}</td><td>${typeChip(row.transaction_type)}</td><td><small>${cats(row, g.expenseCols)}</small></td><td class="num strong">${money(rowCents(row, g.expenseFields))}</td></tr>`).join('')}
          </tbody></table>` : '<p class="rp-empty">No expenses on this day.</p>'}
        </section>` : ''}

        ${g.staff.length ? `<section class="dp-sec" data-dtab="staff"><h4>Staff balance <span>${g.staff.length}</span></h4>
          <table class="rp-table dp-table"><tbody>${g.staff.map(txn => `<tr><td><b>${escapeHtml(txn.person || 'Staff')}</b><br><small>${escapeHtml(txn.note || '')}</small></td><td class="num strong">${signed(toCents(txn.amount))}</td></tr>`).join('')}</tbody></table></section>` : ''}

        ${app.canViewReceived() ? `<section class="dp-sec" data-dtab="recon"><h4>Reconciliation ${g.recon ? reconChip(g.live) : (g.ch.card.count || g.ch.link.count ? '<span class="rp-pill warn">no report</span>' : '')}</h4>
          ${g.recon ? `<dl class="dp-book">
            <div><dt>Card machine sales (bank report)</dt><dd>AED ${money(g.recon.totals?.posReport || 0)}</dd></div>
            <div><dt>Payment-link payments</dt><dd>AED ${money(g.recon.totals?.linkReport || 0)}</dd></div>
            <div><dt>Received now: card / link</dt><dd>AED ${money((g.live?.card) || 0)} / AED ${money((g.live?.linkIn) || 0)}</dd></div>
            <div class="${g.live && g.live.state === 'open' ? 'bad' : ''}"><dt>Differences card / link</dt><dd>AED ${signed((g.live?.pos) || 0)} / AED ${signed((g.live?.link) || 0)}</dd></div>
            ${g.live && Math.abs(g.live.saved - g.live.diff) > 2 ? `<div><dt>Difference when it was imported</dt><dd><small>AED ${signed(g.live.saved)}</small></dd></div>` : ''}
            <div><dt>Charges (card + link)</dt><dd>AED −${money(g.charges)}</dd></div>
            ${dedTypes(g.dedLines).map(x => `<div><dt>Other deduction: ${escapeHtml(x.label)}</dt><dd>AED ${dedSign(x.cents)}</dd></div>`).join('')}
            ${g.recon.totals?.posNet != null ? `<div class="total"><dt>Received in bank from the card machine</dt><dd>AED ${money(g.recon.totals.posNet)}</dd></div>` : ''}
          </dl>${this.reconHtml(g)}${(g.recon.files || []).length ? `<p class="dp-files">${g.recon.files.map(f => `<span>${escapeHtml(f)}</span>`).join('')}</p>` : ''}` : `<p class="rp-empty">${g.ch.card.count || g.ch.link.count ? 'Card or link payments on this day are not reconciled yet: import the day’s Caryaati, payment-link and bank reports in Received → Import.' : 'Nothing to reconcile on this day.'}</p>`}
        </section>` : ''}

        <section class="dp-sec dp-refunds" id="dpRefunds" data-dtab="refunds"><h4>Refunds <span>…</span></h4><div class="dp-sk"><span></span><span></span><span></span></div></section>`);
      this.showTab(this.tab);
      const canOpen = tab => (tab === 'received' ? app.canViewReceived() : tab === 'expenses' ? app.canViewExpenses() : app.canViewCash());
      dayFoot.innerHTML = PCRAed.mark(`
        ${canOpen('received') ? `<button type="button" class="sp-btn" data-dp-open="received">Open in Received</button>` : ''}
        ${canOpen('expenses') ? `<button type="button" class="sp-btn" data-dp-open="expenses">Open in Expenses</button>` : ''}
        ${canOpen('cash-vault') ? `<button type="button" class="sp-btn" data-dp-open="cash-vault">Cash Vault</button>` : ''}
        <span class="dp-spacer"></span>
        ${app.perm('cc.reports', 'export') ? '<button type="button" class="sp-btn sp-btn-primary" data-dp-pdf>⬇ Day PDF</button>' : ''}`);
      this.loadRefunds(g);
      const rex = dayBody.querySelector('.dp-recon-ex');   // the payments the import could not match, with what to fix
      if (rex) smDetails(g.date).then(list => { if (this.date === g.date && dayBody.contains(rex)) rex.innerHTML = PCRAed.mark(list.length ? exceptionsHtml(list, sRow || { date: g.date, rdiff: g.live.diff }) : ''); });
      const ex = dayBody.querySelector('#dpWhy [data-ex]');
      if (ex) smDetails(g.date).then(list => { if (this.date === g.date && dayBody.contains(ex)) ex.innerHTML = PCRAed.mark(exceptionsHtml(list, sRow)); });
    },
    // v94: the refunds of the day — deposit refunds marked refunded that day (any method) and the refund lines of the
    // day's bank report (refund, fee given back, net taken by the bank). Each shows whether it is in Expenses; one not
    // there yet is added with one click: type Network for a card refund (amount = net taken by the bank), else the
    // refund method's type (Bank / Cash / Link) with the amount refunded.
    async loadRefunds(g) {
      const box = dayBody.querySelector('#dpRefunds'); if (!box) return;
      let data = { deposit: [], bank: [] };
      try { data = (app.call && await app.call('cc_day_refunds', { p_date: g.date })) || data; } catch (_) { data = { deposit: [], bank: [], failed: true }; }
      if (this.date !== g.date || !dayBody.contains(box)) return;
      const exp = app.canViewExpenses() ? app.expenseRows() : [];
      const inv = new Set(exp.map(row => String(row.invoice_number || '').trim().toUpperCase()));
      const deps = (data.deposit || []).slice(), list = [];
      const HOW = { card: 'Card (POS)', link: 'Payment link', bank: 'Bank transfer', cash: 'Cash' };
      const howOf = x => (x.kind === 'card' && x.via === 'link' ? 'Payment link' : HOW[x.kind] || x.kind);
      (data.bank || []).forEach(line => {
        const auth = String(line.auth || '').trim(), arn = String(line.arn || '').trim();
        const di = deps.findIndex(r => (auth && r.refund_auth === auth) || (arn && r.refund_arn === arn));
        const dep = di >= 0 ? deps.splice(di, 1)[0] : null;
        const posted = g.refunds.find(item => item.auth_code === auth && (!arn || item.arn === arn));
        const cents = Math.abs(Number(line.cents) || 0), net = Math.abs(Number(line.netCents) || 0) || cents;
        list.push({ kind: 'card', via: line.source === 'link' || /link/i.test(line.type || '') ? 'link' : 'pos', fromReport: line.netCents != null && Number(line.netCents) !== 0, name: dep?.customer_name || posted?.customer_name || '', contract: dep?.contract_no || posted?.contract_no || '', card: line.card || dep?.refund_card || '',
          auth, arn, cents, fee: Math.abs(Number(line.feeCents) || 0), net, ref: auth ? `RF ${auth}` : '', inExp: Boolean(auth && inv.has(`RF ${auth}`.toUpperCase())) });
      });
      g.refunds.filter(item => !list.some(x => x.auth && x.auth === item.auth_code)).forEach(item => {   // posted before, no bank line of this day
        list.push({ kind: 'card', via: /link/i.test(item.txn_type || '') ? 'link' : 'pos', fromReport: Boolean(Number(item.net_amount)), name: item.customer_name || '', contract: item.contract_no || '', card: `${item.card_brand || ''} ****${item.card_last4 || ''}`, auth: item.auth_code, arn: item.arn,
          cents: toCents(item.amount), fee: toCents(item.fee_returned || 0), net: Math.abs(toCents(item.net_amount || 0)) || toCents(item.amount), ref: `RF ${item.auth_code}`, inExp: inv.has(`RF ${item.auth_code}`.toUpperCase()) });
      });
      deps.forEach(r => {
        const cents = toCents(r.amount || 0), how = r.method || 'card';
        const ref = how === 'card' && r.refund_auth ? `RF ${r.refund_auth}` : `RF CN ${r.contract_no}`;
        const same = exp.some(row => row.entry_date === g.date && Math.abs(rowCents(row, (app.expenseColumns() || []).map(([, f]) => f))) === cents
          && String(`${row.supplier || ''} ${row.spent_by || ''}`).toUpperCase().includes(String(r.customer_name || '').toUpperCase().split(' ')[0] || '§'));
        list.push({ kind: how, name: r.customer_name || '', contract: r.contract_no || '', card: r.refund_card || r.card_no || '', auth: r.refund_auth || '', arn: r.refund_arn || '', ref: ref,
          cents, fee: 0, net: cents, waiting: how === 'card', inExp: inv.has(ref.toUpperCase()) || same, txt: r.ref || '' });
      });
      // v105: a card / link refund already in Expenses with another amount than what the bank / provider took (e.g. the
      // refund itself) is flagged, with a one-click correction to the net taken
      const expFields = (app.expenseColumns() || []).map(([, f]) => f);
      const expByRef = new Map(); exp.forEach(row => { const k = String(row.invoice_number || '').trim().toUpperCase(); if (k) expByRef.set(k, (expByRef.get(k) || []).concat([Math.abs(rowCents(row, expFields))])); });
      list.forEach(x => { if (x.kind !== 'card' || !x.inExp || !x.fromReport || !x.ref) return; const got = expByRef.get(x.ref.toUpperCase()) || [];
        if (got.length === 1 && got[0] !== x.net) x.wrong = got[0]; else if (got.length > 1) x.several = got.length; });
      const tabN = dayBody.querySelector('[data-dtab-n="refunds"]'); if (tabN) { tabN.textContent = list.length || ''; tabN.hidden = !list.length; }
      this.refundList = list;
      const canAdd = app.canAdd && app.canAdd('expenses');
      const todo = list.filter(x => !x.inExp);
      const tot = list.reduce((t, x) => t + x.cents, 0), bankTot = list.filter(x => x.kind === 'card').reduce((t, x) => t + x.net, 0);
      if (!list.length) { box.innerHTML = PCRAed.mark(`<h4>Refunds <span>0</span></h4><p class="rp-empty">${data.denied ? 'Refunds are not part of your access.' : data.failed ? 'The refunds could not be loaded.' : 'No refund on this day.'}</p>`); return; }
      box.innerHTML = PCRAed.mark(`<h4>Refunds <span>${list.length} · AED ${money(tot)}</span>${canAdd && todo.length ? `<button type="button" class="sp-btn sp-btn-small dp-addall" data-dp-addexp="all">Add ${todo.length} to Expenses</button>` : ''}</h4>
        <table class="rp-table dp-table dp-rf-table"><thead><tr><th>Customer</th><th class="num">Refunded</th><th class="num" title="What the bank / link provider really took from us: the refund less the charges it gave back">Taken from us</th><th>Expenses</th></tr></thead><tbody>${list.map((x, i) => `<tr>
          <td><b>${escapeHtml(x.name || 'Customer not known')}</b>${x.contract ? ` <small>CN ${escapeHtml(x.contract)}</small>` : ''}<br><small><span class="dp-rf-how ${x.kind === 'card' && x.via === 'link' ? 'link' : x.kind}">${escapeHtml(howOf(x))}</span>${x.card ? ` ${escapeHtml(x.card)}` : ''}${x.arn ? ` · ARN ${escapeHtml(x.arn)}` : ''}${x.txt ? ` · ${escapeHtml(x.txt)}` : ''}${x.waiting ? ' · bank report line not imported for this day' : ''}</small></td>
          <td class="num">−${money(x.cents)}</td>
          <td class="num">${x.kind === 'card' ? `<b>−${money(x.net)}</b>${x.fee ? `<br><small>fee back ${money(x.fee)}</small>` : ''}` : '<small>—</small>'}</td>
          <td>${x.wrong != null ? `<span class="rp-pill warn" title="Expenses has AED ${money(x.wrong)} for ${escapeHtml(x.ref)}; the ${x.via === 'link' ? 'provider' : 'bank'} took AED ${money(x.net)}">Expenses AED ${money(x.wrong)}</span>${app.fixExpenseAmount && app.canAdd && app.canAdd('expenses') ? `<button type="button" class="sp-btn sp-btn-small dp-fixexp" data-dp-fixexp="${i}">Correct to AED ${money(x.net)}</button>` : ''}`
            : x.several ? `<span class="rp-pill warn">${x.several} rows with ${escapeHtml(x.ref)} in Expenses</span>`
            : x.inExp ? '<span class="rp-pill ok">✓ in Expenses</span>' : canAdd ? `<button type="button" class="sp-btn sp-btn-small" data-dp-addexp="${i}">Add to Expenses</button>` : '<span class="rp-pill warn">not in Expenses</span>'}</td></tr>`).join('')}</tbody>
          <tfoot><tr><td>Total</td><td class="num">−${money(tot)}</td><td class="num">${bankTot ? `−${money(bankTot)}` : ''}</td><td></td></tr></tfoot></table>
        <p class="dp-note">Card refunds go to Expenses as <b>Network</b> and payment-link refunds as <b>Link</b>, with what was really taken from us (the refund less the charges the bank / provider gave back), dated the report — added automatically when the bank POS or payment-link report is imported in Received → Import.</p>`);
    },
    fixRefundExpense(i) {
      const x = (this.refundList || [])[Number(i)]; if (!x || x.wrong == null) return;
      if (!window.confirm(`Correct ${x.ref} in Expenses from ${money(x.wrong)} to ${money(x.net)}?\n\n${money(x.cents)} went to the customer; the ${x.via === 'link' ? 'payment-link provider' : 'bank'} took ${money(x.net)} from us (charges ${money(x.cents - x.net)} given back).`)) return;
      const n = app.fixExpenseAmount(x.ref, x.net);
      if (!n) { app.showToast(`${x.ref} could not be corrected automatically — change it in Expenses.`, true); return; }
      app.showToast(`${x.ref} corrected in Expenses: AED ${money(x.net)} (was AED ${money(x.wrong)}). Saving automatically.`);
      const top = dayBody.scrollTop; this.render(); dayBody.scrollTop = top;   // every tab shows the new amount (the tab stays)
    },
    addRefundsToExpenses(which) {
      const list = (this.refundList || []).filter((x, i) => !x.inExp && (which === 'all' || String(i) === String(which)));
      if (!list.length) return;
      const types = app.expenseTypeNames ? app.expenseTypeNames() : [];
      const typeOf = k => { const want = { card: 'Network', bank: 'Bank', cash: 'Cash', link: 'Link' }[k.kind === 'card' && k.via === 'link' ? 'link' : k.kind] || 'Network'; return types.includes(want) || !types.length ? want : (types.find(t => /network/i.test(t)) || want); };
      let column = 'rental_fine_rf';
      try { for (let i = 0; i < localStorage.length; i += 1) { const k = localStorage.key(i); if (/refund-import$/.test(k)) { const v = JSON.parse(localStorage.getItem(k) || '{}'); if (v.column) column = v.column; } } } catch (_) { /* default column */ }
      const entries = list.map(x => ({ entry_date: this.date,
        supplier: x.kind === 'card' ? `${x.via === 'link' ? 'Link' : 'Card'} refund ${x.card ? '****' + String(x.card).slice(-4) : ''}${x.contract ? ` · CN ${x.contract}` : ''}`.replace('  ', ' ') : `Deposit refund · ${({ bank: 'bank transfer', cash: 'cash', link: 'payment link' })[x.kind] || x.kind}${x.contract ? ` · CN ${x.contract}` : ''}`,
        spent_by: x.name || '', invoice_number: x.ref, transaction_type: typeOf(x), amounts: { [column]: x.kind === 'card' ? x.net : x.cents } }));
      const added = app.addExpenseEntries(entries);
      list.forEach(x => { x.inExp = true; });
      app.showToast(`${added} refund${added === 1 ? '' : 's'} added to Expenses (${dmy(this.date)}). Saving automatically.`);
      const g = this.gather(this.date); this.loadRefunds(g);
    },
    // v119: a card / link difference that was checked — mark it resolved with the reason; it opens again if the figures change
    reconHtml(g) {
      const L = g.live; if (!L || L.state === 'ok') return '';
      const can = app.perm('cc.differences', 'edit'), r = L.review;
      if (L.state === 'resolved') return `<p class="rp-check ok">Resolved${r.by_user ? ` by ${escapeHtml(r.by_user)}` : ''} on ${dmy(String(r.at).slice(0, 10))}: ${escapeHtml([r.reason, r.note].filter(Boolean).join(' — '))}${can ? ' <button type="button" class="sp-btn sp-btn-small" data-dp-recon="open">Open again</button>' : ''}</p>`;
      if (L.state === 'timing') return `<p class="rp-check ok">${signed(L.diff)} on this day comes back on ${String(L.with).split(',').map(v => `<a href="#" data-open-day="${v}">${dmy(v)}</a>`).join(' and ')} — the same payments counted on two days. Nothing to do.</p>`;
      if (L.state !== 'open') return '';
      return `${r && r.status === 'resolved' ? `<p class="rp-check warn">It was resolved at ${signed(Number(r.diff_cents))}; the difference changed since.</p>` : ''}<div class="st-ex dp-recon-ex" data-ex="${g.date}"><span class="st-load">Looking for the unmatched payments of that day…</span></div>
        ${can ? `<div class="dp-review"><h5>Checked it? Mark it resolved</h5><div class="dp-form"><label class="dp-field"><span>Reason</span><select data-dp-rreason><option value="">Choose a reason…</option>${['Payment counted on another day', 'Corrected in Received', 'Bank / link report error', 'Refund or voided transaction', 'Wrong payment type', 'Duplicate entry', 'Other'].map(x => `<option>${x}</option>`).join('')}</select></label>
          <label class="dp-field"><span>Note</span><textarea data-dp-rnote rows="2" maxlength="1000" placeholder="What did you find?"></textarea></label><div class="dp-actions"><button type="button" class="sp-btn sp-btn-primary" data-dp-recon="resolved">Mark ${signed(L.diff)} as resolved</button></div></div></div>` : ''}`;
    },
    async saveRecon(status) {
      const g = this.gather(this.date), reason = dayBody.querySelector('[data-dp-rreason]')?.value || '', note = dayBody.querySelector('[data-dp-rnote]')?.value.trim() || '';
      if (status === 'resolved' && !reason && !note) { app.showToast('Choose a reason or write a note first.', true); return; }
      try {
        const r = await app.call('cc_recon_review_save', { p_date: g.date, p_diff: g.live.diff, p_status: status, p_reason: reason, p_note: note });
        reconReviews.set(r.report_date, r);
        if (data) { const before = data.previous, label = data.previousLabel; data = summarise(period.from, period.to, collectionRows, refundRows); data.previous = before; data.previousLabel = label; }
        app.showToast(status === 'resolved' ? 'Marked as resolved.' : 'Open again.'); this.render(); if (data) render();
      } catch (error) { app.showToast(error?.message || 'Could not save.', true); }
    },
    reviewHtml(g, canReview) {
      const c = g.cash, r = g.review || {};
      const st = r.status || 'open';
      const changed = g.review && c.diff != null && toCents(r.difference) !== c.diff;
      const hints = this.hints(g);
      const nd = c.newDiff || 0;
      const canAdjust = canReview && nd && !r.adjustment && app.canAdd(nd < 0 ? 'expenses' : 'received');
      return `<div class="dp-review">
        <h5>Investigate &amp; resolve</h5>
        ${changed ? `<p class="rp-check warn">The difference changed since it was reviewed (then ${signed(toCents(r.difference))}, now ${signed(c.diff)}). Check it again.</p>` : ''}
        ${hints.length ? `<ul class="dp-hints">${hints.map(([tone, text]) => `<li class="${tone}">${escapeHtml(text)}</li>`).join('')}</ul>` : ''}
        ${canReview ? `<form class="dp-form" data-dp-form>
          <div class="dp-seg" role="radiogroup" aria-label="Status">${Object.entries(DIFF_STATUS).map(([k, v]) => `<button type="button" role="radio" aria-checked="${st === k}" class="${st === k ? 'on ' + v.tone : ''}" data-dp-status="${k}">${v.label}</button>`).join('')}</div>
          <label class="dp-field"><span>Reason</span><select name="reason"><option value="">Choose a reason…</option>${REASONS.map(x => `<option ${r.reason === x ? 'selected' : ''}>${escapeHtml(x)}</option>`).join('')}${r.reason && !REASONS.includes(r.reason) ? `<option selected>${escapeHtml(r.reason)}</option>` : ''}</select></label>
          <label class="dp-field"><span>Note</span><textarea name="note" rows="3" maxlength="1000" placeholder="What did you find? e.g. recounted, AED 500 note found in the drawer / receipt #123 was card, not cash">${escapeHtml(r.note || '')}</textarea></label>
          <div class="dp-actions">
            <button type="submit" class="sp-btn sp-btn-primary">Save review</button>
            ${canAdjust ? `<button type="button" class="sp-btn" data-dp-adjust title="Adds a Cash entry dated ${dmy(g.date)} so the cash book matches the count">Post adjustment ${signed(nd)}</button>` : ''}
          </div>
          ${r.adjustment ? `<p class="dp-adj">Adjustment posted: ${r.adjustment.ledger === 'expenses' ? 'Expenses · Misc Exp.' : 'Received · Others'} AED ${money(Math.round(r.adjustment.amount * 100))} · ref ${escapeHtml(r.adjustment.ref || '')}</p>` : ''}
        </form>` : `<p class="rp-empty">${cashDiffsManaged ? (g.review ? `Status: <b>${(DIFF_STATUS[st] || DIFF_STATUS.open).label}</b>${r.reason ? ` · ${escapeHtml(r.reason)}` : ''}${r.note ? `<br>${escapeHtml(r.note)}` : ''}` : 'Not reviewed yet. You can view differences; ask an administrator for “Cash differences → Edit” to review them.') : 'Run migrations/SQL_010.sql in Supabase to save reviews of cash differences.'}</p>`}
        ${(r.history || []).length ? `<details class="dp-history"><summary>History (${r.history.length})</summary><ul>${r.history.slice().reverse().map(h => `<li><b>${escapeHtml((DIFF_STATUS[h.status] || {}).label || h.status)}</b>${h.reason ? ` · ${escapeHtml(h.reason)}` : ''}${h.adjustment ? ' · adjustment' : ''}<small>${escapeHtml(h.by || '')} · ${new Date(h.at).toLocaleString('en-GB')}${h.difference != null ? ` · difference AED ${money(toCents(h.difference))}` : ''}</small>${h.note ? `<span>${escapeHtml(h.note)}</span>` : ''}</li>`).join('')}</ul></details>` : ''}
      </div>`;
    },
    record(g, patch) {
      const c = g.cash;
      return Object.assign({
        diff_date: g.date, expected: c.close / 100, counted: (c.counted ?? 0) / 100, difference: (c.diff ?? 0) / 100, new_difference: (c.newDiff ?? 0) / 100,
        status: g.review?.status || 'open', reason: g.review?.reason || '', note: g.review?.note || ''
      }, patch);
    },
    async save(patch, okText) {
      if (this.busy) return;
      this.busy = true;
      try {
        const g = this.gather(this.date);
        const saved = await app.saveCashDifference(this.record(g, patch));
        if (saved) cashDiffs.set(saved.diff_date, saved);
        app.showToast(okText || 'Review saved.');
        this.render();
        if (data) render();
      } catch (error) { app.showToast(error?.message || 'Could not save.', true); }
      finally { this.busy = false; }
    },
    async adjust() {
      const g = this.gather(this.date);
      const nd = g.cash?.newDiff || 0;
      if (!nd) return;
      const note = dayBody.querySelector('[data-dp-form] textarea')?.value.trim() || '';
      if (!window.confirm(`Post a cash adjustment of ${signed(nd)} dated ${dmy(g.date)}?\n\n${nd < 0 ? 'A Cash expense (Misc Exp.) named “CASH DIFFERENCE (short)”' : 'A Cash receipt (Others) named “CASH DIFFERENCE (excess)”'} is added and saved like any other entry. From this day on the expected cash then matches the count.\n\nOnly do this when the money is really missing or extra, not for counting mistakes.`)) return;
      try {
        const adjustment = app.postCashAdjustment({ date: g.date, cents: nd, note });
        adjustment.at = new Date().toISOString();
        adjustment.by = app.userName ? app.userName() : '';
        await this.save({ status: 'resolved', reason: 'Adjustment posted', note: note || `Adjustment ${signed(nd)} posted`, adjustment }, 'Adjustment entry added — it saves automatically.');
      } catch (error) { app.showToast(error?.message || 'Could not post the adjustment.', true); }
    },
    async pdf() {
      const g = this.gather(this.date);
      try {
        const { jsPDF } = await loadPdfLibrary();
        const P = window.PCR;
        if (P?.Brand) await P.Brand.loadLogo();
        const doc = new jsPDF({ unit: 'pt', format: 'a4' });
        const company = app.getCompany();
        const plain = value => (typeof value === 'string' ? value.replace(/−/g, '-') : value);
        const prevMeta = P?.Exporter?.meta;
        if (P?.Exporter) P.Exporter.meta = () => ({ company: company.name || 'Premium Car Rentals', user: app.userName ? app.userName() : '', brand: 'Collection Center' });
        let y = P?.Exporter ? P.Exporter.pdfHeader(doc, `Day report · ${WEEKDAYS_LONG[parseIso(g.date).getDay()]} ${dmy(g.date)}`, 'Amounts in AED') : 50;
        const table = (title, head, body, opts = {}) => {
          if (!body.length) return;
          if (y > 730) { doc.addPage(); y = 50; }
          doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(30, 40, 55); doc.text(title, 36, y); y += 6;
          doc.autoTable({ startY: y, head: [head.map(plain)], body: body.map(row => row.map(plain)), margin: { left: 36, right: 36, bottom: 40 }, theme: 'grid',
            styles: { fontSize: 8.5, cellPadding: 4, lineColor: [228, 232, 240], lineWidth: 0.5 }, headStyles: { fillColor: [241, 244, 249], textColor: [70, 80, 100], fontStyle: 'bold' },
            columnStyles: opts.columnStyles || {} });
          y = doc.lastAutoTable.finalY + 18;
        };
        table('Summary', ['Figure', 'AED'], [
          ['Collection (without withdraw & sold cars)', money(g.recTotal)], ['Cash received', money(g.ch.cash.cents)], ['Card / link / bank / other', money(g.recTotal - g.ch.cash.cents)],
          ...(g.nonRev ? [['Withdraw & sold cars (not revenue)', money(g.nonRev)]] : []),
          ['Expenses', money(g.expTotal)], ['Cash expenses', money(g.expCash)], ['Net (received - expenses)', money(g.recTotal - g.expTotal)],
          ...(g.charges ? [['Bank & link charges', '-' + money(g.charges)]] : []), ...dedTypes(g.dedLines).map(x => ['Other deduction: ' + x.label, '-' + money(x.cents)]), ...(g.refundCents ? [['Card refunds', '-' + money(g.refundCents)]] : [])
        ], { columnStyles: { 1: { halign: 'right' } } });
        if (g.cash) {
          const c = g.cash;
          table('Cash book', ['', 'AED'], [['Opening (expected)', money(c.open)], ['+ Cash received', money(c.in)], ['- Cash expenses', money(c.out)], ['- Staff movements', signed(-c.staff)],
            ['Expected closing cash', money(c.close)], ['Counted', c.counted == null ? 'not counted' : money(c.counted)],
            ...(c.diff != null ? [['Difference', signed(c.diff)], ['New on this day', signed(c.newDiff || 0)]] : []),
            ...(g.review ? [['Review', `${(DIFF_STATUS[g.review.status] || {}).label || g.review.status}${g.review.reason ? ' - ' + g.review.reason : ''}${g.review.note ? ' - ' + g.review.note : ''}`]] : [])], { columnStyles: { 1: { halign: 'right' } } });
        }
        table('Received', ['Name', 'Type', 'Merchant / ref', 'Total'], g.received.map(row => [row.name || '', row.transaction_type || 'Cash', row.merchant || '', money(rowCents(row, g.receivedFields))]), { columnStyles: { 3: { halign: 'right' } } });
        table('Expenses', ['Supplier', 'Spent by', 'Type', 'Category', 'Total'], g.expenses.map(row => [row.supplier || '', row.spent_by || '', row.transaction_type || 'Cash', g.expenseCols.filter(([, f]) => toCents(row[f])).map(([l]) => l).join(', '), money(rowCents(row, g.expenseFields))]), { columnStyles: { 4: { halign: 'right' } } });
        table('Staff balance', ['Staff', 'Note', 'Amount'], g.staff.map(txn => [txn.person || '', txn.note || '', signed(toCents(txn.amount))]), { columnStyles: { 2: { halign: 'right' } } });
        table('Card refunds', ['Customer', 'Card', 'ARN', 'Amount'], g.refunds.map(item => [item.customer_name || '', `${item.card_brand} ****${item.card_last4}`, item.arn, money(toCents(item.amount))]), { columnStyles: { 3: { halign: 'right' } } });
        if (P?.Exporter) { P.Exporter.pdfFooter(doc); P.Exporter.meta = prevMeta; }
        doc.save(`Day_report_${g.date}.pdf`);
        app.showToast('Day PDF downloaded.');
      } catch (error) { app.showToast(`The PDF could not be created: ${error?.message || error}`, true); }
    }
  };
  if (dayDialog) {
    document.getElementById('closeDayPanel').addEventListener('click', () => dayDialog.close());
    document.getElementById('dayPrev').addEventListener('click', () => Day.step(-1));
    document.getElementById('dayNext').addEventListener('click', () => Day.step(1));
    dayDialog.addEventListener('click', event => { if (event.target === dayDialog) dayDialog.close(); });
    dayDialog.addEventListener('keydown', event => {
      if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) return;
      if (event.key === 'ArrowLeft') { event.preventDefault(); Day.step(-1); }
      if (event.key === 'ArrowRight') { event.preventDefault(); Day.step(1); }
    });
    dayBody.addEventListener('click', event => {
      const tabBtn = event.target.closest('[data-dtab-go]'); if (tabBtn) { Day.showTab(tabBtn.dataset.dtabGo); dayBody.scrollTop = 0; return; }
      const openDay = event.target.closest('[data-open-day]');
      if (openDay) { Day.open(openDay.dataset.openDay, Day.totalKey ? `col:${Day.totalKey}` : ''); return; }
      const status = event.target.closest('[data-dp-status]');
      if (status) {
        status.parentElement.querySelectorAll('button').forEach(button => { const on = button === status; button.className = on ? `on ${DIFF_STATUS[button.dataset.dpStatus].tone}` : ''; button.setAttribute('aria-checked', String(on)); });
        return;
      }
      const rc = event.target.closest('[data-dp-recon]'); if (rc) { Day.saveRecon(rc.dataset.dpRecon); return; }
      if (event.target.closest('[data-dp-adjust]')) Day.adjust();
      const addExp = event.target.closest('[data-dp-addexp]');
      if (addExp) { Day.addRefundsToExpenses(addExp.dataset.dpAddexp); return; }
      const fixExp = event.target.closest('[data-dp-fixexp]');
      if (fixExp) { Day.fixRefundExpense(fixExp.dataset.dpFixexp); return; }
    });
    dayBody.addEventListener('submit', event => {
      event.preventDefault();
      const form = event.target;
      const status = form.querySelector('[data-dp-status].on')?.dataset.dpStatus || 'open';
      const reason = form.querySelector('[name="reason"]').value;
      const note = form.querySelector('[name="note"]').value.trim();
      if ((status === 'resolved' || status === 'explained') && !reason && !note) { app.showToast('Choose a reason or write a note before marking it explained / resolved.', true); return; }
      Day.save({ status, reason, note });
    });
    dayFoot.addEventListener('click', event => {
      const open = event.target.closest('[data-dp-open]');
      if (open) { dayDialog.close(); app.openSheetOn(open.dataset.dpOpen, Day.date); return; }
      if (event.target.closest('[data-dp-pdf]')) Day.pdf();
    });
  }

  // ---- Summary (one line per day, like the owner's Excel sheet) ----------------------
  // Left: cash and collections (On hand → Cash/Card/Link/Bank/Others → Total collection →
  // cash Expense → Banked (Staff Balance) → Balance → Difference with the cash count).
  // Middle: what the bank / link provider actually pays (net), refunds added back.
  // Right: what the bank POS and link reports say was sold (gross), the difference with
  // Caryaati, the charges (expected − received) and their %. Last: link money not paid out yet.
  let mode = 'reports';
  const SM_GROUPS = [['', 1], ['Collections & cash', 12], ['Received in bank', 6], ['As per bank / link reports', 6], ['', 1]];
  const SM_COLS = [
    { k: 'date', label: 'Date' },
    { k: 'open', label: 'On Hand', cls: 'b', tip: 'Total cash on hand at the start of the day = Available Cash (in the vault) + Staff Balance (cash held by staff)' },
    { k: 'cash', label: 'Cash', tip: 'Cash received (without Withdraw and Sold Cars)' }, { k: 'card', label: 'Card' }, { k: 'link', label: 'Link' }, { k: 'bank', label: 'Bank' }, { k: 'other', label: 'Others' },
    { k: 'total', label: 'Total Collection', cls: 'b', tip: 'Cash + Card + Link + Bank + Others = revenue. Withdraw and Sold Cars are not included' },
    { k: 'nonrev', label: 'W/D & Sold', cls: 'amber', tip: 'Withdraw + Sold Cars: money received that is not revenue (not in Total Collection). Their cash is part of the Balance, like in Cash Vault' },
    { k: 'expense', label: 'Expense', tip: 'Expenses paid in cash (they come out of the cash in hand)' },
    { k: 'banked', label: 'Banked', tip: 'Cash taken out of the vault: Staff Balance movements (banked / given to staff, minus returned)' },
    { k: 'balance', label: 'Balance', cls: 'b', tip: 'Available Cash at the start of the day + Cash + W/D & Sold paid in cash − Expense − Banked = cash that should be in the vault (compared with the cash count)' },
    { k: 'diff', label: 'Difference', cls: 'red', tip: 'Cash Vault count − Balance (only on days with a cash count)' },
    // v119: receipts and refunds apart, per channel — a day with only a refund shows 0.00 received and the refund
    { k: 'rFab', label: 'FAB', tip: 'Card machine: what really reaches the bank = NET PAYABLE of the bank report (after charges, refunds and other deductions)', grp: 1 },
    { k: 'rFabRef', label: 'Refunds', tip: 'Card refunds the bank took out of the settlement (bank POS report). Already taken off in FAB' },
    { k: 'rOther', label: 'Other Deduction', tip: 'Taken by the bank besides the charges on the sales: slice fee, fraud shield, loan recovery and so on, with VAT (bank POS report). Already taken off in FAB' },
    { k: 'rLink', label: 'Link', tip: 'Payment link: what the provider really pays (after charges and after the refunds in the next column)' },
    { k: 'rLinkRef', label: 'Refunds', tip: 'Refunds the provider takes out of the link payout (payment-link report). Already taken off in Link' },
    { k: 'rTotal', label: 'Total', cls: 'b', tip: 'FAB + Link = what really reaches the bank (the refunds and other deductions are already taken off). On a day with only refunds that column shows 0.00 and the refund is taken off here' },
    { k: 'eFab', label: 'FAB', tip: 'Card machine sales in the bank POS report (gross)', grp: 1 },
    { k: 'eLink', label: 'Link', tip: 'Payment-link payments in the link report (gross)' },
    { k: 'eTotal', label: 'Total', cls: 'b' },
    { k: 'rdiff', label: 'Diff.', cls: 'red', tip: 'Reports total − (Card + Link) in Received. 0.00 = everything matched' },
    { k: 'charges', label: 'Charges', tip: '(Card + Link in Received) − what was paid for the sales (FAB + Link received, with the refunds added back) = bank and link charges. Refunds and Other Deduction are not part of it' },
    { k: 'pct', label: '%', tip: 'Charges ÷ (Card + Link in Received)' },
    { k: 'due', label: 'Link due', cls: 'green', tip: 'Link payments of the day whose weekly payout is not marked as received yet', grp: 1 }
  ];

  function summaryRows() {
    const d = data;
    const end = period.to < app.today() ? period.to : app.today();
    const byDay = new Map(d.days.map(row => [row.date, row]));
    const recon = new Map(collectionRows.map(item => [item.report_date, item.totals || {}]));
    const payouts = app.getLinkPayouts();
    const rows = [];
    for (let date = period.from; date <= end; date = addDays(date, 1)) {
      const day = byDay.get(date) || { cash: 0, card: 0, link: 0, bank: 0, other: 0, received: 0, nonRev: 0, nrCash: 0, nrCard: 0, nrLink: 0, nrBank: 0, nrOther: 0 };
      // card / link as they reach the bank (incl. a withdraw / sold car paid by card or link) for the comparisons with the reports
      const cardAll = day.card + (day.nrCard || 0), linkAll = day.link + (day.nrLink || 0);
      const book = cashDay(date) || { open: 0, staffOpen: 0, in: 0, out: 0, staff: 0, close: 0, diff: null, counted: null };
      const t = recon.get(date);
      const pos = t && t.posReport != null;
      const lnk = t && t.linkReport != null;
      const has = Boolean(pos || lnk);
      const posRef = pos ? Math.abs(t.refundsNet || 0) : 0;
      const nFab = pos ? (t.posNet || 0) : null;   // v122: what really arrives — the report's net already has the refunds taken out
      // v105: refunds of BOTH reports — the bank's (out of the POS settlement) and the payment-link report's (the provider
      // takes their net out of the link payout). Link = what the provider really pays = net of the day's link sales − the
      // net of its refunds; Refund adds them back so Total / Charges still compare the day's sales. v119: the refunds are shown apart, in their own column (negative). v122: FAB and Link are what is received AFTER those refunds; Total = FAB + Link.
      const linkRef = lnk ? Math.abs(t.linkRefundsNet || 0) : 0;
      const rFabRef = pos ? -posRef : null, rLinkRef = lnk ? -linkRef : null;
      const nLink = lnk ? (t.linkNet || 0) - linkRef : null;
      // v123: a day on which more was refunded than collected (e.g. only refunds) shows 0.00 received, never a minus: the refund stands in
      // Refunds and is in the Total. The Grand Total is worked out with the real figures (nFab / nLink), so FAB + Link = Total there.
      const rFab = nFab == null ? null : Math.max(0, nFab), rLink = nLink == null ? null : Math.max(0, nLink);
      const eFab = pos ? t.posReport : null;
      const eLink = lnk ? t.linkReport : null;
      const rSales = has ? (nFab || 0) + posRef + (nLink || 0) + linkRef : null;   // paid for the day's sales: what the charges are worked out with
      const rTotal = has ? rSales - posRef - linkRef : null;
      const eTotal = has ? (eFab || 0) + (eLink || 0) : null;
      // compare like with like: only the channels whose report is in
      const carCompare = (pos ? cardAll : 0) + (lnk ? linkAll : 0);
      // like the sheet: charges = (Card + Link in Received) − what was actually paid
      const extra = pos ? t.posExtra || 0 : 0;                  // v127: slice fee, fraud shield… in their own column, not in Charges
      const charges = has ? carCompare - rSales - extra : null;
      const linkGross = lnk ? t.linkReport - linkRef : linkAll;   // v105: less what the link refunds take from the payout
      const paid = Boolean(payouts[mondayOf(date)]);
      rows.push({
        date, sunday: parseIso(date).getDay() === 0,
        // v83: On Hand = Available Cash (vault) + Staff Balance (cash held by staff), both at the start of the day
        open: (book.open || 0) + (book.staffOpen || 0), avail: book.open || 0, staffBal: book.staffOpen || 0, cash: day.cash, card: day.card, link: day.link, bank: day.bank, other: day.other,
        total: day.cash + day.card + day.link + day.bank + day.other, nonrev: day.nonRev || 0,
        expense: book.out, banked: book.staff, balance: book.close, diff: book.diff, counted: book.counted,
        rFab, rFabRef, rOther: pos ? -extra : null, rLink, rLinkRef, rTotal, eFab, eLink, eTotal, nFab, nLink,
        rdiff: has ? eTotal - carCompare : null, charges, pct: has && carCompare ? charges / carCompare : null, compare: has ? carCompare : 0,
        due: linkGross && !paid ? linkGross : 0,
        missing: !has && (cardAll || linkAll) ? true : false,
        _t: t || null, _day: Object.assign({}, day, { card: cardAll, link: linkAll }), _book: book
      });
    }
    return { rows, totals: smTotals(rows), counted: rows.some(row => row.diff != null) };
  }
  // Grand Total of the rows shown (all days, or only the ones left by the column filters)
  function smTotals(rows) {
    const sum = key => rows.reduce((total, row) => total + (row[key] || 0), 0);
    const totals = {};
    ['cash', 'card', 'link', 'bank', 'other', 'total', 'nonrev', 'expense', 'banked', 'rFab', 'rFabRef', 'rOther', 'rLink', 'rLinkRef', 'rTotal', 'eFab', 'eLink', 'eTotal', 'rdiff', 'charges', 'due'].forEach(key => { totals[key] = sum(key); });
    totals.rFab = Math.max(0, sum('nFab')); totals.rLink = Math.max(0, sum('nLink'));   // v123
    const compared = rows.reduce((total, row) => total + (row.compare || 0), 0);
    totals.pct = compared ? totals.charges / compared : null;
    totals.open = rows.length ? rows[0].open : 0;
    totals.balance = rows.length ? rows[rows.length - 1].balance : 0;
    totals.diff = rows.reduce((total, row) => total + (row.diff || 0), 0);
    return totals;
  }

  const SM_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  // plain numbers (no thousands separator), like the sheet; −0.00 never shows
  const num = cents => { const c = Math.round(Number(cents || 0)); return ((c === 0 ? 0 : c) / 100).toFixed(2); };
  const smDate = iso => `${iso.slice(8, 10)}-${MONTHS[Number(iso.slice(5, 7)) - 1]}-${iso.slice(2, 4)}`;
  function smCell(row, col, total = false) {
    const v = row[col.k];
    if (col.k === 'date') return total ? 'Grand Total' : `<span class="sm-d">${smDate(row.date)}</span> <span class="sm-wd">${SM_DAYS[parseIso(row.date).getDay()]}</span>`;
    if (col.k === 'pct') return v == null ? (total ? '' : '<span class="sm-na">—</span>') : `${(v * 100).toFixed(2)}%`;
    if (v == null) {
      if (!total && col.k === 'rdiff' && row.missing) return '<span class="sm-miss" title="Card / link collections but no saved reconciliation for this day">no report</span>';
      return '';
    }
    if (col.k === 'diff' && !total && row.counted != null) return num(v);
    return num(v);
  }
  function smClass(row, col) {
    const v = row[col.k];
    const c = [col.cls || ''];
    if (col.grp) c.push('g');
    if (typeof v === 'number' && Math.round(v) === 0 && !['date', 'pct'].includes(col.k)) c.push('z');
    if (typeof v === 'number' && v < 0 && !['diff', 'rdiff'].includes(col.k)) c.push('neg');
    if ((col.k === 'diff' || col.k === 'rdiff') && typeof v === 'number' && Math.round(v) !== 0) c.push('bad');
    return c.join(' ');
  }

  // ---- Summary: "where does this figure come from?" ----------------------------------------
  // A click on a cell opens the Day panel with the figures behind that cell, the payments the
  // reconciliation could not match that day and what to check (a Grand Total cell: the days it is
  // made of). Click-and-drag selects cells to copy (Ctrl+C) — it never opens the panel.
  let lastSummary = null;
  const snapCache = new Map();
  const sgn = cents => `${cents > 0 ? '+' : cents < 0 ? '−' : ''}${num(Math.abs(cents))}`;
  const tipRow = (label, value, cls = '') => `<div class="st-row ${cls}"><span>${label}</span><b>${value}</b></div>`;
  function smDetails(date) {
    if (snapCache.has(date)) return snapCache.get(date);
    const job = (app.loadCollectionReportFor ? app.loadCollectionReportFor(date) : Promise.resolve(null))
      .then(saved => ((saved && saved.snapshot && saved.snapshot.exceptions) || []).filter(item => item && item.cents))
      .catch(() => []);
    snapCache.set(date, job);
    return job;
  }
  function neighbour(row, key) {
    // the same amount the other way round on the day before / after → a timing difference
    const rows = lastSummary ? lastSummary.rows : [];
    const i = rows.indexOf(row);
    return [rows[i - 1], rows[i + 1]].filter(Boolean).find(other => other[key] != null && Math.abs((other[key] || 0) + (row[key] || 0)) <= 2 && Math.abs(row[key]) > 100);
  }
  function tipRdiff(row) {
    const t = row._t || {}, day = row._day || {};
    const pos = t.posReport != null, lnk = t.linkReport != null;
    const dCard = pos ? t.posReport - day.card : 0, dLink = lnk ? t.linkReport - day.link : 0;
    const sheetCard = pos && t.pos != null && t.pos !== day.card ? day.card - t.pos : 0;
    const sheetLink = lnk && t.link != null && t.link !== day.link ? day.link - t.link : 0;
    let h = `<h5>Diff. ${sgn(row.rdiff)} · ${SM_DAYS[parseIso(row.date).getDay()]} ${dmy(row.date)}</h5><p class="st-sub">Bank / link reports − (Card + Link) in Received</p>`;
    if (pos) h += `<div class="st-sec">Card machine (bank POS report)</div>${tipRow('Bank report sales', num(t.posReport))}${tipRow('Received → Card', num(day.card))}${tipRow('Difference', sgn(dCard), Math.round(dCard) ? 'bad' : 'ok')}`;
    if (lnk) h += `<div class="st-sec">Payment link (provider report)</div>${tipRow('Link report', num(t.linkReport))}${tipRow('Received → Link', num(day.link))}${tipRow('Difference', sgn(dLink), Math.round(dLink) ? 'bad' : 'ok')}`;
    if ((pos && t.refundsCount) || (lnk && t.linkRefundsCount)) h += `<div class="st-sec">Refunds in the reports (not sales of this day)</div>${pos && t.refundsCount ? tipRow(`Bank report · ${t.refundsCount} refund${t.refundsCount === 1 ? '' : 's'}`, `−${num(Math.abs(t.refundsNet))}`) : ''}${lnk && t.linkRefundsCount ? tipRow(`Link report · ${t.linkRefundsCount} refund${t.linkRefundsCount === 1 ? '' : 's'} (to customers ${num(t.linkRefunds)})`, `−${num(Math.abs(t.linkRefundsNet))}`) : ''}<p class="st-note">What the bank / provider takes back for them (the refund less the charges given back) — out of the payout, shown in Refund.</p>`;
    if (!pos && !lnk) h += '<p>No bank / link report was saved for this day.</p>';
    const hints = [];
    if (sheetCard || sheetLink) hints.push(`<b>Received was changed after the day was reconciled</b>: Card ${sheetCard ? sgn(sheetCard) : '0.00'}, Link ${sheetLink ? sgn(sheetLink) : '0.00'} compared with the Caryaati report used then. Open Received for ${dmy(row.date)} and check rows added, edited or deleted later (or import that day's reports again).`);
    const total = Math.round(row.rdiff || 0);
    if (total && Math.abs(total) <= 100) hints.push(`A few fils only: rounding — one payment entered with slightly different decimals (often VAT). Compare the amounts in the bank / link report with Received line by line.`);
    else if (total > 0) hints.push(`The reports have <b>more</b> than Received: a card / link payment is missing in Received — not entered, entered as another type (e.g. Cash or Bank), or entered on another day.`);
    else if (total < 0) hints.push(`Received has <b>more</b> than the reports: a row entered as Card / Link is not in the bank / link report — wrong payment type, a duplicate row, a voided transaction, or the bank counts it on the next day.`);
    const nb = total ? neighbour(row, 'rdiff') : null;
    if (nb) hints.push(`The same amount is the other way round on ${dmy(nb.date)} → most likely one payment counted on different days (timing only; the two days cancel out).`);
    if (hints.length) h += `<div class="st-sec">What to check</div><ul>${hints.map(x => `<li>${x}</li>`).join('')}</ul>`;
    h += `<div class="st-ex" data-ex="${row.date}">${pos || lnk ? '<span class="st-load">Looking for the unmatched payments of that day…</span>' : ''}</div>`;
    return h;
  }
  function tipCash(row) {
    const book = row._book || {};
    let h = `<h5>Cash difference ${sgn(row.diff)} · ${dmy(row.date)}</h5><p class="st-sub">Cash Vault count − Balance (cash that should be in hand)</p>`;
    h += `${tipRow('Available Cash (start of day)', num(row.avail))}${tipRow('+ Cash received', num(book.in != null ? book.in : row.cash))}${(row._day?.nrCash) ? tipRow('&nbsp;&nbsp;of which withdraw / sold cars', num(row._day.nrCash)) : ''}${tipRow('− Cash expenses', num(row.expense))}${tipRow('− Banked / staff', num(row.banked))}${tipRow('= Balance', num(row.balance), 'strong')}${tipRow('Counted in Cash Vault', num(row.counted))}${tipRow('Difference', sgn(row.diff), Math.round(row.diff) ? 'bad' : 'ok')}`;
    if (book.prevDiff != null || book.newDiff != null) {
      const carried = book.prevDiff || 0, fresh = book.newDiff != null ? book.newDiff : (row.diff || 0) - carried;
      h += `<div class="st-sec">Where it started</div>${tipRow(`Carried from ${book.prevCountDate ? dmy(book.prevCountDate) : 'earlier'}`, sgn(carried))}${tipRow('New on this day', sgn(fresh), Math.round(fresh) ? 'bad' : 'ok')}`;
      if (!Math.round(fresh) && Math.round(carried)) h += `<p class="st-note">Nothing new on this day — the difference was carried from ${book.prevCountDate ? dmy(book.prevCountDate) : 'an earlier day'}. Look at the first day where “New on this day” is not 0.</p>`;
    }
    const d = Math.round(row.diff || 0), hints = [];
    if (d < 0) hints.push('Cash is <b>short</b>: an expense paid in cash but not entered, cash given to staff / banked without a Staff Balance entry, a cash receipt entered twice, or change given wrongly.');
    if (d > 0) hints.push('Cash is <b>over</b>: a cash payment received but not entered in Received (or entered as Card), an expense entered twice, or cash returned by staff without an entry.');
    if (hints.length) h += `<div class="st-sec">What to check</div><ul>${hints.map(x => `<li>${x}</li>`).join('')}</ul>`;
    return h + '<p class="st-foot">Review and resolve it in the Cash book section below.</p>';
  }
  function tipCharges(row) {
    const t = row._t || {}, day = row._day || {};
    const pos = t.posReport != null, lnk = t.linkReport != null;
    const cardCh = pos ? day.card - (t.posNet || 0) - (t.refundsNet || 0) - (t.posExtra || 0) : null;
    const linkCh = lnk ? day.link - (t.linkNet || 0) : null;
    let h = `<h5>Charges ${num(row.charges)} · ${row.pct == null ? '' : (row.pct * 100).toFixed(2) + '%'}</h5><p class="st-sub">(Card + Link in Received) − received in bank, refunds and other deductions added back</p>`;
    if (pos) h += `<div class="st-sec">Card machine</div>${tipRow('Received → Card', num(day.card))}${tipRow('− Paid by the bank (net)', num(t.posNet || 0))}${tipRow('− Refunds taken out', num(t.refundsNet || 0))}${t.posExtra ? tipRow('− Other deduction', num(t.posExtra)) : ''}${tipRow('= Card charges', num(cardCh), 'strong')}${t.posFees != null ? tipRow('Bank fees in the report', num(t.posFees)) : ''}`;
    if (lnk) h += `<div class="st-sec">Payment link</div>${tipRow('Received → Link', num(day.link))}${tipRow('− Paid by the provider (net)', num(t.linkNet || 0))}${tipRow('= Link charges', num(linkCh), 'strong')}${t.linkFees != null ? tipRow('Provider fees in the report', num(t.linkFees)) : ''}`;
    const fees = (t.posFees || 0) + (t.linkFees || 0), gap = (row.charges || 0) - fees;
    const hints = [];
    if (Math.abs(gap) > 100) hints.push(`The charges are ${sgn(gap)} away from the fees in the reports — that part is not a fee: it is the Diff. of this day (a payment missing or extra in Received) or a refund.`);
    if (row.pct != null && (row.pct > 0.05 || row.pct < 0)) hints.push('Usual charges are 2–3 %. A rate this far off nearly always means a payment is missing / extra in Received or the bank report is for another day.');
    if (hints.length) h += `<div class="st-sec">What to check</div><ul>${hints.map(x => `<li>${x}</li>`).join('')}</ul>`;
    return h;
  }
  // v127: Other Deduction — every type of the bank report with its amount and reference
  function tipOther(row) {
    const t = row._t || {}, l = t.posExtraLines || [];
    let h = `<h5>Other Deduction ${num(row.rOther)} · ${SM_DAYS[parseIso(row.date).getDay()]} ${dmy(row.date)}</h5><p class="st-sub">Taken by the bank besides the charges on the sales (bank POS report)</p>`;
    if (!l.length) return h + '<p>Nothing on this day.</p>';
    h += l.map(c => `${tipRow(escapeHtml(c.label), num(-c.cents))}${c.ref || c.auth ? `<p class="st-note">${escapeHtml([c.ref && 'Ref. ' + c.ref, c.auth && 'auth ' + c.auth].filter(Boolean).join(' · '))}</p>` : ''}`).join('') + tipRow('= Other Deduction', num(row.rOther), 'strong');
    return h + `<div class="st-sec">Received in bank</div>${tipRow('Card sales in the report', num(t.posReport))}${tipRow('− Charges (commission + VAT)', num(t.posFees))}${t.refundsNet ? tipRow('− Refunds', num(Math.abs(t.refundsNet))) : ''}${tipRow('− Other Deduction', num(t.posExtra))}${tipRow('= Received in bank (FAB)', num(t.posNet), 'strong')}`;
  }
  function tipOtherTotal(s) {
    const rows = s.rows.filter(row => row.rOther), types = dedTypes(rows.flatMap(row => (row._t && row._t.posExtraLines) || []));
    return `<h5>Other Deduction · whole period ${num(s.totals.rOther || 0)}</h5><p class="st-sub">Taken by the bank besides the charges on the sales, by type</p>${types.map(x => tipRow(`${escapeHtml(x.label)}${x.n > 1 ? ` (${x.n})` : ''}`, num(-x.cents))).join('') || '<p>Nothing in this period.</p>'}${rows.length ? `<div class="st-sec">Days</div>${rows.slice(0, 60).map(row => `<div class="st-row click" data-open-day="${row.date}" title="Open ${dmy(row.date)}"><span>${SM_DAYS[parseIso(row.date).getDay()]} ${dmy(row.date)}</span><b>${num(row.rOther)}</b></div>`).join('')}<p class="st-foot">Click a day to see its details.</p>` : ''}`;
  }
  function tipTotal(key) {
    const s = lastSummary; if (!s) return '';
    if (key === 'rOther') return tipOtherTotal({ rows: smShownRows(), totals: s.totals });
    if (!['rdiff', 'diff', 'charges', 'pct'].includes(key)) return tipColumnTotal(key);
    const label = { rdiff: 'Diff.', diff: 'Difference', charges: 'Charges', pct: 'Charges %' }[key] || 'Total';
    const field = key === 'pct' ? 'charges' : key;
    const days = s.rows.filter(row => row[field] != null && Math.round(row[field]) !== 0).sort((a, b) => Math.abs(b[field]) - Math.abs(a[field]));
    let h = `<h5>${label} · whole period ${key === 'pct' ? (s.totals.pct == null ? '' : (s.totals.pct * 100).toFixed(2) + '%') : sgn(s.totals[field] || 0)}</h5><p class="st-sub">${key === 'diff' ? 'Sum of the daily cash differences (a difference carried over several days is counted every day)' : 'Made of these days'}</p>`;
    h += days.slice(0, 60).map(row => `<div class="st-row click ${key === 'rdiff' || key === 'diff' ? 'bad' : ''}" data-open-day="${row.date}" title="Open ${dmy(row.date)}"><span>${SM_DAYS[parseIso(row.date).getDay()]} ${dmy(row.date)}</span><b>${key === 'charges' || key === 'pct' ? num(row.charges) : sgn(row[field])}</b></div>`).join('') || '<p>Nothing — every day is 0.00.</p>';
    if (days.length > 60) h += `<p class="st-note">…and ${days.length - 60} more day${days.length - 60 === 1 ? '' : 's'}.</p>`;
    if (key === 'rdiff') {
      const pairs = days.filter(row => neighbour(row, 'rdiff'));
      if (pairs.length) h += `<p class="st-note">${pairs.length} of these days cancel out with the day before / after (timing).</p>`;
    }
    return h + '<p class="st-foot">Click a day to see its details.</p>';
  }
  // ---- Unmatched payments → "what to fix" (v32) ------------------------------------------
  // The saved reconciliation keeps each unmatched payment as text (title / detail / key). Read them
  // back into facts, then go through both sides together: a Caryaati card receipt and a bank / link
  // payment of the same amount (same card, or the customer's known card) are most likely ONE payment
  // that could not be matched automatically. Every item gets one plain instruction.
  const amt = text => { const m = String(text || '').match(/AED\s*(-?[\d,]+\.\d{2})/); return m ? Math.round(Number(m[1].replace(/,/g, '')) * 100) : null; };
  function parseException(item) {
    const key = String(item.key || ''), detail = String(item.detail || ''), title = String(item.title || '');
    const parts = key.split(':');
    const last4 = (detail.match(/(?:\*{4}|…)(\d{4})/) || [])[1] || null;
    const base = { item, cents: Math.abs(item.cents || 0), last4, ack: Boolean(item.ack) };
    if (parts[0] === 'pos') return { ...base, side: 'bank', auth: parts[1] || (detail.match(/auth\s+(\S+)/) || [])[1] || '', card: (detail.match(/card\s+([\d*]+…\d{4})/) || [])[1] || '', cents: Number(parts[2]) || amt(detail) || base.cents };
    if (parts[0] === 'link') return { ...base, side: 'link', ref: (title.match(/Payment link\s+(\S+)/) || [])[1] || parts[1] || '', cents: Number(parts[2]) || amt(detail) || base.cents, contract: (detail.match(/contract\s+(\d+)/) || [])[1] || '' };
    if (parts[0] === 'car') {
      const m = detail.match(/^(.*?)\s·\sCN\s(\S*)/) || [];
      return { ...base, side: 'caryaati', name: (m[1] || '').trim(), contract: m[2] || '', cents: amt(detail) || base.cents, viaLink: /link report$/.test(title) && !/bank/.test(title) };
    }
    if (parts[0] === 'small') {
      const name = title.replace(/^Small difference\s+\S+\s+·\s+/, '');
      const m = detail.match(/Caryaati AED\s*([\d,.]+)\s+vs\s+(bank POS|payment link) AED\s*([\d,.]+)/) || [];
      return { ...base, side: 'small', name, contract: (detail.match(/CN\s(\S+)/) || [])[1] || '', caryaati: m[1] ? Math.round(Number(m[1].replace(/,/g, '')) * 100) : null, report: m[3] ? Math.round(Number(m[3].replace(/,/g, '')) * 100) : null, source: m[2] || 'bank POS', diff: item.cents || 0 };
    }
    if (parts[0] === 'unknown') return { ...base, side: 'unknown', name: (detail.split(' · ')[0] || '').trim() };
    return { ...base, side: 'other' };
  }
  function adviseExceptions(list, row) {
    const facts = list.map(parseException);
    const caryaati = facts.filter(f => f.side === 'caryaati');
    const reports = facts.filter(f => f.side === 'bank' || f.side === 'link');
    // cards we know a customer used (from any line of the day: small differences, other receipts)
    const knownCards = new Map();
    facts.forEach(f => { if (f.last4 && (f.contract || f.name)) [f.contract, f.name].filter(Boolean).forEach(k => { if (!knownCards.has(k)) knownCards.set(k, new Set()); knownCards.get(k).add(f.last4); }); });
    const cardsOf = f => new Set([...(knownCards.get(f.contract) || []), ...(knownCards.get(f.name) || [])]);
    // best pairs first: exact amount + same card > exact amount + customer's known card > exact amount > within AED 1.00
    const options = [];
    caryaati.forEach(c => reports.forEach(r => {
      if (c.viaLink && r.side === 'bank') return;
      const gap = Math.abs(c.cents - r.cents);
      if (gap > 100) return;
      let score = gap === 0 ? 10 : 4;
      let why = gap === 0 ? 'same amount' : `amount ${money(gap)} apart`;
      if (c.last4 && r.last4 && c.last4 === r.last4) { score += 6; why += ', same card'; }
      else if (!c.last4 && r.last4 && cardsOf(c).has(r.last4)) { score += 5; why += `, ${c.name.split(' ')[0] || 'customer'}'s card …${r.last4} is on another payment of this day`; }
      else if (c.last4 && r.last4 && c.last4 !== r.last4) score -= 3;
      if (r.side === 'link' && r.contract && r.contract === c.contract) { score += 6; why += ', same contract'; }
      options.push({ c, r, score, why, gap });
    }));
    options.sort((a, b) => b.score - a.score);
    const used = new Set(), pairs = [];
    options.forEach(o => { if (o.score >= 7 && !used.has(o.c) && !used.has(o.r)) { used.add(o.c); used.add(o.r); pairs.push(o); } });
    // Received rows of the day before / the day / the day after with the same amount (wrong type or day)
    const near = cents => {
      if (!app.canViewReceived() || !row) return [];
      const fields = app.receivedColumns().map(([, f]) => f);
      const days = [addDays(row.date, -1), row.date, addDays(row.date, 1)];
      return app.receivedRows().filter(r => days.includes(r.entry_date) && Math.abs(rowCents(r, fields) - cents) <= 1).slice(0, 3)
        .map(r => `${escapeHtml(r.name || '—')} · ${escapeHtml(r.transaction_type || 'Cash')} · ${dmy(r.entry_date)}`);
    };
    const t = row?._t || {}, day = row?._day || {};
    const sheetCard = t.pos != null && t.pos !== day.card ? day.card - t.pos : 0;
    const sheetLink = t.link != null && t.link !== day.link ? day.link - t.link : 0;
    const out = [];
    pairs.forEach(o => {
      const twin = !/card/.test(o.why) && reports.filter(x => x !== o.r && Math.abs(x.cents - o.r.cents) <= 1).length > 0;
      if (twin) o.why += ' — another payment has the same amount: confirm with the card number';
    });
    pairs.forEach(({ c, r, why, gap }) => out.push({ tone: 'pair', cents: c.cents, title: `Same payment, not linked — ${c.name || 'customer'}${c.contract ? ` · CN ${c.contract}` : ''}`,
      facts: `Caryaati AED ${num(c.cents)}${c.last4 ? ` · ****${c.last4}` : ' · no card number'} ↔ ${r.side === 'bank' ? `bank POS AED ${num(r.cents)} · card …${r.last4 || '----'} · auth ${escapeHtml(r.auth || '—')}` : `payment link ${escapeHtml(r.ref || '')} AED ${num(r.cents)} · ****${r.last4 || '----'}`} (${why})`,
      fix: gap ? `Correct the amount in Caryaati / Received to AED ${num(r.cents)} (what the ${r.side === 'bank' ? 'card machine' : 'link'} charged), then enter the card number …${r.last4 || ''}.`
        : !c.last4 ? `Nothing is missing: enter card ****${r.last4 || ''}${r.auth ? ` / auth ${escapeHtml(r.auth)}` : ''} on this receipt in Caryaati, or mark both as matched in Received → Import → Collections.`
        : `Nothing is missing: the card number differs (Caryaati ****${c.last4}, ${r.side === 'bank' ? 'bank' : 'link'} …${r.last4}). Fix the card number in Caryaati, or mark both as matched.` }));
    facts.filter(f => f.side === 'small').forEach(f => out.push({ tone: 'small', cents: f.diff, title: `Amount differs by ${num(Math.abs(f.diff))} — ${escapeHtml(f.name)}${f.contract ? ` · CN ${f.contract}` : ''}`,
      facts: `Caryaati AED ${f.caryaati != null ? num(f.caryaati) : '—'} vs ${f.source} AED ${f.report != null ? num(f.report) : '—'}${f.last4 ? ` · ****${f.last4}` : ''}`,
      fix: `Change the receipt to AED ${f.report != null ? num(f.report) : 'the charged amount'} in Caryaati and Received (the ${f.source} amount is what the customer paid), usually the VAT / rounding decimals.` }));
    reports.filter(r => !used.has(r)).forEach(r => {
      const hits = near(r.cents);
      out.push({ tone: 'bank', cents: r.cents, title: `${r.side === 'bank' ? 'Card machine' : 'Payment link'} payment with no Caryaati card receipt — AED ${num(r.cents)}`,
        facts: r.side === 'bank' ? `card ${escapeHtml(r.card || '…' + (r.last4 || '----'))} · auth ${escapeHtml(r.auth || '—')}` : `${escapeHtml(r.ref || '')} · ****${r.last4 || '----'}${r.contract ? ` · contract ${r.contract}` : ''}`,
        fix: hits.length ? `Received has the same amount: ${hits.join('; ')} — check its payment type (it should be ${r.side === 'bank' ? 'Card' : 'Link'}) and its date.`
          : `Find the customer who paid AED ${num(r.cents)} by ${r.side === 'bank' ? `card …${r.last4 || ''} (auth ${escapeHtml(r.auth || '—')})` : 'payment link'}: the receipt is missing in Caryaati / Received, entered as another type, or on another day. Add it as ${r.side === 'bank' ? 'Card' : 'Link'}.` });
    });
    caryaati.filter(c => !used.has(c)).forEach(c => {
      const hits = near(c.cents).filter(h => !/Card|Link/i.test(h.split(' · ')[1] || ''));
      const changed = (sheetCard && Math.abs(sheetCard + c.cents) <= 100) || (sheetLink && Math.abs(sheetLink + c.cents) <= 100);
      out.push({ tone: 'caryaati', cents: c.cents, title: `Caryaati card receipt not in the ${c.viaLink ? 'link' : 'bank'} report — ${escapeHtml(c.name || 'customer')}${c.contract ? ` · CN ${c.contract}` : ''}`,
        facts: `AED ${num(c.cents)} · ****${c.last4 || '----'}`,
        fix: changed ? `Received was already lowered by this amount after the reconciliation, so it was probably not a card payment. Change the payment method of this receipt in Caryaati too, then import the day again.`
          : `No card payment of AED ${num(c.cents)} reached the bank. Check how it was really paid (cash, bank transfer, another day or another terminal) and correct the payment type in Caryaati and Received${hits.length ? ` — Received has the same amount as ${hits.join('; ')}` : ''}.` });
    });
    facts.filter(f => f.side === 'unknown').forEach(f => out.push({ tone: 'small', cents: f.cents, title: escapeHtml(f.item.title || 'Payment method unknown'), facts: escapeHtml(f.item.detail || ''), fix: 'Set the payment method of this receipt in Caryaati, then import the day again.' }));
    facts.filter(f => f.side === 'other').forEach(f => out.push({ tone: 'small', cents: f.cents, title: escapeHtml(f.item.title || 'Difference'), facts: escapeHtml(f.item.detail || ''), fix: '' }));
    return { out, pairs: pairs.length };
  }
  function exceptionsHtml(list, row) {
    if (!list.length) return '<div class="st-sec">Unmatched payments</div><p class="st-note">None recorded in the reconciliation — the difference comes from Received being changed later, or from rounding.</p>';
    const { out, pairs } = adviseExceptions(list, row);
    const label = { pair: 'Same payment', small: 'Amount', bank: 'Report only', caryaati: 'Caryaati only' };
    const head = pairs ? `<p class="st-note st-pairs">${pairs} Caryaati receipt${pairs === 1 ? '' : 's'} match${pairs === 1 ? 'es' : ''} a payment of the same amount in the bank / link report — that money is not missing, the two sides are only not linked.</p>` : '';
    return `<div class="st-sec">Unmatched payments · what to fix (${out.length})</div>${head}${out.map(x => `<div class="st-fix ${x.tone}"><div class="st-fix-h"><i>${label[x.tone] || ''}</i><b>${x.title}</b><em>${num(x.cents)}</em></div><span>${x.facts}</span>${x.fix ? `<p>→ ${x.fix}</p>` : ''}</div>`).join('')}`;
  }
  // Grand Total of any other column: the days with the largest amounts
  function tipColumnTotal(key) {
    const s = lastSummary; if (!s) return '';
    const col = SM_COLS.find(item => item.k === key) || { label: key };
    const rows = smShownRows();
    if (key === 'open' || key === 'balance') {
      const row = key === 'open' ? rows[0] : rows[rows.length - 1];
      return `<h5>${col.label} · ${num(s.totals[key])}</h5><p class="st-sub">${key === 'open' ? 'Cash in hand at the start of the first day shown' : 'Cash that should be in hand at the end of the last day shown'}</p>${row ? `<div class="st-row click" data-open-day="${row.date}"><span>${SM_DAYS[parseIso(row.date).getDay()]} ${dmy(row.date)}</span><b>${num(row[key])}</b></div>` : ''}`;
    }
    if (key === 'date') return `<h5>${rows.length} day${rows.length === 1 ? '' : 's'} shown</h5><p class="st-sub">${dmy(period.from)} – ${dmy(period.to)}</p>`;
    const days = rows.filter(row => row[key] != null && Math.round(row[key]) !== 0).sort((a, b) => Math.abs(b[key]) - Math.abs(a[key]));
    let h = `<h5>${col.label} · whole period ${num(s.totals[key] || 0)}</h5><p class="st-sub">${col.tip ? escapeHtml(col.tip) : 'Made of these days'} · ${days.length} day${days.length === 1 ? '' : 's'}, largest first</p>`;
    h += days.slice(0, 60).map(row => `<div class="st-row click" data-open-day="${row.date}"><span>${SM_DAYS[parseIso(row.date).getDay()]} ${dmy(row.date)}</span><b>${num(row[key])}</b></div>`).join('') || '<p>Nothing — every day is 0.00.</p>';
    if (days.length > 60) h += `<p class="st-note">…and ${days.length - 60} more.</p>`;
    return h + '<p class="st-foot">Click a day to see its details.</p>';
  }
  // Collections of a day: the Received entries behind a Cash / Card / Link / Bank / Others / Total / W/D & Sold cell
  function tipEntries(row, key) {
    const allFields = app.receivedColumns().map(([, field]) => field), rev = revenueFields(), nr = nonRevenueFields();
    const channelKey = { cash: 'cash', card: 'card', link: 'link', bank: 'bank', other: 'other' }[key] || null;
    const col = SM_COLS.find(item => item.k === key);
    const list = app.canViewReceived() ? app.receivedRows().filter(item => item.entry_date === row.date).map(item => ({ item, channel: channelOf(item.transaction_type), rev: rowCents(item, rev), nr: rowCents(item, nr), all: rowCents(item, allFields) })) : [];
    const shown = list.filter(x => (key === 'nonrev' ? x.nr : x.rev) !== 0 && (!channelKey || x.channel === channelKey)).sort((a, b) => (key === 'nonrev' ? b.nr - a.nr : b.rev - a.rev));
    let h = `<h5>${col.label} ${num(row[key])} · ${SM_DAYS[parseIso(row.date).getDay()]} ${dmy(row.date)}</h5><p class="st-sub">${col.tip ? escapeHtml(col.tip) : `Received entries of type ${col.label}`}</p>`;
    if (key === 'total') h += CHANNELS.map(c => (row[c.key] ? tipRow(c.label, num(row[c.key])) : '')).join('') + tipRow('= Total collection', num(row.total), 'strong') + (row.nonrev ? tipRow('Withdraw &amp; sold cars (not included)', num(row.nonrev)) : '');
    h += `<div class="st-sec">${shown.length} entr${shown.length === 1 ? 'y' : 'ies'}</div>`;
    h += shown.slice(0, 40).map(x => `<div class="st-exi plain"><b>${escapeHtml(x.item.name || '—')}</b><span>${escapeHtml(x.item.transaction_type || 'Cash')}${x.item.merchant ? ` · ${escapeHtml(x.item.merchant)}` : ''}${key !== 'nonrev' && x.nr ? ` · + ${num(x.nr)} withdraw / sold (not counted here)` : ''}${key === 'nonrev' ? ` · ${NON_REVENUE.filter(([, f]) => toCents(x.item[f])).map(([l, f]) => `${l} ${num(toCents(x.item[f]))}`).join(' · ')}` : ''}</span><em>${num(key === 'nonrev' ? x.nr : x.rev)}</em></div>`).join('') || '<p class="st-note">No entries.</p>';
    if (shown.length > 40) h += `<p class="st-note">…and ${shown.length - 40} more — see Received below.</p>`;
    if ((key === 'card' || key === 'link') && row._t) h += `<p class="st-note">Compared with the ${key === 'card' ? 'bank POS' : 'payment-link'} report in the Diff. column.</p>`;
    return h;
  }
  // Cash book cells (On Hand, Expense, Banked, Balance)
  function tipBook(row, key) {
    const book = row._book || {};
    const col = SM_COLS.find(item => item.k === key);
    const mark = k => (k === key ? 'strong hl' : '');
    let h = `<h5>${col.label} ${num(row[key])} · ${SM_DAYS[parseIso(row.date).getDay()]} ${dmy(row.date)}</h5><p class="st-sub">${col.tip ? escapeHtml(col.tip) : ''}</p>`;
    if (key === 'open') h += `${tipRow('Available Cash (in the vault)', num(row.avail))}${tipRow('+ Staff Balance (cash held by staff)', num(row.staffBal))}${tipRow('= On Hand (start of day)', num(row.open), 'strong hl')}<div class="st-sec">Cash in the vault during the day</div>`;
    h += `${tipRow('Available Cash (start of day)', num(row.avail), key === 'open' ? '' : mark('open'))}${tipRow('+ Cash received (incl. withdraw / sold cars)', num(book.in || 0))}${tipRow('− Cash expenses', num(row.expense), mark('expense'))}${tipRow('− Banked / staff', num(row.banked), mark('banked'))}${tipRow('= Balance', num(row.balance), mark('balance') || 'strong')}`;
    if (row.counted != null) h += `${tipRow('Counted in Cash Vault', num(row.counted))}${tipRow('Difference', sgn(row.diff), Math.round(row.diff) ? 'bad' : 'ok')}`;
    if (key === 'expense') h += '<p class="st-note">Only expenses paid in cash come out of the cash in hand — see Expenses below.</p>';
    if (key === 'banked') h += '<p class="st-note">Staff Balance movements of the day: cash banked or given to staff, minus cash returned — see Staff balance below.</p>';
    return h;
  }
  function tipDue(row) {
    return `<h5>Link due ${num(row.due)} · ${dmy(row.date)}</h5><p class="st-sub">Payment-link payments of this day whose weekly payout is not marked as received yet</p>${tipRow('Week starting', dmy(mondayOf(row.date)))}${tipRow('Paid out on', dmy(payoutDate(mondayOf(row.date))))}<p class="st-note">When the money arrives in the bank, mark the payout in Reports → Payment-link payouts.</p>`;
  }
  /** What the Day panel shows on top for the clicked cell */
  function cellWhy(row, key) {
    if (!row || !key || key === 'date') return '';
    if (['rdiff', 'eFab', 'eLink', 'eTotal', 'rFab', 'rFabRef', 'rLink', 'rLinkRef', 'rTotal'].includes(key)) return row._t ? tipRdiff(row) : (row.missing ? '<h5>No report for this day</h5><p class="st-sub">Card / link collections, but no saved reconciliation.</p><p class="st-note">Import the day’s Caryaati, payment-link and bank POS reports in Received → Import.</p>' : '');
    if (key === 'charges' || key === 'pct') return row._t ? tipCharges(row) : '';
    if (key === 'rOther') return row._t && row.rOther != null ? tipOther(row) : '';
    if (key === 'diff') return row.counted != null ? tipCash(row) : tipBook(row, 'balance');
    if (['open', 'expense', 'banked', 'balance'].includes(key)) return tipBook(row, key);
    if (key === 'due') return tipDue(row);
    return tipEntries(row, key);
  }

  // ---- Summary: Excel-like cell selection -----------------------------------------------
  const smFilters = new Map();
  let smFilterApi = null, smPeriodKey = '';
  const Sel = { a: null, h: null, dragging: false, moved: false, downAt: 0, shift: false, downCell: null };
  const smTable = () => pane.querySelector('.sm-table');
  function smGridRows() {
    const t = smTable(); if (!t) return [];
    return [...t.tBodies[0].rows].filter(tr => !tr.hidden && tr.dataset.day).concat(t.tFoot ? [...t.tFoot.rows] : []);
  }
  function smShownRows() {
    if (!lastSummary) return [];
    const t = smTable();
    if (!t || !smFilters.size) return lastSummary.rows;
    const shown = new Set([...t.tBodies[0].rows].filter(tr => !tr.hidden && tr.dataset.day).map(tr => tr.dataset.day));
    return lastSummary.rows.filter(row => shown.has(row.date));
  }
  function smPos(td) { const rows = smGridRows(); const r = rows.indexOf(td.parentElement); return r < 0 ? null : { r, c: td.cellIndex }; }
  function smCellAt(pos) { const tr = smGridRows()[pos.r]; return tr ? tr.cells[pos.c] : null; }
  function smRect() { if (!Sel.a || !Sel.h) return null; return { r1: Math.min(Sel.a.r, Sel.h.r), r2: Math.max(Sel.a.r, Sel.h.r), c1: Math.min(Sel.a.c, Sel.h.c), c2: Math.max(Sel.a.c, Sel.h.c) }; }
  const cellText = td => (td ? td.textContent.replace(/\s+/g, ' ').trim() : '');
  function smPaint() {
    const t = smTable(); if (!t) return;
    t.querySelectorAll('td.sm-sel, td.sm-cur').forEach(td => td.classList.remove('sm-sel', 'sm-cur', 'st', 'sb', 'sl', 'sr'));
    t.querySelectorAll('th.sm-colon').forEach(th => th.classList.remove('sm-colon'));
    const r = smRect();
    if (!r) { smFx(); return; }
    const rows = smGridRows();
    for (let i = r.r1; i <= r.r2; i += 1) for (let c = r.c1; c <= r.c2; c += 1) {
      const td = rows[i]?.cells[c]; if (!td) continue;
      td.classList.add('sm-sel');
      if (i === r.r1) td.classList.add('st'); if (i === r.r2) td.classList.add('sb'); if (c === r.c1) td.classList.add('sl'); if (c === r.c2) td.classList.add('sr');
    }
    const head = t.tHead.rows[t.tHead.rows.length - 1];
    for (let c = r.c1; c <= r.c2; c += 1) head.cells[c]?.classList.add('sm-colon');
    smCellAt(Sel.h)?.classList.add('sm-cur');
    smFx();
  }
  function smClear() { Sel.a = Sel.h = null; smPaint(); }
  // formula bar: the selected cell, or sum / average / count of a block
  // footer chip under the table, like Received / Expenses: "Sum 1,234.00 · 6 values" of the selected cells (the date
  // column and the % column are not added). Hidden for a single cell or nothing selected.
  function smFootSum() {
    const node = document.getElementById('summarySelectionSum'); if (!node) return;
    const r = smRect();
    const hide = () => { node.textContent = ''; node.classList.add('hidden'); };
    if (!r || (r.r1 === r.r2 && r.c1 === r.c2)) return hide();
    const rows = smGridRows();
    let cents = 0, count = 0;
    for (let i = r.r1; i <= r.r2; i += 1) for (let c = Math.max(r.c1, 1); c <= r.c2; c += 1) {
      if (SM_COLS[c]?.k === 'pct') continue;
      const text = cellText(rows[i]?.cells[c]); if (text === '') continue;
      const v = Number(text.replace(/[,%]/g, '').replace(/−/g, '-'));
      if (Number.isFinite(v)) { cents += Math.round(v * 100); count += 1; }
    }
    if (!count) return hide();
    node.textContent = `Sum ${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} · ${count} value${count === 1 ? '' : 's'}`;
    node.classList.remove('hidden');
  }
  function smFx() {
    smFootSum();
    const bar = document.getElementById('formulaBar'), ref = document.getElementById('formulaRef'), input = document.getElementById('formulaInput');
    if (!bar || !ref || !input || mode !== 'summary') return;
    const r = smRect();
    if (!r) { ref.textContent = '—'; input.value = ''; input.title = ''; bar.classList.add('is-empty'); return; }
    bar.classList.remove('is-empty', 'is-editable'); input.readOnly = true;
    const rows = smGridRows();
    const dateOf = tr => (tr.dataset.day ? smDate(tr.dataset.day) : 'Grand Total');
    const n = (r.r2 - r.r1 + 1) * (r.c2 - r.c1 + 1);
    if (n === 1) {
      const td = smCellAt(Sel.h);
      ref.textContent = `${SM_COLS[Sel.h.c]?.label || ''} · ${dateOf(rows[Sel.h.r])}`;
      input.value = cellText(td); input.title = input.value;
      return;
    }
    let sum = 0, count = 0;
    for (let i = r.r1; i <= r.r2; i += 1) for (let c = r.c1; c <= r.c2; c += 1) {
      const v = Number(cellText(rows[i]?.cells[c]).replace(/[,%]/g, '').replace(/−/g, '-'));
      if (cellText(rows[i]?.cells[c]) !== '' && Number.isFinite(v) && c > 0) { sum += v; count += 1; }
    }
    ref.textContent = `${n} cells · ${r.r2 - r.r1 + 1} row${r.r2 === r.r1 ? '' : 's'}`;
    input.value = count ? `Sum ${sum.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}  ·  Average ${(sum / count).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}  ·  Count ${count}  ·  Ctrl+C to copy` : `${n} cells · Ctrl+C to copy`;
    input.title = input.value;
  }
  async function smCopy() {
    const r = smRect(); if (!r) return;
    const rows = smGridRows();
    const lines = [];
    // a whole-column selection also copies the header (like Excel when you include it)
    for (let i = r.r1; i <= r.r2; i += 1) {
      const cells = [];
      for (let c = r.c1; c <= r.c2; c += 1) cells.push(cellText(rows[i]?.cells[c]).replace(/−/g, '-'));
      lines.push(cells.join('\t'));
    }
    const text = lines.join('\r\n');
    try { await navigator.clipboard.writeText(text); }
    catch (e) {
      const area = document.createElement('textarea'); area.value = text; area.style.cssText = 'position:fixed;left:-9999px;top:0';
      document.body.appendChild(area); area.select(); try { document.execCommand('copy'); } catch (x) { /* ignore */ } area.remove();
    }
    const n = (r.r2 - r.r1 + 1) * (r.c2 - r.c1 + 1);
    app.showToast(`${n} cell${n === 1 ? '' : 's'} copied — paste into Excel with Ctrl+V.`);
    const t = smTable(); t?.classList.add('sm-copied'); setTimeout(() => t?.classList.remove('sm-copied'), 650);
  }
  function smOpen(td) {
    const tr = td?.parentElement; if (!tr) return;
    const key = SM_COLS[td.cellIndex]?.k;
    if (tr.dataset.day) Day.open(tr.dataset.day, `col:${key}`);
    else Day.openTotal(key);
  }
  pane.addEventListener('mousedown', event => {
    if (event.button !== 0) return;
    const td = event.target.closest?.('.sm-table tbody td, .sm-table tfoot td');
    if (!td || !td.parentElement.closest('.sm-table')) return;
    if (td.colSpan > 1) return;
    const pos = smPos(td); if (!pos) return;
    event.preventDefault();                      // no browser text selection — the block selection below owns the drag
    if (event.shiftKey && Sel.a) { Sel.h = pos; Sel.shift = true; }
    else { Sel.a = Sel.h = pos; Sel.shift = false; }
    Sel.dragging = true; Sel.moved = false; Sel.downAt = Date.now(); Sel.downCell = td;
    smPaint();
  });
  document.addEventListener('mousemove', event => {
    if (!Sel.dragging) return;
    if ((event.buttons & 1) === 0) { Sel.dragging = false; return; }
    const node = document.elementFromPoint(event.clientX, event.clientY);
    const td = node?.closest?.('.sm-table tbody td, .sm-table tfoot td');
    if (!td) return;
    const pos = smPos(td);
    if (pos && (pos.r !== Sel.h.r || pos.c !== Sel.h.c)) { Sel.h = pos; Sel.moved = true; smPaint(); }
  });
  document.addEventListener('mouseup', event => {
    if (!Sel.dragging) return;
    Sel.dragging = false;
    // a short, still click opens the details; a drag (or press and hold) only selects
    const td = event.target.closest?.('.sm-table tbody td, .sm-table tfoot td');
    if (!Sel.moved && !Sel.shift && td === Sel.downCell && Date.now() - Sel.downAt < 450) smOpen(td);
  });
  document.addEventListener('mousedown', event => {
    if (!Sel.a || mode !== 'summary') return;
    if (event.target.closest?.('.sm-table tbody, .sm-table tfoot, #dayPanel, #formulaBar, .cf-menu')) return;
    smClear();
  }, true);
  document.addEventListener('keydown', event => {
    if (mode !== 'summary' || pane.classList.contains('hidden') || !Sel.a) return;
    if (dayDialog?.open || document.querySelector('.cf-menu')) return;
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) return;
    const key = event.key;
    if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === 'c') { event.preventDefault(); smCopy(); return; }
    if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === 'a') {
      event.preventDefault(); const rows = smGridRows(); Sel.a = { r: 0, c: 0 }; Sel.h = { r: rows.length - 1, c: SM_COLS.length - 1 }; smPaint(); return;
    }
    if (key === 'Escape') { smClear(); return; }
    if (key === 'Enter') { event.preventDefault(); smOpen(smCellAt(Sel.h)); return; }
    const move = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], Tab: [0, event.shiftKey ? -1 : 1] }[key];
    if (!move) return;
    event.preventDefault();
    const rows = smGridRows();
    const next = { r: Math.max(0, Math.min(rows.length - 1, Sel.h.r + move[0])), c: Math.max(0, Math.min(SM_COLS.length - 1, Sel.h.c + move[1])) };
    if (event.shiftKey && key !== 'Tab') Sel.h = next; else Sel.a = Sel.h = next;
    smPaint();
    smCellAt(Sel.h)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });

  function summaryControls(s) {
    return `
      <div class="sm-bar">
        <div class="rp-month">
          <button type="button" class="rp-step" data-rp="prev" aria-label="Previous period">‹</button>
          <div class="rp-period-label"><strong>${escapeHtml(period.label)}</strong><small>${dmy(period.from)} – ${dmy(period.to)}${s ? ` · ${s.rows.length} day${s.rows.length === 1 ? '' : 's'} shown` : ''}</small></div>
          <button type="button" class="rp-step" data-rp="next" aria-label="Next period">›</button>
        </div>
        <div class="rp-presets">
          ${[['this-week', 'This week'], ['this-month', 'This month'], ['last-month', 'Last month'], ['last-30', 'Last 30 days']].map(([key, label]) => `<button type="button" data-preset="${key}" class="${period.preset === key ? 'on' : ''}">${label}</button>`).join('')}
        </div>
        <div class="rp-custom">
          <label><span>Month</span><input type="month" data-rp="month" value="${period.from.slice(0, 7)}"></label>
          <label><span>From</span><input type="date" data-rp="from" value="${period.from}"></label>
          <label><span>To</span><input type="date" data-rp="to" value="${period.to}"></label>
          <button type="button" class="sp-btn sp-btn-small" data-rp="apply">Apply</button>
        </div>
        <div class="sm-actions">
          <button class="button button-outline" type="button" data-rp="print" title="Print">${ico('print')}</button>
          ${canExport() ? `<button class="button button-outline" type="button" data-sm="excel">${ico('xls')}Excel</button>
          <button class="button button-primary" type="button" data-sm="pdf">${ico('pdf')}PDF</button>` : ''}
        </div>
      </div>`;
  }

  function renderSummary() {
    pane.classList.add('rp-summary-mode');
    if (loading || !data) {
      pane.innerHTML = PCRAed.mark(`${summaryControls(null)}${(window.PCR && PCR.Skel) ? `<div class="card" style="padding:14px;margin-top:10px">${PCR.Skel.table(8)}</div>` : ''}`);
      return;
    }
    if (!app.canViewReceived()) {
      pane.innerHTML = PCRAed.mark(`${summaryControls(null)}<div class="rp-empty">The summary needs access to Received.</div>`);
      return;
    }
    const s = summaryRows();
    const periodKey = `${period.from}|${period.to}`;
    if (smPeriodKey !== periodKey) { smFilters.clear(); smPeriodKey = periodKey; }
    lastSummary = s; snapCache.clear(); Sel.a = Sel.h = null;
    const head = `
      <tr class="sm-groups">${SM_GROUPS.map(([label, span], index) => `<th colspan="${span}" class="${index > 1 ? 'g' : ''}">${label}</th>`).join('')}</tr>
      <tr>${SM_COLS.map(col => `<th class="${col.grp ? 'g' : ''}" ${col.tip ? `title="${escapeHtml(col.tip)}"` : ''}>${col.label}</th>`).join('')}</tr>`;
    const today = app.today();
    const body = s.rows.length
      ? s.rows.map(row => `<tr data-day="${row.date}" class="${row.sunday ? 'sun' : ''} ${row.date === today ? 'today' : ''}">${SM_COLS.map(col => `<td class="${smClass(row, col)}">${smCell(row, col)}</td>`).join('')}</tr>`).join('')
      : `<tr><td colspan="${SM_COLS.length}" class="rp-empty">No days in this period yet.</td></tr>`;
    const foot = smFootHtml(s.totals);
    pane.innerHTML = PCRAed.mark(`${summaryControls(s)}
      <div class="sm-wrap">
        <table class="sm-table">
          <colgroup>${SM_COLS.map(col => `<col class="c-${col.k}">`).join('')}</colgroup>
          <thead>${head}</thead>
          <tbody>${body}</tbody>
          <tfoot>${foot}</tfoot>
        </table>
      </div>
      <div class="sm-foot"><span id="summarySelectionSum" class="selection-sum hidden" aria-live="polite"></span></div>
      <p class="sm-note"><b>Click</b> a cell for where the figure comes from · <b>drag</b> (or Shift+click) to select cells, <b>Ctrl+C</b> to copy · <b>▾</b> in a heading filters like Excel. <span class="sm-filtnote" id="smFiltNote"></span> Received in bank: FAB and Link are what really arrives (after charges, refunds and other deductions), Total = FAB + Link; a day with only refunds shows 0.00 and the refund comes off the Total. Charges = (Card + Link) − (FAB + Link received, refunds and other deductions added back); % = charges ÷ (Card + Link); Diff. = reports − (Card + Link). Green rows are Sundays.${s.rows.some(row => row.missing) ? ' “no report”: import that day’s three reports in Received → Import.' : ''}</p>`);
    smFilterApi = attachTableFilters(pane.querySelector('.sm-table'), smFilters, {
      text: td => td.textContent.replace(/\s+/g, ' ').trim(),
      sortKey: (value, col) => (col === 0 && value !== BLANK ? (s.rows.find(row => smCell(row, SM_COLS[0]).replace(/<[^>]+>/g, '') === value)?.date || value) : null),
      onChange: (visible, total, shown) => {
        const t = smTable(); if (!t) return;
        const rows = smShownRows();
        t.tFoot.innerHTML = PCRAed.mark(smFootHtml(smFilters.size ? smTotals(rows) : s.totals));
        const note = document.getElementById('smFiltNote');
        if (note) note.innerHTML = PCRAed.mark(smFilters.size ? `Filtered: ${shown} of ${total} days · Grand Total of the days shown · <button type="button" class="sm-clearf" data-sm="clearf">Clear filters</button>` : '');
        Sel.a = Sel.h = null; smPaint();
        fitSummary();
      }
    });
    fitSummary();
  }
  function smFootHtml(totals) {
    return `<tr>${SM_COLS.map(col => `<td class="${smClass(totals, col)}">${smCell(totals, col, true)}</td>`).join('')}</tr>`;
  }

  // Rows share the free height so the whole month fits without scrolling (min 17 px a row).
  function fitSummary() {
    const wrap = pane.querySelector('.sm-wrap');
    const tableEl = wrap?.querySelector('.sm-table');
    if (!wrap || !tableEl || pane.classList.contains('hidden')) return;
    const width = wrap.clientWidth;
    const bodyRows = tableEl.tBodies[0].rows.length + 1;
    // first guess the row height with the width-based font, then shrink the font on short screens
    wrap.classList.toggle('narrow', width < 1400);
    let font = Math.max(width < 1400 ? 8.5 : 9, Math.min(12.5, width / 158));
    wrap.style.setProperty('--sm-font', `${font.toFixed(2)}px`);
    let free = wrap.clientHeight - tableEl.tHead.offsetHeight - 1;
    let row = Math.max(14, Math.min(34, free / bodyRows));
    if (row < font * 1.6) {
      font = Math.max(9, row / 1.6);
      wrap.style.setProperty('--sm-font', `${font.toFixed(2)}px`);
      free = wrap.clientHeight - tableEl.tHead.offsetHeight - 1;
      row = Math.max(14, Math.min(34, free / bodyRows));
    }
    wrap.style.setProperty('--sm-row', `${(Math.floor(row * 100) / 100).toFixed(2)}px`);
  }
  window.addEventListener('resize', () => { if (mode === 'summary') fitSummary(); });

  async function downloadSummaryExcel() {
    if (!data) return;
    try {
      const XLSX = await import(new URL('./vendor/sheetjs/xlsx.js', import.meta.url).href);
      const all = summaryRows();
      const rowsShown = smFilters.size ? smShownRows() : all.rows;
      const s = { rows: rowsShown, totals: smFilters.size ? smTotals(rowsShown) : all.totals };
      const a = (row, col) => {
        const v = row[col.k];
        if (col.k === 'date') return row === s.totals ? 'Grand Total' : smDate(row.date);
        if (col.k === 'pct') return v == null ? null : Math.round(v * 10000) / 100;
        return v == null ? null : Math.round(v) / 100;
      };
      const groups = [];
      SM_GROUPS.forEach(([label, span]) => { groups.push(label); for (let i = 1; i < span; i += 1) groups.push(''); });
      const aoa = [[app.getCompany().name], ['Summary', period.label, `${dmy(period.from)} – ${dmy(period.to)}`], [], groups,
        SM_COLS.map(col => (col.k === 'pct' ? '%' : col.label)), ...s.rows.map(row => SM_COLS.map(col => a(row, col))), SM_COLS.map(col => a(s.totals, col))];
      const sheet = XLSX.utils.aoa_to_sheet(aoa);
      sheet['!cols'] = SM_COLS.map(col => ({ wch: col.k === 'date' ? 11 : col.k === 'pct' ? 7 : 11 }));
      const book = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(book, sheet, 'Summary');
      XLSX.writeFile(book, `Summary_${period.from}_to_${period.to}.xlsx`);
    } catch (error) {
      app.showToast(`The Excel file could not be created: ${error?.message || error}`, true);
    }
  }

  async function downloadSummaryPdf() {
    if (!data) return;
    try {
      const { jsPDF } = await loadPdfLibrary();
      const P = window.PCR;
      if (P?.Brand) await P.Brand.loadLogo();
      const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'landscape' });
      const company = app.getCompany();
      const prevMeta = P?.Exporter?.meta;
      if (P?.Exporter) P.Exporter.meta = () => ({ company: company.name || 'Premium Car Rentals', user: app.userName ? app.userName() : '', brand: 'Collection Center' });
      const y = P?.Exporter ? P.Exporter.pdfHeader(doc, 'Daily Summary', `${period.label} (${dmy(period.from)} - ${dmy(period.to)})`) : 50;
      const all = summaryRows();
      const rowsShown = smFilters.size ? smShownRows() : all.rows;
      const s = { rows: rowsShown, totals: smFilters.size ? smTotals(rowsShown) : all.totals };
      const plainCell = html => String(html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').replace(/−/g, '-').replace('—', '').trim();
      const line = (row, total) => SM_COLS.map(col => (col.k === 'date' ? (total ? 'Grand Total' : smDate(row.date)) : plainCell(smCell(row, col, total))));
      const groupRow = SM_GROUPS.map(([label, span]) => ({ content: label, colSpan: span, styles: { halign: 'center' } }));
      const sundays = new Set(s.rows.map((row, index) => (row.sunday ? index : -1)).filter(index => index >= 0));
      doc.autoTable({
        startY: y - 6,
        head: [groupRow, SM_COLS.map(col => col.label)],
        body: s.rows.map(row => line(row, false)),
        foot: [line(s.totals, true)],
        margin: { left: 18, right: 18, bottom: 34 },
        theme: 'grid',
        styles: { fontSize: 6.4, cellPadding: { top: 2.2, bottom: 2.2, left: 2, right: 2 }, halign: 'right', lineColor: [205, 212, 222], lineWidth: 0.4, textColor: [25, 32, 45] },
        headStyles: { fillColor: [236, 241, 247], textColor: [40, 50, 70], fontStyle: 'bold', halign: 'center', fontSize: 6.6 },
        footStyles: { fillColor: [236, 241, 247], textColor: [20, 28, 40], fontStyle: 'bold' },
        columnStyles: { 0: { halign: 'left', cellWidth: 40 } },
        didParseCell: hook => {
          const col = SM_COLS[hook.column.index];
          if (hook.section === 'body') {
            if (sundays.has(hook.row.index)) hook.cell.styles.fillColor = [214, 236, 205];
            const raw = s.rows[hook.row.index]?.[col.k];
            if ((col.k === 'diff' || col.k === 'rdiff') && typeof raw === 'number' && Math.round(raw) !== 0) { hook.cell.styles.textColor = [200, 30, 30]; hook.cell.styles.fontStyle = 'bold'; }
            if (col.k === 'due' && raw) hook.cell.styles.textColor = [20, 140, 70];
            if (col.cls === 'b') hook.cell.styles.fontStyle = 'bold';
          }
        }
      });
      if (P?.Exporter) { P.Exporter.pdfFooter(doc); P.Exporter.meta = prevMeta; }
      doc.save(`Summary_${period.from}_to_${period.to}.pdf`);
    } catch (error) {
      app.showToast(`The PDF could not be created: ${error?.message || error}`, true);
    }
  }

  function paintModes() {
    document.querySelectorAll('[data-rp-mode]').forEach(link => link.classList.toggle('on', link.dataset.rpMode === mode));
    const sub = document.getElementById('pageSub');
    if (sub && !pane.classList.contains('hidden')) sub.textContent = mode === 'summary' ? 'Day by day, like the summary sheet: cash, collections, bank settlements and charges' : 'Collections, refunds, link payouts, cash book and expenses';
    document.body.classList.toggle('summary-active', mode === 'summary' && !pane.classList.contains('hidden'));
  }
  function setMode(next, { reload = true } = {}) {
    mode = next === 'summary' ? 'summary' : 'reports';
    pane.classList.toggle('rp-summary-mode', mode === 'summary');
    try { history.replaceState(null, '', `#${mode}`); } catch (e) { /* ignore */ }
    paintModes();
    if (!reload) return;
    if (!data && !loading) load(); else render();
  }
  document.addEventListener('click', event => {
    const link = event.target.closest('[data-rp-mode]');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.button === 1) return;
    event.preventDefault();
    setMode(link.dataset.rpMode);
    pane.scrollTop = 0;
  });

  // ---- Events -----------------------------------------------------------------------
  pane.addEventListener('click', event => {
    if (event.target.closest('.sm-table')) return;   // Summary: click / drag handled by the cell selection
    const dayRow = event.target.closest('tr[data-day]');
    if (dayRow && !event.target.closest('button, a, input, label')) { Day.open(dayRow.dataset.day, dayRow.dataset.focus); return; }
    const monthRow = event.target.closest('tr[data-month]');
    if (monthRow && !event.target.closest('button, a, input, label')) { period = presetPeriod('month', monthRow.dataset.month); load(); return; }
    const jump = event.target.closest('[data-jump]');
    if (jump) { event.preventDefault(); document.getElementById(jump.dataset.jump)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    const weekGo = event.target.closest('[data-week-go]');
    if (weekGo) { setLinkWeek(weekGo.dataset.weekGo); return; }
    const weekButton = event.target.closest('[data-week]');
    if (weekButton) {
      const base = linkWeek || mondayOf(app.today());
      linkWeek = weekButton.dataset.week === 'current' ? null : addDays(base, weekButton.dataset.week === 'prev' ? -7 : 7);
      const needs = linkWeek && !collectionRows.some(item => item.report_date >= linkWeek && item.report_date <= addDays(linkWeek, 6));
      if (needs && linkWeek < addDays(mondayOf(app.today()), -63)) load(); else render();
      return;
    }
    const mark = event.target.closest('[data-payout-mark]');
    if (mark) {
      const expected = Number(mark.dataset.payoutNet) / 100;
      const answer = window.prompt('Amount received in the bank for this week (AED):', expected.toFixed(2));
      if (answer === null) return;
      const amount = String(answer).trim() === '' ? Math.round(expected * 100) : Math.round(Number(String(answer).replace(/,/g, '')) * 100);
      if (!Number.isFinite(amount)) { app.showToast('Enter an amount, e.g. 9583.57', true); return; }
      app.saveLinkPayout(mark.dataset.payoutMark, { amount, at: new Date().toISOString() }).then(() => render()).catch(error => app.showToast(error?.message || 'Could not save.', true));
      return;
    }
    const undo = event.target.closest('[data-payout-undo]');
    if (undo) { app.saveLinkPayout(undo.dataset.payoutUndo, null).then(() => render()).catch(error => app.showToast(error?.message || 'Could not save.', true)); return; }
    const preset = event.target.closest('[data-preset]');
    if (preset) { period = presetPeriod(preset.dataset.preset); load(); return; }
    const notify = event.target.closest('[data-notify]');
    if (notify) {
      const record = data?.refunds.find(item => item.id === notify.dataset.notify);
      if (record) app.messenger.open(record, { onUpdated: () => render() });
      return;
    }
    const smAction = event.target.closest('[data-sm]')?.dataset.sm;
    if (smAction === 'clearf') { smFilterApi?.clear(); return; }
    if (smAction === 'excel') { downloadSummaryExcel(); return; }
    if (smAction === 'pdf') { downloadSummaryPdf(); return; }
    const action = event.target.closest('[data-rp]')?.dataset.rp;
    if (action === 'pdf') downloadPdf();
    else if (action === 'excel') downloadExcel();
    else if (action === 'print') {
      if (mode === 'summary') {
        const style = document.createElement('style');
        style.textContent = '@page { size: A4 landscape; margin: 8mm; }';
        document.head.appendChild(style);
        window.print();
        setTimeout(() => style.remove(), 500);
      } else window.print();
    }
    else if (action === 'prev' || action === 'next') {
      const step = action === 'prev' ? -1 : 1;
      if (['this-month', 'last-month', 'month'].includes(period.preset) || (period.from.endsWith('-01') && addDays(period.to, 1).endsWith('-01') && daysIn(period.from, period.to) <= 31)) {
        const date = parseIso(period.from);
        date.setMonth(date.getMonth() + step);
        period = presetPeriod('month', isoOf(date).slice(0, 7));
      } else if (period.preset === 'year') {
        const year = Number(period.from.slice(0, 4)) + step;
        period = { from: `${year}-01-01`, to: `${year}-12-31`, label: `Year ${year}`, preset: 'year' };
      } else {
        const length = daysIn(period.from, period.to);
        period = customPeriod(addDays(period.from, step * length), addDays(period.to, step * length));
      }
      load();
    } else if (action === 'apply') {
      const from = pane.querySelector('[data-rp="from"]').value;
      const to = pane.querySelector('[data-rp="to"]').value;
      if (from && to) { period = customPeriod(from, to); load(); }
    }
  });
  pane.addEventListener('change', event => {
    if (event.target.matches('[data-cb="only"]')) { cbOnlyDiff = event.target.checked; render(); document.getElementById('rp-sec-cash')?.scrollIntoView({ block: 'start' }); return; }
    if (event.target.matches('[data-week-pick]')) { setLinkWeek(event.target.value); return; }
    if (event.target.matches('[data-rp="month"]') && event.target.value) { period = presetPeriod('month', event.target.value); load(); }
  });

  return {
    show() { try { history.replaceState(null, '', `#${mode}`); } catch (e) { /* ignore */ } paintModes(); load(); },
    hide() { document.body.classList.remove('summary-active'); },
    setMode(next) { setMode(next, { reload: false }); },
    openDay(date, focus) { if (data) Day.open(date, focus); },
    invalidate() { stale = true; },
    refreshIfVisible() { if (!pane.classList.contains('hidden')) load(); else stale = true; }
  };
}
