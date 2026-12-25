/* Triplem VIP Inventory 2.0 - the optional link to Accounting (owner only): which accounts receive cash, card and bank
 * money, receivables, payables, inventory, sales, cost of goods sold and tax, plus anything waiting to post.
 */
(function () {
  "use strict";
  const I = () => window.TriplemInv2;
  const Shell = () => window.TriplemInventoryV2Shell;
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const KEYS = [["cash", "Cash received", "asset"], ["card", "Card payments", "asset"], ["bank", "Bank, cheque and wallet", "asset"], ["receivable", "Customer balances (receivable)", "asset"],
    ["payable", "Supplier balances (payable)", "liability"], ["inventory", "Inventory (stock asset)", "asset"], ["sales", "Sales", "income"], ["cogs", "Cost of goods sold", "expense"],
    ["output_tax", "Tax on sales (output)", "liability"], ["input_tax", "Tax on purchases (input)", "asset"], ["purchases_expense", "Purchases of services / non-stock", "expense"]];

  async function loadAccounting(box, owner) {
    let a;
    try { a = await I().rpc("app_inv2_accounting_status"); } catch (e) { box.innerHTML = `<p class="inv2-note">${esc(e.message || e)}</p>`; return; }
    const pending = a.pending || [];
    const head = `<p class="inv2-note">When switched on, every sale, return, purchase and payment posts one balanced journal to Accounting automatically: purchases go to the Inventory asset, sales to Sales with cost of goods sold at the recorded cost. Inventory 2.0 works fully without it.</p>`;
    const pend = pending.length ? `<div class="inv2-alert inv2-alert-warn"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i><div><strong>${pending.length} document${pending.length === 1 ? " is" : "s are"} waiting to post.</strong>
        <ul class="inv2-pend">${pending.slice(0, 6).map(p => `<li>${esc(p.doc_no || p.source_type)} · ${esc(p.doc_date || "")} — ${esc(p.message || "")}</li>`).join("")}</ul>
        ${I().canEdit() ? `<button type="button" class="inv2-btn small" data-retry>Post now</button>` : ""}</div></div>` : "";
    if (!owner) { box.innerHTML = head + `<p><span class="inv2-badge ${a.enabled ? "ok" : "muted"}">${a.enabled ? "Connected" : "Not connected"}</span> ${a.enabled ? `${a.posted} posted` : ""}</p>` + pend; bindRetry(box, owner); return; }
    if (!a.accounting_ready) { box.innerHTML = head + `<p class="inv2-note"><i class="fa-solid fa-circle-info" aria-hidden="true"></i> Open the Accounting section of Triplem VIP once so its chart of accounts is created, then come back here to connect.</p>` + pend; bindRetry(box, owner); return; }
    const opts = (type, sel) => `<option value="">— choose —</option>` + (a.accounts || []).map(x => `<option value="${esc(x.id)}"${x.id === sel ? " selected" : ""}>${esc(x.code)} · ${esc(x.name)}${x.type !== type ? ` (${esc(x.type)})` : ""}</option>`).join("");
    const mismatch = a.accounting_currency && a.inventory_currency && a.accounting_currency !== a.inventory_currency;
    box.innerHTML = head + `
      <label class="inv2-switch-row"><span><strong>Post to Accounting</strong><small>${a.enabled ? `${a.posted} document${a.posted === 1 ? "" : "s"} posted` : "Off"}${mismatch ? ` · Accounting uses ${esc(a.accounting_currency)}, Inventory 2.0 uses ${esc(a.inventory_currency)}` : ""}</small></span>
        <span class="inv2-switch"><input type="checkbox" data-on${a.enabled ? " checked" : ""}${mismatch && !a.enabled ? " disabled" : ""}><span></span></span></label>
      <details class="inv2-map"${a.enabled ? "" : " open"}><summary>Accounts used</summary><div class="inv2-form-grid">${KEYS.map(([k, label, type]) => `<label class="inv2-field">${esc(label)}<select class="inv2-input" data-k="${k}">${opts(type, a.map?.[k])}</select></label>`).join("")}</div>
        <p class="inv2-note">Empty choices are filled from the standard chart (1000 cash, 1010 bank, 1100 receivable, 2000 payable, 1200 inventory, 4000 sales, 5000 cost of goods sold, 2100 output tax, 1150 input tax, 5100 purchases).</p>
        <div class="inv2-form-actions"><button type="button" class="inv2-btn primary small" data-save-map>Save accounts</button></div></details>` + pend;
    const save = async enabled => {
      const map = Object.fromEntries([...box.querySelectorAll("[data-k]")].map(s => [s.dataset.k, s.value]).filter(([, v]) => v));
      try { await I().rpc("app_inv2_accounting_connect", { p_enabled: enabled, p_map: map }); Shell().toast(enabled ? "Inventory 2.0 now posts to Accounting." : "Posting to Accounting is off."); await I().loadBoot(true); loadAccounting(box, owner); }
      catch (e) { Shell().toast(e.message || String(e)); loadAccounting(box, owner); }
    };
    box.querySelector("[data-on]").addEventListener("change", e => save(e.target.checked));
    box.querySelector("[data-save-map]").addEventListener("click", () => save(box.querySelector("[data-on]").checked));
    bindRetry(box, owner);
  }
  function bindRetry(box, owner) {
    box.querySelector("[data-retry]")?.addEventListener("click", async e => {
      e.target.disabled = true;
      try { const r = await I().rpc("app_inv2_accounting_retry"); Shell().toast(`${r.posted} posted${r.pending ? `, ${r.pending} still waiting` : ""}.`); await I().loadBoot(true); loadAccounting(box, owner); }
      catch (ex) { Shell().toast(ex.message || String(ex)); e.target.disabled = false; }
    });
  }

  window.TriplemInv2SettingsSales = { accounting: (box) => loadAccounting(box, I().isOwner()) };
})();
