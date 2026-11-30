/* Modularized from script.js lines 1855-4265 — auth/session through before write-queue. Load order must be preserved. */
function clearGuestStorageArtifacts(){
  GUEST_STORAGE_KEYS.forEach(key => {
    try { localStorage.removeItem(key); } catch {}
    try { sessionStorage.removeItem(key); } catch {}
  });
}

function resetGuestSessionData(){
  clearGuestStorageArtifacts();
  state.entries = [];
  state.recycleBin = [];
  state.notes = [];
  state.bitcoinWallets = [];
}

function loadGuestNotesFromStorage(){
  renderNotes();
}

function saveGuestNotesToStorage(){
  clearGuestStorageArtifacts();
}

function loadGuestBitcoinWalletsFromStorage(){
  renderBitcoinWallets();
  renderExistingAddressesDropdown();
}

function saveGuestBitcoinWalletsToStorage(){
  clearGuestStorageArtifacts();
}

function ensureGuestRestrictionOverlay(){
  let overlay = document.getElementById("guestRestrictionOverlay");
  if (overlay) return overlay;
  overlay = document.createElement("div");
  overlay.id = "guestRestrictionOverlay";
  overlay.className = "guest-restriction-overlay hide";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.innerHTML = `
    <div class="guest-restriction-dialog">
      <div class="guest-restriction-icon"><i class="fa-solid fa-lock"></i></div>
      <div class="guest-restriction-copy">
        <h3 id="guestRestrictionTitle">Full access required</h3>
        <p id="guestRestrictionMessage">This feature is not available in Guest Mode.</p>
        <a class="guest-restriction-contact" href="https://wa.me/923339004564" target="_blank" rel="noopener">
          <i class="fa-brands fa-whatsapp"></i>
          <span>To get full access contact +923339004564</span>
        </a>
      </div>
      <button class="btn primary guest-restriction-ok" type="button">OK</button>
    </div>
  `;
  const closeOverlay = () => {
    overlay.classList.add("hide");
    document.body.style.overflow = "";
  };
  overlay.querySelector(".guest-restriction-ok")?.addEventListener("click", closeOverlay);
  overlay.addEventListener("click", event => {
    if (event.target === overlay) closeOverlay();
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !overlay.classList.contains("hide")) closeOverlay();
  });
  document.body.appendChild(overlay);
  return overlay;
}

function showGuestRestrictionOverlay(kind = "feature"){
  const overlay = ensureGuestRestrictionOverlay();
  const title = overlay.querySelector("#guestRestrictionTitle");
  const message = overlay.querySelector("#guestRestrictionMessage");
  if (title) title.textContent = kind === "bitcoin" ? "Bitcoin is locked in Guest Mode" : "Full access required";
  if (message) {
    message.textContent = kind === "bitcoin"
      ? "Bitcoin wallet tools are not available in Guest Mode. Please use a full account to access this section."
      : "PDFs, statements, reports, invoices, receipts, CSV exports, and JSON exports are not available in Guest Mode.";
  }
  overlay.classList.remove("hide");
  document.body.style.overflow = "hidden";
  overlay.querySelector(".guest-restriction-ok")?.focus();
}

function isGuestRestrictedDownloadTarget(target){
  const control = target?.closest?.("button,a,label,[role='button']");
  if (!control) return false;
  if (control.closest("#iosDownloadOverlay, #androidDownloadOverlay")) return false;
  const restrictedIds = new Set([
    "downloadAllSectionsPdfBtn",
    "downloadAllDataJsonBtn",
    "downloadAllDataCsvBtn",
    "downloadGivenPdfBtn",
    "downloadReceivedPdfBtn",
    "downloadTakenPdfBtn",
    "downloadReturnedPdfBtn",
    "downloadExpensesPdfBtn",
    "inventoryCustomerStatementBtn"
  ]);
  if (control.id && restrictedIds.has(control.id)) return true;
  if (control.matches([
    ".soldReceiptBtn",
    ".invoiceDownloadBtn",
    ".inventoryOutstandingCustomerPdfBtn",
    ".inventoryOutstandingCustomerStatementBtn",
    ".inventoryCustomerInvoicePdfBtn",
    ".inventoryCustomerReceiptPdfBtn",
    ".expenseBtcTxPdfBtn",
    ".walletDownloadPdfBtn"
  ].join(","))) return true;
  if (control.dataset?.action === "pdf") return true;
  const probe = [
    control.id,
    control.className,
    control.getAttribute("onclick"),
    control.getAttribute("title"),
    control.getAttribute("aria-label"),
    control.textContent
  ].join(" ");
  return /\b(download|pdf|statement|report|receipt|csv|json)\b/i.test(probe);
}

function handleGuestRestrictedClick(event){
  if (!isGuestMode()) return;
  if (isGuestRestrictedDownloadTarget(event.target)) {
    event.preventDefault();
    event.stopImmediatePropagation();
    showGuestRestrictionOverlay("download");
  }
}

function getLoggedInUserDisplayName(){
  if (isGuestMode()) return "Guest User";
  const configuredName = String(fullConfigData?.Name || state.sessionUser?.display_name || "").trim();
  if (configuredName) return configuredName;
  const sessionUser = String(state.currentUsername || sessionStorage.getItem(SESSION_USERNAME_KEY) || "").trim();
  return sessionUser || "User";
}

function updateUserIdentityUi(){
  const displayName = getLoggedInUserDisplayName();
  if (els.accountMenuUserName) {
    els.accountMenuUserName.textContent = displayName;
  }
  if (els.accountMenuBtn) {
    els.accountMenuBtn.innerHTML = '<i class="fa-solid fa-user" aria-hidden="true"></i>';
    els.accountMenuBtn.title = displayName ? `Account: ${displayName}` : "Account";
    els.accountMenuBtn.setAttribute("aria-label", displayName ? `Account menu for ${displayName}` : "Account menu");
  }
}

function updateGuestModeUi(){
  updateAccessBanner();
  updateWeakPasswordBanner();
  updateUserIdentityUi();
  const guest = isGuestMode();
  const locked = state.trialLocked === true;
  const accountSettingsBtn = document.getElementById("accountSettingsBtn");
  const downloadAppBtn = document.getElementById("downloadAppBtn");
  if (accountSettingsBtn) {
    // Keep Account Settings available when locked so users can request renewal
    accountSettingsBtn.classList.toggle("hide", guest);
  }
  if (downloadAppBtn) downloadAppBtn.classList.toggle("hide", guest);
  document.getElementById("userBackupBtn")?.classList.toggle("hide", guest);
  const realLoginOnlyControls = [
    els.downloadAllSectionsPdfBtn,
    els.downloadAllDataJsonBtn,
    els.downloadAllDataCsvBtn,
    document.querySelector('label[for="importJsonInput"]'),
    els.importJsonInput,
    els.importCsvInput
  ].filter(Boolean);
  realLoginOnlyControls.forEach(control => {
    control.classList.toggle("hide", guest || locked);
    if ("disabled" in control) control.disabled = guest || locked;
    control.setAttribute("aria-disabled", (guest || locked) ? "true" : "false");
  });
  const bitcoinTab = document.querySelector('.tab[data-tab="bitcoin"]');
  if (bitcoinTab) {
    bitcoinTab.disabled = locked;
    bitcoinTab.classList.toggle("guest-disabled", locked);
    bitcoinTab.setAttribute("aria-disabled", locked ? "true" : "false");
  }
  btcUpdateGuestBitcoinUi();
  updateUploadButtonVisibility();
  updateConnectButtonVisibility();
  renderSecretPinMenu();
  applyPermissionGates();
}

function initFloatingCurrencyBackground(){
  const root = document.getElementById("pageCurrencyBg");
  if (!root) return;
  root.replaceChildren();
  // Background Bubbles & Animations switched off on this device: build nothing.
  if (document.documentElement.classList.contains("triplem-bg-off")) return;
  const specs = (window.TriplemCurrencyRegistry?.all?.() || []).map(currency => ({
    type: currency.code.toLowerCase(),
    cls: `float-currency-${currency.code.toLowerCase()}`,
    html: `<span class="symbol ${window.TriplemCurrencyRegistry?.fontClass?.(currency.code) || "currency-font-normal"}">${escapeHtml(currency.symbol)}</span>`
  }));
  if (!specs.length) return;
  const colorPools = {
    aed: ["rgba(36,87,214,", "rgba(99,140,235,", "rgba(55,105,200,", "rgba(130,160,240,"],
    sar: ["rgba(6,118,71,", "rgba(46,160,110,", "rgba(20,90,65,", "rgba(80,175,120,"],
    pkr: ["rgba(181,71,8,", "rgba(210,110,35,", "rgba(160,85,20,", "rgba(200,95,45,"],
    usd: ["rgba(34,197,94,", "rgba(74,222,128,", "rgba(22,163,74,", "rgba(134,239,172,"],
    btc: ["rgba(251,146,60,", "rgba(254,215,170,", "rgba(249,115,22,", "rgba(253,186,116,"]
  };
  const count = 16;
  for (let i = 0; i < count; i++){
    const spec = specs[i % specs.length];
    const el = document.createElement("span");
    el.className = `float-currency ${spec.cls}`;
    el.innerHTML = spec.html;
    el.style.left = `${5 + Math.random() * 90}%`;
    el.style.top = `${3 + Math.random() * 88}%`;
    const fsMin = 2.4;
    const fsMax = 9.5;
    el.style.fontSize = `${fsMin + Math.random() * (fsMax - fsMin)}rem`;
    const pool = colorPools[spec.type] || colorPools[["aed","sar","pkr","usd","btc"][i % 5]];
    const alpha = 0.055 + Math.random() * 0.055;
    el.style.color = `${pool[Math.floor(Math.random() * pool.length)]}${alpha})`;
    const dur = 24 + Math.random() * 32;
    el.style.animationDuration = `${dur}s`;
    el.style.animationDelay = `${-Math.random() * dur}s`;
    el.style.animationName = FLOAT_CURRENCY_PATHS[Math.floor(Math.random() * FLOAT_CURRENCY_PATHS.length)];
    root.appendChild(el);
  }
}

function escapeHtml(str){
  return String(str ?? "").replace(/[&<>"']/g, m => ({
    "&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"
  }[m]));
}

function todayISO(){
  return new Date().toISOString().slice(0,10);
}

function displayDate(value){
  if (!value) return "—";
  const str = String(value);
  if (str.length >= 10) {
    const yyyy = str.slice(0, 4);
    const mm = str.slice(5, 7);
    const dd = str.slice(8, 10);
    if (yyyy && mm && dd && yyyy.length === 4) {
      return `${dd}/${mm}/${yyyy}`;
    }
  }
  return str;
}

function dateStamp(value){
  return TripleMLoanMath.dateStamp(value);
}

/** Strip Excel formula wrappers like ="2024-03-15" or ='2024-03-15' from CSV cells. */
function unwrapCsvDateCell(value){
  let raw = String(value || "").trim();
  if (!raw) return "";
  const formula = raw.match(/^=\s*"([0-9./\-]+)"\s*$/);
  if (formula) raw = formula[1];
  const formula2 = raw.match(/^=\s*'([0-9./\-]+)'\s*$/);
  if (formula2) raw = formula2[1];
  if (raw.startsWith("'")) raw = raw.slice(1);
  return raw.trim();
}

/**
 * Normalize any common date string to YYYY-MM-DD for DB/CSV.
 * Slash dates: if one side > 12, that side is the day.
 * Ambiguous (both ≤ 12): treat as mm/dd/yyyy (Excel US CSV re-exports).
 */
