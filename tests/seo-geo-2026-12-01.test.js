"use strict";
// SEO/GEO update (2026-12-01): city guides, Microsoft Store links, admin SEO workspace, ad drafts.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { execFileSync } = require("node:child_process");

const root = path.join(__dirname, "..");
const read = rel => fs.readFileSync(path.join(root, rel), "utf8");
const { CITIES, REVIEWED } = require("../scripts/build_city_pages.js");

function workspace(){
  const win = {};
  const ctx = { window: win, console, encodeURIComponent, URL };
  vm.createContext(ctx);
  vm.runInContext(read("Assets/app/admin/10-seo-workspace.js"), ctx);
  return win.TriplemSeoWorkspace;
}

test("city pages are generated, current and linked", () => {
  execFileSync(process.execPath, [path.join(root, "scripts/build_city_pages.js"), "--check"], { stdio: "pipe" });
  assert.deepEqual(CITIES.map(c => c.slug).sort(), ["abu-dhabi", "dubai", "islamabad", "karachi", "lahore", "peshawar", "sharjah"]);
  const uae = read("regions/uae.html"), pk = read("regions/pakistan.html"), hub = read("regions/index.html");
  const llms = read("llms.txt"), rl = read("regions/llms.txt"), sitemap = read("sitemap.xml");
  for (const c of CITIES) {
    const html = read(`regions/${c.slug}.html`);
    assert.ok((c.countryPage === "uae" ? uae : pk).includes(`/regions/${c.slug}.html`), `${c.slug} linked from its country page`);
    assert.ok(hub.includes(`/regions/${c.slug}.html`) && llms.includes(`regions/${c.slug}.html`) && rl.includes(`regions/${c.slug}.md`), c.slug);
    assert.ok(sitemap.includes(`https://triplem.vip/regions/${c.slug}.html`), `${c.slug} in sitemap`);
    assert.ok(fs.existsSync(path.join(root, `regions/${c.slug}.md`)));
    assert.equal((html.match(/<h1\b/g) || []).length, 1);
    assert.match(html, new RegExp(`<link href="https://triplem.vip/regions/${c.slug}.html" rel="canonical"/>`));
    assert.match(html, /apps\.microsoft\.com\/detail\/9MV028GH5NPX\?hl=en-us&amp;gl=(AE|PK)&amp;ocid=pdpshare/);
    assert.match(html, new RegExp(`Checked on ${REVIEWED}`));
    assert.doesNotMatch(html, /FAQPage/, "FAQ structured data stays on the FAQ page only");
    const words = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length;
    assert.ok(words >= 700, `${c.slug}: ${words} words`);
  }
});

test("city pages are not copies of each other", () => {
  const body = slug => read(`regions/${slug}.html`).replace(/<head>[\s\S]*?<\/head>/, "").replace(/<footer[\s\S]*$/, "").replace(/<[^>]+>/g, " ");
  const shingles = text => { const w = text.toLowerCase().split(/\W+/).filter(Boolean); const s = new Set(); for (let i = 0; i + 5 <= w.length; i++) s.add(w.slice(i, i + 5).join(" ")); return s; };
  const sets = Object.fromEntries(CITIES.map(c => [c.slug, shingles(body(c.slug))]));
  for (const a of CITIES) for (const b of CITIES) {
    if (a.slug >= b.slug) continue;
    const A = sets[a.slug], B = sets[b.slug]; let common = 0; A.forEach(x => { if (B.has(x)) common++; });
    const sim = common / Math.min(A.size, B.size);
    // pages of the same country share their verified tax section and the product section; the rest must differ
    assert.ok(sim < 0.6, `${a.slug} vs ${b.slug}: ${Math.round(sim * 100)}% the same`);
  }
});

test("tax facts name their authority and state what the app does not do", () => {
  for (const c of CITIES) {
    assert.ok(c.links.length >= 1 && c.links.every(([u]) => /^https:\/\/(tax\.gov\.ae|mof\.gov\.ae|fbr\.gov\.pk|www\.srb\.gos\.pk|pra\.punjab\.gov\.pk|kpra\.kp\.gov\.pk)\//.test(u)), c.slug);
    assert.match(c.boundary, /^Triplem VIP is not an? /);
  }
});

test("ad drafts keep to the search ad limits and the Store links carry campaign IDs", () => {
  const W = workspace();
  for (const g of W.LIBRARY.search.groups) {
    assert.ok(g.headlines.length >= 3 && g.headlines.length <= 15);
    for (const h of g.headlines) assert.ok(h.length <= 30, `headline too long: ${h} (${h.length})`);
    for (const d of g.descriptions) assert.ok(d.length <= 90, `description too long: ${d} (${d.length})`);
    assert.ok(fs.existsSync(path.join(root, g.url.replace(/^\//, ""))), g.url);
  }
  for (const [u] of W.KEYWORDS) { const f = u === "/" ? "index.html" : u.replace(/^\//, ""); assert.ok(fs.existsSync(path.join(root, f)), u); }
  const mains = W.KEYWORDS.map(k => k[1]); assert.equal(new Set(mains).size, mains.length, "one main term per page");
  assert.equal(W.storeLink("facebook", "PK"), "https://apps.microsoft.com/detail/9MV028GH5NPX?hl=en-us&gl=PK&cid=facebook");
  const src = read("Assets/app/admin/10-seo-workspace.js");
  assert.doesNotMatch(src, /supabaseRpc|\.rpc\(|method:\s*"POST"/, "reads the public site only; publishes nothing");
  assert.match(read("Assets/app/admin/08-admin-workspace.js"), /id: "seo", cat: "growth"[^\n]*btn: "adminMarketingBtn"/, "Main Admin only, like Marketing");
});

test("brand spelling", () => {
  const bad = "TRIPLE" + "m";
  for (const f of ["Assets/app/admin/10-seo-workspace.js", "scripts/build_city_pages.js", ...CITIES.flatMap(c => [`regions/${c.slug}.html`, `regions/${c.slug}.md`])]) assert.ok(!read(f).includes(bad), f);
});
