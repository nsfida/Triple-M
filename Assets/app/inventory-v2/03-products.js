/* Triplem VIP Inventory 2.0 - Phase 3: Products (list, add/edit with variants, barcodes,
 * units, tracking, icons, opening stock) and barcode-scanner input.
 *
 * USB and Bluetooth barcode scanners type like a keyboard and end with Enter, so the
 * search box and every barcode field accept them without extra software.
 */
(function () {
  "use strict";
  const I = () => window.TriplemInv2;
  const Shell = () => window.TriplemInventoryV2Shell;
  const Off = () => window.TriplemInv2Offline;
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const TRACKING = [["none", "Quantity only"], ["serial", "Serial numbers"], ["imei", "IMEI (phones)"], ["batch", "Batch & expiry"]];
  const STATUS = { in: ["In stock", "ok"], low: ["Low stock", "warn"], out: ["Out of stock", "bad"], service: ["Service", "muted"] };

  // ---- EAN-13 with an in-store prefix (20-29 are reserved for in-store use) --------------------
  function ean13Check(d12) { let s = 0; for (let i = 0; i < 12; i++) s += Number(d12[i]) * (i % 2 ? 3 : 1); return String((10 - (s % 10)) % 10); }
  function internalBarcode() {
    const r = crypto?.getRandomValues ? crypto.getRandomValues(new Uint32Array(2)) : [Math.random() * 1e9, Math.random() * 1e9];
    const body = ("2" + String(Math.floor(Math.random() * 9)) + String(r[0]).padStart(10, "0") + String(r[1])).replace(/\D/g, "").slice(0, 12);
    return body + ean13Check(body);
  }
  function symbologyOf(code) {
    if (/^\d{13}$/.test(code)) return ean13Check(code.slice(0, 12)) === code[12] ? "ean13" : "other";
    if (/^\d{8}$/.test(code)) return "ean8";
    if (/^\d{12}$/.test(code)) return "upca";
    return "code128";
  }

  // ---- list --------------------------------------------------------------------------------------
  let V = null, chosen = new Map();
  async function render(el, opts = {}) {
    await I().loadBoot(); if (I().needsSetup(el)) return; chosen = new Map(); const b = I().boot(), edit = I().can("products"), act = x => x.filter(c => c.is_active !== false).map(c => [c.id, c.name]);
    let sup = []; if (Off().online()) I().rpc("app_inv2_parties_list", { p_kind: "supplier", p_search: null, p_status: "active", p_limit: 200, p_offset: 0 }).then(r => { const s = el.querySelector('[data-f="supplier_id"]'); if (s) s.insertAdjacentHTML("beforeend", r.rows.map(x => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join("")); }).catch(() => {});
    V = I().listView(el, { id: "products", title: "Products", icon: "fa-box-open", search: "Scan a barcode or search name, SKU, brand…", dates: false, preset: typeof opts.query === "string" ? { search: opts.query, tab: "active" } : opts.stock || opts.status ? { tab: opts.stock || opts.status, search: "" } : opts.category ? { category_id: opts.category, tab: "active", search: "" } : null,
      tabs: [["active", "Active"], ["low", "Low stock"], ["out", "Out of stock"], ["archived", "Archived"]],
      filters: [{ name: "category_id", label: "All categories", type: "select", options: act(b.categories || []) }, { name: "brand_id", label: "All brands", type: "select", options: act(b.brands || []) }, { name: "supplier_id", label: "All suppliers", type: "select", options: sup }, { name: "missing", label: "All details", type: "select", options: [["barcode", "Without a barcode"], ["picture", "Without a picture"], ["category", "Without a category"], ...(I().can("view_costs") ? [["cost", "Without a cost"]] : [])] }, { name: "sort", label: "Sort by name", type: "select", options: [["new", "Newest first"], ["price", "Highest price"], ["stock", "Lowest stock"]] }],
      actions: [{ label: "Import / export", icon: "fa-file-excel", on: v => window.TriplemInv2Data.menu(v.reload) }, ...(edit ? [{ label: "Add product", icon: "fa-plus", primary: true, on: v => openEditor(null, v) }] : [])],
      load: async (a, limit, offset) => {
        const { tab, ...f } = a, loc = I().location();
        try { if (!Off().online()) throw Object.assign(new Error("offline"), { offline: true }); return await I().rpc("app_inv2_products_find", { p: { ...f, status: tab, location_id: loc || "", limit, offset } }); }
        catch (e) {
          if (!Off().isNetworkError(e)) throw e; const d = await Off().getCatalog(loc || I().settings()?.default_location_id); if (!d) throw e;
          const rows = Off().searchLocal(d, f.search, f.category_id, 1e6).map(x => ({ ...x, brand_name: x.brand, category_name: (b.categories || []).find(c => c.id === x.category_id)?.name, barcodes: x.barcodes.map(k => k.code).join(" "), stock_status: x.product_type !== "stock" ? "service" : Number(x.qty) <= 0 ? "out" : Number(x.qty) <= Number(x.min_stock) ? "low" : "in" })).filter(x => tab === "active" || x.stock_status === tab);
          return { offline: true, total: rows.length, rows: rows.slice(offset, offset + limit) };
        }
      },
      summary: r => (r.offline ? `<p class="inv2-note"><i class="fa-solid fa-plane-slash" aria-hidden="true"></i> Offline: the product list kept on this device is shown.</p>` : "") + (edit ? `<div class="inv2-bulk" data-bulk hidden></div>` : ""),
      columns: [...(edit ? [{ h: "", w: "34px", cell: x => `<span data-stop><input type="checkbox" data-pick="${esc(x.product_id)}" aria-label="Select ${esc(x.name)}"${chosen.has(x.product_id) ? " checked" : ""}></span>` }] : []),
        { h: "Product", w: "minmax(0,2.4fr)", cell: x => `<span class="inv2-prod"><span class="inv2-ico-tile" data-th="${esc(x.product_id)}">${I().iconHtml(x.icon_id || "general/package", "md")}</span><span><strong dir="auto">${esc(x.name)}</strong><small dir="auto">${esc([x.variant_name, x.brand_name].filter(Boolean).join(" · "))}</small></span></span>` },
        { h: "SKU / barcode", w: "minmax(0,1.2fr)", cell: x => `<code>${esc(x.sku || "—")}</code>${x.barcodes ? `<small class="mono">${esc(x.barcodes.split(" ")[0])}${x.barcodes.includes(" ") ? " +" : ""}</small>` : ""}` }, { h: "Category", dir: 1, cell: x => esc(x.category_name || "—") },
        { h: "Price", cls: "num", cell: x => `${esc(I().money(x.sell_price))}${margin(x) != null ? `<small>${margin(x)}% margin</small>` : ""}` }, { h: "Stock", cls: "num", w: "minmax(0,.7fr)", cell: x => `<strong>${x.product_type === "service" ? "—" : I().qty(x.qty)}</strong><small>${esc(x.unit_code || "")}</small>` },
        { h: "Status", cell: x => { const [l, t] = STATUS[x.stock_status] || ["", ""]; return `<span class="inv2-badge ${t}">${l}</span>${x.tracking !== "none" ? `<span class="inv2-badge muted">${esc((TRACKING.find(z => z[0] === x.tracking) || [, ""])[1])}</span>` : ""}`; } }],
      empty: t => (t === "active" ? "No products yet. Add your first product, or import your list." : t === "low" ? "No product is low." : t === "out" ? "Nothing is out of stock." : "Nothing is archived."), emptyAlways: false,
      onOpen: (x, v) => openEditor(x.product_id, v), onRows: rows });
    const q = el.querySelector("[data-q]"); q.dataset.inv2ScanField = "";
    q.addEventListener("keydown", async e => { if (e.key !== "Enter") return; e.preventDefault(); const t = q.value.trim(); if (!t) return; const hit = Off().lookupLocal(await Off().getCatalog(I().location()), t); if (hit) { q.select(); return openEditor(hit.item.product_id, V); }
      if (edit && /^[A-Za-z0-9\-.]{6,}$/.test(t) && /\d{4}/.test(t) && Off().online()) { const r = await I().rpc("app_inv2_products_find", { p: { search: t, status: "all", limit: 2 } }).catch(() => null); if (r?.total === 1) return openEditor(r.rows[0].product_id, V); if (r?.total === 0) Shell().notice({ id: "newcode", icon: "fa-barcode", title: t, text: "No product has this barcode.", actions: [["Add a product with it", () => openEditor(null, V, { barcode: t })]] }); } });
    if (window.matchMedia("(pointer: fine)").matches) q.focus();
  }
  const margin = x => (x.cost_price == null || !Number(x.sell_price) || !Number(x.cost_price) ? null : Math.round((1 - Number(x.cost_price) / (x.price_includes_tax === false ? Number(x.sell_price) : Number(x.sell_price) / (1 + Number(x.tax_rate || 0) / 100))) * 1000) / 10);
  async function rows(box, list) {
    const paint = () => { const b = V?.el.querySelector("[data-bulk]"); if (!b) return; b.hidden = !chosen.size; if (chosen.size) { b.innerHTML = `<strong>${chosen.size} selected</strong><button type="button" class="inv2-btn small" data-b="edit"><i class="fa-solid fa-pen" aria-hidden="true"></i> Edit together</button><button type="button" class="inv2-btn small" data-b="labels"><i class="fa-solid fa-tags" aria-hidden="true"></i> Print labels</button><button type="button" class="inv2-btn small" data-b="none">Clear</button>`; b.querySelectorAll("[data-b]").forEach(x => x.addEventListener("click", () => { if (x.dataset.b === "none") { chosen.clear(); V.reload(); return; } if (x.dataset.b === "labels") { return Shell().show("labels", { variant_ids: [...chosen.values()].map(p => p.variant_id) }); } window.TriplemInv2Data.bulkDialog([...chosen.keys()], () => { chosen.clear(); V.reload(); }); })); } };
    box.querySelectorAll("[data-pick]").forEach((c, i) => c.addEventListener("change", () => { if (c.checked) chosen.set(c.dataset.pick, list[i]); else chosen.delete(c.dataset.pick); paint(); })); paint();
    const pics = await Off().thumbs(list); Object.entries(pics).forEach(([id, u]) => box.querySelectorAll(`[data-th="${CSS.escape(id)}"]`).forEach(x => { x.innerHTML = `<img src="${esc(u)}" alt="" loading="lazy">`; x.classList.add("has-img"); }));
  }

  // After a save: refresh the list it came from, or the screen that is open (e.g. the dashboard).
  function refreshAfter(v) { Off().refreshCatalog(I().location()).catch(() => {}); if (v?.reload && v.el?.isConnected) return v.reload(); if (["dashboard", "products", "categories"].includes(Shell().current())) Shell().show(Shell().current(), { force: true }); }

  // ---- editor ---------------------------------------------------------------------------------
  function variantRow(v, i, multi) {
    const codes = (v.barcodes || []).filter(b => !b.product_unit_id).map(b => b.barcode).join(", ");
    return `<div class="inv2-variant" data-variant data-id="${esc(v.id || "")}">
      ${multi ? `<label class="inv2-field">Variant name<input class="inv2-input" name="v_name" maxlength="120" value="${esc(v.name || "")}" placeholder="e.g. 128GB Black / Size M"></label>` : ""}
      <label class="inv2-field">SKU<input class="inv2-input" name="v_sku" maxlength="60" value="${esc(v.sku || "")}" placeholder="Optional"></label>
      <label class="inv2-field inv2-field-barcode">Barcode(s)<span class="inv2-input-group"><input class="inv2-input" name="v_barcodes" value="${esc(codes)}" placeholder="Scan or type; separate with commas" autocomplete="off"><button type="button" class="inv2-btn small" data-gen title="Create an in-store barcode">Generate</button></span></label>
      <label class="inv2-field"${I().can("view_costs") ? "" : " hidden"}>Cost price<input class="inv2-input" name="v_cost" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(v.cost_price ?? "")}"><small data-margin></small></label>
      <label class="inv2-field">Selling price<input class="inv2-input" name="v_price" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(v.sell_price ?? "")}" required></label>
      <label class="inv2-field">Wholesale price<input class="inv2-input" name="v_wholesale" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(v.wholesale_price ?? "")}" placeholder="Optional"></label>
      <label class="inv2-field">Low-stock level<input class="inv2-input" name="v_min" type="number" min="0" step="1" inputmode="decimal" value="${esc(v.min_stock ?? 0)}"></label>
      <label class="inv2-field">Order quantity<input class="inv2-input" name="v_reorder" type="number" min="0" step="1" inputmode="decimal" value="${esc(v.reorder_qty ?? 0)}"><small>Suggested when it is low</small></label>
      ${multi ? `<button type="button" class="inv2-icon-btn small inv2-variant-remove" data-remove-variant aria-label="Remove variant ${i + 1}"><i class="fa-solid fa-trash" aria-hidden="true"></i></button>` : ""}
    </div>`;
  }

  async function openEditor(productId, listEl, preset = {}) {
    let p = null;
    if (productId) {
      try { p = await I().rpc("app_inv2_product_get", { p_id: productId }); }
      catch (e) { Shell().toast(e.message || String(e)); return; }
    }
    const boot = I().boot();
    const editable = I().can("products");
    const dRate = p ? p.tax_rate : I().config("tax", "default_rate", I().settings()?.tax_number ? 5 : 0), dIncl = p ? p.price_includes_tax !== false : I().config("tax", "prices_include", true) !== false;
    let sups = []; try { sups = (await I().rpc("app_inv2_parties_list", { p_kind: "supplier", p_search: null, p_status: "active", p_limit: 200, p_offset: 0 })).rows; } catch (_) {}
    const locked = !!p?.has_movements;
    let icon = p?.icon_id || "";
    let variants = p?.variants?.length ? p.variants.map(v => ({ ...v })) : [{ name: "", sku: "", barcodes: preset.barcode ? [{ barcode: preset.barcode }] : [], cost_price: "", sell_price: "", min_stock: 0 }];
    let multi = variants.length > 1 || (variants[0] && variants[0].name);
    const units = boot.units || [];
    const baseUnit = p?.base_unit_id || (units.find(u => u.code === "pcs") || units[0] || {}).id;
    const packs = (p?.units || []).map(u => ({ unit_id: u.unit_id, factor: u.factor }));
    const locs = I().activeLocations();
    const stockSummary = p ? p.variants.map(v => `<li><span>${esc(v.name || p.name)}</span><strong>${I().qty(v.stock_total)} ${esc(p.unit_code || "")}</strong>${v.serials_in_stock ? `<small>${v.serials_in_stock} serial/IMEI in stock</small>` : ""}</li>`).join("") : "";

    const body = `
      <div class="inv2-editor">
        <div class="inv2-editor-main">
          <section class="inv2-form-section"><h3>Basics</h3><div class="inv2-form-grid">
            <div class="inv2-field wide inv2-name-row"><button type="button" class="inv2-icon-tile" data-pick-icon aria-label="Choose an icon">${I().iconHtml(icon || "general/package", "xl")}<small>Icon</small></button>
              <label class="inv2-field grow">Product name<input class="inv2-input" name="name" maxlength="160" required value="${esc(p?.name || preset.name || "")}" placeholder="e.g. Fresh Milk 1L" dir="auto"><small data-similar></small></label>
              <div class="inv2-pic" data-pic><button type="button" class="inv2-icon-tile" data-pic-add aria-label="Picture for the point of sale"><i class="fa-solid fa-image" aria-hidden="true"></i><small>Picture</small></button><input type="file" accept="image/*" data-pic-file hidden></div></div>
            <label class="inv2-field">Category<input class="inv2-input" name="category" list="inv2CatList" maxlength="80" value="${esc(p?.category_name || "")}" placeholder="Choose or type a new one"></label>
            <datalist id="inv2CatList">${(boot.categories || []).map(c => `<option value="${esc(c.name)}"></option>`).join("")}</datalist>
            <label class="inv2-field">Brand<input class="inv2-input" name="brand" list="inv2BrandList" maxlength="80" value="${esc(p?.brand_name || "")}" placeholder="Optional"></label>
            <datalist id="inv2BrandList">${(boot.brands || []).map(b => `<option value="${esc(b.name)}"></option>`).join("")}</datalist>
            <label class="inv2-field">Supplier<select class="inv2-input" name="supplier"><option value="">—</option>${sups.map(x => `<option value="${esc(x.id)}"${x.id === p?.supplier_id ? " selected" : ""}>${esc(x.name)}</option>`).join("")}${p?.supplier_id && !sups.some(x => x.id === p.supplier_id) ? `<option value="${esc(p.supplier_id)}" selected>${esc(p.supplier_name || "Supplier")}</option>` : ""}</select></label>
            <label class="inv2-field">Product type<select class="inv2-input" name="product_type"${locked ? " disabled" : ""}><option value="stock"${p?.product_type !== "service" ? " selected" : ""}>Stocked item</option><option value="service"${p?.product_type === "service" ? " selected" : ""}>Service (no stock)</option></select></label>
            <label class="inv2-field">Track by<select class="inv2-input" name="tracking"${locked ? " disabled" : ""}>${TRACKING.map(([k, v]) => `<option value="${k}"${(p?.tracking || "none") === k ? " selected" : ""}>${v}</option>`).join("")}</select>${locked ? `<small>Fixed because stock has been recorded.</small>` : ""}</label>
            <label class="inv2-field">Base unit<select class="inv2-input" name="base_unit"${locked ? " disabled" : ""}>${units.map(u => `<option value="${esc(u.id)}"${u.id === baseUnit ? " selected" : ""}>${esc(u.name)} (${esc(u.code)})</option>`).join("")}</select></label>
            <label class="inv2-field">Tax rate %<input class="inv2-input" name="tax_rate" type="number" min="0" max="100" step="0.01" value="${esc(dRate)}"></label>
            <label class="inv2-check">${`<input type="checkbox" name="incl"${dIncl ? " checked" : ""}>`} Prices include tax</label>
          </div></section>

          <section class="inv2-form-section"><div class="inv2-form-section-head"><h3>Prices, SKU and barcodes</h3>
            <label class="inv2-check"><input type="checkbox" data-multi${multi ? " checked" : ""}> This product has variants (size, colour, storage…)</label></div>
            <div data-variants>${variants.map((v, i) => variantRow(v, i, multi)).join("")}</div>
            <button type="button" class="inv2-btn small" data-add-variant${multi ? "" : " hidden"}><i class="fa-solid fa-plus" aria-hidden="true"></i> Add variant</button>
          </section>

          <section class="inv2-form-section"><h3>Packs and cartons <small>optional</small></h3>
            <p class="inv2-note">Sell or receive in bigger units, for example 1 carton = 12 pieces. A pack barcode adds that many base units when scanned.</p>
            <div data-packs>${packs.map(pk => packRow(pk, units)).join("")}</div>
            <button type="button" class="inv2-btn small" data-add-pack><i class="fa-solid fa-plus" aria-hidden="true"></i> Add pack size</button>
          </section>

          <details class="inv2-form-section"${p && (p.manufacturer || p.model || p.warranty_months || p.description) ? " open" : ""}><summary><h3>More details <small>optional</small></h3></summary><div class="inv2-form-grid">
            <label class="inv2-field">Manufacturer<input class="inv2-input" name="manufacturer" maxlength="80" value="${esc(p?.manufacturer || "")}"></label>
            <label class="inv2-field">Model<input class="inv2-input" name="model" maxlength="80" value="${esc(p?.model || "")}"></label>
            <label class="inv2-field">Warranty (months)<input class="inv2-input" name="warranty" type="number" min="0" max="600" step="1" value="${esc(p?.warranty_months ?? "")}"></label>
            <label class="inv2-field">Country of origin<input class="inv2-input" name="origin" maxlength="60" value="${esc(p?.country_of_origin || "")}"></label>
            <label class="inv2-field wide">Description<textarea class="inv2-input" name="description" rows="2" maxlength="2000">${esc(p?.description || "")}</textarea></label>
            <label class="inv2-field wide">Notes<textarea class="inv2-input" name="notes" rows="2" maxlength="2000">${esc(p?.notes || "")}</textarea></label>
          </div></details>

          ${window.TriplemAttachments ? `<section class="inv2-form-section inv2-photos" data-photos-section><h3>Photos and documents <small>optional</small></h3>
            <p class="inv2-note">Product photos, warranty cards or supplier sheets. Photos are resized before upload and stored privately; if you are offline they upload when the connection is back.</p>
            <div data-att-anchor></div></section>` : ""}

          ${!p ? `<section class="inv2-form-section" data-opening-section><h3>Opening stock <small>optional</small></h3>
            <p class="inv2-note" data-opening-hint>Quantity you already have. You can also add stock later in Stock Management.</p>
            <div class="inv2-form-grid">
              <label class="inv2-field">Location<select class="inv2-input" name="open_loc">${locs.map(l => `<option value="${esc(l.id)}"${l.id === (I().location() || I().settings().default_location_id) ? " selected" : ""}>${esc(l.name)}</option>`).join("")}</select></label>
              <label class="inv2-field">Quantity<input class="inv2-input" name="open_qty" type="number" min="0" step="any" inputmode="decimal" placeholder="0"></label>
              <label class="inv2-field">Cost per unit<input class="inv2-input" name="open_cost" type="number" min="0" step="0.01" inputmode="decimal" placeholder="Uses cost price"></label>
              <label class="inv2-field" data-open-batch hidden>Batch number<input class="inv2-input" name="open_batch" maxlength="60"></label>
              <label class="inv2-field" data-open-batch hidden>Expiry date<input class="inv2-input" name="open_expiry" type="date"></label>
              <label class="inv2-field wide" data-open-serials hidden>Serial / IMEI numbers<textarea class="inv2-input mono" name="open_serials" rows="3" placeholder="One per line — scan each device"></textarea></label>
            </div>
            <p class="inv2-note" data-opening-multi hidden>Opening stock for products with variants is added per variant in Stock Management after saving.</p>
          </section>` : ""}
        </div>
        ${p ? `<aside class="inv2-editor-side"><h3>Stock now</h3><ul class="inv2-stock-mini">${stockSummary}</ul>
          <button type="button" class="inv2-btn small" data-goto-stock><i class="fa-solid fa-warehouse" aria-hidden="true"></i> Open in stock</button>
          ${I().canDelete() ? `<button type="button" class="inv2-btn small ${p.is_active ? "danger-ghost" : ""}" data-archive>${p.is_active ? "Archive product" : "Restore product"}</button>` : ""}</aside>` : ""}
      </div>`;

    const dlg = I().dialog({
      title: p ? (editable ? "Edit product" : "Product") : "Add product", subtitle: p ? `${p.variants.length} variant${p.variants.length === 1 ? "" : "s"}` : "", wide: true,
      submitLabel: p ? "Save changes" : "Save product", body,
      onSubmit: editable ? async f => { const saved = await save(f, p); I().invalidateSummary(); if (preset.onSaved) preset.onSaved(saved); else refreshAfter(listEl); Shell().toast(p ? "Product saved." : "Product added."); } : null,
      onOpen(f) {
        Shell().setDirty(true);
        if (!editable) f.querySelectorAll("input,select,textarea,button:not([data-close])").forEach(x => { x.disabled = true; });
        f.querySelector("[data-pick-icon]")?.addEventListener("click", async () => { const r = await I().iconPicker(icon); if (r) { icon = r; f.dataset.icon = r; f.querySelector("[data-pick-icon]").innerHTML = `${I().iconHtml(icon, "xl")}<small>Icon</small>`; } });
        const vbox = f.querySelector("[data-variants]");
        const readVariants = () => [...vbox.querySelectorAll("[data-variant]")].map((r, i) => ({ id: r.dataset.id || "", name: r.querySelector("[name=v_name]")?.value || "", sku: r.querySelector("[name=v_sku]").value, barcodes: r.querySelector("[name=v_barcodes]").value.split(/[,\s]+/).filter(Boolean).map(b => ({ barcode: b })), cost_price: r.querySelector("[name=v_cost]").value, sell_price: r.querySelector("[name=v_price]").value, wholesale_price: r.querySelector("[name=v_wholesale]").value, min_stock: r.querySelector("[name=v_min]").value, reorder_qty: r.querySelector("[name=v_reorder]").value }));
        const redraw = () => { vbox.innerHTML = variants.map((v, i) => variantRow(v, i, multi)).join(""); bindVariantRows(); syncOpening(); };
        const bindVariantRows = () => {
          vbox.querySelectorAll("[data-gen]").forEach(b => b.addEventListener("click", () => { const inp = b.parentElement.querySelector("input"); inp.value = [inp.value.trim(), internalBarcode()].filter(Boolean).join(", "); inp.dispatchEvent(new Event("input", { bubbles: true })); }));
          vbox.querySelectorAll("[data-remove-variant]").forEach((b, i) => b.addEventListener("click", () => { variants = readVariants(); if (variants.length <= 1) return; variants.splice(i, 1); redraw(); }));
          // A scanner ends with Enter: keep it in the barcode field instead of submitting the form.
          vbox.querySelectorAll("[name=v_barcodes]").forEach(inp => inp.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); if (inp.value && !inp.value.trim().endsWith(",")) inp.value = inp.value.trim() + ", "; } }));
        };
        bindVariantRows();
        const margins = () => vbox.querySelectorAll("[data-variant]").forEach(x => { const m = margin({ cost_price: x.querySelector("[name=v_cost]").value || null, sell_price: x.querySelector("[name=v_price]").value, tax_rate: f.tax_rate.value, price_includes_tax: f.incl.checked }); x.querySelector("[data-margin]").textContent = m == null ? "" : `${m}% margin without tax`; });
        f.addEventListener("input", margins); margins();
        let nt = 0; f.name.addEventListener("input", () => { clearTimeout(nt); nt = setTimeout(async () => { const box = f.querySelector("[data-similar]"); if (!I().upgraded() || !Off().online()) return; try { const l = await I().rpc("app_inv2_similar_products", { p_name: f.name.value, p_except: p?.id || null }); box.className = "warn"; box.textContent = l.length ? `A product with this name exists already: ${l.map(x => x.name).join(", ")}` : ""; } catch (_) {} }, 500); });
        const pic = f.querySelector("[data-pic-add]"), file = f.querySelector("[data-pic-file]"), showPic = u => { pic.innerHTML = u ? `<img src="${esc(u)}" alt=""><small>Change</small>` : `<i class="fa-solid fa-image" aria-hidden="true"></i><small>Picture</small>`; };
        if (p?.thumb_at) Off().thumbs([{ product_id: p.id, thumb_at: p.thumb_at }]).then(x => { if (x[p.id] && f._thumb === undefined) showPic(x[p.id]); });
        pic.addEventListener("click", () => file.click()); file.addEventListener("change", async () => { const x = file.files[0]; file.value = ""; if (!x) return; try { let q = 0.82, u = ""; do { u = await window.TriplemInv2Printer.shrink(x, 200, 200, "image/webp", q); q -= 0.14; } while (u.length > 23500 && q > 0.15); f._thumb = u; showPic(u); } catch (e) { Shell().toast(e.message); } });
        f.querySelector("[data-multi]").addEventListener("change", e => { variants = readVariants(); multi = e.target.checked; if (!multi) variants = variants.slice(0, 1).map(v => ({ ...v, name: "" })); f.querySelector("[data-add-variant]").hidden = !multi; redraw(); });
        f.querySelector("[data-add-variant]").addEventListener("click", () => { variants = readVariants(); variants.push({ name: "", sku: "", barcodes: [], cost_price: variants[0]?.cost_price || "", sell_price: variants[0]?.sell_price || "", min_stock: variants[0]?.min_stock || 0 }); redraw(); vbox.lastElementChild?.querySelector("input")?.focus(); });
        f.querySelector("[data-add-pack]").addEventListener("click", () => { f.querySelector("[data-packs]").insertAdjacentHTML("beforeend", packRow({}, units)); });
        f.querySelector("[data-packs]").addEventListener("click", e => { if (e.target.closest("[data-remove-pack]")) e.target.closest("[data-pack]").remove(); });
        const syncOpening = () => {
          const sec = f.querySelector("[data-opening-section]"); if (!sec) return;
          const trk = f.tracking.value, svc = f.product_type.value === "service";
          sec.hidden = svc;
          f.querySelectorAll("[data-open-batch]").forEach(x => { x.hidden = trk !== "batch" || multi; });
          f.querySelector("[data-open-serials]").hidden = !(trk === "serial" || trk === "imei") || multi;
          f.querySelector("[data-opening-multi]").hidden = !multi;
          f.querySelectorAll("[name=open_qty],[name=open_cost],[name=open_loc]").forEach(x => { x.closest("label").hidden = multi; });
          if (!multi && (trk === "serial" || trk === "imei")) f.open_qty.closest("label").hidden = true;
        };
        f.tracking.addEventListener("change", syncOpening); f.product_type.addEventListener("change", syncOpening);
        syncOpening();
        f.querySelector("[data-goto-stock]")?.addEventListener("click", () => { dlg.close(true); window.TriplemInv2Stock?.openProduct?.(p.id); });
        f.querySelector("[data-archive]")?.addEventListener("click", async () => {
          if (!confirm(p.is_active ? "Archive this product? It disappears from lists and sales; its history is kept." : "Restore this product?")) return;
          try { await I().rpc("app_inv2_product_archive", { p_id: p.id, p_active: !p.is_active }); dlg.close(true); I().invalidateSummary(); refreshAfter(listEl); }
          catch (ex) { f.querySelector("[data-error]").textContent = ex.message || String(ex); }
        });
        f._readVariants = readVariants;
        mountPhotos(f, p);
      }
    });
  }

  // Photos and documents use the shared Triplem VIP attachment service (module "inventory_product").
  const ATT_MODULE = "inventory_product";
  function mountPhotos(f, p) {
    const A = window.TriplemAttachments, anchor = f.querySelector("[data-att-anchor]");
    if (!A || !anchor) return;
    try {
      A.mount(f, { module: ATT_MODULE, before: anchor });
      const ctl = A.prepare(f, ATT_MODULE);
      if (ctl?.host) {
        ctl.host.classList.add("inv2-att");
        const add = ctl.host.querySelector(".tm-att-add");
        if (add) add.innerHTML = `<i class="fa-solid fa-camera" aria-hidden="true"></i> Add photo or document`;
      }
      // The section follows the storage switch: hidden when file storage is not set up.
      const sec = f.querySelector("[data-photos-section]");
      const sync = () => { if (sec && ctl?.host) sec.hidden = ctl.host.hidden; };
      sync(); new MutationObserver(sync).observe(ctl.host, { attributes: true, attributeFilter: ["hidden"] });
      if (p?.id) A.showExisting(f, { module: ATT_MODULE, id: p.id });
    } catch (e) { console.warn("Inventory 2.0 photos unavailable", e); }
  }
  async function savePhotos(f, snap, productId) {
    const A = window.TriplemAttachments;
    if (!A || !snap || (!snap.items.length && !snap.removed.length)) return;
    try {
      await A.commit(snap, { module: ATT_MODULE, id: productId });
      // Clear the picked files so a second press of Save (e.g. after an opening-stock error) does not queue them again.
      A.reset(f); A.showExisting(f, { module: ATT_MODULE, id: productId });
    }
    catch (e) { Shell().toast(`The product was saved, but its files could not be stored on this device: ${e.message || e}`); }
  }

  function packRow(pk, units) {
    return `<div class="inv2-pack" data-pack>
      <label class="inv2-field">Unit<select class="inv2-input" name="pk_unit">${units.map(u => `<option value="${esc(u.id)}"${u.id === pk.unit_id ? " selected" : ""}>${esc(u.name)} (${esc(u.code)})</option>`).join("")}</select></label>
      <label class="inv2-field">Contains (base units)<input class="inv2-input" name="pk_factor" type="number" min="0.000001" step="any" value="${esc(pk.factor ?? "")}" placeholder="e.g. 12"></label>
      <button type="button" class="inv2-icon-btn small" data-remove-pack aria-label="Remove pack size"><i class="fa-solid fa-trash" aria-hidden="true"></i></button></div>`;
  }

  async function save(f, p) {
    const name = f.name.value.trim();
    if (!name) throw new Error("Enter the product name.");
    const variants = f._readVariants();
    const multiOn = f.querySelector("[data-multi]").checked;
    if (multiOn && variants.some(v => !v.name.trim())) throw new Error("Give every variant a name (for example 128GB Black).");
    for (const v of variants) {
      if (v.sell_price === "" && f.product_type.value !== "service") throw new Error("Enter a selling price for every variant.");
      v.barcodes = v.barcodes.map(b => ({ barcode: b.barcode, symbology: symbologyOf(b.barcode), is_internal: /^2\d{12}$/.test(b.barcode) }));
    }
    const all = variants.flatMap(v => v.barcodes.map(b => b.barcode));
    if (new Set(all).size !== all.length) throw new Error("The same barcode is entered twice.");
    const packs = [...f.querySelectorAll("[data-pack]")].map(r => ({ unit_id: r.querySelector("[name=pk_unit]").value, factor: r.querySelector("[name=pk_factor]").value })).filter(x => x.factor);
    const boot = I().boot();
    const catName = f.category.value.trim(), brandName = f.brand.value.trim();
    const cat = (boot.categories || []).find(c => c.name.toLowerCase() === catName.toLowerCase());
    const brand = (boot.brands || []).find(b => b.name.toLowerCase() === brandName.toLowerCase());
    const payload = {
      id: p?.id || f._savedId || null, name, category_id: cat?.id || null, category_name: cat ? null : catName || null, brand_id: brand?.id || null, brand_name: brand ? null : brandName || null,
      product_type: f.product_type.value, tracking: f.tracking.value, base_unit_id: f.base_unit.value, tax_rate: f.tax_rate.value || 0, price_includes_tax: f.incl.checked,
      icon_id: f.dataset.icon || p?.icon_id || null, manufacturer: f.manufacturer.value, model: f.model.value, warranty_months: f.warranty.value,
      country_of_origin: f.origin.value, description: f.description.value, notes: f.notes.value, is_active: p ? p.is_active : true, units: packs, variants
    };
    if (I().upgraded()) { payload.supplier_id = f.supplier.value || null; if (p?.updated_at) payload.updated_at = p.updated_at; }
    if (!p && f._savedId && f._savedVariants) payload.variants = payload.variants.map((v, i) => ({ ...v, id: f._savedVariants[i] || "" }));
    const A = window.TriplemAttachments;
    if (A?.busy?.(f)) throw new Error("A photo is still being prepared. Wait a moment and save again.");
    const snap = A?.take?.(f) || null;
    let saved;
    try { saved = await I().rpc("app_inv2_product_save", { p_product: payload }); }
    catch (ex) { if (snap) A.restore(snap); throw ex; }
    if (f._thumb !== undefined && I().upgraded()) { try { await I().rpc("app_inv2_thumb_save", { p_product_id: saved.id, p_thumb: f._thumb }); f._thumb = undefined; } catch (e) { Shell().toast(`The product was saved, but not its picture: ${e.message || e}`); } }
    await savePhotos(f, snap, saved.id);
    // Remember the new product so a retry (e.g. after an opening-stock error) updates it instead of adding a copy.
    if (!p) { f._savedId = saved.id; f._savedVariants = saved.variants.map(v => v.id); }
    // Opening stock for a new single-variant product.
    if (!p && f.product_type.value !== "service" && !multiOn) {
      const trk = f.tracking.value;
      const serials = (f.open_serials?.value || "").split(/[\n,]+/).map(s => s.trim()).filter(Boolean);
      const qty = (trk === "serial" || trk === "imei") ? serials.length : Number(f.open_qty.value || 0);
      if (qty > 0) {
        const line = { variant_id: saved.variants[0].id, qty, unit_cost: f.open_cost.value || saved.variants[0].cost_price || 0 };
        if (trk === "batch") { line.batch_no = f.open_batch.value.trim(); line.expiry_date = f.open_expiry.value || null; }
        if (serials.length) line.serials = serials;
        try { await I().rpc("app_inv2_stock_adjust", { p_client_op_id: I().opId(), p_location_id: f.open_loc.value, p_type: "opening", p_lines: [line], p_note: "Opening stock" }); }
        catch (ex) { throw new Error(`The product was saved, but the opening stock was not: ${ex.message || ex}. Add it in Stock Management.`); }
      }
    }
    await I().loadBoot(true);
    return saved;
  }

  function init() { Shell()?.register("products", { render }); }
  window.TriplemInv2Products = { openEditor, internalBarcode, symbologyOf, ean13Check, margin };
  if (window.TriplemInventoryV2Shell) init(); else document.addEventListener("DOMContentLoaded", init);
})();
