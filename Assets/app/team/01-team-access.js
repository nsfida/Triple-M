/* Triplem VIP · Team Access v2 (2026-12-01)
 *
 * The Company Administrator (or a member allowed to manage the team) opens a member's access in a
 * side panel: a starting template, every permission by section and action (search, select all per
 * section), which wallets the member may see or change, a plain-language summary and the change
 * history. Everything is checked again on the server (migration 252): this screen only edits.
 *
 * For a signed-in team member this file also
 *   - checks their access every minute and when the window gets focus, and refreshes the app when
 *     an administrator changed it (the server applies changes at once, even without this), and
 *   - shows wallets they may not open as blurred cards with a lock (name only, no amounts).
 */
(function initTriplemTeamAccess(global){
  "use strict";

  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const rpc = (fn, args) => global.supabaseRpc(fn, args || {});
  // supabaseRpc hands back a one-item list as the item itself
  const asList = v => Array.isArray(v) ? v : (v && typeof v === "object" && Object.keys(v).length ? [v] : []);

  const MODULES = [
    ["dashboard", "Dashboard", "fa-solid fa-gauge-high", "Figures and charts on the dashboard"],
    ["expenses", "Wallets & expenses", "fa-solid fa-wallet", "Wallets, spending, money received and transfers"],
    ["inventory", "Inventory & invoices", "fa-solid fa-boxes-stacked", "Stock, sales, purchases and invoices"],
    ["loans", "Loans", "fa-solid fa-hand-holding-dollar", "Money given, received, taken and returned"],
    ["installments", "Installments", "fa-solid fa-calendar-check", "Bought and sold payment plans"],
    ["notes", "Notes", "fa-solid fa-note-sticky", "Notes, reminders and checklists"],
    ["bitcoin", "Bitcoin", "fa-brands fa-bitcoin", "Bitcoin wallets"],
    ["assets", "Assets & depreciation", "fa-solid fa-building", "Assets, depreciation and asset sales"],
    ["accounting", "Accounting", "fa-solid fa-scale-balanced", "Books, journals, invoices, VAT and statements"],
    ["insurance", "Insurance", "fa-solid fa-shield-heart", "Insurance companies, policies and sales"],
    ["reports", "Reports & audit", "fa-solid fa-file-lines", "Reports, audit report and PDF downloads"],
    ["settings", "Currency & settings", "fa-solid fa-sliders", "Currency settings of the workspace"],
    ["team", "Company team", "fa-solid fa-users-gear", "Team activity and managing other members"]
  ];
  const ACTIONS = { view: "View", create: "Create", edit: "Edit", delete: "Delete", export: "Export", manage: "Manage members" };
  const DEFAULT_CATALOGUE = {
    dashboard: ["view"], expenses: ["view", "create", "edit", "delete", "export"], inventory: ["view", "create", "edit", "delete", "export"],
    loans: ["view", "create", "edit", "delete", "export"], installments: ["view", "create", "edit", "delete", "export"], notes: ["view", "create", "edit", "delete"],
    bitcoin: ["view", "create", "edit", "delete"], assets: ["view", "create", "edit", "delete", "export"], accounting: ["view", "create", "edit", "delete", "export"],
    insurance: ["view"], reports: ["view", "export"], settings: ["view"], team: ["view", "manage"]
  };
  const ALL_VIEW = Object.fromEntries(MODULES.filter(([m]) => m !== "team").map(([m]) => [m, ["view"]]));
  const TEMPLATES = {
    accountant: { label: "Accountant", icon: "fa-solid fa-calculator", note: "Books, wallets, loans, assets and reports. Cannot delete outside Accounting.", wallets: "all",
      perms: { dashboard: ["view"], expenses: ["view", "create", "edit", "export"], loans: ["view", "create", "edit", "export"], installments: ["view", "create", "edit", "export"],
        assets: ["view", "create", "edit", "export"], accounting: ["view", "create", "edit", "delete", "export"], reports: ["view", "export"], inventory: ["view"], settings: ["view"] } },
    cashier: { label: "Cashier", icon: "fa-solid fa-cash-register", note: "Records spending and sales in the wallets you choose. No editing or deleting.", wallets: "selected",
      perms: { dashboard: ["view"], expenses: ["view", "create"], inventory: ["view", "create"] } },
    inventory_manager: { label: "Inventory Manager", icon: "fa-solid fa-boxes-stacked", note: "Full control of inventory and its reports. No wallets.", wallets: "none",
      perms: { dashboard: ["view"], inventory: ["view", "create", "edit", "delete", "export"], reports: ["view", "export"] } },
    sales_manager: { label: "Sales Manager", icon: "fa-solid fa-chart-line", note: "Sales, customers' loans and installments, notes and reports. No wallets.", wallets: "none",
      perms: { dashboard: ["view"], inventory: ["view", "create", "edit", "export"], loans: ["view", "create"], installments: ["view", "create", "edit"], notes: ["view", "create", "edit"], reports: ["view", "export"] } },
    read_only: { label: "Read-only", icon: "fa-solid fa-eye", note: "Sees every section and wallet. Cannot change anything or download.", wallets: "all", perms: ALL_VIEW },
    custom: { label: "Custom", icon: "fa-solid fa-sliders", note: "Choose every permission yourself.", wallets: null, perms: null }
  };
  const templateLabel = t => t === "legacy" ? "Previous privileges" : (TEMPLATES[t]?.label || "Custom");

  // ---- helpers -------------------------------------------------------------------------------
  const toSets = perms => Object.fromEntries(Object.entries(perms || {}).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, new Set(v)]));
  const toPlain = sets => Object.fromEntries(Object.entries(sets).filter(([, s]) => s.size).map(([k, s]) => [k, [...s]]));
  const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function catalogue(st){
    const c = Array.isArray(st.data?.catalogue) ? Object.fromEntries(st.data.catalogue.map(x => [x.id, x.actions])) : DEFAULT_CATALOGUE;
    return c;
  }
  function snapshot(st){
    const perms = toPlain(st.perms);
    Object.keys(perms).forEach(k => perms[k].sort());
    const wallets = st.mode === "selected" ? [...st.wallets.entries()].map(([id, level]) => ({ id, level })).sort((a, b) => a.id < b.id ? -1 : 1) : [];
    return { template: st.template === "legacy" ? "custom" : st.template, permissions: Object.fromEntries(Object.entries(perms).sort()), wallet_mode: st.mode, wallets };
  }
  // what the actor may grant (null = everything: Company Administrator)
  function canGrant(st, mod, act){
    const L = st.data?.limits || {};
    if (L.self) return false;
    if (mod === "team" && act === "manage") return !!L.is_owner;
    if (L.is_owner || !L.permissions) return true;
    return Array.isArray(L.permissions[mod]) && L.permissions[mod].includes(act);
  }
  function setAct(st, mod, act, on){
    const s = st.perms[mod] || (st.perms[mod] = new Set());
    if (on) { s.add(act); if (act !== "view" && catalogue(st)[mod]?.includes("view") && !(mod === "team" && act === "manage")) s.add("view"); }
    else { s.delete(act); if (act === "view") s.clear(); }
  }
  function applyTemplate(st, id){
    const t = TEMPLATES[id]; if (!t) return;
    st.template = id;
    if (!t.perms) return; // custom keeps the current choice
    const keepManage = st.perms.team?.has("manage") && !(st.data?.limits?.is_owner);
    st.perms = toSets(JSON.parse(JSON.stringify(t.perms)));
    if (keepManage) setAct(st, "team", "manage", true); // a manager cannot take this away
    // a manager cannot grant what they do not have: drop it quietly
    Object.entries(st.perms).forEach(([m, s]) => [...s].forEach(a => { if (!canGrant(st, m, a) && !(m === "team" && a === "manage" && keepManage)) s.delete(a); }));
    if (t.wallets === "all" && st.data?.limits?.all_wallets === false) st.mode = "selected";
    else if (t.wallets) st.mode = t.wallets;
  }
  function summaryLines(st){
    const out = [];
    MODULES.forEach(([m, label]) => {
      const s = st.perms[m]; if (!s || !s.size) return;
      const acts = (catalogue(st)[m] || []).filter(a => s.has(a)).map(a => ACTIONS[a].toLowerCase());
      out.push([label, acts]);
    });
    return out;
  }
  function walletLine(st){
    if (!(st.perms.expenses?.has("view"))) return "No wallets (Wallets & expenses is off)";
    if (st.mode === "all") return "All wallets, including new ones";
    if (st.mode === "none") return "No wallets";
    const v = [...st.wallets.values()];
    return `${v.length} wallet${v.length === 1 ? "" : "s"} (${v.filter(x => x === "edit").length} can change)`;
  }

  // ---- panel -----------------------------------------------------------------------------------
  function headFor(st){
    const m = st.data?.member || st.member || {};
    const a = st.data?.access || {};
    const pills = [`<span class="aum-pill is-info"><i class="fa-solid fa-user-shield" aria-hidden="true"></i>${esc(templateLabel(st.dirty ? st.template : a.template))}</span>`];
    if (st.dirty) pills.push(`<span class="aum-pill is-warn"><i class="fa-solid fa-pen" aria-hidden="true"></i>Not saved</span>`);
    if (m.is_active === false) pills.push(`<span class="aum-pill is-bad">Disabled</span>`);
    return { title: m.display_name || m.username || "Team member", sub: `${esc(m.title || "Team Member")} · @${esc(m.username || "")} · access`,
      pills, avatar: '<i class="fa-solid fa-user-shield" aria-hidden="true"></i>' };
  }
  function saveBar(st){
    const L = st.data?.limits || {};
    if (L.self) return `<div class="aum-note is-warn"><i class="fa-solid fa-lock" aria-hidden="true"></i><div>You cannot change your own access.</div></div>`;
    return `<div class="tm-ta-savebar${st.dirty ? " is-on" : ""}" role="region" aria-label="Save access">
        <span>${st.dirty ? "You have changes that are not saved." : "Access is saved."}</span>
        <span class="tm-ta-savebar-btns"><button type="button" class="aum-btn" data-dp-act="ta-discard"${st.dirty ? "" : " disabled"}>Discard</button>
        <button type="button" class="aum-btn is-primary" data-dp-act="ta-save"${st.dirty && !st.busy ? "" : " disabled"}><i class="fa-solid fa-floppy-disk" aria-hidden="true"></i> ${st.busy ? "Saving…" : "Save access"}</button></span>
      </div>`;
  }
  function permsHtml(st){
    const L = st.data?.limits || {};
    const cat = catalogue(st);
    const legacy = st.data?.access && st.data.access.v2 === false;
    const tpl = Object.entries(TEMPLATES).map(([id, t]) => `<button type="button" class="tm-ta-tpl${st.template === id ? " is-on" : ""}" data-dp-act="ta-tpl" data-v="${id}" aria-pressed="${st.template === id}"${L.self ? " disabled" : ""}>
        <i class="${t.icon}" aria-hidden="true"></i><b>${esc(t.label)}</b><small>${esc(t.note)}</small></button>`).join("");
    const rows = MODULES.map(([m, label, icon, desc]) => {
      const acts = cat[m] || []; if (!acts.length) return "";
      const s = st.perms[m] || new Set();
      const all = acts.every(a => s.has(a));
      const chips = acts.map(a => {
        const ok = canGrant(st, m, a);
        return `<button type="button" class="tm-ta-act${s.has(a) ? " is-on" : ""}" data-dp-act="ta-act" data-m="${m}" data-a="${a}" aria-pressed="${s.has(a)}"${ok ? "" : ` disabled title="You cannot grant this"`}>${s.has(a) ? '<i class="fa-solid fa-check" aria-hidden="true"></i>' : ""}${esc(ACTIONS[a])}</button>`;
      }).join("");
      return `<div class="tm-ta-mod" data-ta-row="${esc((label + " " + desc + " " + acts.map(a => ACTIONS[a]).join(" ")).toLowerCase())}">
          <span class="tm-ta-mod-ico" aria-hidden="true"><i class="${icon}"></i></span>
          <span class="tm-ta-mod-txt"><b>${esc(label)}</b><small>${esc(desc)}</small></span>
          <button type="button" class="tm-ta-all" data-dp-act="ta-mod" data-m="${m}" aria-pressed="${all}"${L.self ? " disabled" : ""}>${all ? "Clear" : "All"}</button>
          <span class="tm-ta-acts" role="group" aria-label="${esc(label)}">${chips}</span>
        </div>`;
    }).join("");
    return `${legacy ? `<div class="aum-note is-warn"><i class="fa-solid fa-clock-rotate-left" aria-hidden="true"></i><div>This member still uses the <b>previous privileges</b>, shown below exactly as they work today (all wallets). Saving moves them to the new access settings.</div></div>` : ""}
      <section class="aum-section"><h3>Start from a template</h3><div class="tm-ta-tpls">${tpl}</div></section>
      <section class="aum-section"><h3>Permissions</h3>
        <div class="tm-ta-tools">
          <label class="tm-ta-search"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input type="search" data-ta-search placeholder="Search permissions…" aria-label="Search permissions" autocomplete="off"></label>
          <button type="button" class="aum-btn" data-dp-act="ta-every"${L.self || !L.is_owner ? " disabled" : ""}>Select all</button>
          <button type="button" class="aum-btn" data-dp-act="ta-none"${L.self ? " disabled" : ""}>Clear all</button>
        </div>
        <div class="tm-ta-mods">${rows}</div>
        <p class="tm-ta-empty hide">No permission matches your search.</p>
      </section>
      ${saveBar(st)}`;
  }
  function walletsHtml(st){
    const L = st.data?.limits || {};
    const list = asList(st.data?.wallets);
    const off = !(st.perms.expenses?.has("view"));
    const seg = [["all", "All wallets"], ["selected", "Selected wallets"], ["none", "No wallets"]].map(([v, l]) => {
      const dis = L.self || (v === "all" && L.all_wallets === false);
      return `<button type="button" class="${st.mode === v ? "is-on" : ""}" data-dp-act="ta-wmode" data-v="${v}" aria-pressed="${st.mode === v}"${dis ? " disabled" : ""}>${l}</button>`;
    }).join("");
    const rows = list.map(w => {
      const lv = st.wallets.get(w.id) || "";
      const opts = [["", "No access"], ["view", "View"], ["edit", "View & change"]].map(([v, l]) =>
        `<button type="button" class="${lv === v ? "is-on" : ""}" data-dp-act="ta-wlevel" data-id="${esc(w.id)}" data-v="${v}" aria-pressed="${lv === v}"${L.self ? " disabled" : ""}>${l}</button>`).join("");
      return `<div class="tm-ta-wallet${lv ? "" : " is-off"}" data-ta-wrow="${esc(String(w.name || "").toLowerCase())}">
          <span class="tm-ta-mod-ico" aria-hidden="true"><i class="fa-solid ${lv ? "fa-wallet" : "fa-lock"}"></i></span>
          <span class="tm-ta-mod-txt"><b translate="no">${esc(w.name)}</b><small>${esc([w.type, w.currency].filter(Boolean).join(" · "))}</small></span>
          <span class="aum-seg tm-ta-wseg" role="group" aria-label="${esc(w.name)}">${opts}</span>
        </div>`;
    }).join("");
    return `${off ? `<div class="aum-note is-warn"><i class="fa-solid fa-circle-info" aria-hidden="true"></i><div>Turn on <b>Wallets & expenses → View</b> in Permissions so this member can use any wallet.</div></div>` : ""}
      <section class="aum-section"><h3>Wallet access</h3>
        <div class="aum-seg is-wrap tm-ta-mode" role="group" aria-label="Wallet access">${seg}</div>
        <p class="tm-ta-help">${st.mode === "all" ? "Every wallet, including wallets added later. What they can do follows Permissions." :
          st.mode === "none" ? "The member sees no wallet. Wallets show to them as locked cards with the name only." :
          "Only the wallets below. Wallets without access show to the member as locked cards with the name only - no balance or history."}</p>
      </section>
      ${st.mode === "selected" ? `<section class="aum-section"><h3>Wallets (${list.length})</h3>
        ${list.length > 6 ? `<label class="tm-ta-search"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input type="search" data-ta-wsearch placeholder="Search wallets…" aria-label="Search wallets" autocomplete="off"></label>` : ""}
        <div class="tm-ta-tools"><button type="button" class="aum-btn" data-dp-act="ta-wall" data-v="view"${L.self ? " disabled" : ""}>View all</button><button type="button" class="aum-btn" data-dp-act="ta-wall" data-v=""${L.self ? " disabled" : ""}>None</button></div>
        <div class="tm-ta-wallets">${rows || `<p class="aum-muted">No wallets yet.</p>`}</div></section>` : ""}
      ${saveBar(st)}`;
  }
  function summaryHtml(st){
    const lines = summaryLines(st);
    const server = `<div class="aum-note"><i class="fa-solid fa-server" aria-hidden="true"></i><div>Checked on the server for every request: viewing data, creating, editing and deleting in each section, and every wallet. Changes apply at once - the member does not need to sign in again.
      “Export”, “Dashboard” and “Reports” control what the app shows.</div></div>`;
    return `<section class="aum-section"><h3>This member can</h3>
        ${lines.length ? `<ul class="tm-ta-sum">${lines.map(([l, acts]) => `<li><b>${esc(l)}</b><span>${esc(acts.join(", "))}</span></li>`).join("")}</ul>` : `<p class="aum-muted">Nothing yet. The member can sign in but sees no data.</p>`}
      </section>
      <section class="aum-section"><h3>Wallets</h3><p>${esc(walletLine(st))}</p></section>
      <section class="aum-section"><h3>Cannot</h3><p class="aum-muted">${esc(MODULES.filter(([m]) => !(st.perms[m]?.size)).map(([, l]) => l).join(", ") || "-")}</p></section>
      ${server}${saveBar(st)}`;
  }
  function historyHtml(st){
    const rows = asList(st.data?.audit);
    const when = v => { try { return new Date(v).toLocaleString(); } catch (_) { return v; } };
    const diff = r => {
      const b = r.before || {}, a = r.after || {}, out = [];
      if (b.template !== a.template) out.push(`template ${templateLabel(b.template)} → ${templateLabel(a.template)}`);
      if (b.wallet_mode !== a.wallet_mode) out.push(`wallets ${b.wallet_mode} → ${a.wallet_mode}`);
      MODULES.forEach(([m, l]) => {
        const x = new Set(b.permissions?.[m] || []), y = new Set(a.permissions?.[m] || []);
        const add = [...y].filter(v => !x.has(v)), rem = [...x].filter(v => !y.has(v));
        if (add.length) out.push(`+ ${l}: ${add.map(v => ACTIONS[v] || v).join(", ")}`);
        if (rem.length) out.push(`− ${l}: ${rem.map(v => ACTIONS[v] || v).join(", ")}`);
      });
      if (!sameJson(b.wallets || [], a.wallets || [])) out.push("wallet list changed");
      return out;
    };
    return `<section class="aum-section"><h3>Change history</h3>${rows.length ? `<ol class="tm-ta-hist">${rows.map(r => `<li><b>${esc(r.actor || "Someone")}</b> <small>${esc(when(r.created_at))}</small>
        <ul>${diff(r).map(x => `<li>${esc(x)}</li>`).join("") || "<li>Saved without changes</li>"}</ul></li>`).join("")}</ol>` : `<p class="aum-muted">No changes recorded yet.</p>`}</section>`;
  }

  function load(st){
    const a = st.data?.access || {};
    st.perms = toSets(a.permissions || {});
    st.template = a.template === "legacy" ? "custom" : (a.template || "custom");
    st.mode = a.wallet_mode || "none";
    st.wallets = new Map(asList(a.wallets).map(w => [w.id, w.level]));
    st.base = JSON.stringify(snapshot(st));
    st.dirty = a.v2 === false; // previous privileges: saving moves the member to v2
  }
  const markDirty = st => { st.dirty = JSON.stringify(snapshot(st)) !== st.base || st.data?.access?.v2 === false; };
  const rerender = () => global.TriplemDetailPanels?.custom?.render({ keepScroll: true, force: true });

  async function open(member, opts = {}){
    const DP = global.TriplemDetailPanels;
    if (!DP?.custom?.open) throw new Error("Panels are not available.");
    const st = { member: { id: member.id, username: member.username, display_name: member.display_name || member.username, title: member.team_title, is_active: member.is_active },
      data: null, perms: {}, wallets: new Map(), mode: "none", template: "custom", dirty: false, busy: false, loading: true, opts };
    const def = {
      icon: "admin", state: st, tab: opts.tab || "perms", __teamAccess: true,
      tabs: [["perms", "Permissions", "fa-solid fa-list-check"], ["wallets", "Wallets", "fa-solid fa-wallet"], ["summary", "Summary", "fa-solid fa-clipboard-check"], ["history", "History", "fa-solid fa-clock-rotate-left"]],
      head: () => headFor(st),
      render: tab => st.loading ? `<div class="aum-skel" role="status" aria-label="Loading"><span></span><span></span><span></span><span></span></div>`
        : st.error ? `<div class="aum-note is-bad"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i><div>${esc(st.error)}</div></div>`
        : tab === "wallets" ? walletsHtml(st) : tab === "summary" ? summaryHtml(st) : tab === "history" ? historyHtml(st) : permsHtml(st),
      after: (tab, body) => {
        const q = body.querySelector("[data-ta-search]"); if (q && st.q) { q.value = st.q; filterRows(body, st.q); }
        const wq = body.querySelector("[data-ta-wsearch]"); if (wq && st.wq) { wq.value = st.wq; filterWallets(body, st.wq); }
      },
      onInput: e => {
        const body = global.TriplemDetailPanels.custom.body(); if (!body) return;
        if (e.target.matches("[data-ta-search]")) { st.q = e.target.value; filterRows(body, st.q); }
        if (e.target.matches("[data-ta-wsearch]")) { st.wq = e.target.value; filterWallets(body, st.wq); }
      },
      actions: {
        "ta-tpl": b => { applyTemplate(st, b.dataset.v); st.touched = true; markDirty(st); rerender(); },
        "ta-act": b => { const m = b.dataset.m, a = b.dataset.a; setAct(st, m, a, !(st.perms[m]?.has(a))); st.template = "custom"; st.touched = true; markDirty(st); rerender(); },
        "ta-mod": b => {
          const m = b.dataset.m, acts = catalogue(st)[m] || [], all = acts.every(a => st.perms[m]?.has(a));
          acts.forEach(a => { if (canGrant(st, m, a)) setAct(st, m, a, !all); });
          if (all) st.perms[m] = new Set([...(st.perms[m] || [])].filter(a => !canGrant(st, m, a)));
          st.template = "custom"; st.touched = true; markDirty(st); rerender();
        },
        "ta-every": () => { Object.entries(catalogue(st)).forEach(([m, acts]) => acts.forEach(a => { if (canGrant(st, m, a)) setAct(st, m, a, true); })); st.template = "custom"; st.touched = true; markDirty(st); rerender(); },
        "ta-none": () => { Object.keys(st.perms).forEach(m => { st.perms[m] = new Set([...st.perms[m]].filter(a => !canGrant(st, m, a))); }); st.template = "custom"; st.touched = true; markDirty(st); rerender(); },
        "ta-wmode": b => { st.mode = b.dataset.v; st.touched = true; markDirty(st); rerender(); },
        "ta-wlevel": b => { if (b.dataset.v) st.wallets.set(b.dataset.id, b.dataset.v); else st.wallets.delete(b.dataset.id); st.touched = true; markDirty(st); rerender(); },
        "ta-wall": b => { (st.data?.wallets || []).forEach(w => { if (b.dataset.v) st.wallets.set(w.id, st.wallets.get(w.id) === "edit" ? "edit" : "view"); else st.wallets.delete(w.id); }); st.touched = true; markDirty(st); rerender(); },
        "ta-discard": () => { load(st); st.touched = false; rerender(); },
        "ta-save": async () => {
          if (st.busy) return;
          st.busy = true; rerender();
          try {
            const s = snapshot(st);
            const res = await rpc("app_team_access_save", { p_member: st.member.id, p_template: s.template, p_permissions: s.permissions, p_wallet_mode: s.wallet_mode,
              p_wallets: s.wallets, p_expected_version: Number(st.data?.access?.version || 0) });
            st.data = res; load(st); st.touched = false;
            global.TriplemDetailPanels.toast("Access saved. It applies to the member at once.");
            try { st.opts.onSaved?.(res); } catch (_) {}
          } catch (err) {
            global.TriplemDetailPanels.toast(String(err?.message || err || "Could not save access."), false);
          } finally { st.busy = false; rerender(); }
        }
      }
    };
    DP.custom.open(def);
    lift(def);
    try { st.data = await rpc("app_team_access_get", { p_member: member.id }); st.member = st.data.member || st.member; load(st); }
    catch (err) { st.error = /app_team_access_get|does not exist|schema cache/i.test(String(err?.message)) ? "Team Access v2 is not installed on the server yet (database update 252)." : String(err?.message || err); }
    st.loading = false;
    if (DP.custom.current() === def) rerender();
    return def;
  }
  // Company Team is itself a side panel drawn above the shared panel; while this editor is open
  // the shared panel is raised above it (confirmation dialogs still come on top of both).
  function lift(def){
    const root = document.getElementById("tmDetailPanel"); if (!root) return;
    root.classList.add("tm-ta-above");
    if (root._taLift) return;
    root._taLift = new MutationObserver(() => {
      const cur = global.TriplemDetailPanels?.custom?.current?.();
      // (only when present: removing an absent class still writes the attribute and would loop)
      if (root.classList.contains("tm-ta-above") && (!root.classList.contains("is-open") || !cur || !cur.__teamAccess)) root.classList.remove("tm-ta-above");
    });
    root._taLift.observe(root, { attributes: true, attributeFilter: ["class"] });
  }
  function filterRows(body, q){
    const t = String(q || "").trim().toLowerCase(); let n = 0;
    body.querySelectorAll("[data-ta-row]").forEach(r => { const hit = !t || r.dataset.taRow.includes(t); r.classList.toggle("hide", !hit); if (hit) n++; });
    body.querySelector(".tm-ta-empty")?.classList.toggle("hide", n > 0);
  }
  function filterWallets(body, q){
    const t = String(q || "").trim().toLowerCase();
    body.querySelectorAll("[data-ta-wrow]").forEach(r => r.classList.toggle("hide", !!t && !r.dataset.taWrow.includes(t)));
  }

  // ---- Company Team list: one-line access summary per member -----------------------------------
  function describe(row){
    if (!row) return "";
    if (row.template === "legacy") return "Previous privileges · all wallets";
    const w = row.wallet_mode === "all" ? "all wallets" : row.wallet_mode === "none" ? "no wallets" : `${row.wallet_count} wallet${row.wallet_count === 1 ? "" : "s"}`;
    return `${templateLabel(row.template)} · ${row.permission_count ? `${row.permission_count} permission${row.permission_count === 1 ? "" : "s"}` : "no access yet"} · ${w}`;
  }
  async function overview(){ try { return asList(await rpc("app_team_access_overview")); } catch (_) { return null; } }

  // ---- signed-in team member: access changes and locked wallets -------------------------------------
  const me = { version: null, access: null, locked: [], timer: 0, busy: false };
  const isMember = () => { try { return !!global.state?.sessionUser?.team_owner_id && !global.isGuestMode?.(); } catch (_) { return false; } };
  async function checkMine(){
    if (me.busy || !isMember() || document.hidden) return;
    me.busy = true;
    try {
      const a = await rpc("app_team_my_access");
      const changed = me.version != null && a && Number(a.version) !== me.version;
      me.access = a; me.version = Number(a?.version || 0);
      me.locked = a && a.v2 && a.wallet_mode !== "all" ? asList(await rpc("app_team_my_locked_wallets").catch(() => [])) : [];
      paintLocked();
      if (changed) {
        notice("Your administrator changed your access. The app has been refreshed.");
        const btn = document.getElementById("refreshBtn");
        if (btn && !btn.disabled && btn.offsetParent !== null) btn.click();
      }
    } catch (_) { /* server without migration 252, or signed out */ }
    finally { me.busy = false; }
  }
  function notice(text){
    let el = document.getElementById("tmTaNotice");
    if (!el) { el = document.createElement("div"); el.id = "tmTaNotice"; el.className = "tm-ta-notice"; el.setAttribute("role", "status"); document.body.appendChild(el); }
    el.innerHTML = `<i class="fa-solid fa-user-shield" aria-hidden="true"></i><span>${esc(text)}</span>`;
    el.classList.add("is-on"); clearTimeout(el._h); el._h = setTimeout(() => el.classList.remove("is-on"), 6000);
  }
  function lockedCard(w){
    return `<div class="summary tm-ta-locked" data-ta-locked="${esc(w.id)}" role="group" aria-label="${esc(w.name)}: no access">
        <div class="tm-ta-locked-fake" aria-hidden="true"><span></span><span></span><span></span><span></span></div>
        <div class="tm-ta-locked-cover"><span class="tm-ta-locked-ico"><i class="fa-solid fa-lock" aria-hidden="true"></i></span>
          <b translate="no">${esc(w.name)}</b><small>No access · ask your administrator</small></div>
      </div>`;
  }
  let painting = false;
  function paintLocked(){
    const host = document.getElementById("expenseOverviewWallets"); if (!host || painting) return;
    painting = true;
    try {
      host.querySelectorAll("[data-ta-locked]").forEach(n => n.remove());
      if (!me.locked.length) return;
      const grid = host.querySelector(".wallets-grid") || host;
      grid.querySelector(".empty")?.classList.add("tm-ta-has-locked");
      grid.insertAdjacentHTML("beforeend", me.locked.map(lockedCard).join(""));
    } finally { painting = false; }
  }
  function watchWallets(){
    const host = document.getElementById("expenseOverviewWallets");
    if (!host || host._taWatch) return !!host;
    host._taWatch = new MutationObserver(() => { if (!painting && me.locked.length && !host.querySelector("[data-ta-locked]")) paintLocked(); });
    host._taWatch.observe(host, { childList: true });
    return true;
  }
  function startMember(){
    let tries = 0;
    const boot = setInterval(() => {
      watchWallets();
      if (isMember()) { clearInterval(boot); checkMine(); clearInterval(me.timer); me.timer = setInterval(checkMine, 60000); }
      else if (++tries > 120) clearInterval(boot);
    }, 1000);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) checkMine(); });
    global.addEventListener("focus", () => checkMine());
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", startMember, { once: true }); else startMember();

  global.TriplemTeamAccess = Object.freeze({ open, overview, describe, templates: TEMPLATES, modules: MODULES, actions: ACTIONS, templateLabel, checkMine,
    _test: { snapshot, applyTemplate, setAct, canGrant, toSets } });
})(window);
