import { backend, hasSession, signOut as backendSignOut, LOGIN_URL, callApi } from './backend.js?v=126';
import { createDepositRefunds } from './deposit-refunds.js?v=126';
import { createVirtualSheet } from './virtual-sheet.js?v=25';
import { setupReceiptImport } from './receipt-import.js?v=127';
import { createRefundMessenger } from './refunds.js?v=42';
import { createReports } from './reports.js?v=127';
import { openFilterMenu, filterButton, closeFilterMenu, FILTER_SVG, FILTER_ON_SVG, BLANK } from './column-filter.js?v=30';
import { createAccountPanel } from './account-panel.js?v=21';
import { createPrsIntegration } from './prs-integration.js?v=1';
import { createRestore, readCashSheet } from './restore.js?v=cc-4';
import { createCashRepair } from './cash-repair.js?v=126';
import { lookOf, staffAvatar, iconPicker, guessIcon, STAFF_TONES } from './staff-icons.js?v=146';
import { createVaultCard } from './vault-card.js?v=146';
import { createTrnCheck, trnIndex, bestTrn, trnConflict, supplierKey, trnKey } from './trn-check.js?v=126';
import { cancelSpreadsheetDrag, clearAllSpreadsheetSelections, createSpreadsheetGrid, onActiveCellChange, refocusActiveGrid } from './spreadsheet-grid.js?v=146';

// Database access goes through the token-checked API of this project
// (migrations/SQL_006.sql). Sign-in is shared with the Deposit Waiver
// Control Center: the person signs in once on the home page.
const supabase = backend;

const AMOUNT_COLUMNS = [
  ['Salik', 'salik'], ['Renewal', 'renewal'], ['New Reg', 'new_reg'],
  ['RTA Passing', 'rta_passing'], ['Fines', 'fines'], ['Fuel', 'fuel'],
  ['Taxi', 'taxi'], ['Metro', 'metro'], ['Parking', 'parking'], ['Wash', 'wash'],
  ['Rental / FINE RF', 'rental_fine_rf'], ['FD REFUND', 'fd_refund'],
  ['Lunch', 'lunch'], ['Marketing', 'marketing'], ['Salary', 'salary'],
  ['Servicing', 'servicing'], ['Drawing', 'drawing'], ['Director', 'director'],
  ['Heyaza', 'heyaza'], ['Office Supplies', 'office_supplies'],
  ['Misc Exp.', 'misc_exp'], ['OTHER', 'other_exp'], ['Al Insaf', 'al_insaf'],
  ['Charity', 'charity'], ['VAT', 'vat']
];

const RECEIVING_AMOUNT_COLUMNS = [
  ['Rent', 'rent'], ['Salik', 'salik'], ['Fines', 'fines'], ['VAT', 'vat'],
  ['CDW', 'cdw'], ['ADD DRI', 'add_dri'], ['Low Fuel', 'low_fuel'],
  ['Fine Deposit', 'fine_deposit'], ['Waiver', 'waiver'], ['Withdraw', 'withdraw'],
  ['Sold Cars', 'sold_cars'], ['P.UP / DEL', 'pickup_delivery'],
  ['INS EXC.', 'ins_exc'], ['FREEZE', 'freeze_amount'], ['TYRE', 'tyre'],
  ['DAMAGE', 'damage'], ['EX KM', 'ex_km'], ['OTHERS', 'others']
];

const CASH_DENOMINATIONS = [
  { label: '1000', field: 'qty_1000', cents: 100000 },
  { label: '500', field: 'qty_500', cents: 50000 },
  { label: '200', field: 'qty_200', cents: 20000 },
  { label: '100', field: 'qty_100', cents: 10000 },
  { label: '50', field: 'qty_50', cents: 5000 },
  { label: '20', field: 'qty_20', cents: 2000 },
  { label: '10', field: 'qty_10', cents: 1000 },
  { label: '5', field: 'qty_5', cents: 500 },
  { label: '1', field: 'qty_1', cents: 100 },
  { label: '0.5', field: 'qty_050', cents: 50 },
  { label: '0.25', field: 'qty_025', cents: 25 }
];

const CASH_COUNT_COLUMNS = [
  { label: 'Date', field: 'count_date', kind: 'date', width: 138 },
  ...CASH_DENOMINATIONS.map(item => ({ label: item.label, field: item.field, kind: 'quantity', width: 76 })),
  { label: 'Total cash', field: 'total_cash', kind: 'total', width: 132 }
];
const CASH_QUANTITY_FIELDS = CASH_DENOMINATIONS.map(item => item.field);

const COLUMNS = [
  // Widths are relative weights: the Expenses table turns them into percentages
  // so all 32 columns always fit the window without horizontal scrolling.
  { label: 'Date', field: 'entry_date', kind: 'date', width: 84 },
  { label: 'Supplier', field: 'supplier', kind: 'text', width: 96 },
  { label: 'TRN#', field: 'trn_number', kind: 'text', width: 58 },
  { label: 'Name', field: 'spent_by', kind: 'text', width: 74 },
  { label: 'Inv#', field: 'invoice_number', kind: 'text', width: 58 },
  ...AMOUNT_COLUMNS.map(([label, field]) => ({ label, field, kind: 'amount', width: 40 })),
  { label: 'Total', field: 'total', kind: 'total', width: 52 },
  { label: 'TYPE', field: 'transaction_type', kind: 'select', width: 50 }
];
const COLUMN_WEIGHT_TOTAL = COLUMNS.reduce((sum, column) => sum + column.width, 0);

const RECEIVING_COLUMNS = [
  { label: 'Date', field: 'entry_date', kind: 'date', width: 116 },
  { label: 'Name', field: 'name', kind: 'text', width: 126 },
  ...RECEIVING_AMOUNT_COLUMNS.map(([label, field]) => ({ label, field, kind: 'amount', width: 64 })),
  { label: 'TOTAL', field: 'total', kind: 'total', width: 78 },
  { label: 'TYPE', field: 'transaction_type', kind: 'select', width: 72 },
  { label: 'Merchant', field: 'merchant', kind: 'text', width: 126 }
];

const EDITABLE_FIELDS = COLUMNS.filter(column => column.kind !== 'total').map(column => column.field);
const TEXT_FIELDS = ['supplier', 'trn_number', 'spent_by', 'invoice_number'];
const AMOUNT_FIELDS = AMOUNT_COLUMNS.map(([, field]) => field);
const RECEIVING_AMOUNT_FIELDS = RECEIVING_AMOUNT_COLUMNS.map(([, field]) => field);

const el = id => document.getElementById(id);
const authScreen = el('authScreen');
const appScreen = el('appScreen');
const loginForm = el('loginForm');
const loginButton = el('loginButton');
const loginMessage = el('loginMessage');
const tableBody = el('expenseTableBody');
const headerRow = el('expenseHeaderRow');
const table = el('expensesTable');
const saveButton = { disabled: false }; // per-sheet Save buttons were replaced by autosave + the top Save button
const addButton = el('addRowButton');
const deleteButton = el('deleteRowButton');
const sheetStatus = el('sheetStatus');
const toast = el('toast');
const receivedTableBody = el('receivedTableBody');
const receivedHeaderRow = el('receivedHeaderRow');
const receivedSaveButton = { disabled: false };
const receivedAddButton = el('addReceivedRowButton');
const receivedDeleteButton = el('deleteReceivedRowButton');
const receivedSheetStatus = el('receivedSheetStatus');
const cashTableBody = el('cashCountTableBody');
const cashHeaderRow = el('cashCountHeaderRow');
const cashSaveButton = { disabled: false };
const cashAddButton = el('addCashCountButton');
const cashDeleteButton = el('deleteCashCountButton');
const cashVaultStatus = el('cashVaultStatus');

let currentUser = null;
let canWrite = false; // true when the user can edit at least one section
// Access per section: 'none' | 'view' | 'edit' (from the access key; owner = edit everywhere).
const SECTION_KEYS = ['cash_vault', 'expenses', 'received'];
let permissions = { cash_vault: 'none', expenses: 'none', received: 'none', export: false, import: false };
const canEdit = section => permissions[section] === 'edit';
const canView = section => permissions[section] === 'view' || permissions[section] === 'edit';
// Detailed permissions (PRS Users & access, SQL_010). Users without them keep their old access.
let permUser = null;
const perm = (area, action = 'view') => (window.PCR && PCR.Perms ? PCR.Perms.can(permUser, area, action) : true);
const AREA_OF = { expenses: 'cc.expenses', received: 'cc.received', cash_vault: 'cc.cash_vault' };
const canAdd = section => perm(AREA_OF[section], 'add');
const canChange = section => perm(AREA_OF[section], 'edit');
const canDelete = section => perm(AREA_OF[section], 'delete');
const isAdminUser = () => currentUser?.role === 'owner';
const canSettings = () => isAdminUser() || perm('cc.settings', 'edit');
const SECTION_BY_SHEET = { expenses: 'expenses', received: 'received', cash: 'cash_vault', expense_records: 'expenses', received_records: 'received' };
const sectionOf = key => SECTION_BY_SHEET[key] || key;

// Normalises the access returned by the server. Older Edge Function versions only
// send role + can_write, so those map to the same access the key always had.
function normalisePermissions(info) {
  if (info?.role === 'owner') return { cash_vault: 'edit', expenses: 'edit', received: 'edit', export: true, import: true };
  const fallback = info?.can_write ? 'edit' : 'view';
  const source = info?.permissions && typeof info.permissions === 'object' ? info.permissions : {};
  const level = value => (value === 'none' || value === 'view' || value === 'edit') ? value : fallback;
  return {
    cash_vault: level(source.cash_vault),
    expenses: level(source.expenses),
    received: level(source.received),
    export: typeof source.export === 'boolean' ? source.export : true,
    import: typeof source.import === 'boolean' ? source.import : Boolean(info?.can_write)
  };
}

// ---- Payment types (TYPE column) -------------------------------------------------
// Managed by the owner in Settings → Payment types (migration 014). Until that
// migration has run, the app keeps working with the original Cash and Bank.
const DEFAULT_PAYMENT_TYPES = [
  { name: 'Cash', counts_as_cash: true, use_in_expenses: true, use_in_received: true, is_system: true, sort_order: 1 },
  { name: 'Bank', counts_as_cash: false, use_in_expenses: true, use_in_received: true, is_system: true, sort_order: 2 }
];
let paymentTypes = DEFAULT_PAYMENT_TYPES.map(type => ({ ...type }));
let paymentTypesManaged = false; // true once the payment_types table is available
let cashTypeNames = new Set(['Cash']);
const typeOptionsCache = new Map();

function typesForLedger(ledger) {
  const flag = ledger === 'received' ? 'use_in_received' : 'use_in_expenses';
  return paymentTypes.filter(type => type[flag]);
}

function setPaymentTypes(list, managed) {
  const previousCash = [...cashTypeNames].sort().join('|');
  paymentTypes = (list?.length ? list : DEFAULT_PAYMENT_TYPES).map(type => ({ ...type }))
    .sort((a, b) => (a.sort_order ?? 100) - (b.sort_order ?? 100) || a.name.localeCompare(b.name));
  paymentTypesManaged = managed;
  cashTypeNames = new Set(paymentTypes.filter(type => type.counts_as_cash).map(type => type.name));
  cashTypeNames.add('Cash');
  typeOptionsCache.clear();
  return previousCash !== [...cashTypeNames].sort().join('|');
}

async function loadPaymentTypes() {
  const { data, error } = await supabase.from('payment_types').select('*').order('sort_order').order('name');
  if (error) return { managed: false, cashChanged: setPaymentTypes(DEFAULT_PAYMENT_TYPES, false) };
  return { managed: true, cashChanged: setPaymentTypes(data, true) };
}

// After the owner changes payment types: redraw the visible rows (new TYPE lists) and,
// if the "counts as cash" set changed, recalculate Available Cash from the database.
async function reloadPaymentTypes() {
  const { cashChanged } = await loadPaymentTypes();
  expenseSheet.refresh();
  receivedSheet.refresh();
  if (cashChanged) {
    invalidateCashSummaries();
    renderCashPosition();
    if (canView('cash_vault')) refreshCashSummary();
  }
}

async function updatePaymentType(name, changes) {
  const { data, error } = await supabase.from('payment_types').update(changes).eq('name', name).select('name');
  if (error) throw error;
  if (!data?.length) throw new Error('Only the owner can change payment types.');
  await reloadPaymentTypes();
}

async function addPaymentType(name) {
  const order = paymentTypes.reduce((max, type) => Math.max(max, type.sort_order ?? 0), 0) + 1;
  const { error } = await supabase.from('payment_types')
    .insert({ name, counts_as_cash: false, use_in_expenses: true, use_in_received: true, sort_order: order });
  if (error) throw error.code === '23505' ? new Error(`“${name}” already exists.`) : error;
  await reloadPaymentTypes();
}

async function deletePaymentType(name) {
  const { data, error } = await supabase.from('payment_types').delete().eq('name', name).select('name');
  if (error) throw error;
  if (!data?.length) throw new Error('This payment type could not be deleted.');
  await reloadPaymentTypes();
}

// <option> list for a TYPE cell: the types enabled for that ledger, plus the row's
// current type if it has since been unticked (so existing rows never change silently).
function typeOptionsHtml(ledger, value) {
  const current = value || 'Cash';
  const key = `${ledger}|${current}`;
  let html = typeOptionsCache.get(key);
  if (html) return html;
  const names = typesForLedger(ledger).map(type => type.name);
  if (!names.includes(current)) names.push(current);
  html = names.map(name => `<option value="${escapeHtml(name)}"${name === current ? ' selected' : ''}>${escapeHtml(name)}</option>`).join('');
  typeOptionsCache.set(key, html);
  return html;
}

// Pasted / imported type text -> the exact type name (case-insensitive), if allowed.
function canonicalType(ledger, text) {
  const wanted = String(text ?? '').trim().toLowerCase();
  if (!wanted) return null;
  const match = paymentTypes.find(type => type.name.toLowerCase() === wanted);
  if (!match) return null;
  return typesForLedger(ledger).some(type => type.name === match.name) ? match.name : null;
}
let rows = [];
let selectedClientId = null;
let expensesLoaded = false;
let expensesLoading = false;
let receivedRows = [];
let prsIntegration = null;
let selectedReceivedClientId = null;
let receivedLoaded = false;
let receivedLoading = false;
let cashCounts = [];
let selectedCashClientId = null;
let cashVaultLoaded = false;
let cashVaultLoading = false;
let cashSummaryRequestId = 0;
let cashAvailableBalance = null;
let cashAvailableCents = null;
let cashPositionFrame = 0;
let summaryRefreshTimer = null;
let draggingClientId = null;
let cashPeople = [];
let cashPeopleViewDate = '';
let cashPeopleLoading = false;
let cashPeopleLoadPromise = null;
let editingCashPersonId = null;
const spreadsheetGrids = new Map();
let toastTimer;

// ---- Date filter (Expenses & Received) ---------------------------------------------
// The "All" button above each sheet shows only the entries of a period: Today, Yesterday,
// This week (Monday–Sunday), This month, Last month or a custom date / date range.
// Only what is shown changes; the full list (rows / receivedRows) stays the source of truth.
// expView / recView hold the visible rows (null = all dates). Default is always "All".
let expView = null;
let recView = null;
const dateFilters = { expenses: { mode: 'all' }, received: { mode: 'all' } };
const DF_PRESETS = [['all', 'All dates'], ['today', 'Today'], ['yesterday', 'Yesterday'], ['week', 'This week'], ['month', 'This month'], ['last-month', 'Last month']];
const DF_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DF_HOSTS = { expenses: 'expensesDateFilter', received: 'receivedDateFilter' };

function dfPresetRange(mode) {
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  const shift = days => { const date = new Date(today); date.setDate(date.getDate() + days); return localDateString(date); };
  const y = today.getFullYear();
  const m = today.getMonth();
  if (mode === 'today') return { from: shift(0), to: shift(0) };
  if (mode === 'yesterday') return { from: shift(-1), to: shift(-1) };
  if (mode === 'week') { const back = (today.getDay() + 6) % 7; return { from: shift(-back), to: shift(6 - back) }; }
  if (mode === 'month') return { from: localDateString(new Date(y, m, 1, 12)), to: localDateString(new Date(y, m + 1, 0, 12)) };
  if (mode === 'last-month') return { from: localDateString(new Date(y, m - 1, 1, 12)), to: localDateString(new Date(y, m, 0, 12)) };
  return null;
}

function dateFilterRange(kind) {
  const filter = dateFilters[kind];
  if (filter.mode === 'custom' && filter.from) {
    const to = filter.to || filter.from;
    return filter.from <= to ? { from: filter.from, to } : { from: to, to: filter.from };
  }
  return dfPresetRange(filter.mode);
}

function shortDmy(iso) { return formatDmy(iso).slice(0, 5); }

function rangeText(range) {
  if (!range) return '';
  return range.from === range.to ? formatDmy(range.from) : `${shortDmy(range.from)} – ${formatDmy(range.to)}`;
}

// Button text (short) or the long form used in messages ("today (01/12/2026)").
function dateFilterLabel(kind, long = false) {
  const filter = dateFilters[kind];
  const range = dateFilterRange(kind);
  if (!range) return long ? 'all dates' : 'All';
  if (filter.mode === 'month' || filter.mode === 'last-month') {
    const month = `${DF_MONTHS[Number(range.from.slice(5, 7)) - 1]} ${range.from.slice(0, 4)}`;
    return long ? month : (filter.mode === 'month' ? 'This month' : 'Last month');
  }
  if (filter.mode === 'custom') return rangeText(range);
  const name = DF_PRESETS.find(([key]) => key === filter.mode)?.[1] || '';
  return long ? `${name.toLowerCase()} (${rangeText(range)})` : name;
}

function buildDateView(kind) {
  const range = dateFilterRange(kind);
  const filters = colFilters[kind];
  if (!range && !filters.size) return null;
  const list = kind === 'expenses' ? rows : receivedRows;
  const blank = kind === 'expenses' ? isBlankExpenseRow : isBlankReceivedRow;
  const last = list.length - 1;
  return list.filter((row, index) => {
    if (index === last && blank(row)) return true;   // the empty row to type a new entry stays visible
    const date = String(row.entry_date || '').slice(0, 10);
    if (range && !(date >= range.from && date <= range.to)) return false;
    return passesColumnFilters(kind, row);
  });
}

// ---- Excel-style column filters (v30) -----------------------------------------------------
// Click a column heading (or its ▾ button) → tick the values to show. Like Excel's AutoFilter:
// only what is shown changes, the data and its order stay the same. Works with the date button.
const colFilters = { expenses: new Map(), received: new Map() };
const sheetColumns = kind => (kind === 'expenses' ? COLUMNS : RECEIVING_COLUMNS);
function sheetCellValue(kind, row, colIndex) {
  const column = sheetColumns(kind)[colIndex];
  if (!column) return BLANK;
  const value = row[column.field];
  let text;
  switch (column.kind) {
    case 'date': text = formatDmy(String(value || '').slice(0, 10)); break;
    case 'total': text = formatBlankIfZero(calculateTotal(row, kind === 'expenses' ? AMOUNT_FIELDS : RECEIVING_AMOUNT_FIELDS)); break;
    case 'select': text = String(value || 'Cash'); break;
    case 'amount': text = value === '' || value == null || Number(value) === 0 ? '' : String(Number(value)); break;
    default: text = value == null ? '' : String(value).trim();
  }
  return text === '' ? BLANK : text;
}
function passesColumnFilters(kind, row, except = -1) {
  for (const [col, set] of colFilters[kind]) if (col !== except && !set.has(sheetCellValue(kind, row, col))) return false;
  return true;
}
function openSheetFilter(kind, colIndex, anchor) {
  const column = sheetColumns(kind)[colIndex];
  const list = kind === 'expenses' ? rows : receivedRows;
  const blank = kind === 'expenses' ? isBlankExpenseRow : isBlankReceivedRow;
  const range = dateFilterRange(kind);
  const counts = new Map();
  for (const row of list) {
    if (blank(row)) continue;
    const date = String(row.entry_date || '').slice(0, 10);
    if (range && !(date >= range.from && date <= range.to)) continue;
    if (!passesColumnFilters(kind, row, colIndex)) continue;
    const value = sheetCellValue(kind, row, colIndex);
    const entry = counts.get(value) || { value, count: 0, sort: column.kind === 'date' ? date : null };
    entry.count += 1;
    counts.set(value, entry);
  }
  openFilterMenu({
    anchor,
    title: column.label,
    values: [...counts.values()],
    selected: colFilters[kind].get(colIndex) || null,
    onApply: set => setColumnFilter(kind, colIndex, set)
  });
}
function setColumnFilter(kind, colIndex, set) {
  if (set) colFilters[kind].set(colIndex, set); else colFilters[kind].delete(colIndex);
  if (kind === 'expenses') { selectedClientId = null; renderTable(); scrollSheetToBottom(table); }
  else { selectedReceivedClientId = null; renderReceivedTable(); scrollSheetToBottom(el('receivedTable')); }
}
function clearColumnFilters(kind) { colFilters[kind].clear(); setColumnFilter(kind, -1, null); }
// ▾ buttons in the headings + the "Clear filters" chip next to the date button
function paintColumnFilters(kind) {
  const head = kind === 'expenses' ? headerRow : receivedHeaderRow;
  [...head.cells].forEach((th, index) => {
    let button = th.querySelector('[data-cf]');
    if (!button) { th.insertAdjacentHTML('beforeend', PCRAed.mark(filterButton(false, sheetColumns(kind)[index]?.label))); button = th.querySelector('[data-cf]'); th.classList.add('cf-th'); }
    const on = colFilters[kind].has(index);
    button.classList.toggle('on', on);
    button.innerHTML = PCRAed.mark(on ? FILTER_ON_SVG : FILTER_SVG);
    th.classList.toggle('cf-active', on);
    th.title = on ? `${sheetColumns(kind)[index]?.label}: filtered — click to change` : `Filter by ${sheetColumns(kind)[index]?.label}`;
  });
  const host = el(DF_HOSTS[kind]);
  if (!host) return;
  let chip = host.parentElement.querySelector(`[data-colf-clear="${kind}"]`);
  if (!chip) {
    host.insertAdjacentHTML('beforebegin', PCRAed.mark(`<button type="button" class="df-colf" data-colf-clear="${kind}" data-keeps-selection hidden title="Show every row again"></button>`));
    chip = host.parentElement.querySelector(`[data-colf-clear="${kind}"]`);
    chip.addEventListener('click', () => clearColumnFilters(kind));
  }
  const n = colFilters[kind].size;
  chip.hidden = !n;
  chip.innerHTML = PCRAed.mark(`${FILTER_ON_SVG}${n} column filter${n === 1 ? '' : 's'} · Clear`);
}
function bindColumnFilters(kind) {
  const head = kind === 'expenses' ? headerRow : receivedHeaderRow;
  if (head.dataset.cfBound) return;
  head.dataset.cfBound = '1';
  head.addEventListener('click', event => {
    const th = event.target.closest('th');
    if (!th || !head.contains(th)) return;
    event.preventDefault();
    event.stopPropagation();
    openSheetFilter(kind, th.cellIndex, th);
  });
}

function filteredCountText(kind) {
  const list = kind === 'expenses' ? rows : receivedRows;
  const view = kind === 'expenses' ? expView : recView;
  const blank = kind === 'expenses' ? isBlankExpenseRow : isBlankReceivedRow;
  if (!view) return recordCountText(list, blank);
  let shown = 0;
  let total = 0;
  for (const row of view) if (!blank(row)) shown += 1;
  for (const row of list) if (!blank(row)) total += 1;
  return `${shown} of ${total} records`;
}

// Date for a new / empty row: the working date when it is inside the chosen period,
// otherwise a date inside the period (so a row typed while filtered stays visible).
function filterEntryDate(kind) {
  const working = workDate();
  const range = dateFilterRange(kind);
  if (!range || (working >= range.from && working <= range.to)) return working;
  const today = localDateString();
  if (today >= range.from && today <= range.to) return today;
  return range.to < today ? range.to : range.from;
}

// Rows added by a paste past the end of a filtered sheet also go into the full list.
function viewRow(kind, row) {
  const view = kind === 'expenses' ? expView : recView;
  if (view) {
    row.entry_date = filterEntryDate(kind);
    (kind === 'expenses' ? rows : receivedRows).push(row);
  }
  return row;
}

function setDateFilter(kind, filter) {
  dateFilters[kind] = filter;
  const list = kind === 'expenses' ? rows : receivedRows;
  const blank = kind === 'expenses' ? isBlankExpenseRow : isBlankReceivedRow;
  const last = list[list.length - 1];
  if (last && !last.id && blank(last)) last.entry_date = filterEntryDate(kind);
  closeDateFilterMenus();
  if (kind === 'expenses') { selectedClientId = null; renderTable(); scrollSheetToBottom(table); }
  else { selectedReceivedClientId = null; renderReceivedTable(); scrollSheetToBottom(el('receivedTable')); }
}

const DF_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>';
const DF_CHEVRON = '<svg class="df-chev" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
const DF_CHECK = '<svg class="df-tick" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';

function closeDateFilterMenus(except = null) {
  document.querySelectorAll('.df.open').forEach(node => {
    if (node === except) return;
    node.classList.remove('open');
    node.querySelector('.df-btn')?.setAttribute('aria-expanded', 'false');
  });
}

function dateFilterHint(mode) {
  if (mode === 'all') return 'every entry';
  const range = dfPresetRange(mode);
  if (mode === 'month' || mode === 'last-month') return `${DF_MONTHS[Number(range.from.slice(5, 7)) - 1].slice(0, 3)} ${range.from.slice(0, 4)}`;
  return range.from === range.to ? formatDmy(range.from) : `${shortDmy(range.from)} – ${shortDmy(range.to)}`;
}

function paintDateFilter(kind) {
  const host = el(DF_HOSTS[kind]);
  if (!host) return;
  if (!host.dataset.ready) mountDateFilter(kind, host);
  const filter = dateFilters[kind];
  const range = dateFilterRange(kind);
  host.classList.toggle('active', Boolean(range));
  setText(host.querySelector('.df-label'), dateFilterLabel(kind));
  const view = kind === 'expenses' ? expView : recView;
  const blank = kind === 'expenses' ? isBlankExpenseRow : isBlankReceivedRow;
  const count = host.querySelector('.df-count');
  if (view) { count.hidden = false; setText(count, String(view.filter(row => !blank(row)).length)); } else count.hidden = true;
  host.querySelector('.df-x').hidden = !range;
  host.querySelectorAll('.df-opt').forEach(button => {
    const on = button.dataset.mode === filter.mode;
    button.classList.toggle('on', on);
    button.setAttribute('aria-checked', String(on));
    const hint = button.querySelector('.df-hint');
    if (hint) setText(hint, dateFilterHint(button.dataset.mode));
  });
  host.querySelector('.df-custom').classList.toggle('on', filter.mode === 'custom');
}

function mountDateFilter(kind, host) {
  host.dataset.ready = '1';
  host.setAttribute('data-keeps-selection', '');
  host.innerHTML = PCRAed.mark(`
    <button type="button" class="df-btn" aria-haspopup="true" aria-expanded="false" title="Show only the entries of a date or period">
      ${DF_ICON}<span class="df-label">All</span><span class="df-count" hidden></span>${DF_CHEVRON}
    </button>
    <button type="button" class="df-x" hidden title="Show all dates" aria-label="Show all dates"><svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
    <div class="df-menu" role="menu">
      <div class="df-head">Show entries dated</div>
      ${DF_PRESETS.map(([mode, label], index) => `${index === 1 ? '<div class="df-sep"></div>' : ''}<button type="button" class="df-opt" role="menuitemradio" data-mode="${mode}">${DF_CHECK}<span>${label}</span><em class="df-hint"></em></button>`).join('')}
      <div class="df-sep"></div>
      <div class="df-custom">
        <div class="df-head">Custom date or range</div>
        <div class="df-dates">
          <label><span>From</span><input type="date" class="df-from"></label>
          <label><span>To</span><input type="date" class="df-to"></label>
        </div>
        <div class="df-row"><small>Leave “To” empty for one day</small><button type="button" class="df-apply">Apply</button></div>
      </div>
    </div>`);
  const button = host.querySelector('.df-btn');
  const from = host.querySelector('.df-from');
  const to = host.querySelector('.df-to');
  button.addEventListener('click', () => {
    const open = !host.classList.contains('open');
    closeDateFilterMenus(host);
    host.classList.toggle('open', open);
    button.setAttribute('aria-expanded', String(open));
    if (open) {
      const range = dateFilterRange(kind);
      from.value = range?.from || workDate();
      to.value = range && range.to !== range.from ? range.to : '';
      paintDateFilter(kind);
      (host.querySelector('.df-opt.on') || host.querySelector('.df-opt'))?.focus();
    }
  });
  host.querySelector('.df-x').addEventListener('click', () => setDateFilter(kind, { mode: 'all' }));
  host.querySelectorAll('.df-opt').forEach(option => option.addEventListener('click', () => setDateFilter(kind, { mode: option.dataset.mode })));
  const apply = () => {
    if (!from.value && !to.value) return;
    setDateFilter(kind, { mode: 'custom', from: from.value || to.value, to: to.value || from.value });
  };
  host.querySelector('.df-apply').addEventListener('click', apply);
  [from, to].forEach(input => input.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); apply(); } }));
  host.addEventListener('keydown', event => {
    if (event.key === 'Escape') { closeDateFilterMenus(); button.focus(); event.stopPropagation(); }
    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && event.target.closest('.df-menu, .df-btn')) {
      const items = [...host.querySelectorAll('.df-opt, .df-from, .df-to, .df-apply')];
      if (!host.classList.contains('open')) return;
      event.preventDefault();
      const index = items.indexOf(document.activeElement);
      items[(index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
    }
  });
}

document.addEventListener('pointerdown', event => {
  if (!event.target.closest?.('.df')) closeDateFilterMenus();
}, true);
document.addEventListener('click', event => {
  const clear = event.target.closest?.('[data-df-clear]');
  if (clear) setDateFilter(clear.dataset.dfClear, { mode: 'all' });
  const colClear = event.target.closest?.('[data-colf-clear-inline]');
  if (colClear) clearColumnFilters(colClear.dataset.colfClearInline);
});

function localDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// Edit window: REMOVED (v19, migration SQL_009). Entries of any date can be added, changed
// and deleted. editCutoffDate() is still used only as a hint by the RTA receipt import
// (offer to enter old receipts on the working date).
const EDIT_WINDOW_DAYS = 3;
let lastLockToastAt = 0;

function editCutoffDate() {
  const date = new Date();
  date.setDate(date.getDate() - (EDIT_WINDOW_DAYS - 1));
  return localDateString(date);
}

function formatDmy(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? ''));
  return match ? `${match[3]}/${match[2]}/${match[1]}` : String(value ?? '');
}

function isDateEditable() {
  return true;
}

// Entered within the edit window (rows saved in this session have no created_at yet).
function isRecentlyEntered(row) {
  if (!row?.created_at) return true;
  const created = new Date(row.created_at);
  return Number.isNaN(created.getTime()) || localDateString(created) >= editCutoffDate();
}

// A saved row is read-only for users without "Edit" on that section (new rows: "Add").
function isRowLocked(row, dateField) {
  if (!row || !row.id || !permUser) return false;
  const section = dateField === 'count_date' ? 'cash_vault' : ('supplier' in row || 'spent_by' in row) ? 'expenses' : 'received';
  return !canChange(section);
}

function withEditWindow(text) {
  return text;
}

function warnLockedEdit(action = 'edit') {
  const now = Date.now();
  if (now - lastLockToastAt < 1200) return;
  lastLockToastAt = now;
  showToast(`Your access does not allow ${action === 'delete' ? 'deleting' : 'changing'} saved entries here. Ask an administrator (Users & access).`, true);
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function showToast(message, isError = false) {
  PCRAed.put(toast, message);
  toast.classList.toggle('error', isError);
  toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 3200);
}

function setSheetStatus(message, state = 'normal') {
  setText(sheetStatus, message);
  sheetStatus.classList.toggle('dirty', state === 'dirty');
  sheetStatus.classList.toggle('error', state === 'error');
}

function calculateTotal(row, amountFields = AMOUNT_FIELDS) {
  return amountFields.reduce((sum, field) => {
    const value = Number(row[field]);
    return sum + (Number.isFinite(value) ? value : 0);
  }, 0);
}

function formatAmount(value) {
  return calculateAmount(value).toFixed(2);
}

// Expenses / Received: zero is shown as an empty cell.
function formatBlankIfZero(value) {
  const numeric = calculateAmount(value);
  return Math.abs(numeric) < 0.005 ? '' : numeric.toFixed(2);
}

function calculateAmount(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : 0;
}

