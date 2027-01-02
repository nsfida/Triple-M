/* =====================================================================
   PCR website — movement that follows the scroll position (v136).
   One small engine for every browser. The page scrolls as usual: nothing takes over the wheel or the finger. Each scene has a progress from
   0 to 1; its parts (picture, headline, car, glass) follow it on their own curve, a moment later than the finger, so that steps of a mouse
   wheel become one movement. Only transform, opacity and clip-path change; sizes are read once, not while scrolling; a scene outside the
   screen costs nothing; when nothing moves, nothing runs. "Reduce motion": a normal page without scenes.
   ===================================================================== */
(function () {
'use strict';
const D = document, H = D.documentElement; if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
const rtl = H.dir === 'rtl' ? -1 : 1, fine = matchMedia('(hover: hover) and (pointer: fine)').matches, weak = !!(navigator.connection && navigator.connection.saveData) || (navigator.hardwareConcurrency || 8) < 3 || (navigator.deviceMemory || 8) < 2;
H.classList.add('mo'); if (weak) H.classList.add('lite');
const $ = (q, r) => (r || D).querySelector(q), $$ = (q, r) => [...(r || D).querySelectorAll(q)], lim = (v, a, b) => (v < a ? a : v > b ? b : v);
/* curves: every step eases in and out unless told otherwise */
const E = { io: t => t * t * (3 - 2 * t), out: t => 1 - Math.pow(1 - t, 3), in: t => t * t * t, no: t => t };
const at = (k, p) => { if (p <= k[0][0]) return k[0][1]; for (let i = 1; i < k.length; i++) if (p <= k[i][0]) { const a = k[i - 1], b = k[i]; return a[1] + (b[1] - a[1]) * (E[b[2]] || E.io)((p - a[0]) / (b[0] - a[0])); } return k[k.length - 1][1]; };
/* one part: { x, y (px), s (scale), r (turn), o (opacity) } — written only when it changed */
function put(n, v) { if (!n) return; const t = `translate3d(${(v.x || 0).toFixed(1)}px,${(v.y || 0).toFixed(1)}px,0)${v.ry ? ` perspective(1200px) rotateY(${v.ry.toFixed(2)}deg)` : ''}${v.r ? ` rotate(${v.r.toFixed(2)}deg)` : ''}${v.s != null && v.s !== 1 ? ` scale(${v.s.toFixed(4)})` : ''}`; if (n._t !== t) n.style.transform = n._t = t; if (v.o != null) { const o = v.o.toFixed(3); if (n._o !== o) { n.style.opacity = n._o = o; n.style.visibility = +o < .004 ? 'hidden' : ''; } } }

let W = 0, V = 0, scenes = [];
/* ---------- 1. hero: the road at night becomes a window of glass; the car drives out of it ---------- */
function hero(el) {
  const st = $('.hx-s', el), w = $('.hx-w', el), pic = $('.hx-w img', el), rim = $('.hx-r', el), t = $('.hx-t', el), car = $('.hx-c', el), n = $$('.hx-n span', el), f = $('.hero-f', el); const flat = !st || !car || V < 560; el.classList.toggle('flat', flat); if (flat) { [w, t, car, rim, ...n].forEach(x => x && ['transform', 'opacity', 'visibility', 'clipPath', 'width', 'height', 'left', 'top', 'bottom', 'right'].forEach(k => { x.style[k] = ''; x._t = x._o = undefined; })); el.style.height = ''; el.classList.remove('sc-on', 'lit'); return null; }
  const small = W < 760 || W < V * .95, fh = f.offsetHeight + 28, B = { w: small ? W - 28 : Math.min(1240, W * .82), top: small ? V * .13 : V * .14 }; B.h = Math.max(200, V - fh - B.top - (small ? 74 : 92)); B.l = (W - B.w) / 2;
  /* wheels = .735 of the photo: first the car stands on the floor of the picture, at the end in the middle of the window */
  const cs = small ? Math.min(W * 1.12, 760, B.h * 1.5) : Math.min(W * .58, 840, B.h * 1.46), cy = B.top + B.h + (small ? 34 : 52) - cs * .735, c0 = small ? Math.min(W * 1.02, 760, Math.max(220, (V - fh - 14 - (t.offsetTop + t.offsetHeight) - 6) / .47)) : Math.min(W * .56, 860, (V - fh) * 1.02), w0 = V - fh - (small ? 14 : 34), dx = small ? 0 : W * .17, dy = w0 - c0 * .735 + c0 / 2 - (cy + cs / 2), s0 = c0 / cs;
  Object.assign(car.style, { width: cs + 'px', height: cs + 'px', left: (W - cs) / 2 + 'px', top: cy + 'px', bottom: 'auto', right: 'auto' }); Object.assign(rim.style, { width: B.w + 'px', height: B.h + 'px', left: B.l + 'px', top: B.top + 'px' }); let lit = null; const nn = $('.hx-n', el); Object.assign(nn.style, { left: B.l + 'px', width: B.w + 'px', top: B.top + (small ? 26 : Math.max(24, B.h * .055)) + 'px' });
  return { el, run: V * (small ? 1.05 : 1.35), step(p) {
    const q = at([[.06, 0], [.6, 1]], p), l = B.l * q, tp = B.top * q, bt = (V - B.top - B.h) * q; w.style.clipPath = `inset(${tp.toFixed(1)}px ${l.toFixed(1)}px ${bt.toFixed(1)}px ${l.toFixed(1)}px round ${(44 * Math.min(1, q * 2)).toFixed(1)}px)`;
    if (pic) put(pic, { s: 1.04 + p * .2, y: -p * V * .03 }); const kx = (W - 2 * l) / B.w, ky = (V - tp - bt) / B.h; rim.style.opacity = at([[.42, 0], [.62, 1]], p).toFixed(3); rim.style.transform = `translate3d(0,${((tp + (V - tp - bt) / 2) - (B.top + B.h / 2)).toFixed(1)}px,0) scale(${kx.toFixed(4)},${ky.toFixed(4)})`;
    const li = p > .4; if (li !== lit) { lit = li; el.classList.toggle('lit', li); }
    put(t, { y: at([[0, 0], [.34, -V * .2, 'in']], p), o: at([[.08, 1], [.3, 0]], p) });
    n.forEach((x, i) => put(x, { y: at([[.36 + i * .08, 46], [.6 + i * .08, 0, 'out']], p), o: at([[.36 + i * .08, 0], [.54 + i * .08, 1]], p) }));
    put(car, { x: rtl * dx * at([[.04, 1], [.68, 0]], p), y: at([[.04, dy], [.68, 0], [1, -V * .012]], p), s: at([[.04, s0], [.68, 1]], p) });
  } };
}
/* ---------- 2. the line-up: the page goes down, the cars go past ---------- */
function lineup(el) {
  const v = $('.lnp-v', el), t = $('.cars', el), c = $$('.car', t); if (W < 961 || V < 560 || c.length < 4 || weak) { el.classList.remove('pin'); el.style.height = ''; [t, ...c, ...c.map(x => x._img)].forEach(x => x && (x.style.transform = x._t = '')); return null; }
  el.classList.add('pin'); const pad = parseFloat(getComputedStyle(t).paddingInlineStart) || 0, run = Math.max(0, t.scrollWidth - v.clientWidth), pos = c.map(x => x.offsetLeft + x.offsetWidth / 2), img = c.map(x => (x._img = $('.car-pic>img', x))); void pad;
  return { el, run: run * 1.05 + V * .18, step(p) { const q = at([[.06, 0], [.94, 1, 'no']], p), x = -run * q * rtl; put(t, { x }); c.forEach((k, i) => { const d = lim((pos[i] + x - W / 2) / W, -.75, .75) * rtl; put(k, { y: Math.abs(d) * 26, ry: d * -13 * rtl, s: 1.02 - Math.abs(d) * .1 }); if (img[i]) put(img[i], { x: d * -54 * rtl, s: 1.05 - Math.abs(d) * .16 }); }); } };
}
/* ---------- 3. the car types: one drives off, the next one arrives, its name passes behind it ---------- */
function types(el) {
  const sc = $$('.sc', el).map(x => ({ x, w: $('.sc-w', x), i: $('.sc-i', x), c: $('.sc-c', x) })), nav = $('.cats', el), b = nav ? $$('button', nav) : [], n = sc.length; if (n < 2 || V < 480) { el.style.height = ''; el.classList.remove('sc-on'); sc.forEach(a => { a.x.style.visibility = ''; [a.i, a.w, a.c].forEach(x => { if (x) { x.style.transform = x.style.opacity = x.style.visibility = ''; x._t = x._o = undefined; } }); a.off = undefined; }); return null; } const pos = b.map(x => [x.offsetLeft, x.offsetWidth]); let ink = nav && $('.ink', nav); if (nav && !ink) { ink = D.createElement('span'); ink.className = 'ink'; nav.prepend(ink); } let on = -1;
  const S = { el, run: V * (W < 760 ? .62 : .8) * (n - 1) + V * .3, n, step(p) {
    const raw = lim((p - .06) / .88, 0, 1) * (n - 1), k = Math.min(n - 2, Math.floor(raw)), z = raw - k;
    if (W >= 760) return draw(k + E.io(lim((z - .24) / .52, 0, 1)));
    /* phone: never two halves of cars. The scroll only decides which type; the change itself runs to its end, the car always comes to rest in the middle */
    const g = Math.round(raw); if (S.now === undefined || jump) { S.goal = S.now = g; return draw(g); } if (g === S.goal) return; S.goal = g; const a = S.now, t0 = performance.now(), ms = 620 + 90 * Math.min(2, Math.abs(g - a)), id = S.id = {}; const f = t => { if (S.id !== id) return; const u = lim((t - t0) / ms, 0, 1), e = u < .5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; S.now = a + (g - a) * e; draw(S.now); if (u < 1) requestAnimationFrame(f); }; requestAnimationFrame(f);
  } };
  function draw(i0) {
    sc.forEach((a, i) => { const d = i0 - i, m = Math.abs(d); if (m >= 1) { if (!a.off) { a.off = 1; a.x.style.visibility = 'hidden'; } return; } if (a.off !== 0) { a.off = 0; a.x.style.visibility = ''; } const s = Math.sign(d);
      put(a.i, { x: -s * Math.pow(m, 1.35) * W * (W < 760 ? 1.02 : .92) * rtl, s: 1 - m * .16, y: m * V * .03 }); put(a.w, { x: d * W * .3 * rtl, o: lim(1 - m * 1.7, 0, 1), s: 1 + m * .1 }); put(a.c, { y: d * -54, o: lim(1 - m * 3.2, 0, 1) }); });
    if (ink && pos.length) { const f = Math.floor(i0), g = Math.min(n - 1, f + 1), u = i0 - f; ink.style.transform = `translate3d(${(pos[f][0] + (pos[g][0] - pos[f][0]) * u).toFixed(1)}px,0,0)`; ink.style.width = (pos[f][1] + (pos[g][1] - pos[f][1]) * u).toFixed(1) + 'px'; } const o = Math.round(i0); if (o !== on) { on = o; b.forEach((x, i) => (i === o ? x.setAttribute('aria-current', 'true') : x.removeAttribute('aria-current'))); el.style.setProperty('--tone', o); if (b[o] && nav.scrollWidth > nav.clientWidth) nav.scrollTo({ left: b[o].offsetLeft - nav.clientWidth / 2 + b[o].offsetWidth / 2, behavior: 'smooth' }); }
  }
  b.forEach((x, i) => { x.onclick = () => scrollTo({ top: S.top + S.run * (.06 + .88 * i / (n - 1)), behavior: 'smooth' }); }); return S;
}
/* ---------- 4. no online payment: a card of glass passes over the words and bends them ---------- */
function pay(el) {
  const h = $('h2', el), g = $('.gc', el), t = $('.pay-t', el); if (!g || V < 480) { el.style.height = ''; el.classList.remove('sc-on'); [h, g, t].forEach(x => { if (x) { x.style.transform = x.style.opacity = x.style.visibility = ''; x._t = x._o = undefined; } }); return null; } const small = W < 760, hh = h.offsetHeight, gt = $$('.gc>span:not(.lg-r),.gc>i', el), gw = g.offsetWidth, x0 = -($('.wrap', el).offsetWidth - gw) * (small ? .5 : .86);
  return { el, run: V * (small ? .6 : 1), step(p) { put(g, { x: rtl * at([[0, x0 - gw * .5], [.72, 0]], p), y: at([[0, hh * .2], [.36, -hh * .3], [.72, 0]], p), r: rtl * at([[.56, 0], [.8, -6], [1, -4]], p) }); const go = at([[.42, 0], [.6, 1]], p).toFixed(2); gt.forEach(x => { if (x._o !== go) x.style.opacity = x._o = go; }); put(h, { s: at([[0, 1.05], [.7, 1]], p), y: at([[0, 30], [.4, 0]], p) }); put(t, { y: at([[.5, 60], [.78, 0, 'out']], p), o: at([[.5, 0], [.72, 1]], p) }); } };
}
/* ---------- 5. a day, a week, a month: one real car drives along; the price per day changes at every stop ---------- */
function ride(el) {
  const st = $('.rde-s', el), car = $('.rde-c', el), road = $('.rde-l>i', el), v = $('.rde-v', el), nums = $$('.rde-v>b', el), q = $$('.rde-q>span', el), li = $$('.rde-r li', el), n = li.length; const off = V < 600 || !car; if (off) { el.style.height = ''; el.classList.remove('sc-on'); [car, road, ...nums, ...q].forEach(x => { if (x) { x.style.transform = x.style.opacity = x.style.visibility = ''; x._t = x._o = undefined; } }); li.forEach(x => x.classList.remove('on', 'was')); return null; } void st; void v;
  el.classList.add('sc-on'); const o = $('ol', el), w = o.offsetWidth, cw = car.offsetWidth, pos = li.map(x => { const c = x.offsetLeft + x.offsetWidth / 2; return rtl > 0 ? c : w - c; }).map((c, i) => (W < 760 ? cw * .43 + (w - cw * .86) * i / (n - 1) : c)), nh = nums[0].offsetHeight; let on = -1;
  return { el, run: V * (W < 760 ? 1.1 : 1.35), step(p) {
    const raw = lim((p - .1) / .74, 0, 1) * (n - 1), k = Math.min(n - 2, Math.floor(raw)), z = E.io(lim((raw - k - .16) / .68, 0, 1)), i0 = k + z, x0 = W < 760 ? 0 : at([[0, -cw * .62 - pos[0] * .4], [.1, 0, 'out']], p), x = pos[k] + (pos[k + 1] - pos[k]) * z + Math.min(0, x0), go = Math.sin(z * Math.PI);
    put(car, { x: rtl * (x - cw / 2), r: rtl * (z < .5 ? -go * .55 : go * .55) }); road.style.transform = `scaleX(${lim(x / w, 0, 1).toFixed(4)})`; nums.forEach((b, i) => { const d = i - i0; put(b, { y: d * nh, o: lim(1 - Math.abs(d) * 1.5, 0, 1) }); }); q.forEach((b, i) => put(b, { y: (i - i0) * 22, o: lim(1 - Math.abs(i - i0) * 2.2, 0, 1) }));
    const c = Math.round(i0); if (c !== on) { on = c; li.forEach((y, i) => { y.classList.toggle('on', i === c); y.classList.toggle('was', i < c); }); } } };
}
/* ---------- parts that move while they pass, without a resting page: p = 0 at the lower edge of the screen, 1 at the upper edge ---------- */
const PASS = [
  ['.t-home .wyn', el => { const w = $('.wyn-w', el), i = $('img', w), c = $$('.why>div', el), h = $('.sh2', el); return p => { const q = at([[.04, 0], [.46, 1, 'out']], p), z = at([[.74, 0], [1, 1]], p), m = Math.max(W < 760 ? 14 : 24, (1 - q) * W * .1) + z * W * .03; w.style.clipPath = `inset(${((1 - q) * 60).toFixed(1)}px ${m.toFixed(1)}px ${((1 - q) * 40).toFixed(1)}px ${m.toFixed(1)}px round ${W < 760 ? 30 : 44}px)`; put(i, { y: (p - .5) * -V * .16, s: 1.2 - q * .06 }); put(h, { y: at([[.16, 60], [.46, 0, 'out']], p), o: at([[.16, 0], [.36, 1]], p) }); c.forEach((x, n) => put(x, { y: at([[.2 + n * .035, 90], [.5 + n * .035, 0, 'out']], p), o: at([[.2 + n * .035, 0], [.38 + n * .035, 1]], p) })); }; }],
  ['.t-home .durs', el => { const a = $$('a', el), n = a.length; return p => a.forEach((x, i) => { const d = i - (n - 1) / 2, q = at([[.04, 0], [.36, 1, 'out']], p); put(x, { x: W < 760 ? 0 : -d * (1 - q) * el._w / n * .96 * rtl, y: (1 - q) * (W < 760 ? 60 + i * 40 : 90 - Math.abs(d) * 26), r: W < 760 ? 0 : d * (1 - q) * 7 * rtl, s: .9 + q * .1 }); }); }],
  ['.t-home .how', el => { const l = $$('li', el), n = l.length; return p => { const q = at([[.12, 0], [.46, 1, 'no']], p); el.style.setProperty('--q', q.toFixed(3)); l.forEach((x, i) => { const z = lim(q * (n + .4) - i, 0, 1); put(x, { y: (1 - E.out(z)) * 54, o: .16 + z * .84 }); x.classList.toggle('on', z > .55); }); }; }],
  ['.t-home .dp', el => p => put(el, { s: at([[0, .92], [.32, 1, 'out']], p), y: at([[0, 70], [.32, 0, 'out']], p) })],
  ['.t-home .dcs>div,.t-home .visit>div,.offs article,.t-home .faqs details', el => { const i = [...el.parentNode.children].indexOf(el) % 4; return p => put(el, { y: at([[0, 64 + i * 26], [.26 + i * .03, 0, 'out']], p), s: at([[0, .96], [.26, 1, 'out']], p) }); }],
  /* the end of the page: the name fills with ink from its first to its last letter and is complete at the end of the page (on a phone: before it leaves the screen) */
  ['.ftr-n', el => { const b = $$('b', el), end = Math.max(.05, Math.min(V * .66 / (V + el.offsetHeight), (H.scrollHeight - doc(el)) / (V + el.offsetHeight))), a = end * .1; return p => { const q = lim((p - a) / (end * .98 - a), 0, 1), y = (1 - E.out(q)) * 34; b.forEach(x => put(x, { y })); const c = ((1 - E.io(q)) * 104 - 2).toFixed(2); b[1].style.clipPath = rtl > 0 ? `inset(-10% ${c}% -10% -2%)` : `inset(-10% -2% -10% ${c}%)`; }; }],
  ['.ftr-c', el => { const k = [...el.children]; return p => k.forEach((x, i) => put(x, { y: at([[i * .05, 50], [.3 + i * .05, 0, 'out']], p), o: at([[i * .05, 0], [.24 + i * .05, 1]], p) })); }],
  ['.t-car .gal-b', el => p => { const i = $('img', el); if (i) put(i, { s: at([[.4, 1], [1, .9, 'no']], p), y: at([[.4, 0], [1, 40, 'no']], p) }); }]
];
/* the cars of a list breathe a little while the page moves */
const cards = el => { const i = $('.car-pic>img.cut', el); return i && (p => { if (!el.closest('.pin')) put(i, { s: at([[0, .9], [.42, 1.02], [1, .95]], p), y: (p - .5) * -20 }); }); };

/* a row of cards moved by the finger: the card in the middle of the screen stands in front, its neighbours a little behind */
function row(t) { if (t._row) return; t._row = 1; let q = 0; const f = () => { q = 0; if (t.closest('.pin') || W > 960) { $$('.car', t).forEach(k => { k.style.scale = ''; k.style.opacity = ''; }); return; } const m = t.getBoundingClientRect().left + t.clientWidth / 2; $$('.car', t).forEach(k => { const b = k.offsetWidth, x = k.getBoundingClientRect(), d = lim(Math.abs(x.left + x.width / 2 - m) / b, 0, 1); k.style.scale = (1 - d * .07).toFixed(3); k.style.opacity = (1 - d * .28).toFixed(3); }); }; t._f = f; t.addEventListener('scroll', () => { if (!q) q = requestAnimationFrame(f); }, { passive: true }); }

/* ---------- the engine ---------- */
const doc = n => { let y = 0; while (n) { y += n.offsetTop; n = n.offsetParent; } return y; };
function build() {
  W = H.clientWidth; V = innerHeight; const pin = [], pass = []; [['[data-hx]', hero], ['[data-lnp]', lineup], ['[data-stage]', types], ['[data-pay]', pay], ['[data-ride]', ride]].forEach(([q, f]) => $$(q).forEach(el => { const s = f(el); if (s) { s.quiet = f === hero || f === types; el.style.height = Math.round(V + s.run) + 'px'; el.classList.add('sc-on'); pin.push(s); } }));
  pin.forEach(s => { s.top = doc(s.el); s.h = s.run + V; }); PASS.forEach(([q, f]) => $$(q).forEach(el => { el._w = el.offsetWidth; pass.push({ el, top: doc(el), h: el.offsetHeight, step: f(el), pass: 1 }); })); $$('.cars .car').forEach(el => { const f = cards(el); if (f) pass.push({ el, top: doc(el), h: el.offsetHeight, step: f, pass: 1 }); });
  $$('.lnp .cars').forEach(t => { row(t); t._f(); }); const old = new Map(scenes.map(s => [s.el, s.p])); scenes = pin.concat(pass); scenes.forEach(s => { s.p = old.get(s.el); }); last = 0; ask(true);
}
let raf = 0, last = 0, jump = true, quiet = false; const goal = (s, y) => (s.pass ? (y + V - s.top) / (V + s.h) : (y - s.top) / s.run);
function frame(t) {
  raf = 0; const y = scrollY, dt = last ? Math.min(64, t - last) : 16, k = 1 - Math.exp(-dt / (fine ? 85 : 40)); last = t; let go = false;
  for (const s of scenes) { const raw = goal(s, y), g = lim(raw, 0, 1), near = raw > -.35 && raw < 1.35; if (s.p === undefined || jump || (!near && s.p !== g)) { s.p = g; s.step(g); continue; } const d = g - s.p; if (!d) continue; if (Math.abs(d) < .0004) s.p = g; else { s.p += d * k; go = true; } s.step(s.p); }
  const qt = scenes.some(s => s.quiet && y > s.top - V * .5 && y < s.top + s.run + V * .3); if (qt !== quiet) { quiet = qt; H.classList.toggle('quiet', qt); }
  jump = false; if (go) raf = requestAnimationFrame(frame); else last = 0;
}
const ask = j => { if (j === true) jump = true; if (!raf) raf = requestAnimationFrame(frame); };
let y0 = scrollY; addEventListener('scroll', () => { const d = scrollY - y0; if (Math.abs(d) > V * 1.6) jump = true; if (Math.abs(d) > 3) H.classList.toggle('sd', d > 0 && scrollY > 160 && scrollY < H.scrollHeight - V - 40); /* phone: the chat button makes room while the page goes down */ y0 = scrollY; ask(); }, { passive: true });
/* the light behind the page moves slower than the page: this is what the glass bends */
const lf = $('.lf'); if (lf && !weak) { let q = 0; const f = () => { q = 0; const y = scrollY; for (let i = 0; i < lf.children.length; i++) lf.children[i].style.translate = `${(Math.sin(y / 900 + i * 1.7) * 9).toFixed(2)}vw ${(-(y * (.05 + i * .035)) % (V * 1.2)).toFixed(1)}px`; }; addEventListener('scroll', () => { if (!q) q = requestAnimationFrame(f); }, { passive: true }); f(); }

/* ---------- headlines: word after word, once, when they come into view ---------- */
const io = 'IntersectionObserver' in window ? new IntersectionObserver(l => l.forEach(x => { if (x.isIntersecting) { io.unobserve(x.target); x.target.classList.add('in'); } }), { rootMargin: '0px 0px -12% 0px' }) : null;
function heads() { if (!io) return; $$('.sh2,.top .wrap,.stg-h,.det-h,.faq2 .faqs').forEach(x => { if (x._io) return; x._io = 1; const h = $('h1,h2', x); if (h && !h.children.length && !x.closest('.pn')) { h.setAttribute('aria-label', h.textContent); h.innerHTML = h.textContent.trim().split(/\s+/).map((w, i) => `<span class="wd" aria-hidden="true" style="--i:${i}"><span>${w.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</span></span>`).join(' '); } x.classList.add('rv'); io.observe(x); }); }

/* measured again only when something has really changed, once for several reasons at the same time, and in a quiet moment */
let bt = 0, wid = 0, hei = 0, done = ''; const sig = () => `${H.clientWidth}|${D.body.offsetHeight}|${$$('#main .car,#main .sec').length}`, later = (ms, force) => { clearTimeout(bt); bt = setTimeout(() => { heads(); if (!force && sig() === done) return; build(); done = sig(); }, ms); };
addEventListener('resize', () => { if (H.clientWidth !== wid || Math.abs(innerHeight - hei) > 140) { wid = H.clientWidth; hei = innerHeight; later(120); } }, { passive: true });
wid = H.clientWidth; hei = innerHeight; heads(); build(); H.classList.add('mo-go'); Promise.all([D.fonts && D.fonts.ready, D.readyState === 'complete' || new Promise(r => addEventListener('load', r, { once: true }))]).then(() => later(60, true));
let hh = 0; new ResizeObserver(() => { const h = D.body.offsetHeight; if (Math.abs(h - hh) > 4) { hh = h; later(140); } }).observe(D.body); new MutationObserver(l => { if (l.some(x => [...x.addedNodes].some(n => n.nodeType === 1 && (n.matches('.car,.sec,.top') || n.querySelector('.car,.sec'))))) later(40, true); }).observe($('#main'), { childList: true, subtree: true });
window.PCRMotion = { build, now() { heads(); build(); }, get scenes() { return scenes.length; } };
})();
