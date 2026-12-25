/* Triplem VIP Inventory 2.0 - point of sale (retail upgrade).
 *
 * Works from the product list kept on this device, so a scan reaches the cart without waiting for the internet; the
 * server checks prices, discounts, stock, permissions and credit again when the sale is saved. Several carts can be open
 * at once; held carts are shared between tills. A scan anywhere in Triplem VIP arrives in scanAnywhere().
 *
 * Every sale is one call with an operation id made when the payment starts: pressing Pay again, a dropped reply or a
 * reload never charges twice. Without a connection the sale is stored on the device first and sent later with that id.
 * Printing starts after the sale is saved and cannot change it.
 */
(function () {
  "use strict";
  const I = () => window.TriplemInv2, Shell = () => window.TriplemInventoryV2Shell, Pr = () => window.TriplemInv2Print, Off = () => window.TriplemInv2Offline, Prn = () => window.TriplemInv2Printer, Scn = () => window.TriplemInv2Scanner, Reg = () => window.TriplemInv2Register;
  const isOnline = () => !Off() || Off().online();
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const r2 = v => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
  const CART_KEY = "triplem-inv2-cart-v1", CARTS_KEY = "triplem-inv2-carts-v2", PAGE = 60;
  const ownerKey = () => { const u = (typeof state !== "undefined" ? state : null)?.sessionUser; return u ? (u.team_owner_id || u.id) : "anon"; };
  const METHODS = [["cash", "Cash", "fa-money-bill-wave"], ["card", "Card", "fa-credit-card"], ["bank", "Bank transfer", "fa-building-columns"], ["wallet", "Wallet", "fa-wallet"], ["cheque", "Cheque", "fa-money-check"], ["other", "Other", "fa-circle-dot"]];
  const methods = () => { const on = I().config("payment_methods"); return METHODS.filter(([k]) => !Array.isArray(on) || on.includes(k)); };

  const P = { all: null, items: [], category: "", query: "", el: null, more: 0, sel: -1, last: null, lastDoc: null, heldCount: 0, busy: false, ready: null, unsub: null };
  const uid = () => I().opId();
  const emptyCart = () => ({ uid: uid(), id: null, source_id: null, source_no: "", customer: null, lines: [], discount: 0, disc_pct: null, notes: "", ex: null, wholesale: false });

  // ---- open carts (kept on this device until the sale is completed) ------------------------------------------
  function load() {
    if (P.all) return P.all;
    try { P.all = JSON.parse(localStorage.getItem(CARTS_KEY) || "{}")[ownerKey()] || null; } catch (_) {}
    if (!P.all?.carts?.length) {
      let old = null; try { old = JSON.parse(localStorage.getItem(CART_KEY) || "{}")[ownerKey()]; } catch (_) {}
      P.all = { active: 0, carts: [old?.lines?.length ? { ...emptyCart(), ...old, uid: uid() } : emptyCart()] };
    }
    P.all.active = Math.min(P.all.active || 0, P.all.carts.length - 1); return P.all;
  }
  const cart = () => load().carts[P.all.active];
  function saveCart() { try { const all = JSON.parse(localStorage.getItem(CARTS_KEY) || "{}"); all[ownerKey()] = P.all; localStorage.setItem(CARTS_KEY, JSON.stringify(all)); } catch (_) {} }
  function resetCart(id = cart().uid) { const a = load(), i = a.carts.findIndex(c => c.uid === id); if (i < 0) return; if (a.carts.length > 1) { a.carts.splice(i, 1); if (a.active >= i && a.active > 0) a.active--; } else a.carts[0] = emptyCart(); P.sel = -1; saveCart(); }
  function newCart(c = emptyCart()) { const a = load(); const free = a.carts.findIndex(x => !x.lines.length && !x.customer && !x.ex); if (free >= 0) { a.carts[free] = c; a.active = free; } else { if (a.carts.length >= 8) { Shell().toast("Eight carts are open. Finish or hold one first."); return false; } a.carts.push(c); a.active = a.carts.length - 1; } P.sel = -1; saveCart(); return true; }
  window.addEventListener("storage", e => { if (e.key === CARTS_KEY && !P.busy) { P.all = null; load(); if (P.el?.isConnected) drawCart(); } });       // the same till in a second tab

  // Same arithmetic as the server (app_inv2__line_amounts and the cart discount spread).
  function totals(c = cart()) {
    const gross = c.lines.map(l => r2(r2(l.qty * l.price) - r2(l.discount || 0))), G = r2(gross.reduce((a, b) => a + b, 0));
    const D = Math.min(c.disc_pct != null && c.disc_pct !== "" ? r2(G * Number(c.disc_pct) / 100) : r2(c.discount || 0), G);
    let given = 0, sub = 0, tax = 0, disc = 0; const rates = {};
    const rows = c.lines.map((l, i) => {
      const share = i === c.lines.length - 1 ? r2(D - given) : (G ? r2(D * gross[i] / G) : 0); given = r2(given + share);
      const g = r2(gross[i] - share), rate = Number(l.tax_rate || 0); let net, t;
      if (l.incl !== false) { net = r2(g / (1 + rate / 100)); t = r2(g - net); } else { net = g; t = r2(net * rate / 100); }
      sub += net; tax += t; disc += r2(l.discount || 0) + share; const k = rates[rate] || (rates[rate] = { rate, net: 0, tax: 0 }); k.net = r2(k.net + net); k.tax = r2(k.tax + t);
      return { net, tax: t, total: r2(net + t) };
    });
    const total = r2(sub + tax), back = c.ex ? r2(c.ex.value) : 0;
    return { rows, sub: r2(sub), tax: r2(tax), disc: r2(disc), total, gross: G, cartDisc: D, back, pay: r2(total - back), taxes: Object.values(rates).sort((a, b) => b.rate - a.rate) };
  }

  const settings = () => I().settings() || {};
  const loc = () => I().location() || settings().default_location_id;
  const locName = () => (I().activeLocations().find(l => l.id === loc()) || {}).name || "";
  const visible = () => !!P.el?.isConnected && Shell().isOpen() && Shell().current() === "pos";

  // ---- screen ------------------------------------------------------------------------------------------------
  function render(el) { P.ready = paint(el); return P.ready; }
  async function paint(el) {
    await I().loadBoot(); if (I().needsSetup(el)) return;
    if (!I().can("sell")) { el.innerHTML = `<div class="inv2-empty"><i class="fa-solid fa-lock" aria-hidden="true"></i><p>You do not have permission to sell.</p><small>The business owner can change this in Settings, Team.</small></div>`; return; }
    P.el = el; load();
    const cats = (I().boot().categories || []).filter(c => c.is_active && c.products > 0);
    el.innerHTML = `
      <div class="inv2-pos" data-pos>
        <section class="inv2-pos-left" aria-label="Products">
          <div class="inv2-pos-head"><h1><i class="fa-solid fa-cash-register" aria-hidden="true"></i> <span>Point of Sale</span> <small>${esc(locName())}</small></h1>
            <div class="inv2-actions">
              <button type="button" class="inv2-btn small" data-reg></button>
              <button type="button" class="inv2-btn small" data-held title="Held sales (F8)"><i class="fa-solid fa-pause" aria-hidden="true"></i> <span>Held</span> <span class="inv2-count-pill" data-held-count></span></button>
              <button type="button" class="inv2-btn small" data-last title="Print the last receipt again" hidden><i class="fa-solid fa-receipt" aria-hidden="true"></i> <span>Last receipt</span></button>
              <button type="button" class="inv2-icon-btn small" data-keys title="Keyboard shortcuts" aria-label="Keyboard shortcuts"><i class="fa-regular fa-keyboard" aria-hidden="true"></i></button>
            </div></div>
          <div class="inv2-pos-offline" data-offline-note hidden><i class="fa-solid fa-plane-slash" aria-hidden="true"></i><span>Offline — sales are kept on this device and sent when the connection is back.</span></div>
          <div class="inv2-pos-find"><label class="inv2-search inv2-search-inline inv2-pos-scan"><i class="fa-solid fa-barcode" aria-hidden="true"></i>
            <input type="search" data-q placeholder="Scan, or search by name, code or brand (F2)" aria-label="Scan or search products" autocomplete="off" enterkeyhint="search" value="${esc(P.query)}"></label>
            ${Scn().cameraOk() ? `<button type="button" class="inv2-icon-btn" data-cam title="Scan with the camera" aria-label="Scan with the camera"><i class="fa-solid fa-camera" aria-hidden="true"></i></button>` : ""}</div>
          <div class="inv2-scanned" data-scanned hidden aria-live="polite"></div>
          <div class="inv2-chiprow" role="tablist" aria-label="Categories"><button type="button" role="tab" data-cat="" aria-selected="${!P.category}">All</button>${cats.map(c => `<button type="button" role="tab" data-cat="${esc(c.id)}" aria-selected="${P.category === c.id}">${I().iconHtml(c.icon_id || "general/category")} ${esc(c.name)}</button>`).join("")}</div>
          <div class="inv2-pos-grid" data-items>${Array(12).fill(`<span class="inv2-pos-item inv2-skel"></span>`).join("")}</div>
        </section>
        <aside class="inv2-pos-cart" aria-label="Cart" data-cart></aside>
        <button type="button" class="inv2-pos-cartbar" data-cartbar aria-label="Show cart"></button>
      </div>`;
    const q = el.querySelector("[data-q]"); let t = 0;
    q.addEventListener("input", () => { clearTimeout(t); t = setTimeout(() => { P.query = q.value.trim(); P.more = 0; drawItems(); }, 90); });
    q.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); clearTimeout(t); enter(q.value.trim(), q); } });
    el.querySelectorAll("[data-cat]").forEach(b => b.addEventListener("click", () => { P.category = b.dataset.cat; P.more = 0; el.querySelectorAll("[data-cat]").forEach(x => x.setAttribute("aria-selected", String(x === b))); drawItems(); }));
    el.querySelector("[data-held]").addEventListener("click", heldDialog); el.querySelector("[data-keys]").addEventListener("click", keysDialog);
    el.querySelector("[data-reg]").addEventListener("click", () => Reg()?.quick(() => paintHead()));
    el.querySelector("[data-last]").addEventListener("click", () => { if (P.lastDoc) Prn().printDoc(P.lastDoc, { kind: "receipt", reprint: true }); });
    el.querySelector("[data-cam]")?.addEventListener("click", () => Scn().camera(code => { scan(code); return true; }));
    el.querySelector("[data-cartbar]").addEventListener("click", () => el.querySelector("[data-pos]").classList.toggle("show-cart"));
    el.querySelector("[data-items]").addEventListener("scroll", e => { const b = e.currentTarget; if (P.items.length >= PAGE * (P.more + 1) && b.scrollTop + b.clientHeight > b.scrollHeight - 300) { P.more++; drawItems(true); } }, { passive: true });
    drawCart(); paintHead(); await products(); refreshHeldCount();
    if (window.matchMedia("(pointer: fine)").matches && !document.querySelector(".inv2-dialog-wrap")) q.focus();
  }
  function paintHead() {
    if (!P.el?.isConnected) return; const n = P.el.querySelector("[data-offline-note]"); if (n) n.hidden = isOnline();
    const b = P.el.querySelector("[data-reg]"), s = Reg()?.current?.(); if (b) { b.hidden = !I().can("registers") || !I().upgraded(); b.classList.toggle("ok", !!s); b.innerHTML = `<i class="fa-solid fa-inbox" aria-hidden="true"></i> <span>${s ? esc(s.register || "Register open") : "Open register"}</span>`; }
    const l = P.el.querySelector("[data-last]"); if (l) l.hidden = !P.lastDoc;
  }
  // The list on this device is shown at once; what changed on the server is added in the background.
  async function products() {
    const box = P.el?.querySelector("[data-items]"); if (!box) return;
    let data = await Off().getCatalog(loc());
    if (!data) { data = await Off().refreshCatalog(loc()); if (!data) { box.innerHTML = `<div class="inv2-empty"><i class="fa-solid fa-cloud-arrow-down" aria-hidden="true"></i><p>${isOnline() ? "The products could not be loaded." : "This till has no saved product list yet."}</p><small>${isOnline() ? "Check the connection and try again." : "Open the point of sale once while online."}</small><button type="button" class="inv2-btn" data-again>Try again</button></div>`; box.querySelector("[data-again]").addEventListener("click", products); return; } }
    else if (isOnline() && !(await Off().isFresh(loc(), 20000))) Off().refreshCatalog(loc()).then(() => Off().refreshDocs(loc())).catch(() => {});
    await drawItems();
  }
  async function drawItems(append = false) {
    const box = P.el?.querySelector("[data-items]"), data = await Off().getCatalog(loc()); if (!box || !data) return;
    const top = box.scrollTop, limit = PAGE * (P.more + 1); P.items = Off().searchLocal(data, P.query, P.category, limit);
    if (!P.items.length) { box.innerHTML = `<div class="inv2-empty"><i class="fa-solid fa-box-open" aria-hidden="true"></i><p>${P.query || P.category ? "No product matches." : "No products yet."}</p>${P.query ? "" : `<small>Add products in the Products section first.</small>`}${P.query && I().can("products") ? `<button type="button" class="inv2-btn small" data-add><i class="fa-solid fa-plus" aria-hidden="true"></i> New product</button>` : ""}</div>`; box.querySelector("[data-add]")?.addEventListener("click", () => registerNew("", P.query)); return; }
    box.innerHTML = P.items.map((it, i) => {
      const out = it.product_type === "stock" && Number(it.qty) <= 0, low = it.product_type === "stock" && Number(it.qty) <= Number(it.min_stock || 0);
      return `<button type="button" class="inv2-pos-item${out ? " is-out" : ""}" data-i="${i}" title="${esc(it.name)}${it.variant_name ? " · " + esc(it.variant_name) : ""}">
        <span class="inv2-ico-tile" data-th="${esc(it.product_id)}">${I().iconHtml(it.icon_id || "general/package", "md")}</span>
        <span class="inv2-pos-item-name" dir="auto">${esc(it.name)}${it.variant_name ? `<small>${esc(it.variant_name)}</small>` : ""}</span>
        <span class="inv2-pos-item-foot"><strong>${esc(I().money(it.sell_price))}</strong>${it.product_type === "stock" ? `<small class="${out ? "bad" : low ? "warn" : ""}">${I().qty(it.qty)} ${esc(it.unit_code || "")}</small>` : `<small>Service</small>`}</span></button>`;
    }).join("");
    if (append) box.scrollTop = top;
    box.querySelectorAll("[data-i]").forEach(b => b.addEventListener("click", () => { addItem(P.items[Number(b.dataset.i)]); }));
    const pics = await Off().thumbs(P.items); Object.entries(pics).forEach(([id, u]) => box.querySelectorAll(`[data-th="${CSS.escape(id)}"]`).forEach(x => { x.innerHTML = `<img src="${esc(u)}" alt="" loading="lazy" decoding="async">`; x.classList.add("has-img"); }));
  }

  // ---- scanning ------------------------------------------------------------------------------------------------
  /** A scan from any section of Triplem VIP. */
  async function scanAnywhere(code) {
    const sh = Shell();
    if (!sh.isOpen()) { await sh.open({ view: "pos", back: sectionName() }); if (!sh.isOpen()) return; }
    else if (sh.current() !== "pos") { sh.show("pos"); if (sh.current() !== "pos") return; }
    else sh.root().querySelectorAll("[data-through] [data-new]").forEach(b => b.click());                  // the "sale completed" window of the last customer
    await P.ready; if (!visible()) return; await scan(code);
  }
  const sectionName = () => { try { const t = document.querySelector("#app > .tabs .tab.active"); return (t?.dataset.label || t?.textContent || "").trim().slice(0, 40) || "the previous section"; } catch (_) { return "the previous section"; } };
  async function enter(text, input) {
    if (!text) return; const data = await Off().getCatalog(loc());
    if (Off().lookupLocal(data, text)) { input.value = ""; P.query = ""; drawItems(); return scan(text); }
    P.query = text; P.more = 0; await drawItems();
    if (P.items.length === 1) { const it = P.items[0]; input.value = ""; P.query = ""; addItem(it); drawItems(); } else if (!P.items.length && /^[\w./+-]{4,}$/.test(text) && /\d/.test(text)) { input.select(); scan(text); }
  }
  async function scan(code) {
    let hit = Off().lookupLocal(await Off().getCatalog(loc()), code);
    if (!hit && isOnline()) {                                                    // perhaps new since this device was updated last
      try {
        const r = await I().rpc("app_inv2_lookup_code", { p_code: code });
        if (r) {
          if (r.serial_location_id && r.serial_location_id !== loc()) { Scn().beep(false); Shell().notice({ tone: "warn", icon: "fa-location-dot", title: code, text: "This IMEI/serial number is in stock at another location." }); return; }
          await Off().refreshCatalog(loc()); hit = Off().lookupLocal(await Off().getCatalog(loc()), code);
          if (!hit) { const it = await Off().itemById(loc(), r.variant_id); if (it) hit = { item: it, factor: Number(r.factor || 1), product_unit_id: r.product_unit_id, serial: r.serial_no || null }; }
          if (!hit) { Scn().beep(false); Shell().notice({ tone: "warn", title: code, text: "This product is archived." }); return; }
        }
      } catch (e) { if (!Off().isNetworkError(e)) { Scn().beep(false); Shell().notice({ tone: "bad", title: "Scan", text: e.message || String(e) }); return; } }
    }
    if (hit) { const ok = await addItem(hit.item, { product_unit_id: hit.product_unit_id || null, factor: hit.factor, serial: hit.serial || null, unit_label: hit.unit_label, scanned: code }); Scn().beep(ok !== false); return; }
    // The barcode printed on a receipt or invoice opens that sale.
    if (/^[A-Z0-9./_-]*-\d{3,}$/i.test(code)) { try { const d = await window.TriplemInv2Sales.findByNumber(code); if (d) { Scn().beep(true); return window.TriplemInv2Sales.openSale(d); } } catch (_) {} }
    Scn().beep(false); unknown(code);
  }
  function unknown(code) {
    const edit = I().can("products") && isOnline();
    const d = I().dialog({ title: "Unknown barcode", subtitle: code,
      body: `<p class="inv2-note">${isOnline() ? "No product has this barcode." : "This barcode is not in the product list of this device."} ${edit ? "Find the product it belongs to, or register it as a new product." : I().can("products") ? "It can be linked or registered when the connection is back." : "Search the product by name, or ask a colleague who may add products."}</p>
        <label class="inv2-search inv2-search-inline"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input type="search" data-uq placeholder="Search a product by name" autocomplete="off"></label><div class="inv2-pick-list" data-ul></div>
        ${edit ? `<label class="inv2-check"><input type="checkbox" data-link checked> Link this barcode to the product I choose</label>` : ""}`,
      onOpen(f) {
        const list = f.querySelector("[data-ul]"), q = f.querySelector("[data-uq]"), foot = f.querySelector(".inv2-dialog-foot");
        const find = async () => { const rows = q.value.trim() ? Off().searchLocal(await Off().getCatalog(loc()), q.value, "", 12) : [];
          list.innerHTML = rows.map((it, i) => `<button type="button" data-u="${i}"><span><strong dir="auto">${esc(it.name)}</strong><small>${esc([it.variant_name, it.sku].filter(Boolean).join(" · "))}</small></span><span>${esc(I().money(it.sell_price))}</span></button>`).join("") || (q.value.trim() ? `<p class="inv2-note">No product matches.</p>` : "");
          list.querySelectorAll("[data-u]").forEach(b => b.addEventListener("click", async () => { const it = rows[Number(b.dataset.u)];
            if (f.querySelector("[data-link]")?.checked) { try { await I().rpc("app_inv2_barcode_add", { p_variant_id: it.variant_id, p_code: code, p_product_unit_id: null }); Off().refreshCatalog(loc()); Shell().toast(`Barcode linked to ${it.name}.`); } catch (e) { f.querySelector("[data-error]").textContent = e.message; return; } }
            d.close(true); addItem(it); })); };
        q.addEventListener("input", find);
        if (edit) { foot.insertAdjacentHTML("beforeend", `<button type="button" class="inv2-btn primary" data-nw><i class="fa-solid fa-plus" aria-hidden="true"></i> New product</button>`); foot.querySelector("[data-nw]").addEventListener("click", () => { d.close(true); registerNew(code); }); }
      } });
  }
  async function registerNew(code, name = "") { await window.TriplemInv2Products.openEditor(null, null, { barcode: code, name, onSaved: async p => { await Off().refreshCatalog(loc()); const it = await Off().itemById(loc(), p?.variants?.[0]?.id); if (it) addItem(it); drawItems(); } }); }

  // ---- cart ----------------------------------------------------------------------------------------------------
  async function addItem(it, opts = {}) {
    if (!it) return false; const c = cart(), factor = Number(opts.factor || 1), tracked = it.tracking === "serial" || it.tracking === "imei"; let line, added = 1;
    if (tracked) {
      const serials = opts.serial ? [opts.serial] : await pickSerials(it); if (!serials?.length) return false;
      if (opts.serial && load().carts.some(x => x.lines.some(l => (l.serials || []).includes(opts.serial)))) { Shell().notice({ tone: "warn", title: opts.serial, text: "This number is already in the cart." }); return false; }
      line = c.lines.find(l => l.variant_id === it.variant_id && !l.product_unit_id); if (!line) { line = newLine(it, 1, c); line.serials = []; line.qty = 0; c.lines.push(line); }
      serials.forEach(s => { if (!line.serials.includes(s)) line.serials.push(s); }); line.qty = line.serials.length;
    } else {
      const key = `${it.variant_id}|${opts.product_unit_id || ""}`; line = c.lines.find(l => l.key === key);
      if (line) { line.qty = r3(Number(line.qty) + 1); line.stock = Number(it.qty || 0); }
      else { line = newLine(it, factor, c); line.key = key; line.product_unit_id = opts.product_unit_id || null; if (opts.unit_label) line.unit_label = opts.unit_label; c.lines.push(line); }
    }
    void added; P.sel = c.lines.indexOf(line); saveCart(); drawCart(true); showScanned(line);
    if (line.product_type === "stock" && !tracked && line.qty * line.factor > line.stock) Shell().notice({ id: "stock", tone: "warn", icon: "fa-triangle-exclamation", title: line.name, text: `Only ${I().qty(line.stock)} in stock${settings().negative_stock_policy === "block" ? "; more cannot be sold" : ""}.` });
    return true;
  }
  const r3 = v => Math.round(v * 1000) / 1000;
  function showScanned(l) {
    const b = P.el?.querySelector("[data-scanned]"); if (!b) return; const T = totals(), i = cart().lines.indexOf(l), row = T.rows[i] || {}; b.hidden = false;
    b.innerHTML = `<i class="fa-solid fa-circle-check" aria-hidden="true"></i><span dir="auto"><strong>${esc(l.name)}${l.variant_name ? ` · ${esc(l.variant_name)}` : ""}</strong></span><span>${I().qty(l.qty)} × ${esc(I().money(l.price))}</span><span>Tax ${esc(I().money(row.tax || 0))}</span><span>Total <strong>${esc(I().money(T.total))}</strong></span>`;
    b.classList.remove("flash"); void b.offsetWidth; b.classList.add("flash");
  }
  function newLine(it, factor, c = cart()) {
    const list = r2(Number(it.sell_price) * factor), ws = it.wholesale_price != null ? r2(Number(it.wholesale_price) * factor) : null, price = c.wholesale && ws != null ? ws : list;
    return { key: `${it.variant_id}|`, variant_id: it.variant_id, product_id: it.product_id, name: it.name, variant_name: it.variant_name || "", icon_id: it.icon_id, tracking: it.tracking, product_type: it.product_type,
      unit_code: it.unit_code, allow_decimal: !!it.allow_decimal, qty: 1, factor, list_price: list, price, wholesale: ws, price_edited: Math.abs(price - list) > 0.004, discount: 0, tax_rate: Number(it.tax_rate || 0),
      incl: it.price_includes_tax !== false, stock: Number(it.qty || 0), serials: [], product_unit_id: null, packs: it.packs || [] };
  }
  function pickSerials(it) {
    return new Promise(async resolve => {
      let avail = Off().serialsFor(await Off().getCatalog(loc()), it.variant_id);
      if (isOnline()) try { avail = (await I().rpc("app_inv2_tracking_stock", { p_variant_id: it.variant_id, p_location_id: loc() })).serials || []; } catch (_) {}
      const used = new Set(load().carts.flatMap(c => c.lines).flatMap(l => l.serials || [])); avail = avail.filter(s => !used.has(s)); const nm = it.tracking === "imei" ? "IMEI" : "serial";
      if (!avail.length) { Shell().toast(`No ${nm} numbers of ${it.name} in stock here.`); return resolve(null); }
      const dlg = I().dialog({
        title: `${it.name}${it.variant_name ? " · " + it.variant_name : ""}`, subtitle: `Scan or tick the ${nm} number(s) being sold`, submitLabel: "Add to cart",
        body: `<label class="inv2-search inv2-search-inline"><i class="fa-solid fa-barcode" aria-hidden="true"></i><input type="search" data-sscan placeholder="Scan ${nm}" autocomplete="off"></label>
          <div class="inv2-serial-list" data-slist>${avail.map(s => `<label class="inv2-check"><input type="checkbox" value="${esc(s)}"> <span class="mono">${esc(s)}</span></label>`).join("")}</div>`,
        onOpen(f) { const sc = f.querySelector("[data-sscan]"); sc.addEventListener("keydown", e => { if (e.key !== "Enter") return; e.preventDefault(); const v = sc.value.trim(), box = [...f.querySelectorAll("[data-slist] input")].find(x => x.value === v); if (box) { box.checked = true; sc.value = ""; Scn().beep(true); } else { Scn().beep(false); f.querySelector("[data-error]").textContent = `${v} is not in stock here.`; } }); setTimeout(() => sc.focus(), 40); },
        async onSubmit(f) { const v = [...f.querySelectorAll("[data-slist] input:checked")].map(x => x.value); if (!v.length) throw new Error("Choose at least one."); resolve(v); }
      });
      dlg.el.querySelectorAll("[data-close]").forEach(b => b.addEventListener("click", () => resolve(null)));
    });
  }

  function drawCart(flash) {
    const box = P.el?.querySelector("[data-cart]"); if (!box) return;
    const a = load(), c = cart(), T = totals(), policy = settings().negative_stock_policy || "warn", any = c.lines.length > 0, scroll = box.querySelector("[data-lines]")?.scrollTop || 0, quick = any && T.pay > 0 && I().config("pos", "quick_pay", true) !== false;
    box.innerHTML = `
      <div class="inv2-carts" role="tablist" aria-label="Open carts">${a.carts.map((x, i) => `<button type="button" role="tab" data-ct="${i}" aria-selected="${i === a.active}"><i class="fa-solid fa-cart-shopping" aria-hidden="true"></i> ${esc(x.customer?.name?.slice(0, 14) || String(i + 1))}${x.lines.length ? ` <b>${x.lines.length}</b>` : ""}</button>`).join("")}<button type="button" data-ct-new title="New cart" aria-label="New cart"><i class="fa-solid fa-plus" aria-hidden="true"></i></button></div>
      <div class="inv2-cart-head">
        <button type="button" class="inv2-icon-btn inv2-cart-back" data-cart-back aria-label="Back to products"><i class="fa-solid fa-arrow-left" aria-hidden="true"></i></button>
        <button type="button" class="inv2-cust" data-cust title="Customer (F4)"><span class="inv2-cust-ico"><i class="fa-solid fa-user" aria-hidden="true"></i></span>
          <span><strong dir="auto">${esc(c.customer ? c.customer.name : "Walk-in customer")}</strong><small>${c.customer ? (Number(c.customer.balance) ? (Number(c.customer.balance) > 0 ? `Owes ${esc(I().money(c.customer.balance))}` : `Credit ${esc(I().money(-c.customer.balance))}`) : esc(c.customer.phone || "Customer account")) : "Tap to choose a customer"}</small></span></button>
        ${c.customer ? `<button type="button" class="inv2-icon-btn small" data-cust-clear aria-label="Remove customer"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>` : ""}
      </div>
      ${c.source_no ? `<div class="inv2-cart-note"><i class="fa-solid fa-file-lines" aria-hidden="true"></i> Converting ${esc(c.source_no)}</div>` : ""}${c.id ? `<div class="inv2-cart-note"><i class="fa-solid fa-pause" aria-hidden="true"></i> Resumed held sale</div>` : ""}
      ${c.ex ? `<div class="inv2-cart-note"><i class="fa-solid fa-right-left" aria-hidden="true"></i> Exchange for ${esc(c.ex.doc_no)}: ${c.ex.text ? esc(c.ex.text) : ""} <button type="button" class="inv2-link" data-ex-off>Cancel exchange</button></div>` : ""}
      ${c.wholesale ? `<div class="inv2-cart-note"><i class="fa-solid fa-boxes-stacked" aria-hidden="true"></i> Wholesale prices</div>` : ""}
      <div class="inv2-cart-lines" data-lines>${any ? c.lines.map((l, i) => {
        const tracked = (l.serials || []).length > 0, short = l.product_type === "stock" && !tracked && l.qty * l.factor > l.stock;
        return `<div class="inv2-cart-line${short ? " is-short" : ""}${i === P.sel ? " is-sel" : ""}" data-l="${i}">
          <button type="button" class="inv2-cart-main" data-edit="${i}"><strong dir="auto">${esc(l.name)}${l.variant_name ? ` <small>${esc(l.variant_name)}</small>` : ""}</strong>
            <small>${esc(I().money(l.price))}${l.factor !== 1 ? ` / ${esc(l.unit_label || "pack")} of ${I().qty(l.factor)}` : ""}${l.discount ? ` · −${esc(I().money(l.discount))}` : ""}${l.price_edited ? " · price changed" : ""}</small>
            ${tracked ? `<small class="mono">${l.serials.map(esc).join(", ")}</small>` : ""}${short ? `<small class="warn">Only ${I().qty(l.stock)} in stock${policy === "block" ? " — cannot be sold" : ""}</small>` : ""}</button>
          <div class="inv2-qty">${tracked ? "" : `<button type="button" data-minus="${i}" aria-label="One less">−</button>`}<span>${I().qty(l.qty)}</span>${tracked ? "" : `<button type="button" data-plus="${i}" aria-label="One more">+</button>`}</div>
          <strong class="inv2-cart-amt">${esc(I().money(T.rows[i]?.total || 0))}</strong></div>`; }).join("")
        : `<div class="inv2-empty"><i class="fa-solid fa-barcode" aria-hidden="true"></i><p>The cart is empty.</p><small>Scan a barcode or tap a product.</small></div>`}</div>
      <div class="inv2-cart-tots"><div><span>Subtotal</span><span>${esc(I().money(T.sub))}</span></div>
        ${T.disc ? `<div><span>Discount${c.disc_pct ? ` (${esc(c.disc_pct)}%)` : ""}</span><span>−${esc(I().money(T.disc))}</span></div>` : ""}<div><span>Tax</span><span>${esc(I().money(T.tax))}</span></div>
        ${c.ex ? `<div><span>Returned items</span><span>−${esc(I().money(T.back))}</span></div>` : ""}<div class="grand"><span>${c.ex ? (T.pay < 0 ? "To give back" : "To pay") : "Total"}</span><span>${esc(I().money(Math.abs(c.ex ? T.pay : T.total)))}</span></div></div>
      <div class="inv2-cart-actions">
        <button type="button" class="inv2-btn" data-hold title="Hold (F7)"${any && !c.ex ? "" : " disabled"}><i class="fa-solid fa-pause" aria-hidden="true"></i> Hold</button>
        <button type="button" class="inv2-btn" data-disc title="Discount (F6)"${any ? "" : " disabled"}><i class="fa-solid fa-tag" aria-hidden="true"></i> Discount</button>
        <div class="inv2-more"><button type="button" class="inv2-btn" data-more aria-haspopup="menu" aria-expanded="false"><i class="fa-solid fa-ellipsis" aria-hidden="true"></i> More</button>
          <div class="inv2-menu-pop inv2-menu-up" role="menu" hidden>
            ${any ? `<button type="button" role="menuitem" data-inv><i class="fa-solid fa-file-invoice" aria-hidden="true"></i> Continue as invoice</button><button type="button" role="menuitem" data-quote="quotation"><i class="fa-solid fa-file-lines" aria-hidden="true"></i> Save as quotation</button><button type="button" role="menuitem" data-quote="proforma"><i class="fa-solid fa-file-invoice" aria-hidden="true"></i> Save as proforma</button><button type="button" role="menuitem" data-note><i class="fa-solid fa-pen" aria-hidden="true"></i> Note on the sale</button>` : ""}
            <button type="button" role="menuitem" data-ws><i class="fa-solid fa-boxes-stacked" aria-hidden="true"></i> ${c.wholesale ? "Use selling prices" : "Use wholesale prices"}</button>
            <button type="button" role="menuitem" data-ret><i class="fa-solid fa-rotate-left" aria-hidden="true"></i> Return or exchange</button>
            ${any || c.customer || c.ex ? `<button type="button" role="menuitem" data-clear><i class="fa-solid fa-trash" aria-hidden="true"></i> Cancel this cart</button>` : ""}</div></div></div>
      <button type="button" class="inv2-btn primary inv2-pay" data-pay title="Pay (F9)"${any ? "" : " disabled"}><i class="fa-solid fa-bag-shopping" aria-hidden="true"></i> ${T.pay < 0 ? "Give back" : "Pay"} ${esc(I().money(Math.abs(T.pay)))}</button>
      ${quick ? `<div class="inv2-quickpay">${methods().filter(([k]) => k === "cash" || k === "card").map(([k, l, ic]) => `<button type="button" class="inv2-btn" data-qp="${k}"><i class="fa-solid ${ic}" aria-hidden="true"></i> ${k === "cash" ? "Exact cash" : "Card"}</button>`).join("")}</div>` : ""}`;
    const n = c.lines.reduce((x, l) => x + Number(l.qty || 0), 0), bar = P.el.querySelector("[data-cartbar]");
    if (bar) bar.innerHTML = `<span><i class="fa-solid fa-cart-shopping" aria-hidden="true"></i> ${I().qty(n)} item${n === 1 ? "" : "s"}</span><strong>${esc(I().money(T.pay))}</strong>`;
    if (flash) { box.classList.remove("flash"); void box.offsetWidth; box.classList.add("flash"); }
    const ln = box.querySelector("[data-lines]"); if (ln) { ln.scrollTop = scroll; ln.querySelector(".is-sel")?.scrollIntoView({ block: "nearest" }); }
    bindCart(box);
  }
  const change = () => { saveCart(); drawCart(); };
  function step(i, by) { const c = cart(), l = c.lines[i]; if (!l || (l.serials || []).length) return; l.qty = r3(Number(l.qty) + by); if (l.qty <= 0) { c.lines.splice(i, 1); P.sel = Math.min(P.sel, c.lines.length - 1); } else P.sel = i; change(); }
  function bindCart(box) {
    const c = cart(), on = (s, f) => box.querySelectorAll(s).forEach(b => b.addEventListener("click", () => f(b)));
    on("[data-ct]", b => { P.all.active = Number(b.dataset.ct); P.sel = -1; change(); }); on("[data-ct-new]", () => { if (newCart()) drawCart(); });
    on("[data-cust]", customerDialog); on("[data-cart-back]", () => P.el.querySelector("[data-pos]").classList.remove("show-cart")); on("[data-cust-clear]", () => { c.customer = null; change(); });
    on("[data-plus]", b => step(Number(b.dataset.plus), 1)); on("[data-minus]", b => step(Number(b.dataset.minus), -1)); on("[data-edit]", b => { P.sel = Number(b.dataset.edit); editLine(P.sel); });
    on("[data-hold]", hold); on("[data-disc]", discountDialog); on("[data-pay]", () => payDialog()); on("[data-qp]", b => quickPay(b.dataset.qp));
    on("[data-ex-off]", () => { c.ex = null; change(); });
    const more = box.querySelector("[data-more]"); more.addEventListener("click", () => { const m = more.nextElementSibling; m.hidden = !m.hidden; more.setAttribute("aria-expanded", String(!m.hidden)); });
    on("[data-quote]", b => saveQuote(b.dataset.quote)); on("[data-ret]", () => window.TriplemInv2Returns?.start()); on("[data-inv]", () => { const d = asInvoice(); resetCart(); window.TriplemInv2Invoices.openEditor(null, d); });
    on("[data-ws]", () => { c.wholesale = !c.wholesale; c.lines.forEach(l => { l.price = c.wholesale && l.wholesale != null ? l.wholesale : l.list_price; l.price_edited = Math.abs(l.price - l.list_price) > 0.004; }); change(); });
    on("[data-note]", () => I().dialog({ title: "Note on the sale", body: `<label class="inv2-field">Note (printed on the receipt and invoice)<textarea class="inv2-input" name="n" rows="3" maxlength="500" dir="auto">${esc(c.notes || "")}</textarea></label>`, async onSubmit(f) { c.notes = f.n.value.trim(); change(); } }));
    on("[data-clear]", () => { if (c.lines.length && !confirm("Cancel this cart? Its products are removed from the cart; nothing was sold.")) return; resetCart(); drawCart(); });
  }
  const asInvoice = () => { const c = cart(); return { customer: c.customer, notes: c.notes, discount: totals().cartDisc, lines: c.lines.map(l => ({ ...l })) }; };

  function editLine(i) {
    const c = cart(), l = c.lines[i]; if (!l) return; const tracked = (l.serials || []).length > 0, max = I().maxDiscount(), priceOk = I().can("edit_prices"), locked = !priceOk && !isOnline();
    I().dialog({
      title: l.name + (l.variant_name ? ` · ${l.variant_name}` : ""), submitLabel: "Update",
      body: `<div class="inv2-form-grid">
        <label class="inv2-field">Quantity<input class="inv2-input" name="qty" type="number" min="0" step="${l.allow_decimal ? "any" : "1"}" inputmode="decimal" value="${esc(l.qty)}"${tracked ? " disabled" : ""}>${tracked ? `<small>Set by the ${l.tracking === "imei" ? "IMEI" : "serial"} numbers.</small>` : ""}</label>
        ${(l.packs || []).length && !tracked ? `<label class="inv2-field">Unit<select class="inv2-input" name="unit"><option value="">${esc(l.unit_code || "piece")}</option>${l.packs.map(p => `<option value="${esc(p.id)}"${p.id === l.product_unit_id ? " selected" : ""}>${esc(p.label)} of ${I().qty(p.factor)}</option>`).join("")}</select></label>` : ""}
        <label class="inv2-field">Price${l.factor !== 1 ? ` per ${esc(l.unit_label || "pack")}` : ""}<input class="inv2-input" name="price" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(l.price)}"${locked ? " disabled" : ""}>
          <small>${l.wholesale != null ? `<button type="button" class="inv2-link" data-ws1>Wholesale ${esc(I().money(l.wholesale))}</button> · ` : ""}List price ${esc(I().money(l.list_price))}${priceOk ? "" : locked ? " · changes need the connection" : " · a manager approves a change with the PIN"}</small></label>
        <label class="inv2-field">Discount<span class="inv2-input-group"><input class="inv2-input" name="disc" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(l.discount || "")}"><select class="inv2-input" name="dk" aria-label="Discount type"><option value="amt">${esc(I().currency())}</option><option value="pct">%</option></select></span>${max < 100 ? `<small>Up to ${esc(max)}% without approval.</small>` : ""}</label>
        ${tracked ? `<div class="inv2-field wide">Serial / IMEI<div class="inv2-chips">${l.serials.map(s => `<span class="inv2-chip mono">${esc(s)} <button type="button" class="inv2-link" data-rm-serial="${esc(s)}" aria-label="Remove ${esc(s)}">×</button></span>`).join("")}</div></div>` : ""}</div>`,
      onOpen(f, d) {
        f.querySelector("[data-ws1]")?.addEventListener("click", () => { f.price.value = l.wholesale; });
        f.unit?.addEventListener("change", () => { const p = l.packs.find(x => x.id === f.unit.value); f.price.value = r2(l.list_price / l.factor * (p ? Number(p.factor) : 1)); });
        f.querySelectorAll("[data-rm-serial]").forEach(b => b.addEventListener("click", () => { l.serials = l.serials.filter(s => s !== b.dataset.rmSerial); l.qty = l.serials.length; if (!l.qty) c.lines.splice(i, 1); change(); d.close(true); }));
        f.querySelector(".inv2-dialog-foot").insertAdjacentHTML("afterbegin", `<button type="button" class="inv2-btn danger-ghost" data-remove style="margin-inline-end:auto"><i class="fa-solid fa-trash" aria-hidden="true"></i> Remove</button>`);
        f.querySelector("[data-remove]").addEventListener("click", () => { c.lines.splice(i, 1); P.sel = -1; change(); d.close(true); });
        setTimeout(() => f.qty.select?.(), 60);
      },
      async onSubmit(f) {
        const q = Number(f.qty.value), price = Number(f.price.value), pack = l.packs?.find(p => p.id === f.unit?.value) || null, fac = f.unit ? (pack ? Number(pack.factor) : 1) : l.factor;
        if (!tracked) { if (!(q > 0)) throw new Error("Enter a quantity, or remove the line."); if (!l.allow_decimal && r3(q * fac) !== Math.trunc(r3(q * fac))) throw new Error("This unit only allows whole quantities."); }
        if (!(price >= 0)) throw new Error("Enter a valid price."); const gross = r2((tracked ? l.qty : q) * price), disc = f.dk.value === "pct" ? r2(gross * Number(f.disc.value || 0) / 100) : r2(f.disc.value || 0);
        if (disc < 0 || disc > gross) throw new Error("The discount cannot be more than the line amount.");
        if (!tracked) l.qty = r3(q); if (f.unit && (f.unit.value || null) !== (l.product_unit_id || null)) { const base = l.list_price / l.factor, w = l.wholesale != null ? l.wholesale / l.factor : null; l.product_unit_id = pack?.id || null; l.factor = fac; l.unit_label = pack?.label; l.list_price = r2(base * fac); l.wholesale = w == null ? null : r2(w * fac); l.key = `${l.variant_id}|${l.product_unit_id || ""}`; }
        l.price_edited = Math.abs(price - l.list_price) > 0.004; l.price = r2(price); l.discount = disc; change();
      }
    });
  }
  function discountDialog() {
    const c = cart(), T = totals(), max = I().maxDiscount(); if (!c.lines.length) return;
    I().dialog({ title: "Discount on the whole sale", submitLabel: "Apply",
      body: `<div class="inv2-chips" data-pc>${[0, 5, 10, 15, 20].map(p => `<button type="button" class="inv2-chip" data-p="${p}">${p ? `${p}%` : "None"}</button>`).join("")}</div><div class="inv2-form-grid">
        <label class="inv2-field">Percent<input class="inv2-input" name="pct" type="number" min="0" max="100" step="0.5" inputmode="decimal" value="${esc(c.disc_pct ?? "")}" placeholder="%"></label>
        <label class="inv2-field">or amount<input class="inv2-input" name="amt" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(c.disc_pct ? "" : c.discount || "")}"></label></div>
        <p class="inv2-note">Sale before this discount: ${esc(I().money(T.gross))}.${max < 100 ? ` Up to ${esc(max)}% in total without approval.` : ""}</p>`,
      onOpen(f, d) { f.pct.addEventListener("input", () => { if (f.pct.value) f.amt.value = ""; }); f.amt.addEventListener("input", () => { if (f.amt.value) f.pct.value = ""; }); f.querySelectorAll("[data-p]").forEach(b => b.addEventListener("click", () => { c.disc_pct = Number(b.dataset.p) || null; c.discount = 0; change(); d.close(true); })); },
      async onSubmit(f) { const p = Number(f.pct.value || 0), a = r2(f.amt.value || 0); if (p < 0 || p > 100) throw new Error("Enter 0 to 100 percent."); if (a < 0 || a > T.gross) throw new Error("The discount cannot be more than the sale."); c.disc_pct = p || null; c.discount = p ? 0 : a; change(); } });
  }

  // ---- customers -------------------------------------------------------------------------------------------------
  function customerDialog() {
    const c = cart();
    const d = I().dialog({ title: "Choose a customer",
      body: `<label class="inv2-search inv2-search-inline"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input type="search" data-cq placeholder="Name, phone or code" autocomplete="off"></label><div class="inv2-pick-list" data-clist></div>
        ${I().canEdit() ? `<details class="inv2-quick-add"><summary><i class="fa-solid fa-user-plus" aria-hidden="true"></i> New customer</summary><div class="inv2-form-grid"><label class="inv2-field">Name<input class="inv2-input" name="nname" maxlength="120" dir="auto"></label><label class="inv2-field">Phone<input class="inv2-input" name="nphone" type="tel" maxlength="40"></label>
          <label class="inv2-field">Tax number (TRN)<input class="inv2-input" name="ntrn" maxlength="40"></label><div class="wide inv2-form-actions"><button type="button" class="inv2-btn primary small" data-cadd>Add and choose</button></div></div></details>` : ""}`,
      async onOpen(f) {
        const list = f.querySelector("[data-clist]"), q = f.querySelector("[data-cq]"), all = (await Off().getCatalog(loc()))?.customers || [];
        const pick = x => { c.customer = { id: x.id, name: x.name, phone: x.phone, tax_number: x.tax_number, balance: x.balance, credit_limit: x.credit_limit, op: x.op }; change(); d.close(true); };
        const draw = () => { const t = q.value.trim().toLowerCase(), rows = all.filter(x => !t || [x.name, x.phone, x.code].some(v => String(v || "").toLowerCase().includes(t))).slice(0, 40);
          list.innerHTML = rows.length ? rows.map((x, i) => `<button type="button" data-ci="${i}"><span><strong dir="auto">${esc(x.name)}</strong><small>${esc([x.phone, x.code].filter(Boolean).join(" · "))}</small></span><span class="${Number(x.balance) > 0 ? "warn" : "ok"}">${Number(x.balance) ? esc(I().money(x.balance)) : ""}</span></button>`).join("") : `<p class="inv2-note">No customers found.</p>`;
          list.querySelectorAll("[data-ci]").forEach(b => b.addEventListener("click", () => pick(rows[Number(b.dataset.ci)]))); };
        q.addEventListener("input", draw); q.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); list.querySelector("[data-ci]")?.click(); } }); draw();
        f.querySelector("[data-cadd]")?.addEventListener("click", async () => {
          const name = f.nname.value.trim(), err = f.querySelector("[data-error]"); if (!name) { err.textContent = "Enter the customer's name."; return; }
          const id = uid(), p = { name, phone: f.nphone.value.trim(), tax_number: f.ntrn.value.trim() }, x = { id, ...p, balance: 0 };
          try { if (isOnline()) await (I().upgraded() ? I().rpc("app_inv2_customer_quick", { p_id: id, p }) : I().rpc("app_inv2_party_save", { p_kind: "customer", p_party: p }).then(r => { x.id = r.id; })); else throw Object.assign(new Error("offline"), { offline: true }); }
          catch (e) { if (!Off().isNetworkError(e)) { err.textContent = e.message || String(e); return; } await Off().queueOp({ op: id, kind: "customer", payload: p, summary: { customer: name } }); x.op = id; }
          all.push(x); pick(x);
        });
      } });
  }

  // ---- hold, resume, quotations -------------------------------------------------------------------------------------
  const payload = (action, extra = {}, c = cart()) => ({ id: c.id || null, action, source_id: c.source_id || null, location_id: loc(), customer_id: c.customer?.id || null, discount: totals(c).cartDisc || 0, notes: c.notes || "", cart_ref: c.uid, device_id: Off().device(),
    lines: c.lines.map(l => ({ variant_id: l.variant_id, qty: l.qty, unit_price: l.price_edited ? l.price : undefined, discount: l.discount || 0, product_unit_id: l.product_unit_id || undefined, serials: l.serials || [], factor: l.factor || 1 })), ...extra });
  const guarded = (c, run) => I().withApproval(run, { subject: perm => (perm === "refund" ? c.ex?.sale_id : c.uid), amount: c.ex?.value ?? null });

  async function hold() {
    const c = cart(); if (!c.lines.length) return; const op = uid(), T = totals();
    const local = async () => { await Off().queueOp({ op, kind: "hold", payload: payload("hold"), dep: [c.customer?.op], summary: { total: T.total, customer: c.customer?.name || "", text: `${c.lines.length} lines`, cart: c } }); };
    try { if (!isOnline()) await local(); else try { await guarded(c, g => I().rpc("app_inv2_sale_save", { p_client_op_id: op, p_sale: payload("hold", { approvals: g }) })); } catch (e) { if (!Off().isNetworkError(e) || c.id) throw e; await local(); }
      resetCart(c.uid); drawCart(); refreshHeldCount(); Shell().toast("Sale held. Continue it from Held (F8)."); } catch (e) { Shell().toast(e.message || String(e)); }
  }
  async function saveQuote(kind) {
    const c = cart(); if (!isOnline()) return Shell().toast("Quotations need the connection."); if (c.id) return Shell().toast("Complete or hold the resumed sale first.");
    try { const op = uid(), r = await guarded(c, g => I().rpc("app_inv2_sale_save", { p_client_op_id: op, p_sale: { ...payload(kind), id: null, approvals: g } })); resetCart(c.uid); drawCart(); Shell().notice({ tone: "ok", icon: "fa-file-lines", title: r.doc_no, text: kind === "quotation" ? "Quotation saved" : "Proforma saved", actions: [["Open", () => window.TriplemInv2Sales.openSale(r.id)], ["Print", () => Pr().printSale(r.id, "a4")]] }); }
    catch (e) { Shell().toast(e.message || String(e)); }
  }
  const localHeld = async () => (await Off().queueAll()).filter(q => q.kind === "hold");
  async function refreshHeldCount() {
    let n = (await localHeld()).length; if (isOnline()) try { n += (await I().rpc("app_inv2_sales_list", { p_type: "sale", p_status: "held", p_limit: 1, p_offset: 0 })).total; } catch (_) {}
    P.heldCount = n; const pill = P.el?.querySelector("[data-held-count]"); if (pill) pill.textContent = n ? String(n) : "";
  }
  async function heldDialog() {
    const mine = await localHeld(); let rows = []; if (isOnline()) try { rows = (await I().rpc("app_inv2_sales_list", { p_type: "sale", p_status: "held", p_limit: 60, p_offset: 0 })).rows; } catch (e) { if (!Off().isNetworkError(e)) Shell().toast(e.message); }
    const item = (nm, sub, tot, a, b) => `<div class="inv2-pick-row"><span><strong dir="auto">${esc(nm)}</strong><small>${esc(sub)}</small></span><strong>${esc(I().money(tot))}</strong><button type="button" class="inv2-btn small primary" ${a}>Continue</button><button type="button" class="inv2-icon-btn small" ${b} aria-label="Discard"><i class="fa-solid fa-trash" aria-hidden="true"></i></button></div>`;
    const d = I().dialog({ title: "Held sales", subtitle: isOnline() ? "Held on any till of this business" : "Offline: only sales held on this device",
      body: rows.length || mine.length ? `<div class="inv2-pick-list">${mine.map((q, i) => item(q.summary.customer || "Walk-in customer", `${I().dateTime(q.created_at)} · on this device`, q.summary.total, `data-lr="${i}"`, `data-ld="${i}"`)).join("")}${rows.map((s, i) => item(s.customer_name || "Walk-in customer", `${I().dateTime(s.created_at)} · ${s.line_count} line${s.line_count === 1 ? "" : "s"} · ${s.location_name}`, s.total, `data-resume="${i}"`, `data-discard="${i}"`)).join("")}</div>` : `<div class="inv2-empty"><i class="fa-solid fa-pause" aria-hidden="true"></i><p>No held sales.</p></div>`,
      onOpen(f) {
        const fail = e => { f.querySelector("[data-error]").textContent = e.message || String(e); };
        f.querySelectorAll("[data-lr]").forEach(b => b.addEventListener("click", async () => { try { const q = mine[Number(b.dataset.lr)]; if (!newCart({ ...q.summary.cart, uid: uid() })) return; await Off().del("queue", q.op); Off().announce(); drawCart(); refreshHeldCount(); d.close(true); } catch (e) { fail(e); } }));
        f.querySelectorAll("[data-ld]").forEach(b => b.addEventListener("click", async () => { if (!confirm("Discard this held sale?")) return; await Off().del("queue", mine[Number(b.dataset.ld)].op); Off().announce(); d.close(true); refreshHeldCount(); }));
        f.querySelectorAll("[data-resume]").forEach(b => b.addEventListener("click", async () => { b.disabled = true; try { await loadFromSale(rows[Number(b.dataset.resume)].id, { resume: true }); d.close(true); } catch (e) { fail(e); b.disabled = false; } }));
        f.querySelectorAll("[data-discard]").forEach(b => b.addEventListener("click", async () => { if (!confirm("Discard this held sale?")) return; try { await I().rpc("app_inv2_sale_cancel", { p_id: rows[Number(b.dataset.discard)].id, p_reason: "Discarded at POS" }); d.close(true); refreshHeldCount(); heldDialog(); } catch (e) { fail(e); } }));
      } });
  }
  // Loads a held sale (resume) or a quotation / proforma (convert) into a cart of its own.
  async function loadFromSale(id, { resume = false } = {}) {
    if (resume && load().carts.some((c, i) => c.id === id && ((P.all.active = i), true))) { saveCart(); Shell().show("pos", { force: true }); return; }
    const s = await I().rpc("app_inv2_sale_get", { p_id: id }), l0 = s.location_id || s.location?.id || loc(), data = (await Off().getCatalog(l0)) || (await Off().refreshCatalog(l0)), c = emptyCart();
    if (l0 && l0 !== loc()) { I().setLocation(l0); const sel = Shell().root()?.querySelector("[data-inv2-outlet]"); if (sel) sel.value = l0; }
    if (resume) c.id = s.id; else { c.source_id = s.id; c.source_no = s.doc_no; }
    if (s.customer) c.customer = { id: s.customer.id, name: s.customer.name, phone: s.customer.phone, tax_number: s.customer.tax_number, balance: s.customer_balance };
    c.notes = s.notes || ""; const gross = [];
    for (const l of s.lines) {
      const it = data?.items.find(x => x.variant_id === l.variant_id) || { variant_id: l.variant_id, name: l.description, icon_id: l.icon_id, tracking: l.tracking || "none", product_type: "stock", sell_price: Number(l.unit_price) / Number(l.factor || 1), tax_rate: l.tax_rate, price_includes_tax: l.price_includes_tax, qty: 0 };
      const n = newLine(it, Number(l.factor || 1), c); n.qty = Number(l.qty); n.price = Number(l.unit_price); n.price_edited = Math.abs(n.price - n.list_price) > 0.004; n.discount = Number(l.discount || 0); n.serials = resume ? (l.serials || []) : []; n.tax_rate = Number(l.tax_rate); n.incl = l.price_includes_tax;
      n.product_unit_id = l.product_unit_id || null; n.unit_label = l.unit_label; n.key = `${l.variant_id}|${n.product_unit_id || ""}`; gross.push(r2(n.qty * n.price)); c.lines.push(n);
    }
    // line discounts of a saved document already contain their share of the cart discount
    if (!newCart(c)) return; if (Shell().current() !== "pos") Shell().show("pos", { force: true }); else drawCart();
    if (!resume && c.lines.some(l => l.tracking === "serial" || l.tracking === "imei")) Shell().toast("Scan the IMEI/serial numbers for tracked items before payment.");
  }

  // ---- payment ---------------------------------------------------------------------------------------------------------
  function checkCart(c) {
    if (!c.lines.length) return false;
    const miss = c.lines.find(l => (l.tracking === "serial" || l.tracking === "imei") && (l.serials || []).length !== Number(l.qty) * Number(l.factor || 1));
    if (miss) { Shell().toast(`Scan the ${miss.tracking === "imei" ? "IMEI" : "serial"} number(s) for ${miss.name}.`); return false; }
    const short = c.lines.filter(l => l.product_type === "stock" && !(l.serials || []).length && l.qty * l.factor > l.stock), policy = settings().negative_stock_policy || "warn";
    if (short.length && policy === "block") { Shell().notice({ tone: "bad", icon: "fa-ban", title: "Not enough stock", text: short.map(l => l.name).join(", ") }); return false; }
    return !(short.length && policy === "warn" && !confirm(`Stock is lower than the quantity for ${short.map(l => l.name).join(", ")}. Sell anyway?`));
  }
  const needRegister = () => I().config("register", "required", false) && I().upgraded() && !Reg()?.current?.();
  async function quickPay(method) {
    const c = cart(); if (P.busy || !checkCart(c)) return; if (needRegister()) return Reg().openDialog(() => { paintHead(); quickPay(method); });
    const T = totals(), btns = P.el.querySelectorAll("[data-qp],[data-pay]"); btns.forEach(b => { b.disabled = true; });
    try { await complete(uid(), [{ method, amount: T.pay, reference: "" }], 0, null); } catch (e) { Shell().notice({ tone: "bad", icon: "fa-triangle-exclamation", title: "Not saved", text: e.message || String(e) }); btns.forEach(b => { b.disabled = false; }); }
  }
  function payDialog() {
    const c = cart(), T = totals(); if (!checkCart(c)) return; if (needRegister()) return Reg().openDialog(() => { paintHead(); payDialog(); });
    const op = uid(), list = methods(), first = list[0]?.[0] || "cash";                   // one id for this window: trying again never charges twice
    const credit = c.customer && isOnline() && I().upgraded() && !c.ex ? Math.max(0, -Number(c.customer.balance || 0)) : 0, due0 = Math.max(T.pay, 0); let used = 0, focus = 0, fresh = true, back = "cash";
    let pays = due0 > 0 ? [{ method: first, amount: due0, reference: "" }] : [];
    const quick = [...new Set([due0, ...[5, 10, 20, 50, 100, 200, 500, 1000].map(n => Math.ceil(due0 / n) * n)].map(r2))].filter(v => v >= due0).sort((a, b) => a - b).slice(0, 6);
    I().dialog({ title: T.pay < 0 ? "Exchange" : "Payment", subtitle: c.customer ? c.customer.name : "Walk-in customer", submitLabel: "Complete sale",
      body: `<div class="inv2-pay-total"><span>${T.pay < 0 ? "To give back" : c.ex ? "To pay" : "Total"}</span><strong>${esc(I().money(Math.abs(T.pay)))}</strong></div>
        ${T.pay < 0 ? `<div class="inv2-pay-methods" data-back>${[...list, ...(c.customer ? [["", "Keep as credit", "fa-user-clock"]] : [])].map(([k, l, ic]) => `<button type="button" data-b="${k}" aria-pressed="${k === "cash"}"><i class="fa-solid ${ic}" aria-hidden="true"></i> ${l}</button>`).join("")}</div>` : `
        ${credit ? `<label class="inv2-check inv2-credit"><input type="checkbox" data-credit> Use store credit (${esc(I().money(credit))} available)</label>` : ""}
        <div class="inv2-pay-methods" data-methods>${list.map(([k, l, ic]) => `<button type="button" data-m="${k}"><i class="fa-solid ${ic}" aria-hidden="true"></i> ${l}</button>`).join("")}</div>
        <div data-rows></div><div class="inv2-pay-pad"><div class="inv2-chips" data-quick>${quick.map(v => `<button type="button" class="inv2-chip" data-qv="${v}">${esc(I().money(v))}</button>`).join("")}</div>
        <div class="inv2-keypad" data-pad>${["7", "8", "9", "4", "5", "6", "1", "2", "3", ".", "0", "⌫"].map(k => `<button type="button" data-k="${k}">${k}</button>`).join("")}</div></div>`}
        <div class="inv2-pay-sum" data-sum></div>`,
      onOpen(f) {
        const sum = f.querySelector("[data-sum]"), rows = f.querySelector("[data-rows]"), btn = f.querySelector("[data-submit]");
        if (T.pay < 0) { f.querySelectorAll("[data-b]").forEach(b => b.addEventListener("click", () => { back = b.dataset.b; f.querySelectorAll("[data-b]").forEach(x => x.setAttribute("aria-pressed", String(x === b))); })); return; }
        const paid = () => r2(pays.reduce((a, p) => a + Number(p.amount || 0), 0)), need = () => r2(due0 - used);
        const summary = () => {
          const pd = paid(), nonCash = r2(pays.filter(p => p.method !== "cash").reduce((a, p) => a + Number(p.amount || 0), 0)), due = r2(need() - pd), ch = Math.max(0, -due);
          sum.innerHTML = `${used ? `<div><span>Store credit</span><strong>−${esc(I().money(used))}</strong></div>` : ""}<div><span>Received</span><strong>${esc(I().money(pd))}</strong></div>${ch ? `<div class="ok big"><span>Change</span><strong>${esc(I().money(ch))}</strong></div>` : ""}
            ${due > 0 ? `<div class="${c.customer ? "warn" : "bad"}"><span>${c.customer ? "Stays on the customer's account" : "Still due"}</span><strong>${esc(I().money(due))}</strong></div>${c.customer ? "" : `<p class="inv2-note">Choose a customer to leave a balance (sale on credit).</p>`}` : ""}${nonCash > need() ? `<p class="inv2-form-error">Card, bank and other payments cannot be more than the total.</p>` : ""}`;
          btn.disabled = (due > 0 && !c.customer) || nonCash > need() + 0.001;
        };
        const draw = () => {
          rows.innerHTML = pays.map((p, i) => `<div class="inv2-pay-row${i === focus ? " is-on" : ""}"><button type="button" class="inv2-badge muted" data-f="${i}">${esc(Pr().METHOD[p.method])}</button><input class="inv2-input" type="number" min="0" step="0.01" inputmode="decimal" data-amt="${i}" value="${esc(p.amount)}" aria-label="Amount">
            ${p.method !== "cash" ? `<input class="inv2-input" data-ref="${i}" placeholder="Approval or reference no." value="${esc(p.reference)}" maxlength="80" autocomplete="off">` : ""}${pays.length > 1 ? `<button type="button" class="inv2-icon-btn small" data-rm="${i}" aria-label="Remove"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>` : ""}</div>`).join("");
          f.querySelectorAll("[data-m]").forEach(b => b.setAttribute("aria-pressed", String(pays.some(p => p.method === b.dataset.m))));
          rows.querySelectorAll("[data-amt]").forEach(x => { x.addEventListener("input", () => { pays[x.dataset.amt].amount = Number(x.value || 0); fresh = false; summary(); }); x.addEventListener("focus", () => { focus = Number(x.dataset.amt); fresh = true; }); });
          rows.querySelectorAll("[data-ref]").forEach(x => x.addEventListener("input", () => { pays[x.dataset.ref].reference = x.value; })); rows.querySelectorAll("[data-f]").forEach(x => x.addEventListener("click", () => { focus = Number(x.dataset.f); fresh = true; draw(); }));
          rows.querySelectorAll("[data-rm]").forEach(x => x.addEventListener("click", () => { pays.splice(Number(x.dataset.rm), 1); focus = 0; if (pays.length === 1) pays[0].amount = need(); draw(); })); summary();
        };
        // One tap changes the method; a further method takes over what is still open (split payment).
        f.querySelectorAll("[data-m]").forEach(b => b.addEventListener("click", () => {
          const m = b.dataset.m, open = r2(need() - paid()), at = pays.findIndex(p => p.method === m);
          if (at >= 0) focus = at; else if (pays.length === 1 && open <= 0) { pays[0] = { method: m, amount: need(), reference: "" }; focus = 0; } else { pays.push({ method: m, amount: Math.max(open, 0), reference: "" }); focus = pays.length - 1; }
          fresh = true; draw(); }));
        f.querySelectorAll("[data-qv]").forEach(b => b.addEventListener("click", () => { let k = pays.find(p => p.method === "cash"); if (!k) { if (pays.length === 1 && paid() >= need()) pays = []; k = { method: "cash", amount: 0, reference: "" }; pays.push(k); } const other = r2(pays.filter(p => p !== k).reduce((a, p) => a + Number(p.amount || 0), 0)); k.amount = Math.max(0, r2(Number(b.dataset.qv) - other)); focus = pays.indexOf(k); fresh = true; draw(); }));
        f.querySelector("[data-pad]").addEventListener("click", e => { const k = e.target.closest("[data-k]")?.dataset.k; if (!k || !pays[focus]) return; let v = fresh ? "" : String(pays[focus].raw ?? pays[focus].amount ?? ""); fresh = false; v = k === "⌫" ? v.slice(0, -1) : k === "." ? (v.includes(".") ? v : (v || "0") + ".") : (v + k).replace(/^0+(?=\d)/, "").replace(/(\.\d\d)\d+$/, "$1"); pays[focus].raw = v; pays[focus].amount = Number(v || 0); const inp = rows.querySelector(`[data-amt="${focus}"]`); if (inp) inp.value = v; summary(); });
        f.querySelector("[data-credit]")?.addEventListener("change", e => { used = e.target.checked ? r2(Math.min(credit, due0)) : 0; if (pays.length === 1) pays[0].amount = need(); draw(); });
        draw(); setTimeout(() => { const a = rows.querySelector("[data-amt]"); if (window.matchMedia("(pointer: fine)").matches) { a?.focus(); a?.select(); } fresh = true; }, 60);
      },
      async onSubmit() { await complete(op, pays, used, T.pay < 0 ? back : null); } });
  }

  async function complete(op, pays, storeCredit, back) {
    const c = cart(), T = totals(c), clean = pays.filter(p => Number(p.amount) > 0).map(p => ({ method: p.method, amount: r2(p.amount), reference: p.reference || "" })), sess = Reg()?.current?.()?.id || null; P.busy = true;
    const body = payload("complete", { payments: clean, session_id: sess, ...(storeCredit ? { store_credit: storeCredit } : {}) }, c);
    try {
      if (!isOnline()) return await completeOffline(op, body, T, clean, c, false);
      const call = g => (c.ex ? I().rpc("app_inv2_exchange", { p_client_op_id: op, p: { return: { sale_id: c.ex.sale_id, lines: c.ex.lines, reason: c.ex.reason, approval: g.refund, session_id: sess }, sale: { ...body, approvals: g }, refund_method: back || "" } }) : I().rpc("app_inv2_sale_save", { p_client_op_id: op, p_sale: { ...body, approvals: g } }));
      let r;
      try {
        r = await guarded(c, async g => { try { return await call(g); } catch (e) {
          // A dropped reply on a working connection: ask once more with the same id. The server returns the sale it already saved.
          if (!Off().isTransient(e) || !isOnline()) throw e; await new Promise(x => setTimeout(x, 600)); return call(g); } });
      } catch (e) {
        if (e.code === "REGISTER_REQUIRED" || e.code === "REGISTER_CLOSED") { Reg()?.forget(); paintHead(); }
        if (Off().isTransient(e) && !c.id && !c.source_id && !c.ex && !storeCredit) return await completeOffline(op, body, T, clean, c, true);
        throw e;
      }
      Off().noteSale(loc(), body).catch(() => {}); if (c.ex) Off().refreshCatalog(loc()).catch(() => {}); if (c.customer) setTimeout(() => Off().refreshCatalog(loc()).catch(() => {}), 1500);
      const doc = receiptDoc(c, T, clean, r, { storeCredit, back }); finish(c, doc, r);
    } finally { P.busy = false; }
  }
  /** The document as printed, made from the cart and the answer of the server (no second request before printing). */
  function receiptDoc(c, T, pays, r, x = {}) {
    const need = r2(Math.max(T.pay, 0) - (x.storeCredit || 0)), paid = r2(pays.reduce((a, p) => a + p.amount, 0)), ch = Math.max(0, r2(paid - need)); let left = ch;
    const got = pays.map(p => { if (p.method !== "cash" || !left) return { ...p, direction: "in" }; const take = Math.min(left, p.amount); left = r2(left - take); return { ...p, amount: r2(p.amount - take), direction: "in" }; }).filter(p => p.amount > 0);
    return { id: r.id || null, doc_type: "sale", channel: "pos", status: "completed", state: r.state || (paid + 0.004 >= need ? "paid" : paid > 0 ? "partially_paid" : "unpaid"), doc_no: r.doc_no, completed_at: new Date().toISOString(), created_at: new Date().toISOString(), doc_date: I().today(), location: { name: locName() }, cashier: Shell().context()?.user_name,
      customer: c.customer ? { id: c.customer.id, name: c.customer.name, phone: c.customer.phone, tax_number: c.customer.tax_number } : null,
      lines: c.lines.map((l, i) => ({ variant_id: l.variant_id, icon_id: l.icon_id, description: l.name + (l.variant_name ? ` ${l.variant_name}` : ""), qty: l.qty, factor: l.factor, unit_label: l.unit_label, unit_price: l.price, discount: r2(l.discount || 0), line_total: T.rows[i].total, tax_rate: l.tax_rate, tax_amount: T.rows[i].tax, net_amount: T.rows[i].net, serials: l.serials || [] })),
      subtotal: T.sub, discount_total: T.disc, tax_total: T.tax, total: T.total, taxes: T.taxes, payments: got, change_given: ch, due: Math.max(r2(need - paid), 0), notes: c.notes, printed: 0,
      credits: [...(c.ex ? [{ kind: "credit_note", doc_no: r.credit_note || c.ex.doc_no, amount: Math.min(T.back, T.total) }] : []), ...(x.storeCredit ? [{ kind: "payment", doc_no: "", amount: x.storeCredit }] : [])], given_back: T.pay < 0 ? { method: x.back, amount: -T.pay, credit_note: r.credit_note } : null };
  }
  function finish(c, doc, r) {
    P.lastDoc = doc; Off().keepDoc(doc).catch(() => {}); resetCart(c.uid); drawCart(); paintHead(); drawItems(true); refreshHeldCount(); I().invalidateSummary(); Reg()?.touched?.();
    setTimeout(() => { doneDialog(doc, r); Prn().afterSale(doc).catch(e => console.error(e)); }, 20);
  }
  // Completes the sale on this device: stored first, provisional number, sent by the synchronisation.
  async function completeOffline(op, body, T, pays, c, sent) {
    if (c.id || c.source_id) throw new Error("Resumed held sales and quotations need the connection."); if (c.ex || body.store_credit) throw new Error("Exchanges and store credit need the connection.");
    if (!I().can("edit_prices") && c.lines.some(l => l.price_edited && Math.abs(l.price - (l.wholesale ?? -1)) > 0.004)) throw new Error("A changed price needs a manager and the connection.");
    if (T.gross && T.disc / (T.gross + c.lines.reduce((a, l) => a + r2(l.discount || 0), 0)) * 100 > I().maxDiscount() + 0.01) throw new Error("This discount needs a manager and the connection.");
    const short = c.lines.filter(l => l.product_type === "stock" && !(l.serials || []).length && l.qty * l.factor > l.stock);
    if (short.length && settings().offline_sale_policy === "block") throw new Error(`Offline sales are blocked when stock is short (${short.map(l => l.name).join(", ")}).`);
    const paid = r2(pays.reduce((a, p) => a + p.amount, 0)); if (paid < T.total && !c.customer) throw new Error("Choose a customer to leave a balance.");
    if (pays.some(p => p.method === "card") && !I().config("offline", "card", true)) throw new Error("Card payments are switched off while offline.");
    const no = await Off().nextOfflineNo(), now = new Date(), full = { ...body, offline: true, offline_no: no, offline_at: now.toISOString(), device_id: Off().device(), doc_date: I().today(now) };
    const doc = { ...receiptDoc(c, T, pays, { doc_no: no }), provisional: true, offline_no: no }; const ses = Reg()?.current?.();
    await Off().enqueue(op, full, { total: T.total, customer: c.customer?.name || "", receipt: doc, sent }, [c.customer?.op, ses?.op]);
    finish(c, doc, { offline: true, sent });
  }

  function doneDialog(s, r) {
    const card = (s.payments || []).some(p => p.method === "card");
    const d = I().dialog({ title: r.offline ? "Sale saved on this device" : "Sale completed", subtitle: s.doc_no || "",
      body: `<div class="inv2-done"><span class="inv2-done-ico"><i class="fa-solid fa-check" aria-hidden="true"></i></span>
        ${Number(s.change_given) ? `<div class="inv2-change"><span>Change</span><strong>${esc(I().money(s.change_given))}</strong></div>` : s.given_back ? `<div class="inv2-change"><span>${s.given_back.method ? `Give back · ${esc(Pr().METHOD[s.given_back.method])}` : "Kept as credit"}</span><strong>${esc(I().money(s.given_back.amount))}</strong></div>` : ""}
        <div class="inv2-done-grid"><div><span>Total</span><strong>${esc(I().money(s.total))}</strong></div>${Number(s.due) > 0 ? `<div class="warn"><span>On account</span><strong>${esc(I().money(s.due))}</strong></div>` : ""}</div>
        ${r.posting === "pending" ? `<p class="inv2-note"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i> Saved. Posting to Accounting is waiting for setup (see Settings).</p>` : ""}
        ${r.offline ? `<p class="inv2-note inv2-offline-note"><i class="fa-solid fa-cloud-arrow-up" aria-hidden="true"></i> ${r.sent ? "The connection dropped while saving. The sale is kept on this device and sent again automatically; it is saved only once." : "Provisional number. The sale is sent automatically when the connection is back and then gets its final number."}${card ? " Take the card payment on your card terminal as usual; Triplem VIP only records it." : ""}</p>` : ""}
        <div class="inv2-done-actions"><button type="button" class="inv2-btn" data-pr="receipt"><i class="fa-solid fa-receipt" aria-hidden="true"></i> Print receipt</button><button type="button" class="inv2-btn" data-pr="a4"><i class="fa-solid fa-file-invoice" aria-hidden="true"></i> A4 invoice</button><button type="button" class="inv2-btn" data-pr="pdf"><i class="fa-solid fa-file-pdf" aria-hidden="true"></i> PDF</button></div></div>`,
      onOpen(f) {
        f.closest(".inv2-dialog-wrap").dataset.through = "1";                  // the next scan closes this window and starts the next sale
        f.querySelectorAll("[data-pr]").forEach(b => b.addEventListener("click", () => Prn().printDoc(s, { kind: b.dataset.pr })));
        const foot = f.querySelector(".inv2-dialog-foot"); foot.innerHTML = `<button type="button" class="inv2-btn primary" data-new><i class="fa-solid fa-plus" aria-hidden="true"></i> New sale</button>`;
        foot.querySelector("[data-new]").addEventListener("click", () => { d.close(true); P.el?.querySelector("[data-scanned]")?.setAttribute("hidden", ""); if (window.matchMedia("(pointer: fine)").matches) P.el?.querySelector("[data-q]")?.focus(); });
        setTimeout(() => foot.querySelector("[data-new]")?.focus(), 60);
      } });
  }

  // ---- keyboard ------------------------------------------------------------------------------------------------------------
  const KEYS = [["F2", "Search"], ["F4", "Customer"], ["F6", "Discount"], ["F7", "Hold"], ["F8", "Held sales"], ["F9", "Pay"], ["Ctrl + Enter", "Exact cash"], ["↑ ↓", "Choose a line"], ["+ −", "Quantity of the line"], ["Enter", "Edit the line"], ["Delete", "Remove the line"], ["Alt + N", "New cart"], ["Esc", "Close a window"]];
  function keysDialog() { I().dialog({ title: "Keyboard shortcuts", body: `<dl class="inv2-keys">${KEYS.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl><p class="inv2-note">A barcode scanner works everywhere without clicking first.</p>` }); }
  document.addEventListener("keydown", e => {
    if (!visible() || Shell().root().querySelector(".inv2-dialog-wrap")) return; const c = cart(), field = e.target.closest?.("input, textarea, select"), q = P.el.querySelector("[data-q]");
    const go = f => { e.preventDefault(); e.stopPropagation(); f(); };
    if (e.key === "F2") return go(() => { q.focus(); q.select(); }); if (e.key === "F4") return go(customerDialog); if (e.key === "F6") return go(discountDialog); if (e.key === "F7") return go(hold); if (e.key === "F8") return go(heldDialog); if (e.key === "F9") return go(() => payDialog());
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && c.lines.length) return go(() => quickPay("cash")); if (e.altKey && e.key.toLowerCase() === "n") return go(() => { if (newCart()) drawCart(); });
    if (field && !(field === q && !q.value) || e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { if (!c.lines.length) return; return go(() => { P.sel = Math.max(0, Math.min(c.lines.length - 1, P.sel + (e.key === "ArrowDown" ? 1 : -1))); drawCart(); }); }
    if (P.sel < 0 || !c.lines[P.sel]) return; if (e.key === "+") return go(() => step(P.sel, 1)); if (e.key === "-") return go(() => step(P.sel, -1)); if (e.key === "Delete") return go(() => { c.lines.splice(P.sel, 1); P.sel = Math.min(P.sel, c.lines.length - 1); change(); });
    if (e.key === "Enter" && e.target === document.body) return go(() => editLine(P.sel));
  });

  function init() { Shell()?.register("pos", { render }); }
  window.addEventListener("online", () => { if (visible()) { paintHead(); products(); refreshHeldCount(); } });
  window.addEventListener("offline", () => { if (visible()) paintHead(); });
  window.addEventListener("focus", async () => { if (visible() && isOnline() && !(await Off().isFresh(loc(), 60000))) Off().refreshCatalog(loc()).catch(() => {}); });
  window.addEventListener("triplem:inv2-catalog", e => { if (visible() && e.detail.changed) { drawItems(true); Off().getCatalog(loc()).then(d => { let ch = false; if (d) for (const l of cart().lines) { const it = d.items.find(x => x.variant_id === l.variant_id); if (it && Number(it.qty) !== l.stock) { l.stock = Number(it.qty); ch = true; } } if (ch && !P.busy) change(); }); } });
  window.addEventListener("triplem:inv2-synced", e => { if (e.detail.kind === "hold") refreshHeldCount(); if (P.lastDoc?.offline_no && P.lastDoc.offline_no === e.detail.offline_no) P.lastDoc = { ...P.lastDoc, provisional: false, id: e.detail.result.id, doc_no: e.detail.result.doc_no }; });
  /** Starts an exchange: the returned items lower what the customer pays for the new ones. */
  function startExchange(ex, customer) { const c = { ...emptyCart(), ex, customer: customer ? { id: customer.id, name: customer.name, phone: customer.phone } : null }; if (newCart(c)) Shell().show("pos", { force: true }); }
  window.TriplemInv2Pos = { loadFromSale, totals, addItem, scan, scanAnywhere, startExchange, cart, load, newCart, resetCart, receiptDoc, paintHead, payDialog, state: P };
  if (window.TriplemInventoryV2Shell) init(); else document.addEventListener("DOMContentLoaded", init);
})();
