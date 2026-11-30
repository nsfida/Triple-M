"use strict";
// Admin > Marketing > AI Sales department (2026-11-30): static checks of the UI, the database update
// and the sales-agents Edge Function (private folders are checked only when present).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = rel => fs.readFileSync(path.join(root, rel), "utf8");
const exists = rel => fs.existsSync(path.join(root, rel));

test("AI Sales loads inside Marketing for the Main Admin only, after its templates", () => {
  const html = read("index.html");
  const i5 = html.indexOf("05-marketing-templates.js"), i7 = html.indexOf("07-marketing-sales.js"), i6 = html.indexOf("06-marketing.js?");
  assert.ok(i5 > 0 && i7 > i5 && i6 > i7, "05, 07 then 06");
  const mk = read("Assets/app/admin/06-marketing.js");
  assert.match(mk, /\["sales", "AI Sales", "fa-solid fa-robot"\]/);
  assert.match(mk, /global\.TriplemMarketingSales\?\.create\?\.\(/, "Marketing works without the AI Sales module");
  assert.match(mk, /if \(!dp\?\.custom\?\.open \|\| !k \|\| !isMainAdmin\(\)\) return false;/);
  assert.doesNotMatch(read("Assets/app/admin/07-marketing-sales.js"), /gemini_?api_?key\s*[:=]|AIza[0-9A-Za-z_-]{10}|x-goog-api-key/i, "no provider key in the browser");
});

test("nothing is sent without approval; sending goes through the server checks", () => {
  const ui = read("Assets/app/admin/07-marketing-sales.js");
  assert.match(ui, /app_marketing_outreach_send/);
  assert.match(ui, /p_action: "schedule"/);
  assert.match(ui, /app_marketing_campaign_pause/);
  assert.doesNotMatch(ui, /setInterval\(/, "no background sending loop");
  const send = ui.slice(ui.indexOf("async function send(o)"), ui.indexOf("const actions = {"));
  assert.match(send, /supabaseRpc\("app_marketing_outreach_send"/);
  assert.match(send, /buildEmail\(\{ custom:/);
  assert.match(ui, /The assistant can find and score leads and prepare drafts for your approval; it never sends anything/);
});

test("approved AI email uses the normal template: greeting, signature, unsubscribe and tracked links", () => {
  const vm = require("node:vm");
  const ctx = { TextEncoder, btoa: s => Buffer.from(s, "binary").toString("base64") }; ctx.globalThis = ctx; vm.createContext(ctx);
  vm.runInContext(read("Assets/app/admin/05-marketing-templates.js"), ctx);
  const T = ctx.TriplemMarketingTemplates;
  const tok = "cd".repeat(32);
  const m = T.buildEmail({ custom: { subject: "Blue Bay: stock and sales", body: "First <b>para</b>.\n\nSecond para." }, contact: { name: "Blue Bay", contact_person: "Rashid Ali" }, settings: { sender_name: "Sales Team", email: "info@triplem.vip" }, token: tok });
  assert.equal(m.subject, "Blue Bay: stock and sales");
  assert.equal(m.template, "ai-outreach");
  assert.match(m.html, /Dear Rashid,/);
  assert.match(m.html, /First &lt;b&gt;para&lt;\/b&gt;\./);
  assert.ok(m.html.includes(`https://triplem.vip/unsubscribe/?t=${tok}`));
  assert.ok(m.html.includes(`https://triplem.vip/go/?t=${tok}&amp;l=trial`));
});

test("migration 251: additive, closed tables, Main Admin checks, approval and limits on the server", { skip: !exists("migrations/251_marketing_ai_sales_department.sql") }, () => {
  const sql = read("migrations/251_marketing_ai_sales_department.sql");
  assert.match(sql, /^begin;$/m); assert.match(sql, /^commit;$/m);
  assert.doesNotMatch(sql, /\b(drop table|truncate|delete from|drop column)\b/i);
  for (const t of ["marketing_outreach", "marketing_segments", "marketing_ai_runs"]) assert.match(sql, new RegExp(`alter table public\\.${t} enable row level security;\\s*revoke all on public\\.${t} from public, anon, authenticated;`), t);
  const fns = [...sql.matchAll(/create or replace function public\.(app_marketing_[a-z_]+)\(/g)].map(m => m[1]);
  assert.ok(fns.length >= 20);
  for (const fn of fns) {
    const body = sql.slice(sql.indexOf(`function public.${fn}(`)).split(/\nend \$\$;/)[0];
    assert.match(body, /app_require_protected_admin\(\)/, `${fn} checks the Main Admin`);
  }
  assert.match(sql, /if o\.status not in \('approved', 'scheduled'\) then raise exception 'Approve the message first/);
  assert.match(sql, /create unique index if not exists marketing_outreach_open_uq on public\.marketing_outreach \(contact_id, channel\) where status in/);
  assert.match(sql, /'same address on another contact'/);
  assert.match(sql, /status = 'draft', scheduled_for = null, decided_by = null/, "an edited message needs approval again");
  assert.match(sql, /insert into public\.marketing_suppressions \(email, reason\) values \(lower\(c\.email\), 'admin'\)/, "Do Not Contact blocks the address globally");
  assert.match(read("scripts/build_full_schema_sql.js"), /"251_marketing_ai_sales_department\.sql"/);
});

test("sales-agents: Main Admin check first, key only on the server, rules fallback, Agency Agents attribution", { skip: !exists("supabase/functions/sales-agents/index.ts") }, () => {
  const src = read("supabase/functions/sales-agents/index.ts");
  assert.ok(src.indexOf('await callRpc("app_marketing_finder_authorize"') < src.indexOf('const action = String(body?.action'));
  assert.match(src, /app_triplem_ai_service_get_secret/);
  assert.match(src, /app_marketing_ai_begin/);
  assert.match(src, /fallbackMessage\(l, channel, goal, sender\)/);
  assert.match(src, /checkMessage\(/);
  assert.doesNotMatch(src, /fetch\(`https:\/\/(?!generativelanguage)/, "no other outside services");
  const dir = "supabase/functions/sales-agents/agency-agents/";
  assert.match(read(dir + "LICENSE"), /MIT License/);
  assert.match(read(dir + "SOURCE.md"), /8ae6164602c95ca78828b148b9052460ee426885/);
  for (const f of ["sales-outbound-strategist.md", "sales-discovery-coach.md", "sales-pipeline-analyst.md", "sales-account-strategist.md", "sales-offer-lead-gen-strategist.md", "marketing-email-strategist.md"]) assert.ok(exists(dir + f), f);
  const kb = read("supabase/functions/sales-agents/knowledge.ts");
  assert.match(kb, /Never invent features, integrations/);
  assert.match(kb, /PKR 1,799 \/ SAR 49 \/ AED 49 \/ USD 13\.99/);
});
