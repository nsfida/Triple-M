"use strict";
// Marketing > Find new · map area (2026-12-01): geometry, cells, and the discovery runner
// (concurrency, retries with backoff, splitting full cells, duplicates, cancel, limit, resume).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = rel => fs.readFileSync(path.join(root, rel), "utf8");
const exists = rel => fs.existsSync(path.join(root, rel));
const src = read("Assets/app/admin/09-marketing-map.js");

function load(){
  const store = new Map();
  const win = {};
  const ctx = { window: win, document: { createElement: () => ({}), querySelector: () => null, head: { appendChild(){} } }, console,
    setTimeout: (f, ms) => setTimeout(f, Math.min(ms, 5)), clearTimeout, AbortController, Promise, Math, Date, JSON, Number, String, Array, Set, Map, Object, Error, encodeURIComponent,
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) } };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  return { D: win.TriplemMarketingDiscovery, A: win.TriplemMarketingArea, store };
}
const circle = { type: "circle", lat: 25.2, lon: 55.27, r: 5000, label: "Downtown" };
const item = (ref, extra = {}) => ({ source_ref: ref, name: ref, email: `${ref}@x.ae`, lat: 25.2, lon: 55.27, ...extra });

test("scripts load before Marketing and the map styles are bundled", () => {
  for (const page of ["index.html", "ar/index.html", "ur/index.html"]) {
    const html = read(page);
    assert.ok(html.indexOf("admin/09-marketing-map.js?") > 0 && html.indexOf("admin/09-marketing-map.js?") < html.indexOf("admin/06-marketing.js?"), page);
  }
  assert.ok(read("Assets/style/app.feature.bundle.css").includes(".tm-mkmap-map"));
});

test("geometry: areas, inside checks, validation", () => {
  const { D } = load(); const T = D._test;
  assert.ok(T.inside(25.2, 55.28, circle));
  assert.ok(!T.inside(25.3, 55.27, circle));
  const km2 = T.areaKm2(circle); assert.ok(km2 > 78 && km2 < 79, String(km2));
  const sq = { type: "poly", pts: [[25, 55], [25.1, 55], [25.1, 55.1], [25, 55.1]] };
  const a = T.areaKm2(sq); assert.ok(a > 110 && a < 115, String(a));
  assert.equal(D.validArea(null), "Choose an area on the map first.");
  assert.match(D.validArea({ type: "rect", s: 24, w: 54, n: 26.5, e: 55 }), /too large/);
  assert.match(D.validArea({ ...circle, r: 40000 }), /radius/);
  assert.equal(D.validArea(circle), "");
  assert.deepEqual(JSON.parse(JSON.stringify(T.shapeForServer(circle))), { type: "circle", lat: 25.2, lon: 55.27, r: 5000 });
});

test("cells cover the area, stay small and skip corners outside it", () => {
  const { D } = load();
  const cells = D.planCells(circle);
  assert.ok(cells.length >= 4 && cells.length <= 48, String(cells.length));
  for (const c of cells) assert.ok(c.n - c.s <= 0.5 && c.e - c.w <= 0.5);
  const big = D.planCells({ type: "rect", s: 24.6, w: 54.6, n: 25.6, e: 55.6 });
  assert.ok(big.length <= 48, String(big.length));
  const triArea = { type: "poly", pts: [[25, 55], [25.3, 55], [25, 55.3]] };
  const tri = D.planCells(triArea);
  assert.ok(tri.every(c => D._test.cellTouches(c, triArea)));
  assert.ok(!tri.some(c => c.n > 25.28 && c.e > 55.28), "the corner outside the triangle is left out");
});

