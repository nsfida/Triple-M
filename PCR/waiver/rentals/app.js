/* =====================================================================
   PRS · Reservations & Rental Agreements (v36)
   #/reservations          bookings (pending / confirmed) → finalise → agreement
   #/agreements/<view>     today · renewals · short · monthly · open · closed · all
   #/settings              renewal reminder days, e-mail sender / Cc / signature
   Server: schema ra (migrations/SQL_017.sql). Rates, durations, conflicts,
   invoices, payments and renewal activation are all decided in the database.
   ===================================================================== */
(function (global) {
'use strict';
const { U, API, $, $$, icon, Toast, Modal, DataTable, Libs, Perms, Shell, Theme, ROOT, Brand, Skel, FileView, Files } = global.PCR;
const esc = U.esc;
const D = () => global.RaDocs;
global.PCR.Time12.start();
const money = n => (Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pad = n => String(n).padStart(2, '0');
const localIso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const parseTs = s => s ? new Date(String(s).replace(' ', 'T').slice(0, 16)) : null;
const addDays = (s, n) => { const d = parseTs(s); d.setDate(d.getDate() + n); return localIso(d); };
const hm12 = global.PCR.Time12.fmt;   // v131: times with AM / PM, like the printed documents
const dmyhm = s => { const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(String(s || '')); return m ? `${m[3]}/${m[2]}/${m[1]} ${hm12(`${m[4]}:${m[5]}`)}` : ''; };
const dmy = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
// a car name for people: "NISSAN SUNNY 2025" → "Nissan Sunny 2025", short names (MG, ZS, X70) stay
const carNice = t => String(t || '').split(' ').map(x => (x.length < 4 || /\d/.test(x) || /[a-z]/.test(x) ? x : titleCase(x))).join(' ');
const titleCase = s => String(s || '').toLowerCase().replace(/(^|[\s'-])\S/g, m => m.toUpperCase());
const when = s => new Date(s).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\s?([ap]m)$/i, (_, x) => ' ' + x.toUpperCase());
const hoursBetween = (a, b) => (parseTs(b) - parseTs(a)) / 3600000;
const today = () => localIso(new Date()).slice(0, 10);
const uid = () => (global.crypto && crypto.randomUUID) ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
const DIV = { day: 1, week: 7, month: 30 };
// v106: free days from the Ledger — an open rental not renewed yet, or a reservation not finalised
const freeEditable = (x, kind) => (kind === 'agreement' ? x.status === 'open' && !(x.renewals || []).some(r => r.status !== 'cancelled') : ['pending', 'confirmed'].includes(x.status));
async function freeDaysDialog(x, kind) {
  const was = Number(x.free_days) || 0, close0 = String(x.close_at).slice(0, 16), paidEnd = addDays(close0, -was).slice(0, 16);
  const v = await new Promise(resolve => {
    let done = false;
    Modal.open({ title: 'Free days', sub: `${esc(x.agreement_no || x.res_no)} · ${esc(x.customer.name)}`,
      body: `<p class="muted" style="margin:0 0 10px">Free days come after the paid days at no charge: the contract runs longer, the rent stays the same, and a free-days invoice (${PCRAed.amt('0')}) shows them.</p>
        <dl class="kv"><dt>Paid days</dt><dd>${dmyhm(x.open_at)} → <b>${dmyhm(paidEnd)}</b></dd></dl>
        <div class="ra-free" style="border:0;margin:6px 0 0;padding:0"><label class="field"><span>Free days</span><div class="ra-free-in"><button type="button" class="icon-btn sm" data-fd="-1" aria-label="One less">−</button><input class="input mono" type="number" min="0" max="90" step="1" name="fd" value="${was}"><button type="button" class="icon-btn sm" data-fd="1" aria-label="One more">${icon('plus')}</button></div></label>
          <div class="ra-quick">${[1, 2, 3, 5, 7].map(n => `<button type="button" class="btn btn-xs" data-fdset="${n}">${n} free</button>`).join('')}<button type="button" class="btn btn-xs ghost" data-fdset="0">None</button></div></div>
        <div class="ra-cesum" id="fdSum" style="margin-top:12px"></div>
        <label class="field"><span>Reason${kind === 'agreement' ? ' *' : ''}</span><input class="input" name="fdr" placeholder="e.g. monthly offer, goodwill"></label>`,
      foot: '<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="fdOk">Save</button>',
      onOpen: m => {
        const inp = $('[name="fd"]', m), val = () => Math.max(0, Math.min(90, Math.floor(Number(inp.value) || 0)));
        const paint = () => { const n = val(); $('#fdSum', m).innerHTML = PCRAed.mark(`Contract ends <b>${dmyhm(addDays(paidEnd, n))}</b>${n !== was ? ` <span class="muted">(was ${dmyhm(close0)})</span>` : ''} · ${n ? `<span class="chip sm t-green">${n} free day${n === 1 ? '' : 's'}</span>` : 'no free days'}`); };
        m.addEventListener('click', e => { const b = e.target.closest('[data-fd],[data-fdset]'); if (!b) return; inp.value = b.dataset.fdset != null ? b.dataset.fdset : val() + Number(b.dataset.fd); inp.value = val(); paint(); });
        inp.addEventListener('input', paint); paint();
        $('#fdOk', m).onclick = () => { const n = val(), r = $('[name="fdr"]', m).value.trim();
          if (n === was) { Modal.close(); return; }
          if (kind === 'agreement' && !r) return Toast.err('Enter the reason.');
          done = true; resolve({ n, r }); Modal.close(); };
      } });
    const wrap = $('#modalWrap'); const obs = new MutationObserver(() => { if (wrap.hidden) { obs.disconnect(); if (!done) resolve(null); } }); obs.observe(wrap, { attributes: true, attributeFilter: ['hidden'] });
  });
  if (!v) return false;
  const close = addDays(paidEnd, v.n).slice(0, 16);
  try {
    if (kind === 'agreement') await API.call('ra_agreement_update', { p_id: x.id, p_data: { free_days: v.n, close_at: close, reason: `Free days ${was} → ${v.n}: ${v.r}` } });
    else {
      const rs = force => API.call('ra_reservation_save', { p_id: x.id, p_data: { free_days: v.n, close_at: close, force } });
      try { await rs(false); }
      catch (e) { if (!/CARYAATI_OPEN/.test(e.message)) throw e; if (!(await Modal.confirm('Caryaati contract still open', esc(e.message.replace(/.*CARYAATI_OPEN:\s*/, '')), 'Save anyway'))) return false; await rs(true); }
    }
    Toast.ok(v.n ? `${v.n} free day${v.n === 1 ? '' : 's'} · contract until ${dmyhm(close)}` : 'Free days removed', kind === 'agreement' ? 'The free-days invoice follows' : '');
    return true;
  } catch (e) { Toast.err(e.message); return false; }
}
// v104: free days of a rental that still count at its end (before any renewal; afterwards they are in the past)
// v104: the free days of a rental (after the paid days of the first period, before any renewal)
const freePeriod = a => { const fr = (a.renewals || []).filter(r => r.status === 'active').sort((x, y) => String(x.from_at).localeCompare(String(y.from_at)))[0];
  const to = String(fr ? fr.from_at : a.close_at).slice(0, 16); return { to, from: addDays(to, -Number(a.free_days || 0)).slice(0, 16) }; };
const freeOf = a => (Number(a.free_days) > 0 && !(a.renewals || []).some(r => r.status === 'active') ? Number(a.free_days) : 0);
const calc = (a, b, basis, rate) => { const h = hoursBetween(a, b); const days = Math.max(Math.ceil(h / 24 - 1e-9), 1); return { h, days, cat: days < 30 ? 'short' : 'monthly', rent: Math.round(Number(rate || 0) * days / (DIV[basis] || 1) * 100) / 100 }; };
const vat = n => Math.round(Number(n || 0) * 5) / 100;
// km allowed for a period: under 30 rental days → km per 24-h day × days; 30 days or more → km per 30 days × days ÷ 30
const allowedKm = (pol, from, to) => { const h = hoursBetween(from, to), days = Math.max(Math.ceil(h / 24 - 1e-9), 1);
  return days < 30 ? days * Number(pol.km_limit_daily || 200) : Math.round(Number(pol.km_limit_month || 4500) * days / 30); };

const S = { me: null, can: {}, settings: {}, res: null, resView: 'active', resQ: '', agr: null, view: 'today', f: { q: '', from: '', to: '', date_field: 'open', category: '', overdue: false, pay: '' }, counts: {}, resCounts: {}, openId: null };
const can = (area, action = 'view') => Perms.can(S.me, area, action);
const settings = () => Object.assign({ km_day: 200, km_month: 4500, km_rate: 0.5, fuel_rate: 18.25, renew_days: 3, link_days: 5, link_time: '15:00:00', link_order_name: 'Rental Payment', link_message: '', from: 'Premium Car Rentals DMCC <contact@pcr.ae>', cc: 'billing@pcr.ae', sign_name: 'Accounts Department', sign_title: 'Premium Car Rentals DMCC', payment_text: '', officer: '' }, S.settings || {});

// libraries (self-hosted copies of the Collection Center)
async function pdfLib() {
  if (!(global.jspdf && global.jspdf.jsPDF)) await Libs.script(new URL('../collection-center/js/vendor/jspdf/jspdf.umd.min.js', document.baseURI).href);
  return global.jspdf.jsPDF;
}
let logoPromise = null;
const logo = () => (logoPromise = logoPromise || Brand.loadLogo().catch(() => null));

const AG_VIEWS = {
  today: ['Due today', 'Rentals that need attention today: returns and renewals due today or tomorrow, overdue rentals, renewals waiting for payment'],
  returns: ['Upcoming returns', 'Open rentals ending within the next 3 days'],
  overdue: ['Overdue rentals', 'Past the closing date and time, vehicle not returned'],
  renewals: ['Monthly Renewals', 'Monthly rentals ending soon — prepare the renewal, e-mail the customer, post the payment'],
  short: ['Daily rentals', 'Rentals of less than 30 rental days'],
  monthly: ['Monthly rentals', 'Rentals of 30 rental days or more'],
  closed: ['Closed rentals', 'Rental contracts that are closed — they no longer appear in Daily or Monthly rentals'],
  list: ['Rental agreements', 'Today’s rentals — search every rental with the filters: date, open / closed, name, mobile, e-mail, plate…'],
  // older links (#/agreements/open | all) open the Rental agreements list with that status
  open: ['Rental agreements', 'Open rentals'], all: ['Rental agreements', 'All rentals']
};
const todayIso = () => localIso(new Date()).slice(0, 10);
// v96: Rental agreements, Daily, Monthly and Closed rentals open with TODAY's rentals only (departing, due back or returned
// today) — no filter is set; searching, the filters or “Load all” request more from the database
const DAY_VIEWS = ['list', 'short', 'monthly', 'closed'];
const BLANK_F = () => ({ q: '', status: '', date_field: 'open', from: '', to: '', category: '', overdue: false, pay: '', day: '' });
const LIST_DEF = () => Object.assign(BLANK_F(), { day: todayIso() });

/* =============================== routing =============================== */
async function route(force) {
  const parts = location.hash.replace(/^#\/?/, '').split('/');
  let v = parts[0] || (can('ra.agreements') ? 'agreements' : 'reservations');
  if (v === 'agreements' && !can('ra.agreements')) v = 'reservations';
  if (v === 'dashboard' && !can('ra.agreements')) v = 'reservations';
  if (v === 'reservations' && !can('ra.reservations')) v = 'agreements';
  if (['dashboard', 'calendar'].includes(v) && !can('ra.agreements')) v = 'reservations';
  if (v === 'payments' && !can('ra.payments')) v = 'agreements';
  if (v === 'deposits' && !can('ra.agreements')) v = 'reservations';
  // v103: #/payments/<id> — one customer payment (home page notifications)
  if (v === 'payments' && Number(parts[1])) { S.piFocus = Number(parts[1]); history.replaceState(null, '', '#/payments'); }
  if (v === 'agreements' && parts[1] === 'renewals') { history.replaceState(null, '', '#/renewals'); v = 'renewals'; }   // the old "Upcoming renewals" list
  if (v === 'renewals' && !can('ra.agreements')) v = 'reservations';
  if (!['agreements', 'reservations', 'settings', 'dashboard', 'calendar', 'payments', 'renewals', 'deposits'].includes(v)) v = 'agreements';
  if (v !== 'agreements') S.prevView = null;
  if (v === 'agreements') {
    // #/agreements/id/<id>[/deprefund | credit | money] — open one rental (links from the Customers Base / Vehicles Center)
    if (parts[1] === 'id' && Number(parts[2])) { S.deep = { id: Number(parts[2]), act: parts[3] || '', arg: Number(parts[4]) || 0 }; history.replaceState(null, '', '#/agreements/list'); parts[1] = 'list'; }
    let nv = AG_VIEWS[parts[1]] ? parts[1] : 'today';
    if (['open', 'all'].includes(nv)) { S.f = Object.assign(BLANK_F(), { status: nv === 'all' ? '' : nv }); S.fd = { ...S.f }; S.prevView = 'list'; history.replaceState(null, '', '#/agreements/list'); nv = 'list'; }
    // entering a list from another view: today's rentals only (lazy — the rest is loaded on request)
    if (nv !== S.prevView) { S.f = DAY_VIEWS.includes(nv) ? LIST_DEF() : BLANK_F(); S.fd = { ...S.f }; }
    S.view = nv; S.prevView = nv;
  }
  if (v === 'reservations') S.resView = RES_VIEWS[parts[1]] ? parts[1] : (parts[1] === 'new' ? S.resView || 'active' : 'active');
  // which section: reservations / rentals; the calendar and settings stay in the section they were opened from
  if (v === 'renewals') S.view = 'renewalsBoard';
  if (v === 'reservations') S.sec = 'res'; else if (v === 'agreements' || v === 'dashboard' || v === 'payments' || v === 'renewals') S.sec = 'agr';
  else if (!S.sec) { try { S.sec = sessionStorage.getItem('ra_sec') || ''; } catch (e) { /* */ } S.sec = S.sec || (can('ra.agreements') ? 'agr' : 'res'); }
  if (S.sec === 'agr' && !can('ra.agreements')) S.sec = 'res'; if (S.sec === 'res' && !can('ra.reservations')) S.sec = 'agr';
  try { sessionStorage.setItem('ra_sec', S.sec); } catch (e) { /* */ }
  Shell.appId = S.sec === 'res' ? 'rs' : 'ra'; Shell.switcher();
  $('.brand-text b').textContent = S.sec === 'res' ? 'Reservations' : 'Rentals';
  $$('#nav [data-sec]').forEach(a => { a.hidden = a.dataset.sec !== S.sec; });
  $('#newResBtn').hidden = !(S.sec === 'res' && can('ra.reservations', 'add'));
  const navKey = v === 'agreements' ? 'agr-' + S.view : v === 'reservations' ? 'res-' + S.resView : v;
  $$('#nav a').forEach(a => a.classList.toggle('active', a.dataset.view === navKey));
  $$('.view').forEach(x => x.classList.toggle('active', x.id === 'view-' + v));
  const t = v === 'renewals' ? ['Monthly Renewals', 'Monthly rentals ending soon: renew, payment links, billing e-mails — in a few clicks'] : v === 'dashboard' ? ['Today', 'Deliveries, returns, collections and balances to collect'] : v === 'calendar' ? [S.sec === 'res' ? 'Availability calendar' : 'Fleet calendar', 'Every vehicle with its reservations and rentals'] : v === 'reservations' ? [RES_VIEWS[S.resView][0], RES_VIEWS[S.resView][1]] : v === 'settings' ? ['Settings', 'Renewal reminders and e-mails'] : v === 'deposits' ? ['Deposits', 'Security deposits of closed rentals: when to refund, what was moved, what is on customer accounts'] : v === 'payments' ? ['Customer payments', 'Cards, bank-transfer and payment-link receipts customers sent through their secure payment page'] : AG_VIEWS[S.view];
  document.body.classList.toggle('rs-look', v === 'reservations'); $('#rsCrumb').innerHTML = PCRAed.mark(v === 'reservations' ? `<a href="#/reservations/active">Reservations</a>${icon('chevron')}<b>${esc(t[0])}</b>` : '');
  $('#pageTitle').textContent = t[0]; $('#pageSub').textContent = t[1]; Shell.title(t[0]);
  const el = $('#view-' + v);
  try {
    if (v === 'reservations') {
      if (!S.res || force || !S.resAll) { el.innerHTML = PCRAed.mark(skel()); await loadRes(); } else S.res = S.resAll.filter(RES_VIEWS[S.resView][2]);
      renderRes(el);
      // #/reservations/new[/vehicle/<id> | /customer/<id>] — from the Vehicles Center / Customers Base
      // #/reservations/open/<id> — open one reservation (link from the Vehicles Center)
      if (parts[1] === 'open' && parts[2]) { history.replaceState(null, '', '#/reservations'); openRes(Number(parts[2]), parts[3] === 'website' ? 'website' : 'overview').catch(e => Toast.err(e.message)); }
      if (parts[1] === 'new') {
        history.replaceState(null, '', '#/reservations');
        if (!can('ra.reservations', 'add')) Toast.warn('No permission', 'You cannot make reservations.');
        else resForm(null, parts[2] === 'vehicle' ? { vehicle_id: parts[3] } : parts[2] === 'customer' ? { customer_id: parts[3] } : {}).catch(e => Toast.err(e.message));
      }
    }
    else if (v === 'agreements') {
      if (!el.innerHTML || el.dataset.shown !== S.view) el.innerHTML = PCRAed.mark(skel());   // another list → skeleton, not the old rows
      await loadAgr(); renderAgr(el); el.dataset.shown = S.view;
      if (S.deep) { const dp = S.deep; S.deep = null; openDeep(dp).catch(e => Toast.err(e.message)); }
    }
    else if (v === 'dashboard') { el.innerHTML = PCRAed.mark(el.innerHTML || skel()); if (S.can.edit === undefined) await loadAgr().catch(() => {}); await renderDash(el); }
    else if (v === 'calendar') { el.innerHTML = PCRAed.mark(el.innerHTML || skel()); await renderCal(el); }
    else if (v === 'payments') { el.innerHTML = PCRAed.mark(el.innerHTML || skel()); if (S.can.edit === undefined) await loadAgr().catch(() => {}); await renderPayIn(el); }
    else if (v === 'deposits') { el.innerHTML = PCRAed.mark(el.innerHTML || skel()); if (S.can.edit === undefined) await loadAgr().catch(() => {}); await renderDeposits(el); }
    else if (v === 'renewals') { el.innerHTML = PCRAed.mark(el.innerHTML || skel()); if (S.can.edit === undefined) await loadAgr().catch(() => {}); await renderRenewals(el); }
    else { if (!S.agr && can('ra.agreements')) { el.innerHTML = PCRAed.mark(el.innerHTML || skel()); await loadAgr(); } renderSettings(el); }
  } catch (e) {
    el.innerHTML = PCRAed.mark(`<div class="card empty-state"><h3>Could not load</h3><p>${esc(/not set up|Could not find/i.test(e.message) ? 'Run migrations/SQL_017.sql in Supabase (SQL Editor → paste → Run), then reload.' : e.message)}</p></div>`);
  }
}
const skel = () => `<div class="ra-sk-kpis">${'<div class="skeleton" style="height:96px"></div>'.repeat(4)}</div><div class="card" style="margin-top:12px;padding:14px">${Skel.table(8)}</div>`;
function badges() {
  const set = (k, n) => { const b = $(`[data-badge="${k}"]`); if (b) b.textContent = n || ''; };
  set('today', S.counts.today); set('renewals', S.counts.renewals); set('open', S.counts.open); set('closed', S.counts.closed); set('res', S.resCounts.active); Object.keys(RES_VIEWS).forEach(k => set('res-' + k, S.resCounts[k])); set('returns', S.counts.returns); set('overdue', S.counts.overdue);
}

/* =============================== reservations =============================== */
// Reservations holds only what is not finalised yet: a finalised reservation lives on as its Rental
// (it keeps its RS- number there). Cancelled and no-show stay here for the history.
const RES_ACTIVE = ['pending', 'confirmed'];
// the Reservations section has its own views (Rentals has its own): #/reservations/<view>
const dayEnd = n => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return localIso(d).replace('T', ' '); };
const RES_VIEWS = {
  active: ['Active reservations', 'Pending or confirmed, not finalised yet', x => RES_ACTIVE.includes(x.status)],
  soon: ['Today & tomorrow', 'Handovers today, tomorrow or already late', x => RES_ACTIVE.includes(x.status) && String(x.open_at).replace('T', ' ') < dayEnd(2)],
  upcoming: ['Upcoming', 'Starting after tomorrow', x => RES_ACTIVE.includes(x.status) && String(x.open_at).replace('T', ' ') >= dayEnd(2)],
  pending: ['Pending confirmation', 'Waiting for the customer / office to confirm', x => RES_ACTIVE.includes(x.status) && ['draft', 'pending', null, undefined, ''].includes(x.stage) && x.status === 'pending'],
  confirmed: ['Confirmed', 'Confirmed or being prepared', x => RES_ACTIVE.includes(x.status) && (x.status === 'confirmed' || ['confirmed', 'preparing'].includes(x.stage)) && !['ready', 'out', 'delivered'].includes(x.stage)],
  delivery: ['Ready / out for delivery', 'Ready, on the way or delivered — finalise at the office', x => RES_ACTIVE.includes(x.status) && ['ready', 'out', 'delivered'].includes(x.stage)],
  closed: ['Cancelled / no-show', 'Kept for the history', x => ['cancelled', 'no_show'].includes(x.status)],
  website: ['From the website', 'Made by customers on the public website, not finalised yet', x => x.source === 'website' && RES_ACTIVE.includes(x.status)],
  all: ['All reservations', 'Everything not finalised (finalised reservations live on as rentals)', () => true]
};
async function loadRes() {
  const r = await API.call('ra_reservations_list', { p_f: { view: 'notfinal', q: S.resQ } });   // v96: not the finalised ones (they live on as rentals)
  const all = (r.rows || []).filter(x => x.status !== 'finalized');
  const today = localIso(new Date()).slice(0, 10);
  S.resAll = all;
  S.res = all.filter((RES_VIEWS[S.resView] || RES_VIEWS.active)[2]);
  S.resCounts = { active: all.filter(x => RES_ACTIVE.includes(x.status)).length, today: all.filter(x => RES_ACTIVE.includes(x.status) && String(x.open_at).slice(0, 10) <= today).length,
    delivered: all.filter(x => RES_ACTIVE.includes(x.status) && x.stage === 'delivered').length, closed: all.filter(x => ['cancelled', 'no_show'].includes(x.status)).length, all: all.length };
  Object.entries(RES_VIEWS).forEach(([k, v]) => { S.resCounts[k] = all.filter(v[2]).length; });
  S.resCan = r.can || {}; badges();
}
const RES_STAGE = { draft: ['t-slate', 'Draft'], pending: ['t-amber', 'Pending confirmation'], confirmed: ['t-teal', 'Confirmed'], preparing: ['t-sky', 'Preparing vehicle'],
  ready: ['t-indigo', 'Ready for delivery'], out: ['t-violet', 'Out for delivery'], delivered: ['t-green', 'Delivered — awaiting office'] };
const resStatusChip = r => r.status === 'cancelled' ? '<span class="chip t-slate">Cancelled</span>' : r.status === 'no_show' ? '<span class="chip t-rose">No-show</span>'
  : (([tone, label]) => `<span class="chip ${tone}">${label}</span>`)(RES_STAGE[r.stage] || RES_STAGE[r.status] || ['t-slate', r.status]);
const resF0 = () => ({ cat: '', stage: '', from: '', to: '' });
const day1 = v => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m ? U.fmtDate(m[0]) : ''; };
const initials = n => String(n || '').trim().split(/\s+/).filter(Boolean).filter((x, i, a) => i === 0 || i === a.length - 1).map(x => x[0]).join('').toUpperCase() || '?';
const mon0 = n => money(n).replace(/\.00$/, ''), telSp = t => String(t || '').replace(/^\+971(\d{2})(\d{3})(\d{4})$/, '+971 $1 $2 $3');
function renderRes(el) {
  const c = S.resCounts, F = S.resF = S.resF || resF0(), stat = (tone, ico, n, label, rv) => `<button type="button" class="rs-stat ${tone} ${S.resView === rv ? 'on' : ''}" data-rv="${rv}"><span class="kpi-ico">${icon(ico)}</span><span><b>${n || 0}</b><small>${label}</small></span></button>`;
  const keep = S.resTable && S.resTable.el.isConnected ? S.resTable.opened : null;      // rows that are open stay open when the list is read again
  el.innerHTML = PCRAed.mark(`
    <div class="card rs-stats">${stat('t-indigo', 't-calendar', c.active, 'Active reservations', 'active')}${stat('t-amber', 't-clock', c.soon, 'Today &amp; tomorrow', 'soon')}${stat('t-teal', 't-car', c.delivery, 'Ready / delivery', 'delivery')}${stat('t-slate', 't-xc', c.closed, 'Cancelled / no-show', 'closed')}</div>
    <div id="resTable" class="rs-table"></div>`);
  const web = global.PCR.RaWeb, can1 = { edit: can('ra.reservations', 'edit'), fin: can('ra.agreements', 'add'), pay: can('ra.payments', 'add'), del: can('ra.reservations', 'delete') };
  const mob = r => (r.customer.mobile ? '+' + r.customer.mobile : ''), two = v => `<span class="rs-d">${day1(v)}</span><span class="ra-sub">${hm12(String(v).slice(0, 16))}</span>`;
  const detail = r => { const act = resOpen(r), free = Number(r.free_days) || 0, b = (a, ico, l, cls = '') => `<button type="button" class="btn ${cls}" data-ra="${a}" data-id="${r.id}">${icon(ico)}${l}</button>`, pend = r.status === 'pending' && ['', 'draft', 'pending'].includes(r.stage || '');
    const main = !act ? '' : pend && can1.edit ? b('confirm', 't-check', 'Confirm reservation', 'btn-primary') : can1.fin ? b('finalize', 't-check', 'Finalise', 'btn-primary') : '';
    const menu = [[`${icon('external')}Open the reservation`, `data-ra="open" data-id="${r.id}"`], act && can1.fin && pend && can1.edit && [`${icon('check')}Finalise`, `data-ra="finalize" data-id="${r.id}"`], act && can1.pay && [`${icon('cash')}Receive payment`, `data-ra="pay" data-id="${r.id}"`], act && can1.pay && [`${icon('link')}Payment link`, `data-ra="paylink" data-id="${r.id}"`], [`${icon('mail')}Message the customer`, `data-ra="message" data-id="${r.id}"`],
      act && can1.del && [`${icon('user')}No-show`, `data-ra="noshow" data-id="${r.id}"`, true], act && can1.del && [`${icon('x')}Cancel the reservation`, `data-ra="cancel" data-id="${r.id}"`, true]];
    return `<div class="rs-x"><div class="rs-pic">${carImg(r.vehicle)}</div>
      <div class="rs-per"><h4>Rental period ${catChip(r.calc.category)}</h4><div class="rs-line"><i></i><span>${r.calc.days} day${r.calc.days === 1 ? '' : 's'}${free ? ` + ${free} free` : ''}</span><i></i></div><div class="rs-ends"><div><b>${day1(r.open_at)}</b><small>${hm12(String(r.open_at).slice(0, 16))}</small></div><div><b>${day1(r.close_at)}</b><small>${hm12(String(r.close_at).slice(0, 16))}</small></div></div>
        ${!act && r.cancel_reason ? `<p class="muted small">Reason: ${esc(r.cancel_reason)}</p>` : ''}<div class="rs-print">${b('print', 't-print', 'Print Agreement', 'rs-line-btn')}${act ? b('invoice', 't-print', 'Print Invoice', 'rs-line-btn') : ''}</div></div>
      <div class="rs-act">${main}${act && can1.edit ? b('edit', 't-edit', 'Edit reservation') : ''}${!act ? b('open', 'external', 'Open the reservation') : ''}${dots(menu).replace('class="btn btn-xs ghost ra-dots-btn"', 'class="btn ra-dots-btn"').replace(/(data-dots[^>]*>)(.*?)<\/button>/, `$1$2More actions</button>`)}</div></div>`; };
  const t = S.resTable = new DataTable($('#resTable', el), { title: 'Reservations', exportName: 'reservations', rowKey: r => r.id, pager: true, pageSize: 50, psKey: 'ra_ps', search: false, sort: { key: 'open_at', dir: 'asc' }, expand: detail,
    toolbar: `${web ? web.button() : ''}<select class="select" id="resSrc" aria-label="Source" title="Where the reservation was made"><option value="">All sources</option><option value="website" ${S.resSrc === 'website' ? 'selected' : ''}>Website</option><option value="prs" ${S.resSrc === 'prs' ? 'selected' : ''}>PRS office</option></select><button type="button" class="btn" id="resFb" aria-expanded="false">${icon('t-sliders')}Filters<i class="rs-n" hidden></i></button>`,
    columns: [
      { key: 'res_no', label: 'Contract', get: r => `${r.contract_no || ''} ${r.res_no}`, html: r => `<b class="rs-no">${esc(r.contract_no || r.res_no)}</b><span class="ra-sub">${esc(r.res_no)}${r.agreement_id ? ' · finalised' : ''}</span>${web ? web.chip(r) : ''}` },
      { key: 'customer', label: 'Customer', html: r => `<span class="rs-cu"><i>${esc(initials(r.customer.name))}</i><span><span class="ra-name">${esc(niceName(r.customer.name))}</span><span class="ra-sub">${esc(r.company ? niceName(r.company.name) : telSp(mob(r)))}</span></span></span>`, get: r => r.customer.name },
      { key: 'mobile', label: 'Mobile', hidden: true, get: mob }, { key: 'vehicle', label: 'Vehicle', html: r => `${plateD(r.vehicle)}<span class="ra-sub" title="${esc(carTitle(r.vehicle))}">${esc(carTitle(r.vehicle))}</span>`, get: r => r.vehicle.plate },
      { key: 'model', label: 'Model', hidden: true, get: r => [r.vehicle.make, r.vehicle.model, r.vehicle.model_year].filter(Boolean).join(' ') },
      { key: 'open_at', label: 'Pickup', html: r => `${two(r.open_at)}${dueChip(r.open_at, r.status)}`, get: r => r.open_at, exp: r => dmyhm(r.open_at) },
      { key: 'close_at', label: 'Return', html: r => two(r.close_at), get: r => r.close_at, exp: r => dmyhm(r.close_at) },
      { key: 'days', label: 'Days', hidden: true, get: r => r.calc.days }, { key: 'free', label: 'Free days', hidden: true, get: r => Number(r.free_days) || 0 }, { key: 'cat', label: 'Category', hidden: true, get: r => (r.calc.category === 'monthly' ? 'Monthly' : 'Short-term') },
      { key: 'rate', label: 'Rate', numeric: true, html: r => `<span class="rs-m"${r.rate_default != null && Number(r.rate) !== Number(r.rate_default) ? ` title="Agreed rate. Vehicle rate: AED ${money(r.rate_default)}"` : ''}>${PCRAed.amt(mon0(r.rate))} / ${r.rate_basis}</span>`, get: r => Number(r.rate) },
      { key: 'basis', label: 'Rate per', hidden: true, get: r => r.rate_basis }, { key: 'rent', label: 'Rent', numeric: true, html: r => `<b class="rs-m">${PCRAed.amt(mon0(r.calc.rent))}</b>`, get: r => Number(r.calc.rent) },
      { key: 'status', label: 'Status', html: resStatusChip, get: r => r.stage || r.status }
    ], onRowClick: r => openRes(r.id), emptyText: S.resView === 'active' ? 'No active reservation. Use “New reservation”.' : 'Nothing here.' });
  if (keep) t.opened = new Set(keep);
  // search (in the database) and the filters
  $('.dt-bar', t.el).insertAdjacentHTML('afterbegin', PCRAed.mark(`<div class="ra-search rs-q">${icon('t-search')}<input id="resQ" type="search" placeholder="Search by customer, plate or contract…" value="${esc(S.resQ)}" aria-label="Search the reservations"></div>`));
  $('.dt-bar', t.el).insertAdjacentHTML('afterend', PCRAed.mark(`<div class="rs-filters" id="resFil" ${S.resFo ? '' : 'hidden'}><label class="field"><span>Length</span><select class="select" data-rf="cat"><option value="">All</option><option value="short">Short-term</option><option value="monthly">Monthly</option></select></label><label class="field"><span>Status</span><select class="select" data-rf="stage"><option value="">All</option>${Object.entries(RES_STAGE).map(([k, x]) => `<option value="${k}">${x[1]}</option>`).join('')}</select></label>
    <label class="field"><span>Pickup from</span><input class="input" type="date" data-rf="from"></label><label class="field"><span>Pickup to</span><input class="input" type="date" data-rf="to"></label><button type="button" class="btn btn-ghost" id="resFc">Clear filters</button></div>`));
  $$('[data-rf]', el).forEach(i => { i.value = F[i.dataset.rf]; });
  const src = () => { const n = Object.values(F).filter(Boolean).length, b = $('.rs-n', el); b.hidden = !n; b.textContent = n; $('#resFb', el).classList.toggle('on', !!S.resFo || n > 0); $('#resFb', el).setAttribute('aria-expanded', !!S.resFo); $('#resFc', el).hidden = !n;
    t.setRows(S.res.filter(x => (!S.resSrc || (x.source === 'website' ? 'website' : 'prs') === S.resSrc) && (!F.cat || (x.calc.category === 'monthly' ? 'monthly' : 'short') === F.cat) && (!F.stage || (x.stage || x.status) === F.stage) && (!F.from || String(x.open_at).slice(0, 10) >= F.from) && (!F.to || String(x.open_at).slice(0, 10) <= F.to))); };
  src(); $('#resSrc', el).onchange = e => { S.resSrc = e.target.value; src(); }; if (web) web.paint();
  $('#resFil', el).onchange = e => { const k = e.target.dataset.rf; if (k) { F[k] = e.target.value; src(); } }; $('#resFb', el).onclick = () => { S.resFo = !S.resFo; $('#resFil', el).hidden = !S.resFo; src(); }; $('#resFc', el).onclick = () => { Object.assign(F, resF0()); $$('[data-rf]', el).forEach(i => { i.value = ''; }); src(); };
  const again = async () => { await loadRes(); renderRes(el); };
  el.onclick = async e => {
    const v = e.target.closest('[data-rv]'); if (v) { location.hash = '#/reservations/' + v.dataset.rv; return; }
    const b = e.target.closest('[data-ra]'); if (!b) return; const id = Number(b.dataset.id), a = b.dataset.ra;
    if (a === 'open') return openRes(id); if (a === 'edit') return resForm(id).catch(x => Toast.err(x.message));
    b.disabled = true; b.classList.add('rs-wait');
    try { const { r, mo } = await resLoad(id); await resDo(a, r, mo, { again, gone: again }); } catch (x) { Toast.err(x.message); } finally { b.disabled = false; b.classList.remove('rs-wait'); }
  };
  let tm; $('#resQ', el).oninput = e => { clearTimeout(tm); tm = setTimeout(async () => { const at = e.target.selectionStart; S.resQ = e.target.value.trim(); await loadRes(); renderRes(el); const q = $('#resQ', el); q.focus(); try { q.setSelectionRange(at, at); } catch (x) { /* */ } }, 350); };
}
function kpi(tone, ico, label, value, sub, attr = '') {
  return `<div class="card kpi ${tone} ${attr ? 'click' : ''}" ${attr}><div class="kpi-top"><span class="kpi-ico">${icon(ico)}</span><span class="kpi-label">${label}</span></div><div class="kpi-value">${value}</div><div class="kpi-sub">${sub}</div></div>`;
}
const catChip = c => `<span class="chip ${c === 'monthly' ? 't-violet' : 't-sky'}">${c === 'monthly' ? 'Monthly' : 'Short-term'}</span>`;
function dueChip(at, status) {
  if (status && !['open', 'pending', 'confirmed'].includes(status)) return '';
  const h = hoursBetween(localIso(new Date()), at);
  if (h < 0) return `<span class="ra-sub"><span class="chip t-rose">${Math.ceil(-h / 24) > 1 ? Math.floor(-h / 24) + ' days ' : ''}overdue</span></span>`;
  if (h < 24 && parseTs(at).toDateString() === new Date().toDateString()) return '<span class="ra-sub"><span class="chip t-amber">today</span></span>';
  if (h < 48) return '<span class="ra-sub"><span class="chip t-blue">tomorrow</span></span>';
  return '';
}

/* =============================== side panel =============================== */
// v141: an empty copy of a panel without the marks (data-...) of the one before: a copied "busy" mark kept Save and Finalise locked until the page was refreshed
const freshPanel = old => { const n = old.cloneNode(false); Object.keys(n.dataset).forEach(k => { delete n.dataset[k]; }); old.replaceWith(n); return n; };
const Panel = {
  open(html, foot, wide) {
    let scrim = $('#raScrim'), dr = $('#raDrawer');
    if (!dr) {
      scrim = document.createElement('div'); scrim.className = 'scrim'; scrim.id = 'raScrim'; scrim.hidden = true;
      dr = document.createElement('aside'); dr.className = 'drawer ra-drawer'; dr.id = 'raDrawer';
      document.body.append(scrim, dr);
      scrim.addEventListener('mousedown', () => Panel.close());
      // Escape closes only what is on top: looked at before the window above closes itself (v136: the panel under a customer form closed too)
      let top = false; document.addEventListener('keydown', e => { if (e.key === 'Escape') top = $('#raDrawer').classList.contains('open') && $('#modalWrap').hidden && !document.body.classList.contains('cu-side-open') && !document.querySelector('.cu-pick'); }, true);
      document.addEventListener('keydown', e => { if (e.key === 'Escape' && top) Panel.close(); });
    } else dr = freshPanel(dr);   // v80: a clean drawer each time (no listeners left from the panel before)
    dr.classList.toggle('wide', !!wide); dr.classList.remove('rf');
    dr.innerHTML = PCRAed.mark(html + (foot ? `<div class="ra-foot">${foot}</div>` : ''));
    scrim.hidden = false; requestAnimationFrame(() => dr.classList.add('open'));
    $$('[data-close]', dr).forEach(b => b.addEventListener('click', () => Panel.close()));
    return dr;
  },
  close() { const dr = $('#raDrawer'); if (!dr) return; if (Side.isOpen()) Side.close(); dr.classList.remove('open'); $('#raScrim').hidden = true; S.openId = null; },
  /** open now with skeletons (header, tabs, body); the real content replaces it when it arrives */
  loading(ico = 'key') {
    return Panel.open(`<div class="dr-head"><div class="dr-id"><span class="avatar">${icon(ico)}</span><div style="min-width:0;flex:1"><div class="skeleton" style="height:20px;width:46%"></div><div class="skeleton" style="height:12px;width:64%;margin-top:8px"></div></div></div>
      <div class="dr-chips"><span class="skeleton" style="height:20px;width:64px;border-radius:999px;display:inline-block"></span> <span class="skeleton" style="height:20px;width:84px;border-radius:999px;display:inline-block"></span></div></div>
      <div class="dr-tabs ra-sk-tabs">${'<span class="skeleton"></span>'.repeat(6)}</div><div class="dr-body">${Skel.panel(4)}${Skel.panel(3)}</div>`, '<span class="spacer"></span><span class="skeleton" style="height:32px;width:120px"></span><span class="skeleton" style="height:32px;width:140px"></span>');
  },
  head(title, sub, chips = '', ico = 'key') { return `<div class="dr-head"><div class="dr-id"><span class="avatar">${icon(ico)}</span><div style="min-width:0"><h2>${title}</h2><p>${sub}</p></div></div>${chips ? `<div class="dr-chips">${chips}</div>` : ''}<button class="icon-btn ghost close" data-close>${icon('x')}</button></div>`; }
};
// v124: a side panel over the rental panel (same size as everywhere, 720 px) — one task, with its own tabs
const Side = {
  open({ title, sub = '', ico = 'swap', tabs = null, tab = null, body = '', foot = '', onOpen, onClose }) {
    let sc = $('#raSideScrim'), dr = $('#raSide');
    if (!dr) {
      sc = document.createElement('div'); sc.className = 'scrim ra-side-scrim'; sc.id = 'raSideScrim'; sc.hidden = true;
      dr = document.createElement('aside'); dr.className = 'drawer ra-side'; dr.id = 'raSide'; document.body.append(sc, dr);
      sc.addEventListener('mousedown', () => Side.close());
      document.addEventListener('keydown', e => { if (e.key === 'Escape' && Side.isOpen() && $('#modalWrap').hidden) { e.preventDefault(); e.stopImmediatePropagation(); Side.close(); } }, true);
    } else dr = freshPanel(dr);
    Side._onClose = onClose || null; dr.setAttribute('role', 'dialog'); dr.setAttribute('aria-label', String(title).replace(/<[^>]+>/g, ''));
    dr.innerHTML = PCRAed.mark(`${Panel.head(title, sub, '', ico)}${tabs ? `<div class="dr-tabs">${tabs.map(([k, l, n]) => `<button type="button" data-side="${k}">${l}${n ? `<i>${n}</i>` : ''}</button>`).join('')}</div>` : ''}<div class="dr-body ra-form">${body}</div>${foot ? `<div class="ra-foot">${foot}</div>` : ''}`);
    sc.hidden = false; requestAnimationFrame(() => dr.classList.add('open'));
    dr.addEventListener('click', e => { if (e.target.closest('[data-close]')) return Side.close(); const t = e.target.closest('[data-side]'); if (t) Side.tab(t.dataset.side); });
    if (tabs) Side.tab(tab || tabs[0][0]);
    if (onOpen) onOpen(dr);
    return dr;
  },
  tab(k) { const d = $('#raSide'); d.dataset.tab = k; $$('[data-side]', d).forEach(b => b.classList.toggle('on', b.dataset.side === k)); $$('[data-pane]', d).forEach(x => { x.hidden = x.dataset.pane !== k; }); $('.dr-body', d).scrollTop = 0; d.dispatchEvent(new CustomEvent('sidetab', { detail: k })); },
  isOpen() { const d = $('#raSide'); return !!d && d.classList.contains('open'); },
  close() { const d = $('#raSide'); if (!d) return; d.classList.remove('open'); $('#raSideScrim').hidden = true; const f = Side._onClose; Side._onClose = null; if (f) f(); }
};
function ask(title, fields, okLabel = 'OK', sub = '') {
  return new Promise(resolve => {
    let done = false;
    Modal.open({ title, sub, size: 'narrow', body: `<div class="ra-form">${fields}</div>`, foot: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="raAskOk">${okLabel}</button>`,
      onOpen: m => { const f = m.querySelector('input,select,textarea'); if (f) f.focus(); $('#raAskOk', m).onclick = () => { const v = {}; $$('[name]', m).forEach(i => { v[i.name] = i.type === 'checkbox' ? i.checked : i.value; }); done = true; Modal.close(); resolve(v); }; } });
    const wrap = $('#modalWrap'); const obs = new MutationObserver(() => { if (wrap.hidden) { obs.disconnect(); if (!done) resolve(null); } }); obs.observe(wrap, { attributes: true, attributeFilter: ['hidden'] });
  });
}
/* =============================== handover · payments · documents (v40) =============================== */
const HO_CHECKS = [['id', 'Emirates ID / passport verified'], ['licence', 'Driving licence verified'], ['agreement', 'Agreement printed and signed'], ['invoice', 'Invoice printed / given'],
  ['payment', 'Payment received or arranged'], ['registration', 'Vehicle registration (Mulkiya) verified'], ['km_fuel', 'Opening km and fuel recorded'], ['condition', 'Vehicle condition checked'],
  ['photos', 'Photos taken'], ['keys', 'Keys and documents handed over'], ['delivered', 'Delivery completed']];
const hoDone = h => HO_CHECKS.filter(([k]) => h && h.checks && h.checks[k]).length;
// planned dates (agreed opening / closing) are shown beside the actual handover; they are never overwritten
function handoverPanel(x, editable) {
  const h = x.handover || {}, ch = h.checks || {}, dis = editable ? '' : 'disabled';
  return `<div class="panel ra-ho" data-ho><h4>${icon('check')}Handover &amp; delivery <span class="spacer"></span><small class="muted">${hoDone(h)} of ${HO_CHECKS.length} done${h.updated_by ? ` · ${esc(h.updated_by)} ${when(h.updated_at)}` : ''}</small></h4>
    <dl class="kv ra-plan"><dt>Planned opening</dt><dd>${dmyhm(x.open_at)}</dd><dt>Planned closing</dt><dd>${dmyhm(x.close_at)}</dd>
      <dt>Actual handover</dt><dd>${x.handover_at ? dmyhm(x.handover_at) : '<span class="muted">not recorded</span>'}</dd><dt>Actual return</dt><dd>${x.returned_at ? dmyhm(x.returned_at) : '<span class="muted">—</span>'}</dd></dl>
    <div class="ra-checks">${HO_CHECKS.map(([k, l]) => `<label class="ra-chk"><input type="checkbox" data-hock="${k}" ${ch[k] ? 'checked' : ''} ${dis}>${l}</label>`).join('')}</div>
    <div class="ra-grid2"><label class="field"><span>Actual handover date &amp; time</span><input class="input" type="datetime-local" data-hof="handover_at" value="${x.handover_at ? String(x.handover_at).slice(0, 16) : ''}" ${dis}></label>
      <label class="field"><span>Handed over / delivered by (staff or driver)</span><input class="input" data-hof="delivered_by" value="${esc(h.delivered_by || '')}" ${dis}></label>
      <label class="field"><span>Delivery address / location</span><input class="input" data-hof="delivery_place" value="${esc(h.delivery_place || '')}" ${dis}></label>
      <label class="field"><span>Driver mobile</span><input class="input" data-hof="driver_mobile" value="${esc(h.driver_mobile || '')}" ${dis}></label>
      <label class="field ra-wide"><span>Handover notes</span><input class="input" data-hof="notes" value="${esc(h.notes || '')}" ${dis}></label></div>
    ${editable ? '<div class="ra-row-end"><button class="btn btn-sm btn-primary" data-hosave>Save handover</button></div>' : ''}</div>`;
}
async function saveHandover(root, kind, id) {
  const box = $('[data-ho]', root), checks = {}, data = {};
  $$('[data-hock]', box).forEach(i => { checks[i.dataset.hock] = i.checked; });
  $$('[data-hof]', box).forEach(i => { data[i.dataset.hof] = i.value.trim(); });
  data.checks = checks;
  await API.call('ra_handover_save', { p_kind: kind, p_id: id, p_data: data });
  Toast.ok('Handover saved');
}

const CARD_NETS = ['VISA', 'Mastercard', 'American Express', 'UnionPay', 'Other'];
const methodText = p => ({ card: 'Card (POS)', link: 'Payment link', cash: 'Cash', bank: 'Bank transfer', other: 'Other', credit: 'Customer credit' })[p.method] || p.method;
const payLine = p => [methodText(p), p.card_last4 ? `${p.card_network || 'card'} ****${p.card_last4}` : '', p.reference, p.gateway_ref ? 'gateway ' + p.gateway_ref : '', p.link_ref ? 'link ' + p.link_ref : '', p.method === 'cash' && p.received_by ? 'received by ' + p.received_by : ''].filter(Boolean).join(' · ');
// one payment form for reservations and rentals; returns the values or null. Card numbers: last 4 only, never the CVV.
function payDialog(title, opts, due) {
  return new Promise(resolve => {
    let done = false;
    const me = (S.me && (S.me.full_name || S.me.username)) || '';
    Modal.open({ title, sub: due != null ? `Outstanding AED ${money(Math.max(due, 0))}` : '', size: 'narrow',
      body: `<div class="ra-form ra-payf">
        <label class="field"><span>For</span><select class="select" name="for">${opts.map(o => `<option value="${o[0]}">${esc(o[1])}</option>`).join('')}</select></label>
        <div class="ra-grid2"><label class="field"><span>Amount (${PCRAed.SYM})</span><input class="input" type="number" step="0.01" min="0.01" name="amount" value="${due > 0.005 ? due.toFixed(2) : ''}"></label><label class="field"><span>Payment date</span><input class="input" type="date" name="paid_at" value="${today()}"></label></div>
        <label class="field"><span>Method</span><select class="select" name="method"><option value="card">Card (POS)</option><option value="cash">Cash</option><option value="bank">Bank transfer</option><option value="link">Payment link (paid)</option><option value="other">Other</option></select></label>
        <div class="ra-grid2" data-m="card link"><label class="field"><span>Card</span><select class="select" name="card_network">${CARD_NETS.map(n => `<option>${n}</option>`).join('')}</select></label><label class="field"><span>Last 4 digits</span><input class="input mono" name="card_last4" maxlength="4" inputmode="numeric" placeholder="1234" autocomplete="off"></label></div>
        <label class="field" data-m="card"><span>Auth code / POS reference</span><input class="input" name="reference" autocomplete="off"></label>
        <div class="ra-grid2" data-m="link"><label class="field"><span>Gateway reference</span><input class="input" name="gateway_ref"></label><label class="field"><span>Link reference</span><input class="input" name="link_ref"></label></div>
        <p class="muted" data-m="link" style="margin:0">Record the link only after the customer has paid it — a link that was sent is not a payment.</p>
        <div class="ra-grid2" data-m="cash"><label class="field"><span>Received by</span><input class="input" name="received_by" value="${esc(me)}"></label><label class="field"><span>Confirmation / receipt book no.</span><input class="input" name="cash_ref"></label></div>
        <label class="field" data-m="bank other"><span>Reference (optional)</span><input class="input" name="ref2"></label>
        <label class="field"><span>Notes</span><input class="input" name="note"></label>
        <small class="muted">Never enter a full card number or CVV. Posted payments are not edited; a wrong one is reversed with a reason.</small></div>`,
      foot: '<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="raPayOk">Post payment</button>',
      onOpen: m => {
        const nm = n => m.querySelector(`[name="${n}"]`);
        const show = () => { const mt = nm('method').value; $$('[data-m]', m).forEach(x => { x.hidden = !x.dataset.m.split(' ').includes(mt); }); };
        nm('method').onchange = show; show(); nm('amount').focus();
        nm('card_last4').oninput = e => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4); };
        $('#raPayOk', m).onclick = () => {
          const mt = nm('method').value, amt = Number(nm('amount').value), l4 = nm('card_last4').value.trim();
          if (!(amt > 0)) return Toast.err('Enter the amount.');
          if ((mt === 'card' || mt === 'link') && l4 && !/^\d{4}$/.test(l4)) return Toast.err('Enter only the last 4 digits of the card.');
          const v = { for: nm('for').value, amount: amt, paid_at: nm('paid_at').value, method: mt, note: nm('note').value.trim() };
          if (mt === 'card' || mt === 'link') Object.assign(v, { card_network: nm('card_network').value, card_last4: l4 });
          if (mt === 'card') v.reference = nm('reference').value.trim();
          if (mt === 'link') Object.assign(v, { gateway_ref: nm('gateway_ref').value.trim(), link_ref: nm('link_ref').value.trim() });
          if (mt === 'cash') Object.assign(v, { received_by: nm('received_by').value.trim(), reference: nm('cash_ref').value.trim() });
          if (mt === 'bank' || mt === 'other') v.reference = nm('ref2').value.trim();
          done = true; Modal.close(); resolve(v);
        };
      } });
    const wrap = $('#modalWrap'); const obs = new MutationObserver(() => { if (wrap.hidden) { obs.disconnect(); if (!done) resolve(null); } }); obs.observe(wrap, { attributes: true, attributeFilter: ['hidden'] });
  });
}
const payRows = (list, revAttr) => (list || []).map(p => `<div class="mini-item ${p.status === 'reversed' ? 'ra-void' : ''}"><div class="grow"><b>${esc(({ rent: 'Payment', deposit: 'Deposit received', deposit_refund: 'Deposit refunded' })[p.kind] || p.kind)}</b> · ${dmy(p.paid_at)}${p.receipt_no ? ` · <span class="mono">${esc(p.receipt_no)}</span>` : ''}
  <small class="muted" style="display:block">${esc(payLine(p))}${p.note ? ' · ' + esc(p.note) : ''} · ${esc(p.created_by || '')} ${when(p.created_at)}${p.renewal_id ? ' · renewal' : ''}${p.status === 'reversed' ? ' · REVERSED: ' + esc(p.reverse_reason) : ''}</small></div><b>AED ${money(p.amount)}</b>
  <button class="btn btn-xs" data-rcpt="${p.id}">Receipt</button>${p.status === 'posted' && revAttr ? `<button class="btn btn-xs ghost" ${revAttr}="${p.id}">Reverse</button>` : ''}</div>`).join('') || '<small class="muted">No payments posted.</small>';

// the Arabic font for the agreement (self-hosted, loaded once)
let fontPromise = null;
const arabicFont = () => (fontPromise = fontPromise || fetch(new URL('fonts/pcr-arabic.ttf?v=126', document.baseURI).href).then(r => (r.ok ? r.arrayBuffer() : null))
  .then(b => { if (!b) return null; const u = new Uint8Array(b); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); }).catch(() => null));
// a PDF shown in a pop-up with Print and Download.
// v85: "Margins & scale" — Chrome offers no margins when it prints a PDF, so the page setup is applied to the PDF itself
// (pdf-lib: every page placed inside the chosen margins, scaled, centred across). Remembered per document type.
const PSETUP_KEYS = ['t', 'r', 'b', 'l', 'scale'];
const psetupGet = kind => { try { const v = JSON.parse(localStorage.getItem('ra_psetup:' + kind) || 'null'); return v && typeof v === 'object' ? v : null; } catch (e) { return null; } };
const psetupSet = (kind, v) => { try { if (v) localStorage.setItem('ra_psetup:' + kind, JSON.stringify(v)); else localStorage.removeItem('ra_psetup:' + kind); } catch (e) { /* private mode */ } };
const psetupOn = v => !!v && (['t', 'r', 'b', 'l'].some(k => Number(v[k]) > 0) || (Number(v.scale) || 100) !== 100);
async function pageSetup(bytes, v) {
  if (!psetupOn(v)) return bytes;
  await Libs.load('pdflib');
  const { PDFDocument } = global.PDFLib;
  const src = await PDFDocument.load(bytes), out = await PDFDocument.create();
  const emb = await out.embedPages(src.getPages());
  const mm = 72 / 25.4, cl = (x, lo, hi) => Math.min(hi, Math.max(lo, Number(x) || 0));
  const t = cl(v.t, 0, 60) * mm, r = cl(v.r, 0, 60) * mm, b = cl(v.b, 0, 60) * mm, l = cl(v.l, 0, 60) * mm, sc = cl(v.scale || 100, 30, 150) / 100;
  emb.forEach(e => {
    const W = e.width, H = e.height, page = out.addPage([W, H]);
    const k = Math.min((W - l - r) / W, (H - t - b) / H) * sc, w = W * k, h = H * k;
    page.drawPage(e, { x: l + ((W - l - r) - w) / 2, y: H - t - h, xScale: k, yScale: k });
  });
  return out.save();
}
function pdfModal(title, sub, make, file, extra = '') {
  let url = null, bytes = null;
  const kind = ((String(title).replace(/<[^>]+>/g, '').match(/^[A-Za-z ]+/) || ['document'])[0].trim().toLowerCase()) || 'document';
  let ps = psetupGet(kind) || { t: 0, r: 0, b: 0, l: 0, scale: 100 };
  const build = async () => { const doc = make(); bytes = await pageSetup(doc.output('arraybuffer'), ps); if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })); return bytes; };
  const setupHtml = () => `<div class="ra-psetup" id="raSetupBox" ${psetupOn(ps) ? '' : 'hidden'}>
      <b>Margins (mm)</b>${[['t', 'Top'], ['r', 'Right'], ['b', 'Bottom'], ['l', 'Left']].map(([k, lb]) => `<label>${lb}<input class="input input-sm" type="number" min="0" max="60" step="1" data-ps="${k}" value="${Number(ps[k]) || 0}"></label>`).join('')}
      <b>Scale</b><label><input class="input input-sm" type="number" min="30" max="150" step="5" data-ps="scale" value="${Number(ps.scale) || 100}">%</label>
      <button type="button" class="btn btn-xs btn-ghost" id="raSetupReset">Reset</button><small class="muted">Kept for every ${esc(kind)} printed in this browser.</small></div>`;
  Modal.open({ title, sub, size: 'wide ra-print', body: `<div class="ra-pdfwrap">${extra}${setupHtml()}<iframe id="raPdf" title="${esc(title)}"></iframe></div>`,
    foot: `<button class="btn" data-close>Close</button><span class="spacer"></span><button class="btn ${psetupOn(ps) ? 'on' : ''}" id="raSetup" title="Margins and scale for printing and the PDF">${icon('gear')}Margins &amp; scale</button><button class="btn" id="raDl">Download PDF</button><button class="btn btn-primary" id="raPrint">Print</button>`,
    onOpen: m => {
      let seq = 0;
      const show = async () => { const n = ++seq; try { await build(); if (n === seq) $('#raPdf', m).src = url; } catch (e) { Toast.err('Could not prepare the document', e.message); } };
      $('.ra-pdfwrap', m).addEventListener('change', e => { if (e.target.matches('[data-rebuild]')) show(); });
      let tmr = null;
      $('.ra-pdfwrap', m).addEventListener('input', e => { const i = e.target.closest('[data-ps]'); if (!i) return;
        ps = Object.assign({}, ps, { [i.dataset.ps]: i.value === '' ? 0 : Number(i.value) }); psetupSet(kind, psetupOn(ps) ? ps : null);
        $('#raSetup', m).classList.toggle('on', psetupOn(ps)); clearTimeout(tmr); tmr = setTimeout(show, 350); });
      $('#raSetup', m).onclick = () => { const box = $('#raSetupBox', m); box.hidden = !box.hidden; };
      $('#raSetupReset', m).onclick = () => { ps = { t: 0, r: 0, b: 0, l: 0, scale: 100 }; psetupSet(kind, null); $$('[data-ps]', m).forEach(i => { i.value = i.dataset.ps === 'scale' ? 100 : 0; }); $('#raSetup', m).classList.remove('on'); show(); };
      show();
      $('#raPrint', m).onclick = () => { const f = $('#raPdf', m); try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { window.open(url, '_blank'); } };
      $('#raDl', m).onclick = async () => { await build(); saveBlob(new Blob([bytes], { type: 'application/pdf' }), file); };
    } });
}
// security deposit of a reservation / rental for the invoice: agreed amount and what is held now
const depOf = x => ({ agreed: Number(x.deposit || 0), held: Number(x.deposit_held ?? (x.money && x.money.deposit_held) ?? 0), from: depFrom(x.deposit_from) });
// v124: a deposit that was not collected again — the rental it comes from and its first receipt (date, method, number)
const DEP_METHOD = { card: 'Card', cash: 'Cash', bank: 'Bank transfer', link: 'Payment link', other: 'Other' };
const depFirst = (f, from) => [`received ${dmy(f.on)}${from && f.no && f.no !== from ? ` on ${f.no}` : ''}`, f.method && f.method !== 'credit' ? `${DEP_METHOD[f.method] || f.method}${f.last4 ? ' ****' + f.last4 : ''}` : '', f.receipt_no ? `receipt ${f.receipt_no}` : ''].filter(Boolean).join(' · ');
const depFrom = list => (list || []).filter(o => o.kind !== 'new').map(o => ({ amount: Number(o.amount), kind: o.kind, from_id: o.from_id, from_no: o.from_no, moved_on: o.on, first_on: o.first && o.first[0] ? o.first[0].on : o.on,
  title: o.kind === 'caryaati' ? `Deposit held in Caryaati${o.caryaati_ref ? ` (contract ${o.caryaati_ref})` : ''}` : o.kind === 'credit' ? 'Remaining credit of the closing' : o.from_no ? `Previous deposit of ${o.from_no}${o.other_customer ? ` (${o.from_customer})` : ''}` : 'Deposit kept on the customer account',
  sub: o.kind === 'credit' ? `added ${dmy(o.on)}` : [...new Set((o.first || []).map(f => depFirst(f, o.from_no)))].slice(0, 3).join(' + ') }));
const depFromHtml = (list, extra) => (list || []).map(o => `<div class="ra-depfrom">${icon('history')}<div class="grow"><b>${esc(o.title)}</b><small>${esc(o.sub)}${extra && extra(o) ? ` · ${extra(o)}` : ''}</small></div><b class="mono">AED ${money(o.amount)}</b></div>`).join('');
// v114: invoice / receipt printed for the customer to sign — switch in the print window (on by default; remembered)
const SIGN_KEY = 'ra_print_sign';
const signOn = () => { try { return localStorage.getItem(SIGN_KEY) !== '0'; } catch (e) { return true; } };
const signSwitch = () => `<label class="ra-chk ra-signsw"><input type="checkbox" id="raSign" data-rebuild ${signOn() ? 'checked' : ''}>Signature lines (officer &amp; customer) <small class="muted">— off: “system generated document, no signature required”</small></label>`;
const signNow = () => { const c = document.getElementById('raSign'); const on = c ? c.checked : signOn(); try { localStorage.setItem(SIGN_KEY, on ? '1' : '0'); } catch (e) { /* private mode */ } return on; };
const officerName = () => (S.me && (S.me.full_name || S.me.username)) || settings().officer || '';
const partHead = (l, inv) => headName(lineHead(l, inv));
async function showInvoice(inv, x, paid, payments) {
  const J = await pdfLib(), lg = await logo();
  const ref = [x.agreement_no, x.res_no].filter(Boolean).join(' / ');
  const pays = payments || (x.payments || []).filter(p => p.invoice_id === inv.id && p.status === 'posted');
  const oldBalance = inv.kind === 'rental' ? await oldBalanceOf(x) : null;   // v108
  pdfModal(`${Number(inv.total) < 0 ? 'Credit note' : 'Invoice'} ${esc(inv.invoice_no)}`, 'Top half of an A4 page', () => D().invoicePdf(J, inv, x, { logo: lg, paid, ref, payments: pays, deposit: depOf(x), oldBalance, sign: signNow(), officer: officerName() }), `${inv.invoice_no} ${x.agreement_no || x.res_no}.pdf`, signSwitch());
}
async function showReceipt(p, x, balance) {
  const J = await pdfLib(), lg = await logo(), rc = await receiptOf(p);
  pdfModal(`Receipt ${esc(p.receipt_no || p.id)}`, 'Top half of an A4 page', () => D().receiptPdf(J, p, x, { logo: lg, balance, ref: [x.agreement_no, x.res_no].filter(Boolean).join(' / '), receipt: rc, partHead, sign: signNow(), officer: officerName() }), `${p.receipt_no || 'receipt-' + p.id} ${x.agreement_no || x.res_no}.pdf`, signSwitch());
}
async function showSettlement(a) {
  const [J, lg, acc] = await Promise.all([pdfLib(), logo(), accountOf(a, 'agreement')]), L = ledgerOf(a, 'agreement'), ln = readyLink(acc);
  pdfModal(`${a.status === 'closed' ? 'Final settlement' : 'Statement of account'} ${esc(a.agreement_no)}`, 'A4', () => D().settlementPdf(J, a, { logo: lg, ledger: L, account: acc, pay: ln ? { url: ln.link_url } : null }), `${a.agreement_no} ${a.status === 'closed' ? 'final settlement' : 'statement'}.pdf`);
}

/* =============================== v41: files · notes · customer · exchange · condition =============================== */
const ATT_CATS = [['auth_form', 'Auth Form'], ['id_doc', 'ID / passport'], ['licence', 'Driving licence'], ['agreement', 'Signed agreement'], ['invoice', 'Invoice / receipt'], ['payment', 'Payment proof'],
  ['handover', 'Handover photos'], ['return', 'Return photos'], ['damage', 'Damage / accident'], ['police', 'Police report'], ['fine', 'Traffic fine'], ['exchange', 'Vehicle exchange'], ['other', 'Other']];
const catName = k => (ATT_CATS.find(c => c[0] === k) || [k, k])[1];
// a small ⋮ menu: items = [[html, 'data-x="…"', danger?]] — the buttons keep their data-* so the existing click handlers work
const dots = (items, label = 'More actions') => { const it = items.filter(Boolean); if (!it.length) return '';
  return `<span class="ra-dots"><button type="button" class="btn btn-xs ghost ra-dots-btn" data-dots aria-label="${esc(label)}" title="${esc(label)}">${icon('more')}</button><span class="ra-dots-menu" hidden>${it.map(([h, attr, danger]) => `<button type="button" ${attr} class="${danger ? 'danger' : ''}">${h}</button>`).join('')}</span></span>`; };
// The open menu is moved to <body> and placed with fixed coordinates, so no panel, card or table can clip it;
// it opens upwards / shifts left when there is no room. Choosing an item puts the menu back where it came from
// and clicks the item there, so every existing click handler (panel, ledger, files…) keeps working.
const dotsMenu = { m: null, home: null, btn: null };
function dotsClose() {
  const { m, home, btn } = dotsMenu; if (!m) return;
  m.hidden = true; m.classList.remove('float'); m.style.cssText = '';
  if (home && home.isConnected) home.appendChild(m); else m.remove();
  if (btn) btn.setAttribute('aria-expanded', 'false');
  dotsMenu.m = dotsMenu.home = dotsMenu.btn = null;
}
function dotsPlace() {
  const { m, btn } = dotsMenu; if (!m || !btn) return;
  if (!btn.isConnected) return dotsClose();
  const r = btn.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight, gap = 4, pad = 8;
  const w = m.offsetWidth, h = m.offsetHeight;
  let left = r.right - w; if (left < pad) left = Math.min(r.left, vw - w - pad); left = Math.max(pad, left);
  let top = r.bottom + gap;
  if (top + h > vh - pad) { const up = r.top - gap - h; top = up >= pad ? up : Math.max(pad, vh - pad - h); }
  m.style.left = left + 'px'; m.style.top = top + 'px';
  m.style.maxHeight = (vh - pad * 2) + 'px';
}
document.addEventListener('click', e => {
  const item = dotsMenu.m && e.target.closest('.ra-dots-menu.float button');
  if (item) { e.preventDefault(); e.stopPropagation(); dotsClose(); if (item.isConnected) item.click(); return; }
  const b = e.target.closest('[data-dots]');
  const same = b && dotsMenu.btn === b;
  if (dotsMenu.m && !(dotsMenu.m.contains(e.target))) dotsClose();
  $$('.ra-dots-menu:not(.float)').forEach(m => { m.hidden = true; });
  if (!b || same) { if (b) e.preventDefault(); return; }
  e.preventDefault();
  const m = b.nextElementSibling; if (!m || !m.classList.contains('ra-dots-menu')) return;
  dotsMenu.m = m; dotsMenu.home = b.parentElement; dotsMenu.btn = b; b.setAttribute('aria-expanded', 'true');
  m.classList.add('float'); document.body.appendChild(m); m.hidden = false; dotsPlace();
}, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && dotsMenu.m) { e.stopPropagation(); dotsClose(); } }, true);
window.addEventListener('resize', dotsClose);
document.addEventListener('scroll', e => { if (dotsMenu.m && !dotsMenu.m.contains(e.target)) dotsClose(); }, true);
window.addEventListener('hashchange', dotsClose);
const kb = n => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
const areaOf = kind => (kind === 'reservation' ? 'ra.reservations' : 'ra.agreements');
const b64of = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i += 1) u[i] = b.charCodeAt(i); return u; };
const gzip = async u8 => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
const gunzip = async u8 => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
let pdfjsP = null;
const pdfjs = () => (pdfjsP = pdfjsP || import(new URL('../collection-center/js/vendor/pdfjs/pdf.min.js', document.baseURI).href)
  .then(m => { m.GlobalWorkerOptions.workerSrc = new URL('../collection-center/js/vendor/pdfjs/pdf.worker.min.js', document.baseURI).href; return m; }).catch(e => { pdfjsP = null; throw e; }));
const canvasBlob = (c, type, q) => new Promise(r => c.toBlob(r, type, q));
// make a file small before it is stored: photos → max 2000 px JPEG; PDFs and other files → lossless gzip; a thumbnail for the list
async function prepareFile(file) {
  const orig = new Uint8Array(await file.arrayBuffer());
  const out = { name: file.name, mime: file.type || 'application/octet-stream', orig_size: orig.length, gz: false, thumb: null, data: orig };
  if (/^image\/(jpeg|png|webp|gif|bmp)$/.test(file.type)) {
    const img = await createImageBitmap(file);
    const sc = Math.min(1, 2000 / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    const jpg = new Uint8Array(await (await canvasBlob(c, 'image/jpeg', 0.82)).arrayBuffer());
    if (jpg.length < orig.length) { out.data = jpg; out.mime = 'image/jpeg'; out.name = file.name.replace(/\.(png|webp|gif|bmp|jpe?g)$/i, '') + '.jpg'; }
    const t = document.createElement('canvas'), ts = Math.min(1, 320 / Math.max(img.width, img.height)); t.width = Math.round(img.width * ts); t.height = Math.round(img.height * ts);
    const tg = t.getContext('2d'); tg.fillStyle = '#fff'; tg.fillRect(0, 0, t.width, t.height); tg.drawImage(img, 0, 0, t.width, t.height); out.thumb = t.toDataURL('image/jpeg', 0.7);
    return out;
  }
  if (out.mime === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    out.mime = 'application/pdf';
    try {
      const lib = await pdfjs(), doc = await lib.getDocument({ data: orig.slice() }).promise, pg = await doc.getPage(1);
      const vp0 = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: 320 / Math.max(vp0.width, vp0.height) });
      const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      await pg.render({ canvasContext: g, viewport: vp }).promise; out.thumb = c.toDataURL('image/jpeg', 0.7);
    } catch (e) { /* no thumbnail */ }
  }
  const z = await gzip(orig);
  if (z.length < orig.length * 0.95) { out.data = z; out.gz = true; }
  return out;
}
async function fileBlob(id) {
  const f = await API.call('ra_att_get', { p_att: id });
  let u = await Files.bytes(f, 'data'); if (f.gz) u = await gunzip(u);   // database or Storage
  return { f, blob: new Blob([u], { type: f.mime }) };
}
let lastCat = 'id_doc';
const fileExt = t => (/pdf/.test(t.mime) ? 'PDF' : /^image\//.test(t.mime) ? 'Photo' : (String(t.name).split('.').pop() || 'File').slice(0, 4).toUpperCase());
const fileIcon = t => `<span class="ra-fext">${esc((t.name.split('.').pop() || 'file').slice(0, 4).toUpperCase())}</span>`;
async function filesTab(box, kind, id, onChange) {
  if (!box.querySelector('.ra-files')) box.innerHTML = PCRAed.mark(`<div class="panel">${Skel.lines([14])}<div style="margin-top:14px">${Skel.tiles(4)}</div></div>`);
  let list; try { list = await API.call('ra_att_list', { p_kind: kind, p_id: id }); } catch (e) { box.innerHTML = PCRAed.mark(`<div class="ra-err">${esc(e.message)}</div>`); return; }
  const edit = can(areaOf(kind), 'edit'), del = can(areaOf(kind), 'delete');
  box.innerHTML = PCRAed.mark(`<div class="panel"><h4>${icon('archive')}Files <span class="spacer"></span><small class="muted">${list.length} file(s)${kind === 'agreement' ? ' · including those added on the reservation' : ''}</small></h4>
    ${edit ? `<div class="ra-drop" data-fdrop><b>Drop files here</b> or <label class="btn btn-xs">choose<input type="file" multiple hidden data-fpick></label>
      <span class="spacer"></span><label class="ra-chk">Category <select class="select input-sm" data-fcat>${ATT_CATS.map(c => `<option value="${c[0]}" ${c[0] === lastCat ? 'selected' : ''}>${c[1]}</option>`).join('')}</select></label>
      <small class="muted ra-wide">Photos are reduced to 2000 px (JPEG); PDFs and other files are compressed without loss. Up to 25 MB per file.</small><div class="ra-up" data-fprog></div></div>` : ''}
    <div class="ra-files">${list.map(t => `<div class="ra-file" data-fid="${t.id}">
        <button type="button" class="ra-thumb" data-fview="${t.id}" title="Open">${t.thumb ? `<img src="${t.thumb}" alt="">` : fileIcon(t)}</button>
        <div class="ra-fhead"><b>${esc(catName(t.category))}</b>${dots([edit && ['Edit', `data-fedit="${t.id}"`], del && ['Remove', `data-fdel="${t.id}"`, true]], 'File actions')}</div>
        <small class="muted">${esc(fileExt(t))} · ${kb(t.size)} · ${esc(t.created_by || '')} ${dmy(t.created_at)}</small>${t.remarks ? `<small>${esc(t.remarks)}</small>` : ''}</div>`).join('') || '<small class="muted">No files yet.</small>'}</div></div>`);
  const upload = async files => {
    const prog = $('[data-fprog]', box), cat = $('[data-fcat]', box).value; lastCat = cat; let ok = 0;
    for (const file of files) {
      if (file.size > 25 * 1048576) { Toast.err(`${file.name} is larger than 25 MB.`); continue; }
      prog.textContent = `Preparing ${file.name}…`;
      try {
        const p = await prepareFile(file);
        prog.textContent = `Saving ${p.name} (${kb(p.data.length)})…`;
        await API.call('ra_att_add', { p_kind: kind, p_id: id, p_data: { category: cat, name: p.name, mime: p.mime, orig_size: p.orig_size, thumb: p.thumb, gz: p.gz, data: b64of(p.data) } });
        ok += 1;
      } catch (e) { Toast.err(`${file.name}: ${e.message}`); }
    }
    if (ok) { Toast.ok(`${ok} file(s) added`); Files.sweep({ force: true }); }   // moved to Storage right away
    filesTab(box, kind, id, onChange); if (onChange) onChange();
  };
  const drop = $('[data-fdrop]', box);
  if (drop) {
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('on'); };
    drop.ondragleave = () => drop.classList.remove('on');
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove('on'); if (e.dataTransfer.files.length) upload([...e.dataTransfer.files]); };
    $('[data-fpick]', box).onchange = e => { if (e.target.files.length) upload([...e.target.files]); };
  }
  box.onclick = async e => {
    const b = e.target.closest('[data-fview],[data-fopen],[data-fdl],[data-fedit],[data-fdel]'); if (!b) return;
    e.stopPropagation();
    const d = b.dataset, t = list.find(x => String(x.id) === (d.fview || d.fopen || d.fdl || d.fedit || d.fdel));
    try {
      if (d.fview) { return FileView.open({ key: 'ra' + t.id, title: esc(catName(t.category)), sub: `${esc(fileExt(t))} · ${kb(t.size)}${t.remarks ? ' · ' + esc(t.remarks) : ''}`, name: t.name, mime: t.mime, thumb: t.thumb, load: async () => (await fileBlob(t.id)).blob }); }
      if (d.fopen) { const w = window.open('', '_blank'); const { blob } = await fileBlob(t.id); const url = URL.createObjectURL(blob); if (w) w.location = url; else saveBlob(blob, t.name); return; }
      if (d.fdl) { const { blob } = await fileBlob(t.id); return saveBlob(blob, t.name); }
      if (d.fedit) {
        const v = await ask('Edit file', `<label class="field"><span>File type</span><select class="select" name="category">${ATT_CATS.map(c => `<option value="${c[0]}" ${c[0] === t.category ? 'selected' : ''}>${c[1]}</option>`).join('')}</select></label><label class="field"><span>Remarks</span><input class="input" name="remarks" value="${esc(t.remarks || '')}"></label>`, 'Save');
        if (!v) return; await API.call('ra_att_update', { p_att: t.id, p_data: v }); Toast.ok('File saved'); return filesTab(box, kind, id, onChange);
      }
      if (d.fdel) {
        const v = await ask(`Remove this ${esc(catName(t.category))}?`, '<p class="muted">The file is hidden from the list; it stays in the history with the reason.</p><label class="field"><span>Reason *</span><input class="input" name="reason"></label>', 'Remove');
        if (!v) return; await API.call('ra_att_delete', { p_att: t.id, p_reason: v.reason }); Toast.ok('File removed'); filesTab(box, kind, id, onChange); if (onChange) onChange();
      }
    } catch (err) { Toast.err(err.message); }
  };
}
function notesTab(box, kind, id, notes) {
  const edit = can(areaOf(kind), 'edit');
  box.innerHTML = PCRAed.mark(`<div class="panel"><h4>${icon('edit')}Internal notes <span class="spacer"></span><small class="muted">for the team only — never printed or sent</small></h4>
    ${edit ? `<div class="ra-note-add"><textarea class="input" rows="2" data-nbody placeholder="Write a note — saved with your name and the time (Ctrl + Enter)"></textarea><div class="ra-row-end"><label class="ra-chk"><input type="checkbox" data-npin>Pin to top</label><button class="btn btn-sm btn-primary" data-nadd>Add note</button></div></div>` : ''}
    <div class="ra-notes">${(notes || []).map(n => `<div class="ra-note ${n.pinned ? 'pin' : ''}"><div>${esc(n.body).replace(/\n/g, '<br>')}</div><small class="muted">${esc(n.created_by || '')} · ${when(n.created_at)}${n.pinned ? ' · pinned' : ''}</small>${edit ? `<button class="btn btn-xs ghost" data-npinx="${n.id}" data-v="${n.pinned ? 0 : 1}">${n.pinned ? 'Unpin' : 'Pin'}</button>` : ''}</div>`).join('') || '<small class="muted">No notes yet.</small>'}</div></div>`);
  const ta = $('[data-nbody]', box); if (ta) ta.onkeydown = e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $('[data-nadd]', box).click(); } };
  box.onclick = async e => {
    const b = e.target.closest('[data-nadd],[data-npinx]'); if (!b) return; e.stopPropagation();
    try {
      if (b.dataset.nadd != null) { const body = $('[data-nbody]', box).value.trim(); if (!body) return Toast.err('Write the note.'); const l = await API.call('ra_note_add', { p_kind: kind, p_id: id, p_body: body, p_pinned: $('[data-npin]', box).checked }); Toast.ok('Note added'); return notesTab(box, kind, id, l); }
      const l = await API.call('ra_note_pin', { p_note: Number(b.dataset.npinx), p_pinned: b.dataset.v === '1' }); notesTab(box, kind, id, l);
    } catch (err) { Toast.err(err.message); }
  };
}
async function customerTab(box, x, nested) {
  box.innerHTML = PCRAed.mark(Skel.panel(4) + Skel.panel(3));
  let h; try { h = await API.call('ra_customer_history', { p_customer: x.customer_id }); } catch (e) { box.innerHTML = PCRAed.mark(`<div class="ra-err">${esc(e.message)}</div>`); return; }
  const veh = await API.call('ra_customer_vehicles', { p_customer: x.customer_id }).catch(() => []);
  const owed = h.agreements.reduce((s, a) => s + Math.max(balOf(a), 0), 0);
  const ns = h.reservations.filter(r => r.status === 'no_show').length, cx = h.reservations.filter(r => r.status === 'cancelled').length;
  box.innerHTML = PCRAed.mark(`<div class="money-grid ra-money"><div class="money"><small>Rentals</small><b>${h.agreements.length}</b></div><div class="money ${owed > 0.005 ? 'hl' : 'ok'}"><small>Owed on all rentals</small><b>AED ${money(owed)}</b></div><div class="money"><small>No-shows / cancelled</small><b>${ns} / ${cx}</b></div><div class="money"><small>Traffic fines</small><b>${h.fines}</b></div></div>
    ${nested ? '' : partyPanel(x)}
    <div class="panel"><h4>${icon('key')}Rentals of ${esc(x.customer.name)}</h4>${h.agreements.map(a => { const b = balOf(a); return `<div class="mini-item"><div class="grow"><b class="mono">${esc(a.no)}</b> · ${esc(a.status)} · <span class="ra-plate">${esc(a.plate || '')}</span> ${esc(a.vehicle)}<small class="muted" style="display:block">${dmyhm(a.open_at)} – ${dmyhm(a.returned_at || a.close_at)}</small></div><b class="${b > 0.005 ? 'ra-due' : 'ra-okc'}">AED ${money(b)}</b><button class="btn btn-xs" data-goagr="${a.id}">Open</button></div>`; }).join('') || '<small class="muted">No rentals.</small>'}</div>
    ${veh.length ? `<div class="panel"><h4>${icon('gauge')}Vehicles &amp; mileage</h4>${PCR.vehicleUse(veh, { contract: true })}</div>` : ''}
    <div class="panel"><h4>${icon('calendar')}Reservations</h4>${h.reservations.map(r => `<div class="mini-item"><div class="grow"><b class="mono">${esc(r.no)}</b> · ${esc(r.status.replace('_', '-'))} · <span class="ra-plate">${esc(r.plate || '')}</span><small class="muted" style="display:block">${dmyhm(r.open_at)} – ${dmyhm(r.close_at)}${r.reason ? ' · ' + esc(r.reason) : ''}</small></div><button class="btn btn-xs" data-gores="${r.id}">Open</button></div>`).join('') || '<small class="muted">No open or cancelled reservations.</small>'}</div>`);
  box.onclick = e => { const a = e.target.closest('[data-goagr]'), r = e.target.closest('[data-gores]'); if (a) { e.stopPropagation(); openAgr(Number(a.dataset.goagr)); } if (r) { e.stopPropagation(); openRes(Number(r.dataset.gores)); } };
}
// v124: the customer's km a day on this contract (every car) against the allowance in the contract: monthly rentals km_limit_month ÷ 30
// (4,500 → 150 a day), shorter ones km_limit_daily (200 a day). Extra km at the contract's rate (AED 0.50) + VAT.
// o.kmIn / o.at: the closing km being typed for the car that comes back now (exchange form)
function mileUse(a, o = {}) {
  const cars = [], add = (veh, plate, from, to, out, kin, back) => { if (out == null || kin == null || kin < out || !(hoursBetween(from, to) > 0)) return; cars.push({ plate, from, to, km: kin - out, name: [veh && veh.make, veh && veh.model].filter(Boolean).join(' '), year: (veh && veh.model_year) || '', back: !!back }); };   // back: this car was returned in an exchange
  (a.exchanges || []).forEach(x => add(x.old_vehicle, x.old_plate, x.old_from, x.at, x.old_km_out, x.old_km_in, true));
  const seg = a.seg_from || a.handover_at || a.open_at, svc = Svc.map[a.vehicle_id];
  if (o.kmIn != null && o.at) add(a.vehicle, a.vehicle.plate, seg, o.at, a.km_out, Number(o.kmIn));
  else if (a.status === 'open' && a.km_out != null && svc && svc.km > a.km_out && svc.km_date > String(seg).slice(0, 10)) add(a.vehicle, a.vehicle.plate, seg, svc.km_date + 'T12:00', a.km_out, svc.km);   // a later reading of the car he has now
  if (!cars.length) return null;
  const to = cars[cars.length - 1].to, days = Math.max(Math.ceil(hoursBetween(cars[0].from, to) / 24 - 1e-9), 1), used = cars.reduce((t, c) => t + c.km, 0);
  const monthly = calc(a.open_at, a.close_at, 'day', 0).days >= 30, lim = Number(monthly ? a.km_limit_month || settings().km_month || 4500 : a.km_limit_daily || settings().km_day || 200), day = monthly ? lim / 30 : lim;
  const rate = Number(a.extra_km_rate ?? settings().km_rate ?? 0.5), allowed = Math.round(day * days), extra = Math.max(used - allowed, 0), net = r2(extra * rate), avg = used / days;
  // the same average until the end of the rental
  const pol = { km_limit_daily: a.km_limit_daily || settings().km_day, km_limit_month: a.km_limit_month || settings().km_month }, all = calc(a.open_at, a.close_at, 'day', 0).days, endKm = Math.round(avg * all), endAllowed = allowedKm(pol, a.open_at, a.close_at), endExtra = Math.max(endKm - endAllowed, 0), endNet = r2(endExtra * rate);
  return { cars, to, days, used, avg, monthly, lim, day, rate, allowed, extra, net, vat: vat(net), total: r2(net + vat(net)), over: extra > 0, end: days < all && endExtra > 0 ? { km: endKm, allowed: endAllowed, extra: endExtra, total: r2(endNet + vat(endNet)) } : null };
}
const kmN = x => Math.round(Number(x)).toLocaleString('en-US');
// for the customer: the allowance in words, and the average (one decimal when it is only just above the allowance)
const allowTxt = u => u.monthly ? `${kmN(u.lim)} km per month, which is ${kmN(u.day)} km a day on average` : `${kmN(u.day)} km a day`;
// v129: the car(s) these kilometres were driven with — after an exchange not the car the customer has now
const mileCars = (u, year) => u.cars.map(k => `${[k.name, year && k.year].filter(Boolean).join(' ')}${k.name ? ' · ' : ''}${k.plate}`);
const avgTxt = u => kmN(u.avg) === kmN(u.day) ? (Math.ceil(u.avg * 10) / 10).toFixed(1) : kmN(u.avg);
const limTxt = u => u.monthly ? `${kmN(u.day)} km a day (${kmN(u.lim)} km per 30 days)` : `${kmN(u.day)} km a day`;
const mileHtml = (u, right = '') => `<div class="ra-svcf ${u.over ? 'soon' : 'fine'}">${icon('gauge')}<div class="grow"><b>${u.over ? `Above the mileage allowance: ${kmN(u.extra)} km extra <span>${PCRAed.amt(money(u.total))} incl. VAT</span>` : 'Within the mileage allowance'}</b><small>${kmN(u.used)} km in ${u.days} day${u.days === 1 ? '' : 's'} = ${kmN(u.avg)} km a day · allowance ${limTxt(u)}${u.over ? ` · ${PCRAed.amt(money(u.rate))} + VAT per extra km` : ''}</small></div>${right}</div>`;
// Vehicle tab: mileage against the allowance (with the e-mail to the customer) and the next service of the car
async function vehicleBox(box, a) {
  if (!box || a.status !== 'open') return;
  await Svc.load(); if (!box.isConnected) return;
  const u = mileUse(a), pu = a.prev_use, seg = a.seg_from || a.open_at; let html = '';
  if (u) html += mileHtml(u, u.over ? `<div class="ra-svcb"><button type="button" class="btn btn-xs btn-primary" data-mile="send">${icon('mail')}E-mail customer</button><button type="button" class="btn btn-xs" data-mile="edit">Edit first</button></div>` : '');
  if ((a.exchanges || []).length && pu) { const sv = Svc.map[a.vehicle_id] || {}, f = Svc.ahead({ id: a.vehicle_id, km: Math.max(Number(a.km_out) || 0, Number(sv.km) || 0), per: pu.per_day, at: Number(sv.km) > Number(a.km_out) && sv.km_date ? sv.km_date + 'T12:00' : seg }); if (f) html += Svc.aheadHtml(a, { km: pu.km, days: pu.days, per: pu.per_day }, f, a.vehicle.plate); }
  box.innerHTML = PCRAed.mark(html);
  if (u && u.over) { try { const m = (await API.call('ra_messages', { p_kind: 'agreement', p_id: a.id })).filter(x => x.template === 'mileage')[0], sm = $('.ra-svcf small', box); if (m && sm) sm.insertAdjacentHTML('beforeend', PCRAed.mark(` · <b class="ra-okc">notice prepared ${when(m.created_at)} by ${esc(m.created_by || '')}</b>`)); } catch (e) { /* the history is optional */ } }
}
// the notice in one click: the finished e-mail opens in Outlook, the user presses Send there. Without a valid address the message window opens.
async function sendMileage(a) {
  if (global.PCRMailSig && !(await PCRMailSig.ensure())) return false;
  const to = U.emailTo((a.customer || {}).email || (a.company && a.company.email) || ''), e = to ? Contact.mail(to) : { ok: false };
  if (!e.ok) { await composeMessage(a, 'agreement', 'mileage', { channel: 'email' }); return false; }
  await Svc.load();
  const t = tplOf('mileage'), vars = msgVars(a, 'agreement'), subject = fillTpl(t.subject, vars), body = fillTpl(t.body, vars), mb = mailBody(a, 'agreement', 'mileage', body, subject, null, null);
  const opened = await openEml({ to: e.value, subject, html: mb.html, text: body, customerId: a.customer_id, customer: a.customer.name }, []);
  Toast.ok(opened ? 'The mileage notice is open in Outlook' : 'The mileage notice was downloaded (.eml): open it to send', `For ${e.value}. Check it and press Send.`);
  await API.call('ra_message_log', { p_kind: 'agreement', p_id: a.id, p_data: { channel: 'email', template: 'mileage', recipient: e.value, subject, body, attachments: [] } });
  return true;
}
// vehicle on the contract: current vehicle, exchanges, Exchange button
function vehicleTab(a) {
  const ex = a.exchanges || [], kmNow = a.km_in != null ? a.km_in - a.km_out : null;
  return `<div class="ra-vehbox" data-vehbox></div><div class="panel"><h4>${icon('key')}Current vehicle <span class="spacer"></span>${a.status === 'open' && S.can.edit ? `<button class="btn btn-xs btn-primary" data-a="exchange">${icon('swap')}Exchange vehicle</button>` : ''}</h4>
      <dl class="kv"><dt>Vehicle</dt><dd><span class="ra-plate">${esc(a.vehicle.plate)}</span> ${esc([a.vehicle.make, a.vehicle.model, a.vehicle.model_year].filter(Boolean).join(' '))}</dd>
      <dt>On this contract since</dt><dd>${dmyhm(a.seg_from || a.handover_at || a.open_at)}</dd><dt>Opening reading</dt><dd>${a.km_out != null ? Number(a.km_out).toLocaleString() + ' km' : '—'} · fuel ${a.fuel_out ?? '—'}%</dd>
      ${ex.length ? `<dt>Km on earlier vehicles</dt><dd>${Number(a.km_prior || 0).toLocaleString()} km</dd>` : ''}${kmNow != null ? `<dt>Total km of the contract</dt><dd>${(Number(a.km_prior || 0) + kmNow).toLocaleString()} km</dd>` : ''}</dl></div>
    <div class="panel"><h4>${icon('history')}Exchange history &amp; mileage</h4>${(a.segments || []).length ? PCR.vehicleUse(a.segments) + (ex.length ? '' : '<small class="muted">No exchange — the same vehicle since the start.</small>') : ex.map((e, i) => `<div class="ra-exch"><div><b>${i + 1}. ${dmyhm(e.at)}</b> · <span class="ra-plate">${esc(e.old_plate)}</span> → <span class="ra-plate">${esc(e.new_plate)}</span>${e.reason ? ' · ' + esc(e.reason) : ''}</div>
        <small class="muted">${esc(e.old_plate)}: ${dmyhm(e.old_from)} – ${dmyhm(e.at)} · km ${e.old_km_out ?? '—'} → ${e.old_km_in} (${(e.old_km_in - (e.old_km_out ?? e.old_km_in)).toLocaleString()} km) · fuel ${e.old_fuel_out ?? '—'}% → ${e.old_fuel_in}% · now ${esc(e.old_status_after)}${e.old_status_note ? ' (' + esc(e.old_status_note) + ')' : ''}</small>
        <small class="muted">${esc(e.new_plate)}: handed over at ${Number(e.new_km_out).toLocaleString()} km, fuel ${e.new_fuel_out}%${e.damage_notes ? ' · ' + esc(e.damage_notes) : ''} · by ${esc(e.created_by || '')}</small></div>`).join('') || '<small class="muted">No exchange — the same vehicle since the start.</small>'}
    <p class="muted ra-note">An exchange keeps the same contract number, invoices and payments. Fines and Salik trips are matched to this rental for each vehicle's own part of the period.</p></div>`;
}
async function exchangeForm(a, want) {
  const now = localIso(new Date());
  const OLD_ST = [['available', 'Available'], ['maintenance', 'Maintenance'], ['accident', 'Accident'], ['confiscated', 'Confiscated'], ['stolen', 'Stolen'], ['total_loss', 'Total loss'], ['sold', 'Sold'], ['inactive', 'Inactive']];
  let nv = null;
  const dr = Panel.open(Panel.head(`Exchange vehicle · ${esc(a.agreement_no)}`, `${esc(a.customer.name)} · now <span class="ra-plate">${esc(a.vehicle.plate)}</span>${esc([a.vehicle.make, a.vehicle.model].join(' '))}`, '', 'refresh') + `<div class="dr-tabs"><button type="button" data-extab="old" class="on">Returned vehicle</button><button type="button" data-extab="new">New vehicle<i id="exTick" hidden>✓</i></button></div><div class="dr-body ra-form"><div data-expane="old">
    <div class="panel"><h4>${icon('clock')}When &amp; why</h4><div class="ra-grid2"><label class="field"><span>Exchange date &amp; time</span><input class="input" type="datetime-local" name="at" value="${now}"><small>Any time. The rental still ends ${dmyhm(a.close_at)} — an exchange never changes it.</small></label><label class="field"><span>Reason</span><input class="input" name="reason" placeholder="e.g. AC not cooling, accident, customer request"></label></div></div>
    <div class="panel"><h4>${icon('lock')}Returned vehicle · <span class="ra-plate">${esc(a.vehicle.plate)}</span></h4><div class="ra-grid3">
      <label class="field"><span>Closing km</span><input class="input" type="number" name="old_km_in" placeholder="opened at ${a.km_out ?? ''}"></label><label class="field"><span>Closing fuel</span><select class="select" name="old_fuel_in">${fuelOpts(a.fuel_out ?? 100)}</select></label>
      <label class="field"><span>Status after the exchange</span><select class="select" name="old_status">${OLD_ST.map(s => `<option value="${s[0]}">${s[1]}</option>`).join('')}</select></label></div>
      <div class="ra-grid2"><label class="field"><span>Status note (Vehicles Center)</span><input class="input" name="old_status_note" placeholder="e.g. AC repair at workshop"></label><label class="field"><span>Condition / damage notes</span><input class="input" name="damage_notes"></label></div><div id="exSvcOld"></div><div id="exMile"></div></div></div>
    <div data-expane="new" hidden>
    <div class="panel"><h4>${icon('unlock')}New vehicle</h4><div id="exWant"></div><div class="ra-search">${icon('search')}<input id="exQ" type="search" placeholder="Plate number of the new vehicle"></div><div id="exList" class="ra-vlist"></div><div id="exSel"></div>
      <div class="ra-grid2"><label class="field"><span>Opening km of the new vehicle</span><input class="input" type="number" name="new_km_out"></label><label class="field"><span>Opening fuel</span><select class="select" name="new_fuel_out">${fuelOpts(100)}</select></label></div><small class="muted" id="exSrc"></small><div id="exSvcNew"></div><div id="exAhead"></div></div></div>
    <p class="muted ra-note">Same contract, same invoices and payments — no new contract or payment. The mileage allowance covers the whole contract; km on every vehicle are added up at closing.</p></div>`,
    `<span class="spacer"></span><button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="exNext">Next: new vehicle</button><button class="btn btn-primary" id="exOk" hidden>Exchange vehicle</button>`, true);
  const nm = n => dr.querySelector(`[name="${n}"]`);
  // v124: two tabs — the car that comes back, the car that is given
  const tab = k => { $$('[data-extab]', dr).forEach(b => b.classList.toggle('on', b.dataset.extab === k)); $$('[data-expane]', dr).forEach(x => { x.hidden = x.dataset.expane !== k; }); $('#exNext', dr).hidden = k !== 'old'; $('#exOk', dr).hidden = k === 'old'; $('.dr-body', dr).scrollTop = 0; if (k === 'new' && !nv) $('#exQ', dr).focus(); };
  let seq = 0, list = [], ack = false, mail = true;
  // v116: both cars, each with its own mileage and schedule
  const svcPaint = () => {
    $('#exSvcOld', dr).innerHTML = PCRAed.mark(Svc.line(a.vehicle_id, nm('old_km_in').value, true));
    const s = nv && Svc.of(nv.id, nm('new_km_out').value), hard = s && ['due', 'over'].includes(s.state);
    $('#exSvcNew', dr).innerHTML = PCRAed.mark(nv ? Svc.line(nv.id, nm('new_km_out').value, false) + (hard ? `<label class="ra-chk ra-svcack"><input type="checkbox" id="exAck" ${ack ? 'checked' : ''}>The service of this car is ${s.state === 'due' ? 'due now' : 'overdue'}. <b>Give it anyway.</b></label>` : '') : '');
    // v124: the service of the new car, predicted with this customer's own driving
    const kin = nm('old_km_in').value === '' ? null : Number(nm('old_km_in').value), u = Svc.usage(a, kin, nm('at').value);
    $('#exAhead', dr).innerHTML = PCRAed.mark(nv ? Svc.aheadHtml(a, u, Svc.ahead({ id: nv.id, km: nm('new_km_out').value, per: u && u.per, at: nm('at').value }), nv.plate) : '');
    const mu = kin != null && kin >= Number(a.km_out || 0) ? mileUse(a, { kmIn: kin, at: nm('at').value }) : null;
    $('#exMile', dr).innerHTML = PCRAed.mark(mu ? mileHtml(mu) + (mu.over ? `<label class="ra-chk ra-milechk"><input type="checkbox" id="exMail" ${mail ? 'checked' : ''}>Open the mileage notice for the customer after the exchange <small>(you press Send)</small></label>` : '') : '');
  };
  Svc.load(true).then(svcPaint);
  // v137: a replacement car: the cars the customer is waiting for are offered at once
  API.call('ra_repl_get', { p_kind: 'agreement', p_id: a.id }).then(async x => { if (!x || x.status !== 'waiting' || !dr.isConnected) return; const box = $('#exWant', dr); if (!box) return;
    box.innerHTML = PCRAed.mark(`<div class="ra-exw">${icon('refresh')}<span>The customer waits for <b>${esc(carNice(x.want.label))}</b>${x.free.length ? ', available now:' : '. No such car is available now.'}</span>${x.free.slice(0, 6).map(f => `<button type="button" class="ra-plate" data-exw="${f.id}" title="${esc(carNice(f.name))}">${esc(f.plate)}</button>`).join('')}</div>`);
    if (want) { const f = x.free.find(y => y.id === want); if (f) pickWant(f.id); } }).catch(() => {});
  const pickWant = async vid => { [list] = [await API.call('ra_vehicle_search', { p_id: vid, p_open: nm('at').value || null, p_close: String(a.close_at).slice(0, 16) })]; const x = list[0]; if (x) { const b = document.createElement('button'); b.dataset.exv = x.id; b.hidden = true; dr.append(b); b.click(); b.remove(); } };
  dr.addEventListener('input', e => { if (['old_km_in', 'new_km_out', 'at'].includes(e.target.name)) svcPaint(); if (e.target.id === 'exAck') ack = e.target.checked; if (e.target.id === 'exMail') mail = e.target.checked; });
  const search = async () => {
    const t = $('#exQ', dr).value.trim(), s = ++seq; if (!t) { $('#exList', dr).innerHTML = ''; return; }
    list = await API.call('ra_vehicle_search', { p_q: t, p_open: nm('at').value || null, p_close: String(a.close_at).slice(0, 16) });
    if (s !== seq) return;
    list = list.filter(v => v.id !== a.vehicle_id);
    $('#exList', dr).innerHTML = PCRAed.mark(list.map(v => `<button type="button" class="ra-item ${v.selectable ? '' : 'busy'}" data-exv="${v.id}" ${v.selectable ? '' : 'aria-disabled="true"'}><span class="ra-plate">${esc(v.plate)}</span><span><b>${esc([v.make, v.model, v.model_year].filter(Boolean).join(' '))}</b>${v.reason ? `<small class="ra-why">${esc(v.reason)}</small>` : ''}</span>${Svc.chip(v.id)}${vehStatusChip(v.status)}${v.selectable ? '<span class="chip t-green">free</span>' : ''}</button>`).join('') || '<div class="ra-empty">No vehicle found.</div>');
  };
  $('#exQ', dr).oninput = () => { clearTimeout(dr._t); dr._t = setTimeout(() => search().catch(e => Toast.err(e.message)), 300); };
  dr.onclick = async e => {
    const xt = e.target.closest('[data-extab]'); if (xt) return tab(xt.dataset.extab);
    if (e.target.closest('#exNext')) { if (nm('old_km_in').value === '') { nm('old_km_in').focus(); return Toast.err('Enter the closing km of the returned vehicle.'); } return tab('new'); }
    const ew = e.target.closest('[data-exw]'); if (ew) return pickWant(Number(ew.dataset.exw)).catch(err => Toast.err(err.message));
    const v = e.target.closest('[data-exv]');
    if (v) { const x = list.find(y => String(y.id) === v.dataset.exv); if (!x.selectable) return Toast.warn('Not available', x.reason || ''); nv = x; $('#exTick', dr).hidden = false; $('#exList', dr).innerHTML = '';
      $('#exSel', dr).innerHTML = PCRAed.mark(`<div class="ra-chosen"><span class="ra-plate">${esc(x.plate)}</span> <b>${esc([x.make, x.model, x.model_year].filter(Boolean).join(' '))}</b></div>`);
      if (x.last && x.last.km != null) { nm('new_km_out').value = x.last.km; if (x.last.fuel != null) nm('new_fuel_out').value = String(Math.round(x.last.fuel / 5) * 5); $('#exSrc', dr).textContent = 'From ' + (x.last.source || 'the last reading'); } ack = false; svcPaint(); return; }
    if (e.target.closest('#exOk')) {
      if (!nv) return Toast.err('Choose the new vehicle.');
      const d = { at: nm('at').value, reason: nm('reason').value.trim(), new_vehicle_id: nv.id, old_km_in: nm('old_km_in').value === '' ? null : Number(nm('old_km_in').value), old_fuel_in: Number(nm('old_fuel_in').value),
        new_km_out: nm('new_km_out').value === '' ? null : Number(nm('new_km_out').value), new_fuel_out: Number(nm('new_fuel_out').value), old_status: nm('old_status').value, old_status_note: nm('old_status_note').value.trim(), damage_notes: nm('damage_notes').value.trim() };
      if (d.old_km_in == null) { tab('old'); nm('old_km_in').focus(); } if (d.old_km_in == null) return Toast.err('Enter the closing km of the returned vehicle.');
      if (d.new_km_out == null) return Toast.err('Enter the opening km of the new vehicle.');
      const ns = Svc.of(nv.id, d.new_km_out);
      if (ns && ['due', 'over'].includes(ns.state) && !ack) { const c = $('#exAck', dr); if (c) { c.focus(); c.closest('label').classList.add('need'); } return Toast.warn('The new vehicle is due for service', `${global.PCR.Service.text(ns)}. Tick “Give it anyway” or choose another vehicle.`); }
      d.ack_service = ack;
      const drv = d.old_km_in - Number(a.km_out || 0);
      if ((drv < 0 || drv > 15000) && !(await Modal.confirm('Check the closing km', `${drv.toLocaleString()} km driven on ${esc(a.vehicle.plate)}. Is it right?`, 'Yes, it is right'))) return;
      try { const xr = await API.call('ra_exchange', { p_id: a.id, p_data: d }), fc = xr.forecast; Toast.ok('Vehicle exchanged', `${a.vehicle.plate} → ${nv.plate}.${fc && fc.due_on && fc.by === 'prev' ? ` Next service expected ${dmy(fc.due_on)}.` : ''} Print the updated agreement for the customer.`); S.agr = null; Svc.at = 0; const notice = mail && !!$('#exMail', dr); await reopen(a.id, 'vehicle');
        if (notice) { try { const x = await API.call('ra_get', { p_kind: 'agreement', p_id: a.id }); if ((mileUse(x) || {}).over && await sendMileage(x)) vehicleBox($('#agBody [data-vehbox]'), x).catch(() => {}); } catch (err) { Toast.err('The exchange is saved, but the notice could not be opened', err.message); } } } catch (err) { Toast.err(err.message); }
    }
  };
}
// condition at handover vs return (and at every exchange), with the photos of each
async function conditionTab(box, a) {
  let list = []; try { list = await API.call('ra_att_list', { p_kind: 'agreement', p_id: a.id }); } catch (e) { /* photos are optional */ }
  const ph = cats => list.filter(t => cats.includes(t.category) && t.thumb).map(t => `<button type="button" class="ra-thumb sm" data-fview="${t.id}" title="${esc(t.name)}"><img src="${t.thumb}" alt=""></button>`).join('') || '<small class="muted">No photos.</small>';
  const h = a.handover || {}, ex = a.exchanges || [];
  const first = ex[0];
  const col = (title, at, km, fuel, notes, photos) => `<div class="ra-cond"><h5>${title}</h5><dl class="kv"><dt>Date</dt><dd>${at ? dmyhm(at) : '—'}</dd><dt>Km</dt><dd>${km != null ? Number(km).toLocaleString() : '—'}</dd><dt>Fuel</dt><dd>${fuel != null ? fuel + '%' : '—'}</dd><dt>Notes</dt><dd>${esc(notes || '—')}</dd></dl><div class="ra-thumbs">${photos}</div></div>`;
  box.innerHTML = PCRAed.mark(`<div class="panel"><h4>${icon('gauge')}Condition: handover vs return</h4><div class="ra-cond2">
      ${col('At handover' + (first ? ` · ${esc(first.old_plate)}` : ''), a.handover_at || a.open_at, first ? first.old_km_out : a.km_out, first ? first.old_fuel_out : a.fuel_out, h.notes, ph(['handover']))}
      ${col('At return' + (ex.length ? ` · ${esc(a.vehicle.plate)}` : ''), a.returned_at, a.km_in, a.fuel_in, a.damage_notes, ph(['return', 'damage']))}</div>
      ${ex.length ? `<h5 class="ra-sub-h">Exchanges</h5>${ex.map(e => `<div class="mini-item"><div class="grow"><b>${dmyhm(e.at)}</b> · <span class="ra-plate">${esc(e.old_plate)}</span> returned km ${e.old_km_in}, fuel ${e.old_fuel_in}%${e.damage_notes ? ' · ' + esc(e.damage_notes) : ''} → <span class="ra-plate">${esc(e.new_plate)}</span> out km ${e.new_km_out}, fuel ${e.new_fuel_out}%</div></div>`).join('')}<div class="ra-thumbs">${ph(['exchange'])}</div>` : ''}
      ${a.returned_at && a.km_in != null ? `<p class="muted">Driven: ${(Number(a.km_prior || 0) + a.km_in - a.km_out).toLocaleString()} km in total · fuel ${a.fuel_out}% → ${a.fuel_in}% on the last vehicle.</p>` : '<p class="muted">The return side is filled when the rental is closed. Add photos in Files (categories “Handover photos”, “Return photos”, “Damage”).</p>'}</div>`);
  box.onclick = e => { const b = e.target.closest('[data-fview]'); if (!b) return; e.stopPropagation(); const t = list.find(x => String(x.id) === b.dataset.fview); if (!t) return;
    FileView.open({ key: 'ra' + t.id, title: esc(t.name), sub: esc(catName(t.category)), name: t.name, mime: t.mime, thumb: t.thumb, load: async () => (await fileBlob(t.id)).blob }); };
}
// delivery at the start is tracked on the reservation stages; collection at the end here
function collectionPanel(a) {
  const c = a.collection || {}, ed = a.status === 'open' && S.can.edit, dis = ed ? '' : 'disabled';
  const ST = [['', 'Not planned (customer returns the car)'], ['scheduled', 'Collection scheduled'], ['out', 'Driver on the way'], ['collected', 'Collected — on the way to the office']];
  return `<div class="panel" data-col><h4>${icon('flag')}Collection at the end <span class="spacer"></span><small class="muted">${c.updated_by ? esc(c.updated_by) + ' ' + when(c.updated_at) : ''}</small></h4>
    <div class="ra-grid2"><label class="field"><span>Stage</span><select class="select" data-cof="stage" ${dis}>${ST.map(s => `<option value="${s[0]}" ${(c.stage || '') === s[0] ? 'selected' : ''}>${s[1]}</option>`).join('')}</select></label>
      <label class="field"><span>Planned collection</span><input class="input" type="datetime-local" data-cof="at" value="${esc(String(c.at || '').slice(0, 16))}" ${dis}></label>
      <label class="field"><span>Driver / staff</span><input class="input" data-cof="driver" value="${esc(c.driver || '')}" ${dis}></label><label class="field"><span>Driver mobile</span><input class="input" data-cof="driver_mobile" value="${esc(c.driver_mobile || '')}" ${dis}></label>
      <label class="field ra-wide"><span>Collection address / location</span><input class="input" data-cof="place" value="${esc(c.place || '')}" ${dis}></label></div>
    ${ed ? '<div class="ra-row-end"><button class="btn btn-sm btn-primary" data-colsave>Save collection</button></div>' : ''}</div>`;
}

/* =============================== operations dashboard & calendar =============================== */
async function renderDash(el) {
  const d = await API.call('ra_dashboard', {});
  const fl = d.fleet || {}, today = d.today;
  const day = s => String(s).slice(0, 10) === today ? 'today' : String(s).slice(0, 10) < today ? 'overdue' : 'tomorrow';
  const row = (attrs, main, sub, right) => `<button type="button" class="ra-drow" ${attrs}><span class="grow"><b>${main}</b><small>${sub}</small></span>${right}</button>`;
  el.innerHTML = PCRAed.mark(`<div class="kpis ra-kpis">
      ${kpi('t-teal', 'key', 'Open rentals', d.open, `${d.overdue} overdue`, 'data-go="#/agreements/open"')}
      ${kpi('t-amber', 'calendar', 'Reservations', d.pending_res, 'pending or confirmed', 'data-go="#/reservations"')}
      ${kpi('t-green', 'check', 'Vehicles available', fl.available || 0, `${fl.rented || 0} rented · ${fl.reserved || 0} reserved`, 'data-go="#/calendar"')}
      ${kpi('t-rose', 'alert', 'Off the road', (fl.maintenance || 0) + (fl.accident || 0), `${fl.maintenance || 0} maintenance · ${fl.accident || 0} accident`, '')}</div>
    <div class="ra-dash">
      <div class="card ra-dash-wide" id="dashMsg"><div class="card-body">${Skel.lines([14, 30, 30, 30])}</div></div>
      <div class="card"><h3>${icon('flag')}Deliveries / handovers <small class="muted">today & tomorrow</small></h3>${d.deliveries.map(r => row(`data-res="${r.id}"`, `${esc(r.no)} · ${esc(r.customer)}`, `${dmyhm(r.at)} · <span class="ra-plate">${esc(r.plate || '')}</span> ${esc((RES_STAGE[r.stage] || [0, r.stage || 'pending'])[1])}${r.driver ? ' · ' + esc(r.driver) : ''}${r.place ? ' · ' + esc(r.place) : ''}`,
        `<span class="chip sm ${day(r.at) === 'overdue' ? 't-rose' : day(r.at) === 'today' ? 't-amber' : 't-blue'}">${day(r.at) === 'overdue' ? 'late' : day(r.at)}</span><span class="chip sm ${r.checks >= HO_CHECKS.length ? 't-green' : 't-slate'}">${r.checks}/${HO_CHECKS.length}</span><span class="chip sm ${Number(r.paid) > 0 ? 't-green' : 't-rose'}">${Number(r.paid) > 0 ? 'paid ' + money(r.paid) : 'unpaid'}</span>`)).join('') || '<small class="muted">Nothing to deliver.</small>'}</div>
      <div class="card"><h3>${icon('clock')}Returns <small class="muted">overdue, today & tomorrow</small></h3>${d.returns.map(a => row(`data-agr="${a.id}"`, `${esc(a.no)} · ${esc(a.customer)}`, `${dmyhm(a.at)} · <span class="ra-plate">${esc(a.plate || '')}</span>${a.collection && a.collection.stage ? ' · collection ' + esc(a.collection.stage) : ''}`,
        `<span class="chip sm ${a.overdue ? 't-rose' : day(a.at) === 'today' ? 't-amber' : 't-blue'}">${a.overdue ? 'overdue' : day(a.at)}</span>`)).join('') || '<small class="muted">No returns due.</small>'}</div>
      <div class="card"><h3>${icon('refresh')}Collections in progress</h3>${d.collections.map(a => row(`data-agr="${a.id}" data-tab="handover"`, `${esc(a.no)} · ${esc(a.customer)}`, `${a.collection.at ? dmyhm(a.collection.at) : 'no time'} · ${esc(a.collection.driver || 'no driver')} · ${esc(a.collection.place || '')}`, `<span class="chip sm t-violet">${esc(a.collection.stage)}</span>`)).join('') || '<small class="muted">No collection planned.</small>'}</div>
      <div class="card"><h3>${icon('cash')}Balances to collect</h3>${d.unpaid.map(a => row(`data-agr="${a.id}" data-tab="money"`, `${esc(a.no)} · ${esc(a.customer)}`, esc(a.status), `<b class="ra-due">AED ${money(a.balance)}</b>`)).join('') || '<small class="muted">Everything is paid.</small>'}</div>
    </div>`);
  renderReminders($('#dashMsg', el));
  el.onclick = e => { if (e.target.closest('#dashMsg')) return; const g = e.target.closest('[data-go]'); if (g) { location.hash = g.dataset.go; return; } const r = e.target.closest('[data-res]'); if (r) return openRes(Number(r.dataset.res)); const a = e.target.closest('[data-agr]'); if (a) return openAgr(Number(a.dataset.agr), a.dataset.tab || 'overview'); };
}
const CAL = { from: null, days: 14, q: '', busy: false };
async function renderCal(el) {
  if (!CAL.from) { const d = new Date(); d.setDate(d.getDate() - 2); CAL.from = localIso(d).slice(0, 10); }
  const r = await API.call('ra_timeline', { p_from: CAL.from, p_days: CAL.days });
  const f = parseTs(r.from).getTime(), t = parseTs(r.to).getTime(), span = t - f;
  const bars = r.bars.reduce((m, b) => { (m[b.vehicle_id] = m[b.vehicle_id] || []).push(b); return m; }, {});
  const q = CAL.q.toLowerCase().replace(/\s+/g, '');
  const veh = r.vehicles.filter(v => (!q || (v.plate + v.name).toLowerCase().replace(/\s+/g, '').includes(q)) && (!CAL.busy || bars[v.id]));
  const days = []; for (let i = 0; i < CAL.days; i += 1) { const d = new Date(f + i * 86400000); days.push(d); }
  const nowX = (Date.now() - f) / span * 100;
  const pos = b => { const a = Math.max(parseTs(b.from).getTime(), f), z = Math.min(parseTs(b.to).getTime(), t); return `left:${(a - f) / span * 100}%;width:${Math.max((z - a) / span * 100, 0.6)}%`; };
  const tone = b => (b.kind === 'reservation' ? 'res' : b.status === 'exchanged' ? 'exch' : b.overdue ? 'late' : b.status === 'closed' ? 'closed' : 'open');
  el.innerHTML = PCRAed.mark(`<div class="filters ra-filters"><button class="btn btn-sm" data-cal="-1">‹</button><input class="input input-sm" type="date" data-calfrom value="${CAL.from}"><button class="btn btn-sm" data-cal="1">›</button><button class="btn btn-sm ghost" data-cal="0">Today</button>
      <select class="select input-sm" data-caldays>${[7, 14, 30, 60].map(n => `<option value="${n}" ${CAL.days === n ? 'selected' : ''}>${n} days</option>`).join('')}</select>
      <div class="ra-search">${icon('search')}<input type="search" data-calq placeholder="Plate or model" value="${esc(CAL.q)}"></div><label class="ra-chk"><input type="checkbox" data-calbusy ${CAL.busy ? 'checked' : ''}>Only vehicles with bookings</label>
      <span class="ra-legend"><i class="res"></i>Reservation <i class="open"></i>Rental <i class="late"></i>Overdue <i class="closed"></i>Closed <i class="exch"></i>Before exchange</span></div>
    <div class="card ra-cal" style="--days:${CAL.days}"><div class="ra-cal-head"><span>Vehicle</span><div>${days.map(d => `<b class="${d.getDay() === 6 || d.getDay() === 0 ? 'we' : ''}">${pad(d.getDate())}/${pad(d.getMonth() + 1)}<small>${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()]}</small></b>`).join('')}</div></div>
      ${veh.map(v => `<div class="ra-cal-row"><span><span class="ra-plate">${esc(v.plate)}</span><small>${esc(v.name)}</small>${v.status !== 'available' && v.status !== 'rented' && v.status !== 'reserved' ? vehStatusChip(v.status) : ''}</span><div>${nowX > 0 && nowX < 100 ? `<i class="ra-now" style="left:${nowX}%"></i>` : ''}
        ${(bars[v.id] || []).map(b => `<button type="button" class="ra-bar ${tone(b)}" style="${pos(b)}" data-${b.kind === 'reservation' ? 'res' : 'agr'}="${b.id}" title="${esc(`${b.no} · ${b.customer} · ${dmyhm(b.from)} – ${dmyhm(b.to)}`)}">${esc(b.no)} · ${esc(b.customer || '')}</button>`).join('')}</div></div>`).join('') || '<div class="ra-empty">No vehicle.</div>'}</div>`);
  el.onclick = e => {
    const c = e.target.closest('[data-cal]'); if (c) { const n = Number(c.dataset.cal); if (!n) { const d = new Date(); d.setDate(d.getDate() - 2); CAL.from = localIso(d).slice(0, 10); } else { const d = parseTs(CAL.from + 'T00:00'); d.setDate(d.getDate() + n * Math.max(7, Math.round(CAL.days / 2))); CAL.from = localIso(d).slice(0, 10); } return renderCal(el).catch(err => Toast.err(err.message)); }
    const r = e.target.closest('[data-res]'); if (r) return openRes(Number(r.dataset.res)); const a = e.target.closest('[data-agr]'); if (a) return openAgr(Number(a.dataset.agr));
  };
  el.onchange = e => { if (e.target.matches('[data-calfrom]')) CAL.from = e.target.value || CAL.from; if (e.target.matches('[data-caldays]')) CAL.days = Number(e.target.value); if (e.target.matches('[data-calbusy]')) CAL.busy = e.target.checked; if (e.target.matches('[data-calfrom],[data-caldays],[data-calbusy]')) renderCal(el).catch(err => Toast.err(err.message)); };
  const qi = $('[data-calq]', el); qi.oninput = () => { clearTimeout(qi._t); qi._t = setTimeout(() => { CAL.q = qi.value.trim(); renderCal(el).then(() => { const x = $('[data-calq]', el); x.focus(); x.setSelectionRange(x.value.length, x.value.length); }).catch(err => Toast.err(err.message)); }, 350); };
}

/* =============================== v42: ledger · receipts · editing · messages =============================== */
// v94: CDW (full insurance) and the deposit waiver are two categories ("insurance" = lines saved before, placed by label)
const HEADS = [['rent', 'Rent'], ['delivery', 'Delivery'], ['pickup', 'Pick-up / collection'], ['cdw', 'CDW (full insurance)'], ['waiver', 'Deposit waiver'], ['insurance', 'CDW & waivers'], ['extras', 'Extras'], ['fuel', 'Fuel'],
  ['mileage', 'Excess mileage'], ['damages', 'Damages'], ['cleaning', 'Cleaning'], ['other', 'Other charges'], ['salik', 'Salik & parking'], ['fines', 'Traffic fines']];
// invoice categories added by users (SQL_033, shared by all): head key "ct<id>"
const CT = { list: [], p: null };
const ctLoad = (fresh) => { if (fresh || !CT.p) CT.p = API.call('ra_charge_types').then(l => { CT.list = l || []; return CT.list; }).catch(() => CT.list); return CT.p; };
const headName = (k, fb) => /^ct\d+$/.test(k) ? ((CT.list.find(t => 'ct' + t.id === k) || {}).name || fb || 'Other category') : (HEADS.find(h => h[0] === k) || [k, k.replace(/^./, x => x.toUpperCase())])[1];
const headOf = (label = '') => /salik/i.test(label) ? 'salik' : /fine/i.test(label) ? 'fines' : /deliver/i.test(label) ? 'delivery' : /pick.?up|collection/i.test(label) ? 'pickup'
  : /w(?:ai|ie|ia)ver/i.test(label) ? 'waiver' : /cdw|insurance|collision/i.test(label) ? 'cdw' : /damage|scratch|dent|clean|smok|lost key|key|accident|repair/i.test(label) ? 'damages' : /fuel|petrol/i.test(label) ? 'fuel'
  : /mileage|excess km|kilomet/i.test(label) ? 'mileage' : /child seat|additional driver|gps|baby|booster/i.test(label) ? 'extras' : /^rent|extra time|late|renewal|extension|early termination|discount/i.test(label) ? 'rent' : 'other';
const lineHead = (l, inv) => (l.head === 'insurance' ? headOf(l.label) : l.head) || (inv.kind === 'rental' || inv.kind === 'renewal' ? (/^rent$/i.test(l.label) || /discount/i.test(l.label) ? 'rent' : headOf(l.label)) : headOf(l.label));
const r2 = n => Math.round(Number(n || 0) * 100) / 100;
const METHOD = { card: 'Card (POS)', link: 'Payment link', cash: 'Cash', bank: 'Bank transfer', other: 'Other', credit: 'Customer credit' };

// everything the ledger shows, worked out from the invoices, payments, fines and Salik trips of one record
// what the customer still owes on a rental: invoices − payments + open Salik / fines (SQL_038 'balance'; older: invoices − payments)
const balOf = x => x.balance != null ? Number(x.balance) : Number(x.invoiced) - Number(x.paid);
function ledgerOf(x, kind) {
  const invs = (x.invoices || []).filter(i => i.status !== 'deleted'), pays = (x.payments || []);
  const posted = pays.filter(p => p.status === 'posted');
  const paidInv = id => posted.filter(p => p.invoice_id === id).reduce((s, p) => s + Number(p.amount), 0);
  const heads = {}; HEADS.forEach(([k]) => { heads[k] = { key: k, rows: [], charged: 0, paid: 0 }; }); heads.vat = { key: 'vat', rows: [], charged: 0, paid: 0 };
  invs.filter(i => i.status === 'issued').forEach(i => {
    const tot = Number(i.total), pd = paidInv(i.id), ratio = Math.abs(tot) > 0.005 ? Math.min(pd / tot, 1) : 1;
    // v106: a free-days invoice is one line (value + its 100% discount folded together, no VAT rows)
    (D() && D().freeLines ? D().freeLines(i) : (i.lines || [])).forEach(l => {
      const hk = lineHead(l, i), h = heads[hk] || (/^ct\d+$/.test(hk) ? (heads[hk] = { key: hk, rows: [], charged: 0, paid: 0, name: l.label }) : heads.other), net = Number(l.amount), v = l.vat === false ? 0 : r2(net * 0.05);
      h.rows.push({ inv: i, label: l.label, detail: l.detail, net, vat: v, paid: r2(net * ratio) }); h.charged += net; h.paid += net * ratio;
      if (v) { heads.vat.rows.push({ inv: i, label: `VAT 5% on ${l.label}`, net: v, vat: 0, paid: r2(v * ratio) }); heads.vat.charged += v; heads.vat.paid += v * ratio; }
    });
  });
  const items = [];
  if (kind === 'agreement') {
    [['fine', 'fines', x.fines || []], ['salik', 'salik', x.salik || []]].forEach(([ik, hk, list]) => list.filter(f => !['waived', 'cancelled'].includes(f.status)).forEach(f => {
      const pd = posted.filter(p => p.item_kind === ik && p.item_id === f.id).reduce((s, p) => s + Number(p.amount), 0);
      const paidOutside = f.status === 'paid' && pd < Number(f.total) - 0.005;   // paid / settled in Traffic Fines / Salik Trips
      const row = { item: f, ik, label: ik === 'fine' ? `Fine ${f.ref || ''}` : `${SVC_WORD[svcOfRef(f.ref)]} ${f.gate || ''}`, detail: ik === 'fine' ? `${dmyhm(f.at)} · ${f.offense || ''}` : dmyhm(f.at), net: Number(f.total), vat: 0, paid: paidOutside ? Number(f.total) : pd, outside: paidOutside, direct: f.ext ? r2(Number(f.total) - pd) : 0 };   // v117: direct = paid by the customer to the department, never money of PRS
      heads[hk].rows.push(row); heads[hk].charged += row.net; heads[hk].paid += row.paid; items.push(row);
    }));
  }
  Object.values(heads).forEach(h => { h.charged = r2(h.charged); h.paid = r2(h.paid); h.balance = r2(h.charged - h.paid); h.direct = r2(h.rows.reduce((t, r) => t + (r.direct || 0), 0)); h.paid = r2(h.paid - h.direct); });
  const direct = r2(items.reduce((t, r) => t + (r.direct || 0), 0));
  // totals from the invoices and payments themselves (the per-category split above is rounded per line)
  const issued = invs.filter(i => i.status === 'issued');
  const total = r2(issued.reduce((t, i) => t + Number(i.total), 0) + items.reduce((t, r) => t + r.net, 0));
  const paid = r2(issued.reduce((t, i) => t + paidInv(i.id), 0) + items.reduce((t, r) => t + r.paid, 0) - direct);
  const dep = posted.filter(p => p.kind === 'deposit').reduce((s, p) => s + Number(p.amount), 0) - posted.filter(p => p.kind === 'deposit_refund').reduce((s, p) => s + Number(p.amount), 0);
  const onAccount = posted.filter(p => p.kind === 'rent' && !p.invoice_id).reduce((s, p) => s + Number(p.amount), 0);
  // receipts: payments posted together share one receipt number
  const recs = {}; pays.forEach(p => { const k = p.receipt_no || '#' + p.id; (recs[k] = recs[k] || { no: p.receipt_no, rows: [] }).rows.push(p); });
  return { invs, pays, heads, items, total, direct, paid: r2(paid + onAccount), balance: r2(total - paid - onAccount - direct), deposit: r2(dep), onAccount: r2(onAccount), receipts: Object.values(recs), paidInv };
}
// v80: every document of the rental from one menu at the top of the Ledger
function dlMenu(x, kind) {
  const issued = (x.invoices || []).filter(i => i.status === 'issued');
  const ren = issued.filter(i => i.kind === 'renewal').sort((p, q) => q.id - p.id)[0], rent = issued.filter(i => i.kind === 'rental').sort((p, q) => q.id - p.id)[0];
  const it = (w, l, sub, ok = true) => ok ? `<button type="button" data-lg="dl" data-w="${w}"><b>${l}</b>${sub ? `<small>${sub}</small>` : ''}</button>` : '';
  const items = kind === 'agreement' ? [
      it('statement', x.status === 'closed' ? 'Final settlement' : 'Customer account statement', 'every charge and payment'),
      it('billing', 'Outstanding invoice summary', 'what is still to pay, with Salik / fines'),
      it('renewal', 'Renewal invoice', ren ? ren.invoice_no : '', !!ren), it('rental', 'Rental invoice', rent ? rent.invoice_no : '', !!rent),
      it('agreement', 'Rental agreement', 'one A4 page, English + Arabic'),
      it('salik', 'Salik & parking report', 'paid and unpaid', (x.salik || []).length > 0), it('fines', 'Traffic fines report', 'paid and unpaid', (x.fines || []).length > 0)]
    : [it('agreement', 'Rental agreement', 'one A4 page, English + Arabic'), it('rental', 'Invoice', rent ? rent.invoice_no : '', !!rent)];
  return `<div class="dd ra-dldd"><button type="button" class="btn btn-sm" data-lg="dlmenu">${icon('download')}Download ▾</button><div class="dd-menu">${items.join('')}</div></div>`;
}
document.addEventListener('click', e => { if (!e.target.closest('.ra-dldd')) $$('.ra-dldd.open').forEach(d => d.classList.remove('open')); });
async function dlDoc(x, kind, w) {
  const issued = (x.invoices || []).filter(i => i.status === 'issued'), pick = k => issued.filter(i => i.kind === k).sort((p, q) => q.id - p.id)[0];
  if (w === 'statement') return showSettlement(x);
  if (w === 'agreement') return printAgreement(x);
  if (w === 'salik' || w === 'fines') return trafficPdfDialog(x, w, 'all');
  if (w === 'renewal' || w === 'rental') { const inv = pick(w); return inv ? downloadInvoice(inv, x) : Toast.warn('No such invoice on this rental.'); }
  if (w === 'billing') {
    const [J, lg, ar, acc] = await Promise.all([pdfLib(), logo(), arabicFont(), accountOf(x, 'agreement')]), L = ledgerOf(x, 'agreement'), ln = readyLink(acc);
    const ren = x.pending_renewal || null, inv = ren ? (x.invoices || []).find(i => i.id === ren.invoice_id) : null;
    pdfModal(`Outstanding invoice summary · ${esc(x.agreement_no)}`, 'A4', () => D().billingPdf(J, x, { logo: lg, arabic: ar, ledger: L, account: acc, renewal: ren, renInv: inv, pay: ln ? { url: ln.link_url } : null }), `${x.agreement_no} billing summary.pdf`);
  }
}
function ledgerPanel(x, kind, opts = {}) {
  const L = ledgerOf(x, kind), canPay = can('ra.payments', 'add') && x.status !== 'cancelled' && (kind === 'agreement' || ['pending', 'confirmed'].includes(x.status));
  const showDel = !!opts.showDeleted, edit = can(areaOf(kind), 'edit');
  const allInv = (x.invoices || []).filter(i => showDel || i.status !== 'deleted');
  const st = i => i.status === 'void' ? '<span class="chip sm t-slate">void</span>' : i.status === 'deleted' ? '<span class="chip sm t-slate">deleted</span>' : i.kind === 'free' ? '<span class="chip sm t-green">free days</span>' : Math.abs(Number(i.total) - L.paidInv(i.id)) < 0.005 ? '<span class="chip sm t-green">paid</span>' : L.paidInv(i.id) > 0 ? '<span class="chip sm t-amber">part paid</span>' : '<span class="chip sm t-rose">unpaid</span>';
  const invHeads = i => [...new Set((i.lines || []).map(l => lineHead(l, i)))];
  const invRow = i => `<div class="ra-li ${i.status !== 'issued' ? 'ra-void' : ''}"><div class="grow"><b class="mono">${esc(i.invoice_no)}</b>${Number(i.total) < 0 ? ' · credit note' : ''} · ${i.created_at ? when(i.created_at) : dmy(i.invoice_date)}${i.rev ? ` · <span class="chip sm t-indigo plain">rev. ${i.rev}</span>` : ''}
      <small>${i.period_from ? `${dmyhm(i.period_from)} – ${dmyhm(i.period_to)} · ` : ''}${esc((D().freeLines ? D().freeLines(i) : i.lines || []).map(l => l.label).join(', '))} · net AED ${money(i.subtotal)} + VAT AED ${money(i.vat)}${i.status === 'void' ? ' · VOID: ' + esc(i.void_reason) : i.status === 'deleted' ? ' · DELETED: ' + esc(i.delete_reason || '') : ` · paid AED ${money(L.paidInv(i.id))}`}</small></div>
    <b>AED ${money(i.total)}</b>${st(i)}${dots([['Open / download PDF', `data-inv="${i.id}"`], i.status === 'issued' && canPay && Number(i.total) - L.paidInv(i.id) > 0.005 && ['Pay with customer credit', `data-lg="credituse" data-ci="${i.id}"`], i.status === 'issued' && edit && ['Edit', `data-invedit="${i.id}"`], i.rev && ['History', `data-invhist="${i.id}"`],
      i.status === 'issued' && edit && !i.renewal_id && kind === 'agreement' && ['Void', `data-invvoid="${i.id}"`, true], i.status !== 'deleted' && can(areaOf(kind), 'delete') && kind === 'agreement' && ['Delete', `data-invdel="${i.id}"`, true]], 'Invoice actions')}</div>`;
  const payName = p => /^DEPMOVE-/.test(p.idem_key || '') ? depPayName(p) : /^CYDEP-/.test(p.idem_key || '') ? 'Deposit held in Caryaati' : /^DEPXFER-IN-/.test(p.idem_key || '') ? 'Deposit transferred from the previous rental'
    : /^DEPXFER-OUT-/.test(p.idem_key || '') ? 'Deposit transferred to the next rental' : p.method === 'credit' ? ({ rent: Number(p.amount) < 0 ? 'Moved to customer credit' : 'Paid from customer credit', deposit: 'Deposit carried over (kept on file)', deposit_refund: 'Deposit kept on customer account' })[p.kind] || p.kind
    : ({ rent: 'Payment', deposit: 'Deposit received', deposit_refund: 'Deposit refunded', fine: 'Traffic fine', salik: 'Salik' })[p.kind] || p.kind;
  const payRow = p => `<div class="ra-li ${p.status !== 'posted' ? 'ra-void' : ''}"><div class="grow"><b>${esc(payName(p))}</b>${p.receipt_no ? ` · <span class="mono">${esc(p.receipt_no)}</span>` : ''} · ${dmy(p.paid_at)}${p.invoice_id ? ' · ' + esc(((x.invoices || []).find(i => i.id === p.invoice_id) || {}).invoice_no || '') : ''}${p.item_id ? ' · ' + esc((L.items.find(r => r.item.id === p.item_id && r.ik === p.item_kind) || { label: '' }).label) : ''}
      <small>${esc(payLine(p))} · ${esc(p.created_by || '')} ${when(p.created_at)}${p.edited_at ? ` · edited by ${esc(p.edited_by)} ${when(p.edited_at)}` : ''}${p.note ? ' · ' + esc(p.note) : ''}${p.status === 'reversed' ? ' · REVERSED: ' + esc(p.reverse_reason) : ''}${p.status === 'deleted' ? ' · DELETED: ' + esc(p.delete_reason || '') : ''}</small></div>
    <b>AED ${money(p.amount)}</b>${dots([['Receipt (PDF)', `data-rcpt="${p.id}"`], p.status === 'posted' && can('ra.payments', 'edit') && ['Edit', `data-payedit="${p.id}"`], p.status === 'posted' && can('ra.payments', 'edit') && ['Reverse', `data-payrev="${p.id}"`, true],
      p.status !== 'deleted' && can('ra.payments', 'delete') && ['Delete', `data-paydel="${p.id}"`, true]], 'Payment actions')}</div>`;
  const pays = L.pays.filter(p => showDel || p.status !== 'deleted');
  const sub = (title, html) => html ? `<h6 class="ra-lsub">${title}</h6>${html}` : '';
  // one section per category; inside: what was charged, the invoices and the payments of that category
  const sections = [...HEADS.map(h => h[0]), ...Object.keys(L.heads).filter(k => /^ct\d+$/.test(k)), 'vat'].filter(k => L.heads[k].rows.length || allInv.some(i => invHeads(i).includes(k)) || k === 'rent').map(k => {
    const h = L.heads[k], noVat = k === 'vat' || k === 'salik' || k === 'fines';
    const invs = k === 'vat' ? allInv.filter(i => Number(i.vat)) : allInv.filter(i => invHeads(i).includes(k));
    const ids = new Set(invs.map(i => i.id));
    const ps = k === 'salik' || k === 'fines' ? pays.filter(p => p.item_kind === (k === 'salik' ? 'salik' : 'fine')) : pays.filter(p => p.invoice_id && ids.has(p.invoice_id));
    return `<details class="ra-lh" ${opts.open && opts.open.includes(k) ? 'open' : ''} data-lh="${k}"><summary><b>${k === 'vat' ? 'VAT 5%' : esc(headName(k, h.name))}</b><small>charged AED ${money(h.charged)} · paid AED ${money(h.paid)}${h.direct ? ` · paid directly to the department AED ${money(h.direct)}` : ''}</small><span class="spacer"></span><b class="${h.balance > 0.005 ? 'ra-due' : 'ra-okc'}">Balance ${PCRAed.amt(money(h.balance))}</b></summary><div class="ra-lbody">
      <table class="ra-lt"><thead><tr><th>Charge</th><th class="r">Amount</th>${noVat ? '' : '<th class="r">VAT</th>'}<th class="r">Paid</th><th class="r">Balance</th></tr></thead><tbody>
      ${h.rows.map(r => `<tr><td>${esc(r.label)}<small>${r.inv ? esc(r.inv.invoice_no) + ' · ' : ''}${esc(r.detail || '')}${r.item ? ` · ${r.direct ? 'Paid by Customer to Relevant Department' : `${esc(r.item.status)}${r.outside ? ' (settled in Traffic)' : ''}`}` : ''}</small></td><td class="r">AED ${money(r.net)}</td>${noVat ? '' : `<td class="r">AED ${money(r.vat)}</td>`}${r.inv && r.inv.kind === 'free' ? '<td class="r"><span class="chip sm t-green">free</span></td><td class="r"><b>0.00</b></td>' : `<td class="r">AED ${money(r.paid)}</td><td class="r"><b>AED ${money(r.net - r.paid)}</b></td>`}</tr>`).join('') || `<tr><td colspan="5" class="muted">Nothing charged.</td></tr>`}</tbody></table>
      ${k === 'salik' || k === 'fines' ? `${sub('Invoices', invs.map(invRow).join(''))}${sub('Payments', ps.map(payRow).join(''))}`
        // v103: each invoice with the receipts paid against it, right under it
        : sub('Invoices &amp; payments', invs.map(i => { const ip = ps.filter(p => p.invoice_id === i.id);
            return `<div class="ra-invgrp">${invRow(i)}${ip.length ? `<div class="ra-invpays">${ip.map(payRow).join('')}</div>` : (i.status === 'issued' && Number(i.total) > 0.005 ? '<div class="ra-invpays ra-invnone"><small>No payment yet</small></div>' : '')}</div>`; }).join(''))}</div></details>`;
  });
  const depPays = pays.filter(p => p.kind === 'deposit' || p.kind === 'deposit_refund'), advPays = pays.filter(p => p.kind === 'rent' && !p.invoice_id);
  if (kind !== 'agreement' && (depPays.length || Number(x.deposit))) sections.push(`<details class="ra-lh" data-lh="deposit"><summary><b>Security deposit</b><small>agreed AED ${money(x.deposit)} · received AED ${money(depPays.filter(p => p.kind === 'deposit' && p.status === 'posted').reduce((t, p) => t + Number(p.amount), 0))}</small><span class="spacer"></span><b>Held AED ${money(L.deposit)}</b></summary><div class="ra-lbody">${kind === 'agreement' && canPay && L.deposit > 0.005 ? `<div class="ra-depbar"><button class="btn btn-xs" data-lg="deprefund">${icon('out')}Refund deposit</button>${L.balance > 0.005 ? `<button class="btn btn-xs" data-lg="depapply">${icon('swap')}<span>Deduct outstanding (${PCRAed.amt(money(Math.min(L.balance, L.deposit)))})</span></button>` : ''}<button class="btn btn-xs" data-lg="depkeep">Keep for the next rental</button><small class="muted">Held ${PCRAed.amt(money(L.deposit))}${L.balance > 0.005 ? ` · open on the rental ${PCRAed.amt(money(L.balance))}` : ''}</small></div>` : ''}${kind === 'agreement' && edit && ['open', 'closed'].includes(x.status) && !hasWaiver(x) ? `<div class="ra-depbar"><button class="btn btn-xs" data-lg="depmode">Change to deposit waiver</button><small class="muted">when the customer took a deposit waiver instead of a deposit</small></div>` : ''}${sub('Payments', depPays.map(payRow).join('')) || '<p class="muted">No deposit received yet.</p>'}</div></details>`);
  if (advPays.length) sections.push(`<details class="ra-lh" data-lh="advance"><summary><b>Advance / on account</b><small>not linked to an invoice</small><span class="spacer"></span><b>AED ${money(L.onAccount)}</b></summary><div class="ra-lbody">${sub('Payments', advPays.map(payRow).join(''))}</div></details>`);
  return `<div class="money-grid ra-money"><div class="money"><small>Total charged (incl. VAT)</small><b>${PCRAed.amt(money(L.total))}</b></div><div class="money ok"><small>Received</small><b>${PCRAed.amt(money(L.paid))}</b></div>${L.direct ? `<div class="money"><small>Paid directly to departments</small><b>${PCRAed.amt(money(L.direct))}</b><small class="ra-cc-sub">not received by PRS</small></div>` : ''}
      <div class="money ${L.balance > 0.005 ? 'hl' : 'ok'}"><small>${L.balance < -0.005 ? 'Overpaid' : 'Balance'}</small><b>AED ${money(Math.abs(L.balance))}</b></div>${kind === 'agreement' ? `<div class="money ra-cc-card" data-tab="deposit" role="button" tabindex="0" title="Deposit tab: receive, refund, move"><small>Deposit held</small><b>${PCRAed.amt(money(L.deposit))}</b><small class="ra-cc-sub">Deposit tab ›</small></div>` : `<div class="money"><small>Deposit held</small><b>${PCRAed.amt(money(L.deposit))}</b></div>`}
      ${x.customer_id ? `<div class="money ra-cc-card" data-lg="credit" data-credit-cust="${x.customer_id}" role="button" tabindex="0" title="Customer credit: use it on an invoice, add it, history"><small>Customer credit</small><b data-cc-amt>…</b><small class="ra-cc-sub" data-cc-sub></small></div>` : ''}</div>
    ${kind === 'agreement' && L.balance < -0.005 && canPay ? `<div class="ra-warnbox ra-overpaid">${icon('info')}<span>${PCRAed.amt(`<b>${money(-L.balance)}</b>`)} was paid in excess on this rental.</span><button class="btn btn-xs btn-primary" data-lg="overcredit">Move to customer credit</button></div>` : ''}
    <div class="ra-ledger-bar">${canPay ? `<button class="btn btn-sm btn-primary" data-lg="receive">${icon('cash')}Receive payment</button>` : ''}${edit && x.status !== 'cancelled' ? `<button class="btn btn-sm" data-lg="charge">${icon('plus')}Create invoice</button>` : ''}${edit && freeEditable(x, kind) ? `<button class="btn btn-sm" data-lg="free">${icon('calendar')}Free days${Number(x.free_days) ? ` · ${x.free_days}` : ''}</button>` : ''}
      ${kind === 'agreement' ? `<button class="btn btn-sm" data-lg="settle">${icon('print')}Statement</button>` : ''}<button class="btn btn-sm" data-lg="message">${icon('mail')}E-mail / WhatsApp</button>${kind === 'agreement' && canPay ? `<button class="btn btn-sm" data-lg="link">${icon('link')}Payment link</button>` : ''}
      <span class="spacer"></span>${dlMenu(x, kind)}<label class="ra-chk"><input type="checkbox" data-lgdel ${showDel ? 'checked' : ''}>Show deleted</label></div>
    <div class="ra-ledger">${sections.join('')}</div>
    <p class="muted ra-note">Open a category to see its invoices and payments. Every change (edit, reversal, deletion) needs a reason and is kept with the old values; deleted items are hidden, not erased.</p>`;
}
// Tolls, Parking & Fines tab: "Select all not paid"
document.addEventListener('change', e => { const k = e.target.dataset && e.target.dataset.trall; if (k) $$(`[data-trsel="${k}"]:not(:disabled)`).forEach(c => { c.checked = e.target.checked; }); });
// ---- security deposit ⇄ deposit waiver after finalising (SQL_033) ----
const hasWaiver = x => (x.extras || []).some(e => /w(?:ai|ie|ia)ver/i.test(e.label || '') && Number(e.amount) > 0)
  || (x.invoices || []).filter(i => i.status === 'issued').reduce((t, i) => t + (i.lines || []).filter(l => /w(?:ai|ie|ia)ver/i.test(l.label || '')).reduce((u, l) => u + Number(l.amount || 0), 0), 0) > 0.005;
async function depositModeDialog(a) {
  const toWaiver = !hasWaiver(a), L = ledgerOf(a, 'agreement');
  const v = await ask(toWaiver ? `Change to deposit waiver · ${esc(a.agreement_no)}` : `Change back to security deposit · ${esc(a.agreement_no)}`, toWaiver
    ? `<p class="muted" style="margin:0 0 8px">The security deposit of this rental becomes <b>0</b> and a <b>Deposit waiver</b> invoice is made (+ 5% VAT). A new version of the agreement is saved.${L.deposit > 0.005 ? ` <b>${PCRAed.amt(money(L.deposit))}</b> of deposit is held — you choose next what happens to it.` : ''}</p>
      <label class="field"><span>Deposit waiver fee (${PCRAed.SYM}, excl. VAT)</span><input class="input mono" type="number" step="0.01" min="0" name="fee" value="${settings().waiver_fee || ''}"></label>
      <label class="field"><span>Reason *</span><input class="input" name="reason" placeholder="e.g. Customer took the deposit waiver at handover"></label>`
    : `<p class="muted" style="margin:0 0 8px">The deposit waiver is removed: a credit note cancels the waiver invoice(s) and the security deposit is set. A new version of the agreement is saved.</p>
      <label class="field"><span>Security deposit (${PCRAed.SYM})</span><input class="input mono" type="number" step="0.01" min="0" name="deposit" value="${Number((a.vehicle || {}).deposit_amount || 1000)}"></label>
      <label class="field"><span>Reason *</span><input class="input" name="reason"></label>`, toWaiver ? 'Change to waiver' : 'Change to deposit');
  if (!v) return false;
  if (!String(v.reason || '').trim()) { Toast.err('Enter the reason.'); return false; }
  const r = await API.call('ra_agreement_deposit_mode', { p_id: a.id, p_data: toWaiver ? { mode: 'waiver', fee: Number(v.fee), reason: v.reason } : { mode: 'deposit', deposit: Number(v.deposit), reason: v.reason } });
  Toast.ok(toWaiver ? 'Changed to deposit waiver' : 'Changed to security deposit', r.mode_invoice ? `${r.mode_invoice.invoice_no} · AED ${money(r.mode_invoice.total)}` : '');
  // a deposit already received: refund it, use it for what is open, or keep it for the next rental
  if (toWaiver && L.deposit > 0.005) {
    const fresh = await API.call('ra_get', { p_kind: 'agreement', p_id: a.id }), L2 = ledgerOf(fresh, 'agreement');
    const c = await ask('The deposit already received', `<p class="muted" style="margin:0 0 8px">${PCRAed.amt(`<b>${money(L2.deposit)}</b>`)} was received as security deposit. With the waiver it is no longer needed.</p>
      <label class="field"><span>What happens to it?</span><select class="select" name="what">${L2.balance > 0.005 ? `<option value="apply">Use it to pay what is open on this rental (AED ${money(L2.balance)})</option>` : ''}<option value="refund">Refund it to the customer</option><option value="keep">Keep it on the customer account (next rental)</option><option value="later">Decide later (stays held)</option></select></label>`, 'Continue');
    if (c && c.what === 'apply') await depositApply(fresh, L2);
    if (c && c.what === 'refund') await depositRefund(fresh, L2);
    if (c && c.what === 'keep') await creditKeepDeposit(fresh, L2, { silent: true });
  }
  return true;
}
async function cyLinkDialog(a) {
  const v = await ask(`Same contract in Caryaati · ${esc(a.agreement_no)}`, `<p class="muted" style="margin:0 0 8px">While contracts are made in both PRS and Caryaati, the Deposit Waiver section shows each rental once. It finds the Caryaati contract by plate and date; enter the number here when it does not (or leave empty to remove the link).</p>
    <label class="field"><span>Caryaati contract no.</span><input class="input mono" name="cy" inputmode="numeric" value="${a.cy_contract_no || ''}" placeholder="e.g. 19523"></label>`, 'Save');
  if (!v) return false;
  const n = String(v.cy || '').replace(/\D/g, '');
  const r = await API.call('ra_agreement_cy_link', { p_id: a.id, p_cy: n ? Number(n) : null });
  Toast.ok(r.cy_contract_no ? `Linked to Caryaati ${r.cy_contract_no}` : 'Link removed', r.cy_match && !r.cy_contract_no ? `Found by plate and date: ${r.cy_match}` : ''); return true;
}
// ---- customer credit (SQL_032): one balance per customer, usable on any invoice; deposit kept on file for the next rental ----
const CC = { cache: new Map() };
const ccGet = (cust, fresh) => { cust = String(cust); const c = CC.cache.get(cust); if (!fresh && c && Date.now() - c.at < 15000) return c.p;
  const p = API.call('ra_credit_summary', { p_customer: Number(cust) }); CC.cache.set(cust, { at: Date.now(), p }); p.catch(() => CC.cache.delete(cust)); return p; };
const ccFill = async el => {
  el.dataset.ccDone = '1';
  try { const c = await ccGet(el.dataset.creditCust); const amt = $('[data-cc-amt]', el), sub = $('[data-cc-sub]', el);
    if (amt) PCRAed.put(amt, 'AED ' + money(c.credit)); el.classList.toggle('ok', Number(c.credit) > 0.005);
    if (sub) PCRAed.put(sub, Number(c.deposit) > 0.005 ? `deposit on file AED ${money(c.deposit)}` : 'open ›'); }
  catch (e) { const amt = $('[data-cc-amt]', el); if (amt) amt.textContent = '—'; const sub = $('[data-cc-sub]', el); if (sub) sub.textContent = /function|schema/i.test(e.message) ? 'run SQL_032' : ''; }
};
new MutationObserver(() => $$('[data-credit-cust]:not([data-cc-done])').forEach(ccFill)).observe(document.documentElement, { childList: true, subtree: true });
const CC_SRC = { manual: 'Added by hand', payout: 'Paid out / taken off', early_return: 'Unused days (early return)', overpayment: 'Paid in excess', applied: 'Used to pay',
  deposit_kept: 'Deposit kept for the next rental', deposit_used: 'Deposit moved to a new rental', deposit_back: 'Deposit back on file' };
async function creditDialog(x, kind, reload) {
  const cust = x.customer_id, c = await ccGet(cust, true), L = ledgerOf(x, kind);
  const canPay = can('ra.payments', 'add') && x.status !== 'cancelled' && (kind === 'agreement' || ['pending', 'confirmed'].includes(x.status)), canEdit = can('ra.payments', 'edit');
  const ref = e => [e.agreement_no, e.res_no, e.invoice_no, e.receipt_no].filter(Boolean).map(esc).join(' · ');
  const rows = c.entries.map(e => `<tr class="${e.status !== 'posted' ? 'ra-void' : ''}"><td>${when(e.created_at)}<small>${esc(e.created_by || '')}</small></td><td>${e.kind === 'deposit' ? '<span class="chip sm t-indigo plain">deposit</span> ' : ''}${esc(CC_SRC[e.source] || e.source)}<small>${ref(e)}${e.note ? ' · ' + esc(e.note) : ''}${e.status === 'reversed' ? ' · REVERSED: ' + esc(e.reverse_reason || '') : ''}</small></td>
    <td class="r"><b class="${Number(e.amount) < 0 ? 'ra-due' : 'ra-okc'}">AED ${Number(e.amount) > 0 ? '+' : ''}${money(e.amount)}</b></td><td class="r">${e.status === 'posted' && canEdit ? `<button class="btn btn-xs ghost" data-ccrev="${e.id}">Reverse</button>` : ''}</td></tr>`).join('');
  const acts = [
    canPay && Number(c.credit) > 0.005 && L.balance > 0.005 && `<button class="btn btn-sm btn-primary" data-cc="use">${icon('cash')}Use credit on this ${kind === 'agreement' ? 'rental' : 'reservation'}</button>`,
    canPay && kind === 'agreement' && L.balance < -0.005 && `<button class="btn btn-sm btn-primary" data-cc="over"><span>Move ${PCRAed.amt(money(-L.balance))} paid in excess to credit</span></button>`,
    canPay && kind === 'agreement' && L.deposit > 0.005 && `<button class="btn btn-sm" data-cc="keep"><span>Keep deposit (${PCRAed.amt(money(L.deposit))}) for the next rental</span></button>`,
    canEdit && `<button class="btn btn-sm" data-cc="add">${icon('plus')}Add credit</button>`,
    canEdit && (Number(c.credit) > 0.005 || Number(c.deposit) > 0.005) && `<button class="btn btn-sm" data-cc="out">Pay out / take off</button>`].filter(Boolean).join('');
  Modal.open({ title: `Customer credit · ${esc((x.customer || {}).name || '')}`, sub: 'One balance per customer — usable on any invoice, in full or in part', size: 'wide',
    body: `<div class="money-grid ra-money"><div class="money ${Number(c.credit) > 0.005 ? 'ok' : ''}"><small>Credit available</small><b>AED ${money(c.credit)}</b></div><div class="money"><small>Deposit on file (for the next rental)</small><b>${PCRAed.amt(money(c.deposit))}</b></div><div class="money ${L.balance > 0.005 ? 'hl' : ''}"><small>Open on this ${kind === 'agreement' ? 'rental' : 'reservation'}</small><b>AED ${money(L.balance)}</b></div></div>
      <div class="ra-ledger-bar" style="margin:12px 0">${acts || '<small class="muted">Nothing to do here.</small>'}</div>
      <p class="muted" style="margin:0 0 8px;font-size:12px">A deposit on file moves automatically to the customer's next reservation (up to its agreed deposit) and comes back on file if that reservation is cancelled.</p>
      <table class="ra-lt"><thead><tr><th>Date</th><th>Movement</th><th class="r">${PCRAed.SYM}</th><th></th></tr></thead><tbody>${rows || '<tr><td colspan="4" class="muted">No movements yet.</td></tr>'}</tbody></table>`,
    foot: '<button class="btn" data-close>Close</button>',
    onOpen: m => m.addEventListener('click', async e => {
      const b = e.target.closest('[data-cc],[data-ccrev]'); if (!b) return;
      try {
        let done = false;
        Modal.close();
        if (b.dataset.cc === 'use') done = await creditUse(x, kind, null);
        if (b.dataset.cc === 'over') done = await creditFromOver(x, L);
        if (b.dataset.cc === 'keep') done = await creditKeepDeposit(x, L);
        if (b.dataset.cc === 'add' || b.dataset.cc === 'out') done = await creditManual(x, c, b.dataset.cc === 'out');
        if (b.dataset.ccrev) { const v = await ask('Reverse credit movement', '<p class="muted" style="margin:0 0 8px">The movement stays in the history, struck through. Payments made with it are reversed too.</p><label class="field"><span>Reason *</span><input class="input" name="reason"></label>', 'Reverse');
          if (v) { await API.call('ra_credit_reverse', { p_entry: Number(b.dataset.ccrev), p_reason: v.reason }); Toast.ok('Reversed'); done = true; } }
        if (done) { CC.cache.delete(String(cust)); reload(); }
      } catch (err) { Toast.err(err.message); }
    }) });
}
async function creditUse(x, kind, invId) {
  const c = await ccGet(x.customer_id, true), L = ledgerOf(x, kind), avail = Number(c.credit);
  if (avail <= 0.005) { Toast.warn('No customer credit', 'Add credit first, or move an amount paid in excess to the credit.'); return false; }
  const open = L.invs.filter(i => i.status === 'issued').map(i => ({ i, bal: r2(Number(i.total) - L.paidInv(i.id)) })).filter(o => o.bal > 0.005);
  if (!open.length && L.balance <= 0.005) { Toast.warn('Nothing is open', 'All invoices are paid.'); return false; }
  const first = open.find(o => o.i.id === invId) || open[0];
  const v = await ask('Pay with customer credit', `<p class="muted" style="margin:0 0 8px">Credit available: <b>${PCRAed.amt(money(avail))}</b></p>
    <label class="field"><span>Pay</span><select class="select" name="inv">${open.map(o => `<option value="${o.i.id}" data-bal="${o.bal}" ${o === first ? 'selected' : ''}>${esc(o.i.invoice_no)} · open AED ${money(o.bal)}</option>`).join('')}${L.balance > 0.005 ? `<option value="" data-bal="${L.balance}" ${!first ? 'selected' : ''}>Open balance on account · AED ${money(L.balance)}</option>` : ''}</select></label>
    <label class="field"><span>Amount (${PCRAed.SYM}) — full or part</span><input class="input mono" type="number" step="0.01" min="0" name="amount" value="${Math.min(avail, first ? first.bal : L.balance).toFixed(2)}"></label>
    <label class="field"><span>Note</span><input class="input" name="note" placeholder="optional"></label>`, 'Pay with credit');
  if (!v) return false;
  const amt = r2(v.amount); if (!(amt > 0)) { Toast.err('Enter the amount.'); return false; }
  const r = await API.call('ra_credit_apply', { p_kind: kind, p_id: x.id, p_data: { amount: amt, invoice_id: v.inv ? Number(v.inv) : null, note: v.note || '', idem_key: uid() } });
  CC.cache.delete(String(x.customer_id));
  Toast.ok(`AED ${money(amt)} paid from the customer credit`, `Receipt ${r.payment.receipt_no}`); return true;
}
async function creditFromOver(x, L, opts = {}) {
  const over = r2(-L.balance); if (over <= 0.005) { Toast.warn('Nothing was paid in excess.'); return false; }
  let amt = over, note = opts.note || '';
  if (!opts.silent) {
    const v = await ask('Move to customer credit', `<p class="muted" style="margin:0 0 8px">${PCRAed.amt(`<b>${money(over)}</b>`)} was paid in excess on ${esc(x.agreement_no)}. The amount leaves this rental and becomes customer credit, usable on any invoice or the next rental.</p>
      <label class="field"><span>Amount (${PCRAed.SYM})</span><input class="input mono" type="number" step="0.01" name="amount" value="${over.toFixed(2)}"></label><label class="field"><span>Note</span><input class="input" name="note" placeholder="optional"></label>`, 'Move to credit');
    if (!v) return false; amt = r2(v.amount); note = v.note || '';
  }
  const r = await API.call('ra_credit_from_overpayment', { p_id: x.id, p_data: { amount: Math.abs(amt - over) < 0.03 ? null : amt, note, source: opts.source || 'overpayment', idem_key: uid() } });
  amt = Number(r.amount);
  CC.cache.delete(String(x.customer_id));
  Toast.ok(`AED ${money(amt)} moved to the customer credit`); return true;
}
async function creditKeepDeposit(x, L, opts = {}) {
  if (L.deposit <= 0.005) { Toast.warn('No deposit is held.'); return false; }
  let amt = L.deposit;
  if (!opts.silent) {
    const v = await ask('Keep the deposit for the next rental', `<p class="muted" style="margin:0 0 8px">${PCRAed.amt(`<b>${money(L.deposit)}</b>`)} is held on ${esc(x.agreement_no)}. It is kept on the customer account and moves automatically to the customer's next reservation. It can still be paid out later from the customer credit.</p>
      <label class="field"><span>Amount (${PCRAed.SYM})</span><input class="input mono" type="number" step="0.01" name="amount" value="${L.deposit.toFixed(2)}"></label>`, 'Keep deposit');
    if (!v) return false; amt = r2(v.amount);
  }
  await API.call('ra_credit_deposit_keep', { p_id: x.id, p_data: { amount: amt, idem_key: uid() } });
  CC.cache.delete(String(x.customer_id));
  Toast.ok(`Deposit AED ${money(amt)} kept for the next rental`); return true;
}
async function creditManual(x, c, out) {
  const v = await ask(out ? 'Pay out / take off credit' : 'Add customer credit', `<div class="ra-grid2"><label class="field"><span>Type</span><select class="select" name="kind"><option value="credit">Credit (usable on invoices)</option><option value="deposit">Deposit on file</option></select></label>
    <label class="field"><span>Amount (${PCRAed.SYM})</span><input class="input mono" type="number" step="0.01" min="0" name="amount"></label></div>
    ${out ? `<p class="muted" style="margin:0 0 8px">Available: credit ${PCRAed.amt(money(c.credit))} · deposit on file ${PCRAed.amt(money(c.deposit))}. Record how it was paid out in the reason.</p>` : ''}
    <label class="field"><span>Reason *</span><input class="input" name="note" placeholder="${out ? 'e.g. Refunded by bank transfer, ref. …' : 'e.g. Goodwill for the breakdown on 05/12'}"></label>`, out ? 'Pay out' : 'Add credit');
  if (!v) return false;
  const amt = r2(v.amount); if (!(amt > 0)) { Toast.err('Enter the amount.'); return false; }
  if (!String(v.note || '').trim()) { Toast.err('Enter the reason.'); return false; }
  await API.call('ra_credit_add', { p_customer: Number(x.customer_id), p_data: { kind: v.kind, amount: out ? -amt : amt, note: v.note, agreement_id: x.agreement_no && x.open_at && x.status !== 'pending' && x.status !== 'confirmed' ? x.id : null, idem_key: uid() } });
  CC.cache.delete(String(x.customer_id));
  Toast.ok(out ? `AED ${money(amt)} taken off` : `AED ${money(amt)} added to the customer credit`); return true;
}
// ---- security deposit: refund to the customer, or deduct what is still open on the rental ----
const depDays = d => Math.round((Date.parse(d) - Date.parse(today())) / 864e5);
const depWhen = d => { const n = depDays(d); return n > 0 ? `in ${n} day${n === 1 ? '' : 's'}` : n === 0 ? 'today' : `${-n} day${n === -1 ? '' : 's'} ago`; };
async function depositRefund(x, L) {
  const soon = x.status === 'closed' && x.deposit_due && depDays(x.deposit_due) > 0 ? x.deposit_due : null;   // v124
  const v = await ask(`Refund deposit · ${esc(x.agreement_no)}`, `<p class="muted" style="margin:0 0 8px">Held: <b>${PCRAed.amt(money(L.deposit))}</b>${L.balance > 0.005 ? ` · <span class="ra-due">${PCRAed.amt(money(L.balance))} is still open on the rental — deduct it first?</span>` : ''}</p>
    ${soon ? `<div class="ra-warnbox" style="margin:0 0 8px">${icon('clock')}<span>The refund is due <b>${dmy(soon)}</b> (${depWhen(soon)}): Salik and fines can still arrive until then. Enter the reason to refund it now.</span></div>` : ''}
    <div class="ra-grid2"><label class="field"><span>Amount to refund (${PCRAed.SYM})</span><input class="input" type="number" step="0.01" name="amount" value="${Math.max(r2(L.deposit - Math.max(L.balance, 0)), 0).toFixed(2)}"></label><label class="field"><span>Date</span><input class="input" type="date" name="paid_at" value="${today()}"></label>
      <label class="field"><span>Refunded by</span><select class="select" name="method"><option value="card">Card (reversed to the card)</option><option value="bank">Bank transfer</option><option value="cash">Cash</option><option value="link">Payment gateway</option><option value="other">Other</option></select></label>
      <label class="field"><span>Card last 4 digits (card refunds)</span><input class="input mono" name="card_last4" maxlength="4" inputmode="numeric"></label></div>
    <label class="field"><span>Reference (transfer / refund ref.)</span><input class="input" name="reference"></label><label class="field"><span>Reason / note${soon ? ' *' : ''}</span><input class="input" name="note" placeholder="${soon ? 'Why it is refunded before the refund day' : 'e.g. Deposit refund 30 days after return'}"></label>`, 'Post refund');
  if (!v) return false;
  if (soon && !String(v.note || '').trim()) { Toast.err('Enter the reason.', `The refund day is ${dmy(soon)}.`); return false; }
  const amt = r2(v.amount); if (!(amt > 0)) { Toast.err('Enter the amount.'); return false; }
  if (amt > L.deposit + 0.005) { Toast.err(`Only AED ${money(L.deposit)} is held.`); return false; }
  if (v.card_last4 && !/^\d{4}$/.test(v.card_last4)) { Toast.err('Enter only the last 4 digits of the card.'); return false; }
  if (L.balance > 0.005 && !(await Modal.confirm('Balance still open', `AED ${money(L.balance)} is still open on this rental. Refund the deposit anyway?`, 'Refund anyway'))) return false;
  const r = await API.call('ra_receipt_post', { p_kind: 'agreement', p_id: x.id, p_data: { idem_key: uid(), paid_at: v.paid_at, method: v.method, card_last4: v.card_last4 || '', reference: v.reference, note: v.note || 'Deposit refund', items: [{ kind: 'deposit_refund', amount: amt }] } });
  Toast.ok(`Deposit refund posted · ${r.receipt.receipt_no}`, `AED ${money(amt)}`); return true;
}
async function depositApply(x, L) {
  const rows = [];
  L.invs.filter(i => i.status === 'issued').forEach(i => { const bal = r2(Number(i.total) - L.paidInv(i.id)); if (bal > 0.005) rows.push({ kind: 'rent', invoice_id: i.id, renewal_id: i.renewal_id || null, head: i.invoice_no, desc: [...new Set((D().freeLines ? D().freeLines(i) : i.lines || []).map(l => l.label))].join(', '), bal }); });
  L.items.forEach(r => { const bal = r2(r.net - r.paid); if (bal > 0.005 && !r.outside) rows.push({ kind: r.ik, item_id: r.item.id, head: r.ik === 'fine' ? 'Traffic fine' : 'Salik', desc: `${r.label} · ${r.detail}`, bal }); });
  if (!rows.length) { Toast.warn('Nothing is open on this rental.'); return false; }
  let left = Math.min(L.deposit, Math.max(L.balance, 0)); const pre = rows.map(r => { const v = r2(Math.min(r.bal, Math.max(left, 0))); left = r2(left - v); return v; });
  return new Promise(resolve => {
    let done = false;
    Modal.open({ title: `Deduct from the deposit · ${esc(x.agreement_no)}`, sub: `Held AED ${money(L.deposit)} · the deposit goes down and these items are paid (one receipt "From the security deposit")`, size: 'wide',
      body: `${L.onAccount > 0.005 ? `<p class="muted" style="margin:0 0 8px">${PCRAed.amt(money(L.onAccount))} was paid on account (not linked to an invoice) — the suggested amounts already take it into account.</p>` : ''}<table class="ra-rt"><thead><tr><th>Item</th><th>Description</th><th class="r">Open</th><th class="r">Deduct</th></tr></thead><tbody>${rows.map((r, i) => `<tr><td><b>${esc(r.head)}</b></td><td><small>${esc(r.desc)}</small></td><td class="r">AED ${money(r.bal)}</td><td class="r"><input class="input input-sm mono" type="number" step="0.01" min="0" max="${r.bal}" data-da="${i}" value="${pre[i] ? pre[i].toFixed(2) : ''}"></td></tr>`).join('')}</tbody>
        <tfoot><tr><td colspan="3" class="r">Total deducted</td><td class="r"><b data-dt></b></td></tr><tr><td colspan="3" class="r">Deposit left to refund</td><td class="r"><b data-dl></b></td></tr></tfoot></table>
        <label class="field"><span>Reason *</span><input class="input" name="reason" placeholder="e.g. Unpaid Salik and extra day at return"></label>`,
      foot: '<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="daOk">Deduct</button>',
      onOpen: m => {
        const sum = () => { const t = rows.reduce((s2, r, i) => s2 + Number($(`[data-da="${i}"]`, m).value || 0), 0); PCRAed.put($('[data-dt]', m), 'AED ' + money(t)); PCRAed.put($('[data-dl]', m), 'AED ' + money(L.deposit - t)); $('[data-dl]', m).classList.toggle('ra-due', L.deposit - t < -0.005); return t; };
        $('.ra-rt', m).addEventListener('input', sum); sum();
        $('#daOk', m).onclick = async () => {
          const items = []; let bad = '';
          rows.forEach((r, i) => { const v = r2($(`[data-da="${i}"]`, m).value || 0); if (v <= 0) return; if (v > r.bal + 0.005) bad = `${r.head}: more than open (AED ${money(r.bal)}).`; const it = { kind: r.kind, amount: v }; if (r.invoice_id) it.invoice_id = r.invoice_id; if (r.renewal_id) it.renewal_id = r.renewal_id; if (r.item_id) it.item_id = r.item_id; items.push(it); });
          if (bad) return Toast.err(bad); if (!items.length) return Toast.err('Enter the amounts to deduct.');
          if (sum() > L.deposit + 0.005) return Toast.err(`Only AED ${money(L.deposit)} is held.`);
          const reason = m.querySelector('[name=reason]').value.trim(); if (!reason) return Toast.err('Enter the reason.');
          try { const r = await API.call('ra_deposit_apply', { p_id: x.id, p_items: items, p_reason: reason }); Toast.ok(`AED ${money(r.amount)} deducted from the deposit`, `Receipt ${r.receipt.receipt_no}`); done = true; Modal.close(); resolve(true); } catch (e) { Toast.err(e.message); }
        };
      } });
    const wrap = $('#modalWrap'); const obs = new MutationObserver(() => { if (wrap.hidden) { obs.disconnect(); if (!done) resolve(false); } }); obs.observe(wrap, { attributes: true, attributeFilter: ['hidden'] });
  });
}
// receive one or more payments in one go (one receipt)
// Receive payment: tick what is paid (whole groups at once: all invoices, all Salik trips, all fines), then how it was
// paid — one method by default, or split over several (e.g. half card, half cash): one receipt per method, posted together.
const PAY_METHODS = [['card', 'Card (POS)'], ['cash', 'Cash'], ['bank', 'Bank transfer'], ['link', 'Payment link (paid)'], ['other', 'Other']];
async function receiveDialog(x, kind, after, opts = {}) {
  const L = ledgerOf(x, kind), me = (S.me && (S.me.full_name || S.me.username)) || '';
  const rows = [], depOnly = opts.mode === 'deposit';
  // v108: what is still open on the customer's EARLIER rentals — paid on those rentals, on this same receipt
  const prev = x.customer_id && x.status !== 'cancelled' ? await prevRentals(x.customer_id, kind === 'agreement' ? x.id : (x.agreement_id || null), !depOnly).catch(() => null) : null;
  // v110: one line per PART of each open invoice (rent, deposit waiver, CDW, delivery …) — each with its own amount and
  // method; the balance of a part is its share of what is still open on the invoice
  if (!depOnly) L.invs.filter(i => i.status === 'issued').forEach(i => {
    const bal = r2(Number(i.total) - L.paidInv(i.id)); if (bal <= 0.005) return;
    const per = `${i.period_from ? `${dmy(i.period_from)} – ${dmy(i.period_to)}` : ''}`;
    const base = { g: 'inv', kind: 'rent', invoice_id: i.id, renewal_id: (x.pending_renewal && x.pending_renewal.id === i.renewal_id) ? i.renewal_id : null, doc: i.invoice_no };   // v104: a confirmed renewal is paid as a normal invoice
    const ls = (D().freeLines ? D().freeLines(i) : i.lines || []).filter(l => Math.abs(Number(l.amount || 0)) > 0.005);
    const parts = new Map();
    ls.forEach(l => { const h = headName(lineHead(l, i)); const p = parts.get(h) || { head: h, gross: 0, labels: [] }; const a = Number(l.amount || 0);
      p.gross += a + (l.vat === false || !Number(i.vat) ? 0 : a * 0.05); if (!p.labels.includes(l.label)) p.labels.push(l.label); parts.set(h, p); });
    let list = [...parts.values()];
    // a part that is only a discount goes with the first part
    const neg = list.filter(p => p.gross <= 0.005); list = list.filter(p => p.gross > 0.005);
    if (list.length && neg.length) neg.forEach(n => { list[0].gross += n.gross; list[0].labels.push(...n.labels); });
    const tot = Number(i.total);
    if (tot <= 0 || list.length <= 1) {
      rows.push({ ...base, head: tot < 0 ? 'Credit note' : (list[0] && list[0].head) || 'Invoice', note: list[0] ? list[0].head : '', desc: [per, ls.map(l => l.label).slice(0, 2).join(', ')].filter(Boolean).join(' · '), bal });
      return;
    }
    const g = list.reduce((t, p) => t + p.gross, 0), f = bal / g; let left = bal;
    list.forEach((p, k) => { const b = k === list.length - 1 ? r2(left) : r2(p.gross * f); left = r2(left - b);
      if (b > 0.005) rows.push({ ...base, head: p.head, note: p.head, desc: [per, p.labels.slice(0, 2).join(', ')].filter(Boolean).join(' · '), bal: b, part: true }); });
  });
  if (!depOnly) L.items.forEach(r => { const bal = r2(r.net - r.paid); if (bal > 0.005 && !r.outside) rows.push({ g: r.ik === 'fine' ? 'fine' : svcOfRef(r.item.ref), kind: r.ik, item_id: r.item.id, head: r.ik === 'fine' ? 'Traffic fine' : SVC_WORD[svcOfRef(r.item.ref)], desc: `${r.label} · ${r.detail}`, doc: r.item.ref || '', bal,
      at: r.item.at || '', place: r.ik === 'fine' ? (r.item.offense || r.label) : (r.item.gate || r.label) }); });
  (!depOnly && prev ? prev.rentals : []).filter(o => Number(o.balance) > 0.005).forEach(o => {
    (o.invoices || []).forEach(i => rows.push({ g: 'old', obk: `inv:${i.id}`, kind: 'rent', invoice_id: i.id, agreement_id: o.id, head: `${o.agreement_no} · ${i.kind === 'closing' ? 'Closing invoice' : i.kind === 'renewal' ? 'Renewal invoice' : 'Invoice'}`, note: `Old balance ${o.agreement_no}`,
      desc: `${i.period_from ? `${dmy(i.period_from)} – ${dmy(i.period_to)} · ` : ''}${i.labels || ''}`, doc: i.invoice_no, bal: r2(i.balance) }));
    (o.items || []).forEach(t => rows.push({ g: 'old', obk: t.kind === 'fine' ? `fine:${t.id}` : `${t.svc}:${o.id}`, kind: t.kind, item_id: t.id, agreement_id: o.id, head: `${o.agreement_no} · ${t.kind === 'fine' ? 'Traffic fine' : SVC_WORD[t.svc] || 'Salik'}`,
      desc: `${dmyhm(t.at)}${t.place ? ' · ' + t.place : ''}`, doc: t.ref || '', bal: r2(t.balance) }));
  });
  // v110: deposit & credit — at the bottom, behind a switch (off by default)
  const dueDep = Math.max(r2(Number(x.deposit || 0) - L.deposit), 0);
  rows.push({ g: 'dep', kind: 'deposit', head: 'Security deposit', desc: `Agreed AED ${money(x.deposit || 0)} · held AED ${money(L.deposit)}`, doc: '', bal: dueDep > 0.005 ? dueDep : null, open: true });
  if (!depOnly) rows.push({ g: 'dep', kind: 'advance', head: 'Credit / advance on account', desc: 'Kept on account — not for a specific invoice yet', doc: '', bal: null, open: true });
  const GROUPS = [['inv', 'Invoices'], ['salik', 'Salik trips'], ['parking', 'Parking'], ['darb', 'DARB trips (Abu Dhabi)'], ['fine', 'Traffic fines'],
    ['old', `Old balance — earlier rentals${prev && prev.due ? ` (AED ${money(prev.due.total)})` : ''}`]];
  const ITEM_GROUPS = ['salik', 'parking', 'darb', 'fine'];
  const held = r2(L.deposit), credit = r2(Number((prev && prev.credit) || 0));
  // ---- payment methods: one at the top for every line; a line can have its own (click its method) ----
  const METHODS = PAY_METHODS.concat([['deposit', 'Adjust from deposit'], ['credit', 'Adjust from credit']]);
  const top = { method: 'card', card_network: CARD_NETS[0], card_last4: '', reference: '', gateway_ref: '', link_ref: '', received_by: me };
  const own = {};   // row index (or "g:<group>" for Salik / parking / DARB / fines) → its own method
  const keyOf = i => (ITEM_GROUPS.includes(rows[i].g) ? 'g:' + rows[i].g : String(i));
  const mOf = i => own[keyOf(i)] || top;
  const FIELDS = { card: ['card_network', 'card_last4', 'reference'], link: ['card_network', 'card_last4', 'reference', 'gateway_ref', 'link_ref'], cash: ['received_by', 'reference'], bank: ['reference'], other: ['reference'], deposit: [], credit: [] };
  // v115: what each method must have before the payment can be posted
  const NEED = PAY_NEED;
  const missingOf = p => (NEED[p.method] || []).filter(([k]) => k === 'card_last4' ? !/^\d{4}$/.test(String(p[k] || '').trim()) : !String(p[k] ?? (k === 'received_by' ? me : '')).trim());
  const sig = p => JSON.stringify([p.method, ...(FIELDS[p.method] || []).map(k => String(p[k] || '').trim())]);
  const short = p => p.method === 'card' ? `Card${p.card_last4 ? ' ****' + p.card_last4 : ''}` : p.method === 'link' ? `Link${p.card_last4 ? ' ****' + p.card_last4 : ''}` : p.method === 'deposit' ? 'From deposit' : p.method === 'credit' ? 'From credit'
    : ({ cash: 'Cash', bank: 'Bank transfer', other: 'Other' })[p.method] || p.method;
  const longTxt = p => [((METHODS.find(z => z[0] === p.method) || [])[1] || p.method), p.method === 'card' || p.method === 'link' ? [p.card_network, p.card_last4 && '****' + p.card_last4].filter(Boolean).join(' ') : '',
    (p.method === 'card' || p.method === 'link') && p.reference ? `auth ${p.reference}` : '', p.method === 'link' && p.gateway_ref ? `ref ${p.gateway_ref}` : '', ['cash', 'bank', 'other'].includes(p.method) && p.reference ? p.reference : '',
    p.method === 'cash' && p.received_by ? `by ${p.received_by}` : '', p.method === 'deposit' ? `held AED ${money(held)}` : '', p.method === 'credit' ? `available AED ${money(credit)}` : ''].filter(Boolean).join(' · ');
  const postKeys = { sig: '', keys: [] };
  const transient = e => /timeout|canceling statement|reach the database|Failed to fetch|NetworkError|network|503|502|504/i.test(String(e && e.message || e));
  const call = async (fn, args) => {
    for (let k = 0; ; k += 1) {
      try { return await API.call(fn, args); }
      catch (e) { if (k < 2 && transient(e)) { await new Promise(res => setTimeout(res, 900 * (k + 1))); continue; } throw e; }
    }
  };
  const rowHtml = (r, i) => `<tr data-row="${i}"><td class="cb">${r.bal != null || r.open ? `<input type="checkbox" data-rc="${i}">` : ''}</td><td><b>${esc(r.head)}</b></td><td><small>${esc(r.desc)}</small></td><td class="mono">${esc(r.doc)}</td><td class="r">${r.bal != null ? 'AED ' + money(r.bal) : '—'}</td>
      <td class="r"><input class="input input-sm mono" type="number" step="0.01" min="0" ${r.bal != null ? `max="${r.bal}"` : ''} data-ra="${i}" placeholder="0.00"></td>
      <td><button type="button" class="ra-mchip" data-lm="${i}" title="How this line is paid — click to change"></button></td><td class="r" data-rf="${i}">${r.bal != null ? 'AED ' + money(r.bal) : '—'}</td></tr>`;
  return new Promise(resolve => {
    let done = false;
    Modal.open({ title: `${depOnly ? 'Receive deposit' : 'Receive payment'} · ${esc(x.agreement_no || x.contract_no || x.res_no)}`, sub: `${esc(x.customer.name)} · ${depOnly ? 'the security deposit taken from the customer' : 'enter what is received on each line — the method applies to every line, a line can have its own'}`, size: 'wide',
      body: `<div class="ra-form ra-payf">
        <div class="ra-pay-top"><label class="field"><span>Date</span><input class="input" type="date" name="paid_at" value="${today()}"></label>
          <div class="field ra-pm-field"><span>Payment method</span><button type="button" class="btn ra-pm-btn" data-topm></button></div>
          <label class="field grow"><span>Notes</span><input class="input" name="note" placeholder="optional" value="${opts.handover ? esc(`At handover · ${x.agreement_no}`) : ''}"></label></div>
        <div class="ra-avail">${held > 0.005 ? `<span>${icon('shield')}Deposit held <b>${PCRAed.amt(money(held))}</b></span>` : ''}${credit > 0.005 ? `<span>${icon('cash')}Customer credit <b>${PCRAed.amt(money(credit))}</b></span>` : ''}</div>
        <div class="ra-rt-wrap"><table class="ra-rt ra-rt-m"><thead><tr><th class="cb"></th><th>Payment head</th><th>Description</th><th>Invoice / ref.</th><th class="r">Balance</th><th class="r">Amount</th><th>Method</th><th class="r">Final balance</th></tr></thead>
          ${depOnly ? '' : GROUPS.map(([g, label]) => { const gr = rows.map((r, i) => [r, i]).filter(([r]) => r.g === g); if (!gr.length) return ''; const tick = gr.filter(([r]) => r.bal);
            // v103: Salik / parking / DARB / fines — one line per group: "Choose trips", the amount follows the trips chosen
            if (ITEM_GROUPS.includes(g)) return `<tbody data-grp="${g}" class="ra-rt-items"><tr class="ra-rt-g ra-rt-one"><td class="cb"><input type="checkbox" data-gall="${g}" title="All ${esc(label.toLowerCase())}"></td>
                <td><b>${label}</b><small class="muted ra-rt-cnt">${gr.length} open</small></td><td><small data-gsel="${g}" class="muted">None chosen</small></td>
                <td><button type="button" class="btn btn-xs" data-choose="${g}">${icon('check')}Choose ${g === 'fine' ? 'fines' : 'trips'}</button></td>
                <td class="r">AED ${money(gr.reduce((t, [r]) => t + r.bal, 0))}</td><td class="r"><input class="input input-sm mono ra-ro" readonly tabindex="-1" data-gamt="${g}" placeholder="0.00" title="The total of the ${g === 'fine' ? 'fines' : 'trips'} chosen"></td>
                <td><button type="button" class="ra-mchip" data-gm="${g}" title="How these are paid — click to change"></button></td>
                <td class="r" data-gfin="${g}">AED ${money(gr.reduce((t, [r]) => t + r.bal, 0))}</td></tr>
              ${gr.map(([r, i]) => `<tr data-row="${i}" hidden><td class="cb"><input type="checkbox" data-rc="${i}"></td><td></td><td></td><td></td><td></td><td><input type="number" data-ra="${i}" readonly></td><td></td><td data-rf="${i}"></td></tr>`).join('')}</tbody>`;
            return `<tbody data-grp="${g}"><tr class="ra-rt-g"><td class="cb">${tick.length ? `<input type="checkbox" data-gall="${g}" title="Tick all">` : ''}</td><td colspan="4"><b>${label}</b>${tick.length ? ` <small class="muted">${tick.length} open · ${PCRAed.amt(money(tick.reduce((t, [r]) => t + r.bal, 0)))}</small>` : ''}</td><td></td><td></td><td></td></tr>
              ${gr.map(([r, i]) => rowHtml(r, i)).join('')}</tbody>`; }).join('')}
          <tbody data-grp="dep" class="ra-depgrp"><tr class="ra-rt-g ra-dep-sw"><td class="cb"></td><td colspan="7"><label class="ra-switch"><input type="checkbox" data-depsw ${depOnly ? 'checked disabled' : ''}><i></i><b>Deposit &amp; credit</b></label>
              <small class="muted">${depOnly ? 'the security deposit' : 'switch on to take a security deposit or a credit / advance with this payment'}</small></td></tr>
            ${rows.map((r, i) => [r, i]).filter(([r]) => r.g === 'dep').map(([r, i]) => rowHtml(r, i).replace('<tr data-row', `<tr ${depOnly ? '' : 'hidden'} data-dep data-row`)).join('')}</tbody>
          <tfoot><tr><td></td><td colspan="3">${!depOnly && rows.some(r => r.bal && r.g !== 'dep') ? '<button type="button" class="btn btn-xs" data-payall>Pay all balances</button>' : ''}</td><td class="r"><b>AED ${money(rows.filter(r => r.bal && r.g !== 'dep').reduce((s, r) => s + r.bal, 0))}</b></td><td class="r"><b data-rtot>AED 0.00</b></td><td colspan="2"><small data-msum class="muted"></small></td></tr></tfoot></table></div>
        <small class="muted">Each method makes its own receipt. Never enter a full card number or CVV; a payment link counts only once it is paid. “Adjust from deposit / credit” takes the amount from the deposit held / the customer credit.</small></div>`,
      foot: '<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="rcOk">Post &amp; make receipt</button>',
      onOpen: m => {
        const nm = n => m.querySelector(`[name="${n}"]`);
        const amtOf = i => Number(($(`[data-ra="${i}"]`, m) || {}).value || 0);
        const total = () => rows.reduce((t, r, i) => t + amtOf(i), 0);
        const paintMethods = () => {
          $('[data-topm]', m).innerHTML = PCRAed.mark(`${icon(top.method === 'cash' ? 'cash' : top.method === 'deposit' ? 'shield' : 'idcard')}<span>${PCRAed.mark(esc(longTxt(top)))}</span>${icon('chevron')}`);
          rows.forEach((r, i) => { const c = $(`[data-lm="${i}"]`, m); if (!c) return; const p = mOf(i); c.textContent = short(p); c.classList.toggle('own', !!own[keyOf(i)]); c.classList.toggle('adj', p.method === 'deposit' || p.method === 'credit'); });
          ITEM_GROUPS.forEach(g => { const c = $(`[data-gm="${g}"]`, m); if (!c) return; const p = own['g:' + g] || top; c.textContent = short(p); c.classList.toggle('own', !!own['g:' + g]); c.classList.toggle('adj', p.method === 'deposit' || p.method === 'credit'); });
          // what goes on each method
          const by = new Map(); rows.forEach((r, i) => { const v = amtOf(i); if (v <= 0.005) return; const p = mOf(i), k = sig(p); const e = by.get(k) || { p, t: 0 }; e.t = r2(e.t + v); by.set(k, e); });
          $('[data-msum]', m).innerHTML = PCRAed.mark(by.size > 1 ? [...by.values()].map(e => `${esc(short(e.p))} <b>AED ${money(e.t)}</b>`).join(' · ') : '');
        };
        const sum = () => {
          let t = 0; rows.forEach((r, i) => { const v = amtOf(i); t += v; const rf = $(`[data-rf="${i}"]`, m); if (rf && r.bal != null) PCRAed.put(rf, 'AED ' + money(r.bal - v)); const cb = $(`[data-rc="${i}"]`, m); if (cb) cb.checked = v > 0.005; });
          GROUPS.forEach(([g]) => { const ga = $(`[data-gall="${g}"]`, m); if (!ga) return; const cbs = $$(`[data-grp="${g}"] [data-rc]`, m); ga.checked = cbs.length && cbs.every(c => c.checked); ga.indeterminate = !ga.checked && cbs.some(c => c.checked); });
          ITEM_GROUPS.forEach(g => { const amt = $(`[data-gamt="${g}"]`, m); if (!amt) return;
            const its = rows.map((r, i) => [r, i]).filter(([r]) => r.g === g), on = its.filter(([, i]) => amtOf(i) > 0.005);
            const tot = r2(on.reduce((t2, [, i]) => t2 + amtOf(i), 0)), open = r2(its.reduce((t2, [r]) => t2 + r.bal, 0));
            amt.value = tot ? tot.toFixed(2) : ''; PCRAed.put($(`[data-gfin="${g}"]`, m), 'AED ' + money(open - tot));
            $(`[data-gsel="${g}"]`, m).innerHTML = PCRAed.mark(on.length ? `<b>${on.length}</b> of ${its.length} chosen` : 'None chosen'); });
          PCRAed.put($('[data-rtot]', m), 'AED ' + money(t));
          paintMethods();
        };
        const setRow = (i, on) => { const r = rows[i]; const el = $(`[data-ra="${i}"]`, m); if (el) el.value = on && r.bal ? r.bal.toFixed(2) : ''; };
        // ---- the method sheet (over the dialog): method + its details ----
        const methodSheet = (start, title, forLine, warn = '') => new Promise(res => {
          const p = { ...start }; let tried = !!warn;
          const sh = document.createElement('div'); sh.className = 'ra-ch-sheet'; sh.setAttribute('role', 'dialog');
          const req = k => (NEED[p.method] || []).some(([q]) => q === k);
          const field = (k, label, extra = '', ph = '') => `<label class="field ra-mf" data-mfl="${k}"><span>${label}${req(k) ? '<i>*</i>' : ''}</span><input class="input input-sm ${k === 'card_last4' ? 'mono' : ''}" data-mf="${k}" value="${esc(p[k] ?? (k === 'received_by' ? me : ''))}" autocomplete="off" placeholder="${ph}" ${extra}></label>`;
          const mark = () => { const miss = missingOf(p).map(([k]) => k); $$('[data-mfl]', sh).forEach(l => l.classList.toggle('bad', tried && miss.includes(l.dataset.mfl)));
            const w = $('[data-mwarn]', sh); w.hidden = !(tried && miss.length); if (!w.hidden) w.innerHTML = PCRAed.mark(`${icon('alert')}Enter the ${missingOf(p).map(([, l]) => l).join(' and ')} to post this payment.`); return miss; };
          const paint = () => {
            const f = FIELDS[p.method] || [];
            $('[data-mfs]', sh).innerHTML = PCRAed.mark(`${f.includes('card_network') ? `<label class="field ra-mf"><span>Card</span><select class="select input-sm" data-mf="card_network">${CARD_NETS.map(n => `<option ${p.card_network === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>` : ''}
              ${f.includes('card_last4') ? field('card_last4', 'Card ending', 'maxlength="4" inputmode="numeric"', '1234') : ''}
              ${p.method === 'card' ? field('reference', 'Auth code', '', 'POS auth code') : ''}
              ${p.method === 'link' ? field('reference', 'Auth code', '', 'from the payment') + field('gateway_ref', 'Gateway ref.', '', 'optional') + field('link_ref', 'Link ref.', '', 'optional') : ''}
              ${p.method === 'cash' ? field('received_by', 'Received by') + field('reference', 'Voucher / ref.', '', 'optional') : ''}
              ${p.method === 'bank' ? field('reference', 'Transfer reference') : ''}
              ${p.method === 'other' ? field('reference', 'Details') : ''}
              ${p.method === 'deposit' ? `<p class="ra-mnote">${held > 0.005 ? `Paid from the security deposit held — <b>${PCRAed.amt(money(held))}</b> available. The deposit goes down by the amount.` : '<b>No deposit is held on this record.</b>'}</p>` : ''}
              ${p.method === 'credit' ? `<p class="ra-mnote">${credit > 0.005 ? `Paid from the customer credit — <b>${PCRAed.amt(money(credit))}</b> available.` : '<b>The customer has no credit.</b>'}</p>` : ''}`);
            $$('[data-mm]', sh).forEach(b => b.classList.toggle('on', b.dataset.mm === p.method));
            mark();
          };
          sh.innerHTML = PCRAed.mark(`<div class="ra-ch-card ra-m-card"><div class="ra-ch-h"><div><h4>${esc(title)}</h4><small>${forLine ? 'only this line changes' : 'applies to every line that has no method of its own'}</small></div><button type="button" class="icon-btn sm ghost" data-mx title="Back">${icon('x')}</button></div>
            <div class="ra-mgrid">${METHODS.map(([v, l]) => `<button type="button" class="ra-mopt" data-mm="${v}" ${(v === 'deposit' && held <= 0.005) || (v === 'credit' && credit <= 0.005) ? 'disabled title="Nothing available"' : ''}>${icon(({ card: 'idcard', link: 'link', cash: 'cash', bank: 'building', other: 'wallet', deposit: 'shield', credit: 'coins' })[v] || 'wallet')}<span>${esc(l.replace(' (POS)', '').replace(' (paid)', '').replace('Adjust from ', 'From '))}</span></button>`).join('')}</div>
            <div class="ra-mfs" data-mfs></div><div class="ra-mwarn" data-mwarn hidden></div>
            <div class="ra-ch-f">${forLine ? '<button type="button" class="btn" data-msame>Same as the top method</button>' : ''}<span class="spacer"></span><button type="button" class="btn" data-mx>Cancel</button><button type="button" class="btn btn-primary" data-mok>Use this method</button></div></div>`);
          m.appendChild(sh);
          const finish = v => { sh.remove(); document.removeEventListener('keydown', esc2, true); res(v); };
          const esc2 = e => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); finish(null); } };
          document.addEventListener('keydown', esc2, true);
          sh.addEventListener('input', e => { e.stopPropagation(); const k = e.target.dataset.mf; if (!k) return; if (k === 'card_last4') e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4); p[k] = e.target.value; mark(); });
          sh.addEventListener('change', e => { e.stopPropagation(); const k = e.target.dataset.mf; if (k) p[k] = e.target.value; });
          sh.addEventListener('click', e => { e.stopPropagation(); const o = e.target.closest('[data-mm]'); if (o && !o.disabled) { if (o.dataset.mm !== p.method) p.reference = ''; p.method = o.dataset.mm; paint(); return; }   // the auth code of a card is not a cash / bank reference
            if (e.target.closest('[data-mx]')) return finish(null);
            if (e.target.closest('[data-msame]')) return finish('same');
            if (e.target.closest('[data-mok]')) { tried = true; const miss = mark(); if (miss.length) { const i = $(`[data-mf="${miss[0]}"]`, sh); if (i) i.focus(); return; }
              if (p.method === 'cash' && p.received_by == null) p.received_by = me; return finish(p); } });
          sh.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); $('[data-mok]', sh).click(); } });
          paint();
          setTimeout(() => { const miss = missingOf(p).map(([k]) => k), i = warn && miss.length ? $(`[data-mf="${miss[0]}"]`, sh) : null; (i || $('[data-mok]', sh) || {}).focus && (i || $('[data-mok]', sh)).focus(); }, 40);
        });
        const lineMethod = async key => {
          const label = key.startsWith('g:') ? (GROUPS.find(z => z[0] === key.slice(2)) || [])[1] : rows[+key].head + (rows[+key].doc ? ' · ' + rows[+key].doc : '');
          const out = await methodSheet(own[key] || top, `Method for ${label}`, true);
          if (out === 'same') delete own[key]; else if (out) own[key] = out;
          paintMethods();
        };
        // v103: choose the trips / fines that are paid (e.g. the ones in the bill sent to the customer) — the amount follows
        let billed = null;
        const chooseItems = async g => {
          const its = rows.map((r, i) => [r, i]).filter(([r]) => r.g === g);
          if (!billed && kind === 'agreement') billed = await API.call('ra_items_billed', { p_id: x.id }).catch(() => ({ salik: [], fines: [] }));
          const bi = new Map([...((billed || {}).salik || []).map(b2 => ['salik:' + b2.id, b2]), ...((billed || {}).fines || []).map(b2 => ['fine:' + b2.id, b2])]);
          const info = ([r]) => bi.get((r.kind === 'fine' ? 'fine:' : 'salik:') + r.item_id) || {};
          const picked = new Set(its.filter(([, i]) => amtOf(i) > 0.005).map(([, i]) => i));
          const bills = {}; its.forEach(it => { const e2 = info(it).emailed_at; if (e2) { const d = String(e2).slice(0, 10); (bills[d] = bills[d] || []).push(it[1]); } });
          const word = g === 'fine' ? 'fines' : 'trips', lbl = (GROUPS.find(z => z[0] === g) || [])[1] || word;
          const out = await new Promise(res => {
            const sh = document.createElement('div'); sh.className = 'ra-ch-sheet'; sh.setAttribute('role', 'dialog');
            sh.innerHTML = PCRAed.mark(`<div class="ra-ch-card"><div class="ra-ch-h"><div><h4>Choose the ${esc(g === 'fine' ? 'traffic fines' : lbl.replace(/^(Parking)$/, 'parking fees'))} paid</h4><small>${its.length} open · tick the ${word} the customer is paying — the amount follows</small></div>
                <button type="button" class="icon-btn sm ghost" data-chx title="Back">${icon('x')}</button></div>
              <div class="ra-ch-quick"><button type="button" class="btn btn-xs" data-q="all">All ${its.length}</button><button type="button" class="btn btn-xs" data-q="none">None</button>
                ${Object.keys(bills).sort().reverse().map(d => `<button type="button" class="btn btn-xs ra-ch-bill" data-q="bill:${d}">${icon('mail')}In the bill sent ${dmy(d)} <b>${bills[d].length}</b></button>`).join('')}
                <label class="ra-ch-upto">Up to <input class="input input-sm" type="date" data-upto></label></div>
              <div class="ra-ch-list"><table class="ra-rt"><thead><tr><th class="cb"><input type="checkbox" data-chall></th><th>Date &amp; time</th><th>${g === 'fine' ? 'Ticket / offence' : 'Gate / place'}</th><th>Ref.</th><th>Billed</th><th class="r">Open</th></tr></thead><tbody>
                ${its.map(([r, i]) => { const b2 = info([r]); return `<tr data-chr="${i}"><td class="cb"><input type="checkbox" data-ch="${i}" ${picked.has(i) ? 'checked' : ''}></td><td class="nowrap">${dmyhm(r.at || '')}</td><td><small>${esc(r.place || r.desc)}</small></td><td class="mono"><small>${esc(r.doc)}</small></td>
                  <td>${b2.emailed_at ? `<span class="chip sm t-indigo plain">${dmy(b2.emailed_at)}</span>` : '<small class="muted">—</small>'}</td><td class="r">AED ${money(r.bal)}</td></tr>`; }).join('')}</tbody></table></div>
              <div class="ra-ch-f"><span class="ra-ch-tot" data-cht></span><span class="spacer"></span><button type="button" class="btn" data-chx>Cancel</button><button type="button" class="btn btn-primary" data-chok>Use these ${word}</button></div></div>`);
            m.appendChild(sh);
            const cbs = () => $$('[data-ch]', sh);
            const paint = () => { const on = cbs().filter(c => c.checked); const t2 = r2(on.reduce((t3, c) => t3 + rows[+c.dataset.ch].bal, 0));
              $('[data-cht]', sh).innerHTML = PCRAed.mark(`<b>${on.length}</b> ${word} · ${PCRAed.amt(`<b>${money(t2)}</b>`)}`); const all = $('[data-chall]', sh); all.checked = on.length === cbs().length; all.indeterminate = on.length > 0 && !all.checked;
              $$('[data-chr]', sh).forEach(tr => tr.classList.toggle('on', $('[data-ch]', tr).checked)); };
            const finish = v => { sh.remove(); document.removeEventListener('keydown', esc2, true); res(v); };
            const esc2 = e => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); finish(null); } };
            document.addEventListener('keydown', esc2, true);
            sh.addEventListener('change', e => { e.stopPropagation(); if (e.target.dataset.chall != null) cbs().forEach(c => { c.checked = e.target.checked; });
              if (e.target.dataset.upto != null && e.target.value) cbs().forEach(c => { c.checked = String(rows[+c.dataset.ch].at || '').slice(0, 10) <= e.target.value; });
              paint(); });
            sh.addEventListener('input', e => e.stopPropagation());
            sh.addEventListener('click', e => { e.stopPropagation(); const q2 = e.target.closest('[data-q]'); if (q2) { const v2 = q2.dataset.q;
                cbs().forEach(c => { c.checked = v2 === 'all' ? true : v2 === 'none' ? false : (bills[v2.slice(5)] || []).includes(+c.dataset.ch); }); paint(); return; }
              if (e.target.closest('[data-chx]')) return finish(null);
              if (e.target.closest('[data-chok]')) return finish(new Set(cbs().filter(c => c.checked).map(c => +c.dataset.ch)));
              const tr = e.target.closest('[data-chr]'); if (tr && !e.target.closest('input')) { const c = $('[data-ch]', tr); c.checked = !c.checked; paint(); } });
            paint(); setTimeout(() => { const f = $('[data-chok]', sh); if (f) f.focus(); }, 40);
          });
          if (out) { its.forEach(([, i]) => setRow(i, out.has(i))); sum(); }
        };
        sum();
        // v104: opened for one invoice (e.g. the renewal): that invoice is ticked; v108: old balance on the invoice → ticked;
        // deposit mode: the deposit due
        if (x.old_balance_on && !opts.invoiceId) { const sk = new Set(x.old_balance_skip || []); rows.forEach((r, i) => { if (r.g === 'old' && !sk.has(r.obk)) setRow(i, true); }); sum(); }
        if (depOnly) { rows.forEach((r, i) => { if (r.kind === 'deposit') setRow(i, true); }); sum(); }
        // v144: right after finalising: the invoices of this rental and the deposit still due are filled in
        if (opts.handover) { rows.forEach((r, i) => { if (r.g === 'inv' || (r.kind === 'deposit' && r.bal)) setRow(i, true); });
          if (rows.some(r => r.kind === 'deposit' && r.bal)) { $('[data-depsw]', m).checked = true; $$('tr[data-dep]', m).forEach(tr => { tr.hidden = false; }); } sum(); }
        if (opts.invoiceId) { rows.forEach((r, i) => { if (r.invoice_id === opts.invoiceId) { setRow(i, true); const tr = $(`tr[data-row="${i}"]`, m); if (tr) { tr.classList.add('ra-focus'); setTimeout(() => tr.scrollIntoView({ block: 'nearest' }), 60); } } }); sum(); }
        m.addEventListener('input', e => { if (e.target.dataset.ra != null) sum(); });
        m.addEventListener('change', e => { const t = e.target;
          if (t.dataset.rc != null) { setRow(+t.dataset.rc, t.checked); sum(); }
          if (t.dataset.gall) { $$(`[data-grp="${t.dataset.gall}"] [data-rc]`, m).forEach(c => setRow(+c.dataset.rc, t.checked)); sum(); }
          if (t.dataset.depsw != null) { $$('tr[data-dep]', m).forEach(tr => { tr.hidden = !t.checked; }); if (!t.checked) { rows.forEach((r, i) => { if (r.g === 'dep') setRow(i, false); }); sum(); } } });
        m.addEventListener('click', async e => { const b = e.target.closest('button'); if (!b) return;
          if (b.dataset.choose) { chooseItems(b.dataset.choose); return; }
          if (b.dataset.topm != null) { const out = await methodSheet(top, 'Payment method', false); if (out && out !== 'same') { Object.assign(top, out); paintMethods(); } return; }
          if (b.dataset.lm != null) return lineMethod(String(+b.dataset.lm));
          if (b.dataset.gm) return lineMethod('g:' + b.dataset.gm);
          if (b.dataset.payall != null) { rows.forEach((r, i) => { if (r.bal && r.g !== 'dep') setRow(i, true); }); sum(); }
          if (b.id === 'rcOk') post(); });
        const post = async () => {
          // v115: every method used must have its details (card ending + auth code …) — else its window opens to ask
          const usedKeys = () => [...new Set(rows.map((r, i) => (r2(amtOf(i)) > 0 ? (own[keyOf(i)] ? keyOf(i) : 'top') : null)).filter(Boolean))];
          for (let guard = 0; guard < 20; guard++) {
            const k = usedKeys().find(q => missingOf(q === 'top' ? top : own[q]).length); if (!k) break;
            const label = k === 'top' ? 'Payment method' : `Method for ${k.startsWith('g:') ? (GROUPS.find(z => z[0] === k.slice(2)) || [])[1] : rows[+k].head + (rows[+k].doc ? ' · ' + rows[+k].doc : '')}`;
            const out = await methodSheet(k === 'top' ? top : own[k], label, k !== 'top', 'missing');
            if (!out) { Toast.warn('Not posted', 'Enter the payment details first.'); return; }
            if (out === 'same') delete own[k]; else if (k === 'top') Object.assign(top, out); else own[k] = out;
            paintMethods();
          }
          const lines = []; let bad = '';
          rows.forEach((r, i) => { const v = r2(amtOf(i)); if (v <= 0) return; if (r.bal != null && v > r.bal + 0.005) bad = `${r.head} ${r.doc}: more than the balance (AED ${money(r.bal)}).`;
            const it = { kind: r.kind === 'advance' ? 'rent' : r.kind, amount: v }; if (r.invoice_id) it.invoice_id = r.invoice_id; if (r.agreement_id) it.agreement_id = r.agreement_id; if (r.renewal_id) it.renewal_id = r.renewal_id; if (r.item_id) it.item_id = r.item_id;
            if (r.note) it.note = r.note; if (r.kind === 'advance') it.note = 'Credit / advance on account';
            const p = mOf(i);
            if ((p.method === 'deposit' || p.method === 'credit') && r.g === 'dep') bad = `${r.head} can not be paid ${p.method === 'deposit' ? 'from the deposit' : 'from the credit'}.`;
            lines.push({ it, p }); });
          if (bad) return Toast.err(bad); if (!lines.length) return Toast.err('Enter at least one amount.');
          // one receipt per method (with its details)
          const by = new Map(); lines.forEach(({ it, p }) => { const k = sig(p); const e = by.get(k) || { p, items: [] }; e.items.push(it); by.set(k, e); });
          const groups = [...by.values()].map(e => ({ ...e, t: r2(e.items.reduce((s2, it) => s2 + it.amount, 0)) }));
          const dep = groups.filter(g => g.p.method === 'deposit').reduce((s2, g) => s2 + g.t, 0), cr = groups.filter(g => g.p.method === 'credit').reduce((s2, g) => s2 + g.t, 0);
          if (dep > held + 0.005) return Toast.err(`Only AED ${money(held)} of the deposit is held — AED ${money(dep)} is set to “Adjust from deposit”.`);
          if (cr > credit + 0.005) return Toast.err(`Only AED ${money(credit)} of customer credit is available — AED ${money(cr)} is set to “Adjust from credit”.`);
          // v104: all receipts of this one payment share a batch key ("B<batch>~<n>") → one entry in the Payments tab
          const batch = 'B' + String(uid()).replace(/[^A-Za-z0-9]/g, '').slice(0, 24);
          const out = groups.map((g, k) => {
            const p = g.p, d = { idem_key: `${batch}~${k}`, paid_at: nm('paid_at').value, method: p.method, note: nm('note').value.trim(), items: g.items };
            if (p.method === 'deposit' || p.method === 'credit') { d.source = p.method; return d; }
            if (p.method === 'card' || p.method === 'link') Object.assign(d, { card_network: p.card_network || CARD_NETS[0], card_last4: (p.card_last4 || '').trim() });
            if (['card', 'link', 'bank', 'other', 'cash'].includes(p.method)) d.reference = (p.reference || '').trim();
            if (p.method === 'link') Object.assign(d, { gateway_ref: (p.gateway_ref || '').trim(), link_ref: (p.link_ref || '').trim() });
            if (p.method === 'cash') d.received_by = (p.received_by ?? me).trim();
            return d;
          });
          // the same payment keys for every try: a retry or a second click never posts twice
          const sg = JSON.stringify(out.map(({ idem_key, ...rest }) => rest));
          if (postKeys.sig === sg) out.forEach((d, k) => { d.idem_key = postKeys.keys[k] || d.idem_key; }); else { postKeys.sig = sg; postKeys.keys = out.map(d => d.idem_key); }
          const btn = $('#rcOk', m); btn.disabled = true; const label = btn.innerHTML; btn.textContent = 'Posting…';
          try {
            const res = [];
            for (const d of out.filter(d => d.source)) { const r = await call('ra_receipt_adjust', { p_kind: kind, p_id: x.id, p_data: d }); res.push({ receipt: r.receipt, total: r.total, activated: r.activated }); }
            const norm = out.filter(d => !d.source);
            if (norm.length === 1) { const r = await call('ra_receipt_post', { p_kind: kind, p_id: x.id, p_data: norm[0] }); res.push({ receipt: r.receipt, total: r.total, activated: r.activated, duplicate: r.duplicate, count: r.count }); }
            else if (norm.length > 1) { const r = await call('ra_receipt_post_split', { p_kind: kind, p_id: x.id, p_parts: norm }); (r.receipts || []).forEach(z => res.push(z)); if (r.activated) res[res.length - 1].activated = true; }
            done = true; Modal.close();
            resolve(res.length === 1 ? { receipt: res[0].receipt, total: res[0].total, count: res[0].count || out[0].items.length, duplicate: res[0].duplicate, activated: res[0].activated }
              : { receipts: res, total: r2(res.reduce((s2, z) => s2 + Number(z.total || 0), 0)), activated: res.some(z => z.activated) });
          } catch (err) { btn.disabled = false; btn.innerHTML = PCRAed.mark(label); Toast.err('The payment was not posted (completely)', `${err.message} — press “Post & make receipt” again: what is already posted is never posted twice.`); }
        };
      } });
    const wrap = $('#modalWrap'); const obs = new MutationObserver(() => { if (wrap.hidden) { obs.disconnect(); if (!done) resolve(null); } }); obs.observe(wrap, { attributes: true, attributeFilter: ['hidden'] });
  }).then(async r => {
    if (!r) return;
    const mlabel = rc => rc.source === 'deposit' ? 'from deposit' : rc.source === 'credit' ? 'from credit' : (METHOD[rc.method] || rc.method);
    if (r.receipts) Toast.ok(`${r.receipts.length} receipts · AED ${money(r.total)}`, `${r.receipts.map(z => `${z.receipt.receipt_no} ${mlabel(z.receipt)} AED ${money(z.total)}`).join(' · ')}${r.activated ? ' · the renewal is now active.' : ''}`);
    else Toast.ok(r.duplicate ? 'This receipt was already posted' : `Receipt ${r.receipt.receipt_no} · AED ${money(r.total)}`, r.activated ? 'The renewal is now active.' : `${mlabel(r.receipt)}`);
    prevDrop();
    // the panel is opened again with the new payment; if that read fails (slow connection) it is tried once more
    if (after) { try { await after(r); } catch (e) { await new Promise(res => setTimeout(res, 1200)); try { await after(r); } catch (e2) { Toast.warn('The payment is posted', 'Refresh to see it in the ledger.'); } } }
  });
}
// v115: the details each payment method needs (Receive payment, Edit payment, finalise)
const PAY_NEED = { card: [['card_last4', 'card ending (4 digits)'], ['reference', 'auth code']], link: [['card_last4', 'card ending (4 digits)'], ['reference', 'auth code']],
  cash: [['received_by', 'received by']], bank: [['reference', 'transfer reference']], other: [['reference', 'details']] };
const payMissing = p => (PAY_NEED[p.method] || []).filter(([k]) => k === 'card_last4' ? !/^\d{4}$/.test(String(p[k] || '').trim()) : !String(p[k] || '').trim());
// v115: Edit payment — the same look as the payment-method window of Receive payment; the details are required as
// when posting; a change of method / card / auth code applies to the whole receipt (all its lines)
function payEditDialog(p, pays = []) {
  const v = { amount: p.amount, paid_at: String(p.paid_at || '').slice(0, 10), method: p.method, card_network: p.card_network || CARD_NETS[0], card_last4: p.card_last4 || '', reference: p.reference || '',
    received_by: p.received_by || '', gateway_ref: p.gateway_ref || '', link_ref: p.link_ref || '', note: p.note || '', reason: '' };
  const fixedSrc = p.method === 'credit' || p.method === 'deposit' || /^Adjusted from/.test(p.reference || '');
  const sib = (pays || []).filter(q => p.receipt_id && q.receipt_id === p.receipt_id && q.status === 'posted').length;
  const ICON = { card: 'idcard', link: 'link', cash: 'cash', bank: 'building', other: 'wallet' };
  let tried = false;
  return new Promise(resolve => {
    let done = false;
    const fld = (k, label, req, extra = '', ph = '') => `<label class="field ra-mf" data-mfl="${k}"><span>${label}${req ? '<i>*</i>' : ''}</span><input class="input input-sm ${k === 'card_last4' ? 'mono' : ''}" data-pe="${k}" value="${esc(v[k] ?? '')}" placeholder="${ph}" autocomplete="off" ${extra}></label>`;
    const req = k => (PAY_NEED[v.method] || []).some(([q]) => q === k);
    const fields = () => {
      const m = v.method;
      return `${m === 'card' || m === 'link' ? `<label class="field ra-mf"><span>Card</span><select class="select input-sm" data-pe="card_network">${CARD_NETS.map(n => `<option ${v.card_network === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>${fld('card_last4', 'Card ending', true, 'maxlength="4" inputmode="numeric"', '1234')}` : ''}
        ${m === 'card' ? fld('reference', 'Auth code', true, '', 'POS auth code') : ''}
        ${m === 'link' ? fld('reference', 'Auth code', true, '', 'from the payment') + fld('gateway_ref', 'Gateway ref.', false, '', 'optional') + fld('link_ref', 'Link ref.', false, '', 'optional') : ''}
        ${m === 'cash' ? fld('received_by', 'Received by', true) + fld('reference', 'Voucher / ref.', false, '', 'optional') : ''}
        ${m === 'bank' ? fld('reference', 'Transfer reference', true) : ''}${m === 'other' ? fld('reference', 'Details', true) : ''}`;
    };
    const body = `<div class="ra-m-card ra-pe">
        <div class="ra-pe-top">${fld('amount', 'Amount (AED)', true, 'type="number" step="0.01" min="0.01"')}${fld('paid_at', 'Date', true, 'type="date"')}</div>
        ${fixedSrc ? `<p class="ra-mnote">${icon('info')}Paid ${p.method === 'credit' || /credit/i.test(p.reference) ? 'from the customer credit' : 'from the security deposit'} — the method cannot be changed.</p>`
          : `<div class="ra-pe-lbl">Payment method</div><div class="ra-mgrid">${PAY_METHODS.map(([k, l]) => `<button type="button" class="ra-mopt ${v.method === k ? 'on' : ''}" data-pm="${k}">${icon(ICON[k] || 'wallet')}<span>${esc(l.replace(' (POS)', '').replace(' (paid)', ''))}</span></button>`).join('')}</div>
             <div class="ra-mfs" data-pef></div>`}
        <div class="ra-mwarn" data-pewarn hidden></div>
        <div class="ra-pe-bottom">${fld('note', 'Notes', false)}${fld('reason', 'Reason for the change', true, '', 'e.g. card details were missing')}</div>
        <small class="muted ra-pe-foot">${sib > 1 ? `Method and card details apply to the whole receipt ${esc(p.receipt_no || '')} (${sib} lines). ` : ''}The old values stay in the history.</small></div>`;
    Modal.open({ title: `Edit payment · ${esc(p.receipt_no || '')} · AED ${money(p.amount)}`, size: 'narrow', body,
      foot: `<button class="btn" data-close>Cancel</button><span class="spacer"></span><button class="btn btn-primary" id="raPeOk">${icon('check')}Save change</button>`,
      onOpen: m => {
        const box = $('[data-pef]', m);
        const missing = () => { const out = fixedSrc ? [] : payMissing(v).map(([k, l]) => [k, l]);
          if (!(Number(v.amount) > 0)) out.unshift(['amount', 'amount']); if (!v.paid_at) out.push(['paid_at', 'date']); if (!String(v.reason).trim()) out.push(['reason', 'reason for the change']); return out; };
        const mark = () => { const miss = missing(), ks = miss.map(x => x[0]);
          $$('[data-mfl]', m).forEach(l => l.classList.toggle('bad', tried && ks.includes(l.dataset.mfl)));
          const w = $('[data-pewarn]', m); w.hidden = !(tried && miss.length); if (!w.hidden) w.innerHTML = PCRAed.mark(`${icon('alert')}Enter the ${miss.map(x => x[1]).join(', ')}.`); return miss; };
        const paint = () => { if (box) box.innerHTML = PCRAed.mark(fields()); $$('[data-pm]', m).forEach(b => b.classList.toggle('on', b.dataset.pm === v.method)); mark(); };
        paint();
        m.addEventListener('input', e => { const k = e.target.dataset.pe; if (!k) return; if (k === 'card_last4') e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4); v[k] = e.target.value; mark(); });
        m.addEventListener('change', e => { const k = e.target.dataset.pe; if (k) { v[k] = e.target.value; mark(); } });
        m.addEventListener('click', e => { const b = e.target.closest('[data-pm]'); if (!b) return;
          if (b.dataset.pm !== v.method) { if (!((b.dataset.pm === 'card' || b.dataset.pm === 'link') && (v.method === 'card' || v.method === 'link'))) v.reference = ''; v.method = b.dataset.pm; if (v.method === 'cash' && !v.received_by) v.received_by = (S.me && (S.me.full_name || S.me.username)) || ''; }
          paint(); });
        const ok = $('#raPeOk', m);
        ok.onclick = async () => {
          tried = true; const miss = mark();
          if (miss.length) { const i = $(`[data-pe="${miss[0][0]}"]`, m); if (i) i.focus(); return; }
          const d = { amount: Number(v.amount), paid_at: v.paid_at, note: v.note.trim() };
          if (!fixedSrc) Object.assign(d, { method: v.method, reference: v.reference.trim(), card_network: v.method === 'card' || v.method === 'link' ? v.card_network : '',
            card_last4: v.method === 'card' || v.method === 'link' ? v.card_last4.trim() : '', received_by: v.method === 'cash' ? v.received_by.trim() : '',
            gateway_ref: v.method === 'link' ? v.gateway_ref.trim() : '', link_ref: v.method === 'link' ? v.link_ref.trim() : '' });
          ok.disabled = true; const lb = ok.innerHTML; ok.textContent = 'Saving…';
          try { await API.call('ra_pay_edit', { p_payment: p.id, p_data: d, p_reason: v.reason.trim() }); done = true; Modal.close(); Toast.ok('Payment changed', sib > 1 ? `The receipt ${p.receipt_no || ''} is updated (all ${sib} lines).` : 'The receipt shows the new details.'); resolve(true); }
          catch (err) { ok.disabled = false; ok.innerHTML = PCRAed.mark(lb); Toast.err('The change was not saved', err.message); }
        };
        m.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); ok.click(); } });
      } });
    const wrap = $('#modalWrap'); const obs = new MutationObserver(() => { if (wrap.hidden) { obs.disconnect(); if (!done) resolve(false); } }); obs.observe(wrap, { attributes: true, attributeFilter: ['hidden'] });
  });
}
async function invoiceEditDialog(inv) {
  let lines = (inv.lines || []).map(l => Object.assign({}, l, { head: lineHead(l, inv) }));
  return new Promise(resolve => {
    let done = false;
    const paint = m => { $('#ieLines', m).innerHTML = PCRAed.mark(lines.map((l, i) => `<div class="ra-ie"><input class="input input-sm" data-il="${i}" value="${esc(l.label)}"><input class="input input-sm" data-id="${i}" value="${esc(l.detail || '')}" placeholder="details">
        <select class="select input-sm" data-ih="${i}">${[...HEADS, ...CT.list.map(t => ['ct' + t.id, t.name]), ...(/^ct\d+$/.test(l.head) && !CT.list.some(t => 'ct' + t.id === l.head) ? [[l.head, l.label]] : [])].map(h => `<option value="${h[0]}" ${l.head === h[0] ? 'selected' : ''}>${esc(h[1])}</option>`).join('')}</select><input class="input input-sm mono" type="number" step="0.01" data-ia="${i}" value="${l.amount}">
        <label class="ra-chk"><input type="checkbox" data-iv="${i}" ${l.vat === false ? '' : 'checked'}>VAT</label><button type="button" class="icon-btn sm ghost" data-ir="${i}">${icon('x')}</button></div>`).join(''));
      const sub = lines.reduce((s, l) => s + Number(l.amount || 0), 0), v = lines.reduce((s, l) => s + (l.vat === false ? 0 : r2(Number(l.amount || 0) * 0.05)), 0);
      PCRAed.put($('#ieSum', m), `Net AED ${money(sub)} + VAT AED ${money(v)} = AED ${money(sub + v)} (was AED ${money(inv.total)})`); };
    Modal.open({ title: `Edit invoice ${esc(inv.invoice_no)}`, sub: 'The previous version is kept in the invoice history', size: 'wide',
      body: `<div class="ra-form"><div id="ieLines"></div><button type="button" class="btn btn-xs" data-iadd>+ Line</button><p class="muted" id="ieSum"></p><label class="field"><span>Reason for the change *</span><input class="input" name="reason"></label></div>`,
      foot: '<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="ieOk">Save invoice</button>',
      onOpen: m => {
        paint(m); const fm = $('#ieLines', m).parentElement;
        fm.addEventListener('input', e => { const t = e.target, d = t.dataset; if (d.il != null) lines[+d.il].label = t.value; if (d.id != null) lines[+d.id].detail = t.value; if (d.ia != null) { lines[+d.ia].amount = Number(t.value); lines[+d.ia].rate = Number(t.value); } if (d.ia != null) $('#ieSum', m).textContent = ''; });
        fm.addEventListener('change', e => { const t = e.target, d = t.dataset; if (d.ih != null) lines[+d.ih].head = t.value; if (d.iv != null) lines[+d.iv].vat = t.checked; paint(m); });
        fm.addEventListener('click', e => { if (e.target.closest('[data-iadd]')) { lines.push({ label: '', detail: '', head: inv.head || 'other', amount: 0, qty: 1, vat: true }); paint(m); } const r = e.target.closest('[data-ir]'); if (r) { lines.splice(+r.dataset.ir, 1); paint(m); } });
        $('#ieOk', m).onclick = async () => {
          const reason = m.querySelector('[name=reason]').value.trim(); if (!reason) return Toast.err('Enter the reason for the change.');
          if (!lines.length || lines.some(l => !String(l.label).trim())) return Toast.err('Every line needs a description.');
          try { await API.call('ra_invoice_edit', { p_invoice: inv.id, p_lines: lines.map(l => Object.assign({}, l, { amount: r2(l.amount), qty: l.qty || 1, rate: l.rate != null ? l.rate : r2(l.amount) })), p_reason: reason }); done = true; Modal.close(); Toast.ok('Invoice changed'); resolve(true); } catch (err) { Toast.err(err.message); }
        };
      } });
    const wrap = $('#modalWrap'); const obs = new MutationObserver(() => { if (wrap.hidden) { obs.disconnect(); if (!done) resolve(false); } }); obs.observe(wrap, { attributes: true, attributeFilter: ['hidden'] });
  });
}
// Create invoice (or credit note) on a rental: one or more lines, each with its category. Built-in categories +
// categories added by users (kept for next time, for every customer).
const INV_CATS = [['delivery', 'Delivery'], ['pickup', 'Pick-up / collection'], ['damages', 'Damage'], ['cleaning', 'Cleaning'], ['fuel', 'Fuel'], ['mileage', 'Excess mileage'],
  ['extras', 'Extras (child seat, GPS, additional driver…)'], ['cdw', 'CDW (full insurance)'], ['waiver', 'Deposit waiver'], ['rent', 'Rent'], ['other', 'Other']];
async function chargeDialog(x, kind) {
  if (kind !== 'agreement') { Toast.warn('Invoices are added on the rental.', 'On a reservation, edit the reservation charges.'); return false; }
  await ctLoad();
  const cats = () => [...INV_CATS, ...CT.list.map(t => ['ct' + t.id, t.name, t])];
  const catName = k => (cats().find(c => c[0] === k) || [k, k])[1].replace(/ \(.*\)$/, '');
  const lines = [{ head: 'delivery', label: 'Delivery', detail: '', amount: '', vat: true, auto: true }];
  return new Promise(resolve => {
    let done = false;
    const paint = m => {
      $('#ciLines', m).innerHTML = PCRAed.mark(lines.map((l, i) => `<div class="ra-ci"><select class="select input-sm" data-ch="${i}">${cats().map(c => `<option value="${c[0]}" ${c[0] === l.head ? 'selected' : ''}>${esc(c[1])}</option>`).join('')}<option value="__new">+ New category…</option></select>
        <input class="input input-sm" data-cl="${i}" value="${esc(l.label)}" placeholder="Description"><input class="input input-sm" data-cd="${i}" value="${esc(l.detail)}" placeholder="Details (optional)">
        <input class="input input-sm mono" type="number" step="0.01" min="0" data-ca="${i}" value="${l.amount}" placeholder="0.00"><label class="ra-chk"><input type="checkbox" data-cv="${i}" ${l.vat ? 'checked' : ''}>VAT</label>
        ${lines.length > 1 ? `<button type="button" class="icon-btn sm ghost" data-cr="${i}">${icon('x')}</button>` : '<span></span>'}</div>`).join(''));
      sum(m);
    };
    const sum = m => {
      const credit = $('[name="ci_type"]', m).value === 'credit', sg = credit ? -1 : 1;
      const net = lines.reduce((t, l) => t + Number(l.amount || 0), 0), v = lines.reduce((t, l) => t + (l.vat ? r2(Number(l.amount || 0) * 0.05) : 0), 0);
      $('#ciSum', m).innerHTML = PCRAed.mark(`${credit ? 'Credit note' : 'Invoice'}: net ${PCRAed.amt(money(sg * net))} + VAT ${PCRAed.amt(money(sg * v))} = <b>${PCRAed.amt(money(sg * (net + v)))}</b>`);
    };
    Modal.open({ title: `Create invoice · ${esc(x.agreement_no)}`, sub: `${esc((x.customer || {}).name || '')} · one invoice, one or more lines`, size: 'wide',
      body: `<div class="ra-form"><div class="ra-grid2"><label class="field"><span>Type</span><select class="select" name="ci_type"><option value="charge">Invoice (charge the customer)</option><option value="credit">Credit note (reduces what is owed)</option></select></label><span></span></div>
        <div class="ra-ci ra-ci-h"><small>Category</small><small>Description</small><small>Details</small><small>Amount (${PCRAed.SYM}, excl. VAT)</small><small>VAT 5%</small><span></span></div>
        <div id="ciLines"></div><button type="button" class="btn btn-xs" data-cadd>+ Line</button>
        <p class="muted" id="ciSum" style="margin:10px 0 0"></p>
        <small class="muted">Salik trips and traffic fines come from Traffic Fines / Salik Trips. A new category is kept for every customer from now on.</small></div>`,
      foot: '<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="ciOk">Create</button>',
      onOpen: m => {
        paint(m);
        m.addEventListener('change', async e => {
          const t = e.target;
          if (t.name === 'ci_type') paint(m);
          if (t.dataset.cv != null) { lines[+t.dataset.cv].vat = t.checked; paint(m); }
          if (t.dataset.ch != null) {
            const l = lines[+t.dataset.ch];
            if (t.value === '__new') {
              const nm = (prompt('Name of the new category (kept for next time, for every customer):') || '').trim();
              if (!nm) { t.value = l.head; return; }
              try { const ct = await API.call('ra_charge_type_save', { p_data: { name: nm, vat: true } }); await ctLoad(true); l.head = 'ct' + ct.id; if (l.auto || !l.label) { l.label = ct.name; l.auto = true; } Toast.ok(`Category “${ct.name}” added`); }
              catch (err) { Toast.err(err.message); }
            } else {
              l.head = t.value; const c = cats().find(c => c[0] === t.value);
              if (l.auto || !l.label) { l.label = catName(t.value); l.auto = true; }
              if (c && c[2]) { l.vat = c[2].vat !== false; if (c[2].amount != null && !l.amount) l.amount = Number(c[2].amount); }
            }
            paint(m);
          }
        });
        m.addEventListener('input', e => { const t = e.target;
          if (t.dataset.cl != null) { lines[+t.dataset.cl].label = t.value; lines[+t.dataset.cl].auto = false; }
          if (t.dataset.cd != null) lines[+t.dataset.cd].detail = t.value;
          if (t.dataset.ca != null) { lines[+t.dataset.ca].amount = t.value; sum(m); } });
        m.addEventListener('click', async e => {
          const b = e.target.closest('button'); if (!b) return;
          if (b.dataset.cadd != null) { lines.push({ head: 'other', label: 'Other', detail: '', amount: '', vat: true, auto: true }); paint(m); }
          if (b.dataset.cr != null) { lines.splice(+b.dataset.cr, 1); paint(m); }
          if (b.id === 'ciOk') {
            const credit = $('[name="ci_type"]', m).value === 'credit', sg = credit ? -1 : 1;
            const ok = lines.filter(l => Number(l.amount) > 0);
            if (!ok.length) return Toast.err('Enter an amount.');
            if (ok.some(l => !String(l.label || '').trim())) return Toast.err('Enter a description for each line.');
            try {
              await API.call('ra_invoice_add', { p_id: x.id, p_lines: ok.map(l => { const amt = sg * r2(l.amount); return { label: l.label.trim(), detail: (l.detail || '').trim(), amount: amt, rate: amt, qty: 1, vat: !!l.vat, head: l.head }; }) });
              done = true; Modal.close(); Toast.ok(credit ? 'Credit note made' : 'Invoice made'); resolve(true);
            } catch (err) { Toast.err(err.message); }
          }
        });
      } });
    const wrap = $('#modalWrap'); const obs = new MutationObserver(() => { if (wrap.hidden) { obs.disconnect(); if (!done) resolve(false); } }); obs.observe(wrap, { attributes: true, attributeFilter: ['hidden'] });
  });
}
// one handler for the ledger buttons of a reservation or rental panel; reload() re-opens the panel on the ledger
async function ledgerClick(e, x, kind, reload, box) {
  const b = e.target.closest('[data-lg],[data-payedit],[data-paydel],[data-invedit],[data-invdel],[data-invhist],[data-lgdel],[data-payrev],[data-rcpt],[data-inv],[data-invvoid]'); if (!b) return false;
  const d = b.dataset, L = ledgerOf(x, kind);
  e.stopPropagation();
  try {
    if (b.matches('[data-lgdel]')) { const open = $$('details.ra-lh[open]', box).map(e => e.dataset.lh); box.innerHTML = PCRAed.mark(ledgerPanel(x, kind, { showDeleted: b.checked, open })); return true; }
    if (d.lg === 'dlmenu') { b.closest('.dd').classList.toggle('open'); return true; }
    if (d.lg === 'dl') { b.closest('.dd').classList.remove('open'); await dlDoc(x, kind, d.w); return true; }
    if (d.lg === 'receive') { await receiveDialog(x, kind, () => reload()); return true; }
    if (d.lg === 'charge') { if (await chargeDialog(x, kind)) reload(); return true; }
    if (d.lg === 'free') { if (await freeDaysDialog(x, kind)) reload(); return true; }
    if (d.lg === 'settle') { await showSettlement(x); return true; }
    if (d.lg === 'link') { await linkDialog(x, () => reload()); return true; }
    if (d.lg === 'deprefund') { if (await depositRefund(x, L)) reload(); return true; }
    if (d.lg === 'credit') { await creditDialog(x, kind, reload); return true; }
    if (d.lg === 'credituse') { if (await creditUse(x, kind, d.ci ? Number(d.ci) : null)) reload(); return true; }
    if (d.lg === 'overcredit') { if (await creditFromOver(x, L)) reload(); return true; }
    if (d.lg === 'depkeep') { if (await creditKeepDeposit(x, L)) reload(); return true; }
    if (d.lg === 'depmode') { if (await depositModeDialog(x)) reload(); return true; }
    if (d.lg === 'depapply') { if (await depositApply(x, L)) reload(); return true; }
    if (d.lg === 'message') { await composeMessage(x, kind, kind === 'agreement' && L.balance > 0.005 ? (x.status === 'closed' ? 'closing' : 'balance') : null); return true; }
    if (d.payedit) { if (await payEditDialog(L.pays.find(p => String(p.id) === d.payedit), L.pays)) reload(); return true; }
    if (d.payrev) { const v = await ask('Reverse payment', '<p class="muted">The payment stays in the ledger, struck through, with the reason.</p><label class="field"><span>Reason *</span><input class="input" name="reason"></label>', 'Reverse'); if (!v) return true; await API.call('ra_pay_reverse', { p_payment: Number(d.payrev), p_reason: v.reason }); Toast.ok('Payment reversed'); reload(); return true; }
    if (d.paydel) { const v = await ask('Delete payment', '<p class="muted">Use this for a payment posted by mistake. It is hidden from the ledger and kept in the history with the reason.</p><label class="field"><span>Reason *</span><input class="input" name="reason"></label>', 'Delete payment'); if (!v) return true; await API.call('ra_pay_delete', { p_payment: Number(d.paydel), p_reason: v.reason }); Toast.ok('Payment deleted'); reload(); return true; }
    if (d.invedit) { if (await invoiceEditDialog((x.invoices || []).find(i => String(i.id) === d.invedit))) reload(); return true; }
    if (d.invdel) { const v = await ask('Delete invoice', '<p class="muted">Only an invoice without payments can be deleted. It is hidden and kept in the history with the reason.</p><label class="field"><span>Reason *</span><input class="input" name="reason"></label>', 'Delete invoice'); if (!v) return true; await API.call('ra_invoice_delete', { p_invoice: Number(d.invdel), p_reason: v.reason }); Toast.ok('Invoice deleted'); reload(); return true; }
    if (d.invvoid) { const v = await ask('Void invoice', '<label class="field"><span>Reason *</span><input class="input" name="reason"></label>', 'Void'); if (!v) return true; await API.call('ra_invoice_void', { p_invoice: Number(d.invvoid), p_reason: v.reason }); Toast.ok('Invoice void'); reload(); return true; }
    if (d.invhist) { const h = await API.call('ra_invoice_revisions', { p_invoice: Number(d.invhist) });
      Modal.open({ title: 'Invoice history', size: 'wide', body: h.map(r => `<div class="mini-item"><div class="grow"><b>Rev. ${r.rev}</b> · ${when(r.at)} · ${esc(r.username || '')}<small class="muted" style="display:block">${esc((r.lines || []).map(l => `${l.label} AED ${money(l.amount)}`).join(' · '))} · total AED ${money(r.total)}</small><small>Changed because: ${esc(r.reason)}</small></div></div>`).join('') || '<p class="muted">No earlier versions.</p>', foot: '<button class="btn" data-close>Close</button>' }); return true; }
    if (d.rcpt) { const p = L.pays.find(q => String(q.id) === d.rcpt); await showReceipt(p, x, L.balance); return true; }
    if (d.inv) { const inv = (x.invoices || []).find(i => String(i.id) === d.inv); await showInvoice(inv, x, inv.status === 'issued' ? L.paidInv(inv.id) : null, L.pays.filter(p => p.invoice_id === inv.id && p.status === 'posted')); return true; }
  } catch (err) { Toast.err(err.message); return true; }
  return false;
}

/* ---------- messages: e-mail (opens in Outlook) and WhatsApp, pre-written ---------- */
const TPL = {
  // v129: a notice only — no amount, no charge of the period (the owner's wish)
  mileage: ['Mileage above the allowance', 'Mileage notice for your rental {agreement_no}', 'Greetings from Premium Car Rentals!\n\nDear {name},\n\nThis is a courtesy notice about the mileage of your rental {agreement_no} with the {mileage_vehicle}.\n\nYour rental includes a mileage allowance of {allowance_text}. According to {reading_text}, your average is around {avg_km} km a day, which is higher than your allowance. Please find the following details:\n\n{mileage_list}\n\nKindly note that any mileage above the allowance will be charged at AED {km_rate} + VAT per km, as per your rental agreement.\n\nWe kindly ask you to keep an eye on your daily mileage for the rest of your rental. If you expect to drive more, or if this reading does not look right to you, simply reply to this message and we will be happy to assist you.\n\nKind regards,\n{sign}'],
  expiring: ['Rental ending today', 'Your rental {agreement_no} ends today', 'Greetings from Premium Car Rentals!\n\nDear {name},\n\nThis is a friendly reminder that your rental of the {vehicle} ({plate}) under agreement {agreement_no} ends today, {close_at}.\n\nIf you would like to keep the car longer, just reply to this message and we will extend the rental for you. Otherwise, please return the vehicle on time with the same fuel level, or let us know where we should collect it.\n\n{balance_line}Thank you for choosing Premium Car Rentals.\n\nKind regards,\n{sign}'],
  overdue: ['Follow-up: rental overdue', 'Follow-up · rental {agreement_no} was due {close_at}', 'Greetings from Premium Car Rentals!\n\nDear {name},\n\nOur records show that the rental of the {vehicle} ({plate}) under agreement {agreement_no} was due back on {close_at} and has not been returned or extended yet.\n\nAs per the agreement terms, the rental continues to be charged until the vehicle is returned. Please contact us today to extend the rental or arrange the return / collection.\n\n{balance_line}Kind regards,\n{sign}'],
  renewal: ['Renewal waiting for payment', 'Rental renewal {agreement_no} · AED {renewal_total}', 'Greetings from Premium Car Rentals!\n\nDear {name},\n\nYour current rental period of the {vehicle} ({plate}) under agreement {agreement_no} ends on {close_at}. The renewal invoice of AED {renewal_total} is ready; the new period becomes effective once it is paid.\n\n{pay_text}\n\nKind regards,\n{sign}'],
  balance: ['Outstanding balance', 'Outstanding balance · {agreement_no} · AED {balance}', 'Greetings from Premium Car Rentals!\n\nDear {name},\n\nWe kindly remind you that the following amount is still outstanding on your rental {agreement_no} ({vehicle}, {plate}):\n\n{due_list}\nTotal due: AED {balance}\n\n{pay_text}\n\nIf you have already paid, please ignore this message and accept our thanks.\n\nKind regards,\n{sign}'],
  closing: ['Closing invoice after return', 'Final invoice · {agreement_no} · AED {balance} due', 'Greetings from Premium Car Rentals!\n\nDear {name},\n\nThank you for returning the {vehicle} ({plate}) on {returned_at}. Your rental {agreement_no} is now closed.\n\nThe final statement is attached. The following amount is still due:\n\n{due_list}\nTotal due: AED {balance}\n\n{pay_text}\n\nKind regards,\n{sign}'],
  receipt: ['Payment received — thank you', 'Payment received · {agreement_no}', 'Greetings from Premium Car Rentals!\n\nDear {name},\n\nThank you — we have received your payment of AED {last_payment} for rental {agreement_no}. The receipt is attached.\n\n{balance_line}Kind regards,\n{sign}'],
  paylink: ['Payment link (reservation)', 'Payment link · reservation {res_no} · AED {link_amount}', 'Greetings from Premium Car Rentals!\n\nDear {name},\n\nThank you for your reservation {res_no}: {vehicle} from {open_at} to {close_at}.\n\nTo confirm it, please pay AED {link_amount} securely by card through our payment link.\n\nIf you have already paid, please ignore this message. Questions? Simply reply to it.\n\nKind regards,\n{sign}'],
  pickup: ['Reservation reminder', 'Your car is ready · {agreement_no} · {open_at}', 'Greetings from Premium Car Rentals!\n\nDear {name},\n\nThis is a reminder of your reservation (rental contract {agreement_no}): {vehicle} from {open_at} to {close_at}.\n\nPlease have your original documents ready at handover: {docs}. If anything changes, simply reply to this message.\n\nWe look forward to seeing you.\n\nKind regards,\n{sign}'],
  welcome: ['Welcome / thank you', 'Welcome to Premium Car Rentals · {ref}', 'Greetings from Premium Car Rentals!\n\nDear {name},\n\nThank you for choosing Premium Car Rentals. We hope you enjoy your {vehicle} ({plate}).\n\nFor anything you need during your rental — roadside help, extension or collection — call us on {phone} or reply to this message.\n\nKind regards,\n{sign}'],
  greeting: ['Season\'s greetings', 'Warm greetings from Premium Car Rentals', 'Greetings from Premium Car Rentals!\n\nDear {name},\n\nOn behalf of everyone at Premium Car Rentals, we send you and your family our warmest wishes. Thank you for your trust and loyalty.\n\nKind regards,\n{sign}'],
  custom: ['Custom message', '{ref} · Premium Car Rentals', 'Greetings from Premium Car Rentals!\n\nDear {name},\n\n\n\nKind regards,\n{sign}']
};
const tplOf = k => { const s = (settings().tpl || {})[k] || {}; const d = TPL[k] || TPL.custom; return { label: d[0], subject: s.subject || d[1], body: s.body || d[2] }; };
const titleName = n => String(n || 'Customer').toLowerCase().replace(/(^|\s)\S/g, m => m.toUpperCase());
function msgVars(x, kind) {
  const L = ledgerOf(x, kind), s = settings(), v = x.vehicle || {}, c = x.customer || {};
  const due = []; Object.values(L.heads).forEach(h => h.rows.forEach(r => { const b = r2(r.net - r.paid); if (b > 0.005 && h.key !== 'vat') due.push(`• ${r.inv ? r.inv.invoice_no + ' · ' : ''}${r.label}: AED ${money(r.inv && r.vat ? r2(b * 1.05) : b)}`); }));
  const last = L.pays.filter(p => p.status === 'posted').slice(-1)[0];
  const mu = 'version' in x ? mileUse(x) : null;   // v124: mileage against the allowance
  const mc = mu ? mu.cars[mu.cars.length - 1] : null;
  const mv = mu ? { mileage_vehicle: mu.cars.map(k => `${k.name || 'vehicle'} (${k.plate})`).join(' and the '), reading_text: mc.back ? `the reading at the vehicle exchange on ${D().d8(mc.to)}` : `our latest reading on ${D().d8(mc.to)}`, allowance_text: allowTxt(mu), avg_km: avgTxt(mu), limit_day: kmN(mu.day), limit_text: limTxt(mu), extra_km: kmN(mu.extra), used_km: kmN(mu.used), km_rate: money(mu.rate), extra_total: money(mu.total),
    mileage_list: [...mileCars(mu).map((t, i) => `• Vehicle: ${t} (${dmy(mu.cars[i].from)} – ${dmy(mu.cars[i].to)})`), `• Your allowance: ${mu.monthly ? `${kmN(mu.lim)} km per month (${kmN(mu.day)} km a day)` : `${kmN(mu.day)} km a day`}`, `• Your average: around ${avgTxt(mu)} km a day (${kmN(mu.used)} km in ${mu.days} day${mu.days === 1 ? '' : 's'})`, `• Rate for extra mileage: AED ${money(mu.rate)} + VAT per km`].join('\n') } : {};
  return { ...mv, name: titleName(c.name), agreement_no: x.agreement_no || x.contract_no || x.res_no || '', res_no: x.res_no || '', ref: x.agreement_no || x.contract_no || x.res_no || '', plate: v.plate || '', vehicle: [v.make, v.model].filter(Boolean).join(' ') || 'vehicle',
    close_at: D().dt(x.close_at), open_at: D().dt(x.open_at), returned_at: x.returned_at ? D().dt(x.returned_at) : '', balance: money(Math.max(L.balance, 0)),
    balance_line: L.balance > 0.005 ? `Please note an outstanding balance of AED ${money(L.balance)} on this rental.\n\n` : '', due_list: due.join('\n') || '• —',
    renewal_total: x.pending_renewal ? money(x.pending_renewal.total) : '', last_payment: last ? money(last.amount) : '', phone: D().CO.phone,
    docs: c.category === 'tourist' ? 'passport, visit visa page and driving licence' : 'Emirates ID and UAE driving licence',
    pay_text: s.payment_text || 'You can pay by card at our office, through a secure payment link we can send you, or by bank transfer quoting your agreement number.',
    sign: (global.PCRMailSig && PCRMailSig.lines()) ? PCRMailSig.lines().join('\n') : `${s.sign_name || 'Accounts Department'}\n${s.sign_title || D().CO.name}\n${D().CO.phone} · ${D().CO.web}` };
}
const fillTpl = (t, vars) => String(t).replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m));
// the ORIGINAL company logo file (as the deposit-refund e-mail uses it), inline as cid:pcrlogo
let mailLogoP = null;
const mailLogo = () => (mailLogoP = mailLogoP || fetch(Brand.pcr).then(r => (r.ok ? r.arrayBuffer() : null)).then(b => {
  if (!b) return null; const u = new Uint8Array(b); let t = ''; for (let k = 0; k < u.length; k += 0x8000) t += String.fromCharCode.apply(null, u.subarray(k, k + 0x8000));
  return [{ cid: 'pcrlogo', mime: 'image/png', name: 'pcr_logo.png', b64: btoa(t) }];
}).catch(() => null));
// Salik trips / traffic fines with all their parts + payment links of a rental
const accountOf = async (x, kind) => {
  if (kind === 'reservation' && x.id) { try { return { links: (await API.call('ra_res_link', { p_res: x.id, p_action: 'list' })).links || [] }; } catch (e) { return null; } }   // v93
  if (kind !== 'agreement' || !x.id) return null; try { return await API.call('ra_account', { p_id: x.id }); } catch (e) { return null; } };
const readyLink = acc => ((acc && acc.links) || []).find(l => l.status === 'ready' && l.link_url) || null;
// what is still due, grouped for the e-mail: each open invoice, Salik as one line (from – to · trips), fines as one line
// v93: a Salik-list item is a toll trip, a parking (PK-…) or a DARB Abu Dhabi toll trip (DARB-…)
const svcOfRef = ref => (/^PK-/.test(String(ref || '')) ? 'parking' : /^DARB-/.test(String(ref || '')) ? 'darb' : 'salik');
const SVC_WORD = { salik: 'Salik', parking: 'Parking', darb: 'DARB' };
function dueRows(L, acc) {
  const rows = [];
  L.invs.filter(i => i.status === 'issued').forEach(i => { const b = r2(Number(i.total) - L.paidInv(i.id)); if (b > 0.005) rows.push([`${esc(i.invoice_no)} · ${esc(headName(i.head || 'rent'))}${i.period_from ? `<br><small style="color:#5B6476">${D().dt(i.period_from)} – ${D().dt(i.period_to)}</small>` : ''}`, 'AED ' + money(b)]); });
  const open = ik => L.items.filter(r => r.ik === ik && r.net - r.paid > 0.005 && !r.outside);
  const isPkR = r => svcOfRef(r.item.ref) === 'parking', isDbR = r => svcOfRef(r.item.ref) === 'darb';
  const sk = open('salik').filter(r => !isPkR(r) && !isDbR(r)), pk = open('salik').filter(isPkR), db = open('salik').filter(isDbR), fn = open('fine');
  if (db.length) { const ts = db.map(r => r.item.at).filter(Boolean).sort();
    rows.push([`DARB (Abu Dhabi tolls) · ${db.length} trip${db.length === 1 ? '' : 's'}<br><small style="color:#5B6476">${D().dt(ts[0])} – ${D().dt(ts[ts.length - 1])} · toll + admin + VAT</small>`, 'AED ' + money(db.reduce((t, r) => t + r.net - r.paid, 0))]); }
  if (pk.length) { const ts = pk.map(r => r.item.at).filter(Boolean).sort();
    rows.push([`Parking · ${pk.length}<br><small style="color:#5B6476">${D().dt(ts[0])} – ${D().dt(ts[ts.length - 1])} · paid through Salik + admin + VAT</small>`, 'AED ' + money(pk.reduce((t, r) => t + r.net - r.paid, 0))]); }
  if (sk.length) { const ts = sk.map(r => r.item.at).filter(Boolean).sort(), det = acc ? (acc.salik || []).filter(s => sk.some(r => r.item.id === s.id)) : [];
    const sum = k => money(det.reduce((t, r) => t + Number(r[k] || 0), 0));
    rows.push([`Salik · ${sk.length} trip${sk.length === 1 ? '' : 's'}<br><small style="color:#5B6476">${D().dt(ts[0])} – ${D().dt(ts[ts.length - 1])}${det.length ? ` · trips ${sum('amount')} + admin ${sum('admin_fee')} + VAT ${sum('vat')}` : ''}</small>`, 'AED ' + money(sk.reduce((t, r) => t + r.net - r.paid, 0))]); }
  if (fn.length) { const det = acc ? (acc.fines || []).filter(f => fn.some(r => r.item.id === f.id)) : [], sum = k => money(det.reduce((t, r) => t + Number(r[k] || 0), 0));
    rows.push([`Traffic fines · ${fn.length}<br><small style="color:#5B6476">${det.length ? `fine ${sum('fine_amount')} + RTA fee ${sum('rta_fee')} + admin ${sum('admin_fee')} + VAT ${sum('vat')}` : ''}</small>`, 'AED ' + money(fn.reduce((t, r) => t + r.net - r.paid, 0))]); }
  if (L.onAccount > 0.005) rows.push(['Advance / on account', '− AED ' + money(L.onAccount)]);
  return rows;
}
const MAIL_TITLE = { mileage: 'Your mileage is above the allowance', paylink: 'Payment for your reservation', expiring: 'Your rental ends today', overdue: 'Rental return overdue', renewal: 'Your rental renewal', balance: 'Outstanding balance', closing: 'Final invoice', receipt: 'Payment received', pickup: 'Your reservation', welcome: 'Welcome to Premium Car Rentals', greeting: 'Warm greetings', custom: '' };
// the customer's secure payment page (/pay/): pay by card through the link, update the card, or send a bank-transfer /
// payment receipt. One link per rental (a new one replaces the old); made when the message is sent.
async function payPageUrl(x, renewalId) {
  const r = await API.call('ra_pay_request_link', { p_id: x.id, p_renewal: renewalId || null, p_days: 14 });
  return { url: new URL(global.PCR.ROOT + 'pay/', location.href).href + '#k=' + r.key, expires_at: r.expires_at };
}
const payCta = (pg, amount) => ({ url: pg.url, amount, label: amount ? `Pay AED ${amount} now` : 'Pay now', note: 'Secure payment page: pay by card, let us charge your card on file, update your card details, or send a bank-transfer receipt' });
// the rich e-mail body (same layout as the refund e-mail) from the message text the user checked
function mailBody(x, kind, key, body, subject, acc, pg) {
  const L = ledgerOf(x, kind), v = x.vehicle || {}, c = x.customer || {}, s = settings();
  let lines = String(body || '').replace(/\r/g, '').split('\n');
  const end = lines.findIndex(l => /^\s*(kind regards|best regards|regards|thanks & regards|thank you,?)\s*,?\s*$/i.test(l));
  if (end >= 0) lines = lines.slice(0, end);
  let first = titleName(c.name).split(' ').slice(0, 3).join(' ');
  lines = lines.filter(l => { if (/^\s*greetings from premium car rentals!?\s*$/i.test(l)) return false; const d = /^\s*dear\s+(.+?),\s*$/i.exec(l); if (d) { first = d[1]; return false; } return !/^\s*(•|total due:)/i.test(l); });
  const ps = lines.join('\n').split(/\n{2,}/).map(p => p.trim()).filter(Boolean);
  // the detail cards go where the text says "the following …:"; the rest of the text follows the cards
  const cut = ps.findIndex(p => /:\s*$/.test(p)), intro = cut >= 0 ? ps.slice(0, cut + 1) : ps.slice(0, 1), after = cut >= 0 ? ps.slice(cut + 1) : ps.slice(1);
  const bal = Math.max(L.balance, 0), last = L.pays.filter(p => p.status === 'posted').slice(-1)[0];
  const money3 = ['balance', 'closing', 'overdue', 'renewal'].includes(key);
  const mu = key === 'mileage' ? mileUse(x) : null;   // v124
  const amount = mu ? '' : key === 'paylink' && pg ? money(pg.amount) : key === 'receipt' ? (last ? money(last.amount) : '') : key === 'renewal' && x.pending_renewal ? money(bal || x.pending_renewal.total) : money3 && bal > 0.005 ? money(bal) : '';
  const ref = x.agreement_no || x.contract_no || x.res_no;
  const cards = [{ title: kind === 'agreement' ? 'Rental details' : 'Reservation details', rows: [['Rental contract no.', `<span style="font-family:Consolas,Menlo,monospace;">${esc(ref)}</span>`],
    ...(mu ? mileCars(mu, true).map(t => ['Vehicle', esc(t)]) : [['Vehicle', esc(`${[v.make, v.model, v.model_year].filter(Boolean).join(' ')}${v.plate ? ' · ' + v.plate : ''}`)]]), [mu ? 'Rental period' : 'Period', esc(`${D().dt(x.open_at)} – ${D().dt(x.close_at)}`)],
    ...(x.returned_at ? [['Returned', esc(D().dt(x.returned_at))]] : []), ...(key === 'receipt' && last ? [['Receipt', esc(last.receipt_no || '')], ['Paid on', esc(D().d8(last.paid_at))]] : [])] }];
  const due = dueRows(L, acc);
  if (mu) {
    cards.push({ title: 'Your mileage', rows: [['Your allowance', mu.monthly ? `${kmN(mu.lim)} km per month (${kmN(mu.day)} km a day)` : `${kmN(mu.day)} km a day`],
      ...(mu.cars.length > 1 ? mu.cars.map(k => [esc(`${k.plate} · ${D().d8(k.from)} – ${D().d8(k.to)}`), `${kmN(k.km)} km`]) : [['Measured', esc(`${D().d8(mu.cars[0].from)} – ${D().d8(mu.to)}`)]]),
      ['Distance driven', `${kmN(mu.used)} km in ${mu.days} day${mu.days === 1 ? '' : 's'}`], ['Your average', `<b>around ${avgTxt(mu)} km a day</b>`], ['Rate for extra mileage', `AED ${money(mu.rate)} + VAT per km`]] });
  }
  if (bal > 0.005 && due.length && key !== 'greeting' && key !== 'welcome' && key !== 'mileage') cards.push({ title: 'Amount due', rows: due, total: ['Total due', 'AED ' + money(bal)] });
  if (key === 'paylink' && pg) cards.push({ title: 'Payment', rows: [['Payment link', 'AED ' + money(pg.amount)]], total: ['To pay now', 'AED ' + money(pg.amount)] });
  const link = pg && key !== 'mileage' && (bal > 0.005 || key === 'paylink') ? pg : null;
  const html = D().mailCard({ first, title: MAIL_TITLE[key] != null ? MAIL_TITLE[key] || subject : subject, amount, amountNote: mu ? `Your average is around *${avgTxt(mu)} km a day*. Your allowance is *${kmN(mu.day)} km a day*.` : key === 'receipt' ? 'Thank you for your payment' : amount ? (x.close_at && key !== 'closing' ? `Rental ${esc(ref)}` : 'Total amount due') : '',
    chip: mu ? mu.cars.map(k => `${k.plate}${k.name ? ' · ' + k.name : ''}`).join('  +  ') : v.plate ? `${v.plate} · ${[v.make, v.model].filter(Boolean).join(' ')}` : '', intro, cards,
    pay: link ? (link.provider ? Object.assign(payCta(link, money(link.amount)), { note: 'Secure card payment through our online payment provider' }) : payCta(link, money(bal))) : null,
    paras: after,
    note: mu ? 'This e-mail is for your information only, to help you plan the rest of your rental.' : bal > 0.005 ? 'If you have already paid, please ignore this reminder and accept our thanks. Questions about any charge? Simply reply to this e-mail.' : '',
    sign: (global.PCRMailSig && PCRMailSig.sign()) || { name: s.sign_name, title: s.sign_title } });
  return { html, link };
}
// one place that opens an e-mail in Outlook (local helper) or downloads the .eml
async function openEml(mail, files) {
  const s = settings(), inline = (await mailLogo()) || [];
  if (mail.to && !Contact.mail(mail.to).ok) { const a = await Contact.email({ email: mail.to, customerId: mail.customerId, name: mail.customer, where: 'Rentals' }); if (a) mail.to = a; }   // v118
  const eml = D().eml({ from: s.from, to: mail.to, cc: String(s.cc || '').split(/[;,]/).map(y => y.trim()).filter(Boolean), subject: mail.subject, html: mail.html, text: mail.text }, inline, files || []);
  const name = `${mail.name || mail.subject}`.replace(/[\\/:*?"<>|]/g, '_').slice(0, 90) + '.eml', blob = new Blob([eml], { type: 'message/rfc822' });
  let opened = false; try { const r = await fetch('http://127.0.0.1:8765/open?name=' + encodeURIComponent(name), { method: 'POST', body: blob }); opened = r.ok; } catch (e) { opened = false; }
  if (!opened) saveBlob(blob, name);
  return opened;
}
const Contact = global.PCR.Contact;   // v118: a wrong number is shown and corrected before sending
const waNumber = c => { const w = String(c.whatsapp || '').replace(/\D/g, ''), m = String(c.mobile || '').replace(/\D/g, ''); return Contact.phone(w).ok ? Contact.phone(w).num : Contact.phone(m).ok ? Contact.phone(m).num : w || m; };
async function composeMessage(x, kind, tplKey, opts = {}) {
  if (global.PCRMailSig && !(await PCRMailSig.ensure())) return;   // each user's own signature, set once
  const c = x.customer || {}, isAgr = kind === 'agreement';
  if (isAgr) await Svc.load();
  const over = isAgr && x.status === 'open' && (mileUse(x) || {}).over;
  const keys = isAgr ? [...(over ? ['mileage'] : []), 'expiring', 'overdue', 'renewal', 'balance', 'closing', 'receipt', 'welcome', 'greeting', 'custom'] : ['pickup', 'paylink', 'balance', 'receipt', 'welcome', 'greeting', 'custom'];
  let key = tplKey && keys.includes(tplKey) ? tplKey : isAgr ? (x.status === 'closed' ? 'closing' : parseTs(x.close_at) < new Date() ? 'overdue' : 'expiring') : 'pickup';
  const vars = msgVars(x, kind), acc = await accountOf(x, kind), link0 = readyLink(acc);
  if (!isAgr) { vars.link_amount = link0 ? money(link0.amount) : '—'; vars.pay_url = link0 ? link0.link_url : ''; }   // v93: reservation payment link
  if (isAgr) vars.pay_text = `You can pay securely with the Pay button in this e-mail — by card${link0 ? '' : ' (when the payment link is ready)'}, by updating your card details for us to charge, or by bank transfer with the receipt — or by card at our office.`;
  let hist = []; try { hist = await API.call('ra_messages', { p_kind: kind, p_id: x.id }); } catch (e) { /* history is optional */ }
  Modal.open({ title: `Message ${esc(c.name)}`, sub: `${esc(x.agreement_no || x.res_no)} · prepared here, you check it and press Send`, size: 'wide',
    body: `<div class="ra-form"><div class="ra-grid3"><label class="field"><span>Message</span><select class="select" name="tpl">${keys.map(k => `<option value="${k}" ${k === key ? 'selected' : ''}>${esc(tplOf(k).label)}</option>`).join('')}</select></label>
        <div class="field"><span>Send by</span><div class="ra-seg"><button type="button" class="on" data-ch="email">${icon('mail')}E-mail</button><button type="button" data-ch="whatsapp">${icon('whatsapp')}WhatsApp</button></div></div>
        <label class="field"><span data-rcl>To (e-mail)</span><input class="input" name="to" value="${esc(U.emailTo(c.email || (x.company && x.company.email) || ''))}"></label></div>
      <label class="field" data-subj><span>Subject</span><input class="input" name="subject"></label>
      <label class="field"><span>Message</span><textarea class="input ra-msgbody" name="body" rows="14"></textarea></label>
      <div class="ra-atts" data-atts><span class="muted">Attach:</span>${isAgr ? '<label class="ra-chk"><input type="checkbox" data-att="statement">Statement (ledger)</label><label class="ra-chk"><input type="checkbox" data-att="invoices">Open invoices</label><label class="ra-chk"><input type="checkbox" data-att="agreement">Rental agreement</label><label class="ra-chk"><input type="checkbox" data-att="receipt">Last receipt</label>' : '<label class="ra-chk"><input type="checkbox" data-att="invoices">Invoice</label><label class="ra-chk"><input type="checkbox" data-att="agreement">Rental agreement</label>'}</div>
      <small class="muted" data-wanote hidden>WhatsApp opens with this text ready to send. Files can not be attached automatically — tick them to download them, then drop them into the chat.</small>
      ${hist.length ? `<details class="ra-msghist"><summary>${hist.length} earlier message(s)</summary>${hist.slice(0, 15).map(h => `<div class="mini-item"><div class="grow"><b>${h.channel === 'email' ? 'E-mail' : 'WhatsApp'}</b> · ${esc(tplOf(h.template).label)} · ${when(h.created_at)} · ${esc(h.created_by || '')}<small class="muted" style="display:block">${esc(h.recipient)} · ${esc(h.subject || h.body.slice(0, 90))}</small></div></div>`).join('')}</details>` : ''}</div>`,
    foot: `${global.PCRMailSig ? `<button class="btn ghost" id="msgSig" style="margin-right:auto">${icon('edit')}My signature</button>` : ''}<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="msgGo">Open e-mail</button>`,
    onOpen: m => {
      const nm = n => m.querySelector(`[name="${n}"]`); let ch = opts.channel === 'whatsapp' ? 'whatsapp' : 'email';
      const defAtt = { closing: ['statement'], balance: ['statement', 'invoices'], renewal: ['invoices'], receipt: ['receipt'], pickup: [] };
      const fill = () => { const t = tplOf(key); nm('subject').value = fillTpl(t.subject, vars); nm('body').value = fillTpl(t.body, vars); $$('[data-att]', m).forEach(b => { b.checked = (defAtt[key] || []).includes(b.dataset.att); }); };
      const chan = () => { $$('[data-ch]', m).forEach(b => b.classList.toggle('on', b.dataset.ch === ch)); $('[data-subj]', m).hidden = ch !== 'email'; $('[data-wanote]', m).hidden = ch !== 'whatsapp';
        $('[data-rcl]', m).textContent = ch === 'email' ? 'To (e-mail)' : 'To (WhatsApp number)'; nm('to').value = ch === 'email' ? U.emailTo(c.email || (x.company && x.company.email) || '') : waNumber(c); $('#msgGo', m).textContent = ch === 'email' ? 'Open e-mail' : 'Open WhatsApp'; };
      fill(); chan();
      const live = Contact.attach(nm('to'), { kind: () => ch, customerId: x.customer_id, name: c.name, number: c.whatsapp || c.mobile, email: c.email, where: isAgr ? 'Rentals' : 'Reservations',
        loaded: p => { const was = nm('to').value; if (p.whatsapp && Contact.phone(p.whatsapp).ok) c.whatsapp = p.whatsapp; if (p.email) c.email = p.email; if (ch === 'email' ? !was : !Contact.phone(was).ok) chan(); },
        saved: (k, v) => { c[k] = v; } });
      const sb = $('#msgSig', m); if (sb) sb.onclick = async () => { Modal.close(); await PCRMailSig.editor(); composeMessage(x, kind, key); };
      nm('tpl').onchange = () => { key = nm('tpl').value; fill(); };
      $$('[data-ch]', m).forEach(b => { b.onclick = () => { ch = b.dataset.ch; chan(); live.paint(); }; });
      $('#msgGo', m).onclick = async () => {
        try {
          let to = nm('to').value.trim(); const body = nm('body').value, subject = nm('subject').value;
          if (ch === 'whatsapp') { const p = Contact.phone(to); if (!p.ok) { live.paint(); nm('to').focus(); return Toast.err('The WhatsApp number is not right', p.fix ? `${p.why} — press “Use ${Contact.show(p.fix)}”.` : p.why); } to = p.num; }
          else if (to) { const e = Contact.mail(to); if (!e.ok) { live.paint(); nm('to').focus(); return Toast.err('The e-mail address is not right', to); } to = e.value; }
          const atts = $$('[data-att]', m).filter(b => b.checked).map(b => b.dataset.att), files = await messageFiles(x, kind, atts, acc);
          const owes = isAgr && key !== 'mileage' && ledgerOf(x, kind).balance > 0.005 && x.status !== 'cancelled';
          let pg = null; if (owes) { try { pg = await payPageUrl(x, x.pending_renewal ? x.pending_renewal.id : null); } catch (e) { Toast.warn('No payment page link', e.message); } }
          // v93: a reservation — the provider's payment link of this reservation (ready) is the Pay button / the link in WhatsApp
          if (!isAgr && key === 'paylink') { if (!link0) return Toast.warn('No payment link is ready for this reservation', 'Use “Payment link” on the reservation first.'); pg = { url: link0.link_url, amount: Number(link0.amount), provider: true }; }
          if (ch === 'email') {
            const mb = mailBody(x, kind, key, body, subject, acc, pg);
            const opened = await openEml({ to, subject, html: mb.html, text: body }, files);
            Toast.ok(opened ? 'The e-mail is open in Outlook' : 'The e-mail was downloaded (.eml) — open it to send', to ? 'Check it and press Send.' : 'Add the recipient before sending.');
          } else {
            files.forEach(f => saveBlob(new Blob([f.bytes], { type: f.mime }), f.name));
            const waText = pg && pg.provider ? (body.includes(pg.url) ? body : `${body}\n\n*Pay securely by card* (AED ${money(pg.amount)}): ${pg.url}`) : pg && !body.includes('/pay/') ? `${body}\n\n*Pay securely* (card, card on file, card update or bank transfer): ${pg.url}` : body;
            window.open(`https://wa.me/${to.replace(/\D/g, '')}?text=${encodeURIComponent(waText)}`, '_blank', 'noopener');
            Toast.ok('WhatsApp opened with the message', files.length ? `${files.length} file(s) downloaded to attach.` : 'Check it and press Send.');
          }
          await API.call('ra_message_log', { p_kind: kind, p_id: x.id, p_data: { channel: ch, template: key, recipient: to, subject: ch === 'email' ? subject : '', body, attachments: files.map(f => f.name) } });
          Modal.close();
        } catch (err) { Toast.err(err.message); }
      };
    } });
}
async function messageFiles(x, kind, atts, acc) {
  if (!atts.length) return [];
  const [J, lg, ar] = await Promise.all([pdfLib(), logo(), arabicFont()]);
  const L = ledgerOf(x, kind), out = [], ref = x.agreement_no || x.res_no, pdf = (name, doc) => out.push({ name, mime: 'application/pdf', bytes: new Uint8Array(doc.output('arraybuffer')) });
  if (atts.includes('statement') && kind === 'agreement') pdf(`${ref} statement of account.pdf`, D().settlementPdf(J, x, { logo: lg, ledger: L, account: acc, pay: readyLink(acc) ? { url: readyLink(acc).link_url } : null }));
  const oldBalance = atts.includes('invoices') ? await oldBalanceOf(x) : null;   // v108
  if (atts.includes('invoices')) L.invs.filter(i => i.status === 'issued' && (kind === 'reservation' || Number(i.total) - L.paidInv(i.id) > 0.005)).forEach(i => pdf(`${i.invoice_no}.pdf`, D().invoicePdf(J, i, x, { logo: lg, oldBalance, deposit: depOf(x), paid: L.paidInv(i.id), ref, payments: L.pays.filter(p => p.invoice_id === i.id && p.status === 'posted') })));
  if (atts.includes('agreement')) pdf(`${ref} rental agreement.pdf`, D().agreementPdf(J, x, Object.assign(await agrOpts(x), { brand: true, logo: lg, arabic: ar, officer: settings().officer || '' })).doc);
  if (atts.includes('receipt')) { const p = L.pays.filter(q => q.status === 'posted').slice(-1)[0]; if (p) { const doc = await receiptDoc(J, lg, p, x, L.balance); pdf(`${p.receipt_no || 'receipt'}.pdf`, doc); } }
  return out;
}
async function receiptOf(p) { if (!p.receipt_id) return null; try { return await API.call('ra_receipt_get', { p_receipt: p.receipt_id }); } catch (e) { return null; } }
async function receiptDoc(J, lg, p, x, balance) {   // e-mailed copy: no signature lines
  const rc = await receiptOf(p);
  return D().receiptPdf(J, p, x, { logo: lg, balance, ref: [x.agreement_no, x.res_no].filter(Boolean).join(' / '), receipt: rc, partHead });
}
async function renderReminders(box) {
  let list = []; try { list = await API.call('ra_reminders', {}); } catch (e) { box.innerHTML = ''; return; }
  const K = { expiring: ['t-amber', 'Ends today', 'expiring'], overdue: ['t-rose', 'Overdue — follow up', 'overdue'], balance: ['t-violet', 'Returned · balance due', 'closing'], renewal: ['t-blue', 'Renewal unpaid', 'renewal'], pickup: ['t-teal', 'Pick-up soon', 'pickup'] };
  box.innerHTML = PCRAed.mark(`<h3>${icon('mail')}Messages to send <small class="muted">reminders, follow-ups and balances</small></h3>${list.map(r => { const k = K[r.kind];
    return `<div class="ra-drow" data-${r.agreement_id ? 'magr' : 'mres'}="${r.agreement_id || r.reservation_id}" data-tpl="${k[2]}"><span class="grow"><b>${esc(r.no)} · ${esc(r.customer)}</b><small>${r.at ? dmyhm(r.at) : ''} · <span class="ra-plate">${esc(r.plate || '')}</span>${r.balance ? ` · ${PCRAed.amt(money(r.balance))}` : ''} · ${r.last ? `last ${r.last.channel === 'email' ? 'e-mail' : 'WhatsApp'} ${when(r.last.at)}` : 'nothing sent yet'}</small></span>
      <span class="chip sm ${k[0]}">${k[1]}</span><button type="button" class="btn btn-xs" data-send>Send</button></div>`; }).join('') || '<small class="muted">Nothing to send today.</small>'}`);
  box.onclick = async e => { const row = e.target.closest('[data-magr],[data-mres]'); if (!row || !e.target.closest('[data-send]')) return; e.stopPropagation();
    try { const kind = row.dataset.magr ? 'agreement' : 'reservation', id = Number(row.dataset.magr || row.dataset.mres);
      let x = await API.call('ra_get', { p_kind: kind, p_id: id }); if (kind === 'reservation') { const mo = await API.call('ra_res_money', { p_id: id }); x = Object.assign(x, { invoices: mo.invoices, payments: mo.payments }); }
      await composeMessage(x, kind, row.dataset.tpl); } catch (err) { Toast.err(err.message); } };
}

const fuelOpts = v => Array.from({ length: 21 }, (_, i) => i * 5).map(n => `<option value="${n}" ${Number(v) === n ? 'selected' : ''}>${n}%</option>`).join('');

/* =============================== reservation form =============================== */
// one reservation form for every entry point: Reservations (nothing chosen), Vehicles Center
// (preset.vehicle_id) and Customers Base (preset.customer_id) — same checks, same database function
// vehicle search for the reservation form: the reservation being edited does not block its own vehicle
// (SQL_031; falls back to the older function until that SQL is run)
let vsFor = true;
async function vehSearch(args, skipRes) {
  if (vsFor) { try { return await API.call('ra_vehicle_search_for', Object.assign({ p_skip_res: skipRes || null }, args)); } catch (e) { if (!/could not find|does not exist|schema cache/i.test(e.message)) throw e; vsFor = false; } }
  return API.call('ra_vehicle_search', args);
}
/* ---------- v103: a car booked on another reservation: "Choose here" / "Another car there" ---------- */
// only when every booking in the way is a reservation (a car out on rent can not be swapped) and the car is Available
const swapBlocks = v => (v.conflicts || []).filter(c => c.block);
const swappable = v => v && !v.selectable && !v.salik_missing && v.status === 'available' && can('ra.reservations', 'edit') && swapBlocks(v).length > 0 && swapBlocks(v).every(c => c.kind === 'reservation');
function swapRow(v) {
  if (!swappable(v)) return '';
  const b = swapBlocks(v);
  return `<div class="ra-swap"><span class="ra-swap-t">${icon('calendar')}${b.map(c => `<b>${esc(c.no)}</b> ${esc(titleCase(c.customer || ''))} · ${dmyhm(c.from)} – ${dmyhm(c.to)}`).join('<br>')}</span>
    <button type="button" class="btn btn-xs btn-primary" data-swap-here="${v.id}" title="Use this car here — ${b.length > 1 ? 'those reservations get' : 'that reservation gets'} another free car">Choose here</button>
    <button type="button" class="btn btn-xs" data-swap-there="${v.id}" title="Pick the car for ${esc(b.map(c => c.no).join(', '))}">Another car there</button></div>`;
}
const carName = c => [c.make, c.model, c.model_year].filter(Boolean).join(' ');
// a free car for one reservation, picked from a list (null when closed)
function pickFreeCar(c, take) {
  return new Promise(resolve => {
    let done = false, seq = 0;
    Modal.open({ title: `Another car for ${esc(c.no)}`, sub: `${esc(titleCase(c.customer || ''))} · ${dmyhm(c.from)} – ${dmyhm(c.to)} · cars free for these dates`,
      body: `<div class="ra-search">${icon('search')}<input id="swQ" type="search" placeholder="Plate, make or model…" autocomplete="off"></div><div class="ra-pick ra-swap-list" id="swList">${Skel.lines([34, 34, 34, 34])}</div>`,
      foot: '<button class="btn" data-close>Cancel</button>',
      onOpen: m => {
        const load = async () => { const my = ++seq; const r = await API.call('ra_res_free_vehicles', { p_res: c.id, p_q: $('#swQ', m).value.trim() }).catch(e => ({ err: e.message })); if (my !== seq) return;
          const box = $('#swList', m); if (r.err) { box.innerHTML = PCRAed.mark(`<div class="ra-err">${esc(r.err)}</div>`); return; }
          box._l = r.vehicles; box.innerHTML = PCRAed.mark(r.vehicles.map(x => `<button type="button" class="ra-item" data-sw="${x.id}"><span class="ra-plate">${esc(x.plate)}</span><span><b>${esc(carName(x))}</b><small>${esc([x.color, x.body_type].filter(Boolean).join(' · '))}</small></span>${x.rank === 0 ? '<span class="chip t-green">same model</span>' : ''}</button>`).join('')
            || '<div class="ra-empty">No free car for these dates.</div>');
          if (r.no_tag) box.insertAdjacentHTML('beforeend', PCRAed.mark(`<div class="ra-empty">${icon('tag')}${r.no_tag} available car${r.no_tag === 1 ? ' is' : 's are'} not listed: Salik tag missing.</div>`)); };
        let tm; $('#swQ', m).oninput = () => { clearTimeout(tm); tm = setTimeout(load, 250); }; load();
        $('#swList', m).onclick = e => { const b = e.target.closest('[data-sw]'); if (!b) return; done = true; const car = $('#swList', m)._l.find(x => String(x.id) === b.dataset.sw); Modal.close(); resolve(car); };
        setTimeout(() => $('#swQ', m).focus(), 50);
      } });
    const wrap = $('#modalWrap'); const obs = new MutationObserver(() => { if (wrap.hidden) { obs.disconnect(); if (!done) resolve(null); } }); obs.observe(wrap, { attributes: true, attributeFilter: ['hidden'] });
  });
}
// gives the reservation(s) in the way another car; true when the car is free for this reservation now
async function swapCar(v, mode) {
  const blocks = swapBlocks(v), plan = [];
  try {
    for (const c of blocks) {
      let car;
      if (mode === 'pick') { car = await pickFreeCar(c, v); if (!car) return false; }
      else { const r = await API.call('ra_res_free_vehicles', { p_res: c.id, p_q: '' }); car = r.vehicles[0];
        if (!car) { Toast.err(`No other car is free for ${c.no}`, `${dmyhm(c.from)} – ${dmyhm(c.to)} — choose another car here.`); return false; } }
      plan.push({ c, car });
    }
    const ok = await Modal.confirm(`Use ${esc(v.plate)} here?`, `<div class="ra-swap-plan">${plan.map(({ c, car }) => `<div><b>${esc(c.no)}</b> ${esc(titleCase(c.customer || ''))}<small>${dmyhm(c.from)} – ${dmyhm(c.to)}</small>
        <span class="ra-swap-arrow"><span class="ra-plate">${esc(v.plate)}</span> → <span class="ra-plate">${esc(car.plate)}</span> ${esc(carName(car))}</span></div>`).join('')}</div>
        <p class="muted" style="margin:10px 0 0">The agreed rate of ${plan.length > 1 ? 'those reservations' : 'that reservation'} stays the same; its history shows the change.</p>`, plan.length > 1 ? 'Change the cars' : 'Change the car');
    if (!ok) return false;
    for (const { c, car } of plan) {
      const r = await API.call('ra_res_move_vehicle', { p_res: c.id, p_vehicle: car.id });
      Toast.ok(`${r.res_no} now has ${r.new_plate}`, `${titleCase(r.customer || '')} · ${r.old_plate} is free for this reservation`);
    }
    S.res = null; S.resAll = null;   // lists reload with the new cars
    return true;
  } catch (e) { Toast.err('The car was not changed', e.message); return false; }
}
/* ---------- v136: the photo of the car and the plate as on the car ----------
   The photos (PNG 800 × 800, transparent, used as they were sent) are kept once: website/site/cars/<make>-<model>-<year>.png, for PRS and the website.
   A car gets the photo of its make, model and model year; without that year the nearest one. A model without a photo shows the drawing (CAR_DUMMY).
   New photo: put the file there, add it below and to website/site/cars/photos.json. */
const flatName = x => String(x || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const CAR_PICS = 'hyundai-accent 2023 2024|hyundai-creta 2023 2024|hyundai-stargazer 2025|hyundai-tucson 2024|jaecoo-j5 2027|kaiyi-e5-luxury 2024|kaiyi-x3-pro 2024 2026|kaiyi-x7 2024|kia-k5 2023|kia-pegas 2022 2024 2025|kia-picanto 2022 2023|kia-sportage 2022 2023|mazda-3 2026|mazda-6 2023|mazda-cx5 2024 2026|mg-gt 2024|mg-mg3 2025 2026|mg-zs 2025|nissan-kicks 2024|nissan-sunny 2022 2023 2024 2025|omoda-c5 2027|renault-duster 2025|renault-koleos-suv 2024|toyota-camry 2026|toyota-corolla-cross 2023 2025|toyota-fortuner 2024 2025|toyota-raize 2022 2023|toyota-yaris 2023 2026'
  .split('|').map(x => { const [k, ...y] = x.split(' ');
    // names written another way in the Vehicles Center: MG 3 / MG3, E5 / E5 Luxury, Koleos / Koleos SUV
    return { k, y: y.map(Number), a: [flatName(k), flatName(k).replace(/^mgmg/, 'mg'), flatName(k).replace(/luxury$|suv$/, '')] }; });
function carPic(v) {
  const mk = flatName(v && v.make), md = flatName(v && v.model); if (!md) return null; const full = md.startsWith(mk) ? md : mk + md;
  const hit = CAR_PICS.map(c => [c, Math.max(...c.a.map(a => (full === a || (full.startsWith(a) && !/^\d/.test(full.slice(a.length))) ? a.length : 0)))]).filter(x => x[1]).sort((a, b) => b[1] - a[1])[0]; if (!hit) return null;
  const y = Number(v.model_year) || Math.max(...hit[0].y), year = hit[0].y.slice().sort((a, b) => Math.abs(a - y) - Math.abs(b - y) || b - a)[0]; return { src: `../website/site/cars/${hit[0].k}-${year}.png`, year };
}
(global.PCR = global.PCR || {}).carPhoto = carPic;
const CAR_DUMMY = `<svg class="ra-pic dummy" viewBox="0 0 320 140" role="img" aria-label="No photo yet"><title>No photo yet</title><ellipse cx="160" cy="121" rx="140" ry="7" class="sh"/><path class="bd" d="M22 98c-5-1-8-5-8-11l2-15c1-7 6-11 13-13l45-9 34-23c7-5 15-7 24-7h52c10 0 19 3 27 9l27 20 44 7c13 2 21 9 23 20l2 11c1 6-3 11-9 11h-39a26 26 0 0 0-52 0H104a26 26 0 0 0-52 0z"/><path class="gl" d="M88 52l28-19c5-3 10-5 16-5h20v25zM161 28h22c7 0 14 2 19 7l21 18h-62z"/><path class="ln" d="M156 58v36M22 74h16M282 70h18M168 66h12"/><g class="wh"><circle cx="78" cy="99" r="20"/><circle cx="233" cy="99" r="20"/></g><g class="hb"><circle cx="78" cy="99" r="9"/><circle cx="233" cy="99" r="9"/></g></svg>`;
const carImg = v => { const p = carPic(v); return p ? `<span class="ra-pic ph"><img src="${p.src}" alt="${esc(carTitle(v))}" title="Photo of the model ${p.year}" width="800" height="800" decoding="async"></span>` : CAR_DUMMY; };
const EMI = { dubai: ['DUBAI', 'دبي'], 'abu dhabi': ['ABU DHABI', 'أبوظبي'], sharjah: ['SHARJAH', 'الشارقة'], ajman: ['AJMAN', 'عجمان'], 'umm al quwain': ['UAQ', 'أم القيوين'], 'ras al khaimah': ['RAK', 'رأس الخيمة'], fujairah: ['FUJAIRAH', 'الفجيرة'] };
const plateD = v => { const e = EMI[String(v.emirate || 'Dubai').toLowerCase()] || EMI.dubai; return v.plate_no ? `<span class="ra-plate ra-plate-d" title="${esc(v.plate)}"><b>${esc([v.plate_code, v.plate_no].filter(Boolean).join(' '))}</b><i><em>${e[0]}</em><em lang="ar">${e[1]}</em></i></span>` : `<span class="ra-plate">${esc(v.plate || '')}</span>`; };
const carTitle = v => [v.make, v.model, v.model_year].filter(Boolean).map(x => /[a-z]/.test(x) || String(x).length < 4 || /\d/.test(x) ? x : titleCase(x)).join(' ').replace(/^(\S+) \1/i, '$1 $1');
const niceName = n => (/[a-z]/.test(n || '') ? n : titleCase(n));

/* ---------- v136: one panel for a new reservation, for changing one and for finalising one ----------
   opts.finalize: opened with "Finalise" (the same panel, everything can still be changed); opts.back: Cancel goes back to the reservation.
   Extra charges, discount, free days, company, drivers and notes open on the same page; questions are asked inside the panel (inPanel). */
async function resForm(id, preset = {}) {
  let r = null, MO = null;
  if (id) { if (preset.back || preset.finalize) Panel.loading('calendar'); [r, MO] = await Promise.all([API.call('ra_get', { p_kind: 'reservation', p_id: id }), API.call('ra_res_money', { p_id: id }).catch(() => null)]); }
  const now = new Date(); now.setMinutes(0, 0, 0); now.setHours(now.getHours() + 1);
  // v104: in the form the closing is the end of the PAID days; the free days come after it (saved: close_at = the end of the whole contract)
  const F = r ? { vehicle: r.vehicle, customer: r.customer, company: r.company, drivers: r.drivers.slice(), open_at: String(r.open_at).slice(0, 16), free: Number(r.free_days) || 0,
      close_at: Number(r.free_days) ? addDays(String(r.close_at).slice(0, 16), -Number(r.free_days)).slice(0, 16) : String(r.close_at).slice(0, 16),
      rate_basis: r.rate_basis, rate: r.rate, rateTouched: true, basisTouched: true, deposit: r.deposit, extras: r.extras.map(x => (Number(x.amount) < 0 ? Object.assign({}, x, { discount: true }) : x)), km_out: r.km_out, fuel_out: r.fuel_out, notes: r.notes, status: r.status, kmTouched: true, fuelTouched: true,
      pol: { km_limit_daily: r.km_limit_daily, km_limit_month: r.km_limit_month, extra_km_rate: r.extra_km_rate, fuel_rate: r.fuel_rate }, polSaved: { km_limit_daily: r.km_limit_daily, km_limit_month: r.km_limit_month, extra_km_rate: r.extra_km_rate, fuel_rate: r.fuel_rate } }
    : { vehicle: null, customer: null, company: null, drivers: [], free: 0, open_at: localIso(now), close_at: addDays(localIso(now), 1), rate_basis: 'day', rate: null, rateTouched: false, basisTouched: false, deposit: null, extras: [], km_out: null, fuel_out: 100, notes: '', status: 'pending', pol: null, polSaved: null };
  const rateOk = can('ra.rates', 'edit');
  if (F.customer && !F.customer.gender) F.customer = Object.assign({}, F.customer, { gender: await liveGender(F.customer.id) });
  const canCust = cuForm() && cuForm().can('add'), canComp = cuForm() && cuForm().canCompany('add'), canFin = can('ra.agreements', 'add'), ro = rateOk ? '' : 'readonly';
  const sec = (ico, title, body, right = '', cls = '') => `<section class="rf-sec ${cls}"><h3>${icon(ico)}<span>${title}</span>${right}</h3>${body}</section>`;
  const aed = (name, attr = '') => `<span class="rf-u"><i>${PCRAed.SYM}</i><input class="input" type="number" step="0.01" min="0" name="${name}" ${attr}></span>`, km = (name, attr = '') => `<span class="rf-u km"><input class="input" type="number" min="0" name="${name}" ${attr}><i>km</i></span>`;
  const more = (k, ico, label) => `<button type="button" class="rf-more" data-more="${k}" aria-expanded="false">${icon(ico)}<span>${label}</span><i data-moren="${k}"></i></button>`;
  const dr = Panel.open(`<div class="dr-head rf-head"><div class="dr-id"><span class="avatar">${icon('t-cal-plus')}</span><div style="min-width:0"><h2 id="rfTitle"></h2><p id="rfSub"></p></div></div>
      <label class="rf-status" title="Status of the reservation"><i></i><select name="status" aria-label="Status"><option value="pending">Pending</option><option value="confirmed">Confirmed</option></select></label>
      <button class="icon-btn ghost close" data-close aria-label="Close">${icon('x')}</button></div><div class="dr-body ra-form rfx">
    ${sec('t-car', 'Vehicle selection', `<div id="raVehSel"></div><div id="raRepl"></div>
      <div class="ra-search" id="raVehBox">${icon('t-search')}<input id="raVehQ" type="search" placeholder="Type the plate number, e.g. 43723 or V 43723…" autocomplete="off" aria-label="Plate number"></div>
      <div class="ra-pick" id="raVehList"></div><div id="raConf"></div>`, `<button type="button" class="btn btn-sm rf-r" data-unset="vehicle" id="rfChange" hidden>${icon('t-search')}Change vehicle</button>`)}
    ${sec('t-calendar', 'Rental period', `<div class="rf-when"><div class="field"><span>Pickup</span><span class="rf-dt"><input class="input" type="datetime-local" name="open_at" value="${F.open_at}"><span class="rf-tm"><select data-tm aria-label="Pickup time, choose from a list" tabindex="-1"></select></span></span></div><span class="rf-arrow">${icon('arrow-right')}</span>
        <div class="field"><span>Return</span><span class="rf-ret"><input class="input" type="date" name="close_date" aria-label="Return date" value="${String(F.close_at).slice(0, 10)}"><span class="rf-lock" data-ctime title="The return time is always the pickup time: one rental day = 24 hours">${icon('t-clock')}<b>${hm12(F.open_at)}</b><select data-tm aria-label="Return time (the same as the pickup time)"></select></span></span></div></div>
      <div class="rf-len"><div class="rf-seg" role="group" aria-label="Quick length">${[[1, '1 day'], [3, '3 days'], [7, '1 week'], [30, '1 month']].map(([n, l]) => `<button type="button" data-len="${n}">${l}</button>`).join('')}</div><span class="rf-dur" id="raDur"></span></div>`, '<span id="rfCat"></span>')}
    ${sec('t-gauge', 'Opening mileage &amp; fuel', `<div class="rf-kmf"><label class="field"><span>Opening mileage</span>${km('km_out')}<small class="ra-src" id="raKmSrc"></small></label>
        <div class="field"><span>Opening fuel</span><span class="rf-fuel"><span class="rf-tank" role="group" aria-label="Fuel level">${icon('fuel')}${[20, 40, 60, 80, 100].map(n => `<button type="button" data-fuelbar="${n}" title="${n}%" aria-label="${n}%"><i></i></button>`).join('')}</span><select class="select" name="fuel_out" aria-label="Opening fuel">${fuelOpts(F.fuel_out)}</select></span><small class="ra-src" id="raFuelSrc"></small></div></div>`)}
    ${sec('t-coins', 'Rate &amp; charges', `<div class="ra-grid3"><label class="field"><span>Rate per</span><select class="select" name="rate_basis"><option value="day">Day</option><option value="week">Week</option><option value="month">Month (30 days)</option></select></label>
        <label class="field"><span>Agreed rate (excl. VAT)</span>${aed('rate', ro)}<small id="raRateHint"></small></label><label class="field"><span>Security deposit</span>${aed('deposit')}<small id="raDepHint"></small></label></div>
      <div class="rf-mores">${more('extras', 't-plus', 'Extra charges')}${rateOk ? more('disc', 't-plus', 'Discount') : ''}${more('free', 't-plus', 'Add free day(s)')}</div>
      <div class="rf-box" data-box="extras" hidden><div id="raExtras"></div><div class="ra-presets">${['Delivery', 'Pick-up', 'CDW (Full Insurance)', 'Deposit waiver', 'Child seat', 'Child seat × 2', 'Additional driver', 'Other'].map(x => `<button type="button" class="ra-preset" data-extra="${x}">+ ${x}</button>`).join('')}</div></div>
      <div class="rf-box" data-box="disc" hidden><div id="raDiscs"></div><div class="ra-presets"><button type="button" class="ra-preset disc" data-extra="Discount">+ Another discount</button></div></div>
      <div class="rf-box rf-free" data-box="free" hidden><div class="rf-cnt"><button type="button" data-free="-1" aria-label="One free day less">−</button><input type="number" min="0" max="90" step="1" name="free_days" value="${F.free}" aria-label="Free days"><button type="button" data-free="1" aria-label="One free day more">+</button></div>
        <div class="rf-picks">${[0, 1, 2, 3, 5, 7].map(n => `<button type="button" data-freeset="${n}">${n || 'None'}</button>`).join('')}</div><small class="muted" data-freehint>Added after the return date at no charge. A free-days invoice (${PCRAed.amt('0')}) shows them.</small></div>
      <div id="raDepSrc" class="ra-depsrc"></div>`)}
    ${sec('road', 'Mileage allowance', `<div class="ra-policy"><label class="field"><span>Per 24 hours</span>${km('km_limit_daily', ro)}</label><label class="field"><span>Per 30 days</span>${km('km_limit_month', ro)}</label><label class="field"><span>Excess / km</span>${aed('extra_km_rate', ro)}</label><label class="field"><span>Fuel / 5%</span>${aed('fuel_rate', ro)}</label></div>
      <small class="muted" id="raAllow"></small>`)}
    ${sec('t-user', 'Customer selection', `<div id="raCustSel"></div>
      <div class="ra-search" id="raCustBox">${icon('t-search')}<input id="raCustQ" type="search" placeholder="Search by name, phone, Emirates ID or passport" autocomplete="off" aria-label="Find the customer"></div>
      <div class="ra-pick" id="raCustList"></div>
      <div class="rf-mores">${more('comp', 't-building', '+ Company')}${more('drv', 't-user-plus', '+ Additional driver')}${more('notes', 't-doc', '+ Notes')}</div>
      <div class="rf-box" data-box="comp" hidden><div id="raCompSel"></div><div class="rf-find" id="raCompBox"><div class="ra-search">${icon('t-search')}<input id="raCompQ" type="search" placeholder="Search the company by name or TRN" autocomplete="off" aria-label="Find the company"></div>${canComp ? `<button type="button" class="btn btn-sm" id="raNewComp">${icon('t-plus')}New company</button>` : ''}</div><div class="ra-pick" id="raCompList"></div><small class="muted">Optional. The agreement and the invoice are made out to the company.</small></div>
      <div class="rf-box" data-box="drv" hidden><div id="raDrvSel"></div><div class="rf-find"><div class="ra-search">${icon('t-search')}<input id="raDrvQ" type="search" placeholder="Search the additional driver" autocomplete="off" aria-label="Find the additional driver"></div>${canCust ? `<button type="button" class="btn btn-sm" id="raNewDrv">${icon('t-plus')}New driver</button>` : ''}</div><div class="ra-pick" id="raDrvList"></div></div>
      <div class="rf-box" data-box="notes" hidden><label class="field"><span>Notes / remarks (printed on the agreement)</span><textarea class="input" name="notes" rows="2">${esc(F.notes || '')}</textarea></label></div>`,
      canCust ? `<button type="button" class="btn btn-sm rf-r" id="raNewCust">${icon('t-plus')}New customer</button>` : '')}
  </div>`, `<div class="rf-sum" id="raSum"></div><div class="rf-btns"><button class="btn" ${preset.back || preset.finalize ? 'data-rfback' : 'data-close'}>${preset.back || preset.finalize ? 'Back' : 'Cancel'}</button><span class="spacer"></span><button class="btn rf-save" id="raSave">Save reservation</button>${canFin ? `<button class="btn btn-primary" id="raSaveFin">${icon('t-check')}Save &amp; finalise</button>` : ''}</div>`, true);
  dr.classList.add('rf');
  const heading = () => { $('#rfTitle', dr).textContent = !id ? 'New reservation' : preset.finalize ? `Finalise ${r.contract_no || r.res_no}` : `Edit ${r.res_no}`; $('#rfSub', dr).textContent = !id ? '' : preset.finalize ? 'Check everything, change what is needed, then finalise' : r.contract_no || ''; };
  heading();
  // the sections that open on the same page
  const boxOpen = k => { const b = $(`[data-box="${k}"]`, dr); return !!b && !b.hidden; };
  const box = (k, on) => { const b = $(`[data-box="${k}"]`, dr), m = $(`[data-more="${k}"]`, dr); if (!b || !m) return; b.hidden = !on; m.classList.toggle('on', on); m.setAttribute('aria-expanded', on); };
  let busy = false;   // v141: saving or finalising THIS form (never a mark on the panel: the next panel is a copy of it)
  const FL = { part: false, cary: false };   // questions already answered with yes
  // a question inside the panel (never over the whole page) → true / false
  const inPanel = (o) => new Promise(resolve => {
    const w = document.createElement('div'); w.className = 'rf-pop'; w.setAttribute('role', 'alertdialog'); w.setAttribute('aria-modal', 'true'); w.setAttribute('aria-label', String(o.title).replace(/<[^>]+>/g, ''));
    w.innerHTML = PCRAed.mark(`<div class="rf-pop-c ${o.wide ? 'wide' : ''}"><div class="rf-pop-h"><span class="rf-pop-i ${o.tone || ''}">${icon(o.ico || 'info')}</span><h3>${o.title}</h3></div><div class="rf-pop-b">${o.body}</div><div class="rf-pop-f"><button type="button" class="btn" data-no>${o.no || 'Go back'}</button><span class="spacer"></span><button type="button" class="btn btn-primary" data-yes>${o.ok || 'OK'}</button></div></div>`);
    const was = document.activeElement, end = v => { document.removeEventListener('keydown', key, true); w.remove(); if (was && was.isConnected && was.focus) was.focus({ preventScroll: true }); resolve(v); };
    const key = e => { if (e.key !== 'Escape' || !$('#modalWrap').hidden) return; if (!w.isConnected) return document.removeEventListener('keydown', key, true); if ([...dr.querySelectorAll('.rf-pop')].pop() !== w) return; e.preventDefault(); e.stopImmediatePropagation(); if (!w.dataset.busy) end(false); };
    document.addEventListener('keydown', key, true); dr.append(w);
    w.addEventListener('mousedown', e => { if (e.target === w && !w.dataset.busy) end(false); });
    $('[data-no]', w).onclick = () => end(false); $('[data-yes]', w).onclick = () => (o.run ? o.run(w, end) : end(true));
    if (o.onOpen) o.onOpen(w); $('[data-yes]', w).focus();
  });
  // read as on the design while nothing is typed: "30 Dec 2026", "24,580 km", "AED 150.00" (only shown so, the value itself stays as entered)
  const face = () => { if (!$('#raDur', dr)) return;
    $$('.rf-when input[type="date"]', dr).forEach(i => { if (i.value) i.dataset.d = U.fmtDate(i.value); else delete i.dataset.d; });
    $$('.rf-u', dr).forEach(u => { const i = $('input', u), n = Number(i.value); if (i.value === '' || !Number.isFinite(n)) return delete u.dataset.f; u.dataset.f = u.classList.contains('km') ? `${n.toLocaleString('en-US')} km` : `AED ${money(n)}`; });
    ['raKmSrc', 'raFuelSrc', 'raRateHint', 'raDepHint', 'raAllow'].forEach(k => { const e = $('#' + k, dr), f = k === 'raAllow' ? $('.ra-policy', dr) : e && e.closest('.field'); if (f) f.title = e.textContent.trim(); });
    const tm = String(F.open_at || '').slice(11, 16); $$('[data-tm]', dr).forEach(x => { if (!x.options.length) x.innerHTML = PCRAed.mark(Array.from({ length: 48 }, (_, k) => `${String(k >> 1).padStart(2, '0')}:${k % 2 ? '30' : '00'}`).map(t => `<option value="${t}">${hm12('2000-01-01T' + t)}</option>`).join(''));
      const own = $('[data-own]', x); if (own && own.value !== tm) own.remove(); if (tm && ![...x.options].some(o => o.value === tm)) x.insertAdjacentHTML('afterbegin', PCRAed.mark(`<option data-own value="${tm}">${hm12('2000-01-01T' + tm)}</option>`)); x.value = tm; }); };
  const faceSoon = () => setTimeout(() => { if (dr.isConnected) face(); }, 0);
  dr.addEventListener('focusout', faceSoon); dr.addEventListener('input', faceSoon);
  dr.addEventListener('change', e => { const t = e.target; if (t.dataset.tm != null && F.open_at) { const i = dr.querySelector('[name="open_at"]'); i.value = `${F.open_at.slice(0, 10)}T${t.value}`; i.dispatchEvent(new Event('input', { bubbles: true })); if (t.closest('.rf-lock')) Toast.show('Pickup and return time are the same', 'info', 'One rental day is 24 hours, so both times were changed.'); } faceSoon(); });
  const q = sel => $(sel, dr), nm = n => dr.querySelector(`[name="${n}"]`);
  nm('rate_basis').value = F.rate_basis; nm('status').value = F.status === 'confirmed' ? 'confirmed' : 'pending';
  const paintStatus = () => { nm('status').closest('.rf-status').classList.toggle('ok', nm('status').value === 'confirmed'); }; paintStatus();
  const paintFuel = () => { const v = Number(nm('fuel_out').value || 0); $$('[data-fuelbar]', dr).forEach(b => { b.firstElementChild.style.width = Math.max(0, Math.min(100, (v - (Number(b.dataset.fuelbar) - 20)) * 5)) + '%'; }); $('.rf-tank', dr).classList.toggle('low', v <= 20); };
  const vehRate = () => F.vehicle ? Number(F.vehicle[{ day: 'rate_daily', week: 'rate_weekly', month: 'rate_monthly' }[F.rate_basis]] || 0) || null : null;
  const endAt = () => (F.free > 0 && F.close_at ? addDays(F.close_at, F.free).slice(0, 16) : F.close_at);
  const autoBasis = () => { const d = calc(F.open_at, F.close_at).days; return d >= 30 ? 'month' : d >= 7 ? 'week' : 'day'; };
  // opening mileage / fuel: the vehicle's last closing reading (or its odometer); the policy from the
  // vehicle, else Settings. Values typed by hand are kept until the vehicle changes.
  function openingDefaults() {
    const v = F.vehicle, last = (v && v.last) || {}, d = settings();
    if (v && !F.kmTouched && last.km != null) F.km_out = last.km;
    if (v && !F.fuelTouched && last.fuel != null) F.fuel_out = last.fuel;
    nm('km_out').value = F.km_out ?? ''; nm('fuel_out').value = String(F.fuel_out ?? 100); paintFuel();
    q('#raKmSrc').innerHTML = PCRAed.mark(F.kmTouched && id ? '' : v ? (last.km != null ? `last reading: ${esc(last.source)}` : '<span class="ra-warn-t">no reading on file, enter it</span>') : '');
    q('#raFuelSrc').textContent = F.fuelTouched && id ? '' : v ? (last.fuel != null ? `last reading: ${last.source}` : 'no fuel reading on file') : '';
    if (!F.pol && v) F.pol = { km_limit_daily: v.km_limit_daily || d.km_day || 200, km_limit_month: v.km_limit_monthly || d.km_month || 4500, extra_km_rate: v.extra_km_rate ?? d.km_rate ?? 0.5, fuel_rate: d.fuel_rate ?? 18.25 };
    if (F.pol) ['km_limit_daily', 'km_limit_month', 'extra_km_rate', 'fuel_rate'].forEach(k => { nm(k).value = F.pol[k] ?? ''; });
    allowText();
  }
  function allowText() {
    const el = q('#raAllow'); if (!el || !F.pol) return;
    const ok = F.open_at && F.close_at && parseTs(F.close_at) > parseTs(F.open_at);
    PCRAed.put(el, ok ? `Allowed for this period: ${allowedKm(F.pol, F.open_at, endAt()).toLocaleString()} km · excess AED ${money(F.pol.extra_km_rate)}/km · fuel AED ${money(F.pol.fuel_rate)} per 5 % missing (+ VAT)` : '');
  }
  // Security deposit: AED 1,000 by default (or the vehicle's own deposit). With a deposit waiver there is no deposit:
  // it is set to 0 and the waiver fee has to be entered instead. Removing the waiver brings the deposit back.
  const DEP_DEFAULT = () => Number(settings().deposit_default || 1000);
  const hasWaiver = () => F.extras.some(x => /w(?:ai|ie|ia)ver/i.test(x.label || '') && !x.discount);
  // v137: remarks written by the form itself: deposit waiver, CDW, replacement car. One line each; what is typed by hand stays.
  // A line that the user deletes is not written again until the choice is made again.
  // v138: Full Insurance has one price for every 30 days of the whole rental (Website → Prices → CDW); it is filled in and follows the dates until somebody types another amount
  let CDW = null, SEAT = null; const isSeat = x => !x.discount && /(child|baby)\s*seat|booster/i.test(x.label || ''), seatN = x => Number((/[x×]\s*(\d)/i.exec(x.label || '') || [])[1] || 1), isCdw = x => !x.discount && /\bcdw\b|full insurance/i.test(x.label || ''), cdwBlocks = R => { R = R || CDW; const ok = R && F.open_at && F.close_at && parseTs(F.close_at) > parseTs(F.open_at); return ok ? Math.max(1, Math.ceil(calc(F.open_at, F.close_at, F.rate_basis, F.rate).days / R.days)) : 1; }, autoFee = x => (isCdw(x) && CDW ? CDW.fee * cdwBlocks() : isSeat(x) && SEAT ? SEAT.fee * cdwBlocks(SEAT) * seatN(x) : null);
  const cdwAuto = () => { F.extras.forEach((x, i) => { const v = x.auto ? autoFee(x) : null; if (v == null || Number(x.amount) === v) return; x.amount = v; const el = q(`[data-xa="${i}"]`); if (el && document.activeElement !== el) el.value = v; }); };
  API.call('ra_cdw_rule', {}).then(r => { CDW = r && r.fee ? r : null; SEAT = r && r.seat && r.seat.fee ? r.seat : null; if (q('#raDur')) { F.extras.forEach(x => { if (x.amount === '' && autoFee(x) != null) x.auto = true; }); summary(); } }).catch(() => { /* SQL_101 not run yet: the amount is typed as before */ });
  const RM = { waiver: /^No Deposit(?: \(.*deposit waiver.*\))?$/i, cdw: /^CDW \(Full Insurance\)(?: - AED .*)?$/i, repl: /^This is replacement vehicle for .*$/i }, rmOff = {}, rmWas = {};
  const aedN = n => { const v = r2(n); return Number.isInteger(v) ? v.toLocaleString('en-US') : money(v); };
  const rmText = k => {
    if (k === 'repl') return RP.on && RP.want ? `This is replacement vehicle for ${carNice(RP.want.label)}${RP.want.vehicle_id && RP.want.plate ? ` (${RP.want.plate})` : ''}` : '';
    const x = F.extras.find(e => !e.discount && (k === 'waiver' ? /w(?:ai|ie|ia)ver/i : /\bcdw\b|full insurance/i).test(e.label || '')); if (!x) return '';
    const n = Number(x.amount), vatT = x.vat === false ? '' : '+VAT'; if (k === 'waiver') return n > 0 ? `No Deposit (AED ${aedN(n)}${vatT} is deposit waiver fee)` : 'No Deposit (deposit waiver)';
    if (!(n > 0)) return 'CDW (Full Insurance)';
    if (CDW && CDW.fee && n % CDW.fee === 0 && n / CDW.fee === cdwBlocks()) return `CDW (Full Insurance) - AED ${aedN(CDW.fee)}${vatT} per ${CDW.days} days`;
    // the amount is for the whole rental: per day / week / month only when it comes out exactly, else for the number of days
    const days = F.open_at && F.close_at && parseTs(F.close_at) > parseTs(F.open_at) ? calc(F.open_at, F.close_at, F.rate_basis, F.rate).days : 0, len = { day: 1, week: 7, month: 30 }[F.rate_basis], u = days / len, per = n / u, fair = u >= 1 && Math.abs(per * 100 - Math.round(per * 100)) < 1e-6;
    return `CDW (Full Insurance) - AED ${fair ? `${aedN(per)}${vatT} per ${F.rate_basis}` : `${aedN(n)}${vatT} for ${days} days`}`;
  };
  function remark(k, add) {      // add = the choice was just made; else an existing line only follows the amount and the period
    const ta = nm('notes'); if (!ta) return; const l = ta.value.split('\n'), i = l.findIndex(x => RM[k].test(x.trim())), t = rmText(k);
    if (!t) { if (i >= 0) l.splice(i, 1); delete rmOff[k]; delete rmWas[k]; } else if (i >= 0) l[i] = t; else { if (rmWas[k] && !add) rmOff[k] = true; if (!add || rmOff[k]) return; while (l.length && !l[l.length - 1].trim()) l.pop(); l.push(t); }
    const v = l.join('\n'); if (t) rmWas[k] = true; if (v === ta.value) return; ta.value = v; F.notes = v; ta.rows = Math.max(2, Math.min(6, v.split('\n').length)); if (v.trim()) box('notes', true); else if (!v) box('notes', false);
  }
  const remarks = add => { remark('waiver', add); remark('cdw', add); remark('repl', add); };
  // v137: this car is given in place of another one (a model, or one certain car) the customer is waiting for → Tools Box › Replacement Cars
  const RP = { on: false, want: null, was: null, row: null, q: '', list: null, seq: 0 };
  const rpSame = (a, b) => JSON.stringify(a && [a.vehicle_id || 0, a.make, a.model, a.year || 0]) === JSON.stringify(b && [b.vehicle_id || 0, b.make, b.model, b.year || 0]);
  function paintRepl() {
    const el = q('#raRepl'); if (!el) return; if (!F.vehicle && !RP.on) { el.innerHTML = ''; return; } const w = RP.want;
    el.innerHTML = PCRAed.mark(`<div class="rf-repl ${RP.on ? 'on' : ''}"><label class="switch"><input type="checkbox" data-rpon ${RP.on ? 'checked' : ''}><i></i><span><b>Replacement car</b><small>${RP.on ? 'Given until the customer’s car is available' : 'Is this car given in place of another one?'}</small></span></label>
      ${!RP.on ? '' : w ? `<div class="rf-rw">${icon('car')}<span><small>Customer waits for</small><b>${esc(carNice(w.label))}${w.plate ? ` <span class="ra-plate">${esc(w.plate)}</span>` : ''}</b></span>${w.free ? `<span class="rf-tag ok">${icon('t-check')}${w.vehicle_id ? 'Available now' : `${w.free} available now`}</span>` : '<span class="rf-tag wait">Not available yet</span>'}<button type="button" class="btn btn-sm" data-rpx>Change</button></div>`
        : `<div class="ra-search">${icon('t-search')}<input id="raReplQ" type="search" autocomplete="off" value="${esc(RP.q)}" placeholder="Which car should the customer have? Model or plate, e.g. Nissan Sunny 2025" aria-label="The car this one replaces"></div><div class="rf-rl" id="raReplList"></div>`}</div>`);
    if (RP.on && !w && RP.list) replList();
  }
  function replList() {
    const el = q('#raReplList'), d = RP.list; if (!el || !d) return; const it = (x, k, i) => `<button type="button" class="ra-item" data-rp${k}="${i}">${k === 'c' ? `<span class="ra-plate">${esc(x.plate)}</span>` : ''}<span><b>${esc(carNice(x.label))}${k === 'm' && !x.year ? ', any year' : ''}</b></span>${k === 'c' ? vehStatusChip(x.status) : `<span class="chip ${x.free ? 't-green' : 't-amber'}">${x.free ? `${x.free} available` : 'none available'}</span>`}</button>`;
    el.innerHTML = PCRAed.mark(d.models.map((x, i) => it(x, 'm', i)).join('') + (d.cars.length ? `<p class="rf-rh">Only this car</p>${d.cars.map((x, i) => it(x, 'c', i)).join('')}` : '') || '<div class="ra-empty">No car found. Type the model (Sunny) or the plate number.</div>');
  }
  let rpT; const replFind = v => { RP.q = v; clearTimeout(rpT); const n = ++RP.seq; if (v.trim().length < 2) { RP.list = null; const el = q('#raReplList'); if (el) el.innerHTML = ''; return; }
    rpT = setTimeout(async () => { try { const d = await API.call('ra_repl_find', { p_q: v.trim() }); if (n !== RP.seq) return; RP.list = d; replList(); } catch (e) { const el = q('#raReplList'); if (el) el.innerHTML = PCRAed.mark(`<div class="ra-err">${/could not find|does not exist|schema cache/i.test(e.message) ? 'Run migrations/SQL_100.sql in Supabase first.' : esc(e.message)}</div>`); } }, 260); };
  // v93: where the deposit comes from — already held in Caryaati, or the deposit still held on one of the customer's
  // closed rentals (transfer). Saved with the reservation (ra_reservation_deposit); a cancelled reservation reverses both.
  const DS = { opts: null, cid: null, cy: { on: false, amount: null, ref: '' }, tr: { on: false, from: null, amount: null }, had: false };
  const OB = { cid: null, pr: null, on: !!(r && r.old_balance_on), skip: new Set((r && r.old_balance_skip) || []), tab: null };   // v108: earlier rentals (old balance, deposit); v124: line by line
  const loadDepSrc = () => (DS.p = loadDep().catch(() => {}));
  async function loadDep() {
    const box = q('#raDepSrc'); if (!box) return;
    if (!F.customer || !can('ra.payments', 'add')) { box.innerHTML = ''; DS.opts = null; return; }
    if (DS.cid !== F.customer.id) {
      DS.cid = F.customer.id;
      try { DS.opts = await API.call('ra_deposit_options', { p_customer: F.customer.id, p_res: id && r && r.customer_id === F.customer.id ? id : null }); }
      catch (e) { DS.opts = null; box.innerHTML = PCRAed.mark(`<small class="muted">${esc(e.message)}</small>`); return; }
      const lk = (DS.opts.links || []).filter(l => l.status === 'active'), cy = lk.find(l => l.kind === 'caryaati'), tr = lk.find(l => l.kind === 'transfer');
      DS.had = !!(cy || tr) || (id && r && (r.customer_id !== F.customer.id));
      DS.cy = { on: !!cy, amount: cy ? Number(cy.amount) : null, ref: cy ? cy.caryaati_ref : '' };
      DS.tr = { on: !!tr, from: tr ? tr.from_agreement_id : null, amount: tr ? Number(tr.amount) : null };
      // v124: a new reservation uses the deposit still held on the customer's closed rental (untick to collect a new one)
      const free = (DS.opts.previous || []), act = DS.opts.active_rental || [];
      if (!id && !cy && !tr && free.length && !act.length && !(Number(DS.opts.on_file) > 0.005)) { DS.tr = { on: true, from: free[0].agreement_id, amount: null }; DS.auto = true; }
    }
    paintDepSrc();
  }
  function paintDepSrc() {
    const box = q('#raDepSrc'), o = DS.opts; if (!box || !o) return;
    const dep = Number(F.deposit || 0);
    if (hasWaiver() || dep <= 0) { box.innerHTML = PCRAed.mark(DS.had ? '<small class="muted">No deposit on this reservation — a Caryaati deposit or transfer on it is removed when you save.</small>' : ''); DS.cy.on = false; DS.tr.on = false; return; }
    const prev = o.previous || [], act = o.active_rental || [], mine = (o.links || []).filter(l => l.status === 'active');
    const heldOther = Math.max(Number(o.held || 0) - mine.reduce((t, l) => t + Number(l.amount), 0), 0);
    const cyAmt = DS.cy.amount != null ? DS.cy.amount : Math.max(dep - heldOther, 0);
    const src = prev.find(p => p.agreement_id === DS.tr.from) || prev[0];
    const trAmt = DS.tr.amount != null ? DS.tr.amount : src ? Math.min(Number(src.held), Math.max(dep - heldOther - (DS.cy.on ? cyAmt : 0), 0)) : 0;
    const part = heldOther + (DS.cy.on ? cyAmt : 0) + (DS.tr.on ? trAmt : 0), covered = part + Math.min(Math.max(Number(o.on_file) || 0, 0), Math.max(dep - part, 0));   // v136: the money on the customer account counts, it moves on saving
    box.innerHTML = PCRAed.mark(`<div class="ra-depsrc-box"><b>Where the deposit comes from</b>
      <label class="ra-chk"><input type="checkbox" data-ds="cy" ${DS.cy.on ? 'checked' : ''}>Deposit available in Caryaati <small class="muted">already paid, held in Caryaati — not collected again</small></label>
      <div class="ra-grid3" ${DS.cy.on ? '' : 'hidden'}><label class="field"><span>Amount held in Caryaati (${PCRAed.SYM})</span><input class="input mono" type="number" step="0.01" min="0" data-ds="cyamt" value="${cyAmt}"></label>
        <label class="field"><span>Caryaati contract no. <small>optional</small></span><input class="input mono" data-ds="cyref" value="${esc(DS.cy.ref || '')}" placeholder="e.g. 18843"></label></div>
      ${prev.length ? `<label class="ra-chk"><input type="checkbox" data-ds="tr" ${DS.tr.on ? 'checked' : ''}>Use the previous deposit <small class="muted">${prev.length} closed rental${prev.length === 1 ? '' : 's'} of this customer still hold${prev.length === 1 ? 's' : ''} a deposit</small></label>
      <div class="ra-grid3" ${DS.tr.on ? '' : 'hidden'}><label class="field"><span>From rental</span><select class="select" data-ds="trfrom">${prev.map(p => `<option value="${p.agreement_id}" ${src && p.agreement_id === src.agreement_id ? 'selected' : ''}>${esc(p.agreement_no)} · held AED ${money(p.held)}${p.returned_at ? ' · returned ' + dmy(p.returned_at) : ''}</option>`).join('')}</select></label>
        <label class="field"><span>Amount to transfer (${PCRAed.SYM})</span><input class="input mono" type="number" step="0.01" min="0" data-ds="tramt" value="${trAmt}"></label></div>${DS.tr.on && src ? prevDepHtml(src, trAmt) : ''}`
      : DS.tr.on ? '<small class="muted">A transfer is on this reservation; it is removed when you save.</small>' : ''}
      ${Number(o.on_file) > 0.005 ? `<small class="muted">${PCRAed.amt(money(o.on_file))} kept on the customer account moves to this reservation by itself when it is saved.</small>` : ''}
      <small class="${covered >= dep - 0.005 ? 'ra-okc' : ''}">Deposit ${PCRAed.amt(money(dep))}${covered > 0.005 ? ` · held / covered ${PCRAed.amt(money(Math.min(covered, dep)))}` : ''} · to collect <b>${PCRAed.amt(money(Math.max(dep - covered, 0)))}</b></small></div>`);
    if (OB.pr) paintPrevBox();
  }
  // the deposit taken over: rental, first receipt, what is left there
  function prevDepHtml(src, amt) {
    const f = depFrom([{ kind: 'moved', from_no: src.agreement_no, from_id: src.agreement_id, amount: amt, on: '', first: (src.from || []).flatMap(o => o.first || []) }]);
    return depFromHtml(f, () => `${esc(src.agreement_no)} returned ${dmy(src.returned_at)}${Number(src.held) - amt > 0.005 ? ` · AED ${money(Number(src.held) - amt)} stays there` : ''}${Number(src.balance) > 0.005 ? ` · <span class="ra-due">${PCRAed.amt(money(src.balance))} is still open there</span>` : ''}`);
  }
  // v108: the customer's earlier rentals — old balance (option: on this rental's invoice) and a deposit still held
  const loadPrevBox = () => (OB.p = loadPrev().catch(() => {}));
  async function loadPrev() {
    const box = q('#raPrevBox'), c = F.customer; if (!box || !c) return;
    if (OB.cid !== c.id) { OB.cid = c.id; OB.pr = null; const same = !!(r && r.customer_id === c.id); OB.on = same ? !!r.old_balance_on : true; OB.skip = new Set((same && r.old_balance_skip) || []); OB.tab = null;   // v124: a new reservation starts with the previous balance on its invoice
      try { OB.pr = await prevRentals(c.id, r && r.agreement_id ? r.agreement_id : null, true, true); } catch (e) { box.innerHTML = ''; return; } }
    if (!OB.pr || !F.customer || F.customer.id !== c.id) return;
    paintPrevBox();
  }
  function paintPrevBox() {
    const box = q('#raPrevBox'), pr = OB.pr; if (!box || !pr) return;
    const pk = obPick(pr, OB.skip), owe = pk.all;
    const closedDep = pr.rentals.filter(o => o.status === 'closed' && Number(o.deposit_held) > 0.005), openDep = pr.rentals.filter(o => o.status === 'open' && Number(o.deposit_held) > 0.005), onFile = Number(pr.on_file) > 0.005 ? Number(pr.on_file) : 0;
    const depTot = r2(closedDep.reduce((t, o) => t + Number(o.deposit_held), 0) + onFile), dep = Number(F.deposit || 0), hasDep = closedDep.length || openDep.length || onFile;
    if (!owe.length && !hasDep) { box.innerHTML = PCRAed.mark(pr.rentals.length ? `<small class="muted">${pr.rentals.length} earlier rental${pr.rentals.length === 1 ? '' : 's'} · nothing outstanding</small>` : ''); return; }
    const tabs = [owe.length && ['bal', 'Previous balance', money(pk.total)], hasDep && ['dep', 'Previous deposit', money(depTot)]].filter(Boolean);
    if (!OB.tab || !tabs.some(t => t[0] === OB.tab)) OB.tab = tabs[0][0];
    const src = DS.opts && DS.tr.on ? (DS.opts.previous || []).find(p => p.agreement_id === DS.tr.from) : null;
    box.innerHTML = PCRAed.mark(`<div class="ra-prevcard"><div class="ra-prevhead"><b>${icon('history')}Previous account</b><div class="ra-minitabs">${tabs.map(t => `<button type="button" data-obtab="${t[0]}" class="${OB.tab === t[0] ? 'on' : ''}">${t[1]}<i>${t[2]}</i></button>`).join('')}</div></div>
      ${OB.tab === 'bal' ? `<label class="ra-chk ra-obon"><input type="checkbox" data-obon ${OB.on ? 'checked' : ''}><span>Add the previous balance to this rental's invoice<small>Untick a line to leave it out. It is paid on the earlier rental, on the same receipt.</small></span></label>
        ${OB.on ? `<div class="ra-obbox">${obPickHtml(pk, OB.skip)}<div class="ra-obt"><span>On this invoice</span><b class="mono">${PCRAed.amt(money(pk.amount))}</b>${pk.left ? `<small>${pk.left} left out · AED ${money(pk.total)} open in all</small>` : ''}</div></div>` : `<small class="muted">${PCRAed.amt(money(pk.total))} stays open on ${owe.map(x => esc(x.o.agreement_no)).join(', ')} and is not mentioned on the invoice.</small>`}`
      : `${closedDep.map(o => { const used = src && src.agreement_id === o.id, p = DS.opts && (DS.opts.previous || []).find(z => z.agreement_id === o.id);
          return `<div class="ra-prevline"><span>Deposit <b>${PCRAed.amt(money(o.deposit_held))}</b> is held on <b class="mono">${esc(o.agreement_no)}</b> (closed ${dmy(o.returned_at || o.close_at)})</span>
            ${p ? `<small>${esc([...new Set((p.from || []).flatMap(z => (z.first || []).map(f => depFirst(f, o.agreement_no))))].slice(0, 3).join(' + '))}</small>` : ''}
            ${dep > 0 && !hasWaiver() ? (DS.opts ? `<label class="ra-chk"><input type="checkbox" data-obdep="${o.id}" ${used ? 'checked' : ''}>Use this deposit for the new rental <small class="muted">moved from ${esc(o.agreement_no)} when you save — not collected again</small></label>` : '') : '<small class="muted">No security deposit on this reservation (deposit waiver).</small>'}</div>`; }).join('')}
        ${openDep.map(o => `<div class="ra-prevline"><span>Deposit <b>${PCRAed.amt(money(o.deposit_held))}</b> is held on the running rental <b class="mono">${esc(o.agreement_no)}</b></span><small class="muted">It stays there while that rental runs.</small></div>`).join('')}
        ${onFile ? `<div class="ra-prevline"><span>Deposit <b>${PCRAed.amt(money(onFile))}</b> on the customer account${DS.opts && DS.opts.on_file_from ? ` <small>from ${esc(DS.opts.on_file_from.no)}</small>` : ''}</span><small class="muted">It moves to this reservation by itself when you save it.</small></div>` : ''}`}</div>`);
    $$('[data-obtab]', box).forEach(b => { b.onclick = () => { OB.tab = b.dataset.obtab; paintPrevBox(); }; });
    const ob = $('[data-obon]', box); if (ob) ob.onchange = () => { OB.on = ob.checked; paintPrevBox(); };
    $$('[data-obk]', box).forEach(cb => { cb.onchange = () => { const y = $('.ra-obbox', box).scrollTop; if (cb.checked) OB.skip.delete(cb.dataset.obk); else OB.skip.add(cb.dataset.obk); paintPrevBox(); const n = $('.ra-obbox', box); if (n) n.scrollTop = y; }; });
    $$('[data-obdep]', box).forEach(cb => { cb.onchange = () => {
      const o = closedDep.find(z => String(z.id) === cb.dataset.obdep);
      if (cb.checked) { DS.tr.on = true; DS.tr.from = o.id; DS.tr.amount = null; DS.cy.on = false; } else if (DS.tr.from === o.id) DS.tr.on = false;
      paintDepSrc(); summary(); }; });
  }
  function depositRule() {
    const inp = nm('deposit'), hint = q('#raDepHint');
    if (hasWaiver()) {
      F.deposit = 0; inp.value = 0; inp.readOnly = true;
      if (hint) hint.innerHTML = '<span class="ra-warn-t">Deposit waiver: no deposit. Enter the waiver fee in the charges.</span>';
      paintDepSrc();
      return;
    }
    inp.readOnly = false;
    if (F.deposit == null || (F.depAuto && !F.depTouched)) { F.deposit = F.vehicle && Number(F.vehicle.deposit_amount) > 0 ? Number(F.vehicle.deposit_amount) : DEP_DEFAULT(); F.depAuto = true; }
    inp.value = F.deposit;
    if (hint) hint.textContent = F.depTouched ? '' : `Standard deposit${F.vehicle && Number(F.vehicle.deposit_amount) > 0 ? ' of this vehicle' : ''}`;
    loadDepSrc();
  }
  function syncRate() {
    if (!F.basisTouched) { F.rate_basis = autoBasis(); nm('rate_basis').value = F.rate_basis; }
    if (!F.rateTouched || !rateOk) F.rate = vehRate();
    const rb = nm('rate'); if (!(F.rateTouched && document.activeElement === rb)) rb.value = F.rate != null ? F.rate : '';   // v123: never rewritten while it is typed ("140." became "140")
    const vr = vehRate();
    q('#raRateHint').innerHTML = PCRAed.mark(F.vehicle ? (vr ? `${F.rate != null && Number(F.rate) !== vr ? '<b>Differs from the</b> vehicle rate' : 'Vehicle rate'} AED ${money(vr)} per ${F.rate_basis}` : `<span class="ra-warn-t">No ${F.rate_basis} rate on the vehicle, enter it</span>`) : 'Choose the vehicle');
    depositRule();
    openingDefaults();
  }
  function paintSel() {
    const v = F.vehicle, c = F.customer;
    q('#raVehSel').innerHTML = PCRAed.mark(v ? `<div class="rf-car ${F.vehicleBad ? 'bad' : ''}" title="${esc([v.color, v.body_type].filter(Boolean).map(titleCase).join(' · '))}${v.color || v.body_type ? ' · ' : ''}Day AED ${money(v.rate_daily)} · Week AED ${money(v.rate_weekly)} · Month AED ${money(v.rate_monthly)}">${carImg(v)}<div class="rf-car-t"><b>${esc(carTitle(v))}</b>${plateD(v)}</div>
      <span class="rf-car-s">${F.vehicleBad ? '<span class="rf-tag bad">Not free</span>' : v.status === 'available' ? `<span class="rf-tag ok">${icon('t-check')}Available</span>` : vehStatusChip(v.status)}${Svc.chip(v.id) ? global.PCR.Service.chip(Svc.of(v.id), true) : ''}</span>
      ${F.vehicleBad ? `<span class="ra-selnote">${esc(F.vehicleBad)}</span>` : ''}</div>` : '');
    q('#rfChange').hidden = !v;
    if (v && !Svc.at) Svc.load().then(() => { if (F.vehicle === v && Svc.chip(v.id) && q('#raVehSel')) paintSel(); });
    const was = id && r && r.vehicle, changed = was && (!v || v.id !== r.vehicle.id);
    q('#raVehSel').insertAdjacentHTML('beforeend', PCRAed.mark(changed ? `<div class="ra-vehswap">${icon('info')}<span>Reserved now: <span class="ra-plate">${esc(r.vehicle.plate)}</span> ${esc([r.vehicle.make, r.vehicle.model].filter(Boolean).join(' '))} — ${v ? 'it becomes <b>available again</b> when you save.' : 'search the vehicle to give instead. It becomes available again when you save.'}</span><button type="button" class="btn btn-xs ghost" data-keepveh="1">Keep ${esc(r.vehicle.plate)}</button></div>` : ''));
    q('#raVehBox').hidden = !!v; if (v) q('#raVehList').innerHTML = ''; paintRepl();
    q('#raCustSel').innerHTML = PCRAed.mark(c ? custCard(c) + genderAsk(c) + '<div id="raPrevBox" class="ra-prevbox"></div>' : '');
    if (c) loadPrevBox();
    q('#raCustBox').hidden = !!c; if (c) q('#raCustList').innerHTML = '';
    q('#raCompBox').hidden = !!F.company; if (F.company) q('#raCompList').innerHTML = '';
    q('#raCompSel').innerHTML = PCRAed.mark(F.company ? `<div class="ra-selected"><b>${icon('building')} ${esc(F.company.name)}</b><span class="muted">${esc([F.company.trn ? 'TRN ' + F.company.trn : '', F.company.trade_licence ? 'licence ' + F.company.trade_licence : '', F.company.email].filter(Boolean).join(' · '))}</span>
      ${c && F.companiesOfCustomer && !F.companiesOfCustomer.some(co => co.id === F.company.id) ? `<button type="button" class="btn btn-xs" data-linkco="1" title="Add the customer to this company in the Customers Base">Link ${esc(c.name.split(' ')[0])} to this company</button>` : c ? '<span class="chip sm t-green">customer belongs to it</span>' : ''}
      <button type="button" class="icon-btn sm ghost" data-unset="company">${icon('x')}</button></div>`
      : (F.companiesOfCustomer || []).length ? `<div class="ra-quick"><small class="muted">Companies of this customer:</small>${F.companiesOfCustomer.map(co => `<button type="button" class="btn btn-xs" data-comp="${co.id}">${icon('plus')}${esc(co.name)}</button>`).join('')}</div>` : '');
    q('#raDrvSel').innerHTML = PCRAed.mark((F.drivers.length ? F.drivers.map((d, i) => d.category !== undefined ? personCard(d, { driver: true, index: i }) : `<span class="ra-tag">${esc(d.name)}<button type="button" data-rmdrv="${i}">×</button></span>`).join('') : '')
      + ((F.ownDrivers || []).filter(d => !F.drivers.some(x => x.id === d.id)).length ? `<div class="ra-quick"><small class="muted">Drivers of this customer:</small>${F.ownDrivers.filter(d => !F.drivers.some(x => x.id === d.id)).map(d => `<button type="button" class="btn btn-xs ghost" data-adddrv="${d.id}">+ ${esc(d.name)}</button>`).join('')}</div>` : ''));
    const exRow = (x, i) => `<div class="ra-extra ${x.discount ? 'disc' : ''}"><input class="input input-sm" data-xl="${i}" value="${esc(x.label)}" aria-label="${x.discount ? 'Reason of the discount' : 'What for'}" placeholder="${x.discount ? 'Discount: reason (e.g. loyal customer)' : 'What for'}"><input class="input input-sm mono" type="number" step="0.01" min="0" data-xa="${i}" value="${x.discount ? (x.amount === '' || x.amount == null ? '' : Math.abs(Number(x.amount))) : (x.amount ?? '')}" aria-label="Amount" placeholder="${x.discount ? 'discount' : '0.00'}" title="${x.discount ? 'Discount amount (taken off the total)' : ''}">
      <label class="ra-chk"><input type="checkbox" data-xv="${i}" ${x.vat === false ? '' : 'checked'}>VAT</label><button type="button" class="icon-btn sm ghost" data-xr="${i}" aria-label="Remove">${icon('x')}</button></div>`;
    const rows = d => F.extras.map((x, i) => (!!x.discount === d ? exRow(x, i) : '')).join('');
    q('#raExtras').innerHTML = PCRAed.mark(rows(false)); q('#raDiscs').innerHTML = PCRAed.mark(rows(true)); if (!F.extras.some(x => x.discount)) box('disc', false);
    summary();
  }
  // money already received on the reservation (finalising shows what is still to collect)
  const hadId = !!id;
  const posted = ((MO && MO.payments) || []).filter(p => p.status === 'posted'), sumOf = k => posted.filter(p => p.kind === k).reduce((t, p) => t + Number(p.amount), 0);
  const paidRent = r2(sumOf('rent')), paidDep = r2(Number((MO && MO.deposit_held) || 0) || sumOf('deposit') - sumOf('deposit_refund'));
  function sums() {
    const ok = F.open_at && F.close_at && parseTs(F.close_at) > parseTs(F.open_at), c = ok ? calc(F.open_at, F.close_at, F.rate_basis, F.rate) : null, rent = c ? c.rent : 0, ex = F.extras.filter(x => Number(x.amount));
    const exNet = r2(ex.reduce((t, x) => t + Number(x.amount), 0)), v = r2(vat(rent) + ex.reduce((t, x) => t + (x.vat === false ? 0 : vat(x.amount)), 0)), dep = hasWaiver() ? 0 : r2(Number(F.deposit || 0)), total = r2(rent + exNet + v);
    // the deposit already held: on this reservation, in Caryaati, on an earlier rental (moved on saving), on the customer account
    let held = paidDep;
    if (DS.opts && dep > 0) { const mine = (DS.opts.links || []).filter(l => l.status === 'active').reduce((t, l) => t + Number(l.amount), 0), other = Math.max(Number(DS.opts.held || 0) - mine, 0), cy = DS.cy.on ? (DS.cy.amount != null ? DS.cy.amount : Math.max(dep - other, 0)) : 0, src = (DS.opts.previous || []).find(p => p.agreement_id === DS.tr.from) || (DS.opts.previous || [])[0];
      const tr = DS.tr.on ? (DS.tr.amount != null ? DS.tr.amount : src ? Math.min(Number(src.held), Math.max(dep - other - cy, 0)) : 0) : 0; held = r2(Math.max(other + cy + tr + Number(DS.opts.on_file || 0), id && !DS.had ? paidDep : 0)); }
    return { c, rent, ex: exNet, v, total, dep, held: Math.min(held, dep), rentDue: Math.max(r2(total - paidRent), 0), depDue: Math.max(r2(dep - held), 0) };
  }
  let confTimer;
  function summary() {
    if (!q('#raDur')) return;                 // the form was closed
    const ok = F.open_at && F.close_at && parseTs(F.close_at) > parseTs(F.open_at);
    cdwAuto(); if (F.live) remark('cdw');
    const c = ok ? calc(F.open_at, F.close_at, F.rate_basis, F.rate) : null;
    q('#rfCat').innerHTML = PCRAed.mark(ok ? catChip(c.cat) : '');
    const hrs = ok ? Math.round(c.h * 10) / 10 : 0, len = ok ? (hrs === 24 ? '24 hours' : `${c.days} day${c.days === 1 ? '' : 's'}`) : '';
    face();
    q('#raDur').innerHTML = PCRAed.mark(ok ? `${icon('t-clock')}<b>${len}</b>${F.free ? `<span class="chip sm t-green">+ ${F.free} free</span><span class="muted">= ${c.days + F.free} days, until ${dmyhm(endAt())}</span>` : ''}` : '<span class="ra-warn-t">The return must be after the pickup.</span>');
    $$('[data-len]', dr).forEach(b => { const on = ok && hrs === Number(b.dataset.len) * 24; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    $$('[data-freeset]', dr).forEach(b => b.classList.toggle('on', Number(b.dataset.freeset) === F.free));
    const z = sums(), exN = F.extras.filter(x => !x.discount && Number(x.amount)), dsN = F.extras.filter(x => x.discount && Number(x.amount)), cnt = (k, t) => { const m = $(`[data-moren="${k}"]`, dr); if (m) { m.textContent = t || ''; m.parentNode.classList.toggle('has', !!t); } };
    cnt('extras', exN.length ? `AED ${money(exN.reduce((t, x) => t + Number(x.amount), 0))}` : ''); cnt('disc', dsN.length ? `− AED ${money(Math.abs(dsN.reduce((t, x) => t + Number(x.amount), 0)))}` : ''); cnt('free', F.free ? String(F.free) : '');
    cnt('comp', F.company ? titleCase(F.company.name) : (F.companiesOfCustomer || []).length ? `${F.companiesOfCustomer.length} on file` : ''); cnt('drv', F.drivers.length ? String(F.drivers.length) : ''); cnt('notes', nm('notes').value.trim() ? '1' : '');
    q('#raSum').innerHTML = PCRAed.mark(`<div class="rf-sum-g"><div><small>Rent</small><b>${PCRAed.amt(money(z.rent))}</b></div><div><small>${z.ex < 0 ? 'Discount' : 'Extras'}</small><b>${z.ex < 0 ? '− ' : ''}${PCRAed.amt(money(Math.abs(z.ex)))}</b></div><div><small>VAT 5%</small><b>${PCRAed.amt(money(z.v))}</b></div><div class="tot"><small>Total</small><b>${PCRAed.amt(money(z.total))}</b></div></div>
      <p ${F.free || paidRent + paidDep > 0.005 ? '' : 'hidden'}>${F.free ? `<span>Free days <b>${F.free} · ${PCRAed.amt('0')}</b></span>` : ''}${paidRent + paidDep > 0.005 ? `<span>Already received <b>${PCRAed.amt(money(paidRent + paidDep))}</b></span>` : ''}</p>`);
    clearTimeout(confTimer); if (!F.vehicle) q('#raConf').innerHTML = '';
    if (ok && F.vehicle) confTimer = setTimeout(async () => {
      try {
        const conf = await API.call('ra_conflicts', { p_vehicle: F.vehicle.id, p_open: F.open_at, p_close: endAt(), p_skip_res: id || null });
        const box = q('#raConf'); if (!box) return;
        box.innerHTML = PCRAed.mark(conf.map(x => `<div class="${x.block ? 'ra-err' : 'ra-warnbox'}">${x.kind === 'status' ? `Vehicle status: <b>${esc(x.status)}</b>${x.block ? ' — it cannot be rented.' : ''}` : x.kind === 'caryaati' ? `Caryaati still has contract <b>${esc(x.no)}</b> (${esc(x.customer)}) open on this vehicle since ${dmyhm(x.from)}.` : `Booked: <b>${esc(x.no)}</b> ${esc(x.customer)} · ${dmyhm(x.from)} – ${dmyhm(x.to)}`}</div>`).join(''));
      } catch (e) { /* the save checks again */ }
    }, 300);
  }
  // vehicle list
  let vehTimer;
  // nothing is listed until a plate is typed; each result shows its Vehicles Center status and,
  // when it can not be booked for these dates, why (status, or the booking in the way)
  let vehSeq = 0;
  async function loadVehicles() {
    const box = q('#raVehList'); if (!box) return;
    const text = q('#raVehQ').value.trim();
    if (!text) { box.innerHTML = ''; return; }
    const seq = ++vehSeq;
    box.innerHTML = Skel.lines([34, 34, 34]);
    const [list] = await Promise.all([vehSearch({ p_q: text, p_open: F.open_at || null, p_close: endAt() || null }, id), Svc.load()]);
    if (seq !== vehSeq || !q('#raVehList')) return;
    box.innerHTML = PCRAed.mark(list.map(v => `<button type="button" class="ra-item ${v.selectable ? '' : 'busy'}" data-veh="${v.id}" ${v.selectable ? '' : 'aria-disabled="true"'}><span class="ra-plate">${esc(v.plate)}</span><span><b>${esc([v.make, v.model, v.model_year].filter(Boolean).join(' '))}</b><small>${esc([v.color, v.fleet_no ? 'fleet ' + v.fleet_no : ''].filter(Boolean).join(' · '))}${v.rate_daily ? ` · day AED ${money(v.rate_daily)}` : ''}${v.rate_monthly ? ` · month AED ${money(v.rate_monthly)}` : ''}</small>${v.reason ? `<small class="ra-why">${esc(v.reason)}</small>` : ''}</span>
      ${Svc.chip(v.id)}${vehStatusChip(v.status)}${v.selectable ? '<span class="chip t-green">free for these dates</span>' : v.status === 'available' ? (v.salik_missing && !(v.conflicts || []).some(c => c.block) ? '<span class="chip t-rose">Salik tag missing</span>' : '<span class="chip t-rose">booked</span>') : ''}</button>${swapRow(v)}`).join('')
      || `<div class="ra-empty">No vehicle with “${esc(text)}” in the plate. Sold, stolen, written-off and inactive vehicles are not listed.</div>`);
    box._list = list;
  }
  // the chosen vehicle is checked again whenever the dates change
  async function recheckVehicle() {
    if (!F.vehicle) return;
    try {
      const [v] = await vehSearch({ p_id: F.vehicle.id, p_open: F.open_at || null, p_close: endAt() || null }, id);
      const own = id && r && r.vehicle && r.vehicle.id === F.vehicle.id;
      F.vehicleBad = !v ? 'This vehicle can no longer be rented (Vehicles Center).' : v.selectable ? '' : own && v.status !== 'available' && !(v.conflicts || []).some(x => x.block) ? '' : v.reason;
      // v128: the weekly / monthly rate is the whole package; a vehicle saved before with the typed value gets it here
      if (v && !F.vehicle.rates_set) { ['rate_daily', 'rate_weekly', 'rate_monthly', 'rates_set'].forEach(k => { F.vehicle[k] = v[k]; }); syncRate(); summary(); }
      paintSel();
    } catch (e) { /* the save checks again */ }
  }
  q('#raVehQ').oninput = () => { clearTimeout(vehTimer); vehTimer = setTimeout(loadVehicles, 250); };
  // customer search (Customers Base)
  let custTimer;
  const custSearch = async (inp, out, drivers, onlyComp) => {
    const s = inp.value.trim(); if (s.length < 2) { out.innerHTML = ''; return; }
    const r = await API.call('cu_search', { p_q: s, p_limit: 12 }); if (onlyComp) r.customers = [];
    out.innerHTML = PCRAed.mark(r.customers.filter(c => drivers || !c.driver_of).map(c => `<button type="button" class="ra-item" data-${drivers ? 'drv' : 'cust'}="${c.id}"><span><b>${esc(c.name)}</b><small>${esc([c.mobile ? '+' + c.mobile : '', c.email, c.nationality, c.main_name ? 'driver of ' + c.main_name : '', c.companies].filter(Boolean).join(' · '))}</small></span></button>`).join('')
      + (!drivers ? r.companies.map(co => `<button type="button" class="ra-item" data-company="${co.id}"><span><b>${icon('building')} ${esc(co.name)}</b><small>Company${co.trn ? ' · TRN ' + esc(co.trn) : ''} · ${co.members} member(s)</small></span></button>`).join('') : '')
      || `<small class="muted">Nothing found. Use “${onlyComp ? 'New company' : drivers ? 'New driver' : 'New customer'}”.</small>`);
  };
  q('#raCustQ').oninput = e => { clearTimeout(custTimer); custTimer = setTimeout(() => custSearch(e.target, q('#raCustList'), false), 300); };
  q('#raCompQ').oninput = e => { clearTimeout(custTimer); custTimer = setTimeout(() => custSearch(e.target, q('#raCompList'), false, true), 300); };
  q('#raDrvQ').oninput = e => { clearTimeout(custTimer); custTimer = setTimeout(() => custSearch(e.target, q('#raDrvList'), true), 300); };
  async function pickCustomer(cid) {
    const g = await API.call('cu_get', { p_id: Number(cid) });
    const c = g.customer;
    F.customer = c;
    F.companiesOfCustomer = g.companies || []; F.ownDrivers = (g.drivers || []).map(d => ({ id: d.id, name: d.name }));
    if (!F.company && F.companiesOfCustomer.length === 1) { F.company = { id: F.companiesOfCustomer[0].id, name: F.companiesOfCustomer[0].name, trn: F.companiesOfCustomer[0].trn }; box('comp', true); }
    if (!F.company && F.companiesOfCustomer.length) box('comp', true);
    q('#raCustList').innerHTML = ''; q('#raCustQ').value = '';
    paintSel();
    loadDepSrc();
    // customer credit / deposit kept on file from an earlier rental
    if (!id || (r && r.customer_id !== c.id)) ccGet(c.id, true).then(cc => {
      const parts = [Number(cc.deposit) > 0.005 && `deposit AED ${money(cc.deposit)} on file — it moves to this reservation when you save it`, Number(cc.credit) > 0.005 && `credit AED ${money(cc.credit)} — usable on the invoice (Ledger → Customer credit)`].filter(Boolean);
      if (parts.length) Toast.show(`${c.name} has customer credit`, 'info', parts.join(' · '), 9000);
    }).catch(() => {});
  }
  async function useVehicle(v) {
    if ((F.kmTouched || F.fuelTouched) && F.vehicle && !(await inPanel({ ico: 'gauge', title: 'Replace the opening mileage and fuel?', body: `<p>The opening readings entered for ${esc(F.vehicle.plate)} are replaced by the last readings of ${esc(v.plate)}.</p>`, ok: 'Replace' }))) return;
    const hadVehicle = !!F.vehicle;
    F.vehicle = v; F.vehicleBad = ''; if (!F.depTouched) F.deposit = null; F.km_out = null; F.kmTouched = false; F.fuelTouched = false; if (hadVehicle && !(F.polSaved)) F.pol = null; q('#raVehQ').value = ''; syncRate(); paintSel();
  }
  dr.addEventListener('click', async e => {
    const t = e.target.closest('button'); if (!t || t.closest('.rf-pop')) return;
    try {
      if (t.dataset.rfback != null) return openRes(id);
      if (t.dataset.more) {   // opens / closes on the same page; the first discount line is added at once
        const k = t.dataset.more, on = !boxOpen(k); box(k, on); if (!on) return;
        if (k === 'disc' && !F.extras.some(x => x.discount)) { F.extras.push({ label: 'Discount: ', amount: '', vat: true, discount: true }); paintSel(); box(k, true); }
        const f = k === 'disc' ? $$('#raDiscs [data-xa]', dr).pop() : k === 'extras' ? null : $(`[data-box="${k}"] input:not([type=checkbox]), [data-box="${k}"] textarea`, dr); if (f && f.offsetParent) f.focus();
        $(`[data-box="${k}"]`, dr).scrollIntoView({ block: 'nearest', behavior: 'smooth' }); return;
      }
      if (t.dataset.fuelbar) { F.fuel_out = Number(t.dataset.fuelbar); nm('fuel_out').value = String(F.fuel_out); F.fuelTouched = true; q('#raFuelSrc').textContent = 'entered by hand'; paintFuel(); return; }
      if (t.dataset.free || t.dataset.freeset != null) { F.free = Math.max(0, Math.min(90, t.dataset.freeset != null ? Number(t.dataset.freeset) : F.free + Number(t.dataset.free))); nm('free_days').value = F.free; summary(); loadVehicles(); recheckVehicle(); return; }
      if (t.dataset.len) { F.close_at = addDays(F.open_at, Number(t.dataset.len)); nm('close_date').value = F.close_at.slice(0, 10); syncRate(); summary(); loadVehicles(); recheckVehicle(); }
      else if (t.dataset.swapHere || t.dataset.swapThere) {
        // v103: the car is booked on another reservation → take it here, that reservation gets another free car
        const v = q('#raVehList')._list.find(x => String(x.id) === (t.dataset.swapHere || t.dataset.swapThere));
        if (v && await swapCar(v, t.dataset.swapThere ? 'pick' : 'auto')) {
          const [fresh] = await vehSearch({ p_id: v.id, p_open: F.open_at || null, p_close: endAt() || null }, id);
          if (fresh && fresh.selectable) await useVehicle(fresh); else { Toast.warn(`${v.plate} is still not free`, fresh ? fresh.reason : ''); loadVehicles(); }
        }
      }
      else if (t.dataset.veh) {
        const v = q('#raVehList')._list.find(x => String(x.id) === t.dataset.veh);
        if (!v.selectable) return Toast.warn(`${v.plate} can not be reserved`, swappable(v) ? 'Booked on another reservation — use “Choose here” to take it.' : v.reason || 'Only Available vehicles free for these dates can be chosen.');
        await useVehicle(v);
      }
      else if (t.dataset.keepveh) { const [v] = await vehSearch({ p_id: r.vehicle.id, p_open: F.open_at || null, p_close: endAt() || null }, id); F.vehicle = v || r.vehicle; F.vehicleBad = ''; F.km_out = r.km_out; F.fuel_out = r.fuel_out; F.kmTouched = true; F.fuelTouched = true; if (!F.depTouched) F.deposit = r.deposit; q('#raVehQ').value = ''; syncRate(); paintSel(); recheckVehicle(); }
      else if (t.dataset.cust) await pickCustomer(t.dataset.cust);
      else if (t.dataset.setg) { await setGender(F.customer, t.dataset.setg); paintSel(); }
      else if (t.dataset.company) { const co = await API.call('cu_company_get', { p_id: Number(t.dataset.company) }); F.company = co.company; q('#raCustList').innerHTML = ''; q('#raCompList').innerHTML = ''; q('#raCompQ').value = ''; box('comp', true); paintSel(); }
      else if (t.dataset.comp) { const co = F.companiesOfCustomer.find(x => String(x.id) === t.dataset.comp); F.company = { id: co.id, name: co.name, trn: co.trn }; paintSel(); }
      else if (t.dataset.drv || t.dataset.adddrv) { const idd = Number(t.dataset.drv || t.dataset.adddrv); if (F.customer && idd === F.customer.id) return Toast.warn('That is the main customer.'); if (!F.drivers.some(d => d.id === idd)) F.drivers.push((await API.call('cu_get', { p_id: idd })).customer); q('#raDrvList').innerHTML = ''; q('#raDrvQ').value = ''; box('drv', true); paintSel(); }
      else if (t.dataset.rmdrv) { F.drivers.splice(Number(t.dataset.rmdrv), 1); paintSel(); }
      else if (t.dataset.unset) { F[t.dataset.unset] = null; if (t.dataset.unset === 'vehicle') { F.vehicleBad = ''; syncRate(); } if (t.dataset.unset === 'customer') { F.companiesOfCustomer = []; F.ownDrivers = []; } paintSel(); const inp = q(t.dataset.unset === 'vehicle' ? '#raVehQ' : '#raCustQ'); if (inp && t.dataset.unset !== 'company') { inp.focus(); inp.scrollIntoView({ block: 'nearest' }); } }
      else if (t.dataset.editcust) { const saved = await cuForm().customer(F.customer.id, t.dataset.focus ? { focus: F.customer.missing } : {}); if (saved) await pickCustomer(saved.id); }
      else if (t.dataset.editdrv) { const d = F.drivers[Number(t.dataset.editdrv)]; const saved = await cuForm().customer(d.id, t.dataset.focus ? { focus: d.missing } : {}); if (saved) { F.drivers[Number(t.dataset.editdrv)] = (await API.call('cu_get', { p_id: saved.id })).customer; paintSel(); } }
      else if (t.dataset.linkco) { await API.call('cu_assign', { p_company: F.company.id, p_customers: [F.customer.id] }); Toast.ok(`${F.customer.name} linked to ${F.company.name}`, 'Customers Base'); await pickCustomer(F.customer.id); }
      else if (t.id === 'raNewComp') { const co = await cuForm().company(null, { preset: { name: q('#raCompQ').value.trim() || q('#raCustQ').value.trim() } }); if (co) { F.company = co; if (F.customer) { const ok = await inPanel({ ico: 'building', title: 'Link the customer to this company?', body: `<p>${esc(F.customer.name)} becomes a member of ${esc(co.name)} in the Customers Base.</p>`, ok: 'Link', no: 'No' }); if (ok) { await API.call('cu_assign', { p_company: co.id, p_customers: [F.customer.id] }); await pickCustomer(F.customer.id); } } paintSel(); } }
      else if (t.id === 'raNewDrv') { if (!F.customer) return Toast.warn('Choose the customer first', 'An additional driver belongs to the main customer.'); const d = await cuForm().driver({ id: F.customer.id, name: F.customer.name }); if (d) { F.drivers.push((await API.call('cu_get', { p_id: d.id })).customer); box('drv', true); await pickCustomer(F.customer.id); } }
      else if (t.dataset.extra) { F.extras.push(t.dataset.extra === 'Discount' ? { label: 'Discount: ', amount: '', vat: true, discount: true } : { label: t.dataset.extra === 'Other' ? '' : t.dataset.extra, amount: autoFee({ label: t.dataset.extra }) ?? '', auto: autoFee({ label: t.dataset.extra }) != null, vat: true }); box(t.dataset.extra === 'Discount' ? 'disc' : 'extras', true); depositRule(); if (/waiver/i.test(t.dataset.extra)) { delete rmOff.waiver; remark('waiver', true); } if (/cdw/i.test(t.dataset.extra)) { delete rmOff.cdw; remark('cdw', true); } paintSel(); const i = dr.querySelector(`[data-xa="${F.extras.length - 1}"]`); if (i) { i.focus(); if (i.value) i.select(); } }
      else if (t.dataset.xr) { F.extras.splice(Number(t.dataset.xr), 1); depositRule(); remark('waiver'); remark('cdw'); paintSel(); }
      else if (t.dataset.rpx != null) { RP.want = null; paintRepl(); const i = q('#raReplQ'); if (i) i.focus(); }
      else if (t.dataset.rpm != null || t.dataset.rpc != null) { const x = t.dataset.rpm != null ? RP.list.models[+t.dataset.rpm] : RP.list.cars[+t.dataset.rpc];
        if (t.dataset.rpc != null && F.vehicle && x.id === F.vehicle.id) return Toast.warn('That is the car the customer gets now', 'Choose the car that it replaces.');
        RP.want = t.dataset.rpm != null ? { make: x.make, model: x.model, year: x.year, label: x.label, free: x.free } : { vehicle_id: x.id, label: x.label, plate: x.plate, free: x.status === 'available' ? 1 : 0 }; delete rmOff.repl; remark('repl', true); paintRepl(); summary(); }
      else if (t.id === 'raNewCust') { const typed = q('#raCustQ').value.trim(); const c = await cuForm().customer(null, { preset: /\d{5,}|@/.test(typed) ? {} : { name: typed.toUpperCase() } }); if (c) await pickCustomer(c.id); }
      else if (t.id === 'raSave' || t.id === 'raSaveFin') { if (busy) return; busy = true; try { if (t.id === 'raSave') await saveOnly(t); else await finalise(); } finally { busy = false; } }
    } catch (err) { Toast.err(err.message); }
  });
  dr.addEventListener('input', e => {
    const t = e.target;
    if (t.name === 'free_days') { F.free = Math.max(0, Math.min(90, Math.floor(Number(t.value) || 0))); summary(); clearTimeout(t._t); t._t = setTimeout(() => { loadVehicles(); recheckVehicle(); }, 400); return; }
    if (t.name === 'open_at' || t.name === 'close_date') {
      // the closing time always follows the opening time (24-hour rental days); only the closing DATE is chosen
      if (t.name === 'open_at') F.open_at = t.value;
      const cd = nm('close_date').value || String(F.close_at || '').slice(0, 10), tm = String(F.open_at).slice(11, 16) || '10:00';
      if (cd) F.close_at = `${cd}T${tm}`;
      const ct = $('[data-ctime] b', dr); if (ct) ct.textContent = hm12(tm);
      syncRate(); summary(); allowText(); clearTimeout(vehTimer); vehTimer = setTimeout(() => { loadVehicles(); recheckVehicle(); }, 400);
    }
    if (t.name === 'rate') { if (t.validity.badInput) return; F.rate = t.value === '' ? null : Number(t.value); F.rateTouched = true; syncRate(); summary(); }
    if (t.name === 'deposit') { F.deposit = Number(t.value || 0); F.depTouched = true; summary(); paintDepSrc(); }
    if (t.dataset && t.dataset.ds) {   // v93 deposit sources
      const v = t.type === 'checkbox' ? t.checked : t.value;
      if (t.dataset.ds === 'cy') { DS.cy.on = v; if (v && DS.auto) DS.tr.on = false; } else if (t.dataset.ds === 'cyamt') DS.cy.amount = Number(v || 0); else if (t.dataset.ds === 'cyref') DS.cy.ref = String(v).trim();
      else if (t.dataset.ds === 'tr') { DS.auto = false; DS.tr.on = v; if (v && DS.tr.from == null && DS.opts && DS.opts.previous[0]) DS.tr.from = DS.opts.previous[0].agreement_id; }
      else if (t.dataset.ds === 'trfrom') { DS.tr.from = Number(v); DS.tr.amount = null; } else if (t.dataset.ds === 'tramt') DS.tr.amount = Number(v || 0);
      if (t.type === 'checkbox' || t.tagName === 'SELECT') paintDepSrc();
    }
    if (t.name === 'km_out') { F.km_out = t.value === '' ? null : Number(t.value); F.kmTouched = true; q('#raKmSrc').textContent = 'entered by hand'; }
    if (['km_limit_daily', 'km_limit_month', 'extra_km_rate', 'fuel_rate'].includes(t.name)) { F.pol = Object.assign({}, F.pol, { [t.name]: t.value === '' ? null : Number(t.value) }); allowText(); }
    if (t.dataset.xl != null) { const had = hasWaiver(); F.extras[+t.dataset.xl].label = t.value; if (F.extras[+t.dataset.xl].auto) summary(); if (had !== hasWaiver()) { depositRule(); summary(); } remark('waiver', !had && hasWaiver()); remark('cdw', /\bcdw\b|full insurance/i.test(t.value) && !rmWas.cdw); }
    if (t.dataset.xa != null) { const x = F.extras[+t.dataset.xa]; x.auto = false; x.amount = x.discount && t.value !== '' ? -Math.abs(Number(t.value)) : t.value; if (!x.discount) { remark('waiver', !rmWas.waiver); remark('cdw', !rmWas.cdw); } summary(); }
    if (t.id === 'raReplQ') replFind(t.value);
  });
  dr.addEventListener('change', e => {
    const t = e.target;
    if (t.name === 'rate_basis') {
      F.rate_basis = t.value; F.basisTouched = true; F.rateTouched = false;
      // a monthly / weekly rate with a shorter period would charge only a part of it: set the closing date to one month / week
      const need = { month: 30, week: 7 }[t.value], hrs = (Date.parse(F.close_at) - Date.parse(F.open_at)) / 3600000;
      if (need && F.open_at && !(hrs >= need * 24)) { F.close_at = addDays(F.open_at, need); nm('close_date').value = F.close_at.slice(0, 10); Toast.show(`Closing date set to ${F.close_at.slice(8, 10)}/${F.close_at.slice(5, 7)}/${F.close_at.slice(0, 4)}`, 'info', `${need === 30 ? 'One month' : 'One week'} for the ${t.value === 'month' ? 'monthly' : 'weekly'} rate — change it if needed.`); loadVehicles(); recheckVehicle(); }
      syncRate(); summary();
    }
    if (t.name === 'fuel_out') { F.fuel_out = Number(t.value); F.fuelTouched = true; q('#raFuelSrc').textContent = 'entered by hand'; paintFuel(); }
    if (t.name === 'status') paintStatus(); if (t.name === 'notes') summary();
    if (t.dataset.xv != null) { F.extras[+t.dataset.xv].vat = t.checked; remark('waiver'); remark('cdw'); summary(); }
    if (t.dataset.rpon != null) { RP.on = t.checked; if (RP.on) delete rmOff.repl; remark('repl', true); paintRepl(); summary(); const i = q('#raReplQ'); if (i) i.focus(); }
  });
  // everything that must be right before anything is saved; true = go on
  async function ready(fin) {
    const at = (sel, on) => { const n = typeof sel === 'string' ? q(sel) : sel; if (n) { n.scrollIntoView({ block: 'center', behavior: 'smooth' }); if (on !== false && n.focus) n.focus({ preventScroll: true }); } return false; };
    if (!F.vehicle) { Toast.err('Choose the vehicle.'); return at('#raVehQ'); }
    if (!(F.open_at && F.close_at && parseTs(F.close_at) > parseTs(F.open_at))) { Toast.warn('The return must be after the pickup.'); return at(nm('close_date')); }
    const wv = F.extras.find(x => /w(?:ai|ie|ia)ver/i.test(x.label || '') && !x.discount);
    if (wv && !(Number(wv.amount) > 0)) { box('extras', true); Toast.err('Enter the deposit waiver fee.', 'With a deposit waiver there is no security deposit: the waiver fee is charged instead.'); return at(`[data-xa="${F.extras.indexOf(wv)}"]`); }
    if (RP.on && !RP.want) { Toast.err('Choose the car that this car replaces.', 'Or switch “Replacement car” off.'); return at('#raReplQ'); }
    if (RP.on && RP.want.vehicle_id && RP.want.vehicle_id === F.vehicle.id) { Toast.err('This is the car the customer is waiting for.', 'Switch “Replacement car” off, or choose the other car.'); return at('#raRepl', false); }
    if (!F.customer) { Toast.err('Choose or create the customer.'); return at('#raCustQ'); }
    if (fin) {
      if (F.vehicle.salik_missing || (r && r.salik_missing && r.vehicle.id === F.vehicle.id)) { Toast.err('Salik Tag Missing', 'This vehicle cannot be assigned to a rental until its Salik tag number is added.'); return at('#raVehSel', false); }   // the database refuses it too
      if (F.vehicleBad) { Toast.err('The vehicle is not free for this period', F.vehicleBad); return at('#raVehSel', false); }
      if (!(Number(F.rate) > 0)) { Toast.warn('Enter the agreed rate.'); return at(nm('rate')); }
    }
    { const i = F.extras.findIndex(x => Number(x.amount) && !String(x.label || '').trim()); if (fin && i >= 0) { box(F.extras[i].discount ? 'disc' : 'extras', true); Toast.warn('Give each extra a name (what it is for).'); return at(`[data-xl="${i}"]`); } }
    // a monthly / weekly rate for a shorter period: only that part is charged — make sure it is meant
    { const per = { month: 30, week: 7 }[F.rate_basis], hrs = (Date.parse(F.close_at) - Date.parse(F.open_at)) / 3600000, key = [F.open_at, F.close_at, F.rate_basis, F.rate].join('|');
      if (per && hrs < per * 24 && FL.part !== key) {
        const days = Math.max(Math.ceil(hrs / 24 - 1e-9), 1), part = Math.round(Number(F.rate || 0) * days / per * 100) / 100, w = F.rate_basis === 'month' ? 'month' : 'week';
        if (!(await inPanel({ ico: 'calendar', tone: 'amber', title: `Only ${days} day${days === 1 ? '' : 's'} at a ${w}ly rate?`, ok: `Yes, ${days} day${days === 1 ? '' : 's'}`,
          body: `<p>${dmyhm(F.open_at)} to ${dmyhm(F.close_at)} is ${days} day${days === 1 ? '' : 's'}, so the rent is ${days}/${per} of ${PCRAed.amt(money(F.rate))} = <b>${PCRAed.amt(money(part))}</b> + VAT, not the full ${w}.</p><p>For a full ${w}, go back and press “1 ${w}”.</p>` }))) return false;
        FL.part = key;
      } }
    if (!F.customer.gender) { const gb = q('.ra-gneed'); if (gb) { gb.classList.add('flash'); gb.scrollIntoView({ block: 'center', behavior: 'smooth' }); } Toast.warn('Choose the customer’s gender (Male / Female)', 'It is printed on the rental agreement.'); return false; }
    await Promise.all([OB.p, DS.p]);   // the previous balance / deposit of the customer is known before it is saved
    return true;
  }
  // saves the reservation with everything on it; null = the user went back at the Caryaati question
  async function persist() {
    const was = r, data = { vehicle_id: F.vehicle.id, customer_id: F.customer.id, company_id: F.company ? F.company.id : null, drivers: F.drivers.map(d => d.id), open_at: F.open_at, close_at: endAt(), free_days: F.free,
      rate_basis: F.rate_basis, rate: F.rate, deposit: F.deposit, extras: F.extras.filter(x => x.label && !(x.discount && !Number(x.amount)) || Number(x.amount)).map(x => ({ label: x.label || 'Other', amount: Number(x.amount || 0), vat: x.vat !== false })),
      km_out: F.km_out, fuel_out: F.fuel_out, notes: nm('notes').value.trim(), status: nm('status').value, force: !!FL.cary,
      ...(F.pol && rateOk ? { km_limit_daily: F.pol.km_limit_daily, extra_km_rate: F.pol.extra_km_rate } : {}) };
    let saved;
    try { saved = await API.call('ra_reservation_save', { p_id: id || null, p_data: data }); }
    catch (e) {
      if (!/CARYAATI_OPEN/.test(e.message)) throw e;
      if (!(await inPanel({ ico: 'alert', tone: 'amber', title: 'Caryaati contract still open', body: `<p>${esc(e.message.replace(/.*CARYAATI_OPEN:\s*/, ''))}</p>`, ok: 'Save anyway' }))) return null;
      FL.cary = true; return persist();
    }
    const isNew = !id; id = saved.id; r = Object.assign({}, was || {}, saved); S.res = null;   // from here on it is this reservation: a second try never makes another one
    if (isNew) heading();
    if (was && was.stage && was.status !== data.status) { try { await API.call('ra_reservation_stage', { p_id: id, p_stage: data.status, p_note: '' }); } catch (e) { /* the status itself is saved */ } }
    // monthly allowance / fuel charge kept on the reservation (authorised users)
    if (F.pol && rateOk && (Number(saved.km_limit_month) !== Number(F.pol.km_limit_month) || Number(saved.fuel_rate) !== Number(F.pol.fuel_rate))) {
      saved = Object.assign(saved, await API.call('ra_policy_save', { p_kind: 'reservation', p_id: saved.id, p_data: { km_limit_month: F.pol.km_limit_month, fuel_rate: F.pol.fuel_rate } }));
    }
    // v93: deposit held in Caryaati / transferred from a previous rental (only when something is set or was set before)
    if (DS.opts && (DS.cy.on || DS.tr.on || DS.had)) {
      const dep = Number(F.deposit || 0), body = {};
      body.caryaati = { on: DS.cy.on && dep > 0 && !hasWaiver(), amount: DS.cy.amount != null ? DS.cy.amount : dep, ref: DS.cy.ref || '' };
      body.transfer = { on: DS.tr.on && dep > 0 && !hasWaiver(), from_agreement_id: DS.tr.from || (DS.opts.previous[0] || {}).agreement_id || null, amount: DS.tr.amount != null ? DS.tr.amount : 0 };
      try { await API.call('ra_reservation_deposit', { p_res: saved.id, p_data: body }); DS.had = true; }
      catch (e) { Toast.err(`${saved.res_no} is saved, but the deposit source could not be set`, e.message); }
    }
    // v108: old balance of earlier rentals on this reservation's invoice (and the rental made from it)
    if (OB.pr && OB.cid === (F.customer && F.customer.id)) {
      const pk = obPick(OB.pr, OB.skip), on = OB.on && pk.amount > 0.005, same = !!(was && was.customer_id === F.customer.id), skip = on ? [...OB.skip] : [];
      const had = !!(same && was.old_balance_on), wasSkip = same && had ? was.old_balance_skip || [] : [];
      if (on !== had || (on && JSON.stringify([...skip].sort()) !== JSON.stringify([...wasSkip].sort()))) try {
        try { await API.call('ra_old_balance_pick', { p_kind: 'reservation', p_id: saved.id, p_on: on, p_skip: skip }); }
        catch (e) { if (!/function|schema/i.test(e.message)) throw e; await API.call('ra_old_balance_set', { p_kind: 'reservation', p_id: saved.id, p_on: on }); }
        saved.old_balance_on = r.old_balance_on = on; saved.old_balance_skip = r.old_balance_skip = skip; prevDrop(); }
      catch (e) { Toast.err(`${saved.res_no} is saved, but the old balance could not be set`, e.message); }
    }
    // v137: replacement car (its own record; the rental made from this reservation keeps it)
    if (RP.on ? !RP.row || !rpSame(RP.want, RP.was) || RP.car !== F.vehicle.id : !!RP.row) {
      try { RP.row = await API.call('ra_repl_set', { p_kind: 'reservation', p_id: saved.id, p_data: RP.on ? { on: true, vehicle_id: RP.want.vehicle_id || null, make: RP.want.make, model: RP.want.model, year: RP.want.year || null } : { on: false } }); RP.was = RP.on ? RP.want : null; RP.car = F.vehicle.id; }
      catch (e) { Toast.err(`${saved.res_no} is saved, but not as a replacement car`, /could not find|does not exist|schema cache/i.test(e.message) ? 'Run migrations/SQL_100.sql in Supabase first.' : e.message); }
    }
    saved.changedFrom = was && was.vehicle && was.vehicle.id !== saved.vehicle_id ? was.vehicle.plate : '';
    return saved;
  }
  async function saveOnly(btn) {
    if (!(await ready(false))) return; const t = btn.innerHTML; btn.disabled = true; btn.textContent = 'Saving…';
    try { const x = await persist(); if (!x) return; Toast.ok(`${x.res_no} saved`, x.changedFrom ? `Vehicle changed to ${x.vehicle.plate} · ${x.changedFrom} is available again` : ''); listAgain(); if (dr.isConnected) openRes(x.id); }
    finally { if (btn.isConnected) { btn.disabled = false; btn.innerHTML = PCRAed.mark(t); } }
  }
  // the list behind the panel shows the change at once
  function listAgain() { if (!location.hash.startsWith('#/reservations')) return; loadRes().then(() => renderRes($('#view-reservations'))).catch(() => {}); }

  /* finalise: one question inside the panel with everything on it, then the reservation is saved and becomes a rental in one go
     (v144: the money is then taken in the same Receive payment window as everywhere else). If a step fails, the message stays in the question and it can be tried again. */
  async function finalise() {
    if (!(await ready(true))) return;
    const z = sums(), noMo = hadId && !MO, payOk = can('ra.payments', 'add') && !noMo, v = F.vehicle,   // noMo: the money already received could not be read, so nothing is posted here
      noKm = F.km_out == null || F.km_out === '', done = r ? hoDone(r.handover) : 0;
    const due = r2(z.rentDue + z.depDue), okTxt = () => `${icon('check')}${P.on ? 'Finalise and receive payment' : 'Yes, finalise'}`, P = { on: false };
    const line = (l, x) => `<dt>${l}</dt><dd>${x}</dd>`;
    await inPanel({ wide: true, ico: 'check', title: 'Finalise this reservation?', no: 'Go back', ok: okTxt(),
      body: `<div class="rf-fin">${carImg(v)}<div><b>${esc(carTitle(v))}</b>${plateD(v)}<span>${esc(niceName(F.customer.name))}</span></div></div>
        <dl class="rf-kv">${line('Pickup', dmyhm(F.open_at))}${line('Return', `${dmyhm(endAt())} <small>${z.c.days} day${z.c.days === 1 ? '' : 's'}${F.free ? ` + ${F.free} free` : ''}</small>`)}${line('Mileage, fuel', `${noKm ? '<span class="ra-warn-t">no mileage entered</span>' : Number(F.km_out).toLocaleString() + ' km'}, ${F.fuel_out ?? 100}%`)}
          ${line('Total incl. VAT', `<b>${PCRAed.amt(money(z.total))}</b>`)}${line('Security deposit', `${PCRAed.amt(money(z.dep))}${z.held > 0.005 ? ` <small>AED ${money(z.held)} already held</small>` : ''}`)}${paidRent > 0.005 ? line('Already received', `${PCRAed.amt(money(paidRent))}`) : ''}${noMo ? line('Already received', '<span class="ra-warn-t">could not be read, see the rental</span>') : line('To collect now', `<b class="rf-duec">${PCRAed.amt(money(z.rentDue + z.depDue))}</b>`)}</dl>
        <p class="muted">The reservation is saved and becomes a rental${noKm ? '. You can enter the mileage before: go back' : ''}.${r && done < HO_CHECKS.length ? ` Handover checklist: ${done} of ${HO_CHECKS.length} done.` : ''}</p>
        ${payOk && due > 0.005 ? '<label class="rf-pay"><span class="grow"><b>Payment received now</b><small>The Receive payment window opens as soon as the rental is made, with the rent and the deposit filled in.</small></span><span class="switch"><input type="checkbox" data-fzpay><i></i></span></label>' : ''}<div data-fzerr></div>`,
      onOpen: w => w.addEventListener('change', e => { if (e.target.dataset.fzpay != null) { P.on = e.target.checked; $('[data-yes]', w).innerHTML = PCRAed.mark(okTxt()); } }),
      run: async (w, end) => {
        const yes = $('[data-yes]', w), no = $('[data-no]', w), bad = $('[data-fzerr]', w), step = t => { yes.innerHTML = PCRAed.mark(`<span class="rf-spin"></span>${t}`); }; bad.innerHTML = '';
        w.dataset.busy = '1'; yes.disabled = no.disabled = true;
        try {
          step('Saving…'); const saved = await persist();
          if (!saved) { delete w.dataset.busy; yes.disabled = no.disabled = false; yes.innerHTML = PCRAed.mark(okTxt()); return; }
          step('Handover time…'); await API.call('ra_handover_save', { p_kind: 'reservation', p_id: saved.id, p_data: { handover_at: F.open_at } });   // handed over at the pickup time
          step('Making the rental…'); const a = await API.call('ra_reservation_finalize', { p_id: saved.id, p_data: { km_out: noKm ? null : Number(F.km_out), fuel_out: Number(F.fuel_out ?? 100) } });
          S.res = null; S.agr = null;
          Toast.ok(`Agreement ${a.agreement_no} created`, ['Salik / fines already in the portal for this car and period are on the customer account.', 'Print it for the customer to sign.'].join(' · '));
          end(true); listAgain(); const here = dr.isConnected; if (here) openAgr(a.id);   // not over another panel opened in the meantime
          if (P.on) handoverPay(a, here).catch(e => Toast.err('The rental is made, but no payment was posted: ' + e.message, 'Take it with “Receive payment” on the rental.'));
        } catch (err) { delete w.dataset.busy; yes.disabled = no.disabled = false; yes.innerHTML = PCRAed.mark(okTxt()); bad.innerHTML = PCRAed.mark(`<div class="ra-err">${esc(err.message)}${id ? ' <b>The reservation is saved.</b> It is not a rental yet: correct it and try again.' : ''}</div>`); bad.scrollIntoView({ block: 'nearest' }); }
      } });
  }
  // preselected from the Vehicles Center / Customers Base
  if (!id && preset.vehicle_id) {
    try {
      const [v] = await API.call('ra_vehicle_search', { p_id: Number(preset.vehicle_id), p_open: F.open_at, p_close: endAt() });
      if (!v) Toast.warn('This vehicle can not be rented', 'It is sold, stolen, written off or inactive in the Vehicles Center.');
      else if (!v.selectable && v.status !== 'available') Toast.warn(`${v.plate} is not available`, v.reason);
      else { F.vehicle = v; F.vehicleBad = v.selectable ? '' : v.reason; }
    } catch (e) { Toast.err(e.message); }
  }
  if (!id && preset.customer_id) { try { await pickCustomer(preset.customer_id); } catch (e) { Toast.err(e.message); } }
  if (id && F.customer && F.customer.id) { try { await pickCustomer(F.customer.id); } catch (e) { /* keep the saved snapshot */ } }
  if (F.drivers.length) { F.drivers = await Promise.all(F.drivers.map(d => API.call('cu_get', { p_id: d.id }).then(x => x.customer).catch(() => d))); }
  if (F.extras.some(x => !x.discount)) box('extras', true); if (F.extras.some(x => x.discount)) box('disc', true); if (F.free) box('free', true); if (F.company) box('comp', true); if (F.drivers.length) box('drv', true); if (F.notes) box('notes', true);
  if (id) { try { const x = await API.call('ra_repl_get', { p_kind: 'reservation', p_id: id }); if (x && x.status === 'waiting') { RP.on = true; RP.row = x; RP.want = RP.was = { vehicle_id: x.want.vehicle_id || null, make: x.want.make, model: x.want.model, year: x.want.year, label: x.want.label, plate: x.want.plate, free: x.free.length }; RP.car = F.vehicle && F.vehicle.id; } } catch (e) { /* SQL_100 is not run yet */ } }
  { const ta = nm('notes'); Object.keys(RM).forEach(k => { rmWas[k] = ta.value.split('\n').some(x => RM[k].test(x.trim())); if (!rmWas[k]) delete rmWas[k]; }); ta.rows = Math.max(2, Math.min(6, ta.value.split('\n').length)); }
  paintSel(); syncRate(); summary(); F.live = true;
  if (F.vehicle) recheckVehicle();
  setTimeout(() => { const f = !F.vehicle ? q('#raVehQ') : !F.customer ? q('#raCustQ') : null; if (f) f.focus(); }, 150);
}
// v137: "replacement car, waiting for …" in the details of a rental / reservation, filled when the line appears
const replLine = async dt => { const [k, i] = dt.dataset.repl.split(':'); dt.removeAttribute('data-repl'); let x; try { x = await API.call('ra_repl_get', { p_kind: k, p_id: Number(i) }); } catch (e) { return; } if (!x || !dt.isConnected) return; const dd = dt.nextElementSibling, n = x.free.length; dt.hidden = dd.hidden = false;
  const link = global.PCR.Perms.can(Shell.user || {}, 'tb.replacement') ? ` <a href="${ROOT}tools/#/replacement/${x.id}">Open</a>` : ''; dd.innerHTML = PCRAed.mark(x.status === 'done' ? `<span class="chip sm t-green">Done</span> ${esc(carNice(x.want.label))}${link}` : `Waits for <b>${esc(carNice(x.want.label))}</b>${x.want.plate ? ` <span class="ra-plate">${esc(x.want.plate)}</span>` : ''} <span class="chip sm ${n ? 't-green' : 't-amber'}">${n ? 'available now' : 'not available yet'}</span>${link}`); };
new MutationObserver(() => document.querySelectorAll('#raDrawer dt[data-repl]').forEach(replLine)).observe(document.body, { childList: true, subtree: true });
const cuForm = () => global.PCRCustomerForm || null;
const VEH_ST = { available: 't-green', rented: 't-indigo', reserved: 't-violet', maintenance: 't-amber', accident: 't-rose', confiscated: 't-rose' };
// v116: service status of the cars (the same rule as Vehicles Center → Maintenance: PCR.Service), read once a minute
const Svc = {
  alert: 1500, map: {}, at: 0, p: null,
  load(fresh) {
    if (!fresh && Date.now() - this.at < 60000) return this.p || Promise.resolve();
    this.at = Date.now();
    return (this.p = API.call('ra_service_info', { p_ids: null }).then(d => { this.alert = d.alert_km; this.map = d.cars || {}; }).catch(() => { this.map = {}; }));
  },
  of(id, km) { const c = this.map[id]; return c ? global.PCR.Service.calc(Math.max(Number(km) || 0, Number(c.km) || 0), c.next, this.alert) : null; },
  /** small chip for lists: only when it matters (due, nearly due) */
  chip(id) { const s = this.of(id); return s && global.PCR.Service.isDue(s) ? global.PCR.Service.chip(s) : ''; },
  /** the line with the reading typed: status, last / next service, open work order, link to open one */
  line(id, km, link) {
    const c = this.map[id], s = this.of(id, km), P = global.PCR.Service; if (!c) return '';
    const n = x => Number(x).toLocaleString('en-US'), due = P.isDue(s), can = global.PCR.can('vc.workorders', 'add');
    const low = Number(km) > 0 && Number(c.km) > Number(km);
    return `<div class="ra-svc ${s.state}">${icon('gauge')}<div class="grow"><b>${P.text(s)}</b><small>${[c.last_km ? `last service ${n(c.last_km)} km` : '', c.next ? `next at ${n(c.next)} km` : 'no service schedule in Vehicles Center', c.wo ? `work order ${esc(c.wo.no)} is open` : ''].filter(Boolean).join(' · ')}${low ? ` · <span class="ra-warn-t">PRS has a higher reading (${n(c.km)} km${c.km_date ? ', ' + dmy(c.km_date) : ''}) — it stays</span>` : ''}</small></div>${P.chip(s)}
      ${link && due && !c.wo && can ? `<a class="btn btn-xs" target="_blank" rel="noopener" href="../vehicles/#/service/${id}${Number(km) > 0 ? '?km=' + Number(km) : ''}">${icon('wrench')}Work order</a>` : ''}</div>`;
  }
};
// v124: when the car given at an exchange needs its service, with the km a day this customer drove with the car(s) before
Svc.ahead = function (o) {
  const c = this.map[o.id], per = Number(o.per) || 0, km = Number(o.km) || 0; if (!c || !(c.next > 0) || !(km > 0)) return null;
  const left = c.next - km, days = per > 0 ? Math.ceil(left / per) : null;
  return { left, per, days: left <= 0 ? 0 : days, on: left <= 0 ? String(o.at).slice(0, 10) : days != null && days < 1500 ? localIso(new Date(parseTs(o.at).getTime() + days * 864e5)).slice(0, 10) : null, next: c.next };
};
/** km a day with the earlier cars of the rental, and the car that comes back now */
Svc.usage = function (a, kmIn, at) {
  let km = 0, d = 0; const add = (o, i, f, t) => { const dd = (parseTs(t).getTime() - parseTs(f).getTime()) / 864e5; if (o == null || i == null || i < o || !(dd >= 1)) return; km += i - o; d += dd; };
  (a.exchanges || []).forEach(x => add(x.old_km_out, x.old_km_in, x.old_from, x.at));
  if (kmIn != null && at) add(a.km_out, kmIn, a.seg_from || a.handover_at || a.open_at, at);
  return d >= 1 ? { km, days: Math.round(d * 10) / 10, per: Math.round(km / d * 10) / 10 } : null;
};
Svc.aheadHtml = function (a, u, f, plate) {
  const n = x => Math.round(Number(x)).toLocaleString('en-US'); if (!f) return '';
  if (!u) return `<div class="ra-svcf muted-box">${icon('calendar')}<div class="grow"><b>Next service at ${n(f.next)} km · ${n(f.left)} km left</b><small>Enter the closing km of the returned car: the date is worked out from the km a day of ${esc(a.customer.name)}.</small></div></div>`;
  const in_ = f.days === 0 ? 'now' : f.days == null ? '' : `in about ${n(f.days)} day${f.days === 1 ? '' : 's'}`, before = f.on && f.on <= String(a.close_at).slice(0, 10);
  return `<div class="ra-svcf ${f.days != null && f.days <= 14 ? 'soon' : ''}">${icon('calendar')}<div class="grow"><b>${f.on ? `Next service expected ${dmy(f.on)} <span>${in_}</span>` : 'No service expected soon'}</b><small>At the pace of ${esc(a.customer.name)} (${esc(a.agreement_no)}) with the car before · ${n(f.left)} km left on <span class="ra-plate">${esc(plate)}</span> until ${n(f.next)} km${before ? ' · <span class="ra-due">during this rental</span>' : ''}</small></div></div>`;
};
const vehStatusChip = st => st ? `<span class="chip sm ${VEH_ST[st] || 't-slate'}">${esc(String(st).replace(/_/g, ' ').replace(/^./, x => x.toUpperCase()))}</span>` : '';
const CU_CAT = { resident: ['t-teal', 'UAE Resident'], tourist: ['t-sky', 'Tourist'] };
const MISS_LABEL = { licence: 'driving licence (UAE, foreign or international)', licence_country: 'licence: issued in the UAE or another country?', name: 'name', mobile: 'mobile', nationality: 'nationality', email_invalid: 'valid e-mail', documents: 'category / documents', eid_no: 'Emirates ID no.', eid_invalid: 'valid Emirates ID',
  eid_expiry: 'Emirates ID expiry', dl_no: 'UAE licence no.', dl_expiry: 'UAE licence expiry', passport_no: 'passport no.', passport_expiry: 'passport expiry', idl_no: 'int. licence no.', idl_expiry: 'int. licence expiry',
  address: 'address', gender: 'gender', dob: 'date of birth', eid_issue: 'Emirates ID issue date', dl_issue: 'UAE licence issue date', passport_issue: 'passport issue date', idl_issue: 'int. licence issue date' };
// a customer / additional driver as kept in the Customers Base: category, contact, address, documents
// with expiry, what is missing — Edit opens the full Customers Base form and updates the profile
function personCard(c, { driver = false, index = null } = {}) {
  const cat = CU_CAT[c.category] || ['t-slate', 'Needs classification'];
  const exp = d => d ? (d < today() ? `<span class="chip sm t-rose">expired ${dmy(d)}</span>` : `<small class="muted">exp. ${dmy(d)}</small>`) : '<span class="chip sm t-amber">no expiry</span>';
  // Emirates ID → resident (UAE licence required); no Emirates ID → tourist: passport + UAE or foreign / international licence
  const tourist = c.category === 'tourist' || (!c.eid_no && (c.passport_no || c.idl_no));
  const docs = tourist
    ? [['Passport', c.passport_no, c.passport_expiry]].concat(c.dl_no ? [['UAE driving licence', c.dl_no, c.dl_expiry]] : []).concat(c.idl_no || !c.dl_no ? [['Foreign / int. licence', c.idl_no, c.idl_expiry]] : [])
    : [['Emirates ID', c.eid_no, c.eid_expiry], ['UAE driving licence', c.dl_no, c.dl_expiry]].concat(c.passport_no ? [['Passport', c.passport_no, c.passport_expiry]] : []);
  const mob = c.mobile_no ? `+${c.mobile_cc || ''} ${c.mobile_no}` : c.mobile ? '+' + c.mobile : '';
  const wa = c.whatsapp_same === false && c.whatsapp_no ? `+${c.whatsapp_cc || ''} ${c.whatsapp_no}` : '';
  // v106: besides what the Customers Base marks missing — the address, the issue dates of the documents on file, gender
  // and date of birth (printed on the agreement), when the full profile is loaded
  const full = 'address' in c;
  const extra = !full ? [] : [!String(c.address || '').trim() && 'address', !c.gender && 'gender', !c.dob && 'dob',
    c.eid_no && !c.eid_issue && 'eid_issue', c.dl_no && !c.dl_issue && 'dl_issue', c.passport_no && !c.passport_issue && 'passport_issue', c.idl_no && !c.idl_issue && 'idl_issue'].filter(Boolean);
  const miss = [...new Set((c.missing || []).concat(extra))];
  const canEdit = cuForm() && cuForm().can('edit');
  const attr = driver ? `data-editdrv="${index}"` : 'data-editcust="1"';
  return `<div class="ra-selected ra-cust ${driver ? 'ra-drv' : ''}"><div class="ra-cust-h">${driver ? icon('steering') : ''}<b>${esc(c.name)}</b><span class="chip sm ${cat[0]}">${cat[1]}</span>${c.complete && !extra.length ? '<span class="chip sm t-green">profile complete</span>' : miss.length ? `<span class="chip sm t-amber">${miss.length} missing</span>` : ''}
      <span class="spacer"></span>${canEdit ? `${miss.length ? `<button type="button" class="btn btn-xs btn-primary" ${attr} data-focus="1">Complete missing</button>` : ''}<button type="button" class="btn btn-xs" ${attr}>${icon('edit')}Edit profile</button>` : ''}
      <button type="button" class="icon-btn sm ghost" ${driver ? `data-rmdrv="${index}"` : 'data-unset="customer"'} title="${driver ? 'Remove from this reservation' : 'Choose another customer'}">${icon('x')}</button></div>
    <dl class="ra-pkv">
      <dt>Contact</dt><dd>${esc([mob, c.email].filter(Boolean).join(' · ')) || '<span class="chip sm t-amber">no mobile / e-mail</span>'}${wa ? ` · WhatsApp ${esc(wa)}` : ''}</dd>
      <dt>Nationality</dt><dd>${esc(country(c.nationality) || '—')}${c.residence_country ? ` · lives in ${esc(country(c.residence_country))}` : ''}${c.dob ? ` · born ${dmy(c.dob)}` : ''}</dd>
      <dt>Address</dt><dd>${c.address ? esc(c.address) : full ? '<span class="chip sm t-amber">no address</span>' : '—'}</dd>
      ${docs.map(([l, no, e]) => `<dt>${l}</dt><dd>${no ? `<b class="mono">${esc(no)}</b> ${exp(e)}${full && !c[{ 'Emirates ID': 'eid_issue', 'UAE driving licence': 'dl_issue', Passport: 'passport_issue' }[l] || 'idl_issue'] ? ' <span class="chip sm t-amber">no issue date</span>' : ''}` : '<span class="chip sm t-amber">not on file</span>'}</dd>`).join('')}
      ${miss.length ? `<dt>Missing</dt><dd class="ra-missing">${esc(miss.map(k => MISS_LABEL[k] || k).join(', '))}</dd>` : ''}
    </dl></div>`;
}
const custCard = c => personCard(c);
const country = code => code && global.PCRCountries ? global.PCRCountries.name(code) || code : code || '';

/* =============================== reservation panel =============================== */
/** v136: a reservation with its money, as every action needs it */
async function resLoad(id) {
  let [r, mo] = await Promise.all([API.call('ra_get', { p_kind: 'reservation', p_id: id }), API.call('ra_res_money', { p_id: id }).catch(() => null)]);
  mo = mo || { invoices: [], payments: [], paid: 0, deposit_held: 0 };
  r.invoices = mo.invoices; r.payments = mo.payments; r.deposit_held = Number(mo.deposit_held || 0);
  if (r.contract_no) r.agreement_no = r.contract_no;   // same contract number as the rental it becomes
  return { r, mo };
}
const resOpen = r => ['pending', 'confirmed'].includes(r.status);
const resTotal = r => { const ex = (r.extras || []).filter(x => Number(x.amount)); return Number(r.calc.rent) + vat(r.calc.rent) + ex.reduce((s, x) => s + Number(x.amount) + (x.vat === false ? 0 : vat(x.amount)), 0); };
const resDue = (r, mo) => { const inv = mo.invoices.find(i => i.status === 'issued'); return (inv ? Number(inv.total) : resTotal(r)) - Number(mo.paid); };
/** the actions of a reservation, from its panel and from the opened row of the list. again() shows it once more, gone() after it ended */
async function resDo(a, r, mo, { again, gone }) {
  if (a === 'invoice') { const inv = await API.call('ra_res_invoice', { p_id: r.id }); const m2 = await API.call('ra_res_money', { p_id: r.id }); showInvoice(inv, r, Number(m2.paid)); return again(); }
  // receiving money on a reservation: its invoice is made first, so every payment is posted against it
  if (a === 'pay') { if (resOpen(r) && !r.invoices.some(i => i.status === 'issued')) { await API.call('ra_res_invoice', { p_id: r.id }); const m2 = await API.call('ra_res_money', { p_id: r.id }); r.invoices = m2.invoices; r.payments = m2.payments; } return receiveDialog(r, 'reservation', () => again('money')); }
  if (a === 'message') return composeMessage(r, 'reservation');
  if (a === 'paylink') return resLinkDialog(r, Math.max(r2(resDue(r, mo)), 0) + Math.max(r2(Number(r.deposit || 0) - Number(r.deposit_held || 0)), 0), () => again());
  if (a === 'finalize') return finalizeRes(r);
  if (a === 'agr') return openAgr(r.agreement_id);
  if (a === 'print') return printAgreement(r);
  if (a === 'confirm') { await API.call('ra_reservation_stage', { p_id: r.id, p_stage: 'confirmed', p_note: '' }); S.res = null; Toast.ok(`${r.contract_no || r.res_no} confirmed`); return again(); }
  if (a === 'noshow') { const v = await ask(`${r.res_no}: customer did not show up?`, '<label class="field"><span>Note</span><input class="input" name="reason" placeholder="e.g. no answer on the phone at delivery time"></label><p class="muted">The vehicle becomes free again for this period. No refund or charge is made automatically.</p>', 'Mark no-show'); if (!v) return; await API.call('ra_reservation_noshow', { p_id: r.id, p_reason: v.reason }); S.res = null; Toast.ok('Marked as no-show'); return gone(); }
  if (a === 'cancel') { const v = await ask(`Cancel ${r.res_no}?`, '<label class="field"><span>Reason</span><input class="input" name="reason"></label>', 'Cancel reservation'); if (!v) return; await API.call('ra_reservation_cancel', { p_id: r.id, p_reason: v.reason }); S.res = null; Toast.ok('Reservation cancelled'); return gone(); }
}
async function openRes(id, tab = 'overview') {
  const dr0 = $('#raDrawer'); if (S.openId !== 'r' + id || !dr0 || !dr0.classList.contains('open')) Panel.loading('calendar');
  S.openId = 'r' + id;
  let r, mo; try { ({ r, mo } = await resLoad(id)); } catch (e) { if (S.openId === 'r' + id) Panel.close(); return Toast.err(e.message); }
  if (S.openId !== 'r' + id) return;
  const c = r.calc, active = resOpen(r);
  const extras = (r.extras || []).filter(x => Number(x.amount));
  const sub = Number(c.rent) + extras.reduce((s, x) => s + Number(x.amount), 0), v = vat(c.rent) + extras.reduce((s, x) => s + (x.vat === false ? 0 : vat(x.amount)), 0);
  const resTabs = [['overview', 'Overview'], ...(r.source === 'website' ? [['website', 'Website']] : []), ['money', 'Ledger', mo.payments.filter(p => p.status === 'posted').length], ['handover', 'Handover', hoDone(r.handover) ? `${hoDone(r.handover)}/${HO_CHECKS.length}` : 0],
    ['payments', 'Payments'], ['previous', 'Previous rentals'], ['files', 'Files', Number(r.att_count) || 0], ['notes', 'Notes', (r.notes_list || []).length], ['customer', 'Customer'], ['history', 'History', (r.events || []).length]];
  const overview = () => `      <div class="money-grid ra-money"><div class="money"><small>Period</small><b>${c.days} day(s)${Number(r.free_days) ? ` <span class="chip sm t-green">+ ${r.free_days} free</span>` : ''}</b></div><div class="money"><small>Rent</small><b>${PCRAed.amt(money(c.rent))}</b></div><div class="money"><small>Total incl. VAT</small><b>${PCRAed.amt(money(sub + v))}</b></div><div class="money"><small>Deposit</small><b>${PCRAed.amt(money(r.deposit))}</b></div></div>
      ${r.salik_missing ? `<div class="ra-err"><b>Salik Tag Missing</b> — This vehicle cannot be assigned to a rental until its Salik tag number is added. <a href="../vehicles/#/vehicle/${r.vehicle_id}" target="_blank" rel="noopener">Open the vehicle ↗</a></div>` : ''}
      ${r.conflicts.length && active ? r.conflicts.map(x => `<div class="${x.block ? 'ra-err' : 'ra-warnbox'}">${x.kind === 'caryaati' ? `Caryaati contract ${esc(x.no)} (${esc(x.customer)}) is still open on this vehicle.` : x.kind === 'status' ? `Vehicle status: ${esc(x.status)}` : `Overlaps ${esc(x.no)} ${esc(x.customer)}`}</div>`).join('') : ''}
      ${active ? `<div class="panel"><h4>${icon('flag')}Stage <span class="spacer"></span><small class="muted">${r.stage_at ? 'since ' + when(r.stage_at) : ''}</small></h4><div class="ra-stages">${Object.entries(RES_STAGE).map(([k, [tone, label]]) => `<button type="button" class="ra-stage ${(r.stage || r.status) === k ? 'on' : ''}" data-stage="${k}" ${can('ra.reservations', 'edit') ? '' : 'disabled'}>${label}</button>`).join('')}</div></div>` : ''}
      <div class="panel"><h4>${icon('clock')}Period &amp; rate</h4><dl class="kv"><dt>Opening</dt><dd>${dmyhm(r.open_at)}</dd><dt>Closing</dt><dd>${dmyhm(r.close_at)}</dd><dt>Duration</dt><dd>${Number(r.free_days) ? `${c.days} paid day(s) + <b>${r.free_days} free day${Number(r.free_days) === 1 ? '' : 's'}</b> = ${c.days + Number(r.free_days)} days` : `${c.days} day(s) · ${c.hours} h`}</dd>
        <dt data-repl="reservation:${r.id}" hidden>Replacement car</dt><dd hidden></dd>
        <dt>Agreed rate</dt><dd>${PCRAed.amt(money(r.rate))} per ${r.rate_basis}${r.rate_default != null && Number(r.rate) !== Number(r.rate_default) ? ` <span class="chip t-amber"><span>vehicle rate AED ${money(r.rate_default)}</span></span>` : ''}</dd>
        ${extras.map(x => `<dt>${esc(x.label)}</dt><dd>${PCRAed.amt(money(x.amount))}${x.vat === false ? ' (no VAT)' : ''}</dd>`).join('')}
        <dt>Opening</dt><dd>${r.km_out != null ? Number(r.km_out).toLocaleString() + ' km' : '—'} · fuel ${r.fuel_out != null ? r.fuel_out + '%' : '—'}</dd>
        <dt>Allowance</dt><dd>${allowedKm(r, r.open_at, r.close_at).toLocaleString()} km for this period · ${Number(r.km_limit_daily || 200)} km / 24 h · ${Number(r.km_limit_month || 4500).toLocaleString()} km / 30 days · excess ${PCRAed.amt(money(r.extra_km_rate ?? 0.5))}/km · fuel ${PCRAed.amt(money(r.fuel_rate ?? 18.25))} per 5 %</dd>${r.notes ? `<dt>Notes</dt><dd>${esc(r.notes)}</dd>` : ''}</dl></div>
`;
  const resBody = k => k === 'overview' ? overview() : k === 'payments' ? '<div data-async data-paybox></div>' : k === 'previous' ? '<div data-async data-prevbox></div>' : k === 'money' ? '<div data-oldbal></div>' + (r.invoices.some(i => i.status === 'issued') || r.payments.length ? '' : `<div class="ra-warnbox">No invoice yet — it is made when you print the invoice or receive the first payment.</div>`) + ledgerPanel(r, 'reservation')
    : k === 'handover' ? handoverPanel(r, active && can('ra.reservations', 'edit'))
    : k === 'history' ? `<div class="panel"><h4>${icon('history')}History</h4>${timeline(r.events)}</div>` : '<div data-async></div>';
  let cur = tab;
  const dr = Panel.open(Panel.head(`${esc(r.contract_no || r.res_no)} <small class="muted">reservation ${esc(r.res_no)}</small>`, `${esc(r.customer.name)} · <span class="ra-plate">${esc(r.vehicle.plate)}</span>${esc([r.vehicle.make, r.vehicle.model].join(' '))}`,
    `${resStatusChip(r)}${catChip(c.category)}${global.PCR.RaWeb ? global.PCR.RaWeb.chip(r) : ''}${r.agreement_id ? `<span class="chip t-indigo plain">finalised → rental</span>` : ''}`, 'calendar') + `
    <div class="dr-tabs">${resTabs.map(([k, l, n]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${l}${n ? `<i>${n}</i>` : ''}</button>`).join('')}</div><div class="dr-body" id="resBody"></div>
`,
    `${active && can('ra.reservations', 'delete') ? '<button class="btn btn-sm ghost" data-a="cancel">Cancel</button><button class="btn btn-sm ghost" data-a="noshow">No-show</button>' : ''}<span class="spacer"></span>
     <button class="btn btn-sm" data-a="print">${icon('print')}Print agreement</button>
     ${active ? `<button class="btn btn-sm" data-a="invoice">${icon('receipt')}Print invoice</button>` : ''}
     <button class="btn btn-sm" data-a="message">${icon('mail')}Message</button>
     ${active && can('ra.payments', 'add') ? `<button class="btn btn-sm" data-a="paylink" title="Payment link for this reservation: request it from the provider, then send it by e-mail or WhatsApp">${icon('link')}Payment link</button>` : ''}
     ${active && can('ra.payments', 'add') ? `<button class="btn btn-sm" data-a="pay">${icon('cash')}Receive payment</button>` : ''}
     ${active && can('ra.reservations', 'edit') ? `<button class="btn btn-sm" data-a="edit">${icon('edit')}Edit</button>` : ''}
     ${active && can('ra.agreements', 'add') ? `<button class="btn btn-sm btn-primary" data-a="finalize">${icon('check')}Finalise</button>` : ''}
     ${r.agreement_id ? `<button class="btn btn-sm btn-primary" data-a="agr">Open ${esc(r.agreement_no)}</button>` : ''}`);
  const rb = $('#resBody', dr);
  const paint = k => { cur = k; $$('.dr-tabs button', dr).forEach(b => b.classList.toggle('on', b.dataset.tab === k)); rb.innerHTML = PCRAed.mark(resBody(k)); const box = $('[data-async]', rb);
    if (k === 'payments') paymentsTab(box, r, 'reservation'); if (k === 'files') filesTab(box, 'reservation', r.id); if (k === 'website' && global.PCR.RaWeb) global.PCR.RaWeb.tab(box, r, { changed: () => { S.resAll = null; }, refresh: () => openRes(r.id, 'website') }); if (k === 'notes') notesTab(box, 'reservation', r.id, r.notes_list); if (k === 'customer') customerTab(box, r);
    if (k === 'previous') prevTab(box, r, 'reservation'); if (k === 'money') oldBalanceBanner($('[data-oldbal]', rb), r, 'reservation', () => openRes(r.id, 'money')); };
  paint(tab);
  const act = { again: t => openRes(r.id, t || cur), gone: () => { Panel.close(); route(true); } }, receive = () => resDo('pay', r, mo, act);
  dr.onclick = async e => {
    const tb = e.target.closest('.dr-tabs [data-tab]'); if (tb) return paint(tb.dataset.tab);
    const pg = e.target.closest('[data-paygrp]'); if (pg) { const bx = pg.closest('[data-paybox]'); return paymentDetail(bx._groups[+pg.dataset.paygrp], r, 'reservation'); }
    // v108: Previous rentals — open one here (Back returns to this reservation); collect the old balance
    const pv = e.target.closest('[data-prevagr]'); if (pv) return openAgr(Number(pv.dataset.prevagr), 'money', { from: Number(pv.dataset.prevagr), to: r.id, kind: 'reservation', no: r.contract_no || r.res_no, tab: 'previous' });
    if (e.target.closest('[data-a="prevtab"]')) return paint('previous');
    if (e.target.closest('#resBody [data-a="pay"]')) { try { await receive(); } catch (err) { Toast.err(err.message); } return; }
    if (e.target.closest('#resBody')) { const lg = e.target.closest('[data-lg="receive"]'); if (lg) { e.stopPropagation(); try { await receive(); } catch (err) { Toast.err(err.message); } return; }
      if (await ledgerClick(e, r, 'reservation', () => openRes(r.id, 'money'), rb)) return; }
    const d = { stage: e.target.closest('[data-stage]')?.dataset.stage, rcpt: e.target.closest('[data-rcpt]')?.dataset.rcpt, rev: e.target.closest('[data-resrev]')?.dataset.resrev,
      inv: e.target.closest('[data-resinv]')?.dataset.resinv, ho: e.target.closest('[data-hosave]') };
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a && !d.stage && !d.rcpt && !d.rev && !d.inv && !d.ho) return;
    const due = () => resDue(r, mo);
    try {
      if (d.ho) { await saveHandover(dr, 'reservation', r.id); return openRes(r.id, cur); }
      if (d.rcpt) { const p = mo.payments.find(x => String(x.id) === d.rcpt); return showReceipt(p, r, due()); }
      if (d.inv) { const inv = mo.invoices.find(x => String(x.id) === d.inv); return showInvoice(inv, r, inv.status === 'issued' ? Number(mo.paid) : null); }
      if (d.rev) { const x = await ask('Reverse payment', '<p class="muted">The payment stays in the history as reversed.</p><label class="field"><span>Reason</span><input class="input" name="reason"></label>', 'Reverse'); if (!x) return; await API.call('ra_pay_reverse', { p_payment: Number(d.rev), p_reason: x.reason }); Toast.ok('Payment reversed'); return openRes(r.id, cur); }
      if (a === 'edit') return resForm(r.id, { back: true });
      if (d.stage) { await API.call('ra_reservation_stage', { p_id: r.id, p_stage: d.stage, p_note: '' }); S.res = null; Toast.ok(RES_STAGE[d.stage][1]); openRes(r.id, cur); if (location.hash.startsWith('#/reservations')) { await loadRes(); renderRes($('#view-reservations')); } return; }
      return await resDo(a, r, mo, act);
    } catch (err) { Toast.err(err.message); }
  };
}
function resMoneyPanel(r, mo, total, active) {
  const inv = (mo.invoices || []).find(i => i.status === 'issued'), t = inv ? Number(inv.total) : total, paid = Number(mo.paid || 0), bal = t - paid;
  return `<div class="panel"><h4>${icon('cash')}Payments &amp; invoice</h4>
    <div class="money-grid ra-money"><div class="money"><small>Total incl. VAT</small><b>${PCRAed.amt(money(t))}</b></div><div class="money ok"><small>Received</small><b>${PCRAed.amt(money(paid))}</b></div>
      <div class="money ${bal > 0.005 ? 'hl' : 'ok'}"><small>${bal < -0.005 ? 'Overpaid' : 'Outstanding'}</small><b>AED ${money(Math.abs(bal))}</b></div><div class="money"><small>Deposit held</small><b>${PCRAed.amt(money(mo.deposit_held))}</b></div></div>
    ${(mo.invoices || []).map(i => `<div class="mini-item ${i.status === 'void' ? 'ra-void' : ''}"><div class="grow"><b class="mono">${esc(i.invoice_no)}</b> · ${dmy(i.invoice_date)}<small class="muted" style="display:block">${i.status === 'void' ? 'VOID: ' + esc(i.void_reason) : 'Reservation invoice — becomes the rental invoice when finalised'}</small></div><b>AED ${money(i.total)}</b><button class="btn btn-xs" data-resinv="${i.id}">PDF</button></div>`).join('')
      || `<small class="muted">${active ? 'No invoice yet — “Print invoice” makes it.' : 'No invoice.'}</small>`}
    <h5 class="ra-sub-h">Payments</h5>${payRows(mo.payments, active && can('ra.payments', 'edit') ? 'data-resrev' : '')}
    ${bal < -0.005 ? '<div class="ra-warnbox">Overpaid — the difference is kept on the rental and settled at closing.</div>' : ''}</div>`;
}
// v103: the customer in full — Emirates ID / passport / licence with numbers, issue and expiry, gender, nationality, address
function custDocsKv(c) {
  const today = new Date().toISOString().slice(0, 10);
  const doc = (label, no, issue, exp, extra) => no ? `<div class="ra-doc"><b>${esc(label)}</b><span class="mono">${esc(no)}</span>${extra ? `<small>${esc(extra)}</small>` : ''}${issue ? `<small>issued ${dmy(issue)}</small>` : ''}${exp ? `<small class="${String(exp).slice(0, 10) < today ? 'ra-exp-bad' : ''}">expires ${dmy(exp)}${String(exp).slice(0, 10) < today ? ' · expired' : ''}</small>` : ''}</div>` : '';
  const ids = [doc('Emirates ID', c.eid_no, c.eid_issue, c.eid_expiry), doc('Passport', c.passport_no, c.passport_issue, c.passport_expiry, c.passport_country)].join('');
  const lic = [doc('UAE licence', c.dl_no, c.dl_issue, c.dl_expiry, c.dl_country && !/^(AE|UAE|United Arab Emirates)$/i.test(c.dl_country) ? c.dl_country : ''), doc('International licence', c.idl_no, c.idl_issue, c.idl_expiry, c.idl_country)].join('');
  const g = { male: 'Male', female: 'Female' }[String(c.gender || '').toLowerCase()] || '';
  return `<dt>ID / passport</dt><dd><div class="ra-docs">${ids || '—'}</div></dd><dt>Licence</dt><dd><div class="ra-docs">${lic || '—'}</div></dd>
    <dt>Gender</dt><dd>${g || '<span class="muted">not set</span>'}</dd>${c.nationality ? `<dt>Nationality</dt><dd>${esc(c.nationality)}</dd>` : ''}${c.dob ? `<dt>Date of birth</dt><dd>${dmy(c.dob)}</dd>` : ''}
    <dt>Address</dt><dd>${c.address ? esc(c.address) : '<span class="muted">not set</span>'}</dd>`;
}
function partyPanel(x, live) {
  const c = x.customer || {}, wa = waNumber(c), mail = c.email || (x.company && x.company.email) || '';
  const contact = live ? [wa ? `<button type="button" class="ra-contact" data-a="wa-cust" title="WhatsApp message">${icon('whatsapp')}+${esc(wa)}</button>` : '', mail ? `<button type="button" class="ra-contact" data-a="mail-cust" title="E-mail (company layout)">${icon('mail')}${esc(mail)}</button>` : ''].filter(Boolean).join(' ')
    : esc([c.mobile ? '+' + c.mobile : '', c.email].filter(Boolean).join(' · '));
  return `<div class="panel"><h4>${icon('people')}Customer${x.company ? ' &amp; company' : ''}${live ? '<span class="spacer"></span><button type="button" class="btn btn-xs ghost" data-a="cust-history">Rental history</button>' : ''}</h4><dl class="kv"><dt>Customer</dt><dd><a href="../customers/#/customer/${x.customer_id}" target="_blank" rel="noopener">${esc(c.name)} ↗</a></dd>
    <dt>Contact</dt><dd>${contact || '—'}</dd>${custDocsKv(c)}${x.agreement_no && x.status === 'closed' ? '<dt></dt><dd><small class="muted">Closed rental: the details as signed. “Correct” can take over the details of today.</small></dd>' : ''}
    ${x.company ? `<dt>Company</dt><dd>${esc(x.company.name)}${x.company.trn ? ' · TRN ' + esc(x.company.trn) : ''}</dd>` : ''}
    <dt>Additional drivers</dt><dd>${(x.drivers || []).map(d => esc(d.name) + (d.dl_no ? ` <small class="muted">(${esc(d.dl_no)})</small>` : '')).join('<br>') || 'None'}</dd></dl>${live ? '<div data-custhist hidden></div>' : ''}</div>`;
}
const timeline = ev => `<div class="timeline">${(ev || []).map(e => `<div class="tl"><b>${esc(e.summary || e.action)}</b><small>${when(e.at)}${e.username ? ' · ' + esc(e.username) : ''}</small>${e.changes && Object.keys(e.changes).length ? `<div class="ra-chg">${Object.entries(e.changes).slice(0, 10).map(([k, v]) => `<span>${esc(k.replace(/_/g, ' '))}: <s>${esc(fmtVal(v[0]))}</s> → ${esc(fmtVal(v[1]))}</span>`).join('')}</div>` : ''}</div>`).join('') || '<small class="muted">No history yet.</small>'}</div>`;
const fmtVal = v => v == null || v === '' ? '—' : typeof v === 'object' ? JSON.stringify(v).slice(0, 60) : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v) ? dmyhm(v) : String(v).slice(0, 60);

/* ---------- v80: gender (Customers Base) — asked wherever a customer has none yet ---------- */
const GENDER = { male: 'Male', female: 'Female' };
async function liveGender(cid) {
  if (!cid) return null;
  try { const x = await API.call('ra_print_extra', { p_customer: Number(cid), p_vehicle: null }); return (x && x.customer && x.customer.gender) || null; } catch (e) { return null; }
}
const genderAsk = c => c && !c.gender ? `<div class="ra-gneed">${icon('alert')}<span><b>Gender not set</b> for ${esc(c.name)} — needed for the rental agreement.</span><span class="spacer"></span><button type="button" class="btn btn-xs" data-setg="male">Male</button><button type="button" class="btn btn-xs" data-setg="female">Female</button></div>` : '';
async function setGender(c, g) {
  await API.call('ra_customer_gender', { p_customer: Number(c.id), p_gender: g });
  c.gender = g; Toast.ok(`${GENDER[g]} — saved to ${c.name}'s profile`);
}

/* ---------- finalise (v136): the reservation panel itself, opened with "Finalise" ---------- */
async function finalizeRes(r) {
  if (r.salik_missing) return Toast.err('Salik Tag Missing', 'This vehicle cannot be assigned to a rental until its Salik tag number is added.');   // the database refuses it too
  return resForm(r.id, { finalize: true });
}
// v144: the money received at the handover: the Receive payment window itself, on the new rental, with its rent and deposit filled in
async function handoverPay(a, here) {
  const later = 'The rental is made. Take the payment with “Receive payment” on the rental.';
  let ag = null;
  for (let k = 0; k < 3 && !ag; k += 1) { try { ag = await API.call('ra_get', { p_kind: 'agreement', p_id: a.id }); } catch (e) { if (k === 2) return Toast.warn('The payment window could not be opened', later); await new Promise(res => setTimeout(res, 900 * (k + 1))); } }
  let posted = false;
  await receiveDialog(ag, 'agreement', async () => { posted = true; if (here && S.openId === a.id) await reopen(a.id, 'money'); }, { handover: true });
  if (!posted) Toast.warn('No payment was posted', later);
}

/* =============================== agreements =============================== */
async function openDeep(dp) {
  await openAgr(dp.id, dp.act === 'deprefund' || dp.act === 'deposit' ? 'deposit' : dp.act === 'vehicle' || dp.act === 'exchange' ? 'vehicle' : dp.act ? 'money' : 'overview');
  if (!dp.act || dp.act === 'vehicle' || dp.act === 'money' || dp.act === 'deposit') return;
  const x = await API.call('ra_get', { p_kind: 'agreement', p_id: dp.id }), reopen = () => openAgr(dp.id, 'money');
  if (dp.act === 'deprefund') { if (await depositRefund(x, ledgerOf(x, 'agreement'))) openAgr(dp.id, 'deposit'); }
  if (dp.act === 'credit') await creditDialog(x, 'agreement', reopen);
  if (dp.act === 'exchange' && x.status === 'open' && S.can.edit) await exchangeForm(x, dp.arg);   // v137: from the replacement cars
}
async function loadAgr() {
  const f = Object.assign({ view: S.view === 'list' ? 'all' : S.view, renew_days: settings().renew_days || 3 }, DAY_VIEWS.includes(S.view) && !S.f.day ? { limit: 2000 } : {}, S.f.day ? { day: S.f.day } : {}, S.f.status ? { status: S.f.status } : {}, S.f.q ? { q: S.f.q } : {}, S.f.from ? { from: S.f.from, date_field: S.f.date_field } : {}, S.f.to ? { to: S.f.to, date_field: S.f.date_field } : {},
    S.f.category ? { category: S.f.category } : {}, S.f.overdue ? { overdue: true } : {}, S.f.pay ? { pay: S.f.pay } : {});
  const r = await API.call('ra_agreements_list', { p_f: f });
  S.agr = r.rows || []; S.counts = r.counts || {}; S.can = r.can || {}; S.settings = r.settings || {}; badges();
}
const activeF = () => { const f = S.f, out = [];
  if (f.q) out.push(`“${f.q}”`); if (f.status) out.push(f.status === 'open' ? 'open contracts' : 'closed contracts');
  if (f.from || f.to) out.push(`${({ close: 'drop off', returned: 'closed' })[f.date_field] || 'departure'} ${f.from && f.from === f.to ? (f.from === todayIso() ? 'today' : dmy(f.from)) : `${f.from ? dmy(f.from) : '…'} – ${f.to ? dmy(f.to) : '…'}`}`);
  if (f.category) out.push(f.category === 'short' ? 'daily' : 'monthly'); if (f.pay) out.push(f.pay === 'due' ? 'balance to pay' : 'settled'); if (f.overdue) out.push('overdue');
  return out; };
async function applyF(el) { S.fd.day = ''; S.f = { ...S.fd }; const t = $('#agTable', el); if (t) t.innerHTML = Skel.table(8); await loadAgr(); renderAgr(el); const i = $('#agQ', el); if (i && S.f.q) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
function renderAgr(el) {
  if (!S.fd) S.fd = { ...S.f };
  const c = S.counts, rows = S.agr || [];
  const ren = S.view === 'renewals';
  el.innerHTML = PCRAed.mark(`
    <div class="kpis ra-kpis k6">
      ${kpi('t-amber', 'clock', 'Due today / tomorrow', c.today || 0, 'returns, renewals, overdue', 'data-go="today"')}
      ${kpi('t-rose', 'alert', 'Overdue', c.overdue || 0, 'past the closing time, still open', 'data-overdue="1"')}
      ${kpi('t-violet', 'refresh', 'Monthly renewals', c.renewals || 0, `ending within ${settings().renew_days} days`, 'data-gorenew="1"')}
      ${kpi('t-teal', 'key', 'Short-term rentals', c.open_short || 0, 'open · daily / weekly', 'data-go="short"')}
      ${kpi('t-indigo', 'calendar', 'Monthly rentals', c.open_monthly || 0, 'open · 30 days or more', 'data-go="monthly"')}
      ${kpi('t-slate', 'archive', 'Closed rentals', c.closed || 0, `${c.closed_today || 0} closed today`, 'data-go="closed"')}
    </div>
    <div class="filters ra-filters" id="agFilters">
      <div class="ra-search">${icon('search')}<input id="agQ" type="search" placeholder="Contract no. (CNo-…), reservation no., customer, mobile, e-mail, plate, model, company…" value="${esc(S.fd.q)}"></div>
      ${S.view === 'list' ? `<label><select class="select input-sm" data-f="status"><option value="">All contracts</option><option value="open" ${S.fd.status === 'open' ? 'selected' : ''}>Open</option><option value="closed" ${S.fd.status === 'closed' ? 'selected' : ''}>Closed</option></select></label>` : ''}
      <label><select class="select input-sm" data-f="date_field" title="Which date the range is for"><option value="open" ${S.fd.date_field === 'open' ? 'selected' : ''}>Departure</option><option value="close" ${S.fd.date_field === 'close' ? 'selected' : ''}>Drop off</option><option value="returned" ${S.fd.date_field === 'returned' ? 'selected' : ''}>Closes</option></select>
        <input class="input input-sm" type="date" data-f="from" value="${esc(S.fd.from)}" title="From"><input class="input input-sm" type="date" data-f="to" value="${esc(S.fd.to)}" title="To"></label>
      <label><select class="select input-sm" data-f="category"><option value="">Daily + monthly</option><option value="short" ${S.fd.category === 'short' ? 'selected' : ''}>Daily</option><option value="monthly" ${S.fd.category === 'monthly' ? 'selected' : ''}>Monthly</option></select></label>
      <label><select class="select input-sm" data-f="pay"><option value="">Any payment status</option><option value="due" ${S.fd.pay === 'due' ? 'selected' : ''}>Balance to pay</option><option value="settled" ${S.fd.pay === 'settled' ? 'selected' : ''}>Settled</option></select></label>
      <label class="ra-chk"><input type="checkbox" data-f="overdue" ${S.fd.overdue ? 'checked' : ''}>Overdue only</label>
      <button class="btn btn-sm btn-primary" data-apply-f>${icon('filter')}Apply filters</button>
      ${activeF().length ? `<button class="btn btn-sm ghost" data-clear-f>Clear</button>` : ''}${DAY_VIEWS.includes(S.view) && !S.f.day ? '<button class="btn btn-sm ghost" data-today-f title="Back to today’s rentals">Today</button>' : ''}
      <span class="ra-unapplied" id="agUnapplied" hidden>Changes not applied yet</span>
      ${S.can.pay ? `<span class="spacer"></span><button class="btn btn-sm" data-links title="Download the payment-link batch file for the provider, and add the links they send back">${icon('link')}Payment links</button>` : ''}
    </div>
    ${S.f.day ? `<div class="ra-dayinfo">${icon('calendar')}<span>Showing <b>today’s rentals</b> (departing, due back or returned today) · ${rows.length}${S.view === 'closed' ? ' closed' : ''}</span><button class="btn btn-xs" data-loadall>${icon('download')}Load all ${esc(S.view === 'list' ? 'rentals' : AG_VIEWS[S.view][0].toLowerCase())}</button><small class="muted">— or search / use the filters: only what you ask for is loaded</small></div>` : ''}
    ${activeF().length ? `<div class="ra-active-f">Filters: ${activeF().map(x => `<span class="chip sm t-indigo">${esc(x)}</span>`).join('')}</div>` : ''}
    ${ren && edit ? `<div class="ra-steps"><span><b>1</b>Tick the rentals → <em>Prepare renewals (+30 days)</em></span><span><b>2</b><em>Payment links (batch file)</em> → upload to the provider → add the links back</span><span><b>3</b><em>E-mail renewals</em> — one Pay button, invoices, Salik trips, fines (tickets), agreement</span></div>` : ''}
    <div id="agTable"></div>`);
  const edit = S.can.edit;
  const t = new DataTable($('#agTable', el), { title: AG_VIEWS[S.view][0], exportName: `agreements_${S.view}`, rowKey: r => r.id, pageSize: 50, psKey: 'ra_ps', search: false, selectable: ren && edit,
    canExport: !!S.can.export, bulk: ren && edit ? '<button class="btn btn-xs btn-primary" data-bulk="prepare">Prepare renewals (+30 days)</button><button class="btn btn-xs" data-bulk="links">Payment links (batch file)</button><button class="btn btn-xs" data-bulk="mail">E-mail renewals (send all)</button>' : '',
    sort: S.view === 'list' ? { key: 'open_at', dir: 'desc' } : { key: 'close_at', dir: 'asc' },
    columns: [
      { key: 'agreement_no', label: 'Contract', html: r => `<b class="mono">${esc(r.agreement_no)}</b><span class="ra-sub">${r.res_no ? esc(r.res_no) : ''}${r.version > 1 ? ` · v${r.version}` : ''}</span>` },
      { key: 'customer', label: 'Customer', html: r => `<span class="ra-name">${esc(r.customer.name)}</span><span class="ra-sub">${esc(r.company ? r.company.name : r.customer.mobile ? '+' + r.customer.mobile : '')}</span>`, get: r => r.customer.name },
      { key: 'vehicle', label: 'Vehicle', html: r => `<span class="ra-plate">${esc(r.vehicle.plate)}</span><span class="ra-sub">${esc([r.vehicle.make, r.vehicle.model].filter(Boolean).join(' '))}</span>`, get: r => r.vehicle.plate },
      { key: 'open_at', label: 'From', html: r => `<span class="mono">${dmyhm(r.open_at)}</span>` },
      { key: 'close_at', label: 'To', html: r => `<span class="mono">${dmyhm(r.close_at)}</span>${r.status === 'open' ? dueChip(r.close_at, 'open') : ''}${r.first_close_at && String(r.first_close_at) !== String(r.close_at) ? `<span class="ra-sub">extended · first to ${dmy(r.first_close_at)}</span>` : ''}` },
      { key: 'returned_at', label: 'Closed', html: r => r.returned_at ? `<span class="mono">${dmyhm(r.returned_at)}</span>` : '<span class="muted">—</span>', get: r => r.returned_at || '' },
      { key: 'category', label: 'Category', html: r => catChip(r.category) },
      { key: 'rate', label: 'Rate', align: 'right', numeric: true, html: r => `AED ${money(r.rate)}<span class="ra-sub">per ${r.rate_basis}</span>`, get: r => Number(r.rate) },
      { key: 'balance', label: 'Balance', align: 'right', numeric: true, html: r => { const b = balOf(r); return `<b class="${b > 0.005 ? 'ra-due' : 'ra-okc'}">AED ${money(b)}</b><span class="ra-sub">${b > 0.005 ? 'to pay' : 'settled'}</span>`; }, get: r => balOf(r) },
      { key: 'status', label: 'Status', html: r => `<span class="chip ${({ open: 't-teal', closed: 't-slate', cancelled: 't-rose' })[r.status]}">${r.status}</span>${r.pending_renewal ? `<span class="ra-sub"><span class="chip t-amber">renewal ${r.pending_renewal.emailed_at ? 'e-mailed · ' : ''}unpaid</span></span>` : ''}` }
    ], onRowClick: r => openAgr(r.id), emptyText: S.view === 'today' ? 'Nothing due today or tomorrow.' : S.f.day ? `No ${S.view === 'closed' ? 'closed rental' : S.view === 'short' ? 'daily rental' : S.view === 'monthly' ? 'monthly rental' : 'rental'} departs, is due back or was returned today — “Load all”, or search / use the filters.` : 'No agreement matches.' });
  t.setRows(rows);
  el.onclick = async e => {
    if (e.target.closest('[data-gorenew]')) { location.hash = '#/renewals'; return; }
    const go = e.target.closest('[data-go]'); if (go) { location.hash = '#/agreements/' + go.dataset.go; return; }
    if (e.target.closest('[data-goopen]')) { S.prevView = 'list'; S.f = Object.assign(LIST_DEF(), { from: '', to: '', status: 'open' }); S.fd = { ...S.f }; if (location.hash === '#/agreements/list') { await loadAgr(); renderAgr(el); } else location.hash = '#/agreements/list'; return; }
    if (e.target.closest('[data-overdue]')) { location.hash = '#/agreements/overdue'; return; }
    if (e.target.closest('[data-apply-f]')) return applyF(el);
    if (e.target.closest('[data-clear-f]')) { S.f = DAY_VIEWS.includes(S.view) ? LIST_DEF() : BLANK_F(); S.fd = { ...S.f }; await loadAgr(); renderAgr(el); return; }
    if (e.target.closest('[data-today-f]')) { S.f = LIST_DEF(); S.fd = { ...S.f }; await loadAgr(); renderAgr(el); return; }
    if (e.target.closest('[data-loadall]')) { S.f = BLANK_F(); S.fd = { ...S.f }; const t = $('#agTable', el); if (t) t.innerHTML = Skel.table(10); await loadAgr(); renderAgr(el); return; }
    const b = e.target.closest('[data-bulk]');
    if (e.target.closest('[data-links]')) { try { const sel = t.selectedRows(); await linkBatch(sel, sel.length ? null : t.view); } catch (err) { Toast.err(err.message); } return; }
    if (b) { const sel = t.selectedRows(); if (!sel.length) return Toast.warn('Select agreements first.'); try { if (b.dataset.bulk === 'prepare') await prepareRenewals(sel); else if (b.dataset.bulk === 'links') await linkBatch(sel); else await mailRenewals(sel); } catch (err) { Toast.err(err.message); } }
  };
  // filters are chosen first and run together with Apply (or Enter in the search box)
  const dirty = () => { const u = $('#agUnapplied', el); if (u) u.hidden = JSON.stringify(S.fd) === JSON.stringify(S.f); };
  el.onchange = e => { const k = e.target.dataset.f; if (!k) return; S.fd[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; dirty(); };
  $('#agQ', el).oninput = e => { S.fd.q = e.target.value.trim(); dirty(); };
  $('#agQ', el).onkeydown = e => { if (e.key === 'Enter') applyF(el); };
}

/* =============================== Renewals: one page for the monthly renewals =============================== */
// pick the days (quick buttons) → tick → 1 Renew (+30 days) → 2 Payment links (batch file) → 3 Send billing
const dPlus = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return localIso(d).slice(0, 10); };
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayLabel = iso => { const d = new Date(iso + 'T12:00:00'); return `${WD[d.getDay()]} ${d.getDate()} ${MO[d.getMonth()]}`; };
const RB_QUICK = [['today', 'Today', 0, 0], ['d1', 'Tomorrow', 1, 1], ['d2', 'Day after', 2, 2], ['d3', 'In 3 days', 3, 3], ['d4', 'In 4 days', 4, 4], ['d5', 'In 5 days', 5, 5], ['next5', 'Next 5 days', 1, 5], ['week', 'Next 7 days', 0, 7]];
const rbStage = r => {
  const rn = r.renewal;
  if (rn && rn.status === 'active') return 'paid';
  if (!r.pending_renewal) return 'renew';
  if (!(r.link && r.link.ready) && !(rn && rn.emailed_at)) return 'link';
  if (!(rn && rn.emailed_at)) return 'send';
  return 'wait';
};
const RB_STAGE = { renew: ['1 · Renew', 't-amber'], link: ['2 · Payment link', 't-sky'], send: ['3 · Send billing', 't-violet'], wait: ['Waiting for payment', 't-indigo'], paid: ['Paid · renewed', 't-green'] };
async function renderRenewals(el) {
  S.view = 'renewalsBoard';
  if (!S.rb) S.rb = { quick: 'next5', from: dPlus(1), to: dPlus(5), scope: 'monthly', stage: '' };
  const f = S.rb;
  if (!/^20\d\d-\d\d-\d\d$/.test(f.from || '') || !/^20\d\d-\d\d-\d\d$/.test(f.to || '')) Object.assign(f, { quick: 'next5', from: dPlus(1), to: dPlus(5) });
  let rows = [];
  try { rows = await API.call('ra_renewal_board', { p_from: f.from, p_to: f.to, p_scope: f.scope }) || []; }
  catch (e) { el.innerHTML = PCRAed.mark(`<div class="card empty-state"><h3>Could not load</h3><p>${esc(/Could not find|does not exist|schema cache/i.test(e.message) ? 'Run migrations/SQL_034.sql in Supabase (SQL Editor → paste → Run), then reload.' : e.message)}</p></div>`); return; }
  rows.forEach(r => { r.stage = rbStage(r); r.due_total = Number(r.due.invoiced) - Number(r.due.paid) + Number(r.due.salik) + Number(r.due.fines); });
  S.rbRows = rows;
  const edit = S.can.edit, pay = !!S.can.pay;
  const of = st => rows.filter(r => r.stage === st);
  const list = f.stage ? rows.filter(r => r.stage === f.stage) : rows;
  const chip = (k, n, lbl, tone) => `<button class="rb-step ${f.stage === k ? 'on' : ''} ${tone}" data-rbstage="${k}"><b>${n}</b><span>${lbl}</span></button>`;
  const sumRent = rows.reduce((t, r) => t + (r.renewal ? Number(r.renewal.total) : Number(r.rate) * (r.rate_basis === 'month' ? 1.05 : 0)), 0);
  el.innerHTML = PCRAed.mark(`
    <div class="card rb-head">
      <div class="rb-quick">${RB_QUICK.map(([k, l, a, b]) => `<button class="rb-q ${f.quick === k ? 'on' : ''}" data-rbq="${k}"><b>${l}</b><small>${a === b ? dayLabel(dPlus(a)) : `${dayLabel(dPlus(a))} – ${dayLabel(dPlus(b))}`}</small></button>`).join('')}</div>
      <div class="rb-range">
        <label>From <input type="date" class="input input-sm" data-rbf="from" value="${esc(f.from)}"></label>
        <label>To <input type="date" class="input input-sm" data-rbf="to" value="${esc(f.to)}"></label>
        <select class="select input-sm" data-rbf="scope"><option value="monthly" ${f.scope === 'monthly' ? 'selected' : ''}>Monthly rentals</option><option value="all" ${f.scope === 'all' ? 'selected' : ''}>All open rentals</option></select>
        <span class="spacer"></span><button class="btn btn-sm ghost" data-rbreload title="Load again">${icon('refresh')}Refresh</button>
      </div>
    </div>
    <div class="rb-steps">
      ${chip('', rows.length, `ending ${f.from === f.to ? dayLabel(f.from) : `${dayLabel(f.from)} – ${dayLabel(f.to)}`}`, 't-slate')}
      ${chip('renew', of('renew').length, 'to renew', 't-amber')}${chip('link', of('link').length, 'need a payment link', 't-sky')}${chip('send', of('send').length, 'billing to send', 't-violet')}${chip('wait', of('wait').length, 'waiting for payment', 't-indigo')}${chip('paid', of('paid').length, 'paid · renewed', 't-green')}
    </div>
    ${edit ? `<div class="ra-steps rb-how"><span><b>1</b>Tick all (box in the header) → <em>Renew (+30 days)</em></span><span><b>2</b><em>Payment links</em> → download the batch file → upload to the provider → add the links back</span><span><b>3</b><em>Send billing</em> — one e-mail each: Pay button, billing summary (Salik / fines as one line), tickets &amp; trips report if you want</span></div>` : ''}
    <div id="rbTable"></div>`);
  const t = new DataTable($('#rbTable', el), { title: 'Monthly Renewals', exportName: `renewals_${f.from}_${f.to}`, rowKey: r => r.id, pageSize: 100, psKey: 'rb_ps', search: true, selectable: edit, canExport: !!S.can.export,
    bulk: edit ? `<button class="btn btn-xs btn-primary" data-rbbulk="renew">${icon('refresh')}1 · Renew (+30 days)</button>${pay ? `<button class="btn btn-xs" data-rbbulk="links">${icon('link')}2 · Payment links</button>` : ''}<button class="btn btn-xs btn-primary" data-rbbulk="mail">${icon('mail')}3 · Send billing</button>` : '',
    sort: { key: 'sort_at', dir: 'asc' },
    columns: [
      { key: 'agreement_no', label: 'Contract', html: r => `<b class="mono">${esc(r.agreement_no)}</b><span class="ra-sub">${esc(r.res_no || '')}</span>` },
      { key: 'customer', label: 'Customer', html: r => `<span class="ra-name">${esc(r.customer.name)}</span><span class="ra-sub">${esc(r.company ? r.company.name : (r.customer.email || (r.customer.mobile ? '+' + r.customer.mobile : '')))}</span>`, get: r => r.customer.name },
      { key: 'vehicle', label: 'Vehicle', html: r => `<span class="ra-plate">${esc(r.vehicle.plate)}</span><span class="ra-sub">${esc([r.vehicle.make, r.vehicle.model].filter(Boolean).join(' '))}</span>`, get: r => r.vehicle.plate },
      { key: 'sort_at', label: 'Ends', html: r => { const at = r.renewal ? r.renewal.from_at : r.close_at, d = Math.round((new Date(String(at).slice(0, 10) + 'T12:00:00') - new Date(todayIso() + 'T12:00:00')) / 864e5);
          return `<span class="mono">${dmyhm(at)}</span><span class="ra-sub ${d <= 0 ? 'ra-due' : ''}">${d < 0 ? `${-d} day(s) ago` : d === 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d} days`}</span>`; }, get: r => r.sort_at },
      { key: 'rate', label: 'Rate', align: 'right', numeric: true, html: r => `AED ${money(r.rate)}<span class="ra-sub">per ${r.rate_basis}</span>`, get: r => Number(r.rate) },
      { key: 'renewal', label: '1 · Renewal', html: r => { const rn = r.renewal, pr = r.pending_renewal;
          if (rn && rn.status === 'active') return `<span class="chip sm t-green">paid</span><span class="ra-sub">to ${dmy(rn.to_at)}</span>`;
          if (pr) return `<span class="chip sm t-amber plain mono">${esc((rn && rn.invoice_no) || 'prepared')}</span><span class="ra-sub">${PCRAed.amt(money(pr.total))} · to ${dmy(pr.to_at)}</span>`;
          return '<span class="muted">not prepared</span>'; }, get: r => r.pending_renewal ? 1 : 0 },
      { key: 'link', label: '2 · Link', html: r => r.link ? `<span class="chip sm ${r.link.ready ? 't-green' : r.link.status === 'paid' ? 't-teal' : 't-amber'}">${r.link.ready ? 'ready' : r.link.status}</span><span class="ra-sub">${PCRAed.amt(money(r.link.amount))}</span>` : '<span class="muted">—</span>', get: r => r.link ? (r.link.ready ? 2 : 1) : 0 },
      { key: 'mail', label: '3 · Billing', html: r => { const rn = r.renewal; return rn && rn.emailed_at ? `<span class="chip sm t-indigo">e-mailed</span><span class="ra-sub">${dmy(rn.emailed_at)}${rn.email_count > 1 ? ` · ${rn.email_count}×` : ''}</span>` : '<span class="muted">not sent</span>'; }, get: r => (r.renewal && r.renewal.emailed_at) || '' },
      { key: 'extras', label: 'Salik · fines', html: r => (r.salik_open || r.fines_open) ? `${r.salik_open ? `<span class="chip sm t-slate plain">${r.salik_open} Salik</span> ` : ''}${r.fines_open ? `<span class="chip sm t-rose plain">${r.fines_open} fine${r.fines_open === 1 ? '' : 's'}</span>` : ''}<span class="ra-sub">${PCRAed.amt(money(Number(r.due.salik) + Number(r.due.fines)))}</span>` : '<span class="muted">—</span>', get: r => Number(r.due.salik) + Number(r.due.fines) },
      { key: 'due_total', label: 'Due now', align: 'right', numeric: true, html: r => `<b class="${r.due_total > 0.005 ? 'ra-due' : 'ra-okc'}">AED ${money(r.due_total)}</b>`, get: r => r.due_total },
      { key: 'stage', label: 'Next', html: r => `<span class="chip ${RB_STAGE[r.stage][1]}">${RB_STAGE[r.stage][0]}</span>`, get: r => ['renew', 'link', 'send', 'wait', 'paid'].indexOf(r.stage) }
    ], onRowClick: r => openAgr(r.id),
    emptyText: f.scope === 'monthly' ? 'No monthly rental ends on these days. Choose other days, or “All open rentals”.' : 'No open rental ends on these days.' });
  t.setRows(list);
  const reload = () => renderRenewals(el);
  el.onclick = async e => {
    const q = e.target.closest('[data-rbq]'); if (q) { const x = RB_QUICK.find(y => y[0] === q.dataset.rbq); Object.assign(f, { quick: x[0], from: dPlus(x[2]), to: dPlus(x[3]), stage: '' }); return reload(); }
    const st = e.target.closest('[data-rbstage]'); if (st) { f.stage = f.stage === st.dataset.rbstage ? '' : st.dataset.rbstage; return reload(); }
    if (e.target.closest('[data-rbreload]')) return reload();
    const b = e.target.closest('[data-rbbulk]'); if (!b) return;
    const sel = t.selectedRows(); if (!sel.length) return Toast.warn('Tick the rentals first (the box in the header ticks all).');
    try {
      if (b.dataset.rbbulk === 'renew') { const todo = sel.filter(r => r.stage === 'renew'); if (!todo.length) return Toast.warn('The ticked rentals are already renewed / prepared.'); await prepareRenewals(todo); }
      else if (b.dataset.rbbulk === 'links') { const todo = sel.filter(r => r.stage !== 'paid'); if (!todo.length) return Toast.warn('The ticked rentals are already paid.'); await linkBatch(todo, t.view); const wrap = $('#modalWrap'); const obs = new MutationObserver(() => { if (wrap.hidden) { obs.disconnect(); reload(); } }); obs.observe(wrap, { attributes: true, attributeFilter: ['hidden'] }); }
      else await mailRenewals(sel.filter(r => r.stage !== 'paid'));
    } catch (err) { Toast.err(err.message); }
  };
  // v80: dates load only once complete and valid (typing or clearing a date does not search)
  let rbT;
  const rbDate = v => /^(20\d\d)-\d\d-\d\d$/.test(v || '') && !isNaN(Date.parse(v + 'T12:00:00'));
  el.onchange = e => { const k = e.target.dataset.rbf; if (!k) return;
    if (k === 'scope') { f.scope = e.target.value; return reload(); }
    const v = e.target.value; e.target.classList.toggle('bad', !!v && !rbDate(v));
    if (!rbDate(v)) return;    // empty or half-typed: keep the last good range, no search
    clearTimeout(rbT); rbT = setTimeout(() => { if (!el.isConnected) return; f[k] = v; f.quick = ''; if (f.to < f.from) { if (k === 'from') f.to = f.from; else f.from = f.to; } reload(); }, 450); };
  el.oninput = e => { if (e.target.dataset.rbf && e.target.type === 'date') clearTimeout(rbT); };
}

/* =============================== v104: Payments tab — every payment received at once is one entry =============================== */
// The Receive payment dialog sends its parts (one receipt per method) with the keys "B<batch>~<n>" → ra.receipts.batch_key.
// Older receipts are one entry each; payments with no receipt (older card / link postings, credit moves) are one entry each.
const PAY_ICON = { card: 'idcard', link: 'link', cash: 'cash', bank: 'building', other: 'wallet', credit: 'coins' };
// v110: a receipt / payment paid from the deposit or the customer credit
// v124: a deposit moved from another rental is named as that, not as a payment with customer credit
const depMoved = p => p.method === 'credit' && ['deposit', 'deposit_refund'].includes(p.kind) && /^(DEPMOVE|DEPXFER|DEPCARRY|DEPBACK|CYDEP|CLOSEDEP)-/.test(p.idem_key || '') ? (/^Deposit /.test(p.reference || '') ? p.reference : depPayName(p)) : '';
const adjName = p => (p && (p.source === 'deposit' || (p.method === 'other' && p.reference === 'Adjusted from the security deposit'))) ? 'Adjusted from deposit'
  : (p && (p.source === 'credit' || (p.method === 'other' && p.reference === 'Adjusted from customer credit'))) ? 'Adjusted from credit' : '';
const methodName = p => depMoved(p) || adjName(p) || METHOD[p.method] || p.method;
const payTxt = p => depMoved(p) || adjName(p) ? depMoved(p) || adjName(p) : [METHOD[p.method] || p.method, p.card_last4 ? `${p.card_network || 'Card'} •••• ${p.card_last4}` : '', p.reference || '', p.gateway_ref ? 'gateway ' + p.gateway_ref : ''].filter(Boolean).join(' · ');
function payGroups(x, rcs) {
  const inv = id => (x.invoices || []).find(i => i.id === id);
  const groups = new Map();
  const own = x.payments || (x.money && x.money.payments) || [];
  (rcs || []).forEach(rc => { if (rc.method === 'credit') { const p = own.find(z => z.receipt_id === rc.id && /^deposit/.test(z.kind)); if (p) Object.assign(rc, { kind: p.kind, idem_key: p.idem_key, reference: p.reference }); } const k = rc.batch_key || 'R' + rc.id; if (!groups.has(k)) groups.set(k, { key: k, receipts: [], loose: [] }); groups.get(k).receipts.push(rc); });
  (x.payments || []).filter(p => !p.receipt_id && p.status !== 'deleted').forEach(p => groups.set('P' + p.id, { key: 'P' + p.id, receipts: [], loose: [p] }));
  return [...groups.values()].map(g => {
    const lines = g.receipts.flatMap(rc => (rc.lines || []).map(l => Object.assign({}, l, { rc })))
      .concat(g.loose.map(p => { const i = inv(p.invoice_id); return { id: p.id, kind: p.kind, amount: Number(p.amount), status: p.status, invoice_id: p.invoice_id, invoice_no: i ? i.invoice_no : '', invoice_kind: i ? i.kind : '', item_kind: p.item_kind, item: '', p }; }));
    const posted = lines.filter(l => l.status === 'posted');
    const first = g.receipts[0] || g.loose[0];
    const parts = g.receipts.length ? g.receipts.map(rc => ({ rc, method: rc.method, text: payTxt(rc), amount: Number(rc.total) })) : g.loose.map(p => ({ method: p.method, kind: p.kind, idem_key: p.idem_key, reference: p.reference, text: payTxt(p), amount: Number(p.amount) }));
    return { key: g.key, receipts: g.receipts, loose: g.loose, lines, posted, first, parts,
      paid_at: first.paid_at, created_at: first.created_at, by: first.created_by || '', note: first.note || '',
      total: r2(posted.reduce((t, l) => t + (l.kind === 'deposit_refund' ? 0 : Number(l.amount)), 0)),
      refunded: r2(posted.filter(l => l.kind === 'deposit_refund').reduce((t, l) => t + Number(l.amount), 0)),
      state: !posted.length ? 'reversed' : posted.length < lines.length ? 'partly reversed' : 'posted',
      nos: g.receipts.map(rc => rc.receipt_no).concat(g.loose.map(p => p.receipt_no).filter(Boolean)) };
  }).sort((p, q) => String(q.created_at).localeCompare(String(p.created_at)));
}
// what a payment was for, in a few words: "Rent INV-… · Salik 3 trips · Deposit"
function payFor(lines) {
  const out = [], cnt = {};
  lines.forEach(l => {
    if (l.item_kind) { const k = l.item_kind === 'fine' ? 'fine' : (l.svc || 'salik'); cnt[k] = (cnt[k] || 0) + 1; return; }
    const t = l.kind === 'deposit' ? 'Security deposit' : l.kind === 'deposit_refund' ? 'Deposit refunded' : l.invoice_no ? `${l.invoice_kind === 'renewal' ? 'Renewal' : l.invoice_kind === 'closing' ? 'Closing' : l.invoice_kind === 'free' ? 'Free days' : headName(l.head || 'rent', 'Rent')} ${l.invoice_no}` : l.method === 'credit' || (l.p && l.p.method === 'credit') ? 'Customer credit' : 'Advance / on account';
    if (!out.includes(t)) out.push(t);
  });
  const W = { salik: ['Salik trip', 'Salik trips'], parking: ['parking', 'parkings'], darb: ['DARB trip', 'DARB trips'], fine: ['traffic fine', 'traffic fines'] };
  Object.entries(cnt).forEach(([k, n]) => out.push(`${n} ${W[k][n === 1 ? 0 : 1]}`));
  return out;
}
async function paymentsTab(box, x, kind) {
  if (!box) return;
  box.innerHTML = PCRAed.mark(`<div class="ra-pays">${[0, 1, 2].map(() => '<div class="ra-pay ra-pay-sk"><span class="sk sk-ic"></span><span class="grow"><span class="sk sk-l"></span><span class="sk sk-s"></span></span><span class="sk sk-a"></span></div>').join('')}</div>`);
  let rcs; try { rcs = await API.call('ra_receipts_of', { p_kind: kind, p_id: x.id }); } catch (e) { box.innerHTML = PCRAed.mark(`<div class="ra-err">Could not load the payments: ${esc(e.message)}</div>`); return; }
  const G = payGroups(x, rcs), got = r2(G.reduce((t, g) => t + g.total, 0));
  box._groups = G;
  box.innerHTML = PCRAed.mark(!G.length ? `<div class="card empty-state ra-pays-empty">${icon('wallet')}<h3>No payment yet</h3><p>Payments appear here as they are received — one entry for everything received at once.</p>${S.can.pay && x.status !== 'cancelled' ? `<button class="btn btn-sm btn-primary" data-a="pay">${icon('cash')}Receive payment</button>` : ''}</div>`
    : `<div class="ra-pays-head"><div><b>${G.filter(g => g.state !== 'reversed').length} payment${G.filter(g => g.state !== 'reversed').length === 1 ? '' : 's'}</b><small class="muted">${PCRAed.amt(money(got))} received${G.some(g => g.refunded) ? ` · ${PCRAed.amt(money(G.reduce((t, g) => t + g.refunded, 0)))} refunded` : ''}</small></div><span class="spacer"></span>${S.can.pay && x.status !== 'cancelled' ? `<button class="btn btn-xs btn-primary" data-a="pay">${icon('cash')}Receive payment</button>` : ''}</div>
    <div class="ra-pays">${G.map((g, i) => `<button type="button" class="ra-pay ${g.state === 'reversed' ? 'rev' : ''}" data-paygrp="${i}">
        <span class="ra-pay-ic t-${g.state === 'reversed' ? 'slate' : g.refunded && !g.total ? 'rose' : 'green'}">${icon(PAY_ICON[g.parts[0].method] || 'wallet')}</span>
        <span class="grow"><b>${g.nos.length ? esc(g.nos.join(' + ')) : 'Payment'}</b><small>${dmy(g.paid_at)} · ${g.parts.map(pt => esc(methodName(pt.rc || pt)) + (pt.rc && pt.rc.card_last4 ? ' ••' + esc(pt.rc.card_last4) : '')).join(' + ')}${g.by ? ' · ' + esc(g.by) : ''}</small>
          <span class="ra-pay-for">${payFor(g.posted.length ? g.posted : g.lines).map(t => `<i>${esc(t)}</i>`).join('')}</span></span>
        <span class="ra-pay-amt">${g.state !== 'posted' ? `<span class="chip sm ${g.state === 'reversed' ? 't-slate' : 't-amber'}">${g.state}</span>` : ''}<b>${g.refunded && !g.total ? '− ' + money(g.refunded) : 'AED ' + money(g.total)}</b><small>${PCRAed.SYM}</small></span>
        ${icon('chevron')}</button>`).join('')}</div>`);
}
// the same invoice / item paid by two methods is one line (the methods are listed apart)
const mergeLines = lines => { const out = []; lines.forEach(l => { const k = [l.status, l.kind, l.invoice_id || '', l.item || '', l.item_kind ? l.id : '', l.note || ''].join('|'), o = out.find(x => x._k === k);
  if (o) o.amount = r2(Number(o.amount) + Number(l.amount)); else out.push(Object.assign({}, l, { _k: k, amount: Number(l.amount) })); }); return out; };
async function paymentDetail(g, x, kind) {
  const rows = mergeLines(g.lines).map(l => `<tr class="${l.status !== 'posted' ? 'off' : ''}"><td>${esc(l.item || (l.kind === 'deposit' ? 'Security deposit (refundable)' : l.kind === 'deposit_refund' ? 'Security deposit refunded' : l.invoice_no ? `${l.invoice_kind === 'renewal' ? 'Renewal invoice' : l.invoice_kind === 'closing' ? 'Closing invoice' : headName(l.head || 'rent', 'Rent') + ' invoice'}` : 'Advance / on account'))}${l.status !== 'posted' ? ` <span class="chip sm t-slate">${esc(l.status)}</span>` : ''}</td>
      <td class="mono">${esc(l.invoice_no || '')}</td><td class="r mono">${l.kind === 'deposit_refund' ? '− ' : ''}AED ${money(l.amount)}</td></tr>`).join('');
  const bal = kind === 'agreement' ? balOf(x) : null;
  Modal.open({ title: g.nos.length ? `Payment ${esc(g.nos.join(' + '))}` : 'Payment', sub: `${esc(x.customer.name)} · ${esc(x.agreement_no || x.res_no)} · received ${dmy(g.paid_at)}`, size: 'wide',
    body: `<div class="ra-payd">
      <div class="money-grid ra-money"><div class="money ok"><small>Received</small><b>${PCRAed.amt(money(g.total))}</b></div>${g.refunded ? `<div class="money"><small>Refunded</small><b>${PCRAed.amt(money(g.refunded))}</b></div>` : ''}<div class="money"><small>Date</small><b>${dmy(g.paid_at)}</b></div><div class="money"><small>Posted by</small><b>${esc(g.by || '—')}</b></div></div>
      <h4 class="ra-payd-h">${icon('wallet')}How it was paid</h4>
      <div class="ra-payd-parts">${g.parts.map(pt => `<div class="ra-payd-part"><span class="ra-pay-ic t-sky">${icon(PAY_ICON[pt.method] || 'wallet')}</span><span class="grow"><b>${esc(methodName(pt.rc || pt))}</b><small>${esc(pt.text)}${pt.rc ? ` · receipt <span class="mono">${esc(pt.rc.receipt_no)}</span>${pt.rc.legacy_no ? ` (prev. ${esc(pt.rc.legacy_no)})` : ''}` : ''}${pt.rc && pt.rc.received_by ? ' · received by ' + esc(pt.rc.received_by) : ''}</small></span><b class="mono">AED ${money(pt.amount)}</b></div>`).join('')}</div>
      <h4 class="ra-payd-h">${icon('receipt')}What it paid</h4>
      <div class="ra-rt-wrap"><table class="ra-rt ra-payd-t"><thead><tr><th>For</th><th>Invoice</th><th class="r">${PCRAed.SYM}</th></tr></thead><tbody>${rows}</tbody>
        <tfoot><tr><td colspan="2"><b>Total</b></td><td class="r mono"><b>AED ${money(g.total)}</b></td></tr></tfoot></table></div>
      ${g.note ? `<p class="muted ra-payd-note">${icon('note')}${esc(g.note)}</p>` : ''}
      ${bal != null ? `<small class="muted">Balance of the rental now: <b>${PCRAed.amt(money(Math.max(bal, 0)))}</b></small>` : ''}</div>`,
    foot: `<button class="btn" data-close>Close</button><span class="spacer"></span>${g.receipts.length || g.loose.length ? `<button class="btn btn-primary" data-paypdf>${icon('pdf')}Receipt${g.receipts.length > 1 ? ' (one for all)' : ''}</button>` : ''}`,
    onOpen: m => { const b = $('[data-paypdf]', m); if (b) b.onclick = async () => {
      try {
        if (g.receipts.length > 1) {   // one receipt for everything received at once (each method on its own line)
          const J = await pdfLib(), lg = await logo(), rc = Object.assign({}, g.receipts[0], { lines: mergeLines(g.receipts.flatMap(r => r.lines || [])), parts: g.receipts });
          const p0 = { receipt_id: rc.id, receipt_no: rc.receipt_no, paid_at: rc.paid_at, status: 'posted', amount: g.total };
          return pdfModal(`Receipt ${esc(g.nos.join(' + '))}`, 'Top half of an A4 page', () => D().receiptPdf(J, p0, x, { logo: lg, balance: bal, ref: [x.agreement_no, x.res_no].filter(Boolean).join(' / '), receipt: rc, partHead, sign: signNow(), officer: officerName() }), `${g.nos[0]} ${x.agreement_no || x.res_no}.pdf`, signSwitch());
        }
        const p = g.receipts.length ? Object.assign({}, (x.payments || []).find(q => q.receipt_id === g.receipts[0].id) || {}, { receipt_id: g.receipts[0].id, receipt_no: g.receipts[0].receipt_no, paid_at: g.receipts[0].paid_at }) : g.loose[0];
        return showReceipt(p, x, bal);
      } catch (e) { Toast.err(e.message); } }; } });
}

/* =============================== customer payments (from the secure payment page) =============================== */
const PI_KIND = { card: ['Card details', 'idcard'], bank_receipt: ['Bank-transfer receipt', 'building'], link_receipt: ['Payment-link receipt', 'link'], card_on_file: ['Charge the card on file', 'wallet'] };
/* ---------- Deposits (v124): every deposit after its rental was closed ---------- */
const DP = { tab: 'due', q: '', d: null };
const depCount = d => { const n = d.held.filter(x => x.due_on <= d.today).length, b = $('[data-badge="deposits"]'); if (b) b.textContent = n || ''; };
async function renderDeposits(el, keep) {
  if (!keep || !DP.d) { try { DP.d = await API.call('ra_deposits_list', {}); } catch (e) { el.innerHTML = PCRAed.mark(`<div class="card empty-state"><h3>Could not load</h3><p>${esc(/function|schema/i.test(e.message) ? 'Run migrations/SQL_088.sql in Supabase (SQL Editor → paste → Run), then reload.' : e.message)}</p></div>`); return; } depCount(DP.d); }
  const d = DP.d, sum = l => r2(l.reduce((t, x) => t + Number(x.amount ?? x.held ?? 0), 0)), due = d.held.filter(x => x.due_on <= d.today), later = d.held.filter(x => x.due_on > d.today), moves = d.moves, q = DP.q.toLowerCase();
  const T = { due: ['Refund due', due], later: ['Not due yet', later], accounts: ['Customer accounts', d.accounts], moves: ['Moved', moves], refunds: ['Refunded', d.refunds] };
  const hit = x => !q || Object.values(x).some(v => typeof v === 'string' && v.toLowerCase().includes(q)) || (x.plate && x.plate.replace(/\s/g, '').toLowerCase().includes(q.replace(/\s/g, '')));
  const list = T[DP.tab][1].filter(hit), shown = list.slice(0, 200), who = x => `<b>${esc(x.customer || '')}</b>${x.mobile ? `<small>${esc(x.mobile)}</small>` : ''}`, no = (n, id) => `<b class="mono">${esc(n || '')}</b>`;
  const HEAD = { held: ['Rental', 'Customer', 'Returned', 'Refund day', 'Still open', 'Deposit', ''], accounts: ['Customer', 'From rental', 'Since', 'Deposit', ''], moves: ['Date', 'From', 'To', 'Reason', 'Amount'], refunds: ['Refunded', 'Rental', 'Customer', 'By', 'Receipt', 'Amount'] };
  const kind = ['due', 'later'].includes(DP.tab) ? 'held' : DP.tab, RI = { held: [4, 5], accounts: [3], moves: [4], refunds: [5] }[kind];
  const row = {
    held: x => `<tr data-dpa="${x.id}" tabindex="0"><td>${no(x.no)}<small><span class="ra-plate">${esc(x.plate || '')}</span></small></td><td>${who(x)}</td><td>${dmy(x.returned_at)}</td><td><b class="${x.due_on <= d.today ? 'ra-due' : ''}">${dmy(x.due_on)}</b><small>${depWhen(x.due_on)}${x.due_set ? ' · set by hand' : ''}</small></td><td class="r">${Number(x.balance) > 0.005 ? `<span class="ra-due">AED ${money(x.balance)}</span>` : '—'}</td><td class="r"><b>AED ${money(x.held)}</b></td><td class="r">${x.in_refunds ? '<span class="chip sm t-blue">in Refunds</span>' : ''}${d.can.pay ? `<button class="btn btn-xs ${x.due_on <= d.today ? 'btn-primary' : ''}" data-dpact="${x.due_on <= d.today ? 'refund' : 'move'}">${x.due_on <= d.today ? 'Refund' : 'Move'}</button>` : ''}</td></tr>`,
    accounts: x => `<tr ${x.from_id ? `data-dpa="${x.from_id}" tabindex="0"` : ''}><td>${who(x)}</td><td>${x.from_no ? no(x.from_no) : '—'}</td><td>${dmy(x.since)}</td><td class="r"><b>AED ${money(x.amount)}</b></td><td class="r"><small class="muted">used for the next reservation</small></td></tr>`,
    moves: x => `<tr data-dpa="${x.from_id}" tabindex="0" class="${x.status !== 'active' ? 'ra-void' : ''}"><td>${dmy(x.at)}<small>${esc(x.by || '')}</small></td><td>${no(x.from_no)}<small>${esc(x.from_customer || '')}</small></td><td><b class="mono">${esc(x.to_kind === 'file' ? 'Customer account' : x.to_no || '')}</b><small>${esc(x.to_customer || '')}${x.other ? ' <span class="chip sm t-amber">another customer</span>' : ''}</small></td><td>${esc(x.reason || '—')}${x.status !== 'active' ? `<small>undone: ${esc(x.undone || '')}</small>` : ''}</td><td class="r"><b>AED ${money(x.amount)}</b></td></tr>`,
    refunds: x => `<tr data-dpa="${x.from_id}" tabindex="0"><td>${dmy(x.on)}<small>${esc(x.by || '')}</small></td><td>${no(x.from_no)}<small><span class="ra-plate">${esc(x.plate || '')}</span></small></td><td>${esc(x.customer || '')}</td><td>${esc(DEP_METHOD[x.method] || x.method)}${x.last4 ? ` ****${esc(x.last4)}` : ''}</td><td class="mono">${esc(x.receipt_no || '')}</td><td class="r"><b>AED ${money(x.amount)}</b></td></tr>` }[kind];
  el.innerHTML = PCRAed.mark(`<div class="kpis ra-kpis">
      ${kpi('t-rose', 'cash', 'Refund due', PCRAed.amt(money(sum(due))), `${due.length} rental${due.length === 1 ? '' : 's'}`, 'data-dpt="due"')}${kpi('t-amber', 'clock', 'Not due yet', PCRAed.amt(money(sum(later))), `${later.length} closed rental${later.length === 1 ? '' : 's'}`, 'data-dpt="later"')}
      ${kpi('t-violet', 'user', 'On customer accounts', PCRAed.amt(money(sum(d.accounts))), `${d.accounts.length} customer${d.accounts.length === 1 ? '' : 's'}`, 'data-dpt="accounts"')}${kpi('t-teal', 'key', 'Held on open rentals', PCRAed.amt(money(d.open.total)), `${d.open.n} rental${d.open.n === 1 ? '' : 's'}`, '')}</div>
    <div class="card ra-dpcard"><div class="ra-dpbar"><div class="dr-tabs">${Object.entries(T).map(([k, [l, x]]) => `<button type="button" data-dpt="${k}" class="${DP.tab === k ? 'on' : ''}">${l}${x.length ? `<i>${x.length}</i>` : ''}</button>`).join('')}</div><div class="ra-search">${icon('search')}<input type="search" data-dpq placeholder="Contract, customer, plate" value="${esc(DP.q)}"></div></div>
      ${shown.length ? `<div class="ra-rt-wrap"><table class="ra-rt ra-dpt"><thead><tr>${HEAD[kind].map((h, i) => `<th class="${RI.includes(i) || (h === '' && i) ? 'r' : ''}">${h}</th>`).join('')}</tr></thead><tbody>${shown.map(row).join('')}</tbody></table></div>${list.length > shown.length ? `<p class="muted ra-note" style="padding:0 14px 12px">The first 200 of ${list.length}. Use the search.</p>` : ''}`
      : `<div class="empty-state"><div class="empty-ic">${icon('shield')}</div><h3>${q ? 'Nothing found' : { due: 'No refund is due', later: 'No deposit is waiting', accounts: 'No deposit on a customer account', moves: 'No deposit was moved yet', refunds: 'No deposit was refunded yet' }[DP.tab]}</h3><p>${DP.tab === 'due' && !q ? `A deposit is listed here ${d.days} days after the return.` : ''}</p></div>`}</div>`);
  const qi = $('[data-dpq]', el); qi.oninput = () => { clearTimeout(qi._t); qi._t = setTimeout(() => { DP.q = qi.value.trim(); renderDeposits(el, true).then(() => { const n = $('[data-dpq]', el); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }); }, 250); };
  el.onclick = async e => {
    const t = e.target.closest('[data-dpt]'); if (t) { DP.tab = t.dataset.dpt; return renderDeposits(el, true); }
    const tr = e.target.closest('[data-dpa]'); if (!tr) return; const id = Number(tr.dataset.dpa), act = e.target.closest('[data-dpact]');
    try { if (!act) return await openAgr(id, 'deposit'); act.disabled = true; const a = await API.call('ra_get', { p_kind: 'agreement', p_id: id }); await depositAction(act.dataset.dpact, a, async () => { prevDrop(); S.agr = null; await renderDeposits(el); }); act.disabled = false; } catch (err) { act && (act.disabled = false); Toast.err(err.message); }
  };
  el.onkeydown = e => { if (e.key === 'Enter' && e.target.matches('[data-dpa]')) openAgr(Number(e.target.dataset.dpa), 'deposit'); };
}
async function renderPayIn(el) {
  const st = S.piSt || 'new';
  let list = []; try { list = await API.call('ra_pay_inbox', { p_status: st }); } catch (e) { el.innerHTML = PCRAed.mark(`<div class="card empty-state"><h3>Could not load</h3><p>${esc(e.message)}</p></div>`); return; }
  payCount();
  if (S.piFocus && !list.some(x => x.id === S.piFocus) && st !== 'all') { S.piSt = 'all'; return renderPayIn(el); }
  const canEditPay = can('ra.payments', 'edit'), canDel = can('ra.pay_in', 'delete'), sel = new Set(), hasFile = x => x.has_file === undefined ? x.kind !== 'card' : x.has_file;
  el.innerHTML = PCRAed.mark(`<div class="notice">${icon('shield')}<span>What customers sent through their <b>secure payment page</b> (the Pay button in rental e-mails). Card numbers are stored encrypted and shown only to users who may edit payments — every view is logged with its reason. They are erased 30 days after the rental closes, or when you choose <b>Erase card number</b>. A CVV / PIN is never asked for. PRS charges no card by itself: a request to charge the card on file is done by your team.</span></div>
    <div class="filter-chips mt">${[['new', 'To check'], ['done', 'Done'], ['rejected', 'Rejected'], ['all', 'All']].map(([k, l]) => `<a class="fchip ${st === k ? 'active' : ''}" data-pist="${k}">${l}</a>`).join('')}</div>
    <div class="ra-pi-bar">${canDel && list.length ? `<label class="check"><input type="checkbox" data-piall><span></span><b data-pin>Select all</b></label><button type="button" class="btn btn-sm btn-danger" data-pidelsel hidden>${icon('trash')}Delete</button>` : ''}<span class="spacer"></span><span class="ra-pi-st" data-pist2></span></div>
    <div>${list.map(x => { const k = PI_KIND[x.kind] || [x.kind, 'info']; return `<div class="ra-pi" data-pi="${x.id}">${canDel ? `<label class="check ra-pi-ck"><input type="checkbox" data-pick="${x.id}" aria-label="Select"><span></span></label>` : ''}<span class="ra-pi-ico">${icon(k[1])}</span>
      <div class="grow"><b>${k[0]}</b> · <a href="#" data-openagr="${x.agreement_id}" class="mono">${esc(x.agreement_no)}</a> · ${esc(x.customer)} · <span class="ra-plate">${esc(x.plate || '')}</span>
        ${x.kind === 'card' ? `<div class="ra-pi-card">${esc(x.brand || '')} •••• •••• •••• ${esc(x.last4 || '')} · exp. ${esc(x.exp || '')} · ${esc(x.holder || '')}</div><small>${x.has_number ? 'Full number stored (encrypted)' : `Number erased${x.purged_at ? ' ' + when(x.purged_at) : ''} — last 4 digits kept`}</small>` : x.kind === 'card_on_file' ? `<div class="ra-pi-charge"><b>${PCRAed.amt(money(x.amount))}</b> ${x.last4 ? `to the ${esc(x.brand || 'card')} ending <b>${esc(x.last4)}</b>` : 'to the registered card of the customer'}</div><small>The customer authorised it on the payment page${x.note ? ' · “' + esc(x.note) + '”' : ''}</small>` : `<small>${[x.amount ? `${PCRAed.amt(money(x.amount))}` : '', esc(x.reference || ''), esc(x.note || ''), hasFile(x) ? `${esc(x.file_mime || '')} ${x.file_size ? kb(x.file_size) : ''}` : x.file_deleted_at ? `file deleted ${when(x.file_deleted_at)}${x.file_deleted_by ? ' by ' + esc(x.file_deleted_by) : ''}` : ''].filter(Boolean).join(' · ')}</small>`}
        <small>Sent ${when(x.created_at)}${x.reviewed_by ? ` · ${x.status} by ${esc(x.reviewed_by)} ${when(x.reviewed_at)}${x.review_note ? ' — ' + esc(x.review_note) : ''}` : ''}</small></div>
      ${hasFile(x) ? `<button type="button" class="ra-pi-thumb" data-pifile="${x.id}" data-mime="${esc(x.file_mime || '')}">${/pdf/.test(x.file_mime) ? 'PDF' : ''}</button>` : ''}
      <span class="chip sm ${({ new: 't-amber', done: 't-green', rejected: 't-slate' })[x.status]}">${x.status === 'new' ? 'to check' : x.status}</span>
      ${dots([x.kind === 'card' && x.has_number && canEditPay && ['Show full card number', `data-pireveal="${x.id}"`], hasFile(x) && ['Open receipt', `data-pifile="${x.id}" data-mime="${esc(x.file_mime || '')}"`],
        x.status === 'new' && x.kind !== 'card' && ['Post the payment…', `data-pipost="${x.id}"`], x.status === 'new' && ['Mark done', `data-pidone="${x.id}"`], x.status === 'new' && ['Reject…', `data-pirej="${x.id}"`, true],
        x.kind === 'card' && x.has_number && canEditPay && ['Erase card number', `data-pierase="${x.id}"`, true],
        x.kind === 'card_on_file' && x.card_file && x.card_file.has_number && canEditPay && ['Show the card number…', `data-pireveal="${x.id}"`], canDel && hasFile(x) && ['Delete the file only…', `data-pidelfile="${x.id}"`, true], canDel && ['Delete…', `data-pidel="${x.id}"`, true]], 'Actions')}</div>`; }).join('') || `<div class="card empty-state"><h3>Nothing here</h3><p>${st === 'new' ? 'Nothing waiting to be checked.' : 'No items in this list.'}</p></div>`}</div>`);
  if (S.piFocus) { const it = $(`.ra-pi[data-pi="${S.piFocus}"]`, el); S.piFocus = null; if (it) { it.classList.add('ra-focus'); setTimeout(() => it.scrollIntoView({ block: 'center', behavior: 'smooth' }), 80); } }
  // receipt thumbnails
  piStorage(el); const bar = () => { const b = $('[data-pidelsel]', el); if (!b) return; b.hidden = !sel.size; b.innerHTML = PCRAed.mark(`${icon('trash')}Delete ${sel.size} selected`); $('[data-pin]', el).textContent = sel.size ? `${sel.size} of ${list.length} selected` : 'Select all'; const a = $('[data-piall]', el); a.checked = sel.size === list.length; a.indeterminate = sel.size > 0 && sel.size < list.length; $$('.ra-pi', el).forEach(n => n.classList.toggle('sel', sel.has(Number(n.dataset.pi)))); };
  el.onchange = e => { const t = e.target; if (t.dataset.piall !== undefined) { sel.clear(); if (t.checked) list.forEach(x => sel.add(x.id)); $$('[data-pick]', el).forEach(c => { c.checked = t.checked; }); bar(); } else if (t.dataset.pick) { sel[t.checked ? 'add' : 'delete'](Number(t.dataset.pick)); bar(); } };
  list.filter(x => hasFile(x) && /^image\/(jpeg|png|webp)/.test(x.file_mime || '')).forEach(async x => { try { const f = await API.call('ra_pay_file', { p_id: x.id }); const t = $(`.ra-pi-thumb[data-pifile="${x.id}"]`, el); if (t) t.style.backgroundImage = `url("${URL.createObjectURL(new Blob([await Files.bytes(f, 'b64')], { type: f.mime }))}")`; } catch (e) { /* */ } });
  el.onclick = async e => {
    const f = e.target.closest('[data-pist]'); if (f) { S.piSt = f.dataset.pist; return renderPayIn(el); }
    const oa = e.target.closest('[data-openagr]'); if (oa) { e.preventDefault(); return openAgr(Number(oa.dataset.openagr), 'money'); }
    if (e.target.closest('[data-pidelsel]')) return void await piDelete(el, list.filter(x => sel.has(x.id)), false);
    if (e.target.closest('[data-pismall]')) return piSmaller(el);
    const dl = e.target.closest('[data-pidel],[data-pidelfile]'); if (dl) return void await piDelete(el, list.filter(x => x.id === Number(dl.dataset.pidel || dl.dataset.pidelfile)), !!dl.dataset.pidelfile);
    const b = e.target.closest('[data-pifile],[data-pireveal],[data-pipost],[data-pidone],[data-pirej],[data-pierase]'); if (!b) return;
    const d = b.dataset, id = Number(d.pifile || d.pireveal || d.pipost || d.pidone || d.pirej || d.pierase), x = list.find(y => y.id === id);
    try {
      if (d.pifile && /^image\/(jpeg|png|webp)|pdf/.test(x.file_mime || '')) { const th = $(`.ra-pi-thumb[data-pifile="${id}"] img, [data-pifile="${id}"] img`, el);
        return FileView.open({ key: 'pi' + id, title: `${PI_KIND[x.kind][0]} · ${esc(x.agreement_no)}`, name: x.file_name || 'receipt', mime: x.file_mime, thumb: th ? th.src : null,
          load: async () => { const r = await API.call('ra_pay_file', { p_id: id }); return new Blob([await Files.bytes(r, 'b64')], { type: r.mime }); } }); }
      if (d.pifile) { const r = await API.call('ra_pay_file', { p_id: id }), u8 = await Files.bytes(r, 'b64');
        const url = URL.createObjectURL(new Blob([u8], { type: r.mime }));
        if (/^image\/(jpeg|png|webp)/.test(r.mime)) Modal.open({ title: `${PI_KIND[x.kind][0]} · ${esc(x.agreement_no)}`, size: 'wide ra-print', body: `<div class="ra-imgview"><img src="${url}" alt=""></div>`, foot: `<button class="btn" data-close>Close</button><a class="btn btn-primary" href="${url}" download="receipt-${esc(x.agreement_no)}">${icon('download')}Download</a>` });
        else window.open(url, '_blank', 'noopener'); return; }
      if (d.pireveal) { const v = await ask('Show the full card number', '<p class="muted" style="margin:0 0 8px">The view is logged on the rental with your name and the reason.</p><label class="field"><span>Reason *</span><input class="input" name="reason" placeholder="e.g. Charge renewal invoice INV-… on the card machine"></label>', 'Show');
        if (!v) return; const r = await API.call('ra_card_reveal', { p_id: x.kind === 'card_on_file' ? x.card_file.id : id, p_reason: v.reason });
        Modal.open({ title: `${esc(r.brand)} card · ${esc(x.agreement_no)}`, sub: 'Do not copy it anywhere else. It is erased automatically 30 days after the rental closes.', body: `<dl class="kv"><dt>Card holder</dt><dd>${esc(r.holder)}</dd><dt>Number</dt><dd class="ra-pi-card" style="font-size:18px">${esc(r.number.replace(/(\d{4})(?=\d)/g, '$1 '))}</dd><dt>Expiry</dt><dd>${esc(r.exp)}</dd></dl>`,
          foot: '<button class="btn btn-primary" data-close>Close</button>', onOpen: m => { setTimeout(() => { if (m.isConnected && !$('#modalWrap').hidden) Modal.close(); }, 90000); } }); return; }
      if (d.pipost) { const ag = await API.call('ra_get', { p_kind: 'agreement', p_id: x.agreement_id }); await receiveDialog(ag, 'agreement', async () => { await API.call('ra_pay_review', { p_id: id, p_status: 'done', p_note: 'Payment posted' }); renderPayIn(el); }); return; }
      if (d.pidone) { await API.call('ra_pay_review', { p_id: id, p_status: 'done', p_note: '' }); Toast.ok('Marked done'); return renderPayIn(el); }
      if (d.pirej) { const v = await ask('Reject', '<label class="field"><span>Reason *</span><input class="input" name="reason" placeholder="e.g. Receipt not readable / amount not received"></label>', 'Reject'); if (!v) return; await API.call('ra_pay_review', { p_id: id, p_status: 'rejected', p_note: v.reason }); Toast.ok('Rejected'); return renderPayIn(el); }
      if (d.pierase) { if (!(await Modal.confirm('Erase the card number?', 'Only the last 4 digits, the holder and the expiry stay. This can not be undone.', 'Erase', true))) return; await API.call('ra_pay_review', { p_id: id, p_status: x.status, p_note: x.review_note || '', p_erase: true }); Toast.ok('Card number erased'); return renderPayIn(el); }
    } catch (err) { Toast.err(err.message); }
  };
}
/* v135: delete (one, many, only the file) and make the stored receipts smaller. The payments of the rentals are never touched */
function piDelete(el, L, fileOnly) {
  if (!L.length) return; const n = L.length, open = L.filter(x => x.status === 'new').length, size = L.reduce((a, x) => a + (x.has_file ? Number(x.file_size || 0) : 0), 0), cards = L.filter(x => x.kind === 'card' && x.has_number).length;
  const names = L.slice(0, 5).map(x => `<li><b>${(PI_KIND[x.kind] || [x.kind])[0]}</b> · ${esc(x.agreement_no)} · ${esc(x.customer)}${x.amount ? ` · ${PCRAed.amt(money(x.amount))}` : ''}</li>`).join('') + (n > 5 ? `<li>and ${n - 5} more</li>` : '');
  Modal.open({ title: fileOnly ? 'Delete the file?' : n === 1 ? 'Delete this item?' : `Delete ${n} items?`, size: 'narrow',
    body: `<ul class="ra-dl">${names}</ul>
      ${!fileOnly && open ? `<div class="notice amber">${icon('alert')}<span><b>${open === n ? (n === 1 ? 'It is' : 'They are') : `${open} of them ${open === 1 ? 'is' : 'are'}`} still to check.</b> After deleting, nobody is reminded of ${open === 1 ? 'it' : 'them'} any more.</span></div>` : ''}
      <div class="notice rose mt-sm">${icon('trash')}<span><b>This cannot be undone.</b> ${fileOnly ? 'The receipt is deleted from the storage. The line with the amount and the reference stays.' : `${size ? 'The receipts' : 'The details'}${cards ? ' and the card numbers' : ''} are deleted for good.`}${size ? ` It frees ${kb(size)}.` : ''}</span></div>
      <p class="small muted mt-sm">Payments already posted on the rental stay. The history of the rental keeps one line saying who deleted it.</p>
      <label class="check mt-sm"><input type="checkbox" data-sure><span></span>Yes, delete ${fileOnly ? 'the file' : n === 1 ? 'it' : 'them'} permanently</label>`,
    foot: `<button class="btn" data-close>Cancel</button><button class="btn btn-danger" data-go disabled>${icon('trash')}Delete${n > 1 ? ' ' + n : ''}</button>`,
    onOpen: m => { const go = $('[data-go]', m); $('[data-sure]', m).onchange = e => { go.disabled = !e.target.checked; };
      go.onclick = async () => { go.disabled = true; try { let k = 0, b = 0; for (let i = 0; i < n; i += 200) { const r = await API.call('ra_pay_in_delete', { p_ids: L.slice(i, i + 200).map(x => x.id), p_file_only: fileOnly }); k += r.n; b += Number(r.bytes || 0); }
        Files.sweep({ force: true }); Modal.close(); Toast.ok(fileOnly ? 'File deleted' : k === 1 ? 'Deleted' : `${k} items deleted`, b ? `${kb(b)} freed` : ''); await renderPayIn(el); } catch (e) { go.disabled = false; Toast.err('Not deleted', /ra_pay_in|schema cache/i.test(e.message) ? 'Run migrations/SQL_098.sql in Supabase first.' : e.message); } }; } });
}
let piBusy = false;
async function piStorage(el) {
  let r; try { r = await API.call('ra_pay_in_storage'); } catch (e) { return; } const b = $('[data-pist2]', el); if (!b || piBusy) return; S.piBig = r.big;
  b.innerHTML = PCRAed.mark(`${r.files ? `${r.files} file${r.files === 1 ? '' : 's'} · ${kb(r.bytes)}` : 'No files stored'}${r.big.length && can('ra.payments', 'edit') ? `<button type="button" class="btn btn-sm" data-pismall title="Older receipts were stored larger than needed. They stay readable.">${icon('layers')}Make ${r.big.length} file${r.big.length === 1 ? '' : 's'} smaller</button>` : ''}`);
}
async function piSmaller(el) {
  const L = S.piBig || []; if (piBusy || !L.length || !(await Modal.confirm(`Make ${L.length} receipt${L.length === 1 ? '' : 's'} smaller?`, 'Large photos and PDFs are stored again in a smaller size that stays easy to read. The larger originals are deleted; this cannot be undone.', 'Make smaller'))) return;
  piBusy = true; let n = 0, saved = 0, same = 0, bad = 0;
  try { await Libs.script('../assets/js/shrink.js?v=' + global.PCR.VERSION.slice(1));
    for (const x of L) { const b = $('[data-pist2]', el); if (b) b.textContent = `Making smaller… ${++n} of ${L.length}`; else n++;
      try { const f = await API.call('ra_pay_file', { p_id: x.id }), o = new Blob([await Files.bytes(f, 'b64')], { type: f.mime }), s = await global.PCR.Shrink.file(o);
        if (s.after >= s.before) { same++; await API.call('ra_pay_in_smaller', { p_id: x.id, p_b64: null }); continue; }
        const u = new Uint8Array(await s.blob.arrayBuffer()); let t = ''; for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); await API.call('ra_pay_in_smaller', { p_id: x.id, p_b64: btoa(t) }); saved += s.before - s.after; } catch (e) { bad++; } }
    Files.sweep({ force: true, rounds: 3 }); Toast.ok(`${kb(saved)} freed`, [same ? `${same} already as small as possible` : '', bad ? `${bad} could not be read and stay as they are` : ''].filter(Boolean).join(' · ')); } catch (e) { Toast.err(e.message); } finally { piBusy = false; }
  await renderPayIn(el);
}
let lastPayN = null;
async function payCount(notify) {
  try { const r = await API.call('ra_pay_count'), n = r.new || 0, b = $('[data-badge="payin"]'); if (b) b.textContent = n ? String(n) : '';
    if (notify && lastPayN != null && n > lastPayN) Toast.ok(`New from customers: ${n - lastPayN} payment item${n - lastPayN === 1 ? '' : 's'}`, 'Rentals → Customer payments');
    lastPayN = n; } catch (e) { /* no payment permission */ }
}

/* =============================== v108: earlier rentals (old balance) and the deposit =============================== */
// the customer's OTHER rentals: what is open on each (charges / Salik / DARB / parking / fines) and the deposit held
const PREV = new Map();
async function prevRentals(cust, skip, items = false, fresh = false) {
  const k = `${cust}:${skip || ''}:${items ? 1 : 0}`, hit = PREV.get(k);
  if (!fresh && hit && Date.now() - hit.at < 20000) return hit.v;
  const v = await API.call('ra_prev_rentals', { p_customer: Number(cust), p_skip: skip ? Number(skip) : null, p_items: !!items });
  PREV.set(k, { at: Date.now(), v }); return v;
}
const prevDrop = () => PREV.clear();
// "Salik 47.25 + Parking 7.35 + Fines 685.10" — what one rental (or all) still owes
function obParts(o) {
  const p = [['Rent/charges', o.charges], ['Salik', o.salik], ['DARB', o.darb], ['Parking', o.parking], ['Fines', o.fines]].filter(([, v]) => Math.abs(Number(v || 0)) > 0.005);
  return p.map(([l, v]) => Number(v) < 0 ? `less credit ${money(-Number(v))}` : `${l} ${money(v)}`).join(' + ');
}
// v124: the previous balance line by line (each open invoice, tolls per rental, each fine) — a line can be left out of the new invoice.
// Keys kept with the reservation / rental: inv:<id>, fine:<id>, salik:<rental>, darb:<rental>, parking:<rental>
const OB_KIND = { rental: 'Rental invoice', renewal: 'Renewal invoice', closing: 'Closing invoice', extension: 'Extension invoice' }, OB_TOLL = { salik: 'Salik', darb: 'DARB', parking: 'Parking' };
function obLines(o) {
  const out = (o.invoices || []).map(i => ({ key: `inv:${i.id}`, type: 'charges', no: i.invoice_no, label: OB_KIND[i.kind] || 'Invoice', sub: [i.period_from ? `${dmy(i.period_from)} – ${dmy(i.period_to)}` : '', i.labels || ''].filter(Boolean).join(' · '), amount: r2(i.balance), total: r2(i.total) }));
  ['salik', 'darb', 'parking'].forEach(k => { const l = (o.items || []).filter(t => t.kind === 'salik' && t.svc === k); if (!l.length) return; const a = dmy(l[0].at), z = dmy(l[l.length - 1].at);
    out.push({ key: `${k}:${o.id}`, type: k, no: '', label: OB_TOLL[k], sub: `${l.length} ${k === 'parking' ? 'ticket' : 'trip'}${l.length === 1 ? '' : 's'} · ${a === z ? a : `${a} – ${z}`}`, amount: r2(l.reduce((t, x) => t + Number(x.balance), 0)) }); });
  (o.items || []).filter(t => t.kind === 'fine').forEach(t => out.push({ key: `fine:${t.id}`, type: 'fines', no: t.ref || '', label: 'Traffic fine', sub: [dmyhm(t.at), t.place].filter(Boolean).join(' · '), amount: r2(t.balance) }));
  const rest = r2(Number(o.balance) - out.reduce((t, l) => t + l.amount, 0));   // payments on account and credit notes of that rental
  if (Math.abs(rest) > 0.005) out.push({ key: null, type: 'charges', no: '', label: rest < 0 ? 'Already paid on account' : 'Other open amount', sub: '', amount: rest });
  return out;
}
/** what is on the invoice when the lines of `skip` are left out */
function obPick(pr, skip) {
  const sk = skip instanceof Set ? skip : new Set(skip || []);
  const all = pr.rentals.filter(o => Number(o.balance) > 0.005).map(o => ({ o, lines: obLines(o) }));
  const rentals = all.map(({ o, lines }) => {
    const inc = lines.filter(l => !l.key || !sk.has(l.key)); if (!inc.some(l => l.key || l.amount > 0)) return null;
    const amount = Math.max(r2(inc.reduce((t, l) => t + l.amount, 0)), 0); if (amount <= 0.005) return null;
    const by = {}; inc.forEach(l => { by[l.type] = r2((by[l.type] || 0) + l.amount); });
    return { id: o.id, agreement_no: o.agreement_no, period: `${dmy(o.open_at)} – ${dmy(o.returned_at || o.close_at)}`, plate: o.plate || '', amount, by, parts: obParts(by), lines: inc };
  }).filter(Boolean);
  const total = r2(all.reduce((t, x) => t + Number(x.o.balance), 0)), by = {}; rentals.forEach(x => Object.entries(x.by).forEach(([k, v]) => { by[k] = r2((by[k] || 0) + v); }));
  return { all, total, amount: r2(rentals.reduce((t, x) => t + x.amount, 0)), contracts: rentals.map(x => x.agreement_no), parts: obParts(by), rentals, left: all.reduce((n, x) => n + x.lines.filter(l => l.key && sk.has(l.key)).length, 0) };
}
/** the list with a tick for every line (data-obk = key) */
const obPickHtml = (pk, skip, dis) => pk.all.map(({ o, lines }) => { const got = pk.rentals.find(x => x.id === o.id); return `<div class="ra-obr"><div class="ra-obh"><b class="mono">${esc(o.agreement_no)}</b><small>${dmy(o.open_at)} – ${dmy(o.returned_at || o.close_at)}${o.plate ? ` · ${esc(o.plate)}` : ''}${o.status === 'open' ? ' · still open' : ''}</small><b class="mono">${got ? 'AED ' + money(got.amount) : '0.00'}</b></div>
  ${lines.map(l => `<label class="ra-obl ${l.key ? skip.has(l.key) ? 'off' : '' : 'adj'}">${l.key ? `<input type="checkbox" data-obk="${esc(l.key)}" ${skip.has(l.key) ? '' : 'checked'} ${dis ? 'disabled' : ''}>` : '<span></span>'}<span class="grow"><b>${esc(l.label)}</b>${l.no ? ` <span class="mono">${esc(l.no)}</span>` : ''}${l.sub ? `<small>${esc(l.sub)}${l.total && Math.abs(l.total - l.amount) > 0.005 ? ` · invoice total AED ${money(l.total)}, AED ${money(l.total - l.amount)} paid` : ''}</small>` : ''}</span><span class="mono">AED ${money(l.amount)}</span></label>`).join('')}</div>`; }).join('');
// the old balance printed on this rental's invoice / agreement (live: what is open on the other rentals now)
async function oldBalanceOf(x) {
  if (!x || !x.old_balance_on || !x.customer_id) return null;
  try {
    const pk = obPick(await prevRentals(x.customer_id, 'version' in x ? x.id : (x.agreement_id || null), true, true), x.old_balance_skip);
    return pk.amount > 0.005 ? pk : null;
  } catch (e) { return null; }
}
// a banner on the Ledger: the previous balance, what of it is on the invoice, collect it
async function oldBalanceBanner(box, x, kind, reload) {
  if (!box || !x.customer_id) return;
  const from = depOf(x).held > 0.005 ? depFrom(x.deposit_from) : [], dep = from.length ? `<div class="ra-depfroms">${depFromHtml(from, o => o.kind === 'credit' ? '' : `moved here ${dmy(o.moved_on)}, not collected again`)}</div>` : '';
  if (dep) box.innerHTML = PCRAed.mark(dep);
  let pr; try { pr = await prevRentals(x.customer_id, kind === 'agreement' ? x.id : (x.agreement_id || null), true); } catch (e) { return; }
  const pk = obPick(pr, x.old_balance_skip); if (!pk.all.length) { box.innerHTML = PCRAed.mark(dep); return; }
  const canSet = kind === 'agreement' ? can('ra.agreements', 'edit') && x.status !== 'cancelled' : can('ra.reservations', 'edit') && ['pending', 'confirmed'].includes(x.status);
  box.innerHTML = PCRAed.mark(`${dep}<div class="ra-warnbox ra-oldbal">${icon('info')}<div class="grow"><b>Previous balance ${PCRAed.amt(money(pk.total))}</b> on ${pk.all.length} earlier rental${pk.all.length === 1 ? '' : 's'} of this customer
      <small>${x.old_balance_on ? pk.amount > 0.005 ? `On this invoice: ${PCRAed.amt(money(pk.amount))}${pk.left ? ` · ${pk.left} left out` : ''} · ${pk.rentals.map(o => `${esc(o.agreement_no)}: ${esc(o.parts)}`).join(' · ')}` : 'Every line is left out of this invoice' : 'Not on this invoice'}</small></div>
    ${canSet ? '<button class="btn btn-xs btn-primary" type="button" data-obopen>Choose invoices</button>' : x.old_balance_on ? '<span class="chip sm t-amber">on the invoice</span>' : ''}
    <button class="btn btn-xs" data-a="prevtab">Previous rentals</button></div>`);
  const b = $('[data-obopen]', box); if (b) b.onclick = e => { e.stopPropagation(); obPanel(x, kind, pr, reload); };
}
// side panel: tick what goes on the invoice
function obPanel(x, kind, pr, reload) {
  const skip = new Set(x.old_balance_on ? x.old_balance_skip || [] : []); let on = true;
  Side.open({ title: 'Previous balance on this invoice', sub: `${esc((x.customer || {}).name || '')} · ${esc(x.agreement_no || x.res_no || '')}`, ico: 'history', body: '<div data-obbody></div>',
    foot: `${x.old_balance_on ? '<button class="btn btn-sm ghost" data-obnone>Take all off</button>' : ''}<span class="spacer"></span><button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="obSave">Save</button>`,
    onOpen: d => {
      const paint = () => { const pk = obPick(pr, skip); $('[data-obbody]', d).innerHTML = PCRAed.mark(`<div class="ra-obbox">${obPickHtml(pk, skip)}<div class="ra-obt"><span>On this invoice</span><b class="mono">${PCRAed.amt(money(pk.amount))}</b><small>of AED ${money(pk.total)} open</small></div></div><p class="muted ra-note">It is added to the total as “Old balance” with these details and is paid on the earlier rentals, on the same receipt. Lines left out stay open there.</p>`); };
      const save = async () => { const pk = obPick(pr, skip); try { await API.call('ra_old_balance_pick', { p_kind: kind, p_id: x.id, p_on: on && pk.amount > 0.005, p_skip: [...skip] }); prevDrop(); Side.close(); Toast.ok(on && pk.amount > 0.005 ? `AED ${money(pk.amount)} previous balance on the invoice` : 'Previous balance taken off the invoice'); if (reload) reload(); } catch (e) { Toast.err(e.message); } };
      d.addEventListener('change', e => { const k = e.target.dataset.obk; if (!k) return; if (e.target.checked) skip.delete(k); else skip.add(k); paint(); });
      $('#obSave', d).onclick = save; const none = $('[data-obnone]', d); if (none) none.onclick = () => { on = false; skip.clear(); save(); };
      paint();
    } });
}

// ---- Previous rentals tab: every other rental of the customer; a click opens it here (Back returns) ----
async function prevTab(box, x, kind) {
  if (!box) return;
  if (!x.customer_id) { box.innerHTML = '<p class="muted">No customer on this record.</p>'; return; }
  box.innerHTML = Skel.lines([18, 18, 18]);
  let pr; try { pr = await prevRentals(x.customer_id, kind === 'agreement' ? x.id : (x.agreement_id || null), false, true); } catch (e) { box.innerHTML = PCRAed.mark(`<p class="ra-err">${esc(e.message)}</p>`); return; }
  const list = pr.rentals, due = pr.due || {};
  if (!list.length) { box.innerHTML = PCRAed.mark(`<div class="empty-state"><div class="empty-ic">${icon('history')}</div><h3>No earlier rentals</h3><p>${esc(x.customer.name)} has no other rental in PRS.</p></div>`); return; }
  const open = list.filter(o => Number(o.balance) > 0.005);
  const chip = st => `<span class="chip sm ${({ open: 't-teal', closed: 't-slate' })[st] || 't-slate'}">${esc(st)}</span>`;
  box.innerHTML = PCRAed.mark(`<div class="money-grid ra-money"><div class="money"><small>Earlier rentals</small><b>${list.length}</b></div>
      <div class="money ${Number(due.total) > 0.005 ? 'hl' : 'ok'}"><small>Outstanding</small><b>AED ${money(due.total)}</b>${Number(due.total) > 0.005 ? `<small>${esc(obParts(due))}</small>` : ''}</div>
      <div class="money"><small>Deposit held on them</small><b>${PCRAed.amt(money(due.held))}</b></div>
      ${Number(pr.on_file) > 0.005 || Number(pr.credit) > 0.005 ? `<div class="money"><small>Customer account</small><b>${PCRAed.amt(money(Number(pr.credit) + Number(pr.on_file)))}</b><small>${Number(pr.credit) > 0.005 ? `credit AED ${money(pr.credit)}` : ''}${Number(pr.on_file) > 0.005 ? ` deposit on file AED ${money(pr.on_file)}` : ''}</small></div>` : ''}</div>
    ${open.length && pr.can.pay && x.status !== 'cancelled' ? `<div class="ra-ledger-bar"><button class="btn btn-sm btn-primary" data-a="pay">${icon('cash')}Collect the old balance here</button><small class="muted">One receipt; each line is paid on its own rental.</small></div>` : ''}
    <div class="ra-rt-wrap"><table class="ra-rt ra-prevt"><thead><tr><th>Contract</th><th>Period</th><th>Vehicle (last)</th><th>Status</th><th class="r">Outstanding</th><th class="r">Deposit held</th><th></th></tr></thead><tbody>
      ${list.map(o => `<tr class="ra-prevrow" data-prevagr="${o.id}" tabindex="0" title="Open ${esc(o.agreement_no)} here">
        <td><b class="mono">${esc(o.agreement_no)}</b>${o.res_no ? `<small class="muted">${esc(o.res_no)}</small>` : ''}</td>
        <td>${dmy(o.open_at)} – ${dmy(o.returned_at || o.close_at)}</td>
        <td><span class="ra-plate">${esc(o.plate || '')}</span> <small>${esc(o.vehicle || '')}</small></td><td>${chip(o.status)}</td>
        <td class="r">${Number(o.balance) > 0.005 ? `<b class="ra-due">AED ${money(o.balance)}</b><small>${esc(obParts(o))}</small>` : Number(o.balance) < -0.005 ? `<span class="ra-okc">overpaid AED ${money(-o.balance)}</span>` : '<span class="ra-okc">paid</span>'}</td>
        <td class="r">${Number(o.deposit_held) > 0.005 ? 'AED ' + money(o.deposit_held) : '—'}</td><td class="r">${icon('chevron')}</td></tr>`).join('')}</tbody></table></div>
    <p class="muted ra-note">Click a rental to open it in this panel — post its payments, refund its deposit… “Back” returns to ${esc(x.agreement_no || x.res_no)}.</p>`);
}

// ---- Deposit tab: everything about the security deposit of a rental ----
async function depositTab(box, a) {
  if (!box) return;
  const L = ledgerOf(a, 'agreement');
  let info = null; try { info = await API.call('ra_deposit_info', { p_agr: a.id }); } catch (e) { /* the tab still shows the payments */ }
  const pays = (a.payments || []).filter(p => (p.kind === 'deposit' || p.kind === 'deposit_refund') && p.status !== 'deleted');
  const got = r2(pays.filter(p => p.kind === 'deposit' && p.status === 'posted').reduce((t, p) => t + Number(p.amount), 0));
  const out = r2(pays.filter(p => p.kind === 'deposit_refund' && p.status === 'posted').reduce((t, p) => t + Number(p.amount), 0));
  const agreed = Number(a.deposit || 0), held = L.deposit, toTake = Math.max(r2(agreed - held), 0), canPay = can('ra.payments', 'add') && a.status !== 'cancelled';
  const waiver = (a.invoices || []).some(i => i.status === 'issued' && (i.lines || []).some(l => /w(?:ai|ie|ia)ver/i.test(l.label || '') && Number(l.amount) > 0));
  const what = p => depPayName(p);
  const moves = (info && info.moves) || [];
  const btn = (k, ic, l, primary) => `<button class="btn btn-sm ${primary ? 'btn-primary' : ''}" data-dep="${k}">${icon(ic)}${l}</button>`;
  const due = a.status === 'closed' && held > 0.005 ? (info && info.due_on) || a.deposit_due : null, late = due && depDays(due) <= 0, from = depFrom((info && info.from) || a.deposit_from);
  const strip = due ? `<div class="ra-depdue ${late ? 'now' : ''}">${icon(late ? 'cash' : 'clock')}<div class="grow"><b>${late ? 'Refund due' : 'Refund'} ${dmy(due)} <span>${depWhen(due)}</span></b><small>${info && info.due_set ? 'Refund day set by hand' : `${(info && info.days) || 30} days after the return (${dmy(a.returned_at)})`} · ${PCRAed.amt(money(held))} held${L.balance > 0.005 ? ` · ${PCRAed.amt(money(L.balance))} still open on the rental` : ''}</small></div>
      ${info && info.can.edit ? `<button class="btn btn-xs ghost" data-dep="day">Change day</button>` : ''}${canPay && late ? `<button class="btn btn-xs btn-primary" data-dep="refund">Refund</button>` : ''}</div>` : '';
  box.innerHTML = PCRAed.mark(`${strip}${from.length ? `<div class="ra-depfroms">${depFromHtml(from, o => o.kind === 'credit' ? '' : `moved here ${dmy(o.moved_on)}, not collected again`)}</div>` : ''}<div class="money-grid ra-money"><div class="money"><small>Agreed</small><b>${PCRAed.amt(money(agreed))}</b>${waiver ? '<small>deposit waiver</small>' : ''}</div><div class="money ok"><small>Received</small><b>${PCRAed.amt(money(got))}</b></div>
      <div class="money"><small>Refunded / moved out</small><b>${PCRAed.amt(money(out))}</b></div><div class="money ${held > 0.005 ? 'hl' : ''}"><small>Held now</small><b>AED ${money(held)}</b>${toTake > 0.005 && a.status !== 'cancelled' ? `<small class="ra-due">${PCRAed.amt(money(toTake))} still to take</small>` : ''}</div>
      ${info && Number(info.on_file) > 0.005 ? `<div class="money"><small>On the customer account</small><b>${PCRAed.amt(money(info.on_file))}</b><small>moves to the next reservation</small></div>` : ''}</div>
    ${canPay ? `<div class="ra-ledger-bar ra-depbar">${btn('receive', 'cash', toTake > 0.005 ? `Receive deposit · AED ${money(toTake)}` : 'Receive deposit', toTake > 0.005)}
      ${held > 0.005 ? `${btn('refund', 'out', 'Refund to customer')}${L.balance > 0.005 ? btn('apply', 'swap', `Deduct outstanding (AED ${money(Math.min(L.balance, held))})`) : ''}${btn('move', 'refresh', 'Move to another rental')}${btn('other', 'user', 'Another customer')}${btn('keep', 'archive', 'Customer account')}` : ''}
      ${a.status !== 'cancelled' && can('ra.agreements', 'edit') ? btn('mode', 'shield', waiver || agreed <= 0 ? 'Change to security deposit' : 'Change to deposit waiver') : ''}</div>` : ''}
    ${held > 0.005 && L.balance > 0.005 ? `<div class="ra-warnbox">${icon('info')}<span>${PCRAed.amt(`<b>${money(L.balance)}</b>`)} is still open on this rental — deduct it from the deposit before refunding, or collect it.</span></div>` : ''}
    <div class="panel"><h4>${icon('history')}Deposit movements</h4>
      ${pays.length ? pays.map(p => `<div class="ra-li ${p.status !== 'posted' ? 'ra-void' : ''}"><div class="grow"><b>${esc(what(p))}</b>${p.receipt_no ? ` · <span class="mono">${esc(p.receipt_no)}</span>` : ''} · ${dmy(p.paid_at)}
          <small>${esc(payLine(p))} · ${esc(p.created_by || '')} ${when(p.created_at)}${p.note ? ' · ' + esc(p.note) : ''}${p.status === 'reversed' ? ' · REVERSED: ' + esc(p.reverse_reason || '') : ''}</small></div>
          <b class="${p.kind === 'deposit_refund' ? 'ra-due' : 'ra-okc'}">AED ${p.kind === 'deposit_refund' ? '−' : '+'}${money(p.amount)}</b>${dots([['Receipt (PDF)', `data-rcpt="${p.id}"`],
            p.status === 'posted' && p.method !== 'credit' && can('ra.payments', 'edit') && ['Edit', `data-payedit="${p.id}"`], p.status === 'posted' && p.method !== 'credit' && can('ra.payments', 'edit') && ['Reverse', `data-payrev="${p.id}"`, true]], 'Deposit actions')}</div>`).join('') : '<p class="muted">No deposit received yet.</p>'}
    </div>
    ${moves.length ? `<div class="panel"><h4>${icon('refresh')}Moves</h4>${moves.map(m => `<div class="ra-li ${m.status !== 'active' ? 'ra-void' : ''}"><div class="grow"><b>${m.dir === 'out' ? `To ${esc(m.to_kind === 'file' ? 'customer account' : m.to_no)}` : `From ${esc(m.from_no)}`}</b>${m.other_customer ? ` <span class="chip sm t-amber">${esc(m.dir === 'out' ? m.to_customer : m.from_customer)}</span>` : ''}
        <small>${esc(m.created_by || '')} ${when(m.created_at)}${m.reason ? ' · ' + esc(m.reason) : ''}${m.status !== 'active' ? ` · UNDONE by ${esc(m.reversed_by || '')}: ${esc(m.reverse_reason || '')}` : ''}</small></div>
        <b>AED ${money(m.amount)}</b>${m.status === 'active' && m.dir === 'out' && info.can.edit ? `<button class="btn btn-xs ghost" data-depundo="${m.id}">Undo</button>` : ''}</div>`).join('')}</div>` : ''}
    <p class="muted ra-note">The deposit is received, refunded and moved only here — not in Receive payment or the Ledger. Every refund or move makes a receipt and stays in this list; an undo needs a reason.</p>`);
}
function depPayName(p) {
  const k = p.idem_key || '';
  if (/^DEPMOVE-OUT-/.test(k)) return String(p.reference || 'Deposit moved out');
  if (/^DEPMOVE-IN-/.test(k)) return String(p.reference || 'Deposit moved in');
  if (/^CYDEP-/.test(k)) return 'Deposit held in Caryaati';
  if (/^CLOSEDEP-/.test(k)) return 'Remaining credit moved to the deposit';
  if (/^DEPXFER-IN-/.test(k)) return 'Deposit transferred from the previous rental';
  if (/^DEPXFER-OUT-/.test(k)) return 'Deposit transferred to the next rental';
  if (p.method === 'credit') return p.kind === 'deposit' ? 'Deposit carried over (kept on file)' : 'Deposit kept on customer account';
  if (p.kind === 'deposit_refund' && /Deducted from the deposit/i.test(p.reference || '')) return 'Deducted for what was open';
  return p.kind === 'deposit' ? 'Deposit received' : 'Deposit refunded';
}
// move the deposit held on a rental (side panel): another rental / reservation of this customer, of another customer, or a customer account
// v124: with opts.pick nothing is moved — the choice goes back to the closing form, which moves it together with the closing
async function depositMoveDialog(a, L, tab, opts = {}) {
  let t; try { t = await API.call('ra_deposit_targets', { p_agr: a.id, p_q: '' }); } catch (e) { Toast.err(e.message); return false; }
  const held = L.deposit;
  return new Promise(resolve => {
    let result = false, pick = null, list = t.own || [], other = [], custs = [], q = '';
    const room = o => Math.max(r2(Number(o.deposit || 0) - Number(o.held || 0)), 0);
    const opt = (o, k) => `<label class="ra-pick ${pick && pick.k === k ? 'on' : ''}"><input type="radio" name="dmt" value="${k}" ${pick && pick.k === k ? 'checked' : ''}><b class="mono">${esc(o.no)}</b> <span class="chip sm t-slate">${o.kind === 'reservation' ? 'reservation' : 'rental'} · ${esc(o.status)}</span>
        <small>${esc(o.customer || '')} · <span class="ra-plate">${esc(o.plate || '')}</span> · from ${dmy(o.open_at)} · deposit AED ${money(o.deposit)} · held AED ${money(o.held)} · <b class="${room(o) > 0.005 ? '' : 'ra-due'}">${room(o) > 0.005 ? `can take AED ${money(room(o))}` : 'deposit complete'}</b></small></label>`;
    const cur = () => $('#raSide').dataset.tab;
    Side.open({ title: 'Move the deposit', sub: `${esc(a.agreement_no)} · ${esc(a.customer.name)} · held AED ${money(held)}`, ico: 'refresh', tab,
      tabs: [['own', 'This customer', list.length], ['other', 'Another customer'], ['file', 'Customer account']],
      body: `<div data-pane="own"><div data-dml class="ra-picks ra-picks-tall"></div></div>
        <div data-pane="other"><div class="ra-search">${icon('search')}<input class="input" type="search" name="q" placeholder="Contract / reservation no., name, plate, mobile" autocomplete="off"></div><div data-dmo class="ra-picks ra-picks-tall"></div><div data-dmc class="ra-picks"></div></div>
        <div data-pane="file"><div class="ra-okbox">${icon('archive')}<span>The deposit is kept for <b>${esc(a.customer.name)}</b> and is used by itself for the next reservation.</span></div></div>
        <div class="ra-grid2 ra-dmamt"><label class="field"><span>Amount (${PCRAed.SYM})</span><input class="input mono" type="number" step="0.01" min="0" name="amount" value="${held.toFixed(2)}"></label>
          <label class="field"><span>Reason <small data-dmr></small></span><input class="input" name="reason"></label></div>
        <p class="muted ra-note">A receipt is made on both sides and both rentals keep where the deposit came from. It can be undone from the Deposit tab while the deposit is still there.</p>`,
      foot: `<span class="spacer"></span><button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="dmOk">${opts.pick ? 'Use this' : 'Move deposit'}</button>`,
      onClose: () => resolve(result),
      onOpen: m => {
        const paint = () => {
          $('[data-dml]', m).innerHTML = PCRAed.mark(list.length ? list.map((o, i) => opt(o, 'o' + i)).join('') : '<div class="ra-empty">This customer has no other running rental or pending reservation. Keep it on the customer account instead.</div>');
          $('[data-dmo]', m).innerHTML = PCRAed.mark(other.length ? other.map((o, i) => opt(o, 'x' + i)).join('') : custs.length ? '' : `<div class="ra-empty">${q.length > 1 ? 'Nothing found.' : 'Search a rental, reservation or customer.'}</div>`);
          $('[data-dmc]', m).innerHTML = PCRAed.mark(custs.length ? `<h6 class="ra-lsub">Or onto a customer account</h6>${custs.map((c, i) => `<label class="ra-pick ${pick && pick.k === 'c' + i ? 'on' : ''}"><input type="radio" name="dmt" value="c${i}" ${pick && pick.k === 'c' + i ? 'checked' : ''}><b>${esc(c.name)}</b> <small>${esc(c.mobile || '')}</small></label>`).join('')}` : '');
          $('[data-dmr]', m).textContent = needWhy() ? '*' : 'optional';
          const amt = $('[name="amount"]', m); if (!amt.dataset.touched) amt.value = (pick && pick.o ? Math.min(held, room(pick.o) || held) : held).toFixed(2);
        };
        const needWhy = () => cur() === 'other';
        let timer = null; const qi = $('[name="q"]', m);
        qi.oninput = () => { clearTimeout(timer); timer = setTimeout(async () => { q = qi.value.trim(); try { const r = await API.call('ra_deposit_targets', { p_agr: a.id, p_q: q }); other = r.other || []; custs = r.customers || []; if (cur() === 'other') pick = null; paint(); } catch (e) { Toast.err(e.message); } }, 300); };
        $('[name="amount"]', m).oninput = e => { e.target.dataset.touched = '1'; };
        m.addEventListener('sidetab', () => { pick = null; paint(); if (cur() === 'other') setTimeout(() => qi.focus(), 60); });
        m.addEventListener('change', e => { if (e.target.name !== 'dmt') return; const k = e.target.value, i = Number(k.slice(1)); pick = k[0] === 'o' ? { k, o: list[i] } : k[0] === 'x' ? { k, o: other[i] } : { k, c: custs[i] }; paint(); });
        $('#dmOk', m).onclick = async () => {
          const file = cur() === 'file', o = pick && pick.o, c = pick && pick.c, amt = r2($('[name="amount"]', m).value || 0), reason = $('[name="reason"]', m).value.trim();
          if (!file && !o && !c) return Toast.err('Choose where the deposit goes.');
          if (o && room(o) <= 0.005) return Toast.err(`${o.no} already holds its whole deposit.`, 'Choose another one, or the customer account.');
          if (amt <= 0 || amt > held + 0.005) return Toast.err(`Enter an amount up to AED ${money(held)}.`);
          if (needWhy() && !reason) return Toast.err('Enter the reason.', 'The deposit goes to another customer.');
          const data = file ? { to_kind: 'file', amount: amt, reason } : o ? { to_kind: o.kind, to_id: o.id, amount: amt, reason } : { to_kind: 'file', to_customer_id: c.id, amount: amt, reason };
          if (opts.pick) { result = { data, label: file ? 'the customer account' : o ? `${o.no} · ${o.customer || ''}` : `the account of ${c.name}`, amount: amt }; return Side.close(); }
          const b = $('#dmOk', m); b.disabled = true;
          try { const r = await API.call('ra_deposit_move', { p_agr: a.id, p_data: { ...data, idem_key: uid() } }); CC.cache.clear(); result = true; Side.close(); Toast.ok(`Deposit AED ${money(r.amount)} moved`, `to ${r.to_no}`); }
          catch (e) { b.disabled = false; Toast.err(e.message); }
        };
        paint();
      } });
  });
}
async function depositDay(a) {
  const v = await ask('Refund day of the deposit', `<label class="field"><span>Refund on</span><input class="input" type="date" name="d" value="${esc(String(a.deposit_due || '').slice(0, 10))}" min="${esc(String(a.returned_at || a.close_at).slice(0, 10))}"></label><label class="field"><span>Reason *</span><input class="input" name="reason" placeholder="e.g. Agreed with the customer"></label>`, 'Save');
  if (!v) return false; if (!String(v.reason || '').trim()) { Toast.err('Enter the reason.'); return false; }
  const r = await API.call('ra_deposit_refund_day', { p_id: a.id, p_date: v.d || null, p_reason: v.reason }); Toast.ok(`Refund day ${dmy(r.due_on)}`); return true;
}
async function depositAction(act, a, after) {
  const L = ledgerOf(a, 'agreement');
  let ok = false;
  if (act === 'receive') { await receiveDialog(a, 'agreement', after, { mode: 'deposit' }); return; }
  if (act === 'refund') ok = await depositRefund(a, L);
  if (act === 'apply') ok = await depositApply(a, L);
  if (act === 'move') ok = await depositMoveDialog(a, L, 'own');
  if (act === 'day') ok = await depositDay(a);
  if (act === 'other') ok = await depositMoveDialog(a, L, 'other');
  if (act === 'keep') ok = await depositMoveDialog(a, L, 'file');
  if (act === 'mode') ok = await depositModeDialog(a);
  if (ok && after) await after();
}

/* =============================== agreement panel =============================== */
async function openAgr(id, tab = 'overview', back) {
  const dr0 = $('#raDrawer'); if (S.openId !== id || !dr0 || !dr0.classList.contains('open')) Panel.loading('key');
  S.openId = id;
  const pre = S.can.edit === undefined ? loadAgr().catch(() => { /* the panel still opens */ }) : null;   // side by side with the record
  let a; try { [a] = await Promise.all([API.call('ra_get', { p_kind: 'agreement', p_id: id }), pre]); } catch (e) { if (S.openId === id) Panel.close(); return Toast.err(e.message); }
  if (S.openId !== id) return;   // closed (or another opened) while loading
  const bal = balOf(a), open = a.status === 'open', ren = a.pending_renewal;
  if (['handover', 'customer', 'notes'].includes(tab)) tab = 'overview';
  const tabs = [['overview', 'Overview'], ['files', 'Files', Number(a.att_count) || 0], ['renewals', 'Renewal', (a.renewals || []).filter(x => x.status === 'pending').length], ['vehicle', 'Vehicle', (a.exchanges || []).length], ['fines', 'Tolls, Parking & Fines', (a.fines || []).length + (a.salik || []).length],
    ['money', 'Ledger', (a.invoices || []).filter(i => i.status === 'issued').length], ['payments', 'Payments'],
    ['deposit', 'Deposit', Number(a.deposit_held ?? ledgerOf(a, 'agreement').deposit) > 0.005 ? '✓' : 0], ['previous', 'Previous rentals'], ['condition', 'Condition'], ['history', 'History', (a.versions || []).length]];
  // v108: opened from another rental's "Previous rentals" tab → a Back button returns there
  if (back !== undefined) S.back = back; else if (S.back && S.back.from !== id) S.back = null;
  const backBtn = S.back && S.back.from === id ? `<button class="btn btn-xs" data-a="back" title="Back to ${esc(S.back.no)}">← Back to ${esc(S.back.no)}</button>` : '';
  const dr = Panel.open(Panel.head(`${esc(a.agreement_no)} <small class="muted">v${a.version}</small>`, `${esc(a.customer.name)}${a.company ? ' · ' + esc(a.company.name) : ''} · <span class="ra-plate">${esc(a.vehicle.plate)}</span>${esc([a.vehicle.make, a.vehicle.model, a.vehicle.model_year].filter(Boolean).join(' '))}`,
    `${backBtn}<span class="chip ${({ open: 't-teal', closed: 't-slate', cancelled: 't-rose' })[a.status]}">${a.status}</span>${catChip(a.category)}${open && parseTs(a.close_at) < new Date() ? '<span class="chip t-rose">overdue</span>' : ''}${ren ? '<span class="chip t-amber">renewal waiting for payment</span>' : ''}${bal > 0.005 ? `<span class="chip t-rose"><span>balance ${PCRAed.amt(money(bal))}</span></span>` : '<span class="chip t-green">settled</span>'}`) +
    `<div class="dr-tabs">${tabs.map(([k, l, n]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${l}${n ? `<i>${n}</i>` : ''}</button>`).join('')}</div><div class="dr-body" id="agBody"></div>`,
    `${open && S.can.delete ? '<button class="btn btn-sm ghost" data-a="cancel">Cancel</button>' : ''}<span class="spacer"></span>
     <button class="btn btn-sm" data-a="print">${icon('print')}Agreement</button>
     ${a.status !== 'cancelled' && S.can.edit ? `<button class="btn btn-sm" data-a="edit">${icon('edit')}Correct</button>` : ''}
     <button class="btn btn-sm" data-a="message">${icon('mail')}Message</button>
     ${S.can.pay && a.status !== 'cancelled' ? `<button class="btn btn-sm" data-a="pay">${icon('cash')}Receive payment</button>` : ''}
     ${open && S.can.edit && !ren ? `<button class="btn btn-sm" data-a="renew">${icon('refresh')}Extend / renew</button>` : ''}
     ${open && S.can.edit ? `<button class="btn btn-sm btn-primary" data-a="close">${icon('lock')}Close rental</button>` : ''}`, true);
  const body = $('#agBody', dr);
  const paint = k => { $$('.dr-tabs button', dr).forEach(b => b.classList.toggle('on', b.dataset.tab === k)); body.innerHTML = PCRAed.mark(agTab(a, k)); const box = $('[data-async]', body);
    if (k === 'files') filesTab(box, 'agreement', a.id); if (k === 'condition') conditionTab(box, a); if (k === 'payments') paymentsTab(box, a, 'agreement'); if (k === 'renewals') renewalLinkState(body, a).catch(() => {});
    if (k === 'overview') { const nb = $('[data-notes]', body); if (nb) notesTab(nb, 'agreement', a.id, a.notes_list); }
    if (k === 'money') oldBalanceBanner($('[data-oldbal]', body), a, 'agreement', () => reopen(id, 'money'));
    if (k === 'deposit') depositTab($('[data-depbox]', body), a);
    if (k === 'vehicle') vehicleBox($('[data-vehbox]', body), a).catch(() => {});
    if (k === 'previous') prevTab($('[data-prevbox]', body), a, 'agreement'); };
  paint(tab);
  dr.onclick = async e => {
    const tb = e.target.closest('[data-tab]'); if (tb) return paint(tb.dataset.tab);
    const pg = e.target.closest('[data-paygrp]'); if (pg) { const bx = pg.closest('[data-paybox]'); return paymentDetail(bx._groups[+pg.dataset.paygrp], a, 'agreement'); }
    // v108: Deposit tab, Previous rentals tab, Back
    const dp = e.target.closest('[data-dep]'); if (dp) { try { await depositAction(dp.dataset.dep, a, async () => { prevDrop(); await reopen(id, 'deposit'); }); } catch (err) { Toast.err(err.message); } return; }
    const du = e.target.closest('[data-depundo]'); if (du) { const v = await ask('Undo the deposit move', '<p class="muted" style="margin:0 0 8px">The deposit comes back to this rental (only while it is still held where it went).</p><label class="field"><span>Reason *</span><input class="input" name="reason"></label>', 'Undo move');
      if (!v) return; if (!String(v.reason || '').trim()) return Toast.err('Enter the reason.');
      try { await API.call('ra_deposit_move_reverse', { p_move: Number(du.dataset.depundo), p_reason: v.reason }); Toast.ok('Move undone'); prevDrop(); return reopen(id, 'deposit'); } catch (err) { return Toast.err(err.message); } }
    const mi = e.target.closest('[data-mile]'); if (mi) { try { mi.disabled = true; if (mi.dataset.mile === 'edit') await composeMessage(a, 'agreement', 'mileage', { channel: 'email' }); else if (await sendMileage(a)) paint('vehicle'); } catch (err) { Toast.err(err.message); } mi.disabled = false; return; }
    const pv = e.target.closest('[data-prevagr]'); if (pv) return openAgr(Number(pv.dataset.prevagr), 'money', { from: Number(pv.dataset.prevagr), to: id, kind: 'agreement', no: a.agreement_no, tab: 'previous' });
    if (e.target.closest('[data-a="back"]')) { const b = S.back; S.back = null; return b.kind === 'reservation' ? openRes(b.to, b.tab) : openAgr(b.to, b.tab, null); }
    if (e.target.closest('[data-a="prevtab"]')) return paint('previous');
    if (e.target.closest('#agBody') && await ledgerClick(e, a, 'agreement', () => reopen(id, 'money'), body)) return;
    const el = e.target.closest('[data-a],[data-trpdf],[data-inv],[data-invvoid],[data-payrev],[data-ver],[data-renmail],[data-rencancel],[data-renpay],[data-renconf],[data-renundo],[data-rcpt],[data-hosave],[data-colsave]'); if (!el) return;
    try {
      const d = el.dataset;
      if (el.matches('[data-colsave]')) { const v = {}; $$('[data-cof]', dr).forEach(i => { v[i.dataset.cof] = i.value.trim(); }); await API.call('ra_collection_save', { p_id: a.id, p_data: v }); Toast.ok('Collection saved'); return reopen(id, 'handover'); }
      if (el.matches('[data-hosave]')) { await saveHandover(dr, 'agreement', a.id); return reopen(id, 'handover'); }
      if (d.rcpt) { const p = a.payments.find(x => String(x.id) === d.rcpt); return showReceipt(p, a, bal); }
      if (d.inv) { const inv = a.invoices.find(i => String(i.id) === d.inv); return downloadInvoice(inv, a); }
      if (d.invvoid) { const v = await ask('Void invoice', '<label class="field"><span>Reason</span><input class="input" name="reason"></label>', 'Void'); if (!v) return; await API.call('ra_invoice_void', { p_invoice: Number(d.invvoid), p_reason: v.reason }); Toast.ok('Invoice void'); return reopen(id, 'money'); }
      if (d.payrev) { const v = await ask('Reverse payment', '<p class="muted">The payment stays in the history as reversed.</p><label class="field"><span>Reason</span><input class="input" name="reason"></label>', 'Reverse'); if (!v) return; await API.call('ra_payment_reverse', { p_payment: Number(d.payrev), p_reason: v.reason }); Toast.ok('Payment reversed'); return reopen(id, 'money'); }
      if (d.ver) { const snap = await API.call('ra_version', { p_id: a.id, p_version: Number(d.ver) }); return printAgreement(Object.assign({}, snap, { res_no: a.res_no }), null); }
      if (d.renmail) return mailRenewal(a, a.renewals.find(x => String(x.id) === d.renmail));
      if (d.renpay) { const rn = a.renewals.find(x => String(x.id) === d.renpay); return receiveDialog(a, 'agreement', () => reopen(id, 'renewals'), { invoiceId: rn && rn.invoice_id }); }
      if (d.renconf) { const rn = a.renewals.find(x => String(x.id) === d.renconf); if (!(await Modal.confirm(`Confirm the ${rn.kind === 'renewal' ? 'renewal' : 'extension'} now?`, `The rental continues until <b>${dmyhm(rn.to_at)}</b> straight away. Its invoice (${PCRAed.amt(money(rn.total))}) stays outstanding until it is paid.`, 'Confirm'))) return;
        const r = await API.call('ra_renewal_confirm', { p_renewal: rn.id }); Toast.ok(`${rn.kind === 'renewal' ? 'Renewal' : 'Extension'} confirmed · until ${dmyhm(rn.to_at)}`, r.outstanding > 0.005 ? `AED ${money(r.outstanding)} outstanding` : 'Fully paid'); return reopen(id, 'renewals'); }
      if (d.renundo) { const rn = a.renewals.find(x => String(x.id) === d.renundo);
        const v = await ask(`Undo the ${rn.kind === 'renewal' ? 'renewal' : 'extension'}`, `<p class="muted" style="margin:0 0 8px">The rental goes back to closing <b>${dmyhm(rn.from_at)}</b> at ${PCRAed.amt(money(rn.prev_rate))} per ${esc(rn.prev_basis)}; its invoice is voided. Kept in the history.</p><label class="field"><span>Reason *</span><input class="input" name="reason"></label>`, 'Undo');
        if (!v) return; if (!String(v.reason || '').trim()) return Toast.err('Enter the reason.');
        await API.call('ra_renewal_revert', { p_renewal: rn.id, p_reason: v.reason }); Toast.ok('Undone', `Closing back to ${dmyhm(rn.from_at)}`); return reopen(id, 'renewals'); }
      if (d.rencancel) { const v = await ask('Cancel the renewal', '<label class="field"><span>Reason</span><input class="input" name="reason"></label>', 'Cancel renewal'); if (!v) return; await API.call('ra_renewal_cancel', { p_renewal: Number(d.rencancel), p_reason: v.reason }); Toast.ok('Renewal cancelled'); return reopen(id, 'renewals'); }
      const act = d.a;
      if (act === 'mail-cust') return composeMessage(a, 'agreement', null, { channel: 'email' });
      if (act === 'wa-cust') return composeMessage(a, 'agreement', null, { channel: 'whatsapp' });
      if (act === 'cust-history') { const box = $('[data-custhist]', body); if (box) { box.hidden = !box.hidden; if (!box.hidden && !box.dataset.done) { box.dataset.done = '1'; customerTab(box, a, true); } } return; }
      if (act === 'trdl') { const dd = el.closest('.dd'); $$('.dd.open').forEach(x => { if (x !== dd) x.classList.remove('open'); }); dd.classList.toggle('open'); return; }
      if (act === 'print') return printAgreement(a);
      if (d.trpdf) return trafficPdfDialog(a, d.trpdf, d.f || 'all');
      if (act === 'settle') return showSettlement(a);
      if (act === 'exchange') return exchangeForm(a);
      if (act === 'edit') return correctForm(a);
      if (act === 'pay') return receiveDialog(a, 'agreement', () => reopen(id, 'money'));
      if (act === 'message') return composeMessage(a, 'agreement');
      if (act === 'renew') return renewForm(a);
      if (act === 'renlink') return linkDialog(a, () => reopen(id, 'renewals'));
      if (act === 'trsync') { const r = await API.call('ra_traffic_sync', { p_id: a.id }); const b = (r.billed || []).reduce((t, x) => t + Number(x.count || 0), 0);
        Toast.ok(b ? `${b} item(s) billed to the customer account` : 'Nothing new for this rental', `${r.on_rental.salik} Salik / parking · ${r.on_rental.fines} fines on this rental`); return reopen(id, 'fines'); }
      if (act === 'close') return closeForm(a);
      if (act === 'addinv') return extraInvoice(a);
      if (act === 'finepanel') return FineDirect.detail(a, Number(e.target.closest('[data-fine]').dataset.fine));
      if (act === 'finedirect') { const ids = $$('[data-trsel="fines"]:checked', body).map(c => Number(c.value)); return ids.length ? FineDirect.mark(a, ids) : Toast.warn('Tick the fines the customer paid first.'); }
      if (act === 'trtake') {
        const grp = e.target.closest('[data-a]').dataset.kind, kind = grp === 'parking' || grp === 'darb' ? 'salik' : grp, ids = $$(`[data-trsel="${grp}"]:checked`, body).map(c => Number(c.value));
        const wd = { salik: ['trips', 'Salik trip(s)', 'Salik Trips'], parking: ['parkings', 'parking(s)', 'Salik Trips'], fines: ['fines', 'fine(s)', 'Traffic Fines'] }[grp] || ['items', 'item(s)', 'Traffic'];
        if (!ids.length) return Toast.warn(`Tick the ${wd[0]} to take off first.`);
        const v = await ask(`Take ${ids.length} ${wd[1]} off ${esc(a.agreement_no)}`, `<p class="muted" style="margin:0 0 8px">They leave this customer's account and go back to Review in ${wd[2]}, where you assign them to the right rental (they are billed there). Their invoice here is voided and re-made for the others.</p><label class="field"><span>Reason *</span><input class="input" name="reason" placeholder="e.g. vehicle exchange entered late — belongs to the next customer"></label>`, 'Take off');
        if (!v) return; if (!String(v.reason || '').trim()) return Toast.err('Enter the reason.');
        const r = await API.call('tr_unassign', { p_kind: kind, p_ids: ids, p_reason: v.reason });
        Toast.ok(`${r.updated} taken off — back in Review`, (r.invoices || []).map(i => i.new ? `${i.voided} → ${i.new}` : `${i.voided} voided`).join(', '));
        return reopen(id, 'fines');
      }
      if (act === 'depmode') { if (await depositModeDialog(a)) reopen(id, 'deposit'); return; }
      if (act === 'returning') {   // v132
        const v = await ask('Expected return of the customer', `<div class="field"><span>Expected return date${a.returning ? ' <small>empty = take off the list</small>' : ' *'}</span>${global.PCR.DateQuick.html(`<input class="input" type="date" name="on" aria-label="Expected return date" min="${addDays(today(), 1).slice(0, 10)}" value="${a.returning ? a.returning.expected_on : ''}">`)}</div><label class="field"><span>Note</span><input class="input" name="note" maxlength="300" value="${esc(a.returning ? a.returning.note : '')}"></label>`, 'Save', `${esc(a.customer.name)} · ${esc(a.agreement_no)}`);
        if (!v || (!v.on && !a.returning)) return; await API.call('ra_returning_save', { p_id: a.id, p_on: v.on || null, p_note: v.note || '' }); Toast.ok(v.on ? `Expected back on ${dmy(v.on)}` : 'Taken off the list', v.on ? 'It is in the Returning Customers Report (Tools Box).' : ''); return reopen(id, 'overview');
      }
      if (act === 'cylink') { if (await cyLinkDialog(a)) reopen(id, 'overview'); return; }
      if (act === 'policy') {
        const v = await ask(`Mileage & fuel terms · ${a.agreement_no}`, `<div class="ra-grid2"><label class="field"><span>KM per 24 h</span><input class="input" type="number" name="km_limit_daily" value="${a.km_limit_daily ?? ''}"></label><label class="field"><span>KM per 30 days</span><input class="input" type="number" name="km_limit_month" value="${a.km_limit_month ?? ''}"></label>
          <label class="field"><span>Excess km ${PCRAed.SYM} / km</span><input class="input" type="number" step="0.01" name="extra_km_rate" value="${a.extra_km_rate ?? ''}"></label><label class="field"><span>Fuel ${PCRAed.SYM} per 5 %</span><input class="input" type="number" step="0.01" name="fuel_rate" value="${a.fuel_rate ?? ''}"></label></div>
          <label class="field"><span>Reason *</span><input class="input" name="reason"></label>`, 'Save terms');
        if (!v) return; if (!v.reason.trim()) return Toast.err('Enter the reason.');
        await API.call('ra_policy_save', { p_kind: 'agreement', p_id: a.id, p_data: { km_limit_daily: Number(v.km_limit_daily), km_limit_month: Number(v.km_limit_month), extra_km_rate: Number(v.extra_km_rate), fuel_rate: Number(v.fuel_rate), reason: v.reason } });
        Toast.ok('Terms saved for this contract'); return reopen(id, 'overview');
      }
      if (act === 'cancel') {
        const paid = (a.payments || []).filter(p => p.status === 'posted');
        if (paid.length) { Toast.warn(`${paid.length} payment${paid.length === 1 ? ' is' : 's are'} posted on ${a.agreement_no}`, 'Delete the payment(s) first (Ledger → payment → Delete), then cancel the rental.'); return openAgr(id, 'money'); }
        const v = await ask(`Cancel ${a.agreement_no}?`, `<p class="muted">${a.res_no ? `The rental goes <b>back to reservation ${esc(a.res_no)}</b> (confirmed again) — finalise it again later, or cancel the reservation there. ` : ''}Its invoices are voided; the cancelled rental stays in the history.</p><label class="field"><span>Reason</span><input class="input" name="reason"></label>`, a.res_no ? 'Cancel → back to reservation' : 'Cancel agreement');
        if (!v) return;
        const r = await API.call('ra_agreement_cancel', { p_id: a.id, p_reason: v.reason });
        S.resAll = null;   // the reservation list has one more entry
        if (r && r.back_to_reservation) { Toast.ok(`Back to reservation ${r.back_to_reservation.res_no}`, `${a.agreement_no} cancelled — the reservation is confirmed again`); Panel.close(); location.hash = '#/reservations/open/' + r.back_to_reservation.id; return; }
        Toast.ok('Agreement cancelled'); return reopen(id);
      }
    } catch (err) { Toast.err(err.message); }
  };
}
// extensions & renewals: in the Overview (compact, with Extend / renew) and on its own tab
// v80: the renewal of one rental, step by step: prepare → details → payment link → receive payment → confirm (activates)
// v104: what is paid on a renewal — against the renewal (before it was confirmed) or against its invoice
const renPaid = (a, r) => r2((a.payments || []).filter(p => p.status === 'posted' && (p.renewal_id === r.id || (r.invoice_id && p.invoice_id === r.invoice_id))).reduce((t, p) => t + Number(p.amount), 0));
// v104: the last active renewal of an open rental with nothing paid on it can be undone
const renUndoable = (a, r) => a.status === 'open' && r.status === 'active' && String(r.to_at).slice(0, 16) === String(a.close_at).slice(0, 16) && !a.pending_renewal && renPaid(a, r) < 0.005;
function renewalFlow(a) {
  if (a.status !== 'open') return '';
  const list = (a.renewals || []).filter(x => x.status !== 'cancelled'), pend = list.find(x => x.status === 'pending');
  const last = pend || list.slice().sort((x, y) => String(y.created_at).localeCompare(String(x.created_at)))[0];
  const ren = pend || null, paidOf = x => renPaid(a, x);
  const paid = ren ? r2(paidOf(ren)) : 0, due = ren ? Math.max(r2(Number(ren.total) - paid), 0) : 0;
  const inv = ren && (a.invoices || []).find(i => i.id === ren.invoice_id);
  const daysLeft = Math.round((parseTs(a.close_at) - new Date()) / 864e5);
  const step = (n, title, state, body) => `<div class="rf-step ${state}"><span class="rf-n">${state === 'done' ? icon('check') : n}</span><div class="rf-b"><b>${title}</b>${body}</div></div>`;
  const st = n => !ren ? (n === 1 ? 'cur' : 'todo') : n === 1 || n === 2 ? 'done' : n === 3 ? (paid > 0.005 ? 'done' : 'cur') : n === 4 ? (due < 0.005 ? 'done' : 'cur') : 'todo';
  const lines = ren ? [['Rent', `${ren.days} day(s) × AED ${money(ren.rate)} / ${ren.rate_basis}`, ren.rent], ...(ren.extras || []).map(x => [x.label, x.detail || '', x.amount]), ['VAT 5%', '', ren.vat]] : [];
  return `<div class="panel rf"><h4>${icon('refresh')}Renewal<span class="spacer"></span><small class="muted">paid until <b>${dmyhm(a.close_at)}</b> · ${daysLeft < 0 ? `${-daysLeft} day(s) overdue` : daysLeft === 0 ? 'ends today' : `${daysLeft} day(s) left`}</small></h4>
    ${step(1, 'Prepare the renewal', st(1), ren ? `<small>${ren.kind === 'renewal' ? 'Renewal' : 'Extension'} ${dmyhm(ren.from_at)} → <b>${dmyhm(ren.to_at)}</b> · prepared ${when(ren.created_at)}</small>`
      : `<small>${a.category === 'monthly' || a.rate_basis === 'month' ? '+30 days at AED ' + money(a.rate) + ' / ' + a.rate_basis + '. CDW, deposit waiver and additional driver of the period before are added again.' : 'Extend by days, a week or a month.'}</small>${S.can.edit ? `<div class="ra-quick"><button class="btn btn-xs btn-primary" data-a="renew">${icon('refresh')}Prepare renewal</button></div>` : ''}${last && last.status === 'active' ? `<small class="muted">Last: ${dmyhm(last.from_at)} → ${dmyhm(last.to_at)} (active)</small>` : ''}`)}
    ${step(2, 'Renewal details', ren ? 'done' : 'todo', ren ? `<table class="rf-t">${lines.map(([l, d, v]) => `<tr><td>${esc(l)}${d ? `<small>${esc(d)}</small>` : ''}</td><td class="r">AED ${money(v)}</td></tr>`).join('')}<tr class="tot"><td>Total${inv ? ` · <span class="mono">${esc(inv.invoice_no)}</span>` : ''}</td><td class="r">${PCRAed.amt(money(ren.total))}</td></tr></table>
      <div class="ra-quick">${inv ? `<button class="btn btn-xs" data-inv="${inv.id}">${icon('pdf')}Invoice</button>` : ''}<button class="btn btn-xs" data-renmail="${ren.id}">${icon('mail')}E-mail billing</button>${S.can.edit ? `<button class="btn btn-xs ghost" data-rencancel="${ren.id}">Cancel renewal</button>` : ''}</div>` : '<small class="muted">Shown once prepared.</small>')}
    ${step(3, 'Payment link', ren ? (paid > 0.005 ? 'done' : 'cur') : 'todo', ren ? `<small data-rflink>Checking…</small>${S.can.pay ? `<div class="ra-quick"><button class="btn btn-xs" data-a="renlink">${icon('link')}Create / add payment link</button></div>` : ''}` : '<small class="muted">After the renewal is prepared.</small>')}
    ${step(4, 'Receive payment', ren ? st(4) : 'todo', ren ? `<small>Paid <b>AED ${money(paid)}</b> of AED ${money(ren.total)}${due > 0.005 ? ` · <b class="ra-due">${PCRAed.amt(money(due))} due</b>` : ' · fully paid'}</small>${S.can.pay && due > 0.005 ? `<div class="ra-quick"><button class="btn btn-xs btn-primary" data-renpay="${ren.id}">${icon('cash')}Receive payment</button></div>` : ''}` : '<small class="muted">—</small>')}
    ${step(5, 'Confirm renewal', ren ? 'todo' : (last && last.status === 'active' ? 'done' : 'todo'), ren ? `<small>Activates by itself when the payment covers ${PCRAed.amt(money(ren.total))} — or confirm it now and receive the payment later: the rental then closes <b>${dmyhm(ren.to_at)}</b>.</small>${S.can.edit ? `<div class="ra-quick"><button class="btn btn-xs btn-primary" data-renconf="${ren.id}">${icon('check')}Confirm now</button></div>` : ''}`
      : last && last.status === 'active' ? `<small>Active since ${when(last.activated_at)}${last.activated_by ? ' · ' + esc(last.activated_by) : ''}${r2(Number(last.total) - renPaid(a, last)) > 0.005 ? ` · <b class="ra-due">${PCRAed.amt(money(Number(last.total) - renPaid(a, last)))} outstanding</b>` : ''}</small>${S.can.edit && renUndoable(a, last) ? `<div class="ra-quick"><button class="btn btn-xs ghost" data-renundo="${last.id}">${icon('history')}Undo</button></div>` : ''}` : '<small class="muted">—</small>')}
  </div>`;
}
async function renewalLinkState(box, a) {
  const el = box && $('[data-rflink]', box); if (!el) return;
  const acc = await accountOf(a, 'agreement'), ren = a.pending_renewal || (a.renewals || []).find(x => x.status === 'pending');
  const ls = ((acc && acc.links) || []).filter(l => !ren || !l.renewal_id || l.renewal_id === ren.id).filter(l => l.status !== 'cancelled');
  const l = ls.find(x => x.status === 'ready' && x.link_url) || ls.find(x => x.status === 'paid') || ls.find(x => x.status === 'requested');
  el.innerHTML = PCRAed.mark(!l ? 'No link yet.' : l.status === 'ready' ? `Ready · ${PCRAed.amt(money(l.amount))} · <a href="${esc(l.link_url)}" target="_blank" rel="noopener">open</a>` : l.status === 'paid' ? `Paid by link · AED ${money(l.amount)}` : `Requested · AED ${money(l.amount)} — waiting for the provider's link`);
}
function renewalsHtml(a, compact) {
  const list = (a.renewals || []).slice().reverse(), canRen = a.status === 'open' && S.can.edit && !a.pending_renewal;
  const row = r => { const paid = renPaid(a, r), owe = r2(Number(r.total) - paid); return `<div class="ra-ren ${r.status}"><div><b>${r.kind === 'renewal' ? 'Renewal' : 'Extension'} · ${dmyhm(r.from_at)} → ${dmyhm(r.to_at)}</b><span class="chip ${({ pending: 't-amber', active: 't-green', cancelled: 't-slate' })[r.status]}">${r.status === 'pending' ? 'waiting for payment' : r.status === 'active' && owe > 0.005 ? 'active · unpaid' : r.status}</span>${Number(r.total) === 0 && r.status !== 'cancelled' ? '<span class="chip t-green">free</span>' : ''}</div>
      <small class="muted">${r.days} day(s) · ${PCRAed.amt(money(r.rate))} per ${r.rate_basis}${Number(r.prev_rate) !== Number(r.rate) ? ` (was AED ${money(r.prev_rate)} per ${r.prev_basis})` : ''} · rent AED ${money(r.rent)}${(r.extras || []).map(x => ` + ${esc(x.label)} AED ${money(x.amount)}`).join('')} + VAT AED ${money(r.vat)} = <b>AED ${money(r.total)}</b> · paid AED ${money(paid)}</small>
      ${compact ? '' : `<small class="muted">Requested ${when(r.created_at)} by ${esc(r.created_by || '')}${r.emailed_at ? ` · e-mailed ${when(r.emailed_at)}` : ''}${r.activated_at ? ` · activated ${when(r.activated_at)} by ${esc(r.activated_by || '')}` : ''}${r.cancel_reason ? ' · ' + esc(r.cancel_reason) : ''}</small>`}
      ${r.status === 'pending' ? `<div class="ra-quick">${S.can.pay ? `<button class="btn btn-xs btn-primary" data-renpay="${r.id}">${icon('cash')}Receive payment</button>` : ''}${S.can.edit ? `<button class="btn btn-xs" data-renconf="${r.id}">${icon('check')}Confirm (pay later)</button>` : ''}<button class="btn btn-xs" data-renmail="${r.id}">${icon('mail')}E-mail customer</button>${S.can.edit ? `<button class="btn btn-xs ghost" data-rencancel="${r.id}">Cancel</button>` : ''}</div>`
        : r.status === 'active' && (owe > 0.005 || renUndoable(a, r)) ? `<div class="ra-quick">${owe > 0.005 && S.can.pay ? `<button class="btn btn-xs btn-primary" data-renpay="${r.id}">${icon('cash')}<span>Receive ${PCRAed.amt(money(owe))}</span></button>` : ''}${S.can.edit && renUndoable(a, r) ? `<button class="btn btn-xs ghost" data-renundo="${r.id}">${icon('history')}Undo</button>` : ''}</div>` : ''}</div>`; };
  const shown = compact ? list.slice(0, 3) : list;
  return `<div class="panel"><h4>${icon('refresh')}Extensions &amp; renewals${canRen ? `<span class="spacer"></span><button class="btn btn-xs btn-primary" data-a="renew">${icon('refresh')}Extend / renew</button>` : ''}</h4>
    ${a.status === 'open' ? `<small class="muted ra-renhint">Paid until <b>${dmyhm(a.close_at)}</b>${a.category === 'monthly' || a.rate_basis === 'month' ? ' · monthly: renew by 30 days' : ''}</small>` : ''}
    ${shown.map(row).join('') || '<small class="muted">No extensions or renewals yet.</small>'}
    ${compact && list.length > 3 ? `<button class="btn btn-xs ghost" data-tab="renewals">All ${list.length} →</button>` : ''}
    ${compact ? '' : '<p class="muted ra-renhow">A renewal waits — the rental keeps its closing date — until its payment is posted, or until you <b>Confirm</b> it (the invoice then stays outstanding). The last renewal can be undone while nothing is paid on it.</p>'}</div>`;
}
async function reopen(id, tab) { S.agr = null; await openAgr(id, tab); if (location.hash.startsWith('#/agreements')) { await loadAgr(); renderAgr($('#view-agreements')); } else if (location.hash.startsWith('#/renewals')) await renderRenewals($('#view-renewals')); else if (location.hash.startsWith('#/deposits')) await renderDeposits($('#view-deposits')); }
function agTab(a, k) {
  const bal = balOf(a);
  if (k === 'overview') {
    const extras = (a.extras || []).filter(x => Number(x.amount));
    return `<div class="money-grid ra-money"><div class="money"><small>Invoiced</small><b>${PCRAed.amt(money(a.invoiced))}</b></div><div class="money ok"><small>Paid</small><b>${PCRAed.amt(money(a.paid))}</b></div><div class="money ${bal > 0.005 ? 'hl' : 'ok'}"><small>Balance</small><b>AED ${money(bal)}</b></div><div class="money"><small>Deposit held</small><b>${PCRAed.amt(money(a.deposit_held))}</b><small>agreed AED ${money(a.deposit)}</small></div></div>
      ${a.pending_renewal ? `<div class="ra-warnbox">${a.pending_renewal.kind === 'renewal' ? 'Renewal' : 'Extension'} to <b>${dmyhm(a.pending_renewal.to_at)}</b> · ${PCRAed.amt(money(a.pending_renewal.total))} — <b>not active until paid</b>${a.pending_renewal.emailed_at ? ` · e-mailed ${when(a.pending_renewal.emailed_at)}` : ''}.</div>` : ''}
      <div class="panel"><h4>${icon('clock')}Rental<span class="spacer"></span>${a.status !== 'cancelled' && (S.can.edit || S.can.rates) ? `<span class="ra-dots"><button type="button" class="btn btn-xs ghost ra-edit-btn" data-dots title="Edit">${icon('edit')}Edit</button><span class="ra-dots-menu" hidden>${S.can.edit ? '<button type="button" data-a="edit">Rental details — dates, rate, extras (new version)</button>' : ''}${a.status === 'open' && S.can.rates ? '<button type="button" data-a="policy">Mileage &amp; fuel terms</button>' : ''}${S.can.edit ? `<button type="button" data-a="depmode">${hasWaiver(a) ? 'Change back to security deposit' : 'Change deposit to deposit waiver'}</button><button type="button" data-a="cylink">Same contract in Caryaati…</button>` : ''}</span></span>` : ''}</h4><dl class="kv"><dt>Opened</dt><dd>${dmyhm(a.open_at)}</dd><dt>Closes</dt><dd>${dmyhm(a.close_at)}${a.first_close_at !== a.close_at ? ` <small class="muted">(first period to ${dmyhm(a.first_close_at)})</small>` : ''}</dd>
        <dt>Duration</dt><dd>${D().daysOf(a.open_at, a.close_at)} day(s) · ${Math.round(hoursBetween(a.open_at, a.close_at))} h · ${a.category === 'monthly' ? 'monthly' : 'short-term'}</dd>
        ${Number(a.free_days) ? `<dt>Free days</dt><dd><span class="chip sm t-green">${a.free_days} free day${Number(a.free_days) === 1 ? '' : 's'}</span> included · rent charged ${D().daysOf(a.open_at, freePeriod(a).from)} day(s) to ${dmyhm(freePeriod(a).from)}, free until ${dmyhm(freePeriod(a).to)}</dd>` : ''}
        <dt data-repl="agreement:${a.id}" hidden>Replacement car</dt><dd hidden></dd>
        <dt>Agreed rate</dt><dd>${PCRAed.amt(money(a.rate))} per ${a.rate_basis}</dd>${a.cy_contract_no ? `<dt>Caryaati</dt><dd>Same contract: ${esc(a.cy_contract_no)}</dd>` : ''}${extras.map(x => `<dt>${esc(x.label)}</dt><dd>${PCRAed.amt(money(x.amount))}</dd>`).join('')}
        <dt>Opening</dt><dd>${a.km_out != null ? Number(a.km_out).toLocaleString() + ' km' : '—'} · fuel ${a.fuel_out != null ? a.fuel_out + '%' : '—'}</dd>
        <dt>Allowance</dt><dd>${allowedKm(a, a.open_at, a.close_at).toLocaleString()} km for this period (${Number(a.km_limit_daily || 200)} km / 24 h · ${Number(a.km_limit_month || 4500).toLocaleString()} km / 30 days) · excess ${PCRAed.amt(money(a.extra_km_rate ?? 0.5))}/km · fuel ${PCRAed.amt(money(a.fuel_rate ?? 18.25))} per 5 % (+ VAT)</dd>
        ${a.returned_at ? `<dt>Returned</dt><dd>${dmyhm(a.returned_at)} · ${a.km_in != null ? Number(a.km_in).toLocaleString() + ' km' : '—'} · fuel ${a.fuel_in != null ? a.fuel_in + '%' : '—'}${a.damage_notes ? `<br>${esc(a.damage_notes)}` : ''}</dd>` : ''}
        ${a.status === 'closed' && (a.returning || S.can.edit) ? `<dt>Will return</dt><dd>${a.returning ? `<b>${dmy(a.returning.expected_on)}</b>${a.returning.note ? ` · ${esc(a.returning.note)}` : ''}` : '<span class="muted">No date</span>'}${S.can.edit ? ` <button type="button" class="btn btn-xs ghost" data-a="returning">${a.returning ? 'Change' : 'Add the date'}</button>` : ''}</dd>` : ''}
        ${a.notes ? `<dt>Notes</dt><dd>${esc(a.notes)}</dd>` : ''}${a.cancel_reason ? `<dt>Cancelled</dt><dd>${esc(a.cancel_reason)}</dd>` : ''}</dl></div>
      ${partyPanel(a, true)}
      ${renewalsHtml(a, true)}
      <div data-notes></div>`;
  }
  if (k === 'handover') return handoverPanel(a, a.status !== 'cancelled' && S.can.edit) + collectionPanel(a);
  if (k === 'vehicle') return vehicleTab(a);
  if (['files', 'notes', 'customer', 'condition'].includes(k)) return '<div data-async></div>';
  if (k === 'money') return '<div data-oldbal></div>' + ledgerPanel(a, 'agreement');
  if (k === 'deposit') return '<div data-async data-depbox></div>';
  if (k === 'previous') return '<div data-async data-prevbox></div>';
  if (k === 'payments') return '<div data-async data-paybox></div>';
  if (k === 'renewals') return renewalFlow(a) + renewalsHtml(a, false);
  if (k === 'fines') {
    const ST = { review: ['review', 't-amber'], assigned: ['to invoice', 't-blue'], invoiced: ['billed', 't-violet'], emailed: ['e-mailed', 't-indigo'], paid: ['paid', 't-green'], waived: ['waived', 't-slate'] };
    const st = x => { const v = ST[x] || [x, 't-slate']; return `<span class="chip sm ${v[1]}">${v[0]}</span>`; };
    const can2 = S.can.edit && a.status !== 'cancelled';
    const isDone = x => ['paid', 'waived', 'cancelled'].includes(x.status), fnCan = can('ra.fine_direct', 'add') && a.status !== 'cancelled';
    const isPk = x => svcOfRef(x.ref || x.txn_id) === 'parking', isDb = x => svcOfRef(x.ref || x.txn_id) === 'darb';
    const WORD = { salik: ['trip', 'Salik trip', 'Salik Trips', 'trips'], parking: ['parking', 'parking', 'Salik Trips (Parking)', 'parkings'], darb: ['trip', 'DARB trip', 'Salik Trips (DARB)', 'DARB trips'], fines: ['fine', 'fine', 'Traffic Fines', 'fines'] };
    const rowHtml = (kind, x, line) => `<label class="ra-tr-row ${isDone(x) ? 'is-done' : ''}">${(can2 || (kind === 'fines' && fnCan)) && !isDone(x) ? `<input type="checkbox" data-trsel="${kind}" value="${x.id}">` : ''}<span class="grow">${line(x)}</span>${x.ext ? '<span class="chip sm t-teal">Paid by Customer to Relevant Department</span>' : st(x.status)}<b class="mono">AED ${money(x.total)}</b>${kind === 'fines' ? `<button type="button" class="btn btn-xs" data-a="finepanel" data-fine="${x.id}">Details</button>` : ''}</label>`;
    // unpaid open on top (scrolls), paid / waived below in a closed group (opens on click)
    const list = (kind, rows, line) => {
      const newest = rows.slice().reverse(), open = newest.filter(x => !isDone(x)), done = newest.filter(isDone);
      const due = open.reduce((t, x) => t + Number(x.total), 0), paidSum = done.filter(x => x.status === 'paid' && !x.ext).reduce((t, x) => t + Number(x.total), 0), dir = done.filter(x => x.ext);
      const word = WORD[kind][0];
      if (!rows.length) return `<small class="muted">No ${WORD[kind][1]} on this rental.</small>`;
      return `<div class="ra-tr-sum"><span><b>${rows.length}</b> ${word}(s)</span><span>${PCRAed.amt(`<b>${money(rows.reduce((t, x) => t + Number(x.total), 0))}</b>`)}</span><span class="${due > 0.005 ? 'ra-due' : 'ra-okc'}">${open.length} not paid · ${PCRAed.amt(money(due))}</span><span class="ra-okc">${done.length - dir.length} paid · ${PCRAed.amt(money(paidSum))}</span>${dir.length ? `<span>${dir.length} paid directly to the department</span>` : ''}</div>
        <div class="ra-tr-grp"><div class="ra-tr-gh"><b>Unpaid</b><span class="chip sm ${open.length ? 't-rose' : 't-green'}">${open.length}</span><span class="spacer"></span><span class="mono">${PCRAed.amt(money(due))}</span></div>
          ${open.length ? `<div class="ra-tr-list">${open.map(x => rowHtml(kind, x, line)).join('')}</div>` : `<small class="muted ra-tr-none">Nothing unpaid.</small>`}</div>
        ${open.length && (can2 || (kind === 'fines' && fnCan)) ? `<div class="ra-tr-bar"><label class="ra-chk"><input type="checkbox" data-trall="${kind}">Select all not paid</label><span class="spacer"></span>${kind === 'fines' && fnCan ? `<button class="btn btn-xs btn-primary" data-a="finedirect" title="The customer paid the fine himself, for example to Dubai Police or RTA. No PRS receipt is made.">${icon('check')}Mark as Paid by Customer to Relevant Department</button>` : ''}${can2 ? `<button class="btn btn-xs" data-a="trtake" data-kind="${kind}" title="Wrong customer — e.g. the vehicle exchange was entered late. It goes back to Review in ${WORD[kind][2]}, where you assign it to the right rental.">${icon('out')}Take off this rental</button>` : ''}</div>` : ''}
        ${done.length ? `<details class="ra-tr-grp ra-tr-paid"><summary class="ra-tr-gh"><b>Paid</b><span class="chip sm t-green">${done.length}</span><span class="spacer"></span><span class="mono">${PCRAed.amt(money(paidSum))}</span><span class="ra-tr-caret"></span></summary>
          <div class="ra-tr-list">${done.map(x => rowHtml(kind, x, line)).join('')}</div></details>` : ''}`;
    };
    const tolls = (a.salik || []).filter(x => !isPk(x) && !isDb(x)), parks = (a.salik || []).filter(isPk), darbs = (a.salik || []).filter(isDb);
    const dl = kind => (kind === 'salik' ? tolls : kind === 'parking' ? parks : kind === 'darb' ? darbs : (a.fines || [])).length ? `<div class="dd" data-dd><button class="btn btn-xs" type="button" data-a="trdl">${icon('download')}Download PDF ▾</button><div class="dd-menu">
        <button type="button" data-trpdf="${kind}" data-f="all">All ${WORD[kind][3]} (paid and unpaid)</button><button type="button" data-trpdf="${kind}" data-f="paid">Paid only</button><button type="button" data-trpdf="${kind}" data-f="unpaid">Unpaid only</button></div></div>` : '';
    // v94: one PDF of everything (Salik, parking, DARB, fines) — all, paid or unpaid
    const allDl = (a.salik || []).length || (a.fines || []).length ? `<div class="dd" data-dd><button class="btn btn-xs btn-primary" type="button" data-a="trdl">${icon('download')}Download all (one PDF) ▾</button><div class="dd-menu">
        <button type="button" data-trpdf="all" data-f="all">All — paid and unpaid</button><button type="button" data-trpdf="all" data-f="paid">Paid only</button><button type="button" data-trpdf="all" data-f="unpaid">Unpaid only</button></div></div>` : '';
    return `<div class="ra-trtop">${can2 ? `<span class="muted">New rental or changed dates? Everything already in the portal for this car and period comes here by itself.</span><button class="btn btn-xs" data-a="trsync">${icon('refresh')}Match Salik / fines now</button>` : '<span class="muted">Salik trips, parking, DARB trips and traffic fines of this rental.</span>'}<span class="spacer"></span>${allDl}</div><div class="panel"><h4>${icon('tag')}Salik toll trips<span class="spacer"></span>${dl('salik')}<a class="btn btn-xs" href="../traffic/#/salik" target="_blank" rel="noopener">Salik Trips ↗</a></h4>${list('salik', tolls, x => `<span class="mono">${dmyhm(x.at)}</span> · ${esc(x.gate || '')}`)}</div>
      <div class="panel"><h4>${icon('car')}Parking<span class="spacer"></span>${dl('parking')}</h4>${list('parking', parks, x => `<span class="mono">${dmyhm(x.at)}</span> · ${esc(x.gate || '')}<small class="muted" style="display:block">${esc(x.ref || '')}</small>`)}</div>
      ${darbs.length ? `<div class="panel"><h4>${icon('tag')}DARB toll trips (Abu Dhabi)<span class="spacer"></span>${dl('darb')}<a class="btn btn-xs" href="../traffic/#/salik" target="_blank" rel="noopener">Salik Trips ↗</a></h4>${list('darb', darbs, x => `<span class="mono">${dmyhm(x.at)}</span> · ${esc(x.gate || '')}<small class="muted" style="display:block">${esc(String(x.ref || '').replace(/^DARB-/, ''))}</small>`)}</div>` : ''}
      <div class="panel"><h4>${icon('alert')}Traffic fines<span class="spacer"></span>${dl('fines')}<a class="btn btn-xs" href="../traffic/#/fines" target="_blank" rel="noopener">Traffic Fines ↗</a></h4>${list('fines', a.fines || [], x => `<b class="mono">${esc(x.ref)}</b> · <span class="mono">${dmyhm(x.at)}</span><small class="muted" style="display:block">${esc(x.source || '')}${x.offense ? ' · ' + esc(x.offense) : ''}</small>`)}</div>
      <p class="muted ra-note">Every Salik / fines upload and every Run from the Salik website puts each trip, parking and fine on the rental of that car at that moment and bills it to this account automatically (one Salik / fine invoice per upload). A trip on the old car before a vehicle exchange counts too. Wrong one? Tick it and use “Take off this rental”: it goes back to Review in Salik Trips / Traffic Fines, to be assigned to the right rental.</p>`;
  }
  return `<div class="panel"><h4>${icon('doc')}Agreement versions</h4>${(a.versions || []).slice().reverse().map(v => `<div class="mini-item"><div class="grow"><b>Version ${v.version}</b> · ${esc(v.reason)}<small class="muted" style="display:block">${when(v.at)} · ${esc(v.username || '')}</small></div><button class="btn btn-xs" data-ver="${v.version}">${icon('print')}PDF</button></div>`).join('')}</div>
    <div class="panel"><h4>${icon('history')}Activity</h4>${timeline(a.events)}</div>`;
}

/* ---------- payment ---------- */
async function payment(a, ren) {
  const invs = (a.invoices || []).filter(i => i.status === 'issued');
  const paidOf = inv => (a.payments || []).filter(p => p.invoice_id === inv.id && p.status === 'posted').reduce((s, p) => s + Number(p.amount), 0);
  const opts = [...(ren ? [[`ren:${ren.id}`, `Renewal to ${dmyhm(ren.to_at)} — AED ${money(ren.total - (a.payments || []).filter(p => p.renewal_id === ren.id && p.status === 'posted').reduce((s, p) => s + Number(p.amount), 0))} due (activates it)`]] : []),
    ...invs.filter(i => !i.renewal_id && Number(i.total) - paidOf(i) > 0.005).map(i => [`inv:${i.id}`, `${i.invoice_no} (${i.kind}) — AED ${money(Number(i.total) - paidOf(i))} due`]),
    ['rent', 'Payment on account (no specific invoice)'], ['deposit', 'Security deposit received'], ['deposit_refund', 'Security deposit refunded']];
  const bal = Number(a.invoiced) - Number(a.paid);
  const v = await payDialog(`Post payment · ${a.agreement_no}`, opts, bal);
  if (!v) return;
  const [kind, idv] = v.for.split(':');
  const data = Object.assign({}, v, { idem_key: uid(), kind: ['deposit', 'deposit_refund'].includes(kind) ? kind : 'rent' }); delete data.for;
  if (kind === 'ren') data.renewal_id = Number(idv);
  if (kind === 'inv') data.invoice_id = Number(idv);
  const r = await API.call('ra_pay', { p_kind: 'agreement', p_id: a.id, p_data: data });
  Toast.ok(r.duplicate ? 'This payment was already posted' : `Payment posted · receipt ${r.payment.receipt_no}`, r.activated ? `The renewal is active — the agreement now closes ${dmyhm(r.agreement.close_at)}.` : '');
  reopen(a.id, r.activated ? 'overview' : 'money');
}

/* ---------- v117: a fine the customer paid straight to the department (Dubai Police, RTA …) ----------
   Its own settlement record (tr.fine_settlements): the fine and its invoice stay, the balance goes down, no PRS receipt is made. */
const EXT_LABEL = 'Paid by Customer to Relevant Department', AUTHORITIES = ['Dubai Police', 'RTA', 'Abu Dhabi Police', 'Sharjah Police', 'Ajman Police', 'Salik', 'Dubai Municipality'];
const FineDirect = {
  msg: e => (/ra_fine_direct|schema cache/i.test(e.message) ? 'Run migrations/SQL_082.sql in Supabase first.' : e.message),
  st: { review: 'In review', assigned: 'Unpaid · to invoice', invoiced: 'Unpaid · invoiced', emailed: 'Unpaid · invoice e-mailed', paid: 'Paid', waived: 'Waived', cancelled: 'Cancelled' },
  sum(f, a, r) {
    const due = f.ext_paid ? 0 : ['paid', 'waived', 'cancelled'].includes(f.status) ? 0 : Math.max(r2(f.total - f.paid), 0);
    return `<dl class="kv"><dt>Customer</dt><dd>${esc(r.customer || '')}</dd><dt>Vehicle</dt><dd>${esc(r.vehicle || '')}</dd><dt>Registration</dt><dd><span class="ra-plate">${esc(f.plate)}</span></dd><dt>Fine no.</dt><dd class="mono">${esc(f.ticket_no)}</dd><dt>Date of the fine</dt><dd>${dmyhm(f.fine_at)}</dd><dt>Description</dt><dd>${esc(f.offense || '—')}${f.source ? ` · ${esc(f.source)}` : ''}</dd>
      <dt>Amount</dt><dd><b>${PCRAed.amt(money(f.total))}</b> <small class="muted">fine AED ${money(Number(f.fine_amount) + Number(f.rta_fee))} · admin fee and VAT AED ${money(Number(f.admin_fee) + Number(f.vat))}</small></dd>${Number(f.paid) ? `<dt>Paid through PRS</dt><dd>${PCRAed.amt(money(f.paid))}</dd>` : ''}<dt>Payment status</dt><dd>${f.ext_paid ? `<span class="chip sm t-teal">${EXT_LABEL}</span>` : esc(FineDirect.st[f.status] || f.status)}</dd><dt>Outstanding</dt><dd><b class="${due > 0.005 ? 'ra-due' : 'ra-okc'}">${PCRAed.amt(money(due))}</b></dd>
      <dt>Contract</dt><dd>${esc(r.agreement_no || a.agreement_no)}${r.status === 'closed' ? ' · closed' : ''}</dd><dt>Invoice</dt><dd>${esc(f.invoice_no || 'not invoiced')}</dd></dl>`;
  },
  form(v = {}) {
    return `<div class="ra-grid2"><label class="field"><span>Paid on</span><input class="input" type="date" name="paid_on" max="${today()}" value="${esc(v.paid_on || '')}"></label><label class="field"><span>Paid to (department)</span><input class="input" name="authority" list="fdAuth" value="${esc(v.authority || '')}" placeholder="Dubai Police, RTA…"></label></div><datalist id="fdAuth">${AUTHORITIES.map(x => `<option value="${x}">`).join('')}</datalist>
      <label class="field"><span>Notes</span><textarea class="input" name="notes" rows="2" placeholder="E.g. the customer showed the receipt on his phone">${esc(v.notes || '')}</textarea></label>`;
  },
  proof: `<label class="field"><span>Proof of payment (optional)</span><input class="input" type="file" data-proof accept="image/*,application/pdf"></label><small class="muted" data-pmsg>Photo or PDF of the receipt. It is kept with the files of this rental; only users with the right “Fines paid by the customer · view” can open it.</small>`,
  async upload(a, dr) {
    const f = $('[data-proof]', dr).files[0]; if (!f) return null; if (f.size > 25 * 1048576) throw new Error('The file is larger than 25 MB.');
    $('[data-pmsg]', dr).textContent = `Preparing ${f.name}…`; const p = await prepareFile(f);
    const t = await API.call('ra_att_add', { p_kind: 'agreement', p_id: a.id, p_data: { category: 'fine', name: p.name, mime: p.mime, orig_size: p.orig_size, thumb: p.thumb, gz: p.gz, data: b64of(p.data), remarks: 'Proof: fine paid by the customer to the department' } });
    Files.sweep({ force: true }); return t.id;
  },
  async mark(a, ids) {
    let L; Panel.loading('alert');
    try { L = await Promise.all(ids.map(i => API.call('ra_fine_direct_get', { p_fine: i }))); } catch (e) { Toast.err('Could not open', this.msg(e)); return reopen(a.id, 'fines'); }
    const bad = L.filter(x => x.fine.ext_paid || ['paid', 'waived', 'cancelled'].includes(x.fine.status)); if (bad.length) { Toast.warn('Already settled', bad.map(x => x.fine.ticket_no).join(', ')); return reopen(a.id, 'fines'); }
    const one = L.length === 1, tot = r2(L.reduce((t, x) => t + x.fine.total - x.fine.paid, 0));
    const dr = Panel.open(Panel.head(`Mark as ${EXT_LABEL}`, `${esc(a.agreement_no)} · ${esc((a.customer || {}).name || '')} · ${L.length} fine${one ? '' : 's'}`, `<span class="chip t-teal"><span>${PCRAed.amt(money(tot))} outstanding</span></span>`, 'alert') + `<div class="dr-body ra-form">
      ${one ? `<div class="panel"><h4>${icon('alert')}The fine</h4>${this.sum(L[0].fine, a, L[0].rental)}</div>` : ''}
      <div class="panel"><h4>${icon('receipt')}What the customer paid</h4><div class="rx-tbl"><table class="tbl"><thead><tr><th>Fine</th><th class="right">Charged</th><th class="right">Outstanding</th><th>Amount paid (${PCRAed.SYM})</th><th>Receipt / reference no.</th></tr></thead><tbody>${L.map(x => `<tr data-f="${x.fine.id}"><td><b class="mono">${esc(x.fine.ticket_no)}</b><small class="muted" style="display:block">${dmyhm(x.fine.fine_at)} · ${esc(x.fine.plate)}</small></td><td class="right mono">AED ${money(x.fine.total)}</td><td class="right mono">AED ${money(x.fine.total - x.fine.paid)}</td><td><input class="input input-sm mono" type="number" min="0.01" step="0.01" data-amt value="${(x.fine.total - x.fine.paid).toFixed(2)}" aria-label="Amount paid"></td><td><input class="input input-sm" data-ref aria-label="Receipt number"></td></tr>`).join('')}</tbody></table></div>
        <div class="fd-form">${this.form({ authority: one ? L[0].fine.source : "" })}${this.proof}</div></div>
      <div class="notice amber">${icon('info')}<span>This is <b>not</b> a payment to PRS: no receipt, no cash, card or bank entry and nothing in the Collection Center. The fine and its invoice stay on the account; the <b>whole fine</b> (with its admin fee) leaves the outstanding balance, also when the department gave a discount.</span></div>
      <label class="ra-chk"><input type="checkbox" data-sure>I checked that the customer paid ${one ? 'this fine' : 'these fines'} directly to the department.</label></div>`,
      `<button class="btn" data-back>Back</button><span class="spacer"></span><button class="btn btn-primary" data-ok disabled>${icon('check')}Confirm</button>`, true);
    $('[data-back]', dr).onclick = () => reopen(a.id, 'fines'); $('[data-sure]', dr).onchange = e => { $('[data-ok]', dr).disabled = !e.target.checked; };
    $('[data-ok]', dr).onclick = async () => {
      const b = $('[data-ok]', dr); b.disabled = true; b.innerHTML = PCRAed.mark(`${icon('refresh')}Saving…`);
      try {
        const att = await this.upload(a, dr), v = n => $(`[name="${n}"]`, dr).value.trim();
        const r = await API.call('ra_fine_direct_mark', { p_agreement: a.id, p_fines: $$('[data-f]', dr).map(t => ({ id: +t.dataset.f, amount: $('[data-amt]', t).value, reference: $('[data-ref]', t).value.trim() })), p_data: { paid_on: v('paid_on') || null, authority: v('authority'), notes: v('notes'), attachment_id: att } });
        Toast.ok(EXT_LABEL, `${r.n} fine${r.n === 1 ? '' : 's'} · AED ${money(r.total)} taken off the balance · no PRS receipt`); return reopen(a.id, 'fines');
      } catch (e) { Toast.err('Not saved', this.msg(e)); b.disabled = false; b.innerHTML = PCRAed.mark(`${icon('check')}Confirm`); }
    };
  },
  async detail(a, id, tab = 'fine') {
    let x; Panel.loading('alert');
    try { x = await API.call('ra_fine_direct_get', { p_fine: id }); } catch (e) { Toast.err('Could not open', this.msg(e)); return reopen(a.id, 'fines'); }
    const f = x.fine, e = x.ext, c = x.can, W = { mark: `Marked “${EXT_LABEL}”`, edit: 'Details changed', revert: `“${EXT_LABEL}” reverted` };
    const back = () => reopen(a.id, 'fines'), canMark = !e && c.add && a.status !== 'cancelled' && !['paid', 'waived', 'cancelled'].includes(f.status) && f.category !== 'nonpayable';
    const dr = Panel.open(Panel.head(`Fine ${esc(f.ticket_no)}`, `${esc(a.agreement_no)} · ${esc((a.customer || {}).name || '')}`, e ? `<span class="chip t-teal">${EXT_LABEL}</span>` : '', 'alert') + `<div class="dr-tabs"><button data-fd="fine" class="${tab === 'fine' ? 'on' : ''}">Fine</button>${x.history.length ? `<button data-fd="hist" class="${tab === 'hist' ? 'on' : ''}">History<i>${x.history.length}</i></button>` : ''}</div><div class="dr-body ra-form"><div data-fp="fine" ${tab === 'fine' ? '' : 'hidden'}>
      <div class="panel"><h4>${icon('alert')}The fine</h4>${this.sum(f, a, x.rental)}</div>
      ${e ? `<div class="panel" data-ext><h4>${icon('check')}Paid to the department</h4><dl class="kv"><dt>Original fine</dt><dd>${PCRAed.amt(money(e.fine_total))}</dd>${Number(e.prs_paid) ? `<dt>Paid through PRS before</dt><dd>${PCRAed.amt(money(e.prs_paid))}</dd>` : ''}<dt>Paid directly</dt><dd><b>${PCRAed.amt(money(e.amount))}</b></dd><dt>Outstanding</dt><dd><b class="ra-okc">${PCRAed.amt('0.00')}</b></dd><dt>Paid on</dt><dd>${e.paid_on ? dmy(e.paid_on) : '—'}</dd><dt>Department</dt><dd>${esc(e.authority || '—')}</dd>${c.view ? `<dt>Receipt no.</dt><dd class="mono">${esc(e.reference || '—')}</dd><dt>Notes</dt><dd>${esc(e.notes || '—')}</dd><dt>Proof</dt><dd>${e.attachment_id ? `<button class="btn btn-xs" data-view>${icon('eye')}Open the proof</button>` : 'none'}${c.add ? ` <label class="btn btn-xs">${icon('upload')}${e.attachment_id ? 'Replace' : 'Add'}<input type="file" data-proof hidden accept="image/*,application/pdf"></label><small class="muted" data-pmsg></small>` : ''}</dd>` : ''}<dt>Marked by</dt><dd>${esc(e.by || '')} · ${when(e.at)}</dd></dl>
        ${e.changed ? `<div class="notice amber">${icon('info')}<span>The fine was ${PCRAed.amt(money(e.fine_total))} when it was marked and is ${PCRAed.amt(money(f.total))} now. Check whether the customer paid the new amount.</span></div>` : ''}</div>` : ''}</div>
      <div data-fp="hist" ${tab === 'hist' ? '' : 'hidden'}><div class="panel"><h4>${icon('history')}History</h4>${x.history.map(h => { const n = h.new_data || {}, o = h.old_data || {}; const ch = h.action === 'edit' ? ['amount', 'paid_on', 'authority', 'reference', 'notes'].filter(k => String(o[k] ?? '') !== String(n[k] ?? '')).map(k => `${k.replace('_', ' ')}: ${esc(o[k] ?? '—')} → ${esc(n[k] ?? '—')}`).join(' · ') : `status ${esc(this.st[o.status] || o.status || '')} → ${esc(this.st[n.status] || n.status || '')} · outstanding ${money(o.outstanding)} → ${money(n.outstanding)}${h.action === 'mark' ? ` · paid directly ${money(n.amount)}` : ''}`; return `<div class="mini-item"><div class="grow"><b>${W[h.action] || esc(h.action)}</b><small class="muted" style="display:block">${ch}${h.reason ? `<br>Reason: ${esc(h.reason)}` : ''}</small><small class="muted" style="display:block">${esc(h.username || '')} · ${when(h.at)}</small></div></div>`; }).join('')}</div></div></div>`,
      `<button class="btn" data-back>Back</button><span class="spacer"></span>${e && c.delete ? `<button class="btn" data-revert>${icon('refresh')}Revert Paid by Customer Status</button>` : ''}${e && c.edit ? `<button class="btn btn-primary" data-edit>${icon('edit')}Edit details</button>` : ''}${canMark ? `<button class="btn btn-primary" data-mark>${icon('check')}Mark as ${EXT_LABEL}</button>` : ''}`);
    $('[data-back]', dr).onclick = back;
    $$('[data-fd]', dr).forEach(b => { b.onclick = () => { $$('[data-fd]', dr).forEach(y => y.classList.toggle('on', y === b)); $$('[data-fp]', dr).forEach(y => { y.hidden = y.dataset.fp !== b.dataset.fd; }); }; });
    const on = (s, fn) => { const b = $(s, dr); if (b) b.onclick = () => Promise.resolve(fn(b)).catch(er => Toast.err('Not saved', this.msg(er))); };
    on('[data-mark]', () => this.mark(a, [id]));
    on('[data-view]', () => FileView.open({ key: 'att' + e.attachment_id, title: `Proof · fine ${f.ticket_no}`, name: 'proof', load: async () => { const r = await fileBlob(e.attachment_id); return r.blob; } }));
    const pf = $('[data-proof]', dr); if (pf) pf.onchange = async () => { try { const att = await this.upload(a, dr); if (att) { await API.call('ra_fine_direct_edit', { p_id: e.id, p_data: { attachment_id: att } }); Toast.ok('Proof added'); this.detail(a, id); } } catch (er) { Toast.err('Not saved', this.msg(er)); } };
    on('[data-revert]', async () => {
      const v = await ask('Revert Paid by Customer Status', `<p class="muted" style="margin:0 0 8px">Fine <b>${esc(f.ticket_no)}</b> goes back to “${esc(this.st[e.prev_status] || e.prev_status)}” and <b>${PCRAed.amt(money(Math.max(f.total - f.paid, 0)))}</b> is outstanding again. The record of the direct payment stays in the history.</p><label class="field"><span>Reason *</span><input class="input" name="reason" placeholder="E.g. wrong fine, the payment was not found"></label>`, 'Revert');
      if (!v) return; if (!v.reason.trim()) return Toast.err('Write the reason.'); await API.call('ra_fine_direct_revert', { p_id: e.id, p_reason: v.reason.trim() }); Toast.ok('Status reverted', 'The fine is outstanding again.'); return this.detail(a, id, 'hist'); });
    on('[data-edit]', async () => {
      const v = await ask('Edit the payment details', `<div class="ra-grid2"><label class="field"><span>Amount paid directly (${PCRAed.SYM})</span><input class="input mono" type="number" step="0.01" min="0.01" name="amount" value="${esc(e.amount)}"></label><label class="field"><span>Receipt / reference no.</span><input class="input" name="reference" value="${esc(e.reference || '')}"></label></div>${this.form(e)}`, 'Save');
      if (!v) return; await API.call('ra_fine_direct_edit', { p_id: e.id, p_data: v }); Toast.ok('Details saved'); return this.detail(a, id); });
  }
};

/* ---------- renewal / extension ---------- */
async function renewForm(a) {
  const rateOk = S.can.rates;
  const def = a.category === 'monthly' ? addDays(a.close_at, 30) : addDays(a.close_at, 1);
  const dr = Panel.open(Panel.head(`Extend / renew ${esc(a.agreement_no)}`, `Current closing ${dmyhm(a.close_at)} · AED ${money(a.rate)} per ${a.rate_basis}`, '', 'refresh') + `<div class="dr-body ra-form">
    <div class="panel"><div class="ra-grid3"><label class="field"><span>New closing date</span><input class="input" type="date" name="to_date" value="${String(def).slice(0, 10)}"><small>Closes at ${hm12(a.close_at)}, the same time as now</small></label>
      <label class="field"><span>Rate per</span><select class="select" name="rate_basis">${['day', 'week', 'month'].map(b => `<option value="${b}" ${a.rate_basis === b ? 'selected' : ''}>${b}</option>`).join('')}</select></label>
      <label class="field"><span>Agreed rate (${PCRAed.SYM}, excl. VAT)</span><input class="input" type="number" step="0.01" name="rate" value="${a.rate}" ${rateOk ? '' : 'readonly'}><small>${rateOk ? 'A new rate applies from the renewal date.' : 'Only authorised users can change the rate.'}</small></label></div>
      <div class="ra-quick">${[[1, '+1 day'], [7, '+1 week'], [30, '+1 month (30 days)']].map(([n, l]) => `<button type="button" class="btn btn-xs" data-plus="${n}">${l}</button>`).join('')}</div></div>
    <div class="panel"><h4>${icon('plus')}Charged again with the renewal</h4><div id="rnEx"><small class="muted">Checking the period before…</small></div>
      <small class="muted">CDW (full insurance), child seat, deposit waiver and additional driver charged in the period before. Untick what the customer no longer takes.</small></div>
    <div class="panel" id="rnSum"></div>
    <p class="muted ra-renhow"><b>Create &amp; confirm</b>: the new period starts now and the invoice stays outstanding until it is paid. <b>Wait for payment</b>: the period starts when its payment is posted (or when you confirm it later).</p></div>`,
    `<span class="spacer"></span><button class="btn" data-close>Cancel</button><button class="btn" id="rnWait">Wait for payment</button><button class="btn btn-primary" id="rnOk">${icon('check')}Create &amp; confirm</button>`);
  const nm = n => dr.querySelector(`[name="${n}"]`);
  let EX = [];
  // v82: only the date is chosen; the time stays the rental's closing time (a car exchange never changes it)
  const toAt = () => /^\d{4}-\d\d-\d\d$/.test(nm('to_date').value || '') ? nm('to_date').value + 'T' + String(a.close_at).slice(11, 16) : '';
  const exOn = () => EX.filter(x => x.on && Number(x.amount));
  API.call('ra_renewal_extras', { p_id: a.id }).then(list => { EX = (list || []).map(x => Object.assign({}, x, { on: true, amount: Number(x.amount) })); cover();
    const box = $('#rnEx', dr); if (!box) return;
    box.innerHTML = PCRAed.mark(EX.length ? EX.map((x, i) => `<div class="fz-x rn-x"><label class="ra-chk"><input type="checkbox" data-rnx="${i}" checked>${esc(x.label)}</label><input class="input input-sm mono" type="number" step="0.01" data-rna="${i}" value="${x.amount}"><small class="muted">${x.vat === false ? 'no VAT' : '+ VAT'}</small>${x.cover ? `<small class="muted rn-cv" data-rnc="${i}"></small>` : ''}</div>`).join('') : '<small class="muted">Nothing — rent only.</small>');
    sum(); }).catch(() => { const box = $('#rnEx', dr); if (box) box.innerHTML = '<small class="muted">Not available (run SQL_052) — rent only.</small>'; });
  // v138: Full Insurance is paid for 30 days at a time; inside the paid time an extension costs nothing more, beyond it the next price is added
  const cover = () => { const to = toAt(); EX.forEach((x, i) => { if (!x.cover || x.own) return; const n = to ? Math.max(0, Math.ceil((hoursBetween(x.cover.until, to) - 2) / (24 * x.cover.days))) : 0; x.amount = n * Number(x.cover.unit); const el = $(`[data-rna="${i}"]`, dr), t = $(`[data-rnc="${i}"]`, dr); if (el && document.activeElement !== el) el.value = x.amount; x.detail = n ? `Next ${n * x.cover.days} days, until ${dmyhm(addDays(x.cover.until, n * x.cover.days))}` : `Covered until ${dmyhm(x.cover.until)}`; if (t) t.textContent = n ? `Paid until ${dmyhm(x.cover.until)}. Added for the next ${n * x.cover.days} days.` : `Already paid until ${dmyhm(x.cover.until)}. Nothing more to pay.`; }); };
  const sum = () => {
    cover(); const to = toAt(), ok = to && parseTs(to) > parseTs(a.close_at);
    const c = ok ? calc(a.close_at, to, nm('rate_basis').value, Number(nm('rate').value)) : null;
    const exN = exOn().reduce((t, x) => t + Number(x.amount), 0), exV = exOn().reduce((t, x) => t + (x.vat === false ? 0 : vat(x.amount)), 0);
    $('#rnSum', dr).innerHTML = PCRAed.mark(ok ? `<div class="money-grid ra-money"><div class="money"><small>New period</small><b>${c.days} day(s)</b></div><div class="money"><small>Rent${exN ? ' + extras' : ''}</small><b>AED ${money(c.rent + exN)}</b></div><div class="money"><small>VAT 5%</small><b>${PCRAed.amt(money(vat(c.rent) + exV))}</b></div><div class="money ok"><small>Total</small><b>${PCRAed.amt(money(c.rent + exN + vat(c.rent) + exV))}</b></div></div>
      <small class="muted">${hoursBetween(a.close_at, to) >= 720 ? 'Renewal (30 days or more)' : 'Extension (under 30 days)'} · whole agreement after renewal: ${D().daysOf(a.open_at, to)} days, ${hoursBetween(a.open_at, to) >= 720 ? 'monthly' : 'short-term'}</small>` : '<div class="ra-err">The new closing must be after the current closing.</div>');
  };
  dr.oninput = e => { const t = e.target; if (t.dataset.rna != null) { EX[+t.dataset.rna].amount = Number(t.value || 0); EX[+t.dataset.rna].own = true; } sum(); };
  dr.onchange = e => { const t = e.target; if (t.dataset.rnx != null) EX[+t.dataset.rnx].on = t.checked; sum(); };
  dr.onclick = async e => {
    const p = e.target.closest('[data-plus]'); if (p) { nm('to_date').value = String(addDays(a.close_at, Number(p.dataset.plus))).slice(0, 10); if (Number(p.dataset.plus) === 30 && a.rate_basis !== 'month' && !rateOk) { /* keep the basis */ } sum(); return; }
    const btn = e.target.closest('#rnOk,#rnWait'); if (!btn) return;
    const confirmNow = btn.id === 'rnOk';
    try {
      $$('#rnOk,#rnWait', dr).forEach(b => { b.disabled = true; });
      const r = await API.call('ra_renewal_create', { p_id: a.id, p_data: { to_at: toAt(), rate_basis: nm('rate_basis').value, rate: Number(nm('rate').value),
        extras: exOn().map(x => ({ label: x.label, amount: Number(x.amount), vat: x.vat !== false, detail: x.detail || '', carry: x.carry })) } });
      if (confirmNow) { await API.call('ra_renewal_confirm', { p_renewal: r.id }); Toast.ok(`${r.kind === 'renewal' ? 'Renewal' : 'Extension'} confirmed · until ${dmyhm(r.to_at)}`, `Invoice ${r.invoice.invoice_no} · AED ${money(r.total)} outstanding until paid`); }
      else Toast.ok(`${r.kind === 'renewal' ? 'Renewal' : 'Extension'} created · invoice ${r.invoice.invoice_no}`, 'E-mail it to the customer; it activates when the payment is posted (or confirm it).');
      await reopen(a.id, 'renewals');
    } catch (err) { $$('#rnOk,#rnWait', dr).forEach(b => { b.disabled = false; }); Toast.err(err.message); }
  };
  sum();
}
async function prepareRenewals(sel) {
  const todo = sel.filter(a => a.status === 'open' && !a.pending_renewal);
  if (!todo.length) return Toast.warn('The selected agreements already have a renewal waiting for payment.');
  if (!(await Modal.confirm(`Prepare ${todo.length} renewal${todo.length === 1 ? '' : 's'}?`, 'Each gets a renewal of 30 days from its current closing, at its current agreed rate, with its renewal invoice. Nothing becomes active until it is paid.', 'Prepare'))) return;
  let n = 0;
  for (const a of todo) { try { await API.call('ra_renewal_create', { p_id: a.id, p_data: { to_at: addDays(a.close_at, 30) } }); n += 1; } catch (e) { Toast.err(`${a.agreement_no}: ${e.message}`); } }
  if (S.view === 'renewalsBoard') await renderRenewals($('#view-renewals')); else { await loadAgr(); renderAgr($('#view-agreements')); }
  Toast.ok(`${n} renewal${n === 1 ? '' : 's'} prepared`, S.view === 'renewalsBoard' ? 'Next: payment links (batch file), then Send billing.' : 'Now select them and use “E-mail renewals”.');
}
async function mailRenewals(sel) {
  const list = sel.filter(a => a.pending_renewal);
  if (!list.length) return Toast.warn('Prepare the renewals first.');
  let cands = []; try { cands = await API.call('ra_link_candidates', {}); } catch (e) { /* no payment permission */ }
  const noLink = list.filter(a => { const c = cands.find(x => x.id === a.id); return !(c && (c.links || []).some(l => l.status === 'ready' && l.link_url)); });
  if (noLink.length && !(await Modal.confirm(`${noLink.length} of ${list.length} without a payment link`, `${noLink.map(a => a.agreement_no).slice(0, 8).join(', ')}${noLink.length > 8 ? ' …' : ''} — their payment page will offer card update and bank transfer, but no direct card payment. Download the payment-link batch file first (Payment links), or send anyway?`, 'Send anyway'))) return;
  const att = await billingAttachDialog(list.length);
  if (!att) return;
  let ok = 0;
  for (const row of list) { try { const a = await API.call('ra_get', { p_kind: 'agreement', p_id: row.id }); if (await mailRenewal(a, a.pending_renewal, true, att)) ok += 1; await new Promise(r => setTimeout(r, 400)); } catch (e) { Toast.err(`${row.agreement_no}: ${e.message}`); } }
  if (S.view === 'renewalsBoard') await renderRenewals($('#view-renewals')); else { await loadAgr(); renderAgr($('#view-agreements')); }
  Toast.ok(`${ok} e-mail${ok === 1 ? '' : 's'} prepared`, 'Check each one and press Send.');
}
// which documents go with the billing e-mail (the choice is remembered on this computer)
const BILL_ATT = [['summary', 'Billing summary', 'one line per invoice; Salik trips and traffic fines as one line each (from – to, amount, admin fee, VAT)', true, true],
  ['renewal', 'Renewal tax invoice', 'the invoice of the new period', true], ['invoices', 'Other open tax invoices', 'each open rental invoice (delivery, damage, cleaning…) as its own PDF', false],
  ['salik', 'Salik trips & parking reports', 'every trip / parking with date, time, gate or location, admin fee and VAT — when there are any', true], ['fines', 'Traffic fine tickets', 'each fine ticket with the charge — when there are fines', true],
  ['statement', 'Statement of account', 'the full ledger of the rental', false], ['agreement', 'Rental agreement (renewal)', 'the agreement with the new period', true]];
function billingAttachDialog(n) {
  let saved = {}; try { saved = JSON.parse(localStorage.getItem('ra_bill_att') || '{}'); } catch (e) { /* */ }
  return new Promise(resolve => {
    let done = false;
    Modal.open({ title: n > 1 ? `Send billing to ${n} customers` : 'Send billing', sub: 'Each customer gets their own e-mail with one Pay button (secure payment page) — choose what is attached', size: 'narrow',
      body: `<div class="ra-attlist">${BILL_ATT.map(([k, l, d, def, fixed]) => `<label class="ra-att"><input type="checkbox" data-att="${k}" ${fixed ? 'checked disabled' : (saved[k] ?? def) ? 'checked' : ''}><span><b>${l}</b><small>${d}</small></span></label>`).join('')}</div>
        <small class="muted">Each e-mail opens in Outlook (or downloads as .eml) — check it and press Send. The Salik trips and fines in it are then marked “e-mailed”.</small>`,
      foot: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="baOk">${icon('mail')}${n > 1 ? `Prepare ${n} e-mails` : 'Prepare e-mail'}</button>`,
      onOpen: m => { $('#baOk', m).onclick = () => { const att = { summary: true }; $$('[data-att]', m).forEach(c => { att[c.dataset.att] = c.checked; });
        try { localStorage.setItem('ra_bill_att', JSON.stringify(att)); } catch (e) { /* */ } done = true; Modal.close(); resolve(att); }; } });
    const wrap = $('#modalWrap'); const obs = new MutationObserver(() => { if (wrap.hidden) { obs.disconnect(); if (!done) resolve(null); } }); obs.observe(wrap, { attributes: true, attributeFilter: ['hidden'] });
  });
}
async function mailRenewal(a, ren, quiet, att) {
  if (!ren) return false;
  if (!att) { att = await billingAttachDialog(1); if (!att) return false; }
  const s = settings(), J = await pdfLib(), lg = await logo(), ar = await arabicFont(), acc = await accountOf(a, 'agreement');
  const inv = (a.invoices || []).find(i => i.id === ren.invoice_id);
  const to = a.customer.email || (a.company && a.company.email) || '';
  const L = ledgerOf(a, 'agreement'), bal = Math.max(L.balance, 0);
  let pg = null; try { pg = await payPageUrl(a, ren.id); } catch (e) { Toast.warn('No payment page link', e.message); }
  const ln = pg ? { link_url: pg.url } : null;
  const others = dueRows(L, acc).filter(r => !(inv && r[0].startsWith(esc(inv.invoice_no))));
  if (global.PCRMailSig && !(await PCRMailSig.ensure())) return false;
  const m = D().renewalEmail(a, ren, inv, s, { sign: global.PCRMailSig ? PCRMailSig.sign() : null, totalDue: bal > 0.005 ? bal : ren.total, pay: pg ? payCta(pg, money(bal > 0.005 ? bal : ren.total)) : null,
    cards: others.length ? [{ title: 'Other open charges on this rental', rows: others, total: ['Total due incl. renewal', 'AED ' + money(bal)] }] : [] });
  const pdf = d => new Uint8Array(d.output('arraybuffer')), files = [];
  const pkX = x => svcOfRef(x.txn_id) === 'parking', dbX = x => svcOfRef(x.txn_id) === 'darb';
  const hasDb = acc && (acc.salik || []).some(x => dbX(x) && !['paid', 'waived', 'cancelled'].includes(x.status));
  const hasSk = acc && (acc.salik || []).some(x => !pkX(x) && !dbX(x) && !['paid', 'waived', 'cancelled'].includes(x.status)), hasPk = acc && (acc.salik || []).some(x => pkX(x) && !['paid', 'waived', 'cancelled'].includes(x.status)), hasFn = acc && (acc.fines || []).some(x => !['paid', 'waived', 'cancelled'].includes(x.status));
  files.push({ name: `${a.agreement_no} billing summary.pdf`, mime: 'application/pdf', bytes: pdf(D().billingPdf(J, a, { logo: lg, arabic: ar, ledger: L, account: acc, renewal: ren, renInv: inv, pay: ln ? { url: ln.link_url } : null })) });
  if (att.renewal && inv) files.push({ name: `${inv.invoice_no} renewal invoice.pdf`, mime: 'application/pdf', bytes: pdf(D().invoicePdf(J, inv, a, { logo: lg, arabic: ar, deposit: depOf(a) })) });
  if (att.invoices) L.invs.filter(i => i.status === 'issued' && (!inv || i.id !== inv.id) && Number(i.total) - L.paidInv(i.id) > 0.005)
    .forEach(i => files.push({ name: `${i.invoice_no} invoice.pdf`, mime: 'application/pdf', bytes: pdf(D().invoicePdf(J, i, a, { logo: lg, arabic: ar, paid: L.paidInv(i.id), deposit: depOf(a) })) }));
  if (att.salik && hasSk) files.push({ name: `${a.agreement_no} Salik trips.pdf`, mime: 'application/pdf', bytes: pdf(D().trafficPdf(J, a, { kind: 'salik', filter: 'unpaid', account: acc, logo: lg, arabic: ar })) });
  if (att.salik && hasDb) files.push({ name: `${a.agreement_no} DARB trips.pdf`, mime: 'application/pdf', bytes: pdf(D().trafficPdf(J, a, { kind: 'darb', filter: 'unpaid', account: acc, logo: lg, arabic: ar })) });
  if (att.salik && hasPk) files.push({ name: `${a.agreement_no} parking.pdf`, mime: 'application/pdf', bytes: pdf(D().trafficPdf(J, a, { kind: 'parking', filter: 'unpaid', account: acc, logo: lg, arabic: ar })) });
  if (att.fines && hasFn) files.push({ name: `${a.agreement_no} traffic fines (tickets).pdf`, mime: 'application/pdf', bytes: pdf(D().settlementPdf(J, a, { logo: lg, account: acc, only: 'fines', pay: ln ? { url: ln.link_url } : null })) });
  if (att.statement) files.push({ name: `${a.agreement_no} statement of account.pdf`, mime: 'application/pdf', bytes: pdf(D().settlementPdf(J, a, { logo: lg, ledger: L, account: acc, pay: ln ? { url: ln.link_url } : null })) });
  if (att.agreement) files.push({ name: `${a.agreement_no} rental agreement (renewal).pdf`, mime: 'application/pdf', bytes: new Uint8Array(D().agreementPdf(J, a, Object.assign(await agrOpts(a), { brand: true, logo: lg, proposed: { id: ren.id, from_at: ren.from_at, extras: ren.extras, invoice_id: ren.invoice_id, to_at: ren.to_at, rate: ren.rate, rate_basis: ren.rate_basis, total: ren.total }, officer: s.officer, arabic: ar })).doc.output('arraybuffer')) });
  const opened = await openEml({ to, subject: m.subject, html: m.html, text: m.text, name: `Renewal ${a.agreement_no} ${a.customer.name}`, customerId: a.customer_id, customer: a.customer.name }, files);
  await API.call('ra_mark_emailed', { p_id: a.id, p_renewal: ren.id, p_summary: `Renewal billing e-mail ${opened ? 'opened in Outlook' : 'downloaded'}${to ? ' for ' + to : ' (no e-mail address)'} · ${files.length} attachment(s)` });
  try { await API.call('ra_billing_mark', { p_id: a.id }); } catch (e) { /* SQL_034 not run yet */ }
  if (!quiet) { Toast.ok(opened ? 'The e-mail is open in Outlook' : 'The e-mail was downloaded (.eml)', to ? 'Check it and press Send.' : 'The customer has no e-mail — add the recipient in Outlook.'); reopen(a.id, 'renewals'); }
  return true;
}

/* ---------- payment links (same batch file as Deposit Waiver: eInvoice_Batch_Upload-MM-DD-YYYY.csv) ---------- */
const LINK_COLUMNS = ['OrderID', 'OrderName', 'OrderInfo', 'Amount', 'Currency', 'EffectiveStartDate', 'ExpiryDate', 'CardHolderName', 'CardHolderEmail', 'CardHolderMobile', 'Language', 'InvoiceType', 'Message'];
const p2 = n => String(n).padStart(2, '0');
function linkExpiry(days, time) {
  const d = new Date(); d.setDate(d.getDate() + (Number(days) || 5));
  const t = /^\d{1,2}:\d{2}(:\d{2})?$/.test(String(time || '')) ? (String(time).length <= 5 ? time + ':00' : String(time)).padStart(8, '0') : '15:00:00';
  return `${p2(d.getMonth() + 1)}-${p2(d.getDate())}-${d.getFullYear()} ${t}`;
}
const linkMobile = m => { const d = String(m || '').replace(/\D/g, ''); return d.startsWith('971') ? d.slice(3) : d; };   // UAE numbers without 971, as the provider expects
const linkOrderId = no => { const d = new Date(); return `Cno${String(no || '').replace(/^[A-Za-z]+-?/, '')}-${String(d.getFullYear()).slice(2)}${p2(d.getMonth() + 1)}${p2(d.getDate())}${p2(d.getHours())}${p2(d.getMinutes())}`; };
function linkInfo(c) {
  const p = c.parts || {}, out = [];
  if (p.renewal) out.push('renewal'); if (Number(p.invoiced) - Number(p.paid) > 0.005 && !p.renewal) out.push('rent');
  if (Number(p.salik) > 0.005) out.push('salik'); if (Number(p.fines) > 0.005) out.push('fines');
  const t = out.join(' + ') || 'outstanding balance'; return `${t.charAt(0).toUpperCase() + t.slice(1)} · ${c.agreement_no}`;
}
const csvOf = rows => { const e = v => { const t = v == null ? '' : String(v); return /[",\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; }; return [LINK_COLUMNS.join(','), ...rows.map(r => LINK_COLUMNS.map(c => e(r[c])).join(','))].join('\r\n') + '\r\n'; };
async function downloadLinkBatch(items) {
  const st = settings(), exp = linkExpiry(st.link_days || 5, st.link_time || '15:00:00');
  const rows = items.map(it => ({ OrderID: it.order_id, OrderName: st.link_order_name || 'Rental Payment', OrderInfo: it.order_info, Amount: String(r2(it.amount)), Currency: 'AED', EffectiveStartDate: '', ExpiryDate: exp,
    CardHolderName: titleName(it.name), CardHolderEmail: it.email || '', CardHolderMobile: linkMobile(it.mobile), Language: 'en', InvoiceType: 'Once', Message: it.message || st.link_message || `Payment for rental contract ${it.agreement_no}` }));
  if (items.some(it => it.reservation_id)) {   // v93: a reservation's link — recorded on the reservation (one open link per reservation)
    for (const it of items) { const l = await API.call('ra_res_link', { p_res: it.reservation_id, p_action: 'request', p_data: { order_id: it.order_id, amount: r2(it.amount), order_info: it.order_info, expiry: exp } }); it.order_id = l.order_id; }
    rows.forEach((row, i) => { row.OrderID = items[i].order_id; });
  } else await API.call('ra_link_batch', { p_items: items.map(it => ({ agreement_id: it.agreement_id, renewal_id: it.renewal_id || null, order_id: it.order_id, amount: r2(it.amount), order_info: it.order_info, expiry: exp })) });
  const d = new Date(); saveBlob(new Blob([csvOf(rows)], { type: 'text/csv;charset=utf-8' }), `eInvoice_Batch_Upload-${p2(d.getMonth() + 1)}-${p2(d.getDate())}-${d.getFullYear()}.csv`);
}
// links back from the provider: paste their file / lines — every line with an order id (Cno…) and an https link is matched
function parseLinks(text) {
  const out = []; String(text || '').split(/\r?\n/).forEach(l => { const u = /(https?:\/\/[^\s",;]+)/i.exec(l), o = /\b((?:Cno|Rso)[0-9A-Za-z-]+)/.exec(l); if (u && o) out.push({ order_id: o[1], url: u[1] }); });
  return out;
}
// sel: the ticked rentals; scope: the rentals of the list on screen (its filters / search applied). v93: the overlay and
// the batch file hold ONLY those — the ticked ones, else the list on screen. Without either (or "Show all") every
// rental with something due is listed, as before.
async function linkBatch(sel, scope) {
  sel = sel || [];
  const all = await API.call('ra_link_candidates', {});
  const base = sel.length ? sel : scope;
  const ids = base ? new Set(base.map(a => String(a.id))) : null;
  const list = ids ? all.filter(c => ids.has(String(c.id))) : all;
  const pick = new Set(sel.length ? sel.map(a => a.id) : ids ? list.map(c => c.id) : list.filter(c => c.parts && c.parts.renewal).map(c => c.id));
  const nothing = ids ? ids.size - list.length : 0;
  const scopeNote = ids ? `<div class="ra-note" data-scope>${sel.length ? `${ids.size} ticked rental${ids.size === 1 ? '' : 's'}` : `The ${ids.size} rental${ids.size === 1 ? '' : 's'} of the list on screen`}${nothing ? ` · ${nothing} with nothing due (not listed)` : ''} · <a href="#" data-showall>Show all rentals with something due</a></div>` : '';
  Modal.open({ title: 'Payment links', sub: 'Download the batch file for the payment provider · add the links they send back · the Pay button in the e-mails then opens the link', size: 'wide',
    body: `<div class="ra-form"><div class="ra-seg" style="margin-bottom:10px"><button type="button" class="on" data-tab="req">1 · Request links (batch file)</button><button type="button" data-tab="add">2 · Add the links received</button></div>
      <div data-pane="req">${scopeNote}<div class="ra-lbtab"><table class="ra-tbl"><thead><tr><th><input type="checkbox" data-all></th><th>Contract</th><th>Customer</th><th>For</th><th>Links</th><th class="r">Amount (${PCRAed.SYM})</th></tr></thead><tbody>
        ${list.map(c => `<tr><td><input type="checkbox" data-c="${c.id}" ${pick.has(c.id) ? 'checked' : ''}></td><td class="mono">${esc(c.agreement_no)}<small class="ra-sub">${esc(c.plate || '')} · ${c.status}</small></td><td>${esc(c.customer)}<small class="ra-sub">${esc(c.email || 'no e-mail')} · ${esc(c.mobile || '')}</small></td>
          <td><small>${esc(linkInfo(c).split(' · ')[0])}</small></td><td>${(c.links || []).map(l => `<span class="chip sm ${l.status === 'ready' ? 't-green' : 't-amber'}" title="${esc(l.order_id)}"><span>${l.status} AED ${money(l.amount)}</span></span>`).join(' ') || '<small class="muted">none</small>'}</td>
          <td class="r"><input class="input input-sm r" style="width:96px" data-amt="${c.id}" value="${money(c.due).replace(/,/g, '')}"></td></tr>`).join('') || '<tr><td colspan="6" class="muted">Nothing is due on open or recently closed rentals.</td></tr>'}
      </tbody></table></div><small class="muted">Same file format as Deposit Waiver (eInvoice batch upload). Expiry: ${esc(linkExpiry(settings().link_days || 5, settings().link_time || '15:00:00'))}. Upload it to the provider; they send back a link per order id.</small></div>
      <div data-pane="add" hidden><label class="field"><span>Paste the provider's file or lines (each line with the order id Cno… and the https link) — or choose the file</span><textarea class="input" rows="9" name="links" placeholder="Cno000010-2612081030,…,https://pay.example/…"></textarea></label>
        <input type="file" accept=".csv,.txt" data-file><div data-prev class="muted"></div></div></div>`,
    foot: '<button class="btn" data-close>Close</button><button class="btn btn-primary" id="lkGo">Download batch file</button>',
    onOpen: m => {
      let tab = 'req'; const go = $('#lkGo', m), ta = m.querySelector('[name="links"]');
      const prev = () => { const p = parseLinks(ta.value); $('[data-prev]', m).textContent = p.length ? `${p.length} link(s) found: ${p.slice(0, 4).map(x => x.order_id).join(', ')}${p.length > 4 ? ' …' : ''}` : 'No order id + link found yet.'; };
      $$('[data-tab]', m).forEach(b => { b.onclick = () => { tab = b.dataset.tab; $$('[data-tab]', m).forEach(y => y.classList.toggle('on', y === b)); $$('[data-pane]', m).forEach(y => { y.hidden = y.dataset.pane !== tab; }); go.textContent = tab === 'req' ? 'Download batch file' : 'Save links'; if (tab === 'add') prev(); }; });
      const allBox = $('[data-all]', m); if (allBox) allBox.onchange = () => $$('[data-c]', m).forEach(c => { c.checked = allBox.checked; });
      const sa = $('[data-showall]', m); if (sa) sa.onclick = e => { e.preventDefault(); Modal.close(); linkBatch([]).catch(err => Toast.err(err.message)); };
      ta.oninput = prev;
      $('[data-file]', m).onchange = async e => { const f = e.target.files[0]; if (f) { ta.value = await f.text(); prev(); } };
      go.onclick = async () => {
        try {
          if (tab === 'req') {
            const items = $$('[data-c]', m).filter(c => c.checked).map(c => { const r = list.find(y => String(y.id) === c.dataset.c), amt = Number($(`[data-amt="${r.id}"]`, m).value);
              return { agreement_id: r.id, renewal_id: r.parts && r.parts.renewal ? r.parts.renewal.id : null, order_id: linkOrderId(r.agreement_no), amount: amt, order_info: linkInfo(r), name: r.customer, email: r.email, mobile: r.mobile, agreement_no: r.agreement_no }; }).filter(it => it.amount > 0);
            if (!items.length) return Toast.warn('Tick at least one rental with an amount.');
            await downloadLinkBatch(items); Toast.ok(`Batch file downloaded · ${items.length} link(s) requested`, 'Upload it to the payment provider, then add the links they send back (step 2).');
            $('[data-tab="add"]', m).click();
          } else {
            const p = parseLinks(ta.value); if (!p.length) return Toast.warn('No order id + https link found in the text.');
            let ok = 0; const bad = [];
            for (const x of p) { try { await API.call('ra_link_save', { p_data: { order_id: x.order_id, url: x.url } }); ok += 1; } catch (err) { bad.push(x.order_id); } }
            Toast.ok(`${ok} payment link(s) saved`, bad.length ? `Not found: ${bad.join(', ')}` : 'The e-mails now show a Pay button.'); if (!bad.length) Modal.close();
          }
        } catch (err) { Toast.err(err.message); }
      };
    } });
}
// one rental: its links, add one by hand, request one in a batch file
async function linkDialog(x, after) {
  const acc = await accountOf(x, 'agreement'), L = ledgerOf(x, 'agreement'), bal = Math.max(L.balance, 0), links = (acc && acc.links) || [];
  const c = x.customer || {}, ren = x.pending_renewal;
  Modal.open({ title: `Payment link · ${esc(x.agreement_no)}`, sub: `${esc(c.name)} · balance AED ${money(bal)}`, size: 'wide',
    body: `<div class="ra-form">${links.map(l => `<div class="ra-li ${['cancelled', 'paid'].includes(l.status) ? 'ra-void' : ''}"><div class="grow"><b class="mono">${esc(l.order_id)}</b> · ${PCRAed.amt(money(l.amount))} · ${esc(l.order_info)}<small>${l.link_url ? `<a href="${esc(l.link_url)}" target="_blank" rel="noopener">${esc(l.link_url)}</a>` : 'requested — waiting for the link from the provider'} · ${esc(l.created_by || '')} ${when(l.created_at)}</small></div>
        <span class="chip sm ${({ ready: 't-green', requested: 't-amber', paid: 't-teal', cancelled: 't-slate' })[l.status]}">${l.status}</span>
        <span class="ra-lbtn">${l.link_url ? `<button class="btn btn-xs" data-copy="${esc(l.link_url)}">Copy</button>` : ''}${['ready', 'requested'].includes(l.status) ? `<button class="btn btn-xs ghost" data-st="paid" data-l="${l.id}">Paid</button><button class="btn btn-xs ghost" data-st="cancelled" data-l="${l.id}">Cancel</button>` : ''}</span></div>`).join('') || '<p class="muted">No payment link yet.</p>'}
      <div class="ra-grid3" style="margin-top:12px"><label class="field"><span>Amount (${PCRAed.SYM})</span><input class="input" name="amt" value="${money(bal || (ren ? ren.total : 0)).replace(/,/g, '')}"></label>
        <label class="field" style="grid-column:span 2"><span>Link received (paste) — or leave empty and download the batch file</span><input class="input" name="url" placeholder="https://…"></label></div>
      <small class="muted">The newest ready link is used for the Pay button in e-mails and on the statement.</small></div>`,
    foot: '<button class="btn" data-close>Close</button><button class="btn" id="lkCsv">Download batch file</button><button class="btn btn-primary" id="lkSave">Save link</button>',
    onOpen: m => {
      const val = n => m.querySelector(`[name="${n}"]`).value.trim();
      const item = () => ({ agreement_id: x.id, renewal_id: ren ? ren.id : null, order_id: linkOrderId(x.agreement_no), amount: Number(val('amt')), order_info: `${ren ? 'Renewal' : 'Outstanding balance'} · ${x.agreement_no}`, name: c.name, email: c.email || (x.company && x.company.email) || '', mobile: c.mobile, agreement_no: x.agreement_no });
      $('.ra-form', m).onclick = async e => { const b = e.target.closest('[data-copy],[data-st]'); if (!b) return;
        try { if (b.dataset.copy) { await navigator.clipboard.writeText(b.dataset.copy); Toast.ok('Link copied'); return; }
          await API.call('ra_link_status', { p_link: Number(b.dataset.l), p_status: b.dataset.st }); Toast.ok(`Link marked ${b.dataset.st}`); Modal.close(); after && after(); } catch (err) { Toast.err(err.message); } };
      $('#lkCsv', m).onclick = async () => { try { const it = item(); if (!(it.amount > 0)) return Toast.warn('Enter the amount.'); await downloadLinkBatch([it]); Toast.ok('Batch file downloaded', 'Upload it to the provider, then paste the link here.'); Modal.close(); after && after(); } catch (err) { Toast.err(err.message); } };
      $('#lkSave', m).onclick = async () => { try { const it = item(); if (!/^https?:\/\//i.test(val('url'))) return Toast.warn('Paste the link (starts with https://).');
        const req = links.find(l => l.status === 'requested' && Math.abs(Number(l.amount) - it.amount) < 0.005);
        await API.call('ra_link_save', { p_data: req ? { link_id: req.id, url: val('url') } : { agreement_id: x.id, renewal_id: it.renewal_id, amount: it.amount, order_info: it.order_info, url: val('url') } });
        Toast.ok('Payment link saved', 'E-mails now show the Pay button.'); Modal.close(); after && after(); } catch (err) { Toast.err(err.message); } };
    } });
}

// v93 — payment link of a reservation: the same provider workflow as for a rental (batch file → link back), one open
// link per reservation (the same amount is not requested twice; another amount replaces the open link), then sent by
// e-mail (PRS layout with the Pay button, checked before sending) or WhatsApp. Paid automatically when a payment-link
// payment is received on the reservation; it moves to the rental when the reservation is finalised.
async function resLinkDialog(x, defAmt, after) {
  let links = []; try { links = (await API.call('ra_res_link', { p_res: x.id, p_action: 'list' })).links || []; } catch (e) { return Toast.err(e.message); }
  const c = x.customer || {}, v = x.vehicle || {};
  const open = links.find(l => ['ready', 'requested'].includes(l.status));
  Modal.open({ title: `Payment link · ${esc(x.res_no)}`, sub: `${esc(c.name)} · ${esc([v.make, v.model].filter(Boolean).join(' '))} ${esc(v.plate || '')} · ${D().dt(x.open_at)} – ${D().dt(x.close_at)}`, size: 'wide',
    body: `<div class="ra-form">${links.map(l => `<div class="ra-li ${['cancelled', 'paid'].includes(l.status) ? 'ra-void' : ''}"><div class="grow"><b class="mono">${esc(l.order_id)}</b> · ${PCRAed.amt(money(l.amount))}${l.order_info ? ' · ' + esc(l.order_info) : ''}<small>${l.link_url ? esc(l.link_url) : 'waiting for the link from the provider'} · ${esc(l.created_by || '')} ${dmy(l.created_at)}</small></div>
        <span class="chip sm ${({ ready: 't-green', requested: 't-amber', paid: 't-teal', cancelled: 't-slate' })[l.status]}">${l.status}</span>
        <span class="ra-lbtn">${l.link_url && l.status === 'ready' ? `<button class="btn btn-xs" data-copy="${esc(l.link_url)}">Copy</button>` : ''}${['ready', 'requested'].includes(l.status) ? `<button class="btn btn-xs ghost" data-st="paid" data-l="${l.id}">Paid</button><button class="btn btn-xs ghost" data-st="cancelled" data-l="${l.id}">Cancel</button>` : ''}</span></div>`).join('') || '<p class="muted">No payment link for this reservation yet.</p>'}
      <div class="ra-grid3" style="margin-top:12px"><label class="field"><span>Amount (${PCRAed.SYM})</span><input class="input" name="amt" value="${(open ? Number(open.amount) : Math.max(Number(defAmt) || 0, 0)).toFixed(2)}"><small class="muted">Rent due + security deposit still to collect</small></label>
        <label class="field" style="grid-column:span 2"><span>Link received (paste) — or download the batch file for the provider first</span><input class="input" name="url" placeholder="https://…" value="${open && open.link_url ? esc(open.link_url) : ''}"></label></div>
      <small class="muted">One open link per reservation: the same amount is not requested twice; a new amount cancels the open link. A payment-link payment received on the reservation marks it paid.</small></div>`,
    foot: `<button class="btn" data-close>Close</button><button class="btn" id="rlCsv">Download batch file</button><button class="btn" id="rlSave">Save link</button>
      <button class="btn" id="rlWa" ${open && open.status === 'ready' ? '' : 'disabled'}>${icon('whatsapp')}WhatsApp</button><button class="btn btn-primary" id="rlMail" ${open && open.status === 'ready' ? '' : 'disabled'}>${icon('mail')}E-mail</button>`,
    onOpen: m => {
      const val = n => m.querySelector(`[name="${n}"]`).value.trim();
      const item = () => ({ reservation_id: x.id, order_id: `Rso${String(x.res_no || '').replace(/\D/g, '')}-${(() => { const d = new Date(); return `${String(d.getFullYear()).slice(2)}${p2(d.getMonth() + 1)}${p2(d.getDate())}${p2(d.getHours())}${p2(d.getMinutes())}`; })()}`,
        amount: Number(val('amt')), order_info: `Reservation ${x.res_no}`, name: c.name, email: c.email, mobile: c.mobile, agreement_no: x.res_no, message: `Payment for reservation ${x.res_no}` });
      $('.ra-form', m).onclick = async e => { const b = e.target.closest('[data-copy],[data-st]'); if (!b) return;
        try { if (b.dataset.copy) { await navigator.clipboard.writeText(b.dataset.copy); Toast.ok('Link copied'); return; }
          await API.call('ra_res_link', { p_res: x.id, p_action: 'status', p_data: { link_id: Number(b.dataset.l), status: b.dataset.st } }); Toast.ok(`Link marked ${b.dataset.st}`); Modal.close(); after && after(); } catch (err) { Toast.err(err.message); } };
      $('#rlCsv', m).onclick = async () => { try { const it = item(); if (!(it.amount > 0)) return Toast.warn('Enter the amount.'); await downloadLinkBatch([it]); Toast.ok('Batch file downloaded', 'Upload it to the provider, then paste the link here (or in Payment links → step 2).'); Modal.close(); resLinkDialog(x, defAmt, after); } catch (err) { Toast.err(err.message); } };
      $('#rlSave', m).onclick = async () => { try { if (!/^https?:\/\//i.test(val('url'))) return Toast.warn('Paste the link (starts with https://).');
        const amt = Number(val('amt')); if (!(amt > 0)) return Toast.warn('Enter the amount.');
        const req = links.find(l => ['requested', 'ready'].includes(l.status) && Math.abs(Number(l.amount) - amt) < 0.005);
        await API.call('ra_res_link', { p_res: x.id, p_action: 'save', p_data: req ? { link_id: req.id, url: val('url') } : { amount: amt, order_info: `Reservation ${x.res_no}`, url: val('url') } });
        Toast.ok('Payment link saved', 'Send it by e-mail or WhatsApp.'); Modal.close(); resLinkDialog(x, defAmt, after); } catch (err) { Toast.err(err.message); } };
      $('#rlMail', m).onclick = () => { Modal.close(); composeMessage(x, 'reservation', 'paylink'); };
      $('#rlWa', m).onclick = () => { Modal.close(); composeMessage(x, 'reservation', 'paylink', { channel: 'whatsapp' }); };
    } });
}

/* ---------- correction (post-finalisation edit, audited) ---------- */
async function correctForm(a) {
  const F = { drivers: (a.drivers || []).map(d => ({ id: d.id, name: d.name })), company: a.company ? { id: a.company.id, name: a.company.name } : null, vehicle: null, customer: null };
  const rateOk = S.can.rates;
  // v103: with a renewal / extension the opening date stays (its time can be corrected); the closing = end of the last renewal
  const ren = (a.renewals || []).filter(r => r.status === 'active').sort((p, q) => String(p.from_at).localeCompare(String(q.from_at)));
  const hasRen = ren.length > 0, lastRen = ren[ren.length - 1];
  const dr = Panel.open(Panel.head(`Correct ${esc(a.agreement_no)}`, 'Every change makes a new version; the old one is kept with the reason', '', 'edit') + `<div class="dr-body ra-form">
    <div class="panel"><h4>${icon('clock')}Dates &amp; handover</h4><div class="ra-grid3">
      ${hasRen ? `<label class="field"><span>Opening — time only</span><div class="ra-dt-lock"><span class="input ra-dt-day">${dmy(a.open_at)}</span><input class="input" type="time" name="open_time" value="${String(a.open_at).slice(11, 16)}"></div><small class="muted">Renewed — the opening date stays</small></label>`
        : `<label class="field"><span>Opening</span><input class="input" type="datetime-local" name="open_at" value="${String(a.open_at).slice(0, 16)}"></label>`}
      <label class="field"><span>${hasRen ? 'Closing — end of the last renewal' : 'Closing'}</span><input class="input" type="datetime-local" name="close_at" value="${String(a.close_at).slice(0, 16)}" ${a.pending_renewal ? 'disabled title="A renewal is waiting for payment"' : ''}>${hasRen ? `<small class="muted">Last period from ${dmyhm(lastRen.from_at)}</small>` : ''}</label>
      ${!hasRen && a.status === 'open' || Number(a.free_days) ? `<label class="field"><span>Free days</span><input class="input mono" type="number" min="0" max="90" step="1" name="free_days" value="${Number(a.free_days) || 0}" ${hasRen || a.status !== 'open' ? 'disabled title="Fixed once the rental is renewed or closed"' : ''}><small class="muted">Included in the closing — changing them moves it</small></label>` : ''}
      <label class="field"><span>KM at handover</span><input class="input" type="number" name="km_out" value="${a.km_out ?? ''}"></label>
      <label class="field"><span>Fuel at handover</span><select class="select" name="fuel_out">${fuelOpts(a.fuel_out)}</select></label>
      ${a.status === 'closed' ? `<label class="field"><span>Returned</span><input class="input" type="datetime-local" name="returned_at" value="${String(a.returned_at || '').slice(0, 16)}"></label><label class="field"><span>KM in</span><input class="input" type="number" name="km_in" value="${a.km_in ?? ''}"></label><label class="field"><span>Fuel in</span><select class="select" name="fuel_in">${fuelOpts(a.fuel_in)}</select></label>` : ''}
    </div></div>
    <div class="panel"><h4>${icon('coins')}Agreed rate</h4><div class="ra-grid3"><label class="field"><span>Rate per</span><select class="select" name="rate_basis" ${rateOk ? '' : 'disabled'}>${['day', 'week', 'month'].map(b => `<option ${a.rate_basis === b ? 'selected' : ''}>${b}</option>`).join('')}</select></label>
      <label class="field"><span>Rate (${PCRAed.SYM})</span><input class="input" type="number" step="0.01" name="rate" value="${a.rate}" ${rateOk ? '' : 'readonly'}></label>
      </div>
      <div class="ra-follow">${icon('receipt')}<span><b>The invoice follows.</b> ${hasRen ? 'A new opening time updates the rental invoice; a new closing date updates the last renewal invoice.' : 'New dates or rate update the rental invoice.'} The old version is kept. If more was paid than the new total, the difference goes to the customer credit.</span></div></div>
    <div class="panel"><h4>${icon('people')}Customer, company &amp; drivers</h4>
      <div class="ra-quick"><button type="button" class="btn btn-xs" data-x="refresh">Refresh customer details from the Customers Base</button>${a.status === 'open' ? '<small class="muted">An open rental follows the Customers Base by itself.</small>' : ''}</div>
      <div class="ra-sub2"><b>Company</b></div><div id="cfComp"></div><div class="ra-search">${icon('search')}<input id="cfCompQ" type="search" placeholder="Assign / change the company…"></div><div class="ra-pick" id="cfCompList"></div>
      <div class="ra-sub2"><b>Additional drivers</b></div><div id="cfDrv"></div><div class="ra-search">${icon('search')}<input id="cfDrvQ" type="search" placeholder="Add an additional driver…"></div><div class="ra-pick" id="cfDrvList"></div></div>
    <div class="panel"><h4>${icon('car')}Vehicle</h4><div id="cfVeh"><span class="ra-plate">${esc(a.vehicle.plate)}</span> ${esc([a.vehicle.make, a.vehicle.model].join(' '))}</div><div class="ra-search">${icon('search')}<input id="cfVehQ" type="search" placeholder="Correct the vehicle (search plate / model)…"></div><div class="ra-pick" id="cfVehList"></div></div>
    <div class="panel"><label class="field"><span>Notes / remarks</span><textarea class="input" name="notes" rows="2">${esc(a.notes || '')}</textarea></label>
      <label class="field"><span>Reason for the correction *</span><input class="input" name="reason" placeholder="e.g. wrong opening time entered"></label></div></div>`,
    `<span class="spacer"></span><button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="cfOk">Save correction (v${a.version + 1})</button>`, true);
  const nm = n => dr.querySelector(`[name="${n}"]`);
  const paint = () => {
    $('#cfComp', dr).innerHTML = PCRAed.mark(F.company ? `<span class="ra-tag">${esc(F.company.name)}<button type="button" data-x="nocomp">×</button></span>` : '<small class="muted">No company</small>');
    $('#cfDrv', dr).innerHTML = PCRAed.mark(F.drivers.map((d, i) => `<span class="ra-tag">${esc(d.name)}<button type="button" data-rmd="${i}">×</button></span>`).join('') || '<small class="muted">None</small>');
    if (F.vehicle) $('#cfVeh', dr).innerHTML = PCRAed.mark(`<span class="ra-plate">${esc(F.vehicle.plate)}</span> ${esc([F.vehicle.make, F.vehicle.model].join(' '))} <span class="chip t-amber">changed</span>`);
  };
  let tm;
  const search = (inp, out, kind) => { clearTimeout(tm); tm = setTimeout(async () => {
    const s = inp.value.trim(); if (s.length < 2) { out.innerHTML = ''; return; }
    if (kind === 'veh') { const l = await API.call('ra_vehicles', { p_open: nm('open_at').value, p_close: nm('close_at').value || a.close_at, p_q: s }); out._l = l; out.innerHTML = PCRAed.mark(l.slice(0, 20).map(v => `<button type="button" class="ra-item ${v.free === false ? 'busy' : ''}" data-veh="${v.id}"><span class="ra-plate">${esc(v.plate)}</span><span><b>${esc([v.make, v.model, v.model_year].join(' '))}</b></span></button>`).join('')); return; }
    const r = await API.call('cu_search', { p_q: s, p_limit: 10 });
    out.innerHTML = PCRAed.mark(kind === 'comp' ? r.companies.map(co => `<button type="button" class="ra-item" data-co="${co.id}" data-n="${esc(co.name)}"><span><b>${esc(co.name)}</b></span></button>`).join('') || '<small class="muted">No company found.</small>'
      : r.customers.map(c => `<button type="button" class="ra-item" data-dv="${c.id}" data-n="${esc(c.name)}"><span><b>${esc(c.name)}</b><small>${esc([c.mobile, c.main_name ? 'driver of ' + c.main_name : ''].filter(Boolean).join(' · '))}</small></span></button>`).join(''));
  }, 300); };
  $('#cfCompQ', dr).oninput = e => search(e.target, $('#cfCompList', dr), 'comp');
  $('#cfDrvQ', dr).oninput = e => search(e.target, $('#cfDrvList', dr), 'drv');
  $('#cfVehQ', dr).oninput = e => search(e.target, $('#cfVehList', dr), 'veh');
  // v104: free days are part of the contract — changing them moves the closing by the same number of days
  { const fd = nm('free_days'); if (fd && !fd.disabled) { let was = Number(fd.value) || 0; fd.addEventListener('change', () => { const now = Math.max(0, Math.min(90, Math.floor(Number(fd.value) || 0))); fd.value = now;
      const c = nm('close_at'); if (c && !c.disabled && c.value && now !== was) { c.value = addDays(c.value, now - was).slice(0, 16); Toast.show(`Closing moved to ${dmyhm(c.value)}`, 'info', `${now} free day${now === 1 ? '' : 's'}`); } was = now; }); } }
  let refresh = false;
  dr.onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.co) { F.company = { id: Number(b.dataset.co), name: b.dataset.n }; $('#cfCompList', dr).innerHTML = ''; paint(); }
    if (b.dataset.dv) { if (Number(b.dataset.dv) !== a.customer_id && !F.drivers.some(d => d.id === Number(b.dataset.dv))) F.drivers.push({ id: Number(b.dataset.dv), name: b.dataset.n }); $('#cfDrvList', dr).innerHTML = ''; paint(); }
    if (b.dataset.rmd) { F.drivers.splice(Number(b.dataset.rmd), 1); paint(); }
    if (b.dataset.veh) { F.vehicle = $('#cfVehList', dr)._l.find(v => String(v.id) === b.dataset.veh); $('#cfVehList', dr).innerHTML = ''; paint(); }
    if (b.dataset.x === 'nocomp') { F.company = null; paint(); }
    if (b.dataset.x === 'refresh') { refresh = true; b.textContent = '✓ Customer details will be refreshed'; }
    if (b.id === 'cfOk') {
      const reason = nm('reason').value.trim(); if (!reason) return Toast.err('Enter the reason for the correction.');
      const d = { reason, notes: nm('notes').value.trim() };
      const put = (k, v, old) => { if (String(v ?? '') !== String(old ?? '')) d[k] = v; };
      if (hasRen) { const t = nm('open_time').value; if (!/^\d{2}:\d{2}$/.test(t)) return Toast.err('Enter the opening time.'); put('open_at', String(a.open_at).slice(0, 10) + 'T' + t, String(a.open_at).slice(0, 16)); }
      else put('open_at', nm('open_at').value, String(a.open_at).slice(0, 16));
      if (!nm('close_at').disabled) put('close_at', nm('close_at').value, String(a.close_at).slice(0, 16));
      if (nm('free_days') && !nm('free_days').disabled) put('free_days', Math.max(0, Math.floor(Number(nm('free_days').value) || 0)), Number(a.free_days) || 0);
      put('km_out', nm('km_out').value === '' ? null : Number(nm('km_out').value), a.km_out); put('fuel_out', Number(nm('fuel_out').value), a.fuel_out);
      if (a.status === 'closed') { put('returned_at', nm('returned_at').value, String(a.returned_at || '').slice(0, 16)); put('km_in', nm('km_in').value === '' ? null : Number(nm('km_in').value), a.km_in); put('fuel_in', Number(nm('fuel_in').value), a.fuel_in); }
      if (rateOk) { put('rate', Number(nm('rate').value), Number(a.rate)); put('rate_basis', nm('rate_basis').value, a.rate_basis); }
      if ((F.company ? F.company.id : null) !== (a.company ? a.company.id : null)) d.company_id = F.company ? F.company.id : null;
      if (JSON.stringify(F.drivers.map(x => x.id)) !== JSON.stringify((a.drivers || []).map(x => x.id))) d.drivers = F.drivers.map(x => x.id);
      if (F.vehicle) d.vehicle_id = F.vehicle.id;
      if (refresh) d.refresh_customer = true;
      try { const r = await API.call('ra_agreement_update', { p_id: a.id, p_data: d });
        const rv = r.revised_invoices || [], cr = Number(r.moved_to_credit || 0);
        Toast.ok(r.version > a.version ? `Saved as version ${r.version}` : 'Nothing changed', [rv.length ? `Invoice ${rv.join(', ')} updated` : '', cr > 0.005 ? `AED ${money(cr)} moved to the customer credit` : ''].filter(Boolean).join(' · '));
        reopen(a.id, rv.length ? 'money' : 'history'); }
      catch (err) { Toast.err(err.message); }
    }
  };
  paint();
}

/* ---------- closing ---------- */
async function closeForm(a) {
  const now = localIso(new Date());
  const pr = a.pending_renewal, nTr = (a.fines || []).length + (a.salik || []).length, cnt = k => (a.salik || []).filter(x => svcOfRef(x.ref) === k), sumOf = l => l.reduce((t, x) => t + Number(x.total || 0), 0);
  const trLines = [['Traffic fines', a.fines || []], ['Salik', cnt('salik')], ['DARB (Abu Dhabi)', cnt('darb')], ['Parking', cnt('parking')]];
  const dr = Panel.open(Panel.head(`Close ${esc(a.agreement_no)}`, `Vehicle return · ${esc(a.customer.name)} · <span class="ra-plate">${esc(a.vehicle.plate)}</span>`, '', 'lock') + `<div class="dr-tabs"><button type="button" data-cltab="return" class="on">Return</button><button type="button" data-cltab="charges">Charges<i id="clNc" hidden></i></button><button type="button" data-cltab="settle">Credit &amp; deposit<i id="clNs" hidden></i></button><button type="button" data-cltab="tolls">Tolls &amp; fines${nTr ? `<i>${nTr}</i>` : ''}</button></div>
    <div class="dr-body ra-form">
    ${pr ? `<div class="ra-warnbox ra-clren">${icon('refresh')}<div class="grow"><b>${pr.kind === 'renewal' ? 'Renewal' : 'Extension'} waiting for payment</b><small>${dmyhm(pr.from_at)} → ${dmyhm(pr.to_at)} · ${PCRAed.amt(money(pr.total))}. Confirm it (it stays outstanding) or cancel it, then close.</small></div>
      <button type="button" class="btn btn-xs btn-primary" data-clren="confirm">${icon('check')}Confirm</button><button type="button" class="btn btn-xs ghost" data-clren="cancel">Cancel it</button></div>` : ''}
    <div data-clpane="return"><div class="panel"><h4>${icon('gauge')}Return</h4><div class="ra-grid3">
      <label class="field"><span>Actual return date &amp; time</span><input class="input" type="datetime-local" name="returned_at" value="${now}"></label>
      <label class="field"><span>Closing mileage (km)</span><input class="input" type="number" name="km_in" placeholder="${a.km_out ?? ''}"></label>
      <label class="field"><span>Closing fuel</span><select class="select" name="fuel_in">${fuelOpts(a.fuel_out ?? 100)}</select></label></div>
      <small class="muted" id="clKm"></small><div id="clSvc"></div>
      <label class="field"><span>Vehicle condition / damage notes</span><textarea class="input" name="damage_notes" rows="2" placeholder="Scratches, dents, interior, missing items…"></textarea></label></div>
      <div class="panel ra-clback"><label class="switch"><input type="checkbox" name="cl_back"><i></i><span><b>The customer will return</b><small>Kept for the Returning Customers Report in the Tools Box</small></span></label>
        <div class="ra-grid2" id="clBack" hidden><div class="field"><span>Expected return date *</span>${global.PCR.DateQuick.html(`<input class="input" type="date" name="cl_back_on" aria-label="Expected return date" min="${addDays(today(), 1).slice(0, 10)}">`)}</div><label class="field"><span>Note</span><input class="input" name="cl_back_note" maxlength="300" placeholder="Optional, e.g. wants the same car"></label></div></div><div id="clEarly"></div></div>
    <div data-clpane="charges" hidden><div class="panel"><h4>${icon('receipt')}Closing charges <span class="spacer"></span><small class="muted">suggested from the agreement terms — check and change</small></h4><div id="clLines"></div>
      <div class="ra-presets">${['Damage', 'Cleaning', 'Smoking (min. AED 500)', 'Lost key', 'Early termination', 'Other'].map(p => `<button type="button" class="ra-preset" data-add="${p}">+ ${p}</button>`).join('')}</div></div></div>
    <div data-clpane="settle" hidden><div id="clSettle"></div></div>
    <div data-clpane="tolls" hidden><div class="panel"><h4>${icon('alert')}Tolls, parking &amp; fines so far</h4>${trLines.map(([l, x]) => `<div class="ra-calcl"><span>${l}<small>${x.length ? `${x.length} · billed from Traffic` : 'none'}</small></span><b class="mono">AED ${money(sumOf(x))}</b></div>`).join('')}<p class="muted ra-note">Fines and trips reported later are still matched to this agreement by date and time. That is why the deposit is refunded 30 days after the return.</p></div></div></div>
    <div class="ra-clbar" id="clSum"></div>`,
    `<span class="spacer"></span><button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="clOk">Close rental</button>`, true);
  const nm = n => dr.querySelector(`[name="${n}"]`);
  let lines = [], manual = [], removed = [], lastKey = '';
  // v124: what happens with the remaining credit (credit = default · deposit · adjust) and with the deposit (refund day · move · keep)
  const opt = { credit: 'credit', why: '', dep: 'refund', to: null }, depHeld0 = Number(a.deposit_held || 0), canPay = can('ra.payments', 'add');
  const clTab = k => { $$('[data-cltab]', dr).forEach(b => b.classList.toggle('on', b.dataset.cltab === k)); $$('[data-clpane]', dr).forEach(x => { x.hidden = x.dataset.clpane !== k; }); $('.dr-body', dr).scrollTop = 0; };
  const svcPaint = () => { $('#clSvc', dr).innerHTML = PCRAed.mark(Svc.line(a.vehicle_id, nm('km_in').value, true)); };   // v116: live with the km typed
  Svc.load(true).then(svcPaint);
  const suggest = () => {
    const ret = nm('returned_at').value, kmIn = nm('km_in').value === '' ? null : Number(nm('km_in').value), fuelIn = Number(nm('fuel_in').value);
    const key = [ret, kmIn, fuelIn].join('|'); if (key === lastKey) return; lastKey = key;   // readings unchanged: keep the edited charges
    const out = [];
    const late = hoursBetween(a.close_at, ret);
    // returned early: the unused whole days of the paid period come back (rate ÷ 1 / 7 / 30 × days) as a credit note;
    // what was paid in excess goes to the customer credit after closing
    // v104: free days are not paid, so they never come back: the unused days count up to the end of the paid days
    const paidEnd = freeOf(a) ? localIso(new Date(parseTs(a.close_at).getTime() - freeOf(a) * 864e5)).slice(0, 16) : a.close_at;
    const early = hoursBetween(ret, paidEnd);
    if (early >= 24) { const n = Math.floor(early / 24 + 1e-9), perDay = Number(a.rate) / (DIV[a.rate_basis] || 1), amt = -Math.round(n * perDay * 100) / 100;
      out.push({ label: 'Unused days (early return)', head: 'rent', detail: `Returned ${dmyhm(ret)}, paid until ${dmyhm(paidEnd)} · ${n} unused day(s) × AED ${money(perDay)} (AED ${money(a.rate)} per ${a.rate_basis}${a.rate_basis === 'day' ? '' : ' ÷ ' + DIV[a.rate_basis]})`, amount: amt, calc: amt, vat: true, auto: true }); }
    if (late > 2) { const days = Math.ceil(late / 24 - 1e-9), perDay = Number(a.rate) / (DIV[a.rate_basis] || 1); out.push({ label: 'Extra time', detail: `Returned ${Math.round(late * 10) / 10} h after ${dmyhm(a.close_at)} · ${days} day(s) × AED ${money(perDay)}`, amount: Math.round(days * perDay * 100) / 100, vat: true, auto: true }); }
    // excess mileage: driven − allowed for the whole period out (policy kept on the contract)
    if (kmIn != null && a.km_out != null) {
      const pol = { km_limit_daily: a.km_limit_daily || settings().km_day || 200, km_limit_month: a.km_limit_month || settings().km_month || 4500 };
      const prior = Number(a.km_prior || 0), rate = Number(a.extra_km_rate ?? settings().km_rate ?? 0.5), allowed = allowedKm(pol, a.open_at, ret), used = kmIn - a.km_out + prior;
      if (used - prior < 0) Toast.warn('The closing mileage is lower than the opening mileage', `${Number(a.km_out).toLocaleString()} km at the opening.`);
      if (used > allowed) { const amt = Math.round((used - allowed) * rate * 100) / 100; out.push({ label: 'Excess mileage', detail: `${used.toLocaleString()} km driven (${prior ? `${prior.toLocaleString()} km on earlier vehicle(s) + ` : ''}${Number(a.km_out).toLocaleString()} → ${kmIn.toLocaleString()}), ${allowed.toLocaleString()} km allowed · ${(used - allowed).toLocaleString()} km × AED ${money(rate)}`, amount: amt, calc: amt, vat: true, auto: true }); }
      $('#clKm', dr).textContent = used - prior >= 0 ? `${used.toLocaleString()} km driven · ${allowed.toLocaleString()} km allowed${used > allowed ? ` · ${(used - allowed).toLocaleString()} km over` : ' · within the allowance'}` : '';
    }
    // fuel: AED (fuel rate) per 5 % missing (a part of 5 % counts as 5 %)
    if (a.fuel_out != null && fuelIn < a.fuel_out) {
      const fr = Number(a.fuel_rate ?? settings().fuel_rate ?? 18.25), steps = Math.ceil((a.fuel_out - fuelIn) / 5 - 1e-9), amt = Math.round(steps * fr * 100) / 100;
      out.push({ label: 'Fuel', detail: `${a.fuel_out}% at the opening, ${fuelIn}% at the return · ${a.fuel_out - fuelIn}% missing = ${steps} × AED ${money(fr)} per 5%`, amount: amt, calc: amt, vat: true, auto: true });
    }
    // fuel missing on vehicles returned at an exchange (each segment on its own)
    (a.exchanges || []).forEach(x => { if (x.old_fuel_out != null && x.old_fuel_in < x.old_fuel_out) {
      const fr = Number(a.fuel_rate ?? settings().fuel_rate ?? 18.25), steps = Math.ceil((x.old_fuel_out - x.old_fuel_in) / 5 - 1e-9), amt = Math.round(steps * fr * 100) / 100;
      out.push({ label: `Fuel — ${x.old_plate}`, detail: `Exchanged ${dmyhm(x.at)}: ${x.old_fuel_out}% out, ${x.old_fuel_in}% back · ${steps} × AED ${money(fr)} per 5%`, amount: amt, calc: amt, vat: true, auto: true }); } });
    lines = out; removed = [];
    paint();
  };
  const paint = () => {
    const all = [...lines, ...manual];
    $('#clLines', dr).innerHTML = PCRAed.mark(all.map((l, i) => `<div class="ra-extra"><input class="input input-sm" data-cl="${i}" value="${esc(l.label)}"><input class="input input-sm mono" type="number" step="0.01" data-ca="${i}" value="${l.amount}"><label class="ra-chk"><input type="checkbox" data-cv="${i}" ${l.vat === false ? '' : 'checked'}>VAT</label><button type="button" class="icon-btn sm ghost" data-cr="${i}">${icon('x')}</button>${l.detail ? `<small class="muted ra-detail">${esc(l.detail)}</small>` : ''}</div>`).join('') || '<small class="muted">No extra charges — returned on time, within the km limit and with the same fuel.</small>');
    $('#clNc', dr).textContent = all.length; $('#clNc', dr).hidden = !all.length;
    settle();
  };
  const settle = () => {
    const all = [...lines, ...manual], g = l => r2(Number(l.amount || 0) + (l.vat === false ? 0 : vat(l.amount))), bal = r2(balOf(a)), chg = r2(all.reduce((t, l) => t + g(l), 0)), after = r2(bal + chg), rest = after < -0.005 ? r2(-after) : 0;
    const depNow = r2(depHeld0 + (rest && opt.credit === 'deposit' ? rest : 0)), ret = nm('returned_at').value, due = ret ? localIso(new Date(parseTs(ret).getTime() + 30 * 864e5)).slice(0, 10) : '';
    if (depNow <= 0.005) { opt.dep = 'refund'; opt.to = null; }
    const unused = all.find(l => /early return/i.test(l.label || '')), other = all.filter(l => l !== unused);
    const invd = r2((a.invoices || []).filter(i => i.status === 'issued').reduce((t, i) => t + Number(i.total), 0)), tr = Number(a.traffic_due || 0), paid = r2(invd + tr - bal);
    const li = (l, sub, v, c = '') => `<div class="ra-calcl ${c}"><span>${l}${sub ? `<small>${esc(sub)}</small>` : ''}</span><b class="mono">AED ${money(v)}</b></div>`;
    const ch = (name, k, on, ttl, sub, ic, dis) => `<label class="ra-clch ${on ? 'on' : ''} ${dis ? 'off' : ''}"><input type="radio" name="${name}" value="${k}" ${on ? 'checked' : ''} ${dis ? 'disabled' : ''}>${icon(ic)}<span><b>${ttl}</b><small>${sub}</small></span></label>`;
    $('#clSettle', dr).innerHTML = PCRAed.mark(`<div class="panel"><h4>${icon('receipt')}${rest ? 'Remaining credit' : 'Balance at the closing'}</h4><div class="ra-calc">
        ${li('Invoiced', (n => `${n} invoice${n === 1 ? '' : 's'}, incl. VAT`)((a.invoices || []).filter(i => i.status === 'issued').length), invd)}${tr > 0.005 ? li('Open tolls and fines', '', tr) : ''}${li('Paid', '', -paid)}
        ${unused ? li('Unused days (early return)', `${String(unused.detail || '').replace(/^Returned .*? · /, '')}${unused.vat === false ? '' : ' + VAT 5%'}`, g(unused)) : ''}${other.map(l => li(esc(l.label || 'Other'), l.vat === false ? 'no VAT' : 'incl. VAT 5%', g(l))).join('')}
        ${li(rest ? 'Remaining credit of the customer' : after > 0.005 ? 'To collect' : 'Settled', '', rest || after, `tot ${rest ? 'ok' : after > 0.005 ? 'due' : 'ok'}`)}</div>
      ${rest ? `<div class="ra-clchs">${ch('cl_credit', 'credit', opt.credit === 'credit', 'Customer credit', 'Usable on any invoice or the next rental', 'wallet', !canPay)}${ch('cl_credit', 'deposit', opt.credit === 'deposit', 'Add to the deposit', 'Refunded or moved with the deposit', 'shield', !canPay)}${ch('cl_credit', 'adjust', opt.credit === 'adjust', 'Adjust to zero', 'Not refunded and not kept', 'check')}</div>
        ${opt.credit === 'adjust' ? `<label class="field"><span>Reason <small>printed on the closing invoice</small></span><input class="input" name="cl_why" value="${esc(opt.why)}" placeholder="e.g. Agreed with the customer: no refund for the unused days"></label>` : ''}${canPay ? '' : '<small class="muted">Moving credit needs the Payments permission. The credit stays on this rental.</small>'}` : ''}</div>
      ${depNow > 0.005 ? `<div class="panel"><h4>${icon('shield')}Deposit <span class="spacer"></span><b class="mono">${PCRAed.amt(money(depNow))}</b></h4>${depNow > depHeld0 + 0.005 ? `<small class="muted">AED ${money(depHeld0)} held + AED ${money(rest)} remaining credit</small>` : ''}
        ${depFrom(a.deposit_from).length ? `<div class="ra-depfroms">${depFromHtml(depFrom(a.deposit_from))}</div>` : ''}
        <div class="ra-clchs">${ch('cl_dep', 'refund', opt.dep === 'refund', 'Refund to the customer', `From ${dmy(due)}, 30 days after the return`, 'cash')}${ch('cl_dep', 'move', opt.dep === 'move', 'Move to another rental', opt.dep === 'move' && opt.to ? `${PCRAed.amt(money(opt.to.amount))} → ${esc(opt.to.label)}` : 'Same customer or another one', 'refresh', !canPay)}${ch('cl_dep', 'keep', opt.dep === 'keep', 'Keep on the customer account', 'For the next rental', 'archive', !canPay)}</div>
        ${opt.dep === 'move' ? `<button type="button" class="btn btn-sm" data-clmove>${icon('edit')}${opt.to ? 'Choose another' : 'Choose the rental'}</button>` : ''}${opt.dep === 'refund' ? '<small class="muted">It stays held until then and is listed under Deposits.</small>' : after > 0.005 ? `<small class="ra-due">${PCRAed.amt(money(after))} is still open on this rental.</small>` : ''}</div>` : ''}`);
    const nS = (rest ? 1 : 0) + (depNow > 0.005 ? 1 : 0); $('#clNs', dr).textContent = nS; $('#clNs', dr).hidden = !nS;
    const CT_ = { credit: 'customer credit', deposit: 'deposit', adjust: 'adjusted to zero' }[canPay || opt.credit === 'adjust' ? opt.credit : ''] || 'stays on the rental';
    const depTxt = opt.dep === 'refund' ? `refund from ${dmy(due)}` : opt.dep === 'keep' ? 'customer account' : opt.to ? `${opt.to.amount < depNow - 0.005 ? `${money(opt.to.amount)} to ` : ''}${opt.to.label}` : 'choose the rental';
    $('#clSum', dr).innerHTML = PCRAed.mark(`<div><small>Closing charges</small><b class="mono">AED ${money(chg)}</b></div><div><small>Balance before</small><b class="mono">AED ${money(bal)}</b></div><div class="${after > 0.005 ? 'due' : ''}"><small>${rest ? 'Remaining credit' : 'Balance after closing'}</small><b class="mono">AED ${money(rest || after)}</b>${rest ? `<em>→ ${esc(CT_)}</em>` : ''}</div>${depNow > 0.005 ? `<div><small>Deposit</small><b class="mono">AED ${money(depNow)}</b><em>→ ${esc(depTxt)}</em></div>` : ''}`);
    $('#clEarly', dr).innerHTML = PCRAed.mark(rest ? `<div class="ra-okbox ra-clearly">${icon('wallet')}<span><b>${PCRAed.amt(money(rest))}</b> remains for the customer${unused ? ' (returned early)' : ''}. It goes to: <b>${esc(CT_)}</b>.</span><button type="button" class="btn btn-xs" data-cltab="settle">Change</button></div>` : '');
  };
  const all = () => [...lines, ...manual];
  dr.addEventListener('change', e => { if (e.target.name === 'cl_back') { $('#clBack', dr).hidden = !e.target.checked; if (e.target.checked) nm('cl_back_on').focus(); return; } if (e.target.name === 'cl_credit') { opt.credit = e.target.value; opt.to = null; settle(); const w = nm('cl_why'); if (w) w.focus(); } if (e.target.name === 'cl_dep') { opt.dep = e.target.value; settle(); if (opt.dep === 'move' && !opt.to) pickMove(); } if (['returned_at', 'km_in', 'fuel_in'].includes(e.target.name)) suggest(); if (e.target.dataset.cv != null) { all()[+e.target.dataset.cv].vat = e.target.checked; paint(); } });
  dr.addEventListener('input', e => { const t = e.target; if (t.dataset.cl != null) all()[+t.dataset.cl].label = t.value; if (t.dataset.ca != null) { all()[+t.dataset.ca].amount = Number(t.value); } if (t.dataset.ca != null) settle(); if (t.name === 'cl_why') opt.why = t.value; if (t.name === 'km_in') { svcPaint(); clearTimeout(t._t); t._t = setTimeout(suggest, 400); } });
  const pickMove = async () => { const bal = r2(balOf(a) + all().reduce((t, l) => t + Number(l.amount || 0) + (l.vat === false ? 0 : vat(l.amount)), 0)), got = await depositMoveDialog(a, { deposit: r2(depHeld0 + (bal < -0.005 && opt.credit === 'deposit' ? -bal : 0)) }, 'own', { pick: true }); if (got) opt.to = got; else if (!opt.to) opt.dep = 'refund'; settle(); };
  dr.onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.cltab) return clTab(b.dataset.cltab);
    if ('clmove' in b.dataset) return pickMove();
    if (b.dataset.clren) {
      try {
        if (b.dataset.clren === 'confirm') { await API.call('ra_renewal_confirm', { p_renewal: pr.id }); Toast.ok('Confirmed', `The rental runs until ${dmyhm(pr.to_at)} · AED ${money(pr.total)} outstanding`); }
        else { const v = await ask('Cancel the renewal', '<label class="field"><span>Reason</span><input class="input" name="reason"></label>', 'Cancel renewal'); if (!v) return; await API.call('ra_renewal_cancel', { p_renewal: pr.id, p_reason: v.reason }); Toast.ok('Renewal cancelled'); }
        return closeForm(await API.call('ra_get', { p_kind: 'agreement', p_id: a.id }));
      } catch (err) { return Toast.err(err.message); }
    }
    if (b.dataset.add) { manual.push({ label: b.dataset.add.replace(/ \(.*/, ''), amount: /Smoking/.test(b.dataset.add) ? 500 : 0, vat: true }); paint(); }
    if (b.dataset.cr) { const i = +b.dataset.cr; if (i < lines.length) { removed.push(lines[i]); lines.splice(i, 1); } else manual.splice(i - lines.length, 1); paint(); }
    if (b.id === 'clOk') {
      try {
        // v132: the customer will rent again: the date goes with the closing
        const back = nm('cl_back').checked ? nm('cl_back_on').value : '';
        if (nm('cl_back').checked && !(back > today())) { clTab('return'); nm('cl_back_on').focus(); return Toast.err(back ? 'The expected return date must be in the future.' : 'Enter the expected return date.', 'Or turn off “The customer will return”.'); }
        if (opt.dep === 'move' && !opt.to) { clTab('settle'); return Toast.err('Choose where the deposit goes.'); }
        // returned after the paid period + 2 h: extend (renew) the rental first, so the extra day(s) get their invoice
        if (a.pending_renewal) return Toast.warn('A renewal is waiting for payment', 'Confirm it or cancel it (top of this panel), then close the rental.');
        const ret = nm('returned_at').value, late = hoursBetween(a.close_at, ret);
        if (late > 2) {
          if (!(await closeExtend(a, ret, late))) return;
          Object.assign(a, await API.call('ra_get', { p_kind: 'agreement', p_id: a.id }));   // new closing date; then carry on closing
          lastKey = ''; suggest(); b.click(); return;
        }
        const kmCheck = nm('km_in').value === '' ? null : Number(nm('km_in').value) - Number(a.km_out || 0);
        if (kmCheck != null && (kmCheck < 0 || kmCheck > 15000) && !(await Modal.confirm('Check the closing mileage', `${kmCheck.toLocaleString()} km driven (${Number(a.km_out || 0).toLocaleString()} → ${Number(nm('km_in').value).toLocaleString()}). Is the closing mileage right?`, 'Yes, it is right'))) return;
        // a calculated charge changed or removed needs a reason (kept on the invoice line / in the notes)
        const changed = lines.filter(l => l.calc != null && Math.abs(Number(l.amount) - l.calc) > 0.005);
        let reason = '';
        if (changed.length || removed.length) {
          const v = await ask('Reason for changing the calculated charges', `<p class="muted" style="margin:0 0 8px">${[...changed.map(l => `${esc(l.label)}: calculated ${PCRAed.amt(money(l.calc))}, now ${PCRAed.amt(money(l.amount))}`), ...removed.map(l => `${esc(l.label)}: calculated ${PCRAed.amt(money(l.calc))}, removed`)].join('<br>')}</p><label class="field"><span>Reason *</span><input class="input" name="reason"></label>`, 'Continue');
          if (!v) return; reason = String(v.reason || '').trim(); if (!reason) return Toast.err('Enter the reason.');
        }
        const charges = all().filter(l => Number(l.amount)).map(l => ({ label: l.label || 'Other', amount: Number(l.amount), vat: l.vat !== false, ...(l.head ? { head: l.head } : {}),
          detail: (l.detail || '') + (l.calc != null && Math.abs(Number(l.amount) - l.calc) > 0.005 ? ` · calculated AED ${money(l.calc)}, changed: ${reason}` : '') }));
        const notes = [nm('damage_notes').value.trim(), removed.length ? `Calculated charges removed (${removed.map(l => `${l.label} AED ${money(l.calc)}`).join(', ')}): ${reason}` : ''].filter(Boolean).join('\n');
        const depTo = opt.dep === 'move' ? opt.to.data : opt.dep === 'keep' ? { to_kind: 'file', reason: '' } : null;
        const res = await API.call('ra_agreement_close', { p_id: a.id, p_data: { returned_at: nm('returned_at').value, km_in: nm('km_in').value === '' ? null : Number(nm('km_in').value), fuel_in: Number(nm('fuel_in').value), damage_notes: notes, charges, credit_to: opt.credit, credit_note: opt.credit === 'adjust' ? opt.why.trim() : '', deposit_to: depTo, ...(back ? { returning_on: back, returning_note: nm('cl_back_note').value.trim() } : {}) } });
        const c = res.closing;
        CC.cache.clear(); prevDrop();
        Toast.ok(`${a.agreement_no} closed`, [charges.length ? 'A closing invoice / credit note was made.' : '', c && Number(c.credit) > 0.005 ? ({ credit: `AED ${money(c.credit)} is on the customer credit.`, deposit: `AED ${money(c.credit)} was added to the deposit.`, adjust: `The remaining AED ${money(c.credit)} was adjusted to zero.` })[c.credit_to] || '' : '',
          c && c.deposit_move ? `Deposit AED ${money(c.deposit_move.amount)} moved to ${c.deposit_move.to_no}.` : c && Number(c.deposit_held) > 0.005 ? `Deposit AED ${money(c.deposit_held)}: refund from ${dmy(c.deposit_due)}.` : ''].filter(Boolean).join(' ') || 'The final settlement statement is in the Ledger.');
        // before SQL_088 the server does not know these choices yet: as in the versions before
        if (!c) try {
          const fresh = await API.call('ra_get', { p_kind: 'agreement', p_id: a.id }), L2 = ledgerOf(fresh, 'agreement');
          if (opt.credit === 'credit' && L2.balance < -0.005) await creditFromOver(fresh, L2, { silent: true, source: charges.some(x => /early return/i.test(x.label)) ? 'early_return' : 'overpayment' });
          if (opt.dep === 'keep' && L2.deposit > 0.005) await creditKeepDeposit(fresh, L2, { silent: true });
          if (opt.credit !== 'credit' || opt.dep === 'move') Toast.warn('Closed, but not everything was moved', 'Run migrations/SQL_088.sql in Supabase, then finish it in the Deposit tab.');
        } catch (err2) { Toast.err('Closed, but the customer credit was not updated: ' + err2.message, 'Do it from the Ledger → Customer credit.'); }
        reopen(a.id, 'money');
      } catch (err) { Toast.err(err.message); }
    }
  };
  suggest();
}
// the vehicle came back after the paid period + 2 hours: extend to cover the return (whole days of 24 h from the
// paid-until time), invoice the extension, then the rental can be closed
async function closeExtend(a, ret, late) {
  const days = Math.ceil((late - 2) / 24 - 1e-9) || 1, toAt = localIso(new Date(parseTs(a.close_at).getTime() + days * 864e5)).slice(0, 16);
  const perDay = r2(Number(a.rate) / (DIV[a.rate_basis] || 1));
  if (a.pending_renewal) { Toast.warn('A renewal is waiting for payment', 'Confirm it or cancel it, then close the rental.'); return false; }
  // v104: the rate of the extension is chosen here: the agreed rate, free (AED 0 — the late return is not charged) or another day rate
  return new Promise(resolve => {
    let done = false;
    Modal.open({ title: 'Extend before closing', sub: `${esc(a.agreement_no)} · rental ended ${dmyhm(a.close_at)}`,
      body: `<div class="ra-warnbox">The vehicle is returned <b>${dmyhm(ret)}</b> — ${Math.round(late * 10) / 10} h after the end of the rental (2 h allowed).<br>Extend it to the return first, then close.</div>
        <dl class="kv"><dt>Extension</dt><dd>${dmyhm(a.close_at)} → <b>${dmyhm(toAt)}</b> · ${days} day${days === 1 ? '' : 's'} of 24 h</dd></dl>
        <div class="ra-ceopts">
          <label class="ra-ceopt"><input type="radio" name="ce_rate" value="agreed" checked><span><b>Agreed rate</b><small>${PCRAed.amt(money(perDay))} per day (AED ${money(a.rate)} per ${a.rate_basis})</small></span></label>
          <label class="ra-ceopt"><input type="radio" name="ce_rate" value="free"><span><b>Free — not charged</b><small>${PCRAed.amt('0')} · the late return is not charged (free day${days === 1 ? '' : 's'})</small></span></label>
          <label class="ra-ceopt ${S.can.rates ? '' : 'off'}"><input type="radio" name="ce_rate" value="other" ${S.can.rates ? '' : 'disabled'}><span><b>Another rate</b><small>${S.can.rates ? `${PCRAed.SYM} per day, excl. VAT` : 'Only authorised users can change the rate'}</small></span><input class="input input-sm mono" type="number" step="0.01" min="0" name="ce_other" placeholder="0.00" ${S.can.rates ? '' : 'disabled'}></label>
        </div>
        <div class="ra-cesum" id="ceSum"></div>
        <small class="muted">The extension is active at once; its invoice stays outstanding until it is paid (before or after closing).</small>`,
      foot: '<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="ceOk">Extend &amp; continue closing</button>',
      onOpen: m => {
        const pick = () => (($('[name="ce_rate"]:checked', m) || {}).value || 'agreed'), other = () => Number($('[name="ce_other"]', m).value || 0);
        const rate = () => (pick() === 'free' ? 0 : pick() === 'other' ? other() : perDay);
        const paintSum = () => { const rent = r2(days * rate()), v = vat(rent);
          $('#ceSum', m).innerHTML = PCRAed.mark(rate() === 0 ? `<span class="chip t-green">Free</span> <b>${PCRAed.amt('0.00')}</b> <small class="muted">— an invoice of ${PCRAed.amt('0')} shows the extension</small>` : `Rent ${days} × ${PCRAed.amt(money(rate()))} = AED ${money(rent)} + VAT AED ${money(v)} = <b>${PCRAed.amt(money(rent + v))}</b>`); };
        m.addEventListener('change', paintSum); m.addEventListener('input', e => { if (e.target.name === 'ce_other') { $('[name="ce_rate"][value="other"]', m).checked = true; } paintSum(); }); paintSum();
        $('#ceOk', m).onclick = async () => {
          if (pick() === 'other' && !(other() > 0)) return Toast.err('Enter the rate per day — or choose Free.');
          const data = { to_at: toAt, activate_now: true };
          if (pick() !== 'agreed') Object.assign(data, { rate: rate(), rate_basis: 'day', extras: pick() === 'free' ? [] : undefined });
          try { const r = await API.call('ra_renewal_create', { p_id: a.id, p_data: data }); done = true;
            Toast.ok(`Extended to ${dmyhm(toAt)}`, Number(r.total) ? `Invoice ${r.invoice ? r.invoice.invoice_no : ''} · AED ${money(r.total)}` : 'Free — not charged'); Modal.close(); resolve(true); } catch (e) { Toast.err(e.message); } };
      } });
    const wrap = $('#modalWrap'); const obs = new MutationObserver(() => { if (wrap.hidden) { obs.disconnect(); if (!done) resolve(false); } }); obs.observe(wrap, { attributes: true, attributeFilter: ['hidden'] });
  });
}
async function extraInvoice(a) {
  const v = await ask(`Extra charge invoice · ${a.agreement_no}`, `<label class="field"><span>Description</span><input class="input" name="label" placeholder="e.g. Delivery to Abu Dhabi"></label><div class="ra-grid2"><label class="field"><span>Amount (${PCRAed.SYM}, excl. VAT)</span><input class="input" type="number" step="0.01" name="amount"></label><label class="ra-chk" style="align-self:end"><input type="checkbox" name="vat" checked>Add 5% VAT</label></div><small class="muted">Use a negative amount for a credit.</small>`, 'Make invoice');
  if (!v || !v.label.trim() || !Number(v.amount)) return;
  await API.call('ra_invoice_add', { p_id: a.id, p_lines: [{ label: v.label.trim(), amount: Number(v.amount), vat: v.vat }] });
  Toast.ok('Invoice made'); reopen(a.id, 'money');
}

/* ---------- documents ---------- */
function saveBlob(blob, name) { const x = document.createElement('a'); x.href = URL.createObjectURL(blob); x.download = name; document.body.appendChild(x); x.click(); x.remove(); setTimeout(() => URL.revokeObjectURL(x.href), 60000); }
async function downloadInvoice(inv, a) {
  const paid = (a.payments || []).filter(p => p.invoice_id === inv.id && p.status === 'posted').reduce((s, p) => s + Number(p.amount), 0);
  return showInvoice(inv, a, inv.status === 'issued' ? paid : null);
}
// one-page agreement in a pop-up: "Include logo and footer" (default off = company letterhead), print / download
// the same document for a reservation and its rental (no "reservation" wording): one A4 page, English + Arabic terms
// options shared by every agreement print: terms and standard insurance excess (Settings), the issue dates of the
// customer's documents and the vehicle's insurance excess (live, for agreements saved before they were kept)
async function agrOpts(a) {
  const o = {};
  o.oldBalance = await oldBalanceOf(a);   // v108: old balance of earlier rentals, when it is on this rental
  o.deposit = depOf(a);   // v124: a deposit taken over from an earlier rental is named
  const cid = (a.customer || {}).id || a.customer_id, vid = (a.vehicle || {}).id || a.vehicle_id;
  if (cid || vid) { try { const x = await API.call('ra_print_extra', { p_customer: cid ? Number(cid) : null, p_vehicle: vid ? Number(vid) : null }); if (x) { o.customerExtra = x.customer || {}; if (x.insurance_excess != null) o.excess = Number(x.insurance_excess); if (x.settings && !Object.keys(S.settings || {}).length) S.settings = x.settings; } } catch (e) { /* SQL_037 not run yet */ } }
  // v123: only Reservations was opened so far → the settings are not loaded yet (own terms, standard excess, officer)
  if (!Object.keys(S.settings || {}).length && can('ra.agreements')) { try { S.settings = (await API.call('ra_agreements_list', { p_f: { view: 'today', limit: 1 } })).settings || {}; } catch (e) { /* the standard terms */ } }
  const st = settings(); o.terms = Array.isArray(st.terms) ? st.terms : null; o.excessDefault = Number(st.excess_default) || 1500;
  // issue dates still missing (SQL_037 not run, or an older saved copy): read them from the Customers Base record
  const c = Object.assign({}, a.customer || {}, o.customerExtra || {});
  if (cid && !(c.passport_issue && (c.eid_issue || !c.eid_no) && (c.dl_issue || !c.dl_no) && (c.idl_issue || !c.idl_no))) {
    try { const g = await API.call('cu_get', { p_id: Number(cid) }), cu = (g && g.customer) || {};
      o.customerExtra = Object.assign({}, o.customerExtra || {}, ...['eid_issue', 'passport_issue', 'dl_issue', 'idl_issue', 'idl_country', 'passport_country'].filter(k => cu[k]).map(k => ({ [k]: cu[k] }))); } catch (e) { /* no access to the Customers Base: saved copy only */ }
  }
  return o;
}
// Salik trips / traffic fines of a rental as a PDF list: all, paid only or unpaid only (amount, admin fee, VAT, total per line)
async function trafficPdfDialog(a, kind, filter) {
  $$('.dd.open').forEach(x => x.classList.remove('open'));
  let acc; try { acc = await API.call('ra_account', { p_id: a.id }); } catch (e) { return Toast.err(e.message); }
  const [J, lg, ar] = await Promise.all([pdfLib(), logo(), arabicFont()]);
  const what = kind === 'all' ? 'Tolls, parking & fines' : kind === 'parking' ? 'Parking' : kind === 'darb' ? 'DARB trips' : kind === 'salik' ? 'Salik trips' : 'Traffic fines', fl = { all: 'all', paid: 'paid', unpaid: 'unpaid' }[filter] || 'all';
  pdfModal(`${what} · ${esc(a.agreement_no)}`, `${fl === 'all' ? 'Paid and unpaid' : fl === 'paid' ? 'Paid only' : 'Unpaid only'} · A4`, () => (kind === 'all' ? D().trafficPdfAll(J, a, { filter: fl, account: acc, logo: lg, arabic: ar }) : D().trafficPdf(J, a, { kind, filter: fl, account: acc, logo: lg, arabic: ar })),
    `${a.agreement_no} ${what.toLowerCase()} (${fl}).pdf`);
}
async function printAgreement(a) {
  const [J, lg, ar, ao] = await Promise.all([pdfLib(), logo(), arabicFont(), agrOpts(a)]);
  let last = null;
  const officer = settings().officer || (S.me && (S.me.full_name || S.me.username)) || '';
  const make = () => { last = D().agreementPdf(J, a, Object.assign({}, ao, { brand: !!(document.getElementById('raBrand') || {}).checked, logo: lg, arabic: ar, officer })); 
    const w = document.getElementById('raOverflow'); if (w) { w.hidden = !last.overflow && last.arabic; w.textContent = !last.arabic ? 'The Arabic font could not be loaded — the Arabic text is missing from this print.' : 'The full terms do not fit legibly on one page with this content (e.g. long remarks or many drivers). Nothing was left out; please shorten the remarks or report this.'; }
    return last.doc; };
  pdfModal(`Rental agreement ${esc(a.agreement_no || a.res_no || '')}${a.version ? ` · v${a.version}` : ''}`, 'One A4 page · English and Arabic', make, `${a.agreement_no || a.res_no} rental agreement${a.version ? ' v' + a.version : ''}.pdf`,
    `<label class="ra-chk ra-brand"><input type="checkbox" id="raBrand" data-rebuild>Include logo and footer in print <small class="muted">(leave off when printing on the company letterhead)</small></label><div class="ra-warnbox" id="raOverflow" hidden></div>`);
}

/* =============================== settings =============================== */
function renderSettings(el) {
  const s = settings(), ed = S.can.settings;
  const f = (k, l, type = 'text', wide) => `<label class="field ${wide ? 'ra-wide' : ''}"><span>${l}</span><input class="input" type="${type}" ${type === 'number' ? 'step="any"' : ''} data-k="${k}" value="${esc(s[k] ?? '')}" ${ed ? '' : 'disabled'}></label>`;
  el.innerHTML = PCRAed.mark(`<div class="card ra-settings"><h3>Monthly renewals</h3><div class="ra-grid2">${f('renew_days', 'Show monthly rentals ending within (days)', 'number')}${f('officer', 'Officer name printed on agreements (empty = the signed-in user)')}</div>
    <h3>Customer e-mails</h3><div class="ra-grid2">${f('cc', 'Cc (separate with ;)', 'text', true)}${f('sign_name', 'Signature — name')}${f('sign_title', 'Signature — title')}${f('payment_text', 'How to pay (sentence in the e-mail)', 'text', true)}${f('cu_sign_name', 'Signature for reminders, offers and greetings (Customers Base)')}</div>
    <h3>Payment links (batch file for the provider)</h3><div class="ra-grid2">${f('link_days', 'Link valid for (days)', 'number')}${f('link_time', 'Expiry time (HH:MM:SS)')}${f('link_order_name', 'Order name')}${f('link_message', 'Message on the payment page')}</div>
    <h3>Mileage &amp; fuel (standard for new reservations)</h3><div class="ra-grid2">${f('km_day', 'KM allowed per 24-hour day (short-term)', 'number')}${f('km_month', 'KM allowed per 30 days (monthly)', 'number')}${f('km_rate', `Excess mileage ${PCRAed.SYM} per km (+ VAT)`, 'number')}${f('fuel_rate', `Fuel charge ${PCRAed.SYM} per 5 % missing (+ VAT)`, 'number')}${f('excess_default', `Standard insurance excess ${PCRAed.SYM} (+ VAT) — when the vehicle has none`, 'number')}</div>
    <p class="muted">A vehicle's own allowance in the Vehicles Center is used first. Each reservation and contract keeps its own copy of these terms: changing them here affects new reservations only.</p>
    <h3>Message templates (e-mail &amp; WhatsApp)</h3>
    <div class="ra-tpl"><label class="field"><span>Template</span><select class="select" id="tplKey">${Object.keys(TPL).map(k => `<option value="${k}">${esc(TPL[k][0])}</option>`).join('')}</select></label>
      <label class="field ra-wide"><span>Subject (e-mail)</span><input class="input" id="tplSubj" ${ed ? '' : 'disabled'}></label>
      <label class="field ra-wide"><span>Text</span><textarea class="input ra-msgbody" id="tplBody" rows="12" ${ed ? '' : 'disabled'}></textarea></label>
      <small class="muted ra-wide">Fields filled in automatically: {name} {agreement_no} {res_no} {vehicle} {plate} {open_at} {close_at} {returned_at} {balance} {due_list} {balance_line} {renewal_total} {last_payment} {pay_text} {docs} {phone} {sign}. ${ed ? '<button type="button" class="btn btn-xs ghost" id="tplReset">Back to the standard text</button>' : ''}</small></div>
    <h3>Rental agreement — terms and conditions</h3>
    <p class="muted">Printed on every agreement, English on the left and Arabic on the right, numbered in this order. <b>{fuel}</b>, <b>{km}</b> and <b>{excess}</b> are filled with the contract's fuel charge, excess km rate and insurance excess (the vehicle's own amount, else the standard one, else ${PCRAed.amt('1,500')}). The insurance excess term is always printed; it shows ${PCRAed.amt('0.00')} when the customer pays CDW. The print makes the terms smaller when needed, so they always fit on the one page.</p>
    <div id="raTerms" class="ra-terms"></div>
    ${ed ? '<div class="ra-terms-act"><button type="button" class="btn btn-sm ghost" id="raTermAdd">+ Add a term</button><button type="button" class="btn btn-sm ghost" id="raTermStd">Back to the standard terms</button><button type="button" class="btn btn-sm ghost" id="raTermPrev">Preview agreement</button></div>' : ''}
    <h3>Rules</h3><p class="muted">One rental day = 24 hours (days = hours ÷ 24, rounded up). Under 30 rental days = short-term (daily), 30 rental days or more = monthly. Rent = agreed rate × days ÷ 1 / 7 / 30. Allowed km: short-term = km per day × days; monthly = km per 30 days × days ÷ 30. Excess km and fuel (each 5 % or part of it) are charged at closing, plus VAT 5%. The agreed rate is kept on each reservation / contract and never follows later changes of the vehicle rates.</p>
    ${ed ? '<button class="btn btn-primary" id="raSaveSet">Save settings</button>' : ''}</div>`);
  const tpl = Object.assign({}, s.tpl || {});
  const tk = $('#tplKey', el), ts = $('#tplSubj', el), tb = $('#tplBody', el);
  const showTpl = () => { const t = tplOf(tk.value); ts.value = (tpl[tk.value] || {}).subject || t.subject; tb.value = (tpl[tk.value] || {}).body || t.body; };
  const keepTpl = () => { const d = TPL[tk.value]; const x = {}; if (ts.value !== d[1]) x.subject = ts.value; if (tb.value !== d[2]) x.body = tb.value; if (Object.keys(x).length) tpl[tk.value] = x; else delete tpl[tk.value]; };
  let lastKey = tk.value; showTpl();
  tk.onchange = () => { const k = tk.value; tk.value = lastKey; keepTpl(); tk.value = k; lastKey = k; showTpl(); };
  const rs = $('#tplReset', el); if (rs) rs.onclick = () => { delete tpl[tk.value]; showTpl(); };
  // terms editor
  const std = D().TERMS_DEFAULT;
  let terms = D().withExcess(Array.isArray(s.terms) && s.terms.length ? s.terms : std).map(t => ({ en: t.en || '', ar: t.ar || '' }));
  const tbox = $('#raTerms', el);
  const paintTerms = () => {
    tbox.innerHTML = PCRAed.mark(terms.map((t, i) => `<div class="ra-term" data-ti="${i}"><span class="ra-term-n">${i + 1}</span>
      <textarea class="input" data-ten="${i}" rows="3" placeholder="English" ${ed ? '' : 'disabled'}>${esc(t.en)}</textarea>
      <textarea class="input" data-tar="${i}" rows="3" dir="rtl" lang="ar" placeholder="العربية" ${ed ? '' : 'disabled'}>${esc(t.ar)}</textarea>
      ${ed ? `<span class="ra-term-btns"><button type="button" class="btn btn-xs ghost" data-tup="${i}" ${i ? '' : 'disabled'} title="Move up">↑</button><button type="button" class="btn btn-xs ghost" data-tdown="${i}" ${i < terms.length - 1 ? '' : 'disabled'} title="Move down">↓</button><button type="button" class="btn btn-xs ghost" data-tdel="${i}" title="Remove">×</button></span>` : ''}</div>`).join('')
      || '<p class="muted">No terms — the standard terms are printed.</p>');
  };
  paintTerms();
  tbox.addEventListener('input', e => { const t = e.target; if (t.dataset.ten != null) terms[+t.dataset.ten].en = t.value; if (t.dataset.tar != null) terms[+t.dataset.tar].ar = t.value; });
  tbox.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.tdel != null) { if ((terms[+d.tdel].en || terms[+d.tdel].ar) && !confirm(`Remove term ${+d.tdel + 1}?`)) return; terms.splice(+d.tdel, 1); }
    if (d.tup != null) { const i = +d.tup; [terms[i - 1], terms[i]] = [terms[i], terms[i - 1]]; }
    if (d.tdown != null) { const i = +d.tdown; [terms[i + 1], terms[i]] = [terms[i], terms[i + 1]]; }
    paintTerms();
  });
  const ta = $('#raTermAdd', el); if (ta) ta.onclick = () => { terms.push({ en: '', ar: '' }); paintTerms(); const n = tbox.querySelector(`[data-ten="${terms.length - 1}"]`); if (n) { n.scrollIntoView({ block: 'center' }); n.focus(); } };
  const tsd = $('#raTermStd', el); if (tsd) tsd.onclick = () => { if (!confirm('Replace the list with the standard terms? Your changes are lost when you save.')) return; terms = std.map(t => ({ ...t })); paintTerms(); };
  const termsValue = () => { const list = terms.map(t => ({ en: t.en.trim(), ar: t.ar.trim() })).filter(t => t.en || t.ar); return JSON.stringify(list) === JSON.stringify(std) ? null : list; };
  const tp = $('#raTermPrev', el); if (tp) tp.onclick = async () => {
    const [J, lg, ar] = await Promise.all([pdfLib(), logo(), arabicFont()]);
    const sample = { agreement_no: 'CNo-PREVIEW', open_at: localIso(new Date()), close_at: addDays(localIso(new Date()), 1), rate_basis: 'day', rate: 100, deposit: 1000, customer: { name: 'SAMPLE CUSTOMER' }, vehicle: { make: 'SAMPLE', model: 'CAR', plate: 'A 12345' }, extras: [] };
    pdfModal('Agreement preview · terms', 'One A4 page · sample data', () => D().agreementPdf(J, sample, { terms: termsValue() || std, excessDefault: Number(($('[data-k="excess_default"]', el) || {}).value) || 1500, arabic: ar, logo: lg, officer: settings().officer || '' }).doc, 'agreement preview.pdf');
  };
  const b = $('#raSaveSet', el);
  if (b) b.onclick = async () => { keepTpl(); const v = Object.assign({}, S.settings, { tpl, terms: termsValue() }); $$('[data-k]', el).forEach(i => { v[i.dataset.k] = i.type === 'number' ? Number(i.value || 0) : i.value.trim(); }); try { S.settings = await API.call('ra_settings_save', { p_value: v }); Toast.ok('Settings saved'); } catch (e) { Toast.err(e.message); } };
}

/* =============================== boot =============================== */
async function boot() {
  API.onExpired = () => { API.clearSession(); location.replace(ROOT + '?expired=1&next=' + encodeURIComponent('rentals/' + location.hash)); };
  try { API.init(); } catch (e) { return Toast.err(e.message); }
  const s = API.loadSession();
  if (!s || !s.token) { location.replace(ROOT + '?next=' + encodeURIComponent('rentals/' + location.hash)); return; }
  const toLogin = () => location.replace(ROOT + '?next=' + encodeURIComponent('rentals/' + location.hash));
  S.me = await API.fastSession(toLogin);
  if (!S.me) { API.clearSession(); toLogin(); return; }
  if (!can('ra.reservations') && !can('ra.agreements')) { location.replace(ROOT + '?denied=ra'); return; }
  $('#app').hidden = false;
  ctLoad();   // invoice categories added by users (names in the ledger)
  if (global.PCRCustomerForm) global.PCRCustomerForm.init(S.me);   // the Customers Base forms, opened from here
  await Shell.mount(/reservations/.test(location.hash) ? 'rs' : 'ra', S.me);
  if (global.PCR.RaWeb && can('ra.reservations')) global.PCR.RaWeb.init({ Side, open: (id, t) => { if (!/reservations/.test(location.hash)) location.hash = '#/reservations'; openRes(id, t); }, changed: async () => { S.resAll = null; if (/reservations/.test(location.hash) && $('#resTable')) { await loadRes(); renderRes($('#view-reservations')); } } });   // v126: website reservations
  try { if (localStorage.getItem('dw_side') === 'collapsed') $('#app').classList.add('collapsed'); } catch (e) { /* */ }
  // Reservations and Rentals are two sections: the menu shows only the one in use
  $('#newResBtn').hidden = !can('ra.reservations', 'add');
  $('#newResBtn').addEventListener('click', () => resForm(null).catch(e => Toast.err(e.message)));
  window.addEventListener('hashchange', () => { Panel.close(); route(); });
  Theme.bindButton($('#themeBtn'));
  $('#refreshBtn').addEventListener('click', () => { S.res = null; S.agr = null; route(true); });
  $('#sideCollapse').addEventListener('click', () => { const c = $('#app').classList.toggle('collapsed'); try { localStorage.setItem('dw_side', c ? 'collapsed' : ''); } catch (e) { /* */ } });
  $('#menuBtn').addEventListener('click', () => $('#app').classList.toggle('menu-open'));
  $('#nav').addEventListener('click', () => $('#app').classList.remove('menu-open'));
  if (can('ra.reservations') && !location.hash.startsWith('#/reservations')) loadRes().catch(() => {});
  if (can('ra.agreements')) setTimeout(() => { if (!DP.d) API.call('ra_deposits_list', {}).then(d => { DP.d = d; depCount(d); }).catch(() => {}); }, 2500);
  if (can('ra.payments')) { payCount(false); setInterval(() => { if (!document.hidden) payCount(true); }, 60000); }   // side by side with the page data
  const b = $('#boot'); if (b) { b.classList.add('out'); setTimeout(() => b.remove(), 350); }   // the page shows skeletons while it loads
  await route();
}
document.addEventListener('DOMContentLoaded', boot);
})(window);
