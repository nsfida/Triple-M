/* Triplem VIP · Triplem's Jarvis, the intelligence core (2026-12-25)
 * An own WebGL drawing (no library, no picture file): a net of light points on a sphere, a bright heart, two
 * orbits with a runner, a dial and floor rings. Its movement and colour come from the real state of the assistant and,
 * while listening or speaking, from the real loudness. It rests when it is not visible, draws at half
 * speed when idle, and stands still for people who prefer less movement. */
(function (global) {
  "use strict";
  // state: [colour a, colour b, speed, swell, orbit speed, sparkle]
  const BLUE = {
    idle: [[.10, .50, 1], [.35, .85, 1], .10, .012, .16, .25], listening: [[.05, .75, 1], [.45, 1, .95], .16, .02, .3, .5], hearing: [[.05, .85, 1], [.6, 1, .95], .22, .03, .4, .7], understanding: [[.25, .55, 1], [.6, .8, 1], .5, .03, .8, .8],
    thinking: [[.30, .42, 1], [.65, .72, 1], .75, .045, 1.2, 1], planning: [[.45, .40, 1], [.80, .70, 1], .55, .035, 1.6, .9], working: [[.05, .62, 1], [.40, 1, .90], .9, .03, 2.1, 1], approval: [[1, .62, .12], [1, .85, .45], .12, .03, .3, .4],
    speaking: [[.12, .62, 1], [.70, .95, 1], .24, .02, .5, .6], done: [[.10, .85, .60], [.60, 1, .85], .2, .02, .4, .8], error: [[1, .30, .28], [1, .60, .50], .08, .01, .1, .2], off: [[.25, .38, .52], [.40, .52, .66], .04, .006, .06, .1]
  };
  const teal = c => [c[0] * .55, Math.min(1, c[1] * 1.05 + .18), Math.min(1, c[2] * .86)];
  const VS = `attribute vec3 p;attribute vec4 a;uniform float t,s,l,dpr,h,e;uniform vec2 r;varying float b;varying float k;varying float d;
  void main(){float kind=a.x;vec3 q=p;float an=t;
    if(kind<1.5){float w=sin(t*2.+a.y*6.28)*s+l*.13*sin(a.y*40.+t*9.)*step(.35,a.z);q*=1.+w+l*.05;float c=cos(an*.35),n=sin(an*.35);q.xz=mat2(c,-n,n,c)*q.xz;float c2=cos(.38),n2=sin(.38);q.yz=mat2(c2,-n2,n2,c2)*q.yz;}
    else if(kind<2.5){float g=a.y+e*a.z;float R=a.w;vec3 o=vec3(cos(g)*R,sin(g)*R*.30,sin(g)*R);float tl=p.x;float c=cos(tl),n=sin(tl);o.xy=mat2(c,-n,n,c)*o.xy;q=o;}
    else if(kind<3.5){q=vec3(p.x,p.y,p.z);}
    float z=q.z+3.4;vec2 v=vec2(q.x/r.x*r.y,q.y)*3.05/z;gl_Position=vec4(v,0.,1.);d=clamp(1.35-(z-2.4)*.42,.12,1.);k=kind;b=a.w;float ps=kind<.5?(2.2+a.z*3.6):kind<1.5?1.:kind<2.5?p.y:1.;gl_PointSize=ps*dpr*h*d*(1.+l*1.2);}`;
  const FS = `precision highp float;uniform vec3 c1,c2;uniform float m,pt,sp,t;varying float b;varying float k;varying float d;
  void main(){float al=1.;if(pt>.5){vec2 q=gl_PointCoord-.5;float x=length(q);if(x>.5)discard;al=smoothstep(.5,.0,x);al*=al;}
    vec3 c=mix(c1,c2,d);if(k>1.5&&k<2.5){c=b>1.2?mix(vec3(1.,.55,.12),vec3(1.,.86,.55),d-.35):mix(c2,vec3(1.),.35);}float tw=k<.5?.55+.45*sin(t*3.+b*50.)*sp:1.;gl_FragColor=vec4(c*al*m*d*tw,al*m);}`;
  const HV = `attribute vec2 p;varying vec2 u;void main(){u=p;gl_Position=vec4(p,0.,1.);}`;
  // glow, dial and floor in one pass
  const HF = `precision highp float;varying vec2 u;uniform vec2 r;uniform vec3 c1,c2;uniform float t,l,e,o;
  float ring(float d,float R,float w){return smoothstep(w,0.,abs(d-R));}
  void main(){vec2 q=vec2(u.x*r.x/r.y,u.y);float d=length(q),a=atan(q.y,q.x);vec3 c=vec3(0.);
    float ball=smoothstep(.735,.70,d);vec2 lq=q-vec2(-.20,.26);c+=c1*ball*(.16+.42*exp(-dot(lq,lq)*3.2)+.55*pow(clamp(d/.72,0.,1.),7.));
    float core=exp(-d*d*9.)*(.38+l*.75)+exp(-d*d*2.6)*.22;c+=mix(c1,c2,exp(-d*6.))*core;
    c+=c1*ring(d,.815,.009)*.6;float seg=step(.55,fract((a+e*.10)*12./6.2831));c+=c1*ring(d,.875,.020)*seg*.32;float tick=step(.90,fract(a*90./6.2831));c+=c2*ring(d,.945,.018)*tick*.42;
    float sw=smoothstep(.0,1.,1.-fract((a-e*.7)/6.2831))*.55;c+=c2*ring(d,.815,.020)*pow(sw+.42,6.)*1.1;
    vec2 f=vec2(q.x,(q.y+.99)*4.2);float g=length(f);if(q.y<-.62){for(int i=0;i<4;i++){float R=.42+float(i)*.30+fract(t*.04)*.0;c+=c1*ring(g,R+l*.05,.030)*(.55-float(i)*.11);}c+=c1*exp(-g*g*2.2)*.42;}
    c+=c1*exp(-abs(q.x)*26.)*smoothstep(-1.,-.35,q.y)*smoothstep(-.1,-.75,q.y)*.35;
    gl_FragColor=vec4(c*o,max(max(c.r,c.g),c.b)*o);}`;

  function create(canvas, sense) {
    const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: "low-power" }); if (!gl) { canvas.classList.add("is-plain"); return { set() {}, start() {}, stop() {}, theme() {}, plain: true }; }
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; }, prog = (v, f) => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, v)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); return p; };
    let P, H, B = {}, U = {}, HU = {}; const small = Math.min(screen.width, screen.height) < 700, N = small ? 420 : 760;
    function build() {
      P = prog(VS, FS); H = prog(HV, HF); const pts = [], a = [], lines = [], la = [], G = Math.PI * (3 - Math.sqrt(5)), V = []; let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < N; i++) { const y = 1 - 2 * (i + .5) / N, r = Math.sqrt(1 - y * y), v = [Math.cos(i * G) * r, y, Math.sin(i * G) * r]; V.push(v); pts.push(v[0] * .78, v[1] * .78, v[2] * .78); a.push(0, rnd(), rnd(), rnd()); }
      for (let i = 0; i < N * .35; i++) { const y = rnd() * 2 - 1, f = rnd() * 6.283, r = Math.sqrt(1 - y * y), R = .16 + rnd() * .52; pts.push(Math.cos(f) * r * R, y * R, Math.sin(f) * r * R); a.push(0, rnd(), rnd() * .5, rnd()); }
      const inner = pts.length / 3, near = 2.7 / Math.sqrt(N) * 1.32; for (let i = 0; i < N; i++) for (let j = i + 1; j < Math.min(N, i + 90); j++) { const d = Math.hypot(V[i][0] - V[j][0], V[i][1] - V[j][1], V[i][2] - V[j][2]); if (d < near) for (const k of [i, j]) { lines.push(V[k][0] * .78, V[k][1] * .78, V[k][2] * .78); la.push(1, a[k * 4 + 1], a[k * 4 + 2], a[k * 4 + 3]); } }
      const orbit = (n, tilt, R, dir, size) => { for (let i = 0; i < n; i++) { pts.push(tilt, size * (.55 + .45 * Math.pow(i / n, 3)), 0); a.push(2, i / n * 6.283, dir, R); } }; orbit(small ? 700 : 1100, -.42, 1.26, .22, 8); orbit(small ? 400 : 700, .62, 1.08, -.16, 3.6);
      const orbits = pts.length / 3 - inner; for (const [t, R, dir] of [[-.42, 1.26, 1], [.62, 1.08, -.8]]) { pts.push(t, 22, 0); a.push(2, 0, dir, R); }
      const buf = d => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW); return b; }; B = { p: buf(pts), a: buf(a), lp: buf(lines), la: buf(la), q: buf([-1, -1, 1, -1, -1, 1, 1, 1]), inner, orbits, lines: lines.length / 3 };
      for (const n of ["t", "s", "l", "dpr", "h", "e", "r", "c1", "c2", "m", "pt", "sp"]) U[n] = gl.getUniformLocation(P, n); for (const n of ["r", "c1", "c2", "t", "l", "e", "o"]) HU[n] = gl.getUniformLocation(H, n);
    }
    build(); let state = "idle", isTeal = false, raf = 0, last = 0, T = 0, E = 0, L = 0, visible = true, lost = false, slow = 0; const cur = structuredClone(BLUE.idle), still = () => global.matchMedia("(prefers-reduced-motion: reduce)").matches || canvas.closest("[data-motion='calm']");
    const attr = (b, n, s, p) => { const i = gl.getAttribLocation(p, n); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, s, gl.FLOAT, false, 0, 0); };
    function draw(dt) {
      const goal = BLUE[state] || BLUE.idle, f = Math.min(1, dt * 3.2); for (let i = 0; i < 2; i++) { const g = isTeal && !["approval", "error"].includes(state) ? teal(goal[i]) : goal[i]; for (let j = 0; j < 3; j++) cur[i][j] += (g[j] - cur[i][j]) * f; } for (let i = 2; i < 6; i++) cur[i] += (goal[i] - cur[i]) * f;
      const loud = Math.min(1, (sense?.(state) || 0) * 3.4); L += (loud - L) * Math.min(1, dt * (loud > L ? 18 : 7)); T += dt * (.35 + cur[2]); E += dt * cur[4];
      const dpr = Math.min(global.devicePixelRatio || 1, small ? 1.5 : slow > 2 ? 1 : 1.6), w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr); if (!w || !h) return; if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(H); attr(B.q, "p", 2, H); gl.uniform2f(HU.r, w, h); gl.uniform3fv(HU.c1, cur[0]); gl.uniform3fv(HU.c2, cur[1]); gl.uniform1f(HU.t, T); gl.uniform1f(HU.l, L); gl.uniform1f(HU.e, E); gl.uniform1f(HU.o, state === "off" ? .5 : .85); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.useProgram(P); gl.uniform1f(U.t, T); gl.uniform1f(U.s, cur[3]); gl.uniform1f(U.l, L); gl.uniform1f(U.dpr, dpr); gl.uniform1f(U.h, Math.max(.6, canvas.clientHeight / 400)); gl.uniform1f(U.e, E); gl.uniform2f(U.r, w, h); gl.uniform3fv(U.c1, cur[0]); gl.uniform3fv(U.c2, cur[1]); gl.uniform1f(U.sp, cur[5]);
      attr(B.lp, "p", 3, P); attr(B.la, "a", 4, P); gl.uniform1f(U.pt, 0); gl.uniform1f(U.m, .30 + L * .3); gl.drawArrays(gl.LINES, 0, B.lines);
      attr(B.p, "p", 3, P); attr(B.a, "a", 4, P); gl.uniform1f(U.pt, 1); gl.uniform1f(U.m, 1); gl.drawArrays(gl.POINTS, 0, B.inner); gl.uniform1f(U.m, .8); gl.drawArrays(gl.POINTS, B.inner, B.orbits); gl.uniform1f(U.m, 1); gl.drawArrays(gl.POINTS, B.inner + B.orbits, 2);
    }
    function tick(now) {
      raf = 0; if (lost || !visible || document.hidden) return; const quiet = ["idle", "off", "approval", "error", "done"].includes(state), need = quiet ? 32 : 15; if (now - last >= need) { const dt = Math.min(.1, (now - last) / 1000 || .016), a = performance.now(); last = now; draw(dt); if (performance.now() - a > 14) slow++; } raf = requestAnimationFrame(tick);
    }
    const kick = () => { if (raf || lost) return; if (still()) { T = 1.4; E = 1.1; draw(1); return; } last = performance.now(); raf = requestAnimationFrame(tick); };
    canvas.addEventListener("webglcontextlost", e => { e.preventDefault(); lost = true; cancelAnimationFrame(raf); raf = 0; }); canvas.addEventListener("webglcontextrestored", () => { lost = false; build(); kick(); });
    const io = new IntersectionObserver(x => { visible = x[0].isIntersecting; if (visible) kick(); }); io.observe(canvas); new ResizeObserver(() => { if (still() && !lost) draw(1); }).observe(canvas); document.addEventListener("visibilitychange", () => { if (!document.hidden && visible) kick(); });
    return { set(s) { if (s === state) return; state = s; kick(); }, start() { visible = true; kick(); }, stop() { cancelAnimationFrame(raf); raf = 0; visible = false; }, theme(t) { isTeal = t === "teal"; kick(); }, frame: draw, get state() { return state; } };
  }
  global.TriplemJarvisOrb = { create, states: Object.keys(BLUE) };
})(window);
