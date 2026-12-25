"use strict";
// Inventory 2.0 retail upgrade (25 Dec 2026): totals, scanner, files, QR and printer bytes, loading order and rules.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = path.resolve(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");
const DIR = "Assets/app/inventory-v2/";
const NEW = ["15-tools", "16-printer", "17-scanner", "18-register", "19-invoices", "20-activity", "21-data", "22-settings"];

function world(extra = {}) {
  const store = new Map(), on = {};
  const el = () => ({ style: {}, dataset: {}, classList: { add() {}, remove() {}, contains: () => false, toggle() {} }, setAttribute() {}, appendChild() {}, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], getClientRects: () => [] });
  const document = { activeElement: null, documentElement: el(), body: el(), head: el(), readyState: "complete", createElement: el, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener() {} };
  const w = { document, navigator: { onLine: true, userAgent: "test" }, console, setTimeout, clearTimeout, Intl, Date, Math, JSON, Map, Set, Blob, Response, TextEncoder, TextDecoder, CompressionStream, DecompressionStream, Uint8Array, Uint32Array, ArrayBuffer, DataView, performance, crypto: globalThis.crypto, URL, CustomEvent: class { constructor(t, o) { this.type = t; Object.assign(this, o); } },
    localStorage: { getItem: k => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) }, addEventListener: (t, f) => { (on[t] ||= []).push(f); }, removeEventListener() {}, dispatchEvent() { return true; }, matchMedia: () => ({ matches: false, addEventListener() {} }), requestAnimationFrame: f => setTimeout(f, 0), ...extra };
  w.window = w; w.self = w; w.globalThis = w; w.TriplemInv2 = { today: () => "2026-12-25", timezone: () => "Asia/Dubai", settings: () => ({}), config: () => undefined, ...(extra.TriplemInv2 || {}) };
  vm.createContext(w); w.__on = on;
  w.load = f => vm.runInContext(read(`${DIR}${f}.js`), w, { filename: f });
  return w;
}