function formatCashMoney(value) {
  const numeric = Number(value);
  return new Intl.NumberFormat('en-AE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(Number.isFinite(numeric) ? numeric : 0);
}

function formatSignedCashAdjustment(value) {
  const numeric = Number(value);
  const safe = Number.isFinite(numeric) ? numeric : 0;
  if (safe > 0.0001) return `+${formatCashMoney(safe)}`;
  if (safe < -0.0001) return `−${formatCashMoney(Math.abs(safe))}`;
  return formatCashMoney(0);
}

function calculateCashCountCents(row) {
  return CASH_DENOMINATIONS.reduce((sum, denomination) => {
    const raw = row[denomination.field];
    const quantity = raw === '' || raw == null ? 0 : Number(raw);
    return sum + (Number.isFinite(quantity) ? Math.round(quantity * denomination.cents) : 0);
  }, 0);
}

function makeEmptyCashCountRow(countDate = localDateString()) {
  const row = {
    clientId: crypto.randomUUID(),
    id: null,
    count_date: countDate,
    _dirty: true,
    _isNew: true
  };
  CASH_QUANTITY_FIELDS.forEach(field => { row[field] = ''; });
  return row;
}

function formatDateLabel(value) {
  if (!value) return '';
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
}

// The date box in the top bar is the working date for the whole app.
function workDate() {
  return el('cashAsOfDate').value || localDateString();
}

// v131: the working date is never in the future, and the page opens on the last day that has a cash count
// (today only when today is added). Everything that follows the date is brought along in one place.
let lastCashDay = '';          // told by the database at the start; every user gets it, also without access to the Cash Vault
let goodWorkDate = '';         // the date before a wrong entry
let workDateChosen = false;    // somebody chose a date (or added a day) since the page was opened
const nextDay = iso => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
function lastCountDay() {
  const today = localDateString();
  if (!cashVaultLoaded) return lastCashDay && lastCashDay <= today ? lastCashDay : '';
  return cashCounts.reduce((max, row) => (row.count_date && row.count_date <= today && row.count_date > max ? row.count_date : max), '');
}
const defaultWorkDate = () => lastCountDay() || localDateString();
function setWorkDate(day, { auto = false } = {}) {
  if (!auto) workDateChosen = true;
  const box = el('cashAsOfDate');
  box.max = localDateString();
  box.value = day; goodWorkDate = day;
  box.closest('.topbar-date').classList.remove('is-wrong');
  onCashAsOfDateChange();
}
function futureDateNote(day) {
  const box = el('cashAsOfDate').closest('.topbar-date');
  box.classList.remove('is-wrong'); void box.offsetWidth; box.classList.add('is-wrong');
  setTimeout(() => box.classList.remove('is-wrong'), 2600);
  showToast(`${formatDateLabel(day)} is in the future. Future dates cannot be used: choose today or a past day.`, true);
}

// ---------------------------------------------------------------------------
// Blank rows and automatic background saving
// ---------------------------------------------------------------------------
// Every change is kept in this browser's local storage at once (so nothing is lost if
// the page closes) and written to the database in the background a moment after you
// stop typing. There is no Save button: the indicator in the top bar shows the state.
const AUTOSAVE_DELAY_MS = 450;
const LOCAL_PERSIST_DELAY_MS = 200;
const RETRY_DELAYS_MS = [2000, 5000, 15000, 30000, 60000];
const UNSYNCED_TEXT = 'Saving…';
let persistTimer = null;
let autosaveTimer = null;
let retryTimer = null;
let retryAttempt = 0;
let syncPromise = null;
let syncAgain = false;
let lastSyncError = '';
let lastErrorToast = '';
let indicatorFrame = 0;
let restoredCount = 0;
const saveState = { expenses: false, received: false, cash: false };
let bulkTypeInFlight = 0; // "Change type" bulk requests on their way to the database

function setText(node, text) {
  if (!node || node.textContent === text) return;
  delete node.dataset?.money; node.textContent = text;
}

// money on a tile: the same as setText, with the Dirham symbol (PCRAed in assets/aed.js)
function setMoney(node, amount) {
  if (!node || node.dataset.money === amount) return;
  node.dataset.money = amount; PCRAed.put(node, /\d/.test(amount) ? `AED ${amount}` : amount);
}

function isBlankExpenseRow(row) {
  return !row.id
    && !String(row.supplier ?? '').trim()
    && !String(row.spent_by ?? '').trim()
    && !String(row.invoice_number ?? '').trim()
    && (!row.trn_number || row.trn_number === '---')
    && AMOUNT_FIELDS.every(field => !Number(row[field]));
}

function isBlankReceivedRow(row) {
  return !row.id
    && !String(row.name ?? '').trim()
    && !String(row.merchant ?? '').trim()
    && RECEIVING_AMOUNT_FIELDS.every(field => !Number(row[field]));
}

function recordCountText(list, isBlank) {
  let count = 0;
  for (let index = 0; index < list.length; index += 1) if (!isBlank(list[index])) count += 1;
  return `${count} ${count === 1 ? 'record' : 'records'}`;
}

function isBlankCashRow(row) {
  return !row.id && CASH_QUANTITY_FIELDS.every(field => !Number(row[field]));
}

function pendingChangeCount() {
  let count = 0;
  for (const row of rows) if (row._dirty && !row._bulk && !isBlankExpenseRow(row)) count += 1;
  for (const row of receivedRows) if (row._dirty && !row._bulk && !isBlankReceivedRow(row)) count += 1;
  for (const row of cashCounts) if (row._dirty && !isBlankCashRow(row)) count += 1;
  return count;
}

function updateSyncIndicator() {
  indicatorFrame = 0;
  const node = el('syncStatus');
  if (!node) return;
  let state;
  let text;
  let title;
  const pending = canWrite ? pendingChangeCount() : 0;
  if (!canWrite) {
    state = 'readonly'; text = 'View only'; title = 'This access key can view records but not change them.';
  } else if (pending && lastSyncError && !syncPromise) {
    const offline = navigator.onLine === false;
    state = offline ? 'offline' : 'error';
    text = offline ? 'Offline · kept on this device' : 'Not saved yet · retrying';
    title = `${lastSyncError} ${pending} ${pending === 1 ? 'change is' : 'changes are'} kept safely on this device and will be saved automatically.`;
  } else if (pending || syncPromise || bulkTypeInFlight) {
    state = 'saving'; text = 'Saving…'; title = 'Your changes are being saved to the database in the background.';
  } else {
    state = 'saved'; text = 'All changes saved'; title = 'Every change is saved to the database automatically.';
  }
  if (node.dataset.state !== state) node.dataset.state = state;
  setText(node, text);
  if (node.title !== title) node.title = title;
}

// Coalesces many rapid updates (every keystroke) into one cheap update per frame.
function updateSyncIndicatorSoon() {
  if (indicatorFrame) return;
  indicatorFrame = requestAnimationFrame(updateSyncIndicator);
}

// ---- Local storage (outbox) -------------------------------------------------
function pendingStorageKey() {
  const id = currentUser?.id ?? currentUser?.key_id ?? currentUser?.user_id ?? currentUser?.role ?? 'user';
  return `expense-vault:pending:v1:${id}`;
}

function readPendingStore() {
  try {
    const raw = localStorage.getItem(pendingStorageKey());
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (_) {
    return null;
  }
}

// Writes only the rows that still need syncing. A sheet that has not been loaded yet
// keeps whatever was stored for it, so nothing is lost before it is merged back in.
function persistPendingLocally() {
  clearTimeout(persistTimer);
  persistTimer = null;
  if (!currentUser) return;
  const previous = readPendingStore() || {};
  const pick = (loaded, list, isBlank, fallback) => (loaded ? list.filter(row => row._dirty && !isBlank(row)) : (fallback || []));
  const data = {
    expenses: pick(expensesLoaded, rows, isBlankExpenseRow, previous.expenses),
    received: pick(receivedLoaded, receivedRows, isBlankReceivedRow, previous.received),
    cash: pick(cashVaultLoaded, cashCounts, isBlankCashRow, previous.cash)
  };
  try {
    if (!data.expenses.length && !data.received.length && !data.cash.length) {
      localStorage.removeItem(pendingStorageKey());
    } else {
      localStorage.setItem(pendingStorageKey(), JSON.stringify({ v: 1, savedAt: Date.now(), ...data }));
    }
  } catch (_) { /* storage full or blocked: the changes simply stay in memory */ }
}

function scheduleLocalPersist() {
  clearTimeout(persistTimer);
  persistTimer = setTimeout(persistPendingLocally, LOCAL_PERSIST_DELAY_MS);
}

// Puts unsynced rows kept on this device back into a freshly loaded sheet.
function mergePendingFromStorage(kind, list) {
  const stored = readPendingStore()?.[kind];
  if (!Array.isArray(stored) || !stored.length) return 0;
  let merged = 0;
  stored.forEach(item => {
    if (!item || typeof item !== 'object') return;
    if (item.id) {
      const index = list.findIndex(row => row.id === item.id);
      if (index < 0) return; // deleted elsewhere
      // _base stays the database version, so Available Cash counts the change once.
      list[index] = { ...item, clientId: list[index].clientId, _base: list[index]._base ?? null, _dirty: true, _isNew: false };
      merged += 1;
    } else if (item.clientId && !list.some(row => row.clientId === item.clientId)) {
      list.push({ ...item, id: null, _base: null, _dirty: true, _isNew: true });
      merged += 1;
    }
  });
  restoredCount += merged;
  return merged;
}

function announceRestoredChanges() {
  if (!restoredCount) return;
  const count = restoredCount;
  restoredCount = 0;
  showToast(`Restored ${count} unsaved ${count === 1 ? 'change' : 'changes'} from this device. Saving now…`);
  requestSync(800);
}

// ---- Serialised database writes -----------------------------------------------
// Every ledger write (and every Available Cash query) runs one after another. This
// keeps the Available Cash figure exact: a summary always reflects exactly the
// writes that finished before it started.
let ledgerQueue = Promise.resolve();

function runLedgerTask(task) {
  const run = ledgerQueue.then(task, task);
  ledgerQueue = run.catch(() => {});
  return run;
}

// ---- Local Available Cash ---------------------------------------------------------
// The database summary is the starting point. Changes that have been saved since that
// summary (commits) and changes still being typed / saved (dirty rows) are applied on
// top of it in the browser, so Available Cash and the difference update instantly.
let ledgerVersion = 0;
let ledgerCommits = [];
const cashSummaryCache = new Map(); // as-of date -> summary from the database
let cashSummaryError = null;

function toCents(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Math.round(numeric * 100) : 0;
}

function ledgerSnapshot(row, amountFields) {
  if (!row) return null;
  let cents = 0;
  for (const field of amountFields) cents += toCents(row[field]);
  return {
    date: String(row.entry_date || localDateString()).slice(0, 10),
    type: row.transaction_type || 'Cash',
    cents
  };
}

function snapshotContribution(snapshot, asOf) {
  return snapshot && cashTypeNames.has(snapshot.type) && snapshot.date <= asOf ? snapshot.cents : 0;
}

function recordLedgerCommit(kind, before, after) {
  ledgerVersion += 1;
  ledgerCommits.push({ version: ledgerVersion, kind, before, after });
}

function pruneLedgerCommits() {
  if (!cashSummaryCache.size) { ledgerCommits = []; return; }
  let oldest = Infinity;
  cashSummaryCache.forEach(summary => { oldest = Math.min(oldest, summary.version); });
  ledgerCommits = ledgerCommits.filter(commit => commit.version > oldest);
}

function computeCashPosition(asOf = workDate()) {
  const summary = cashSummaryCache.get(asOf);
  if (!summary) return null;
  let received = summary.receivedCents;
  let expense = summary.expenseCents;
  for (const commit of ledgerCommits) {
    if (commit.version <= summary.version) continue;
    const delta = snapshotContribution(commit.after, asOf) - snapshotContribution(commit.before, asOf);
    if (commit.kind === 'received') received += delta; else expense += delta;
  }
  for (const row of receivedRows) {
    if (!row._dirty) continue;
    received += snapshotContribution(ledgerSnapshot(row, RECEIVING_AMOUNT_FIELDS), asOf) - snapshotContribution(row._base, asOf);
  }
  for (const row of rows) {
    if (!row._dirty) continue;
    expense += snapshotContribution(ledgerSnapshot(row, AMOUNT_FIELDS), asOf) - snapshotContribution(row._base, asOf);
  }
  const people = summary.peopleGivenCents - summary.peopleReceivedCents;
  return { received, expense, people, available: received - expense - people };
}

// ---- Syncing ----------------------------------------------------------------
// Called after every edit: instant local save + a background save shortly after.
function scheduleAutosave(key) {
  if (!canWrite || !key) return;
  scheduleLocalPersist();
  requestSync();
  updateSyncIndicatorSoon();
  scheduleCashPositionRender();
}

function requestSync(delay = AUTOSAVE_DELAY_MS) {
  if (!canWrite) return;
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => { autosaveTimer = null; syncAll(); }, delay);
}

async function syncAll() {
  const none = { saved: 0, failures: [] };
  if (!canWrite) return none;
  if (syncPromise) { syncAgain = true; return syncPromise; }
  clearTimeout(autosaveTimer);
  autosaveTimer = null;
  clearTimeout(retryTimer);
  retryTimer = null;
  if (pendingChangeCount() === 0) { persistPendingLocally(); updateSyncIndicator(); return none; }

  let ledgerSaved = 0;
  syncPromise = (async () => {
    let saved = 0;
    const failures = [];
    do {
      syncAgain = false;
      if (pendingChangeCount() === 0) break;
      const results = [await saveChanges(), await saveReceivedChanges(), await saveCashCountChanges()];
      ledgerSaved += results[0].saved + results[1].saved;
      results.forEach(item => { saved += item.saved; failures.push(...item.failures); });
      persistPendingLocally();
    } while (syncAgain && !failures.length);
    return { saved, failures };
  })();
  updateSyncIndicatorSoon();

  let result = none;
  try {
    result = await syncPromise;
  } catch (error) {
    result = { saved: 0, failures: [error?.message || 'Unknown save error'] };
  } finally {
    syncPromise = null;
  }
  persistPendingLocally();

  if (result.failures.length) {
    lastSyncError = result.failures[0];
    const delay = RETRY_DELAYS_MS[Math.min(retryAttempt, RETRY_DELAYS_MS.length - 1)];
    retryAttempt += 1;
    retryTimer = setTimeout(() => { retryTimer = null; syncAll(); }, delay);
    if (lastErrorToast !== lastSyncError) {
      lastErrorToast = lastSyncError;
      showToast(`Not saved yet: ${lastSyncError} Your changes are kept on this device and will be retried automatically.`, true);
    }
  } else {
    lastSyncError = '';
    lastErrorToast = '';
    retryAttempt = 0;
    if (pendingChangeCount() > 0) requestSync();
  }
  // Keep the database summary fresh in the background; the local figure is already exact.
  if (ledgerSaved) scheduleSummaryRefresh();
  updateSyncIndicator();
  return result;
}

// One empty row is always kept at the bottom of Expenses and Received, dated with the
// working date. Typing into it makes the next empty row appear.
function addTrailingBlankExpenseRow() {
  if (!canEdit('expenses')) return null;
  const last = rows[rows.length - 1];
  if (last && isBlankExpenseRow(last)) return null;
  const row = makeEmptyRow();
  row._dirty = false;
  row.entry_date = filterEntryDate('expenses');
  rows.push(row);
  if (expView) expView.push(row);
  return row;
}

function addTrailingBlankReceivedRow() {
  if (!canEdit('received')) return null;
  const last = receivedRows[receivedRows.length - 1];
  if (last && isBlankReceivedRow(last)) return null;
  const row = makeEmptyReceivedRow();
  row._dirty = false;
  row.entry_date = filterEntryDate('received');
  receivedRows.push(row);
  if (recView) recView.push(row);
  return row;
}

function appendTrailingExpenseRow() {
  const row = addTrailingBlankExpenseRow();
  if (!row) return null;
  expenseSheet.sync();
  setText(el('recordCount'), filteredCountText('expenses'));
  return row;
}

function appendTrailingReceivedRow() {
  const row = addTrailingBlankReceivedRow();
  if (!row) return null;
  receivedSheet.sync();
  setText(el('receivedRecordCount'), filteredCountText('received'));
  return row;
}

// When the working date changes, the waiting empty rows take the new date.
function syncTrailingBlankRows() {
  const pairs = [
    { kind: 'expenses', list: rows, view: expView, sheet: expenseSheet, blank: isBlankExpenseRow, loaded: expensesLoaded, append: appendTrailingExpenseRow, count: 'recordCount' },
    { kind: 'received', list: receivedRows, view: recView, sheet: receivedSheet, blank: isBlankReceivedRow, loaded: receivedLoaded, append: appendTrailingReceivedRow, count: 'receivedRecordCount' }
  ];
  pairs.forEach(({ kind, list, view, sheet, blank, loaded, append }) => {
    if (!loaded) return;
    const day = filterEntryDate(kind), shown = view || list;
    for (let i = shown.length - 1, seen = 0; i >= 0 && seen < 200; i -= 1, seen += 1) {   // empty rows are at the end; a few may stand above it
      const row = shown[i];
      if (!blank(row) || row.entry_date === day) continue;
      row.entry_date = day;
      const input = sheet.rowElement(i)?.querySelector('input[data-field="entry_date"]');
      if (input) input.value = day;
    }
    const last = list[list.length - 1];
    if (last && blank(last)) last.entry_date = day; else append();
  });
}

// ---- RTA receipt import -------------------------------------------------------
// Used by receipt-import.js. Expenses must be fully loaded first so duplicate
// receipts are detected against every existing row.
async function ensureExpensesLoaded() {
  if (!expensesLoaded && !expensesLoading) await loadExpenses();
  while (expensesLoading) await new Promise(resolve => setTimeout(resolve, 100));
  if (!expensesLoaded) throw new Error('Expenses could not be loaded. Check the connection and try again.');
}

function existingInvoiceNumbers() {
  const references = new Set();
  rows.forEach(row => {
    const value = String(row.invoice_number ?? '').trim();
    if (value) references.add(value);
  });
  return references;
}

// Adds imported entries above the empty row at the bottom of Expenses. They are new,
// unsaved rows exactly like typed ones, so they save automatically in the background
// (and Cash entries update Available Cash; Bank entries do not).
function addExpenseEntries(entries) {
  if (!canEdit('expenses') || !entries.length) return 0;
  const last = rows[rows.length - 1];
  const trailing = last && isBlankExpenseRow(last) ? rows.pop() : null;
  entries.forEach(entry => {
    const row = makeEmptyRow();
    row.entry_date = entry.entry_date;
    row.supplier = entry.supplier || '';
    row.spent_by = entry.spent_by || '';
    row.invoice_number = entry.invoice_number || '';
    row.transaction_type = canonicalType('expenses', entry.transaction_type) || 'Cash';
    row.is_imported = true;
    Object.entries(entry.amounts || {}).forEach(([field, cents]) => {
      if (AMOUNT_FIELDS.includes(field) && cents) row[field] = (cents / 100).toFixed(2);
    });
    rows.push(row);
  });
  if (trailing) rows.push(trailing);
  selectedClientId = null;
  renderTable();
  setActiveTab('expenses');
  scrollSheetToBottom(table);
  setSheetStatus(UNSYNCED_TEXT, 'dirty');
  scheduleAutosave('expenses');
  return entries.length;
}

// v105: a refund posted to Expenses with the wrong amount (the refund instead of what the bank / provider took) is
// corrected in place: the one amount column of that row (found by its Inv# "RF <auth>") gets the new amount, and the
// row is saved like any edit. Nothing else changes. Returns the number of rows corrected.
function fixExpenseAmount(invoice, cents) {
  if (!canEdit('expenses') || !invoice || !(cents > 0)) return 0;
  const key = String(invoice).trim().toUpperCase();
  const hits = rows.filter(row => String(row.invoice_number || '').trim().toUpperCase() === key);
  if (hits.length !== 1) return 0;   // none or several rows: left to be checked by hand
  const row = hits[0], fields = AMOUNT_FIELDS.filter(field => Math.round(Number(row[field] || 0) * 100));
  if (fields.length !== 1) return 0;
  row[fields[0]] = (cents / 100).toFixed(2);
  row._dirty = true;
  renderTable();
  setSheetStatus(UNSYNCED_TEXT, 'dirty');
  scheduleAutosave('expenses');
  return 1;
}

// ---- Company profile, card refunds and saved daily reconciliations (migration 017) ------
// Each feature keeps working before migration 017 is run: company details fall back to this
// browser, refunds/reconciliations simply are not stored (the user is told once).
const DEFAULT_COMPANY = {
  name: 'Premium Car Rentals DMCC',
  address: 'Unit G 28, JLT, Dubai, United Arab Emirates',
  phone: '+971 4 360 9991',
  email: 'mo@pcr.ae',
  whatsapp: '',
  signature: 'Accounts Team',
  refund_days: '5–10 working days',
  trn: '',
  match_tolerance: '1.00',
  link_payout_day: 'Monday'
};
let companySettings = { ...DEFAULT_COMPANY };
let companyManaged = false;
const isMissingTable = error => /relation .* does not exist|schema cache|Could not find the table|42P01|PGRST205/i.test(`${error?.code || ''} ${error?.message || ''}`);

let linkPayouts = {};
let refundSettings = {};
// Deposit refunds (v33): merchant ID, email Cc, refund-after days — stored like the company details
async function saveRefundSettings(value) {
  const next = { ...value };
  if (companyManaged) {
    const { error } = await supabase.from('app_settings').upsert({ key: 'deposit_refunds', value: next }, { onConflict: 'key' });
    if (error) throw error;
  } else {
    localStorage.setItem('expense-vault:deposit-refunds', JSON.stringify(next));
  }
  refundSettings = next;
}
async function loadCompany() {
  try {
    const { data, error } = await supabase.from('app_settings').select('key, value').in('key', ['company', 'link_payouts', 'deposit_refunds']);
    if (error) throw error;
    companyManaged = true;
    companySettings = { ...DEFAULT_COMPANY, ...((data || []).find(row => row.key === 'company')?.value || {}) };
    linkPayouts = (data || []).find(row => row.key === 'link_payouts')?.value || {};
    refundSettings = (data || []).find(row => row.key === 'deposit_refunds')?.value || {};
  } catch (_) {
    try { linkPayouts = JSON.parse(localStorage.getItem('expense-vault:link-payouts') || '{}') || {}; } catch (__) { linkPayouts = {}; }
    companyManaged = false;
    try { refundSettings = JSON.parse(localStorage.getItem('expense-vault:deposit-refunds') || '{}') || {}; } catch (__) { refundSettings = {}; }
    try { companySettings = { ...DEFAULT_COMPANY, ...JSON.parse(localStorage.getItem('expense-vault:company') || '{}') }; } catch (__) { companySettings = { ...DEFAULT_COMPANY }; }
  }
}

async function saveCompany(value) {
  const next = { ...DEFAULT_COMPANY, ...value };
  if (companyManaged) {
    const { error } = await supabase.from('app_settings').upsert({ key: 'company', value: next }, { onConflict: 'key' });
    if (error) throw error;
  } else {
    localStorage.setItem('expense-vault:company', JSON.stringify(next));
  }
  companySettings = next;
}

// Weekly payment-link payouts marked as received (Reports). Owner only, like company details.
async function saveLinkPayout(weekStart, record) {
  const next = { ...linkPayouts };
  if (record) next[weekStart] = { ...record, by: currentUser?.name || currentUser?.label || '' }; else delete next[weekStart];
  if (companyManaged) {
    const { error } = await supabase.from('app_settings').upsert({ key: 'link_payouts', value: next }, { onConflict: 'key' });
    if (error) throw error;
  } else {
    localStorage.setItem('expense-vault:link-payouts', JSON.stringify(next));
  }
  linkPayouts = next;
}

async function loadStaffTransactions() {
  const { data, error } = await supabase.from('staff_balance_transactions').select('id, txn_date, amount, note, person_id').order('txn_date');
  if (error) return [];
  const list = data || [];
  // person names for the day report (best effort)
  if (list.length && !staffNames.size) {
    const people = await supabase.from('cash_people').select('id, name');
    (people.data || []).forEach(person => staffNames.set(person.id, person.name));
  }
  list.forEach(txn => { txn.person = staffNames.get(txn.person_id) || ''; });
  return list;
}
const staffNames = new Map();

// ---- Cash differences (SQL_010): why a day's counted cash differs from the expected cash ----
let cashDiffManaged = true;
async function loadCashDifferences({ from = null, to = null } = {}) {
  if (!perm('cc.differences', 'view') && !perm('cc.reports', 'view')) return { rows: [], managed: true };
  let query = supabase.from('cash_differences').select('*').order('diff_date');
  if (from) query = query.gte('diff_date', from);
  if (to) query = query.lte('diff_date', to);
  const { data, error } = await query;
  if (error) { cashDiffManaged = !/Unknown table|does not exist|schema cache|could not find/i.test(error.message || ''); return { rows: [], managed: cashDiffManaged, error }; }
  cashDiffManaged = true;
  return { rows: data || [], managed: true };
}
async function saveCashDifference(record) {
  const { data, error } = await supabase.from('cash_differences').upsert(record, { onConflict: 'diff_date' }).select('*');
  if (error) throw new Error(/Unknown table|does not exist|schema cache/i.test(error.message || '') ? 'Run migrations/SQL_010.sql in Supabase first.' : explainLedgerError(error));
  return Array.isArray(data) ? data[0] : data;
}
// Posts a cash adjustment for a day (cash short → Expenses · Misc Exp.; cash over → Received · Others).
function postCashAdjustment({ date, cents, note }) {
  const amount = Math.abs(cents);
  const ref = `CD-${String(date).replace(/-/g, '')}`;
  if (cents < 0) {
    if (!canAdd('expenses')) throw new Error('Your access does not allow adding Expenses.');
    addExpenseEntries([{ entry_date: date, supplier: 'CASH DIFFERENCE (short)', spent_by: currentUser?.name || '', invoice_number: ref, transaction_type: 'Cash', amounts: { misc_exp: amount } }]);
    return { ledger: 'expenses', column: 'misc_exp', amount: amount / 100, ref, note: note || '' };
  }
  if (!canAdd('received')) throw new Error('Your access does not allow adding Received entries.');
  addReceivedEntries([{ entry_date: date, name: 'CASH DIFFERENCE (excess)', merchant: `${ref} · cash count ${formatDmy(date)}`, transaction_type: 'Cash', amounts: { others: amount } }]);
  return { ledger: 'received', column: 'others', amount: amount / 100, ref, note: note || '' };
}
// Opens a sheet on a given working date (Day report → "Open in Received / Expenses / Cash Vault").
// v94: Received / Expenses open filtered on that day (their own date filter, shown in the "date" button), so only that
// day's entries are on screen; "All" in the date filter shows everything again.
function openSheetOn(tab, date) {
  if (date && date <= localDateString()) setWorkDate(date);
  setActiveTab(tab);
  if (date && (tab === 'received' || tab === 'expenses')) {
    setDateFilter(tab, { mode: 'custom', from: date, to: date });
    paintDateFilter(tab);
  }
}

let refundTableMissingWarned = false;
function warnMissing017(what) {
  if (refundTableMissingWarned) return;
  refundTableMissingWarned = true;
  showToast(`${what} could not be stored: please run migrations/SQL_006.sql.`, true);
}

async function loadRefunds({ from = null, to = null } = {}) {
  let query = supabase.from('card_refunds').select('*').order('refund_date', { ascending: false }).order('created_at', { ascending: false });
  if (from) query = query.gte('refund_date', from);
  if (to) query = query.lte('refund_date', to);
  const { data, error } = await query;
  if (error) { if (isMissingTable(error)) return { rows: [], managed: false }; throw error; }
  return { rows: data || [], managed: true };
}

async function insertRefunds(records) {
  if (!records.length) return [];
  const { data, error } = await supabase.from('card_refunds').insert(records).select('*');
  if (error) {
    if (isMissingTable(error)) { warnMissing017('Refund records'); return null; }
    throw error;
  }
  try { depositRefunds.invalidate(); } catch (_) { /* not ready yet */ }
  return data || [];
}

async function updateRefund(id, changes) {
  const { data, error } = await supabase.from('card_refunds').update(changes).eq('id', id).select('*').single();
  if (error) throw error;
  return data;
}

async function saveCollectionReport(report) {
  const { error } = await supabase.from('collection_reports').upsert(report, { onConflict: 'report_date' });
  if (error) {
    if (isMissingTable(error)) { warnMissing017('The reconciliation'); return false; }
    throw error;
  }
  // the report's payment lines are now searchable for deposit refunds (whatever the report date)
  try { depositRefunds.invalidate(); } catch (_) { /* not ready yet */ }
  return true;
}

async function loadCollectionReportFor(date) {
  const { data, error } = await supabase.from('collection_reports').select('report_date, snapshot, entries_added').eq('report_date', date).maybeSingle();
  if (error) return null;
  return data;
}

async function loadCollectionReports({ from = null, to = null } = {}) {
  let query = supabase.from('collection_reports').select('report_date, totals, files, entries_added, updated_at').order('report_date');
  if (from) query = query.gte('report_date', from);
  if (to) query = query.lte('report_date', to);
  const { data, error } = await query;
  if (error) { if (isMissingTable(error)) return { rows: [], managed: false }; throw error; }
  return { rows: data || [], managed: true };
}

// Earlier card payments in Received for a card ending in last4 (merchant text written by
// the collections import: "CN 19447 · POS ****4527 · RCV-…").
function cardPaymentsFor(last4) {
  if (!last4) return [];
  const needle = `****${last4}`;
  return receivedRows.filter(row => !isBlankReceivedRow(row) && String(row.merchant || '').includes(needle)).map(row => ({
    date: row.entry_date,
    name: row.name || '',
    contract: /CN\s*(\d{3,})/i.exec(row.merchant || '')?.[1] || '',
    cents: Math.round(calculateTotal(row, RECEIVING_AMOUNT_FIELDS) * 100),
    type: row.transaction_type,
    merchant: row.merchant
  }));
}

// ---- Collections import (Received) ---------------------------------------------
// Used by collections-import.js: entries come from the daily Caryaati report.
async function ensureReceivedLoaded() {
  if (!receivedLoaded && !receivedLoading) await loadReceived();
  while (receivedLoading) await new Promise(resolve => setTimeout(resolve, 100));
  if (!receivedLoaded) throw new Error('Received could not be loaded. Check the connection and try again.');
}

// Caryaati voucher numbers (RCV-123456) already written in the Received MERCHANT column.
function existingReceivedVouchers() {
  const found = new Set();
  receivedRows.forEach(row => {
    const text = String(row.merchant ?? '');
    if (text) for (const match of text.matchAll(/\b[A-Z]{2,5}-\d{3,}\b/g)) found.add(match[0]);
  });
  return found;
}

// Cash already entered in Received for one date (for the reconciliation card).
function receivedCashOn(date) {
  let cents = 0;
  let count = 0;
  receivedRows.forEach(row => {
    if (row.entry_date !== date || !cashTypeNames.has(row.transaction_type || 'Cash') || isBlankReceivedRow(row)) return;
    count += 1;
    cents += Math.round(calculateTotal(row, RECEIVING_AMOUNT_FIELDS) * 100);
  });
  return { cents, count };
}

// Adds imported entries above the empty row at the bottom of Received; they save
// automatically like typed rows. The type must be one offered for Received.
// v35: auth codes of the bank POS report for Received rows that were added before the bank report.
// Finds the row by its Caryaati voucher numbers (RCV-…) and appends " · Auth-123456" to MERCHANT
// when the row has no auth yet. Nothing else in the row changes. Returns the number of rows updated.
// ---- Re-import: complete Received rows that are already there (never a second row) ----------------
// MERCHANT keeps the bank details as tokens: "Auth-123456", "ARN-7400…", "RRN-…". A token the report
// adds is appended when the row has none of that kind, or when the row's tokens are all in the report
// (e.g. one auth of a split payment was missing). A different value already saved is NOT replaced:
// it is reported as a conflict for review. Amounts, dates and names are never changed.
const MERCHANT_TOKENS = { auths: 'Auth', arns: 'ARN', rrns: 'RRN' };
const merchantTokens = (text, label) => [...String(text || '').matchAll(new RegExp(`\\b${label}-([A-Za-z0-9]+)`, 'g'))].map(match => match[1]);
const receivedCents = row => RECEIVING_AMOUNT_FIELDS.reduce((sum, field) => sum + Math.round(Number(row[field] || 0) * 100), 0);
const voucherRe = voucher => new RegExp(`(^|[\\s,·])${voucher.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[\\s,·])`);
// a Caryaati voucher split over two cards / methods (v93): "RCV-1 (part 2/2)" in MERCHANT. A row with the voucher but
// no "(part" was saved before the split existed and holds the whole voucher → every part counts as already there.
function receivedHasPart(voucher, part) {
  const rows = receivedRows.filter(row => voucherRe(voucher).test(String(row.merchant || '')));
  if (!rows.length) return false;
  if (rows.some(row => !String(row.merchant || '').includes(`${voucher} (part `))) return true;
  return rows.some(row => String(row.merchant || '').includes(`${voucher} (part ${part})`));
}
function findReceivedByVouchers(vouchers, parts = {}) {
  const list = (vouchers || []).filter(Boolean);
  if (!list.length) return null;
  const exact = list.filter(voucher => parts[voucher]).map(voucher => receivedRows.find(row => String(row.merchant || '').includes(`${voucher} (part ${parts[voucher]})`))).find(Boolean);
  if (exact) return exact;
  return receivedRows.find(row => list.some(voucher => new RegExp(`(^|[\\s,·])${voucher.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[\\s,·])`).test(String(row.merchant || '')))) || null;
}
function enrichReceived(items, dryRun = false) {
  const out = { enriched: [], unchanged: 0, conflicts: [], unmatched: [] };
  (items || []).forEach(item => {
    const row = item.row || findReceivedByVouchers(item.vouchers, item.parts);
    const label = (item.vouchers || [])[0] || item.label || '';
    if (!row) { out.unmatched.push({ ref: label, date: item.date || '', cents: item.cents ?? null }); return; }
    let merchant = String(row.merchant || '').trim();
    const added = [];
    Object.entries(MERCHANT_TOKENS).forEach(([field, token]) => {
      const report = [...new Set((item[field] || []).map(value => String(value || '').trim()).filter(Boolean))];
      if (!report.length) return;
      const have = merchantTokens(merchant, token);
      const missing = report.filter(value => !have.includes(value));
      if (!missing.length) return;
      if (have.length && !have.every(value => report.includes(value))) {
        out.conflicts.push({ ref: label, date: row.entry_date, name: row.name, field: token, saved: have.join(', '), report: report.join(', ') });
        return;
      }
      merchant += ` · ${missing.map(value => `${token}-${value}`).join(', ')}`;
      added.push(`${token} ${missing.join(', ')}`);
    });
    // "****2529----" (digits typed in front of the placeholder) → "****2529"
    if (/\*{4}\d{4}-{4}/.test(merchant)) { merchant = merchant.replace(/(\*{4}\d{4})-{4}/g, '$1'); added.push('card digits tidied'); }
    // card digits: a POS / link row saved without them (****----) gets the bank's digits
    const l4 = [...new Set((item.last4s || []).filter(v => /^\d{4}$/.test(String(v))))];
    if (l4.length && /\*{4}-{4}/.test(merchant)) {
      merchant = merchant.replace(/\*{4}-{4}/, l4.map(v => `****${v}`).join(' '));
      added.push(`card ${l4.map(v => '****' + v).join(' ')}`);
    }
    if (item.cardConflict) out.conflicts.push({ ref: label, date: row.entry_date, name: row.name, field: 'Card digits', saved: item.cardConflict.saved, report: item.cardConflict.report });
    // one part of a voucher split over two cards, found in a row saved before the split (it holds the whole voucher)
    const wholeVoucherRow = Object.entries(item.parts || {}).length > 0 && !Object.entries(item.parts).some(([voucher, part]) => String(row.merchant || '').includes(`${voucher} (part ${part})`));
    if (item.cents != null && Math.abs(receivedCents(row) - item.cents) > 1 && !item.partOfRow && !wholeVoucherRow) {
      out.conflicts.push({ ref: label, date: row.entry_date, name: row.name, field: 'Amount', saved: (receivedCents(row) / 100).toFixed(2), report: (item.cents / 100).toFixed(2) });
    }
    if (!added.length) { out.unchanged += 1; return; }
    out.enriched.push({ ref: label, date: row.entry_date, name: row.name, added: added.join(' · ') });
    if (!dryRun) { row.merchant = merchant; row._dirty = true; }
  });
  if (!dryRun && out.enriched.length && canEdit('received')) {
    renderReceivedTable();
    setText(receivedSheetStatus, UNSYNCED_TEXT);
    receivedSheetStatus.classList.add('dirty');
    scheduleAutosave('received');
  }
  return out;
}
// bank POS report imported alone: each sale completes the ONE Received row of the same card, amount and day
async function enrichReceivedFromBank(report, dryRun = false) {
  await ensureReceivedLoaded();
  const day = iso => new Date(`${iso}T00:00:00Z`).getTime() / 86400000;
  const near = (row, date) => row.entry_date && Math.abs(day(String(row.entry_date).slice(0, 10)) - day(date)) <= 1;
  const sales = (report.txns || []).filter(txn => !txn.voided && !txn.refund && txn.cents > 0 && txn.last4);
  const items = [], doneTxn = new Set(), doneRow = new Set();
  const take = (row, txns, how) => {
    txns.forEach(txn => doneTxn.add(txn)); if (row) doneRow.add(row);
    const cents = txns.reduce((sum, txn) => sum + txn.cents, 0);
    items.push({ row, label: `${txns[0].date} ****${txns[0].last4} ${(cents / 100).toFixed(2)}${how ? ' · ' + how : ''}`, date: txns[0].date, cents,
                 auths: txns.map(txn => txn.auth), arns: txns.map(txn => txn.arn), last4s: [txns[0].last4], partOfRow: !!row && receivedCents(row) !== cents });
  };
  // 1) same card digits, same amount (or the same auth code already on the row)
  sales.forEach(txn => {
    const rows = receivedRows.filter(row => near(row, txn.date) && String(row.merchant || '').includes(`****${txn.last4}`)
      && (receivedCents(row) === txn.cents || merchantTokens(row.merchant, 'Auth').includes(txn.auth)));
    if (rows.length === 1) take(rows[0], [txn]);
  });
  // 2) one row paid with several swipes of the same card (e.g. 1,000.00 + 514.50 = 1,514.50)
  const left = () => sales.filter(txn => !doneTxn.has(txn));
  const subsetSum = (list, target) => { let best = null; const n = Math.min(list.length, 14);
    const go = (i, sum, pick) => { if (best) return; if (sum === target && pick.length > 1) { best = pick.slice(); return; } if (i >= n || sum > target) return; pick.push(list[i]); go(i + 1, sum + list[i].cents, pick); pick.pop(); go(i + 1, sum, pick); };
    go(0, 0, []); return best; };
  receivedRows.filter(row => !doneRow.has(row) && /\*{4}\d{4}/.test(String(row.merchant || ''))).forEach(row => {
    const digits = [...String(row.merchant).matchAll(/\*{4}(\d{4})/g)].map(m => m[1]);
    const cand = left().filter(txn => digits.includes(txn.last4) && near(row, txn.date));
    if (cand.length < 2) return;
    const swipes = subsetSum(cand, receivedCents(row));
    if (swipes) take(row, swipes, `${swipes.length} swipes`);
  });
  // 3) row saved without card digits (****----): same day, same amount, nothing else fits
  const noDigits = receivedRows.filter(row => !doneRow.has(row) && /\*{4}-{4}/.test(String(row.merchant || '')) && !merchantTokens(row.merchant, 'Auth').length);
  left().forEach(txn => {
    const rows = noDigits.filter(row => !doneRow.has(row) && near(row, txn.date) && receivedCents(row) === txn.cents);
    const twins = left().filter(other => other.cents === txn.cents && Math.abs(day(other.date) - day(txn.date)) <= 1);
    if (rows.length === 1 && twins.length === 1) take(rows[0], [txn], 'card digits from the bank');
  });
  // 4) row with OTHER card digits (mistyped in Caryaati) and no auth yet: same day, same amount, unique both ways.
  //    Auth / ARN are added; the digits are not overwritten but listed as a conflict to check.
  const typo = receivedRows.filter(row => !doneRow.has(row) && /POS \*{4}\d{4}/.test(String(row.merchant || '')) && !merchantTokens(row.merchant, 'Auth').length);
  left().forEach(txn => {
    const rows = typo.filter(row => !doneRow.has(row) && near(row, txn.date) && receivedCents(row) === txn.cents);
    const twins = left().filter(other => other.cents === txn.cents && Math.abs(day(other.date) - day(txn.date)) <= 1);
    if (rows.length !== 1 || twins.length !== 1) return;
    take(rows[0], [txn], 'card digits differ');
    items[items.length - 1].cardConflict = { saved: (String(rows[0].merchant).match(/\*{4}\d{4}/) || [''])[0], report: `****${txn.last4}` };
  });
  left().forEach(txn => items.push({ row: null, label: `${txn.date} ****${txn.last4} ${(txn.cents / 100).toFixed(2)}`, date: txn.date, cents: txn.cents, auths: [txn.auth], arns: [txn.arn], last4s: [txn.last4] }));
  return enrichReceived(items, dryRun || !canEdit('received'));
}
function addAuthToReceived(items, dryRun = false) {      // kept for older callers
  if (!canEdit('received') && !dryRun) return 0;
  return enrichReceived(items, dryRun).enriched.length;
}
// a read-only side panel for lists (conflicts, import history)
function infoPanel(title, sub, html) {
  let dialog = document.getElementById('ccInfoPanel');
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'ccInfoPanel';
    dialog.className = 'cash-side-panel staff-panel app-panel';
    dialog.innerHTML = `<div class="cash-side-panel-shell"><header class="sp-header"><div class="sp-avatar" aria-hidden="true"><svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 103-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/></svg></div><div class="sp-title"><h2></h2><p class="sp-sub"></p></div><button class="sp-close" type="button" aria-label="Close">×</button></header><div class="cash-side-panel-content sp-body"></div></div>`;
    dialog.querySelector('.sp-close').addEventListener('click', () => dialog.close());
    (document.getElementById('typeChangePanel')?.parentElement || document.body).appendChild(dialog);
  }
  dialog.querySelector('h2').textContent = title;
  dialog.querySelector('.sp-sub').textContent = sub || '';
  dialog.querySelector('.sp-body').innerHTML = PCRAed.mark(html);
  if (!dialog.open) dialog.showModal();
}
function showConflicts(list) {
  infoPanel('Conflicts — nothing changed', 'Saved Received values that differ from the report', list.length
    ? `<p class="ri-hint">These Received entries already have a value that is different from the report. They were left as they are. Check the original bank / Caryaati document and correct the entry by hand if the report is right.</p>
       <table class="ri-table"><tbody>${list.map(c => `<tr><td><b>${escapeHtml(c.ref)}</b><div class="ri-sub">${escapeHtml(c.name || '')} · ${escapeHtml(String(c.date || '').slice(0, 10))}</div></td><td>${escapeHtml(c.field)}<div class="ri-sub">saved <b>${escapeHtml(c.saved)}</b> · report <b>${escapeHtml(c.report)}</b></div></td></tr>`).join('')}</tbody></table>`
    : '<p class="ri-hint">No conflicts.</p>');
}
async function showImportHistory() {
  infoPanel('Import history', 'Every Caryaati / bank / payment-link import', (window.PCR && PCR.Skel) ? PCR.Skel.lines([28, 28, 28, 28]) : '<p class="ri-hint">Loading…</p>');
  let rows = [];
  try { rows = await importHistory(50); } catch (error) { document.querySelector('#ccInfoPanel .sp-body').innerHTML = PCRAed.mark(`<p class="ri-hint">${escapeHtml(/cc_import_history|Could not find/i.test(error.message) ? 'Run migrations/SQL_020.sql in Supabase to keep the import history.' : error.message)}</p>`); return; }
  const n = (c, k) => Number((c || {})[k] || 0);
  document.querySelector('#ccInfoPanel .sp-body').innerHTML = PCRAed.mark(rows.length ? `<table class="ri-table"><tbody>${rows.map(r => `<tr><td><b>${escapeHtml(new Date(r.imported_at).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }))}</b> · ${escapeHtml(r.imported_by || '')}
      <div class="ri-sub">${escapeHtml((r.files || []).join(', ') || r.kind)}${r.period_from ? ` · report ${escapeHtml(r.period_from)}${r.period_to && r.period_to !== r.period_from ? ' – ' + escapeHtml(r.period_to) : ''}` : ''}</div>
      <div class="ri-sub">${[['created', 'new'], ['matched', 'already there'], ['enriched', 'completed'], ['unchanged', 'unchanged'], ['conflicts', 'conflicts'], ['unmatched', 'not matched'], ['refunds_moved', 'refunds → Refunded']].filter(([k]) => n(r.counts, k)).map(([k, l]) => `${n(r.counts, k)} ${l}`).join(' · ') || 'nothing changed'}</div>
      ${(r.details?.enriched || []).length ? `<div class="ri-sub">Completed: ${(r.details.enriched || []).slice(0, 8).map(e => escapeHtml(`${e.ref} (${e.added})`)).join('; ')}${r.details.enriched.length > 8 ? ' …' : ''}</div>` : ''}
      ${(r.details?.conflicts || []).length ? `<div class="ri-sub" style="color:var(--amber)">Conflicts: ${(r.details.conflicts || []).slice(0, 8).map(c => escapeHtml(`${c.ref} ${c.field} saved ${c.saved} / report ${c.report}`)).join('; ')}</div>` : ''}</td></tr>`).join('')}</tbody></table>` : '<p class="ri-hint">No imports recorded yet.</p>');
}
// import history (SQL_020): one row per import, with what it created / completed / found in conflict
async function logImport(data) {
  try { return await callApi('cc_import_log', { p_data: data }); } catch (error) { return null; }
}
async function importHistory(limit = 30) { return callApi('cc_import_history', { p_limit: limit }); }

