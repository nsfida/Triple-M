"use strict";
// Liquid Glass Edition: optional, separate from every other look, limited to four sections.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
const css = read("Assets/liquid-glass/liquid-glass.css");
const js = read("Assets/app/ui/16-liquid-glass.js");
const SCOPE = ":is(.tm-lg,";
const ICONS = ["dashboard", "expenses", "loans", "installments", "goods", "inventory2", "assets", "notes", "accounting", "insurance", "audit", "bitcoin", "admin", "drive", "triplem-ai", "jarvis", "messages"];

function selectors(source){
  const text = source.replace(/\/\*[\s\S]*?\*\//g, "");
  const out = [];
  let depth = 0, buf = "", quote = "", kinds = [];
  for (const ch of text) {
    if (quote) { buf += ch; if (ch === quote) quote = ""; continue; }
    if (ch === '"') { quote = ch; buf += ch; continue; }
    if (ch === "{") {
      const head = buf.trim(); buf = "";
      const inKeyframes = kinds.includes("keyframes");
      kinds.push(head.startsWith("@keyframes") ? "keyframes" : head.startsWith("@") ? "at" : "rule");
      if (!head.startsWith("@") && !inKeyframes) out.push(head);
      depth++; continue;
    }
    if (ch === "}") { depth--; kinds.pop(); buf = ""; continue; }
    if (ch === ";") { buf = ""; continue; }
    buf += ch;
  }
  assert.equal(depth, 0, "balanced braces");
  return out;
}
function splitList(sel){
  const parts = []; let d = 0, q = "", cur = "";
  for (const ch of sel) {
    if (q) { cur += ch; if (ch === q) q = ""; continue; }
    if (ch === '"') { q = ch; cur += ch; continue; }
    if ("([".includes(ch)) d++;
    if (")]".includes(ch)) d--;
    if (ch === "," && !d) { parts.push(cur.trim()); cur = ""; } else cur += ch;
  }
  parts.push(cur.trim());
  return parts;
}

test("every rule of the look needs the tm-lg class", () => {
  const list = selectors(css).flatMap(splitList);
  assert.ok(list.length > 250);
  for (const s of list) assert.ok(s.startsWith(SCOPE), `not limited to the edition: ${s}`);
});

test("the stylesheet is loaded on demand only", () => {
  for (const page of ["index.html", "ar/index.html", "ur/index.html"]) {
    const html = read(page);
    assert.doesNotMatch(html, /liquid-glass\.css/);
    assert.match(html, /Assets\/app\/ui\/16-liquid-glass\.js/);
    assert.ok(html.indexOf("07-home-style.js") < html.indexOf("16-liquid-glass.js"));
  }
  assert.doesNotMatch(read("Assets/style/app.feature.bundle.css"), /\.tm-lg/);
});

test("icons and glass are real vector files without embedded pictures", () => {
  const files = ICONS.map(k => `Assets/logo/icons/packs/liquid-glass/${k}.svg`).concat(["top", "left", "low", "right"].map(k => `Assets/liquid-glass/glass-${k}.svg`));
  for (const f of files) {
    const svg = read(f);
    assert.match(svg, /^<svg [^>]*viewBox=/);
    assert.doesNotMatch(svg, /<image|data:image|<script|\son\w+=|href="http/i, f);
    const ids = new Set([...svg.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]));
    for (const m of svg.matchAll(/url\(#([^)]+)\)/g)) assert.ok(ids.has(m[1]), `${f}: missing ${m[1]}`);
  }
});

function homeStyle(local){
  const store = new Map(local ? [["triplem-home-style-v1:device", JSON.stringify(local)]] : []);
  const win = {
    addEventListener(){}, dispatchEvent(){}, state: {},
    TriplemLiquidGlass: { iconSrc: k => `glass/${k}` }
  };
  const ctx = { window: win, globalThis: win, localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
    document: { getElementById: () => null, querySelectorAll: () => [] }, CustomEvent: class {}, navigator: { onLine: true }, setTimeout, clearTimeout, console };
  vm.runInNewContext(read("Assets/app/ui/07-home-style.js"), ctx);
  return win.TriplemHomeStyle;
}

test("it is optional, saved with Home Style, and leaves the person's own choices alone", () => {
  const hs = homeStyle();
  assert.equal(hs.get().edition, "none");
  hs.set({ pack: "neon", layout: "cards" });
  hs.set({ edition: "liquid-glass" });
  assert.equal(hs.get().edition, "liquid-glass");
  assert.deepEqual([hs.get().pack, hs.get().layout], ["neon", "cards"]);
  assert.deepEqual([hs.shown().pack, hs.shown().layout], ["liquid-glass", "grid"]);
  hs.set({ edition: "none" });
  assert.deepEqual([hs.shown().pack, hs.shown().layout], ["neon", "cards"]);
  assert.equal(hs.normalize({ edition: "something-else" }).edition, "none");
  assert.ok(!hs.PACKS.some(p => p.id === "liquid-glass"), "its icons are not offered to other looks");
});

test("settings saved before this update still read the same", () => {
  const hs = homeStyle({ style: { pack: "jewel", layout: "list", size: 120, captions: false }, at: 5, synced: true });
  assert.deepEqual([hs.get().pack, hs.get().layout, hs.get().size, hs.get().captions, hs.get().edition], ["jewel", "list", 120, false, "none"]);
});

test("only Home, Expenses, Loans and Installments; no figures of its own; no storage or network", () => {
  const m = js.match(/SECTIONS = Object\.freeze\(\{([^}]*)\}\)/)[1];
  assert.deepEqual([...m.matchAll(/(\w+):/g)].map(x => x[1]), ["home", "expenses", "loans", "installments"]);
  assert.doesNotMatch(js, /fetch\(|supabase|localStorage|sessionStorage|setInterval/i);
  const wallets = read("Assets/app/expenses/01-expenses-wallets.js");
  assert.match(wallets, /glass\.expenseSummaryHtml\(expenseCurrencies\.map\(currency => \{\s*const s = summarizeExpenseByCurrency\(currency\)/);
});

test("reduced motion, low power, hidden window and print are handled", () => {
  assert.match(css, /prefers-reduced-motion:reduce/);
  assert.match(css, /\.triplem-low-power/);
  assert.match(css, /\.lg-paused[^{]*\{animation-play-state:paused/);
  assert.match(css, /@media print/);
  assert.match(css, /#lgBackdrop\{[^}]*pointer-events:none/);
});
