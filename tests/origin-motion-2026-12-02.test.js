"use strict";
// Element-origin transitions (2026-12-02): module wiring, the frame maths and the safety rules.
// The behaviour in a real browser (sections, side panels, dialogs, phone, reduced motion) is covered by the
// Playwright run documented in the update report; these checks keep the pieces from drifting.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = rel => fs.readFileSync(path.join(root, rel), "utf8");
const src = read("Assets/app/ui/15-origin-motion.js");
const sheets = read("Assets/app/ui/09-side-sheets.js");
const css = read("Assets/style/69-admin-user-manager.css");

// A very small DOM: enough for the module to load and for its pure helpers to run.
function load({ reduced = false, activate } = {}){
  const rect = r => ({ left: r[0], top: r[1], width: r[2], height: r[3], right: r[0] + r[2], bottom: r[1] + r[3], x: r[0], y: r[1] });
  class Element { constructor(r){ this._r = r || [0, 0, 0, 0]; } getBoundingClientRect(){ return rect(this._r); } getAnimations(){ return []; } animate(){ return { cancel(){}, finished: Promise.resolve() }; } }
  const listeners = {};
  const document = {
    readyState: "complete", documentElement: {}, body: { classList: { contains: () => false } },
    addEventListener: (t, f) => { (listeners[t] ||= []).push(f); },
    querySelectorAll: () => [], querySelector: () => null, getElementById: () => null
  };
  const g = {
    document, Element, innerWidth: 1366, innerHeight: 900, setTimeout: () => 0, clearTimeout(){}, setInterval: () => 0, clearInterval(){}, console,
    matchMedia: () => ({ matches: reduced, addEventListener(){} }), addEventListener(){},
    MutationObserver: class { observe(){} }, getComputedStyle: () => ({ borderTopLeftRadius: "16px" }), CSS: { escape: s => s }
  };
  g.window = g; g.globalThis = g;
  if (activate) g.activate = activate;
  vm.createContext(g);
  new vm.Script(src, { filename: "15-origin-motion.js" }).runInContext(g);
  return { g, Element, listeners };
}

test("the module loads after the navigation and side-sheet scripts in every language page", () => {
  for (const page of ["index.html", "ar/index.html", "ur/index.html"]) {
    const html = read(page);
    const nav = html.indexOf("ui/01-render-navigation.js"), om = html.indexOf("ui/15-origin-motion.js?");
    assert.ok(nav > 0 && om > nav, `${page}: 15-origin-motion after 01-render-navigation`);
    assert.equal(html.split("ui/15-origin-motion.js?").length - 1, 1, `${page}: loaded once`);
  }
});

test("activate() is wrapped once, and the wrapper falls back to the original call", () => {
  let calls = 0;
  const { g } = load({ activate: function(){ calls++; return "ok"; } });
  assert.equal(g.activate._tmOrigin, true);
  // #app is not visible in this DOM, so the wrapper must simply call through.
  assert.equal(g.activate("expenses"), "ok");
  assert.equal(calls, 1);
  assert.ok(g.TriplemOrigin && Object.isFrozen(g.TriplemOrigin));
});