test("runner: two at a time, retries busy cells, splits full ones, removes duplicates, saves and forgets", async () => {
  const { D, store } = load();
  const job = D.newJob({ category: "insurance", area: circle, limit: 0 });
  const n0 = job.cells.length;
  let active = 0, peak = 0, calls = 0; const fails = new Map();
  const call = async body => {
    calls++; active++; peak = Math.max(peak, active);
    await new Promise(r => setTimeout(r, 2));
    active--;
    const id = `${body.cell.s},${body.cell.w}`;
    assert.equal(body.action, "cell"); assert.equal(body.shape.type, "circle");
    if (!fails.has(id)) { fails.set(id, 1); if (calls % 3 === 0) { const e = new Error("busy"); e.code = "osm_busy"; throw e; } }
    const first = body.cell.s === job.cells[0].s && body.cell.w === job.cells[0].w && !body._seen;
    return { items: [item("dup"), item(`n${calls}`)], truncated: first && calls < 3, skipped: 1 };
  };
  const r = D.run(job, { call, owner: "u1" });
  await r.done;
  assert.ok(peak <= 2, `at most two at a time (${peak})`);
  assert.equal(job.status, "done");
  assert.ok(job.stats.retries >= 1, "busy cells were retried");
  assert.ok(job.cells.length >= n0, "full cells were split");
  assert.equal(job.items.filter(x => x.source_ref === "dup").length, 1, "duplicates removed");
  assert.ok(job.stats.duplicates >= n0 - 1);
  assert.equal(store.size, 0, "a finished search is not kept for resuming");
});

test("runner: cancel keeps results, resume finishes the rest, failed cells can be retried", async () => {
  const { D, store } = load();
  const job = D.newJob({ category: "retail", area: { type: "rect", s: 25, w: 55, n: 25.2, e: 55.2 }, limit: 0 });
  let n = 0, ctl;
  const slowCall = async () => { n++; if (n === 3) ctl.cancel(); await new Promise(r => setTimeout(r, 2)); return { items: [item(`a${n}`)] }; };
  ctl = D.run(job, { call: slowCall, owner: "u2" });
  await ctl.done;
  assert.equal(job.status, "cancelled");
  assert.ok(job.items.length >= 1);
  assert.ok(D.counts(job).pending > 0);
  assert.equal(store.size, 1, "the stopped search is saved");
  const again = D.load("u2");
  assert.equal(again.items.length, job.items.length);
  let bad = 0;
  const r2 = D.run(again, { call: async () => { if (++bad === 1) { const e = new Error("Unsupported"); e.status = 400; throw e; } return { items: [item(`b${bad}`)] }; }, owner: "u2" });
  await r2.done;
  assert.equal(again.status, "partial", "a cell with a permanent error is marked failed");
  assert.equal(D.counts(again).failed, 1);
  D.retryFailed(again);
  await D.run(again, { call: async () => ({ items: [] }), owner: "u2" }).done;
  assert.equal(again.status, "done");
  assert.equal(store.size, 0);
});

test("runner: stops at the limit and switches to this computer when the server address is refused", async () => {
  const { D } = load();
  const job = D.newJob({ category: "retail", area: { type: "rect", s: 25, w: 55, n: 25.25, e: 55.25 }, limit: 3 });
  let i = 0;
  await D.run(job, { call: async () => ({ items: [item(`l${++i}`), item(`m${i}`)] }) }).done;
  assert.equal(job.status, "limit");
  assert.ok(job.items.length >= 3 && job.items.length <= 6);

  const j2 = D.newJob({ category: "retail", area: circle, limit: 0 });
  const seen = [];
  const call = async body => {
    seen.push(body.plan_only ? "plan" : body.elements ? "elements" : "server");
    if (!body.plan_only && !body.elements) { const e = new Error("refused"); e.code = "osm_unreachable"; throw e; }
    if (body.plan_only) return { query: "q", endpoints: ["https://overpass.example/api"] };
    return { items: [item(`e${seen.length}`)] };
  };
  await D.run(j2, { call, browserFetch: async () => [{ type: "node", id: 1 }] }).done;
  assert.ok(j2.stats.browser, "switched to this computer");
  assert.ok(seen.includes("plan") && seen.includes("elements"));
  assert.equal(j2.status, "done");
});

