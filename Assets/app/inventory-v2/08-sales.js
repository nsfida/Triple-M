/* Triplem VIP Inventory 2.0 - sales documents: Sales, one document with everything that happened to it, Outstanding Balances.
 *
 * A completed document is never edited or deleted. What can happen to it afterwards is itself recorded: payments, returns
 * (credit notes), an exchange, voiding (a credit note for everything that is left) and, for invoices, a correction
 * (void and a new draft). Without a connection the latest documents stored on this device can be opened and printed again.
 */
(function () {
  "use strict";
  const I = () => window.TriplemInv2, Shell = () => window.TriplemInventoryV2Shell, Pr = () => window.TriplemInv2Print, Off = () => window.TriplemInv2Offline, Prn = () => window.TriplemInv2Printer;
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const r2 = v => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
  const TYPE = { sale: "Sale", return: "Credit note", quotation: "Quotation", proforma: "Proforma" };
  const STATE = { draft: ["Draft", "muted"], paid: ["Paid", "ok"], unpaid: ["Unpaid", "warn"], partially_paid: ["Partially paid", "warn"], overdue: ["Overdue", "bad"], cancelled: ["Cancelled", "muted"], refunded: ["Refunded", "info"], partially_refunded: ["Partially refunded", "info"], voided: ["Voided", "bad"], held: ["Held", "muted"], open: ["Open", "info"], converted: ["Converted", "ok"], completed: ["Completed", "ok"], expired: ["Expired", "warn"] };
  const badge = st => { const [l, t] = STATE[st] || [st, "muted"]; return `<span class="inv2-badge ${t}">${esc(l)}</span>`; };

  // ---- documents, also without a connection ---------------------------------------------------------------------------
  async function getDoc(id) {
    try { const s = await I().rpc("app_inv2_sale_get", { p_id: id }); return s; }
    catch (e) { if (!Off().isNetworkError(e)) throw e; const d = (await Off().docs()).find(x => x.id === id); if (d) return { ...d, from_device: true }; throw new Error("This document is not stored on this device. It opens again when the connection is back."); }
  }
  async function findByNumber(no) {
    const t = String(no).trim().toLowerCase();
    if (Off().online()) { const r = await I().rpc("app_inv2_documents", { p: { kind: "sales", search: no, limit: 5 } }); const x = r.rows.find(d => [d.doc_no, d.offline_no].some(v => String(v || "").toLowerCase() === t)); return x?.id || null; }
    return (await Off().docs()).find(d => String(d.doc_no || "").toLowerCase() === t)?.id || null;
  }
  /** Rows for a list while offline: documents kept on this device plus sales that still wait here. */
  async function offlineRows(kind, a = {}) {
    const q = String(a.search || "").toLowerCase(), wait = (await Off().queueAll()).filter(x => x.kind === "sale" && x.summary?.receipt).map(x => ({ ...x.summary.receipt, id: null, op: x.op, pending: true, created_at: x.created_at })), done = await Off().docs();
    const rows = [...(kind === "credit_notes" ? [] : wait.reverse()), ...done.filter(d => (kind === "credit_notes" ? d.doc_type === "return" : d.doc_type === "sale"))].filter(d => (!q || [d.doc_no, d.offline_no, d.customer?.name, d.customer?.phone, ...(d.lines || []).map(l => l.description)].some(v => String(v || "").toLowerCase().includes(q))) && (!a.from || d.doc_date >= a.from) && (!a.to || d.doc_date <= a.to));
    return { rows: rows.slice(0, 100).map(d => ({ ...d, customer: d.customer?.name, phone: d.customer?.phone, location: d.location?.name, lines: (d.lines || []).length, returned: 0, methods: [...new Set((d.payments || []).map(p => p.method))] })), offline: true };
  }
  const withOffline = (run, kind) => async (a, limit, offset) => { try { return await run(a, limit, offset); } catch (e) { if (!Off().isNetworkError(e)) throw e; return offlineRows(kind, a); } };

  // ---- Sales ----------------------------------------------------------------------------------------------------------
  function people() { return I().peopleOptions?.() || []; }
  async function renderOrders(el, opts = {}) {
    await I().loadBoot(); if (I().needsSetup(el)) return; const rev = Number(I().boot()?.sync_issues || 0), locs = I().activeLocations();
    I().listView(el, { id: "sales", title: "Sales", icon: "fa-bag-shopping", search: "Number, customer, product or IMEI", preset: opts.query ? { search: opts.query } : opts.tab ? { tab: opts.tab } : null,
      tabs: [["sales", "Sales"], ["credit_notes", "Returns"], ["quotes", "Quotations"], ["held", "Held"], ["review", `Needs review${rev ? ` (${rev})` : ""}`]],
      filters: [{ name: "state", label: "All states", type: "select", options: [["paid", "Paid"], ["open", "With a balance"], ["overdue", "Overdue"], ["partially_refunded", "Partially refunded"], ["refunded", "Refunded"], ["voided", "Voided"]] }, { name: "method", label: "All payments", type: "select", options: Object.entries(Pr().METHOD) }, ...(locs.length > 1 ? [{ name: "location_id", label: "All locations", type: "select", options: locs.map(l => [l.id, l.name]) }] : []), ...(people().length ? [{ name: "cashier_id", label: "All cashiers", type: "select", options: people() }] : [])],
      actions: [...(I().can("sell") ? [{ label: "New sale", icon: "fa-cash-register", primary: true, on: () => Shell().show("pos") }] : [])],
      load: withOffline(async (a, limit, offset) => {
        if (a.tab === "review") { const r = await I().rpc("app_inv2_sales_list", { p_type: "sale", p_status: "review", p_search: a.search || null, p_limit: limit, p_offset: offset }); return { ...r, rows: r.rows.map(s => ({ ...s, customer: s.customer_name, needs_review: true, lines: s.line_count })) }; }
        const { tab, ...f } = a; return I().rpc("app_inv2_documents", { p: { ...f, kind: tab || "sales", limit, offset } });
      }, "sales"),
      summary: r => r.offline ? `<p class="inv2-note"><i class="fa-solid fa-plane-slash" aria-hidden="true"></i> Offline: the latest documents kept on this device are shown.</p>` : r.sums ? strip([["Total", I().money(r.sums.total)], ["Still due", I().money(r.sums.due), Number(r.sums.due) ? "warn" : ""], ["Returned", I().money(r.sums.returned)], ["Documents", r.total]]) : "",
      columns: docColumns, empty: t => (t === "held" ? "No held sales." : t === "review" ? "No offline sales need review." : t === "quotes" ? "No quotations yet." : "Sales made at the point of sale appear here."), exportRow: docExport, onOpen: (s, v) => openRow(s, v.reload) });
  }
  const strip = items => `<div class="inv2-summary-strip">${items.map(([k, v, tone]) => `<div class="inv2-strip-item ${tone || ""}"><span>${esc(k)}</span><strong>${esc(String(v))}</strong></div>`).join("")}</div>`;
  const docColumns = [
    { h: "Number", w: "minmax(0,1.7fr)", cell: s => `<strong>${esc(s.doc_no || (s.state === "held" ? "Held sale" : "Draft"))}</strong><small>${s.source_no ? `${esc(s.source_no)} · ` : ""}${s.lines ?? ""} line${s.lines === 1 ? "" : "s"}${s.customer_ref ? ` · ${esc(s.customer_ref)}` : ""}${s.offline_no && s.offline_no !== s.doc_no ? ` · offline ${esc(s.offline_no)}` : ""}</small>` },
    { h: "Customer", w: "minmax(0,1.3fr)", dir: 1, cell: s => esc(s.customer || "Walk-in") }, { h: "Date", w: "minmax(0,1.1fr)", cell: s => `${esc(I().dateTime(s.completed_at || s.created_at))}${s.cashier ? `<small dir="auto">${esc(s.cashier)}</small>` : ""}` },
    { h: "Total", cls: "num", cell: s => `<strong>${esc(I().money(s.total))}</strong>${Number(s.due) > 0 && Number(s.due) < Number(s.total) ? `<small class="warn">${esc(I().money(s.due))} due</small>` : Number(s.returned) ? `<small>${esc(I().money(s.returned))} returned</small>` : ""}` },
    { h: "Status", w: "minmax(0,1fr)", cell: s => `${s.pending ? `<span class="inv2-badge warn">Not synced</span>` : badge(s.state || s.status)}${s.needs_review ? `<span class="inv2-badge bad">Review</span>` : ""}` }
  ];
  const docExport = s => ({ Number: s.doc_no || "", Type: TYPE[s.doc_type] || "", Date: s.doc_date, "Due date": s.due_date || "", Customer: s.customer || "Walk-in", Phone: s.phone || "", Reference: s.customer_ref || "", Total: I().n2(s.total), Due: I().n2(s.due), Returned: I().n2(s.returned), Status: (STATE[s.state] || [s.state])[0], Cashier: s.cashier || "", Location: s.location || "", Payment: (s.methods || []).map(m => Pr().METHOD[m] || m).join(", ") });
  function openRow(s, after) {
    if (s.pending) return Off().openCenter();
    if (s.state === "draft" && s.channel === "invoice") return window.TriplemInv2Invoices.openEditor(s.id, null, after);
    openSale(s.id, after);
  }

  function issueText(x) {
    const d = x.detail || {};
    switch (x.type) {
      case "stock_shortfall": return `${d.name || "Item"}: sold ${I().qty(d.short)} more than the system had in stock (balance now ${I().qty(d.balance_after)}).`;
      case "serial_conflict": return `${d.name || "Item"}: IMEI/serial ${d.serial} was ${d.serial_status === "sold" ? "already sold on another sale" : "not in stock here"}.`;
      case "price_changed": return `${d.name || "Item"}: sold at ${I().money(d.price)} instead of ${I().money(d.list_price)} by a team member.`;
      case "discount_over_limit": return `Discount above the ${d.allowed_pct}% allowed for team members.`;
      case "credit_limit": return `Customer went over the credit limit (${I().money(d.owed)} of ${I().money(d.limit)}).`;
      case "unpaid_walk_in": return `${I().money(d.due)} left unpaid by a walk-in customer.`;
      case "overpaid": return `${d.method} payment of ${I().money(d.amount)} was more than due and was not recorded.`;
      default: return x.type;
    }
  }

  // ---- one document -------------------------------------------------------------------------------------------------
  async function openSale(id, after) {
    let s; try { s = await getDoc(id); } catch (e) { return Shell().toast(e.message || String(e)); }
    const live = !s.from_device, isSale = s.doc_type === "sale" && s.status === "completed", isRet = s.doc_type === "return", quote = s.doc_type === "quotation" || s.doc_type === "proforma", inv = s.channel === "invoice", state = s.state || s.status, voided = !!s.voided_at;
    const returnable = isSale && !voided && s.lines.some(l => Number(l.qty) > Number(l.returned_qty || 0)), edit = I().canEdit() && live, done = () => { after && after(); };
    const acts = [];
    const act = (k, l, i, on, more = false, tone = "") => acts.push({ k, l, i, on, more, tone });
    if (!quote && s.status !== "held") act("receipt", "Receipt", "fa-receipt", () => Prn().printDoc(s, { kind: "receipt" }));
    if (s.status !== "held") { act("a4", isSale ? "A4 invoice" : "Print A4", "fa-print", () => Prn().printDoc(s, { kind: "a4" })); act("pdf", "Download PDF", "fa-file-pdf", () => Prn().printDoc(s, { kind: "pdf" }), true); act("view", "Preview", "fa-eye", () => Prn().preview(s, inv || quote ? "a4" : "receipt"), true); }
    if (edit && isSale && !voided) {
      if (Number(s.due) > 0 && s.customer) act("pay", "Receive payment", "fa-hand-holding-dollar", () => { d.close(true); window.TriplemInv2Parties.paymentDialog("customer", { id: s.customer.id }, () => { done(); openSale(s.id, after); }, s.id); });
      if (returnable) { act("ret", "Return items", "fa-rotate-left", () => { d.close(true); returnDialog(s, after); }); act("ex", "Exchange", "fa-right-left", () => { d.close(true); returnDialog(s, after, true); }, true); }
      act("details", "Details", "fa-pen", () => { d.close(true); detailsDialog(s, () => openSale(s.id, after)); }, true);
      if (inv && !Number(s.returned_total)) act("fix", "Correct this invoice", "fa-file-pen", () => { d.close(true); correctDialog(s, after); }, true);
      act("void", "Void", "fa-ban", () => { d.close(true); voidDialog(s, after); }, true, "danger");
    }
    if (!live && I().canEdit() && isSale && !voided && returnable && s.id && I().can("refund")) act("ret", "Return items", "fa-rotate-left", () => { d.close(true); returnDialog(s, after); });
    if (edit && isRet && Number(s.open_credit) > 0) act("cash", "Pay out the credit", "fa-money-bill-wave", () => { d.close(true); payOutDialog(s, after); });
    if (edit && quote && state !== "converted" && s.status === "open") { act("inv", "Make invoice", "fa-file-invoice", () => { d.close(true); window.TriplemInv2Invoices.fromDoc(s, { source: true }); }); act("pos", "Convert to sale", "fa-cash-register", async () => { d.close(true); await window.TriplemInv2Pos.loadFromSale(s.id); }); }
    if (edit && (isSale || quote)) act("dup", "Duplicate as new invoice", "fa-copy", () => { d.close(true); window.TriplemInv2Invoices.fromDoc(s); }, true);
    if (edit && s.status === "held") act("resume", inv ? "Edit draft" : "Continue at the POS", "fa-pen", async () => { d.close(true); inv ? window.TriplemInv2Invoices.openEditor(s.id, null, after) : await window.TriplemInv2Pos.loadFromSale(s.id, { resume: true }); });
    if (edit && (s.status === "held" || (quote && s.status === "open"))) act("cancel", s.status === "held" ? "Discard" : "Cancel", "fa-trash", async () => { if (!confirm(s.status === "held" ? "Discard this draft?" : `Cancel ${s.doc_no}?`)) return; try { await I().rpc("app_inv2_sale_cancel", { p_id: s.id, p_reason: null }); d.close(true); done(); } catch (e) { d.el.querySelector("[data-error]").textContent = e.message; } }, true, "danger");
    const link = (x, t) => (x ? `<span class="inv2-badge muted">${t} <button type="button" class="inv2-link" data-go="${esc(x.id)}">${esc(x.doc_no || "draft")}</button></span>` : "");
    const d = I().dialog({ title: `${isSale && inv ? "Invoice" : TYPE[s.doc_type] || "Document"} ${s.doc_no || ""}`.trim(), subtitle: `${I().dateTime(s.completed_at || s.created_at)} · ${s.location?.name || ""}${s.cashier ? ` · ${s.cashier}` : ""}`, wide: true,
      body: `<div class="inv2-docview"><div class="inv2-doc-top"><div>${badge(state)}${s.source ? link(s.source, isRet ? "From" : "Converted from") : ""}${link(s.replaces, "Replaces")}${link(s.replaced_by, "Replaced by")}${s.posting ? `<span class="inv2-badge ${s.posting.status === "posted" ? "ok" : "warn"}" title="${esc(s.posting.message || "")}">Accounting: ${esc(s.posting.status === "posted" ? s.posting.journal_no : s.posting.status)}</span>` : ""}${Number(s.printed) ? `<span class="inv2-badge muted">Printed ${esc(s.printed)}×</span>` : ""}</div>
          ${s.offline_at ? `<div class="inv2-doc-off"><i class="fa-solid fa-plane-slash" aria-hidden="true"></i> Made offline ${esc(I().dateTime(s.offline_at))}${s.offline_no ? ` as ${esc(s.offline_no)}` : ""}${s.device_id ? ` on till ${esc(s.device_id)}` : ""}</div>` : ""}
          <div class="inv2-doc-cust"><i class="fa-solid fa-user" aria-hidden="true"></i> <span dir="auto">${esc(s.customer?.name || "Walk-in customer")}</span>${s.customer?.phone ? ` · ${esc(s.customer.phone)}` : ""}${s.customer_ref ? ` · Ref ${esc(s.customer_ref)}` : ""}${s.due_date && isSale ? ` · Due ${esc(I().dateLabel(s.due_date))}` : ""}</div></div>
        ${voided ? `<div class="inv2-alert inv2-alert-warn"><i class="fa-solid fa-ban" aria-hidden="true"></i><div><strong>Voided ${esc(I().dateTime(s.voided_at))}${s.voided_by_name ? ` by ${esc(s.voided_by_name)}` : ""}.</strong> ${esc(s.void_reason || "")}</div></div>` : ""}
        ${(s.issues || []).length ? `<div class="inv2-issues"><h3 class="inv2-sub"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i> Checked when it synced</h3>
          <ul>${s.issues.map(x => `<li class="${x.status}"><span>${esc(issueText(x))}</span>${x.status === "reviewed" ? `<small>Reviewed${x.note ? ` — ${esc(x.note)}` : ""}</small>` : ""}</li>`).join("")}</ul>
          ${s.issues.some(x => x.status === "open") && I().can("sync") ? `<div class="inv2-form-actions"><input class="inv2-input" data-review-note placeholder="What was done (e.g. counted the shelf, customer paid)" maxlength="300"><button type="button" class="inv2-btn small primary" data-reviewed>Mark reviewed</button></div>` : ""}
          <p class="inv2-note">The sale is kept exactly as the customer got it. Correct anything with a stock count, a return or a payment, then mark it reviewed.</p></div>` : ""}
        <div class="inv2-table inv2-table-lines" role="table"><div class="inv2-tr inv2-th" role="row"><span>Item</span><span class="num">Qty</span><span class="num">Price</span><span class="num">Discount</span><span class="num">Tax</span><span class="num">Amount</span></div>
          ${s.lines.map(l => `<div class="inv2-tr" role="row"><span class="inv2-prod"><span class="inv2-ico-tile sm">${I().iconHtml(l.icon_id || "general/package")}</span><span><strong dir="auto">${esc(l.description)}</strong>${(l.serials || []).length ? `<small class="mono">${l.serials.map(esc).join(", ")}</small>` : ""}${Number(l.returned_qty) ? `<small class="warn">${I().qty(l.returned_qty)} returned</small>` : ""}${isRet && l.restock === "damaged" ? `<small class="warn">Damaged, not put back for sale</small>` : ""}</span></span>
            <span class="num">${I().qty(l.qty)}${l.unit_label ? ` <small>${esc(l.unit_label)}</small>` : ""}</span><span class="num">${esc(I().money(l.unit_price))}</span><span class="num">${Number(l.discount) ? esc(I().money(l.discount)) : "—"}</span><span class="num">${esc(I().money(l.tax_amount))}</span><span class="num"><strong>${esc(I().money(l.line_total))}</strong></span></div>`).join("")}</div>
        <div class="inv2-doc-foot"><div class="inv2-doc-pays">
            ${(s.credits || []).map(c => `<div><span>${c.kind === "credit_note" ? "Credit note" : "Paid in advance"} <small>${esc(c.doc_no || "")}</small></span><strong>${esc(I().money(c.amount))}</strong></div>`).join("")}
            ${(s.payments || []).length ? s.payments.map(p => `<div><span>${p.direction === "in" ? "Paid" : "Refunded"} · ${esc(Pr().METHOD[p.method] || p.method)} <small>${esc(p.doc_no || "")}${p.reference ? ` · ${esc(p.reference)}` : ""}</small></span><strong>${esc(I().money(p.amount))}</strong></div>`).join("") : (s.credits || []).length ? "" : `<p class="inv2-note">No payments.</p>`}
            ${(s.returns || []).map(x => `<div><span>Return <button type="button" class="inv2-link" data-go="${esc(x.id)}">${esc(x.doc_no)}</button></span><strong>${esc(I().money(x.total))}</strong></div>`).join("")}
            ${s.notes ? `<p class="inv2-note" dir="auto">Note: ${esc(s.notes)}</p>` : ""}${s.reason ? `<p class="inv2-note" dir="auto">Reason: ${esc(s.reason)}</p>` : ""}</div>
          <div class="inv2-doc-tots"><div><span>Subtotal</span><span>${esc(I().money(s.subtotal))}</span></div>${Number(s.discount_total) ? `<div><span>Discounts</span><span>${esc(I().money(s.discount_total))}</span></div>` : ""}<div><span>Tax</span><span>${esc(I().money(s.tax_total))}</span></div><div class="grand"><span>Total</span><span>${esc(I().money(s.total))}</span></div>
            ${Number(s.change_given) ? `<div><span>Change given</span><span>${esc(I().money(s.change_given))}</span></div>` : ""}${isSale ? `<div class="${Number(s.due) > 0 ? "warn" : "ok"}"><span>Due</span><span>${esc(I().money(s.due))}</span></div>` : isRet && Number(s.open_credit) ? `<div class="warn"><span>Credit not used yet</span><span>${esc(I().money(s.open_credit))}</span></div>` : ""}</div></div>
        ${live && s.id ? `<details class="inv2-hist" data-hist><summary><i class="fa-solid fa-clock-rotate-left" aria-hidden="true"></i> History</summary><div data-hbox></div></details>` : ""}</div>`,
      onOpen(f) {
        const foot = f.querySelector(".inv2-dialog-foot"), main = acts.filter(a => !a.more), more = acts.filter(a => a.more);
        foot.innerHTML = `${main.map(a => `<button type="button" class="inv2-btn" data-a="${a.k}"><i class="fa-solid ${a.i}" aria-hidden="true"></i> ${esc(a.l)}</button>`).join("")}${more.length ? `<div class="inv2-more"><button type="button" class="inv2-btn" data-more aria-haspopup="menu" aria-expanded="false"><i class="fa-solid fa-ellipsis" aria-hidden="true"></i> More</button><div class="inv2-menu-pop inv2-menu-up" role="menu" hidden>${more.map(a => `<button type="button" role="menuitem" class="${a.tone}" data-a="${a.k}"><i class="fa-solid ${a.i}" aria-hidden="true"></i> ${esc(a.l)}</button>`).join("")}</div></div>` : ""}<button type="button" class="inv2-btn" data-close-x>Close</button>`;
        foot.querySelector("[data-close-x]").addEventListener("click", () => d.close(true)); const m = foot.querySelector("[data-more]"); m?.addEventListener("click", () => { const p = m.nextElementSibling; p.hidden = !p.hidden; m.setAttribute("aria-expanded", String(!p.hidden)); });
        foot.querySelectorAll("[data-a]").forEach(b => b.addEventListener("click", () => { if (m) m.nextElementSibling.hidden = true; acts.find(a => a.k === b.dataset.a).on(); }));
        f.querySelectorAll("[data-go]").forEach(b => b.addEventListener("click", () => { d.close(true); openSale(b.dataset.go, after); }));
        f.querySelector("[data-hist]")?.addEventListener("toggle", e => { const box = e.target.querySelector("[data-hbox]"); if (e.target.open && !box.innerHTML) window.TriplemInv2Activity.entityHistory(box, s.id); });
        f.querySelector("[data-reviewed]")?.addEventListener("click", async () => { const open = s.issues.find(x => x.status === "open"); try { await I().rpc("app_inv2_sync_issue_resolve", { p_id: open.id, p_note: f.querySelector("[data-review-note]").value.trim() || null, p_whole_sale: true }); await I().loadBoot(true); Shell().paintAlerts(); d.close(true); done(); openSale(s.id, after); } catch (e) { f.querySelector("[data-error]").textContent = e.message || String(e); } });
      } });
  }

  const session = () => window.TriplemInv2Register?.current?.()?.id || null;
  const refreshAfter = after => { I().invalidateSummary(); Off().refreshCatalog(I().location()).catch(() => {}); after && after(); };
  function detailsDialog(s, after) {
    I().dialog({ title: `Details · ${s.doc_no}`, subtitle: "Amounts and products of a completed document do not change",
      body: `<div class="inv2-form-grid"><label class="inv2-field">Due date<input class="inv2-input" type="date" name="due_date" value="${esc(s.due_date || "")}"></label><label class="inv2-field">Customer reference<input class="inv2-input" name="customer_ref" maxlength="80" value="${esc(s.customer_ref || "")}" placeholder="e.g. purchase order number"></label>${s.customer ? "" : `<div class="inv2-field wide">Customer<button type="button" class="inv2-btn" data-pick>Choose a customer</button></div>`}<label class="inv2-field wide">Note<textarea class="inv2-input" name="notes" rows="3" maxlength="1000" dir="auto">${esc(s.notes || "")}</textarea></label></div>`,
      onOpen(f) { f.querySelector("[data-pick]")?.addEventListener("click", async () => { const c = await window.TriplemInv2Parties.pickParty("customer"); if (c) { f.dataset.cust = c.id; f.querySelector("[data-pick]").textContent = c.name; } }); },
      async onSubmit(f) { await I().rpc("app_inv2_sale_details_save", { p_id: s.id, p: { due_date: f.due_date.value || null, customer_ref: f.customer_ref.value.trim(), notes: f.notes.value.trim(), ...(f.dataset.cust ? { customer_id: f.dataset.cust } : {}) } }); Shell().toast("Saved."); after && setTimeout(after, 30); } });
  }
  function voidDialog(s, after) {
    const op = I().opId(), paid = (s.payments || []).filter(p => p.direction === "in").reduce((a, p) => a + Number(p.amount), 0);
    I().dialog({ title: `Void ${s.doc_no}`, subtitle: I().money(s.total), submitLabel: "Void", danger: true,
      body: `<p class="inv2-note">The document stays in the list, marked as voided. A credit note takes back everything that was not returned yet: the stock goes back and the balance is corrected. This cannot be undone.</p><div class="inv2-form-grid"><label class="inv2-field wide">Reason *<input class="inv2-input" name="reason" maxlength="300" placeholder="e.g. Entered twice, wrong customer"></label>${paid ? `<label class="inv2-field wide">The money already paid<select class="inv2-input" name="refund"><option value="original">Give back the way it was paid</option>${s.customer ? `<option value="credit">Keep as credit of the customer</option>` : ""}</select></label>` : ""}</div>`,
      async onSubmit(f) { const reason = f.reason.value.trim(); if (!reason) throw new Error("Give a reason for voiding."); const r = await I().withApproval(g => I().rpc("app_inv2_sale_void", { p_client_op_id: op, p_void: { sale_id: s.id, reason, refund: f.refund?.value || "original", approval: g.void, session_id: session() } }), { subject: s.id, amount: Number(s.total) });
        Shell().notice({ tone: "ok", icon: "fa-ban", title: `${s.doc_no} voided`, text: `${r.credit_note ? `Credit note ${r.credit_note}. ` : ""}${Number(r.refunded) ? `Give back ${I().money(r.refunded)}.` : ""}` }); refreshAfter(after); setTimeout(() => openSale(s.id, after), 40); } });
  }
  function correctDialog(s, after) {
    const op = I().opId();
    I().dialog({ title: `Correct ${s.doc_no}`, submitLabel: "Correct",
      body: `<p class="inv2-note">A sent invoice is not changed. Triplem VIP voids ${esc(s.doc_no)} with a credit note and opens a new draft with the same content for you to correct.${Number(s.total) - Number(s.due) > 0 ? " What was already paid is moved to the new invoice." : ""}</p><label class="inv2-field">What was wrong? *<input class="inv2-input" name="reason" maxlength="300"></label>`,
      async onSubmit(f) { const reason = f.reason.value.trim(); if (!reason) throw new Error("Give a reason."); const r = await I().withApproval(g => I().rpc("app_inv2_invoice_correct", { p_client_op_id: op, p_fix: { sale_id: s.id, reason, approval: g.edit_invoices, void_approval: g.void } }), { subject: s.id, amount: Number(s.total) }); refreshAfter(after); setTimeout(() => window.TriplemInv2Invoices.openEditor(r.id, null, after), 40); } });
  }
  function payOutDialog(s, after) {
    const op = I().opId(), max = Number(s.open_credit);
    I().dialog({ title: `Pay out ${s.doc_no}`, submitLabel: "Pay out", body: `<div class="inv2-form-grid"><label class="inv2-field">Amount<input class="inv2-input" name="amt" type="number" min="0.01" max="${max}" step="0.01" value="${max}" inputmode="decimal"><small>${esc(I().money(max))} is left on this credit note.</small></label><label class="inv2-field">Method<select class="inv2-input" name="method">${Object.entries(Pr().METHOD).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join("")}</select></label><label class="inv2-field wide">Reference<input class="inv2-input" name="ref" maxlength="80"></label></div>`,
      async onSubmit(f) { const r = await I().withApproval(g => I().rpc("app_inv2_credit_refund", { p_client_op_id: op, p: { id: s.id, amount: r2(f.amt.value), method: f.method.value, reference: f.ref.value.trim(), approval: g.refund, session_id: session() } }), { subject: s.id }); Shell().toast(`${I().money(r.amount)} paid out (${r.doc_no}).`); refreshAfter(after); setTimeout(() => openSale(s.id, after), 40); } });
  }

  // ---- return and exchange -----------------------------------------------------------------------------------------------
  const REASONS = ["Changed mind", "Faulty", "Wrong item", "Wrong size", "Expired", "Damaged in transport", "Other"];
  function returnDialog(s, after, exchange = false) {
    const op = I().opId(), lines = s.lines.filter(l => Number(l.qty) > Number(l.returned_qty || 0)), unit = l => Number(l.line_total) / Number(l.qty), window0 = Number(I().config("returns", "days", 0)), age = Math.floor((Date.parse(I().today()) - Date.parse(s.doc_date)) / 864e5);
    I().dialog({ title: `${exchange ? "Exchange" : "Return items"} · ${s.doc_no}`, subtitle: s.customer ? s.customer.name : "Walk-in customer", wide: true, submitLabel: exchange ? "Choose the new items" : "Save return",
      body: `${window0 && age > window0 ? `<div class="inv2-alert inv2-alert-warn"><i class="fa-solid fa-calendar-xmark" aria-hidden="true"></i><div>This sale is ${age} days old. Returns are accepted within ${window0} days.</div></div>` : ""}
        <div class="inv2-ret-lines">${lines.map((l, i) => { const left = Number(l.qty) - Number(l.returned_qty || 0); return `<div class="inv2-ret-line" data-rl="${i}"><span class="inv2-prod"><span class="inv2-ico-tile sm">${I().iconHtml(l.icon_id || "general/package")}</span><span><strong dir="auto">${esc(l.description)}</strong><small>${I().qty(left)} can be returned · ${esc(I().money(unit(l)))} each</small></span></span>
          ${(l.serials || []).length ? `<fieldset class="inv2-serial-pick"><legend>Returned ${l.tracking === "imei" ? "IMEI" : "serial"}</legend>${l.serials.map(sn => `<label><input type="checkbox" name="sn${i}" value="${esc(sn)}"> <span class="mono">${esc(sn)}</span></label>`).join("")}</fieldset>` : `<div class="inv2-qty"><button type="button" data-less="${i}" aria-label="One less">−</button><input class="inv2-input" type="number" min="0" max="${left}" step="any" inputmode="decimal" name="q${i}" value="0" aria-label="Quantity returned"><button type="button" data-more1="${i}" aria-label="One more">+</button></div>`}
          <label class="inv2-field inv2-field-inline"><span class="inv2-sr">Condition</span><select class="inv2-input" name="c${i}"><option value="sellable">Back to stock</option><option value="damaged">Damaged, do not sell</option></select></label></div>`; }).join("")}</div>
        <div class="inv2-form-actions"><button type="button" class="inv2-btn small" data-all>Return everything</button></div>
        <div class="inv2-form-grid"><label class="inv2-field">Reason *<select class="inv2-input" name="rs"><option value="">— choose —</option>${REASONS.map(r => `<option>${r}</option>`).join("")}</select></label><label class="inv2-field">Details<input class="inv2-input" name="reason" maxlength="250" dir="auto"></label>
          ${exchange ? "" : `<label class="inv2-field">Refund<select class="inv2-input" name="method">${s.customer ? `<option value="">Store credit (customer's account)</option>` : ""}${Object.entries(Pr().METHOD).map(([k, v]) => `<option value="${k}"${(s.payments || []).find(p => p.direction === "in")?.method === k ? " selected" : ""}>${esc(v)}</option>`).join("")}</select></label><label class="inv2-field">Refund amount<input class="inv2-input" name="refund" type="number" min="0" step="0.01" inputmode="decimal"></label>`}</div>
        <div class="inv2-pay-sum" data-rsum></div>`,
      onOpen(f) {
        const sum = f.querySelector("[data-rsum]"), q = (l, i) => ((l.serials || []).length ? f.querySelectorAll(`[name="sn${i}"]:checked`).length / Number(l.factor || 1) : Number(f[`q${i}`].value || 0));
        const calc = () => { const tot = r2(lines.reduce((a, l, i) => a + r2(q(l, i) * unit(l)), 0)), due = Number(s.due || 0), back = r2(Math.max(0, tot - due)); f.dataset.value = tot;
          if (f.refund && !f.refund.dataset.touched) f.refund.value = f.method.value ? back.toFixed(2) : "";
          sum.innerHTML = `<div><span>Value of the returned items</span><strong>${esc(I().money(tot))}</strong></div>${due > 0 && !exchange ? `<p class="inv2-note">${esc(I().money(Math.min(due, tot)))} lowers what is still due on this sale; the rest is refunded.</p>` : ""}`; };
        f.addEventListener("input", e => { if (e.target === f.refund) f.refund.dataset.touched = "1"; calc(); }); f.addEventListener("change", calc); f.querySelector("[name=method]")?.addEventListener("change", () => { delete f.refund.dataset.touched; calc(); });
        f.querySelectorAll("[data-less],[data-more1]").forEach(b => b.addEventListener("click", () => { const i = b.dataset.less ?? b.dataset.more1, x = f[`q${i}`]; x.value = Math.max(0, Math.min(Number(x.max), Number(x.value || 0) + (b.dataset.less != null ? -1 : 1))); calc(); }));
        f.querySelector("[data-all]").addEventListener("click", () => { lines.forEach((l, i) => { if ((l.serials || []).length) f.querySelectorAll(`[name="sn${i}"]`).forEach(x => { x.checked = true; }); else f[`q${i}`].value = f[`q${i}`].max; }); calc(); }); calc();
      },
      async onSubmit(f) {
        const out = [], text = []; lines.forEach((l, i) => { const c = f[`c${i}`].value;
          if ((l.serials || []).length) { const sn = [...f.querySelectorAll(`[name="sn${i}"]:checked`)].map(x => x.value); if (sn.length) { out.push({ sale_line_id: l.id, qty: sn.length / Number(l.factor || 1), serials: sn, restock: c }); text.push(`${sn.length} × ${l.description}`); } }
          else { const q = Number(f[`q${i}`].value || 0); if (q > 0) { if (q > Number(f[`q${i}`].max)) throw new Error(`Only ${f[`q${i}`].max} of ${l.description} can be returned.`); out.push({ sale_line_id: l.id, qty: q, restock: c }); text.push(`${I().qty(q)} × ${l.description}`); } } });
        if (!out.length) throw new Error("Choose what is being returned."); if (!f.rs.value) throw new Error("Choose a reason."); const reason = [f.rs.value, f.reason.value.trim()].filter(Boolean).join(": ");
        if (exchange) { setTimeout(() => window.TriplemInv2Pos.startExchange({ sale_id: s.id, doc_no: s.doc_no, lines: out, reason, value: Number(f.dataset.value), text: text.join(", ").slice(0, 90) }, s.customer), 30); return; }
        const refund = f.method.value && Number(f.refund.value) > 0 ? [{ method: f.method.value, amount: r2(f.refund.value) }] : [], p = { sale_id: s.id, reason, lines: out, refund, session_id: session() }; let r;
        try { r = await I().withApproval(g => I().rpc("app_inv2_sale_return", { p_client_op_id: op, p_return: { ...p, approval: g.refund } }), { subject: s.id, amount: Number(f.dataset.value) }); }
        catch (e) { if (!Off().isNetworkError(e)) throw e; if (!I().can("refund")) throw new Error("A refund needs a manager and the connection."); await Off().queueOp({ op, kind: "return", payload: { ...p, location_id: s.location_id || I().location(), doc_date: I().today() }, summary: { total: Number(f.dataset.value), text: s.doc_no, customer: s.customer?.name || "" } }); Shell().notice({ tone: "ok", icon: "fa-rotate-left", title: "Return saved on this device", text: `${refund.length ? `Give back ${I().money(refund[0].amount)}. ` : ""}It is sent when the connection is back.` }); after && after(); return; }
        Shell().notice({ tone: "ok", icon: "fa-rotate-left", title: `${r.doc_no} saved`, text: `${Number(r.refunded) ? `Give back ${I().money(r.refunded)}. ` : ""}${Number(r.credited) > 0 ? `${I().money(r.credited)} credited.` : ""}`, actions: [["Print", async () => Prn().printDoc(await getDoc(r.id), { kind: "receipt" })]] });
        refreshAfter(after); setTimeout(() => openSale(r.id, after), 40);
      } });
  }

  // ---- Outstanding Balances --------------------------------------------------------------
  let OUT_KIND = "customer";
  async function renderOutstanding(el) {
    await I().loadBoot();
    if (I().needsSetup(el)) return;
    el.innerHTML = `
      <div class="inv2-section-head"><h1><i class="fa-solid fa-scale-balanced" aria-hidden="true"></i> Outstanding Balances</h1></div>
      <div class="inv2-toolbar"><div class="inv2-seg inv2-seg-lg" role="tablist">${[["customer", "Customers owe you"], ["supplier", "You owe suppliers"]].map(([k, v]) => `<button type="button" role="tab" data-k="${k}" aria-selected="${OUT_KIND === k}">${v}</button>`).join("")}</div></div>
      <div class="inv2-summary-strip" data-sum></div>
      <section class="inv2-card inv2-table-card"><div data-rows><div class="inv2-loading"><i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i></div></div></section>`;
    el.querySelectorAll("[data-k]").forEach(b => b.addEventListener("click", () => { OUT_KIND = b.dataset.k; el.querySelectorAll("[data-k]").forEach(x => x.setAttribute("aria-selected", String(x === b))); outRows(el); }));
    await outRows(el);
  }
  async function outRows(el) {
    const box = el.querySelector("[data-rows]"), sum = el.querySelector("[data-sum]");
    let r;
    try { r = await I().rpc("app_inv2_outstanding", { p_kind: OUT_KIND }); } catch (e) { box.innerHTML = `<div class="inv2-alert inv2-alert-error">${esc(e.message || e)}</div>`; return; }
    const rows = r.rows || [];
    const t = k => rows.reduce((a, x) => a + Number(x[k] || 0), 0);
    sum.innerHTML = [["Total", t("balance")], ["Not yet due", t("due_now")], ["1–30 days late", t("d30")], ["31–60 days", t("d60")], ["Over 60 days", t("d90") + t("d90plus")]]
      .map(([k, v], i) => `<div class="inv2-strip-item ${i > 1 && v > 0 ? (i > 2 ? "bad" : "warn") : ""}"><i class="fa-solid ${i === 0 ? "fa-scale-balanced" : "fa-clock"}" aria-hidden="true"></i><span>${k}</span><strong>${esc(I().money(v))}</strong></div>`).join("");
    if (!rows.length) { box.innerHTML = `<div class="inv2-empty inv2-empty-ok"><i class="fa-solid fa-circle-check" aria-hidden="true"></i><p>Nothing outstanding.</p></div>`; return; }
    box.innerHTML = `<div class="inv2-table inv2-table-aging" role="table">
      <div class="inv2-tr inv2-th" role="row"><span>${OUT_KIND === "customer" ? "Customer" : "Supplier"}</span><span class="num">Not due</span><span class="num">1–30</span><span class="num">31–60</span><span class="num">61–90</span><span class="num">90+</span><span class="num">Balance</span></div>
      ${rows.map((x, i) => `<button type="button" class="inv2-tr" role="row" data-open="${i}"><span class="inv2-prod"><span class="inv2-ico-tile sm"><i class="fa-solid ${OUT_KIND === "customer" ? "fa-user" : "fa-truck"}" aria-hidden="true"></i></span><span><strong dir="auto">${esc(x.name)}</strong><small>${esc(x.phone || "")}${x.oldest ? ` · oldest due ${esc(x.oldest)}` : ""}</small></span></span>
        ${["due_now", "d30", "d60", "d90", "d90plus"].map(k => `<span class="num">${Number(x[k]) ? esc(I().money(x[k])) : "—"}</span>`).join("")}
        <span class="num"><strong class="${Number(x.balance) > 0 ? "warn" : "ok"}">${esc(I().money(x.balance))}</strong></span></button>`).join("")}</div>`;
    box.querySelectorAll("[data-open]").forEach(b => b.addEventListener("click", () => window.TriplemInv2Parties.openParty(OUT_KIND, rows[Number(b.dataset.open)].id, () => outRows(el))));
  }

  function init() { const sh = Shell(); if (!sh) return; sh.register("orders", { render: renderOrders }); sh.register("outstanding", { render: renderOutstanding }); }
  window.TriplemInv2Sales = { openSale, returnDialog, getDoc, findByNumber, withOffline, offlineRows, docColumns, docExport, openRow, badge, strip, STATE, TYPE };
  if (window.TriplemInventoryV2Shell) init(); else document.addEventListener("DOMContentLoaded", init);
})();
