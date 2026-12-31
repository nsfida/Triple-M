/* =====================================================================
   PCR website — Google Reviews (v138): the row of chosen reviews.
   Computer: it moves slowly without an end, stops under the pointer, under the keyboard and with the button; it can be pulled and stepped.
   Phone, tablet and "reduce motion": an ordinary row for the finger that comes to rest at a card; nothing moves by itself.
   Only transform changes. Outside the screen or in a hidden tab nothing runs. Copies for the endless row are hidden from screen readers.
   ===================================================================== */
(function () {
'use strict';
const D = document, rtl = D.documentElement.dir === 'rtl' ? -1 : 1, calm = matchMedia('(prefers-reduced-motion: reduce)'), touch = matchMedia('(max-width: 760px), (hover: none)'), $ = (q, r) => r.querySelector(q), $$ = (q, r) => [...r.querySelectorAll(q)];
/* two lines of the review with a clickable "..." at the end of the second; pressed: all the words */
function fit(c, full, open) {
  const p = $('.rv-t p', c); if (!p || full == null) return; const b = (t, l) => { const k = D.createElement('button'); k.type = 'button'; k.className = 'rv-m'; k.dataset.rvm = ''; k.textContent = t; k.setAttribute('aria-label', l.replace(/^[\s\u2026]+/, "")); k.setAttribute('aria-expanded', open); return k; };
  c.classList.toggle('open', !!open); p.classList.add('fit'); if (open) { p.textContent = full + ' '; p.append(b(p.dataset.less, p.dataset.less)); return; }
  p.textContent = full; const max = parseFloat(getComputedStyle(p).lineHeight) * 2 + 3; if (p.offsetHeight <= max) return;
  const w = [...full.matchAll(/\s+/g)].map(m => m.index), put = k => { p.textContent = full.slice(0, k).replace(/[\s.,;:!?\u060c]+$/, '') + '\u00a0'; p.append(b('...', p.dataset.more)); return p.offsetHeight <= max; };
  let lo = 0, hi = w.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (put(w[m])) lo = m; else hi = m - 1; }
  if (!w.length || !put(w[lo])) { let a = 1, z = full.length; while (a < z) { const m = (a + z + 1) >> 1; if (put(m)) a = m; else z = m - 1; } put(a); }
}
function row(el) {
  const v = $('.rv-v', el), ul = $('.rv-l', el), nav = $('.rv-n', el); if (!v || !ul) return null; const own = [...ul.children], n = own.length, FULL = own.map(c => { const p = $('.rv-t p', c); return p ? p.textContent : null; }); let set = 0, x = 0, to = null, last = 0, id = 0, seen = false, over = false, focus = false, off = false, drag = null, vel = 0;
  const free = calm.matches || touch.matches, gap = () => parseFloat(getComputedStyle(ul).columnGap) || 16, one = () => own[0].offsetWidth + gap();
  const stepNative = d => v.scrollBy({ left: d * rtl * one(), behavior: calm.matches ? 'auto' : 'smooth' });
  const measure = () => { $$('.rvk.copy', ul).forEach(c => c.remove()); own.forEach((c, k) => fit(c, FULL[k], c.classList.contains('open'))); set = n * one(); const loop = !free && set > v.clientWidth * .98 + one(); el.classList.toggle('run', loop); el.classList.toggle('few', !free && !loop); if (nav) nav.hidden = !loop && set - gap() <= v.clientWidth + 4; if (loop) { const k = Math.ceil(v.clientWidth / set) + 0; for (let i = 0; i < Math.max(1, k); i++) own.forEach(c => { const y = c.cloneNode(true); y.classList.add('copy'); y.setAttribute('aria-hidden', 'true'); y.inert = true; ul.append(y); }); } else { x = 0; ul.style.transform = ''; } return loop; };
  let loop = measure(); const put = () => { x = ((x % set) + set) % set; ul.style.transform = `translate3d(${(-x * rtl).toFixed(2)}px,0,0)`; };
  const still = () => off || over || focus || !!drag || !!$('.rvk.open', ul); const tick = t => { id = 0; const dt = Math.min(50, t - (last || t)); last = t; let more = false;
    if (to != null) { const d = to - x; if (Math.abs(d) < .4) { x = to; to = null; } else x += d * (1 - Math.exp(-dt / 130)); more = true; } else if (drag) more = false; else if (Math.abs(vel) > .02) { x += vel * dt; vel *= Math.exp(-dt / 420); more = true; } else if (!still()) { x += dt * .032; more = true; }
    if (to == null) put(); else ul.style.transform = `translate3d(${(-x * rtl).toFixed(2)}px,0,0)`; if (more && seen && !D.hidden) go(); else last = 0; }, go = () => { if (loop && !id) id = requestAnimationFrame(tick); };
  const step = d => { if (!loop) return stepNative(d); vel = 0; const w = one(); if (to == null) { if (d < 0 && x < w) x += set; to = (Math.round(x / w - (d > 0 ? .01 : -.01)) + d) * w; if (d > 0 && to - x < w * .5) to += w; } else to += d * w; go(); };
  el.addEventListener('click', e => { const b = e.target.closest('[data-rvd]'), p = e.target.closest('[data-rvp]'), m = e.target.closest('[data-rvm]'); if (b) step(+b.dataset.rvd); if (p) { off = !off; p.setAttribute('aria-pressed', off); p.setAttribute('aria-label', off ? p.dataset.b : p.dataset.a); go(); } if (m) { const c = m.closest('.rvk'), k = [...ul.children].indexOf(c) % n, o = !c.classList.contains('open'); if (o) $$('.rvk.open', ul).forEach(y => fit(y, FULL[[...ul.children].indexOf(y) % n], false)); fit(c, FULL[k], o); const q = $('[data-rvm]', c); if (q) q.focus({ preventScroll: true }); if (!o) go(); } });
  v.addEventListener('keydown', e => { if (e.target !== v && !e.target.closest('.rvk')) return; const k = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (k && !e.target.closest('.rv-t')) { e.preventDefault(); step(k * rtl); } });
  v.addEventListener('focusin', e => { focus = e.target.matches(':focus-visible'); const c = e.target.closest('.rvk:not(.copy)'); v.scrollLeft = loop ? 0 : v.scrollLeft; if (loop && c && focus) { const p = own.indexOf(c) * one(); if (x > p + set / 2) x -= set; to = Math.max(0, p - (v.clientWidth - c.offsetWidth) / 2 * .4); if (to > x + set / 2) x += set; go(); } }); v.addEventListener('focusout', () => { focus = false; go(); }); v.addEventListener('scroll', () => { if (loop && v.scrollLeft) v.scrollLeft = 0; });
  el.addEventListener('pointerover', e => { if (e.pointerType === 'mouse' && e.target.closest('.rv-v')) over = true; }); v.addEventListener('pointerleave', () => { over = false; go(); });
  v.addEventListener('pointerdown', e => { if (!loop || e.button || e.pointerType !== 'mouse' || e.target.closest('a,button,summary,.open .rv-t p')) return; drag = { x: e.clientX, from: x, t: performance.now(), at: e.clientX, moved: false }; vel = 0; to = null; }); addEventListener('pointermove', e => { if (!drag) return; const dx = e.clientX - drag.x; if (!drag.moved && Math.abs(dx) > 5) { drag.moved = true; v.classList.add('drag'); } if (!drag.moved) return; const t = performance.now(); vel = -(e.clientX - drag.at) * rtl / Math.max(8, t - drag.t); drag.t = t; drag.at = e.clientX; x = drag.from - dx * rtl; put(); }); addEventListener('pointerup', () => { if (!drag) return; const m = drag.moved; if (performance.now() - drag.t > 80 || !m) vel = 0; vel = Math.max(-2.4, Math.min(2.4, vel)); drag = null; v.classList.remove('drag'); go(); }); v.addEventListener('dragstart', e => { if (loop) e.preventDefault(); });
  $$('.rv-a img', ul).forEach(i => { const bad = () => i.remove(); i.addEventListener('error', bad); if (i.complete && !i.naturalWidth && i.src) bad(); });
  let w0 = innerWidth, rz; addEventListener('resize', () => { if (innerWidth === w0) return; w0 = innerWidth; clearTimeout(rz); rz = setTimeout(() => { if (!el.isConnected) return; loop = measure(); if (loop) { put(); go(); } }, 180); }); D.addEventListener('visibilitychange', () => { if (!D.hidden) go(); });
  if (D.fonts && D.fonts.ready) D.fonts.ready.then(() => { if (el.isConnected && !$('.rvk.open', ul)) { loop = measure(); if (loop) { put(); go(); } } });
  return s => { seen = s; if (s) go(); };
}
let asked = false;
async function live(el) { // rating straight from Google for this visitor; only when it is switched on in PRS; it is shown and forgotten
  if (asked) return; asked = true; try { const A = window.PCRApp, v = A && A.B && A.B.reviews; if (!v || !v.live) return; const r = await fetch(`${A.cfg.api}/functions/v1/pcr-reviews`, { method: 'POST', headers: { 'content-type': 'application/json', apikey: A.cfg.key }, body: '{"action":"live"}' }).then(z => z.json()); if (!r || !r.ok) return; $$('[data-rvr]', D).forEach(n => { n.textContent = Number(r.rating).toFixed(1); }); $$('[data-rvc]', D).forEach(n => { n.textContent = Number(r.count).toLocaleString('en-US'); }); $$('.rvb .gst,.rvp .gst', D).forEach(g => $$('svg', g).forEach((q, i) => q.style.setProperty('--f', Math.round(Math.max(0, Math.min(1, r.rating - i)) * 100) + '%'))); } catch (e) { /* the saved numbers stay */ } void el;
}
const io = 'IntersectionObserver' in window ? new IntersectionObserver(l => l.forEach(x => { const s = x.isIntersecting; if (s) { x.target.classList.add('in'); live(x.target); } if (x.target._rv) x.target._rv(s); }), { rootMargin: '0px 0px -8% 0px' }) : null;
function start() { $$('[data-rv]', D).forEach(el => { if (el._on) return; el._on = 1; el._rv = row(el); if (io) io.observe(el); else { el.classList.add('in'); if (el._rv) el._rv(true); } }); }
window.PCRReviews = start; start();
})();
