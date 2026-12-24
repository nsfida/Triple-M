"use strict";
// JARVIS (2026-12-23): understanding, wording, figure check, files, wiring and safety rules.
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
  for (const f of ["index.html", "ar/index.html", "ur/index.html"]) { const h = read(f); assert.match(h, /Assets\/app\/jarvis\/00-jarvis-access\.js\?v=/); assert.doesNotMatch(h, /Assets\/app\/jarvis\/[1-9]0-/); assert.match(h, /connect-src[^;]*http:\/\/127\.0\.0\.1:8766 ws:\/\/127\.0\.0\.1:8766/); }
  assert.ok(fs.statSync(path.join(root, "Assets/app/jarvis/00-jarvis-access.js")).size < 11000);
});
test("the page contains no user name, key or paid service", () => {
  const dir = path.join(root, "Assets/app/jarvis"), all = fs.readdirSync(dir).map(f => fs.readFileSync(path.join(dir, f), "utf8")).join("\n");
  assert.doesNotMatch(all, /nsfida|service_role|api[_-]?key\s*[:=]|openai|anthropic|elevenlabs|deepgram|\beval\(|new Function/i);
  assert.match(all, /app_jarvis_action_prepare/); assert.match(all, /app_jarvis_task_finish/); assert.doesNotMatch(all, /setInterval\((?!\(\) => \{ if \(mine)/);
});
test("the database part is additive and locked", { skip: !full }, () => {
  const s = read("migrations/255_jarvis_assistant.sql"); assert.doesNotMatch(s, /^\s*(drop table|truncate)\b/im); assert.match(s, /enable row level security/); assert.match(s, /revoke all on table public\.%I from public, anon, authenticated/);
  assert.match(s, /A transfer has two sides/); assert.doesNotMatch(s, /execute\s+(p_|k\.args|a->>)/i);
});
test("the knowledge file and its migration belong together", { skip: !full }, () => { require("node:child_process").execFileSync(process.execPath, [path.join(root, "scripts/build_jarvis_knowledge.js"), "--check"], { stdio: "pipe" }); });
test("the engine only listens on this computer", { skip: !full }, () => { const c = read("jarvis-engine/jarvis_engine/config.py"); assert.match(c, /"host": "127\.0\.0\.1"/); assert.match(read("jarvis-engine/jarvis_engine/server.py"), /only allowed outside this computer with a TLS certificate/); });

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

function engineCore({ paired = true, statusLoaded = false, permission = "granted", origin = "http://localhost", health, blocked = false }) {
  const calls = [], listeners = {}, status = { allowed: true, paired, config: {}, prefs: {}, capabilities: ["voice"], tools: [] };
  const w = { TriplemJarvisBrain: {}, TriplemJarvisActions: {}, TriplemJarvis: { refresh: async () => status } };
  const ctx = vm.createContext({ window: w, console, setTimeout, clearTimeout, performance, AbortController, crypto: globalThis.crypto, DOMException, Date, Math, JSON, String, Number, Promise,
    localStorage: { m: {}, getItem(k) { return this.m[k] ?? null; }, setItem(k, v) { this.m[k] = v; }, removeItem(k) { delete this.m[k]; } },
    document: { documentElement: { lang: "en" }, addEventListener: (n, f) => { listeners[n] = f; } },
    navigator: { permissions: { query: async () => ({ state: permission }) } },
    supabaseRpc: async fn => { calls.push(fn); return fn === "app_jarvis_engine_ticket" ? { ok: true, ticket: "t.t", expires_in: 28800 } : {}; },
    fetch: async (url, o) => { calls.push(`${o.mode || "cors"} ${url}`); if (blocked) { listeners.securitypolicyviolation({ blockedURI: url }); throw new TypeError("Failed to fetch"); } const r = health(o); if (r === null) throw new TypeError("Failed to fetch"); return { ok: r.status === undefined, status: r.status || 200, json: async () => r }; } });
  vm.runInContext(read("Assets/app/jarvis/30-jarvis-core.js"), ctx); if (statusLoaded) w.TriplemJarvisCore.S.status = status;
  return { C: w.TriplemJarvisCore, calls };
}
const READY = { ok: true, engine: "1.1.0", paired: true, ticket: true, llm: { available: true, models: ["qwen3.5:4b"] }, voice: { stt: true, voices: [{}, {}] } };
test("Check contacts the engine also when only the Control Center is open", async () => {
  const { C, calls } = engineCore({ health: () => READY }); assert.equal(C.S.status, null); await C.checkEngine({ user: true });
  assert.equal(C.engine.state, "ready"); assert.ok(calls.some(c => c.includes("127.0.0.1:8766/health"))); assert.equal(C.engineReport().ok, true); assert.ok(C.engineReport().steps.every(x => x[0] === true));
});
test("every way the connection can fail has its own state and advice", async () => {
  const cases = [
    [{ paired: false, health: () => READY }, "not_paired"], [{ permission: "denied", health: () => READY }, "denied"], [{ blocked: true, health: () => READY }, "page_old"],
    [{ health: () => null }, "unavailable"], [{ health: o => o.mode === "no-cors" ? READY : null }, "refused"], [{ health: () => ({ ok: false, error: "origin", engine: "1.1.0", status: 403 }) }, "refused"],
    [{ health: () => ({ ok: true, engine: "1.1.0", ticket: false, reason: "bad_ticket" }) }, "bad_pairing"], [{ health: () => ({ ok: true, engine: "1.1.0", ticket: false, reason: "ticket_expired" }) }, "bad_pairing"],
  ];
  const seen = new Set();
  for (const [o, want] of cases) { const { C } = engineCore(o); await C.checkEngine({ user: true }); assert.equal(C.engine.state, want); const r = C.engineReport(), bad = r.steps.filter(x => x[0] === false); assert.ok(!r.ok && bad.length && bad.every(x => x[2]), want); seen.add(bad[0][1] + bad[0][2]); }
  assert.ok(seen.size >= 7);
  const { C } = engineCore({ health: () => ({ ...READY, llm: { available: false, models: [] } }) }); await C.checkEngine({ user: true }); assert.equal(C.engine.state, "ready"); assert.match(C.engineReport().steps.find(x => x[0] === false)[1], /Ollama is not running/);
});
test("the texts of the check exist in Arabic and Urdu", { skip: !full }, () => {
  const have = new Set(JSON.parse(read("i18n/src/z-jarvis.json")).map(x => x[0])), src = read("Assets/app/jarvis/30-jarvis-core.js"), part = src.slice(src.indexOf("function engineReport"), src.indexOf("function engineHtml"));
  for (const m of part.matchAll(/"([A-Z][^"]{12,})"/g)) assert.ok(have.has(m[1]), `not translated: ${m[1]}`);
});
test("the Windows files can be read by Windows", { skip: !full }, () => {
  for (const f of ["Install", "Pair", "Start", "Test"]) { const b = read(`jarvis-engine/${f} JARVIS Engine.bat`); assert.ok(!/[^\r]\n/.test(b), `${f}: line ends`); assert.ok(/^[\x00-\x7f]*$/.test(b), `${f}: plain letters`); }
  assert.match(read("jarvis-engine/jarvis_engine/__init__.py"), /1\.1\.0/); assert.match(read("Assets/app/jarvis/30-jarvis-core.js"), /ENGINE_NEEDED = \[1, 1, 0\]/);
});
