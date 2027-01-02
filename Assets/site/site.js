/* Triplem VIP public website (2027-01-02): navigation, scroll presentation, pricing, dialogs, support
 * and the liquid glass of every control. It never reads what people type: forms, sign-in and account
 * rules stay in Assets/app, which is started on demand (see the loader in index.html). */
(() => {
  "use strict";
  const d = document, w = window, root = d.documentElement, App = w.TVApp;
  const $ = (s, r = d) => r.querySelector(s), $$ = (s, r = d) => [...r.querySelectorAll(s)];
  const site = $("#tvSite");
  if (!site || !App) return;
  const calm = w.matchMedia("(prefers-reduced-motion: reduce)");
  const rtl = d.dir === "rtl", clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t;
  const ease = t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const wide = () => w.innerWidth > 820;
  const fine = w.matchMedia("(pointer: fine)");

  /* ── 1. Glass: one place for every setting ─────────────────────────────────────────────────── */
  // Variants: Clear, Regular, Tinted, Frosted, Elevated, Minimal. Names follow Assets/site/glass-src/kit.
  const SPRING = { panel: { omega: 15, zeta: .74 }, size: { omega: 17, zeta: .68 }, text: { omega: 20, zeta: 1 } };
  const REGULAR = { bendMode: "bezel", bendDepth: .7, refraction: 2.6, dispersion: .4, rimShine: 1, zoom: 1.02, saturation: 1.35, shadow: .7, shadowSoftness: 1.2, light: .6, rim: 1.5, frame: true };
  const ELEVATED = { ...REGULAR, light: 0, bendDepth: .4, shadow: 1.4, shadowSoftness: 1.8 };
  const GLASS = {
    nav:    { surface: "liquid", tint: .62, blur: 3.5, swell: false, optics: REGULAR },                       // Regular
    tint:   { material: "tinted", pull: true },                                                               // Tinted
    button: { surface: "hybrid", pull: true },                                                                // Clear
    round:  { surface: "liquid", tint: .45, blur: 1.6, pull: true, optics: { ...REGULAR, bendDepth: .9 } },   // Clear
    panel:  { surface: "liquid", tint: .93, blur: 9, swell: false, optics: ELEVATED, slack: { x: 60, y: 60 } }, // Elevated
    card:   { surface: "liquid", tint: .88, blur: 7, swell: false, optics: ELEVATED },                        // Frosted
    dialog: { surface: "liquid", tint: .88, blur: 9, swell: false, optics: { ...ELEVATED, shadow: 1.8 } },    // Frosted
    track:  { surface: "hybrid", swell: false, optics: { pointerLight: false } }
  };
  let Kit = null, glassOff = false;
  const live = new Map(); // host → its glass
  function canGlass() {
    if (/[?&]glass=0\b/.test(location.search)) return false;
    const force = /[?&]glass=1\b/.test(location.search), nav = navigator;
    if (w.matchMedia("(prefers-reduced-transparency: reduce)").matches || w.matchMedia("(prefers-contrast: more)").matches || w.matchMedia("(forced-colors: active)").matches) return false;
    if (!force && (nav.connection?.saveData || (nav.deviceMemory && nav.deviceMemory < 3) || (nav.hardwareConcurrency && nav.hardwareConcurrency < 3))) return false;
    try {
      const gl = d.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: !force });
      if (!gl) return false;
      const info = gl.getExtension("WEBGL_debug_renderer_info"), name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      return force || !/swiftshader|llvmpipe|softpipe|basic render|software/i.test(name);
    } catch (_) { return false; }
  }
  function glass(host, kind, extra) {
    if (!Kit || glassOff || !host || live.has(host)) return live.get(host) || null;
    try { const g = Kit.layer(host, { ...GLASS[kind || host.dataset.glass], ...extra }); live.set(host, g); return g; } catch (_) { return null; }
  }
  const unglass = host => { live.get(host)?.remove(); live.delete(host); };
  const measure = host => { if (live.has(host)) host.dispatchEvent(new Event("glass-measure")); };
  function startGlass() {
    if (startGlass.on) return; startGlass.on = 1;
    if (!canGlass()) { root.dataset.tvGlass = "css"; return; }
    const s = d.createElement("script");
    s.src = d.currentScript?.dataset.glass || glassSrc; s.async = true;
    s.onload = () => {
      Kit = w.TVGlassKit;
      if (!Kit?.ready()) { Kit = null; root.dataset.tvGlass = "css"; return; }
      $("#tvGlassCss")?.setAttribute("data-tv", "site");
      root.dataset.tvGlass = "webgl";
      const own = $$("[data-glass]", site).filter(h => !h.matches("[data-glass=panel],[data-glass=card]"));
      // A few at a time, so the page never stutters while the glass arrives.
      const next = () => { own.splice(0, 2).forEach(h => glass(h)); if (own.length) w.requestAnimationFrame(next); else { segments.forEach(f => f()); watchSpeed(); } };
      next();
      w.dispatchEvent(new Event("tv:glass"));
    };
    s.onerror = () => { root.dataset.tvGlass = "css"; };
    d.head.append(s);
  }
  const glassSrc = d.currentScript?.dataset.glass || "Assets/site/glass.js";
  // Adaptive quality: glass that makes scrolling slow on this device gives way to the CSS look.
  function watchSpeed() {
    let last = 0, n = 0, slow = 0, on = false;
    const tick = t => { if (last) { n++; if (t - last > 34) slow++; } last = t; if (n >= 90) { if (slow > 45) { glassOff = true; [...live.keys()].forEach(unglass); lenses.forEach(l => l.remove()); lenses.length = 0; root.dataset.tvGlass = "css"; } return; } if (performance.now() - moved < 160) requestAnimationFrame(tick); else on = false; };
    w.addEventListener("scroll", () => { moved = performance.now(); if (!on && n < 90) { on = true; last = 0; requestAnimationFrame(tick); } }, { passive: true });
  }
  let moved = 0;

  /* ── 2. Springs for things that grow (drop-down sheets, menu) ──────────────────────────────── */
  function spring(s, to, { omega, zeta }, dt) {
    let left = dt; while (left > 0) { const h = Math.min(left, 1 / 240); s.v += (-2 * zeta * omega * s.v - omega * omega * (s.x - to)) * h; s.x += s.v * h; left -= h; }
    if (Math.abs(s.x - to) < .25 && Math.abs(s.v) < 4) { s.x = to; s.v = 0; return false; } return true;
  }
  const drop = $("#tvDrop"), nav = $("#tvNav"), top = $(".tv-top"), D = { name: "", trigger: null, s: null, to: null, raf: 0, last: 0, at: 0, closing: false };
  const rectOf = el => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: Math.min(r.height / 2, 30) }; };
  function paintDrop() {
    const s = D.s; drop.style.transform = `translate(${s.x.x}px,${s.y.x}px)`;
    drop.style.width = `${Math.max(8, s.w.x)}px`; drop.style.height = `${Math.max(8, s.h.x)}px`; drop.style.borderRadius = `${Math.max(4, Math.min(s.r.x, s.h.x / 2))}px`; measure(drop);
  }
  function stepDrop(now) {
    const dt = Math.min(.032, (now - D.last) / 1000 || .016); D.last = now; let on = false;
    for (const k of ["x", "y", "w", "h", "r"]) on = spring(D.s[k], D.to[k], k === "x" || k === "y" ? SPRING.panel : SPRING.size, dt) || on;
    paintDrop();
    if (on) D.raf = requestAnimationFrame(stepDrop);
    else { D.raf = 0; if (D.closing) { drop.hidden = true; D.closing = false; unglass(drop); } }
  }
  function goDrop(to) {
    D.to = to;
    if (calm.matches) { for (const k in to) D.s[k] = { x: to[k], v: 0 }; paintDrop(); if (D.closing) { drop.hidden = true; D.closing = false; unglass(drop); } return; }
    if (!D.raf) { D.last = performance.now(); D.raf = requestAnimationFrame(stepDrop); }
  }
  function openDrop(name, trigger, byKey) {
    const fresh = drop.hidden, menu = name === "menu", panel = $(`[data-tv-panel="${name}"]`, drop);
    if (!panel) return;
    $$("[data-tv-drop]").forEach(b => b.setAttribute("aria-expanded", String(b === trigger)));
    if (fresh) { const r = rectOf(menu ? nav : trigger); D.s = Object.fromEntries(Object.entries(r).map(([k, x]) => [k, { x, v: 0 }])); drop.hidden = false; }
    D.closing = false; if (D.name !== name) D.at = performance.now(); D.name = name; D.trigger = trigger;
    $$(".tv-panel", drop).forEach(p => { if (p !== panel && !p.hidden) { p.style.opacity = 0; p.inert = true; setTimeout(() => { if (D.name !== p.dataset.tvPanel) p.hidden = true; }, 200); } });
    panel.hidden = false; panel.inert = false; panel.style.width = menu ? `${w.innerWidth - 24}px` : ""; panel.style.maxWidth = `${w.innerWidth - 24}px`;
    const pw = panel.offsetWidth, ph = panel.offsetHeight, n = rectOf(nav), t = trigger?.offsetParent ? rectOf(trigger) : n;
    const x = menu || !wide() ? (w.innerWidth - Math.min(pw, w.innerWidth - 24)) / 2 : clamp(t.x + t.w / 2 - pw / 2, n.x, n.x + n.w - pw);
    panel.style.opacity = 0; panel.style.transform = "scale(.97)"; panel.style.filter = "blur(4px)";
    requestAnimationFrame(() => setTimeout(() => { panel.style.opacity = 1; panel.style.transform = "none"; panel.style.filter = "none"; }, fresh ? 90 : 30));
    root.classList.toggle("tv-menu", menu); nav.classList.toggle("is-merged", menu);
    goDrop({ x, y: menu ? n.y : n.y + n.h + 10, w: Math.min(pw, w.innerWidth - 24), h: Math.min(ph, w.innerHeight - (menu ? 20 : n.y + n.h + 24)), r: 30 });
    if (fresh) { paintDrop(); glass(drop); }
    if (byKey) setTimeout(() => $("a,button,select", panel)?.focus({ preventScroll: true }), 140);
    drop.firstElementChild.style.overflowY = ph > w.innerHeight - 90 ? "auto" : "hidden";
  }
  function closeDrop(focus) {
    if (drop.hidden || D.closing) return;
    const t = D.trigger?.offsetParent ? D.trigger : nav, r = rectOf(D.name === "menu" ? nav : t);
    $$("[data-tv-drop]").forEach(b => b.setAttribute("aria-expanded", "false"));
    $$(".tv-panel", drop).forEach(p => { p.style.opacity = 0; p.inert = true; });
    root.classList.remove("tv-menu"); nav.classList.remove("is-merged"); D.closing = true; if (focus) D.trigger?.focus?.(); D.name = ""; goDrop(r);
  }

  /* ── 3. Opening the workspace, sign-in and sign-up ──────────────────────────────────────────── */
  const busy = (el, on) => { if (!el) return; on ? el.setAttribute("aria-busy", "true") : el.removeAttribute("aria-busy"); };
  const signIn = $("#signInOverlay");
  let scrollWas = 0;
  function need(el) {
    if (App.ready) return Promise.resolve();
    busy(el, true);
    return App.load().then(() => busy(el, false), () => { busy(el, false); const e = $("#lockError"); if (e && signIn && !signIn.classList.contains("hide")) { e.textContent = "Could not open the workspace. Check your connection, then reload the page."; e.classList.add("show"); } else say("Could not open the workspace. Check your connection, then reload the page."); throw new Error("offline"); });
  }
  function openSignIn() {
    closeDrop(); closeHelp();
    if (App.ready && typeof w.openSignInOverlay === "function") w.openSignInOverlay();
    else { signIn.classList.remove("hide"); signIn.setAttribute("aria-hidden", "false"); App.load().catch(() => {}); }
    sync();
    const f = $("#zipUsernameInput"); setTimeout(() => f && !f.value ? f.focus({ preventScroll: true }) : $("#zipPasswordInput")?.focus({ preventScroll: true }), fine.matches ? 60 : 420);
  }
  function openTrial(el, plan) { closeDrop(); closeHelp(); closeDialogs(); need(el).then(() => w.openTrialSignupModal(plan || "free")).then(sync).catch(() => {}); }
  function openSection(el, key) { closeDrop(); need(el).then(() => { w.openLandingContentOverlay(key); sync(); }).catch(() => {}); }

  // Which face is on screen: the public page, a sign-in dialog, or the workspace.
  const OPEN = '#signInOverlay,.modal,[class*="overlay"],[role="dialog"]', quiet = new WeakSet();
  const isOpen = el => el.matches(OPEN) && !el.matches(".tvd,#lockScreen,#landingLiveChatPanel,#authResumeSplash") && !el.hidden && !el.classList.contains("hide") && el.getAttribute("aria-hidden") !== "true" && !quiet.has(el);
  // While the workspace's styles are on, an element counts only if it can really be seen.
  const seen = el => { if (App.view() === "site") return true; const c = getComputedStyle(el); return c.display !== "none" && c.visibility !== "hidden" && !(c.opacity === "0" && c.pointerEvents === "none") && el.offsetWidth + el.scrollWidth > 0; };
  const unlocked = () => { try { return !!state.unlocked; } catch (_) { return false; } };
  function sync() {
    const app = $("#app"), signedIn = app && !app.classList.contains("hide"), resuming = root.classList.contains("auth-resuming");
    const was = App.view(), dialog = !signedIn && [...d.body.children].some(el => isOpen(el) && seen(el));
    // Signed in, the workspace is about to appear: the public page does not come back in between.
    if (!signedIn && !dialog && unlocked()) return;
    const next = signedIn || (resuming && !dialog) ? "app" : dialog ? "auth" : "site";
    if (next === was) return;
    if (was === "site") scrollWas = w.scrollY;
    if (next === "site") [...d.body.children].forEach(el => { if (isOpen(el)) quiet.add(el); });
    App.show(next); setTimeout(glassAuth, 30);
    if (next === "site") { d.body.style.overflow = ""; w.scrollTo({ top: was === "auth" ? scrollWas : 0, behavior: "instant" }); story?.layout(); }
    else if (next === "auth") w.scrollTo({ top: 0, behavior: "instant" });
  }
  // The sheet of every sign-in step is the same frosted glass; typed text is never part of its picture
  // (the kit draws only what lies behind a surface, and the sheet is skipped with everything inside it).
  const SHEETS = ".tva-card,.modal>.modal-dialog,.two-factor-login-card", GO = "#unlockBtn,#trialSignupNext,#trialSignupSave";
  const sheets = new Set();
  function glassAuth() {
    const on = App.view() === "auth";
    [...sheets].forEach(h => { if (!on || !h.isConnected || !h.offsetParent && getComputedStyle(h).position !== "fixed" || getComputedStyle(h).visibility === "hidden") { unglass(h); sheets.delete(h); } });
    if (!on || !Kit) return;
    $$(SHEETS + "," + GO).forEach(h => { if (sheets.has(h) || !h.offsetWidth || h.closest(".hide") || getComputedStyle(h).visibility === "hidden") return; sheets.add(h); setTimeout(() => { if (sheets.has(h) && h.isConnected && App.view() === "auth") glass(h, h.matches(GO) ? "tint" : "dialog"); }, h.matches(GO) ? 60 : 640); });
    // A button that writes a new label drops its canvas: it gets its glass back.
    sheets.forEach(h => { if (live.has(h) && h.matches(GO) && !h.querySelector(":scope>canvas")) { unglass(h); sheets.delete(h); } });
  }
  let due = 0;
  const later = () => { if (!due) due = requestAnimationFrame(() => { due = 0; sync(); glassAuth(); }); };
  function watchApp() {
    // Screens that are open from the start (none today) are not a dialog someone opened.
    [...d.body.children].forEach(el => { if (el !== signIn && isOpen(el)) quiet.add(el); });
    const mo = new MutationObserver(rs => { rs.forEach(r => r.type === "attributes" && quiet.delete(r.target)); for (const r of rs) if (r.type === "childList" || r.target.parentNode === d.body || r.target === root || r.target.id === "app") { later(); enhance(); return; } });
    mo.observe(root, { attributes: true, attributeFilter: ["class"] });
    mo.observe(d.body, { childList: true });
    [...d.body.children].forEach(el => mo.observe(el, { attributes: true, attributeFilter: ["class", "hidden", "aria-hidden"] }));
    new MutationObserver(rs => rs.forEach(r => r.addedNodes.forEach(n => n.nodeType === 1 && mo.observe(n, { attributes: true, attributeFilter: ["class", "hidden", "aria-hidden"] })))).observe(d.body, { childList: true });
    if (typeof w.toast === "function") { const own = w.toast; w.toast = function (m, ...r) { return App.view() === "site" ? say(m) : own.call(this, m, ...r); }; }
  }
  // The sign-up form keeps its own rules; this only shows them while the password is typed.
  function enhance() {
    const pw = $("#trialPassword"), grid = pw?.closest(".su-grid");
    if (!grid || grid.dataset.tv) return; grid.dataset.tv = "1";
    const list = d.createElement("ul"); list.className = "tva-rules"; list.setAttribute("aria-live", "polite");
    const rules = [["At least 8 characters", v => v.length >= 8], ["Upper and lower case letters", v => /[a-z]/.test(v) && /[A-Z]/.test(v)], ["A number", v => /\d/.test(v)], ["Both passwords match", (v, c) => !!v && v === c]];
    list.innerHTML = rules.map(r => `<li>${r[0]}</li>`).join(""); grid.append(list);
    const c = $("#trialPasswordConfirm"), check = () => rules.forEach((r, i) => list.children[i].classList.toggle("ok", r[1](pw.value, c.value)));
    grid.addEventListener("input", check);
  }

  /* ── 4. Dialogs, messages, support ─────────────────────────────────────────────────────────── */
  const dialogs = $$(".tvd");
  let from = null;
  function syncDialogs() {
    const open = dialogs.filter(x => !x.classList.contains("hide"));
    root.classList.toggle("tv-lock", open.length > 0 || root.classList.contains("tv-menu"));
    dialogs.forEach(x => { const c = $(".tvd-card", x); if (open.includes(x)) setTimeout(() => !x.classList.contains("hide") && glass(c, "dialog"), 560); else unglass(c); });
    if (!open.length && from) { from.focus?.({ preventScroll: true }); from = null; }
  }
  function openDialog(id, el) { closeDrop(); closeHelp(); closeDialogs(); const x = $("#" + id); if (!x) return; from = el; x.classList.remove("hide"); x.setAttribute("aria-hidden", "false"); ($("[data-tv-focus]", x) || $("input,button", x))?.focus({ preventScroll: true }); }
  function closeDialogs() { dialogs.forEach(x => { if (!x.classList.contains("hide")) { x.classList.add("hide"); x.setAttribute("aria-hidden", "true"); } }); }
  dialogs.forEach(x => new MutationObserver(syncDialogs).observe(x, { attributes: true, attributeFilter: ["class"] }));
  let sayTimer = 0;
  function say(text) {
    let t = $("#tvToast"); if (!t) { t = d.createElement("div"); t.id = "tvToast"; t.className = "tv-toast"; t.setAttribute("role", "status"); t.dataset.glass = "card"; site.append(t); }
    let p = $("p", t); if (!p) { p = d.createElement("p"); t.append(p); } p.textContent = String(text ?? "");
    t.classList.add("is-on"); glass(t); clearTimeout(sayTimer); sayTimer = setTimeout(() => t.classList.remove("is-on"), 5200);
  }
  const help = $("#tvHelp"), helpBtn = $("#landingLiveChatLauncher"), helpPanel = $("#tvHelpPanel");
  const openHelp = () => { closeDrop(); helpPanel.hidden = false; alertsState(); helpBtn.setAttribute("aria-expanded", "true"); setTimeout(() => !helpPanel.hidden && glass(helpPanel), calm.matches ? 0 : 480); };
  const closeHelp = () => { if (helpPanel.hidden) return; unglass(helpPanel); helpPanel.hidden = true; helpBtn.setAttribute("aria-expanded", "false"); };
  // Someone who already receives alerts sees the switch on, also before the workspace's code has been loaded.
  function alertsState() {
    if (App.ready) return; let on = false; try { on = localStorage.getItem("triplem_push_visitor_pref_v1") === "on" && w.Notification?.permission === "granted"; } catch (_) {}
    if (on) { $("#visitorPushQuickToggleBtn").setAttribute("aria-checked", "true"); $("#visitorPushStatusLabel").textContent = root.lang === "ar" ? "التنبيهات مفعّلة" : root.lang === "ur" ? "الرٹس آن" : "Alerts On"; }
  }
  function openChat(el) { const b = el.closest("#tvHelp") ? helpBtn : el; closeHelp(); closeDrop(); Promise.all([need(b), chatStyles()]).then(() => $("#tvChatOpen").click()).catch(() => {}); }
  function chatStyles() {
    if ($("#tvChatCss")) return Promise.resolve();
    return new Promise(r => { const l = d.createElement("link"); l.id = "tvChatCss"; l.rel = "stylesheet"; l.dataset.tv = "site"; l.href = $('link[href*="site/auth.css"]').href.replace("auth.css", "chat.css"); l.onload = l.onerror = r; d.head.append(l); });
  }

  /* ── 5. One listener for every control of the page ─────────────────────────────────────────── */
  const PLACE = { security: "tvSecurity", pricing: "tvPricing", faq: "tvFaq" }; // (the workspace has sections with the plain names)
  const goTo = id => { id = PLACE[id] || id; const t = d.getElementById(id); if (!t) return; closeDrop(); const y = id === "top" ? 0 : id === "product" ? story ? story.at(1) : t.offsetTop : t.getBoundingClientRect().top + w.scrollY - (id === "product" ? 0 : 20); w.scrollTo({ top: y, behavior: calm.matches ? "instant" : "smooth" }); };
  d.addEventListener("click", e => {
    const el = e.target.closest?.("a,button,[data-tvd-close],summary"); if (!el) return;
    const inSite = site.contains(el) || !!el.closest(".tvd");
    if (signIn?.contains(el) && !App.ready) {
      if (el.matches("[data-signin-dismiss],[data-signin-dismiss] *")) { signIn.classList.add("hide"); signIn.setAttribute("aria-hidden", "true"); sync(); return; }
      if (el.id === "zipPasswordToggle") return eye(el);
      if (el.matches("button[id]")) { e.preventDefault(); e.stopPropagation(); need(el).then(() => el.click()).catch(() => {}); }
      return;
    }
    if (!inSite) return;
    const stop = () => { e.preventDefault(); e.stopPropagation(); };
    const name = el.dataset.tvDrop || el.dataset.tvDropTo;
    if (name) { stop(); if (el.dataset.tvDropTo && !wide()) w.scrollTo; return (D.name === name && performance.now() - D.at > 500) || (D.name && el.classList.contains("tv-burger")) ? closeDrop(true) : openDrop(name, el.dataset.tvDropTo ? $(".tv-burger").offsetParent ? $(".tv-burger") : $('[data-tv-drop="region"]') : el, e.detail === 0); }
    if (el.matches("[data-landing-signin]")) { stop(); return openSignIn(); }
    if (el.matches("[data-landing-trial]")) { stop(); return openTrial(el, el.dataset.signupPlanPrefill); }
    if (el.matches("[data-landing-section]")) { stop(); return openSection(el, el.dataset.landingSection); }
    if (el.matches("#sendInquiryBtn,[data-landing-inquiry]")) { stop(); App.load().catch(() => {}); return openDialog("inquiryOverlay", el); }
    if (el.matches("[data-trial-promo-open]")) { stop(); return openDialog("trialPromoOverlay", el); }
    if (el.matches("[data-fraud-alert-open]")) { stop(); return openDialog("fraudAlertOverlay", el); }
    if (el.matches("[data-tvd-close]")) { stop(); return closeDialogs(); }
    if (el.matches("[data-live-chat-open]")) { stop(); return openChat(el); }
    if (el.matches("[data-tv-download]")) { stop(); return need(el).then(() => $(el.dataset.tvDownload === "ios" ? "#iosDownloadBtn" : "#androidDownloadBtn").click()).then(sync).catch(() => {}); }
    if (el.matches("[data-open-terms]") && !App.ready) { stop(); return need(el).then(() => el.click()).catch(() => {}); }
    if (el.id === "visitorPushQuickToggleBtn" && !App.ready) { stop(); return need(helpBtn).then(() => el.click()).catch(() => {}); }
    if (el.matches("[data-tv-lang]")) { try { localStorage.setItem("triplem.lang", el.dataset.tvLang); } catch (_) {} return; }
    if (el === helpBtn) { stop(); return helpPanel.hidden ? openHelp() : closeHelp(); }
    if (el.matches("[data-tv-chapter]")) { stop(); return story?.jump(+el.dataset.tvChapter); }
    if (el.matches("[data-tv-plan]")) { stop(); return setPlan(el.dataset.tvPlan); }
    const href = el.getAttribute("href") || "", hash = href.startsWith("#") || /^\/(ar|ur)\/#/.test(href) ? href.split("#")[1] : "";
    if (el.matches("[data-landing-home]") || hash === "top") { stop(); return goTo("top"); }
    if (hash && d.getElementById(hash)) { stop(); return goTo(hash); }
  }, true);
  d.addEventListener("pointerdown", e => {
    if (D.name && !drop.contains(e.target) && !nav.contains(e.target)) closeDrop();
    if (!helpPanel.hidden && !help.contains(e.target)) closeHelp();
  }, true);
  d.addEventListener("keydown", e => {
    if (e.key === "Escape" && App.view() === "site") { if (dialogs.some(x => !x.classList.contains("hide"))) { closeDialogs(); e.stopPropagation(); } else { closeDrop(true); closeHelp(); } }
    if (e.key === "Escape" && !App.ready && !signIn.classList.contains("hide")) { signIn.classList.add("hide"); signIn.setAttribute("aria-hidden", "true"); sync(); }
    if (e.key === "Enter" && !App.ready && e.target.matches?.("#zipUsernameInput,#zipPasswordInput")) { e.preventDefault(); $("#unlockBtn").click(); }
    const seg = e.target.closest?.(".tv-seg,.tv-chapters");
    if (seg && /^Arrow/.test(e.key)) { const o = $$("button", seg), i = o.indexOf(d.activeElement), n = o[(i + (/(Right|Down)/.test(e.key) !== rtl ? 1 : -1) + o.length) % o.length]; e.preventDefault(); n.focus(); n.click(); }
  }, true);
  $$('[data-tv-drop="product"],[data-tv-drop="solutions"],[data-tv-drop="region"]').forEach(b => b.addEventListener("pointerenter", () => { if (fine.matches && D.name && D.name !== "menu" && D.name !== b.dataset.tvDrop) openDrop(b.dataset.tvDrop, b); }));
  // Getting ready on a hint: pointer or focus on a control that needs the workspace.
  const hint = e => { if (e.target.closest?.("[data-landing-signin],[data-landing-trial],[data-live-chat-open]")) { App.warm(); if (!hint.on) { hint.on = 1; $$('link[href*="site/auth.css"]').forEach(l => { const u = new URL("img/", l.href); new Image().src = `${u}mark.webp`; new Image().src = `${u}wall.avif`; }); } } };
  ["pointerover", "focusin", "touchstart"].forEach(t => d.addEventListener(t, hint, { passive: true, capture: true }));
  $("#inquiryForm")?.addEventListener("submit", e => { if (App.ready) return; e.preventDefault(); e.stopImmediatePropagation(); need($("#inquirySubmitLandingBtn")).then(() => e.target.requestSubmit()).catch(() => {}); }, true);
  function eye(b) { const i = $("#zipPasswordInput"), on = i.type === "password"; i.type = on ? "text" : "password"; b.setAttribute("aria-label", on ? "Hide password" : "Show password"); b.classList.toggle("is-on", on); i.focus(); }

  /* ── 6. Questions open with the height of their answer ──────────────────────────────────────── */
  $$(".tv-q").forEach(q => {
    const s = $("summary", q), b = s.nextElementSibling; let a = null;
    s.addEventListener("click", e => {
      if (calm.matches || !b.animate) return; e.preventDefault(); a?.cancel();
      const closing = q.open && !q.dataset.closing; if (!q.open) q.open = true;
      const h = b.scrollHeight; q.dataset.closing = closing ? "1" : "";
      a = b.animate(closing ? [{ height: `${h}px`, opacity: 1 }, { height: "0px", opacity: 0, paddingBottom: 0 }] : [{ height: "0px", opacity: 0, paddingBottom: 0 }, { height: `${h}px`, opacity: 1 }], { duration: closing ? 260 : 460, easing: closing ? "cubic-bezier(.4,0,.2,1)" : "cubic-bezier(.22,1.18,.36,1)" });
      a.onfinish = () => { if (closing) q.open = false; q.dataset.closing = ""; a = null; };
    });
  });

  /* ── 7. Segmented controls: one lens of glass travels to the choice ─────────────────────────── */
  const segments = [], lenses = [];
  function segmented(el, pick, value) {
    const mark = $("[data-glass-highlight]", el) || Object.assign(d.createElement("span"), { ariaHidden: "true" }); mark.setAttribute("data-glass-highlight", "");
    let lens = null;
    const set = v => { value = v; $$("button", el).forEach(b => { const on = pick(b) === v; b.setAttribute(b.getAttribute("role") === "tab" ? "aria-selected" : "aria-checked", String(on)); b.tabIndex = on ? 0 : -1; if (on) b.prepend(mark); }); lens?.set({ value: v }); };
    $$("button", el).forEach(b => { if (!$("span:not([data-glass-highlight])", b)) b.innerHTML = `<span>${b.innerHTML}</span>`; });
    set(value);
    segments.push(() => { if (!Kit || lens || glassOff) return; if (el.classList.contains("tv-chapters")) glass(el, "track"); try { lens = Kit.lens(el, { value, surface: el.classList.contains("tv-chapters") ? "hybrid" : "liquid" }); lenses.push(lens); } catch (_) {} });
    return set;
  }

  /* ── 8. Prices in the visitor's currency (the same table and choice the workspace uses) ─────── */
  const money = $("[data-tv-price]"), region = $("#landingRegionSelect");
  let plan = "yearly", prices = null, country = "";
  const OVER = "triplem_public_region_override_v1", CACHE = "triplem_public_region_v2";
  const read = k => { try { return localStorage.getItem(k) || ""; } catch (_) { return ""; } };
  const currencyOf = c => prices?.currencies.find(x => x.billing?.countryCodes?.includes(c) && x.billing.billingEnabled !== false)?.code || prices?.regionalBilling?.default || "USD";
  function guess() {
    const chosen = read(OVER).toUpperCase(); if (/^[A-Z]{2}$/.test(chosen)) return chosen;
    try { const c = JSON.parse(read(CACHE) || "null"); if (c && /^[A-Z]{2}$/.test(c.country) && Date.now() - c.savedAt < 216e5) return c.country; } catch (_) {}
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone; for (const c of prices.currencies) if (c.billing?.timeZones?.includes(tz)) return c.billing.countryCodes[0];
    for (const l of navigator.languages || []) { const m = /-([A-Z]{2})\b/.exec(l); if (m) return m[1]; } return "US";
  }
  function paintPrice() {
    const code = prices ? currencyOf(country) : "AED", b = prices?.currencies.find(x => x.code === code)?.billing, v = b ? b[plan] : plan === "yearly" ? 449 : 49;
    money.textContent = `${code} ${Number(v).toLocaleString("en-US", { maximumFractionDigits: 2, minimumFractionDigits: v % 1 ? 2 : 0 })}`;
    $$("[data-tv-p]").forEach(x => { x.hidden = x.dataset.tvP !== plan; }); $("#tvBuyPro").dataset.signupPlanPrefill = plan;
  }
  const markPlan = segmented($("#tvPlanSeg"), b => b.dataset.tvPlan, plan);
  function setPlan(p) { if (p === plan) return; plan = p; markPlan(p); paintPrice(); if (!calm.matches) money.animate?.([{ opacity: .2, transform: "translateY(10px)", filter: "blur(5px)" }, { opacity: 1, transform: "none", filter: "none" }], { duration: 420, easing: "cubic-bezier(.22,1.2,.36,1)" }); }
  async function loadPrices() {
    try { prices = await (await fetch("/Assets/config/currencies.json")).json(); } catch (_) { return; }
    country = guess(); const list = prices.landingRegions || [], names = new Intl.DisplayNames([d.documentElement.lang || "en"], { type: "region" });
    if (App.ready) { paintPrice(); return; }
    region.innerHTML = (list.some(r => r.code === country) ? [] : [{ code: country, name: names.of(country) }]).concat(list).map(r => `<option value="${r.code}">${root.lang === "en" ? r.name : names.of(r.code)}</option>`).join(""); region.value = country; paintPrice();
  }
  region.addEventListener("change", () => { country = region.value; if (!App.ready) { try { localStorage.setItem(OVER, country); } catch (_) {} } paintPrice(); });
  w.addEventListener("triplem:regional-currency", e => { country = e.detail?.countryCode || country; paintPrice(); });

  /* ── 9. The scroll presentation ─────────────────────────────────────────────────────────────── */
  const story = root.classList.contains("tv-live") ? makeStory() : null;
  function makeStory() {
    const el = $("#product"), stage = $(".tv-stage", el), hero = $(".tv-hero", el), laptop = $("[data-tv=laptop]", el), phone = $("[data-tv=phone]", el), slot = $("[data-tv=slot]", el), rig = $("#tvRig");
    const scenes = $$("[data-tv-scene]", el), copies = scenes.map(s => $(".tv-copy", s)), part = n => $(`[data-tv="${n}"]`, el), tiles = $$("[data-tv=tile]", el), bar = $("#tvChapters");
    const END = 8.8, IN = [0, .75, 2.4, 4.7, 6.4, 8], OUT = [.15, 1.9, 4.2, 5.9, 7.5, 9];
    const DSEQ = [["overview", -1], ["wallets", .95], ["history", 1.5], ["products", 2.15], ["pos1", 2.72], ["pos3", 3.05], ["pay", 3.4], ["sold", 3.66], ["stock", 3.95], ["books", 4.45], ["sales", 4.98], ["journals", 5.3], ["pl", 5.62], ["home", 7.62]];
    const MSEQ = [["wallets", -1], ["home", 1.45], ["stock", 2.15], ["pos", 2.72], ["cart", 3.1], ["sold", 3.5], ["books", 4.45], ["home", 7.62]];
    const ext = () => (/\.avif/.test($("img", laptop).currentSrc) ? ".avif" : ".webp");
    const decks = [[$('[data-tv-screen="d"]'), DSEQ, "d-"], [$('[data-tv-screen="m"]'), MSEQ, "m-"]].map(([box, seq, pre]) => ({ box, seq, pre, im: [$("img", box)] }));
    let N = null, W = 0, H = 0, cur = -1, to = 0, raf = 0, last = 0, begun = false, chapter = 0, near = true;
    function layout() {
      if (App.view() !== "site") return;
      W = stage.clientWidth; H = stage.clientHeight;
      const at = (n, host) => { let x = n.offsetWidth / 2, y = n.offsetHeight / 2, p = n; while (p && p !== stage) { x += p.offsetLeft; y += p.offsetTop; p = p.offsetParent; } return { x, y, w: n.offsetWidth, h: n.offsetHeight }; };
      N = { l: at(laptop), p: at(slot), pw: phone.offsetWidth, copy: copies.map(c => c.offsetHeight), x: Object.fromEntries(["scan", "receipt", "stock", "journal", "ai"].map(k => [k, { w: part(k).offsetWidth, h: part(k).offsetHeight }])), tile: { w: tiles[0].offsetWidth, h: tiles[0].offsetHeight } };
      cur = -1; read();
    }
    // Where laptop and phone stand in every scene: centre (px), width (px), opacity.
    function marks() {
      const m = v => (rtl ? W - v : v), big = W > 820;
      if (big) {
        const lw = Math.min(W * .56, H * 1.14), L = [null, [m(W * .67), H * .5, lw, 1], [m(W * .33), H * .5, lw, 1], [m(W * .67), H * .5, lw, 1], [m(W * .67), H * .52, lw * .96, .26], [W * .5, H * .64, Math.min(W * .33, H * .66), 1]];
        const pw = lw * .2, P = [null, [m(W * .67) + (rtl ? -1 : 1) * lw * .47, H * .5 + lw * .17, pw, 1], [m(W * .33) - lw * .5, H * 1.2, pw, 0], [m(W * .67) + lw * .5, H * 1.2, pw, 0], [m(W * .67) + lw * .5, H * 1.2, pw, 0], [W * .5 + L[5][2] * .47, H * .64 + L[5][2] * .17, L[5][2] * .2, 1]];
        return { L, P, top: null };
      }
      const t = Math.max(...N.copy.slice(0, 4)) + clamp(H * .11, 78, 104) + 14, ph = Math.min((H - t) * 1.04, W * 1.62), pw = ph * 600 / 1298, y = t + ph / 2, p = [W * .5, y, pw, 1];
      return { L: [null, [W * .5, H * .3, W * .5, 0], [W * .5, H * .3, W * .5, 0], [W * .5, H * .3, W * .5, 0], [W * .5, H * .3, W * .5, 0], [W * .5, H * .3, W * .5, 0]], P: [null, p, p, p, [W * .5, y, pw, .22], [W * .5, H * 1.5, pw * .7, 0]], top: t };
    }
    function pose(t, list, n) {
      const first = [n.x, n.y, n.w, 1]; let i = 0; while (i < 5 && t > IN[i + 1]) i++;
      const a = i ? list[i] : first; if (i >= 5 || t <= OUT[i]) return a;
      const k = ease(clamp((t - OUT[i]) / (IN[i + 1] - OUT[i]))), b = list[i + 1]; return a.map((v, j) => mix(v, b[j], k));
    }
    const place = (node, n, [x, y, wd, o]) => { const s = wd / n.w; node.style.transform = `translate3d(${(x - n.x).toFixed(2)}px,${(y - n.y).toFixed(2)}px,0) scale(${s.toFixed(4)})`; node.style.opacity = o.toFixed(3); node.style.visibility = o < .01 ? "hidden" : ""; };
    const put = (node, x, y, o, s = 1, r = 0, half = 0) => { if (half) x = clamp(x, half + 12 - W / 2, W / 2 - half - 12); node.style.transform = `translate3d(calc(-50% + ${x.toFixed(1)}px),calc(-50% + ${y.toFixed(1)}px),0) scale(${s.toFixed(3)})${r ? ` rotate(${r.toFixed(2)}deg)` : ""}`; node.style.opacity = o.toFixed(3); node.style.visibility = o < .01 ? "hidden" : ""; };
    const show = (t, a, b, fade = .22) => Math.min(clamp((t - a) / fade), clamp((b - t) / fade));
    function screens(t) {
      decks.forEach((k, n) => { if (n === 0 && !wide()) return;
        k.seq.forEach(([name, at], i) => {
          if (!i) return; let im = k.im[i];
          if (!im && begun && t > at - 1.5) { im = k.im[i] = new Image(); im.className = "tv-s"; im.alt = ""; im.decoding = "async"; im.src = `${base}${k.pre}${name}${ext()}`; im.decode?.().then(() => { im.ok = 1; cur = -1; ask(); }, () => {}); k.box.append(im); }
          if (!im) return; const after = k.seq[i + 1] && k.im[i + 1]?.ok ? k.seq[i + 1][1] + .2 : 99, o = im.ok ? clamp((t - at) / .16) : 0;
          im.style.opacity = o.toFixed(3); im.style.visibility = o < .01 || t > after ? "hidden" : "";
        }); });
    }
    const base = $("img", laptop).getAttribute("src").replace(/d-overview.*$/, "");
    function lazy() { if (begun) return; begun = true; $$("[data-tv-img]", el).forEach(i => { i.src = i.dataset.tvImg + ext(); i.removeAttribute("data-tv-img"); }); }
    function draw(t) {
      const M = marks(), L = pose(t, M.L, N.l), P = pose(t, M.P, N.p), big = W > 820;
      place(laptop, N.l, L); phone.style.transform = `translate(-50%,-50%) translate3d(${(P[0] - N.p.x).toFixed(2)}px,${(P[1] - N.p.y).toFixed(2)}px,0) scale(${(P[2] / N.pw).toFixed(4)})`; phone.style.opacity = P[3].toFixed(3); phone.style.visibility = P[3] < .01 ? "hidden" : "";
      const h = clamp((t - .08) / .42); hero.style.opacity = (1 - h).toFixed(3); hero.style.transform = `translate3d(0,${(-h * H * .16).toFixed(1)}px,0)`; hero.style.visibility = h >= 1 ? "hidden" : ""; hero.inert = h > .7;
      scenes.forEach((s, i) => {
        const n = i + 1, o = Math.min(clamp((t - (IN[n] - .28)) / .28), n === 5 ? 1 : clamp((OUT[n] + .2 - t) / .24)), c = copies[i];
        s.classList.toggle("is-on", o > 0 || (n === 2 && t > 2.3 && t < 4.5) || (n === 4 && t > 6.1 && t < 7.8)); s.inert = o < .5;
        c.style.opacity = o.toFixed(3); const y = (t < IN[n] ? 1 - o : o - 1) * 34; c.style.transform = big && n < 5 ? `translate3d(0,calc(-50% + ${y.toFixed(1)}px),0)` : n === 5 && big ? `translate3d(-50%,${y.toFixed(1)}px,0)` : `translate3d(0,${y.toFixed(1)}px,0)`;
      });
      const cx = big ? L[0] - W / 2 : 0, cy = (big ? L[1] : P[1]) - H / 2, u = big ? L[2] : P[2] * 1.1, lh = big ? u * .32 : P[2] * .9, dirx = rtl ? -1 : 1;
      const sc = show(t, 2.42, 3.34), yy = Math.abs(((t - 2.4) * 1.9) % 2 - 1); part("scan").style.setProperty("--y", `${(16 + yy * (big ? 56 : 38)).toFixed(1)}px`); put(part("scan"), cx + dirx * u * .44, cy + lh * .62 + (1 - sc) * 30, sc, .9 + sc * .1, 0, N.x.scan.w / 2);
      const rc = show(t, 3.62, 4.34, .3); put(part("receipt"), cx + dirx * u * .45, cy + lh * .28 + (1 - ease(clamp((t - 3.62) / .4))) * H * .36, rc, 1, dirx * 3, N.x.receipt.w / 2);
      const st = show(t, 3.86, 4.34); part("stock").style.setProperty("--y", `${(-34 * ease(clamp((t - 4) / .16))).toFixed(1)}px`); put(part("stock"), cx - dirx * u * .44, cy - lh * .72 + (1 - st) * 20, st, .9 + st * .1, 0, N.x.stock.w / 2);
      const jo = show(t, 5.24, 6.02, .26); put(part("journal"), big ? cx - dirx * u * .3 : 0, big ? cy + lh * .86 + (1 - jo) * 36 : H / 2 - 82 - N.x.journal.h / 2 + (1 - jo) * 30, jo, .94 + jo * .06);
      const ai = Math.min(clamp((t - 6.1) / .32), clamp((7.8 - t) / .26)), card = part("ai"); put(card, big ? (rtl ? W * .33 : W * .67) - W / 2 : 0, big ? H * .01 + (1 - ease(ai)) * 60 : (M.top + N.x.ai.h / 2 + 4) - H / 2 + (1 - ease(ai)) * 50, ai, .94 + .06 * ease(ai));
      if (ai > 0) { glass(card); measure(card); } else unglass(card);
      ["ai1", "ai2", "ai3", "ai4"].forEach((k, i) => { const o = clamp((t - 6.34 - i * .24) / .2), n = part(k); n.style.opacity = o.toFixed(3); n.style.transform = `translateY(${((1 - o) * 12).toFixed(1)}px)`; });
      const q = t - 7.6; tiles.forEach((n, i) => {
        const k = clamp((q - (i % 4) * .05) / .52), e = 1 - Math.pow(1 - k, 3) * (1 - k * .0); let x, y, s = 1;
        if (big) { const side = i < 4 ? -1 : 1, col = i % 2, row = (i % 4) >> 1; x = side * (col ? W * .418 : W * .268); y = (row ? H * .765 : H * .5) - H / 2 + (col ? -H * .015 : H * .03); }
        else { const t0 = N.copy[4] + clamp(H * .11, 78, 104) + 16, rh = (H - t0 - 78) / 4; s = Math.min(1, (rh - 10) / N.tile.h); x = (i % 2 ? 1 : -1) * (N.tile.w * s / 2 + 6); y = t0 + rh * ((i >> 1) + .5) - H / 2; }
        put(n, x * e, mix(big ? H * .12 : H * .2, y, e), clamp(k * 1.6), mix(.5, s, e));
      });
      screens(t);
      const ch = t < .5 || t > END - .02 ? 0 : t < 2.1 ? 1 : t < 4.45 ? 2 : t < 6.1 ? 3 : t < 7.7 ? 4 : 5; bar.classList.toggle("is-off", !ch); bar.inert = !ch; if (ch && ch !== chapter) { chapter = ch; mark(ch); } if (ch && live.has(bar)) measure(bar);
      if (live.has(nav)) measure(nav);
    }
    const length = () => el.offsetHeight - H;
    function read() { const y = w.scrollY - el.offsetTop; near = y < length() + H; to = clamp(y / length()) * END; if (w.scrollY > 24) lazy(); ask(); }
    function ask() { if (!raf && N) { last = performance.now(); raf = requestAnimationFrame(step); } }
    // The picture follows the scroll position directly; a wheel's coarse steps are smoothed over a few frames, then it stops.
    function step(now) {
      const dt = Math.min(.05, (now - last) / 1000 || .016); last = now; raf = 0;
      const was = cur; if (cur < 0 || calm.matches || Math.abs(to - cur) > 3) cur = to; else { cur += (to - cur) * (1 - Math.exp(-dt * 16)); if (Math.abs(to - cur) < .0012) cur = to; }
      if (cur !== was) draw(cur); if (cur !== to) raf = requestAnimationFrame(step);
    }
    bar.hidden = false; const mark = segmented(bar, b => +b.dataset.tvChapter, 1);
    const SHOW = [0, 1.35, 3, 4.9, 7.34, 8.5]; // where a chapter button stops: each scene at its fullest
    const at = n => el.offsetTop + SHOW[n] / END * length();
    const jump = n => { lazy(); w.scrollTo({ top: at(n), behavior: calm.matches ? "instant" : "smooth" }); };
    w.addEventListener("scroll", () => { if (App.view() === "site" && (near || w.scrollY < el.offsetTop + length() + H)) read(); }, { passive: true });
    let rw = 0; w.addEventListener("resize", () => { if (w.innerWidth !== rw || !/Mobi|Android|iPhone/.test(navigator.userAgent)) { rw = w.innerWidth; layout(); } }, { passive: true }); rw = w.innerWidth;
    return { layout, jump, at, load: lazy };
  }

  // Without the pinned presentation (reduced motion, older browsers) the scenes stand one below the other.
  if (!story) $$("[data-tv-img]").forEach(i => { i.loading = "lazy"; i.src = `${i.dataset.tvImg}.webp`; i.removeAttribute("data-tv-img"); });

  /* ── 10. Start ──────────────────────────────────────────────────────────────────────────────── */
  let small = null;
  const bar = () => { const s = w.scrollY > 40; if (s !== small) { small = s; site.classList.toggle("tv-small", s); } const end = w.innerHeight + w.scrollY > d.body.scrollHeight - 260 && !wide(); help.classList.toggle("is-off", end && helpPanel.hidden); };
  w.addEventListener("scroll", bar, { passive: true });
  w.addEventListener("resize", () => { if (D.name) closeDrop(); }, { passive: true });
  w.addEventListener("tv:glass", glassAuth);
  d.addEventListener("click", () => { if (App.view() === "auth") setTimeout(glassAuth, 40); });
  w.addEventListener("tv:view", e => { if (e.detail === "app") { closeDrop(); closeHelp(); } });
  $$("[data-tv-lang]").forEach(a => { if (a.dataset.tvLang === root.lang) a.setAttribute("aria-current", "true"); });
  $("#landingFooterYear").textContent = new Date().getFullYear();
  bar(); story?.layout();
  const idle = f => (w.requestIdleCallback ? w.requestIdleCallback(f, { timeout: 2500 }) : setTimeout(f, 300));
  const first = new Promise(r => { ["pointerdown", "pointermove", "keydown", "scroll", "touchstart"].forEach(t => w.addEventListener(t, r, { once: true, passive: true })); setTimeout(r, 6000); });
  const loaded = new Promise(r => (d.readyState === "complete" ? r() : w.addEventListener("load", r, { once: true })));
  loaded.then(() => idle(() => { startGlass(); App.one("landing/03-ms-store.js", true); }));
  // Visitor statistics start with the first movement (or after six seconds), never before the page itself.
  Promise.all([loaded, first]).then(() => idle(() => { loadPrices(); App.one("analytics/01-site-tracker.js"); w.tvAnalytics?.(); }));
  const hash = location.hash.slice(1).toLowerCase();
  if (hash === "login") { openSignIn(); }
  else if (/^(tv|)(product|security|pricing|faq|microsoft-store|scene[1-5])$/.test(hash)) loaded.then(() => { history.replaceState(history.state, "", location.pathname + location.search); const t = hash.replace(/^tv/, ""); const n = /^scene(\d)/.exec(t); if (n && story) story.jump(+n[1]); else goTo(t); });
  if (App.ready) watchApp(); else w.addEventListener("tv:app", () => { watchApp(); sync(); }, { once: true });
  new MutationObserver(later).observe(signIn, { attributes: true, attributeFilter: ["class"] });
  // While a remembered sign-in is being opened the page waits behind the splash.
  if (root.classList.contains("auth-resuming")) new MutationObserver((_, o) => { if (!root.classList.contains("auth-resuming")) { o.disconnect(); later(); } }).observe(root, { attributes: true, attributeFilter: ["class"] });
  root.classList.add("tv-on");
})();