function addReceivedEntries(entries) {
  if (!canEdit('received') || !entries.length) return 0;
  const prepared = entries.map(entry => {
    const type = canonicalType('received', entry.transaction_type);
    if (!type) throw new Error(`“${entry.transaction_type}” is not a Received payment type. Enable it in Settings → Payment types.`);
    return { ...entry, transaction_type: type };
  });
  const last = receivedRows[receivedRows.length - 1];
  const trailing = last && isBlankReceivedRow(last) ? receivedRows.pop() : null;
  prepared.forEach(entry => {
    const row = makeEmptyReceivedRow();
    row.entry_date = entry.entry_date;
    row.name = entry.name || '';
    row.merchant = entry.merchant || '';
    row.transaction_type = entry.transaction_type;
    row.is_imported = true;
    Object.entries(entry.amounts || {}).forEach(([field, cents]) => {
      if (RECEIVING_AMOUNT_FIELDS.includes(field) && cents) row[field] = (cents / 100).toFixed(2);
    });
    receivedRows.push(row);
  });
  if (trailing) receivedRows.push(trailing);
  selectedReceivedClientId = null;
  renderReceivedTable();
  setActiveTab('received');
  scrollSheetToBottom(el('receivedTable'));
  setText(receivedSheetStatus, UNSYNCED_TEXT);
  receivedSheetStatus.classList.add('dirty');
  scheduleAutosave('received');
  return prepared.length;
}

const canManagePaymentTypes = () => canSettings() && paymentTypesManaged;

function focusTrailingRow(tableElement, list, selectSetter) {
  const last = list[list.length - 1];
  if (!last) return;
  selectSetter(last.clientId);
  tableElement.querySelectorAll('tbody tr.selected').forEach(tr => tr.classList.remove('selected'));
  const sheet = sheetFor(tableElement);
  sheet?.scrollToBottom();
  sheet?.rowElement(list.length - 1)?.classList.add('selected');
  spreadsheetGrids.get(tableElement)?.startEditing(list.length - 1, 0);
}

const vaultCard = createVaultCard(el('vaultCard'));

function syncCashDateControls() {
  const selectedDate = workDate();
  const dates = recentDateOptions();
  el('cashRecentDates').innerHTML = PCRAed.mark(dates.map(date => `<option value="${date}"></option>`).join(''));
  if (el('cashGoTo')._key != null) paintCashDays();
  el('cashCountDateLabel').textContent = `Selected: ${formatDateLabel(selectedDate)}`;
}

function setCashVaultStatus(message, state = 'normal') {
  setText(cashVaultStatus, message);
  cashVaultStatus.title = message;
  cashVaultStatus.classList.toggle('dirty', state === 'dirty');
  cashVaultStatus.classList.toggle('error', state === 'error');
}

function buildCashTableHeader() {
  cashHeaderRow.innerHTML = '';
  CASH_COUNT_COLUMNS.forEach(column => {
    const th = document.createElement('th');
    th.textContent = column.label;
    th.style.width = `${column.width}px`;
    th.style.minWidth = `${column.width}px`;
    if (column.kind === 'date') th.classList.add('date-cell');
    if (column.kind === 'total') { th.classList.add('cash-total-heading'); th.textContent = 'Total'; }
    cashHeaderRow.appendChild(th);
  });
}

function makeEmptyRow() {
  const row = {
    clientId: crypto.randomUUID(),
    id: null,
    entry_date: workDate(),
    supplier: '',
    trn_number: '---',
    spent_by: '',
    invoice_number: '',
    transaction_type: 'Cash',
    _dirty: true,
    _isNew: true
  };
  AMOUNT_FIELDS.forEach(field => { row[field] = ''; });
  return row;
}

function makeEmptyReceivedRow() {
  const row = {
    clientId: crypto.randomUUID(),
    id: null,
    entry_date: workDate(),
    name: '',
    transaction_type: 'Cash',
    merchant: '',
    _dirty: true,
    _isNew: true
  };
  RECEIVING_AMOUNT_FIELDS.forEach(field => { row[field] = ''; });
  return row;
}

const TAB_SECTION = { 'cash-vault': 'cash_vault', expenses: 'expenses', received: 'received', reports: 'reports', refunds: 'refunds' };
// Reports needs view access to Expenses or Received (each part shows what the user may see).
const canViewTab = tab => (tab === 'reports' ? (canView('received') || canView('expenses') || canView('cash_vault')) && perm('cc.reports', 'view')
  : tab === 'refunds' ? perm('cc.refunds', 'view') : tab === 'sources' ? canView('received') && !!prsIntegration && prsIntegration.enabled() : canView(TAB_SECTION[tab]));

function firstVisibleTab() {
  return ['cash-vault', 'expenses', 'received', 'reports', 'refunds'].find(canViewTab) || 'cash-vault';
}

// Hides the tabs (and buttons) the signed-in user has no access to.
function applySectionVisibility() {
  document.querySelectorAll('.tab-button').forEach(button => {
    button.classList.toggle('hidden', !canViewTab(button.dataset.tab));
  });
  el('exportExcelButton').classList.toggle('hidden', !perm('cc.backup', 'export'));
  el('restoreButton')?.classList.toggle('hidden', !perm('cc.backup', 'import'));
  el('cashStaffCard').classList.toggle('is-disabled', !canView('cash_vault'));
}

function setActiveTab(tabName) {
  if (!canViewTab(tabName)) tabName = firstVisibleTab();
  clearAllSpreadsheetSelections();
  document.querySelectorAll('.tab-button').forEach(button => {
    button.classList.toggle('active', button.dataset.tab === tabName);
  });
  el('cashVaultPane').classList.toggle('hidden', tabName !== 'cash-vault');
  // v129: the Cash Vault has its own look; the cell bar sits inside its ledger
  document.body.classList.toggle('vault-active', tabName === 'cash-vault');
  if (tabName === 'cash-vault') el('cashCountDateLabel').before(el('formulaBar')); else el('workspaceBar').append(el('formulaBar'));
  el('expensesPane').classList.toggle('hidden', tabName !== 'expenses');
  el('receivedPane').classList.toggle('hidden', tabName !== 'received');
  el('reportsPane').classList.toggle('hidden', tabName !== 'reports');
  el('depositRefundsPane').classList.toggle('hidden', tabName !== 'refunds');
  el('prsPane').classList.toggle('hidden', tabName !== 'sources');
  document.body.classList.toggle('reports-active', tabName === 'reports');
  document.body.classList.toggle('refunds-active', tabName === 'refunds' || tabName === 'sources');
  if (tabName === 'sources') prsIntegration.show();
  if (tabName === 'reports') reports.show(); else reports.hide?.();
  if (tabName === 'refunds') depositRefunds.show();
  if (tabName === 'cash-vault') {
    if (!cashVaultLoaded && !cashVaultLoading) loadCashVault();
    else if (cashVaultLoaded) { renderCashPosition(); refreshCashSummary(); }
  }
  if (tabName === 'expenses' && !expensesLoaded && !expensesLoading) loadExpenses();
  if (tabName === 'received' && !receivedLoaded && !receivedLoading) loadReceived();
}

function buildTableHeader() {
  headerRow.innerHTML = '';
  COLUMNS.forEach(column => {
    const th = document.createElement('th');
    th.textContent = column.label;
    th.style.width = `${(column.width / COLUMN_WEIGHT_TOTAL * 100).toFixed(3)}%`;
    if (column.kind === 'date') th.classList.add('date-cell');
    headerRow.appendChild(th);
  });
  paintColumnFilters('expenses');
  bindColumnFilters('expenses');
}

function recentDateOptions() {
  return Array.from({ length: 6 }, (_, index) => {
    const date = new Date();
    date.setDate(date.getDate() - index);
    return localDateString(date);
  });
}

// Rows that cannot be edited (older than the edit window, or a view-only key) are
// drawn as plain text: far lighter than disabled inputs, so scrolling stays smooth.
function readOnlyCell(kind, text) {
  return `<span class="cell-text cell-${kind}">${escapeHtml(text)}</span>`;
}

function renderCell(row, column, amountFields = AMOUNT_FIELDS) {
  const value = row[column.field] ?? '';
  const ledger = amountFields === RECEIVING_AMOUNT_FIELDS ? 'received' : 'expenses';
  const editable = canEdit(ledger) && !isRowLocked(row, 'entry_date');
  if (!editable) {
    if (column.kind === 'total') return readOnlyCell('total', formatBlankIfZero(calculateTotal(row, amountFields)));
    if (column.kind === 'select') return readOnlyCell('select', value || 'Cash');
    if (column.kind === 'date') return readOnlyCell('date', formatDmy(value || localDateString()));
    if (column.kind === 'amount') return readOnlyCell('amount', value !== '' && value != null && Number(value) === 0 ? '' : String(value));
    const trnWhy = column.field === 'trn_number' && trnKey(value) ? trnWarning(row) : '';
    if (trnWhy) return `<span class="cell-text trn-diff" data-trn-cell title="${escapeHtml(trnWhy)}">${escapeHtml(value)}</span>`;
    return readOnlyCell('text', String(value) || (column.field === 'trn_number' ? '---' : ''));
  }
  const disabled = '';
  if (column.kind === 'total') {
    return `<input class="cell-input total-cell" type="text" value="${formatBlankIfZero(calculateTotal(row, amountFields))}" readonly tabindex="-1" aria-label="Calculated row total">`;
  }
  if (column.kind === 'select') {
    return `<select class="cell-input" data-field="${column.field}" ${disabled} aria-label="${column.label}">${typeOptionsHtml(ledger, value)}</select>`;
  }
  if (column.kind === 'date') {
    return `<input class="cell-input" type="date" list="recentDates" data-field="${column.field}" value="${escapeHtml(value || localDateString())}" ${disabled} aria-label="${column.label}">`;
  }
  if (column.kind === 'amount') {
    const shown = value !== '' && value != null && Number(value) === 0 ? '' : value;
    return `<input class="cell-input amount-cell" type="number" inputmode="decimal" step="0.01" data-field="${column.field}" value="${escapeHtml(shown)}" ${disabled} aria-label="${column.label}">`;
  }
  const placeholder = column.field === 'trn_number' ? '---' : '';
  const trnWhy = column.field === 'trn_number' && trnKey(value) ? trnWarning(row) : '';
  return `<input class="cell-input${trnWhy ? ' trn-diff' : ''}"${trnWhy ? ` title="${escapeHtml(trnWhy)}"` : ''} type="text" maxlength="120" data-field="${column.field}" value="${escapeHtml(value)}" placeholder="${placeholder}" ${disabled} aria-label="${column.label}">`;
}

function buildReceivingTableHeader() {
  receivedHeaderRow.innerHTML = '';
  RECEIVING_COLUMNS.forEach(column => {
    const th = document.createElement('th');
    th.textContent = column.label;
    th.style.width = `${column.width}px`;
    th.style.minWidth = `${column.width}px`;
    if (column.kind === 'date') th.classList.add('date-cell');
    receivedHeaderRow.appendChild(th);
  });
  paintColumnFilters('received');
  bindColumnFilters('received');
}

// v129: the day as “28 Dec 2026”; the date field below it shows while the date is edited
function cashDateLabel(value) {
  return `<span class="cell-text cell-date cv-day"><svg class="cv-i" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5.5" width="16" height="14.5" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/></svg>${escapeHtml(formatDateLabel(value || localDateString()))}</span>`;
}

// v129: order of the days, newest on top unless the user chose otherwise (kept on this device)
const CASH_SORT_KEY = 'expense-vault:cash-sort';
let cashSort = 'desc';
try { if (localStorage.getItem(CASH_SORT_KEY) === 'asc') cashSort = 'asc'; } catch (_) { /* storage blocked */ }
function sortCashCounts() {
  const way = cashSort === 'asc' ? 1 : -1;
  cashCounts.sort((a, b) => way * String(a.count_date).localeCompare(String(b.count_date)));
}
function showCashRow(row) {
  const index = cashCounts.indexOf(row);
  if (index >= 0) cashSheet.scrollToRow(index);
  return index;
}
function paintCashDays() {
  el('cashSort').value = cashSort;
  el('cashSort').closest('.cv-sort').classList.toggle('is-asc', cashSort === 'asc');
  const days = cashCounts.map(row => row.count_date).filter(Boolean), key = days.join();
  const list = el('cashGoTo');
  if (list._key !== key) { list._key = key; list.innerHTML = PCRAed.mark(days.map(day => `<option value="${escapeHtml(day)}">${escapeHtml(formatDateLabel(day))}</option>`).join('')); }
  list.value = workDate();
  if (list.selectedIndex < 0) list.value = '';
}

function renderCashCountCell(row, column) {
  const value = row[column.field] ?? '';
  if (!canEdit('cash_vault') || isRowLocked(row, 'count_date')) {
    if (column.kind === 'total') return readOnlyCell('total', formatCashMoney(calculateCashCountCents(row) / 100));
    if (column.kind === 'date') return cashDateLabel(value);
    return readOnlyCell('quantity', String(value));
  }
  const disabled = '';
  if (column.kind === 'total') {
    return `<input class="cell-input total-cell cash-row-total" type="text" value="${formatCashMoney(calculateCashCountCents(row) / 100)}" readonly tabindex="-1" aria-label="Calculated cash count total">`;
  }
  if (column.kind === 'date') {
    return `${cashDateLabel(value)}<input class="cell-input cash-date-cell" type="date" list="cashRecentDates" data-field="${column.field}" value="${escapeHtml(value || localDateString())}" ${disabled} aria-label="Count date">`;
  }
  return `<input class="cell-input quantity-cell" type="number" inputmode="numeric" min="0" max="2147483647" step="1" data-field="${column.field}" value="${escapeHtml(value)}" ${disabled} aria-label="Number of ${column.label} ${+column.label >= 5 ? 'notes' : 'coins'}">`;
}

function updateCashCountToolbar() {
  updateSyncIndicatorSoon();
  cashAddButton.disabled = !canAdd('cash_vault');
  paintAddDay();
  updateDeleteButton('cash');
  setText(el('cashVaultPermissionNote'), accessNoteText('cash_vault'));
}

function updateCashCountedSummary() {
  const selectedDate = workDate();
  const row = cashCounts.find(item => item.count_date === selectedDate);
  const cents = row ? calculateCashCountCents(row) : 0;
  setMoney(el('cashCountedValue'), row ? formatCashMoney(cents / 100) : '—');
  const countedNote = row ? `Physical notes and coins counted on ${formatDateLabel(selectedDate)}` : `No physical count for ${formatDateLabel(selectedDate)}`;
  setText(el('cashCountedNote'), countedNote);
  el('cashCountedBox').title = countedNote;
  updateCashReconciliation(row, cents);
}

// Recalculated on every keystroke from the figures on screen (no save needed).
// All arithmetic is in whole fils (cents) so the difference is never off by rounding.
function updateCashReconciliation(row, countedCents) {
  const banner = el('cashReconciliationBanner');
  let state = 'needs-count';
  let title;
  let value = '';
  let note;
  let ratio = null;   // how much of the two figures agrees, 0 … 1

  if (cashAvailableCents == null) {
    state = cashSummaryError ? 'is-error' : 'is-loading';
    title = cashSummaryError ? 'Cash balance unavailable' : 'Calculating cash position…';
    note = cashSummaryError ? 'The ledger balance could not be loaded.' : 'Loading the ledger balance for the selected date.';
  } else if (!row) {
    title = 'Physical cash count required';
    note = 'Enter the selected date’s notes and coins below to compare them with Available Cash.';
  } else {
    const differenceCents = countedCents - cashAvailableCents;
    if (differenceCents === 0) {
      state = 'variance-match';
      title = 'Cash balanced';
      value = formatCashMoney(0);
      note = 'Available Cash and Cash Counted match for the selected date.';
      ratio = 1;
    } else {
      state = 'variance-alert';
      title = 'Cash discrepancy';
      value = `${differenceCents > 0 ? '+' : '−'}${formatCashMoney(Math.abs(differenceCents) / 100)}`;
      note = `${differenceCents > 0 ? 'Physical cash is higher than the ledger' : 'Physical cash is lower than the ledger'}: the difference between Counted and Available.`;
      const low = Math.min(countedCents, cashAvailableCents), high = Math.max(countedCents, cashAvailableCents);
      ratio = high > 0 && low > 0 ? low / high : 0;
    }
  }

  if (banner.dataset.state !== state) {
    banner.classList.remove('variance-alert', 'variance-match', 'needs-count', 'is-loading', 'is-error');
    banner.classList.add(state);
    banner.dataset.state = state;
    el('vaultCard').dataset.state = state;
  }
  banner.title = note;
  setText(el('cashReconciliationTitle'), title);
  setMoney(el('cashVarianceValue'), value);
  setText(el('cashVarianceNote'), note);
  const chip = el('cashDiffChip');
  chip.className = `cv-chip ${state}`;
  PCRAed.put(chip, state === 'variance-match' ? 'Balanced' : state === 'variance-alert' ? `AED ${value}` : state === 'needs-count' ? 'No count yet' : '');
  // never rounded up to 100 % while there is a difference
  const percent = ratio == null ? null : Math.floor(ratio * 1000 + 1e-9) / 10;
  setText(el('cashRingValue'), percent == null ? '—' : `${percent.toFixed(percent === 100 || percent === 0 ? 0 : 1)}%`);
  setText(el('cashRingLabel'), ratio == null ? (state === 'needs-count' ? 'Not counted' : '') : 'Reconciled');
  el('cashRing').setAttribute('aria-label', percent == null ? title : `${percent}% reconciled`);
  vaultCard.set({ ratio, state, key: `${workDate()}|${cashAvailableCents}|${countedCents}` });
}

// Classes shared by every sheet row. Zebra striping is by model index (not
// :nth-child) because only the visible rows are rendered.
function rowClassName(row, rowIndex, selectedId, dateField) {
  let className = rowIndex % 2 ? 'zebra' : '';
  if (row.clientId === selectedId) className += ' selected';
  if (row._dirty) className += ' dirty-row';
  if (isRowLocked(row, dateField)) className += ' locked-row';
  if (row.clientId === draggingClientId) className += ' row-dragging';
  return className.trim();
}

function buildCashCountRow(row, rowIndex) {
  const tr = document.createElement('tr');
  tr.dataset.clientId = row.clientId;
  tr.dataset.rowIndex = String(rowIndex);
  tr.className = rowClassName(row, rowIndex, selectedCashClientId, 'count_date');
  if (row.count_date === workDate()) tr.classList.add('cash-current-date');
  tr.innerHTML = PCRAed.mark(CASH_COUNT_COLUMNS.map((column, colIndex) => `<td data-row-index="${rowIndex}" data-col-index="${colIndex}">${renderCashCountCell(row, column)}</td>`).join(''));
  return tr;
}

function renderCashCounts() {
  scheduleLocalPersist();
  resetSheetSelection(el('cashCountTable'));
  cashSheet.refresh();
  setText(el('cashVaultDateCount'), `${cashCounts.length} ${cashCounts.length === 1 ? 'record' : 'records'}`);
  paintCashDays();
  updateCashCountedSummary();
  updateCashCountToolbar();
}

function selectCashCountRow(clientId) {
  selectedCashClientId = clientId;
  const row = cashCounts.find(item => item.clientId === clientId);
  if (row?.count_date && el('cashAsOfDate').value !== row.count_date && row.count_date <= localDateString()) setWorkDate(row.count_date);
  const selectedDate = workDate();
  cashTableBody.querySelectorAll('tr[data-client-id]').forEach(tr => {
    tr.classList.toggle('selected', tr.dataset.clientId === clientId);
    const model = cashCounts[Number(tr.dataset.rowIndex)];
    tr.classList.toggle('cash-current-date', model?.count_date === selectedDate);
  });
  updateCashCountedSummary();
  updateCashCountToolbar();
}

// v121: a question / a warning in the app's own window. list: short lines shown under the text.
function askBox(title, text, ok = 'OK', { list = [], cancel = 'Cancel', other = '' } = {}) {   // other: a third button, answers 'other'
  return new Promise(resolve => {
    const box = document.createElement('dialog');
    box.className = 'dpr-confirm';
    box.innerHTML = PCRAed.mark(`<form method="dialog"><h3>${PCRAed.mark(escapeHtml(title))}</h3><p>${PCRAed.mark(escapeHtml(text))}</p>${list.length ? `<ul class="ask-list">${list.slice(0, 12).map(line => `<li>${PCRAed.mark(escapeHtml(line))}</li>`).join('')}${list.length > 12 ? `<li>… and ${list.length - 12} more</li>` : ''}</ul>` : ''}<div class="dpr-confirm-actions">${cancel ? `<button type="submit" value="no" class="sp-btn" ${ok ? 'autofocus' : ''}>${escapeHtml(cancel)}</button>` : ''}${other ? `<button type="submit" value="other" class="sp-btn">${escapeHtml(other)}</button>` : ''}<button type="submit" value="yes" class="sp-btn sp-btn-primary" ${cancel ? '' : 'autofocus'}>${escapeHtml(ok)}</button></div></form>`);
    (document.querySelector('.cc-root.cc-workspace') || document.body).appendChild(box);
    box.addEventListener('close', () => { resolve(other && box.returnValue === 'other' ? 'other' : box.returnValue === 'yes'); box.remove(); });
    box.showModal();
  });
}

