"use strict";
// Triplem's Jarvis: understanding, wording, figure check, files, wiring, cloud service and safety rules.
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, ".."), read = f => fs.readFileSync(path.join(root, f), "utf8");
const full = fs.existsSync(path.join(root, "migrations/255_jarvis_assistant.sql"));   // private part, not in the public repository
const B = require(path.join(root, "Assets/app/jarvis/10-jarvis-brain.js")), A = require(path.join(root, "Assets/app/jarvis/20-jarvis-actions.js"));
const today = new Date(2026, 11, 23, 12), U = (t, last = null, more = {}) => B.understand(t, { today, last, ...more });

test("questions of the specification are understood", () => {
  for (const [q, intent] of [["Jarvis, how much did I spend this month?", "spending"], ["Which category has the highest expenses?", "top_category"], ["Explain how installment management works.", "explain"], ["Why is this report showing a different total?", "explain"], ["Show me all overdue installments.", "installments"], ["Jarvis, find all outstanding installments.", "installments"], ["Jarvis, prepare a report of this month's expenses.", "spending"], ["Jarvis, show me the inventory items with low stock.", "low_stock"], ["last five transactions for customer Gulf Retail", "customer"], ["Jarvis, summarise my financial position.", "money_review"], ["Jarvis, prepare a monthly financial review.", "money_review"], ["Jarvis, how are things today?", "brief"], ["Who owes me money?", "loans"], ["profit this month", "accounting"], ["sales this month", "sales"], ["open accounting", "open"], ["the weather in dubai", undefined]])
    assert.equal(U(q)?.intent, intent, q);
  assert.equal(U("Show me all overdue installments.").args.status, "overdue");
});
test("follow-up questions keep the subject", () => {
  let r = U("Show my expenses for November."); assert.deepEqual([r.intent, r.period.from], ["spending", "2026-11-01"]);
  r = U("Compare that with October.", r); assert.deepEqual([r.intent, r.period.from, r.compare.from], ["spending", "2026-11-01", "2026-10-01"]);
  r = U("Which category increased the most?", r); assert.deepEqual([r.intent, r.compare.from], ["change", "2026-10-01"]);
  r = U("Wait, only show me transportation expenses.", r); assert.deepEqual([r.intent, r.args.category, r.period.from], ["spending", "transportation", "2026-11-01"]);
  const two = U("compare sales of October and November 2026"); assert.deepEqual([two.intent, two.period.from, two.compare.from], ["sales", "2026-11-01", "2026-10-01"]);
});
test("Urdu, Latin-letter Urdu and Arabic", () => {
  for (const [q, intent, lang] of [["اس مہینے کا خرچ کتنا ہے؟", "spending", "ur"], ["is mahine ka kharcha kitna hua batao", "spending", "ur"], ["كم مصروفات هذا الشهر؟", "spending", "ar"], ["من مدين لي؟", "loans", "ar"], ["mujhe overdue qist dikhao", "installments", "ur"]]) { const r = U(q); assert.deepEqual([r.intent, r.lang], [intent, lang], q); }
  assert.equal(U("كم مصروفات هذا الشهر؟").args.category, ""); assert.equal(B.amounts("٢٥٠ درهم")[0].value, 250); assert.equal(B.amounts("۲٬۵۰۰ روپے")[0].currency, "PKR");
});
test("amounts and dates", () => {
  const a = t => B.amounts(t).map(x => x.value);
  assert.deepEqual(a("AED 1,250.50"), [1250.5]); assert.deepEqual(a("2 lakh"), [200000]); assert.deepEqual(a("5k"), [5000]); assert.deepEqual(a("two hundred and fifty dirhams"), [250]); assert.deepEqual(a("on 12/11/2026"), []);
  assert.equal(B.oneDay("on 5 January", today, true), "2027-01-05"); assert.equal(B.oneDay("on 5 January", today), "2026-01-05"); assert.equal(B.oneDay("tomorrow", today), "2026-12-24"); assert.equal(B.clock("at 9 am"), "09:00"); assert.equal(B.clock("at 12 am"), "00:00"); assert.equal(B.clock("at 5:30 pm"), "17:30");
  assert.deepEqual([B.period("last month", today).from, B.period("last month", today).to], ["2026-11-01", "2026-11-30"]); assert.equal(B.period("Q3 2026", today).to, "2026-09-30"); assert.equal(B.previous(B.period("January 2026", today)).from, "2025-12-01"); assert.equal(B.period("may I ask something", today), null);
});
test("changes are recognised with their details", () => {
  const act = t => { const r = U(t); assert.equal(r?.intent, "act", t); return r.args; };
  let a = act("Jarvis, add an expense of AED 250 under vehicle maintenance."); assert.deepEqual([a.tool, a.amount, a.expense_type], ["add_expense", 250, "Vehicle maintenance"]);
  a = act("paid 45.50 dirhams for coffee from cash yesterday"); assert.deepEqual([a.amount, a.item_name, a.wallet, a.day], [45.5, "Coffee", "cash", "2026-12-22"]);
  a = act("transfer 2000 from Emirates NBD to Family Savings"); assert.deepEqual([a.tool, a.amount, a.from_wallet, a.to_wallet], ["transfer_money", 2000, "emirates nbd", "family savings"]);
  a = act("I lent 5,000 AED to Ahmed Khan today"); assert.deepEqual([a.tool, a.person, a.direction, a.wallet], ["add_loan", "ahmed khan", "given", ""]);
  a = act("Bilal Ahmad paid me back 1000"); assert.deepEqual([a.tool, a.person, a.direction], ["loan_repayment", "bilal ahmad", "given"]);
  a = act("add 3 units stock to Anker 65W because found in store"); assert.deepEqual([a.tool, a.quantity, a.query, a.reason], ["stock_adjust", 3, "anker 65w", "found in store"]);
  a = act("remind me to pay the rent on 5 January at 9 am"); assert.deepEqual([a.message, a.day, a.clock], ["pay the rent", "2027-01-05", "09:00"]); assert.equal(act("Jarvis, create a reminder for tomorrow.").message, "");
  assert.notEqual(U("how much did I pay for rent in October")?.intent, "act"); assert.notEqual(U("restore the backup")?.intent, "act");
});
test("only the Main Admin teaches", () => {
  const t = "whenever I ask about overdue installments, start with the oldest"; assert.equal(U(t, null, { main: true }).intent, "teach"); assert.notEqual(U(t)?.intent, "teach");
  assert.equal(U("your previous answer was incorrect. The correct way is to count first.", null, { main: true }).args.kind, "correction");
});
test("yes and no", () => { for (const x of ["yes", "ok save it", "ہاں", "نعم", "theek hai"]) assert.equal(B.yesNo(x), "yes", x); for (const x of ["no", "cancel", "نہیں", "لا"]) assert.equal(B.yesNo(x), "no", x); assert.equal(B.yesNo("how much did I spend"), null); });
test("figures that no tool returned are refused", () => {
  const known = B.numbersIn({ total: 41826, rows: [{ v: 6500.25 }] });
  assert.equal(B.guard("You spent AED 41,826 in October 2026.", known).ok, true); assert.equal(B.guard("Rent was AED 6,500.25.", known).ok, true); assert.equal(B.guard("That is AED 99,999 above normal.", known).ok, false); assert.equal(B.guard("It rose by 13%.", known).ok, false); assert.equal(B.guard("There are 3 plans.", known).ok, false); assert.equal(B.guard("There are 3 plans.", B.numbersIn({ rows: [1, 2, 3] })).ok, true); assert.equal(B.guard("It is due on 5 November 2026.", known).ok, true); assert.equal(B.guard("آپ نے ۹۹۹۹۹ درہم خرچ کیے", known).ok, false);
});
test("answers are built from the tool result", () => {
  const req = { intent: "spending", args: { category: "" }, period: B.period("October 2026", today), compare: B.period("September 2026", today), text: "" }, d = (t, c) => ({ totals: [{ currency: "AED", total: t, count: 3 }], categories: c });
  const o = B.compose(req, { main: d(41826, [{ category: "Rent", currency: "AED", total: 6500, count: 1 }]), compare: d(36839, []) }, { lang: "en" }); assert.match(o.text, /AED 41,826.*AED 36,839.*AED 4,987 more \(13\.5%\)/); assert.equal(o.table.rows[0][4], 6500);
  assert.match(B.compose({ intent: "installments", args: { status: "overdue" } }, { rows: [] }, { lang: "en" }).text, /no installment is overdue/);
});
test("text for the voice", () => {
  assert.equal(B.speakable("**Total** AED 2,340.50 (12%)"), "Total 2,340 point 5 dirhams, 12 percent,"); assert.deepEqual(B.sentences("It is Rs. 5. Second one. Third", false, false).sentences.length > 0, true); assert.deepEqual(B.sentences("One. Two. ", false, true).sentences, ["One.", "Two."]);
});
test("skill placeholders are plain values, never code", () => {
  const r = { period: B.period("October 2026", today) }; assert.deepEqual(B.fillArgs({ from: "{{previous.from}}", to: "{{period.to}}", limit: "5", x: "{{constructor.name}}" }, r, {}, today), { from: "2026-09-01", to: "2026-10-31", limit: "5" });
  assert.deepEqual(B.fillArgs({ query: "{{input.name}}" }, r, { name: "Bilal" }, today), { query: "Bilal" });
});
test("CSV export keeps figures and disarms formulas", () => { const s = A.csv({ columns: ["A", "B"], rows: [["=cmd()", -5], ["a,\"b\"", 1.5]] }); assert.match(s, /'=cmd\(\),-5/); assert.match(s, /"a,""b""",1\.5/); });
test("long documents are cut into pieces without losing text", () => { const t = Array.from({ length: 900 }, (_, i) => `Sentence number ${i} is here.`).join(" "), c = A.chunks(t); assert.ok(c.every(x => x.length <= 1700)); assert.equal(c.join(" ").replace(/\s+/g, " "), t); });

test("only a small file loads for everybody", () => {
  for (const f of ["index.html", "ar/index.html", "ur/index.html"]) { const h = read(f); assert.match(h, /Assets\/app\/jarvis\/00-jarvis-access\.js\?v=/); assert.doesNotMatch(h, /Assets\/app\/jarvis\/[1-9]0-/); assert.doesNotMatch(h, /127\.0\.0\.1:8766|jarvis\.triplem\.vip/); }
  assert.ok(fs.statSync(path.join(root, "Assets/app/jarvis/00-jarvis-access.js")).size < 11000);
});
test("the page contains no user name, no key and no direct call to an AI provider", () => {
  const dir = path.join(root, "Assets/app/jarvis"), all = fs.readdirSync(dir).map(f => fs.readFileSync(path.join(dir, f), "utf8")).join("\n");
  assert.doesNotMatch(all, /nsfida|service_role|sk-ant-|sk-proj-|AIza[0-9A-Za-z]{10}|nvapi-|integrate\.api\.nvidia|api\.openai\.com|api\.anthropic\.com|generativelanguage\.googleapis|\beval\(|new Function/i);
  assert.match(all, /app_jarvis_action_prepare/); assert.match(all, /app_jarvis_task_finish/);
  // a key typed by the person goes to the cloud service and nowhere else
  assert.doesNotMatch(all, /(localStorage|sessionStorage)\.setItem\([^)]*(key|token|secret)/i);
});
test("the database part is additive and locked", { skip: !full }, () => {
  const s = read("migrations/255_jarvis_assistant.sql"); assert.doesNotMatch(s, /^\s*(drop table|truncate)\b/im); assert.match(s, /enable row level security/); assert.match(s, /revoke all on table public\.%I from public, anon, authenticated/);
  assert.match(s, /A transfer has two sides/); assert.doesNotMatch(s, /execute\s+(p_|k\.args|a->>)/i);
});
test("the knowledge file and its migration belong together", { skip: !full }, () => { require("node:child_process").execFileSync(process.execPath, [path.join(root, "scripts/build_jarvis_knowledge.js"), "--check"], { stdio: "pipe" }); });
// ---- 2026-12-24: faults reported from the first installation ------------------------------------------------------
test("no sentence in the JARVIS SQL files can be read as a command by the Supabase SQL Editor", { skip: !full }, () => {
  // The editor looks for "create table x" and "select ... into x" also inside texts and then adds
  // "ALTER TABLE x ENABLE ROW LEVEL SECURITY". This repeats its search (function bodies and comments are skipped).
  const found = sql => {
    const clean = sql.replace(/(\$[a-zA-Z0-9_]*\$)[\s\S]*?\1/g, "$1$1").replace(/--.*?$/gm, "").replace(/\/\*[\s\S]*?\*\//g, ""), out = [];
    let cur = ""; const parts = []; for (const t of clean.match(/'([^']|'')*'|"([^"]|"")*"|;|[^'";]+/g) || []) { if (t === ";") { parts.push(cur); cur = ""; } else cur += t; } parts.push(cur);
    for (const p of parts) { const m = /create\s+(?:temp(?:orary)?\s+|unlogged\s+)?table\s+(?:if\s+not\s+exists\s+)?([\w."]+)/i.exec(p) || /select\s+[\s\S]*?\s+into\s+([\w."]+)/i.exec(p); if (m) out.push(m[1]); }
    return out;
  };
  assert.deepEqual(found("insert into k(b) values ('Select it. Turning a wallet into a credential vault');"), ["a"]);            // the reported fault
  for (const f of ["254_fix_asset_summary_after_team_access.sql", "256_jarvis_knowledge.sql"]) assert.deepEqual(found(read(`migrations/${f}`)), [], f);
  for (const t of found(read("migrations/255_jarvis_assistant.sql"))) assert.match(t, /^public\.jarvis_\w+$/);                    // only its own real tables
  const sql = read("migrations/256_jarvis_knowledge.sql"), data = JSON.parse(Buffer.from(/decode\('([\s\S]*?)'/.exec(sql)[1], "base64").toString("utf8"));
  assert.ok(data.length > 100); assert.ok(data.every(e => e.slug && e.title && e.body && typeof e.authoritative === "boolean"));
});


// ---- 2026-12-25: Triplem's Jarvis in the cloud ------------------------------------------------------------------------
const dir = "supabase/functions/triplem-jarvis/", cloud = fs.existsSync(path.join(root, dir));
test("the name is Triplem's Jarvis everywhere a person can read it", () => {
  const ui = fs.readdirSync(path.join(root, "Assets/app/jarvis")).map(f => [f, read(`Assets/app/jarvis/${f}`)]).concat([["index.html", read("index.html")], ["admin", read("Assets/app/admin/08-admin-workspace.js")], ["home", read("Assets/app/ui/07-home-style.js")]]);
  for (const [f, t] of ui) for (const m of t.matchAll(/.{0,30}\bJARVIS\b.{0,30}/g)) assert.ok(f === "50-jarvis-ui.js" && /<b translate="no">JARVIS<\/b>/.test(m[0]) || f === "10-jarvis-brain.js" && /\/|i\b/.test(m[0]), `${f}: ${m[0]}`);
  assert.match(read("Assets/logo/icons/home/jarvis.svg"), /aria-label="Triplem's Jarvis"/);
});
test("nothing of the local engine is left", () => {
  assert.ok(!fs.existsSync(path.join(root, "jarvis-engine")));
  for (const f of fs.readdirSync(path.join(root, "Assets/app/jarvis"))) assert.doesNotMatch(read(`Assets/app/jarvis/${f}`), /ollama|engineFetch|checkEngine|8766|localhost/i, f);
  assert.doesNotMatch(read("_headers"), /8766|jarvis\.triplem\.vip/);
});
test("every file of the assistant exists and is in the load list", () => {
  const a = read("Assets/app/jarvis/00-jarvis-access.js"), files = fs.readdirSync(path.join(root, "Assets/app/jarvis")).filter(f => /^\d\d-/.test(f)); for (const f of files) if (!f.startsWith("00-")) assert.ok(a.includes(f), f);
  const css = read("Assets/jarvis/jarvis.css"); for (const m of css.matchAll(/url\(([^)]+)\)/g)) assert.ok(fs.existsSync(path.join(root, "Assets/jarvis", m[1])), m[1]);
  const js = files.map(f => read(`Assets/app/jarvis/${f}`)).join("\n"), used = new Set([...js.matchAll(/class(?:Name)?="?=? ?"([^"$]+)"/g)].flatMap(m => m[1].split(/\s+/)).filter(c => /^jvc?-[a-z]+$/.test(c)));
  const missing = [...used].filter(c => !css.includes(`.${c}`)); assert.ok(missing.length <= 12, `classes without a style: ${missing.join(", ")}`);
});
test("its styles touch nothing outside the assistant", () => {
  const css = read("Assets/jarvis/jarvis.css").replace(/\/\*[\s\S]*?\*\//g, "").replace(/:is\(#jv-a,\.jv(?:,\.jvc)?\)/g, ".jv").replace(/@font-face\{[^}]*\}/g, "").replace(/@keyframes[^{]+\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "").replace(/@media[^{]+\{/g, "");
  for (const m of css.matchAll(/([^{}]+)\{/g)) for (const x of m[1].replace(/\([^()]*(?:\([^()]*\)[^()]*)*\)/g, "()").split(",")) { const t = x.trim(); if (t) assert.match(t, /\.jvc?\b|\.jvc?-|jarvis-open/, t); }
});
test("a key is sent only to the own cloud service, and errors never repeat it", { skip: !cloud }, () => {
  const p = read(dir + "providers.ts"), i = read(dir + "index.ts"); assert.match(p, /export const clean/); assert.doesNotMatch(i + p + read(dir + "agent.ts") + read(dir + "voice.ts"), /console\.(log|error|warn)\([^)]*\bkey\b/i);
  assert.doesNotMatch(i + p, /sk-[a-zA-Z0-9]{20}|AIza[0-9A-Za-z_-]{30}|nvapi-[0-9A-Za-z_-]{12}/);
});
test("the shared installment calculation is up to date in the cloud service", { skip: !cloud }, () => { require("node:child_process").execFileSync(process.execPath, [path.join(root, "scripts/build_jarvis_shared.js"), "--check"], { stdio: "pipe" }); });
test("SQL 258 only adds, and the SQL Editor cannot misread it", { skip: !full }, () => {
  const s = read("migrations/258_triplems_jarvis_cloud.sql"); const ok = (c, t) => assert.ok(c, t); const plain = s.replace(/(\$[a-zA-Z0-9_]*\$)[\s\S]*?\1/g, "$1$1").replace(/--.*?$/gm, "");
  ok(!/^\s*(drop table|truncate|delete from public\.(?!jarvis_|app_sessions where id = sid|app_account_login_history where session_id = sid))/im.test(s), "removes something"); assert.doesNotMatch(plain, /drop table|truncate/i);
  for (const t of ["jarvis_credentials", "jarvis_connections", "jarvis_oauth_states", "jarvis_job_tokens", "jarvis_usage", "jarvis_runs"]) assert.match(s, new RegExp(`create table if not exists public\\.${t}\\b`), t);
  const parts = []; let cur = ""; for (const t of plain.match(/'([^']|'')*'|"([^"]|"")*"|;|[^'";]+/g) || []) { if (t === ";") { parts.push(cur); cur = ""; } else cur += t; } parts.push(cur);
  for (const p of parts) { const m = /create\s+(?:temp(?:orary)?\s+)?table\s+(?:if\s+not\s+exists\s+)?([\w."]+)/i.exec(p) || /select\s+[\s\S]*?\s+into\s+([\w."]+)/i.exec(p); if (m) assert.match(m[1], /^public\.jarvis_\w+$/); }
  assert.ok(/service_role/.test(s) && /revoke/i.test(s), "rights");
});
test("exact arithmetic, tables, dates and address checks of the cloud service", { skip: !cloud || !process.features?.typescript }, async () => {
  const T = await import(require("node:url").pathToFileURL(path.join(root, dir, "tools.ts")).href), dns = ips => async (_h, t) => t === "A" ? ips : [];
  assert.equal(T.calculate("0.1+0.2"), "0.3"); assert.equal(T.calculate("1250.50*12-300"), "14706"); assert.throws(() => T.calculate("process.exit()")); assert.throws(() => T.calculate("1/0"));
  assert.equal(T.day("25/12/2026"), "2026-12-25"); assert.equal(T.day("31/02/2026"), null); assert.equal(T.dec("INV-001"), null);
  const t = { name: "f", columns: ["Date", "Amount", "Category"], rows: [["01/12/2026", "100.10", "Fuel"], ["02/12/2026", "50", "Food"], ["02/12/2026", "50", "Food"]] };
  assert.deepEqual(T.tableQuery(t, { group_by: "category", sum: "amount" }).rows, [["Fuel", 1, "100.1"], ["Food", 2, "100"]].sort((a, b) => 0));
  for (const u of ["http://127.0.0.1/", "http://169.254.169.254/latest/meta-data", "http://[::1]/", "http://2130706433/", "https://metadata.google.internal/"]) await assert.rejects(T.publicUrl(u, dns(["93.184.216.34"])), u);
  for (const ip of ["10.0.0.5", "192.168.1.1", "::1", "::ffff:10.0.0.1", "100.64.0.1"]) await assert.rejects(T.publicUrl("https://site.example.org/", dns([ip])), ip);
  assert.deepEqual(T.unproven("You spent AED 1,234.57 and AED 999.99.", new Set(["1234.57"])), ["999.99"]);
});
test("the texts of the pages exist in Arabic and Urdu", { skip: !full }, () => {
  const { createTranslator, norm } = require(path.join(root, "Assets/app/i18n/00-i18n-core.js")), dict = { lang: "ar", s: {}, p: {} };
  for (const f of fs.readdirSync(path.join(root, "i18n/src"))) for (const r of JSON.parse(read(`i18n/src/${f}`))) { const e = norm(r[0]); if (e && r[1] && r[2]) (/\{\d+\}/.test(e) ? dict.p : dict.s)[e] = r[1]; }
  const tr = createTranslator(dict), missing = []; for (const f of ["50-jarvis-ui.js", "55-jarvis-pages.js"]) for (const m of read(`Assets/app/jarvis/${f}`).matchAll(/>([A-Z][^<>`${}]{12,400})</g)) { const x = m[1].trim(); if (/^[A-Z][a-z' ]/.test(x) && !tr.translate(x)) missing.push(x); }
  assert.deepEqual(missing, []);
});
/** The adapter as the cloud service uses it. */
async function loadProviders() { const src = read(dir + "providers.ts"); let P; try { P = await import(require("node:url").pathToFileURL(path.join(root, dir, "providers.ts")).href); } catch (e) { if (/parameter propert|not supported in strip/i.test(String(e))) { const f = path.join(require("node:os").tmpdir(), `jv-providers-${process.pid}.ts`); fs.writeFileSync(f, src.replace(/constructor\(public code: ([^,]+(?:\| "[a-z_]+")*), message: string, public retry = false\) \{ super\(message\); \}/, 'code: any; retry: boolean; constructor(code: any, message: string, retry = false) { super(message); this.code = code; this.retry = retry; }')); P = await import(require("node:url").pathToFileURL(f).href); fs.rmSync(f); } else throw e; } return P; }
test("provider errors are named by their real reason", { skip: !cloud || !process.features?.typescript }, async () => {
  const P = await loadProviders();
  const quota = (x, model, id = "PerMinute") => ({ error: { code: 429, status: "RESOURCE_EXHAUSTED", message: `You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://ai.google.dev/gemini-api/docs/rate-limits. To monitor your current usage, head to: https://ai.dev/rate-limit. \n* Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: ${x}, model: ${model}\nPlease retry in 17.5s.`, details: [{ violations: [{ quotaId: `GenerateRequests${id}PerProjectPerModel-FreeTier` }] }] } });
  const cases = [
    ["gemini", 429, quota(0, "gemini-3.8-flash"), "quota", /no free use of gemini-3\.8-flash/], ["gemini", 429, quota(20, "gemini-3.8-flash", "PerDay"), "quota", /Today's free limit/], ["gemini", 429, quota(5, "gemini-3.8-flash"), "busy", /few requests per minute/],
    ["gemini", 429, { error: { code: "quota_exceeded", message: "You exceeded your current quota, please check your plan and billing details." } }, "quota", /Today/], ["gemini", 429, { error: { code: "rate_limit_exceeded", message: "You exceeded your current quota, please check your plan and billing details." } }, "busy", /minute/],
    ["gemini", 400, { error: { code: 400, status: "FAILED_PRECONDITION", message: "Gemini API free tier is not available in your country. Please enable billing on your project in Google AI Studio." } }, "region", /region of the server/], ["gemini", 402, { error: { code: "payment_required", message: "x" } }, "no_credit", /prepaid credit/], ["gemini", 400, { error: { status: "INVALID_ARGUMENT", message: "API key not valid. Please pass a valid API key." } }, "bad_key", /not accepted/],
    ["openai", 429, { error: { type: "insufficient_quota", code: "insufficient_quota", message: "You exceeded your current quota, please check your plan and billing details." } }, "no_credit", /ChatGPT subscription does not include/], ["openai", 429, { error: { type: "billing_error", code: "credit_balance_exhausted", message: "x" } }, "no_credit", /ChatGPT/], ["openai", 429, { error: { code: "project_spend_limit_exceeded", message: "x" } }, "no_credit", /spending limit/i],
    ["openai", 429, { error: { type: "tokens", code: "rate_limit_exceeded", message: "Rate limit reached for gpt-6.2-sol. You can increase it by adding a payment method to your account at https://platform.openai.com/account/billing." } }, "busy", /busy/], ["openai", 401, { error: { code: "invalid_api_key", message: "Incorrect API key provided: sk-proj-abcdefghijk" } }, "bad_key", /not accepted/], ["openai", 403, { error: { message: "You do not have access to this model" } }, "model", /./],
    ["anthropic", 400, { type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits." } }, "no_credit", /Claude subscription is billed separately/], ["anthropic", 402, { error: { type: "billing_error", message: "x" } }, "no_credit", /platform\.claude\.com/], ["anthropic", 429, { error: { type: "rate_limit_error", message: "You have reached your API usage limits: x", details: { error_code: "enforced_spend_limit_reached" } } }, "no_credit", /spending limit/i],
    ["anthropic", 429, { error: { type: "rate_limit_error", message: "This request would exceed your rate limit" } }, "busy", /busy/], ["anthropic", 529, { error: { type: "overloaded_error", message: "Overloaded" } }, "busy", /busy/], ["anthropic", 400, { error: { type: "invalid_request_error", message: "anthropic-workspace-id header is required" } }, "bad_key", /one workspace/]
  ];
  for (const [p, st, body, code, text] of cases) { const e = P.toError(p, st, body); assert.equal(e.code, code, `${p} ${st} ${JSON.stringify(body).slice(0, 120)}`); assert.match(e.message, text); assert.ok(e.message.length <= 300); }
  for (const k of ["AQ.Ab8RN6Jabcdefgh_ijk-lmn", "AIzaSyA1234567890abc", "sk-proj-abc_DEF-123456"]) assert.doesNotMatch(P.clean(`Key ${k} is wrong`), /abc/);
  assert.doesNotMatch(P.clean("the secret zzz-very-own-secret here", "zzz-very-own-secret"), /very-own/);
});
test("no general style of the app can colour the assistant (rows, fields, buttons, focus, scroll bars)", () => {
  const css = read("Assets/jarvis/jarvis.css"), guard = css.slice(css.indexOf("/* Guard.")); assert.ok(guard.length > 1000);
  for (const need of [/tbody tr:hover\{background:var\(/, /thead th\{background:var\(/, /select,textarea\):is\(#jv-b,\*\)\{background-color:var\(--jv-input\)!important/, /:is\(option,optgroup\)[^{]*\{background:var\(--jv-pop\)!important/, /:is\(:disabled,\[aria-disabled=true\]\)\{[^}]*color:var\(--jv-dim\)!important/, /:focus-visible\{outline:2px solid var\(--jv-cyan\)!important/, /scrollbar-color:var\(--jv-line\)/, /::selection\{background:var\(/, /accent-color:var\(--jv-blue\)/, /\.triplem-password-eye[^{]*\{[^}]*color:var\(--jv-dim\)!important/]) assert.match(guard, need);
  const lum = h => { const f = i => { const x = parseInt(h.slice(i, i + 2), 16) / 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }; return .2126 * f(1) + .7152 * f(3) + .0722 * f(5); };
  for (const m of css.matchAll(/\.is-primary\{background:linear-gradient\((#[0-9a-f]{6}),/g)) assert.ok(1.05 / (lum(m[1]) + .05) >= 4.5, `white text on ${m[1]} is hard to read`);
});
test("speech requests keep the documented form, refusals keep their reason", () => {
  const v = read("Assets/app/jarvis/40-jarvis-voice.js"); assert.match(v, /testHearing/); assert.match(v, /playing\.size \? 900 : 160/); assert.match(v, /localService/);      // few requests; the device voice takes over without sending text away
  assert.match(read("Assets/app/jarvis/50-jarvis-ui.js"), /data-act="voice-browser"/);      // another recognition only after a click
  if (!cloud) return; const s = read(dir + "voice.ts"), i = read(dir + "index.ts");
  assert.doesNotMatch(s, /language_hints|not available at the moment/); assert.match(s, /language_codes: \[CODE\[known\]\]/); assert.match(s, /input: \[sound\]/); assert.match(s, /type: "audio", data: b64\(audio\), mime_type/); assert.match(s, /gemini-transcribe-1/);
  assert.match(s, /tried\(w\.model, none\(\), false\)/); assert.match(i, /spoken\(u, p, mode, "speech_in"\)/); assert.match(i, /spoken\(u, p, mode, "speech_out"\)/); assert.doesNotMatch(read(dir + "agent.ts"), /"Indexing failed"/);
});
test("listening follows the person, not the room", () => {
  const v = read("Assets/app/jarvis/40-jarvis-voice.js"); assert.match(v, /autoGainControl: false/); assert.doesNotMatch(v, /autoGainControl: true/); assert.match(v, /near \* part/); assert.match(v, /loud < near \* 0\.42/); assert.match(v, /det\.peak \* 0\.35/);
  assert.match(v, /V\.once = !V\.wake && keep\.get\(TALK\) !== "on"/); assert.match(v, /session\+\+; release\(\); V\.mode = "off"; V\.reply = true/); assert.match(v, /det\.idle >= \(V\.once \? 300 : 3000\)/);      // one question per press; no endless listening
  const u = read("Assets/app/jarvis/50-jarvis-ui.js"); for (const a of ["voice-send", "voice-keep"]) assert.ok(u.includes(`data-act="${a}"`) && u.includes(`case "${a}"`), a);
});

// ---- 2026-12-28: NVIDIA NIM as the fourth provider ----------------------------------------------------------------------
const ts = { skip: !cloud || !process.features?.typescript }, NL = "nvidia/nemotron-3.5-lightning-30b-a3b";
test("NVIDIA: every answer is named by its real reason, and never as unlimited or free for ever", ts, async () => {
  const P = await loadProviders(), x = (status, title, detail) => ({ status, title, ...(detail ? { detail } : {}) });
  for (const [st, b, code, text] of [[401, x(401, "Unauthorized", "Authentication failed"), "bad_key", /did not accept/], [403, x(403, "Forbidden", "Authorization failed"), "bad_key", /Public API Endpoints/], [404, x(404, "Not Found", "Function '12-ab': Not found for account 'zz'"), "model", /to your account/], [410, x(410, "Gone", "The model has reached its end of life"), "model", /retired/], [402, x(402, "Payment Required"), "no_credit", /free use of this account is over/], [429, x(429, "Too Many Requests"), "busy", /limit of your account/], [500, x(500, "Internal Server Error", "Inference error"), "busy", /server of NVIDIA/], [504, x(504, "Gateway Timeout"), "network", /too long/], [422, { detail: [{ msg: "Extra inputs are not permitted: seed" }] }, "failed", /Extra inputs/]]) { const e = P.toError("nvidia", st, b); assert.equal(e.code, code, String(st)); assert.match(e.message, text); assert.ok(e.message.length <= 300, e.message); assert.doesNotMatch(e.message, /unlimited|always free|permanently/i); }
  assert.doesNotMatch(P.clean("Key nvapi-abc_DEF-123456 is wrong"), /abc/); assert.equal(P.PROVIDERS.at(-1), "nvidia"); assert.equal(P.cost("nvidia", NL, { input: 9, cached: 0, output: 9, searches: 0 }), null);      // no invented price
});
test("NVIDIA: list, streaming, functions and hidden thoughts", ts, async () => {
  const P = await loadProviders(), real = globalThis.fetch, asked = []; let answer;
  globalThis.fetch = async (u, o = {}) => { asked.push({ u: String(u), h: o.headers, b: o.body ? JSON.parse(o.body) : null }); return answer(asked.at(-1)); };
  const sse = l => new Response(l.map(e => `data: ${typeof e === "string" ? e : JSON.stringify(e)}\n\n`).join(""), { headers: { "content-type": "text/event-stream" } }), c = (delta, finish_reason = null) => ({ choices: [{ index: 0, delta, finish_reason }] });
  try {
    answer = () => Response.json({ data: ["nvidia/nv-embedqa-e5-v5", "meta/llama-3.3-70b-instruct", "nvidia/llama-3.1-nemoguard-8b-content-safety", "maker/new-model", NL].map(id => ({ id })) });
    const l = await P.listModels("nvidia", "nvapi-testkey"); assert.deepEqual(l.map(m => m.id), [NL, "maker/new-model", "meta/llama-3.3-70b-instruct"]); assert.equal(l[1].caps.tools, undefined); assert.equal(l[2].caps.tools, true); assert.equal(P.pick(l, "deep").id, NL); assert.doesNotMatch(JSON.stringify(l), /free/i);
    assert.equal(P.pick([{ id: "a-1", tier: "standard", caps: {} }, { id: "a-2", tier: "standard", caps: {} }], "standard").id, "a-2");      // the choice of the other providers is as before
    answer = r => r.b.stream_options ? Response.json({ detail: [{ msg: "Extra inputs are not permitted: stream_options" }] }, { status: 422 }) : sse([c({ role: "assistant", content: "" }), c({ reasoning_content: "hidden" }), c({ content: "<thi" }), c({ content: "nk>secret</th" }), c({ content: "ink>\n\nYou " }), c({ content: "spent 5." }), c({ tool_calls: [{ index: 0, id: "call_0", function: { name: "calculate", arguments: "" } }] }), c({ tool_calls: [{ index: 0, function: { arguments: "{\"a\"" } }] }), c({ tool_calls: [{ index: 0, function: { arguments: ":1}" } }] }), c({}, "tool_calls"), "[DONE]"]);
    let live = ""; const r = await P.generate("nvidia", { key: "nvapi-testkey", model: NL, caps: l[0].caps, system: "S", tools: [{ name: "calculate", description: "d", schema: { type: "object", properties: {} } }], maxTokens: 500, onText: d => { live += d; }, messages: [{ role: "user", parts: [{ t: "text", text: "q" }] }, { role: "assistant", text: "", calls: [{ id: "call_0", name: "calculate", args: {} }], raw: null }, { role: "tool", results: [{ id: "call_0", name: "calculate", out: "1" }] }] });
    assert.equal(r.text, "You spent 5."); assert.equal(live, r.text); assert.deepEqual(r.calls.map(x => [x.name, x.args]), [["calculate", { a: 1 }]]); assert.notEqual(r.calls[0].id, "call_0"); assert.deepEqual([r.usage.input, r.usage.output], [0, 0]);
    const b = asked.at(-1).b; assert.ok(asked.every(x => x.u.startsWith("https://integrate.api.nvidia.com/v1/"))); assert.equal(asked.at(-1).h.Authorization, "Bearer nvapi-testkey"); assert.deepEqual(b.messages.map(m => m.role), ["system", "user", "assistant", "tool"]); assert.equal(b.messages[3].tool_call_id, "call_0"); assert.ok(!("stream_options" in b));
    answer = () => sse([c({ content: "half" })]); await assert.rejects(P.generate("nvidia", { key: "k", model: NL, caps: {}, system: "S", tools: [], maxTokens: 9, messages: [{ role: "user", parts: [{ t: "text", text: "q" }] }] }), /interrupted/);
    asked.length = 0; answer = () => Response.json({ status: 429, title: "Too Many Requests" }, { status: 429, headers: { "retry-after": "0.1" } }); await assert.rejects(P.generate("nvidia", { key: "k", model: NL, caps: {}, system: "S", tools: [], maxTokens: 9, messages: [{ role: "user", parts: [{ t: "text", text: "q" }] }] }), /limit/); assert.equal(asked.length, 2);      // one more try, not more
  } finally { globalThis.fetch = real; }
});
test("NVIDIA: its own panel, and no silent change to another provider", { skip: !cloud }, () => {
  const p = read("Assets/app/jarvis/55-jarvis-pages.js"), a = read(dir + "agent.ts"), core = read("Assets/app/jarvis/30-jarvis-core.js");
  for (const t of ["Create API key at NVIDIA", "https://build.nvidia.com/", "Replace key", "Remove key", "Refresh models", "Use this provider", 'type="password" name="key"']) assert.ok(p.includes(t), t);
  assert.match(a, /No other provider was used instead/); assert.match(core, /const aiLost = /); assert.match(a, /st\.noWeb && t\.name === "web_search"/); assert.match(core, /\["anthropic", "openai", "gemini", "nvidia"\]/);
});
test("SQL 260 only widens the list of providers", { skip: !full }, () => {
  const s = read("migrations/260_jarvis_nvidia_nim.sql"), code = s.replace(/--[^\n]*/g, ""); assert.doesNotMatch(code, /\b(drop\s+(table|column|function|policy)|truncate|delete\s+from|update\s+public|grant)\b/i); assert.match(code, /^\s*begin;/); assert.match(code, /commit;/);
  assert.equal((code.match(/drop constraint/g) || []).length, 1); assert.match(code, /''anthropic'',''openai'',''gemini'',''nvidia''/); assert.match(read("migrations/ROLLBACK_260_only_if_needed.sql"), /^-- Do not run on live DB/);
});