function normalizeDateForDb(value){
  let raw = unwrapCsvDateCell(value);
  if (!raw) return null;

  // Take date part only if datetime
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
    return raw.slice(0, 10);
  }
  const spaceIdx = raw.search(/[\sT]/);
  if (spaceIdx > 0) raw = raw.slice(0, spaceIdx);

  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;

  const slashMatch = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (slashMatch){
    const a = Number(slashMatch[1]);
    const b = Number(slashMatch[2]);
    const yyyy = slashMatch[3];
    let mm;
    let dd;
    if (a > 12 && b <= 12) {
      // dd/mm/yyyy
      dd = a;
      mm = b;
    } else if (b > 12 && a <= 12) {
      // mm/dd/yyyy
      mm = a;
      dd = b;
    } else {
      // Ambiguous — Excel (US) CSV typically writes mm/dd/yyyy
      mm = a;
      dd = b;
    }
    if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
    return `${yyyy}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
  }

  const dashMatch = raw.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
  if (dashMatch){
    const a = Number(dashMatch[1]);
    const b = Number(dashMatch[2]);
    const yyyy = dashMatch[3];
    let mm;
    let dd;
    if (a > 12 && b <= 12) {
      dd = a;
      mm = b;
    } else if (b > 12 && a <= 12) {
      mm = a;
      dd = b;
    } else {
      mm = a;
      dd = b;
    }
    if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
    return `${yyyy}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
  }

  const dotMatch = raw.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (dotMatch){
    // European style: dd.mm.yyyy
    const dd = Number(dotMatch[1]);
    const mm = Number(dotMatch[2]);
    const yyyy = dotMatch[3];
    if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
    return `${yyyy}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
  }

  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) {
    // Avoid UTC day-shift for local date-only strings already handled above
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, "0");
    const d = String(parsed.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  return null;
}

/** Always write ISO YYYY-MM-DD in CSV (Excel-safe formula keeps it from locale conversion). */
function formatCsvDate(value){
  const iso = normalizeDateForDb(value);
  if (!iso) return "";
  // Pre-escaped CSV cell: Excel stores text ISO instead of locale mm/dd or dd/mm
  return `"=""${iso}"""`;
}

function entrySignature(entry){
  const person = String(entry.person_name || "").trim().toLowerCase();
  const notes = String(entry.notes || "").trim().toLowerCase();
  const principal = entry.principal_amount == null || entry.principal_amount === "" ? "" : Number(entry.principal_amount).toFixed(2);
  const action = entry.action_amount == null || entry.action_amount === "" ? "" : Number(entry.action_amount).toFixed(2);
  const loanDate = normalizeDateForDb(entry.loan_date) || "";
  const actionDate = normalizeDateForDb(entry.action_date) || "";
  return [
    String(entry.group_id || "").trim().toLowerCase(),
    String(entry.direction || "").trim().toLowerCase(),
    String(entry.entry_kind || "").trim().toLowerCase(),
    person,
    String(entry.currency || "").trim().toUpperCase(),
    principal,
    action,
    loanDate,
    actionDate,
    notes
  ].join("|");
}

function isEntryInRecycleBin(entryId) {
  return state.recycleBin.some(item => item.id === entryId);
}

function getActiveEntries() {
  const allowedCurrencies = getAllowedCurrencies();
  return state.entries.filter(entry => {
    if (isPageCurrencyPreferenceRow(entry) || isSecretPinPreferenceRow(entry) || isTaxSettingsPreferenceRow(entry)) {
      return false;
    }

    // Filter out recycle bin and deleted entries
    if (isEntryInRecycleBin(entry.id) || hasDeletedTag(entry.notes)) {
      return false;
    }
    
    // Filter out entries with currencies not in allowed list
    if (entry.currency && !allowedCurrencies.includes(normalizeCurrencyCode(entry.currency))) {
      return false;
    }

    if (!entryMatchesPageCurrency(entry)) {
      return false;
    }
    
    return true;
  });
}

function addToRecycleBin(entry) {
  const deletedItem = {
    ...entry,
    deletedAt: new Date().toISOString(),
    originalSection: getEntrySection(entry)
  };
  state.recycleBin.push(deletedItem);
  saveRecycleBinToStorage();
}

function getEntrySection(entry) {
  if (hasExpenseAccountTag(entry.notes)) return 'expenses';
  if (hasGoodsTag(entry.notes)) return 'goods';
  if (entry.direction === 'given') return 'given';
  if (entry.direction === 'taken') return 'taken';
  return 'unknown';
}

function saveRecycleBinToStorage() {
  if (isGuestMode()) {
    clearGuestStorageArtifacts();
    return;
  }
  try {
    localStorage.setItem(recycleBinStorageKey(), JSON.stringify(state.recycleBin));
  } catch (e) {
    console.error('Failed to save recycle bin to storage:', e);
  }
}

function loadRecycleBinFromStorage() {
  if (isGuestMode()) {
    state.recycleBin = [];
    return;
  }
  try {
    const stored = localStorage.getItem(recycleBinStorageKey());
    if (stored) {
      state.recycleBin = JSON.parse(stored);
    } else {
      state.recycleBin = [];
    }
  } catch (e) {
    console.error('Failed to load recycle bin from storage:', e);
    state.recycleBin = [];
  }
}

function getVisibleRecycleBinItems() {
  return state.recycleBin.filter(item => entryMatchesPageCurrency(item));
}

async function restoreFromRecycleBin(entryId) {
  const recycleIndex = state.recycleBin.findIndex(item => item.id === entryId);
  if (recycleIndex === -1) return;
  const deletedItem = state.recycleBin[recycleIndex];

  if (!isBackupMode() && window.ExpenseAudit && ExpenseAudit.isAuditableRecycleItem(deletedItem)) {
    const ids = ExpenseAudit.relatedRecycleIds(deletedItem);
    const recycleRows = state.recycleBin.filter(item => ids.includes(String(item.id || "")));
    try {
      await ExpenseAudit.restoreIds(ids);
      const restoreTasks = recycleRows.map(item => {
        const updatedNotes = removeDeletedTag(item?.notes || "");
        return supabase(`${CONFIG.table}?id=eq.${encodeURIComponent(item.id)}`, {
          method: "PATCH",
          body: JSON.stringify({ notes: updatedNotes })
        }).catch(err => console.warn("Restore ledger entry skipped/failed.", err));
      });
      await Promise.all(restoreTasks);
      const idSet = new Set(ids);
      state.recycleBin = state.recycleBin.filter(item => !idSet.has(String(item.id || "")));
      state.entries = state.entries.filter(row => !idSet.has(String(row.id || "")));
      saveRecycleBinToStorage();
      await ExpenseAudit.refreshAfterLifecycle();
      if (typeof invalidateDashboardSummary === "function") invalidateDashboardSummary({ refreshIfVisible: true });
      renderAll();
      renderRecycleBinDropdown();
      return;
    } catch (err) {
      alert(err?.message || "This transaction could not be restored.");
      renderRecycleBinDropdown();
      return;
    }
  }

  // Legacy/non-Expenses restore path remains unchanged.
  state.recycleBin.splice(recycleIndex, 1);
  saveRecycleBinToStorage();
  if (isBackupMode()) {
    const { deletedAt, originalSection, ...restoredEntry } = deletedItem;
    state.entries.push(restoredEntry);
    refreshBackupView();
    renderAll();
  } else {
    const updatedNotes = removeDeletedTag(deletedItem?.notes || "");
    const { deletedAt, originalSection, ...restoredEntryBase } = deletedItem;
    const restoredEntry = { ...restoredEntryBase, notes: updatedNotes, is_deleted: false };
    state.entries.unshift(restoredEntry);
    const restoreTasks = [];
    if (window.DomainLedger) {
      restoreTasks.push(DomainLedger.restoreDomainEntry(restoredEntry).catch(err => console.warn("Restore domain entry skipped/failed.", err)));
    }
    restoreTasks.push(supabase(`${CONFIG.table}?id=eq.${encodeURIComponent(entryId)}`, {
      method: "PATCH", body: JSON.stringify({ notes: updatedNotes })
    }).catch(err => console.warn("Restore ledger entry skipped/failed.", err)));
    Promise.all(restoreTasks).finally(() => {
      if (typeof invalidateDashboardSummary === "function") invalidateDashboardSummary({ refreshIfVisible: true });
      renderAll(); renderExpensesList();
    });
  }
  renderRecycleBinDropdown();
}

async function permanentDeleteFromRecycleBin(entryId) {
  const recycleIndex = state.recycleBin.findIndex(item => item.id === entryId);
  if (recycleIndex === -1) return;
  const deletedItem = state.recycleBin[recycleIndex];
  const isExpenseAuditItem = !isBackupMode() && window.ExpenseAudit && ExpenseAudit.isAuditableRecycleItem(deletedItem);
  const prompt = isExpenseAuditItem
    ? "Permanently remove this transaction from the recycle bin? It will remain as a locked audit record and can never be restored."
    : "Permanently delete this item? This action cannot be undone.";
  if (!(await appConfirmDelete(prompt, {
    title: isExpenseAuditItem ? "Permanently remove transaction?" : "Delete permanently?",
    confirmLabel: isExpenseAuditItem ? "Remove permanently" : "Delete permanently",
    note: isExpenseAuditItem ? "Financial history will be preserved as an immutable permanently deleted record." : "This item will be removed permanently and cannot be restored."
  }))) return;

  if (isExpenseAuditItem) {
    const ids = ExpenseAudit.relatedRecycleIds(deletedItem);
    try {
      await ExpenseAudit.archiveIds(ids);
      const idSet = new Set(ids);
      state.recycleBin = state.recycleBin.filter(item => !idSet.has(String(item.id || "")));
      saveRecycleBinToStorage();
      await ExpenseAudit.refreshAfterLifecycle();
      renderRecycleBinDropdown();
      return;
    } catch (err) {
      alert(err?.message || "The transaction could not be permanently archived.");
      renderRecycleBinDropdown();
      return;
    }
  }

  state.recycleBin.splice(recycleIndex, 1);
  saveRecycleBinToStorage();
  if (!isBackupMode()) {
    if (window.DomainLedger) await DomainLedger.hardDeleteDomainEntry(deletedItem).catch(err => console.warn("Permanent domain delete skipped/failed.", err));
    await supabase(`${CONFIG.table}?id=eq.${encodeURIComponent(entryId)}`, { method: "DELETE" }).catch(err => console.warn("Permanent ledger delete skipped/failed.", err));
  }
  renderRecycleBinDropdown();
}

async function emptyRecycleBin() {
  const items = getVisibleRecycleBinItems();
  if (!items.length) return;
  if (!(await appConfirmDelete(`Permanently remove all ${items.length} item${items.length === 1 ? "" : "s"} in the recycle bin? This action cannot be undone.`, {
    title: "Empty recycle bin?", confirmLabel: "Remove all permanently",
    note: "Expense transactions will be retained only as locked audit records; other item types keep their existing permanent-delete behavior."
  }))) return;

  const emptyBtn = document.getElementById('emptyRecycleBinBtn');
  if (emptyBtn) emptyBtn.disabled = true;
  try {
    if (!isBackupMode()) {
      const expenseIds = new Set();
      for (const item of items) {
        if (window.ExpenseAudit && ExpenseAudit.isAuditableRecycleItem(item)) {
          ExpenseAudit.relatedRecycleIds(item).forEach(id => expenseIds.add(String(id)));
        }
      }
      if (expenseIds.size) await ExpenseAudit.archiveIds([...expenseIds]);

      for (const item of items) {
        if (!item?.id || expenseIds.has(String(item.id))) continue;
        if (window.DomainLedger) await DomainLedger.hardDeleteDomainEntry(item).catch(err => console.warn("Empty-bin domain delete skipped/failed.", err));
        await supabase(`${CONFIG.table}?id=eq.${encodeURIComponent(item.id)}`, { method: "DELETE" }).catch(err => console.warn("Empty-bin ledger delete skipped/failed.", err));
      }
      if (expenseIds.size && window.ExpenseAudit) await ExpenseAudit.refreshAfterLifecycle();
      else await loadEntriesFromSupabase();
    }

    const visibleIds = new Set(items.map(item => String(item.id || "")).filter(Boolean));
    if (!isBackupMode() && window.ExpenseAudit) {
      for (const item of items) {
        if (ExpenseAudit.isAuditableRecycleItem(item)) ExpenseAudit.relatedRecycleIds(item).forEach(id => visibleIds.add(String(id)));
      }
    }
    state.recycleBin = state.recycleBin.filter(item => !visibleIds.has(String(item.id || "")));
    saveRecycleBinToStorage();
    if (isBackupMode()) refreshBackupView();
    renderRecycleBinDropdown();
  } catch (err) {
    alert(`Failed to empty recycle bin: ${err.message || err}`);
    renderRecycleBinDropdown();
  } finally {
    if (emptyBtn) emptyBtn.disabled = getVisibleRecycleBinItems().length === 0;
  }
}

function renderRecycleBinDropdown() {
  // Always update the count badge first, even if dropdown doesn't exist yet
  const visibleItems = getVisibleRecycleBinItems();
  const countBadge = document.getElementById('recycleBinCount');
  if (countBadge) {
    countBadge.textContent = visibleItems.length;
    countBadge.style.display = visibleItems.length > 0 ? 'inline' : 'none';
  }

  const emptyBtn = document.getElementById('emptyRecycleBinBtn');
  if (emptyBtn) {
    emptyBtn.disabled = visibleItems.length === 0;
    emptyBtn.onclick = () => emptyRecycleBin();
  }

  let dropdown = document.getElementById('recycleBinDropdown');
  if (!dropdown) return;

  const itemsContainer = dropdown.querySelector('.recycle-bin-items');
  if (!itemsContainer) return;

  const items = visibleItems;
  
  if (items.length === 0) {
    itemsContainer.innerHTML = '<div class="recycle-bin-empty">Recycle bin is empty</div>';
    return;
  }

  itemsContainer.innerHTML = items.map(item => {
    const section = item.originalSection || 'unknown';
    const name = item.person_name || 'Unknown';
    const amount = item.principal_amount || item.action_amount || 0;
    const currency = item.currency || '';
    const date = displayDate(item.loan_date || item.action_date);
    
    return `
      <div class="recycle-bin-item">
        <div class="recycle-bin-item-info">
          <span class="recycle-bin-item-section">${escapeHtml(section)}</span>
          <span class="recycle-bin-item-name">${escapeHtml(name)}</span>
          <span class="recycle-bin-item-amount">${money(amount, currency)}</span>
          <span class="recycle-bin-item-date">${escapeHtml(date)}</span>
        </div>
        <div class="recycle-bin-item-actions">
          <button class="recycle-bin-restore-btn" data-id="${escapeHtml(item.id)}" title="Restore">
            <i class="fa-solid fa-rotate-left"></i>
          </button>
          <button class="recycle-bin-delete-btn" data-id="${escapeHtml(item.id)}" title="Permanently Delete">
            <i class="fa-solid fa-trash"></i>
          </button>
        </div>
      </div>
    `;
  }).join('');

  // Add event listeners
  itemsContainer.querySelectorAll('.recycle-bin-restore-btn').forEach(btn => {
    btn.addEventListener('click', () => restoreFromRecycleBin(btn.dataset.id));
  });
  
  itemsContainer.querySelectorAll('.recycle-bin-delete-btn').forEach(btn => {
    btn.addEventListener('click', () => permanentDeleteFromRecycleBin(btn.dataset.id));
  });
}

function renderPageCurrencySelector() {
  const selected = getPageCurrencySelection();
  const selectedCurrencies = getSelectedPageCurrencies();
  const selectedSet = new Set(selectedCurrencies);
  const isAllSelected = isPageCurrencyAll();
  const labelText = isAllSelected ? PAGE_CURRENCY_DEFAULT : selectedCurrencies.join("+");
  if (els.pageCurrencyLabel) {
    els.pageCurrencyLabel.innerHTML = isAllSelected
      ? PAGE_CURRENCY_DEFAULT
      : selectedCurrencies.map(currency => currencySymbolHtml(currency)).join("");
  }
  if (els.pageCurrencyBtn) {
    els.pageCurrencyBtn.title = `Page Currency: ${labelText}`;
    els.pageCurrencyBtn.setAttribute("aria-label", `Page Currency: ${labelText}`);
  }
  if (!els.pageCurrencyDropdown) return;

  const menuOptions = getPageCurrencyMenuOptions();
  els.pageCurrencyDropdown.innerHTML = menuOptions.map(currency => {
    const isAll = currency === PAGE_CURRENCY_DEFAULT;
    const active = isAll ? isAllSelected : !isAllSelected && selectedSet.has(currency);
    const symbol = isAll ? "ALL" : currencySymbolHtml(currency);
    const label = isAll ? "All currencies" : currency;
    return `
      <button class="menu-item page-currency-option${active ? " active" : ""}" type="button" data-page-currency="${escapeHtml(currency)}" aria-pressed="${active ? "true" : "false"}">
        <span class="page-currency-option-main">
          <span class="page-currency-option-symbol">${symbol}</span>
          <span>${escapeHtml(label)}</span>
        </span>
        <span class="page-currency-option-check">${active ? '<i class="fa-solid fa-check"></i>' : ""}</span>
      </button>
    `;
  }).join("");

  els.pageCurrencyDropdown.querySelectorAll("[data-page-currency]").forEach(btn => {
    btn.addEventListener("click", e => {
      e.preventDefault();
      e.stopPropagation();
      setPageCurrencySelection(btn.dataset.pageCurrency).catch(err => alert(err.message || err));
    });
  });
}

function ensureTaxSettingsModal() {
  let modal = document.getElementById("taxSettingsModal");
  if (modal) return modal;
  modal = document.createElement("div");
  modal.id = "taxSettingsModal";
  modal.className = "modal hide";
  modal.setAttribute("aria-hidden", "true");
  modal.innerHTML = `
    <div class="modal-backdrop" data-close-modal="taxSettingsModal"></div>
    <div class="modal-dialog">
      <div class="modal-head">
        <div>
          <h3>VAT Settings</h3>
          <p>Default VAT rates for new records. Existing invoices keep their saved VAT.</p>
        </div>
        <button class="icon-btn ghost" type="button" data-close-modal="taxSettingsModal" aria-label="Close">✕</button>
      </div>
      <div class="modal-body">
        <form id="taxSettingsForm">
          <div class="vat-settings-body"></div>
          <div class="field w12 modal-footer" style="margin-top:14px;">
            <button class="btn ghost" type="button" data-close-modal="taxSettingsModal">Cancel</button>
            <button class="btn primary" type="submit">Save VAT Settings</button>
          </div>
        </form>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  modal.querySelectorAll("[data-close-modal]").forEach(btn => btn.addEventListener("click", () => closeModal("taxSettingsModal")));
  modal.querySelector("#taxSettingsForm")?.addEventListener("submit", async e => {
    e.preventDefault();
    await saveTaxSettingsFromModal();
  });
  return modal;
}

function openTaxSettingsModal() {
  const modal = ensureTaxSettingsModal();
  const body = modal.querySelector(".vat-settings-body");
  const settings = cloneTaxSettings(state.taxSettings);
  body.innerHTML = SUPPORTED_CURRENCIES.map(currency => {
    const row = settings[currency] || DEFAULT_TAX_SETTINGS[currency];
    return `
      <div class="vat-settings-row" data-vat-currency="${currency}">
        <span class="vat-settings-currency">${currency}</span>
        <input class="input" name="tax_rate_${currency}" type="number" min="0" max="100" step="0.01" value="${escapeHtml(trimInventoryNumber(row.rate, 2))}" aria-label="${currency} VAT rate" />
        <select class="select" name="tax_mode_${currency}" aria-label="${currency} VAT treatment">
          <option value="ADD" ${normalizeTaxMode(row.mode) === TAX_MODE_ADD ? "selected" : ""}>Add VAT to total</option>
          <option value="INCLUDE" ${normalizeTaxMode(row.mode) === TAX_MODE_INCLUDE ? "selected" : ""}>VAT included in total</option>
        </select>
      </div>
    `;
  }).join("");
  modal.classList.remove("hide");
  modal.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
}

async function saveTaxSettingsFromModal() {
  const modal = ensureTaxSettingsModal();
  const form = modal.querySelector("#taxSettingsForm");
  const fd = new FormData(form);
  const next = {};
  SUPPORTED_CURRENCIES.forEach(currency => {
    next[currency] = {
      rate: normalizeTaxRate(fd.get(`tax_rate_${currency}`)),
      mode: normalizeTaxMode(fd.get(`tax_mode_${currency}`))
    };
  });
  try {
    state.taxSettingsSaving = true;
    await saveTaxSettingsPreferenceToDatabase(next);
    closeModal("taxSettingsModal");
    syncGoodsPurchaseTaxDefaults(true);
    syncExpenseTaxDefaults(true);
    renderAll();
  } catch (err) {
    alert(err.message || err);
  } finally {
    state.taxSettingsSaving = false;
  }
}

function syncSectionCurrencyFiltersWithPage() {
  const isAllSelected = isPageCurrencyAll();
  const scopedCurrencies = new Set(getPageScopedCurrencies());
  const forcedSingleCurrency = !isAllSelected && scopedCurrencies.size === 1 ? [...scopedCurrencies][0] : "";
  Object.keys(state.currencyFilter).forEach(key => {
    const current = state.currencyFilter[key] || "All";
    if (forcedSingleCurrency) {
      state.currencyFilter[key] = forcedSingleCurrency;
    } else if (!isAllSelected && scopedCurrencies.size > 1) {
      state.currencyFilter[key] = "All";
    } else if (current !== "All" && !scopedCurrencies.has(normalizeCurrencyCode(current))) {
      state.currencyFilter[key] = "All";
    }
  });
  document.querySelectorAll(".currency-radio").forEach(radio => {
    const filterKey = radio.dataset.currencyFilter;
    const value = radio.value;
    const label = document.querySelector(`label[for="${radio.id}"]`);
    const visible = value === "All"
      ? (isAllSelected || scopedCurrencies.size > 1)
      : scopedCurrencies.has(normalizeCurrencyCode(value));
    radio.style.display = visible ? "" : "none";
    radio.disabled = !visible;
    if (label) label.style.display = visible ? "" : "none";
    radio.checked = (state.currencyFilter[filterKey] || "All") === value;
  });
  document.querySelectorAll(".currency-filter-select").forEach(select => {
    const filterKey = select.dataset.currencyFilter;
    Array.from(select.options).forEach(option => {
      const value = option.value;
      const visible = value === "All"
        ? (isAllSelected || scopedCurrencies.size > 1)
        : scopedCurrencies.has(normalizeCurrencyCode(value));
      option.hidden = !visible;
      option.disabled = !visible;
    });
    const desired = state.currencyFilter[filterKey] || "All";
    const match = Array.from(select.options).find(opt => !opt.disabled && opt.value === desired);
    select.value = match ? desired : "All";
    state.currencyFilter[filterKey] = select.value || "All";
  });


}

function applyPageCurrencySelection(currency) {
  const next = normalizePageCurrencySelection(currency);
  state.pageCurrency = next;
  const selectedCurrencies = getSelectedPageCurrencies();
  if (!isPageCurrencyAll() && selectedCurrencies.length) {
    if (!selectedCurrencies.includes(state.lastCurrency)) {
      state.lastCurrency = selectedCurrencies[0];
    }
  } else {
    const allowedCurrencies = getAllowedCurrencies();
    if (allowedCurrencies.length && !allowedCurrencies.includes(state.lastCurrency)) {
      state.lastCurrency = allowedCurrencies[0];
    }
  }
  syncSectionCurrencyFiltersWithPage();
  updateCurrencySelectElements();
  renderPageCurrencySelector();
}

async function loadPageCurrencyPreferenceFromDatabase() {
  state.pageCurrencyPreferenceId = null;
  if (!runtimeConfig?.supabaseUrl || !runtimeConfig?.supabaseKey) {
    applyPageCurrencySelection(PAGE_CURRENCY_DEFAULT);
    return;
  }

  try {
    const rows = await supabase(systemPreferenceQuery(PAGE_CURRENCY_META_TAG));
    const preferenceRow = preferenceRowsForCurrentUser(rows).find(isPageCurrencyPreferenceRow);
    if (preferenceRow) {
      state.pageCurrencyPreferenceId = preferenceRow.id || null;
      applyPageCurrencySelection(pageCurrencyFromMetaNotes(preferenceRow.notes) || PAGE_CURRENCY_DEFAULT);
    } else {
      applyPageCurrencySelection(PAGE_CURRENCY_DEFAULT);
    }
  } catch (err) {
    console.warn("Page currency preference could not be loaded.", err);
    applyPageCurrencySelection(PAGE_CURRENCY_DEFAULT);
  }
}

async function savePageCurrencyPreferenceToDatabase(currency) {
  if (!runtimeConfig?.supabaseUrl || !runtimeConfig?.supabaseKey) return;
  const selected = normalizePageCurrencySelection(currency);
  const today = todayISO();
  const notes = buildPageCurrencyPreferenceNotes(selected);
  const selectedCurrencies = normalizePageCurrencyList(selected);
  const rowCurrency = selected === PAGE_CURRENCY_DEFAULT ? "AED" : (selectedCurrencies[0] || "AED");

  let preferenceId = state.pageCurrencyPreferenceId;
  if (!preferenceId) {
    const rows = await supabase(systemPreferenceQuery(PAGE_CURRENCY_META_TAG));
    const preferenceRow = preferenceRowsForCurrentUser(rows).find(isPageCurrencyPreferenceRow);
    preferenceId = preferenceRow?.id || null;
    state.pageCurrencyPreferenceId = preferenceId;
  }

  if (preferenceId) {
    await supabase(`${CONFIG.table}?id=eq.${encodeURIComponent(preferenceId)}`, {
      method: "PATCH",
      body: JSON.stringify({ currency: rowCurrency, notes })
    });
    return;
  }

  const rowId = crypto.randomUUID();
  const payload = {
    id: rowId,
    group_id: rowId,
    direction: "taken",
    entry_kind: "principal",
    person_name: "SYSTEM",
    currency: rowCurrency,
    principal_amount: 0,
    action_amount: null,
    loan_date: today,
    action_date: null,
    notes,
    created_at: new Date().toISOString()
  };
  const result = await supabase(CONFIG.table, { method: "POST", body: JSON.stringify(payload) });
  state.pageCurrencyPreferenceId = Array.isArray(result) && result[0]?.id ? result[0].id : rowId;
}

