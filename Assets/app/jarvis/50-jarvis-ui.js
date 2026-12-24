/* Triplem VIP · JARVIS panel (2026-12-23): conversation, voice bar, confirmations, history, memory,
 * documents, tasks, settings and engine status. Docked beside the workspace; full screen on phones. */
(function (global) {
  "use strict";
  const C = global.TriplemJarvisCore, A = global.TriplemJarvisActions, B = global.TriplemJarvisBrain, W = global.TriplemJarvisVoice, S = C.S;
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const ic = (n, cls = "") => `<i class="fa-solid fa-${n} ${cls}" aria-hidden="true"></i>`;
  const $ = (q, r = root) => r?.querySelector(q);
  let root = null, view = "chat", opener = null, raf = 0, briefShown = "";
  const wideKey = "jarvis-wide";
  const VIEWS = [["chat", "Conversation", "comment"], ["history", "History", "clock-rotate-left"], ["memory", "Memory", "brain"], ["documents", "Documents", "file-lines"], ["tasks", "Tasks", "list-check"], ["settings", "Settings", "sliders"], ["status", "Status", "circle-info"]];
  const viewAllowed = v => v === "memory" ? C.can("memory") : v === "documents" ? C.can("documents") : true;
  const dateTime = s => { const d = new Date(s); return `${B.dateText(B.iso(d), C.cfg().date_format)}, ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
  const note = (t, bad) => { if (typeof showToast === "function") showToast(t, bad ? "error" : "success"); else if (typeof showEntryConfirmation === "function") showEntryConfirmation(t, bad ? "error" : "success"); };

  function build() {
    root = document.createElement("aside"); root.id = "jarvisPanel"; root.className = "jv"; root.setAttribute("role", "dialog"); root.setAttribute("aria-label", "JARVIS"); root.hidden = true;
    try { root.classList.toggle("is-wide", localStorage.getItem(wideKey) === "1"); } catch (_) {}
    root.innerHTML = `
      <header class="jv-head"><img class="jv-mark" src="${global.TriplemJarvis.icon}?v=20261223" alt="" width="34" height="34">
        <div class="jv-title"><strong data-jv="name">JARVIS</strong><button type="button" class="jv-state" data-act="view:status" title="Status"><span class="jv-dot"></span><span data-jv="state">Ready</span></button></div>
        <button type="button" class="jv-ic" data-act="new" title="New conversation" aria-label="New conversation">${ic("pen-to-square")}</button>
        <button type="button" class="jv-ic" data-act="menu" title="More" aria-label="More" aria-haspopup="menu" aria-expanded="false">${ic("ellipsis")}</button>
        <button type="button" class="jv-ic jv-only-desktop" data-act="wide" title="Wider or narrower" aria-label="Wider or narrower">${ic("left-right")}</button>
        <button type="button" class="jv-ic" data-act="close" title="Close (Alt+J)" aria-label="Close JARVIS">${ic("xmark")}</button>
        <div class="jv-menu" role="menu" hidden></div></header>
      <div class="jv-body" tabindex="-1"></div>
      <div class="jv-foot">
        <div class="jv-voice" hidden><canvas width="320" height="40" aria-hidden="true"></canvas><div class="jv-voice-text" role="status" aria-live="polite"></div>
          <button type="button" class="jv-ic" data-act="mute" aria-label="Mute the microphone" title="Mute">${ic("microphone")}</button><button type="button" class="jv-ic" data-act="interrupt" aria-label="Stop the answer" title="Stop the answer">${ic("stop")}</button><button type="button" class="jv-btn is-danger" data-act="voice-stop">End</button></div>
        <p class="jv-warn" role="alert" hidden></p>
        <form class="jv-form"><button type="button" class="jv-ic jv-mic" data-act="voice" title="Talk with JARVIS" aria-label="Talk with JARVIS">${ic("microphone")}</button>
          <textarea rows="1" maxlength="2000" placeholder="Ask about your records" aria-label="Message to JARVIS" dir="auto"></textarea>
          <button type="submit" class="jv-send" aria-label="Send">${ic("arrow-up")}</button></form>
        <div class="jv-sub"><span class="jv-langs" role="group" aria-label="Language of the voice">${[["en", "English"], ["ur", "اردو"], ["ar", "العربية"]].map(([k, l]) => `<button type="button" data-act="lang:${k}" lang="${k}">${l}</button>`).join("")}</span><span class="jv-tip">Figures come from your records. Check important ones.</span></div>
      </div>`;
    document.body.appendChild(root); { const t = $(".jv-form textarea"), k = t.placeholder; try { t.placeholder = global.TriplemI18n?.t?.(k) || k; } catch (_) {} }
    root.addEventListener("click", click); root.addEventListener("change", changed); root.addEventListener("submit", submit);
    root.addEventListener("keydown", e => {
      if (e.key === "Escape") { e.stopPropagation(); const m = $(".jv-menu"); if (!m.hidden) return menu(false); if (S.turn || W.speaking()) return W.interrupt(); close(); }
      if (e.target.matches(".jv-form textarea") && e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
    });
    $(".jv-form textarea").addEventListener("input", e => { grow(e.target); });
    root.addEventListener("focusout", e => { if (!$(".jv-menu").hidden && !$(".jv-menu").contains(e.relatedTarget)) setTimeout(() => menu(false), 120); });
  }
  const grow = t => { t.style.height = "auto"; t.style.height = Math.min(140, t.scrollHeight) + "px"; };
  function menu(show = $(".jv-menu").hidden) { const m = $(".jv-menu"); m.innerHTML = VIEWS.filter(([v]) => viewAllowed(v)).map(([v, l, i]) => `<button type="button" role="menuitem" data-act="view:${v}" class="${v === view ? "is-on" : ""}">${ic(i)}<span>${l}</span></button>`).join("") + (S.status?.main_admin ? `<button type="button" role="menuitem" data-act="admin">${ic("sliders")}<span>Control Center</span></button>` : ""); m.hidden = !show; $('[data-act="menu"]').setAttribute("aria-expanded", String(show)); if (show) m.querySelector("button")?.focus(); }

  // ---- open and close ------------------------------------------------------------------------------------
  async function open(opts = {}) {
    if (!root) build(); S.status = global.TriplemJarvis.status(); opener = document.activeElement; root.hidden = false; document.body.classList.add("jarvis-open"); $('[data-jv="name"]').textContent = C.cfg().name || "JARVIS";
    show(opts.view || "chat"); state(); voice(W.V); if (matchMedia("(min-width:721px)").matches) $(".jv-form textarea").focus({ preventScroll: true });
    if (!["ready", "checking"].includes(C.engine.state)) C.checkEngine().then(() => { if (C.aiReady()) C.warm(); });
    if (opts.ask) C.ask(opts.ask); else dailyBrief();
  }
  function close() { if (!root || root.hidden) return; if (!(W.V.wake && W.V.mode === "talk")) W.stop(); W.silence(); root.hidden = true; document.body.classList.remove("jarvis-open"); cancelAnimationFrame(raf); raf = 0; try { opener?.focus?.({ preventScroll: true }); } catch (_) {} }
  const isOpen = () => !!root && !root.hidden;

  function show(v) { view = viewAllowed(v) ? v : "chat"; if (root && !$(".jv-menu").hidden) menu(false); root.dataset.view = view; $(".jv-foot").hidden = view !== "chat"; const b = $(".jv-body"); if (view === "chat") { chat(); return; } b.innerHTML = `<div class="jv-page"><button type="button" class="jv-back" data-act="view:chat">${ic("arrow-left")}<span>Conversation</span></button><h2>${VIEWS.find(x => x[0] === view)[1]}</h2><div class="jv-page-body"><p class="jv-muted">Loading…</p></div></div>`; b.scrollTop = 0; PAGES[view]($(".jv-page-body")).catch(e => { const p = $(".jv-page-body"); if (p) p.innerHTML = `<p class="jv-bad">${esc(C.errorText(e))}</p>`; }); }

  // ---- conversation --------------------------------------------------------------------------------------------
  const EXAMPLES = () => { const has = m => (S.status?.tools || []).some(t => t.module === m && t.kind !== "action"), w = (S.status?.tools || []).some(t => t.name === "add_expense"); return [has("expenses") && "How much did I spend this month?", has("installments") && "Show overdue installments", has("loans") && "Who owes me money?", has("inventory") && "Show low stock", has("reports") && "Prepare a monthly financial review", w && "Add an expense of AED 45 for coffee", "How does installment management work?"].filter(Boolean).slice(0, 5); };
  function chat() {
    const b = $(".jv-body"); b.innerHTML = `<div class="jv-list" role="log" aria-live="polite"></div>`; const l = $(".jv-list");
    if (!S.messages.length) l.innerHTML = `<section class="jv-start"><h2>${esc(C.greeting())}.</h2><div class="jv-brief" hidden></div><p class="jv-muted">You can ask in English, Urdu or Arabic.</p><div class="jv-asks">${EXAMPLES().map(x => `<button type="button" data-ask="${esc(x)}">${esc(x)}</button>`).join("")}</div></section>`;
    else S.messages.forEach(m => l.appendChild(node(m)));
    bottom(true);
  }
  async function dailyBrief() {
    if (S.messages.length || view !== "chat" || !C.can("proactive") || C.cfg().proactive_allowed === false || C.prefs().brief === "false" || navigator.onLine === false) return;
    const key = `${S.status.user_id}|${B.iso(new Date())}`; if (briefShown === key && $(".jv-brief")?.innerHTML) return; briefShown = key;
    let items = []; try { items = await C.brief(); } catch (_) {} const box = $(".jv-brief"); if (!box || !items.length || S.messages.length) return;
    box.innerHTML = `<h3>Today</h3>${items.slice(0, 5).map(x => `<button type="button" data-ask="${esc(x.ask)}">${ic(x.icon)}<span dir="auto">${esc(x.text)}</span></button>`).join("")}`; box.hidden = false;
  }
  function bottom(force) { const b = $(".jv-body"); if (!b) return; if (force || b.scrollHeight - b.scrollTop - b.clientHeight < 260) requestAnimationFrame(() => { b.scrollTop = b.scrollHeight; }); }
  const rich = t => esc(t).split(/\n{2,}/).map(p => /^\* .{2,60}$/.test(p) ? `<p dir="auto"><strong>${p.slice(2)}</strong></p>` : `<p dir="auto">${p.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/\n/g, "<br>")}</p>`).join("");
  const cell = v => typeof v === "number" ? v.toLocaleString("en-US", { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 }) : esc(v ?? "");
  function tableHtml(t, all) {
    const right = t.columns.map((_, i) => t.rows.some(r => typeof r[i] === "number")), n = all ? t.rows.length : 8;
    return `<div class="jv-table" tabindex="0"><table><thead><tr>${t.columns.map((c, i) => `<th${right[i] ? ' class="n"' : ""}>${esc(c)}</th>`).join("")}</tr></thead><tbody>${t.rows.slice(0, n).map(r => `<tr>${r.map((v, i) => `<td${right[i] ? ' class="n"' : ""} dir="auto" translate="no">${cell(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div><div class="jv-table-foot">${t.rows.length > n ? `<button type="button" class="jv-link" data-act="more">Show all ${t.rows.length}</button>` : ""}${t.more ? `<span class="jv-muted">${t.more} more rows were not kept in the history</span>` : ""}${C.toolOf("prepare_export") ? `<button type="button" class="jv-link" data-act="export:csv">CSV</button><button type="button" class="jv-link" data-act="export:pdf">PDF</button>` : ""}</div>`;
  }
  function confirmHtml(c) {
    const waiting = c.state === "waiting", STATE = { saving: "Saving…", done: "Saved and checked", failed: "Not confirmed as saved", cancelled: "Cancelled", expired: "Expired. Please ask again." };
    return `<div class="jv-card is-${c.state}${c.risk >= 4 ? " is-strong" : ""}"><h4>${esc(c.title)}</h4><dl>${c.lines.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd dir="auto" translate="no">${esc(v)}</dd></div>`).join("")}</dl>${waiting ? `${c.phrase ? `<label class="jv-phrase">Type DELETE to confirm<input type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" data-jv="phrase"></label>` : ""}<div class="jv-card-act"><button type="button" class="jv-btn" data-act="cancel">Cancel</button><button type="button" class="jv-btn ${c.phrase ? "is-danger" : "is-primary"}" data-act="confirm"${c.phrase ? " disabled" : ""}>${c.phrase ? "Delete" : "Save"}</button></div>` : `<p class="jv-card-state">${c.state === "done" ? ic("circle-check") : c.state === "saving" ? ic("spinner", "fa-spin") : ic("circle-info")} ${esc(STATE[c.state])}</p>`}</div>`;
  }
  function teachHtml(t) {
    const e = t.entry, K = [["instruction", "Instruction"], ["rule", "Rule"], ["correction", "Correction"], ["workflow", "Workflow"], ["term", "Term"], ["guide", "Knowledge"]], M = ["general", "expenses", "loans", "installments", "inventory", "assets", "accounting", "insurance", "reports", "notes", "bitcoin", "drive", "admin"];
    if (t.state !== "waiting") return `<div class="jv-card is-done"><h4>${esc(e.title)}</h4><p dir="auto">${esc(e.body)}</p><p class="jv-card-state">${ic(t.state === "saved" ? "circle-check" : "circle-info")} ${t.state === "saved" ? "Learned" : "Not saved"}</p></div>`;
    return `<div class="jv-card jv-teach"><h4>New training entry</h4><label>Title<input name="title" value="${esc(e.title)}" maxlength="140"></label><div class="jv-two"><label>Kind<select name="kind">${K.map(([k, l]) => `<option value="${k}"${k === e.kind ? " selected" : ""}>${l}</option>`).join("")}</select></label><label>Section<select name="module">${M.map(m => `<option${m === e.module ? " selected" : ""}>${m}</option>`).join("")}</select></label></div><label>What JARVIS learns<textarea name="body" rows="4" maxlength="4000" dir="auto">${esc(e.body)}</textarea></label><label>Words that lead to it<input name="keywords" value="${esc(e.keywords)}"></label><label class="jv-check"><input type="checkbox" name="always_on"${e.always_on ? " checked" : ""}> Apply to every answer</label><p class="jv-muted">${esc(e.effect)}</p>${t.locked ? `<p class="jv-bad">${esc(t.locked)}</p>` : ""}${t.similar.length ? `<div class="jv-similar"><strong>${t.similar.length === 1 ? "There is already an entry" : "There are already entries"} about this:</strong>${t.similar.map(x => `<p><b>${esc(x.title)}</b> ${esc(x.body)}</p>`).join("")}<label class="jv-check"><input type="checkbox" name="accept_similar"> Keep both</label></div>` : ""}<div class="jv-card-act"><button type="button" class="jv-btn" data-act="teach-cancel">Do not save</button><button type="button" class="jv-btn is-primary" data-act="teach-save">Approve and learn</button></div></div>`;
  }
  function inner(m) {
    if (m.role === "user") return `<div class="jv-text" dir="auto" translate="no">${esc(m.text)}</div>`;
    if (m.pending && !m.text) return `<div class="jv-wait" role="status"><span></span><span></span><span></span><em>Thinking</em></div>${m.table ? tableHtml(m.table) : ""}`;
    const chips = m === S.messages[S.messages.length - 1] || !S.messages.slice(S.messages.indexOf(m) + 1).some(x => x.role === "user") ? m.chips || [] : [];
    return `<div class="jv-text" translate="no">${rich(m.text)}</div>${m.note ? `<p class="jv-note">${esc(m.note)}</p>` : ""}${m.rules ? `<div class="jv-note"><strong>Your training for this:</strong> ${m.rules.map(esc).join(" ")}</div>` : ""}${m.table ? tableHtml(m.table, m.all) : ""}${(m.tables || []).map(t => tableHtml(t)).join("")}${m.confirm ? confirmHtml(m.confirm) : ""}${m.teach ? teachHtml(m.teach) : ""}${m.openRecord && m.records?.length ? `<button type="button" class="jv-link" data-act="record">Open the record</button>` : ""}${m.open ? `<button type="button" class="jv-link" data-act="view:${m.open}">Open ${esc(m.open)}</button>` : ""}
      ${m.sources?.length ? `<p class="jv-src">${m.sources.map(s => s.url && /^https?:\/\//.test(s.url) ? `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.title)}</a>` : `<span>${ic({ training: "graduation-cap", document: "file-lines", knowledge: "book" }[s.kind] || "book")} ${esc(s.title)}</span>`).join("")}</p>` : ""}
      <div class="jv-meta">${m.basis?.length ? `<details><summary>Based on</summary>${m.basis.map(x => `<span>${esc(x.title)}${x.period ? `, ${esc(x.period)}` : ""}</span>`).join("")}</details>` : ""}${m.ai ? `<span title="${esc(m.model || "")}">Written by the local AI model</span>` : ""}<span class="jv-meta-act"><button type="button" class="jv-ic is-small" data-act="copy" title="Copy" aria-label="Copy">${ic("copy")}</button>${W.available() ? `<button type="button" class="jv-ic is-small" data-act="read" title="Read aloud" aria-label="Read aloud">${ic("volume-high")}</button>` : ""}${m.ai && global.TriplemAiReport ? `<button type="button" class="jv-ic is-small" data-act="report" title="Report this answer" aria-label="Report this answer">${ic("flag")}</button>` : ""}</span></div>${chips.length ? `<div class="jv-chips">${chips.map(c => `<button type="button" data-ask="${esc(c)}" dir="auto">${esc(c)}</button>`).join("")}</div>` : ""}`;
  }
  function node(m) { const n = document.createElement("article"); n.className = `jv-msg is-${m.role}${m.failed ? " is-failed" : ""}`; n.dataset.id = m.id; n.innerHTML = inner(m); return n; }
  function put(m) { if (!root || view !== "chat") return; const l = $(".jv-list"); if (!l) return chat(); $(".jv-start")?.remove(); l.querySelectorAll(".jv-chips").forEach(c => { if (m.role === "user") c.remove(); }); l.appendChild(node(m)); bottom(m.role === "user"); }
  function redraw(m) { const n = root && view === "chat" && $(`.jv-msg[data-id="${m.id}"]`); if (!n) return; if (n.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return; n.classList.toggle("is-failed", !!m.failed); n.innerHTML = inner(m); bottom(); }

  function send() { const t = $(".jv-form textarea"), v = t.value.trim(); if (S.turn && !v) { W.interrupt(); return; } if (!v) return; t.value = ""; grow(t); if (view !== "chat") show("chat"); W.silence(); C.ask(v); }

  // ---- state and voice bar -------------------------------------------------------------------------------------------
  const ENGINE = { off: ["ok", "Ready"], not_paired: ["ok", "Ready"], checking: ["", "Connecting to the engine"], ready: ["ok", "Engine connected"], unavailable: ["warn", "Engine not reachable"], denied: ["warn", "Engine blocked by the browser"], bad_pairing: ["warn", "Engine pairing is out of date"], refused: ["warn", "Engine not connected"], page_old: ["warn", "Engine not connected"], no_ticket: ["warn", "Engine not connected"], no_status: ["warn", "Engine not connected"] };
  function state() {
    if (!root) return; const e = ENGINE[C.engine.state] || ENGINE.off, busy = { thinking: "Thinking", working: "Reading your records" }[S.state], off = navigator.onLine === false;
    $('[data-jv="state"]').textContent = off ? "Offline" : busy || (C.engine.state === "ready" ? (C.aiReady() ? "Ready" : "Ready, no AI model") : e[1]); root.dataset.state = off ? "off" : busy ? "busy" : e[0] || "plain";
    const s = $(".jv-send"); s.innerHTML = S.turn ? ic("stop") : ic("arrow-up"); s.setAttribute("aria-label", S.turn ? "Stop" : "Send");
  }
  const VOICE = { starting: "Starting the microphone", standby: "Say “Hey Jarvis”", listening: "Listening", hearing: "I hear you", recognising: "Understanding", speaking: "Speaking", muted: "Microphone muted", error: "", off: "" };
  function voice(v) {
    if (!root) return; const on = v.mode === "talk"; $(".jv-voice").hidden = !on; $(".jv-mic").classList.toggle("is-on", on); $(".jv-mic").hidden = !C.can("voice") || C.cfg().voice_enabled === false;
    $(".jv-voice-text").textContent = S.state === "thinking" && v.status === "listening" ? "Thinking" : VOICE[v.status] || ""; const w = $(".jv-warn"); w.hidden = !v.error; w.textContent = v.error; $(".jv-voice").dataset.status = v.status;
    const mu = $('[data-act="mute"]'); mu.innerHTML = ic(v.muted ? "microphone-slash" : "microphone"); mu.classList.toggle("is-on", v.muted); mu.setAttribute("aria-pressed", String(v.muted));
    const lang = on ? v.lang : C.langFor(document.documentElement.lang === "ur" || document.documentElement.lang === "ar" ? document.documentElement.lang : "en"); root.querySelectorAll(".jv-langs button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.act === `lang:${lang}`))); $(".jv-langs").hidden = $(".jv-mic").hidden;
    const nav = document.getElementById("jarvisNavBtn"); nav?.classList.toggle("is-listening", on && !v.muted); if (on && !raf) wave(); else if (!on) { cancelAnimationFrame(raf); raf = 0; }
  }
  const hist = new Array(40).fill(0);
  function wave() {
    const c = $(".jv-voice canvas"); if (!c || root.hidden) { raf = 0; return; } const g = c.getContext("2d"), v = W.V, out = W.outLevel(), talk = v.status === "speaking"; hist.push(Math.min(1, (talk ? out * 5 : v.level * 7))); hist.shift();
    g.clearRect(0, 0, c.width, c.height); g.fillStyle = getComputedStyle(root).getPropertyValue(talk ? "--jv-accent" : v.status === "standby" || v.muted ? "--muted" : "--primary") || "#64748b";
    hist.forEach((h, i) => { const y = Math.max(3, h * 36); g.beginPath(); g.roundRect(i * 8 + 1, 20 - y / 2, 4, y, 2); g.fill(); });
    raf = matchMedia("(prefers-reduced-motion: reduce)").matches ? (setTimeout(() => { raf = raf && requestAnimationFrame(wave); }, 250), 1) : requestAnimationFrame(wave);
  }
  async function startVoice(lang) {
    W.V.error = ""; if (!C.deviceFlag() && S.status.paired && !W.browserHearing()) return engineHelp(true);
    if (!C.deviceFlag() && !W.browserHearing()) return engineHelp(false); await W.start({ lang: lang || C.langFor(document.documentElement.lang === "ur" || document.documentElement.lang === "ar" ? document.documentElement.lang : "en"), wake: C.prefs().wake_word === "true" });
  }
  function engineHelp(paired) { show("status"); note(paired ? "Connect the JARVIS Engine on this computer first." : "Voice needs the JARVIS Engine. Its setup is described here.", true); }

  // ---- clicks ------------------------------------------------------------------------------------------------------------
  const msgOf = el => S.messages.find(m => m.id === el.closest(".jv-msg")?.dataset.id);
  async function click(e) {
    const q = e.target.closest("[data-ask]"); if (q) { if (view !== "chat") show("chat"); W.silence(); return C.ask(q.dataset.ask, { chip: true }); }
    const b = e.target.closest("[data-act]"); if (!b) return; const [act, arg] = b.dataset.act.split(/:(.*)/), m = msgOf(b);
    try {
      switch (act) {
        case "close": close(); break; case "menu": menu(); break; case "view": show(arg); break; case "admin": menu(false); global.TriplemJarvis.openAdmin(); break;
        case "new": C.newChat(); show("chat"); $(".jv-form textarea").focus(); break;
        case "wide": root.classList.toggle("is-wide"); try { localStorage.setItem(wideKey, root.classList.contains("is-wide") ? "1" : "0"); } catch (_) {} break;
        case "voice": if (W.V.mode === "talk") W.stop(); else await startVoice(); break;
        case "voice-stop": W.stop(); break; case "mute": W.mute(); break; case "interrupt": W.interrupt(); break;
        case "lang": if (W.V.mode === "talk") W.setLang(arg); await C.savePrefs({ language: arg }); voice(W.V); break;
        case "confirm": { const p = b.closest(".jv-card").querySelector('[data-jv="phrase"]'); await C.confirm(m.confirm, p ? p.value.trim() : null); break; }
        case "cancel": C.cancel(m.confirm); break;
        case "record": await A.openRecord(m.records[0]); break;
        case "more": m.all = true; redraw(m); break;
        case "export": { const t = m.table || m.tables?.[0]; const r = await C.rpc("app_jarvis_tool", { p_name: "prepare_export", p_args: { format: arg }, p_conversation: S.conversation, p_skill: null }); const f = await A.exportTable(arg, t, B.title((S.messages[S.messages.indexOf(m) - 1]?.text || "Report").replace(/^(hey )?jarvis[, ]*/i, "").slice(0, 60))); await C.rpc("app_jarvis_task_finish", { p_task: r.task, p_ok: true }); note(`${f} is ready`); break; }
        case "copy": await navigator.clipboard.writeText(m.text + (m.table ? "\n\n" + [m.table.columns, ...m.table.rows].map(r => r.join("\t")).join("\n") : "")); note("Copied"); break;
        case "read": W.say(m.text, m.lang || "en"); break;
        case "report": { const i = S.messages.indexOf(m); global.TriplemAiReport.open({ source: "triplem_ai", content: m.text, prompt: S.messages.slice(0, i).reverse().find(x => x.role === "user")?.text || "", context: { model: m.model || "", surface: "jarvis", message_at: m.at }, onReported: () => note("Thank you. The report was sent.") }); break; }
        case "teach-cancel": m.teach.state = "cancelled"; redraw(m); break;
        case "teach-save": await saveTeach(b.closest(".jv-teach"), m); break;
        default: await pageAct(act, arg, b);
      }
    } catch (x) { note(C.errorText(x), true); }
  }
  async function saveTeach(box, m) {
    const f = n => box.querySelector(`[name="${n}"]`), entry = { ...m.teach.entry, title: f("title").value, kind: f("kind").value, module: f("module").value, body: f("body").value, keywords: f("keywords").value, always_on: f("always_on").checked, accept_similar: !!f("accept_similar")?.checked };
    const r = await C.rpc("app_jarvis_admin_knowledge", { p_action: "save", p_id: null, p_entry: entry, p_version: null }); m.teach.entry = entry; document.activeElement?.blur?.();
    if (r.ok) { m.teach.state = "saved"; note("JARVIS has learned this."); } else { m.teach.similar = r.similar || []; } redraw(m);
  }
  function changed(e) { const p = e.target; if (p.dataset.pref) savePref(p); if (p.matches('[data-jv="file"]')) addFiles(p); }
  document.addEventListener("input", e => { if (e.target.matches?.('#jarvisPanel [data-jv="phrase"]')) e.target.closest(".jv-card").querySelector('[data-act="confirm"]').disabled = e.target.value.trim().toUpperCase() !== "DELETE"; });
  function submit(e) { e.preventDefault(); if (e.target.matches(".jv-form")) return send(); if (e.target.matches("[data-form]")) FORMS[e.target.dataset.form](e.target).catch(x => note(C.errorText(x), true)); }

  // ---- pages ------------------------------------------------------------------------------------------------------------------
  const empty = t => `<p class="jv-muted">${esc(t)}</p>`; let historyQuery = "", memoryRows = [];
  const PAGES = {
    async history(p) {
      const r = await C.rpc("app_jarvis_chats", { p_search: historyQuery || null, p_limit: 60 });
      p.innerHTML = `<form data-form="history" class="jv-search"><input type="search" name="q" value="${esc(historyQuery)}" placeholder="Search conversations" aria-label="Search conversations"><button class="jv-btn">Search</button></form><ul class="jv-rows">${r.rows.map(x => `<li><button type="button" class="jv-row" data-act="chat-open:${x.id}"><strong dir="auto">${esc(x.title)}</strong><small>${esc(dateTime(x.at))}</small></button><button type="button" class="jv-ic is-small" data-act="chat-rename:${x.id}" data-title="${esc(x.title)}" aria-label="Rename" title="Rename">${ic("pen")}</button><button type="button" class="jv-ic is-small" data-act="chat-delete:${x.id}" aria-label="Delete" title="Delete">${ic("trash")}</button></li>`).join("")}</ul>${r.rows.length ? `<button type="button" class="jv-btn is-danger" data-act="chat-clear">Delete all conversations</button>` : empty(historyQuery ? "Nothing found." : "No conversations yet.")}<p class="jv-muted">Conversations are kept for ${C.cfg().keep_conversations_days || 180} days.</p>`;
    },
    async memory(p) {
      memoryRows = (await C.rpc("app_jarvis_memory", { p_action: "list" })).rows; const off = C.prefs().memory === "false";
      p.innerHTML = `<p class="jv-muted">Only you can see this. JARVIS uses it in your own conversations.</p><label class="jv-check"><input type="checkbox" data-pref="memory"${off ? "" : " checked"}> Use my memory in answers</label><form data-form="memory" class="jv-search"><input name="body" maxlength="600" placeholder="Something JARVIS should remember" aria-label="New memory" dir="auto"><button class="jv-btn is-primary">Add</button></form>${memoryRows.length > 6 ? `<input type="search" class="jv-filter" placeholder="Search memory" aria-label="Search memory" data-act="noop" data-filter>` : ""}<ul class="jv-rows">${memoryRows.map(x => `<li data-text="${esc(x.body.toLowerCase())}"><span class="jv-row"><span dir="auto">${esc(x.body)}</span><small>${esc(dateTime(x.at))}</small></span><button type="button" class="jv-ic is-small" data-act="memory-edit:${x.id}" aria-label="Edit" title="Edit">${ic("pen")}</button><button type="button" class="jv-ic is-small" data-act="memory-delete:${x.id}" aria-label="Delete" title="Delete">${ic("trash")}</button></li>`).join("")}</ul>${memoryRows.length ? `<div class="jv-actions"><button type="button" class="jv-btn" data-act="memory-export">Export</button><button type="button" class="jv-btn is-danger" data-act="memory-clear">Delete everything</button></div>` : empty("Nothing saved yet. You can also say: remember that I prefer short summaries.")}`;
      p.querySelector("[data-filter]")?.addEventListener("input", e => p.querySelectorAll("li").forEach(li => { li.hidden = !li.dataset.text.includes(e.target.value.toLowerCase()); }));
    },
    async documents(p) {
      const r = await C.rpc("app_jarvis_documents", { p_scope: "private" });
      p.innerHTML = `<p class="jv-muted">Add a PDF, Word, Excel, CSV or text file. The text is read in your browser and saved for you only. The file itself is not uploaded. Then ask, for example: what does the contract say about payment?</p><label class="jv-btn is-primary jv-file">${ic("plus")} Add file<input type="file" data-jv="file" multiple accept=".pdf,.docx,.xlsx,.csv,.tsv,.txt,.md"></label><ul class="jv-rows">${r.rows.map(x => `<li><span class="jv-row"><strong dir="auto">${esc(x.name)}</strong><small>${Number(x.chars).toLocaleString("en-US")} characters, ${esc(dateTime(x.at))}</small></span><button type="button" class="jv-btn is-small" data-act="doc-toggle:${x.id}">${x.active ? "On" : "Off"}</button><button type="button" class="jv-ic is-small" data-act="doc-delete:${x.id}" aria-label="Delete" title="Delete">${ic("trash")}</button></li>`).join("")}</ul>${r.rows.length ? "" : empty("No documents yet.")}`;
    },
    async tasks(p) {
      const r = await C.rpc("app_jarvis_my_tasks", { p_only_changes: false, p_limit: 60, p_before: null }), ST = { done: "Done", failed: "Failed", cancelled: "Cancelled", expired: "Expired", waiting: "Waiting for you", confirmed: "Confirmed", running: "Running" };
      p.innerHTML = `<p class="jv-muted">Everything JARVIS did for you. Changes are marked.</p><ul class="jv-rows">${r.rows.map(x => `<li class="is-${esc(x.status)}"><span class="jv-row"><strong dir="auto">${x.risk >= 2 ? ic("pen-to-square") + " " : ""}${esc(x.risk >= 2 ? x.summary || x.title : x.title)}</strong><small>${esc(dateTime(x.at || x.created_at))}${x.error ? `. ${esc(x.error)}` : ""}</small></span><span class="jv-tag is-${esc(x.status)}">${esc(ST[x.status] || x.status)}</span></li>`).join("")}</ul>${r.rows.length ? "" : empty("Nothing yet.")}`;
    },
    async settings(p) {
      const P = C.prefs(), c = C.cfg(), info = C.engine.info?.voice, voices = info?.voices || [], mics = C.can("voice") ? await W.devices().catch(() => []) : [], sel = (k, list, v) => `<select data-pref="${k}">${list.map(([a, l]) => `<option value="${esc(a)}"${String(v) === a ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>`, chk = (k, l, on, dis) => `<label class="jv-check"><input type="checkbox" data-pref="${k}"${on ? " checked" : ""}${dis ? " disabled" : ""}> ${l}</label>`;
      const vl = l => [["", "Standard"], ...voices.filter(v => v.lang === l).map(v => [v.id, v.label || v.name || v.id])], items = P.brief_items?.length ? P.brief_items : C.BRIEF, BL = { spending: "Spending this month", unusual: "Unusual spending", overdue: "Overdue installments", upcoming: "Payments in the next 7 days", loans: "Money owed to me", low_stock: "Low stock", reminders: "Reminders", notifications: "Unread notifications" };
      p.innerHTML = `<h3>Answers</h3><label>Language${sel("language", [["auto", "Same as my question"], ["en", "English"], ["ur", "اردو"], ["ar", "العربية"]], P.language || "auto")}</label><label>Length${sel("length", [["short", "Short"], ["balanced", "Balanced"], ["detailed", "Detailed"]], P.length || c.length)}</label>
        ${C.can("voice") && c.voice_enabled !== false ? `<h3>Voice</h3>${voices.length ? `<label>English voice${sel("voice_en", vl("en"), P.voice_en || "")}</label>${vl("ur").length > 1 ? `<label>Urdu voice${sel("voice_ur", vl("ur"), P.voice_ur || "")}</label>` : ""}${vl("ar").length > 1 ? `<label>Arabic voice${sel("voice_ar", vl("ar"), P.voice_ar || "")}</label>` : ""}` : `<p class="jv-muted">The voices appear here when the JARVIS Engine is connected.</p>`}<label>Speed <input type="range" min="0.6" max="1.6" step="0.05" value="${esc(P.speed || c.voice_speed || 1)}" data-pref="speed"></label><button type="button" class="jv-btn" data-act="voice-test">Listen to an example</button>${mics.some(m => m.label) ? `<label>Microphone${sel("mic", [["", "Standard"], ...mics.filter(m => m.deviceId !== "default").map(m => [m.deviceId.slice(0, 120), m.label || "Microphone"])], P.mic || "")}</label>` : ""}${chk("autoplay", "Read typed answers aloud", P.autoplay === "true")}${chk("wake_word", "Wait for “Hey Jarvis” after an answer", P.wake_word === "true", c.wake_word_allowed === false)}<p class="jv-muted">With this on, the microphone stays open until you end the voice conversation. The word is recognised on your computer only.</p>${chk("browser_voice", "Use the browser's speech service when the engine is not connected", P.browser_voice === "true")}<p class="jv-muted">Chrome and Edge send your voice to Google or Microsoft for this. Leave it off for full privacy.</p>` : ""}
        ${C.can("proactive") && c.proactive_allowed !== false ? `<h3>Daily overview</h3>${chk("brief", "Show it when I open JARVIS", P.brief !== "false")}<div class="jv-checks">${C.BRIEF.map(k => `<label class="jv-check"><input type="checkbox" data-pref="brief_items" value="${k}"${items.includes(k) ? " checked" : ""}> ${BL[k]}</label>`).join("")}</div>` : ""}`;
    },
    async status(p) {
      const e = C.engine, i = e.info, sys = i?.system, ok = (b, t, f) => `<li class="${b ? "is-ok" : "is-no"}">${ic(b ? "circle-check" : "circle-minus")} ${esc(b ? t : f)}</li>`, paired = S.status?.paired, busy = e.state === "checking";
      p.innerHTML = `<ul class="jv-checklist">${ok(navigator.onLine !== false, "Connected to Triplem VIP", "Offline")}${ok(true, `${(S.status.tools || []).length} functions allowed for you`, "")}</ul>
        <h3>JARVIS Engine</h3><div class="jv-report" role="status">${paired ? C.engineHtml() : `<p class="jv-muted">The JARVIS Engine is not set up yet. ${S.status?.main_admin ? "Open the Control Center, then Engine, to pair it." : "The Main Admin sets it up."} Without it JARVIS still answers questions about your records and prepares changes.</p>`}</div>
        ${sys ? `<p class="jv-muted">Processor ${Math.round(sys.cpu_percent)} percent, ${sys.ram_free_gb} of ${sys.ram_total_gb} GB memory free, engine uses ${sys.engine_mb} MB.</p>` : ""}
        ${paired ? `<div class="jv-actions"><button type="button" class="jv-btn is-primary" data-act="engine-check"${busy ? " disabled" : ""}>${busy ? "Checking…" : C.deviceFlag() ? "Check again" : "Use the engine on this computer"}</button>${C.deviceFlag() ? `<button type="button" class="jv-btn" data-act="engine-off">Do not use it here</button>` : ""}</div><p class="jv-muted">The browser may ask once whether Triplem VIP may connect to this computer. Without the engine JARVIS still answers questions about your records and prepares changes. Voice and open questions need it.</p>` : ""}
        <p class="jv-muted">Session: ${S.messages.filter(m => m.role === "user").length} questions${W.V.voiceMs ? `, last spoken reply after ${(W.V.voiceMs / 1000).toFixed(1)} s` : ""}.</p>`;
    }
  };
  const FORMS = {
    async history(f) { historyQuery = f.q.value.trim(); show("history"); },
    async memory(f) { if (!f.body.value.trim()) return; await C.rpc("app_jarvis_memory", { p_action: "save", p_body: f.body.value }); show("memory"); }
  };
  const ask = (t, title) => typeof appConfirmDelete === "function" ? appConfirmDelete(t, { title, confirmLabel: "Delete" }) : Promise.resolve(confirm(t));
  async function pageAct(act, arg, b) {
    switch (act) {
      case "chat-open": await C.openChat(arg); show("chat"); break;
      case "chat-rename": { const t = prompt("Name of the conversation", b.dataset.title); if (t) { await C.rpc("app_jarvis_chat_edit", { p_conversation: arg, p_action: "rename", p_title: t }); show("history"); } break; }
      case "chat-delete": if (await ask("Delete this conversation?", "Delete conversation?")) { await C.rpc("app_jarvis_chat_edit", { p_conversation: arg, p_action: "delete" }); if (S.conversation === arg) C.newChat(); show("history"); } break;
      case "chat-clear": if (await ask("Delete all your conversations with JARVIS? This cannot be undone.", "Delete all conversations?")) { await C.rpc("app_jarvis_chat_edit", { p_conversation: null, p_action: "delete_all" }); C.newChat(); show("history"); } break;
      case "memory-edit": { const r = memoryRows.find(x => x.id === arg), t = prompt("Change the memory", r.body); if (t && t !== r.body) { await C.rpc("app_jarvis_memory", { p_action: "save", p_id: arg, p_body: t }); show("memory"); } break; }
      case "memory-delete": await C.rpc("app_jarvis_memory", { p_action: "delete", p_id: arg }); show("memory"); break;
      case "memory-clear": if (await ask("Delete everything JARVIS remembers about you? This cannot be undone.", "Delete memory?")) { await C.rpc("app_jarvis_memory", { p_action: "clear" }); show("memory"); } break;
      case "memory-export": { const u = URL.createObjectURL(new Blob([JSON.stringify(memoryRows.map(({ kind, body, at }) => ({ kind, body, at })), null, 2)], { type: "application/json" })), a = document.createElement("a"); a.href = u; a.download = "JARVIS memory.json"; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); break; }
      case "doc-toggle": await C.rpc("app_jarvis_document_edit", { p_id: arg, p_action: "toggle" }); show("documents"); break;
      case "doc-delete": if (await ask("Delete this document from JARVIS?", "Delete document?")) { await C.rpc("app_jarvis_document_edit", { p_id: arg, p_action: "delete" }); show("documents"); } break;
      case "voice-test": { const l = C.langFor(document.documentElement.lang === "ur" || document.documentElement.lang === "ar" ? document.documentElement.lang : "en"); if (!W.available()) return engineHelp(S.status.paired); W.say({ en: "Good afternoon. Your spending this month is AED 2,340, about 200 less than last month.", ur: "السلام علیکم۔ اس مہینے کا خرچ AED 2340 ہے۔", ar: "مرحباً. مصروفاتك هذا الشهر AED 2340." }[l], l); break; }
      case "engine-check": await C.checkEngine({ user: true }); if (isOpen() && view === "status") show("status"); break;
      case "engine-off": C.deviceFlag(false); W.stop(); await C.checkEngine(); show("status"); break;
    }
  }
  async function savePref(p) {
    try { const k = p.dataset.pref; let v = p.type === "checkbox" ? String(p.checked) : p.value; if (k === "brief_items") v = [...root.querySelectorAll('[data-pref="brief_items"]:checked')].map(x => x.value); await C.savePrefs({ [k]: v }); note("Saved"); } catch (e) { note(C.errorText(e), true); }
  }
  async function addFiles(input) {
    for (const f of input.files) { try { note(`Reading ${f.name}`); const text = await A.documentText(f), parts = A.chunks(text); await C.rpc("app_jarvis_document_add", { p_name: f.name, p_mime: f.type, p_scope: "private", p_chunks: parts, p_module: null }); note(`${f.name} was added`); } catch (e) { note(`${f.name}: ${C.errorText(e)}`, true); } } show("documents");
  }

  C.on("message", put); C.on("update", redraw); C.on("reset", () => { if (isOpen()) show("chat"); }); C.on("state", () => { state(); voice(W.V); }); C.on("engine", () => { state(); if (isOpen() && view === "status") show("status"); }); C.on("status", state); C.on("voice", voice);
  C.on("done", state); C.on("transcript", t => { if (root && W.V.status !== "speaking") $(".jv-voice-text").textContent = t; }); C.on("wake", () => { if (!isOpen()) open(); });
  C.on("opened", () => { if (matchMedia("(max-width:720px)").matches) close(); });
  global.addEventListener("online", state); global.addEventListener("offline", state);
  global.TriplemJarvisUI = { open, close, isOpen, show, note, esc, ic, tableHtml };
})(window);
