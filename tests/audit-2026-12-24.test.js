"use strict";
// Security, team-account and administrator-alert audit (2026-12-24). Safe for the public repository:
// it reads published files only; the parts about the private server code are skipped there.
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const root = path.resolve(__dirname, ".."), read = f => fs.readFileSync(path.join(root, f), "utf8"), has = f => fs.existsSync(path.join(root, f));
const scripts = () => [...read("index.html").replace(/<!--[\s\S]*?-->/g, "").matchAll(/<script[^>]*\ssrc="(Assets\/[^"?]+)/g)].map(m => m[1]);

test("escapeHtml exists once and escapes quotation marks", () => {
  const where = scripts().filter(f => /^function escapeHtml\s*\(/m.test(read(f)));
  assert.deepEqual(where, ["Assets/app/auth/01-auth-session.js"]);   // a second one, loaded later, would replace it everywhere
  const fn = read(where[0]).match(/function escapeHtml\(str\)\{[\s\S]*?\n\}/)[0];
  const esc = vm.runInNewContext(`(${fn})`);
  assert.equal(esc(`<a b="c" d='e'>&`), "&lt;a b=&quot;c&quot; d=&#39;e&#39;&gt;&amp;"); assert.equal(esc(null), "");
});
test("no loaded script silently replaces a function of another one", () => {
  const seen = new Map(), twice = [];
  for (const f of scripts()) for (const m of read(f).matchAll(/^(?:async )?function ([A-Za-z_$][\w$]*)\s*\(/gm)) { if (seen.has(m[1]) && seen.get(m[1]) !== f) twice.push(m[1]); else seen.set(m[1], f); }
  assert.deepEqual([...new Set(twice)], ["btcClearSession"]);   // known: the later one clears more, never less
});
test("record text is never written into inline script", () => {
  for (const f of scripts()) for (const m of read(f).matchAll(/\son(?:click|change|input|submit|keydown|focus)="[^"\n]*\$\{([^}]*)\}/g)) assert.match(m[1], /\.id\b|_id\b|Id\b|key|index/i, `${f}: ${m[0].slice(0, 120)}`);
  const s = read("Assets/app/core/05-meta-helpers.js");
  assert.ok(s.includes("deleteExpenseWallet(this.dataset.wallet, this.dataset.walletName)")); assert.ok(s.includes("openTransferModal(this.dataset.wallet, this.dataset.walletName, this.dataset.walletCurrency)"));
});
test("balances are free of binary remainders and the full balance can be used", () => {
  const src = read("Assets/app/core/01-config-constants.js"), fns = src.match(/function exactMoney\(value\) \{[\s\S]*?\n\}\n[\s\S]*?function exceedsMoney\([\s\S]*?\n\}/)[0];
  const c = vm.runInNewContext(`${fns};({exactMoney,exceedsMoney})`);
  assert.equal(c.exactMoney(0.7 + 0.1), 0.8); assert.equal(c.exceedsMoney(0.8, 0.7 + 0.1), false); assert.equal(c.exceedsMoney(0.81, 0.8), true);
  assert.equal(c.exactMoney(8999999999.99), 8999999999.99); assert.equal(c.exactMoney(0.00000001), 0.00000001); assert.equal(c.exactMoney(NaN), 0);
  for (const f of ["Assets/app/expenses/01-expenses-wallets.js", "Assets/app/expenses/02-transfers.js", "Assets/app/loans/01-loans-payments.js", "Assets/app/installments/02-bought-sold-plans.js"]) assert.ok(read(f).includes("exceedsMoney("), f);
});
test("everything queued on a device belongs to the person who made it", () => {
  const q = read("Assets/app/core/08-offline-sync.js");
  for (const part of ["actorId: offlineActorId()", "offlineOperationIsMine(item) && matchesRequested(item)", "finishOfflineOperation(operation)", "isPermissionRefusal"]) assert.ok(q.includes(part), part);
  assert.ok(read("Assets/app/inventory-v2/12-offline.js").includes("!isMine(q)")); assert.ok(read("Assets/app/attachments/02-attachments.js").includes(".filter(isMine)"));
  assert.ok(read("Assets/app/inventory/02-inventory-sales-drafts.js").includes("saleDraftKey(SALE_DRAFTS_LIBRARY_KEY)"));
});
test("a clicked notification never reloads an open window and never skips a check", () => {
  const sw = read("service-worker.js"), po = read("Assets/app/notifications/03-push-open.js");
  assert.ok(sw.includes("askWindowToOpen(client, targetUrl)")); assert.ok(sw.includes('addEventListener("pushsubscriptionchange"')); assert.ok(sw.includes("resolveSafeNotificationUrl(rawUrl"));
  assert.ok(po.includes("adminSecurityState.unlockedThisPage")); assert.ok(!/unlockAdminSecurity|security_key_unlock|app_admin_/.test(po));
  assert.ok(!/service_role|VAPID_PRIVATE|SUPABASE_SERVICE/.test(sw + po + read("Assets/app/notifications/04-admin-alerts.js") + read("Assets/app/notifications/01-web-push.js")));
});
test("the background alerts tool is wired", () => {
  const h = read("index.html"); assert.ok(h.includes('id="adminAlertsBtn"')); assert.ok(h.includes("notifications/03-push-open.js")); assert.ok(h.includes("notifications/04-admin-alerts.js"));
  assert.ok(read("Assets/app/admin/08-admin-workspace.js").includes('btn: "adminAlertsBtn"')); assert.ok(read("Assets/app/admin/01-admin.js").includes('getElementById("adminAlertsBtn")'));
});

const sqlFile = "migrations/257_admin_background_push_and_hardening.sql", full = has(sqlFile);
test("migration 257 is additive", { skip: !full }, () => {
  const s = read(sqlFile).replace(/--[^\n]*/g, "");
  assert.ok(!/\bdrop\s+(table|column|schema|function)\b|\btruncate\s+(table\s+)?(public|only)|\balter\s+column\b/i.test(s));
  assert.ok(!/delete from public\.(?!app_admin_push_tokens|app_admin_push_deliveries|app_push_subscriptions where id = p_device_id|app_push_windows_channels where id = p_device_id)/i.test(s));
  assert.ok(/^\s*begin;/m.test(s) && /^\s*commit;/m.test(s)); assert.ok(read("scripts/build_full_schema_sql.js").includes("257_admin_background_push_and_hardening.sql"));
});
test("alert texts for the lock screen hold no details", { skip: !full }, () => {
  const e = read("supabase/functions/push-notifications/index.ts"), i = e.indexOf("const messageFor"), part = e.slice(i, e.indexOf("let vapid", i));
  assert.ok(!/payload|related|email|amount|user_id/i.test(part)); assert.ok(e.includes('"admin_outbox_dispatch"')); assert.ok(/\^\[0-9a-f\]\{64\}\$/.test(e));
  assert.ok(!/title: String\(item\?\.title/.test(e.slice(e.indexOf('action === "admin_inbox_flush"'), e.indexOf('action === "admin_visitor_count"'))));
});