async function setPageCurrencySelection(currency) {
  const allowed = new Set(getAllowedCurrencies());
  const chosenRaw = normalizePageCurrencySelection(currency);
  // Ignore taps on currencies the user is not allowed to use
  if (chosenRaw !== PAGE_CURRENCY_DEFAULT && !allowed.has(chosenRaw)) {
    renderPageCurrencySelector();
    return;
  }
  const chosen = chosenRaw;
  let selected = chosen;
  if (chosen !== PAGE_CURRENCY_DEFAULT) {
    const current = isPageCurrencyAll() ? [] : normalizePageCurrencyList(state.pageCurrency);
    const nextSet = new Set(current.filter(c => allowed.has(c)));
    if (nextSet.has(chosen)) {
      nextSet.delete(chosen);
    } else {
      nextSet.add(chosen);
    }
    selected = nextSet.size ? [...nextSet].join(",") : PAGE_CURRENCY_DEFAULT;
  }
  applyPageCurrencySelection(selected);
  if (chosen === PAGE_CURRENCY_DEFAULT) {
    document.querySelectorAll(".menu-dropdown.open").forEach(panel => panel.classList.remove("open"));
    document.querySelectorAll(".menu-trigger[aria-expanded='true']").forEach(trigger => trigger.setAttribute("aria-expanded", "false"));
  }

  try {
    state.pageCurrencySaving = true;
    await savePageCurrencyPreferenceToDatabase(selected);
    if (isBackupMode()) {
      renderAll();
    } else {
      resetLazyDataState({ clearEntries: true });
      state.dataSource = "supabase";
      await ensureTabDataLoaded(getActiveTabKey(), { force: true });
      state.bitcoinWalletsLoaded = false;
      if (getActiveTabKey() === "bitcoin") {
        await loadBitcoinWalletsFromDatabase({ force: true });
      }
    }
  } finally {
    state.pageCurrencySaving = false;
    renderPageCurrencySelector();
    renderRecycleBinDropdown();
  }
}

function validateSecretPinValue(pin) {
  return /^(\d{4}|\d{6})$/.test(String(pin || "").trim());
}

async function hashSecretPin(pin) {
  if (!window.crypto?.subtle) {
    throw new Error("Secure Smart Pin storage is not available in this browser.");
  }
  const username = String(state.currentUsername || sessionStorage.getItem(SESSION_USERNAME_KEY) || "user").trim().toLowerCase();
  const text = `${SECRET_PIN_HASH_CONTEXT}:${username}:${String(pin || "").trim()}`;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return bytesToHex(new Uint8Array(digest));
}

function formatSmartPinErrorMessage(err) {
  const msg = String(err?.message || err || "").trim();
  if (!msg) return "Smart Pin is incorrect.";
  return msg.replace(/^.*?:\s*/, "").trim() || msg;
}

/**
 * Server-authoritative Smart PIN verify (progressive lockout).
 * Returns true on success; throws Error with err.smartPinResult for lock UI.
 */
async function verifySecretPin(pin) {
  if (!state.secretPinHash) return true;
  if (!validateSecretPinValue(pin)) {
    throw new Error("Smart Pin must be exactly 4 or 6 digits.");
  }
  if (!runtimeConfig?.supabaseUrl || !runtimeConfig?.supabaseKey) {
    try {
      const local = await hashSecretPin(pin);
      if (/^[a-f0-9]{64}$/.test(String(state.secretPinHash || "")) && local === state.secretPinHash) {
        return true;
      }
    } catch (_) { /* ignore */ }
    throw new Error("Database is not connected. Smart Pin cannot be verified.");
  }
  try {
    const result = unwrapRpcJson(await supabaseRpc("app_verify_smart_pin", { p_pin: String(pin).trim() })) || {};
    if (result.ok === true || result.ok === "true") return true;

    const err = new Error(String(result.message || "Smart Pin is incorrect.").trim());
    err.smartPinResult = result;
    throw err;
  } catch (err) {
    if (err?.smartPinResult) throw err;
    const msg = formatSmartPinErrorMessage(err);
    const lower = msg.toLowerCase();
    if (lower.includes("could not find the function") || lower.includes("pgrst202") || lower.includes("404")) {
      const local = await hashSecretPin(pin);
      if (/^[a-f0-9]{64}$/.test(String(state.secretPinHash || "")) && local === state.secretPinHash) {
        return true;
      }
      throw new Error("Smart Pin is incorrect.");
    }
    // Promote lockout messages into structured payload so overlay can switch.
    const inferred = inferSmartPinLockFromMessage(msg);
    if (inferred) {
      const lockErr = new Error(msg);
      lockErr.smartPinResult = inferred;
      throw lockErr;
    }
    throw new Error(msg);
  }
}

function inferSmartPinLockFromMessage(message) {
  const msg = String(message || "");
  if (!msg) return null;
  if (/temporarily disabled|contact admin|whatsapp|restore your access/i.test(msg)) {
    return {
      ok: false,
      locked: false,
      temp_disabled: true,
      message: msg
    };
  }
  const minsMatch = msg.match(/locked for\s+(\d+)\s*minute/i);
  if (minsMatch || /too many incorrect|access locked|smart pin locked/i.test(msg)) {
    const mins = Math.max(1, Number(minsMatch?.[1] || 3));
    return {
      ok: false,
      locked: true,
      temp_disabled: false,
      lock_minutes: mins,
      retry_after_seconds: mins * 60,
      message: msg
    };
  }
  return null;
}

function renderSecretPinMenu() {
  // Smart PIN management now lives inside Account Settings > Account Security.
  // Keep these legacy menu nodes hidden so older bindings remain harmless.
  if (els.secretPinBtn) els.secretPinBtn.classList.add("hide");
  if (els.deleteSmartPinBtn) els.deleteSmartPinBtn.classList.add("hide");
  if (isGuestMode()) {
    if (els.companyTeamBtn) els.companyTeamBtn.classList.add("hide");
    return;
  }
  if (els.companyTeamBtn) {
    const showTeam = isTeamOwnerAccount() || canManageCompanyTeam();
    els.companyTeamBtn.classList.toggle("hide", !showTeam);
    if (showTeam) els.companyTeamBtn.innerHTML = `<i class="fa-solid fa-users"></i> Company Team`;
  }
}

async function loadSecretPinPreferenceFromDatabase() {
  state.secretPinPreferenceId = null;
  state.secretPinHash = "";
  state.secretPinVerified = false;
  state.smartPinLockStatus = null;
  if (!runtimeConfig?.supabaseUrl || !runtimeConfig?.supabaseKey) {
    renderSecretPinMenu();
    return;
  }

  try {
    // Primary: server status (enabled + lockout). Hash is no longer returned after migration 085.
    const status = unwrapRpcJson(await supabaseRpc("app_get_smart_pin_status", {}));
    state.smartPinLockStatus = typeof normalizeSmartPinLockStatus === "function"
      ? normalizeSmartPinLockStatus(status)
      : (status || null);
    const enabled = !!status?.enabled;
    const hash = String(status?.smart_pin_hash || "").trim().toLowerCase();
    if (enabled || (hash && /^[a-f0-9]{64}$/.test(hash))) {
      // Sentinel only — verify goes through app_verify_smart_pin (no retrievable PIN on device).
      state.secretPinHash = (hash && /^[a-f0-9]{64}$/.test(hash)) ? hash : "enabled";
      if (state.sessionUser) {
        state.sessionUser.smart_pin_hash = state.secretPinHash === "enabled" ? "1" : state.secretPinHash;
        state.sessionUser.smart_pin_enabled = true;
      }
      renderSecretPinMenu();
      return;
    }

    // Legacy fallback: SYSTEM preference row in the ledger (pre-migration 006)
    const rows = await supabase(systemPreferenceQuery([SECRET_PIN_HASH_TAG, SMART_PIN_DISABLED_META_TAG]));
    const pinRow = preferenceRowsForCurrentUser(rows).find(row =>
      isSecretPinPreferenceRow(row) && !!secretPinHashFromMetaNotes(row.notes)
    );
    if (pinRow) {
      const legacyHash = secretPinHashFromMetaNotes(pinRow.notes);
      state.secretPinPreferenceId = pinRow.id || null;
      state.secretPinHash = legacyHash;
      if (legacyHash && state.sessionUser) {
        state.sessionUser.smart_pin_hash = legacyHash;
      }
    }
  } catch (err) {
    console.warn("Smart Pin preference could not be loaded.", err);
  }
  renderSecretPinMenu();
}

/** Fetch authoritative Smart PIN lockout status (works across refresh / devices). */
async function syncSmartPinLockStatusFromServer() {
  if (!runtimeConfig?.supabaseUrl || !runtimeConfig?.supabaseKey) return null;
  try {
    const status = unwrapRpcJson(await supabaseRpc("app_get_smart_pin_status", {}));
    state.smartPinLockStatus = normalizeSmartPinLockStatus(status);
    return state.smartPinLockStatus;
  } catch (_) {
    return state.smartPinLockStatus;
  }
}

async function saveSecretPinPreferenceToDatabase(pin) {
  if (!runtimeConfig?.supabaseUrl || !runtimeConfig?.supabaseKey) {
    throw new Error("Database is not connected. Smart Pin cannot be saved.");
  }
  if (!validateSecretPinValue(pin)) {
    throw new Error("Smart Pin must be exactly 4 or 6 digits.");
  }

  await supabaseRpc("app_set_smart_pin", { p_pin: String(pin).trim() });
  // Do not keep a verifiable hash locally — server verify is authoritative.
  state.secretPinHash = "enabled";
  state.secretPinVerified = true;
  state.smartPinLockStatus = null;
  if (state.sessionUser) {
    state.sessionUser.smart_pin_hash = "1";
    state.sessionUser.smart_pin_enabled = true;
  }
  renderSecretPinMenu();
}

function ensureSmartPinManageModal() {
  let modal = document.getElementById("smartPinManageModal");
  if (modal) return modal;

  modal = document.createElement("div");
  modal.id = "smartPinManageModal";
  modal.className = "modal hide secret-pin-modal";
  modal.setAttribute("aria-hidden", "true");
  modal.innerHTML = `
    <div class="modal-backdrop"></div>
    <div class="modal-dialog secret-pin-dialog">
      <div class="modal-head">
        <div>
          <h3 id="smartPinManageTitle">Set Smart Pin</h3>
          <p id="smartPinManageDescription">Choose a 4 or 6 digit Smart Pin.</p>
        </div>
      </div>
      <div class="modal-body">
        <form id="smartPinManageForm">
          <div class="modal-grid">
            <div class="field w12 hide" id="smartPinExistingField">
              <label>Existing Smart Pin</label>
              <input id="smartPinExistingInput" class="input" type="password" inputmode="numeric" maxlength="6" autocomplete="current-password" placeholder="4 or 6 digits" />
            </div>
            <div class="field w12" id="smartPinNewField">
              <label>New Smart Pin</label>
              <input id="smartPinNewInput" class="input" type="password" inputmode="numeric" maxlength="6" autocomplete="new-password" placeholder="4 or 6 digits" />
            </div>
            <div class="field w12" id="smartPinConfirmField">
              <label>Confirm Smart Pin</label>
              <input id="smartPinConfirmInput" class="input" type="password" inputmode="numeric" maxlength="6" autocomplete="new-password" placeholder="Repeat Smart Pin" />
            </div>
            <div class="field w12">
              <div id="smartPinManageError" class="secret-pin-error"></div>
            </div>
            <div class="field w12 modal-footer secret-pin-actions">
              <button class="btn ghost" id="smartPinManageCancelBtn" type="button">Cancel</button>
              <button class="btn primary" id="smartPinManageSubmitBtn" type="submit">Set Smart Pin</button>
            </div>
          </div>
        </form>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  return modal;
}

function openSmartPinManageModal(mode) {
  const modal = ensureSmartPinManageModal();
  document.body.appendChild(modal);

  const config = {
    set: {
      title: "Set Smart Pin",
      description: "Choose a 4 or 6 digit Smart Pin.",
      submit: "Set Smart Pin"
    },
    change: {
      title: "Change Smart Pin",
      description: "Enter your existing Smart Pin, then choose a new one.",
      submit: "Change Smart Pin"
    },
    reset: {
      title: "Reset Smart Pin",
      description: "Choose a new 4 or 6 digit Smart Pin.",
      submit: "Reset Smart Pin"
    },
    delete: {
      title: "Delete Smart Pin",
      description: "Enter your existing Smart Pin to remove it. Your data will load normally afterward.",
      submit: "Delete Smart Pin"
    }
  }[mode] || {};

  const form = modal.querySelector("#smartPinManageForm");
  const title = modal.querySelector("#smartPinManageTitle");
  const description = modal.querySelector("#smartPinManageDescription");
  const existingField = modal.querySelector("#smartPinExistingField");
  const newField = modal.querySelector("#smartPinNewField");
  const confirmField = modal.querySelector("#smartPinConfirmField");
  const existingInput = modal.querySelector("#smartPinExistingInput");
  const newInput = modal.querySelector("#smartPinNewInput");
  const confirmInput = modal.querySelector("#smartPinConfirmInput");
  const error = modal.querySelector("#smartPinManageError");
  const cancelBtn = modal.querySelector("#smartPinManageCancelBtn");
  const submitBtn = modal.querySelector("#smartPinManageSubmitBtn");
  const backdrop = modal.querySelector(".modal-backdrop");
  const needsExistingPin = mode === "change" || mode === "delete";
  const needsNewPin = mode !== "delete";
  const previousOverflow = document.body.style.overflow;

  title.textContent = config.title || "Smart Pin";
  description.textContent = config.description || "";
  submitBtn.textContent = config.submit || "Save";
  submitBtn.classList.toggle("danger", mode === "delete");
  existingField.classList.toggle("hide", !needsExistingPin);
  newField.classList.toggle("hide", !needsNewPin);
  confirmField.classList.toggle("hide", !needsNewPin);
  existingInput.value = "";
  newInput.value = "";
  confirmInput.value = "";
  error.textContent = "";

  const inputs = [existingInput, newInput, confirmInput];
  const cleanNumericInput = input => {
    input.value = String(input.value || "").replace(/\D/g, "").slice(0, 6);
  };
  inputs.forEach(input => {
    input.oninput = () => cleanNumericInput(input);
  });

  modal.classList.remove("hide");
  modal.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
  setTimeout(() => (needsExistingPin ? existingInput : newInput).focus(), 50);

  return new Promise(resolve => {
    const finish = value => {
      modal.classList.add("hide");
      modal.setAttribute("aria-hidden", "true");
      document.body.style.overflow = previousOverflow;
      form.onsubmit = null;
      cancelBtn.onclick = null;
      backdrop.onclick = null;
      inputs.forEach(input => { input.oninput = null; });
      resolve(value);
    };

    form.onsubmit = async e => {
      e.preventDefault();
      error.textContent = "";

      if (needsExistingPin) {
        const existingPin = String(existingInput.value || "").trim();
        if (!validateSecretPinValue(existingPin)) {
          error.textContent = "Existing Smart Pin must be exactly 4 or 6 digits.";
          existingInput.focus();
          return;
        }
        try {
          await verifySecretPin(existingPin);
        } catch (verifyErr) {
          error.textContent = formatSmartPinErrorMessage(verifyErr);
          existingInput.value = "";
          existingInput.focus();
          return;
        }
      }

      if (!needsNewPin) {
        finish({ deletePin: true, pin: String(existingInput.value || "").trim() });
        return;
      }

      const newPin = String(newInput.value || "").trim();
      const confirmPin = String(confirmInput.value || "").trim();
      if (!validateSecretPinValue(newPin)) {
        error.textContent = "Smart Pin must be exactly 4 or 6 digits.";
        newInput.focus();
        return;
      }
      if (newPin !== confirmPin) {
        error.textContent = "Smart Pin confirmation does not match.";
        confirmInput.focus();
        return;
      }

      finish({ pin: newPin });
    };

    cancelBtn.onclick = () => finish(null);
    backdrop.onclick = () => finish(null);
  });
}

async function getExpenseWalletChallengeData() {
  const rows = await supabase(`${CONFIG.table}?select=person_name,currency,notes,owner_id&direction=eq.taken&entry_kind=eq.principal${ownerIdQuery()}&order=created_at.desc`);
  const wallets = filterRowsForCurrentUser(rows)
    .filter(row => hasExpenseAccountTag(row.notes))
    .filter(row => entryMatchesPageCurrency(row));
  return {
    count: wallets.length,
    names: new Set(wallets.map(row => String(row.person_name || "").trim().toLowerCase()).filter(Boolean))
  };
}

async function handleForgotSecretPin() {
  // Authenticator-protected accounts must prove the second factor. Never silently
  // downgrade to the legacy knowledge questions if the 2FA status cannot be checked.
  let factorStatus;
  try {
    factorStatus = unwrapRpcJson(await supabaseRpc("app_two_factor_status", {}));
  } catch (err) {
    console.warn("Could not verify 2FA recovery status.", err);
    alert("Smart PIN recovery security could not be verified. Please try again when the connection is available.");
    return false;
  }

  if (factorStatus?.enabled === true) {
    if (typeof window.requestSmartPinTwoFactorRecovery !== "function") {
      alert("Authenticator recovery is still loading. Please try again in a moment.");
      return false;
    }
    const recovered = await window.requestSmartPinTwoFactorRecovery();
    if (!recovered) return false;
    state.secretPinHash = "enabled";
    state.secretPinVerified = true;
    state.smartPinLockStatus = null;
    if (state.sessionUser) {
      state.sessionUser.smart_pin_hash = "1";
      state.sessionUser.smart_pin_enabled = true;
    }
    renderSecretPinMenu();
    alert("Smart PIN reset securely with Authenticator verification.");
    return true;
  }

  // Legacy recovery is retained only for accounts that have not enabled 2FA.
  const answerCount = prompt("How many wallets do you have in the Expenses tab?");
  if (answerCount === null) return false;
  const answerName = prompt("Enter the name of any existing wallet.");
  if (answerName === null) return false;

  const challenge = await getExpenseWalletChallengeData();
  const countOk = Number.parseInt(String(answerCount || "").trim(), 10) === challenge.count;
  const nameOk = challenge.names.has(String(answerName || "").trim().toLowerCase());
  if (!countOk || !nameOk) {
    alert("The answers are wrong.");
    return false;
  }

  const result = await openSmartPinManageModal("reset");
  if (!result?.pin) return false;
  await saveSecretPinPreferenceToDatabase(result.pin);
  alert("Smart Pin updated successfully.");
  return true;
}

async function handleSecretPinMenuAction() {
  document.querySelectorAll(".menu-dropdown.open").forEach(panel => panel.classList.remove("open"));
  document.querySelectorAll(".menu-trigger[aria-expanded='true']").forEach(trigger => trigger.setAttribute("aria-expanded", "false"));

  try {
    const mode = state.secretPinHash ? "change" : "set";
    const result = await openSmartPinManageModal(mode);
    if (!result?.pin) return;
    await saveSecretPinPreferenceToDatabase(result.pin);
    alert(mode === "change" ? "Smart Pin changed successfully." : "Smart Pin set successfully.");
  } catch (err) {
    alert(err.message || err);
  }
}

async function deleteSecretPinPreferenceFromDatabase(pin) {
  if (!runtimeConfig?.supabaseUrl || !runtimeConfig?.supabaseKey) {
    throw new Error("Database is not connected. Smart Pin cannot be deleted.");
  }
  if (!validateSecretPinValue(pin)) {
    throw new Error("Smart Pin must be exactly 4 or 6 digits.");
  }

  const result = await supabaseRpc("app_clear_smart_pin", { p_pin: String(pin).trim() });
  if (result && result.ok === false) {
    throw new Error(String(result.message || "Smart Pin is incorrect.").trim());
  }
  state.secretPinPreferenceId = null;
  state.secretPinHash = "";
  state.secretPinVerified = true;
  if (state.sessionUser) {
    state.sessionUser.smart_pin_hash = "";
    state.sessionUser.smart_pin_enabled = false;
  }
  renderSecretPinMenu();
}

async function handleDeleteSmartPinAction() {
  document.querySelectorAll(".menu-dropdown.open").forEach(panel => panel.classList.remove("open"));
  document.querySelectorAll(".menu-trigger[aria-expanded='true']").forEach(trigger => trigger.setAttribute("aria-expanded", "false"));

  if (!state.secretPinHash) return;

  try {
    const result = await openSmartPinManageModal("delete");
    if (!result?.deletePin || !result?.pin) return;
    await deleteSecretPinPreferenceFromDatabase(result.pin);
    alert("Smart Pin deleted successfully.");
  } catch (err) {
    alert(err.message || err);
  }
}

function ensureSecretPinModal() {
  let modal = document.getElementById("secretPinGateModal");
  if (modal && modal.querySelector("#secretPinGateLockPanel") && modal.querySelector("#secretPinGateEntry")
      && modal.querySelector("#secretPinGateCountdownValue")) {
    return modal;
  }
  if (modal) modal.remove();

  modal = document.createElement("div");
  modal.id = "secretPinGateModal";
  modal.className = "modal hide secret-pin-modal";
  modal.setAttribute("aria-hidden", "true");
  modal.innerHTML = `
    <div class="modal-backdrop"></div>
    <div class="modal-dialog secret-pin-dialog">
      <div class="modal-head" id="secretPinGateHead">
        <div>
          <h3 id="secretPinGateHeading">Smart Pin</h3>
          <p id="secretPinGateSubtitle">Enter your Smart Pin to load your data.</p>
        </div>
      </div>
      <div class="modal-body">
        <form id="secretPinGateForm">
          <div class="modal-grid">
            <div id="secretPinGateLockPanel" class="field w12 secret-pin-lock-panel hide" aria-live="polite">
              <div class="secret-pin-lock-icon" aria-hidden="true"><i class="fa-solid fa-lock"></i></div>
              <p id="secretPinGateLockTitle" class="secret-pin-lock-title">Access Locked</p>
              <p id="secretPinGateLockHint" class="secret-pin-lock-hint"></p>
              <div id="secretPinGateCountdown" class="secret-pin-countdown hide" aria-atomic="true">
                <span class="secret-pin-countdown-label">Try again in</span>
                <span id="secretPinGateCountdownValue" class="secret-pin-countdown-value">03:00</span>
              </div>
              <p id="secretPinGateWhatsApp" class="secret-pin-whatsapp hide">
                Contact admin on WhatsApp
                <a href="https://wa.me/923339004564" target="_blank" rel="noopener noreferrer">+92 333 900 4564</a>
                to restore your access.
              </p>
              <div id="secretPinAdminRecoverWrap" class="secret-pin-admin-recover hide">
                <label for="secretPinAdminRecoverKey">Admin Security Key</label>
                <input id="secretPinAdminRecoverKey" class="input" type="password" inputmode="numeric" maxlength="15" autocomplete="off" placeholder="15-digit admin key" />
                <button class="btn soft" id="secretPinAdminRecoverBtn" type="button">Reopen Smart PIN access</button>
              </div>
            </div>
            <div id="secretPinGateEntry" class="field w12">
              <label for="secretPinGateInput">Smart Pin</label>
              <input id="secretPinGateInput" class="input" type="password" inputmode="numeric" maxlength="6" autocomplete="one-time-code" placeholder="4 or 6 digits" />
              <div id="secretPinGateError" class="secret-pin-error" role="alert" aria-live="polite"></div>
            </div>
            <div id="secretPinGateActions" class="field w12 modal-footer secret-pin-actions secret-pin-gate-actions">
              <button class="btn primary" id="secretPinUnlockBtn" type="submit">Unlock</button>
              <div class="secret-pin-text-actions">
                <button class="secret-pin-text-btn" id="secretPinForgotBtn" type="button">Forgot Smart Pin</button>
                <button class="secret-pin-text-btn" id="secretPinGateLogoutBtn" type="button">Logout</button>
              </div>
            </div>
          </div>
        </form>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  return modal;
}

