/* Modularized from script.js lines 14145-17622 — expense wallets + lazy summaries. Load order must be preserved. */
function expensePublicTransactionReference(id){
  const compact = String(id || "").replace(/[^a-z0-9]/gi, "").toUpperCase();
  return compact ? `EXP-${compact.slice(0, 10)}` : "";
}

function buildExpenseAccountSearchBlob(account){
  const parts = [
    account.person_name || "",
    account.accountType || "",
    account.btcAddress || "",
    account.currency || "",
    cleanExpenseNote(account.principal?.notes),
    account.openingBalance,
    account.addedMoney,
    account.spentMoney,
    account.balance,
    Object.values(normalizeExpenseAccountDetails(account.accountDetails || {}))
  ];
  for (const s of account.spends || []) {
    const meta = s._expenseMeta || expenseMetaFromNotes(s.notes);
    parts.push(
      cleanExpenseNote(s.notes),
      meta.itemName,
      meta.expenseType,
      meta.accountType,
      s.action_amount,
      s.currency,
      expensePublicTransactionReference(s.id),
      Object.values(normalizeExpenseDetails(meta.details || {}))
    );
  }
  for (const t of account.topups || []) {
    parts.push(cleanExpenseNote(t.notes), t.action_amount, t.currency);
  }
  return parts.join(" ").toLowerCase();
}

function expenseSummaryToPrincipalEntry(summary){
  const s = summary || {};
  const notes = upsertExpenseMetaInNote(s.notes || null, {
    accountType: s.account_type || "Bank Account",
    rowType: "ACCOUNT",
    btcAddress: s.btc_address || "",
    btcNetwork: s.btc_network || "",
    customLogoUrl: s.custom_logo_url || "",
    accountDetails: s.account_details || expenseMetaFromNotes(s.notes || "").accountDetails || {}
  });
  return {
    id: s.id,
    group_id: s.group_id,
    direction: "taken",
    entry_kind: "principal",
    person_name: s.account_name,
    currency: s.currency,
    principal_amount: Number(s.opening_balance || 0),
    action_amount: null,
    loan_date: s.account_date,
    action_date: null,
    notes,
    owner_id: currentOwnerId(),
    created_at: s.created_at,
    updated_at: s.updated_at,
    data_origin: s.data_origin === "ledger" ? "ledger" : "domain",
    domain_table: s.data_origin === "ledger" ? null : "expense_accounts",
    is_legacy_meta: s.data_origin === "ledger",
    _expenseLazySummary: true
  };
}

function expenseActivityToEntry(row){
  const r = row || {};
  const isTopup = String(r.row_type || "").toUpperCase() === "TOPUP";
  const existingTax = expenseMetaFromNotes(r.notes || "");
  const rowDetails = normalizeExpenseDetails(r.details || {});
  const hydratedDetails = Object.keys(rowDetails).length ? rowDetails : normalizeExpenseDetails(existingTax.details || {});
  // Keep VAT and optional detail tags from DB notes — partial lazy hydration must never strip them.
  const notes = upsertExpenseMetaInNote(r.notes || null, {
    accountType: r.account_type || existingTax.accountType || "Bank Account",
    rowType: isTopup ? "TOPUP" : "EXPENSE",
    itemName: r.item_name || existingTax.itemName || "",
    expenseType: r.expense_type || existingTax.expenseType || "Other",
    taxApplied: existingTax.taxApplied,
    taxRate: existingTax.taxRate,
    taxMode: existingTax.taxMode,
    taxAmount: existingTax.taxAmount,
    netAmount: existingTax.netAmount,
    grossAmount: existingTax.grossAmount,
    details: hydratedDetails
  });
  return {
    id: r.id,
    group_id: r.group_id,
    direction: "taken",
    entry_kind: "partial",
    person_name: r.account_name,
    currency: r.currency,
    principal_amount: null,
    action_amount: Number(r.amount || 0),
    loan_date: r.activity_date,
    action_date: r.activity_date,
    notes,
    owner_id: currentOwnerId(),
    created_at: r.created_at,
    updated_at: r.updated_at,
    data_origin: "domain",
    domain_table: isTopup ? "expense_topups" : "expense_entries",
    is_legacy_meta: false,
    _expenseLazyActivity: true,
    _expenseMeta: expenseMetaFromNotes(notes)
  };
}

function applyExpenseLazyEntries(principals, actions){
  const scope = LEDGER_SCOPE_EXPENSES;
  const pending = state.entries.filter(entry =>
    entryBelongsToLedgerScope(entry, scope) && entry.id && state.pendingDbSyncIds.has(entry.id)
  );
  const pendingIds = new Set(pending.map(row => row.id));
  const previousScopeRows = state.entries.filter(entry => entryBelongsToLedgerScope(entry, scope));
  unmarkDbSnapshotRows(previousScopeRows);

  const nextPrincipals = (Array.isArray(principals) ? principals : []).filter(row => row?.id && !pendingIds.has(row.id));
  const nextActions = (Array.isArray(actions) ? actions : []).filter(row => row?.id && !pendingIds.has(row.id));
  const merged = nextPrincipals.concat(nextActions);

  state.entries = state.entries
    .filter(entry => !entryBelongsToLedgerScope(entry, scope) || pendingIds.has(entry.id))
    .concat(merged, pending)
    .sort((a, b) => dateStamp(b.created_at || b.action_date || b.loan_date) - dateStamp(a.created_at || a.action_date || a.loan_date));

  markDbSnapshotRows(merged.filter(row => !state.pendingDbSyncIds.has(row.id)));
  state.loadedLedgerScopes.add(scope);
  state.dataSource = "supabase";
  invalidateExpenseAccountsSyncCache();
}

async function fetchExpenseWalletSummariesRpc(){
  const res = unwrapRpcJson(await supabaseRpc("app_list_my_expense_wallet_summaries", {}));
  return Array.isArray(res?.items) ? res.items : [];
}

async function fetchExpenseActivityRpc({ from = null, to = null, search = "", groupId = "", limit = 250, offset = 0 } = {}){
  const args = {
    p_from: from || null,
    p_to: to || null,
    p_search: search || null,
    p_group_id: groupId || null,
    p_limit: limit,
    p_offset: Math.max(0, Number(offset) || 0)
  };
  try {
    const page = unwrapRpcJson(await supabaseRpc("app_list_my_expense_activity_page", args));
    const items = Array.isArray(page?.items) ? page.items : [];
    const total = Math.max(0, Number(page?.total_count) || 0);
    return {
      items,
      hasMore: page?.has_more === true || (!total && items.length >= limit),
      total,
      totalPages: Math.max(1, Number(page?.total_pages) || (total ? Math.ceil(total / Math.max(1, limit)) : 1)),
      serverPaged: Number.isFinite(Number(page?.total_count))
    };
  } catch (error) {
    if (!/app_list_my_expense_activity_page|Could not find the function|PGRST202|404/i.test(String(error?.message || error || ""))) throw error;
    const legacy = unwrapRpcJson(await supabaseRpc("app_list_my_expense_activity", {
      p_from: args.p_from, p_to: args.p_to, p_search: args.p_search,
      p_group_id: args.p_group_id, p_limit: Math.min(2000, limit + args.p_offset + 1)
    }));
    const all = Array.isArray(legacy?.items) ? legacy.items : [];
    const items = all.slice(args.p_offset, args.p_offset + limit);
    const hasMore = all.length > args.p_offset + items.length || items.length >= limit;
    return {
      items,
      hasMore,
      total: hasMore ? 0 : all.length,
      totalPages: hasMore ? Math.max(1, Math.ceil((args.p_offset + items.length + 1) / Math.max(1, limit))) : Math.max(1, Math.ceil(all.length / Math.max(1, limit))),
      serverPaged: false
    };
  }
}


// ── Records opened from a wallet page ─────────────────────────────────────────────────────
// Wallet pages (side panel → Activity) list records straight from the server. To view, edit,
// download or delete one of them, the record (and, for a transfer, its other half) is added to
// the local records as a database copy — marked _expenseOnDemand so it never shows up in any list
// (lists keep showing only what their own query loaded). The next refresh of Expenses replaces
// them with fresh rows. Nothing here writes to the database.
function hydrateExpenseActivityRows(rows){
  if (typeof isExpenseLazyMode !== "function" || !isExpenseLazyMode()) return 0;
  const byId = new Map(state.entries.map(e => [String(e.id), e]));
  const add = [], replace = new Map();
  for (const r of Array.isArray(rows) ? rows : [rows]) {
    if (!r?.id || !r.group_id) continue;
    const t = String(r.row_type || "").toUpperCase();
    if (t !== "TOPUP" && t !== "EXPENSE") continue;
    const old = byId.get(String(r.id));
    // A loaded (listed) row or one waiting to be saved is never replaced; an earlier on-demand
    // copy is refreshed with the newer server row.
    if (old && (!old._expenseOnDemand || state.pendingDbSyncIds?.has?.(old.id))) continue;
    const entry = expenseActivityToEntry(r);
    entry._expenseOnDemand = true;
    if (old) replace.set(String(r.id), entry); else add.push(entry);
    byId.set(String(r.id), entry);
  }
  if (!add.length && !replace.size) return 0;
  if (replace.size) {
    unmarkDbSnapshotRows(state.entries.filter(e => replace.has(String(e.id))));
    state.entries = state.entries.map(e => replace.get(String(e.id)) || e);
  }
  state.entries = state.entries.concat(add);
  markDbSnapshotRows(add.concat([...replace.values()]));
  invalidateExpenseAccountsSyncCache();
  return add.length + replace.size;
}
window.hydrateExpenseActivityRows = hydrateExpenseActivityRows;

const expenseRecordPartnerRows = new Map(); // record id → server row of its transfer partner

/** The server row of the other half of a transfer row (looked up on the partner wallet's day). */
async function fetchExpenseTransferPartnerRow(row, { fresh = false } = {}){
  const id = String(row?.id || "");
  if (!fresh && expenseRecordPartnerRows.has(id)) return expenseRecordPartnerRows.get(id);
  const entry = state.entries.find(e => String(e.id) === id);
  if (!entry) return null;
  const meta = expenseMetaFromNotes(entry.notes || "");
  const out = String(meta.rowType || "").toUpperCase() === "EXPENSE";
  const text = expenseTransferPlainNote(entry.notes);
  const nm = out ? text.match(/Transfer to (.+?)(?::|$)/) : text.match(/Transfer from (.+?)(?::|$)/);
  if (!nm) return null;
  const name = nm[1].trim();
  const day = String(entry.action_date || "").slice(0, 10);
  const wallets = getExpenseAccounts({ applyUiFilters: false }).filter(a => String(a.person_name || "").trim() === name && a.group_id !== entry.group_id);
  const pool = [];
  for (const w of wallets) {
    // The other half is saved with the same date; a wider window covers a date edited on one side.
    const tries = [[day, day], [null, null]];
    for (const [from, to] of tries) {
      try {
        const page = await fetchExpenseActivityRpc({ groupId: w.group_id, from, to, search: from ? "" : (out ? `Transfer from ${entry.person_name}` : `Transfer to ${entry.person_name}`), limit: 200 });
        const rows = (page.items || []).filter(x => String(x.row_type || "").toUpperCase() === (out ? "TOPUP" : "EXPENSE"));
        if (rows.length) { pool.push(...rows); break; }
      } catch (_) {}
    }
  }
  if (!pool.length) { expenseRecordPartnerRows.set(id, null); return null; }
  const candidates = pool.map(x => ({ x, e: expenseActivityToEntry(x) }));
  const best = findExpenseTransferPartner(entry, candidates.map(c => c.e));
  const hit = best ? candidates.find(c => c.e === best)?.x || null : null;
  expenseRecordPartnerRows.set(id, hit);
  return hit;
}

/**
 * Makes one record from a wallet page ready to view, edit, download or delete.
 * type: "expense" | "topup" | "transfer" | "opening". Returns true when the record is available.
 */
async function ensureExpenseRecordReady(type, row, { fresh = false } = {}){
  const id = String(row?.id || "");
  if (!id) return false;
  if (row.row_type && (fresh || !state.entries.some(e => String(e.id) === id))) hydrateExpenseActivityRows([row]);
  if (!state.entries.some(e => String(e.id) === id)) return false;
  if (type === "transfer") {
    const entry = state.entries.find(e => String(e.id) === id);
    // Read the other half from the server unless the one saved together with it is already here.
    if (fresh || !findExpenseTransferPartner(entry, null, { strict: true })) {
      const partner = await fetchExpenseTransferPartnerRow(row, { fresh });
      if (partner) hydrateExpenseActivityRows([partner]);
    }
  }
  return true;
}
window.ensureExpenseRecordReady = ensureExpenseRecordReady;
window.expenseRecordPartnerRow = id => expenseRecordPartnerRows.get(String(id)) || null;

async function fetchExpenseGlobalSearchActivityRpc({ search = "", groupId = "", maxRows = 5000 } = {}){
  const pageSize = 500;
  const cap = Math.max(pageSize, Number(maxRows) || 5000);
  const items = [];
  let offset = 0;
  let hasMore = false;
  while (items.length < cap) {
    const page = await fetchExpenseActivityRpc({
      from: null,
      to: null,
      search,
      groupId,
      limit: Math.min(pageSize, cap - items.length),
      offset
    });
    items.push(...page.items);
    offset += page.items.length;
    hasMore = page.hasMore;
    if (!page.hasMore || page.items.length === 0) break;
  }
  return { items, hasMore };
}

function expenseItemHistoryKey(currency, itemName){
  return `${String(currency || "AED").trim()}||${String(itemName || "").trim().toLowerCase()}`;
}

function isExpenseItemHistoryRpcMissingError(err){
  const msg = String(err?.message || err || "");
  return /app_list_my_expense_item_summaries(?:_page)?|app_list_my_expense_item_history_page(?:_v2)?|Could not find the function|PGRST202|404/i.test(msg);
}

async function fetchExpenseItemSummariesRpc({ from = null, to = null, search = "", groupId = "", limit = 10, offset = 0 } = {}){
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 10));
  const safeOffset = Math.max(0, Number(offset) || 0);
  try {
    const res = unwrapRpcJson(await supabaseRpc("app_list_my_expense_item_summaries_page", {
      p_from: from || null,
      p_to: to || null,
      p_search: search || null,
      p_group_id: groupId || null,
      p_limit: safeLimit,
      p_offset: safeOffset
    }));
    const items = Array.isArray(res?.items) ? res.items : [];
    const total = Math.max(0, Number(res?.total_count) || 0);
    return {
      items,
      total,
      totalPages: Math.max(1, Number(res?.total_pages) || Math.ceil(total / safeLimit) || 1),
      hasMore: res?.has_more === true,
      serverPaged: true
    };
  } catch (error) {
    if (!/app_list_my_expense_item_summaries_page|Could not find the function|PGRST202|404/i.test(String(error?.message || error || ""))) throw error;
    const legacy = unwrapRpcJson(await supabaseRpc("app_list_my_expense_item_summaries", {
      p_from: from || null,
      p_to: to || null,
      p_search: search || null,
      p_group_id: groupId || null
    }));
    const all = Array.isArray(legacy?.items) ? legacy.items : [];
    const items = all.slice(safeOffset, safeOffset + safeLimit);
    return {
      items,
      total: all.length,
      totalPages: Math.max(1, Math.ceil(all.length / safeLimit)),
      hasMore: safeOffset + items.length < all.length,
      serverPaged: false
    };
  }
}

async function fetchExpenseItemHistoryPageRpc({ itemName, currency, from = null, to = null, search = "", groupId = "", limit = 10, offset = 0 } = {}){
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 10));
  const safeOffset = Math.max(0, Number(offset) || 0);
  const args = {
    p_item_name: String(itemName || ""),
    p_currency: String(currency || ""),
    p_from: from || null,
    p_to: to || null,
    p_search: search || null,
    p_group_id: groupId || null,
    p_limit: safeLimit,
    p_offset: safeOffset
  };
  try {
    const page = unwrapRpcJson(await supabaseRpc("app_list_my_expense_item_history_page_v2", args));
    const items = Array.isArray(page?.items) ? page.items : [];
    const total = Math.max(0, Number(page?.total_count) || 0);
    return {
      items,
      hasMore: page?.has_more === true,
      total,
      totalPages: Math.max(1, Number(page?.total_pages) || Math.ceil(total / safeLimit) || 1),
      serverPaged: true
    };
  } catch (error) {
    if (!/app_list_my_expense_item_history_page_v2|Could not find the function|PGRST202|404/i.test(String(error?.message || error || ""))) throw error;
    const page = unwrapRpcJson(await supabaseRpc("app_list_my_expense_item_history_page", args));
    const items = Array.isArray(page?.items) ? page.items : [];
    return { items, hasMore: page?.has_more === true, total: 0, totalPages: 1, serverPaged: false };
  }
}

async function loadExpenseItemSummariesForCurrentQuery({ force = false, page = null } = {}){
  if (!isExpenseLazyMode() || state.expenseLazy.itemHistoryRpcAvailable === false) return null;
  const queryKey = expenseLazyActivityQueryKey();
  const queryChanged = state.expenseLazy.itemSummaryQueryKey !== queryKey;
  const requestedPage = Math.max(1, Number(page || (queryChanged ? 1 : state.expenseLazy.itemSummaryPage) || 1));
  // History v3 uses the item totals for the summary of the selected dates: one page of up to 100.
  const pageSize = window.TriplemExpenseHistory ? 100 : (window.ExpensePagination?.PAGE_SIZE || 10);
  const cacheKey = `${queryKey}::summary-page:${requestedPage}`;
  if (!force && !queryChanged && state.expenseLazy.itemSummaryPageCache?.has?.(cacheKey)) {
    const cached = state.expenseLazy.itemSummaryPageCache.get(cacheKey);
    state.expenseLazy.itemSummaryPage = requestedPage;
    state.expenseLazy.itemSummaries = cached.items || [];
    state.expenseLazy.itemSummaryByKey = new Map(state.expenseLazy.itemSummaries.map(item => [
      expenseItemHistoryKey(item.currency, item.item_name), item
    ]));
    state.expenseLazy.itemSummaryTotal = Number(cached.total || 0);
    state.expenseLazy.itemSummaryTotalPages = Math.max(1, Number(cached.totalPages || 1));
    return state.expenseLazy.itemSummaries;
  }
  const bounds = expenseActivityQueryBounds();
  if (bounds.mode === "history" && state.expenseHistoryRange === "custom" && !bounds.from && !bounds.to) {
    state.expenseLazy.itemSummaryQueryKey = queryKey;
    state.expenseLazy.itemSummaries = [];
    state.expenseLazy.itemSummaryByKey = new Map();
    state.expenseLazy.itemSummaryPage = 1;
    state.expenseLazy.itemSummaryTotal = 0;
    state.expenseLazy.itemSummaryTotalPages = 1;
    state.expenseLazy.itemSummaryPageCache = new Map();
    state.expenseLazy.itemDetailCache = new Map();
    state.expenseLazy.itemDetailPageMeta = new Map();
    return [];
  }
  try {
    const search = String(state.search.expenses || "").trim();
    const groupId = state.expenseWalletFilter && state.expenseWalletFilter !== "all"
      ? String(state.expenseWalletFilter)
      : "";
    const result = await fetchExpenseItemSummariesRpc({
      from: bounds.from || null,
      to: bounds.to || null,
      search,
      groupId,
      limit: pageSize,
      offset: (requestedPage - 1) * pageSize
    });
    state.expenseLazy.itemHistoryRpcAvailable = true;
    state.expenseLazy.itemServerPaging = result.serverPaged === true;
    if (queryChanged) {
      state.expenseLazy.itemSummaryPageCache = new Map();
      state.expenseLazy.itemDetailCache = new Map();
      state.expenseLazy.itemDetailPageMeta = new Map();
      state.expenseLazy.itemDetailLoading = new Map();
    }
    state.expenseLazy.itemSummaryQueryKey = queryKey;
    state.expenseLazy.itemSummaryPage = requestedPage;
    state.expenseLazy.itemSummaries = result.items || [];
    state.expenseLazy.itemSummaryByKey = new Map(state.expenseLazy.itemSummaries.map(item => [
      expenseItemHistoryKey(item.currency, item.item_name), item
    ]));
    state.expenseLazy.itemSummaryTotal = Math.max(0, Number(result.total || 0));
    state.expenseLazy.itemSummaryTotalPages = Math.max(1, Number(result.totalPages || 1));
    state.expenseLazy.itemSummaryPageCache.set(cacheKey, {
      items: state.expenseLazy.itemSummaries,
      total: state.expenseLazy.itemSummaryTotal,
      totalPages: state.expenseLazy.itemSummaryTotalPages
    });
    if (window.ExpensePagination) {
      ExpensePagination.setPage("history-items", requestedPage, state.expenseLazy.itemSummaryTotalPages);
    }
    return state.expenseLazy.itemSummaries;
  } catch (err) {
    if (isExpenseItemHistoryRpcMissingError(err)) {
      state.expenseLazy.itemHistoryRpcAvailable = false;
      state.expenseLazy.itemServerPaging = false;
      state.expenseLazy.itemSummaries = [];
      state.expenseLazy.itemSummaryByKey = new Map();
      console.warn("Expense item-summary RPCs unavailable; using paged activity totals.", err);
      return null;
    }
    console.warn("Exact expense item summaries could not be loaded; using paged activity totals.", err);
    return null;
  }
}
window.loadExpenseItemSummariesForCurrentQuery = loadExpenseItemSummariesForCurrentQuery;

async function fetchExpenseWalletDetailRpc(groupId, limit = 2000){
  const res = unwrapRpcJson(await supabaseRpc("app_list_my_expense_wallet_detail", {
    p_group_id: String(groupId || ""),
    p_limit: limit
  }));
  return {
    summary: res?.summary && typeof res.summary === "object" ? res.summary : null,
    items: Array.isArray(res?.items) ? res.items : []
  };
}

async function fetchExpenseWalletChartRpc(groupId){
  const res = unwrapRpcJson(await supabaseRpc("app_get_my_expense_wallet_chart", {
    p_group_id: String(groupId || "")
  }));
  return {
    ok: res?.ok === true,
    groupId: String(res?.group_id || groupId || ""),
    source: String(res?.source || ""),
    accountName: String(res?.account_name || ""),
    accountType: String(res?.account_type || ""),
    currency: String(res?.currency || ""),
    openingBalance: Number(res?.opening_balance || 0),
    pureTopupTotal: Number(res?.pure_topup_total || 0),
    pureSpendTotal: Number(res?.pure_spend_total || 0),
    transferInTotal: Number(res?.transfer_in_total || 0),
    transferOutTotal: Number(res?.transfer_out_total || 0),
    topupTotal: Number(res?.topup_total || 0),
    spendTotal: Number(res?.spend_total || 0),
    balance: Number(res?.balance || 0),
    topupCount: Math.max(0, Number(res?.topup_count || 0)),
    spendCount: Math.max(0, Number(res?.spend_count || 0)),
    months: Array.isArray(res?.months) ? res.months : []
  };
}
window.fetchExpenseWalletChartRpc = fetchExpenseWalletChartRpc;

function isExpenseLazyRpcMissingError(err){
  const msg = String(err?.message || err || "");
  return /app_list_my_expense_wallet_summaries|app_list_my_expense_activity|app_list_my_expense_wallet_detail|app_get_my_expense_wallet_chart|Could not find the function|PGRST202|404/i.test(msg);
}

async function loadExpenseWalletSummaries({ force = false } = {}){
  if (!databaseSessionCanLoad() && state.dataSource !== "supabase") return [];
  if (state.expenseLazy.rpcAvailable === false) return [];
  state.expenseLazy.loadingSummaries = true;
  try {
    const items = await fetchExpenseWalletSummariesRpc();
    state.expenseLazy.rpcAvailable = true;
    state.expenseLazy.summaries = items;
    state.expenseLazy.summaryByGroupId = new Map(
      items.map(item => [String(item.group_id), item])
    );
    // Rows saved on this screen that are not in the database yet (still sending, or kept
    // offline) stay counted in the wallet totals.
    try {
      const pendingRows = state.entries.filter(entry => entry?.id && state.pendingDbSyncIds.has(entry.id)
        && entry.entry_kind !== "principal" && !entry._expenseLazyActivity
        && (hasExpenseAccountTag(entry.notes) || entryBelongsToLedgerScope(entry, LEDGER_SCOPE_EXPENSES)));
      if (pendingRows.length && typeof applyOptimisticExpenseLazySummaryForRows === "function") {
        state.expenseLazy.enabled = true;
        applyOptimisticExpenseLazySummaryForRows(pendingRows, 1);
      }
    } catch (_) {}
    const principals = items.map(expenseSummaryToPrincipalEntry);
    const existingActions = state.entries.filter(entry =>
      entryBelongsToLedgerScope(entry, LEDGER_SCOPE_EXPENSES)
      && entry.entry_kind !== "principal"
    );
    applyExpenseLazyEntries(principals, existingActions);
    state.expenseLazy.enabled = true;
    return items;
  } catch (err) {
    if (isExpenseLazyRpcMissingError(err)) {
      state.expenseLazy.rpcAvailable = false;
      state.expenseLazy.enabled = false;
      console.warn("Expense lazy RPCs unavailable; falling back to full expenses load.", err);
      return null;
    }
    state.expenseLazy.lastError = String(err?.message || err || "Summary load failed");
    throw err;
  } finally {
    state.expenseLazy.loadingSummaries = false;
  }
}

async function loadExpenseActivityForCurrentQuery({ force = false, append = false } = {}){
  if (!isExpenseLazyMode() && state.expenseLazy.rpcAvailable === false) return [];
  if (state.expenseLazy.rpcAvailable === false) return [];
  const queryKey = expenseLazyActivityQueryKey();
  if (!force && !append && state.expenseLazy.activityQueryKey === queryKey && state.expenseLazy.enabled) {
    return state.entries.filter(e =>
      entryBelongsToLedgerScope(e, LEDGER_SCOPE_EXPENSES) && e.entry_kind !== "principal"
    );
  }
  const bounds = expenseActivityQueryBounds();
  if (bounds.mode === "history" && state.expenseHistoryRange === "custom" && !bounds.from && !bounds.to) {
    const principals = state.entries.filter(e =>
      entryBelongsToLedgerScope(e, LEDGER_SCOPE_EXPENSES) && e.entry_kind === "principal"
    );
    applyExpenseLazyEntries(principals, []);
    state.expenseLazy.activityQueryKey = queryKey;
    if (window.ExpenseAudit) {
      state.entries = state.entries.filter(row => !row?._expenseAuditInactive);
      state.expenseAudit.inactiveEntries = [];
      state.expenseAudit.inactiveQueryKey = "";
    }
    return [];
  }
  // A refresh of the same dates/search (after a save, a sync, …) keeps every record already on
  // screen: it reloads as many rows as were loaded and shows no skeleton, so the page never
  // shrinks and the scroll position is kept.
  const refreshSameQuery = !append && state.expenseLazy.lastLoadedQueryKey === queryKey && Number(state.expenseLazy.lastLoadedCount || 0) > 0;
  state.expenseLazy.loadingActivity = true;
  state.expenseLazy.loadingAppend = !!append;
  state.expenseLazy.loadingRefresh = refreshSameQuery;
  // Expenses history v3: skeleton rows while the new records (other dates / search) load.
  if (!append && !refreshSameQuery && state.expenseRecordView === "history" && window.TriplemExpenseHistory && expenseHistoryIsOpen()) {
    try { window.TriplemExpenseHistory.showSkeleton(); } catch (_) {}
  }
  try {
    const search = String(state.search.expenses || "").trim();
    const groupId = state.expenseWalletFilter && state.expenseWalletFilter !== "all"
      ? String(state.expenseWalletFilter)
      : "";
    const queryChanged = state.expenseLazy.activityQueryKey !== queryKey;
    if (force || queryChanged || !append) state.expenseLazy.activityOffset = 0;
    const historyServerWindow = !search && state.expenseRecordView === "history" && state.expenseLazy.itemHistoryRpcAvailable !== false;
    // The flat history (v3) shows 50 transactions at a time; each page also carries top-ups and
    // transfers, so 60 records are read per "Load more".
    const pageLimit = historyServerWindow ? (window.TriplemExpenseHistory ? 60 : 10) : Number(state.expenseLazy.activityPageSize || 250);
    const limit = refreshSameQuery ? Math.min(500, Math.max(pageLimit, Number(state.expenseLazy.lastLoadedCount || 0))) : pageLimit;
    const offset = append ? Number(state.expenseLazy.activityOffset || 0) : 0;
    const searchAllDates = search && state.expenseHistorySearchScope !== "range";
    const page = searchAllDates && !append
      ? await fetchExpenseGlobalSearchActivityRpc({ search, groupId, maxRows: 5000 })
      : await fetchExpenseActivityRpc({
          from: bounds.from || null,
          to: bounds.to || null,
          search,
          groupId,
          limit,
          offset
        });
    state.expenseLazy.rpcAvailable = true;
    state.expenseLazy.enabled = true;
    const nextActions = page.items.map(expenseActivityToEntry);
    const previousActions = append
      ? state.entries.filter(e => entryBelongsToLedgerScope(e, LEDGER_SCOPE_EXPENSES) && e.entry_kind !== "principal")
      : [];
    const byId = new Map(previousActions.concat(nextActions).filter(Boolean).map(row => [row.id, row]));
    const actions = [...byId.values()];
    const principals = state.entries.filter(e =>
      entryBelongsToLedgerScope(e, LEDGER_SCOPE_EXPENSES) && e.entry_kind === "principal"
    );
    // If summaries not yet loaded, keep whatever principals we have.
    applyExpenseLazyEntries(principals, actions);
    state.expenseLazy.activityQueryKey = queryKey;
    state.expenseLazy.activityOffset = offset + nextActions.length;
    state.expenseLazy.activityHasMore = page.hasMore;
    state.expenseLazy.lastLoadedQueryKey = queryKey;
    state.expenseLazy.lastLoadedCount = state.expenseLazy.activityOffset;
    if (!append) state.expenseLazy.breakdownVersion = Number(state.expenseLazy.breakdownVersion || 0) + 1;
    if (!append) {
      if (state.expenseRecordView === "history") {
        try { await loadExpenseItemSummariesForCurrentQuery({ force: force || queryChanged }); }
        catch (summaryError) { console.warn("Expense item totals could not be refreshed.", summaryError); }
      }
      if (window.ExpenseAudit && (window.TriplemExpenseHistory || !(state.expenseRecordView === "history" && state.expenseLazy.itemServerPaging === true))) {
        try { await ExpenseAudit.refreshInactiveForCurrentQuery({ force: true }); }
        catch (auditError) { console.warn("Expense audit activity could not be refreshed.", auditError); }
      }
    }
    return actions;
  } catch (err) {
    if (isExpenseLazyRpcMissingError(err)) {
      state.expenseLazy.rpcAvailable = false;
      state.expenseLazy.enabled = false;
      console.warn("Expense activity RPC unavailable; falling back to full expenses load.", err);
      return null;
    }
    state.expenseLazy.lastError = String(err?.message || err || "Activity load failed");
    throw err;
  } finally {
    state.expenseLazy.loadingActivity = false;
    state.expenseLazy.loadingRefresh = false;
  }
}

// ── Expenses history: categories counted per transaction ──────────────────────────────────
// An item can have transactions in different categories (for example "Adjustment" as Food on
// one day and Other on another), so the category buttons count transactions, never items. When
// only the first page of the dates is loaded, the counts for the whole dates are read once in
// the background (read only, up to 5,000 transactions); the result is kept until the records of
// these dates are reloaded.
const expenseTypeBreakdownState = { key: "", data: null };
function expenseHistoryTypeBreakdown(){
  if (typeof isExpenseLazyMode !== "function" || !isExpenseLazyMode()) return null;
  const key = `${expenseLazyActivityQueryKey()}|${Number(state.expenseLazy.breakdownVersion || 0)}`;
  if (expenseTypeBreakdownState.key === key) return expenseTypeBreakdownState.data;
  expenseTypeBreakdownState.key = key;
  expenseTypeBreakdownState.data = null;
  (async () => {
    const bounds = expenseActivityQueryBounds();
    const search = String(state.search.expenses || "").trim();
    const groupId = state.expenseWalletFilter && state.expenseWalletFilter !== "all" ? String(state.expenseWalletFilter) : "";
    const types = new Map();
    let count = 0, offset = 0, more = true, pages = 0;
    while (more && pages < 10) {
      pages += 1;
      const page = await fetchExpenseActivityRpc({ from: bounds.from || null, to: bounds.to || null, search, groupId, limit: 500, offset });
      for (const r of page.items || []) {
        if (String(r.row_type || "").toUpperCase() !== "EXPENSE" || String(r.currency || "").toUpperCase() === "BTC") continue;
        const entry = expenseActivityToEntry(r);
        if (isInternalExpenseTransferRow(entry)) continue;
        const type = String(entry._expenseMeta?.expenseType || r.expense_type || "Other").trim() || "Other";
        const cur = r.currency || "AED";
        const t = types.get(type) || { count: 0, byCur: new Map() };
        t.count += 1; t.byCur.set(cur, Number(t.byCur.get(cur) || 0) + Number(r.amount || 0));
        types.set(type, t); count += 1;
      }
      offset += (page.items || []).length;
      more = page.hasMore === true && (page.items || []).length > 0;
    }
    return more ? { failed: true } : { types, count };
  })().catch(() => ({ failed: true })).then(data => {
    if (expenseTypeBreakdownState.key !== key) return;
    expenseTypeBreakdownState.data = data;
    try { if (typeof renderExpensesList === "function" && getActiveTabKey() === "expenses") renderExpensesList(); } catch (_) {}
  });
  return null;
}
window.expenseHistoryTypeBreakdown = expenseHistoryTypeBreakdown;

async function ensureExpenseWalletDetailLoaded(groupId, { force = false } = {}){
  const gid = String(groupId || "").trim();
  if (!gid || !isExpenseLazyMode()) return null;
  if (!force && state.expenseLazy.detailCache.has(gid)) {
    return state.expenseLazy.detailCache.get(gid);
  }
  const detail = await fetchExpenseWalletDetailRpc(gid);
  state.expenseLazy.detailCache.set(gid, detail);
  const detailActions = (detail.items || []).map(expenseActivityToEntry);
  const principals = state.entries.filter(e =>
    entryBelongsToLedgerScope(e, LEDGER_SCOPE_EXPENSES) && e.entry_kind === "principal"
  );
  const otherActions = state.entries.filter(e =>
    entryBelongsToLedgerScope(e, LEDGER_SCOPE_EXPENSES)
    && e.entry_kind !== "principal"
    && String(e.group_id) !== gid
  );
  applyExpenseLazyEntries(principals, otherActions.concat(detailActions));
  return detail;
}

/** Expenses History open (Expenses v2)? Without the v2 module the history is always shown. */
function expenseHistoryIsOpen(){
  try { return window.TriplemExpensesV2 ? window.TriplemExpensesV2.isHistoryOpen() : true; } catch (_) { return true; }
}

/** Loads the records the first time Expenses History is opened (or after they were skipped). */
async function ensureExpenseHistoryActivityLoaded(){
  if (state.expenseLazy.rpcAvailable === false || !isExpenseLazyMode()) return false;
  if (!state.expenseLazy.activityDeferred && state.expenseLazy.activityQueryKey) return false;
  state.expenseLazy.activityDeferred = false;
  const activity = await loadExpenseActivityForCurrentQuery({ force: true });
  return activity !== null;
}
window.ensureExpenseHistoryActivityLoaded = ensureExpenseHistoryActivityLoaded;

let expenseLazyRefreshSeq = 0;
async function invalidateAndRefreshExpenseLazy({ refreshActivity = true } = {}){
  if (state.expenseLazy.rpcAvailable === false) return false;
  // Read the totals only after the saves/deletes that change them are in the database; when
  // several refreshes are requested together only the newest one runs.
  const seq = ++expenseLazyRefreshSeq;
  try { if (typeof waitForExpenseWrites === "function") await waitForExpenseWrites(15000); } catch (_) {}
  if (seq !== expenseLazyRefreshSeq) return false;
  state.expenseLazy.activityQueryKey = "";
  state.expenseLazy.detailCache = new Map();
  state.expenseLazy.itemSummaryQueryKey = "";
  state.expenseLazy.itemDetailCache = new Map();
  state.expenseLazy.itemDetailLoading = new Map();
  try {
    const summaries = await loadExpenseWalletSummaries({ force: true });
    if (summaries === null) return false;
    if (refreshActivity && !expenseHistoryIsOpen()) {
      state.expenseLazy.activityDeferred = true; // loaded when the history is opened
      refreshActivity = false;
    }
    if (refreshActivity) {
      const activity = await loadExpenseActivityForCurrentQuery({ force: true });
      if (activity === null) return false;
    }
    return true;
  } catch (err) {
    console.warn("Expense lazy refresh failed:", err);
    return false;
  }
}

async function loadExpensesScopeLazyOrFull(options = {}){
  if (state.expenseLazy.rpcAvailable === false) {
    return { usedLazy: false };
  }
  try {
    const summaries = await loadExpenseWalletSummaries({ force: options.force === true });
    if (summaries === null) return { usedLazy: false };
    // Paint wallets immediately, then fill today's (or selected) activity.
    invalidateExpenseAccountsSyncCache();
    if (typeof renderExpenseWalletBar === "function" && getActiveTabKey() === "expenses") {
      try { renderExpensesList(); } catch (_) {}
    }
    // Expenses v2: the records are requested only when Expenses History is opened.
    if (!expenseHistoryIsOpen()) {
      state.expenseLazy.enabled = true;
      state.expenseLazy.activityDeferred = true;
      return { usedLazy: true };
    }
    const activity = await loadExpenseActivityForCurrentQuery({ force: true });
    if (activity === null) return { usedLazy: false };
    state.expenseLazy.activityDeferred = false;
    state.expenseLazy.enabled = true;
    return { usedLazy: true };
  } catch (err) {
    if (isExpenseLazyRpcMissingError(err)) {
      state.expenseLazy.rpcAvailable = false;
      state.expenseLazy.enabled = false;
      return { usedLazy: false };
    }
    throw err;
  }
}

function inventorySummaryToPrincipalEntry(summary){
  const s = summary || {};
  const existing = goodsMetaFromNotes(s.notes || "");
  const productLine = String(s.product_line || existing.productLine || "").trim();
  const productLineId = String(s.product_line_id || existing.productLineId || "").trim();
  const categorySlug = String(s.category_slug || existing.categorySlug || "").trim();
  const sellBy = String(s.sell_by || existing.sellBy || "").trim();
  const bottleSizeQty = Number(s.bottle_size_qty != null ? s.bottle_size_qty : existing.bottleSizeQty);
  const bottleSizeUnit = String(s.bottle_size_unit || existing.bottleSizeUnit || "").trim();
  const notes = upsertGoodsMetaInNote(s.notes || null, {
    ...existing,
    boughtQty: Number(s.bought_qty || 0) || existing.boughtQty || 1,
    unitActualPrice: Number(s.unit_actual_price || 0) || existing.unitActualPrice || 0,
    unitSoldPrice: Number(s.unit_sold_price || 0) || existing.unitSoldPrice || null,
    itemCode: s.item_code || existing.itemCode || "",
    itemDescription: s.item_description || existing.itemDescription || "",
    itemType: s.item_type || existing.itemType || "General",
    itemCategory: s.item_category || existing.itemCategory || "count",
    quantityUnit: s.quantity_unit || existing.quantityUnit || "item",
    brand: s.brand || existing.brand || "",
    variantLabel: s.variant_label || existing.variantLabel || "",
    brandId: s.brand_id || existing.brandId || "",
    variantId: s.variant_id || existing.variantId || "",
    productLine,
    productLineId,
    categorySlug,
    sellBy: sellBy || existing.sellBy || "",
    bottleSizeQty: Number.isFinite(bottleSizeQty) && bottleSizeQty > 0 ? bottleSizeQty : (existing.bottleSizeQty ?? null),
    bottleSizeUnit: bottleSizeUnit || existing.bottleSizeUnit || "",
    transactionType: existing.transactionType || "ITEM"
  });
  return {
    id: s.id,
    group_id: s.group_id,
    direction: "taken",
    entry_kind: "principal",
    person_name: s.item_name,
    currency: s.currency,
    principal_amount: Number(s.total_actual_price || 0),
    action_amount: null,
    loan_date: s.bought_date,
    action_date: null,
    notes,
    owner_id: currentOwnerId(),
    created_at: s.created_at,
    updated_at: s.updated_at,
    data_origin: "domain",
    domain_table: "goods_items",
    is_legacy_meta: false,
    _inventoryLazySummary: true,
    _lazySoldQty: Number(s.sold_qty || 0),
    _lazySoldTotal: Number(s.sold_total || 0),
    _lazyRemainingQty: Number(s.remaining_qty || 0),
    _lazyStockStatus: s.stock_status || ""
  };
}

function inventorySaleRowToEntry(row){
  const r = row || {};
  let notes = r.notes || "";
  if (!hasGoodsTag(notes)) notes = normalizeGoodsNote(notes, true);
  // Preserve CUST/RCPT/PAID/BAL and other invoice meta — never wipe tags on hydrate.
  const existing = goodsMetaFromNotes(notes);
  notes = upsertGoodsMetaInNote(notes, {
    ...existing,
    soldQty: existing.soldQty != null ? existing.soldQty : (Number(r.sold_qty || 0) || 1),
    unitSoldPrice: existing.unitSoldPrice != null ? existing.unitSoldPrice : (Number(r.unit_sold_price || 0) || null),
    transactionType: existing.transactionType || "SALE"
  });
  return {
    id: r.id,
    group_id: r.group_id,
    direction: "taken",
    entry_kind: "partial",
    person_name: r.item_name,
    currency: r.currency,
    principal_amount: null,
    action_amount: Number(r.total_sold_price || 0),
    loan_date: r.sold_date,
    action_date: r.sold_date,
    notes,
    owner_id: currentOwnerId(),
    created_at: r.created_at,
    updated_at: r.updated_at,
    data_origin: "domain",
    domain_table: "goods_sales",
    is_legacy_meta: false
  };
}

function inventoryEventRowToEntry(row){
  const r = row || {};
  const tx = String(r.tx_type || "EVENT").toUpperCase();
  const isPrincipal = String(r.entry_kind || "") === "principal";
  let notes = r.notes || "";
  if (!hasGoodsTag(notes)) notes = normalizeGoodsNote(notes, true);
  const existing = goodsMetaFromNotes(notes);
  notes = upsertGoodsMetaInNote(notes, {
    ...existing,
    transactionType: existing.transactionType || tx,
    boughtQty: existing.boughtQty != null
      ? existing.boughtQty
      : (tx === "PURCHASE" ? Number(r.qty || 0) || null : existing.boughtQty),
    soldQty: existing.soldQty != null
      ? existing.soldQty
      : (tx === "SALE" ? Number(r.qty || 0) || null : existing.soldQty)
  });
  return {
    id: r.id,
    group_id: r.group_id,
    direction: r.direction || "taken",
    entry_kind: r.entry_kind || "partial",
    person_name: r.item_name,
    currency: r.currency,
    principal_amount: isPrincipal ? Number(r.amount || 0) : null,
    action_amount: isPrincipal ? null : Number(r.amount || 0),
    loan_date: r.event_date,
    action_date: isPrincipal ? null : r.event_date,
    notes,
    owner_id: currentOwnerId(),
    created_at: r.created_at,
    updated_at: r.updated_at,
    data_origin: "domain",
    domain_table: "goods_events",
    is_legacy_meta: false
  };
}

function applyInventoryLazyEntries(principals, actions){
  const scope = LEDGER_SCOPE_GOODS;
  const pending = state.entries.filter(entry =>
    entryBelongsToLedgerScope(entry, scope) && entry.id && state.pendingDbSyncIds.has(entry.id)
  );
  const pendingIds = new Set(pending.map(row => row.id));
  const previousScopeRows = state.entries.filter(entry => entryBelongsToLedgerScope(entry, scope));
  unmarkDbSnapshotRows(previousScopeRows);

  const nextPrincipals = (Array.isArray(principals) ? principals : []).filter(row => row?.id && !pendingIds.has(row.id));
  const nextActions = (Array.isArray(actions) ? actions : []).filter(row => row?.id && !pendingIds.has(row.id));
  const merged = nextPrincipals.concat(nextActions);

  state.entries = state.entries
    .filter(entry => !entryBelongsToLedgerScope(entry, scope) || pendingIds.has(entry.id))
    .concat(merged, pending)
    .sort((a, b) => dateStamp(b.created_at || b.action_date || b.loan_date) - dateStamp(a.created_at || a.action_date || a.loan_date));

  markDbSnapshotRows(merged.filter(row => !state.pendingDbSyncIds.has(row.id)));
  state.loadedLedgerScopes.add(scope);
  state.dataSource = "supabase";
}

function isInventoryLazyRpcMissingError(err){
  const msg = String(err?.message || err || "");
  return /app_list_my_inventory_summaries|app_list_my_inventory_item_detail|app_list_my_inventory_sales|Could not find the function|PGRST202|404/i.test(msg);
}

async function repairLedgerGoodsSalesOnce(){
  if (state._inventorySalesRepairTried) return false;
  state._inventorySalesRepairTried = true;
  if (typeof supabaseRpc !== "function") return false;
  try {
    const res = unwrapRpcJson(await supabaseRpc("app_repair_my_ledger_goods_sales", { p_limit: 2500 }));
    return Number(res?.repaired || 0) > 0;
  } catch (err) {
    const msg = String(err?.message || err || "");
    if (!/app_repair_my_ledger_goods_sales|Could not find the function|PGRST202|404/i.test(msg)) {
      console.warn("Ledger goods sales repair skipped.", err);
    }
    return false;
  }
}

async function loadInventorySalesForCustomers({ force = false } = {}){
  if (!databaseSessionCanLoad() && state.dataSource !== "supabase") return false;
  if (!force && state.inventorySalesLoaded) return true;
  try {
    let res = unwrapRpcJson(await supabaseRpc("app_list_my_inventory_sales", { p_limit: 2500 }));
    let saleRows = Array.isArray(res?.sales) ? res.sales : [];
    // First empty load after login: recover any SALE rows stuck in the ledger.
    if (!saleRows.length) {
      const repaired = await repairLedgerGoodsSalesOnce();
      if (repaired) {
        res = unwrapRpcJson(await supabaseRpc("app_list_my_inventory_sales", { p_limit: 2500 }));
        saleRows = Array.isArray(res?.sales) ? res.sales : [];
      }
    }
    const saleEntries = saleRows.map(inventorySaleRowToEntry);
    const saleIds = new Set(saleEntries.map(e => e.id).filter(Boolean));
    const eventEntries = (Array.isArray(res?.events) ? res.events : [])
      .map(inventoryEventRowToEntry)
      .filter(e => !e.id || !saleIds.has(e.id))
      .filter(e => !isInventorySaleAction(e));
    const principals = state.entries.filter(e =>
      entryBelongsToLedgerScope(e, LEDGER_SCOPE_GOODS) && e.entry_kind === "principal"
    );
    // Keep any already-loaded non-principal rows that are not replaced by this payload.
    const incomingIds = new Set([...saleEntries, ...eventEntries].map(e => e.id).filter(Boolean));
    const otherActions = state.entries.filter(e =>
      entryBelongsToLedgerScope(e, LEDGER_SCOPE_GOODS)
      && e.entry_kind !== "principal"
      && !incomingIds.has(e.id)
      && !e._inventoryLazySummary
    );
    applyInventoryLazyEntries(
      principals,
      dedupeInventoryActionEntries(otherActions.concat(saleEntries, eventEntries))
    );
    state.inventorySalesLoaded = true;
    // Do NOT mark detailLoaded from the global sales list — per-item Invoices
    // must still fetch app_list_my_inventory_item_detail so sales rows show.
    return true;
  } catch (err) {
    if (isInventoryLazyRpcMissingError(err)) {
      console.warn("Inventory sales list RPC unavailable; falling back to full goods load.", err);
      try {
        state.loadedLedgerScopes.delete(LEDGER_SCOPE_GOODS);
        state.inventoryLazy.rpcAvailable = false;
        await loadLedgerScopeFromSupabase(LEDGER_SCOPE_GOODS, { force: true });
        state.inventorySalesLoaded = true;
        return true;
      } catch (fallbackErr) {
        console.warn("Inventory customers fallback load failed:", fallbackErr);
        state.inventorySalesLoaded = false;
        return false;
      }
    }
    console.warn("Failed to load inventory sales for customers:", err);
    state.inventorySalesLoaded = false;
    return false;
  }
}

async function fetchInventorySummariesRpc({ search = "", brand = "", itemType = "", status = "", limit = 250, offset = 0 } = {}){
  const args = {
    p_search: search || null, p_brand: brand || null, p_item_type: itemType || null,
    p_status: status || null, p_limit: limit, p_offset: Math.max(0, Number(offset) || 0)
  };
  try {
    const page = unwrapRpcJson(await supabaseRpc("app_list_my_inventory_summaries_page", args));
    const items = Array.isArray(page?.items) ? page.items : [];
    return { items, hasMore: page?.has_more === true || items.length >= limit };
  } catch (error) {
    if (!/app_list_my_inventory_summaries_page|Could not find the function|PGRST202|404/i.test(String(error?.message || error || ""))) throw error;
    const legacy = unwrapRpcJson(await supabaseRpc("app_list_my_inventory_summaries", {
      p_search: args.p_search, p_brand: args.p_brand, p_item_type: args.p_item_type,
      p_status: args.p_status, p_limit: Math.min(2000, limit + args.p_offset)
    }));
    const all = Array.isArray(legacy?.items) ? legacy.items : [];
    const items = all.slice(args.p_offset, args.p_offset + limit);
    return { items, hasMore: all.length > args.p_offset + items.length || items.length >= limit };
  }
}

function buildInventoryItemDetailLocalFallback(groupId, limit = 2000){
  const gid = String(groupId || "").trim();
  const lim = Math.max(1, Math.min(Number(limit) || 2000, 5000));
  const sales = state.entries
    .filter(e => String(e.group_id) === gid && e.entry_kind !== "principal" && hasGoodsTag(e.notes) && isInventorySaleAction(e))
    .slice(0, lim)
    .map(e => {
      const meta = goodsMetaFromNotes(e.notes);
      return {
        id: e.id,
        group_id: e.group_id,
        item_name: e.person_name,
        currency: e.currency,
        unit_sold_price: meta.unitSoldPrice,
        sold_qty: meta.soldQty,
        total_sold_price: e.action_amount,
        sold_date: e.action_date,
        notes: e.notes,
        created_at: e.created_at,
        updated_at: e.updated_at
      };
    });
  const events = state.entries
    .filter(e => String(e.group_id) === gid && e.entry_kind !== "principal" && hasGoodsTag(e.notes) && !isInventorySaleAction(e))
    .slice(0, lim)
    .map(e => ({
      id: e.id,
      group_id: e.group_id,
      tx_type: inferGoodsActionType(e),
      item_name: e.person_name,
      currency: e.currency,
      entry_kind: e.entry_kind,
      direction: e.direction,
      amount: e.action_amount,
      qty: goodsMetaFromNotes(e.notes).boughtQty || goodsMetaFromNotes(e.notes).soldQty,
      event_date: e.action_date,
      notes: e.notes,
      created_at: e.created_at,
      updated_at: e.updated_at
    }));
  const principal = state.entries.find(e => String(e.group_id) === gid && e.entry_kind === "principal");
  return {
    item: principal ? {
      id: principal.id,
      group_id: principal.group_id,
      item_name: principal.person_name,
      currency: principal.currency,
      notes: principal.notes
    } : null,
    sales,
    events
  };
}

async function fetchInventoryItemDetailRpc(groupId, limit = 2000){
  const gid = String(groupId || "").trim();
  try {
    const res = unwrapRpcJson(await supabaseRpc("app_list_my_inventory_item_detail", {
      p_group_id: gid,
      p_limit: limit
    }));
    return {
      item: res?.item && typeof res.item === "object" ? res.item : null,
      sales: Array.isArray(res?.sales) ? res.sales : [],
      events: Array.isArray(res?.events) ? res.events : []
    };
  } catch (err) {
    // Never surface missing-RPC / schema-cache errors to the Invoices button.
    console.warn("Item detail RPC unavailable; using local sale/event fallback. Run migrations/056_inventory_item_detail_rpc_restore.sql.", err);
    return buildInventoryItemDetailLocalFallback(gid, limit);
  }
}

async function loadInventorySummaries({ force = false, append = false } = {}){
  if (!databaseSessionCanLoad() && state.dataSource !== "supabase") return [];
  if (state.inventoryLazy.rpcAvailable === false) return [];
  const queryKey = "inventory-summaries";
  if (!force && !append && state.inventoryLazy.queryKey === queryKey && state.inventoryLazy.enabled) {
    return state.inventoryLazy.summaries;
  }
  state.inventoryLazy.loading = true;
  try {
    // Load stock summaries once; brand/type/status/search filter client-side for snappy UX.
    if (force || !append) state.inventoryLazy.summaryOffset = 0;
    const limit = Number(state.inventoryLazy.summaryPageSize || 250);
    const offset = append ? Number(state.inventoryLazy.summaryOffset || 0) : 0;
    const page = await fetchInventorySummariesRpc({ limit, offset });
    const prior = append ? state.inventoryLazy.summaries : [];
    const byId = new Map(prior.concat(page.items).filter(Boolean).map(item => [item.id, item]));
    const items = [...byId.values()];
    state.inventoryLazy.rpcAvailable = true;
    state.inventoryLazy.summaries = items;
    state.inventoryLazy.queryKey = queryKey;
    state.inventoryLazy.summaryOffset = offset + page.items.length;
    state.inventoryLazy.summaryHasMore = page.hasMore;
    const principals = items.map(inventorySummaryToPrincipalEntry);
    // Keep ALL prior sale/customer/settlement actions across refresh so Customers
    // never goes blank after adding stock. Detail panels still lazy-load per SKU.
    const existingActions = state.entries.filter(entry =>
      entryBelongsToLedgerScope(entry, LEDGER_SCOPE_GOODS)
      && entry.entry_kind !== "principal"
      && !entry._inventoryLazySummary
    );
    applyInventoryLazyEntries(principals, existingActions);
    state.inventoryLazy.enabled = true;
    ensureInventoryBrandsLoaded(false).catch(() => {});
    return items;
  } catch (err) {
    if (isInventoryLazyRpcMissingError(err)) {
      state.inventoryLazy.rpcAvailable = false;
      state.inventoryLazy.enabled = false;
      console.warn("Inventory lazy RPCs unavailable; falling back to full inventory load.", err);
      return null;
    }
    state.inventoryLazy.lastError = String(err?.message || err || "Inventory summary load failed");
    throw err;
  } finally {
    state.inventoryLazy.loading = false;
  }
}

async function ensureInventoryItemDetailLoaded(groupId, { force = false } = {}){
  const gid = String(groupId || "").trim();
  if (!gid || !isInventoryLazyMode()) return null;
  const principalHint = state.entries.find(e => String(e.group_id) === gid && e.entry_kind === "principal");
  const localSaleCount = state.entries.filter(e =>
    String(e.group_id) === gid && e.entry_kind !== "principal" && hasGoodsTag(e.notes) && isInventorySaleAction(e)
  ).length;
  const expectsSales = Number(principalHint?._lazySoldQty || 0) > 0.00000001;
  if (!force && state.inventoryLazy.detailLoaded.has(gid)) {
    // Stale empty cache: summary says sold but no sale rows hydrated yet.
    if (!(expectsSales && !localSaleCount)) return true;
    state.inventoryLazy.detailLoaded.delete(gid);
  }
  let detail;
  try {
    detail = await fetchInventoryItemDetailRpc(gid);
  } catch (err) {
    console.warn("Inventory item detail failed; using local fallback.", err);
    detail = buildInventoryItemDetailLocalFallback(gid);
  }
  // If detail came back without sales but stock summary shows sold qty, hydrate global sales then rebuild.
  if (!(detail.sales || []).length && expectsSales) {
    try { await loadInventorySalesForCustomers({ force: true }); } catch (_) {}
    try {
      detail = await fetchInventoryItemDetailRpc(gid);
    } catch (_) {
      detail = buildInventoryItemDetailLocalFallback(gid);
    }
    if (!(detail.sales || []).length) {
      detail = buildInventoryItemDetailLocalFallback(gid);
    }
  }
  const saleEntries = (detail.sales || []).map(inventorySaleRowToEntry);
  const saleIds = new Set(saleEntries.map(e => e.id).filter(Boolean));
  const eventEntries = (detail.events || []).map(inventoryEventRowToEntry)
    .filter(row => row.entry_kind !== "principal")
    // Never keep the same row twice when an event mirrors a sale id.
    .filter(row => !row.id || !saleIds.has(row.id))
    // Sale-shaped events already live in goods_sales — skip TX:SALE duplicates.
    .filter(row => !isInventorySaleAction(row));
  const principals = state.entries
    .filter(e => entryBelongsToLedgerScope(e, LEDGER_SCOPE_GOODS) && e.entry_kind === "principal")
    .map(p => {
      if (String(p.group_id) !== gid) return p;
      const next = { ...p };
      delete next._inventoryLazySummary;
      delete next._lazySoldQty;
      delete next._lazySoldTotal;
      delete next._lazyRemainingQty;
      delete next._lazyStockStatus;
      return next;
    });
  // Keep any local sale lines for this group that the RPC/fallback missed (e.g. just finalized).
  const incomingIds = new Set([...saleEntries, ...eventEntries].map(e => e.id).filter(Boolean));
  const localSiblings = dedupeInventoryActionEntries(state.entries.filter(e =>
    entryBelongsToLedgerScope(e, LEDGER_SCOPE_GOODS)
    && e.entry_kind !== "principal"
    && String(e.group_id) === gid
    && !incomingIds.has(e.id)
    && !e._inventoryLazySummary
  ));
  const otherActions = state.entries.filter(e =>
    entryBelongsToLedgerScope(e, LEDGER_SCOPE_GOODS)
    && e.entry_kind !== "principal"
    && String(e.group_id) !== gid
  );
  applyInventoryLazyEntries(
    principals,
    dedupeInventoryActionEntries(otherActions.concat(saleEntries, eventEntries, localSiblings))
  );
  // Only mark loaded when we have sales or there is nothing expected to load.
  const loadedSales = saleEntries.length + localSiblings.filter(isInventorySaleAction).length;
  if (loadedSales > 0 || !expectsSales) {
    state.inventoryLazy.detailLoaded.add(gid);
  }
  return detail;
}

async function invalidateAndRefreshInventoryLazy(){
  if (state.inventoryLazy.rpcAvailable === false) return false;
  state.inventoryLazy.queryKey = "";
  // Keep detailLoaded + sales cache; only refresh stock summaries.
  // Customers list must remain available without a full re-fetch wait.
  try {
    const summaries = await loadInventorySummaries({ force: true });
    return summaries !== null;
  } catch (err) {
    console.warn("Inventory lazy refresh failed:", err);
    return false;
  }
}

async function loadGoodsScopeLazyOrFull(options = {}){
  if (state.inventoryLazy.rpcAvailable === false) {
    return { usedLazy: false };
  }
  try {
    const summaries = await loadInventorySummaries({ force: options.force === true });
    if (summaries === null) return { usedLazy: false };
    state.inventoryLazy.enabled = true;
    return { usedLazy: true };
  } catch (err) {
    if (isInventoryLazyRpcMissingError(err)) {
      state.inventoryLazy.rpcAvailable = false;
      state.inventoryLazy.enabled = false;
      return { usedLazy: false };
    }
    throw err;
  }
}

function buildExpenseAccountsUnfiltered(){
  // Records opened one by one from a wallet page (_expenseOnDemand) stay out of every list.
  const accounts = groupByLoan(getActiveEntries().filter(e => e.direction === "taken" && hasExpenseAccountTag(e.notes) && !e._expenseOnDemand))
    .map(group => {
      const principal = group.principal;
      const principalMeta = expenseMetaFromNotes(principal?.notes);
      const isBtcLive = String(principal?.currency || "").trim() === "BTC" && !!principalMeta.btcAddress;
      const btcNetwork = isBtcLive ? expenseBtcNetworkFromMeta(principalMeta) : "";
      const btcCache = isBtcLive ? expenseBtcGetCache(principalMeta.btcAddress, btcNetwork) : null;
      const topups = [];
      const spends = [];
      if (!isBtcLive) {
        for (const action of group.actions || []) {
          const meta = expenseMetaFromNotes(action.notes);
          action._expenseMeta = meta;
          if (meta.rowType === "TOPUP") topups.push(action);
          else if (meta.rowType === "EXPENSE") spends.push(action);
        }
      }
      let openingBalance = finiteMoney(principal?.principal_amount);
      let addedMoney = topups.reduce((sum, row) => sum + finiteMoney(row.action_amount), 0);
      let spentMoney = spends.reduce((sum, row) => sum + finiteMoney(row.action_amount), 0);
      let balance = exactMoney(openingBalance + addedMoney - spentMoney);

      // Prefer the lazy aggregate whenever it exists. Expense mutations update
      // this summary optimistically before the database write begins, so using it
      // during pending sync prevents a transient date-scoped balance from flashing.
      const lazySummary = isExpenseLazyMode()
        ? state.expenseLazy.summaryByGroupId.get(String(group.group_id || ""))
        : null;
      if (lazySummary && !isBtcLive) {
        openingBalance = finiteMoney(lazySummary.opening_balance);
        addedMoney = finiteMoney(lazySummary.topup_total);
        spentMoney = finiteMoney(lazySummary.spend_total);
        balance = finiteMoney(lazySummary.balance);
      }

      if (isBtcLive && btcCache && btcCache.balanceSat != null) {
        openingBalance = btcSatToBtc(btcCache.fundedSat || 0);
        addedMoney = 0;
        spentMoney = btcSatToBtc(btcCache.sentSat || 0);
        balance = btcSatToBtc(btcCache.balanceSat || 0);
      }

      const status = balance > 0 ? "Open" : "Closed";
      const walletSortOrder = Number.isFinite(Number(principalMeta.walletSortOrder))
        ? Math.round(Number(principalMeta.walletSortOrder))
        : null;
      const account = {
        ...group,
        accountType: principalMeta.accountType || lazySummary?.account_type || "Bank Account",
        btcAddress: principalMeta.btcAddress || lazySummary?.btc_address || "",
        customLogoUrl: principalMeta.customLogoUrl || lazySummary?.custom_logo_url || "",
        accountDetails: normalizeExpenseAccountDetails(principalMeta.accountDetails || lazySummary?.account_details || {}),
        btcNetwork,
        btcCache,
        isBtcLive,
        openingBalance,
        addedMoney,
        spentMoney,
        balance,
        status,
        topups,
        spends,
        actions: isBtcLive ? [] : group.actions,
        chainTransactions: isBtcLive && btcCache && Array.isArray(btcCache.transactions) ? btcCache.transactions : [],
        walletSortOrder
      };
      account.searchBlob = buildExpenseAccountSearchBlob(account);
      return account;
    });

  // Stable user order: sort_order first, then creation date, then group_id.
  // Activity dates must NOT reshuffle cards.
  return accounts.sort((a, b) => {
    const ao = a.walletSortOrder;
    const bo = b.walletSortOrder;
    const aHas = ao != null && Number.isFinite(ao);
    const bHas = bo != null && Number.isFinite(bo);
    if (aHas && bHas && ao !== bo) return ao - bo;
    if (aHas && !bHas) return -1;
    if (!aHas && bHas) return 1;
    const aCreated = dateStamp(a.principal?.loan_date || a.loan_date || a.principal?.created_at);
    const bCreated = dateStamp(b.principal?.loan_date || b.loan_date || b.principal?.created_at);
    if (aCreated !== bCreated) return aCreated - bCreated;
    return String(a.group_id || "").localeCompare(String(b.group_id || ""));
  });
}

function getExpenseAccounts(options = {}){
  const applyUiFilters = options.applyUiFilters !== false;
  const cache = getExpenseAccountsSyncCache();
  if (!cache.unfiltered) {
    cache.unfiltered = buildExpenseAccountsUnfiltered();
    cache.logoByName = null;
  }
  // Microsoft Store edition: wallets in a cryptocurrency are not part of this edition (they
  // stay in the account and appear on the website as before).
  const groups = window.TriplemStore?.active
    ? cache.unfiltered.filter(group => !window.TriplemStore.isCryptoCode(group.currency))
    : cache.unfiltered;
  if (!applyUiFilters) return groups;

  const searchTerm = String(state.search.expenses || "").trim().toLowerCase();
  const status = state.statusFilter.expenses;
  const currency = state.currencyFilter.expenses || "All";
  // Server-side search finds historical activity; this client pass makes wallet cards themselves
  // searchable by wallet name/type/currency/balance and by the matching activity loaded for them.
  return groups.filter(group => {
    if (searchTerm && !expenseSearchBlobMatches(group.searchBlob || "", searchTerm)) return false;
    if (currency !== "All" && group.currency !== currency) return false;
    if (status === "Active") return group.status === "Open";
    if (status === "Closed") return group.status === "Closed";
    return true;
  });
}

function getExistingItemNamesLowerForCurrency(currency){
  const set = new Set();
  const cur = String(currency || "").trim();
  for (const account of getExpenseAccounts({ applyUiFilters: false })){
    if (account.currency !== cur) continue;
    for (const row of account.spends){
      const meta = expenseMetaFromNotes(row.notes);
      const n = String(meta.itemName || "").trim().toLowerCase();
      if (n) set.add(n);
    }
  }
  return set;
}

// ── Existing item check (2026-11-17) ──────────────────────────────────────────────────────
// While a new spend's item name is typed, check whether that exact item (same currency, any
// date, case and extra spaces ignored) already exists. Only then a choice appears: add it to the
// same item list (the name is matched to the existing spelling, so searches and item reports
// stay together) or keep it as a different item (then a different name is required).
// A new name shows nothing. Loaded rows are checked first; otherwise one small server lookup
// runs after typing pauses, and its answer is remembered for this session.
const expenseItemLookupCache = new Map(); // "AED||fuel" -> { exists, name, count, total, last, currency }
let expenseItemLookupTimer = 0;
let expenseItemLookupSeq = 0;
function normalizeExpenseItemName(value){
  return String(value || "").replace(/\s+/g, " ").trim();
}
function localExpenseItemInfo(currency, nameLower){
  let info = null;
  for (const account of getExpenseAccounts({ applyUiFilters: false })){
    if (currency && account.currency !== currency) continue;
    for (const row of account.spends || []){
      const meta = row._expenseMeta || expenseMetaFromNotes(row.notes);
      const n = normalizeExpenseItemName(meta.itemName);
      if (!n || n.toLowerCase() !== nameLower || isInternalExpenseTransferRow(row)) continue;
      if (!info) info = { exists: true, name: n, count: 0, total: 0, last: "", currency: account.currency, partial: true };
      info.count += 1;
      info.total += Number(row.action_amount || 0);
      if (String(row.action_date || "") > info.last) { info.last = String(row.action_date || ""); info.name = n; }
    }
  }
  return info;
}
function expenseItemIntentInfoFor(currency, name){
  const key = `${currency || "*"}||${normalizeExpenseItemName(name).toLowerCase()}`;
  return expenseItemLookupCache.get(key) || null;
}
function renderExpenseItemIntentInfo(wrap, info){
  const hint = wrap.querySelector(".expense-intent-hint");
  if (!hint) return;
  const parts = [];
  if (info.count) parts.push(`<span>${escapeHtml(`${info.count}${info.partial ? "+" : ""} ${info.count === 1 ? "entry" : "entries"}`)}</span>`);
  if (info.total) parts.push(money(info.total, info.currency));
  if (info.last) parts.push(`<span>${escapeHtml(`last on ${displayDate(info.last)}`)}</span>`);
  hint.innerHTML = `<i class="fa-solid fa-circle-info" aria-hidden="true"></i> <span><b>“${escapeHtml(info.name)}”</b> <span>already exists</span>${parts.length ? ` <small class="expense-intent-facts">${parts.join(" · ")}</small>` : ""}<br><span>Add this spend to the same item, or keep it separate?</span></span>`;
  const addLabel = wrap.querySelector('input[value="additional"] + span');
  const newLabel = wrap.querySelector('input[value="new_distinct"] + span');
  if (addLabel) addLabel.textContent = `Add to “${info.name}” (same list)`;
  if (newLabel) newLabel.textContent = "It is a different item — I will change the name";
}
function refreshExpenseItemIntentUi(){
  const wrap = els.expenseItemIntentWrap;
  const form = els.expenseEntryForm;
  if (!wrap || !form || form.classList.contains("hide")) return;
  const fd = new FormData(form);
  const typed = normalizeExpenseItemName(fd.get("item_name"));
  const nameLower = typed.toLowerCase();
  const groupId = String(fd.get("group_id") || "");
  const account = groupId ? getExpenseAccounts({ applyUiFilters: false }).find(a => a.group_id === groupId) : null;
  const cur = String(account?.currency || fd.get("currency") || "").trim();
  const hide = () => {
    wrap.classList.add("hide");
    const r = form.querySelector('input[name="expense_item_intent"][value="additional"]');
    if (r) r.checked = true;
  };
  clearTimeout(expenseItemLookupTimer);
  if (typed.length < 2) { hide(); return; }
  // Editing a transaction and keeping its own item name: nothing to ask.
  const editId = String(form.dataset.editEntryId || "");
  if (editId) {
    const current = state.entries.find(row => String(row.id) === editId);
    const currentName = normalizeExpenseItemName(expenseMetaFromNotes(current?.notes || "").itemName).toLowerCase();
    if (currentName === nameLower) { hide(); return; }
  }
  const show = info => {
    if (!info?.exists) { hide(); return; }
    renderExpenseItemIntentInfo(wrap, info);
    wrap.classList.remove("hide");
  };
  const key = `${cur || "*"}||${nameLower}`;
  const cached = expenseItemLookupCache.get(key);
  if (cached) { show(cached); return; }
  const local = localExpenseItemInfo(cur, nameLower);
  if (local) show(local); else hide();
  // Older dates are not loaded on this device (lazy mode): ask the server once per name.
  if (!(typeof isExpenseLazyMode === "function" && isExpenseLazyMode()) || typeof fetchExpenseItemSummariesRpc !== "function") {
    if (local) expenseItemLookupCache.set(key, { ...local, partial: false });
    return;
  }
  const seq = ++expenseItemLookupSeq;
  expenseItemLookupTimer = setTimeout(async () => {
    try {
      const res = await fetchExpenseItemSummariesRpc({ search: typed, limit: 25 });
      const hit = (res.items || []).find(it =>
        normalizeExpenseItemName(it?.item_name).toLowerCase() === nameLower
        && (!cur || String(it?.currency || "") === cur)
        && String(it?.expense_type || "").toLowerCase() !== "transfer"
        && Number(it?.transaction_count || 0) > 0);
      const info = hit
        ? { exists: true, name: normalizeExpenseItemName(hit.item_name), count: Number(hit.transaction_count || 0), total: Number(hit.total_amount || 0), last: String(hit.latest_date || ""), currency: hit.currency || cur, partial: false }
        : (local ? { ...local, partial: false } : { exists: false });
      expenseItemLookupCache.set(key, info);
      if (seq !== expenseItemLookupSeq) return;
      const now = normalizeExpenseItemName(new FormData(form).get("item_name")).toLowerCase();
      if (now === nameLower && !form.classList.contains("hide")) show(info);
    } catch (err) {
      console.warn("Existing item check skipped.", err);
    }
  }, 320);
}
// A save or delete can create or remove item names: forget earlier answers.
function forgetExpenseItemLookups(){ expenseItemLookupCache.clear(); }
window.forgetExpenseItemLookups = forgetExpenseItemLookups;

function isInDateRange(dateStr){
  // Search is a global discovery mode (unless the user chose to search only the selected dates).
  // Date controls resume immediately when search is cleared.
  if (String(state.search.expenses || "").trim() && state.expenseHistorySearchScope !== "range") return true;
  const bounds = expenseHistoryRangeBounds();
  if (state.expenseHistoryRange === "custom" && !bounds.from && !bounds.to) return false;
  if (!bounds.from && !bounds.to) return true;
  const d = dateStamp(dateStr);
  if (!d) return true;
  if (bounds.from && d < dateStamp(bounds.from)) return false;
  if (bounds.to && d > dateStamp(bounds.to + "T23:59:59")) return false;
  return true;
}

function localDateInputValue(date = new Date()){
  const d = new Date(date);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
}

function addLocalDays(date, days){
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

function monthStartISO(date = new Date()){
  return localDateInputValue(new Date(date.getFullYear(), date.getMonth(), 1));
}

function expenseHistoryRangeBounds(range = state.expenseHistoryRange){
  const today = new Date();
  const todayIso = localDateInputValue(today);
  if (range === "today"){
    return { from: todayIso, to: todayIso, label: "Today" };
  }
  if (range === "yesterday"){
    const yIso = localDateInputValue(addLocalDays(today, -1));
    return { from: yIso, to: yIso, label: "Yesterday" };
  }
  if (range === "last7"){
    return { from: localDateInputValue(addLocalDays(today, -6)), to: todayIso, label: "Last 7 Days" };
  }
  if (range === "all"){
    return { from: "", to: "", label: "All" };
  }
  if (range === "custom"){
    return {
      from: state.expenseHistoryCustomFrom || "",
      to: state.expenseHistoryCustomTo || "",
      label: "Custom"
    };
  }
  return { from: monthStartISO(today), to: todayIso, label: "This Month" };
}

/** Browsing obeys the selected date range; search deliberately spans all expense history. */
function expenseActivityQueryBounds(){
  const search = String(state.search.expenses || "").trim();
  if (search && state.expenseHistorySearchScope === "range") {
    return { ...expenseHistoryRangeBounds(), mode: "search-range" };
  }
  if (search) {
    return { from: "", to: "", label: "All history", mode: "search" };
  }
  return { ...expenseHistoryRangeBounds(), mode: "history" };
}

function expenseHistoryRangeText(){
  const bounds = typeof expenseActivityQueryBounds === "function"
    ? expenseActivityQueryBounds()
    : expenseHistoryRangeBounds();
  if (!bounds.from && !bounds.to) return bounds.label;
  if (bounds.from && bounds.to) return `${bounds.label}: ${displayDate(bounds.from)} - ${displayDate(bounds.to)}`;
  if (bounds.from) return `${bounds.label}: from ${displayDate(bounds.from)}`;
  return `${bounds.label}: until ${displayDate(bounds.to)}`;
}

const syncExpenseDateFilterControls = () => {
  const select = document.getElementById("expenseDateRangeFilter");
  const customWrap = document.getElementById("expenseCustomDateRange");
  const fromInput = document.getElementById("expenseCustomDateFrom");
  const toInput = document.getElementById("expenseCustomDateTo");
  const range = ["today", "yesterday", "last7", "month", "all", "custom"].includes(state.expenseHistoryRange)
    ? state.expenseHistoryRange
    : "today";
  if (select && select.value !== range) select.value = range;
  if (customWrap) customWrap.classList.toggle("hide", range !== "custom");
  if (fromInput && fromInput.value !== String(state.expenseHistoryCustomFrom || "")) {
    fromInput.value = state.expenseHistoryCustomFrom || "";
  }
  if (toInput && toInput.value !== String(state.expenseHistoryCustomTo || "")) {
    toInput.value = state.expenseHistoryCustomTo || "";
  }
};

function isInExpenseHistoryRange(dateStr){
  const bounds = expenseHistoryRangeBounds();
  if (state.expenseHistoryRange === "custom" && !bounds.from && !bounds.to) return false;
  if (!bounds.from && !bounds.to) return true;
  const d = dateStamp(dateStr);
  if (!d) return true;
  if (bounds.from && d < dateStamp(bounds.from)) return false;
  if (bounds.to && d > dateStamp(bounds.to + "T23:59:59")) return false;
  return true;
}

function filterExpenseHistoryRows(spendAttached){
  const bounds = expenseHistoryRangeBounds();
  if (state.expenseHistoryRange === "custom" && !bounds.from && !bounds.to) return [];
  if (!bounds.from && !bounds.to) return spendAttached;
  const fromStamp = bounds.from ? dateStamp(bounds.from) : null;
  const toStamp = bounds.to ? dateStamp(bounds.to + "T23:59:59") : null;
  return spendAttached.filter(({ row }) => {
    const d = dateStamp(row.action_date);
    if (!d) return true;
    if (fromStamp && d < fromStamp) return false;
    if (toStamp && d > toStamp) return false;
    return true;
  });
}

async function setExpenseHistoryRange(range, keepHistoryOpen = false){
  const allowed = new Set(["month", "today", "yesterday", "last7", "all", "custom"]);
  state.expenseHistoryRange = allowed.has(range) ? range : "today";
  state.expenseLazy.historyPreferOpen = true;
  if (isExpenseLazyMode()) {
    try {
      await loadExpenseActivityForCurrentQuery({ force: true });
    } catch (err) {
      console.warn("Expense date range reload failed:", err);
    }
  }
  syncExpenseDateFilterControls();
  renderExpensesList();
  renderExpenseOverviewWallets();
  if (keepHistoryOpen || state.expenseLazy.historyPreferOpen){
    const section = document.getElementById("transactionsHistorySection");
    if (section) section.open = true;
  }
}

function isInternalExpenseTransferRow(row){
  if (!row) return false;
  const meta = row._expenseMeta || expenseMetaFromNotes(row.notes);
  return String(meta.expenseType || "").trim().toLowerCase() === "transfer"
    || /^Transfer to\s+/i.test(cleanExpenseNote(row.notes));
}

function receivingKindForTopupRow(row){
  if (!row) return "";
  const meta = row._expenseMeta || expenseMetaFromNotes(row.notes);
  const expenseType = String(meta.expenseType || "").trim().toLowerCase();
  const clean = cleanExpenseNote(row.notes);
  if (expenseType === "transfer" || /^Transfer from\s+/i.test(clean)) return "internal-transfer";
  // Direct Add Money top-ups intentionally have no specialised XTYPE. Lazy hydration may
  // represent that empty value as Other, so both are treated as user-added receiving.
  if (!expenseType || expenseType === "other" || expenseType === "top-up" || expenseType === "topup") return "add-money";
  return "";
}

function isExpenseReceivingTopupRow(row){
  return !!receivingKindForTopupRow(row);
}

function collectExpenseSpendRows(accounts){
  const out = [];
  const wf = state.expenseWalletFilter;
  for (const account of accounts){
    if (wf !== "all" && account.group_id !== wf) continue;
    if (account.currency === "BTC") continue;
    for (const row of account.spends){
      if (!isInDateRange(row.action_date)) continue;
      // Internal wallet movement is not an expense. Keep the row in the wallet ledger so
      // balances remain exact, but never expose it through the pure Expenses history.
      if (isInternalExpenseTransferRow(row)) continue;
      out.push({ row, account });
    }
  }
  return out;
}

function btcTxDirectionForAddress(tx, walletAddress) {
  let received = 0;
  let sent = 0;

  for (const out of (tx.vout || [])) {
    if (out && out.scriptpubkey_address === walletAddress) {
      received += Number(out.value || 0);
    }
  }

  for (const input of (tx.vin || [])) {
    const prev = input && input.prevout;
    if (prev && prev.scriptpubkey_address === walletAddress) {
      sent += Number(prev.value || 0);
    }
  }

  const net = received - sent;
  let label = "self";
  let cls = "self";
  if (net > 0) { label = "received"; cls = "in"; }
  else if (net < 0) { label = "sent"; cls = "out"; }

  return { label, cls, netSat: net, receivedSat: received, sentSat: sent };
}

function expenseBtcExplorerUrl(txid, networkKey = "mainnet"){
  const safeTxid = encodeURIComponent(String(txid || ""));
  if (networkKey === "testnet") return `https://blockstream.info/testnet/tx/${safeTxid}`;
  if (networkKey === "signet") return `https://blockstream.info/signet/tx/${safeTxid}`;
  return `https://blockstream.info/tx/${safeTxid}`;
}

function expenseBtcTxDateIso(tx){
  return tx?.status?.confirmed && tx.status.block_time
    ? new Date(Number(tx.status.block_time) * 1000).toISOString().slice(0, 10)
    : "";
}

function expenseBtcAccountsForCurrentFilters(accounts){
  const currency = state.currencyFilter.expenses || "All";
  const status = state.statusFilter.expenses || "All";
  const walletFilter = state.expenseWalletFilter || "all";
  return (accounts || []).filter(account => {
    if (account.currency !== "BTC" || !account.btcAddress) return false;
    if (currency !== "All" && currency !== "BTC") return false;
    if (walletFilter !== "all" && account.group_id !== walletFilter) return false;
    if (status === "Active" && account.status !== "Open") return false;
    if (status === "Closed" && account.status !== "Closed") return false;
    return true;
  });
}

function renderExpenseBtcTransactionsSection(accounts, isOpen){
  const btcAccounts = expenseBtcAccountsForCurrentFilters(accounts);
  if (!btcAccounts.length) return "";

  const searchTerm = String(state.search.expenses || "").trim().toLowerCase();
  const rows = [];
  const notices = [];

  for (const account of btcAccounts){
    const cache = account.btcCache;
    if (cache?.loading) {
      notices.push(`<div class="empty">Loading blockchain records for ${escapeHtml(account.person_name || "BTC Wallet")}...</div>`);
    } else if (cache?.error) {
      notices.push(`<div class="empty">Could not load ${escapeHtml(account.person_name || "BTC Wallet")}: ${escapeHtml(cache.error)}</div>`);
    } else if (!account.chainTransactions.length) {
      notices.push(`<div class="empty">No blockchain transactions for ${escapeHtml(account.person_name || "BTC Wallet")}.</div>`);
    }

    for (const tx of account.chainTransactions){
      const dateIso = expenseBtcTxDateIso(tx);
      if (dateIso && !isInDateRange(dateIso)) continue;
      const dir = btcTxDirectionForAddress(tx, account.btcAddress);
      const type = dir.label === "received" ? "Received" : dir.label === "sent" ? "Sent" : "Self / change";
      const amount = dir.netSat === 0
        ? btcFormatBtcFromSat(0)
        : `${dir.netSat > 0 ? "+" : "-"}${btcFormatBtcFromSat(Math.abs(dir.netSat))}`;
      const status = tx.status?.confirmed
        ? (tx.status.block_height ? `confirmed @ ${tx.status.block_height}` : "confirmed")
        : "unconfirmed";
      const blob = `${account.person_name || ""} ${account.btcAddress || ""} ${tx.txid || ""} ${type} ${status}`.toLowerCase();
      if (searchTerm && !expenseSearchBlobMatches(blob, searchTerm)) continue;
      rows.push({
        account,
        tx,
        type,
        amount,
        amountStyle: dir.netSat < 0 ? "color: var(--danger);" : dir.netSat > 0 ? "color: var(--success);" : "",
        badgeClass: dir.netSat < 0 ? "orange" : dir.netSat > 0 ? "green" : "blue",
        status,
        dateText: tx.status?.confirmed ? btcFormatDate(tx.status.block_time || 0) : "mempool"
      });
    }
  }

  rows.sort((a, b) => Number(b.tx?.status?.block_time || 0) - Number(a.tx?.status?.block_time || 0));
  const statementAccount = btcAccounts.length === 1 ? btcAccounts[0] : null;
  const statementTitle = statementAccount
    ? `Download full statement for ${statementAccount.person_name || "BTC Wallet"}`
    : "Select one BTC wallet to download its full statement";

  const body = rows.length ? `
    <div class="table-wrap">
      <table>
        <thead><tr><th>Date</th><th>Wallet</th><th>Type</th><th>Amount</th><th>Status</th><th>Txid</th><th>Action</th></tr></thead>
        <tbody>
          ${rows.map(row => `
            <tr>
              <td>${escapeHtml(row.dateText)}</td>
              <td>
                ${getWalletIconHtml(row.account.person_name || "Wallet", 16, row.account.customLogoUrl || "")} ${escapeHtml(row.account.person_name || "BTC Wallet")}
                <span class="expense-wallet-address mono" title="${escapeHtml(row.account.btcAddress)}">${escapeHtml(row.account.btcAddress)}</span>
              </td>
              <td><span class="badge ${row.badgeClass}">${escapeHtml(row.type)}</span></td>
              <td style="${row.amountStyle}">${escapeHtml(row.amount)}</td>
              <td>${escapeHtml(row.status)}</td>
              <td class="mono">${escapeHtml(btcShortHash(row.tx.txid))}</td>
              <td>
                <div class="expense-tx-actions">
                  <button type="button" class="tiny ghost expenseBtcTxPdfBtn" data-group-id="${escapeHtml(row.account.group_id)}" data-tx-id="${escapeHtml(row.tx.txid)}" title="Download transaction receipt" aria-label="Download transaction receipt"><i class="fa-solid fa-file-pdf"></i></button>
                  <button type="button" class="tiny ghost expenseBtcTxBtn" data-url="${escapeHtml(expenseBtcExplorerUrl(row.tx.txid, row.account.btcNetwork))}" title="View on chain" aria-label="View on chain"><i class="fa-solid fa-link"></i></button>
                </div>
              </td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  ` : (notices.join("") || `<div class="empty">No blockchain transactions found.</div>`);

  return `<details class="expense-collapsible-section" id="btcBlockchainRecordsSection" ${isOpen ? "open" : ""}>
    <summary class="expense-collapsible-header">
      <h4 class="expense-section-title"><i class="fa-brands fa-bitcoin"></i> BTC Blockchain Transactions</h4>
      <span class="expense-section-actions">
        <button type="button" class="tiny ghost expenseBtcStatementBtn" data-group-id="${escapeHtml(statementAccount?.group_id || "")}" title="${escapeHtml(statementTitle)}"><i class="fa-solid fa-file-pdf"></i> Statement</button>
        <span class="expand-icon">▶</span>
      </span>
    </summary>
    <div class="expense-collapsible-content">${body}</div>
  </details>`;
}


function groupExpenseItems(spendAttached){
  const map = new Map();
  for (const { row, account } of spendAttached){
    const meta = row._expenseMeta || expenseMetaFromNotes(row.notes);
    const nameRaw = String(meta.itemName || "").trim();
    if (!nameRaw) continue;
    const currency = account.currency || "AED";
    const key = `${currency}||${nameRaw.toLowerCase()}`;
    if (!map.has(key)){
      map.set(key, {
        key,
        displayName: nameRaw,
        expenseType: meta.expenseType || "",
        currency,
        total: 0,
        taxTotal: 0,
        netTotal: 0,
        txs: []
      });
    }
    const g = map.get(key);
    const gross = Number(row.action_amount || 0);
    const tax = taxBreakdownFromMeta(meta, gross);
    g.total += gross;
    g.taxTotal += Number(tax.tax || 0);
    g.netTotal += Number(tax.net || 0);
    const notes = cleanExpenseNote(row.notes);
    g.txs.push({
      id: row.id,
      date: row.action_date,
      createdAt: row.created_at || row.updated_at || null,
      wallet: account.person_name,
      group_id: account.group_id,
      amount: gross,
      netAmount: Number(tax.net || 0),
      taxAmount: Number(tax.tax || 0),
      taxRate: Number(tax.rate || 0),
      taxMode: tax.mode,
      expenseType: meta.expenseType || "",
      notes,
      details: normalizeExpenseDetails(meta.details || {})
    });
  }
  for (const g of map.values()){
    g.txs.sort((a, b) => dateStamp(b.date) - dateStamp(a.date));
    g.searchBlob = expenseSearchBlob(
      g.displayName,
      g.expenseType,
      g.currency,
      g.total,
      g.txs.map(tx => [
        tx.wallet,
        tx.notes,
        tx.expenseType,
        tx.amount,
        tx.date,
        expensePublicTransactionReference(tx.id),
        Object.values(tx.details || {})
      ])
    );
  }
  return [...map.values()].sort((a, b) => b.total - a.total);
}

const EXPENSE_DETAIL_FIELDS = {
  topup: [
    { key: "sourceType", label: "Source type", form: "detail_source_type" },
    { key: "sourceName", label: "From whom / source", form: "detail_source_name" },
    { key: "paymentMethod", label: "How received", form: "detail_payment_method" },
    { key: "channel", label: "Channel", form: "detail_channel" },
    { key: "institution", label: "Bank / institution", form: "detail_institution" },
    { key: "reference", label: "Reference / transaction no.", form: "detail_reference" },
    { key: "receiptNo", label: "Receipt / deposit slip no.", form: "detail_receipt_no" },
    { key: "payerName", label: "Payer name", form: "detail_payer_name" },
    { key: "payerContact", label: "Payer contact", form: "detail_payer_contact" },
    { key: "purpose", label: "Purpose", form: "detail_purpose" },
    { key: "location", label: "Location", form: "detail_location" },
    { key: "tags", label: "Tags", form: "detail_tags" },
    { key: "documentRef", label: "Document reference", form: "detail_document_ref" }
  ],
  expense: [
    { key: "merchant", label: "Merchant / vendor", form: "detail_merchant" },
    { key: "paidTo", label: "Paid to", form: "detail_paid_to" },
    { key: "paymentMethod", label: "Payment method", form: "detail_payment_method" },
    { key: "channel", label: "Payment channel", form: "detail_channel" },
    { key: "reference", label: "Reference / transaction no.", form: "detail_reference" },
    { key: "invoiceNo", label: "Invoice no.", form: "detail_invoice_no" },
    { key: "receiptNo", label: "Receipt no.", form: "detail_receipt_no" },
    { key: "project", label: "Project / job", form: "detail_project" },
    { key: "costCenter", label: "Cost center / department", form: "detail_cost_center" },
    { key: "beneficiary", label: "Beneficiary / used for", form: "detail_beneficiary" },
    { key: "location", label: "Location", form: "detail_location" },
    { key: "quantity", label: "Quantity", form: "detail_quantity" },
    { key: "unit", label: "Unit", form: "detail_unit" },
    { key: "businessPurpose", label: "Business purpose", form: "detail_business_purpose" },
    { key: "tags", label: "Tags", form: "detail_tags" },
    { key: "documentRef", label: "Document reference", form: "detail_document_ref" }
  ],
  transfer: [
    { key: "transferMethod", label: "Transfer method", form: "detail_transfer_method" },
    { key: "channel", label: "Transfer channel", form: "detail_channel" },
    { key: "institution", label: "Bank / institution", form: "detail_institution" },
    { key: "reference", label: "Reference / transaction no.", form: "detail_reference" },
    { key: "receiptNo", label: "Receipt / voucher no.", form: "detail_receipt_no" },
    { key: "purpose", label: "Purpose", form: "detail_purpose" },
    { key: "initiatedBy", label: "Initiated by", form: "detail_initiated_by" },
    { key: "recipient", label: "Recipient / beneficiary", form: "detail_recipient" },
    { key: "project", label: "Project / job", form: "detail_project" },
    { key: "costCenter", label: "Cost center / department", form: "detail_cost_center" },
    { key: "location", label: "Location", form: "detail_location" },
    { key: "tags", label: "Tags", form: "detail_tags" },
    { key: "documentRef", label: "Document reference", form: "detail_document_ref" }
  ]
};

const EXPENSE_ACCOUNT_DETAIL_FIELDS = {
  "Bank Account": [
    { key: "holderName", label: "Account holder", placeholder: "Account holder name" },
    { key: "iban", label: "IBAN", placeholder: "International bank account number", format: "iban" },
    { key: "accountNumber", label: "Account number", placeholder: "Bank account number" },
    { key: "bankName", label: "Bank / institution", placeholder: "Bank or institution" },
    { key: "branch", label: "Branch", placeholder: "Branch name or location" },
    { key: "swiftBic", label: "SWIFT / BIC", placeholder: "SWIFT or BIC code" }
  ],
  "Cash Account": [
    { key: "cashHolder", label: "Custodian / holder", placeholder: "Person responsible for the cash" },
    { key: "cashLocation", label: "Cash location", placeholder: "Office, safe, counter or location" },
    { key: "cashBoxId", label: "Cash box / register ID", placeholder: "Safe, drawer or register ID" },
    { key: "cashPurpose", label: "Purpose / usage", placeholder: "Petty cash, operations, reserve…" },
    { key: "referenceId", label: "Reference", placeholder: "Internal reference or code" }
  ],
  "Travel Card": [
    { key: "holderName", label: "Card holder", placeholder: "Card holder name" },
    { key: "cardLast4", label: "Card number", placeholder: "1234", format: "card-last4", sensitive: true },
    { key: "tagId", label: "Tag ID", placeholder: "Travel card Tag ID" },
    { key: "cardTier", label: "Card type / tier", type: "select", options: ["Standard","Silver","Gold","Platinum","Black","Other"] },
    { key: "issuer", label: "Issuer / operator", placeholder: "Transit authority or issuer" },
    { key: "expiry", label: "Expiry", type: "month" }
  ],
  "Prepaid Card": [
    { key: "holderName", label: "Card holder", placeholder: "Card holder name" },
    { key: "cardLast4", label: "Card number", placeholder: "1234", format: "card-last4", sensitive: true },
    { key: "issuer", label: "Issuer / provider", placeholder: "Issuer or provider" },
    { key: "cardNetwork", label: "Card network", type: "select", options: ["Visa","Mastercard","UnionPay","American Express","Other"] },
    { key: "expiry", label: "Expiry", type: "month" },
    { key: "referenceId", label: "Card reference", placeholder: "Internal or provider reference" }
  ],
  "Credit Card": [
    { key: "holderName", label: "Card holder", placeholder: "Card holder name" },
    { key: "cardLast4", label: "Card number", placeholder: "1234", format: "card-last4", sensitive: true },
    { key: "issuer", label: "Issuer / bank", placeholder: "Card issuer or bank" },
    { key: "cardNetwork", label: "Card network", type: "select", options: ["Visa","Mastercard","UnionPay","American Express","Other"] },
    { key: "expiry", label: "Expiry", type: "month" },
    { key: "creditLimit", label: "Credit limit", placeholder: "Optional limit reference" }
  ],
  "Debit Card": [
    { key: "holderName", label: "Card holder", placeholder: "Card holder name" },
    { key: "cardLast4", label: "Card number", placeholder: "1234", format: "card-last4", sensitive: true },
    { key: "issuer", label: "Issuer / bank", placeholder: "Card issuer or bank" },
    { key: "cardNetwork", label: "Card network", type: "select", options: ["Visa","Mastercard","UnionPay","American Express","Other"] },
    { key: "expiry", label: "Expiry", type: "month" },
    { key: "linkedAccount", label: "Linked account", placeholder: "Linked account reference" }
  ],
  "Cheque Account": [
    { key: "holderName", label: "Account holder", placeholder: "Account holder name" },
    { key: "iban", label: "IBAN", placeholder: "International bank account number", format: "iban" },
    { key: "accountNumber", label: "Account number", placeholder: "Bank account number" },
    { key: "bankName", label: "Bank / institution", placeholder: "Bank or institution" },
    { key: "branch", label: "Branch", placeholder: "Branch name or location" },
    { key: "chequeBookRef", label: "Cheque book reference", placeholder: "Cheque book or series reference" }
  ],
  "Savings Account": [
    { key: "holderName", label: "Account holder", placeholder: "Account holder name" },
    { key: "iban", label: "IBAN", placeholder: "International bank account number", format: "iban" },
    { key: "accountNumber", label: "Account number", placeholder: "Savings account number" },
    { key: "bankName", label: "Bank / institution", placeholder: "Bank or institution" },
    { key: "branch", label: "Branch", placeholder: "Branch name or location" },
    { key: "savingsType", label: "Savings type", placeholder: "Regular, goal, deposit…" }
  ],
  "Digital Wallet": [
    { key: "holderName", label: "Account holder", placeholder: "Registered holder name" },
    { key: "provider", label: "Provider", placeholder: "Wallet or payment provider" },
    { key: "walletId", label: "Wallet / account ID", placeholder: "Provider wallet ID" },
    { key: "registeredMobile", label: "Registered mobile", placeholder: "Registered mobile number" },
    { key: "registeredEmail", label: "Registered email", type: "email", placeholder: "Registered email address" },
    { key: "referenceId", label: "Account reference", placeholder: "External or internal reference" }
  ],
  "Crypto Wallet": [
    { key: "holderName", label: "Wallet holder", placeholder: "Wallet holder or custodian" },
    { key: "provider", label: "Provider / exchange", placeholder: "Exchange, custodian or app" },
    { key: "walletId", label: "Wallet ID / address reference", placeholder: "Wallet ID or address reference" },
    { key: "network", label: "Network", placeholder: "Bitcoin, Ethereum, Solana…" },
    { key: "memoTag", label: "Memo / destination tag", placeholder: "Memo, tag or payment ID" },
    { key: "custodyType", label: "Custody type", type: "select", options: ["Self-custody","Exchange / custodial","Hardware wallet","Watch-only","Other"] }
  ],
  "Other": [
    { key: "holderName", label: "Holder / owner", placeholder: "Holder or owner name" },
    { key: "provider", label: "Provider / institution", placeholder: "Provider or institution" },
    { key: "referenceId", label: "Reference / account ID", placeholder: "Reference or account ID" },
    { key: "branch", label: "Branch / location", placeholder: "Branch or location" },
    { key: "description", label: "Account description", placeholder: "Short account description" }
  ]
};

function normalizeExpenseAccountDetails(value){
  const out = normalizeExpenseDetails(value || {});
  // Never retain a full payment-card PAN. Legacy/test values are reduced to the last four digits.
  const legacyCardValue = out.cardLast4 || out.card_last4 || out.cardNumber || out.card_number || out.fullCardNumber || out.pan || "";
  const cardDigits = String(legacyCardValue || "").replace(/\D/g, "");
  if (cardDigits) out.cardLast4 = cardDigits.slice(-4);
  delete out.card_last4;
  delete out.cardNumber;
  delete out.card_number;
  delete out.fullCardNumber;
  delete out.pan;
  return out;
}

function expenseAccountDetailFieldsForType(accountType){
  return EXPENSE_ACCOUNT_DETAIL_FIELDS[String(accountType || "").trim()] || [];
}

function normalizeExpenseCardLast4(value){
  return String(value || "").replace(/\D/g, "").slice(-4);
}

function formatExpenseCardNumber(value){
  const last4 = normalizeExpenseCardLast4(value);
  return last4 ? `Last 4 digits: ${last4}` : "";
}

function maskExpenseCardNumber(value){
  const last4 = normalizeExpenseCardLast4(value);
  return last4 ? `xxxx-xxxx-xxxx-${last4}` : "";
}

function formatExpenseIban(value){
  const clean = String(value || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 34);
  return clean.replace(/(.{4})/g, "$1 ").trim();
}

function normalizeExpenseAccountDetailValue(field, raw){
  let value = String(raw == null ? "" : raw).trim();
  if (field?.format === "card-last4") value = normalizeExpenseCardLast4(value);
  if (field?.format === "iban") value = String(value).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 34);
  return value.slice(0, 1000);
}

function expenseAccountDetailInputHtml(field, value = "", attrName = "data-expense-account-detail"){
  const current = normalizeExpenseAccountDetailValue(field, value);
  const label = `${escapeHtml(field.label)} <span class="optional-label">(Optional)</span>`;
  const dataAttr = `${attrName}="${escapeHtml(field.key)}"`;
  if (field.type === "select") {
    const options = [`<option value="">Select option</option>`].concat((field.options || []).map(option => `<option value="${escapeHtml(option)}"${String(option) === current ? " selected" : ""}>${escapeHtml(option)}</option>`)).join("");
    return `<div class="field"><label>${label}</label><select class="select" ${dataAttr}>${options}</select></div>`;
  }
  const type = field.type === "month" ? "month" : field.type === "email" ? "email" : "text";
  if (field.format === "card-last4") {
    return `<div class="field"><label>${label}</label><div class="expense-card-last4-input"><span aria-hidden="true">xxxx-xxxx-xxxx-</span><input class="input" type="text" ${dataAttr} data-expense-card-last4 inputmode="numeric" autocomplete="off" maxlength="4" pattern="[0-9]{4}" value="${escapeHtml(current)}" placeholder="1234" aria-label="${escapeHtml(field.label)} last 4 digits" /></div></div>`;
  }
  const inputMode = field.format === "iban" ? ` autocomplete="off" spellcheck="false"` : "";
  return `<div class="field"><label>${label}</label><input class="input" type="${type}" ${dataAttr}${inputMode} value="${escapeHtml(current)}" placeholder="${escapeHtml(field.placeholder || "Optional")}" /></div>`;
}

function expenseAccountDetailsSnapshot(host){
  const out = {};
  if (!host) return out;
  host.querySelectorAll("[data-expense-account-detail],[data-expense-account-edit-detail]").forEach(input => {
    const key = String(input.dataset.expenseAccountDetail || input.dataset.expenseAccountEditDetail || "").trim();
    if (!key) return;
    const value = String(input.value || "").trim();
    if (value) out[key] = value;
  });
  return normalizeExpenseAccountDetails(out);
}

function renderExpenseAccountDetailsFields(host, accountType, values = {}, attrName = "data-expense-account-detail"){
  if (!host) return;
  const normalized = normalizeExpenseAccountDetails(values || {});
  host.innerHTML = expenseAccountDetailFieldsForType(accountType)
    .map(field => expenseAccountDetailInputHtml(field, normalized[field.key], attrName))
    .join("");
  host.querySelectorAll("[data-expense-card-last4]").forEach(input => {
    input.addEventListener("input", () => {
      input.value = String(input.value || "").replace(/\D/g, "").slice(0, 4);
    });
  });
}

function bindExpenseAccountDetailsUi(form){
  if (!form || form.dataset.accountDetailsBound === "1") return;
  form.dataset.accountDetailsBound = "1";
  const typeSelect = form.querySelector('[name="account_type"]');
  if (!typeSelect) return;
  typeSelect.addEventListener("change", () => syncExpenseAccountDetailsSection(form, { preserveCurrent: true }));
}

function syncExpenseAccountDetailsSection(form, { values = null, preserveCurrent = false } = {}){
  if (!form) return;
  const section = form.querySelector("#expenseAccountDetailsSection");
  const host = form.querySelector("#expenseAccountDetailsFields");
  const title = form.querySelector("#expenseAccountOptionalDetailsTitle");
  const typeSelect = form.querySelector('[name="account_type"]');
  if (!section || !host || !typeSelect) return;
  const type = String(typeSelect.value || "").trim();
  if (!type || !expenseAccountDetailFieldsForType(type).length) {
    section.classList.add("hide");
    section.open = false;
    host.innerHTML = "";
    return;
  }
  const current = preserveCurrent ? expenseAccountDetailsSnapshot(host) : {};
  renderExpenseAccountDetailsFields(host, type, { ...(values || {}), ...current }, "data-expense-account-detail");
  if (title) title.textContent = `${type} details`;
  section.classList.remove("hide");
  if (!preserveCurrent) section.open = false;
}

function expenseAccountDetailsFromForm(form, accountType){
  const host = form?.querySelector("#expenseAccountDetailsFields");
  const raw = expenseAccountDetailsSnapshot(host);
  const allowed = new Map(expenseAccountDetailFieldsForType(accountType).map(field => [field.key, field]));
  const out = {};
  for (const [key, value] of Object.entries(raw)) {
    const field = allowed.get(key);
    if (!field) continue;
    const normalized = normalizeExpenseAccountDetailValue(field, value);
    if (normalized) out[key] = normalized;
  }
  return normalizeExpenseAccountDetails(out);
}

function expenseAccountDetailDisplayValue(key, value, { maskCards = true } = {}){
  if (key === "cardLast4") return maskCards ? maskExpenseCardNumber(value) : formatExpenseCardNumber(value);
  if (key === "iban") return formatExpenseIban(value);
  return String(value || "").trim();
}

function expenseAccountDetailLabel(key, accountType = ""){
  const field = expenseAccountDetailFieldsForType(accountType).find(item => item.key === key);
  return field?.label || String(key || "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, ch => ch.toUpperCase());
}

function expenseAccountDetailsForDisplay(account, { minimal = false, maskCards = true } = {}){
  if (!account) return [];
  const type = String(account.accountType || "Other");
  const details = normalizeExpenseAccountDetails(account.accountDetails || expenseMetaFromNotes(account.principal?.notes || "").accountDetails || {});
  const preferred = {
    "Bank Account": ["iban","holderName"],
    "Cash Account": ["cashHolder","cashLocation"],
    "Travel Card": ["tagId","cardLast4"],
    "Prepaid Card": ["cardLast4","holderName"],
    "Credit Card": ["cardLast4","holderName"],
    "Debit Card": ["cardLast4","holderName"],
    "Cheque Account": ["iban","holderName"],
    "Savings Account": ["iban","holderName"],
    "Digital Wallet": ["provider","walletId"],
    "Crypto Wallet": ["provider","walletId"],
    "Other": ["holderName","referenceId"]
  };
  const fields = expenseAccountDetailFieldsForType(type);
  const orderedKeys = minimal ? (preferred[type] || []).slice(0, 4) : fields.map(field => field.key);
  return orderedKeys
    .filter(key => details[key] != null && String(details[key]).trim() !== "")
    .map(key => ({
      key,
      label: expenseAccountDetailLabel(key, type),
      value: expenseAccountDetailDisplayValue(key, details[key], { maskCards }),
      sensitive: key === "cardLast4"
    }));
}

function expenseAccountPdfMinimalFields(account, { prefix = "" } = {}){
  return expenseAccountDetailsForDisplay(account, { minimal: true, maskCards: true })
    .map(row => ({ label: `${prefix}${row.label}`, value: row.value }));
}
window.expenseAccountPdfMinimalFields = expenseAccountPdfMinimalFields;

function expenseAccountPdfMinimalText(account){
  return expenseAccountDetailsForDisplay(account, { minimal: true, maskCards: true })
    .map(row => `${row.label}: ${row.value}`).join(" · ");
}
window.expenseAccountPdfMinimalText = expenseAccountPdfMinimalText;

function expenseAccountTransferMiniHtml(account){
  if (!account) return "";
  const rows = expenseAccountDetailsForDisplay(account, { minimal: true, maskCards: true }).slice(0, 3);
  if (!rows.length) return "";
  return `<div class="transfer-account-mini-inner">${rows.map(row => `<span><small>${escapeHtml(row.label)}</small><strong>${escapeHtml(row.value)}</strong></span>`).join("")}</div>`;
}
window.expenseAccountTransferMiniHtml = expenseAccountTransferMiniHtml;

function renderExpenseAccountEditDetails(entry, forcedType = "", preserveCurrent = false){
  const group = document.getElementById("editExpenseAccountDetailsGroup");
  const host = document.getElementById("editExpenseAccountDetailsFields");
  const typeSelect = document.getElementById("editAccountType");
  if (!group || !host || !typeSelect) return;
  const isAccount = !!(entry && entry.entry_kind === "principal" && hasExpenseAccountTag(entry.notes));
  if (!isAccount) {
    group.classList.add("hide");
    host.innerHTML = "";
    return;
  }
  const meta = expenseMetaFromNotes(entry.notes || "");
  const accountType = String(forcedType || typeSelect.value || meta.accountType || "Bank Account");
  const current = preserveCurrent ? expenseAccountDetailsSnapshot(host) : {};
  renderExpenseAccountDetailsFields(host, accountType, { ...normalizeExpenseAccountDetails(meta.accountDetails || {}), ...current }, "data-expense-account-edit-detail");
  const details = group.querySelector("details");
  if (details && !preserveCurrent) details.open = false;
  const title = group.querySelector("[data-expense-account-edit-title]");
  if (title) title.textContent = `${accountType} details`;
  group.classList.remove("hide");
}
window.renderExpenseAccountEditDetails = renderExpenseAccountEditDetails;

function collectExpenseAccountEditDetails(){
  const group = document.getElementById("editExpenseAccountDetailsGroup");
  const type = String(document.getElementById("editAccountType")?.value || "");
  if (!group || group.classList.contains("hide") || !type) return {};
  const raw = expenseAccountDetailsSnapshot(document.getElementById("editExpenseAccountDetailsFields"));
  const fields = new Map(expenseAccountDetailFieldsForType(type).map(field => [field.key, field]));
  const out = {};
  for (const [key, value] of Object.entries(raw)) {
    const field = fields.get(key);
    if (!field) continue;
    const normalized = normalizeExpenseAccountDetailValue(field, value);
    if (normalized) out[key] = normalized;
  }
  return normalizeExpenseAccountDetails(out);
}
window.collectExpenseAccountEditDetails = collectExpenseAccountEditDetails;

function openExpenseAccountDetailsOverlay(groupId){
  const account = getExpenseAccounts({ applyUiFilters: false }).find(a => String(a.group_id || "") === String(groupId || ""));
  const modal = document.getElementById("expenseAccountDetailsModal");
  const body = document.getElementById("expenseAccountDetailsBody");
  const title = document.getElementById("expenseAccountDetailsTitle");
  const desc = document.getElementById("expenseAccountDetailsDesc");
  if (!account || !modal || !body) return;
  if (title) title.textContent = account.person_name || "Account Details";
  if (desc) desc.textContent = `${account.accountType || "Account"} · ${account.currency || "—"}`;
  const rows = expenseAccountDetailsForDisplay(account, { minimal: false, maskCards: true });
  const logo = typeof getWalletIconHtml === "function" ? getWalletIconHtml(account.person_name || "Wallet", 44, account.customLogoUrl || "") : "";
  body.innerHTML = `
    <div class="expense-account-details-hero">
      <span class="expense-account-details-logo">${logo}</span>
      <div><small>ACCOUNT PROFILE</small><strong>${escapeHtml(account.person_name || "Wallet")}</strong><span>${escapeHtml(account.accountType || "Account")} · ${escapeHtml(account.currency || "—")}</span></div>
    </div>
    ${rows.length ? `<div class="expense-account-details-grid">${rows.map(row => {
      const details = normalizeExpenseAccountDetails(account.accountDetails || {});
      const full = row.sensitive ? formatExpenseCardNumber(details[row.key] || "") : row.value;
      return `<div class="expense-account-detail-card${row.sensitive ? " is-sensitive" : ""}"><small>${escapeHtml(row.label)}</small><div><strong data-account-detail-value="${escapeHtml(row.key)}" data-masked="${escapeHtml(row.value)}" data-full="${escapeHtml(full)}">${escapeHtml(row.value)}</strong>${row.sensitive ? `<button type="button" class="icon-btn ghost expense-account-reveal" data-account-card-reveal="${escapeHtml(row.key)}" aria-label="Reveal card number" aria-pressed="false" title="Reveal card number"><i class="fa-solid fa-eye"></i></button>` : ""}</div></div>`;
    }).join("")}</div>` : `<div class="expense-account-details-empty"><i class="fa-solid fa-circle-info"></i><span>No optional account details have been added yet. You can add them from Edit Wallet.</span></div>`}
  `;
  body.querySelectorAll("[data-account-card-reveal]").forEach(button => {
    button.addEventListener("click", () => {
      const key = String(button.dataset.accountCardReveal || "");
      const valueEl = body.querySelector(`[data-account-detail-value="${CSS.escape(key)}"]`);
      if (!valueEl) return;
      const showing = button.getAttribute("aria-pressed") === "true";
      valueEl.textContent = showing ? valueEl.dataset.masked : valueEl.dataset.full;
      button.setAttribute("aria-pressed", showing ? "false" : "true");
      button.setAttribute("aria-label", showing ? "Reveal card number" : "Hide card number");
      button.title = showing ? "Reveal card number" : "Hide card number";
      button.innerHTML = `<i class="fa-solid ${showing ? "fa-eye" : "fa-eye-slash"}"></i>`;
    });
  });
  modal.classList.remove("hide");
  modal.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
}
window.openExpenseAccountDetailsOverlay = openExpenseAccountDetailsOverlay;

function expenseDetailFieldsFor(kind){
  const normalized = String(kind || "expense").toLowerCase();
  if (normalized === "topup") return EXPENSE_DETAIL_FIELDS.topup || [];
  if (normalized === "transfer") return EXPENSE_DETAIL_FIELDS.transfer || [];
  return EXPENSE_DETAIL_FIELDS.expense || [];
}

function expenseDetailsFromFormData(fd, kind){
  const details = {};
  for (const field of expenseDetailFieldsFor(kind)) {
    const raw = fd.get(field.form);
    const value = raw == null ? "" : String(raw).trim();
    if (value) details[field.key] = value;
  }
  return normalizeExpenseDetails(details);
}

function expenseDetailLabel(key, kind = "expense"){
  return expenseDetailFieldsFor(kind).find(field => field.key === key)?.label
    || String(key || "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ").replace(/^./, ch => ch.toUpperCase());
}

function expenseDetailsForDisplay(details, kind = "expense"){
  const normalized = normalizeExpenseDetails(details || {});
  const definedKeys = new Set(expenseDetailFieldsFor(kind).map(field => field.key));
  const ordered = expenseDetailFieldsFor(kind)
    .filter(field => normalized[field.key] != null && String(normalized[field.key]).trim() !== "")
    .map(field => ({ key: field.key, label: field.label, value: normalized[field.key] }));
  for (const [key, value] of Object.entries(normalized)) {
    if (definedKeys.has(key) || value == null || String(value).trim() === "") continue;
    ordered.push({ key, label: expenseDetailLabel(key, kind), value });
  }
  return ordered;
}

function expenseEditFieldHtml(field, value){
  const safeValue = escapeHtml(value == null ? "" : String(value));
  const common = `class="input" data-expense-edit-detail="${escapeHtml(field.key)}"`;
  if (field.key === "sourceType") return `<div class="field"><label>${escapeHtml(field.label)}</label><select class="select" data-expense-edit-detail="${escapeHtml(field.key)}"><option value="">Select source</option>${["Salary / Income","Customer Payment","Owner Contribution","Sale Proceeds","Refund / Reimbursement","Loan Received","Investment / Capital","Wallet Transfer","Cash Deposit","Bank Deposit","Other"].map(v=>`<option value="${escapeHtml(v)}"${v===String(value||"")?" selected":""}>${escapeHtml(v)}</option>`).join("")}</select></div>`;
  if (field.key === "paymentMethod") return `<div class="field"><label>${escapeHtml(field.label)}</label><select class="select" data-expense-edit-detail="${escapeHtml(field.key)}"><option value="">Select method</option>${["Cash","Bank Transfer","Cash Deposit","Debit Card","Credit Card","Cheque","Card Refund","Digital Wallet","Mobile Payment","Direct Debit","Crypto Conversion","Other"].map(v=>`<option value="${escapeHtml(v)}"${v===String(value||"")?" selected":""}>${escapeHtml(v)}</option>`).join("")}</select></div>`;
  if (field.key === "channel") return `<div class="field"><label>${escapeHtml(field.label)}</label><input ${common} value="${safeValue}" placeholder="Optional channel" /></div>`;
  if (field.key === "quantity") return `<div class="field"><label>${escapeHtml(field.label)}</label><input ${common} type="number" min="0" step="any" value="${safeValue}" placeholder="Optional" /></div>`;
  const wide = field.key === "documentRef" || field.key === "businessPurpose" || field.key === "purpose" ? " expense-optional-wide" : "";
  return `<div class="field${wide}"><label>${escapeHtml(field.label)}</label><input ${common} value="${safeValue}" placeholder="Optional" /></div>`;
}

function renderExpenseEditDetails(entry){
  const group = document.getElementById("editExpenseDetailsGroup");
  const host = document.getElementById("editExpenseDetailsFields");
  if (!group || !host) return;
  const meta = expenseMetaFromNotes(entry?.notes || "");
  const rowType = String(meta.rowType || "").toUpperCase();
  if (!entry || entry.entry_kind === "principal" || !hasExpenseAccountTag(entry.notes) || !["TOPUP","EXPENSE"].includes(rowType)) {
    group.classList.add("hide");
    host.innerHTML = "";
    group.dataset.expenseDetailKind = "";
    return;
  }
  const kind = rowType === "TOPUP" ? "topup" : "expense";
  group.dataset.expenseDetailKind = kind;
  host.innerHTML = expenseDetailFieldsFor(kind).map(field => expenseEditFieldHtml(field, meta.details?.[field.key])).join("");
  group.classList.remove("hide");
}
window.renderExpenseEditDetails = renderExpenseEditDetails;

function collectExpenseEditDetails(){
  const group = document.getElementById("editExpenseDetailsGroup");
  if (!group || group.classList.contains("hide")) return null;
  const details = {};
  group.querySelectorAll("[data-expense-edit-detail]").forEach(input => {
    const key = String(input.dataset.expenseEditDetail || "").trim();
    const value = String(input.value || "").trim();
    if (key && value) details[key] = value;
  });
  return normalizeExpenseDetails(details);
}
window.collectExpenseEditDetails = collectExpenseEditDetails;

function expenseTopupRecordById(txId){
  const id = String(txId || "");
  const row = state.entries.find(entry => String(entry.id) === id && hasExpenseAccountTag(entry.notes));
  if (!row) return null;
  const meta = expenseMetaFromNotes(row.notes);
  const isOpeningBalance = row.entry_kind === "principal" || String(meta.rowType || "").toUpperCase() === "ACCOUNT";
  if (!isOpeningBalance && String(meta.rowType || "").toUpperCase() !== "TOPUP") return null;
  const account = getExpenseAccounts({ applyUiFilters: false }).find(a => a.group_id === row.group_id);
  const isTransfer = !isOpeningBalance && (
    String(meta.expenseType || "").toLowerCase() === "transfer"
    || /^Transfer from\s+/i.test(cleanExpenseNote(row.notes))
  );
  return {
    id: row.id,
    kind: isOpeningBalance ? "opening" : "topup",
    wallet: account?.person_name || row.person_name || "Wallet",
    accountType: account?.accountType || meta.accountType || "",
    group_id: row.group_id,
    currency: account?.currency || row.currency || "AED",
    amount: Number(isOpeningBalance ? row.principal_amount : row.action_amount || 0),
    date: isOpeningBalance ? row.loan_date : row.action_date,
    createdAt: row.created_at || row.updated_at || null,
    notes: cleanExpenseNote(row.notes),
    details: normalizeExpenseDetails(meta.details || {}),
    isOpeningBalance,
    isTransfer,
    auditStatus: String(row._expenseAuditStatus || ""),
    editCount: Number(row._expenseAuditEditCount || 0)
  };
}
window.getExpenseTopupByIdForExport = expenseTopupRecordById;

/** A transfer built straight from its two rows: works for any date and any list filter. */
function expenseTransferEventDirect(recordId){
  const id = String(recordId || "");
  const entry = state.entries.find(e => String(e.id) === id && hasExpenseAccountTag(e.notes || "") && e.entry_kind !== "principal");
  if (!entry) return null;
  const meta = expenseMetaFromNotes(entry.notes || "");
  if (String(meta.expenseType || "").toLowerCase() !== "transfer") return null;
  const out = String(meta.rowType || "").toUpperCase() === "EXPENSE";
  const partner = findExpenseTransferPartner(entry);
  const expenseRow = out ? entry : partner;
  const topupRow = out ? partner : entry;
  if (!expenseRow) return null;
  const accounts = getExpenseAccounts({ applyUiFilters: false });
  const fromAcc = accounts.find(a => a.group_id === expenseRow.group_id);
  if (!fromAcc) return null;
  const toAcc = topupRow ? accounts.find(a => a.group_id === topupRow.group_id) : null;
  const p = parseTransferExpenseDetails(expenseRow, fromAcc);
  const st = row => String(row?._expenseAuditStatus || "").toLowerCase();
  return {
    expenseId: expenseRow.id,
    topupId: topupRow?.id || null,
    date: expenseRow.action_date,
    fromWallet: fromAcc.person_name,
    toWallet: toAcc?.person_name || p.toWallet,
    fromGroupId: fromAcc.group_id,
    toGroupId: toAcc?.group_id || topupRow?.group_id || "",
    fromAccountType: fromAcc.accountType,
    toAccountType: toAcc?.accountType || "",
    amtOut: p.amtOut, curOut: p.curOut, amtIn: p.amtIn, curIn: p.curIn, rate: p.rate, sameCurrency: p.sameCurrency,
    notesExpense: expenseRow.notes,
    notesTopup: topupRow?.notes || "",
    auditStatus: (st(expenseRow) === "archived" || st(topupRow) === "archived") ? "archived" : (st(expenseRow) === "deleted" || st(topupRow) === "deleted") ? "deleted" : ""
  };
}

function expenseTransferEventById(recordId){
  const id = String(recordId || "");
  const event = buildTransferEvents(getExpenseAccounts({ applyUiFilters: false })).find(ev => String(ev.expenseId) === id || String(ev.topupId) === id)
    || expenseTransferEventDirect(id);
  if (!event) return null;
  const expenseEntry = state.entries.find(row => String(row.id) === String(event.expenseId));
  const topupEntry = state.entries.find(row => String(row.id) === String(event.topupId));
  return {
    ...event,
    id: event.expenseId,
    expenseEntry,
    topupEntry,
    details: normalizeExpenseDetails({
      ...expenseMetaFromNotes(topupEntry?.notes || "").details,
      ...expenseMetaFromNotes(expenseEntry?.notes || "").details
    }),
    createdAt: expenseEntry?.created_at || topupEntry?.created_at || null,
    auditStatus: event.auditStatus || String(expenseEntry?._expenseAuditStatus || topupEntry?._expenseAuditStatus || "")
  };
}
window.getExpenseTransferByIdForExport = expenseTransferEventById;

function expenseRecordMenuHtml(type, id, { allowEdit = true, allowDelete = true, status = "" } = {}){
  if (status) { allowEdit = false; allowDelete = false; }
  const safeType = escapeHtml(type || "expense");
  const safeId = escapeHtml(id || "");
  // Paperclip only when the record has attachments (nothing otherwise).
  const attIcon = window.TriplemAttachments ? TriplemAttachments.iconHtml(type === "topup" ? "topup" : "expense", id) : "";
  return `${attIcon}<div class="expense-tx-action-wrap">
    <button type="button" class="icon-btn ghost expense-record-menu-btn" data-expense-record-menu="${safeId}" data-expense-record-type="${safeType}" aria-haspopup="menu" aria-expanded="false" title="Transaction actions"><i class="fa-solid fa-ellipsis-vertical"></i></button>
    <div class="expense-tx-menu expense-record-menu" data-expense-record-menu-panel="${safeId}" role="menu">
      ${allowEdit && teamCanShowEdit("entries") ? `<button type="button" role="menuitem" data-expense-record-edit="${safeId}" data-expense-record-type="${safeType}"><i class="fa-solid fa-pen"></i><span>Edit</span></button>` : ""}
      <button type="button" role="menuitem" data-expense-record-pdf="${safeId}" data-expense-record-type="${safeType}"><i class="fa-solid fa-file-pdf"></i><span>Download PDF</span></button>
      ${allowDelete && teamCanShowDelete("entries") ? `<button type="button" class="is-danger" role="menuitem" data-expense-record-delete="${safeId}" data-expense-record-type="${safeType}"><i class="fa-solid fa-trash"></i><span>Delete</span></button>` : ""}
    </div>
  </div>`;
}

async function runExpenseRecordEdit(type, id){
  const current = type === "transfer" ? expenseTransferEventById(id) : expenseTopupRecordById(id);
  if (current?.auditStatus) { alert("Deleted transactions are read-only."); return; }
  if (type === "transfer" && typeof openTransferEditModal === "function") { openTransferEditModal(id); return; }
  openEditModal(id);
}

async function runExpenseRecordPdf(type, id){
  if (type === "topup" || type === "opening") { if (typeof downloadExpenseTopupTransactionPDF === "function") await downloadExpenseTopupTransactionPDF(id); return; }
  if (type === "transfer") { if (typeof downloadExpenseTransferTransactionPDF === "function") await downloadExpenseTransferTransactionPDF(id); return; }
  if (typeof downloadExpenseTransactionPDF === "function") await downloadExpenseTransactionPDF(id);
}

async function runExpenseRecordDelete(type, id){
  if (type === "opening") { alert("Opening balance belongs to the wallet. Edit the wallet instead of deleting it as a transaction."); return; }
  if (type === "transfer") {
    const ev = expenseTransferEventById(id);
    if (ev?.expenseId) await deleteEntry(ev.expenseId);
    return;
  }
  await deleteEntry(id);
}

function expenseDetailGridHtml(rows){
  if (!rows.length) return `<div class="expense-tx-detail-empty">No additional optional details were recorded for this transaction.</div>`;
  return `<div class="expense-tx-detail-grid expense-tx-detail-grid--extended">${rows.map(row => `<div><small>${escapeHtml(row.label)}</small><strong>${escapeHtml(row.value)}</strong></div>`).join("")}</div>`;
}

function expenseRecordedText(value){
  const recorded = value ? new Date(value) : null;
  return recorded && !Number.isNaN(recorded.getTime())
    ? recorded.toLocaleString(undefined,{year:"numeric",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit",second:"2-digit"})
    : "Exact recorded time unavailable on this legacy record";
}

function openExpenseRecordDetail(type, id){
  const recordType = String(type || "expense").toLowerCase();
  if (recordType === "expense") return openExpenseTransactionDetail(id);
  const modal = ensureExpenseTransactionDetailModal();
  let detailAuditStatus = "";
  let detailAuditIds = [];
  if (recordType === "transfer") {
    const ev = expenseTransferEventById(id);
    if (!ev) return;
    detailAuditStatus = ev.auditStatus || "";
    detailAuditIds = [ev.expenseId, ev.topupId].filter(Boolean);
    const recordedText = expenseRecordedText(ev.createdAt);
    modal.querySelector("#expenseTxDetailTitle").textContent = "Wallet transfer";
    modal.querySelector("#expenseTxDetailMeta").textContent = `Recorded ${recordedText}`;
    const fromLogo = customLogoForWalletName(ev.fromWallet);
    const toLogo = customLogoForWalletName(ev.toWallet);
    modal.querySelector("#expenseTxDetailBody").innerHTML = `
      <div class="expense-tx-transfer-hero">
        <div class="expense-tx-transfer-wallet"><span>${getWalletIconHtml(ev.fromWallet || "Wallet",34,fromLogo)}</span><small>From</small><strong>${escapeHtml(ev.fromWallet || "—")}</strong><b>${money(ev.amtOut, ev.curOut)}</b></div>
        <div class="expense-tx-transfer-arrow"><i class="fa-solid fa-arrow-right-arrow-left"></i><small>${ev.sameCurrency ? "Same currency" : `Rate ${escapeHtml(String(ev.rate || 1))}`}</small></div>
        <div class="expense-tx-transfer-wallet"><span>${getWalletIconHtml(ev.toWallet || "Wallet",34,toLogo)}</span><small>To</small><strong>${escapeHtml(ev.toWallet || "—")}</strong><b>${money(ev.amtIn, ev.curIn)}</b></div>
      </div>
      <div class="expense-tx-detail-grid">
        <div><small>Transfer date</small><strong>${escapeHtml(displayDate(ev.date || "—"))}</strong></div>
        <div><small>Conversion rate</small><strong>${escapeHtml(ev.sameCurrency ? "1" : String(ev.rate || "—"))}</strong></div>
        <div><small>Sent amount</small><strong>${money(ev.amtOut, ev.curOut)}</strong></div>
        <div><small>Received amount</small><strong>${money(ev.amtIn, ev.curIn)}</strong></div>
        <div><small>From account type</small><strong>${escapeHtml(ev.fromAccountType || "—")}</strong></div>
        <div><small>To account type</small><strong>${escapeHtml(ev.toAccountType || "—")}</strong></div>
      </div>
      <div class="expense-tx-note"><small>Notes / description</small><p>${escapeHtml(cleanExpenseNote(ev.notesExpense || ev.notesTopup || "") || "No additional notes")}</p></div>
      ${expenseDetailGridHtml(expenseDetailsForDisplay(ev.details, "transfer"))}
      <div class="expense-tx-actions">
        ${!ev.auditStatus && teamCanShowEdit("entries") ? `<button class="btn ghost expense-tx-action-icon" type="button" data-expense-record-edit="${escapeHtml(ev.expenseId)}" data-expense-record-type="transfer" aria-label="Edit transfer" title="Edit transfer"><i class="fa-solid fa-pen" aria-hidden="true"></i></button>` : ""}
        <button class="btn ghost expense-tx-action-icon" type="button" data-expense-record-pdf="${escapeHtml(ev.expenseId)}" data-expense-record-type="transfer" aria-label="Download PDF" title="Download PDF"><i class="fa-solid fa-file-pdf" aria-hidden="true"></i></button>
        ${!ev.auditStatus && teamCanShowDelete("entries") ? `<button class="btn danger expense-tx-action-icon" type="button" data-expense-record-delete="${escapeHtml(ev.expenseId)}" data-expense-record-type="transfer" aria-label="Delete transfer" title="Delete transfer"><i class="fa-solid fa-trash" aria-hidden="true"></i></button>` : ""}
      </div>`;
  } else {
    const tx = expenseTopupRecordById(id);
    if (!tx) return;
    detailAuditStatus = tx.auditStatus || "";
    detailAuditIds = [tx.id];
    const recordedText = expenseRecordedText(tx.createdAt);
    const customLogo = customLogoForWalletName(tx.wallet);
    modal.querySelector("#expenseTxDetailTitle").textContent = tx.isOpeningBalance ? "Opening balance" : "Money added";
    modal.querySelector("#expenseTxDetailMeta").textContent = `Recorded ${recordedText}`;
    modal.querySelector("#expenseTxDetailBody").innerHTML = `
      <div class="expense-tx-hero"><div class="expense-tx-icon expense-tx-icon--wallet">${getWalletIconHtml(tx.wallet || "Wallet",34,customLogo)}</div><div><small>${tx.isOpeningBalance ? "Opening balance" : "Amount received"}</small><strong>${money(tx.amount, tx.currency)}</strong><span>${escapeHtml(tx.wallet || "Wallet")}</span></div></div>
      <div class="expense-tx-detail-grid">
        <div><small>Wallet</small><strong>${getWalletIconHtml(tx.wallet || "Wallet",22,customLogo)} ${escapeHtml(tx.wallet || "—")}</strong></div>
        <div><small>Account type</small><strong>${escapeHtml(tx.accountType || "—")}</strong></div>
        <div><small>Transaction date</small><strong>${escapeHtml(displayDate(tx.date || "—"))}</strong></div>
        <div><small>Recorded at</small><strong>${escapeHtml(recordedText)}</strong></div>
      </div>
      ${expenseDetailGridHtml(expenseDetailsForDisplay(tx.details, tx.isTransfer ? "transfer" : "topup"))}
      <div class="expense-tx-note"><small>Notes / description</small><p>${escapeHtml(tx.notes && tx.notes !== "—" ? tx.notes : "No additional notes")}</p></div>
      <div class="expense-tx-actions">
        ${!tx.auditStatus && teamCanShowEdit("entries") ? `<button class="btn ghost expense-tx-action-icon" type="button" data-expense-record-edit="${escapeHtml(tx.id)}" data-expense-record-type="${tx.isOpeningBalance ? "opening" : "topup"}" aria-label="${tx.isOpeningBalance ? "Edit wallet" : "Edit money added"}" title="${tx.isOpeningBalance ? "Edit wallet" : "Edit money added"}"><i class="fa-solid fa-pen" aria-hidden="true"></i></button>` : ""}
        <button class="btn ghost expense-tx-action-icon" type="button" data-expense-record-pdf="${escapeHtml(tx.id)}" data-expense-record-type="${tx.isOpeningBalance ? "opening" : "topup"}" aria-label="Download PDF" title="Download PDF"><i class="fa-solid fa-file-pdf" aria-hidden="true"></i></button>
        ${!tx.auditStatus && !tx.isOpeningBalance && teamCanShowDelete("entries") ? `<button class="btn danger expense-tx-action-icon" type="button" data-expense-record-delete="${escapeHtml(tx.id)}" data-expense-record-type="topup" aria-label="Delete money added" title="Delete money added"><i class="fa-solid fa-trash" aria-hidden="true"></i></button>` : ""}
      </div>`;
  }
  modal.querySelectorAll("[data-expense-record-edit]").forEach(btn => btn.addEventListener("click", async e => { const b=e.currentTarget; closeModal("expenseTransactionDetailModal"); await runExpenseRecordEdit(b.dataset.expenseRecordType,b.dataset.expenseRecordEdit); }));
  modal.querySelectorAll("[data-expense-record-pdf]").forEach(btn => btn.addEventListener("click", async e => { const b=e.currentTarget; await runExpenseRecordPdf(b.dataset.expenseRecordType,b.dataset.expenseRecordPdf); }));
  modal.querySelectorAll("[data-expense-record-delete]").forEach(btn => btn.addEventListener("click", async e => { const b=e.currentTarget; closeModal("expenseTransactionDetailModal"); await runExpenseRecordDelete(b.dataset.expenseRecordType,b.dataset.expenseRecordDelete); }));
  modal.classList.remove("hide"); modal.setAttribute("aria-hidden","false"); document.body.style.overflow="hidden";
  if (window.ExpenseAudit) ExpenseAudit.decorateDetailModal(modal, { ids:detailAuditIds, status:detailAuditStatus, recordType, recordId:id });
}
window.openExpenseRecordDetail = openExpenseRecordDetail;

function expenseTransactionRecordById(txId){
  const id = String(txId || "");
  const accounts = typeof getExpenseAccounts === "function" ? getExpenseAccounts({ applyUiFilters: false }) : [];
  const items = groupExpenseItems(collectExpenseSpendRows(accounts));
  for (const item of items) {
    const tx = (item.txs || []).find(t => String(t.id) === id);
    if (tx) return { ...tx, itemName: item.displayName, currency: item.currency };
  }
  for (const rows of state.expenseLazy?.itemDetailCache?.values?.() || []) {
    const row = (Array.isArray(rows) ? rows : []).find(candidate => String(candidate?.id || "") === id);
    if (!row) continue;
    const key = expenseItemHistoryKey(row.currency, row.item_name);
    const summary = state.expenseLazy.itemSummaryByKey?.get?.(key) || { item_name: row.item_name, expense_type: row.expense_type, currency: row.currency };
    return expenseItemHistoryRowToTransaction(row, summary);
  }
  // A record opened from a wallet page (not part of any loaded list).
  const onDemand = state.entries.find(row => String(row.id) === id && row._expenseOnDemand);
  if (onDemand) {
    const account = accounts.find(a => a.group_id === onDemand.group_id);
    if (account) {
      const item = groupExpenseItems([{ row: onDemand, account }])[0];
      const tx = (item?.txs || []).find(t => String(t.id) === id);
      if (tx) return { ...tx, itemName: item.displayName, currency: item.currency };
    }
  }
  if (window.ExpenseAudit) return ExpenseAudit.inactiveExpenseTransactionById(id);
  return null;
}
window.getExpenseTransactionByIdForExport = expenseTransactionRecordById;

let expenseTxMenuPortalState = { panel: null, placeholder: null, button: null };
function closeExpenseTransactionMenus(){
  const { panel, placeholder, button } = expenseTxMenuPortalState;
  if (panel) {
    panel.classList.remove("is-open", "is-portal");
    panel.removeAttribute("style");
    if (placeholder?.parentNode) placeholder.parentNode.replaceChild(panel, placeholder);
  }
  if (button) button.setAttribute("aria-expanded", "false");
  document.querySelectorAll(".expense-tx-menu.is-open").forEach(menu => menu.classList.remove("is-open", "is-portal"));
  document.querySelectorAll(".expense-tx-menu-btn[aria-expanded=true], .expense-record-menu-btn[aria-expanded=true]").forEach(btn => btn.setAttribute("aria-expanded","false"));
  expenseTxMenuPortalState = { panel: null, placeholder: null, button: null };
}

function openExpenseTransactionMenu(button, panel){
  if (!button || !panel) return;
  if (expenseTxMenuPortalState.button === button
      && expenseTxMenuPortalState.panel === panel
      && panel.classList.contains("is-open")) {
    closeExpenseTransactionMenus();
    return;
  }
  closeExpenseTransactionMenus();
  const placeholder = document.createComment("expense-transaction-menu");
  panel.parentNode?.insertBefore(placeholder, panel);
  document.body.appendChild(panel);
  panel.classList.add("is-open", "is-portal");
  panel.style.position = "fixed";
  panel.style.zIndex = "2147482500";
  panel.style.visibility = "hidden";
  panel.style.display = "grid";
  const r = button.getBoundingClientRect();
  const menuWidth = Math.max(178, Math.min(230, panel.offsetWidth || 190));
  const menuHeight = panel.offsetHeight || 150;
  const margin = 10;
  const left = Math.max(margin, Math.min(window.innerWidth - menuWidth - margin, r.right - menuWidth));
  const below = r.bottom + 7;
  const top = below + menuHeight <= window.innerHeight - margin
    ? below
    : Math.max(margin, r.top - menuHeight - 7);
  panel.style.left = `${Math.round(left)}px`;
  panel.style.top = `${Math.round(top)}px`;
  panel.style.right = "auto";
  panel.style.visibility = "visible";
  button.setAttribute("aria-expanded", "true");
  expenseTxMenuPortalState = { panel, placeholder, button };
}

function ensureExpenseTransactionDetailModal(){
  let modal = document.getElementById("expenseTransactionDetailModal");
  if (modal) return modal;
  modal = document.createElement("div");
  modal.id = "expenseTransactionDetailModal";
  modal.className = "modal hide";
  modal.setAttribute("aria-hidden","true");
  modal.innerHTML = `<div class="modal-backdrop" data-expense-tx-close></div><div class="modal-dialog expense-tx-detail-dialog" role="dialog" aria-modal="true" aria-labelledby="expenseTxDetailTitle"><div class="modal-head"><div><p class="expense-tx-kicker"><i class="fa-solid fa-receipt"></i> Transaction</p><h3 id="expenseTxDetailTitle">Transaction details</h3><p id="expenseTxDetailMeta"></p></div><button class="icon-btn ghost" type="button" data-expense-tx-close aria-label="Close">×</button></div><div class="modal-body" id="expenseTxDetailBody"></div></div>`;
  document.body.appendChild(modal);
  modal.querySelectorAll("[data-expense-tx-close]").forEach(el => el.onclick = () => closeModal("expenseTransactionDetailModal"));
  return modal;
}

function openExpenseTransactionDetail(txId){
  const tx = expenseTransactionRecordById(txId);
  if (!tx) return;
  const modal = ensureExpenseTransactionDetailModal();
  const recorded = tx.createdAt ? new Date(tx.createdAt) : null;
  const recordedText = recorded && !Number.isNaN(recorded.getTime())
    ? recorded.toLocaleString(undefined,{year:"numeric",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit",second:"2-digit"})
    : `${displayDate(tx.date || "—")} · exact recorded time unavailable on legacy record`;
  const aiOrigin = typeof isTriplemAiOrigin === "function" && isTriplemAiOrigin("expenses", tx.id);
  const titleEl = modal.querySelector("#expenseTxDetailTitle");
  if (titleEl) titleEl.innerHTML = `${escapeHtml(tx.itemName || "Expense transaction")} ${aiOrigin && typeof aiOriginBadgeHtml === "function" ? aiOriginBadgeHtml("AI") : ""}`;
  modal.querySelector("#expenseTxDetailMeta").textContent = `Recorded ${recordedText}`;
  const logoMap = typeof getWalletCustomLogoMap === "function" ? getWalletCustomLogoMap() : new Map();
  const txWalletLogo = logoMap.get(String(tx.wallet || "").trim().toLowerCase()) || "";
  modal.querySelector("#expenseTxDetailBody").innerHTML = `
    <div class="expense-tx-hero"><div class="expense-tx-icon"><i class="fa-solid fa-wallet"></i></div><div><small>Amount</small><strong>${money(tx.amount, tx.currency)}</strong><span>${escapeHtml(tx.expenseType || "Other")}</span></div></div>
    <div class="expense-tx-detail-grid">
      <div><small>Account</small><strong>${getWalletIconHtml(tx.wallet || "Wallet",22,txWalletLogo)} ${escapeHtml(tx.wallet || "—")}</strong></div>
      <div><small>Transaction date</small><strong>${escapeHtml(displayDate(tx.date || "—"))}</strong></div>
      <div><small>Recorded at</small><strong>${escapeHtml(recordedText)}</strong></div>
      <div><small>VAT</small><strong>${tx.taxAmount ? `${money(tx.taxAmount, tx.currency)} (${escapeHtml(trimInventoryNumber(tx.taxRate,2))}%)` : "—"}</strong></div>
    </div>
    ${expenseDetailGridHtml(expenseDetailsForDisplay(tx.details, "expense"))}
    <div class="expense-tx-note"><small>Notes / description</small><p>${escapeHtml(tx.notes || "No additional notes")}</p></div>
    <div class="expense-tx-actions">
      ${!tx.auditStatus && teamCanShowEdit("entries") ? `<button class="btn ghost expense-tx-action-icon" type="button" data-expense-tx-edit="${escapeHtml(tx.id)}" aria-label="Edit transaction" title="Edit transaction"><i class="fa-solid fa-pen" aria-hidden="true"></i></button>` : ""}
      <button class="btn ghost expense-tx-action-icon" type="button" data-expense-tx-pdf="${escapeHtml(tx.id)}" aria-label="Download PDF" title="Download PDF"><i class="fa-solid fa-file-pdf" aria-hidden="true"></i></button>
      ${!tx.auditStatus && teamCanShowDelete("entries") ? `<button class="btn danger expense-tx-action-icon" type="button" data-expense-tx-delete="${escapeHtml(tx.id)}" aria-label="Delete transaction" title="Delete transaction"><i class="fa-solid fa-trash" aria-hidden="true"></i></button>` : ""}
    </div>`;
  modal.querySelector("[data-expense-tx-edit]")?.addEventListener("click", e => { closeModal("expenseTransactionDetailModal"); openEditModal(e.currentTarget.dataset.expenseTxEdit); });
  modal.querySelector("[data-expense-tx-pdf]")?.addEventListener("click", async e => { if(typeof downloadExpenseTransactionPDF==="function") await downloadExpenseTransactionPDF(e.currentTarget.dataset.expenseTxPdf); });
  modal.querySelector("[data-expense-tx-delete]")?.addEventListener("click", e => { closeModal("expenseTransactionDetailModal"); deleteEntry(e.currentTarget.dataset.expenseTxDelete); });
  modal.classList.remove("hide"); modal.setAttribute("aria-hidden","false"); document.body.style.overflow="hidden";
  if (window.ExpenseAudit) ExpenseAudit.decorateDetailModal(modal, { ids:[tx.id], status:tx.auditStatus || "", recordType:"expense", recordId:tx.id });
}
window.openExpenseTransactionDetail = openExpenseTransactionDetail;

function expenseItemHistoryRowToTransaction(row, summary = {}){
  const r = row || {};
  const entry = expenseActivityToEntry(r);
  const meta = entry?._expenseMeta || expenseMetaFromNotes(entry?.notes || r.notes || "");
  const gross = Number(r.amount ?? entry?.action_amount ?? 0);
  const tax = taxBreakdownFromMeta(meta, gross);
  const details = normalizeExpenseDetails(r.details || meta.details || {});
  return {
    id: r.id,
    date: r.activity_date || entry?.action_date,
    createdAt: r.created_at || r.updated_at || entry?.created_at || null,
    wallet: r.account_name || entry?.person_name || "Wallet",
    group_id: r.group_id || entry?.group_id,
    amount: gross,
    netAmount: Number(tax.net || 0),
    taxAmount: Number(tax.tax || 0),
    taxRate: Number(tax.rate || 0),
    taxMode: tax.mode,
    expenseType: r.expense_type || summary.expense_type || meta.expenseType || "Other",
    itemName: r.item_name || summary.item_name || meta.itemName || "Expense",
    currency: r.currency || summary.currency || entry?.currency || "AED",
    notes: cleanExpenseNote(r.notes || entry?.notes || ""),
    details,
    auditStatus: String(r.audit_status || "").toLowerCase(),
    editCount: Math.max(0, Number(r.edit_count || 0)),
    statusAt: r.status_at || null
  };
}

function expenseItemPageCacheKey(itemKey, page){
  return `${expenseLazyActivityQueryKey()}::${itemKey}::page:${Math.max(1, Number(page) || 1)}`;
}

function currentExpenseItemPageRows(itemKey){
  const page = window.ExpensePagination ? ExpensePagination.getPage(`history:${itemKey}`) : 1;
  return state.expenseLazy.itemDetailCache?.get?.(expenseItemPageCacheKey(itemKey, page)) || null;
}

function mergeExactExpenseItemSummaries(items){
  if (!isExpenseLazyMode() || state.expenseLazy.itemHistoryRpcAvailable !== true) return items;
  if (state.expenseLazy.itemSummaryQueryKey !== expenseLazyActivityQueryKey()) return items;
  const localByKey = new Map((items || []).map(item => [item.key, item]));
  const summaries = (state.expenseLazy.itemSummaries || []).filter(summary =>
    String(summary?.expense_type || "").trim().toLowerCase() !== "transfer"
  );
  return summaries.map(summary => {
    const key = expenseItemHistoryKey(summary.currency, summary.item_name);
    const local = localByKey.get(key);
    const activeCount = Math.max(0, Number(summary.transaction_count) || 0);
    const inactiveCount = Math.max(0, Number(summary.inactive_count) || 0);
    const recordCount = Math.max(activeCount + inactiveCount, Number(summary.record_count) || 0);
    const cachedRows = currentExpenseItemPageRows(key);
    const txs = cachedRows
      ? cachedRows.map(row => expenseItemHistoryRowToTransaction(row, summary))
      : [];
    return {
      key,
      displayName: String(summary.item_name || local?.displayName || "Expense"),
      expenseType: String(summary.expense_type || local?.expenseType || "Other"),
      currency: String(summary.currency || local?.currency || "AED"),
      total: Number(summary.total_amount || 0),
      taxTotal: Number(summary.tax_total || 0),
      netTotal: Number(summary.net_total || 0),
      transactionCount: activeCount,
      inactiveCount,
      recordCount,
      txs,
      detailComplete: !!cachedRows
    };
  });
}

async function ensureExpenseItemHistoryLoaded(itemKey, { force = false, page = null, all = false } = {}){
  if (!isExpenseLazyMode() || state.expenseLazy.itemHistoryRpcAvailable !== true) return false;
  const summary = state.expenseLazy.itemSummaryByKey?.get?.(itemKey);
  if (!summary) return false;
  if (all) {
    const bounds = expenseActivityQueryBounds();
    const search = String(state.search.expenses || "").trim();
    const groupId = state.expenseWalletFilter && state.expenseWalletFilter !== "all"
      ? String(state.expenseWalletFilter)
      : "";
    const exportRows = [];
    let offset = 0;
    const exportPageSize = 100;
    while (true) {
      const result = await fetchExpenseItemHistoryPageRpc({
        itemName: summary.item_name, currency: summary.currency,
        from: bounds.from || null, to: bounds.to || null, search, groupId,
        limit: exportPageSize, offset
      });
      exportRows.push(...(result.items || []));
      offset += (result.items || []).length;
      if (!result.hasMore || !(result.items || []).length) break;
    }
    const detailActions = exportRows.filter(row => !row.audit_status).map(expenseActivityToEntry);
    if (detailActions.length) {
      const principals = state.entries.filter(e => entryBelongsToLedgerScope(e, LEDGER_SCOPE_EXPENSES) && e.entry_kind === "principal");
      const currentActions = state.entries.filter(e => entryBelongsToLedgerScope(e, LEDGER_SCOPE_EXPENSES) && e.entry_kind !== "principal");
      const byId = new Map(currentActions.concat(detailActions).filter(Boolean).map(row => [row.id, row]));
      applyExpenseLazyEntries(principals, [...byId.values()]);
    }
    return true;
  }
  const pageSize = window.ExpensePagination?.PAGE_SIZE || 10;
  const requestedPage = Math.max(1, Number(page || (window.ExpensePagination ? ExpensePagination.getPage(`history:${itemKey}`) : 1) || 1));
  const cacheKey = expenseItemPageCacheKey(itemKey, requestedPage);
  if (!force && state.expenseLazy.itemDetailCache?.has?.(cacheKey)) {
    if (window.ExpensePagination) {
      const total = Math.max(0, Number(summary.record_count) || Number(summary.transaction_count || 0) + Number(summary.inactive_count || 0));
      ExpensePagination.setPage(`history:${itemKey}`, requestedPage, Math.max(1, Math.ceil(total / pageSize)));
    }
    return true;
  }
  if (state.expenseLazy.itemDetailLoading?.has?.(cacheKey)) {
    return state.expenseLazy.itemDetailLoading.get(cacheKey);
  }

  const task = (async () => {
    const bounds = expenseActivityQueryBounds();
    const search = String(state.search.expenses || "").trim();
    const groupId = state.expenseWalletFilter && state.expenseWalletFilter !== "all"
      ? String(state.expenseWalletFilter)
      : "";
    try {
      const result = await fetchExpenseItemHistoryPageRpc({
        itemName: summary.item_name,
        currency: summary.currency,
        from: bounds.from || null,
        to: bounds.to || null,
        search,
        groupId,
        limit: pageSize,
        offset: (requestedPage - 1) * pageSize
      });
      const rows = result.items || [];
      state.expenseLazy.itemServerPaging = state.expenseLazy.itemServerPaging !== false && result.serverPaged === true;
      state.expenseLazy.itemDetailCache.set(cacheKey, rows);
      const summaryTotal = Math.max(0, Number(summary.record_count) || Number(summary.transaction_count || 0) + Number(summary.inactive_count || 0));
      const total = Math.max(summaryTotal, Number(result.total || 0));
      const totalPages = Math.max(1, Number(result.totalPages || 0), Math.ceil(total / pageSize));
      state.expenseLazy.itemDetailPageMeta.set(`${expenseLazyActivityQueryKey()}::${itemKey}`, {
        page: requestedPage, total, totalPages
      });
      if (window.ExpensePagination) ExpensePagination.setPage(`history:${itemKey}`, requestedPage, totalPages);

      // Keep only the active rows needed for actions/detail overlays in the normal snapshot.
      // Deleted/archived rows remain outside balance calculations and are supplied by the audit read path.
      const detailActions = rows.filter(row => !row.audit_status).map(expenseActivityToEntry);
      if (detailActions.length) {
        const principals = state.entries.filter(e =>
          entryBelongsToLedgerScope(e, LEDGER_SCOPE_EXPENSES) && e.entry_kind === "principal"
        );
        const currentActions = state.entries.filter(e =>
          entryBelongsToLedgerScope(e, LEDGER_SCOPE_EXPENSES) && e.entry_kind !== "principal"
        );
        const byId = new Map(currentActions.concat(detailActions).filter(Boolean).map(row => [row.id, row]));
        applyExpenseLazyEntries(principals, [...byId.values()]);
      }
      return true;
    } catch (err) {
      if (isExpenseItemHistoryRpcMissingError(err)) {
        state.expenseLazy.itemHistoryRpcAvailable = false;
        console.warn("Paged expense item history RPC unavailable; retaining the currently loaded history.", err);
        return false;
      }
      console.warn("Expense item history page could not be loaded.", err);
      return false;
    } finally {
      state.expenseLazy.itemDetailLoading.delete(cacheKey);
    }
  })();
  state.expenseLazy.itemDetailLoading.set(cacheKey, task);
  return task;
}
window.ensureExpenseItemHistoryLoaded = ensureExpenseItemHistoryLoaded;

function walletRadioSafeId(groupId){
  return String(groupId || "").replace(/[^a-zA-Z0-9-]/g, "-");
}

function syncExpenseWalletSelectFilter(accounts = []){
  const select = document.getElementById("expenseWalletSelectFilter");
  if (!select) return;
  const rows = Array.isArray(accounts) ? accounts : [];
  const validIds = new Set(rows.map(a => String(a.group_id || "")).filter(Boolean));
  if (state.expenseWalletFilter !== "all" && !validIds.has(String(state.expenseWalletFilter || ""))) {
    state.expenseWalletFilter = "all";
  }
  const current = String(state.expenseWalletFilter || "all");
  const options = [
    `<option value="all">All Wallets</option>`,
    ...rows.map(account => {
      const gid = escapeHtml(String(account.group_id || ""));
      const name = escapeHtml(String(account.person_name || "Wallet"));
      const currency = escapeHtml(String(account.currency || ""));
      return `<option value="${gid}">${name}${currency ? ` · ${currency}` : ""}</option>`;
    })
  ].join("");
  if (select.innerHTML !== options) select.innerHTML = options;
  select.value = validIds.has(current) ? current : "all";

  if (select.dataset.expenseWalletBound === "1") return;
  select.dataset.expenseWalletBound = "1";
  select.addEventListener("change", async event => {
    const next = String(event.target.value || "all");
    const currentIds = new Set(getExpenseAccounts({ applyUiFilters: false }).map(a => String(a.group_id || "")));
    state.expenseWalletFilter = next === "all" || currentIds.has(next) ? next : "all";
    if (isExpenseLazyMode()) {
      try {
        await loadExpenseActivityForCurrentQuery({ force: true });
      } catch (err) {
        console.warn("Wallet filter reload failed:", err);
      }
    }
    renderExpensesList();
    renderExpenseOverviewWallets();
  });
}

function renderExpenseWalletBar(accounts){
  const host = els.expenseWalletFilters;
  if (!host) return;

  const blocks = [];
  const allId = "f_exp_wallet_all";
  const allChecked = state.expenseWalletFilter === "all" ? "checked" : "";
  blocks.push(`
    <div class="expense-wallet-card-wrap">
      <input type="radio" id="${allId}" name="f_exp_wallet" value="all" class="filter-radio expense-wallet-radio" ${allChecked}>
      <label for="${allId}" class="expense-wallet-card expense-wallet-card-all">
        <span class="expense-wallet-title">All wallets</span>
        <span class="expense-wallet-sub">Expense statement includes every wallet below.</span>
      </label>
    </div>
  `);

  for (const a of accounts){
    const rid = `f_exp_wallet_${walletRadioSafeId(a.group_id)}`;
    const ck = state.expenseWalletFilter === a.group_id ? "checked" : "";
    const totalTopup = Number(a.openingBalance || 0) + Number(a.addedMoney || 0);
    const gid = escapeHtml(a.group_id);
    const isBtcLive = a.currency === "BTC";
    const titleAmount = isBtcLive ? Number(a.balance || 0) : totalTopup;
    const walletAddressLine = a.btcAddress
      ? `<span class="expense-wallet-address mono" title="${escapeHtml(a.btcAddress)}">${escapeHtml(a.btcAddress)}</span>`
      : "";
    const inLabel = isBtcLive ? "Received" : "Top-up";
    const outLabel = isBtcLive ? "Sent" : "Spent";
    const btcStatusLine = isBtcLive && a.btcCache?.loading
      ? `<span><em>Blockchain</em> <strong>Loading...</strong></span>`
      : isBtcLive && a.btcCache?.error
      ? `<span><em>Blockchain</em> <strong title="${escapeHtml(a.btcCache.error)}">Needs refresh</strong></span>`
      : "";
    const pendingWalletEntryId = typeof offlinePendingEntryIdForGroup === "function" ? offlinePendingEntryIdForGroup(a.group_id) : "";
    const walletPendingControls = pendingWalletEntryId
      ? `${offlinePendingBadgeHtml(pendingWalletEntryId)}${offlineSyncButtonHtml(pendingWalletEntryId)}`
      : "";
    const walletActions = isBtcLive
      ? `
          <button type="button" class="expenseWalletQuick" data-action="details" data-group-id="${gid}">Details</button>
          <button type="button" class="expenseWalletQuick" data-action="pdf" data-group-id="${gid}">PDF</button>
          <button type="button" class="expenseWalletQuick expense-wallet-icon-action" data-action="edit-account" data-entry-id="${escapeHtml(a.principal?.id || "")}" aria-label="Edit wallet" title="Edit wallet"><i class="fa-solid fa-pen" aria-hidden="true"></i></button>
          <button type="button" class="expenseWalletQuick expense-wallet-icon-action danger" data-action="delete-account" data-entry-id="${escapeHtml(a.principal?.id || "")}" aria-label="Delete wallet" title="Delete wallet"><i class="fa-solid fa-trash" aria-hidden="true"></i></button>
        `
      : `
          <button type="button" class="expenseWalletQuick" data-action="details" data-group-id="${gid}">Details</button>
          <button type="button" class="expenseWalletQuick" data-action="topup" data-group-id="${gid}">Receive</button>
          <button type="button" class="expenseWalletQuick" data-action="expense" data-group-id="${gid}">Spend</button>
          <button type="button" class="expenseWalletQuick" data-action="pdf" data-group-id="${gid}">PDF</button>
          <button type="button" class="expenseWalletQuick expense-wallet-icon-action" data-action="edit-account" data-entry-id="${escapeHtml(a.principal?.id || "")}" aria-label="Edit wallet" title="Edit wallet"><i class="fa-solid fa-pen" aria-hidden="true"></i></button>
          <button type="button" class="expenseWalletQuick expense-wallet-icon-action danger" data-action="delete-account" data-entry-id="${escapeHtml(a.principal?.id || "")}" aria-label="Delete wallet" title="Delete wallet"><i class="fa-solid fa-trash" aria-hidden="true"></i></button>
        `;
    
    // Calculate USD equivalent for BTC wallets
    let btcUsdEquivalent = "";
    if (a.currency === "BTC") {
      const btcBalance = Number(a.balance || 0);
      
      if (btcBalance > 0) {
        // Always calculate USD equivalent, even if price is not available
        const usdValue = state.bitcoin.btcPrice ? 
          (btcBalance * state.bitcoin.btcPrice).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) :
          '0.00';
        
        btcUsdEquivalent = `<span class="btc-usd-equivalent"><em>≈ ${currencySymbolHtml("USD")}</em> <strong>${usdValue}</strong></span>`;
        
        // If no price available, fetch it and update
        if (!state.bitcoin.btcPrice) {
          btcFetchPrice().then(priceData => {
            if (priceData && priceData.price) {
              const updatedUsd = (btcBalance * priceData.price).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
              
              // Find and update the USD equivalent element
              setTimeout(() => {
                const walletElement = document.querySelector(`[data-group-id="${gid}"] .btc-usd-equivalent`);
                if (walletElement) {
                  walletElement.innerHTML = `<span class="btc-usd-equivalent"><em>≈ ${currencySymbolHtml("USD")}</em> <strong>${updatedUsd}</strong></span>`;
                } else {
                }
              }, 100);
            }
          }).catch(err => console.error('Failed to fetch price for BTC wallet:', err));
        }
      }
    }
    
    blocks.push(`
      <div class="expense-wallet-card-wrap">
        ${walletLogoPhotoMenuHtml(a.group_id, a.person_name || "Wallet", { hasCustomLogo: !!String(a.customLogoUrl || "").trim() })}
        <input type="radio" id="${rid}" name="f_exp_wallet" value="${gid}" class="filter-radio expense-wallet-radio" ${ck}>
        <label for="${rid}" class="expense-wallet-card wallet-details-card" data-group-id="${gid}" data-wallet-details="${gid}" title="View wallet details · Long-press to reorder">
          <span class="expense-wallet-title">${getWalletIconHtml(a.person_name || "Wallet", 18, a.customLogoUrl || "")} ${escapeHtml(a.person_name || "Wallet")} (${money(titleAmount, a.currency)})</span>
          ${walletAddressLine}
          <span class="expense-wallet-sub">${escapeHtml(a.accountType || "")} · ${currencySymbolHtml(a.currency)}${isBtcLive ? " · Live blockchain" : ""}</span>
          <div class="expense-wallet-stats">
            <span><em>${inLabel}</em> <strong>${money(totalTopup, a.currency)}</strong></span>
            <span><em>${outLabel}</em> <strong>${money(a.spentMoney, a.currency)}</strong></span>
            <span class="available-label"><em style="color: var(--success) !important;">Available</em> <strong class="available-amount">${money(a.balance, a.currency)}</strong></span>
            ${btcUsdEquivalent}
            ${btcStatusLine}
          </div>
        </label>
        <div class="expense-wallet-actions">
          ${walletPendingControls}
          ${walletActions}
          ${(() => {
            const seed = state.entries.find(e => e.group_id === a.group_id && e.is_legacy_meta);
            if (!seed || !window.DomainLedger) return "";
            return DomainLedger.legacyFixBadgeHtml(a.group_id, seed.id);
          })()}
        </div>
      </div>
    `);
  }

  closeAllWalletLogoMenus();
  if (!accounts.length && state.expenseLazy?.loadingSummaries && window.TriplemSkeleton) {
    host.innerHTML = window.TriplemSkeleton.html("wallets", 5, "Loading wallets");
    return;
  }
  host.innerHTML = blocks.join("");
  ensureExpenseWalletBarDelegation();
  bindWalletLogoMenus(host);
  ensureExpenseWalletReorder(host, {
    itemSelector: ".expense-wallet-card-wrap:has([data-wallet-details])",
    getGroupId: el => el.querySelector("[data-wallet-details]")?.dataset?.walletDetails
      || el.querySelector("[data-group-id]")?.dataset?.groupId
  });
}

function syncExpenseWalletDomOrder(orderedGroupIds){
  const ids = (Array.isArray(orderedGroupIds) ? orderedGroupIds : [])
    .map(id => String(id || "").trim())
    .filter(Boolean);
  if (!ids.length) return;

  const overview = document.getElementById("expenseOverviewWallets");
  if (overview) {
    const grid = overview.querySelector(".wallets-grid") || overview;
    const cards = Array.from(grid.querySelectorAll(".summary.wallet-details-card[data-wallet-details]"));
    const byId = new Map(cards.map(card => [String(card.dataset.walletDetails || ""), card]));
    ids.forEach(id => {
      const card = byId.get(id);
      if (card && card.parentNode === grid) grid.appendChild(card);
    });
    if (Array.isArray(overview.accounts) && overview.accounts.length) {
      const accountById = new Map(overview.accounts.map(a => [String(a.group_id || ""), a]));
      const orderedAccounts = ids.map(id => accountById.get(id)).filter(Boolean);
      const leftovers = overview.accounts.filter(a => !ids.includes(String(a.group_id || "")));
      overview.accounts = orderedAccounts.concat(leftovers);
    }
  }

  const bar = els.expenseWalletFilters;
  if (bar) {
    const wraps = Array.from(bar.querySelectorAll(".expense-wallet-card-wrap")).filter(wrap =>
      !!wrap.querySelector("[data-wallet-details]")
    );
    const byId = new Map();
    wraps.forEach(wrap => {
      const gid = String(
        wrap.querySelector("[data-wallet-details]")?.dataset?.walletDetails
        || wrap.querySelector("[data-group-id]")?.dataset?.groupId
        || ""
      );
      if (gid) byId.set(gid, wrap);
    });
    ids.forEach(id => {
      const wrap = byId.get(id);
      if (wrap && wrap.parentNode === bar) bar.appendChild(wrap);
    });
  }
}

function persistExpenseWalletOrder(orderedGroupIds){
  const ids = (Array.isArray(orderedGroupIds) ? orderedGroupIds : [])
    .map(id => String(id || "").trim())
    .filter(Boolean);
  if (!ids.length) return;
  const byGroup = new Map();
  for (const entry of state.entries || []) {
    if (!entry || entry.entry_kind !== "principal") continue;
    if (!hasExpenseAccountTag(entry.notes)) continue;
    const gid = String(entry.group_id || "").trim();
    if (gid) byGroup.set(gid, entry);
  }
  let changed = false;
  ids.forEach((gid, index) => {
    const entry = byGroup.get(gid);
    if (!entry) return;
    const nextNotes = upsertExpenseMetaInNote(entry.notes || null, {
      ...expenseMetaFromNotes(entry.notes),
      walletSortOrder: index
    });
    if (nextNotes === entry.notes) return;
    entry.notes = nextNotes;
    if (entry.meta && typeof entry.meta === "object") {
      entry.meta = { ...entry.meta, etype: "ACCOUNT", sort_order: index };
    } else {
      entry.meta = { etype: "ACCOUNT", sort_order: index };
    }
    changed = true;
    // Silent: avoid renderAll() flicker while wallet cards are already live-reordered.
    queueDatabasePatch(entry.id, { notes: nextNotes }, "Wallet order", entry, { silent: true });
  });
  if (!changed) {
    syncExpenseWalletDomOrder(ids);
    return;
  }
  invalidateExpenseAccountsSyncCache();
  // Keep existing amount HTML intact — only mirror card order across wallet lists.
  syncExpenseWalletDomOrder(ids);
}

function ensureExpenseWalletReorder(host, options = {}){
  if (!host || host.dataset.walletReorderBound === "1") return;
  host.dataset.walletReorderBound = "1";

  const LONG_MS = 450;
  const MOVE_CANCEL_PX = 14;
  const itemSelector = options.itemSelector || "[data-wallet-details]";
  const getGroupId = typeof options.getGroupId === "function"
    ? options.getGroupId
    : (el) => el?.dataset?.walletDetails || el?.dataset?.groupId;

  let pressTimer = null;
  let dragging = false;
  let suppressClick = false;
  let sourceEl = null;
  let pointerId = null;
  let ghost = null;
  let lastOver = null;
  let pressCard = null;
  let lastX = 0;
  let lastY = 0;
  const dragSession = typeof createCardReorderDragSession === "function"
    ? createCardReorderDragSession("expense-wallet-drag-lock")
    : null;

  const clearPress = () => {
    if (pressTimer) {
      clearTimeout(pressTimer);
      pressTimer = null;
    }
  };

  const clearSelection = () => {
    try {
      const sel = window.getSelection?.();
      if (sel && sel.rangeCount) sel.removeAllRanges();
    } catch (_) {}
  };

  const clearPressUi = () => {
    host.classList.remove("expense-wallet-press-armed");
    if (pressCard) {
      pressCard.classList.remove("expense-wallet-pressing");
      pressCard = null;
    }
  };

  const cleanupDrag = () => {
    clearPress();
    clearPressUi();
    dragging = false;
    sourceEl = null;
    pointerId = null;
    lastOver = null;
    host.classList.remove("expense-wallet-reordering");
    dragSession?.stop();
    document.documentElement.classList.remove("expense-wallet-drag-lock");
    document.body.classList.remove("expense-wallet-drag-lock");
    host.querySelectorAll(".expense-wallet-drag-source, .expense-wallet-drop-target").forEach(el => {
      el.classList.remove("expense-wallet-drag-source", "expense-wallet-drop-target");
    });
    if (ghost && ghost.parentNode) ghost.parentNode.removeChild(ghost);
    ghost = null;
  };

  const reorderableItems = () => Array.from(host.querySelectorAll(itemSelector))
    .filter(el => !!getGroupId(el));

  const beginDrag = (el, point) => {
    const gid = getGroupId(el);
    if (!gid) return;
    clearSelection();
    dragging = true;
    suppressClick = true;
    sourceEl = el;
    pointerId = point?.pointerId;
    host.classList.add("expense-wallet-reordering");
    document.documentElement.classList.add("expense-wallet-drag-lock");
    document.body.classList.add("expense-wallet-drag-lock");
    el.classList.add("expense-wallet-drag-source");
    try {
      if (point?.pointerId != null) el.setPointerCapture?.(point.pointerId);
    } catch (_) {}
    try {
      if (navigator.vibrate) navigator.vibrate(12);
    } catch (_) {}

    ghost = el.cloneNode(true);
    ghost.classList.add("expense-wallet-drag-ghost");
    ghost.querySelectorAll("button, a, input, .wallet-logo-menu-wrap").forEach(node => {
      try { node.remove(); } catch (_) {}
    });
    ghost.style.width = `${el.getBoundingClientRect().width}px`;
    document.body.appendChild(ghost);
    const gx = Number(point?.clientX ?? lastX);
    const gy = Number(point?.clientY ?? lastY);
    ghost.style.left = `${gx - 24}px`;
    ghost.style.top = `${gy - 24}px`;
    const syncDropFromPoint = (x, y) => {
      const over = findDropTarget(x, y);
      if (lastOver && lastOver !== over) lastOver.classList.remove("expense-wallet-drop-target");
      if (over) {
        over.classList.add("expense-wallet-drop-target");
        applyLiveReorder(over);
      }
      lastOver = over;
    };
    dragSession?.start(host, gy, {
      clientX: gx,
      onAutoScroll: (x, y) => syncDropFromPoint(x, y)
    });
  };

  const moveGhost = (clientX, clientY) => {
    if (!ghost) return;
    ghost.style.left = `${clientX - 24}px`;
    ghost.style.top = `${clientY - 24}px`;
  };

  const findDropTarget = (clientX, clientY) => {
    const under = document.elementFromPoint(clientX, clientY);
    const target = under?.closest?.(itemSelector);
    if (!target || !host.contains(target) || target === sourceEl) return null;
    return getGroupId(target) ? target : null;
  };

  const applyLiveReorder = (target) => {
    if (!sourceEl || !target || sourceEl === target) return;
    const items = reorderableItems();
    const from = items.indexOf(sourceEl);
    const to = items.indexOf(target);
    if (from < 0 || to < 0 || from === to) return;
    if (from < to) target.after(sourceEl);
    else target.before(sourceEl);
  };

  const finishDrag = () => {
    if (!dragging || !sourceEl) {
      cleanupDrag();
      return;
    }
    const ordered = reorderableItems().map(getGroupId).filter(Boolean);
    cleanupDrag();
    persistExpenseWalletOrder(ordered);
    setTimeout(() => { suppressClick = false; }, 0);
  };

  host.addEventListener("pointerdown", (e) => {
    if (e.button != null && e.button !== 0) return;
    if (e.target.closest("button, a, input, select, textarea, .expenseWalletQuick, .overview-card-actions, .wallet-logo-menu-wrap")) return;
    const card = e.target.closest(itemSelector);
    if (!card || !host.contains(card) || !getGroupId(card)) return;
    // Don't start reorder from the "All wallets" card
    if (card.classList?.contains?.("expense-wallet-card-all") || card.querySelector?.(".expense-wallet-card-all")) return;

    clearPress();
    clearPressUi();
    clearSelection();
    pressCard = card;
    card.classList.add("expense-wallet-pressing");
    host.classList.add("expense-wallet-press-armed");

    const startX = e.clientX;
    const startY = e.clientY;
    lastX = startX;
    lastY = startY;
    const activePointerId = e.pointerId;

    pressTimer = setTimeout(() => {
      pressTimer = null;
      beginDrag(card, { clientX: lastX, clientY: lastY, pointerId: activePointerId });
    }, LONG_MS);

    const onMove = (ev) => {
      if (activePointerId != null && ev.pointerId != null && ev.pointerId !== activePointerId) return;
      lastX = ev.clientX;
      lastY = ev.clientY;
      if (!dragging) {
        const dx = Math.abs(ev.clientX - startX);
        const dy = Math.abs(ev.clientY - startY);
        if (dx > MOVE_CANCEL_PX || dy > MOVE_CANCEL_PX) {
          clearPress();
          clearPressUi();
        }
        return;
      }
      if (ev.cancelable) ev.preventDefault();
      clearSelection();
      moveGhost(ev.clientX, ev.clientY);
      dragSession?.update(ev.clientX, ev.clientY);
      const over = findDropTarget(ev.clientX, ev.clientY);
      if (lastOver && lastOver !== over) lastOver.classList.remove("expense-wallet-drop-target");
      if (over) {
        over.classList.add("expense-wallet-drop-target");
        applyLiveReorder(over);
      }
      lastOver = over;
    };

    const onUp = (ev) => {
      if (activePointerId != null && ev?.pointerId != null && ev.pointerId !== activePointerId) return;
      document.removeEventListener("pointermove", onMove, true);
      document.removeEventListener("pointerup", onUp, true);
      document.removeEventListener("pointercancel", onUp, true);
      if (dragging) finishDrag();
      else {
        clearPress();
        clearPressUi();
      }
    };

    // Document + capture so mobile drag keeps working outside the host / after scroll.
    document.addEventListener("pointermove", onMove, { passive: false, capture: true });
    document.addEventListener("pointerup", onUp, { capture: true });
    document.addEventListener("pointercancel", onUp, { capture: true });
  }, { passive: true });

  host.addEventListener("click", (e) => {
    if (!suppressClick) return;
    e.preventDefault();
    e.stopPropagation();
    suppressClick = false;
  }, true);

  host.addEventListener("selectstart", (e) => {
    if (dragging || pressTimer || host.classList.contains("expense-wallet-press-armed") || host.classList.contains("expense-wallet-reordering")) {
      e.preventDefault();
    }
  });

  host.addEventListener("contextmenu", (e) => {
    if (!e.target.closest(itemSelector)) return;
    // Prevent long-press context menu on mobile while reordering
    if (dragging || pressTimer || host.classList.contains("expense-wallet-press-armed")) e.preventDefault();
  });
}

function ensureExpenseWalletBarDelegation(){
  const host = els.expenseWalletFilters;
  if (!host || host.dataset.delegated === "1") return;
  host.dataset.delegated = "1";

  host.addEventListener("click", async e => {
    if (e.target.closest("[data-offline-sync-id]")) return;
    if (host.classList.contains("expense-wallet-reordering")) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const legacyBtn = e.target.closest("[data-legacy-fix-id]");
    if (legacyBtn && host.contains(legacyBtn)) {
      e.preventDefault();
      e.stopPropagation();
      fixLegacyMetaEntry(legacyBtn.dataset.legacyFixId, legacyBtn.dataset.legacyFixGroup);
      return;
    }
    const quick = e.target.closest(".expenseWalletQuick");
    if (quick && host.contains(quick)) {
      e.preventDefault();
      e.stopPropagation();
      const action = quick.dataset.action;
      if (action === "details") openWalletDetailsOverlay(quick.dataset.groupId);
      if (action === "pdf") await downloadExpenseAccountPDF(quick.dataset.groupId);
      if (action === "topup") openExpenseModal("topup", quick.dataset.groupId);
      if (action === "expense") openExpenseModal("expense", quick.dataset.groupId);
      if (action === "edit-account") openEditModal(quick.dataset.entryId);
      if (action === "delete-account") await deleteEntry(quick.dataset.entryId);
      return;
    }
    if (e.target.closest(".wallet-logo-menu-wrap")) return;
    const card = e.target.closest(".expense-wallet-card[data-wallet-details]");
    if (card && host.contains(card)) {
      const groupId = card.dataset.walletDetails || card.dataset.groupId;
      if (groupId) openWalletDetailsOverlay(groupId);
    }
  });

  host.addEventListener("change", async e => {
    const inp = e.target.closest('input[name="f_exp_wallet"]');
    if (!inp || !host.contains(inp)) return;
    state.expenseWalletFilter = inp.value;
    if (isExpenseLazyMode()) {
      try {
        await loadExpenseActivityForCurrentQuery({ force: true });
      } catch (err) {
        console.warn("Wallet filter reload failed:", err);
      }
    }
    renderExpensesList();
    renderExpenseOverviewWallets();
  });
}

function renderExpenseAccountSelectors(){
  const accounts = getExpenseAccounts({ applyUiFilters: false }).filter(a => a.currency !== "BTC");
  const byCurrency = accounts.reduce((acc, account) => {
    const key = account.currency || "";
    acc[key] = acc[key] || [];
    acc[key].push(account);
    return acc;
  }, {});

  els.expenseTopupAccountSelect.innerHTML = accounts.length
    ? `<option value="">Choose account</option>${accounts.map(a => `<option value="${escapeHtml(a.group_id)}" data-currency="${escapeHtml(a.currency || "")}">${escapeHtml(a.person_name)} (${escapeHtml(a.accountType)}) - ${escapeHtml(formatReportAmount(a.balance, a.currency))}</option>`).join("")}`
    : `<option value="">No accounts found</option>`;
  syncCurrencySelectFonts(els.expenseTopupAccountSelect);

  const chosenCurrency = els.expenseCurrencySelect.value || "AED";
  const currencyAccounts = byCurrency[chosenCurrency] || [];
  els.expenseSpendAccountSelect.innerHTML = currencyAccounts.length
    ? `<option value="">Choose account</option>${currencyAccounts.map(a => `<option value="${escapeHtml(a.group_id)}" data-currency="${escapeHtml(a.currency || "")}">${escapeHtml(a.person_name)} (${escapeHtml(a.accountType)}) - ${escapeHtml(formatReportAmount(a.balance, a.currency))}</option>`).join("")}`
    : `<option value="">No account in ${escapeHtml(chosenCurrency)}</option>`;
  syncCurrencySelectFonts(els.expenseSpendAccountSelect);
}

function syncExpenseTaxDefaults(force = false) {
  if (!els.expenseEntryForm) return;
  const currency = String(els.expenseCurrencySelect?.value || state.lastCurrency || "AED");
  const defaults = getTaxSettingForCurrency(currency);
  if (force || els.expenseEntryForm.dataset.taxManual !== "true") {
    if (els.expenseTaxApplied) els.expenseTaxApplied.checked = false;
    if (els.expenseTaxRate) els.expenseTaxRate.value = defaults.rate ? trimInventoryNumber(defaults.rate, 2) : "";
    if (els.expenseTaxMode) els.expenseTaxMode.value = TAX_MODE_INCLUDE;
  }
  updateExpenseTaxPreview();
}

function getExpenseTaxBreakdown() {
  if (!els.expenseEntryForm) return calculateTaxBreakdown(0, 0, TAX_MODE_INCLUDE, false);
  const amount = Number(els.expenseEntryForm.querySelector('[name="amount"]')?.value || 0);
  const applied = !!els.expenseTaxApplied?.checked;
  const rate = normalizeTaxRate(els.expenseTaxRate?.value);
  const mode = normalizeTaxMode(els.expenseTaxMode?.value);
  return calculateTaxBreakdown(amount, rate, mode, applied);
}

function updateExpenseTaxPreview() {
  if (!els.expenseTaxPreview) return;
  const currency = String(els.expenseCurrencySelect?.value || state.lastCurrency || "AED");
  const breakdown = getExpenseTaxBreakdown();
  els.expenseTaxPreview.textContent = formatTaxSummary(breakdown, currency);
  applyCurrencyFontClass(els.expenseTaxPreview, currency);
}

function openExpenseModal(mode, presetGroupId = ""){
  resetExpenseTransactionEditState();
  const presetAccount = ((mode === "topup" || mode === "expense") && presetGroupId)
    ? getExpenseAccounts({ applyUiFilters: false }).find(a => a.group_id === presetGroupId)
    : null;
  if (presetAccount) {
    if (presetAccount?.currency === "BTC") {
      alert("BTC wallet balances and transactions are loaded directly from the blockchain.");
      return;
    }
  }

  els.expenseModal.classList.remove("hide");
  els.expenseModal.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
  if (window.TriplemAttachments) {
    if (mode === "expense") TriplemAttachments.prepare(els.expenseEntryForm, "expense");
    if (mode === "topup") TriplemAttachments.prepare(els.expenseTopupForm, "topup");
  }
  els.expenseAccountForm.classList.toggle("hide", mode !== "account");
  els.expenseTopupForm.classList.toggle("hide", mode !== "topup");
  els.expenseEntryForm.classList.toggle("hide", mode !== "expense");
  renderExpenseAccountSelectors();

  const accountDate = document.getElementById("expenseAccountDateInline");
  const topupDate = document.getElementById("expenseTopupDateInline");
  const entryDate = document.getElementById("expenseEntryDateInline");
  if (accountDate) {
    accountDate.classList.toggle("hide", mode !== "account");
    accountDate.required = mode === "account";
    if (mode !== "account") accountDate.removeAttribute("required");
  }
  if (topupDate) {
    topupDate.classList.toggle("hide", mode !== "topup");
    topupDate.required = mode === "topup";
    if (mode !== "topup") topupDate.removeAttribute("required");
  }
  if (entryDate) {
    entryDate.classList.toggle("hide", mode !== "expense");
    entryDate.required = mode === "expense";
    if (mode !== "expense") entryDate.removeAttribute("required");
  }
  if (els.expenseModalDesc) els.expenseModalDesc.classList.add("hide");

  if (mode === "account"){
    els.expenseModalTitle.textContent = "Add Expense Account";
    els.expenseAccountForm.reset();
    setCurrencyChoice(els.expenseAccountForm, state.lastCurrency || "AED");
    bindExpenseAccountDetailsUi(els.expenseAccountForm);
    syncExpenseAccountDetailsSection(els.expenseAccountForm);
    syncExpenseBtcAccountFields(els.expenseAccountForm);
    bindExpenseAccountCustomLogoUi(els.expenseAccountForm);
    syncExpenseAccountCustomLogoFields(els.expenseAccountForm);
    window.TriplemWalletLogos?.resetForm?.(els.expenseAccountForm);
    if (accountDate) accountDate.value = todayISO();
    defaultDateInputs(els.expenseAccountForm);
    if (accountDate && !accountDate.value) accountDate.value = todayISO();
  } else if (mode === "topup"){
    els.expenseModalTitle.textContent = "Add Money";
    els.expenseTopupForm.reset();
    els.expenseTopupForm.querySelectorAll("details.expense-optional-details").forEach(details => { details.open = false; });
    if (topupDate) topupDate.value = todayISO();
    defaultDateInputs(els.expenseTopupForm);
    if (topupDate && !topupDate.value) topupDate.value = todayISO();
    if (presetGroupId) {
      els.expenseTopupAccountSelect.value = presetGroupId;
      syncCurrencySelectFonts(els.expenseTopupAccountSelect);
    }
  } else {
    els.expenseModalTitle.textContent = "Add Expense";
    els.expenseEntryForm.reset();
    els.expenseEntryForm.querySelectorAll("details.expense-optional-details").forEach(details => { details.open = false; });
    els.expenseEntryForm.dataset.taxManual = "false";
    // When opened from a wallet card, that wallet is authoritative. Set its
    // currency before rebuilding the account options so the clicked wallet is
    // actually present in the filtered selector instead of inheriting the
    // currency from the previous expense entry.
    els.expenseCurrencySelect.value = presetAccount?.currency || state.lastCurrency || "AED";
    renderExpenseAccountSelectors();
    syncExpenseTaxDefaults(true);
    if (entryDate) entryDate.value = todayISO();
    defaultDateInputs(els.expenseEntryForm);
    if (entryDate && !entryDate.value) entryDate.value = todayISO();
    if (presetAccount) {
      els.expenseSpendAccountSelect.value = presetGroupId;
      syncCurrencySelectFonts(els.expenseSpendAccountSelect);
    }
    const intentAdd = els.expenseEntryForm.querySelector('input[name="expense_item_intent"][value="additional"]');
    if (intentAdd) intentAdd.checked = true;
    if (els.expenseItemIntentWrap) els.expenseItemIntentWrap.classList.add("hide");
    refreshExpenseItemIntentUi();
  }
}


function resetExpenseTransactionEditState(){
  const topupForm = els.expenseTopupForm;
  const expenseForm = els.expenseEntryForm;
  if (topupForm) {
    delete topupForm.dataset.editEntryId;
    const account = topupForm.querySelector('[name="group_id"]');
    if (account) account.disabled = false;
    const submit = topupForm.querySelector('button[type="submit"]');
    if (submit) submit.textContent = "Add Money";
  }
  if (expenseForm) {
    delete expenseForm.dataset.editEntryId;
    const account = expenseForm.querySelector('[name="group_id"]');
    const currency = expenseForm.querySelector('[name="currency"]');
    if (account) account.disabled = false;
    if (currency) currency.disabled = false;
    const submit = expenseForm.querySelector('button[type="submit"]');
    if (submit) submit.textContent = "Save Expense";
  }
}

function fillExpenseDetailFields(form, details, kind){
  const normalized = normalizeExpenseDetails(details || {});
  expenseDetailFieldsFor(kind).forEach(field => {
    const control = form?.querySelector(`[name="${field.form}"]`);
    if (!control) return;
    control.value = normalized[field.key] == null ? "" : String(normalized[field.key]);
  });
}

function openExpenseTransactionEditModal(entryOrId){
  const entry = typeof entryOrId === "string"
    ? state.entries.find(row => String(row.id) === String(entryOrId))
    : entryOrId;
  if (!entry || entry.entry_kind === "principal" || !hasExpenseAccountTag(entry.notes || "")) return false;
  const meta = expenseMetaFromNotes(entry.notes || "");
  const rowType = String(meta.rowType || "").toUpperCase();
  const expenseType = String(meta.expenseType || "").toLowerCase();
  if (!["TOPUP","EXPENSE"].includes(rowType) || expenseType === "transfer") return false;

  const mode = rowType === "TOPUP" ? "topup" : "expense";
  openExpenseModal(mode, entry.group_id);
  const form = mode === "topup" ? els.expenseTopupForm : els.expenseEntryForm;
  if (!form) return false;
  form.dataset.editEntryId = String(entry.id || "");

  if (mode === "topup") {
    els.expenseModalTitle.textContent = "Edit Money Added";
    const account = form.querySelector('[name="group_id"]');
    const amount = form.querySelector('[name="amount"]');
    const date = document.getElementById("expenseTopupDateInline");
    const notes = form.querySelector('[name="notes"]');
    if (account) { account.value = entry.group_id || ""; account.disabled = true; }
    if (amount) amount.value = entry.action_amount ?? "";
    if (date) date.value = entry.action_date || todayISO();
    if (notes) notes.value = cleanExpenseNoteForEdit(entry.notes || "");
    fillExpenseDetailFields(form, meta.details, "topup");
    const details = form.querySelector("details.expense-optional-details");
    if (details) details.open = Object.keys(normalizeExpenseDetails(meta.details || {})).length > 0;
    const submit = form.querySelector('button[type="submit"]');
    if (submit) submit.textContent = "Update";
  } else {
    els.expenseModalTitle.textContent = "Edit Expense";
    const item = form.querySelector('[name="item_name"]');
    const amount = form.querySelector('[name="amount"]');
    const currency = form.querySelector('[name="currency"]');
    const account = form.querySelector('[name="group_id"]');
    const type = form.querySelector('[name="expense_type"]');
    const customType = form.querySelector('[name="custom_expense_type"]');
    const date = document.getElementById("expenseEntryDateInline");
    const notes = form.querySelector('[name="notes"]');
    const taxMode = normalizeTaxMode(meta.taxMode || TAX_MODE_INCLUDE);
    const storedTotal = Number(entry.action_amount || 0);
    const editableAmount = meta.taxApplied && taxMode === TAX_MODE_ADD && Number(meta.netAmount) > 0
      ? Number(meta.netAmount)
      : storedTotal;

    if (item) item.value = meta.itemName || "";
    if (amount) amount.value = editableAmount || "";
    if (currency) { currency.value = entry.currency || "AED"; currency.disabled = true; }
    renderExpenseAccountSelectors();
    if (account) { account.value = entry.group_id || ""; account.disabled = true; }
    const typeIsKnown = type ? Array.from(type.options).some(option => option.value === meta.expenseType && option.value) : false;
    if (type) type.value = typeIsKnown ? meta.expenseType : (meta.expenseType ? "Other" : "");
    if (customType) customType.value = typeIsKnown || meta.expenseType === "Other" ? "" : (meta.expenseType || "");
    if (els.expenseTaxApplied) els.expenseTaxApplied.checked = !!meta.taxApplied;
    if (els.expenseTaxRate) els.expenseTaxRate.value = meta.taxRate != null ? trimInventoryNumber(meta.taxRate, 2) : "";
    if (els.expenseTaxMode) els.expenseTaxMode.value = taxMode;
    form.dataset.taxManual = "true";
    if (date) date.value = entry.action_date || todayISO();
    if (notes) notes.value = cleanExpenseNoteForEdit(entry.notes || "");
    fillExpenseDetailFields(form, meta.details, "expense");
    const details = form.querySelector("details.expense-optional-details");
    if (details) details.open = Object.keys(normalizeExpenseDetails(meta.details || {})).length > 0;
    const intentAdd = form.querySelector('input[name="expense_item_intent"][value="additional"]');
    if (intentAdd) intentAdd.checked = true;
    if (els.expenseItemIntentWrap) els.expenseItemIntentWrap.classList.add("hide");
    updateExpenseTaxPreview();
    const submit = form.querySelector('button[type="submit"]');
    if (submit) submit.textContent = "Update";
  }
  // Existing attachments of this record (view, add, replace, remove).
  if (window.TriplemAttachments) {
    const attForm = mode === "topup" ? els.expenseTopupForm : els.expenseEntryForm;
    const ref = TriplemAttachments.refForEntry(entry);
    if (ref) TriplemAttachments.showExisting(attForm, ref);
  }
  return true;
}
window.openExpenseTransactionEditModal = openExpenseTransactionEditModal;

function finishExpenseTransactionEdit(currentEntry, updatedEntry, patchBody){
  state.entries = state.entries.map(entry => entry.id === currentEntry.id ? updatedEntry : entry);
  if (!isBackupMode()) queueDatabasePatch(currentEntry.id, patchBody, "Entry", updatedEntry);
  closeModal("expenseModal");
  resetExpenseTransactionEditState();
  if (isBackupMode()) refreshBackupView();
  else {
    renderAll();
    if (state.expenseLazy.rpcAvailable !== false) {
      Promise.resolve()
        .then(() => new Promise(resolve => setTimeout(resolve, 280)))
        .then(() => invalidateAndRefreshExpenseLazy({ refreshActivity: true }))
        .then(ok => {
          if (!ok) return;
          invalidateExpenseAccountsSyncCache();
          renderExpenseOverviewWallets();
          if (getActiveTabKey() === "expenses") renderExpensesList();
        })
        .catch(() => {});
    }
  }
  logEntryUpdated(updatedEntry);
  if (isBackupMode() && typeof showEntryConfirmation === "function") {
    showEntryConfirmation("Transaction updated locally.", "success");
  }
}

async function uploadWalletLogoToStorage(userId, groupId, file){
  if (!file) return "";
  if (!String(file.type || "").startsWith("image/")) {
    throw new Error("Wallet logo must be an image file (PNG, JPG, or WebP).");
  }
  const uploadFile = await fileOrCompressedForUpload(file, { maxEdge: 512, quality: 0.82, preferJpeg: true });
  if ((uploadFile.size || file.size) > 2 * 1024 * 1024) {
    throw new Error("Wallet logo must be 2MB or smaller after compression.");
  }
  const dbConfig = getSupabaseConfig();
  const name = uploadFile.name || file.name || "logo.jpg";
  const ext = (name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
  const path = `${userId}/wallet-${groupId || "new"}-${Date.now()}.${ext}`;
  const res = await logoStorageWrite("put", path, uploadFile, { contentType: uploadFile.type || file.type || "image/jpeg" });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `Wallet logo upload failed (${res.status})`);
  }
  return `${dbConfig.supabaseUrl}/storage/v1/object/public/company-logos/${path}`;
}

async function deleteWalletLogoFromStorage(url){
  if (window.TriplemWalletLogos?.isR2Ref?.(url)) return window.TriplemWalletLogos.remove(url);
  const path = typeof walletLogoStorageObjectPath === "function" ? walletLogoStorageObjectPath(url) : "";
  if (!path) return false;
  if (typeof isStoredWalletLogoUrl === "function" && !isStoredWalletLogoUrl(url)) return false;
  try {
    const res = await logoStorageWrite("delete", path);
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      console.warn("Wallet logo storage delete failed:", res.status, text);
      return false;
    }
    return true;
  } catch (err) {
    console.warn("Wallet logo storage delete error:", err);
    return false;
  }
}

function findExpenseWalletPrincipal(groupId){
  const gid = String(groupId || "").trim();
  if (!gid) return null;
  return (state.entries || []).find(e =>
    e
    && String(e.group_id || "") === gid
    && e.entry_kind === "principal"
    && hasExpenseAccountTag(e.notes)
  ) || null;
}

function getExpenseWalletLogoState(groupId){
  const accounts = typeof getExpenseAccounts === "function" ? getExpenseAccounts({ applyUiFilters: false }) : [];
  const account = accounts.find(a => String(a.group_id) === String(groupId));
  const name = account?.person_name || findExpenseWalletPrincipal(groupId)?.person_name || "Wallet";
  const custom = String(account?.customLogoUrl || expenseMetaFromNotes(findExpenseWalletPrincipal(groupId)?.notes || "").customLogoUrl || "").trim();
  const src = typeof resolveWalletLogoSrc === "function" ? resolveWalletLogoSrc(name, custom) : custom;
  return { groupId, name, customLogoUrl: custom, src, account };
}

function ensureWalletLogoViewerModal(){
  let modal = document.getElementById("walletLogoViewerModal");
  if (modal) return modal;
  modal = document.createElement("div");
  modal.id = "walletLogoViewerModal";
  modal.className = "modal hide wallet-logo-viewer-modal";
  modal.setAttribute("aria-hidden", "true");
  modal.innerHTML = `
    <div class="modal-backdrop" data-close-wallet-logo-viewer></div>
    <div class="modal-dialog wallet-logo-viewer-dialog" role="dialog" aria-modal="true" aria-labelledby="walletLogoViewerTitle">
      <div class="modal-head">
        <div>
          <h3 id="walletLogoViewerTitle">Wallet logo</h3>
          <p class="help" id="walletLogoViewerDesc">Full-size wallet photo</p>
        </div>
        <button class="icon-btn ghost" type="button" data-close-wallet-logo-viewer aria-label="Close">×</button>
      </div>
      <div class="modal-body wallet-logo-viewer-body">
        <img id="walletLogoViewerImg" alt="Wallet logo" />
      </div>
      <div class="modal-actions wallet-logo-viewer-actions">
        <button type="button" class="btn soft" id="walletLogoViewerChangeBtn"><i class="fa-solid fa-camera"></i> Change</button>
        <button type="button" class="btn ghost" data-close-wallet-logo-viewer>Close</button>
      </div>
    </div>`;
  document.body.appendChild(modal);
  modal.querySelectorAll("[data-close-wallet-logo-viewer]").forEach(el => {
    el.addEventListener("click", e => {
      e.preventDefault();
      closeWalletLogoViewer();
    });
  });
  modal.addEventListener("click", e => {
    if (e.target && e.target.matches(".modal-backdrop")) closeWalletLogoViewer();
  });
  document.getElementById("walletLogoViewerChangeBtn")?.addEventListener("click", e => {
    e.preventDefault();
    const gid = modal.dataset.groupId || "";
    closeWalletLogoViewer();
    if (gid) startExpenseWalletLogoChange(gid);
  });
  return modal;
}

function closeWalletLogoViewer(){
  const modal = document.getElementById("walletLogoViewerModal");
  if (!modal) return;
  modal.classList.add("hide");
  modal.setAttribute("aria-hidden", "true");
  modal.dataset.groupId = "";
  const img = document.getElementById("walletLogoViewerImg");
  if (img) img.removeAttribute("src");
  document.body.style.overflow = "";
}

function openWalletLogoViewer(groupId){
  const info = getExpenseWalletLogoState(groupId);
  const modal = ensureWalletLogoViewerModal();
  const title = document.getElementById("walletLogoViewerTitle");
  const desc = document.getElementById("walletLogoViewerDesc");
  const img = document.getElementById("walletLogoViewerImg");
  modal.dataset.groupId = String(groupId || "");
  if (title) title.textContent = info.name || "Wallet logo";
  if (desc) {
    desc.textContent = info.customLogoUrl
      ? "Custom wallet logo"
      : "Default / predefined wallet logo";
  }
  if (img) {
    img.alt = `${info.name || "Wallet"} logo`;
    img.onerror = function () {
      if (this.dataset.fallbackApplied === "1") {
        this.onerror = null;
        return;
      }
      this.dataset.fallbackApplied = "1";
      this.onerror = null;
      this.src = DEFAULT_WALLET_LOGO_PATH;
    };
    img.dataset.fallbackApplied = "";
    img.src = info.src || DEFAULT_WALLET_LOGO_PATH;
  }
  const changeBtn = document.getElementById("walletLogoViewerChangeBtn");
  if (changeBtn) {
    const canEdit = typeof teamCanShowEdit !== "function" || teamCanShowEdit("entries");
    changeBtn.classList.toggle("hide", !canEdit);
  }
  modal.classList.remove("hide");
  modal.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
}

function ensureWalletLogoFileInput(){
  let input = document.getElementById("walletLogoChangeFileInput");
  if (input) return input;
  input = document.createElement("input");
  input.id = "walletLogoChangeFileInput";
  input.type = "file";
  input.accept = "image/png,image/jpeg,image/webp,image/*";
  input.className = "hide";
  input.hidden = true;
  document.body.appendChild(input);
  input.addEventListener("change", async () => {
    const file = input.files?.[0];
    const groupId = input.dataset.groupId || "";
    input.value = "";
    input.dataset.groupId = "";
    if (!file || !groupId) return;
    try {
      await changeExpenseWalletLogo(groupId, file);
    } catch (err) {
      alert(err?.message || "Could not change wallet logo.");
    }
  });
  return input;
}

function startExpenseWalletLogoChange(groupId){
  if (typeof teamCanShowEdit === "function" && !teamCanShowEdit("entries")) {
    alert("You do not have permission to change wallet logos.");
    return;
  }
  if (window.TriplemWalletLogos?.openForWallet) {
    window.TriplemWalletLogos.openForWallet(groupId);
    return;
  }
  const input = ensureWalletLogoFileInput();
  input.dataset.groupId = String(groupId || "");
  input.click();
}

async function changeExpenseWalletLogo(groupId, file){
  const gid = String(groupId || "").trim();
  if (!gid) throw new Error("Wallet not found.");
  if (!file) throw new Error("Choose a logo image.");
  if (!findExpenseWalletPrincipal(gid)) throw new Error("Wallet account not found.");
  if (!String(file.type || "").startsWith("image/")) throw new Error("Wallet logo must be an image file (PNG, JPG, or WebP).");
  // Shown straight away as a compact image saved with the wallet; then moved to the
  // Cloudflare file storage in the background (Supabase storage is no longer used for new logos).
  const dataUrl = await compressWalletLogoDataUrl(file);
  setExpenseWalletLogoValue(gid, dataUrl);
  if (window.TriplemWalletLogos?.promote) window.TriplemWalletLogos.promote(gid, dataUrl);
}

/** Sets a wallet's logo reference ("" = automatic, built-in path, data URL or r2:<id>).
 *  onlyIfCurrent: change only when the wallet still has that logo (background updates). */
function setExpenseWalletLogoValue(groupId, nextLogo, { onlyIfCurrent = null } = {}){
  const gid = String(groupId || "").trim();
  const principal = findExpenseWalletPrincipal(gid);
  if (!principal) return false;
  const prevMeta = expenseMetaFromNotes(principal.notes || "");
  const previousLogo = String(prevMeta.customLogoUrl || "").trim();
  nextLogo = String(nextLogo || "").trim();
  if (onlyIfCurrent != null && previousLogo !== String(onlyIfCurrent).trim()) return false;
  if (previousLogo === nextLogo) return true;

  const nextNotes = upsertExpenseMetaInNote(principal.notes || null, {
    ...prevMeta,
    customLogoUrl: nextLogo
  });
  principal.notes = nextNotes;
  if (typeof queueDatabasePatch === "function") {
    queueDatabasePatch(principal.id, { notes: nextNotes }, "Wallet logo", principal);
  }

  if (state.expenseLazy?.summaryByGroupId?.has?.(gid)) {
    const prev = state.expenseLazy.summaryByGroupId.get(gid) || {};
    state.expenseLazy.summaryByGroupId.set(gid, { ...prev, custom_logo_url: nextLogo });
  }

  invalidateExpenseAccountsSyncCache();
  renderExpenseOverviewWallets();
  renderExpenseWalletBar(getExpenseAccounts());
  if (typeof renderExpensesList === "function") renderExpensesList();

  // Only uploaded logos (Supabase storage or Cloudflare file storage) are deleted —
  // never built-in logo files or images saved with the wallet.
  if (
    previousLogo
    && previousLogo !== nextLogo
    && typeof isStoredWalletLogoUrl === "function"
    && isStoredWalletLogoUrl(previousLogo)
  ) {
    deleteWalletLogoFromStorage(previousLogo).catch(() => {});
  }
  return true;
}

function ensureWalletLogoDefaultConfirmModal(){
  let modal = document.getElementById("walletLogoDefaultConfirmModal");
  if (modal) return modal;
  modal = document.createElement("div");
  modal.id = "walletLogoDefaultConfirmModal";
  modal.className = "modal hide wallet-logo-default-confirm-modal";
  modal.setAttribute("aria-hidden", "true");
  modal.innerHTML = `
    <div class="modal-backdrop" data-close-wallet-logo-default></div>
    <div class="modal-dialog wallet-logo-default-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="walletLogoDefaultConfirmTitle">
      <div class="modal-head smart-pin-confirm-head is-danger">
        <div class="smart-pin-confirm-icon" aria-hidden="true"><i class="fa-solid fa-triangle-exclamation"></i></div>
        <div>
          <h3 id="walletLogoDefaultConfirmTitle">Restore default logo?</h3>
          <p class="help" id="walletLogoDefaultConfirmDesc">The uploaded wallet logo will be deleted and the default or predefined wallet logo will be applied.</p>
        </div>
        <button class="icon-btn ghost" type="button" data-close-wallet-logo-default aria-label="Close">×</button>
      </div>
      <div class="modal-body">
        <p class="wallet-logo-default-warning" id="walletLogoDefaultConfirmWarn">
          This removes the custom photo from this wallet. If it was stored online, the uploaded file will also be deleted. This cannot be undone.
        </p>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn ghost" data-close-wallet-logo-default>Cancel</button>
        <button type="button" class="btn danger" id="walletLogoDefaultConfirmBtn">Use default</button>
      </div>
    </div>`;
  document.body.appendChild(modal);
  modal.querySelectorAll("[data-close-wallet-logo-default]").forEach(el => {
    el.addEventListener("click", e => {
      e.preventDefault();
      closeWalletLogoDefaultConfirm(false);
    });
  });
  modal.addEventListener("click", e => {
    if (e.target && e.target.matches(".modal-backdrop")) closeWalletLogoDefaultConfirm(false);
  });
  document.getElementById("walletLogoDefaultConfirmBtn")?.addEventListener("click", e => {
    e.preventDefault();
    closeWalletLogoDefaultConfirm(true);
  });
  return modal;
}

let walletLogoDefaultConfirmResolve = null;

function closeWalletLogoDefaultConfirm(confirmed){
  const modal = document.getElementById("walletLogoDefaultConfirmModal");
  if (modal) {
    modal.classList.add("hide");
    modal.setAttribute("aria-hidden", "true");
    modal.dataset.groupId = "";
  }
  document.body.style.overflow = "";
  const resolve = walletLogoDefaultConfirmResolve;
  walletLogoDefaultConfirmResolve = null;
  if (typeof resolve === "function") resolve(!!confirmed);
}

function openWalletLogoDefaultConfirm(groupId){
  const info = getExpenseWalletLogoState(groupId);
  const modal = ensureWalletLogoDefaultConfirmModal();
  const title = document.getElementById("walletLogoDefaultConfirmTitle");
  const desc = document.getElementById("walletLogoDefaultConfirmDesc");
  const warn = document.getElementById("walletLogoDefaultConfirmWarn");
  modal.dataset.groupId = String(groupId || "");
  if (title) title.textContent = `Restore default logo?`;
  if (desc) {
    desc.textContent = info.name
      ? `“${info.name}” is using an uploaded logo.`
      : "This wallet is using an uploaded logo.";
  }
  if (warn) {
    warn.textContent = "The uploaded wallet logo will be deleted and the default or predefined wallet logo will be applied. This cannot be undone.";
  }
  modal.classList.remove("hide");
  modal.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";

  return new Promise(resolve => {
    walletLogoDefaultConfirmResolve = resolve;
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      document.removeEventListener("keydown", onKey);
      closeWalletLogoDefaultConfirm(false);
    };
    document.addEventListener("keydown", onKey);
    const prevResolve = resolve;
    walletLogoDefaultConfirmResolve = (value) => {
      document.removeEventListener("keydown", onKey);
      prevResolve(value);
    };
  });
}

async function startExpenseWalletLogoDefault(groupId){
  if (typeof teamCanShowEdit === "function" && !teamCanShowEdit("entries")) {
    alert("You do not have permission to change wallet logos.");
    return;
  }
  const gid = String(groupId || "").trim();
  if (!gid) return;
  const info = getExpenseWalletLogoState(gid);
  if (!info.customLogoUrl) {
    alert("This wallet is already using the default logo.");
    return;
  }
  const ok = await openWalletLogoDefaultConfirm(gid);
  if (!ok) return;
  try {
    await resetExpenseWalletLogoToDefault(gid);
  } catch (err) {
    alert(err?.message || "Could not restore the default wallet logo.");
  }
}

async function resetExpenseWalletLogoToDefault(groupId){
  const gid = String(groupId || "").trim();
  if (!gid) throw new Error("Wallet not found.");
  const principal = findExpenseWalletPrincipal(gid);
  if (!principal) throw new Error("Wallet account not found.");
  const previousLogo = String(expenseMetaFromNotes(principal.notes || "").customLogoUrl || "").trim();
  if (!previousLogo) return;
  setExpenseWalletLogoValue(gid, "");
}

function syncWalletLogoMenuDefaultVisibility(panel, groupId){
  if (!panel) return;
  const info = getExpenseWalletLogoState(groupId);
  const hasCustom = !!String(info.customLogoUrl || "").trim();
  const canEdit = typeof teamCanShowEdit !== "function" || teamCanShowEdit("entries");
  const defaultBtn = panel.querySelector('.walletLogoMenuAction[data-action="default"]');
  if (defaultBtn) defaultBtn.classList.toggle("hide", !(hasCustom && canEdit));
}

function restoreWalletLogoMenuPanel(panel){
  if (!panel) return;
  const home = panel._walletLogoMenuHome;
  panel.classList.remove("open");
  panel.removeAttribute("data-wallet-logo-portaled");
  panel.style.removeProperty("top");
  panel.style.removeProperty("left");
  panel.style.removeProperty("right");
  panel.style.removeProperty("z-index");
  panel.style.removeProperty("visibility");
  panel.style.removeProperty("max-height");
  if (home?.isConnected) home.appendChild(panel);
  else if (!panel.parentElement?.classList.contains("wallet-logo-menu-wrap")) panel.remove();
  panel._walletLogoMenuHome = null;
  panel._walletLogoMenuTrigger = null;
}

function positionWalletLogoMenu(trigger, panel){
  if (!trigger?.isConnected || !panel?.isConnected) return;
  const rect = trigger.getBoundingClientRect();
  const viewportWidth = Math.max(0, document.documentElement.clientWidth || window.innerWidth);
  const viewportHeight = Math.max(0, document.documentElement.clientHeight || window.innerHeight);
  const edge = 8;
  const gap = 6;
  const panelWidth = Math.min(panel.offsetWidth || 120, Math.max(0, viewportWidth - edge * 2));
  const panelHeight = panel.offsetHeight || 92;
  const left = Math.min(
    Math.max(edge, rect.right - panelWidth),
    Math.max(edge, viewportWidth - panelWidth - edge)
  );
  const roomBelow = viewportHeight - rect.bottom - edge;
  const roomAbove = rect.top - edge;
  const opensAbove = roomBelow < panelHeight + gap && roomAbove > roomBelow;
  const top = opensAbove
    ? Math.max(edge, rect.top - panelHeight - gap)
    : Math.min(rect.bottom + gap, Math.max(edge, viewportHeight - panelHeight - edge));
  panel.style.left = `${Math.round(left)}px`;
  panel.style.top = `${Math.round(top)}px`;
  panel.style.right = "auto";
  panel.style.maxHeight = `${Math.max(80, viewportHeight - edge * 2)}px`;
  panel.style.visibility = "visible";
}

function closeAllWalletLogoMenus(exceptPanel = null){
  document.querySelectorAll(".wallet-logo-menu-dropdown.open, .wallet-logo-menu-dropdown[data-wallet-logo-portaled='true']").forEach(panel => {
    if (exceptPanel && panel === exceptPanel) return;
    const trigger = panel._walletLogoMenuTrigger;
    if (trigger) trigger.setAttribute("aria-expanded", "false");
    restoreWalletLogoMenuPanel(panel);
  });
  document.querySelectorAll(".wallet-logo-photo-btn[aria-expanded='true']").forEach(btn => {
    if (exceptPanel && exceptPanel._walletLogoMenuTrigger === btn) return;
    btn.setAttribute("aria-expanded", "false");
  });
}

function runWalletLogoMenuAction(actionBtn){
  if (!actionBtn) return;
  const groupId = actionBtn.dataset.groupId || "";
  const action = actionBtn.dataset.action;
  closeAllWalletLogoMenus();
  if (action === "view") openWalletLogoViewer(groupId);
  if (action === "change") startExpenseWalletLogoChange(groupId);
  if (action === "default") startExpenseWalletLogoDefault(groupId);
}

function bindWalletLogoMenus(root){
  if (!root || root.dataset.walletLogoMenusBound === "1") return;
  root.dataset.walletLogoMenusBound = "1";

  root.addEventListener("click", e => {
    const actionBtn = e.target.closest(".walletLogoMenuAction");
    if (actionBtn && root.contains(actionBtn)) {
      e.preventDefault();
      e.stopPropagation();
      runWalletLogoMenuAction(actionBtn);
      return;
    }

    const trigger = e.target.closest("[data-wallet-logo-trigger]");
    if (trigger && root.contains(trigger)) {
      e.preventDefault();
      e.stopPropagation();
      const key = trigger.dataset.walletLogoTrigger;
      const panel = root.querySelector(`[data-wallet-logo-panel="${CSS.escape ? CSS.escape(key) : key}"]`)
        || root.querySelector(`[data-wallet-logo-panel="${key}"]`)
        || Array.from(document.querySelectorAll(".wallet-logo-menu-dropdown[data-wallet-logo-portaled='true']"))
          .find(item => item._walletLogoMenuTrigger === trigger);
      if (!panel) return;
      const willOpen = !panel.classList.contains("open");
      closeAllWalletLogoMenus(willOpen ? panel : null);
      if (willOpen) {
        syncWalletLogoMenuDefaultVisibility(panel, key);
        panel._walletLogoMenuHome = panel.parentElement;
        panel._walletLogoMenuTrigger = trigger;
        panel.setAttribute("data-wallet-logo-portaled", "true");
        panel.style.visibility = "hidden";
        document.body.appendChild(panel);
        panel.classList.add("open");
        trigger.setAttribute("aria-expanded", "true");
        positionWalletLogoMenu(trigger, panel);
        requestAnimationFrame(() => panel.querySelector(".walletLogoMenuAction:not(.hide)")?.focus());
      } else {
        trigger.setAttribute("aria-expanded", "false");
        restoreWalletLogoMenuPanel(panel);
      }
    }
  });
}

document.addEventListener("click", e => {
  const actionBtn = e.target.closest(".walletLogoMenuAction");
  if (actionBtn) {
    e.preventDefault();
    e.stopImmediatePropagation();
    runWalletLogoMenuAction(actionBtn);
    return;
  }
  if (e.target.closest(".wallet-logo-menu-wrap, .wallet-logo-menu-dropdown[data-wallet-logo-portaled='true']")) return;
  closeAllWalletLogoMenus();
});
window.addEventListener("scroll", () => closeAllWalletLogoMenus(), { passive: true, capture: true });
window.addEventListener("resize", () => closeAllWalletLogoMenus(), { passive: true });
document.addEventListener("keydown", e => {
  if (e.key !== "Escape") return;
  const defaultModal = document.getElementById("walletLogoDefaultConfirmModal");
  if (defaultModal && !defaultModal.classList.contains("hide")) {
    closeWalletLogoDefaultConfirm(false);
    return;
  }
  if (document.getElementById("walletLogoViewerModal") && !document.getElementById("walletLogoViewerModal").classList.contains("hide")) {
    closeWalletLogoViewer();
    return;
  }
  const openTrigger = document.querySelector(".wallet-logo-photo-btn[aria-expanded='true']");
  closeAllWalletLogoMenus();
  openTrigger?.focus();
});

function readFileAsDataUrl(file){
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error || new Error("Could not read logo file."));
    reader.readAsDataURL(file);
  });
}

async function compressWalletLogoDataUrl(file, maxSize = 512, quality = 0.82){
  const blob = await compressImageFileForUpload(file, { maxEdge: maxSize, quality, preferJpeg: true });
  if (!blob) {
    const raw = await readFileAsDataUrl(file);
    return raw;
  }
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error || new Error("Could not read compressed logo."));
    reader.readAsDataURL(blob);
  });
}

/**
 * True if canvas pixels include any non-opaque alpha (sampled for large images).
 */
function canvasHasTransparentPixels(ctx, width, height){
  try {
    const w = Math.max(1, width | 0);
    const h = Math.max(1, height | 0);
    const stepX = Math.max(1, Math.floor(w / 64));
    const stepY = Math.max(1, Math.floor(h / 64));
    const data = ctx.getImageData(0, 0, w, h).data;
    for (let y = 0; y < h; y += stepY) {
      for (let x = 0; x < w; x += stepX) {
        if (data[((y * w) + x) * 4 + 3] < 255) return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Compress an image before upload. Returns a Blob (JPEG/WebP/PNG) or null on failure.
 * Keeps visual quality while cutting file size for storage.
 * Never converts transparent PNG/WebP to JPEG (avoids black backgrounds).
 */
async function compressImageFileForUpload(file, {
  maxEdge = 512,
  quality = 0.82,
  preferJpeg = true,
  preserveFormat = false
} = {}){
  if (!file || !String(file.type || "").startsWith("image/")) return null;
  try {
    let bitmap = null;
    if (typeof createImageBitmap === "function") {
      bitmap = await createImageBitmap(file);
    } else {
      const dataUrl = await readFileAsDataUrl(file);
      bitmap = await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error("Could not decode image."));
        img.src = dataUrl;
      });
    }
    const srcW = bitmap.width || bitmap.naturalWidth || 1;
    const srcH = bitmap.height || bitmap.naturalHeight || 1;
    const scale = Math.min(1, maxEdge / Math.max(srcW, srcH, 1));
    const width = Math.max(1, Math.round(srcW * scale));
    const height = Math.max(1, Math.round(srcH * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return null;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close?.();

    const srcType = String(file.type || "").toLowerCase();
    const isPng = srcType === "image/png";
    const isWebp = srcType === "image/webp";
    const isGif = srcType === "image/gif";
    const hasAlpha = (isPng || isWebp || isGif) && canvasHasTransparentPixels(ctx, width, height);

    let mime;
    if (preserveFormat) {
      if (isPng || hasAlpha) mime = "image/png";
      else if (isWebp) mime = "image/webp";
      else if (srcType === "image/jpeg" || srcType === "image/jpg") mime = "image/jpeg";
      else mime = hasAlpha ? "image/png" : "image/jpeg";
    } else if (hasAlpha || (isPng && !preferJpeg)) {
      // Keep alpha formats — JPEG would fill transparency with black.
      mime = isWebp && hasAlpha ? "image/webp" : "image/png";
    } else if (isPng && file.size <= 120 * 1024 && !preferJpeg) {
      mime = "image/png";
    } else if (isWebp && !preferJpeg) {
      mime = "image/webp";
    } else {
      mime = "image/jpeg";
    }

    const blobQuality = (mime === "image/jpeg" || mime === "image/webp") ? quality : undefined;
    const blob = await new Promise(resolve => {
      if (canvas.toBlob) {
        canvas.toBlob(b => resolve(b), mime, blobQuality);
      } else {
        resolve(null);
      }
    });
    if (blob && blob.size > 0 && blob.size < file.size) return blob;
    // If compression didn't shrink, still return resized blob when dimensions shrank.
    if (blob && blob.size > 0 && scale < 1) return blob;
    return blob || null;
  } catch {
    return null;
  }
}

async function fileOrCompressedForUpload(file, options = {}){
  const compressed = await compressImageFileForUpload(file, options);
  if (!compressed) return file;
  const base = String(file.name || "logo").replace(/\.[^.]+$/, "");
  const ext = compressed.type === "image/jpeg" ? "jpg"
    : compressed.type === "image/webp" ? "webp"
    : "png";
  try {
    return new File([compressed], `${base}.${ext}`, { type: compressed.type, lastModified: Date.now() });
  } catch {
    return compressed;
  }
}

async function resolveWalletCustomLogoFromForm(form, groupId){
  form._walletLogoPending = null;
  const choice = form._walletLogoChoice || null;
  if (choice?.kind === "builtin" && choice.path) return choice.path;
  let file = choice?.kind === "upload" ? choice.file : null;
  if (!file) {
    const useCustom = !!form.querySelector('[name="use_custom_logo"]')?.checked;
    if (!useCustom) return "";
    file = form.querySelector('[name="custom_logo_file"]')?.files?.[0];
    if (!file) throw new Error("Choose a logo image, or uncheck Use custom logo.");
  }
  // Saved with the wallet as a compact image first; moved to the Cloudflare file storage
  // in the background once the wallet is saved (see TriplemWalletLogos.promote).
  const dataUrl = await compressWalletLogoDataUrl(file);
  form._walletLogoPending = { groupId, dataUrl };
  return dataUrl;
}

function syncExpenseAccountCustomLogoFields(form = els.expenseAccountForm){
  if (!form) return;
  const checkbox = form.querySelector('[name="use_custom_logo"]');
  const field = form.querySelector("#expenseCustomLogoField");
  const preview = form.querySelector("#expenseCustomLogoPreview");
  const fileInput = form.querySelector('[name="custom_logo_file"]');
  const enabled = !!checkbox?.checked;
  if (field) field.classList.toggle("hide", !enabled);
  if (!enabled) {
    if (fileInput) fileInput.value = "";
    if (preview) {
      preview.src = "";
      preview.classList.add("hide");
    }
  }
}

function bindExpenseAccountCustomLogoUi(form = els.expenseAccountForm){
  if (!form || form.dataset.customLogoBound === "1") return;
  form.dataset.customLogoBound = "1";
  const checkbox = form.querySelector('[name="use_custom_logo"]');
  const fileInput = form.querySelector('[name="custom_logo_file"]');
  const preview = form.querySelector("#expenseCustomLogoPreview");
  checkbox?.addEventListener("change", () => syncExpenseAccountCustomLogoFields(form));
  fileInput?.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    if (!file || !preview) return;
    try {
      preview.src = await compressWalletLogoDataUrl(file);
      preview.classList.remove("hide");
    } catch {
      preview.src = "";
      preview.classList.add("hide");
    }
  });
}

async function saveExpenseAccount(form){
  const fd = new FormData(form);
  const currency = String(fd.get("currency") || "AED").trim();
  const accountType = String(fd.get("account_type") || "").trim();
  const accountDetails = expenseAccountDetailsFromForm(form, accountType);
  let openingBalance = Number(fd.get("opening_balance") || 0);
  let btcAddress = "";
  let btcNetwork = "";
  const groupId = crypto.randomUUID();

  if (currency === "BTC") {
    btcAddress = String(fd.get("btc_address") || "").trim();
    if (!btcAddress) throw new Error("Bitcoin wallet address is required.");
    const btcData = await fetchExpenseBtcWalletData(btcAddress);
    btcAddress = btcData.address;
    btcNetwork = btcData.networkKey;
    openingBalance = btcSatToBtc(btcData.balanceSat);
    expenseBtcSetCache(btcAddress, btcNetwork, btcData);
  }

  const customLogoUrl = await resolveWalletCustomLogoFromForm(form, groupId);

  const existingAccounts = getExpenseAccounts({ applyUiFilters: false });
  const maxSort = existingAccounts.reduce((max, a) => {
    const n = Number(a.walletSortOrder);
    return Number.isFinite(n) ? Math.max(max, n) : max;
  }, -1);
  const nextSortOrder = maxSort + 1;

  const payload = {
    group_id: groupId,
    direction: "taken",
    entry_kind: "principal",
    person_name: String(fd.get("account_name") || "").trim(),
    currency,
    principal_amount: openingBalance,
    action_amount: null,
    loan_date: String(fd.get("account_date") || ""),
    action_date: null,
    notes: upsertExpenseMetaInNote(String(fd.get("notes") || "").trim() || null, {
      accountType,
      rowType: "ACCOUNT",
      btcAddress,
      btcNetwork,
      customLogoUrl,
      accountDetails,
      walletSortOrder: nextSortOrder
    }),
    meta: { etype: "ACCOUNT", sort_order: nextSortOrder }
  };
  if (!payload.person_name || !accountType || !payload.currency || payload.principal_amount === "" || payload.principal_amount === null || payload.principal_amount === undefined || !payload.loan_date){
    throw new Error("Complete all required fields.");
  }
  validateCurrencyForForm(fd);
  if (currency === "BTC") state.expenseWalletFilter = payload.group_id;
  saveEntriesImmediately(payload, { label: "Expense account" });
  const pendingLogo = form._walletLogoPending;
  form._walletLogoPending = null;
  form._walletLogoChoice = null;
  if (pendingLogo?.dataUrl && window.TriplemWalletLogos?.promote) window.TriplemWalletLogos.promote(groupId, pendingLogo.dataUrl);
  closeModal("expenseModal");
}

async function saveExpenseTopup(form){
  const fd = new FormData(form);
  const editEntryId = String(form?.dataset?.editEntryId || "").trim();
  const currentEntry = editEntryId ? state.entries.find(row => String(row.id) === editEntryId) : null;
  const groupId = String(currentEntry?.group_id || fd.get("group_id") || "");
  const amount = finiteMoney(fd.get("amount"));
  const date = String(fd.get("date") || "");
  const notes = String(fd.get("notes") || "").trim() || null;
  const details = expenseDetailsFromFormData(fd, "topup");
  if (!groupId || !(amount > 0) || !date) throw new Error("Complete all required fields.");
  const principal = state.entries.find(e => e.group_id === groupId && e.direction === "taken" && e.entry_kind === "principal" && hasExpenseAccountTag(e.notes));
  if (!principal) throw new Error("Account not found.");
  if (principal.currency === "BTC") throw new Error("BTC wallet balances and transactions are loaded directly from the blockchain.");

  if (currentEntry) {
    const currentMeta = expenseMetaFromNotes(currentEntry.notes || "");
    if (String(currentMeta.rowType || "").toUpperCase() !== "TOPUP") throw new Error("This transaction can no longer be edited here.");
    const editedNotes = upsertExpenseMetaInNote(notes, {
      ...currentMeta,
      accountType: expenseMetaFromNotes(principal.notes).accountType || currentMeta.accountType || "Bank Account",
      rowType: "TOPUP",
      details
    });
    const updatedEntry = {
      ...currentEntry,
      action_amount: amount,
      action_date: date,
      notes: editedNotes
    };
    finishExpenseTransactionEdit(currentEntry, updatedEntry, {
      action_amount: amount,
      action_date: date,
      notes: editedNotes
    });
    return;
  }

  const payload = {
    group_id: groupId,
    direction: "taken",
    entry_kind: "partial",
    person_name: principal.person_name,
    currency: principal.currency,
    principal_amount: null,
    action_amount: amount,
    loan_date: principal.loan_date,
    action_date: date,
    notes: upsertExpenseMetaInNote(notes, {
      accountType: expenseMetaFromNotes(principal.notes).accountType || "Bank Account",
      rowType: "TOPUP",
      details
    })
  };
  saveEntriesImmediately(payload, { label: "Top-up" });
  showMoneyAddedSuccessOverlay(principal.person_name, amount, principal.currency);
  closeModal("expenseModal");
}

async function saveExpenseEntry(form){
  const fd = new FormData(form);
  const editEntryId = String(form?.dataset?.editEntryId || "").trim();
  const currentEntry = editEntryId ? state.entries.find(row => String(row.id) === editEntryId) : null;
  const groupId = String(currentEntry?.group_id || fd.get("group_id") || "");
  const selectedCurrency = String(currentEntry?.currency || fd.get("currency") || "").trim();
  const enteredAmount = finiteMoney(fd.get("amount"));
  const taxBreakdown = getExpenseTaxBreakdown();
  const amount = taxBreakdown.total;
  const date = String(fd.get("date") || "");
  let itemName = normalizeExpenseItemName(fd.get("item_name"));
  const expenseType = String(fd.get("custom_expense_type") || "").trim() || String(fd.get("expense_type") || "").trim() || "Other";
  const notes = String(fd.get("notes") || "").trim() || null;
  const details = expenseDetailsFromFormData(fd, "expense");
  const itemIntent = String(fd.get("expense_item_intent") || "additional");
  if (!groupId || !(enteredAmount > 0) || !date || !itemName) throw new Error("Complete all required fields.");
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Enter a valid expense amount.");
  const account = getExpenseAccounts({ applyUiFilters: false }).find(a => a.group_id === groupId);
  if (!account) throw new Error("Account not found.");
  if (account.currency === "BTC") throw new Error("BTC wallet transactions are loaded directly from the blockchain.");
  if (selectedCurrency && account.currency !== selectedCurrency){
    throw new Error("Selected currency does not match the account currency.");
  }
  const nameLower = normalizeExpenseItemName(itemName).toLowerCase();
  const existingNames = getExistingItemNamesLowerForCurrency(account.currency);
  const currentItemName = currentEntry ? normalizeExpenseItemName(expenseMetaFromNotes(currentEntry.notes || "").itemName).toLowerCase() : "";
  const knownItem = expenseItemIntentInfoFor(account.currency, itemName) || localExpenseItemInfo(account.currency, nameLower);
  const itemExists = existingNames.has(nameLower) || !!knownItem?.exists;
  if (itemExists && itemIntent === "new_distinct" && nameLower !== currentItemName){
    throw new Error("This item name already exists. Choose \"Add to the same list\", or enter a different item name.");
  }
  // Same item: use its existing spelling so all its spends stay together.
  if (itemExists && itemIntent !== "new_distinct" && knownItem?.name && nameLower !== currentItemName) itemName = knownItem.name;
  forgetExpenseItemLookups();
  const availableForEdit = account.balance + Number(currentEntry?.action_amount || 0);
  if (exceedsMoney(amount, currentEntry ? availableForEdit : account.balance)) {
    const available = currentEntry ? availableForEdit : account.balance;
    throw new Error(`Insufficient balance. Available: ${formatReportAmount(available, account.currency)}.`);
  }

  if (currentEntry) {
    const currentMeta = expenseMetaFromNotes(currentEntry.notes || "");
    if (String(currentMeta.rowType || "").toUpperCase() !== "EXPENSE" || String(currentMeta.expenseType || "").toLowerCase() === "transfer") {
      throw new Error("This transaction can no longer be edited here.");
    }
    const editedNotes = upsertExpenseMetaInNote(notes, {
      ...currentMeta,
      accountType: account.accountType,
      rowType: "EXPENSE",
      itemName,
      expenseType,
      details,
      ...taxMetaFromBreakdown(taxBreakdown)
    });
    const updatedEntry = {
      ...currentEntry,
      action_amount: amount,
      action_date: date,
      notes: editedNotes
    };
    finishExpenseTransactionEdit(currentEntry, updatedEntry, {
      action_amount: amount,
      action_date: date,
      notes: editedNotes
    });
    return;
  }

  const payload = {
    group_id: groupId,
    direction: "taken",
    entry_kind: "partial",
    person_name: account.person_name,
    currency: account.currency,
    principal_amount: null,
    action_amount: amount,
    loan_date: account.principal?.loan_date || todayISO(),
    action_date: date,
    notes: upsertExpenseMetaInNote(notes, {
      accountType: account.accountType,
      rowType: "EXPENSE",
      itemName,
      expenseType,
      details,
      ...taxMetaFromBreakdown(taxBreakdown)
    })
  };
  saveEntriesImmediately(payload, { label: "Expense" });
  closeModal("expenseModal");
}

async function downloadExpenseAccountPDF(groupId){
  if (isGuestMode()){
    showGuestRestrictionOverlay("download");
    return;
  }
  if (isExpenseLazyMode()) {
    try {
      await ensureExpenseWalletDetailLoaded(groupId, { force: true });
      invalidateExpenseAccountsSyncCache();
    } catch (err) {
      console.warn("Wallet PDF detail load failed:", err);
    }
  }
  const account = getExpenseAccounts({ applyUiFilters: false }).find(a => a.group_id === groupId);
  if (!account){
    alert("Account not found.");
    return;
  }
  if (account.isBtcLive) {
    await downloadExpenseBtcAccountPDF(account);
    return;
  }
  if (!window.jspdf){
    alert("PDF library loading. Please try again.");
    return;
  }
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();

  // Load custom fonts for currency symbols
  await loadCustomFontsForPdf(doc);

  const logoData = await getPdfLogo();
  const walletPdfLogo = typeof expensePdfWalletLogoForAccount === "function"
    ? await expensePdfWalletLogoForAccount(account)
    : (typeof expensePdfWalletLogo === "function" ? await expensePdfWalletLogo(account.person_name || "Wallet") : null);
  const title = "Expense Account Report";
  const subtitle = `Account: ${account.person_name}`;
  drawPdfHeader(doc, logoData, title, subtitle);
  const expenseMeta = [
    { label: "Type", value: account.accountType || "—" },
    { label: "Currency", value: pdfCurrencyLabel(account.currency) },
    { label: "Balance", value: formatPdfAmount(account.balance, account.currency) }
  ];
  const accountVerificationFields = typeof expenseAccountPdfMinimalFields === "function"
    ? expenseAccountPdfMinimalFields(account)
    : [];
  if (account.currency === "BTC" && account.balance > 0 && state.bitcoin.btcPrice) {
    const usdValue = (account.balance * state.bitcoin.btcPrice).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    expenseMeta.push({ label: "Approx USD", value: usdValue });
  }
  const expensePartiesBottom = drawCompactPdfPartiesAndMeta(doc, {
    rightLabel: "ACCOUNT",
    partyName: account.person_name,
    meta: expenseMeta
  });
  const statementIdentityBottom = typeof expensePdfDrawWalletStatementHeader === "function"
    ? expensePdfDrawWalletStatementHeader(doc, {
        logoData: walletPdfLogo,
        wallet: account.person_name || "Wallet",
        accountType: account.accountType || "Account",
        currency: account.currency,
        balance: account.balance,
        y: expensePartiesBottom + 5
      })
    : expensePartiesBottom;
  const statementAccountDetailsBottom = accountVerificationFields.length && typeof expensePdfDrawWalletAccountVerification === "function"
    ? expensePdfDrawWalletAccountVerification(doc, accountVerificationFields, statementIdentityBottom + 4)
    : statementIdentityBottom;

  let runningBalance = Number(account.openingBalance || 0);
  const rows = [
    ["Opening", displayDate(account.principal?.loan_date || "—"), "—", expensePdfFlowText(account.openingBalance, account.currency, "in"), formatPdfAmount(runningBalance, account.currency), cleanExpenseNote(account.principal?.notes)]
  ];
  const timeline = account.actions.slice().sort((a, b) => dateStamp(a.action_date) - dateStamp(b.action_date));
  timeline.forEach(row => {
    const meta = expenseMetaFromNotes(row.notes);
    const isExpense = meta.rowType === "EXPENSE";
    const amt = Number(row.action_amount || 0);
    const tax = taxBreakdownFromMeta(meta, amt);
    runningBalance = isExpense ? runningBalance - amt : runningBalance + amt;
    rows.push([
      isExpense ? `Expense (${meta.expenseType || "Other"})` : "Topup",
      displayDate(row.action_date || "—"),
      isExpense ? (meta.itemName || "—") : "—",
      expensePdfFlowText(amt, account.currency, isExpense ? "out" : "in"),
      isExpense && tax.tax ? expensePdfFlowText(tax.tax, account.currency, "out") : "-",
      formatPdfAmount(runningBalance, account.currency),
      typeof expensePdfDetailsText === "function"
        ? expensePdfDetailsText(meta.details || {}, isExpense ? "expense" : "topup", cleanExpenseNote(row.notes))
        : cleanExpenseNote(row.notes)
    ]);
  });

  doc.autoTable({
    startY: statementAccountDetailsBottom + 6,
    head: [["Type", "Date", "Item", "Notes", "VAT", "Amount", "Balance"]],
    body: rows.map(row => row.length === 6
      ? [row[0], row[1], row[2], row[5], "-", row[3], row[4]]
      : [row[0], row[1], row[2], row[6], row[4], row[3], row[5]]
    ),
    theme: "grid",
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontStyle: "bold", fontSize: 7.4 },
    styles: { font: "helvetica", fontSize: 7.4, cellPadding: 1.6, overflow: "linebreak" },
    tableWidth: 182,
    columnStyles: {
      0: { cellWidth: 24 },
      1: { cellWidth: 22 },
      2: { cellWidth: 24 },
      3: { cellWidth: 45 },
      4: { cellWidth: 15, halign: "right" },
      5: { cellWidth: 26, halign: "right" },
      6: { cellWidth: 26, halign: "right" }
    },
    margin: { top: 50, bottom: 40 },
    didDrawPage: () => drawPdfHeaderAndFooter(doc, logoData, title, subtitle, false)
  });
  doc.save(`Expense_Account_${String(account.person_name || "account").replace(/\s+/g, "_")}.pdf`);
}

function expenseBtcWalletPdfContext(account){
  const networkKey = account.btcNetwork || "mainnet";
  const networkInfo = btcGetNetworkInfo(networkKey);
  return {
    key: networkKey,
    label: networkInfo.label,
    address: account.btcAddress,
    isWatchOnly: true
  };
}

async function getExpenseBtcAccountForPdf(groupIdOrAccount, options = {}){
  const groupId = typeof groupIdOrAccount === "string" ? groupIdOrAccount : groupIdOrAccount?.group_id;
  let account = typeof groupIdOrAccount === "object" && groupIdOrAccount
    ? groupIdOrAccount
    : getExpenseAccounts({ applyUiFilters: false }).find(a => a.group_id === groupId);
  if (!account?.isBtcLive || !account.btcAddress) throw new Error("BTC wallet not found.");

  const needAll = options.fetchAll === true;
  const loadedCount = Number(account.chainTransactions?.length || 0);
  const maxNeeded = Math.min(Number(account.btcCache?.txCount || 0), MAX_BTC_HISTORY);
  const hasNeededTransactions = !needAll || loadedCount >= maxNeeded;
  const needsRefresh = !account.btcCache || account.btcCache.error || account.btcCache.loading || !hasNeededTransactions;

  if (needsRefresh) {
    const data = needAll
      ? await fetchExpenseBtcAllWalletData(account.btcAddress, account.btcNetwork || "mainnet")
      : await fetchExpenseBtcWalletData(account.btcAddress, account.btcNetwork || "mainnet");
    expenseBtcSetCache(data.address, data.networkKey, data);
    account = getExpenseAccounts({ applyUiFilters: false }).find(a => a.group_id === account.group_id) || account;
  }

  return account;
}

async function downloadExpenseBtcStatementPDF(groupIdOrAccount){
  try {
    const account = await getExpenseBtcAccountForPdf(groupIdOrAccount, { fetchAll: true });
    await btcDownloadPDF({
      wallet: expenseBtcWalletPdfContext(account),
      transactions: account.chainTransactions || [],
      balanceSat: account.btcCache?.balanceSat ?? Math.round(Number(account.balance || 0) * 1e8)
    });
  } catch (err) {
    alert(`Could not download BTC statement: ${err.message || err}`);
  }
}

async function downloadExpenseBtcTransactionReceiptPDF(groupId, txid){
  try {
    let account = await getExpenseBtcAccountForPdf(groupId, { fetchAll: false });
    let tx = (account.chainTransactions || []).find(row => row.txid === txid);
    if (!tx) {
      account = await getExpenseBtcAccountForPdf(account, { fetchAll: true });
      tx = (account.chainTransactions || []).find(row => row.txid === txid);
    }
    if (!tx) throw new Error("Transaction not found.");
    await btcDownloadTransactionPDF(tx, expenseBtcWalletPdfContext(account));
  } catch (err) {
    alert(`Could not download BTC transaction receipt: ${err.message || err}`);
  }
}

async function downloadExpenseBtcAccountPDF(account){
  await downloadExpenseBtcStatementPDF(account);
}

function expenseSearchBlob(...parts){
  return parts
    .flatMap(part => Array.isArray(part) ? part : [part])
    .map(part => {
      if (part == null) return "";
      if (typeof part === "number" && Number.isFinite(part)) return String(part);
      return String(part);
    })
    .join(" ")
    .toLowerCase();
}

function expenseSearchBlobMatches(blob, searchTerm){
  const terms = String(searchTerm || "")
    .toLowerCase()
    .replace(/,/g, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!terms.length) return true;
  const normalizedBlob = String(blob || "").toLowerCase().replace(/,/g, "");
  return terms.every(term => normalizedBlob.includes(term));
}

function filterExpensesBySearch(expenses, searchTerm){
  if (!searchTerm || searchTerm.trim() === "") return expenses;

  return expenses.filter(expense => {
    if (expense.searchBlob) return expenseSearchBlobMatches(expense.searchBlob, searchTerm);

    // For expense items (from groupExpenseItems)
    if (expense.displayName !== undefined) {
      const itemBlob = expenseSearchBlob(
        expense.displayName,
        expense.expenseType,
        expense.currency,
        expense.total
      );
      if (expenseSearchBlobMatches(itemBlob, searchTerm)) return true;
      return !!(expense.txs && expense.txs.some(tx => expenseSearchBlobMatches(expenseSearchBlob(
        tx.wallet,
        tx.notes,
        tx.expenseType,
        tx.amount,
        tx.taxAmount,
        tx.date,
        expensePublicTransactionReference(tx.id),
        Object.values(tx.details || {})
      ), searchTerm)));
    }

    // For transfer events (from buildTransferEvents)
    if (expense.fromWallet !== undefined) {
      return expenseSearchBlobMatches(expenseSearchBlob(
        expense.fromWallet,
        expense.toWallet,
        expense.fromAccountType,
        expense.toAccountType,
        cleanExpenseNote(expense.notesExpense),
        cleanExpenseNote(expense.notesTopup),
        expense.amtOut,
        expense.amtIn,
        expense.curOut,
        expense.curIn,
        expense.rate,
        expense.date,
        expensePublicTransactionReference(expense.expenseId || expense.id || ""),
        expensePublicTransactionReference(expense.topupId || ""),
        expense.auditStatus || ""
      ), searchTerm);
    }

    // For topup transactions (from collectTopupTransactionsFlat)
    if (expense.person_name !== undefined) {
      return expenseSearchBlobMatches(expenseSearchBlob(
        expense.person_name,
        cleanExpenseNote(expense.notes),
        expense.accountType,
        expense.action_amount,
        expense.principal_amount,
        expense.currency,
        expense.isOpeningBalance ? "opening balance" : "top-up",
        expense.action_date,
        expense.loan_date,
        expensePublicTransactionReference(expense.id),
        expense.auditStatus || ""
      ), searchTerm);
    }

    return expenseSearchBlobMatches(expenseSearchBlob(
      expense.displayName,
      expense.wallet,
      cleanExpenseNote(expense.notes),
      expense.expenseType,
      expense.person_name,
      expense.accountType,
      expense.amount,
      expense.action_amount,
      expense.currency,
      expensePublicTransactionReference(expense.id),
      Object.values(normalizeExpenseDetails(expense.details || expense._expenseMeta?.details || {}))
    ), searchTerm);
  });
}

function renderExpenseHistoryRangeControls(){
  return `<span class="expense-history-controls">
    <span class="expense-history-download-wrap">
      <button type="button" class="icon-btn ghost expenseActionBtn expense-history-download" data-action="pdf-menu" data-type="transactions-history" title="Download Expenses PDF" aria-haspopup="true" aria-expanded="false"><i class="fa-solid fa-file-pdf"></i></button>
      <div class="expense-history-pdf-menu hide" role="menu" aria-label="PDF download options">
        <button type="button" class="expense-history-pdf-option" role="menuitem" data-action="pdf" data-type="transactions-history" data-mode="detailed">
          <strong>Detailed PDF</strong>
          <span>Each item with full transaction list</span>
        </button>
        <button type="button" class="expense-history-pdf-option" role="menuitem" data-action="pdf" data-type="transactions-history" data-mode="summary">
          <strong>Summarize PDF</strong>
          <span>Totals per item for the selected dates</span>
        </button>
      </div>
    </span>
  </span>`;
}

function renderExpenseHistoryToolbar(){
  return "";
}

function getExpenseDetailsOpenState(){
  if (!els.expensesList) return new Set();
  const openDetails = new Set();
  els.expensesList.querySelectorAll("details").forEach(detail => {
    if (!detail.open) return;
    const key = detail.dataset.expenseDetailsId || detail.id;
    if (key) openDetails.add(key);
  });
  return openDetails;
}

function restoreExpenseDetailsOpenState(openDetails){
  if (!els.expensesList || !openDetails?.size) return;
  els.expensesList.querySelectorAll("details").forEach(detail => {
    const key = detail.dataset.expenseDetailsId || detail.id;
    if (key && openDetails.has(key)) detail.open = true;
  });
}

function renderExpensesList(){
  // Expenses v2: the list is built only while Expenses History is on screen; otherwise it is
  // marked to be built when the history opens (saves work on every save and screen change).
  if (window.TriplemExpensesV2 && (!expenseHistoryIsOpen() || (typeof getActiveTabKey === "function" && getActiveTabKey() !== "expenses"))) {
    state.expenseLazy.listDirty = true;
    return;
  }
  state.expenseLazy.listDirty = false;
  if (window.ExpensePagination) ExpensePagination.prepare();
  // Currency is no longer a visible Expenses filter. Clear any value persisted by older builds
  // so users cannot inherit a hidden currency scope after upgrading.
  if (state.currencyFilter?.expenses && state.currencyFilter.expenses !== "All") state.currencyFilter.expenses = "All";
  const openExpenseDetails = getExpenseDetailsOpenState();
  if (state.expenseLazy.historyPreferOpen) openExpenseDetails.add("transactionsHistorySection");
  let accountsForSections = getExpenseAccounts({ applyUiFilters: false });
  if (refreshExpenseBtcWallets(accountsForSections)) {
    // BTC refresh may flip loading flags synchronously — rebuild once for this turn.
    invalidateExpenseAccountsSyncCache();
    accountsForSections = getExpenseAccounts({ applyUiFilters: false });
  }
  const accounts = getExpenseAccounts();
  const logoByName = getWalletCustomLogoMap();
  const walletLogo = name => logoByName.get(String(name || "").trim().toLowerCase()) || "";
  const validIds = new Set(accountsForSections.map(a => a.group_id));
  if (state.expenseWalletFilter !== "all" && !validIds.has(state.expenseWalletFilter)){
    state.expenseWalletFilter = "all";
  }
  syncExpenseWalletSelectFilter(accountsForSections);
  renderExpenseWalletBar(accounts);

  if (!accounts.length){
    const loadingHint = state.expenseLazy.loadingSummaries
      ? (window.TriplemSkeleton ? window.TriplemSkeleton.html("wallets", 4, "Loading wallets") : `<div class="empty">Loading wallets…</div>`)
      : `<div class="empty">No expense accounts found.</div>`;
    els.expensesList.innerHTML = loadingHint;
    ensureExpensesListDelegation();
    return;
  }

  let html = "";
  const expenseRecordView = ["history", "topups", "transfers"].includes(state.expenseRecordView)
    ? state.expenseRecordView
    : "history";
  if (state.expenseRecordView !== expenseRecordView) state.expenseRecordView = expenseRecordView;
  if (els.expenseRecordsViewFilter && els.expenseRecordsViewFilter.value !== expenseRecordView) {
    els.expenseRecordsViewFilter.value = expenseRecordView;
  }
  syncExpenseDateFilterControls();
  if (state.expenseLazy.loadingActivity && isExpenseLazyMode() && !(expenseRecordView === "history" && window.TriplemExpenseHistory)) {
    html += `<div class="expense-toolbar-hint" style="margin:0.35rem 0 0.75rem;">Loading ${escapeHtml(expenseHistoryRangeText())}…</div>`;
  }

  if (expenseRecordView === "btc") {
    html += renderExpenseBtcTransactionsSection(accountsForSections, true)
      || `<details class="expense-collapsible-section" id="btcBlockchainRecordsSection" data-expense-details-id="btcBlockchainRecordsSection" open>
        <summary class="expense-collapsible-header">
          <h4 class="expense-section-title"><i class="fa-brands fa-bitcoin"></i> BTC Blockchain Transactions</h4>
          <span class="expand-icon">▶</span>
        </summary>
        <div class="expense-collapsible-content"><div class="empty">No BTC blockchain transaction records found for the current filters.</div></div>
      </details>`;
  }

  if (expenseRecordView === "topups") {
  let topupTransactions = collectTopupTransactionsFlat(accountsForSections)
    .filter(tx => !tx.isOpeningBalance && isExpenseReceivingTopupRow(tx));
  
  // Receiving is intentionally limited to Add Money and the incoming leg of an internal transfer.
  // Other money-in events (loan repayments, inventory sales/settlements, etc.) stay in their native modules.
  // Search is global; apply the local blob too so loaded legacy rows obey it.
  if (state.search.expenses && state.search.expenses.trim() !== "") {
    topupTransactions = filterExpensesBySearch(topupTransactions, state.search.expenses);
  }
  
  const topupByCurrency = new Map();
  for (const tx of topupTransactions){
    const c = tx.currency || "AED";
    if (!topupByCurrency.has(c)) topupByCurrency.set(c, []);
    topupByCurrency.get(c).push(tx);
  }
  const topupCurrencies = sortCurrenciesList([...topupByCurrency.keys()]);
  const receivingTransferByTopupId = new Map(
    buildTransferEvents(accountsForSections).filter(ev => ev.topupId).map(ev => [String(ev.topupId), ev])
  );

  if (window.TriplemExpenseHistory?.renderRecords) {
    // Same look as Expenses history (2026-11-18): day groups, rows, ⋮ menu, 50 per "Load more".
    const records = topupTransactions.map(tx => {
      const receivingKind = receivingKindForTopupRow(tx);
      const transferEvent = receivingKind === "internal-transfer" ? receivingTransferByTopupId.get(String(tx.id)) : null;
      const recordType = transferEvent ? "transfer" : "topup";
      const recordId = transferEvent?.expenseId || tx.id;
      return {
        id: recordId, type: recordType, date: tx.action_date || tx.loan_date, createdAt: tx.created_at || "",
        currency: tx.currency || "AED", amount: Number(tx.action_amount || 0),
        wallet: tx.person_name || "Wallet", walletLabel: tx.person_name || "Wallet",
        counterparty: transferEvent ? transferEvent.fromWallet : "",
        label: receivingKind === "internal-transfer" ? "Internal Transfer" : "Add Money",
        notes: cleanExpenseNote(tx.notes), auditStatus: tx.auditStatus || "",
        sync: !tx.auditStatus && typeof offlineSyncButtonHtml === "function" ? offlineSyncButtonHtml(tx.id) : "",
        menu: expenseRecordMenuHtml(recordType, recordId, { allowEdit: true, allowDelete: true, status: tx.auditStatus || "" })
      };
    });
    html += `<details class="expense-collapsible-section" id="topupRecordsSection" data-expense-details-id="topupRecordsSection" open>
      <summary class="expense-collapsible-header expense-history-header">
        <h4 class="expense-section-title"><i class="fa-solid fa-arrow-down"></i> Receiving</h4>
        <span class="expand-icon">▶</span>
      </summary>
      <div class="expense-collapsible-content">${window.TriplemExpenseHistory.renderRecords({
        kind: "receiving", records,
        hasMore: isExpenseLazyMode() && state.expenseLazy.activityHasMore === true,
        loadingMore: isExpenseLazyMode() && state.expenseLazy.loadingActivity && state.expenseLazy.loadingAppend === true,
        loading: isExpenseLazyMode() && state.expenseLazy.loadingActivity && !state.expenseLazy.loadingAppend,
        rangeText: expenseHistoryRangeText(), pdfType: records.length ? "all-topups" : "",
        hint: "Add Money and the received side of internal transfers."
      })}</div>
    </details>`;
  } else if (topupTransactions.length > 0){
    html += `<details class="expense-collapsible-section" id="topupRecordsSection" data-expense-details-id="topupRecordsSection" open>
      <summary class="expense-collapsible-header">
        <h4 class="expense-section-title"><i class="fa-solid fa-money-bill-wave"></i> Receiving</h4>
        <span class="expand-icon">▶</span>
      </summary>
      <div class="expense-collapsible-content">
        <div class="expense-section-toolbar"><span class="expense-toolbar-hint">PDF per currency row below. Combined report covers Add Money and internal-transfer receipts only.</span>
          <button type="button" class="icon-btn ghost expenseActionBtn" data-action="pdf" data-type="all-topups" title="Download PDF (all currencies)"><i class="fa-solid fa-file-pdf"></i></button>
        </div>`;
    for (const cur of topupCurrencies){
      const txs = topupByCurrency.get(cur).slice().sort((a, b) => dateStamp(b.action_date || b.loan_date) - dateStamp(a.action_date || a.loan_date));
      const activeTxs = txs.filter(tx => !tx.auditStatus);
      const inactiveTxs = txs.filter(tx => !!tx.auditStatus);
      const totalCur = activeTxs.reduce((sum, tx) => sum + Number(tx.action_amount || 0), 0);
      const topupPage = window.ExpensePagination ? ExpensePagination.slice(`topup:${cur}`, txs) : { items:txs, page:1, totalPages:1, total:txs.length };
      const visibleTopups = topupPage.items;
      html += `
      <details class="loan expense-item-row expense-by-currency" data-expense-details-id="topup-${escapeHtml(cur)}">
        <summary>
          <div class="loan-top">
            <div class="lt-main">
              <div class="loan-name">Receiving — ${currencySymbolHtml(cur)}</div>
              <div class="loan-sub">
                <span class="badge green">Money In</span>
                <span>${activeTxs.length} active${inactiveTxs.length ? ` · ${inactiveTxs.length} deleted` : ""}</span>
                ${currencySymbolHtml(cur)}
              </div>
            </div>
            <div class="cell expense-item-total">
              <small>Total (${currencySymbolHtml(cur)})</small>
              <strong>${money(totalCur, cur)}</strong>
            </div>
            <div class="lt-action">
              <button type="button" class="icon-btn ghost expenseActionBtn" data-action="pdf" data-type="topups-by-currency" data-currency="${escapeHtml(cur)}" title="Download PDF (${escapeHtml(cur)})" style="font-size: 0.9rem;"><i class="fa-solid fa-file-pdf"></i></button>
            </div>
          </div>
        </summary>
        <div class="detail">
          <div class="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>Wallet</th><th>Type</th><th>Amount</th><th>Notes</th><th>Action</th></tr></thead>
              <tbody>
                ${visibleTopups.map(tx => {
                  const receivingKind = receivingKindForTopupRow(tx);
                  const transferEvent = receivingKind === "internal-transfer" ? receivingTransferByTopupId.get(String(tx.id)) : null;
                  const recordType = transferEvent ? "transfer" : "topup";
                  const recordId = transferEvent?.expenseId || tx.id;
                  return `
                  <tr class="expense-record-row ${tx.auditStatus ? `expense-record-disabled ${tx.auditStatus === "archived" ? "is-archived" : "is-deleted"}` : ""}" data-expense-record-type="${recordType}" data-expense-record-id="${escapeHtml(recordId)}" tabindex="0" role="button" aria-label="Open ${receivingKind === "internal-transfer" ? "internal transfer" : "Add Money"} details">
                    <td>${escapeHtml(displayDate(tx.action_date || tx.loan_date || "—"))}</td>
                    <td>${getWalletIconHtml(tx.person_name || "Wallet", 16, walletLogo(tx.person_name))} ${escapeHtml(tx.person_name || "—")} (${escapeHtml(tx.accountType || "")})</td>
                    <td><span class="badge green">${receivingKind === "internal-transfer" ? "Internal Transfer" : "Add Money"}</span>${window.ExpenseAudit && tx.auditStatus ? ExpenseAudit.badgeHtml(tx.auditStatus) : ""}</td>
                    <td style="color: var(--success);">${money(tx.action_amount, cur)}</td>
                    <td class="expense-item-detail-note">${escapeHtml(cleanExpenseNote(tx.notes))}</td>
                    <td>
                      <div class="expense-record-action-cell">
                        ${!tx.auditStatus && typeof offlineSyncButtonHtml === "function" ? offlineSyncButtonHtml(tx.id) : ""}
                        ${expenseRecordMenuHtml(recordType, recordId, { allowEdit: true, allowDelete: true, status: tx.auditStatus || "" })}
                      </div>
                    </td>
                  </tr>`;
                }).join("")}
              </tbody>
            </table>
          </div>
          ${window.ExpensePagination ? ExpensePagination.html(`topup:${cur}`, topupPage) : ""}
        </div>
      </details>`;
    }
    html += `</div></details>`;
  } else {
    html += `<details class="expense-collapsible-section" id="topupRecordsSection" data-expense-details-id="topupRecordsSection" open>
      <summary class="expense-collapsible-header">
        <h4 class="expense-section-title"><i class="fa-solid fa-money-bill-wave"></i> Receiving</h4>
        <span class="expand-icon">▶</span>
      </summary>
      <div class="expense-collapsible-content"><div class="empty">No receiving records found for the current filters.</div></div>
    </details>`;
  }
  }

  if (expenseRecordView === "transfers") {
  let transferEvents = buildTransferEvents(accountsForSections);
  
  // Apply the same all-history smart search to transfer events.
  if (state.search.expenses && state.search.expenses.trim() !== "") {
    transferEvents = filterExpensesBySearch(transferEvents, state.search.expenses);
  }
  
  const transferCurrencySet = new Set();
  const selectedPageCurrencies = new Set(getSelectedPageCurrencies());
  const allPageCurrencies = isPageCurrencyAll();
  for (const ev of transferEvents){
    if (allPageCurrencies || selectedPageCurrencies.has(ev.curOut)) {
      transferCurrencySet.add(ev.curOut);
    }
  }
  const transferCurrencies = sortCurrenciesList([...transferCurrencySet]);

  if (window.TriplemExpenseHistory?.renderRecords) {
    const showOtherLeg = isPageCurrencyAll();
    const records = [];
    for (const cur of transferCurrencies) for (const r of getTransferRowsForCurrency(cur, transferEvents)) {
      const ev = transferEvents.find(x => String(x.expenseId) === String(r.eventId));
      records.push({
        id: r.eventId || r.editId, type: "transfer", date: r.date, createdAt: "",
        currency: cur, amount: Number(r.amount || 0), wallet: r.walletName || "Wallet", walletLabel: r.walletName || "Wallet",
        counterparty: r.counterparty || "", label: "Internal Transfer", notes: r.notes, auditStatus: r.auditStatus || "",
        rate: r.rateDisplay, otherLeg: ev && !ev.sameCurrency && showOtherLeg ? r.otherLegDisplay : "",
        sync: !r.auditStatus && typeof offlineSyncButtonHtml === "function" ? offlineSyncButtonHtml(r.editId) : "",
        menu: expenseRecordMenuHtml("transfer", r.eventId || r.editId, { status: r.auditStatus || "" })
      });
    }
    html += `<details class="expense-collapsible-section" id="transferRecordsSection" data-expense-details-id="transferRecordsSection" open>
      <summary class="expense-collapsible-header expense-history-header">
        <h4 class="expense-section-title"><i class="fa-solid fa-arrow-right-arrow-left"></i> Internal Transfers</h4>
        <span class="expand-icon">▶</span>
      </summary>
      <div class="expense-collapsible-content">${window.TriplemExpenseHistory.renderRecords({
        kind: "transfers", records,
        hasMore: isExpenseLazyMode() && state.expenseLazy.activityHasMore === true,
        loadingMore: isExpenseLazyMode() && state.expenseLazy.loadingActivity && state.expenseLazy.loadingAppend === true,
        loading: isExpenseLazyMode() && state.expenseLazy.loadingActivity && !state.expenseLazy.loadingAppend,
        rangeText: expenseHistoryRangeText(), pdfType: records.length ? "all-transfers" : "",
        hint: "Each transfer is shown once, from the sending wallet. The received side appears under Receiving."
      })}</div>
    </details>`;
  } else if (transferEvents.length > 0 && transferCurrencies.length > 0){
    html += `<details class="expense-collapsible-section" id="transferRecordsSection" data-expense-details-id="transferRecordsSection" open>
      <summary class="expense-collapsible-header">
        <h4 class="expense-section-title"><i class="fa-solid fa-arrow-right-arrow-left"></i> Internal Transfers</h4>
        <span class="expand-icon">▶</span>
      </summary>
      <div class="expense-collapsible-content">
        <div class="expense-section-toolbar"><span class="expense-toolbar-hint">Each internal transfer is shown once from the sending wallet. The received amount appears under Receiving.</span>
          <button type="button" class="icon-btn ghost expenseActionBtn" data-action="pdf" data-type="all-transfers" title="Download PDF (all currencies)"><i class="fa-solid fa-file-pdf"></i></button>
        </div>`;
    for (const cur of transferCurrencies){
      const rows = getTransferRowsForCurrency(cur, transferEvents);
      if (!rows.length) continue;
      const activeRows = rows.filter(row => !row.auditStatus);
      const inactiveRows = rows.filter(row => !!row.auditStatus);
      const transferPage = window.ExpensePagination ? ExpensePagination.slice(`transfer:${cur}`, rows) : { items:rows, page:1, totalPages:1, total:rows.length };
      const visibleTransferRows = transferPage.items;
      const { sent } = transferCurrencyTotals(cur, transferEvents);
      html += `
      <details class="loan expense-item-row expense-by-currency" data-expense-details-id="transfer-${escapeHtml(cur)}">
        <summary>
          <div class="loan-top">
            <div class="lt-main">
              <div class="loan-name">Internal Transfers — ${currencySymbolHtml(cur)}</div>
              <div class="loan-sub">
                <span class="badge orange">Transferred out</span>
                <span>${activeRows.length} active${inactiveRows.length ? ` · ${inactiveRows.length} deleted` : ""}</span>
                ${currencySymbolHtml(cur)}
              </div>
            </div>
            <div class="cell expense-item-total expense-transfer-totals">
              <div><small>Transferred (${currencySymbolHtml(cur)})</small><strong>${money(sent, cur)}</strong></div>
            </div>
            <div class="lt-action">
              <button type="button" class="icon-btn ghost expenseActionBtn" data-action="pdf" data-type="transfers-by-currency" data-currency="${escapeHtml(cur)}" title="Download PDF (${escapeHtml(cur)})" style="font-size: 0.9rem;"><i class="fa-solid fa-file-pdf"></i></button>
            </div>
          </div>
        </summary>
        <div class="detail">
          <div class="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>Type</th><th>Wallet</th><th>With</th><th>Amount</th><th>Rate<br/><span style="font-weight:normal">(1 From = ? To)</span></th><th>Converted leg</th><th>Notes</th><th>Action</th></tr></thead>
              <tbody>
                ${visibleTransferRows.map(r => {
                  const amountStyle = "color: var(--danger);";
                  const badgeCls = "orange";
                  return `
                    <tr class="expense-record-row ${r.auditStatus ? `expense-record-disabled ${r.auditStatus === "archived" ? "is-archived" : "is-deleted"}` : ""}" data-expense-record-type="transfer" data-expense-record-id="${escapeHtml(r.eventId || r.editId)}" tabindex="0" role="button" aria-label="Open transfer details">
                      <td>${escapeHtml(displayDate(r.date || "—"))}</td>
                      <td><span class="badge ${badgeCls}">${escapeHtml(r.kind)}</span>${window.ExpenseAudit && r.auditStatus ? ExpenseAudit.badgeHtml(r.auditStatus) : ""}</td>
                      <td>${getWalletIconHtml(r.walletName || "Wallet", 16, walletLogo(r.walletName))} ${escapeHtml(r.walletLabel)}</td>
                      <td>${escapeHtml(r.counterparty || "—")}</td>
                      <td style="${amountStyle}">${money(r.amount, cur)}</td>
                      <td>${escapeHtml(r.rateDisplay)}</td>
                      <td>${escapeHtml(r.otherLegDisplay)}</td>
                      <td class="expense-item-detail-note">${escapeHtml(r.notes)}</td>
                      <td>
                        <div class="expense-record-action-cell">
                          ${!r.auditStatus && typeof offlineSyncButtonHtml === "function" ? offlineSyncButtonHtml(r.editId) : ""}
                          ${expenseRecordMenuHtml("transfer", r.eventId || r.editId, { status:r.auditStatus || "" })}
                        </div>
                      </td>
                    </tr>`;
                }).join("")}
              </tbody>
            </table>
          </div>
          ${window.ExpensePagination ? ExpensePagination.html(`transfer:${cur}`, transferPage) : ""}
        </div>
      </details>`;
    }
    html += `</div></details>`;
  } else {
    html += `<details class="expense-collapsible-section" id="transferRecordsSection" data-expense-details-id="transferRecordsSection" open>
      <summary class="expense-collapsible-header">
        <h4 class="expense-section-title"><i class="fa-solid fa-arrow-right-arrow-left"></i> Internal Transfers</h4>
        <span class="expand-icon">▶</span>
      </summary>
      <div class="expense-collapsible-content"><div class="empty">No internal transfers found for the current filters.</div></div>
    </details>`;
  }
  }

  if (expenseRecordView === "history" && window.TriplemExpenseHistory) {
    // Expenses history v3 (2026-11-17): every transaction directly on the page.
    const searching = String(state.search.expenses || "").trim() !== "";
    const scope = state.expenseHistorySearchScope === "range" ? "range" : "all";
    const spendAttached = collectExpenseSpendRows(accounts);
    const rows = searching && scope === "all" ? spendAttached : filterExpenseHistoryRows(spendAttached);
    let items = groupExpenseItems(rows);
    if (window.ExpenseAudit) items = ExpenseAudit.mergeInactiveItems(items);
    if (searching && !isExpenseLazyMode()) items = filterExpensesBySearch(items, state.search.expenses);
    const lazy = isExpenseLazyMode();
    const bounds = expenseHistoryRangeBounds();
    html += `<details class="expense-collapsible-section" id="transactionsHistorySection" data-expense-details-id="transactionsHistorySection" open>
      <summary class="expense-collapsible-header expense-history-header">
        <h4 class="expense-section-title"><i class="fa-solid fa-list-ul"></i> Expenses</h4>
        ${renderExpenseHistoryRangeControls()}
        <span class="expand-icon">▶</span>
      </summary>
      <div class="expense-collapsible-content">
        ${window.TriplemExpenseHistory.render({
          items,
          loading: lazy && ((state.expenseLazy.loadingActivity && !state.expenseLazy.loadingAppend && !state.expenseLazy.loadingRefresh) || state.expenseLazy.activityDeferred === true),
          refreshing: lazy && state.expenseLazy.loadingActivity && state.expenseLazy.loadingRefresh === true,
          loadingMore: lazy && state.expenseLazy.loadingActivity && state.expenseLazy.loadingAppend === true,
          hasMore: lazy && state.expenseLazy.activityHasMore === true,
          rangeText: expenseHistoryRangeText(),
          rangeName: bounds.label || "Selected dates",
          searching,
          scope
        })}
      </div>
    </details>`;
  } else if (expenseRecordView === "history") {
  // Expense items (non-transfer spending), grouped by item
  const spendAttached = collectExpenseSpendRows(accounts);
  // Lazy mode already fetched the correct window from the DB.
  // When searching, filter-area dates apply (via collectExpenseSpendRows); skip history-banner filter.
  const searching = String(state.search.expenses || "").trim() !== "";
  const historySpendAttached = isExpenseLazyMode() || searching
    ? spendAttached
    : filterExpenseHistoryRows(spendAttached);
  let items = groupExpenseItems(historySpendAttached);
  items = mergeExactExpenseItemSummaries(items);
  if (window.ExpenseAudit && !(isExpenseLazyMode() && state.expenseLazy.itemServerPaging === true)) {
    items = ExpenseAudit.mergeInactiveItems(items);
  }
  
  // Apply search filtering to expense items
  if (!isExpenseLazyMode() && state.search.expenses && state.search.expenses.trim() !== "") {
    items = filterExpensesBySearch(items, state.search.expenses);
  }
  
  {
    const visibleTransactionCount = items.reduce((sum, item) => sum + Number(item.transactionCount ?? item.txs.length), 0);
    const historyOpen = state.expenseLazy.historyPreferOpen || openExpenseDetails.has("transactionsHistorySection");
    html += `<details class="expense-collapsible-section" id="transactionsHistorySection" data-expense-details-id="transactionsHistorySection"${historyOpen ? " open" : ""}>
      <summary class="expense-collapsible-header expense-history-header">
        <h4 class="expense-section-title"><i class="fa-solid fa-list-ul"></i> Expenses</h4>
        ${renderExpenseHistoryRangeControls()}
        <span class="expand-icon">▶</span>
      </summary>
      <div class="expense-collapsible-content">
      ${renderExpenseHistoryToolbar(visibleTransactionCount)}`;
    if (items.length) {
      html += items.map(item => {
        const inactiveCount = Number(item.inactiveCount || (item.txs || []).filter(tx => tx.auditStatus).length);
        const activeCount = Number(item.transactionCount ?? Math.max(0, (item.txs || []).length - inactiveCount));
        const serverItemPaging = isExpenseLazyMode() && state.expenseLazy.itemHistoryRpcAvailable === true;
        const itemRecordCount = Math.max(activeCount + inactiveCount, Number(item.recordCount || 0));
        const currentItemPage = window.ExpensePagination ? ExpensePagination.getPage(`history:${item.key}`) : 1;
        const historyPage = serverItemPaging
          ? {
              items: item.txs || [],
              page: currentItemPage,
              totalPages: Math.max(1, Math.ceil(itemRecordCount / (window.ExpensePagination?.PAGE_SIZE || 10))),
              total: itemRecordCount,
              start: (currentItemPage - 1) * (window.ExpensePagination?.PAGE_SIZE || 10),
              end: Math.min(itemRecordCount, currentItemPage * (window.ExpensePagination?.PAGE_SIZE || 10))
            }
          : (window.ExpensePagination ? ExpensePagination.slice(`history:${item.key}`, item.txs || []) : { items:item.txs || [], page:1, totalPages:1, total:(item.txs || []).length });
        const visibleHistoryTxs = historyPage.items;
        return `
      <details class="loan expense-item-row" data-expense-details-id="history-${escapeHtml(item.key)}" data-expense-item-key="${escapeHtml(item.key)}" data-expense-item-complete="${item.detailComplete === false ? "0" : "1"}">
        <summary>
          <div class="loan-top">
            <span class="ev2-item-ico" aria-hidden="true"><i class="fa-solid ${typeof expenseTypeIconClass === "function" ? expenseTypeIconClass(`${item.expenseType || ""} ${item.displayName || ""}`) : "fa-receipt"}"></i></span>
            <div class="lt-main">
              <div class="loan-name">${escapeHtml(item.displayName)}</div>
              <div class="loan-sub">
                ${item.expenseType ? `<span class="badge blue">${escapeHtml(item.expenseType)}</span>` : `<span class="badge blue">Other</span>`}
                <span>${activeCount} active${inactiveCount ? ` · ${inactiveCount} deleted` : ""}</span>
                <span>${currencySymbolHtml(item.currency || "")}</span>
              </div>
            </div>
            <div class="cell expense-item-total">
              <small>Total spent</small>
              <strong>${money(item.total, item.currency)}</strong>
              ${item.taxTotal ? `<small>VAT ${money(item.taxTotal, item.currency)}</small>` : ""}
            </div>
            <div class="lt-action">
              <button type="button" class="icon-btn ghost expenseItemPdfBtn" data-item-key="${escapeHtml(item.key)}" title="Download PDF" style="font-size: 0.9rem;"><i class="fa-solid fa-file-pdf"></i></button>
            </div>
          </div>
        </summary>
        <div class="detail">
          <div class="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>Wallet</th><th>Type</th><th>Amount</th><th>VAT</th><th>Notes</th><th>Action</th></tr></thead>
              <tbody>
                ${item.detailComplete === false ? `<tr class="expense-item-lazy-status"><td colspan="7"><i class="fa-solid fa-circle-notch"></i> Open this item to load the first 10 transactions.</td></tr>` : ""}
                ${visibleHistoryTxs.map(tx => `
                  <tr class="expense-tx-row ${tx.auditStatus ? `expense-record-disabled ${tx.auditStatus === "archived" ? "is-archived" : "is-deleted"}` : ""}" data-expense-tx-id="${escapeHtml(tx.id)}" tabindex="0" role="button" aria-label="Open ${escapeHtml(item.displayName)} transaction details">
                    <td>${escapeHtml(displayDate(tx.date || "—"))}</td>
                    <td>${getWalletIconHtml(tx.wallet || "Wallet", 16, walletLogo(tx.wallet))} ${escapeHtml(tx.wallet || "—")}</td>
                    <td>${escapeHtml(tx.expenseType || "—")}${window.ExpenseAudit && tx.auditStatus ? ExpenseAudit.badgeHtml(tx.auditStatus) : ""}</td>
                    <td>${money(tx.amount, item.currency)}</td>
                    <td>${tx.taxAmount ? `${money(tx.taxAmount, item.currency)} (${escapeHtml(trimInventoryNumber(tx.taxRate, 2))}%)` : "-"}</td>
                    <td class="expense-item-detail-note">${escapeHtml(tx.notes)}</td>
                    <td>
                      <div class="expense-tx-action-wrap">
                        ${window.TriplemAttachments ? TriplemAttachments.iconForId(tx.id, "expense") : ""}
                        ${!tx.auditStatus && typeof offlineSyncButtonHtml === "function" ? offlineSyncButtonHtml(tx.id) : ""}
                        <button type="button" class="icon-btn ghost expense-tx-menu-btn" data-expense-tx-menu="${escapeHtml(tx.id)}" aria-haspopup="menu" aria-expanded="false" title="Transaction actions"><i class="fa-solid fa-ellipsis-vertical"></i></button>
                        <div class="expense-tx-menu" data-expense-tx-menu-panel="${escapeHtml(tx.id)}" role="menu">
                          ${!tx.auditStatus && teamCanShowEdit("entries") ? `<button type="button" role="menuitem" data-expense-tx-edit-menu="${escapeHtml(tx.id)}"><i class="fa-solid fa-pen"></i><span>Edit</span></button>` : ""}
                          <button type="button" role="menuitem" data-expense-tx-pdf-menu="${escapeHtml(tx.id)}"><i class="fa-solid fa-file-pdf"></i><span>Download PDF</span></button>
                          ${!tx.auditStatus && teamCanShowDelete("entries") ? `<button type="button" class="is-danger" role="menuitem" data-expense-tx-delete-menu="${escapeHtml(tx.id)}"><i class="fa-solid fa-trash"></i><span>Delete</span></button>` : ""}
                        </div>
                      </div>
                    </td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
          ${window.ExpensePagination ? ExpensePagination.html(`history:${item.key}`, historyPage) : ""}
        </div>
      </details>
    `; }).join("");
      if (isExpenseLazyMode() && state.expenseLazy.itemHistoryRpcAvailable === true && window.ExpensePagination) {
        const itemPageInfo = {
          page: Math.max(1, Number(state.expenseLazy.itemSummaryPage || 1)),
          totalPages: Math.max(1, Number(state.expenseLazy.itemSummaryTotalPages || 1)),
          total: Math.max(0, Number(state.expenseLazy.itemSummaryTotal || items.length))
        };
        html += ExpensePagination.html("history-items", itemPageInfo);
      }
    } else {
      html += `<div class="empty" style="padding:0.75rem 0;">No transactions in ${escapeHtml(expenseHistoryRangeText())}.</div>`;
    }
    if (isExpenseLazyMode() && state.expenseLazy.activityHasMore && !(expenseRecordView === "history" && state.expenseLazy.itemHistoryRpcAvailable === true)) {
      html += `<div class="lazy-load-more">
        <button type="button" class="btn soft expense-load-more" ${state.expenseLazy.loadingActivity ? "disabled" : ""}>
          ${state.expenseLazy.loadingActivity ? "Loading…" : "Load more transactions"}
        </button>
      </div>`;
    }
    html += `</div></details>`;
  }
  }

  if (!html) {
    els.expensesList.innerHTML = `<div class="empty">No transactions found.</div>`;
  } else {
    els.expensesList.innerHTML = html;
  }

  restoreExpenseDetailsOpenState(openExpenseDetails);
  ensureExpensesListDelegation();
}

function ensureExpensesListDelegation(){
  if (!els.expensesList || els.expensesList.dataset.delegated === "1") return;
  els.expensesList.dataset.delegated = "1";

  els.expensesList.addEventListener("toggle", async e => {
    const details = e.target;
    if (!(details instanceof HTMLDetailsElement) || !details.matches(".expense-item-row[data-expense-item-key]") || !details.open) return;
    if (details.dataset.expenseItemComplete !== "0" || details.dataset.expenseItemLoading === "1") return;
    details.dataset.expenseItemLoading = "1";
    const status = details.querySelector(".expense-item-lazy-status td");
    if (status) status.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Loading transaction page…';
    try {
      const itemKey = details.dataset.expenseItemKey || "";
      const page = window.ExpensePagination ? ExpensePagination.getPage(`history:${itemKey}`) : 1;
      const loaded = await ensureExpenseItemHistoryLoaded(itemKey, { page });
      if (loaded) renderExpensesList();
      else if (status) status.textContent = "Complete history could not be loaded. The currently loaded transactions remain available.";
    } finally {
      details.dataset.expenseItemLoading = "0";
    }
  }, true);

  els.expensesList.addEventListener("keydown", e => {
    if (e.target.closest("button,a,input,label,[role=menu]")) return;
    if (e.key !== "Enter" && e.key !== " ") return;
    const txRow = e.target.closest?.(".expense-tx-row[data-expense-tx-id]");
    if (txRow && els.expensesList.contains(txRow)) {
      e.preventDefault();
      openExpenseTransactionDetail(txRow.dataset.expenseTxId);
      return;
    }
    const recordRow = e.target.closest?.(".expense-record-row[data-expense-record-id]");
    if (recordRow && els.expensesList.contains(recordRow)) {
      e.preventDefault();
      openExpenseRecordDetail(recordRow.dataset.expenseRecordType, recordRow.dataset.expenseRecordId);
    }
  });

  if (!document.documentElement.dataset.expenseTxMenuOutsideBound) {
    document.documentElement.dataset.expenseTxMenuOutsideBound = "1";
    document.addEventListener("click", async e => {
      const portal = e.target.closest?.(".expense-tx-menu.is-portal");
      if (portal) {
        const recordEdit = e.target.closest("[data-expense-record-edit]");
        const recordPdf = e.target.closest("[data-expense-record-pdf]");
        const recordDelete = e.target.closest("[data-expense-record-delete]");
        if (recordEdit) { e.preventDefault(); e.stopPropagation(); const type=recordEdit.dataset.expenseRecordType; const id=recordEdit.dataset.expenseRecordEdit; closeExpenseTransactionMenus(); await runExpenseRecordEdit(type,id); return; }
        if (recordPdf) { e.preventDefault(); e.stopPropagation(); const type=recordPdf.dataset.expenseRecordType; const id=recordPdf.dataset.expenseRecordPdf; closeExpenseTransactionMenus(); await runExpenseRecordPdf(type,id); return; }
        if (recordDelete) { e.preventDefault(); e.stopPropagation(); const type=recordDelete.dataset.expenseRecordType; const id=recordDelete.dataset.expenseRecordDelete; closeExpenseTransactionMenus(); await runExpenseRecordDelete(type,id); return; }
        const edit = e.target.closest("[data-expense-tx-edit-menu]");
        const pdf = e.target.closest("[data-expense-tx-pdf-menu]");
        const del = e.target.closest("[data-expense-tx-delete-menu]");
        if (edit) { e.preventDefault(); e.stopPropagation(); const id=edit.dataset.expenseTxEditMenu; closeExpenseTransactionMenus(); openEditModal(id); return; }
        if (pdf) { e.preventDefault(); e.stopPropagation(); const id=pdf.dataset.expenseTxPdfMenu; closeExpenseTransactionMenus(); if(typeof downloadExpenseTransactionPDF==="function") await downloadExpenseTransactionPDF(id); return; }
        if (del) { e.preventDefault(); e.stopPropagation(); const id=del.dataset.expenseTxDeleteMenu; closeExpenseTransactionMenus(); deleteEntry(id); return; }
        return;
      }
      if (!e.target.closest(".expense-tx-action-wrap")) closeExpenseTransactionMenus();
    });
    document.addEventListener("keydown", e => {
      if (e.key === "Escape") closeExpenseTransactionMenus();
    });
    window.addEventListener("resize", closeExpenseTransactionMenus, { passive: true });
    window.addEventListener("scroll", closeExpenseTransactionMenus, { passive: true, capture: true });
  }

  els.expensesList.addEventListener("click", async e => {
    if (e.target.closest("[data-offline-sync-id]")) return;
    const loadMore = e.target.closest(".expense-load-more");
    if (loadMore && els.expensesList.contains(loadMore)) {
      e.preventDefault();
      loadMore.disabled = true;
      loadMore.textContent = "Loading…";
      try { await loadExpenseActivityForCurrentQuery({ append: true }); }
      catch (error) { console.warn("More expense activity could not be loaded.", error); }
      renderExpensesList();
      return;
    }
    const itemPdfBtn = e.target.closest(".expenseItemPdfBtn");
    if (itemPdfBtn && els.expensesList.contains(itemPdfBtn)) {
      e.preventDefault();
      e.stopPropagation();
      await downloadExpenseItemPDF(itemPdfBtn.dataset.itemKey || "");
      return;
    }
    const txMenuBtn = e.target.closest(".expense-tx-menu-btn, .expense-record-menu-btn");
    if (txMenuBtn && els.expensesList.contains(txMenuBtn)) {
      e.preventDefault(); e.stopPropagation();
      const activePanel = expenseTxMenuPortalState.button === txMenuBtn
        ? expenseTxMenuPortalState.panel
        : null;
      const panel = activePanel || txMenuBtn.parentElement?.querySelector(".expense-tx-menu");
      if (panel) openExpenseTransactionMenu(txMenuBtn, panel);
      return;
    }
    const txEditMenu = e.target.closest("[data-expense-tx-edit-menu]");
    if (txEditMenu) { e.preventDefault(); e.stopPropagation(); closeExpenseTransactionMenus(); openEditModal(txEditMenu.dataset.expenseTxEditMenu); return; }
    const txPdfMenu = e.target.closest("[data-expense-tx-pdf-menu]");
    if (txPdfMenu) { e.preventDefault(); e.stopPropagation(); closeExpenseTransactionMenus(); if(typeof downloadExpenseTransactionPDF==="function") await downloadExpenseTransactionPDF(txPdfMenu.dataset.expenseTxPdfMenu); return; }
    const txDeleteMenu = e.target.closest("[data-expense-tx-delete-menu]");
    if (txDeleteMenu) { e.preventDefault(); e.stopPropagation(); closeExpenseTransactionMenus(); deleteEntry(txDeleteMenu.dataset.expenseTxDeleteMenu); return; }
    const recordEdit = e.target.closest("[data-expense-record-edit]");
    if (recordEdit) { e.preventDefault(); e.stopPropagation(); closeExpenseTransactionMenus(); await runExpenseRecordEdit(recordEdit.dataset.expenseRecordType, recordEdit.dataset.expenseRecordEdit); return; }
    const recordPdf = e.target.closest("[data-expense-record-pdf]");
    if (recordPdf) { e.preventDefault(); e.stopPropagation(); closeExpenseTransactionMenus(); await runExpenseRecordPdf(recordPdf.dataset.expenseRecordType, recordPdf.dataset.expenseRecordPdf); return; }
    const recordDelete = e.target.closest("[data-expense-record-delete]");
    if (recordDelete) { e.preventDefault(); e.stopPropagation(); closeExpenseTransactionMenus(); await runExpenseRecordDelete(recordDelete.dataset.expenseRecordType, recordDelete.dataset.expenseRecordDelete); return; }
    const txRow = e.target.closest(".expense-tx-row[data-expense-tx-id]");
    if (txRow && !e.target.closest("button,a,input,label,[role=menu]")) { e.preventDefault(); openExpenseTransactionDetail(txRow.dataset.expenseTxId); return; }
    const recordRow = e.target.closest(".expense-record-row[data-expense-record-id]");
    if (recordRow && !e.target.closest("button,a,input,label,[role=menu]")) { e.preventDefault(); openExpenseRecordDetail(recordRow.dataset.expenseRecordType, recordRow.dataset.expenseRecordId); return; }

    const editBtn = e.target.closest(".editRowBtn");
    if (editBtn && els.expensesList.contains(editBtn)) {
      openEditModal(editBtn.dataset.id);
      return;
    }
    const delBtn = e.target.closest(".delRowBtn");
    if (delBtn && els.expensesList.contains(delBtn)) {
      deleteEntry(delBtn.dataset.id);
      return;
    }

    const historyOption = e.target.closest(".expense-history-pdf-option");
    if (historyOption && els.expensesList.contains(historyOption)) {
      e.preventDefault();
      e.stopPropagation();
      closeExpenseHistoryPdfMenus();
      if (historyOption.dataset.type === "transactions-history") {
        await downloadExpenseTransactionsHistoryPDF(historyOption.dataset.mode || "detailed");
      }
      return;
    }


    const statementBtn = e.target.closest(".expenseBtcStatementBtn");
    if (statementBtn && els.expensesList.contains(statementBtn)) {
      e.preventDefault();
      e.stopPropagation();
      const groupId = statementBtn.dataset.groupId || "";
      if (!groupId) {
        alert("Select one BTC wallet to download its full statement.");
        return;
      }
      await downloadExpenseBtcStatementPDF(groupId);
      return;
    }

    const txPdfBtn = e.target.closest(".expenseBtcTxPdfBtn");
    if (txPdfBtn && els.expensesList.contains(txPdfBtn)) {
      e.preventDefault();
      await downloadExpenseBtcTransactionReceiptPDF(txPdfBtn.dataset.groupId, txPdfBtn.dataset.txId);
      return;
    }

    const txLinkBtn = e.target.closest(".expenseBtcTxBtn");
    if (txLinkBtn && els.expensesList.contains(txLinkBtn)) {
      e.preventDefault();
      const url = txLinkBtn.dataset.url;
      if (url) window.open(url, "_blank", "noopener,noreferrer");
      return;
    }

    const actionBtn = e.target.closest(".expenseActionBtn");
    if (actionBtn && els.expensesList.contains(actionBtn)) {
      e.preventDefault();
      e.stopPropagation();
      const action = actionBtn.dataset.action;
      const type = actionBtn.dataset.type;

      if (action === "pdf-menu") {
        const wrap = actionBtn.closest(".expense-history-download-wrap");
        const menu = wrap?.querySelector(".expense-history-pdf-menu");
        if (!menu) return;
        const willOpen = menu.classList.contains("hide");
        closeExpenseHistoryPdfMenus();
        if (willOpen) {
          menu.style.visibility = "hidden";
          menu.classList.remove("hide");
          if (typeof positionFixedMenuDropdown === "function") {
            positionFixedMenuDropdown(menu, actionBtn, { minWidth: 248, gap: 6, margin: 10 });
          }
          menu.style.visibility = "";
          actionBtn.setAttribute("aria-expanded", "true");
        }
        return;
      }

      if (action === "pdf") {
        closeExpenseHistoryPdfMenus();
        if (type === "topups-by-currency"){
          await downloadAllTopupsPDF(actionBtn.dataset.currency);
        } else if (type === "all-topups"){
          await downloadAllTopupsPDF(null);
        } else if (type === "transfers-by-currency"){
          await downloadAllTransfersPDF(actionBtn.dataset.currency);
        } else if (type === "all-transfers"){
          await downloadAllTransfersPDF(null);
        } else if (type === "transactions-history"){
          await downloadExpenseTransactionsHistoryPDF(actionBtn.dataset.mode || "detailed");
        }
      }
    }
  });
}


function defaultDateInputs(root = document){
  root.querySelectorAll('input[type="date"]').forEach(i => {
    if (!i.value && i.dataset.defaultToday === "true") i.value = todayISO();
  });
}

function renderMultiEntries(count) {
  let html = `
    <div class="multi-row-header">
      <div>Date</div>
      <div>Amount</div>
      <div>Remarks</div>
    </div>
  `;
  for(let i=0; i<count; i++){
    html += `
      <div class="multi-row">
        <input class="input" name="action_date_${i}" type="date" required data-default-today="true" aria-label="Date ${i+1}" />
        <input class="input" name="action_amount_${i}" type="number" min="0" step="0.01" required placeholder="0.00" aria-label="Amount ${i+1}" />
        <input class="input" name="notes_${i}" placeholder="Notes" aria-label="Remarks ${i+1}" />
      </div>
    `;
  }
  els.multiEntryContainer.innerHTML = html;
  defaultDateInputs(els.multiEntryContainer);
}

function parseEntriesPayload(payload){
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.entries)) return payload.entries;
  return [];
}

function csvEscape(value){
  const str = String(value ?? "");
  if (!/[",\n\r]/.test(str)) return str;
  return `"${str.replace(/"/g, '""')}"`;
}

function toCsv(entries){
  const headers = [
    "id","group_id","direction","entry_kind","person_name","currency",
    "principal_amount","action_amount","loan_date","action_date","notes","created_at",
    "data_origin","domain_table"
  ];
  const dateFields = new Set(["loan_date", "action_date"]);
  const lines = [headers.join(",")];
  for (const entry of entries){
    lines.push(headers.map(h => {
      if (dateFields.has(h)) return formatCsvDate(entry[h]) || "";
      if (h === "created_at") {
        const raw = String(entry[h] || "").trim();
        if (!raw) return "";
        const isoDay = normalizeDateForDb(raw);
        if (isoDay && /^\d{4}-\d{2}-\d{2}/.test(raw)) {
          const safe = raw.includes("T") ? raw.replace(/"/g, "") : isoDay;
          return `"=""${safe}"""`;
        }
        return csvEscape(raw);
      }
      return csvEscape(entry[h]);
    }).join(","));
  }
  return `\uFEFF${lines.join("\n")}`;
}

function parseCsvLine(line){
  const out = [];
  let value = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++){
    const ch = line[i];
    if (ch === '"'){
      if (inQuotes && line[i + 1] === '"'){
        value += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes){
      out.push(value);
      value = "";
    } else {
      value += ch;
    }
  }
  out.push(value);
  return out;
}

function parseCsvRows(text){
  const rows = [];
  let row = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++){
    const ch = text[i];
    if (ch === '"'){
      if (inQuotes && text[i + 1] === '"'){
        row += '""';
        i += 1;
      } else {
        inQuotes = !inQuotes;
        row += ch;
      }
      continue;
    }
    if ((ch === "\n" || ch === "\r") && !inQuotes){
      if (ch === "\r" && text[i + 1] === "\n") i += 1;
      if (row.trim()) rows.push(parseCsvLine(row));
      row = "";
      continue;
    }
    row += ch;
  }
  if (row.trim()) rows.push(parseCsvLine(row));
  return rows;
}

function parseEntriesCsv(csvText){
  const rows = parseCsvRows(csvText);
  if (!rows.length) return [];
  const header = rows[0].map(v => String(v || "").trim());
  const idx = key => header.indexOf(key);
  // group_id / id may be empty — section import auto-assigns them
  const required = ["direction","entry_kind","person_name","currency"];
  if (required.some(k => idx(k) === -1)){
    throw new Error("Invalid CSV format. Missing required columns (direction, entry_kind, person_name, currency).");
  }
  return rows.slice(1).map(cols => {
    const get = key => {
      const i = idx(key);
      return i >= 0 ? (cols[i] ?? "").trim() : "";
    };
    const valOrNull = key => {
      const v = get(key);
      return v === "" ? null : v;
    };
    const numOrNull = key => {
      const v = get(key);
      if (v === "") return null;
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    };
    const loanDate = normalizeDateForDb(get("loan_date") || get("action_date") || "") || "";
    const actionDate = normalizeDateForDb(get("action_date") || "") || null;
    return {
      id: valOrNull("id"),
      group_id: get("group_id") || "",
      direction: get("direction"),
      entry_kind: get("entry_kind"),
      person_name: get("person_name"),
      currency: get("currency"),
      principal_amount: numOrNull("principal_amount"),
      action_amount: numOrNull("action_amount"),
      loan_date: loanDate,
      action_date: actionDate,
      notes: valOrNull("notes"),
      created_at: valOrNull("created_at") || new Date().toISOString(),
      data_origin: valOrNull("data_origin"),
      domain_table: valOrNull("domain_table")
    };
  }).filter(entry => entry.direction && entry.entry_kind && entry.person_name && entry.currency && entry.loan_date);
}

function saveBackupEntries(entries){
  if (isGuestMode()) {
    clearGuestStorageArtifacts();
    return;
  }
  const payload = {
    exportedAt: new Date().toISOString(),
    entries: Array.isArray(entries) ? entries : []
  };
  localStorage.setItem(backupStorageKey(), JSON.stringify(payload));
}

function loadBackupEntriesFromStorage(){
  if (isGuestMode()) return [];
  const raw = localStorage.getItem(backupStorageKey());
  if (!raw) return [];
  try{
    return parseEntriesPayload(JSON.parse(raw));
  }catch{
    return [];
  }
}

function updateUploadButtonVisibility(){
  const shouldShow = !isGuestMode() && state.hasImportedFile && state.dataSource === "backup";
  els.uploadBackupBtn.classList.toggle("hide", !shouldShow);
}

function updateConnectButtonVisibility(){
  const showConnect = !isGuestMode() && state.hasImportedFile && !state.unlocked;
  els.connectSupabaseBtn.classList.toggle("hide", !showConnect);
}

function applyEntries(entries, source = "backup", options = {}){
  const list = Array.isArray(entries) ? entries : [];
  state.entries = (source === "supabase" && !isGuestMode())
    ? filterRowsForCurrentUser(list)
    : list;
  state.dataSource = source;
  if (typeof options.hasImportedFile === "boolean"){
    state.hasImportedFile = options.hasImportedFile;
    if (state.hasImportedFile && !isGuestMode()){
      sessionStorage.setItem(IMPORT_SESSION_KEY, "1");
    } else {
      sessionStorage.removeItem(IMPORT_SESSION_KEY);
    }
  }
  saveBackupEntries(state.entries);
  updateUploadButtonVisibility();
  updateConnectButtonVisibility();
  renderAll();
}

function databaseSessionCanLoad(){
  return !isGuestMode() &&
    state.unlocked &&
    !!runtimeConfig?.supabaseUrl &&
    !!runtimeConfig?.supabaseKey &&
    !!state.sessionToken &&
    !(state.dataSource === "backup" && state.hasImportedFile);
}

function normalizeLedgerScope(scope){
  return LEDGER_DATA_SCOPES.includes(scope) ? scope : LEDGER_SCOPE_EXPENSES;
}

function ledgerScopeForTab(tab){
  if (tab === "expenses") return LEDGER_SCOPE_EXPENSES;
  if (tab === "goods") return LEDGER_SCOPE_GOODS;
  if (tab === "installments") return LEDGER_SCOPE_INSTALLMENTS;
  if (tab === "given" || tab === "received") return LEDGER_SCOPE_LOANS_GIVEN;
  if (tab === "taken" || tab === "returned") return LEDGER_SCOPE_LOANS_TAKEN;
  return "";
}

function ledgerScopeForSection(section){
  return ledgerScopeForTab(section);
}

function ledgerScopeLabel(scope){
  return scope === LEDGER_SCOPE_EXPENSES ? "expenses"
    : scope === LEDGER_SCOPE_GOODS ? "inventory"
    : scope === LEDGER_SCOPE_INSTALLMENTS ? "installment plans"
    : scope === LEDGER_SCOPE_LOANS_GIVEN ? "given loans"
    : "taken loans";
}

function ledgerScopeContainers(scope){
  if (scope === LEDGER_SCOPE_EXPENSES) return [els.expensesList];
  if (scope === LEDGER_SCOPE_GOODS) return [els.goodsList];
  if (scope === LEDGER_SCOPE_INSTALLMENTS) return [els.installmentsList];
  if (scope === LEDGER_SCOPE_LOANS_GIVEN) return [els.givenList, els.receivedList];
  if (scope === LEDGER_SCOPE_LOANS_TAKEN) return [els.takenList, els.returnedList];
  return [];
}

function loadingStateHtml(label){
  if (window.TriplemSkeleton) {
    const kind = /wallet|expense/i.test(label) ? "wallets" : (/installment|inventory|stock/i.test(label) ? "cards" : "rows");
    return window.TriplemSkeleton.html(kind, 4, `Loading ${label}`);
  }
  return `<div class="empty app-inline-loading">
    <span class="app-inline-loading-spinner" aria-hidden="true"></span>
    <span>Loading ${escapeHtml(label)}…</span>
  </div>`;
}

function errorStateHtml(label, err){
  return `<div class="empty">Could not load ${escapeHtml(label)}. ${escapeHtml(err?.message || String(err || ""))}</div>`;
}

function setLedgerScopeLoading(scope, loading, err = null){
  const html = err ? errorStateHtml(ledgerScopeLabel(scope), err) : loadingStateHtml(ledgerScopeLabel(scope));
  ledgerScopeContainers(scope).forEach(container => {
    if (!container) return;
    if (loading || err) container.innerHTML = html;
  });
}

function entryBelongsToLedgerScope(entry, scope){
  if (!entry || isPageCurrencyPreferenceRow(entry) || isSecretPinPreferenceRow(entry) || isTaxSettingsPreferenceRow(entry)) return false;
  if (scope === LEDGER_SCOPE_EXPENSES) {
    return entry.direction === "taken" && hasExpenseAccountTag(entry.notes);
  }
  if (scope === LEDGER_SCOPE_GOODS) {
    return entry.direction === "goods" || hasGoodsTag(entry.notes);
  }
  if (scope === LEDGER_SCOPE_INSTALLMENTS) {
    return entry.direction === "taken" &&
      hasInstallmentTag(entry.notes) &&
      !hasGoodsTag(entry.notes) &&
      !hasExpenseAccountTag(entry.notes);
  }
  if (scope === LEDGER_SCOPE_LOANS_GIVEN) {
    return entry.direction === "given";
  }
  if (scope === LEDGER_SCOPE_LOANS_TAKEN) {
    return entry.direction === "taken" &&
      String(entry.person_name || "").trim().toUpperCase() !== "SYSTEM" &&
      !hasInstallmentTag(entry.notes) &&
      !hasGoodsTag(entry.notes) &&
      !hasExpenseAccountTag(entry.notes);
  }
  return false;
}

function encodedTagValue(tag){
  return encodeURIComponent(String(tag || ""));
}

function selectedCurrencyQuery(){
  const selectedCurrencies = getSelectedPageCurrencies();
  if (!isPageCurrencyAll() && !selectedCurrencies.length) return { blocked: true, query: "" };
  if (isPageCurrencyAll()) return { blocked: false, query: "" };
  if (selectedCurrencies.length === 1) {
    return { blocked: false, query: `&currency=eq.${encodeURIComponent(selectedCurrencies[0])}` };
  }
  return {
    blocked: false,
    query: `&currency=in.(${selectedCurrencies.map(currency => encodeURIComponent(currency)).join(",")})`
  };
}

function ledgerScopeQuery(scope, { fallback = false } = {}){
  const { blocked, query: currencyQuery } = selectedCurrencyQuery();
  if (blocked) return "";
  const expenses = encodedTagValue(EXPENSE_ACCOUNT_TAG);
  const goods = encodedTagValue(GOODS_TAG);
  const installments = encodedTagValue(INSTALLMENT_TAG);
  let scopeQuery = "";
  if (scope === LEDGER_SCOPE_EXPENSES) {
    scopeQuery = `&direction=eq.taken&notes=ilike.*${expenses}*`;
  } else if (scope === LEDGER_SCOPE_GOODS) {
    scopeQuery = fallback
      ? `&direction=eq.taken`
      : `&or=(direction.eq.goods,notes.ilike.*${goods}*)`;
  } else if (scope === LEDGER_SCOPE_INSTALLMENTS) {
    scopeQuery = `&direction=eq.taken&notes=ilike.*${installments}*`;
  } else if (scope === LEDGER_SCOPE_LOANS_GIVEN) {
    scopeQuery = `&direction=eq.given`;
  } else if (scope === LEDGER_SCOPE_LOANS_TAKEN) {
    scopeQuery = fallback
      ? `&direction=eq.taken`
      : `&direction=eq.taken&person_name=neq.SYSTEM&or=(notes.is.null,and(notes.not.ilike.*${goods}*,notes.not.ilike.*${installments}*,notes.not.ilike.*${expenses}*))`;
  }
  return `${CONFIG.table}?select=*${scopeQuery}${currencyQuery}${ownerIdQuery()}&order=created_at.desc`;
}

function mergeRecycleBinRowsForScope(scope, rows){
  const incoming = filterRowsForCurrentUser(rows)
    .filter(row => entryBelongsToLedgerScope(row, scope))
    .map(row => ({
      ...row,
      deletedAt: row.updated_at || new Date().toISOString(),
      originalSection: getEntrySection(row)
    }));
  const incomingIds = new Set(incoming.map(row => row.id).filter(Boolean));
  state.recycleBin = state.recycleBin
    .filter(item => rowBelongsToCurrentUser(item))
    .filter(item => !entryBelongsToLedgerScope(item, scope) || (item.id && !incomingIds.has(item.id)))
    .concat(incoming);
  saveRecycleBinToStorage();
  renderRecycleBinDropdown();
}

async function fixLegacyMetaEntry(entryId, groupId){
  if (!window.DomainLedger?.migrateEntry) {
    alert("Migration helpers are not loaded. Hard-refresh the app and ensure migrations 020–021 are applied.");
    return;
  }
  if (!entryId && !groupId) return;
  if (!confirm("Move this meta-tag ledger record into the proper section table? The old ledger row will be permanently removed after a successful move.")) return;
  try {
    if (entryId) {
      await DomainLedger.migrateEntry(entryId);
    } else {
      await supabaseRpc("app_migrate_ledger_group", { p_group_id: groupId, p_section: null });
    }
    state.loadedLedgerScopes.clear();
    await loadEntriesFromSupabase({ force: true });
    if (typeof loadBitcoinWalletsFromDatabase === "function") {
      await loadBitcoinWalletsFromDatabase({ force: true }).catch(() => {});
    }
    if (typeof loadNotesFromDatabase === "function") {
      await loadNotesFromDatabase({ force: true }).catch(() => {});
    }
    renderAll();
    if (typeof renderNotes === "function") renderNotes(els.searchNotes?.value || "");
    syncLegacyFixAllButtons();
    alert("Entry fixed and moved to the section table.");
  } catch (err) {
    alert(err.message || "Could not fix this entry.");
  }
}

function sectionHasLegacyToFix(sectionKey){
  const sec = String(sectionKey || "").trim();
  if (!sec) return false;
  const isLegacy = (entry) => {
    if (window.DomainLedger?.entryIsLegacyMeta) return DomainLedger.entryIsLegacyMeta(entry);
    return entry?.is_legacy_meta === true || entry?.data_origin === "ledger";
  };
  if (sec === "bitcoin") {
    return (state.bitcoinWallets || []).some(w => isLegacy(w) || w.is_legacy_meta === true);
  }
  if (sec === "notes") {
    return (state.notes || []).some(n => isLegacy(n) || n.is_legacy_meta === true);
  }
  const scopeMap = {
    loans_given: LEDGER_SCOPE_LOANS_GIVEN,
    loans_taken: LEDGER_SCOPE_LOANS_TAKEN,
    installments: LEDGER_SCOPE_INSTALLMENTS,
    expenses: LEDGER_SCOPE_EXPENSES,
    inventory: LEDGER_SCOPE_GOODS,
    goods: LEDGER_SCOPE_GOODS
  };
  const scope = scopeMap[sec];
  if (!scope) return false;
  return (state.entries || []).some(entry =>
    isLegacy(entry) &&
    entryBelongsToLedgerScope(entry, scope) &&
    !hasDeletedTag(entry.notes)
  );
}

function syncLegacyFixAllButtons(){
  document.querySelectorAll(".legacy-fix-all-btn").forEach(btn => {
    const section = btn.dataset.legacyFixSection || btn.dataset.legacyFixAll || "";
    const needFix = sectionHasLegacyToFix(section);
    btn.classList.toggle("hide", !needFix);
    btn.hidden = !needFix;
    btn.style.display = needFix ? "" : "none";
  });
}

async function fixLegacySectionBatch(sectionKey){
  if (!window.DomainLedger?.migrateSectionBatch) {
    alert("Migration helpers are not loaded. Hard-refresh the app and ensure migrations 020–021 are applied.");
    return;
  }
  const section = sectionKey || DomainLedger.sectionBatchKeyForTab(state.activeTab);
  if (!section) {
    alert("Open a section first (Loans, Expenses, Inventory, Installments, Bitcoin, or Notes).");
    return;
  }
  if (!sectionHasLegacyToFix(section)) {
    syncLegacyFixAllButtons();
    return;
  }
  if (!confirm(`Fix all meta-tag entries on this page (${section})? Each group moves into the proper table; old ledger rows are deleted after success.`)) return;
  try {
    const result = await DomainLedger.migrateSectionBatch(section, 100);
    state.loadedLedgerScopes.clear();
    await loadEntriesFromSupabase({ force: true });
    if (section === "bitcoin" && typeof loadBitcoinWalletsFromDatabase === "function") {
      await loadBitcoinWalletsFromDatabase({ force: true }).catch(() => {});
    }
    if (section === "notes" && typeof loadNotesFromDatabase === "function") {
      await loadNotesFromDatabase({ force: true }).catch(() => {});
    }
    renderAll();
    if (typeof renderNotes === "function") renderNotes(els.searchNotes?.value || "");
    syncLegacyFixAllButtons();
    const errs = Array.isArray(result?.errors) ? result.errors.length : 0;
    alert(`Fixed ${result?.migrated_groups_or_rows || 0} group(s)/row(s).${errs ? ` ${errs} failed — try Fix on those individually.` : ""}`);
  } catch (err) {
    alert(err.message || "Batch fix failed.");
  }
}

function mergeLedgerRowsFromSupabase(scope, rows, options = {}){
  const domainRows = Array.isArray(options.domainRows) ? options.domainRows : [];
  const dataRows = filterRowsForCurrentUser(rows)
    .filter(row => !isPageCurrencyPreferenceRow(row) && !isSecretPinPreferenceRow(row) && !isTaxSettingsPreferenceRow(row))
    .map(row => (window.DomainLedger ? DomainLedger.markLegacy(row) : { ...row, is_legacy_meta: true, data_origin: "ledger" }));
  const domainActive = filterRowsForCurrentUser(domainRows)
    .filter(row => entryBelongsToLedgerScope(row, scope) && !hasDeletedTag(row.notes) && !row.is_deleted);
  const domainDeleted = filterRowsForCurrentUser(domainRows)
    .filter(row => entryBelongsToLedgerScope(row, scope) && (hasDeletedTag(row.notes) || row.is_deleted));
  // Domain wins on id collision so dual-read never double-counts after a migrate.
  const domainIds = new Set(domainActive.map(r => r.id).filter(Boolean));
  const domainDeletedIds = new Set(domainDeleted.map(r => r.id).filter(Boolean));
  const ledgerActive = dataRows
    .filter(row => entryBelongsToLedgerScope(row, scope) && !hasDeletedTag(row.notes) && !domainIds.has(row.id));
  const ledgerDeleted = dataRows
    .filter(row => entryBelongsToLedgerScope(row, scope) && hasDeletedTag(row.notes) && !domainDeletedIds.has(row.id));
  const activeRows = ledgerActive.concat(domainActive);
  const deletedRows = ledgerDeleted.concat(domainDeleted);
  const previousScopeRows = state.entries.filter(entry => entryBelongsToLedgerScope(entry, scope));
  const activeIds = new Set(activeRows.map(row => row.id).filter(Boolean));
  const deletedIds = new Set(deletedRows.map(row => row.id).filter(Boolean));
  // Capture before unmarking snapshots so a concurrent save/edit is not wiped by this merge.
  const preservedLocalRows = state.entries.filter(entry =>
    shouldPreserveLocalLedgerEntry(entry, scope, activeIds, deletedIds)
  );
  const preservedIds = new Set(preservedLocalRows.map(row => row.id));
  const pendingPreserveIds = new Set(
    preservedLocalRows
      .filter(row => state.pendingDbSyncIds.has(row.id))
      .map(row => row.id)
  );
  const mergedActiveRows = activeRows.filter(row => !pendingPreserveIds.has(row.id));

  unmarkDbSnapshotRows(previousScopeRows);
  // Drop any leftover rows from another account that somehow remained in memory
  state.entries = state.entries
    .filter(entry => rowBelongsToCurrentUser(entry) || (entry.id && state.pendingDbSyncIds.has(entry.id)))
    .filter(entry => {
      if (entry.id && preservedIds.has(entry.id)) return true;
      return !entryBelongsToLedgerScope(entry, scope) && !(entry.id && activeIds.has(entry.id));
    })
    .concat(mergedActiveRows)
    .sort((a, b) => dateStamp(b.created_at || b.action_date || b.loan_date) - dateStamp(a.created_at || a.action_date || a.loan_date));
  state.dataSource = "supabase";
  state.hasImportedFile = false;
  sessionStorage.removeItem(IMPORT_SESSION_KEY);
  markDbSnapshotRows(mergedActiveRows);
  // Keep snapshot marks for preserved locals that already synced (stale-fetch race)
  markDbSnapshotRows(preservedLocalRows.filter(row => !state.pendingDbSyncIds.has(row.id)));
  mergeRecycleBinRowsForScope(scope, deletedRows);
  updateUploadButtonVisibility();
  updateConnectButtonVisibility();
}

async function loadEntries(){
  if (databaseSessionCanLoad()) {
    await loadEntriesFromSupabase({ force: true });
    return;
  }
  if (state.dataSource === "backup"){
    if (isGuestMode()) {
      applyEntries(state.entries, "backup");
      renderRecycleBinDropdown();
      return;
    }
    applyEntries(loadBackupEntriesFromStorage(), "backup");
    // Load recycle bin from localStorage for backup mode
    loadRecycleBinFromStorage();
    renderRecycleBinDropdown();
    return;
  }
  await loadEntriesFromSupabase();
}

async function loadAllEntriesFromSupabase(){
  if (state.trialLocked) {
    applyEntries([], "supabase", { hasImportedFile: false });
    state.recycleBin = [];
    renderRecycleBinDropdown();
    return;
  }
  if (state.secretPinHash && !state.secretPinVerified) {
    applyEntries([], "supabase", { hasImportedFile: false });
    return;
  }
  const { blocked, query: currencyQuery } = selectedCurrencyQuery();
  if (blocked) {
    applyEntries([], "supabase", { hasImportedFile: false });
    state.recycleBin = [];
    renderRecycleBinDropdown();
    return;
  }
  // Prefer per-scope dual-read so domain + ledger merge consistently (no double-count).
  for (const scope of LEDGER_DATA_SCOPES) {
    state.loadedLedgerScopes.delete(scope);
    await loadLedgerScopeFromSupabase(scope, { force: true });
  }
  LEDGER_DATA_SCOPES.forEach(scope => state.loadedLedgerScopes.add(scope));
  // Keep currencyQuery referenced so older call sites that expected a full ledger pull stay clear.
  void currencyQuery;
}

async function loadLedgerScopeFromSupabase(scope, options = {}){
  if (state.trialLocked) {
    mergeLedgerRowsFromSupabase(normalizeLedgerScope(scope), []);
    return;
  }
  const normalizedScope = normalizeLedgerScope(scope);
  const force = options.force === true;
  if (!databaseSessionCanLoad() && state.dataSource === "backup") return;
  if (!force && state.loadedLedgerScopes.has(normalizedScope)) {
    renderAll();
    return;
  }
  if (state.ledgerLoadPromises.has(normalizedScope)) {
    return state.ledgerLoadPromises.get(normalizedScope);
  }

  const loadPromise = (async () => {
    if (state.secretPinHash && !state.secretPinVerified) {
      mergeLedgerRowsFromSupabase(normalizedScope, []);
      return;
    }
    state.loadingLedgerScopes.add(normalizedScope);
    setLedgerScopeLoading(normalizedScope, true);

    // Expenses: prefer wallet summaries + date-scoped activity (fast path).
    if (normalizedScope === LEDGER_SCOPE_EXPENSES && state.expenseLazy.rpcAvailable !== false) {
      try {
        const lazyResult = await loadExpensesScopeLazyOrFull({ force });
        if (lazyResult?.usedLazy) {
          state.loadedLedgerScopes.add(normalizedScope);
          renderAll();
          return;
        }
      } catch (lazyErr) {
        console.warn("Expense lazy load failed; using full scope load.", lazyErr);
      }
    }

    // Inventory: prefer stock summaries (detail on expand) for faster first paint.
    if (normalizedScope === LEDGER_SCOPE_GOODS && state.inventoryLazy.rpcAvailable !== false) {
      try {
        const lazyResult = await loadGoodsScopeLazyOrFull({ force });
        if (lazyResult?.usedLazy) {
          state.loadedLedgerScopes.add(normalizedScope);
          renderAll();
          return;
        }
      } catch (lazyErr) {
        console.warn("Inventory lazy load failed; using full scope load.", lazyErr);
      }
    }

    const query = ledgerScopeQuery(normalizedScope);
    if (!query) {
      mergeLedgerRowsFromSupabase(normalizedScope, []);
      return;
    }
    let rows;
    try {
      rows = await supabase(query);
    } catch (err) {
      const fallbackQuery = ledgerScopeQuery(normalizedScope, { fallback: true });
      if (!fallbackQuery || fallbackQuery === query) throw err;
      rows = await supabase(fallbackQuery);
    }
    const scopeRows = filterRowsForCurrentUser(rows)
      .filter(row => entryBelongsToLedgerScope(row, normalizedScope));
    if (normalizedScope === LEDGER_SCOPE_GOODS) await ensureInventoryItemCodesForRows(scopeRows.filter(row => !hasDeletedTag(row.notes)));
    let domainRows = [];
    if (window.DomainLedger?.loadDomainRowsForScope) {
      try {
        // Expenses full fallback still needs all tables; other scopes unchanged.
        domainRows = await DomainLedger.loadDomainRowsForScope(normalizedScope);
        if (normalizedScope === LEDGER_SCOPE_GOODS) {
          await ensureInventoryItemCodesForRows(domainRows.filter(row => !hasDeletedTag(row.notes)));
        }
      } catch (domainErr) {
        console.warn("Domain table load skipped:", domainErr);
      }
    }
    mergeLedgerRowsFromSupabase(normalizedScope, scopeRows, { domainRows });
    if (normalizedScope === LEDGER_SCOPE_EXPENSES) {
      state.expenseLazy.enabled = false;
    }
    if (normalizedScope === LEDGER_SCOPE_GOODS) {
      state.inventoryLazy.enabled = false;
    }
    state.loadedLedgerScopes.add(normalizedScope);
    renderAll();
  })();

  state.ledgerLoadPromises.set(normalizedScope, loadPromise);
  try {
    await loadPromise;
  } catch (err) {
    console.error(`Failed to load ${ledgerScopeLabel(normalizedScope)}.`, err);
    setLedgerScopeLoading(normalizedScope, false, err);
    if (options.throwOnError) throw err;
  } finally {
    state.loadingLedgerScopes.delete(normalizedScope);
    state.ledgerLoadPromises.delete(normalizedScope);
  }
}

async function loadEntriesFromSupabase(options = {}){
  if (options.full === true) {
    await loadAllEntriesFromSupabase();
    return;
  }
  const scope = normalizeLedgerScope(options.scope || ledgerScopeForTab(getActiveTabKey()) || LEDGER_SCOPE_EXPENSES);
  await loadLedgerScopeFromSupabase(scope, options);
}

async function ensureTabDataLoaded(tab, options = {}){
  if (state.trialLocked) {
    resetLazyDataState({ clearEntries: true });
    renderAll();
    return;
  }
  const scope = ledgerScopeForTab(tab);
  if (!scope || isGuestMode()) return;
  if (databaseSessionCanLoad() || state.dataSource === "supabase") {
    await loadLedgerScopeFromSupabase(scope, options);
  }
}

async function ensureSectionDataLoaded(section, options = {}){
  const scope = ledgerScopeForSection(section);
  if (!scope || isGuestMode()) return;
  if (databaseSessionCanLoad() || state.dataSource === "supabase") {
    await loadLedgerScopeFromSupabase(scope, options);
  }
}

async function ensureAllLedgerDataLoaded(options = {}){
  if (isGuestMode()) return;
  if (databaseSessionCanLoad() || state.dataSource === "supabase") {
    await loadEntriesFromSupabase({ ...options, full: true });
  }
}

async function ensureInventoryItemCodesForRows(rows){
  const goodsRows = Array.isArray(rows) ? rows.filter(row => hasGoodsTag(row.notes)) : [];
  if (!goodsRows.length) return;

  const existingCodes = new Set();
  const codeByGroup = new Map();
  for (const row of goodsRows){
    const meta = goodsMetaFromNotes(row.notes);
    if (!meta.itemCode) continue;
    const code = String(meta.itemCode).trim();
    if (!code) continue;
    existingCodes.add(code.toUpperCase());
    if (row.group_id && !codeByGroup.has(row.group_id)) codeByGroup.set(row.group_id, code);
  }

  for (const row of goodsRows){
    if (!row.group_id || codeByGroup.has(row.group_id)) continue;
    const itemCode = nextPrefixedHexCode("ITM", existingCodes);
    existingCodes.add(itemCode.toUpperCase());
    codeByGroup.set(row.group_id, itemCode);
  }

  const patches = [];
  for (const row of goodsRows){
    const meta = goodsMetaFromNotes(row.notes);
    if (meta.itemCode || !row.group_id) continue;
    const itemCode = codeByGroup.get(row.group_id);
    if (!itemCode) continue;
    const nextNotes = upsertGoodsMetaInNote(row.notes, { ...meta, itemCode });
    row.notes = nextNotes;
    if (row.id){
      patches.push({ id: row.id, notes: nextNotes });
    }
  }

  if (!patches.length) return;
  try {
    // Batch backfill patches (was N+1 sequential) — fail soft per row
    const results = await Promise.allSettled(patches.map(patch =>
      supabase(`${CONFIG.table}?id=eq.${encodeURIComponent(patch.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ notes: patch.notes })
      })
    ));
    const failed = results.filter(r => r.status === "rejected").length;
    if (failed) console.warn(`Inventory item code backfill: ${failed}/${patches.length} patch(es) failed.`);
  } catch (err) {
    console.warn("Inventory item code backfill failed:", err);
  }
}

function renderExpenseOverviewWallets(){
  const container = document.getElementById("expenseOverviewWallets");
  if (!container) return;
  // Expenses v2: built when Expenses is on screen; marked otherwise and built on opening.
  if (window.TriplemExpensesV2 && typeof getActiveTabKey === "function" && getActiveTabKey() !== "expenses") {
    state.expenseLazy.walletsDirty = true;
    return;
  }
  state.expenseLazy.walletsDirty = false;
  try { window.TriplemExpensesStyle?.apply?.(); } catch (_) {}
  closeAllWalletLogoMenus();
  let accounts = getExpenseAccounts({ applyUiFilters: false });
  try { if (window.TriplemExpensesStyle?.sortAccounts) accounts = window.TriplemExpensesStyle.sortAccounts(accounts); } catch (_) {}
  if (!accounts.length && window.TriplemSkeleton && (state.expenseLazy?.loadingSummaries
      || (state.loadedLedgerScopes && typeof LEDGER_SCOPE_EXPENSES !== "undefined" && !state.loadedLedgerScopes.has(LEDGER_SCOPE_EXPENSES) && !isGuestMode()))) {
    container.innerHTML = window.TriplemSkeleton.html("wallets", 5, "Loading wallets");
    return;
  }
  if (!accounts.length){
    container.innerHTML = `
      <div class="empty" style="grid-column:1/-1; display:flex; flex-direction:column; align-items:center; gap:10px; padding:18px 12px;">
        <span>No expense accounts yet.</span>
        <button type="button" class="btn soft" onclick="openExpenseModal('account')">Add Account</button>
      </div>`;
    return;
  }
  
  // Store original data for resize handling
  container.accounts = accounts;
  
  const expenseCurrencies = [...new Set(accounts.map(account => account.currency).filter(Boolean))];
  // Liquid Glass Edition: the same figures in one horizontal panel (16-liquid-glass.js).
  const glass = window.TriplemLiquidGlass?.ready?.() ? window.TriplemLiquidGlass : null;
  const expenseSummaryCard = glass ? glass.expenseSummaryHtml(expenseCurrencies.map(currency => {
    const s = summarizeExpenseByCurrency(currency);
    const btc = Number(s.availableBalance || 0);
    const usd = currency === "BTC" && btc > 0 && state.bitcoin.btcPrice
      ? `${currencySymbolHtml("USD")}${(btc * state.bitcoin.btcPrice).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "";
    return { currency, amount: money(s.totalAmount, currency), expenses: money(s.totalExpenses, currency), available: money(s.availableBalance, currency), negative: Number(s.availableBalance) < 0, usd };
  }), currencySymbolHtml) : expenseCurrencies.length ? `
      <div class="summary currency-summary expense-overview">
        ${overviewWatermarkFloatingWalletLogos(accounts)}
        <div class="currency-head ev2-sum-title">Summary</div>
        ${expenseCurrencies.map((currency, index) => {
          const s = summarizeExpenseByCurrency(currency);
          const isLastCurrency = index === expenseCurrencies.length - 1;
          
          // Calculate USD equivalent for BTC available balance
          let btcUsdEquivalent = "";
          if (currency === "BTC") {
            const btcBalance = Number(s.availableBalance || 0);
            if (btcBalance > 0 && state.bitcoin.btcPrice) {
              const usdValue = (btcBalance * state.bitcoin.btcPrice).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
              btcUsdEquivalent = usdValue;
            }
          }
          
          return `
            ${overviewExpenseLine(currency, "Total Amount:", money(s.totalAmount, currency))}
            ${overviewExpenseLine(currency, "Total Expenses:", money(s.totalExpenses, currency))}
            <div class="summary-line summary-line-one available-label">
              <span class="summary-line-one-label summary-line-one-label--with-symbol strong-success">
                <span class="summary-currency-mark">${currencySymbolHtml(currency)}</span>
                <span class="summary-label-suffix strong-success">Available Balance:</span>
              </span>
              <span class="summary-line-one-value available-amount strong-success">${money(s.availableBalance, currency)}</span>
            </div>
            ${btcUsdEquivalent ? `<div class="summary-line summary-line-one" style="margin-top: 2px;"><span class="summary-line-one-label"></span><span class="summary-line-one-value" style="color: var(--muted); font-size: 0.8rem; font-weight: 600;">≈ ${currencySymbolHtml("USD")}${btcUsdEquivalent}</span></div>` : ''}
            ${!isLastCurrency ? '<div class="currency-separator"></div>' : ''}
          `;
        }).join("")}
        <div class="overview-card-actions" style="margin-top: 8px; display: flex; gap: 6px; flex-wrap: wrap;">
          <button class="tiny ghost" onclick="window.TriplemExpensesV2 ? window.TriplemExpensesV2.openHistory() : (window.location.href='#expensesPanel')">View Expenses</button>
          <button class="tiny ghost" onclick="openExpenseModal('account')">Add Account</button>
          <button class="tiny ghost" onclick="downloadExpensesPDF()"><i class="fa-solid fa-file-pdf"></i></button>
        </div>
      </div>
  ` : "";

  // Check screen width to determine layout
  const isDesktop = window.innerWidth > 768;
  
  if (isDesktop) {
    // Desktop layout: two columns
    const walletCardsHtml = accounts.map(expenseOverviewWalletCardHtml).join("");
    
    if (expenseSummaryCard) {
      container.innerHTML = `
        <div class="wallets-desktop-layout">
          <div class="summary-column">
            ${expenseSummaryCard}
          </div>
          <div class="wallets-column">
            <div class="wallets-grid">
              ${walletCardsHtml}
            </div>
          </div>
        </div>
      `;
    } else {
      // No summary card - show only wallet cards in full width
      container.innerHTML = `
        <div class="wallets-full-width">
          <div class="wallets-grid">
            ${walletCardsHtml}
          </div>
        </div>
      `;
    }
  } else {
    // Mobile layout: original simple grid
    container.innerHTML = expenseSummaryCard + accounts.map(expenseOverviewWalletCardHtml).join("");
  }
  ensureExpenseOverviewWalletDelegation();
  bindWalletLogoMenus(container);
  ensureExpenseWalletReorder(container, {
    itemSelector: ".summary.wallet-details-card[data-wallet-details]",
    getGroupId: el => el.dataset.walletDetails
  });
}

function ensureExpenseOverviewWalletDelegation(){
  const container = document.getElementById("expenseOverviewWallets");
  if (!container || container.dataset.walletDetailsDelegated === "1") return;
  container.dataset.walletDetailsDelegated = "1";

  const openFromCard = (card) => {
    const groupId = card?.dataset?.walletDetails;
    if (groupId) openWalletDetailsOverlay(groupId);
  };

  container.addEventListener("click", e => {
    if (container.classList.contains("expense-wallet-reordering")) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (e.target.closest("button, a, input, select, textarea, .overview-card-actions, .wallet-logo-menu-wrap")) return;
    const card = e.target.closest("[data-wallet-details]");
    if (!card || !container.contains(card)) return;
    openFromCard(card);
  });

  container.addEventListener("keydown", e => {
    if (e.key !== "Enter" && e.key !== " ") return;
    if (e.target.closest("button, a, input, select, textarea, .overview-card-actions, .wallet-logo-menu-wrap")) return;
    const card = e.target.closest("[data-wallet-details]");
    if (!card || !container.contains(card)) return;
    e.preventDefault();
    openFromCard(card);
  });
}

// Re-render the wallets only when the layout really changes (desktop <-> phone), 2026-11-12.
// Earlier every resize rebuilt every card and lost the logo menus and reordering.
let lastWalletsLayoutDesktop = null;
function updateWalletsLayoutOnResize() {
  const container = document.getElementById("expenseOverviewWallets");
  if (!container || !container.accounts) return;
  const isDesktop = window.innerWidth > 768;
  if (lastWalletsLayoutDesktop === null) lastWalletsLayoutDesktop = !!container.querySelector(".wallets-desktop-layout, .wallets-full-width");
  if (isDesktop === lastWalletsLayoutDesktop) return;
  lastWalletsLayoutDesktop = isDesktop;
  renderExpenseOverviewWallets();
}

function renderSearchResults(key){
  switch (key) {
    case "expenses":
      renderExpensesList();
      renderExpenseOverviewWallets();
      break;
    case "goods":
      renderInventoryList();
      break;
    case "installments":
      renderInstallmentPlans();
      break;
    case "given":
      renderLoanCards(els.givenList, "given", "given");
      break;
    case "received":
      renderLoanCards(els.receivedList, "given", "received");
      break;
    case "taken":
      renderLoanCards(els.takenList, "taken", "taken", {
        groupFilter: group => !group.rows.some(row => hasInstallmentTag(row.note) || hasGoodsTag(row.note) || hasExpenseAccountTag(row.note)) && group.person_name !== "SYSTEM"
      });
      break;
    case "returned":
      renderLoanCards(els.returnedList, "taken", "returned", {
        groupFilter: group => !group.rows.some(row => hasInstallmentTag(row.note) || hasGoodsTag(row.note) || hasExpenseAccountTag(row.note)) && group.person_name !== "SYSTEM"
      });
      break;
    default:
      renderAll();
  }
}
