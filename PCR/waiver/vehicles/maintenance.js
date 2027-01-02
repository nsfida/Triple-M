/* =====================================================================
   PRS · Vehicles Center · Maintenance (v116, SQL_081)
   Service status of every car, customer mileage and messages, completing work orders, Caryaati imports, reports.
   The service rule lives in one place: PCR.Service (core.js) = vc.service_calc (database).
   ===================================================================== */
(function (global) {
'use strict';
const { U, API, $, $$, icon, Toast, Modal, DataTable, Exporter, Libs, Skel, Service, Brand } = global.PCR;
const { App, State, V, Views, Drawer, WO, R, RegRent, Hist, can, gen, chipsHtml, STATUS, WO_STATUS, WO_TYPES, Side } = global.VC;
const esc = U.esc, km = n => (n == null || n === '' ? '—' : `${U.int(n)} km`);
const cno = x => (x ? 'CNo ' + String(x).replace(/^CNo-?/i, '') : '');
/** now in the UAE, for a datetime-local field, whatever the clock zone of the PC is */
const nowAE = () => new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Dubai' }).slice(0, 16).replace(' ', 'T');
const msg = e => String(e && e.message || e).replace(/^.*?(CHECK_KM|ALREADY|OLDER|OPEN_ORDER): /, '');

const FOLLOW = {
  none: ['Not contacted', 'slate'], unconfirmed: ['Sent? Confirm', 'amber'], awaiting: ['Awaiting mileage', 'blue'], not_due: ['Mileage received', 'green'], required: ['Service required', 'rose'], order: ['Order created', 'violet']
};
const HSTATE = { conflict: ['Conflict', 'rose'], review: ['To check', 'amber'], stale: ['Not current', 'amber'], old: ['Old data', 'slate'] };
const SRC = { manual: 'entered by hand', csv: 'CSV', import: 'Caryaati report', service: 'work order', handover: 'rental handover', contract_close: 'rental closed', exchange_return: 'exchange (returned)', exchange_out: 'exchange (given)', customer: 'customer', collection: 'collection', correction: 'corrected' };
const KIND = { mileage: 'Mileage request', followup: 'Mileage reminder', appointment: 'Service appointment', collection: 'Car collection', replacement: 'Replacement car', completed: 'Service completed', cancelled: 'Appointment cancelled' };
const VIA = { whatsapp: 'WhatsApp', email: 'E-mail' };

// message texts: *bold*, {fields}. A line whose field has no value is left out, so nothing unfilled is ever sent.
// They can be changed in Maintenance → Messages (vc.settings "maint_messages").
const WORDS = {
  mileage: { subj: 'Vehicle Mileage Update – {plate}', body: 'We hope you are enjoying your *{vehicle}* (*{plate}*).\n\nTo keep the car safe and plan its next service on time, kindly send us its *current mileage*. A photo of the dashboard is enough.' },
  followup: { subj: 'Reminder: Vehicle Mileage Update – {plate}', body: 'This is a kind reminder to send us the *current mileage* of your *{vehicle}* (*{plate}*).\n\nWe need it to plan the service of the car on time. A photo of the dashboard is enough.' },
  appointment: { subj: 'Service appointment – {plate}', body: 'Your *{vehicle}* (*{plate}*) is due for its service.\n\nThe service is planned for *{date}*.\nWorkshop: *{workshop}*.\nWorkshop contact: {contact}.\nPlease take the car to the workshop at the agreed time. Your work order number is *{order}*.\n\nIf the time does not suit you, kindly let us know.' },
  collection: { subj: 'Collection of your car for service – {plate}', body: 'Your *{vehicle}* (*{plate}*) is due for its service. Our driver will collect the car from you.\n\nPlanned date: *{date}*.\n\nKindly confirm the *time and place* that suit you, and please take your belongings out of the car.' },
  replacement: { subj: 'Replacement car during the service – {plate}', body: 'While your *{vehicle}* (*{plate}*) is in service, we will give you a *replacement car*, so you can keep driving.\n\nPlanned date: *{date}*.\n\nKindly confirm the *time and place* for the exchange. Your rental contract stays the same.' },
  completed: { subj: 'Service completed – {plate}', body: 'The service of your *{vehicle}* (*{plate}*) is completed.\n\nMileage at the service: *{km}*.\nNext service at: *{next}*.\n\nThank you for your help and for driving with us.' },
  cancelled: { subj: 'Service appointment cancelled – {plate}', body: 'The service appointment of your *{vehicle}* (*{plate}*) is cancelled. You do not need to do anything.\n\nWe will contact you when a new date is planned.' }
};

/** a question inside an open dialog (the form behind it stays as it is) */
function ask(m, text, yes = 'Yes, it is right') {
  return new Promise(res => {
    const old = $('.mt-ask', m); if (old) old.remove();
    const d = document.createElement('div'); d.className = 'mt-ask notice amber';
    d.innerHTML = PCRAed.mark(`${icon('alert')}<span class="grow">${esc(text)}</span><button type="button" class="btn btn-xs" data-n>No</button><button type="button" class="btn btn-xs btn-primary" data-y>${esc(yes)}</button>`);
    const foot = $('.vc-foot, .m-foot', m); foot.parentNode.insertBefore(d, foot);
    $('[data-n]', d).onclick = () => { d.remove(); res(false); }; $('[data-y]', d).onclick = () => { d.remove(); res(true); };
    $('[data-y]', d).focus();
  });
}

const M = global.VCMaint = {
  rows: new Map(), imports: [], sent: 0, err: null, hist: null, ask,
  /* ------------------------------ data ------------------------------ */
  async load() {
    if (!State.user && !API.token) return;
    try { const d = await API.call('vc_maint_data', { p_vehicle: null }); this.rows = new Map((d.rows || []).map(r => [r.id, r])); this.imports = d.imports || []; this.sent = d.sent || 0; this.err = null; this.hist = null; }
    catch (e) { this.err = /vc_maint_data|schema cache/i.test(e.message) ? 'Run migrations/SQL_081.sql in Supabase first.' : e.message; }
  },
  stale(id) {
    clearTimeout(this._t); (this._ids = this._ids || new Set()).add(id);
    this._t = setTimeout(async () => { const ids = [...this._ids]; this._ids.clear(); if (this.err) return; for (const x of ids) await this.reload(x); this.repaint(); }, 60);
  },
  async reload(id) { try { const d = await API.call('vc_maint_data', { p_vehicle: id }); this.rows.delete(id); (d.rows || []).forEach(r => this.rows.set(r.id, r)); } catch (e) { /* the list keeps the last line */ } },
  repaint() { if (State.view === 'maintenance') Views.maintenance.update($('#view-maintenance')); if (Drawer.id && Drawer.tab === 'service') this.profile(Drawer.id); App.badges(); },
  row(v) { return this.rows.get(v.id) || {}; },
  /** v118: a new car — no service yet, the first one was set automatically */
  isFirst(v) { return !v.last_service_km && !v.last_service_date && v.next_service_km && +v.next_service_km === +gen().first_service_km; },
  /** the customer's number is there but it cannot be a WhatsApp number (a digit typed after it …) */
  badNum(v) { const h = this.holder(v), n = h.mobile || h.mobile_raw; return !!n && ['ok', 'old'].includes(h.state) && !global.PCR.Contact.phone(n).ok; },
  holder(v) { return (this.rows.get(v.id) || {}).holder || { state: 'none' }; },
  wo(v) { return (State.wos || []).filter(w => w.vehicle_id === v.id && w.active).sort((a, b) => (b.wo_type === 'service') - (a.wo_type === 'service'))[0]; },
  /** save → take the vehicle and the order over, refresh what shows them */
  took(r) { if (r.work_order) WO.replace(r.work_order); if (r.vehicle) { App.vehicleChanged(r.vehicle); if (Drawer.id === r.vehicle.id) Drawer.loadEvents(); } },

  /* ------------------------------ pieces ------------------------------ */
  age(v) { const d = v.odometer_date ? -V.daysTo(v.odometer_date) : null; return d == null ? '' : d <= 0 ? 'today' : `${d} day${d === 1 ? '' : 's'} old`; },
  kmHtml(v) { if (!v.odometer) return '<span class="muted">—</span>'; const d = v.odometer_date ? -V.daysTo(v.odometer_date) : null; return `<span class="amt">${U.int(v.odometer)}</span><span class="cell-sub ${d > 30 ? 'mt-old' : ''}" title="${esc(SRC[this.row(v).km_source] || '')}">${this.age(v) || 'no date'}</span>`; },
  holderHtml(v) {
    const h = this.holder(v); if (!h.name) return '<span class="muted">—</span>';
    const s = HSTATE[h.state];
    return `<div class="cell-main vc-ell" title="${esc(h.name)}">${esc(U.titleCase ? U.titleCase(h.name) : h.name)}</div><span class="cell-sub">${esc(cno(h.ref)) || 'no contract no.'}${h.source === 'prs' ? ' · PRS' : ''}${s ? ` <button type="button" class="chip sm t-${s[1]} mt-chk" data-mt="check:${v.id}" title="${esc(h.why || '')}">${s[0]}</button>` : ''}${this.badNum(v) ? ` <button type="button" class="chip sm t-rose mt-chk" data-mt="msg:${v.id}" title="${esc('+' + (h.mobile || h.mobile_raw))} — press to correct it">Wrong number</button>` : ''}</span>`;
  },
  contactHtml(v) {
    const h = this.holder(v), CT = global.PCR.Contact, n = h.mobile || h.mobile_raw, p = n && CT.phone(n);
    return [n ? (p.ok ? esc(CT.show(n)) : `<span class="ct-wrongtxt mono">${CT.html(n, p)}</span> <span class="chip sm t-rose">${esc(p.why)}</span> <button type="button" class="btn btn-xs" data-mt="num:${v.id}">Correct</button>`) : `<span class="muted">no number</span> <button type="button" class="btn btn-xs" data-mt="num:${v.id}">Add</button>`, h.email ? esc(U.emailTo(h.email)) : ''].filter(Boolean).join(' · ');
  },
  async fixNumber(v) { const h = this.holder(v), n = await global.PCR.Contact.whatsapp({ number: h.mobile || h.mobile_raw, customerId: h.customer_id, name: h.name, email: h.email, where: 'Maintenance' }); if (n) setTimeout(() => this.stale(v.id), 700); },
  /* v119 · how much this customer drives a day → when the next service is expected.
     Start = the day and mileage the customer got THIS car (PRS rental / exchange, Caryaati contract, a reading of that day, or
     entered by hand); km a day = (mileage now − start) ÷ days; expected day = last reading + (next service − mileage) ÷ km a day.
     v124 · after an exchange the km a day of the car(s) before (use.prev, same customer and contract) are used until this car has
     7 days of its own; the two are added together (by = 'prev').
     The figures come from the database (vc.usage); fc() repeats the sum for a mileage that is being typed. */
  use(v) { return this.row(v).use || {}; },
  fc(v, o = {}) {
    const u = this.use(v), ms = x => { const t = Date.parse(String(x || '').slice(0, 16) + 'Z'); return Number.isFinite(t) ? t : null; }, n = x => (x === '' || x == null || !Number.isFinite(+x) ? null : +x);
    const skm = o.skm !== undefined ? n(o.skm) : n(u.start_km), sat = ms(o.sat !== undefined ? o.sat : u.start_at), kmN = n(o.km) ?? n(u.km), at = ms(o.km ? o.at : u.at), next = n(v.next_service_km);
    const f = { start: skm, sat, km: kmN, at, next, car: n(u.car_day), src: u.start_src, state: 'ok' };
    if (skm != null && sat != null && kmN != null && at != null) { f.days = (at - sat) / 864e5; f.used = kmN - skm; if (f.days >= 1) f.per = f.used / f.days; }
    f.state = this.holder(v).state === 'none' ? 'none' : skm == null ? 'start' : kmN == null ? 'reading' : f.used < 0 ? 'below' : f.days < 1 ? 'short' : f.per > 1000 ? 'high' : f.per <= 0 ? 'still' : 'ok';
    const pv = u.prev && +u.prev.days >= 1 && !['none', 'below', 'high'].includes(f.state) && !(f.days >= 7) ? u.prev : null;
    if (pv) { f.prev = pv; f.rate = f.days >= 1 ? (+pv.km + f.used) / (+pv.days + f.days) : +pv.per_day; if (!(f.rate > 0)) f.prev = null; }
    const own = f.prev && kmN == null && skm != null && skm >= (n(v.odometer) || 0);   // just given: from the exchange itself
    const k = own ? skm : kmN ?? n(v.odometer), t = own ? sat : at ?? ms(v.odometer_date && v.odometer_date + 'T12:00'), per = f.prev ? f.rate : f.state === 'ok' ? f.per : f.car; f.rate = per;
    if (next && k != null) { f.left = next - k; f.by = f.prev ? 'prev' : f.state === 'ok' ? 'customer' : f.car ? 'car' : null; if (f.left <= 0) f.due = null; else if (per > 0 && t != null && f.left / per < 1500) { f.due = new Date(t + Math.ceil(f.left / per) * 864e5); f.iso = f.due.toISOString().slice(0, 10); } }
    return f;
  },
  fcDays(f) { return f.due ? Math.round((f.due - Date.parse(nowAE().slice(0, 10) + 'T00:00Z')) / 864e5) : null; },
  fcHtml(v, f, edit) {
    const d = this.fcDays(f), day = x => U.fmtDate(new Date(x).toISOString().slice(0, 10)), h = this.holder(v), late = f.left != null && f.left <= 0;
    const tone = late ? 'rose' : d == null ? 'slate' : d <= 7 ? 'rose' : d <= 21 ? 'amber' : 'green';
    const why = { none: 'No customer has this car now.', start: 'The mileage when this customer got the car is not known.', reading: 'No mileage of this customer yet: enter it when he tells you.', short: 'Less than one day with this customer.', still: 'The car has not moved since the start.', below: 'The mileage is lower than at the start of the rental.', high: 'More than 1,000 km a day — check the mileage or the start.' }[f.state];
    const main = !f.next ? ['Next service', 'Not set', 'Set the schedule to see a date'] : late ? ['Next service', 'Due now', `${U.int(-f.left)} km over ${km(f.next)}`] : f.due ? ['Next service expected', day(f.due), `${d < 0 ? 'the day has passed — ask for the mileage' : d === 0 ? 'today' : `in ${U.plural(d, 'day')}`} · at ${km(f.next)}`] : ['Next service', `at ${km(f.next)}`, f.left != null ? `${U.int(f.left)} km left` : 'no mileage yet'];
    return `<div class="fc t-${tone}"><div class="fc-m"><small>${main[0]}</small><b>${main[1]}</b><em>${main[2]}</em></div>
      <div class="fc-g">${[['With the customer since', f.sat != null && f.state !== 'none' ? day(f.sat) : '—'], ['Mileage then', f.start != null ? U.int(f.start) : '—'], ['Driven', f.used != null && f.used >= 0 ? `${U.int(f.used)} km` : '—'], ['Km a day', f.prev ? `${U.int(Math.round(f.rate))}` : f.state === 'ok' ? U.int(Math.round(f.per)) : f.car ? `${U.int(Math.round(f.car))} *` : '—']].map(([a, b]) => `<span><small>${a}</small><b>${b}</b></span>`).join('')}</div>
      <p>${f.prev ? `<b>${esc(h.name || 'This customer')}</b>${h.ref ? ` (${esc(h.ref)})` : ''} drove ${U.int(Math.round(f.prev.per_day))} km a day with <span class="plate">${esc(f.prev.plates)}</span> before the exchange (${U.int(f.prev.km)} km in ${U.plural(Math.max(1, Math.round(f.prev.days)), 'day')}).${f.days >= 1 ? ` With the ${U.plural(Math.max(1, Math.round(f.days)), 'day')} of this car: ${U.int(Math.round(f.rate))} km a day.` : ''}${f.left > 0 ? ` ${U.int(f.left)} km left ÷ ${U.int(Math.round(f.rate))} km a day.` : ''}` : f.state === 'ok' ? `${U.plural(Math.max(1, Math.round(f.days)), 'day')} of use by ${esc(h.name || 'this customer')}${f.days < 4 ? ' — a short time, the date can still move' : ''}. ${f.left > 0 ? `${U.int(f.left)} km left ÷ ${U.int(Math.round(f.per))} km a day.` : ''}` : `${why}${f.due ? ` The date uses the average of the car: ${U.int(Math.round(f.car))} km a day (*).` : ''}`}${edit && f.state !== 'none' && can('vc.maintenance', 'edit') ? ` <button type="button" class="btn btn-xs" data-mt="start:${v.id}">${f.start == null ? 'Enter the start mileage' : 'Change the start'}</button>` : ''}</p></div>`;
  },
  /** the mileage and day this customer got the car */
  startForm(v) {
    const u = this.use(v), h = this.holder(v), s = { hand: 'Entered by hand', rental: 'From the PRS rental', caryaati: 'From the Caryaati contract', reading: 'From the mileage log' }[u.start_src];
    Side.open({ ico: 'gauge', title: 'Start of this rental', sub: `<span class="plate"><i>${esc(v.plate_code || '')}</i>${esc(v.plate_no || '')}</span>${esc(h.name || '')}${h.ref ? ' · ' + esc(cno(h.ref)) : ''}`,
      body: `<div class="panel"><h4>${icon('calendar')}When the customer got this car</h4><div class="form-grid" style="grid-template-columns:1fr 1fr"><label class="field"><span>Day and time *</span><input class="input" type="datetime-local" id="usAt" value="${esc(String(u.start_at || h.since || '').slice(0, 16))}"></label><label class="field"><span>Mileage then (km) *</span><input class="input" type="number" min="0" id="usKm" value="${u.start_km ?? ''}"></label></div>
        <p class="muted small">${s ? s + '. ' : ''}After an exchange, use the day the customer got this car, not the first day of the contract.</p></div><div id="usFc"></div>`,
      foot: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="usGo">${icon('check')}Save</button>`,
      onOpen: m => {
        const live = () => { $('#usFc', m).innerHTML = PCRAed.mark(this.fcHtml(v, this.fc(v, { skm: $('#usKm', m).value, sat: $('#usAt', m).value }))); }; $('#usKm', m).oninput = live; $('#usAt', m).oninput = live; live();
        $('#usGo', m).onclick = async () => { const b = $('#usGo', m), k = $('#usKm', m).value, t = $('#usAt', m).value; if (k === '' || !t) return Toast.warn('Enter the day and the mileage'); b.disabled = true;
          try { await API.call('vc_use_start_set', { p_vehicle: v.id, p_data: { km: k, at: t } }); Side.close(); await this.reload(v.id); this.repaint(); if (Drawer.id === v.id) Drawer.loadEvents(); const f = this.fc(v); Toast.ok('Saved', f.due ? `Next service expected on ${U.fmtDate(f.iso)}` : ''); } catch (e) { b.disabled = false; Toast.err('Not saved', e.message); } };
      } });
  },
  /** v118: what is worth knowing about this car now — each line can be acted on. d = profile data (readings) when it is loaded */
  remarkList(v, d) {
    const h = this.holder(v), r = this.row(v), w = this.wo(v), out = [], g = gen(), add = (t, ic, b, s, act) => out.push([t, ic, b, s, act]);
    const btn = (a, l) => `<button type="button" class="btn btn-xs" data-mt="${a}:${v.id}">${l}</button>`, edit = can('vc.maintenance', 'edit');
    if (this.isFirst(v)) add('teal', 'car', `New car — first service at ${km(v.next_service_km)}`, v.odometer ? `Set automatically. ${v.svc.left < 0 ? 'The mileage is above it: if the car was already serviced, enter the last service.' : 'If it was already serviced, enter the last service.'}` : 'Set automatically because no mileage and no service are recorded.', edit ? btn('sched', 'Last service') : '');
    if (v.svc.state === 'setup') add('amber', 'calendar', 'No service schedule', `The car has ${km(v.odometer)} and no service is recorded. Enter the last service or the next one.`, edit ? btn('sched', 'Set schedule') : '');
    const age = v.odometer_date ? -V.daysTo(v.odometer_date) : null;
    if (v.odometer && (age == null || age > 30)) add('amber', 'gauge', age == null ? 'The mileage has no date' : `The mileage is ${age} days old`, h.name ? 'Ask the customer for a photo of the dashboard.' : 'Read it from the car.', h.name && this.canSend(v) ? btn('msg', 'Ask the customer') : edit ? btn('km', 'Enter mileage') : '');
    // v119: the expected service date (this customer's use)
    const f = this.fc(v), fd = this.fcDays(f);
    if (f.state === 'start' && v.next_service_km) add('sky', 'gauge', 'Mileage at the start of the rental is missing', `With it PRS works out how much ${esc(h.name || 'the customer')} drives a day and when the service is due.`, edit ? btn('start', 'Enter it') : '');
    else if (fd != null && fd <= 14 && !Service.isDue(v.svc)) add(fd <= 7 ? 'rose' : 'amber', 'calendar', fd < 0 ? 'The expected service day has passed' : `Service expected on ${U.fmtDate(f.iso)}`, fd < 0 ? `By the usual use the car is at about ${km(this.use(v).now_km)} now. Ask for the mileage.` : `${U.int(f.left)} km left, about ${U.int(Math.round(f.rate))} km a day${f.prev ? ` (${esc(h.name || 'the customer')} with the car before)` : ''}.`, this.canSend(v) ? btn('msg', 'Ask the customer') : '');
    if (this.badNum(v)) add('rose', 'whatsapp', 'The WhatsApp number of the customer is wrong', `+${esc(h.mobile || h.mobile_raw)} — ${esc(global.PCR.Contact.phone(h.mobile || h.mobile_raw).why)}`, btn('num', 'Correct'));
    if (r.follow === 'awaiting' && r.msg) { const n = Math.floor((Date.now() - new Date(r.msg.at)) / 864e5); if (n >= 2) add('blue', 'clock', `Waiting ${n} days for the mileage`, 'The customer did not answer the last message.', this.canSend(v) ? btn('msg', 'Send a reminder') : ''); }
    if (Service.isDue(v.svc) && !w) add(v.svc.state === 'soon' ? 'amber' : 'rose', 'wrench', Service.text(v.svc), 'No work order is open for it.', can('vc.workorders', 'add') ? btn('new', 'New work order') : '');
    if (w && w.due_on && V.daysTo(w.due_on) < 0) add('rose', 'wrench', `Work order ${esc(w.wo_no)} is past its date`, `It was planned for ${U.fmtDate(w.due_on)}${w.vendor ? ' at ' + esc(w.vendor) : ''}.`, `<button type="button" class="btn btn-xs" data-mt="wo:${w.id}">Open</button>`);
    const rg = v.reg_expiry_date ? V.daysTo(v.reg_expiry_date) : null;
    if (rg != null && rg <= (+g.reg_alert_days || 30)) add(rg < 0 ? 'rose' : 'amber', 'idcard', rg < 0 ? `Registration expired ${-rg} days ago` : `Registration expires in ${rg} days`, Service.isDue(v.svc) ? 'The passing test and the service can be done in one visit.' : `Valid until ${U.fmtDate(v.reg_expiry_date)}.`, '');
    if (!v.salik_tag_id && v.active) add('rose', 'tag', 'No Salik tag', 'The car cannot be rented until the tag is added.', '');
    if (+v.fines_amount > 0) add('slate', 'receipt', `${U.int(v.fines_count || 0)} traffic fine(s) · ${g.currency} ${U.money(v.fines_amount)}`, 'From the last RTA report.', '');
    return out;
  },
  remarksHtml(v, d) { const l = this.remarkList(v, d); return l.length ? `<div class="mt-rm">${l.map(([t, ic, b, s, act]) => `<div class="mt-rmi t-${t}"><i>${icon(ic)}</i><span class="grow"><b>${b}</b><small>${s}</small></span>${act || ''}</div>`).join('')}</div>` : `<p class="muted small">${icon('check')} Nothing to do for this car now.</p>`; },
  notesHtml(d) { return (d.notes || []).length ? `<div class="mt-notes">${d.notes.map(n => `<div><b>${esc(n.username || '')}</b> <small class="muted">${U.fmtTS(n.at)}</small><p>${esc(n.summary)}</p></div>`).join('')}</div>` : '<p class="muted small">No remarks yet.</p>'; },
  followHtml(v) { const r = this.row(v), f = FOLLOW[r.follow] || FOLLOW.none, d = r.follow === 'awaiting' || r.follow === 'unconfirmed' ? r.msg && r.msg.at : r.reply && (r.follow === 'required' || r.follow === 'not_due') ? r.reply.at : null;
    return `${r.follow === 'unconfirmed' ? `<button type="button" class="chip sm t-amber mt-chk" data-mt="sent:${v.id}" title="Opened in ${VIA[r.msg.via]} by ${esc(r.msg.by || '')} — was it sent?">${f[0]}</button>` : `<span class="chip sm t-${f[1]}">${f[0]}</span>`}${d ? `<span class="cell-sub">${R.ago(d)}${r.reply && r.follow !== 'awaiting' && r.follow !== 'unconfirmed' ? ' · ' + km(r.reply.km) : ''}</span>` : ''}`; },
  canSend(v) { const h = this.holder(v); return can('vc.maint_contact', 'edit') && ['ok', 'old'].includes(h.state) && !h.hidden; },
  why(v) { const h = this.holder(v); return !can('vc.maint_contact', 'edit') ? 'You have no permission to message customers' : h.state === 'none' ? 'No customer has this car' : !['ok', 'old'].includes(h.state) ? (h.why || 'The customer must be checked first') : 'The contact is hidden for you'; },
  acts(v) {
    const w = this.wo(v), ok = this.canSend(v), h = this.holder(v);
    return `<div class="mt-acts"><button class="icon-btn sm ghost" data-mt="msg:${v.id}" ${ok ? '' : 'disabled'} title="${ok ? `Message ${esc(h.name)}` : esc(this.why(v))}">${icon('whatsapp')}</button>
      ${can('vc.maintenance', 'edit') ? `<button class="icon-btn sm ghost" data-mt="km:${v.id}" title="Enter the mileage">${icon('gauge')}</button>` : ''}
      ${w ? `<button class="btn btn-xs" data-mt="wo:${w.id}" title="${esc(w.title)}">${esc(w.wo_no)}</button>` : can('vc.workorders', 'add') ? `<button class="btn btn-xs" data-mt="new:${v.id}" title="Open a work order">${icon('plus')}Order</button>` : ''}</div>`;
  },
  /** every small action of this module: data-mt="action:id" */
  act(a, id) {
    const v = State.byId.get(id);
    if (a === 'num') return this.fixNumber(v); if (a === 'msg') return this.message(v); if (a === 'km') return this.enterKm(v); if (a === 'new') return WO.edit(null, id); if (a === 'wo') return WO.edit(id);
    if (a === 'check') return this.check(v); if (a === 'sent') return this.confirmSent(this.row(v).msg, v); if (a === 'sched') return this.schedule(v); if (a === 'fix') return this.correct(v);
    if (a === 'start') return this.startForm(v); if (a === 'done') return this.complete(id); if (a === 'open') return Drawer.open(id, 'service');
  },

  /** the last readings under a small form, so the new one can be compared */
  mini(v) {
    setTimeout(async () => { const b = $('#mtMini'); if (!b) return; try { const d = await API.call('vc_maint_profile', { p_vehicle: v.id }); if ($('#mtMini') !== b) return; b.innerHTML = PCRAed.mark(d.readings.length ? `<table class="tbl"><tbody>${d.readings.slice(0, 8).map(x => `<tr class="${x.applied ? '' : 'mt-off'}"><td class="nowrap">${U.fmtDate(x.read_at)}</td><td class="right"><b>${U.int(x.km)}</b></td><td>${esc(SRC[x.source] || x.source)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted small">No readings yet.</p>'); } catch (e) { b.innerHTML = ''; } }, 0);
    return `<div class="panel"><h4>${icon('info')}Good to know</h4>${this.remarksHtml(v)}</div><div class="panel"><h4>${icon('history')}Service &amp; last readings</h4><dl class="kv"><dt>Service</dt><dd>${Service.chip(v.svc, true)}</dd><dt>Last service</dt><dd>${v.last_service_km ? `${km(v.last_service_km)}${v.last_service_date ? ' · ' + U.fmtDate(v.last_service_date) : ''}` : '—'}</dd><dt>Next service</dt><dd>${km(v.next_service_km)}</dd></dl><div id="mtMini" class="mt-tbl mt-sm">${Skel ? Skel.table(3) : ''}</div></div>`;
  },

  /* ------------------------------ mileage ------------------------------ */
  enterKm(v, src) {
    const h = this.holder(v), has = h.state !== 'none';
    Side.open({ ico: 'gauge', title: 'Enter the mileage', sub: `<span class="plate"><i>${esc(v.plate_code || '')}</i>${esc(v.plate_no || '')}</span>${esc(V.title(v))} · recorded ${km(v.odometer)}${v.odometer_date ? ` (${U.fmtDate(v.odometer_date)})` : ''}`,
      body: `<div class="panel"><h4>${icon('gauge')}Reading</h4><div class="field"><span>Where is it from</span><div class="rr-seg mt-seg" id="kmSrc">${[['customer', 'Customer told us'], ['collection', 'At collection'], ['manual', 'Read by us']].map(([k, l]) => `<button type="button" data-s="${k}" ${k !== 'manual' && !has ? 'disabled title="No customer has this car"' : ''} class="${(src || (has ? 'customer' : 'manual')) === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
        <div class="form-grid mt-sm" style="grid-template-columns:1fr 1fr"><label class="field"><span>Current mileage (km) *</span><input class="input" type="number" min="1" id="kmV"></label><label class="field"><span>Date and time</span><input class="input" type="datetime-local" id="kmAt" value="${nowAE()}"></label></div>
        <div id="kmLive" class="mt-live"></div>
        ${has ? `<div id="kmStart" class="fc-ask" hidden><b>${icon('info')}When ${esc(h.name || 'the customer')} got this car</b><p>Needed once to work out the use per day${h.source === 'prs' ? '' : ' — it is on the contract or the handover photo'}.</p><div class="form-grid" style="grid-template-columns:1fr 1fr"><label class="field"><span>Day and time *</span><input class="input" type="datetime-local" id="kmSAt" value="${esc(String(this.use(v).start_at || h.since || '').slice(0, 16))}"></label><label class="field"><span>Mileage then (km) *</span><input class="input" type="number" min="0" id="kmSKm"></label></div>
          <label class="fc-no"><input type="checkbox" id="kmSNo">Not known — use the average of the car</label></div>` : ''}<div id="kmFc"></div>
        <label class="field mt-sm"><span>Note</span><input class="input" id="kmNote" placeholder="optional"></label></div>${this.mini(v)}`,
      foot: `<button class="btn" data-close>Cancel</button><button class="btn" id="kmWo" hidden>${icon('wrench')}Save &amp; open a work order</button><button class="btn btn-primary" id="kmGo">${icon('check')}Save</button>`,
      onOpen: m => {
        let s = ($('#kmSrc .on', m) || {}).dataset.s;
        $('#kmSrc', m).onclick = e => { const b = e.target.closest('[data-s]'); if (!b || b.disabled) return; s = b.dataset.s; $$('#kmSrc button', m).forEach(x => x.classList.toggle('on', x === b)); };
        const live = () => { const n = +$('#kmV', m).value, x = Service.calc(n || v.odometer, v.next_service_km, gen().service_alert_km), low = n && v.odometer && n < v.odometer;
          const ask = $('#kmStart', m), miss = ask && this.use(v).start_km == null; if (ask) ask.hidden = !miss;
          if ($('#kmFc', m)) $('#kmFc', m).innerHTML = PCRAed.mark(n ? this.fcHtml(v, this.fc(v, { km: n, at: $('#kmAt', m).value, ...(miss && !$('#kmSNo', m).checked ? { skm: $('#kmSKm', m).value, sat: $('#kmSAt', m).value } : {}) }), !miss) : '');
          $('#kmLive', m).innerHTML = PCRAed.mark(`${Service.chip(x, true)}${low ? `<small class="mt-warn">${icon('alert')}Lower than the recorded ${km(v.odometer)}: it is kept in the log, the recorded mileage stays.</small>` : ''}`); $('#kmWo', m).hidden = !(n && Service.isDue(x) && !this.wo(v) && can('vc.workorders', 'add')); };
        $('#kmV', m).oninput = live; ['#kmAt', '#kmSKm', '#kmSAt', '#kmSNo'].forEach(q => { const i = $(q, m); if (i) i.oninput = i.onchange = live; }); live();
        const go = async wo => {
          const n = Math.round(+$('#kmV', m).value); if (!(n > 0)) return Toast.warn('Enter the mileage in km');
          const d = { km: n, at: $('#kmAt', m).value, source: s, note: $('#kmNote', m).value };
          const ask = $('#kmStart', m);
          if (ask && !ask.hidden && !$('#kmSNo', m).checked) {   // asked on the spot; one tick when nobody knows it
            const sk = $('#kmSKm', m).value, sa = $('#kmSAt', m).value;
            if (sk === '' || !sa) { $('#kmSKm', m).focus(); return Toast.warn('Enter the mileage when the customer got the car', 'Or tick “Not known”.'); }
            if (+sk > n) { $('#kmSKm', m).focus(); return Toast.warn('The mileage at the start is higher than now'); }
            d.start = { km: sk, at: sa };
          }
          const bs = $$('#kmGo,#kmWo', m); bs.forEach(b => { b.disabled = true; });
          const send = async () => { const r = await API.call('vc_km_record', { p_vehicle: v.id, p_data: d }); Side.close(); this.took(r); const du = r.use && r.use.due_on, tx = Service.text(State.byId.get(v.id).svc); Toast.ok(r.applied ? `${v.plate}: ${km(n)}` : 'Kept in the log', r.applied ? `${tx}${du && r.use.left > 0 ? ` · next service expected on ${U.fmtDate(du)}${r.use.by === 'customer' ? ` (${U.int(Math.round(r.use.per_day))} km a day)` : ''}` : ''}` : `The recorded mileage stays ${km(r.current)}.`); if (wo) WO.edit(null, v.id, { wo_type: 'service', odometer: Math.max(n, v.odometer || 0) }); };
          try { await send(); } catch (e) {
            bs.forEach(b => { b.disabled = false; });
            if (/CHECK_KM/.test(e.message)) { if (await ask(m, msg(e))) { d.confirm = true; try { await send(); } catch (x) { Toast.err('Not saved', x.message); } } return; }
            Toast.err('Not saved', e.message);
          }
        };
        $('#kmGo', m).onclick = () => go(false); $('#kmWo', m).onclick = () => go(true);
      } });
  },
  correct(v) {
    Side.open({ ico: 'edit', tone: 'amber', title: 'Correct the mileage', sub: `<span class="plate"><i>${esc(v.plate_code || '')}</i>${esc(v.plate_no || '')}</span>${esc(V.title(v))} · recorded ${km(v.odometer)}`,
      body: `<div class="notice amber mt-0">${icon('alert')}<span>Only when the recorded mileage is wrong. The old value stays in the log with your name and the reason.</span></div><div class="panel"><h4>${icon('gauge')}Right mileage</h4>
        <div class="form-grid" style="grid-template-columns:1fr 1fr"><label class="field"><span>Right mileage (km) *</span><input class="input" type="number" min="1" id="kcV"></label><label class="field"><span>Read on</span><input class="input" type="datetime-local" id="kcAt" value="${nowAE()}"></label></div>
        <label class="field mt-sm"><span>Reason *</span><input class="input" id="kcWhy" placeholder="e.g. one digit too many at the last closing"></label></div>${this.mini(v)}`,
      foot: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="kcGo">${icon('check')}Correct it</button>`,
      onOpen: m => { $('#kcGo', m).onclick = async () => { const b = $('#kcGo', m); b.disabled = true; try { const r = await API.call('vc_km_correct', { p_vehicle: v.id, p_data: { km: $('#kcV', m).value, at: $('#kcAt', m).value, reason: $('#kcWhy', m).value } }); Side.close(); this.took(r); Toast.ok('Mileage corrected', Service.text(State.byId.get(v.id).svc)); } catch (e) { b.disabled = false; Toast.err('Not corrected', e.message); } }; } });
  },
  schedule(v) {
    const f = (id, l, val, t = 'number') => `<label class="field"><span>${l}</span><input class="input" type="${t}" id="${id}" value="${esc(val == null ? '' : val)}"></label>`;
    Side.open({ ico: 'calendar', title: 'Service schedule', sub: `<span class="plate"><i>${esc(v.plate_code || '')}</i>${esc(v.plate_no || '')}</span>${esc(V.title(v))} · mileage ${km(v.odometer)}`,
      body: `<div class="panel"><h4>${icon('calendar')}Schedule</h4><div class="form-grid" style="grid-template-columns:1fr 1fr">${f('scKm', 'Last service (km)', v.last_service_km)}${f('scDt', 'Last service date', U.isoDate(v.last_service_date), 'date')}${f('scIv', 'Every (km)', v.service_interval_km || Service.INTERVAL)}${f('scNx', 'Next service at (km)', v.next_service_km)}</div>
        <div id="scLive" class="mt-live"></div>${v.next_service_km && !this.isFirst(v) ? '<label class="field mt-sm"><span>Reason for the change *</span><input class="input" id="scWhy"></label>' : ''}</div>${this.mini(v)}`,
      foot: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="scGo">${icon('check')}Save</button>`,
      onOpen: m => { const nx = $('#scNx', m), live = () => { $('#scLive', m).innerHTML = PCRAed.mark(Service.chip(Service.calc(v.odometer, nx.value, gen().service_alert_km), true)); };
        ['#scKm', '#scIv'].forEach(q => { $(q, m).oninput = () => { if (+$('#scKm', m).value) nx.value = +$('#scKm', m).value + (+$('#scIv', m).value || 0); live(); }; }); nx.oninput = live; live();
        $('#scGo', m).onclick = async () => { const b = $('#scGo', m); b.disabled = true; try { const r = await API.call('vc_schedule_set', { p_vehicle: v.id, p_data: { last_service_km: $('#scKm', m).value, last_service_date: $('#scDt', m).value, interval: $('#scIv', m).value, next_service_km: nx.value, reason: ($('#scWhy', m) || {}).value || '' } }); Side.close(); this.took(r); Toast.ok('Schedule saved', Service.text(State.byId.get(v.id).svc)); } catch (e) { b.disabled = false; Toast.err('Not saved', e.message); } }; } });
  },

  /* ------------------------------ complete / cancel / open again ------------------------------ */
  complete(id) {
    const w = (State.wos || []).find(x => x.id === id), v = w && State.byId.get(w.vehicle_id); if (!w || !v) return;
    const cost = (w.items || []).length ? w.total : '', oil = w.wo_type === 'service', iv = v.service_interval_km || Service.INTERVAL;
    Side.open({ ico: 'check', tone: 'green', title: `Complete ${esc(w.wo_no)}`, sub: `<span class="plate"><i>${esc(v.plate_code || '')}</i>${esc(v.plate_no || '')}</span>${esc(V.title(v))} · ${esc(WO_TYPES[w.wo_type] || w.wo_type)}`,
      body: `<div class="panel"><h4>${icon('check')}Completion</h4><div class="form-grid" style="grid-template-columns:1fr 1fr">
          <label class="field"><span>Mileage at the service (km) *</span><input class="input" type="number" min="1" id="cpKm" placeholder="recorded ${U.int(v.odometer || 0)}"></label>
          <label class="field"><span>Date and time *</span><input class="input" type="datetime-local" id="cpAt" value="${nowAE()}"></label>
          <label class="field"><span>Total cost (${gen().currency}) *</span><input class="input" type="number" step="0.01" min="0" id="cpCost" value="${esc(cost)}" placeholder="0 = free / warranty"></label>
          <label class="field"><span>Invoice ref.</span><input class="input" id="cpInv" value="${esc(w.invoice_ref || '')}"></label></div>
        <div id="cpLive" class="mt-live"></div>
        </div><div class="panel"><h4>${icon('building')}Workshop</h4><label class="field"><span>Workshop</span><input class="input" id="cpVen" value="${esc(w.vendor || '')}"></label>
        <label class="field mt-sm"><span>Notes</span><input class="input" id="cpNote" placeholder="optional"></label></div>${v.status === 'maintenance' ? `<div class="panel"><h4>${icon('car')}Vehicle</h4>` : ''}
        ${v.status === 'maintenance' ? `<label class="switch"><input type="checkbox" id="cpRel" checked><i></i><span>Set the car <b>Available</b> again</span></label></div>` : ''}${this.mini(v)}`,
      foot: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="cpGo">${icon('check')}Complete the order</button>`,
      onOpen: m => {
        const live = () => { const n = +$('#cpKm', m).value; $('#cpLive', m).innerHTML = PCRAed.mark(!n ? '' : oil ? (n >= (v.last_service_km || 0) ? `<span class="chip sm t-green">Next service at ${km(n + iv)}</span>` : `<small class="mt-warn">${icon('alert')}Older than the last service (${km(v.last_service_km)}): the schedule stays.</small>`) : `<small class="muted">Only an oil and filter service moves the next service (${v.next_service_km ? km(v.next_service_km) : 'not set'}).</small>`); };
        $('#cpKm', m).oninput = live;
        const b = $('#cpGo', m);
        b.onclick = async () => {
          const d = { km: $('#cpKm', m).value, at: $('#cpAt', m).value, cost: $('#cpCost', m).value, vendor: $('#cpVen', m).value, invoice_ref: $('#cpInv', m).value, notes: $('#cpNote', m).value, release: $('#cpRel', m) ? $('#cpRel', m).checked : true };
          if (!(+d.km > 0)) return Toast.warn('Enter the mileage at the service'); if (d.cost === '') return Toast.warn('Enter the total cost', '0 for a free or warranty service.'); if (!d.at) return Toast.warn('Enter the date and time');
          const send = async () => { const r = await API.call('vc_wo_complete', { p_id: w.id, p_data: d }); Side.close(); this.took(r); const nv = State.byId.get(v.id);
            Toast.ok(`${w.wo_no} completed`, r.advanced ? `Next service at ${km(nv.next_service_km)}` : 'The service schedule did not change.');
            const x = State.wos.find(y => y.id === w.id); this.after(x, nv); };
          b.disabled = true;
          try { await send(); } catch (e) { b.disabled = false; if (/CHECK_KM/.test(e.message)) { if (await ask(m, msg(e))) { d.confirm = true; b.disabled = true; try { await send(); } catch (x) { b.disabled = false; Toast.err('Not completed', x.message); } } return; } Toast.err('Not completed', e.message); }
        };
      } });
  },
  /** after completing: print it or tell the customer */
  async after(w, v) {
    await this.reload(v.id);
    Modal.open({ title: `${esc(w.wo_no)} completed`, sub: `${esc(v.plate)} · ${Service.text(v.svc)}`, size: 'narrow', body: '<p class="muted">The history, mileage and service schedule of the car are updated.</p>',
      foot: `<button class="btn" id="afPr">${icon('print')}Print</button>${this.canSend(v) && w.customer_name ? `<button class="btn" id="afMs">${icon('whatsapp')}Tell the customer</button>` : ''}<span class="spacer"></span><button class="btn btn-primary" data-close>Done</button>`,
      onOpen: m => { $('#afPr', m).onclick = () => { Modal.close(); this.woPdf(w); }; const b = $('#afMs', m); if (b) b.onclick = () => { Modal.close(); this.message(v, 'completed', w); }; } });
  },
  reason(title, text, ok, fn, danger) {
    Modal.open({ title, size: 'narrow', body: `<p class="muted">${text}</p><label class="field mt-sm"><span>Reason *</span><input class="input" id="rsT"></label>`, foot: `<button class="btn" data-close>Back</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="rsGo">${ok}</button>`,
      onOpen: m => { $('#rsGo', m).onclick = async () => { const t = $('#rsT', m).value.trim(); if (!t) return Toast.warn('Enter the reason'); const b = $('#rsGo', m); b.disabled = true; try { await fn(t); } catch (e) { b.disabled = false; Toast.err('Not saved', e.message); } }; } });
  },
  cancel(id) {
    const w = State.wos.find(x => x.id === id), v = State.byId.get(w.vehicle_id);
    this.reason(`Cancel ${esc(w.wo_no)}?`, 'The order stays in the history. The service schedule does not change, and the car is free again if only this order held it.', 'Cancel the order', async t => {
      const r = await API.call('vc_wo_cancel', { p_id: id, p_reason: t }); Modal.close(); Side.close(); this.took(r); Toast.ok(`${w.wo_no} cancelled`);
      if (r.notified) { await this.reload(v.id); if (this.canSend(v) && await Modal.confirm('The customer was informed about this order', 'Do you want to tell the customer that it is cancelled?', 'Write the message')) this.message(v, 'cancelled', State.wos.find(x => x.id === id)); }
    }, true);
  },
  reopen(id) {
    const w = State.wos.find(x => x.id === id);
    this.reason(`Open ${esc(w.wo_no)} again?`, w.status === 'completed' ? 'Its completion (km, date, cost) is removed and the service schedule goes back, when this was the last service. The mileage of the car stays.' : 'The order is active again.', 'Open again', async t => {
      const r = await API.call('vc_wo_reopen', { p_id: id, p_reason: t }); Modal.close(); this.took(r); Toast.ok(`${w.wo_no} is open again`, r.schedule_back ? 'The service schedule was put back.' : ''); WO.edit(id); });
  },

  /* ------------------------------ work order PDF: the half page of the invoices ------------------------------ */
  async woDoc(w) {
    if (!(global.jspdf && global.jspdf.jsPDF)) await Libs.script(new URL('../collection-center/js/vendor/jspdf/jspdf.umd.min.js', document.baseURI).href);
    this._logo = this._logo || Brand.loadLogo().catch(() => null);
    const s = Object.assign({ terms: '', show_prices: true }, State.settings.work_order || {});
    return global.RaDocs.workOrderPdf(global.jspdf.jsPDF, w, { logo: await this._logo, sign: this.signOn(), officer: State.user.full_name || State.user.username, terms: s.terms, prices: s.show_prices !== false,
      typeLabel: WO_TYPES[w.wo_type] || w.wo_type, statusLabel: (WO_STATUS[w.status] || {}).label || w.status, vehicle: State.byId.get(w.vehicle_id) });
  },
  signOn() { try { return localStorage.getItem('ra_print_sign') !== '0'; } catch (e) { return true; } },
  async woPdf(w) {
    this.pdfView(`Work order ${w.wo_no}`, `${w.plate} · ${w.vehicle || ''}`, async () => (await this.woDoc(w)).output('blob'), `${w.wo_no} ${String(w.plate).replace(/\s+/g, '')}.pdf`,
      `<label class="switch"><input type="checkbox" id="pvSign" ${this.signOn() ? 'checked' : ''}><i></i><span>Signature lines</span></label>`);
  },
  /** the same PDF is shown, printed and downloaded */
  pdfView(title, sub, make, file, extra = '') {
    let url = null, blob = null;
    Modal.open({ title: esc(title), sub: esc(sub), size: 'wide mt-print', body: `<iframe id="pvF" title="${esc(title)}"></iframe>`,
      foot: `${extra}<span class="spacer"></span><button class="btn" data-close>Close</button><button class="btn" id="pvDl">${icon('download')}Download PDF</button><button class="btn btn-primary" id="pvPr">${icon('print')}Print</button>`,
      onOpen: m => {
        const show = async () => { try { blob = await make(); if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' })); const f = $('#pvF', m); if (f) f.src = url; } catch (e) { Toast.err('Could not prepare the document', e.message); } };
        show();
        const s = $('#pvSign', m); if (s) s.onchange = () => { try { localStorage.setItem('ra_print_sign', s.checked ? '1' : '0'); } catch (e) { /* */ } show(); };
        $('#pvDl', m).onclick = () => { if (blob) Exporter.download(blob, file); };
        $('#pvPr', m).onclick = () => { const f = $('#pvF', m); try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { global.open(url, '_blank'); } };
      } });
  },

  /* ------------------------------ messages (the WhatsApp / Outlook way of Registrations) ------------------------------ */
  words(k) { const c = (State.settings.maint_messages || {})[k] || {}; return { subj: c.subj || WORDS[k].subj, body: c.body || WORDS[k].body }; },
  fields(v, h, w) {
    const done = w && w.status === 'completed';
    return { vehicle: [String(v.make || '').toUpperCase(), String(v.model || '').toUpperCase(), v.model_year].filter(Boolean).join(' '), plate: [v.plate_code, v.plate_no].filter(Boolean).join(' '), customer: h.name, contract: cno(h.ref),
      km: done ? km(w.completed_km) : v.odometer ? km(v.odometer) : '', next: v.next_service_km ? km(v.next_service_km) : '', left: v.svc.left == null ? '' : v.svc.left > 0 ? `${U.int(v.svc.left)} km` : 'now',
      date: w && w.due_on ? U.fmtDate(w.due_on) : '', workshop: w && w.vendor || '', contact: w && w.vendor_contact || '', order: w ? w.wo_no : '' };
  },
  fill(t, f) { return String(t).split('\n').filter(l => !(l.match(/\{(\w+)\}/g) || []).some(x => !f[x.slice(1, -1)])).join('\n').replace(/\{(\w+)\}/g, (m, k) => f[k] || '').replace(/\n{3,}/g, '\n\n').trim(); },
  first(n) { return String(n || '').toLowerCase().replace(/(^|\s)\S/g, x => x.toUpperCase()).split(' ').slice(0, 2).join(' '); },
  details(v, h, w, kind) { const f = this.fields(v, h, w); return [['Contract', f.contract], ['Vehicle', f.vehicle], ['Registration', f.plate], ['Work order', kind === 'mileage' || kind === 'followup' ? '' : f.order], ['Last known mileage', kind === 'mileage' || kind === 'followup' ? f.km : ''], ['Next service at', kind === 'cancelled' || kind === 'completed' ? '' : f.next]].filter(x => x[1]); },
  waText(body, v, h, w, kind) { const sg = global.PCRMailSig && global.PCRMailSig.cached && global.PCRMailSig.cached();
    return ['*Greetings from Premium Car Rentals*', '', `Dear ${this.first(h.name) || 'Customer'},`, body, '', ...this.details(v, h, w, kind).map(([a, b]) => `✦ ${a}: ${b}`), '', 'Thank you.', (sg && sg.full_name ? `${sg.full_name} – ` : '') + 'Premium Car Rentals'].join('\n'); },
  mailHtml(subj, body, v, h, w, kind) { const Sig = global.PCRMailSig, f = this.fields(v, h, w);
    return global.RaDocs.mailCard({ first: this.first(h.name), title: KIND[kind] === 'Mileage reminder' ? 'Reminder: mileage of your car' : kind === 'mileage' ? 'Mileage of your car' : KIND[kind], chip: `${f.vehicle} · ${f.plate}`, intro: body.split(/\n{2,}/),
      cards: [{ title: 'Details', rows: this.details(v, h, w, kind).map(([a, b]) => [esc(a), esc(b)]) }], paras: ['You can simply reply to this e-mail, or call / WhatsApp us on +971 4 360 9991.'], sign: Sig && Sig.sign ? Sig.sign() : null }); },
  async message(v, kind, w) {
    await this.reload(v.id); const h = this.holder(v); w = w || this.wo(v) || null;
    if (!this.canSend(v)) { if (['conflict', 'review', 'stale'].includes(h.state)) return this.check(v); return Toast.warn('No message can be sent', this.why(v)); }
    if (global.PCRMailSig) await global.PCRMailSig.get().catch(() => {});
    const kinds = w && w.status === 'completed' ? ['completed'] : w && w.status === 'cancelled' ? ['cancelled'] : ['mileage', 'followup'].concat(w ? ['appointment', 'collection'].concat(w.handling === 'customer' ? [] : ['replacement']) : []);
    kind = kinds.includes(kind) ? kind : w && kinds.includes('appointment') ? (w.handling === 'customer' ? 'appointment' : 'collection') : this.row(v).follow === 'awaiting' ? 'followup' : kinds[0];
    const CT = global.PCR.Contact, num0 = h.mobile || h.mobile_raw || '';
    let via = num0 || !h.email ? 'whatsapp' : 'email', key = U.uuid ? U.uuid() : (global.crypto && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random());
    const s = v.svc, logged = [];
    Side.open({ ico: 'send', tone: 'green', wide: true, title: `Message to ${esc(this.first(h.name))}`, sub: `<span class="plate"><i>${esc(v.plate_code || '')}</i>${esc(v.plate_no || '')}</span>${esc(V.title(v))} · ${esc(cno(h.ref) || 'no contract no.')}`,
      body: `<div class="mt-mgrid"><div class="panel"><h4>${icon('edit')}Message</h4><div class="mt-mform">
          <div class="mt-facts"><span><small>Mileage</small><b>${km(v.odometer)}</b><em>${esc(this.age(v))}</em></span><span><small>Next service</small><b>${km(v.next_service_km)}</b></span><span><small>Status</small>${Service.chip(s, true)}</span></div>
          ${h.state === 'old' ? `<label class="notice amber mt-0"><input type="checkbox" id="msChk"><span>${esc(h.why)}. <b>I checked: this customer still has the car.</b></span></label>` : ''}
          <div class="field"><span>What is it about</span><div class="mt-kinds" id="msKind">${kinds.map(k => `<button type="button" data-k="${k}">${KIND[k]}</button>`).join('')}</div></div>
          <div class="rr-acts mt-via" id="msVia"><button type="button" class="rr-act wa" data-v="whatsapp">${icon('whatsapp')}<span><b>WhatsApp</b><small>${CT.phone(num0).ok ? esc(CT.show(num0)) : num0 ? 'Wrong number — correct it below' : 'No number — type it below'}</small></span></button>
            <button type="button" class="rr-act ml" data-v="email">${icon('mail')}<span><b>E-mail</b><small>${esc(U.emailTo(h.email) || 'No e-mail address — type it below')}</small></span></button></div>
          <label class="field"><span id="msToL">To</span><input class="input mono" id="msTo" autocomplete="off"></label>
          <label class="field" id="msSubBox"><span>Subject</span><input class="input" id="msSub"></label>
          <label class="field"><span>Text</span><textarea class="input" id="msBody" rows="11"></textarea></label></div></div>
        <div class="panel mt-mprev"><h4>${icon('eye')}What the customer gets</h4><div id="msPrev"></div></div></div>`,
      foot: `<span class="muted small" id="msInfo">Nothing is sent until you press the button and send it in the app.</span><span class="spacer"></span><button class="btn" data-close>Close</button><button class="btn btn-primary" id="msGo"></button>`,
      onOpen: m => {
        const body = () => $('#msBody', m).value.trim(), subj = () => $('#msSub', m).value.trim();
        const prev = () => { const p = $('#msPrev', m); if (via === 'whatsapp') p.innerHTML = PCRAed.mark(`<div class="mt-wa">${esc(this.waText(body(), v, h, w, kind)).replace(/\*([^*\n]+)\*/g, '<b>$1</b>').replace(/\n/g, '<br>')}</div>`);
          else { p.innerHTML = '<iframe id="msFr" title="E-mail preview"></iframe>'; $('#msFr', m).srcdoc = this.mailHtml(subj(), body(), v, h, w, kind).replace('cid:pcrlogo', new URL(Brand.pcr, document.baseURI).href); } };
        const toI = $('#msTo', m), who = { whatsapp: num0, email: U.emailTo(h.email) }, fillTo = () => { $('#msToL', m).textContent = via === 'whatsapp' ? 'WhatsApp number of the customer' : 'E-mail address of the customer'; toI.value = via === 'whatsapp' ? (CT.phone(who.whatsapp).ok ? CT.show(who.whatsapp) : who.whatsapp && '+' + CT.digits(who.whatsapp)) : who.email; };
        toI.addEventListener('input', () => { who[via] = toI.value.trim(); const p = CT.phone(who.whatsapp); $('#msVia [data-v=whatsapp] small', m).textContent = p.ok ? CT.show(p.num) : who.whatsapp ? 'Wrong number — correct it below' : 'No number — type it below'; $('#msVia [data-v=email] small', m).textContent = who.email || 'No e-mail address — type it below'; });
        fillTo();
        const live = CT.attach(toI, { kind: () => via, customerId: h.customer_id, name: h.name, number: num0, email: h.email, where: 'Maintenance', saved: () => this.stale(v.id) });
        const paint = fresh => { if (fresh) { const t = this.words(kind), f = this.fields(v, h, w); $('#msSub', m).value = this.fill(t.subj, f); $('#msBody', m).value = this.fill(t.body, f); }
          $$('#msKind button', m).forEach(b => b.classList.toggle('on', b.dataset.k === kind)); $$('#msVia button', m).forEach(b => b.classList.toggle('on', b.dataset.v === via)); $('#msSubBox', m).hidden = via !== 'email';
          $('#msGo', m).innerHTML = PCRAed.mark(`${icon(via === 'email' ? 'mail' : 'whatsapp')}Open in ${via === 'email' ? 'Outlook' : 'WhatsApp'}`); prev(); };
        $('#msKind', m).onclick = e => { const b = e.target.closest('[data-k]'); if (b) { kind = b.dataset.k; paint(true); } };
        $('#msVia', m).onclick = e => { const b = e.target.closest('[data-v]'); if (b && !b.disabled) { via = b.dataset.v; fillTo(); live.paint(); paint(false); } };
        ['#msBody', '#msSub'].forEach(q => { $(q, m).oninput = () => { clearTimeout(m._p); m._p = setTimeout(prev, 200); }; });
        paint(true);
        const go = async again => {
          const chk = $('#msChk', m); if (chk && !chk.checked) return Toast.warn('Check the customer first', 'The Caryaati data is old. Tick the box when this customer still has the car.');
          if (!body()) return Toast.warn('The message is empty');
          const to = via === 'whatsapp' ? CT.phone(toI.value) : CT.mail(toI.value), dest = via === 'whatsapp' ? to.num : to.value;
          if (!to.ok) { live.paint(); toI.focus(); return Toast.err(via === 'whatsapp' ? 'The WhatsApp number is not right' : 'The e-mail address is not right', via === 'whatsapp' ? (to.fix ? `${to.why} — press “Use ${CT.show(to.fix)}”.` : to.why) : 'Type the address of the customer.'); }
          const b = $('#msGo', m); b.disabled = true;
          const text = via === 'whatsapp' ? this.waText(body(), v, h, w, kind) : body(), win = via === 'whatsapp' ? global.open('', '_blank') : null;   // opened by the click itself, so the browser does not block it
          let r;
          try { r = await API.call('vc_msg_log', { p_data: { vehicle_id: v.id, wo_id: w && !['mileage', 'followup'].includes(kind) ? w.id : '', kind, via, to: dest, by_hand: dest !== (via === 'whatsapp' ? h.mobile : h.email), contract_ref: h.ref, customer_name: h.name, subject: via === 'email' ? subj() : '', body: text, key: key + kind + via + (again ? 'x' + Date.now() : ''), checked: !!chk, again: !!again } }); }
          catch (e) { if (win) win.close(); b.disabled = false; if (/ALREADY/.test(e.message)) { if (await ask(m, msg(e), 'Send again')) go(true); return; } return Toast.err('Not sent', e.message); }
          try {
            if (via === 'whatsapp') { const u = `https://wa.me/${dest}?text=${encodeURIComponent(text)}`; if (win) { try { win.opener = null; } catch (e) { /* */ } win.location.href = u; } else throw new Error('The browser blocked the WhatsApp window. Allow pop-ups for PRS.'); }
            else { const eml = global.RaDocs.eml({ to: dest, subject: subj(), html: this.mailHtml(subj(), body(), v, h, w, kind) }, await RegRent.logo(), []); const o = await RegRent.openEml(`${KIND[kind]} ${v.plate} ${cno(h.ref)}`, eml); if (!o) Toast.show('The e-mail was downloaded (.eml) — open it to send it from Outlook.'); }
          } catch (e) { await API.call('vc_msg_result', { p_id: r.id, p_status: 'failed', p_error: e.message }).catch(() => {}); b.disabled = false; key += '1'; this.stale(v.id); return Toast.err('The message could not be opened', e.message); }
          Side.close(); this.confirmSent({ id: r.id, via, kind }, v);
        };
        $('#msGo', m).onclick = () => go(false);
      } });
  },
  /** WhatsApp and Outlook do not tell PRS whether it was sent: the user does */
  confirmSent(x, v) {
    if (!x) return;
    Modal.open({ title: 'Did you send it?', sub: `${KIND[x.kind] || 'Message'} · ${VIA[x.via]} · ${esc(this.holder(v).name || v.plate)}`, size: 'narrow', body: `<p class="muted">The message is open in ${x.via === 'email' ? 'Outlook' : 'WhatsApp'}. PRS cannot see whether it was sent — please confirm.</p>`,
      foot: `<button class="btn" data-close>Later</button><span class="spacer"></span><button class="btn" data-r="not_sent">Not sent</button><button class="btn btn-primary" data-r="sent">${icon('check')}Yes, sent</button>`,
      onOpen: m => { $$('[data-r]', m).forEach(b => { b.onclick = async () => { b.disabled = true; try { await API.call('vc_msg_result', { p_id: x.id, p_status: b.dataset.r, p_error: null }); Modal.close(); if (b.dataset.r === 'sent') this.sent++; Toast.ok(b.dataset.r === 'sent' ? 'Saved as sent' : 'Saved as not sent'); this.stale(v.id); } catch (e) { b.disabled = false; Toast.err('Not saved', e.message); } }; }); } });
    this.stale(v.id);
  },
  msgList(list) { return list.length ? `<div class="mt-msgs">${list.map(x => `<div><span class="mt-mi ${x.via}">${icon(x.via === 'email' ? 'mail' : 'whatsapp')}</span><span class="grow"><b>${KIND[x.kind] || x.kind}</b> <small>${esc(x.customer_name || '')}${x.sent_to ? ' · ' + (x.via === 'email' ? '' : '+') + esc(x.sent_to) : ''}<br>${U.fmtTS(x.created_at)} · ${esc(x.username || '')}${x.error ? ' · ' + esc(x.error) : ''}</small></span><span class="chip sm t-${{ sent: 'green', failed: 'rose', not_sent: 'slate', opened: 'amber' }[x.status]}">${{ sent: 'Sent', failed: 'Failed', not_sent: 'Not sent', opened: 'Not confirmed' }[x.status]}</span></div>`).join('')}</div>` : '<p class="muted small">No messages yet.</p>'; },
  async woMessages(w, box, hist) {
    if (!box || !can('vc.maintenance')) return; const v = State.byId.get(w.vehicle_id); if (!v) return;
    try { const d = await API.call('vc_maint_profile', { p_vehicle: w.vehicle_id }), l = d.messages.filter(x => x.wo_id === w.id);
      box.innerHTML = PCRAed.mark(`<div class="panel"><h4>${icon('send')}Messages to the customer<span class="spacer"></span>${w.customer_name && this.canSend(v) ? `<button type="button" class="btn btn-xs" data-wm>${icon('whatsapp')}New message</button>` : ''}</h4>${this.msgList(l)}</div>`);
      const b = $('[data-wm]', box); if (b) b.onclick = () => this.message(v, null, w);
      if (hist) { const ev = (await API.call('vc_history', { p_id: v.id }) || []).filter(e => (e.changes && e.changes.wo_id === w.id) || String(e.summary || '').includes(w.wo_no)); hist.innerHTML = PCRAed.mark(Drawer.timeline(ev)); }
    } catch (e) { /* the order stays usable without the list */ }
  },

  /* ------------------------------ who has the car: check ------------------------------ */
  check(v) {
    const h = this.holder(v);
    if (h.source === 'prs') { return Side.open({ ico: 'user', tone: 'amber', title: 'Two customers on one car', sub: `<span class="plate"><i>${esc(v.plate_code || '')}</i>${esc(v.plate_no || '')}</span>${esc(V.title(v))}`, body: `<div class="notice rose mt-0">${icon('alert')}<span>${esc(h.why || '')}</span></div><p class="muted mt-sm">PRS rentals are never changed from here. Close or correct the PRS rental, or remove the Caryaati customer.</p>`, foot: `<button class="btn" id="ckEnd">Remove the Caryaati customer</button><span class="spacer"></span><a class="btn btn-primary" href="../rentals/#/agreements/id/${h.agreement_id}">Open the rental</a>`, onOpen: m => { $('#ckEnd', m).onclick = () => this.resolve(v, { action: 'end' }); } }); }
    if (!can('vc.maint_contact', 'edit') || !can('vc.maintenance', 'edit')) return Toast.warn('This customer must be checked', h.why || '');
    Side.open({ ico: 'user', tone: 'amber', title: 'Who has this car?', sub: `<span class="plate"><i>${esc(v.plate_code || '')}</i>${esc(v.plate_no || '')}</span>${esc(V.title(v))} · Caryaati ${esc(cno(h.ref) || '')}`,
      body: `<div class="notice amber mt-0">${icon('alert')}<span><b>${esc(h.name)}</b>${h.mobile ? ' · +' + esc(h.mobile) : ''}${h.email ? ' · ' + esc(h.email) : ''}<br>${esc(h.why || 'Please check')}</span></div>
        <div class="panel"><h4>${icon('users')}PRS customer</h4><div class="field"><span>Link to a PRS customer</span><input class="input" id="ckQ" placeholder="Search by name or mobile"></div><div id="ckL" class="mt-cands"><div class="skeleton" style="height:60px"></div></div></div>`,
      foot: `<button class="btn" id="ckEnd">Not with this customer</button><span class="spacer"></span><button class="btn" data-close>Later</button><button class="btn btn-primary" id="ckOk">${icon('check')}Right customer, no PRS profile</button>`,
      onOpen: m => {
        const list = async q => { try { const l = await API.call('vc_alloc_candidates', { p_vehicle: v.id, p_q: q || '' }); $('#ckL', m).innerHTML = PCRAed.mark(l.length ? l.map(c => `<div class="mini-item"><div class="grow"><b>${esc(c.name)}</b><small class="muted"> · ${esc([c.mobile ? '+' + c.mobile : '', c.email, c.why].filter(Boolean).join(' · '))}</small></div><button type="button" class="btn btn-xs btn-primary" data-c="${c.id}">This one</button></div>`).join('') : '<p class="muted small">No customer found.</p>'); } catch (e) { $('#ckL', m).innerHTML = PCRAed.mark(`<p class="muted small">${esc(e.message)}</p>`); } };
        list(''); $('#ckQ', m).oninput = U.debounce(() => list($('#ckQ', m).value.trim()), 300);
        $('#ckL', m).onclick = e => { const b = e.target.closest('[data-c]'); if (b) this.resolve(v, { action: 'confirm', customer_id: b.dataset.c }); };
        $('#ckOk', m).onclick = () => this.resolve(v, { action: 'confirm' }); $('#ckEnd', m).onclick = () => this.resolve(v, { action: 'end' });
      } });
  },
  async resolve(v, d) { try { await API.call('vc_alloc_resolve', { p_vehicle: v.id, p_data: d }); Side.close(); Toast.ok(d.action === 'end' ? 'Customer removed from the car' : 'Customer confirmed'); this.stale(v.id); } catch (e) { Toast.err('Not saved', e.message); } },

  /* ------------------------------ vehicle panel → Service ------------------------------ */
  head(v) {
    const h = this.holder(v), w = this.wo(v), s = v.svc, m = Service.META[s.state], p = v.next_service_km && v.last_service_km && v.odometer ? Math.max(0, Math.min(100, (v.odometer - v.last_service_km) / (v.next_service_km - v.last_service_km) * 100)) : 0;
    return `<div class="mt-head t-${m[1]}"><div class="mt-hs"><span class="mt-ring" style="--p:${p.toFixed(0)}">${icon('gauge')}</span><div><b>${Service.text(s)}</b><small>${v.last_service_km ? `Last service ${km(v.last_service_km)}${v.last_service_date ? ' · ' + U.fmtDate(v.last_service_date) : ''}` : 'No service recorded'}${v.next_service_km ? ` · next at ${km(v.next_service_km)}` : ''} · every ${km(v.service_interval_km || Service.INTERVAL)}</small></div></div>
        <div class="mt-hk"><small>Mileage</small><b>${km(v.odometer)}</b><em>${[this.age(v), SRC[this.row(v).km_source]].filter(Boolean).join(' · ')}</em></div></div>
      <div class="btn-group">${w ? `<button class="btn btn-sm btn-primary" data-mt="wo:${w.id}">${icon('wrench')}${esc(w.wo_no)}</button><button class="btn btn-sm" data-mt="done:${w.id}" ${can('vc.workorders', 'edit') ? '' : 'hidden'}>${icon('check')}Complete</button>` : can('vc.workorders', 'add') ? `<button class="btn btn-sm btn-primary" data-mt="new:${v.id}">${icon('wrench')}New work order</button>` : ''}
        <button class="btn btn-sm" data-mt="msg:${v.id}" ${this.canSend(v) ? '' : 'disabled'} title="${this.canSend(v) ? '' : esc(this.why(v))}">${icon('whatsapp')}Message customer</button>
        ${can('vc.maintenance', 'edit') ? `<button class="btn btn-sm" data-mt="km:${v.id}">${icon('gauge')}Mileage</button><button class="btn btn-sm" data-mt="sched:${v.id}">${icon('calendar')}Schedule</button>` : ''}${can('vc.maintenance', 'delete') ? `<button class="btn btn-sm ghost" data-mt="fix:${v.id}">Correct mileage</button>` : ''}</div>
      <div class="panel"><h4>${icon('user')}Customer</h4>${h.name ? `<dl class="kv"><dt>Name</dt><dd>${esc(h.name)}${h.company ? ` · ${esc(h.company)}` : ''} ${HSTATE[h.state] ? `<button type="button" class="chip sm t-${HSTATE[h.state][1]} mt-chk" data-mt="check:${v.id}">${HSTATE[h.state][0]}</button>` : ''}</dd>
        <dt>Contract</dt><dd>${esc(cno(h.ref) || '—')} · ${h.source === 'prs' ? `<a href="../rentals/#/agreements/id/${h.agreement_id}">PRS rental</a>` : 'Caryaati'}${h.since ? ` · since ${U.fmtDate(h.since)}` : ''}</dd>${h.hidden ? '' : `<dt>Contact</dt><dd>${this.contactHtml(v)}</dd>`}
        <dt>Follow-up</dt><dd>${this.followHtml(v)}</dd>${h.why ? `<dt>Check</dt><dd class="mt-warn">${esc(h.why)}</dd>` : ''}</dl>` : '<p class="muted small">No customer has this car now.</p>'}</div>`;
  },
  async profile(id) {
    const box = $('#mtProfile'), v = State.byId.get(id); if (!box || !v) return;
    let d; try { d = await API.call('vc_maint_profile', { p_vehicle: id }); } catch (e) { box.innerHTML = PCRAed.mark(this.head(v) + `<div class="notice rose">${icon('alert')}<span>${esc(e.message)}</span></div>`); return; }
    if (Drawer.id !== id || !$('#mtProfile')) return; this.rows.set(id, d.row);
    const wos = (State.wos || []).filter(w => w.vehicle_id === id && w.status === 'completed');
    const hist = wos.map(w => ({ d: w.completed_at || w.completed_on, km: w.completed_km || w.odometer, t: WO_TYPES[w.wo_type] || w.wo_type, by: w.vendor, c: +w.total, no: w.wo_no, id: w.id })).concat(d.history.map(x => ({ d: x.service_date, km: x.km, t: x.service_name, by: x.provider, c: x.cost, imp: true, note: x.note }))).sort((a, b) => String(b.d || '').localeCompare(String(a.d || '')));
    $('#mtProfile').innerHTML = PCRAed.mark(`${this.head(v)}
      ${this.fcHtml(v, this.fc(v), true)}
      <div class="panel"><h4>${icon('info')}Good to know</h4>${this.remarksHtml(v, d)}</div>
      <div class="panel" id="mtNotes"><h4>${icon('note')}Remarks<span class="spacer"></span><small class="muted">${(d.notes || []).length ? U.plural(d.notes.length, 'remark') : ''}</small></h4>${can('vc.maintenance', 'edit') ? `<div class="mt-nadd"><input class="input" id="mtNote" maxlength="1000" placeholder="Write a remark about this car — seen by everyone, kept with your name"><button type="button" class="btn btn-sm btn-primary" id="mtNoteGo">${icon('plus')}Add</button></div>` : ''}${this.notesHtml(d)}</div>
      <div class="panel"><h4>${icon('wrench')}Service history<span class="spacer"></span><small class="muted">${wos.length ? `cost in PRS ${gen().currency} ${U.money(U.sum(wos, w => +w.total))}` : ''}</small></h4>${hist.length ? `<div class="mt-tbl"><table class="tbl"><thead><tr><th>Date</th><th>Service</th><th class="right">Mileage</th><th>Workshop</th><th class="right">Cost</th></tr></thead><tbody>${hist.map(x => `<tr ${x.id ? `class="click" data-mt="wo:${x.id}"` : ''}><td class="nowrap">${x.d ? U.fmtDate(x.d) : '—'}</td><td>${esc(x.t)}${x.imp ? ' <span class="chip sm t-slate">Imported</span>' : ` <span class="cell-sub mono">${esc(x.no)}</span>`}${x.note ? `<span class="cell-sub mt-warn">${esc(x.note)}</span>` : ''}</td><td class="right">${x.km ? U.int(x.km) : '—'}</td><td>${esc(x.by || '—')}</td><td class="right">${x.imp && x.c == null ? '—' : 'AED ' + U.money(x.c)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted small">No service recorded yet.</p>'}</div>
      <div class="panel"><h4>${icon('gauge')}Mileage log</h4>${d.readings.length ? `<div class="mt-tbl"><table class="tbl"><tbody>${d.readings.slice(0, 25).map(x => `<tr class="${x.applied ? '' : 'mt-off'}"><td class="nowrap">${U.fmtDate(x.read_at)}</td><td class="right"><b>${U.int(x.km)}</b></td><td>${esc(SRC[x.source] || x.source)}${x.ref && !['customer', 'manual', 'import', 'collection'].includes(x.source) ? ` · ${esc(x.ref)}` : ''}${x.note ? `<span class="cell-sub">${esc(x.note)}</span>` : ''}</td><td class="small muted">${x.applied ? '' : 'lower — not used · '}${esc(x.username || '')}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted small">No readings yet.</p>'}</div>
      <div class="panel"><h4>${icon('send')}Messages</h4>${this.msgList(d.messages)}</div>
      ${d.allocations.length ? `<div class="panel"><h4>${icon('users')}Customers from Caryaati</h4><div class="mt-tbl"><table class="tbl"><tbody>${d.allocations.map(a => `<tr class="${a.is_current ? '' : 'mt-off'}"><td><b>${esc(a.customer_name)}</b><span class="cell-sub">${esc(cno(a.contract_no) || '')}</span></td><td class="small">${a.is_current ? `<span class="chip sm t-${a.state === 'review' ? 'amber' : 'green'}">${a.state === 'review' ? 'To check' : 'Current'}</span>` : `until ${U.fmtTS(a.ended_at)}<span class="cell-sub">${esc(a.end_reason || '')}</span>`}</td><td class="small muted">file of ${U.fmtDate(a.as_of)}${a.verified_by ? `<br>checked ${U.fmtTS(a.verified_at)} · ${esc(a.verified_by)}` : ''}</td></tr>`).join('')}</tbody></table></div></div>` : ''}`);
    const nt = $('#mtNote'), go = $('#mtNoteGo');
    if (go) { go.onclick = async () => { const t = nt.value.trim(); if (!t) return nt.focus(); go.disabled = true; try { await API.call('vc_add_note', { p_id: id, p_text: t }); Toast.ok('Remark saved'); this.profile(id); if (Drawer.id === id) Drawer.loadEvents(); } catch (e) { go.disabled = false; Toast.err('Not saved', e.message); } };
      nt.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); go.click(); } }; }
  }
};
document.addEventListener('click', e => { const b = e.target.closest('[data-mt]'); if (!b || b.disabled) return; e.preventDefault(); e.stopPropagation(); const [a, id] = b.dataset.mt.split(':'); M.act(a, +id); }, true);
M.consts = { FOLLOW, HSTATE, SRC, KIND, VIA, WORDS, km, cno, esc, nowAE, msg };
})(window);
