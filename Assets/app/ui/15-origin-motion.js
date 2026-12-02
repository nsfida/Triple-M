/* Triplem VIP · Element-origin transitions (2026-12-02)
 *
 * One motion system for the whole app: whatever opens - a section from its Home card, a side panel
 * from a wallet card, a dialog from its button - grows out of the element that was clicked, and
 * shrinks back into it when it closes.
 *
 *   - Panels and dialogs keep their own position and size. The animation moves and clips them
 *     (transform + clip-path); it never scales them, so text and controls are not distorted.
 *   - Sections: the new section is revealed through a window that grows from the clicked card while
 *     a still copy of the previous screen fades out; going back, a still copy of the section
 *     shrinks into its card on Home.
 *   - Copies of screens are visual only: not clickable, not focusable, hidden from screen readers,
 *     and removed as soon as the animation ends.
 *   - When the original element is gone or off screen, the existing slide or a short fade is used.
 *   - Nothing animates when the system asks for reduced motion.
 *
 * Used by: ui/01-render-navigation.js activate() (wrapped below), ui/10-detail-panels.js and the
 * Admin user panel (".aum-root", watched below) and ui/09-side-sheets.js (dialogs and side sheets).
 */
(function initTriplemOriginMotion(global){
  "use strict";

  const OPEN_MS = 420, CLOSE_MS = 330, SECTION_OPEN_MS = 460, SECTION_CLOSE_MS = 380;
  const EASE_OPEN = "cubic-bezier(.2,.8,.2,1)", EASE_CLOSE = "cubic-bezier(.4,0,.2,1)";
  const mq = (() => { try { return global.matchMedia("(prefers-reduced-motion: reduce)"); } catch (_) { return null; } })();
  const enabled = () => !(mq && mq.matches) && typeof Element !== "undefined" && typeof Element.prototype.animate === "function";
  const small = () => (global.innerWidth || 1024) < 720;

  // ---- the element that started the action -------------------------------------------------
  const CARDS = ".wh2-card,.workspace-home-card,.aw-tile,.aw-kpi,.wallet-details-card,.summary,[data-wallet-id],[data-group-id],.tm-ta-wallet,tr,li";
  const ACTIVE = "button,a,[role=button],[role=tab],[tabindex]";
  let last = null;
  function pick(target){
    if (!(target instanceof Element)) return null;
    const vw = global.innerWidth || 1, vh = global.innerHeight || 1;
    const fits = el => { const r = el.getBoundingClientRect(); return r.width > 4 && r.height > 4 && r.width < vw * 0.92 && r.height < vh * 0.7; };
    const card = target.closest(CARDS);
    if (card && fits(card)) return card;
    const act = target.closest(ACTIVE);
    if (act && fits(act)) return act;
    return fits(target) ? target : null;
  }
  function remember(e){
    const el = pick(e.target);
    if (!el) return;
    last = { el, key: findKey(el), rect: snap(el.getBoundingClientRect()), radius: radiusOf(el), t: Date.now() };
  }
  // Lists are often re-rendered while a panel is open; this finds the same card again afterwards.
  const KEYS = ["data-wallet-details", "data-group-id", "data-wallet-id", "data-home-key", "data-aw-tool", "data-workspace-tab", "data-dp-act", "id"];
  function findKey(el){
    for (const k of KEYS) { const v = el.getAttribute(k); if (v) { const cls = [...el.classList].find(c => /card|tile/.test(c)) || ""; return { k, v, cls }; } }
    return null;
  }
  function refind(src){
    const key = src?.key; if (!key) return null;
    let sel; try { sel = `[${key.k}="${CSS.escape(key.v)}"]` + (key.cls ? "." + CSS.escape(key.cls) : ""); } catch (_) { return null; }
    return [...document.querySelectorAll(sel)].find(el => { const r = el.getBoundingClientRect(); return r.width > 2 && r.height > 2; }) || null;
  }
  document.addEventListener("click", remember, true);
  document.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") remember(e); }, true);
  function source(maxAge = 1200){ return last && Date.now() - last.t <= maxAge ? last : null; }
  function snap(r){ return { left: r.left, top: r.top, width: r.width, height: r.height, right: r.left + r.width, bottom: r.top + r.height }; }
  function radiusOf(el){ try { return Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 14, 28); } catch (_) { return 14; } }
  // The source's current position if it is still on screen, else where it was when clicked.
  function rectOf(src){
    if (!src) return null;
    const vw = global.innerWidth, vh = global.innerHeight;
    const ok = r => r && r.width > 2 && r.height > 2 && r.bottom > 0 && r.right > 0 && r.top < vh && r.left < vw;
    if (src.el && !src.el.isConnected) { const again = refind(src); if (again) src.el = again; }
    if (src.el?.isConnected) { const r = snap(src.el.getBoundingClientRect()); if (ok(r)) return r; }
    return null;
  }

  // ---- single element: grow from / shrink into a rectangle ---------------------------------------
  const running = new WeakMap();
  // The element's own CSS entrance (a pop or slide) would run under ours and skew the measurement.
  function quietCss(el){
    try { el.getAnimations().forEach(a => { if ((global.CSSAnimation && a instanceof CSSAnimation) || (global.CSSTransition && a instanceof CSSTransition)) a.cancel(); }); } catch (_) {}
  }
  function frames(target, from, radius){
    quietCss(target);
    const t = snap(target.getBoundingClientRect());
    if (!t.width || !t.height) return null;
    const dx = (from.left + from.width / 2) - (t.left + t.width / 2);
    const dy = (from.top + from.height / 2) - (t.top + t.height / 2);
    const ix = Math.max(0, (t.width - from.width) / 2), iy = Math.max(0, (t.height - from.height) / 2);
    const endRadius = parseFloat(getComputedStyle(target).borderTopLeftRadius) || 0;
    return [
      { transform: `translate(${dx}px, ${dy}px)`, clipPath: `inset(${iy}px ${ix}px ${iy}px ${ix}px round ${radius}px)`, opacity: .55 },
      { opacity: 1, offset: .35 },
      { transform: "translate(0px, 0px)", clipPath: `inset(0px 0px 0px 0px round ${endRadius}px)`, opacity: 1 }
    ];
  }
  function stop(el){ const a = running.get(el); if (a) { try { a.cancel(); } catch (_) {} running.delete(el); } }
  function grow(el, from, { radius = 16, duration } = {}){
    if (!enabled() || !el || !from) return null;
    stop(el);
    const kf = frames(el, from, radius); if (!kf) return null;
    const a = el.animate(kf, { duration: duration || (small() ? OPEN_MS - 60 : OPEN_MS), easing: EASE_OPEN });
    running.set(el, a);
    a.onfinish = a.oncancel = () => { if (running.get(el) === a) running.delete(el); };
    return a;
  }
  // Resolves when done (also when cancelled); false when it could not run (use the old animation).
  function shrink(el, to, { radius = 16, duration } = {}){
    if (!enabled() || !el || !to) return Promise.resolve(false);
    stop(el);
    const kf = frames(el, to, radius); if (!kf) return Promise.resolve(false);
    kf.reverse(); kf[1] = { opacity: 1, offset: .65 };
    const a = el.animate(kf, { duration: duration || (small() ? CLOSE_MS - 40 : CLOSE_MS), easing: EASE_CLOSE, fill: "forwards" });
    running.set(el, a);
    // The end frame is held (fill) until the caller has hidden the element and calls stop(el).
    return new Promise(res => { const end = () => res(true); a.onfinish = end; a.oncancel = end; });
  }

  // ---- side panels (".aum-root": detail panels and the Admin user panel) ------------------------
  function bindAum(root){
    if (!root || root._tmOrigin) return;
    root._tmOrigin = true;
    let src = null;
    const opened = () => {
      const panel = root.querySelector(".aum-panel"); if (!panel) return;
      root.classList.remove("tm-origin-closing");
      const s = source(); const from = rectOf(s);
      if (from) { src = s; root.classList.add("tm-origin"); grow(panel, from, { radius: s.radius }); }
      else { src = null; root.classList.remove("tm-origin"); stop(panel); }
    };
    const closed = () => {
      const panel = root.querySelector(".aum-panel"); if (!panel) return;
      const to = rectOf(src);
      if (!to || !root.classList.contains("tm-origin")) { root.classList.remove("tm-origin"); stop(panel); return; }
      root.classList.add("tm-origin-closing");
      shrink(panel, to, { radius: src.radius }).then(() => {
        if (root.classList.contains("is-open")) return;            // opened again meanwhile
        root.classList.remove("tm-origin", "tm-origin-closing");
        stop(panel);
      });
    };
    new MutationObserver(recs => {
      for (const r of recs) {
        const was = /\bis-open\b/.test(r.oldValue || ""), now = root.classList.contains("is-open");
        if (!was && now) opened(); else if (was && !now) closed();
      }
    }).observe(root, { attributes: true, attributeFilter: ["class"], attributeOldValue: true });
    // A panel created and opened in the same task is already open when it is first seen.
    if (root.classList.contains("is-open")) opened();
  }
  function scanAum(){ document.querySelectorAll(".aum-root").forEach(bindAum); }
  new MutationObserver(recs => { for (const r of recs) r.addedNodes.forEach(n => { if (n.nodeType === 1 && n.classList?.contains("aum-root")) bindAum(n); }); })
    .observe(document.documentElement, { childList: true, subtree: true });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", scanAum, { once: true }); else scanAum();

  // ---- still copies of a screen (sections) ---------------------------------------------------------
  // The copy keeps the original's ancestors (shallow, "display:contents"), so every stylesheet rule
  // that depends on #app, main or panel ancestors still applies; parts below the screen are dropped.
  function chainTo(el, stopAt){ const out = []; let p = el.parentElement; while (p && p !== stopAt && p !== document.body) { out.unshift(p); p = p.parentElement; } return out; }
  function prune(orig, copy, depth){
    if (depth > 6) return;
    const vh = global.innerHeight, oc = orig.children, cc = copy.children;
    if (oc.length !== cc.length) return;
    for (let i = cc.length - 1; i >= 0; i--) {
      const r = oc[i].getBoundingClientRect();
      if (r.height && (r.top > vh + 40 || r.bottom < -40)) cc[i].remove();
      else if (oc[i].children.length > 0) prune(oc[i], cc[i], depth + 1);
    }
  }
  function screenCopy(elements, { plate = true } = {}){
    const vh = global.innerHeight, vw = global.innerWidth;
    const host = document.createElement("div");
    host.className = "tm-origin-ghost";
    host.setAttribute("aria-hidden", "true"); host.inert = true;
    if (plate) {
      const cs = getComputedStyle(document.body), hs = getComputedStyle(document.documentElement);
      const bg = cs.backgroundColor !== "rgba(0, 0, 0, 0)" ? cs.backgroundColor : hs.backgroundColor;
      host.style.background = bg && bg !== "rgba(0, 0, 0, 0)" ? bg : "var(--bg, #fff)";
      if (cs.backgroundImage && cs.backgroundImage !== "none") { host.style.backgroundImage = cs.backgroundImage; host.style.backgroundSize = cs.backgroundSize; host.style.backgroundPosition = cs.backgroundPosition; }
    }
    const app = document.getElementById("app");
    let n = 0;
    for (const el of elements) {
      if (!el || !el.isConnected) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw) continue;
      let parent = host;
      for (const a of [app, ...chainTo(el, app)].filter(Boolean)) {
        const s = a.cloneNode(false);
        // Ids stay on the copy so "#app ...", "#workspaceHomeGrid > ..." rules still style it. The copy is
        // appended after the real page, so getElementById / querySelector keep finding the real elements.
        s.style.setProperty("display", "contents", "important");
        parent.appendChild(s); parent = s;
      }
      const c = el.cloneNode(true);
      try { prune(el, c, 0); } catch (_) {}
      c.querySelectorAll("[name]").forEach(x => x.removeAttribute("name"));
      const oc = el.querySelectorAll("canvas"), cc = c.querySelectorAll("canvas");
      cc.forEach((cv, i) => { const o = oc[i]; if (!o || !o.width) return; try { cv.width = o.width; cv.height = o.height; cv.getContext("2d").drawImage(o, 0, 0); } catch (_) {} });
      const set = (k, v) => c.style.setProperty(k, v, "important");
      set("position", "fixed"); set("left", `${r.left}px`); set("top", `${r.top}px`); set("width", `${r.width}px`); set("height", `${r.height}px`);
      set("margin", "0"); set("box-sizing", "border-box"); set("overflow", "hidden"); set("transform", "none"); set("animation", "none"); set("transition", "none");
      parent.appendChild(c); n++;
    }
    if (!n) return null;
    document.body.appendChild(host);
    return host;
  }
  // Clip window over several real elements (the section's parts), from a rectangle to the screen.
  function windowFrames(el, from, steps = 10, reverse = false){
    const e = el.getBoundingClientRect(), vw = global.innerWidth, vh = global.innerHeight;
    const ease = t => 1 - Math.pow(1 - t, 3);
    const out = [];
    for (let i = 0; i <= steps; i++) {
      const k = ease(i / steps);
      const W = { l: from.left * (1 - k), t: from.top * (1 - k), r: from.right + (vw - from.right) * k, b: from.bottom + (vh - from.bottom) * k };
      const inset = [Math.max(0, W.t - e.top), Math.max(0, e.right - W.r), Math.max(0, e.bottom - W.b), Math.max(0, W.l - e.left)];
      const rad = 16 * (1 - k);
      out.push({ clipPath: `inset(${inset.map(v => `${v.toFixed(1)}px`).join(" ")} round ${rad.toFixed(1)}px)`, offset: i / steps });
    }
    return reverse ? out.reverse().map((f, i, a) => ({ ...f, offset: i / (a.length - 1) })) : out;
  }

  // ---- sections ----------------------------------------------------------------------------------------
  const HOME = "home";
  let busy = null;                                      // { ghosts:[], anims:[] } of the running transition
  function finishNow(){
    if (!busy) return;
    busy.anims.forEach(a => { try { a.cancel(); } catch (_) {} });
    busy.ghosts.forEach(g => g.remove());
    busy = null;
  }
  const appVisible = () => { const a = document.getElementById("app"); return !!a && !a.classList.contains("hide") && a.offsetParent !== null; };
  const onHome = () => document.body.classList.contains("workspace-home-active") && !document.getElementById("workspaceHome")?.classList.contains("hide");
  const keyOf = tab => ["given", "received", "taken", "returned", "loans"].includes(String(tab)) ? "loans" : String(tab || "");
  function sectionParts(){
    const list = ["workspaceSectionNav", "mainOverview", "walletsOverviewSection"].map(id => document.getElementById(id))
      .filter(el => el && !el.classList.contains("hide") && getComputedStyle(el).display !== "none");
    const panel = document.querySelector("#app .panel.active");
    if (panel) list.push(panel);
    return list;
  }
  function currentKey(){
    if (onHome()) return HOME;
    const p = document.querySelector("#app .panel.active");
    return p ? keyOf(p.id.replace(/Panel$/, "")) : "";
  }
  function homeCard(key){
    const k = keyOf(key);
    return document.querySelector(`#workspaceHome [data-home-key="${CSS.escape(k)}"], #workspaceHome [data-workspace-tab="${CSS.escape(k)}"]`);
  }
  function wrapActivate(){
    const orig = global.activate;
    if (typeof orig !== "function" || orig._tmOrigin) return false;
    const wrapped = function(tab){
      finishNow();
      const from = currentKey();
      const to = tab === HOME ? HOME : keyOf(tab);
      if (!enabled() || !appVisible() || !from || from === to) return orig.apply(this, arguments);
      try {
        if (from === HOME) {
          // Home -> section: grow from the card
          const s = source(); const card = (s && s.el.closest?.("#workspaceHome") ? s.el : null) || homeCard(to);
          const rect = card ? snap(card.getBoundingClientRect()) : null;
          const ghost = screenCopy([document.getElementById("workspaceHome")], { plate: true });
          if (ghost && card) { const c = ghost.querySelector(`[data-home-key="${CSS.escape(card.dataset?.homeKey || "")}"]`); if (c) c.style.visibility = "hidden"; }
          const res = orig.apply(this, arguments);
          if (currentKey() === from) { ghost?.remove(); return res; }       // not allowed / not switched
          revealSection(rect, ghost, SECTION_OPEN_MS);
          return res;
        }
        if (to === HOME) {
          // section -> Home: the section shrinks back into its card
          const ghost = screenCopy(sectionParts(), { plate: true });
          const res = orig.apply(this, arguments);
          if (!onHome()) { ghost?.remove(); return res; }
          const card = homeCard(from);
          const vh = global.innerHeight;
          let rect = card ? snap(card.getBoundingClientRect()) : null;
          if (rect && (rect.bottom < 0 || rect.top > vh)) rect = null;
          if (!ghost) return res;
          collapseInto(ghost, rect, card);
          return res;
        }
        // section -> section (section switcher): the new section grows from the item clicked
        const s = source();
        const rect = s ? rectOf(s) : null;
        const ghost = screenCopy(sectionParts(), { plate: true });
        const res = orig.apply(this, arguments);
        if (currentKey() === from) { ghost?.remove(); return res; }
        revealSection(rect, ghost, SECTION_OPEN_MS - 60);
        return res;
      } catch (err) {
        finishNow();
        console.warn("Section transition skipped:", err);
        return currentKey() === from ? orig.apply(this, arguments) : undefined;
      }
    };
    wrapped._tmOrigin = true;
    global.activate = wrapped;
    return true;
  }
  function revealSection(rect, ghost, ms){
    const parts = sectionParts();
    const job = busy = { ghosts: ghost ? [ghost] : [], anims: [] };
    if (ghost) job.anims.push(ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: Math.round(ms * 0.62), easing: "ease-out", fill: "forwards" }));
    if (rect) {
      parts.forEach(el => job.anims.push(el.animate(windowFrames(el, rect), { duration: ms, easing: "linear" })));
      parts.forEach(el => job.anims.push(el.animate([{ opacity: .35 }, { opacity: 1, offset: .45 }, { opacity: 1 }], { duration: ms, easing: "ease-out" })));
    } else {
      parts.forEach(el => job.anims.push(el.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: Math.round(ms * 0.7), easing: EASE_OPEN })));
    }
    Promise.all(job.anims.map(a => a.finished.catch(() => {}))).then(() => { if (busy === job) finishNow(); });
  }
  function collapseInto(ghost, rect, card){
    const job = busy = { ghosts: [ghost], anims: [] };
    if (rect) {
      const vw = global.innerWidth, vh = global.innerHeight;
      const steps = [];
      for (let i = 0; i <= 10; i++) {
        const k = 1 - Math.pow(1 - i / 10, 3);
        const t = rect.top * k, l = rect.left * k, r = (vw - rect.right) * k, b = (vh - rect.bottom) * k;
        steps.push({ clipPath: `inset(${t.toFixed(1)}px ${r.toFixed(1)}px ${b.toFixed(1)}px ${l.toFixed(1)}px round ${(18 * k).toFixed(1)}px)`, opacity: i < 7 ? 1 : 1 - (i - 6) / 4, offset: i / 10 });
      }
      job.anims.push(ghost.animate(steps, { duration: SECTION_CLOSE_MS, easing: "linear", fill: "forwards" }));
      if (card) job.anims.push(card.animate([{ transform: "scale(.94)" }, { transform: "scale(.94)", offset: .7 }, { transform: "none" }], { duration: SECTION_CLOSE_MS + 120, easing: EASE_OPEN }));
    } else {
      job.anims.push(ghost.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(.985)" }], { duration: 240, easing: "ease-out", fill: "forwards" }));
    }
    Promise.all(job.anims.map(a => a.finished.catch(() => {}))).then(() => { if (busy === job) finishNow(); });
  }
  // activate() is defined by a script loaded before this one; wrap it once it exists.
  if (!wrapActivate()) {
    let tries = 0;
    const iv = setInterval(() => { if (wrapActivate() || ++tries > 80) clearInterval(iv); }, 100);
  }
  // A transition never outlives a hidden window or a resize.
  document.addEventListener("visibilitychange", () => { if (document.hidden) finishNow(); });
  global.addEventListener("resize", () => finishNow());

  global.TriplemOrigin = Object.freeze({ enabled, source, rectOf, grow, shrink, screenCopy, finishNow, _test: { pick, frames, windowFrames, keyOf } });
})(window);