test("a panel's first frame sits exactly over the source; the last frame is the panel itself", () => {
  const { g, Element } = load();
  const panel = new Element([754, 12, 600, 876]);
  const from = { left: 321, top: 212, width: 245, height: 220, right: 566, bottom: 432 };
  const kf = g.TriplemOrigin._test.frames(panel, from, 14);
  const [tx, ty] = kf[0].transform.match(/-?[\d.]+/g).map(Number);
  const inset = kf[0].clipPath.match(/inset\(([^)]*?) round/)[1].split(" ").map(parseFloat);
  // visible box = panel box moved by (tx,ty) and clipped by the inset
  const vis = { l: 754 + tx + inset[3], t: 12 + ty + inset[0], w: 600 - inset[1] - inset[3], h: 876 - inset[0] - inset[2] };
  assert.ok(Math.abs(vis.l - 321) < 0.01 && Math.abs(vis.t - 212) < 0.01, JSON.stringify(vis));
  assert.ok(Math.abs(vis.w - 245) < 0.01 && Math.abs(vis.h - 220) < 0.01, JSON.stringify(vis));
  assert.equal(kf.at(-1).transform, "translate(0px, 0px)");
  assert.match(kf.at(-1).clipPath, /^inset\(0px 0px 0px 0px/);
  // only transform, clip-path and opacity animate (GPU-friendly, no layout)
  for (const f of kf) for (const k of Object.keys(f)) assert.ok(["transform", "clipPath", "opacity", "offset"].includes(k), k);
});

test("the section window starts on the card and ends on the whole screen", () => {
  const { g, Element } = load();
  const part = new Element([0, 0, 1366, 900]);
  const card = { left: 238, top: 197, width: 120, height: 150, right: 358, bottom: 347 };
  const f = g.TriplemOrigin._test.windowFrames(part, card);
  assert.equal(f[0].clipPath, "inset(197.0px 1008.0px 553.0px 238.0px round 16.0px)");
  assert.equal(f.at(-1).clipPath, "inset(0.0px 0.0px 0.0px 0.0px round 0.0px)");
  assert.equal(f.at(-1).offset, 1);
});

test("loan tabs share the Loans card; reduced motion turns everything off", () => {
  const { g } = load();
  for (const t of ["given", "received", "taken", "returned", "loans"]) assert.equal(g.TriplemOrigin._test.keyOf(t), "loans");
  assert.equal(g.TriplemOrigin._test.keyOf("expenses"), "expenses");
  assert.equal(g.TriplemOrigin.enabled(), true);
  const r = load({ reduced: true });
  assert.equal(r.g.TriplemOrigin.enabled(), false);
  assert.equal(r.g.TriplemOrigin.grow(new r.Element([0, 0, 10, 10]), { left: 0, top: 0, width: 5, height: 5 }), null);
});

test("screen copies are inert, hidden from assistive tech, and never steal form state", () => {
  assert.match(src, /setAttribute\("aria-hidden", "true"\); host\.inert = true;/);
  assert.match(src, /querySelectorAll\("\[name\]"\)\.forEach\(x => x\.removeAttribute\("name"\)\)/, "radio groups in a copy must not uncheck the real ones");
  assert.match(css, /\.tm-origin-ghost\{position:fixed;inset:0;[^}]*pointer-events:none/);
  assert.match(css, /\.tm-origin-ghost,\.tm-origin-ghost \*\{animation:none !important;transition:none !important\}/);
  // the copy sits under the side panels and dialogs
  const ghostZ = Number(css.match(/\.tm-origin-ghost\{[^}]*z-index:(\d+)/)[1]);
  const aumZ = Number(css.match(/\.aum-root\{[^}]*z-index:(\d+)/)[1]);
  assert.ok(ghostZ < aumZ);
});

test("side panels keep their slide when there is no source, and CSS transitions cannot override the origin animation", () => {
  assert.match(src, /if \(from\) \{ src = s; root\.classList\.add\("tm-origin"\); grow\(panel/);
  assert.match(src, /else \{ src = null; root\.classList\.remove\("tm-origin"\); stop\(panel\); \}/);
  assert.match(src, /if \(root\.classList\.contains\("is-open"\)\) opened\(\);/, "a panel created already open is handled");
  assert.match(css, /\.aum-root\.tm-origin\.is-open \.aum-panel\{opacity:1;transform:none;transition:none\}/);
  assert.match(src, /function refind\(src\)/, "a card re-rendered while the panel was open is found again");
});

test("dialogs grow from their button and plain dialogs without one still close at once", () => {
  assert.match(sheets, /function originIn\(modal\)/);
  assert.match(sheets, /if \(!from \|\| modal\.contains\(s\.el\)\) return false;/);
  assert.match(sheets, /if \(!toRect && !modal\.classList\.contains\("tm-sheet"\)\) return;/);
  new vm.Script(sheets, { filename: "09-side-sheets.js" });
});
