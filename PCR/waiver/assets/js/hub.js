/* PRS hub (v118) — loaded after the page is ready, on every page:
   PCR.Notify : notifications of every module (bell in the user area, red number until read, side panel)
   PCR.Find   : one search for the whole of PRS (home page, and Ctrl+K everywhere else)
   The database decides what each user may see (dw_notifications, dw_search). */
(function (global) {
'use strict';
const P = global.PCR, { U, API, $, $$, icon, Toast, Prefs, Perms, Apps, ROOT } = P;
const esc = U.esc;
const tidy = t => String(t || '').replace(/(\s·\s*){2,}/g, ' · ').replace(/^\s*·\s*|\s*·\s*$/g, '').trim();
const missingFn = e => /could not find|does not exist|schema cache/i.test(e.message || '');

/* =====================================================================
   Notifications
   ===================================================================== */
const META = { payment: ['coins', 'green'], link: ['link', 'green'], receipt: ['receipt', 'green'], documents: ['idcard', 'orange'], gift: ['tag', 'violet'], refund: ['wallet', 'violet'], attendance: ['clock', 'sky'], device: ['phone', 'sky'], visa: ['idcard', 'amber'], bill: ['receipt', 'indigo'],
  overdue: ['alert', 'rose'], return: ['refresh', 'amber'], pickup: ['calendar', 'teal'], service: ['wrench', 'orange'], registration: ['idcard', 'rose'], salik: ['tag', 'violet'], fine: ['alert', 'rose'], collection: ['swap', 'indigo'], security: ['shield', 'rose'] };
const CATS = [['customers', 'From customers', 'people'], ['payments', 'Payments', 'coins'], ['rentals', 'Rentals', 'key'], ['attendance', 'Attendance & staff', 'clock'], ['vehicles', 'Vehicles', 'car'], ['fines', 'Fines & Salik', 'tag'], ['collection', 'Collection', 'wallet'], ['system', 'Security', 'shield']];
const EVERY = 45000, IDLE = 2 * 3600e3;
const N = { items: [], at: 0, err: '', off: false, cat: 'all', only: false, timer: null, act: Date.now(), busy: null };
const boss = () => Perms.isAdmin(P.Shell.user || (API.loadSession() || {}).user);      // v135: only administrators delete notifications
const uid = () => (P.Shell.user && (P.Shell.user.id || P.Shell.user.username)) || 'x';
const KEY = () => 'prs_nf:' + uid();
/* v119 · what each user wants to get — every kind on its own switch, saved for the user (all his devices):
   { off: [kinds], view: 'minimal' | 'compact' | 'detailed', todo: only what needs an action, pop: message when something new arrives }.
   A kind is the first part of the item's key (dw_notifications). Older settings (whole groups off) are taken over. */
const TYPES = [['customers', [['web', 'Website', 'reservations, documents, requests, new customers'], ['pay', 'Payment proof & card details', 'to check'], ['doc', 'Documents received', 'to review'], ['gift', 'Free rental day requested', 'to confirm'], ['refund', 'Deposit answers', 'bank details, card confirmed, keep']]],
  ['payments', [['link', 'Payment links paid', ''], ['rcp', 'Payments received by the team', 'entered by others']]],
  ['rentals', [['over', 'Overdue rentals', ''], ['back', 'Rentals ending today / tomorrow', ''], ['pick', 'Cars to deliver', 'and reservations not finalised'], ['repl', 'Replacement cars', 'the booked car is available, follow-ups']]],
  ['attendance', [['ev', 'Check-in and check-out', 'every employee, every day'], ['att', 'Check-out to approve', 'outside the office'], ['dev', 'Phones to approve', ''], ['visa', 'Staff visas', 'expired or ending in 30 days'], ['bill', 'Mobile bills to finalise', '']]],
  ['vehicles', [['svc', 'Service due', ''], ['alloc', 'Customers of cars to check', ''], ['reg', 'Registration expiry', ''], ['tag', 'Cars without a Salik tag', '']]],
  ['fines', [['fine', 'New traffic fines', 'after an import'], ['salik', 'New Salik trips', 'after an import']]],
  ['collection', [['prs', 'PRS payments to check', '']]], ['system', [['lock', 'Sign-in locked', '5 wrong passwords']]]];
const VIEWS = [['minimal', 'Minimal', 'One line'], ['compact', 'Compact', 'Title and details'], ['detailed', 'Detailed', 'With icon, module and time']];
const typeOf = i => { const k = String(i.key).split(':')[0]; return k === 'late' ? 'pick' : k === 'imp' ? (i.kind === 'salik' ? 'salik' : 'fine') : k; };
const cfg = () => { const c = Prefs.get('notif.cfg'); if (c && typeof c === 'object') return { off: [], view: 'detailed', todo: false, pop: true, ...c }; const m = new Set(Prefs.get('notif.mute') || []); return { off: TYPES.filter(g => m.has(g[0])).flatMap(g => g[1].map(t => t[0])), view: 'detailed', todo: false, pop: true }; };
const list = () => { const c = cfg(), off = new Set(c.off); return N.items.filter(i => !off.has(typeOf(i)) && (!c.todo || i.act)); };
const unread = () => list().filter(i => !i.read);
function ago(iso) {
  const d = (Date.now() - Date.parse(iso)) / 1000;
  if (d < 60) return 'just now'; if (d < 3600) return `${Math.floor(d / 60)} min ago`; if (d < 86400) return `${Math.floor(d / 3600)} h ago`;
  if (d < 172800) return 'yesterday'; return new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
}
const store = () => { try { sessionStorage.setItem(KEY(), JSON.stringify({ at: N.at, items: N.items.slice(0, 150) })); } catch (e) { /* full or private: only slower */ } };
function badge() {
  const n = N.off ? 0 : unread().length, t = n > 99 ? '99+' : String(n);
  $$('.nf-num').forEach(b => { b.hidden = !n; b.textContent = t; });
  $$('.nf-has').forEach(b => b.classList.toggle('has', n > 0));
  $$('[data-nf-open]').forEach(b => { b.hidden = N.off; b.title = n ? `${n} new notification${n === 1 ? '' : 's'}` : 'Notifications'; });
  const mb = $('#menuBtn'); if (mb) mb.classList.toggle('nf-dot', n > 0);
}
async function load(quiet) {
  if (N.off || !API.token) return; if (N.busy) return N.busy;
  N.busy = (async () => {
    try {
      await Prefs.load();
      const before = N.at ? new Set(N.items.map(i => i.key)) : null, r = await API.call('dw_notifications', { p_since: null });
      N.items = r.items || []; if (r.allow) N.allow = r.allow; N.at = Date.now(); N.err = ''; store(); badge(); paint();
      const fresh = before && !quiet && cfg().pop ? unread().filter(i => !before.has(i.key)) : [];
      if (fresh.length === 1) Toast.show(fresh[0].title, 'info', `${tidy(fresh[0].detail)} — ${fresh[0].module}`, 7000);
      else if (fresh.length > 1) Toast.show(`${fresh.length} new notifications`, 'info', fresh.slice(0, 3).map(f => f.title).join(' · '), 7000);
    } catch (e) { if (missingFn(e)) { N.off = true; badge(); } else { N.err = e.message; paint(); } } finally { N.busy = null; }
  })();
  return N.busy;
}
async function mark(keys, read = true) {
  const k = new Set(keys); if (!k.size) return;
  N.items.forEach(i => { if (k.has(i.key)) i.read = read; }); store(); badge(); paint();
  const l = [...k]; for (let i = 0; i < l.length; i += 400) await API.call('dw_notif_read', { p_keys: l.slice(i, i + 400), p_read: read }).catch(e => { if (!missingFn(e)) Toast.warn('Not saved as read', e.message); });
}
const panel = () => $('#nfPanel');
/* v135 · delete (administrators): the notification goes for every user; the payment, document or rental behind it is not touched */
let doomed = null;
function sure(l) {
  const s = $('.nf-sure', panel()); doomed = l && l.length ? l.map(i => i.key) : null; s.hidden = !doomed; if (!doomed) return $('.nf-list', panel()).focus({ preventScroll: true });
  const n = l.length, a = l.filter(i => i.act).length;
  s.innerHTML = `${icon('trash')}<span><b>${n === 1 ? `Delete “${esc(l[0].title)}”?` : `Delete ${n} notifications?`} This cannot be undone.</b><small>${n === 1 ? 'It disappears' : 'They disappear'} for every user.${a ? ` ${a === n ? (n === 1 ? 'It is' : 'They are') : `${a} of them ${a === 1 ? 'is' : 'are'}`} still to do: the work itself stays in its section.` : ' The records themselves stay.'}</small></span><button type="button" class="btn btn-sm" data-nf-no>Cancel</button><button type="button" class="btn btn-sm btn-danger" data-nf-yes>Delete</button>`;
  $('[data-nf-yes]', s).focus();
}
async function remove(b) {
  const k = doomed; if (!k) return; b.disabled = true;
  try { for (let i = 0; i < k.length; i += 400) await API.call('dw_notif_delete', { p_keys: k.slice(i, i + 400) }); const g = new Set(k); N.items = N.items.filter(i => !g.has(i.key)); if (!shown().length) N.cat = 'all'; store(); sure(null); badge(); paint(); Toast.ok(k.length === 1 ? 'Notification deleted' : `${k.length} notifications deleted`); }
  catch (e) { b.disabled = false; Toast.err('Not deleted', missingFn(e) ? 'Run migrations/SQL_098.sql in Supabase first.' : e.message); }
}
const del = i => boss() ? `<button type="button" class="nf-del" data-nf-del="${esc(i.key)}" title="Delete for everybody" aria-label="Delete">${icon('trash')}</button>` : '';
const shown = () => list().filter(i => (N.cat === 'all' || i.cat === N.cat) && (!N.only || !i.read));
function rows() {
  const l = shown();
  if (N.err && !N.items.length) return `<div class="nf-empty">${icon('alert')}<b>Could not check</b><small>Trying again in a moment.</small></div>`;
  if (!N.at) return P.Skel.lines([46, 46, 46, 46, 46]);
  const cf = cfg(), hid = N.items.length - list().length;
  if (!l.length) return `<div class="nf-empty">${icon('check')}<b>${N.only ? 'Everything is read' : 'You are all caught up'}</b>${hid ? `<small>${U.plural(hid, 'notification')} hidden by your settings.</small>` : ''}<small>Payments and documents of customers, deposit answers, rentals to return, attendance, service and registration appear here.</small></div>`;
  const t = new Date(); t.setHours(0, 0, 0, 0); const day = iso => { const d = new Date(iso); return d >= t ? 'Today' : d >= new Date(t - 864e5) ? 'Yesterday' : 'Earlier'; }, g = {}; l.forEach(i => (g[day(i.at)] = g[day(i.at)] || []).push(i));
  return ['Today', 'Yesterday', 'Earlier'].filter(k => g[k]).map(k => `<div class="nf-day">${k}<span>${g[k].length}</span></div>${g[k].map(i => { const m = META[i.kind] || ['info', 'slate'];
    if (cf.view !== 'detailed') return `<div class="nf-row v-${cf.view} ${i.read ? '' : 'new'}"><a href="${ROOT}${esc(i.url)}" data-nf="${esc(i.key)}" title="${esc(`${i.title} · ${tidy(i.detail)} · ${i.module}`)}"><span class="nf-dt t-${m[1]}"></span><span class="nf-tx"><b>${esc(i.title)}${cf.view === 'minimal' ? ` <small>${esc(tidy(i.detail).split(' · ')[0])}</small>` : ''}</b>${cf.view === 'compact' ? `<small>${esc(tidy(i.detail))}</small>` : ''}</span>${i.act ? '<span class="chip sm t-amber plain">to do</span>' : ''}<time>${ago(i.at).replace(' ago', '')}</time></a>
      <button type="button" class="nf-mk" data-nf-mk="${esc(i.key)}" title="${i.read ? 'Mark as unread' : 'Mark as read'}" aria-label="${i.read ? 'Mark as unread' : 'Mark as read'}"><i></i></button>${del(i)}</div>`;
    return `<div class="nf-row ${i.read ? '' : 'new'}"><a href="${ROOT}${esc(i.url)}" data-nf="${esc(i.key)}"><span class="nf-ic t-${m[1]}">${icon(m[0])}</span><span class="nf-tx"><b>${esc(i.title)}</b><small>${esc(tidy(i.detail))}</small><em>${esc(i.module)} · ${ago(i.at)}${i.act ? ' · <span class="chip sm t-amber plain">to do</span>' : ''}</em></span></a>
      <button type="button" class="nf-mk" data-nf-mk="${esc(i.key)}" title="${i.read ? 'Mark as unread' : 'Mark as read'}" aria-label="${i.read ? 'Mark as unread' : 'Mark as read'}"><i></i></button>${del(i)}</div>`; }).join('')}`).join('');
}
function paint() {
  const p = panel(); if (!p || p.hidden || draft) return;
  const all = list(), n = unread().length, c = k => all.filter(i => i.cat === k);
  $('.nf-sub', p).textContent = all.length ? `${U.plural(all.length, 'notification')}${n ? ` · ${n} new` : ' · all read'}` : 'Nothing waiting';
  $('[data-nf-all]', p).hidden = !n;
  const da = $('[data-nf-delall]', p); if (da) { const k = shown().length; da.hidden = !k; da.innerHTML = `${icon('trash')}Delete ${N.cat === 'all' && !N.only ? 'all' : 'these'} (${k})`; }
  $('.nf-cats', p).innerHTML = [['all', 'All', 'bell']].concat(CATS.filter(x => c(x[0]).length)).map(([k, l]) => { const a = k === 'all' ? all : c(k), u = a.filter(i => !i.read).length; return `<button type="button" class="fchip ${N.cat === k ? 'active' : ''}" data-nf-cat="${k}">${l}<i>${a.length}</i>${u ? '<em class="nf-pip"></em>' : ''}</button>`; }).join('');
  $('.nf-list', p).innerHTML = rows();
  $('.nf-foot small', p).textContent = N.err ? 'Could not check — trying again' : N.at ? `Checked ${ago(new Date(N.at).toISOString())}` : 'Checking…';
$('[data-nf-gear]', p).classList.toggle('on', cfg().off.length > 0 || cfg().todo);
}
/* ---- settings: a draft that is saved with one button ---- */
let draft = null;
const mine = () => { const al = N.allow && new Set(N.allow); return TYPES.map(([c, t]) => [c, al ? t.filter(x => al.has(x[0])) : t]).filter(g => g[1].length); };
const sw = (attr, on, label) => `<label class="switch nf-sw"><input type="checkbox" ${attr} ${on ? 'checked' : ''} aria-label="${esc(label)}"><i></i></label>`;
function setHtml() {
  const g = mine(), all = g.flatMap(x => x[1].map(t => t[0])), on = all.filter(t => !draft.off.has(t)).length, cnt = {}; N.items.forEach(i => { const t = typeOf(i); cnt[t] = (cnt[t] || 0) + 1; });
  return `<div class="nf-sbody"><section><h4>How they look</h4><div class="nf-views">${VIEWS.map(([k, l, s]) => `<button type="button" data-nv="${k}" class="${draft.view === k ? 'on' : ''}" aria-pressed="${draft.view === k}"><span class="nf-pv ${k}"><i></i><i></i><i></i></span><b>${l}</b><small>${s}</small></button>`).join('')}</div></section>
    <section class="nf-sg"><div class="nf-sr"><span><b>Only what needs an action</b><small>Hides information such as payments received and check-ins</small></span>${sw('data-ng="todo"', draft.todo, 'Only what needs an action')}</div><div class="nf-sr"><span><b>Message when something new arrives</b><small>A short message at the bottom of the page</small></span>${sw('data-ng="pop"', draft.pop, 'Message when something new arrives')}</div></section>
    <section><h4>What you get <em>${on} of ${all.length} on</em><span class="spacer"></span><button type="button" class="btn btn-xs" data-na="all">Select all</button><button type="button" class="btn btn-xs" data-na="none">Clear all</button><button type="button" class="btn btn-xs" data-na="act" title="Everything except check-ins, payments of the team, new trips and fines">Important only</button></h4>
      <div class="nf-grid">${g.map(([c, t]) => { const m = CATS.find(x => x[0] === c), n = t.filter(x => !draft.off.has(x[0])).length; return `<div class="nf-sg"><div class="nf-sh">${icon(m[2])}<b>${m[1]}</b><small>${n}/${t.length}</small><span class="spacer"></span>${sw(`data-nc="${c}" ${n && n < t.length ? 'data-part' : ''}`, n > 0, 'All of ' + m[1])}</div>${t.map(([k, l, s]) => `<div class="nf-sr"><span><b>${l}</b>${s ? `<small>${s}</small>` : ''}</span>${cnt[k] ? `<em>${cnt[k]}</em>` : ''}${sw(`data-nt="${k}"`, !draft.off.has(k), l)}</div>`).join('')}</div>`; }).join('')}</div></section></div>`;
}
function settings(on) {
  const p = panel(); if (!p) return; const s = $('.nf-set', p);
  if (!on) { draft = null; s.hidden = true; p.classList.remove('nf-setting'); $('.nf-side h3', p).textContent = 'Notifications'; paint(); return; }
  const c = cfg(); draft = { ...c, off: new Set(c.off) }; p.classList.add('nf-setting'); s.hidden = false; $('.nf-side h3', p).textContent = 'Notification settings'; $('.nf-sub', p).textContent = 'For you only, on all your devices'; s.innerHTML = setHtml() + '<footer class="nf-sfoot"><button type="button" class="btn" data-nx="cancel">Cancel</button><span class="spacer"></span><button type="button" class="btn btn-primary" data-nx="save">' + icon('check') + 'Save</button></footer>'; s.scrollTop = 0;
}
function setPaint() { const s = $('.nf-set', panel()), b = $('.nf-sbody', s), y = b.scrollTop; b.outerHTML = setHtml(); $('.nf-sbody', s).scrollTop = y; }
function setClick(e) {
  const q = s => e.target.closest(s); let b;
  if ((b = q('[data-nv]'))) { draft.view = b.dataset.nv; setPaint(); return true; }
  if ((b = q('[data-na]'))) { const all = mine().flatMap(x => x[1].map(t => t[0])); draft.off = new Set(b.dataset.na === 'none' ? all : b.dataset.na === 'act' ? all.filter(t => ['ev', 'rcp', 'fine', 'salik', 'bill', 'tag'].includes(t)) : []); setPaint(); return true; }
  if ((b = q('[data-nx]'))) { if (b.dataset.nx === 'save') { const c = { off: [...draft.off], view: draft.view, todo: draft.todo, pop: draft.pop }; Prefs.set('notif.cfg', c); N.cat = 'all'; settings(false); badge(); Toast.ok('Notification settings saved', c.off.length ? `${U.plural(c.off.length, 'kind')} switched off` : 'You get everything'); } else settings(false); return true; }
  return false;
}
function setChange(e) {
  const d = e.target.dataset, on = e.target.checked;
  if (d.ng) draft[d.ng] = on; else if (d.nt) { if (on) draft.off.delete(d.nt); else draft.off.add(d.nt); } else if (d.nc) (mine().find(g => g[0] === d.nc) || [0, []])[1].forEach(t => { if (on) draft.off.delete(t[0]); else draft.off.add(t[0]); }); else return false;
  setPaint(); return true;
}
let back = null;
function close() { const p = panel(); if (!p || p.hidden) return; sure(null); if (draft) settings(false); p.classList.remove('open'); setTimeout(() => { p.hidden = true; }, 180); document.documentElement.classList.remove('nf-lock'); if (back && back.isConnected) back.focus(); }
function open() {
  let p = panel(); back = document.activeElement;
  if (!p) {
    p = document.createElement('div'); p.id = 'nfPanel'; p.className = 'nf-wrap'; p.hidden = true;
    p.innerHTML = `<div class="nf-back" data-nf-x></div><aside class="nf-side" role="dialog" aria-modal="true" aria-label="Notifications"><header><span class="nf-hic">${icon('bell')}</span><div><h3>Notifications</h3><p class="nf-sub"></p></div><span class="spacer"></span>
        <button type="button" class="btn btn-sm" data-nf-all>${icon('check')}Mark all read</button><button type="button" class="icon-btn ghost" data-nf-gear title="Notification settings" aria-label="Notification settings">${icon('gear')}</button><button type="button" class="icon-btn ghost" data-nf-x aria-label="Close">${icon('x')}</button></header>
      <div class="nf-set" hidden></div><div class="nf-bar"><div class="nf-cats filter-chips"></div><label class="nf-only"><input type="checkbox" data-nf-only>New only</label></div><div class="nf-list" tabindex="-1"></div><div class="nf-sure" hidden></div><footer class="nf-foot"><small></small><span class="spacer"></span>${boss() ? '<button type="button" class="btn btn-sm nf-da" data-nf-delall hidden></button>' : ''}<button type="button" class="btn btn-sm" data-nf-re>${icon('refresh')}Check now</button></footer></aside>`;
    document.body.appendChild(p);
    p.addEventListener('click', e => {
      const q = s => e.target.closest(s); let b;
      if (q('[data-nf-x]')) return close();
      if (q('[data-nf-all]')) return mark(unread().map(i => i.key));
      if (q('[data-nf-gear]')) return settings(!draft);
      if (draft && q('.nf-set')) return void setClick(e);
      if (q('[data-nf-re]')) return load(true);
      if (q('[data-nf-delall]')) return sure(shown());
      if ((b = q('[data-nf-del]'))) return sure(N.items.filter(i => i.key === b.dataset.nfDel));
      if (q('[data-nf-no]')) return sure(null);
      if (q('[data-nf-yes]')) return remove(q('[data-nf-yes]'));
      if ((b = q('[data-nf-cat]'))) { N.cat = b.dataset.nfCat; paint(); $('.nf-list', p).scrollTop = 0; return; }
      if ((b = q('[data-nf-mk]'))) { const i = N.items.find(x => x.key === b.dataset.nfMk); return i && mark([i.key], !i.read); }
      if ((b = q('a[data-nf]'))) {
        const k = b.dataset.nf; if (e.ctrlKey || e.metaKey || e.shiftKey) return mark([k]);
        e.preventDefault(); const href = b.href;   // saved as read first (the page is left), then the exact place opens
        Promise.race([mark([k]), new Promise(r => setTimeout(r, 1200))]).then(() => { close(); const same = href.split('#')[0] === location.href.split('#')[0]; location.href = href; if (same && location.hash === '#' + (href.split('#')[1] || '')) location.reload(); else if (same && /collection-center/.test(href)) location.reload(); });
      }
    });
    p.addEventListener('change', e => { if (draft && setChange(e)) return; if (e.target.matches('[data-nf-only]')) { N.only = e.target.checked; paint(); } });
    p.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); if (draft) settings(false); else close(); } });
  }
  p.hidden = false; document.documentElement.classList.add('nf-lock'); requestAnimationFrame(() => { p.classList.add('open'); $('.nf-list', p).focus(); }); paint(); if (Date.now() - N.at > 8000) load(true);
}
const Notify = {
  open, close, load, badge, mark, get items() { return N.items; }, get unread() { return unread().length; },
  start() {
    if (this.on === uid()) { badge(); return; } this.on = uid();
    // v127: live chat with customers of the website; the database answers whether this user is an administrator or a live agent
    if (!P.EMBED) setTimeout(() => (P.LiveChat ? P.LiveChat.start() : P.Libs.script(ROOT + 'website/live-chat.js?v=' + String(P.VERSION).slice(1)).catch(() => {})), 900);
    N.items = []; N.at = 0; N.off = false;
    try { const c = JSON.parse(sessionStorage.getItem(KEY()) || 'null'); if (c && Date.now() - c.at < 6 * 3600e3) { N.items = c.items || []; N.at = c.at; } } catch (e) { /* */ }
    badge(); if (!N.at || Date.now() - N.at > 20000) load(); else Prefs.load().then(badge);
    clearInterval(N.timer);
    // not while the tab is hidden, and not when nobody used the page for two hours (the sign-in then ends by itself)
    N.timer = setInterval(() => { if (!document.hidden && Date.now() - N.act < IDLE) load(); }, EVERY);
    if (!Notify.bound) { Notify.bound = true; ['pointerdown', 'keydown'].forEach(t => document.addEventListener(t, () => { N.act = Date.now(); }, { passive: true, capture: true }));
      document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - N.at > 15000) load(); });
      document.addEventListener('click', e => { const b = e.target.closest('[data-nf-open]'); if (b) { e.preventDefault(); if (P.Shell.closeAll) P.Shell.closeAll(); open(); } }); }
  }
};

