/* =====================================================================
   PCR website — Liquid Glass (v128). Own code. The idea of a bevelled lens that bends what lies behind it was
   studied in "liquid-glass" by Bilal Abdullah Gürşen (MIT, github.com/bilalgursen/liquid-glass); nothing of it is copied.

   One surface, three ways to draw it, the best one that the browser can do:
     1. live   Chromium: an SVG displacement map, worked out with the law of refraction for the size of each element,
               bends the real page behind the glass (backdrop-filter), with the colours split a little at the rim.
     2. photo  Safari and Firefox: one small WebGL2 renderer draws the same lens over photos (hero, car photos, gallery).
     3. plain  everywhere else, and with "reduce motion / transparency", data saver or a slow device: a clear frosted surface.
   The light on the rim is the same in all three (site.css, .lg): it follows the pointer and the scroll position.
   Nothing runs while nothing changes: no loop, only answers to size, pointer and scroll events.
   ===================================================================== */
(function () {
'use strict';
const D = document, H = D.documentElement, mq = q => matchMedia(q).matches, calm = mq('(prefers-reduced-motion: reduce)'), solid = mq('(prefers-reduced-transparency: reduce)') || mq('(forced-colors: active)');
const saver = !!(navigator.connection && navigator.connection.saveData), weak = (navigator.hardwareConcurrency || 8) < 4 || (navigator.deviceMemory || 8) < 3;
const chromium = !!(navigator.userAgentData ? navigator.userAgentData.brands.some(b => /Chromium/.test(b.brand)) : window.chrome && /Chrome\//.test(navigator.userAgent) && !/CriOS|Edg\/1[0-7]\d?\b/.test(navigator.userAgent));
let mode = solid || saver || weak ? 'plain' : chromium ? 'live' : 'photo'; try { const f = localStorage.getItem('pcr.glass'); if (/^(live|photo|plain)$/.test(f)) mode = f; } catch (x) { /* private mode */ }

/* ---------- the surfaces: selector → its glass. bezel = width of the bevel, depth = how strongly it bends, blur = frost ---------- */
const SET = [
  ['.hdr .hb', { bezel: 24, depth: 58, blur: 4.5 }], ['.qk', { bezel: 18, depth: 46, blur: .8, photo: '.hero picture img' }], ['.hero .btn.gl', { bezel: 14, depth: 30, blur: 1, photo: '.hero picture img' }], ['.ch-b', { bezel: 20, depth: 52, blur: 2 }], ['.tray', { bezel: 22, depth: 50, blur: 4 }],
  ['.hx .find', { bezel: 30, depth: 74, blur: 5 }], ['.find.in', { bezel: 28, depth: 56, blur: 3 }], ['.gc', { bezel: 44, depth: 62, blur: 0, ch: .07, pre: 1 }], ['.stg .cats', { bezel: 22, depth: 56, blur: 1.5 }], ['.hx-p', { bezel: 24, depth: 58, blur: 3, photo: '.hero picture img' }],
  ['.car .fav,.car .gb,.cp-i .gb', { bezel: 14, depth: 30, blur: .4, photo: '.car-pic img,.cp-i img' }], ['.qv .gb,.qv-n,.gal-z', { bezel: 14, depth: 28, blur: 1, photo: 'img' }], ['.lb button', { bezel: 16, depth: 34, blur: 1, photo: 'img' }], ['.toast', { bezel: 16, depth: 30, blur: 9 }], ['.stick', { bezel: 24, depth: 54, blur: 5 }], ['.pop.lgp', { bezel: 14, depth: 22, blur: 14 }], ['.mp-s', { bezel: 16, depth: 30, blur: 8 }], ['.rvb-hero', { bezel: 18, depth: 48, blur: 3.5, photo: '.hero picture img' }], ['.rvp', { bezel: 28, depth: 54, blur: 4 }], ['.rv-n', { bezel: 18, depth: 36, blur: 2 }], ['.fbar', { bezel: 22, depth: 54, blur: 4.5 }], ['.tbs .ink', { bezel: 12, depth: 16, blur: 0, zoom: .06 }]
];
/* sheets of glass that lie on the page: rim, band of light and glare, but nothing to bend behind them */
const SHEETS = '.car,.durs a,.how li,.dcs>div,.why>div,.visit>div,.offs article,.bk,.dp,.cform,.nxt,.pf,.ys>div,.tiles>*,.rvk,.rvw a,.empty,.two>div,.cal-w>div';

/* ---------- optics, the same for the map and for the shader ----------
   t = 0 at the edge … 1 where the flat part begins; the bevel is a quarter of a squircle; light falls straight in */
const IOR = 1.5, lift = t => Math.pow(1 - Math.pow(1 - t, 4), .25), bend = (() => { const n = 128, o = new Float32Array(n + 1); let m = 0; for (let i = 0; i <= n; i++) { const t = Math.max(.004, i / n), dz = (lift(Math.min(1, t + .002)) - lift(Math.max(0, t - .002))) / .004, a = Math.atan(dz), b = Math.asin(Math.sin(a) / IOR); o[i] = Math.tan(a - b) * (lift(t) * .8 + .2); m = Math.max(m, o[i]); } for (let i = 0; i <= n; i++) o[i] = Math.min(1, o[i] / m); return o; })();

/* ---------- 1. live: a displacement map for one size ---------- */
let defs = null; const maps = new Map(); let seq = 0;
function mapFor(w, h, r, o) {
  const k = [w, h, r, o.bezel, o.depth, o.blur, o.zoom || 0].join('_'); if (maps.has(k)) return maps.get(k); const q = Math.max(1, Math.ceil(Math.max(w / 700, h / 400))), W = Math.ceil(w / q), Hh = Math.ceil(h / q), c = D.createElement('canvas'); c.width = W; c.height = Hh; const g = c.getContext('2d'), im = g.createImageData(W, Hh), d = im.data, bz = Math.min(o.bezel, w / 2, h / 2), R = Math.max(bz * .6, Math.min(r, w / 2, h / 2)), hx = w / 2 - R, hy = h / 2 - R;
  for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) { const px = (x + .5) * q - w / 2, py = (y + .5) * q - h / 2, ax = Math.abs(px) - hx, ay = Math.abs(py) - hy, mx = Math.max(ax, 0), my = Math.max(ay, 0), l = Math.hypot(mx, my), dist = R - l - Math.min(Math.max(ax, ay), 0); let nx = 0, ny = 0; if (l > .001) { nx = mx / l * Math.sign(px); ny = my / l * Math.sign(py); } else if (ax > ay) nx = Math.sign(px); else ny = Math.sign(py); const t = Math.max(0, Math.min(1, dist / bz)), s = dist < 0 ? 0 : bend[Math.round(t * 128)] * (1 - t * t * t), z = o.zoom || 0, i = (y * W + x) * 4; // towards the middle: what lies further in is seen at the rim
    d[i] = 127.5 - (nx * s + px / w * z * 4) * 127.5; d[i + 1] = 127.5 - (ny * s + py / h * z * 4) * 127.5; d[i + 2] = 128; d[i + 3] = 255; }
  g.putImageData(im, 0, 0); if (!defs) { const s = D.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('width', 0); s.setAttribute('height', 0); s.setAttribute('aria-hidden', 'true'); s.style.cssText = 'position:absolute;pointer-events:none'; s.innerHTML = '<defs></defs>'; D.body.append(s); defs = s.firstChild; }
  const id = 'lg' + ++seq, sc = Math.min(o.depth, Math.min(w, h) * .85) * 2, ch = o.ch || (Math.min(w, h) < 60 ? .05 : .11), one = (n, f, m) => `<feDisplacementMap in="b" in2="m" scale="${(sc * f).toFixed(1)}" xChannelSelector="R" yChannelSelector="G" result="d${n}"/><feColorMatrix in="d${n}" values="${m}" result="c${n}"/>`;
  const t = D.createElementNS('http://www.w3.org/2000/svg', 'svg'); t.innerHTML = `<filter id="${id}" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" x="0" y="0" width="${w}" height="${h}" color-interpolation-filters="sRGB"><feImage href="${c.toDataURL()}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="m"/>${o.blur ? `<feGaussianBlur in="SourceGraphic" stdDeviation="${o.blur}" result="b"/>` : '<feOffset in="SourceGraphic" result="b"/>'}${one(1, 1 + ch, '1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0')}${one(2, 1, '0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0')}${one(3, 1 - ch, '0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0')}<feBlend in="c1" in2="c2" mode="screen" result="e"/><feBlend in="e" in2="c3" mode="screen"/></filter>`;
  defs.append(t.firstChild); maps.set(k, id); if (maps.size > 60) { const [a, b] = maps.entries().next().value, z = D.getElementById(b); if (z && ![...live].some(x => x._lg && x._lg.id === b)) { z.remove(); maps.delete(a); } } return id;
}

/* ---------- 2. photo: one WebGL2 renderer; every lens gets a copy of the picture it drew ---------- */
let gl = null, G = null; const tex = new WeakMap();
const FS = `#version 300 es
precision highp float; uniform sampler2D T; uniform vec2 S, O, K; uniform float R, B, P, F, Q; out vec4 C;
float lift(float t){ return pow(1.-pow(1.-t,4.),.25); }
void main(){ vec2 p = vec2(gl_FragCoord.x, S.y-gl_FragCoord.y) - S*.5, a = abs(p)-(S*.5-R), m = max(a,0.); float l = length(m), d = R-l-min(max(a.x,a.y),0.); if (d < -1.) { C = vec4(0); return; }
 vec2 n = l > .001 ? m/l*sign(p) : a.x > a.y ? vec2(sign(p.x),0) : vec2(0,sign(p.y)); float t = clamp(d/B,.004,1.), z = (lift(min(1.,t+.002))-lift(max(0.,t-.002)))/.004, x = atan(z), y = asin(sin(x)/1.5), s = min(1.,tan(x-y)*(lift(t)*.8+.2)/1.1)*(1.-t*t*t);
 vec2 v = -n*s*P; vec3 c; float lod = F + (1.-t)*.6; c.r = textureLod(T,(O+(p+S*.5+v*1.07))*K,lod).r; c.g = textureLod(T,(O+(p+S*.5+v))*K,lod).g; c.b = textureLod(T,(O+(p+S*.5+v*.93))*K,lod).b;
 c = mix(vec3(dot(c,vec3(.3,.59,.11))),c,1.25)*mix(1.,.86,Q); C = vec4(c,1.)*smoothstep(-.6,.6,d); }`;
function glStart() {
  if (gl !== null) return gl; const c = D.createElement('canvas'); gl = c.getContext('webgl2', { premultipliedAlpha: true, preserveDrawingBuffer: true, antialias: false, powerPreference: 'low-power' }) || false; if (!gl) return false; const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); return x; }, p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, '#version 300 es\nvoid main(){ vec2 v = vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position = vec4(v*2.-1.,0,1); }')); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { gl = false; return false; } gl.useProgram(p); gl.bindVertexArray(gl.createVertexArray()); G = { c, u: Object.fromEntries(['S', 'O', 'K', 'R', 'B', 'P', 'F', 'Q'].map(k => [k, gl.getUniformLocation(p, k)])) }; c.addEventListener('webglcontextlost', () => { gl = false; H.classList.remove('lg-photo'); }); return gl;
}
function texture(i) { let t = tex.get(i); const s = i.currentSrc || i.src; if (t && t.s === s) return t.t; if (t) gl.deleteTexture(t.t); t = { s, t: gl.createTexture() }; gl.bindTexture(gl.TEXTURE_2D, t.t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, i); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT); tex.set(i, t); return t.t; }
const under = (e, o) => { if (!o.photo) return null; const b = e.closest('.car,.cp-i,.hero,.qv,.lb,.stg') || D, r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; return [...b.querySelectorAll(o.photo)].find(i => { const q = i.getBoundingClientRect(); return i.naturalWidth && x > q.left && x < q.right && y > q.top && y < q.bottom; }); };
function photo(e, o) {
  const i = under(e, o); if (!i || !glStart()) return false; const r = e.getBoundingClientRect(), q = i.getBoundingClientRect(); if (r.width < 8 || !i.complete) return false; const dp = Math.min(2, devicePixelRatio || 1), W = Math.round(r.width * dp), Hh = Math.round(r.height * dp), nw = i.naturalWidth, nh = i.naturalHeight, cs = getComputedStyle(i), k = Math.max(q.width / nw, q.height / nh), pos = cs.objectPosition.split(' ').map(v => parseFloat(v) / 100), ox = (q.width - nw * k) * (isNaN(pos[0]) ? .5 : pos[0]), oy = (q.height - nh * k) * (isNaN(pos[1]) ? .5 : pos[1]);
  let c = e._lgc; if (!c) { c = e._lgc = D.createElement('canvas'); c.className = 'lg-c'; c.setAttribute('aria-hidden', 'true'); e.prepend(c); } if (G.c.width < W || G.c.height < Hh) { G.c.width = Math.max(G.c.width, W); G.c.height = Math.max(G.c.height, Hh); } gl.viewport(0, 0, W, Hh); gl.bindTexture(gl.TEXTURE_2D, texture(i)); const u = G.u, rad = Math.min(parseFloat(getComputedStyle(e).borderTopLeftRadius) || 0, r.width / 2, r.height / 2) * dp;
  gl.uniform2f(u.S, W, Hh); gl.uniform2f(u.O, (r.left - q.left - ox) * dp, (r.top - q.top - oy) * dp); gl.uniform2f(u.K, 1 / (nw * k * dp), 1 / (nh * k * dp)); gl.uniform1f(u.B, Math.min(o.bezel * dp, W / 2, Hh / 2)); gl.uniform1f(u.R, Math.max(rad, o.bezel * dp * .6)); gl.uniform1f(u.P, o.depth * dp); gl.uniform1f(u.F, Math.log2(1 + o.blur * dp / (k * dp))); gl.uniform1f(u.Q, 1); gl.disable(gl.BLEND); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLES, 0, 3);
  if (c.width !== W || c.height !== Hh) { c.width = W; c.height = Hh; } const x = c.getContext('2d'); x.clearRect(0, 0, W, Hh); x.drawImage(G.c, 0, G.c.height - Hh, W, Hh, 0, 0, W, Hh); return true;
}

