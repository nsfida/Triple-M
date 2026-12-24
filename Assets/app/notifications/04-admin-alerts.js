/* Triplem VIP · Admin › Background alerts (2026-12-24, migration 257)
 *
 * Shows whether administrator alerts leave the server by themselves, which of the Main Admin's
 * devices receive them, and lets each device switch groups off. Reading and changing need the
 * unlocked Admin Security Key; the server checks it every time.
 */
(function initTriplemAdminAlerts(global){
  "use strict";
  const DP = () => global.TriplemDetailPanels || null;
  const esc = v => (typeof escapeHtml === "function" ? escapeHtml(v) : String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])));
  const when = v => { if (!v) return "Never"; try { return new Date(v).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }); } catch (_) { return String(v); } };
  const isMainAdmin = () => { try { return !!(state.sessionUser && state.sessionUser.role === "admin" && state.sessionUser.is_protected === true); } catch (_) { return false; } };
  // id, title, text, may be switched off
  const GROUPS = [
    ["payments", "Payments", "Plan payments and requests to review", false],
    ["system", "System & security", "Locked Security Key, card billing, reports", false],
    ["accounts", "Accounts", "Sign-ups, renewals and expiring plans", true],
    ["requests", "Requests & inquiries", "Access requests and new inquiries", true]
  ];
  async function thisEndpointHash(){
    try {
      const sub = await (await navigator.serviceWorker.getRegistration("/"))?.pushManager?.getSubscription();
      if (!sub) return "";
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sub.endpoint));
      return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, "0")).join("");
    } catch (_) { return ""; }
  }

  async function open(){
    const dp = DP(); const k = dp?.kit;
    if (!dp?.custom?.open || !k || !isMainAdmin()) return false;
    const st = { loading: true, busy: "", err: "", data: null, mine: "", confirm: "" };
    const draw = () => dp.custom.render({ keepScroll: true });
    async function call(name, args, done){
      if (st.busy) return;
      st.busy = name; st.confirm = ""; draw();
      try { st.data = await supabaseRpc(name, args || {}); st.err = ""; if (done) dp.toast(done); }
      catch (e) { const m = String(e?.message || e || "Could not be saved."); if (/security key/i.test(m)) st.err = m; else dp.toast(m, false); }
      st.busy = ""; dp.custom.render({ keepScroll: true, force: true });
    }
    async function load(){
      st.loading = true; st.err = ""; draw();
      try { [st.data, st.mine] = await Promise.all([supabaseRpc("app_admin_push_status", {}), thisEndpointHash()]); }
      catch (e) { st.err = String(e?.message || e || "Could not load the alert settings."); }
      st.loading = false; draw();
    }
    const device = id => (st.data?.devices || []).find(d => d.id === id);
    function deviceHtml(d){
      const mine = d.endpoint_hash && d.endpoint_hash === st.mine, muted = d.muted || [];
      return `<div class="tm-al-device" data-device="${esc(d.id)}">
        <div class="tm-al-top"><i class="${d.channel === "windows" ? "fa-brands fa-windows" : "fa-solid fa-globe"}" aria-hidden="true"></i>
          <div><b>${esc(d.label)}</b><small>${mine ? "<span>This device</span> · " : ""}<span>Last used</span> <span>${esc(when(d.last_seen_at))}</span></small></div>
          <label class="tm-al-switch"><input type="checkbox" role="switch" data-al-device="${esc(d.id)}" ${d.admin_alerts ? "checked" : ""} ${st.busy ? "disabled" : ""}><span>Alerts</span></label></div>
        ${d.admin_alerts ? `<div class="tm-al-groups">${GROUPS.map(([id, title, text, can]) => `
          <label title="${esc(text)}"><input type="checkbox" data-al-group="${id}" data-al-of="${esc(d.id)}" ${!can || !muted.includes(id) ? "checked" : ""} ${!can || st.busy ? "disabled" : ""}><span>${esc(title)}${can ? "" : " <em>always on</em>"}</span></label>`).join("")}</div>` : ""}
        <div class="tm-al-foot">${st.confirm === d.id
          ? `<span>Remove this device?</span>${k.btn("al-remove-yes", "Remove", "fa-solid fa-trash", { danger: true, data: `data-id="${esc(d.id)}"` })}${k.btn("al-remove-no", "Keep", "", {})}`
          : k.btn("al-remove", "Remove device", "fa-solid fa-xmark", { data: `data-id="${esc(d.id)}"` })}</div></div>`;
    }

    dp.custom.open({
      icon: "bell", tabs: [["devices", "Devices", "fa-solid fa-tower-broadcast"]], tab: "devices", state: st,
      head: () => ({ title: "Background alerts", avatar: `<span class="tm-dp-txico tm-ap-ico" style="--t:var(--primary,#2563eb)"><i class="fa-solid fa-tower-broadcast"></i></span>`, sub: "Administrator alerts on your devices",
        pills: st.data ? [k.pill(st.data.enabled && st.data.sender_ready ? "ON" : "Needs setup", st.data.enabled && st.data.sender_ready ? "ok" : "muted", "fa-solid fa-circle-check")] : [] }),
      render(){
        if (st.loading) return k.skel(6);
        if (/security key/i.test(st.err)) return k.note(`The Admin Security Key is locked. Unlock it, then open Background alerts again. ${k.btn("al-unlock", "Unlock", "fa-solid fa-lock-open", { primary: true })}`, "warn", "fa-solid fa-lock");
        if (!st.data) return k.note(/could not find the function|pgrst202/i.test(st.err) ? "Background alerts are not installed in the database yet (migration 257). Until then, alerts are sent while the Admin section is open and unlocked." : esc(st.err), "warn", "fa-solid fa-triangle-exclamation") + k.btn("al-retry", "Try again", "fa-solid fa-rotate");
        const d = st.data, ok = d.enabled && d.sender_ready, list = d.devices || [];
        return k.statusCard(ok ? "Alerts are sent in the background" : "Background sending is not ready",
            ok ? "They arrive even when Admin is locked or Triplem VIP is closed. The lock screen shows no names or amounts." : "Enable the pg_net extension in Supabase (Database, Extensions), then open this panel again.", ok ? "ok" : "warn")
          + k.stats([[esc(String(d.waiting || 0)), "Waiting"], [esc(String(d.sent_7d || 0)), "Delivered, 7 days"], [esc(String(d.failed_7d || 0)), "Being retried"]])
          + k.kv([["Last delivery", esc(when(d.last_delivered_at))], ["Automatic retry", d.retry_ready ? "On, every 5 minutes" : "Off (enable pg_cron in Supabase)"]].concat(d.last_error && (!d.last_delivered_at || d.last_error_at > d.last_delivered_at) ? [["Last problem", esc(d.last_error)]] : []))
          + `<div class="aum-actions is-left">${k.btn("al-test", st.busy === "app_admin_push_test" ? "Sending…" : "Send test alert", "fa-solid fa-paper-plane", { primary: true, disabled: !!st.busy || !ok || !list.length })}</div>`
          + k.section("Your devices", list.length ? list.map(deviceHtml).join("") : k.empty("No device receives alerts yet. Switch on device notifications in the bell menu."))
          + (st.mine && !list.some(x => x.endpoint_hash === st.mine) ? k.note("This device is not registered. Switch on device notifications in the bell menu.", "info") : "");
      },
      onChange(e){ change(e); },
      actions: {
        "al-retry": () => load(), "al-test": () => call("app_admin_push_test", {}, "Test alert sent. It should arrive within a few seconds."),
        "al-remove": b => { st.confirm = b.dataset.id; draw(); }, "al-remove-no": () => { st.confirm = ""; draw(); },
        "al-remove-yes": b => call("app_admin_push_device_remove", { p_device_id: b.dataset.id }, "Device removed."),
        "al-unlock": () => { dp.close(); setTimeout(() => document.getElementById("adminSecurityKeyBtn")?.click(), 0); }
      }
    });
    function change(e){
      const t = e.target; if (!t?.matches?.("[data-al-device],[data-al-group]")) return;
      const d = device(t.dataset.alDevice || t.dataset.alOf); if (!d) return;
      let muted = (d.muted || []).slice(), on = d.admin_alerts;
      if (t.dataset.alDevice) on = t.checked;
      else { muted = muted.filter(x => x !== t.dataset.alGroup); if (!t.checked) muted.push(t.dataset.alGroup); }
      call("app_admin_push_device_set", { p_device_id: d.id, p_enabled: on, p_muted: muted }, "Saved.");
    }
    load();
    return true;
  }

  function bind(){
    const btn = document.getElementById("adminAlertsBtn");
    if (!btn || btn.dataset.alBound) return;
    btn.dataset.alBound = "1";
    btn.addEventListener("click", () => { open(); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind, { once: true }); else bind();
  global.TriplemAdminAlerts = Object.freeze({ open });
})(window);