const SMART_PIN_ADMIN_WHATSAPP = "+92 333 900 4564";
const SMART_PIN_DISABLED_MESSAGE =
  `Due to wrong entries, your access is locked. Contact admin on WhatsApp ${SMART_PIN_ADMIN_WHATSAPP} to restore your access.`;
const SMART_PIN_TIMED_LOCK_HINT =
  "Access locked due to repeated wrong Smart Pin attempts.";

let smartPinGateCountdownTimer = null;
let smartPinGateCountdownEndsAt = 0;

function clearSmartPinGateCountdown() {
  if (smartPinGateCountdownTimer) {
    clearInterval(smartPinGateCountdownTimer);
    smartPinGateCountdownTimer = null;
  }
  smartPinGateCountdownEndsAt = 0;
}

function parseSmartPinLockEndsAt(status) {
  if (!status) return 0;
  const rawUntil = status.locked_until;
  if (rawUntil) {
    const ms = Date.parse(rawUntil);
    if (Number.isFinite(ms)) return ms;
    const normalized = String(rawUntil).trim().replace(" ", "T");
    const ms2 = Date.parse(normalized);
    if (Number.isFinite(ms2)) return ms2;
  }
  const retrySecs = Math.max(0, Number(status.retry_after_seconds) || 0);
  if (retrySecs > 0) return Date.now() + retrySecs * 1000;
  const lockMins = Math.max(0, Number(status.lock_minutes) || 0);
  if (lockMins > 0) return Date.now() + lockMins * 60 * 1000;
  return 0;
}

function formatSmartPinCountdownMmSs(totalSeconds) {
  const secs = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function setSmartPinGateEntryVisible(modal, show) {
  const entry = modal.querySelector("#secretPinGateEntry");
  const unlockBtn = modal.querySelector("#secretPinUnlockBtn");
  const forgotBtn = modal.querySelector("#secretPinForgotBtn");
  const dialog = modal.querySelector(".secret-pin-dialog");
  const actions = modal.querySelector("#secretPinGateActions");
  if (dialog) dialog.classList.toggle("is-smart-pin-locked", !show);
  if (entry) {
    entry.classList.toggle("hide", !show);
    entry.hidden = !show;
    entry.style.display = show ? "" : "none";
  }
  if (unlockBtn) {
    unlockBtn.classList.toggle("hide", !show);
    unlockBtn.hidden = !show;
    unlockBtn.disabled = !show;
    unlockBtn.style.display = show ? "" : "none";
  }
  if (forgotBtn) {
    forgotBtn.classList.toggle("hide", !show);
    forgotBtn.hidden = !show;
    forgotBtn.disabled = !show;
    forgotBtn.style.display = show ? "" : "none";
  }
  // Keep logout row visible even when locked.
  if (actions) actions.style.display = "";
}

function normalizeSmartPinLockStatus(status) {
  const raw = unwrapRpcJson(status);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const tempDisabled = raw.temp_disabled === true || raw.temp_disabled === "true" || raw.temp_disabled === 1;
  let endsAt = parseSmartPinLockEndsAt(raw);
  const retrySecs = Math.max(0, Number(raw.retry_after_seconds) || 0);
  const lockMins = Math.max(0, Number(raw.lock_minutes) || 0);
  if (!endsAt && (raw.locked === true || raw.locked === "true") && (retrySecs > 0 || lockMins > 0)) {
    endsAt = Date.now() + (retrySecs > 0 ? retrySecs * 1000 : lockMins * 60 * 1000);
  }
  const remainingSecs = endsAt > 0 ? Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)) : 0;
  const lockedFlag = raw.locked === true || raw.locked === "true" || raw.locked === 1;
  const locked = !tempDisabled && (lockedFlag || remainingSecs > 0);
  return {
    ...raw,
    temp_disabled: tempDisabled,
    locked,
    locked_until: raw.locked_until || null,
    retry_after_seconds: remainingSecs || retrySecs,
    lock_minutes: lockMins || Math.ceil(remainingSecs / 60) || 0,
    _endsAt: endsAt
  };
}

function applySmartPinGateLockUi(modal, rawStatus) {
  if (!modal) return;
  const status = normalizeSmartPinLockStatus(rawStatus);
  const input = modal.querySelector("#secretPinGateInput");
  const hint = modal.querySelector("#secretPinGateLockHint");
  const lockPanel = modal.querySelector("#secretPinGateLockPanel");
  const lockTitle = modal.querySelector("#secretPinGateLockTitle");
  const countdownWrap = modal.querySelector("#secretPinGateCountdown");
  const countdownValue = modal.querySelector("#secretPinGateCountdownValue");
  const whatsapp = modal.querySelector("#secretPinGateWhatsApp");
  const recoverWrap = modal.querySelector("#secretPinAdminRecoverWrap");
  const subtitle = modal.querySelector("#secretPinGateSubtitle");
  const heading = modal.querySelector("#secretPinGateHeading");
  const head = modal.querySelector("#secretPinGateHead");
  const error = modal.querySelector("#secretPinGateError");
  if (!hint || !lockPanel) return;

  const tempDisabled = !!status?.temp_disabled;
  const locked = !!status?.locked;
  const endsAt = status?._endsAt || 0;
  const canRecover = tempDisabled
    && typeof isProtectedAdminSession === "function"
    && isProtectedAdminSession();

  clearSmartPinGateCountdown();

  modal.classList.toggle("secret-pin-modal--locked", locked || tempDisabled);
  modal.classList.toggle("secret-pin-modal--disabled", tempDisabled);

  if (recoverWrap) {
    recoverWrap.classList.toggle("hide", !canRecover);
    recoverWrap.hidden = !canRecover;
  }
  if (whatsapp) {
    whatsapp.classList.toggle("hide", !tempDisabled);
    whatsapp.hidden = !tempDisabled;
  }

  if (tempDisabled) {
    lockPanel.classList.remove("hide");
    lockPanel.hidden = false;
    lockPanel.style.display = "block";
    if (countdownWrap) {
      countdownWrap.classList.add("hide");
      countdownWrap.hidden = true;
      countdownWrap.style.display = "none";
    }
    if (head) {
      head.classList.add("hide");
      head.hidden = true;
    }
    if (lockTitle) lockTitle.textContent = "Access Locked";
    hint.textContent = SMART_PIN_DISABLED_MESSAGE;
    if (subtitle) subtitle.textContent = "";
    if (heading) heading.textContent = "Smart Pin";
    if (error) error.textContent = "";
    if (input) {
      input.value = "";
      input.disabled = true;
    }
    setSmartPinGateEntryVisible(modal, false);
    return;
  }

  if (locked) {
    const safeEndsAt = endsAt > Date.now()
      ? endsAt
      : Date.now() + Math.max(
          60 * 1000,
          (Number(status.lock_minutes) > 0
            ? Number(status.lock_minutes)
            : Math.max(1, Math.ceil((Number(status.retry_after_seconds) || 180) / 60))
          ) * 60 * 1000
        );

    lockPanel.classList.remove("hide");
    lockPanel.hidden = false;
    lockPanel.style.display = "block";
    if (countdownWrap) {
      countdownWrap.classList.remove("hide");
      countdownWrap.hidden = false;
      countdownWrap.style.display = "flex";
    }
    if (head) {
      head.classList.add("hide");
      head.hidden = true;
    }
    if (lockTitle) lockTitle.textContent = "Access Locked";
    hint.textContent = SMART_PIN_TIMED_LOCK_HINT;
    if (subtitle) subtitle.textContent = "";
    if (error) error.textContent = "";
    if (input) {
      input.value = "";
      input.disabled = true;
    }
    setSmartPinGateEntryVisible(modal, false);

    smartPinGateCountdownEndsAt = safeEndsAt;
    const tick = () => {
      const left = Math.max(0, Math.ceil((smartPinGateCountdownEndsAt - Date.now()) / 1000));
      if (countdownValue) countdownValue.textContent = formatSmartPinCountdownMmSs(left);
      if (left <= 0) {
        clearSmartPinGateCountdown();
        const unlockedStatus = {
          enabled: true,
          locked: false,
          locked_until: null,
          retry_after_seconds: 0,
          temp_disabled: false,
          lock_tier: status?.lock_tier,
          _endsAt: 0
        };
        state.smartPinLockStatus = unlockedStatus;
        applySmartPinGateLockUi(modal, unlockedStatus);
        refreshSmartPinGateLockStatus(modal).catch(() => {});
      }
    };
    tick();
    smartPinGateCountdownTimer = setInterval(tick, 250);
    return;
  }

  modal.classList.remove("secret-pin-modal--locked", "secret-pin-modal--disabled");
  lockPanel.classList.add("hide");
  lockPanel.hidden = true;
  lockPanel.style.display = "none";
  if (countdownWrap) {
    countdownWrap.classList.add("hide");
    countdownWrap.hidden = true;
    countdownWrap.style.display = "none";
  }
  if (whatsapp) {
    whatsapp.classList.add("hide");
    whatsapp.hidden = true;
  }
  if (head) {
    head.classList.remove("hide");
    head.hidden = false;
  }
  if (heading) heading.textContent = "Smart Pin";
  hint.textContent = "";
  if (subtitle) subtitle.textContent = "Enter your Smart Pin to load your data.";
  if (input) input.disabled = false;
  setSmartPinGateEntryVisible(modal, true);
}

async function refreshSmartPinGateLockStatus(modal) {
  try {
    const status = unwrapRpcJson(await supabaseRpc("app_get_smart_pin_status", {}));
    let normalized = normalizeSmartPinLockStatus(status);

    // If server status omits lock fields but local timed lock is still active, keep it.
    const local = state.smartPinLockStatus;
    const localEnds = Number(local?._endsAt || smartPinGateCountdownEndsAt || 0);
    if (normalized && !normalized.locked && !normalized.temp_disabled && localEnds > Date.now()
        && (local?.locked || smartPinGateCountdownEndsAt > Date.now())) {
      normalized = normalizeSmartPinLockStatus({
        ...local,
        locked: true,
        locked_until: local.locked_until || new Date(localEnds).toISOString(),
        retry_after_seconds: Math.ceil((localEnds - Date.now()) / 1000)
      });
    }

    state.smartPinLockStatus = normalized;
    applySmartPinGateLockUi(modal, normalized);
    return normalized;
  } catch (_) {
    applySmartPinGateLockUi(modal, state.smartPinLockStatus);
    return state.smartPinLockStatus;
  }
}