// The date of a count: never a date that has a count already; a saved count is moved only after a confirmation.
async function changeCashCountDate(row, input) {
  const next = input.value, now = row.count_date;
  if (next === now) return;
  input.value = now;
  if (!next) return;
  if (next < '2015-01-01') { showToast(`${formatDmy(next)} is not a valid day for a cash count.`, true); return; }
  if (next > localDateString()) { showToast(`${formatDateLabel(next)} is in the future. A cash count can only be for today or a past day.`, true); return; }
  if (cashCounts.some(item => item !== row && item.count_date === next)) {
    await askBox(`${formatDmy(next)} already has a count`, `Each date can have only one count, so this count stays on ${formatDmy(now)}. Edit the count of ${formatDmy(next)} instead, or use “Check dates” when dates are mixed up.`, 'OK', { cancel: '' });
    return;
  }
  if (!isBlankCashRow(row) && !(await askBox('Change the date of this count?', `The count of AED ${formatCashMoney(calculateCashCountCents(row) / 100)} moves from ${formatDmy(now)} to ${formatDmy(next)}. ${formatDmy(now)} will have no count.`, 'Change the date'))) return;
  if (!cashCounts.includes(row) || cashCounts.some(item => item !== row && item.count_date === next)) return;
  row.count_date = next;
  row._dirty = true;
  if (row.clientId === selectedCashClientId) setWorkDate(next);
  sortCashCounts();
  renderCashCounts();
  showCashRow(row);
  setCashVaultStatus(UNSYNCED_TEXT, 'dirty');
  scheduleAutosave('cash');
}

// What a paste into the daily counts would do to dates and saved counts (looked at before anything is changed).
function checkCashPaste(columns, list, matrix, startRow, startCol) {
  const dates = list.map(row => row.count_date), moved = [], over = [], pastedRows = new Set();
  matrix.forEach((values, r) => {
    const at = startRow + r, row = list[at]; let touched = false;
    if (!row) dates[at] = dates[at] ?? null;
    values.forEach((raw, c) => {
      const column = columns[startCol + c], value = String(raw ?? '').trim();
      if (column?.kind === 'date') {
        const day = normalizePastedDate(value);
        if (!day || day === dates[at]) return;
        if (row && !isBlankCashRow(row)) moved.push(`${formatDmy(row.count_date)} → ${formatDmy(day)}`);
        dates[at] = day; pastedRows.add(at);
      } else if (column?.kind === 'quantity' && row?.id && /^\d*$/.test(value.replace(/,/g, '')) && Number(value.replace(/,/g, '')) !== Number(row[column.field] || 0)) touched = true;
    });
    if (touched && calculateCashCountCents(row)) over.push(`${formatDmy(row.count_date)} · AED ${formatCashMoney(calculateCashCountCents(row) / 100)}`);
  });
  const seen = new Map(); dates.forEach((day, i) => { if (day) seen.set(day, [...(seen.get(day) || []), i]); });
  const ahead = [...pastedRows].map(at => dates[at]).filter(day => day > localDateString()).map(day => formatDmy(day));
  const twice = [...seen].filter(([, at]) => at.length > 1 && at.some(i => pastedRows.has(i))).map(([day]) => formatDmy(day));
  return { twice, moved, over, ahead };
}

function handleCashCountInput(event) {
  const fieldInput = event.target.closest('[data-field]');
  if (!fieldInput) return;
  const tr = fieldInput.closest('tr[data-client-id]');
  if (!tr) return;
  const row = cashCounts.find(item => item.clientId === tr.dataset.clientId);
  if (!row) return;
  const field = fieldInput.dataset.field;
  const nextValue = fieldInput.value;
  if (isRowLocked(row, 'count_date')) { fieldInput.value = row[field] ?? ''; warnLockedEdit(); return; }
  if (field === 'count_date') { if (event.type === 'change') changeCashCountDate(row, fieldInput); return; }
  row[field] = nextValue;
  row._dirty = true;
  tr.classList.add('dirty-row');
  setCashVaultStatus(UNSYNCED_TEXT, 'dirty');
  const totalInput = tr.querySelector('.cash-row-total');
  if (totalInput) totalInput.value = formatCashMoney(calculateCashCountCents(row) / 100);
  // Instant: Cash Counted and the difference follow every keystroke.
  updateCashCountedSummary();
  tr.classList.toggle('cash-current-date', row.count_date === workDate());
  updateCashCountToolbar();
  scheduleAutosave('cash');
}

function getCashCountPayload(row) {
  const payload = { count_date: row.count_date };
  if (!payload.count_date || !/^\d{4}-\d{2}-\d{2}$/.test(payload.count_date)) {
    throw new Error('Please choose a valid date for this cash count.');
  }
  CASH_QUANTITY_FIELDS.forEach(field => {
    const raw = row[field];
    const quantity = raw === '' || raw == null ? 0 : Number(raw);
    if (!Number.isSafeInteger(quantity) || quantity < 0 || quantity > 2147483647) {
      const label = CASH_DENOMINATIONS.find(item => item.field === field)?.label || field;
      throw new Error(`The quantity for ${label} must be a whole number of 0 or more.`);
    }
    payload[field] = quantity;
  });
  return payload;
}

function setCashSummaryCaption(selectedDate, ready) {
  el('cashAvailableBox').title = `As of ${formatDateLabel(selectedDate)}: cash received − cash expenses − staff balance`;
  setText(el('cashBalanceCaption'), ready
    ? `As of ${formatDateLabel(selectedDate)} · Received − Expenses − Staff balance`
    : `As of ${formatDateLabel(selectedDate)} · Cash ledger minus staff balances`);
}

// Paints Available Cash and its parts from the database summary plus every local
// change (saved or still saving), then the reconciliation. Runs on each keystroke.
function renderCashPosition() {
  cashPositionFrame = 0;
  const selectedDate = workDate();
  const position = computeCashPosition(selectedDate);
  const balanceValue = el('cashBalanceValue');
  if (!position) {
    cashAvailableCents = null;
    cashAvailableBalance = null;
    if (cashSummaryError) {
      setText(balanceValue, 'Unavailable');
      ['cashReceivedValue', 'cashExpensesValue', 'cashPeopleAdjustmentValue'].forEach(id => setText(el(id), '—'));
    } else {
      setText(balanceValue, '…');
    }
    balanceValue.classList.remove('negative');
    setCashSummaryCaption(selectedDate, false);
    updateCashCountedSummary();
    return;
  }
  cashAvailableCents = position.available;
  cashAvailableBalance = position.available / 100;
  setMoney(el('cashReceivedValue'), formatCashMoney(position.received / 100));
  setMoney(el('cashExpensesValue'), formatCashMoney(position.expense / 100));
  const people = el('cashPeopleAdjustmentValue');
  setMoney(people, formatSignedCashAdjustment(position.people / 100));
  people.classList.toggle('person-positive', position.people > 0);
  people.classList.toggle('person-negative', position.people < 0);
  setMoney(balanceValue, formatCashMoney(position.available / 100));
  balanceValue.style.setProperty('--n', Math.max(8, balanceValue.textContent.length - 2));   // long amounts get smaller, never cut
  balanceValue.classList.toggle('negative', position.available < 0);
  setCashSummaryCaption(selectedDate, true);
  updateCashCountedSummary();
}

function scheduleCashPositionRender() {
  if (cashPositionFrame) return;
  cashPositionFrame = requestAnimationFrame(renderCashPosition);
}

function scheduleSummaryRefresh(delay = 1200) {
  clearTimeout(summaryRefreshTimer);
  summaryRefreshTimer = setTimeout(() => { summaryRefreshTimer = null; refreshCashSummary(); }, delay);
}

// Fetches the database summary for the working date. It runs in the same queue as the
// ledger writes, so it reflects exactly the writes recorded before it (ledgerVersion).
async function refreshCashSummary() {
  if (!currentUser || !canView('cash_vault')) return;
  const selectedDate = workDate();
  const requestId = ++cashSummaryRequestId;
  renderCashPosition();
  const { data, error, version } = await runLedgerTask(async () => {
    const issuedAt = ledgerVersion;
    const response = await supabase.rpc('get_cash_vault_summary', { p_as_of: selectedDate });
    return { ...response, version: issuedAt };
  });
  if (!currentUser) return;
  if (error) {
    if (requestId !== cashSummaryRequestId) return;
    cashSummaryCache.delete(selectedDate);
    cashSummaryError = error;
    renderCashPosition();
    showToast(`Unable to calculate cash balance: ${explainLedgerError(error)}.`, true);
    return;
  }
  const summary = Array.isArray(data) ? data[0] : data;
  const receivedCents = toCents(summary?.received_cash ?? 0);
  const expenseCents = toCents(summary?.expense_cash ?? 0);
  cashSummaryCache.delete(selectedDate);
  cashSummaryCache.set(selectedDate, {
    version,
    receivedCents,
    expenseCents,
    peopleGivenCents: toCents(summary?.person_cash_given ?? 0),
    peopleReceivedCents: toCents(summary?.person_cash_received ?? 0)
  });
  while (cashSummaryCache.size > 12) cashSummaryCache.delete(cashSummaryCache.keys().next().value);
  pruneLedgerCommits();
  if (requestId !== cashSummaryRequestId && selectedDate !== workDate()) return;
  cashSummaryError = null;
  renderCashPosition();
}

// Staff Balance entries change the people part of every later date.
function invalidateCashSummaries() {
  cashSummaryCache.clear();
  pruneLedgerCommits();
}

// ---- Daily counts: one count per date -------------------------------------------------
// v121: changes kept on this device that would put two counts on one date can never be saved. They are set
// aside (not deleted) and the saved counts are shown; "Check dates" compares both and corrects the dates.
const cashAsideKey = () => `${pendingStorageKey()}:cash-aside`;
function readCashAside() {
  try { const v = JSON.parse(localStorage.getItem(cashAsideKey()) || 'null'); return Array.isArray(v?.rows) ? v.rows : []; } catch (_) { return []; }
}
function setAsideCashConflicts(list) {
  const store = readPendingStore(), kept = store?.cash;
  if (!Array.isArray(kept) || !kept.length) return;
  const saved = new Map(list.map(row => [row.id, row])), owner = new Map(list.map(row => [row.count_date, row.id])), seen = new Set();
  const clash = kept.some(item => {
    if (!item || (item.id && !saved.has(item.id))) return false;
    const day = item.count_date, moved = !item.id || saved.get(item.id).count_date !== day, twice = seen.has(day); seen.add(day);
    return twice || !/^\d{4}-\d{2}-\d{2}$/.test(day || '') || day < '2015-01-01' || (moved && owner.has(day) && owner.get(day) !== item.id);
  });
  if (!clash) return;
  try {
    localStorage.setItem(cashAsideKey(), JSON.stringify({ at: Date.now(), rows: kept }));
    localStorage.setItem(pendingStorageKey(), JSON.stringify({ ...store, cash: [] }));
  } catch (_) { /* storage blocked: nothing is moved */ }
}
function paintCashNote(state = null) {
  const box = el('cashDatesNote'), n = readCashAside().length;
  if (!box) return;
  const unsaved = cashCounts.filter(row => row._dirty && row._clash).length;
  box.classList.toggle('done', Boolean(state?.changed));
  if (state?.changed) {
    box.innerHTML = PCRAed.mark(`<div><b>${state.undone ? 'The last correction was undone.' : `${state.changed} daily count${state.changed === 1 ? '' : 's'} corrected.`}</b> <span>Check the list below.</span></div>${state.undo ? '<button type="button" class="button" data-cash-note="undo">Undo</button>' : ''}`);
  } else if (n || unsaved) {
    box.innerHTML = PCRAed.mark(`<div><b>${n || unsaved} change${(n || unsaved) === 1 ? '' : 's'} to the daily counts could not be saved</b> <span>because two counts would be on the same date. ${n ? 'The list below shows the counts saved in the database.' : ''} PRS can suggest the right date for each count.</span></div><button type="button" class="button button-primary" data-cash-note="check">Check dates</button>`);
  } else { box.hidden = true; box.innerHTML = ''; return; }
  box.hidden = false;
}

async function reloadCashCountRows() {
  const data = await fetchAllRows('cash_vault_counts', ['count_date', 'id']);

  persistPendingLocally();
  cashCounts = (data || []).map(record => ({
    ...record,
    clientId: record.id,
    _dirty: false,
    _isNew: false
  }));
  setAsideCashConflicts(cashCounts);
  mergePendingFromStorage('cash', cashCounts);
  sortCashCounts();
  if (!cashCounts.some(row => row.clientId === selectedCashClientId)) selectedCashClientId = null;
  renderCashCounts();
  paintCashNote();
  return cashCounts;
}

async function loadCashVault() {
  if (!currentUser || cashVaultLoading || !canView('cash_vault')) return;
  cashVaultLoading = true;
  cashAddButton.disabled = true;
  setCashVaultStatus('Loading daily cash counts…');
  if (!el('cashAsOfDate').value) el('cashAsOfDate').value = defaultWorkDate();
  syncCashDateControls();
  // The balance and the counts load at the same time.
  refreshCashSummary();

  try {
    await reloadCashCountRows();
    if (cashSort === 'asc') scrollSheetToBottom(el('cashCountTable'));
    cashVaultLoaded = true;
    if (!workDateChosen && workDate() !== defaultWorkDate()) setWorkDate(defaultWorkDate(), { auto: true });
    paintAddDay();
    announceRestoredChanges();
    cashVaultLoading = false;
    cashAddButton.disabled = !canAdd('cash_vault');
    const hasDirty = cashCounts.some(row => row._dirty && !isBlankCashRow(row));
    setCashVaultStatus(hasDirty ? UNSYNCED_TEXT : 'All changes saved', hasDirty ? 'dirty' : 'normal');
    updateSyncIndicatorSoon();
  } catch (error) {
    cashVaultLoading = false;
    cashAddButton.disabled = !canAdd('cash_vault');
    setCashVaultStatus('Could not load cash counts', 'error');
    showToast(`Unable to load Cash Vault counts: ${explainLedgerError(error)}.`, true);
  }
}

async function saveCashCountChanges() {
  const none = { saved: 0, failures: [] };
  if (!canEdit('cash_vault') || saveState.cash) return none;
  const dirtyRows = cashCounts.filter(row => row._dirty && !isBlankCashRow(row));
  if (!dirtyRows.length) { updateCashCountToolbar(); return none; }
  saveState.cash = true;
  setCashVaultStatus('Saving…', 'dirty');
  let saved = 0;
  const failures = [];

  await runLedgerTask(async () => {
    for (const row of dirtyRows) {
      if (!cashCounts.includes(row)) continue; // deleted while waiting
      try {
        const payload = getCashCountPayload(row);
        const before = JSON.stringify(payload);
        let result;
        if (row.id) {
          // Optimistic lock: a stale browser tab cannot overwrite a newer change.
          result = await supabase.from('cash_vault_counts')
            .update(payload)
            .eq('id', row.id)
            .eq('updated_at', row.updated_at)
            .select('*')
            .maybeSingle();
        } else {
          result = await supabase.from('cash_vault_counts').insert(payload).select('*').single();
        }
        if (result.error) {
          if (result.error.code === '23505') {
            row._clash = true;
            throw new Error('A cash count already exists for this date. Edit the existing date row instead.');
          }
          throw result.error;
        }
        if (!result.data) {
          throw new Error('This cash count was changed by another user or browser session after you opened it. Your changes were not saved. Refresh the page, load the latest count, and reapply your correction.');
        }
        Object.assign(row, { id: result.data.id, created_at: result.data.created_at, updated_at: result.data.updated_at, _isNew: false });
        let after = null;
        try { after = JSON.stringify(getCashCountPayload(row)); } catch (_) { /* keep dirty */ }
        row._dirty = after !== before;
        cashTableBody.querySelector(`tr[data-client-id="${CSS.escape(row.clientId)}"]`)?.classList.toggle('dirty-row', row._dirty);
        saved++;
      } catch (error) {
        failures.push(error.message || 'Unknown save error');
        row._dirty = true;
      }
    }
  });

  saveState.cash = false;
  if (cashCounts.some(row => row._dirty && row._clash)) paintCashNote();
  updateCashCountToolbar();
  updateCashCountedSummary();
  if (failures.length) {
    setCashVaultStatus(`${saved} saved · ${failures.length} not saved yet`, 'error');
  } else if (cashCounts.some(row => row._dirty && !isBlankCashRow(row))) {
    setCashVaultStatus(UNSYNCED_TEXT, 'dirty');
    requestSync();
  } else {
    setCashVaultStatus('All changes saved');
  }
  return { saved, failures };
}


// ---------------------------------------------------------------------------
// Staff Balance panel (list → add amount / add new → history)
// ---------------------------------------------------------------------------
const staffState = { view: 'list', mode: 'add', person: null, returnView: 'list', formBalance: 0 };

function showStaffView(view) {
  staffState.view = view;
  [['list', 'staffViewList'], ['form', 'staffViewForm'], ['history', 'staffViewHistory']].forEach(([name, id]) => {
    el(id).classList.toggle('hidden', name !== view);
  });
  el('cashPeopleDialog').querySelector('.sp-body').scrollTop = 0;
}

// v133: icon and colour of a staff member or company (cc.people_look, SQL_096); without the update everyone has a fitting default
let staffLooks = {};
const staffLook = person => lookOf(staffLooks[person?.person_id], person?.person_name, Math.max(0, cashPeople.findIndex(item => item.person_id === person?.person_id)));
async function loadStaffLooks() {
  staffLooks = await callApi('cc_staff_looks', {}) || {};
}

function staffAmountClass(value) {
  return value > 0.0001 ? 'person-positive' : value < -0.0001 ? 'person-negative' : 'person-zero';
}

function staffAmountHtml(value) {
  const n = Number(value || 0);
  return `${escapeHtml(formatSignedCashAdjustment(n))}<small>${PCRAed.SYM}</small>`;
}

function paintStaffDate() { el('cashPeopleDateText').textContent = formatDateLabel(cashPeopleViewDate); }

function renderCashPeopleData() {
  const count = cashPeople.length;
  const net = cashPeople.reduce((sum, person) => sum + Number(person.amount || 0), 0);
  el('cashPeopleCount').textContent = `${count} staff`;
  const chip = el('staffNetChip');
  PCRAed.put(chip.querySelector('strong'), `AED ${formatSignedCashAdjustment(net)}`);
  chip.className = `sb-net ${staffAmountClass(net)}`;
  paintStaffDate();
  el('staffAddNewButton').classList.toggle('hidden', !canEdit('cash_vault'));

  const list = el('cashPeopleBalanceList');
  if (!count) {
    list.innerHTML = PCRAed.mark(`<p class="muted sp-empty">No staff balances on or before ${escapeHtml(formatDmy(cashPeopleViewDate))}.${canEdit('cash_vault') ? ' Use “Add New” to add a staff member.' : ''}</p>`);
    return;
  }
  const words = el('staffSearch').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = cashPeople.filter(person => words.every(word => String(person.person_name).toLowerCase().includes(word)));
  if (!shown.length) { list.innerHTML = '<p class="muted sp-empty">Nobody with this name.</p>'; return; }
  list.innerHTML = PCRAed.mark(shown.map(person => {
    const balance = Number(person.amount || 0);
    const id = escapeHtml(person.person_id), name = escapeHtml(person.person_name);
    return `<article class="sb-tile">
      <button class="sb-main" type="button" data-staff-action="history" data-person-id="${id}" title="View history">
        ${staffAvatar(staffLook(person))}
        <span class="sb-name">${name}</span>
        <span class="sb-amt ${staffAmountClass(balance)}">${staffAmountHtml(balance)}</span>
        <span class="sb-last"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M8 3v4M16 3v4M4 10h16"/></svg>Last entry ${escapeHtml(formatDateLabel(person.effective_date))}</span>
      </button>
      ${canEdit('cash_vault') ? `<button class="sb-plus" type="button" data-staff-action="add" data-person-id="${id}" title="Add amount" aria-label="Add amount for ${name}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5.5v13M5.5 12h13"/></svg></button>` : ''}
    </article>`;
  }).join(''));
}

async function loadCashPeopleData({ force = false } = {}) {
  if (!currentUser) return;
  if (cashPeopleLoading && cashPeopleLoadPromise) {
    if (!force) return cashPeopleLoadPromise;
    await cashPeopleLoadPromise;
  }

  cashPeopleLoading = true;
  if (!cashPeopleViewDate) cashPeopleViewDate = el('cashAsOfDate').value || localDateString();
  paintStaffDate();
  el('cashPeopleBalanceList').innerHTML = PCRAed.mark('<span class="sb-tile sb-sk" aria-hidden="true"><i class="skeleton"></i><i class="skeleton"></i><i class="skeleton"></i><i class="skeleton"></i></span>'.repeat(9));
  cashPeopleLoadPromise = (async () => {
    try {
      const [{ data, error }] = await Promise.all([supabase.rpc('get_person_balances_as_of', { p_as_of: cashPeopleViewDate }), loadStaffLooks().catch(() => {})]);
      if (error) throw error;
      cashPeople = (data || []).slice().sort((a, b) => String(a.person_name).localeCompare(String(b.person_name)));
      renderCashPeopleData();
    } catch (error) {
      el('cashPeopleBalanceList').innerHTML = PCRAed.mark(`<p class="form-message">${escapeHtml(error.message || 'Unable to load staff balances.')}</p>`);
      showToast(`Unable to load Staff Balance: ${explainLedgerError(error)}.`, true);
    }
  })();

  try {
    await cashPeopleLoadPromise;
  } finally {
    cashPeopleLoading = false;
    cashPeopleLoadPromise = null;
  }
}

function openCashPeoplePanel() {
  cashPeopleViewDate = el('cashAsOfDate').value || localDateString();
  el('cashPeopleViewDate').value = cashPeopleViewDate;
  el('staffSearch').value = '';
  showStaffView('list');
  el('cashPeopleDialog').showModal();
  if (window.matchMedia('(hover: hover)').matches) el('staffSearch').focus(); else el('closeCashPeoplePanel').focus();
  loadCashPeopleData();
}

function parseSignedPersonAmount(rawValue) {
  const raw = String(rawValue ?? '').trim().replace(/[−–]/g, '-').replace(/,/g, '');
  if (!raw) throw new Error('Enter an amount. Use + to add or - to subtract.');
  if (!/^[+-]?(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(raw)) {
    throw new Error('Enter a valid amount with no more than two decimal places.');
  }
  const amount = Number(raw);
  if (!Number.isFinite(amount) || Math.abs(amount) > 99999999999999.99) {
    throw new Error('The amount is outside the supported range.');
  }
  return Number(amount.toFixed(2));
}

function setStaffFormMessage(text, ok = false) {
  const node = el('staffFormMessage');
  node.textContent = text;
  node.classList.toggle('ok', ok);
}

function updateStaffPreview() {
  const preview = el('staffPreview');
  const raw = el('staffAmount').value.trim();
  let amount = null;
  try { amount = raw ? parseSignedPersonAmount(raw) : null; } catch { amount = null; }
  if (amount === null || staffState.mode !== 'add') { preview.classList.add('hidden'); return; }
  const next = Number(staffState.formBalance || 0) + amount;
  preview.classList.remove('hidden');
  preview.innerHTML = PCRAed.mark(`New balance on ${escapeHtml(formatDmy(el('staffDate').value))} <strong class="${staffAmountClass(next)}">${staffAmountHtml(next)}</strong>`);
}

async function refreshStaffFormBalance() {
  if (staffState.mode !== 'add' || !staffState.person) return;
  const date = el('staffDate').value;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
  const personId = staffState.person.person_id;
  const { data, error } = await supabase.rpc('get_person_balances_as_of', { p_as_of: date });
  if (error || staffState.person?.person_id !== personId || el('staffDate').value !== date) return;
  const match = (data || []).find(item => item.person_id === personId);
  staffState.formBalance = Number(match?.amount || 0);
  const node = el('staffCurrentBalance');
  node.innerHTML = PCRAed.mark(staffAmountHtml(staffState.formBalance));
  node.className = staffAmountClass(staffState.formBalance);
  updateStaffPreview();
}

// the icon in the form: chosen by hand, otherwise a fitting one for the name while it is typed
function paintStaffIcon(open) {
  const look = staffState.look, picker = el('staffIconPicker'), toggle = el('staffIconToggle');
  if (open !== undefined) picker.hidden = !open;
  el('staffIconNow').innerHTML = PCRAed.mark(staffAvatar(look, 'sa-m'));
  toggle.textContent = picker.hidden ? 'Change icon' : 'Done';
  toggle.setAttribute('aria-expanded', String(!picker.hidden));
  toggle.classList.toggle('hidden', staffState.mode === 'look');
  if (picker.hidden) return;
  const held = document.activeElement?.closest?.('#staffIconPicker [data-icon],#staffIconPicker [data-tone]');
  const key = held ? (held.dataset.icon ? `[data-icon="${held.dataset.icon}"]` : `[data-tone="${held.dataset.tone}"]`) : '';
  picker.innerHTML = PCRAed.mark(iconPicker(look));
  if (key) picker.querySelector(key)?.focus();
}
async function saveStaffLook(personId, look) {
  staffLooks[personId] = await callApi('cc_staff_look_save', { p_person: personId, p_icon: look.icon, p_tone: look.tone }) || look;
}

function openStaffForm(mode, person = null, returnView = 'list', entry = null) {
  if (!canEdit('cash_vault')) { showToast('This access key is view-only. Staff Balance cannot be changed.', true); return; }
  staffState.mode = mode;
  staffState.person = person;
  staffState.returnView = returnView;
  staffState.formBalance = Number(person?.amount || 0);
  staffState.entry = entry;
  const isNew = mode === 'new';
  const isEdit = mode === 'edit';
  const isLook = mode === 'look';        // only the icon
  el('staffForm').reset();
  staffState.lookSet = false;
  staffState.look = isNew ? { icon: 'person', tone: STAFF_TONES[cashPeople.length % 4][0] } : staffLook(person);
  staffState.lookWas = JSON.stringify(staffState.look);
  document.querySelectorAll('#staffForm [data-entry]').forEach(node => node.classList.toggle('hidden', isLook));
  el('staffIconField').classList.toggle('hidden', mode === 'add');
  paintStaffIcon(isNew || isLook);
  el('staffNameField').classList.toggle('hidden', !isNew);
  el('staffCurrentBalanceRow').classList.toggle('hidden', isNew || isEdit || isLook);
  el('staffFormTitle').textContent = isLook ? 'Change icon' : isNew ? 'Add new' : isEdit ? 'Edit entry' : 'Add amount';
  el('staffFormSubtitle').textContent = isNew
    ? 'A staff member, a company or anything else. An opening amount is optional.'
    : person.person_name;
  PCRAed.put(el('staffAmountLabel'), isNew ? 'Opening amount (AED, optional)' : 'Amount (AED)');
  el('staffSaveButton').textContent = isLook ? 'Save icon' : isNew ? 'Add' : isEdit ? 'Save changes' : 'Save';
  const today = localDateString();
  const dateInput = el('staffDate');
  dateInput.removeAttribute('min');
  dateInput.max = today;
  dateInput.value = isEdit ? entry.txn_date : workDate();
  if (isEdit) {
    el('staffAmount').value = `${entry.amount > 0 ? '+' : ''}${Number(entry.amount).toFixed(2)}`;
    el('staffNote').value = entry.note || '';
  }
  const balanceNode = el('staffCurrentBalance');
  balanceNode.innerHTML = PCRAed.mark(staffAmountHtml(staffState.formBalance));
  balanceNode.className = staffAmountClass(staffState.formBalance);
  el('staffPreview').classList.add('hidden');
  setStaffFormMessage('');
  showStaffView('form');
  if (!isLook) (isNew ? el('staffName') : el('staffAmount')).focus();
  if (!isNew && !isEdit && !isLook) refreshStaffFormBalance();
}

function closeStaffForm() {
  if (staffState.returnView === 'history' && staffState.person) openStaffHistory(staffState.person.person_id);
  else showStaffView('list');
}

const staffLookError = error => (/could not find|does not exist|schema cache|not set up/i.test(error?.message || '') ? 'Run migrations/SQL_096.sql in Supabase first.' : error?.message || 'The icon could not be saved.');

async function submitStaffForm(event) {
  event.preventDefault();
  if (!canEdit('cash_vault')) return;
  const isNew = staffState.mode === 'new';
  const isEdit = staffState.mode === 'edit';
  setStaffFormMessage('');
  if (staffState.mode === 'look') {
    const button = el('staffSaveButton');
    button.disabled = true;
    try { await saveStaffLook(staffState.person.person_id, staffState.look); renderCashPeopleData(); showToast(`Icon of ${staffState.person.person_name} saved.`); closeStaffForm(); }
    catch (error) { setStaffFormMessage(staffLookError(error)); }
    finally { button.disabled = !canEdit('cash_vault'); }
    return;
  }

  let name = '';
  if (isNew) {
    name = el('staffName').value.trim();
    if (!name) { setStaffFormMessage('Enter the name.'); el('staffName').focus(); return; }
    if (name.length > 100) { setStaffFormMessage('The name must be 100 characters or fewer.'); el('staffName').focus(); return; }
  } else {
    name = staffState.person?.person_name || '';
  }

  let amount = 0;
  const rawAmount = el('staffAmount').value.trim();
  if (!(isNew && rawAmount === '')) {
    try { amount = parseSignedPersonAmount(rawAmount); } catch (error) {
      setStaffFormMessage(error.message); el('staffAmount').focus(); return;
    }
  }
  if (!isNew && !isEdit && amount === 0) {
    setStaffFormMessage('Enter an amount other than zero (use + to add, - to subtract).'); el('staffAmount').focus(); return;
  }

  const txnDate = el('staffDate').value;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(txnDate)) { setStaffFormMessage('Choose a valid date.'); return; }
  if (!isDateEditable(txnDate)) {
    setStaffFormMessage(`Editing is not allowed for older entries. Choose ${formatDmy(editCutoffDate())} or later (last ${EDIT_WINDOW_DAYS} days).`);
    return;
  }
  if (txnDate > localDateString()) { setStaffFormMessage('The date cannot be in the future.'); return; }

  const note = el('staffNote').value.trim();
  const button = el('staffSaveButton');
  button.disabled = true;
  try {
    const { data, error } = isEdit
      ? await supabase.rpc('update_staff_transaction', {
          p_id: staffState.entry.id,
          p_amount: amount,
          p_note: note,
          p_txn_date: txnDate
        })
      : await supabase.rpc('add_staff_transaction', {
          p_person_id: isNew ? null : staffState.person.person_id,
          p_person_name: name,
          p_amount: amount,
          p_note: note,
          p_txn_date: txnDate
        });
    if (error) throw error;
    if (!data) throw new Error('The entry could not be saved.');
    // the icon is saved apart: the entry above is safe even when this does not work
    if (isNew || (isEdit && JSON.stringify(staffState.look) !== staffState.lookWas)) {
      try { await saveStaffLook(isNew ? data : staffState.person.person_id, staffState.look); } catch (lookError) { showToast(`Saved, but not the icon: ${staffLookError(lookError)}`, true); }
    }

    if (txnDate > cashPeopleViewDate) {
      cashPeopleViewDate = txnDate;
      el('cashPeopleViewDate').value = txnDate;
    }
    showToast(isNew ? `${name} added to Staff Balance.` : isEdit ? `Entry updated for ${name}.` : `AED ${formatSignedCashAdjustment(amount)} saved for ${name} on ${formatDmy(txnDate)}.`);
    try {
      invalidateCashSummaries();
      await Promise.all([refreshCashSummary(), loadCashPeopleData({ force: true })]);
      setCashVaultStatus('Staff Balance saved · Available Cash refreshed · Cash Count unchanged');
    } catch (refreshError) {
      setCashVaultStatus('Staff Balance saved · refresh required', 'error');
      showToast(`Saved, but the screen could not refresh: ${refreshError.message || 'Refresh the page.'}`, true);
    }
    if (!isNew && (isEdit || staffState.returnView === 'history')) openStaffHistory(data);
    else showStaffView('list');
  } catch (error) {
    const text = explainLedgerError(error) || error.message || 'The entry could not be saved.';
    setStaffFormMessage(text);
    showToast(text, true);
  } finally {
    button.disabled = !canEdit('cash_vault');
  }
}

