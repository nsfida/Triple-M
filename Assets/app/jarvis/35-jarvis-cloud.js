/* Triplem VIP · Triplem's Jarvis, connection to the cloud agent (2026-12-25)
 *
 * Sends a request to the Edge Function triplem-jarvis and follows its live events: text, steps, tables,
 * reports, message drafts and changes that need a confirmation. API keys are never in this page.
 * - Functions that only the open app can run (accounting report, opening a section) run here with the
 *   session of the person; the result goes back to the agent.
 * - A change waits for the person. "Yes" confirms exactly the stored values with a one-time code; the
 *   agent hears the outcome from the database, not from this page.
 */
(function (global) {
  "use strict";
  const C = global.TriplemJarvisCore, B = global.TriplemJarvisBrain, A = global.TriplemJarvisActions, S = C.S;
  const NAME = { anthropic: "Claude", openai: "OpenAI", gemini: "Google Gemini", nvidia: "NVIDIA NIM" };
  const FULL = { anthropic: "Anthropic Claude", openai: "OpenAI (ChatGPT models)", gemini: "Google Gemini", nvidia: "NVIDIA NIM" };
  const tz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (_) { return "Asia/Dubai"; } };
  let live = null;                                                                  // the stream that is running

  function target() {
    const cfg = getSupabaseConfig(), token = typeof state !== "undefined" ? state.sessionToken : ""; if (!cfg?.supabaseUrl || !token) throw new Error("Please sign in again.");
    return { url: `${String(cfg.supabaseUrl).replace(/\/$/, "")}/functions/v1/triplem-jarvis`, headers: { apikey: cfg.supabaseKey, Authorization: `Bearer ${cfg.supabaseKey}`, "X-Session-Token": token } };
  }
  const MISSING = "The cloud service of Triplem's Jarvis does not answer. The Main Admin must deploy the function triplem-jarvis.";
  // Normally the cloud service runs near the person. If a provider refuses that place, it runs in Mumbai from then on.
  const PLACE = "ap-south-1", place = () => { try { return localStorage.getItem("jarvis-place") || ""; } catch (_) { return ""; } };
  const move = from => { if (place() || from === PLACE) return false; try { localStorage.setItem("jarvis-place", PLACE); } catch (_) { return false; } return true; };
  async function post(body, { signal, query = "", type } = {}) {
    const t = target(), at = place(); let r; if (at) query += `${query ? "&" : "?"}forceFunctionRegion=${at}`;
    try { r = await fetch(t.url + query, { method: "POST", headers: { ...t.headers, "Content-Type": type || "application/json" }, body: type ? body : JSON.stringify(body), signal, cache: "no-store" }); }
    catch (e) { if (e.name === "AbortError") throw e; throw new Error(navigator.onLine === false ? "You are offline." : MISSING); }
    if (!r.ok) { const j = await r.json().catch(() => ({})); if (r.status === 404 && !j.error) throw new Error(MISSING); throw Object.assign(new Error(String(j.error || j.message || `Error ${r.status}`)), { code: j.code, info: j.info, region: j.region }); }
    return r;
  }
  const call = async (action, data = {}, opt) => { try { return await (await post({ action, ...data }, opt)).json(); } catch (e) { if (e.code === "region" && move(e.region)) return await (await post({ action, ...data }, opt)).json(); throw e; } };
  /** Sound to text and text to sound. If the provider refuses the place of the server, once more from the other place. */
  const voice = async (body, opt) => { try { return await post(body, opt); } catch (e) { if (e.code === "region" && move(e.region)) return post(body, opt); throw e; } };
  async function follow(body, signal, on) {
    const r = await post({ ...body, tz: tz(), store: C.store(), lang: document.documentElement.lang || "en" }, { signal }), reader = r.body.getReader(), dec = new TextDecoder(); let buf = "", end = null;
    for (;;) { const { done, value } = await reader.read(); if (value) buf += dec.decode(value, { stream: true }); let i; while ((i = buf.indexOf("\n\n")) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 2); if (l.startsWith("data: ")) { const ev = JSON.parse(l.slice(6)); if (ev.e === "error" && ev.code === "region" && move(ev.region)) { reader.cancel().catch(() => {}); return follow(body, signal, on); } if (["done", "waiting", "continue", "error"].includes(ev.e)) end = ev; on(ev); } } if (done) break; }
    return end || { e: "error", code: "network", message: "The connection was interrupted before the answer was complete." };
  }

  // ---- one request -------------------------------------------------------------------------------------------------
  const STATE = { understanding: "understanding", thinking: "thinking", planning: "planning", executing: "working" };
  function view(turn) {      // the message that fills while the agent works
    const m = turn.answer || C.message("assistant", "", { lang: turn.lang, pending: true, ai: true, steps: [], tables: [], cards: [] }); turn.answer = m; let buf = "", part = 0;
    const speakRest = last => { const r = B.sentences(buf, part === 0, last); buf = r.rest; for (const s of r.sentences) C.emit("speak", { turn: turn.id, text: s.replace(/[*_#`|>]+/g, " ").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1"), lang: turn.lang, part: part++ }); };
    return {
      m, client: [], cards: [],
      on(ev) {
        switch (ev.e) {
          case "run": m.run = ev.id; break;
          case "model": Object.assign(m, { model: ev.label, provider: ev.provider, mode: ev.mode, why: ev.why }); break;
          case "state": C.setState(STATE[ev.s] || "thinking"); break;
          case "text": if (!turn.first) turn.first = performance.now() - turn.began; m.text += ev.d; m.pending = false; buf += ev.d; if (!/^\s*\|/m.test(buf)) speakRest(false); else buf = ""; break;
          case "break": m.text = m.text.trimEnd() + "\n\n"; speakRest(true); break;
          case "step": { const i = m.steps.findIndex(s => s.id === ev.step.id); if (i < 0) m.steps.push(ev.step); else m.steps[i] = ev.step; C.emit("steps", { steps: m.steps, m }); break; }
          case "data": table(m, ev); break;
          case "client": this.client.push(ev); break;
          case "approval": { const c = { ...ev.card, call: ev.call, cloud: true, state: "waiting", until: Date.now() + ev.card.expires_in * 1000, turn, message: m }; m.cards.push(c); this.cards.push(c); m.pending = false; break; }
          case "prepared": m.cards.push({ ...ev.card, cloud: true, state: "prepared", turn, message: m }); m.pending = false; break;
          case "report": (m.reports ||= []).push({ title: ev.title, text: ev.text, tables: ev.tables }); break;
          case "drafts": (m.drafts ||= []).push(...ev.list); break;
          case "memory": m.memory = ev.text; break;
          case "notice": m.note = ev.text; break;
          case "skill": m.skill = ev.name; break;
          case "background": (m.background ||= []).push({ run: ev.run, title: ev.title }); if (ev.start) call("background_start", { run: ev.run }).catch(() => {}); C.emit("board"); break;
          case "done": speakRest(true); Object.assign(m, { text: ev.text, sources: (ev.sources || []).map(s => ({ ...s, kind: s.url ? "web" : "document" })), usage: ev.usage, check: ev.check, pending: false }); if (!S.conversation || S.conversation !== ev.conversation) { S.conversation = ev.conversation; C.emit("conversation", ev.conversation); } break;
          case "error": m.pending = false; m.failed = true; m.setup = ev.code === "setup"; if (ev.code === "stopped") { if (!m.text) m.text = "(stopped)"; m.failed = false; } else m.text = (m.text ? m.text.trimEnd() + "\n\n" : "") + ev.message; break;
        }
        C.update(m);
      }
    };
  }
  function table(m, ev) {
    let t = null; if (ev.tool === "table") t = { title: ev.data.title, columns: ev.data.columns, rows: ev.data.rows.map(r => r.map(v => typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v) && v.length < 16 ? Number(v) : v)) };
    else { try { const o = C.composeTool(ev.tool, ev.args || {}, ev.data, "en"); if (o?.table?.rows?.length) t = { title: C.toolOf(ev.tool)?.title || "", ...o.table }; } catch (_) { /* no table for this result */ } }
    if (t && !m.tables.some(x => JSON.stringify(x.rows) === JSON.stringify(t.rows)) && m.tables.length < 8) { m.tables.push(t); S.lastTable = { table: t, title: t.title || "Report" }; }
  }

  async function run(turn, extra = {}) {
    S.pending = null; const v = view(turn); C.setState("understanding"); live = { turn, v };
    const body = { action: "chat", text: turn.user.text, conversation: S.conversation, ...(extra.files ? { files: extra.files } : {}), ...(extra.tables ? { tables: extra.tables } : {}), ...(extra.texts ? { texts: extra.texts } : {}), ...(extra.documents ? { documents: extra.documents } : {}), ...(extra.skill ? { skill: extra.skill } : {}), ...(extra.model ? { model: extra.model, provider: extra.provider } : {}), screen: typeof state !== "undefined" ? state.activeTab || "" : "" };
    turn.saved = true; await drive(turn, v, body);
  }
  /** Follows one request to its end, or to the point where the person has to decide. */
  async function drive(turn, v, body) {
    for (;;) {
      v.client = []; v.cards = []; let end; try { end = await follow(body, turn.signal, ev => v.on(ev)); } catch (e) { if (e.name === "AbortError") throw e; end = { e: "error", code: e.code, message: C.errorText(e) }; v.on(end); }
      if (turn.signal.aborted) throw new DOMException("Stopped", "AbortError"); if (end.e === "done" || end.e === "error") { live = null; if (end.code === "setup" || end.code === "bad_key") C.refreshStatus().catch(() => {}); if (v.m.check?.unproven?.length) v.m.note = [v.m.note, `Please check: ${v.m.check.unproven.join(", ")} ${v.m.check.unproven.length === 1 ? "was" : "were"} not found in your records.`].filter(Boolean).join(" "); C.update(v.m); return; }
      const results = {}; if (end.e === "waiting") {
        await Promise.all(v.client.map(async c => { try { results[c.call] = { data: await clientTool(c) }; } catch (e) { results[c.call] = { error: C.errorText(e) }; } }));
        const auto = v.cards.filter(c => c.auto); for (const c of auto) await carryOut(c);
        const ask = v.cards.filter(c => c.state === "waiting"); if (ask.length) { v.m.resume = { run: end.run, results }; S.approvals = ask; S.pending = { kind: "confirm", card: ask[0] }; live = null; C.setState("approval"); C.update(v.m); speakCard(turn, ask); C.emit("board"); return; }
      }
      body = { action: "resume", run: end.run, results };
    }
  }
  async function clientTool(c) {
    try { let data = null; if (c.tool === "open_section") { A.openSection(c.args.section); data = `${A.sectionName(c.args.section)} is open.`; C.emit("opened", c.args.section); } else data = await A.appRead(c.tool, c.args); await C.rpc("app_jarvis_task_finish", { p_task: c.task, p_ok: true }); if (live?.v && c.tool !== "open_section") table(live.v.m, { tool: c.tool, args: c.args, data }); return data; }
    catch (e) { await C.rpc("app_jarvis_task_finish", { p_task: c.task, p_ok: false, p_error: C.errorText(e).slice(0, 280) }).catch(() => {}); throw e; }
  }
  function speakCard(turn, cards) { const c = cards[0], L = turn.lang, brief = c.lines.slice(0, 5).map(l => l[1]).join(", ").slice(0, 300); C.emit("speak", { turn: turn.id + "c", lang: L, final: true, text: cards.length > 1 ? C.T(L, `${cards.length} changes are ready. Please check them on the screen.`, `${cards.length} تبدیلیاں تیار ہیں۔ براہ کرم اسکرین پر چیک کریں۔`, `${cards.length} تغييرات جاهزة. يرجى مراجعتها على الشاشة.`) : c.phrase ? C.T(L, `${c.title}: ${brief}. Please type DELETE on the screen to confirm.`, `${brief}۔ تصدیق کے لیے اسکرین پر DELETE لکھیں۔`, `${brief}. اكتب DELETE على الشاشة للتأكيد.`) : C.T(L, `${c.title}: ${brief}. Shall I do it?`, `${brief}۔ کیا میں یہ کر دوں؟`, `${brief}. هل أنفذ ذلك؟`) }); }

  // ---- decisions ----------------------------------------------------------------------------------------------------------
  async function carryOut(card, phrase = null) {
    card.state = "saving"; C.update(card.message); let task = null;
    try {
      A.ready(); const r = await C.rpc("app_jarvis_action_confirm", { p_task: card.task, p_code: card.code, p_phrase: phrase }); if (!r?.ok) throw new Error(r?.error || "The change was not saved."); let done = r; task = r;
      if (r.run === "app") {
        let saved; try { saved = await A.perform(r.tool, r.task, r.args); } catch (e) { await C.rpc("app_jarvis_task_finish", { p_task: r.task, p_ok: false, p_error: C.errorText(e).slice(0, 280) }).catch(() => {}); throw e; }
        done = await C.rpc("app_jarvis_task_finish", { p_task: r.task, p_ok: true, p_record: saved.record, p_group: saved.group }); if (!done?.ok) throw new Error(done?.error || "The saved record could not be confirmed in the database."); card.group = saved.group;
      } else if (r.run === "cloud") { done = await call("action_run", { task: r.task }); if (!done?.ok) throw new Error(done?.error || "The service did not confirm it."); }
      else { if (r.tool === "delete_expense") A.forget([r.record_id]); A.refresh(r.tool === "add_reminder" ? "notes" : r.tool.includes("expense") ? "expenses" : "inventory"); }
      card.state = "done"; card.record = done.record_id || r.record_id; C.emit("saved", card);
    } catch (e) { card.state = "failed"; card.error = C.errorText(e); }
    C.update(card.message); return card.state === "done";
  }
  /** Yes or no to one card. When every card of the answer is decided, the agent continues with the outcome. */
  async function decide(card, yes, { phrase = null, silent = false } = {}) {
    if (card.state !== "waiting") return; const m = card.message, open = () => m.cards.filter(c => c.state === "waiting" || c.state === "saving");
    if (Date.now() > card.until) card.state = "expired"; else if (yes) { C.setState("working"); await carryOut(card, phrase); } else { card.state = "cancelled"; C.rpc("app_jarvis_task_cancel", { p_task: card.task }).catch(() => {}); C.update(m); }
    if (silent) { for (const c of open()) { c.state = "cancelled"; C.rpc("app_jarvis_task_cancel", { p_task: c.task }).catch(() => {}); } keep(m); }
    const left = open(); S.approvals = left; S.pending = left[0] ? { kind: "confirm", card: left[0] } : null; C.emit("board"); if (left.length) { C.setState("approval"); return; } if (silent || !m.resume) { C.update(m); if (!S.turn) C.setState("idle"); return; }
    const r = m.resume; m.resume = null; const ctl = new AbortController(), turn = { ...card.turn, ctl, signal: ctl.signal, answer: m, began: performance.now(), saved: true }; S.turn = turn; const v = view(turn); live = { turn, v }; if (m.text) m.text = m.text.trimEnd() + "\n\n"; C.setState("thinking");
    try { await drive(turn, v, { action: "resume", run: r.run, results: r.results }); } catch (e) { m.pending = false; if (e.name !== "AbortError") { m.failed = true; m.text += C.errorText(e); } C.update(m); }
    finally { if (S.turn === turn) { S.turn = null; if (S.state !== "approval") C.setState("idle"); } C.emit("done", turn); }
  }
  /** The person went on without answering: the conversation keeps what was said. */
  function keep(m) { m.resume = null; const i = S.messages.indexOf(m), u = [...S.messages.slice(0, i)].reverse().find(x => x.role === "user"); if (u) C.rpc("app_jarvis_chat_save", { p_conversation: S.conversation, p_messages: [{ role: "user", body: u.text }, { role: "assistant", body: (m.text || "A change was prepared.") + "\n\n(The change was not confirmed. Nothing was saved.)" }], p_title: S.conversation ? null : u.text.slice(0, 80), p_metrics: null }).then(r => { if (r?.conversation && !S.conversation) S.conversation = r.conversation; }).catch(() => {}); }
  function stop() { const l = live; live = null; if (S.approvals.length) { const c = S.approvals[0]; S.approvals = []; decide(c, false, { silent: true }); } if (l?.v?.m?.pending) { l.v.m.pending = false; if (!l.v.m.text) l.v.m.text = "(stopped)"; C.update(l.v.m); } }

  // ---- files of a message ------------------------------------------------------------------------------------------------------
  const base64 = buf => { const b = new Uint8Array(buf); let s = ""; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); };
  async function picture(file) {
    const small = C.prefs().provider === "nvidia" ? 128000 : 0, img = await createImageBitmap(file), f = Math.min(1, (small ? 1280 : 1800) / Math.max(img.width, img.height)), c = document.createElement("canvas"); c.width = Math.round(img.width * f); c.height = Math.round(img.height * f); const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    let blob = await new Promise(ok => c.toBlob(ok, "image/jpeg", 0.86)); for (let q = 0.7; small && blob.size > small && q > 0.15; q -= 0.15) blob = await new Promise(ok => c.toBlob(ok, "image/jpeg", q));      // NVIDIA takes pictures inside a message only up to 180 kB
    return { kind: "image", name: file.name, mime: "image/jpeg", data: base64(await blob.arrayBuffer()) };
  }
  /** Prepares one file: pictures and scanned PDF for the model, tables for exact calculation, text as text. */
  async function readFile(file) {
    const n = file.name.toLowerCase(), head = new Uint8Array(await file.slice(0, 8).arrayBuffer()), is = (...b) => b.every((x, i) => head[i] === x), zip = is(0x50, 0x4b), pdf = is(0x25, 0x50, 0x44, 0x46);
    if (file.size > 20 * 1024 * 1024) throw new Error("The file is larger than 20 MB."); if (/\.(exe|js|bat|cmd|ps1|msi|dll|sh|html?|svg)$/.test(n)) throw new Error("This file type is not accepted.");
    if (/\.(png|jpe?g|webp|gif)$/.test(n)) { if (!(is(0x89, 0x50) || is(0xff, 0xd8) || is(0x52, 0x49) || is(0x47, 0x49))) throw new Error("This is not a real picture file."); return { label: file.name, icon: "image", file: await picture(file) }; }
    if (/\.(xlsx|csv|tsv)$/.test(n)) {
      if (/\.xlsx$/.test(n) && !zip) throw new Error("This is not a real Excel file."); if (!C.can("documents")) throw new Error("Files are not allowed for your account."); const sheets = await A.readTables(file); if (!sheets.length) throw new Error("No table was found in this file."); const tables = [];
      for (const s of sheets.slice(0, 5)) { const r = await C.rpc("app_jarvis_table", { p_action: "add", p_name: sheets.length > 1 ? `${file.name}, ${s.name}` : file.name, p_columns: s.columns, p_rows: s.rows }); tables.push({ id: r.id, name: sheets.length > 1 ? `${file.name}, ${s.name}` : file.name, rows: r.row_count, columns: s.columns }); } return { label: `${file.name} (${tables.reduce((a, t) => a + t.rows, 0).toLocaleString("en-US")} rows)`, icon: "table", tables };
    }
    if (/\.pdf$/.test(n)) { if (!pdf) throw new Error("This is not a real PDF file."); let text = ""; try { text = await A.documentText(file); } catch (e) { if (!/only pictures/.test(C.errorText(e))) throw e; } if (text) return { label: file.name, icon: "file-pdf", text: { name: file.name, text: text.slice(0, 120000) }, raw: text, mime: file.type }; if (file.size > 9 * 1024 * 1024) throw new Error("This scanned PDF is larger than 9 MB."); return { label: file.name, icon: "file-pdf", file: { kind: "pdf", name: file.name, mime: "application/pdf", data: base64(await file.arrayBuffer()) } }; }
    if (/\.(docx|txt|md|json|log)$/.test(n)) { if (/\.docx$/.test(n) && !zip) throw new Error("This is not a real Word file."); const text = await A.documentText(file); return { label: file.name, icon: "file-lines", text: { name: file.name, text: text.slice(0, 120000) }, raw: text, mime: file.type }; }
    throw new Error("Pictures, PDF, Word, Excel, CSV and text files can be read.");
  }

  global.TriplemJarvisCloud = { run, decide, stop, call, post, voice, readFile, NAME, FULL };
})(window);
