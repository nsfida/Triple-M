/* Triplem VIP Inventory 2.0 - printer manager.
 *
 * One entrance for every print: printDoc(document, {kind: "receipt" | "a4" | "pdf"}).
 * The settings of the printer belong to this device (till); the look of receipts and invoices is shared by the business.
 *
 * Ways to print a receipt:
 *   dialog     the print window of the browser or of the Triplem Windows app: every printer Windows, macOS, Android or iOS knows
 *   usb        direct ESC/POS over WebUSB (Chrome, Edge); on Windows only when the printer uses the WinUSB driver
 *   serial     direct ESC/POS over a COM port, also Bluetooth printers paired as a COM port (Chrome, Edge on computers)
 *   bluetooth  direct ESC/POS over Bluetooth Low Energy (Chrome on Android, Windows, macOS)
 *   bridge     the Triplem Print Bridge, a small program on the Windows PC: any installed printer and network printers, without a window
 * Direct printing sends the receipt as a picture, so Arabic, Urdu and logos print on every ESC/POS printer.
 *
 * Printing never touches a sale: a sale is finished before anything is printed. A job that fails is kept with its reason
 * and can be printed again; the browser never tells a page whether paper came out, so "sent" is all that is claimed.
 */
(function () {
  "use strict";
  const I = () => window.TriplemInv2, Pr = () => window.TriplemInv2Print, Off = () => window.TriplemInv2Offline, Shell = () => window.TriplemInventoryV2Shell;
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const KEY = "triplem-inv2-printer-v1", BRIDGE = "http://127.0.0.1:17777";
  const ownerKey = () => { const u = (typeof state !== "undefined" ? state : null)?.sessionUser; return u ? (u.team_owner_id || u.id) : ""; };
  const DEFAULTS = { transport: "dialog", width: "", auto: true, auto_kind: "receipt", copies: 1, font: 1, margin: "", drawer: false, cut: true, baud: 9600, bridge_printer: "", feed: 3, name: "" };
  const S = { usb: null, port: null, ble: null, logo: "", chain: Promise.resolve() };

  function settings() { let d = {}; try { d = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (_) {} const s = { ...DEFAULTS, ...d }; s.width = Number(s.width) || (I().settings()?.receipt_width === "58" ? 58 : 80); return s; }
  function save(p) { let d = {}; try { d = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (_) {} d = { ...d, ...p }; localStorage.setItem(KEY, JSON.stringify(d)); return settings(); }
  const isWinApp = () => { try { return !!window.TriplemDesktop?.printHtml && document.documentElement.classList.contains("triplem-desktop"); } catch (_) { return false; } };
  const WAYS = [
    { key: "dialog", label: "Print window", hint: "Works with every installed printer. Choose the receipt printer once in the print window.", ok: () => true },
    { key: "bridge", label: "Print Bridge (Windows)", hint: "Prints at once, without a window, on any installed or network printer. Needs the small Triplem Print Bridge program on this PC.", ok: () => !/android|iphone|ipad|mac os/i.test(navigator.userAgent) },
    { key: "usb", label: "USB, direct", hint: "Chrome or Edge. On Windows most receipt printers are locked by their driver; use the Print Bridge there.", ok: () => !!navigator.usb },
    { key: "serial", label: "Serial / COM port", hint: "Chrome or Edge on a computer. Also for Bluetooth printers paired as a COM port.", ok: () => !!navigator.serial },
    { key: "bluetooth", label: "Bluetooth LE", hint: "Chrome on Android, Windows or macOS, for printers with Bluetooth Low Energy.", ok: () => !!navigator.bluetooth }
  ];

  // ---- logo as data, so it can be drawn and printed offline -----------------------------------------------
  async function loadLogo() {
    const own = I().config("logo"); if (own) { S.logo = own; return; }
    const url = I().boot()?.logo_url; if (!url) { S.logo = ""; return; }
    if (/^data:image\//.test(url)) { S.logo = url; return; }
    const k = `logo|${url}`, c = await Off()?.get("kv", k).catch(() => null); if (c?.v) { S.logo = c.v; return; }
    try { const b = await (await fetch(url)).blob(); if (!/^image\//.test(b.type) || b.size > 2e6) return; S.logo = await shrink(b, 420, 180); await Off()?.put("kv", { k, v: S.logo }); } catch (_) { S.logo = ""; }
  }
  async function shrink(blob, mw, mh, type = "image/png", q) {
    const u = URL.createObjectURL(blob);
    try { const img = await new Promise((r, j) => { const x = new Image(); x.onload = () => r(x); x.onerror = () => j(new Error("This picture cannot be read.")); x.src = u; });
      const f = Math.min(1, mw / img.naturalWidth, mh / img.naturalHeight), c = document.createElement("canvas"); c.width = Math.max(1, Math.round(img.naturalWidth * f)); c.height = Math.max(1, Math.round(img.naturalHeight * f)); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); return c.toDataURL(type, q);
    } finally { URL.revokeObjectURL(u); }
  }

  // ---- drawing a page (for direct printing and PDF) ----------------------------------------------------------
  async function draw(html, cssWidth, scale) {
    const frame = await Pr().frameWith("inv2DrawFrame", html, `${cssWidth}px`), doc = frame.contentDocument;
    try {
      doc.querySelectorAll("img").forEach(i => { if (!/^data:/.test(i.src)) i.remove(); });
      const h = Math.ceil(Math.max(doc.body.scrollHeight, doc.body.getBoundingClientRect().height)), css = [...doc.querySelectorAll("style")].map(s => s.textContent.replace(/@page\s*\{[^}]*\}/g, "")).join("\n").replace(/(^|[\s},])body(?=[\s{.:\[])/g, "$1.pgbody").replace(/:root/g, ".pgbody");
      const stops = [...doc.querySelectorAll("tr, .box, .tots > div, .top, .sign, .foot, .ln, .row, .break")].map(e => { const r = e.getBoundingClientRect(); return [r.top, r.bottom]; });
      const host = doc.createElement("div"); host.className = "pgbody"; host.innerHTML = doc.body.innerHTML; const st = doc.createElement("style"); st.textContent = css; host.prepend(st);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${cssWidth * scale}" height="${h * scale}" viewBox="0 0 ${cssWidth} ${h}"><foreignObject x="0" y="0" width="${cssWidth}" height="${h}">${new XMLSerializer().serializeToString(host)}</foreignObject></svg>`;
      const img = await new Promise((r, j) => { const x = new Image(); x.onload = () => r(x); x.onerror = () => j(new Error("This browser cannot draw the page. Use the print window instead.")); x.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg); });
      if (img.decode) await img.decode().catch(() => {});
      return { img, w: cssWidth, h, scale, stops };
    } finally { frame.remove(); }
  }
  async function receiptCanvas(html, width) {
    const dots = width === 58 ? 384 : 576, paper = width === 58 ? 48 : 72, css = Math.round(paper * 96 / 25.4), scale = dots / css;
    const p = await draw(html.replace(/width:\d+mm;font/, `width:${css}px;font`), css, scale), c = document.createElement("canvas"); c.width = dots; c.height = Math.ceil(p.h * scale); const g = c.getContext("2d", { willReadFrequently: true });
    g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(p.img, 0, 0, c.width, c.height); return c;
  }
  /** A4 (or receipt) pages as PDF. The text is part of a picture: it prints exactly as shown, but cannot be selected. */
  async function pdfOf(html, title, opt = {}) {
    const bar = window.TriplemPdfProgress?.begin?.(title || "PDF"); let ok = false;
    try { const r = await pdfPages(html, title, opt); ok = true; return r; } finally { try { bar?.finish?.(ok); } catch (_) {} }
  }
  async function pdfPages(html, title, opt) {
    if (opt.receipt) { const w = opt.receipt, css = Math.round(w * 96 / 25.4), p = await draw(html, css, 3), c = document.createElement("canvas"); c.width = css * 3; c.height = p.h * 3; const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(p.img, 0, 0, c.width, c.height); return I().pdf([{ canvas: c, w, h: p.h * 25.4 / 96 }], title); }
    const land = !!opt.landscape, W = land ? 297 : 210, H = land ? 210 : 297, m = 12, css = Math.round((W - 2 * m) * 96 / 25.4), room = (H - 2 * m) * 96 / 25.4, scale = 2, p = await draw(html, css, scale), pages = [];
    let y = 0;
    while (y < p.h - 1) {
      let end = Math.min(p.h, y + room); if (end < p.h) { const cut = p.stops.filter(([a, b]) => a < end && b > end && a > y + 40).map(x => x[0]); if (cut.length) end = Math.min(...cut); }
      const c = document.createElement("canvas"); c.width = Math.round(W * 96 / 25.4 * scale); c.height = Math.round(H * 96 / 25.4 * scale); const g = c.getContext("2d"), mp = m * 96 / 25.4 * scale; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
      g.save(); g.beginPath(); g.rect(0, mp, c.width, (end - y) * scale); g.clip(); g.drawImage(p.img, mp, mp - y * scale, p.w * scale, p.h * scale); g.restore(); pages.push({ canvas: c, w: W, h: H }); y = end;
    }
    if (pages.length > 1) pages.forEach((pg, i) => { const g = pg.canvas.getContext("2d"); g.fillStyle = "#64748b"; g.font = "18px Arial"; g.textAlign = "right"; g.fillText(`${i + 1} / ${pages.length}`, pg.canvas.width - 60, pg.canvas.height - 36); });
    return I().pdf(pages, title);
  }

  // ---- ESC/POS ---------------------------------------------------------------------------------------------
  function escpos(canvas, { cut = true, drawer = false, feed = 3 } = {}) {
    const out = [Uint8Array.of(27, 64)]; if (drawer) out.push(Uint8Array.of(27, 112, 0, 25, 250));
    if (canvas) {
      const w = canvas.width, h = canvas.height, px = canvas.getContext("2d").getImageData(0, 0, w, h).data, bw = Math.ceil(w / 8);
      for (let y0 = 0; y0 < h; y0 += 128) {
        const n = Math.min(128, h - y0), b = new Uint8Array(8 + bw * n); b.set([29, 118, 48, 0, bw & 255, bw >> 8, n & 255, n >> 8]);
        for (let y = 0; y < n; y++) for (let x = 0; x < w; x++) { const i = ((y0 + y) * w + x) * 4; if (px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114 < 160) b[8 + y * bw + (x >> 3)] |= 128 >> (x & 7); }
        out.push(b);
      }
      out.push(Uint8Array.of(27, 100, Math.max(0, Math.min(10, Number(feed) || 0)))); if (cut) out.push(Uint8Array.of(29, 86, 66, 0));
    }
    const all = new Uint8Array(out.reduce((a, x) => a + x.length, 0)); let at = 0; out.forEach(x => { all.set(x, at); at += x.length; }); return all;
  }

  // ---- ways to the printer --------------------------------------------------------------------------------------
  const BLE = ["000018f0-0000-1000-8000-00805f9b34fb", "49535343-fe7d-4ae5-8fa9-9fafd205e455", "e7810a71-73ae-499d-8c15-faa9aef0c3f2", "0000ff00-0000-1000-8000-00805f9b34fb", "0000ffe0-0000-1000-8000-00805f9b34fb"];
  const pause = ms => new Promise(r => setTimeout(r, ms));
  const late = (p, ms, m) => Promise.race([p, new Promise((_, j) => setTimeout(() => j(new Error(m)), ms))]);
  async function usbDevice(ask) { let d = S.usb && S.usb.opened !== undefined ? S.usb : (await navigator.usb.getDevices())[0]; if (!d && ask) d = await navigator.usb.requestDevice({ filters: [{ classCode: 7 }] }).catch(() => navigator.usb.requestDevice({ filters: [] })); if (!d) throw new Error("No USB printer is connected. Open Settings, Printer and press Connect."); return (S.usb = d); }
  const WAY = {
    async usb(bytes) {
      const d = await usbDevice(); if (!d.opened) await d.open(); if (!d.configuration) await d.selectConfiguration(1);
      const f = d.configuration.interfaces.map(i => ({ i, a: i.alternates.find(a => a.interfaceClass === 7 && a.endpoints.some(e => e.direction === "out")) || i.alternates.find(a => a.endpoints.some(e => e.direction === "out" && e.type === "bulk")) })).find(x => x.a);
      if (!f) throw new Error("This USB device is not a receipt printer.");
      if (!f.i.claimed) await d.claimInterface(f.i.interfaceNumber).catch(() => { throw new Error("Windows keeps this printer for its own driver. Use the Print Bridge or the print window."); });
      const ep = f.a.endpoints.find(e => e.direction === "out").endpointNumber; for (let i = 0; i < bytes.length; i += 8192) { const r = await late(d.transferOut(ep, bytes.subarray(i, i + 8192)), 15000, "The printer does not answer (paper, cover or power?)."); if (r.status !== "ok") throw new Error("The printer stopped accepting data."); }
    },
    async serial(bytes) {
      const p = S.port || (await navigator.serial.getPorts())[0]; if (!p) throw new Error("No COM port is chosen. Open Settings, Printer and press Connect."); S.port = p; if (!p.writable) await p.open({ baudRate: Number(settings().baud) || 9600, bufferSize: 16384 });
      const w = p.writable.getWriter(); try { for (let i = 0; i < bytes.length; i += 1024) await late(w.write(bytes.subarray(i, i + 1024)), 15000, "The printer does not answer (paper, cover or power?)."); } finally { w.releaseLock(); }
    },
    async bluetooth(bytes) {
      let d = S.ble; if (!d && navigator.bluetooth.getDevices) d = (await navigator.bluetooth.getDevices())[0]; if (!d) throw new Error("No Bluetooth printer is connected in this window. Open Settings, Printer and press Connect."); S.ble = d;
      const g = d.gatt.connected ? d.gatt : await late(d.gatt.connect(), 12000, "The Bluetooth printer cannot be reached."); let ch = null;
      for (const s of await g.getPrimaryServices()) { for (const c of await s.getCharacteristics()) if (c.properties.write || c.properties.writeWithoutResponse) { ch = c; break; } if (ch) break; } if (!ch) throw new Error("This Bluetooth device does not accept print data.");
      for (let i = 0; i < bytes.length; i += 180) { const b = bytes.slice(i, i + 180); if (ch.properties.writeWithoutResponse) { await ch.writeValueWithoutResponse(b); await pause(12); } else await ch.writeValue(b); }
    },
    async bridge(bytes) {
      const s = settings(); if (!s.bridge_printer) throw new Error("Choose the printer of the Print Bridge in Settings, Printer.");
      let r; try { r = await late(fetch(`${BRIDGE}/print?printer=${encodeURIComponent(s.bridge_printer)}`, { method: "POST", headers: { "content-type": "application/octet-stream" }, body: bytes, targetAddressSpace: "loopback" }), 20000, "timeout"); } catch (_) { throw new Error("The Triplem Print Bridge is not running on this PC."); }
      if (!r.ok) throw new Error((await r.text().catch(() => "")) || "The Print Bridge could not print."); 
    }
  };
  async function bridgePrinters() { try { const r = await late(fetch(`${BRIDGE}/printers`, { targetAddressSpace: "loopback" }), 4000, "timeout"); if (!r.ok) return null; return await r.json(); } catch (_) { return null; } }
  async function connect(way) {
    if (way === "usb") { S.usb = null; const d = await navigator.usb.requestDevice({ filters: [{ classCode: 7 }] }).catch(e => { if (e.name === "NotFoundError") throw new Error("No printer was chosen."); throw e; }); S.usb = d; return d.productName || "USB printer"; }
    if (way === "serial") { try { await S.port?.close?.(); } catch (_) {} S.port = await navigator.serial.requestPort().catch(() => { throw new Error("No port was chosen."); }); return "COM port"; }
    if (way === "bluetooth") { const d = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: BLE }).catch(() => { throw new Error("No printer was chosen."); }); S.ble = d; await d.gatt.connect(); return d.name || "Bluetooth printer"; }
    return "";
  }
  /** Honest state of the chosen way: ok, or what is missing. */
  async function check(way = settings().transport) {
    const w = WAYS.find(x => x.key === way); if (!w) return { ok: false, text: "Unknown" }; if (!w.ok()) return { ok: false, text: "Not possible in this browser" };
    if (way === "dialog") return { ok: true, text: isWinApp() ? "Ready: print window of the Windows app" : "Ready: print window of the browser" };
    if (way === "usb") { const d = (await navigator.usb.getDevices().catch(() => []))[0]; return d ? { ok: true, text: `Connected: ${d.productName || "USB printer"}` } : { ok: false, text: "No USB printer connected yet" }; }
    if (way === "serial") { const p = S.port || (await navigator.serial.getPorts().catch(() => []))[0]; return p ? { ok: true, text: "COM port chosen" } : { ok: false, text: "No COM port chosen yet" }; }
    if (way === "bluetooth") return S.ble ? { ok: true, text: `Connected: ${S.ble.name || "Bluetooth printer"}` } : { ok: false, text: "Connect the printer once after opening the app" };
    const l = await bridgePrinters(); return !l ? { ok: false, text: "The Print Bridge is not running on this PC" } : settings().bridge_printer ? { ok: true, text: `Running: ${settings().bridge_printer}` } : { ok: false, text: "Running. Choose a printer below" };
  }

  // ---- jobs --------------------------------------------------------------------------------------------------------
  const STATUS = { printing: ["Printing", "info"], sent: ["Sent to the printer", "ok"], window: ["Print window opened", "ok"], pdf: ["PDF saved", "ok"], failed: ["Failed", "bad"] };
  async function jobs() { const l = (await Off().all("jobs")).filter(j => j.owner === ownerKey()).sort((a, b) => b.at.localeCompare(a.at)); return l; }
  async function saveJob(j) { try { await Off().put("jobs", j); const l = await jobs(); for (const x of l.slice(120)) await Off().del("jobs", x.id); } catch (_) {} window.dispatchEvent(new CustomEvent("triplem:inv2-print", { detail: j })); }
  const docHtml = (doc, kind, o, s) => doc.html ? doc.html : kind === "receipt" ? Pr().receiptHtml(doc, { width: s.width, font: s.font, margin: s.margin === "" ? null : s.margin, copy: o.copy }) : doc.doc_type === "payment" ? Pr().paymentHtml(doc.payment || doc) : Pr().documentHtml(doc, doc.doc_type === "return" && doc.supplier ? "purchase_return" : doc.doc_type || "sale", { copy: o.copy });

  /** Prints a document. Resolves with the job; never throws, so a sale is never affected by a printer. */
  function printDoc(doc, o = {}) { const run = S.chain.then(() => doPrint(doc, o)); S.chain = run.catch(() => {}); return run; }
  async function doPrint(doc, o) {
    const s = { ...settings(), ...(o.use || {}) }, kind = o.kind || "receipt", way = kind === "a4" ? "dialog" : s.transport;
    const copy = o.copy ?? (!o.test && (o.reprint || Number(doc.printed) > 0)), copies = Math.min(9, Math.max(1, Number(o.copies || (kind === "receipt" ? s.copies : 1)) || 1));
    const job = o.job || { id: I().opId(), owner: ownerKey(), at: new Date().toISOString(), doc_no: doc.doc_no || "", doc_id: doc.id || null, kind, tries: 0 };
    Object.assign(job, { status: "printing", way, error: "", tries: (job.tries || 0) + 1, copies }); if (!o.job) job.box = await Off().seal(doc).catch(() => null);
    await saveJob(job);
    try {
      if (kind === "pdf") { I().download(await pdfOf(docHtml(doc, o.receipt ? "receipt" : "a4", { copy: false }, s), doc.doc_no || "Document", o.receipt ? { receipt: s.width } : {}), `${doc.doc_no || "document"}.pdf`); job.status = "pdf"; }
      else if (way === "dialog") { await Pr().print(docHtml(doc, kind, { copy }, s)); job.status = "window"; }
      else { const c = await receiptCanvas(docHtml(doc, kind, { copy }, s), s.width); for (let n = 0; n < copies; n++) await WAY[way](escpos(c, { cut: s.cut, feed: s.feed, drawer: n === 0 && s.drawer && !!o.drawer })); job.status = "sent"; }
    } catch (e) { job.status = "failed"; job.error = String(e?.message || e).slice(0, 200); }
    await saveJob(job);
    if (job.status !== "failed") { if (doc.id && kind !== "pdf" && Off().online() && I().upgraded()) I().rpc("app_inv2_print_note", { p_id: doc.id, p_kind: kind, p_device: Off().device(), p_copies: copies }).then(r => { if (r?.printed) doc.printed = r.printed; }).catch(() => {}); }
    else if (!o.quiet) failed(job, doc, o);
    return job;
  }
  function failed(job, doc, o) {
    Shell()?.notice?.({ tone: "bad", icon: "fa-print", title: "Not printed", text: `${job.doc_no ? `${job.doc_no}: ` : ""}${job.error} The sale is saved.`, actions: [["Try again", () => printDoc(doc, { ...o, job })], ["Print window", () => printDoc(doc, { ...o, job, use: { transport: "dialog" } })]] }) ?? Shell()?.toast(job.error);
  }
  async function retry(id, use) { const j = await Off().get("jobs", id); if (!j?.box) throw new Error("This job is no longer stored."); return printDoc(await Off().unseal(j.box), { kind: j.kind, job: j, copy: true, use }); }
  /** After checkout. The drawer opens only when cash was taken. */
  async function afterSale(doc) {
    const s = settings(); if (!s.auto) { if (s.drawer && s.transport !== "dialog" && (doc.payments || []).some(p => p.method === "cash")) openDrawer().catch(() => {}); return null; }
    return printDoc(doc, { kind: s.auto_kind === "a4" ? "a4" : "receipt", drawer: (doc.payments || []).some(p => p.method === "cash"), copy: false });
  }
  async function openDrawer() { const s = settings(); if (s.transport === "dialog") throw new Error("The cash drawer opens only with direct printing or the Print Bridge."); await WAY[s.transport](escpos(null, { drawer: true })); }
  function testDoc() {
    return { doc_type: "sale", doc_no: "TEST-000000", status: "completed", completed_at: new Date().toISOString(), location: { name: (I().activeLocations()[0] || {}).name }, cashier: Shell().context()?.user_name,
      lines: [{ description: "Printer test", qty: 1, unit_price: 10, discount: 0, line_total: 10 }, { description: "اختبار الطابعة", qty: 2, unit_price: 2.5, discount: 0, line_total: 5 }], subtotal: 14.29, tax_total: 0.71, total: 15, taxes: [{ rate: 5, net: 14.29, tax: 0.71 }], payments: [{ method: "cash", amount: 15, direction: "in" }], change_given: 5 };
  }

  // ---- settings card and history ------------------------------------------------------------------------------------
  async function renderCard(el) {
    const s = settings(), can = I().can("printers"), dis = can ? "" : " disabled";
    el.innerHTML = `<div class="inv2-card-head"><h2>Receipt printer of this device</h2><span class="inv2-badge muted" data-state>Checking…</span></div>
      <div class="inv2-ways" role="radiogroup" aria-label="How receipts are printed">${WAYS.map(w => { const ok = w.ok(); return `<label class="inv2-way${ok ? "" : " is-off"}"><input type="radio" name="way" value="${w.key}"${s.transport === w.key ? " checked" : ""}${ok && can ? "" : " disabled"}><span><strong>${w.label}</strong><small>${ok ? w.hint : "Not possible in this browser."}</small></span></label>`; }).join("")}</div>
      <div data-way></div>
      <form class="inv2-form-grid" data-pf novalidate>
        <label class="inv2-field">Paper<select class="inv2-input" name="width"${dis}><option value="80"${s.width === 80 ? " selected" : ""}>80 mm</option><option value="58"${s.width === 58 ? " selected" : ""}>58 mm</option></select></label>
        <label class="inv2-field">Copies<input class="inv2-input" name="copies" type="number" min="1" max="9" value="${esc(s.copies)}"${dis}><small>In the print window you choose the copies there.</small></label>
        <label class="inv2-field">Text size<select class="inv2-input" name="font"${dis}>${[[0.88, "Small"], [1, "Normal"], [1.15, "Large"], [1.3, "Extra large"]].map(([v, l]) => `<option value="${v}"${Number(s.font) === v ? " selected" : ""}>${l}</option>`).join("")}</select></label>
        <label class="inv2-field">Side margin (mm)<input class="inv2-input" name="margin" type="number" min="0" max="10" step="0.5" placeholder="${s.width === 58 ? 2 : 3}" value="${esc(s.margin)}"${dis}></label>
        <label class="inv2-check wide"><input type="checkbox" name="auto"${s.auto ? " checked" : ""}${dis}> Print automatically after every sale</label>
        <label class="inv2-field">Prints<select class="inv2-input" name="auto_kind"${dis}><option value="receipt"${s.auto_kind !== "a4" ? " selected" : ""}>Thermal receipt</option><option value="a4"${s.auto_kind === "a4" ? " selected" : ""}>A4 invoice</option></select></label>
        <label class="inv2-field">Feed lines before the cut<input class="inv2-input" name="feed" type="number" min="0" max="10" value="${esc(s.feed)}"${dis}></label>
        <label class="inv2-check"><input type="checkbox" name="cut"${s.cut ? " checked" : ""}${dis}> Cut the paper (direct printing)</label>
        <label class="inv2-check"><input type="checkbox" name="drawer"${s.drawer ? " checked" : ""}${dis}> Open the cash drawer on cash sales (direct printing)</label>
      </form>
      <div class="inv2-form-actions"><button type="button" class="inv2-btn primary" data-test><i class="fa-solid fa-receipt" aria-hidden="true"></i> Test print</button><button type="button" class="inv2-btn" data-view><i class="fa-solid fa-eye" aria-hidden="true"></i> Preview</button><button type="button" class="inv2-btn" data-drawer><i class="fa-solid fa-inbox" aria-hidden="true"></i> Open drawer</button></div>
      <h3 class="inv2-sub">Print history of this device</h3><div data-jobs></div>`;
    const stEl = el.querySelector("[data-state]"), wayBox = el.querySelector("[data-way]"), f = el.querySelector("[data-pf]");
    const paint = async () => { const c = await check(); stEl.textContent = c.text; stEl.className = `inv2-badge ${c.ok ? "ok" : "warn"}`; };
    const way = async () => {
      const k = settings().transport;
      if (k === "dialog") wayBox.innerHTML = `<p class="inv2-note">Tip for a till: start Chrome with <span class="mono">--kiosk-printing</span> and the window closes by itself; it then prints on the default Windows printer. In the print window choose the 80 mm or 58 mm paper, margins None and headers off.</p>`;
      else if (k === "bridge") {
        wayBox.innerHTML = `<div class="inv2-form-grid"><label class="inv2-field wide">Printer<select class="inv2-input" data-bp><option value="">Looking for the Print Bridge…</option></select></label><p class="inv2-note wide">1. <a class="inv2-link" href="Assets/inventory-v2/print-bridge/Triplem-Print-Bridge.zip" download>Download the Print Bridge</a> and unpack it. 2. Start "Start Print Bridge.cmd" (Windows asks nothing; the window stays open). 3. Come back here and choose the printer. Your browser may ask once to allow access to this PC: choose Allow.</p>
          <label class="inv2-field wide">or a network printer (IP address)<span class="inv2-input-group"><input class="inv2-input" data-ip placeholder="192.168.1.50" value="${esc(/^tcp:/.test(s.bridge_printer) ? s.bridge_printer.slice(6) : "")}"><button type="button" class="inv2-btn small" data-ip-ok>Use</button></span></label></div>`;
        const sel = wayBox.querySelector("[data-bp]"), l = await bridgePrinters(), cur = settings().bridge_printer;
        sel.innerHTML = l ? `<option value="">— choose —</option>` + [...l, ...(/^tcp:/.test(cur) ? [cur] : [])].map(n => `<option${n === cur ? " selected" : ""}>${esc(n)}</option>`).join("") : `<option value="">The Print Bridge is not running on this PC</option>`;
        sel.addEventListener("change", () => { save({ bridge_printer: sel.value }); paint(); });
        wayBox.querySelector("[data-ip-ok]").addEventListener("click", () => { const v = wayBox.querySelector("[data-ip]").value.trim(); if (!/^\d{1,3}(\.\d{1,3}){3}(:\d{1,5})?$/.test(v)) return Shell().toast("Enter the IP address of the printer, for example 192.168.1.50"); save({ bridge_printer: `tcp://${v.includes(":") ? v : v + ":9100"}` }); way(); paint(); });
      } else { wayBox.innerHTML = `<div class="inv2-form-actions"><button type="button" class="inv2-btn" data-conn><i class="fa-solid fa-plug" aria-hidden="true"></i> Connect</button>${k === "serial" ? `<label class="inv2-field inv2-field-inline">Speed<select class="inv2-input" data-baud>${[9600, 19200, 38400, 57600, 115200].map(v => `<option${Number(settings().baud) === v ? " selected" : ""}>${v}</option>`).join("")}</select></label>` : ""}</div>`;
        wayBox.querySelector("[data-conn]").addEventListener("click", async () => { try { save({ name: await connect(k) }); Shell().toast("Printer connected."); } catch (e) { Shell().toast(e.message || String(e)); } paint(); }); wayBox.querySelector("[data-baud]")?.addEventListener("change", e => save({ baud: Number(e.target.value) })); }
    };
    el.querySelectorAll("[name=way]").forEach(r => r.addEventListener("change", () => { save({ transport: r.value }); way(); paint(); }));
    f.addEventListener("change", () => { save({ width: f.width.value, copies: Math.min(9, Math.max(1, Number(f.copies.value) || 1)), font: Number(f.font.value), margin: f.margin.value, auto: f.auto.checked, auto_kind: f.auto_kind.value, feed: Number(f.feed.value), cut: f.cut.checked, drawer: f.drawer.checked }); Shell().toast("Printer settings saved on this device."); });
    el.querySelector("[data-test]").addEventListener("click", async () => { const j = await printDoc(testDoc(), { test: true }); if (j.status !== "failed") Shell().toast(j.status === "sent" ? "Sent to the printer. Check the paper." : "Print window opened."); });
    el.querySelector("[data-view]").addEventListener("click", () => preview(testDoc()));
    el.querySelector("[data-drawer]").addEventListener("click", () => openDrawer().then(() => Shell().toast("Command sent to the drawer.")).catch(e => Shell().toast(e.message)));
    way(); paint(); history(el.querySelector("[data-jobs]"));
  }
  async function history(box) {
    const l = (await jobs()).slice(0, 30); if (!l.length) { box.innerHTML = `<p class="inv2-note">Nothing was printed on this device yet.</p>`; return; }
    box.innerHTML = `<ul class="inv2-list">${l.map(j => { const [t, tone] = STATUS[j.status] || [j.status, "muted"]; return `<li><span class="inv2-list-icon"><i class="fa-solid ${j.kind === "receipt" ? "fa-receipt" : "fa-file-invoice"}" aria-hidden="true"></i></span><div><strong>${esc(j.doc_no || "Document")}</strong><small>${esc(I().dateTime(j.at))}${j.error ? ` · ${esc(j.error)}` : ""}</small></div><span class="inv2-badge ${tone}">${t}</span>${j.box ? `<button type="button" class="inv2-icon-btn small" data-again="${esc(j.id)}" title="Print again" aria-label="Print again"><i class="fa-solid fa-rotate-right" aria-hidden="true"></i></button>` : ""}</li>`; }).join("")}</ul>`;
    box.querySelectorAll("[data-again]").forEach(b => b.addEventListener("click", async () => { b.disabled = true; try { await retry(b.dataset.again); } catch (e) { Shell().toast(e.message); } history(box); }));
  }
  function preview(doc, kind = "receipt") {
    const s = settings(), html = docHtml(doc, kind, { copy: Number(doc.printed) > 0 }, s);
    I().dialog({ title: doc.doc_no || "Preview", subtitle: kind === "receipt" ? `${s.width} mm receipt` : "A4", wide: kind !== "receipt", body: `<div class="inv2-preview ${kind}"><iframe title="Preview" sandbox="allow-same-origin"></iframe></div>`,
      onOpen(f, d) {
        const fr = f.querySelector("iframe"); fr.srcdoc = kind === "receipt" ? html : html.replace("</style>", "body{padding:12mm}</style>"); fr.style.width = kind === "receipt" ? `${s.width}mm` : "210mm"; fr.addEventListener("load", () => { fr.style.height = `${fr.contentDocument.documentElement.scrollHeight + 4}px`; });
        const foot = f.querySelector(".inv2-dialog-foot"); foot.innerHTML = `<button type="button" class="inv2-btn" data-close-x>Close</button><button type="button" class="inv2-btn" data-pdf><i class="fa-solid fa-file-pdf" aria-hidden="true"></i> PDF</button><button type="button" class="inv2-btn primary" data-go><i class="fa-solid fa-print" aria-hidden="true"></i> Print</button>`;
        foot.querySelector("[data-close-x]").addEventListener("click", () => d.close(true)); foot.querySelector("[data-go]").addEventListener("click", () => { d.close(true); printDoc(doc, { kind }); }); foot.querySelector("[data-pdf]").addEventListener("click", () => printDoc(doc, { kind: "pdf", receipt: kind === "receipt" }));
      } });
  }

  window.addEventListener("triplem:inv2-boot", () => loadLogo().catch(() => {}));
  window.TriplemInv2Printer = { settings, save, printDoc, afterSale, retry, jobs, openDrawer, check, renderCard, preview, pdfOf, receiptCanvas, escpos, draw, shrink, loadLogo, logo: () => S.logo, testDoc, bridgePrinters, WAYS };
})();
