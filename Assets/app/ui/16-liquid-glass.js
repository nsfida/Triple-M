/* Triplem VIP – Liquid Glass Edition (2026-12-28).
 *
 * An additional, optional look for four sections only: Home, Expenses, Loans and Installments.
 * It is chosen in Home Style (and in the theme menu) and saved with the Home Style settings, so
 * it needs no database change. This file is the switch and the few pieces of markup the look
 * needs; every rule of the look itself is in Assets/liquid-glass/liquid-glass.css.
 *
 * How it stays separate from everything else:
 *  - until the person chooses it nothing is loaded and nothing is added to the page;
 *  - <html class="tm-lg" data-lg="…"> is only present while one of the four sections is on screen,
 *    and every rule in the stylesheet starts with that class;
 *  - the person's own colour theme is not changed. It is set aside inside the four sections and
 *    put back when another section opens;
 *  - more sections can join later by adding them to SECTIONS and to the stylesheet.
 */
(function initTriplemLiquidGlass(global){
  "use strict";

  const EDITION = "liquid-glass";
  const VERSION = "20261228a";
  const CSS_URL = `Assets/liquid-glass/liquid-glass.css?v=${VERSION}`;
  const PACK = `Assets/logo/icons/packs/${EDITION}/`;
  // section shown on screen (body[data-workspace-section]) -> name used by the stylesheet
  const SECTIONS = Object.freeze({ home: "home", expenses: "expenses", loans: "loans", installments: "installments" });
  // Full-screen modules that open above a section and keep their own look.
  const MODULES = ["jarvis-open", "td-open", "tm-inv2-open", "triplem-apps-open"];
  const ICONS = new Set(["dashboard", "expenses", "loans", "installments", "goods", "inventory2", "assets", "notes",
    "accounting", "insurance", "audit", "bitcoin", "admin", "drive", "triplem-ai", "jarvis", "messages"]);
  const WARM = new Set(["bitcoin"]);

  const root = document.documentElement;
  let active = "";            // section wearing the look now, or ""
  let started = false;        // observers and listeners in place
  let cssReady = false;
  let backdrop = null;
  let themeSetAside = false;
  let ownThemeChange = false;
  let observer = null;
  let frame = 0;
  let pointer = null;
  let litCard = null;

  function st(){ try { return typeof state !== "undefined" ? state : global.state; } catch (_) { return global.state; } }
  function chosen(){ try { return global.TriplemHomeStyle?.get?.().edition === EDITION; } catch (_) { return false; } }
  function currentSection(){
    if (!st()?.unlocked) return "";
    if (MODULES.some(c => root.classList.contains(c))) return "";
    if (document.getElementById("app")?.classList.contains("hide")) return "";
    return SECTIONS[String(document.body?.dataset?.workspaceSection || "")] || "";
  }
  /** Chosen, and its stylesheet has arrived: the look's own markup may be used. */
  const ready = () => cssReady && chosen();
  const calm = () => !!global.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

  // ── stylesheet ──────────────────────────────────────────────────────────
  function loadCss(){
    let link = document.getElementById("lgStyles");
    if (link) return;
    link = document.createElement("link");
    link.id = "lgStyles";
    link.rel = "stylesheet";
    link.href = CSS_URL;
    link.addEventListener("load", () => { cssReady = true; sync(); decorateHome(document.getElementById("workspaceHomeGrid")); redrawExpenses(); }, { once: true });
    // Without the stylesheet (first use while offline) the normal look simply stays.
    link.addEventListener("error", () => { cssReady = false; link.remove(); }, { once: true });
    document.head.appendChild(link);
  }
  function dropCss(){ document.getElementById("lgStyles")?.remove(); cssReady = false; }

  // ── glass background ────────────────────────────────────────────────────
  function addBackdrop(){
    if (backdrop) return;
    backdrop = document.createElement("div");
    backdrop.id = "lgBackdrop";
    backdrop.setAttribute("aria-hidden", "true");
    backdrop.innerHTML = '<div class="lg-air"></div>' + ["top", "left", "low", "right"].map(n =>
      `<div class="lg-glass lg-glass--${n}"><div class="lg-drift"><img src="Assets/liquid-glass/glass-${n}.svg?v=${VERSION}" alt="" decoding="async" draggable="false"><span class="lg-sweep"><i></i></span></div></div>`).join("");
    document.body.insertBefore(backdrop, document.body.firstChild);
  }
  function dropBackdrop(){ backdrop?.remove(); backdrop = null; }

  // Light and depth that follow the pointer: at most one style change per frame, and only while it moves.
  function onPointer(e){
    if (e.pointerType && e.pointerType !== "mouse") return;
    pointer = e;
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const p = pointer;
      if (!p || !active) return;
      if (backdrop) {
        backdrop.style.setProperty("--lg-px", ((p.clientX / global.innerWidth) - .5).toFixed(3));
        backdrop.style.setProperty("--lg-py", ((p.clientY / global.innerHeight) - .5).toFixed(3));
      }
      const el = p.target?.closest?.(LIT);
      if (litCard && litCard !== el) unlight();
      if (el) {
        const box = (el.querySelector(".lg-gloss") || el).getBoundingClientRect();
        el.style.setProperty("--lg-x", `${Math.round(p.clientX - box.left)}px`);
        el.style.setProperty("--lg-y", `${Math.round(p.clientY - box.top)}px`);
        el.classList.add("lg-lit");
        litCard = el;
      }
    });
  }
  const LIT = "#workspaceHomeGrid .wh2-card, .lg-sum, #expenseOverviewWallets .wallet-details-card, .loan-details-card > summary, .installment-plan-card";
  function unlight(){
    if (!litCard) return;
    litCard.classList.remove("lg-lit");
    litCard.style.removeProperty("--lg-x");
    litCard.style.removeProperty("--lg-y");
    litCard = null;
  }
  function onVisible(){ root.classList.toggle("lg-paused", document.hidden); }
  function onBlur(){ root.classList.add("lg-paused"); }
  function onFocus(){ onVisible(); }
  // The section bar stays at the top while scrolling: it gets a glass surface then.
  function onScroll(){ root.classList.toggle("lg-scrolled", global.scrollY > 70); }

  // ── the person's colour theme ───────────────────────────────────────────
  // The look is a light one, drawn on the default colours. Another colour theme is set aside in
  // the four sections (nothing is saved) and put back on leaving.
  function setThemeAside(){
    try {
      if (typeof readTriplemTheme !== "function" || typeof applyTriplemTheme !== "function") return;
      if (root.dataset.triplemTheme === "default") { themeSetAside = readTriplemTheme() !== "default"; return; }
      ownThemeChange = true;
      applyTriplemTheme("default", { persist: false, syncAccount: false, forceWorkspace: true });
      themeSetAside = true;
    } catch (_) {} finally { ownThemeChange = false; markMenu(); }
  }
  function putThemeBack(){
    if (!themeSetAside) return;
    themeSetAside = false;
    try {
      if (!st()?.unlocked) return; // signed out: the public pages set their own colours
      ownThemeChange = true;
      applyTriplemTheme(readTriplemTheme(), { persist: false, syncAccount: false, forceWorkspace: true });
    } catch (_) {} finally { ownThemeChange = false; markMenu(); }
  }
  global.addEventListener("triplemthemechange", () => {
    if (ownThemeChange || !active) return;
    setThemeAside(); // for example the account's saved theme arriving after sign-in
  });

  // ── switching ───────────────────────────────────────────────────────────
  function wear(section){
    const first = !active;
    active = section;
    root.dataset.lg = section;
    if (first) {
      root.classList.add("tm-lg");
      addBackdrop();
      markSheets(true);
      setThemeAside();
      onVisible();
      if (!calm()) document.addEventListener("pointermove", onPointer, { passive: true });
      global.addEventListener("blur", onBlur);
      global.addEventListener("focus", onFocus);
      document.addEventListener("visibilitychange", onVisible);
      global.addEventListener("scroll", onScroll, { passive: true });
      onScroll();
    }
    if (section === "loans") addLoanHeadings();
  }
  function takeOff(){
    if (!active) return;
    active = "";
    root.classList.remove("tm-lg", "lg-paused", "lg-scrolled");
    delete root.dataset.lg;
    document.removeEventListener("pointermove", onPointer);
    global.removeEventListener("blur", onBlur);
    global.removeEventListener("focus", onFocus);
    document.removeEventListener("visibilitychange", onVisible);
    global.removeEventListener("scroll", onScroll);
    if (frame) { cancelAnimationFrame(frame); frame = 0; }
    pointer = null;
    unlight();
    dropBackdrop();
    sumSize?.disconnect();
    sumSize = null;
    markSheets(false);
    putThemeBack();
  }
  function sync(){
    const want = chosen() ? currentSection() : "";
    if (want && !cssReady) { loadCss(); return; }
    if (want === active) return;
    if (want) wear(want); else takeOff();
  }
  function start(){
    if (started || !document.body) return;
    started = true;
    observer = new MutationObserver(sync);
    observer.observe(document.body, { attributes: true, attributeFilter: ["class", "data-workspace-section"] });
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    const app = document.getElementById("app");
    if (app) observer.observe(app, { attributes: true, attributeFilter: ["class"] });
  }
  function stop(){
    observer?.disconnect();
    observer = null;
    started = false;
  }
  /** Called when the choice may have changed (Home Style, theme menu, sign-in). */
  function refresh(){
    const on = chosen();
    if (on) { start(); loadCss(); sync(); }
    else {
      takeOff();
      stop();
      removeLoanHeadings();
      dropCss();
      undecorate();
    }
    markMenu();
  }

  // ── Home: light, reflection and floor shadow of each icon ───────────────
  function iconSrc(key){
    let k = String(key || "").trim();
    if (k === "inventory") k = "goods";
    if (k === "message") k = "messages";
    return `${PACK}${ICONS.has(k) ? k : "dashboard"}.svg?v=${VERSION}`;
  }
  function decorateHome(grid){
    if (!grid || !ready()) return;
    grid.querySelectorAll(".wh2-card").forEach((card, i) => {
      const box = card.querySelector(".wh2-icon");
      if (!box || box.querySelector(".lg-floor")) return;
      const key = String(card.dataset.workspaceTab || card.dataset.homeKey || "");
      const k = key === "given" ? "loans" : key;
      card.style.setProperty("--lg-i", String(i));
      box.dataset.lgIcon = ICONS.has(k) ? k : "dashboard";
      box.insertAdjacentHTML("afterbegin", `<span class="lg-floor${WARM.has(k) ? " is-warm" : ""}" aria-hidden="true"></span>`);
      box.insertAdjacentHTML("beforeend", '<span class="lg-gloss" aria-hidden="true"><i></i></span>');
    });
  }

  /** Takes the look's own elements out of pages that are not on screen (they are drawn again when opened). */
  function undecorate(){
    document.querySelectorAll(".lg-sum,.lg-tools").forEach(el => el.remove());
    try {
      if (st()?.unlocked && document.querySelector("#workspaceHomeGrid .lg-floor") && typeof renderWorkspaceHome === "function") renderWorkspaceHome();
    } catch (_) {}
  }

  // ── Expenses: one horizontal glass panel for all currencies ─────────────
  const FLAGS = {
    AED: '<svg viewBox="0 0 40 40"><path fill="#fff" d="M0 0h40v40H0z"/><path fill="#0b7a4b" d="M0 0h40v13.4H0z"/><path fill="#1b1f23" d="M0 26.6h40V40H0z"/><path fill="#d8232f" d="M0 0h12.4v40H0z"/></svg>',
    PKR: '<svg viewBox="0 0 40 40"><path fill="#0b5a35" d="M0 0h40v40H0z"/><circle cx="19" cy="21" r="10.6" fill="#fff"/><circle cx="22.4" cy="17.8" r="9.4" fill="#0b5a35"/><path fill="#fff" d="m27.7 8.9.9 3.5 3.6-.3-3 1.9 1.4 3.3-2.8-2.3-2.7 2.4 1.3-3.4-3.1-1.8 3.6.2z"/></svg>',
    USD: '<svg viewBox="0 0 40 40"><path fill="#fff" d="M0 0h40v40H0z"/><path fill="#c9283a" d="M0 0h40v3.1H0zM0 6.2h40v3.1H0zM0 12.3h40v3.1H0zM0 18.5h40v3.1H0zM0 24.6h40v3.1H0zM0 30.8h40v3.1H0zM0 36.9h40V40H0z"/><path fill="#26408b" d="M0 0h21v21.6H0z"/><g fill="#fff"><circle cx="3.6" cy="3.6" r="1"/><circle cx="8.2" cy="3.6" r="1"/><circle cx="12.8" cy="3.6" r="1"/><circle cx="17.4" cy="3.6" r="1"/><circle cx="5.9" cy="7.2" r="1"/><circle cx="10.5" cy="7.2" r="1"/><circle cx="15.1" cy="7.2" r="1"/><circle cx="3.6" cy="10.8" r="1"/><circle cx="8.2" cy="10.8" r="1"/><circle cx="12.8" cy="10.8" r="1"/><circle cx="17.4" cy="10.8" r="1"/><circle cx="5.9" cy="14.4" r="1"/><circle cx="10.5" cy="14.4" r="1"/><circle cx="15.1" cy="14.4" r="1"/><circle cx="3.6" cy="18" r="1"/><circle cx="8.2" cy="18" r="1"/><circle cx="12.8" cy="18" r="1"/><circle cx="17.4" cy="18" r="1"/></g></svg>',
    BTC: `<img src="${PACK}bitcoin.svg?v=${VERSION}" alt="" draggable="false">`
  };
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  /**
   * Summary of Expenses for this look. `rows` are the very figures the normal summary shows:
   * [{ currency, amount, expenses, available, usd }] with ready-made money markup.
   */
  function expenseSummaryHtml(rows, symbolHtml){
    if (!rows.length) return "";
    requestAnimationFrame(fitSummary);
    const line = (label, html) => `<div class="lg-sum-line"><i class="fa-solid fa-coins" aria-hidden="true"></i><span>${esc(label)}</span><b>${html}</b></div>`;
    return `
      <div class="lg-sum" role="group" aria-label="Summary" data-n="${rows.length}">
        ${rows.map(r => `
          <div class="lg-sum-cur" data-currency="${esc(r.currency)}">
            <div class="lg-sum-main"><div class="lg-sum-head">
              <span class="lg-flag${FLAGS[r.currency] ? "" : " is-symbol"}" aria-hidden="true">${FLAGS[r.currency] || symbolHtml(r.currency)}</span>
              <span class="lg-sum-name"><b>${esc(r.currency)}</b><small>Available Balance</small></span>
            </div>
            <div class="lg-sum-available available-amount${r.negative ? " is-negative" : ""}">${r.available}</div></div>
            <div class="lg-sum-lines">
              ${line("Total Amount:", r.amount)}
              ${line("Total Expenses:", r.expenses)}
              ${r.usd ? `<div class="lg-sum-usd available-amount">≈ ${r.usd}</div>` : ""}
            </div>
          </div>`).join("")}
      </div>
      <div class="lg-tools">
        <button type="button" class="lg-btn" onclick="window.TriplemExpensesV2 ? window.TriplemExpensesV2.openHistory() : (window.location.href='#expensesPanel')"><i class="fa-solid fa-list-ul" aria-hidden="true"></i><span>View Expenses</span></button>
        <button type="button" class="lg-btn" onclick="openExpenseModal('account')"><i class="fa-solid fa-plus lg-plus" aria-hidden="true"></i><span>Add Account</span></button>
        <button type="button" class="lg-btn lg-btn--icon" onclick="downloadExpensesPDF()" title="Download expenses PDF" aria-label="Download expenses PDF"><i class="fa-solid fa-file-export" aria-hidden="true"></i></button>
      </div>`;
  }

  /** Four currencies: one row when they fit (as on a desktop), otherwise two and two. */
  let sumSize = null;
  function fitSummary(){
    const box = document.querySelector(".lg-sum");
    if (!box) return;
    const cells = [...box.children];
    delete box.dataset.fit;
    if (cells.length === 4 && cells[3].offsetTop !== cells[0].offsetTop && cells[1].offsetTop === cells[0].offsetTop) box.dataset.fit = "pair";
    if (typeof ResizeObserver !== "function" || box.dataset.watched) return;
    box.dataset.watched = "1";
    sumSize?.disconnect();
    let width = box.clientWidth;
    sumSize = new ResizeObserver(() => { if (box.clientWidth !== width) { width = box.clientWidth; fitSummary(); } });
    sumSize.observe(box);
  }

  // ── Loans: shared column headings above the rows ────────────────────────
  const HEADINGS = {
    givenList: ["Borrower / Details", "Status", "Principal", "Received back", "Remaining"],
    takenList: ["Lender / Details", "Status", "Principal", "Returned back", "Remaining"]
  };
  function addLoanHeadings(){
    for (const [id, labels] of Object.entries(HEADINGS)) {
      const list = document.getElementById(id);
      if (!list || list.previousElementSibling?.classList.contains("lg-loan-head")) continue;
      const head = document.createElement("div");
      head.className = "lg-loan-head";
      head.setAttribute("aria-hidden", "true"); // each row keeps its own labels for screen readers
      head.innerHTML = labels.map(t => `<span>${esc(t)}</span>`).join("") + "<span></span>";
      list.before(head);
    }
  }
  function removeLoanHeadings(){ document.querySelectorAll(".lg-loan-head").forEach(el => el.remove()); }

  // ── theme menu entry ────────────────────────────────────────────────────
  function mountMenu(dropdown){
    const list = dropdown?.querySelector(".theme-menu-options");
    if (!list || list.querySelector("[data-lg-choice]")) { markMenu(); return; }
    const b = document.createElement("button");
    b.type = "button";
    b.className = "theme-menu-choice";
    b.dataset.lgChoice = "1";
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", "false");
    b.title = "Home, Expenses, Loans and Installments";
    b.style.setProperty("--theme-swatch", "linear-gradient(135deg,#effbfb 8%,#9fe3dc 45%,#c9cdfb 72%,#fdf0cf)");
    b.innerHTML = '<span class="theme-menu-swatch" aria-hidden="true"></span><span class="theme-menu-copy"><strong>Liquid Glass Edition</strong></span><i class="fa-solid fa-check theme-menu-check" aria-hidden="true"></i>';
    b.addEventListener("click", e => {
      e.stopPropagation();
      if (typeof isTriplemWorkspaceAuthenticated === "function" && !isTriplemWorkspaceAuthenticated()) return;
      global.TriplemHomeStyle?.set?.({ edition: EDITION });
      dropdown.classList.remove("open");
      const trigger = document.getElementById("themeSettingsBtn");
      trigger?.setAttribute("aria-expanded", "false");
      trigger?.focus({ preventScroll: true });
    });
    list.appendChild(b);
    markMenu();
  }
  function markMenu(){
    const mine = document.querySelector("#themeDropdown [data-lg-choice]");
    if (!mine) return;
    const on = chosen() && !!st()?.unlocked;
    mine.classList.toggle("is-selected", on);
    mine.setAttribute("aria-checked", String(on));
    const theme = typeof readTriplemTheme === "function" ? readTriplemTheme() : root.dataset.triplemTheme;
    document.querySelectorAll("#themeDropdown [data-theme-choice]").forEach(b => {
      const sel = !on && b.dataset.themeChoice === (st()?.unlocked ? theme : "default");
      b.classList.toggle("is-selected", sel);
      b.setAttribute("aria-checked", String(sel));
    });
  }

  // Dialogs of these sections (side panels and centred ones) get the glass surface.
  const SHEETS = ["entryModal", "editModal", "loanTransactionDetailModal", "loanPdfSelectionModal", "installmentPlanModal",
    "installmentEditModal", "sectionDetailsModal", "expenseModal", "transferModal", "expenseAccountDetailsModal", "walletLogoPickerModal"];
  function markSheets(on){ SHEETS.forEach(id => document.getElementById(id)?.classList.toggle("lg-sheet", on)); }

  let before = false;
  global.addEventListener("triplem:home-style-changed", () => {
    const now = chosen();
    if (now === before) return;
    before = now;
    refresh();
    if (!now) redrawExpenses();
  });
  /** The wallets are drawn again with or without the glass summary. */
  function redrawExpenses(){
    try {
      const s = st();
      if (!s?.unlocked || typeof renderExpenseOverviewWallets !== "function") return;
      if (s.expenseLazy) s.expenseLazy.walletsDirty = true;
      if (document.body.dataset.workspaceSection === "expenses") renderExpenseOverviewWallets();
    } catch (_) {}
  }
  /** After sign-in, Home is drawn: read the saved choice then. */
  function onHome(){
    const now = chosen();
    if (now !== before) { before = now; refresh(); if (!now) redrawExpenses(); }
    else if (now) { start(); sync(); }
  }

  // The theme menu was built before this file was read.
  mountMenu(document.getElementById("themeDropdown"));

  global.TriplemLiquidGlass = {
    EDITION, VERSION, SECTIONS, chosen, ready, active: () => active, refresh, onHome, iconSrc, decorateHome, expenseSummaryHtml, mountMenu, markMenu
  };
})(typeof window !== "undefined" ? window : globalThis);
