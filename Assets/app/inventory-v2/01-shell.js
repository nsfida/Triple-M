/* Triplem VIP Inventory 2.0 - full-screen application shell.
 *
 * Opens inside the existing Triplem VIP session (no new window, no second login)
 * and returns to the home screen with the Home button, without reloading. When a barcode
 * scan opened it, the button returns to exactly the section that was open before.
 * Every open asks the server (app_inv2_context), so a user whose access was
 * switched off cannot use the app by calling it directly.
 */
(function () {
  "use strict";

  const NAV = [
    { group: "Sell" },
    { key: "dashboard", label: "Dashboard", icon: "fa-table-cells-large" },
    { key: "pos", label: "Point of Sale", icon: "fa-cash-register", can: "sell" },
    { key: "orders", label: "Sales", icon: "fa-bag-shopping" },
    { key: "invoices", label: "Invoices", icon: "fa-file-invoice" },
    { key: "receipts", label: "Receipts", icon: "fa-receipt" },
    { key: "returns", label: "Returns & Refunds", icon: "fa-rotate-left" },
    { key: "register", label: "Cash Register", icon: "fa-inbox", can: "registers" },
    { group: "Stock" },
    { key: "products", label: "Products", icon: "fa-box-open" },
    { key: "categories", label: "Categories", icon: "fa-layer-group" },
    { key: "stock", label: "Stock Management", icon: "fa-warehouse" },
    { key: "purchases", label: "Purchases", icon: "fa-truck-ramp-box" },
    { key: "labels", label: "Labels & Barcodes", icon: "fa-tags" },
    { group: "People" },
    { key: "customers", label: "Customers", icon: "fa-user-group" },
    { key: "suppliers", label: "Suppliers", icon: "fa-handshake" },
    { key: "outstanding", label: "Outstanding Balances", icon: "fa-scale-balanced" },
    { group: "Control" },
    { key: "reports", label: "Reports & Analytics", icon: "fa-chart-column", can: "reports" },
    { key: "activity", label: "Activity History", icon: "fa-clock-rotate-left", can: "activity" },
    { key: "settings", label: "Settings", icon: "fa-gear" }
  ];
  const ALIAS = { documents: "invoices" };                       // names used by earlier links

  // Phone tab bar: the most used sections; "Menu" opens the full list.
  const TABS = [
    { key: "dashboard", label: "Home", icon: "fa-table-cells-large" },
    { key: "pos", label: "Sell", icon: "fa-cash-register" },
    { key: "orders", label: "Sales", icon: "fa-bag-shopping" },
    { key: "products", label: "Products", icon: "fa-box-open" },
    { key: "menu", label: "Menu", icon: "fa-bars" }
  ];
  const RAIL = "(max-width: 1100px)";
  const S = { root: null, ctx: null, view: "dashboard", dirty: false, offline: false, prevOverflow: "", back: "", openHooks: [], ready: null };
  // Sections built in later phases register here: VIEWS[key] = { render(el, api) }.
  const VIEWS = {};
  let readyHook = null;
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const st = () => (typeof state !== "undefined" ? state : null);

  function isOpen() { return !!(S.root && !S.root.hidden); }

  /** opts.view: section to show; opts.back: opened by a scan from this section, the Home button returns there. */
  function open(opts = {}) {
    if (isOpen()) { if (opts.view && opts.view !== S.view) show(opts.view, opts); return S.ready || Promise.resolve(); }
    S.back = opts.back || ""; if (opts.view) S.view = opts.view;
    S.ready = start(opts); return S.ready;
  }
  async function start(opts) {
    build();
    S.root.hidden = false;
    S.prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.classList.add("tm-inv2-open");
    document.getElementById("app")?.setAttribute("aria-hidden", "true");
    paintBack(); cover();
    S.root.querySelector("[data-inv2-content]").innerHTML = `<div class="inv2-loading" role="status"><i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> Opening Inventory 2.0…</div>`;
    setTimeout(() => S.root.querySelector(".inv2-home")?.focus(), 30);
    // The last known setup is shown at once; the server is asked at the same time and closes the app when access was switched off.
    const known = window.TriplemInv2?.cachedBoot?.(), hook = (async () => { try { if (readyHook) await readyHook(S.ctx); } catch (e) { console.error(e); if (!known) S.bootError = e; } })();
    const ready = Promise.all([loadContext(), hook]).then(() => { if (!isOpen()) return; paintNav(); S.openHooks.forEach(f => { try { f(); } catch (e) { console.error(e); } }); });
    if (!known?.settings) await ready; else paintNav();
    if (!isOpen()) return;
    show(S.view, { ...opts, force: true });
  }

  async function loadContext() {
    const u = st()?.sessionUser || {};
    const fallback = { business_name: u.company_name || u.display_name || u.username || "", user_name: u.display_name || u.username || "", team_title: u.team_title || "", is_owner: !u.team_owner_id };
    if (navigator.onLine === false || typeof supabaseRpc !== "function") { S.offline = true; S.ctx = S.ctx || fallback; paintIdentity(); return; }
    try {
      S.ctx = await supabaseRpc("app_inv2_context", {}, { offlineCache: false });
      S.offline = false;
      paintIdentity();
    } catch (e) {
      const msg = String(e?.message || e || "");
      if (/not enabled/i.test(msg) || /Authentication required/i.test(msg)) {
        close({ force: true });
        try { await window.TriplemInventoryV2?.refreshAccess?.(true); } catch (_) {}
        alert(/not enabled/i.test(msg) ? "Inventory 2.0 is not enabled for this account." : "Please sign in again.");
        return;
      }
      S.offline = true; S.ctx = S.ctx || fallback; paintIdentity();
    }
  }

  function close(opts = {}) {
    if (!S.root || S.root.hidden) return true;
    if (S.dirty && !opts.force && !confirm("You have unsaved changes in Inventory 2.0. Leave and discard them?")) return false;
    S.dirty = false;
    uncover();
    S.root.hidden = true;
    document.body.style.overflow = S.prevOverflow || "";
    document.documentElement.classList.remove("tm-inv2-open");
    document.getElementById("app")?.removeAttribute("aria-hidden");
    return true;
  }

  // A scan can arrive while a window of another section is open (for example a half-filled expense). Inventory 2.0 is then
  // laid over it and the window underneath is paused, so its entries, focus and keyboard shortcuts stay untouched.
  function cover() {
    S.root.style.zIndex = ""; if (!S.back) return; let top = 9000; S.paused = [];
    for (const el of document.body.children) {
      if (el === S.root || !(el instanceof HTMLElement) || /^(SCRIPT|STYLE|LINK|TEMPLATE)$/.test(el.tagName) || el.id === "app" || el.inert) continue; const c = getComputedStyle(el), z = Number(c.zIndex);
      if (c.position !== "fixed" || c.display === "none" || c.visibility === "hidden" || !(z >= 9000) || c.pointerEvents === "none") continue; top = Math.max(top, z); el.inert = true; S.paused.push(el);
    }
    if (top > 9000) S.root.style.zIndex = String(top + 1);
  }
  function uncover() { (S.paused || []).forEach(el => { el.inert = false; }); S.paused = []; if (S.root) S.root.style.zIndex = ""; }

  function goHome() {
    if (!close()) return;
    if (S.back) { S.back = ""; return; }                        // back to the section the scan came from, untouched
    try { if (typeof activate === "function") activate("home"); } catch (_) {}
  }
  function paintBack() {
    const b = S.root?.querySelector(".inv2-home"); if (!b) return; const t = S.back ? `Back to ${S.back}` : "Back to Triplem VIP home";
    b.title = t; b.setAttribute("aria-label", t); b.innerHTML = `<i class="fa-solid ${S.back ? "fa-arrow-left" : "fa-house"}" aria-hidden="true"></i>`;
  }
  // Sections a team member may not use are not shown; the server refuses them as well.
  function paintNav() {
    const can = k => { try { return !k || window.TriplemInv2?.can?.(k) !== false; } catch (_) { return true; } };
    NAV.filter(n => n.key).forEach(n => S.root.querySelectorAll(`[data-inv2-view="${n.key}"],[data-inv2-tab="${n.key}"]`).forEach(b => { b.hidden = !can(n.can); }));
    S.root.querySelectorAll(".inv2-nav-group").forEach(g => { let e = g.nextElementSibling, any = false; while (e && !e.classList.contains("inv2-nav-group")) { any = any || !e.hidden; e = e.nextElementSibling; } g.hidden = !any; });
    paintAlerts();
  }

  function build() {
    if (S.root) return;
    const root = document.createElement("div");
    root.id = "inv2App";
    root.className = "inv2-app";
    root.hidden = true;
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", "Inventory 2.0");
    root.innerHTML = `
      <aside class="inv2-sidebar" aria-label="Inventory 2.0 sections">
        <div class="inv2-brand">
          <img src="Assets/logo/logo.webp" alt="" class="inv2-brand-logo" width="40" height="40" decoding="async">
          <div class="inv2-brand-text"><strong>Triplem VIP</strong><span>Inventory 2.0</span></div>
        </div>
        <nav class="inv2-nav">
          ${NAV.map(n => n.group ? `<div class="inv2-nav-group">${esc(n.group)}</div>` : `<button type="button" class="inv2-nav-item" data-inv2-view="${n.key}" title="${esc(n.label)}"><i class="fa-solid ${n.icon}" aria-hidden="true"></i><span>${esc(n.label)}</span></button>`).join("")}
        </nav>
        <div class="inv2-identity" data-inv2-identity>
          <div class="inv2-avatar" aria-hidden="true"><i class="fa-solid fa-store"></i></div>
          <div class="inv2-identity-text"><strong data-inv2-business>&nbsp;</strong><span data-inv2-user>&nbsp;</span></div>
        </div>
      </aside>
      <div class="inv2-scrim" data-inv2-scrim></div>
      <div class="inv2-main">
        <header class="inv2-topbar">
          <button type="button" class="inv2-icon-btn inv2-home" title="Back to Triplem VIP home" aria-label="Back to Triplem VIP home"><i class="fa-solid fa-house" aria-hidden="true"></i></button>
          <button type="button" class="inv2-icon-btn inv2-menu" title="Show or hide the menu" aria-label="Show or hide the menu" aria-expanded="true"><i class="fa-solid fa-bars" aria-hidden="true"></i></button>
          <label class="inv2-search"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input type="search" placeholder="Search products, barcodes, orders, customers…" aria-label="Search Inventory 2.0" data-inv2-search></label>
          <button type="button" class="inv2-sync-pill" data-inv2-sync hidden></button>
          <button type="button" class="inv2-icon-btn" data-inv2-alerts title="Inventory alerts" aria-label="Inventory alerts"><i class="fa-regular fa-bell" aria-hidden="true"></i><b class="inv2-dot" data-inv2-alert-count hidden></b></button>
          <button type="button" class="inv2-icon-btn" data-inv2-help title="Help" aria-label="Help"><i class="fa-regular fa-circle-question" aria-hidden="true"></i></button>
          <label class="inv2-outlet"><span class="inv2-sr">Outlet</span><select class="inv2-outlet-select" data-inv2-outlet aria-label="Outlet" disabled><option>All locations</option></select></label>
        </header>
        <main class="inv2-content" data-inv2-content tabindex="-1"></main>
        <nav class="inv2-tabbar" aria-label="Inventory 2.0 quick navigation">
          ${TABS.map(t => `<button type="button" data-inv2-tab="${t.key}"><i class="fa-solid ${t.icon}" aria-hidden="true"></i><span>${esc(t.label)}</span></button>`).join("")}
        </nav>
      </div>
      <div class="inv2-notices" data-inv2-notices aria-live="polite"></div>`;
    document.body.appendChild(root);
    S.root = root;

    root.querySelector(".inv2-home").addEventListener("click", goHome);
    root.querySelectorAll("[data-inv2-view]").forEach(b => b.addEventListener("click", () => { show(b.dataset.inv2View); if (window.matchMedia(RAIL).matches) toggleMenu(false); }));
    root.querySelectorAll("[data-inv2-tab]").forEach(b => b.addEventListener("click", () => { if (b.dataset.inv2Tab === "menu") toggleMenu(true); else show(b.dataset.inv2Tab); }));
    // Escape belongs to Inventory 2.0 while it is open; the section underneath must not close its windows.
    window.addEventListener("keydown", e => {
      if (e.key !== "Escape" || !isOpen()) return; e.stopImmediatePropagation(); e.preventDefault();
      const w = [...root.querySelectorAll(".inv2-dialog-wrap")].pop(); if (w) { w.querySelector(".inv2-dialog-head [data-close]")?.click(); return; }
      const m = root.querySelector(".inv2-menu-pop:not([hidden])"); if (m) { m.hidden = true; return; } if (root.classList.contains("inv2-menu-open")) toggleMenu(false);
    }, true);
    root.querySelector(".inv2-menu").addEventListener("click", () => toggleMenu());
    root.querySelector("[data-inv2-scrim]").addEventListener("click", () => toggleMenu(false));
    root.querySelector("[data-inv2-search]").addEventListener("keydown", ev => {
      if (ev.key !== "Enter") return;
      ev.preventDefault();
      const q = ev.currentTarget.value.trim();
      window.TriplemInv2Activity?.search ? window.TriplemInv2Activity.search(q) : show("products", { query: q });
    });
    root.querySelector("[data-inv2-sync]").addEventListener("click", () => window.TriplemInv2Offline?.openCenter());
    root.querySelector("[data-inv2-alerts]").addEventListener("click", () => window.TriplemInv2Activity?.alerts());
    root.querySelector("[data-inv2-help]").addEventListener("click", () => window.TriplemInv2Activity?.help());
    window.addEventListener("online", () => { if (isOpen()) loadContext(); });
    window.addEventListener("offline", () => { if (isOpen()) { S.offline = true; paintIdentity(); } });
  }

  function toggleMenu(force) {
    // Phone and tablet: the menu opens over the page. Computer: the sidebar folds to icons.
    const narrow = window.matchMedia(RAIL).matches;
    const cls = narrow ? "inv2-menu-open" : "inv2-collapsed";
    const on = typeof force === "boolean" ? (narrow ? force : !force) : !S.root.classList.contains(cls);
    S.root.classList.toggle(cls, on);
    S.root.querySelector(".inv2-menu")?.setAttribute("aria-expanded", String(narrow ? on : !on));
  }

  function paintIdentity() {
    if (!S.root) return;
    const c = S.ctx || {};
    S.root.querySelector("[data-inv2-business]").textContent = c.business_name || "";
    S.root.querySelector("[data-inv2-user]").textContent = [c.user_name, c.is_owner ? "Owner" : (c.team_title || "Team member")].filter(Boolean).join(" · ");
  }

  function toast(msg) {
    if (typeof showEntryConfirmation === "function") { try { showEntryConfirmation(msg, "info"); return; } catch (_) {} }
    alert(msg);
  }

  /** A small message inside Inventory 2.0 with optional buttons. Returns false when the app is closed. */
  function notice({ title = "", text = "", tone = "", icon = "fa-circle-info", actions = [], ms = 0, id = "" }) {
    const box = S.root?.querySelector("[data-inv2-notices]"); if (!box || !isOpen()) { toast([title, text].filter(Boolean).join(". ")); return true; }
    if (id) box.querySelector(`[data-nid="${id}"]`)?.remove(); while (box.children.length > 2) box.firstElementChild.remove();
    const n = document.createElement("div"); n.className = `inv2-notice ${tone}`; if (id) n.dataset.nid = id;
    n.innerHTML = `<i class="fa-solid ${icon}" aria-hidden="true"></i><div>${title ? `<strong dir="auto">${esc(title)}</strong>` : ""}${text ? `<span dir="auto">${esc(text)}</span>` : ""}${actions.length ? `<div class="inv2-notice-acts">${actions.map(([l], i) => `<button type="button" class="inv2-btn small" data-na="${i}">${esc(l)}</button>`).join("")}</div>` : ""}</div><button type="button" class="inv2-notice-x" aria-label="Close"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>`;
    n.querySelector(".inv2-notice-x").addEventListener("click", () => n.remove()); n.querySelectorAll("[data-na]").forEach(b => b.addEventListener("click", () => { n.remove(); actions[Number(b.dataset.na)][1](); }));
    box.appendChild(n); const t = ms || (actions.length ? 14000 : 4200); setTimeout(() => n.remove(), t); return true;
  }
  function paintAlerts() {
    const a = window.TriplemInv2?.boot?.()?.alerts || {}, n = Number(a.low || 0) + Number(a.out || 0) + Number(a.expiring || 0) + Number(a.overdue || 0) + Number(window.TriplemInv2?.boot?.()?.sync_issues || 0);
    const b = S.root?.querySelector("[data-inv2-alert-count]"); if (b) { b.hidden = !n; b.textContent = n > 99 ? "99+" : String(n); }
  }

  function show(view, opts = {}) {
    if (!S.root) return;
    view = ALIAS[view] || view;
    if (!NAV.some(n => n.key === view)) view = "dashboard";
    if ((view !== S.view || opts.query) && S.dirty && !opts.force && !confirm("Leave this screen and discard unsaved changes?")) return;
    S.dirty = false;
    S.view = view;
    S.root.querySelectorAll("[data-inv2-view]").forEach(b => { const on = b.dataset.inv2View === view; b.classList.toggle("active", on); if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
    S.root.querySelectorAll("[data-inv2-tab]").forEach(b => { const on = b.dataset.inv2Tab === view; b.classList.toggle("active", on); if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
    const content = S.root.querySelector("[data-inv2-content]");
    content.scrollTop = 0;
    const custom = VIEWS[view];
    if (custom && typeof custom.render === "function") {
      content.innerHTML = "";
      try { const r = custom.render(content, { ...opts, ctx: S.ctx, offline: S.offline }); if (r && r.catch) r.catch(e => showError(content, e)); }
      catch (e) { showError(content, e); }
      return;
    }
    content.innerHTML = `<div class="inv2-empty"><i class="fa-solid fa-puzzle-piece" aria-hidden="true"></i><p>This section could not be loaded.</p><small>Reload the page to get the current version.</small></div>`;
  }

  function showError(content, e) {
    console.error(e);
    const off = window.TriplemInv2Offline?.isNetworkError?.(e);
    content.innerHTML = "";
    if (off) { content.innerHTML = `<div class="inv2-empty"><i class="fa-solid fa-plane-slash" aria-hidden="true"></i><p>This section needs the connection.</p><small>The point of sale, sales, receipts, products and the cash register keep working offline.</small><button type="button" class="inv2-btn" data-again>Try again</button></div>`; content.querySelector("[data-again]").addEventListener("click", () => show(S.view, { force: true })); return; }
    content.insertAdjacentHTML("afterbegin", `<div class="inv2-alert inv2-alert-error" role="alert"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i> ${esc(e?.message || e)}</div>`);
  }

  function onAccessChanged(a) { if (isOpen() && !(a && a.v2_enabled)) close({ force: true }); }

  function register(key, view) { VIEWS[key] = view; }
  function onReady(fn) { readyHook = fn; }
  function onOpen(fn) { S.openHooks.push(fn); }
  function root() { return S.root; }
  function current() { return S.view; }
  function context() { return S.ctx; }
  function isOffline() { return S.offline; }

  window.TriplemInventoryV2Shell = { open, close, isOpen, show, onAccessChanged, setDirty: v => { S.dirty = !!v; }, register, onReady, onOpen, notice, paintNav, paintAlerts, label: () => (NAV.find(n => n.key === S.view) || {}).label || "", root, current, context, isOffline, toast, esc };
})();