async function openStaffHistory(personId) {
  const person = cashPeople.find(item => item.person_id === personId) || staffState.person;
  if (!person) return;
  staffState.person = { ...person };
  el('staffHistoryName').textContent = person.person_name;
  el('staffHistoryIcon').innerHTML = PCRAed.mark(`${staffAvatar(staffLook(person), 'sa-m')}${canEdit('cash_vault') ? '<i><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3z"/></svg></i>' : ''}`);
  el('staffHistoryIcon').disabled = !canEdit('cash_vault');
  el('staffHistorySub').textContent = 'Loading history…';
  el('staffHistoryList').innerHTML = '';
  el('staffHistoryAdd').classList.toggle('hidden', !canEdit('cash_vault'));
  showStaffView('history');

  const { data, error } = await supabase
    .from('staff_balance_transactions')
    .select('id, txn_date, amount, note, created_at')
    .eq('person_id', personId)
    .order('txn_date', { ascending: true })
    .order('created_at', { ascending: true });
  if (staffState.view !== 'history' || staffState.person?.person_id !== personId) return;
  if (error) {
    el('staffHistorySub').textContent = '';
    el('staffHistoryList').innerHTML = PCRAed.mark(`<p class="form-message">${escapeHtml(error.message || 'Unable to load history.')}</p>`);
    return;
  }

  const entryActions = item => {
    if (!canEdit('cash_vault')) return '';
    if (!isDateEditable(item.txn_date)) {
      return `<span class="sp-entry-actions"><span class="sp-lock" title="Locked: older than ${EDIT_WINDOW_DAYS} days">🔒</span></span>`;
    }
    const id = escapeHtml(item.id);
    return `<span class="sp-entry-actions">
      <button class="sp-icon-btn" type="button" data-entry-action="edit" data-entry-id="${id}" title="Edit entry" aria-label="Edit entry"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3z"/><path d="M13.5 7.5l3 3"/></svg></button>
      <button class="sp-icon-btn sp-icon-btn-danger" type="button" data-entry-action="delete" data-entry-id="${id}" title="Delete entry" aria-label="Delete entry"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg></button>
    </span>`;
  };

  let running = 0;
  const entries = (data || []).map(item => {
    running = Math.round((running + Number(item.amount || 0)) * 100) / 100;
    return { ...item, amount: Number(item.amount || 0), after: running };
  });
  staffState.person.amount = running;
  staffState.entries = entries;
  el('staffHistorySub').innerHTML = PCRAed.mark(`Total balance <strong class="${staffAmountClass(running)}">${staffAmountHtml(running)}</strong> · ${entries.length} ${entries.length === 1 ? 'entry' : 'entries'}`);
  el('staffHistoryList').innerHTML = PCRAed.mark(entries.length
    ? entries.slice().reverse().map(item => {
        const plus = item.amount >= 0;
        return `<article class="sp-item sp-history-item">
          <span class="sp-item-icon ${plus ? 'sp-icon-up' : 'sp-icon-down'}">${plus ? '↑' : '↓'}</span>
          <span class="sp-item-text"><strong>${escapeHtml(item.note || (plus ? 'Amount added' : 'Amount subtracted'))}</strong><small>${escapeHtml(formatDmy(item.txn_date))} · Balance after ${escapeHtml(formatSignedCashAdjustment(item.after))}</small></span>
          <span class="sp-item-amount ${staffAmountClass(item.amount)}">${staffAmountHtml(item.amount)}</span>
          ${entryActions(item)}
        </article>`;
      }).join('')
    : '<p class="muted sp-empty">No entries yet.</p>');
}

function onCashAsOfDateChange() {
  if (!el('cashAsOfDate').value) return;
  syncCashDateControls();
  const selectedDate = workDate();
  cashTableBody.querySelectorAll('tr[data-client-id]').forEach(tr => {
    tr.classList.toggle('cash-current-date', cashCounts[Number(tr.dataset.rowIndex)]?.count_date === selectedDate);
  });
  updateCashCountedSummary();
  refreshCashSummary();
  syncTrailingBlankRows();
}

function createExpenseRowElement(row, rowIndex) {
  const tr = document.createElement('tr');
  tr.dataset.clientId = row.clientId;
  tr.dataset.rowIndex = String(rowIndex);
  tr.className = rowClassName(row, rowIndex, selectedClientId, 'entry_date');
  tr.innerHTML = PCRAed.mark(COLUMNS.map((column, colIndex) => `<td data-row-index="${rowIndex}" data-col-index="${colIndex}">${renderCell(row, column)}</td>`).join(''));
  return tr;
}

function renderTable() {
  scheduleLocalPersist();
  addTrailingBlankExpenseRow();
  resetSheetSelection(table);
  if (rows.length) el('recentDates').innerHTML = PCRAed.mark(recentDateOptions().map(date => `<option value="${date}"></option>`).join(''));
  expView = buildDateView('expenses');
  trnCache = null;
  expenseSheet.refresh();
  trnChanged();
  setText(el('recordCount'), filteredCountText('expenses'));
  paintDateFilter('expenses');
  paintColumnFilters('expenses');
  updateToolbar();
}

function accessNoteText(section = 'expenses') {
  if (isAdminUser()) return 'Administrator · full access';
  const acts = ['add', 'edit', 'delete', 'import', 'export'].filter(a => perm(AREA_OF[section], a));
  return acts.length ? `You can: view, ${acts.join(', ')}` : 'View-only access';
}

const canImportAnything = () => perm('cc.expenses', 'import') || perm('cc.received', 'import');

function updateToolbar() {
  updateSyncIndicatorSoon();
  addButton.disabled = !canAdd('expenses');
  el('importReceiptsButton').disabled = !perm('cc.expenses', 'import');
  el('importReceiptsButton').classList.toggle('hidden', !perm('cc.expenses', 'import'));
  el('importHistoryButton').classList.toggle('hidden', !perm('cc.expenses', 'import') && !perm('cc.received', 'view'));
  if (!el('importHistoryButton')._bound) { el('importHistoryButton')._bound = true; el('importHistoryButton').addEventListener('click', () => showImportHistory()); }
  el('changeTypeExpensesButton').disabled = !canChange('expenses');
  updateDeleteButton('expenses');
  setText(el('permissionNote'), accessNoteText('expenses'));
}

function updateReceivedToolbar() {
  updateSyncIndicatorSoon();
  receivedAddButton.disabled = !canAdd('received');
  el('changeTypeReceivedButton').disabled = !canChange('received');
  el('importReceivedButton').disabled = !perm('cc.received', 'import');
  el('importReceivedButton').classList.toggle('hidden', !perm('cc.received', 'import'));
  updateDeleteButton('received');
  setText(el('receivedPermissionNote'), accessNoteText('received'));
}

function selectRow(clientId) {
  selectedClientId = clientId;
  tableBody.querySelectorAll('tr[data-client-id]').forEach(tr => {
    tr.classList.toggle('selected', tr.dataset.clientId === clientId);
  });
  updateToolbar();
}

// _base is the row as the database has it; Available Cash uses it to apply local
// changes exactly once.
function rowFromDatabase(record, amountFields = AMOUNT_FIELDS) {
  return { ...record, clientId: record.id, _base: ledgerSnapshot(record, amountFields), _dirty: false, _isNew: false };
}

// Loads every row of a table. Supabase returns at most 1,000 rows per request, so the
// remaining pages are fetched in parallel after the first one reports the total.
async function fetchAllRows(tableName, orderFields) {
  const pageSize = 1000;
  const query = (options) => {
    let request = supabase.from(tableName).select('*', options);
    orderFields.forEach(field => { request = request.order(field, { ascending: true }); });
    return request;
  };
  const first = await query({ count: 'exact' }).range(0, pageSize - 1);
  if (first.error) throw first.error;
  const all = first.data || [];
  const pageLength = all.length;
  if (first.count != null && pageLength > 0 && first.count > pageLength) {
    const pages = [];
    for (let from = pageLength; from < first.count; from += pageLength) {
      pages.push(query().range(from, from + pageLength - 1));
    }
    const results = await Promise.all(pages);
    for (const result of results) {
      if (result.error) throw result.error;
      all.push(...(result.data || []));
    }
  }
  return all;
}

function explainLedgerError(error) {
  const message = error?.message || 'Unknown database error.';
  if (/permission denied/i.test(message)) return 'You do not have permission for this. Ask an administrator to change your access in Settings → Users & access.';
  if (/(relation|table).*(does not exist)|Unknown table|could not find the function|schema cache/i.test(message)) return 'The Collection Center tables are missing. Run migrations/SQL_006.sql in Supabase, then refresh this page.';
  return message;
}

async function callAccess(action, payload = {}) {
  return backend.access(action, payload);
}

async function loadWorkspace() {
  const [info, lastDay] = await Promise.all([callAccess('me'), supabase.rpc('last_cash_day').then(r => (r.error ? '' : r.data || ''), () => ''), loadPaymentTypes(), loadCompany()]);
  lastCashDay = String(lastDay || '').slice(0, 10);
  currentUser = { ...info, name: info.name || info.label || (info.role === 'owner' ? 'Owner' : 'User') };
  permUser = { role: info.role === 'owner' ? 'admin' : 'agent', perms: info.perms || null, cc: info.permissions || {}, vc_access: info.vc_access, dw_access: info.dw_role && info.dw_role !== 'none' };
  permissions = normalisePermissions(info);
  canWrite = SECTION_KEYS.some(canEdit);
  accountPanel.setUser(currentUser, permissions);
  applySectionVisibility();
  addButton.disabled = !canAdd('expenses');
  saveButton.disabled = true;
  deleteButton.disabled = true;
  el('permissionNote').textContent = accessNoteText('expenses');
  authScreen.classList.add('hidden');
  appScreen.classList.remove('hidden');
  rows = [];
  selectedClientId = null;
  expensesLoaded = false;
  expensesLoading = false;
  receivedRows = [];
  selectedReceivedClientId = null;
  receivedLoaded = false;
  receivedLoading = false;
  cashCounts = [];
  selectedCashClientId = null;
  cashVaultLoaded = false;
  cashVaultLoading = false;
  cashAvailableBalance = null;
  cashAvailableCents = null;
  cashSummaryCache.clear();
  ledgerCommits = [];
  cashSummaryError = null;
  cashPeople = [];
  cashPeopleViewDate = '';
  cashPeopleLoading = false;
  cashPeopleLoadPromise = null;
  editingCashPersonId = null;
  workDateChosen = false;
  el('cashAsOfDate').max = localDateString();
  el('cashAsOfDate').value = goodWorkDate = defaultWorkDate();
  syncCashDateControls();
  buildTableHeader();
  buildReceivingTableHeader();
  buildCashTableHeader();
  renderTable();
  renderReceivedTable();
  renderCashCounts();
  updateSyncIndicator();
  setActiveTab(firstVisibleTab());
  await prsIntegration.loadState();                 // v117: OFF = one small question, nothing else
  if (prsIntegration.enabled()) prsIntegration.loadReceived();
  // Load the other sheets in the background straight away, so switching tabs is
  // instant and any changes kept on this device are saved without waiting.
  setTimeout(() => {
    if (!currentUser) return;
    if (canView('expenses') && !expensesLoaded && !expensesLoading) loadExpenses();
    if (canView('received') && !receivedLoaded && !receivedLoading) loadReceived();
  }, 0);
}

async function loadExpenses() {
  if (!currentUser || expensesLoading) return;
  expensesLoading = true;
  addButton.disabled = true;
  setSheetStatus('Loading records…');
  let data = null;
  let error = null;
  try { data = await fetchAllRows('expense_records', ['entry_date', 'sort_order', 'created_at', 'id']); } catch (loadError) { error = loadError; }
  if (error) {
    expensesLoading = false;
    addButton.disabled = !canAdd('expenses');
    setSheetStatus('Could not load records', 'error');
    showToast(`Unable to load expenses: ${explainLedgerError(error)}`, true);
    return;
  }
  persistPendingLocally();
  const localUnsaved = rows.filter(row => row._isNew && row._dirty && !isBlankExpenseRow(row));
  rows = (data || []).map(record => rowFromDatabase(record, AMOUNT_FIELDS));
  mergePendingFromStorage('expenses', rows);
  localUnsaved.forEach(row => { if (!rows.some(item => item.clientId === row.clientId)) rows.push(row); });
  if (!rows.some(row => row.clientId === selectedClientId)) selectedClientId = null;
  renderTable();
  scrollSheetToBottom(table);
  expensesLoaded = true;
  trnCheck.load();
  expensesLoading = false;
  announceRestoredChanges();
  addButton.disabled = !canAdd('expenses');
  const hasDirty = rows.some(row => row._dirty && !isBlankExpenseRow(row));
  setSheetStatus(hasDirty ? UNSYNCED_TEXT : 'All changes saved', hasDirty ? 'dirty' : 'normal');
  scheduleCashPositionRender();
  updateSyncIndicatorSoon();
}

function createReceivedRowElement(row, rowIndex) {
  const tr = document.createElement('tr');
  tr.dataset.clientId = row.clientId;
  tr.dataset.rowIndex = String(rowIndex);
  tr.className = rowClassName(row, rowIndex, selectedReceivedClientId, 'entry_date');
  tr.innerHTML = PCRAed.mark(RECEIVING_COLUMNS.map((column, colIndex) => `<td data-row-index="${rowIndex}" data-col-index="${colIndex}">${renderCell(row, column, RECEIVING_AMOUNT_FIELDS)}</td>`).join(''));
  const dateInput = tr.querySelector('input[data-field="entry_date"]');
  if (dateInput) dateInput.setAttribute('list', 'recentReceivedDates');
  return tr;
}

function renderReceivedTable() {
  scheduleLocalPersist();
  addTrailingBlankReceivedRow();
  resetSheetSelection(el('receivedTable'));
  if (receivedRows.length) el('recentReceivedDates').innerHTML = PCRAed.mark(recentDateOptions().map(date => `<option value="${date}"></option>`).join(''));
  recView = buildDateView('received');
  receivedSheet.refresh();
  setText(el('receivedRecordCount'), filteredCountText('received'));
  paintDateFilter('received');
  paintColumnFilters('received');
  updateReceivedToolbar();
}

// v94: Received is shown date by date (oldest first) and, inside each date, by name A–Z (rows without a name at the
// end of their date). Applied every time the sheet loads — imported or typed rows fall into place after a refresh.
// Display order only: nothing is written to the database.
const nameKey = row => String(row.name || '').trim();
function sortReceivedByDateName(list) {
  return list.map((row, i) => [row, i]).sort(([a, ia], [b, ib]) => {
    const da = String(a.entry_date || '9999-99-99').slice(0, 10), db = String(b.entry_date || '9999-99-99').slice(0, 10);
    if (da !== db) return da < db ? -1 : 1;
    const na = nameKey(a), nb = nameKey(b);
    if (!na !== !nb) return na ? -1 : 1;
    return na.localeCompare(nb, 'en', { sensitivity: 'base', numeric: true }) || ia - ib;
  }).map(([row]) => row);
}
async function loadReceived() {
  if (!currentUser || receivedLoading) return;
  receivedLoading = true;
  receivedAddButton.disabled = true;
  receivedSheetStatus.textContent = 'Loading records…';
  let data = null;
  let error = null;
  try { data = await fetchAllRows('received_records', ['entry_date', 'sort_order', 'created_at', 'id']); } catch (loadError) { error = loadError; }
  if (error) {
    receivedLoading = false;
    receivedAddButton.disabled = !canAdd('received');
    receivedSheetStatus.textContent = 'Could not load records';
    receivedSheetStatus.classList.add('error');
    showToast(`Unable to load received records: ${explainLedgerError(error)}`, true);
    return;
  }
  persistPendingLocally();
  const localUnsaved = receivedRows.filter(row => row._isNew && row._dirty && !isBlankReceivedRow(row));
  receivedRows = sortReceivedByDateName((data || []).map(record => rowFromDatabase(record, RECEIVING_AMOUNT_FIELDS)));
  mergePendingFromStorage('received', receivedRows);
  localUnsaved.forEach(row => { if (!receivedRows.some(item => item.clientId === row.clientId)) receivedRows.push(row); });
  if (!receivedRows.some(row => row.clientId === selectedReceivedClientId)) selectedReceivedClientId = null;
  renderReceivedTable();
  scrollSheetToBottom(el('receivedTable'));
  receivedLoaded = true;
  receivedLoading = false;
  announceRestoredChanges();
  receivedAddButton.disabled = !canAdd('received');
  const hasDirty = receivedRows.some(row => row._dirty && !isBlankReceivedRow(row));
  receivedSheetStatus.textContent = hasDirty ? UNSYNCED_TEXT : 'All changes saved';
  receivedSheetStatus.classList.toggle('dirty', hasDirty);
  receivedSheetStatus.classList.remove('error');
  scheduleCashPositionRender();
  updateSyncIndicatorSoon();
}

function handleReceivedInput(event) {
  const fieldInput = event.target.closest('[data-field]');
  if (!fieldInput) return;
  const tr = fieldInput.closest('tr[data-client-id]');
  if (!tr) return;
  const row = receivedRows.find(item => item.clientId === tr.dataset.clientId);
  if (!row) return;
  if (isRowLocked(row, 'entry_date')) { fieldInput.value = row[fieldInput.dataset.field] ?? ''; warnLockedEdit(); return; }
  if (fieldInput.dataset.field === 'name' || fieldInput.dataset.field === 'merchant') {
    autocompleteInput(event, fieldInput, receivedRows, row, fieldInput.dataset.field);
  }
  row[fieldInput.dataset.field] = fieldInput.value;
  row._dirty = true;
  setText(receivedSheetStatus, UNSYNCED_TEXT);
  receivedSheetStatus.classList.add('dirty');
  receivedSheetStatus.classList.remove('error');
  tr.classList.add('dirty-row');
  const totalInput = tr.querySelector('.total-cell');
  if (totalInput) totalInput.value = formatBlankIfZero(calculateTotal(row, RECEIVING_AMOUNT_FIELDS));
  if (!isBlankReceivedRow(row) && row === receivedRows[receivedRows.length - 1]) appendTrailingReceivedRow();
  updateReceivedToolbar();
  scheduleAutosave('received');
}

function getReceivedPayload(row) {
  const payload = {
    entry_date: row.entry_date || localDateString(),
    name: row.name || '',
    transaction_type: row.transaction_type || 'Cash',
    merchant: row.merchant || ''
  };
  RECEIVING_AMOUNT_FIELDS.forEach(field => {
    const value = row[field];
    payload[field] = value === '' || value == null ? 0 : Number(value);
    if (!Number.isFinite(payload[field])) throw new Error(`Please enter a valid amount in ${field.replaceAll('_', ' ')}.`);
  });
  return payload;
}

async function saveReceivedChanges() {
  const none = { saved: 0, failures: [] };
  if (!canEdit('received') || saveState.received) return none;
  receivedRows.forEach(row => { if (row._dirty && isBlankReceivedRow(row)) row._dirty = false; });
  const dirtyRows = receivedRows.filter(row => !row._bulk && row._dirty);
  if (!dirtyRows.length) { updateReceivedToolbar(); return none; }
  saveState.received = true;
  setText(receivedSheetStatus, 'Saving…');
  let saved = 0;
  let lockedAfterSave = false;
  const failures = [];
  await runLedgerTask(async () => {
    for (const row of dirtyRows) {
      if (!receivedRows.includes(row)) continue; // deleted while waiting
      try {
        const payload = getReceivedPayload(row);
        const before = JSON.stringify(payload);
        applyMovedOrder(payload, row, receivedRows);
        const result = row.id
          ? await supabase.from('received_records').update(payload).eq('id', row.id).select('*').single()
          : await supabase.from('received_records').insert(row.is_imported ? { ...payload, is_imported: true } : payload).select('*').single();
        if (result.error) throw result.error;
        const committed = ledgerSnapshot(result.data, RECEIVING_AMOUNT_FIELDS);
        recordLedgerCommit('received', row._base ?? null, committed);
        if (row.is_imported && !row.id && !isDateEditable(row.entry_date)) lockedAfterSave = true;
        Object.assign(row, { id: result.data.id, created_at: result.data.created_at, updated_at: result.data.updated_at, sort_order: result.data.sort_order, _base: committed, _isNew: false, _orderMoved: false });
        let after = null;
        try { after = JSON.stringify(getReceivedPayload(row)); } catch (_) { /* keep dirty */ }
        row._dirty = after !== before;
        receivedTableBody.querySelector(`tr[data-client-id="${CSS.escape(row.clientId)}"]`)?.classList.toggle('dirty-row', row._dirty);
        saved++;
      } catch (error) {
        failures.push(error.message || 'Unknown save error');
        row._dirty = true;
      }
    }
  });
  if (lockedAfterSave) receivedSheet.refresh(); // imported older rows are locked now
  saveState.received = false;
  updateReceivedToolbar();
  scheduleCashPositionRender();
  if (failures.length) {
    receivedSheetStatus.textContent = `${saved} saved · ${failures.length} not saved yet`;
    receivedSheetStatus.classList.add('error');
  } else if (receivedRows.some(row => row._dirty && !isBlankReceivedRow(row))) {
    receivedSheetStatus.textContent = UNSYNCED_TEXT;
    receivedSheetStatus.classList.add('dirty');
    requestSync();
  } else {
    receivedSheetStatus.textContent = 'All changes saved';
    receivedSheetStatus.classList.remove('dirty', 'error');
  }
  return { saved, failures };
}


function markRowDirty(row) {
  row._dirty = true;
  setSheetStatus(UNSYNCED_TEXT, 'dirty');
  const tr = tableBody.querySelector(`tr[data-client-id="${CSS.escape(row.clientId)}"]`);
  if (tr) tr.classList.add('dirty-row');
  updateToolbar();
  scheduleAutosave('expenses');
}

function onTableInput(event) {
  const fieldInput = event.target.closest('[data-field]');
  if (!fieldInput) return;
  const tr = fieldInput.closest('tr[data-client-id]');
  if (!tr) return;
  const row = rows.find(item => item.clientId === tr.dataset.clientId);
  if (!row) return;
  const field = fieldInput.dataset.field;
  if (isRowLocked(row, 'entry_date')) { fieldInput.value = row[field] ?? ''; warnLockedEdit(); return; }
  if (field === 'supplier' || field === 'spent_by') autocompleteInput(event, fieldInput, rows, row, field);
  row[field] = fieldInput.value;
  markRowDirty(row);
  if (field === 'supplier' && event.type === 'change') autofillFromSupplier(row, tr);
  if (field === 'supplier' || field === 'trn_number') trnChanged();
  if (!isBlankExpenseRow(row) && row === rows[rows.length - 1]) appendTrailingExpenseRow();
  const totalInput = tr.querySelector('.total-cell');
  if (totalInput) totalInput.value = formatBlankIfZero(calculateTotal(row));
}

function getPayload(row) {
  const payload = {
    entry_date: row.entry_date || localDateString(),
    supplier: row.supplier || '',
    trn_number: row.trn_number || '---',
    spent_by: row.spent_by || '',
    invoice_number: row.invoice_number || '',
    transaction_type: row.transaction_type || 'Cash'
  };
  AMOUNT_FIELDS.forEach(field => {
    const value = row[field];
    payload[field] = value === '' || value == null ? 0 : Number(value);
    if (!Number.isFinite(payload[field])) throw new Error(`Please enter a valid amount in ${field.replaceAll('_', ' ')}.`);
  });
  return payload;
}

async function saveChanges() {
  const none = { saved: 0, failures: [] };
  if (!canEdit('expenses') || saveState.expenses) return none;
  rows.forEach(row => { if (row._dirty && isBlankExpenseRow(row)) row._dirty = false; });
  const dirtyRows = rows.filter(row => row._dirty && !row._bulk);
  if (!dirtyRows.length) { updateToolbar(); return none; }
  saveState.expenses = true;
  setSheetStatus('Saving…', 'dirty');
  let saved = 0;
  let lockedAfterSave = false;
  const failures = [];

  await runLedgerTask(async () => {
    for (const row of dirtyRows) {
      if (!rows.includes(row)) continue; // deleted while waiting
      try {
        const payload = getPayload(row);
        const before = JSON.stringify(payload);
        applyMovedOrder(payload, row, rows);
        const result = row.id
          ? await supabase.from('expense_records').update(payload).eq('id', row.id).select('*').single()
          : await supabase.from('expense_records').insert(row.is_imported ? { ...payload, is_imported: true } : payload).select('*').single();
        if (result.error) throw result.error;
        const committed = ledgerSnapshot(result.data, AMOUNT_FIELDS);
        recordLedgerCommit('expense', row._base ?? null, committed);
        if (row.is_imported && !row.id && !isDateEditable(row.entry_date)) lockedAfterSave = true;
        // Update the row in place so typing is never interrupted.
        Object.assign(row, { id: result.data.id, created_at: result.data.created_at, updated_at: result.data.updated_at, sort_order: result.data.sort_order, _base: committed, _isNew: false, _orderMoved: false });
        let after = null;
        try { after = JSON.stringify(getPayload(row)); } catch (_) { /* keep dirty */ }
        row._dirty = after !== before;
        tableBody.querySelector(`tr[data-client-id="${CSS.escape(row.clientId)}"]`)?.classList.toggle('dirty-row', row._dirty);
        saved++;
      } catch (error) {
        failures.push(error.message || 'Unknown save error');
        row._dirty = true;
      }
    }
  });
  if (lockedAfterSave) expenseSheet.refresh(); // imported older rows are locked now

  saveState.expenses = false;
  updateToolbar();
  scheduleCashPositionRender();
  if (failures.length) {
    setSheetStatus(`${saved} saved · ${failures.length} not saved yet`, 'error');
  } else if (rows.some(row => row._dirty && !isBlankExpenseRow(row))) {
    setSheetStatus(UNSYNCED_TEXT, 'dirty');
    requestSync();
  } else {
    setSheetStatus('All changes saved');
  }
  return { saved, failures };
}

// ---- Delete selected row(s) ------------------------------------------------------------
// Every row touched by the current cell selection is deleted (or the clicked row when
// nothing is selected). Locked (older) rows and the empty row at the bottom are skipped.
const DELETE_TARGETS = {
  expenses: { section: 'expenses', table: () => table, list: () => rows, view: () => expView || rows, set: list => { rows = list; }, selected: () => selectedClientId, clearSelected: () => { selectedClientId = null; }, dbTable: 'expense_records', dateField: 'entry_date', commit: 'expense', blank: row => isBlankExpenseRow(row), button: () => deleteButton, noun: 'expense' },
  received: { section: 'received', table: () => el('receivedTable'), list: () => receivedRows, view: () => recView || receivedRows, set: list => { receivedRows = list; }, selected: () => selectedReceivedClientId, clearSelected: () => { selectedReceivedClientId = null; }, dbTable: 'received_records', dateField: 'entry_date', commit: 'received', blank: row => isBlankReceivedRow(row), button: () => receivedDeleteButton, noun: 'received' },
  cash: { section: 'cash_vault', table: () => el('cashCountTable'), list: () => cashCounts, set: list => { cashCounts = list; }, selected: () => selectedCashClientId, clearSelected: () => { selectedCashClientId = null; }, dbTable: 'cash_vault_counts', dateField: 'count_date', commit: null, blank: () => false, button: () => cashDeleteButton, noun: 'cash count' }
};

function rowsSelectedFor(kind) {
  const target = DELETE_TARGETS[kind];
  const list = (target.view || target.list)();
  const range = sheetConfigs.get(target.table())?.lastRange;
  let picked = [];
  if (range) picked = list.slice(range.minRow, range.maxRow + 1);
  else if (target.selected()) picked = list.filter(row => row.clientId === target.selected());
  return picked.filter(row => row && !(row._isNew && !row.id && target.blank(row)));
}

function updateDeleteButton(kind) {
  const target = DELETE_TARGETS[kind];
  const button = target.button();
  if (!button) return;
  const count = rowsSelectedFor(kind).length;
  button.disabled = !canDelete(target.section) || count === 0;
  if (kind === 'cash') {   // an icon with the number of days
    button.title = count > 1 ? `Delete the ${count} selected rows` : 'Delete the selected row';
    button.setAttribute('aria-label', button.title);
    el('cashDeleteCount').hidden = count < 2;
    setText(el('cashDeleteCount'), String(count));
    return;
  }
  button.textContent = count > 1 ? `Delete Selected Rows (${count})` : 'Delete Selected Row';
}

async function deleteSelectedRows(kind) {
  const target = DELETE_TARGETS[kind];
  if (!canDelete(target.section)) { warnLockedEdit('delete'); return; }
  const picked = rowsSelectedFor(kind);
  if (!picked.length) { showToast('Select the row or rows to delete first.', true); return; }
  const locked = [];
  const deletable = picked.filter(row => !locked.includes(row));
  if (!deletable.length) { warnLockedEdit('delete'); return; }
  const dates = [...new Set(deletable.map(row => row[target.dateField]).filter(Boolean))].sort();
  const dateText = dates.length === 1 ? formatDmy(dates[0]) : dates.length ? `${formatDmy(dates[0])} – ${formatDmy(dates[dates.length - 1])}` : '';
  const question = deletable.length === 1
    ? `Delete the selected ${target.noun} row${dateText ? ` (${dateText})` : ''}? This cannot be undone.`
    : `Delete ${deletable.length} selected ${target.noun} rows${dateText ? ` (${dateText})` : ''}? This cannot be undone.`;
  if (!window.confirm(`${question}${locked.length ? `\n\n${locked.length} older locked row${locked.length === 1 ? '' : 's'} will be skipped.` : ''}`)) return;
  const button = target.button();
  button.disabled = true;
  // Waits for any save already on its way, then deletes the saved rows in batches.
  const failure = await runLedgerTask(async () => {
    const saved = deletable.filter(row => row.id);
    for (let i = 0; i < saved.length; i += 200) {
      const chunk = saved.slice(i, i + 200);
      const { data, error } = await supabase.from(target.dbTable).delete().in('id', chunk.map(row => row.id)).select('id');
      if (error) return error.message || 'The rows could not be deleted. Check your access permission.';
      const gone = new Set((data || []).map(item => item.id));
      chunk.forEach(row => {
        if (!gone.has(row.id)) return;
        row._deleted = true;
        if (target.commit) recordLedgerCommit(target.commit, row._base ?? null, null);
      });
      if (gone.size < chunk.length) return 'Some rows could not be deleted. Check your access permission.';
    }
    return null;
  });
  const removed = deletable.filter(row => !row.id || row._deleted);
  const removedSet = new Set(removed);
  target.set(target.list().filter(row => !removedSet.has(row)));
  if (removed.some(row => row.clientId === target.selected())) target.clearSelected();
  clearAllSpreadsheetSelections();
  persistPendingLocally();
  if (kind === 'expenses') { renderTable(); scheduleCashPositionRender(); setSheetStatus(failure ? 'Some rows were not deleted' : 'Rows deleted'); }
  else if (kind === 'received') { renderReceivedTable(); scheduleCashPositionRender(); receivedSheetStatus.textContent = failure ? 'Some rows were not deleted' : 'Rows deleted'; receivedSheetStatus.classList.remove('dirty', 'error'); }
  else {
    renderCashCounts(); setCashVaultStatus(failure ? 'Some rows were not deleted' : 'Cash count deleted');
    if (removed.some(row => row.count_date === workDate())) setWorkDate(defaultWorkDate());   // the day on top is gone: back to the last one
  }
  updateSyncIndicatorSoon();
  updateDeleteButton(kind);
  if (failure) showToast(`${removed.length ? `${removed.length} deleted. ` : ''}${failure}`, true);
  else showToast(`${removed.length} ${target.noun} row${removed.length === 1 ? '' : 's'} deleted.${locked.length ? ` ${locked.length} locked row${locked.length === 1 ? '' : 's'} skipped.` : ''}`);
}

// v108: Received rows of one day that an earlier import created for these vouchers (rows entered by hand are never included)
function importedReceivedRows(date, vouchers) {
  const set = new Set(vouchers || []);
  return receivedRows.filter(row => row.id && !row._deleted && row.entry_date === date && row.is_imported
    && [...String(row.merchant ?? '').matchAll(/\b[A-Z]{2,5}-\d{3,}\b/g)].some(m => set.has(m[0])));
}
async function deleteImportedReceived(list, fileName) {
  if (!canDelete('received')) return { removed: 0, failure: 'Your access does not include deleting Received rows.' };
  const target = DELETE_TARGETS.received;
  // a copy first: every column of the rows that are removed
  try {
    const cols = Object.keys(list[0] || {}).filter(k => !k.startsWith('_') && k !== 'clientId');
    const cell = v => { const t = v == null ? '' : String(v); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
    const csv = [cols.join(','), ...list.map(row => cols.map(c => cell(row[c])).join(','))].join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' })); a.download = `${fileName}.csv`;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  } catch (_) { /* the copy is a convenience */ }
  const failure = await runLedgerTask(async () => {
    for (let i = 0; i < list.length; i += 200) {
      const chunk = list.slice(i, i + 200);
      const { data, error } = await supabase.from(target.dbTable).delete().in('id', chunk.map(row => row.id)).select('id');
      if (error) return error.message || 'The rows could not be deleted. Check your access permission.';
      const gone = new Set((data || []).map(item => item.id));
      chunk.forEach(row => { if (!gone.has(row.id)) return; row._deleted = true; if (target.commit) recordLedgerCommit(target.commit, row._base ?? null, null); });
      if (gone.size < chunk.length) return 'Some rows could not be deleted. Check your access permission.';
    }
    return null;
  });
  const removed = list.filter(row => row._deleted);
  const removedSet = new Set(removed);
  target.set(target.list().filter(row => !removedSet.has(row)));
  persistPendingLocally();
  renderReceivedTable(); scheduleCashPositionRender(); updateSyncIndicatorSoon();
  return { removed: removed.length, failure };
}

const deleteSelectedCashCount = () => deleteSelectedRows('cash');
const deleteSelectedReceivedRow = () => deleteSelectedRows('received');
const deleteSelectedRow = () => deleteSelectedRows('expenses');

function normalizePastedDate(rawValue) {
  const value = String(rawValue ?? '').trim();
  if (!value) return '';

  const validParts = (year, month, day) => {
    const candidate = new Date(Date.UTC(year, month - 1, day));
    if (candidate.getUTCFullYear() !== year || candidate.getUTCMonth() !== month - 1 || candidate.getUTCDate() !== day) return '';
    return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  };

  let match = value.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (match) return validParts(Number(match[1]), Number(match[2]), Number(match[3]));

  match = value.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})$/);
  if (match) {
    const first = Number(match[1]);
    const second = Number(match[2]);
    const year = Number(match[3]);
    // Dubai/UAE convention is day-first. If the first component cannot be a
    // month, interpret it as day-first; if the second cannot be a month, use
    // month-first (common when copying from a US-formatted workbook).
    if (first > 12 && second <= 12) return validParts(year, second, first);
    if (second > 12 && first <= 12) return validParts(year, first, second);
    return validParts(year, second, first);
  }

  // Excel's 1900 date system uses 1899-12-30 as its serial-number epoch.
  if (/^\d{1,5}(?:\.\d+)?$/.test(value)) {
    const serial = Math.floor(Number(value));
    if (serial >= 1 && serial <= 100000 && serial !== 60) {
      // Excel's 1900 date system includes the fictitious 29-Feb-1900 at
      // serial 60. Account for that historic leap-year bug explicitly.
      const daysFromEpoch = serial > 60 ? serial - 1 : serial;
      const date = new Date(Date.UTC(1899, 11, 31) + daysFromEpoch * 86400000);
      return validParts(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
    }
  }
  return '';
}

