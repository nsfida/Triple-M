"use strict";
// Team Access v2 (2026-12-01): static checks of migration 252, the access editor and its wiring.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = rel => fs.readFileSync(path.join(root, rel), "utf8");
const exists = rel => fs.existsSync(path.join(root, rel));
const src = read("Assets/app/team/01-team-access.js");

function loadModule(){
  const win = { supabaseRpc: async () => ({}), addEventListener(){}, state: {} };
  const doc = { readyState: "complete", addEventListener(){}, getElementById: () => null, hidden: false };
  const ctx = { window: win, document: doc, setInterval: () => 0, clearInterval(){}, setTimeout, clearTimeout, console };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  return win.TriplemTeamAccess;
}

test("the editor loads after the session code in every language page", () => {
  for (const page of ["index.html", "ar/index.html", "ur/index.html"]) {
    const html = read(page);
    assert.ok(html.indexOf("team/01-team-access.js?") > html.indexOf("auth/01-auth-session.js?"), page);
  }
  assert.ok(read("scripts/build_feature_css_bundle.js").includes("79-team-access.css"));
  assert.ok(read("Assets/style/app.feature.bundle.css").includes(".tm-ta-locked"));
});

test("templates only use modules and actions of the server catalogue", { skip: !exists("migrations/252_team_access_v2.sql") }, () => {
  const sql = read("migrations/252_team_access_v2.sql");
  const json = sql.match(/select '(\[[\s\S]*?\])'::jsonb/)[1];
  const cat = Object.fromEntries(JSON.parse(json).map(x => [x.id, x.actions]));
  const TA = loadModule();
  for (const [id, t] of Object.entries(TA.templates)) {
    if (!t.perms) continue;
    for (const [m, acts] of Object.entries(t.perms)) for (const a of acts) assert.ok(cat[m]?.includes(a), `${id}: ${m}.${a}`);
  }
  for (const [m] of TA.modules) assert.ok(cat[m], `module ${m} in catalogue`);
  assert.ok(!TA.templates.read_only.perms.team, "read-only never manages the team");
});

test("template, select and grant rules", () => {
  const TA = loadModule(); const T = TA._test;
  const st = { perms: {}, mode: "none", wallets: new Map(), template: "custom", data: { limits: { is_owner: true, all_wallets: true } } };
  T.applyTemplate(st, "cashier");
  assert.deepEqual([...st.perms.expenses].sort(), ["create", "view"]);
  assert.equal(st.mode, "selected");
  T.setAct(st, "loans", "edit", true);
  assert.ok(st.perms.loans.has("view"), "an action implies view");
  T.setAct(st, "loans", "view", false);
  assert.equal(st.perms.loans.size, 0, "removing view removes the section");
  const snap = T.snapshot(st);
  assert.equal(snap.wallet_mode, "selected");
  assert.ok(!("loans" in snap.permissions));
  // a team manager cannot grant what they do not have, nor team management
  const mgr = { perms: {}, mode: "none", wallets: new Map(), template: "custom", data: { limits: { is_owner: false, all_wallets: false, permissions: { expenses: ["view", "create"] } } } };
  assert.equal(T.canGrant(mgr, "expenses", "create"), true);
  assert.equal(T.canGrant(mgr, "expenses", "delete"), false);
  assert.equal(T.canGrant(mgr, "team", "manage"), false);
  T.applyTemplate(mgr, "accountant");
  assert.deepEqual(Object.keys(T.snapshot(mgr).permissions), ["expenses"]);
  assert.equal(mgr.mode, "selected", "a manager without all wallets cannot hand out all wallets");
  assert.equal(T.canGrant({ data: { limits: { self: true, is_owner: true } } }, "expenses", "view"), false, "nobody edits their own access");
});

test("migration 252 is additive and keeps existing members as they are", { skip: !exists("migrations/252_team_access_v2.sql") }, () => {
  const sql = read("migrations/252_team_access_v2.sql");
  const code = sql.replace(/--[^\n]*/g, "");
  assert.doesNotMatch(code, /\bdrop\s+table\b|\btruncate\b|\bdrop\s+column\b|alter\s+table\s+[^;]*\bdrop\b/i);
  const deletes = code.match(/delete\s+from\s+[a-z_.]+/gi) || [];
  assert.deepEqual([...new Set(deletes.map(d => d.split(/\s+/).pop()))], ["public.app_team_wallet_access"], "only revoked wallet grants are removed");
  const drops = code.match(/drop\s+(policy|trigger)\s+if\s+exists\s+[a-z_0-9]+/gi) || [];
  assert.ok(drops.every(d => /app_team_v2_read|trg_app_team_new_member_default_deny/.test(d)), "only this migration's own objects are re-created");
  assert.match(code, /as restrictive for select/);
  assert.match(sql, /if a\.user_id is null then\s+-- Members not yet moved to Team Access v2: exactly the checks of migration 039\./);
  assert.match(code, /insert into public\.app_team_function_backup/);
  assert.match(code, /and not public\.app_import_is_authorized\(\) then\s+insert into public\.app_team_access/, "restores do not lock members out");
  assert.match(code, /You cannot change your own access/);
  assert.match(code, /Only the Company Administrator can change team-management privilege/);
  assert.match(code, /do not have it yourself/);
  assert.ok(exists("tests/db/team-access-252.sql") || !exists("tests/db"));
});

test("locked wallets show the name only", () => {
  assert.match(src, /app_team_my_locked_wallets/);
  const card = src.slice(src.indexOf("function lockedCard"), src.indexOf("let painting"));
  assert.doesNotMatch(card, /balance|amount|currency/i);
  assert.match(card, /tm-ta-locked-fake/);
});

test("Company Team uses the new editor and keeps the old one for older servers", () => {
  const auth = read("Assets/app/auth/01-auth-session.js");
  assert.match(auth, /window\.TriplemTeamAccess \? window\.TriplemTeamAccess\.overview\(\) : Promise\.resolve\(null\)/);
  assert.match(auth, /data-team-action="access"/);
  assert.match(auth, /p_permissions: onV2 \? null : permissions/);
  assert.match(auth, /app_team_access_save", \{ p_member: newId/);
});

test("brand spelling", () => {
  const bad = "TRIPLE" + "m";
  for (const f of ["Assets/app/team/01-team-access.js", "Assets/style/79-team-access.css"]) assert.ok(!read(f).includes(bad), f);
  if (exists("migrations/252_team_access_v2.sql")) assert.ok(!read("migrations/252_team_access_v2.sql").includes(bad));
});