function requestSecretPinUnlock() {
  if (!state.secretPinHash) {
    state.secretPinVerified = true;
    return Promise.resolve(true);
  }

  const inlineModal = window.TriplemAuthSurface?.beginSmartPin?.() || null;
  const modal = inlineModal || ensureSecretPinModal();
  const inlineAuthSurface = !!inlineModal;
  const form = modal.querySelector("#secretPinGateForm");
  const input = modal.querySelector("#secretPinGateInput");
  const error = modal.querySelector("#secretPinGateError");
  const forgotBtn = modal.querySelector("#secretPinForgotBtn");
  const logoutBtn = modal.querySelector("#secretPinGateLogoutBtn");
  const recoverBtn = modal.querySelector("#secretPinAdminRecoverBtn");
  const recoverKey = modal.querySelector("#secretPinAdminRecoverKey");

  if (!inlineAuthSurface) {
    modal.classList.remove("hide");
    modal.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
  } else {
    window.TriplemAuthSurface?.enhancePasswords?.(modal);
  }
  input.value = "";
  error.textContent = "";
  if (recoverKey) recoverKey.value = "";

  // Apply any known status immediately, then await server status so refresh / other
  // devices show the locked overlay (countdown or admin-reset) instead of PIN entry.
  applySmartPinGateLockUi(modal, state.smartPinLockStatus);

  return (async () => {
    try {
      if (typeof withAuthResumeTimeout === "function") {
        await withAuthResumeTimeout(refreshSmartPinGateLockStatus(modal), 6000, "Smart Pin gate status");
      } else {
        await refreshSmartPinGateLockStatus(modal);
      }
    } catch (_) { /* keep last known status */ }

    setTimeout(() => {
      if (!input.disabled && !input.closest(".hide") && !input.hidden) input.focus();
    }, 50);

    return new Promise(resolve => {
      const finish = (ok) => {
        clearSmartPinGateCountdown();
        if (inlineAuthSurface) {
          window.TriplemAuthSurface?.finishSmartPin?.(ok);
        } else {
          modal.classList.add("hide");
          modal.setAttribute("aria-hidden", "true");
          document.body.style.overflow = "";
        }
        form.onsubmit = null;
        forgotBtn.onclick = null;
        logoutBtn.onclick = null;
        if (recoverBtn) recoverBtn.onclick = null;
        resolve(ok);
      };

      form.onsubmit = async e => {
        e.preventDefault();
        if (input.disabled || input.hidden || input.closest(".hide")) return;
        error.textContent = "";
        const pin = String(input.value || "").trim();
        if (!validateSecretPinValue(pin)) {
          error.textContent = "Smart Pin must be exactly 4 or 6 digits.";
          return;
        }
        try {
          await verifySecretPin(pin);
          state.secretPinVerified = true;
          state.smartPinLockStatus = null;
          finish(true);
        } catch (verifyErr) {
          input.value = "";
          const payload = unwrapRpcJson(verifyErr?.smartPinResult)
            || inferSmartPinLockFromMessage(formatSmartPinErrorMessage(verifyErr));
          if (payload && (payload.locked || payload.temp_disabled)) {
            error.textContent = "";
            const normalized = normalizeSmartPinLockStatus(payload);
            state.smartPinLockStatus = normalized;
            applySmartPinGateLockUi(modal, normalized);
          } else {
            error.textContent = formatSmartPinErrorMessage(verifyErr);
            const refreshed = await refreshSmartPinGateLockStatus(modal);
            if (refreshed?.locked || refreshed?.temp_disabled) {
              error.textContent = "";
            }
            if (!input.disabled && !input.hidden && !input.closest(".hide")) input.focus();
            return;
          }
          await refreshSmartPinGateLockStatus(modal);
        }
      };

      if (recoverBtn) {
        recoverBtn.onclick = async () => {
          error.textContent = "";
          const key = String(recoverKey?.value || "").replace(/\D/g, "").slice(0, 15);
          if (key.length !== 15) {
            const hint = modal.querySelector("#secretPinGateLockHint");
            if (hint) hint.textContent = "Enter your full 15-digit Admin Security Key to reopen.";
            return;
          }
          recoverBtn.disabled = true;
          try {
            const reopen = await supabaseRpc("app_admin_security_key_reopen_own_smart_pin", { p_key: key });
            if (reopen && reopen.ok === false) {
              throw new Error(String(reopen.message || "Invalid security key.").trim());
            }
            if (recoverKey) recoverKey.value = "";
            state.smartPinLockStatus = null;
            await refreshSmartPinGateLockStatus(modal);
            if (!input.disabled && !input.hidden && !input.closest(".hide")) input.focus();
          } catch (err) {
            const hint = modal.querySelector("#secretPinGateLockHint");
            if (hint) hint.textContent = formatSmartPinErrorMessage(err);
            if (recoverKey) {
              recoverKey.value = "";
              recoverKey.focus();
            }
          } finally {
            recoverBtn.disabled = false;
          }
        };
      }

      forgotBtn.onclick = async () => {
        try {
          if (forgotBtn.disabled || forgotBtn.hidden || forgotBtn.classList.contains("hide")) return;
          const ok = await handleForgotSecretPin();
          if (ok) finish(true);
        } catch (err) {
          error.textContent = formatSmartPinErrorMessage(err);
        }
      };

      const cancelInlineSmartPin = () => {
        finish(false);
        doLogout();
      };
      logoutBtn.onclick = cancelInlineSmartPin;
      const inlineBackBtn = modal.querySelector("[data-smartpin-inline-back]");
      if (inlineBackBtn) inlineBackBtn.onclick = cancelInlineSmartPin;
      if (inlineAuthSurface) window.TriplemAuthSurface?.setCancelHandler?.(cancelInlineSmartPin);
    });
  })();
}

function ensureSmartPinConfirmModal() {
  let modal = document.getElementById("smartPinConfirmModal");
  if (modal) return modal;

  modal = document.createElement("div");
  modal.id = "smartPinConfirmModal";
  modal.className = "modal hide secret-pin-modal smart-pin-confirm-modal";
  modal.setAttribute("aria-hidden", "true");
  modal.innerHTML = `
    <div class="modal-backdrop"></div>
    <div class="modal-dialog secret-pin-dialog smart-pin-confirm-dialog">
      <div class="smart-pin-confirm-head">
        <div class="smart-pin-confirm-icon"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i></div>
        <div class="smart-pin-confirm-head-text">
          <h3 id="smartPinConfirmTitle">Confirm action</h3>
          <p id="smartPinConfirmDescription"></p>
        </div>
      </div>
      <div class="modal-body smart-pin-confirm-body">
        <div id="smartPinConfirmSetupNotice" class="smart-pin-confirm-setup hide">
          <p>You need to set a Smart Pin before you can do this.</p>
          <button type="button" class="btn primary" id="smartPinConfirmSetupBtn">Set Smart Pin</button>
        </div>
        <form id="smartPinConfirmForm">
          <div class="modal-grid">
            <div class="field w12">
              <label>Smart Pin</label>
              <input id="smartPinConfirmInput" class="input" type="password" inputmode="numeric" maxlength="6" autocomplete="current-password" placeholder="4 or 6 digits" />
              <div id="smartPinConfirmError" class="secret-pin-error"></div>
            </div>
            <div class="field w12 modal-footer secret-pin-actions smart-pin-confirm-actions">
              <button class="btn ghost" id="smartPinConfirmCancelBtn" type="button">Cancel</button>
              <button class="btn danger" id="smartPinConfirmSubmitBtn" type="submit">Confirm</button>
            </div>
          </div>
        </form>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  return modal;
}

function requireSmartPinConfirm(options = {}) {
  const {
    title = "Confirm action",
    description = "Enter your Smart Pin to confirm this action.",
    confirmLabel = "Confirm",
    accent = "danger"
  } = options;

  const modal = ensureSmartPinConfirmModal();
  const head = modal.querySelector(".smart-pin-confirm-head");
  const icon = modal.querySelector(".smart-pin-confirm-icon i");
  const titleEl = modal.querySelector("#smartPinConfirmTitle");
  const descEl = modal.querySelector("#smartPinConfirmDescription");
  const setupNotice = modal.querySelector("#smartPinConfirmSetupNotice");
  const setupBtn = modal.querySelector("#smartPinConfirmSetupBtn");
  const form = modal.querySelector("#smartPinConfirmForm");
  const input = modal.querySelector("#smartPinConfirmInput");
  const error = modal.querySelector("#smartPinConfirmError");
  const cancelBtn = modal.querySelector("#smartPinConfirmCancelBtn");
  const submitBtn = modal.querySelector("#smartPinConfirmSubmitBtn");
  const backdrop = modal.querySelector(".modal-backdrop");
  const previousOverflow = document.body.style.overflow;

  titleEl.textContent = title;
  descEl.textContent = description;
  submitBtn.textContent = confirmLabel;
  submitBtn.className = `btn ${accent === "danger" ? "danger" : "primary"}`;
  head.classList.toggle("is-danger", accent === "danger");
  if (icon) icon.className = accent === "danger" ? "fa-solid fa-triangle-exclamation" : "fa-solid fa-shield-halved";
  error.textContent = "";
  input.value = "";

  const needsSetup = !state.secretPinHash;
  setupNotice.classList.toggle("hide", !needsSetup);
  form.classList.toggle("hide", needsSetup);

  modal.classList.remove("hide");
  modal.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";

  if (!needsSetup) {
    setTimeout(() => input.focus(), 50);
  }

  return new Promise(resolve => {
    const onKeydown = e => {
      if (e.key === "Escape") {
        e.preventDefault();
        finish(false);
      }
    };

    const finish = value => {
      modal.classList.add("hide");
      modal.setAttribute("aria-hidden", "true");
      document.body.style.overflow = previousOverflow;
      form.onsubmit = null;
      cancelBtn.onclick = null;
      backdrop.onclick = null;
      setupBtn.onclick = null;
      document.removeEventListener("keydown", onKeydown);
      resolve(value);
    };

    document.addEventListener("keydown", onKeydown);

    if (needsSetup) {
      setupBtn.onclick = async () => {
        try {
          const result = await openSmartPinManageModal("set");
          if (result?.pin) {
            await saveSecretPinPreferenceToDatabase(result.pin);
            alert("Smart Pin set successfully. Please try again.");
          }
        } catch (err) {
          alert(err.message || err);
        }
        finish(false);
      };
      cancelBtn.onclick = () => finish(false);
      backdrop.onclick = () => finish(false);
      return;
    }

    form.onsubmit = async e => {
      e.preventDefault();
      const pin = String(input.value || "").trim();
      if (!validateSecretPinValue(pin)) {
        error.textContent = "Smart Pin must be exactly 4 or 6 digits.";
        return;
      }
      submitBtn.disabled = true;
      try {
        await verifySecretPin(pin);
        finish(true);
      } catch (verifyErr) {
        error.textContent = formatSmartPinErrorMessage(verifyErr);
        input.value = "";
        input.focus();
      } finally {
        submitBtn.disabled = false;
      }
    };

    cancelBtn.onclick = () => finish(false);
    backdrop.onclick = () => finish(false);
  });
}

function getSupabaseConfig(){
  if (!runtimeConfig?.supabaseUrl || !runtimeConfig?.supabaseKey){
    runtimeConfig = getEmbeddedSupabaseConfig();
  }
  if (!runtimeConfig?.supabaseUrl || !runtimeConfig?.supabaseKey){
    throw new Error("Supabase config is unavailable.");
  }
  return runtimeConfig;
}

/**
 * Writes to the "company-logos" Storage bucket (company logos, older wallet photos).
 * Since migration 246 they go through the session-checked file-storage Edge Function, which
 * writes with the server key. Until that function version is deployed (it answers 404 or
 * "Unsupported action"), the previous direct Storage call is used; migration 247 then turns
 * the direct route off. Returns a fetch Response (ok / status 409 = already exists / text()).
 */
async function logoStorageWrite(op, path, body, options = {}){
  const cfg = getSupabaseConfig();
  const base = String(cfg.supabaseUrl || "").replace(/\/$/, "");
  const p = String(path || "").replace(/^\/+/, "").trim();
  const upsert = options.upsert !== false;
  const contentType = options.contentType || body?.type || "image/jpeg";
  const keyHeaders = { apikey: cfg.supabaseKey, Authorization: `Bearer ${cfg.supabaseKey}` };
  const direct = () => fetch(`${base}/storage/v1/object/company-logos/${p.split("/").map(encodeURIComponent).join("/")}`, op === "delete"
    ? { method: "DELETE", headers: keyHeaders }
    : { method: "POST", headers: { ...keyHeaders, "Content-Type": contentType, ...(upsert ? { "x-upsert": "true" } : {}) }, body });
  const token = String((typeof state !== "undefined" && state?.sessionToken) || "").trim();
  if (!token) return direct();
  const headers = { ...keyHeaders, "X-Session-Token": token };
  const res = op === "delete"
    ? await fetch(`${base}/functions/v1/file-storage`, { method: "POST", cache: "no-store", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify({ action: "logo-delete", path: p }) })
    : await fetch(`${base}/functions/v1/file-storage?action=logo-put`, { method: "POST", cache: "no-store", headers: { ...headers, "Content-Type": "application/octet-stream", "X-Logo-Path": encodeURIComponent(p), "X-Logo-Upsert": upsert ? "1" : "0" }, body });
  if (res.status === 404) return direct();
  if (res.status === 400) {
    const data = await res.clone().json().catch(() => ({}));
    if (data?.code === "bad_request" && /Unsupported action/i.test(String(data?.error || ""))) return direct();
  }
  return res;
}

async function supabaseRpc(fnName, args = {}, options = {}){
  const data = await supabase(`rpc/${fnName}`, {
    method: "POST",
    body: JSON.stringify(args),
    ...options,
    headers: {
      ...(options.headers || {}),
      Prefer: "return=representation"
    }
  });
  const value = unwrapRpcJson(data);
  // Only the protected Main Admin session can flush the admin push outbox
  // (the Edge Function rejects everyone else). Scheduling it for other users
  // produced a rejected Edge Function call and log line after almost every RPC.
  try {
    if (state.sessionUser?.is_protected === true && state.sessionUser?.role === "admin") {
      window.TriplemPush?.scheduleAdminInboxFlush?.({ mutating: !(window.TriplemOfflineCache?.isReadRpc?.(fnName)) });
    }
  } catch (_) {}
  return value;
}

/** Normalize PostgREST RPC payloads (object, single-element array, or JSON string). */
function unwrapRpcJson(data){
  let value = data;
  for (let i = 0; i < 3; i += 1) {
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (!trimmed) return null;
      try { value = JSON.parse(trimmed); } catch (_) { return data; }
      continue;
    }
    if (Array.isArray(value)) {
      if (!value.length) return null;
      value = value.length === 1 ? value[0] : value;
      if (Array.isArray(value)) return value;
      continue;
    }
    break;
  }
  return value;
}

async function logCompanyActivity(action, module, summary, extra = {}){
  if (isGuestMode() || !state.sessionUser) return;
  if (!isTeamOwnerAccount() && !isTeamMemberAccount()) return;
  try {
    await supabaseRpc("app_team_log_activity", {
      p_action: String(action || "activity").slice(0, 64),
      p_module: String(module || "").slice(0, 64) || null,
      p_summary: String(summary || "Activity").slice(0, 280),
      p_entity_type: extra.entityType || null,
      p_entity_id: extra.entityId ? String(extra.entityId) : null,
      p_meta: extra.meta || {}
    });
  } catch (e) { console.warn("Activity log failed", e); }
}

function activityModuleForEntry(entry){
  if (!entry) return "ledger";
  if (hasGoodsTag(entry.notes)) return "inventory";
  if (hasExpenseAccountTag(entry.notes)) return "expenses";
  if (hasInstallmentTag(entry.notes)) return "installments";
  if (entry.direction === "given" || entry.direction === "taken") return "loans";
  return "ledger";
}

function activitySummaryForEntry(entry, verb = "Saved"){
  if (!entry) return verb;
  const name = entry.person_name || "record";
  const currency = entry.currency || "";
  if (hasExpenseAccountTag(entry.notes)) {
    const meta = expenseMetaFromNotes(entry.notes);
    if (meta.rowType === "ACCOUNT" || entry.entry_kind === "principal") {
      return `${verb} wallet "${name}" (${moneyText(entry.principal_amount || 0, currency)})`;
    }
    if (meta.rowType === "TOPUP" || (meta.expenseType || "").toLowerCase() === "transfer" && meta.rowType === "TOPUP") {
      return `${verb} top-up on "${name}" (${moneyText(entry.action_amount || 0, currency)})`;
    }
    if ((meta.expenseType || "").toLowerCase() === "transfer") {
      return `${verb} transfer involving "${name}" (${moneyText(entry.action_amount || 0, currency)})`;
    }
    return `${verb} expense on "${name}" (${moneyText(entry.action_amount || 0, currency)})`;
  }
  if (hasGoodsTag(entry.notes)) {
    const meta = goodsMetaFromNotes(entry.notes);
    if (entry.entry_kind === "principal") {
      return `${verb} inventory item "${name}" (${moneyText(entry.principal_amount || 0, currency)})`;
    }
    return `${verb} sale "${name}" qty ${meta.soldQty || "?"} (${moneyText(entry.action_amount || 0, currency)})`;
  }
  if (hasInstallmentTag(entry.notes)) {
    if (entry.entry_kind === "principal") {
      return `${verb} installment plan "${name}" (${moneyText(entry.principal_amount || 0, currency)})`;
    }
    return `${verb} installment payment "${name}" (${moneyText(entry.action_amount || 0, currency)})`;
  }
  if (entry.entry_kind === "principal") {
    const dir = entry.direction === "given" ? "loan given" : "loan taken";
    return `${verb} ${dir} "${name}" (${moneyText(entry.principal_amount || 0, currency)})`;
  }
  return `${verb} payment "${name}" (${moneyText(entry.action_amount || 0, currency)})`;
}

function logEntriesCreated(entries){
  asEntryArray(entries).forEach(entry => {
    logCompanyActivity("create", activityModuleForEntry(entry), activitySummaryForEntry(entry, "Created"), {
      entityType: entry.entry_kind || "entry",
      entityId: entry.id || entry.group_id
    });
  });
}

function logEntryUpdated(entry){
  if (!entry) return;
  logCompanyActivity("edit", activityModuleForEntry(entry), activitySummaryForEntry(entry, "Updated"), {
    entityType: entry.entry_kind || "entry",
    entityId: entry.id
  });
}

function logEntryDeleted(entry, label = "Deleted"){
  if (!entry) return;
  logCompanyActivity("delete", activityModuleForEntry(entry), activitySummaryForEntry(entry, label), {
    entityType: entry.entry_kind || "entry",
    entityId: entry.id || entry.group_id
  });
}

const COMPANY_TEAM_PERMISSION_FIELDS = [
  ["can_edit_entries", "Edit entries"],
  ["can_delete_entries", "Delete entries"],
  ["can_edit_invoices", "Edit invoices"],
  ["can_delete_invoices", "Delete invoices"],
  ["can_manage_team", "Manage team"]
];

function companyTeamPermCheckboxesHtml(idPrefix, values = {}){
  return COMPANY_TEAM_PERMISSION_FIELDS.map(([key, label]) => `
    <label class="admin-check-item">
      <input type="checkbox" id="${idPrefix}${key}" data-perm="${key}" ${values[key] ? "checked" : ""} />
      ${escapeHtml(label)}
    </label>
  `).join("");
}

function readCompanyTeamPermCheckboxes(idPrefix){
  const permissions = {};
  COMPANY_TEAM_PERMISSION_FIELDS.forEach(([key]) => {
    permissions[key] = !!document.getElementById(`${idPrefix}${key}`)?.checked;
  });
  return permissions;
}

function resetCompanyTeamAddPermDefaults(modal){
  COMPANY_TEAM_PERMISSION_FIELDS.forEach(([key]) => {
    const input = modal.querySelector(`#teamAdd${key}`);
    if (!input) return;
    input.checked = key === "can_edit_entries" || key === "can_edit_invoices";
  });
}

function ensureCompanyTeamModal(){
  let modal = document.getElementById("companyTeamModal");
  if (modal) return modal;
  modal = document.createElement("div");
  modal.id = "companyTeamModal";
  modal.className = "modal hide";
  modal.setAttribute("aria-hidden", "true");
  document.body.appendChild(modal);
  return modal;
}

function closeCompanyTeamModal(){
  const modal = document.getElementById("companyTeamModal");
  if (!modal || modal.classList.contains("hide")) return;
  modal.classList.add("hide");
  modal.setAttribute("aria-hidden", "true");
  document.body.style.overflow = "";
}

function isCompanyTeamModalOpen(){
  const modal = document.getElementById("companyTeamModal");
  return !!modal && !modal.classList.contains("hide");
}