function normalizePastedAmount(rawValue) {
  const original = String(rawValue ?? '').trim();
  if (!original) return '';
  let value = original.replace(/(?:AED|د\.إ|USD|\$)/gi, '').replace(/\s+/g, '').replace(/,/g, '');
  if (/^\(.*\)$/.test(value)) value = `-${value.slice(1, -1)}`;
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)) return null;
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || Math.abs(numeric) > 999999999999.99) return null;
  // Keep the normalized decimal text; PostgreSQL numeric(14,2) performs
  // exact decimal rounding, avoiding JavaScript binary-float toFixed quirks.
  return value.startsWith('.') ? `0${value}` : value.startsWith('-.') ? value.replace('-.', '-0.') : value;
}

function scrollSheetToBottom(tableElement) {
  sheetFor(tableElement)?.scrollToBottom();
}

function resetSheetSelection(tableElement) {
  spreadsheetGrids.get(tableElement)?.clearSelection();
  const config = sheetConfigs.get(tableElement);
  if (config) config.rememberedRange = null;
}

function applyGridPaste(config, payload) {
  if (!canEdit(sectionOf(config.autosaveKey))) {
    showToast('You have view-only access here. Pasting changes is not permitted.', true);
    return null;
  }
  const { fillRange } = payload;
  let { matrix, startRow, startCol } = payload;
  if (fillRange) {
    // One copied value fills every selected cell, like Excel.
    const value = matrix[0][0];
    matrix = Array.from({ length: fillRange.maxRow - fillRange.minRow + 1 }, () =>
      Array.from({ length: fillRange.maxCol - fillRange.minCol + 1 }, () => value));
  }

  const modelRows = config.getRows();
  if (config.autosaveKey === 'cash' && !payload.confirmed) {
    const look = checkCashPaste(config.columns, modelRows, matrix, startRow, startCol);
    if (look.ahead.length) {
      askBox('Nothing was pasted', 'A cash count can only be for today or a past day. In the future:', 'OK', { list: look.ahead, cancel: '' });
      return null;
    }
    if (look.twice.length) {
      askBox('Nothing was pasted', `Each date can have only one count. After this paste ${look.twice.length === 1 ? 'this date' : 'these dates'} would be there twice:`, 'OK', { list: look.twice, cancel: '' });
      return null;
    }
    if (look.moved.length || look.over.length > 1) {
      askBox(look.moved.length ? 'Change the dates of saved counts?' : `Replace ${look.over.length} saved counts?`, look.moved.length ? 'These counts get another date:' : 'The notes and coins of these days are replaced:', look.moved.length ? 'Change the dates' : 'Replace', { list: look.moved.length ? look.moved : look.over })
        .then(yes => { if (yes) applyGridPaste(config, { matrix, startRow, startCol, confirmed: true }); });
      return null;
    }
  }
  let applied = 0;
  let skipped = 0;
  let lockedSkipped = 0;
  const supplierPasted = new Set(), trnPasted = new Set();   // v124: rows whose supplier / TRN came with this paste

  matrix.forEach((values, rowOffset) => {
    const modelIndex = startRow + rowOffset;
    if (modelIndex >= modelRows.length) {
      if (!config.makeRow) { skipped += values.length; return; }
      while (modelRows.length <= modelIndex) modelRows.push(config.makeRow());
    }
    const model = modelRows[modelIndex];
    if (config.isLocked?.(model)) { lockedSkipped += values.length; return; }
    values.forEach((rawValue, colOffset) => {
      const column = config.columns[startCol + colOffset];
      if (!column || column.kind === 'total') { skipped++; return; }
      const field = column.field;
      const value = String(rawValue ?? '').trim();
      if (column.kind === 'select') {
        const canonical = canonicalType(config.autosaveKey === 'received' ? 'received' : 'expenses', value);
        if (!canonical) { skipped++; return; }
        model[field] = canonical;
      } else if (column.kind === 'quantity') {
        const compact = value.replace(/,/g, '');
        if (compact !== '' && (!/^\d+$/.test(compact) || Number(compact) > 2147483647)) { skipped++; return; }
        model[field] = compact;
      } else if (column.kind === 'date') {
        const parsedDate = normalizePastedDate(value);
        if ((value || config.autosaveKey === 'cash') && !parsedDate) { skipped++; return; }
        model[field] = parsedDate;
      } else if (column.kind === 'amount') {
        const parsedAmount = normalizePastedAmount(value);
        if (parsedAmount === null) { skipped++; return; }
        model[field] = parsedAmount;
      } else {
        model[field] = String(rawValue ?? '').slice(0, 120);
      }
      if (field === 'supplier' && value) supplierPasted.add(model);
      if (field === 'trn_number' && trnKey(value)) trnPasted.add(model);
      model._dirty = true;
      model._isNew = Boolean(model._isNew || !model.id);
      applied++;
    });
  });

  // v124: a pasted supplier gets its TRN like a typed one (not over a TRN pasted together with it)
  const trnFilled = config.autosaveKey === 'expenses' ? fillTrns([...supplierPasted].filter(model => !trnPasted.has(model))) : 0;
  // v129: days that got another date go to their place (then the pasted block is no longer one block)
  const daysMoved = config.autosaveKey === 'cash' && startCol === 0 && applied > 0;
  if (daysMoved) sortCashCounts();
  config.render();
  config.setDirtyStatus();
  scheduleAutosave(config.autosaveKey);
  const lockedNote = lockedSkipped ? ` ${lockedSkipped} cell${lockedSkipped === 1 ? '' : 's'} not changed: editing is not allowed for entries older than ${EDIT_WINDOW_DAYS} days (before ${formatDmy(editCutoffDate())}).` : '';
  if (applied) showToast(`Pasted ${applied} cell${applied === 1 ? '' : 's'}. Saving automatically.${skipped ? ` ${skipped} cell${skipped === 1 ? '' : 's'} skipped (invalid or calculated cells).` : ''}${trnFilled ? ` TRN filled in for ${trnFilled} entr${trnFilled === 1 ? 'y' : 'ies'}.` : ''}${lockedNote}`, Boolean(lockedSkipped));
  else showToast(lockedSkipped ? `Nothing pasted.${lockedNote}` : 'No editable cells from the pasted range were applied.', true);

  if (daysMoved) return null;
  return {
    endRow: Math.max(0, Math.min(modelRows.length - 1, startRow + matrix.length - 1)),
    endCol: Math.min(config.columns.length - 1, startCol + Math.max(...matrix.map(row => row.length), 1) - 1)
  };
}

function showCopyToast({ rows, columns, cut }) {
  const cells = rows * columns;
  showToast(`${cut ? 'Cut' : 'Copied'} ${cells} cell${cells === 1 ? '' : 's'}${cells > 1 ? ` (${rows} × ${columns})` : ''} — paste into Excel with Ctrl+V.`);
}

function signOutToLogin() {
  clearTimeout(autosaveTimer);
  autosaveTimer = null;
  clearTimeout(retryTimer);
  retryTimer = null;
  lastSyncError = '';
  lastErrorToast = '';
  retryAttempt = 0;
  clearAllSpreadsheetSelections();
  // Explicit sign-out is the only normal way to end the saved session: remove
  // the encrypted session and the browser-session marker, then sign out locally.
  backendSignOut();
  currentUser = null;
  canWrite = false;
  permissions = { cash_vault: 'none', expenses: 'none', received: 'none', export: false, import: false };
  accountPanel.close();
  rows = [];
  selectedClientId = null;
  expensesLoaded = false;
  expensesLoading = false;
  receivedRows = [];
  selectedReceivedClientId = null;
  receivedLoaded = false;
  receivedLoading = false;
  cashCounts = [];
  selectedCashClientId = null;
  cashVaultLoaded = false;
  cashVaultLoading = false;
  cashAvailableBalance = null;
  cashAvailableCents = null;
  cashSummaryCache.clear();
  ledgerCommits = [];
  cashSummaryError = null;
  clearTimeout(summaryRefreshTimer);
  summaryRefreshTimer = null;
  cashPeople = [];
  cashPeopleViewDate = '';
  cashPeopleLoading = false;
  cashPeopleLoadPromise = null;
  editingCashPersonId = null;
  cashSummaryRequestId++;
  appScreen.classList.add('hidden');
}

function validateNumericKey(value, label) {
  if (!/^\d{8,32}$/.test(value)) throw new Error(`${label} must contain 8–32 digits.`);
}

addButton.addEventListener('click', () => {
  if (!canEdit('expenses')) return;
  appendTrailingExpenseRow();
  focusTrailingRow(table, rows, id => { selectedClientId = id; });
  updateToolbar();
});

deleteButton.addEventListener('click', deleteSelectedRow);
tableBody.addEventListener('input', onTableInput);
tableBody.addEventListener('change', onTableInput);
tableBody.addEventListener('click', event => {
  const tr = event.target.closest('tr[data-client-id]');
  if (tr) selectRow(tr.dataset.clientId);
});

// v131: "Add day" adds the day after the last one, with its notes and coins copied from the day before. Never a future day.
function addDayPlan() {
  const today = localDateString(), last = lastCountDay(), top = workDate(), next = last ? nextDay(last) : top;
  const gap = last && top < last && !cashCounts.some(row => row.count_date === top) ? top : '';   // a day without a count between the others was chosen on top
  return { today, last, next, gap, done: next > today };
}
function paintAddDay() {
  const plan = addDayPlan(), closed = cashVaultLoaded && plan.done && !plan.gap;
  cashAddButton.classList.toggle('is-done', closed);
  cashAddButton.title = !cashVaultLoaded ? 'Add a day' : closed ? `${formatDateLabel(plan.last)} is added. ${formatDateLabel(plan.next)} can be added tomorrow` : `Add ${formatDateLabel(plan.gap || plan.next)}`;
  cashAddButton.setAttribute('aria-label', cashAddButton.title);
}
let addingDay = false;
async function addCashDay() {
  if (!canAdd('cash_vault') || !cashVaultLoaded || addingDay) return;
  addingDay = true;
  try {
    let plan = addDayPlan(), day = plan.next;
    if (plan.gap) {
      const choice = plan.done || await askBox('Which day do you want to add?', `${formatDateLabel(plan.gap)} is chosen on top and has no count yet. The next day after the last one is ${formatDateLabel(plan.next)}.`, `Add ${formatDateLabel(plan.gap)}`, { other: `Add ${formatDateLabel(plan.next)}` });
      if (!choice) return;
      if (choice !== 'other') day = plan.gap;
      plan = addDayPlan();
    }
    if (day > plan.today) {
      const row = cashCounts.find(item => item.count_date === plan.last);
      if (row) { selectCashCountRow(row.clientId); showCashRow(row); }
      showToast(`${formatDateLabel(plan.last)} is already added. ${formatDateLabel(day)} is ${day === nextDay(plan.today) ? 'tomorrow and can be added tomorrow' : 'in the future'}.`, true);
      return;
    }
    // somebody else may have added it on another computer
    const there = await supabase.from('cash_vault_counts').select('id,count_date').eq('count_date', day);
    if (!there.error && (there.data || []).length && !cashCounts.some(row => row.count_date === day)) {
      await reloadCashCountRows();
      const row = cashCounts.find(item => item.count_date === day);
      if (row) { selectCashCountRow(row.clientId); showCashRow(row); }
      setWorkDate(day); paintAddDay();
      showToast(`${formatDateLabel(day)} was already added by another user. It is open now.`);
      return;
    }
    if (cashCounts.some(row => row.count_date === day)) return;
    const before = cashCounts.reduce((best, row) => (row.count_date < day && (!best || row.count_date > best.count_date) ? row : best), null);
    const row = makeEmptyCashCountRow(day);
    if (before) CASH_QUANTITY_FIELDS.forEach(field => { row[field] = Number(before[field]) || 0; });
    cashCounts.push(row);
    sortCashCounts();
    selectedCashClientId = row.clientId;
    renderCashCounts();
    setWorkDate(day);
    paintAddDay();
    spreadsheetGrids.get(el('cashCountTable'))?.selectCell(showCashRow(row), 1);
    setCashVaultStatus(UNSYNCED_TEXT, 'dirty');
    scheduleAutosave('cash');
    showToast(before ? `${formatDateLabel(day)} added with the notes and coins of ${formatDateLabel(before.count_date)}. Change the numbers that are different.` : `${formatDateLabel(day)} added. Type the number of notes and coins.`);
  } finally { addingDay = false; }
}
cashAddButton.addEventListener('click', addCashDay);
el('cashSort').addEventListener('change', event => {
  cashSort = event.target.value === 'asc' ? 'asc' : 'desc';
  try { localStorage.setItem(CASH_SORT_KEY, cashSort); } catch (_) { /* storage blocked */ }
  clearAllSpreadsheetSelections();
  sortCashCounts();
  renderCashCounts();
  const row = cashCounts.find(item => item.clientId === selectedCashClientId) || cashCounts.find(item => item.count_date === workDate());
  if (row) showCashRow(row);
});
el('cashGoTo').addEventListener('change', event => {
  const row = cashCounts.find(item => item.count_date === event.target.value);
  if (!row) return;
  showCashRow(row);
  selectCashCountRow(row.clientId);
});

cashDeleteButton.addEventListener('click', deleteSelectedCashCount);
cashTableBody.addEventListener('input', handleCashCountInput);
cashTableBody.addEventListener('change', handleCashCountInput);
cashTableBody.addEventListener('click', event => {
  const tr = event.target.closest('tr[data-client-id]');
  if (tr) selectCashCountRow(tr.dataset.clientId);
});
el('cashAsOfDate').addEventListener('focus', () => { el('cashAsOfDate').max = localDateString(); });
el('cashAsOfDate').addEventListener('change', () => {
  const box = el('cashAsOfDate'), day = box.value;
  if (day && day > localDateString()) { box.value = goodWorkDate || defaultWorkDate(); futureDateNote(day); return; }
  setWorkDate(day || defaultWorkDate());
});

receivedAddButton.addEventListener('click', () => {
  if (!canEdit('received')) return;
  appendTrailingReceivedRow();
  focusTrailingRow(el('receivedTable'), receivedRows, id => { selectedReceivedClientId = id; });
  updateReceivedToolbar();
});

receivedDeleteButton.addEventListener('click', deleteSelectedReceivedRow);
receivedTableBody.addEventListener('input', handleReceivedInput);
receivedTableBody.addEventListener('change', handleReceivedInput);
receivedTableBody.addEventListener('click', event => {
  const tr = event.target.closest('tr[data-client-id]');
  if (!tr) return;
  selectedReceivedClientId = tr.dataset.clientId;
  receivedTableBody.querySelectorAll('tr[data-client-id]').forEach(row => {
    row.classList.toggle('selected', row.dataset.clientId === selectedReceivedClientId);
  });
  updateReceivedToolbar();
});

document.querySelectorAll('.tab-button').forEach(button => {
  button.addEventListener('click', () => setActiveTab(button.dataset.tab));
});

// Sign out (from the user menu). Unsaved changes are saved first when possible.
async function requestSignOut() {
  persistPendingLocally();
  if (pendingChangeCount() > 0) {
    try { await syncAll(); } catch (_) { /* unsynced rows stay on this device */ }
    if (pendingChangeCount() > 0 && !window.confirm('Some changes could not be synced yet. They stay saved on this device and will sync the next time you sign in. Sign out anyway?')) return;
  }
  signOutToLogin();
}

document.addEventListener('cc:signout', () => requestSignOut());
el('cashStaffCard').addEventListener('click', () => { if (canView('cash_vault')) openCashPeoplePanel(); });
el('cashStaffCard').addEventListener('keydown', event => {
  if ((event.key === 'Enter' || event.key === ' ') && canView('cash_vault')) { event.preventDefault(); openCashPeoplePanel(); }
});
el('closeCashPeoplePanel').addEventListener('click', () => el('cashPeopleDialog').close());
el('cashPeopleDialog').addEventListener('click', event => {
  if (event.target === el('cashPeopleDialog')) el('cashPeopleDialog').close();
});
el('staffForm').addEventListener('submit', submitStaffForm);
el('staffAmount').addEventListener('input', updateStaffPreview);
el('staffDate').addEventListener('change', () => { refreshStaffFormBalance(); updateStaffPreview(); });
el('staffAddNewButton').addEventListener('click', () => openStaffForm('new'));
el('staffFormBack').addEventListener('click', closeStaffForm);
el('staffFormCancel').addEventListener('click', closeStaffForm);
el('staffHistoryIcon').addEventListener('click', () => { if (staffState.person) openStaffForm('look', staffState.person, 'history'); });
el('staffSearch').addEventListener('input', () => { if (!cashPeopleLoading) renderCashPeopleData(); });
el('cashPeopleViewDate').addEventListener('click', () => { try { el('cashPeopleViewDate').showPicker(); } catch { /* the box itself */ } });
el('staffIconToggle').addEventListener('click', () => paintStaffIcon(el('staffIconPicker').hidden));
el('staffIconPicker').addEventListener('click', event => {
  const button = event.target.closest('[data-icon],[data-tone]');
  if (!button) return;
  if (button.dataset.icon) { staffState.look = { ...staffState.look, icon: button.dataset.icon }; staffState.lookSet = true; }
  else staffState.look = { ...staffState.look, tone: button.dataset.tone };
  paintStaffIcon();
});
el('staffName').addEventListener('input', () => {
  if (staffState.mode !== 'new' || staffState.lookSet) return;
  const icon = guessIcon(el('staffName').value);
  if (icon !== staffState.look.icon) { staffState.look = { ...staffState.look, icon }; paintStaffIcon(); }
});
el('staffHistoryBack').addEventListener('click', () => showStaffView('list'));
el('staffHistoryAdd').addEventListener('click', () => {
  if (staffState.person) openStaffForm('add', staffState.person, 'history');
});
el('cashPeopleViewDate').addEventListener('change', () => {
  const value = el('cashPeopleViewDate').value;
  if (!value) return;
  cashPeopleViewDate = value;
  loadCashPeopleData({ force: true });
});
el('staffHistoryList').addEventListener('click', async event => {
  const button = event.target.closest('[data-entry-action]');
  if (!button || !canEdit('cash_vault')) return;
  const entry = (staffState.entries || []).find(item => item.id === button.dataset.entryId);
  if (!entry || !staffState.person) return;
  if (!isDateEditable(entry.txn_date)) { warnLockedEdit(button.dataset.entryAction === 'delete' ? 'delete' : 'edit'); return; }
  if (button.dataset.entryAction === 'edit') {
    openStaffForm('edit', staffState.person, 'history', entry);
    return;
  }
  if (!window.confirm(`Delete this entry?\n\n${formatDmy(entry.txn_date)} · ${formatSignedCashAdjustment(entry.amount)} AED${entry.note ? `\n${entry.note}` : ''}`)) return;
  button.disabled = true;
  try {
    const { data, error } = await supabase.rpc('delete_staff_transaction', { p_id: entry.id });
    if (error) throw error;
    showToast('Entry deleted.');
    invalidateCashSummaries();
    await Promise.all([refreshCashSummary(), loadCashPeopleData({ force: true })]);
    openStaffHistory(data || staffState.person.person_id);
  } catch (error) {
    button.disabled = false;
    showToast(explainLedgerError(error) || 'The entry could not be deleted.', true);
  }
});
el('cashPeopleBalanceList').addEventListener('click', event => {
  const button = event.target.closest('[data-staff-action]');
  if (!button) return;
  const person = cashPeople.find(item => item.person_id === button.dataset.personId);
  if (!person) return;
  if (button.dataset.staffAction === 'history') openStaffHistory(person.person_id);
  else openStaffForm('add', person, 'list');
});

/* ------------------------------------------------------------------ */
/* Excel export: Cash Vault, Expenses and Received (all dates, all rows) */
/* ------------------------------------------------------------------ */

function excelDateCell(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? ''));
  if (!match) return value ?? '';
  const serial = Math.round((Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) - Date.UTC(1899, 11, 30)) / 86400000);
  return { t: 'n', v: serial, z: 'dd/mm/yyyy' };
}

function buildExportSheet(XLSX, columns, records, valueFor) {
  const matrix = [columns.map(column => column.label)];
  records.forEach(record => {
    matrix.push(columns.map(column => {
      if (column.kind === 'date') return excelDateCell(record[column.field]);
      return valueFor(record, column);
    }));
  });
  const sheet = XLSX.utils.aoa_to_sheet(matrix, { sheetStubs: false });
  sheet['!cols'] = columns.map(column => ({
    wch: column.kind === 'date' ? 12 : column.kind === 'text' ? 18 : Math.max(8, column.label.length + 2)
  }));
  return sheet;
}

// range = null → every date; { from, to } → only rows dated within (inclusive) + Summary sheet.
async function exportToExcel(range = null) {
  const button = el('exportExcelButton');
  if (!currentUser) return;
  button.disabled = true;
  const originalLabel = button.innerHTML;
  button.textContent = 'Preparing…';
  try {
    if (pendingChangeCount() > 0) await syncAll();
    const optional = promise => promise.then(result => result.rows).catch(() => []);
    const staffExport = canView('cash_vault')
      ? Promise.all([fetchAllRows('staff_balance_transactions', ['txn_date', 'created_at', 'id']), fetchAllRows('cash_people', ['name', 'id'])]).catch(() => [[], []])
      : Promise.resolve([[], []]);
    const [XLSX, cashRecords, expenseRecords, receivedRecords, refundRecords, collectionRecords, [staffRecords, staffPeople]] = await Promise.all([
      import(new URL('./vendor/sheetjs/xlsx.js', import.meta.url).href),
      canView('cash_vault') ? fetchAllRows('cash_vault_counts', ['count_date', 'id']) : [],
      canView('expenses') ? fetchAllRows('expense_records', ['sort_order', 'created_at', 'id']) : [],
      canView('received') ? fetchAllRows('received_records', ['sort_order', 'created_at', 'id']) : [],
      optional(loadRefunds(range || {})),
      canView('received') ? optional(loadCollectionReports(range || {})) : [],
      staffExport
    ]);
    const within = value => !range || (value >= range.from && value <= range.to);
    const cash = cashRecords.filter(record => within(record.count_date));
    const expenses = expenseRecords.filter(record => within(record.entry_date));
    const received = receivedRecords.filter(record => within(record.entry_date));

    // Empty and zero amounts are left as truly empty cells (like the sheet on screen).
    const numberOrBlank = value => { const number = Number(value); return value === '' || value == null || !Number.isFinite(number) || number === 0 ? null : number; };
    const textOrBlank = value => (value == null || String(value).trim() === '' ? null : value);
    const workbook = XLSX.utils.book_new();

    if (range) {
      const sumBy = (list, fields) => list.reduce((sum, record) => sum + Math.round(calculateTotal(record, fields) * 100), 0) / 100;
      const byType = (list, fields) => {
        const map = new Map();
        list.forEach(record => { const type = record.transaction_type || 'Cash'; map.set(type, (map.get(type) || 0) + Math.round(calculateTotal(record, fields) * 100)); });
        return [...map.entries()].sort((a, b) => b[1] - a[1]).map(([type, cents]) => [`  ${type}${cashTypeNames.has(type) ? ' (cash)' : ''}`, cents / 100]);
      };
      const lastCount = cash.slice().sort((a, b) => String(a.count_date).localeCompare(String(b.count_date))).pop();
      const summary = [
        [companySettings.name],
        ['Collection Center export', `${formatDmy(range.from)} – ${formatDmy(range.to)}`],
        ['Created', new Date().toLocaleString('en-GB')],
        [],
        ['Received total', sumBy(received, RECEIVING_AMOUNT_FIELDS), `${received.length} entries`], ...byType(received, RECEIVING_AMOUNT_FIELDS),
        [],
        ['Expenses total', sumBy(expenses, AMOUNT_FIELDS), `${expenses.length} entries`], ...byType(expenses, AMOUNT_FIELDS),
        [],
        ['Net (received − expenses)', Math.round((sumBy(received, RECEIVING_AMOUNT_FIELDS) - sumBy(expenses, AMOUNT_FIELDS)) * 100) / 100],
        ['Cash counts in range', cash.length, lastCount ? `last ${formatDmy(lastCount.count_date)}: ${(calculateCashCountCents(lastCount) / 100).toFixed(2)}` : ''],
        ['Card refunds in range', refundRecords.reduce((sum, item) => sum + Number(item.amount || 0), 0), `${refundRecords.length} refunds`]
      ];
      const sheet = XLSX.utils.aoa_to_sheet(summary);
      sheet['!cols'] = [{ wch: 34 }, { wch: 16 }, { wch: 30 }];
      XLSX.utils.book_append_sheet(workbook, sheet, 'Summary');
    }
    if (canView('cash_vault')) {
      XLSX.utils.book_append_sheet(workbook, buildExportSheet(XLSX, CASH_COUNT_COLUMNS, cash, (record, column) => {
        if (column.kind === 'total') return numberOrBlank(calculateCashCountCents(record) / 100);
        return numberOrBlank(record[column.field]);
      }), 'Cash Vault');
    }
    if (canView('expenses')) {
      XLSX.utils.book_append_sheet(workbook, buildExportSheet(XLSX, COLUMNS, expenses, (record, column) => {
        if (column.kind === 'total') return numberOrBlank(Number(calculateTotal(record, AMOUNT_FIELDS).toFixed(2)));
        if (column.kind === 'amount') return numberOrBlank(record[column.field]);
        return textOrBlank(record[column.field]);
      }), 'Expenses');
    }
    if (canView('received')) {
      XLSX.utils.book_append_sheet(workbook, buildExportSheet(XLSX, RECEIVING_COLUMNS, received, (record, column) => {
        if (column.kind === 'total') return numberOrBlank(Number(calculateTotal(record, RECEIVING_AMOUNT_FIELDS).toFixed(2)));
        if (column.kind === 'amount') return numberOrBlank(record[column.field]);
        return textOrBlank(record[column.field]);
      }), 'Received');
    }
    if (staffRecords.length) {
      // Staff Balance entries (restorable with ⬆ Restore)
      const names = new Map(staffPeople.map(person => [person.id, person.name]));
      const rowsOut = [['Date', 'Staff', 'Amount', 'Note'],
        ...staffRecords.filter(item => within(item.txn_date)).map(item => [excelDateCell(item.txn_date), names.get(item.person_id) || '', Number(item.amount) || 0, textOrBlank(item.note)])];
      const sheet = XLSX.utils.aoa_to_sheet(rowsOut);
      sheet['!cols'] = [{ wch: 12 }, { wch: 22 }, { wch: 12 }, { wch: 40 }];
      XLSX.utils.book_append_sheet(workbook, sheet, 'Staff Balance');
    }
    if (refundRecords.length) {
      const rowsOut = [['Refund date', 'Original date', 'Type', 'Card', 'Customer', 'Contract', 'Amount', 'Fee returned', 'Net effect', 'ARN', 'Auth', 'Email', 'Phone', 'Emailed', 'WhatsApp'],
        ...refundRecords.map(item => [excelDateCell(item.refund_date), item.original_date ? excelDateCell(item.original_date) : null, item.txn_type, `${item.card_brand} ****${item.card_last4}`, textOrBlank(item.customer_name), textOrBlank(item.contract_no), numberOrBlank(item.amount), numberOrBlank(item.fee_returned), numberOrBlank(item.net_amount), item.arn, item.auth_code, textOrBlank(item.customer_email), textOrBlank(item.customer_phone), item.emailed_at ? new Date(item.emailed_at).toLocaleString('en-GB') : null, item.whatsapp_at ? new Date(item.whatsapp_at).toLocaleString('en-GB') : null])];
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rowsOut), 'Refunds');
    }
    if (collectionRecords.length) {
      const c = value => (value == null ? null : numberOrBlank(value / 100));
      const rowsOut = [['Date', 'Caryaati non-cash', 'Link', 'Link report', 'Card (POS)', 'Bank POS report', 'Bank transfer', 'Cash (Caryaati)', 'Link fees', 'POS fees', 'Refunds', 'Link net', 'Bank net payable', 'Differences', 'Entries added'],
        ...collectionRecords.map(item => { const t = item.totals || {}; return [excelDateCell(item.report_date), c(t.nonCash), c(t.link), c(t.linkReport), c(t.pos), c(t.posReport), c(t.bank), c(t.cash), c(t.linkFees), c(t.posFees), c(t.refunds), c(t.linkNet), c(t.posNet), (t.linkDiff || 0) + (t.posDiff || 0) ? ((t.linkDiff || 0) + (t.posDiff || 0)) / 100 : null, item.entries_added || null]; })];
      XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rowsOut), 'Collections');
    }
    const fileName = range ? `Collection-Center-${range.from}_to_${range.to}.xlsx` : `Collection-Center-${localDateString()}.xlsx`;
    XLSX.writeFile(workbook, fileName);

    const unsaved = pendingChangeCount() > 0;
    showToast(unsaved
      ? 'Excel downloaded. Some changes were still being saved — export again in a moment to include them.'
      : range ? `Excel downloaded: ${formatDmy(range.from)} – ${formatDmy(range.to)} (${expenses.length} expenses, ${received.length} received).` : 'Excel file downloaded.');
  } catch (error) {
    showToast(`Excel export failed: ${explainLedgerError(error)}`, true);
  } finally {
    button.disabled = false;
    button.innerHTML = PCRAed.mark(originalLabel);
  }
}

// ⬇ Excel → menu: full workbook, or a date range.
const exportMenu = el('exportMenu');
function presetRange(name) {
  const today = new Date();
  const iso = date => localDateString(date);
  const y = today.getFullYear();
  const m = today.getMonth();
  if (name === 'this-month') return { from: iso(new Date(y, m, 1)), to: iso(today) };
  if (name === 'last-month') return { from: iso(new Date(y, m - 1, 1)), to: iso(new Date(y, m, 0)) };
  if (name === 'last-7') { const start = new Date(today); start.setDate(start.getDate() - 6); return { from: iso(start), to: iso(today) }; }
  return { from: iso(new Date(y, 0, 1)), to: iso(today) };
}
function toggleExportMenu(show) {
  const open = show ?? exportMenu.hidden;
  exportMenu.hidden = !open;
  el('exportExcelButton').setAttribute('aria-expanded', String(open));
  if (open && !el('exportFrom').value) {
    const range = presetRange('this-month');
    el('exportFrom').value = range.from;
    el('exportTo').value = range.to;
  }
}
el('exportExcelButton').addEventListener('click', event => { event.stopPropagation(); toggleExportMenu(); });
exportMenu.addEventListener('click', event => {
  const chip = event.target.closest('[data-range]');
  if (chip) {
    const range = presetRange(chip.dataset.range);
    el('exportFrom').value = range.from;
    el('exportTo').value = range.to;
    exportMenu.querySelectorAll('[data-range]').forEach(button => button.classList.toggle('on', button === chip));
    return;
  }
  const action = event.target.closest('[data-export]')?.dataset.export;
  if (action === 'full') { toggleExportMenu(false); exportToExcel(null); }
  else if (action === 'range') {
    let from = el('exportFrom').value;
    let to = el('exportTo').value;
    if (!from || !to) { showToast('Choose both dates for the range.', true); return; }
    if (from > to) [from, to] = [to, from];
    toggleExportMenu(false);
    exportToExcel({ from, to });
  }
});
exportMenu.addEventListener('input', () => exportMenu.querySelectorAll('[data-range]').forEach(button => button.classList.remove('on')));
document.addEventListener('mousedown', event => {
  if (!exportMenu.hidden && !exportMenu.contains(event.target) && !el('exportExcelButton').contains(event.target)) toggleExportMenu(false);
});
document.addEventListener('keydown', event => { if (event.key === 'Escape' && !exportMenu.hidden) toggleExportMenu(false); });
window.addEventListener('beforeunload', event => {
  persistPendingLocally();
  if (pendingChangeCount() > 0 || syncPromise || bulkTypeInFlight) { event.preventDefault(); event.returnValue = ''; }
});
window.addEventListener('pagehide', () => persistPendingLocally());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    persistPendingLocally();
    if (pendingChangeCount() > 0) syncAll(); // best effort when the tab is hidden or closed
  } else if (currentUser && !el('cashVaultPane').classList.contains('hidden')) {
    refreshCashSummary();
  }
});
window.addEventListener('online', () => {
  updateSyncIndicator();
  if (currentUser && pendingChangeCount() > 0) syncAll();
});
window.addEventListener('offline', updateSyncIndicator);
// Picks up changes made by other users / devices while the Cash Vault is open.
setInterval(() => {
  if (!currentUser || document.visibilityState !== 'visible') return;
  if (el('cashVaultPane').classList.contains('hidden')) return;
  refreshCashSummary();
}, 60000);