/* ---------- one surface ---------- */
const live = new Set(), RO = 'ResizeObserver' in window ? new ResizeObserver(l => l.forEach(x => fit(x.target))) : null, seen = 'IntersectionObserver' in window ? new IntersectionObserver(l => l.forEach(x => { const e = x.target; e._lgv = x.isIntersecting ? 1 : 0; if (x.isIntersecting) { if (e._lg) fit(e); else if (e._lgo) add(e, e._lgo); } }), { rootMargin: '500px 80px' }) : null;
function fit(e) {
  const o = e._lg; if (!o || !e.isConnected) return; const w = Math.round(e.offsetWidth), h = Math.round(e.offsetHeight); if (w < 8 || h < 8) return;
  if (mode === 'live') { const r = Math.round(parseFloat(getComputedStyle(e).borderTopLeftRadius) || 0), id = mapFor(w, h, r, o); if (o.id !== id) { o.id = id; e.style.setProperty('--lgf', `url(#${id})`); e.classList.add('lg-l'); } }
  else if (mode === 'photo' && o.photo && e._lgv !== 0) { if (photo(e, o)) e.classList.add('lg-p'); else { const i = o.photo && (e.closest('.car,.cp-i,.hero,.qv,.lb,.stg') || D).querySelector(o.photo); if (i && !i.complete) i.addEventListener('load', () => fit(e), { once: true }); } }
}
/* an element gets its glass when it comes near the screen, not before */
const meet = (e, o) => { if (e._lg || e._lgo) return; const k = e.closest('.car,.cp-i'); if (k && k.querySelector('img.cut')) return; /* on the light ground of a cut-out photo there is nothing to bend: the drop is drawn by the style sheet alone */ e._lgo = o; if (seen) seen.observe(e); else add(e, o); if (o.pre) setTimeout(() => (window.requestIdleCallback || setTimeout)(() => add(e, o)), 900); /* the large card: its lens is ready before it is needed */ };
function add(e, o) { if (e._lg) return; e._lg = { ...o }; e.classList.add('lg'); if (!e.matches('.ink')) { const s = D.createElement('span'); s.className = 'lg-r'; s.setAttribute('aria-hidden', 'true'); s.append(D.createElement('i')); e.append(s); } live.add(e); if (RO) RO.observe(e); fit(e); }
/* sheets: only those on the screen follow the light */
const near = new Set(), sio = 'IntersectionObserver' in window ? new IntersectionObserver(l => l.forEach(x => { x.target.classList.toggle('nr', x.isIntersecting); if (x.isIntersecting) near.add(x.target); else near.delete(x.target); if (moved) moved(); })) : null; let moved = null;
function sheet(e, st) { e._gs = 1; if (st) e.style.position = 'relative'; e.classList.add('gs'); if (![...e.children].some(c => c.className === 'lg-s')) { const s = D.createElement('span'); s.className = 'lg-s'; s.setAttribute('aria-hidden', 'true'); s.append(D.createElement('i')); e.append(s); } /* a copied card brings its light along */ const k = e.classList.contains('car') && e.querySelector('.car-pic'); if (k) { const b = D.createElement('span'); b.className = 'bnd'; b.setAttribute('aria-hidden', 'true'); b.append(D.createElement('i')); k.append(b); e._bnd = b.firstChild; } if (sio) sio.observe(e); }
let q = 0; function scan(root) { cancelAnimationFrame(q); q = requestAnimationFrame(() => { SET.forEach(([s, o]) => { if (mode === 'plain' && o.photo && o.bezel < 16) return; (root || D).querySelectorAll(s).forEach(e => meet(e, o)); }); /* first read all, then write all: the page is laid out once */ [...(root || D).querySelectorAll(SHEETS)].filter(e => !e._gs && !e.closest('.qv')).map(e => [e, getComputedStyle(e).position === 'static']).forEach(x => sheet(...x)); near.forEach(e => { if (!e.isConnected) { near.delete(e); sio.unobserve(e); } }); live.forEach(e => { if (!e.isConnected) { live.delete(e); if (RO) RO.unobserve(e); if (seen) seen.unobserve(e); } }); again(); }); }

