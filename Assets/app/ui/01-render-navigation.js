/* Modularized from script.js lines 17623-21688 — renderAll and navigation shell. Load order must be preserved. */
function renderAll(){
  // Keep offline edits visible after any data reload (cheap no-op when none are queued).
  if (state.offlineSync?.pendingPatchCount > 0 && typeof reapplyOfflinePatchesToLoadedEntries === "function") {
    try { reapplyOfflinePatchesToLoadedEntries(); } catch (_) {}
  }
  invalidateExpenseAccountsSyncCache();
  renderOverviewCards();
  renderLoanSelectors();
  renderGoodsSelectors();
  renderLoanCards(els.givenList, "given", "given");
  renderLoanCards(els.receivedList, "given", "received");
  renderLoanCards(els.takenList, "taken", "taken", {
    groupFilter: group => !group.rows.some(row => hasInstallmentTag(row.note) || hasGoodsTag(row.note) || hasExpenseAccountTag(row.note)) && group.person_name !== "SYSTEM"
  });
  renderLoanCards(els.returnedList, "taken", "returned", {
    groupFilter: group => !group.rows.some(row => hasInstallmentTag(row.note) || hasGoodsTag(row.note) || hasExpenseAccountTag(row.note)) && group.person_name !== "SYSTEM"
  });
  renderInstallmentPlans();
  renderInventoryList();
  renderExpensesList();
  renderExpenseOverviewWallets();
  syncLegacyFixAllButtons();
}


function installmentStatusBadgeClass(status){
  const value = String(status || "").toLowerCase();
  if (value === "closed" || value === "paid") return "green";
  if (value === "overdue") return "red";
  if (value === "partial") return "orange";
  return "blue";
}

function renderInstallmentPlans(){
  const container = els.installmentsList;
  if (!container) return;
  let plans = getInstallmentPlanGroups();
  const searchTerm = String(state.search.installments || "").trim().toLowerCase();
  if (searchTerm) {
    plans = plans.filter(plan => `${plan.person_name || ""} ${plan.principal?.notes || ""}`.toLowerCase().includes(searchTerm));
  }
  const statusFilter = String(state.statusFilter.installments || "All");
  if (statusFilter === "Active") plans = plans.filter(plan => plan.remaining > 0.00000001);
  if (statusFilter === "Closed") plans = plans.filter(plan => plan.remaining <= 0.00000001);
  const currencyFilter = String(state.currencyFilter.installments || "All");
  if (currencyFilter !== "All") plans = plans.filter(plan => plan.currency === currencyFilter);

  if (!plans.length){
    container.innerHTML = `<div class="empty">No installment plans found.</div>`;
    return;
  }

  container.innerHTML = plans.map(plan => {
    const schedule = plan.schedule;
    const status = plan.status;
    const statusClass = installmentStatusBadgeClass(status);
    const downPayment = Number(plan.downPayment || schedule?.downPayment || 0);
    const monthlyLabel = schedule
      ? `${money(schedule.installmentAmount, plan.currency)}${schedule.lastAmount !== schedule.installmentAmount ? ` · last ${money(schedule.lastAmount, plan.currency)}` : ""}`
      : "Open balance";
    const progressLabel = schedule
      ? `${schedule.paidCount}/${schedule.count} paid`
      : `${plan.payments.length} payment${plan.payments.length === 1 ? "" : "s"}`;
    const paidPct = plan.principalTotal > 0
      ? Math.min(100, Math.round((plan.paidTotal / plan.principalTotal) * 100))
      : 0;
    const next = schedule?.nextOpen;
    const nextLabel = next
      ? `#${next.index} · ${displayDate(next.dueDate)}`
      : (plan.remaining > 0 ? "Open balance" : "Paid in full");
    const needsSchedule = !schedule;
    const pendingPlanEntry = [plan.principal, ...(plan.payments || [])].find(row =>
      row?.id && typeof hasPendingOfflineEntity === "function" && hasPendingOfflineEntity(row.id)
    );
    const pendingPlanId = pendingPlanEntry?.id || "";

    return `
      <article class="loan installment-plan-card" data-group-id="${escapeHtml(plan.group_id)}" tabindex="0" role="button" aria-label="Open installment plan for ${escapeHtml(plan.person_name || "plan")}">
        <div class="ip-card">
          <div class="ip-card-head">
            <div class="ip-card-title">
              <div class="loan-name">
                <i class="fa-solid fa-calendar-check"></i>
                <span>${escapeHtml(plan.person_name || "Unnamed plan")}</span>
                <span class="badge ${statusClass}">${escapeHtml(status)}</span>
                ${needsSchedule ? `<span class="badge orange">Needs schedule</span>` : ""}
                ${pendingPlanId && typeof offlinePendingBadgeHtml === "function" ? offlinePendingBadgeHtml(pendingPlanId) : ""}
              </div>
              <div class="ip-card-meta">
                <span>${escapeHtml(displayDate(plan.loan_date || "—"))}</span>
                <span>${currencySymbolHtml(plan.currency || "")}</span>
                <span>${escapeHtml(progressLabel)}</span>
                <span>${schedule ? `${monthlyLabel} / mo` : escapeHtml(monthlyLabel)}</span>
                ${downPayment > 0 ? `<span>Down ${money(downPayment, plan.currency)}</span>` : ""}
              </div>
            </div>
            <div class="ip-card-actions">
              <div class="card-action-grid card-action-grid--single" role="group" aria-label="Plan actions">
                ${pendingPlanId && typeof offlineSyncButtonHtml === "function" ? offlineSyncButtonHtml(pendingPlanId) : ""}
                <div class="menu-wrap">
                  <button class="icon-btn ghost menu-trigger person-menu-btn" type="button" aria-label="More actions" title="More actions" data-person-menu="${escapeHtml(plan.group_id)}" aria-expanded="false"><i class="fa-solid fa-ellipsis-vertical" aria-hidden="true"></i></button>
                  <div class="menu-dropdown" data-person-menu-panel="${escapeHtml(plan.group_id)}">
                    <button class="menu-item installmentActionBtn" type="button" data-action="details" data-group-id="${escapeHtml(plan.group_id)}"><i class="fa-solid fa-chart-pie"></i> View charts</button>
                    <button class="menu-item installmentActionBtn" type="button" data-action="schedule" data-group-id="${escapeHtml(plan.group_id)}"><i class="fa-solid fa-list-ol"></i> View schedule</button>
                    ${teamCanShowEdit("entries") ? `<button class="menu-item installmentActionBtn" type="button" data-action="edit" data-group-id="${escapeHtml(plan.group_id)}"><i class="fa-solid fa-pen-to-square"></i> Edit plan / schedule</button>` : ""}
                    <button class="menu-item installmentActionBtn" type="button" data-action="pay" data-group-id="${escapeHtml(plan.group_id)}"><i class="fa-solid fa-money-bill"></i> Pay installment</button>
                    <button class="menu-item installmentActionBtn" type="button" data-action="reminder" data-group-id="${escapeHtml(plan.group_id)}"><i class="fa-solid fa-bell"></i> Reminder</button>
                    <button class="menu-item installmentActionBtn" type="button" data-action="pdf" data-group-id="${escapeHtml(plan.group_id)}"><i class="fa-solid fa-file-pdf"></i> Download statement</button>
                    ${teamCanShowDelete("entries") ? `<button class="menu-item danger installmentActionBtn" type="button" data-action="delete" data-person="${encodeURIComponent(plan.person_name || "")}" data-direction="taken"><i class="fa-solid fa-trash"></i> Delete Record</button>` : ""}
                  </div>
                </div>
              </div>
            </div>
          </div>
          <div class="ip-card-metrics">
            <div class="ip-metric"><small>Total</small><strong>${money(plan.principalTotal, plan.currency)}</strong></div>
            <div class="ip-metric"><small>Paid</small><strong>${money(plan.paidTotal, plan.currency)}</strong></div>
            <div class="ip-metric"><small>Remaining</small><strong>${money(plan.remaining, plan.currency)}</strong></div>
            <div class="ip-metric"><small>Next</small><strong>${escapeHtml(nextLabel)}</strong></div>
          </div>
          <div class="ip-progress">
            <div class="ip-progress-track"><div class="ip-progress-fill" style="width:${paidPct}%"></div></div>
            <div class="ip-progress-label"><span>${paidPct}% paid</span><span>Tap to open</span></div>
          </div>
        </div>
      </article>
    `;
  }).join("");

  container.querySelectorAll(".installment-plan-card").forEach(card => {
    const open = () => openInstallmentItemDetailsOverlay(card.dataset.groupId);
    card.addEventListener("click", e => {
      if (e.target.closest(".menu-wrap, .menu-dropdown, .person-menu-btn, .installmentActionBtn, button, a")) return;
      open();
    });
    card.addEventListener("keydown", e => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        open();
      }
    });
  });
  container.querySelectorAll(".person-menu-btn").forEach(btn => {
    btn.addEventListener("click", e => {
      e.preventDefault();
      e.stopPropagation();
      // The installment menu is temporarily portaled to <body> while open so it
      // cannot paint behind glass cards. Resolve it globally as well as locally,
      // otherwise a second click cannot find the already-portaled panel to close it.
      const menuKey = String(btn.dataset.personMenu || "");
      const localPanel = btn.closest(".menu-wrap")?.querySelector(".menu-dropdown");
      const panel = localPanel || Array.from(document.querySelectorAll("[data-person-menu-panel]")).find(
        candidate => String(candidate.dataset.personMenuPanel || "") === menuKey
      );
      if (!panel) return;
      document.querySelectorAll(".menu-dropdown.open").forEach(openPanel => {
        if (openPanel !== panel) openPanel.classList.remove("open");
      });
      document.querySelectorAll(".menu-trigger[aria-expanded='true']").forEach(trigger => {
        if (trigger !== btn) trigger.setAttribute("aria-expanded", "false");
      });
      const nowOpen = panel.classList.toggle("open");
      btn.setAttribute("aria-expanded", nowOpen ? "true" : "false");
      const wrap = btn.closest(".menu-wrap");
      wrap?.classList.toggle("open", nowOpen);
      document.querySelectorAll(".menu-wrap.open").forEach(openWrap => {
        if (openWrap !== wrap) openWrap.classList.remove("open");
      });
      if (!nowOpen) {
        if (typeof restorePortaledFixedMenuDropdown === "function") restorePortaledFixedMenuDropdown(panel);
        return;
      }
      if (nowOpen) {
        panel.style.visibility = "hidden";
        panel.classList.add("open");
        if (typeof positionFixedMenuDropdown === "function") {
          positionFixedMenuDropdown(panel, btn, { minWidth: 200, portal: true });
        } else {
          const rect = btn.getBoundingClientRect();
          panel.style.top = `${rect.bottom + 6}px`;
          panel.style.left = `${rect.right - panel.offsetWidth}px`;
          if (rect.right - panel.offsetWidth < 10) {
            panel.style.left = `${Math.max(10, rect.left)}px`;
          }
        }
        panel.style.visibility = "";
      }
    });
  });
  container.querySelectorAll(".installmentActionBtn").forEach(btn => {
    btn.addEventListener("click", async e => {
      e.preventDefault();
      e.stopPropagation();
      document.querySelectorAll(".menu-dropdown.open").forEach(panel => panel.classList.remove("open"));
      document.querySelectorAll(".menu-wrap.open").forEach(wrap => wrap.classList.remove("open"));
      document.querySelectorAll(".menu-trigger[aria-expanded='true']").forEach(trigger => trigger.setAttribute("aria-expanded", "false"));
      const action = btn.dataset.action;
      if (action === "details") openInstallmentItemDetailsOverlay(btn.dataset.groupId);
      if (action === "schedule") openInstallmentPlanOverlay(btn.dataset.groupId);
      if (action === "edit") openInstallmentEditModal(btn.dataset.groupId);
      if (action === "pay") openInstallmentPaymentModal(btn.dataset.groupId);
      if (action === "reminder") {
        try { await window.openInstallmentReminderModal(btn.dataset.groupId); }
        catch (err) { alert(err?.message || "Could not open reminder."); }
      }
      if (action === "pdf") await downloadInstallmentPlanPDF(btn.dataset.groupId);
      if (action === "delete") await deletePersonRecords(btn.dataset.person, btn.dataset.direction);
    });
  });
}

function renderInstallmentPlanOverlayBody(plan){
  const schedule = plan.schedule;
  const needsSchedule = !schedule;
  const next = schedule?.nextOpen;
  const currency = plan.currency || plan.principal?.currency || "AED";
  const principalTotal = Number(plan.principalTotal ?? plan.principal?.principal_amount ?? 0);
  const downPayment = Number(plan.downPayment ?? schedule?.downPayment ?? 0);
  const paidTotal = Number(
    plan.paidTotal ??
    schedule?.paidTotal ??
    (plan.payments || []).reduce((sum, row) => sum + Number(row.action_amount || 0), 0)
  );
  const remaining = Number(
    plan.remaining ??
    schedule?.remainingTotal ??
    Math.max(principalTotal - paidTotal, 0)
  );
  const status = plan.status || schedule?.planStatus || (remaining <= 0 ? "Closed" : paidTotal > 0 ? "Partial" : "Open");
  const progressLabel = schedule
    ? `${schedule.paidCount}/${schedule.count} paid`
    : `${(plan.payments || []).length} payment${(plan.payments || []).length === 1 ? "" : "s"}`;
  const paidPct = principalTotal > 0
    ? Math.min(100, Math.round((paidTotal / principalTotal) * 100))
    : 0;

  const scheduleRows = schedule
    ? schedule.slots.map(slot => `
        <div class="ipo-row ${slot.balance > 0.00000001 ? "is-open" : "is-done"}">
          <div class="ipo-row-main">
            <strong>#${slot.index}</strong>
            <span>${escapeHtml(displayDate(slot.dueDate))}</span>
            <span class="badge ${installmentStatusBadgeClass(slot.status)}">${escapeHtml(slot.status)}</span>
          </div>
          <div class="ipo-row-amt">
            <span>${money(slot.paid, currency)} / ${money(slot.scheduled, currency)}</span>
            ${slot.balance > 0.00000001
              ? `<button class="tiny ghost installmentPayBalanceBtn" type="button" data-group-id="${escapeHtml(plan.group_id)}" data-amount="${slot.balance}">Pay ${money(slot.balance, currency)}</button>`
              : `<em>Clear</em>`}
          </div>
        </div>
      `).join("")
    : `<div class="ip-empty">No monthly schedule yet. Set one to track each installment.</div>`;

  const paymentRows = (plan.payments || []).slice().sort((a, b) => dateStamp(b.action_date) - dateStamp(a.action_date)).map(row => {
    const rowMeta = installmentMetaFromNotes(row.notes);
    const isDownPayment = String(rowMeta.paymentType || "").toLowerCase() === "down_payment";
    const alloc = parseInstallmentAllocation(rowMeta.allocation);
    const allocText = alloc.length
      ? alloc.map(a => `#${a.index}`).join(" · ")
      : (isDownPayment ? "Before schedule" : (schedule ? "—" : "Balance"));
    const paymentActions = !isDownPayment && row.id
      ? `<div class="card-action-grid" role="group" aria-label="Payment actions">
          ${window.TriplemAttachments ? TriplemAttachments.iconForId(row.id, "") : ""}
          ${typeof offlineSyncButtonHtml === "function" ? offlineSyncButtonHtml(row.id) : ""}
          ${teamCanShowEdit("entries") ? `<button class="icon-btn ghost installmentPaymentEditBtn" type="button" data-payment-id="${escapeHtml(row.id)}" title="Edit payment" aria-label="Edit payment"><i class="fa-solid fa-pen-to-square" aria-hidden="true"></i></button>` : ""}
          ${teamCanShowDelete("entries") ? `<button class="icon-btn ghost installmentPaymentDeleteBtn" type="button" data-payment-id="${escapeHtml(row.id)}" data-group-id="${escapeHtml(plan.group_id)}" title="Delete payment" aria-label="Delete payment"><i class="fa-solid fa-trash" aria-hidden="true"></i></button>` : ""}
        </div>`
      : "";
    return `
      <div class="ipo-row">
        <div class="ipo-row-main">
          <strong>${escapeHtml(displayDate(row.action_date || "—"))}</strong>
          <span>${escapeHtml(isDownPayment ? "Down payment" : (row.entry_kind === "full" ? "Final" : "Partial"))}</span>
          <span class="ipo-muted">${escapeHtml(allocText)}</span>
        </div>
        <div class="ipo-row-amt">
          <strong>${money(row.action_amount || 0, currency)}</strong>
          ${paymentActions}
        </div>
      </div>
    `;
  }).join("") || `<div class="ip-empty">No payments yet.</div>`;

  return `
    <div class="ipo-summary">
      <div><small>Total</small><strong>${money(principalTotal, currency)}</strong></div>
      ${downPayment > 0 ? `<div><small>Down payment</small><strong>${money(downPayment, currency)}</strong></div>` : ""}
      <div><small>Paid</small><strong>${money(paidTotal, currency)}</strong></div>
      <div><small>Left</small><strong>${money(remaining, currency)}</strong></div>
      <div><small>Status</small><strong><span class="badge ${installmentStatusBadgeClass(status)}">${escapeHtml(status)}</span></strong></div>
    </div>
    <div class="ipo-progress">
      <div class="ip-progress-track"><div class="ip-progress-fill" style="width:${paidPct}%"></div></div>
      <div class="ipo-progress-meta">
        <span>${paidPct}% · ${escapeHtml(progressLabel)}</span>
        <span>${next ? `Next #${next.index} · ${money(next.balance, currency)}` : (remaining > 0 ? "Open balance" : "Complete")}</span>
      </div>
    </div>
    <div class="ipo-actions">
      ${teamCanShowEdit("entries") ? `<button class="btn ghost tiny installmentOverlayBtn" type="button" data-action="edit" data-group-id="${escapeHtml(plan.group_id)}">${needsSchedule ? "Set schedule" : "Edit"}</button>` : ""}
      ${remaining > 0 ? `<button class="btn primary tiny installmentOverlayBtn" type="button" data-action="pay" data-group-id="${escapeHtml(plan.group_id)}">Pay</button>` : ""}
      <button class="btn ghost tiny installmentOverlayBtn pdf-icon-btn" type="button" data-action="pdf" data-group-id="${escapeHtml(plan.group_id)}"><i class="fa-solid fa-file-pdf" aria-hidden="true"></i> PDF</button>
    </div>
    <div class="ipo-tabs" role="tablist">
      <button class="ipo-tab active" type="button" data-ipo-tab="schedule">Schedule${schedule ? ` (${schedule.count})` : ""}</button>
      <button class="ipo-tab" type="button" data-ipo-tab="payments">Payments (${(plan.payments || []).length})</button>
    </div>
    <div class="ipo-panel active" data-ipo-panel="schedule">${scheduleRows}</div>
    <div class="ipo-panel" data-ipo-panel="payments">${paymentRows}</div>
  `;
}

function openInstallmentPlanOverlay(groupId){
  const plan = getInstallmentPlanGroup(groupId);
  if (!plan || !els.installmentPlanModal || !els.installmentPlanBody) {
    alert("Installment plan not found.");
    return;
  }
  if (els.installmentPlanTitle) els.installmentPlanTitle.textContent = plan.person_name || "Installment plan";
  if (els.installmentPlanDesc) {
    const started = displayDate(plan.loan_date || "—");
    const downPayment = Number(plan.downPayment || plan.schedule?.downPayment || 0);
    els.installmentPlanDesc.innerHTML = plan.schedule
      ? `${escapeHtml(String(plan.schedule.count))} installments${downPayment > 0 ? ` · down payment ${money(downPayment, plan.currency)}` : ""} · started ${escapeHtml(started)}`
      : `Legacy plan · started ${escapeHtml(started)}`;
  }
  els.installmentPlanBody.innerHTML = renderInstallmentPlanOverlayBody(plan);
  els.installmentPlanBody.dataset.groupId = plan.group_id;

  els.installmentPlanBody.querySelectorAll(".ipo-tab").forEach(tab => {
    tab.addEventListener("click", () => {
      const key = tab.dataset.ipoTab;
      els.installmentPlanBody.querySelectorAll(".ipo-tab").forEach(t => t.classList.toggle("active", t === tab));
      els.installmentPlanBody.querySelectorAll(".ipo-panel").forEach(panel => {
        panel.classList.toggle("active", panel.dataset.ipoPanel === key);
      });
    });
  });
  els.installmentPlanBody.querySelectorAll(".installmentOverlayBtn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const action = btn.dataset.action;
      const id = btn.dataset.groupId;
      if (action === "edit") {
        closeModal("installmentPlanModal");
        openInstallmentEditModal(id);
      }
      if (action === "pay") {
        closeModal("installmentPlanModal");
        openInstallmentPaymentModal(id);
      }
      if (action === "pdf") await downloadInstallmentPlanPDF(id);
    });
  });
  els.installmentPlanBody.querySelectorAll(".installmentPayBalanceBtn").forEach(btn => {
    btn.addEventListener("click", () => {
      closeModal("installmentPlanModal");
      openInstallmentPaymentModal(btn.dataset.groupId, Number(btn.dataset.amount || 0));
    });
  });
  els.installmentPlanBody.querySelectorAll(".installmentPaymentEditBtn").forEach(btn => {
    btn.addEventListener("click", () => {
      closeModal("installmentPlanModal");
      openEditModal(btn.dataset.paymentId);
    });
  });
  els.installmentPlanBody.querySelectorAll(".installmentPaymentDeleteBtn").forEach(btn => {
    btn.addEventListener("click", async () => {
      const groupId = btn.dataset.groupId;
      const deleted = await deleteInstallmentPayment(btn.dataset.paymentId);
      if (!deleted) return;
      const refreshedPlan = getInstallmentPlanGroup(groupId);
      if (!refreshedPlan) {
        closeModal("installmentPlanModal");
        return;
      }
      openInstallmentPlanOverlay(groupId);
      const paymentsTab = els.installmentPlanBody.querySelector('[data-ipo-tab="payments"]');
      if (paymentsTab) paymentsTab.click();
    });
  });

  els.installmentPlanModal.classList.remove("hide");
  els.installmentPlanModal.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
}

async function downloadInstallmentPlanPDF(groupId){
  const plan = getInstallmentPlanGroup(groupId);
  if (!plan){
    alert("Installment plan not found.");
    return;
  }
  if (!window.jspdf){
    alert("PDF library loading. Please try again.");
    return;
  }
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();
  await loadCustomFontsForPdf(doc);
  const logoData = await getPdfLogo();
  const title = "Installment Plan Statement";
  const subtitle = plan.person_name || plan.principal?.person_name || "Plan";
  const currency = plan.currency || "AED";
  const formatMon = (amt) => formatPdfAmount(amt, currency);
  const schedule = plan.schedule;
  const principalTotal = Number(plan.principalTotal ?? plan.principal?.principal_amount ?? 0);
  const downPayment = Number(plan.downPayment ?? schedule?.downPayment ?? 0);
  const financedAmount = Number(plan.financedAmount ?? schedule?.financedAmount ?? Math.max(principalTotal - downPayment, 0));
  const paidTotal = Number(
    plan.paidTotal ??
    schedule?.paidTotal ??
    plan.payments.reduce((sum, row) => sum + Number(row.action_amount || 0), 0)
  );
  const remaining = Number(
    plan.remaining ??
    schedule?.remainingTotal ??
    Math.max(principalTotal - paidTotal, 0)
  );
  const status = plan.status || schedule?.planStatus || (remaining <= 0 ? "Closed" : paidTotal > 0 ? "Partial" : "Open");
  const monthlyLabel = schedule
    ? (schedule.lastAmount !== schedule.installmentAmount
      ? `${formatMon(schedule.installmentAmount)} (last ${formatMon(schedule.lastAmount)})`
      : formatMon(schedule.installmentAmount))
    : "Open balance";
  const nextDue = schedule?.nextOpen;

  drawPdfHeader(doc, logoData, title, subtitle);
  const partiesBottom = drawCompactPdfPartiesAndMeta(doc, {
    rightLabel: "CLIENT",
    partyName: subtitle,
    meta: [
      { label: "Start date", value: displayDate(plan.loan_date || plan.principal?.loan_date || "—") },
      { label: "Currency", value: pdfCurrencyLabel(currency) },
      { label: "Installments", value: schedule ? String(schedule.count) : "Legacy" },
      ...(downPayment > 0 ? [{ label: "Down payment", value: formatMon(downPayment) }] : []),
      ...(downPayment > 0 ? [{ label: "Financed", value: formatMon(financedAmount) }] : []),
      { label: "Monthly", value: schedule ? formatMon(schedule.installmentAmount) : "—" }
    ]
  });

  let y = partiesBottom + 7;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text(schedule ? "Installment schedule" : "Payment history", 14, y);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    schedule
      ? `${downPayment > 0 ? `Down payment ${formatMon(downPayment)} recorded before the monthly schedule. ` : ""}Each installment once - due date, amount due, amount paid, and open balance.`
      : "All payments on this plan in date order.",
    14,
    y + 4
  );
  y += 8;

  if (schedule){
    const slotNotes = collectInstallmentSlotNotes(schedule, plan.payments || []);
    doc.autoTable({
      startY: y,
      head: [["#", "Due date", "Amount due", "Paid", "Balance", "Status", "Notes"]],
      body: schedule.slots.map(slot => [
        String(slot.index),
        displayDate(slot.dueDate),
        formatMon(slot.scheduled),
        formatMon(slot.paid),
        formatMon(slot.balance),
        slot.status,
        slotNotes.get(slot.index) || "—"
      ]),
      theme: "grid",
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontStyle: "bold", fontSize: 6.8 },
      styles: { font: "helvetica", fontSize: 6.8, cellPadding: 1.3, overflow: "linebreak", valign: "middle" },
      tableWidth: 182,
      columnStyles: {
        0: { cellWidth: 9, halign: "center" },
        1: { cellWidth: 22 },
        2: { cellWidth: 24, halign: "right" },
        3: { cellWidth: 22, halign: "right" },
        4: { cellWidth: 22, halign: "right" },
        5: { cellWidth: 20, halign: "center" },
        6: { cellWidth: 63 }
      },
      margin: { top: 42, bottom: 42, left: 14, right: 14 },
      didDrawPage: () => drawPdfHeaderAndFooter(doc, logoData, title, subtitle, false)
    });
  } else {
    let running = principalTotal;
    const rows = plan.payments
      .slice()
      .sort((a, b) => dateStamp(a.action_date) - dateStamp(b.action_date))
      .map(row => {
        running = Math.max(running - Number(row.action_amount || 0), 0);
        return [
          displayDate(row.action_date || "—"),
          row.entry_kind === "full" ? "Final payment" : "Partial payment",
          formatMon(row.action_amount || 0),
          formatMon(running),
          cleanInstallmentDisplayNote(row.notes) || "—"
        ];
      });
    doc.autoTable({
      startY: y,
      head: [["Date", "Type", "Amount", "Balance after", "Notes"]],
      body: rows.length ? rows : [["—", "No payments yet", "—", formatMon(principalTotal), "—"]],
      theme: "grid",
      headStyles: { fillColor: [15, 23, 42], textColor: 255, fontStyle: "bold", fontSize: 7.4 },
      styles: { font: "helvetica", fontSize: 7.5, cellPadding: 1.6, overflow: "linebreak" },
      tableWidth: 182,
      columnStyles: {
        0: { cellWidth: 28 },
        1: { cellWidth: 34 },
        2: { cellWidth: 32,halign: "right" },
        3: { cellWidth: 34,halign: "right" },
        4: { cellWidth: 54 }
      },
      margin: { top: 42, bottom: 42, left: 14, right: 14 },
      didDrawPage: () => drawPdfHeaderAndFooter(doc, logoData, title, subtitle, false)
    });
  }

  const pageHeight = doc.internal.pageSize.getHeight();
  const footerSafeY = pageHeight - 38;
  const summaryNeeded = downPayment > 0 ? 72 : 54;
  let summaryTop = (doc.lastAutoTable?.finalY || y) + 8;
  if (summaryTop + summaryNeeded > footerSafeY) {
    doc.addPage();
    drawPdfHeaderAndFooter(doc, logoData, title, subtitle, false);
    summaryTop = 48;
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.2);
  doc.setTextColor(15, 23, 42);
  doc.text("Plan summary", 14, summaryTop);

  drawCompactPdfTotals(doc, summaryTop + 5, [
    { label: "Plan total", value: formatMon(principalTotal) },
    ...(downPayment > 0 ? [{ label: "Down payment", value: formatMon(downPayment) }] : []),
    ...(downPayment > 0 ? [{ label: "Financed amount", value: formatMon(financedAmount) }] : []),
    { label: "Monthly installment", value: monthlyLabel },
    {
      label: "Progress",
      value: schedule
        ? `${schedule.paidCount} of ${schedule.count} paid`
        : `${plan.payments.length} payment${plan.payments.length === 1 ? "" : "s"}`
    },
    { label: "Total paid", value: formatMon(paidTotal) },
    {
      label: "Next due",
      value: nextDue
        ? `#${nextDue.index} · ${displayDate(nextDue.dueDate)} · ${formatMon(nextDue.balance)}`
        : (remaining > 0 ? "Open balance" : "Fully paid")
    },
    { label: "Status", value: status },
    { label: "Remaining balance", value: formatMon(remaining), strong: true }
  ]);

  doc.save(`Installment_Plan_${String(subtitle).replace(/\s+/g, "_")}.pdf`);
}
function syncLoanModeSwitch(tab){
  const mode = (tab === "taken" || tab === "returned") ? "taken" : "given";
  document.querySelectorAll(".loan-mode-btn").forEach(btn => {
    const isActive = btn.dataset.loanMode === mode;
    btn.classList.toggle("active", isActive);
    btn.setAttribute("aria-selected", isActive ? "true" : "false");
  });
}


const WORKSPACE_HOME_TAB = "home";

function workspaceTabKey(tab){
  const key = String(tab || "").trim();
  return ["given", "received", "taken", "returned", "loans"].includes(key) ? "loans" : key;
}

function getWorkspaceVisibleTabButtons(){
  return Array.from(document.querySelectorAll("#app > .tabs .tab[data-tab]"))
    .filter(btn => {
      const key = String(btn.dataset.tab || "").trim();
      if (!key || key === "messages" || key === "about") return false;
      // Inventory V1 switched off by the Main Admin (Inventory 2.0 access, migration 215).
      if (key === "goods" && window.TriplemInventoryV2?.v1Hidden?.()) return false;
      return !btn.disabled && !btn.classList.contains("hide") && btn.getAttribute("aria-hidden") !== "true";
    });
}

function getWorkspaceSectionLabel(tab){
  const key = workspaceTabKey(tab);
  const button = getWorkspaceVisibleTabButtons().find(btn => workspaceTabKey(btn.dataset.tab) === key)
    || document.querySelector(`#app > .tabs .tab[data-tab="${key}"]`);
  const label = button?.querySelector(".tab-label")?.textContent || button?.textContent || button?.title || key;
  return String(label || "Section").replace(/\s+/g, " ").trim();
}

function workspaceSectionCopy(key){
  const copy = {
    dashboard: "Live figures, charts and performance.",
    expenses: "Wallets, spending, income and transfers.",
    goods: "Stock, customers, sales and operations.",
    inventory2: "POS, stock, purchases, customers and suppliers.",
    drive: "Manage vehicles, publish your fleet, receive reservations, and coordinate trips.",
    insurance: "Companies, policies, sales and commissions.",
    audit: "Trace activity with clear financial controls.",
    "triplem-ai": "Private AI assistance across your workspace.",
    accounting: "Double-entry books, VAT and statements.",
    assets: "Assets, depreciation, value and revenue.",
    loans: "Given, received, taken and returned balances.",
    installments: "Bought and sold payment schedules.",
    notes: "Notes, reminders and checklists.",
    bitcoin: "Bitcoin wallets, activity and valuation.",
    admin: "Users, access, plans and administration."
  };
  return copy[key] || "Open this Triplem VIP workspace section.";
}

/* Home section icons and layout come from Home Style (07-home-style.js, Theme menu › Home Style):
   packs standard | classic | jewel | pastel | neon | luxe, layouts grid | cards | list | compact. */
const WORKSPACE_HOME_ICON_KEYS = ["dashboard", "expenses", "inventory2", "goods", "accounting", "audit", "assets", "loans", "installments", "notes", "triplem-ai", "insurance", "bitcoin", "admin", "messages"];
function workspaceHomeStyle(){
  try { return window.TriplemHomeStyle?.shown?.() || { pack: "standard", layout: "grid" }; } catch (_) { return { pack: "standard", layout: "grid" }; }
}
function workspaceHomePack(){ return workspaceHomeStyle().pack; }
function workspaceSectionIcon(key, pack = workspaceHomePack()){
  if (window.TriplemHomeStyle?.iconSrc) return window.TriplemHomeStyle.iconSrc(key, pack);
  let k = String(key || "").trim();
  if (k === "inventory") k = "goods";
  if (!WORKSPACE_HOME_ICON_KEYS.includes(k)) k = "dashboard";
  return `Assets/logo/icons/home/${k}.svg?v=20261114c`;
}

/** Icon of the section bar (beside the section name): the Blue pack, used as a mask. */
function workspaceNavIconUrl(key){
  let k = String(key || "").trim();
  if (k === "inventory") k = "goods";
  if (k === "message") k = "messages";
  if (!WORKSPACE_HOME_ICON_KEYS.includes(k)) k = "dashboard";
  return `Assets/logo/icons/packs/blue/${k}.svg?v=20261114b`;
}

function workspaceSectionIconHtml(key, label, pack = workspaceHomePack(), layout = workspaceHomeStyle().layout){
  const src = workspaceSectionIcon(key, pack);
  const cls = layout === "cards" ? "workspace-card-icon" : "wh2-img";
  return `<img class="${cls}" src="${escapeHtml(src)}" alt="" aria-hidden="true" loading="eager" decoding="async" draggable="false">`;
}

/** The name shown for a section: the user's own name for its Home card, otherwise the original. */
function workspaceDisplayLabel(tab, fallback){
  const key = workspaceTabKey(tab);
  const original = fallback || getWorkspaceSectionLabel(key);
  try { return window.TriplemHomeNames?.label?.(key, original) || original; } catch (_) { return original; }
}

/** One Home card (also used by Inventory 2.0 for its own card), in the chosen icon style. */
function workspaceHomeCardHtml({ key, rawKey, label, copy, index = 0, badge = "", pack, layout }){
  if (!pack || !layout) { const st = workspaceHomeStyle(); pack = pack || st.pack; layout = layout || st.layout; }
  const shown = workspaceDisplayLabel(key, label);
  const renamed = shown !== label;
  const desc = renamed ? label : (copy || workspaceSectionCopy(key));
  const attrs = `role="button" tabindex="0" data-workspace-tab="${escapeHtml(rawKey || key)}" data-home-key="${escapeHtml(key)}" data-default-label="${escapeHtml(label)}" aria-label="Open ${escapeHtml(shown)}" style="--workspace-card-index:${index}"`;
  const menu = cls => `<button class="${cls} home-card-menu-btn" type="button" aria-label="Options for ${escapeHtml(shown)}" aria-haspopup="menu" aria-expanded="false" title="Options"><i class="fa-solid fa-ellipsis-vertical" aria-hidden="true"></i></button>`;
  if (layout === "cards") {
    return `
      <div class="workspace-home-card workspace-home-card--classic workspace-home-card--${escapeHtml(key)}" ${attrs}>
        <span class="workspace-card-art">${workspaceSectionIconHtml(key, shown, pack, layout)}${badge ? `<span class="inv2-card-badge" aria-hidden="true">${escapeHtml(badge)}</span>` : ""}</span>
        <span class="workspace-card-copy">
          <strong>${escapeHtml(shown)}</strong>
          <small>${escapeHtml(desc)}</small>
        </span>
        ${menu("workspace-card-open workspace-card-menu")}
      </div>`;
  }
  return `
      <div class="workspace-home-card wh2-card workspace-home-card--${escapeHtml(key)}" ${attrs}>
        <span class="wh2-icon">${workspaceSectionIconHtml(key, shown, pack, layout)}</span>
        <span class="wh2-text">
          <strong class="wh2-label">${escapeHtml(shown).replace(/\//g, "/<wbr>")}</strong>
          <small class="wh2-desc">${escapeHtml(desc)}</small>
        </span>
        ${menu("wh2-menu")}
      </div>`;
}
window.workspaceHomeCardHtml = workspaceHomeCardHtml;

function openWorkspaceHomeCard(card){
  const tab = String(card?.dataset?.workspaceTab || "").trim();
  if (!tab) return;
  if (tab === "inventory2") { try { window.TriplemInventoryV2?.open?.(); } catch (e) { console.error(e); } return; }
  if (tab === "drive") { try { window.TriplemDrive?.open?.(); } catch (e) { console.error(e); } return; }
  if (tab === "jarvis") { try { window.TriplemJarvis?.open?.(); } catch (e) { console.error(e); } return; }
  activate(tab);
}

function bindWorkspaceHomeGrid(grid){
  if (!grid || grid.dataset.wh2Bound === "1") return;
  grid.dataset.wh2Bound = "1";
  grid.addEventListener("click", e => {
    const card = e.target.closest?.(".workspace-home-card[data-workspace-tab]");
    if (!card || !grid.contains(card)) return;
    const menuBtn = e.target.closest(".home-card-menu-btn");
    if (menuBtn) {
      e.preventDefault();
      e.stopPropagation();
      const key = card.dataset.homeKey || workspaceTabKey(card.dataset.workspaceTab);
      const defaultLabel = card.dataset.defaultLabel || getWorkspaceSectionLabel(key);
      window.TriplemHomeNames?.openMenu?.(menuBtn, {
        key,
        defaultLabel,
        currentLabel: workspaceDisplayLabel(key, defaultLabel),
        icon: workspaceSectionIcon(key),
        onOpen: () => openWorkspaceHomeCard(card),
        onHide: window.TriplemHomeStyle?.hide ? () => window.TriplemHomeStyle.hide(key) : null
      });
      return;
    }
    openWorkspaceHomeCard(card);
  });
  grid.addEventListener("keydown", e => {
    const card = e.target;
    if (!card?.matches?.(".workspace-home-card[data-workspace-tab]")) return;
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openWorkspaceHomeCard(card); }
    else if ((e.key === "F2" || (e.shiftKey && e.key === "F10") || e.key === "ContextMenu")) {
      e.preventDefault();
      card.querySelector(".home-card-menu-btn")?.click();
    }
  });
}

function workspaceHomeGreeting(){
  const h = new Date().getHours();
  const part = h < 5 ? "Good evening" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  let name = "";
  try {
    const u = state.sessionUser || {};
    name = String(u.display_name || u.settings?.Name || u.username || state.currentUsername || "").trim().split(/\s+/)[0] || "";
  } catch (_) {}
  return name ? `${part}, ${name}` : part;
}

function ensureWorkspaceNavigationEvents(){
  const back = document.getElementById("workspaceHomeBackBtn");
  if (back && back.dataset.boundWorkspaceHome !== "1") {
    back.dataset.boundWorkspaceHome = "1";
    back.addEventListener("click", () => activate(WORKSPACE_HOME_TAB));
  }
  const menu = document.getElementById("workspaceSectionMenu");
  if (menu && menu.dataset.boundWorkspaceHome !== "1") {
    menu.dataset.boundWorkspaceHome = "1";
    menu.addEventListener("click", e => {
      const item = e.target.closest("[data-ws-tab]");
      if (!item) return;
      e.stopPropagation();
      menu.classList.remove("open");
      document.getElementById("workspaceSectionBtn")?.setAttribute("aria-expanded", "false");
      const tab = item.dataset.wsTab;
      if (tab && !item.classList.contains("is-current")) activate(tab);
    });
  }
  const select = document.getElementById("workspaceSectionSelect");
  if (select && select.dataset.boundWorkspaceHome !== "1") {
    select.dataset.boundWorkspaceHome = "1";
    select.addEventListener("change", () => {
      const tab = String(select.value || "").trim();
      if (tab) activate(tab);
    });
  }
}

function getWorkspaceOrderedTabButtons(){
  const tabs = getWorkspaceVisibleTabButtons();
  // The user's own Home card order (long-press to move; saved to the account).
  try { if (typeof window.orderHomeTabs === "function") return window.orderHomeTabs(tabs); } catch (_) {}
  return tabs;
}

function renderWorkspaceHome(){
  const grid = document.getElementById("workspaceHomeGrid");
  if (!grid) return;
  const tabs = getWorkspaceOrderedTabButtons();
  const style = workspaceHomeStyle();
  try { window.TriplemHomeStyle?.applyFrame?.(); } catch (_) {}
  const { pack, layout } = style;
  grid.dataset.homePack = pack;
  grid.innerHTML = tabs.map((btn, index) => {
    const key = workspaceTabKey(btn.dataset.tab);
    const rawKey = String(btn.dataset.tab || key);
    return workspaceHomeCardHtml({ key, rawKey, label: getWorkspaceSectionLabel(key), index, pack, layout });
  }).join("");
  const title = document.getElementById("workspaceHomeTitle");
  if (title) title.textContent = workspaceHomeGreeting();
  const date = document.getElementById("workspaceHomeDate");
  if (date) {
    try { date.textContent = new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" }); } catch (_) { date.textContent = ""; }
  }
  bindWorkspaceHomeGrid(grid);
  try { window.TriplemInventoryV2?.decorateHome?.(grid); } catch (_) {}
  try { window.TriplemDrive?.decorateHome?.(grid); } catch (_) {}
  try { window.TriplemJarvis?.decorateHome?.(grid); } catch (_) {}
  try { window.TriplemLiquidGlass?.onHome?.(); window.TriplemLiquidGlass?.decorateHome?.(grid); } catch (_) {}
  // Cards hidden with ⋮ › Hide from Home (Home Style); the sections stay in the section switcher.
  const hidden = Array.isArray(style.hidden) ? style.hidden : [];
  if (hidden.length) grid.querySelectorAll(".workspace-home-card[data-home-key]").forEach(card => { if (hidden.includes(card.dataset.homeKey)) card.remove(); });
  if (!grid.querySelector(".workspace-home-card")) {
    grid.innerHTML = `<div class="workspace-home-empty"><i class="fa-regular fa-eye-slash" aria-hidden="true"></i><b>All cards are hidden</b><span>Open any section from the menu at the top, or show the cards again.</span><button type="button" class="btn primary" data-home-show-all>Show all cards</button></div>`;
    grid.querySelector("[data-home-show-all]")?.addEventListener("click", e => { e.stopPropagation(); window.TriplemHomeStyle?.show?.(""); });
  }
  try { window.bindHomeReorder?.(grid); } catch (_) {}
  try { window.TriplemHomeNames?.retrySoon?.(); } catch (_) {}
  try { window.TriplemHomeStyle?.pushPending?.(); } catch (_) {}
}

if (!window.__wh2NamesListener) {
  window.__wh2NamesListener = true;
  window.addEventListener("triplem:home-names-changed", () => {
    if (document.body.classList.contains("workspace-home-active")) renderWorkspaceHome();
  });
}

function showWorkspaceHome(){
  if (!state.unlocked) return;
  const home = document.getElementById("workspaceHome");
  const nav = document.getElementById("workspaceSectionNav");
  document.querySelectorAll(".panel").forEach(panel => panel.classList.remove("active"));
  document.querySelectorAll("#app > .tabs .tab").forEach(btn => btn.classList.remove("active"));
  document.getElementById("mainOverview")?.style.setProperty("display", "none");
  document.getElementById("walletsOverviewSection")?.style.setProperty("display", "none");
  if (nav) nav.classList.add("hide");
  if (home) home.classList.remove("hide");
  document.body.classList.add("workspace-home-active");
  document.body.dataset.workspaceSection = WORKSPACE_HOME_TAB;
  try { window.TriplemTextStyle?.apply?.(); } catch (_) {}
  renderWorkspaceHome();
  ensureWorkspaceNavigationEvents();
  try { window.scrollTo({ top: 0, behavior: "auto" }); } catch (_) {}
}

/** Paints a Blue pack icon (as a mask in the theme's primary colour) on an element. */
function workspaceSetMaskIcon(el, key){
  const url = workspaceNavIconUrl(key);
  if (el.dataset.src === url) return;
  el.dataset.src = url;
  // Absolute URL: a url() inside a CSS variable is otherwise read relative to the stylesheet.
  let abs = url;
  try { abs = new URL(url, document.baseURI).href; } catch (_) {}
  el.style.setProperty("--sec-icon", `url("${abs}")`);
}

/** Sections offered by the section switcher: Home, every open section, and Inventory 2.0. */
function workspaceSwitchItems(sectionKey){
  const tabs = getWorkspaceOrderedTabButtons();
  const items = tabs.map(btn => {
    const raw = String(btn.dataset.tab || "");
    const key = workspaceTabKey(raw);
    return { tab: raw, key, label: workspaceDisplayLabel(raw), current: key === sectionKey };
  });
  if (!items.some(it => it.current) && sectionKey && sectionKey !== WORKSPACE_HOME_TAB && sectionKey !== "inventory2" && tabIsAllowed(sectionKey)) {
    items.unshift({ tab: sectionKey, key: sectionKey, label: getWorkspaceSectionLabel(sectionKey), current: true });
  }
  let v2 = false;
  try { v2 = !!window.TriplemInventoryV2?.v2Enabled?.(); } catch (_) {}
  if (v2 && !items.some(it => it.tab === "inventory2")) {
    const inv2 = { tab: "inventory2", key: "inventory2", label: workspaceDisplayLabel("inventory2", "Inventory 2.0"), current: sectionKey === "inventory2" };
    let primaryV2 = false;
    try { primaryV2 = window.TriplemInventoryV2?.access?.()?.primary_version === "v2"; } catch (_) {}
    const v1 = items.findIndex(it => it.key === "goods");
    // Same place as on Home: the user's saved card order first.
    let order = [];
    try { order = window.TriplemInventoryV2?.savedHomeOrder?.() || []; } catch (_) {}
    const at = order.indexOf("inventory2");
    if (at >= 0) {
      const later = new Set(order.slice(at + 1));
      const next = items.findIndex(it => later.has(it.tab));
      if (next >= 0) items.splice(next, 0, inv2); else items.push(inv2);
    } else if (primaryV2) items.unshift(inv2);
    else if (v1 >= 0) items.splice(v1 + 1, 0, inv2);
    else items.push(inv2);
  }
  items.unshift({ tab: WORKSPACE_HOME_TAB, key: WORKSPACE_HOME_TAB, label: "Triplem VIP Home", current: false });
  return items;
}

function syncWorkspaceSectionNavigation(tab){
  const home = document.getElementById("workspaceHome");
  const nav = document.getElementById("workspaceSectionNav");
  const select = document.getElementById("workspaceSectionSelect");
  const title = document.getElementById("workspaceSectionTitle");
  const sectionKey = workspaceTabKey(tab);
  if (home) home.classList.add("hide");
  document.body.classList.remove("workspace-home-active");
  document.body.dataset.workspaceSection = sectionKey;
  if (nav) nav.classList.remove("hide");
  if (title) title.textContent = workspaceDisplayLabel(sectionKey);
  try { window.TriplemTextStyle?.apply?.(); } catch (_) {}
  // Section icon beside the section name: always the Blue pack shape, painted in the theme's
  // primary colour like the house button (not affected by the Home icon pack).
  const icon = document.getElementById("workspaceSectionIcon");
  if (icon) {
    workspaceSetMaskIcon(icon, sectionKey);
    icon.dataset.section = sectionKey;
  }
  const name = document.getElementById("workspaceSectionName");
  if (name) name.textContent = workspaceDisplayLabel(sectionKey);
  const items = workspaceSwitchItems(sectionKey);
  const current = items.find(it => it.current)?.tab || sectionKey;
  if (select) {
    select.innerHTML = items.map(it => `<option value="${escapeHtml(it.tab)}">${escapeHtml(it.label)}</option>`).join("");
    select.value = current;
  }
  const menu = document.getElementById("workspaceSectionMenu");
  if (menu) {
    menu.innerHTML = items.map(it => {
      const ico = it.tab === WORKSPACE_HOME_TAB
        ? '<i class="fa-solid fa-house ws-item-ico ws-item-ico--home" aria-hidden="true"></i>'
        : `<span class="ws-item-ico" data-icon-key="${escapeHtml(it.key)}" aria-hidden="true"></span>`;
      return `<button type="button" class="menu-item ws-item${it.current ? " is-current" : ""}" role="menuitem" data-ws-tab="${escapeHtml(it.tab)}"${it.current ? ' aria-current="page"' : ""}>${ico}<span class="ws-item-label">${escapeHtml(it.label)}</span></button>`;
    }).join("");
    menu.querySelectorAll(".ws-item-ico[data-icon-key]").forEach(el => workspaceSetMaskIcon(el, el.dataset.iconKey));
  }
  ensureWorkspaceNavigationEvents();
  try { window.TriplemLiquidGlass?.onHome?.(); } catch (_) {}
}

function tabIsAllowed(tab){
  let key = String(tab || "").trim();
  if (!key) return false;
  if (key === "loans") key = "given";
  if (!state.unlocked) return false;
  if (key === WORKSPACE_HOME_TAB) return true;
  if (key === "bitcoin" && typeof cryptoFeaturesHidden === "function" && cryptoFeaturesHidden()) return false;
  if (key === "messages") {
    return !isGuestMode();
  }
  if (key === "triplem-ai") {
    return !isGuestMode() && state.triplemAi?.access === true && !state.trialLocked && !!document.getElementById("triplem-aiPanel");
  }
  if (key === "admin") {
    return !isGuestMode()
      && !getUserAccessFlags().is_trial
      && userHasPermission("admin_panel", "view");
  }
  const tabModuleMap = {
    dashboard: "dashboard",
    expenses: "expenses",
    goods: "inventory",
    insurance: "insurance",
    audit: "reports",
    accounting: "accounting",
    assets: "assets",
    given: "loans",
    received: "loans",
    taken: "loans",
    returned: "loans",
    installments: "installments",
    notes: "notes",
    bitcoin: "bitcoin",
    about: null
  };
  const requiredModule = tabModuleMap[key];
  if (requiredModule == null && key === "about") return true;
  if (!(key in tabModuleMap) && key !== "about") return false;
  if (requiredModule && !isGuestMode() && !userHasPermission(requiredModule, "view")) return false;
  return !!document.getElementById(`${key}Panel`);
}

/** Pick a tab the current user can open (avoids restoring Admin after switching accounts). */
function resolveStartupTab(){
  const preferred = getPreferredDefaultTab() || WORKSPACE_HOME_TAB;
  if (tabIsAllowed(preferred)) return preferred === "loans" ? "given" : preferred;
  const fallbacks = [WORKSPACE_HOME_TAB, "dashboard", "expenses", "insurance", "audit", "triplem-ai", "given", "goods", "accounting", "notes", "bitcoin", "messages"];
  for (const tab of fallbacks) {
    if (tabIsAllowed(tab)) return tab;
  }
  return "dashboard";
}

function getPreferredDefaultTab(){
  try {
    const settings = state.sessionUser?.settings
      || (fullConfigData && typeof fullConfigData === "object" ? fullConfigData : null)
      || {};
    const fromSettings = String(settings.DefaultTab || settings.defaultTab || "").trim();
    if (fromSettings) return fromSettings === "loans" ? "given" : fromSettings;
  } catch (_) {}
  try {
    const uid = String(state.sessionUser?.id || state.currentUsername || "guest").trim() || "guest";
    const fromLocal = String(localStorage.getItem(`triplem-default-tab-v1:${uid}`) || "").trim();
    if (fromLocal) return fromLocal === "loans" ? "given" : fromLocal;
  } catch (_) {}
  return WORKSPACE_HOME_TAB;
}

function listDefaultStartPageOptions(){
  const options = [
    { id: WORKSPACE_HOME_TAB, label: "Triplem VIP Home", icon: "fa-solid fa-grip" },
    { id: "dashboard", label: "Detailed Dashboard", icon: "fa-solid fa-chart-line" },
    { id: "expenses", label: "Expenses", icon: "fa-solid fa-coins" },
    { id: "goods", label: "Inventory", icon: "fa-solid fa-cart-shopping" },
    { id: "insurance", label: "Insurance", icon: "fa-solid fa-shield-heart" },
    { id: "audit", label: "Audit Report", icon: "fa-solid fa-file-shield" },
    { id: "triplem-ai", label: "Triplem AI", icon: "fa-solid fa-wand-magic-sparkles" },
    { id: "accounting", label: "Accounting", icon: "fa-solid fa-calculator" },
    { id: "assets", label: "Assets/Depreciation", icon: "fa-solid fa-building" },
    { id: "loans", label: "Loans", icon: "fa-solid fa-hand-holding-dollar" },
    { id: "installments", label: "Installment Plans", icon: "fa-solid fa-calendar-days" },
    { id: "notes", label: "Notes", icon: "fa-solid fa-sticky-note" },
    { id: "bitcoin", label: "Bitcoin", icon: "fa-brands fa-bitcoin" }
  ];
  return options.filter(opt => {
    const key = opt.id === "loans" ? "given" : opt.id;
    return tabIsAllowed(key);
  });
}

async function savePreferredDefaultTab(tab){
  let next = String(tab || "").trim();
  if (next === "loans") next = "given";
  if (!next || !tabIsAllowed(next === "given" ? "given" : next)) {
    throw new Error("That start page is not available for your account.");
  }
  const storeKey = next === "given" ? "loans" : next;
  try {
    const uid = String(state.sessionUser?.id || state.currentUsername || "guest").trim() || "guest";
    localStorage.setItem(`triplem-default-tab-v1:${uid}`, storeKey);
  } catch (_) {}

  if (!isGuestMode() && typeof supabaseRpc === "function" && state.sessionUser) {
    try {
      const updated = await supabaseRpc("app_update_own_settings", {
        p_settings: { DefaultTab: storeKey }
      });
      if (updated && typeof updated === "object") {
        if (typeof applyUserProfileToConfig === "function") applyUserProfileToConfig(updated);
        else {
          state.sessionUser = {
            ...state.sessionUser,
            settings: {
              ...(state.sessionUser.settings || {}),
              DefaultTab: storeKey
            }
          };
        }
      } else if (state.sessionUser) {
        state.sessionUser.settings = {
          ...(state.sessionUser.settings || {}),
          DefaultTab: storeKey
        };
      }
    } catch (err) {
      console.warn("Could not sync default start page to account settings:", err);
    }
  } else if (state.sessionUser) {
    state.sessionUser.settings = {
      ...(state.sessionUser.settings || {}),
      DefaultTab: storeKey
    };
  }
  if (fullConfigData && typeof fullConfigData === "object") {
    fullConfigData.DefaultTab = storeKey;
  }
  return storeKey;
}

function ensureDefaultStartPageModal(){
  let modal = document.getElementById("defaultStartPageModal");
  if (modal) return modal;
  modal = document.createElement("div");
  modal.id = "defaultStartPageModal";
  modal.className = "modal hide";
  modal.setAttribute("aria-hidden", "true");
  modal.innerHTML = `
    <div class="modal-backdrop" data-close-modal="defaultStartPageModal"></div>
    <div class="modal-dialog default-start-page-dialog" role="dialog" aria-modal="true" aria-labelledby="defaultStartPageTitle">
      <div class="modal-head">
        <div>
          <h3 id="defaultStartPageTitle">Default start page</h3>
          <p class="help">Choose Triplem VIP Home or a section to open when you sign in.</p>
        </div>
        <button class="icon-btn ghost" type="button" data-close-modal="defaultStartPageModal" aria-label="Close">×</button>
      </div>
      <div class="modal-body">
        <div id="defaultStartPageList" class="default-start-page-list" role="listbox" aria-label="Start page options"></div>
        <p id="defaultStartPageStatus" class="settings-status"></p>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn ghost" data-close-modal="defaultStartPageModal">Cancel</button>
        <button type="button" class="btn primary" id="defaultStartPageSaveBtn">Save</button>
      </div>
    </div>`;
  document.body.appendChild(modal);
  modal.querySelectorAll("[data-close-modal]").forEach(el => {
    el.addEventListener("click", e => {
      e.preventDefault();
      closeModal("defaultStartPageModal");
    });
  });
  document.getElementById("defaultStartPageSaveBtn")?.addEventListener("click", async () => {
    const selected = modal.querySelector('input[name="defaultStartPage"]:checked')?.value;
    const status = document.getElementById("defaultStartPageStatus");
    const saveBtn = document.getElementById("defaultStartPageSaveBtn");
    if (!selected) {
      if (status) status.textContent = "Pick a tab first.";
      return;
    }
    try {
      if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.textContent = "Saving…";
      }
      if (status) status.textContent = "";
      const saved = await savePreferredDefaultTab(selected);
      if (status) status.textContent = `Saved. Next sign-in opens ${saved === WORKSPACE_HOME_TAB ? "Triplem VIP Home" : (saved === "loans" ? "Loans" : getWorkspaceSectionLabel(saved))}.`;
      setTimeout(() => closeModal("defaultStartPageModal"), 450);
    } catch (err) {
      if (status) status.textContent = err?.message || "Could not save start page.";
    } finally {
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.textContent = "Save";
      }
    }
  });
  return modal;
}

function openDefaultStartPageModal(){
  const modal = ensureDefaultStartPageModal();
  const list = document.getElementById("defaultStartPageList");
  const status = document.getElementById("defaultStartPageStatus");
  const options = listDefaultStartPageOptions();
  const current = getPreferredDefaultTab();
  const currentKey = current === "given" ? "loans" : current;
  if (status) status.textContent = "";
  if (list) {
    if (!options.length) {
      list.innerHTML = `<div class="empty tiny">No pages available.</div>`;
    } else {
      list.innerHTML = options.map(opt => {
        const checked = opt.id === currentKey || (opt.id === "loans" && currentKey === "given");
        return `
          <label class="default-start-page-option${checked ? " is-selected" : ""}">
            <input type="radio" name="defaultStartPage" value="${escapeHtml(opt.id)}" ${checked ? "checked" : ""} />
            <i class="${escapeHtml(opt.icon)}" aria-hidden="true"></i>
            <span>${escapeHtml(opt.label)}</span>
          </label>`;
      }).join("");
      list.querySelectorAll('input[name="defaultStartPage"]').forEach(input => {
        input.addEventListener("change", () => {
          list.querySelectorAll(".default-start-page-option").forEach(row => {
            row.classList.toggle("is-selected", row.querySelector("input")?.checked);
          });
        });
      });
    }
  }
  modal.classList.remove("hide");
  modal.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
}

function resetActivePanelToDefault(){
  document.querySelectorAll(".panel").forEach(p => p.classList.remove("active"));
  document.querySelectorAll(".tab").forEach(b => b.classList.remove("active"));
  const walletsOverview = document.getElementById("walletsOverviewSection");
  if (walletsOverview) walletsOverview.style.display = "none";
  const mainOverview = document.getElementById("mainOverview");
  if (mainOverview) mainOverview.style.display = "none";
  const nav = document.getElementById("workspaceSectionNav");
  if (nav) nav.classList.add("hide");
  const home = document.getElementById("workspaceHome");
  if (state.unlocked && home) showWorkspaceHome();
  else {
    if (home) home.classList.add("hide");
    document.body.classList.remove("workspace-home-active");
    delete document.body.dataset.workspaceSection;
  }
}

function activate(tab){
  if (!tab) return;
  // Loans tab opens the Given / Received Back surface by default
  if (tab === "loans") tab = "given";
  // Prevent access to app tabs when not logged in
  if (!state.unlocked) {
    return;
  }
  // Inventory 2.0 opens full screen; V1 stays closed when the Main Admin switched it off.
  if (tab === "inventory2") { window.TriplemInventoryV2?.open?.(); return; }
  if (tab === "drive") { window.TriplemDrive?.open?.(); return; }
  if (tab === "jarvis") { window.TriplemJarvis?.open?.(); return; }
  if ((tab === "goods" || tab === "inventory") && window.TriplemInventoryV2?.v1Hidden?.()) return;
  // Microsoft Store version: no Bitcoin wallet (Store policy 10.2.6).
  if (tab === "bitcoin" && typeof cryptoFeaturesHidden === "function" && cryptoFeaturesHidden()) return;
  if (tab === WORKSPACE_HOME_TAB) {
    try { if (typeof window.setTriplemAiPageLock === "function") window.setTriplemAiPageLock(false); } catch (_) {}
    showWorkspaceHome();
    try { updateSaleDraftDock(); } catch (_) {}
    return;
  }
  const tabModuleMap = {
    dashboard: "dashboard",
    expenses: "expenses",
    goods: "inventory",
    insurance: "insurance",
    audit: "reports",
    accounting: "accounting",
    assets: "assets",
    given: "loans",
    received: "loans",
    taken: "loans",
    returned: "loans",
    installments: "installments",
    notes: "notes",
    bitcoin: "bitcoin",
    admin: "admin_panel"
  };
  const requiredModule = tabModuleMap[tab];
  if (tab === "triplem-ai") {
    if (isGuestMode() || state.trialLocked || state.triplemAi?.access !== true) return;
  } else if (tab === "messages") {
    if (!state.unlocked || isGuestMode()) return;
  } else if (tab === "admin") {
    if (isGuestMode() || getUserAccessFlags().is_trial || !userHasPermission("admin_panel", "view")) {
      // Previous session may have left Admin active — bounce to a permitted tab.
      if (getActiveTabKey() === "admin") {
        const fallback = resolveStartupTab();
        if (fallback && fallback !== "admin") activate(fallback);
        else resetActivePanelToDefault();
      }
      return;
    }
  } else if (requiredModule && !isGuestMode() && !userHasPermission(requiredModule, "view")) {
    return;
  }
  if (tab === "admin" && isGuestMode()) return;
  const targetPanel = document.getElementById(`${tab}Panel`);
  if (!targetPanel) return;

  try { if (typeof window.setTriplemAiPageLock === "function") window.setTriplemAiPageLock(tab === "triplem-ai"); } catch (_) {}

  document.querySelectorAll(".tab").forEach(b => {
    const isLoanTab = b.id === "loansTabBtn" && ["given", "received", "taken", "returned"].includes(tab);
    b.classList.toggle("active", b.dataset.tab === tab || isLoanTab);
  });
  document.querySelectorAll(".panel").forEach(p => p.classList.remove("active"));
  targetPanel.classList.add("active");
  syncWorkspaceSectionNavigation(tab);
  syncLoanModeSwitch(tab);
  const mainOverview = document.getElementById("mainOverview");
  const walletsOverview = document.getElementById("walletsOverviewSection");
  const loanOverviewTabs = new Set(["given", "received", "taken", "returned", "installments"]);
  const showMainOverview = loanOverviewTabs.has(tab) || tab === "goods";

  if (mainOverview) {
    if (showMainOverview) {
      renderOverviewCards(tab);
      mainOverview.style.display = "block";
    } else {
      mainOverview.style.display = "none";
    }
  }

  if (walletsOverview) {
    if (tab === "bitcoin" || tab === "notes" || tab === "admin" || tab === "about" || tab === "messages" || tab === "dashboard" || tab === "assets" || tab === "audit" || tab === "triplem-ai") {
      walletsOverview.style.display = "none";
    } else if (tab === "expenses") {
      walletsOverview.style.display = "block";
    } else {
      walletsOverview.style.display = "none";
    }
  }

  try { updateSaleDraftDock(); } catch (_) {}

  // Async DB loads with global loading feedback (does not block tab UI switch above)
  void activateTabDataLoad(tab);
}

async function activateTabDataLoad(tab){
  // Placeholder rows while this section's records are fetched (core/11-skeleton.js).
  let skeletonDone = () => {};
  try { skeletonDone = window.TriplemSkeleton?.tab?.(tab) || skeletonDone; } catch (_) {}
  try {
    return await activateTabDataLoadInner(tab);
  } finally {
    try { skeletonDone(); } catch (_) {}
  }
}

async function activateTabDataLoadInner(tab){
  try {
    if (tab === "insurance") {
      if (typeof window.prepareInsuranceWorkspace === "function") await window.prepareInsuranceWorkspace();
      return;
    }
    if (tab === "admin") {
      let allowed = true;
      if (typeof ensureAdminSecurityAccess === "function") {
        allowed = await ensureAdminSecurityAccess();
      }
      if (!allowed) return;
      try {
        await loadAdminUsers();
      } catch (err) {
        if (typeof isAdminSecurityKeyError === "function" && isAdminSecurityKeyError(err)) {
          ensureAdminSecurityAccess().catch(() => {});
        } else {
          console.error("Admin users load failed:", err);
        }
      }
      refreshAdminCommsBadges().catch(() => {});
      return;
    }

    if (tab === "messages") {
      if (state.trialLocked) hideTrialExpiredOverlay();
      await renderMessagesPanel();
      return;
    }

    if (tab === "dashboard") {
      if (state.trialLocked) showTrialExpiredOverlay();
      try {
        await warmDashboardData();
      } catch (err) {
        console.error("Dashboard load failed:", err);
      }
      renderDetailedDashboard();
      try {
        if (typeof window.prepareFinancialTimelineDashboard === "function") window.prepareFinancialTimelineDashboard();
      } catch (timelineError) {
        console.warn("Financial Timeline prepare failed.", timelineError);
      }
      return;
    }

    if (state.trialLocked) showTrialExpiredOverlay();

    if (tab === "triplem-ai") {
      try {
        if (typeof window.prepareTriplemAiWorkspace === "function") await window.prepareTriplemAiWorkspace();
      } catch (err) {
        console.error("Triplem AI prepare failed:", err);
      }
      return;
    }

    if (tab === "audit") {
      try {
        if (typeof window.prepareFinancialAuditReport === "function") window.prepareFinancialAuditReport();
      } catch (err) {
        console.error("Audit report prepare failed:", err);
      }
      return;
    }

    try {
      await ensureTabDataLoaded(tab);
    } catch (err) {
      console.error("Tab data load failed:", err);
    }


    if (tab === "accounting") {
      try {
        if (typeof window.loadAccountingWorkspace === "function") {
          await window.loadAccountingWorkspace();
        }
      } catch (err) {
        console.error("Accounting workspace load failed:", err);
      }
      return;
    }

    if (tab === "notes") {
      try { await loadNotesFromDatabase(); }
      catch (err) { console.error("Notes load failed:", err); }
    }

    if (tab === "assets") {
      try { await loadAssetsFromDatabase(); }
      catch (err) { console.error("Assets load failed:", err); }
    }

    if (tab === "bitcoin") {
      try { await loadBitcoinWalletsFromDatabase(); }
      catch (err) { console.error("Bitcoin wallet load failed:", err); }
    }

    if (tab === "expenses" && typeof btcFetchPrice === "function") {
      try {
        const priceData = await btcFetchPrice();
        if (priceData && typeof renderExpenseWalletBar === "function") {
          renderExpenseWalletBar(getExpenseAccounts());
        }
      } catch (err) {
        console.error("Failed to fetch Bitcoin price:", err);
      }
    }
  } finally {}
}

// Function to set initial overview visibility for default landing
function setInitialOverviewForExpenses() {
  const mainOverview = document.getElementById("mainOverview");
  const walletsOverview = document.getElementById("walletsOverviewSection");
  const active = typeof getActiveTabKey === "function" ? getActiveTabKey() : "dashboard";
  if (mainOverview) mainOverview.style.display = "none";
  if (walletsOverview) {
    walletsOverview.style.display = active === "expenses" ? "block" : "none";
  }
}

function setCurrencyChoice(form, currency){
  const hidden = form.querySelector('input[name="currency"]');
  if (hidden) hidden.value = currency;
  const select = form.querySelector('select[name="currency"]');
  if (select) select.value = currency;
  form.querySelectorAll(".currency-chip").forEach(btn => btn.classList.toggle("active", btn.dataset.currency === currency));
  state.lastCurrency = currency;

  // Refresh loan wallet selector if present in this form
  const walletSel = form.querySelector('[name="loan_wallet_id"]') || form.querySelector('[name="payment_wallet_id"]');
  if (walletSel) populateLoanWalletSelector(currency, walletSel);
  if (form === els.goodsBoughtForm) {
    updateGoodsPurchaseWalletSelector();
  }
  syncExpenseBtcAccountFields(form);
}

function openEntryModal(mode, direction, options = {}){
  state.modalDirection = direction;
  state.modalInstallment = !!options.installment;

  els.entryModal.classList.remove("hide");
  els.entryModal.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
  const principalDate = document.getElementById("entryPrincipalDateInline");
  if (els.modalDesc) els.modalDesc.classList.add("hide");

  if (mode === "principal"){
    if (state.modalInstallment) {
      els.modalTitle.textContent = "New installment plan";
      els.principalSubmitBtn.textContent = "Save installment plan";
    } else {
      els.modalTitle.textContent = direction === "given" ? "New loan given" : "New loan taken";
      els.principalSubmitBtn.textContent = direction === "given" ? "Save given loan" : "Save taken loan";
    }
    els.principalModalForm.classList.remove("hide");
    els.paymentModalForm.classList.add("hide");
    if (principalDate) {
      principalDate.classList.remove("hide");
      principalDate.required = true;
      principalDate.value = todayISO();
    }
    els.principalModalForm.reset();
    els.principalModalForm.querySelector('input[name="direction"]').value = direction;
    const principalPersonLabel = els.principalModalForm.querySelector("#principalPersonLabel");
    if (principalPersonLabel) principalPersonLabel.textContent = state.modalInstallment ? "Installment Name" : "Person Name";
    els.principalModalForm.querySelector('input[name="person_name"]').placeholder =
      state.modalInstallment ? "Installment plan name" : (direction === "given" ? "Full name" : "Lender name");
    setCurrencyChoice(els.principalModalForm, options.currency || state.lastCurrency || "AED");
    if (options.personName) {
      const personInput = els.principalModalForm.querySelector('input[name="person_name"]');
      if (personInput) personInput.value = String(options.personName);
    }
    if (principalDate) principalDate.value = todayISO();
    defaultDateInputs(els.principalModalForm);
    if (principalDate && !principalDate.value) principalDate.value = todayISO();
    syncInstallmentPlanFormFields();
    updateInstallmentPlanPreview();

    // Wallet selector badge & population
    const walletBadge = document.getElementById("principalWalletBadge");
    if (walletBadge) {
      if (direction === "given") {
        walletBadge.textContent = "Loan Given → Deduct from wallet";
        walletBadge.className = "badge orange";
      } else {
        walletBadge.textContent = state.modalInstallment
          ? "Installment Plan → Down Payment Deduction from wallet"
          : "Loan Taken → Add to wallet";
        walletBadge.className = state.modalInstallment ? "badge orange" : "badge green";
      }
    }
    const principalWalletSelect = document.getElementById("modalLoanWalletSelect");
    populateLoanWalletSelector(options.currency || state.lastCurrency || "AED", principalWalletSelect);
    // Installment wallet integration is optional and applies only to the down
    // payment. Never carry a wallet selection into a fresh plan.
    if (state.modalInstallment && principalWalletSelect) {
      principalWalletSelect.value = "";
      syncCurrencySelectFonts(principalWalletSelect);
    }
  } else {
    if (state.modalInstallment) {
      els.modalTitle.textContent = "Installment payment";
      els.paymentSubmitBtn.textContent = "Save installment payment";
    } else {
      els.modalTitle.textContent = direction === "given" ? "New received back entry" : "New returned back entry";
      els.paymentSubmitBtn.textContent = direction === "given" ? "Save received back" : "Save returned back";
    }
    els.paymentModalForm.classList.remove("hide");
    els.principalModalForm.classList.add("hide");
    if (principalDate) {
      principalDate.classList.add("hide");
      principalDate.required = false;
      principalDate.removeAttribute("required");
    }
    els.paymentModalForm.reset();
    const paymentRelatedLabel = document.getElementById("paymentRelatedLabel");
    if (paymentRelatedLabel) paymentRelatedLabel.textContent = state.modalInstallment ? "Related Installment Plan" : "Related Loan";
    els.paymentModalForm.querySelector('input[name="direction"]').value = direction;
    els.multiEntryCount.value = 1;
    renderMultiEntries(1);
    renderLoanSelectors();
    syncInstallmentPaymentFormFields(options.groupId || "", options.amount || null);
    updateInstallmentPaymentPreview();

    // Wallet selector badge
    const walletBadge = document.getElementById("paymentWalletBadge");
    if (walletBadge) {
      if (direction === "given") {
        walletBadge.textContent = "Received Back → Add to wallet";
        walletBadge.className = "badge green";
      } else {
        walletBadge.textContent = state.modalInstallment
          ? "Installment payment → Deduct from wallet"
          : "Returned Back → Deduct from wallet";
        walletBadge.className = "badge orange";
      }
    }
    // Populate wallet selector based on first open loan's currency (if available)
    const firstLoanOption = els.modalLoanSelect.options[els.modalLoanSelect.selectedIndex];
    const selectedGroup = options.groupId || firstLoanOption?.value;
    let loanCurrency = null;
    if (selectedGroup) {
      const principalEntry = state.entries.find(e => e.group_id === selectedGroup && e.entry_kind === "principal");
      if (principalEntry) loanCurrency = principalEntry.currency;
      if (options.groupId) {
        els.modalLoanSelect.value = options.groupId;
        syncCurrencySelectFonts(els.modalLoanSelect);
      }
    }
    populateLoanWalletSelector(loanCurrency, document.getElementById("modalPaymentWalletSelect"));
    if (options.amount != null && Number(options.amount) > 0) {
      const amountInput = els.paymentModalForm.querySelector('[name="action_amount_0"]');
      if (amountInput) amountInput.value = trimInventoryNumber(options.amount);
      updateInstallmentPaymentPreview();
    }
  }
}

function syncInstallmentPlanFormFields(){
  const show = !!state.modalInstallment;
  ["installmentDownPaymentGroup", "installmentCountGroup", "installmentMonthlyPreviewField", "installmentSchedulePreviewWrap"].forEach(id => {
    document.getElementById(id)?.classList.toggle("hide", !show);
  });
  const downPaymentInput = document.getElementById("installmentDownPaymentInput");
  if (downPaymentInput && !show) downPaymentInput.value = "";
  const countInput = document.getElementById("installmentCountInput");
  if (countInput) {
    countInput.required = show;
    if (!show) countInput.value = "";
  }
}

function updateInstallmentPlanPreview(){
  const previewInput = document.getElementById("installmentMonthlyPreview");
  const previewWrap = document.getElementById("installmentSchedulePreview");
  if (!previewInput || !previewWrap || !state.modalInstallment) return;
  const form = els.principalModalForm;
  const total = Number(form?.querySelector('[name="principal_amount"]')?.value || 0);
  const downPayment = Math.max(0, Number(document.getElementById("installmentDownPaymentInput")?.value || 0));
  const count = Math.floor(Number(document.getElementById("installmentCountInput")?.value || 0));
  const currency = String(form?.querySelector('[name="currency"]')?.value || "AED");
  const startDate = String(
    document.getElementById("entryPrincipalDateInline")?.value ||
    form?.elements?.namedItem?.("loan_date")?.value ||
    todayISO()
  );
  if (!(total > 0) || count < 2 || downPayment >= total) {
    previewInput.value = "";
    previewWrap.innerHTML = `<strong>Schedule preview</strong><p>Enter total amount, an optional down payment below the total, and at least 2 installments.</p>`;
    return;
  }
  const scheduleMeta = buildInstallmentScheduleMeta(total, count, currency, startDate, downPayment);
  const amounts = {
    installmentAmount: scheduleMeta.installmentAmount,
    lastAmount: scheduleMeta.lastAmount
  };
  previewInput.value = `${moneyText(amounts.installmentAmount, currency)} × ${count - 1} + last ${moneyText(amounts.lastAmount, currency)}`;
  applyCurrencyFontClass(previewInput, currency);
  const sample = Array.from({ length: Math.min(count, 4) }, (_, i) => {
    const due = addMonthsToISODate(startDate, i);
    const amt = i === count - 1 ? amounts.lastAmount : amounts.installmentAmount;
    return `<li><span>#${i + 1} · ${escapeHtml(displayDate(due))}</span><strong>${money(amt, currency)}</strong></li>`;
  }).join("");
  const more = count > 4 ? `<li class="installment-preview-more">+ ${count - 4} more monthly installment${count - 4 === 1 ? "" : "s"}</li>` : "";
  previewWrap.innerHTML = `
    <strong>Schedule preview</strong>
    <p>Total ${money(total, currency)} · down payment ${money(scheduleMeta.downPayment, currency)} · financed ${money(scheduleMeta.financedAmount, currency)} across ${escapeHtml(String(count))} months.</p>
    <ul class="installment-preview-list">${sample}${more}</ul>
  `;
}

function syncInstallmentPaymentFormFields(preferredGroupId = "", preferredAmount = null){
  const show = !!state.modalInstallment;
  document.getElementById("installmentPaymentPreviewWrap")?.classList.toggle("hide", !show);
  const multiGroup = document.getElementById("paymentMultiCountGroup");
  if (multiGroup) multiGroup.classList.toggle("hide", show);
  if (show) {
    els.multiEntryCount.value = 1;
    renderMultiEntries(1);
  }
  if (preferredGroupId && els.modalLoanSelect) {
    els.modalLoanSelect.value = preferredGroupId;
    syncCurrencySelectFonts(els.modalLoanSelect);
  }
  if (preferredAmount != null && Number(preferredAmount) > 0) {
    const amountInput = els.paymentModalForm?.querySelector('[name="action_amount_0"]');
    if (amountInput) amountInput.value = trimInventoryNumber(preferredAmount);
  }
}

function updateInstallmentPaymentPreview(){
  const box = document.getElementById("installmentPaymentPreview");
  if (!box || !state.modalInstallment) return;
  const groupId = String(els.modalLoanSelect?.value || "").trim();
  const plan = getInstallmentPlanGroup(groupId);
  const amount = Number(els.paymentModalForm?.querySelector('[name="action_amount_0"]')?.value || 0);
  if (!plan) {
    box.innerHTML = `<strong>Allocation preview</strong><p>Select an installment plan.</p>`;
    return;
  }
  if (!plan.schedule) {
    box.innerHTML = `
      <strong>Legacy plan</strong>
      <p>Remaining balance: <strong>${money(Math.max(Number(plan.principal.principal_amount || 0) - plan.payments.reduce((s, p) => s + Number(p.action_amount || 0), 0), 0), plan.currency)}</strong></p>
      <p class="installment-preview-hint">No monthly schedule yet. Use <strong>Edit plan / schedule</strong> to convert this plan; until then payments apply to the open balance.</p>
    `;
    return;
  }
  const next = plan.schedule.nextOpen;
  const allocation = amount > 0 ? allocateInstallmentPayment(plan.schedule, amount) : { allocations: [], applied: 0, leftover: 0 };
  const rows = allocation.allocations.map(row =>
    `<li><span>#${row.index} due ${escapeHtml(displayDate(row.dueDate))}</span><strong>${money(row.amount, plan.currency)}</strong></li>`
  ).join("");
  box.innerHTML = `
    <strong>Allocation preview</strong>
    <p>${plan.schedule.downPayment > 0 ? `Down payment ${money(plan.schedule.downPayment, plan.currency)} · ` : ""}Next due: <strong>#${next ? next.index : "—"}</strong> · ${next ? money(next.balance, plan.currency) : "—"} · Remaining plan ${money(plan.schedule.remainingTotal, plan.currency)}</p>
    ${amount > 0 ? `<ul class="installment-preview-list">${rows || "<li>No open installments</li>"}</ul>` : `<p class="installment-preview-hint">Enter a payment amount to preview under/over allocation.</p>`}
    ${allocation.leftover > 0.00000001 ? `<p class="installment-preview-warn">Extra ${money(allocation.leftover, plan.currency)} exceeds open installments.</p>` : ""}
  `;
}

function openInstallmentPaymentModal(groupId, amount = null){
  openEntryModal("payment", "taken", { installment: true, groupId, amount });
}

function openInstallmentEditModal(groupId){
  if (!teamCapability("can_edit_entries")) {
    alert("You do not have permission to edit entries.");
    return;
  }
  const plan = getInstallmentPlanGroup(groupId);
  const form = els.installmentEditForm;
  if (!plan?.principal || !form || !els.installmentEditModal) {
    alert("Installment plan not found.");
    return;
  }
  const principal = plan.principal;
  const meta = installmentMetaFromNotes(principal.notes);
  form.querySelector('[name="group_id"]').value = plan.group_id;
  form.querySelector('[name="person_name"]').value = principal.person_name || "";
  setCurrencyChoice(form, principal.currency || "AED");
  form.querySelector('[name="principal_amount"]').value = principal.principal_amount || "";
  form.querySelector('[name="down_payment"]').value = Number(meta.downPayment || 0) > 0
    ? trimInventoryNumber(meta.downPayment)
    : "";
  const dateEl = document.getElementById("installmentEditDateInline") || form.elements.namedItem("loan_date");
  if (dateEl) dateEl.value = principal.loan_date || todayISO();
  form.querySelector('[name="installment_count"]').value = meta.count && meta.count >= 2 ? meta.count : "";
  form.querySelector('[name="notes"]').value = cleanInstallmentDisplayNote(principal.notes) || "";

  const title = document.getElementById("installmentEditTitle");
  const desc = document.getElementById("installmentEditDesc");
  if (title) title.textContent = plan.schedule ? "Edit installment schedule" : "Convert to installment schedule";
  if (desc) {
    desc.classList.add("hide");
    desc.textContent = plan.schedule
      ? "Change the monthly plan. Existing payments stay and are re-applied in date order."
      : "Set installment count for this legacy plan. Existing payments stay and are applied oldest-first across the new schedule.";
  }
  if (els.installmentEditSummary) {
    els.installmentEditSummary.innerHTML = `
      <div><small>Paid so far</small><strong>${money(plan.paidTotal, plan.currency)}</strong></div>
      <div><small>Down payment</small><strong>${money(plan.schedule?.downPayment || meta.downPayment || 0, plan.currency)}</strong></div>
      <div><small>Remaining</small><strong>${money(plan.remaining, plan.currency)}</strong></div>
      <div><small>Payments</small><strong>${plan.payments.length}</strong></div>
      <div><small>Current setup</small><strong>${plan.schedule ? `${plan.schedule.count} installments` : "Legacy balance"}</strong></div>
    `;
  }

  updateInstallmentEditPreview();
  els.installmentEditModal.classList.remove("hide");
  els.installmentEditModal.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
}

function updateInstallmentEditPreview(){
  const form = els.installmentEditForm;
  const preview = document.getElementById("installmentEditPreview");
  const monthlyInput = document.getElementById("installmentEditMonthly");
  if (!form || !preview) return;
  const groupId = String(form.querySelector('[name="group_id"]')?.value || "").trim();
  const plan = getInstallmentPlanGroup(groupId);
  const total = Number(form.querySelector('[name="principal_amount"]')?.value || 0);
  const downPayment = Math.max(0, Number(form.querySelector('[name="down_payment"]')?.value || 0));
  const count = Math.floor(Number(form.querySelector('[name="installment_count"]')?.value || 0));
  const currency = String(form.querySelector('[name="currency"]')?.value || "AED");
  const startDate = String(
    document.getElementById("installmentEditDateInline")?.value ||
    form.elements?.namedItem?.("loan_date")?.value ||
    todayISO()
  );
  if (!(total > 0) || count < 2 || downPayment >= total) {
    if (monthlyInput) monthlyInput.value = "";
    preview.innerHTML = `<strong>Updated schedule</strong><p>Enter total amount, an optional down payment below the total, and at least 2 installments.</p>`;
    return;
  }
  const scheduleMeta = buildInstallmentScheduleMeta(total, count, currency, startDate, downPayment);
  const amounts = {
    installmentAmount: scheduleMeta.installmentAmount,
    lastAmount: scheduleMeta.lastAmount
  };
  if (monthlyInput) {
    monthlyInput.value = `${moneyText(amounts.installmentAmount, currency)} × ${count - 1} + last ${moneyText(amounts.lastAmount, currency)}`;
    applyCurrencyFontClass(monthlyInput, currency);
  }
  const draftPrincipal = {
    ...(plan?.principal || {}),
    principal_amount: total,
    currency,
    loan_date: startDate,
    notes: upsertInstallmentMetaInNote("", scheduleMeta)
  };
  const remapped = remapInstallmentPaymentsToSchedule(draftPrincipal, plan?.payments || []);
  const schedule = remapped.schedule;
  const sample = (schedule?.slots || []).slice(0, 4).map(slot =>
    `<li><span>#${slot.index} · ${escapeHtml(displayDate(slot.dueDate))} · ${escapeHtml(slot.status)}</span><strong>${money(slot.paid, currency)} / ${money(slot.scheduled, currency)}</strong></li>`
  ).join("");
  const more = count > 4 ? `<li class="installment-preview-more">+ ${count - 4} more</li>` : "";
  preview.innerHTML = `
    <strong>Updated schedule with existing payments</strong>
    <p>Total ${money(total, currency)} · down payment ${money(scheduleMeta.downPayment, currency)} · financed ${money(scheduleMeta.financedAmount, currency)} · after remap: paid ${money(schedule?.paidTotal || 0, currency)}, remaining ${money(schedule?.remainingTotal || scheduleMeta.financedAmount, currency)}</p>
    <ul class="installment-preview-list">${sample}${more}</ul>
    ${remapped.leftoverTotal > 0.00000001
      ? `<p class="installment-preview-warn">Note: ${money(remapped.leftoverTotal, currency)} of past payments exceeds this schedule total and cannot be slotted.</p>`
      : `<p class="installment-preview-hint">${(plan?.payments || []).length} existing payment(s) will be re-applied oldest first (FIFO).</p>`}
  `;
}

async function submitInstallmentEdit(){
  assertTeamCapability("can_edit_entries", "You do not have permission to edit entries.");
  const form = els.installmentEditForm;
  if (!form) return;
  const groupId = String(form.querySelector('[name="group_id"]')?.value || "").trim();
  const plan = getInstallmentPlanGroup(groupId);
  if (!plan?.principal) throw new Error("Installment plan not found.");

  const personName = String(form.querySelector('[name="person_name"]')?.value || "").trim();
  const currency = String(form.querySelector('[name="currency"]')?.value || "").trim();
  const amount = Number(form.querySelector('[name="principal_amount"]')?.value || 0);
  const loanDate = String(
    document.getElementById("installmentEditDateInline")?.value ||
    form.elements?.namedItem?.("loan_date")?.value ||
    ""
  ).trim();
  const count = Math.floor(Number(form.querySelector('[name="installment_count"]')?.value || 0));
  const downPayment = Math.max(0, Number(form.querySelector('[name="down_payment"]')?.value || 0));
  const displayNote = String(form.querySelector('[name="notes"]')?.value || "").trim();

  if (!personName || !currency || !(amount > 0) || !loanDate) throw new Error("Complete all required fields.");
  if (count < 2 || count > 120) throw new Error("Enter between 2 and 120 installments.");
  if (downPayment >= amount) throw new Error("Down payment must be less than the total plan amount.");

  const existingDownPayment = plan.payments.find(isInstallmentDownPayment) || null;
  const scheduledPaidTotal = plan.payments
    .filter(row => !isInstallmentDownPayment(row))
    .reduce((sum, row) => sum + Number(row.action_amount || 0), 0);
  const financedAmount = installmentFinancedAmount(amount, downPayment, currency);
  if (financedAmount + 0.00000001 < scheduledPaidTotal) {
    throw new Error(`Financed amount cannot be less than installments already paid (${moneyText(scheduledPaidTotal, currency)}).`);
  }
  if (existingDownPayment && !(downPayment > 0)) {
    throw new Error("A recorded down payment cannot be removed here. Keep a positive value or recreate the plan.");
  }

  const scheduleMeta = buildInstallmentScheduleMeta(amount, count, currency, loanDate, downPayment);
  const principalNotes = upsertInstallmentMetaInNote(displayNote, scheduleMeta);
  const draftPrincipal = {
    ...plan.principal,
    person_name: personName,
    currency,
    principal_amount: amount,
    loan_date: loanDate,
    notes: principalNotes
  };
  let nextDownPayment = existingDownPayment;
  if (downPayment > 0) {
    const downNotes = upsertInstallmentMetaInNote(
      cleanInstallmentDisplayNote(existingDownPayment?.notes || "Down payment"),
      { paymentType: "down_payment" }
    );
    nextDownPayment = existingDownPayment
      ? {
          ...existingDownPayment,
          person_name: personName,
          currency,
          action_amount: downPayment,
          loan_date: loanDate,
          action_date: existingDownPayment.action_date || loanDate,
          entry_kind: "partial",
          notes: downNotes
        }
      : {
          id: crypto.randomUUID(),
          group_id: groupId,
          direction: "taken",
          entry_kind: "partial",
          person_name: personName,
          currency,
          principal_amount: null,
          action_amount: downPayment,
          loan_date: loanDate,
          action_date: loanDate,
          notes: downNotes
        };
  }
  const paymentsForRemap = plan.payments
    .filter(row => !isInstallmentDownPayment(row))
    .concat(nextDownPayment ? [nextDownPayment] : []);
  const remapped = remapInstallmentPaymentsToSchedule(draftPrincipal, paymentsForRemap);
  if (remapped.leftoverTotal > 0.00000001) {
    const ok = confirm(
      `${moneyText(remapped.leftoverTotal, currency)} of existing payments exceeds the new schedule total and will stay on payment history without a slot. Continue?`
    );
    if (!ok) return;
  }

  const updatedPrincipal = { ...draftPrincipal };
  state.entries = state.entries.map(entry => entry.id === plan.principal.id ? updatedPrincipal : entry);
  if (!isBackupMode()) {
    queueDatabasePatch(plan.principal.id, {
      person_name: personName,
      currency,
      principal_amount: amount,
      loan_date: loanDate,
      notes: principalNotes
    }, "Installment plan", updatedPrincipal);
  }

  if (nextDownPayment) {
    if (existingDownPayment) {
      state.entries = state.entries.map(entry => entry.id === existingDownPayment.id ? nextDownPayment : entry);
      if (!isBackupMode()) {
        queueDatabasePatch(existingDownPayment.id, {
          person_name: personName,
          currency,
          action_amount: downPayment,
          loan_date: loanDate,
          action_date: nextDownPayment.action_date,
          entry_kind: "partial",
          notes: nextDownPayment.notes
        }, "Installment down payment", nextDownPayment, { silent: true });
      }
    } else {
      saveEntriesImmediately(nextDownPayment, { label: "Installment down payment", notify: false });
    }
  }

  for (const row of remapped.remaps){
    const updatedPayment = {
      ...row.payment,
      person_name: personName,
      currency,
      loan_date: loanDate,
      entry_kind: row.entry_kind,
      notes: row.notes
    };
    state.entries = state.entries.map(entry => entry.id === row.id ? updatedPayment : entry);
    if (!isBackupMode()) {
      queueDatabasePatch(row.id, {
        person_name: personName,
        currency,
        loan_date: loanDate,
        entry_kind: row.entry_kind,
        notes: row.notes
      }, "Installment payment remap", updatedPayment, { silent: true });
    }
  }

  closeModal("installmentEditModal");
  if (isBackupMode()) refreshBackupView();
  else renderAll();
  logCompanyActivity(
    "edit",
    "installments",
    `Updated installment plan "${personName}" (${moneyText(amount, currency)}, down payment ${moneyText(downPayment, currency)}, ${count} installments)`,
    { entityType: "installment", entityId: groupId }
  );
  activate("installments");
}

async function openGoodsModal(mode, options = {}){
  els.goodsModal.classList.remove("hide");
  els.goodsModal.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
  els.goodsBoughtForm.classList.toggle("hide", mode !== "bought");
  els.goodsSoldForm.classList.toggle("hide", mode !== "sold");
  const dialog = document.getElementById("goodsModalDialog");
  const soldDateInline = document.getElementById("goodsSoldDateInline");
  const boughtDateInline = els.goodsBoughtDateInline || document.getElementById("goodsBoughtDateInline");
  dialog?.classList.add("goods-sale-dialog");
  dialog?.classList.toggle("inventory-customer-create-dialog", mode === "sold" && options.addCustomer === true && !options.groupId && !options.seedFromGroupId);
  if (soldDateInline) {
    soldDateInline.classList.toggle("hide", mode !== "sold");
    soldDateInline.required = mode === "sold";
    if (mode !== "sold") soldDateInline.removeAttribute("required");
  }
  if (boughtDateInline) {
    boughtDateInline.classList.toggle("hide", mode !== "bought");
    boughtDateInline.required = mode === "bought";
    if (mode !== "bought") boughtDateInline.removeAttribute("required");
  }
  const seedFromGroupId = String(options.seedFromGroupId || "").trim();
  const addBrandMode = options.addBrand === true || options.relatedOnly === true;
  const restockOnly = !addBrandMode && (
    options.restockOnly === true || (!!options.groupId && !seedFromGroupId && options.allowRelated !== true)
  );
  // Legacy groupId without seed = restock-only. seedFromGroupId = section family purchase.
  state.inventoryDraft.purchaseGroupId = restockOnly ? String(options.groupId || options.seedFromGroupId || "") : "";
  state.inventoryDraft.purchaseSeedType = String(options.seedType || "").trim();
  state.inventoryDraft.purchaseSeedCategory = String(options.seedCategory || "").trim();
  state.inventoryDraft.purchaseSeedCurrency = String(options.seedCurrency || "").trim();
  state.inventoryDraft.saleGroupIds = (options.groupId || seedFromGroupId)
    ? [String(options.groupId || seedFromGroupId)]
    : [];
  if (els.goodsNewItemFields) els.goodsNewItemFields.classList.add("hide");
  if (els.goodsNewItemToggleBtn) els.goodsNewItemToggleBtn.textContent = "+ Add New";

  if (mode === "bought"){
    try { await ensureInventoryBrandsLoaded(false); } catch (_) {}
    const seedGroupId = seedFromGroupId || (restockOnly ? state.inventoryDraft.purchaseGroupId : "");
    const seedGroup = seedGroupId
      ? getGoodsGroups({ applyUiFilters: false }).find(g => g.group_id === seedGroupId)
      : null;
    const familyMode = !!seedGroup && !restockOnly && !addBrandMode;

    if (seedGroup) {
      state.inventoryDraft.purchaseSeedType = normalizeInventoryItemType(seedGroup.itemType || "General");
      state.inventoryDraft.purchaseSeedCategory = normalizeInventoryCategory(seedGroup.itemCategory);
      state.inventoryDraft.purchaseSeedCurrency = seedGroup.currency || state.lastCurrency || "AED";
    } else if (options.seedType) {
      state.inventoryDraft.purchaseSeedType = normalizeInventoryItemType(options.seedType);
      if (options.seedCategory) {
        state.inventoryDraft.purchaseSeedCategory = normalizeInventoryCategory(options.seedCategory);
      }
    }

    if (addBrandMode) {
      const typeLabel = state.inventoryDraft.purchaseSeedType || seedGroup?.itemType || "section";
      els.goodsModalTitle.textContent = `Add brand / variant · ${typeLabel}`;
      els.goodsModalDesc.textContent = `Create new ${typeLabel} stock. Each brand + variant becomes its own sellable item in this section.`;
    } else if (familyMode) {
      els.goodsModalTitle.textContent = `Add ${normalizeInventoryItemType(seedGroup.itemType)} purchase`;
      els.goodsModalDesc.textContent = `Restock this item, or add more brands/variants under ${normalizeInventoryItemType(seedGroup.itemType)}.`;
    } else if (seedGroup) {
      els.goodsModalTitle.textContent = "Restock inventory item";
      els.goodsModalDesc.textContent = "Record additional stock for this exact item.";
    } else {
      els.goodsModalTitle.textContent = "Add Inventory Item";
      els.goodsModalDesc.textContent = "Add purchased stock. Item type becomes a section (Perfumes, Electronics…). Brand + variant are sellable lines inside it.";
    }
    els.goodsModalDesc.classList.toggle("hide", false);
    els.goodsBoughtForm.reset();
    if (boughtDateInline) boughtDateInline.value = todayISO();

    if (addBrandMode) {
      const seed = {
        itemType: state.inventoryDraft.purchaseSeedType || seedGroup?.itemType || "General",
        itemCategory: state.inventoryDraft.purchaseSeedCategory || seedGroup?.itemCategory || INVENTORY_CATEGORY_COUNT,
        currency: state.inventoryDraft.purchaseSeedCurrency || seedGroup?.currency || state.lastCurrency || "AED"
      };
      if (els.goodsPurchaseLines) els.goodsPurchaseLines.innerHTML = "";
      addGoodsPurchaseLine(seed);
    } else if (seedGroup) {
      const restockPrefill = {
        restockGroupId: seedGroup.group_id,
        locked: true,
        itemName: seedGroup.person_name || "",
        itemType: seedGroup.itemType || "General",
        itemCategory: seedGroup.itemCategory,
        quantityUnit: seedGroup.quantityUnit,
        brand: seedGroup.brand || "",
        brandId: seedGroup.brandId || "",
        variantLabel: seedGroup.variantLabel || "",
        variantId: seedGroup.variantId || "",
        currency: seedGroup.currency || state.lastCurrency || "AED",
        sellingPrice: seedGroup.defaultUnitSoldPrice ? trimInventoryNumber(seedGroup.defaultUnitSoldPrice) : "",
        itemDescription: seedGroup.itemDescription || "",
        defaultTaxRate: seedGroup.defaultTaxRate,
        defaultTaxMode: seedGroup.defaultTaxMode
      };
      if (familyMode) {
        if (els.goodsPurchaseLines) els.goodsPurchaseLines.innerHTML = "";
        addGoodsPurchaseLine(restockPrefill);
        addGoodsPurchaseLine({
          ...inventoryPurchaseLineSeedPrefill(),
          itemCategory: seedGroup.itemCategory,
          currency: seedGroup.currency || state.lastCurrency || "AED"
        });
      } else {
        renderGoodsPurchaseLines(restockPrefill);
      }
    } else {
      renderGoodsPurchaseLines({
        currency: state.lastCurrency || "AED",
        itemType: state.inventoryDraft.purchaseSeedType || "General",
        itemCategory: state.inventoryDraft.purchaseSeedCategory || INVENTORY_CATEGORY_COUNT
      });
    }
    defaultDateInputs(els.goodsBoughtForm);
    if (boughtDateInline && !boughtDateInline.value) boughtDateInline.value = todayISO();
    updateGoodsBoughtTotal();
    syncGoodsPurchaseAddButtonLabel();
  } else {
    const saleFocusId = options.groupId || seedFromGroupId;
    const addingCustomerOnly = options.addCustomer && !saleFocusId;
    els.goodsSoldForm.classList.toggle("inventory-customer-only-form", !!addingCustomerOnly);
    els.goodsModalTitle.textContent = addingCustomerOnly ? "Add Customer" : "Create Sales Invoice";
    els.goodsModalDesc.textContent = addingCustomerOnly
      ? "Save the customer profile and contact details."
      : "";
    els.goodsModalDesc.classList.toggle("hide", !addingCustomerOnly);
    els.goodsSoldForm.reset();
    els.goodsSoldForm.dataset.addCustomerOnly = addingCustomerOnly ? "1" : "0";
    const soldSubmit = els.goodsSoldForm.querySelector('button[type="submit"]');
    if (soldSubmit) soldSubmit.textContent = addingCustomerOnly ? "Save Customer" : "Save Sale";
    if (soldDateInline) {
      soldDateInline.value = todayISO();
      soldDateInline.classList.toggle("hide", !!addingCustomerOnly);
    }
    if (els.goodsReceiptNumber) els.goodsReceiptNumber.value = nextInvoiceNumber();
    if (els.goodsSalePaidAmount) {
      els.goodsSalePaidAmount.dataset.autoPaid = "true";
      els.goodsSalePaidAmount.disabled = false;
      els.goodsSalePaidAmount.value = "";
      els.goodsSalePaidAmount.placeholder = "0.00";
    }
    if (els.goodsSaleBalanceAmount) els.goodsSaleBalanceAmount.value = "";
    renderGoodsCustomerOptions();
    if (options.addCustomer && els.goodsCustomerSelect) {
      els.goodsCustomerSelect.value = INVENTORY_NEW_CUSTOMER_VALUE;
      syncGoodsCustomerFields();
      els.goodsNewCustomerName?.focus();
    }
    syncGoodsCustomerFields();
    renderGoodsSaleLines(state.inventoryDraft.saleGroupIds || []);
    renderGoodsSelectors();
    defaultDateInputs(els.goodsSoldForm);
    if (soldDateInline && !soldDateInline.value) soldDateInline.value = todayISO();
    updateGoodsSaleGrandTotal();
    updateGoodsSaleWalletSelector();
  }
}

async function saveGoodsBought(form){
  const fd = new FormData(form);
  const legacyRestockGroupId = String(state.inventoryDraft.purchaseGroupId || "").trim();
  const allGroups = getGoodsGroups({ applyUiFilters: false });
  const groupsById = new Map(allGroups.map(g => [String(g.group_id), g]));
  const walletId = String(fd.get("purchase_wallet_id") || "").trim();
  const boughtDate = String(fd.get("bought_date") || "");
  const lines = collectGoodsPurchaseLines();
  if (!boughtDate) throw new Error("Purchase date is required.");
  if (!lines.length) throw new Error("Add at least one purchase item.");

  const prepared = lines.map((line, index) => {
    // Restock-only modal uses purchaseGroupId; family mode stamps data-restock-group-id per line.
    // Prefer per-line restock stamp. Fall back to restock-only modal group only when there is a single line.
    const restockGroupId = String(line.restockGroupId || "").trim()
      || (legacyRestockGroupId && lines.length === 1 ? legacyRestockGroupId : "");
    const restockGroup = restockGroupId ? groupsById.get(restockGroupId) : null;
    const hasPrice = Number(line.unitActualPrice || 0) > 0;
    // Skip unused restock row when user only adds a new brand/variant.
    if (restockGroup && !hasPrice) return null;
    // Skip empty extra lines (e.g. unused "Add brand / variant" row).
    if (!restockGroup && !String(line.itemName || "").trim() && !hasPrice) return null;

    const itemName = restockGroup ? restockGroup.person_name : line.itemName;
    const currency = restockGroup ? restockGroup.currency : line.currency;
    const itemCategory = restockGroup
      ? normalizeInventoryCategory(restockGroup.itemCategory)
      : normalizeInventoryCategory(line.itemCategory);
    const itemType = restockGroup
      ? normalizeInventoryItemType(restockGroup.itemType)
      : normalizeInventoryItemType(line.itemType);
    const quantityUnit = inventoryBaseUnitForCategory(itemCategory);
    const boughtQty = normalizeStoredInventoryQty(line.boughtQty, itemCategory, 0);
    const unitActualPrice = Number(line.unitActualPrice || 0);
    const sellingPrice = Number(line.sellingPrice || 0);
    const itemDescription = restockGroup
      ? (restockGroup.itemDescription || line.itemDescription || "")
      : line.itemDescription;
    const brand = restockGroup ? (restockGroup.brand || "") : String(line.brand || "").trim();
    const brandId = restockGroup ? (restockGroup.brandId || "") : String(line.brandId || "").trim();
    const variantLabel = restockGroup ? (restockGroup.variantLabel || "") : String(line.variantLabel || "").trim();
    const variantId = restockGroup ? (restockGroup.variantId || "") : String(line.variantId || "").trim();
    if (!itemName || !currency) throw new Error(`Complete all required fields on item ${index + 1}.`);
    if (!(unitActualPrice > 0)) throw new Error(`Enter a valid purchase price on item ${index + 1}.`);
    if (!(boughtQty > 0)) throw new Error(`Enter a valid ${inventoryQtyFieldLabel(itemCategory).toLowerCase()} on item ${index + 1}.`);
    if (!itemType) throw new Error(`Select or enter an item type on item ${index + 1}.`);
    const allowedCurrencies = getAllowedCurrencies();
    const pageCurrencies = getPageScopedCurrencies();
    const normalizedCurrency = normalizeCurrencyCode(currency);
    if (!allowedCurrencies.includes(normalizedCurrency) || !pageCurrencies.includes(normalizedCurrency)) {
      throw new Error(`Currency "${currency}" is not supported on item ${index + 1}.`);
    }
    const purchaseTax = calculateTaxBreakdown(
      unitActualPrice * boughtQty,
      line.taxRate,
      line.taxMode,
      line.taxApplied
    );
    return {
      restockGroup,
      itemName,
      currency: normalizedCurrency,
      itemCategory,
      itemType,
      quantityUnit,
      brand,
      brandId,
      variantLabel,
      variantId,
      boughtQty,
      unitActualPrice,
      sellingPrice,
      itemDescription,
      purchaseTax,
      totalActualPrice: purchaseTax.total
    };
  }).filter(Boolean);

  if (!prepared.length) throw new Error("Add at least one purchase item with a name and cost.");

  const currencies = new Set(prepared.map(line => line.currency));
  const singleCurrency = currencies.size === 1;
  const walletCurrency = singleCurrency ? prepared[0].currency : "";
  const walletTotal = prepared.reduce((sum, line) => sum + Number(line.totalActualPrice || 0), 0);
  if (walletId) {
    if (!singleCurrency) throw new Error("Wallet deduction is available only when all purchase items share one currency.");
    validateInventoryWallet(walletId, walletCurrency, walletTotal, "deduct");
  }

  // Persist any custom brand names into the catalog for future filtering/variants.
  if (!isGuestMode() && state.sessionUser) {
    for (const line of prepared) {
      if (!line.brand || line.brandId || line.restockGroup) continue;
      const existing = getInventoryBrandCatalog().find(b =>
        String(b.name || "").trim().toLowerCase() === line.brand.toLowerCase()
      );
      if (existing) {
        line.brandId = existing.id;
        continue;
      }
      try {
        const res = unwrapRpcJson(await supabaseRpc("app_upsert_goods_brand", {
          p_id: null,
          p_name: line.brand,
          p_item_type: line.itemType || "General",
          p_notes: null
        }));
        if (res?.id) line.brandId = res.id;
      } catch (err) {
        console.warn("Could not auto-save inventory brand:", err);
      }
    }
    try { await ensureInventoryBrandsLoaded(true); } catch (_) {}
  }

  const payloads = [];
  const usedCodes = getExistingInventoryCodes();
  for (const line of prepared) {
    if (line.restockGroup) {
      const currentGroup = line.restockGroup;
      const itemCode = currentGroup.itemCode || nextPrefixedHexCode("ITM", usedCodes);
      payloads.push({
        group_id: currentGroup.group_id,
        direction: "taken",
        entry_kind: "partial",
        person_name: currentGroup.person_name,
        currency: currentGroup.currency,
        principal_amount: null,
        action_amount: line.totalActualPrice,
        loan_date: currentGroup.principal?.loan_date,
        action_date: boughtDate,
        notes: upsertGoodsMetaInNote(normalizeGoodsNote(null, true), {
          boughtQty: line.boughtQty,
          unitActualPrice: line.unitActualPrice,
          unitSoldPrice: line.sellingPrice > 0 ? line.sellingPrice : null,
          itemCode,
          itemDescription: line.itemDescription,
          itemType: line.itemType,
          itemCategory: line.itemCategory,
          quantityUnit: line.quantityUnit,
          brand: line.brand || currentGroup.brand || "",
          brandId: line.brandId || currentGroup.brandId || "",
          variantLabel: line.variantLabel || currentGroup.variantLabel || "",
          variantId: line.variantId || currentGroup.variantId || "",
          transactionType: "PURCHASE",
          ...taxMetaFromBreakdown(line.purchaseTax)
        })
      });
      continue;
    }

    const itemCode = nextPrefixedHexCode("ITM", usedCodes);
    payloads.push({
      group_id: crypto.randomUUID(),
      direction: "taken",
      entry_kind: "principal",
      person_name: line.itemName,
      currency: line.currency,
      principal_amount: line.totalActualPrice,
      action_amount: null,
      loan_date: boughtDate,
      action_date: null,
      notes: upsertGoodsMetaInNote(normalizeGoodsNote(null, true), {
        boughtQty: line.boughtQty,
        unitActualPrice: line.unitActualPrice,
        unitSoldPrice: line.sellingPrice > 0 ? line.sellingPrice : null,
        itemCode,
        itemDescription: line.itemDescription,
        itemType: line.itemType,
        itemCategory: line.itemCategory,
        quantityUnit: line.quantityUnit,
        brand: line.brand || "",
        brandId: line.brandId || "",
        variantLabel: line.variantLabel || "",
        variantId: line.variantId || "",
        transactionType: "ITEM",
        ...taxMetaFromBreakdown(line.purchaseTax)
      })
    });
  }

  const restockCount = prepared.filter(line => line.restockGroup).length;
  const newCount = prepared.length - restockCount;
  saveEntriesImmediately(payloads, {
    label: newCount && restockCount
      ? "Inventory purchase"
      : (restockCount ? "Inventory purchase" : (payloads.length > 1 ? "Inventory items" : "Inventory item"))
  });
  if (walletId) {
    const walletLabel = prepared.length === 1
      ? {
          itemName: prepared[0].itemName,
          itemCode: prepared[0].restockGroup?.itemCode || ""
        }
      : {
          itemName: `${prepared.length} items`,
          itemCode: ""
        };
    await createWalletEntryForInventory(walletId, walletTotal, boughtDate, walletCurrency, "purchase", walletLabel);
  }
  closeModal("goodsModal");
}

async function saveInventoryCustomerOnly(form, customerName, customerContact, fd){
  const customerId = nextInventoryCustomerId(customerName);
  const today = String(fd.get("sold_date") || "") || todayISO();
  const allowedCurrencies = getPageScopedCurrencies();
  const currency = allowedCurrencies.includes(state.lastCurrency)
    ? state.lastCurrency
    : (allowedCurrencies[0] || "AED");
  const payload = {
    group_id: crypto.randomUUID(),
    direction: "taken",
    entry_kind: "partial",
    person_name: customerName,
    currency,
    principal_amount: null,
    action_amount: 0,
    loan_date: today,
    action_date: today,
    notes: upsertGoodsMetaInNote(normalizeGoodsNote("Customer record", true), {
      customerName,
      customerId,
      customerPhone: customerContact.phone || "",
      customerAddress: customerContact.address || "",
      customerCompany: customerContact.company || "",
      customerTrn: customerContact.trn || "",
      customerEmail: customerContact.email || "",
      transactionType: INVENTORY_TX_CUSTOMER
    })
  };
  // Await the domain write so a standalone customer survives refresh immediately.
  await saveEntriesImmediately(payload, { label: "Customer", awaitSync: true });
  state.inventorySalesLoaded = false;
  try {
    if (typeof loadInventorySalesForCustomers === "function") {
      await loadInventorySalesForCustomers({ force: true });
    }
  } catch (_) {
    // The local optimistic customer event remains visible; retry on next Customers open.
    state.inventorySalesLoaded = false;
  }
  form.reset();
  closeModal("goodsModal");
  if (state.inventoryView === "customers" && typeof renderInventoryOutstandingSection === "function") {
    renderInventoryOutstandingSection();
  }
}

async function saveGoodsSold(form){
  const fd = new FormData(form);
  const soldDate = String(fd.get("sold_date") || "");
  const customerName = getSelectedGoodsCustomerName(form);
  const customerContact = getSelectedGoodsCustomerContact(form);
  const receiptNumber = String(fd.get("receipt_number") || "").trim() || nextInvoiceNumber();
  const soldNotes = String(fd.get("notes") || "").trim() || null;
  const walletId = String(fd.get("sale_wallet_id") || "").trim();
  const saleLines = collectGoodsSaleLines();
  if (!customerName) throw new Error("Customer name is required.");
  if (!saleLines.length) {
    await saveInventoryCustomerOnly(form, customerName, customerContact, fd);
    return;
  }
  if (!soldDate) throw new Error("Sold date is required.");
  closeModal("goodsModal");
  await commitInventorySaleInvoice({
    soldDate,
    customerName,
    customerContact,
    receiptNumber,
    soldNotes,
    walletId,
    paidAmountRaw: String(fd.get("paid_amount") || "").trim(),
    saleLines
  });
}

function addInventorySettlementPayloads(payloads, receiptData, remainingSettlement, settlementDate, settlementNotes, settlementId, paymentReceiptNumber = ""){
  const rows = receiptData.saleRows
    .filter(saleRow => saleRow.balance > 0.00000001)
    .sort((a, b) =>
      dateStamp(a.entry.action_date || a.entry.created_at) - dateStamp(b.entry.action_date || b.entry.created_at) ||
      String(a.entry.id || "").localeCompare(String(b.entry.id || ""))
    );
  for (const row of rows){
    if (remainingSettlement.amount <= 0.00000001) break;
    const paidForLine = Math.min(row.balance, remainingSettlement.amount);
    remainingSettlement.amount = Math.max(remainingSettlement.amount - paidForLine, 0);
    const lineBalance = Math.max(row.balance - paidForLine, 0);
    payloads.push({
      group_id: row.entry.group_id,
      direction: "taken",
      entry_kind: lineBalance <= 0.00000001 ? "full" : "partial",
      person_name: row.principalEntry?.person_name || row.itemName,
      currency: row.currency,
      principal_amount: null,
      action_amount: paidForLine,
      loan_date: row.entry.loan_date,
      action_date: settlementDate,
      notes: upsertGoodsMetaInNote(normalizeGoodsNote(settlementNotes, true), {
        itemCode: row.itemCode,
        itemCategory: row.itemCategory,
        quantityUnit: inventoryBaseUnitForCategory(row.itemCategory),
        customerName: receiptData.customerName,
        customerId: receiptData.customerId || getInventoryCustomerId(receiptData.customerName),
        customerPhone: receiptData.customerPhone || "",
        customerAddress: receiptData.customerAddress || "",
        customerCompany: receiptData.customerCompany || "",
        customerTrn: receiptData.customerTrn || "",
        customerEmail: receiptData.customerEmail || "",
        receiptNumber: receiptData.receiptNumber,
        invoiceNumber: receiptData.invoiceNumber,
        paymentReceiptNumber,
        transactionType: INVENTORY_TX_SETTLEMENT,
        paidAmount: paidForLine,
        balanceAmount: lineBalance,
        paymentStatus: lineBalance <= 0.00000001 ? "FULL" : "PARTIAL",
        settlementForEntryId: row.entry.id,
        settlementId
      })
    });
  }
}

function renderGoodsSettlementInvoiceList(invoices){
  if (!els.goodsSettlementInvoiceListField || !els.goodsSettlementInvoiceList) return;
  if (!invoices.length){
    els.goodsSettlementInvoiceListField.classList.add("hide");
    els.goodsSettlementInvoiceList.innerHTML = "";
    return;
  }
  els.goodsSettlementInvoiceListField.classList.remove("hide");
  els.goodsSettlementInvoiceList.innerHTML = invoices.map(invoice => `
    <label class="settlement-invoice-option">
      <input type="checkbox" class="goods-settlement-invoice-check" value="${escapeHtml(invoice.receiptNumber)}" data-entry-id="${escapeHtml(invoice.entryId)}" data-currency="${escapeHtml(invoice.currency || "")}" data-balance="${escapeHtml(invoice.balanceTotal)}" data-date="${escapeHtml(invoice.oldestDate || invoice.date || "")}" checked>
      <span>
        <strong>${escapeHtml(invoice.invoiceNumber || invoice.receiptNumber)}</strong>
        <small>${escapeHtml(displayDate(invoice.oldestDate || invoice.date || "—"))} • Balance ${escapeHtml(invoice.balanceText)}</small>
      </span>
    </label>
  `).join("");
}

function selectedGoodsSettlementInvoices(){
  if (!els.goodsSettlementInvoiceList) return [];
  return Array.from(els.goodsSettlementInvoiceList.querySelectorAll(".goods-settlement-invoice-check:checked"))
    .map(input => ({
      receiptNumber: input.value,
      entryId: input.dataset.entryId || "",
      currency: input.dataset.currency || "",
      balance: Number(input.dataset.balance || 0),
      date: input.dataset.date || ""
    }))
    .filter(invoice => invoice.receiptNumber && invoice.balance > 0.00000001);
}

function updateGoodsSettlementSelectionTotals(){
  const draft = state.inventoryDraft.settlement;
  if (draft?.mode !== "customer") return;
  const selected = selectedGoodsSettlementInvoices();
  const currencies = new Set(selected.map(invoice => invoice.currency).filter(Boolean));
  const total = selected.reduce((sum, invoice) => sum + Number(invoice.balance || 0), 0);
  const currency = currencies.size === 1 ? Array.from(currencies)[0] : "";
  if (els.goodsSettlementBalance) {
    els.goodsSettlementBalance.value = selected.length && currency ? moneyText(total, currency) : (selected.length ? "Select one currency only" : "Select invoices");
    applyCurrencyFontClass(els.goodsSettlementBalance, currency);
  }
  if (els.goodsSettlementAmount) {
    els.goodsSettlementAmount.disabled = !selected.length || currencies.size !== 1;
    if (currency) els.goodsSettlementAmount.max = trimInventoryNumber(total);
    else els.goodsSettlementAmount.removeAttribute("max");
    const current = Number(els.goodsSettlementAmount.value || 0);
    if (!current || current > total || currencies.size !== 1) {
      els.goodsSettlementAmount.value = currency ? trimInventoryNumber(total) : "";
    }
  }
  state.inventoryDraft.settlement.currency = currency;
  state.inventoryDraft.settlement.balance = total;
  updateGoodsSettlementWalletSelector(currency);
}

function openGoodsSettlementModal(entryId){
  const entry = state.entries.find(e => e.id === entryId && e.entry_kind !== "principal" && hasGoodsTag(e.notes));
  if (!entry){
    alert("Sale entry not found.");
    return;
  }
  const meta = goodsMetaFromNotes(entry.notes);
  const receiptNumber = meta.receiptNumber || meta.invoiceNumber || meta.saleSetId || shortId(entry.id) || "";
  const receiptData = getInventoryReceiptData(receiptNumber, entry);
  if (receiptData.totalsByCurrency.size !== 1){
    alert("Balance clearance is available only for a single-currency receipt.");
    return;
  }
  if (receiptData.balanceTotal <= 0.00000001){
    alert("This invoice has no balance amount to clear.");
    return;
  }
  state.inventoryDraft.settlement = {
    mode: "receipt",
    entryId,
    receiptNumber,
    currency: receiptData.currency,
    balance: receiptData.balanceTotal
  };
  if (els.goodsSettlementForm) els.goodsSettlementForm.reset();
  renderGoodsSettlementInvoiceList([]);
  if (els.goodsSettlementReceipt) els.goodsSettlementReceipt.value = receiptData.invoiceNumber || receiptNumber;
  if (els.goodsSettlementCustomer) els.goodsSettlementCustomer.value = receiptData.customerName || "Walk-in customer";
  if (els.goodsSettlementBalance) {
    els.goodsSettlementBalance.value = moneyText(receiptData.balanceTotal, receiptData.currency);
    applyCurrencyFontClass(els.goodsSettlementBalance, receiptData.currency);
  }
  if (els.goodsSettlementAmount) {
    els.goodsSettlementAmount.disabled = false;
    els.goodsSettlementAmount.value = trimInventoryNumber(receiptData.balanceTotal);
    els.goodsSettlementAmount.max = trimInventoryNumber(receiptData.balanceTotal);
  }
  if (els.goodsSettlementDate) els.goodsSettlementDate.value = todayISO();
  updateGoodsSettlementWalletSelector(receiptData.currency);
  els.goodsSettlementModal.classList.remove("hide");
  els.goodsSettlementModal.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
}

function openGoodsCustomerSettlementModal(customerName){
  const invoices = outstandingInvoicesForCustomer(customerName).filter(invoice => invoice.canSettle);
  if (!invoices.length){
    alert("No single-currency outstanding invoices found for this customer.");
    return;
  }
  state.inventoryDraft.settlement = {
    mode: "customer",
    customerName,
    receiptNumber: "Multiple invoices",
    currency: "",
    balance: 0
  };
  if (els.goodsSettlementForm) els.goodsSettlementForm.reset();
  if (els.goodsSettlementReceipt) els.goodsSettlementReceipt.value = "Multiple invoices";
  if (els.goodsSettlementCustomer) els.goodsSettlementCustomer.value = customerName || "Walk-in customer";
  renderGoodsSettlementInvoiceList(invoices);
  if (els.goodsSettlementDate) els.goodsSettlementDate.value = todayISO();
  updateGoodsSettlementSelectionTotals();
  els.goodsSettlementModal.classList.remove("hide");
  els.goodsSettlementModal.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
}

async function saveGoodsSettlement(form){
  const draft = state.inventoryDraft.settlement;
  if (!draft?.receiptNumber) throw new Error("Settlement invoice was not selected.");
  const fd = new FormData(form);
  const settlementAmount = Number(fd.get("settlement_amount") || 0);
  const settlementDate = String(fd.get("settlement_date") || "");
  const settlementNotes = String(fd.get("notes") || "").trim() || "Balance settlement";
  const walletId = String(fd.get("settlement_wallet_id") || "").trim();
  if (!settlementDate) throw new Error("Settlement date is required.");
  if (!Number.isFinite(settlementAmount) || settlementAmount <= 0) throw new Error("Settlement amount must be greater than zero.");

  let remainingSettlement = { amount: settlementAmount };
  const settlementId = crypto.randomUUID();
  const paymentReceiptNumber = nextPaymentReceiptNumber();
  const payloads = [];
  let settlementCurrency = String(draft.currency || "").trim();
  let customerName = "";
  let receiptLabel = draft.receiptNumber || "";

  if (draft.mode === "customer"){
    const selected = selectedGoodsSettlementInvoices()
      .sort((a, b) => dateStamp(a.date) - dateStamp(b.date) || String(a.receiptNumber).localeCompare(String(b.receiptNumber)));
    if (!selected.length) throw new Error("Select at least one invoice to settle.");
    const selectedCurrencies = new Set(selected.map(invoice => invoice.currency).filter(Boolean));
    if (selectedCurrencies.size !== 1) throw new Error("Select invoices from one currency only.");
    settlementCurrency = Array.from(selectedCurrencies)[0];
    customerName = draft.customerName || "";
    receiptLabel = selected.map(invoice => invoice.invoiceNumber || invoice.receiptNumber).filter(Boolean).join(", ") || "Multiple invoices";
    const selectedBalance = selected.reduce((sum, invoice) => sum + Number(invoice.balance || 0), 0);
    if (settlementAmount > selectedBalance + 0.00000001) throw new Error("Settlement amount cannot exceed the selected balance.");

    for (const invoice of selected){
      if (remainingSettlement.amount <= 0.00000001) break;
      const fallbackEntry = state.entries.find(e => e.id === invoice.entryId) || null;
      const receiptData = getInventoryReceiptData(invoice.receiptNumber, fallbackEntry);
      if (receiptData.totalsByCurrency.size !== 1) continue;
      if (!customerName) customerName = receiptData.customerName || "";
      addInventorySettlementPayloads(payloads, receiptData, remainingSettlement, settlementDate, settlementNotes, settlementId, paymentReceiptNumber);
    }
  } else {
    const fallbackEntry = state.entries.find(e => e.id === draft.entryId) || null;
    const receiptData = getInventoryReceiptData(draft.receiptNumber, fallbackEntry);
    if (receiptData.totalsByCurrency.size !== 1) throw new Error("Balance clearance is available only for a single-currency receipt.");
    if (settlementAmount > receiptData.balanceTotal + 0.00000001) throw new Error("Settlement amount cannot exceed the current balance.");
    settlementCurrency = receiptData.currency || settlementCurrency;
    customerName = receiptData.customerName || "";
    receiptLabel = receiptData.invoiceNumber || receiptData.receiptNumber || receiptLabel;
    addInventorySettlementPayloads(payloads, receiptData, remainingSettlement, settlementDate, settlementNotes, settlementId, paymentReceiptNumber);
  }
  if (!payloads.length) throw new Error("No outstanding balance found for the selected invoice(s).");
  if (remainingSettlement.amount > 0.00000001) throw new Error("Settlement amount exceeds the current outstanding balance.");

  if (walletId) {
    if (!settlementCurrency) throw new Error("Wallet top-up requires a single settlement currency.");
    validateInventoryWallet(walletId, settlementCurrency, settlementAmount, "topup");
  }

  saveEntriesImmediately(payloads, { label: "Settlement" });
  if (walletId) {
    await createWalletEntryForInventory(walletId, settlementAmount, settlementDate, settlementCurrency, "settlement", {
      customerName,
      receiptNumber: receiptLabel
    });
  }
  state.inventoryDraft.settlement = null;
  closeModal("goodsSettlementModal");
}

function openEditModal(id) {
  const entry = state.entries.find(e => e.id === id);
  if (!entry) return;
  if (entry.entry_kind === "principal" && hasGoodsTag(entry.notes)) {
    openInventoryEditItemModal(id);
    return;
  }
  if (entry.entry_kind === "principal" && hasInstallmentTag(entry.notes) && !hasExpenseAccountTag(entry.notes)) {
    openInstallmentEditModal(entry.group_id);
    return;
  }
  const isGoodsSaleEntry = hasGoodsTag(entry.notes);
  const requiredCapability = isGoodsSaleEntry ? "can_edit_invoices" : "can_edit_entries";
  if (!teamCapability(requiredCapability)) {
    alert(isGoodsSaleEntry ? "You do not have permission to edit invoices." : "You do not have permission to edit entries.");
    return;
  }
  if (entry.entry_kind !== "principal" && hasExpenseAccountTag(entry.notes || "") && typeof openExpenseTransactionEditModal === "function") {
    const expenseMeta = expenseMetaFromNotes(entry.notes || "");
    const rowType = String(expenseMeta.rowType || "").toUpperCase();
    const isTransfer = String(expenseMeta.expenseType || "").toLowerCase() === "transfer";
    if (!isTransfer && (rowType === "TOPUP" || rowType === "EXPENSE") && openExpenseTransactionEditModal(entry)) return;
  }
  state.editId = id;
  state.editKind = entry.entry_kind;
  const isInstallmentPayment = entry.entry_kind !== "principal" && hasInstallmentTag(entry.notes) && !isInstallmentDownPayment(entry);
  const editHeadTitle = els.editModal?.querySelector(".modal-head h3");
  const editHeadDesc = els.editModal?.querySelector(".modal-head p");
  if (editHeadTitle) editHeadTitle.textContent = isInstallmentPayment ? "Edit installment payment" : "Edit entry";
  if (editHeadDesc) editHeadDesc.textContent = isInstallmentPayment
    ? "Update this payment. The remaining installment schedule will recalculate automatically."
    : "Update the record details below.";
  const isExpenseAccountPrincipal = entry.entry_kind === "principal" && hasExpenseAccountTag(entry.notes);
  const expenseEditMeta = hasExpenseAccountTag(entry.notes) ? expenseMetaFromNotes(entry.notes) : null;
  const expenseEditRowType = String(expenseEditMeta?.rowType || "").toUpperCase();
  if (isExpenseAccountPrincipal && editHeadTitle) {
    editHeadTitle.textContent = "Edit wallet";
    if (editHeadDesc) editHeadDesc.textContent = "Update the wallet profile and opening balance without altering its transaction history.";
  } else if (expenseEditRowType === "TOPUP" && editHeadTitle) {
    editHeadTitle.textContent = "Edit money added";
    if (editHeadDesc) editHeadDesc.textContent = "Revise the amount, date, notes, and any optional source details.";
  } else if (expenseEditRowType === "EXPENSE" && editHeadTitle) {
    editHeadTitle.textContent = "Edit expense";
    if (editHeadDesc) editHeadDesc.textContent = "Revise the amount, date, notes, tax, and optional business details.";
  }
  const accountTypeGroup = document.getElementById("editAccountTypeGroup");
  const accountTypeSelect = document.getElementById("editAccountType");
  const nameLabel = document.getElementById("editNameLabel");

  if (entry.entry_kind === "principal") {
    document.getElementById('editPersonGroup').classList.remove('hide');
    document.getElementById('editCurrencyGroup').classList.remove('hide');
    document.getElementById('editName').value = entry.person_name || "";
    document.getElementById('editName').required = true;
    setCurrencyChoice(els.editForm, entry.currency || "AED");
    if (isExpenseAccountPrincipal) {
      if (nameLabel) nameLabel.textContent = "Account name";
      document.getElementById('editAmountLabel').textContent = "Available balance";
      document.getElementById('editDateLabel').textContent = "Account date";
      if (accountTypeGroup) accountTypeGroup.classList.remove("hide");
      if (accountTypeSelect) {
        const currentType = expenseMetaFromNotes(entry.notes).accountType || "Bank Account";
        const known = Array.from(accountTypeSelect.options).some(opt => opt.value === currentType);
        if (!known && currentType) {
          const opt = document.createElement("option");
          opt.value = currentType;
          opt.textContent = currentType;
          accountTypeSelect.appendChild(opt);
        }
        accountTypeSelect.value = currentType;
        accountTypeSelect.required = true;
      }
    } else {
      if (nameLabel) nameLabel.textContent = "Person name";
      document.getElementById('editAmountLabel').textContent = "Principal Amount";
      document.getElementById('editDateLabel').textContent = "Loan Date";
      if (accountTypeGroup) accountTypeGroup.classList.add("hide");
      if (accountTypeSelect) {
        accountTypeSelect.required = false;
        accountTypeSelect.value = "Bank Account";
      }
    }
    document.getElementById('editAmount').value = entry.principal_amount || "";
    document.getElementById('editDate').value = entry.loan_date || "";
  } else {
    document.getElementById('editPersonGroup').classList.add('hide');
    document.getElementById('editCurrencyGroup').classList.add('hide');
    if (accountTypeGroup) accountTypeGroup.classList.add("hide");
    if (accountTypeSelect) accountTypeSelect.required = false;
    if (nameLabel) nameLabel.textContent = "Person name";
    document.getElementById('editName').required = false;
    document.getElementById('editAmountLabel').textContent = expenseEditRowType === "TOPUP" ? "Amount added" : expenseEditRowType === "EXPENSE" ? "Expense amount" : "Payment Amount";
    document.getElementById('editAmount').value = entry.action_amount || "";
    document.getElementById('editDateLabel').textContent = expenseEditRowType === "TOPUP" ? "Transaction date" : expenseEditRowType === "EXPENSE" ? "Expense date" : "Payment Date";
    document.getElementById('editDate').value = entry.action_date || "";
  }
  document.getElementById('editNotes').value = hasExpenseAccountTag(entry.notes)
    ? cleanExpenseNoteForEdit(entry.notes)
    : (isInstallmentPayment ? cleanInstallmentDisplayNote(entry.notes) : (entry.notes || ""));
  syncEditTaxControls(entry);
  if (typeof renderExpenseEditDetails === "function") renderExpenseEditDetails(entry);
  if (typeof renderExpenseAccountEditDetails === "function") renderExpenseAccountEditDetails(entry);
  if (accountTypeSelect && accountTypeSelect.dataset.expenseAccountDetailsBound !== "1") {
    accountTypeSelect.dataset.expenseAccountDetailsBound = "1";
    accountTypeSelect.addEventListener("change", () => {
      const activeEntry = state.entries.find(row => row.id === state.editId);
      if (typeof renderExpenseAccountEditDetails === "function") {
        renderExpenseAccountEditDetails(activeEntry, accountTypeSelect.value, true);
      }
    });
  }

  els.editModal.classList.remove("hide");
  els.editModal.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
}

function getInventoryEditItemGroup(entryId){
  const entry = state.entries.find(e => e.id === entryId);
  if (!entry || !hasGoodsTag(entry.notes)) return null;
  return getGoodsGroups({ applyUiFilters: false }).find(group =>
    group.principal?.id === entryId || group.group_id === entry.group_id
  ) || null;
}

function getInventoryEditTaxBreakdown(){
  const form = els.inventoryEditItemForm;
  if (!form) return calculateTaxBreakdown(0, 0, TAX_MODE_ADD, false);
  const price = Number(form.querySelector('[name="actual_price"]')?.value || 0);
  const category = normalizeInventoryCategory(form.querySelector('[name="item_category"]')?.value);
  const unit = form.querySelector('[name="quantity_unit"]')?.value || inventoryBaseUnitForCategory(category);
  const qty = normalizeInventoryQuantityInput(form.querySelector('[name="bought_qty"]')?.value, category, unit);
  const net = Math.max(price, 0) * Math.max(qty, 0);
  const applied = !!form.querySelector('[name="edit_tax_applied"]')?.checked;
  const rate = normalizeTaxRate(form.querySelector('[name="edit_tax_rate"]')?.value);
  const mode = normalizeTaxMode(form.querySelector('[name="edit_tax_mode"]')?.value);
  return calculateTaxBreakdown(net, rate, mode, applied);
}

function updateInventoryEditItemTotals(){
  const form = els.inventoryEditItemForm;
  if (!form) return;
  const breakdown = getInventoryEditTaxBreakdown();
  const totalInput = form.querySelector('[name="total_amount"]');
  const preview = document.getElementById("inventoryEditTaxPreview");
  const currency = String(form.querySelector('[name="currency"]')?.value || "AED");
  if (totalInput) totalInput.value = breakdown.total ? trimInventoryNumber(breakdown.total) : "";
  if (preview) {
    preview.textContent = formatTaxSummary(breakdown, currency);
    applyCurrencyFontClass(preview, currency);
  }
}

function syncInventoryEditItemCategoryFields(){
  const form = els.inventoryEditItemForm;
  if (!form) return;
  const categorySelect = form.querySelector('[name="item_category"]');
  const unitSelect = form.querySelector('[name="quantity_unit"]');
  const unitWrap = form.querySelector("[data-inventory-unit-wrap]");
  const qtyInput = form.querySelector('[name="bought_qty"]');
  const priceLabel = form.querySelector("[data-inventory-price-label]");
  const sellingLabel = form.querySelector("[data-inventory-selling-label]");
  const qtyLabel = form.querySelector("[data-inventory-qty-label]");
  const sellByWrap = form.querySelector("[data-inventory-sellby-wrap]");
  const bottleSizeWrap = form.querySelector("[data-inventory-bottle-size-wrap]");
  const bottleUnitWrap = form.querySelector("[data-inventory-bottle-unit-wrap]");
  const sellByInput = form.querySelector('[name="sell_by"]');
  const category = normalizeInventoryCategory(categorySelect?.value);
  const isMeasured = inventoryIsDecimalCategory(category);
  const selectedUnit = unitSelect ? normalizeInventoryUnit(unitSelect.value, category) : inventoryBaseUnitForCategory(category);
  const sellBy = category === "volume"
    ? (typeof normalizeInventorySellBy === "function"
      ? normalizeInventorySellBy(sellByInput?.value || "", "volume")
      : (sellByInput?.value === "bottle" ? "bottle" : "volume"))
    : "";
  const useBottle = category === "volume" && sellBy === "bottle";

  if (unitWrap) unitWrap.classList.toggle("hide", !isMeasured || useBottle);
  if (unitSelect){
    unitSelect.disabled = !isMeasured || !!categorySelect?.disabled || useBottle;
    unitSelect.innerHTML = inventoryUnitSelectOptionsHtml(category, selectedUnit);
    unitSelect.value = normalizeInventoryUnit(selectedUnit, category);
  }
  if (sellByWrap) sellByWrap.classList.toggle("hide", category !== "volume");
  if (bottleSizeWrap) bottleSizeWrap.classList.toggle("hide", !useBottle);
  if (bottleUnitWrap) bottleUnitWrap.classList.toggle("hide", !useBottle);
  form.querySelectorAll("[data-edit-sell-by]").forEach(btn => {
    btn.classList.toggle("is-selected", btn.dataset.editSellBy === sellBy);
  });
  if (qtyInput){
    qtyInput.min = isMeasured ? "0.001" : "1";
    qtyInput.step = isMeasured ? "0.001" : "1";
    qtyInput.placeholder = useBottle ? "Total volume in base unit (from bottle size × count stored)" : inventoryQtyFieldLabel(category);
  }
  if (priceLabel) {
    priceLabel.textContent = useBottle
      ? "Purchase price / liter (stored)"
      : inventoryPurchasePriceLabel(category);
  }
  if (sellingLabel) {
    sellingLabel.textContent = useBottle
      ? "Selling price / liter (stored)"
      : inventorySellingPriceLabel(category);
  }
  if (qtyLabel) qtyLabel.textContent = inventoryQtyFieldLabel(category);
  updateInventoryEditItemTotals();
}

function renderInventoryEditItemSummary(group, principalMeta){
  if (!els.inventoryEditItemSummary) return;
  const category = normalizeInventoryCategory(group?.itemCategory || principalMeta?.itemCategory);
  const soldQty = Number(group?.soldQty || 0);
  const remainingQty = Number(group?.remainingQty || 0);
  const restockQty = Math.max(Number(group?.boughtQty || 0) - normalizeStoredInventoryQty(principalMeta?.boughtQty, category, 0), 0);
  els.inventoryEditItemSummary.innerHTML = `
    <div><small>Type</small><strong>${escapeHtml(normalizeInventoryItemType(group?.itemType || principalMeta?.itemType))}</strong></div>
    <div><small>In stock</small><strong>${escapeHtml(inventoryQtyLabel(remainingQty, category, group))}</strong></div>
    <div><small>Sold</small><strong>${escapeHtml(inventoryQtyLabel(soldQty, category, group))}</strong></div>
    <div><small>Extra stock</small><strong>${escapeHtml(inventoryQtyLabel(restockQty, category, group))}</strong></div>
  `;
}

function openInventoryEditItemModal(id){
  const entry = state.entries.find(e => e.id === id);
  if (!entry || entry.entry_kind !== "principal" || !hasGoodsTag(entry.notes)) return;
  if (!teamCapability("can_edit_invoices")) {
    alert("You do not have permission to edit invoices.");
    return;
  }
  const form = els.inventoryEditItemForm;
  if (!form || !els.inventoryEditItemModal) return;

  const group = getInventoryEditItemGroup(id);
  const meta = goodsMetaFromNotes(entry.notes);
  const itemCategory = normalizeInventoryCategory(meta.itemCategory || group?.itemCategory);
  const quantityUnit = normalizeInventoryUnit(meta.quantityUnit || group?.quantityUnit, itemCategory);
  const boughtQty = normalizeStoredInventoryQty(meta.boughtQty, itemCategory, 0);
  const unitActualPrice = Number(meta.unitActualPrice || 0) > 0
    ? Number(meta.unitActualPrice)
    : (boughtQty > 0 ? Number(entry.principal_amount || 0) / boughtQty : 0);
  const sellingPrice = Number(meta.unitSoldPrice || group?.defaultUnitSoldPrice || 0);
  const hasSales = Number(group?.soldQty || 0) > 0;
  const taxDefaults = getTaxSettingForCurrency(entry.currency || "AED");
  const taxApplied = isTaxAppliedFromMeta({
    taxApplied: meta.taxApplied,
    taxRate: meta.taxRate != null ? meta.taxRate : (meta.taxApplied == null ? taxDefaults.rate : 0),
    taxAmount: meta.taxAmount
  });
  const taxRate = meta.taxRate != null ? normalizeTaxRate(meta.taxRate) : taxDefaults.rate;
  const taxMode = meta.taxMode ? normalizeTaxMode(meta.taxMode) : taxDefaults.mode;

  state.editId = id;
  state.editKind = "principal";
  form.reset();
  form.dataset.hasSales = hasSales ? "1" : "0";
  form.dataset.minPrincipalQty = String(Math.max(
    Number(group?.soldQty || 0) - Math.max(Number(group?.boughtQty || 0) - boughtQty, 0),
    0
  ));

  const cleanedNote = cleanGoodsDisplayNote(entry.notes) || "";
  const itemDescription = meta.itemDescription || cleanedNote;
  const notesOnly = meta.itemDescription ? cleanedNote : "";

  form.querySelector('[name="item_code"]').value = meta.itemCode || group?.itemCode || "";
  form.querySelector('[name="item_name"]').value = entry.person_name || "";
  form.querySelector('[name="item_description"]').value = itemDescription;
  const brandInput = form.querySelector('[name="brand"]');
  const variantInput = form.querySelector('[name="variant_label"]');
  if (brandInput) brandInput.value = meta.brand || group?.brand || "";
  if (variantInput) variantInput.value = meta.variantLabel || group?.variantLabel || "";
  form.querySelector('[name="item_category"]').value = itemCategory;
  form.querySelector('[name="item_category"]').disabled = hasSales;
  form.querySelector('[name="quantity_unit"]').value = quantityUnit;
  const sellBy = itemCategory === "volume"
    ? (typeof normalizeInventorySellBy === "function"
      ? normalizeInventorySellBy(meta.sellBy || group?.sellBy || "", typeof defaultInventorySellBy === "function"
        ? defaultInventorySellBy({ categoryName: meta.itemType || group?.itemType, qtyPattern: itemCategory })
        : "volume")
      : (meta.sellBy === "bottle" ? "bottle" : "volume"))
    : "";
  const sellByInput = form.querySelector('[name="sell_by"]');
  if (sellByInput) sellByInput.value = sellBy || "volume";
  const bottleQtyInput = form.querySelector('[name="bottle_size_qty"]');
  const bottleUnitInput = form.querySelector('[name="bottle_size_unit"]');
  if (bottleQtyInput) {
    bottleQtyInput.value = meta.bottleSizeQty != null && Number(meta.bottleSizeQty) > 0
      ? trimInventoryNumber(meta.bottleSizeQty, 3)
      : (group?.bottleSizeQty != null ? trimInventoryNumber(group.bottleSizeQty, 3) : "");
  }
  if (bottleUnitInput) {
    bottleUnitInput.value = String(meta.bottleSizeUnit || group?.bottleSizeUnit || "ml").toLowerCase() === "l" ? "l" : "ml";
  }
  form.querySelector('[name="actual_price"]').value = unitActualPrice ? trimInventoryNumber(unitActualPrice) : "";
  form.querySelector('[name="selling_price"]').value = sellingPrice > 0 ? trimInventoryNumber(sellingPrice) : "";
  form.querySelector('[name="bought_qty"]').value = boughtQty > 0 ? trimInventoryNumber(boughtQty) : "";
  form.querySelector('[name="bought_date"]').value = entry.loan_date || "";
  form.querySelector('[name="notes"]').value = notesOnly;
  form.querySelector('[name="edit_tax_applied"]').checked = !!taxApplied;
  form.querySelector('[name="edit_tax_rate"]').value = taxRate ? trimInventoryNumber(taxRate, 2) : "";
  form.querySelector('[name="edit_tax_mode"]').value = taxMode;
  setCurrencyChoice(form, entry.currency || "AED");
  form.querySelectorAll(".currency-chip").forEach(chip => {
    chip.disabled = hasSales;
    chip.classList.toggle("is-locked", hasSales);
  });
  syncInventoryItemTypeFields(form, meta.itemType || group?.itemType || "General");
  syncInventoryEditItemCategoryFields();
  renderInventoryEditItemSummary(group, meta);

  // Sell-by card clicks (re-bind each open)
  form.querySelectorAll("[data-edit-sell-by]").forEach(btn => {
    btn.onclick = (e) => {
      e.preventDefault();
      if (hasSales) return;
      const next = btn.dataset.editSellBy || "volume";
      if (sellByInput) sellByInput.value = next;
      syncInventoryEditItemCategoryFields();
    };
  });
  const catSel = form.querySelector('[name="item_category"]');
  if (catSel) catSel.onchange = () => syncInventoryEditItemCategoryFields();

  els.inventoryEditItemModal.classList.remove("hide");
  els.inventoryEditItemModal.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
  form.querySelector('[name="item_name"]')?.focus();
}

async function submitInventoryEditItem(){
  assertTeamCapability("can_edit_invoices", "You do not have permission to edit invoices.");
  const id = state.editId;
  if (!id) return;
  const form = els.inventoryEditItemForm;
  const currentEntry = state.entries.find(e => e.id === id);
  if (!form || !currentEntry || !hasGoodsTag(currentEntry.notes)) return;

  const fd = new FormData(form);
  const group = getInventoryEditItemGroup(id);
  const currentMeta = goodsMetaFromNotes(currentEntry.notes);
  const hasSales = form.dataset.hasSales === "1";
  const itemName = String(fd.get("item_name") || "").trim();
  const itemCode = String(fd.get("item_code") || "").trim();
  const itemDescription = String(fd.get("item_description") || "").trim();
  const itemType = readGoodsBoughtItemType(form);
  const itemCategory = hasSales
    ? normalizeInventoryCategory(currentMeta.itemCategory || group?.itemCategory)
    : normalizeInventoryCategory(fd.get("item_category"));
  const quantityUnit = hasSales
    ? normalizeInventoryUnit(currentMeta.quantityUnit || group?.quantityUnit, itemCategory)
    : normalizeInventoryUnit(fd.get("quantity_unit"), itemCategory);
  const boughtQty = normalizeInventoryQuantityInput(fd.get("bought_qty"), itemCategory, quantityUnit);
  const unitActualPrice = Number(fd.get("actual_price") || 0);
  const sellingPrice = Number(fd.get("selling_price") || 0);
  const currency = hasSales
    ? String(currentEntry.currency || "AED").trim()
    : String(fd.get("currency") || currentEntry.currency || "AED").trim();
  const boughtDate = String(fd.get("bought_date") || "");
  const displayNote = String(fd.get("notes") || "").trim();
  const minPrincipalQty = Number(form.dataset.minPrincipalQty || 0);
  const taxBreakdown = getInventoryEditTaxBreakdown();

  if (!itemName || !currency || !boughtDate) throw new Error("Complete all required fields.");
  if (!itemType) throw new Error("Select or enter an item type.");
  if (!(unitActualPrice > 0)) throw new Error("Enter a valid purchase price.");
  if (!(boughtQty > 0)) throw new Error(`Enter a valid ${inventoryQtyFieldLabel(itemCategory).toLowerCase()}.`);
  if (boughtQty + 0.00000001 < minPrincipalQty) {
    throw new Error(`Opening quantity cannot be below ${inventoryQtyLabel(minPrincipalQty, itemCategory)} because of existing sales.`);
  }
  if (!hasSales) validateCurrencyForForm(fd);

  const brand = String(fd.get("brand") || "").trim();
  const variantLabel = String(fd.get("variant_label") || "").trim();
  const sellBy = itemCategory === "volume"
    ? (typeof normalizeInventorySellBy === "function"
      ? normalizeInventorySellBy(fd.get("sell_by") || currentMeta.sellBy || "", "volume")
      : (String(fd.get("sell_by") || "") === "bottle" ? "bottle" : "volume"))
    : "";
  const bottleSizeQty = itemCategory === "volume" ? Number(fd.get("bottle_size_qty") || currentMeta.bottleSizeQty || 0) : 0;
  const bottleSizeUnit = itemCategory === "volume"
    ? (String(fd.get("bottle_size_unit") || currentMeta.bottleSizeUnit || "ml").toLowerCase() === "l" ? "l" : "ml")
    : "";
  if (itemCategory === "volume" && sellBy === "bottle" && !(bottleSizeQty > 0)) {
    throw new Error("Enter bottle size (e.g. 100 ml) when selling by bottle.");
  }
  const sharedMeta = {
    itemCode,
    itemDescription,
    itemType,
    itemCategory,
    quantityUnit: inventoryBaseUnitForCategory(itemCategory),
    brand,
    variantLabel,
    brandId: currentMeta.brandId || "",
    variantId: currentMeta.variantId || "",
    unitSoldPrice: sellingPrice > 0 ? sellingPrice : null,
    sellBy: sellBy || "",
    bottleSizeQty: bottleSizeQty > 0 ? bottleSizeQty : null,
    bottleSizeUnit: bottleSizeQty > 0 ? bottleSizeUnit : ""
  };

  const updatedNotes = upsertGoodsMetaInNote(normalizeGoodsNote(displayNote || null, true), {
    ...currentMeta,
    ...sharedMeta,
    boughtQty,
    unitActualPrice,
    transactionType: currentMeta.transactionType || "ITEM",
    ...taxMetaFromBreakdown(taxBreakdown)
  });

  const updatedEntry = {
    ...currentEntry,
    person_name: itemName,
    currency,
    principal_amount: taxBreakdown.total,
    loan_date: boughtDate,
    notes: updatedNotes
  };
  const patchBody = {
    person_name: itemName,
    currency,
    principal_amount: taxBreakdown.total,
    loan_date: boughtDate,
    notes: updatedNotes
  };

  state.entries = state.entries.map(entry => entry.id === id ? updatedEntry : entry);
  if (!isBackupMode()) queueDatabasePatch(id, patchBody, "Inventory item", updatedEntry);

  // Keep restock purchase rows aligned on shared item identity fields.
  const purchaseRows = (group?.purchaseActions || []).filter(row => row?.id);
  for (const row of purchaseRows){
    const rowMeta = goodsMetaFromNotes(row.notes);
    const nextNotes = upsertGoodsMetaInNote(row.notes, {
      ...rowMeta,
      itemCode: sharedMeta.itemCode || rowMeta.itemCode,
      itemDescription: sharedMeta.itemDescription || rowMeta.itemDescription,
      itemType: sharedMeta.itemType,
      itemCategory: sharedMeta.itemCategory,
      quantityUnit: sharedMeta.quantityUnit,
      unitSoldPrice: sharedMeta.unitSoldPrice,
      sellBy: sharedMeta.sellBy || rowMeta.sellBy || "",
      bottleSizeQty: sharedMeta.bottleSizeQty != null ? sharedMeta.bottleSizeQty : rowMeta.bottleSizeQty,
      bottleSizeUnit: sharedMeta.bottleSizeUnit || rowMeta.bottleSizeUnit || ""
    });
    const nextRow = { ...row, person_name: itemName, currency, notes: nextNotes };
    state.entries = state.entries.map(entry => entry.id === row.id ? nextRow : entry);
    if (!isBackupMode()) queueDatabasePatch(row.id, { person_name: itemName, currency, notes: nextNotes }, "Inventory stock", nextRow, { silent: true });
  }

  // Keep sale rows' item name in sync (customer stays in notes meta).
  const saleRows = (group?.actions || []).filter(row => row?.id);
  for (const row of saleRows){
    if (row.person_name === itemName) continue;
    const nextRow = { ...row, person_name: itemName };
    state.entries = state.entries.map(entry => entry.id === row.id ? nextRow : entry);
    if (!isBackupMode()) queueDatabasePatch(row.id, { person_name: itemName }, "Inventory sale", nextRow, { silent: true });
  }

  closeModal("inventoryEditItemModal");
  if (isBackupMode()) refreshBackupView();
  else renderAll();
}

function syncEditTaxControls(entry) {
  const group = document.getElementById("editTaxGroup");
  if (!group) return;
  const amount = Number(entry.entry_kind === "principal" ? entry.principal_amount : entry.action_amount || 0);
  const isExpense = hasExpenseAccountTag(entry.notes) && expenseMetaFromNotes(entry.notes).rowType === "EXPENSE";
  const isGoods = hasGoodsTag(entry.notes);
  const show = isGoods || isExpense;
  group.classList.toggle("hide", !show);
  if (!show) return;
  const meta = isGoods ? goodsMetaFromNotes(entry.notes) : expenseMetaFromNotes(entry.notes);
  const defaults = getTaxSettingForCurrency(entry.currency || "AED");
  const rate = meta.taxRate != null ? normalizeTaxRate(meta.taxRate) : defaults.rate;
  const mode = meta.taxMode ? normalizeTaxMode(meta.taxMode) : defaults.mode;
  const applied = isTaxAppliedFromMeta({
    taxApplied: meta.taxApplied,
    taxRate: meta.taxRate != null ? meta.taxRate : (meta.taxApplied == null ? defaults.rate : 0),
    taxAmount: meta.taxAmount
  });
  document.getElementById("editTaxApplied").checked = applied;
  document.getElementById("editTaxRate").value = rate ? trimInventoryNumber(rate, 2) : "";
  document.getElementById("editTaxMode").value = mode;
  updateEditTaxPreview(amount, entry.currency || "AED");
}

function updateEditTaxPreview(amountValue = null, currencyValue = null) {
  const preview = document.getElementById("editTaxPreview");
  if (!preview || document.getElementById("editTaxGroup")?.classList.contains("hide")) return;
  const entry = state.entries.find(e => e.id === state.editId);
  const amount = amountValue != null ? Number(amountValue || 0) : Number(document.getElementById("editAmount")?.value || 0);
  const currency = currencyValue || entry?.currency || "AED";
  const applied = !!document.getElementById("editTaxApplied")?.checked;
  const rate = normalizeTaxRate(document.getElementById("editTaxRate")?.value);
  const mode = normalizeTaxMode(document.getElementById("editTaxMode")?.value);
  preview.textContent = formatTaxSummary(calculateTaxBreakdownFromGross(amount, rate, mode, applied), currency);
  applyCurrencyFontClass(preview, currency);
}

function getEditTaxMeta(entry, amount) {
  const group = document.getElementById("editTaxGroup");
  if (!group || group.classList.contains("hide")) return {};
  const applied = !!document.getElementById("editTaxApplied")?.checked;
  const rate = normalizeTaxRate(document.getElementById("editTaxRate")?.value);
  const mode = normalizeTaxMode(document.getElementById("editTaxMode")?.value);
  return taxMetaFromBreakdown(calculateTaxBreakdownFromGross(amount, rate, mode, applied));
}

const sectionDetailsChartInstances = [];
let inventoryDetailsSelectedCurrency = "";
let inventoryDetailsItemTypeFilter = "";
let expenseDetailsSelectedCurrency = "";

function sectionDetailsEnsureChartLib(){
  return !!(window.Chart);
}

let chartLibLoadPromise = null;
function ensureChartLibLoaded(){
  if (window.Chart) return Promise.resolve(true);
  if (chartLibLoadPromise) return chartLibLoadPromise;
  chartLibLoadPromise = new Promise(resolve => {
    const existing = document.querySelector('script[data-chartjs-loader="1"]');
    if (existing) {
      existing.addEventListener("load", () => resolve(!!window.Chart), { once: true });
      existing.addEventListener("error", () => resolve(false), { once: true });
      // Already present (defer) — poll briefly
      let tries = 0;
      const tick = () => {
        if (window.Chart) return resolve(true);
        if (++tries > 40) return resolve(false);
        setTimeout(tick, 50);
      };
      tick();
      return;
    }
    const s = document.createElement("script");
    s.src = "Assets/app/lib/chartjs-4.4.7/chart.umd.min.js"; // bundled (2026-11-12), no CDN wait
    s.async = true;
    s.dataset.chartjsLoader = "1";
    s.onload = () => resolve(!!window.Chart);
    s.onerror = () => resolve(false);
    document.head.appendChild(s);
  });
  return chartLibLoadPromise;
}

function destroySectionDetailsCharts(){
  while (sectionDetailsChartInstances.length) {
    const chart = sectionDetailsChartInstances.pop();
    try { chart?.destroy?.(); } catch (_) {}
  }
}

function clearSectionDetailsActions(){
  const host = els.sectionDetailsActions;
  if (!host) return;
  try { host._assetsPdfMenuCleanup?.(); } catch (_) {}
  host._assetsPdfMenuCleanup = null;
  host.innerHTML = "";
  host.classList.add("hide");
  delete host.dataset.groupId;
}

function sectionDetailsThemeColors(){
  const styles = getComputedStyle(document.documentElement);
  const read = (name, fallback) => String(styles.getPropertyValue(name) || "").trim() || fallback;
  const isDark = String(document.documentElement.dataset.triplemThemeMode || "light") === "dark";
  const series = Array.from({ length: 8 }, (_, index) => read(`--chart-series-${index + 1}`, read("--primary", "")));
  return {
    primary: series[0],
    sky: series[1],
    pink: series[2],
    red: read("--danger", series[5]),
    black: read("--text-strong", read("--text", "")),
    primarySoft: read("--primary-soft", ""),
    success: read("--success", series[1]),
    warning: read("--warning", series[2]),
    danger: read("--danger", series[5]),
    muted: read("--chart-axis", read("--muted", "")),
    text: read("--text", ""),
    line: read("--line", ""),
    grid: read("--chart-grid", read("--line", "")),
    bg: read("--bg", ""),
    panel: read("--surface", ""),
    tooltipBg: read("--chart-tooltip-bg", read("--surface-elevated", "")),
    tooltipText: read("--chart-tooltip-text", read("--text", "")),
    tooltipBorder: read("--chart-tooltip-border", read("--line-strong", "")),
    crosshair: read("--chart-crosshair", read("--line-strong", "")),
    doughnutBorder: read("--chart-border", read("--surface", "")),
    isDark,
    palette: series
  };
}

function sectionDetailsAccentPalette(count = 8){
  const colors = sectionDetailsThemeColors();
  const base = Array.isArray(colors.palette) && colors.palette.length
    ? colors.palette
    : [colors.primary, colors.pink, colors.sky, colors.danger, colors.black];
  const out = [];
  for (let i = 0; i < Math.max(1, Number(count) || 1); i += 1) out.push(base[i % base.length]);
  return out;
}

function sectionDetailsColorAlpha(color, alpha){
  const c = String(color || "").trim();
  const a = Math.max(0, Math.min(1, Number(alpha)));
  if (!c) return "transparent";
  const rgbaMatch = c.match(/^rgba?\(\s*([0-9.]+)\s*,\s*([0-9.]+)\s*,\s*([0-9.]+)(?:\s*,\s*([0-9.]+))?\s*\)$/i);
  if (rgbaMatch) return `rgba(${rgbaMatch[1]}, ${rgbaMatch[2]}, ${rgbaMatch[3]}, ${a})`;
  const hex = c.match(/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
  if (hex) {
    let h = hex[1];
    if (h.length === 3) h = h.split("").map(ch => ch + ch).join("");
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }
  return c;
}

function sectionDetailsAreaFill(ctx, color, alphaTop = 0.2, alphaBottom = 0.02){
  try {
    const area = ctx?.chart?.chartArea;
    const canvasCtx = ctx?.chart?.ctx;
    if (!area || !canvasCtx || area.top == null || area.bottom == null) {
      return sectionDetailsColorAlpha(color, alphaTop * 0.45);
    }
    const gradient = canvasCtx.createLinearGradient(0, area.top, 0, area.bottom);
    gradient.addColorStop(0, sectionDetailsColorAlpha(color, alphaTop));
    gradient.addColorStop(1, sectionDetailsColorAlpha(color, alphaBottom));
    return gradient;
  } catch (_) {
    return sectionDetailsColorAlpha(color, alphaTop * 0.45);
  }
}

/** Shared “pro chart” defaults — TradingView-like thin lines, subtle grid, index tooltips. */
function sectionDetailsProChartDefaults(){
  const colors = sectionDetailsThemeColors();
  const gridColor = colors.grid;
  return {
    colors,
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 360, easing: "easeOutQuart" },
      interaction: { mode: "index", intersect: false },
      hover: { mode: "index", intersect: false },
      plugins: {
        legend: {
          labels: {
            color: colors.text,
            boxWidth: 8,
            boxHeight: 8,
            usePointStyle: true,
            pointStyle: "circle",
            font: { size: 11, weight: "600" },
            padding: 12
          }
        },
        tooltip: {
          enabled: true,
          backgroundColor: colors.tooltipBg,
          titleColor: colors.tooltipText,
          bodyColor: colors.tooltipText,
          borderColor: colors.tooltipBorder,
          borderWidth: 1,
          cornerRadius: 6,
          padding: 10,
          displayColors: true,
          boxPadding: 4,
          titleFont: { size: 11, weight: "700" },
          bodyFont: { size: 11 },
          caretSize: 5,
          mode: "index",
          intersect: false
        }
      },
      scales: {
        x: {
          grid: {
            color: gridColor,
            drawBorder: false,
            tickLength: 0,
            borderDash: [3, 3]
          },
          border: { display: false },
          ticks: {
            color: colors.muted,
            font: { size: 10, weight: "600" },
            maxRotation: 0,
            autoSkipPadding: 10
          }
        },
        y: {
          beginAtZero: true,
          grid: {
            color: gridColor,
            drawBorder: false,
            tickLength: 0,
            borderDash: [3, 3]
          },
          border: { display: false },
          ticks: {
            color: colors.muted,
            font: { size: 10, weight: "600" },
            padding: 6
          }
        }
      }
    }
  };
}

function sectionDetailsChartDefaults(){
  return sectionDetailsProChartDefaults();
}

function sectionDetailsLineDataset(label, data, color, opts = {}){
  const fill = opts.fill !== false;
  const tension = opts.tension ?? 0.38;
  return {
    label,
    data,
    borderColor: color,
    backgroundColor: fill
      ? (ctx) => sectionDetailsAreaFill(ctx, color, opts.alphaTop ?? 0.2, opts.alphaBottom ?? 0.015)
      : "transparent",
    fill,
    tension,
    pointRadius: opts.pointRadius ?? 0,
    pointHoverRadius: opts.pointHoverRadius ?? 4,
    pointHitRadius: 10,
    pointBackgroundColor: color,
    pointBorderColor: opts.pointBorderColor ?? sectionDetailsThemeColors().doughnutBorder,
    pointBorderWidth: 1.5,
    borderWidth: opts.borderWidth ?? 1.75,
    borderDash: opts.borderDash || [],
    cubicInterpolationMode: "monotone"
  };
}

function sectionDetailsCandleBarDataset(label, data, color, opts = {}){
  return {
    label,
    data,
    backgroundColor: sectionDetailsColorAlpha(color, opts.alpha ?? 0.78),
    hoverBackgroundColor: color,
    borderColor: color,
    borderWidth: 0,
    borderRadius: opts.borderRadius ?? 2,
    maxBarThickness: opts.maxBarThickness ?? 11,
    categoryPercentage: opts.categoryPercentage ?? 0.55,
    barPercentage: opts.barPercentage ?? 0.72
  };
}

function sectionDetailsDoughnutDataset(values, palette, opts = {}){
  const colors = sectionDetailsThemeColors();
  return {
    data: values,
    backgroundColor: palette,
    borderWidth: opts.borderWidth ?? 2,
    borderColor: opts.borderColor ?? colors.doughnutBorder,
    hoverOffset: opts.hoverOffset ?? 5,
    spacing: opts.spacing ?? 1
  };
}

function sectionDetailsDoughnutOptions(baseOptions, cutout = "62%"){
  return {
    ...baseOptions,
    cutout,
    plugins: {
      ...baseOptions.plugins,
      legend: { ...baseOptions.plugins.legend, position: "bottom" }
    },
    scales: undefined
  };
}

function sectionDetailsMetricHtml(label, value, tone = ""){
  const toneClass = tone ? ` is-${tone}` : "";
  return `<div class="section-details-metric${toneClass}"><small>${escapeHtml(label)}</small><strong>${value}</strong></div>`;
}

function sectionDetailsMonthKey(dateStr){
  const raw = String(dateStr || "").trim();
  const match = raw.match(/^(\d{4})-(\d{2})/);
  return match ? `${match[1]}-${match[2]}` : null;
}

function sectionDetailsMonthLabel(monthKey){
  const match = String(monthKey || "").match(/^(\d{4})-(\d{2})$/);
  if (!match) return String(monthKey || "");
  const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  return `${months[Number(match[2]) - 1] || match[2]} ${match[1].slice(2)}`;
}

function sectionDetailsSortedMonthKeys(mapOrSet){
  return [...mapOrSet].filter(Boolean).sort();
}

function createSectionDetailsChart(canvas, config){
  if (!canvas || !sectionDetailsEnsureChartLib()) return null;
  try {
    const existing = window.Chart.getChart?.(canvas);
    if (existing) existing.destroy();
  } catch (_) {}
  const chart = new window.Chart(canvas.getContext("2d"), config);
  sectionDetailsChartInstances.push(chart);
  return chart;
}

function resolveInventoryDetailsCurrency(currencies, preferred){
  const list = Array.isArray(currencies) ? currencies.filter(Boolean) : [];
  if (!list.length) return "";
  if (preferred && list.includes(preferred)) return preferred;
  if (!isPageCurrencyAll()) {
    const selected = getSelectedPageCurrencies();
    if (selected.length === 1 && list.includes(selected[0])) return selected[0];
    const pageHit = selected.find(c => list.includes(c));
    if (pageHit) return pageHit;
  }
  const goodsFilter = String(state.currencyFilter?.goods || "All");
  if (goodsFilter !== "All" && list.includes(goodsFilter)) return goodsFilter;
  return list[0];
}

function resolveExpenseDetailsCurrency(currencies, preferred){
  const list = Array.isArray(currencies) ? currencies.filter(Boolean) : [];
  if (!list.length) return "";
  if (preferred && list.includes(preferred)) return preferred;
  if (expenseDetailsSelectedCurrency && list.includes(expenseDetailsSelectedCurrency)) {
    return expenseDetailsSelectedCurrency;
  }
  if (!isPageCurrencyAll()) {
    const selected = getSelectedPageCurrencies();
    if (selected.length === 1 && list.includes(selected[0])) return selected[0];
    const pageHit = selected.find(c => list.includes(c));
    if (pageHit) return pageHit;
  }
  const expenseFilter = String(state.currencyFilter?.expenses || state.currencyFilter?.expense || "All");
  if (expenseFilter !== "All" && list.includes(expenseFilter)) return expenseFilter;
  return list[0];
}

function inventoryDetailsCurrencyChipsHtml(currencies, selected){
  return sectionDetailsCurrencyChipsHtml(currencies, selected, {
    ariaLabel: "Inventory currency",
    dataAttr: "inventory-details-currency"
  });
}

function expenseDetailsCurrencyChipsHtml(currencies, selected){
  return sectionDetailsCurrencyChipsHtml(currencies, selected, {
    ariaLabel: "Expense currency",
    dataAttr: "expense-details-currency"
  });
}

function sectionDetailsCurrencyChipsHtml(currencies, selected, options = {}){
  if (!currencies.length) return "";
  const ariaLabel = options.ariaLabel || "Currency";
  const dataAttr = options.dataAttr || "section-details-currency";
  const sectionKey = String(options.sectionKey || "").trim();
  const sectionAttr = sectionKey ? ` data-dashboard-section="${escapeHtml(sectionKey)}"` : "";
  return `
    <div class="section-details-currency-bar" role="tablist" aria-label="${escapeHtml(ariaLabel)}">
      ${currencies.map(currency => `
        <button
          type="button"
          class="section-details-currency-chip${currency === selected ? " active" : ""}"
          data-${dataAttr}="${escapeHtml(currency)}"${sectionAttr}
          role="tab"
          aria-selected="${currency === selected ? "true" : "false"}"
          title="${escapeHtml(currency)}"
        >${currencySymbolHtml(currency)}<span>${escapeHtml(currency)}</span></button>
      `).join("")}
    </div>
  `;
}

function isInventoryLowStockGroup(group){
  return Number(group.remainingQty || 0) > 0.00000001
    && Number(group.boughtQty || 0) > 0
    && (Number(group.remainingQty || 0) / Number(group.boughtQty || 0)) <= 0.15;
}

function buildInventoryDetailsPayload(currencyFilter = "", itemTypeFilter = ""){
  let goodsUniverse = getGoodsGroups({ applyUiFilters: false });
  const typeFilter = String(itemTypeFilter || inventoryDetailsItemTypeFilter || "").trim();
  if (typeFilter) {
    const typeKey = normalizeInventoryItemType(typeFilter).toLowerCase();
    goodsUniverse = goodsUniverse.filter(g => normalizeInventoryItemType(g.itemType).toLowerCase() === typeKey);
  }
  const currencies = sortCurrenciesList([
    ...new Set(goodsUniverse.map(g => String(g.currency || "").trim()).filter(Boolean))
  ]);
  const selectedCurrency = resolveInventoryDetailsCurrency(currencies, currencyFilter);
  const goodsAll = selectedCurrency
    ? goodsUniverse.filter(g => String(g.currency || "").trim() === selectedCurrency)
    : goodsUniverse;

  const inStock = goodsAll.filter(g => Number(g.remainingQty || 0) > 0.00000001 && !isInventoryLowStockGroup(g));
  const lowStock = goodsAll.filter(isInventoryLowStockGroup);
  const soldOut = goodsAll.filter(g => Number(g.remainingQty || 0) <= 0.00000001);
  const profitGroups = goodsAll.filter(g => Number(g.profitLoss || 0) > 0);
  const lossGroups = goodsAll.filter(g => Number(g.profitLoss || 0) < 0);
  const stockValueTotals = inventoryOverviewTotals(goodsAll, g => Number(g.unitActualPrice || 0) * Number(g.remainingQty || 0));
  const purchaseTotals = inventoryOverviewTotals(goodsAll, g => g.bought);
  const salesTotals = inventoryOverviewTotals(goodsAll, g => g.soldTotal);
  const paidTotals = inventoryOverviewTotals(goodsAll, g => g.paidTotal);
  const profitTotals = inventoryOverviewTotals(profitGroups, g => Math.max(Number(g.profitLoss || 0), 0));
  const lossTotals = inventoryOverviewTotals(lossGroups, g => Math.abs(Number(g.profitLoss || 0)));

  const outstandingInvoicesAll = collectOutstandingInventoryInvoices();
  const outstandingInvoices = selectedCurrency
    ? outstandingInvoicesAll.filter(invoice => Number(invoice.balanceByCurrency?.get?.(selectedCurrency) || 0) > 0.00000001)
    : outstandingInvoicesAll;
  const outstandingBalance = new Map();
  outstandingInvoices.forEach(invoice => {
    if (selectedCurrency) {
      addCurrencyTotal(outstandingBalance, selectedCurrency, Number(invoice.balanceByCurrency?.get?.(selectedCurrency) || 0));
      return;
    }
    invoice.balanceByCurrency.forEach((amount, currency) => addCurrencyTotal(outstandingBalance, currency, amount));
  });

  const amountText = (totals) => {
    if (selectedCurrency) {
      return formatReportAmount(Number(totals?.[selectedCurrency] || 0), selectedCurrency);
    }
    return inventoryOverviewAmountText(totals);
  };

  const typeCounts = new Map();
  const brandCounts = new Map();
  goodsAll.forEach(g => {
    const type = normalizeInventoryItemType(g.itemType);
    typeCounts.set(type, (typeCounts.get(type) || 0) + 1);
    const brand = String(g.brand || g.primaryLabel || "Unbranded").trim() || "Unbranded";
    brandCounts.set(brand, (brandCounts.get(brand) || 0) + 1);
  });

  const monthMap = new Map();
  const bumpMonth = (key, field, amount) => {
    if (!key) return;
    const n = Number(amount) || 0;
    if (!n) return;
    if (field !== "profit" && !(n > 0)) return;
    if (!monthMap.has(key)) monthMap.set(key, { purchase: 0, sales: 0, profit: 0 });
    monthMap.get(key)[field] += n;
  };
  goodsAll.forEach(group => {
    const purchaseDate = group.principal?.loan_date;
    bumpMonth(sectionDetailsMonthKey(purchaseDate), "purchase", Number(group.principal?.principal_amount || 0));
    (group.purchaseActions || []).forEach(row => {
      bumpMonth(sectionDetailsMonthKey(row.action_date), "purchase", row.action_amount);
    });
    (group.actions || []).forEach(row => {
      bumpMonth(sectionDetailsMonthKey(row.action_date), "sales", row.action_amount);
    });
    if (Number(group.profitLoss || 0) && group.latestSoldDate) {
      bumpMonth(sectionDetailsMonthKey(group.latestSoldDate), "profit", Number(group.profitLoss || 0));
    }
  });

  return {
    goodsAll,
    goodsUniverse,
    currencies,
    selectedCurrency,
    itemTypeFilter: typeFilter,
    metrics: {
      items: goodsAll.length,
      stockQty: inventoryQtySummary(goodsAll, "remainingQty"),
      stockValue: amountText(stockValueTotals),
      inStock: inStock.length,
      lowStock: lowStock.length,
      soldOut: soldOut.length,
      purchaseTotal: amountText(purchaseTotals),
      salesTotal: amountText(salesTotals),
      paidTotal: amountText(paidTotals),
      profitTotal: amountText(profitTotals),
      lossTotal: amountText(lossTotals),
      outstanding: selectedCurrency
        ? formatReportAmount(Number(outstandingBalance.get(selectedCurrency) || 0), selectedCurrency)
        : (inventoryCurrencyTotalsText(outstandingBalance) || "0"),
      outstandingCount: outstandingInvoices.length
    },
    statusCounts: {
      inStock: inStock.length,
      lowStock: lowStock.length,
      sold: soldOut.length
    },
    typeCounts,
    brandCounts,
    monthMap
  };
}

function buildExpenseDetailsPayload(currencyFilter = ""){
  const accountsUniverse = getExpenseAccounts({ applyUiFilters: false });
  const currencies = sortCurrenciesList([
    ...new Set(accountsUniverse.map(a => String(a.currency || "").trim()).filter(Boolean))
  ]);
  const selectedCurrency = resolveExpenseDetailsCurrency(currencies, currencyFilter);
  const accounts = selectedCurrency
    ? accountsUniverse.filter(a => String(a.currency || "").trim() === selectedCurrency)
    : accountsUniverse;

  const summary = selectedCurrency
    ? summarizeExpenseByCurrency(selectedCurrency)
    : null;
  const toppedUp = summary
    ? Number(summary.totalAmount || 0)
    : accounts.reduce((sum, a) => sum + Number(a.openingBalance || 0) + Number(a.addedMoney || 0), 0);
  const spent = summary
    ? Number(summary.totalExpenses || 0)
    : accounts.reduce((sum, a) => sum + Number(a.spentMoney || 0), 0);
  const balance = summary
    ? Number(summary.availableBalance || 0)
    : accounts.reduce((sum, a) => sum + Number(a.balance || 0), 0);

  const walletSpend = accounts
    .map(account => ({
      name: account.person_name || "Wallet",
      spent: Number(account.spentMoney || 0),
      topped: Number(account.openingBalance || 0) + Number(account.addedMoney || 0),
      balance: Number(account.balance || 0),
      currency: account.currency
    }))
    .filter(row => row.spent > 0 || row.topped > 0 || row.balance !== 0)
    .sort((a, b) => b.spent - a.spent);

  const monthMap = new Map();
  accounts.forEach(account => {
    (account.topups || []).forEach(row => {
      const key = sectionDetailsMonthKey(row.action_date);
      if (!key) return;
      if (!monthMap.has(key)) monthMap.set(key, { spend: 0, topup: 0 });
      monthMap.get(key).topup += Number(row.action_amount || 0);
    });
    (account.spends || []).forEach(row => {
      const key = sectionDetailsMonthKey(row.action_date);
      if (!key) return;
      if (!monthMap.has(key)) monthMap.set(key, { spend: 0, topup: 0 });
      monthMap.get(key).spend += Number(row.action_amount || 0);
    });
    const openKey = sectionDetailsMonthKey(account.principal?.loan_date);
    if (openKey && Number(account.openingBalance || 0) > 0) {
      if (!monthMap.has(openKey)) monthMap.set(openKey, { spend: 0, topup: 0 });
      monthMap.get(openKey).topup += Number(account.openingBalance || 0);
    }
  });

  return {
    accountsUniverse,
    accounts,
    currencies,
    selectedCurrency,
    metrics: {
      wallets: accounts.length,
      activeWallets: accounts.filter(a => a.status === "Open").length,
      currencies: currencies.length || 0,
      toppedUp: selectedCurrency ? formatReportAmount(toppedUp, selectedCurrency) : formatReportAmount(toppedUp, ""),
      spent: selectedCurrency ? formatReportAmount(spent, selectedCurrency) : formatReportAmount(spent, ""),
      balance: selectedCurrency ? formatReportAmount(balance, selectedCurrency) : formatReportAmount(balance, ""),
      toppedUpValue: toppedUp,
      spentValue: spent,
      balanceValue: balance
    },
    walletSpend,
    monthMap
  };
}

function buildInstallmentDetailsPayload(){
  const plans = getInstallmentPlanGroups();
  const overdue = plans.filter(p =>
    p.status === "Overdue" ||
    (Number(p.schedule?.overdueCount || 0) > 0 && Number(p.remaining || 0) > 0.00000001)
  );
  const completed = plans.filter(p => Number(p.remaining || 0) <= 0.00000001);
  const active = plans.filter(p =>
    Number(p.remaining || 0) > 0.00000001 &&
    !overdue.some(o => o.group_id === p.group_id)
  );
  const principalTotals = inventoryOverviewTotals(plans, p => p.principalTotal);
  const paidTotals = inventoryOverviewTotals(plans, p => p.paidTotal);
  const remainingTotals = inventoryOverviewTotals(plans, p => p.remaining);
  const principalSum = plans.reduce((sum, p) => sum + Number(p.principalTotal || 0), 0);
  const paidSum = plans.reduce((sum, p) => sum + Number(p.paidTotal || 0), 0);
  const progressPct = principalSum > 0 ? Math.min(100, Math.round((paidSum / principalSum) * 100)) : 0;

  const statusCounts = {
    Open: 0,
    Partial: 0,
    Overdue: 0,
    Closed: 0
  };
  plans.forEach(plan => {
    if (Number(plan.remaining || 0) <= 0.00000001) {
      statusCounts.Closed += 1;
      return;
    }
    if (plan.status === "Overdue" || Number(plan.schedule?.overdueCount || 0) > 0) {
      statusCounts.Overdue += 1;
      return;
    }
    if (plan.status === "Partial" || Number(plan.paidTotal || 0) > 0) {
      statusCounts.Partial += 1;
      return;
    }
    statusCounts.Open += 1;
  });

  const monthMap = new Map();
  plans.forEach(plan => {
    (plan.payments || []).forEach(row => {
      const key = sectionDetailsMonthKey(row.action_date);
      if (!key) return;
      if (!monthMap.has(key)) monthMap.set(key, 0);
      monthMap.set(key, monthMap.get(key) + Number(row.action_amount || 0));
    });
  });

  return {
    plans,
    metrics: {
      plans: plans.length,
      active: active.length,
      overdue: overdue.length,
      completed: completed.length,
      principal: inventoryOverviewAmountText(principalTotals),
      paid: inventoryOverviewAmountText(paidTotals),
      remaining: inventoryOverviewAmountText(remainingTotals),
      progressPct
    },
    statusCounts,
    paidSum,
    remainingSum: plans.reduce((sum, p) => sum + Number(p.remaining || 0), 0),
    monthMap
  };
}

function renderInventoryDetailsOverlay(preferredCurrency = ""){
  destroySectionDetailsCharts();
  const data = buildInventoryDetailsPayload(preferredCurrency || inventoryDetailsSelectedCurrency, inventoryDetailsItemTypeFilter);
  inventoryDetailsSelectedCurrency = data.selectedCurrency || "";
  const m = data.metrics;
  const curLabel = data.selectedCurrency ? ` · ${data.selectedCurrency}` : "";
  const typeLabel = data.itemTypeFilter ? ` · ${data.itemTypeFilter}` : "";
  const mixTitle = data.itemTypeFilter ? "Brand / author mix" : "Item type mix";
  const mixEntries = data.itemTypeFilter
    ? [...(data.brandCounts || new Map()).entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)
    : [...data.typeCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const metricsHtml = [
    sectionDetailsMetricHtml("Items", escapeHtml(String(m.items)), "primary"),
    sectionDetailsMetricHtml("In stock qty", escapeHtml(m.stockQty)),
    sectionDetailsMetricHtml("Stock value", escapeHtml(m.stockValue)),
    sectionDetailsMetricHtml("In stock", escapeHtml(String(m.inStock)), "success"),
    sectionDetailsMetricHtml("Low stock", escapeHtml(String(m.lowStock)), "warning"),
    sectionDetailsMetricHtml("Sold / out", escapeHtml(String(m.soldOut))),
    sectionDetailsMetricHtml("Purchase total", escapeHtml(m.purchaseTotal)),
    sectionDetailsMetricHtml("Sales total", escapeHtml(m.salesTotal)),
    sectionDetailsMetricHtml("Profit", escapeHtml(m.profitTotal), "success"),
    sectionDetailsMetricHtml("Loss", escapeHtml(m.lossTotal), "danger"),
    sectionDetailsMetricHtml("Outstanding", escapeHtml(m.outstanding), m.outstandingCount ? "warning" : ""),
    sectionDetailsMetricHtml("Open invoices", escapeHtml(String(m.outstandingCount)))
  ].join("");

  els.sectionDetailsBody.innerHTML = `
    ${inventoryDetailsCurrencyChipsHtml(data.currencies, data.selectedCurrency)}
    <p class="section-details-note">Uses inventory records for the selected currency${escapeHtml(typeLabel)} (not list filters). Totals refresh from live stock, sales, and invoice data${escapeHtml(curLabel)}.</p>
    <div class="section-details-metrics">${metricsHtml}</div>
    <div class="section-details-charts">
      <div class="section-details-chart-card">
        <h4>Stock status</h4>
        <div class="section-details-chart-wrap"><canvas id="sectionDetailsChart1"></canvas></div>
      </div>
      <div class="section-details-chart-card">
        <h4>${escapeHtml(mixTitle)}</h4>
        <div class="section-details-chart-wrap"><canvas id="sectionDetailsChart2"></canvas></div>
      </div>
      <div class="section-details-chart-card is-wide">
        <h4>Purchase, sales &amp; profit over time</h4>
        <div class="section-details-chart-wrap"><canvas id="sectionDetailsChart3"></canvas></div>
      </div>
    </div>
  `;

  els.sectionDetailsBody.querySelectorAll("[data-inventory-details-currency]").forEach(btn => {
    btn.addEventListener("click", e => {
      e.preventDefault();
      e.stopPropagation();
      const next = String(btn.dataset.inventoryDetailsCurrency || "").trim();
      if (!next || next === inventoryDetailsSelectedCurrency) return;
      inventoryDetailsSelectedCurrency = next;
      renderInventoryDetailsOverlay(next);
    });
  });

  if (!data.goodsUniverse.length) {
    els.sectionDetailsBody.insertAdjacentHTML("beforeend", `<div class="section-details-empty">No inventory records${data.itemTypeFilter ? ` in ${escapeHtml(data.itemTypeFilter)}` : ""} yet.</div>`);
  } else if (!data.goodsAll.length) {
    els.sectionDetailsBody.insertAdjacentHTML("beforeend", `<div class="section-details-empty">No inventory records for ${escapeHtml(data.selectedCurrency || "this currency")}.</div>`);
  }

  const { colors, options } = sectionDetailsChartDefaults();
  const statusLabels = ["In stock", "Low stock", "Sold / out"];
  const statusValues = [data.statusCounts.inStock, data.statusCounts.lowStock, data.statusCounts.sold];
  createSectionDetailsChart(document.getElementById("sectionDetailsChart1"), {
    type: "doughnut",
    data: {
      labels: statusLabels,
      datasets: [sectionDetailsDoughnutDataset(statusValues, [colors.success, colors.warning, colors.muted])]
    },
    options: sectionDetailsDoughnutOptions(options, "64%")
  });

  createSectionDetailsChart(document.getElementById("sectionDetailsChart2"), {
    type: "bar",
    data: {
      labels: mixEntries.length ? mixEntries.map(([label]) => label) : ["—"],
      datasets: [
        {
          label: data.itemTypeFilter ? "Items" : "Items",
          data: mixEntries.length ? mixEntries.map(([, n]) => n) : [0],
          backgroundColor: colors.primary,
          borderRadius: 8
        }
      ]
    },
    options: {
      ...options,
      plugins: { ...(options.plugins || {}), legend: { display: false } },
      scales: {
        x: { ticks: { maxRotation: 45, minRotation: 0, autoSkip: true, font: { size: 10 } } },
        y: { beginAtZero: true, ticks: { precision: 0 } }
      }
    }
  });

  const months = sectionDetailsSortedMonthKeys(data.monthMap.keys());
  createSectionDetailsChart(document.getElementById("sectionDetailsChart3"), {
    type: "line",
    data: {
      labels: months.length ? months.map(sectionDetailsMonthLabel) : ["—"],
      datasets: [
        sectionDetailsLineDataset(
          "Purchases",
          months.map(key => Number(data.monthMap.get(key)?.purchase || 0)),
          colors.primary
        ),
        sectionDetailsLineDataset(
          "Sales",
          months.map(key => Number(data.monthMap.get(key)?.sales || 0)),
          colors.success
        ),
        sectionDetailsLineDataset(
          "Profit / loss",
          months.map(key => Number(data.monthMap.get(key)?.profit || 0)),
          colors.warning,
          { fill: false, borderDash: [5, 4], borderWidth: 1.5, alphaTop: 0 }
        )
      ]
    },
    options
  });
}

function renderExpenseDetailsOverlay(preferredCurrency = ""){
  destroySectionDetailsCharts();
  const data = buildExpenseDetailsPayload(preferredCurrency || expenseDetailsSelectedCurrency);
  expenseDetailsSelectedCurrency = data.selectedCurrency || "";
  const m = data.metrics;
  const curLabel = data.selectedCurrency ? ` · ${data.selectedCurrency}` : "";
  const metricMoneyHtml = (value, fallbackText) => data.selectedCurrency
    ? money(value, data.selectedCurrency)
    : escapeHtml(fallbackText);
  const metricsHtml = [
    sectionDetailsMetricHtml("Wallets", escapeHtml(String(m.wallets)), "primary"),
    sectionDetailsMetricHtml("Active wallets", escapeHtml(String(m.activeWallets)), "success"),
    sectionDetailsMetricHtml("Topped up", metricMoneyHtml(m.toppedUpValue, m.toppedUp)),
    sectionDetailsMetricHtml("Spent", metricMoneyHtml(m.spentValue, m.spent), "warning"),
    sectionDetailsMetricHtml("Wallet balances", metricMoneyHtml(m.balanceValue, m.balance), "success")
  ].join("");

  els.sectionDetailsBody.innerHTML = `
    ${expenseDetailsCurrencyChipsHtml(data.currencies, data.selectedCurrency)}
    <p class="section-details-note">Uses expense wallets for the selected currency${escapeHtml(curLabel)} (not list filters or history date range). Totals match wallet overview logic.</p>
    <div class="section-details-metrics">${metricsHtml}</div>
    <div class="section-details-charts">
      <div class="section-details-chart-card">
        <h4>Top-up vs spend${data.selectedCurrency ? ` (${escapeHtml(data.selectedCurrency)})` : ""}</h4>
        <div class="section-details-chart-wrap"><canvas id="sectionDetailsChart1"></canvas></div>
      </div>
      <div class="section-details-chart-card">
        <h4>Spend by wallet</h4>
        <div class="section-details-chart-wrap"><canvas id="sectionDetailsChart2"></canvas></div>
      </div>
      <div class="section-details-chart-card is-wide">
        <h4>Spending &amp; top-ups over time</h4>
        <div class="section-details-chart-wrap"><canvas id="sectionDetailsChart3"></canvas></div>
      </div>
    </div>
  `;

  els.sectionDetailsBody.querySelectorAll("[data-expense-details-currency]").forEach(btn => {
    btn.addEventListener("click", e => {
      e.preventDefault();
      e.stopPropagation();
      const next = String(btn.dataset.expenseDetailsCurrency || "").trim();
      if (!next || next === expenseDetailsSelectedCurrency) return;
      expenseDetailsSelectedCurrency = next;
      renderExpenseDetailsOverlay(next);
    });
  });

  if (!data.accountsUniverse.length) {
    els.sectionDetailsBody.insertAdjacentHTML("beforeend", `<div class="section-details-empty">No expense wallets yet.</div>`);
  } else if (!data.accounts.length) {
    els.sectionDetailsBody.insertAdjacentHTML("beforeend", `<div class="section-details-empty">No expense wallets for ${escapeHtml(data.selectedCurrency || "this currency")}.</div>`);
  }

  const { colors, options } = sectionDetailsChartDefaults();
  createSectionDetailsChart(document.getElementById("sectionDetailsChart1"), {
    type: "bar",
    data: {
      labels: ["Topped up", "Spent", "Balance"],
      datasets: [
        {
          label: data.selectedCurrency || "Amount",
          data: [m.toppedUpValue, m.spentValue, m.balanceValue],
          backgroundColor: [colors.primary, colors.warning, colors.success],
          borderRadius: 8,
          maxBarThickness: 42
        }
      ]
    },
    options: {
      ...options,
      plugins: { ...(options.plugins || {}), legend: { display: false } }
    }
  });

  const topWallets = data.walletSpend.slice(0, 8);
  const walletPalette = sectionDetailsAccentPalette(8);
  createSectionDetailsChart(document.getElementById("sectionDetailsChart2"), {
    type: "doughnut",
    data: {
      labels: topWallets.length ? topWallets.map(w => w.name) : ["No spend"],
      datasets: [
        sectionDetailsDoughnutDataset(
          topWallets.length ? topWallets.map(w => w.spent) : [1],
          topWallets.length ? walletPalette.slice(0, Math.max(topWallets.length, 1)) : ["rgba(208,213,221,.55)"]
        )
      ]
    },
    options: sectionDetailsDoughnutOptions(options, "58%")
  });

  const months = sectionDetailsSortedMonthKeys(data.monthMap.keys());
  createSectionDetailsChart(document.getElementById("sectionDetailsChart3"), {
    type: "line",
    data: {
      labels: months.length ? months.map(sectionDetailsMonthLabel) : ["—"],
      datasets: [
        sectionDetailsLineDataset(
          "Spent",
          months.map(key => Number(data.monthMap.get(key)?.spend || 0)),
          colors.warning
        ),
        sectionDetailsLineDataset(
          "Topped up",
          months.map(key => Number(data.monthMap.get(key)?.topup || 0)),
          colors.primary
        )
      ]
    },
    options
  });
}

let dashboardSelectedCurrency = "";
const dashboardSectionCurrency = {
  expenses: "",
  inventory: "",
  loans: "",
  installments: "",
  assets: ""
};
let dashboardActiveSection = "expenses";
const dashboardChartInstances = [];
const dashboardChartsBySection = {
  expenses: [],
  inventory: [],
  loans: [],
  installments: [],
  assets: []
};

const DASHBOARD_SECTION_OPTIONS = [
  { id: "expenses", label: "Expenses", icon: "fa-solid fa-coins", openTab: "expenses", module: "expenses" },
  { id: "inventory", label: "Inventory", icon: "fa-solid fa-cart-shopping", openTab: "goods", module: "inventory" },
  { id: "assets", label: "Assets", icon: "fa-solid fa-building", openTab: "assets", module: "assets" },
  { id: "loans", label: "Loans", icon: "fa-solid fa-hand-holding-dollar", openTab: "loans", module: "loans" },
  { id: "installments", label: "Installments", icon: "fa-solid fa-calendar-days", openTab: "installments", module: "installments" }
];

/** Honor admin Allowed tabs — hide dashboard blocks the user cannot open. */
function isDashboardSectionAllowed(sectionId){
  const meta = DASHBOARD_SECTION_OPTIONS.find(s => s.id === sectionId);
  if (!meta) return false;
  if (meta.module === "assets") {
    if (typeof canUseAssetsFeature === "function") return !!canUseAssetsFeature();
    try {
      return !isGuestMode() && !!userHasPermission("assets", "view");
    } catch (_) {
      return false;
    }
  }
  try {
    if (isGuestMode()) return true;
    return !!userHasPermission(meta.module, "view");
  } catch (_) {
    return true;
  }
}

function getAllowedDashboardSections(){
  const list = DASHBOARD_SECTION_OPTIONS.filter(s => isDashboardSectionAllowed(s.id));
  // The user's own card order (long-press to move; saved to the account).
  try { if (typeof window.orderDashboardSections === "function") return window.orderDashboardSections(list); } catch (_) {}
  return list;
}

function destroyDashboardCharts(){
  while (dashboardChartInstances.length) {
    const chart = dashboardChartInstances.pop();
    try { chart?.destroy?.(); } catch (_) {}
  }
  Object.keys(dashboardChartsBySection).forEach(key => {
    dashboardChartsBySection[key] = [];
  });
}

function destroyDashboardSectionCharts(section){
  const list = dashboardChartsBySection[section] || [];
  while (list.length) {
    const chart = list.pop();
    const idx = dashboardChartInstances.indexOf(chart);
    if (idx >= 0) dashboardChartInstances.splice(idx, 1);
    try { chart?.destroy?.(); } catch (_) {}
  }
  dashboardChartsBySection[section] = [];
}

function trackDashboardChart(section, chart){
  if (!chart) return chart;
  dashboardChartInstances.push(chart);
  if (!dashboardChartsBySection[section]) dashboardChartsBySection[section] = [];
  dashboardChartsBySection[section].push(chart);
  return chart;
}

function getDashboardActiveSection(){
  const allowed = getAllowedDashboardSections();
  const allowedIds = new Set(allowed.map(s => s.id));
  if (allowedIds.has(dashboardActiveSection)) return dashboardActiveSection;
  try {
    const uid = String(state.sessionUser?.id || state.currentUsername || "guest").trim() || "guest";
    const stored = String(localStorage.getItem(`triplem-dashboard-section-v1:${uid}`) || "").trim();
    if (allowedIds.has(stored)) {
      dashboardActiveSection = stored;
      return stored;
    }
  } catch (_) {}
  const fallback = allowed[0]?.id || "expenses";
  dashboardActiveSection = fallback;
  return fallback;
}

function saveDashboardActiveSection(section){
  const next = String(section || "").trim();
  if (!getAllowedDashboardSections().some(s => s.id === next)) return;
  dashboardActiveSection = next;
  try {
    const uid = String(state.sessionUser?.id || state.currentUsername || "guest").trim() || "guest";
    localStorage.setItem(`triplem-dashboard-section-v1:${uid}`, next);
  } catch (_) {}
}

async function warmDashboardLegacyData(){
  const loads = [];
  const allowed = new Set(getAllowedDashboardSections().map(s => s.id));
  const loadAssets = () => {
    if (!allowed.has("assets")) return;
    if (typeof loadAssetsFromDatabase === "function") {
      loads.push(loadAssetsFromDatabase().catch(() => {}));
    }
  };
  if (typeof ensureTabDataLoaded !== "function") {
    loadAssets();
    await Promise.all(loads);
    return;
  }
  if (!isDashboardMobileLayout()) {
    if (allowed.has("expenses")) loads.push(ensureTabDataLoaded("expenses").catch(() => {}));
    if (allowed.has("inventory")) loads.push(ensureTabDataLoaded("goods").catch(() => {}));
    if (allowed.has("installments")) loads.push(ensureTabDataLoaded("installments").catch(() => {}));
    if (allowed.has("loans")) {
      loads.push(ensureTabDataLoaded("given").catch(() => {}));
      loads.push(ensureTabDataLoaded("taken").catch(() => {}));
    }
    loadAssets();
  } else {
    const section = getDashboardActiveSection();
    if (section === "expenses") loads.push(ensureTabDataLoaded("expenses").catch(() => {}));
    else if (section === "inventory") loads.push(ensureTabDataLoaded("goods").catch(() => {}));
    else if (section === "installments") loads.push(ensureTabDataLoaded("installments").catch(() => {}));
    else if (section === "loans") {
      loads.push(ensureTabDataLoaded("given").catch(() => {}));
      loads.push(ensureTabDataLoaded("taken").catch(() => {}));
    } else if (section === "assets") {
      loadAssets();
    }
  }
  await Promise.all(loads);
}

async function warmDashboardData(options = {}){
  if (typeof shouldUseDashboardSummary === "function" && shouldUseDashboardSummary()) {
    try {
      const summary = await loadDashboardSummary({ force: options.force === true });
      if (summary) return summary;
    } catch (error) {
      // Keep the Dashboard accurate if a temporary summary-RPC failure occurs.
      // The legacy path is only used as a safe fallback; detailed tabs stay lazy.
      console.warn("Dashboard summary unavailable; using the compatible fallback.", error);
    }
  }
  return warmDashboardLegacyData();
}

function resolveDashboardCurrency(currencies, preferred){
  const list = Array.isArray(currencies) ? currencies.filter(Boolean) : [];
  if (!list.length) return "";
  if (preferred && list.includes(preferred)) return preferred;
  if (dashboardSelectedCurrency && list.includes(dashboardSelectedCurrency)) return dashboardSelectedCurrency;
  if (!isPageCurrencyAll()) {
    const selected = getSelectedPageCurrencies();
    if (selected.length === 1 && list.includes(selected[0])) return selected[0];
    const pageHit = selected.find(c => list.includes(c));
    if (pageHit) return pageHit;
  }
  return list[0];
}

function resolveDashboardSectionCurrency(section, currencies, preferred){
  const list = Array.isArray(currencies) ? currencies.filter(Boolean) : [];
  if (!list.length) return "";
  const stored = String(dashboardSectionCurrency[section] || "").trim();
  if (preferred && list.includes(preferred)) return preferred;
  if (stored && list.includes(stored)) return stored;
  return resolveDashboardCurrency(list, preferred);
}

function buildCashflowCandles(monthKeys, monthMap, getInflow, getOutflow){
  let close = 0;
  return monthKeys.map(key => {
    const row = monthMap.get(key) || {};
    const inflow = Math.max(0, Number(typeof getInflow === "function" ? getInflow(row) : 0) || 0);
    const outflow = Math.max(0, Number(typeof getOutflow === "function" ? getOutflow(row) : 0) || 0);
    const open = close;
    close = open + inflow - outflow;
    const high = Math.max(open, close, open + inflow);
    const low = Math.min(open, close, open - outflow);
    const bodyPad = Math.max(Math.abs(high - low) * 0.015, Math.abs(close) * 0.002, 0.01);
    return {
      o: open,
      h: high,
      l: low,
      c: close,
      body: open === close ? [open - bodyPad * 0.15, open + bodyPad * 0.15] : [Math.min(open, close), Math.max(open, close)]
    };
  });
}

function createDashboardCandlestickChart(canvas, labels, candles, baseOptions = {}, section = ""){
  if (!canvas || !window.Chart || !Array.isArray(candles) || !candles.length) return null;
  const up = "#16a34a";
  const down = "#ef4444";
  const bodyData = candles.map(c => c.body || [Math.min(c.o, c.c), Math.max(c.o, c.c)]);
  const bodyColors = candles.map(c => (Number(c.c) >= Number(c.o) ? up : down));
  const wickPlugin = {
    id: `dashboardCandleWicks_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    afterDatasetsDraw(chart){
      const meta = chart.getDatasetMeta(0);
      const yScale = chart.scales.y;
      if (!meta || !yScale) return;
      const ctx = chart.ctx;
      meta.data.forEach((el, i) => {
        const c = candles[i];
        if (!c || !el) return;
        const x = el.x;
        const yHigh = yScale.getPixelForValue(c.h);
        const yLow = yScale.getPixelForValue(c.l);
        ctx.save();
        ctx.strokeStyle = Number(c.c) >= Number(c.o) ? up : down;
        ctx.lineWidth = 1.6;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(x, yHigh);
        ctx.lineTo(x, yLow);
        ctx.stroke();
        ctx.restore();
      });
    }
  };
  const chart = new window.Chart(canvas, {
    type: "bar",
    data: {
      labels,
      datasets: [{
        label: "Close",
        data: bodyData,
        backgroundColor: bodyColors,
        hoverBackgroundColor: bodyColors,
        borderWidth: 0,
        borderRadius: 2,
        maxBarThickness: 16,
        categoryPercentage: 0.62,
        barPercentage: 0.78
      }]
    },
    options: {
      ...baseOptions,
      animation: false,
      plugins: {
        ...(baseOptions.plugins || {}),
        legend: { display: false },
        tooltip: {
          ...(baseOptions.plugins?.tooltip || {}),
          callbacks: {
            ...(baseOptions.plugins?.tooltip?.callbacks || {}),
            label(ctx){
              const c = candles[ctx.dataIndex];
              if (!c) return "";
              const dir = Number(c.c) >= Number(c.o) ? "Bull" : "Bear";
              return [
                `${dir}  O ${Number(c.o).toFixed(2)}`,
                `H ${Number(c.h).toFixed(2)}  L ${Number(c.l).toFixed(2)}`,
                `C ${Number(c.c).toFixed(2)}`
              ];
            }
          }
        }
      },
      scales: {
        ...(baseOptions.scales || {}),
        x: {
          ...(baseOptions.scales?.x || {}),
          stacked: false,
          grid: { display: false }
        },
        y: {
          ...(baseOptions.scales?.y || {}),
          stacked: false,
          beginAtZero: false
        }
      }
    },
    plugins: [wickPlugin]
  });
  return trackDashboardChart(section, chart);
}

function isLoanDashboardEntry(entry){
  if (!entry) return false;
  if (hasGoodsTag(entry.notes)) return false;
  if (hasExpenseAccountTag(entry.notes)) return false;
  if (hasInstallmentTag(entry.notes)) return false;
  return entry.direction === "given" || entry.direction === "taken";
}

function buildLoansDashboardPayload(currencyFilter = ""){
  const entries = getActiveEntries().filter(isLoanDashboardEntry);
  const currencies = sortCurrenciesList([
    ...new Set(entries.map(e => String(e.currency || "").trim()).filter(Boolean))
  ]);
  const selectedCurrency = resolveDashboardSectionCurrency("loans", currencies, currencyFilter);
  const scoped = selectedCurrency
    ? entries.filter(e => String(e.currency || "").trim() === selectedCurrency)
    : entries;

  const buildPeople = (direction) => {
    const map = new Map();
    scoped.filter(e => e.direction === direction).forEach(entry => {
      const key = String(entry.person_name || "").trim() || "Unnamed";
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(entry);
    });
    return [...map.entries()].map(([person_name, rows]) => {
      const principalRows = rows.filter(e => e.entry_kind === "principal");
      const actionRows = rows.filter(e => e.entry_kind !== "principal");
      const principalTotal = principalRows.reduce((sum, e) => sum + Number(e.principal_amount || 0), 0);
      const paidTotal = actionRows.reduce((sum, e) => sum + Number(e.action_amount || 0), 0);
      const remaining = Math.max(principalTotal - paidTotal, 0);
      return {
        person_name,
        principalTotal,
        paidTotal,
        remaining,
        status: remaining <= 0 ? "Closed" : paidTotal > 0 ? "Partial" : "Open",
        currency: principalRows[0]?.currency || actionRows[0]?.currency || selectedCurrency
      };
    });
  };

  const given = buildPeople("given");
  const taken = buildPeople("taken");

  const sumField = (list, key) => list.reduce((s, row) => s + Number(row[key] || 0), 0);
  const givenPrincipal = sumField(given, "principalTotal");
  const givenPaid = sumField(given, "paidTotal");
  const givenOpen = sumField(given, "remaining");
  const takenPrincipal = sumField(taken, "principalTotal");
  const takenPaid = sumField(taken, "paidTotal");
  const takenOpen = sumField(taken, "remaining");

  const statusCounts = { Open: 0, Partial: 0, Closed: 0 };
  [...given, ...taken].forEach(row => {
    statusCounts[row.status] = (statusCounts[row.status] || 0) + 1;
  });

  const monthMap = new Map();
  const bump = (key, field, amount) => {
    if (!key || !(amount > 0)) return;
    if (!monthMap.has(key)) monthMap.set(key, { givenOut: 0, givenIn: 0, takenIn: 0, takenOut: 0 });
    monthMap.get(key)[field] += amount;
  };
  scoped.forEach(entry => {
    const isPrincipal = entry.entry_kind === "principal";
    const amount = Number(isPrincipal ? entry.principal_amount : entry.action_amount || 0);
    const date = isPrincipal ? entry.loan_date : entry.action_date;
    const key = sectionDetailsMonthKey(date);
    if (entry.direction === "given") {
      bump(key, isPrincipal ? "givenOut" : "givenIn", amount);
    } else {
      bump(key, isPrincipal ? "takenIn" : "takenOut", amount);
    }
  });

  const fmt = (n) => selectedCurrency ? formatReportAmount(n, selectedCurrency) : formatReportAmount(n, "");

  return {
    currencies,
    selectedCurrency,
    given,
    taken,
    metrics: {
      people: given.length + taken.length,
      givenCount: given.length,
      takenCount: taken.length,
      givenPrincipal: fmt(givenPrincipal),
      givenOpen: fmt(givenOpen),
      givenPaid: fmt(givenPaid),
      takenPrincipal: fmt(takenPrincipal),
      takenOpen: fmt(takenOpen),
      takenPaid: fmt(takenPaid),
      givenPrincipalValue: givenPrincipal,
      givenOpenValue: givenOpen,
      givenPaidValue: givenPaid,
      takenPrincipalValue: takenPrincipal,
      takenOpenValue: takenOpen,
      takenPaidValue: takenPaid,
      netExposureValue: givenOpen - takenOpen
    },
    statusCounts,
    monthMap
  };
}

function buildInstallmentDashboardPayload(currencyFilter = ""){
  const plansUniverse = getInstallmentPlanGroups();
  const currencies = sortCurrenciesList([
    ...new Set(plansUniverse.map(p => String(p.currency || "").trim()).filter(Boolean))
  ]);
  const selectedCurrency = resolveDashboardSectionCurrency("installments", currencies, currencyFilter);
  const plans = selectedCurrency
    ? plansUniverse.filter(p => String(p.currency || "").trim() === selectedCurrency)
    : plansUniverse;

  const overdue = plans.filter(p =>
    p.status === "Overdue" ||
    (Number(p.schedule?.overdueCount || 0) > 0 && Number(p.remaining || 0) > 0.00000001)
  );
  const completed = plans.filter(p => Number(p.remaining || 0) <= 0.00000001);
  const active = plans.filter(p =>
    Number(p.remaining || 0) > 0.00000001 &&
    !overdue.some(o => o.group_id === p.group_id)
  );
  const principalSum = plans.reduce((sum, p) => sum + Number(p.principalTotal || 0), 0);
  const paidSum = plans.reduce((sum, p) => sum + Number(p.paidTotal || 0), 0);
  const remainingSum = plans.reduce((sum, p) => sum + Number(p.remaining || 0), 0);
  const progressPct = principalSum > 0 ? Math.min(100, Math.round((paidSum / principalSum) * 100)) : 0;
  const statusCounts = { Open: 0, Partial: 0, Overdue: 0, Closed: 0 };
  plans.forEach(plan => {
    if (Number(plan.remaining || 0) <= 0.00000001) {
      statusCounts.Closed += 1;
      return;
    }
    if (plan.status === "Overdue" || Number(plan.schedule?.overdueCount || 0) > 0) {
      statusCounts.Overdue += 1;
      return;
    }
    if (plan.status === "Partial" || Number(plan.paidTotal || 0) > 0) {
      statusCounts.Partial += 1;
      return;
    }
    statusCounts.Open += 1;
  });
  const monthMap = new Map();
  plans.forEach(plan => {
    const openKey = sectionDetailsMonthKey(plan.loan_date || plan.principal?.loan_date);
    if (openKey && Number(plan.principalTotal || 0) > 0) {
      if (!monthMap.has(openKey)) monthMap.set(openKey, { principal: 0, paid: 0 });
      monthMap.get(openKey).principal += Number(plan.principalTotal || 0);
    }
    (plan.payments || []).forEach(row => {
      const key = sectionDetailsMonthKey(row.action_date);
      if (!key) return;
      if (!monthMap.has(key)) monthMap.set(key, { principal: 0, paid: 0 });
      monthMap.get(key).paid += Number(row.action_amount || 0);
    });
  });
  const fmt = (n) => selectedCurrency ? formatReportAmount(n, selectedCurrency) : formatReportAmount(n, "");
  return {
    currencies,
    selectedCurrency,
    plans,
    metrics: {
      plans: plans.length,
      active: active.length,
      overdue: overdue.length,
      completed: completed.length,
      principal: fmt(principalSum),
      paid: fmt(paidSum),
      remaining: fmt(remainingSum),
      progressPct,
      principalValue: principalSum,
      paidValue: paidSum,
      remainingValue: remainingSum
    },
    statusCounts,
    monthMap
  };
}

function dashboardChartCardHtml(title, canvasId, opts = {}){
  const wide = opts.wide ? " is-wide" : "";
  const wrapClass = ["dashboard-chart-wrap", opts.tall ? "is-tall" : "", opts.candle ? "is-candle" : ""]
    .filter(Boolean).join(" ");
  const badge = opts.candle
    ? `<span class="dashboard-chart-badge is-candle">OHLC</span>`
    : (opts.badge ? `<span class="dashboard-chart-badge">${escapeHtml(opts.badge)}</span>` : "");
  return `
    <div class="dashboard-chart-card${wide}">
      <h5>${escapeHtml(title)}${badge}</h5>
      <div class="${wrapClass}"><canvas id="${escapeHtml(canvasId)}"></canvas></div>
    </div>
  `;
}

function getDashboardSectionMeta(section){
  return DASHBOARD_SECTION_OPTIONS.find(s => s.id === section) || DASHBOARD_SECTION_OPTIONS[0];
}

function isDashboardMobileLayout(){
  try {
    return window.matchMedia("(max-width: 960px)").matches;
  } catch (_) {
    return false;
  }
}

function ensureDashboardLayoutListener(){
  if (window.__dashboardLayoutMqBound) return;
  window.__dashboardLayoutMqBound = true;
  try {
    const mq = window.matchMedia("(max-width: 960px)");
    const onChange = () => {
      const panel = document.getElementById("dashboardPanel");
      if (!panel || !panel.classList.contains("active")) return;
      renderDetailedDashboard({ preserveScroll: true });
    };
    if (typeof mq.addEventListener === "function") mq.addEventListener("change", onChange);
    else if (typeof mq.addListener === "function") mq.addListener(onChange);
  } catch (_) {}
}

function loadDashboardSectionPayload(section, currencyHint = ""){
  if (typeof shouldUseDashboardSummary === "function" && shouldUseDashboardSummary()) {
    const data = typeof buildDashboardPayloadFromSummary === "function"
      ? buildDashboardPayloadFromSummary(section, currencyHint || dashboardSectionCurrency[section])
      : null;
    const currency = data?.selectedCurrency || "";
    if (currency) {
      dashboardSectionCurrency[section] = currency;
      dashboardSelectedCurrency = currency;
    }
    const loading = !state.dashboardSummary?.loaded;
    return { section, currency, data, loading, empty: !loading && !data };
  }
  if (section === "expenses" && typeof buildExpenseDetailsPayload === "function") {
    const universe = buildExpenseDetailsPayload("");
    const currency = resolveDashboardSectionCurrency("expenses", universe?.currencies || [], currencyHint || dashboardSectionCurrency.expenses);
    dashboardSectionCurrency.expenses = currency;
    dashboardSelectedCurrency = currency || dashboardSelectedCurrency;
    return { section, currency, data: buildExpenseDetailsPayload(currency) };
  }
  if (section === "inventory" && typeof buildInventoryDetailsPayload === "function") {
    const universe = buildInventoryDetailsPayload("", "");
    const currency = resolveDashboardSectionCurrency("inventory", universe?.currencies || [], currencyHint || dashboardSectionCurrency.inventory);
    dashboardSectionCurrency.inventory = currency;
    dashboardSelectedCurrency = currency || dashboardSelectedCurrency;
    return { section, currency, data: buildInventoryDetailsPayload(currency, "") };
  }
  if (section === "assets" && typeof buildAssetsDashboardPayload === "function") {
    const universe = buildAssetsDashboardPayload("");
    const currency = resolveDashboardSectionCurrency("assets", universe?.currencies || [], currencyHint || dashboardSectionCurrency.assets);
    dashboardSectionCurrency.assets = currency;
    dashboardSelectedCurrency = currency || dashboardSelectedCurrency;
    return { section, currency, data: buildAssetsDashboardPayload(currency) };
  }
  if (section === "loans") {
    const universe = buildLoansDashboardPayload("");
    const currency = resolveDashboardSectionCurrency("loans", universe?.currencies || [], currencyHint || dashboardSectionCurrency.loans);
    dashboardSectionCurrency.loans = currency;
    dashboardSelectedCurrency = currency || dashboardSelectedCurrency;
    return { section, currency, data: buildLoansDashboardPayload(currency) };
  }
  if (section === "installments") {
    const universe = buildInstallmentDashboardPayload("");
    const currency = resolveDashboardSectionCurrency("installments", universe?.currencies || [], currencyHint || dashboardSectionCurrency.installments);
    dashboardSectionCurrency.installments = currency;
    dashboardSelectedCurrency = currency || dashboardSelectedCurrency;
    return { section, currency, data: buildInstallmentDashboardPayload(currency) };
  }
  return { section, currency: "", data: null };
}

function dashboardSectionSwitcherHtml(active){
  const sections = getAllowedDashboardSections();
  if (!sections.length) return "";
  return `
    <div class="dashboard-section-switch" role="tablist" aria-label="Dashboard section">
      ${sections.map(opt => `
        <button
          type="button"
          class="dashboard-section-switch-btn${opt.id === active ? " active" : ""}"
          data-dashboard-view-section="${escapeHtml(opt.id)}"
          role="tab"
          aria-selected="${opt.id === active ? "true" : "false"}"
        ><i class="${escapeHtml(opt.icon)}" aria-hidden="true"></i><span>${escapeHtml(opt.label)}</span></button>
      `).join("")}
    </div>
  `;
}

function dashboardHeroCardHtml(section, currency, data, opts = {}){
  if (!data) {
    const loading = opts.loading === true;
    return `
      <article class="dashboard-hero-card is-${escapeHtml(section)} ${loading ? "dashboard-loading-card" : "dashboard-empty-card"}" data-dashboard-hero-card="${escapeHtml(section)}" ${loading ? 'aria-busy="true"' : 'aria-busy="false"'}>
        <small>${escapeHtml(getDashboardSectionMeta(section)?.label || "Dashboard")} summary</small>
        <strong>${loading ? "Loading…" : "No data yet"}</strong>
        <div class="dashboard-hero-meta">${loading ? "Fetching authoritative figures" : "Add your first record to populate this section"}</div>
      </article>`;
  }
  if (section === "expenses") {
    return `
      <article class="dashboard-hero-card is-expenses" data-dashboard-hero-card="expenses">
        <small>Wallet balance</small>
        <strong>${currencyTextHtml(data?.metrics?.balance || "—", currency)}</strong>
        <div class="dashboard-hero-meta">${escapeHtml(currency || "All currencies")} · ${escapeHtml(String(data?.metrics?.wallets || 0))} wallets</div>
      </article>
    `;
  }
  if (section === "inventory") {
    return `
      <article class="dashboard-hero-card is-inventory" data-dashboard-hero-card="inventory">
        <small>Inventory profit</small>
        <strong>${currencyTextHtml(data?.metrics?.profitTotal || "—", currency)}</strong>
        <div class="dashboard-hero-meta">${escapeHtml(currency || "All currencies")} · ${escapeHtml(String(data?.metrics?.items || 0))} items</div>
      </article>
    `;
  }
  if (section === "assets") {
    const netTone = Number(data?.metrics?.netValue || 0) >= 0 ? "is-up" : "is-down";
    return `
      <article class="dashboard-hero-card is-assets ${netTone}" data-dashboard-hero-card="assets">
        <small>Asset net P/L</small>
        <strong>${currencyTextHtml(data?.metrics?.net || "—", currency)}</strong>
        <div class="dashboard-hero-meta">${escapeHtml(currency || "All currencies")} · ${escapeHtml(String(data?.metrics?.active || 0))} active · ${escapeHtml(String(data?.metrics?.assets || 0))} total</div>
      </article>
    `;
  }
  if (section === "loans") {
    return `
      <article class="dashboard-hero-card is-loans" data-dashboard-hero-card="loans">
        <small>Loans outstanding</small>
        <strong>${currencyTextHtml(data?.metrics?.givenOpen || "—", currency)}</strong>
        <div class="dashboard-hero-meta">Given open · Taken open ${currencyTextHtml(data?.metrics?.takenOpen || "—", currency)}</div>
      </article>
    `;
  }
  return `
    <article class="dashboard-hero-card is-installments" data-dashboard-hero-card="installments">
      <small>Installment progress</small>
      <strong>${escapeHtml(String(data.metrics.progressPct))}%</strong>
      <div class="dashboard-hero-meta">${escapeHtml(String(data.metrics.active))} active · ${escapeHtml(String(data.metrics.overdue))} overdue</div>
    </article>
  `;
}

function dashboardHeroHtml(section, currency, data, opts = {}){
  return `
    <div class="dashboard-hero dashboard-hero-single" data-dashboard-hero="1">
      ${dashboardHeroCardHtml(section, currency, data, opts)}
    </div>
  `;
}

function dashboardDesktopHeroHtml(payloads, sections){
  const list = Array.isArray(sections) ? sections : getAllowedDashboardSections();
  if (!list.length) return "";
  return `
    <div class="dashboard-hero" data-dashboard-hero="1" style="--dashboard-hero-cols:${list.length}">
      ${list.map(opt => dashboardHeroCardHtml(opt.id, payloads[opt.id]?.currency, payloads[opt.id]?.data, { loading: payloads[opt.id]?.loading === true })).join("")}
    </div>
  `;
}

function updateDashboardHeroCard(root, section, currency, data, opts = {}){
  if (!root) return;
  const card = root.querySelector(`[data-dashboard-hero-card="${section}"]`);
  if (!card) return;
  card.outerHTML = dashboardHeroCardHtml(section, currency, data, opts);
}


function dashboardSectionMetricsHtml(section, data, opts = {}){
  if (!data) {
    if (opts.loading === true) return `<div class="dashboard-loading-card" aria-busy="true" aria-label="Loading authoritative financial summary">
      <span class="dashboard-loading-line"></span><span class="dashboard-loading-line"></span><span class="dashboard-loading-line"></span>
    </div>`;
    return `<div class="dashboard-empty dashboard-empty-summary"><i class="fa-regular fa-chart-bar" aria-hidden="true"></i><strong>No data to summarize yet.</strong><span>Your charts will appear automatically after you add records.</span></div>`;
  }
  if (section === "expenses") {
    return [
      sectionDetailsMetricHtml("Wallets", escapeHtml(String(data.metrics.wallets)), "primary"),
      sectionDetailsMetricHtml("Active", escapeHtml(String(data.metrics.activeWallets)), "success"),
      sectionDetailsMetricHtml("Topped up", currencyTextHtml(data.metrics.toppedUp, data.selectedCurrency)),
      sectionDetailsMetricHtml("Spent", currencyTextHtml(data.metrics.spent, data.selectedCurrency), "warning"),
      sectionDetailsMetricHtml("Balance", currencyTextHtml(data.metrics.balance, data.selectedCurrency), "success")
    ].join("");
  }
  if (section === "inventory") {
    return [
      sectionDetailsMetricHtml("Items", escapeHtml(String(data.metrics.items)), "primary"),
      sectionDetailsMetricHtml("In stock", escapeHtml(String(data.metrics.inStock)), "success"),
      sectionDetailsMetricHtml("Low stock", escapeHtml(String(data.metrics.lowStock)), "warning"),
      sectionDetailsMetricHtml("Stock value", currencyTextHtml(data.metrics.stockValue, data.selectedCurrency)),
      sectionDetailsMetricHtml("Sales", currencyTextHtml(data.metrics.salesTotal, data.selectedCurrency)),
      sectionDetailsMetricHtml("Profit", currencyTextHtml(data.metrics.profitTotal, data.selectedCurrency), "success"),
      sectionDetailsMetricHtml("Customer balance", currencyTextHtml(data.metrics.outstanding, data.selectedCurrency), data.metrics.outstandingCount ? "warning" : "")
    ].join("");
  }
  if (section === "assets") {
    const rows = [
      sectionDetailsMetricHtml("Assets", escapeHtml(String(data.metrics.assets)), "primary"),
      sectionDetailsMetricHtml("Active", escapeHtml(String(data.metrics.active)), "success"),
      sectionDetailsMetricHtml("Sold", escapeHtml(String(data.metrics.sold))),
      sectionDetailsMetricHtml("Invested", currencyTextHtml(data.metrics.invested, data.selectedCurrency), "warning"),
      sectionDetailsMetricHtml("Revenue", currencyTextHtml(data.metrics.revenue, data.selectedCurrency), "success"),
      sectionDetailsMetricHtml("Net P/L", currencyTextHtml(data.metrics.net, data.selectedCurrency), Number(data.metrics.netValue || 0) >= 0 ? "success" : "danger")
    ];
    if (data.metrics.bookValue != null) {
      rows.push(sectionDetailsMetricHtml("Depreciation book value", currencyTextHtml(data.metrics.bookValue, data.selectedCurrency)));
      rows.push(sectionDetailsMetricHtml("Accumulated depreciation", currencyTextHtml(data.metrics.accumulatedDepreciation, data.selectedCurrency), "warning"));
    }
    return rows.join("");
  }
  if (section === "loans") {
    return [
      sectionDetailsMetricHtml("People", escapeHtml(String(data.metrics.people)), "primary"),
      sectionDetailsMetricHtml("Given open", currencyTextHtml(data.metrics.givenOpen, data.selectedCurrency), "warning"),
      sectionDetailsMetricHtml("Taken open", currencyTextHtml(data.metrics.takenOpen, data.selectedCurrency), "danger"),
      sectionDetailsMetricHtml("Received back", currencyTextHtml(data.metrics.givenPaid, data.selectedCurrency), "success"),
      sectionDetailsMetricHtml("Returned back", currencyTextHtml(data.metrics.takenPaid, data.selectedCurrency), "success")
    ].join("");
  }
  return [
    sectionDetailsMetricHtml("Plans", escapeHtml(String(data.metrics.plans)), "primary"),
    sectionDetailsMetricHtml("Active", escapeHtml(String(data.metrics.active)), "success"),
    sectionDetailsMetricHtml("Overdue", escapeHtml(String(data.metrics.overdue)), data.metrics.overdue ? "danger" : ""),
    sectionDetailsMetricHtml("Principal", currencyTextHtml(data.metrics.principal, data.selectedCurrency)),
    sectionDetailsMetricHtml("Paid", currencyTextHtml(data.metrics.paid, data.selectedCurrency), "success"),
    sectionDetailsMetricHtml("Remaining", currencyTextHtml(data.metrics.remaining, data.selectedCurrency), "warning"),
    sectionDetailsMetricHtml("Progress", escapeHtml(`${data.metrics.progressPct}%`), "primary")
  ].join("");
}

function dashboardAssetsDetailsTableHtml(data){
  const rows = Array.isArray(data?.rows) ? data.rows.slice(0, 8) : [];
  if (!rows.length) {
    return `<div class="dashboard-empty">No assets in this currency yet.</div>`;
  }
  const cur = data.selectedCurrency || "";
  const fmt = (n) => {
    if (typeof formatReportAmount === "function") {
      return cur ? formatReportAmount(n, cur) : formatReportAmount(n, "");
    }
    return String(n || 0);
  };
  return `
    <div class="dashboard-assets-details">
      <h5>Asset details</h5>
      <div class="table-scroll">
        <table class="dashboard-assets-table">
          <thead>
            <tr>
              <th>Asset</th>
              <th>Status</th>
              <th class="num">Invested / spent</th>
              <th class="num">Revenue</th>
              <th class="num">Net</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map(row => {
              const a = row.asset || {};
              const s = row.sum || {};
              const net = Number(s.net || 0);
              const netClass = net > 0 ? "is-success" : net < 0 ? "is-danger" : "";
              const typeLabel = typeof assetTypeLabel === "function"
                ? assetTypeLabel(a.asset_type, a.asset_type_other)
                : (a.asset_type || "");
              const statusLabel = typeof assetStatusLabel === "function"
                ? assetStatusLabel(a.status)
                : (a.status || "");
              return `<tr>
                <td><strong>${escapeHtml(a.name || "Asset")}</strong><div class="help">${escapeHtml(typeLabel)}</div></td>
                <td>${escapeHtml(statusLabel)}</td>
                <td class="num">${currencyTextHtml(fmt(s.investedSpent || 0), cur)}</td>
                <td class="num">${currencyTextHtml(fmt(s.revenue || 0), cur)}</td>
                <td class="num ${netClass}">${currencyTextHtml(fmt(net), cur)}</td>
              </tr>`;
            }).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function dashboardSectionChartsHtml(section){
  if (section === "expenses") {
    return `
      <div class="dashboard-charts">
        ${dashboardChartCardHtml("Flow mix", "dashboardChartExpenseMix")}
        ${dashboardChartCardHtml("Monthly cash", "dashboardChartExpenseLine")}
        ${dashboardChartCardHtml("Cashflow candles", "dashboardChartExpenseCandle", { wide: true, candle: true })}
      </div>
    `;
  }
  if (section === "inventory") {
    return `
      <div class="dashboard-charts">
        ${dashboardChartCardHtml("Stock status", "dashboardChartInventoryStatus")}
        ${dashboardChartCardHtml("Sales vs profit", "dashboardChartInventoryLine")}
        ${dashboardChartCardHtml("Trading candles", "dashboardChartInventoryCandle", { wide: true, candle: true })}
      </div>
    `;
  }
  if (section === "assets") {
    return `
      <div class="dashboard-charts">
        ${dashboardChartCardHtml("Status mix", "dashboardChartAssetsStatus")}
        ${dashboardChartCardHtml("Income vs invested", "dashboardChartAssetsMix")}
        ${dashboardChartCardHtml("Monthly performance", "dashboardChartAssetsLine")}
        ${dashboardChartCardHtml("Asset cashflow candles", "dashboardChartAssetsCandle", { wide: true, candle: true })}
      </div>
    `;
  }
  if (section === "loans") {
    return `
      <div class="dashboard-charts">
        ${dashboardChartCardHtml("Given vs taken", "dashboardChartLoansBars")}
        ${dashboardChartCardHtml("Loan status", "dashboardChartLoansStatus")}
        ${dashboardChartCardHtml("Loan flow candles", "dashboardChartLoansCandle", { wide: true, candle: true })}
      </div>
    `;
  }
  return `
    <div class="dashboard-charts">
      ${dashboardChartCardHtml("Plan status", "dashboardChartInstallStatus")}
      ${dashboardChartCardHtml("Paid vs remaining", "dashboardChartInstallMix")}
      ${dashboardChartCardHtml("Collection candles", "dashboardChartInstallCandle", { wide: true, candle: true })}
    </div>
  `;
}

function dashboardSectionBlockHtml(section, currency, data, opts = {}){
  const meta = getDashboardSectionMeta(section);
  const chips = sectionDetailsCurrencyChipsHtml(data?.currencies || [], currency, {
    ariaLabel: `${meta.label} chart currency`,
    dataAttr: "dashboard-section-currency",
    sectionKey: section
  });
  const loansSplit = section === "loans" ? `
    <div class="dashboard-loan-split" data-dashboard-loan-split>
      <div class="dashboard-loan-pill is-given">
        <small>Given · principal / open</small>
        <strong data-dashboard-loan-given>${currencyTextHtml(data?.metrics?.givenPrincipal || "—", currency)} · ${currencyTextHtml(data?.metrics?.givenOpen || "—", currency)}</strong>
      </div>
      <div class="dashboard-loan-pill is-taken">
        <small>Taken · principal / open</small>
        <strong data-dashboard-loan-taken>${currencyTextHtml(data?.metrics?.takenPrincipal || "—", currency)} · ${currencyTextHtml(data?.metrics?.takenOpen || "—", currency)}</strong>
      </div>
    </div>
  ` : "";
  const wide = opts.forceWide
    || section === "loans"
    || section === "installments"
    || section === "assets"
    || opts.mobile === true;
  const detailsFooter = section === "assets" ? dashboardAssetsDetailsTableHtml(data) : "";

  return `
    <section class="dashboard-block${wide ? " is-wide" : ""}" data-dashboard-block="${escapeHtml(section)}">
      <header class="dashboard-block-head">
        <h4><i class="${escapeHtml(meta.icon)}" aria-hidden="true"></i> ${escapeHtml(meta.label)}</h4>
        <button type="button" class="tiny ghost" data-dashboard-open="${escapeHtml(meta.openTab)}">Open</button>
      </header>
      <div data-dashboard-currency-bar>${chips || ""}</div>
      ${loansSplit}
      <div class="section-details-metrics" data-dashboard-metrics>${dashboardSectionMetricsHtml(section, data, { loading: opts.loading === true })}</div>
      <div data-dashboard-section-body>${data ? dashboardSectionChartsHtml(section) : (opts.loading === true ? "" : `<div class="dashboard-empty dashboard-empty-charts"><i class="fa-solid fa-chart-simple" aria-hidden="true"></i><span>No chart data to load yet.</span></div>`)}</div>
      ${detailsFooter ? `<div data-dashboard-section-details>${detailsFooter}</div>` : ""}
    </section>
  `;
}

function paintDashboardSectionCharts(section, data){
  if (!data || !sectionDetailsEnsureChartLib()) return;
  const { colors, options } = sectionDetailsChartDefaults();
  const quietOptions = {
    ...options,
    animation: false,
    transitions: { active: { animation: { duration: 0 } } }
  };
  const makeChart = (canvas, config) => {
    if (!canvas || !window.Chart) return null;
    return trackDashboardChart(section, new window.Chart(canvas, {
      ...config,
      options: {
        ...(config.options || {}),
        animation: false
      }
    }));
  };

  if (section === "expenses") {
    makeChart(document.getElementById("dashboardChartExpenseMix"), {
      type: "doughnut",
      data: {
        labels: ["Topped up", "Spent", "Balance"],
        datasets: [sectionDetailsDoughnutDataset(
          [data.metrics.toppedUpValue, data.metrics.spentValue, Math.max(data.metrics.balanceValue, 0)],
          [colors.primary, colors.pink, colors.sky]
        )]
      },
      options: sectionDetailsDoughnutOptions(quietOptions, "60%")
    });
    const expenseMonths = sectionDetailsSortedMonthKeys(data.monthMap.keys());
    makeChart(document.getElementById("dashboardChartExpenseLine"), {
      type: "line",
      data: {
        labels: expenseMonths.length ? expenseMonths.map(sectionDetailsMonthLabel) : ["—"],
        datasets: [
          sectionDetailsLineDataset("Top-ups", expenseMonths.map(k => Number(data.monthMap.get(k)?.topup || 0)), colors.primary),
          sectionDetailsLineDataset("Spend", expenseMonths.map(k => Number(data.monthMap.get(k)?.spend || 0)), colors.danger)
        ]
      },
      options: quietOptions
    });
    if (expenseMonths.length) {
      createDashboardCandlestickChart(
        document.getElementById("dashboardChartExpenseCandle"),
        expenseMonths.map(sectionDetailsMonthLabel),
        buildCashflowCandles(expenseMonths, data.monthMap, row => Number(row.topup || 0), row => Number(row.spend || 0)),
        quietOptions,
        section
      );
    }
    return;
  }

  if (section === "inventory") {
    makeChart(document.getElementById("dashboardChartInventoryStatus"), {
      type: "doughnut",
      data: {
        labels: ["In stock", "Low stock", "Sold / out"],
        datasets: [sectionDetailsDoughnutDataset(
          [data.statusCounts.inStock, data.statusCounts.lowStock, data.statusCounts.sold],
          [colors.sky, colors.pink, colors.danger]
        )]
      },
      options: sectionDetailsDoughnutOptions(quietOptions, "62%")
    });
    const invMonths = sectionDetailsSortedMonthKeys(data.monthMap.keys());
    makeChart(document.getElementById("dashboardChartInventoryLine"), {
      type: "line",
      data: {
        labels: invMonths.length ? invMonths.map(sectionDetailsMonthLabel) : ["—"],
        datasets: [
          sectionDetailsLineDataset("Sales", invMonths.map(k => Number(data.monthMap.get(k)?.sales || 0)), colors.sky),
          sectionDetailsLineDataset("Profit", invMonths.map(k => Number(data.monthMap.get(k)?.profit || 0)), colors.primary),
          sectionDetailsLineDataset("Purchase", invMonths.map(k => Number(data.monthMap.get(k)?.purchase || 0)), colors.pink)
        ]
      },
      options: quietOptions
    });
    if (invMonths.length) {
      createDashboardCandlestickChart(
        document.getElementById("dashboardChartInventoryCandle"),
        invMonths.map(sectionDetailsMonthLabel),
        buildCashflowCandles(
          invMonths,
          data.monthMap,
          row => Number(row.sales || 0) + Math.max(0, Number(row.profit || 0)),
          row => Number(row.purchase || 0) + Math.max(0, -Number(row.profit || 0))
        ),
        quietOptions,
        section
      );
    }
    return;
  }

  if (section === "loans") {
    makeChart(document.getElementById("dashboardChartLoansBars"), {
      type: "bar",
      data: {
        labels: ["Given principal", "Given open", "Taken principal", "Taken open"],
        datasets: [{
          data: [
            data.metrics.givenPrincipalValue,
            data.metrics.givenOpenValue,
            data.metrics.takenPrincipalValue,
            data.metrics.takenOpenValue
          ],
          backgroundColor: [colors.primary, colors.sky, colors.pink, colors.danger],
          borderRadius: 8,
          maxBarThickness: 34
        }]
      },
      options: { ...quietOptions, plugins: { ...(quietOptions.plugins || {}), legend: { display: false } } }
    });
    makeChart(document.getElementById("dashboardChartLoansStatus"), {
      type: "doughnut",
      data: {
        labels: ["Open", "Partial", "Closed"],
        datasets: [sectionDetailsDoughnutDataset(
          [data.statusCounts.Open || 0, data.statusCounts.Partial || 0, data.statusCounts.Closed || 0],
          [colors.primary, colors.pink, colors.black]
        )]
      },
      options: sectionDetailsDoughnutOptions(quietOptions, "62%")
    });
    const loanMonths = sectionDetailsSortedMonthKeys(data.monthMap.keys());
    if (loanMonths.length) {
      createDashboardCandlestickChart(
        document.getElementById("dashboardChartLoansCandle"),
        loanMonths.map(sectionDetailsMonthLabel),
        buildCashflowCandles(
          loanMonths,
          data.monthMap,
          row => Number(row.givenIn || 0) + Number(row.takenOut || 0),
          row => Number(row.givenOut || 0) + Number(row.takenIn || 0)
        ),
        quietOptions,
        section
      );
    }
    return;
  }

  if (section === "assets") {
    const status = data.statusCounts || {};
    makeChart(document.getElementById("dashboardChartAssetsStatus"), {
      type: "doughnut",
      data: {
        labels: ["Active", "Sold", "Disposed"],
        datasets: [sectionDetailsDoughnutDataset(
          [status.active || 0, status.sold || 0, status.disposed || 0],
          [colors.sky, colors.primary, colors.black]
        )]
      },
      options: sectionDetailsDoughnutOptions(quietOptions, "62%")
    });
    makeChart(document.getElementById("dashboardChartAssetsMix"), {
      type: "doughnut",
      data: {
        labels: ["Purchase", "Invested / spent", "Revenue", "Sale proceeds"],
        datasets: [sectionDetailsDoughnutDataset(
          [
            Math.max(0, Number(data.metrics?.purchaseValue || 0)),
            Math.max(0, Number(data.metrics?.investedValue || 0)),
            Math.max(0, Number(data.metrics?.revenueValue || 0)),
            Math.max(0, Number(data.metrics?.saleValue || 0))
          ],
          [colors.black, colors.pink, colors.sky, colors.primary]
        )]
      },
      options: sectionDetailsDoughnutOptions(quietOptions, "64%")
    });
    const assetMonths = sectionDetailsSortedMonthKeys(data.monthMap?.keys?.() || []);
    makeChart(document.getElementById("dashboardChartAssetsLine"), {
      type: "line",
      data: {
        labels: assetMonths.length ? assetMonths.map(sectionDetailsMonthLabel) : ["—"],
        datasets: [
          sectionDetailsLineDataset("Revenue", assetMonths.map(k => Number(data.monthMap.get(k)?.revenue || 0)), colors.sky),
          sectionDetailsLineDataset("Expenses", assetMonths.map(k => Number(data.monthMap.get(k)?.expense || 0)), colors.danger)
        ]
      },
      options: quietOptions
    });
    if (assetMonths.length) {
      createDashboardCandlestickChart(
        document.getElementById("dashboardChartAssetsCandle"),
        assetMonths.map(sectionDetailsMonthLabel),
        buildCashflowCandles(
          assetMonths,
          data.monthMap,
          row => Number(row.revenue || 0),
          row => Number(row.expense || 0)
        ),
        quietOptions,
        section
      );
    }
    return;
  }

  const statusLabels = ["Open", "Partial", "Overdue", "Closed"];
  const statusValues = statusLabels.map(label => Number(data.statusCounts[label] || 0));
  makeChart(document.getElementById("dashboardChartInstallStatus"), {
    type: "doughnut",
    data: {
      labels: statusLabels,
      datasets: [sectionDetailsDoughnutDataset(statusValues, [colors.primary, colors.sky, colors.danger, colors.black])]
    },
    options: sectionDetailsDoughnutOptions(quietOptions, "62%")
  });
  makeChart(document.getElementById("dashboardChartInstallMix"), {
    type: "doughnut",
    data: {
      labels: ["Paid", "Remaining"],
      datasets: [sectionDetailsDoughnutDataset(
        [data.metrics.paidValue, data.metrics.remainingValue],
        [colors.sky, colors.pink]
      )]
    },
    options: sectionDetailsDoughnutOptions(quietOptions, "68%")
  });
  const instMonths = sectionDetailsSortedMonthKeys(data.monthMap.keys());
  if (instMonths.length) {
    createDashboardCandlestickChart(
      document.getElementById("dashboardChartInstallCandle"),
      instMonths.map(sectionDetailsMonthLabel),
      buildCashflowCandles(
        instMonths,
        data.monthMap,
        row => Number(row.paid || 0),
        row => Number(row.principal || 0)
      ),
      quietOptions,
      section
    );
  }
}

function syncDashboardCurrencyChips(bar, currency){
  if (!bar) return;
  bar.querySelectorAll("[data-dashboard-section-currency]").forEach(btn => {
    const on = String(btn.dataset.dashboardSectionCurrency || "") === currency;
    btn.classList.toggle("active", on);
    btn.setAttribute("aria-selected", on ? "true" : "false");
  });
}

function refreshDashboardSection(sectionKey, { soft = false, currencyHint = "" } = {}){
  const root = document.getElementById("dashboardRoot");
  if (!root) return;
  const section = String(sectionKey || getDashboardActiveSection()).trim();
  const block = root.querySelector(`[data-dashboard-block="${section}"]`);
  if (!block) {
    renderDetailedDashboard({ preserveScroll: true });
    return;
  }

  const payload = loadDashboardSectionPayload(section, currencyHint);
  const { currency, data, loading } = payload;

  if (soft) block.classList.add("is-updating");

  updateDashboardHeroCard(root, section, currency, data, { loading: loading === true });

  const barHost = block.querySelector("[data-dashboard-currency-bar]");
  if (barHost && soft) {
    syncDashboardCurrencyChips(barHost, currency);
  } else if (barHost) {
    barHost.innerHTML = sectionDetailsCurrencyChipsHtml(data?.currencies || [], currency, {
      ariaLabel: `${getDashboardSectionMeta(section).label} chart currency`,
      dataAttr: "dashboard-section-currency",
      sectionKey: section
    }) || "";
  }

  const givenEl = block.querySelector("[data-dashboard-loan-given]");
  const takenEl = block.querySelector("[data-dashboard-loan-taken]");
  if (givenEl && data?.metrics) {
    givenEl.innerHTML = `${currencyTextHtml(data.metrics.givenPrincipal || "—", currency)} · ${currencyTextHtml(data.metrics.givenOpen || "—", currency)}`;
  }
  if (takenEl && data?.metrics) {
    takenEl.innerHTML = `${currencyTextHtml(data.metrics.takenPrincipal || "—", currency)} · ${currencyTextHtml(data.metrics.takenOpen || "—", currency)}`;
  }

  const metrics = block.querySelector("[data-dashboard-metrics]");
  if (metrics) metrics.innerHTML = dashboardSectionMetricsHtml(section, data, { loading: loading === true });

  destroyDashboardSectionCharts(section);
  const body = block.querySelector("[data-dashboard-section-body]");
  if (body) body.innerHTML = data
    ? dashboardSectionChartsHtml(section)
    : (loading === true ? "" : `<div class="dashboard-empty dashboard-empty-charts"><i class="fa-solid fa-chart-simple" aria-hidden="true"></i><span>No chart data to load yet.</span></div>`);
  if (data) paintDashboardSectionCharts(section, data);

  const detailsHost = block.querySelector("[data-dashboard-section-details]");
  if (detailsHost) {
    detailsHost.innerHTML = section === "assets" ? dashboardAssetsDetailsTableHtml(data) : "";
  }
  try { window.bindDashboardReorder?.(root); } catch (_) {}

  if (soft) {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => block.classList.remove("is-updating"));
    });
  }
}

function refreshDashboardActiveSection(opts = {}){
  refreshDashboardSection(getDashboardActiveSection(), opts);
}

function switchDashboardActiveSection(nextSection){
  if (!isDashboardMobileLayout()) {
    saveDashboardActiveSection(nextSection);
    return;
  }
  const root = document.getElementById("dashboardRoot");
  if (!root) {
    renderDetailedDashboard();
    return;
  }
  saveDashboardActiveSection(nextSection);
  const section = getDashboardActiveSection();

  root.querySelectorAll("[data-dashboard-view-section]").forEach(btn => {
    const on = btn.dataset.dashboardViewSection === section;
    btn.classList.toggle("active", on);
    btn.setAttribute("aria-selected", on ? "true" : "false");
  });

  const content = root.querySelector("[data-dashboard-dynamic]");
  if (!content) {
    renderDetailedDashboard();
    return;
  }

  content.classList.add("is-switching");
  destroyDashboardCharts();
  const payload = loadDashboardSectionPayload(section);
  const { currency, data, loading } = payload;
  content.innerHTML = `
    ${dashboardHeroHtml(section, currency, data, { loading: loading === true })}
    <div class="dashboard-grid" data-dashboard-section-host>
      ${dashboardSectionBlockHtml(section, currency, data, { mobile: true, forceWide: true, loading: loading === true })}
    </div>
  `;
  if (data) paintDashboardSectionCharts(section, data);
  try { window.bindDashboardReorder?.(root); } catch (_) {}
  requestAnimationFrame(() => content.classList.remove("is-switching"));

  if (typeof warmDashboardData === "function") {
    const warm = () => warmDashboardData()
      .then(() => {
        if (getDashboardActiveSection() !== section) return;
        refreshDashboardSection(section, { soft: true });
      });
    warm().catch(() => {});
  }
}

function bindDashboardSectionInteractions(root){
  if (!root || root.dataset.dashboardBound === "1") return;
  root.dataset.dashboardBound = "1";
  root.addEventListener("click", e => {
    const viewBtn = e.target.closest?.("[data-dashboard-view-section]");
    if (viewBtn && root.contains(viewBtn)) {
      e.preventDefault();
      const next = String(viewBtn.dataset.dashboardViewSection || "").trim();
      if (!next || next === getDashboardActiveSection()) return;
      switchDashboardActiveSection(next);
      return;
    }

    const openBtn = e.target.closest?.("[data-dashboard-open]");
    if (openBtn && root.contains(openBtn)) {
      e.preventDefault();
      const tab = openBtn.dataset.dashboardOpen;
      if (tab) activate(tab);
      return;
    }

    const currencyBtn = e.target.closest?.("[data-dashboard-section-currency]");
    if (currencyBtn && root.contains(currencyBtn)) {
      e.preventDefault();
      const section = String(currencyBtn.dataset.dashboardSection || getDashboardActiveSection()).trim();
      const next = String(currencyBtn.dataset.dashboardSectionCurrency || "").trim();
      if (!section || !next) return;
      if (dashboardSectionCurrency[section] === next) return;
      dashboardSectionCurrency[section] = next;
      syncDashboardCurrencyChips(currencyBtn.parentElement, next);
      refreshDashboardSection(section, { soft: true, currencyHint: next });
    }
  });
}

function renderDetailedDashboard(options = {}){
  const root = document.getElementById("dashboardRoot");
  if (!root) return;
  ensureDashboardLayoutListener();
  const scrollY = options.preserveScroll ? window.scrollY : null;
  destroyDashboardCharts();
  const wasHydrated = root.classList.contains("is-hydrated");
  const mobile = isDashboardMobileLayout();
  const allowedSections = getAllowedDashboardSections();
  root.classList.toggle("is-mobile-layout", mobile);
  root.classList.toggle("is-desktop-layout", !mobile);

  if (!allowedSections.length) {
    root.innerHTML = `<div class="dashboard-empty">No dashboard sections are enabled for your account.</div>`;
    root.classList.add("is-hydrated");
    if (scrollY != null) requestAnimationFrame(() => window.scrollTo(0, scrollY));
    return;
  }

  if (mobile) {
    const section = getDashboardActiveSection();
    const payload = loadDashboardSectionPayload(section);
    const { currency, data, loading } = payload;
    root.innerHTML = `
      ${dashboardSectionSwitcherHtml(section)}
      <div class="dashboard-dynamic" data-dashboard-dynamic>
        ${dashboardHeroHtml(section, currency, data, { loading: loading === true })}
        <div class="dashboard-grid" data-dashboard-section-host>
          ${dashboardSectionBlockHtml(section, currency, data, { mobile: true, forceWide: true, loading: loading === true })}
        </div>
      </div>
    `;
    if (wasHydrated) root.classList.add("is-hydrated");
    delete root.dataset.dashboardBound;
    bindDashboardSectionInteractions(root);
    if (data) paintDashboardSectionCharts(section, data);
  } else {
    const payloads = {};
    allowedSections.forEach(opt => {
      payloads[opt.id] = loadDashboardSectionPayload(opt.id);
    });
    root.innerHTML = `
      <div class="dashboard-dynamic" data-dashboard-dynamic>
        ${dashboardDesktopHeroHtml(payloads, allowedSections)}
        <div class="dashboard-grid" data-dashboard-section-host>
          ${allowedSections.map(opt => dashboardSectionBlockHtml(opt.id, payloads[opt.id].currency, payloads[opt.id].data, { loading: payloads[opt.id].loading === true })).join("")}
        </div>
      </div>
    `;
    if (wasHydrated) root.classList.add("is-hydrated");
    delete root.dataset.dashboardBound;
    bindDashboardSectionInteractions(root);
    allowedSections.forEach(opt => {
      if (payloads[opt.id].data) paintDashboardSectionCharts(opt.id, payloads[opt.id].data);
    });
  }

  root.classList.add("is-hydrated");
  try { window.bindDashboardReorder?.(root); } catch (_) {}
  if (scrollY != null) {
    requestAnimationFrame(() => window.scrollTo(0, scrollY));
  }
}

function renderInstallmentDetailsOverlay(){
  const data = buildInstallmentDetailsPayload();
  const m = data.metrics;
  const metricsHtml = [
    sectionDetailsMetricHtml("Plans", escapeHtml(String(m.plans)), "primary"),
    sectionDetailsMetricHtml("Active", escapeHtml(String(m.active)), "success"),
    sectionDetailsMetricHtml("Overdue", escapeHtml(String(m.overdue)), m.overdue ? "danger" : ""),
    sectionDetailsMetricHtml("Completed", escapeHtml(String(m.completed))),
    sectionDetailsMetricHtml("Principal", escapeHtml(m.principal)),
    sectionDetailsMetricHtml("Paid", escapeHtml(m.paid), "success"),
    sectionDetailsMetricHtml("Remaining", escapeHtml(m.remaining), "warning"),
    sectionDetailsMetricHtml("Progress", escapeHtml(`${m.progressPct}%`), "primary")
  ].join("");

  els.sectionDetailsBody.innerHTML = `
    <p class="section-details-note">Uses all installment plans (not list filters). Progress and overdue counts come from live schedules and payments.</p>
    <div class="section-details-metrics">${metricsHtml}</div>
    <div class="section-details-charts">
      <div class="section-details-chart-card">
        <h4>Status breakdown</h4>
        <div class="section-details-chart-wrap"><canvas id="sectionDetailsChart1"></canvas></div>
      </div>
      <div class="section-details-chart-card">
        <h4>Overall progress</h4>
        <div class="section-details-chart-wrap"><canvas id="sectionDetailsChart2"></canvas></div>
      </div>
      <div class="section-details-chart-card is-wide">
        <h4>Payments over time</h4>
        <div class="section-details-chart-wrap"><canvas id="sectionDetailsChart3"></canvas></div>
      </div>
    </div>
  `;

  if (!data.plans.length) {
    els.sectionDetailsBody.insertAdjacentHTML("beforeend", `<div class="section-details-empty">No installment plans yet.</div>`);
  }

  const { colors, options } = sectionDetailsChartDefaults();
  const statusLabels = ["Open", "Partial", "Overdue", "Closed"];
  const statusValues = statusLabels.map(label => Number(data.statusCounts[label] || 0));
  createSectionDetailsChart(document.getElementById("sectionDetailsChart1"), {
    type: "doughnut",
    data: {
      labels: statusLabels,
      datasets: [sectionDetailsDoughnutDataset(statusValues, [colors.primary, colors.warning, colors.danger, colors.success])]
    },
    options: sectionDetailsDoughnutOptions(options, "64%")
  });

  createSectionDetailsChart(document.getElementById("sectionDetailsChart2"), {
    type: "doughnut",
    data: {
      labels: ["Paid", "Remaining"],
      datasets: [sectionDetailsDoughnutDataset(
        [Math.max(data.paidSum, 0), Math.max(data.remainingSum, 0)],
        [colors.success, "rgba(208,213,221,.75)"]
      )]
    },
    options: sectionDetailsDoughnutOptions(options, "68%")
  });

  const months = sectionDetailsSortedMonthKeys(data.monthMap.keys());
  createSectionDetailsChart(document.getElementById("sectionDetailsChart3"), {
    type: "line",
    data: {
      labels: months.length ? months.map(sectionDetailsMonthLabel) : ["—"],
      datasets: [
        sectionDetailsLineDataset(
          "Payments",
          months.map(key => Number(data.monthMap.get(key) || 0)),
          colors.primary
        )
      ]
    },
    options: {
      ...options,
      plugins: { ...options.plugins, legend: { display: false } }
    }
  });
}

function isWalletTransferTopup(row){
  return /Transfer from\s+/i.test(String(row?.notes || ""));
}

function isWalletTransferSpend(row){
  return expenseMetaFromNotes(row?.notes).expenseType === "Transfer";
}

function buildWalletDetailsPayload(groupId, serverChart = null){
  const accounts = getExpenseAccounts({ applyUiFilters: false });
  const account = accounts.find(a => a.group_id === groupId);
  if (!account) return null;

  const currency = account.currency || "";
  const isBtcLive = currency === "BTC";

  if (serverChart && serverChart.ok && Array.isArray(serverChart.months)) {
    const chartCurrency = serverChart.currency || currency;
    const monthMap = new Map();
    serverChart.months.forEach(row => {
      const key = String(row?.month || "").trim();
      if (!key) return;
      monthMap.set(key, {
        topup: Number(row?.topup || 0),
        spend: Number(row?.spend || 0),
        transferIn: Number(row?.transfer_in || 0),
        transferOut: Number(row?.transfer_out || 0)
      });
    });
    const monthKeys = sectionDetailsSortedMonthKeys(monthMap.keys());
    const monthEndBalance = [];
    let monthRunning = 0;
    monthKeys.forEach(key => {
      const row = monthMap.get(key) || { topup: 0, spend: 0, transferIn: 0, transferOut: 0 };
      monthRunning += Number(row.topup || 0) + Number(row.transferIn || 0) - Number(row.spend || 0) - Number(row.transferOut || 0);
      monthEndBalance.push(monthRunning);
    });
    return {
      account,
      currency: chartCurrency,
      isBtcLive: chartCurrency === "BTC",
      metrics: {
        balance: Number(serverChart.balance || 0),
        toppedUp: Number(serverChart.topupTotal || 0),
        spent: Number(serverChart.spendTotal || 0),
        pureTopup: Number(serverChart.pureTopupTotal || 0),
        pureSpend: Number(serverChart.pureSpendTotal || 0),
        transferIn: Number(serverChart.transferInTotal || 0),
        transferOut: Number(serverChart.transferOutTotal || 0),
        status: Number(serverChart.balance || 0) > 0 ? "Open" : "Closed",
        accountType: serverChart.accountType || account.accountType || "",
        topupCount: Math.max(0, Number(serverChart.topupCount || 0)),
        spendCount: Math.max(0, Number(serverChart.spendCount || 0)),
        transferCount: 0
      },
      monthMap,
      monthKeys,
      monthEndBalance,
      balancePoints: [],
      recent: [],
      composition: {
        topup: Math.max(Number(serverChart.pureTopupTotal || 0), 0),
        spend: Math.max(Number(serverChart.pureSpendTotal || 0), 0),
        transferIn: Math.max(Number(serverChart.transferInTotal || 0), 0),
        transferOut: Math.max(Number(serverChart.transferOutTotal || 0), 0)
      }
    };
  }

  const opening = Number(account.openingBalance || 0);
  const topups = account.topups || [];
  const spends = account.spends || [];

  let pureTopup = opening;
  let transferIn = 0;
  let pureSpend = 0;
  let transferOut = 0;
  const monthMap = new Map();
  const bumpMonth = (key, field, amount) => {
    if (!key || !(Number(amount) > 0)) return;
    if (!monthMap.has(key)) monthMap.set(key, { topup: 0, spend: 0, transferIn: 0, transferOut: 0 });
    monthMap.get(key)[field] += Number(amount) || 0;
  };

  const flowEvents = [];
  if (opening > 0) {
    const openDate = account.principal?.loan_date || account.loan_date || "";
    flowEvents.push({
      date: openDate,
      stamp: dateStamp(openDate),
      kind: "opening",
      label: "Opening balance",
      amount: opening,
      delta: opening,
      note: cleanExpenseNote(account.principal?.notes)
    });
    bumpMonth(sectionDetailsMonthKey(openDate), "topup", opening);
  }

  topups.forEach(row => {
    const amount = Number(row.action_amount || 0);
    const isTransfer = isWalletTransferTopup(row);
    if (isTransfer) transferIn += amount;
    else pureTopup += amount;
    bumpMonth(sectionDetailsMonthKey(row.action_date), isTransfer ? "transferIn" : "topup", amount);
    flowEvents.push({
      date: row.action_date,
      stamp: dateStamp(row.action_date),
      kind: isTransfer ? "transfer-in" : "topup",
      label: isTransfer ? "Transfer in" : (isBtcLive ? "Received" : "Top-up"),
      amount,
      delta: amount,
      note: cleanExpenseNote(row.notes)
    });
  });

  spends.forEach(row => {
    const amount = Number(row.action_amount || 0);
    const isTransfer = isWalletTransferSpend(row);
    if (isTransfer) transferOut += amount;
    else pureSpend += amount;
    bumpMonth(sectionDetailsMonthKey(row.action_date), isTransfer ? "transferOut" : "spend", amount);
    const item = expenseMetaFromNotes(row.notes).itemName;
    flowEvents.push({
      date: row.action_date,
      stamp: dateStamp(row.action_date),
      kind: isTransfer ? "transfer-out" : "spend",
      label: isTransfer ? "Transfer out" : (item || (isBtcLive ? "Sent" : "Expense")),
      amount,
      delta: -amount,
      note: cleanExpenseNote(row.notes)
    });
  });

  flowEvents.sort((a, b) => (a.stamp - b.stamp) || String(a.kind).localeCompare(String(b.kind)));
  let running = 0;
  const balancePoints = [];
  flowEvents.forEach(ev => {
    running += Number(ev.delta || 0);
    balancePoints.push({
      date: ev.date,
      label: displayDate(ev.date),
      balance: running,
      kind: ev.kind
    });
  });

  const monthKeys = sectionDetailsSortedMonthKeys(monthMap.keys());
  const monthEndBalance = [];
  let monthRunning = 0;
  monthKeys.forEach(key => {
    const row = monthMap.get(key) || { topup: 0, spend: 0, transferIn: 0, transferOut: 0 };
    monthRunning += Number(row.topup || 0) + Number(row.transferIn || 0) - Number(row.spend || 0) - Number(row.transferOut || 0);
    monthEndBalance.push(monthRunning);
  });

  const recent = flowEvents
    .slice()
    .sort((a, b) => (b.stamp - a.stamp) || String(b.kind).localeCompare(String(a.kind)))
    .slice(0, 8);

  const totalTopup = opening + Number(account.addedMoney || 0);
  const totalSpend = Number(account.spentMoney || 0);

  return {
    account,
    currency,
    isBtcLive,
    metrics: {
      balance: Number(account.balance || 0),
      toppedUp: totalTopup,
      spent: totalSpend,
      pureTopup,
      pureSpend,
      transferIn,
      transferOut,
      status: account.status || (Number(account.balance || 0) > 0 ? "Open" : "Closed"),
      accountType: account.accountType || "",
      topupCount: topups.length + (opening > 0 ? 1 : 0),
      spendCount: spends.length,
      transferCount: flowEvents.filter(ev => ev.kind === "transfer-in" || ev.kind === "transfer-out").length
    },
    monthMap,
    monthKeys,
    monthEndBalance,
    balancePoints,
    recent,
    composition: {
      topup: Math.max(pureTopup, 0),
      spend: Math.max(pureSpend, 0),
      transferIn: Math.max(transferIn, 0),
      transferOut: Math.max(transferOut, 0)
    }
  };
}

function walletDetailsActivityHtml(data){
  if (!data.recent.length) {
    return `<div class="section-details-empty">No wallet activity yet.</div>`;
  }
  const currency = data.currency;
  const rows = data.recent.map(ev => {
    const tone = ev.delta >= 0 ? "is-in" : "is-out";
    const sign = ev.delta >= 0 ? "+" : "−";
    return `
      <div class="section-details-activity-row ${tone}">
        <div class="section-details-activity-main">
          <strong>${escapeHtml(ev.label)}</strong>
          <span>${escapeHtml(displayDate(ev.date))} · ${escapeHtml(ev.note || "—")}</span>
        </div>
        <div class="section-details-activity-amt">${sign}${money(Math.abs(ev.amount), currency)}</div>
      </div>
    `;
  }).join("");
  return `<div class="section-details-activity">${rows}</div>`;
}

function renderWalletDetailsOverlay(groupId, serverChart = null){
  const data = buildWalletDetailsPayload(groupId, serverChart);
  if (!data || !els.sectionDetailsBody) {
    if (els.sectionDetailsBody) {
      els.sectionDetailsBody.innerHTML = `<div class="section-details-empty">Wallet not found.</div>`;
    }
    return;
  }

  const m = data.metrics;
  const cur = data.currency;
  const inLabel = data.isBtcLive ? "Received" : "Topped up";
  const outLabel = data.isBtcLive ? "Sent" : "Spent";
  const metricsHtml = [
    sectionDetailsMetricHtml("Balance", money(m.balance, cur), "success"),
    sectionDetailsMetricHtml(inLabel, money(m.toppedUp, cur), "primary"),
    sectionDetailsMetricHtml(outLabel, money(m.spent, cur), "warning"),
    sectionDetailsMetricHtml("Transfers in", money(m.transferIn, cur), "success"),
    sectionDetailsMetricHtml("Transfers out", money(m.transferOut, cur), "danger"),
    sectionDetailsMetricHtml("Status", escapeHtml(m.status), m.status === "Open" ? "success" : ""),
    sectionDetailsMetricHtml("Currency", escapeHtml(cur || "—")),
    sectionDetailsMetricHtml("Type", escapeHtml(m.accountType || "—")),
    sectionDetailsMetricHtml("Movements", escapeHtml(String(m.topupCount + m.spendCount)))
  ].join("");

  // Expenses v2 (2026-11-12): wallet hero with balance, totals, spent meter and quick actions.
  const accent = typeof walletAccentColor === "function" ? walletAccentColor(groupId, data.account?.person_name || "") : "var(--primary)";
  const inTotal = Number(m.toppedUp || 0);
  const spentPct = inTotal > 0 ? Math.max(0, Math.min(100, (Number(m.spent || 0) / inTotal) * 100)) : 0;
  const gid = escapeHtml(String(groupId || ""));
  const quick = data.isBtcLive ? "" : `
      <div class="wd-quick">
        <button type="button" class="wd-q wd-q--in" data-wd-act="topup"><i class="fa-solid fa-arrow-down" aria-hidden="true"></i>Receive</button>
        <button type="button" class="wd-q wd-q--out" data-wd-act="expense"><i class="fa-solid fa-arrow-up" aria-hidden="true"></i>Spend</button>
        <button type="button" class="wd-q wd-q--move" data-wd-act="transfer"><i class="fa-solid fa-right-left" aria-hidden="true"></i>Transfer</button>
        <button type="button" class="wd-q wd-q--icon" data-wd-act="pdf" title="Download PDF" aria-label="Download PDF"><i class="fa-solid fa-file-pdf" aria-hidden="true"></i></button>
      </div>`;
  const kpi = (label, value, tone = "") => `<div class="wd-kpi${tone ? ` is-${tone}` : ""}"><small>${escapeHtml(label)}</small><strong>${value}</strong></div>`;
  els.sectionDetailsBody.innerHTML = `
    <section class="wd-hero" style="--wallet-accent:${accent}">
      <div class="wd-balance">
        <small>Available</small>
        <strong class="${Number(m.balance || 0) <= 0 ? "is-low" : ""}">${money(m.balance, cur)}</strong>
        <span class="wd-chip${m.status === "Open" ? " is-open" : ""}">${escapeHtml(m.status || "")}</span>
      </div>
      <div class="ev2-meter" style="--p:${spentPct.toFixed(1)}%;--wallet-accent:${accent}" role="img" aria-label="${Math.round(spentPct)}% spent"><i></i></div>
      <div class="wd-kpis">
        ${kpi(inLabel, money(m.toppedUp, cur), "in")}
        ${kpi(outLabel, money(m.spent, cur), "out")}
        ${kpi("Transfers in", money(m.transferIn, cur))}
        ${kpi("Transfers out", money(m.transferOut, cur))}
        ${kpi("Movements", escapeHtml(String(m.topupCount + m.spendCount)))}
      </div>
      ${quick}
    </section>
    <div class="section-details-metrics wd-legacy-metrics" hidden>${metricsHtml}</div>
    <div class="section-details-charts">
      <div class="section-details-chart-card">
        <h4>Money mix</h4>
        <div class="section-details-chart-wrap"><canvas id="walletDetailsChart1"></canvas></div>
      </div>
      <div class="section-details-chart-card">
        <h4>Inflows vs outflows</h4>
        <div class="section-details-chart-wrap"><canvas id="walletDetailsChart2"></canvas></div>
      </div>
      <div class="section-details-chart-card is-wide">
        <h4>Balance over time</h4>
        <div class="section-details-chart-wrap"><canvas id="walletDetailsChart3"></canvas></div>
      </div>
    </div>
  `;

  els.sectionDetailsBody.querySelector(".wd-quick")?.addEventListener("click", e => {
    const act = e.target.closest("[data-wd-act]")?.dataset.wdAct;
    if (!act) return;
    const name = data.account?.person_name || "Wallet";
    if (act === "pdf") { if (typeof downloadExpenseAccountPDF === "function") downloadExpenseAccountPDF(String(groupId)); return; }
    if (typeof closeModal === "function") closeModal("sectionDetailsModal");
    if (act === "transfer") { if (typeof openTransferModal === "function") openTransferModal(String(groupId), name, cur); }
    else if (typeof openExpenseModal === "function") openExpenseModal(act, String(groupId));
  });

  // Defer Chart.js work so metrics + activity paint on this click frame.
  const chartToken = String(groupId || "");
  requestAnimationFrame(() => {
    if (!els.sectionDetailsModal || els.sectionDetailsModal.classList.contains("hide")) return;
    if (els.sectionDetailsModal.dataset.walletDetailsId !== chartToken) return;
    if (!sectionDetailsEnsureChartLib()) return;

    const { colors, options } = sectionDetailsChartDefaults();
    const mixLabels = data.isBtcLive
      ? ["Received", "Sent", "Transfers in", "Transfers out"]
      : ["Top-ups", "Spending", "Transfers in", "Transfers out"];
    const mixValues = [
      data.composition.topup,
      data.composition.spend,
      data.composition.transferIn,
      data.composition.transferOut
    ];
    const mixTotal = mixValues.reduce((sum, n) => sum + Number(n || 0), 0);
    createSectionDetailsChart(document.getElementById("walletDetailsChart1"), {
      type: "doughnut",
      data: {
        labels: mixTotal > 0 ? mixLabels : ["No activity"],
        datasets: [
          sectionDetailsDoughnutDataset(
            mixTotal > 0 ? mixValues : [1],
            mixTotal > 0
              ? [colors.primary, colors.warning, colors.success, colors.danger]
              : ["rgba(208,213,221,.55)"]
          )
        ]
      },
      options: sectionDetailsDoughnutOptions(options, "60%")
    });

    const months = data.monthKeys;
    createSectionDetailsChart(document.getElementById("walletDetailsChart2"), {
      type: "bar",
      data: {
        labels: months.length ? months.map(sectionDetailsMonthLabel) : ["—"],
        datasets: [
          sectionDetailsCandleBarDataset(
            data.isBtcLive ? "Received" : "Top-ups",
            months.map(key => Number(data.monthMap.get(key)?.topup || 0)),
            colors.primary,
            { maxBarThickness: 10 }
          ),
          sectionDetailsCandleBarDataset(
            "Transfers in",
            months.map(key => Number(data.monthMap.get(key)?.transferIn || 0)),
            colors.success,
            { maxBarThickness: 10 }
          ),
          sectionDetailsCandleBarDataset(
            data.isBtcLive ? "Sent" : "Spent",
            months.map(key => Number(data.monthMap.get(key)?.spend || 0)),
            colors.warning,
            { maxBarThickness: 10 }
          ),
          sectionDetailsCandleBarDataset(
            "Transfers out",
            months.map(key => Number(data.monthMap.get(key)?.transferOut || 0)),
            colors.danger,
            { maxBarThickness: 10 }
          )
        ]
      },
      options
    });

    const balanceLabels = months.length
      ? months.map(sectionDetailsMonthLabel)
      : (data.balancePoints.length ? data.balancePoints.map(p => p.label) : ["—"]);
    const balanceValues = months.length
      ? data.monthEndBalance
      : (data.balancePoints.length ? data.balancePoints.map(p => p.balance) : [Number(m.balance || 0)]);

    createSectionDetailsChart(document.getElementById("walletDetailsChart3"), {
      type: "line",
      data: {
        labels: balanceLabels,
        datasets: [
          sectionDetailsLineDataset("Balance", balanceValues, colors.primary)
        ]
      },
      options: {
        ...options,
        scales: {
          ...options.scales,
          y: {
            ...options.scales.y,
            beginAtZero: false
          }
        }
      }
    });
  });
}

const WALLET_DETAILS_TRANSACTION_PAGE_SIZE = 8;
let walletDetailsTransactionRequestSeq = 0;

function walletTransactionCleanNote(row){
  const raw = String(row?.notes || "");
  if (!raw) return "";
  if (typeof cleanExpenseNote === "function") {
    const cleaned = cleanExpenseNote(raw);
    return cleaned === "—" ? "" : cleaned;
  }
  return raw
    .replace(/\[(?:EXPENSE_ACCOUNT|AI_CREATED)\]/gi, "")
    .replace(/\[(?:ATYPE|ETYPE|ITEM|XTYPE|BADDR|BNET|CLOGO|VATP|VATR|VATM|VATA|NET|GROSS|WSORT|XDET|ADET):[^\]]*\]/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function walletTransactionMeta(row){
  const rowType = String(row?.row_type || "").toUpperCase();
  const note = walletTransactionCleanNote(row);
  let parsed = {};
  try { parsed = typeof expenseMetaFromNotes === "function" ? expenseMetaFromNotes(row?.notes || "") : {}; } catch (_) {}
  const expenseType = String(row?.expense_type || parsed?.expenseType || "").trim();
  const transfer = expenseType.toLowerCase() === "transfer" || /\btransfer\s+(?:from|to)\b/i.test(note);
  const inbound = rowType === "TOPUP";
  const itemName = String(row?.item_name || parsed?.itemName || "").trim();
  const label = transfer
    ? "Wallet transfer"
    : inbound
      ? "Money added"
      : (itemName || expenseType || "Expense");
  const typeLabel = transfer ? (inbound ? "Transfer received" : "Transfer sent") : (inbound ? "Top-up" : (expenseType || "Expense"));
  const id = String(row?.id || "");
  const reference = String(row?.public_reference || "").trim() || (id ? `TX-${id.replace(/-/g, "").slice(0, 10).toUpperCase()}` : "");
  return { inbound, transfer, label, typeLabel, note, reference };
}

function walletTransactionRowsHtml(items){
  if (!items.length) return `<div class="wallet-transactions-empty"><i class="fa-regular fa-folder-open"></i><strong>No transactions found</strong><span>This wallet has no transaction records on this page.</span></div>`;
  return `<div class="wallet-transactions-list">${items.map(row => {
    const meta = walletTransactionMeta(row);
    const amount = Math.abs(Number(row?.amount || 0));
    const currency = String(row?.currency || "");
    const sign = meta.inbound ? "+" : "−";
    const tone = meta.inbound ? "is-in" : "is-out";
    const date = row?.activity_date ? displayDate(row.activity_date) : "—";
    return `<article class="wallet-transaction-row ${tone}">
      <div class="wallet-transaction-icon"><i class="fa-solid ${meta.transfer ? "fa-arrow-right-arrow-left" : meta.inbound ? "fa-arrow-down" : "fa-receipt"}"></i></div>
      <div class="wallet-transaction-main">
        <div class="wallet-transaction-title"><strong>${escapeHtml(meta.label)}</strong><span>${escapeHtml(meta.typeLabel)}</span>${window.TriplemAttachments ? TriplemAttachments.iconHtml(String(row?.row_type || "").toUpperCase() === "TOPUP" ? "topup" : "expense", row?.id) : ""}</div>
        <div class="wallet-transaction-meta"><span><i class="fa-regular fa-calendar"></i>${escapeHtml(date)}</span>${meta.reference ? `<span><i class="fa-solid fa-hashtag"></i>${escapeHtml(meta.reference)}</span>` : ""}</div>
        ${meta.note ? `<p>${escapeHtml(meta.note)}</p>` : ""}
      </div>
      <div class="wallet-transaction-amount ${tone}">${sign}${money(amount, currency)}</div>
    </article>`;
  }).join("")}</div>`;
}

function walletTransactionPageNumbers(currentPage, totalPages){
  const total = Math.max(1, Number(totalPages) || 1);
  const current = Math.max(1, Math.min(total, Number(currentPage) || 1));
  if (total <= 5) return Array.from({ length: total }, (_, index) => index + 1);
  const wanted = new Set([1, 2, 3, current - 1, current, current + 1, total]);
  return Array.from(wanted).filter(page => page >= 1 && page <= total).sort((a, b) => a - b);
}

function walletTransactionPaginationHtml(currentPage, totalPages, hasMore){
  const current = Math.max(1, Number(currentPage) || 1);
  const total = Math.max(current, Number(totalPages) || (hasMore ? current + 1 : current));
  const pages = walletTransactionPageNumbers(current, total);
  let previous = 0;
  const numbered = pages.map(page => {
    const gap = previous && page - previous > 1 ? `<span class="wallet-transaction-page-gap">…</span>` : "";
    previous = page;
    return `${gap}<button type="button" class="wallet-transaction-page-number${page === current ? " is-active" : ""}" data-wallet-transaction-page="${page}" ${page === current ? 'aria-current="page"' : ""}>${page}</button>`;
  }).join("");
  return `<nav class="wallet-transactions-pagination" aria-label="Wallet transaction pages">
    <button type="button" class="wallet-transaction-page-nav" data-wallet-transaction-page="${Math.max(1,current-1)}"${current <= 1 ? " disabled" : ""}><i class="fa-solid fa-chevron-left"></i><span>Prev</span></button>
    <div class="wallet-transaction-page-numbers">${numbered}</div>
    <button type="button" class="wallet-transaction-page-nav" data-wallet-transaction-page="${current+1}"${current >= total && !hasMore ? " disabled" : ""}><span>Next</span><i class="fa-solid fa-chevron-right"></i></button>
  </nav>`;
}

function renderWalletDetailsActions(groupId, mode = "overview"){
  const host = els.sectionDetailsActions;
  if (!host) return;
  const accountButton = typeof openExpenseAccountDetailsOverlay === "function"
    ? `<button type="button" class="btn ghost tiny wallet-account-details-btn" data-wallet-account-details="${escapeHtml(groupId)}"><i class="fa-solid fa-address-card"></i><span>Account Details</span></button>`
    : "";
  const viewButton = mode === "transactions"
    ? `<button type="button" class="btn ghost tiny wallet-transactions-btn is-active" data-wallet-overview="${escapeHtml(groupId)}"><i class="fa-solid fa-chart-line"></i><span>Overview</span></button>`
    : `<button type="button" class="btn ghost tiny wallet-transactions-btn" data-wallet-transactions="${escapeHtml(groupId)}"><i class="fa-solid fa-list-ul"></i><span>Transactions</span></button>`;
  host.innerHTML = accountButton + viewButton;
  host.classList.toggle("hide", !host.innerHTML);
  host.querySelector("[data-wallet-account-details]")?.addEventListener("click", () => openExpenseAccountDetailsOverlay(groupId));
  host.querySelector("[data-wallet-transactions]")?.addEventListener("click", () => renderWalletTransactionsPage(groupId, 1));
  host.querySelector("[data-wallet-overview]")?.addEventListener("click", () => openWalletDetailsOverlay(groupId));
}

async function renderWalletTransactionsPage(groupId, page = 1){
  if (!els.sectionDetailsModal || !els.sectionDetailsBody) return;
  const id = String(groupId || "").trim();
  const requestedPage = Math.max(1, Number(page) || 1);
  if (!id || els.sectionDetailsModal.dataset.walletDetailsId !== id) return;
  const requestSeq = ++walletDetailsTransactionRequestSeq;
  destroySectionDetailsCharts();
  els.sectionDetailsModal.dataset.walletView = "transactions";
  renderWalletDetailsActions(id, "transactions");
  if (els.sectionDetailsDesc) els.sectionDetailsDesc.textContent = "Transactions";
  els.sectionDetailsBody.innerHTML = `<div class="wallet-transactions-loading" role="status" aria-live="polite"><span class="wallet-transactions-spinner"></span><strong>Loading transactions…</strong><small>Requesting page ${requestedPage} from your wallet records.</small></div>`;

  try {
    if (typeof fetchExpenseActivityRpc !== "function") throw new Error("Wallet transaction service is unavailable.");
    const result = await fetchExpenseActivityRpc({
      from: null,
      to: null,
      search: "",
      groupId: id,
      limit: WALLET_DETAILS_TRANSACTION_PAGE_SIZE,
      offset: (requestedPage - 1) * WALLET_DETAILS_TRANSACTION_PAGE_SIZE
    });
    if (requestSeq !== walletDetailsTransactionRequestSeq) return;
    if (!els.sectionDetailsModal || els.sectionDetailsModal.classList.contains("hide")) return;
    if (els.sectionDetailsModal.dataset.walletDetailsId !== id || els.sectionDetailsModal.dataset.walletView !== "transactions") return;
    const items = Array.isArray(result?.items) ? result.items : [];
    const total = Math.max(0, Number(result?.total) || 0);
    const totalPages = Math.max(1, Number(result?.totalPages) || (result?.hasMore ? requestedPage + 1 : requestedPage));
    const rangeStart = items.length ? ((requestedPage - 1) * WALLET_DETAILS_TRANSACTION_PAGE_SIZE) + 1 : 0;
    const rangeEnd = items.length ? rangeStart + items.length - 1 : 0;
    const countText = total
      ? `${rangeStart}–${rangeEnd} of ${total}`
      : (items.length ? `${rangeStart}–${rangeEnd}${result?.hasMore ? " · more available" : ""}` : "0 transactions");
    els.sectionDetailsBody.innerHTML = `<section class="wallet-transactions-view">
      <header class="wallet-transactions-head"><div><span>Wallet activity</span><strong>${escapeHtml(countText)}</strong></div></header>
      ${walletTransactionRowsHtml(items)}
      ${walletTransactionPaginationHtml(requestedPage, totalPages, result?.hasMore === true)}
    </section>`;
    els.sectionDetailsBody.querySelectorAll("[data-wallet-transaction-page]").forEach(button => {
      button.addEventListener("click", () => {
        if (button.disabled) return;
        const nextPage = Math.max(1, Number(button.dataset.walletTransactionPage) || 1);
        if (nextPage !== requestedPage) renderWalletTransactionsPage(id, nextPage);
      });
    });
  } catch (error) {
    if (requestSeq !== walletDetailsTransactionRequestSeq) return;
    els.sectionDetailsBody.innerHTML = `<div class="wallet-transactions-empty is-error"><i class="fa-solid fa-triangle-exclamation"></i><strong>Transactions could not be loaded</strong><span>${escapeHtml(error?.message || "Please try again.")}</span><button type="button" class="btn ghost tiny" data-wallet-transactions-retry>Retry</button></div>`;
    els.sectionDetailsBody.querySelector("[data-wallet-transactions-retry]")?.addEventListener("click", () => renderWalletTransactionsPage(id, requestedPage));
  }
}

async function openWalletDetailsOverlay(groupId){
  if (!els.sectionDetailsModal || !els.sectionDetailsBody) return;
  const id = String(groupId || "").trim();
  if (!id) return;

  destroySectionDetailsCharts();
  clearSectionDetailsActions();
  walletDetailsTransactionRequestSeq += 1;

  const paintWalletDetails = (serverChart = null) => {
    destroySectionDetailsCharts();
    invalidateExpenseAccountsSyncCache();
    const account = getExpenseAccounts({ applyUiFilters: false }).find(a => a.group_id === id);
    if (!account) {
      if (els.sectionDetailsTitle) els.sectionDetailsTitle.textContent = "Wallet details";
      if (els.sectionDetailsDesc) els.sectionDetailsDesc.textContent = "Wallet not found.";
      els.sectionDetailsBody.innerHTML = `<div class="section-details-empty">Wallet not found.</div>`;
      return false;
    }
    els.sectionDetailsModal.dataset.walletView = "overview";
    const name = account.person_name || "Wallet";
    if (els.sectionDetailsTitle) {
      els.sectionDetailsTitle.innerHTML = `${getWalletIconHtml(name, 22, account.customLogoUrl || "")}<span class="section-details-title-text">${escapeHtml(name)}</span>`;
    }
    if (els.sectionDetailsDesc) {
      const typeBit = account.accountType ? `${account.accountType} · ` : "";
      els.sectionDetailsDesc.innerHTML = `${escapeHtml(typeBit)}${escapeHtml(account.currency || "—")}`;
    }
    renderWalletDetailsActions(id, "overview");
    if (!sectionDetailsEnsureChartLib()) {
      // Charts load with the page (bundled since 2026-11-12); if not ready yet, wait and paint.
      els.sectionDetailsBody.innerHTML = `<div class="section-details-empty ev2-wait"><i class="fa-solid fa-circle-notch fa-spin" aria-hidden="true"></i></div>`;
      ensureChartLibLoaded().then(ok => {
        if (!ok || !els.sectionDetailsModal || els.sectionDetailsModal.classList.contains("hide")) return;
        if (els.sectionDetailsModal.dataset.walletDetailsId !== id || els.sectionDetailsModal.dataset.walletView !== "overview") return;
        paintWalletDetails(serverChart);
      });
      return true;
    }
    renderWalletDetailsOverlay(id, serverChart);
    return true;
  };


  // Open the overlay immediately — never block the click on a network round-trip.
  els.sectionDetailsModal.dataset.detailsKind = "wallet";
  els.sectionDetailsModal.dataset.detailsId = id;
  els.sectionDetailsModal.dataset.walletDetailsId = id;
  paintWalletDetails();
  els.sectionDetailsModal.classList.remove("hide");
  els.sectionDetailsModal.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";

  // Complete chart history is loaded as compact monthly aggregates only. Raw
  // transaction rows are never hydrated here; the Transactions view fetches
  // exactly eight records only after the user explicitly opens it.
  if (isExpenseLazyMode() && typeof fetchExpenseWalletChartRpc === "function") {
    fetchExpenseWalletChartRpc(id)
      .then(chartData => {
        if (!els.sectionDetailsModal || els.sectionDetailsModal.classList.contains("hide")) return;
        if (els.sectionDetailsModal.dataset.walletDetailsId !== id) return;
        if (els.sectionDetailsModal.dataset.walletView === "transactions") return;
        paintWalletDetails(chartData);
      })
      .catch(err => {
        console.warn("Wallet chart aggregate load failed:", err);
        if (els.sectionDetailsDesc && els.sectionDetailsModal?.dataset.walletView === "overview") {
          els.sectionDetailsDesc.textContent = "Wallet overview · compact chart totals unavailable";
        }
      });
  }
}

function inventoryItemStockStatus(group){
  if (Number(group.remainingQty || 0) <= 0.00000001) return { label: "Sold", tone: "" };
  if (isInventoryLowStockGroup(group)) return { label: "Low stock", tone: "warning" };
  return { label: "In stock", tone: "success" };
}

function buildInventoryItemDetailsPayload(groupId){
  const group = getGoodsGroups({ applyUiFilters: false }).find(g => g.group_id === groupId);
  if (!group) return null;

  const currency = group.currency || "";
  const category = group.itemCategory;
  const principalMeta = goodsMetaFromNotes(group.principal?.notes);
  const restockQty = (group.purchaseActions || []).reduce(
    (sum, row) => sum + normalizeStoredInventoryQty(goodsMetaFromNotes(row.notes).boughtQty, category, 0),
    0
  );
  const openQty = Math.max(Number(group.boughtQty || 0) - restockQty, 0);
  const events = [];

  if (group.principal) {
    events.push({
      date: group.principal.loan_date,
      stamp: dateStamp(group.principal.loan_date),
      kind: "purchase",
      label: "Opening purchase",
      qty: openQty,
      amount: Number(group.principal.principal_amount || 0),
      note: group.itemDescription || cleanGoodsDisplayNote(group.principal.notes) || "Opening stock"
    });
  }
  (group.purchaseActions || []).forEach(row => {
    const meta = goodsMetaFromNotes(row.notes);
    events.push({
      date: row.action_date,
      stamp: dateStamp(row.action_date),
      kind: "purchase",
      label: "Restock",
      qty: normalizeStoredInventoryQty(meta.boughtQty, category, 0),
      amount: Number(row.action_amount || 0),
      note: cleanGoodsDisplayNote(row.notes) || "Additional stock"
    });
  });
  (group.actions || []).forEach(row => {
    const meta = goodsMetaFromNotes(row.notes);
    const invoice = inventoryInvoiceNumberFromMeta(meta, row) || meta.receiptNumber || shortId(row.id);
    events.push({
      date: row.action_date,
      stamp: dateStamp(row.action_date),
      kind: "sale",
      label: "Sale",
      qty: normalizeStoredInventoryQty(meta.soldQty, category, 0),
      amount: Number(row.action_amount || 0),
      note: `${meta.customerName || "Walk-in"} · ${invoice}`
    });
  });
  (group.settlementActions || []).forEach(row => {
    const meta = goodsMetaFromNotes(row.notes);
    events.push({
      date: row.action_date,
      stamp: dateStamp(row.action_date),
      kind: "settlement",
      label: "Settlement",
      qty: 0,
      amount: Number(row.action_amount || 0),
      note: `${meta.customerName || "Walk-in"} · ${cleanGoodsDisplayNote(row.notes) || "Balance settlement"}`
    });
  });

  events.sort((a, b) => (a.stamp - b.stamp) || String(a.kind).localeCompare(String(b.kind)));
  let runningQty = 0;
  const stockPoints = [];
  const monthMap = new Map();
  const bumpMonth = (key, field, amount) => {
    if (!key || !(Number(amount) > 0)) return;
    if (!monthMap.has(key)) monthMap.set(key, { purchase: 0, sales: 0 });
    monthMap.get(key)[field] += Number(amount) || 0;
  };

  events.forEach(ev => {
    if (ev.kind === "purchase") {
      runningQty += Number(ev.qty || 0);
      bumpMonth(sectionDetailsMonthKey(ev.date), "purchase", ev.amount);
    } else if (ev.kind === "sale") {
      runningQty = Math.max(runningQty - Number(ev.qty || 0), 0);
      bumpMonth(sectionDetailsMonthKey(ev.date), "sales", ev.amount);
    }
    if (ev.kind === "purchase" || ev.kind === "sale") {
      stockPoints.push({
        date: ev.date,
        label: displayDate(ev.date),
        remaining: runningQty,
        kind: ev.kind
      });
    }
  });

  const recent = events
    .slice()
    .sort((a, b) => (b.stamp - a.stamp) || String(b.kind).localeCompare(String(a.kind)))
    .slice(0, 8);
  const stockStatus = inventoryItemStockStatus(group);
  const vatTotal = Number(group.purchaseTaxTotal || 0) + Number(group.salesTaxTotal || 0);

  return {
    group,
    currency,
    stockStatus,
    metrics: {
      boughtQty: group.boughtQty,
      soldQty: group.soldQty,
      remainingQty: group.remainingQty,
      status: stockStatus.label,
      unitCost: Number(group.unitActualPrice || 0),
      unitSold: Number(group.defaultUnitSoldPrice || 0),
      purchaseTotal: Number(group.bought || 0),
      salesTotal: Number(group.soldTotal || 0),
      purchaseNet: Number(group.purchaseNetTotal || 0),
      salesNet: Number(group.soldNetTotal || 0),
      profitLoss: Number(group.profitLoss || 0),
      paidTotal: Number(group.paidTotal || 0),
      balanceTotal: Number(group.balanceTotal || 0),
      purchaseVat: Number(group.purchaseTaxTotal || 0),
      salesVat: Number(group.salesTaxTotal || 0),
      vatTotal,
      stockValue: Number(group.unitActualPrice || 0) * Number(group.remainingQty || 0)
    },
    monthMap,
    stockPoints,
    recent,
    qtyMix: {
      bought: Math.max(Number(group.boughtQty || 0), 0),
      sold: Math.max(Number(group.soldQty || 0), 0),
      remaining: Math.max(Number(group.remainingQty || 0), 0)
    },
    valueMix: {
      stock: Math.max(Number(group.unitActualPrice || 0) * Number(group.remainingQty || 0), 0),
      soldCost: Math.max(Number(group.soldCostBasis || 0), 0),
      profit: Math.max(Number(group.profitLoss || 0), 0),
      loss: Math.max(-Number(group.profitLoss || 0), 0)
    }
  };
}

function inventoryItemActivityHtml(data){
  if (!data.recent.length) {
    return `<div class="section-details-empty">No stock activity yet.</div>`;
  }
  const currency = data.currency;
  const category = data.group.itemCategory;
  const rows = data.recent.map(ev => {
    const tone = ev.kind === "sale" ? "is-out" : "is-in";
    const qtyBit = Number(ev.qty || 0) > 0
      ? ` · ${escapeHtml(inventoryQtyLabel(ev.qty, category))}`
      : "";
    return `
      <div class="section-details-activity-row ${tone}">
        <div class="section-details-activity-main">
          <strong>${escapeHtml(ev.label)}${qtyBit}</strong>
          <span>${escapeHtml(displayDate(ev.date))} · ${escapeHtml(ev.note || "—")}</span>
        </div>
        <div class="section-details-activity-amt">${money(ev.amount, currency)}</div>
      </div>
    `;
  }).join("");
  return `<div class="section-details-activity">${rows}</div>`;
}

function renderInventoryItemDetailsOverlay(groupId){
  const data = buildInventoryItemDetailsPayload(groupId);
  if (!data || !els.sectionDetailsBody) {
    if (els.sectionDetailsBody) {
      els.sectionDetailsBody.innerHTML = `<div class="section-details-empty">Item not found.</div>`;
    }
    return;
  }

  const m = data.metrics;
  const g = data.group;
  const cur = data.currency;
  const cat = g.itemCategory;
  const pnlTone = m.profitLoss >= 0 ? "success" : "danger";
  const pnlLabel = m.profitLoss >= 0 ? "Profit" : "Loss";
  const metricsHtml = [
    sectionDetailsMetricHtml("Bought qty", escapeHtml(inventoryQtyLabel(m.boughtQty, cat, g)), "primary"),
    sectionDetailsMetricHtml("Sold qty", escapeHtml(inventoryQtyLabel(m.soldQty, cat, g))),
    sectionDetailsMetricHtml("Remaining", escapeHtml(inventoryQtyLabel(m.remainingQty, cat, g)), data.stockStatus.tone),
    sectionDetailsMetricHtml("Status", escapeHtml(m.status), data.stockStatus.tone),
    sectionDetailsMetricHtml("Unit cost", money(m.unitCost, cur)),
    sectionDetailsMetricHtml("Default sell", money(m.unitSold, cur)),
    sectionDetailsMetricHtml("Purchase total", money(m.purchaseTotal, cur)),
    sectionDetailsMetricHtml("Sales total", money(m.salesTotal, cur), "success"),
    sectionDetailsMetricHtml(pnlLabel, money(Math.abs(m.profitLoss), cur), pnlTone),
    sectionDetailsMetricHtml("Stock value", money(m.stockValue, cur)),
    sectionDetailsMetricHtml("Paid", money(m.paidTotal, cur), "success"),
    sectionDetailsMetricHtml("Due", money(m.balanceTotal, cur), m.balanceTotal > 0 ? "warning" : ""),
    sectionDetailsMetricHtml("Purchase VAT", money(m.purchaseVat, cur)),
    sectionDetailsMetricHtml("Sales VAT", money(m.salesVat, cur)),
    sectionDetailsMetricHtml("VAT total", money(m.vatTotal, cur))
  ].join("");

  els.sectionDetailsBody.innerHTML = `
    <p class="section-details-note">Live records for this stock item only. Charts cover quantity movement, purchases vs sales, and value mix.</p>
    <div class="section-details-metrics">${metricsHtml}</div>
    <div class="section-details-charts">
      <div class="section-details-chart-card">
        <h4>Qty mix</h4>
        <div class="section-details-chart-wrap"><canvas id="itemDetailsChart1"></canvas></div>
      </div>
      <div class="section-details-chart-card">
        <h4>Sales vs purchases</h4>
        <div class="section-details-chart-wrap"><canvas id="itemDetailsChart2"></canvas></div>
      </div>
      <div class="section-details-chart-card is-wide">
        <h4>Stock remaining over time</h4>
        <div class="section-details-chart-wrap"><canvas id="itemDetailsChart3"></canvas></div>
      </div>
    </div>
    <div class="section-details-chart-card section-details-activity-card">
      <h4>Recent activity</h4>
      ${inventoryItemActivityHtml(data)}
    </div>
  `;

  const { colors, options } = sectionDetailsChartDefaults();
  const qtyLabels = ["Bought", "Sold", "Remaining"];
  const qtyValues = [data.qtyMix.bought, data.qtyMix.sold, data.qtyMix.remaining];
  const qtyTotal = qtyValues.reduce((sum, n) => sum + Number(n || 0), 0);
  createSectionDetailsChart(document.getElementById("itemDetailsChart1"), {
    type: "doughnut",
    data: {
      labels: qtyTotal > 0 ? qtyLabels : ["No stock"],
      datasets: [
        sectionDetailsDoughnutDataset(
          qtyTotal > 0 ? qtyValues : [1],
          qtyTotal > 0
            ? [colors.primary, colors.success, colors.warning]
            : ["rgba(208,213,221,.55)"]
        )
      ]
    },
    options: sectionDetailsDoughnutOptions(options, "60%")
  });

  const months = sectionDetailsSortedMonthKeys(data.monthMap.keys());
  createSectionDetailsChart(document.getElementById("itemDetailsChart2"), {
    type: "line",
    data: {
      labels: months.length ? months.map(sectionDetailsMonthLabel) : ["—"],
      datasets: [
        sectionDetailsLineDataset(
          "Purchases",
          months.map(key => Number(data.monthMap.get(key)?.purchase || 0)),
          colors.primary
        ),
        sectionDetailsLineDataset(
          "Sales",
          months.map(key => Number(data.monthMap.get(key)?.sales || 0)),
          colors.success
        )
      ]
    },
    options
  });

  const stockLabels = data.stockPoints.length
    ? data.stockPoints.map(p => p.label)
    : ["—"];
  const stockValues = data.stockPoints.length
    ? data.stockPoints.map(p => p.remaining)
    : [Number(m.remainingQty || 0)];
  createSectionDetailsChart(document.getElementById("itemDetailsChart3"), {
    type: "line",
    data: {
      labels: stockLabels,
      datasets: [
        sectionDetailsLineDataset("Remaining qty", stockValues, colors.primary)
      ]
    },
    options: {
      ...options,
      scales: {
        ...options.scales,
        y: { ...options.scales.y, beginAtZero: true }
      }
    }
  });
}

async function openInventoryItemDetailsOverlay(groupId){
  if (!els.sectionDetailsModal || !els.sectionDetailsBody) return;
  const id = String(groupId || "").trim();
  if (!id) return;
  els.sectionDetailsModal.dataset.detailsKind = "inventory-item";
  els.sectionDetailsModal.dataset.detailsId = id;

  destroySectionDetailsCharts();
  clearSectionDetailsActions();
  if (isInventoryLazyMode()) {
    try { await ensureInventoryItemDetailLoaded(id); } catch (err) {
      console.warn("Inventory detail load failed:", err);
    }
  }
  const group = getGoodsGroups({ applyUiFilters: false }).find(g => g.group_id === id);
  if (!group) {
    if (els.sectionDetailsTitle) els.sectionDetailsTitle.textContent = "Item details";
    if (els.sectionDetailsDesc) els.sectionDetailsDesc.textContent = "Item not found.";
    els.sectionDetailsBody.innerHTML = `<div class="section-details-empty">Item not found.</div>`;
  } else {
    const status = inventoryItemStockStatus(group);
    if (els.sectionDetailsTitle) {
      const aiOrigin = (typeof isTriplemAiOrigin === "function" && isTriplemAiOrigin("inventory", group?.principal?.id)) || /\[AI_CREATED\]/i.test(String(group?.principal?.notes || ""));
      els.sectionDetailsTitle.innerHTML = `<i class="fa-solid fa-box"></i><span class="section-details-title-text">${escapeHtml(group.person_name || "Item")}</span>${aiOrigin && typeof aiOriginBadgeHtml === "function" ? aiOriginBadgeHtml("AI") : ""}`;
    }
    if (els.sectionDetailsDesc) {
      const code = group.itemCode ? `${group.itemCode} · ` : "";
      const brandBit = group.brand ? `${group.brand}${group.variantLabel ? ` · ${group.variantLabel}` : ""} · ` : "";
      els.sectionDetailsDesc.textContent = `${code}${brandBit}${normalizeInventoryItemType(group.itemType)} · ${status.label} · ${inventoryQtyLabel(group.remainingQty, group.itemCategory, group)} left · ${group.currency || "—"}`;
    }
    if (!sectionDetailsEnsureChartLib()) {
      els.sectionDetailsBody.innerHTML = `<div class="section-details-empty">Chart library is still loading. Close and open Details again.</div>`;
    } else {
      renderInventoryItemDetailsOverlay(id);
    }
  }

  els.sectionDetailsModal.classList.remove("hide");
  els.sectionDetailsModal.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
}

function buildLoanPersonDetailsPayload(personName, direction){
  const name = String(personName || "").trim();
  const dir = direction === "given" ? "given" : "taken";
  if (!name) return null;

  const entries = getActiveEntries().filter(e =>
    e.direction === dir &&
    String(e.person_name || "").trim() === name &&
    !hasGoodsTag(e.notes) &&
    !hasExpenseAccountTag(e.notes) &&
    !hasInstallmentTag(e.notes)
  );
  if (!entries.length) return null;

  const principalRows = entries.filter(e => e.entry_kind === "principal");
  const actionRows = entries.filter(e => e.entry_kind !== "principal");
  const principalTotal = principalRows.reduce((sum, e) => sum + Number(e.principal_amount || 0), 0);
  const paidTotal = actionRows.reduce((sum, e) => sum + Number(e.action_amount || 0), 0);
  const remaining = Math.max(principalTotal - paidTotal, 0);
  const status = remaining <= 0 ? "Closed" : paidTotal > 0 ? "Partial" : "Open";
  const currency = principalRows[0]?.currency || actionRows[0]?.currency || "";
  const groupIds = new Set(entries.map(e => e.group_id).filter(Boolean));

  const timeline = entries.slice().sort((a, b) => {
    const aStamp = dateStamp(a.entry_kind === "principal" ? a.loan_date : a.action_date);
    const bStamp = dateStamp(b.entry_kind === "principal" ? b.loan_date : b.action_date);
    if (aStamp !== bStamp) return aStamp - bStamp;
    return (a.entry_kind === "principal" ? -1 : 1) - (b.entry_kind === "principal" ? -1 : 1);
  });

  let running = 0;
  const balancePoints = [];
  const monthMap = new Map();
  const flowEvents = [];
  timeline.forEach(entry => {
    const isPrincipal = entry.entry_kind === "principal";
    const amount = Number(isPrincipal ? entry.principal_amount : entry.action_amount || 0);
    const date = isPrincipal ? entry.loan_date : entry.action_date;
    running = isPrincipal ? running + amount : Math.max(running - amount, 0);
    balancePoints.push({ date, label: displayDate(date), remaining: running });
    if (!isPrincipal) {
      const key = sectionDetailsMonthKey(date);
      if (key) monthMap.set(key, (monthMap.get(key) || 0) + amount);
    }
    flowEvents.push({
      date,
      stamp: dateStamp(date),
      kind: isPrincipal ? "principal" : (entry.entry_kind === "partial" ? "partial" : "full"),
      label: isPrincipal ? "Principal" : (entry.entry_kind === "partial" ? "Partial payment" : "Full payment"),
      amount,
      note: String(entry.notes || "—").trim() || "—",
      delta: isPrincipal ? amount : -amount
    });
  });

  const recent = flowEvents
    .slice()
    .sort((a, b) => (b.stamp - a.stamp) || String(b.kind).localeCompare(String(a.kind)))
    .slice(0, 8);
  const firstDate = timeline[0]
    ? (timeline[0].entry_kind === "principal" ? timeline[0].loan_date : timeline[0].action_date)
    : null;
  const lastActivity = [...entries]
    .map(e => e.action_date || e.loan_date)
    .filter(Boolean)
    .sort((a, b) => dateStamp(b) - dateStamp(a))[0] || firstDate;

  return {
    person_name: name,
    direction: dir,
    currency,
    metrics: {
      principalTotal,
      paidTotal,
      remaining,
      status,
      loanCount: groupIds.size || 1,
      paymentCount: actionRows.length,
      opened: firstDate,
      updated: lastActivity
    },
    monthMap,
    balancePoints,
    recent,
    composition: {
      paid: Math.max(paidTotal, 0),
      remaining: Math.max(remaining, 0)
    }
  };
}

function loanDetailsActivityHtml(data){
  if (!data.recent.length) {
    return `<div class="section-details-empty">No loan activity yet.</div>`;
  }
  const currency = data.currency;
  const rows = data.recent.map(ev => {
    const tone = ev.delta >= 0 ? "is-in" : "is-out";
    return `
      <div class="section-details-activity-row ${tone}">
        <div class="section-details-activity-main">
          <strong>${escapeHtml(ev.label)}</strong>
          <span>${escapeHtml(displayDate(ev.date))} · ${escapeHtml(String(ev.note || "—"))}</span>
        </div>
        <div class="section-details-activity-amt">${money(ev.amount, currency)}</div>
      </div>
    `;
  }).join("");
  return `<div class="section-details-activity">${rows}</div>`;
}

function renderLoanDetailsOverlay(personName, direction){
  const data = buildLoanPersonDetailsPayload(personName, direction);
  if (!data || !els.sectionDetailsBody) {
    if (els.sectionDetailsBody) {
      els.sectionDetailsBody.innerHTML = `<div class="section-details-empty">Loan not found.</div>`;
    }
    return;
  }

  const m = data.metrics;
  const cur = data.currency;
  const dirLabel = data.direction === "given" ? "Given" : "Taken";
  const paidLabel = data.direction === "given" ? "Received back" : "Returned back";
  const statusTone = m.status === "Closed" ? "success" : m.status === "Partial" ? "warning" : "primary";
  const metricsHtml = [
    sectionDetailsMetricHtml("Principal", money(m.principalTotal, cur), "primary"),
    sectionDetailsMetricHtml(paidLabel, money(m.paidTotal, cur), "success"),
    sectionDetailsMetricHtml("Remaining", money(m.remaining, cur), m.remaining > 0 ? "warning" : "success"),
    sectionDetailsMetricHtml("Status", escapeHtml(m.status), statusTone),
    sectionDetailsMetricHtml("Currency", escapeHtml(cur || "—")),
    sectionDetailsMetricHtml("Counterpart", escapeHtml(data.person_name || "—")),
    sectionDetailsMetricHtml("Direction", escapeHtml(dirLabel)),
    sectionDetailsMetricHtml("Loans", escapeHtml(String(m.loanCount))),
    sectionDetailsMetricHtml("Payments", escapeHtml(String(m.paymentCount))),
    sectionDetailsMetricHtml("Opened", escapeHtml(displayDate(m.opened || "—"))),
    sectionDetailsMetricHtml("Updated", escapeHtml(displayDate(m.updated || "—")))
  ].join("");

  els.sectionDetailsBody.innerHTML = `
    <p class="section-details-note">Live loan records for this person (${escapeHtml(dirLabel.toLowerCase())}). Charts cover payments over time and paid vs remaining.</p>
    <div class="section-details-metrics">${metricsHtml}</div>
    <div class="section-details-charts">
      <div class="section-details-chart-card">
        <h4>Paid vs remaining</h4>
        <div class="section-details-chart-wrap"><canvas id="loanDetailsChart1"></canvas></div>
      </div>
      <div class="section-details-chart-card">
        <h4>Payments over time</h4>
        <div class="section-details-chart-wrap"><canvas id="loanDetailsChart2"></canvas></div>
      </div>
      <div class="section-details-chart-card is-wide">
        <h4>Remaining balance over time</h4>
        <div class="section-details-chart-wrap"><canvas id="loanDetailsChart3"></canvas></div>
      </div>
    </div>
    <div class="section-details-chart-card section-details-activity-card">
      <h4>Recent payments &amp; principals</h4>
      ${loanDetailsActivityHtml(data)}
    </div>
  `;

  const { colors, options } = sectionDetailsChartDefaults();
  const mixTotal = data.composition.paid + data.composition.remaining;
  createSectionDetailsChart(document.getElementById("loanDetailsChart1"), {
    type: "doughnut",
    data: {
      labels: mixTotal > 0 ? [paidLabel, "Remaining"] : ["No balance"],
      datasets: [
        sectionDetailsDoughnutDataset(
          mixTotal > 0 ? [data.composition.paid, data.composition.remaining] : [1],
          mixTotal > 0
            ? [colors.success, "rgba(208,213,221,.75)"]
            : ["rgba(208,213,221,.55)"]
        )
      ]
    },
    options: sectionDetailsDoughnutOptions(options, "62%")
  });

  const months = sectionDetailsSortedMonthKeys(data.monthMap.keys());
  createSectionDetailsChart(document.getElementById("loanDetailsChart2"), {
    type: "line",
    data: {
      labels: months.length ? months.map(sectionDetailsMonthLabel) : ["—"],
      datasets: [
        sectionDetailsLineDataset(
          "Payments",
          months.map(key => Number(data.monthMap.get(key) || 0)),
          colors.primary
        )
      ]
    },
    options: {
      ...options,
      plugins: { ...options.plugins, legend: { display: false } }
    }
  });

  const balLabels = data.balancePoints.length ? data.balancePoints.map(p => p.label) : ["—"];
  const balValues = data.balancePoints.length ? data.balancePoints.map(p => p.remaining) : [Number(m.remaining || 0)];
  createSectionDetailsChart(document.getElementById("loanDetailsChart3"), {
    type: "line",
    data: {
      labels: balLabels,
      datasets: [
        sectionDetailsLineDataset("Remaining", balValues, colors.warning)
      ]
    },
    options: {
      ...options,
      scales: {
        ...options.scales,
        y: { ...options.scales.y, beginAtZero: true }
      }
    }
  });
}

function openLoanPdfSelectionModal(personName, direction){
  const data = typeof getLoanPersonPdfData === "function" ? getLoanPersonPdfData(personName, direction) : null;
  if (!data) return;
  let modal = document.getElementById("loanPdfSelectionModal");
  if (!modal) { modal=document.createElement("div"); modal.id="loanPdfSelectionModal"; modal.className="modal hide"; document.body.appendChild(modal); }
  modal.innerHTML = `<div class="modal-backdrop" data-loan-pdf-close></div><div class="modal-dialog loan-pdf-selection-dialog" role="dialog" aria-modal="true" aria-labelledby="loanPdfSelectionTitle"><div class="modal-head"><div><p class="loan-detail-kicker"><i class="fa-solid fa-file-pdf"></i> PDF export</p><h3 id="loanPdfSelectionTitle">Select loan transactions</h3><p>${escapeHtml(data.personName)} · ${direction === "given" ? "Given" : "Taken"}</p></div><button class="icon-btn ghost" data-loan-pdf-close type="button">×</button></div><div class="modal-body"><label class="loan-pdf-select-all"><input type="checkbox" id="loanPdfSelectAll" checked> <span>Select all ${data.rows.length} transactions</span></label><div class="loan-pdf-selection-list">${data.rows.map((r,i)=>`<label class="loan-pdf-selection-row"><input type="checkbox" data-loan-pdf-id="${escapeHtml(r.id)}" checked><span><strong>${escapeHtml(r.type)}</strong><small>${escapeHtml(displayDate(r.date))}${r.createdAt ? ` · ${escapeHtml(new Date(r.createdAt).toLocaleString())}` : ""}</small></span><b>${money(r.amount,data.currency)}</b></label>`).join("")}</div><div class="modal-footer"><button class="btn ghost" type="button" data-loan-pdf-close>Cancel</button><button class="btn primary" id="loanPdfDownloadSelected" type="button"><i class="fa-solid fa-file-pdf"></i> Download selected</button></div></div></div>`;
  const close=()=>closeModal("loanPdfSelectionModal"); modal.querySelectorAll("[data-loan-pdf-close]").forEach(el=>el.onclick=close);
  const all=modal.querySelector("#loanPdfSelectAll"); all.onchange=()=>modal.querySelectorAll("[data-loan-pdf-id]").forEach(cb=>cb.checked=all.checked);
  modal.querySelector("#loanPdfDownloadSelected").onclick=async()=>{const ids=[...modal.querySelectorAll("[data-loan-pdf-id]:checked")].map(cb=>cb.dataset.loanPdfId); if(!ids.length){alert("Select one or more transactions.");return;} await downloadLoanTransactionsSelectionPDF(encodeURIComponent(personName),direction,ids);};
  modal.classList.remove("hide"); modal.setAttribute("aria-hidden","false"); document.body.style.overflow="hidden";
}

function renderLoanDetailsActions(personName, direction){
  const host=els.sectionDetailsActions; if(!host)return;
  host.classList.remove("hide");
  host.innerHTML=`<div class="loan-detail-pdf-menu-wrap"><button type="button" class="btn ghost tiny" id="loanDetailPdfMenuBtn" aria-haspopup="menu" aria-expanded="false"><i class="fa-solid fa-file-pdf"></i> PDF <i class="fa-solid fa-chevron-down"></i></button><div class="loan-detail-pdf-menu" id="loanDetailPdfMenu" role="menu"><button type="button" data-loan-pdf-full><i class="fa-solid fa-file-lines"></i><span>Full statement</span></button><button type="button" data-loan-pdf-select><i class="fa-solid fa-list-check"></i><span>Select transactions</span></button></div></div>`;
  const btn=host.querySelector("#loanDetailPdfMenuBtn"), menu=host.querySelector("#loanDetailPdfMenu");
  btn.onclick=e=>{e.stopPropagation();const on=!menu.classList.contains("is-open");menu.classList.toggle("is-open",on);btn.setAttribute("aria-expanded",on?"true":"false");};
  host.querySelector("[data-loan-pdf-full]").onclick=async()=>{menu.classList.remove("is-open");await downloadPersonPDF(encodeURIComponent(personName),direction);};
  host.querySelector("[data-loan-pdf-select]").onclick=()=>{menu.classList.remove("is-open");openLoanPdfSelectionModal(personName,direction);};
}

function openLoanDetailsOverlay(personName, direction){
  if (!els.sectionDetailsModal || !els.sectionDetailsBody) return;
  const name = String(personName || "").trim();
  const dir = direction === "given" ? "given" : "taken";
  if (!name) return;
  els.sectionDetailsModal.dataset.detailsKind = "loan";
  els.sectionDetailsModal.dataset.detailsPerson = name;
  els.sectionDetailsModal.dataset.detailsDirection = dir;

  destroySectionDetailsCharts();
  clearSectionDetailsActions();
  const data = buildLoanPersonDetailsPayload(name, dir);
  if (!data) {
    if (els.sectionDetailsTitle) els.sectionDetailsTitle.textContent = "Loan details";
    if (els.sectionDetailsDesc) els.sectionDetailsDesc.textContent = "Loan not found.";
    els.sectionDetailsBody.innerHTML = `<div class="section-details-empty">Loan not found.</div>`;
  } else {
    const dirLabel = dir === "given" ? "Given" : "Taken";
    if (els.sectionDetailsTitle) {
      const aiOrigin = state.entries?.some?.(entry => String(entry?.person_name || "").trim().toLowerCase() === name.toLowerCase() && String(entry?.direction || "") === dir && (((typeof isTriplemAiOrigin === "function") && isTriplemAiOrigin("loans", entry?.id, entry?.group_id)) || /\[AI_CREATED\]/i.test(String(entry?.notes || ""))));
      els.sectionDetailsTitle.innerHTML = `<i class="fa-solid fa-user"></i><span class="section-details-title-text">${escapeHtml(data.person_name)}</span>${aiOrigin && typeof aiOriginBadgeHtml === "function" ? aiOriginBadgeHtml("AI") : ""}`;
    }
    if (els.sectionDetailsDesc) {
      els.sectionDetailsDesc.innerHTML = `${escapeHtml(dirLabel)} · ${escapeHtml(data.metrics.status)} · Remaining ${money(data.metrics.remaining, data.currency)} · ${escapeHtml(data.currency || "—")}`;
    }
    renderLoanDetailsActions(name, dir);
    if (!sectionDetailsEnsureChartLib()) {
      els.sectionDetailsBody.innerHTML = `<div class="section-details-empty">Chart library is still loading. Close and open Details again.</div>`;
    } else {
      renderLoanDetailsOverlay(name, dir);
    }
  }

  els.sectionDetailsModal.classList.remove("hide");
  els.sectionDetailsModal.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
}

function buildInstallmentItemDetailsPayload(groupId){
  const plan = getInstallmentPlanGroup(groupId);
  if (!plan) return null;

  const currency = plan.currency || "";
  const schedule = plan.schedule;
  const principalTotal = Number(plan.principalTotal || 0);
  const downPayment = Number(plan.downPayment || schedule?.downPayment || 0);
  const paidTotal = Number(plan.paidTotal || 0);
  const remaining = Number(plan.remaining || 0);
  const progressPct = principalTotal > 0 ? Math.min(100, Math.round((paidTotal / principalTotal) * 100)) : 0;
  const overdue = plan.status === "Overdue" || Number(schedule?.overdueCount || 0) > 0;
  const completed = remaining <= 0.00000001;
  const statusLabel = completed ? "Completed" : overdue ? "Overdue" : (plan.status || "Active");

  const monthMap = new Map();
  (plan.payments || []).forEach(row => {
    const key = sectionDetailsMonthKey(row.action_date);
    if (!key) return;
    monthMap.set(key, (monthMap.get(key) || 0) + Number(row.action_amount || 0));
  });

  const scheduleMix = { paid: 0, open: 0, overdue: 0 };
  if (schedule?.slots?.length) {
    schedule.slots.forEach(slot => {
      const st = String(slot.status || "").toLowerCase();
      if (Number(slot.balance || 0) <= 0.00000001 || st === "paid" || st === "closed") scheduleMix.paid += 1;
      else if (st === "overdue") scheduleMix.overdue += 1;
      else scheduleMix.open += 1;
    });
  }

  const recent = (plan.payments || [])
    .slice()
    .sort((a, b) => dateStamp(b.action_date) - dateStamp(a.action_date))
    .slice(0, 8)
    .map(row => {
      const rowMeta = installmentMetaFromNotes(row.notes);
      const isDownPayment = String(rowMeta.paymentType || "").toLowerCase() === "down_payment";
      const alloc = parseInstallmentAllocation(rowMeta.allocation);
      const allocText = alloc.length
        ? alloc.map(a => `#${a.index}`).join(" · ")
        : (isDownPayment ? "Before schedule" : (schedule ? "—" : "Balance"));
      return {
        date: row.action_date,
        stamp: dateStamp(row.action_date),
        label: isDownPayment ? "Down payment" : (row.entry_kind === "full" ? "Final payment" : "Partial payment"),
        amount: Number(row.action_amount || 0),
        note: `${allocText}${cleanInstallmentDisplayNote(row.notes) ? ` · ${cleanInstallmentDisplayNote(row.notes)}` : ""}`
      };
    });

  return {
    plan,
    currency,
    metrics: {
      principalTotal,
      downPayment,
      paidTotal,
      remaining,
      progressPct,
      status: statusLabel,
      overdue,
      completed,
      active: !completed && !overdue,
      installmentCount: schedule?.count || 0,
      paidCount: schedule?.paidCount || 0,
      paymentCount: (plan.payments || []).length,
      nextDue: schedule?.nextOpen?.dueDate || null,
      nextAmount: schedule?.nextOpen?.balance || 0
    },
    monthMap,
    scheduleMix,
    recent,
    composition: {
      paid: Math.max(paidTotal, 0),
      remaining: Math.max(remaining, 0)
    }
  };
}

function installmentItemActivityHtml(data){
  if (!data.recent.length) {
    return `<div class="section-details-empty">No payments yet.</div>`;
  }
  const currency = data.currency;
  const rows = data.recent.map(ev => `
    <div class="section-details-activity-row is-in">
      <div class="section-details-activity-main">
        <strong>${escapeHtml(ev.label)}</strong>
        <span>${escapeHtml(displayDate(ev.date))} · ${escapeHtml(ev.note || "—")}</span>
      </div>
      <div class="section-details-activity-amt">${money(ev.amount, currency)}</div>
    </div>
  `).join("");
  return `<div class="section-details-activity">${rows}</div>`;
}

function renderInstallmentItemDetailsOverlay(groupId){
  const data = buildInstallmentItemDetailsPayload(groupId);
  if (!data || !els.sectionDetailsBody) {
    if (els.sectionDetailsBody) {
      els.sectionDetailsBody.innerHTML = `<div class="section-details-empty">Installment plan not found.</div>`;
    }
    return;
  }

  const m = data.metrics;
  const cur = data.currency;
  const statusTone = m.completed ? "success" : m.overdue ? "danger" : "primary";
  const metricsHtml = [
    sectionDetailsMetricHtml("Progress", escapeHtml(`${m.progressPct}%`), "primary"),
    sectionDetailsMetricHtml("Principal", money(m.principalTotal, cur)),
    ...(m.downPayment > 0 ? [sectionDetailsMetricHtml("Down payment", money(m.downPayment, cur), "success")] : []),
    sectionDetailsMetricHtml("Paid", money(m.paidTotal, cur), "success"),
    sectionDetailsMetricHtml("Remaining", money(m.remaining, cur), m.remaining > 0 ? "warning" : "success"),
    sectionDetailsMetricHtml("Status", escapeHtml(m.status), statusTone),
    sectionDetailsMetricHtml("Currency", escapeHtml(cur || "—")),
    sectionDetailsMetricHtml("Counterpart", escapeHtml(data.plan.person_name || "—")),
    sectionDetailsMetricHtml("Installments", escapeHtml(m.installmentCount ? `${m.paidCount}/${m.installmentCount}` : String(m.paymentCount))),
    sectionDetailsMetricHtml("Next due", escapeHtml(m.nextDue ? displayDate(m.nextDue) : (m.completed ? "Complete" : "—"))),
    sectionDetailsMetricHtml("Next amount", m.nextAmount ? money(m.nextAmount, cur) : "—")
  ].join("");

  const hasScheduleMix = (data.scheduleMix.paid + data.scheduleMix.open + data.scheduleMix.overdue) > 0;

  els.sectionDetailsBody.innerHTML = `
    <p class="section-details-note">Live installment plan for this counterpart. Charts cover progress, schedule status, and payment activity.</p>
    <div class="section-details-metrics">${metricsHtml}</div>
    <div class="section-details-charts">
      <div class="section-details-chart-card">
        <h4>Paid vs remaining</h4>
        <div class="section-details-chart-wrap"><canvas id="installmentItemChart1"></canvas></div>
      </div>
      <div class="section-details-chart-card">
        <h4>${hasScheduleMix ? "Schedule status" : "Plan status"}</h4>
        <div class="section-details-chart-wrap"><canvas id="installmentItemChart2"></canvas></div>
      </div>
      <div class="section-details-chart-card is-wide">
        <h4>Payments over time</h4>
        <div class="section-details-chart-wrap"><canvas id="installmentItemChart3"></canvas></div>
      </div>
    </div>
    <div class="section-details-chart-card section-details-activity-card">
      <h4>Recent payments</h4>
      ${installmentItemActivityHtml(data)}
    </div>
  `;

  const { colors, options } = sectionDetailsChartDefaults();
  const mixTotal = data.composition.paid + data.composition.remaining;
  createSectionDetailsChart(document.getElementById("installmentItemChart1"), {
    type: "doughnut",
    data: {
      labels: mixTotal > 0 ? ["Paid", "Remaining"] : ["No balance"],
      datasets: [
        sectionDetailsDoughnutDataset(
          mixTotal > 0 ? [data.composition.paid, data.composition.remaining] : [1],
          mixTotal > 0
            ? [colors.success, "rgba(208,213,221,.75)"]
            : ["rgba(208,213,221,.55)"]
        )
      ]
    },
    options: sectionDetailsDoughnutOptions(options, "62%")
  });

  if (hasScheduleMix) {
    createSectionDetailsChart(document.getElementById("installmentItemChart2"), {
      type: "doughnut",
      data: {
        labels: ["Paid", "Open", "Overdue"],
        datasets: [
          sectionDetailsDoughnutDataset(
            [data.scheduleMix.paid, data.scheduleMix.open, data.scheduleMix.overdue],
            [colors.success, colors.primary, colors.danger]
          )
        ]
      },
      options: sectionDetailsDoughnutOptions(options, "58%")
    });
  } else {
    createSectionDetailsChart(document.getElementById("installmentItemChart2"), {
      type: "doughnut",
      data: {
        labels: ["Active", "Overdue", "Completed"],
        datasets: [
          sectionDetailsDoughnutDataset(
            [m.active ? 1 : 0, m.overdue ? 1 : 0, m.completed ? 1 : 0],
            [colors.primary, colors.danger, colors.success]
          )
        ]
      },
      options: sectionDetailsDoughnutOptions(options, "58%")
    });
  }

  const months = sectionDetailsSortedMonthKeys(data.monthMap.keys());
  createSectionDetailsChart(document.getElementById("installmentItemChart3"), {
    type: "line",
    data: {
      labels: months.length ? months.map(sectionDetailsMonthLabel) : ["—"],
      datasets: [
        sectionDetailsLineDataset(
          "Payments",
          months.map(key => Number(data.monthMap.get(key) || 0)),
          colors.primary
        )
      ]
    },
    options: {
      ...options,
      plugins: { ...options.plugins, legend: { display: false } }
    }
  });
}
