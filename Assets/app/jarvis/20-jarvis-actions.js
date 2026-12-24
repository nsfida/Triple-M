/* Triplem VIP · JARVIS actions (2026-12-23)
 *
 * The part that works inside the app. It never decides what is allowed: the server prepared,
 * authorised and logged the task first (app_jarvis_action_prepare / _confirm) and checks in the
 * database afterwards that the record exists (app_jarvis_task_finish).
 *   appRead(tool, args)          installments and accounting reports, with the app's own calculation
 *   perform(tool, taskId, args)  saves one confirmed change through the app's normal save functions.
 *                                The task id is the record id, so one task can never save twice.
 * Changes are refused while the device is offline; nothing is queued for later.
 */
(function (global) {
  "use strict";
  const S = () => (typeof state !== "undefined" ? state : null);
  const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const EPS = 0.00000001;

  // ---- reading with the app's own calculation ------------------------------------------------
  /** Fresh records of one section. An answer such as "nothing is overdue" must never come from data that did not load. */
  async function load(section) {
    if (state.trialLocked) throw new Error("Your records are locked at the moment. Please check your plan.");
    if (state.secretPinHash && !state.secretPinVerified) throw new Error("Enter your Smart PIN in the app first. Then I can read this section.");
    await ensureSectionDataLoaded(section, { force: true });
    if (!state.loadedLedgerScopes.has(ledgerScopeForSection(section))) throw new Error(`The ${{ given: "loans", taken: "loans" }[section] || section} could not be loaded. Please try again.`);
  }
  // The currency chosen at the top of the page only filters the screen. JARVIS answers about all records.
  const entries = () => state.entries.filter(e => !hasDeletedTag(e.notes) && !isEntryInRecycleBin(e.id));
  function plans() {
    const list = entries().filter(e => hasInstallmentTag(e.notes) && !hasGoodsTag(e.notes) && !hasExpenseAccountTag(e.notes));
    return list.filter(e => e.entry_kind === "principal").map(principal => {
      const pays = list.filter(e => e.group_id === principal.group_id && e.entry_kind !== "principal"), schedule = buildInstallmentSchedule(principal, pays), total = num(principal.principal_amount);
      const paid = schedule ? num(schedule.paidTotal) : pays.reduce((s, x) => s + num(x.action_amount), 0), remaining = schedule ? num(schedule.remainingTotal) : Math.max(total - paid, 0);
      return { principal, schedule, person_name: principal.person_name, group_id: principal.group_id, currency: principal.currency, loan_date: principal.loan_date, principalTotal: total, plan_type: installmentPlanTypeOf(principal), paidTotal: paid, remaining, downPayment: schedule ? schedule.downPayment : installmentMetaFromNotes(principal.notes).downPayment || 0, status: schedule?.planStatus || (remaining <= 0 ? "Closed" : paid > 0 ? "Partial" : "Open") };
    });
  }
  async function loans() {
    await load("given"); await load("taken");
    return groupByLoan(entries().filter(e => !hasExpenseAccountTag(e.notes) && !hasGoodsTag(e.notes) && !hasInstallmentTag(e.notes))).filter(g => g.principal).map(g => ({ id: g.group_id, person: g.person_name, direction: g.direction, currency: g.currency, left: calculateLoan(g).remaining, date: g.principal.loan_date, principal: g.principal }));
  }

  async function installments(args) {
    await load("installments");
    const day = today(), limit = new Date(Date.now() + (args.days || 30) * 86400000), last = `${limit.getFullYear()}-${String(limit.getMonth() + 1).padStart(2, "0")}-${String(limit.getDate()).padStart(2, "0")}`;
    const who = String(args.person || "").trim().toLowerCase();
    let rows = plans().map(p => {
      const slots = p.schedule?.slots || [], over = slots.filter(s => s.status === "Overdue"), part = slots.filter(s => s.status === "Partial" && s.dueDate < day), next = slots.find(s => num(s.balance) > EPS && s.dueDate >= day);
      return {
        name: p.person_name, group_id: p.group_id, plan_type: p.plan_type, currency: p.currency, status: p.status, total: num(p.principalTotal), down_payment: num(p.downPayment), paid: num(p.paidTotal), remaining: num(p.remaining),
        overdue: over.length, overdue_amount: over.reduce((s, x) => s + num(x.balance), 0), partly_paid_late: part.reduce((s, x) => s + num(x.balance), 0), oldest_due: [...over, ...part].map(s => s.dueDate).sort()[0] || null,
        next_due: next?.dueDate || null, next_amount: next ? num(next.balance) : null, start_date: p.loan_date
      };
    });
    if (who) { const f = rows.filter(r => String(r.name || "").toLowerCase().includes(who)); rows = f.length ? f : rows.filter(r => who.split(/\s+/).every(w => String(r.name || "").toLowerCase().includes(w))); }
    const open = r => r.remaining > EPS;
    if (args.status === "overdue") rows = rows.filter(r => open(r) && (r.overdue || r.partly_paid_late > EPS)).map(r => ({ ...r, overdue_amount: r.overdue_amount + r.partly_paid_late })).sort((a, b) => String(a.oldest_due).localeCompare(String(b.oldest_due)));
    else if (args.status === "upcoming") rows = rows.filter(r => open(r) && r.next_due && r.next_due <= last).sort((a, b) => a.next_due.localeCompare(b.next_due));
    else if (args.status === "closed") rows = rows.filter(r => !open(r));
    else { if (args.status !== "all") rows = rows.filter(open); rows.sort((a, b) => (b.overdue - a.overdue) || String(a.next_due || "9").localeCompare(String(b.next_due || "9"))); }
    return { rows };
  }

  async function accounting(args) {
    const A = global.TriplemAccounting; if (!A?._test?.buildReport) throw new Error("The Accounting section is not available.");
    await A.load();
    const st = A.state; if (st.error) throw new Error(String(st.error));
    const now = new Date(), from = args.from || `${now.getFullYear()}-01-01`, to = args.to || today(), kind = args.kind || "profit_loss", compare = st.reportCompare;
    let r; try { st.reportCompare = false; r = A._test.buildReport(kind, from, to); } finally { st.reportCompare = compare; }
    const strip = s => String(s ?? "").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim(), value = s => { const t = strip(s), n = parseFloat(t.replace(/[^\d.\-]/g, "")); return /^\(.*\)$/.test(t) ? -n : n; };
    const rows = (r.rows || []).slice(0, 400).map(x => x.map(strip)), find = re => { const x = rows.find(y => re.test(y[1])); return x ? value(x[x.length - 1]) : 0; };
    const out = { kind, title: r.title, from, to, columns: r.columns, rows, currency: st.settings?.base_currency || "" };
    if (kind === "profit_loss") { out.income = find(/^Total Income/); out.expense = find(/^Total Expenses/); out.net = find(/^Net Profit/); if (!rows.some(x => x[0])) out.rows = []; }
    return out;
  }

  const SECTION_NAMES = { goods: "Inventory", inventory2: "Inventory 2.0", audit: "Audit", "triplem-ai": "Triplem AI", drive: "Triplem Drive", home: "Home", bitcoin: "Bitcoin" };
  function sectionName(s) { return SECTION_NAMES[s] || s.replace(/^./, c => c.toUpperCase()); }
  function openSection(section) {
    if (section === "inventory2") { if (!global.TriplemInventoryV2?.v2Enabled?.()) throw new Error("Inventory 2.0 is not switched on for this account."); global.TriplemInventoryV2.open(); return; }
    if (section === "drive") { if (!global.TriplemDrive?.enabled?.()) throw new Error("Triplem Drive is not switched on for this account."); global.TriplemDrive.open(); return; }
    if (section === "home") { activate(typeof WORKSPACE_HOME_TAB !== "undefined" ? WORKSPACE_HOME_TAB : "home"); return; }
    if (typeof tabIsAllowed === "function" && !tabIsAllowed(section)) throw new Error(`The ${sectionName(section)} section is not open for this account.`);
    activate(section);
  }

  // ---- changes -----------------------------------------------------------------------------------
  function ready() {
    if (navigator.onLine === false) throw new Error("You are offline. JARVIS saves changes only while connected, and never later on its own.");
    if (typeof isGuestMode === "function" && isGuestMode()) throw new Error("Changes are not possible in guest mode.");
    if (typeof isBackupMode === "function" && isBackupMode()) throw new Error("A backup file is open. Close it before JARVIS changes records.");
    if (S()?.offlineSync?.offlineSession) throw new Error("This is an offline session. Sign in online first.");
  }
  async function wallets() {
    if (state.secretPinHash && !state.secretPinVerified) throw new Error("Enter your Smart PIN in the app first.");
    const all = await loadExpenseWalletSummaries({ force: true });
    if (all === null) await load("expenses");
    const list = getExpenseAccounts({ applyUiFilters: false });
    if (!list.length && all?.length) throw new Error("Your wallets are hidden by the currency filter at the top of the page. Choose all currencies there, then ask again.");
    return list;
  }
  async function linkedWallet(id, currency, outgoing) {
    if (!id) return null;
    const w = (await wallets()).find(x => String(x.group_id) === String(id)); if (!w) throw new Error("The wallet was not found.");
    if (w.currency === "BTC") throw new Error("Bitcoin wallets follow the blockchain and cannot be changed by hand.");
    if (w.currency !== currency) throw new Error(`The wallet uses ${w.currency}, but this record is in ${currency}.`);
    if (outgoing && outgoing > num(w.balance)) throw new Error(`Not enough money in ${w.person_name}. Available: ${w.currency} ${num(w.balance).toLocaleString("en-US", { minimumFractionDigits: 2 })}.`);
    return w;
  }
  async function native(id, record_type, module, payload) {
    const save = global.finalizeTriplemAiDraftNative; if (typeof save !== "function") throw new Error("Please reload the page, then try again.");
    const r = await save({ id, module, record_type, payload }); return { record: r.record_id, group: r.group_id || null };
  }

  async function editExpense(a) {
    if (typeof assertTeamCapability === "function") assertTeamCapability("can_edit_entries", "You do not have permission to edit entries.");
    let e = state.entries.find(x => x.id === a.record_id);
    if (!e) { for (const w of await wallets()) { await ensureExpenseWalletDetailLoaded(w.group_id); e = state.entries.find(x => x.id === a.record_id); if (e) break; } }
    if (!e || !hasExpenseAccountTag(e.notes) || e.entry_kind === "principal") throw new Error("The expense was not found.");
    const meta = expenseMetaFromNotes(e.notes);
    if (/^transfer$/i.test(meta.expenseType || "")) throw new Error("A transfer has two sides. Change it in the Expenses section so that both wallets stay correct.");
    const amount = a.amount != null ? num(a.amount) : num(e.action_amount), date = a.date || e.action_date;
    let tax = {};
    if (a.amount != null && typeof isTaxAppliedFromMeta === "function" && isTaxAppliedFromMeta(meta)) tax = taxMetaFromBreakdown(calculateTaxBreakdownFromGross(amount, meta.taxRate, meta.taxMode, true));
    const notes = upsertExpenseMetaInNote(a.notes != null ? a.notes : e.notes, { ...meta, ...(a.item_name ? { itemName: a.item_name } : {}), ...(a.expense_type ? { expenseType: a.expense_type } : {}), ...tax });
    const body = { action_amount: amount, action_date: date, notes }, updated = { ...e, ...body };
    const write = enqueueDatabaseWrite(() => writeLedgerPatchToDatabase(e.id, body, e, "Expense")); if (typeof trackExpenseWrite === "function") trackExpenseWrite(write);
    const row = await write; if (typeof rememberServerUpdatedAt === "function") rememberServerUpdatedAt(e.id, row);
    state.entries = state.entries.map(x => x.id === e.id ? { ...updated, updated_at: row?.updated_at || x.updated_at } : x);
    if (typeof markDbSnapshotRows === "function") markDbSnapshotRows([updated]);
    if (typeof logEntryUpdated === "function") logEntryUpdated(updated);
    await refresh("expenses"); return { record: e.id, group: e.group_id };
  }

  async function loanRepayment(id, a) {
    const loan = (await loans()).find(g => g.id === a.group_id); if (!loan) throw new Error("The loan was not found.");
    const p = loan.principal, left = loan.left, amount = num(a.amount);
    if (amount > left + EPS) throw new Error(`The amount is larger than what is left on this loan (${p.currency} ${left.toLocaleString("en-US")}).`);
    const w = await linkedWallet(a.wallet_id, p.currency, p.direction === "taken" ? amount : 0);
    await saveEntriesImmediately({ id, group_id: p.group_id, direction: p.direction, entry_kind: left - amount <= EPS ? "full" : "partial", person_name: p.person_name, currency: p.currency, principal_amount: null, action_amount: amount, loan_date: p.loan_date, action_date: a.date, notes: a.notes || null }, { label: "Payment", awaitSync: true });
    if (w) await createWalletEntryForPayment(w.group_id, amount, a.date, p.person_name, p.direction, p.currency);
    return { record: id, group: p.group_id };
  }

  async function installmentPayment(id, a) {
    await load("installments");
    const plan = plans().find(x => x.group_id === a.group_id); if (!plan) throw new Error("The installment plan was not found.");
    const p = plan.principal, amount = roundInstallmentMoney(num(a.amount), p.currency), left = num(plan.remaining);
    if (amount > left + EPS) throw new Error(`The amount is larger than what is left on this plan (${p.currency} ${left.toLocaleString("en-US")}).`);
    const sold = plan.plan_type === "sold", direction = p.direction || "taken", w = await linkedWallet(a.wallet_id, p.currency, sold ? 0 : amount);
    let notes = normalizeInstallmentNote(a.notes || null, true), applied = amount;
    if (plan.schedule) {
      const al = allocateInstallmentPayment(plan.schedule, amount); if (!(al.applied > 0) || al.leftover > EPS) throw new Error("The amount does not fit the open installments.");
      applied = al.applied; notes = upsertInstallmentMetaInNote(a.notes || null, { allocation: formatInstallmentAllocation(al.allocations) });
    }
    await saveEntriesImmediately({ id, group_id: p.group_id, direction, entry_kind: left - applied <= EPS ? "full" : "partial", person_name: p.person_name, currency: p.currency, installment_plan_type: plan.plan_type, principal_amount: null, action_amount: applied, loan_date: p.loan_date, action_date: a.date, notes }, { label: "Installment payment", awaitSync: true });
    // the same wallet entry the Installments form writes
    if (w) await saveEntriesImmediately({ group_id: w.group_id, direction: "taken", entry_kind: "partial", person_name: w.person_name, currency: w.currency, principal_amount: null, action_amount: applied, loan_date: w.principal?.loan_date || a.date, action_date: a.date, notes: upsertExpenseMetaInNote(`${sold ? "Installment received" : "Installment payment"} — ${p.person_name}`, { accountType: w.accountType, rowType: sold ? "TOPUP" : "EXPENSE", itemName: p.person_name, expenseType: sold ? "Installment Received" : "Installment Payment" }) }, { label: "Installment wallet entry", awaitSync: true });
    return { record: id, group: p.group_id };
  }

  /**
   * When the connection breaks during a save, the app normally keeps the record on the device and sends it
   * later. A change that JARVIS makes must not arrive later on its own, so it is refused here, taken off
   * the screen again and reported as not saved.
   */
  async function perform(tool, id, a) {
    ready();
    const queue = global.queueOfflineLedgerInsert, notice = global.alert, refused = [];
    if (typeof queue === "function") global.queueOfflineLedgerInsert = rows => { (Array.isArray(rows) ? rows : [rows]).forEach(r => r?.id && refused.push(r.id)); return false; };
    global.alert = m => console.warn("Triplem VIP:", m);          // the reason is shown in the conversation instead
    try { return await save(tool, id, a); }
    catch (e) {
      if (refused.length) {
        forget(refused);
        if (tool === "transfer_money") {
          let clean = false; try { await supabaseRpc("app_soft_delete_my_expense_transactions", { p_ids: [id] }); clean = true; } catch (x) { clean = /not found/i.test(String(x?.message)); console.warn("JARVIS undo", x); }
          await refresh("expenses"); throw new Error(clean ? "The connection broke, so the transfer was not made. No wallet was changed." : "The connection broke during the transfer. Please check both wallets in Expenses.");
        }
        await refresh("expenses");
        throw new Error(refused.includes(id) ? "The connection broke, so nothing was saved. Please ask again." : "The record was saved, but its wallet entry was not. Please check the wallet in Expenses.");
      }
      throw e;
    } finally { if (typeof queue === "function") global.queueOfflineLedgerInsert = queue; global.alert = notice; }
  }
  async function save(tool, id, a) {
    switch (tool) {
      case "add_expense": await wallets(); return native(id, "expense", "expenses", a);
      case "add_money": await wallets(); return native(id, "top_up", "expenses", a);
      case "transfer_money": await wallets(); return native(id, "wallet_transfer", "expenses", { ...a, _receive_record_id: crypto.randomUUID() });
      case "edit_expense": return editExpense(a);
      case "add_loan": await load(a.direction); if (a.wallet_id) await linkedWallet(a.wallet_id, a.currency, a.direction === "given" ? num(a.amount) : 0); return native(id, "loan", "loans", { ...a, _group_id: crypto.randomUUID() });
      case "loan_repayment": return loanRepayment(id, a);
      case "add_installment_plan": await load("installments"); return native(id, "installment_plan", "installments", { ...a, _group_id: crypto.randomUUID() });
      case "installment_payment": return installmentPayment(id, a);
      case "add_asset": { const r = await native(id, "asset", "assets", a); return r; }
      case "add_note": return native(id, "note", "notes", a);
      default: throw new Error("JARVIS cannot do this in the app.");
    }
  }

  /** After a server-side change (delete, restore, stock, reminder) or an edit: reload what the open screen shows. */
  async function refresh(module) {
    try {
      if (module === "expenses") {
        state.expenseLazy.detailCache = new Map();
        if (typeof invalidateAndRefreshExpenseLazy === "function") await invalidateAndRefreshExpenseLazy({ refreshActivity: true });
        if (typeof invalidateExpenseAccountsSyncCache === "function") invalidateExpenseAccountsSyncCache();
        if (typeof invalidateDashboardSummary === "function") invalidateDashboardSummary({ refreshIfVisible: true });
        if (typeof renderAll === "function") renderAll();
      } else if (module === "notes" && typeof loadNotesFromDatabase === "function") await loadNotesFromDatabase({ force: true });
    } catch (e) { console.warn("JARVIS: the screen could not be refreshed", e); }
  }
  function forget(ids) { const s = new Set(ids); state.entries = state.entries.filter(e => !s.has(e.id)); }

  async function openRecord(r) {
    if (!r) return;
    if (r.module === "expenses" && r.group_id) { try { await ensureExpenseWalletDetailLoaded(r.group_id); } catch (_) {} }
    if (r.module === "installments") { await ensureSectionDataLoaded("installments"); return openInstallmentItemDetailsOverlay(r.group_id); }
    if (r.module === "loans") { await load(r.direction || "given"); return openLoanDetailsOverlay(r.person, r.direction); }
    if (r.module === "assets") { if (typeof loadAssetsFromDatabase === "function" && !state.assets?.some(a => a.id === r.id)) await loadAssetsFromDatabase(); return openAssetDetail(r.id); }
    if (r.module === "notes") { if (!state.notes?.some(n => n.id === r.id)) await loadNotesFromDatabase({ force: true }); return global.openNoteDetailModal(r.id); }
    if (r.type === "top_up") return openExpenseRecordDetail("topup", r.id);
    if (r.type === "expense") return openExpenseTransactionDetail(r.id);
    if (r.raw && typeof global.openTriplemAiRecord === "function") return global.openTriplemAiRecord(r.raw);
  }

  // ---- files --------------------------------------------------------------------------------------------
  const safeName = s => String(s || "JARVIS report").replace(/[^\p{L}\p{N} _.-]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "JARVIS report";
  function download(blob, name) { const a = document.createElement("a"), u = URL.createObjectURL(blob); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); }
  function csv(table) {
    // a leading = + - @ would run as a formula in a spreadsheet, except for plain numbers
    const cell = v => { let s = v == null ? "" : String(v); if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    return "\ufeff" + [table.columns, ...table.rows].map(r => r.map(cell).join(",")).join("\r\n");
  }
  async function exportTable(format, table, title) {
    if (!table?.rows?.length) throw new Error("There is no table to export yet. Ask for a report first.");
    const name = `${safeName(title)} ${today()}`;
    if (format !== "pdf") { download(new Blob([csv(table)], { type: "text/csv;charset=utf-8" }), `${name}.csv`); return `${name}.csv`; }
    if (!global.jspdf?.jsPDF) throw new Error("The PDF module is not loaded. Check the connection or choose CSV.");
    const doc = new global.jspdf.jsPDF({ orientation: table.columns.length > 6 ? "landscape" : "portrait" });
    try { if (typeof loadCustomFontsForPdf === "function") await loadCustomFontsForPdf(doc); } catch (_) {}
    const font = doc.getFont().fontName;
    doc.setFontSize(14); doc.text(String(title || "Report").slice(0, 90), 14, 16); doc.setFontSize(9); doc.text(`Triplem VIP, prepared by JARVIS on ${new Date().toLocaleString("en-GB")}`, 14, 22);
    doc.autoTable({ startY: 27, head: [table.columns], body: table.rows.map(r => r.map(v => typeof v === "number" ? v.toLocaleString("en-US", { maximumFractionDigits: 2, minimumFractionDigits: v % 1 ? 2 : 0 }) : String(v ?? ""))), styles: { fontSize: 8, cellPadding: 1.8, font }, headStyles: { fillColor: [40, 48, 62] }, columnStyles: Object.fromEntries(table.columns.map((_, i) => [i, { halign: table.rows.every(r => typeof r[i] === "number" || r[i] === "" || r[i] == null) ? "right" : "left" }])) });
    doc.save(`${name}.pdf`); return `${name}.pdf`;
  }

  // ---- text of a document (read in the browser, nothing leaves the account) ---------------------------------
  function script(src, test) { return test() ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => no(new Error("A file reader could not be loaded.")); document.head.appendChild(s); }); }
  const xml = bytes => new DOMParser().parseFromString(new TextDecoder().decode(bytes), "application/xml");
  const all = (n, tag) => [...n.getElementsByTagNameNS("*", tag)];
  async function documentText(file) {
    const name = file.name.toLowerCase(), max = 20 * 1024 * 1024; if (file.size > max) throw new Error("The file is larger than 20 MB.");
    const buf = new Uint8Array(await file.arrayBuffer());
    if (/\.(txt|md|csv|tsv|json|log)$/.test(name)) return new TextDecoder().decode(buf);
    if (/\.pdf$/.test(name)) {
      const pdfjs = await import(new URL("Assets/app/lib/pdfjs-4.10.38/pdf.min.mjs", document.baseURI).href);
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("Assets/app/lib/pdfjs-4.10.38/pdf.worker.min.mjs", document.baseURI).href;
      const doc = await pdfjs.getDocument({ data: buf, isEvalSupported: false }).promise, out = [];
      for (let i = 1; i <= Math.min(doc.numPages, 300); i++) { const c = await (await doc.getPage(i)).getTextContent(); let y = null, line = ""; const lines = []; for (const it of c.items) { if (y !== null && Math.abs(it.transform[5] - y) > 3) { lines.push(line); line = ""; } line += (line && !line.endsWith(" ") ? " " : "") + it.str; y = it.transform[5]; } lines.push(line); out.push(`[Page ${i}]\n${lines.join("\n")}`); }
      const text = out.join("\n\n"); if (text.replace(/\[Page \d+\]|\s/g, "").length < 20) throw new Error("This PDF contains only pictures of pages, no text. JARVIS cannot read scanned pages."); return text;
    }
    if (/\.(docx|xlsx)$/.test(name)) {
      await script("Assets/app/lib/fflate-0.8.2.min.js", () => global.fflate);
      let total = 0; const zip = global.fflate.unzipSync(buf, { filter: f => { total += f.originalSize; if (total > 150 * 1024 * 1024) throw new Error("The file is too large when unpacked."); return /^(word\/document|xl\/(workbook|sharedStrings|worksheets\/sheet\d+))\.xml$/.test(f.name); } });
      if (name.endsWith(".docx")) { const d = zip["word/document.xml"]; if (!d) throw new Error("This Word file cannot be read."); return all(xml(d), "p").map(p => [...p.getElementsByTagNameNS("*", "*")].map(n => n.localName === "t" ? n.textContent : n.localName === "tab" ? "\t" : n.localName === "br" ? "\n" : "").join("")).join("\n"); }
      const shared = zip["xl/sharedStrings.xml"] ? all(xml(zip["xl/sharedStrings.xml"]), "si").map(si => all(si, "t").map(t => t.textContent).join("")) : [], names = zip["xl/workbook.xml"] ? all(xml(zip["xl/workbook.xml"]), "sheet").map(s => s.getAttribute("name")) : [];
      return Object.keys(zip).filter(k => k.includes("worksheets")).sort((a, b) => parseInt(a.match(/\d+/)) - parseInt(b.match(/\d+/))).map((k, i) => `[Sheet ${names[i] || i + 1}]\n` + all(xml(zip[k]), "row").slice(0, 5000).map(r => all(r, "c").map(c => { const v = all(c, "v")[0]?.textContent; return c.getAttribute("t") === "s" ? shared[+v] ?? "" : c.getAttribute("t") === "inlineStr" ? all(c, "t").map(t => t.textContent).join("") : v ?? ""; }).join(", ")).join("\n")).join("\n\n");
    }
    throw new Error("JARVIS reads PDF, Word (.docx), Excel (.xlsx), CSV and text files.");
  }
  /** Pieces of about 1,500 characters that end at a line or sentence. */
  function chunks(text) {
    const out = []; let rest = String(text).replace(/\u0000/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
    while (rest) { if (rest.length <= 1700) { out.push(rest); break; } let cut = rest.lastIndexOf("\n", 1500); if (cut < 700) cut = rest.lastIndexOf(". ", 1500) + 1; if (cut < 700) cut = rest.lastIndexOf(" ", 1500); if (cut < 700) cut = 1500; out.push(rest.slice(0, cut).trim()); rest = rest.slice(cut).trim(); }
    return out;
  }

  global.TriplemJarvisActions = { wallets, loans, appRead: (t, a) => t === "installments" ? installments(a) : accounting(a), openSection, sectionName, perform, refresh, forget, openRecord, exportTable, csv, documentText, chunks, ready };
  if (typeof module === "object" && module.exports) module.exports = global.TriplemJarvisActions;
})(typeof window !== "undefined" ? window : globalThis);