// ---------------------------------------------------------------------------
// Type-ahead: while typing a Supplier / Name / Merchant, complete it from the rows above
// (most recent first). The completed part is selected, so Enter/Tab accepts it and
// typing on or pressing Backspace discards it. Choosing a Supplier also fills in
// TRN# and Name from its most recent row when those cells are still empty.
// ---------------------------------------------------------------------------
function autocompleteInput(event, input, sourceRows, currentRow, field) {
  if (event.type !== 'input' || event.inputType !== 'insertText') return;
  if (input.type !== 'text' || document.activeElement !== input) return;
  const typed = input.value;
  if (!typed.trim()) return;
  if (input.selectionStart !== typed.length || input.selectionEnd !== typed.length) return;
  const lower = typed.toLowerCase();
  for (let index = sourceRows.length - 1; index >= 0; index -= 1) {
    const candidate = sourceRows[index];
    if (candidate === currentRow) continue;
    const text = String(candidate[field] ?? '');
    if (text.length > typed.length && text.toLowerCase().startsWith(lower)) {
      input.value = typed + text.slice(typed.length);
      try { input.setSelectionRange(typed.length, input.value.length); } catch (_) { /* ignore */ }
      return;
    }
  }
}

// ---- TRN of the suppliers (v124, trn-check.js) ----
let trnCache = null;
const trnChecked = () => { try { return trnCheck.checked(); } catch (_) { return {}; } };   // a first drawing before the panel exists
const trnMap = () => (trnCache = trnCache || trnIndex(rows));
function trnChanged() { trnCache = null; clearTimeout(trnChanged.timer); trnChanged.timer = setTimeout(paintTrnState, 250); }
// The TRN for a row, from the other entries of the same supplier. '' = nothing to fill in.
function trnFor(row) {
  const others = trnIndex(rows.filter(other => other !== row && supplierKey(other.supplier) === supplierKey(row.supplier))).get(supplierKey(row.supplier));
  const best = bestTrn(others), now = trnKey(row.trn_number); if (!best) return '';
  if (!now) return best.shown;
  // the TRN on the row belongs to the supplier it had before → the new supplier's TRN replaces it
  if (!others.trns.has(now) && rows.some(other => other !== row && trnKey(other.trn_number) === now && supplierKey(other.supplier) !== supplierKey(row.supplier))) return best.shown;
  return '';
}
// Pasted suppliers: one pass over all entries, also for a paste of hundreds of rows.
function fillTrns(list) {
  if (!list.length) return 0;
  const fresh = new Set(list), known = trnIndex(rows.filter(row => !fresh.has(row))), owners = new Map(); let filled = 0;
  known.forEach(s => s.trns.forEach((_, k) => { if (!owners.has(k)) owners.set(k, new Set()); owners.get(k).add(s.key); }));
  list.forEach(row => {
    if (isRowLocked(row, 'entry_date')) return;
    const s = known.get(supplierKey(row.supplier)), best = bestTrn(s), now = trnKey(row.trn_number);
    if (!best || (now && (s.trns.has(now) || !owners.has(now)))) return;
    row.trn_number = best.shown; row._dirty = true; filled += 1;
  });
  return filled;
}
function paintTrnState() {
  const button = el('trnCheckButton'); if (!button) return;
  const list = [...trnMap().values()], checked = trnChecked(), bad = list.filter(s => trnConflict(s, checked)).length;
  const missing = bad ? 0 : list.reduce((n, s) => n + (s.trns.size ? s.missing.length : 0), 0);
  button.classList.toggle('hidden', !bad && !missing);
  button.classList.toggle('bad', bad > 0);
  button.textContent = bad ? `${bad} supplier${bad === 1 ? '' : 's'} with different TRNs` : `${missing} TRN${missing === 1 ? '' : 's'} missing`;
  tableBody.querySelectorAll('tr[data-client-id]').forEach(tr => {
    const row = rows.find(item => item.clientId === tr.dataset.clientId), cell = tr.querySelector('[data-field="trn_number"], [data-trn-cell]'); if (row && cell) markTrnCell(cell, row);
  });
}
function trnWarning(row) {
  if (!trnKey(row.trn_number) && !supplierKey(row.supplier)) return '';
  const s = trnMap().get(supplierKey(row.supplier)); if (!trnConflict(s, trnChecked())) return '';
  return `${s.name} has ${s.trns.size} different TRNs: ${[...s.trns.values()].map(t => `${t.shown} (${t.rows.length})`).join(', ')} — use “TRN check” above to correct them`;
}
function markTrnCell(cell, row) { const why = trnKey(row.trn_number) ? trnWarning(row) : ''; cell.classList.toggle('trn-diff', Boolean(why)); if (why) cell.title = why; else cell.removeAttribute('title'); }

function autofillFromSupplier(row, tr) {
  const key = supplierKey(row.supplier);
  if (!key || isRowLocked(row, 'entry_date')) return;
  const trn = trnFor(row);
  let name = '';
  if (!String(row.spent_by ?? '').trim()) {
    for (let index = rows.length - 1; index >= 0 && !name; index -= 1) {
      const other = rows[index];
      if (other !== row && supplierKey(other.supplier) === key && String(other.spent_by ?? '').trim()) name = other.spent_by;
    }
  }
  const setField = (field, value) => {
    row[field] = value;
    const input = tr?.querySelector(`[data-field="${field}"]`);
    if (input) input.value = value;
  };
  if (trn) setField('trn_number', trn);
  if (name) setField('spent_by', name);
  if (trn || name) markRowDirty(row);
}

// ---------------------------------------------------------------------------
// Row order: press and hold a row, then drag it up or down. Saved rows store their
// position (sort_order) in the database; the position of a row is placed halfway
// between its new neighbours so only the moved row is updated.
// ---------------------------------------------------------------------------
function computeSortOrder(list, index) {
  const orderOf = item => (item?.sort_order == null || item.sort_order === '' ? null : Number(item.sort_order));
  let previous = null;
  let following = null;
  for (let i = index - 1; i >= 0; i -= 1) { const v = orderOf(list[i]); if (Number.isFinite(v)) { previous = v; break; } }
  for (let i = index + 1; i < list.length; i += 1) { const v = orderOf(list[i]); if (Number.isFinite(v)) { following = v; break; } }
  if (previous !== null && following !== null) {
    const middle = (previous + following) / 2;
    return middle > previous && middle < following ? middle : null;
  }
  if (previous !== null) return previous + 1;
  if (following !== null) return following - 1;
  return 1;
}

function applyMovedOrder(payload, row, list) {
  if (!row._orderMoved) return;
  const order = computeSortOrder(list, list.indexOf(row));
  if (order !== null) payload.sort_order = order;
}

function enableRowReorder({ tableElement, tbody, getRows, render, tableName, dateField, isBlank }) {
  const frame = tableElement.closest('.table-frame');
  const HOLD_MS = 450;
  let pending = null;
  let drag = null;
  let frameRequest = 0;

  const blockTouchScroll = event => { if (drag) event.preventDefault(); };
  const blockMenu = event => { if (pending || drag) event.preventDefault(); };

  function clearIndicators() {
    tbody.querySelectorAll('.drop-before, .drop-after').forEach(node => node.classList.remove('drop-before', 'drop-after'));
  }

  function updateTarget() {
    if (!drag) return;
    const trs = [...tbody.querySelectorAll('tr[data-client-id]')];
    if (!trs.length) return;
    const hit = document.elementFromPoint(drag.x, drag.y)?.closest('tr[data-client-id]');
    let target = null;
    let position = 'after';
    if (hit && tbody.contains(hit)) {
      const rect = hit.getBoundingClientRect();
      target = hit;
      position = drag.y < rect.top + rect.height / 2 ? 'before' : 'after';
    } else if (drag.y < trs[0].getBoundingClientRect().top) {
      target = trs[0]; position = 'before';
    } else if (drag.y > trs[trs.length - 1].getBoundingClientRect().bottom) {
      target = trs[trs.length - 1]; position = 'after';
    } else {
      return;
    }
    clearIndicators();
    drag.target = target;
    drag.position = position;
    if (target !== drag.tr) target.classList.add(position === 'before' ? 'drop-before' : 'drop-after');
  }

  function tick() {
    if (!drag) return;
    const rect = frame.getBoundingClientRect();
    const topEdge = rect.top + 80;
    if (drag.y < topEdge) frame.scrollTop -= Math.min(24, Math.max(4, (topEdge - drag.y) / 3));
    else if (drag.y > rect.bottom - 48) frame.scrollTop += Math.min(24, Math.max(4, (drag.y - (rect.bottom - 48)) / 3));
    updateTarget();
    frameRequest = requestAnimationFrame(tick);
  }

  function activate() {
    if (!pending) return;
    const row = getRows().find(item => item.clientId === pending.tr.dataset.clientId);
    if (!row) { stop(); return; }
    if (!canEdit(sectionOf(tableName)) || isBlank?.(row)) { stop(); return; }
    if (isRowLocked(row, dateField)) { warnLockedEdit(); stop(); return; }
    drag = { row, tr: pending.tr, x: pending.x, y: pending.y, target: null, position: 'after' };
    draggingClientId = row.clientId;
    pending = null;
    cancelSpreadsheetDrag();
    drag.tr.classList.add('row-dragging');
    document.body.classList.add('reordering-rows');
    try { navigator.vibrate?.(15); } catch (_) { /* not supported */ }
    frameRequest = requestAnimationFrame(tick);
  }

  function onMove(event) {
    if (pending) {
      pending.x = event.clientX;
      pending.y = event.clientY;
      if (Math.hypot(event.clientX - pending.startX, event.clientY - pending.startY) > 6) stop();
    } else if (drag) {
      drag.x = event.clientX;
      drag.y = event.clientY;
      updateTarget();
    }
  }

  async function onUp() {
    const finished = drag;
    stop();
    if (!finished || !finished.target || finished.target === finished.tr) return;
    const list = getRows();
    const from = list.indexOf(finished.row);
    let to = list.findIndex(item => item.clientId === finished.target.dataset.clientId) + (finished.position === 'after' ? 1 : 0);
    if (from < 0 || to < 0) return;
    if (from < to) to -= 1;
    if (to === from) return;

    const snapshot = list.slice();
    list.splice(from, 1);
    list.splice(to, 0, finished.row);
    const restore = () => { list.splice(0, list.length, ...snapshot); render(); };

    if (!finished.row.id) {
      finished.row._orderMoved = true;
      render();
      return;
    }
    const order = computeSortOrder(list, to);
    if (order === null) {
      restore();
      showToast('The row could not be placed there. Move it a little further up or down.', true);
      return;
    }
    render();
    const { data, error } = await supabase.from(tableName).update({ sort_order: order }).eq('id', finished.row.id).select('sort_order').single();
    if (error) {
      restore();
      showToast(`The row could not be moved: ${explainLedgerError(error)}.`, true);
      return;
    }
    finished.row.sort_order = Number(data.sort_order);
    showToast('Row moved.');
  }

  function stop() {
    if (pending) clearTimeout(pending.timer);
    pending = null;
    cancelAnimationFrame(frameRequest);
    if (drag) drag.tr.classList.remove('row-dragging');
    tbody.querySelector('tr.row-dragging')?.classList.remove('row-dragging');
    draggingClientId = null;
    clearIndicators();
    document.body.classList.remove('reordering-rows');
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUpHandler);
    window.removeEventListener('pointercancel', onCancelHandler);
    window.removeEventListener('touchmove', blockTouchScroll);
    window.removeEventListener('contextmenu', blockMenu, true);
    drag = null;
  }

  const onUpHandler = () => { onUp(); };
  const onCancelHandler = () => { stop(); };

  tbody.addEventListener('pointerdown', event => {
    if (event.button !== 0 || pending || drag || !canEdit(sectionOf(tableName))) return;
    const tr = event.target.closest('tr[data-client-id]');
    if (!tr || tr.querySelector('td.cell-editing')) return;
    pending = {
      tr, startX: event.clientX, startY: event.clientY, x: event.clientX, y: event.clientY,
      timer: setTimeout(activate, HOLD_MS)
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUpHandler);
    window.addEventListener('pointercancel', onCancelHandler);
    window.addEventListener('touchmove', blockTouchScroll, { passive: false });
    window.addEventListener('contextmenu', blockMenu, true);
  });
}


// Values come from the data model, so selections that run off screen (rows that are
// not rendered) still sum and copy correctly.
function modelTotalText(config, row) {
  if (config.cashTotals) return (calculateCashCountCents(row) / 100).toFixed(2);
  return formatBlankIfZero(calculateTotal(row, config.amountFields));
}

function modelCellText(config, rowIndex, colIndex) {
  const row = config.getRows()[rowIndex];
  const column = config.columns[colIndex];
  if (!row || !column) return '';
  const value = row[column.field];
  switch (column.kind) {
    case 'total': return modelTotalText(config, row);
    case 'date': return String(value || localDateString());
    case 'select': return String(value || 'Cash');
    case 'amount': return value === '' || value == null || Number(value) === 0 ? '' : String(value);
    default: return value == null ? '' : String(value);
  }
}

function modelCellNumber(config, rowIndex, colIndex) {
  const column = config.columns[colIndex];
  if (!column || !config.sumKinds.includes(column.kind)) return null;
  const raw = modelCellText(config, rowIndex, colIndex).replace(/,/g, '').trim();
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw)) return null;
  return Number(raw);
}

function formatSelectionSum(value, auto) {
  const rounded = Math.round(value * 100) / 100;
  return rounded.toLocaleString('en-US', {
    minimumFractionDigits: auto && Number.isInteger(rounded) ? 0 : 2,
    maximumFractionDigits: 2
  });
}

// Shows the sum of the numeric cells in a multi-cell selection in the footer line.
function updateSelectionSum(config, range) {
  const node = el(config.sumElementId);
  config.lastRange = range;
  if (range) config.rememberedRange = range;
  if (!node) return;
  const hide = () => { node.textContent = ''; node.classList.add('hidden'); };
  if (!range || (range.minRow === range.maxRow && range.minCol === range.maxCol)) { hide(); return; }
  let sumCents = 0;
  let count = 0;
  for (let r = range.minRow; r <= range.maxRow; r += 1) {
    for (let c = range.minCol; c <= range.maxCol; c += 1) {
      const value = modelCellNumber(config, r, c);
      if (value == null) continue;
      sumCents += Math.round(value * 100);
      count += 1;
    }
  }
  if (!count) { hide(); return; }
  setText(node, `Sum ${formatSelectionSum(sumCents / 100, config.sumAuto)} · ${count} value${count === 1 ? '' : 's'}`);
  node.classList.remove('hidden');
}

// Delete / Backspace / Ctrl+X: clears free-entry cells (text, amounts, quantities)
// in the data model, including rows that are scrolled out of view.
function clearRangeValues(config, range, sheet) {
  if (!canEdit(sectionOf(config.autosaveKey))) return;
  const list = config.getRows();
  const clearable = new Set(['text', 'amount', 'quantity']);
  let lockedHit = false;
  const touched = [];
  for (let r = range.minRow; r <= range.maxRow; r += 1) {
    const model = list[r];
    if (!model) continue;
    if (config.isLocked?.(model)) { lockedHit = true; continue; }
    let changed = false;
    for (let c = range.minCol; c <= range.maxCol; c += 1) {
      const column = config.columns[c];
      if (!column || !clearable.has(column.kind)) continue;
      if (modelCellText(config, r, c) === '') continue;
      model[column.field] = '';
      changed = true;
    }
    if (changed) {
      model._dirty = true;
      model._isNew = Boolean(model._isNew || !model.id);
      touched.push(r);
    }
  }
  if (lockedHit) warnLockedEdit();
  if (!touched.length) return;
  touched.forEach(index => sheet.updateRow(index));
  config.setDirtyStatus();
  config.afterChange?.();
  scheduleAutosave(config.autosaveKey);
}

function sheetFor(tableElement) {
  return sheets.get(tableElement) || null;
}

function registerSpreadsheet(tableElement, config) {
  const paste = payload => applyGridPaste(config, payload);
  const refreshSum = () => updateSelectionSum(config, config.lastRange);
  tableElement.tBodies[0]?.addEventListener('input', refreshSum);
  tableElement.tBodies[0]?.addEventListener('change', refreshSum);
  let grid = null;
  const sheet = createVirtualSheet({
    table: tableElement,
    getRows: config.getRows,
    buildRow: config.buildRow,
    columnCount: config.columns.length,
    emptyHtml: config.emptyHtml,
    estimatedRowHeight: config.rowHeight,
    onRendered: () => grid?.repaint()
  });
  grid = createSpreadsheetGrid(tableElement, {
    columns: config.columns,
    getRowCount: () => config.getRows().length,
    getRowElement: index => sheet.rowElement(index),
    getRenderedRange: () => sheet.renderedRange(),
    ensureRowVisible: index => sheet.scrollToRow(index),
    getCellText: (row, col) => modelCellText(config, row, col),
    onClear: range => { clearRangeValues(config, range, sheet); refreshSum(); },
    onPaste: paste,
    onCopy: showCopyToast,
    onSelectionChange: range => updateSelectionSum(config, range),
    onLockedEdit: rowIndex => {
      const model = config.getRows()[rowIndex];
      if (model && config.isLocked?.(model)) warnLockedEdit();
    }
  });
  spreadsheetGrids.set(tableElement, grid);
  sheets.set(tableElement, sheet);
  sheetConfigs.set(tableElement, config);
  return sheet;
}

const sheets = new Map();
const sheetConfigs = new Map();

const expenseSheet = registerSpreadsheet(table, {
  columns: COLUMNS,
  amountFields: AMOUNT_FIELDS,
  getRows: () => expView || rows,
  buildRow: createExpenseRowElement,
  rowHeight: 32,
  emptyHtml: () => (colFilters.expenses.size ? 'No expense entries match the column filters. <button type="button" class="df-clear-inline" data-colf-clear-inline="expenses">Clear filters</button>' : expView ? `No expense entries for ${escapeHtml(dateFilterLabel('expenses', true))}. <button type="button" class="df-clear-inline" data-df-clear="expenses">Show all dates</button>` : 'No expense entries yet. Select “Add row” to create your first entry.'),
  makeRow: () => viewRow('expenses', makeEmptyRow()),
  autosaveKey: 'expenses',
  sumElementId: 'expensesSelectionSum',
  sumKinds: ['amount', 'total'],
  isLocked: row => isRowLocked(row, 'entry_date'),
  render: renderTable,
  setDirtyStatus: () => { setSheetStatus(UNSYNCED_TEXT, 'dirty'); updateToolbar(); }
});
const receivedSheet = registerSpreadsheet(el('receivedTable'), {
  columns: RECEIVING_COLUMNS,
  amountFields: RECEIVING_AMOUNT_FIELDS,
  getRows: () => recView || receivedRows,
  buildRow: createReceivedRowElement,
  rowHeight: 36,
  emptyHtml: () => (colFilters.received.size ? 'No received entries match the column filters. <button type="button" class="df-clear-inline" data-colf-clear-inline="received">Clear filters</button>' : recView ? `No received entries for ${escapeHtml(dateFilterLabel('received', true))}. <button type="button" class="df-clear-inline" data-df-clear="received">Show all dates</button>` : 'No received entries yet. Select “Add row” to create your first entry.'),
  makeRow: () => viewRow('received', makeEmptyReceivedRow()),
  autosaveKey: 'received',
  sumElementId: 'receivedSelectionSum',
  sumKinds: ['amount', 'total'],
  isLocked: row => isRowLocked(row, 'entry_date'),
  render: renderReceivedTable,
  setDirtyStatus: () => {
    receivedSheetStatus.textContent = UNSYNCED_TEXT;
    receivedSheetStatus.classList.add('dirty');
    receivedSheetStatus.classList.remove('error');
    updateReceivedToolbar();
  }
});
const cashSheet = registerSpreadsheet(el('cashCountTable'), {
  columns: CASH_COUNT_COLUMNS,
  cashTotals: true,
  getRows: () => cashCounts,
  buildRow: buildCashCountRow,
  rowHeight: 36,
  emptyHtml: 'No daily cash counts yet. Select “+” to add the first day.',
  afterChange: () => updateCashCountedSummary(),
  autosaveKey: 'cash',
  sumElementId: 'cashSelectionSum',
  sumKinds: ['quantity', 'total'],
  sumAuto: true,
  isLocked: row => isRowLocked(row, 'count_date'),
  render: renderCashCounts,
  setDirtyStatus: () => { setCashVaultStatus(UNSYNCED_TEXT, 'dirty'); updateCashCountToolbar(); updateCashCountedSummary(); }
});
// ---------------------------------------------------------------------------
// Change type of many rows at once (Expenses / Received → "Change type")
// ---------------------------------------------------------------------------
// Rows come from the cells you selected in the sheet (click the first row, Shift+click
// the last, or drag), or from every row of one date. Only rows inside the edit window
// can change. Saved rows are updated with one database request per 300 rows; Available
// Cash follows the change exactly (Bank → Cash adds the rows to the cash total, etc.).
const typeChange = { ledger: 'expenses', scope: 'selection', date: '', from: '', to: '' };

const typeChangeContext = ledger => ledger === 'received'
  ? { ledger, list: () => receivedRows, table: el('receivedTable'), sheet: receivedSheet, amountFields: RECEIVING_AMOUNT_FIELDS, isBlank: isBlankReceivedRow, tableName: 'received_records', label: 'Received', kind: 'received' }
  : { ledger, list: () => rows, table, sheet: expenseSheet, amountFields: AMOUNT_FIELDS, isBlank: isBlankExpenseRow, tableName: 'expense_records', label: 'Expenses', kind: 'expense' };

function typeChangeRange(context) {
  const range = sheetConfigs.get(context.table)?.rememberedRange;
  if (!range) return null;
  const last = Math.min(range.maxRow, context.list().length - 1);
  return last >= range.minRow ? { first: range.minRow, last } : null;
}

// Works out exactly which rows would change and why others are skipped.
function planTypeChange() {
  const context = typeChangeContext(typeChange.ledger);
  const list = context.list();
  let candidates = [];
  if (typeChange.scope === 'selection') {
    const range = typeChangeRange(context);
    if (range) candidates = list.slice(range.first, range.last + 1);
  } else if (typeChange.date) {
    candidates = list.filter(row => String(row.entry_date).slice(0, 10) === typeChange.date);
  }
  const plan = { context, change: [], locked: 0, blank: 0, already: 0, filtered: 0, total: candidates.length, cashDeltaCents: 0 };
  const asOf = workDate();
  for (const row of candidates) {
    if (context.isBlank(row)) { plan.blank += 1; continue; }
    const current = row.transaction_type || 'Cash';
    if (typeChange.from && current !== typeChange.from) { plan.filtered += 1; continue; }
    if (typeChange.to && current === typeChange.to) { plan.already += 1; continue; }
    if (isRowLocked(row, 'entry_date')) { plan.locked += 1; continue; }
    plan.change.push(row);
    if (typeChange.to) {
      const before = ledgerSnapshot(row, context.amountFields);
      const delta = snapshotContribution({ ...before, type: typeChange.to }, asOf) - snapshotContribution(before, asOf);
      plan.cashDeltaCents += context.ledger === 'received' ? delta : -delta;
    }
  }
  return plan;
}

function openTypeChange(ledger) {
  if (!canEdit(ledger)) { showToast('You have view-only access to this sheet.', true); return; }
  const context = typeChangeContext(ledger);
  typeChange.ledger = ledger;
  typeChange.scope = typeChangeRange(context) ? 'selection' : 'date';
  typeChange.date = typeChange.date || workDate();
  typeChange.from = '';
  typeChange.to = '';
  el('typeChangeTitle').textContent = `Change type · ${context.label}`;
  renderTypeChange();
  el('typeChangePanel').showModal();
}

function renderTypeChange() {
  const plan = planTypeChange();
  const context = plan.context;
  const range = typeChangeRange(context);
  const types = typesForLedger(context.ledger);
  const list = context.list();
  const usedTypes = [...new Set(list.map(row => row.transaction_type || 'Cash'))];
  const fromOptions = [...new Set([...types.map(type => type.name), ...usedTypes])];
  const firstDate = range ? formatDmy(list[range.first]?.entry_date) : '';
  const lastDate = range ? formatDmy(list[range.last]?.entry_date) : '';
  const count = plan.change.length;
  const notes = [];
  if (plan.locked) notes.push(`${plan.locked} older than the edit window (locked)`);
  if (plan.already) notes.push(`${plan.already} already ${escapeHtml(typeChange.to)}`);
  if (plan.filtered) notes.push(`${plan.filtered} of another type`);
  if (plan.blank) notes.push(`${plan.blank} empty`);
  const cashText = !typeChange.to || !plan.cashDeltaCents ? ''
    : `Available Cash will ${plan.cashDeltaCents > 0 ? 'increase' : 'decrease'} by AED ${formatCashMoney(Math.abs(plan.cashDeltaCents) / 100)}.`;

  el('typeChangeBody').innerHTML = PCRAed.mark(`
    <div class="sp-toolbar ap-tight"><span class="sp-section-label">1 · ROWS</span></div>
    <label class="ri-choice ${range ? '' : 'ap-disabled'}"><input type="radio" name="tcScope" value="selection" ${typeChange.scope === 'selection' ? 'checked' : ''} ${range ? '' : 'disabled'}>
      <span><strong>Selected rows</strong><small>${range ? `${range.last - range.first + 1} row${range.last === range.first ? '' : 's'} · rows ${range.first + 1}–${range.last + 1}${firstDate ? ` · ${firstDate}${lastDate !== firstDate ? ` to ${lastDate}` : ''}` : ''}` : 'Select cells in the rows first (click the first row, Shift+click the last), then open Change type'}</small></span></label>
    <label class="ri-choice"><input type="radio" name="tcScope" value="date" ${typeChange.scope === 'date' ? 'checked' : ''}>
      <span><strong>All rows dated</strong><small>Every ${escapeHtml(context.label)} row with this date</small></span>
      <input class="tc-date" type="date" value="${escapeHtml(typeChange.date)}" aria-label="Date"></label>
    <div class="sp-field tc-from"><label for="tcFrom">Only rows that are currently</label>
      <select id="tcFrom"><option value="">Any type</option>${fromOptions.map(name => `<option value="${escapeHtml(name)}" ${typeChange.from === name ? 'selected' : ''}>${escapeHtml(name)}</option>`).join('')}</select></div>

    <div class="sp-toolbar ap-tight"><span class="sp-section-label">2 · NEW TYPE</span></div>
    <div class="tc-types">
      ${types.map(type => `<label class="tc-type ${typeChange.to === type.name ? 'on' : ''}"><input type="radio" name="tcTo" value="${escapeHtml(type.name)}" ${typeChange.to === type.name ? 'checked' : ''}><strong>${escapeHtml(type.name)}</strong><small>${type.counts_as_cash ? 'Counts as cash' : 'Not cash'}</small></label>`).join('')}
    </div>
    ${canSettings() ? '<p class="sp-help">Need another type? Add it in Settings → Payment types.</p>' : ''}

    <div class="tc-summary ${count && typeChange.to ? 'ready' : ''}">
      <strong>${typeChange.to ? `${count} row${count === 1 ? '' : 's'} will change to ${escapeHtml(typeChange.to)}` : `${count} row${count === 1 ? '' : 's'} can change`}</strong>
      ${notes.length ? `<small>Skipped: ${notes.join(' · ')}</small>` : ''}
      ${cashText ? `<small>${cashText}</small>` : ''}
    </div>
    <p class="sp-message" id="typeChangeMessage" role="status" aria-live="polite"></p>
    <div class="sp-actions"><button class="sp-btn sp-btn-primary" type="button" id="typeChangeApply" ${count && typeChange.to && !bulkTypeInFlight ? '' : 'disabled'}>${typeChange.to && count ? `Change ${count} row${count === 1 ? '' : 's'}` : 'Change type'}</button><button class="sp-btn" type="button" data-close-panel>Cancel</button></div>`);
}

async function applyTypeChange() {
  const plan = planTypeChange();
  const target = typeChange.to;
  if (!plan.change.length || !target) return;
  const { context } = plan;
  const bulk = [];
  plan.change.forEach(row => {
    const savedAndClean = Boolean(row.id) && !row._dirty;
    row.transaction_type = target;
    row._dirty = true;
    if (savedAndClean) { row._bulk = true; bulk.push(row); }
  });
  context.sheet.refresh();
  persistPendingLocally();
  scheduleCashPositionRender();
  el('typeChangePanel').close();
  const total = plan.change.length;
  showToast(`Changing ${total} row${total === 1 ? '' : 's'} to ${target}…`);
  if (plan.change.length > bulk.length) scheduleAutosave(context.ledger); // new / already edited rows

  if (!bulk.length) return;
  bulkTypeInFlight += 1;
  updateSyncIndicator();
  let failed = 0;
  try {
    await runLedgerTask(async () => {
      for (let start = 0; start < bulk.length; start += 300) {
        const chunk = bulk.slice(start, start + 300).filter(row => context.list().includes(row) && row.id);
        if (!chunk.length) continue;
        const { data, error } = await supabase.from(context.tableName)
          .update({ transaction_type: target })
          .in('id', chunk.map(row => row.id))
          .select('id, transaction_type, updated_at');
        const done = new Map((error ? [] : data || []).map(record => [record.id, record]));
        chunk.forEach(row => {
          const record = done.get(row.id);
          row._bulk = false;
          if (!record) { failed += 1; return; } // stays dirty: normal autosave retries it
          const before = row._base ?? null;
          const after = before ? { ...before, type: record.transaction_type } : ledgerSnapshot({ ...row, transaction_type: record.transaction_type }, context.amountFields);
          recordLedgerCommit(context.kind === 'received' ? 'received' : 'expense', before, after);
          row._base = after;
          row.updated_at = record.updated_at;
          row._dirty = (row.transaction_type || 'Cash') !== record.transaction_type;
        });
      }
    });
  } finally {
    bulk.forEach(row => { row._bulk = false; });
    bulkTypeInFlight -= 1;
  }
  context.sheet.refresh();
  persistPendingLocally();
  scheduleCashPositionRender();
  scheduleSummaryRefresh();
  updateSyncIndicator();
  if (failed) {
    showToast(`${total - failed} changed to ${target}. ${failed} could not be updated in one go and will be saved one by one.`, true);
    scheduleAutosave(context.ledger);
  } else {
    showToast(`${total} row${total === 1 ? '' : 's'} changed to ${target}.`);
  }
}

// ---- Formula bar (full content of the selected cell) + selection-based buttons ----------
const formulaBar = el('formulaBar');
const formulaRef = el('formulaRef');
const formulaInput = el('formulaInput');
const FORMULA_EDITABLE_KINDS = new Set(['text', 'amount', 'quantity']);
let formulaCell = null; // { table, row, col, config, editable, original }

