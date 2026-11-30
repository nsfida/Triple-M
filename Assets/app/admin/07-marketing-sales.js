/* Triplem VIP · Admin › Marketing › AI Sales department (2026-11-30) — Main Admin only
 *
 * A tab inside the Marketing panel (06-marketing.js) that works on the businesses the Marketing
 * module already collected: dashboard and pipeline, lead table with AI assessments, approvals
 * (edit / approve / schedule / pause / reject, then send yourself), the seven Agency Agents
 * specialists, the Sales Assistant, segments and settings. AI work runs in the "sales-agents"
 * Edge Function (Gemini with the Main Admin's own Triplem AI key); when AI is not available the
 * built-in rules still qualify leads and prepare accurate drafts, and the rest of Marketing is
 * unaffected. Nothing is ever sent without the admin pressing Send on an approved message.
 */
(function initTriplemMarketingSales(global){
  "use strict";

  const STAGES = [["newly_discovered", "Newly discovered"], ["qualified", "Qualified"], ["contact_ready", "Contact ready"], ["awaiting_approval", "Awaiting approval"],
    ["contacted", "Contacted"], ["follow_up_required", "Follow-up required"], ["interested", "Interested"], ["demo_requested", "Demo requested"],
    ["trial_registered", "Trial registered"], ["converted", "Converted"], ["not_interested", "Not interested"], ["do_not_contact", "Do not contact"]];
  const STAGE_TONE = { newly_discovered: "", qualified: "info", contact_ready: "info", awaiting_approval: "warn", contacted: "info", follow_up_required: "warn", interested: "warn",
    demo_requested: "warn", trial_registered: "ok", converted: "ok", not_interested: "muted", do_not_contact: "bad" };
  const stageLabel = s => (STAGES.find(x => x[0] === s) || [s, s || "—"])[1];
  const GOALS = [["intro", "Introduction"], ["follow_up", "Follow-up"], ["demo", "Demo invitation"], ["promo", "Promotion (no invented discounts)"], ["reengage", "Re-engage"],
    ["trial_checkin", "Trial check-in"], ["upsell", "Suggest another module"]];
  const HEAT = { hot: ["Hot", "bad", "fa-solid fa-fire"], warm: ["Warm", "warn", "fa-solid fa-temperature-half"], cold: ["Cold", "info", "fa-regular fa-snowflake"] };
  const EXAMPLES = ["Find the 50 most promising retail businesses from my existing database.", "Analyse all discovered businesses in Islamabad and identify potential Triplem VIP customers.",
    "Create a WhatsApp introduction campaign for supermarket owners.", "Prepare personalized sales emails for qualified accountants.",
    "Show me all interested prospects that haven't received a follow-up.", "Analyse why our latest campaign generated responses but few registrations.",
    "Create a sales strategy for acquiring 100 paying customers in Pakistan."];
  const MODULE_NAMES = { expenses: "Wallets & expenses", inventory: "Inventory & POS", accounting: "Accounting & VAT", reports: "Reports", loans: "Loans", installments: "Installments",
    assets: "Assets", insurance: "Insurance", team: "Team permissions", notes: "Notes", ai: "Triplem AI" };

  function create(api){
    const { k, R, esc, b, ib, sec, field, sel, inp, subtabs, tile, num, pct, day, when, dp } = api;
    const S = {
      tab: "dashboard", dash: null, dashErr: "", info: null, infoErr: "", settings: null, runs: null,
      leads: null, leadsTotal: 0, meta: { cities: [], categories: [], segment_names: [] }, f: { search: "", city: "", category: "", segment: "", heat: "", min_score: "", stage: "", contactable: "", order: "score" }, limit: 100,
      picked: new Set(), prep: { channel: "email", goal: "intro", agents: ["outreach", "copywriter"], name: "", use_ai: true }, stageTo: "",
      out: null, outCounts: {}, outCampaigns: [], outFilter: "draft", outCampaign: "", outPicked: new Set(), edits: {}, sched: {}, callNote: {},
      report: null, reportBusy: "", question: "", reportAgents: null,
      chat: [], chatBusy: false, chatText: "",
      segs: null, segEdit: null, brief: {}, busy: "", lastResult: null
    };
    const agentsOf = () => S.info?.agents || [];
    const enabled = () => new Set(S.settings?.ai_agents || agentsOf().map(a => a.id));
    const heatPill = it => it.ai_heat ? k.pill(`${HEAT[it.ai_heat][0]} · ${it.ai_score}`, HEAT[it.ai_heat][1], HEAT[it.ai_heat][2]) : k.pill("Not scored", "muted");
    const stagePill = s => k.pill(stageLabel(s), STAGE_TONE[s] || "");

    async function call(body){
      const cfg = getSupabaseConfig();
      const res = await fetch(`${String(cfg.supabaseUrl || "").replace(/\/$/, "")}/functions/v1/sales-agents`, {
        method: "POST", cache: "no-store",
        headers: { apikey: cfg.supabaseKey, Authorization: `Bearer ${cfg.supabaseKey}`, "Content-Type": "application/json", "X-Session-Token": String(state?.sessionToken || "") },
        body: JSON.stringify(body)
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 404 && !data?.code) throw new Error("The sales-agents function is not deployed yet (supabase functions deploy sales-agents).");
      if (!res.ok) { const e = new Error(String(data?.error || `AI Sales failed (${res.status})`)); e.code = data?.code; throw e; }
      return data;
    }
    const msg = e => /Could not find the function|PGRST202|database update 251/i.test(String(e?.message || e)) ? "Run database update 251 first (migrations/251_marketing_ai_sales_department.sql)." : String(e?.message || e || "Something went wrong.");
    async function run(label, fn){
      if (S.busy) return; S.busy = label; R();
      try { await fn(); } catch (e) { dp.toast(msg(e), false); }
      S.busy = ""; R();
    }

    async function loadDash(){
      S.dashErr = "";
      try { S.dash = await supabaseRpc("app_marketing_sales_dashboard", {}); } catch (e) { S.dashErr = msg(e); }
      R();
    }
    async function loadSettings(){
      try { S.settings = (await supabaseRpc("app_marketing_sales_settings", {}))?.settings || {}; } catch (e) { S.settings = {}; S.dashErr = S.dashErr || msg(e); }
      R();
    }
    async function loadInfo(){
      try { S.info = await call({ action: "info" }); S.infoErr = ""; } catch (e) { S.infoErr = msg(e); }
      R();
    }
    async function loadLeads(more = false){
      if (!more) S.limit = 100;
      try {
        const q = { ...S.f, limit: S.limit };
        Object.keys(q).forEach(x => { if (q[x] === "" || q[x] == null) delete q[x]; });
        if (q.segment && !/^[0-9a-f-]{36}$/.test(q.segment)) { q.segment_name = q.segment; delete q.segment; }
        const d = await supabaseRpc("app_marketing_leads", { p_q: q });
        S.leads = d.items || []; S.leadsTotal = d.total || 0; S.meta = { cities: d.cities || [], categories: d.categories || [], segment_names: d.segment_names || [] };
        const ids = new Set(S.leads.map(x => x.id)); S.picked = new Set([...S.picked].filter(id => ids.has(id)));
      } catch (e) { S.leads = []; dp.toast(msg(e), false); }
      R();
    }
    async function loadOut(){
      try {
        const d = await supabaseRpc("app_marketing_outreach_list", { p_q: { status: S.outFilter, campaign: S.outCampaign || null, limit: 150 } });
        S.out = d.items || []; S.outCounts = { ...(d.counts || {}), due: d.due || 0 }; S.outCampaigns = d.campaigns || [];
        S.outPicked = new Set([...S.outPicked].filter(id => S.out.some(x => x.id === id)));
      } catch (e) { S.out = []; dp.toast(msg(e), false); }
      R();
    }
    async function loadSegs(){
      try { S.segs = (await supabaseRpc("app_marketing_segments", {}))?.items || []; } catch (e) { S.segs = []; dp.toast(msg(e), false); }
      R();
    }
    async function loadRuns(){
      try { S.runs = await supabaseRpc("app_marketing_ai_runs", { p_limit: 40 }); } catch (e) { S.runs = { items: [] }; }
      R();
    }

    // ---- render helpers ------------------------------------------------------------------------
    function md(text){
      const lines = String(text || "").split(/\r?\n/);
      let html = "", list = false;
      const inline = t => esc(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
      for (const raw of lines) {
        const l = raw.trim();
        if (/^[-*•]\s+/.test(l)) { if (!list) { html += "<ul>"; list = true; } html += `<li>${inline(l.replace(/^[-*•]\s+/, ""))}</li>`; continue; }
        if (list) { html += "</ul>"; list = false; }
        if (!l) continue;
        if (/^#{1,4}\s+/.test(l)) html += `<h4>${inline(l.replace(/^#{1,4}\s+/, ""))}</h4>`; else html += `<p>${inline(l)}</p>`;
      }
      if (list) html += "</ul>";
      return `<div class="tm-ais-md">${html}</div>`;
    }
    const agentChips = (attr, chosen, list = agentsOf().map(a => a.id)) => `<div class="tm-ais-chips" role="group" aria-label="Agents">${agentsOf().filter(a => list.includes(a.id)).map(a => {
      const on = chosen.includes(a.id), off = !enabled().has(a.id);
      return `<button type="button" class="tm-ais-chip${on ? " is-on" : ""}" data-dp-act="ai-agent-toggle" data-v="${esc(a.id)}" data-set="${esc(attr)}"${off ? ' disabled title="Switched off in Settings"' : ""}><i class="${esc(a.icon)}" aria-hidden="true"></i> ${esc(a.name)}</button>`;
    }).join("")}</div>`;
    const aiStatus = () => {
      const s = S.settings || {};
      return `<p class="tm-ais-status">${s.ai_enabled === false ? '<i class="fa-solid fa-circle-pause" aria-hidden="true"></i> AI is switched off: the built-in rules are used.' : '<i class="fa-solid fa-robot" aria-hidden="true"></i> AI on'} · ${num(s.ai_runs_today || 0)} of ${num(s.ai_daily_limit || 0)} AI tasks today · uses your Triplem AI Gemini key${S.infoErr ? ` · <span class="tm-ais-warn">${esc(S.infoErr)}</span>` : ""}</p>`;
    };

    function dashboardHtml(){
      if (!S.dash && !S.dashErr) { loadDash(); if (!S.settings) loadSettings(); return k.skel(6); }
      if (S.dashErr) return k.note(esc(S.dashErr), "warn", "fa-solid fa-database") + b("ai-dash-reload", "Try again", "fa-solid fa-rotate");
      const d = S.dash, t = d.totals || {}, m = d.messages || {}, st = d.stages || {};
      const conv = t.discovered ? Math.round((t.converted || 0) * 1000 / t.discovered) / 10 : 0;
      const tiles = [["Discovered", num(t.discovered), ""], ["Qualified", num(t.qualified), "info", `${num(t.scored)} scored`], ["Hot · Warm · Cold", `${num(t.hot)} · ${num(t.warm)} · ${num(t.cold)}`, ""],
        ["Contactable", num(t.contactable), "", `${num(t.dnc)} do not contact`], ["Approved campaigns", num(d.campaigns?.approved), "", `${num(d.campaigns?.paused)} paused`],
        ["Messages sent", num(m.sent), "", `${num(m.sent_30d)} in 30 days`], ["Responses", num(m.responses), "ok"], ["Interested", num(t.interested), "warn"],
        ["Demo requests", num(t.demo), "warn"], ["Trial registrations", num(t.trial), "ok"], ["Converted", num(t.converted), "ok"], ["Conversion", `${conv}%`, "ok", "of all discovered"]];
      const maxS = Math.max(1, ...STAGES.map(([v]) => st[v] || 0));
      const pipe = STAGES.map(([v, l]) => `<li><button type="button" class="tm-ais-stage" data-dp-act="ai-leads-stage" data-v="${v}"><span>${esc(l)}</span><i style="--w:${Math.round((st[v] || 0) * 100 / maxS)}%" class="is-${v}"></i><b>${num(st[v] || 0)}</b></button></li>`).join("");
      const fu = (d.follow_ups || []).map(x => `<li><button type="button" class="tm-mk-mini" data-dp-act="mk-open" data-id="${esc(x.id)}"><b>${esc(x.name)}</b><small>${esc(x.date < api.today() ? "Overdue · " : "")}${esc(day(x.date))} · ${esc(stageLabel(x.stage))}${x.score != null ? ` · score ${x.score}` : ""}</small></button></li>`).join("");
      const rows = (list, kind) => (list || []).map(x => `<li><button type="button" class="tm-ais-rowbtn" data-dp-act="ai-leads-by" data-kind="${kind}" data-v="${esc(x.label)}"><span>${esc(x.label)}</span><b>${num(x.count)}</b>${x.hot ? `<em>${num(x.hot)} hot</em>` : ""}</button></li>`).join("");
      return `${aiStatus()}
        ${m.due ? `<button type="button" class="tm-mk-alert" data-dp-act="ai-tab" data-v="approvals" data-filter="due"><i class="fa-solid fa-paper-plane" aria-hidden="true"></i> ${num(m.due)} approved message${m.due === 1 ? " is" : "s are"} ready to send <span>Open</span></button>` : ""}
        ${m.awaiting_approval ? `<button type="button" class="tm-mk-alert is-info" data-dp-act="ai-tab" data-v="approvals" data-filter="draft"><i class="fa-regular fa-square-check" aria-hidden="true"></i> ${num(m.awaiting_approval)} AI draft${m.awaiting_approval === 1 ? "" : "s"} waiting for your approval <span>Review</span></button>` : ""}
        <div class="tm-mk-tiles is-4">${tiles.map(([l, v, tone, sub]) => tile(l, v, tone, sub ? esc(sub) : "")).join("")}</div>
        <div class="tm-mk-quickbar">${b("ai-qualify-unscored", S.busy === "qualify" ? "Qualifying…" : "Qualify unscored leads", "fa-solid fa-ranking-star", { primary: true, disabled: !!S.busy })}${b("ai-sync", S.busy === "sync" ? "Checking…" : "Check registrations & payments", "fa-solid fa-user-check", { disabled: !!S.busy })}${b("ai-tab", "Ask the assistant", "fa-solid fa-comments", { data: 'data-v="assistant"' })}</div>
        ${S.lastResult ? k.note(S.lastResult, "info", "fa-solid fa-circle-info") : ""}
        ${sec("Sales pipeline", `<ul class="tm-ais-pipe">${pipe}</ul><p class="tm-mk-hint">Click a stage to see its leads. Stages move automatically when messages are sent, links are opened, replies are logged, or a matching Triplem VIP account registers or pays.</p>`, "", "fa-solid fa-diagram-next")}
        <div class="tm-mk-two">
          ${sec("Follow-up reminders", fu ? `<ul class="tm-mk-minis">${fu}</ul>` : `<p class="tm-mk-muted">No follow-ups in the next 7 days.</p>`, d.no_follow_up ? `<span class="tm-ais-warn">${num(d.no_follow_up)} interested without a date</span>` : "", "fa-regular fa-clock")}
          ${sec("Segments", (d.by_segment || []).length ? `<ul class="tm-ais-rows">${rows(d.by_segment, "segment")}</ul>` : `<p class="tm-mk-muted">Qualify leads to segment them.</p>`, "", "fa-solid fa-layer-group")}
        </div>
        ${sec("Locations", (d.by_city || []).length ? `<ul class="tm-ais-rows is-cols">${rows(d.by_city, "city")}</ul>` : `<p class="tm-mk-muted">—</p>`, "", "fa-solid fa-location-dot")}`;
    }

    function leadsHtml(){
      if (S.leads === null) { loadLeads(); return k.skel(6); }
      const f = S.f;
      const segOpts = [["", "Any segment"], ...(S.segs || []).map(g => [g.id, `★ ${g.name}`]), ...S.meta.segment_names.map(n => [n, n])];
      const filters = `<div class="tm-ais-filters">
          <label class="tm-mk-search"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input class="tm-mk-in" type="search" data-mk="ai.f.search" value="${esc(f.search)}" placeholder="Search leads…" aria-label="Search leads"></label>
          ${sel("ai.f.city", f.city, [["", "Any location"], ...S.meta.cities.map(c => [c, c])], ' aria-label="Location"')}
          ${sel("ai.f.category", f.category, [["", "Any business type"], ...S.meta.categories.map(c => [c, c])], ' aria-label="Business type"')}
          ${sel("ai.f.segment", f.segment, segOpts, ' aria-label="Segment"')}
          ${sel("ai.f.heat", f.heat, [["", "Any lead score"], ["hot", "Hot (70+)"], ["warm", "Warm (40-69)"], ["cold", "Cold (<40)"], ["unscored", "Not scored yet"]], ' aria-label="Lead score"')}
          ${sel("ai.f.min_score", f.min_score, [["", "Min score"], ...[30, 40, 50, 60, 70, 80, 90].map(n => [String(n), `${n}+`])], ' aria-label="Minimum score"')}
          ${sel("ai.f.stage", f.stage, [["", "Any stage"], ...STAGES], ' aria-label="Stage"')}
          ${sel("ai.f.contactable", f.contactable, [["", "Any channel"], ["any", "Contactable"], ["email", "Can email"], ["whatsapp", "Can WhatsApp"]], ' aria-label="Channel"')}
          ${sel("ai.f.campaign", f.campaign || "", [["", "Any campaign"], ...S.outCampaigns.map(c => [c.id, c.name])], ' aria-label="Campaign"')}
          ${sel("ai.f.order", f.order, [["score", "Best score first"], ["recent", "Newest first"], ["name", "Name"]], ' aria-label="Order"')}
        </div>`;
      const n = S.picked.size;
      const bar = `<div class="tm-mk-bulk tm-ais-bulk">
          <b>${num(n)} selected</b> ${b("ai-pick-all", n && n === S.leads.length ? "Clear" : `All ${num(S.leads.length)} shown`, "")}
          <span class="tm-mk-bulk-acts">
            ${b("ai-qualify-picked", S.busy === "qualify" ? "Qualifying…" : "Qualify", "fa-solid fa-ranking-star", { disabled: !n || !!S.busy, title: "AI lead assessment (falls back to the built-in rules)" })}
            ${sel("ai.stageTo", S.stageTo, [["", "Move to stage…"], ...STAGES.filter(s => s[0] !== "do_not_contact")], n ? "" : " disabled")}
          </span></div>
        ${n ? `<div class="tm-ais-prep">
          <b><i class="fa-solid fa-wand-magic-sparkles" aria-hidden="true"></i> Prepare outreach for ${num(Math.min(n, 30))} lead${n === 1 ? "" : "s"}${n > 30 ? " (first 30)" : ""}</b>
          <div class="tm-mk-grid is-3">
            ${field("Channel", sel("ai.prep.channel", S.prep.channel, [["email", "Email"], ["whatsapp", "WhatsApp"], ["call", "Phone call notes"]]))}
            ${field("Goal", sel("ai.prep.goal", S.prep.goal, GOALS))}
            ${field("Campaign name", inp("ai.prep.name", S.prep.name, { max: 120, ph: "optional" }))}
          </div>
          ${agentChips("prep", S.prep.agents, ["outreach", "copywriter", "discovery", "strategist"])}
          <div class="tm-mk-foot">${b("ai-prepare", S.busy === "prepare" ? "Preparing drafts…" : "Prepare drafts for approval", "fa-solid fa-paper-plane", { primary: true, disabled: !!S.busy })}</div>
          <p class="tm-mk-hint">Drafts wait in Approvals. Contacts who opted out, are on Do Not Contact, were contacted in the last ${num(S.settings?.follow_up_days || 3)} days or already have a waiting message are skipped.</p>
        </div>` : ""}`;
      const rows = S.leads.map(it => `<li class="${S.picked.has(it.id) ? "is-picked" : ""}">
          <label class="tm-mk-pick"><input type="checkbox" data-ai-pick="${esc(it.id)}"${S.picked.has(it.id) ? " checked" : ""} aria-label="Select ${esc(it.name)}"></label>
          <button type="button" class="tm-ais-lead" data-dp-act="mk-open" data-id="${esc(it.id)}">
            <span class="tm-ais-score is-${esc(it.ai_heat || "none")}" title="${esc(it.ai_source === "ai" ? "AI assessment" : it.ai_source === "rules" ? "Built-in rules" : "Not scored")}">${it.ai_score ?? "–"}</span>
            <span class="tm-mk-main"><b>${esc(it.name)}</b><small>${esc([it.category, it.city].filter(Boolean).join(" · ") || "—")}${it.segment ? ` · ${esc(it.segment)}` : ""}</small>${it.ai_reason ? `<em>${esc(it.ai_reason)}</em>` : ""}</span>
            <span class="tm-mk-meta"><span class="tm-mk-ch">${it.email ? `<i class="fa-regular fa-envelope${it.can_email ? "" : " is-off"}"></i>` : ""}${it.wa_number ? `<i class="fa-brands fa-whatsapp${it.can_whatsapp ? "" : " is-off"}"></i>` : ""}${it.phone ? `<i class="fa-solid fa-phone"></i>` : ""}</span>
              ${it.open_outreach ? k.pill(`${it.open_outreach} draft`, "warn", "fa-regular fa-hourglass-half") : ""}${stagePill(it.stage)}</span>
          </button></li>`).join("");
      return `${filters}${bar}
        ${S.leads.length ? `<ul class="tm-mk-list tm-ais-leads">${rows}</ul>` : k.empty("No leads match. Find businesses in Find new, then qualify them here.")}
        <p class="tm-mk-hint">${num(S.leads.length)} of ${num(S.leadsTotal)} shown.${S.leads.length < S.leadsTotal ? ` ${b("ai-more", "Show more", "fa-solid fa-angles-down")}` : ""}</p>`;
    }

    function outreachCard(o){
      const e = S.edits[o.id] || {};
      const open = ["draft", "approved", "scheduled", "paused"].includes(o.status);
      const due = (o.status === "approved" || o.status === "scheduled") && (!o.scheduled_for || new Date(o.scheduled_for) <= new Date());
      const icon = o.channel === "email" ? "fa-regular fa-envelope" : o.channel === "whatsapp" ? "fa-brands fa-whatsapp" : "fa-solid fa-phone";
      const c = o.contact || {};
      const sendBtn = !due ? "" : o.channel === "email" ? b("ai-send", S.busy === "send:" + o.id ? "Opening…" : "Send (Outlook)", "fa-solid fa-envelope-open-text", { primary: true, data: `data-id="${esc(o.id)}"`, disabled: !!S.busy || !!o.blocked })
        : o.channel === "whatsapp" ? `<button type="button" class="tm-mk-b is-wa" data-dp-act="ai-send" data-id="${esc(o.id)}"${S.busy || o.blocked ? " disabled" : ""}><i class="fa-brands fa-whatsapp" aria-hidden="true"></i><span>Send (WhatsApp)</span></button>`
        : `${c.phone || c.wa_number ? `<a class="tm-mk-b" href="tel:${esc(String(c.phone || "+" + c.wa_number).replace(/[^0-9+]/g, ""))}"><i class="fa-solid fa-phone" aria-hidden="true"></i><span>Call</span></a>` : ""}<span class="tm-mk-inline">${inp(`ai.callNote.${o.id}`, S.callNote[o.id] || "", { max: 300, ph: "What was said (optional)" })}${b("ai-send", "Mark as called", "fa-solid fa-check", { primary: true, data: `data-id="${esc(o.id)}"`, disabled: !!S.busy })}</span>`;
      return `<li class="tm-ais-msg is-${esc(o.status)}${S.outPicked.has(o.id) ? " is-picked" : ""}">
          <header>
            ${open ? `<label class="tm-mk-pick"><input type="checkbox" data-ai-opick="${esc(o.id)}"${S.outPicked.has(o.id) ? " checked" : ""} aria-label="Select"></label>` : ""}
            <i class="${icon} tm-ais-ch" aria-hidden="true"></i>
            <button type="button" class="tm-mk-link" data-dp-act="mk-open" data-id="${esc(c.id)}"><b>${esc(c.name)}</b></button>
            <small>${esc([c.category, c.city].filter(Boolean).join(" · "))}${c.ai_score != null ? ` · score ${c.ai_score}` : ""}</small>
            <span class="tm-ais-tags">${k.pill(o.status === "draft" ? "Waiting approval" : o.status === "scheduled" ? `Scheduled ${when(o.scheduled_for)}` : o.status[0].toUpperCase() + o.status.slice(1), { draft: "warn", approved: "ok", scheduled: "info", paused: "muted", sent: "ok", rejected: "bad", cancelled: "muted" }[o.status] || "")}
              ${o.source === "template" ? k.pill("Standard text", "muted") : k.pill("AI", "info", "fa-solid fa-robot")}${o.campaign ? `<span class="tm-mk-faint">${esc(o.campaign.name)}</span>` : ""}</span>
          </header>
          ${o.blocked && open ? k.note(`Cannot be sent now: ${esc(o.blocked)}.`, "warn", "fa-solid fa-ban") : ""}
          ${open ? `${o.channel === "email" ? field("Subject", inp(`ai.edit.${o.id}.subject`, e.subject ?? o.subject ?? "", { max: 180 })) : ""}
              ${field(o.channel === "call" ? "Purpose of the call" : "Message", `<textarea class="tm-mk-in" data-mk="ai.edit.${o.id}.body" rows="${o.channel === "email" ? 7 : o.channel === "whatsapp" ? 6 : 2}" maxlength="6000" dir="auto">${esc(e.body ?? o.body)}</textarea>`, o.channel === "email" ? "greeting, signature, unsubscribe link and trial button are added" : "")}
              ${o.channel === "call" ? field("Call notes", `<textarea class="tm-mk-in" data-mk="ai.edit.${o.id}.call_points" rows="7" maxlength="3000">${esc(e.call_points ?? o.call_points ?? "")}</textarea>`) : ""}`
            : `${o.subject ? `<p class="tm-mk-subject">${esc(o.subject)}</p>` : ""}<pre class="tm-mk-wa" dir="auto">${esc(o.body)}${o.call_points ? "\n\n" + esc(o.call_points) : ""}</pre>`}
          <div class="tm-mk-foot is-left">
            ${o.status === "draft" ? b("ai-decide", "Approve", "fa-solid fa-check", { primary: true, data: `data-id="${esc(o.id)}" data-a="approve"`, disabled: !!o.blocked, title: "Saves your changes and approves" }) : ""}
            ${open ? b("ai-save-edit", "Save changes", "fa-solid fa-floppy-disk", { data: `data-id="${esc(o.id)}"`, title: o.status === "draft" ? "" : "Saving sends it back for approval" }) : ""}
            ${sendBtn}
            ${open && o.status !== "paused" ? `<span class="tm-mk-inline">${inp(`ai.sched.${o.id}`, S.sched[o.id] || "", { type: "datetime-local" })}${ib("ai-schedule", "Approve and schedule", "fa-regular fa-calendar-check", `data-id="${esc(o.id)}"`)}</span>` : ""}
            ${["approved", "scheduled"].includes(o.status) ? b("ai-decide", "Pause", "fa-solid fa-pause", { data: `data-id="${esc(o.id)}" data-a="pause"` }) : ""}
            ${o.status === "paused" ? b("ai-decide", "Resume", "fa-solid fa-play", { data: `data-id="${esc(o.id)}" data-a="resume"` }) : ""}
            ${open ? b("ai-decide", "Reject", "fa-solid fa-xmark", { danger: true, data: `data-id="${esc(o.id)}" data-a="reject"` }) : ""}
          </div>
          <small class="tm-ais-meta">${o.agents?.length ? `Agents: ${esc(o.agents.map(a => agentsOf().find(x => x.id === a)?.name || a).join(", "))} · ` : ""}prepared ${esc(when(o.created_at))}${o.sent_at ? ` · sent ${esc(when(o.sent_at))}` : ""}${o.decision_note ? ` · ${esc(o.decision_note)}` : ""}</small>
        </li>`;
    }

    function approvalsHtml(){
      if (S.out === null) { loadOut(); return k.skel(5); }
      const c = S.outCounts || {};
      const chips = [["draft", "Waiting approval", c.draft], ["due", "Ready to send", c.due], ["scheduled", "Scheduled", c.scheduled], ["paused", "Paused", c.paused], ["sent", "Sent", c.sent], ["rejected", "Rejected", c.rejected], ["open", "All open", (c.draft || 0) + (c.approved || 0) + (c.scheduled || 0) + (c.paused || 0)]];
      const camp = S.outCampaigns.find(x => x.id === S.outCampaign);
      const picked = S.outPicked.size;
      return `<div class="tm-mk-quick">${chips.map(([v, l, n]) => `<button type="button" class="tm-mk-q${S.outFilter === v ? " is-on" : ""}" data-dp-act="ai-out-filter" data-v="${v}">${esc(l)}${n ? ` <b>${num(n)}</b>` : ""}</button>`).join("")}</div>
        <div class="tm-mk-tools">${sel("ai.outCampaign", S.outCampaign, [["", "All campaigns"], ...S.outCampaigns.map(x => [x.id, `${x.name}${x.status === "paused" ? " (paused)" : ""}`])], ' aria-label="Campaign"')}
          ${camp ? (camp.status === "paused" ? b("ai-camp-pause", "Resume campaign", "fa-solid fa-play", { data: 'data-v="0"' }) : b("ai-camp-pause", "Pause campaign", "fa-solid fa-pause", { data: 'data-v="1"' })) : ""}
          ${picked ? `<span class="tm-mk-acts">${b("ai-batch", `Approve ${picked}`, "fa-solid fa-check-double", { primary: true, data: 'data-a="approve"' })}${b("ai-batch", "Reject", "fa-solid fa-xmark", { danger: true, data: 'data-a="reject"' })}<span class="tm-mk-inline">${inp("ai.batchWhen", S.batchWhen || "", { type: "datetime-local" })}${ib("ai-batch", "Approve and schedule selected", "fa-regular fa-calendar-check", 'data-a="schedule"')}</span></span>`
            : (S.out.some(o => ["draft", "approved", "scheduled", "paused"].includes(o.status)) ? b("ai-opick-all", "Select all", "fa-regular fa-square-check") : "")}
        </div>
        ${S.out.length ? `<ul class="tm-ais-msgs">${S.out.map(outreachCard).join("")}</ul>` : k.empty(S.outFilter === "draft" ? "Nothing waiting for approval. Prepare outreach from Leads or ask the assistant." : "Nothing here.")}
        <p class="tm-mk-hint">Nothing is sent automatically. Approve a message, then press Send: email opens in Outlook (or downloads), WhatsApp opens the chat, calls are marked when done. Editing an approved message sends it back for approval. Scheduled messages show here when their time comes.</p>`;
    }

    function agentsHtml(){
      if (!S.info && !S.infoErr) { loadInfo(); return k.skel(5); }
      if (!S.settings) loadSettings();
      if (S.infoErr && !S.info) return k.note(esc(S.infoErr), "warn") + b("ai-info-reload", "Try again", "fa-solid fa-rotate");
      const on = enabled();
      if (!S.reportAgents) S.reportAgents = ["strategist"];
      const cards = agentsOf().map(a => `<li class="tm-ais-agent${on.has(a.id) ? "" : " is-off"}"><i class="${esc(a.icon)}" aria-hidden="true"></i><div><b>${esc(a.name)}</b><p>${esc(a.job)}</p>
          <small>Agency Agents: ${a.sources.map(s => esc(s.name)).join(" + ")}</small></div>
          <label class="tm-ais-switch" title="${on.has(a.id) ? "Switch off" : "Switch on"}"><input type="checkbox" data-ai-agent-on="${esc(a.id)}"${on.has(a.id) ? " checked" : ""}><span></span></label></li>`).join("");
      const tasks = [["strategy", "Sales strategy", "fa-solid fa-chess-knight"], ["pipeline", "Pipeline analysis", "fa-solid fa-chart-line"], ["account", "Account & retention plan", "fa-solid fa-handshake"]];
      return `${aiStatus()}
        ${sec("Your AI sales team", `<ul class="tm-ais-agents">${cards}</ul><p class="tm-mk-hint">Built from the open-source <a href="https://github.com/msitarzewski/agency-agents" target="_blank" rel="noopener noreferrer">Agency Agents</a> profiles (MIT), adapted to Triplem VIP's verified product facts. Agents can only read your Marketing data, score leads and prepare drafts.</p>`, "", "fa-solid fa-people-group")}
        ${sec("Ask for a report", `<div class="tm-mk-quick">${tasks.map(([v, l, i]) => `<button type="button" class="tm-mk-q${(S.reportKind || "strategy") === v ? " is-on" : ""}" data-dp-act="ai-report-kind" data-v="${v}"><i class="${i}" aria-hidden="true"></i> ${esc(l)}</button>`).join("")}</div>
          ${field("Question", `<textarea class="tm-mk-in" data-mk="ai.question" rows="2" maxlength="800" placeholder="${esc((S.reportKind || "strategy") === "strategy" ? "For example: how do we get 100 paying customers in Pakistan in 3 months?" : (S.reportKind === "pipeline" ? "For example: why do replies not turn into registrations?" : "For example: how do we move trials to the yearly plan?"))}">${esc(S.question)}</textarea>`, "optional")}
          ${agentChips("report", S.reportAgents)}
          <div class="tm-mk-foot">${b("ai-report", S.busy === "report" ? "Working…" : "Run", "fa-solid fa-play", { primary: true, disabled: !!S.busy })}</div>
          ${S.report ? `<div class="tm-ais-report">${S.report.warning ? k.note(esc(S.report.warning), "warn") : ""}${md(S.report.text)}<small class="tm-ais-meta">${esc((S.report.agents || []).map(a => agentsOf().find(x => x.id === a)?.name || a).join(", "))}${S.report.cached ? " · from cache" : ""}${S.report.model ? ` · ${esc(S.report.model)}` : ""}</small></div>` : ""}`, "", "fa-solid fa-file-lines")}`;
    }

    function assistantHtml(){
      if (!S.info && !S.infoErr) loadInfo();
      const msgs = S.chat.map(m => `<li class="tm-ais-bubble is-${m.role}">${m.role === "assistant" ? md(m.text) : `<p>${esc(m.text)}</p>`}
          ${m.leads?.length ? `<div class="tm-ais-leadchips">${m.leads.slice(0, 20).map(x => `<button type="button" class="tm-mk-q" data-dp-act="mk-open" data-id="${esc(x.id)}">${esc(x.name || "Lead")}</button>`).join("")}${m.leads.length ? b("ai-chat-select", `Select these ${m.leads.length} in Leads`, "fa-regular fa-square-check", { data: `data-i="${S.chat.indexOf(m)}"` }) : ""}</div>` : ""}
          ${m.drafts ? `<p class="tm-ais-drafts">${b("ai-tab", `${m.drafts} draft${m.drafts === 1 ? "" : "s"} waiting for approval`, "fa-regular fa-square-check", { data: 'data-v="approvals" data-filter="draft"' })}</p>` : ""}</li>`).join("");
      return `${aiStatus()}
        ${sec("Sales Assistant", `${S.chat.length ? `<ul class="tm-ais-chat">${msgs}</ul>` : `<p class="tm-mk-muted">Ask about your leads, pipeline and campaigns. The assistant can find and score leads and prepare drafts for your approval; it never sends anything.</p>
            <div class="tm-ais-examples">${EXAMPLES.map(x => `<button type="button" class="tm-mk-q" data-dp-act="ai-example" data-v="${esc(x)}">${esc(x)}</button>`).join("")}</div>`}
          ${S.chatBusy ? `<p class="tm-mk-scan"><i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> The sales team is working on it…</p>` : ""}
          <form class="tm-ais-ask" data-dp-form data-mk-form="ai-chat"><textarea class="tm-mk-in" data-mk="ai.chatText" rows="2" maxlength="2000" placeholder="Ask the sales team…" aria-label="Message">${esc(S.chatText)}</textarea>
            ${b("ai-chat-send", "Send", "fa-solid fa-paper-plane", { primary: true, disabled: S.chatBusy })}${S.chat.length ? ib("ai-chat-clear", "New conversation", "fa-solid fa-broom") : ""}</form>`, "", "fa-solid fa-comments")}`;
    }

    function segmentsHtml(){
      if (S.segs === null) { loadSegs(); return k.skel(4); }
      if (!S.dash) loadDash();
      if (S.leads === null) loadLeads();
      const e = S.segEdit;
      const builtIn = (S.dash?.by_segment || []).map(x => `<li><button type="button" class="tm-ais-rowbtn" data-dp-act="ai-leads-by" data-kind="segment" data-v="${esc(x.label)}"><span>${esc(x.label)}</span><b>${num(x.count)}</b>${x.hot ? `<em>${num(x.hot)} hot</em>` : ""}</button></li>`).join("");
      const mine = S.segs.map(g => `<li><span class="tm-ais-dot" style="--c:${esc(g.color || "#0e5a56")}"></span><button type="button" class="tm-ais-rowbtn" data-dp-act="ai-leads-seg" data-id="${esc(g.id)}"><span>${esc(g.name)}</span><b>${num(g.count)}</b></button>${ib("ai-seg-edit", "Edit", "fa-solid fa-pen", `data-id="${esc(g.id)}"`, "is-ghost")}</li>`).join("");
      const checks = (key, list, chosen) => `<div class="tm-ais-checks">${list.map(v => `<label><input type="checkbox" data-ai-segrule="${key}" value="${esc(v)}"${(chosen || []).includes(v) ? " checked" : ""}> ${esc(key === "stages" ? stageLabel(v) : key === "heat" ? HEAT[v][0] : v)}</label>`).join("") || '<span class="tm-mk-muted">—</span>'}</div>`;
      const form = !e ? "" : sec(e.id ? "Edit segment" : "New segment", `<div class="tm-mk-grid">${field("Name", inp("ai.seg.name", e.name, { max: 60 }))}${field("Colour", `<input class="tm-mk-in" type="color" data-mk="ai.seg.color" value="${esc(e.color || "#0e5a56")}">`)}</div>
          ${field("Business types", checks("categories", S.meta.categories, e.rule.categories), "none = any")}
          ${field("Locations", checks("cities", S.meta.cities, e.rule.cities), "none = any")}
          ${field("AI segments", checks("segments", (S.info?.segments || S.meta.segment_names), e.rule.segments))}
          ${field("Lead score", checks("heat", ["hot", "warm", "cold"], e.rule.heat))}
          ${field("Stages", checks("stages", STAGES.map(s => s[0]), e.rule.stages))}
          <div class="tm-mk-grid">${field("Minimum score", inp("ai.seg.min_score", e.rule.min_score ?? "", { type: "number", max: 3, extra: ' min="0" max="100"' }))}
            ${field("Channel", sel("ai.seg.channel", e.rule.channel || "", [["", "Any"], ["email", "Can email"], ["whatsapp", "Can WhatsApp"]]))}</div>
          <div class="tm-mk-foot">${e.id ? b("ai-seg-del", "Delete", "fa-regular fa-trash-can", { danger: true }) : ""}${b("ai-seg-cancel", "Cancel", "")}${b("ai-seg-save", "Save segment", "fa-solid fa-check", { primary: true, disabled: !!S.busy })}</div>`, "", "fa-solid fa-pen");
      return `<div class="tm-mk-two">${sec("AI segments", builtIn ? `<ul class="tm-ais-rows">${builtIn}</ul>` : `<p class="tm-mk-muted">Qualify leads first.</p>`, "", "fa-solid fa-robot")}
          ${sec("My segments", `${mine ? `<ul class="tm-ais-rows is-mine">${mine}</ul>` : `<p class="tm-mk-muted">None yet.</p>`}<div class="tm-mk-foot is-left">${b("ai-seg-new", "New segment", "fa-solid fa-plus")}</div>`, "", "fa-solid fa-layer-group")}</div>${form}`;
    }

    function settingsHtml(){
      if (!S.settings) { loadSettings(); return k.skel(4); }
      if (!S.info && !S.infoErr) loadInfo();
      if (!S.runs) loadRuns();
      const s = S.settings;
      const runs = (S.runs?.items || []).map(r => `<div class="tm-mk-tr is-runs"><span><b>${esc(r.task)}</b><small>${esc(r.summary || "")}</small></span><span>${esc((r.agent || "").split(",").join(", "))}</span><span>${r.status === "ok" ? k.pill("OK", "ok") : r.status === "error" ? k.pill("Error", "bad") : k.pill("Running", "info")}${r.error ? `<small>${esc(r.error)}</small>` : ""}</span><span>${num((r.tokens_in || 0) + (r.tokens_out || 0))}</span><span>${esc(when(r.at))}</span></div>`).join("");
      return `${sec("Contact rules", `<div class="tm-mk-grid is-3">
            ${field("Days between messages", inp("ai.s.follow_up_days", s.follow_up_days, { type: "number", max: 2, extra: ' min="1" max="60"' }), "per contact")}
            ${field("Max messages per 30 days", inp("ai.s.max_touches_30d", s.max_touches_30d, { type: "number", max: 2, extra: ' min="1" max="20"' }), "per contact")}
            ${field("Qualified from score", inp("ai.s.qualify_threshold", s.qualify_threshold, { type: "number", max: 3, extra: ' min="0" max="100"' }))}</div>
          <p class="tm-mk-hint">These limits are checked on the server for every AI draft and every send. Unsubscribed, opted-out and Do Not Contact records are always excluded.</p>`, "", "fa-solid fa-shield-halved")}
        ${sec("AI", `<label class="tm-mk-check"><input type="checkbox" data-mk="ai.s.ai_enabled"${s.ai_enabled !== false ? " checked" : ""}> Use AI (when off, the built-in rules qualify leads and prepare standard drafts)</label>
          <label class="tm-mk-check"><input type="checkbox" data-mk="ai.s.allow_prices"${s.allow_prices ? " checked" : ""}> Agents may mention the website prices and the current limited offer</label>
          <div class="tm-mk-grid">${field("AI tasks per day", inp("ai.s.ai_daily_limit", s.ai_daily_limit, { type: "number", max: 4, extra: ' min="10" max="2000"' }), "cost control")}
            <div class="tm-mk-field"><span>AI provider</span><div class="tm-mk-static">Google Gemini · your Triplem AI key</div></div></div>
          ${field("Knowledge notes", `<textarea class="tm-mk-in" data-mk="ai.s.knowledge_notes" rows="4" maxlength="6000" placeholder="Short, true notes the agents may use, for example: 'We are at the Dubai SME expo on 12 December, stand B14.'">${esc(s.knowledge_notes || "")}</textarea>`, "optional")}
          <div class="tm-mk-foot">${b("ai-settings-save", S.busy === "settings" ? "Saving…" : "Save settings", "fa-solid fa-check", { primary: true, disabled: !!S.busy })}</div>
          <p class="tm-mk-hint">The Gemini key is never sent to the browser: the sales-agents function reads your encrypted Triplem AI key on the server. Add or change it in Triplem AI settings.</p>`, "", "fa-solid fa-robot")}
        ${sec("Product knowledge the agents use", S.info ? `<ul class="tm-ais-kb">${(S.info.modules || []).map(m => `<li><b>${esc(m.name)}</b><span>${esc(m.facts.join(" "))}</span></li>`).join("")}</ul>
            <p class="tm-mk-hint">Verified from the application. Agents may not invent features, prices, integrations or guarantees; drafts that do are replaced by a standard text automatically.</p>` : k.skel(3), "", "fa-solid fa-book")}
        ${sec("AI activity log", `${runs ? `<div class="tm-mk-table"><div class="tm-mk-tr is-head is-runs"><span>Task</span><span>Agents</span><span>Result</span><span>Tokens</span><span>When</span></div>${runs}</div>` : `<p class="tm-mk-muted">No AI tasks yet.</p>`}
          <p class="tm-mk-hint">${num(S.runs?.today || 0)} AI tasks in the last 24 hours · ${num(S.runs?.tokens_30d || 0)} tokens in 30 days. Repeated questions are answered from the cache.</p>`, ib("ai-runs-reload", "Refresh", "fa-solid fa-rotate"), "fa-solid fa-clock-rotate-left")}`;
    }

    // ---- contact page: AI assessment card ------------------------------------------------------------
    function contactCard(it){
      const br = S.brief[it.id];
      const mods = (it.ai_modules || []).map(m => `<span class="tm-mk-tag">${esc(MODULE_NAMES[m] || m)}</span>`).join("");
      const brief = !br ? "" : br === "loading" ? `<p class="tm-mk-scan"><i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> The Discovery & Conversion agent is preparing the brief…</p>` : `<div class="tm-ais-brief">
          ${br.note ? `<p class="tm-mk-hint">${esc(br.note)}</p>` : ""}
          <p>${esc(br.brief.summary)}</p>
          ${br.brief.questions?.length ? `<h4>Questions to ask</h4><ul>${br.brief.questions.map(q => `<li>${esc(q)}</li>`).join("")}</ul>` : ""}
          ${br.brief.modules?.length ? `<h4>Modules that fit</h4><ul>${br.brief.modules.map(m => `<li><b>${esc(m.name)}</b>: ${esc(m.why)}</li>`).join("")}</ul>` : ""}
          ${br.brief.objections?.length ? `<h4>Objections</h4><ul>${br.brief.objections.map(o => `<li><b>${esc(o.objection)}</b> ${esc(o.answer)}</li>`).join("")}</ul>` : ""}
          ${br.brief.next_step ? `<h4>Next step</h4><p>${esc(br.brief.next_step)}</p>` : ""}
          ${br.brief.call_opening ? `<h4>Call opening</h4><p>${esc(br.brief.call_opening)}</p>` : ""}</div>`;
      return sec("AI lead assessment", `<div class="tm-ais-assess">
          <span class="tm-ais-score is-lg is-${esc(it.ai_heat || "none")}">${it.ai_score ?? "–"}</span>
          <div>${it.ai_score != null ? `<b>${esc(HEAT[it.ai_heat]?.[0] || "")} lead${it.segment ? ` · ${esc(it.segment)}` : ""}</b><p>${esc(it.ai_reason || "")}</p>${it.ai_needs ? `<p><span class="tm-mk-faint">Need:</span> ${esc(it.ai_needs)}</p>` : ""}<div class="tm-mk-tags-edit">${mods}</div>
            <small class="tm-mk-faint">${it.ai_source === "ai" ? "AI assessment" : "Built-in rules"} · ${esc(when(it.ai_scored_at))}</small>` : `<p class="tm-mk-muted">Not assessed yet.</p>`}</div>
        </div>
        <div class="tm-mk-plan"><div><span class="tm-mk-lbl">Stage</span>${it.do_not_contact ? stagePill("do_not_contact") : sel("ai.contactStage", it.stage, STAGES.filter(s => s[0] !== "do_not_contact"))}</div></div>
        <div class="tm-mk-foot is-left">${b("ai-c-qualify", S.busy === "cq" ? "Assessing…" : it.ai_score != null ? "Assess again" : "Assess with AI", "fa-solid fa-ranking-star", { disabled: !!S.busy })}
          ${b("ai-c-brief", "Discovery brief", "fa-solid fa-magnifying-glass-chart", { disabled: br === "loading" })}
          ${b("ai-c-draft", "AI draft", "fa-solid fa-wand-magic-sparkles", { disabled: !!S.busy || it.do_not_contact, title: "Prepare a personalised draft for approval" })}
          ${it.do_not_contact ? b("ai-c-dnc-off", "Allow contact again", "fa-solid fa-rotate-left") : b("ai-c-dnc", "Do not contact", "fa-solid fa-ban", { danger: true })}</div>
        ${it.do_not_contact ? k.note(`Do not contact since ${esc(day(it.dnc_at))}${it.dnc_reason ? `: ${esc(it.dnc_reason)}` : ""}. No emails, WhatsApp messages or AI drafts.`, "bad", "fa-solid fa-ban") : ""}
        ${S.dncAsk === it.id ? `<div class="tm-ais-inline">${field(it.do_not_contact ? "Reason for allowing contact again (required)" : "Reason (optional)", inp("ai.dncReason", S.dncReason || "", { max: 300 }))}<div class="tm-mk-foot">${b("ai-c-dnc-cancel", "Cancel", "")}${b("ai-c-dnc-yes", it.do_not_contact ? "Allow contact" : "Mark Do Not Contact", it.do_not_contact ? "fa-solid fa-check" : "fa-solid fa-ban", { danger: !it.do_not_contact, primary: !!it.do_not_contact })}</div></div>` : ""}
        ${brief}`, "", "fa-solid fa-robot");
    }

    // ---- sending an approved message ---------------------------------------------------------------
    async function send(o){
      if (o.channel === "whatsapp") {
        const w = global.open("about:blank", "_blank");
        try {
          const r = await supabaseRpc("app_marketing_outreach_send", { p_id: o.id, p_note: null });
          const url = api.T().whatsappUrl(r.item?.wa_number || o.contact?.wa_number, r.outreach.body);
          if (w) { try { w.opener = null; } catch (_) {} w.location.href = url; } else global.open(url, "_blank");
          dp.toast("WhatsApp opened. Press Send there.");
        } catch (e) { try { w?.close(); } catch (_) {} throw e; }
      } else if (o.channel === "email") {
        const r = await supabaseRpc("app_marketing_outreach_send", { p_id: o.id, p_note: null });
        const mail = api.T().buildEmail({ custom: { subject: r.outreach.subject, body: r.outreach.body, lang: r.outreach.lang }, contact: r.item, settings: r.settings, token: r.token });
        const eml = api.T().buildEml({ to: r.item.email, toName: r.item.contact_person || r.item.name, subject: mail.subject, html: mail.html, text: mail.text, unsubscribeUrl: mail.unsubscribeUrl,
          replyTo: r.settings?.email || "info@triplem.vip", logoBase64: await api.logoBase64(), template: "ai-outreach" });
        const how = await api.deliver({ name: api.fileName(r.item.name, mail.subject), eml }, true);
        dp.toast(how === "outlook" ? "Opened in Outlook. Check it and press Send." : "Outlook helper not running: the email was downloaded (.eml).", how === "outlook");
      } else {
        await supabaseRpc("app_marketing_outreach_send", { p_id: o.id, p_note: S.callNote[o.id] || null });
        dp.toast("Call saved in the contact's activity.");
      }
      S.dash = null; await loadOut();
    }

    const actions = {
      "ai-tab": btn => { S.tab = btn.dataset.v; if (btn.dataset.filter) { S.outFilter = btn.dataset.filter; S.out = null; } R({ keepScroll: false }); },
      "ai-dash-reload": () => { S.dash = null; S.dashErr = ""; R(); },
      "ai-info-reload": () => { S.info = null; S.infoErr = ""; R(); },
      "ai-qualify-unscored": () => run("qualify", async () => {
        const r = await call({ action: "qualify", filter: {}, limit: 200 });
        S.lastResult = `${num(r.saved)} lead${r.saved === 1 ? "" : "s"} assessed${r.ai_used ? ` (${num(r.ai_scored)} by AI)` : " with the built-in rules"}.${r.note ? " " + esc(r.note) : ""}`;
        S.dash = null; S.leads = null; loadSettings();
      }),
      "ai-sync": () => run("sync", async () => { const r = await supabaseRpc("app_marketing_sync_conversions", {}); S.lastResult = `${num(r.changed)} lead${r.changed === 1 ? "" : "s"} moved to Trial registered or Converted.`; S.dash = null; }),
      "ai-leads-stage": btn => { S.f = { ...S.f, stage: btn.dataset.v, heat: "", segment: "", city: "" }; S.tab = "leads"; S.leads = null; R({ keepScroll: false }); },
      "ai-leads-by": btn => { const kd = btn.dataset.kind; S.f = { ...S.f, stage: "", [kd === "city" ? "city" : "segment"]: btn.dataset.v === "Not segmented" || btn.dataset.v === "—" ? "" : btn.dataset.v }; S.tab = "leads"; S.leads = null; R({ keepScroll: false }); },
      "ai-leads-seg": btn => { S.f = { ...S.f, segment: btn.dataset.id, stage: "" }; S.tab = "leads"; S.leads = null; R({ keepScroll: false }); },
      "ai-pick-all": () => { S.picked = S.picked.size && S.picked.size === S.leads.length ? new Set() : new Set(S.leads.map(x => x.id)); R(); },
      "ai-more": () => { S.limit = Math.min(500, S.limit + 100); loadLeads(true); },
      "ai-qualify-picked": () => run("qualify", async () => {
        const r = await call({ action: "qualify", ids: [...S.picked].slice(0, 200), agents: ["qualifier"] });
        dp.toast(`${num(r.saved)} assessed${r.ai_used ? " by AI" : " with the built-in rules"}.${r.note ? " " + r.note : ""}`, true);
        S.dash = null; await loadLeads();
      }),
      "ai-agent-toggle": btn => {
        const list = btn.dataset.set === "prep" ? S.prep.agents : S.reportAgents;
        const i = list.indexOf(btn.dataset.v); if (i >= 0) { if (list.length > 1) list.splice(i, 1); } else list.push(btn.dataset.v);
        R();
      },
      "ai-prepare": () => run("prepare", async () => {
        const r = await call({ action: "outreach", ids: [...S.picked].slice(0, 30), channel: S.prep.channel, goal: S.prep.goal, agents: S.prep.agents, campaign_name: S.prep.name || null,
          sender: api.settings()?.sender_name || "the Triplem VIP team" });
        const made = r.created?.length || 0, skip = r.skipped?.length || 0;
        S.lastResult = `${num(made)} draft${made === 1 ? "" : "s"} prepared${skip ? `, ${num(skip)} skipped (${esc([...new Set(r.skipped.map(x => x.why))].join(", "))})` : ""}.${r.note ? " " + esc(r.note) : ""}`;
        dp.toast(`${made} draft${made === 1 ? "" : "s"} waiting for approval.`, made > 0);
        S.picked = new Set(); S.prep.name = ""; S.dash = null; S.out = null; S.outFilter = "draft";
        if (made) { S.tab = "approvals"; } else await loadLeads();
      }),
      "ai-out-filter": btn => { S.outFilter = btn.dataset.v; S.out = null; R(); },
      "ai-opick-all": () => { S.outPicked = new Set(S.out.filter(o => ["draft", "approved", "scheduled", "paused"].includes(o.status)).map(o => o.id)); R(); },
      "ai-save-edit": btn => run("edit", async () => {
        const o = S.out.find(x => x.id === btn.dataset.id); const e = S.edits[o.id] || {};
        await supabaseRpc("app_marketing_outreach_edit", { p_id: o.id, p_subject: e.subject ?? o.subject, p_body: e.body ?? o.body, p_call_points: e.call_points ?? o.call_points });
        delete S.edits[o.id]; dp.toast("Saved. Approve it again to send."); await loadOut();
      }),
      "ai-decide": btn => run("decide", async () => {
        const o = S.out.find(x => x.id === btn.dataset.id); const e = S.edits[btn.dataset.id];
        if (o && e && Object.keys(e).length && btn.dataset.a === "approve") {
          await supabaseRpc("app_marketing_outreach_edit", { p_id: o.id, p_subject: e.subject ?? o.subject, p_body: e.body ?? o.body, p_call_points: e.call_points ?? o.call_points });
          delete S.edits[o.id];
        }
        const r = await supabaseRpc("app_marketing_outreach_decide", { p_ids: [btn.dataset.id], p_action: btn.dataset.a, p_when: null, p_note: null });
        if (r.skipped?.length) dp.toast(`Not changed: ${r.skipped[0].why}`, false); else dp.toast({ approve: "Approved. Press Send when you are ready.", reject: "Rejected.", pause: "Paused.", resume: "Resumed." }[btn.dataset.a] || "Done");
        S.dash = null; await loadOut();
      }),
      "ai-schedule": btn => run("decide", async () => {
        const v = S.sched[btn.dataset.id]; if (!v) { dp.toast("Choose a date and time first.", false); return; }
        const r = await supabaseRpc("app_marketing_outreach_decide", { p_ids: [btn.dataset.id], p_action: "schedule", p_when: new Date(v).toISOString(), p_note: null });
        dp.toast(r.skipped?.length ? `Not scheduled: ${r.skipped[0].why}` : `Approved for ${when(new Date(v).toISOString())}. It appears under “Ready to send” then.`, !r.skipped?.length);
        await loadOut();
      }),
      "ai-batch": btn => run("decide", async () => {
        const a = btn.dataset.a; const ids = [...S.outPicked];
        if (a === "schedule" && !S.batchWhen) { dp.toast("Choose a date and time first.", false); return; }
        const r = await supabaseRpc("app_marketing_outreach_decide", { p_ids: ids, p_action: a, p_when: a === "schedule" ? new Date(S.batchWhen).toISOString() : null, p_note: null });
        dp.toast(`${num(r.changed)} updated${r.skipped?.length ? `, ${r.skipped.length} skipped` : ""}.`, true);
        S.outPicked = new Set(); S.dash = null; await loadOut();
      }),
      "ai-camp-pause": btn => run("decide", async () => { await supabaseRpc("app_marketing_campaign_pause", { p_id: S.outCampaign, p_paused: btn.dataset.v === "1" }); dp.toast(btn.dataset.v === "1" ? "Campaign paused." : "Campaign resumed."); await loadOut(); }),
      "ai-send": btn => run("send:" + btn.dataset.id, async () => { const o = S.out.find(x => x.id === btn.dataset.id); if (o) await send(o); }),
      "ai-report-kind": btn => { S.reportKind = btn.dataset.v; S.reportAgents = [{ strategy: "strategist", pipeline: "pipeline", account: "account" }[btn.dataset.v]]; S.report = null; R(); },
      "ai-report": () => run("report", async () => { S.report = await call({ action: S.reportKind || "strategy", question: S.question, agents: S.reportAgents }); }),
      "ai-example": btn => { S.chatText = btn.dataset.v; R(); setTimeout(() => document.querySelector('[data-mk="ai.chatText"]')?.focus(), 0); },
      "ai-chat-send": () => chatSend(),
      "ai-chat-clear": () => { S.chat = []; R(); },
      "ai-chat-select": btn => { const m = S.chat[Number(btn.dataset.i)]; if (!m) return; S.picked = new Set(m.leads.map(x => x.id)); S.f = { search: "", city: "", category: "", segment: "", heat: "", min_score: "", stage: "", contactable: "", order: "score" }; S.tab = "leads"; S.leads = null; R({ keepScroll: false }); },
      "ai-seg-new": () => { S.segEdit = { id: null, name: "", color: "#0e5a56", rule: {} }; R(); },
      "ai-seg-edit": btn => { const g = S.segs.find(x => x.id === btn.dataset.id); if (g) S.segEdit = JSON.parse(JSON.stringify(g)); R(); },
      "ai-seg-cancel": () => { S.segEdit = null; R(); },
      "ai-seg-save": () => run("seg", async () => { const e = S.segEdit; await supabaseRpc("app_marketing_segment_save", { p_id: e.id, p_data: { name: e.name, color: e.color, rule: e.rule } }); S.segEdit = null; dp.toast("Segment saved"); await loadSegs(); }),
      "ai-seg-del": () => run("seg", async () => { await supabaseRpc("app_marketing_segment_delete", { p_id: S.segEdit.id }); S.segEdit = null; await loadSegs(); }),
      "ai-settings-save": () => run("settings", async () => {
        const s = S.settings;
        S.settings = (await supabaseRpc("app_marketing_sales_settings_save", { p_data: { follow_up_days: Number(s.follow_up_days), max_touches_30d: Number(s.max_touches_30d), qualify_threshold: Number(s.qualify_threshold),
          ai_enabled: s.ai_enabled !== false, allow_prices: !!s.allow_prices, ai_daily_limit: Number(s.ai_daily_limit), knowledge_notes: s.knowledge_notes || "", ai_agents: s.ai_agents } }))?.settings || s;
        dp.toast("Settings saved");
      }),
      "ai-runs-reload": () => { S.runs = null; R(); },
      // contact page
      "ai-c-qualify": () => run("cq", async () => { const id = api.contact()?.id; const r = await call({ action: "qualify", ids: [id] }); dp.toast(`Score ${r.items?.[0]?.score ?? "–"}${r.ai_used ? " (AI)" : " (built-in rules)"}`); await api.refreshContact(); }),
      "ai-c-brief": async () => {
        const id = api.contact()?.id; if (!id) return;
        S.brief[id] = "loading"; R();
        try { S.brief[id] = await call({ action: "discovery", id }); } catch (e) { delete S.brief[id]; dp.toast(msg(e), false); }
        R();
      },
      "ai-c-draft": () => { const it = api.contact(); if (!it) return; S.picked = new Set([it.id]); S.prep.channel = it.can_email !== false && it.email && it.email_status === "subscribed" ? "email" : "whatsapp"; S.prep.goal = it.emails_drafted || it.whatsapp_opened ? "follow_up" : "intro"; S.f = { search: it.name, city: "", category: "", segment: "", heat: "", min_score: "", stage: "", contactable: "", order: "score" }; S.leads = null; S.tab = "leads"; api.goSales(); },
      "ai-c-dnc": () => { S.dncAsk = api.contact()?.id; S.dncReason = ""; R(); },
      "ai-c-dnc-off": () => { S.dncAsk = api.contact()?.id; S.dncReason = ""; R(); },
      "ai-c-dnc-cancel": () => { S.dncAsk = null; R(); },
      "ai-c-dnc-yes": () => run("dnc", async () => { const it = api.contact(); await supabaseRpc("app_marketing_set_dnc", { p_id: it.id, p_on: !it.do_not_contact, p_reason: S.dncReason || null }); S.dncAsk = null; dp.toast(it.do_not_contact ? "Contact allowed again." : "Marked Do Not Contact."); await api.refreshContact(); })
    };

    async function chatSend(){
      const text = String(S.chatText || "").trim(); if (!text || S.chatBusy) return;
      const history = S.chat.slice(-8).map(m => ({ role: m.role, text: m.text }));
      S.chat.push({ role: "user", text }); S.chatText = ""; S.chatBusy = true; R();
      try {
        const r = await call({ action: "assistant", message: text, history });
        let leads = [];
        if (r.lead_ids?.length) { try { leads = ((await supabaseRpc("app_marketing_leads", { p_q: { limit: 500 } }))?.items || []).filter(x => r.lead_ids.includes(x.id)).map(x => ({ id: x.id, name: x.name })); } catch (_) {} }
        S.chat.push({ role: "assistant", text: r.answer, leads, drafts: r.drafts || 0 });
        if (r.drafts) { S.out = null; S.dash = null; }
      } catch (e) { S.chat.push({ role: "assistant", text: msg(e) }); }
      S.chatBusy = false; R();
    }

    return {
      render(){
        const c = S.outCounts || {};
        const tabs = [["dashboard", "Dashboard", "", "fa-solid fa-gauge"], ["leads", "Leads", S.leadsTotal || "", "fa-solid fa-table-list"], ["approvals", "Approvals", (S.dash?.messages?.awaiting_approval ?? c.draft) || "", "fa-regular fa-square-check"],
          ["agents", "Agents", "", "fa-solid fa-people-group"], ["assistant", "Assistant", "", "fa-solid fa-comments"], ["segments", "Segments", "", "fa-solid fa-layer-group"], ["settings", "Settings", "", "fa-solid fa-sliders"]];
        const body = S.tab === "leads" ? leadsHtml() : S.tab === "approvals" ? approvalsHtml() : S.tab === "agents" ? agentsHtml() : S.tab === "assistant" ? assistantHtml()
          : S.tab === "segments" ? segmentsHtml() : S.tab === "settings" ? settingsHtml() : dashboardHtml();
        if (!S.info && !S.infoErr && S.tab !== "dashboard") loadInfo();
        return `<div class="tm-mk tm-ais">${subtabs("ai-tab", S.tab, tabs)}${body}</div>`;
      },
      contactCard,
      actions,
      onInput(key, val, el){
        const p = key.split(".");
        if (p[1] === "f") { S.f[p[2]] = val; if (p[2] === "search") { clearTimeout(S.t); S.t = setTimeout(() => loadLeads(), 350); } return true; }
        if (p[1] === "prep") { S.prep[p[2]] = val; return true; }
        if (p[1] === "edit") { S.edits[p[2]] = { ...(S.edits[p[2]] || {}), [p[3]]: val }; return true; }
        if (p[1] === "sched") { S.sched[p[2]] = val; return true; }
        if (p[1] === "callNote") { S.callNote[p[2]] = val; return true; }
        if (p[1] === "s" && S.settings) { S.settings[p[2]] = el?.type === "checkbox" ? el.checked : val; return true; }
        if (p[1] === "seg" && S.segEdit) { if (p[2] === "min_score" || p[2] === "channel") S.segEdit.rule[p[2]] = val; else S.segEdit[p[2]] = val; return true; }
        if (["question", "chatText", "batchWhen", "dncReason", "stageTo"].includes(p[1])) { S[p[1]] = val; return true; }
        return false;
      },
      onChange(key, val, el){
        const p = key.split(".");
        if (p[1] === "f" && p[2] !== "search") { S.f[p[2]] = val; loadLeads(); return true; }
        if (p[1] === "prep") { S.prep[p[2]] = val; if (el?.tagName === "SELECT") R(); return true; }
        if (p[1] === "outCampaign") { S.outCampaign = val; S.out = null; R(); return true; }
        if (p[1] === "stageTo" && val) { const ids = [...S.picked]; S.stageTo = ""; run("stage", async () => { const r = await supabaseRpc("app_marketing_set_stage", { p_ids: ids, p_stage: val, p_note: null }); dp.toast(`${num(r.changed)} moved to ${stageLabel(val)}.`); S.dash = null; await loadLeads(); }); return true; }
        if (p[1] === "contactStage") { const it = api.contact(); run("stage", async () => { await supabaseRpc("app_marketing_set_stage", { p_ids: [it.id], p_stage: val, p_note: null }); dp.toast(`Stage: ${stageLabel(val)}`); await api.refreshContact(); }); return true; }
        if (p[1] === "s" && S.settings) { S.settings[p[2]] = el?.type === "checkbox" ? el.checked : val; return true; }
        return this.onInput(key, val, el);
      },
      onPickChange(el){
        if (el.dataset.aiPick) { const id = el.dataset.aiPick; if (el.checked) S.picked.add(id); else S.picked.delete(id); R(); return true; }
        if (el.dataset.aiOpick) { const id = el.dataset.aiOpick; if (el.checked) S.outPicked.add(id); else S.outPicked.delete(id); R(); return true; }
        if (el.dataset.aiAgentOn) {
          const set = enabled(); if (el.checked) set.add(el.dataset.aiAgentOn); else set.delete(el.dataset.aiAgentOn);
          run("settings", async () => { S.settings = (await supabaseRpc("app_marketing_sales_settings_save", { p_data: { ai_agents: [...set] } }))?.settings || S.settings; });
          return true;
        }
        if (el.dataset.aiSegrule && S.segEdit) {
          const key = el.dataset.aiSegrule; const list = new Set(S.segEdit.rule[key] || []);
          if (el.checked) list.add(el.value); else list.delete(el.value);
          S.segEdit.rule[key] = [...list]; return true;
        }
        return false;
      },
      onSubmit(form){ if (form.dataset.mkForm === "ai-chat") { chatSend(); return true; } return false; },
      reset(){ S.dash = null; }
    };
  }

  global.TriplemMarketingSales = Object.freeze({ create, STAGES });
})(window);