test("the new modules load after the older ones and no module polls or shows sample data", () => {
  const html = read("index.html"); let last = html.indexOf("inventory-v2/14-labels.js");
  assert.ok(last > 0);
  for (const f of NEW) {
    const at = html.indexOf(`inventory-v2/${f}.js?v=`); assert.ok(at > last, f); last = at;
    const js = read(`${DIR}${f}.js`); assert.doesNotMatch(js, /setInterval\(/, f); assert.doesNotMatch(js, /John Smith|RetailPOS|lorem ipsum/i, f);
  }
  assert.match(html, /connect-src[^"]*http:\/\/127\.0\.0\.1:17777/);
});

test("cart totals: discounts, included and added tax, rounding", () => {
  const w = world(); w.load("06-pos"); const T = (lines, c = {}) => w.TriplemInv2Pos.totals({ lines: lines.map(l => ({ qty: 1, factor: 1, discount: 0, tax_rate: 5, incl: true, ...l })), ...c });
  let t = T([{ qty: 2, price: 105 }]); assert.deepEqual([t.sub, t.tax, t.total], [200, 10, 210]);
  t = T([{ price: 100, incl: false }]); assert.deepEqual([t.sub, t.tax, t.total], [100, 5, 105]);
  t = T([{ price: 100 }, { price: 50, tax_rate: 0 }], { disc_pct: 10 }); assert.equal(t.total, 135); assert.equal(t.disc, 15); assert.equal(t.taxes.length, 2);
  t = T([{ price: 33.33 }, { price: 33.33 }, { price: 33.34 }], { discount: 10 }); assert.equal(t.total, 90); assert.equal(t.disc, 10);
  t = T([{ price: 20 }], { discount: 50 }); assert.equal(t.total, 0);
  t = T([{ price: 80 }], { ex: { value: 100 } }); assert.equal(t.pay, -20);
});

test("scanner: a fast burst with Enter is a scan, a person typing is not", async () => {
  const w = world({ state: { unlocked: true, sessionUser: { id: 1 } } }); w.TriplemInventoryV2 = { v2Enabled: () => true }; const got = [], real = { target: null };
  w.TriplemInventoryV2Shell = { isOpen: () => true, root: () => null }; w.TriplemInv2Pos = { scan: c => got.push(c), scanAnywhere: c => got.push(c) };
  vm.runInContext("var state = window.state;", w); w.load("17-scanner"); const key = w.TriplemInv2Scanner._onKey;
  const type = (text, gap, end = "Enter", t0 = 1000) => { let t = t0, stop = 0; for (const k of [...text, end]) { t += gap; key({ key: k, code: "", timeStamp: t, isTrusted: true, preventDefault() { stop++; }, stopImmediatePropagation() {}, target: real.target }); } return stop; };
  const tick = () => new Promise(r => setTimeout(r, 5));
  assert.equal(type("6291041500213", 8), 1); await tick(); assert.deepEqual(got, ["6291041500213"]);
  type("6291041500213", 120, "Enter", 90000); await tick(); assert.equal(got.length, 1);          // typed by hand
  type("12", 8, "Enter", 200000); await tick(); assert.equal(got.length, 1);                       // too short
  w.TriplemInv2Scanner.save({ prefix: "#", suffix: "tab" }); type("#ABC-128", 10, "Tab", 300000); await tick(); assert.deepEqual(got, ["6291041500213", "ABC-128"]);
  w.TriplemInv2Scanner.save({ on: false }); type("#ABC-129", 10, "Tab", 400000); await tick(); assert.equal(got.length, 2);
});

test("CSV export cannot start a formula and the import reads it back", () => {
  const w = world(); w.load("15-tools"); const I = w.TriplemInv2;
  const text = I.csv([["Name", "Price"], ["=1+1", 5], ['A "quoted", name\nsecond line', -3]]);
  assert.match(text, /'=1\+1/); assert.deepEqual(JSON.parse(JSON.stringify(I.parseCsv(text)))[2], ['A "quoted", name\nsecond line', "-3"]);
  assert.deepEqual(JSON.parse(JSON.stringify(I.parseCsv("a;b\n1;2\n\n")))[1], ["1", "2"]);
});

test("Excel files are real .xlsx packages", async () => {
  const w = world(); w.load("15-tools"); const b = Buffer.from(await (await w.TriplemInv2.xlsx([{ name: "Sheet/1", rows: [["Größe", "Zahl"], ["قميص & <x>", 12.5]] }])).arrayBuffer());
  assert.equal(b.readUInt32LE(0), 0x04034b50); assert.equal(b.readUInt32LE(b.length - 22), 0x06054b50); assert.ok(b.includes("xl/worksheets/sheet1.xml")); assert.ok(b.includes("[Content_Types].xml"));
});

test("QR codes grow with the text and carry the three finder patterns", () => {
  const w = world(); w.load("15-tools"); const m = w.TriplemInv2.qr("https://triplem.vip"), n = m.length, F = (r, c) => [0, 6].every(k => m[r + k].slice(c, c + 7).every(Boolean)) && m[r + 3].slice(c + 2, c + 5).every(Boolean) && !m[r + 1][c + 1];
  assert.equal((n - 17) % 4, 0); assert.ok(F(0, 0) && F(0, n - 7) && F(n - 7, 0)); assert.ok(w.TriplemInv2.qr("x".repeat(120)).length > n);
});

test("periods compare like with like", () => {
  const w = world(); w.load("15-tools"); const p = k => { const { from, to, before_from: a, before_to: b } = w.TriplemInv2.period(k); return [from, to, a, b].join(" "); };
  assert.equal(p("today"), "2026-12-25 2026-12-25 2026-12-24 2026-12-24"); assert.equal(p("month"), "2026-12-01 2026-12-25 2026-11-01 2026-11-25"); assert.equal(p("7"), "2026-12-19 2026-12-25 2026-12-12 2026-12-18");
});

test("printer bytes: start, picture, cut and drawer pulse", () => {
  const w = world(); w.load("16-printer"); const W = 16, H = 2, data = new Uint8ClampedArray(W * H * 4).fill(255); for (let i = 0; i < 4 * 8; i++) data[i] = i % 4 === 3 ? 255 : 0;     // first eight dots black
  const parts = w.TriplemInv2Printer.escpos({ width: W, height: H, getContext: () => ({ getImageData: () => ({ data }) }) }, { cut: true, drawer: true, feed: 3 });
  const hex = Buffer.concat((Array.isArray(parts) ? parts : [parts]).map(x => Buffer.from(x))).toString("hex");
  assert.ok(hex.startsWith("1b40")); assert.ok(hex.includes("1b700019fa")); assert.ok(hex.includes("1d763000" + "0200" + "0200" + "ff00" + "0000")); assert.ok(hex.endsWith("1b6403" + "1d564200") || hex.includes("1b64031d564200"));
});

test("sales waiting on the device are encrypted, never card numbers, and a lost answer repeats the same operation", () => {
  const off = read(`${DIR}12-offline.js`), pos = read(`${DIR}06-pos.js`);
  assert.match(off, /generateKey\(\{ name: "AES-GCM", length: 256 \}, false/); assert.match(off, /navigator\.locks/);
  assert.doesNotMatch(pos + off, /card_number|cardNumber|\bcvv\b|\bcvc\b/i);
  assert.match(pos, /return call\(g\); \} \}\);/);
  for (const m of off.matchAll(/localStorage\.setItem\(([^,]+),/g)) assert.doesNotMatch(m[1], /queue|sale/i);
});

test("the print bridge only answers this website and only on this computer", { skip: !fs.existsSync(path.join(root, "developer-artifacts/print-bridge/Triplem-Print-Bridge.ps1")) }, () => {
  const ps = read("developer-artifacts/print-bridge/Triplem-Print-Bridge.ps1");
  assert.match(ps, /127\.0\.0\.1/); assert.match(ps, /triplem\.vip/); assert.doesNotMatch(ps, /Invoke-Expression|\biex\b|DownloadString|Start-Process/i);
});

test("migration 259 only adds: nothing is dropped, emptied or opened to visitors", { skip: !fs.existsSync(path.join(root, "migrations/259_inventory_v2_retail.sql")) }, () => {
  const sql = read("migrations/259_inventory_v2_retail.sql"), code = sql.replace(/--[^\n]*/g, "");
  assert.doesNotMatch(code, /\bdrop\s+table\b|\btruncate\b|\bdrop\s+column\b/i); assert.doesNotMatch(code, /using errcode = '42501'/);
  assert.match(code, /foreach t in array array\['inventory_v2_registers', 'inventory_v2_register_sessions', 'inventory_v2_register_moves', 'inventory_v2_staff', 'inventory_v2_approvals'\] loop\s+execute format\('alter table public\.%I enable row level security', t\);\s+execute format\('revoke all on public\.%I from public, anon, authenticated', t\);/);
  assert.match(code, /alter table public\.inventory_v2_function_backup enable row level security/);
  assert.match(sql, /begin;[\s\S]*commit;/i);
});