/* ---------- light: the pointer moves it; a press presses the glass in ---------- */
if (!calm) {
  /* one pass for every piece of glass on the screen: first all sizes are read, then all values are written */
  const fine = mq('(hover: hover)'); let px = innerWidth * .3, py = 0, w = 0, hot = null, hotg = null; const light = () => {
    w = 0; const V = innerHeight, W = innerWidth, l = []; live.forEach(e => { if (e._lgv) l.push([e, e.getBoundingClientRect(), 1]); }); near.forEach(e => l.push([e, e.getBoundingClientRect(), 0]));
    for (const [e, r, g] of l) {
      /* the light is written on the layer of light itself, never on the card: nothing else has to be worked out again */
      const s = e._gl && e._gl.isConnected ? e._gl : (e._gl = [...e.children].find(c => c.classList.contains(g ? 'lg-r' : 'lg-s'))); if (!s) continue; const cx = r.left + r.width / 2, cy = r.top + r.height / 2, y = cy / V, la = Math.round((fine ? Math.atan2(py - cy, px - cx) * 57.3 + 90 : 320 + y * 90) / 4) * 4;
      if (e._la !== la) { e._la = la; s.style.setProperty('--la', la + 'deg'); } if (r.width < 64) continue; const bx = Math.round((((1 - y) * 76 - 38) + (fine ? (px / W - .5) * 14 : 0) + (cx / W - .5) * 16) * 2) / 2;
      if (e._bx !== bx) { e._bx = bx; s.firstChild.style.transform = `translate3d(${bx}%,0,0)`; const b = e._bnd; if (b) b.style.transform = `translate3d(${bx * .8}%,0,0)`; }
      if (fine && (e === hot || (g && e === hotg))) { s.style.setProperty('--lx', (px - r.left).toFixed(0) + 'px'); s.style.setProperty('--ly', (py - r.top).toFixed(0) + 'px'); }
    }
  }, ask = () => { if (!w) w = requestAnimationFrame(light); }; moved = ask;
  if (fine) addEventListener('pointermove', x => { px = x.clientX; py = x.clientY; const c = x.target.closest; hot = c ? x.target.closest('.gs') : null; hotg = c ? x.target.closest('.lg') : null; ask(); }, { passive: true }); addEventListener('scroll', ask, { passive: true }); addEventListener('resize', ask, { passive: true });
}
/* ---------- glass takes the tone of what lies behind it: light glass with dark text, or dark glass with white text ---------- */
let tw = 0, bands = [], tones = [], was = ''; const measure = () => { const y0 = scrollY; bands = [...D.querySelectorAll('.hero')].map(x => { const r = x.getBoundingClientRect(), k = x.classList.contains('sc-on') ? (r.height - innerHeight) * .25 + 41 : r.height; return [r.top + y0, r.top + y0 + k]; }); tones = [...D.querySelectorAll('.hdr,.ch-b')].map(e => { const r = (e.matches('.hdr') ? e.firstElementChild : e).getBoundingClientRect(); return [e, r.top + r.height / 2]; }); was = ''; tone(); };
function tone() { tw = 0; const now = tones.map(([, y]) => bands.some(b => y + scrollY > b[0] && y + scrollY < b[1])); if (was === String(now)) return; was = String(now); tones.forEach(([e], i) => e.classList.toggle('on-dark', now[i])); }
const askTone = () => { if (!tw) tw = requestAnimationFrame(tone); }, again = () => { clearTimeout(again.t); again.t = setTimeout(measure, 120); };
addEventListener('scroll', askTone, { passive: true }); addEventListener('resize', again, { passive: true }); addEventListener('load', again, { once: true }); if ('ResizeObserver' in window) new ResizeObserver(again).observe(D.body);
H.classList.add('lg-' + mode);
/* a device that can not keep up gets the plain surface (checked once, during the first scroll) */
if (mode === 'live' && !calm) { let n = 0, t0 = 0, on = false; const tick = t => { if (t0) n += t - t0 > 34 ? 1 : 0; const c = (tick.c = (tick.c || 0) + 1); t0 = t; if (c < 50) requestAnimationFrame(tick); else if (n > 22) { mode = 'plain'; H.classList.replace('lg-live', 'lg-plain'); } }; addEventListener('scroll', () => { if (!on) { on = true; requestAnimationFrame(tick); } }, { passive: true }); }
measure(); (window.requestIdleCallback || setTimeout)(() => { scan(); new MutationObserver(l => { if (l.some(x => [...x.addedNodes].some(n => n.nodeType === 1 && !/lg-/.test(n.className)))) scan(); }).observe(D.body, { childList: true, subtree: true }); }, { timeout: 1500 });
addEventListener('load', () => scan(), { once: true });
window.PCRGlass = { scan, get mode() { return mode; }, refit: () => live.forEach(fit), lift, bend };
})();