/* =====================================================================
   Search
   ===================================================================== */
const TONE = { user: 'orange', building: 'violet', key: 'sky', calendar: 'teal', receipt: 'indigo', coins: 'green', car: 'sky', alert: 'rose', tag: 'violet', people: 'teal', wrench: 'orange', shield: 'indigo', wallet: 'violet', doc: 'slate', link: 'green', send: 'teal' };
const can = (a, x) => Perms.can(P.Shell.user || Perms.current, a, x || 'view'), adm = () => Perms.isAdmin(P.Shell.user || Perms.current);
// every page and common action: [title, where, address, words, who]
const PAGES = [
  ['New reservation', 'Reservations', 'rentals/#/reservations/new', 'book booking car add', () => can('ra.reservations', 'add')], ['Active reservations', 'Reservations', 'rentals/#/reservations/active', 'bookings', () => can('ra.reservations')], ['All reservations', 'Reservations', 'rentals/#/reservations/all', 'bookings history', () => can('ra.reservations')],
  ['Due today', 'Rentals', 'rentals/#/agreements/today', 'returns overdue tomorrow', () => can('ra.agreements')], ['All rental agreements', 'Rentals', 'rentals/#/agreements/list', 'contracts', () => can('ra.agreements')], ['Monthly renewals', 'Rentals', 'rentals/#/renewals', 'billing extend renew', () => can('ra.agreements')], ['Upcoming returns', 'Rentals', 'rentals/#/agreements/returns', 'closing', () => can('ra.agreements')], ['Closed rentals', 'Rentals', 'rentals/#/agreements/closed', 'history', () => can('ra.agreements')],
  ['Customer payments', 'Rentals', 'rentals/#/payments', 'proof card details receipt bank transfer', () => can('ra.payments')], ['Fleet calendar', 'Rentals', 'rentals/#/calendar', 'availability', () => can('ra.agreements')], ['Rental settings', 'Rentals', 'rentals/#/settings', 'mileage fuel e-mail terms', () => can('ra.settings')],
  ['All vehicles', 'Vehicles Center', 'vehicles/#/fleet', 'cars fleet', () => can('vc.fleet')], ['Registrations', 'Vehicles Center', 'vehicles/#/registrations', 'rta expiry mulkiya insurance passing', () => can('vc.registrations')], ['Salik tags', 'Vehicles Center', 'vehicles/#/salik', 'toll compliance missing', () => can('vc.salik')], ['Rental rates', 'Vehicles Center', 'vehicles/#/rates', 'daily weekly monthly price excess', () => can('vc.rates')], ['Maintenance', 'Vehicles Center', 'vehicles/#/maintenance', 'service oil mileage odometer due', () => can('vc.maintenance')], ['Work orders', 'Vehicles Center', 'vehicles/#/workorders', 'repair workshop garage', () => can('vc.workorders')], ['Fines summary by vehicle', 'Vehicles Center', 'vehicles/#/summary', 'traffic', () => can('vc.fleet')], ['Import & update vehicles', 'Vehicles Center', 'vehicles/#/import', 'rta report cards upload', () => can('vc.import', 'import')], ['Vehicle reports', 'Vehicles Center', 'vehicles/#/reports', 'excel pdf fleet list', () => can('vc.reports')],
  ['All customers', 'Customers Base', 'customers/#/customers/all', 'clients profiles', () => can('cu.customers')], ['Incomplete profiles', 'Customers Base', 'customers/#/incomplete', 'missing', () => can('cu.customers')], ['Document updates', 'Customers Base', 'customers/#/doc-updates', 'upload review emirates id passport', () => can('cu.customers')], ['Document reminders', 'Customers Base', 'customers/#/reminders', 'expired licence', () => can('cu.customers')], ['Offers & greetings', 'Customers Base', 'customers/#/campaigns', 'marketing whatsapp campaign', () => can('cu.customers')], ['Rental list', 'Customers Base', 'customers/#/rental-list', 'long term overdue ending return date caryaati rental contracts report extend', () => can('cu.customers')], ['Free days', 'Customers Base', 'customers/#/free-days', 'gift redeem new year', () => can('cu.customers')], ['Rental check (Caryaati)', 'Customers Base', 'customers/#/rental-check', 'contracts import', () => can('cu.customers')], ['Companies', 'Customers Base', 'customers/#/companies', 'corporate trn', () => can('cu.companies')],
  ['Cash Vault', 'Collection Center', 'collection-center/#cash-vault', 'cash count notes', () => can('cc.cash_vault')], ['Received', 'Collection Center', 'collection-center/#received', 'collections income', () => can('cc.received')], ['Expenses', 'Collection Center', 'collection-center/#expenses', 'spent supplier', () => can('cc.expenses')], ['Collection reports', 'Collection Center', 'collection-center/#reports', 'bank charges reconciliation', () => can('cc.reports')], ['Collection summary', 'Collection Center', 'collection-center/#summary', 'day by day sheet', () => can('cc.reports')], ['Deposit refunds', 'Collection Center', 'collection-center/#refunds', 'refund bank card', () => can('cc.refunds')],
  ['Traffic fines', 'Traffic Fines', 'traffic/#/fines', 'dubai police rta', () => can('tr.fines')], ['Fine follow-ups', 'Traffic Fines', 'traffic/#/fines/followups', 'reminders', () => can('tr.fines')], ['Non-payable fines (black points)', 'Traffic Fines', 'traffic/#/fines/nonpayable', 'transfer points', () => can('tr.fines')], ['Fine invoices', 'Traffic Fines', 'traffic/#/fines/invoices', '', () => can('tr.fines')], ['Salik trips', 'Salik Trips', 'traffic/#/salik', 'toll darb parking', () => can('tr.salik')], ['Salik invoices', 'Salik Trips', 'traffic/#/salik/invoices', '', () => can('tr.salik')],
  ['Deposit Waiver dashboard', 'Deposit Waiver', 'deposit-waiver/#/dashboard', 'cardoo', () => can('dw.dashboard')], ['Waiver collections', 'Deposit Waiver', 'deposit-waiver/#/collections', 'outstanding remind customers', () => can('dw.collections')], ['Cardoo account', 'Deposit Waiver', 'deposit-waiver/#/cardoo', 'invoices statement', () => can('dw.cardoo')], ['Cardoo claims', 'Deposit Waiver', 'deposit-waiver/#/claims', '', () => can('dw.claims')], ['Waiver contracts', 'Deposit Waiver', 'deposit-waiver/#/contracts', '', () => can('dw.records')], ['Profitability', 'Deposit Waiver', 'deposit-waiver/#/profit', 'margin', () => can('dw.profit')], ['Import & sync Caryaati', 'Deposit Waiver', 'deposit-waiver/#/import', 'reports upload', () => can('dw.import')],
  ['Staff management', 'Attendance & Payroll', 'payroll/#/staff', 'employees salary visa', adm], ['Monthly attendance', 'Attendance & Payroll', 'payroll/#/attendance', 'late absent check-in leave', adm], ['Device requests', 'Attendance & Payroll', 'payroll/#/devices', 'phone approve', adm], ['Payroll', 'Attendance & Payroll', 'payroll/#/payroll', 'salary sif wps', adm], ['Mobile bills (du)', 'Attendance & Payroll', 'payroll/#/bills', 'telephone', adm], ['Office timings', 'Attendance & Payroll', 'payroll/#/settings/hours', 'working hours ramadan late early open close', adm], ['Attendance QR code', 'Attendance & Payroll', 'payroll/#/qr', '', adm],
  ['Parking messages', 'Tools Box', 'tools/#/parking', 'parkin sms dubai police move vehicle', () => can('tb.parking') && (can('cu.customers') || can('ra.agreements'))], ['Parking patch for Caryaati', 'Tools Box', 'tools/#/parkpatch', 'salik export trips report excel xls parking upload', () => can('tb.parkpatch') && (can('tr.salik', 'edit') || can('tr.salik', 'export'))], ['Quotation', 'Tools Box', 'tools/#/quote', 'offer price', () => can('tb.quote') && can('ra.reservations')], ['Create payment link file', 'Tools Box', 'tools/#/link', 'batch csv', () => can('tb.link')], ['PDF tools', 'Tools Box', 'tools/#/pdf', 'jpg convert', () => can('tb.pdf')],
  ['NRM contract', 'Tools Box', 'tools/#/nrm', 'nrm new contract driver', () => can('tb.nrm', 'add')], ['Saved NRM contracts', 'Tools Box', 'tools/#/nrm/records', 'nrm existing records list', () => can('tb.nrm')], ['Returning customers report', 'Tools Box', 'tools/#/returning', 'expected return date come back customer', () => can('tb.returning')], ['Replacement cars', 'Tools Box', 'tools/#/replacement', 'replacement car exchange waiting booked vehicle available', () => can('tb.replacement')],
  ['Website overview', 'Website', 'website/#/home', 'public site online booking', () => Perms.can(P.Shell.user || Perms.current, 'web.*', 'view')], ['Website listings', 'Website', 'website/#/cars', 'cars models publish', () => can('web.vehicles')], ['Website photos', 'Website', 'website/#/photos', 'pictures gallery', () => can('web.photos')], ['Website prices', 'Website', 'website/#/prices', 'rates seasons vat', () => can('web.pricing')], ['Website offers', 'Website', 'website/#/offers', 'promo code discount', () => can('web.promos')], ['Website requests', 'Website', 'website/#/requests', 'messages inquiries extension cancel', () => can('web.accounts')], ['Website homepage', 'Website', 'website/#/homepage', 'sections menu footer', () => can('web.content')], ['Website pages & guides', 'Website', 'website/#/pages', 'terms privacy faq blog', () => can('web.content')], ['Website hours & reservations', 'Website', 'website/#/booking', 'opening holidays', () => can('web.availability')],
  ['Users', 'Users & Access', 'users/#/users', 'permissions sign-in', adm], ['Access overview', 'Users & Access', 'users/#/matrix', 'who can do what', adm], ['Sign-in & change log', 'Users & Access', 'users/#/activity', 'history', adm], ['File storage', 'Users & Access', 'users/#/files', '', adm], ['My account', 'Users & Access', 'users/#/me', 'photo name profile', () => true], ['Change password', 'Users & Access', 'users/#/password', 'devices sign out', () => true]
];
const RK = () => 'prs_find:' + uid();
const recent = { get() { try { return JSON.parse(localStorage.getItem(RK()) || '[]'); } catch (e) { return []; } }, add(q) { try { localStorage.setItem(RK(), JSON.stringify([q].concat(this.get().filter(x => x.toLowerCase() !== q.toLowerCase())).slice(0, 7))); } catch (e) { /* */ } } };
function hl(t, q) {   // the typed words are marked
  let s = tidy(t); const w = q.toLowerCase().split(/\s+/).filter(x => x.length > 1).sort((a, b) => b.length - a.length).slice(0, 4).map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!w.length) return esc(s); return s.split(new RegExp(`(${w.join('|')})`, 'ig')).map((x, i) => (i % 2 ? `<mark>${esc(x)}</mark>` : esc(x))).join('');
}
const cache = new Map();
/** v131: the module (icon of the home page) a result belongs to, from its address */
function moduleOf(url) {
  const u = String(url || ''), dir = u.split('/')[0] + '/', sec = (/#\/([a-z-]+)/.exec(u) || [])[1] || '';
  const id = { 'rentals/': /^reservations/.test(sec) || (sec === 'calendar') ? 'rs' : 'ra', 'traffic/': /salik|darb/.test(sec) ? 'sl' : 'tf' }[dir];
  return Apps.list.find(a => (id ? a.id === id : a.path.split('#')[0] === dir)) || null;
}
/** search field + result box; used by the home page and by the Ctrl+K window */
function bind(input, box, opt = {}) {
  let seq = 0, groups = [], cur = 'all', q = '';
  const row = (i) => `<a class="hm-cu-i hm-sr-i" href="${ROOT}${esc(i.url)}"><span class="hm-sr-ic t-${TONE[i.icon] || 'slate'}">${icon(i.icon || 'search')}</span><span><b>${hl(i.title, q)}</b><small>${hl(i.sub, q)}</small></span>${from(i.url)}${icon('arrow-right', 'hm-sr-go')}</a>`;
  // the small icon of the module, the same picture as on the home page; other pages: the module's sign in its colours
  const from = url => { const a = moduleOf(url); return a ? `<span class="gf-from" title="In ${esc(a.full)}" aria-label="In ${esc(a.full)}">${opt.art ? opt.art(a) : `<span class="gf-sign" style="--c:${a.color};--c2:${a.color2}">${icon(a.icon)}</span>`}<em>${esc(a.name)}</em></span>` : ''; };
  const foot = '<div class="hm-sr-foot"><span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Tab</kbd> next section</span><span><kbd>Esc</kbd> close</span></div>';
  const pages = () => { const w = q.toLowerCase().split(/\s+/).filter(Boolean); const mods = Apps.forUser(P.Shell.user || Perms.current).filter(a => w.every(x => `${a.name} ${a.full} ${a.keys}`.toLowerCase().includes(x)) && `${a.name} ${a.full}`.toLowerCase().includes(w[0])).slice(0, 3).map(a => ({ title: a.full, sub: 'Module', url: a.path, icon: a.icon })); return mods.concat(PAGES.filter(p => { const t = `${p[0]} ${p[1]} ${p[3]}`.toLowerCase(); return w.every(x => t.includes(x)) && p[4](); }).sort((a, b) => b[0].toLowerCase().startsWith(w[0]) - a[0].toLowerCase().startsWith(w[0])).slice(0, 6).map(p => ({ title: p[0], sub: p[1], url: p[2], icon: 'grid' }))).slice(0, 8); };
  const draw = (loading) => {
    const all = groups.slice(), pg = pages(); if (pg.length) all.unshift({ group: 'Pages', items: pg });
    if (cur !== 'all' && !all.some(g => g.group === cur)) cur = 'all';
    const n = all.reduce((t, g) => t + g.items.length, 0), shown = cur === 'all' ? all : all.filter(g => g.group === cur), lim = cur === 'all' ? (all.length > 6 ? 4 : 5) : 99;
    box.innerHTML = `${all.length > 1 ? `<div class="gf-tabs"><button type="button" class="${cur === 'all' ? 'on' : ''}" data-gf="all">All<i>${n}</i></button>${all.map(g => `<button type="button" class="${cur === g.group ? 'on' : ''}" data-gf="${esc(g.group)}">${esc(g.group)}<i>${g.items.length}${g.items.length >= 8 ? '+' : ''}</i></button>`).join('')}</div>` : ''}<div class="gf-list">
      ${shown.map(g => `<div class="hm-cu-h">${esc(g.group)}<span>${g.items.length}${g.items.length >= 8 ? '+' : ''}</span></div>${g.items.slice(0, lim).map(row).join('')}${cur === 'all' && g.items.length > lim ? `<button type="button" class="gf-more" data-gf="${esc(g.group)}">Show all ${esc(g.group.toLowerCase())}</button>` : cur !== 'all' && g.more ? `<a class="gf-more" href="${ROOT}${esc(g.more)}">Open the full list ${icon('arrow-right')}</a>` : ''}`).join('')}
      ${loading ? `<div class="hm-sr-skel">${'<div class="hm-sr-sk"><i></i><span><b></b><small></small></span></div>'.repeat(n ? 2 : 4)}</div>` : !n ? `<div class="hm-cu-e">${icon('search')}Nothing found for “${esc(q)}”. Try a part of the name, the plate, a mobile or a contract number.</div>` : ''}</div>${foot}`;
    box.hidden = false; const f = box.querySelector('.hm-cu-i'); if (f) f.classList.add('active');
  };
  const hints = () => { const r = recent.get(); q = ''; groups = []; box.innerHTML = `<div class="gf-list">${r.length ? `<div class="hm-cu-h">Recent searches</div><div class="gf-rec">${r.map(x => `<button type="button" data-gfq="${esc(x)}">${icon('clock')}${esc(x)}</button>`).join('')}</div>` : ''}<div class="hm-cu-h">You can search for</div><p class="gf-tip">customer or company · mobile · e-mail · Emirates ID · plate or chassis · contract, reservation, quotation · invoice, receipt, amount or card digits · fine, Salik transaction · work order · refund, expense, collection · staff · any page of PRS</p></div>`; box.hidden = false; };
  const go = U.debounce(async () => {
    const my = ++seq, k = q.toLowerCase(), hit = cache.get(k);
    if (hit && Date.now() - hit.at < 30000) { groups = hit.g; return draw(); }
    try { const g = await API.call('dw_search', { p_q: q }); if (my !== seq) return; groups = g || []; cache.set(k, { at: Date.now(), g: groups }); if (cache.size > 40) cache.delete(cache.keys().next().value); draw(); }
    catch (e) { if (my !== seq) return; groups = []; draw(); if (!missingFn(e)) box.querySelector('.gf-list').insertAdjacentHTML('beforeend', `<div class="hm-cu-e">${icon('alert')}The search did not answer: ${esc(e.message)}</div>`); }
  }, 180);
  input.addEventListener('input', () => { q = input.value.trim(); if (q.length < 2) { seq++; groups = []; if (opt.always || document.activeElement === input) hints(); else box.hidden = true; return; } const keep = groups; groups = []; if (keep.length && box.querySelector('.gf-list') && !box.hidden) { groups = keep; draw(true); } else draw(true); go(); });
  input.addEventListener('focus', () => { if (input.value.trim().length < 2) hints(); else if (box.innerHTML) box.hidden = false; });
  box.addEventListener('mousemove', e => { const a = e.target.closest('.hm-cu-i'); if (a && !a.classList.contains('active')) $$('.hm-cu-i', box).forEach(x => x.classList.toggle('active', x === a)); });
  box.addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });
  box.addEventListener('click', e => { const t = e.target.closest('[data-gf]'), r = e.target.closest('[data-gfq]'), a = e.target.closest('a');
    if (t) { cur = t.dataset.gf; draw(); return; } if (r) { input.value = r.dataset.gfq; input.dispatchEvent(new Event('input')); input.focus(); return; }
    if (a) { if (q.length > 1) recent.add(q); if (opt.leave) opt.leave(a, e); } });
  input.addEventListener('keydown', e => {
    const its = box.hidden ? [] : $$('.hm-cu-i', box), i = its.findIndex(x => x.classList.contains('active'));
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (!its.length) return; e.preventDefault(); const n = (i + (e.key === 'ArrowDown' ? 1 : -1) + its.length) % its.length; its.forEach((x, j) => x.classList.toggle('active', j === n)); its[n].scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Tab' && !box.hidden && box.querySelector('.gf-tabs') && !e.altKey) { const b = $$('.gf-tabs button', box), c = b.findIndex(x => x.classList.contains('on')); e.preventDefault(); b[(c + (e.shiftKey ? -1 : 1) + b.length) % b.length].click(); const on = box.querySelector('.gf-tabs .on'); if (on) on.scrollIntoView({ block: 'nearest', inline: 'center' }); }
    else if (e.key === 'Enter') { const a = its[i] || its[0]; if (a) { e.preventDefault(); if (e.ctrlKey || e.metaKey) { recent.add(q); global.open(a.href, '_blank', 'noopener'); } else a.click(); } }
    else if (e.key === 'Escape' && !opt.always) { if (!box.hidden) { box.hidden = true; e.stopPropagation(); } else input.blur(); }
  });
  return { hints };
}
const Find = {
  bind, PAGES,
  open() {
    let d = $('#gfDlg');
    if (!d) {
      d = document.createElement('dialog'); d.id = 'gfDlg'; d.className = 'gf-dlg';
      d.innerHTML = `<label class="hm-search">${icon('search')}<input type="search" placeholder="Search the whole of PRS…" autocomplete="off" aria-label="Search the whole of PRS"><kbd>Esc</kbd></label><div class="gf-box"></div>`;
      document.body.appendChild(d); const i = d.querySelector('input'), b = d.querySelector('.gf-box');
      Find.w = bind(i, b, { always: true, leave: (a, e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; const same = a.href.split('#')[0] === location.href.split('#')[0]; d.close(); if (same && /collection-center/.test(a.href)) { e.preventDefault(); location.href = a.href; location.reload(); } } });
      d.addEventListener('click', e => { if (e.target === d) d.close(); }); d.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); d.close(); } });
    }
    if (d.open) return d.close(); d.showModal(); const i = d.querySelector('input'); i.value = ''; Find.w.hints(); i.focus();
  }
};
P.Notify = Notify; P.Find = Find;
document.dispatchEvent(new CustomEvent('pcr:hub'));
if (P.Shell.user && API.token) Notify.start();
})(window);