function formulaDisplayText(config, row, col) {
  const column = config.columns[col];
  const text = modelCellText(config, row, col);
  if (column?.kind === 'date') return formatDmy(text);
  if (column?.kind === 'total') {
    const number = Number(String(text).replace(/,/g, ''));
    return text === '' || !Number.isFinite(number) ? text : number.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  return text;
}

function cellControl(info) {
  const sheet = sheets.get(info.table);
  let tr = sheet?.rowElement(info.row);
  if (!tr) { sheet?.scrollToRow(info.row); tr = sheet?.rowElement(info.row); }
  return tr?.cells[info.col]?.querySelector('input, textarea') || null;
}

function updateFormulaBar(info) {
  if (document.activeElement === formulaInput && formulaCell && info && info.table === formulaCell.table && info.row === formulaCell.row && info.col === formulaCell.col) return;
  const config = info ? sheetConfigs.get(info.table) : null;
  const model = config?.getRows()[info.row];
  const column = config?.columns[info.col];
  if (!config || !model || !column) {
    formulaCell = null;
    formulaRef.textContent = '—';
    formulaInput.value = '';
    formulaInput.readOnly = true;
    formulaBar.classList.add('is-empty');
    formulaBar.classList.remove('is-editable');
    return;
  }
  const editable = FORMULA_EDITABLE_KINDS.has(column.kind) && canEdit(sectionOf(config.autosaveKey)) && !config.isLocked?.(model);
  const value = formulaDisplayText(config, info.row, info.col);
  formulaCell = { table: info.table, row: info.row, col: info.col, config, editable, original: value };
  const { minRow, maxRow, minCol, maxCol } = info.range;
  const many = (maxRow - minRow + 1) * (maxCol - minCol + 1);
  const cashCell = config.autosaveKey === 'cash' ? `${String.fromCharCode(65 + info.col)}${info.row + 2}` : '';   // like the cell of an Excel sheet
  formulaRef.textContent = `${cashCell || `${column.label} · ${info.row + 1}`}${many > 1 ? ` (+${many - 1})` : ''}`;
  formulaRef.title = `${column.label}, row ${info.row + 1}${many > 1 ? ` · ${many} cells selected` : ''}`;
  formulaInput.value = value;
  formulaInput.readOnly = !editable;
  formulaInput.title = value;
  formulaBar.classList.remove('is-empty');
  formulaBar.classList.toggle('is-editable', editable);
}

function updateChangeTypeButtons(info) {
  [['expenses', table, 'changeTypeExpensesButton'], ['received', el('receivedTable'), 'changeTypeReceivedButton']].forEach(([ledger, tableElement, id]) => {
    const columns = sheetConfigs.get(tableElement)?.columns || [];
    const typeCol = columns.findIndex(column => column.kind === 'select');
    const show = Boolean(info && info.table === tableElement && typeCol >= 0
      && info.range.minCol === typeCol && info.range.maxCol === typeCol && canEdit(ledger));
    el(id).classList.toggle('hidden', !show);
    if (show) {
      const count = info.range.maxRow - info.range.minRow + 1;
      el(id).textContent = `⇄ Change type${count > 1 ? ` (${count})` : ''}`;
    }
  });
}

onActiveCellChange(info => {
  updateFormulaBar(info);
  updateChangeTypeButtons(info);
  Object.keys(DELETE_TARGETS).forEach(updateDeleteButton);
});

// Typing in the formula bar writes straight into the cell (and autosaves like the cell).
formulaInput.addEventListener('input', () => {
  if (!formulaCell?.editable) return;
  const control = cellControl(formulaCell);
  if (!control) return;
  control.value = formulaInput.value;
  control.dispatchEvent(new Event('input', { bubbles: true }));
  formulaInput.title = formulaInput.value;
});
formulaInput.addEventListener('change', () => {
  if (!formulaCell?.editable) return;
  cellControl(formulaCell)?.dispatchEvent(new Event('change', { bubbles: true }));
});
formulaInput.addEventListener('keydown', event => {
  if (event.key === 'Enter') {
    event.preventDefault();
    formulaInput.dispatchEvent(new Event('change'));
    if (formulaCell) formulaCell.original = formulaInput.value;
    refocusActiveGrid();
  } else if (event.key === 'Escape') {
    event.preventDefault();
    if (formulaCell?.editable && formulaInput.value !== formulaCell.original) {
      formulaInput.value = formulaCell.original;
      formulaInput.dispatchEvent(new Event('input'));
      formulaInput.dispatchEvent(new Event('change'));
    }
    refocusActiveGrid();
  }
});
// Typing directly in a cell keeps the bar in step.
document.addEventListener('input', event => {
  if (!formulaCell || event.target === formulaInput) return;
  const cell = event.target instanceof Element ? event.target.closest('td') : null;
  if (!cell || !formulaCell.table.contains(cell)) return;
  const config = formulaCell.config;
  if (config.getRows()[formulaCell.row]?.clientId !== cell.parentElement?.dataset.clientId || cell.cellIndex !== formulaCell.col) return;
  formulaInput.value = formulaDisplayText(config, formulaCell.row, formulaCell.col);
  formulaCell.original = formulaInput.value;
});

// ---- Global search + date search -------------------------------------------------------
// Searches every loaded row of Expenses and Received (all dates). Results open the row in
// its sheet with the matching cell selected.
const searchInput = el('globalSearchInput');
const searchBox = el('globalSearch');
const searchResults = el('globalSearchResults');
const SEARCH_LIMIT_STEP = 30;
let searchTimer = null;
let searchLimits = {};
let searchActiveIndex = -1;
let searchItems = [];

const SEARCH_SOURCES = [
  { key: 'expenses', label: 'Expenses', section: 'expenses', tab: 'expenses', columns: COLUMNS, amountFields: AMOUNT_FIELDS, list: () => rows, blank: row => isBlankExpenseRow(row), loaded: () => expensesLoaded, load: () => loadExpenses(), table: () => table,
    title: row => row.supplier || row.spent_by || '(no supplier)', sub: row => [row.spent_by, row.invoice_number && `Inv# ${row.invoice_number}`, row.trn_number && row.trn_number !== '---' ? `TRN ${row.trn_number}` : ''].filter(Boolean).join(' · ') },
  { key: 'received', label: 'Received', section: 'received', tab: 'received', columns: RECEIVING_COLUMNS, amountFields: RECEIVING_AMOUNT_FIELDS, list: () => receivedRows, blank: row => isBlankReceivedRow(row), loaded: () => receivedLoaded, load: () => loadReceived(), table: () => el('receivedTable'),
    title: row => row.name || row.merchant || '(no name)', sub: row => row.merchant || '' }
];

function searchHaystack(source, row) {
  const parts = [formatDmy(row.entry_date), row.entry_date, row.transaction_type];
  source.columns.forEach(column => {
    if (column.kind === 'text') parts.push(row[column.field]);
    else if (column.kind === 'amount') {
      const value = Number(row[column.field]);
      if (value) parts.push(String(value), value.toFixed(2), value.toLocaleString('en-US', { minimumFractionDigits: 2 }));
    }
  });
  const total = calculateTotal(row, source.amountFields);
  if (total) parts.push(String(Number(total.toFixed(2))), total.toFixed(2), total.toLocaleString('en-US', { minimumFractionDigits: 2 }));
  return parts.filter(Boolean).join('   ').toLowerCase();
}

// Which column to select when a result is opened: the first one containing a search word.
function matchingColumn(source, row, tokens) {
  if (!tokens.length) return 0;
  const index = source.columns.findIndex(column => {
    if (column.kind === 'text') return tokens.some(token => String(row[column.field] ?? '').toLowerCase().includes(token));
    if (column.kind === 'amount') { const value = Number(row[column.field]); return value && tokens.some(token => String(value).includes(token) || value.toFixed(2).includes(token)); }
    if (column.kind === 'select') return tokens.some(token => String(row.transaction_type ?? '').toLowerCase().includes(token));
    return false;
  });
  return index >= 0 ? index : 1;
}

function highlight(text, tokens) {
  let html = escapeHtml(text);
  tokens.forEach(token => {
    if (!token) return;
    const pattern = new RegExp(escapeHtml(token).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    html = html.replace(pattern, match => `<mark>${match}</mark>`);
  });
  return html;
}

const searchMoney = value => Number(value || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function runSearch() {
  const query = searchInput.value.trim().toLowerCase();
  searchBox.classList.toggle('has-query', Boolean(query));
  if (!query) { closeSearch(); return; }
  const tokens = query.split(/\s+/).filter(Boolean);
  const pending = SEARCH_SOURCES.filter(source => canView(source.section) && !source.loaded());
  pending.forEach(source => { Promise.resolve(source.load()).then(() => { if (!searchResults.hidden) runSearch(); }).catch(() => {}); });
  searchItems = [];
  const groups = SEARCH_SOURCES.filter(source => canView(source.section)).map(source => {
    const list = source.list();
    const hits = [];
    let totalCents = 0;
    let cashCents = 0;
    list.forEach((row, index) => {
      if (source.blank(row)) return;
      const hay = searchHaystack(source, row);
      if (!tokens.every(token => hay.includes(token))) return;
      const cents = Math.round(calculateTotal(row, source.amountFields) * 100);
      totalCents += cents;
      if (cashTypeNames.has(row.transaction_type || 'Cash')) cashCents += cents;
      hits.push({ row, index });
    });
    return { source, hits, totalCents, cashCents };
  });
  const parts = [];
  const filterText = `“${escapeHtml(searchInput.value.trim())}”`;
  const totalHits = groups.reduce((sum, group) => sum + group.hits.length, 0);
  parts.push(`<div class="gs-head"><strong>${totalHits} result${totalHits === 1 ? '' : 's'}</strong><span>${filterText}</span>${pending.length ? '<span class="gs-loading">loading…</span>' : ''}<button type="button" class="gs-clear" data-search-action="clear">Clear</button></div>`);
  groups.forEach(group => {
    if (!group.hits.length) return;
    const limit = searchLimits[group.source.key] || SEARCH_LIMIT_STEP;
    const shown = group.hits.slice(-limit).reverse(); // newest first
    parts.push(`<div class="gs-group"><span>${group.source.label} · ${group.hits.length}</span><span>${PCRAed.amt(searchMoney(group.totalCents / 100))}</span></div>`);
    shown.forEach(({ row, index }) => {
      const position = searchItems.push({ source: group.source, clientId: row.clientId, index, col: matchingColumn(group.source, row, tokens) }) - 1;
      const total = calculateTotal(row, group.source.amountFields);
      parts.push(`<button type="button" class="gs-item" role="option" data-search-index="${position}">
        <span class="gs-date-col">${escapeHtml(formatDmy(row.entry_date))}</span>
        <span class="gs-main"><strong>${highlight(group.source.title(row), tokens)}</strong><small>${highlight(group.source.sub(row), tokens)}</small></span>
        <span class="gs-amount"><strong>${highlight(searchMoney(total), tokens)}</strong><small class="${cashTypeNames.has(row.transaction_type || 'Cash') ? 'gs-cash' : ''}">${highlight(row.transaction_type || 'Cash', tokens)}</small></span>
      </button>`);
    });
    if (group.hits.length > shown.length) parts.push(`<button type="button" class="gs-more" data-search-action="more" data-source="${group.source.key}">Show ${Math.min(SEARCH_LIMIT_STEP, group.hits.length - shown.length)} more of ${group.hits.length - shown.length}</button>`);
  });
  if (!totalHits) parts.push(`<p class="gs-empty">${pending.length ? 'Loading entries…' : 'No entries found.'}</p>`);
  searchResults.innerHTML = PCRAed.mark(parts.join(''));
  searchResults.hidden = false;
  searchActiveIndex = -1;
}

function scheduleSearch() {
  clearTimeout(searchTimer);
  searchLimits = {};
  searchTimer = setTimeout(runSearch, 120);
}

function closeSearch() {
  searchResults.hidden = true;
  searchActiveIndex = -1;
}

function openSearchResult(item) {
  if (!item) return;
  closeSearch();
  setActiveTab(item.source.tab);
  // A filtered sheet that hides this entry goes back to "All dates" first.
  const shownList = item.source.key === 'expenses' ? expView : item.source.key === 'received' ? recView : null;
  if (shownList && !shownList.some(row => row.clientId === item.clientId)) setDateFilter(item.source.key, { mode: 'all' });
  const list = item.source.key === 'expenses' ? (expView || rows) : item.source.key === 'received' ? (recView || receivedRows) : item.source.list();
  let index = list.findIndex(row => row.clientId === item.clientId);
  if (index < 0) index = item.index;
  const tableElement = item.source.table();
  requestAnimationFrame(() => {
    sheets.get(tableElement)?.scrollToRow(index);
    requestAnimationFrame(() => spreadsheetGrids.get(tableElement)?.selectCell(index, item.col));
  });
}

function moveSearchFocus(step) {
  const buttons = [...searchResults.querySelectorAll('.gs-item')];
  if (!buttons.length) return;
  searchActiveIndex = (searchActiveIndex + step + buttons.length) % buttons.length;
  buttons.forEach((button, i) => button.classList.toggle('active', i === searchActiveIndex));
  buttons[searchActiveIndex].scrollIntoView({ block: 'nearest' });
}

searchInput.addEventListener('input', scheduleSearch);
searchInput.addEventListener('focus', () => { if (searchInput.value.trim()) runSearch(); });
[searchInput].forEach(input => input.addEventListener('keydown', event => {
  if (event.key === 'ArrowDown') { event.preventDefault(); if (searchResults.hidden) runSearch(); moveSearchFocus(1); }
  else if (event.key === 'ArrowUp') { event.preventDefault(); moveSearchFocus(-1); }
  else if (event.key === 'Enter') {
    event.preventDefault();
    const target = searchActiveIndex >= 0 ? searchActiveIndex : 0;
    const button = searchResults.querySelectorAll('.gs-item')[target];
    if (button) openSearchResult(searchItems[Number(button.dataset.searchIndex)]);
  } else if (event.key === 'Escape') {
    if (!searchResults.hidden) { event.preventDefault(); closeSearch(); }
    else if (searchInput.value) { searchInput.value = ''; searchBox.classList.remove('has-query'); }
  }
}));
searchResults.addEventListener('mousedown', event => event.preventDefault()); // keep focus in the box
searchResults.addEventListener('click', event => {
  const item = event.target.closest('.gs-item');
  if (item) { openSearchResult(searchItems[Number(item.dataset.searchIndex)]); return; }
  const action = event.target.closest('[data-search-action]');
  if (!action) return;
  if (action.dataset.searchAction === 'more') {
    searchLimits[action.dataset.source] = (searchLimits[action.dataset.source] || SEARCH_LIMIT_STEP) + SEARCH_LIMIT_STEP;
    runSearch();
  } else if (action.dataset.searchAction === 'clear') {
    searchInput.value = '';
    searchBox.classList.remove('has-query');
    closeSearch();
    searchInput.focus();
  }
});
document.addEventListener('mousedown', event => {
  if (!searchResults.hidden && !searchBox.contains(event.target)) closeSearch();
});
document.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k') {
    if (!currentUser) return;
    event.preventDefault();
    searchInput.focus();
    searchInput.select();
  }
});

el('changeTypeExpensesButton').addEventListener('click', () => openTypeChange('expenses'));
el('changeTypeReceivedButton').addEventListener('click', () => openTypeChange('received'));
el('typeChangePanel').addEventListener('click', event => {
  if (event.target === el('typeChangePanel') || event.target.closest('[data-close-panel]')) el('typeChangePanel').close();
  if (event.target.closest('#typeChangeApply')) applyTypeChange();
});
el('typeChangePanel').addEventListener('change', event => {
  const target = event.target;
  if (target.name === 'tcScope') typeChange.scope = target.value;
  else if (target.name === 'tcTo') typeChange.to = target.value;
  else if (target.id === 'tcFrom') typeChange.from = target.value;
  else if (target.classList.contains('tc-date')) { typeChange.date = target.value; typeChange.scope = 'date'; }
  renderTypeChange();
});
el('closeTypeChangePanel').addEventListener('click', () => el('typeChangePanel').close());

const accountPanel = createAccountPanel({
  prs: { get title() { return prsIntegration.title; }, summary: () => prsIntegration.summary(), renderSettings: (...a) => prsIntegration.renderSettings(...a) },
  callAccess,
  canSettings: () => canSettings(),
  showToast,
  signOut: () => requestSignOut(),
  getPaymentTypes: () => paymentTypes,
  paymentTypesManaged: () => paymentTypesManaged,
  updatePaymentType,
  addPaymentType,
  deletePaymentType,
  onProfileChanged: profile => { currentUser = { ...currentUser, name: profile.name, avatar: profile.avatar }; },
  getCompany: () => ({ ...companySettings }),
  companyManaged: () => companyManaged,
  saveCompany
});

// Restore from an Excel backup (administrator): see restore.js
const restorePanel = createRestore({
  backend: supabase,
  loadXLSX: () => import(new URL('./vendor/sheetjs/xlsx.js', import.meta.url).href),
  columns: { expenses: COLUMNS, received: RECEIVING_COLUMNS, cash: CASH_COUNT_COLUMNS },
  amountFields: { expenses: AMOUNT_FIELDS, received: RECEIVING_AMOUNT_FIELDS },
  quantityFields: CASH_QUANTITY_FIELDS,
  getPaymentTypes: () => paymentTypes,
  reloadPaymentTypes,
  showToast,
  canEdit,
  isOwner: () => perm('cc.backup', 'import'),
  editStart: () => editCutoffDate(),
  flush: async () => { if (pendingChangeCount() > 0) await syncAll(); }
});
el('restoreButton')?.addEventListener('click', () => restorePanel.open());

// v124: Expenses → TRN check
const trnCheck = createTrnCheck({
  call: (name, args) => callApi(name, args),
  showToast,
  rows: () => rows,
  canEdit: () => canEdit('expenses') && canChange('expenses'),
  changed: trnChanged,
  goTo: clientId => openSearchResult({ source: SEARCH_SOURCES.find(source => source.key === 'expenses'), clientId, index: rows.findIndex(row => row.clientId === clientId), col: COLUMNS.findIndex(column => column.field === 'trn_number') }),
  // saved through the normal way (history of every entry is kept); entries the user may not edit are left alone
  setTrn(jobs) {
    let count = 0;
    jobs.forEach(([row, trn]) => { if (!rows.includes(row) || isRowLocked(row, 'entry_date')) return; row.trn_number = trn; row._dirty = true; count += 1; });
    if (count) { renderTable(); setSheetStatus(UNSYNCED_TEXT, 'dirty'); scheduleAutosave('expenses'); }
    return count;
  }
});
el('trnCheckButton').addEventListener('click', () => trnCheck.open());

// v121: Cash Vault → Check dates
const cashRepair = createCashRepair({
  call: (name, args) => callApi(name, args),
  showToast,
  ask: askBox,
  loadXLSX: () => import(new URL('./vendor/sheetjs/xlsx.js', import.meta.url).href),
  readCashSheet: (XLSX, wb) => readCashSheet(XLSX, wb, CASH_COUNT_COLUMNS, CASH_QUANTITY_FIELDS),
  canFix: () => canWrite && canEdit('cash_vault'),
  screenRows: () => { const aside = readCashAside(); return aside.length ? aside : cashCounts.filter(row => row._dirty && !isBlankCashRow(row)); },
  hasAside: () => readCashAside().length > 0 || cashCounts.some(row => row._dirty && row._clash),
  dropAside: async () => { clearCashAside(); await reloadCashCountRows(); requestSync(0); },
  onFixed: async state => { clearCashAside(); await reloadCashCountRows(); lastSyncError = ''; retryAttempt = 0; requestSync(0); setCashVaultStatus('All changes saved'); updateSyncIndicatorSoon(); paintCashNote(state); showToast(state.undone ? 'The last correction was undone.' : `${state.changed} daily count${state.changed === 1 ? '' : 's'} corrected.`); }
});
// The changes that could not be saved are dealt with: a copy stays on this device under another name.
function clearCashAside() {
  cashCounts.forEach(row => { row._dirty = false; });
  try {
    const aside = localStorage.getItem(cashAsideKey());
    if (aside) { localStorage.setItem(`${cashAsideKey()}:done`, aside); localStorage.removeItem(cashAsideKey()); }
    const store = readPendingStore(); if (store?.cash?.length) localStorage.setItem(pendingStorageKey(), JSON.stringify({ ...store, cash: [] }));
  } catch (_) { /* storage blocked */ }
}
async function openCashRepair() {
  // normal changes are saved first, so both sides are complete
  if (!cashCounts.some(row => row._clash) && cashCounts.some(row => row._dirty && !isBlankCashRow(row))) await syncAll();
  cashRepair.open();
}
el('checkCashDatesButton').addEventListener('click', openCashRepair);
el('cashDatesNote').addEventListener('click', event => {
  const act = event.target.closest('[data-cash-note]')?.dataset.cashNote;
  if (act === 'check') openCashRepair();
  if (act === 'undo') cashRepair.undo().catch(error => showToast(`Could not be undone: ${error.message}`, true));
});

const userStorageKey = name => `expense-vault:${name}:${currentUser?.id || currentUser?.label || 'user'}`;
function collectionTypeMap() {
  try { return JSON.parse(localStorage.getItem(userStorageKey('collection-types')) || '{}') || {}; } catch (_) { return {}; }
}

const refundMessenger = createRefundMessenger({
  getCompany: () => ({ ...companySettings }),
  updateRefund,
  showToast
});

setupReceiptImport({
  canWrite: () => canEdit('expenses') && permissions.import,
  // every bank POS report read in the import is kept at once (sales + refund lines with ARN / auth),
  // and refunds the bank made move to Refunded by themselves (SQL_019)
  ingestBankReport: async report => {
    try {
      const res = await callApi('cc_bank_report_ingest', { p_report: { date: report.date, file: report.fileName || '',
        txns: (report.txns || []).map(t => ({ date: t.date, card: t.cardNo, type: t.type, auth: t.auth, arn: t.arn, cents: t.cents, netCents: t.refund && Number.isFinite(t.netCents) ? t.netCents : undefined, voided: !!t.voided, refund: !!t.refund })) } });
      const moved = res.refunded || [];
      // the same report imported again: complete the Received rows it can identify (card + amount + day)
      let applied = null;
      try { applied = await enrichReceivedFromBank(report); } catch (_) { applied = null; }
      logImport({ kind: 'bank', files: [report.fileName || ''], period_from: (report.dates || [report.date])[0] || report.date, period_to: report.dateTo || report.date,
        counts: { lines: (report.txns || []).length, stored: res.lines || 0, refunds_moved: moved.length, enriched: applied?.enriched.length || 0, unchanged: applied?.unchanged || 0,
                  conflicts: applied?.conflicts.length || 0, unmatched: applied?.unmatched.length || 0 },
        details: { enriched: applied?.enriched || [], conflicts: applied?.conflicts || [], refunds: moved.map(r => r.contract_no) } });
      if (applied?.enriched.length || applied?.conflicts.length) showToast(`Bank report: ${applied.enriched.length} Received entr${applied.enriched.length === 1 ? 'y' : 'ies'} completed with auth / ARN (no new rows)${applied.conflicts.length ? ` · ${applied.conflicts.length} conflict(s) left for review` : ''}.`, !!applied.conflicts.length && !applied.enriched.length);
      if (moved.length) showToast(`${moved.length} deposit refund${moved.length === 1 ? '' : 's'} found in this bank report and moved to “Refunded”: ${moved.map(r => 'CN ' + r.contract_no).join(', ')}. Tell the customers from Refunds.`);
      try { depositRefunds.invalidate(); if (moved.length) depositRefunds.refresh(); } catch (_) { /* not ready */ }
      return res;
    } catch (error) { if (!/cc_bank_report_ingest|Could not find/i.test(error?.message || '')) showToast(`The bank report could not be stored for refunds: ${error.message}`, true); return null; }
  },
  // v102: refunds of the payment-link report — stored like bank POS refunds (pos_refund lines, type "Payment-link refund"),
  // then the same automatic match moves the deposit refund of that card / payment to "Refunded"
  ingestLinkRefunds: async report => {
    try {
      const list = report.refunds || [];
      const res = await callApi('cc_bank_report_ingest', { p_report: { date: report.date, file: report.fileName || '',
        txns: list.map(t => ({ date: t.originalDate || t.date, card: t.cardNo, type: 'Payment-link refund', auth: t.auth, arn: t.arn, cents: t.cents, netCents: Number.isFinite(t.netCents) ? t.netCents : undefined, voided: false, refund: true })) } });
      const moved = res.refunded || [];
      // v121: refunds saved earlier with another day (e.g. the day of the original payment) get the day of this report
      let fixed = { refunds: 0 };
      try {
        fixed = await callApi('cc_refund_days_apply', { p_rows: list.map(t => ({ arn: t.arn || '', auth: t.auth || '', card: String(t.cardNo || ''), cents: Math.abs(t.cents) })), p_date: report.date, p_confirmed: report.dayFrom === 'confirmed by you' });
      } catch (error) { fixed = { refunds: 0, error: error.message }; }
      logImport({ kind: 'link_refunds', files: [report.fileName || ''], period_from: report.date, period_to: report.date,
        counts: { refunds: list.length, stored: res.lines || 0, refunds_moved: moved.length }, details: { refunds: moved.map(r => r.contract_no) } });
      const said = moved.length ? `Payment-link report: ${list.length} refund${list.length === 1 ? '' : 's'} — ${moved.length} deposit refund${moved.length === 1 ? '' : 's'} moved to “Refunded”: ${moved.map(r => 'CN ' + r.contract_no).join(', ')}. Tell the customers from Refunds.`
        : `Payment-link report: ${list.length} refund${list.length === 1 ? '' : 's'} kept for Refunds (no deposit refund matched automatically — see “Match bank refunds”).`;
      const dates = fixed.error ? ` The refund dates saved earlier could not be corrected: ${fixed.error}` : fixed.refunds ? ` ${fixed.refunds} refund${fixed.refunds === 1 ? '' : 's'} saved earlier now ${fixed.refunds === 1 ? 'has' : 'have'} the refund date ${formatDmy(report.date)}, also in Expenses and Reports.${fixed.note ? ` ${fixed.note}` : ''}` : '';
      showToast(fixed.refunds && !moved.length ? `Payment-link report:${dates}` : said + dates, Boolean(fixed.error || fixed.note));
      try { depositRefunds.invalidate(); if (moved.length || fixed.refunds) depositRefunds.refresh(); } catch (_) { /* not ready */ }
      if (fixed.refunds) refundDatesChanged();
      return res;
    } catch (error) { showToast(`The payment-link refunds could not be stored: ${error.message}`, true); return null; }
  },
  refunds: {
    cardPaymentsFor,
    lookupBankRefunds: lines => (lines.length ? callApi('cc_bank_refund_lookup', { p_lines: lines }) : Promise.resolve([])),
    loadRefunds,
    insertRefunds,
    saveCollectionReport,
    expenseColumns: () => AMOUNT_COLUMNS,
    messenger: refundMessenger,
    onRefundsChanged: () => reports?.invalidate()
  },
  ensureExpensesLoaded,
  expenseTypes: () => typesForLedger('expenses'),
  isCashType: name => cashTypeNames.has(name),
  existingInvoiceNumbers,
  addExpenseEntries,
  fixExpenseAmount,
  workDate,
  today: () => localDateString(),
  editCutoffDate,
  isDateEditable,
  formatDmy,
  editWindowDays: EDIT_WINDOW_DAYS,
  showToast,
  collections: {
    canAdd: () => canEdit('received') && permissions.import,
    ensureReceivedLoaded,
    existingReceivedVouchers,
    importedReceivedRows,
    deleteImportedReceived,
    receivedHasPart,
    addAuthToReceived,
    enrichReceived,
    enrichReceivedFromBank,
    showConflicts,
    logImport,
    importHistory,
    receivedCashOn,
    addReceivedEntries,
    receivedTypes: () => typesForLedger('received'),
    allTypes: () => (canManagePaymentTypes() ? paymentTypes : typesForLedger('received')),
    canManageTypes: canManagePaymentTypes,
    enableTypeForReceived: name => updatePaymentType(name, { use_in_received: true }),
    addPaymentType,
    openReceived: () => setActiveTab('received'),
    storageKey: userStorageKey,
    matchTolerance: () => { const value = Number(companySettings.match_tolerance); return Number.isFinite(value) && value >= 0 ? Math.min(value, 50) : 1; },
    loadCollectionReportFor,
    userName: () => currentUser?.name || currentUser?.label || ''
  }
});

// v117: PRS rentals ↔ Collection Center. Dormant until an administrator switches it on (Settings)
prsIntegration = createPrsIntegration({
  call: callApi, showToast,
  receivedRows: () => receivedRows,
  receivedColumns: () => RECEIVING_AMOUNT_COLUMNS,
  rowTotal: row => calculateTotal(row, RECEIVING_AMOUNT_FIELDS),
  isCashType: name => cashTypeNames.has(name),
  ensureReceivedLoaded,
  onState: () => { applySectionVisibility(); const n = prsIntegration ? prsIntegration.review() : 0, b = el('prsNavCount'); b.hidden = !n; b.textContent = n; if (prsIntegration && !prsIntegration.enabled() && !el('prsPane').classList.contains('hidden')) setActiveTab(firstVisibleTab()); },
  onSwitch: () => { depositRefunds.refresh(); if (!el('reportsPane').classList.contains('hidden')) reports.show(); if (!el('prsPane').classList.contains('hidden')) prsIntegration.show(); }
});

let reports = null;
reports = createReports({
  today: () => localDateString(),
  collectionTypeMap,
  isCashType: name => cashTypeNames.has(name),
  receivedColumns: () => RECEIVING_AMOUNT_COLUMNS,
  expenseColumns: () => AMOUNT_COLUMNS,
  canViewReceived: () => canView('received'),
  canViewExpenses: () => canView('expenses'),
  receivedRows: () => (prsIntegration ? receivedRows.concat(prsIntegration.rows()) : receivedRows),   // v117: PRS receipts only while the integration is ON
  expenseRows: () => rows,
  cashCounts: () => cashCounts,
  countCents: record => calculateCashCountCents(record),
  ensureCashCountsLoaded: async () => { if (canView('cash_vault') && !cashVaultLoaded) await loadCashVault(); },
  canViewCash: () => canView('cash_vault'),
  loadStaffTransactions,
  loadCashDifferences,
  saveCashDifference,
  postCashAdjustment,
  openSheetOn,
  perm,
  canAdd,
  userName: () => currentUser?.name || currentUser?.label || '',
  getLinkPayouts: () => ({ ...linkPayouts }),
  saveLinkPayout,
  canMarkPayouts: () => canSettings(),
  ensureExpensesLoaded,
  ensureReceivedLoaded,
  loadCollectionReports,
  loadCollectionReportFor,
  loadRefunds,
  getCompany: () => ({ ...companySettings }),
  messenger: refundMessenger,
  call: callApi,                         // v94: refunds of a day
  addExpenseEntries,
  fixExpenseAmount,
  expenseTypeNames: () => typesForLedger('expenses').map(type => type.name),
  showToast
});

// Deposit refunds (v33) — Caryaati "To Refund" report → bank refund file → customer email
async function refundDatesChanged() { try { reports?.invalidate(); if (!expensesLoaded) return; if (pendingChangeCount() > 0) await syncAll(); await loadExpenses(); } catch (_) { /* shown on the next refresh */ } }
const depositRefunds = createDepositRefunds({
  call: callApi,
  today: () => localDateString(),
  showToast,
  loadRefunds,
  loadXLSX: () => import(new URL('./vendor/sheetjs/xlsx.js', import.meta.url).href),
  receivedRows: () => (canView('received') ? receivedRows : []),
  expenseRows: () => (canView('expenses') ? rows : []),
  rowTotal: row => calculateTotal(row, RECEIVING_AMOUNT_FIELDS),
  ensureReceivedLoaded: async () => { if (canView('received')) await ensureReceivedLoaded(); },
  ensureExpensesLoaded: async () => { if (canView('expenses')) await ensureExpensesLoaded(); },
  userName: () => currentUser?.name || currentUser?.label || '',
  // v120: a refund got another date — its entry in Expenses moved with it
  onRefundDates: () => refundDatesChanged(),
  prsOn: () => prsIntegration.enabled(),
  canSettings: () => canSettings(),
  getRefundSettings: () => ({ ...refundSettings }),
  saveRefundSettings
});


enableRowReorder({ tableElement: table, tbody: tableBody, getRows: () => rows, render: renderTable, tableName: 'expense_records', dateField: 'entry_date', isBlank: isBlankExpenseRow });
enableRowReorder({ tableElement: el('receivedTable'), tbody: receivedTableBody, getRows: () => receivedRows, render: renderReceivedTable, tableName: 'received_records', dateField: 'entry_date', isBlank: isBlankReceivedRow });

el('cashAsOfDate').value = goodWorkDate = localDateString();
el('cashAsOfDate').max = localDateString();
syncCashDateControls();
buildTableHeader();
buildReceivingTableHeader();
buildCashTableHeader();

// The person signs in once on the home page. Without a session
// they are sent there; with one, the workspace opens straight away.
async function restoreBrowserSession() {
  if (!hasSession()) { window.location.replace(`${LOGIN_URL}?next=${encodeURIComponent('collection-center/' + location.hash)}`); return; }
  try {
    await loadWorkspace();
    let wanted = (window.location.hash || '').replace('#', '');
    // #summary = Reports → Summary (the day-by-day sheet)
    if (wanted === 'summary') { reports.setMode('summary'); wanted = 'reports'; }
    // v103: #refunds/<id> — one deposit refund (home page notifications / global search)
    const one = /^refunds\/(\d+)$/.exec(wanted);
    if (one) { wanted = 'refunds'; history.replaceState(null, '', '#refunds'); }
    // v118: #received/find/<id> · #expenses/find/<id> — one entry (search of the whole of PRS)
    const entry = /^(received|expenses)\/find\/([\w-]+)$/.exec(wanted);
    if (entry) { wanted = entry[1]; history.replaceState(null, '', '#' + wanted); }
    if (wanted && document.querySelector(`.tab-button[data-tab="${CSS.escape(wanted)}"]`)) setActiveTab(wanted);
    if (one) depositRefunds.openId(Number(one[1]));
    if (entry) {
      const source = SEARCH_SOURCES.find(item => item.key === entry[1]); let tries = 0;
      const find = () => {
        const index = source.list().findIndex(row => String(row.id) === entry[2]);
        if (index >= 0) openSearchResult({ source, clientId: source.list()[index].clientId, index, col: 0 });
        else if (++tries < 60) setTimeout(find, 150);
        else showToast('This entry is not in the sheet any more.', true);
      };
      find();
    }
    document.dispatchEvent(new CustomEvent('cc:ready', { detail: { user: currentUser, permissions } }));
  } catch (error) {
    const message = error?.message || 'Could not open the Collection Center.';
    document.dispatchEvent(new CustomEvent('cc:error', { detail: { message } }));
  } finally {
    authScreen.classList.remove('restoring');
  }
}

restoreBrowserSession();