async function openCompanyTeamModal(){
  const canManage = canManageCompanyTeam();
  const isMainCompanyAdmin = isCompanyMainAccount();
  const canViewActivity = isMainCompanyAdmin;
  if (!canManage && !canViewActivity) {
    alert("Company Team is available to the Company Administrator or an authorized team manager.");
    return;
  }
  const modal = ensureCompanyTeamModal();
  const defaultPanel = canManage ? "members" : "activity";
  modal._activityOffset = 0;
  modal._activityLimit = 50;
  modal._activityTotal = 0;
  modal._teamStatus = null;
  modal.innerHTML = `
    <div class="modal-backdrop" data-team-modal-close></div>
    <div class="modal-dialog company-team-dialog" role="dialog" aria-modal="true" aria-labelledby="companyTeamTitle">
      <div class="modal-head company-team-head">
        <div>
          <p class="company-team-kicker"><i class="fa-solid fa-building-shield"></i> Company Administrator</p>
          <h3 id="companyTeamTitle">Company Team</h3>
          <p id="companyTeamSummary">Secure member access, roles, permissions and paid seats.</p>
        </div>
        <button type="button" class="company-team-icon-btn" data-team-modal-close aria-label="Close" title="Close"><i class="fa-solid fa-xmark"></i></button>
      </div>
      <div class="company-team-shell">
        <nav class="company-team-nav" aria-label="Company team sections">
          ${canManage ? `
            <button type="button" class="company-team-nav-btn is-active" data-team-tab="members" title="Members"><i class="fa-solid fa-users"></i><span>Members</span></button>
            <button type="button" class="company-team-nav-btn" data-team-tab="add" title="Create member"><i class="fa-solid fa-user-plus"></i><span>Create</span></button>
            <button type="button" class="company-team-nav-btn" data-team-tab="access" title="Access controls"><i class="fa-solid fa-user-shield"></i><span>Access</span></button>
          ` : ""}
          ${isMainCompanyAdmin ? `<button type="button" class="company-team-nav-btn" data-team-tab="billing" title="Team billing"><i class="fa-solid fa-credit-card"></i><span>Billing</span></button>` : ""}
          ${canViewActivity ? `<button type="button" class="company-team-nav-btn ${canManage ? "" : "is-active"}" data-team-tab="activity" title="Activity"><i class="fa-solid fa-clock-rotate-left"></i><span>Activity</span></button>` : ""}
        </nav>
        <div class="modal-body company-team-body">
          ${canManage ? `
          <section class="company-team-panel" data-team-panel="members">
            <div class="company-team-panel-head"><div><h4>Team members</h4><p>Active members consume paid seats. Disabled members retain no active session.</p></div><span id="companyTeamSeats" class="company-team-seats">Loading...</span></div>
            <div id="companyTeamMembersList" class="company-team-list"><div class="empty"><i class="fa-solid fa-spinner btn-loader"></i> Loading members...</div></div>
          </section>
          <section class="company-team-panel hide" data-team-panel="add">
            <div class="company-team-panel-head"><div><h4>Create member</h4><p>Assign identity, job title and operational privileges.</p></div><span id="companyTeamAddSeatHint" class="company-team-seats"></span></div>
            <form id="companyTeamAddForm" class="company-team-compact-form">
              <label class="form-group"><span class="form-label">Username</span><input id="teamAddUsername" class="input" autocomplete="off" required /></label>
              <label class="form-group"><span class="form-label">Display name</span><input id="teamAddDisplayName" class="input" autocomplete="off" /></label>
              <label class="form-group"><span class="form-label">Title</span><input id="teamAddTitle" class="input" autocomplete="off" maxlength="80" placeholder="Accountant, Sales, Clerk..." /></label>
              <label class="form-group"><span class="form-label">Password</span><input id="teamAddPassword" class="input" type="password" autocomplete="new-password" placeholder="Strong password" required /></label>
              ${window.TriplemTeamAccess ? `<label class="form-group"><span class="form-label">Starting access</span><select id="teamAddTemplate" class="input">
                <option value="">No access yet - set it after creating</option>
                ${Object.entries(window.TriplemTeamAccess.templates).filter(([id]) => id !== "custom").map(([id, t]) => `<option value="${id}">${escapeHtml(t.label)}</option>`).join("")}
              </select></label>
              <label class="form-group"><span class="form-label">Wallets</span><select id="teamAddWallets" class="input"><option value="none">No wallets yet</option><option value="all">All wallets</option></select></label>
              <div class="company-team-security-note company-team-form-wide"><i class="fa-solid fa-user-shield"></i><span>New members start with no access. Choose a template here, then fine-tune permissions and wallets with <b>Access</b> on the member.</span></div>`
              : `<div class="form-group company-team-form-wide"><span class="form-label">Privileges</span><div class="company-team-perm-grid">${companyTeamPermCheckboxesHtml("teamAdd", { can_edit_entries: true, can_edit_invoices: true })}</div></div>`}
              <div class="company-team-security-note company-team-form-wide"><i class="fa-solid fa-lock"></i><span>Passwords are hashed server-side and are never recoverable. Use Edit member only to reset a password.</span></div>
              <div class="company-team-form-actions company-team-form-wide"><div id="companyTeamAddError" class="lock-error"></div><button type="submit" class="btn primary tiny"><i class="fa-solid fa-user-plus"></i> Create member</button></div>
            </form>
          </section>
          <section class="company-team-panel hide" data-team-panel="access">
            <div class="company-team-panel-head"><div><h4>Access control</h4><p>Review titles and elevated capabilities without opening every member.</p></div><i class="fa-solid fa-shield-halved company-team-panel-icon"></i></div>
            <div id="companyTeamAccessList" class="company-team-access-list"><div class="empty tiny">Loading access...</div></div>
          </section>` : ""}
          ${isMainCompanyAdmin ? `
          <section class="company-team-panel hide" data-team-panel="billing">
            <div class="company-team-panel-head"><div><h4>Team billing</h4><p>Purchase additional seats through the existing secure bank-transfer approval process.</p></div><i class="fa-solid fa-receipt company-team-panel-icon"></i></div>
            <div id="companyTeamBillingStatus" class="company-team-billing-status"><div class="empty tiny">Loading billing...</div></div>
            <div class="company-team-security-note company-team-billing-contact"><i class="fa-solid fa-envelope"></i><span>Billing assistance: <a href="mailto:billing@triplem.vip">billing@triplem.vip</a></span></div>
            <form id="companyTeamBillingForm" class="company-team-billing-form">
              <label class="form-group"><span class="form-label">Additional seats</span><input id="teamBillingSeats" class="input" type="number" min="1" step="1" value="1" inputmode="numeric" /></label>
              <div class="company-team-quote" id="companyTeamQuote"><span>Quote</span><strong>Choose seats</strong></div>
              <div class="company-team-bank-grid company-team-form-wide">
                <label class="signup-bank-card selected"><input type="radio" name="teamPaymentBank" value="hbl" checked /><img src="Assets/logo/wallet_logos/HBL.png" alt="HBL" /><span><strong>HBL</strong><small>Account Title: NADEEM</small><small>Account Number: 19227900107403</small><small>IBAN: PK87HABB0019227900107403</small><small>Branch: KHAWARI</small></span></label>
                <label class="signup-bank-card"><input type="radio" name="teamPaymentBank" value="enbd" /><img src="Assets/logo/wallet_logos/Emirates NBD.png" alt="Emirates NBD" /><span><strong>Emirates NBD</strong><small>Name: Nadeem Shahzad Fida</small><small>IBAN: AE060260001015884837801</small><small>Account No: 1015884837801</small></span></label>
              </div>
              <label class="form-group company-team-form-wide"><span class="form-label">Payment receipt</span><input id="teamBillingReceipt" class="input" type="file" accept="image/png,image/jpeg,image/webp,application/pdf" /><span class="help tiny">PNG, JPG, WebP or PDF. Maximum 5MB.</span></label>
              <div class="company-team-form-actions company-team-form-wide"><div id="companyTeamBillingError" class="lock-error"></div><button type="submit" class="btn primary tiny"><i class="fa-solid fa-paper-plane"></i> Submit for approval</button></div>
            </form>
          </section>` : ""}
          ${canViewActivity ? `
          <section class="company-team-panel ${defaultPanel === "activity" ? "" : "hide"}" data-team-panel="activity">
            <div class="company-team-activity-toolbar"><span id="companyTeamActivityCount" class="company-team-activity-count">Activity</span><button type="button" class="company-team-icon-btn" data-activity-refresh title="Refresh" aria-label="Refresh activity"><i class="fa-solid fa-rotate"></i></button></div>
            <div id="companyTeamActivityList" class="company-team-activity-list"><div class="empty tiny"><i class="fa-solid fa-spinner btn-loader"></i> Loading...</div></div>
            <div class="company-team-activity-pager"><button type="button" class="company-team-icon-btn" data-activity-prev title="Previous" aria-label="Previous page"><i class="fa-solid fa-chevron-left"></i></button><span id="companyTeamActivityPage" class="company-team-activity-page">-</span><button type="button" class="company-team-icon-btn" data-activity-next title="Next" aria-label="Next page"><i class="fa-solid fa-chevron-right"></i></button></div>
          </section>` : ""}
        </div>
      </div>
    </div>`;

  modal.classList.remove("hide");
  modal.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
  modal.querySelectorAll("[data-team-modal-close]").forEach(el => { el.onclick = closeCompanyTeamModal; });

  const switchPanel = async panelName => {
    modal.querySelectorAll("[data-team-tab]").forEach(btn => btn.classList.toggle("is-active", btn.dataset.teamTab === panelName));
    modal.querySelectorAll("[data-team-panel]").forEach(panel => panel.classList.toggle("hide", panel.dataset.teamPanel !== panelName));
    if (panelName === "members" && canManage) await loadCompanyTeamMembers(modal);
    if (panelName === "access" && canManage) await loadCompanyTeamMembers(modal);
    if (panelName === "billing" && isMainCompanyAdmin) await loadCompanyTeamBilling(modal);
    if (panelName === "activity" && canViewActivity) await loadCompanyTeamActivity(modal);
  };
  modal._switchTeamPanel = switchPanel;
  modal.querySelectorAll("[data-team-tab]").forEach(btn => { btn.onclick = () => switchPanel(btn.dataset.teamTab); });

  if (canViewActivity) {
    const refreshBtn = modal.querySelector("[data-activity-refresh]");
    const prevBtn = modal.querySelector("[data-activity-prev]");
    const nextBtn = modal.querySelector("[data-activity-next]");
    if (refreshBtn) refreshBtn.onclick = () => { refreshBtn.classList.add("is-spinning"); loadCompanyTeamActivity(modal).finally(() => refreshBtn.classList.remove("is-spinning")); };
    if (prevBtn) prevBtn.onclick = () => { const limit = modal._activityLimit || 50; modal._activityOffset = Math.max(0, (modal._activityOffset || 0) - limit); loadCompanyTeamActivity(modal); };
    if (nextBtn) nextBtn.onclick = () => { const limit = modal._activityLimit || 50; const nextOffset = (modal._activityOffset || 0) + limit; if (nextOffset < (modal._activityTotal || 0)) { modal._activityOffset = nextOffset; loadCompanyTeamActivity(modal); } };
  }

  if (canManage) {
    const addForm = modal.querySelector("#companyTeamAddForm");
    if (addForm) addForm.onsubmit = async e => {
      e.preventDefault();
      const err = modal.querySelector("#companyTeamAddError");
      const submit = addForm.querySelector('button[type="submit"]');
      if (err) { err.textContent = ""; err.classList.remove("show"); }
      if (submit) submit.disabled = true;
      try {
        const username = modal.querySelector("#teamAddUsername")?.value.trim() || "";
        const password = modal.querySelector("#teamAddPassword")?.value || "";
        const displayName = modal.querySelector("#teamAddDisplayName")?.value.trim() || "";
        const title = modal.querySelector("#teamAddTitle")?.value.trim() || "";
        if (!username) throw new Error("Username is required.");
        assertPasswordPolicy(password);
        const created = await supabaseRpc("app_team_create_member_v2", { p_username: username, p_password: password, p_display_name: displayName, p_title: title || null, p_permissions: readCompanyTeamPermCheckboxes("teamAdd") });
        // Team Access v2 (2026-12-01): the member starts with no access; apply the chosen template.
        const tplId = modal.querySelector("#teamAddTemplate")?.value || "";
        const walletMode = modal.querySelector("#teamAddWallets")?.value || "none";
        const newId = created?.id || created?.user?.id || null;
        if (window.TriplemTeamAccess && newId && (tplId || walletMode !== "none")) {
          const tpl = window.TriplemTeamAccess.templates[tplId];
          try {
            await supabaseRpc("app_team_access_save", { p_member: newId, p_template: tplId || "custom", p_permissions: tpl?.perms || {},
              p_wallet_mode: walletMode, p_wallets: [], p_expected_version: null });
          } catch (accessErr) { alert(`The member was created, but their access could not be set: ${accessErr.message || accessErr}. Use Access on the member to set it.`); }
        }
        addForm.reset();
        resetCompanyTeamAddPermDefaults(modal);
        await loadCompanyTeamMembers(modal);
        await switchPanel("members");
      } catch (ex) {
        if (err) { err.textContent = ex.message || "Could not create member."; err.classList.add("show"); } else alert(ex.message || "Could not create member.");
      } finally { if (submit) submit.disabled = false; }
    };
  }

  if (isMainCompanyAdmin) {
    const billingForm = modal.querySelector("#companyTeamBillingForm");
    const seatsInput = modal.querySelector("#teamBillingSeats");
    if (seatsInput) seatsInput.oninput = () => loadCompanyTeamSeatQuote(modal);
    modal.querySelectorAll('input[name="teamPaymentBank"]').forEach(radio => radio.onchange = () => modal.querySelectorAll(".company-team-bank-grid .signup-bank-card").forEach(card => card.classList.toggle("selected", !!card.querySelector("input:checked"))));
    if (billingForm) billingForm.onsubmit = e => submitCompanyTeamSeatPayment(e, modal);
  }

  if (canManage) await loadCompanyTeamMembers(modal);
  if (isMainCompanyAdmin) await loadCompanyTeamBilling(modal, { quote: true });
  if (canViewActivity && defaultPanel === "activity") await loadCompanyTeamActivity(modal);
}

async function loadCompanyTeamStatus(modal){
  const status = await supabaseRpc("app_team_status", {});
  modal._teamStatus = status || {};
  const summary = modal.querySelector("#companyTeamSummary");
  if (summary) {
    const company = status?.company_name ? `${status.company_name} · ` : "";
    summary.textContent = `${company}${status?.active_members || 0} active · ${status?.total_members || 0} total · ${status?.seat_entitlement || 0} paid seats`;
  }
  return modal._teamStatus;
}

function updateCompanyTeamSeatsUi(modal, rows, status = modal._teamStatus || {}){
  const activeCount = Number(status.active_members ?? rows.filter(m => m.is_active !== false).length) || 0;
  const entitlement = Math.max(0, Number(status.seat_entitlement) || 0);
  const available = Math.max(0, entitlement - activeCount);
  const isFull = available < 1;
  [modal.querySelector("#companyTeamSeats"), modal.querySelector("#companyTeamAddSeatHint")].filter(Boolean).forEach(el => {
    el.textContent = `${activeCount} / ${entitlement} active seats`;
    el.classList.toggle("is-full", isFull);
  });
  const submitBtn = modal.querySelector("#companyTeamAddForm button[type='submit']");
  if (submitBtn) {
    submitBtn.disabled = isFull;
    submitBtn.title = isFull ? "Purchase another paid team seat in Team Billing before creating an active member." : "";
  }
}

async function loadCompanyTeamMembers(modal){
  const list = modal.querySelector("#companyTeamMembersList");
  const accessList = modal.querySelector("#companyTeamAccessList");
  if (list) list.innerHTML = `<div class="empty"><i class="fa-solid fa-spinner btn-loader"></i> Loading members...</div>`;
  try {
    const [members, status, accessRows] = await Promise.all([supabaseRpc("app_team_list_members", {}), loadCompanyTeamStatus(modal),
      window.TriplemTeamAccess ? window.TriplemTeamAccess.overview() : Promise.resolve(null)]);
    const rows = Array.isArray(members) ? members : [];
    modal._teamMembers = rows;
    // Team Access v2 (2026-12-01): one access line per member; null when the server has no v2 yet.
    modal._teamAccess = Array.isArray(accessRows) ? new Map(accessRows.map(row => [String(row.member_id), row])) : null;
    rows.forEach(member => { member._teamAccess = modal._teamAccess ? (modal._teamAccess.get(String(member.id)) || null) : undefined; });
    updateCompanyTeamSeatsUi(modal, rows, status);
    if (list) {
      if (!rows.length) list.innerHTML = `<div class="empty">No team members yet. Use Create to add the first member after purchasing a seat.</div>`;
      else { list.innerHTML = rows.map(renderCompanyTeamMemberCard).join(""); wireCompanyTeamMemberActions(modal, list, rows); }
    }
    if (accessList) {
      accessList.innerHTML = rows.length ? rows.map(member => {
        const p = member.team_permissions || {};
        const elevated = COMPANY_TEAM_PERMISSION_FIELDS.filter(([key]) => p[key]).map(([,label]) => label);
        const v2Line = member._teamAccess !== undefined && window.TriplemTeamAccess ? window.TriplemTeamAccess.describe(member._teamAccess) : "";
        return `<article class="company-team-access-row"><div><strong>${escapeHtml(member.display_name || member.username)}</strong><span>${escapeHtml(member.team_title || "Team Member")} · @${escapeHtml(member.username)}</span></div><div class="company-team-access-flags">${v2Line ? `<span>${escapeHtml(v2Line)}</span>` : elevated.length ? elevated.map(label => `<span>${escapeHtml(label)}</span>`).join("") : `<span>View-only operational access</span>`}</div><button type="button" class="company-team-icon-btn" data-access-edit="${escapeHtml(String(member.id))}" title="Edit access"><i class="fa-solid fa-sliders"></i></button></article>`;
      }).join("") : `<div class="empty tiny">No members to review.</div>`;
      accessList.querySelectorAll("[data-access-edit]").forEach(btn => btn.onclick = async () => {
        await modal._switchTeamPanel?.("members");
        const wantedMemberId = String(btn.dataset.accessEdit || "");
        const card = Array.from(modal.querySelectorAll(".company-team-member")).find((node) => String(node.dataset.memberId || "") === wantedMemberId) || null;
        const member = rows.find(row => String(row.id) === btn.dataset.accessEdit);
        if (member && member._teamAccess !== undefined && window.TriplemTeamAccess) { window.TriplemTeamAccess.open(member, { onSaved: () => loadCompanyTeamMembers(modal) }); return; }
        if (card && member) { openCompanyTeamMemberPermissionsEditor(card, member); card.scrollIntoView({ behavior: "smooth", block: "nearest" }); }
      });
    }
  } catch (err) {
    if (list) list.innerHTML = `<div class="empty">${escapeHtml(err.message || "Could not load team members.")}</div>`;
    if (accessList) accessList.innerHTML = `<div class="empty tiny">${escapeHtml(err.message || "Could not load access controls.")}</div>`;
  }
}

