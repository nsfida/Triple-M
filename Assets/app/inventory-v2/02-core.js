/* Triplem VIP Inventory 2.0 - Phase 3 core: data access, local cache, setup, dashboard
 * figures, settings (locations, units, categories, stock policy), icons and dialogs.
 *
 * Server functions (migration 217) are the authority for every change. The small
 * bootstrap (settings, locations, categories, brands, units) is cached per business so
 * the app opens quickly; it is refreshed once per opening and after each change.
 * No polling.
 */
(function () {
  "use strict";
  const Shell = () => window.TriplemInventoryV2Shell;
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const st = () => (typeof state !== "undefined" ? state : null);
  const ownerKey = () => { const u = st()?.sessionUser; return u ? (u.team_owner_id || u.id) : "anon"; };
  const CACHE = "triplem-inv2-boot-v1";
  const LOC_KEY = "triplem-inv2-location-v1";

  const D = { boot: null, icons: null, location: "", summary: null };

  // ---- server --------------------------------------------------------------------------------
  // These functions return a JSON list. The shared RPC helper turns a one-item list into the item itself,
  // so the list is restored here (otherwise a single product or movement would look like "nothing").
  const LIST_RPCS = new Set(["app_inv2_pos_items", "app_inv2_movements", "app_inv2_registers", "app_inv2_register_save", "app_inv2_staff_list", "app_inv2_staff_save", "app_inv2_reorder", "app_inv2_similar_products", "app_inv2_approvers", "app_inv2_products_export", "app_inv2_offline_docs"]);
  // Rules the server answers with a code, so the app can react (ask a manager, open the register ...).
  const CODED = /^(NEEDS_APPROVAL|REGISTER_REQUIRED|REGISTER_CLOSED|REGISTER_OPEN|CHANGED_MEANWHILE|APPROVAL_EXPIRED)(?::([a-z_]+))?:\s*([\s\S]+)$/;
  function coded(e) {
    const m = CODED.exec(String(e?.message || e || "")); if (!m) return e;
    const x = new Error(m[3]); x.code = m[1]; x.perm = m[2] || ""; return x;
  }
  async function rpc(name, args = {}) {
    if (typeof supabaseRpc !== "function") throw new Error("Not connected");
    let r; try { r = await supabaseRpc(name, args, { offlineCache: false }); } catch (e) {
      if (window.TriplemInv2Offline?.isNetworkError(e)) { const x = new Error("No connection to the server. This works again when you are back online."); x.network = true; x.cause = e; throw x; }
      if (/could not find the function|PGRST202/i.test(String(e?.message || "")) && Number(D.boot?.version || 0) < 259) throw new Error("The database update 259 is not installed yet.");
      throw coded(e);
    }
    if (LIST_RPCS.has(name)) return Array.isArray(r) ? r : (r && typeof r === "object" ? [r] : []);
    if (name === "app_inv2_duplicates") return !Array.isArray(r) ? [] : r.length && !Array.isArray(r[0]) ? [r] : r;
    return r;
  }
  const opId = () => (crypto?.randomUUID ? crypto.randomUUID() : `op-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`);

  function readCache() { try { return JSON.parse(localStorage.getItem(CACHE) || "{}")[ownerKey()] || null; } catch (_) { return null; } }
  function writeCache(b) { try { const all = JSON.parse(localStorage.getItem(CACHE) || "{}"); all[ownerKey()] = b; localStorage.setItem(CACHE, JSON.stringify(all)); } catch (_) {} }

  async function loadBoot(force = false) {
    if (D.boot && !force) return D.boot;
    if (!D.boot) D.boot = readCache();
    if (navigator.onLine === false) { readLocation(); paintOutlets(); booted(); return D.boot; }
    try { D.boot = await rpc("app_inv2_bootstrap"); }
    catch (e) { if (D.boot && window.TriplemInv2Offline?.isNetworkError(e)) { readLocation(); paintOutlets(); booted(); return D.boot; } throw e; }
    writeCache(D.boot);
    readLocation(); paintOutlets(); booted();
    return D.boot;
  }
  function readLocation() {
    try { D.location = JSON.parse(localStorage.getItem(LOC_KEY) || "{}")[ownerKey()] || ""; } catch (_) { D.location = ""; }
    if (D.location && !(D.boot?.locations || []).some(l => l.id === D.location && l.is_active)) D.location = "";
  }
  function setBoot(b) { D.boot = b; writeCache(b); paintOutlets(); booted(); }
  function booted() { window.dispatchEvent(new CustomEvent("triplem:inv2-boot")); }

  const settings = () => D.boot?.settings || null;
  const currency = () => settings()?.currency || preferredCurrency();
  // The user's allowed currencies (Admin > Edit > currencies); Bitcoin is not a shop currency.
  function allowedCurrencies() {
    let list = [];
    try { list = typeof getAllowedCurrencies === "function" ? getAllowedCurrencies() : []; } catch (_) {}
    if (!list.length) { const c = st()?.sessionUser?.settings?.Currency; list = Array.isArray(c) ? c : (c ? [c] : []); }
    list = [...new Set(list.map(c => String(c).toUpperCase()))].filter(c => c && c !== "BTC" && c !== "ALL");
    return list.length ? list : ["AED"];
  }
  function preferredCurrency() {
    const list = allowedCurrencies();
    let page = "";
    try { page = typeof getPageCurrencySelection === "function" ? String(getPageCurrencySelection() || "").toUpperCase() : ""; } catch (_) {}
    return list.includes(page) ? page : (list.includes("AED") ? "AED" : list[0]);
  }
  const activeLocations = () => (D.boot?.locations || []).filter(l => l.is_active);
  const location = () => D.location;
  const canEdit = () => !!D.boot?.can_edit;
  const canDelete = () => !!D.boot?.can_delete;
  const isOwner = () => !!D.boot?.is_owner;
  /** Database part of the retail upgrade (migration 259) is installed. */
  const upgraded = () => Number(D.boot?.version || 0) >= 259;
  /** What the signed-in person may do. The server checks the same again. */
  function can(key) {
    const p = D.boot?.perms; if (p && typeof p[key] === "boolean") return p[key];
    if (isOwner()) return true;
    if (key === "edit_prices") return !!settings()?.staff_price_change; if (key === "view_costs" || key === "view_profits") return !!settings()?.staff_view_costs;
    if (["void", "registers_manage", "activity"].includes(key)) return canDelete(); if (key === "settings") return false;
    return ["reports", "printers"].includes(key) || canEdit();
  }
  const maxDiscount = () => (D.boot?.max_discount != null ? Number(D.boot.max_discount) : isOwner() ? 100 : Number(settings()?.staff_max_discount_pct ?? 10));
  /** Shared settings of the business: config("tax", "default_rate", 5). */
  function config(section, key, fallback) { const c = settings()?.config?.[section]; if (key === undefined) return c ?? fallback; const v = c?.[key]; return v === undefined || v === null || v === "" ? fallback : v; }
  const TZ = { AED: "Asia/Dubai", SAR: "Asia/Riyadh", PKR: "Asia/Karachi", INR: "Asia/Kolkata" };
  const timezone = () => config("timezone") || TZ[settings()?.currency] || "UTC";
  /** The business day (not the UTC day): between midnight and 4 am a sale in Dubai belongs to the new day. */
  // Read from the parts, not from the text: on the Arabic and Urdu pages dates are written in another order.
  function today(at = new Date()) {
    try {
      const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: timezone(), year: "numeric", month: "2-digit", day: "2-digit", numberingSystem: "latn", calendar: "gregory" }).formatToParts(at).map(x => [x.type, x.value]));
      const d = `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`; if (/^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
    } catch (_) {}
    return at.toISOString().slice(0, 10);
  }

  function setLocation(id) {
    D.location = id || "";
    try { const all = JSON.parse(localStorage.getItem(LOC_KEY) || "{}"); all[ownerKey()] = D.location; localStorage.setItem(LOC_KEY, JSON.stringify(all)); } catch (_) {}
  }

  function paintOutlets() {
    const sel = Shell()?.root()?.querySelector("[data-inv2-outlet]");
    if (!sel) return;
    const locs = activeLocations();
    sel.innerHTML = `<option value="">All locations</option>` + locs.map(l => `<option value="${esc(l.id)}">${esc(l.name)}${l.kind === "warehouse" ? " (warehouse)" : ""}</option>`).join("");
    sel.value = D.location;
    sel.disabled = locs.length === 0;
    if (!sel.dataset.bound) {
      sel.dataset.bound = "1";
      sel.addEventListener("change", () => { setLocation(sel.value); D.summary = null; Shell()?.show(Shell().current(), { force: true }); });
    }
  }

  const FMT = {};
  // ---- formatting ------------------------------------------------------------------------------
  function money(v, cur = currency()) {
    const n = Number(v || 0);
    try { return (FMT[cur] ||= new Intl.NumberFormat(undefined, { style: "currency", currency: cur, maximumFractionDigits: 2 })).format(n); }
    catch (_) { return `${cur} ${n.toFixed(2)}`; }
  }
  const qty = v => { const n = Number(v || 0); return Number.isInteger(n) ? String(n) : n.toFixed(3).replace(/0+$/, "").replace(/\.$/, ""); };
  const dateTime = v => { try { return new Date(v).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }); } catch (_) { return String(v || ""); } };

  // ---- icons -------------------------------------------------------------------------------------
  async function icons() {
    if (D.icons) return D.icons;
    const res = await fetch("Assets/inventory-v2/icons/icon-manifest.json", { cache: "force-cache" });
    D.icons = await res.json();
    return D.icons;
  }
  function iconFile(id) {
    const m = /^([a-z]+)\/([a-z0-9-]+)$/.exec(String(id || ""));
    return m ? `Assets/inventory-v2/icons/categories/${m[1]}/${m[2]}.svg` : "Assets/inventory-v2/icons/categories/general/package.svg";
  }
  function iconHtml(id, cls = "") {
    // The url is written directly on the element (not through a CSS variable) so it resolves against
    // the page, not against the stylesheet folder.
    const u = esc(iconFile(id));
    return `<span class="inv2-ico ${cls}" style="-webkit-mask-image:url('${u}');mask-image:url('${u}')" aria-hidden="true"></span>`;
  }

  // ---- dialogs ---------------------------------------------------------------------------------
  // Opens a sheet inside the Inventory 2.0 app. Returns {el, close}. onSubmit(form) may throw.
  function dialog({ title, subtitle = "", body, submitLabel = "Save", wide = false, onSubmit, onOpen, danger = false }) {
    const host = Shell().root();
    const wrap = document.createElement("div");
    wrap.className = "inv2-dialog-wrap";
    wrap.innerHTML = `
      <div class="inv2-dialog-backdrop" data-close></div>
      <form class="inv2-dialog${wide ? " wide" : ""}" role="dialog" aria-modal="true" aria-labelledby="inv2DlgTitle" novalidate>
        <header class="inv2-dialog-head"><div><h2 id="inv2DlgTitle">${esc(title)}</h2>${subtitle ? `<p>${esc(subtitle)}</p>` : ""}</div>
          <button type="button" class="inv2-icon-btn" data-close aria-label="Close"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></header>
        <div class="inv2-dialog-body">${body}</div>
        <p class="inv2-form-error" role="alert" data-error></p>
        <footer class="inv2-dialog-foot">
          <button type="button" class="inv2-btn" data-close>Cancel</button>
          ${onSubmit ? `<button type="submit" class="inv2-btn ${danger ? "danger" : "primary"}" data-submit>${esc(submitLabel)}</button>` : ""}
        </footer>
      </form>`;
    host.appendChild(wrap);
    const form = wrap.querySelector("form");
    let dirty = false;
    form.addEventListener("input", () => { dirty = true; });
    const close = (force = false) => {
      if (!force && dirty && onSubmit && !confirm("Discard the changes in this form?")) return;
      wrap.remove(); Shell().setDirty(false);
    };
    wrap.querySelectorAll("[data-close]").forEach(b => b.addEventListener("click", () => close()));
    wrap.addEventListener("keydown", e => {
      if (e.key === "Tab") {                                                     // the keyboard stays inside the open window
        const els = [...wrap.querySelectorAll("button, input, select, textarea, a[href], summary")].filter(x => !x.disabled && x.offsetParent !== null); if (!els.length) return;
        const first = els[0], last = els[els.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
    form.addEventListener("submit", async e => {
      e.preventDefault();
      if (!onSubmit) return;
      const btn = form.querySelector("[data-submit]"); const err = form.querySelector("[data-error]");
      err.textContent = ""; btn.disabled = true; btn.classList.add("busy");
      try { await onSubmit(form); close(true); }
      catch (ex) { err.textContent = ex?.message || String(ex); }
      finally { btn.disabled = false; btn.classList.remove("busy"); }
    });
    if (onOpen) onOpen(form, { close });
    // Focus the first field on computers; on touch screens the keyboard would cover the sheet.
    setTimeout(() => { if (window.matchMedia("(pointer: fine)").matches) form.querySelector("input:not([type=hidden]):not([disabled]), select, textarea")?.focus(); else form.querySelector("[data-close]")?.focus({ preventScroll: true }); }, 30);
    return { el: form, close };
  }

  async function iconPicker(current) {
    const lib = await icons();
    return new Promise(resolve => {
      let chosen = current || "";
      const cats = Object.entries(lib.categories);
      const grid = list => list.map(it => `<button type="button" class="inv2-icon-cell${it.id === chosen ? " active" : ""}" data-icon="${esc(it.id)}" title="${esc(it.label)}" aria-label="${esc(it.label)}">${iconHtml(it.id)}</button>`).join("");
      const all = cats.flatMap(([, c]) => c.icons);
      const d = dialog({
        title: "Choose an icon", subtitle: `${lib.count} icons included with Triplem VIP · works offline`, wide: true, submitLabel: "Use icon",
        body: `<div class="inv2-icon-tools"><input type="search" class="inv2-input" placeholder="Search icons (milk, phone, shirt…)" data-q aria-label="Search icons">
          <select class="inv2-input" data-cat aria-label="Icon category"><option value="">All categories</option>${cats.map(([k, c]) => `<option value="${esc(k)}">${esc(c.label)}</option>`).join("")}</select></div>
          <div class="inv2-icon-grid" data-grid>${grid(all)}</div>`,
        onOpen(form) {
          const g = form.querySelector("[data-grid]"), q = form.querySelector("[data-q]"), c = form.querySelector("[data-cat]");
          const filter = () => {
            const t = q.value.trim().toLowerCase(), k = c.value;
            g.innerHTML = grid((k ? lib.categories[k].icons : all).filter(it => !t || it.label.toLowerCase().includes(t) || it.tags.some(x => x.includes(t))));
          };
          q.addEventListener("input", filter); c.addEventListener("change", filter);
          g.addEventListener("click", e => { const b = e.target.closest("[data-icon]"); if (!b) return; chosen = b.dataset.icon; g.querySelectorAll(".active").forEach(x => x.classList.remove("active")); b.classList.add("active"); });
          g.addEventListener("dblclick", e => { if (e.target.closest("[data-icon]")) form.requestSubmit(); });
        },
        async onSubmit() { resolve(chosen); }
      });
      d.el.querySelectorAll("[data-close]").forEach(b => b.addEventListener("click", () => resolve(null)));
    });
  }

  // ---- setup -------------------------------------------------------------------------------------
  const BUSINESS_TYPES = [["general", "General retail"], ["grocery", "Grocery / supermarket"], ["electronics", "Electronics"], ["smartphones", "Mobile phones"],
    ["computers", "Computers & laptops"], ["perfumes", "Perfumes"], ["cosmetics", "Cosmetics"], ["fashion", "Clothing & fashion"], ["footwear", "Footwear"],
    ["hardware", "Hardware"], ["stationery", "Stationery"], ["automotive", "Auto parts"], ["furniture", "Furniture"], ["wholesale", "Wholesale / distribution"], ["other", "Other"]];

  function currencyOptions(sel) {
    return allowedCurrencies().map(c => `<option value="${esc(c)}"${c === sel ? " selected" : ""}>${esc(c)}</option>`).join("");
  }

  function renderSetup(el) {
    if (!isOwner()) {
      el.innerHTML = `<section class="inv2-card inv2-coming"><div class="inv2-empty"><i class="fa-solid fa-store" aria-hidden="true"></i><p>Inventory 2.0 has not been set up for this business yet.</p><small>Ask the business owner to open Inventory 2.0 once to complete the short setup.</small></div></section>`;
      return;
    }
    const cur = preferredCurrency();
    el.innerHTML = `
      <section class="inv2-card inv2-setup">
        <div class="inv2-setup-hero"><span class="inv2-setup-badge"><i class="fa-solid fa-wand-magic-sparkles" aria-hidden="true"></i></span>
          <div><h1>Set up Inventory 2.0</h1><p>Three quick choices. You can change the business type and add more outlets or warehouses later.</p></div></div>
        <form class="inv2-form-grid" data-setup novalidate>
          <label class="inv2-field">Type of business<select class="inv2-input" name="business_type">${BUSINESS_TYPES.map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join("")}</select><small>Only used to suggest sensible settings; every product type stays available.</small></label>
          <label class="inv2-field">Currency<select class="inv2-input" name="currency">${currencyOptions(cur)}</select><small>Prices and stock value are kept in this currency.</small></label>
          <label class="inv2-field wide">First outlet name<input class="inv2-input" name="location" maxlength="80" value="Main outlet" required></label>
          <p class="inv2-form-error wide" data-error role="alert"></p>
          <div class="wide inv2-form-actions"><button type="submit" class="inv2-btn primary"><i class="fa-solid fa-check" aria-hidden="true"></i> Start using Inventory 2.0</button></div>
        </form>
      </section>`;
    const form = el.querySelector("[data-setup]");
    form.addEventListener("submit", async e => {
      e.preventDefault();
      const btn = form.querySelector("button[type=submit]"); btn.disabled = true;
      try {
        setBoot(await rpc("app_inv2_setup", { p_business_type: form.business_type.value, p_currency: form.currency.value, p_location_name: form.location.value.trim() }));
        Shell().toast("Inventory 2.0 is ready. Add your first product.");
        Shell().show("products", { force: true });
      } catch (ex) { form.querySelector("[data-error]").textContent = ex.message || String(ex); btn.disabled = false; }
    });
  }

  // Sections that need setup first call this; returns true when it rendered the setup screen.
  function needsSetup(el) {
    if (settings()) return false;
    renderSetup(el);
    return true;
  }

  // ---- dialogs used by the settings centre and the categories section ---------------------------------
  function locationDialog(loc, el, after) {
    dialog({
      title: loc ? "Edit location" : "Add outlet or warehouse",
      body: `<div class="inv2-form-grid">
        <label class="inv2-field wide">Name<input class="inv2-input" name="name" maxlength="80" required value="${esc(loc?.name || "")}"></label>
        <label class="inv2-field">Type<select class="inv2-input" name="kind"><option value="outlet"${loc?.kind !== "warehouse" ? " selected" : ""}>Outlet (shop)</option><option value="warehouse"${loc?.kind === "warehouse" ? " selected" : ""}>Warehouse</option></select></label>
        <label class="inv2-field">Short code<input class="inv2-input" name="code" maxlength="12" value="${esc(loc?.code || "")}" placeholder="Optional"></label>
        <label class="inv2-field wide">Address<input class="inv2-input" name="address" maxlength="200" value="${esc(loc?.address || "")}" placeholder="Optional"></label>
        ${loc ? `<label class="inv2-check wide"><input type="checkbox" name="active"${loc.is_active ? " checked" : ""}> Open (untick to close a location that holds no stock)</label>` : ""}</div>`,
      async onSubmit(f) {
        if (!f.name.value.trim()) throw new Error("Enter a name.");
        await rpc("app_inv2_location_save", { p_id: loc?.id || null, p_name: f.name.value.trim(), p_kind: f.kind.value, p_code: f.code.value, p_address: f.address.value, p_is_active: loc ? f.active.checked : true });
        await loadBoot(true); after?.();
      }
    });
  }

  function categoryDialog(cat, el, after) {
    let icon = cat?.icon_id || "";
    dialog({
      title: cat ? "Edit category" : "Add category",
      body: `<div class="inv2-form-grid">
        <label class="inv2-field wide">Name<input class="inv2-input" name="name" maxlength="80" required value="${esc(cat?.name || "")}"></label>
        <div class="inv2-field wide">Icon<div class="inv2-icon-pick"><span data-preview>${iconHtml(icon || "general/category", "lg")}</span><button type="button" class="inv2-btn small" data-pick>Choose icon</button></div></div>
        ${cat ? `<label class="inv2-check wide"><input type="checkbox" name="active"${cat.is_active ? " checked" : ""}> Show this category</label>` : ""}</div>`,
      onOpen(f) { f.querySelector("[data-pick]").addEventListener("click", async () => { const r = await iconPicker(icon); if (r) { icon = r; f.querySelector("[data-preview]").innerHTML = iconHtml(icon, "lg"); } }); },
      async onSubmit(f) {
        if (!f.name.value.trim()) throw new Error("Enter a name.");
        await rpc("app_inv2_category_save", { p_id: cat?.id || null, p_name: f.name.value.trim(), p_icon_id: icon || null, p_parent_id: null, p_is_active: cat ? f.active.checked : true });
        await loadBoot(true); after?.();
      }
    });
  }

  function unitDialog(el, after) {
    dialog({
      title: "Add unit",
      body: `<div class="inv2-form-grid">
        <label class="inv2-field">Code<input class="inv2-input" name="code" maxlength="16" required placeholder="e.g. roll"></label>
        <label class="inv2-field">Name<input class="inv2-input" name="name" maxlength="40" required placeholder="e.g. Roll"></label>
        <label class="inv2-check wide"><input type="checkbox" name="dec"> Allow decimal quantities (for weight, length or volume)</label></div>`,
      async onSubmit(f) {
        if (!f.code.value.trim() || !f.name.value.trim()) throw new Error("Enter a code and a name.");
        await rpc("app_inv2_unit_save", { p_id: null, p_code: f.code.value.trim(), p_name: f.name.value.trim(), p_allow_decimal: f.dec.checked });
        await loadBoot(true); after?.();
      }
    });
  }

  // ---- wiring ---------------------------------------------------------------------------------
  function init() {
    const sh = Shell();
    if (!sh) return;
    sh.onReady(async () => { try { await loadBoot(true); } catch (e) { if (!D.boot) throw e; } });
  }

  window.TriplemInv2 = {
    rpc, opId, loadBoot, setBoot, settings, currency, activeLocations, location, setLocation, canEdit, canDelete, isOwner,
    upgraded, can, maxDiscount, config, today, timezone, coded,
    money, qty, dateTime, esc, icons, iconHtml, iconFile, iconPicker, dialog, needsSetup, invalidateSummary: () => { D.summary = null; },
    boot: () => D.boot, cachedBoot: () => { if (!D.boot) { D.boot = readCache(); if (D.boot) { readLocation(); booted(); } } return D.boot; },
    categoryDialog, locationDialog, unitDialog, currencyOptions, BUSINESS_TYPES
  };
  if (window.TriplemInventoryV2Shell) init(); else document.addEventListener("DOMContentLoaded", init);
})();
