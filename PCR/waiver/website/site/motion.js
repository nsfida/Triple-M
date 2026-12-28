/* =====================================================================
   PCR website — movement that follows the scroll position (v128).
   Most of it is CSS (animation-timeline: view()). This file only drives the stage of the car types and gives
   browsers without scroll timelines a simple version. With "reduce motion" nothing here runs.
   ===================================================================== */
(function () {
'use strict';
const calm = matchMedia('(prefers-reduced-motion: reduce)'), D = document, H = D.documentElement; if (calm.matches) return; const wide = matchMedia('(min-width: 961px) and (min-height: 600px)');
H.classList.add('mo'); let S = null, w = 0, box = null; const size = () => { if (!S) return; const r = S.getBoundingClientRect(); box = { top: r.top + scrollY, h: r.height, a: [...S.querySelectorAll('.cats a')] }; };
function stage() {
  w = 0; if (!S || !box || !S.isConnected || !wide.matches) return; const top = box.top - scrollY, run = box.h - innerHeight; if (top + box.h < 0 || top > innerHeight || run <= 0) return; const a = box.a, n = a.length, hold = .5, raw = Math.max(0, Math.min(1, -top / run)) * (n - 1 + hold), f = Math.floor(raw), z = raw - f, p = Math.min(n - 1, f + Math.max(0, (z - .35) / .65)); // each photo rests for a moment, then the next one opens
  S.style.setProperty('--p', p.toFixed(3)); const on = Math.round(p); if (S._on !== on) { S._on = on; a.forEach((x, i) => x.classList.toggle('on', i === on)); }
}
const ask = () => { if (!w) w = requestAnimationFrame(stage); }; addEventListener('scroll', ask, { passive: true }); new ResizeObserver(() => { size(); ask(); }).observe(D.body);
/* the keyboard moves through the stage as well */
D.addEventListener('focusin', x => { const a = x.target.closest && x.target.closest('[data-stage] .cats a'); if (!a || !wide.matches || !a.matches(':focus-visible')) return; const l = [...a.parentNode.children], i = l.indexOf(a), r = S.getBoundingClientRect(), run = r.height - innerHeight; scrollTo({ top: scrollY + r.top + run * i / (l.length - .5), behavior: 'instant' }); });
const old = !CSS.supports('animation-timeline: view()') && 'IntersectionObserver' in window ? new IntersectionObserver(l => l.forEach(x => { if (x.isIntersecting) { old.unobserve(x.target); x.target.classList.add('in'); } }), { rootMargin: '0px 0px -8% 0px' }) : null; if (old) H.classList.add('mo-io');
function find() { S = D.querySelector('[data-stage]'); if (old) D.querySelectorAll('.t-home .sh2 h2,.t-home .durs a,.t-home .how li,.t-home .pay .wrap,.t-home .why>div,.dp').forEach(x => { if (!x._io) { x._io = 1; const r = x.getBoundingClientRect(); if (r.top < innerHeight) x.classList.add('in'); old.observe(x); } }); size(); ask(); }
find(); let q = 0; new MutationObserver(() => { if (!q) q = requestAnimationFrame(() => { q = 0; find(); }); }).observe(D.getElementById('main'), { childList: true });
})();
