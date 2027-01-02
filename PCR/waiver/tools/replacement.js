/* =====================================================================
   PRS · Tools Box › Replacement Cars  (tools/replacement.js, v137)
   ---------------------------------------------------------------------
   Contracts that drive a replacement car until the car they booked is available. An entry is made in the reservation
   (switch "Replacement car"), or here for an open rental. Whether the wanted car is available is worked out by the database
   each time (available, Salik tag, not at a workshop, not booked), and the notifications of PRS tell it.
   When the rental is exchanged to the wanted car, the entry moves to "Done" by itself; it can also be marked by hand.
   Messages: ready texts by WhatsApp and e-mail (the layout of all customer e-mails: RaDocs.mailCard), follow-ups, history.
   Database (SQL_100): ra_repl_list, ra_repl_do, ra_repl_find, ra_repl_set, ra_repl_contracts; messages: ra_message_log, ra_messages.
   ===================================================================== */
(function () {
'use strict';
const { API, $, $$, icon, U, Toast, Modal, ROOT, Perms, DataTable, Libs, Skel, Brand, Contact, DateQuick } = window.PCR;
const esc = U.esc, V = '?v=' + String(window.PCR.VERSION || '').replace(/^v/, '');
const S = { el: null, user: null, rows: null, f: 'wait', T: null };
const p2 = n => String(n).padStart(2, '0'), dmy = s => (s ? `${String(s).slice(8, 10)}/${String(s).slice(5, 7)}/${String(s).slice(0, 4)}` : '');
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date());
const at = s => { if (!s) return ''; const d = new Date(new Date(s).toLocaleString('en-US', { timeZone: 'Asia/Dubai' })); return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
const name = n => String(n || '').replace(/\s+/g, ' ').trim().toLowerCase().replace(/(^|[\s'-])\S/g, m => m.toUpperCase());
const car = t => String(t || '').split(' ').map(x => (x.length < 4 || /\d/.test(x) || /[a-z]/.test(x) ? x : name(x))).join(' ');
const missing = m => /could not find|does not exist|schema cache/i.test(m || ''), sqlText = 'Run migrations/SQL_100.sql in Supabase first.', say = e => (missing(e.message) ? sqlText : e.message);
const st = r => (r.status !== 'waiting' ? 'done' : r.free.length ? 'ready' : 'wait'), due = r => r.status === 'waiting' && r.follow_on && r.follow_on <= today();
const F = [['wait', 'Waiting', r => r.status === 'waiting'], ['ready', 'Car available', r => st(r) === 'ready'], ['due', 'Follow up', due], ['done', 'Done', r => r.status !== 'waiting'], ['all', 'All', () => true]];
const HOW = { exchange: 'Exchanged to the wanted car', manual: 'Marked as done', closed: 'Rental closed', cancelled: 'Rental cancelled' };
const days = r => Math.max(0, Math.round((Date.parse(today()) - Date.parse(String(r.created_at).slice(0, 10))) / 864e5)), link = r => `${ROOT}rentals/#/${r.kind === 'agreement' ? `agreements/id/${r.ref_id}` : `reservations/open/${r.ref_id}`}`;
const plate = p => (p ? `<span class="rp-pl">${esc(p)}</span>` : '');
const tag = r => (st(r) === 'ready' ? `<span class="chip t-green">${r.want.vehicle_id ? 'Available now' : `${r.free.length}${r.free.length > 11 ? '+' : ''} available now`}</span>` : r.status === 'waiting' ? '<span class="chip t-amber">Not available yet</span>' : `<span class="chip ${r.status === 'done' ? 't-green' : 't-slate'}">${r.status === 'done' ? 'Done' : 'Ended'}</span>`);

/* ------------------------------ the list ------------------------------ */
function render(el, user) {
  S.el = el; S.user = user; S.edit = Perms.can(user, 'tb.replacement', 'edit'); S.add = S.edit && Perms.can(user, 'ra.agreements', 'edit'); S.link = Perms.can(user, 'ra.agreements');
  el.innerHTML = PCRAed.mark(`<div class="rc-wrap"><div class="rc-top"><div class="rc-f" id="rpF" role="group" aria-label="Show"></div></div><div id="rpT"><div class="card">${Skel.table(6)}</div></div></div>`);
  el.onclick = click; if (!S.on) { S.on = true; window.addEventListener('hashchange', deep); } load().then(deep);
}
const deep = () => { const m = location.hash.match(/^#\/replacement\/(\d+)/); if (!m || !S.rows) return; const r = S.rows.find(x => x.id === +m[1]); if (r) { if (S.f !== 'all' && !F.find(x => x[0] === S.f)[2](r)) { S.f = 'all'; paint(); } Side.open(r); } else Toast.warn('This entry is not on the list any more.'); };
async function load() {
  try { S.rows = await API.call('ra_repl_list') || []; }
  catch (e) { $('#rpT', S.el).innerHTML = PCRAed.mark(`<div class="card empty-state"><h3>${missing(e.message) ? 'One database step is missing' : 'Could not load the list'}</h3><p>${missing(e.message) ? 'Run <b>migrations/SQL_100.sql</b> in Supabase, then open this page again.' : esc(e.message)}</p></div>`); return; }
  const box = $('#rpT', S.el); if (!box) return; if (S.T && box.contains(S.T.el || null)) return paint(); box.innerHTML = '<div></div>';
  S.T = new DataTable(box.firstElementChild, { title: 'Replacement cars', exportName: 'replacement-cars', canExport: Perms.can(S.user, 'ra.agreements', 'export'), rowKey: r => String(r.id), pageSize: 25, psKey: 'rp_ps', totals: false, onRowClick: r => Side.open(r), sort: { key: 'st', dir: 'asc' },
    emptyText: 'No contract here. Switch on “Replacement car” in a reservation when the customer gets another car first.',
    toolbar: S.add ? `<button class="btn btn-sm btn-primary" data-r="add">${icon('plus')}Add a rental</button>` : '',
    columns: [{ key: 'no', label: 'Contract', get: r => r.no || '', html: r => `<b class="mono">${esc(r.no)}</b>${r.kind === 'reservation' ? '<br><small class="muted">Reservation</small>' : ''}` },
      { key: 'name', label: 'Customer', get: r => `${r.customer.name || ''} ${r.customer.mobile || ''}`, sortGet: r => (r.customer.name || '').toLowerCase(), html: r => `<b>${esc(name(r.customer.name) || '—')}</b>${r.customer.mobile ? `<br><small class="muted nowrap">${esc(Contact.show(r.customer.mobile))}</small>` : ''}` },
      { key: 'car', label: 'Drives now', get: r => `${r.car.name} ${r.car.plate}`, html: r => `${esc(car(r.car.name) || '—')}<br>${plate(r.car.plate)}` },
      { key: 'want', label: 'Waits for', get: r => `${r.want.label} ${r.want.plate || ''}`, html: r => `<b>${esc(car(r.want.label))}</b>${r.want.plate ? `<br>${plate(r.want.plate)}` : ''}` },
      { key: 'st', label: 'Wanted car', get: r => ({ ready: `Available: ${r.free.map(f => f.plate).join(', ')}`, wait: 'Not available yet', done: r.status === 'done' ? 'Done' : 'Ended' })[st(r)], sortGet: r => ({ ready: 0, wait: 1, done: 2 })[st(r)], html: r => `${tag(r)}${st(r) === 'ready' ? `<br><small class="muted">${r.free.slice(0, 2).map(f => esc(f.plate)).join(', ')}${r.free.length > 2 ? ' …' : ''}</small>` : r.done ? `<br><small class="muted">${esc(HOW[r.done.how] || '')}</small>` : ''}` },
      { key: 'since', label: 'Since', get: r => r.created_at, html: r => `<span class="nowrap">${dmy(r.created_at)}</span><br><small class="muted">${r.done ? `until ${dmy(r.done.at)}` : days(r) ? `${days(r)} day${days(r) === 1 ? '' : 's'}` : 'today'}</small>` },
      { key: 'msg', label: 'Last message', get: r => (r.last ? r.last.at : ''), html: r => `${r.last ? `<span class="nowrap">${r.last.channel === 'email' ? 'E-mail' : 'WhatsApp'}</span><br><small class="muted nowrap">${at(r.last.at)}</small>` : '<span class="muted">None</span>'}${due(r) ? '<br><span class="chip t-rose">Follow up today</span>' : r.follow_on && r.status === 'waiting' ? `<br><small class="muted nowrap">Follow up ${dmy(r.follow_on)}</small>` : ''}` },
      { key: 'act', label: '', sortable: false, html: r => `<span class="rc-act"><button class="btn btn-sm ${st(r) === 'ready' ? 'btn-primary' : ''}" data-op="${r.id}">Open</button></span>` }] });
  paint();
}
function paint() {
  if (!S.rows || !S.T) return; $('#rpF', S.el).innerHTML = PCRAed.mark(F.map(([k, t, ok]) => { const n = S.rows.filter(ok).length; return `<button type="button" data-rf="${k}" class="${S.f === k ? 'on' : ''} ${n && k === 'ready' ? 'hot' : ''}" aria-pressed="${S.f === k}">${t}<i>${n}</i></button>`; }).join(''));
  S.T.setRows(S.rows.filter(F.find(x => x[0] === S.f)[2]));
}
function click(e) {
  const g = s => e.target.closest(s), f = g('[data-rf]'); if (f) { S.f = f.dataset.rf; return paint(); }
  if (g('[data-r="add"]')) return Side.add(); const o = g('[data-op]'); if (o) { e.stopPropagation(); Side.open(S.rows.find(r => r.id === +o.dataset.op)); }
}
const put = r => { const i = S.rows.findIndex(x => x.id === r.id); if (i >= 0) S.rows[i] = r; else S.rows.unshift(r); paint(); };

/* ------------------------------ messages ------------------------------ */
const G = 'Dear {name},\n\nGreetings from Premium Car Rentals.\n\n', E = '\n\nKind regards,\n{sign}';
const TPL = {
  repl_given: ['Replacement car given', 'Your replacement car · {no}', G + 'Your {want} is not ready yet, so we have given you the {car} ({plate}) as a replacement car for your rental {no}.\n\nYou keep the replacement car until your {want} is available. We will contact you as soon as it is ready and arrange the exchange with you.\n\nThank you for your understanding.' + E],
  repl_wait: ['Update: still waiting', 'Update on your {want} · {no}', G + 'This is a short update on your rental {no}. Your {want} is not available yet. Please continue to use the replacement car, the {car} ({plate}).\n\nWe will contact you as soon as your car is ready.\n\nThank you for your patience.' + E],
  repl_ready: ['Your car is available', 'Your {want} is available · {no}', G + 'Good news: your {want} is now available, and we can exchange your replacement car, the {car} ({plate}).\n\nPlease let us know a suitable day, time and place for the exchange. It takes only a few minutes. Your rental {no} continues without any change.\n\nPlease have the replacement car ready with your belongings removed.' + E],
  repl_f1: ['Follow-up: arrange the exchange', 'Reminder: your {want} is ready · {no}', G + 'We would like to follow up on our message. Your {want} is ready, and we are waiting for your confirmation to exchange the replacement car, the {car} ({plate}).\n\nPlease reply with a day, time and place that suits you.' + E],
  repl_f2: ['Second follow-up', 'Second reminder: exchange of your replacement car · {no}', G + 'We have not received your answer about the exchange yet. Your {want} is ready, but we can not keep it free for a long time.\n\nPlease contact us today, so that we can bring your car and collect the {car} ({plate}).' + E],
  repl_time: ['Exchange confirmed', 'Exchange of your car confirmed · {no}', G + 'Thank you. We confirm the exchange of your replacement car, the {car} ({plate}), to your {want}.\n\nDay and time: \nPlace: \n\nPlease be there with the car, both keys and the registration card.' + E],
  repl_done: ['Thank you after the exchange', 'Your {want} · {no}', G + 'Thank you for your patience. You now have your {want} for your rental {no}.\n\nWe hope you enjoy the car. If you need anything, simply reply to this message.' + E],
  repl_custom: ['Own message', 'Your rental {no}', G + E]
};
const pick = r => (r.status !== 'waiting' ? 'repl_done' : r.free.length ? (r.last && r.last.template === 'repl_ready' ? 'repl_f1' : r.last && r.last.template === 'repl_f1' ? 'repl_f2' : 'repl_ready') : r.last && r.last.template !== 'repl_done' ? 'repl_wait' : 'repl_given');
const fill = (t, r, sign) => t.replace(/\{(\w+)\}/g, (m, k) => ({ name: name(r.customer.name).split(' ').slice(0, 3).join(' ') || 'Customer', no: r.no, want: car(r.want.label), car: car(r.car.name), plate: r.car.plate || '', sign: sign || 'Premium Car Rentals' })[k] ?? m);
const libs = async () => { if (!window.RaDocs) await Libs.script(ROOT + 'rentals/docs.js' + V); if (!window.PCRMailSig) await Libs.script(ROOT + 'assets/js/mail-signature.js' + V); };
const sig = async () => { try { await libs(); const p = await window.PCRMailSig.ensure(); return p ? { mail: window.PCRMailSig.sign(p), text: window.PCRMailSig.text(p) } : null; } catch (e) { return null; } };
let logoP = null; const logo = () => (logoP = logoP || fetch(Brand.pcr).then(r => (r.ok ? r.arrayBuffer() : null)).then(b => { if (!b) return []; const u = new Uint8Array(b); let t = ''; for (let k = 0; k < u.length; k += 0x8000) t += String.fromCharCode.apply(null, u.subarray(k, k + 0x8000)); return [{ cid: 'pcrlogo', mime: 'image/png', name: 'pcr_logo.png', b64: btoa(t) }]; }).catch(() => []));
function mailHtml(r, key, subject, body, sg) {
  let first = name(r.customer.name).split(' ').slice(0, 3).join(' '), l = body.replace(/\r/g, '').split('\n'); const end = l.findIndex(x => /^\s*(kind|best)? ?regards\s*,?\s*$/i.test(x)); if (end >= 0) l = l.slice(0, end);
  l = l.filter(x => { if (/^\s*greetings from premium car rentals[.!]?\s*$/i.test(x)) return false; const d = /^\s*dear\s+(.+?),\s*$/i.exec(x); if (d) { first = d[1]; return false; } return true; }); const ps = l.join('\n').split(/\n{2,}/).map(x => x.trim()).filter(Boolean);
  const title = { repl_given: 'Your replacement car', repl_wait: 'Update on your car', repl_ready: 'Your car is available', repl_f1: 'Your car is ready', repl_f2: 'Your car is waiting for you', repl_time: 'Exchange confirmed', repl_done: 'Thank you' }[key] || subject;
  return window.RaDocs.mailCard({ first, title, chip: [r.car.plate, car(r.car.name)].filter(Boolean).join(' · '), intro: ps.slice(0, 1), paras: ps.slice(1),
    cards: [{ title: 'Your rental', rows: [['Rental contract no.', `<span style="font-family:Consolas,Menlo,monospace;">${esc(r.no)}</span>`], ...(key === 'repl_done' ? [] : [['Replacement car', esc(`${car(r.car.name)}${r.car.plate ? ' · ' + r.car.plate : ''}`)]]), [key === 'repl_done' ? 'Your car' : 'Your booked car', esc(car(r.want.label))], ...(r.status === 'waiting' && key !== 'repl_custom' ? [['Status', ['repl_given', 'repl_wait'].includes(key) ? 'Not available yet' : 'Available']] : [])] }],
    note: ['repl_ready', 'repl_f1', 'repl_f2'].includes(key) ? 'Simply reply to this e-mail with the day, time and place that suits you.' : 'Questions? Simply reply to this e-mail.', sign: (sg && sg.mail) || { name: 'Rental Department', title: 'Premium Car Rentals' } });
}

/* ------------------------------ the side panel ------------------------------ */
const Side = {
  r: null, tab: 'car', ch: 'whatsapp', key: '', seq: 0,
  frame() {
    let sc = $('#rpScrim'), dr = $('#rpSide'); if (!dr) {
      sc = document.createElement('div'); sc.id = 'rpScrim'; sc.className = 'scrim'; sc.hidden = true; dr = document.createElement('aside'); dr.id = 'rpSide'; dr.className = 'drawer rc-side rp-side'; dr.setAttribute('role', 'dialog'); dr.setAttribute('aria-modal', 'true'); dr.setAttribute('aria-label', 'Replacement car'); document.body.append(sc, dr);
      sc.onmousedown = () => Side.close(); document.addEventListener('keydown', e => { if (e.key === 'Escape' && dr.classList.contains('open') && $('#modalWrap').hidden) { e.preventDefault(); Side.close(); } }); dr.addEventListener('click', e => Side.click(e).catch(x => Toast.err(say(x)))); dr.addEventListener('input', e => Side.input(e));
    }
    if (!dr.classList.contains('open')) Side.back = document.activeElement; sc.hidden = false; requestAnimationFrame(() => dr.classList.add('open')); return dr;
  },
  close() { Side.r = null; Side.seq++; $('#rpSide').classList.remove('open'); $('#rpScrim').hidden = true; if (/^#\/replacement\/\d/.test(location.hash)) history.replaceState(null, '', '#/replacement'); if (Side.back && Side.back.isConnected) Side.back.focus(); },
  open(r, tab) { if (!r) return; Side.r = r; Side.tab = tab || 'car'; Side.key = ''; Side.frame(); Side.draw(); },
  head: (ic, t, s) => `<div class="dr-head"><button class="icon-btn ghost close" data-a="close" title="Close" aria-label="Close">${icon('x')}</button><div class="dr-id"><span class="avatar">${icon(ic)}</span><div style="min-width:0"><h2>${t}</h2><p>${s}</p></div></div></div>`,
  draw() {
    const r = Side.r, dr = $('#rpSide'), tabs = [['car', 'Car'], ['msg', 'Message'], ['hist', 'History', r.msgs]], can = S.edit;
    dr.innerHTML = PCRAed.mark(Side.head('car', esc(name(r.customer.name) || 'Customer'), `<span class="mono">${esc(r.no)}</span> · waits for ${esc(car(r.want.label))}`)
      + `<div class="dr-tabs" role="tablist">${tabs.map(([k, l, n]) => `<button type="button" role="tab" aria-selected="${Side.tab === k}" data-tab="${k}" class="${Side.tab === k ? 'on' : ''}">${l}${n ? `<i>${n}</i>` : ''}</button>`).join('')}</div><div class="dr-body" id="rpB"></div>
      <div class="nr-dfoot">${S.link || r.kind === 'reservation' ? `<a class="btn" href="${link(r)}">${icon('doc')}Open ${r.kind === 'agreement' ? 'rental' : 'reservation'}</a>` : ''}<span class="spacer"></span>${!can ? '' : r.status === 'waiting' ? `<button class="btn" type="button" data-a="done">${icon('check')}Mark as done</button>` : r.kind === 'reservation' || r.ref_status === 'open' ? `<button class="btn" type="button" data-a="reopen">Back to waiting</button>` : ''}</div>`);
    ({ car: Side.car, msg: Side.msg, hist: Side.hist })[Side.tab]();
  },
  car() {
    const r = Side.r, kv = (t, v) => `<div><small>${t}</small><b>${v}</b></div>`, ex = r.kind === 'agreement' && r.ref_status === 'open' && S.add;
    $('#rpB').innerHTML = PCRAed.mark(`<div class="rp-pair"><div><small>Drives now</small><b>${esc(car(r.car.name) || '—')}</b>${plate(r.car.plate)}</div>${icon('arrow-right')}<div class="${st(r)}"><small>${r.status === 'waiting' ? 'Waits for' : 'Waited for'}</small><b>${esc(car(r.want.label))}</b>${r.want.plate ? plate(r.want.plate) : ''}${tag(r)}</div></div>
      ${r.done ? `<div class="notice green">${icon('check')}<span>${esc(HOW[r.done.how] || 'Done')}${r.done.how === 'exchange' && r.done.car ? `: <b>${esc(r.done.car.plate)}</b>` : ''} · ${at(r.done.at)}${r.done.by ? ` · ${esc(r.done.by)}` : ''}</span></div>` : ''}
      ${r.status === 'waiting' ? `<div class="card rc-card"><h4 class="rp-h">${r.free.length ? 'Cars that can be given now' : 'No such car is available at the moment'}</h4>${r.free.length ? `<div class="rp-free">${r.free.map(f => (ex ? `<a href="${ROOT}rentals/#/agreements/id/${r.ref_id}/exchange/${f.id}" title="Exchange to this car">${plate(f.plate)}<span>${esc(car(f.name))}${f.color ? `<small>${esc(name(f.color))}</small>` : ''}</span><em>Exchange</em></a>` : `<div>${plate(f.plate)}<span>${esc(car(f.name))}${f.color ? `<small>${esc(name(f.color))}</small>` : ''}</span></div>`)).join('')}</div>` : `<p class="muted small" style="margin:0">You get a notification as soon as a ${esc(car(r.want.label))} is available in the Vehicles Center.</p>`}</div>` : ''}
      <div class="card rc-card"><div class="rc-kv">${kv('Since', `${dmy(r.created_at)} <small>${esc(r.created_by || '')}</small>`)}${kv(r.kind === 'agreement' ? 'Rental until' : 'Reservation', r.kind === 'agreement' ? dmy(r.close_at) : `${dmy(r.open_at)} – ${dmy(r.close_at)}`)}${kv('First replacement car', `${esc(r.given.plate || '—')}`)}${kv('Mobile', esc(Contact.show(r.customer.whatsapp || r.customer.mobile) || '—'))}</div>
        ${r.status === 'waiting' ? `<div class="field"><span>Follow up on</span>${DateQuick.html(`<input class="input" type="date" id="rpOn" aria-label="Follow up on" value="${r.follow_on || ''}" ${S.edit ? '' : 'disabled'}>`)}</div>` : ''}<label class="field"><span>Note</span><textarea class="input" id="rpNote" rows="2" maxlength="500" ${S.edit ? '' : 'disabled'} placeholder="For the team only">${esc(r.note)}</textarea></label>${S.edit ? `<div class="rp-sv"><button class="btn btn-sm btn-primary" type="button" data-a="save">Save</button></div>` : ''}</div>`);
  },
  async msg() {
    const r = Side.r, my = ++Side.seq, b = $('#rpB'); b.innerHTML = Skel.lines([34, 34, 160]); const sg = await sig(); if (my !== Side.seq || !Side.r || Side.tab !== 'msg') return; Side.sg = sg;
    Side.key = Side.key || pick(r); const t = TPL[Side.key], to = Side.ch === 'email' ? r.customer.email || '' : Contact.show(r.customer.whatsapp || r.customer.mobile) || '';
    b.innerHTML = PCRAed.mark(`<div class="rp-ch" role="group" aria-label="Send by"><button type="button" data-ch="whatsapp" class="${Side.ch === 'whatsapp' ? 'on' : ''}">${icon('whatsapp')}WhatsApp</button><button type="button" data-ch="email" class="${Side.ch === 'email' ? 'on' : ''}">${icon('mail')}E-mail</button></div>
      <div class="rp-tp" role="group" aria-label="Message">${Object.entries(TPL).map(([k, x]) => `<button type="button" data-tp="${k}" class="${Side.key === k ? 'on' : ''}" aria-pressed="${Side.key === k}">${x[0]}</button>`).join('')}</div>
      <div class="card rc-card"><label class="field"><span>${Side.ch === 'email' ? 'E-mail address' : 'WhatsApp number'}</span><input class="input" id="rpTo" value="${esc(to)}" ${Side.ch === 'email' ? 'inputmode="email"' : 'inputmode="tel"'}></label>${Side.ch === 'email' ? `<label class="field"><span>Subject</span><input class="input" id="rpSub" value="${esc(fill(t[1], r).replace(/ · /g, ' - '))}"></label>` : ''}
        <label class="field"><span>Text</span><textarea class="input rp-ta" id="rpTxt" rows="13">${esc(fill(t[2], r, sg && sg.text ? sg.text.replace(/^\s*((kind|best|warm) regards|regards|thanks\s*(&|and)\s*regards)\s*,?\s*/i, '') : ''))}</textarea></label>
        <div class="rp-sv">${Side.ch === 'email' ? '<button class="btn btn-sm" type="button" data-a="view">Preview</button>' : ''}<span class="spacer"></span><button class="btn btn-primary" type="button" data-a="send">${icon('send')}${Side.ch === 'email' ? 'Open the e-mail' : 'Open WhatsApp'}</button></div><p class="muted small" style="margin:0">Nothing is sent by itself: you press Send in ${Side.ch === 'email' ? 'Outlook' : 'WhatsApp'}.</p></div>`);
  },
  async hist() {
    const r = Side.r, my = ++Side.seq, b = $('#rpB'); b.innerHTML = Skel.lines([44, 44, 44]); let l = []; try { l = await API.call('ra_messages', { p_kind: r.kind, p_id: r.ref_id }) || []; } catch (e) { b.innerHTML = PCRAed.mark(`<p class="muted">${esc(e.message)}</p>`); return; } if (my !== Side.seq || Side.tab !== 'hist') return;
    l = l.filter(m => /^repl_/.test(m.template)); b.innerHTML = PCRAed.mark(l.length ? `<div class="rp-hs">${l.map(m => `<details class="card"><summary>${icon(m.channel === 'email' ? 'mail' : 'whatsapp')}<span><b>${esc((TPL[m.template] || ['Message'])[0])}</b><small>${esc(m.recipient)}</small></span><small>${at(m.created_at)}<br>${esc(m.created_by || '')}</small></summary><pre>${esc(m.body)}</pre></details>`).join('')}</div>` : `<div class="empty-state"><h3>No message yet</h3><p>Messages about this replacement car are listed here.</p><button class="btn btn-sm" type="button" data-tab="msg">Write a message</button></div>`);
  },
  async click(e) {
    const g = s => e.target.closest(s), tb = g('[data-tab]'); if (tb) { Side.tab = tb.dataset.tab; return Side.draw(); }
    const ch = g('[data-ch]'); if (ch) { Side.ch = ch.dataset.ch; return Side.msg(); } const tp = g('[data-tp]'); if (tp) { Side.key = tp.dataset.tp; return Side.msg(); }
    const pc = g('[data-pc]'); if (pc) return Add.pick(+pc.dataset.pc); const pm = g('[data-pm]'); if (pm) return Add.want('models', +pm.dataset.pm); const pp = g('[data-pp]'); if (pp) return Add.want('cars', +pp.dataset.pp);
    const b = g('[data-a]'); if (!b) return; const a = b.dataset.a, r = Side.r; if (a === 'close') return Side.close(); if (a === 'other') return Side.add(); if (a === 'addok') return Add.save(b);
    const act = async (x, d) => { b.disabled = true; try { const n = await API.call('ra_repl_do', { p_id: r.id, p_do: x, p_data: d || {} }); put(n); if (Side.r && Side.r.id === n.id) { Side.r = n; Side.draw(); } return n; } catch (err) { Toast.err('Not saved', say(err)); } finally { b.disabled = false; } };
    if (a === 'save') { if (await act('save', { note: $('#rpNote').value.trim(), follow_on: ($('#rpOn') || {}).value || '' })) Toast.ok('Saved'); }
    if (a === 'done') { if (!(await Modal.confirm('Mark as done?', `${esc(name(r.customer.name))} does not wait for the ${esc(car(r.want.label))} any more. The rental itself does not change.`, 'Mark as done'))) return; if (await act('done')) Toast.ok('Moved to Done', r.no); }
    if (a === 'reopen') { if (await act('reopen')) Toast.ok('Back on the waiting list', r.no); }
    if (a === 'view') { await libs(); const h = mailHtml(r, Side.key, $('#rpSub').value, $('#rpTxt').value, Side.sg).replace('cid:pcrlogo', Brand.pcr); Modal.open({ title: 'Preview of the e-mail', size: 'wide', body: '<iframe id="rpFr" title="Preview" style="width:100%;height:62vh;border:0;border-radius:10px;background:#eef1f6"></iframe>', foot: '<button class="btn" data-close>Close</button>', onOpen: m => { $('#rpFr', m).srcdoc = h; } }); }
    if (a === 'send') {
      const body = $('#rpTxt').value.trim(), raw = $('#rpTo').value.trim(), mail = Side.ch === 'email', c = mail ? Contact.mail(raw) : Contact.phone(raw); if (!body) return Toast.warn('Write the message first.'); if (!c.ok) { $('#rpTo').focus(); return Toast.err(mail ? 'Check the e-mail address.' : 'Check the WhatsApp number.', c.why || ''); }
      b.disabled = true; try {
        const to = mail ? c.value : c.num, subject = mail ? $('#rpSub').value.trim() : ''; let opened = true;
        if (mail) { await libs(); const eml = window.RaDocs.eml({ to, cc: [], subject, html: mailHtml(r, Side.key, subject, body, Side.sg), text: body }, await logo(), []), nm = subject.replace(/[\\/:*?"<>|]/g, '_').slice(0, 90) + '.eml', blob = new Blob([eml], { type: 'message/rfc822' });
          try { opened = (await fetch('http://127.0.0.1:8765/open?name=' + encodeURIComponent(nm), { method: 'POST', body: blob })).ok; } catch (x) { opened = false; } if (!opened) { const l = document.createElement('a'); l.href = URL.createObjectURL(blob); l.download = nm; document.body.append(l); l.click(); setTimeout(() => { URL.revokeObjectURL(l.href); l.remove(); }, 1500); } }
        else window.open(`https://wa.me/${to}?text=${encodeURIComponent(body)}`, '_blank', 'noopener');
        await API.call('ra_message_log', { p_kind: r.kind, p_id: r.ref_id, p_data: { channel: mail ? 'email' : 'whatsapp', template: Side.key, recipient: to, subject, body, attachments: [] } });
        Toast.ok(mail ? (opened ? 'The e-mail is open in Outlook' : 'The e-mail was downloaded') : 'WhatsApp is open', 'Press Send there.'); const id = r.id; await load(); const n = S.rows.find(x => x.id === id); if (n && Side.r && Side.r.id === id) { Side.r = n; Side.key = ''; Side.tab = 'hist'; Side.draw(); }
      } catch (err) { Toast.err('The message could not be prepared', say(err)); } finally { b.disabled = false; }
    }
  },
  input(e) { if (e.target.id === 'rpQ1') Add.find1(e.target.value); if (e.target.id === 'rpQ2') Add.find2(e.target.value); },
  add() { Side.r = null; Side.tab = ''; Add.c = Add.w = null; const dr = Side.frame(); dr.innerHTML = PCRAed.mark(Side.head('plus', 'Add a rental', 'An open rental whose car is only a replacement') + `<div class="dr-body" id="rpB"></div><div class="nr-dfoot"><span class="spacer"></span><button class="btn" type="button" data-a="close">Cancel</button><button class="btn btn-primary" type="button" data-a="addok" disabled>${icon('check')}Add to the list</button></div>`); Add.draw(); }
};
const Add = {
  c: null, w: null, l1: [], l2: null, t: 0, n: 0,
  draw() { const q = (id, l, ph) => `<label class="field"><span>${l}</span><span class="rc-q">${icon('search')}<input class="input" type="search" id="${id}" autocomplete="off" placeholder="${ph}"></span></label>`, c = Add.c, w = Add.w;
    $('#rpB').innerHTML = PCRAed.mark(`<div class="card rc-card">${c ? `<div class="rc-who"><span><b>${esc(name(c.customer))}</b><small>${esc(c.no)} · ${esc(car(c.car))} · ${esc(c.plate)}</small></span><button type="button" class="btn btn-sm" data-a="other">Other rental</button></div>` : q('rpQ1', 'Rental', 'Customer, contract number or plate') + '<div class="rc-hits" id="rpH1"></div>'}</div>${c ? `<div class="card rc-card">${w ? `<div class="rc-who"><span><small>Waits for</small><b>${esc(car(w.label))}${w.plate ? ` ${plate(w.plate)}` : ''}</b></span></div>` : ''}${q('rpQ2', w ? 'Another car' : 'Which car should the customer have?', 'Model or plate, e.g. Nissan Sunny 2025')}<div class="rc-hits" id="rpH2"></div></div>` : ''}`);
    $('[data-a="addok"]', $('#rpSide')).disabled = !(c && w); const i = $(c ? '#rpQ2' : '#rpQ1'); if (i && !w) setTimeout(() => i.focus(), 60); },
  run(v, id, f) { clearTimeout(Add.t); const n = ++Add.n, el = $(id); if (v.trim().length < 2) { el.innerHTML = ''; return; } Add.t = setTimeout(async () => { try { const h = await f(v.trim()); if (n === Add.n && el.isConnected) el.innerHTML = PCRAed.mark(h || '<p class="muted small rc-tip">Nothing found.</p>'); } catch (e) { if (el.isConnected) el.innerHTML = PCRAed.mark(`<p class="small rc-tip nr-bad">${esc(say(e))}</p>`); } }, 260); },
  find1(v) { Add.run(v, '#rpH1', async q => { Add.l1 = await API.call('ra_repl_contracts', { p_q: q }); return Add.l1.map((c, i) => `<button type="button" class="rc-hit" data-pc="${i}" ${c.on ? 'disabled' : ''}><span><b>${esc(name(c.customer))}</b><small>${esc(c.no)}</small></span><span class="rc-hl"><small>${esc(car(c.car))} · ${esc(c.plate)}</small>${c.on ? '<em class="chip t-amber">On the list</em>' : ''}</span></button>`).join(''); }); },
  find2(v) { Add.run(v, '#rpH2', async q => { const d = Add.l2 = await API.call('ra_repl_find', { p_q: q }); return d.models.map((m, i) => `<button type="button" class="rc-hit" data-pm="${i}"><span><b>${esc(car(m.label))}${m.year ? '' : ', any year'}</b></span><span class="rc-hl"><em class="chip ${m.free ? 't-green' : 't-amber'}">${m.free ? m.free + ' available' : 'none available'}</em></span></button>`).join('') + d.cars.map((m, i) => `<button type="button" class="rc-hit" data-pp="${i}"><span><b>${esc(m.plate)}</b><small>${esc(car(m.label))}, only this car</small></span></button>`).join(''); }); },
  pick(i) { Add.c = Add.l1[i]; Add.draw(); }, want(k, i) { Add.w = Add.l2[k][i]; Add.draw(); },
  async save(b) { const w = Add.w; b.disabled = true; try { const r = await API.call('ra_repl_set', { p_kind: 'agreement', p_id: Add.c.id, p_data: { on: true, vehicle_id: w.id || null, make: w.make, model: w.model, year: w.year || null } }); S.f = 'wait'; put(r); Toast.ok('Added to the list', `${r.no} waits for ${car(r.want.label)}`); Side.open(r); } catch (e) { b.disabled = false; Toast.err('Not saved', say(e)); } }
};
window.PCRReplacement = { render };
})();
