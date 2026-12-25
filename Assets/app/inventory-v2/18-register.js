/* Triplem VIP Inventory 2.0 - cash register: opening, cash in and out, handover, closing, X and Z reports.
 *
 * A register session belongs to one register and one cashier. Its figures are calculated by the server from the sales and
 * payments made in it. Closing counts the drawer, stores the difference and the Z report; a closed session never changes.
 * Opening, cash movements and closing also work offline and are sent with the sales, in the same order.
 */
(function () {
  "use strict";
  const I = () => window.TriplemInv2, Shell = () => window.TriplemInventoryV2Shell, Off = () => window.TriplemInv2Offline, Pr = () => window.TriplemInv2Print, Prn = () => window.TriplemInv2Printer;
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const KEY = "triplem-inv2-register-v1", r2 = v => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
  const me = () => String((typeof state !== "undefined" ? state : null)?.sessionUser?.id || ""), owner = () => { const u = (typeof state !== "undefined" ? state : null)?.sessionUser; return u ? (u.team_owner_id || u.id) : ""; };
  const MOVE = { cash_in: "Cash in", cash_out: "Cash out", expense: "Expense" };
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || "{}")[owner()] || null; } catch (_) { return null; } };
  const write = v => { try { const a = JSON.parse(localStorage.getItem(KEY) || "{}"); if (v) a[owner()] = v; else delete a[owner()]; localStorage.setItem(KEY, JSON.stringify(a)); } catch (_) {} };

  /** The open session of this till: {id, register, register_id, cashier_id, op?} or null. */
  function current() {
    const s = read(); if (!s) return null; const regs = I().boot()?.registers;
    if (!s.op && Array.isArray(regs)) { const r = regs.find(x => x.session?.id === s.id); if (!r) return Date.now() - (s.at || 0) < 20000 ? s : null; }
    return s;
  }
  const forget = () => write(null);
  async function refresh() { if (Off().online()) { try { I().boot().registers = await I().rpc("app_inv2_registers"); } catch (_) {} } return I().boot().registers || []; }
  const use = (s, extra = {}) => write({ id: s.id, register: s.register, register_id: s.register_id, cashier_id: s.cashier_id, opened_at: s.opened_at, opening_cash: s.opening_cash, at: Date.now(), ...extra });
  const changed = () => { window.TriplemInv2Pos?.paintHead?.(); if (Shell().current() === "register") Shell().show("register", { force: true }); };

  async function openDialog(after) {
    const regs = (await refresh()).filter(r => r.is_active), free = regs.filter(r => !r.session), mine = regs.filter(r => r.session?.cashier_id === me()), others = regs.filter(r => r.session && r.session.cashier_id !== me()), can = I().can("registers_manage");
    if (!regs.length) {
      if (!can) return Shell().toast("No cash register has been set up yet. Ask the business owner.");
      return registerDialog(null, () => openDialog(after));
    }
    I().dialog({ title: "Open the cash register", submitLabel: "Open register",
      body: `${mine.length ? `<div class="inv2-pick-list">${mine.map(r => `<button type="button" data-mine="${esc(r.id)}"><span><strong>${esc(r.name)}</strong><small>Already open by you since ${esc(I().dateTime(r.session.opened_at))}</small></span><span>Continue</span></button>`).join("")}</div>` : ""}
        ${others.length && can ? `<div class="inv2-pick-list">${others.map(r => `<button type="button" data-mine="${esc(r.id)}"><span><strong>${esc(r.name)}</strong><small>Opened by ${esc(r.session.cashier)}</small></span><span>Use here</span></button>`).join("")}</div>` : ""}
        ${free.length ? `<div class="inv2-form-grid"><label class="inv2-field">Register<select class="inv2-input" name="reg">${free.map(r => `<option value="${esc(r.id)}">${esc(r.name)} · ${esc(r.location)}</option>`).join("")}</select></label>
          <label class="inv2-field">Cash in the drawer now<input class="inv2-input" name="cash" type="number" min="0" step="0.01" inputmode="decimal" value="0" data-inv2-noscan></label><label class="inv2-field wide">Note<input class="inv2-input" name="note" maxlength="300" placeholder="Optional"></label></div>` : `<p class="inv2-note">Every register is open already.${others.length && !can ? ` ${esc(others.map(r => `${r.name}: ${r.session.cashier}`).join(", "))}.` : ""}</p>`}`,
      onOpen(f, d) { if (!free.length) f.querySelector("[data-submit]").remove(); f.querySelectorAll("[data-mine]").forEach(b => b.addEventListener("click", () => { const r = regs.find(x => x.id === b.dataset.mine); use({ ...r.session, register: r.name, register_id: r.id }); d.close(true); changed(); after?.(); })); setTimeout(() => f.cash?.select(), 60); },
      async onSubmit(f) {
        const r = free.find(x => x.id === f.reg.value), id = I().opId(), op = I().opId(), cash = r2(f.cash.value || 0), p = { id, register_id: r.id, opening_cash: cash, note: f.note.value.trim(), device_id: Off().device() };
        try { if (!Off().online()) throw Object.assign(new Error("offline"), { offline: true }); const s = await I().withApproval(g => I().rpc("app_inv2_register_open", { p_client_op_id: op, p: { ...p, approval: g.registers } })); use(s); }
        catch (e) { if (!Off().isNetworkError(e)) throw e; await Off().queueOp({ op, kind: "register_open", payload: { ...p, offline: true, opened_at: new Date().toISOString() }, summary: { text: r.name, total: cash } }); use({ id, register: r.name, register_id: r.id, cashier_id: me(), opened_at: new Date().toISOString(), opening_cash: cash }, { op }); }
        await refresh(); setTimeout(() => { changed(); after?.(); }, 20);
      } });
  }
  async function send(kind, fn, p, summary) {
    const s = current(), op = I().opId();
    try { if (!Off().online() || s?.op) throw Object.assign(new Error("offline"), { offline: true }); return await I().withApproval(g => I().rpc(fn, { p_client_op_id: op, p: { ...p, approval: g.registers_manage || g.registers } }), { subject: p.session_id }); }
    catch (e) { if (!Off().isNetworkError(e)) throw e; await Off().queueOp({ op, kind, payload: { ...p, offline: true }, dep: [s?.op], summary }); return null; }
  }
  function moveDialog(kind, sid, after) {
    I().dialog({ title: MOVE[kind], submitLabel: "Save", body: `<div class="inv2-form-grid"><label class="inv2-field">Amount<input class="inv2-input" name="amt" type="number" min="0.01" step="0.01" inputmode="decimal" data-inv2-noscan></label><label class="inv2-field wide">Reason *<input class="inv2-input" name="why" maxlength="300" placeholder="${kind === "expense" ? "e.g. Water for the shop" : kind === "cash_out" ? "e.g. Taken to the bank" : "e.g. Change from the safe"}"></label></div>
        <p class="inv2-note">${kind === "expense" ? "This only lowers the cash of the register. Record the expense in Expenses as well if it belongs in your books." : "Cash movements cannot be changed later; a mistake is corrected with a movement in the other direction."}</p>`,
      async onSubmit(f) { const a = r2(f.amt.value); if (!(a > 0)) throw new Error("Enter an amount."); if (!f.why.value.trim()) throw new Error("Give a reason."); const r = await send("register_move", "app_inv2_register_move", { session_id: sid, kind, amount: a, reason: f.why.value.trim() }, { text: `${MOVE[kind]} · ${f.why.value.trim()}`, total: a }); Shell().toast(r ? "Saved." : "Saved on this device."); if (kind !== "cash_in") Prn().openDrawer().catch(() => {}); setTimeout(() => after?.(r), 20); } });
  }

  const NOTES = { AED: [1000, 500, 200, 100, 50, 20, 10, 5, 1, 0.5, 0.25], SAR: [500, 200, 100, 50, 20, 10, 5, 2, 1, 0.5, 0.25], USD: [100, 50, 20, 10, 5, 1, 0.25, 0.1, 0.05, 0.01], EUR: [200, 100, 50, 20, 10, 5, 2, 1, 0.5, 0.2, 0.1, 0.05], PKR: [5000, 1000, 500, 100, 50, 20, 10, 5, 2, 1], INR: [500, 200, 100, 50, 20, 10, 5, 2, 1] };
  async function closeDialog(sid, after) {
    let x = null; try { x = await I().rpc("app_inv2_register_session", { p_id: sid }); } catch (e) { if (!Off().isNetworkError(e)) return Shell().toast(e.message); }
    const waiting = (await Off().queueAll()).filter(q => q.payload?.session_id === sid && q.kind !== "register_close"), blind = I().config("register", "blind_close", false) && !I().can("registers_manage"), notes = NOTES[I().currency()] || [1000, 500, 200, 100, 50, 20, 10, 5, 2, 1], team = await I().rpc("app_inv2_staff_list").catch(() => []);
    if (waiting.length && Off().online()) { await Off().syncAll(); try { x = await I().rpc("app_inv2_register_session", { p_id: sid }); } catch (_) {} }
    const exp = x ? Number(x.figures.expected) : null;
    I().dialog({ title: "Close the register", subtitle: x?.register || current()?.register || "", submitLabel: "Close register", wide: true,
      body: `<div class="inv2-close-grid"><div><h3 class="inv2-sub">Count the drawer</h3><div class="inv2-count-grid">${notes.map((n, i) => `<label><span>${esc(I().qty(n))}</span><input class="inv2-input" type="number" min="0" step="1" inputmode="numeric" data-n="${i}" data-inv2-noscan aria-label="Number of ${esc(n)}"><em data-ns="${i}"></em></label>`).join("")}</div></div>
        <div><label class="inv2-field">Counted cash<input class="inv2-input inv2-big" name="counted" type="number" min="0" step="0.01" inputmode="decimal" data-inv2-noscan></label><div class="inv2-pay-sum" data-diff></div>
          <label class="inv2-field">Note<textarea class="inv2-input" name="note" rows="2" maxlength="500" placeholder="Reason for a difference"></textarea></label>
          <label class="inv2-check"><input type="checkbox" name="hand"> Hand over to the next shift</label><div data-hand hidden class="inv2-form-grid">${team.length ? `<label class="inv2-field">Next cashier<select class="inv2-input" name="who"><option value="">Me</option>${team.filter(t => t.user_id !== me() && t.is_active).map(t => `<option value="${esc(t.user_id)}">${esc(t.name)}</option>`).join("")}</select></label>` : ""}<label class="inv2-field">Cash that stays in the drawer<input class="inv2-input" name="stay" type="number" min="0" step="0.01" inputmode="decimal" data-inv2-noscan></label></div></div></div>
        ${x ? "" : `<p class="inv2-note">Offline: the register is closed on this device now; the expected cash is calculated when it is sent.</p>`}`,
      onOpen(f) {
        const diff = () => { const c = f.counted.value === "" ? null : r2(f.counted.value), d = exp == null || c == null ? null : r2(c - exp); f.querySelector("[data-diff]").innerHTML = blind || exp == null ? "" : `<div><span>Expected</span><strong>${esc(I().money(exp))}</strong></div>${d == null ? "" : `<div class="${d === 0 ? "ok" : "bad"}"><span>${d === 0 ? "No difference" : d > 0 ? "Over" : "Short"}</span><strong>${d ? esc(I().money(Math.abs(d))) : ""}</strong></div>`}`; };
        f.querySelectorAll("[data-n]").forEach(i => i.addEventListener("input", () => { let t = 0; f.querySelectorAll("[data-n]").forEach(z => { const v = Number(z.value || 0) * notes[z.dataset.n]; t += v; f.querySelector(`[data-ns="${z.dataset.n}"]`).textContent = v ? I().qty(r2(v)) : ""; }); f.counted.value = r2(t); if (!f.stay.dataset.t) f.stay.value = r2(t); diff(); }));
        f.counted.addEventListener("input", () => { if (!f.stay.dataset.t) f.stay.value = f.counted.value; diff(); }); f.stay.addEventListener("input", () => { f.stay.dataset.t = "1"; }); f.hand.addEventListener("change", () => { f.querySelector("[data-hand]").hidden = !f.hand.checked; }); diff();
      },
      async onSubmit(f) {
        if (f.counted.value === "") throw new Error("Count the cash in the drawer and enter the amount."); const c = r2(f.counted.value), d = exp == null ? 0 : r2(c - exp);
        if (!blind && d && !f.note.value.trim()) throw new Error("There is a difference. Write a short note about it.");
        const den = {}; f.querySelectorAll("[data-n]").forEach(z => { if (Number(z.value)) den[notes[z.dataset.n]] = Number(z.value); });
        const r = await send("register_close", "app_inv2_register_close", { session_id: sid, counted_cash: c, denominations: den, note: f.note.value.trim(), ...(f.hand.checked ? { handover: { user_id: f.who?.value || null, opening_cash: r2(f.stay.value || 0) } } : {}) }, { text: "Register closed", total: c });
        if (r?.next_session && r.next_session.cashier_id === me()) use(r.next_session); else forget(); await refresh(); setTimeout(() => { changed(); after?.(r); if (r) reportDialog(r); else Shell().toast("Closed on this device. The Z report is ready after synchronization."); }, 20);
      } });
  }

  // ---- X and Z reports ------------------------------------------------------------------------------------------------
  function reportHtml(x) {
    const f = x.figures || {}, z = x.status === "closed", m = v => esc(I().money(v)), w = Prn().settings().width, b = Pr().business(), row = (l, r, c = "") => `<div class="row ${c}"><span>${esc(l)}</span><span>${r}</span></div>`;
    return `<!doctype html><html><head><meta charset="utf-8"><title>${z ? esc(x.z_no) : "X report"}</title><style>@page{size:${w}mm 297mm;margin:0}*{box-sizing:border-box}body{margin:0;padding:3mm;width:${w}mm;font:${w === 58 ? 10.5 : 12}px/1.4 "Segoe UI",Tahoma,Arial,sans-serif;color:#000;background:#fff}.c{text-align:center}.h{font-weight:700;font-size:1.25em}.hr{border-top:1px dashed #000;margin:2mm 0}.row{display:flex;justify-content:space-between;gap:2mm}.tot{font-weight:700;font-size:1.12em}.sm{font-size:.88em}</style></head><body data-receipt="${w}"><div class="doc">
      <div class="c"><div class="h" dir="auto">${esc(b.name)}</div>${b.trn ? `TRN ${esc(b.trn)}` : ""}<div class="hr"></div><div class="h">${z ? `Z REPORT ${esc(x.z_no || "")}` : "X REPORT (register still open)"}</div></div>
      ${row("Register", esc(x.register))}${row("Cashier", `<span dir="auto">${esc(x.cashier)}</span>`)}${row("Opened", esc(I().dateTime(x.opened_at)))}${z ? row("Closed", esc(I().dateTime(x.closed_at))) : row("Printed", esc(I().dateTime(new Date())))}
      <div class="hr"></div>${row(`Sales (${f.sales_count || 0})`, m(f.sales))}${row(`Returns (${f.returns_count || 0})`, `${Number(f.returns) ? "−" : ""}${m(f.returns)}`)}${Number(f.voids) ? row("Voided sales", esc(f.voids)) : ""}${Number(f.discounts) ? row("Discounts given", m(f.discounts)) : ""}${row("Net sales, without tax", m(f.net))}${(f.taxes || []).map(t => row(`VAT ${Number(t.rate)}% of ${I().money(t.net)}`, m(t.tax))).join("")}${row("Total", m(f.total), "tot")}
      ${f.first_no ? `<div class="sm">Numbers ${esc(f.first_no)} to ${esc(f.last_no)}</div>` : ""}<div class="hr"></div><b>Payments</b>${(f.methods || []).map(p => row(`${Pr().METHOD[p.method] || p.method} (${p.count})`, m(p.net))).join("") || row("None", "")}
      <div class="hr"></div><b>Cash in the drawer</b>${row("Opening cash", m(f.opening))}${row("Cash sales", m(f.cash_sales))}${Number(f.cash_refunds) ? row("Cash refunds", `−${m(f.cash_refunds)}`) : ""}${Number(f.cash_in) ? row("Cash in", m(f.cash_in)) : ""}${Number(f.cash_out) ? row("Cash out", `−${m(f.cash_out)}`) : ""}${Number(f.expenses) ? row("Expenses", `−${m(f.expenses)}`) : ""}${row("Expected", m(f.expected), "tot")}
      ${z ? `${row("Counted", m(x.counted_cash))}${row(Number(x.difference) === 0 ? "Difference" : Number(x.difference) > 0 ? "Over" : "Short", m(Math.abs(x.difference)), "tot")}` : ""}${(x.moves || []).length ? `<div class="hr"></div>${x.moves.map(v => row(`${MOVE[v.kind]} · ${v.reason}`, `${v.kind === "cash_in" ? "" : "−"}${m(v.amount)}`, "sm")).join("")}` : ""}
      ${x.late?.count ? `<div class="hr"></div><div class="sm">After closing, ${x.late.count} offline sale(s) of ${m(x.late.total)} were sent and are not part of this report.</div>` : ""}${x.closing_note ? `<div class="hr"></div><div class="sm" dir="auto">Note: ${esc(x.closing_note)}</div>` : ""}${x.handed_to_name ? `<div class="sm">Handed over to ${esc(x.handed_to_name)}</div>` : ""}<div style="height:9mm"></div><div class="row sm"><span>Cashier ______________</span><span>Manager ______________</span></div></div></body></html>`;
  }
  function reportDialog(x) {
    const html = reportHtml(x), doc = { doc_no: x.z_no || `X ${x.register}`, html };
    I().dialog({ title: x.status === "closed" ? `Z report ${x.z_no}` : "X report", subtitle: `${x.register} · ${x.cashier}`, body: `<div class="inv2-preview receipt"><iframe title="Report" sandbox="allow-same-origin"></iframe></div>`,
      onOpen(f, d) { const fr = f.querySelector("iframe"); fr.srcdoc = html; fr.style.width = `${Prn().settings().width}mm`; fr.addEventListener("load", () => { fr.style.height = `${fr.contentDocument.documentElement.scrollHeight + 4}px`; });
        const foot = f.querySelector(".inv2-dialog-foot"); foot.innerHTML = `<button type="button" class="inv2-btn" data-cx>Close</button><button type="button" class="inv2-btn" data-pdf><i class="fa-solid fa-file-pdf" aria-hidden="true"></i> PDF</button><button type="button" class="inv2-btn primary" data-p><i class="fa-solid fa-print" aria-hidden="true"></i> Print</button>`;
        foot.querySelector("[data-cx]").addEventListener("click", () => d.close(true)); foot.querySelector("[data-p]").addEventListener("click", () => printReport(doc)); foot.querySelector("[data-pdf]").addEventListener("click", async () => { try { I().download(await Prn().pdfOf(html, doc.doc_no, { receipt: Prn().settings().width }), `${doc.doc_no}.pdf`); } catch (e) { Shell().toast(e.message); } }); } });
  }
  const printReport = doc => Prn().printDoc(doc, { kind: "report", copy: false });

  // ---- section -------------------------------------------------------------------------------------------------------
  async function render(el) {
    await I().loadBoot(); if (I().needsSetup(el)) return; await refresh(); const s = current(), regs = I().boot().registers || [], manage = I().can("registers_manage");
    let x = null; if (s && Off().online() && !s.op) { try { x = await I().rpc("app_inv2_register_session", { p_id: s.id }); } catch (e) { if (/not found/i.test(e.message)) forget(); } }
    const f = x?.figures, wait = s ? (await Off().queueAll()).filter(q => q.payload?.session_id === s.id) : [], card = document.createElement("div"); el.innerHTML = ""; el.appendChild(card);
    card.innerHTML = `<div class="inv2-section-head inv2-head-row"><h1><i class="fa-solid fa-inbox" aria-hidden="true"></i> Cash Register</h1><div class="inv2-actions">${s ? "" : `<button type="button" class="inv2-btn primary" data-open-reg><i class="fa-solid fa-lock-open" aria-hidden="true"></i> Open register</button>`}</div></div>
      ${s ? `<section class="inv2-card inv2-reg"><div class="inv2-card-head"><h2>${esc(s.register)} <span class="inv2-badge ok">Open</span></h2><small>Since ${esc(I().dateTime(s.opened_at))}${x ? ` · ${esc(x.cashier)}` : ""}</small></div>
        ${f ? `<div class="inv2-facts"><div><span>Expected cash</span><strong>${I().config("register", "blind_close", false) && !manage ? "Hidden until closing" : esc(I().money(f.expected))}</strong></div><div><span>Sales</span><strong>${esc(I().money(f.sales))}</strong><small>${f.sales_count} sale${f.sales_count === 1 ? "" : "s"}</small></div><div><span>Returns</span><strong>${esc(I().money(f.returns))}</strong><small>${f.returns_count}</small></div>${(f.methods || []).map(m => `<div><span>${esc(Pr().METHOD[m.method] || m.method)}</span><strong>${esc(I().money(m.net))}</strong><small>${m.count} payment${m.count === 1 ? "" : "s"}</small></div>`).join("")}</div>` : `<p class="inv2-note">The figures are shown when the connection is back.</p>`}
        ${wait.length ? `<p class="inv2-note"><i class="fa-solid fa-cloud-arrow-up" aria-hidden="true"></i> ${wait.length} entr${wait.length === 1 ? "y" : "ies"} of this shift wait on this device and are not in these figures yet.</p>` : ""}
        <div class="inv2-form-actions"><button type="button" class="inv2-btn" data-mv="cash_in"><i class="fa-solid fa-arrow-down" aria-hidden="true"></i> Cash in</button><button type="button" class="inv2-btn" data-mv="cash_out"><i class="fa-solid fa-arrow-up" aria-hidden="true"></i> Cash out</button><button type="button" class="inv2-btn" data-mv="expense"><i class="fa-solid fa-money-bill-transfer" aria-hidden="true"></i> Expense</button>
          <button type="button" class="inv2-btn" data-x${x ? "" : " disabled"}><i class="fa-solid fa-file-lines" aria-hidden="true"></i> X report</button><button type="button" class="inv2-btn primary" data-close-reg><i class="fa-solid fa-lock" aria-hidden="true"></i> Close register</button></div>
        ${x?.moves?.length ? `<ul class="inv2-list">${x.moves.map(m => `<li><span class="inv2-list-icon"><i class="fa-solid ${m.kind === "cash_in" ? "fa-arrow-down" : "fa-arrow-up"}" aria-hidden="true"></i></span><div><strong>${MOVE[m.kind]} · ${esc(I().money(m.amount))}</strong><small dir="auto">${esc(m.reason)} · ${esc(m.by)} · ${esc(I().dateTime(m.at))}</small></div></li>`).join("")}</ul>` : ""}</section>`
      : `<section class="inv2-card"><div class="inv2-empty"><i class="fa-solid fa-inbox" aria-hidden="true"></i><p>${regs.length ? "No register is open on this device." : "Set up your first cash register."}</p><small>${I().config("register", "required", false) ? "A register must be open to sell." : "Selling also works without a register; with one you get cash control and a Z report for every shift."}</small></div></section>`}
      <section class="inv2-card"><div class="inv2-card-head"><h2>Registers</h2>${manage ? `<button type="button" class="inv2-btn small" data-add><i class="fa-solid fa-plus" aria-hidden="true"></i> Add</button>` : ""}</div>${regs.length ? `<ul class="inv2-list">${regs.map(r => `<li class="${r.is_active ? "" : "muted"}"><span class="inv2-list-icon"><i class="fa-solid fa-inbox" aria-hidden="true"></i></span><div><strong>${esc(r.name)}</strong><small>${esc(r.location)}${r.session ? ` · open: ${esc(r.session.cashier)} since ${esc(I().dateTime(r.session.opened_at))}` : r.is_active ? " · closed" : " · switched off"}</small></div>${r.session && manage && r.session.id !== s?.id ? `<button type="button" class="inv2-btn small" data-far="${esc(r.session.id)}">Close</button>` : ""}${manage ? `<button type="button" class="inv2-icon-btn small" data-er="${esc(r.id)}" aria-label="Edit ${esc(r.name)}"><i class="fa-solid fa-pen" aria-hidden="true"></i></button>` : ""}</li>`).join("")}</ul>` : `<p class="inv2-note">No register yet.</p>`}</section><div data-list></div>`;
    const again = () => render(el); card.querySelector("[data-open-reg]")?.addEventListener("click", () => openDialog(again)); card.querySelectorAll("[data-mv]").forEach(b => b.addEventListener("click", () => moveDialog(b.dataset.mv, s.id, again))); card.querySelector("[data-x]")?.addEventListener("click", () => reportDialog(x)); card.querySelector("[data-close-reg]")?.addEventListener("click", () => closeDialog(s.id, again));
    card.querySelector("[data-add]")?.addEventListener("click", () => registerDialog(null, again)); card.querySelectorAll("[data-er]").forEach(b => b.addEventListener("click", () => registerDialog(regs.find(r => r.id === b.dataset.er), again))); card.querySelectorAll("[data-far]").forEach(b => b.addEventListener("click", () => closeDialog(b.dataset.far, again)));
    I().listView(card.querySelector("[data-list]"), { id: "sessions", title: "Shifts", icon: "fa-clock-rotate-left", search: false, dates: false, emptyAlways: true, empty: "No shift has been recorded yet.", load: (a, limit, offset) => I().rpc("app_inv2_register_sessions", { p: { limit, offset } }), onOpen: async r => { try { reportDialog(await I().rpc("app_inv2_register_session", { p_id: r.id })); } catch (e) { Shell().toast(e.message); } },
      columns: [{ h: "Shift", w: "minmax(0,1.6fr)", cell: r => `<strong>${esc(r.z_no || "Open")}</strong><small>${esc(r.register)}</small>` }, { h: "Cashier", dir: 1, cell: r => esc(r.cashier) }, { h: "Opened", cell: r => esc(I().dateTime(r.opened_at)) }, { h: "Sales", cls: "num", cell: r => esc(I().money(r.figures?.sales || 0)) }, { h: "Expected", cls: "num", cell: r => esc(I().money(r.figures?.expected || 0)) }, { h: "Difference", cls: "num", cell: r => r.status === "open" ? "—" : `<span class="${Number(r.difference) ? "bad" : "ok"}">${esc(I().money(r.difference))}</span>` }],
      exportRow: r => ({ Report: r.z_no || "open", Register: r.register, Cashier: r.cashier, Opened: I().dateTime(r.opened_at), Closed: r.closed_at ? I().dateTime(r.closed_at) : "", Sales: I().n2(r.figures?.sales), Returns: I().n2(r.figures?.returns), Expected: I().n2(r.figures?.expected), Counted: I().n2(r.counted_cash), Difference: I().n2(r.difference) }) });
  }
  function registerDialog(r, after) {
    I().dialog({ title: r ? "Edit register" : "Add a cash register", body: `<div class="inv2-form-grid"><label class="inv2-field">Name<input class="inv2-input" name="nm" maxlength="60" value="${esc(r?.name || "")}" placeholder="e.g. Counter 1"></label><label class="inv2-field">Location<select class="inv2-input" name="loc">${I().activeLocations().map(l => `<option value="${esc(l.id)}"${l.id === r?.location_id ? " selected" : ""}>${esc(l.name)}</option>`).join("")}</select></label>${r ? `<label class="inv2-check wide"><input type="checkbox" name="act"${r.is_active ? " checked" : ""}> In use</label>` : ""}</div>`,
      async onSubmit(f) { if (!f.nm.value.trim()) throw new Error("Enter a name."); I().boot().registers = await I().rpc("app_inv2_register_save", { p: { id: r?.id || null, name: f.nm.value.trim(), location_id: f.loc.value, is_active: r ? f.act.checked : true } }); setTimeout(() => after?.(), 20); } });
  }
  function quick(after) {
    const s = current(); if (!s) return openDialog(after);
    const d = I().dialog({ title: s.register || "Cash register", subtitle: `Open since ${I().dateTime(s.opened_at)}`, body: `<div class="inv2-big-actions">${[["cash_in", "Cash in", "fa-arrow-down"], ["cash_out", "Cash out", "fa-arrow-up"], ["expense", "Expense", "fa-money-bill-transfer"], ["x", "X report", "fa-file-lines"], ["close", "Close register", "fa-lock"], ["more", "All shifts", "fa-clock-rotate-left"]].map(([k, l, i]) => `<button type="button" class="inv2-btn" data-qa="${k}"><i class="fa-solid ${i}" aria-hidden="true"></i> ${l}</button>`).join("")}</div>`,
      onOpen(f) { f.querySelectorAll("[data-qa]").forEach(b => b.addEventListener("click", async () => { const k = b.dataset.qa; d.close(true); if (k === "close") return closeDialog(s.id, after); if (k === "more") return Shell().show("register"); if (k === "x") { try { return reportDialog(await I().rpc("app_inv2_register_session", { p_id: s.id })); } catch (e) { return Shell().toast(Off().isNetworkError(e) ? "The X report needs the connection." : e.message); } } moveDialog(k, s.id, after); })); } });
  }
  window.addEventListener("triplem:inv2-synced", e => { const s = read(); if (e.detail.kind === "register_open" && s?.op === e.detail.op) { delete s.op; s.at = Date.now(); write(s); refresh(); } });
  function init() { Shell()?.register("register", { render }); }
  window.TriplemInv2Register = { current, forget, openDialog, closeDialog, quick, refresh, reportDialog, reportHtml, touched() {} };
  if (window.TriplemInventoryV2Shell) init(); else document.addEventListener("DOMContentLoaded", init);
})();
