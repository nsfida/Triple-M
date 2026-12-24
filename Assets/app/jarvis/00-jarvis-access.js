/* Triplem VIP · JARVIS access (2026-12-23)
 *
 * The only JARVIS file every signed-in user downloads (a few KB). It asks the server once after
 * sign-in whether JARVIS is switched on for the account. Only then it shows the Home card and the
 * button next to the section name, and it loads the rest the first time JARVIS is opened.
 * The server is the authority: every JARVIS function checks the account again, so a forged
 * button opens nothing.
 */
(function (global) {
  "use strict";
  const V = "20261224-j2";
  const FILES = ["10-jarvis-brain.js", "20-jarvis-actions.js", "30-jarvis-core.js", "40-jarvis-voice.js", "50-jarvis-ui.js"].map(f => `Assets/app/jarvis/${f}`);
  const ADMIN = "Assets/app/jarvis/60-jarvis-admin.js", CSS = "Assets/jarvis/jarvis.css", ICON = "Assets/logo/icons/home/jarvis.svg";
  const st = () => (typeof state !== "undefined" ? state : null);
  const user = () => { const s = st(); return s && s.unlocked && s.sessionUser && !(typeof isGuestMode === "function" && isGuestMode()) ? s.sessionUser : null; };
  let status = null, owner = "", asking = null;

  const enabled = () => !!(status && status.allowed && user() && owner === String(user().id));
  const mainAdmin = () => { const u = user(); return !!(u && u.role === "admin" && u.is_protected === true); };

  async function refresh() {
    const u = user(); if (!u) { status = null; owner = ""; sync(); return null; }
    if (asking && asking.id === u.id) return asking.p;
    const p = (async () => {
      try { const r = await supabaseRpc("app_jarvis_status", {}, { offlineCache: false }); if (user()?.id === u.id) { status = r || null; owner = String(u.id); } }
      catch (_) { if (owner !== String(u.id)) status = null; }          // before migration 255 or while offline: JARVIS stays hidden
      finally { asking = null; }
      sync(); return status;
    })();
    asking = { id: u.id, p }; return p;
  }

  // ---- loading --------------------------------------------------------------------------------------
  const loaded = new Map();
  function get(src, css) {
    if (loaded.has(src)) return loaded.get(src);
    const p = new Promise((ok, no) => {
      const e = document.createElement(css ? "link" : "script");
      if (css) { e.rel = "stylesheet"; e.href = `${src}?v=${V}`; } else { e.src = `${src}?v=${V}`; e.async = false; }
      e.onload = () => ok(); e.onerror = () => { loaded.delete(src); e.remove(); no(new Error("JARVIS could not be loaded. Check your connection and try again.")); };
      document.head.appendChild(e);
    });
    loaded.set(src, p); return p;
  }
  const load = () => Promise.all([get(CSS, true), ...FILES.map(f => get(f))]);
  const fail = e => { const m = String(e?.message || e); if (typeof showToast === "function") showToast(m, "error"); else alert(m); };
  async function open(opts) { if (!enabled()) return; try { await load(); if (enabled()) global.TriplemJarvisUI.open(opts || {}); } catch (e) { fail(e); } }
  async function toggle() { if (global.TriplemJarvisUI?.isOpen?.()) global.TriplemJarvisUI.close(); else open(); }
  async function openAdmin(view) { if (!mainAdmin()) return; try { await load(); await get(ADMIN); global.TriplemJarvisAdmin.open(view); } catch (e) { fail(e); } }

  // ---- where JARVIS can be opened ------------------------------------------------------------------------
  function decorateHome(grid) {
    if (!grid || !enabled() || grid.querySelector('[data-workspace-tab="jarvis"]') || typeof global.workspaceHomeCardHtml !== "function") return;
    const tpl = document.createElement("template");
    tpl.innerHTML = global.workspaceHomeCardHtml({ key: "jarvis", rawKey: "jarvis", label: "JARVIS", copy: "Ask about your records, by voice or text, and let JARVIS prepare work for you." }).trim();
    const card = tpl.content.firstElementChild; let order = []; try { order = global.TriplemCardOrder?.home?.effectiveOrder?.() || []; } catch (_) {}
    const at = order.indexOf("jarvis"), later = new Set(at >= 0 ? order.slice(at + 1) : []), next = [...grid.querySelectorAll(":scope > [data-workspace-tab]")].find(el => later.has(el.dataset.workspaceTab));
    if (next) grid.insertBefore(card, next); else grid.appendChild(card);
    card.style.setProperty("--workspace-card-index", String([...grid.children].indexOf(card)));
  }
  function sync() {
    const on = enabled(), nav = document.getElementById("workspaceSectionNav"); let b = document.getElementById("jarvisNavBtn");
    if (on && nav && !b) {
      b = document.createElement("button"); b.type = "button"; b.id = "jarvisNavBtn"; b.className = "workspace-home-back jarvis-nav-btn"; b.title = "JARVIS (Alt+J)"; b.setAttribute("aria-label", "Open JARVIS");
      b.style.marginInlineStart = "auto"; b.innerHTML = '<i class="fa-solid fa-microphone-lines" aria-hidden="true"></i><span class="workspace-home-back-text">JARVIS</span>'; b.addEventListener("click", toggle); nav.appendChild(b);
    } else if (!on && b) b.remove();
    const tools = document.querySelector("#adminPanelContent .admin-panel-tools"); let a = document.getElementById("adminJarvisBtn");
    if (mainAdmin() && status && tools && !a) { a = document.createElement("button"); a.type = "button"; a.id = "adminJarvisBtn"; a.className = "btn ghost admin-tool-btn"; a.title = "Who may use JARVIS, training, skills, voice and engine."; a.innerHTML = '<i class="fa-solid fa-microphone-lines" aria-hidden="true"></i> JARVIS Control Center'; a.addEventListener("click", () => openAdmin()); tools.appendChild(a); }
    else if (a && !mainAdmin()) a.remove();
    const grid = document.getElementById("workspaceHomeGrid"), card = grid?.querySelector('[data-workspace-tab="jarvis"]');
    if (on && !card && document.body.classList.contains("workspace-home-active") && typeof renderWorkspaceHome === "function") renderWorkspaceHome(); else if (!on && card) card.remove();
    if (!on && global.TriplemJarvisCore?.S.status) { global.TriplemJarvisCore.reset(); global.TriplemJarvisUI?.close?.(); }
  }
  /** Called on sign-out: conversation, voice and engine connection end at once. */
  function reset() { status = null; owner = ""; try { global.TriplemJarvisCore?.reset(); global.TriplemJarvisUI?.close?.(); global.TriplemJarvisAdmin?.close?.(); } catch (_) {} sync(); }

  document.addEventListener("keydown", e => { if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.code === "KeyJ" && enabled()) { e.preventDefault(); toggle(); } });

  global.TriplemJarvis = Object.freeze({ version: V, icon: ICON, enabled, mainAdmin, status: () => status, refresh, open, openAdmin, toggle, decorateHome, reset });
})(window);
