/* Triplem VIP Inventory 2.0 - barcode scanner for the whole application.
 *
 * USB and Bluetooth scanners in keyboard mode "type" a code very fast and usually end with Enter. One listener on the
 * window recognises such a burst in every section of Triplem VIP, tells it apart from a person typing, and opens the
 * point of sale with the product in the cart. What was being edited stays exactly as it was: characters the scanner put
 * into a field are taken out again and the section stays open behind the point of sale.
 *
 * Not taken over: fields that expect a code themselves (barcode, SKU, IMEI, serial ...), password fields, rich text
 * editors, an open window of Inventory 2.0, and anything typed slower than the limit set in Settings.
 */
(function () {
  "use strict";
  const KEY = "triplem-inv2-scanner-v1";
  const I = () => window.TriplemInv2, Shell = () => window.TriplemInventoryV2Shell, Pos = () => window.TriplemInv2Pos;
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const DEFAULTS = { on: true, everywhere: true, prefix: "", suffix: "enter", gap: 50, min: 4, sound: true };
  let C = null; const B = { text: "", at: 0, first: 0, max: 0, el: null, val: "", a: 0, b: 0, timer: 0 }; let spy = null, audio = null;
  function settings() { if (C) return C; let d = {}; try { d = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (_) {} return (C = { ...DEFAULTS, ...d }); }
  function save(p) { C = { ...settings(), ...p }; try { localStorage.setItem(KEY, JSON.stringify(C)); } catch (_) {} return C; }
  const app = () => (typeof state !== "undefined" ? state : null);
  const ready = () => !!(app()?.unlocked && app()?.sessionUser && window.TriplemInventoryV2?.v2Enabled?.());

  // A scanner sends key positions. With an Arabic or Urdu keyboard layout the letters would come out wrong: use the position then.
  function charOf(e) {
    if (e.key.length === 1 && e.key.charCodeAt(0) < 128) return e.key; if (e.key.length !== 1) return "";
    const c = e.code || ""; let m; if ((m = /^(?:Digit|Numpad)(\d)$/.exec(c))) return m[1]; if ((m = /^Key([A-Z])$/.exec(c))) return e.shiftKey ? m[1] : m[1].toLowerCase(); return { Minus: "-", Period: ".", Slash: "/", NumpadSubtract: "-", NumpadDecimal: "." }[c] || "";
  }
  const isField = el => !!el && (el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && !/^(checkbox|radio|button|submit|range|color|file)$/i.test(el.type)));
  const CODE_FIELD = /bar.?code|\bscan|sku|imei|serial|batch|\bcode\b|باركود/i;
  function leaveAlone(el) {
    if (!el) return false; if (el.isContentEditable || el.type === "password" || el.closest?.("[data-inv2-noscan]")) return true;
    if (isField(el) && !el.closest(".inv2-pos") && (el.closest("[data-inv2-scan-field]") || CODE_FIELD.test([el.name, el.id, el.placeholder, el.getAttribute("aria-label"), Object.keys(el.dataset).join(" ")].join(" ")))) return true;
    return !!Shell()?.root?.()?.querySelector(".inv2-dialog-wrap:not([data-through])");   // an open window handles its own keys
  }
  const reset = () => { B.text = ""; clearTimeout(B.timer); };

  function onKey(e) {
    if (e.isTrusted === false && !window.__inv2ScanTest) return; const s = settings(); if (!s.on || e.ctrlKey || e.altKey || e.metaKey || e.isComposing) { if (e.ctrlKey || e.metaKey) reset(); return; }
    if (e.key === "Shift" || e.key === "CapsLock") return; if (e.repeat) return reset();
    const now = e.timeStamp || performance.now(), gap = now - B.at, end = (s.suffix === "enter" && e.key === "Enter") || (s.suffix === "tab" && e.key === "Tab");
    if (end) { if (B.text && gap <= Math.max(s.gap * 2, 120) && finish(e)) { e.preventDefault(); e.stopImmediatePropagation(); } reset(); return; }
    const ch = charOf(e); if (!ch) return reset();
    if (!B.text || gap > s.gap) {                                                    // a new burst: remember the field as it was
      const el = document.activeElement; Object.assign(B, { text: ch, first: now, max: 0, el, val: isField(el) ? el.value : null, a: 0, b: 0 }); try { B.a = el.selectionStart; B.b = el.selectionEnd; } catch (_) {}
    } else { B.text += ch; B.max = Math.max(B.max, gap); }
    B.at = now;
    if (s.suffix === "none") { clearTimeout(B.timer); B.timer = setTimeout(() => { finish(null); reset(); }, Math.max(s.gap * 2, 100)); }
  }
  function finish(e) {
    const s = settings(); let code = B.text; const el = B.el, avg = B.text.length > 1 ? (B.at - B.first) / (B.text.length - 1) : 999;
    if (s.prefix) { if (!code.startsWith(s.prefix)) return false; code = code.slice(s.prefix.length); }
    code = code.trim(); if (code.length < s.min || avg > s.gap) return false;
    if (spy) { const f = spy; restore(el); f({ code, avg: Math.round(avg), max: Math.round(B.max), end: e ? e.key : "" }); return true; }
    if (!ready() || leaveAlone(el)) return false;
    const inside = Shell()?.isOpen?.(); if (!inside && !s.everywhere) return false;
    if (!inside && blocked()) return false;
    restore(el); scan(code); return true;
  }
  // Another full-screen step (sign-in, lock, security check) is never covered.
  const blocked = () => ["lockScreen"].some(id => document.getElementById(id)?.getClientRects().length) || !!document.querySelector("[data-blocks-scanner]");
  function restore(el) {
    if (B.val === null || !isField(el) || !el.isConnected || el.value === B.val) return;
    const set = Object.getOwnPropertyDescriptor(el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, "value").set; set.call(el, B.val);
    try { el.setSelectionRange(B.a, B.b); } catch (_) {} el.dispatchEvent(new Event("input", { bubbles: true }));
  }

  let line = Promise.resolve();
  function scan(code) { line = line.then(() => Pos().scanAnywhere(code)).catch(e => { console.error(e); beep(false); }); return line; }       // fast scans are handled one after the other

  function beep(good = true) {
    if (!settings().sound) return;
    try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === "suspended") audio.resume(); const tone = (f, at, d, v) => { const o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = f; o.type = good ? "sine" : "square"; g.gain.setValueAtTime(v, audio.currentTime + at); g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + at + d); o.connect(g); g.connect(audio.destination); o.start(audio.currentTime + at); o.stop(audio.currentTime + at + d + 0.02); };
      if (good) tone(1180, 0, 0.09, 0.07); else { tone(260, 0, 0.16, 0.05); tone(200, 0.2, 0.22, 0.05); } } catch (_) {}
  }

  // ---- camera (phones and tablets whose browser can read barcodes itself) ------------------------------------
  const cameraOk = () => "BarcodeDetector" in window && !!navigator.mediaDevices?.getUserMedia;
  async function camera(onCode) {
    const d = I().dialog({ title: "Scan with the camera", subtitle: "Hold the barcode in the frame", body: `<div class="inv2-cam"><video playsinline muted></video><span></span></div><p class="inv2-note" data-camtext>Starting the camera…</p>` });
    const v = d.el.querySelector("video"), note = d.el.querySelector("[data-camtext]"); let stream = null, live = true, last = "", lastAt = 0; const stop = () => { live = false; stream?.getTracks().forEach(t => t.stop()); };
    new MutationObserver((_, o) => { if (!d.el.isConnected) { stop(); o.disconnect(); } }).observe(Shell().root(), { childList: true });
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } } }); if (!live) return stop(); v.srcObject = stream; await v.play(); note.textContent = "The picture stays on this device.";
      const all = await BarcodeDetector.getSupportedFormats(), det = new BarcodeDetector({ formats: all.filter(f => /ean|upc|code_|qr|itf/.test(f)) });
      while (live) { const r = await det.detect(v).catch(() => []), c = r[0]?.rawValue; if (c && (c !== last || Date.now() - lastAt > 1800)) { last = c; lastAt = Date.now(); note.textContent = c; if (onCode(c) === false) { d.close(true); return; } } await new Promise(x => setTimeout(x, 140)); }
    } catch (e) { note.textContent = /denied|NotAllowed/i.test(String(e)) ? "The camera is blocked. Allow it in the browser settings of this site." : `The camera cannot be used: ${e.message || e}`; }
  }

  // ---- settings card with a test field -----------------------------------------------------------------------------
  function renderCard(el) {
    const s = settings();
    el.innerHTML = `<div class="inv2-card-head"><h2>Barcode scanner of this device</h2><span class="inv2-badge ${s.on ? "ok" : "muted"}" data-on-badge>${s.on ? "On" : "Off"}</span></div>
      <form class="inv2-form-grid" data-sf novalidate>
        <label class="inv2-check wide"><input type="checkbox" name="on"${s.on ? " checked" : ""}> Use the scanner</label>
        <label class="inv2-check wide"><input type="checkbox" name="everywhere"${s.everywhere ? " checked" : ""}> Listen in every section of Triplem VIP (a scan opens the point of sale)</label>
        <label class="inv2-check wide"><input type="checkbox" name="sound"${s.sound ? " checked" : ""}> Sound after a scan</label>
        <label class="inv2-field">Ends with<select class="inv2-input" name="suffix"><option value="enter"${s.suffix === "enter" ? " selected" : ""}>Enter (usual)</option><option value="tab"${s.suffix === "tab" ? " selected" : ""}>Tab</option><option value="none"${s.suffix === "none" ? " selected" : ""}>Nothing</option></select></label>
        <label class="inv2-field">Starts with<input class="inv2-input" name="prefix" maxlength="6" value="${esc(s.prefix)}" placeholder="Nothing"><small>Only if the scanner sends characters before the code.</small></label>
        <label class="inv2-field">Longest pause between characters (ms)<input class="inv2-input" name="gap" type="number" min="15" max="150" value="${s.gap}"><small>Higher for slow Bluetooth scanners.</small></label>
        <label class="inv2-field">Shortest code<input class="inv2-input" name="min" type="number" min="3" max="20" value="${s.min}"></label>
      </form>
      <div class="inv2-scan-test" data-test><button type="button" class="inv2-btn primary" data-go><i class="fa-solid fa-barcode" aria-hidden="true"></i> Test the scanner</button><div data-out class="inv2-note">Press the button, then scan any product.</div></div>
      <p class="inv2-note">Reads EAN-13, EAN-8, UPC, Code 128, Code 39 and QR codes: every code the scanner itself can read. The scanner must be in keyboard (HID) mode.</p>`;
    const f = el.querySelector("[data-sf]"), out = el.querySelector("[data-out]");
    f.addEventListener("submit", e => e.preventDefault());
    f.addEventListener("change", () => { save({ on: f.on.checked, everywhere: f.everywhere.checked, sound: f.sound.checked, suffix: f.suffix.value, prefix: f.prefix.value, gap: Math.min(150, Math.max(15, Number(f.gap.value) || 50)), min: Math.min(20, Math.max(3, Number(f.min.value) || 4)) }); el.querySelector("[data-on-badge]").textContent = f.on.checked ? "On" : "Off"; Shell().toast("Scanner settings saved on this device."); });
    el.querySelector("[data-go]").addEventListener("click", ev => {
      ev.currentTarget.blur(); out.innerHTML = `<i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> Waiting for a scan…`; const old = { ...settings() }; C = { ...old, on: true, gap: 150, min: 3, prefix: "" };
      const t = setTimeout(() => { spy = null; C = null; out.textContent = "Nothing arrived. Check that the scanner is in keyboard mode and ends with the key chosen above."; }, 15000);
      spy = r => { clearTimeout(t); spy = null; C = null; beep(true); const want = Math.min(150, Math.max(30, r.max * 2 + 10));
        out.innerHTML = `<strong class="mono">${esc(r.code)}</strong> · ${r.code.length} characters · ${r.avg} ms between characters (longest ${r.max} ms).${old.prefix && !r.code.startsWith(old.prefix) ? " The code does not start with the characters set above." : ""} ${r.max > old.gap ? `<button type="button" class="inv2-link" data-use>Set the pause to ${want} ms</button>` : "The scanner works with these settings."}`;
        out.querySelector("[data-use]")?.addEventListener("click", () => { save({ gap: want }); renderCard(el); Shell().toast("Scanner settings saved on this device."); }); };
    });
  }

  if (!window.__inv2ScannerBound) { window.__inv2ScannerBound = true; window.addEventListener("keydown", onKey, true); window.addEventListener("blur", reset); }     // one listener, even if the file is loaded twice
  window.TriplemInv2Scanner = { settings, save, scan, beep, camera, cameraOk, renderCard, _onKey: onKey };
})();
