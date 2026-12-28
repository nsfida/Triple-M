/* =====================================================================
   PRS · Home theme "Titanium Elite Edition" — the living background (v130)
   The ribbons are the picture of the design itself (bg.webp / bg-dark.webp). This file
     1. moves the ribbons slowly (they are held at the edges of the screen),
     2. lets light run along every line and border of the ribbons (LINES: the traced curves, in points of the design, 1774 × 887),
     3. lets reflections glide over the brushed metal between the lines (SHEETS).
   Loaded by home.js only while the theme is in use. Stops when the page is not visible, for "reduced motion", when switched off in
   Home Style and on computers that are too slow: the still picture (CSS) stays. No library, nothing is sent anywhere.
   ===================================================================== */
(function (global) {
'use strict';
const IW = 1774, IH = 887, GAP = 440;      // the design; below GAP nothing but page: that part is stretched on tall screens
const LINES = {a1:[1134.1,-0.2,1160.2,14.1,1186.4,27.9,1213.3,40.6,1240.8,51.8,1269.1,60.8,1297.8,68.5,1326.5,76.3,1355.2,83.7,1384.1,90.6,1413.1,97.1,1442.1,103.5,1471.2,109.5,1500.4,115.4,1529.3,122,1557.9,130.2,1586.2,139.3,1614.2,149.1,1641.8,160,1669.1,171.9,1696.3,183.8,1722.7,197.5,1748.3,212.5,1773,229],a2:[1000.8,0.4,1026.4,14.5,1052.1,28.7,1077.6,43.1,1103.1,57.4,1128.7,71.6,1154.6,85.3,1180.7,98.3,1207.3,110.7,1234.6,121.3,1262.4,130.2,1290.9,137.1,1319.7,142.5,1348.5,147.2,1377.5,151.6,1406.5,155.4,1435.6,158.6,1464.7,162,1493.8,165.3,1522.9,168.6,1551.9,172.6,1580.7,177.7,1609.5,183.1,1638.2,188.8,1666.5,196.1,1694.3,205.2,1721.4,216.2,1747.5,229.5,1772.7,244.4],a3:[868,0.2,894,7.4,919.1,17.8,944.3,27.8,969.7,37.6,995.1,47.2,1020.7,56,1046.6,64.2,1072.5,72.4,1098.4,80.4,1124.3,88.5,1150.1,96.9,1175.8,105.8,1201.8,113,1227.6,118.6,1253.1,127.8],a4:[718,-0,744.7,10.5,771,22.2,797.4,33.3,824.2,43.6,851.2,53.5,878.2,63.2,905.5,72.3,933.1,80.3,960.9,87.4,988.9,93.8,1016.8,100.6,1044.8,106.7,1073.1,111.8,1101.6,115.3,1129.8,120.3,1158.2,124.9,1186.5,129.5,1214.9,133.8,1243.2,138.8,1271.4,144.3,1299.7,149.3,1328,154],a5:[1113.8,0.2,1126.9,12.4,1139.9,24.6,1152.6,37.2,1164.9,50.2,1176.7,63.6,1188.8,76.7,1201.5,89.3,1214.8,101.2],a6:[1593,189,1619.3,203.1,1644.2,219.4,1666.9,238.7,1687.1,260.6,1702.7,286,1719,310.9,1734.1,336.7,1748.2,362.9,1761.5,389.6,1773.7,416.8],b1:[0.4,560.7,17.2,582.9,34.6,604.7,53,625.7,72.4,645.7,93.1,664.4,114.7,682,137.3,698.3,161,713],b2:[-0,674,26.8,683.2,53.7,692.1,80.7,700.7,107.7,709.2,134.9,717.1,162.2,724.6,189.6,731.8,216.8,739.6,243.2,750,270.4,757.5,298.1,763.4,325.7,770,353.1,777,380.5,784.2,407.9,791.5,435.2,799,462.5,806.6,489.7,814.4,517,822],b3:[0,730.7,30.2,730.2,60.5,730.3,90.7,731.6,120.8,734,150.9,737.3,180.8,741.3,210.7,746.2,240.4,751.5,270.1,757.4,299.7,763.7,329,771],b4:[7.8,729.2,31.9,742.3,57.4,752.7,82.9,763.2,108.3,773.9,133.8,784.3,159.4,794.5,185,804.8,210.4,815.6,235.7,826.4,261,837.6,286,849.2,310.8,861,335.6,873.2,359.9,886.2],b5:[170.1,798.8,197.2,808.8,225.2,815.9,252.6,825.1,280.1,834.2,307.3,843.8,334.4,853.9,361.4,864.3,388.4,874.7,415.2,885.5],b6:[104,782.9,117.9,789.6,131.5,796.7,145,804.1,158.3,811.8,171.4,819.8,184.3,828.3,197,837],g1:[1240,887,1316.1,870.1,1392.3,853.8,1468.4,837.2,1544.4,820,1620.5,803.1,1697.1,788.8,1774,776]};
// speed (points a second), distance between two lights, strength
const RUN = { a1: [150, 900, 1], a2: [185, 1050, 1], a3: [120, 620, .85], a4: [105, 760, .8], a5: [70, 520, .5], a6: [95, 560, .95], b1: [80, 520, .9], b2: [120, 760, 1], b3: [100, 640, .8], b4: [110, 700, 1], b5: [90, 560, .7], b6: [60, 480, .45], g1: [110, 900, .35] };
const upto = (k, x0, x1) => pts(k).filter(p => p[0] >= x0 && p[0] <= x1);
const pts = k => { const a = LINES[k], o = []; for (let i = 0; i < a.length; i += 2) o.push([a[i], a[i + 1]]); return o; };
const SHEETS = [   // [upper line, lower line, colour of the light 0 ice … 1 violet]
  [() => pts('a1'), () => pts('a2'), .1], [() => upto('a2', 0, 1262), () => pts('a3'), .35], [() => pts('a3').concat([[1300, 143]]), () => pts('a4'), 1], [() => upto('a2', 1590, 1774), () => pts('a6'), .2],
  [() => pts('b1').concat([[188, 731]]), () => upto('b2', 0, 190), .2], [() => upto('b2', 0, 330), () => pts('b3'), .1], [() => pts('b3').concat(upto('b2', 335, 540)), () => upto('b4', 0, 180).concat(pts('b5')), .15]
];
const MOVE = `
uniform float uT, uA; uniform vec2 uP;
vec2 drift(vec2 p) {
  vec2 e = min(p, vec2(1774., 887.) - p); float k = smoothstep(0., 210., e.x) * smoothstep(0., 210., e.y);
  float x = p.x * .0036, y = p.y * .0052;
  vec2 d = vec2(sin(y * 1.7 + uT * .31) + .5 * sin(x * 2.1 - uT * .23), sin(x * 1.9 - uT * .37) + .55 * sin(x * 3.7 + y + uT * .29)) * vec2(5., 9.);
  return (d * uA + uP * vec2(7., 5.) * uA) * k;
}`;
const VS = `#version 300 es
in vec2 p; out vec2 v; void main() { v = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;
const FS = `#version 300 es
precision highp float; in vec2 v; out vec4 o; uniform sampler2D uTex; uniform vec2 uR, uS; uniform float uE; ${MOVE}
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main() {
  vec2 q = vec2(v.x, 1. - v.y) * uR;                        // point of the screen → point of the design
  float yb = q.y / uS.y, y = yb < ${GAP}. ? yb : max(${GAP}., yb - uE / uS.y);
  float off = uE > 0. || uR.x / uS.x < 1770. ? mix(1774. - uR.x / uS.x, 0., smoothstep(${GAP - 15}., ${GAP + 115}. + uE / uS.y, yb)) : 0.;
  vec2 p = vec2(q.x / uS.x + off, y);
  vec3 c = texture(uTex, (p + drift(p)) / vec2(1774., 887.)).rgb;
  o = vec4(c + (hash(gl_FragCoord.xy + fract(uT)) - .5) / 255., 1.);
}`;
const PLACE = `
uniform vec2 uR, uS; uniform float uE;
vec4 place(vec2 p) {
  p -= drift(p);
  float yb = p.y < ${GAP}. ? p.y : p.y + uE / uS.y, off = uE > 0. || uR.x / uS.x < 1770. ? mix(1774. - uR.x / uS.x, 0., smoothstep(${GAP - 15}., ${GAP + 115}. + uE / uS.y, yb)) : 0.;
  vec2 s = vec2((p.x - off) * uS.x, yb * uS.y) / uR; return vec4(s.x * 2. - 1., 1. - s.y * 2., 0., 1.);
}`;
// lines: a thin white core with a cool glow, running along the curve and fading behind
const LVS = `#version 300 es
in vec2 p; in vec2 n; in vec4 a; in vec4 r; out vec4 vA; out vec4 vR; ${MOVE} ${PLACE}
void main() { vA = a; vR = r; gl_Position = place(p + n * a.y); }`;
const LFS = `#version 300 es
precision highp float; in vec4 vA; in vec4 vR; out vec4 o; uniform float uT, uDark, uL;
// x = how far the light is past this point: a long tail behind it, a short round front
vec2 light(float s, float ph, float d) {
  float x = mod(uT * vR.x - s + ph, vR.y); if (x > vR.y - 60.) x -= vR.y;
  float f = x < 0. ? exp(-x * x / 60.) : 1., tail = f * exp(-max(x, 0.) / 120.);
  return vec2(tail, exp(-(x * x * .22 + d * d) / 70.));
}
void main() {
  float d = abs(vA.y); vec2 l = light(vA.x, vR.w, d) + vec2(.5, .4) * light(vA.x, vR.w + vR.y * .47, d);
  float ends = smoothstep(0., 40., vA.x) * smoothstep(0., 40., vA.z - vA.x), breathe = .5 + .5 * sin(uT * .8 + vR.w + vA.x * .006);
  float core = exp(-d * d / 1.0), halo = exp(-d * d / 14.), m = vR.z * uL * ends;
  float A = clamp((core * (l.x * 1.15 + .14 * breathe) + halo * l.x * .20 + exp(-d * d / 5.) * l.y * .9) * m, 0., 1.);
  float H = (l.y * mix(.36, .55, uDark) + halo * l.x * mix(.20, .34, uDark)) * m * (1. - A);
  vec3 g = mix(vec3(.50, .56, 1.), vec3(.52, .62, 1.), uDark);
  o = vec4(vec3(1.) * A + g * H, A + H);
}`;
// metal: soft reflections with the grain of brushed titanium
const SVS = `#version 300 es
in vec2 p; in vec4 a; out vec4 vA; out float vF; ${MOVE} ${PLACE}
void main() { vA = a; vF = p.y > 700. ? 1. - smoothstep(330., 500., p.x) : 1.; gl_Position = place(p); }`;
const SFS = `#version 300 es
precision highp float; in vec4 vA; in float vF; out vec4 o; uniform float uT, uDark, uL;
float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float n1(float x) { float i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(h1(i), h1(i + 1.), f); }
float band(float x, float w) { x = abs(fract(x) - .5); return exp(-x * x / (w * w)); }
void main() {
  float s = vA.x, v = vA.y, w = max(vA.z, 1.), px = v * w;
  float grain = .72 + .56 * (.6 * n1(px * .42 + n1(s * .01) * 2.) + .4 * n1(px * .85 + 9.));
  float c = s / 620. + (v - .5) * .22 + .05 * sin(uT * .4 + s * .004) + vA.w * .37;
  float light = band(c - uT * .052, .085) + .55 * band(c * 1.7 - uT * .037 + .3, .06), shade = band(c - uT * .052 + .22, .13);
  float rim = smoothstep(0., .10, v) * smoothstep(1., .90, v), m = rim * uL * vF;
  float A = clamp(light * grain * mix(.21, .30, uDark), 0., 1.) * m, D = shade * mix(.16, .30, uDark) * m * (1. - A);
  vec3 g = mix(vec3(1.), mix(vec3(.95, .97, 1.), vec3(.93, .88, 1.), vA.w), mix(.6, 1., uDark)), k = mix(vec3(.60, .64, .82), vec3(.02, .03, .08), uDark);
  o = vec4(g * A + k * D, A + D);
}`;

const resample = (p, n) => { const d = [0]; for (let i = 1; i < p.length; i++) d.push(d[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); const L = d[d.length - 1], o = []; let j = 0; for (let i = 0; i < n; i++) { const t = L * i / (n - 1); while (j < d.length - 2 && d[j + 1] < t) j++; const f = (t - d[j]) / ((d[j + 1] - d[j]) || 1); o.push([p[j][0] + (p[j + 1][0] - p[j][0]) * f, p[j][1] + (p[j + 1][1] - p[j][1]) * f]); } return { p: o, L }; };
function geometry() {
  const L = [], S = []; let ph = 0;
  Object.keys(LINES).forEach(k => {
    const { p, L: len } = resample(pts(k), Math.max(24, Math.round(LINES[k].length * 1.5))), run = RUN[k]; ph += 333.3; let s = 0; const q = [];
    p.forEach((a, i) => { const b = p[Math.min(i + 1, p.length - 1)], c = p[Math.max(i - 1, 0)], tx = b[0] - c[0], ty = b[1] - c[1], l = Math.hypot(tx, ty) || 1; if (i) s += Math.hypot(a[0] - c[0], a[1] - c[1]); q.push([a[0], a[1], -ty / l, tx / l, s]); });
    const vtx = (a, side) => [a[0], a[1], a[2], a[3], a[4], side * 26, len, 0, run[0], run[1], run[2], ph % run[1]];
    for (let i = 0; i + 1 < q.length; i++) { const a = q[i], b = q[i + 1]; L.push(...vtx(a, -1), ...vtx(a, 1), ...vtx(b, -1), ...vtx(b, -1), ...vtx(a, 1), ...vtx(b, 1)); }
  });
  SHEETS.forEach(([u, d, tone]) => {
    const n = 40, A = resample(u(), n), B = resample(d(), n), len = (A.L + B.L) / 2;
    const vtx = (i, v) => { const w = Math.hypot(A.p[i][0] - B.p[i][0], A.p[i][1] - B.p[i][1]), a = A.p[i], b = B.p[i]; return [a[0] + (b[0] - a[0]) * v, a[1] + (b[1] - a[1]) * v, len * i / (n - 1), v, w, tone]; };
    for (let i = 0; i + 1 < n; i++) S.push(...vtx(i, 0), ...vtx(i, 1), ...vtx(i + 1, 0), ...vtx(i + 1, 0), ...vtx(i, 1), ...vtx(i + 1, 1));
  });
  return { L: new Float32Array(L), S: new Float32Array(S) };
}
/** screen → design: wide screens show the whole picture; tall ones (phones, tablets upright) keep the ribbons in their corners */
function fit(W, H) { if (W / H >= 1.25) return { sx: W / IW, sy: H / IH, e: 0 }; const s = Math.min(W / 820, H / IH); return { sx: s, sy: s, e: H - IH * s }; }

let G = null;
const T = {
  BASE: '', state: 'off', frames: 0,
  /** host: the element behind the page; o.dark, o.motion */
  start(host, o) {
    T.stop(true); T.host = host; T.opt = o = Object.assign({ dark: false, motion: true }, o);
    const still = !o.motion || (global.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (still) { T.state = 'still'; host.dataset.bg = 'still'; return; }
    const cv = document.createElement('canvas'); cv.className = 'ti-canvas'; cv.setAttribute('aria-hidden', 'true');
    const gl = cv.getContext('webgl2', { alpha: false, antialias: true, depth: false, powerPreference: 'low-power' });
    if (!gl) { T.state = 'still'; host.dataset.bg = 'still'; return; }
    let soft = false; try { const t = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true }); soft = !t; if (t) { const x = t.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } } catch (e) { /* */ }   // drawn by the processor: smaller and fewer pictures
    host.append(cv); const me = G = { soft, cv, gl, host, dark: o.dark ? 1 : 0, t0: 0, t: 0, a: 0, p: [0, 0], to: [0, 0], slow: 0, n: 0, last: 0 };
    T.state = 'loading'; host.dataset.bg = 'loading';
    const img = new Image(); img.decoding = 'async';
    img.onload = () => { if (G !== me) return; try { setup(me, img); } catch (e) { T.stop(); T.state = 'still'; host.dataset.bg = 'still'; return; } T.state = 'on'; host.dataset.bg = 'on'; size(); draw(0); cv.classList.add('in'); play(); };
    img.onerror = () => { if (G === me) { T.stop(); T.state = 'still'; host.dataset.bg = 'still'; } };
    img.src = T.BASE + (o.dark ? 'bg-dark' : 'bg') + '.webp' + (T.V || '');
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); if (G === me) { T.stop(); T.state = 'still'; host.dataset.bg = 'still'; } });
    me.move = e => { me.to = [e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1]; };
    if (matchMedia('(hover: hover)').matches) addEventListener('pointermove', me.move, { passive: true });
    me.ro = new ResizeObserver(() => { if (G === me && T.state === 'on') { size(); if (!me.raf) draw(me.t); } }); me.ro.observe(host);
    me.vis = () => (document.hidden ? pause() : play()); document.addEventListener('visibilitychange', me.vis);
  },
  stop(keep) {
    const g = G; G = null; T.state = 'off'; if (!g) return;
    cancelAnimationFrame(g.raf); removeEventListener('pointermove', g.move); document.removeEventListener('visibilitychange', g.vis); if (g.ro) g.ro.disconnect();
    const old = g.cv; if (keep) setTimeout(() => old.remove(), 700); else old.remove();
    const x = g.gl.getExtension('WEBGL_lose_context'); setTimeout(() => { if (x && !g.gl.isContextLost()) x.loseContext(); }, 900);
  },
  /** one frame at a given second (tests, preview) */
  frame(t, a) { if (!G) return; pause(); G.a = a == null ? 1 : a; draw(t); }
};
function program(gl, vs, fs) { const p = gl.createProgram(); [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(([k, s]) => { const x = gl.createShader(k); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); gl.attachShader(p, x); }); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); } return { p, u }; }
function setup(g, img) {
  const gl = g.gl, geo = geometry();
  const mesh = (pr, data, stride, attrs) => { const a = gl.createVertexArray(); gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); let o = 0; attrs.forEach(([n, k]) => { const l = gl.getAttribLocation(pr.p, n); if (l >= 0) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, k, gl.FLOAT, false, stride * 4, o * 4); } o += k; }); return { a, n: data.length / stride }; };
  g.base = program(gl, VS, FS); g.line = program(gl, LVS, LFS); g.sheet = program(gl, SVS, SFS);
  g.mb = mesh(g.base, new Float32Array([-1, -1, 3, -1, -1, 3]), 2, [['p', 2]]);
  g.ml = mesh(g.line, geo.L, 12, [['p', 2], ['n', 2], ['a', 4], ['r', 4]]); g.ms = mesh(g.sheet, geo.S, 6, [['p', 2], ['a', 4]]);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
}
function size() { const g = G, r = g.host.getBoundingClientRect(), d = Math.min(global.devicePixelRatio || 1, g.soft ? .75 : 1.5); g.w = Math.max(1, r.width); g.h = Math.max(1, r.height); g.cv.width = Math.round(g.w * d); g.cv.height = Math.round(g.h * d); }
function draw(t) {
  const g = G, gl = g.gl, f = fit(g.w, g.h); g.t = t; T.frames++; gl.viewport(0, 0, g.cv.width, g.cv.height);
  const go = (pr, m) => { const u = pr.u; gl.useProgram(pr.p); const s1 = (n, v) => { if (u[n]) gl.uniform1f(u[n], v); }, s2 = (n, a, b) => { if (u[n]) gl.uniform2f(u[n], a, b); };
    s1('uT', t); s1('uA', g.a); s2('uP', g.p[0], g.p[1]); s2('uR', g.w, g.h); s2('uS', f.sx, f.sy); s1('uE', f.e); s1('uDark', g.dark); s1('uL', g.a); gl.bindVertexArray(m.a); gl.drawArrays(gl.TRIANGLES, 0, m.n); };
  go(g.base, g.mb); go(g.sheet, g.ms); go(g.line, g.ml);
}
const smooth = x => x * x * (3 - 2 * x);
function tick(now) {
  const g = G; if (!g) return; g.raf = requestAnimationFrame(tick);
  if (g.host.offsetParent === null && getComputedStyle(g.host).position !== 'fixed' || !g.host.isConnected) return;
  const dt = now - g.last; if (dt < (g.soft ? 62 : 30)) return; g.last = now;      // about 30 pictures a second is plenty for slow light
  if (dt < 1000) { g.t += Math.min(dt, 100) / 1000; g.n++; if (g.n > 6 && g.n < 60) g.slow += dt > 120 ? 1 : 0; if (g.slow > 25) { T.stop(); T.state = 'still'; g.host.dataset.bg = 'still'; return; } }   // too slow here: the still picture
  g.a = smooth(Math.min(1, g.t / 2.5)); g.p = g.p.map((v, i) => v + (g.to[i] - v) * .045); if (g.t > 14400) g.t = 2.5; draw(g.t);
}
function play() { const g = G; if (!g || g.raf || T.state !== 'on' || document.hidden) return; g.last = performance.now(); g.raf = requestAnimationFrame(tick); }
function pause() { if (G) { cancelAnimationFrame(G.raf); G.raf = 0; } }
global.PCR = global.PCR || {}; global.PCR.Titanium = T;
})(window);
