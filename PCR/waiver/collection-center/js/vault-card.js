/*
 * Cash Vault: the living card behind "Available" and "Counted" (v129).
 *
 * The picture is the fine line engraving of a banknote (guilloche), drawn live:
 *  - two woven ribbons run through the card, a rosette turns around the ring;
 *  - a holographic strip of light passes over the lines, and follows the pointer;
 *  - the engraving is "in register" when the counted cash equals the books. A difference moves
 *    the second ribbon out of place, the more the bigger it is;
 *  - a new figure sends one ripple out from the ring.
 *
 * Drawn by the graphics card (WebGL2) at 30 pictures a second at most, only while the card is on
 * screen. With "reduce motion", a slow device or no WebGL it is a still picture. No data leaves the page.
 */

const FRAG = `#version 300 es
precision highp float;
uniform vec2 uRes; uniform float uDpr, uT, uOff, uTone, uPulse, uHover; uniform vec3 uRing; uniform vec2 uPtr;
out vec4 o;
const float TAU = 6.2831853;
float line(float d, float w) { return 1. - smoothstep(w, w + 1.1, abs(d)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y * uDpr - gl_FragCoord.y) / uDpr;
  vec2 q = p - uRing.xy; float r = length(q), a = atan(q.y, q.x), R = uRing.z;
  float W = uRes.x, H = uRes.y;

  // ink: deep navy, violet light along the edges and from below left
  vec3 col = mix(vec3(.098, .082, .318), vec3(.142, .118, .412), smoothstep(.15, 1., abs(p.y / H - .52) * 1.7));
  col += vec3(.17, .11, .46) * exp(-length((p - vec2(W * .07, H * 1.05)) / vec2(W * .30, H * .75)) * 2.1);
  col += vec3(.13, .10, .42) * exp(-r / (R * 1.25)) * .75;

  // ripple of a new figure
  float front = uPulse * (W + R), wave = uPulse < 1. ? exp(-pow((r - front) / 34., 2.)) * (1. - uPulse) : 0.;
  vec2 g = p + (r > 1. ? q / r : vec2(0.)) * wave * 9.;

  // two ribbons of the engraving
  float ink = 0., ink2 = 0.;
  for (int f = 0; f < 2; f++) {
    float s = f == 0 ? 1. : -1., off = f == 0 ? 0. : uOff;
    float x = g.x / W;
    float mid = H * (.50 + s * .20 * sin(x * 4.1 + uT * .11 + off * 1.6)) + s * off * 7.;
    float wide = H * (.20 + .15 * sin(x * 5.3 - uT * .09 * s + off));
    float kx = .0205 + .002 * s;
    for (int j = 0; j < 9; j++) {
      float ph = g.x * kx * s + float(j) * TAU / 9. + uT * .16 * s + off * .9;
      float d = g.y - mid - wide * sin(ph);
      float slope = wide * cos(ph) * kx;
      float l = line(d / sqrt(1. + slope * slope), .22);
      if (f == 0) ink = max(ink, l); else ink2 = max(ink2, l);
    }
  }

  // rosette around the ring and the fine scale of a combination dial inside it
  float ros = 0.;
  if (r > R * .5 && r < R * 2.1) {
    for (int j = 0; j < 7; j++) {
      float n = 9., w = sin(a * n + float(j) * TAU / 7. + uT * .22) * .5 + sin(a * n * 2. - float(j) * TAU / 7. - uT * .13 + uOff * 2.) * .22;
      ros = max(ros, line(r - R * (1.36 + .24 * w), .25));
    }
    float tk = abs(fract((a + uT * .05) / TAU * 60.) - .5) * TAU * r / 60.;
    float big = step(.8, fract(floor((a + uT * .05) / TAU * 60.) / 5. + .01) );
    ros = max(ros, (1. - smoothstep(.35, 1.2, abs(tk - 0.))) * smoothstep(R * (.84 - .05 * big), R * (.85 - .05 * big), r) * (1. - smoothstep(R * .895, R * .905, r)) * .55);
  }

  // light: a holographic strip that crosses the card, and the pointer
  float sweep = fract(uT * .055) * 1.7 - .35;
  float strip = exp(-pow((p.x / W + (p.y / H - .5) * .16 - sweep) / .075, 2.));
  float ptr = uHover * exp(-dot(p - uPtr, p - uPtr) / 9000.);
  float light = strip + ptr * .9 + wave * 1.6;
  float hue = p.x * .012 + p.y * .02 - uT * .5;
  vec3 holo = mix(vec3(.55, .62, 1.), vec3(.98, .62, .93), .5 + .5 * sin(hue));
  vec3 tone = uTone > 0. ? vec3(.45, .95, .78) : vec3(1., .50, .72);
  holo = mix(holo, tone, abs(uTone) * .35);

  // quiet behind the figures, clear at the edges
  float edge = smoothstep(.20, .52, abs(p.y / H - .54)) * .75 + smoothstep(.80, 1., p.x / W) * .3 + smoothstep(.16, .03, p.x / W) * .8;
  float text = smoothstep(.07, .12, p.x / W) * (1. - smoothstep(.40, .50, p.x / W)) * smoothstep(.04, .14, p.y / H) * (1. - smoothstep(.76, .9, p.y / H));   // the figures on the left
  float calm = (1. - .52 * text) * (1. - .75 * (1. - smoothstep(R * .86, R, r)));   // … and inside the ring
  float base = (.13 + .20 * clamp(edge, 0., 1.)) * calm;
  vec3 violet = vec3(.62, .52, 1.), blue = vec3(.46, .50, 1.);
  col += (violet * ink * base + mix(blue, tone, abs(uTone) * .30) * ink2 * base * .9);
  col += violet * ros * .30 * smoothstep(R * 2., R * 1.2, r);
  col += holo * (max(ink, ink2) * .42 * calm + ros * .30) * light;
  col += holo * strip * .035 + violet * ptr * .05;

  // glints on the crossings
  vec2 cell = floor(p / 26.); float h = hash(cell); vec2 c = (cell + .2 + .6 * vec2(hash(cell + 3.1), hash(cell + 7.7))) * 26.;
  float tw = pow(max(0., sin(uT * (.5 + h) + h * 40.)), 14.);
  col += holo * step(.86, h) * tw * exp(-dot(p - c, p - c) / 1.6) * .8;

  col += (hash(p + uT) - .5) / 255.;
  o = vec4(col, 1.);
}`;
const VERT = '#version 300 es\nin vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';