function renderCompanyTeamMemberCard(member){
  const perms = member.team_permissions || {};
  const v2 = member._teamAccess !== undefined && !!window.TriplemTeamAccess;
  const chips = v2
    ? `<span class="company-team-chip ${member._teamAccess && member._teamAccess.permission_count ? "is-on" : "is-off"}"><i class="fa-solid fa-user-shield"></i> ${escapeHtml(window.TriplemTeamAccess.describe(member._teamAccess) || "No access yet")}</span>`
    : (COMPANY_TEAM_PERMISSION_FIELDS.filter(([key]) => perms[key]).map(([, label]) => `<span class="company-team-chip is-on">${escapeHtml(label)}</span>`).join("") || `<span class="company-team-chip is-off">View-only operational access</span>`);
  const statusBadge = member.is_active !== false ? `<span class="admin-badge ok">Active</span>` : `<span class="admin-badge warn">Disabled</span>`;
  return `<article class="company-team-member" data-member-id="${escapeHtml(String(member.id))}">
    <div class="company-team-member-head"><div class="company-team-member-name"><strong>${escapeHtml(member.display_name || member.username)}</strong><span class="company-team-title-badge">${escapeHtml(member.team_title || "Team Member")}</span><code>@${escapeHtml(member.username)}</code></div>${statusBadge}</div>
    <div class="company-team-chip-row">${chips}</div>
    <div class="company-team-member-actions">
      ${v2 ? `<button type="button" class="company-team-icon-btn" data-team-action="access" title="Permissions and wallets"><i class="fa-solid fa-user-shield"></i><span>Access</span></button>` : ""}
      <button type="button" class="company-team-icon-btn" data-team-action="edit-permissions" title="${v2 ? "Edit member details" : "Edit member and access"}"><i class="fa-solid fa-pen-to-square"></i><span>Edit</span></button>
      <button type="button" class="company-team-icon-btn" data-team-action="toggle-active" title="${member.is_active !== false ? "Disable member" : "Enable member"}"><i class="fa-solid ${member.is_active !== false ? "fa-user-lock" : "fa-user-check"}"></i><span>${member.is_active !== false ? "Disable" : "Enable"}</span></button>
      <button type="button" class="company-team-icon-btn is-danger" data-team-action="remove" title="Remove member"><i class="fa-solid fa-user-minus"></i><span>Remove</span></button>
    </div>
  </article>`;
}

function wireCompanyTeamMemberActions(modal, list, rows){
  list.querySelectorAll(".company-team-member").forEach(card => {
    const member = rows.find(m => String(m.id) === String(card.dataset.memberId));
    if (!member) return;
    const editBtn = card.querySelector('[data-team-action="edit-permissions"]');
    const toggleBtn = card.querySelector('[data-team-action="toggle-active"]');
    const removeBtn = card.querySelector('[data-team-action="remove"]');
    if (editBtn) editBtn.onclick = () => openCompanyTeamMemberPermissionsEditor(card, member);
    const accessBtn = card.querySelector('[data-team-action="access"]');
    if (accessBtn) accessBtn.onclick = () => window.TriplemTeamAccess?.open(member, { onSaved: () => loadCompanyTeamMembers(modal) });
    if (toggleBtn) toggleBtn.onclick = async () => {
      toggleBtn.disabled = true;
      try { await supabaseRpc("app_team_set_member_active", { p_user_id: member.id, p_active: member.is_active === false }); await loadCompanyTeamMembers(modal); }
      catch (err) { alert(err.message || "Could not update member status."); toggleBtn.disabled = false; }
    };
    if (removeBtn) removeBtn.onclick = async () => {
      if (!(await appConfirmDelete(`Remove team member "${member.username}"? Shared company records will remain intact.`, { title: "Remove team member?", confirmLabel: "Remove member", note: "Only this member account and its access are removed. Shared company data remains intact." }))) return;
      removeBtn.disabled = true;
      try { await supabaseRpc("app_team_delete_member", { p_user_id: member.id }); await loadCompanyTeamMembers(modal); }
      catch (err) { alert(err.message || "Could not remove team member."); removeBtn.disabled = false; }
    };
  });
}

function companyTeamReceiptBase64(file){
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read the payment receipt."));
    reader.onload = () => resolve(String(reader.result || "").split(",").pop() || "");
    reader.readAsDataURL(file);
  });
}

async function loadCompanyTeamSeatQuote(modal){
  const quoteEl = modal.querySelector("#companyTeamQuote");
  const seats = Math.max(1, Math.floor(Number(modal.querySelector("#teamBillingSeats")?.value) || 1));
  if (!quoteEl) return;
  try {
    const regionalCountry = typeof getRegionalCountryCode === "function" ? getRegionalCountryCode() : "ZZ";
    let quote;
    try {
      quote = await supabaseRpc("app_team_seat_quote_v2", { p_additional_seats: seats, p_country_code: regionalCountry });
    } catch (regionalQuoteError) {
      const message = String(regionalQuoteError?.message || regionalQuoteError || "");
      if (!/app_team_seat_quote_v2|function.*does not exist|could not find the function|pgrst202|schema cache/i.test(message)) throw regionalQuoteError;
      quote = await supabaseRpc("app_team_seat_quote", { p_additional_seats: seats });
    }
    modal._teamQuote = quote;
    const coverage = quote.coverage_until ? formatTrialExpiry(quote.coverage_until) : "current company plan";
    const pricingNote = quote.prorated
      ? `Prorated ${escapeHtml(String(quote.period || "monthly"))} seat charge through ${escapeHtml(coverage)}`
      : `${escapeHtml(String(quote.period || "monthly"))} team pricing through ${escapeHtml(coverage)}`;
    quoteEl.innerHTML = `<span>${escapeHtml(String(seats))} additional seat${seats === 1 ? "" : "s"}</span><strong>${regionalMoneyHtml(quote.total_amount, quote.currency || "USD")}</strong><small>${pricingNote} · entitlement ${escapeHtml(String(quote.current_entitlement || 0))} → ${escapeHtml(String(quote.new_entitlement || 0))}</small>`;
  } catch (err) {
    modal._teamQuote = null;
    quoteEl.innerHTML = `<span>Quote unavailable</span><strong>${escapeHtml(err.message || "Could not calculate team seat price.")}</strong>`;
  }
}

async function loadCompanyTeamBilling(modal, options = {}){
  const host = modal.querySelector("#companyTeamBillingStatus");
  if (!host) return;
  try {
    const status = await loadCompanyTeamStatus(modal);
    const pending = status.pending_seat_request;
    const pendingCoverage = pending?.coverage_until ? ` · through ${escapeHtml(formatTrialExpiry(pending.coverage_until))}` : "";
    host.innerHTML = `<div class="company-team-stat-grid"><div><span>Paid seats</span><strong>${escapeHtml(String(status.seat_entitlement || 0))}</strong></div><div><span>Active</span><strong>${escapeHtml(String(status.active_members || 0))}</strong></div><div><span>Available</span><strong>${escapeHtml(String(status.available_seats || 0))}</strong></div><div><span>Plan</span><strong>${escapeHtml(String(status.billing_period || "monthly"))}</strong></div></div>${pending ? `<div class="company-team-pending"><i class="fa-solid fa-clock"></i><div><strong>Seat payment approval pending</strong><span>${escapeHtml(String(pending.additional_seats || 0))} seat${Number(pending.additional_seats) === 1 ? "" : "s"} · ${regionalMoneyHtml(pending.amount, pending.currency || status.billing_currency || "USD")}${pendingCoverage}</span></div></div>` : ""}`;
    const form = modal.querySelector("#companyTeamBillingForm");
    if (form) form.classList.toggle("is-pending", !!pending);
    const submit = form?.querySelector('button[type="submit"]');
    if (submit) submit.disabled = !!pending;
    if (options.quote !== false && !pending) await loadCompanyTeamSeatQuote(modal);
  } catch (err) { host.innerHTML = `<div class="empty tiny">${escapeHtml(err.message || "Could not load team billing.")}</div>`; }
}

async function submitCompanyTeamSeatPayment(event, modal){
  event.preventDefault();
  const form = event.currentTarget;
  const err = modal.querySelector("#companyTeamBillingError");
  const submit = form.querySelector('button[type="submit"]');
  if (err) { err.textContent = ""; err.classList.remove("show"); }
  if (submit) submit.disabled = true;
  try {
    const seats = Math.max(1, Math.floor(Number(modal.querySelector("#teamBillingSeats")?.value) || 1));
    const file = modal.querySelector("#teamBillingReceipt")?.files?.[0] || null;
    if (!file) throw new Error("Please attach the bank transfer receipt.");
    if (file.size > 5 * 1024 * 1024) throw new Error("Payment receipt must be 5MB or smaller.");
    if (!["image/png","image/jpeg","image/webp","application/pdf"].includes(file.type)) throw new Error("Receipt must be PNG, JPG, WebP or PDF.");
    const requestPayload = {
      p_additional_seats: seats,
      p_payment_bank: modal.querySelector('input[name="teamPaymentBank"]:checked')?.value || "hbl",
      p_receipt_name: file.name,
      p_receipt_mime: file.type,
      p_receipt_base64: await companyTeamReceiptBase64(file),
      p_country_code: typeof getRegionalCountryCode === "function" ? getRegionalCountryCode() : "ZZ"
    };
    try {
      await supabaseRpc("app_team_request_seat_addition_v2", requestPayload);
    } catch (regionalRequestError) {
      const message = String(regionalRequestError?.message || regionalRequestError || "");
      if (!/app_team_request_seat_addition_v2|function.*does not exist|could not find the function|pgrst202|schema cache/i.test(message)) throw regionalRequestError;
      const fallbackPayload = { ...requestPayload };
      delete fallbackPayload.p_country_code;
      await supabaseRpc("app_team_request_seat_addition", fallbackPayload);
    }
    form.reset();
    const firstBank = form.querySelector('input[name="teamPaymentBank"][value="hbl"]');
    if (firstBank) firstBank.checked = true;
    await loadCompanyTeamBilling(modal, { quote: false });
    await loadCompanyTeamMembers(modal);
  } catch (ex) {
    if (err) { err.textContent = ex.message || "Could not submit seat payment."; err.classList.add("show"); } else alert(ex.message || "Could not submit seat payment.");
    if (submit) submit.disabled = false;
  }
}

function openCompanyTeamMemberPermissionsEditor(card, member){
  const existingEditor = card.querySelector(".company-team-perm-editor");
  if (existingEditor) {
    existingEditor.remove();
    return;
  }
  const perms = member.team_permissions || {};
  const currencies = (typeof userAllowedCurrencies === "function")
    ? userAllowedCurrencies(member)
    : (Array.isArray(member.allowed_currencies) ? member.allowed_currencies : ["AED"]);
  const tabs = (typeof userAllowedTabs === "function")
    ? userAllowedTabs(member).filter(t => t !== "admin_panel")
    : (Array.isArray(member.allowed_tabs) ? member.allowed_tabs.filter(t => t !== "admin_panel") : []);
  const tabOptions = (typeof ADMIN_TAB_OPTIONS !== "undefined" ? ADMIN_TAB_OPTIONS : [])
    .filter(t => t.id !== "admin_panel")
    .filter(t => t.id !== "insurance" || userHasPermission("insurance", "view"));
  const currencyOptions = (typeof ADMIN_CURRENCY_OPTIONS !== "undefined" ? ADMIN_CURRENCY_OPTIONS : (window.TriplemCurrencyRegistry?.codes?.() || SUPPORTED_CURRENCIES || []));
  const editor = document.createElement("div");
  editor.className = "company-team-perm-editor company-team-member-editor";
  editor.innerHTML = `
    <div class="company-team-edit-grid">
      <div class="form-group">
        <label class="form-label">Username</label>
        <input class="input" data-team-edit="username" autocomplete="off" value="${escapeHtml(member.username || "")}" />
      </div>
      <div class="form-group">
        <label class="form-label">Display name</label>
        <input class="input" data-team-edit="display_name" autocomplete="off" value="${escapeHtml(member.display_name || "")}" />
      </div>
      <div class="form-group">
        <label class="form-label">Title</label>
        <input class="input" data-team-edit="title" autocomplete="off" maxlength="80" placeholder="Accountant, Sales, Clerk..." value="${escapeHtml(member.team_title || "")}" />
      </div>
      <div class="form-group">
        <label class="form-label">Password</label>
        <div class="admin-password-row">
          <input class="input" data-team-edit="password" type="password" autocomplete="new-password" value="" placeholder="Leave blank to keep the current password" />
          <button type="button" class="pw-eye-btn" data-team-pw-eye aria-label="Show password" title="Show password"><i class="fa-solid fa-eye" aria-hidden="true"></i></button>
        </div>
        <p class="help tiny">For security, existing passwords are never shown. Enter a new password only when you intend to reset this team member’s password.</p>
      </div>
      <div class="form-group" style="grid-column:1/-1">
        <label class="form-label">Currencies</label>
        ${typeof checkboxGridHtml === "function" ? checkboxGridHtml(`teamEditCur${member.id}`, currencyOptions, currencies) : ""}
      </div>
      ${typeof bitcoinAccessSelectHtml === "function"
        ? bitcoinAccessSelectHtml(`teamEdit${member.id}`, deriveBitcoinAccessMode(currencies, tabs), { style: "grid-column:1/-1;margin-top:0" })
        : ""}
      ${member._teamAccess && member._teamAccess.template !== "legacy" ? `<div class="company-team-security-note" style="grid-column:1/-1"><i class="fa-solid fa-user-shield"></i><span>Sections, permissions and wallets of this member are set in <b>Access</b>.</span></div>` : ""}
      <div class="form-group${member._teamAccess && member._teamAccess.template !== "legacy" ? " hide" : ""}" style="grid-column:1/-1">
        <label class="form-label">Allowed tabs</label>
        ${typeof checkboxGridHtml === "function" ? checkboxGridHtml(`teamEditTabs${member.id}`, tabOptions, tabs) : ""}
      </div>
      <div class="form-group${member._teamAccess && member._teamAccess.template !== "legacy" ? " hide" : ""}" style="grid-column:1/-1">
        <label class="form-label">Access permissions</label>
        <div class="company-team-perm-grid">${companyTeamPermCheckboxesHtml("teamEdit" + member.id, perms)}</div>
      </div>
    </div>
    <div class="company-team-perm-editor-actions">
      <button type="button" class="btn ghost tiny" data-perm-cancel>Cancel</button>
      <button type="button" class="btn primary tiny" data-perm-save>Save member</button>
    </div>
    <div class="lock-error" data-team-edit-error></div>
  `;
  card.appendChild(editor);
  const scrollHost = card.closest(".company-team-body");
  window.requestAnimationFrame(() => {
    try {
      editor.scrollIntoView({ behavior: "smooth", block: "nearest" });
      if (scrollHost) scrollHost.scrollTop = Math.min(scrollHost.scrollHeight, Math.max(scrollHost.scrollTop, editor.offsetTop - 18));
    } catch (_) {}
  });

  if (typeof bindBitcoinAccessControls === "function") {
    bindBitcoinAccessControls(editor, `teamEdit${member.id}`, {
      currenciesGroup: `teamEditCur${member.id}`,
      tabsGroup: `teamEditTabs${member.id}`
    });
  }

  const pwInput = editor.querySelector('[data-team-edit="password"]');
  const eyeBtn = editor.querySelector("[data-team-pw-eye]");
  if (eyeBtn && pwInput) {
    eyeBtn.onclick = () => {
      const show = pwInput.type === "password";
      pwInput.type = show ? "text" : "password";
      if (typeof setPasswordEyeState === "function") setPasswordEyeState(eyeBtn, show);
      else {
        const icon = eyeBtn.querySelector("i");
        if (icon) icon.className = show ? "fa-solid fa-eye-slash" : "fa-solid fa-eye";
      }
    };
  }

  editor.querySelector("[data-perm-cancel]").onclick = () => editor.remove();
  editor.querySelector("[data-perm-save]").onclick = async () => {
    const saveBtn = editor.querySelector("[data-perm-save]");
    const errEl = editor.querySelector("[data-team-edit-error]");
    if (errEl) {
      errEl.textContent = "";
      errEl.classList.remove("show");
    }
    saveBtn.disabled = true;
    try {
      const username = editor.querySelector('[data-team-edit="username"]')?.value.trim() || "";
      const displayName = editor.querySelector('[data-team-edit="display_name"]')?.value.trim() || "";
      const password = editor.querySelector('[data-team-edit="password"]')?.value || "";
      const title = editor.querySelector('[data-team-edit="title"]')?.value.trim() || "";
      if (!username) throw new Error("Username is required.");
      if (password) {
        if (typeof assertPasswordPolicy === "function") assertPasswordPolicy(password);
      }
      const permissions = {};
      editor.querySelectorAll("[data-perm]").forEach(input => {
        permissions[input.dataset.perm] = input.checked;
      });
      const accessBits = (typeof readCurrenciesAndTabsWithBitcoinAccess === "function")
        ? readCurrenciesAndTabsWithBitcoinAccess(editor, `teamEdit${member.id}`, {
            currenciesGroup: `teamEditCur${member.id}`,
            tabsGroup: `teamEditTabs${member.id}`
          })
        : {
            currencies: typeof readCheckboxGrid === "function"
              ? readCheckboxGrid(editor, `teamEditCur${member.id}`)
              : currencies,
            tabs: typeof readCheckboxGrid === "function"
              ? readCheckboxGrid(editor, `teamEditTabs${member.id}`)
              : tabs
          };
      const nextCurrencies = accessBits.currencies;
      const onV2 = !!(member._teamAccess && member._teamAccess.template !== "legacy");
      const nextTabs = onV2 ? null : accessBits.tabs;   // v2: sections come from Access, leave them as they are
      if (!nextCurrencies.length) throw new Error("Select at least one currency.");
      if (!onV2 && !nextTabs.length) throw new Error("Select at least one tab.");

      await supabaseRpc("app_team_update_member_v2", {
        p_user_id: member.id,
        p_username: username,
        p_password: password || null,
        p_display_name: displayName,
        p_title: title,
        p_currencies: nextCurrencies,
        p_tabs: nextTabs,
        p_permissions: onV2 ? null : permissions,
        p_is_active: null
      });
      const modal = card.closest(".modal");
      if (modal) await loadCompanyTeamMembers(modal);
    } catch (err) {
      const msg = err.message || "Could not update team member.";
      if (errEl) {
        errEl.textContent = msg;
        errEl.classList.add("show");
      } else {
        alert(msg);
      }
      saveBtn.disabled = false;
    }
  };
}

