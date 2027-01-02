/* Liquid Glass UI (c) 2026 Bilal Abdullah Gürşen, MIT: https://github.com/bilalgursen/liquid-glass - licence: Assets/site/glass-src/kit/LICENSE */
(()=>{var fr=[],ws=0,Pr=[],pi=null,vs=()=>{var o;return fr[o=ws++]??(fr[o]={})},gi=(o,t)=>!!o&&!!t&&o.length===t.length&&o.every((i,d)=>Object.is(i,t[d])),Dt=o=>{let t=vs();return t.v??(t.v={current:o})},Gn=(o,t)=>{let i=vs();gi(i.deps,t)||(i.deps=t,i.run=o,Pr.push(i))};var Oo=o=>({v:o,Provider:null}),Uo=o=>o.v;var So="fragment",wn=(o,t,...i)=>({type:o,props:{...t,children:i}});function To(o,t,i){let d=[],f=i,m=null,b=()=>{fr=d,ws=0,Pr=[],pi=b;let E=o(f),M=Pr;if(!m){let p=g=>g?Array.isArray(g)?g.map(p).find(Boolean)??null:g.type==="canvas"?g:p(g.props?.children):null,u=p(E);if(!u)return;m=document.createElement("canvas"),m.setAttribute("aria-hidden","true");for(let[g,T]of Object.entries(u.props.style??{}))m.style[g]=typeof T=="number"&&g!=="zIndex"?`${T}px`:String(T);typeof u.props.ref=="object"&&(u.props.ref.current=m);let h=t.querySelector(":scope > canvas");h?h.after(m):t.prepend(m)}for(let p of M)p.off?.(),p.off=p.run?.()};return b(),{host:t,get canvas(){return m},set(E){f={...f,...E},b()},remove(){for(let E of d)E.off?.();m?.remove(),m=null}}}function et(o,t,{omega:i,zeta:d},f){let m=o.x-t;if(d>.9995){let M=o.v+i*m,p=Math.exp(-i*f);o.x=t+(m+M*f)*p,o.v=(o.v-i*M*f)*p}else{let M=i*Math.sqrt(1-d*d),p=(o.v+d*i*m)/M,u=Math.exp(-d*i*f),h=Math.cos(M*f),g=Math.sin(M*f),T=(m*h+p*g)*u;o.x=t+T,o.v=u*M*(p*h-m*g)-d*i*T}let b=Math.max(1,Math.abs(t)),E=Math.abs(o.x-t)<5e-4*b&&Math.abs(o.v)<.005*b;return E&&(o.x=t,o.v=0),!E}var Va={amount:3.55,stack:3,select:.45,selectReach:1.6,selectSpread:1.2,selectLeave:.5,reach:1.65,spread:3,hold:.2,riseSpeed:60,fadeSpeed:5.5,spreadSpeed:5,cover:.9,coverUntil:.1,coverFadeSpeed:10,halo:.35},ge={line:1,band:.7,depth:.58,fall:1,soft:1,gain:1.8,dim:.65,under:.08,underFull:.24,reach:.55,reachMin:24,reachMax:96,near:.25,mid:.35,far:.4,bounce:.6,tint:1,fade:600},Dr={...Va,reach:.7,spread:.7,riseSpeed:24,coverUntil:.5},bi={hold:.05,riseSpeed:90,fadeSpeed:11,spreadSpeed:10},Ms={...Va,stack:3.5,hold:.5},Ji={...Dr,stack:Ms.stack,hold:Ms.hold},Jt={on:!0,strength:.3,strengthDark:.16,press:1,size:.9,sizeMin:36,sizeMax:180,rise:.24,riseBounce:.2,fade:.42},Nt={press:{omega:16,zeta:.6},hoverX:{omega:17,zeta:.42},hoverY:{omega:12,zeta:.34},dropletOut:{omega:5,zeta:.72},dropletIn:{omega:13,zeta:.7},budBody:{omega:9,zeta:.6},budOut:{omega:10.8,zeta:.75},budIn:{omega:31.46,zeta:1},slide:{omega:14,zeta:.75},drag:{omega:40,zeta:.999}},Xe={on:!0,smallUntil:72,smallReach:4,smallReachPerPx:.15,reach:3,reachPerPx:.04,reachMax:10,resistance:.55,follow:.18,followPerPx:5e-4,release:.5,releaseBounce:.42,stretch:.5,stretchPerSpeed:7e-5,stretchPerDrift:5e-5,smallStretchMax:.2,stretchMax:.12,driftIn:12,driftOut:10},so={on:!0,reach:1.2,reachMin:2,reachMax:6,light:.07,lightFade:1};function Nr(o){return so.on?Math.min(Math.max(so.reach*o,so.reachMin),Math.max(so.reachMin,so.reachMax)):0}var Qn={wait:.117,lead:.05,stagger:.02,from:.5,seed:.35,grown:.55,grownStep:.05,overshoot:.06,softness:.26},Gr=new WeakSet;var Ss=`[data-glass-tempo=quick]{--glass-swap-time:.25s;--glass-swap-ease:cubic-bezier(0.23,1,0.32,1);--glass-letter-time:.25s;--glass-letter-ease:cubic-bezier(0.23,1,0.32,1)}
[data-glass-tempo=default]{--glass-swap-time:.38s;--glass-swap-ease:cubic-bezier(.2,.8,.2,1);--glass-letter-time:.4s;--glass-letter-ease:ease-out}`;function hr(o,t,i=.55){return t>0?Math.sign(o)*t*(1-1/(Math.abs(o)*i/t+1)):0}var de=(o,t,i)=>o+(t-o)*i,_=(o,t=0,i=1)=>Math.max(t,Math.min(i,o)),Jn=(o,t,i)=>{let d=_((i-o)/(t-o));return d*d*(3-2*d)},ea=(o,t,i)=>[de(o[0],t[0],i),de(o[1],t[1],i),de(o[2],t[2],i)],mr=o=>`rgb(${Math.round(o[0]*255)} ${Math.round(o[1]*255)} ${Math.round(o[2]*255)})`,xi=o=>!!o&&o!=="transparent"&&!/rgba\(.*,\s*0\)$/.test(o)&&!/\/\s*0\)$/.test(o);function wa(o){for(let t=o;t;t=t.parentElement){let i=getComputedStyle(t).backgroundColor;if(xi(i))return i}return getComputedStyle(document.documentElement).colorScheme.includes("dark")?"black":"white"}var va=120,Es=["uDrops[0]","uDrops[1]","uDrops[2]","uDrops[3]"],yi=`#version 300 es
in vec2 a;
void main() { gl_Position = vec4(a, 0.0, 1.0); }
`,wi=`#version 300 es
precision highp float;
uniform sampler2D uWas, uNext;
uniform vec4 uMix;
out vec4 o;
void main() {
  vec2 st = gl_FragCoord.xy / vec2(textureSize(uNext, 0)) + uMix.xy;
  o = mix(textureLod(uWas, st, 0.0), texelFetch(uNext, ivec2(gl_FragCoord.xy), 0), uMix.z);
}
`,vi=`#version 300 es
precision highp float;
uniform vec2 uSize, uCenter, uHalf, uLightDir, uRoom;
uniform vec2 uAt;
uniform float uUnit, uDevicePx, uRadius, uBevel, uBodyX, uBand, uFieldRadius;
uniform vec4 uCorners, uFieldCorners;
#ifdef DROPS
uniform vec3 uDrop;
uniform vec4 uDrops[4];
uniform float uDropCount;
#endif
uniform float uNever;
uniform vec4 uBlob;
uniform vec2 uBlobShape, uBlobNeck, uBlobFade;
uniform vec4 uBlobLine;
uniform float uRim, uCaustic, uInner, uTopRefl, uTopBase, uRimWidth, uFresnel;
uniform float uShadow, uShadowSoft, uShadowOffset, uShadowFlush;
uniform float uLightMix, uEdgeClear;
uniform vec3 uSurface, uColor, uBorder;
uniform float uBorderWidth, uBorderAlpha;
uniform vec4 uOutline;
uniform float uOutlineWidth;
uniform sampler2D uBack, uFront;
uniform float uTextured, uRefract, uMag, uDisp, uBlurCenter, uBlurEdge, uBlurShift, uFrost, uFrostBlur, uFrostMix;
uniform float uFrostEdge, uSaturation, uBendCurve, uEdgeBand;
#ifdef BEND
uniform vec2 uRadial;
uniform vec4 uBezel;
#else
const vec2 uRadial = vec2(0.0);
const vec4 uBezel = vec4(0.0);
#endif
uniform float uBezelShine;
#ifdef FACE
#ifdef TAB
uniform vec4 uTab;
#else
const vec4 uTab = vec4(0.0, 0.0, 1.0, 0.0);
#endif
uniform vec4 uFace, uFaceBend, uFaceLight, uFaceCast;
uniform float uFaceAim;
uniform vec3 uFaceMore;
uniform vec4 uFaceTint;
uniform vec2 uFaceMade;
uniform vec4 uFrame;
uniform vec2 uFrameOn;
uniform vec3 uKept;
uniform highp sampler2DArray uKeptPic;
#endif
uniform vec4 uGlow;
uniform vec2 uGlowHalo;
uniform float uGlowBlob;
uniform vec4 uLight;
uniform vec4 uBlobMat;
uniform vec4 uBlobLook;
uniform sampler2D uFrostPic;
#ifdef PASS
uniform vec4 uFrostPass;
#else
const vec4 uFrostPass = vec4(0.0);
#endif
uniform float uBackSkip;
uniform float uCssPx;
uniform sampler2D uAround;
uniform vec4 uAroundBox;
uniform float uAroundScale, uReach;
uniform vec4 uMirror, uSeen;
uniform vec2 uBounce;
uniform float uFall, uSoft;
uniform vec2 uUnder;
uniform float uNearCount;
uniform vec4 uNear[4], uNearShape[4], uNearTint[4], uNearLine[4], uNearLook[4], uNearShade[4], uNearMirror[4], uNearGlow[4], uNearLight[4];
uniform vec2 uNearPair[4];
uniform float uNearFade;
out vec4 outColor;

vec2 toUv(vec2 d) {
  vec2 q = d * uUnit;
  return clamp(vec2(q.x / uSize.x, 1.0 - q.y / uSize.y), vec2(0.0005), vec2(0.9995));
}
vec3 backdrop(vec2 st, float lod) {
  vec4 c = textureLod(uBack, st, max(lod - uBackSkip, 0.0));
  return c.rgb + (1.0 - c.a) * uSurface;
}
vec3 around(vec2 d, float spread) {
  vec2 st = clamp((d - uAroundBox.xy) / uAroundBox.zw, vec2(0.002), vec2(0.998));
  vec4 c = textureLod(uAround, vec2(st.x, 1.0 - st.y), log2(max(spread * uAroundScale, 1.0)));
  return c.rgb + (1.0 - c.a) * uSurface;
}
#ifdef FACE
float tabProfile(float within, float band) {
  float t = clamp(within / max(band, 1e-4), 0.0, 1.0);
  return 1.0 - sqrt(t * (2.0 - t));
}
float faceCover(float d, float px) {
  return 1.0 - smoothstep(-0.8 * px, 0.8 * px, d);
}
float faceLine(float d, float width, float px) {
  float line = 7.0 * (faceCover(d - width * 0.173, px) + faceCover(d - width * 0.827, px)) + 16.0 * faceCover(d - width * 0.5, px);
  return max(line / 30.0 - faceCover(d, px), 0.0);
}
float faceEdge(float x) {
  float a = abs(x) * 0.70710678;
  float t = 1.0 + a * (0.278393 + a * (0.230389 + a * (0.000972 + a * 0.078108)));
  float t2 = t * t;
  return 0.5 * (1.0 + sign(x) * (1.0 - 1.0 / (t2 * t2)));
}
float faceLuma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec3 faceFinish(vec3 seen, vec2 n, float d, float px, vec2 light, float follow) {
  if (d <= -18.0 || follow < 0.0) return seen;
  float depth = max(-d, 0.0);
  vec2 from = normalize(mix(vec2(0.0, -1.0), uLightDir, follow) + vec2(1e-4, 0.0));
  float facing = follow > 0.0 ? dot(n, from) : -n.y;
  float flank = 1.0 - abs(facing);
  float bump = depth < 7.0 ? smoothstep(0.0, 7.0, depth) : 1.0 - smoothstep(7.0, 18.0, depth);
  seen *= 1.0 - 0.019 * (max(facing, 0.0) * bump + flank * (1.0 - smoothstep(5.0, 17.0, depth)));
  float shine = abs(facing * facing * facing);
  shine *= mix(1.0, facing > 0.0 ? 2.8 : 0.6, follow);
  seen += (1.0 - seen) * light.y * shine * max(1.0 - depth / 6.0, 0.0);
  return min(seen + light.x * shine * faceLine(-d, 1.02, px) / max(faceCover(d, px), 1e-4), vec3(1.0));
}
float faceHairline(vec3 page, vec2 n, float d, float px, vec2 dark) {
  return faceLine(d, 0.85, px) * min(dark.x * mix(dark.y, 1.0, 1.0 - abs(n.y)) / max(faceLuma(page), 0.35), 0.9);
}
vec3 tabField(vec2 p, vec2 h) {
  float r = min(h.x, h.y);
  vec2 v = p - clamp(p, r - h, h - r);
  float l = length(v);
  return vec3(l > 1e-4 ? v / l : vec2(0.0, -1.0), l - r);
}
vec2 tabUv(vec2 p) {
  return toUv(uCenter + vec2(uBodyX, 0.0) + p * uCssPx * uFaceCast.w);
}
vec3 tabSeen(vec2 p, vec2 h) {
  vec3 f = tabField(p, h);
  if (f.z >= 0.0) return backdrop(tabUv(p), 0.0);
  float within = -f.z;
  float size = 2.0 * min(h.x, h.y);
  float inner = min(60.0, 0.15 * size) * uTab.x * tabProfile(within, min(0.1 * size, 20.0) * uTab.x);
  float below = 9.0 * uTab.y * tabProfile(within + inner, 36.0);
  vec3 ground = backdrop(tabUv(p + f.xy * (below * uTab.x - inner)), 0.0);
  float material = 0.2 * size * uTab.x * tabProfile(within, 0.16 * size);
  float content = 17.5 * uTab.x * tabProfile(within + material, 11.2);
  vec4 label = textureLod(uFront, tabUv((p - f.xy * (material + content)) / max(uTab.z, 1e-3)), 0.0);
  label.rgb = min(label.rgb + label.a * uTab.w * 0.62 * max(ground - 0.06, 0.0), vec3(label.a));
  return label.rgb + ground * (1.0 - label.a);
}
vec3 tabLens(vec2 p) {
  vec2 h = uHalf / (uCssPx * uFaceCast.w);
  float px = uDevicePx / (uCssPx * uFaceCast.w);
  vec3 f = tabField(p, h);
  vec2 n = f.xy;
  float depth = max(-f.z, 0.0);
  vec3 seen = tabSeen(p, h);
  if (depth < 14.0) {
    vec2 way = mat2(-0.258819, 0.965926, 0.965926, 0.258819) * n * (2.0 * min(h.x, h.y) * uTab.x / 57.0);
    vec3 w1 = tabSeen(p + way, h);
    vec3 c1 = tabSeen(p - way, h);
    vec3 w2 = tabSeen(p + 2.0 * way, h);
    vec3 c2 = tabSeen(p - 2.0 * way, h);
    vec3 w3 = tabSeen(p + 3.0 * way, h);
    vec3 c3 = tabSeen(p - 3.0 * way, h);
    vec3 parted = vec3(
      (w1.r + 2.0 * w2.r + 3.0 * w3.r) / 6.0,
      (3.0 * seen.g + 2.0 * (w1.g + c1.g) + w2.g + c2.g) / 9.0,
      (c1.b + 2.0 * c2.b + 3.0 * c3.b) / 6.0);
    seen = mix(seen, parted, (1.0 - depth / 14.0) * smoothstep(0.0, px, depth) * uTab.x);
  }
  return seen;
}
vec4 tabFace(vec2 p) {
  vec2 h = uHalf / uCssPx;
  float px = uDevicePx / uCssPx;
  vec3 f = tabField(p, h);
  vec2 n = f.xy;
  float d = f.z;
  float cover = faceCover(d, px);
  float dark = 0.0;
  if (cover < 1.0) {
    float sigma = mix(1.0, 3.0, uTab.x);
    float drop = tabField(p - vec2(0.0, 8.0), h).z;
    dark = 0.1 * uTab.x * (faceEdge((drop + 4.0) / sigma) - faceEdge(drop / sigma));
    dark += min((1.45 + 0.6 * abs(n.y)) * faceHairline(backdrop(toUv(uCenter + vec2(uBodyX, 0.0) + p * uCssPx), 0.0), n, d, px, uFaceLight.zw), 0.95) * uTab.x * (1.0 - dark);
  }
  if (cover <= 0.0) return vec4(0.0, 0.0, 0.0, dark);
  vec3 seen = tabLens(p / uFaceCast.w);
  float depth = max(-d, 0.0);
  float weight = uTab.x * (1.0 - smoothstep(0.16, 0.4, depth / min(h.x, h.y)));
  if (weight > 0.0) {
    vec3 lit = faceFinish(seen, n, d, px, uFaceLight.xy, uFaceAim);
    lit *= 1.0 - min(faceLine(-d, px * 0.9, px) / max(cover, 1e-4), 1.0) * mix(0.16, 0.07 * (1.0 - abs(n.y)), uTab.w);
    seen = mix(seen, lit, weight);
  }
  return vec4(seen * cover, cover + dark * (1.0 - cover));
}
#endif
vec3 frosted(vec2 p, float sigma) {
  float lod = max(log2(sigma * 0.8 * uUnit) - 0.5, 0.0);
  vec3 sum = vec3(0.0);
  float total = 0.0;
  for (int i = 0; i < 32; i++) {
    float f = float(i) + 0.5;
    float r = sqrt(f / 32.0) * 2.5 * sigma;
    float a = f * 2.39996323;
    float w = exp(-0.5 * r * r / (sigma * sigma));
    sum += backdrop(toUv(p + r * vec2(cos(a), sin(a))), lod) * w;
    total += w;
  }
  return sum / total;
}
vec3 bent(vec2 p, vec2 bend, float split, float lod) {
  return vec3(
    backdrop(toUv(p + bend * (1.0 + split)), lod).r,
    backdrop(toUv(p + bend), lod).g,
    backdrop(toUv(p + bend * (1.0 - split)), lod).b);
}
float roundRect(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
#ifdef FACE
vec2 squircleTurn(float s, float psi) {
  float from = 1.5707963 - 0.7853982 * s;
  if (s < 1e-3 || psi <= from) return vec2(1.0, 0.0);
  float span = 1.5707963 + atan(s) - from;
  float root = sqrt(1.0 + s * s);
  float m1 = s * root * span;
  float k1 = s * s * (-0.76417 + s * (0.00658 + s * (1.63745 - 0.77474 * s)));
  float k2 = s * s * (0.29963 + s * (-0.15395 + s * (0.60184 + 0.57503 * s)));
  float u = clamp((psi - from) / span, 0.0, 1.0);
  float v = 1.0 - u;
  float bump = u * u * v * v;
  float bumps = 2.0 * u * v * v - 2.0 * u * u * v;
  float at = 1.0 + u * u * ((3.0 - 2.0 * u) * (root - 1.0) + (u - 1.0) * m1) + k1 * bump + k2 * bump * u;
  float slope = u * (6.0 * v * (root - 1.0) + (3.0 * u - 2.0) * m1) + k1 * bumps + k2 * (bumps * u + bump);
  return vec2(at, slope / span);
}
float squircle(vec2 p, vec2 b, float r, float much) {
  r = min(r, min(b.x, b.y));
  vec2 q = abs(p) - b + r;
  float edge = max(q.x, q.y) - r;
  if (r < 1e-3) return edge;
  vec2 s = clamp(b / r - 1.0, 0.0, 0.8125 * much);
  float span = length(q);
  if (span < 1e-4 || q.y < -s.y * q.x || q.x < -s.x * q.y) return edge;
  float phi = atan(q.y, q.x);
  bool top = phi > 0.7853982;
  vec2 turn = squircleTurn(top ? s.x : s.y, top ? phi : 1.5707963 - phi);
  float slope = turn.y / turn.x;
  return max((span - r * turn.x) * inversesqrt(1.0 + slope * slope), edge);
}
#endif
float bodyRect(vec2 p, vec4 r) {
#ifdef FACE
  if (uFaceMade.y > 0.0) return squircle(p, uHalf, p.x < 0.0 ? (p.y < 0.0 ? r.x : r.w) : (p.y < 0.0 ? r.y : r.z), uFaceMade.y);
#endif
  return roundRect(p, uHalf, p.x < 0.0 ? (p.y < 0.0 ? r.x : r.w) : (p.y < 0.0 ? r.y : r.z));
}
float melt(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (a - b) / k, 0.0, 1.0);
  return mix(a, b, h) - k * h * (1.0 - h);
}
float bodyShape(vec2 p) {
  float body = bodyRect(p - vec2(uBodyX, 0.0), uCorners);
#ifdef DROPS
  if (uDrop.y > 0.0) {
    float d = length(p - vec2(uDrop.x, 0.0)) - uDrop.y;
    float k = max(uDrop.z, 1e-3);
    float h = clamp(0.5 + 0.5 * (d - body) / k, 0.0, 1.0);
    body = mix(d, body, h) - k * h * (1.0 - h);
  }
  for (int i = 0; i < 4; i++) {
    if (float(i) >= uDropCount) break;
    body = melt(length(p - uDrops[i].xy) - uDrops[i].z, body, max(uDrops[i].w, 1e-3));
  }
#endif
  return body;
}
float blobRect(vec2 p) {
#ifdef FACE
  if (uFrameOn.y > 0.0) return squircle(p - uBlob.xy, uBlob.zw, uBlobShape.x, 1.0);
#endif
  return roundRect(p - uBlob.xy, uBlob.zw, uBlobShape.x);
}
float blobSoft(vec2 p) {
  float k = uBlobShape.y;
  if (uBlobNeck.y > 0.0) {
    float n = (p.x - uBlobNeck.x) / uBlobNeck.y;
    k *= exp(0.2 - sqrt(n * n + 0.04));
  }
  if (uBlobFade.x > 0.0) {
    float back = smoothstep(-uHalf.y, -uHalf.y + 2.0 * uHalf.y * max(uBlobFade.y, 0.01), p.y * sign(uBlob.y));
    k *= mix(1.0, back, uBlobFade.x);
  }
  return max(k, 1e-3);
}
float selfShape(vec2 p) {
  float s = bodyShape(p);
#ifdef BLOB
  if (uBlobShape.y <= 0.0) return s;
  return melt(blobRect(p), s, blobSoft(p));
#else
  return s;
#endif
}
float nearBox(int i, vec2 p) {
  return roundRect(p - uNear[i].xy, uNear[i].zw, uNearShape[i].x);
}
float shape(vec2 p) {
  float s = selfShape(p);
#if defined(NEAR) || defined(BLOB)
  for (int i = 0; i < 4; i++) {
    if (float(i) >= uNearCount) break;
    s = melt(nearBox(i, p), s, max(uNearShape[i].z, 1e-3));
  }
#else
  if (uNever > 0.0) s = min(s, length(p) - uNever);
#endif
  return s;
}
float caster(vec2 p) {
  return uBlobShape.y > 0.0 && uBlobLine.z > 0.5 ? bodyShape(p) : shape(p);
}
float field(vec2 p) {
  float f = bodyRect(p - vec2(uBodyX, 0.0), uFieldCorners);
#ifdef BLOB
  if (uBlobShape.y > 0.0) f = melt(blobRect(p), f, blobSoft(p));
#endif
#ifdef NEAR
  for (int i = 0; i < 4; i++) {
    if (float(i) >= uNearCount) break;
    f = melt(roundRect(p - uNear[i].xy, uNear[i].zw, uNearShape[i].y), f, max(uNearShape[i].z, 1e-3));
  }
#endif
  return f;
}
float dim(float k) { return pow(clamp(k, 0.0, 1.0), 1.0 / 2.2); }
vec3 dim(vec3 k) { return pow(clamp(k, 0.0, 1.0), vec3(1.0 / 2.2)); }
float height(vec2 p, float bevel) {
  float t = pow(clamp(-shape(p) / bevel, 0.0, 1.0), 1.0 / 1.4);
  return sqrt(1.0 - (1.0 - t) * (1.0 - t));
}
float radialRatio(float d) {
  return clamp(1.0 - abs(d) / (min(uHalf.x, uHalf.y) * uEdgeBand / 0.35), 0.0, 1.0);
}
vec2 radialBend(vec2 q, float d) {
  vec2 c = q - vec2(uBodyX, 0.0);
  float k = pow(radialRatio(d), uBendCurve) * smoothstep(1.5 * uCssPx, -0.5 * uCssPx, d);
  return -c / max(length(c), 1e-4) * k * uRadial;
}
vec3 frostedRadial(vec2 q, float dq, float sigma) {
  float lod = max(log2(sigma * 0.8 * uUnit) - 0.5, 0.0);
  vec3 sum = vec3(0.0);
  float total = 0.0;
  for (int i = 0; i < 32; i++) {
    float f = float(i) + 0.5;
    float r = sqrt(f / 32.0) * 2.5 * sigma;
    float a = f * 2.39996323;
    vec2 t = q + r * vec2(cos(a), sin(a));
    float dt = shape(t);
    float w = exp(-0.5 * r * r / (sigma * sigma)) * step(dt, 0.0);
    sum += backdrop(toUv(uCenter + t + radialBend(t, dt)), lod) * w;
    total += w;
  }
  return total > 1e-4 ? sum / total : backdrop(toUv(uCenter + q + radialBend(q, dq)), lod);
}
float frostDeep(float d) {
  if (uFrostPass.x < 1.5) return 0.0;
  float band = 4.0 * uFrostPass.y * uDevicePx;
  return 1.0 - smoothstep(-band, -0.5 * band, d);
}
vec3 frostPicture() {
  return texture(uFrostPic, (gl_FragCoord.xy - uAt) * uFrostPass.zw).rgb;
}

#ifdef FACE
vec4 spelled(float x) {
  highp uint bits = floatBitsToUint(x);
  return vec4(uvec4(bits, bits >> 8, bits >> 16, bits >> 24) & 255u) / 255.0;
}
float kept(int colour) {
  highp uvec4 b = uvec4(texelFetch(uKeptPic, ivec3(ivec2(gl_FragCoord.xy - uAt - uKept.yz), colour), 0) * 255.0 + 0.5);
  return uintBitsToFloat(b.x | b.y << 8 | b.z << 16 | b.w << 24);
}
vec3 faceFrost(vec2 p, float sigma) {
  float lod = max(log2(sigma * 0.8 * uUnit) - 0.5, 0.0);
  vec3 sum = vec3(0.0);
  float total = 0.0;
  for (int i = 0; i < 32; i++) {
    float f = float(i) + 0.5;
    float r = sqrt(f / 32.0) * 2.5 * sigma;
    float a = f * 2.39996323;
    float w = exp(-0.5 * r * r / (sigma * sigma));
    sum += pow(max(backdrop(toUv(p + r * vec2(cos(a), sin(a))), lod), vec3(0.0)), vec3(uFaceBend.w)) * w;
    total += w;
  }
  return pow(sum / total, vec3(1.0 / uFaceBend.w));
}
vec3 faceGlass(vec3 frost, vec2 local, vec2 n, float d) {
  float px = uDevicePx / uCssPx;
  float dist = d / uCssPx;
  float within = max(-dist, 0.0);
  float halfMin = min(uHalf.x, uHalf.y) / uCssPx;
  float luma = faceLuma(frost);
  float most = max(max(frost.r, frost.g), frost.b);
  float chroma = most - min(min(frost.r, frost.g), frost.b);
  float saturation = uFace.w * (1.0 - 0.38 * smoothstep(0.12, 0.72, chroma));
  vec3 seen = uFace.x > 0.0 ? clamp(vec3(uFace.x + luma * (uFace.y - uFace.z * luma)) + (frost - luma) * saturation, 0.0, 1.0) : frost;
  if (within < 1.0 && uFace.x > 0.0) {
    float outer = max(16.0, halfMin * 0.5) * tabProfile(within, max(16.0, halfMin * 0.4));
    seen = mix(seen, faceFrost(uCenter + local + n * outer * uCssPx, uFaceMore.y), 0.6 * (1.0 - within));
  }
  if (uFaceTint.a > 0.0) seen = mix(seen, clamp(uFaceTint.rgb * (0.75 + 0.5 * faceLuma(seen)), 0.0, 1.0), uFaceTint.a);
  vec3 lit = faceFinish(seen, n, dist, px, uFaceLight.xy, uFaceAim);
  bool crisp = uFaceMore.y <= 0.0;
  float reach = min(crisp ? 5.0 : 12.0, 0.6 * halfMin);
  if (within < reach && uFaceAim >= 0.0) {
    float wash = 1.0 - within / reach;
    vec2 edge = uCenter + local - n * d;
    vec2 ray = n * 60.0 * uCssPx;
    float soft = uFaceMore.y * 1.6;
    vec3 nearby;
    if (crisp) {
      vec2 side = vec2(-ray.y, ray.x) * 0.1;
      nearby = 0.24 * around(edge + ray * 0.24 - side, 0.0) + 0.22 * around(edge + ray * 0.4 + side, 0.0) + 0.2 * around(edge + ray * 0.57, 0.0) + 0.18 * around(edge + ray * 0.76 - side, 0.0) + 0.16 * around(edge + ray * 0.98 + side, 0.0);
    } else {
      vec3 far = around(edge + ray, soft);
      nearby = max(0.42 * around(edge + ray * 0.33, soft) + 0.34 * around(edge + ray * 0.66, soft) + 0.24 * far, 0.62 * far);
    }
    float hue = max(max(nearby.r, nearby.g), nearby.b) - min(min(nearby.r, nearby.g), nearby.b);
    if (hue > 0.008) {
      vec3 delta = max(nearby - around(edge, soft), vec3(0.0));
      float peak = max(max(delta.r, delta.g), delta.b);
      if (peak > 0.0) {
        float bevel = faceLine(-dist, 1.2, px) / max(faceCover(dist, px), 1e-4);
        vec2 off = (local - n * d - vec2(uBodyX, 0.0)) / uHalf;
        float glint = 1.0 - smoothstep(0.0, 0.75, abs(dot(off, vec2(-n.y, n.x))));
        lit += (1.0 - lit) * delta * (crisp ? 0.55 : inversesqrt(0.05 + peak)) * smoothstep(0.008, 0.075, hue) * (0.3 * wash * wash + (0.66 + 0.2 * glint) * bevel);
      }
    }
  }
  return lit;
}
#endif
void main() {
  bool pre = uFrostPass.x > 0.5 && uFrostPass.x < 1.5;
  vec2 fc = gl_FragCoord.xy - uAt;
  if (pre) fc *= uFrostPass.y;
  float frostReach = pre ? 1.0 + 2.0 * uFrostPass.y * uDevicePx : 1.0;
  vec2 px = vec2(fc.x, uSize.y - fc.y);
  vec2 local = px / uUnit - uCenter;
  float dist = shape(local);
#ifdef FACE
  bool faced = uFaceBend.x > 0.0;
  bool blends = faced && uFaceMore.x < 1.0;
  if (faced && uTab.x > 0.0) {
    outColor = pre ? vec4(0.0) : tabFace((local - vec2(uBodyX, 0.0)) / uCssPx);
    return;
  }
#endif

  float side = -1.0;
  float share = 1.0;
  float mine = dist;
  float nearTotal = 1.0;
  float nearT[4] = float[4](0.0, 0.0, 0.0, 0.0);
  float nearD[4] = float[4](0.0, 0.0, 0.0, 0.0);
  float scale = 1.0;
  float bevel = uBevel;
  float refract = uRefract;
  float blurShift = uBlurShift;
  float shadowAmount = uShadow;
  float shadowSoft = uShadowSoft;
  float shadowOffset = uShadowOffset;
  float ny = local.y / uHalf.y;
  float nx = (local.x - uBodyX) / uHalf.x;
  float ly = local.y;
  vec2 lightDir = uLightDir;
  vec3 lineColor = uBorder;
  float lineAlpha = step(1e-4, uBorderWidth) * uBorderAlpha;
  float lineWidth = uBorderWidth;
  vec3 mirrorShape = vec3(uMirror.z, uReach, uSoft);
  float glowNear = 0.0;
  float lightNear = 0.0;
  float ownLight = 1.0;
  if (uNearCount > 0.0) {
    mine = selfShape(local);
    float nearest = 1e9;
    float sumScale = 1.0;
    float sumBevel = uBevel;
    float sumRefract = uRefract;
    vec3 sumShadow = vec3(uShadow, uShadowSoft, uShadowOffset);
    vec3 sumPlace = vec3(ny, nx, ly);
    vec2 sumDir = uLightDir;
    vec3 sumLine = uBorder * lineAlpha;
    float sumAlpha = lineAlpha;
    float sumWidth = uBorderWidth * lineAlpha;
    vec3 sumMirror = mirrorShape;
    float apartAll = 0.0;
    float glowJoined = 0.0;
    float lightJoined = 0.0;
    for (int i = 0; i < 4; i++) {
      if (float(i) >= uNearCount) break;
      float d = nearBox(i, local);
      nearD[i] = d;
      nearest = min(nearest, d);
      float t = clamp(0.5 + (mine - d) / max(uNearShape[i].z, 1e-3), 0.0, 1.0);
      nearT[i] = t;
      float r = t / max(1.0 - t, 1e-4);
      nearTotal += r;
      vec4 n = uNear[i];
      sumScale += r * uNearShade[i].w;
      sumBevel += r * uNearShape[i].w;
      sumRefract += r * uNearLook[i].x;
      sumShadow += r * uNearShade[i].xyz;
      sumPlace += r * vec3((local.y - n.y) / n.w, (local.x - n.x) / n.z, local.y - n.y);
      sumDir += r * vec2(cos(uNearLook[i].w), sin(uNearLook[i].w));
      float a = uNearLine[i].w;
      sumLine += r * a * uNearLine[i].rgb;
      sumAlpha += r * a;
      sumWidth += r * a * uNearLook[i].z;
      sumMirror += r * uNearMirror[i].xyz;
      float join = uNearPair[i].y * exp(-max(d - mine, 0.0) / max(uHalf.y * uNearFade, 0.5));
      float apart = r * (1.0 - join);
      apartAll += apart;
      vec2 gd = (local - uNearGlow[i].xy) / max(uNearGlow[i].z, 1.0);
      float glow = uNearGlow[i].w * exp(-dot(gd, gd));
      float light = uNearLight[i].w * max(1.0 - length(local - uNearLight[i].xy) / max(uNearLight[i].z, 1e-3), 0.0);
      glowNear += apart * glow;
      lightNear += apart * light;
      glowJoined += join * glow;
      lightJoined += join * light;
    }
    side = mine - nearest;
    share = clamp(0.5 - side / (4.0 * uDevicePx), 0.0, 1.0);
    scale = sumScale / nearTotal;
    bevel = sumBevel / nearTotal;
    refract = sumRefract / nearTotal;
    blurShift = uBlurShift + log2(max(scale, 1e-3));
    shadowAmount = sumShadow.x / nearTotal;
    shadowSoft = sumShadow.y / nearTotal;
    shadowOffset = sumShadow.z / nearTotal;
    ny = sumPlace.x / nearTotal;
    nx = sumPlace.y / nearTotal;
    ly = sumPlace.z / nearTotal;
    if (dot(sumDir, sumDir) > 1e-6) lightDir = normalize(sumDir);
    lineAlpha = sumAlpha / nearTotal;
    if (sumAlpha > 1e-4) {
      lineColor = sumLine / sumAlpha;
      lineWidth = sumWidth / sumAlpha;
    }
    mirrorShape = sumMirror / nearTotal;
    glowNear = glowNear / nearTotal + glowJoined;
    lightNear = lightNear / nearTotal + lightJoined;
    ownLight = 1.0 - apartAll / nearTotal;
  }

  float aa = max(fwidth(dist), 1e-4);
#ifdef FACE
  if (faced && !blends) aa = 0.8 * uDevicePx;
#endif
  float mask = 1.0 - smoothstep(-aa, aa, dist);
  float cover = 1.0;
#ifdef NEAR
  if (uNearCount > 0.0) {
    float fade = 4.0 * uCssPx;
    for (int i = 0; i < 4; i++) {
      if (float(i) >= uNearCount) break;
      float s = mine - nearD[i];
      if (uNearPair[i].x > 0.5) cover *= step(s, fade + 2.0 * uDevicePx);
      else cover *= smoothstep(fade, -fade, s);
    }
  }
#else
  if (uNever > 0.0) cover *= uNever;
#endif
  bool bare = !pre && mask * cover < 1.0;

  float border = min(min(px.x - uRoom.x, px.y - uRoom.y), min(uSize.x - px.x - uRoom.x, uSize.y - px.y));
  float stacked = 0.0;
#ifdef NEAR
  if (bare && uNearCount > 0.0) {
    for (int i = 0; i < 4; i++) {
      if (float(i) >= uNearCount) break;
      vec4 n = uNear[i];
      float gapX = abs(n.x - uBodyX) - uHalf.x - n.z;
      float gapY = abs(n.y) - uHalf.y - n.w;
      stacked = max(stacked, smoothstep(0.0, 1.0, (gapY - gapX) / max(min(uHalf.y, n.w), 1e-3)));
    }
  }
#endif
  float sh = 0.0;
  bool shaded = bare && (uShadow > 0.0 || uNearCount > 0.0);
#ifdef FACE
  if (faced && !blends) shaded = false;
#endif
  if (shaded) {
    float vFade = smoothstep(-0.1, 0.9, ny) * 0.92 + 0.08;
    float outside = mix(smoothstep(-4.0 * scale, 14.0 * scale, dist), 1.0, uShadowFlush);
    float near = 1.0 - smoothstep(-6.0 * scale, shadowSoft, caster(local - vec2(0.0, shadowOffset)));
    float far = 1.0 - smoothstep(-10.0 * scale, shadowSoft * 1.5, caster(local - vec2(0.0, shadowOffset * 1.6)));
    sh = clamp((near + far) * shadowAmount * vFade * outside, 0.0, 0.85) * smoothstep(0.0, 14.0, border);
    if (stacked > 0.0) {
      bool alone = uBlobShape.y > 0.0 && uBlobLine.z > 0.5;
      vec2 nearAt = local - vec2(0.0, uShadowOffset);
      vec2 farAt = local - vec2(0.0, uShadowOffset * 1.6);
      float ownNear = 1.0 - smoothstep(-6.0, uShadowSoft, alone ? bodyShape(nearAt) : selfShape(nearAt));
      float ownFar = 1.0 - smoothstep(-10.0, uShadowSoft * 1.5, alone ? bodyShape(farAt) : selfShape(farAt));
      float ownFade = smoothstep(-0.1, 0.9, local.y / uHalf.y) * 0.92 + 0.08;
      float ownOutside = mix(smoothstep(-4.0, 14.0, mine), 1.0, uShadowFlush);
      float own = clamp((ownNear + ownFar) * uShadow * ownFade * ownOutside, 0.0, 0.85) * smoothstep(0.0, 14.0, border);
      sh = mix(sh, own, stacked);
    }
  }
  vec4 outsideCol = vec4(0.0, 0.0, 0.0, 1.0 - dim(1.0 - sh));
#ifdef FACE
  if (faced && bare) {
    float shade = uFaceCast.z * (1.0 - faceEdge(caster(local - vec2(0.0, uFaceCast.x * uCssPx)) / (uFaceCast.y * uCssPx)));
    float d = dist / uCssPx;
    if (d < 2.5 && uFaceLight.z > 0.0) {
      float e = 0.5 * uCssPx;
      vec2 n = normalize(vec2(shape(local + vec2(e, 0.0)) - dist, shape(local + vec2(0.0, e)) - dist) + 1e-6);
      shade += (1.0 - shade) * faceHairline(backdrop(toUv(uCenter + local), 0.0), n, d, uDevicePx / uCssPx, uFaceLight.zw);
    }
    outsideCol = mix(outsideCol, vec4(0.0, 0.0, 0.0, shade), uFaceMore.x);
  }
  float frameHere = uFrameOn.y > 0.0 ? max(uFrameOn.x, uBlobShape.y > 0.0 ? smoothstep(-2.0, 8.0, bodyRect(local - vec2(uBodyX, 0.0), uCorners)) : 0.0) : 0.0;
  vec2 frameOut = vec2(0.0, -1.0);
#ifdef FRAME
  if (frameHere > 0.0 && dist > -18.0 * uCssPx && dist < 2.5 * uCssPx) {
    float e = 0.5 * uCssPx;
    frameOut = normalize(vec2(shape(local + vec2(e, 0.0)) - shape(local - vec2(e, 0.0)), shape(local + vec2(0.0, e)) - shape(local - vec2(0.0, e))) + 1e-6);
    float line = frameHere * faceHairline(backdrop(toUv(uCenter + local), 0.0), frameOut, dist / uCssPx, uDevicePx / uCssPx, uFrame.zw);
    outsideCol = vec4(0.0, 0.0, 0.0, line) + outsideCol * (1.0 - line);
  }
#endif
#endif

  float glowAt = 0.0;
  if (uGlow.w > 0.0) {
    vec2 gd = (local - uGlow.xy) / max(uGlow.z, 1.0);
    glowAt = uGlow.w * exp(-dot(gd, gd));
    if (uGlowHalo.x > 0.5) {
      float edgeDist = uGlowHalo.x > 1.5 ? roundRect(local - uBlob.xy, uBlob.zw, uBlobShape.x) : bodyRect(local - vec2(uBodyX, 0.0), uCorners);
      float halo = glowAt * uGlowHalo.y * exp(-max(edgeDist, 0.0) / 28.0) * smoothstep(0.0, 14.0, border);
      float pageL = max(dot(uSurface, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
      float pageMax = max(max(uSurface.r, uSurface.g), uSurface.b);
      float cover = clamp((pow(pageL, 1.0 / (1.0 + halo)) / pageL - 1.0) * pageMax / max(1.0 - pageMax, 1e-3), 0.0, 1.0);
      outsideCol = vec4(uSurface / max(pageMax, 1e-3) * cover, cover + outsideCol.a * (1.0 - cover));
    }
  }

  if (uNearCount > 0.0) {
    outsideCol *= stacked > 0.0 ? mix(share, 1.0, stacked) : share;
    if (cover <= 0.0 && !pre) {
      outColor = outsideCol * (1.0 - mask);
      return;
    }
  }
  if (mask <= 0.0 && !pre) {
    outColor = outsideCol;
    return;
  }

#ifdef FACE
  vec3 faceBody = vec3(0.0);
  float faceShare = blends ? uFaceMore.x * (uBlobShape.y > 0.0 ? 1.0 - smoothstep(-2.0, uFaceMore.z, bodyRect(local - vec2(uBodyX, 0.0), uCorners)) : 1.0) : 1.0;
  if (faced && faceShare > 0.0 && !(pre && blends)) {
    float e = 0.5 * uCssPx;
    vec2 n = normalize(vec2(shape(local + vec2(e, 0.0)) - shape(local - vec2(e, 0.0)), shape(local + vec2(0.0, e)) - shape(local - vec2(0.0, e))) + 1e-6);
    float halfMin = min(uHalf.x, uHalf.y);
    float pull = halfMin * uFaceBend.y * tabProfile(max(-dist, 0.0), clamp(uFaceBend.x * uCssPx, uCssPx, halfMin));
    float deep = pre || blends ? 0.0 : frostDeep(dist);
    vec3 frost = deep > 0.0 ? frostPicture() : vec3(0.0);
    if (uKept.x > 3.5) frost = vec3(kept(0), kept(1), kept(2));
    else if (deep < 1.0) {
      vec2 at = uCenter + local;
      vec3 here = uFaceMore.y > 0.0 ? faceFrost(at - n * pull, uFaceMore.y) : backdrop(toUv(at - n * pull), 0.0);
      float parted = uFaceMade.x * pull / max(halfMin * uFaceBend.y, 1e-3);
      if (parted > 0.001) {
        vec2 red = at - n * pull * (1.0 - parted);
        vec2 blue = at - n * pull * (1.0 + parted);
        here.r = uFaceMore.y > 0.0 ? faceFrost(red, uFaceMore.y).r : backdrop(toUv(red), 0.0).r;
        here.b = uFaceMore.y > 0.0 ? faceFrost(blue, uFaceMore.y).b : backdrop(toUv(blue), 0.0).b;
      }
      frost = mix(here, frost, deep);
    }
    if (pre) {
      outColor = vec4(frost, 1.0);
      return;
    }
    if (uKept.x > 0.5 && uKept.x < 3.5) {
      outColor = spelled(uKept.x < 1.5 ? frost.r : uKept.x < 2.5 ? frost.g : frost.b);
      return;
    }
    vec3 face = faceGlass(frost * (1.0 - uFaceBend.z), local, n, dist);
    faceBody = face;
    if (uFaceAim >= 0.0) {
      float glow = glowAt;
      if (uNearCount > 0.0) glow = glow * ownLight + glowNear;
      float faceL = max(faceLuma(face), 1e-4);
      face *= pow(faceL, 1.0 / (1.0 + glow)) / faceL;
      float white = uLight.w > 0.0 ? uLight.w * max(1.0 - length(local - uLight.xy) / max(uLight.z, 1e-3), 0.0) : 0.0;
      if (uNearCount > 0.0) white = white * ownLight + lightNear;
      face = mix(face, vec3(1.0), min(white, 1.0));
#ifdef LIT
      if (!blends) {
        outColor = mix(outsideCol, vec4(clamp(face, 0.0, 1.0), 1.0), mask * cover);
        return;
      }
      faceBody = face;
#else
      outColor = mix(outsideCol, vec4(clamp(face, 0.0, 1.0), 1.0), mask * cover);
      return;
#endif
    }
  }
#endif

#ifdef LIT
  float lit = 1.0;
  if (uBlobShape.y > 0.0) lit = 1.0 - smoothstep(-2.0, 8.0, bodyRect(local - vec2(uBodyX, 0.0), uCorners));
  float own = (1.0 - lit) * uBlobLine.z;
  float frostCover = mix(uFrost, uBlobMat.x, own);
  float frostBlur = mix(uFrostBlur, uBlobMat.y, own);
  float bendCurve = mix(uBendCurve, uBlobMat.z, own);
  float edgeBand = mix(uEdgeBand, uBlobMat.w, own);

  float e = 1.25 * scale;
  float h = height(local, bevel);
  vec2 grad = vec2(height(local + vec2(e, 0.0), bevel) - h, height(local + vec2(0.0, e), bevel) - h) / e;
  vec3 normal = normalize(vec3(-grad * 42.0 * scale, 1.0));
  float depth = clamp(1.0 - h, 0.0, 1.0);
  float edge = 1.0 - smoothstep(0.0, bevel * edgeBand, -dist);
  vec2 dir = normalize(vec2(shape(local + vec2(e, 0.0)) - dist, shape(local + vec2(0.0, e)) - dist) + 1e-6);

  vec3 glass;
#ifdef FACE
  if (faced && !blends) {
    glass = faceBody;
  } else if (uTab.x > 0.0) {
    glass = tabLens((local - vec2(uBodyX, 0.0)) / (uCssPx * uFaceCast.w));
  } else
#endif
  if (uTextured > 0.5 && uBezel.x > 0.0) {
    float fd = field(local);
    vec2 way = normalize(vec2(field(local + vec2(e, 0.0)) - fd, field(local + vec2(0.0, e)) - fd) + 1e-6);
    float x = clamp(-dist / uBezel.x, 0.0, 1.0);
    float pull = uBezel.y * (1.0 - sqrt((2.0 - x) * x));
    vec2 middle = uCenter + vec2(uBodyX, 0.0);
    vec2 base = middle + (local - vec2(uBodyX, 0.0)) / uBezel.z - way * pull;
    vec2 spread = way * pull * uBezel.w;
    bool split = dot(spread, spread) * uUnit * uUnit >= 0.04;
    if (frostBlur > 0.0 && dist < frostReach) {
      float deep = frostDeep(dist);
      vec3 frost = deep > 0.0 ? frostPicture() : vec3(0.0);
      if (deep < 1.0) {
        vec3 here = split
          ? vec3(frosted(base + spread * 0.7778, frostBlur).r, frosted(base, frostBlur).g, frosted(base - spread * 0.7778, frostBlur).b)
          : frosted(base, frostBlur);
        frost = mix(here, frost, deep);
      }
      if (pre) {
        outColor = vec4(frost, 1.0);
        return;
      }
      glass = frost;
    } else if (split) {
      float wide = max(log2(max(length(spread) * uUnit / 3.0, 1.0)), 0.0);
      vec3 a = backdrop(toUv(base + spread), wide);
      vec3 b = backdrop(toUv(base + spread * 0.6667), wide);
      vec3 c = backdrop(toUv(base + spread * 0.3333), wide);
      vec3 d = backdrop(toUv(base), wide);
      vec3 f = backdrop(toUv(base - spread * 0.3333), wide);
      vec3 g = backdrop(toUv(base - spread * 0.6667), wide);
      vec3 k = backdrop(toUv(base - spread), wide);
      glass = vec3(
        (a.r + b.r * 0.6667 + c.r * 0.3333) * 0.5,
        (b.g * 0.3333 + c.g * 0.6667 + d.g + f.g * 0.6667 + g.g * 0.3333) / 3.0,
        (f.b * 0.3333 + g.b * 0.6667 + k.b) * 0.5);
    } else {
      glass = backdrop(toUv(base), 0.0);
    }
    if (uSaturation != 1.0) glass = max(mix(vec3(dot(glass, vec3(0.2126, 0.7152, 0.0722))), glass, uSaturation), 0.0);
  } else if (uTextured > 0.5 && (uRadial.x > 0.0 || uRadial.y > 0.0)) {
    float ratio = radialRatio(dist);
    float sharpLod = max(uBlurShift, 0.0);
    if (uFrostBlur > 0.0 && dist < frostReach) {
      float deep = frostDeep(dist);
      vec3 frost = deep > 0.0 ? frostPicture() : vec3(0.0);
      if (deep < 1.0) frost = mix(frostedRadial(local, dist, uFrostBlur * mix(1.0, uFrostEdge, pow(ratio, 1.3))), frost, deep);
      if (pre) {
        outColor = vec4(frost, 1.0);
        return;
      }
      glass = uFrostMix < 1.0 ? mix(bent(uCenter + local, radialBend(local, dist), uDisp * 0.35, sharpLod), frost, uFrostMix) : frost;
    } else {
      glass = bent(uCenter + local, radialBend(local, dist), uDisp * 0.35, sharpLod);
    }
    if (uSaturation != 1.0) glass = max(mix(vec3(dot(glass, vec3(0.2126, 0.7152, 0.0722))), glass, uSaturation), 0.0);
  } else if (uTextured > 0.5) {
    float bendEdge = edge;
    vec2 bendDir = dir;
    if (uBand > 0.0) {
      float fd = field(local);
      bendDir = normalize(vec2(field(local + vec2(e, 0.0)) - fd, field(local + vec2(0.0, e)) - fd) + 1e-6);
      bendEdge = 1.0 - smoothstep(0.0, uBand, -fd);
    }
    vec2 magnified = local / (uMag * h + 1.0);
    vec2 bend = -bendDir * refract * pow(bendEdge, bendCurve);
    float split = uDisp * 0.35 * (1.0 - own);
    float lod = max(mix(uBlurCenter, uBlurEdge, pow(bendEdge, 1.3)) + blurShift, 0.0);
    vec2 at = uCenter + magnified;
    if (frostBlur > 0.0 && dist < frostReach) {
      float deep = frostDeep(dist);
      vec3 frost = deep > 0.0 ? frostPicture() : vec3(0.0);
      if (deep < 1.0) frost = mix(frosted(at + bend, frostBlur * mix(1.0, uFrostEdge, pow(bendEdge, 1.3))), frost, deep);
      if (pre) {
        outColor = vec4(frost, 1.0);
        return;
      }
      glass = uFrostMix < 1.0 ? mix(bent(at, bend, split, lod), frost, uFrostMix) : frost;
    } else {
      glass = bent(at, bend, split, lod);
    }
    float vivid = mix(uSaturation, uBlobLook.w, own);
    if (vivid != 1.0) glass = max(mix(vec3(dot(glass, vec3(0.2126, 0.7152, 0.0722))), glass, vivid), 0.0);
  } else {
    glass = mix(uSurface, uColor, 1.0 - edge * uEdgeClear);
  }

  if (pre) {
    outColor = vec4(0.0);
    return;
  }

  float top = ((1.0 - smoothstep(-0.05, 0.75, ny)) * (1.0 - nx * 0.12) * uTopRefl * 0.6 + uTopBase) * lit;
  vec3 topDim = dim(1.0 - vec3(1.0, 1.0, 0.72) * top);
  glass *= topDim;
  vec3 seenThrough = glass;

  glass = mix(glass, mix(uColor, uBlobLook.rgb, own), frostCover * step(0.5, uTextured));
#ifdef FACE
  if (blends && uFaceAim < 0.0) glass = mix(glass, faceBody, faceShare);
#endif
  float mirrorShare = 1.0;
#ifdef NEAR
  if (uNearCount > 0.0) {
    vec3 sumLook = glass;
    float sumW = 1.0;
    float sumMirrors = 1.0;
    for (int i = 0; i < 4; i++) {
      if (float(i) >= uNearCount) break;
      bool clearNear = uNearLook[i].y > 0.5;
      float t = clearNear == (uTextured > 0.5) ? nearT[i] : (clearNear ? 0.0 : min(1.0, 2.0 * nearT[i]));
      float w = t / max(1.0 - t, 1e-4);
      vec3 look = clearNear ? mix(seenThrough, uNearTint[i].rgb, uNearTint[i].a) : mix(uSurface, uNearTint[i].rgb, 1.0 - edge * uEdgeClear) * topDim;
      sumLook += w * look;
      sumW += w;
      sumMirrors += w * uNearMirror[i].w;
    }
    glass = sumLook / sumW;
    mirrorShare = sumMirrors / sumW;
    for (int i = 0; i < 4; i++) {
      if (float(i) >= uNearCount) break;
      mirrorShare *= 1.0 - 4.0 * nearT[i] * (1.0 - nearT[i]);
    }
  }
#endif

  float up = clamp(-dir.y, 0.0, 1.0);
  float right = clamp(dir.x, 0.0, 1.0);
  float left = clamp(-dir.x, 0.0, 1.0);
  float down = clamp(dir.y, 0.0, 1.0);
  float inner = uInner * lit;
  float innerBand = smoothstep(bevel * -0.19, bevel * -0.024, dist);
  glass *= dim(1.0 - innerBand * (up + left * 0.6 + right * 0.3 + down * 0.15) * inner * 2.2);
  float deepBand = smoothstep(bevel * -0.73, bevel * -0.13, dist);
  glass *= dim(1.0 - deepBand * left * inner * 2.0);
  float hx = (dist + bevel * 0.45) / (bevel * 0.26);
  float ring = exp(-hx * hx);
  glass *= dim(1.0 - ring * (right * 0.9 + up * 0.5 + left * 0.4 + down * 0.3) * inner * 1.5);

  float fresnel = pow(clamp(1.0 - normal.z, 0.0, 1.0), 6.0);
  float rimW = max(uDevicePx * 1.1, scale) * uRimWidth;
  float rimLine = 1.0 - smoothstep(0.0, rimW * 1.6, abs(dist + rimW * 1.8));
  float fall = exp(-(ly / (30.0 * scale)) * (ly / (30.0 * scale)));
  float studio = right * right * fall * 0.9 + down * down * 0.2 + left * left * 0.55;
  float lightCos = dot(dir, lightDir);
  float facing = clamp(lightCos, 0.0, 1.0);
  float away = clamp(-lightCos, 0.0, 1.0);
  float aimed = facing * facing * 0.9 + away * away * 0.55;
  float lean = uLightMix * 0.4;
  float rimDir = mix(studio, aimed, lean);
  float front = mix(right, facing, lean);
  float back = mix(left, away, lean);
  float into = clamp(-dist / mirrorShape.x, 0.0, 1.0);
  float look = mirrorShape.y * (1.0 - into);
  vec2 rimAt = uCenter + local - dir * dist;
  vec2 across = vec2(-dir.y, dir.x) * mirrorShape.z * 0.7;
  bool mirrors = uMirror.x + uMirror.y > 0.0 && into < 1.0;
  float inside = min(uHalf.x, uHalf.y);
  vec3 seen = vec3(0.0);
  vec3 under = mirrors ? vec3(0.0) : uSurface;
  for (int i = 0; i < 3; i++) {
    float ahead = look * (0.4 + 0.3 * float(i));
    vec2 at = rimAt + dir * ahead;
    seen += (around(at, mirrorShape.z) * 0.4 + around(at + across, mirrorShape.z) * 0.3 + around(at - across, mirrorShape.z) * 0.3) * uSeen[i];
    if (mirrors) {
      vec2 below = rimAt - dir * min(ahead, inside);
      under += (around(below, mirrorShape.z) * 0.4 + around(below + across, mirrorShape.z) * 0.3 + around(below - across, mirrorShape.z) * 0.3) * uSeen[i];
    }
  }
  vec3 lies = abs(under - uSurface);
  under = mix(uSurface, under, smoothstep(uUnder.x, uUnder.y, max(max(lies.r, lies.g), lies.b)));
  float seenMax = max(max(seen.r, seen.g), seen.b);
  vec3 bounce = mix(vec3(1.0), seen / max(seenMax, 1e-3), smoothstep(0.08, 0.5, seenMax) * uBounce.y);
  vec3 rimCol = mix(vec3(1.0), bounce, down * 0.6);
  rimCol = mix(rimCol, bounce * uBounce.x, back * 0.85);
  glass += rimCol * (rimLine * rimDir * uRim + fresnel * front * uFresnel * step(0.001, uRim)) * lit;

  vec3 differs = (seen - under) * uSeen.w;
  float much = max(max(abs(differs.r), abs(differs.g)), abs(differs.b));
  vec3 hue = differs / max(much, 1e-4);
  much = min(much, 1.0);
  float band = pow(1.0 - into, uFall) * uMirror.y * smoothstep(0.0, rimW * 1.8, -dist);
  float mirror = min(lit * max(rimLine * uMirror.x, band), 1.0) * much * mirrorShare;
  glass *= 1.0 - max(-hue, 0.0) * mirror * uMirror.w;
  glass += max(clamp(under + hue, 0.0, 1.0) - glass, 0.0) * mirror;

  float glassL = max(dot(glass, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
  float glowHere = glowAt * mix(uGlowBlob, 1.0, lit);
  if (uNearCount > 0.0) glowHere = glowHere * ownLight + glowNear;
  glass *= pow(glassL, 1.0 / (1.0 + glowHere)) / glassL;

  float white = uLight.w > 0.0 ? uLight.w * max(1.0 - length(local - uLight.xy) / max(uLight.z, 1e-3), 0.0) : 0.0;
  if (uNearCount > 0.0) white = white * ownLight + lightNear;
  if (white > 0.0) glass = mix(glass, vec3(1.0), min(white, 1.0));

  glass += vec3(1.0, 0.92, 0.86) * smoothstep(0.72, 0.98, depth) * down * uCaustic * lit;

  glass = mix(glass, lineColor, smoothstep(-lineWidth - aa, -lineWidth + aa, dist) * lineAlpha);
  if (uOutlineWidth > 0.0) glass = mix(glass, uOutline.rgb, smoothstep(-uOutlineWidth - aa, -uOutlineWidth + aa, dist) * uOutline.a);
  if (uBezelShine > 0.0) {
    float toLight = abs(dir.x + dir.y);
    float along = max(-dist, 0.0) / (1.22 * uCssPx * sqrt(max(1.0, toLight)));
    if (along < 1.0) glass = mix(glass, vec3(1.0), uBezelShine * pow(min(1.0, toLight), 1.5) * (1.0 - pow(along, 1.5)));
  }
  glass = mix(glass, vec3(uBlobLine.w), smoothstep(-uBlobLine.x - aa, -uBlobLine.x + aa, dist) * uBlobLine.y * own);
#ifdef FACE
  if (frameHere > 0.0 && dist > -18.0 * uCssPx) {
    float px = uDevicePx / uCssPx;
    float d = dist / uCssPx;
    vec3 framed = faceFinish(clamp(glass, 0.0, 1.0), frameOut, d, px, uFrame.xy, 0.0);
    if (d > -12.0) {
      float wash = 1.0 + min(d, 0.0) / 12.0;
      vec2 edge = uCenter + local - frameOut * dist;
      vec2 ray = frameOut * 24.0 * uCssPx;
      float lod = log2(max(12.0 * uCssPx * uUnit, 1.0));
      vec3 nearby = 0.4 * backdrop(toUv(edge + ray * 0.33), lod) + 0.35 * backdrop(toUv(edge + ray * 0.66), lod) + 0.25 * backdrop(toUv(edge + ray), lod);
      vec3 delta = max(nearby - backdrop(toUv(edge), lod), vec3(0.0));
      float peak = max(max(delta.r, delta.g), delta.b);
      float hue = max(max(nearby.r, nearby.g), nearby.b) - min(min(nearby.r, nearby.g), nearby.b);
      if (peak > 0.0 && hue > 0.008) {
        float bevel = faceLine(-d, 1.2, px) / max(faceCover(d, px), 1e-4);
        framed += (1.0 - framed) * delta * inversesqrt(0.05 + peak) * smoothstep(0.008, 0.075, hue) * (0.3 * wash * wash + 0.76 * bevel);
      }
    }
    glass = mix(glass, framed, frameHere);
  }
  if (blends && uFaceAim >= 0.0) glass = mix(glass, faceBody, faceShare);
#endif
  vec4 col = mix(outsideCol, vec4(clamp(glass, 0.0, 1.0), 1.0), mask * cover);
  vec4 fg = texture(uFront, (gl_FragCoord.xy - uAt) / uSize) * mask * cover * uFrost * step(0.5, uTextured);
  outColor = fg + col * (1.0 - fg.a);
#endif
}
`;function Mi(){let o=document.createElement("canvas"),t=o.getContext("webgl2",{alpha:!0,premultipliedAlpha:!0,antialias:!1,depth:!1,stencil:!1});if(!t)return null;let i=(e,n)=>{let r=t.createShader(e);return r?(t.shaderSource(r,n),t.compileShader(r),r):null},d=t.getExtension("KHR_parallel_shader_compile"),f=i(t.VERTEX_SHADER,yi);if(!f)return null;let m=0;t.bindBuffer(t.ARRAY_BUFFER,t.createBuffer()),t.bufferData(t.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),t.STATIC_DRAW),t.enableVertexAttribArray(m),t.vertexAttribPointer(m,2,t.FLOAT,!1,0,0);let b=()=>{let e=document.createElement("canvas");return{canvas:e,ctx:e.getContext("2d")}},E=e=>{t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_S,t.CLAMP_TO_EDGE),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_T,t.CLAMP_TO_EDGE),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MAG_FILTER,t.LINEAR),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MIN_FILTER,e?t.LINEAR_MIPMAP_LINEAR:t.LINEAR)},M=e=>{let n=t.createTexture();return t.bindTexture(t.TEXTURE_2D,n),t.texImage2D(t.TEXTURE_2D,0,t.RGBA,1,1,0,t.RGBA,t.UNSIGNED_BYTE,new Uint8Array(4)),E(e),e&&t.generateMipmap(t.TEXTURE_2D),n},p={clear:b(),face:b()},u=(e,n,r,s)=>e.tex&&e.w===n&&e.h===r?(t.bindTexture(t.TEXTURE_2D,e.tex),!1):(e.tex&&t.deleteTexture(e.tex),e.tex=t.createTexture(),t.bindTexture(t.TEXTURE_2D,e.tex),E(s),t.texStorage2D(t.TEXTURE_2D,s?Math.floor(Math.log2(Math.max(n,r)))+1:1,t.RGBA8,n,r),e.w=n,e.h=r,!0),h=(e,n,r,s,l=r,c=p.clear)=>{let a=n.width,w=n.height;if(u(e,a,w,r)&&(s=null),s&&c.ctx){let y=Math.min(a,Math.max(c.canvas.width,s.w)),G=Math.min(w,Math.max(c.canvas.height,s.h));(c.canvas.width!==y||c.canvas.height!==G)&&(c.canvas.width=y,c.canvas.height=G),s={x:Math.min(s.x,a-y),y:Math.min(s.y,w-G),w:y,h:G};let X=c.ctx;X.globalCompositeOperation="copy",X.imageSmoothingEnabled=!1,X.drawImage(n,s.x,s.y,s.w,s.h,0,0,s.w,s.h),t.texSubImage2D(t.TEXTURE_2D,0,s.x,w-s.y-s.h,t.RGBA,t.UNSIGNED_BYTE,c.canvas)}else s=null,t.texSubImage2D(t.TEXTURE_2D,0,0,0,t.RGBA,t.UNSIGNED_BYTE,n);return l&&t.generateMipmap(t.TEXTURE_2D),s??null},g=b(),T=b();if(!g.ctx||!T.ctx)return null;let k=12,F=new Map,V=0,J=(e,n)=>{let r=b();return r.canvas.width=e,r.canvas.height=n,r},j=(e,n,r,s,l)=>{let c=`${e}x${n}|${r}x${s}`,a=F.get(c);if(!a){if(F.size>=k){let w="",y=1/0;for(let[X,Y]of F)Y.used<y&&([w,y]=[X,Y.used]);let G=F.get(w);for(let X of G?[G.back,G.front]:[])X&&(X.canvas.width=X.canvas.height=0);F.delete(w)}F.set(c,a={back:J(e,n),front:null,used:0,of:l})}return r&&!a.front&&(a.front=J(r,s)),a.used=++V,a},me={most:2},oe=(e,n)=>{let r=e.refraction;if(!r||e.blob?.material||_(r.blurMix??1)<1)return 0;let s=Math.max(0,r.blur??0)*Math.min(1,Math.max(.05,e.tune?.frostEdge??1))*n;return s>0?_(Math.floor(Math.log2(s*.8)-.5),0,me.most):0},ye=(e,n,r)=>{let s=e.refraction;return s.tab?!0:r||e.face||e.frame||(s.blur??0)>0||e.blob||(e.droplet?.r??0)>0||e.droplets?.length||(s.radial??0)>0||(s.bezel?.depth??0)>0?!1:Math.max(s.blurCenter,s.blurEdge)+Math.log2(Math.max(e.unit*n/2.27,.001))<-.01},v=new Map,z=b();if(!z.ctx)return null;let P=[],K=new Map,Z=.5,tt=new Set,Ee=.25,ve=2,ne=document.createElement("canvas"),we=ne.getContext("2d",{willReadFrequently:!0}),St=e=>{if(!we)return null;let n=Math.max(1,Math.round(e.width*Ee)),r=Math.max(1,Math.round(e.height*Ee));return(ne.width<n||ne.height<r)&&(ne.width=Math.max(ne.width,n),ne.height=Math.max(ne.height,r)),we.globalCompositeOperation="copy",we.imageSmoothingQuality="high",we.drawImage(e,0,0,e.width,e.height,0,0,n,r),we.getImageData(0,0,n,r).data},dt=(e,n)=>{if(e.length!==n.length)return!0;for(let r=0;r<e.length;r++)if(Math.abs(e[r]-n[r])>ve)return!0;return!1},le,ee=()=>{if(le!==void 0)return le;le=null;let e=i(t.FRAGMENT_SHADER,wi),n=t.createProgram(),r=t.createFramebuffer();return!e||!n||!r?null:(t.attachShader(n,f),t.attachShader(n,e),t.bindAttribLocation(n,m,"a"),t.linkProgram(n),le={program:n,at:null,fbo:r,sure:!1})},_e=()=>{let e=ee();if(!e||e.sure)return!!e;if(t.getProgramParameter(e.program,t.LINK_STATUS)){t.useProgram(e.program),t.uniform1i(t.getUniformLocation(e.program,"uWas"),4),t.uniform1i(t.getUniformLocation(e.program,"uNext"),5),e.at=t.getUniformLocation(e.program,"uMix");let n={tex:null,w:0,h:0};t.activeTexture(t.TEXTURE5),u(n,1,1,!1),t.bindFramebuffer(t.FRAMEBUFFER,e.fbo),t.framebufferTexture2D(t.FRAMEBUFFER,t.COLOR_ATTACHMENT0,t.TEXTURE_2D,n.tex,0),e.sure=t.checkFramebufferStatus(t.FRAMEBUFFER)===t.FRAMEBUFFER_COMPLETE;for(let r of[t.TEXTURE4,t.TEXTURE5])t.activeTexture(r),t.bindTexture(t.TEXTURE_2D,Ve.front);e.sure&&(t.viewport(0,0,1,1),t.drawArrays(t.TRIANGLES,0,3)),t.deleteTexture(n.tex),t.bindFramebuffer(t.FRAMEBUFFER,null),t.useProgram(Mn?.program??null)}return e.sure||(le=null),e.sure},pe=e=>{[e.pic,e.next]=[e.next,e.pic],e.since=0},I=(e,n)=>{if(!_e())return pe(e);let r=le;t.activeTexture(t.TEXTURE4),t.bindTexture(t.TEXTURE_2D,e.was.tex),t.activeTexture(t.TEXTURE5),t.bindTexture(t.TEXTURE_2D,e.next.tex),t.activeTexture(t.TEXTURE2),u(e.pic,e.w,e.h,!0),t.bindFramebuffer(t.FRAMEBUFFER,r.fbo),t.framebufferTexture2D(t.FRAMEBUFFER,t.COLOR_ATTACHMENT0,t.TEXTURE_2D,e.pic.tex,0),t.viewport(0,0,e.w,e.h),t.useProgram(r.program),t.uniform4f(r.at,e.dx,e.dy,n,0),t.drawArrays(t.TRIANGLES,0,3),t.bindFramebuffer(t.FRAMEBUFFER,null),t.useProgram(Mn?.program??null),t.generateMipmap(t.TEXTURE_2D)},be=400,Ce=2e3,De=!1,He=!1,Ve={back:M(!0),front:M(!1)};for(let e of[t.TEXTURE1,t.TEXTURE2,t.TEXTURE3])t.activeTexture(e),t.bindTexture(t.TEXTURE_2D,Ve.front);let Ht=t.createTexture();t.activeTexture(t.TEXTURE6),t.bindTexture(t.TEXTURE_2D_ARRAY,Ht),t.texStorage3D(t.TEXTURE_2D_ARRAY,1,t.RGBA8,1,1,3),t.activeTexture(t.TEXTURE0);let je=120,H={reach:48,after:600};t.pixelStorei(t.UNPACK_FLIP_Y_WEBGL,!0),t.pixelStorei(t.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!0);let Tt={area:15e4,sigma:5,texel:2.5,most:3},$={tex:null,fbo:null,w:0,h:0,broken:!1},Ot=(e,n)=>{if($.broken)return!1;if($.tex&&$.w>=e&&$.h>=n)return!0;let r=Math.max($.w,e),s=Math.max($.h,n);$.tex&&t.deleteTexture($.tex),$.tex=t.createTexture(),t.activeTexture(t.TEXTURE3),t.bindTexture(t.TEXTURE_2D,$.tex),E(!1),t.texStorage2D(t.TEXTURE_2D,1,t.RGBA8,r,s);let l=!$.fbo;return $.fbo??($.fbo=t.createFramebuffer()),t.bindFramebuffer(t.FRAMEBUFFER,$.fbo),t.framebufferTexture2D(t.FRAMEBUFFER,t.COLOR_ATTACHMENT0,t.TEXTURE_2D,$.tex,0),l&&($.broken=t.checkFramebufferStatus(t.FRAMEBUFFER)!==t.FRAMEBUFFER_COMPLETE),t.bindFramebuffer(t.FRAMEBUFFER,null),$.w=r,$.h=s,!$.broken},D={face:1,tab:2,frame:4,bend:8,pass:16,drops:32,blob:64,near:128,lit:256},se=["FACE","TAB","FRAME","BEND","PASS","DROPS","BLOB","NEAR","LIT"],Qt=511,We=D.face|D.tab|D.frame,co=e=>d?e|(e&We?D.face:D.lit)|(e&D.frame?D.lit:0)|(e&D.bend?D.pass:0):e&We?Qt:Qt&~We,cn=D.drops|D.blob|D.near,Rt=new Map,bt=new Map,Mn=null,uo=e=>{let n=0;for(;e;e&=e-1)n++;return n},xt=e=>{let n=Rt.get(e);if(n)return n;let r=i(t.FRAGMENT_SHADER,vi.replace(`
`,`
${se.map((c,a)=>e&1<<a?`#define ${c}
`:"").join("")}`)),s=t.createProgram();if(!r||!s)return;t.attachShader(s,f),t.attachShader(s,r),t.bindAttribLocation(s,m,"a"),t.linkProgram(s);let l={parts:e,started:s,shader:r};return Rt.set(e,l),l},Zt=e=>!d||!!t.getProgramParameter(e,d.COMPLETION_STATUS_KHR),nt=e=>e.ready!==void 0||Zt(e.started),fo=e=>{if(e.ready!==void 0)return e.ready;if(!t.getProgramParameter(e.started,t.LINK_STATUS))return t.isContextLost()||console.warn("[liquid-glass] shader failed to compile",[f,e.shader].map(r=>t.getShaderInfoLog(r)).join(" ")),e.ready=null;bt.clear();let n=e.started;return t.useProgram(n),t.uniform1i(t.getUniformLocation(n,"uBack"),0),t.uniform1i(t.getUniformLocation(n,"uFront"),1),t.uniform1i(t.getUniformLocation(n,"uAround"),2),t.uniform1i(t.getUniformLocation(n,"uFrostPic"),3),t.uniform1i(t.getUniformLocation(n,"uKeptPic"),6),Mn=e.ready={program:n,at:new Map,held:new Map,frostPassAt:t.getUniformLocation(n,"uFrostPass"),frostPassHeld:0,keptAt:t.getUniformLocation(n,"uKept"),reads:!1,origin:t.getUniformLocation(n,"uAt"),warm:!1}},ot=(e,n)=>{let r,s=1/0;for(let l of Rt.values()){if((l.parts&e)!==e||(l.parts^e)&D.face||!n(l))continue;let c=16*uo(l.parts&~e&cn)+uo(l.parts&~e);c<s&&([r,s]=[l,c])}return r},En=e=>(e.sync&&t.getSyncParameter(e.sync,t.SYNC_STATUS)===t.SIGNALED&&(t.deleteSync(e.sync),e.sync=null,bt.clear()),e.ready===null||!!e.ready?.warm&&!e.sync),Dn=e=>{let n=bt.get(e);if(n)return n;let r=ot(e,l=>!!l.ready&&En(l))??ot(e,l=>!!l.ready);for(;!r?.ready&&(r=ot(e,l=>l.ready===void 0&&Zt(l.started))??ot(e,l=>l.ready===void 0)??(Rt.has(e)?void 0:xt(e)),!!r);)fo(r);let s=r?.ready??(e&We?Dn(co(e&~We)):null);return s&&(bt.set(e,s),d&&Rn(e)),s},_n=e=>{Mn!==e&&(Mn=e,t.useProgram(e.program))},R=(e,n)=>{let r=e.refraction,s=r&&!e.blob?.material?Math.max(0,r.blur??0)*Math.min(1,Math.max(.05,e.tune?.frostEdge??1))*n:0,l=s>=Tt.sigma&&4*e.hx*e.hy*n*n>=Tt.area?Math.min(Tt.most,Math.floor(s/Tt.texel)):0;return l>=2?l:0},Sn=(e,n,r)=>{let s=e.refraction,l=0;e.face&&(l|=D.face),s?.tab&&(l|=D.tab),e.frame&&(l|=D.frame);let c=e.face?.bezel??0,a=c>0&&(e.face?.share??1)>=1;return!(a&&e.face?.kitLight===void 0)&&!(c>0&&(s?.tab?.lift??0)>0)&&(l|=D.lit),!a&&((s?.radial??0)>0||(s?.bezel?.depth??0)>0)&&(l|=D.bend),r&&(l|=D.pass),((e.droplet?.r??0)>0||e.droplets?.length)&&(l|=D.drops),e.blob&&(l|=D.blob),n&&(l|=D.near),co(l)},Ct=[Qt,Qt&~We],Wt=new Set,Nn=!1,yt=[],ce={wait:100,calm:1e3,most:4e3,last:2e3,tries:30,load:3e3},On=0,S=!1,U=e=>!!ot(e,n=>n.ready!==null&&!(n.parts&~e&cn)),O=e=>{let n=fo(e);if(n){_n(n);for(let r of[t.TEXTURE2,t.TEXTURE1,t.TEXTURE0])t.activeTexture(r),t.bindTexture(t.TEXTURE_2D,Ve.front);t.viewport(0,0,1,1),t.drawArrays(t.TRIANGLES,0,3),e.sync=t.fenceSync(t.SYNC_GPU_COMMANDS_COMPLETE,0),t.flush(),n.warm=!0,bt.clear()}},q=0,te=0,Me=e=>{let{pointerType:n,buttons:r}=e;e.type==="pointermove"&&n==="mouse"&&!r?te=performance.now():q=performance.now()},ae=["pointermove","pointerdown","touchmove","wheel","scroll","keydown"],Pe=e=>{for(let n of ae)e?window.addEventListener(n,Me,{passive:!0,capture:!0}):window.removeEventListener(n,Me,{capture:!0})},ke=e=>Ct.includes(e.parts),ht=0,qe=()=>{let e=[...Rt.values()].filter(n=>n.sync||n.ready!==null&&!n.ready?.warm&&(ht<ce.tries||!ke(n)));return e.find(n=>n.sync)??e.find(n=>!ke(n)&&nt(n))??e.find(n=>!ke(n))??e[0]},Ye=()=>d?Ct.filter(e=>!Rt.has(e)):[],ze=()=>[...vt.keys()].some(e=>e.visible),en=!1,un=()=>!!document.getAnimations?.().some(e=>e.playState==="running"&&e.playbackRate!==0),Tn,tn=0,wt=0,$t=!1,at=()=>{if(Oe||ze())return;if(On){if(!S||!yt.length)return;clearTimeout(On)}On=0;let e=qe();if(e!==Tn&&([Tn,tn]=[e,performance.now()]),$t!==!!e&&Pe($t=!!e),!e&&!yt.length&&!Ye().length)return;let n=()=>{if(On=0,Oe)return Pe(!1);if(ze())return;if(document.hidden)return document.addEventListener("visibilitychange",at,{once:!0});le&&!le.sure&&Zt(le.program)&&_e();let s=Ye();if(yt.length){for(let l of yt.splice(0))U(l)||xt(l);t.flush()}else if(s.length&&[...Rt.values()].every(nt))s.forEach(xt),t.flush();else{let l=performance.now(),c=qe();if(c?.sync)En(c);else if(c&&nt(c)){wt||(wt=l);let a=l-(ke(c)?Math.max(q,te):q)>ce.calm;a&&l-tn>ce.calm&&!$n&&!un()?O(c):ke(c)?ht+=a?1:0:(a&&l-tn>ce.most||!aa()&&l-wt<ce.load&&!$n&&l-q>ce.wait)&&O(c)}}at()};S=!yt.length&&!!e&&ke(e)&&!e.sync&&nt(e);let r=ce.calm+Math.max(q,te,tn)-performance.now();On=window.setTimeout(()=>{S=!1,typeof requestIdleCallback=="function"?requestIdleCallback(n,{timeout:1e3}):n()},S?r>0?r+ce.wait:ce.last:ce.wait)},Rn=e=>{!yt.includes(e)&&!U(e)&&yt.push(e),at()},ho=e=>co(e.reduce((n,r)=>n|D[r],0)),oa=(e=["face","tab","lit"],n=!1)=>{let r=ho(e);if(n)return Rn(r);Wt.add(r),!Nn&&(Nn=!0,queueMicrotask(()=>{Nn=!1;let s=[...Wt];if(Wt.clear(),!Oe){for(let l of[D.face,0]){let c=s.filter(w=>(w&D.face)===l),a=c.reduce((w,y)=>w|y,0);c.length&&!ot(a,w=>w.ready!==null)&&xt(a)}ge.fade>0&&ee(),t.flush(),d&&s.forEach(Rn),at()}}))},Un={most:2e4,after:5e3},vt=new Map,mo=new Map,zo=!1,po=!1,Aa=e=>{e.type==="pointerdown"&&(zo=!0);let n=e.target;if(n instanceof Node&&[...vt.keys()].some(r=>mt(r)?.contains(n))&&(po=!0,Be()),zo&&!vt.size)for(let r of["pointerdown","keydown"])window.removeEventListener(r,Aa,{capture:!0})};for(let e of["pointerdown","keydown"])window.addEventListener(e,Aa,{passive:!0,capture:!0});let aa=()=>zo||navigator.userActivation?.hasBeenActive!==!1,tr=e=>{if(!d||aa()||e.parts?.includes("frame"))return!1;let n=performance.getEntriesByType("navigation")[0];return!n?.loadEventEnd||performance.now()-n.loadEventEnd<Un.after},Io=e=>ot(e,n=>!!n.ready&&En(n))??ot(e,n=>n.ready!==null),ue=e=>vt.get(e)?.need??ho(e.parts),ra=e=>{let n=Io(e);return!!n&&!En(n)},nn=()=>[...vt.keys()].some(e=>e.visible&&ra(ue(e))),Rr=(e,n)=>{let r=vt.get(e);return!r||!e.visible?!1:(r.since||(r.since=n||1),!po&&(ra(ue(e))||nn())&&n-r.since<Un.most?!0:(vt.delete(e),mo.set(e,r),ze()||at(),!1))},nr=(e,n)=>{let r=mo.get(e);return!r||(mo.delete(e),po||performance.now()-r.since>=Un.most)||(!Io(n)&&xt(n)&&t.flush(),!ra(n)&&!nn())?!1:(r.need=n,vt.set(e,r),e.dirty=!0,Be(),!0)},sa=({at:e,program:n},r)=>(e.has(r)||e.set(r,t.getUniformLocation(n,r)),e.get(r)??null),Ut=[],zn=[],kt=[],C=(e,n,r,s,l)=>{zn.push(e),kt.push(r===void 0?1:s===void 0?2:l===void 0?3:4),Ut.push(n,r??0,s??0,l??0)},or=e=>{let{held:n}=e;for(let r=0;r<zn.length;r++){let s=r*4,l=Ut[s],c=Ut[s+1],a=Ut[s+2],w=Ut[s+3],y=n.get(zn[r]);if(y&&y[0]===l&&y[1]===c&&y[2]===a&&y[3]===w)continue;y?[y[0],y[1],y[2],y[3]]=[l,c,a,w]:n.set(zn[r],y=[l,c,a,w]);let G=sa(e,zn[r]);G&&(kt[r]===1?t.uniform1f(G,l):kt[r]===2?t.uniform2f(G,l,c):kt[r]===3?t.uniform3f(G,l,c,a):t.uniform4f(G,l,c,a,w))}},Xo=new WeakMap,Lt=new Set,rt={step:256,most:2e6,side:2048,patience:12,rest:1e3,fit:64,spare:1/3},Zn=[],B={x:0,y:0,row:0},Se=[],xe=0,Ne=0,Ke=null,Ie=!1,Mt=!1,zt=e=>{e.canvas.shows={}},fn=()=>{for(let{v:e,x:n,y:r,w:s,h:l,only:c}of Zn){delete e.canvas.settle,zt(e),e.ctx.clearRect(0,0,s,l);for(let a of c)e.ctx.drawImage(o,n+a.x,o.height-r-l+a.y,a.w,a.h,a.x,a.y,a.w,a.h)}Zn.length=0,B.x=B.y=B.row=0},eo=(e,n)=>{Ie||(Ie=e>o.width||n>o.height),o.width!==e&&(o.width=e),o.height!==n&&(o.height=n)},dn=(e,n=rt.step)=>Math.ceil(e/n)*n,Cn=(e,n)=>eo(Math.max(o.width,dn(e)),Math.max(o.height,dn(n))),hn=(e,n=1,r=o.width,s=rt.step)=>{let l=0,c=r;for(let G=0;G<e.length;G+=2)l+=e[G]*e[G+1]*n,c=Math.max(c,e[G]);c=dn(Math.max(c,Math.min(rt.side,Math.sqrt(l))),s);let a=0,w=0,y=0;for(let G=0;G<e.length*n;G+=2){let X=G%e.length;a+e[X]>c&&(w+=y,a=y=0),a+=e[X],y=Math.max(y,e[X+1])}return{w:c,h:Math.min(w+y,rt.side,Math.floor(rt.most/c/s)*s)}},ia=()=>{let e=[...Lt].filter(s=>s.visible&&Xo.get(s)?.clear===!1).map(({canvas:s})=>({w:s.width,h:s.height,b:s.getBoundingClientRect()})),n=[],r=0;for(;e.length;){let s=e.splice(-1),l=0;for(let{w:c,h:a,b:w}of s){l+=c*a;for(let y=e.length;y--;){let G=e[y].b;G.left<w.right&&G.right>w.left&&G.top<w.bottom&&G.bottom>w.top&&s.push(...e.splice(y,1))}}l<=r||(r=l,n=s.flatMap(({w:c,h:a})=>[c+c%2,a+a%2]))}return n},In=(e,n)=>{let r=e+e%2,s=n+n%2;if(Se.push(r,s),B.x+r>o.width&&(B.y+=B.row,B.x=B.row=0),r>o.width||B.y+s>o.height){if(Zn.length&&(fn(),++xe>1&&!De)){let{w:c,h:a}=hn(Se,2);Cn(c,a)}B.x=B.y=B.row=0,Cn(r,s)}Zn.length||t.invalidateFramebuffer(t.FRAMEBUFFER,[t.COLOR]);let l={x:B.x,y:B.y};return B.x+=r,B.row=Math.max(B.row,s),l},la=e=>{fn(),xe&&e&&(Ke=hn(Se)),Ie&&!e&&(Mt=!0),Ie=!1,Ne=xe?Ne+1:0,Ke&&Ne>=rt.patience&&(Cn(Ke.w,Ke.h),Ke=null),xe=Se.length=0},on=0,kn=()=>{if(on=0,Oe||$n)return;let e=2,n=2,r=new Set;for(let{canvas:s}of Lt)e=Math.max(e,s.width),n=Math.max(n,s.height),r.add(`${s.width}x${s.height}`);if(Mt&&Lt.size){let s=hn(ia(),1,e,rt.fit),l=dn(Math.max(n,s.h),rt.fit);(!(s.w<=o.width&&l<=o.height)||s.w*l<o.width*o.height*(1-rt.spare))&&eo(s.w,l)}else Ke&&Cn(Ke.w,Ke.h);Ke=null,Mt=Ie=!1,(!Lt.size||o.width*o.height>rt.most&&dn(e)*dn(n)<=rt.most)&&eo(dn(e),dn(n));for(let[s,l]of F)if(!r.has(l.of)){for(let c of[l.back,l.front])c&&(c.canvas.width=c.canvas.height=0);F.delete(s)}for(let[s,l]of v)Xo.get(s)?.clear&&(t.deleteTexture(l.back.tex),t.deleteTexture(l.front.tex),v.delete(s));for(let s of Re.keys())Yt(s);for(let s of K.values())if(!s.since)for(let l of[s.was,s.next])t.deleteTexture(l.tex),l.tex=null,l.w=l.h=0;if(!Lt.size){for(let s of[p.clear,p.face,z])s.canvas.width=s.canvas.height=1;ne.width=ne.height=1,$.tex&&t.deleteTexture($.tex),t.activeTexture(t.TEXTURE3),t.bindTexture(t.TEXTURE_2D,Ve.front),$.tex=null,$.w=$.h=0}},go=()=>{on||(on=window.setTimeout(kn,rt.rest))},qt=window.matchMedia("(prefers-reduced-motion: reduce)"),Oe=!1,ca=document.createElement("canvas");ca.width=ca.height=1;let Lo=ca.getContext("2d",{willReadFrequently:!0}),Cr=/^(?:#[0-9a-f]{3,8}|(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]*\)|black|white|transparent)$/i,Fo=new Map,Ba=e=>{if(!Lo)return[1,1,1,1];let n=Cr.test(e)&&!/currentcolor/i.test(e),r=n?Fo.get(e):void 0;if(r)return[r[0],r[1],r[2],r[3]];let s=document.createElement("span");s.style.color=e,document.body.appendChild(s);let l=getComputedStyle(s).color;s.remove(),Lo.clearRect(0,0,1,1),Lo.fillStyle=l,Lo.fillRect(0,0,1,1);let[c,a,w,y]=Lo.getImageData(0,0,1,1).data;return n&&(Fo.size>400&&Fo.clear(),Fo.set(e,[c/255,a/255,w/255,y/255])),[c/255,a/255,w/255,y/255]},Te={x:0,y:0,active:!1,moved:!1,slid:!1,mix:0},Ue={x:0,y:0,over:null,id:-1},Vt=new Map,st=!1,mt=e=>e.canvas.parentElement,Pa=e=>!!e.blob&&Math.abs(Ue.x-(e.sx-e.bodyX+e.blob.x))<=e.blob.hx&&Math.abs(Ue.y-(e.sy+e.blob.y))<=e.blob.hy,Ga=(e,n)=>{if((Math.abs(Ue.x-n.sx)>n.hx||Math.abs(Ue.y-n.sy)>n.hy)&&!Pa(n))return!1;if(n.free)return!0;let r=mt(e);return!!r&&Ue.over instanceof Node&&r.contains(Ue.over)&&!r.matches(':disabled, [data-disabled], [aria-disabled="true"]')},ar=e=>{let n=mt(e);for(let[r,s]of Vt){let l=mt(r);if(r!==e&&!s.free&&r.visible&&n&&l&&l!==n&&n.contains(l)&&Ga(r,s))return!1}return!0},rr=e=>{let n=Vt.get(e);return!n||e.follows||n.free||n.lent||n.press||n.key||Te.mix>0||K.get(e)?.due?!1:!(Ue.over instanceof Node&&mt(e)?.contains(Ue.over))},it=(e,n,r)=>{let s=Vt.get(e);if(!s)return!1;let l=s.press||s.key,c=Jt.on&&l?Jt.press:0;if(r){let a=s.glow.x!==c;return s.glow.x=c,s.glow.v=0,a}return et(s.glow,c,l?{omega:2*Math.PI/Math.max(Jt.rise,.01),zeta:_(1-Jt.riseBounce,.05,1)}:{omega:2*Math.PI/Math.max(Jt.fade,.01),zeta:1},n)},_o=":is([role=option],[role=menuitem],[data-glass-item],[data-glass-pick])",Ft=new Map,At=(e,n=!1)=>{if(n)return{...At(e),...bi};if(e<=0)return Va;if(e>=1)return Dr;let r={...Va};for(let s of Object.keys(r))r[s]=de(Va[s],Dr[s],e);return r},Ho=(e,n,r,s,l,c=!1,a=!1)=>{let w=mt(e);if(!w)return null;let y=Ft.get(e);y||Ft.set(e,y={glow:{x:0,v:0},spread:{x:0,v:0},x:0,y:0,hold:0,level:0,small:0,height:0,by:-1,key:!1,choice:!1,halo:!1,brief:!1});let G=w.getBoundingClientRect();y.glow.x<.08&&(y.spread.x=y.spread.v=0),y.x=n===void 0?0:_(n-(G.left+G.width/2),-G.width/2,G.width/2),y.y=r===void 0?0:_(r-(G.top+G.height/2),-G.height/2,G.height/2),y.choice=!!s,y.halo=c,y.brief=a,y.height=(s??l??w).offsetHeight,y.small=s?0:1-Jn(2,2.4,(l??w).offsetWidth/Math.max(y.height,1));let X=At(y.small,y.brief),Y=e.button===!0?1:e.flash??1;return y.level=Math.min(Math.max(y.glow.x,0)+(s?X.select:Y),X.stack*Y),y.hold=X.hold,Be(),y},Da=(e,n,r)=>{let s=Ft.get(e);if(!s)return!1;if(r){let G=s.glow.x!==0;return s.glow.x=s.glow.v=s.spread.x=s.spread.v=s.hold=0,G}let l=s.by!==-1||s.key||s.hold>0,c=s.hold>0;s.hold=Math.max(0,s.hold-n);let a=At(s.small,s.brief),w=et(s.glow,l?s.level:0,{omega:l?a.riseSpeed:a.fadeSpeed,zeta:1},n),y=et(s.spread,l||s.glow.x>.004?1:0,{omega:a.spreadSpeed,zeta:1},n);return c||w||y&&s.glow.x>.004},Na=e=>{let n=Ft.get(e);if(!n||n.glow.x<=.004)return;let r=At(n.small,n.brief),s=Math.max(.5,e.grow??1),l=_(n.spread.x),c=n.choice?r.selectReach+r.selectSpread*l:r.reach+r.spread*l;return{x:n.x/s,y:n.y/s,r:n.height*c,amount:Math.max(0,n.glow.x)*r.amount,blob:1,halo:n.halo?{around:"body",amount:r.halo}:void 0}},mn=new Map,Ao=e=>{let n=mn.get(e);return n||mn.set(e,n={x:{x:0,v:0},y:{x:0,v:0},by:null,driftX:0,driftY:0,own:null,moved:"",scaled:""}),n},Bo=(e,n)=>{let r=e.getBoundingClientRect();return{x:r.left+r.width/2-n.x.x,y:r.top+r.height/2-n.y.x}},Oa=(e,n)=>{n.by=null,e.held=!1},Ua=(e,n,r)=>{let s=mn.get(e);if(!s&&e.grow===void 0)return!1;let l=mt(e);if(!l)return!1;let c=s??Ao(e);c.by&&(e.pull!==!0||!Xe.on)&&Oa(e,c);let a=1,w=1,y=!1;if(r)c.x.x=c.x.v=c.y.x=c.y.v=c.driftX=c.driftY=0;else if(c.by||c.x.x!==0||c.y.x!==0||c.x.v!==0||c.y.v!==0||c.driftX!==0||c.driftY!==0){let Q=Math.max(l.offsetWidth,1),ut=Math.max(l.offsetHeight,1),Ge=Math.max(Q,ut),Je=Ge<=Xe.smallUntil,qn=0,sn=0,Fe=c.by;if(Fe){let fe=Bo(l,c),ao=Je?Fe.nowX-Fe.x-(fe.x-Fe.cx):Fe.nowX-_(Fe.nowX,fe.x-Q/2,fe.x+Q/2),ha=Je?Fe.nowY-Fe.y-(fe.y-Fe.cy):Fe.nowY-_(Fe.nowY,fe.y-ut/2,fe.y+ut/2),Go=Je?Xe.smallReach+Xe.smallReachPerPx*Ge:Math.min(Xe.reachMax,Xe.reach+Xe.reachPerPx*Ge);qn=hr(ao,Go,Xe.resistance),sn=hr(ha,Go,Xe.resistance),n>0&&(c.driftX+=((fe.x-Fe.lastX)/n-c.driftX)*Math.min(1,n*Xe.driftIn),c.driftY+=((fe.y-Fe.lastY)/n-c.driftY)*Math.min(1,n*Xe.driftIn)),Fe.lastX=fe.x,Fe.lastY=fe.y}else c.driftX=Math.abs(c.driftX)<1?0:c.driftX*Math.exp(-n*Xe.driftOut),c.driftY=Math.abs(c.driftY)<1?0:c.driftY*Math.exp(-n*Xe.driftOut);let Xt=Fe?{omega:2*Math.PI/(Xe.follow+Xe.followPerPx*Fe.size),zeta:1}:{omega:2*Math.PI/Xe.release,zeta:1-Xe.releaseBounce},gt=et(c.x,qn,Xt,n),Vn=et(c.y,sn,Xt,n),Pn=Je?Xe.smallStretchMax:Xe.stretchMax,vo=(fe,ao,ha)=>Math.min(Pn,Xe.stretch*Math.abs(fe.x)/ao+Xe.stretchPerSpeed*Math.abs(fe.v)+Xe.stretchPerDrift*Math.abs(ha)),jo=vo(c.x,Q,c.driftX),ln=vo(c.y,ut,c.driftY);a=(1+jo)/Math.sqrt(1+ln),w=(1+ln)/Math.sqrt(1+jo),y=!!Fe||gt||Vn||c.driftX!==0||c.driftY!==0}let G=Math.abs(c.x.x)>.01||Math.abs(c.y.x)>.01,X=`${c.x.x.toFixed(3)}px`,Y=`${c.y.x.toFixed(3)}px`,A=G?c.own?`calc(${c.own[0]} + ${X}) calc(${c.own[1]??"0px"} + ${Y})`:`${X} ${Y}`:"",N=e.grow??1,L=Math.abs(a-1)<1e-4&&Math.abs(w-1)<1e-4,W=L?N===1?"":N.toFixed(4):`${(N*a).toFixed(5)} ${(N*w).toFixed(5)}`;(A!==c.moved||W!==c.scaled)&&(y=!0),A!==c.moved&&(l.style.translate=c.moved=A),W!==c.scaled&&(l.style.scale=c.scaled=W);let re=e.pulled??(e.pulled={x:0,y:0,sx:1,sy:1});return re.x=G?c.x.x:0,re.y=G?c.y.x:0,re.sx=L?1:a,re.sy=L?1:w,y},ua=e=>{let n=Te.x-e.screenX,r=Te.y-e.screenY,s=Math.hypot(n,r),l=e.cursorLight||e.face?.follow?Te.mix:0;return{aim:l>0&&s>.5?Math.round(Math.atan2(r,n)*(360/Math.PI))*Math.PI/360:-Math.PI/2,mix:l}},sr=(e,n)=>{let r=Jt.on&&n.pointerLight!==!1?_(e.glow.x):0;if(r<=0)return null;let s=.2126*n.surface[0]+.7152*n.surface[1]+.0722*n.surface[2],l=e.onBlob&&e.blob?Math.max(e.blob.hx,e.blob.hy):Math.max(n.hx,n.hy),c=_(Jt.size*2*l,Jt.sizeMin,Math.max(Jt.sizeMin,Jt.sizeMax));return[e.x,e.y,c,r*_(de(Jt.strengthDark,Jt.strength,Jn(.25,.6,s)))]},he=4,fa=Array.from({length:he},(e,n)=>["uNear","uNearShape","uNearTint","uNearLine","uNearLook","uNearShade","uNearMirror","uNearGlow","uNearLight"].map(r=>`${r}[${n}]`)),da=Array.from({length:he},(e,n)=>`uNearPair[${n}]`),bo=fa[0].length*4+2,za=e=>e.refraction?e.strength*Math.max(0,e.tune?.mirror??1)*_((1-(e.face?.kitLight??e.refraction.frost))/.4):0,ir=e=>{let n=e.reflection?_(e.reflection.height*ge.reach,ge.reachMin,Math.max(ge.reachMin,ge.reachMax)):0;return{deep:Math.max(.01,ge.depth)*Math.max(1,Math.min(e.hx,e.hy,n||1/0)),reach:za(e)>0&&e.reflection?n:0,soft:Math.max(0,ge.soft)*n}},Ia=28,Xa=new Set,pn=new Map,_a=new Set,Wo=!1,Ae=(e,n)=>{let r=mt(e);if(!r||!n||n.width<2||n.height<2)return null;let s=n.scale&&n.scale>0?n.scale:1,l=Math.max(0,Math.min(n.radius,n.hx-.5,n.hy-.5)),c=n.refraction?(n.band??0)*n.unit:0;return{v:e,m:n,host:r,g:s,sx:n.screenX,sy:n.screenY,x:n.screenX+n.bodyX*s,y:n.screenY,hx:Math.max(n.hx,.5*n.unit)*s,hy:Math.max(n.hy,.5*n.unit)*s,r:l*s,fr:Math.min(Math.max(l,c),Math.max(0,Math.min(n.hx,n.hy)-.5))*s,rest:va*n.unit*s,du:n.unit*s}},gn=e=>e.dialog===void 0?e.dialog=e.host.closest('dialog, [role="dialog"], [role="alertdialog"]'):e.dialog,lt=e=>Number.parseInt(getComputedStyle(e).zIndex)||0,Ln=(e,n,r,s,l)=>{let c=1/e.du,a=n.m,w=a.refraction,y=a.border?Math.max(0,a.borderWidth??1):0,G=a.border??a.color;l.push((n.x-e.sx)*c,(n.y-e.sy)*c,n.hx*c,n.hy*c),l.push(n.r*c,n.fr*c,Math.max(r*c,.001),Math.max(a.bevel,2)*n.du*c),l.push(a.color[0],a.color[1],a.color[2],w?_(w.frost):0),l.push(G[0],G[1],G[2],y>0?_(a.borderAlpha??1):0),l.push((w?.refract??0)*n.du*c,w?1:0,y*n.g*c,ua(a).aim),l.push(a.shadow*a.strength,a.shadowSoftness*n.du*c,a.shadowOffset*n.du*c,n.du*c);let X=ir(a),Y=za(e.m);l.push(X.deep*n.g*c,X.reach*n.g*c,X.soft*n.g*c,Y>0?za(a)/Y:0);let A=a.glow??Na(n.v);A?l.push((n.sx+A.x*n.g-e.sx)*c,(n.sy+A.y*n.g-e.sy)*c,A.r*n.g*c,Math.max(0,A.amount)):l.push(0,0,1,0);let N=Vt.get(n.v),L=N?sr(N,a):null;L?l.push((n.sx+L[0]*n.g-e.sx)*c,(n.sy+L[1]*n.g-e.sy)*c,L[2]*n.g*c,L[3]):l.push(0,0,1,0);let[W,re]=[lt(e.host),lt(n.host)];l.push((W!==re?re>W:e.host.compareDocumentPosition(n.host)&Node.DOCUMENT_POSITION_FOLLOWING)?1:0,s)},Fn=e=>{let n=[],r=new Set;for(let a of Lt){if(a.button!==!0||!a.visible)continue;r.add(a);let w=e.get(a);w===void 0&&e.set(a,w=a.lens(!1));let y=Ae(a,w);y&&n.push(y)}_a=r;let s=new Set,l=new Set,c=new Set;for(let a of n){let w=[];for(let N of n){if(N===a)continue;let L=Nr(Math.min(a.rest,N.rest));if(L<=0)continue;let W=Math.max(Math.abs(N.x-a.x)-a.hx-N.hx,Math.abs(N.y-a.y)-a.hy-N.hy);if(W>=Math.max(L,Ia)||gn(a)!==gn(N)||a.host.contains(N.host)||N.host.contains(a.host))continue;if(W<Ia){let Q=Sn(a.m,!0,!1);Xa.has(Q)||(Xa.add(Q),Rn(Q))}let re=L*(1-Jn(.5,1,W/L));re>.05&&w.push({b:N,gap:W,k:re,join:(1-Jn(L/4,L/2,W))*_(so.light)})}w.sort((N,L)=>N.gap-L.gap);let y=w.length?vt.get(a.v):void 0;y&&(y.need=Sn(a.m,!0,R(a.m,Math.min(window.devicePixelRatio||1,2))>0),!Io(y.need)&&xt(y.need)&&t.flush());let G=[],X=[];for(let{b:N,k:L,join:W}of w.slice(0,he))Ln(a,N,L,W,G),X.push(N.host);let Y=pn.get(a.v);((Y?.length??0)!==G.length||G.some((N,L)=>N!==Y[L]))&&s.add(a.v),G.length?(pn.set(a.v,G),c.add(a.v)):pn.delete(a.v);let A=a.v.near??[];(A.length!==X.length||X.some(N=>!A.includes(N)))&&(a.v.near=X.length?X:void 0,l.add(a.v))}for(let a of[...pn.keys()])c.has(a)||(pn.delete(a),s.add(a));return{changed:s,regrouped:l}},An={grain:32,most:.85},Hn=(e,n,r,s,l,c)=>{let a=n.refraction;if(!a?.part||c||a.tab||(a.blur??0)>0||(a.radial??0)>0||a.bezel&&a.bezel.depth>0||a.magnify<=-1||n.blob||n.droplet&&n.droplet.r>0||n.droplets?.length||e.button===!0&&so.on&&pn.get(e)?.length)return null;let w=n.unit,y=a.magnify>=0?1:1/(1+a.magnify),G=Math.max(n.hx,w/2)+2,X=Math.max(n.hy,w/2)+2,Y=Math.abs(a.refract)*(1+.35*Math.abs(a.dispersion))*w,A=Math.log2(Math.max(w*r/2.27,.001)),N=Math.max(a.blurCenter,a.blurEdge)+A;if(n.face){let Je=Math.max(0,n.face.frost??0);Y=Math.max(Y,Math.max(16,Math.min(G,X)/2)+2.5*Je),N=Math.max(N,Math.log2(Math.max(Je*.8*r,1))-.5,Math.max(A,0)+1.4)}let L=2**(Math.ceil(Math.max(N,0))+2)+4,W=(Je,qn,sn)=>{let Fe=Math.max(0,Math.floor(_(Je*r,0,sn)-L)),Xt=Math.min(sn,Math.ceil(_(qn*r,0,sn)+L)),gt=Math.min(sn,Math.ceil((Xt-Fe)/An.grain)*An.grain);return[Math.max(0,Math.min(Fe,sn-gt)),gt]},[re,Q]=W(n.cx+Math.min(0,y*(n.bodyX-G))-Y,n.cx+Math.max(0,y*(n.bodyX+G))+Y,s),[ut,Ge]=W(n.cy-y*X-Y,n.cy+y*X+Y,l);return Q*Ge<An.most*s*l?{x:re,y:ut,w:Q,h:Ge}:null},bn=(e,n)=>!e||!!n&&e.x<=n.x&&e.y<=n.y&&e.x+e.w>=n.x+n.w&&e.y+e.h>=n.y+n.h,pt={pad:3,most:.85},ie=(e,n,r,s,l,c)=>{if(l||c||e.blob||e.droplet&&e.droplet.r>0||e.droplets?.length)return null;let a=e.unit,w=Math.max(e.hx/a,.5),y=Math.max(e.hy/a,.5),G=w,X=y,Y=y;if(e.face){let Ge=(2.6*e.face.shadow.sigma+e.face.shadow.y+3)/a;G=w+Ge,X=y+Ge,Y=y+Ge}if((!e.face||(e.face.share??1)<1)&&e.shadow*e.strength>0){let Ge=e.shadowSoftness,Je=e.shadowOffset;if(!(Ge>0)||!Number.isFinite(Je))return null;G=Math.max(G,w+1.5*Ge),X=Math.max(X,y+Math.max(0,Ge-Je,1.5*Ge-1.6*Je)),Y=Math.max(Y,y+Math.max(0,Ge+Je,1.5*Ge+1.6*Je))}let A=a*n,N=(e.cx+e.bodyX)/a,L=e.cy/a,W=Math.max(0,Math.floor((N-G)*A)-pt.pad),re=Math.min(r,Math.ceil((N+G)*A)+pt.pad),Q=Math.max(0,Math.floor((L-X)*A)-pt.pad),ut=Math.min(s,Math.ceil((L+Y)*A)+pt.pad);return re>W&&ut>Q&&(re-W)*(ut-Q)<pt.most*r*s?{x:W,y:Q,w:re-W,h:ut-Q}:null},Wn=(e,n,r)=>{let s=(l,c,a)=>_(Math.round(l*r),c,c+a);return e.map(l=>{let c=s(l.x,n.x,n.w),a=s(l.y,n.y,n.h);return{x:c,y:a,w:s(l.x+l.w,n.x,n.w)-c,h:s(l.y+l.h,n.y,n.h)-a}}).filter(l=>l.w>0&&l.h>0)},Bt={after:3,most:25e5},Re=new Map,It=t.createFramebuffer(),an=new Set(["uFaceAim","uLightDir","uLightMix","uGlow","uGlowHalo","uGlowBlob","uLight","uAroundBox","uAroundScale","uReach",...fa.flatMap(e=>e.filter(n=>/Glow|Light/.test(n)))]),xo=new Set([...fa.flatMap(e=>e.filter(n=>/Look/.test(n)))]),Xn=e=>{if(e.length!==Ut.length)return!1;for(let n=0;n<zn.length;n++){let r=n*4;if(!(e[r]===Ut[r]&&e[r+1]===Ut[r+1]&&e[r+2]===Ut[r+2]&&(e[r+3]===Ut[r+3]||xo.has(zn[n])))&&!an.has(zn[n]))return!1}return!0},Yt=e=>{let n=Re.get(e);n&&(t.bindFramebuffer(t.FRAMEBUFFER,It),t.framebufferTextureLayer(t.FRAMEBUFFER,t.COLOR_ATTACHMENT0,null,0,0),t.bindFramebuffer(t.FRAMEBUFFER,null),t.activeTexture(t.TEXTURE6),t.bindTexture(t.TEXTURE_2D_ARRAY,Ht),t.deleteTexture(n.tex),Re.delete(e))},Le=(e,n,r,s,l,c)=>{let a=c>0||!!n.blob||(n.droplet?.r??0)>0||!!n.droplets?.length,w=Math.max(n.hx,n.unit/2),y=Math.max(n.hy,n.unit/2),G=re=>Math.max(0,2*Math.floor(re/2)-2),X=a?0:G((n.cx+n.bodyX-w)*r),Y=a?0:G(l-(n.cy+y)*r),A=(a?s:Math.min(s,Math.ceil((n.cx+n.bodyX+w)*r)+2))-X,N=(a?l:Math.min(l,Math.ceil(l-(n.cy-y)*r)+2))-Y;if(!(A>0&&N>0))return;let L=Re.get(e);if(L&&(L.w!==A||L.h!==N))Yt(e);else if(L)return L.x=X,L.y=Y,L;let W=A*N;for(let re of Re.values())W+=re.w*re.h;if(!(W>Bt.most))return L={tex:t.createTexture(),x:X,y:Y,w:A,h:N,colours:0},t.activeTexture(t.TEXTURE6),t.bindTexture(t.TEXTURE_2D_ARRAY,L.tex),t.texParameteri(t.TEXTURE_2D_ARRAY,t.TEXTURE_MIN_FILTER,t.NEAREST),t.texParameteri(t.TEXTURE_2D_ARRAY,t.TEXTURE_MAG_FILTER,t.NEAREST),t.texStorage3D(t.TEXTURE_2D_ARRAY,1,t.RGBA8,A,N,3),Re.set(e,L),L},to=(e,n,r,s,l=!1,c=!1)=>{if(Oe)return;e.canvas.settle&&fn();let a=s!==void 0?s:e.lens(n),w=Xo.get(e);if(w||Xo.set(e,w={sent:[],box:"",still:0}),!a||a.width<2||a.height<2){w.clear||(zt(e),e.ctx.clearRect(0,0,e.canvas.width,e.canvas.height)),w.clear=!0,w.sent.length=0;return}if(!e.parts&&!po&&ze())return po=e.dirty=!0,Be();let y=Math.min(window.devicePixelRatio||1,2);if(mo.has(e)&&nr(e,Sn(a,e.button===!0&&!!pn.get(e)?.length,R(a,y)>0)))return;let G=`${a.left}|${a.top}|${a.width}|${a.height}`;if(G!==w.box){w.box=G;let x=e.canvas.style;x.left=`${a.left}px`,x.top=`${a.top}px`,x.width=`${a.width}px`,x.height=`${a.height}px`}let X=Math.max(2,Math.round(a.width*y)),Y=Math.max(2,Math.round(a.height*y));(e.canvas.width!==X||e.canvas.height!==Y)&&(zt(e),e.canvas.width=X,e.canvas.height=Y,w.sent.length=0);let A=a.unit,N=a.refraction,L=!0,W,re,Q=!1,ut=!!N&&N.front!==!1&&N.paint.length>1,Ge=oe(a,y),Je=N?.part?Hn(e,a,y,X,Y,Ge):null;if(N){W=v.get(e),W||v.set(e,W={back:{tex:null,w:0,h:0},front:{tex:null,w:0,h:0},w:0,h:0,skip:0,at:0,held:null,levels:!1,near:-1/0});let x=performance.now(),Ze=W.w===X&&W.h===Y&&W.skip===Ge,Gt=bn(W.held,Je);Te.active&&Math.abs(Te.x-a.screenX)<=a.width/2+H.reach&&Math.abs(Te.y-a.screenY)<=a.height/2+H.reach&&(W.near=x);let yn=c&&x-W.near>H.after;if(L=!r&&Ze&&Gt&&(l||yn||x-W.at<je),!L){let jn=Ge?Math.max(2,Math.ceil(X/2**Ge)):X,Kn=Ge?Math.max(2,Math.ceil(Y/2**Ge)):Y,ft=j(jn,Kn,ut?X:0,ut?Y:0,`${X}x${Y}`);ft.back.ctx.setTransform(1,0,0,1,0,0),ft.back.ctx.clearRect(0,0,jn,Kn),Ge?ft.back.ctx.setTransform(jn/a.width,0,0,Kn/a.height,0,0):ft.back.ctx.setTransform(y,0,0,y,0,0),ut&&ft.front&&(ft.front.ctx.setTransform(1,0,0,1,0,0),ft.front.ctx.clearRect(0,0,X,Y),ft.front.ctx.setTransform(y,0,0,y,0,0));let qa=Ze&&Gt&&(!ut||!!W.front.tex&&W.front.w===X&&W.front.h===Y),Zo=N.paint(ft.back.ctx,(ft.front??T).ctx,qa);L=(Zo===!1||Zo==="same")&&Ze&&Gt,Zo==="same"&&(W.at=x),L||(re=ft,Q=ut&&!(qa&&Zo==="back"),W.w=X,W.h=Y,W.skip=Ge,W.at=x)}}Ut.length=zn.length=kt.length=0;let qn=N?_((1-(a.face?.kitLight??N.frost))/.4):0,sn=a.strength*Math.max(0,a.tune?.mirror??1)*qn,Fe=!!a.face&&a.face.kitLight===void 0,Xt=Fe||sn>.001?a.reflection:void 0;if(n&&a.reflection&&!Xt){let x=K.get(e);x&&(x.due=!0)}let gt,Vn=!1,Pn,vo=-1;if(Xt){let x=K.get(e);x||(ge.fade>0&&ee(),K.set(e,x={pic:{tex:null,w:0,h:0},was:{tex:null,w:0,h:0},next:{tex:null,w:0,h:0},since:0,over:0,even:!1,dx:0,dy:0,glance:null,w:0,h:0,at:0,left:0,top:0,reach:0,due:!0,timer:0,busy:!1})),Pn=x;let Ze=x,Gt=_(Xt.height*ge.reach,Fe?84:ge.reachMin,Math.max(ge.reachMin,ge.reachMax,Fe?84:0)),yn=Math.max(2,Math.ceil((a.width+2*Gt)*Z)),jn=Math.max(2,Math.ceil((a.height+2*Gt)*Z)),Kn=performance.now();if((n||Xt.live&&r||x.w!==yn||x.h!==jn||x.reach!==Gt)&&(x.due=!0),!(x.due&&x.w&&e.around==="moving"&&!Xt.live)){if(x.due&&x.w&&De&&!Xt.live&&Kn-x.at<Ce)x.busy=!0;else if(x.due&&x.w&&Kn-x.at<be)x.timer||(x.timer=window.setTimeout(()=>{Ze.timer=0,K.get(e)===Ze&&(e.repaint=!0,Be())},be-(Kn-x.at)));else if(x.due){x.due=!1,(z.canvas.width!==yn||z.canvas.height!==jn)&&(z.canvas.width=yn,z.canvas.height=jn);let ft=z.ctx;ft.setTransform(1,0,0,1,0,0),ft.clearRect(0,0,yn,jn),ft.setTransform(Z,0,0,Z,Gt*Z,Gt*Z),Xt.paint(ft,Gt),gt=x,x.since&&Kn-x.since>=x.over&&pe(x);let qa=Math.max(0,Xt.live?Math.min(ge.fade,be):ge.fade),Zo=x.pic.tex!==null&&x.w===yn&&x.h===jn&&x.reach===Gt,Br=qa>0?St(z.canvas):null;Zo&&Br&&x.glance&&dt(Br,x.glance)&&ee()?(Vn=!0,x.since=Kn,x.over=qa,x.even=!!Xt.live,x.dx=(a.left-x.left)*Z/yn,x.dy=-(a.top-x.top)*Z/jn):Zo||(x.since=0),x.glance=Br,x.w=yn,x.h=jn,x.at=Kn,x.left=a.left,x.top=a.top,x.reach=Gt,P.push(x),L=!1}}if(x.since){L=!1;let ft=(Kn-x.since)/x.over;vo=ft>=1?1:x.even?ft:.5-.5*Math.cos(Math.PI*ft),ft<1&&tt.add(e)}C("uAroundBox",(x.left-a.left-x.reach)/A,(x.top-a.top-x.reach)/A,x.w/Z/A,x.h/Z/A),C("uAroundScale",Z*A),C("uReach",Gt/A)}else C("uAroundBox",0,0,1,1),C("uAroundScale",1),C("uReach",0);C("uTextured",N?1:0),C("uRefract",N?.refract??0),C("uMag",N?.magnify??0),C("uDisp",N?.dispersion??0),C("uBlurCenter",N?.blurCenter??0),C("uBlurEdge",N?.blurEdge??0),C("uBlurShift",Math.log2(Math.max(A*y/2.27,.001))),C("uFrost",N?.frost??0),C("uBackSkip",Ge),C("uFrostBlur",Math.max(0,N?.blur??0)/A),C("uFrostMix",_(N?.blurMix??1));let jo=Math.max(0,N?.radial??0);C("uRadial",jo&&jo*window.innerWidth/A,jo&&jo*window.innerHeight/A);let ln=N?.bezel&&N.bezel.depth>0?N.bezel:void 0;C("uBezel",ln?ln.depth/A:0,ln?ln.bend/A:0,ln?_(ln.zoom??1,.25,8):1,ln?Math.max(0,ln.split??0):0),C("uBezelShine",ln?_(ln.shine??0):0);let fe=a.face;if(fe||N?.tab||a.frame){let x=a.frame;C("uFrame",x?.shine??0,x?.sheen??0,x?.hairline??0,x?.hairlineCap??0),C("uFrameOn",_(x?.body??0),x?1:0),C("uTab",N?.tab?.lift??0,N?.tab?.size??0,N?.tab?.zoom??1,N?.tab?.dark?1:0),C("uFace",fe?.lift??0,fe?.gain??0,fe?.curve??0,fe?.saturation??0),C("uFaceBend",fe?.bezel??0,fe?.pull??0,_(fe?.dim??0),fe?.gamma??1),C("uFaceLight",fe?.shine??0,fe?.sheen??0,fe?.hairline??0,fe?.hairlineCap??0),C("uFaceMore",_(fe?.share??1),Math.max(0,fe?.frost??N?.blur??0)/A,Math.max(1,fe?.spread??3)/A);let Ze=fe?.tint;C("uFaceTint",Ze?.color[0]??0,Ze?.color[1]??0,Ze?.color[2]??0,_(Ze?.alpha??0)),C("uFaceMade",fe?.split??0,fe?.squircle?1:_(x?.body??0)),C("uFaceAim",fe?.kitLight!==void 0?-1:(fe?.follow??0)*ua(a).mix),C("uFaceCast",fe?.shadow.y??0,fe?.shadow.sigma??1,fe?.shadow.alpha??0,N?.tab?.px??1)}C("uCssPx",1/A),C("uSize",X,Y),C("uRoom",Math.max(0,a.room?.x??0)*y,Math.max(0,a.room?.top??0)*y),C("uUnit",A*y),C("uDevicePx",1/(A*y)),C("uCenter",a.cx/A,a.cy/A),C("uHalf",Math.max(a.hx/A,.5),Math.max(a.hy/A,.5));let ao=Math.max(0,Math.min(a.radius,a.hx-.5,a.hy-.5)/A);C("uRadius",ao);let ha=N?ln?ln.depth/A:a.band??0:0;C("uBand",ha);let Go=x=>Math.min(Math.max(x,ha),Math.max(0,(Math.min(a.hx,a.hy)-.5)/A));C("uFieldRadius",Go(ao));let[is,ls,cs,us]=a.corners?a.corners.map(x=>Math.max(0,Math.min(x,a.hx-.5,a.hy-.5)/A)):[ao,ao,ao,ao];C("uCorners",is,ls,cs,us),C("uFieldCorners",Go(is),Go(ls),Go(cs),Go(us)),C("uBodyX",a.bodyX/A),C("uDrop",(a.droplet?.x??0)/A,(a.droplet?.r??0)/A,(a.droplet?.k??0)/A);let ma=a.droplets,fs=ma?Math.min(Es.length,ma.length):0;C("uDropCount",fs);for(let x=0;x<fs;x++)C(Es[x],ma[x].x/A,ma[x].y/A,ma[x].r/A,ma[x].k/A);let _t=a.blob;C("uBlob",(_t?.x??0)/A,(_t?.y??0)/A,(_t?.hx??0)/A,(_t?.hy??0)/A),C("uBlobShape",(_t?.r??0)/A,(_t?.k??0)/A),C("uBlobNeck",(_t?.neck?.x??0)/A,(_t?.neck?.w??0)/A),C("uBlobFade",_t?.fade?.amount??0,_t?.fade?.reach??.5);let ro=_t?.material;C("uBlobMat",_(ro?.frost??0),Math.max(0,ro?.blur??0)/A,Math.max(.05,ro?.bendCurve??1.6),.35*Math.max(.05,ro?.bendDepth??1)),C("uBlobLine",Math.max(0,ro?.borderWidth??0)/A,_(ro?.borderAlpha??0),ro?1:0,_(ro?.borderShade??1));let Lr=ro?.color??a.color;C("uBlobLook",Lr[0],Lr[1],Lr[2],Math.max(0,ro?.saturation??a.tune?.saturation??1)),C("uBevel",Math.max(a.bevel,2));let Yn=a.tune??{};C("uRim",.55*a.strength*(Yn.rim??1)),C("uCaustic",.08*a.strength*(Yn.caustic??1)),C("uInner",.1*a.strength*(Yn.inner??1)),C("uTopRefl",.3*a.strength*(Yn.reflection??1)),C("uTopBase",.02*a.strength*(Yn.reflection??1)),C("uRimWidth",Math.max(.05,Yn.rimWidth??1)),C("uFresnel",.02*(Yn.fresnel??1));let ds=a.reflection?_(a.reflection.height*ge.reach,ge.reachMin,Math.max(ge.reachMin,ge.reachMax)):0,hi=Math.max(.01,ge.depth)*Math.max(1,Math.min(a.hx,a.hy,ds||1/0))/A;C("uMirror",_(ge.line)*sn,ge.band*sn,hi,_(ge.dim)),C("uSoft",Math.max(0,ge.soft)*ds/A);let Fr=Math.max(ge.near+ge.mid+ge.far,.001);C("uSeen",ge.near/Fr,ge.mid/Fr,ge.far/Fr,Math.max(0,ge.gain)),C("uBounce",Math.max(0,ge.bounce),_(ge.tint)*qn),C("uFall",Math.max(.05,ge.fall)),C("uUnder",Math.max(0,ge.under),Math.max(ge.under+.001,ge.underFull)),C("uBendCurve",Math.max(.05,Yn.bendCurve??1.6)),C("uEdgeBand",.35*Math.max(.05,Yn.bendDepth??1)),C("uSaturation",Math.max(0,Yn.saturation??1)),C("uFrostEdge",Math.max(.05,Yn.frostEdge??1)),C("uShadow",a.shadow*a.strength),C("uShadowSoft",a.shadowSoftness),C("uShadowOffset",a.shadowOffset),C("uShadowFlush",a.shadowFlush?1:0),C("uSurface",...a.surface),C("uColor",...a.color),C("uEdgeClear",a.edgeClear),C("uBorder",...a.border??a.color);let Ar=a.outline&&a.outline.alpha>0?Math.max(0,a.outline.width):0;C("uBorderWidth",a.border?(Math.max(0,a.borderWidth??1)+Ar)/A:0),C("uOutline",...a.outline?.color??a.color,Ar?_(a.outline.alpha):0),C("uOutlineWidth",Ar/A),C("uBorderAlpha",_(a.borderAlpha??1));let{aim:hs,mix:mi}=ua(a);C("uLightDir",Math.cos(hs),Math.sin(hs)),C("uLightMix",mi);let Mo=a.glow??Na(e);C("uGlow",(Mo?.x??0)/A,(Mo?.y??0)/A,(Mo?.r??0)/A,Math.max(0,Mo?.amount??0)),C("uGlowHalo",Mo?.halo?Mo.halo.around==="blob"&&_t?2:1:0,_(Mo?.halo?.amount??0)),C("uGlowBlob",_(Mo?.blob??1));let $e=Vt.get(e),Do=a.lightOf&&a.lightOf!==e?Vt.get(a.lightOf):void 0;if($e&&($e.lent=!!Do),Do)$e={...Do,x:Do.x+Do.sx-Do.bodyX-a.screenX,y:Do.y+Do.sy-a.screenY};else if(Jt.on&&a.pointerLight!==!1){if(!$e){let Ze=mt(e);$e={glow:{x:0,v:0},x:0,y:0,press:!1,key:!1,free:!!Ze&&getComputedStyle(Ze).pointerEvents==="none",sx:0,sy:0,hx:0,hy:0,bodyX:0,blob:null,onBlob:!1,lent:!1},Vt.set(e,$e)}$e.sx=a.screenX+a.bodyX,$e.sy=a.screenY,$e.hx=a.hx,$e.hy=a.hy,$e.bodyX=a.bodyX,$e.blob=_t?{x:_t.x,y:_t.y,hx:_t.hx,hy:_t.hy}:null;let x=$e.press||Ue.id!==-1&&Ga(e,$e)&&ar(e);x!==$e.press&&(st=!0,x&&($e.x=Ue.x-a.screenX,$e.y=Ue.y-a.screenY,$e.onBlob=Pa($e)&&(Math.abs(Ue.x-$e.sx)>$e.hx||Math.abs(Ue.y-$e.sy)>$e.hy))),$e.press=x}let $a=$e?sr($e,a):null;$a?C("uLight",$a[0]/A,$a[1]/A,$a[2]/A,$a[3]):C("uLight",0,0,1,0);let No=e.button===!0&&so.on?pn.get(e):void 0,Ko=No?Math.min(he,No.length/bo):0;C("uNearCount",Ko),Ko&&C("uNearFade",Math.max(.01,so.lightFade));for(let x=0;x<Ko;x++){let Ze=fa[x];for(let Gt=0;Gt<Ze.length;Gt++){let yn=x*bo+Gt*4;C(Ze[Gt],No[yn],No[yn+1],No[yn+2],No[yn+3])}C(da[x],No[x*bo+bo-2],No[x*bo+bo-1])}for(let x of a.shows??[])C("uShows",x.x,x.y,x.w,x.h);if(L&&w.sent.length===Ut.length&&Ut.every((x,Ze)=>x===w.sent[Ze]))return;w.still=!re&&a.face&&a.face.bezel>0&&(a.face.share??1)>=1&&!((N?.tab?.lift??0)>0)&&Xn(w.sent)?w.still+1:0,w.sent=Ut.slice(),w.clear=!1;let Jo=In(X,Y);t.activeTexture(t.TEXTURE0);let ur=!!N&&!ye(a,y,Ko);W&&re?W.held=h(W.back,re.back.canvas,!0,Je,ur,a.face?p.face:p.clear):t.bindTexture(t.TEXTURE_2D,W?.back.tex??Ve.back),W?.back.tex&&(ur&&!re&&!W.levels&&(t.generateMipmap(t.TEXTURE_2D),w.still=0),(ur||re)&&(W.levels=ur)),t.activeTexture(t.TEXTURE1),W&&re?.front&&Q?h(W.front,re.front.canvas,!1):t.bindTexture(t.TEXTURE_2D,ut&&W?.front.tex||Ve.front),gt&&Vn?([gt.pic,gt.was]=[gt.was,gt.pic],t.activeTexture(t.TEXTURE5),h(gt.next,z.canvas,!0)):gt&&(t.activeTexture(gt.since?t.TEXTURE5:t.TEXTURE2),h(gt.since?gt.next:gt.pic,z.canvas,!0)),Pn?.since&&(vo>=1?pe(Pn):I(Pn,vo)),t.activeTexture(t.TEXTURE2),t.bindTexture(t.TEXTURE_2D,Pn?.pic.tex||Ve.back);let Eo=R(a,y),ms=Eo?Math.ceil(X/Eo)+1:0,ps=Eo?Math.ceil(Y/Eo)+1:0,gs=Eo>0&&Ot(ms,ps),Qe=Dn(Sn(a,Ko>0,gs));if(!Qe)return ss(t.isContextLost()?void 0:null);_n(Qe),or(Qe);let bs=Re.get(e);bs&&!w.still&&(bs.colours=0);let xn=w.still>=Bt.after&&Qe.keptAt?Le(e,a,y,X,Y,Ko):void 0,Qo=xn?.colours===3;if(Qe.reads&&!Qo&&(t.uniform3f(Qe.keptAt,0,0,0),Qe.reads=!1),gs&&!Qo){let x=1/(Eo*$.w),Ze=1/(Eo*$.h);t.activeTexture(t.TEXTURE3),t.bindTexture(t.TEXTURE_2D,Ve.front),t.bindFramebuffer(t.FRAMEBUFFER,$.fbo),t.invalidateFramebuffer(t.FRAMEBUFFER,[t.COLOR_ATTACHMENT0]),t.viewport(0,0,ms,ps),t.uniform4f(Qe.frostPassAt,1,Eo,x,Ze),t.uniform2f(Qe.origin,0,0),t.drawArrays(t.TRIANGLES,0,3),t.bindFramebuffer(t.FRAMEBUFFER,null),t.bindTexture(t.TEXTURE_2D,$.tex),t.uniform4f(Qe.frostPassAt,2,Eo,x,Ze),Qe.frostPassHeld=2}else Qe.frostPassHeld&&(t.uniform4f(Qe.frostPassAt,0,1,0,0),Qe.frostPassHeld=0);xn&&!Qo&&(t.activeTexture(t.TEXTURE6),t.bindTexture(t.TEXTURE_2D_ARRAY,Ht),t.bindFramebuffer(t.FRAMEBUFFER,It),t.framebufferTextureLayer(t.FRAMEBUFFER,t.COLOR_ATTACHMENT0,xn.tex,0,xn.colours++),t.viewport(-xn.x,-xn.y,X,Y),t.uniform3f(Qe.keptAt,xn.colours,xn.x,xn.y),t.uniform2f(Qe.origin,-xn.x,-xn.y),t.drawArrays(t.TRIANGLES,0,3),t.bindFramebuffer(t.FRAMEBUFFER,null),Qe.reads=!0),(Qo||Qe.reads)&&(Qo&&(t.activeTexture(t.TEXTURE6),t.bindTexture(t.TEXTURE_2D_ARRAY,xn.tex)),t.uniform3f(Qe.keptAt,Qo?4:0,xn?.x??0,xn?.y??0),Qe.reads=Qo);let xs=ie(a,y,X,Y,Ko,!!Mo?.halo)??{x:0,y:0,w:X,h:Y},ys=a.shows?Wn(a.shows,xs,y):[xs];t.uniform2f(Qe.origin,Jo.x,Jo.y),t.viewport(Jo.x,Jo.y,X,Y),t.enable(t.SCISSOR_TEST);for(let x of ys)t.scissor(Jo.x+x.x,Jo.y+Y-x.y-x.h,x.w,x.h),t.drawArrays(t.TRIANGLES,0,3);t.disable(t.SCISSOR_TEST),Qe.warm=!0,Zn.push({v:e,...Jo,w:X,h:Y,only:ys}),e.canvas.settle=fn,e.drawn?.()},jt=new WeakSet,Pt=(...e)=>{try{to(...e)}catch(n){jt.has(e[0])||console.error("[liquid-glass] a glass could not be drawn",n),jt.add(e[0]);let r=[p.clear.canvas,p.face.canvas,z.canvas,ne];for(let s of F.values())for(let l of[s.back,s.front])l&&r.push(l.canvas);for(let s of r)s.width=s.height=0;p.clear=b(),p.face=b(),z=b(),ne=document.createElement("canvas"),we=ne.getContext("2d",{willReadFrequently:!0}),F.clear()}},Kt=new Set,Ha=e=>{let n=!1;for(let r of[...Kt])r(e)?n=!0:Kt.delete(r);return n},no=!1,yo=0,$o=e=>{let n=yo?Math.min((e-yo)/1e3,.03333333333333333):.016666666666666666;yo=e,no=Ha(n),no?requestAnimationFrame($o):yo=0},Wa=()=>{no||!Kt.size||(no=!0,requestAnimationFrame($o))},$n=0,qo=0,lr=e=>{if($n=0,Oe)return;for(let L of vt.keys()){let W=L.visible?Io(ue(L)):void 0;W?.ready===void 0&&W&&nt(W)&&O(W)}mo.clear();let n=qo?Math.min((e-qo)/1e3,1/30):1/60;qo=e;let r=qt.matches,s=Te.active&&!r?1:0,l=Te.mix;Te.mix+=(s-Te.mix)*Math.min(1,n*6),Math.abs(Te.mix-s)<.002&&(Te.mix=s);let c=Te.moved||Te.mix!==l,a=Te.slid;Te.moved=Te.slid=!1;let w=Te.mix!==s;De=He||w,Ha(n)&&(w=De=!0);let y=so.on;if(!y&&pn.size){for(let L of pn.keys())L.near=void 0,L.dirty=!0;pn.clear()}let G=[],X=!1,Y=!1,A=Wo;Wo=!1;for(let L of Lt){if(vt.size&&Rr(L,e)){L.visible&&(Y=!0);continue}let W=L.step(n,r),re=Ua(L,n,r),Q=W||re,ut=it(L,n,r),Ge=Da(L,n,r),Je=ut||Ge;(Q||Je)&&(w=De=!0);let qn=y&&L.button===!0;qn&&L.visible!==_a.has(L)&&(A=!0);let sn=tt.delete(L);if(!L.visible)continue;let Fe=L.repaint===!0;if(L.around==="changed"){let Vn=K.get(L);Vn&&X?Y=!0:(L.around=void 0,Vn&&(X=sn=Vn.due=!0))}let Xt=a&&!c&&rr(L),gt=c||a&&!Xt;if(Xt&&qn&&(A=!0),Q||Je||L.dirty||Fe||gt||sn){let Vn=!(Q||Je||L.dirty||Fe||gt),Pn=L.dirty;L.dirty=!1,L.repaint=!1;let vo=!(Q||Je||Pn||Fe);if(qn?G.push({v:L,refresh:Pn,repaint:Q||Pn||Fe,kept:Vn,lightOnly:vo}):Pt(L,Pn,Q||Pn||Fe,void 0,Vn,vo),Oe)return}}if(y&&(G.length||A)){let L=new Map;for(let Q of G)L.set(Q.v,Q.v.lens(Q.refresh));let{changed:W,regrouped:re}=Fn(L);for(let Q of G)Pt(Q.v,Q.refresh,Q.repaint||re.has(Q.v),L.get(Q.v),Q.kept,Q.lightOnly&&!W.has(Q.v)&&!re.has(Q.v));for(let Q of W)Q.visible&&!vt.has(Q)&&!G.some(ut=>ut.v===Q)&&Pt(Q,!1,re.has(Q),L.get(Q))}if(la(w),st&&(w=!0),st=!1,w)for(let L of P)L.busy=!0;if(P.length=0,He=w,w)Be();else{$n||(qo=0);let L=!1;for(let[W,re]of K)re.busy&&(re.busy=!1,re.due=!0,re.at=0,W.repaint=!0,L=!0);L&&Be()}(tt.size||Y)&&Be(),$n||go();let N=vt.size>0&&ze();en&&!N&&at(),en=N},Be=()=>{!$n&&!Oe&&($n=requestAnimationFrame(lr))},ct=()=>{for(let e of Lt)e.dirty=!0;Be()},rn=120,Et={at:0,timer:0,boxes:new Set,beside:new Set},Po=()=>{let e=rn-(performance.now()-Et.at);if(e>1){Et.timer=window.setTimeout(Po,e);return}Et.timer=0,Et.boxes.clear();let n=!1;for(let r of Et.beside)Lt.has(r)&&(r.around="changed",n=!0);Et.beside.clear(),n&&Be()};window.addEventListener("scroll",e=>{let n=e.target instanceof Element?e.target:null;if(!(!n||!K.size)){if(!Et.boxes.has(n)){Et.boxes.add(n);let r;for(let[s,l]of K){if(!s.visible||!l.w||Et.beside.has(s)||n.contains(s.canvas))continue;r??(r=n.getBoundingClientRect());let c=s.canvas.getBoundingClientRect();r.right>c.left-l.reach&&r.left<c.right+l.reach&&r.bottom>c.top-l.reach&&r.top<c.bottom+l.reach&&(Et.beside.add(s),s.around="moving")}}Et.at=e.timeStamp,Et.timer||(Et.timer=window.setTimeout(Po,rn))}},{passive:!0,capture:!0}),window.addEventListener("pointermove",e=>{e.pointerType==="mouse"&&(Te.x=e.clientX,Te.y=e.clientY,Te.active=!0,Te.moved=!0,Be())},{passive:!0}),document.documentElement.addEventListener("pointerleave",()=>{Te.active=!1,Te.moved=!0,Be()}),window.addEventListener("pointerdown",e=>{if(!Xe.on||e.button!==0||qt.matches||!(e.target instanceof Node)||Gr.has(e))return;let n=null,r=null;for(let c of Lt){let a=mt(c);if(!(c.pull!==!0||!a||!a.contains(e.target)||a.matches(':disabled, [data-disabled], [aria-disabled="true"]'))){if(mn.get(c)?.by)return;(!r||r.contains(a))&&(n=c,r=a)}}if(!n||!r)return;let s=Ao(n);if(!s.moved){let c=getComputedStyle(r).translate;s.own=!c||c==="none"?null:c.split(" ")}let l=Bo(r,s);s.by={id:e.pointerId,x:e.clientX,y:e.clientY,nowX:e.clientX,nowY:e.clientY,cx:l.x,cy:l.y,lastX:l.x,lastY:l.y,size:Math.max(r.offsetWidth,r.offsetHeight)},s.driftX=s.driftY=0,n.held=!0,Be()},{passive:!0,capture:!0}),window.addEventListener("pointermove",e=>{for(let n of mn.values())n.by?.id===e.pointerId&&(n.by.nowX=e.clientX,n.by.nowY=e.clientY,Be())},{passive:!0,capture:!0});let cr=e=>{for(let[n,r]of mn)r.by?.id===e.pointerId&&(Oa(n,r),Be())};window.addEventListener("pointerup",cr,{passive:!0,capture:!0}),window.addEventListener("pointercancel",cr,{passive:!0,capture:!0});let Vo=()=>{Te.moved=!0,Be()};window.addEventListener("pointermove",e=>{!Jt.on||e.pointerId!==Ue.id||(Ue.x=e.clientX,Ue.y=e.clientY,Ue.over=e.target,Te.slid=!0,Be())},{passive:!0,capture:!0}),window.addEventListener("pointerdown",e=>{!Jt.on||e.button!==0||Gr.has(e)||(Ue.x=e.clientX,Ue.y=e.clientY,Ue.over=e.target,Ue.id=e.pointerId,Vo())},{passive:!0,capture:!0});let Yo=e=>{if(e.pointerId===Ue.id){Ue.id=-1,Ue.over=null;for(let n of Vt.values())n.press=!1;Vo()}};window.addEventListener("pointerup",Yo,{passive:!0,capture:!0}),window.addEventListener("pointercancel",Yo,{passive:!0,capture:!0}),window.addEventListener("pointerdown",e=>{if(e.button!==0||Gr.has(e)||!(e.target instanceof Node))return;let n=e.target instanceof Element?e.target.closest(_o):null,r=n&&!n.matches('[data-disabled], [aria-disabled="true"]')?n:null,s=null,l=null;for(let a of Lt){let w=mt(a);!w||w.matches(':disabled, [data-disabled], [aria-disabled="true"]')||(a.button===!0||!!a.flash?!(a.pressArea??w).contains(e.target):!r||a.choices===!1||!a.visible||!w.contains(r))||(!l||l.contains(w))&&(s=a,l=w)}let c=s&&Ho(s,e.clientX,e.clientY,s.button===!0||s.flash?void 0:r??void 0);c&&(c.by=e.pointerId)},{passive:!0,capture:!0});let wo=e=>{for(let n of Ft.values())n.by===e.pointerId&&(n.by=-1,Be())};window.addEventListener("pointerup",wo,{passive:!0,capture:!0}),window.addEventListener("pointercancel",wo,{passive:!0,capture:!0});let oo=e=>{if(e.key!==" "&&e.key!=="Enter")return;let n=e.type==="keydown";if(n&&e.repeat)return;if(!n){for(let w of Ft.values())w.key=!1;return Be()}let r=document.activeElement;if(!r)return;let s=r.closest(_o),l=s&&!s.matches('[data-disabled], [aria-disabled="true"]')?s:null,c=null,a=null;for(let w of Lt){let y=mt(w);if(!(!y||y.matches(':disabled, [data-disabled], [aria-disabled="true"]')))if(w.button===!0){if(!r.contains(w.canvas))continue;let G=Ho(w);G&&(G.key=!0)}else l&&w.choices!==!1&&w.visible&&y.contains(l)&&(!a||a.contains(y))&&(c=w,a=y)}if(c&&l){let w=l.getBoundingClientRect(),y=Ho(c,w.left+w.width/2,w.top+w.height/2,l);y&&(y.key=!0)}Be()};window.addEventListener("keydown",oo,!0),window.addEventListener("keyup",oo,!0),window.addEventListener("focusout",()=>{for(let e of Ft.values())e.key=!1;Be()},!0);let Bn=e=>{if(e.key!==" "&&e.key!=="Enter")return;let n=e.type==="keydown";if(n&&(!Jt.on||e.repeat))return;let r=document.activeElement;for(let[s,l]of Vt){let c=n&&!l.free&&!!r&&r.contains(s.canvas);c&&!l.key&&!l.press&&(l.x=l.bodyX,l.y=0),l.key=c}Be()};window.addEventListener("keydown",Bn,!0),window.addEventListener("keyup",Bn,!0),window.addEventListener("focusout",()=>{for(let e of Vt.values())e.key=!1;Be()},!0),new MutationObserver(ct).observe(document.documentElement,{attributes:!0,attributeFilter:["class","data-theme","style"]}),new MutationObserver(ct).observe(document.body,{attributes:!0,attributeFilter:["data-theme"],subtree:!0}),window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change",ct),window.addEventListener("resize",ct,{passive:!0});let os=new WeakSet,as=()=>{let e=b();return e.canvas.width=e.canvas.height=1,e},kr=as(),rs=null;Ya=e=>{if(os.has(e))return!0;let n=t.getParameter(t.ACTIVE_TEXTURE);t.activeTexture(t.TEXTURE7),rs||t.bindTexture(t.TEXTURE_2D,rs=t.createTexture());try{return kr.ctx.drawImage(e,0,0,1,1,0,0,1,1),t.texImage2D(t.TEXTURE_2D,0,t.RGBA,t.RGBA,t.UNSIGNED_BYTE,kr.canvas),!t.isContextLost()}catch{return kr=as(),!1}finally{t.activeTexture(n)}};let ss=e=>{if(!Oe){Oe=!0,Ya=null;for(let{v:n}of Zn)delete n.canvas.settle;Zn.length=0;for(let n of Lt)n.lost(),n.ctx.clearRect(0,0,n.canvas.width,n.canvas.height);for(let[n,r]of mn){let s=mt(n);n.held=!1,s&&r.moved&&(s.style.translate=""),s&&r.scaled&&(s.style.scale="")}mn.clear(),Wa(),dr=e}};o.addEventListener("webglcontextlost",()=>ss(void 0));for(let e of Ei.splice(0))oa(e,!0);return d||oa([]),{prepare:oa,add:e=>{Lt.add(e),os.add(e.canvas),Wo=!0,e.parts&&(oa(e.parts),tr(e)&&vt.set(e,{since:0})),Be()},remove:e=>{e.canvas.settle&&fn(),delete e.canvas.shows,Lt.delete(e),go(),vt.delete(e)&&at(),Vt.delete(e),Ft.delete(e),e.button===!0&&(Wo=!0,Be()),pn.delete(e),_a.delete(e),e.near=void 0;let n=mn.get(e);if(n){mn.delete(e),e.held=!1;let l=mt(e);l&&n.moved&&(l.style.translate=""),l&&n.scaled&&(l.style.scale="")}let r=K.get(e);r&&(K.delete(e),tt.delete(e),clearTimeout(r.timer),t.deleteTexture(r.pic.tex),t.deleteTexture(r.was.tex),t.deleteTexture(r.next.tex)),Yt(e);let s=v.get(e);s&&(v.delete(e),t.deleteTexture(s.back.tex),t.deleteTexture(s.front.tex))},wake:Be,light:(e,n)=>{e.button===!0||n?.press?Ho(e,void 0,void 0,void 0,n?.on,n?.press===!0&&e.button!==!0,n?.brief):Ho(e,void 0,void 0,n?.on??mt(e)??void 0,void 0,!1,n?.brief)},lit:e=>(Ft.get(e)?.glow.x??0)>.004||(Vt.get(e)?.glow.x??0)>.004,drive:e=>(Kt.add(e),Oe?Wa():Be(),()=>{Kt.delete(e)}),awaits:e=>[...vt.keys()].some(n=>n.visible&&mt(n)===e),resolveColor:Ba}}var dr,Ya=null,Ei=[];var Ts=o=>(o.settle?.(),o);function ta(){return typeof window>"u"?null:(dr===void 0&&(dr=Mi()),dr)}var Si=["TopLeft","TopRight","BottomRight","BottomLeft"];function Rs(o,t,i){let d=o.borderRadius;if(d&&!d.includes("%")&&!d.includes(" ")&&!d.includes("/"))return Math.min(parseFloat(d)||0,t/2,i/2);let f=o.borderTopLeftRadius;return!f.includes("%")&&!f.includes(" ")&&f===o.borderTopRightRadius&&f===o.borderBottomRightRadius&&f===o.borderBottomLeftRadius?Math.min(parseFloat(f)||0,t/2,i/2):Si.map(m=>{let[b="0",E=b]=o[`border${m}Radius`].split(" ");return{x:Math.max(0,na(b,t)),y:Math.max(0,na(E,i))}})}var zs=o=>typeof o=="number"?o>0:o.some(t=>t.x>0&&t.y>0),Ti=(o,t)=>typeof o=="number"?Math.max(0,o-t):o.map(i=>({x:Math.max(0,i.x-t),y:Math.max(0,i.y-t)})),Ca=o=>!!o&&o!=="transparent"&&!/rgba\(.*,\s*0\)$/.test(o)&&!/\/\s*0\)$/.test(o);function Ro(o,t){let i=[],d=0,f=0;for(let m=0;m<o.length;m++){let b=o[m];b==="("?d++:b===")"?d--:b===t&&d===0&&(i.push(o.slice(f,m)),f=m+1)}return i.push(o.slice(f)),i.map(m=>m.trim()).filter(Boolean)}var na=(o,t)=>o.endsWith("%")?t*parseFloat(o)/100:parseFloat(o)||0;function Ma(o,t){if(!o)return t/2;let i=/^calc\(([-\d.]+)% ([+-]) ([\d.]+)px\)$/.exec(o);return i?t*Number(i[1])/100+(i[2]==="-"?-1:1)*Number(i[3]):/^-?[\d.]/.test(o)?na(o,t):o==="left"||o==="top"?0:o==="right"||o==="bottom"?t:t/2}function Xr(o,t,i){let[d,f,m,b]=Ro(o," ");return b?[d==="right"?t-Ma(f,t):Ma(f,t),m==="bottom"?i-Ma(b,i):Ma(b,i)]:((d==="top"||d==="bottom"||f==="left"||f==="right")&&([d,f]=[f,d]),[Ma(d,t),Ma(f,i)])}var Cs=new WeakMap,Ea=null;function Ta(o,t=""){let i=o instanceof HTMLCanvasElement;if(i&&Ya)return Ya(o);let d=i?void 0:Cs.get(o);if(d&&d.key===t)return d.ok;let f=!1;try{Ea??(Ea=Object.assign(document.createElement("canvas"),{width:1,height:1}).getContext("2d",{willReadFrequently:!0})),Ea&&(Ea.drawImage(o,0,0,1,1),Ea.getImageData(0,0,1,1),f=!0)}catch{Ea=null}return i||Cs.set(o,{key:t,ok:f}),f}var Or=new WeakMap;function _r(o,t){if(o.complete)return o.naturalWidth>0;if(!t)return!1;let i=Or.get(o);if(!i){let d=i=new Set;Or.set(o,d),o.addEventListener("load",()=>{Or.delete(o),d.forEach(f=>f())},{once:!0})}return i.add(t),!1}var Ri=o=>{try{let t=new URL(o,location.href);return t.protocol==="data:"||t.protocol==="blob:"||t.origin===location.origin}catch{return!1}},pr=new Map;function Is(o){let t=pr.get(o);return t||(pr.size>200&&pr.clear(),t=new Image,Ri(o)||(t.crossOrigin="anonymous"),t.decoding="async",t.src=o,pr.set(o,t)),t}function ks(o,t,i,d,f,m,b){let E=b.objectFit,M=f.w,p=f.h;if(E!=="fill"){let T=Math.min(f.w/i,f.h/d),k=E==="cover"?Math.max(f.w/i,f.h/d):E==="none"?1:E==="scale-down"?Math.min(1,T):T;M=i*k,p=d*k}let[u,h]=Xr(b.objectPosition,f.w-M,f.h-p),g=zs(m)||M>f.w+.5||p>f.h+.5;g&&(o.save(),o.beginPath(),o.roundRect(f.x,f.y,f.w,f.h,m),o.clip()),o.drawImage(t,f.x+u,f.y+h,M,p),g&&o.restore()}var Ls=new WeakMap,Fs=!1;function Ci(o,t,i,d,f,m){if(Fs)return;let b=`${i}|${m}|${Math.round(d.w)}x${Math.round(d.h)}`,E=Ls.get(t);if(!E||E.key!==b){let M=t.cloneNode(!0),p=[t,...t.querySelectorAll("*")],u=[M,...M.querySelectorAll("*")];p.forEach((g,T)=>{let k=getComputedStyle(g),F=u[T];F.removeAttribute("class"),F.style.fill=k.fill,F.style.stroke=k.stroke,F.style.animation="none"}),M.setAttribute("xmlns","http://www.w3.org/2000/svg"),M.setAttribute("width",String(d.w)),M.setAttribute("height",String(d.h)),M.style.color=i;let h=new Image;h.src=`data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(M))}`,E={key:b,image:h},Ls.set(t,E),t.querySelector(":not(g, path, circle, ellipse, rect, line, polyline, polygon, title)")||Hs.add(h)}_r(E.image,f)&&(Ta(E.image)?o.drawImage(E.image,d.x,d.y,d.w,d.h):Fs=!0)}function As(o,t){let i=[];for(let d of o){let f=Ro(d," "),m=[];for(;f.length&&/^-?[\d.]+(%|px)$/.test(f[f.length-1]);)m.unshift(f.pop());if(!f.length)continue;let b=f.join(" ").replace(/currentcolor/gi,t);m.length||i.push({color:b,at:null,px:!1});for(let E of m)i.push({color:b,at:parseFloat(E),px:E.endsWith("px")})}return i.length>1?i:null}function Xs(o,t){let i=/^url\((['"]?)(.*)\1\)$/.exec(o);if(i)return{kind:"url",src:i[2]};let d=/^(repeating-)?(linear|radial)-gradient\(([\s\S]*)\)$/.exec(o);if(!d)return null;let f=!!d[1],m=Ro(d[3],","),b=m[0]??"",E=b.replace(/\bin\s+[\w-]+(\s+\w+\s+hue)?/i,"").trim(),M=E===""&&b!=="";if(d[2]==="linear"){let k=Math.PI,F="",V=M;if(/^to\s/.test(E)){let j=/top/.test(E)?"t":/bottom/.test(E)?"b":"",me=/left/.test(E)?"l":/right/.test(E)?"r":"";j&&me?F=j+me:k={t:0,r:Math.PI/2,b:Math.PI,l:Math.PI*1.5}[j||me]??Math.PI,V=!0}else if(/^-?[\d.]+(deg|grad|rad|turn)$/.test(E)){let j=parseFloat(E);k=E.endsWith("turn")?j*Math.PI*2:E.endsWith("grad")?j*Math.PI/200:E.endsWith("rad")?j:j*Math.PI/180,V=!0}let J=As(V?m.slice(1):m,t);return J&&{kind:"linear",repeating:f,stops:J,angle:k,corner:F}}let p=M||/^(circle|ellipse|closest-|farthest-|at\s|-?[\d.]+(px|%))/.test(E),[u="",h="center"]=p?E.split(/\s*\bat\s+/):[],g=u.match(/-?[\d.]+(px|%)/g)??[],T=As(p?m.slice(1):m,t);return T&&{kind:"radial",repeating:f,stops:T,circle:/circle/.test(u)||g.length===1,extent:/(closest|farthest)-(side|corner)/.exec(u)?.[0]??"farthest-corner",size:g,at:h}}var gr=new Map;function ki(o){let t=o.backgroundImage,i=/currentcolor/i.test(t)?`${t}|${o.color}`:t,d=gr.get(i);return d||(gr.size>300&&gr.clear(),d=Ro(t,",").map(f=>Xs(f,o.color)),gr.set(i,d)),d}function Bs(o){let t=/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/.exec(o);if(t)return`rgba(${t[1]}, ${t[2]}, ${t[3]}, 0)`;let i=/^([a-z-]+\([^/)]+?)\s*(\/[^)]*)?\)$/.exec(o);return i?`${i[1]} / 0)`:o}function Ps(o,t,i,d=1){let f=o.map(u=>u.at===null?null:u.px?u.at/Math.max(t,1e-6):u.at/100);f[0]===null&&(f[0]=0),f[f.length-1]===null&&(f[f.length-1]=1);for(let u=1;u<f.length;u++){if(f[u]===null){let h=u;for(;f[h]===null;)h++;let g=f[u-1],T=Math.max(f[h],g);for(let k=u;k<h;k++)f[k]=g+(T-g)*(k-u+1)/(h-u+1)}f[u]=Math.max(f[u],f[u-1])}let m=[];o.forEach((u,h)=>{let g=f[h],T=o[h-1],k=o[h+1],F=!Ca(u.color),V=F&&!!T&&Ca(T.color),J=F&&!!k&&Ca(k.color);V&&m.push([g,Bs(T.color)]),J&&m.push([g,Bs(k.color)]),!V&&!J&&m.push([g,u.color])});let b=m[0][0],E=m[m.length-1][0],M=E-b;if(i&&M>1e-4){let u=Math.floor(-b/M),h=Math.ceil((d-b)/M)-u;if(h>200)return null;let g=m;m=[];for(let T=u;T<u+h;T++)for(let[k,F]of g)m.push([k+T*M,F]);b+=u*M,E=b+h*M}let p=Math.max(E-b,.02/Math.max(t,1e-6));return{from:b,to:b+p,stops:m.map(([u,h])=>[Math.min(1,Math.max(0,(u-b)/p)),h])}}var Gs=(o,t)=>{for(let[i,d]of t)Co(i),Co(d),o.addColorStop(i,d)};function _s(o,t,i,d){if(t.kind==="linear"){let k=t.angle;if(t.corner){let v=Math.atan2(d,i);k={tr:v,br:Math.PI-v,bl:Math.PI+v,tl:-v}[t.corner]??v}let F=Math.sin(k),V=Math.cos(k),J=Math.abs(i*F)+Math.abs(d*V),j=Ps(t.stops,J,t.repeating);if(!j)return;let me=v=>i/2+F*J*(v-.5),oe=v=>d/2-V*J*(v-.5),ye=o.createLinearGradient(me(j.from),oe(j.from),me(j.to),oe(j.to));Gs(ye,j.stops),o.fillStyle=ye,o.fillRect(0,0,i,d);return}let[f,m]=Xr(t.at,i,d),b=[Math.abs(f),Math.abs(i-f)],E=[Math.abs(m),Math.abs(d-m)],M=t.extent.startsWith("closest")?Math.min:Math.max,p=M(...b),u=M(...E);if(t.size.length?(p=na(t.size[0],i),u=t.size[1]?na(t.size[1],d):p):t.circle?p=u=t.extent.endsWith("corner")?Math.hypot(p,u):M(p,u):t.extent.endsWith("corner")&&(p*=Math.SQRT2,u*=Math.SQRT2),p<.01||u<.01)return;let h=Ps(t.stops,p,t.repeating,Math.hypot(Math.max(...b)/p,Math.max(...E)/u));if(!h)return;let g=Math.max(0,p*h.from),T=o.createRadialGradient(0,0,g,0,0,Math.max(p*h.to,g+.001));Gs(T,h.stops),o.save(),o.translate(f,m),o.scale(1,u/p),o.fillStyle=T,o.fillRect(-f,-m*p/u,i,d*p/u),o.restore()}function Li(o,t,i,d,f){let m=ki(t),b=Ro(t.backgroundSize,","),E=Ro(t.backgroundPosition,","),M=Ro(t.backgroundRepeat,",");for(let p=m.length-1;p>=0;p--){let u=m[p];if(!u)continue;let h=null,g=i.w,T=i.h;if(u.kind==="url"){if(h=Is(u.src),!_r(h,f)||!Ta(h))continue;g=h.naturalWidth,T=h.naturalHeight}let k=b[p%b.length]??"auto";if(k==="cover"||k==="contain"){let Ee=(k==="cover"?Math.max:Math.min)(i.w/g,i.h/T);g*=Ee,T*=Ee}else{let[Ee="auto",ve="auto"]=Ro(k," "),ne=g/T;Ee!=="auto"&&(g=na(Ee,i.w)),ve!=="auto"&&(T=na(ve,i.h)),h&&Ee!=="auto"&&ve==="auto"&&(T=g/ne),h&&Ee==="auto"&&ve!=="auto"&&(g=T*ne)}if(!(g>=.5&&T>=.5))continue;let[F,V]=Xr(E[p%E.length]??"0% 0%",i.w-g,i.h-T),J=M[p%M.length]??"repeat",[j,me=j]=J.split(" "),oe=J!=="repeat-y"&&j!=="no-repeat",ye=J!=="repeat-x"&&me!=="no-repeat",v=i.x+F,z=i.y+V,P=oe?Math.floor((d.x-v)/g):0,K=oe?Math.floor((d.x+d.w-v-.01)/g):0,Z=ye?Math.floor((d.y-z)/T):0,tt=ye?Math.floor((d.y+d.h-z-.01)/T):0;if(!((K-P+1)*(tt-Z+1)>400))try{for(let Ee=Z;Ee<=tt;Ee++)for(let ve=P;ve<=K;ve++)o.save(),o.translate(v+ve*g,z+Ee*T),h?o.drawImage(h,0,0,g,T):_s(o,u,g,T),o.restore()}catch{o.restore()}}}var Ra,Ir=o=>{o.restore(),Ra=void 0};function Fi(o,t,i,d,f,m,b,E){let M=t.textContent??"",p=M.replace(/\s+/g," ").trim();if(!p)return;E.selectNodeContents(t);let u=[...E.getClientRects()].filter(oe=>oe.width>.5);if(!u.some(b))return;let h=i.textTransform;h==="uppercase"?p=p.toLocaleUpperCase(m):h==="lowercase"?p=p.toLocaleLowerCase(m):h==="capitalize"&&(p=p.replace(/(^|\s)(\S)/g,(oe,ye,v)=>ye+v.toUpperCase()));let g=i.direction==="rtl";o.direction=g?"rtl":"ltr",o.textAlign="left",o.fillStyle=i.color,o.textBaseline="alphabetic";let T=`${i.fontStyle} ${i.fontWeight} ${i.fontSize} ${i.fontFamily}`,k=i.letterSpacing;if(Ra?.font!==T||Ra.spacing!==k){o.font=T,"letterSpacing"in o&&(o.letterSpacing=k==="normal"?"0px":k);let oe=o.measureText("Hg\u0130\u015F");Ra={font:T,spacing:k,ascent:oe.fontBoundingBoxAscent,descent:oe.fontBoundingBoxDescent,space:o.measureText(" ").width}}let{ascent:F,descent:V,space:J}=Ra,j=p.split(" "),me=0;return u.forEach((oe,ye)=>{let v="";if(ye===u.length-1)v=j.slice(me).join(" ");else for(;me<j.length;){let K=v?`${v} ${j[me]}`:j[me];if(v&&o.measureText(K).width>oe.width+1)break;v=K,me++}if(!v||!b(oe))return;let z=ye===0&&!g&&/^\s/.test(M)&&oe.width-o.measureText(v).width>J*.5?J:0,P=oe.top-f+(oe.height-(F+V))/2+F;o.fillText(v,oe.left-d+z,P)}),u}var io;function Ai(o,t,i,d){let f=o.getTransform(),m=f.a,b=f.d,E=Math.max(0,Math.floor(t.x*m+f.e)),M=Math.max(0,Math.floor(t.y*b+f.f)),p=Math.min(o.canvas.width,Math.ceil((t.x+t.w)*m+f.e))-E,u=Math.min(o.canvas.height,Math.ceil((t.y+t.h)*b+f.f))-M;if(p<1||u<1)return;let h=Math.ceil(d*m*3);io??(io=document.createElement("canvas")),io.width=p+2*h,io.height=u+2*h;let g=io.getContext("2d");g&&(g.imageSmoothingEnabled=!1,g.drawImage(o.canvas,E,M,p,u,h,h,p,u),g.drawImage(io,h,h,1,u,0,h,h,u),g.drawImage(io,h+p-1,h,1,u,h+p,h,h,u),g.drawImage(io,0,h,p+2*h,1,0,0,p+2*h,h),g.drawImage(io,0,h+u-1,p+2*h,1,0,h+u,p+2*h,h),o.save(),o.beginPath(),o.roundRect(t.x,t.y,t.w,t.h,i),o.clip(),o.setTransform(1,0,0,1,0,0),o.globalAlpha=1,o.clearRect(E,M,p,u),o.filter=`blur(${d*m}px)`,o.drawImage(io,E-h,M-h),o.restore())}function Bi(o,t){let i=o.maskImage||o.webkitMaskImage;if(!i||i==="none"||!i.includes("gradient(")||Ro(i,",").length!==1)return null;let d=o.maskSize||"auto",f=o.maskPosition||"0% 0%";if(d!=="auto"&&d!=="auto auto"||!/^(0%|0px) (0%|0px)$/.test(f))return null;let b=/gradient\(\s*(to\s+(left|right)\s*,|(90|270|-90)deg)/.test(i)?t.w:t.h,E=i.replace(/calc\(\s*(-?[\d.]+)%\s*([+-])\s*([\d.]+)px\s*\)/g,(p,u,h,g)=>`${b*Number(u)/100+(h==="-"?-1:1)*Number(g)}px`);if(E.includes("calc("))return null;let M=Xs(E,o.color);return M&&M.kind!=="url"?M:null}var Ur=[],ja=0;function Pi(o,t,i,d){let f=o.getTransform(),m=Math.max(0,Math.floor(t.x*f.a+f.e)),b=Math.max(0,Math.floor(t.y*f.d+f.f)),E=Math.min(o.canvas.width,Math.ceil((t.x+t.w)*f.a+f.e))-m,M=Math.min(o.canvas.height,Math.ceil((t.y+t.h)*f.d+f.f))-b;if(E<1||M<1)return;let p=Ur[ja]??(Ur[ja]=[document.createElement("canvas"),document.createElement("canvas")]),u=p.map(T=>(T.width=E,T.height=M,T.getContext("2d"))),[h,g]=u;if(!h||!g)return void d();h.drawImage(o.canvas,m,b,E,M,0,0,E,M),o.save(),o.beginPath(),o.rect(t.x,t.y,t.w,t.h),o.clip(),ja++;try{d()}finally{ja--,Ir(o)}g.drawImage(o.canvas,m,b,E,M,0,0,E,M);try{for(let[T,k]of[[h,"destination-out"],[g,"destination-in"]])T.globalCompositeOperation=k,T.setTransform(f.a,0,0,f.d,f.e-m+t.x*f.a,f.f-b+t.y*f.d),_s(T,i,t.w,t.h),T.setTransform(1,0,0,1,0,0),T.globalCompositeOperation="source-over"}catch{return}o.save(),o.setTransform(1,0,0,1,0,0),o.globalAlpha=1,o.filter="none",o.clearRect(m,b,E,M),o.drawImage(p[0],m,b),o.globalCompositeOperation="lighter",o.drawImage(p[1],m,b),o.restore()}var lo,ka=0,Hr=!1,Co=o=>{lo&&(lo[ka]!==o&&(lo[ka]=o,Hr=!1),ka++)},Hs=new WeakSet,Ds=o=>typeof o!="object"||o===null||Hs.has(o)?o:Array.isArray(o)?JSON.stringify(o):o instanceof CanvasGradient?"gradient":o.shows??NaN,xr,Ns;function Gi(){let o={};for(let[t,{value:i,get:d,set:f}]of Object.entries(Object.getOwnPropertyDescriptors(CanvasRenderingContext2D.prototype)))typeof i=="function"?o[t]=(...m)=>{Co(t);for(let b of m)Co(Ds(b));return i.apply(xr,m)}:d&&Object.defineProperty(o,t,{get:()=>d.call(xr),set:m=>{Co(t),Co(Ds(m)),f?.call(xr,m)}});return o}function Ws(o,t){return lo&&(lo.length=0),xr=o,lo=t,ka=0,Hr=!0,Co(document.documentElement.lang),document.fonts?.forEach(i=>{Co(i),Co(i.status)}),Ns??(Ns=Gi())}function $s(){let o=Hr&&lo?.length===ka;return lo&&(lo.length=ka),lo=void 0,o}function Di(o,t,i){let d=t!=="static",f=(d||i)&&o.zIndex!=="auto"&&parseInt(o.zIndex,10)||0;return f?[f<0?0:3,f]:[d||o.opacity!=="1"||o.transform!=="none"||o.filter!=="none"||o.isolation==="isolate"||(o.backdropFilter||"none")!=="none"?2:1,0]}function Ni(o,t){if(!o||o==="none")return null;let i=/^path\((?:[a-z-]+\s*,\s*)?["'](.*)["']\)$/s.exec(o);if(i){let F=new Path2D;return F.addPath(new Path2D(i[1]),new DOMMatrix().translate(t.x,t.y)),F}let d=/^inset\((.*)\)$/s.exec(o);if(!d)return null;let[f,m=""]=d[1].split(/\s+round\s+/),b=(F,V)=>F.endsWith("%")?parseFloat(F)/100*V:parseFloat(F)||0,E=f.trim().split(/\s+/),M=b(E[0],t.h),p=b(E[1]??E[0],t.w),u=b(E[2]??E[0],t.h),h=b(E[3]??E[1]??E[0],t.w),g=Math.max(0,t.w-h-p),T=Math.max(0,t.h-M-u),k=new Path2D;return k.roundRect(t.x+h,t.y+M,g,T,Math.min(m?b(m.trim().split(/\s+/)[0],Math.min(g,T)):0,g/2,T/2)),k}var Oi=["Top","Right","Bottom","Left"],Sa=(o,t)=>[2*o[0]-t[0],2*o[1]-t[1]],Os=o=>o.width<=0||o.height<=0||o.width<=1&&o.height<=1,zr;function Ui(o){if(zr?.of===o)return zr.is;let t;try{t=Intl.getCanonicalLocales(o)[0]}catch{}return zr={of:o,is:t},t}var Us=4;function qs(o){let t=(br??(br=document.createElement("canvas"))).getContext("2d");if(!t)return!1;br.width=br.height=1;let i=o.getBoundingClientRect(),d={pinned:[],touched:!1,loose:!1,text:!1,within:i};return La(t,document.body,{origin:i,region:i,skip:f=>f===o||f.hasAttribute("data-glass-skip"),found:d}),d.text}var br;function La(o,t,i){let{origin:d,region:f,pinnedIn:m,skip:b,onStale:E,cacheKey:M=document.documentElement.className,found:p,seen:u}=i,h=d.left,g=d.top,T=[],k=v=>!f||v.right>f.left&&v.left<f.right&&v.bottom>f.top&&v.top<f.bottom,F=Ui(document.documentElement.lang),V=document.createRange();Ra=void 0;let J=v=>{let z=u?.get(v);if(z)return z.rect;let P=v.getBoundingClientRect();return u?.set(v,{rect:P}),P},j=v=>{let z=u?.get(v);return z?z.style??(z.style=getComputedStyle(v)):getComputedStyle(v)},me=(v,z,P=!1,K=j(v),Z="",tt)=>{if(b?.(v))return;let Ee=K.display;if(Ee==="none"||K.visibility==="hidden")return;let ve=z*Number(K.opacity);if(ve<.01)return;if(Z==="fixed"||Z==="sticky"){T.push({element:v,opacity:z}),p?.pinned.push(v);return}let ne=()=>{let ee=[];if(K.contentVisibility==="hidden")return;let _e=v instanceof HTMLDetailsElement&&!v.open?v.querySelector(":scope > summary"):void 0;for(let pe of v.childNodes){if(_e!==void 0&&pe!==_e)continue;if(!(pe instanceof Element)){pe.nodeType===Node.TEXT_NODE&&/\S/.test(pe.nodeValue??"")&&ee.push({node:pe,childStyle:null,position:"",layer:1,z:0});continue}let I=J(pe),be=Os(I)||!k(I),Ce=I.width>0||I.height>0;if(be&&Ce&&!p)continue;let De=j(pe),He=De.position;be&&He!=="fixed"&&He!=="sticky"&&(Ce||De.display!=="contents")||ee.push({node:pe,childStyle:De,position:He,rect:I,layer:1,z:0})}if(ee.length>1){let pe=/flex|grid/.test(Ee);for(let I of ee)I.childStyle&&([I.layer,I.z]=Di(I.childStyle,I.position,pe));ee.sort((I,be)=>I.layer-be.layer||I.z-be.z)}for(let{node:pe,childStyle:I,position:be,rect:Ce}of ee)if(I)me(pe,ve,!1,I,be,Ce);else{o.globalAlpha=ve;let De=Fi(o,pe,K,h,g,F,k,V),He=p?.within;He&&!p.text&&De&&Ca(K.color)&&(p.text=De.some(Ve=>Math.min(Ve.right,He.right)-Math.max(Ve.left,He.left)>Us&&Math.min(Ve.bottom,He.bottom)-Math.max(Ve.top,He.top)>Us))}};if(Ee==="contents"){ne();return}let we=tt??J(v);if(Os(we)||!k(we))return;let St=K.backgroundImage;if(p){if(P)p.touched=!0;else if(!p.loose){let ee=v.style;p.loose=K.animationName!=="none"||St!=="none"&&K.backgroundAttachment.includes("fixed")||!!ee&&!!(ee.transform||ee.translate||ee.rotate||ee.scale)}}let dt={x:we.left-h,y:we.top-g,w:we.width,h:we.height},le=Ni(K.clipPath,dt);le&&(o.save(),o.clip(le));try{let ee=Bi(K,dt);ee?Pi(o,dt,ee,()=>ye(v,K,St,we,dt,ve,ne,Ee==="inline")):ye(v,K,St,we,dt,ve,ne,Ee==="inline")}finally{le&&Ir(o)}},oe=(v,z,P,K)=>{let Z=v.backgroundColor,tt=Ca(Z),Ee=z!=="none",ve=(tt||Ee)&&v.backgroundClip!=="text";if(ve&&tt&&(o.beginPath(),o.roundRect(P.x,P.y,P.w,P.h,K()),o.fillStyle=Z,o.fill()),ve&&Ee){let ne={...P};f&&(ne.x=Math.max(P.x,f.left-h),ne.y=Math.max(P.y,f.top-g),ne.w=Math.min(P.x+P.w,f.right-h)-ne.x,ne.h=Math.min(P.y+P.h,f.bottom-g)-ne.y);let we=v.backgroundAttachment.includes("fixed")?{x:-h,y:-g,w:innerWidth,h:innerHeight}:P;o.save(),o.beginPath(),o.roundRect(P.x,P.y,P.w,P.h,K()),o.clip(),Li(o,v,we,ne,E),o.restore()}if(v.borderWidth!=="0px"){let ne=Oi.map(I=>({width:parseFloat(v[`border${I}Width`])||0,line:v[`border${I}Style`],color:v[`border${I}Color`]})),[we,St,dt,le]=ne.map(I=>I.width),ee=ne.every(I=>I.width===we&&I.line===ne[0].line&&I.color===ne[0].color),_e=[[P.x,P.y],[P.x+P.w,P.y],[P.x+P.w,P.y+P.h],[P.x,P.y+P.h]],pe=[[P.x+le,P.y+we],[P.x+P.w-St,P.y+we],[P.x+P.w-St,P.y+P.h-dt],[P.x+le,P.y+P.h-dt]];ne.forEach(({width:I,line:be,color:Ce},De)=>{if(!(!(I>0)||be==="none"||!Ca(Ce)||ee&&De>0)){if(o.save(),o.beginPath(),ee)o.roundRect(P.x+I/2,P.y+I/2,P.w-I,P.h-I,Ti(K(),I/2));else{let[He,Ve,Ht,je]=[_e[De],_e[(De+1)%4],pe[(De+1)%4],pe[De]];zs(K())&&(o.roundRect(P.x,P.y,P.w,P.h,K()),o.clip(),o.beginPath());for(let[$,Ot]of[Sa(He,je),Sa(Ve,Ht),Sa(Ht,Ve),Sa(je,He)])o.lineTo($,Ot);o.clip(),o.beginPath();let H=[(He[0]+je[0])/2,(He[1]+je[1])/2],Tt=[(Ve[0]+Ht[0])/2,(Ve[1]+Ht[1])/2];o.moveTo(...Sa(H,Tt)),o.lineTo(...Sa(Tt,H))}o.lineWidth=I,o.strokeStyle=Ce,o.setLineDash(be==="dashed"?[4,3]:[]),o.stroke(),o.restore()}})}},ye=(v,z,P,K,Z,tt,Ee,ve)=>{let ne,we=()=>ne??(ne=Rs(z,K.width,K.height)),St=/blur\(([\d.]+)px\)/.exec(z.backdropFilter);St&&Ai(o,Z,we(),Number(St[1])),o.globalAlpha=tt;let dt=ve?v.getClientRects():void 0;if(dt&&dt.length>1){let ee=(z.boxDecorationBreak||z.getPropertyValue("-webkit-box-decoration-break"))==="clone",_e=z.direction==="rtl",pe=0;for(let be of dt)pe+=be.width;let I=0;for(let be of dt){let Ce={x:be.left-h,y:be.top-g,w:be.width,h:be.height};o.save(),o.beginPath(),o.rect(Ce.x,Ce.y,Ce.w,Ce.h),o.clip(),ee||(Ce.x-=_e?pe-I-be.width:I,Ce.w=pe),I+=be.width;let De;oe(z,P,Ce,()=>De??(De=Rs(z,Ce.w,Ce.h))),o.restore()}}else oe(z,P,Z,we);if(v instanceof SVGSVGElement){Ci(o,v,z.color,Z,E,M);return}if(v instanceof HTMLCanvasElement){v.settle?.(),v.width&&v.height&&Ta(v)&&o.drawImage(v,Z.x,Z.y,Z.w,Z.h);return}if(v instanceof HTMLImageElement){let ee=v.currentSrc||v.src;if(!ee)return;let _e=v.complete&&v.naturalWidth&&Ta(v,ee)?v:Is(ee);_r(_e,E)&&Ta(_e,ee)&&ks(o,_e,_e.naturalWidth,_e.naturalHeight,Z,we(),z);return}if(v instanceof HTMLVideoElement){v.readyState>=2&&v.videoWidth&&Ta(v,v.currentSrc)&&ks(o,v,v.videoWidth,v.videoHeight,Z,we(),z);return}if(!v.firstChild)return;let le=v!==t&&z.overflow!=="visible"&&v!==document.body&&v!==document.documentElement;le&&(o.save(),o.beginPath(),o.roundRect(Z.x,Z.y,Z.w,Z.h,we()),o.clip()),Ee(),le&&Ir(o)};me(t,1);for(let v=0;v<T.length;v++){if(m){let z=J(T[v].element);if(!(z.right>m.left&&z.left<m.right&&z.bottom>m.top&&z.top<m.bottom))continue}me(T[v].element,T[v].opacity,!0)}o.globalAlpha=1}function yr(o,t,i,d,f){La(o,t,{...f,origin:i,region:{left:i.left-d,top:i.top-d,right:i.left+i.width+d,bottom:i.top+i.height+d}})}var Ka={frosted:.29,clear:.55,hold:.35,fade:.5},Wr={dim:.35,busy:.25,frost:3},Vs={text:1.5,light:.5},$r={reading:.03,dim:.06,frost:1},Fa=16,Ys=384,Ja=(o,t,i)=>{let d=Math.min(1,Math.max(0,(i-o)/(t-o)));return d*d*(3-2*d)},js=o=>Ja(.1,.4,o.detail),vn;function Ks(o,t,i,d){vn===void 0&&(vn=document.createElement("canvas").getContext("2d",{willReadFrequently:!0}));let f=Math.max(2,Math.min(Ys,Math.round(t.w/i))),m=Math.max(2,Math.min(Ys,Math.round(t.h/i)));if(!vn)return null;(vn.canvas.width<f||vn.canvas.height<m)&&(vn.canvas.width=Math.max(vn.canvas.width,f),vn.canvas.height=Math.max(vn.canvas.height,m)),vn.fillStyle=d,vn.fillRect(0,0,f,m),vn.drawImage(o,t.x,t.y,t.w,t.h,0,0,f,m);let b;try{b=vn.getImageData(0,0,f,m).data}catch{return vn=void 0,null}let E=(F,V)=>{let J=(Math.min(m-1,V)*f+Math.min(f-1,F))*4;return(.2126*b[J]+.7152*b[J+1]+.0722*b[J+2])/255},M=0,p=0,u=0,h=0;for(let F=0;F<Fa;F++)for(let V=0;V<Fa;V++){let J=Math.abs(Math.sin(V*12.9898+F*78.233)*43758.5453)%1,j=Math.abs(Math.sin(V*39.3468+F*11.135)*43758.5453)%1,me=Math.floor((V+J)/Fa*f),oe=Math.floor((F+j)/Fa*m),ye=E(me,oe);h+=Math.abs((E(me+1,oe)+E(me+2,oe))/2-ye)+Math.abs((E(me,oe+1)+E(me,oe+2))/2-ye),M+=ye,p+=ye*ye,u+=ye>=.6?1:0}let g=Fa*Fa,T=Math.min(2,Math.max(1,1/i)),k=M/g;return{luma:k,contrast:Math.min(1,2*Math.sqrt(Math.max(0,p/g-k*k))),bright:u/g,detail:Math.min(1,2*h*T/g)}}var qr=o=>{let t=js(o);return{dim:Wr.dim*Ja(.3,.75,Math.max(o.luma,2*o.bright))+Wr.busy*t*Ja(.03,.2,o.bright),frost:Wr.frost*t}},Vr=(o,t)=>t==="light"?o.luma<.6||o.contrast>.32?"dark":"light":o.luma>.7&&o.contrast<.22?"light":"dark";function Js(o,t){let i=null,d=null,f=t?"dark":"light",m=t?1:0,b=0,E=M=>{if(!i)return!0;if(!o)return Object.keys(M).some(h=>Math.abs(M[h]-i[h])>$r.reading);let[p,u]=[qr(i),qr(M)];return Vr(M,f)!==Vr(i,f)||Math.abs(u.dim-p.dim)>=$r.dim||Math.abs(u.frost-p.frost)>=$r.frost};return{read:M=>E(M)?(i=M,!0):!1,step:(M,p)=>{if(!i)return!1;let u=!d,h=!1;if(!d||p)d=i;else if(d!==i){let g=1-Math.exp(-Math.min(M,.1)/(o?Ka.clear:Ka.frosted)),T={...d};for(let k of Object.keys(T))T[k]+=(i[k]-T[k])*g;h=Object.keys(T).some(k=>Math.abs(T[k]-i[k])>.004),d=h?T:i}if(o){let g=Vr(i,f);b=g===f?0:b+M,g!==f&&(u||p||b>=Ka.hold)&&(f=g,b=0);let T=f==="dark"?1:0;m=u||p?T:m<T?Math.min(T,m+M/Ka.fade):Math.max(T,m-M/Ka.fade),h||(h=m!==T||b>0)}return h},tone:()=>o&&i?f:null,apply:(M,p=null)=>{if(!d)return;let u=js(d);if(o){let T=qr(d);M.frost=Math.max(M.frost??0,Math.round(T.frost/1.5)*1.5);let k=p?p==="light"?1:0:m;M.dim=T.dim*k*k*(3-2*k);return}let h=Math.round(u*12)/64;M.lift=M.lift*(1-h)+((p?p==="light":t)?0:h),M.gain*=1-h,M.curve*=1-h,M.saturation*=1-h;let g=d.luma*(1-u)*(1-Ja(.1,.4,d.contrast));M.shadow={...M.shadow,alpha:Math.min(1,M.shadow.alpha*(1+Vs.text*u)*(1-Vs.light*Ja(.6,.95,g)))}}}}var zi=Oo(null);function wr(o,t="liquid"){let i=Uo(zi);return o??i??t}var ko={frost:10,light:{gamma:1.4,lift:128/255,gain:.55,curve:.06,saturation:1.2,shine:.198,sheen:.099,hairline:.38,hairlineCap:.3},dark:{gamma:.8,lift:30/255,gain:.83,curve:.405,saturation:1.3,shine:.275,sheen:.0825,hairline:.46,hairlineCap:0},shadow:{control:{y:7,sigma:2.2,alpha:.012},panel:{y:8,sigma:12,alpha:.06},floating:{y:8,sigma:24,alpha:.12},floatingDark:{y:8,sigma:24,alpha:.18}}},Qa={bezel:.36,pull:1.3,split:.22,light:{shine:.165,sheen:.099,hairline:.34,hairlineCap:.3},dark:{shine:.22,sheen:.0825,hairline:.34,hairlineCap:0}};function jr(o,t){if(t<.45)return null;let i=.2126*o[0]+.7152*o[1]+.0722*o[2];return i<.52?"light":i>.78?"dark":null}function Qs(o,t=1){let{shine:i,sheen:d,hairline:f,hairlineCap:m}=o?ko.dark:ko.light;return{shine:i,sheen:d,hairline:f,hairlineCap:m,body:t}}var Yr={follow:1,shine:1.5,dark:{gain:.62,curve:.34}};function vr(o,t,i,d,f=!1,m=.5){let b=d?ko.dark:ko.light,E=Math.max(1,Math.min(t,i)),M=_((E-64)/96),{control:p,panel:u,floating:h,floatingDark:g}=ko.shadow,T=o==="hybrid",k=o==="clear",F=o==="frosted"?_(m)-.5:0,V=1-(d?.3:.5)*F;return{...F?{...b,lift:d?b.lift:_(b.lift*(1+.5*F)),gain:b.gain*V,curve:b.curve*V,saturation:b.saturation*(1-.4*F)}:b,...F?{frost:ko.frost*(1+.8*F)}:void 0,...k?{frost:0,lift:0,gain:1,curve:0,saturation:1,split:Qa.split}:void 0,...T&&d?Yr.dark:void 0,shine:b.shine*(T?Yr.shine:1),...k?d?Qa.dark:Qa.light:void 0,dark:d,follow:T&&!d?Yr.follow:void 0,...T&&d?{kitLight:.6,hairline:0}:void 0,bezel:Math.min(20,E*(k?Qa.bezel:.25)),pull:Math.min(k?Qa.pull:1,120/E),shadow:f?d?g:h:{y:de(p.y,u.y,M),sigma:de(p.sigma,u.sigma,M),alpha:de(p.alpha,u.alpha,M)}}}var Zs=1.08,Ii=1.04,ei=.08,Xi=6,_i=.25,Qr=new WeakMap,ai=o=>Qr.get(o)?.(),Zr=new WeakMap,ri=(o,t,i,d)=>Zr.get(o)?.(t,i,d),Za={tint:.85,blur:3,in:14,out:7,after:500},Hi=200,ti=.16,ni=.15,Mr={x:24,y:20},er={amount:.5,in:30,out:5,even:4,back:12},Er={after:120,apart:50},oi=0,si=0;function Wi(o,t){let i=()=>{let d=Math.max(oi,si+Er.after)-performance.now();if(d>0)return o(window.setTimeout(i,d));oi=performance.now()+Er.apart,o(0),t()};o(window.setTimeout(i,Er.after))}var Kr=24,Jr=128,es=`
${Ss}
/* Layered, so a utility class on the host (absolute, fixed) still wins over relative. */
@layer components{:where([data-glass-host]){position:relative;isolation:isolate}}
/* Unlayered on purpose: once the glass draws, it must beat the host's own fill utilities. */
/* No grey flash on a tap: the glass answers the press itself. */
[data-glass-host],[data-glass-anchor]{-webkit-tap-highlight-color:transparent}
[data-glass-host][data-glass-ready]{background:transparent!important;border-color:transparent!important;box-shadow:none!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}
/* Focus as an outline: the reset above clears box-shadow, focus rings included, and forced colors draws no shadows. Unlayered, so it beats a host's outline-none. */
[data-glass-host]:focus-visible{outline:2px solid #3291FF;outline-offset:2px}
@keyframes glass-marquee{to{transform:translateX(-50%)}}
[data-glass-marquee]{animation:glass-marquee var(--glass-marquee-duration,5s) linear infinite}
/* Swapped labels and icons rise from a soft blur; a check draws itself in. */
@keyframes glass-in{from{opacity:0;filter:blur(3px);transform:translateY(4px)}}
[data-glass-in]{animation:glass-in var(--glass-swap-time,.38s) var(--glass-swap-ease,cubic-bezier(.2,.8,.2,1)) both}
/* What a button says changes letter by letter, each letter out of a blur and the dark (GlassSwap). */
@keyframes glass-letter{from{opacity:0;filter:blur(10px) brightness(0)}}
[data-glass-letter]{animation:glass-letter var(--glass-letter-time,.4s) var(--glass-letter-ease,ease-out) both;animation-delay:calc(var(--glass-c,0) * .01s)}
@keyframes glass-draw{from{stroke-dashoffset:25}}
[data-glass-draw]{stroke-dasharray:25;animation:glass-draw .42s cubic-bezier(.65,0,.35,1) .12s both}
@keyframes glass-spin{to{transform:rotate(1turn)}}
[data-glass-spin]{animation:glass-spin .8s linear infinite}
[data-glass-ready] [data-glass-fallback]{visibility:hidden}
/* A hidden fallback stops moving too. Its marquee ran on unseen, on the main thread, and made the browser work out the page's layers again on every frame of anything else on the page. */
[data-glass-ready] [data-glass-fallback] [data-glass-marquee]{animation:none}
/* Reduced motion keeps what is not movement: a swap fades, a spinner breathes instead of turning. */
@keyframes glass-fade{from{opacity:0}}
@keyframes glass-breathe{50%{opacity:.35}}
@media (prefers-reduced-motion:reduce){[data-glass-marquee],[data-glass-draw]{animation:none}[data-glass-in],[data-glass-letter]{animation:glass-fade .15s ease-out both}[data-glass-spin]{animation:glass-breathe 1.6s ease-in-out infinite}}
`;function ts(){return wn("style",{href:"liquid-glass",precedence:"default"},es)}function ii({material:o="clear",droplet:t="none",tint:i,blur:d,backdrop:f,live:m=!1,slack:b=0,except:E,trigger:M,disabled:p=!1,swell:u=!0,flash:h=0,pulse:g,pulseHold:T,pull:k=!0,restHeight:F,optics:V,surface:J,darkSurface:j,look:me,floating:oe=!1}){let ye=wr(J==="clear"?void 0:J),v=J==="clear"?J:ye,z=o==="clear"&&v!=="liquid"?v:null,P=z&&(j??z),K=z==="frosted"||z==="clear"?me:void 0,Z=K?.amount??.5,tt=K?.color??"",Ee=!!K?.adaptive,ve=!!K,ne=i??.6,we=d??0,St=!z&&i===void 0&&d===void 0&&V?.dark?.tint===void 0,dt=Dt(null),le=Dt(t);le.current=t;let ee=Math.max(0,typeof b=="number"?b:b.x??0),_e=Math.max(0,typeof b=="number"?b:b.y??0),pe=typeof b=="object"&&!!b.fixedWidth,I=Dt({tint:ne,blur:we,covers:St,optics:V,restHeight:F,surfaced:z,surfacedDark:P,floating:oe,amount:Z,dye:tt,adaptive:Ee,squircle:ve});I.current={tint:ne,blur:we,covers:St,optics:V,restHeight:F,surfaced:z,surfacedDark:P,floating:oe,amount:Z,dye:tt,adaptive:Ee,squircle:ve};let be=Dt(null);Gn(()=>be.current?.(),[t,ne,we,St,V,F,z,P,oe,Z,tt,Ee,ve]);let Ce=Dt(null),De=Dt(T);De.current=T;let He=Dt(null),Ve=Dt(t);Gn(()=>{let je=Ve.current;Ve.current=t,je!==t&&je!=="none"&&t!=="none"&&He.current?.()},[t]);let Ht=Dt(g);return Gn(()=>{Object.is(Ht.current,g)||(Ht.current=g,Ce.current?.())},[g]),Gn(()=>{let je=dt.current,H=je?.parentElement,Tt=je?.getContext("2d"),$=p?null:ta();if(!je||!H||!Tt||!$)return;let Ot=o==="clear",D=0,se=0,Qt=!1,We=null,co=null,cn=[1,1,1],Rt=[[1,1,1],[1,1,1]],bt=null,Mn=1,uo=null,xt=!1,Zt,nt=1,fo=!1,ot=!1,En=!1,Dn=!1,_n=!1,R={canvas:document.createElement("canvas"),ctx:null,key:"",at:0,stale:!0,fill:"",notes:[],taken:0,others:0,changes:0,size:"",lx:0,ly:0,sx:0,sy:0,pinned:[],painted:[],pins:[],rigid:!1,ex:0,ey:0,a:1,d:1,e:0,f:0,box:{left:0,top:0,right:0,bottom:0},read:"",scrolled:!1,timer:0,near:void 0},Sn={x:0,v:0},Ct={x:0,v:0},Wt={x:0,v:0},Nn={x:1,v:0},yt={x:0,v:0},ce=[],On=[],S=(B,Se,xe,Ne)=>{let Ke=`${Se.toFixed(1)}|${xe.toFixed(3)}|${Ne.toFixed(3)}`;if(On[B]===Ke)return;On[B]=Ke;let Ie=ce[B].el.style;Ie.setProperty("--glass-drop-x",`${Se.toFixed(1)}px`),Ie.setProperty("--glass-drop-size",xe.toFixed(3)),Ie.setProperty("--glass-drop-out",Ne.toFixed(3))},U=0,O=0,q=0,te=0,Me=[],ae=0,Pe=0,ke=0,ht=!1,qe=()=>{ht=!1,Dn?(Ct.v+=Mr.x,Wt.v+=Mr.y):ke=ti},Ye=0,ze=0,en="",un="",Tn="",tn=0,wt=B=>{en!==B&&(en=B,B?H.style.setProperty("--glass-bend",B):H.style.removeProperty("--glass-bend"))},$t=()=>1+2*Xi/Math.max(D,1),at=0,Rn=null,ho=0,oa=B=>{B||Rn===null?(clearTimeout(ho),ho=0,Rn===null&&(at=B?1:0),Rn!==(B?1:0)&&(B||Rn!==null)&&(ue.dirty=!0),Rn=B?1:0,B&&$.wake()):Rn&&!ho&&(ho=window.setTimeout(()=>{ho=0,Rn=0,$.wake()},Za.after))},Un=null,vt="",mo=0,zo=0,po=null,Aa="",aa=!1,tr=B=>{clearTimeout(zo);let Se=performance.now(),xe=mo+Hi-Se;if(xe>0){zo=window.setTimeout(()=>tr(B),xe);return}mo=Se;let Ne=`${R.changes}|${B.x}|${B.y}|${D}|${se}|${B.a}|${B.d}|${R.fill}`;Un&&Ne!==Aa&&(Aa=Ne,po=Ks(R.canvas,{x:B.x,y:B.y,w:D*B.a,h:se*B.d},B.a,R.fill)),!(!po||!Un?.read(po))&&(aa=!0,ue.dirty=!0,$.wake())},Io=()=>{let B=Zt&&jr(Zt.color,Zt.alpha),Se=B?B==="light"?"dark":"light":Un?.tone()??(xt?"dark":"light");H.dataset.glassTone!==Se&&(H.dataset.glassTone=Se)},ue={canvas:je,ctx:Tt,dirty:!0,visible:!1,button:u,flash:h,pull:k&&u,grow:1,step:(B,Se)=>{let xe=Rn??0,Ne=at!==xe;Ne&&(at+=(xe-at)*Math.min(1,B*(xe?Za.in:Za.out)),(Se||Math.abs(xe-at)<.004)&&(at=xe,ue.dirty=!0));let Ke=!!Un?.step(B,Se);if(Un&&(Ke||aa)&&(Io(),ue.dirty=!0),aa=Ke,Se){Sn.x=Ct.x=Wt.x=Sn.v=Ct.v=Wt.v=0,yt.x=Qt&&le.current==="apart"?1:0,yt.v=0;for(let qt of Me)qt.x=yt.x,qt.v=0;return ae=yt.x?0:1,ze=Dn?1:0,Pe=ke=Ye=0,ht=!1,wt(""),Nn.x=1,ue.grow=1,nt!==1&&(ue.dirty=!0),nt=1,!1}let Ie=Pe>0;Pe=Math.max(0,Pe-B);let Mt=ke>0;ke=Math.max(0,ke-B);let zt=Dn||Ie||Mt?1:0,fn=En||u&&ue.held===!0||Ie,eo=fn?Math.min(Zs,$t()):zt?Math.min(Ii,$t()):1,dn=et(Sn,fn?1:0,Nt.press,B),Cn=et(Ct,zt,Nt.hoverX,B),hn=et(Wt,zt,Nt.hoverY,B),ia=et(Nn,eo,Nt.press,B),In=le.current==="apart"&&ue.visible&&!En,la=ce.length>0,on=Qt?et(yt,In?1:0,la?In?Nt.budBody:Nt.budIn:In?Nt.dropletOut:Nt.dropletIn,B):!1;te=la&&In?te+B:0;for(let qt=0;qt<ce.length;qt++){let Oe=In&&te>=Qn.wait+(qt?Qn.lead+(qt-1)*Qn.stagger:0);(et(Me[qt]??(Me[qt]={x:0,v:0}),Oe?1:0,Oe?Nt.budOut:Nt.budIn,B)||In&&!Oe)&&(on=!0)}ae=_(ae+(In?-1:1)*B*12),ht&&(In||yt.x<ni)&&qe(),Ye=_(Ye+((Ie?1:0)-Ye)*Math.min(1,B*(Ie?er.in:er.out))),!Ie&&Ye<.004&&(Ye=0),ze=_(ze+(zt-ze)*Math.min(1,B*(zt>ze?er.even:er.back)));let kn=Ye*er.amount*2*ei;wt(Ye?`${(1+kn*(Ct.x-ze)*se/Math.max(D,1)).toFixed(4)} ${(1+kn*(Wt.x-ze)).toFixed(4)}`:""),ue.grow=Nn.x;let go=1-nt>.004;return nt=go?nt+(1-nt)*Math.min(1,B*14):1,dn||Cn||hn||ia||on||Ie||Mt||ht||Ye>0||go||Ne||Ke||Ot&&m&&ue.visible},lens:B=>{if(B){D=H.offsetWidth,se=H.offsetHeight;let Ae=getComputedStyle(H),gn=ie=>ie.endsWith("%")?Math.min(D,se)*parseFloat(ie)/100:parseFloat(ie)||0,lt=gn(Ae.borderTopLeftRadius);We=lt>=Math.min(D,se)/2-.5?null:lt;let Ln=[lt,gn(Ae.borderTopRightRadius),gn(Ae.borderBottomRightRadius),gn(Ae.borderBottomLeftRadius)];co=We!==null&&Ln.some(ie=>Math.abs(ie-lt)>.01)?Ln:null;let Fn=Qt,An=le.current==="none"?[]:[...H.children].filter(ie=>ie.hasAttribute("data-glass-drop"));Qt=An.length>0;let Hn=An.length===1?An[0].dataset.glassDrop:"",bn=Hn==="above"||Hn==="beside";ce=An.length>1||bn?An.map(ie=>({x:ie.offsetLeft+H.clientLeft+ie.offsetWidth/2-D/2,y:ie.offsetTop+H.clientTop+ie.offsetHeight/2-se/2,r:ie.offsetWidth/2,el:ie})).sort((ie,Wn)=>ie.x-Wn.x).slice(0,4):[],On.length=0,U=ce.length>1?Math.max(0,D/2-(ce[0].x-ce[0].r-Math.max(0,ce[1].x-ce[1].r-ce[0].x-ce[0].r))):0,O=Hn==="above"?Math.max(0,-se/2-(ce[0].y-ce[0].r)):0,q=Hn!=="beside"?0:ce[0].x<0?-Math.max(0,-D/2-(ce[0].x-ce[0].r)):Math.max(0,ce[0].x+ce[0].r-D/2),Qt!==Fn&&$.wake();let pt=$.resolveColor(wa(H.parentElement));if(cn=[pt[0],pt[1],pt[2]],Ot){let ie=I.current.optics,Wn=.2126*cn[0]+.7152*cn[1]+.0722*cn[2],Bt=ie?.tintColor||getComputedStyle(H).getPropertyValue("--glass-tint").trim()||(Wn>.5?"":ie?.dark?.tintColor??""),Re=Bt?$.resolveColor(Bt):null,It=Re?[Re[0],Re[1],Re[2]]:Wn>.5?[1,1,1]:[0,0,0];xt=(.2126*It[0]+.7152*It[1]+.0722*It[2]>.5?"light":"dark")==="dark";let{dye:xo,adaptive:Xn,surfaced:Yt}=I.current,Le=xo?$.resolveColor(xo):null;Zt=Le?{color:[Le[0],Le[1],Le[2]],alpha:Le[3]}:void 0;let to=Xn?`${Yt}:${xt}`:"";to!==vt&&(vt=to,Un=to?Js(Yt==="clear",xt):null,to&&(R.stale=!0),mo=0),Io(),Rt=[It,It];let jt=xt?{...ie,...ie?.dark}:ie,Pt=jt?.borderColor&&(jt.borderAlpha??0)>0?$.resolveColor(jt.borderColor):null;bt=Pt?[[Pt[0],Pt[1],Pt[2]],[Pt[0],Pt[1],Pt[2]]]:null,Mn=Pt?_((jt?.borderAlpha??0)*Pt[3]):1;let Kt=(jt?.outlineAlpha??0)>0?$.resolveColor(jt?.outlineColor||"#000000"):null;uo=Kt?{color:[Kt[0],Kt[1],Kt[2]],alpha:_((jt?.outlineAlpha??0)*Kt[3])}:null,nt=1,ot=!0}else{let ie="glassReady"in H.dataset,Wn=H.style.transition;H.style.transition="none",ie&&delete H.dataset.glassReady;let Bt=getComputedStyle(H),Re=$.resolveColor(Bt.backgroundColor),It=Bt.borderTopStyle==="solid"&&parseFloat(Bt.borderTopWidth)||0,an=$.resolveColor(Bt.borderTopColor),xo=Bt.backgroundImage!=="none"||Bt.borderTopStyle!=="solid"&&Bt.borderTopStyle!=="none";ie&&(H.dataset.glassReady="",getComputedStyle(H).backgroundColor),H.style.transition=Wn;let Xn=ea(cn,[Re[0],Re[1],Re[2]],Re[3]),Yt=It>0&&an[3]>.02?ea(Xn,[an[0],an[1],an[2]],an[3]):null;fo=xo||Re[3]<.02&&!Yt;let Le=ot?ea(Rt[0],Rt[1],nt):Xn,to=ot&&bt?ea(bt[0],bt[1],nt):Yt??Xn,jt=ot&&(Le.some((Pt,Kt)=>Math.abs(Pt-Xn[Kt])>.004)||!!bt!=!!Yt);Rt=[Le,Xn],bt=Yt?[to,Yt]:null,nt=jt?0:1,ot=!0,jt&&$.wake()}}if(D<2||se<2)return null;if(fo)return _n&&(_n=!1,delete H.dataset.glassReady),null;let Se=_(Sn.x,-.12,1.15),xe=Math.max(.5,Nn.x),Ne=de(1,Math.min(Zs,$t()),Se)/xe,Ke=se*ei/xe,Ie=ce.length>0,Mt=Qt?_(yt.x,0,Ie?1.2:1.06):0,zt=Ie?U*Mt:se*(1+_i)*Mt,fn=O*(1-Mt),eo=Math.abs(q)*(1-Mt),dn=Math.sign(q),Cn=Math.max(1,I.current.restHeight??se),hn=se/2*Ne+Ke*Wt.x,ia=(D/2-se/2)*Ne+Ke*de(Ct.x-Wt.x,Ct.x*.5,Jn(0,.15,Mt)),In=Ie?Math.ceil((ce[ce.length-1].x-(D/2-U))*Qn.overshoot)+2:0,la=Math.max(D/2*Ne+Ke*Ct.x,!Ie&&Mt>.001?ia+hn:0),on=ue.pulled?.sx??1,kn=ue.pulled?.sy??1,go=tn>0?tn:on===1&&kn===1?0:Math.max(D,se)<=Xe.smallUntil?Xe.smallStretchMax:Xe.stretchMax,qt=u?Math.ceil(Nr(se)/4)+3:0,Oe=I.current.optics,ca=(Oe?.shadow??1)>0,Lo=(u?34:34*.6)*Math.max(.05,Oe?.shadowSoftness??1)*1.5,Cr=((u?22:22*.5)*Math.max(0,Oe?.shadowOffset??1)*1.6+Lo)/va,Fo=ca&&(Oe?.shadowSoftness??1)>1?Math.ceil(Cn*Lo/va)+8:0,Ba=Oe?.bendMode!=="bezel"?0:Oe.bendDepth===void 0?Math.min(.3*Math.min(D,se),36):_(Oe.bendDepth)*Math.min(D,se)/2,Te=Ba>0?{depth:Ba,bend:(Oe?.refraction??2)*.5*Ba,zoom:Oe?.zoom,split:.2*Math.max(0,Oe?.dispersion??.6),shine:Oe?.rimShine}:void 0,Ue=Te&&Te.bend<0?Math.ceil(-Te.bend)+2:0,Vt=xt?I.current.surfacedDark:I.current.surfaced,st=Vt&&Vt!=="liquid"?vr(Vt,D,Cn,xt,I.current.floating,I.current.amount):void 0;st&&I.current.squircle&&(st.squircle=!0,st.tint=Zt,Un?.apply(st,Zt&&jr(Zt.color,Zt.alpha)));let mt=st?Math.ceil(2.5*Math.max(ko.frost,st.frost??0,st.shadow.sigma))+2:0,Pa=!st&&Oe?.frame?Qs(xt):void 0,Ga=Pa?pe?14:26:0,ar=Ae=>Math.max(8,mt,Ga,Math.ceil(la*(1+Ae)-D/2+2),qt,In,Fo,Ue,q?Math.ceil(Math.abs(q))+10:0),rr=Ae=>Math.max(10,mt,Ga,Math.ceil(hn*(1+Ae)-se/2+2),qt,Math.ceil(Fo/3),Ue,O?Math.ceil(O)+10:0),it=ar(go),_o=rr(go),Ft=Math.max(st?mt+st.shadow.y:ca?Math.round(Cn*Math.max(.8,Cr+.08)+4)+(Fo?8:0):_o,Ue),At=_o+(ee>0||_e>0?(Kr-(Math.ceil(se)+_o+Ft)%Kr)%Kr:0),Ho=go?{x:it-ar(0),top:_o-rr(0)}:void 0,Da=ee>0&&!pe?(Jr-(Math.ceil(D)+2*it)%Jr)%Jr:0,Na=`${it+D/2}px ${At+se/2}px`,mn=on===1&&kn===1?"":`${(1/on).toFixed(6)} ${(1/kn).toFixed(6)}`;(mn!==un||mn&&Na!==Tn)&&(je.style.transformOrigin=Tn=Na,je.style.scale=un=mn);let Ao=H.getBoundingClientRect(),Bo=_(Sn.x),Oa=Cn/va,Ua=de(va*.42,62,Bo),ua=We===null?999:We*(hn/(se/2)),sr=co?co.map(Ae=>Ae*(hn/(se/2))):void 0,{optics:he,covers:fa}=I.current,da=fa||st?.kitLight!==void 0?at:0,bo=da?de(I.current.tint,Math.max(I.current.tint,Za.tint),da):I.current.tint,za=da?de(I.current.blur,Math.max(I.current.blur,Za.blur),da):I.current.blur,ir=_(xt?he?.dark?.tint??bo:bo);st?.kitLight!==void 0&&(st.kitLight=ir);let Ia=Math.max(_(he?.light??1,0,3),1e-4),Xa=se*.34*kn*Jn(0,.15,Mt)*(1-Jn(.8,1,Mt)),pn=Math.hypot(hn*kn,zt*Ne*on/2)-hn*kn,_a=Ie?ce.flatMap((Ae,gn)=>{let lt=Math.min(Me[gn]?.x??0,1+Qn.overshoot),Ln=de(Qn.seed,1,Jn(0,Math.min(1,Qn.grown+gn*Qn.grownStep),lt)),Fn=de(de(ce[0].x,Ae.x,_(Qn.from)),Ae.x,lt);if(S(gn,Fn-Ae.x,Ln,_(lt)),lt<=.001)return[];let An=Cn*Qn.softness*Jn(0,.15,lt)*(1-Jn(.8,1,lt));return[{x:Fn,y:Ae.y+fn/2,r:Ae.r*Ln,k:An*(1-.6*ae)}]}):void 0,Wo=B?new Map:void 0;return{left:-it-H.clientLeft,top:-At-H.clientTop,width:D+2*it+Da,height:se+At+Ft,room:Ho,unit:Oa,cx:it+D/2,cy:At+se/2-fn/2,hx:((D/2-zt/2)*Ne+Ke*Ct.x)*on+eo/2,hy:hn*kn+fn/2,radius:ua,corners:sr,bodyX:-zt/2*Ne*on+dn*eo/2,droplets:_a,droplet:!Ie&&Mt>.001?{x:ia*on,r:hn*kn,k:de(Xa,Math.min(Xa,4*pn),ae)}:void 0,bevel:(We===null?Ua:Math.min(Ua,ua/Oa*1.2))*Math.max(.05,he?.bevel??1),band:We===null||Qt?void 0:Ua*.35*Math.max(.05,he?.bendDepth??1),face:st,frame:Pa,shadow:.12*de(.55,1,Bo)*Math.max(0,he?.shadow??1)/Ia,shadowSoftness:34*de(.6,1,Bo)*Math.max(.05,he?.shadowSoftness??1),shadowOffset:22*de(.5,1,Bo)*Math.max(0,he?.shadowOffset??1),shadowFlush:he?.shadowFlush,strength:Ia,tune:he&&{rim:he.rim,rimWidth:he.rimWidth,fresnel:he.fresnel,inner:he.inner,reflection:he.reflection,caustic:he.caustic,mirror:he.mirror,bendCurve:he.bendCurve,bendDepth:he.bendDepth,saturation:he.saturation,frostEdge:he.frostEdge},color:ea(Rt[0],Rt[1],nt),border:bt?ea(bt[0],bt[1],nt):void 0,borderAlpha:Ot?Mn:void 0,borderWidth:Ot?he?.borderWidth:void 0,outline:Ot&&uo?{...uo,width:Math.max(0,he?.outlineWidth??1)}:void 0,surface:cn,edgeClear:.2,cursorLight:he?.cursorLight??!0,pointerLight:he?.pointerLight??!0,reflection:Ot?{height:Cn,live:m,paint:(Ae,gn)=>{let lt=H.getBoundingClientRect(),Ln={left:lt.left+(lt.width-D)/2-it,top:lt.top+(lt.height-se)/2-At,width:D+2*it+Da,height:se+At+Ft};yr(Ae,(f?H.closest(f):null)??document.body,Ln,gn,{skip:Fn=>Fn===H||Fn.hasAttribute("data-glass-skip")||!!E&&Fn.matches(E),onStale:nn,seen:Wo})}}:void 0,refraction:Ot?{front:!1,paint:(Ae,gn,lt)=>{Ae.translate(it,At);let Ln=mr(cn),Fn=Ln!==R.fill;R.fill=Ln;let An=(f?H.closest(f):null)??document.body,Hn=H.getBoundingClientRect(),bn=Hn.left+(Hn.width-D)/2,pt=Hn.top+(Hn.height-se)/2,ie=Ae.canvas,Wn=`${ie.width}:${ie.height}:${Math.round(bn*2)}:${Math.round(pt*2)}:${Math.round(scrollX)}:${Math.round(scrollY)}`,Bt=performance.now();R.ctx||(R.ctx=R.canvas.getContext("2d"));let Re={left:bn-it,top:pt-At,right:bn+D+it,bottom:pt+se+Ft},It=bn-R.lx+scrollX-R.sx,an=pt-R.ly+scrollY-R.sy,xo=R.pinned.filter(ct=>{let rn=ct.getBoundingClientRect();return rn.width>0&&rn.height>0&&rn.right>Re.left&&rn.left<Re.right&&rn.bottom>Re.top&&rn.top<Re.bottom}),Xn=scrollX===R.sx&&scrollY===R.sy?xo.every(ct=>R.painted.includes(ct)):R.rigid&&!xo.length&&!R.pins.some(ct=>ct.right>It-it&&ct.left<It+D+it&&ct.bottom>an-At&&ct.top<an+se+Ft),Yt=!m&&Xn&&R.size===`${ie.width}:${ie.height}`&&Math.abs(It)<.05&&Math.abs(an)<.05,Le=Ae.getTransform(),to=Wn!==R.key,jt=!m&&R.ex+R.ey>0&&Xn&&Le.a===R.a&&Le.d===R.d&&It-it>R.box.left-.05&&an-At>R.box.top-.05&&It+D+it<R.box.right+.05&&an+se+Ft<R.box.bottom+.05,Pt=R.scrolled;R.scrolled=!1,R.near!==ue.near&&(R.near=ue.near,R.stale=!0);let Kt=Bt-R.at>(m?12:120),Ha=Yt&&Pt,no=!1,yo=!!R.ctx&&(R.stale||(jt?Fn:to&&!Yt||Kt&&!Ha));if(clearTimeout(R.timer),R.timer=0,R.ctx&&yo){R.stale=!1,R.key=Wn,R.at=Bt,R.size=`${ie.width}:${ie.height}`,R.lx=bn,R.ly=pt,R.sx=scrollX,R.sy=scrollY;let ct=m?0:ee,rn=m?0:_e,Et=Math.round(ct*Le.a),Po=Math.round(rn*Le.d);R.ex=Et,R.ey=Po,R.a=Le.a,R.d=Le.d,R.e=Le.e,R.f=Le.f,R.box={left:-it-ct,top:-At-rn,right:D+it+ct,bottom:se+Ft+rn};let cr={left:Re.left-ct,top:Re.top-rn,right:Re.right+ct,bottom:Re.bottom+rn};(R.canvas.width!==ie.width+2*Et||R.canvas.height!==ie.height+2*Po)&&(R.canvas.width=ie.width+2*Et,R.canvas.height=ie.height+2*Po);let Vo=R.others<4||R.taken%24<2;R.taken++,Vo||(R.notes.length=0);let Yo=Vo?Ws(R.ctx,R.notes):R.ctx;Yo.setTransform(1,0,0,1,0,0),Yo.clearRect(0,0,R.canvas.width,R.canvas.height),Yo.setTransform(Le.a,Le.b,Le.c,Le.d,Le.e+Et,Le.f+Po);let wo={pinned:[],touched:!1,loose:!1,text:!1,within:{left:bn,top:pt,right:bn+D,bottom:pt+se}};La(Yo,An,{origin:{left:bn,top:pt},region:cr,pinnedIn:Re,skip:oo=>oo===H||oo.hasAttribute("data-glass-skip")||!!ue.near?.includes(oo)||!!E&&oo.matches(E),onStale:()=>{R.stale=!0,ue.dirty=!0,$.wake()},found:wo,seen:Wo}),no=Vo&&$s(),Vo&&(R.others=no?0:R.others+1),no||R.changes++,(I.current.covers||I.current.surfaced==="hybrid")&&oa(wo.text),Un&&tr({x:Le.e+Et,y:Le.f+Po,a:Le.a,d:Le.d}),R.pinned=wo.pinned,R.rigid=!wo.loose,R.painted=[],R.pins=[];for(let oo of wo.touched?wo.pinned:[]){let Bn=oo.getBoundingClientRect();Bn.width>0&&Bn.height>0&&Bn.right>Re.left&&Bn.left<Re.right&&Bn.bottom>Re.top&&Bn.top<Re.bottom&&(R.painted.push(oo),R.pins.push({left:Bn.left-bn,top:Bn.top-pt,right:Bn.right-bn,bottom:Bn.bottom-pt}))}}let $o=jt&&!yo,Wa=$o?-Math.round(R.ex+R.a*It+R.e-Le.e):-R.ex,$n=$o?-Math.round(R.ey+R.d*an+R.f-Le.f):-R.ey,qo=`${ie.width}:${ie.height}:${Wa}:${$n}`,lr=qo!==R.read;R.read=qo;let Be=Fn||lr||yo&&!no;return(Be||!lt)&&(Ae.fillStyle=Ln,Ae.fillRect(-it,-At,D+2*it+Da,se+At+Ft),Ae.save(),Ae.setTransform(1,0,0,1,0,0),Ae.drawImage(R.canvas,Wa,$n),Ae.restore()),($o?!Yt||!Pt&&Bt-R.at>Er.after:Ha&&Kt&&!yo)&&Wi(ct=>R.timer=ct,()=>{R.stale=!0,ue.repaint=!0,$.wake()}),$o&&lr&&(si=Bt),Be||no&&"same"},refract:de(44,37,Bo)*Math.max(0,he?.refraction??1),magnify:Math.max(0,he?.magnify??0),dispersion:Math.max(0,he?.dispersion??.12),blurCenter:Math.max(0,he?.clearBlur??.35),blurEdge:Math.max(0,he?.clearBlurEdge??2.2),frost:st?0:ir,blur:st?st.frost??ko.frost:za,blurMix:he?.frostMix,radial:he?.bendMode==="radial"?.065*Math.max(0,he?.refraction??1):void 0,bezel:Te}:void 0,screenX:Ao.left+Ao.width/2,screenY:Ao.top+Ao.height/2,scale:Ao.width/Math.max(D*on,.001)}},drawn:()=>{_n||(_n=!0,H.dataset.glassReady="")},lost:()=>{delete H.dataset.glassReady,_n||delete H.dataset.glassTone,ue.grow=1}},ra=()=>H.matches(":disabled, [aria-disabled='true']"),nn=()=>{ue.dirty=!0,$.wake()};be.current=nn,He.current=()=>{!u||H.matches(":disabled")||(Qt&&le.current==="merged"&&yt.x>=ni?ht=!0:qe(),nn())},Ce.current=()=>{!u||H.matches(":disabled")||(Dn&&(Ct.v+=Mr.x,Wt.v+=Mr.y),Pe=Math.max(0,De.current??ti),$.light(ue),nn())},Qr.set(H,()=>{$.light(ue),nn()}),Zr.set(H,(B,Se,xe)=>{tn!==xe&&(ue.dirty=!0),tn=xe,ue.pulled={x:0,y:0,sx:B,sy:Se},ue.repaint=!0,$.wake()});let Rr=()=>{Qr.delete(H),Zr.delete(H)},nr=()=>{!u||ra()||(En=!0,$.wake())},sa=()=>{En=!1,$.wake()},Ut=B=>{!u||B.pointerType!=="mouse"||ra()||(Dn=!0,nn())},zn=()=>{En=!1,Dn=!1,nn()},kt=(M?H.closest(M):null)??H;kt!==H&&(ue.pressArea=kt),kt.addEventListener("pointerdown",nr),kt.addEventListener("pointerup",sa),kt.addEventListener("pointercancel",sa),kt.addEventListener("pointerenter",Ut),kt.addEventListener("pointerleave",zn);let C=new IntersectionObserver(B=>{let Se=B[B.length-1];ue.visible=Se.isIntersecting;let{width:xe,height:Ne}=Se.boundingClientRect;Ot&&ue.parts&&!ue.parts.includes("pass")&&xe*Ne*Math.min(window.devicePixelRatio||1,2)**2>=12e4&&$.prepare(ue.parts=[...ue.parts,"pass"]),nn()});C.observe(H);let or=new ResizeObserver(nn);or.observe(H),H.addEventListener("glass-measure",nn);let Xo=new MutationObserver(nn);Xo.observe(H,{childList:!0,attributes:!0,attributeFilter:["class","disabled","aria-pressed","aria-checked","aria-selected","aria-expanded","data-state"]});let Lt=B=>{let Se=B.target instanceof Element?B.target:null;if(!Se)R.scrolled=!0;else if(Se.contains(H))R.stale=!0;else{let xe=Se.getBoundingClientRect(),Ne=je.getBoundingClientRect();if(!(xe.right>Ne.left&&xe.left<Ne.right&&xe.bottom>Ne.top&&xe.top<Ne.bottom))return}ue.repaint=!0,$.wake()};Ot&&addEventListener("scroll",Lt,{passive:!0,capture:!0});let rt=[];if(Ot){let{surfaced:B,surfacedDark:Se,optics:xe,squircle:Ne,restHeight:Ke}=I.current,Ie=!1;if(B==="hybrid"){let[fn,eo,dn]=$.resolveColor(wa(H.parentElement));Ie=.2126*fn+.7152*eo+.0722*dn<=.5}let Mt=Ie?Se:B,zt=!!Mt&&Mt!=="liquid";zt?rt.push("face"):xe?.frame&&rt.push("frame"),zt&&Ie&&rt.push("lit"),!zt&&xe?.bendMode&&xe.bendMode!=="edge"&&rt.push("bend"),(Ne||xe?.frame||xe?.bendMode||Ke!==void 0)&&rt.push("pass")}let Zn=le.current==="merged"&&!!H.querySelector(':scope > :is([data-glass-drop="beside"], [data-glass-drop="above"])');return ue.parts=le.current==="apart"||Zn?[...rt,"drops"]:rt,$.add(ue),le.current==="merged"&&!Zn&&$.prepare([...rt,"drops"],!0),()=>{$.remove(ue),clearTimeout(R.timer),clearTimeout(ho),clearTimeout(zo),Tt.clearRect(0,0,je.width,je.height),C.disconnect(),or.disconnect(),H.removeEventListener("glass-measure",nn),Xo.disconnect(),removeEventListener("scroll",Lt,{capture:!0}),kt.removeEventListener("pointerdown",nr),kt.removeEventListener("pointerup",sa),kt.removeEventListener("pointercancel",sa),kt.removeEventListener("pointerenter",Ut),kt.removeEventListener("pointerleave",zn),delete H.dataset.glassReady,delete H.dataset.glassTone,H.style.removeProperty("--glass-bend");for(let B of ce)for(let Se of["--glass-drop-x","--glass-drop-size","--glass-drop-out"])B.el.style.removeProperty(Se);je.style.scale="",be.current=null,Ce.current=null,He.current=null,Rr()}},[o,f,m,ee,_e,pe,E,M,p,u,h,k]),wn(So,null,wn(ts,null),wn("canvas",{ref:dt,"aria-hidden":!0,style:{position:"absolute",zIndex:-1,maxWidth:"none",pointerEvents:"none",width:0,height:0}}))}var ns=80,Sr=ns*1.35/120,$i=.12,qi=.35,Vi=100,Yi=80;function li(o,t,i){let d=getComputedStyle(o).borderTopLeftRadius;return d.endsWith("%")?Math.min(t,i)*parseFloat(d)/100:parseFloat(d)||0}var ci=new WeakMap;function ui(o,t,i,d,f,m,b,E){let M=ci.get(t);M||ci.set(t,M=new Map);let p=M.get(i);if(!p){let u=t.cloneNode(!0);u.removeAttribute("class"),u.setAttribute("xmlns","http://www.w3.org/2000/svg"),u.setAttribute("width",String(m)),u.setAttribute("height",String(b)),u.style.color=i,p=new Image,p.onload=E,p.src=`data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(u))}`,M.set(i,p)}p.complete&&p.naturalWidth&&o.drawImage(p,d,f,m,b)}var Tr=o=>!!o&&o!=="transparent"&&!/rgba\(.*,\s*0\)$/.test(o)&&!/\/\s*0\)$/.test(o);function ji(o,t,i,d,f,m){let b=i.getBoundingClientRect(),E=document.createRange(),M=(u,h)=>{if(h!=="uppercase"&&h!=="lowercase")return u;let g;try{g=Intl.getCanonicalLocales(document.documentElement.lang)[0]}catch{}return h==="uppercase"?u.toLocaleUpperCase(g):u.toLocaleLowerCase(g)},p=u=>{if(u instanceof HTMLCanvasElement||u.hasAttribute("data-glass-highlight"))return;let h=getComputedStyle(u);if(h.display==="none"||h.visibility==="hidden")return;let g=u.getBoundingClientRect(),T=g.left-b.left,k=g.top-b.top;if(u instanceof SVGSVGElement){if(g.width<1||g.height<1)return;o&&ui(o,u,f(h.color),T,k,g.width,g.height,m),t&&ui(t,u,d,T,k,g.width,g.height,m);return}if(o&&h.display!=="contents"&&g.width>1&&g.height>1){let F=h.backgroundColor,V=h.borderTopStyle==="none"?0:parseFloat(h.borderTopWidth)||0,J=V>0?h.borderTopColor:"",j=Tr(F)||Tr(J)?Math.min(parseFloat(h.borderTopLeftRadius)||0,g.width/2,g.height/2):0;Tr(F)&&(o.beginPath(),o.roundRect(T,k,g.width,g.height,j),o.fillStyle=F,o.fill()),Tr(J)&&(o.beginPath(),o.roundRect(T+V/2,k+V/2,g.width-V,g.height-V,Math.max(0,j-V/2)),o.lineWidth=V,o.strokeStyle=J,o.stroke())}for(let F of u.childNodes)if(F instanceof Element)p(F);else if(F.nodeType===Node.TEXT_NODE&&F.textContent?.trim()){E.selectNodeContents(F);let V=E.getBoundingClientRect();if(V.width<1)continue;let J=M(F.textContent.trim(),h.textTransform);for(let j of[o,t]){if(!j)continue;j.font=`${h.fontStyle} ${h.fontWeight} ${h.fontSize} ${h.fontFamily}`,j.letterSpacing=h.letterSpacing==="normal"?"0px":h.letterSpacing,j.textAlign="left",j.textBaseline="alphabetic";let me=j.measureText(J);j.fillStyle=j===o?f(h.color):d,j.fillText(J,V.left-b.left,V.top-b.top+(V.height-me.fontBoundingBoxAscent-me.fontBoundingBoxDescent)/2+me.fontBoundingBoxAscent)}}};p(i)}function fi({value:o,orientation:t,disabled:i=!1,surface:d}){let f=wr(d),m=f!=="liquid",b=f==="frosted",E=Dt(null),M=Dt(null);return Gn(()=>{let p=E.current,u=p?.parentElement,h=p?.getContext("2d"),g=i?null:ta();if(!p||!u||!h||!g)return;let T=window.matchMedia("(prefers-reduced-motion: reduce)"),k=null,F=!1,V=!1,J=!1,j=-1,me=!1,oe=null,ye=null,v=!1,z=!1,P=0,K=0,Z=null,tt=[0,0,0],Ee=[1,1,1],ve="white",ne=[1,1,1],we=S=>{let[U,O,q]=S.map(te=>te<=.04045?te/12.92:((te+.055)/1.055)**2.4);return .2126*U+.7152*O+.0722*q},St=S=>{let U=g.resolveColor(S),O=we([0,1,2].map(te=>de(ne[te],U[te],U[3]))),q=we(ne);return(Math.max(O,q)+.05)/(Math.min(O,q)+.05)},dt=S=>St(ve)>=St(S)?ve:S,le={x:0,v:0},ee={x:0,v:0},_e={x:0,v:0},pe={x:0,v:0},I={x:0,v:0},be={x:0,v:0},Ce={x:1,v:0},De=S=>{le.x=S.x,ee.x=S.y,_e.x=S.w,pe.x=S.h,I.x=S.r??Math.min(S.w,S.h)/2,le.v=ee.v=_e.v=pe.v=I.v=0},He=()=>[...u.querySelectorAll('[role="radio"], [role="tab"]')].map(S=>{let U=u.getBoundingClientRect(),O=S.getBoundingClientRect();return{el:S,x:O.left-U.left+O.width/2,y:O.top-U.top+O.height/2,w:O.width,h:O.height}}),Ve=S=>S.length>=2&&Math.min(...S.map(U=>U.x+U.w/2))>Math.max(...S.map(U=>U.x-U.w/2))&&Math.max(...S.map(U=>U.y))-Math.min(...S.map(U=>U.y))>.5,Ht=()=>{if(t==="vertical"||t==="horizontal")V=t==="vertical";else{let S=u.getAttribute("aria-orientation")??u.getAttribute("data-orientation");V=S==="vertical"||S==="horizontal"?S==="vertical":Ve(He())}u.style.touchAction=V?"pan-x":"pan-y"},je=(S,U,O,q,te)=>{if(V){let ae=O.map(Pe=>Pe.y);return{x:q.x,y:_(U,Math.min(...ae),Math.max(...ae)),w:q.w,h:q.h,r:te}}let Me=O.map(ae=>ae.x);return{x:_(S,Math.min(...Me),Math.max(...Me)),y:q.y,w:q.w,h:q.h,r:te}},H=(S,U,O=He())=>{let q=V&&Ve(O),te=null,Me=1/0;for(let ae of O){let Pe=V?Math.abs(ae.y-U)+(q?0:Math.max(0,Math.abs(ae.x-S)-ae.w/2)*4):Math.abs(ae.x-S)+Math.abs(ae.y-U)*4;Pe<Me&&(Me=Pe,te=ae)}return te},Tt=()=>{F=!1,be.x=be.v=0,v=z=!1,Ce.x=1,Ce.v=0,Z?.cancel(),Z=null,k&&De(k),D.canvas.width=D.canvas.height=0,D.stale=!0,delete u.dataset.glassMoving,delete u.dataset.glassTraveling,We.dirty=!0,setTimeout(()=>{let S=u.querySelector("[data-glass-highlight]")?.parentElement;!F&&S&&(ve=getComputedStyle(S).color)},400)},$=!1,Ot=()=>{F||!k||(De(k),F=!0,D.stale=!0)},D={canvas:document.createElement("canvas"),key:"",stale:!0},se=()=>{We.dirty=!0,g.wake()},Qt=(S,U,O,q)=>{let te=u.getBoundingClientRect(),Me=u.offsetWidth+2*U.x,ae=u.offsetHeight+U.top+U.bottom,Pe=S.getTransform().a,ke={left:te.left-U.x,top:te.top-U.top},ht=`${Math.round(ke.left)}:${Math.round(ke.top)}:${Me}:${ae}:${Pe}`;if(D.stale||D.key!==ht){D.stale=!1,D.key=ht,D.canvas.width=Math.round(Me*Pe),D.canvas.height=Math.round(ae*Pe);let ze=D.canvas.getContext("2d");ze.setTransform(Pe,0,0,Pe,0,0);let en=g.resolveColor(wa(u.parentElement));ze.fillStyle=mr([en[0],en[1],en[2]]),ze.fillRect(0,0,Me,ae),La(ze,document.body,{origin:ke,region:{...ke,right:ke.left+Me,bottom:ke.top+ae},skip:un=>un===u||un.hasAttribute("data-glass-skip"),onStale:()=>{D.stale=!0,se()}})}S.drawImage(D.canvas,-U.x,-U.top,Me,ae);let qe=u.querySelector(":scope > canvas");qe&&qe!==p&&qe.width>1&&S.drawImage(Ts(qe),parseFloat(qe.style.left),parseFloat(qe.style.top),parseFloat(qe.style.width),parseFloat(qe.style.height));let Ye=q<1&&u.querySelector("[data-glass-highlight]");Ye&&(S.globalAlpha=1-q,S.fillStyle=getComputedStyle(Ye).backgroundColor,S.fill(O),S.globalAlpha=1)},We={canvas:p,ctx:h,dirty:!1,visible:!1,step:(S,U)=>{if(!F||!k)return!1;if(U)return Tt(),!1;let O=k,q=oe!==null||ye!==null;if(q){let Tn=He(),tn=oe??le.x,wt=ye??ee.x,$t=H(tn,wt,Tn);$t&&Tn.length&&(O=je(tn,wt,Tn,$t,k.r))}else v&&(O={x:le.x,y:ee.x,w:_e.x,h:pe.x,r:k.r});let te=q?Nt.drag:Nt.slide,Me=et(le,O.x,te,S),ae=et(ee,O.y,te,S),Pe=et(_e,O.w,te,S),ke=et(pe,O.h,te,S),ht=O.r!==null&&et(I,O.r,te,S),qe=!q&&Math.hypot(le.x-O.x,ee.x-O.y)>(V?k.h:k.w)*.06;$&&!qe&&!J&&!v&&!z&&g.light(We,{brief:!0}),$=qe;let Ye=J||qe||v;!Ye||z?delete u.dataset.glassTraveling:"glassMoving"in u.dataset&&(u.dataset.glassTraveling="");let ze=et(be,Ye?1:0,Nt.press,S),en=et(Ce,z?0:1,Nt.press,S);if(z&&Ce.x<.02)return Tt(),!1;let un=Me||ae||Pe||ke||ze||ht||en;return!un&&!J&&!v&&!g.lit(We)&&Tt(),un},lens:()=>{if(!F||!k)return null;let S=_(Ce.x,0,1.15);if(S<.02)return null;let U=_(be.x,-.12,1.15),O=_(be.x),q=1-O,te=16,Me=Math.max(k.h,pe.x),ae=Math.round(Me*.3+6),Pe=Math.round(Me*1.1+8),ke=u.getBoundingClientRect(),ht=pe.x/ns*S,qe=1+qi*U,Ye=_e.x/2*(1+$i*U)*S,ze=pe.x/2*qe*S,en=de(ns*.42,62*Sr,O),un=k.r===null,Tn=un?999:Math.min(I.x*qe*S,Ye,ze),tn=(wt,$t)=>{if(wt.translate(te,ae),$t?.translate(te,ae),m){let at=new Path2D;at.roundRect(le.x-Ye,ee.x-ze,2*Ye,2*ze,Tn),Qt(wt,{x:te,top:ae,bottom:Pe},at,O)}ji(b?null:wt,$t,u,ve,dt,se)};return{left:-te,top:-ae,width:u.offsetWidth+2*te,height:u.offsetHeight+ae+Pe,unit:ht,cx:te+le.x,cy:ae+ee.x,hx:Ye,hy:ze,radius:Tn,bodyX:0,bevel:un?en:Math.min(en,Tn/ht*1.2),band:un?void 0:en*.35,shadow:.12*de(.55,1,O),shadowSoftness:34*Sr*de(.6,1,O),shadowOffset:22*Sr*de(.5,1,O),strength:O,color:tt,surface:Ee,edgeClear:0,face:b?vr(f,2*Ye,2*ze,u.dataset.glassTone==="dark"):void 0,refraction:{tab:b?{lift:Math.max(O,1e-4),size:Math.max(0,U),zoom:1+.16*Math.max(0,U),dark:u.dataset.glassTone==="dark",px:2*ze/78}:void 0,paint:m&&!b?wt=>tn(wt,null):(wt,$t)=>tn(wt,$t),refract:de(6,37,O)*Sr*de(.06,1,O),magnify:.12*O,dispersion:.12*O,blurCenter:m?.35*O:de(.35,4,q),blurEdge:m?2.2*O:de(2.2,4,q),frost:m?0:q},cursorLight:!0,pointerLight:!0,reflection:{height:Me,paint:(wt,$t)=>{yr(wt,document.body,{left:ke.left-te,top:ke.top-ae,width:u.offsetWidth+2*te,height:u.offsetHeight+ae+Pe},$t,{skip:at=>at===p||at.hasAttribute("data-glass-skip"),onStale:()=>{We.dirty=!0,g.wake()}})}},screenX:ke.left+le.x,screenY:ke.top+ee.x}},drawn:()=>{!F||"glassMoving"in u.dataset||(u.dataset.glassMoving="",u.dataset.glassTraveling="")},lost:()=>{clearTimeout(P),clearTimeout(K),J=!1,j=-1,oe=ye=null,Tt()}},co=()=>{let S=u.querySelector("[data-glass-highlight]"),U=S?.parentElement;if(!S||!U)return null;let O=u.getBoundingClientRect(),q=U.getBoundingClientRect();if(q.width<2||q.height<2)return null;let te=g.resolveColor(getComputedStyle(S).backgroundColor);tt=[te[0],te[1],te[2]];let Me=g.resolveColor(wa(u.parentElement));Ee=[Me[0],Me[1],Me[2]];let ae=g.resolveColor(getComputedStyle(u).backgroundColor);ne=[de(Me[0],ae[0],ae[3]),de(Me[1],ae[1],ae[3]),de(Me[2],ae[2],ae[3])];let Pe=getComputedStyle(U);F||(ve=Pe.color);let ke=li(S,q.width,q.height);(Pe.overflowX!=="visible"||Pe.overflowY!=="visible")&&(ke=Math.max(ke,li(U,q.width,q.height)));let ht=q.width,qe=q.height;return{x:q.left-O.left+ht/2,y:q.top-O.top+qe/2,w:ht,h:qe,r:ke>=Math.min(ht,qe)/2-.5?null:ke}},cn=S=>{let U=ve,O=k,q=co();if(!(q&&O&&Math.abs(q.x-O.x)<.5&&Math.abs(q.y-O.y)<.5&&Math.abs(q.w-O.w)<.5&&Math.abs(q.h-O.h)<.5&&q.r===O.r)){if(v&&(v=z=!1,clearTimeout(K),Z?.cancel(),Z=null),!S||me||!q||!O||!We.visible||T.matches){k=q,F&&!J&&Tt();return}ve=U,Ot(),k=q,g.wake()}};M.current=cn,cn(!1);let Rt=0,bt=0,Mn=!1,uo=S=>S.clientX-u.getBoundingClientRect().left,xt=S=>S.clientY-u.getBoundingClientRect().top,Zt=()=>{if(P=0,!J||F||!k||!We.visible)return;let S=He();if(!S.length)return;let U=oe??Rt,O=ye??bt,q=H(U,O,S);if(!q)return;De(je(U,O,S,q,k.r)),Ce.x=Ce.v=0,be.x=1,be.v=0,v=F=!0,oe=U,ye=O;let te=u.querySelector("[data-glass-highlight]");Z=te?.animate([{opacity:getComputedStyle(te).opacity},{opacity:0}],{duration:140,easing:"ease-out",fill:"both"})??null,g.wake()},nt=()=>{K=0,!(!v||J)&&(z=!0,Z?.reverse(),g.wake())},fo=S=>{if(S.pointerId!==j)return;let U=uo(S),O=xt(S);!Mn&&Math.abs(V?O-bt:U-Rt)<4||(Mn=!0,V?ye=O:oe=U,P&&(clearTimeout(P),Zt()),g.wake())},ot=S=>{if(S.pointerId===j){if(j=-1,removeEventListener("pointermove",fo),removeEventListener("pointerup",ot),removeEventListener("pointercancel",ot),clearTimeout(P),P=0,J=!1,Mn&&(oe!==null||ye!==null)&&S.type==="pointerup"){let U=H(oe??le.x,ye??ee.x);U&&!U.el.querySelector("[data-glass-highlight]")?(U.el.dispatchEvent(new MouseEvent("mousedown",{bubbles:!0,cancelable:!0,button:0})),U.el.click()):v=!1}v&&(S.type==="pointercancel"?nt():K=window.setTimeout(nt,Yi)),oe=ye=null,g.wake()}},En=S=>{if(me=!1,S.button!==0||j!==-1||T.matches||!k||!We.visible)return;let U=S.target instanceof Element?S.target.closest('[role="radio"], [role="tab"]'):null;if(!U)return;clearTimeout(P),clearTimeout(K),z&&Tt(),Ht(),J=!0,j=S.pointerId,Mn=!1,Rt=uo(S),bt=xt(S),!F&&!U.querySelector("[data-glass-highlight]")&&!U.matches(':disabled, [aria-disabled="true"], [data-disabled]')?P=window.setTimeout(Zt,Vi):Ot(),addEventListener("pointermove",fo),addEventListener("pointerup",ot),addEventListener("pointercancel",ot),g.wake()},Dn=()=>{me=!0},_n=S=>{j!==-1&&S.preventDefault()};u.addEventListener("pointerdown",En),u.addEventListener("keydown",Dn,{capture:!0}),u.addEventListener("dragstart",_n);let R=u.style.touchAction;Ht();let Sn=new MutationObserver(()=>Ht());Sn.observe(u,{attributes:!0,attributeFilter:["aria-orientation","data-orientation"]});let Ct="",Wt=0,Nn=()=>{if(!We.visible||m)return;let S=u.getBoundingClientRect(),U=`${Math.round(S.left+scrollX)}:${Math.round(S.top+scrollY)}`;U!==Ct&&(Ct=U,u.toggleAttribute("data-glass-over-text",qs(u)))},yt=S=>{S.target instanceof Element&&(Ct=""),clearTimeout(Wt),Wt=window.setTimeout(Nn,120)};addEventListener("scroll",yt,{passive:!0,capture:!0});let ce=new IntersectionObserver(S=>{We.visible=S[S.length-1].isIntersecting,Nn()});ce.observe(u);let On=new ResizeObserver(()=>{Ct="",Nn(),Ht(),F||cn(!1)});return On.observe(u),g.add(We),g.prepare(b?["tab","lit"]:[]),()=>{g.remove(We),h.clearRect(0,0,p.width,p.height),ce.disconnect(),clearTimeout(Wt),removeEventListener("scroll",yt,{capture:!0}),u.removeAttribute("data-glass-over-text"),On.disconnect(),Sn.disconnect(),u.removeEventListener("pointerdown",En),u.removeEventListener("keydown",Dn,{capture:!0}),u.removeEventListener("dragstart",_n),removeEventListener("pointermove",fo),removeEventListener("pointerup",ot),removeEventListener("pointercancel",ot),clearTimeout(P),clearTimeout(K),Z?.cancel(),u.style.touchAction=R,M.current=null,delete u.dataset.glassMoving,delete u.dataset.glassTraveling}},[i,t,f]),Gn(()=>{M.current?.(!0)},[o]),wn(So,null,wn(ts,null),wn("canvas",{ref:E,"aria-hidden":!0,style:{position:"absolute",zIndex:30,maxWidth:"none",pointerEvents:"none",width:0,height:0}}))}var di=()=>{if(document.getElementById("tvGlassCss"))return;let o=document.createElement("style");o.id="tvGlassCss",o.textContent=es,document.head.append(o)};window.TVGlassKit={ready:()=>!!ta(),engine:ta,layer:(o,t)=>(di(),o.setAttribute("data-glass-host",""),To(ii,o,t)),lens:(o,t)=>(di(),o.setAttribute("data-glass-host",""),To(fi,o,t)),light:ai,stretch:ri,stepSpring:et,SPRINGS:Nt,rubberBand:hr,clamp:_,lerp:de};})();
