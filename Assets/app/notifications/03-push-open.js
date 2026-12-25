/**
 * Opens what a clicked push notification is about.
 *
 *  - New window: the notification opened /?push=<target>; this runs once somebody is signed in.
 *  - Window already open: the service worker sends a message instead of reloading the page, so a form
 *    that is being filled in is never lost.
 *
 * Nothing here gives access. Signing in, the Smart PIN and, for administrator alerts, the Admin
 * Security Key are asked for exactly as when the section is opened by hand.
 */
(function (global) {
  "use strict";
  const TARGETS = ["admin-notifications", "messages", "live-chat", "jarvis"];   // drive and security-recovery read their own address
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const WAIT_MS = 15 * 60 * 1000;
  let run = 0;

  const signedIn = () => { try { return typeof state !== "undefined" && !!state?.unlocked && !!state?.sessionUser; } catch (_) { return false; } };
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function until(test, ms, step = 250) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      try { const value = test(); if (value) return value; } catch (_) {}
      await sleep(step);
    }
    return null;
  }
  const goTab = tab => { if (typeof activate === "function") activate(tab); };

  function welcomeDone() {
    const welcome = document.getElementById("welcomeScreen"), app = document.getElementById("app");
    return (!welcome || welcome.classList.contains("hide")) && !!app && !app.classList.contains("hide") && !app.classList.contains("app-enter-animation")
      && (document.body.classList.contains("workspace-home-active") || !!document.querySelector(".tab.active"));
  }

  async function ready() { await until(welcomeDone, 12000, 150); await sleep(350); }

  async function openBell() {
    const button = await until(() => { const b = document.getElementById("adminNotifyBtn"); return b && b.offsetParent !== null ? b : null; }, 6000);
    if (button && button.getAttribute("aria-expanded") !== "true") button.click();
    return !!button;
  }

  async function openAdminNotifications(mine) {
    if (!(typeof isProtectedAdminSession === "function" && isProtectedAdminSession())) return openBell();   // another account is signed in: its own bell
    goTab("admin");
    // The lock screen of the Admin section stays in front until the Security Key was entered.
    await sleep(600);
    const known = () => adminSecurityState.applies || adminSecurityState.unlockedThisPage;
    const open = await until(() => {
      if (mine !== run || !signedIn()) return "stop";
      if (typeof adminSecurityState === "undefined") return "open";
      return !adminSecurityState.checking && known() && (!adminSecurityState.configured || adminSecurityState.unlockedThisPage) ? "open" : null;
    }, WAIT_MS, 400);
    if (open !== "open" || mine !== run) return false;
    await sleep(250);
    return openBell();
  }

  async function openMessages(inquiry) {
    if (typeof tabIsAllowed === "function" && !tabIsAllowed("messages")) return openBell();
    goTab("messages");
    if (UUID.test(inquiry || "") && typeof openInquiryThread === "function") {
      await until(() => document.getElementById("messagesPanel")?.classList.contains("active"), 4000);
      try { await openInquiryThread(inquiry); } catch (_) {}
    }
    return true;
  }

  async function openTarget(url) {
    let query;
    try { const u = new URL(url, location.origin); if (u.origin !== location.origin) return false; query = u.searchParams; } catch (_) { return false; }
    const target = query.get("push") || "";
    const mine = ++run;
    if (!signedIn() && !(await until(() => mine !== run || signedIn(), WAIT_MS, 500))) return false;
    // The welcome step after signing in opens the start page at its end; switching earlier would be undone.
    await ready();
    if (mine !== run) return false;
    if (target === "admin-notifications") return openAdminNotifications(mine);
    if (target === "messages") return openMessages(query.get("inquiry"));
    if (target === "jarvis") { const run = query.get("run"); await until(() => global.TriplemJarvis?.enabled?.(), 8000); if (!global.TriplemJarvis?.enabled?.()) return openBell(); await global.TriplemJarvis.open(UUID.test(run || "") ? { run } : {}); return true; }
    if (target === "live-chat") return openBell();
    if (target === "security-recovery") { global.openTrustedRecoveryApprovalById?.(query.get("request")); return true; }
    if (target === "drive") {
      const kind = query.get("kind"), id = query.get("id") || "";
      if (global.TriplemDrive?.enabled?.()) global.TriplemDrive.open(kind === "inquiry" ? "inquiries" : "bookings", kind === "inquiry" ? { inquiry: id } : { booking: id, sheet: true });
      return true;
    }
    return false;
  }

  function fromAddress() {
    let url;
    try { url = new URL(location.href); } catch (_) { return; }
    if (!TARGETS.includes(url.searchParams.get("push"))) return;
    const wanted = url.href;
    ["push", "inquiry", ...(url.searchParams.get("push") === "jarvis" ? ["run"] : [])].forEach(key => url.searchParams.delete(key));
    try { history.replaceState(history.state, "", url.pathname + (url.searchParams.toString() ? `?${url.searchParams}` : "") + url.hash); } catch (_) {}
    openTarget(wanted).catch(() => {});
  }

  navigator.serviceWorker?.addEventListener?.("message", event => {
    if (event.data?.type !== "TRIPLEM_PUSH_OPEN") return;
    try { event.ports?.[0]?.postMessage({ ok: true }); } catch (_) {}   // tells the service worker not to reload this window
    openTarget(String(event.data.url || "/")).catch(() => {});
  });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fromAddress, { once: true });
  else fromAddress();

  global.TriplemPushOpen = Object.freeze({ open: openTarget, ready });
})(window);