async function loadCompanyTeamActivity(modal){
  if (!isCompanyMainAccount()) {
    const list = modal.querySelector("#companyTeamActivityList");
    if (list) list.innerHTML = `<div class="empty tiny">Only the main company account can view activity.</div>`;
    return;
  }
  const list = modal.querySelector("#companyTeamActivityList");
  const countEl = modal.querySelector("#companyTeamActivityCount");
  const pageEl = modal.querySelector("#companyTeamActivityPage");
  const prevBtn = modal.querySelector("[data-activity-prev]");
  const nextBtn = modal.querySelector("[data-activity-next]");
  if (!list) return;

  const limit = modal._activityLimit || 50;
  let offset = Math.max(0, modal._activityOffset || 0);
  list.innerHTML = `<div class="empty tiny"><i class="fa-solid fa-spinner btn-loader"></i> Loading…</div>`;
  try {
    const result = await supabaseRpc("app_team_list_activity", { p_limit: limit, p_offset: offset });
    const items = Array.isArray(result?.items) ? result.items : [];
    const total = Number(result?.total) || 0;
    modal._activityTotal = total;
    if (offset > 0 && !items.length && total > 0) {
      modal._activityOffset = Math.max(0, Math.floor((total - 1) / limit) * limit);
      return loadCompanyTeamActivity(modal);
    }
    offset = modal._activityOffset || 0;
    const from = total ? offset + 1 : 0;
    const to = Math.min(offset + items.length, total);
    const page = Math.floor(offset / limit) + 1;
    const pages = Math.max(1, Math.ceil(total / limit) || 1);
    if (countEl) countEl.textContent = total ? `${from}–${to} of ${total}` : "No activity yet";
    if (pageEl) pageEl.textContent = total ? `${page}/${pages}` : "0/0";
    if (prevBtn) prevBtn.disabled = offset <= 0;
    if (nextBtn) nextBtn.disabled = offset + limit >= total;

    if (!items.length) {
      list.innerHTML = `<div class="empty tiny">No activity recorded yet.</div>`;
      return;
    }
    list.innerHTML = items.map(item => {
      const actor = item.actor_username || "unknown";
      const summary = item.summary || item.action || "Activity";
      const mod = item.module || "";
      const time = formatRelativeTime(item.created_at) || formatAdminDate(item.created_at);
      return `
        <div class="cta-line" title="${escapeHtml(formatAdminDate(item.created_at))}">
          <span class="cta-actor">@${escapeHtml(actor)}</span>
          <span class="cta-summary">${escapeHtml(summary)}</span>
          ${mod ? `<span class="cta-mod">${escapeHtml(mod)}</span>` : `<span class="cta-mod cta-mod-empty"></span>`}
          <span class="cta-time">${escapeHtml(time)}</span>
        </div>`;
    }).join("");
  } catch (err) {
    if (countEl) countEl.textContent = "Activity";
    if (pageEl) pageEl.textContent = "—";
    if (prevBtn) prevBtn.disabled = true;
    if (nextBtn) nextBtn.disabled = true;
    list.innerHTML = `<div class="empty tiny">${escapeHtml(err.message || "Could not load activity.")}</div>`;
  }
}

let currencyRegistryServerSyncPromise = null;

function syncCurrencyRegistryToServerForAdmin(user){
  if (!user || user.role !== "admin") return;
  if (currencyRegistryServerSyncPromise) return;
  currencyRegistryServerSyncPromise = Promise.resolve(window.TRIPLEM_CURRENCY_REGISTRY_READY)
    .then(() => {
      const registry = window.TriplemCurrencyRegistry;
      if (!registry || typeof registry.serverPayload !== "function") return null;
      return supabaseRpc("app_admin_sync_currency_registry", { p_registry: registry.serverPayload() });
    })
    .catch((err) => {
      currencyRegistryServerSyncPromise = null;
      console.warn("Currency registry server sync skipped:", err?.message || err);
      return null;
    });
}

function applyUserProfileToConfig(user){
  if (!user) {
    fullConfigData = null;
    return;
  }
  const settings = user.settings && typeof user.settings === "object" ? user.settings : {};
  // Prefer admin-assigned allowed_currencies, then settings.Currency — never invent a full list
  // when the user already has an explicit (possibly empty) assignment.
  let currency;
  if (Array.isArray(user.allowed_currencies) && user.allowed_currencies.length) {
    currency = user.allowed_currencies;
  } else if (Array.isArray(settings.Currency) && settings.Currency.length) {
    currency = settings.Currency;
  } else if (settings.Currency) {
    currency = [settings.Currency];
  } else if (user.role === "admin") {
    currency = SUPPORTED_CURRENCIES;
  } else {
    currency = Array.isArray(user.allowed_currencies) ? user.allowed_currencies : [];
  }
  currency = [...new Set(
    (Array.isArray(currency) ? currency : [])
      .map(c => normalizeCurrencyCode(c))
      .filter(c => SUPPORTED_CURRENCIES.includes(c))
  )];
  if (!currency.length && user.role === "admin") {
    currency = [...SUPPORTED_CURRENCIES];
  }
  const company = user.company_name || settings.Company || "";
  const trn = user.vat_number || settings.TRN || "";
  const logo = user.logo_url || settings.logo || "";
  const companyEmail = user.company_email || settings.email || settings.Email || "";
  const companyPhone = user.company_phone || settings.Mobile || settings.Phone || settings.phone || "";
  const companyAddress = user.company_address || settings.Address || settings.address || "";
  fullConfigData = {
    Name: user.display_name || settings.Name || user.username || "User",
    Company: company,
    TRN: trn,
    logo,
    ...settings,
    Company: company,
    TRN: trn,
    logo,
    email: companyEmail,
    Email: companyEmail,
    Mobile: companyPhone,
    Phone: companyPhone,
    Address: companyAddress,
    address: companyAddress,
    company_email: companyEmail,
    company_phone: companyPhone,
    company_address: companyAddress,
    Currency: currency
  };
  state.sessionUser = user;
  syncCurrencyRegistryToServerForAdmin(user);
  state.permissions = Array.isArray(user.permissions) ? user.permissions : [];
  state.currentUsername = user.username || "";
  const pinHash = String(user.smart_pin_hash || "").trim().toLowerCase();
  const pinEnabled = !!user.smart_pin_enabled || /^[a-f0-9]{64}$/.test(pinHash);
  if (pinEnabled) {
    state.secretPinHash = /^[a-f0-9]{64}$/.test(pinHash) ? pinHash : "enabled";
  }
  cachedPdfLogo = null;
}

function normalizeAssignedModules(rawTabs){
  return TripleMPermissions.normalizeAssignedModules(rawTabs);
}

function getSessionAssignedModules(){
  const user = state.sessionUser;
  if (!user) return null;
  let tabs = user.allowed_tabs;
  if (!Array.isArray(tabs) || !tabs.length) {
    tabs = user.settings?.Tabs;
  }
  if (!Array.isArray(tabs) || !tabs.length) return null;
  return normalizeAssignedModules(tabs);
}

/** Microsoft Store version of the Windows app: no cryptocurrency features (Store policy 10.2.6). */
function cryptoFeaturesHidden(){
  try { return window.TRIPLEM_STORE_APP === true; } catch (_) { return false; }
}

function userHasPermission(moduleName, action = "view"){
  if (String(moduleName || "").toLowerCase() === "bitcoin" && cryptoFeaturesHidden()) return false;
  return TripleMPermissions.evaluateUserPermission({
    moduleName,
    action,
    isGuest: isGuestMode(),
    sessionUser: state.sessionUser,
    trialLocked: state.trialLocked === true,
    isTrial: getUserAccessFlags().is_trial === true,
    assignedModules: getSessionAssignedModules(),
    permissions: state.permissions
  });
}

function isTeamMemberAccount(user = state.sessionUser){
  return TripleMPermissions.isTeamMemberAccount(user);
}
function isTeamOwnerAccount(user = state.sessionUser){
  return TripleMPermissions.isTeamOwnerAccount(user);
}
function isCompanyMainAccount(user = state.sessionUser){
  return TripleMPermissions.isCompanyMainAccount(user);
}
function canManageCompanyTeam(user = state.sessionUser){
  return TripleMPermissions.canManageCompanyTeam(user);
}
function teamCapability(key, user = state.sessionUser){
  return TripleMPermissions.teamCapability(key, user);
}
function assertTeamCapability(key, message){
  if (!teamCapability(key)) throw new Error(message || "You do not have permission for this action.");
}

// UI-level gate: hides (rather than just disabling) edit/delete affordances
// for restricted team members. "entries" = loans/installments/expenses,
// "invoices" = inventory/goods items & sales. Solo/owner accounts always pass.
function teamCanShowEdit(kind = "entries"){
  return teamCapability(kind === "invoices" ? "can_edit_invoices" : "can_edit_entries");
}
function teamCanShowDelete(kind = "entries"){
  return teamCapability(kind === "invoices" ? "can_delete_invoices" : "can_delete_entries");
}

function applyPermissionGates(){
  const tabModuleMap = {
    dashboard: "dashboard",
    expenses: "expenses",
    goods: "inventory",
    insurance: "insurance",
    audit: "reports",
    accounting: "accounting",
    assets: "assets",
    loans: "loans",
    given: "loans",
    received: "loans",
    taken: "loans",
    returned: "loans",
    installments: "installments",
    notes: "notes",
    bitcoin: "bitcoin",
    admin: "admin_panel"
  };
  const locked = state.trialLocked === true;
  document.querySelectorAll(".tab[data-tab]").forEach(tab => {
    const mod = tabModuleMap[tab.dataset.tab];
    if (tab.dataset.tab === "triplem-ai") {
      const allowed = !isGuestMode() && !locked && state.triplemAi?.access === true;
      tab.classList.toggle("hide", !allowed);
      tab.disabled = !allowed;
      tab.setAttribute("aria-hidden", allowed ? "false" : "true");
      return;
    }
    if (tab.dataset.tab === "messages" || tab.dataset.tab === "about") {
      // Messages + About use header icons / overlays — never show as tabs.
      tab.classList.add("hide");
      tab.disabled = true;
      tab.setAttribute("aria-hidden", "true");
      return;
    }
    if (!mod) return;
    let allowed = isGuestMode() ? mod !== "admin_panel" && mod !== "assets" : userHasPermission(mod, "view");
    if (locked) allowed = false;
    if (tab.dataset.tab === "admin" && getUserAccessFlags().is_trial) allowed = false;
    if (mod === "bitcoin" && cryptoFeaturesHidden()) allowed = false;
    // Bitcoin tab follows assigned module permission (admin Bitcoin access / trial BTC selection).
    tab.classList.toggle("hide", !allowed);
    tab.disabled = !allowed;
    tab.setAttribute("aria-hidden", allowed ? "false" : "true");
  });
  const loansBtn = document.getElementById("loansTabBtn");
  if (loansBtn) {
    const allowed = !locked && (isGuestMode() || userHasPermission("loans", "view"));
    loansBtn.classList.toggle("hide", !allowed);
    loansBtn.disabled = !allowed;
  }
  const adminTab = document.querySelector('.tab[data-tab="admin"]');
  if (adminTab) {
    const allowed = !isGuestMode() && !locked && !getUserAccessFlags().is_trial && userHasPermission("admin_panel", "view");
    adminTab.classList.toggle("hide", !allowed);
  }
  const canExport = isGuestMode() ? false : (userHasPermission("pdf_export", "export") || userHasPermission("reports", "export"));
  const canImport = isGuestMode() ? false : userHasPermission("settings", "import");
  document.querySelectorAll(
    "#downloadGivenPdfBtn, #downloadReceivedPdfBtn, #downloadTakenPdfBtn, #downloadReturnedPdfBtn, #downloadExpensesPdfBtn, #downloadAllSectionsPdfBtn, #btcDownloadPdfBtn, #btcDownloadWalletPdfBtn, #downloadAllDataJsonBtn, #downloadAllDataCsvBtn, #downloadAssetsSummaryPdfBtn, #downloadAssetsDetailsPdfBtn, #downloadInventoryFullPdfBtn, #downloadFinancialAuditPdfBtn, #downloadFinancialAuditExcelBtn"
  ).forEach(btn => {
    if (!btn || isGuestMode()) return;
    btn.classList.toggle("perm-disabled", !canExport);
    if ("disabled" in btn) btn.disabled = !canExport && (btn.id || "").includes("Pdf");
  });
  [document.querySelector('label[for="importJsonInput"]'), document.getElementById("importJsonInput"), document.getElementById("importCsvInput")]
    .filter(Boolean)
    .forEach(el => {
      if (isGuestMode()) return;
      el.classList.toggle("hide", !canImport);
    });
  updateAdminCommsVisibility();
  updateAdminBackupVisibility();
  if (messagingLiveEligible()) {
    // applyPermissionGates runs several times while signing in (measured: 4-6 calls in
    // about 2 s). The inbox/reminder start-up is needed once per session; repeating it
    // only re-sent the same requests. It runs again after a new sign-in or when the
    // workspace becomes eligible again. (2026-11-10)
    const commsKey = `${state.sessionToken || ""}|${state.sessionUser?.id || ""}`;
    if (applyPermissionGates.commsStartedFor !== commsKey) {
      applyPermissionGates.commsStartedFor = commsKey;
      refreshAdminCommsBadges().catch(() => {});
      // Alert audio is intentionally not primed during sign-in. Real reminder events start audio on demand.
      if (typeof bootstrapReminderDeliveryOnUnlock === "function") {
        bootstrapReminderDeliveryOnUnlock().catch(() => {});
      }
    }
    // Restarting these on every call reconnected the live socket and re-ran the first poll.
    if (typeof installmentDueState === "undefined" || installmentDueState.startedFor !== commsKey) {
      startInstallmentDueChecker();
      if (typeof installmentDueState !== "undefined") installmentDueState.startedFor = commsKey;
    }
    if (typeof messagingLiveState === "undefined" || messagingLiveState.startedFor !== commsKey) {
      startMessagingLiveSync();
      if (typeof messagingLiveState !== "undefined") messagingLiveState.startedFor = commsKey;
    }
  } else {
    applyPermissionGates.commsStartedFor = "";
    stopInstallmentDueChecker();
    stopMessagingLiveSync();
  }
  // Inventory 2.0 / V1 access (migration 215): read once per session, no polling.
  try { window.TriplemInventoryV2?.refreshAccess?.(); } catch (_) {}
}

function apiHeaders(extra = {}){
  const dbConfig = getSupabaseConfig();
  const headers = {
    "apikey": dbConfig.supabaseKey,
    "Authorization": `Bearer ${dbConfig.supabaseKey}`,
    "Content-Type": "application/json",
    "Prefer": "return=representation",
    ...extra
  };
  if (state.sessionToken) {
    headers["X-Session-Token"] = state.sessionToken;
  }
  return headers;
}

async function supabase(path, options = {}){
  const dbConfig = getSupabaseConfig();
  const { offlineCache, ...fetchOptions } = options || {};
  // Read requests of a remembered session are cached (encrypted) so the
  // workspace can still be viewed after an offline reload. Writes never are.
  const offlineCacheApi = window.TriplemOfflineCache;
  const cacheable = !!offlineCacheApi?.isCacheableRequest?.(path, options);
  let res;
  try{
    res = await fetch(`${dbConfig.supabaseUrl}/rest/v1/${path}`, {
      ...fetchOptions,
      headers: apiHeaders(fetchOptions.headers || {})
    });
  }catch(cause){
    if (cacheable) {
      const cached = await offlineCacheApi.recall(path, options);
      if (cached?.hit) return cached.data;
    }
    const error = new Error("Database request failed. Please check your connection.");
    error.name = "TriplemNetworkError";
    error.code = "NETWORK_ERROR";
    error.status = 0;
    error.isConnectivityError = true;
    error.cause = cause;
    error.path = path;
    throw error;
  }
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok && cacheable && [502, 503, 504].includes(res.status)) {
    const cached = await offlineCacheApi.recall(path, options);
    if (cached?.hit) return cached.data;
  }
  if (res.ok && cacheable) offlineCacheApi.remember(path, options, data);
  if (!res.ok) {
    const message = data?.message || data?.error || data?.hint || text || `Request failed (${res.status})`;
    if (res.status === 401 || /session expired|authentication required|invalid username or password/i.test(String(message))) {
      if (state.unlocked && !isGuestMode() && state.sessionToken && !String(path).startsWith("rpc/app_login")) {
        console.warn("Session rejected by database:", message);
      }
    }
    const error = new Error(message);
    error.status = res.status;
    error.path = path;
    error.responseData = data;
    error.isConnectivityError = [408, 425, 429, 500, 502, 503, 504].includes(res.status);
    // Limited access (migration 224): the database refused a new entry or change.
    if (data?.hint === "TRIPLEM_LIMITED_ACCESS" || /^Limited access:/.test(String(message))) {
      error.code = "LIMITED_ACCESS";
      error.isLimitedAccess = true;
      try { window.TriplemLimitedAccess?.onRefused?.(error); } catch (_) {}
    }
    throw error;
  }
  return data;
}

function asEntryArray(entryOrEntries){
  return Array.isArray(entryOrEntries) ? entryOrEntries : [entryOrEntries];
}

function withLocalEntryIdentity(entry, timestamp = new Date().toISOString()){
  // Always stamp the session data-owner — never trust client-supplied owner_id (IDOR).
  const ownerId = currentOwnerId();
  return {
    ...entry,
    id: entry?.id || crypto.randomUUID(),
    created_at: entry?.created_at || timestamp,
    ...(ownerId ? { owner_id: ownerId } : {})
  };
}

function databaseInsertPayload(entry){
  const row = sanitizeEntryForSupabase(entry);
  if (entry?.id) row.id = entry.id;
  if (entry?.created_at) row.created_at = entry.created_at;
  return row;
}

function markDbSnapshotRows(rows){
  asEntryArray(rows).forEach(row => {
    if (!row?.id) return;
    const signature = entrySignature(row);
    state.dbEntryIds.add(row.id);
    state.dbSignatures.add(signature);
    state.dbSignaturesById.set(row.id, signature);
  });
}

function unmarkDbSnapshotRows(rows){
  asEntryArray(rows).forEach(row => {
    if (!row?.id) return;
    state.dbEntryIds.delete(row.id);
    state.dbSignatures.delete(entrySignature(row));
    state.dbSignaturesById.delete(row.id);
  });
}


// Unified Account Security uses the mature Smart PIN flows without duplicating
// PIN verification or storage logic.
window.TriplemSmartPinSecurity = Object.freeze({
  manage: handleSecretPinMenuAction,
  remove: handleDeleteSmartPinAction,
  unlock: requestSecretPinUnlock,
  refreshStatus: loadSecretPinPreferenceFromDatabase,
  isEnabled: () => !!state.secretPinHash
});