export function createVaultCard(card) {
  const front = card.querySelector('.cv-front'), canvas = front.querySelector('canvas'), edge = card.querySelector('.cv-edge');
  const ring = card.querySelector('.cv-ring'), value = card.querySelector('.cv-ring-v');
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  let gl = null, prog = null, at = {}, w = 0, h = 0, dpr = 1, hub = [0, 0, 60];
  let frame = 0, last = 0, clock = 40, visible = false, slow = 0, frozen = false;
  let off = 0.5, offTo = 0.5, tone = 0, toneTo = 0, pulse = 1, hover = 0, hoverTo = 0, ptr = [0, 0], ptrTo = [0, 0], key = null;

  function start() {
    try {
      gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' });
      if (!gl) return;
      prog = gl.createProgram();
      [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]].forEach(([type, text]) => { const s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(prog, s); });
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { gl = null; return; }
      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const a = gl.getAttribLocation(prog, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
      at = {}; ['uRes', 'uDpr', 'uT', 'uOff', 'uTone', 'uPulse', 'uHover', 'uRing', 'uPtr'].forEach(n => { at[n] = gl.getUniformLocation(prog, n); });
      card.classList.add('is-live');
    } catch (_) { gl = null; }
  }

  // The cut shape of the front plate, for any size of the card.
  function shape() {
    const r = 20, cut = Math.min(66, w * 0.09), y = h * 0.36, b = h;
    return `M${r} 0H${w - r}Q${w} 0 ${w} ${r}V${b - r}Q${w} ${b} ${w - r} ${b}H${cut + 26}Q${cut + 8} ${b} ${cut - 1} ${b - 16}L3 ${y + 11}Q0 ${y + 5} 0 ${y - 3}V${r}Q0 0 ${r} 0Z`;
  }
  function layout() {
    const nw = front.clientWidth, nh = front.clientHeight;
    if (!nw || !nh) return;
    w = nw; h = nh; dpr = Math.min(window.devicePixelRatio || 1, Math.sqrt(620000 / (w * h)), 2);
    const cw = Math.round(w * dpr), ch = Math.round(h * dpr);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    const d = shape();
    front.style.clipPath = `path('${d}')`;
    edge.setAttribute('viewBox', `0 0 ${w} ${h}`); edge.firstElementChild.setAttribute('d', d);
    const f = front.getBoundingClientRect(), c = ring.getBoundingClientRect();
    hub = [c.left - f.left + c.width / 2, c.top - f.top + c.height / 2, c.width / 2];
    draw();
  }
  function draw() {
    if (!gl || !w) return;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(at.uRes, w, h); gl.uniform1f(at.uDpr, dpr); gl.uniform1f(at.uT, clock); gl.uniform1f(at.uOff, off); gl.uniform1f(at.uTone, tone);
    gl.uniform1f(at.uPulse, pulse); gl.uniform1f(at.uHover, hover); gl.uniform3f(at.uRing, hub[0], hub[1], hub[2]); gl.uniform2f(at.uPtr, ptr[0], ptr[1]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  const moving = () => gl && visible && !still.matches && !frozen && !document.hidden;
  function settle() { off = offTo; tone = toneTo; pulse = 1; hover = 0; draw(); }
  function tick(now) {
    frame = 0;
    if (!moving()) return;
    frame = requestAnimationFrame(tick);
    const gap = now - last;
    if (last && gap < 32) return;
    // a device that can not keep up gets the still picture
    if (last && gap < 1000) { slow = gap > 95 ? slow + 1 : Math.max(0, slow - 1); if (slow > 45) { frozen = true; settle(); return; } }
    const dt = Math.min(0.1, last ? gap / 1000 : 0.033); last = now;
    clock += dt;
    const k = 1 - Math.exp(-dt * 2.6);
    off += (offTo - off) * k; tone += (toneTo - tone) * k; hover += (hoverTo - hover) * (1 - Math.exp(-dt * 6));
    ptr = ptr.map((v, i) => v + (ptrTo[i] - v) * (1 - Math.exp(-dt * 9)));
    pulse = Math.min(1, pulse + dt / 1.7);
    draw();
  }
  function run() { if (moving()) { if (!frame) { last = 0; frame = requestAnimationFrame(tick); } } else settle(); }

  start();
  canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); gl = null; card.classList.remove('is-live'); });
  canvas.addEventListener('webglcontextrestored', () => { start(); layout(); run(); });
  new ResizeObserver(layout).observe(front);
  new IntersectionObserver(list => { visible = list[list.length - 1].isIntersecting; if (visible) layout(); run(); }).observe(card);
  document.addEventListener('visibilitychange', run);
  still.addEventListener?.('change', run);
  card.addEventListener('pointermove', event => {
    const f = front.getBoundingClientRect(); ptrTo = [event.clientX - f.left, event.clientY - f.top];
    if (!hoverTo) { ptr = ptrTo.slice(); hoverTo = 1; }
  }, { passive: true });
  card.addEventListener('pointerleave', () => { hoverTo = 0; });

  return {
    // ratio: 0 … 1 or null (nothing counted); key changes when a figure changes
    set({ ratio, state, key: next }) {
      const part = ratio == null ? 0 : Math.max(0, Math.min(1, ratio)) * 100;
      value.style.strokeDasharray = part >= 100 ? '100 0' : `${part <= 0 ? 0 : Math.min(part, 98.2)} 100`;
      value.style.opacity = part > 0 ? 1 : 0;
      offTo = ratio == null ? 0.5 : ratio >= 1 ? 0 : 0.25 + Math.min(1, (1 - ratio) * 6) * 0.95;
      toneTo = state === 'variance-match' ? 1 : state === 'variance-alert' ? -1 : 0;
      if (key !== null && next !== key) pulse = 0;
      key = next;
      if (!moving()) settle();
    }
  };
}
