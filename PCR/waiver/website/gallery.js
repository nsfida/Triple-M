/* =====================================================================
   PRS · Website Control Center — photo gallery of one listing (website/gallery.js, v128)
   Own photos (stored in PRS) and the photos delivered with the website, in one order. The choices
   (custom photos only, hidden default photos, order) are saved with the listing; the website uses the
   same rule (site/render.js → gallery). Hidden default photos never come back by themselves.
   ===================================================================== */
(function () {
'use strict';
const { API, U, $, $$, icon, Toast, Modal } = window.PCR, esc = U.esc, R = () => window.PCRRender, Ph = window.WebPhotos;
const KIND = { actual: 'Our photo', unit: 'Our photo', licensed: 'Licensed photo', representative: 'Similar car' };

/** box = where it is drawn, d = answer of wcc_car, o = { std: delivered photos, edit, lazy, photo(id), reload(), ctx } */
function open(box, d, o) {
  const g = d.car, std = o.std || [], own = d.media, was = JSON.stringify(state0()); let st = state0(), drag = null;
  function state0() { const k = g.gallery || {}, live = own.filter(m => m.status === 'live'), l = R().gallery(live, std, k); return { own: !!k.own, hide: (k.hide || []).filter(f => std.some(m => m.f === f)), order: l.map(R().imgKey), out: own.filter(m => m.status !== 'live').map(m => 'm' + m.id) }; }
  const all = () => own.map(m => ({ ...m, k: 'm' + m.id })).concat(std.map(m => ({ ...m, k: m.f, std: true }))), by = k => all().find(m => m.k === k);
  /** what visitors would see now */
  const shown = () => { const l = all().filter(m => (m.std ? !st.own && !st.hide.includes(m.k) : !st.out.includes(m.k))), at = m => { const i = st.order.indexOf(m.k); return i < 0 ? 1e3 : i; }; return l.sort((a, b) => at(a) - at(b)); };
  const removed = () => all().filter(m => !shown().some(x => x.k === m.k) && !(m.std && st.own)), dirty = () => JSON.stringify(st) !== was;
  const src = m => (m.std ? `src="site/${R().file(m, 's')}" ${m.p ? 'class="cut"' : ''}` : `data-media="${m.id}"`), view = m => (Ph.VIEWS.find(v => v[0] === m.view) || ['', m.view || 'Photo'])[1] + (m.y ? ' ' + m.y : '');
  const cardOf = (m, i, off) => `<article class="${off ? 'archived' : ''}" data-k="${esc(m.k)}" ${o.edit && !off ? 'draggable="true"' : ''}><button type="button" class="wb-gi" data-g="view" aria-label="Show large: ${esc(view(m))}"><img ${src(m)} alt="${esc(m.alt || '')}"></button><div><b>${off ? '' : `${i + 1}. `}${esc(view(m))}</b> ${!off && !i ? '<span class="chip t-green">Cover</span>' : ''} <span class="chip ${m.std ? 't-slate' : 't-sky'}">${m.std ? 'Default photo' : KIND[m.source] || 'Our photo'}</span><small>${m.credit ? esc(m.credit.split(' | ')[0]) : ''}${m.kb ? `${m.credit ? ' · ' : ''}${m.kb} KB` : ''}</small></div>${o.edit ? `<span class="wb-pa">${off ? `<button class="btn btn-xs" data-g="back">Put back</button>${m.std ? '' : '<button class="btn btn-xs" data-g="purge">Delete for good</button>'}` : `${i ? '<button class="btn btn-xs" data-g="cover">Set as cover</button>' : ''}<button class="btn btn-xs" data-g="crop">Crop</button><button class="btn btn-xs" data-g="replace">Replace</button>${m.std ? '' : '<button class="btn btn-xs" data-g="edit">Details</button>'}<button class="btn btn-xs" data-g="off">Remove</button><span class="wb-mv"><button class="btn btn-xs" data-g="up" aria-label="Move earlier" ${i ? '' : 'disabled'}>‹</button><button class="btn btn-xs" data-g="down" aria-label="Move later" ${i === shown().length - 1 ? 'disabled' : ''}>›</button></span>`}</span>` : ''}</article>`;
  function draw() {
    const l = shown(), z = removed(), nOwn = l.filter(m => !m.std).length, nStd = l.length - nOwn, stdLeft = std.filter(m => !st.hide.includes(m.f)).length;
    box.innerHTML = `${o.edit ? `<div class="wb-btns"><button class="btn btn-primary" data-b="up">${icon('upload')}Upload photos</button><button class="btn" data-b="find">${icon('search')}Find real photos</button><button class="btn" data-b="pv">${icon('eye')}Preview the car page</button></div>
      <section class="panel wb-go"><label class="check"><input type="checkbox" id="gOwn" ${st.own ? 'checked' : ''}><span></span><span class="tx"><b>Use Custom Vehicle Gallery Only</b><small>Only the photos you add here are shown. Default photos stay away, also after updates.</small></span></label>${std.length ? `<div class="wb-btns">${stdLeft && !st.own ? '<button class="btn btn-sm" data-b="none">Remove all default photos</button>' : ''}${st.own || st.hide.length ? '<button class="btn btn-sm" data-b="std">Restore the default photos</button>' : ''}</div>` : ''}</section>` : ''}
      <p class="muted small">${l.length ? `Visitors see ${l.length} photo${l.length > 1 ? 's' : ''}: ${nOwn} custom, ${nStd} default. ${o.edit ? 'Drag to change the order; the first photo is the cover.' : ''}` : 'Visitors see a drawing of the car, because no photo is shown.'}</p>
      ${l.length ? `<div class="wb-gal" data-gal>${l.map((m, i) => cardOf(m, i)).join('')}</div>` : `<div class="empty-state"><div class="wb-em">${R().shape(g.body)}</div></div>`}${z.length ? `<h3 class="wb-t" style="margin-top:18px">Removed photos</h3><div class="wb-gal">${z.map(m => cardOf(m, 0, true)).join('')}</div>` : ''}
      ${dirty() ? `<div class="wb-save" role="status"><span>${icon('alert')}Not saved yet. Visitors still see the old gallery.</span><button class="btn" data-b="undo">Discard</button><button class="btn btn-primary" data-b="save">${icon('check')}Save gallery</button></div>` : ''}`; o.lazy(box); wire();
  }
  const put = k => { st.order = shown().map(m => m.k); if (k) k(st.order); draw(); }, move = (k, to) => put(a => { const i = a.indexOf(k); a.splice(i, 1); a.splice(Math.max(0, Math.min(a.length, to)), 0, k); });
  async function save(quiet) {
    const out0 = JSON.parse(was).out; for (const m of own) { const k = 'm' + m.id, now = st.out.includes(k); if (now !== out0.includes(k)) await API.call('wcc_media_save', { p_id: m.id, p_data: { status: now ? 'archived' : 'live' } }); }
    const l = shown(), first = l.find(m => !m.std); if (first && l[0] === first && !first.cover) await API.call('wcc_media_save', { p_id: first.id, p_data: { cover: true } });
    await API.call('wcc_gallery', { p_id: g.id, p_data: { own: st.own, hide: st.hide, order: l.map(m => m.k) } }); if (!quiet) Toast.ok('Gallery saved', g.status === 'published' ? 'Visitors see it at the next page view.' : 'The listing is not published yet.');
  }
  /** a new photo is in PRS: it takes its place; the first own photo switches the default photos off, as before */
  const added = async (r, key) => { const k = 'm' + r.id, a = st.order.filter(x => x !== k), i = key ? a.indexOf(key) : -1; if (i >= 0) { a.splice(i, 1, k); if (key[0] === 'm' && /^m\d+$/.test(key)) { await API.call('wcc_media_save', { p_id: +key.slice(1), p_data: { status: 'archived' } }); } else st.hide = [...new Set([...st.hide, key])]; } else a.push(k); st.order = a; };
  const studio = (items, key) => { const before = own.filter(m => m.status === 'live').length; Ph.studio(items.map(x => ({ ...x, onsaved: r => added(r, key) })), { ...o.ctx, count: 1, done: async n => { if (n) { if (!key && !before && std.length) { st.own = true; Toast.ok('Default photos are switched off', 'Your own photos are used. Restore the default photos here if you want both.'); } try { await API.call('wcc_gallery', { p_id: g.id, p_data: { own: st.own, hide: st.hide, order: st.order } }); } catch (e) { Toast.err('Order not saved', e.message); } } o.reload(); } }); };
  const file = async m => (m.std ? (await fetch('site/' + R().file(m, 'l'))).blob() : (await fetch(await o.photo(m.id, 'large'))).blob()), like = (m, f) => ({ file: f, name: view(m), source: m.std ? 'licensed' : m.source, view: m.view, alt: m.alt, credit: m.credit });
  const large = m => Modal.open({ title: esc(`${g.name} · ${view(m)}`), size: 'wide', body: `<img class="wb-lg" alt="${esc(m.alt || '')}">`, onOpen: async w => { const i = $('.wb-lg', w); i.classList.toggle('cut', !!(m.std && m.p)); i.src = m.std ? 'site/' + R().file(m, 'l') : await o.photo(m.id, 'large'); } });
  function wire() {
    const own1 = $('#gOwn', box); if (own1) own1.onchange = async () => { if (own1.checked && !own.some(m => !st.out.includes('m' + m.id)) && !(await Modal.confirm('No custom photo yet', 'Visitors will see a drawing of the car until you upload a photo.', 'Use custom photos only'))) { own1.checked = false; return; } st.own = own1.checked; put(); };
    const G = $('[data-gal]', box); if (G && o.edit) { G.ondragstart = e => { drag = e.target.closest('[data-k]'); if (drag) { e.dataTransfer.effectAllowed = 'move'; drag.classList.add('drag'); } }; G.ondragover = e => { if (!drag) return; e.preventDefault(); const t = e.target.closest('[data-k]'); if (t && t !== drag) { const r = t.getBoundingClientRect(); t[e.clientX > r.left + r.width / 2 ? 'after' : 'before'](drag); } }; G.ondragend = () => { if (!drag) return; drag = null; st.order = $$('[data-k]', G).map(x => x.dataset.k); draw(); }; }
  }
  box.onclick = async e => {
    const b = e.target.closest('[data-b]'), t = e.target.closest('[data-g]'); if (b) { const a = b.dataset.b;
      if (a === 'up') { const f = await Ph.pick(); if (f.length) { if (dirty()) await save(true); studio(f.map(x => ({ file: x, name: x.name, source: 'actual' }))); } }
      if (a === 'find') { if (dirty()) await save(true); const before = own.filter(m => m.status === 'live').length; Ph.finder({ ...o.ctx, count: 1, onsaved: r => added(r), done: async n => { if (n) { if (!before && std.length) st.own = true; await API.call('wcc_gallery', { p_id: g.id, p_data: { own: st.own, hide: st.hide, order: st.order } }).catch(() => {}); } o.reload(); } }); }
      if (a === 'none') { if (await Modal.confirm('Remove all default photos?', shown().some(m => !m.std) ? 'Only your own photos stay. You can restore the default photos at any time.' : 'There is no photo of your own yet: visitors will see a drawing until you upload one.', 'Remove', true)) { st.hide = std.map(m => m.f); put(); } }
      if (a === 'std') { st.own = false; st.hide = []; put(); } if (a === 'undo') { st = state0(); draw(); }
      if (a === 'save') { b.disabled = true; try { await save(); o.reload(); } catch (x) { b.disabled = false; Toast.err('Not saved', x.message); } }
      if (a === 'pv') window.WebPublish.preview(false, { car: { slug: g.slug, images: shown().map(m => (m.std ? { ...m, rep: true } : { id: m.id, view: m.view, alt: m.alt, alt_ar: m.alt_ar, credit: m.credit, w: m.w, h: m.h })) } }); return; }
    if (!t) return; const k = t.closest('[data-k]').dataset.k, m = by(k), a = t.dataset.g, i = st.order.indexOf(k), l = shown().map(x => x.k), n = l.indexOf(k);
    if (a === 'view') return large(m); if (a === 'cover') return move(k, 0); if (a === 'up') return move(k, n - 1); if (a === 'down') return move(k, n + 1); void i;
    if (a === 'off') { if (m.std) st.hide = [...new Set([...st.hide, k])]; else st.out = [...st.out, k]; return put(); } if (a === 'back') { if (m.std) st.hide = st.hide.filter(x => x !== k); else st.out = st.out.filter(x => x !== k); return put(q => { if (!q.includes(k)) q.push(k); }); }
    if (a === 'edit') return o.edit1(m); if (a === 'purge') { if (await Modal.confirm('Delete this photo for good?', 'It is not on the website any more. It can not be brought back.', 'Delete', true)) { try { if (JSON.parse(was).out.indexOf(k) < 0) await API.call('wcc_media_save', { p_id: m.id, p_data: { status: 'archived' } }); await API.call('wcc_media_purge', { p_ids: [m.id] }); o.reload(); } catch (x) { Toast.err('Not deleted', x.message); } } return; }
    if (a === 'crop') { t.disabled = true; try { const f = await file(m); if (dirty()) await save(true); studio([like(m, f)], k); } catch (x) { t.disabled = false; Toast.err('The photo can not be opened', x.message); } }
    if (a === 'replace') { const f = await Ph.pick(); if (f[0]) { if (dirty()) await save(true); studio([{ ...like(m, f[0]), source: 'actual', credit: '' }], k); } }
  };
  draw(); return { dirty };
}
window.WebGallery = { open };
})();