test("runner: an older server function is detected and the compatible path is used for every area", async () => {
  const { D } = load();
  const job = D.newJob({ category: "insurance", area: circle, limit: 0 });
  const used = [];
  const old = async () => { const e = new Error("Unsupported action"); e.status = 400; e.code = "bad_request"; throw e; };
  await D.run(job, { call: old, compat: async b => { used.push(b.cell); return { items: [item(`c${used.length}`)] }; }, concurrency: 2 }).done;
  assert.equal(job.status, "done", "no area fails because two areas met the old server at the same time");
  assert.ok(job.stats.compat);
  assert.match(job.note, /older version/);
  assert.equal(used.length, job.cells.filter(c => c.status === "done").length);
});

test("runner: a permanent error on several areas stops the search and is shown, not hidden", async () => {
  const { D } = load();
  const job = D.newJob({ category: "insurance", area: circle, limit: 0 });
  let calls = 0;
  await D.run(job, { call: async () => { calls++; const e = new Error("Only the Main Admin can use Marketing."); e.status = 403; throw e; } }).done;
  assert.equal(job.status, "error");
  assert.equal(job.fatal, "Only the Main Admin can use Marketing.");
  assert.ok(calls <= 4, `stopped early (${calls} calls)`);
});

test("server: the cell action checks the area and limits each cell", { skip: !exists("supabase/functions/marketing-finder/index.ts") }, () => {
  const s = read("supabase/functions/marketing-finder/index.ts");
  const lib = read("supabase/functions/marketing-finder/lib.ts");
  assert.match(s, /if \(action === "cell"\) \{/);
  assert.match(s, /const box = validBox\(body\.cell\);/);
  assert.match(s, /inShape\(la, lo, shape\)/);
  assert.match(s, /busy \? "osm_busy" : "osm_unreachable"/);
  assert.ok(s.indexOf('await callRpc("app_marketing_finder_authorize"') < s.indexOf('if (action === "cell")'), "Main Admin check first");
  assert.match(lib, /if \(x\.n - x\.s > maxDeg \|\| x\.e - x\.w > maxDeg\) return null;/);
});

test("satellite key: never in the source, Esri attribution shown", () => {
  assert.match(src, /Powered by <a href="https:\/\/www\.esri\.com"/);
  assert.match(src, /ibasemaps-api\.arcgis\.com\/arcgis\/rest\/services\/World_Imagery\/MapServer\/tile\/\{z\}\/\{y\}\/\{x\}/);
  assert.doesNotMatch(src, /AAPK[A-Za-z0-9_-]{10,}/);
  if (exists("migrations/253_marketing_map_and_backup.sql")) {
    const sql = read("migrations/253_marketing_map_and_backup.sql").replace(/--[^\n]*/g, "");
    assert.doesNotMatch(sql, /\bdrop\s+(table|column)\b|\btruncate\b|\bdelete\s+from\b/i);
    assert.match(sql, /app_require_protected_admin\(\)/);
    assert.match(sql, /array\[''map_key''\]/, "the key is left out of backups");
  }
});

test("brand spelling", () => {
  const bad = "TRIPLE" + "m";
  assert.ok(!src.includes(bad));
});

test("older server: the whole selected area is asked for at once, and busy map servers are rested (2026-12-02)", () => {
  const ui = read("Assets/app/admin/06-marketing.js");
  assert.match(ui, /const whole = await wholeArea\(base, plan\);/);
  assert.match(ui, /const WHOLE_MAX = 2000;/);
  assert.match(ui, /els\.length > WHOLE_MAX \? null : els/, "an area with too many places falls back to small areas");
  assert.match(ui, /truncated: !whole && raw\.length > 200/);
  assert.match(ui, /\[429, 502, 503, 504\]\.includes\(r\.status\)\) osmHealth\.busyUntil\.set\(url, Date\.now\(\) \+ 45000\)/);
  assert.match(ui, /const OSM_EXTRA = \["https:\/\/maps\.mail\.ru\/osm\/tools\/overpass\/api\/interpreter"\];/);
  for (const html of ["index.html", "ar/index.html", "ur/index.html"]) {
    const csp = /connect-src[^;"]*/.exec(read(html))[0];
    assert.ok(csp.includes("https://maps.mail.ru"), `${html}: the extra map server is allowed by the page's security policy`);
  }
});
