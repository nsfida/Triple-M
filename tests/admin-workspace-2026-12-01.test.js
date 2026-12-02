"use strict";
// Admin workspace home + hover-only ⋮ menus on Home cards (2026-12-01): static checks.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = rel => fs.readFileSync(path.join(root, rel), "utf8");
const src = read("Assets/app/admin/08-admin-workspace.js");

test("the workspace script loads after the admin modules in every language page", () => {
  for (const page of ["index.html", "ar/index.html", "ur/index.html"]) {
    const html = read(page);
    const i6 = html.indexOf("admin/06-marketing.js?"), i8 = html.indexOf("admin/08-admin-workspace.js?");
    assert.ok(i6 > 0 && i8 > i6, `${page}: 08 after 06`);
  }
  new vm.Script(src, { filename: "08-admin-workspace.js" });
});

test("cards press the existing buttons, so every existing access rule still applies", () => {
  for (const id of ["adminAnalyticsBtn", "adminCreateUserBtn", "adminPasswordRecoveryBtn", "adminMessagesBtn", "adminNotifyBtn",
    "adminLiveChatAgentsBtn", "adminLiveChatRecordsBtn", "adminPushNotificationsBtn", "adminMarketingBtn", "adminStorageMgmtBtn",
    "adminFileStorageBtn", "adminSecurityKeyBtn", "adminCardPaymentsBtn", "adminSystemBackupBtn", "adminBackupDownloadJsonBtn"]) {
    assert.ok(src.includes(`"${id}"`), id);
  }
  assert.match(src, /if \(t\.gate\) return visible\(\$\(t\.gate\)\);/, "Backup card follows the Main Admin-only backup menu");
  assert.match(src, /btn: "adminMarketingBtn", open: mkOpen\("sales"\)/, "AI Sales card is gated on the Main Admin-only Marketing button");
  assert.match(src, /extraTools\(\)/, "tools added later still appear");
  assert.doesNotMatch(src, /\.rpc\(|fetch\(/, "the workspace calls no backend itself");
});

test("the users view filters with a hook the existing grid honours", () => {
  const admin = read("Assets/app/admin/01-admin.js");
  assert.match(admin, /window\.__tmAdminUserFilter/);
  assert.match(src, /global\.__tmAdminUserFilter = st\.filter === "all" \? null : PRED\[st\.filter\]/);
  for (const f of ["all", "companies", "individuals", "team", "trial", "paid", "pending", "attention"]) assert.ok(new RegExp(`\\b${f}: u =>`).test(src), f);
});

test("recents use guarded local storage", () => {
  assert.match(src, /try \{ st\.recents = JSON\.parse\(localStorage\.getItem/);
  assert.match(src, /try \{ localStorage\.setItem/);
});

test("styles are bundled and the Home ⋮ button only hides where hover exists", () => {
  const css = read("Assets/style/78-admin-workspace.css");
  assert.ok(read("scripts/build_feature_css_bundle.js").includes("78-admin-workspace.css"));
  assert.ok(read("Assets/style/app.feature.bundle.css").includes(".aw-tile"));
  assert.match(css, /@media \(hover:hover\) and \(pointer:fine\)\{\s*\.wh2-card \.wh2-menu,/);
  assert.match(css, /\.wh2-card:focus-within \.wh2-menu/);
  assert.match(css, /\.wh2-menu\[aria-expanded="true"\]/);
  assert.doesNotMatch(css.slice(css.indexOf("@media (hover:hover)")), /display:none|visibility:hidden/, "opacity only: no layout shift and still focusable");
});

test("brand spelling", () => {
  const bad = "TRIPLE" + "m";
  for (const f of ["Assets/app/admin/08-admin-workspace.js", "Assets/style/78-admin-workspace.css"]) assert.ok(!read(f).includes(bad), f);
});
