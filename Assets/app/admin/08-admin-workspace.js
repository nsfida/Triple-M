/* Triplem VIP · Admin Workspace (2026-12-01)
 *
 * The Admin page now opens on a control-centre home: a short welcome, account indicators,
 * recently opened tools, a search box and every administrative tool as a card, grouped by
 * category. The tools themselves are unchanged: each card presses the existing button (or opens
 * the existing panel), so every permission check, Main Admin restriction and Admin Security Key
 * rule keeps working exactly as before. A card is shown only while its tool is available to the
 * signed-in admin. Tools added later to the old toolbar appear automatically under "More tools".
 * The users list is now the "Users" view (with account filters), reached from the cards.
 */
(function initTriplemAdminWorkspace(global){
  "use strict";

  const esc = v => (typeof escapeHtml === "function" ? escapeHtml(v) : String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])));
  const $ = id => document.getElementById(id);
  const visible = el => !!el && !el.classList.contains("hide") && !el.hidden && !el.closest(".hide:not(#adminPanel)");
  const mkOpen = tab => () => { try { global.TriplemMarketing?.open?.({ tab }); } catch (e) { console.error(e); } };

  const CATEGORIES = [
    ["overview", "Overview & Intelligence", "fa-solid fa-chart-pie"],
    ["users", "Users & Accounts", "fa-solid fa-users"],
    ["support", "Communication & Support", "fa-solid fa-headset"],
    ["growth", "Marketing & Growth", "fa-solid fa-bullhorn"],
    ["files", "Files & Storage", "fa-solid fa-hard-drive"],
    ["system", "System & Data", "fa-solid fa-server"],
    ["more", "More tools", "fa-solid fa-toolbox"]
  ];
  // id, category, icon, colour, title, description, how it opens, when it is shown
  const TOOLS = [
    { id: "analytics", cat: "overview", icon: "fa-solid fa-chart-line", c: "#2563eb", title: "Analytics & statistics", desc: "Live website traffic, visitors, pages and engagement.", btn: "adminAnalyticsBtn" },
    { id: "storage-usage", cat: "overview", icon: "fa-solid fa-gauge-high", c: "#0891b2", title: "Usage monitoring", desc: "Storage used by each account and each module, with clean-up tools.", btn: "adminStorageMgmtBtn" },
    { id: "users", cat: "users", icon: "fa-solid fa-users", c: "#4f46e5", title: "All users", desc: "Every account: access, plans, data, team and recovery.", view: "users", filter: "all" },
    { id: "companies", cat: "users", icon: "fa-solid fa-building", c: "#7c3aed", title: "Business accounts", desc: "Company administrators and their team seats.", view: "users", filter: "companies" },
    { id: "individuals", cat: "users", icon: "fa-solid fa-user", c: "#0d9488", title: "Individual accounts", desc: "Personal and single-user accounts.", view: "users", filter: "individuals" },
    { id: "team", cat: "users", icon: "fa-solid fa-people-group", c: "#9333ea", title: "Team members", desc: "Members working inside a company account.", view: "users", filter: "team" },
    { id: "subscriptions", cat: "users", icon: "fa-solid fa-credit-card", c: "#16a34a", title: "Subscriptions & payments", desc: "Paid plans and payment approvals waiting for review.", view: "users", filter: "pending" },
    { id: "trials", cat: "users", icon: "fa-solid fa-hourglass-half", c: "#d97706", title: "Trial management", desc: "Accounts on a free trial and trials that ended.", view: "users", filter: "trial" },
    { id: "status", cat: "users", icon: "fa-solid fa-user-lock", c: "#dc2626", title: "Account status", desc: "Disabled, expired and read-only accounts.", view: "users", filter: "attention" },
    { id: "create-user", cat: "users", icon: "fa-solid fa-user-plus", c: "#2563eb", title: "Create account", desc: "Add a new individual or business account.", btn: "adminCreateUserBtn" },
    { id: "recovery", cat: "users", icon: "fa-solid fa-key", c: "#b45309", title: "Password recovery", desc: "Secure temporary passwords for locked-out users.", btn: "adminPasswordRecoveryBtn" },
    { id: "messages", cat: "support", icon: "fa-solid fa-comments", c: "#2563eb", title: "Messages & inquiries", desc: "Conversations and inquiries from users and visitors.", btn: "adminMessagesBtn", top: true },
    { id: "notifications", cat: "support", icon: "fa-solid fa-bell", c: "#db2777", title: "Admin notifications", desc: "Requests and events that need an administrator.", btn: "adminNotifyBtn", top: true },
    { id: "live-chat", cat: "support", icon: "fa-solid fa-headset", c: "#0891b2", title: "Live Chat routing", desc: "Who answers live chat, and the AI assistant switch.", btn: "adminLiveChatAgentsBtn" },
    { id: "chat-records", cat: "support", icon: "fa-solid fa-clock-rotate-left", c: "#475569", title: "Chat records", desc: "Past live chat conversations and transcripts.", btn: "adminLiveChatRecordsBtn" },
    { id: "push", cat: "support", icon: "fa-solid fa-paper-plane", c: "#7c3aed", title: "Push notifications", desc: "Send announcements to users' devices.", btn: "adminPushNotificationsBtn" },
    { id: "alerts", cat: "support", icon: "fa-solid fa-tower-broadcast", c: "#ea580c", title: "Background alerts", desc: "Which of your devices receive administrator alerts, and which groups.", btn: "adminAlertsBtn" },
    { id: "marketing", cat: "growth", icon: "fa-solid fa-bullhorn", c: "#0e5a56", title: "Marketing workspace", desc: "Contacts, pipeline, follow-ups and outreach.", btn: "adminMarketingBtn", open: mkOpen("overview") },
    { id: "ai-sales", cat: "growth", icon: "fa-solid fa-robot", c: "#2563eb", title: "AI Sales department", desc: "Lead scores, AI drafts for approval, assistant and reports.", btn: "adminMarketingBtn", open: mkOpen("sales") },
    { id: "discovery", cat: "growth", icon: "fa-solid fa-wand-magic-sparkles", c: "#16a34a", title: "Business discovery", desc: "Find businesses by type and location.", btn: "adminMarketingBtn", open: mkOpen("find") },
    { id: "campaigns", cat: "growth", icon: "fa-solid fa-paper-plane", c: "#ea580c", title: "Campaigns", desc: "Email and WhatsApp campaigns and their results.", btn: "adminMarketingBtn", open: mkOpen("campaigns") },
    { id: "seo", cat: "growth", icon: "fa-solid fa-magnifying-glass-chart", c: "#0891b2", title: "SEO & growth", desc: "Page checks, Microsoft Store campaign links, keywords and ad drafts.", btn: "adminMarketingBtn", open: () => global.TriplemSeoWorkspace?.open?.() },
    { id: "conversion", cat: "growth", icon: "fa-solid fa-chart-column", c: "#9333ea", title: "Conversion analytics", desc: "Journeys, cohorts, retention and best times.", btn: "adminMarketingBtn", open: mkOpen("insights") },
    { id: "storage", cat: "files", icon: "fa-solid fa-hard-drive", c: "#0891b2", title: "Storage management", desc: "Storage per account, photos, compression and clean-up.", btn: "adminStorageMgmtBtn" },
    { id: "file-storage", cat: "files", icon: "fa-solid fa-cloud-arrow-up", c: "#f97316", title: "File storage (Cloudflare R2)", desc: "Where receipts, invoices and documents are stored.", btn: "adminFileStorageBtn" },
    { id: "backup", cat: "system", icon: "fa-solid fa-shield-halved", c: "#16a34a", title: "Backup & restore", desc: "System backup and restore, and data downloads.", view: "backup", gate: "adminBackupWrap" },
    { id: "jarvis", cat: "system", icon: "fa-solid fa-microphone-lines", c: "#334155", title: "Triplem's Jarvis", desc: "Who may use it, AI access, training, skills, connections, usage and security.", btn: "adminJarvisBtn" },
    { id: "security-key", cat: "system", icon: "fa-solid fa-lock", c: "#dc2626", title: "Admin Security Key", desc: "Lock or unlock protected administrator tools.", btn: "adminSecurityKeyBtn" },
    { id: "card-payments", cat: "system", icon: "fa-regular fa-credit-card", c: "#2563eb", title: "Card payments", desc: "Switch Paddle card payments on or off.", btn: "adminCardPaymentsBtn" }
  ];
  const KNOWN = new Set(TOOLS.map(t => t.btn).filter(Boolean).concat(["adminRefreshUsersBtn", "adminBackupBtn"]));
  const FILTERS = [["all", "All accounts"], ["companies", "Business"], ["individuals", "Individual"], ["team", "Team members"], ["trial", "On trial"], ["paid", "Paid"],
    ["pending", "Payment pending"], ["attention", "Disabled / expired"]];

  const isCompany = u => !u.team_owner_id && (!!String(u.company_name || "").trim() || String(u.settings?.AccountType || "").toLowerCase() === "company" || u.is_team_owner === true);
  const PRED = {
    all: u => !u.team_owner_id,
    companies: u => isCompany(u),
    individuals: u => !u.team_owner_id && !isCompany(u),
    team: u => !!u.team_owner_id,
    trial: u => u.access_plan === "trial" || u.trial_active === true || u.trial_expired === true,
    paid: u => u.access_plan === "full" && !u.period_expired,
    pending: u => u.payment_approval_pending === true || !!u.subscription_request_id,
    attention: u => u.is_active === false || u.trial_expired === true || u.period_expired === true || u.read_only === true
  };

  const st = { view: "home", filter: "all", query: "", recents: [] };
  const key = () => { try { return `tmAdminRecents:${state?.sessionUser?.id || "x"}`; } catch (_) { return "tmAdminRecents:x"; } };
  function loadRecents(){ try { st.recents = JSON.parse(localStorage.getItem(key()) || "[]").filter(x => typeof x === "string").slice(0, 6); } catch (_) { st.recents = []; } }
  function remember(id){ st.recents = [id, ...st.recents.filter(x => x !== id)].slice(0, 6); try { localStorage.setItem(key(), JSON.stringify(st.recents)); } catch (_) {} }

  // Tools of the old toolbar that no card knows yet (added by other modules) -> "More tools".
  function extraTools(){
    const out = [];
    document.querySelectorAll("#adminPanelContent .admin-panel-tools > button.admin-tool-btn[id]").forEach(b => {
      if (KNOWN.has(b.id)) return;
      out.push({ id: "x-" + b.id, cat: "more", icon: b.querySelector("i")?.className || "fa-solid fa-toolbox", c: "#475569",
        title: (b.textContent || b.title || b.id).trim() || b.title, desc: b.title || "", btn: b.id });
    });
    return out;
  }
  const allTools = () => TOOLS.concat(extraTools());
  function available(t){
    if (t.gate) return visible($(t.gate));
    if (t.btn) { const b = $(t.btn); return !!b && (t.top ? !b.closest(".hide") || b.offsetParent !== null || visible(b) : visible(b)); }
    return true;
  }

  function users(){ try { return Array.isArray(state.adminUsersCache) ? state.adminUsersCache : null; } catch (_) { return null; } }
  function count(f){ const list = users(); return list ? list.filter(PRED[f]).length : null; }

  function tile(id, icon, color, title, desc, attr){
    return `<button type="button" class="aw-tile" ${attr}="${esc(id)}" style="--c:${esc(color)}" title="${esc(desc)}" aria-label="${esc(title)}: ${esc(desc)}">
        <span class="aw-tile-ico" aria-hidden="true"><i class="${esc(icon)}"></i></span>
        <span class="aw-tile-label">${esc(title)}</span></button>`;
  }
  function homeHtml(){
    const me = (() => { try { return state.sessionUser?.display_name || state.sessionUser?.username || "Admin"; } catch (_) { return "Admin"; } })();
    const hr = new Date().getHours(); const hello = hr < 5 ? "Good evening" : hr < 12 ? "Good morning" : hr < 17 ? "Good afternoon" : "Good evening"; // same rule as the Home page
    const tools = allTools().filter(available);
    const q = st.query.trim().toLowerCase();
    const shown = q ? tools.filter(t => (t.title + " " + t.desc).toLowerCase().includes(q)) : tools;
    const n = f => { const v = count(f); return v == null ? "…" : v.toLocaleString(); };
    const kpis = [["all", "Accounts", "fa-solid fa-users"], ["companies", "Business", "fa-solid fa-building"], ["team", "Team members", "fa-solid fa-people-group"],
      ["trial", "Trials", "fa-solid fa-hourglass-half"], ["paid", "Paid", "fa-solid fa-circle-check"], ["pending", "Payments to review", "fa-solid fa-credit-card"], ["attention", "Need attention", "fa-solid fa-triangle-exclamation"]];
    // Same structure as the Home cards: a frameless tile, the icon centred, the title under it.
    // (Class names avoid "-card": the theme system frames every element named "*-card".)
    const card = t => tile(t.id, t.icon, t.c, t.title, t.desc, "data-aw-tool");
    const recents = !q && st.recents.map(id => tools.find(t => t.id === id)).filter(Boolean);
    const groups = CATEGORIES.map(([id, label, icon]) => {
      const list = shown.filter(t => t.cat === id); if (!list.length) return "";
      return `<section class="aw-group"><h3><i class="${icon}" aria-hidden="true"></i> ${esc(label)}</h3><div class="aw-grid">${list.map(card).join("")}</div></section>`;
    }).join("");
    return `<header class="aw-hero">
        <div><span class="aw-kicker"><i class="fa-solid fa-shield-halved" aria-hidden="true"></i> Admin workspace</span>
          <h2>${esc(hello)}, ${esc(me)}</h2><p>Manage accounts, support, growth, storage and system tools from one place.</p></div>
        <label class="aw-search"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input type="search" data-aw-search value="${esc(st.query)}" placeholder="Search admin tools…" aria-label="Search admin tools" autocomplete="off"></label>
      </header>
      <div class="aw-kpis" role="list">${kpis.map(([f, l, i]) => `<button type="button" class="aw-kpi" role="listitem" data-aw-filter="${f}"><i class="${i}" aria-hidden="true"></i><b>${n(f)}</b><small>${esc(l)}</small></button>`).join("")}</div>
      ${recents && recents.length ? `<section class="aw-group aw-recent"><h3><i class="fa-solid fa-clock-rotate-left" aria-hidden="true"></i> Recently opened</h3><div class="aw-chips">${recents.map(t => `<button type="button" class="aw-chip" data-aw-tool="${esc(t.id)}" style="--c:${esc(t.c)}"><i class="${esc(t.icon)}" aria-hidden="true"></i> ${esc(t.title)}</button>`).join("")}</div></section>` : ""}
      ${groups || `<p class="aw-empty">No admin tool matches “${esc(st.query)}”.</p>`}`;
  }

  function usersHeadHtml(){
    return `<div class="aw-viewbar">
        <button type="button" class="aw-back" data-aw-home><i class="fa-solid fa-arrow-left" aria-hidden="true"></i> Admin home</button>
        <h2><i class="fa-solid fa-users" aria-hidden="true"></i> ${esc((FILTERS.find(f => f[0] === st.filter) || FILTERS[0])[1])}</h2>
        <span class="aw-viewtools"><button type="button" class="btn soft tiny" data-aw-proxy="adminRefreshUsersBtn"><i class="fa-solid fa-rotate" aria-hidden="true"></i> Refresh</button>
          <button type="button" class="btn primary tiny" data-aw-proxy="adminCreateUserBtn"><i class="fa-solid fa-user-plus" aria-hidden="true"></i> Create</button></span>
      </div>
      <div class="aw-filters" role="tablist" aria-label="Account filter">${FILTERS.map(([f, l]) => { const v = count(f); return `<button type="button" role="tab" aria-selected="${st.filter === f}" class="aw-filter${st.filter === f ? " is-on" : ""}" data-aw-filter="${f}">${esc(l)}${v != null ? ` <b>${v}</b>` : ""}</button>`; }).join("")}</div>`;
  }

  function backupHtml(){
    const items = [["adminSystemBackupBtn", "fa-solid fa-shield-halved", "System backup & restore", "Full encrypted system backup, verification and guided restore."],
      ["adminBackupDownloadJsonBtn", "fa-solid fa-file-code", "Download backup (JSON)", "All data as one JSON file."],
      ["adminBackupDownloadCsvBtn", "fa-solid fa-file-csv", "Download backup (CSV)", "Tables as CSV files for spreadsheets."],
      ["adminBackupDownloadSqlBtn", "fa-solid fa-file-lines", "Download SQL", "SQL insert statements of the data."]];
    return `<div class="aw-viewbar"><button type="button" class="aw-back" data-aw-home><i class="fa-solid fa-arrow-left" aria-hidden="true"></i> Admin home</button>
        <h2><i class="fa-solid fa-shield-halved" aria-hidden="true"></i> Backup & restore</h2></div>
      <div class="aw-grid">${items.filter(([id]) => $(id)).map(([id, icon, t, d]) => tile(id, icon, "#16a34a", t, d, "data-aw-proxy")).join("")}</div>
      <p class="aw-status" data-aw-backup-status aria-live="polite">${esc($("adminBackupStatus")?.textContent || "")}</p>`;
  }

  // ---- mounting --------------------------------------------------------------------------------------
  let root = null, usersCard = null;
  function mount(){
    const content = $("adminPanelContent");
    if (!content || $("adminWorkspace")) return !!content;
    usersCard = content.querySelector(":scope > .card.section");
    root = document.createElement("div");
    root.id = "adminWorkspace"; root.className = "aw";
    content.insertBefore(root, content.firstChild);
    content.classList.add("aw-on");
    usersCard?.classList.add("aw-users-card");
    root.addEventListener("click", onClick);
    root.addEventListener("input", e => {
      const s = e.target.closest("[data-aw-search]"); if (!s) return;
      st.query = s.value; const pos = s.selectionStart; render(); const again = root.querySelector("[data-aw-search]"); if (again) { again.focus(); try { again.setSelectionRange(pos, pos); } catch (_) {} }
    });
    usersCard?.addEventListener("click", onClick);
    // Re-render when the users list changes (counts), when tools appear or change visibility.
    const list = $("adminUsersList");
    if (list) new MutationObserver(() => { if (st.view === "home") renderSoon(); else if (st.view === "users") refreshUsersHead(); }).observe(list, { childList: true });
    const tools = content.querySelector(".admin-panel-tools");
    if (tools) new MutationObserver(renderSoon).observe(tools, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "hidden"] });
    const status = $("adminBackupStatus");
    if (status) new MutationObserver(() => { const el = root.querySelector("[data-aw-backup-status]"); if (el) el.textContent = status.textContent || ""; }).observe(status, { childList: true, characterData: true, subtree: true });
    // Every time the Admin page is opened again it starts on the workspace home.
    const panel = $("adminPanel");
    if (panel) {
      let wasShown = panel.offsetParent !== null;
      new MutationObserver(() => { const shown = panel.offsetParent !== null || panel.classList.contains("active"); if (shown && !wasShown) go("home"); wasShown = shown; })
        .observe(panel, { attributes: true, attributeFilter: ["class", "hidden", "style"] });
    }
    loadRecents();
    go("home");
    return true;
  }
  let t = 0;
  function renderSoon(){ clearTimeout(t); t = setTimeout(render, 60); }
  function refreshUsersHead(){ const h = usersCard?.querySelector(".aw-users-head"); if (h) h.innerHTML = usersHeadHtml(); }
  function render(){
    if (!root) return;
    root.classList.toggle("is-home", st.view === "home");
    usersCard?.classList.toggle("aw-hidden", st.view !== "users");
    if (st.view === "users") {
      root.innerHTML = "";
      let head = usersCard?.querySelector(".aw-users-head");
      if (usersCard && !head) { head = document.createElement("div"); head.className = "aw-users-head"; usersCard.insertBefore(head, usersCard.firstChild); }
      if (head) head.innerHTML = usersHeadHtml();
      return;
    }
    root.innerHTML = st.view === "backup" ? backupHtml() : homeHtml();
  }
  function go(view, filter){
    st.view = view;
    if (filter) st.filter = filter;
    if (view === "users") {
      global.__tmAdminUserFilter = st.filter === "all" ? null : PRED[st.filter];
      try { if (typeof renderAdminUsersGrid === "function" && users()) renderAdminUsersGrid(); } catch (_) {}
    }
    render();
    if (view !== "home") { try { $("adminPanel")?.scrollIntoView?.({ block: "start", behavior: "smooth" }); } catch (_) {} }
  }
  function onClick(e){
    const tool = e.target.closest("[data-aw-tool]");
    if (tool) {
      const t = allTools().find(x => x.id === tool.dataset.awTool); if (!t) return;
      remember(t.id);
      if (t.view) { go(t.view, t.filter); return; }
      if (t.open && available(t)) { t.open(); renderSoon(); return; }
      const b = $(t.btn);
      if (b) { b.click(); if (t.top) { e.stopPropagation(); } }
      renderSoon();
      return;
    }
    const f = e.target.closest("[data-aw-filter]");
    if (f) { go("users", f.dataset.awFilter); return; }
    if (e.target.closest("[data-aw-home]")) { go("home"); return; }
    const p = e.target.closest("[data-aw-proxy]");
    if (p) { $(p.dataset.awProxy)?.click(); }
  }

  function start(){
    if (mount()) return;
    let n = 0; const iv = setInterval(() => { if (mount() || ++n > 40) clearInterval(iv); }, 250);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true }); else start();

  global.TriplemAdminWorkspace = Object.freeze({ home: () => go("home"), users: f => go("users", f || "all"), tools: () => allTools().filter(available).map(t => t.id) });
})(window);
