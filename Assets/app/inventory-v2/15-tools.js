/* Triplem VIP Inventory 2.0 - shared tools of the retail upgrade.
 *
 * Manager approval window, downloads, Excel (.xlsx) reading and writing, CSV, PDF from drawn pages and QR codes.
 * Everything is written for this project; nothing is loaded from other websites, so it also works offline.
 */
(function () {
  "use strict";
  const I = () => window.TriplemInv2;
  const Shell = () => window.TriplemInventoryV2Shell;
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));


  // ---- periods -----------------------------------------------------------------------------------------------------
  const PRESETS = [["today", "Today"], ["yesterday", "Yesterday"], ["7", "Last 7 days"], ["30", "Last 30 days"], ["month", "This month"], ["lastmonth", "Last month"], ["quarter", "This quarter"], ["year", "This year"], ["custom", "Choose dates…"]];
  const iso = d => d.toISOString().slice(0, 10), day = s => new Date(`${s}T00:00:00Z`), add = (s, n) => iso(new Date(+day(s) + n * 864e5));
  /** Dates of a preset plus the period before it, for a fair comparison. */
  function period(key, from = "", to = "") {
    const t = I().today(), d = day(t), y = d.getUTCFullYear(), m = d.getUTCMonth(), mk = (yy, mm, dd) => iso(new Date(Date.UTC(yy, mm, dd))); let a = t, b = t, pa = "", pb = "";
    if (key === "yesterday") a = b = add(t, -1); else if (key === "7") a = add(t, -6); else if (key === "30") a = add(t, -29);
    else if (key === "month") { a = mk(y, m, 1); pa = mk(y, m - 1, 1); pb = iso(new Date(Math.min(Date.UTC(y, m - 1, d.getUTCDate()), Date.UTC(y, m, 0)))); } else if (key === "lastmonth") { a = mk(y, m - 1, 1); b = mk(y, m, 0); pa = mk(y, m - 2, 1); pb = mk(y, m - 1, 0); }
    else if (key === "quarter") { const q = Math.floor(m / 3) * 3; a = mk(y, q, 1); } else if (key === "year") { a = mk(y, 0, 1); pa = mk(y - 1, 0, 1); pb = mk(y - 1, m, d.getUTCDate()); } else if (key === "custom") { a = from || t; b = to || t; } else if (!key) return { from: "", to: "", before_from: "", before_to: "" };
    if (!pa) { const len = Math.round((day(b) - day(a)) / 864e5) + 1; pb = add(a, -1); pa = add(pb, -len + 1); } return { from: a, to: b, before_from: pa, before_to: pb };
  }
  const dateLabel = s => { try { return day(s).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }); } catch (_) { return s; } };

  // ---- one list for documents, receipts, shifts and history: filters, pages, export ---------------------------------------
  const LS = {};
  function listView(el, o) {
    const st = LS[o.id] || (LS[o.id] = { offset: 0, tab: o.tabs?.[0]?.[0] || "", f: { period: o.period || "" } }); Object.assign(st.f, o.preset || {}); if (o.preset?.tab) st.tab = o.preset.tab; if (o.preset) st.offset = 0; const LIMIT = o.limit || 50; let last = null, seq = 0;
    const inp = f => f.type === "select" ? `<select class="inv2-input" data-f="${f.name}" aria-label="${esc(f.label)}"><option value="">${esc(f.label)}</option>${f.options.map(([v, l]) => `<option value="${esc(v)}"${String(st.f[f.name] || "") === String(v) ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>` : "";
    el.innerHTML = `<div class="inv2-section-head inv2-head-row"><h1><i class="fa-solid ${o.icon}" aria-hidden="true"></i> ${esc(o.title)}</h1><div class="inv2-actions">${(o.actions || []).map((a, i) => `<button type="button" class="inv2-btn${a.primary ? " primary" : ""}" data-act="${i}">${a.icon ? `<i class="fa-solid ${a.icon}" aria-hidden="true"></i> ` : ""}${esc(a.label)}</button>`).join("")}</div></div>
      ${o.intro || ""}<div class="inv2-toolbar">${o.tabs ? `<div class="inv2-seg inv2-seg-lg inv2-seg-wrap" role="tablist">${o.tabs.map(([k, v]) => `<button type="button" role="tab" data-tab="${esc(k)}" aria-selected="${st.tab === k}">${esc(v)}</button>`).join("")}</div>` : ""}
        ${o.search === false ? "" : `<label class="inv2-search inv2-search-inline"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input type="search" data-q placeholder="${esc(o.search || "Search")}" value="${esc(st.f.search || "")}" aria-label="Search"></label>`}
        ${o.dates === false ? "" : `<select class="inv2-input" data-period aria-label="Period"><option value="">All dates</option>${PRESETS.map(([k, l]) => `<option value="${k}"${st.f.period === k ? " selected" : ""}>${l}</option>`).join("")}</select><span class="inv2-range" data-range${st.f.period === "custom" ? "" : " hidden"}><input type="date" class="inv2-input" data-from aria-label="From" value="${esc(st.f.cf || I().today())}"><input type="date" class="inv2-input" data-to aria-label="To" value="${esc(st.f.ct || I().today())}"></span>`}
        ${(o.filters || []).map(inp).join("")}${o.exportRow ? `<button type="button" class="inv2-icon-btn" data-xl title="Export to Excel" aria-label="Export to Excel"><i class="fa-solid fa-file-excel" aria-hidden="true"></i></button>` : ""}</div>
      <div data-sum></div><section class="inv2-card inv2-table-card"><div data-rows></div></section>`;
    const args = () => { const r = st.f.period ? period(st.f.period, st.f.cf, st.f.ct) : { from: "", to: "" }; const { period: _p, cf, ct, ...f } = st.f; return { ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)), tab: st.tab, ...(r.from ? { from: r.from, to: r.to } : {}) }; };
    async function load() {
      const box = el.querySelector("[data-rows]"), n = ++seq; if (!box) return; if (!last) box.innerHTML = Array(6).fill(`<div class="inv2-skel-row"></div>`).join("");
      let r; try { r = await o.load(args(), LIMIT, st.offset); } catch (e) { if (n !== seq) return; const off = window.TriplemInv2Offline?.isNetworkError(e); box.innerHTML = `<div class="inv2-empty"><i class="fa-solid ${off ? "fa-plane-slash" : "fa-triangle-exclamation"}" aria-hidden="true"></i><p>${esc(off ? "This list needs the connection." : e.message || e)}</p><button type="button" class="inv2-btn small" data-again>Try again</button></div>`; box.querySelector("[data-again]").addEventListener("click", load); return; }
      if (n !== seq || !el.isConnected) return; last = r; el.querySelector("[data-sum]").innerHTML = o.summary ? o.summary(r, st) || "" : ""; o.onSummary?.(el.querySelector("[data-sum]"), r, view);
      const cols = typeof o.columns === "function" ? o.columns(st.tab) : o.columns, filtered = Object.values(args()).filter(Boolean).length > (st.tab ? 1 : 0);
      if (!r.rows.length) { box.innerHTML = `<div class="inv2-empty"><i class="fa-solid ${o.icon}" aria-hidden="true"></i><p>${esc(filtered && !o.emptyAlways ? "Nothing matches these filters." : typeof o.empty === "function" ? o.empty(st.tab) : o.empty || "Nothing here yet.")}</p></div>`; return; }
      box.innerHTML = `<div class="inv2-table inv2-table-x" role="table" style="--cols:${cols.map(c => c.w || "minmax(0,1fr)").join(" ")}"><div class="inv2-tr inv2-th" role="row">${cols.map(c => `<span class="${c.cls || ""}">${esc(c.h)}</span>`).join("")}</div>
        ${r.rows.map((x, i) => `<${o.onOpen ? `button type="button"` : "div"} class="inv2-tr" role="row" data-open="${i}">${cols.map(c => `<span role="cell" class="${c.cls || ""}"${c.dir ? ' dir="auto"' : ""} data-h="${esc(c.h)}">${c.cell(x, i)}</span>`).join("")}</${o.onOpen ? "button" : "div"}>`).join("")}</div>
        ${r.total != null ? `<div class="inv2-pager"><span>${st.offset + 1}–${st.offset + r.rows.length} of ${r.total}</span><button type="button" class="inv2-btn small" data-prev${st.offset ? "" : " disabled"}>Previous</button><button type="button" class="inv2-btn small" data-next${st.offset + r.rows.length >= r.total ? " disabled" : ""}>Next</button></div>` : ""}`;
      if (o.onOpen) box.querySelectorAll("[data-open]").forEach(b => b.addEventListener("click", e => { if (!e.target.closest("[data-stop]")) o.onOpen(r.rows[Number(b.dataset.open)], view); }));
      box.querySelector("[data-prev]")?.addEventListener("click", () => { st.offset = Math.max(0, st.offset - LIMIT); load(); }); box.querySelector("[data-next]")?.addEventListener("click", () => { st.offset += LIMIT; load(); }); o.onRows?.(box, r.rows, view);
    }
    const again = () => { st.offset = 0; load(); }; let t = 0;
    el.querySelector("[data-q]")?.addEventListener("input", e => { clearTimeout(t); const v = e.target.value.trim(); t = setTimeout(() => { st.f.search = v; again(); }, 260); });
    el.querySelectorAll("[data-tab]").forEach(b => b.addEventListener("click", () => { st.tab = b.dataset.tab; el.querySelectorAll("[data-tab]").forEach(x => x.setAttribute("aria-selected", String(x === b))); last = null; again(); }));
    el.querySelectorAll("[data-f]").forEach(x => x.addEventListener("change", () => { st.f[x.dataset.f] = x.value; again(); }));
    el.querySelector("[data-period]")?.addEventListener("change", e => { st.f.period = e.target.value; el.querySelector("[data-range]").hidden = st.f.period !== "custom"; again(); });
    el.querySelectorAll("[data-from],[data-to]").forEach(x => x.addEventListener("change", () => { st.f.cf = el.querySelector("[data-from]").value; st.f.ct = el.querySelector("[data-to]").value; again(); }));
    (o.actions || []).forEach((a, i) => el.querySelector(`[data-act="${i}"]`).addEventListener("click", () => a.on(view)));
    el.querySelector("[data-xl]")?.addEventListener("click", async e => { const b = e.currentTarget; b.disabled = true; try { let rows = [], at = 0, total = 1; while (at < total && at < 20000) { const r = await o.load(args(), 500, at); rows.push(...r.rows); total = r.total ?? rows.length; at += 500; if (!r.rows.length) break; } if (!rows.length) return Shell().toast("Nothing to export."); const h = Object.keys(o.exportRow(rows[0])); download(await xlsx([{ name: o.title, rows: [h, ...rows.map(x => Object.values(o.exportRow(x)))] }]), `${o.title} ${I().today()}.xlsx`); } catch (ex) { Shell().toast(ex.message || String(ex)); } finally { b.disabled = false; } });
    const view = { reload: load, again, state: st, el }; load(); return view;
  }
  // Names for the "cashier" filters (the owner sees the team; others filter nothing).
  let people = null; const peopleOptions = () => people || [];
  window.addEventListener("triplem:inv2-boot", () => { if (people || !I().upgraded() || !I().can("settings") || navigator.onLine === false) return; people = []; I().rpc("app_inv2_staff_list").then(l => { people = l.length > 1 ? l.map(x => [x.user_id, x.name]) : []; }).catch(() => { people = null; }); });
  const n2 = v => (v == null || v === "" ? "" : Math.round(Number(v) * 100) / 100);

  // ---- approvals ---------------------------------------------------------------------------------
  const WHAT = { edit_prices: "a changed price", discount: "a higher discount", refund: "a refund", void: "voiding a document", edit_invoices: "changing an invoice", registers: "using the cash register", registers_manage: "the register of a colleague", stock: "a stock change", purchases: "a purchase", products: "changing products", settings: "changing settings" };
  /** Asks a manager for the PIN. Resolves with the approval id, or null when cancelled. */
  function approve({ perm, subject = "", amount = null, text = "" }) {
    return new Promise(async resolve => {
      let people = [];
      try { people = await I().rpc("app_inv2_approvers", { p_perm: perm }); } catch (_) {}
      if (!people.length) { Shell().toast(`${text || "A manager has to approve this."} Nobody with this permission has set an approval PIN yet (Settings, Team).`); return resolve(null); }
      let pin = "";
      const d = I().dialog({
        title: "Manager approval", subtitle: `For ${WHAT[perm] || "this action"}${amount != null ? ` · ${I().money(amount)}` : ""}`, submitLabel: "Approve",
        body: `${text ? `<p class="inv2-note">${esc(text)}</p>` : ""}<label class="inv2-field">Manager<select class="inv2-input" name="who">${people.map(p => `<option value="${esc(p.user_id)}">${esc(p.name)}</option>`).join("")}</select></label>
          <label class="inv2-field">PIN<input class="inv2-input inv2-pin" name="pin" type="password" inputmode="numeric" autocomplete="one-time-code" maxlength="8" data-inv2-noscan></label>
          <div class="inv2-keypad" data-pad>${["1", "2", "3", "4", "5", "6", "7", "8", "9", "C", "0", "⌫"].map(k => `<button type="button" data-k="${k}">${k}</button>`).join("")}</div>`,
        onOpen(f) {
          f.querySelector("[data-pad]").addEventListener("click", e => { const k = e.target.closest("[data-k]")?.dataset.k; if (!k) return; pin = f.pin.value; f.pin.value = k === "C" ? "" : k === "⌫" ? pin.slice(0, -1) : (pin + k).slice(0, 8); });
          setTimeout(() => f.pin.focus(), 50);
        },
        async onSubmit(f) {
          const r = await I().rpc("app_inv2_approve", { p_user_id: f.who.value, p_pin: f.pin.value, p_perm: perm, p_subject: String(subject || ""), p_amount: amount });
          if (!r?.ok) { f.pin.value = ""; throw new Error(r?.message || "Not approved"); }
          resolve(r.approval);
        }
      });
      d.el.querySelectorAll("[data-close]").forEach(b => b.addEventListener("click", () => resolve(null)));
    });
  }
  /** Runs an action; when the server wants a manager, asks for the PIN and runs it again with the approval. */
  async function withApproval(run, { subject = "", amount = null } = {}) {
    const given = {};
    for (let n = 0; n < 3; n++) {
      try { return await run(given); }
      catch (e) {
        if (e?.code !== "NEEDS_APPROVAL" || given[e.perm]) throw e;
        const a = await approve({ perm: e.perm, subject: typeof subject === "function" ? subject(e.perm) : subject, amount: e.perm === "discount" ? null : amount, text: e.message });
        if (!a) throw e; given[e.perm] = a;
      }
    }
  }

  // ---- files --------------------------------------------------------------------------------------
  function download(blob, name) {
    const u = URL.createObjectURL(blob), a = document.createElement("a"); a.href = u; a.download = name.replace(/[\\/:*?"<>|]+/g, "-"); document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 30000);
  }
  function csv(rows) {           // a leading = + - @ would run as a formula in Excel: such text gets a ' in front
    const cell = v => { let s = v == null ? "" : String(v); if (typeof v === "string" && /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    return "\ufeff" + rows.map(r => r.map(cell).join(",")).join("\r\n");
  }
  function parseCsv(text) {
    text = text.replace(/^\ufeff/, ""); const head = text.slice(0, text.indexOf("\n") + 1 || undefined);
    const sep = [",", ";", "\t"].map(c => [c, head.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
    const rows = []; let row = [], cur = "", q = false;
    for (let i = 0; i < text.length; i++) { const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
      else if (c === '"' && cur === "") q = true; else if (c === sep) { row.push(cur); cur = ""; } else if (c === "\n") { row.push(cur.replace(/\r$/, "")); rows.push(row); row = []; cur = ""; } else cur += c; }
    if (cur !== "" || row.length) { row.push(cur.replace(/\r$/, "")); rows.push(row); }
    return rows.filter(r => r.some(x => x.trim() !== ""));
  }

  // ---- zip (needed for .xlsx) ------------------------------------------------------------------------
  let CRC = null;
  function crc32(b) { if (!CRC) CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; }); let c = ~0; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return ~c >>> 0; }
  const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
  async function zip(files) {
    const enc = new TextEncoder(), parts = [], dir = []; let at = 0;
    for (const [name, text] of files) {
      const n = enc.encode(name), raw = enc.encode(text), small = window.CompressionStream ? await pipe(raw, new CompressionStream("deflate-raw")) : raw, m = small === raw ? 0 : 8;
      const h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true); h.setUint16(8, m, true); h.setUint16(12, 0x21, true); h.setUint32(14, crc32(raw), true); h.setUint32(18, small.length, true); h.setUint32(22, raw.length, true); h.setUint16(26, n.length, true);
      const c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x800, true); c.setUint16(10, m, true); c.setUint16(14, 0x21, true); c.setUint32(16, crc32(raw), true); c.setUint32(20, small.length, true); c.setUint32(24, raw.length, true); c.setUint16(28, n.length, true); c.setUint32(42, at, true);
      parts.push(new Uint8Array(h.buffer), n, small); dir.push(new Uint8Array(c.buffer), n); at += 30 + n.length + small.length;
    }
    const size = dir.reduce((a, x) => a + x.length, 0), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, at, true);
    return new Blob([...parts, ...dir, new Uint8Array(e.buffer)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  }
  async function unzip(buf) {
    const b = new Uint8Array(buf), v = new DataView(buf), out = {}; let e = b.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw new Error("This is not an Excel (.xlsx) file.");
    let p = v.getUint32(e + 16, true); const n = v.getUint16(e + 10, true), dec = new TextDecoder(); let total = 0;
    for (let i = 0; i < n; i++) {
      const m = v.getUint16(p + 10, true), cs = v.getUint32(p + 20, true), us = v.getUint32(p + 24, true), nl = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true), name = dec.decode(b.subarray(p + 46, p + 46 + nl));
      p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true); if (!/\.(xml|rels)$/.test(name)) continue;
      total += us; if (total > 80e6) throw new Error("This Excel file is too large.");
      const s = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), data = b.subarray(s, s + cs); out[name] = dec.decode(m === 8 ? await pipe(data, new DecompressionStream("deflate-raw")) : data);
    }
    return out;
  }
  const colName = i => { let s = ""; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
  /** sheets: [{name, rows: [[...]], widths?, bold?: [row numbers]}]; numbers stay numbers in Excel. */
  function xlsx(sheets) {
    const x = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const cell = (v, r, c, st) => v == null || v === "" ? "" : typeof v === "number" && isFinite(v) ? `<c r="${colName(c)}${r}" s="${st ? 1 : Number.isInteger(v) ? 0 : 2}"><v>${v}</v></c>` : `<c r="${colName(c)}${r}" t="inlineStr"${st ? ' s="1"' : ""}><is><t xml:space="preserve">${x(v)}</t></is></c>`;
    const names = sheets.map((s, i) => x(String(s.name || `Sheet${i + 1}`).replace(/[\\/?*[\]:]/g, " ").slice(0, 31)));
    const sheet = s => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"${s.rtl ? ' rightToLeft="1"' : ""}>${s.freeze === false ? "" : `<pane ySplit="${s.freeze || 1}" topLeftCell="A${(s.freeze || 1) + 1}" activePane="bottomLeft" state="frozen"/>`}</sheetView></sheetViews><cols>${(s.rows[s.freeze ? s.freeze - 1 : 0] || [""]).map((_, i) => `<col min="${i + 1}" max="${i + 1}" width="${s.widths?.[i] || Math.min(42, Math.max(9, ...s.rows.slice(0, 200).map(r => String(r[i] ?? "").length + 2)))}" customWidth="1"/>`).join("")}</cols><sheetData>${s.rows.map((r, i) => `<row r="${i + 1}">${r.map((v, c) => cell(v, i + 1, c, i === (s.freeze || 1) - 1 || s.bold?.includes(i))).join("")}</row>`).join("")}</sheetData></worksheet>`;
    return zip([["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`],
      ["_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ["xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`],
      ["xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId99" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
      ["xl/styles.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf/><xf fontId="1" applyFont="1"/><xf numFmtId="4" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
      ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheet(s)])]);
  }
  /** Reads the first sheet of an .xlsx file, or a CSV file, as rows of text. */
  async function readTable(file) {
    if (file.size > 25e6) throw new Error("The file is larger than 25 MB.");
    if (!/\.xlsx$/i.test(file.name)) { if (/\.xls$/i.test(file.name)) throw new Error("Save this old .xls file as .xlsx or CSV first."); return parseCsv(await file.text()); }
    const z = await unzip(await file.arrayBuffer()), P = t => new DOMParser().parseFromString(t, "application/xml"), txt = n => [...n.getElementsByTagName("t")].map(t => t.textContent).join("");
    const shared = z["xl/sharedStrings.xml"] ? [...P(z["xl/sharedStrings.xml"]).getElementsByTagName("si")].map(txt) : [];
    const name = Object.keys(z).filter(k => /^xl\/worksheets\/[^/]+\.xml$/.test(k)).sort((a, b) => a.localeCompare(b, "en", { numeric: true }))[0]; if (!name) throw new Error("No sheet found in this file.");
    const rows = [];
    for (const r of P(z[name]).getElementsByTagName("row")) { const row = []; let next = 0;
      for (const c of r.getElementsByTagName("c")) { const ref = /^([A-Z]+)/.exec(c.getAttribute("r") || ""); const i = ref ? [...ref[1]].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1 : next; next = i + 1; const t = c.getAttribute("t"), v = c.getElementsByTagName("v")[0]?.textContent ?? "";
        row[i] = t === "s" ? shared[Number(v)] ?? "" : t === "inlineStr" ? txt(c) : t === "b" ? (v === "1" ? "true" : "false") : /^-?\d+(\.\d+)?E[+-]?\d+$/i.test(v) ? String(Number(v).toLocaleString("en", { useGrouping: false, maximumFractionDigits: 10 })) : v; }
      const full = Array.from(row, x => x ?? ""); if (full.some(x => String(x).trim() !== "")) rows.push(full); }
    return rows;
  }

  // ---- PDF from drawn pages: every language prints exactly as on the screen -------------------------------------
  /** pages: [{canvas, w, h}] with w and h in millimetres. */
  async function pdf(pages, title = "") {
    const enc = new TextEncoder(), parts = [], offs = []; let len = 0; const put = x => { const b = typeof x === "string" ? enc.encode(x) : x; parts.push(b); len += b.length; }; const obj = (n, body) => { offs[n] = len; put(`${n} 0 obj\n`); (Array.isArray(body) ? body : [body]).forEach(put); put("\nendobj\n"); };
    put("%PDF-1.4\n%\u00e2\u00e3\n"); const pt = mm => (mm * 72 / 25.4).toFixed(2), n0 = 4;
    obj(1, "<</Type/Catalog/Pages 2 0 R>>"); obj(2, `<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => `${n0 + i * 3} 0 R`).join(" ")}]>>`);
    const hex = [...("\ufeff" + title)].map(c => c.codePointAt(0).toString(16).padStart(4, "0")).join(""); obj(3, `<</Title<${hex}>/Producer(Triplem VIP)>>`);
    for (let i = 0; i < pages.length; i++) {
      const p = pages[i], k = n0 + i * 3, jpg = new Uint8Array(await (await new Promise(r => p.canvas.toBlob(r, "image/jpeg", 0.93))).arrayBuffer()), draw = `q ${pt(p.w)} 0 0 ${pt(p.h)} 0 0 cm /I Do Q`;
      obj(k, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${pt(p.w)} ${pt(p.h)}]/Resources<</XObject<</I ${k + 1} 0 R>>>>/Contents ${k + 2} 0 R>>`);
      obj(k + 1, [`<</Type/XObject/Subtype/Image/Width ${p.canvas.width}/Height ${p.canvas.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpg.length}>>\nstream\n`, jpg, "\nendstream"]);
      obj(k + 2, `<</Length ${draw.length}>>\nstream\n${draw}\nendstream`);
    }
    const x = len, n = n0 + pages.length * 3; put(`xref\n0 ${n}\n0000000000 65535 f \n`); for (let i = 1; i < n; i++) put(`${String(offs[i]).padStart(10, "0")} 00000 n \n`);
    put(`trailer\n<</Size ${n}/Root 1 0 R/Info 3 0 R>>\nstartxref\n${x}\n%%EOF`); return new Blob(parts, { type: "application/pdf" });
  }

  // ---- QR code: byte mode, error correction M, versions 1 to 10 (up to 213 bytes) -----------------------------
  const QR = [[10, [[1, 16]]], [16, [[1, 28]]], [26, [[1, 44]]], [18, [[2, 32]]], [24, [[2, 43]]], [16, [[4, 27]]], [18, [[4, 31]]], [22, [[2, 38], [2, 39]]], [22, [[3, 36], [2, 37]]], [26, [[4, 43], [1, 44]]]];
  const ALIGN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
  const EXP = [], LOG = []; for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x = x << 1 ^ (x & 128 ? 0x11d : 0); } const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);
  function ecc(data, n) { let g = [1]; for (let i = 0; i < n; i++) { const h = Array(g.length + 1).fill(0); g.forEach((c, j) => { h[j] ^= c; h[j + 1] ^= mul(c, EXP[i]); }); g = h; } const r = [...data, ...Array(n).fill(0)]; for (let i = 0; i < data.length; i++) { const f = r[i]; if (f) g.forEach((c, j) => { r[i + j] ^= mul(c, f); }); } return r.slice(data.length); }
  function qr(text) {
    const bytes = [...new TextEncoder().encode(text)]; let v = 0; const cap = i => QR[i][1].reduce((a, [n, k]) => a + n * k, 0); while (v < 10 && bytes.length + (v < 9 ? 2 : 3) > cap(v)) v++; if (v > 9) return null;
    let bits = "0100" + bytes.length.toString(2).padStart(v < 9 ? 8 : 16, "0") + bytes.map(b => b.toString(2).padStart(8, "0")).join(""); const total = cap(v) * 8; bits += "0".repeat(Math.min(4, total - bits.length)); bits += "0".repeat((8 - bits.length % 8) % 8);
    const cw = bits.match(/.{8}/g).map(b => parseInt(b, 2)); for (let i = 0; cw.length < cap(v); i++) cw.push(i % 2 ? 17 : 236);
    const [en, groups] = QR[v], blocks = []; let at = 0; groups.forEach(([n, k]) => { for (let i = 0; i < n; i++) { blocks.push(cw.slice(at, at + k)); at += k; } }); const ec = blocks.map(b => ecc(b, en)), seq = [];
    for (let i = 0; i < Math.max(...blocks.map(b => b.length)); i++) blocks.forEach(b => { if (i < b.length) seq.push(b[i]); }); for (let i = 0; i < en; i++) ec.forEach(b => seq.push(b[i]));
    const N = 21 + v * 4, M = Array.from({ length: N }, () => Array(N).fill(null)), set = (r, c, x) => { if (r >= 0 && c >= 0 && r < N && c < N) M[r][c] = x; };
    for (const [r, c] of [[0, 0], [0, N - 7], [N - 7, 0]]) for (let i = -1; i < 8; i++) for (let j = -1; j < 8; j++) set(r + i, c + j, i >= 0 && i < 7 && j >= 0 && j < 7 && (i % 6 === 0 || j % 6 === 0 || (i > 1 && i < 5 && j > 1 && j < 5)) ? 1 : 0);
    for (let i = 8; i < N - 8; i++) { M[6][i] = M[i][6] = 1 - i % 2; }
    for (const r of ALIGN[v]) for (const c of ALIGN[v]) { if ((r === 6 && c === 6) || (r === 6 && c === N - 7) || (r === N - 7 && c === 6)) continue; for (let i = -2; i < 3; i++) for (let j = -2; j < 3; j++) M[r + i][c + j] = Math.max(Math.abs(i), Math.abs(j)) !== 1 ? 1 : 0; }
    M[N - 8][8] = 1; const fun = []; for (let i = 0; i < 9; i++) { fun.push([8, i], [i, 8]); if (i < 8) fun.push([8, N - 1 - i], [N - 1 - i, 8]); } fun.forEach(([r, c]) => { if (M[r][c] === null) M[r][c] = 0; });
    if (v >= 6) { let d = v + 1; for (let i = 0; i < 12; i++) d = d << 1 ^ (d >> 11 ? 0x1f25 : 0); const x = (v + 1) << 12 | d; for (let i = 0; i < 18; i++) { const b = x >> i & 1; M[Math.floor(i / 3)][N - 11 + i % 3] = b; M[N - 11 + i % 3][Math.floor(i / 3)] = b; } }
    const free = M.map(r => r.map(x => x === null)), str = seq.map(b => b.toString(2).padStart(8, "0")).join(""); let k = 0;
    for (let c = N - 1, up = true; c > 0; c -= 2, up = !up) { if (c === 6) c--; for (let i = 0; i < N; i++) { const r = up ? N - 1 - i : i; for (const cc of [c, c - 1]) if (free[r][cc]) M[r][cc] = Number(str[k++] || 0); } }
    const masks = [(r, c) => (r + c) % 2, r => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2, (r, c) => r * c % 2 + r * c % 3, (r, c) => (r * c % 2 + r * c % 3) % 2, (r, c) => ((r + c) % 2 + r * c % 3) % 2];
    let best = null, low = Infinity;
    masks.forEach((f, m) => {
      const G = M.map((row, r) => row.map((x, c) => (free[r][c] && f(r, c) === 0 ? x ^ 1 : x))); let d = m; for (let i = 0; i < 10; i++) d = d << 1 ^ (d >> 9 ? 0x537 : 0); const x = (m << 10 | d) ^ 0x5412;
      for (let i = 0; i < 15; i++) { const b = x >> i & 1; if (i < 6) G[i][8] = b; else if (i < 8) G[i + 1][8] = b; else G[N - 15 + i][8] = b; if (i < 8) G[8][N - 1 - i] = b; else if (i === 8) G[8][7] = b; else G[8][14 - i] = b; }
      let p = 0; const lines = [...G, ...G[0].map((_, c) => G.map(r => r[c]))]; for (const l of lines) { let run = 1; for (let i = 1; i <= N; i++) { if (l[i] === l[i - 1]) run++; else { if (run > 4) p += run - 2; run = 1; } } const s = l.join(""); for (let i = 0; (i = s.indexOf("1011101", i)) >= 0; i++) if (s.slice(i - 4, i) === "0000" || s.slice(i + 7, i + 11) === "0000") p += 40; }
      for (let r = 1; r < N; r++) for (let c = 1; c < N; c++) if (G[r][c] === G[r - 1][c] && G[r][c] === G[r][c - 1] && G[r][c] === G[r - 1][c - 1]) p += 3; p += Math.floor(Math.abs(G.flat().reduce((a, b) => a + b, 0) / N / N * 100 - 50) / 5) * 10;
      if (p < low) { low = p; best = G; }
    });
    return best;
  }
  function qrSvg(text, size = 96) { const m = qr(text); if (!m) return ""; const n = m.length + 8; return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" width="${size}" height="${size}" shape-rendering="crispEdges"><rect width="${n}" height="${n}" fill="#fff"/><path fill="#000" d="${m.map((r, y) => r.map((x, c) => (x ? `M${c + 4} ${y + 4}h1v1h-1z` : "")).join("")).join("")}"/></svg>`; }

  Object.assign(window.TriplemInv2, { period, PRESETS, dateLabel, listView, n2, peopleOptions, approve, withApproval, download, csv, parseCsv, xlsx, readTable, pdf, qr, qrSvg });
})();
